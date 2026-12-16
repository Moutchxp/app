import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (16/12/2026) — la file d'envoi en base : « Nouvelles tentatives : 5 s, 20 s, 60 s, puis toutes les 2 min, sans limite de nombre ; plus JAMAIS
 * de retour en brouillon automatique. » Base SIMULÉE : rien n'est lu ni écrit pour de vrai. Assertions sur les paramètres liés et des FRAGMENTS de SQL
 * (jamais la forme exacte d'une requête — AGENTS.md).
 */
const requetes: { sql: string; params: unknown[] }[] = [];
let colonne570 = true;
let colonne571 = true;
const LIGNE_7: Record<string, unknown> = {
  id: '7', cle_idempotence: 'k7', brouillon_id: '42', fil_id: '3', objet: 'Relance', dest_a: ['a@b.fr'], dest_cc: [], dest_cci: [],
  demande_le: '2026-12-16T14:00:00Z', essais: 2, alerte_le: null, etat: 'attente', derniere_erreur: 'Gmail a refusé l’envoi : HTTP 429.',
  termine_le: null, prochaine_tentative_le: null,
};
/** ce que la base simulée rend aux SELECT, et le nombre de lignes touchées par les UPDATE — chaque test règle ce qu'il éprouve */
let lignesSelect: Record<string, unknown>[] = [LIGNE_7];
let lignesTouchees = 1;
const baseSimulee = async (sql: string, params: unknown[] = []) => {
  requetes.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
  if (/^SELECT/i.test(sql.trim()) || /RETURNING/i.test(sql)) return { rows: lignesSelect, rowCount: lignesSelect.length };
  return { rows: [] as Record<string, unknown>[], rowCount: lignesTouchees };
};
const q = vi.fn(baseSimulee);
// le stockage de fichiers n'est jamais touché ici : les épreuves qui déposent injectent leur propre dépôt
vi.mock('../stockage', () => ({ deposerPieceFileEnvoi: async () => ({ depose: false, motif: 'stockage simulé : non configuré' }) }));
vi.mock('../db/client', () => ({
  query: (sql: string, params?: unknown[]) => q(sql, params),
  withTransaction: async (f: (x: typeof q) => Promise<unknown>) => f(q),
}));
vi.mock('./schema', () => ({
  fileEnvoiDisponible: async () => true,
  envoiFileAttenteDisponible: async () => colonne570,
  envoiFileTransportDisponible: async () => colonne571,
  envoiIgnoreDisponible: async () => true,
  envoiInterneFileDisponible: async () => false,
  envoiHorsGestionFileDisponible: async () => false,
  envoiFileRattachementDisponible: async () => false,
}));

import {
  compterEnAttente, envoisEnCours, lignesAPrendre, lireDemande, marquerEchec, mettreEnFileTransport, MINUTES_ENVOYE_VISIBLE, reessayerMaintenant,
  remettreEnBrouillon, reporterTentative,
} from './fileEnvoiRepo';

beforeEach(() => { requetes.length = 0; colonne570 = true; colonne571 = true; lignesSelect = [LIGNE_7]; lignesTouchees = 1; q.mockClear(); q.mockImplementation(baseSimulee); });

/**
 * 🔴🔴 Arno (16/12/2026) — « Le complément propriétaire et les mails [de la nouvelle location] passent aussi par cette file (mêmes garanties), sans changer leur contenu. »
 */
describe('🔴🔴 un mail de service entre en file après un envoi direct refusé (571)', () => {
  const m = { de: 'gestion@criterimmo.fr', deNom: 'Gestion', a: ['proprietaire@exemple.test'], cc: ['copie@exemple.test'], cci: [], objet: 'Décompte', corps: 'Bonjour', corpsHtml: '<p>Bonjour</p>', messageId: '<m-1@criterimmo.fr>' };

  it('la ligne porte le transport (expéditeur, Message-ID, origine), la clé = le Message-ID, la voie « service », l’auteur « service », aucun brouillon, aucun classement', async () => {
    // le SELECT d'existence rend « pas encore en file », l'INSERT … RETURNING rend l'identifiant
    q.mockImplementation(async (sql: string, params: unknown[] = []) => {
      requetes.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
      if (/RETURNING/i.test(sql)) return { rows: [{ id: '9' }], rowCount: 1 };
      if (/^SELECT/i.test(sql.trim())) return { rows: [], rowCount: 0 };
      return { rows: [], rowCount: 1 };
    });
    expect(await mettreEnFileTransport(m, 'complément propriétaire')).toBe(9);
    const r = requetes.find((x) => x.sql.startsWith('INSERT INTO gestion_envoi_file'))!;
    expect(r.sql).toContain('INSERT INTO gestion_envoi_file');
    expect(r.sql).toContain('auteur_libelle, transport)');
    expect(r.sql).toContain('ON CONFLICT (cle_idempotence) DO NOTHING');
    expect(r.params.slice(0, 5)).toEqual(['transport:<m-1@criterimmo.fr>', null, null, null, 'service']);
    expect(JSON.parse(r.params[5] as string)).toEqual(['proprietaire@exemple.test']);
    expect(r.params[8]).toBe('Décompte');
    expect(r.params[11]).toBe('[]');                        // aucune cible de classement
    expect(r.params[12]).toBeNull();                        // aucun auteur (le service)
    expect(r.params[13]).toBe('service (complément propriétaire)');
    expect(JSON.parse(r.params[14] as string)).toEqual({ de: 'gestion@criterimmo.fr', deNom: 'Gestion', messageId: '<m-1@criterimmo.fr>', origine: 'complément propriétaire' });
  });

  /**
   * 🔴🔴 Arno (16/12/2026, 23h20) : « Les mails de service avec pièces ou images (préavis de sortie, etc.) passent AUSSI par la file d'envoi — fichiers
   * stockés dans le stockage de fichiers existant (MinIO), référencés par la file, jamais en base ».
   */
  it('🔴🔴 avec des pièces et des images : les octets sont DÉPOSÉS dans le stockage (sous l’empreinte du Message-ID), la file ne garde que les références', async () => {
    const depots: { taille: number; typeMime: string | null; empreinte: string }[] = [];
    const deposer = async (contenu: Buffer, typeMime: string | null, o: { empreinteMessage: string }) => {
      depots.push({ taille: contenu.byteLength, typeMime, empreinte: o.empreinteMessage });
      return { depose: true as const, cle: `gestion/file-envoi/${o.empreinteMessage}/${depots.length}.bin`, taille: contenu.byteLength, empreinte: 'e' };
    };
    lignesSelect = []; // pas encore en file
    const q2 = q; // la base simulée : le SELECT d'existence rend [] puis l'INSERT … RETURNING doit rendre un id
    q2.mockImplementation(async (sql: string, params: unknown[] = []) => {
      requetes.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
      if (/RETURNING/i.test(sql)) return { rows: [{ id: '11' }], rowCount: 1 };
      if (/^SELECT/i.test(sql.trim())) return { rows: [], rowCount: 0 };
      return { rows: [], rowCount: 1 };
    });
    const id = await mettreEnFileTransport({ ...m,
      pieces: [{ nom: 'préavis.pdf', typeMime: 'application/pdf', octets: Buffer.from('%PDF') }, { nom: 'bail.pdf', typeMime: null, octets: Buffer.from('xx') }],
      imagesIntegrees: [{ cid: 'logo', nom: 'logo.png', typeMime: 'image/png', octets: Buffer.from('png') }],
    }, 'préavis de sortie', { deposer });
    expect(id).toBe(11);
    expect(depots).toHaveLength(3);
    expect(new Set(depots.map((d) => d.empreinte)).size).toBe(1);        // tout sous le MÊME préfixe (l'empreinte du Message-ID)
    expect(depots[0].empreinte).toMatch(/^[0-9a-f]{32}$/);
    const insertion = requetes.find((r) => r.sql.startsWith('INSERT INTO gestion_envoi_file'))!;
    const transport = JSON.parse(insertion.params[14] as string);
    expect(transport.pieces).toEqual([
      { nom: 'préavis.pdf', typeMime: 'application/pdf', cle: `gestion/file-envoi/${depots[0].empreinte}/1.bin`, taille: 4 },
      { nom: 'bail.pdf', typeMime: null, cle: `gestion/file-envoi/${depots[0].empreinte}/2.bin`, taille: 2 },
    ]);
    expect(transport.images).toEqual([{ cid: 'logo', nom: 'logo.png', typeMime: 'image/png', cle: `gestion/file-envoi/${depots[0].empreinte}/3.bin` }]);
    expect(JSON.stringify(transport)).not.toContain('PDF');            // jamais un octet en base
    expect(insertion.params[13]).toBe('service (préavis de sortie)');
  });

  it('🔴 un dépôt qui échoue (stockage non configuré, pièce trop lourde) : `null`, rien n’est mis en file — le service garde le comportement d’avant', async () => {
    lignesSelect = [];
    const deposer = async () => ({ depose: false as const, motif: 'stockage non configuré' });
    expect(await mettreEnFileTransport({ ...m, pieces: [{ nom: 'x.pdf', typeMime: 'application/pdf', octets: Buffer.from('x') }] }, null, { deposer })).toBeNull();
    expect(requetes.some((r) => r.sql.startsWith('INSERT'))).toBe(false);
  });

  it('🔴 déjà en file (le service réessaie le même message) : la ligne existante est rendue, rien n’est déposé ni inséré deux fois', async () => {
    lignesSelect = [{ id: '5' }];
    let depots = 0;
    const id = await mettreEnFileTransport({ ...m, pieces: [{ nom: 'x.pdf', typeMime: 'application/pdf', octets: Buffer.from('x') }] }, null,
      { deposer: async () => { depots += 1; return { depose: true as const, cle: 'k', taille: 1, empreinte: 'e' }; } });
    expect(id).toBe(5);
    expect(depots).toBe(0);
    expect(requetes).toHaveLength(1);
    expect(requetes[0].sql).toContain('SELECT id::text FROM gestion_envoi_file WHERE cle_idempotence = $1');
  });

  it('🔴 sans la colonne 571 : `null`, aucune requête (le service garde le comportement d’avant)', async () => {
    colonne571 = false;
    expect(await mettreEnFileTransport(m)).toBeNull();
    expect(requetes).toHaveLength(0);
  });

  it('le transport relu porte les pièces et les images ; une référence mal formée invalide le transport entier', async () => {
    const { transportRecu } = await import('./fileEnvoi');
    const t = transportRecu({ de: 'a@b.fr', deNom: 'A', messageId: '<m@b.fr>', pieces: [{ nom: 'x.pdf', typeMime: 'application/pdf', cle: 'k1', taille: 4 }], images: [{ cid: 'c', nom: 'l.png', typeMime: 'image/png', cle: 'k2' }] });
    expect(t?.pieces).toEqual([{ nom: 'x.pdf', typeMime: 'application/pdf', cle: 'k1', taille: 4 }]);
    expect(t?.images).toEqual([{ cid: 'c', nom: 'l.png', typeMime: 'image/png', cle: 'k2' }]);
    expect(transportRecu({ de: 'a@b.fr', deNom: 'A', messageId: '<m@b.fr>', pieces: [{ nom: 'x.pdf' }] })).toBeNull();
    expect(transportRecu({ de: 'a@b.fr', deNom: 'A', messageId: '<m@b.fr>', images: 'non' })).toBeNull();
  });

  it('le travailleur relit le transport de la ligne (571) ; sans la colonne : NULL, comme pour les autres colonnes facultatives', async () => {
    lignesSelect = [{ ...LIGNE_7, voie: 'service', corps: 'Bonjour', corps_html: null, cibles: [], auteur_id: null, auteur_libelle: 'service',
      transport: { de: 'gestion@criterimmo.fr', deNom: 'Gestion', messageId: '<m-1@criterimmo.fr>' } }];
    const d = await lireDemande(7);
    expect(requetes[0].sql).toContain(', transport FROM gestion_envoi_file WHERE id = $1');
    expect(d?.transport).toEqual({ de: 'gestion@criterimmo.fr', deNom: 'Gestion', messageId: '<m-1@criterimmo.fr>', origine: null });
    // sans la colonne, la requête rend NULL (c'est la base simulée qui le dit ici) et la requête ne nomme pas la colonne
    colonne571 = false; requetes.length = 0; lignesSelect = [{ ...lignesSelect[0], transport: null }];
    expect((await lireDemande(7))?.transport).toBeNull();
    expect(requetes[0].sql).toContain('NULL::jsonb AS transport');
  });
});

describe('🔴🔴 prendre des lignes : une tentative échouée attend son heure (570)', () => {
  it('avec la 570, une ligne « attente » n’est prise que si sa prochaine tentative est passée (ou jamais posée) ; le bail des « en cours » reste', async () => {
    const lignes = await lignesAPrendre(5);
    const prise = requetes[0].sql;
    expect(prise).toContain("(etat = 'attente' AND (prochaine_tentative_le IS NULL OR prochaine_tentative_le <= now()))");
    expect(prise).toContain("etat = 'en_cours' AND (pris_le IS NULL OR pris_le < now() - ($2 || ' seconds')::interval)");
    expect(prise).toContain('FOR UPDATE SKIP LOCKED');
    expect(requetes[0].params).toEqual([5, '300']);
    // la prise : état en cours, bail posé, une tentative de plus
    expect(requetes[1].sql).toContain("SET etat = 'en_cours', pris_le = now(), essais = essais + 1");
    expect(lignes).toMatchObject([{ id: 7, essais: 2, brouillonId: 42, estUneAlerte: false }]);
  });

  it('sans la 570 : la requête d’avant, mot pour mot — une ligne « attente » est reprise à la passe suivante', async () => {
    colonne570 = false;
    await lignesAPrendre(5);
    expect(requetes[0].sql).toContain("WHERE (etat = 'attente') OR (etat = 'en_cours'");
    expect(requetes[0].sql).not.toContain('prochaine_tentative_le');
  });
});

describe('🔴🔴 reporter une tentative : la ligne reste en file, avec sa cause et son heure — jamais « Non envoyé »', () => {
  it('rend le bail, garde la cause, pose la prochaine tentative dans N secondes ; ne touche ni termine_le ni le brouillon', async () => {
    await reporterTentative(7, 'Gmail a refusé l’envoi : HTTP 429.', 20);
    expect(requetes).toHaveLength(1);
    const r = requetes[0];
    expect(r.sql).toContain("SET etat = 'attente', pris_le = NULL, derniere_erreur = $2, prochaine_tentative_le = now() + ($3 || ' seconds')::interval");
    expect(r.sql).toContain("WHERE id = $1 AND etat = 'en_cours'");
    expect(r.sql).not.toContain('termine_le');
    expect(r.sql).not.toContain('gestion_brouillon');
    expect(r.params).toEqual([7, 'Gmail a refusé l’envoi : HTTP 429.', '20']);
  });

  it('sans la 570 : la cause est gardée, la ligne rendue à la file, sans heure', async () => {
    colonne570 = false;
    await reporterTentative(7, 'cause', 120);
    expect(requetes[0].sql).toContain("SET etat = 'attente', pris_le = NULL, derniere_erreur = $2 WHERE id = $1 AND etat = 'en_cours'");
    expect(requetes[0].params).toEqual([7, 'cause']);
  });

  it('une attente absurde (négative, NaN) vaut 0 s ; une cause trop longue est coupée', async () => {
    await reporterTentative(7, 'x'.repeat(3000), Number.NaN);
    expect((requetes[0].params[1] as string).length).toBe(2000);
    expect(requetes[0].params[2]).toBe('0');
  });

  it('🔴 ce que l’écran lit : les lignes en attente, les échecs d’avant, ET les envois partis depuis peu (« Envoyé à … »), avec la prochaine tentative', async () => {
    const lignes = await envoisEnCours(null);
    const sql = requetes[0].sql;
    expect(sql).toContain("f.etat IN ('attente', 'en_cours')");
    expect(sql).toContain("OR (f.etat = 'envoye' AND f.termine_le > now() - ($2 || ' minutes')::interval)");
    expect(sql).toContain('f.prochaine_tentative_le::text AS prochaine_tentative_le');
    expect(sql).toContain('f.termine_le::text AS termine_le');
    expect(requetes[0].params).toEqual([null, String(MINUTES_ENVOYE_VISIBLE)]);
    expect(lignes[0]).toMatchObject({ id: 7, etat: 'attente', essais: 2, cause: 'Gmail a refusé l’envoi : HTTP 429.' });
    colonne570 = false; requetes.length = 0;
    await envoisEnCours(3);
    expect(requetes[0].sql).toContain('NULL::text AS prochaine_tentative_le');
    expect(requetes[0].params).toEqual([3, String(MINUTES_ENVOYE_VISIBLE)]);
  });

  it('le compteur : les mails pas encore partis', async () => {
    lignesSelect = [{ n: '3' }];
    expect(await compterEnAttente()).toBe(3);
    expect(requetes[0].sql).toContain("count(*)::text AS n FROM gestion_envoi_file WHERE etat IN ('attente', 'en_cours')");
  });

  it('🔴 « Réessayer maintenant » : la ligne en attente devient prenable tout de suite, ses pièces perdues reçoivent une nouvelle chance ; une ligne partie : sans effet', async () => {
    expect(await reessayerMaintenant(7)).toBe(true);
    expect(requetes[0].sql).toContain("UPDATE gestion_envoi_file SET prochaine_tentative_le = now() WHERE id = $1 AND etat = 'attente'");
    expect(requetes[0].params).toEqual([7]);
    expect(requetes[1].sql).toContain("UPDATE gestion_brouillon_piece SET etat = 'attente', essais = 0, pris_le = NULL, derniere_erreur = NULL");
    expect(requetes[1].sql).toContain("WHERE etat = 'echec' AND retire_le IS NULL AND brouillon_id = (SELECT brouillon_id FROM gestion_envoi_file WHERE id = $1");
    requetes.length = 0; lignesTouchees = 0;
    expect(await reessayerMaintenant(7)).toBe(false);
    expect(requetes).toHaveLength(1); // rien d'autre n'est touché
    expect(await reessayerMaintenant(0)).toBe(false);
  });

  it('les gestes d’avant (« marquer en échec », « remettre en brouillon ») existent toujours — à la main, jamais par le travailleur', async () => {
    await marquerEchec(7, 'cause');
    expect(requetes[0].sql).toContain("SET etat = 'echec'");
    await remettreEnBrouillon(42);
    expect(requetes[1].sql).toContain('UPDATE gestion_brouillon SET envoye_le = NULL');
    const { readFileSync } = await import('node:fs');
    const travailleur = readFileSync('app/lib/gestion/travailleurEnvoiReel.ts', 'utf8');
    expect(travailleur).toContain('reporterTentative,');
    expect(travailleur).not.toMatch(/\bmarquerEchec\b/);
    expect(travailleur).not.toMatch(/\bremettreEnBrouillon\b/);
  });
});

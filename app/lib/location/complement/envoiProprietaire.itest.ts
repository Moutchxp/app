import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { genererJeton, signerCsrf } from './jeton';
import { afficher, envoyer, type DepsPage } from './pagePublique';
import { fonctionsPubliques, type RequetePublique } from './publicRepo';
import { MESSAGE_DEJA_TRANSMIS, MESSAGE_ECHEC_ENVOI, MESSAGE_MERCI, MESSAGE_NEUTRE, PHRASE_MODIFICATION } from './rendu';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026) LE CAS EXACT DE LA PRODUCTION, DE BOUT EN BOUT, EN BASE RÉELLE ═══════════════════════════════════════════════════════════════
 * Production, demande n° 1 (14/12, 22h09) : bloc « Demande de décompte de charges annuelle » rempli, un PDF joint, « Envoyer » → « Ce lien n'est plus valide »,
 * rien d'enregistré. Ici : la base de RECETTE (le schéma de la production : 553, 559, 560, 561), dans UNE transaction ANNULÉE à la fin (rien n'est écrit) ;
 * la demande d'essai est créée sous l'utilisateur normal, puis `SET LOCAL ROLE svav_complement` — chaque appel de la page est jugé par PostgreSQL avec les
 * SEULS droits du rôle public, par les VRAIES fonctions (lire, déposer avec pièces, journaliser, état du lien, coordonnées). Le stockage objet est doublé.
 * Adresse : `COMPLEMENT_ITEST_URL`, sinon la recette locale. À lancer seul (jamais toute la suite d'intégration) :
 *   npx vitest run --config vitest.integration.config.ts app/lib/location/complement/envoiProprietaire.itest.ts
 */
const URL_BASE = process.env.COMPLEMENT_ITEST_URL ?? 'postgresql://localhost:5432/svav_recette';
const HOTE = 'recette.exemple.fr';
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]);
const c = new Client({ connectionString: URL_BASE });
let pret = false;
let lot: { id: string; p: string } | undefined;

const q: RequetePublique = async (sql, params) => ({ rows: (await c.query(sql, params as unknown[] | undefined)).rows as Record<string, unknown>[] });
const publiques = fonctionsPubliques(() => q);
const aujourdhui = (): string => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

function depsReelles(o: { cleStockage?: () => string } = {}): DepsPage & { stockes: string[]; effaces: string[] } {
  const stockes: string[] = [];
  const effaces: string[] = [];
  return {
    stockes, effaces,
    lire: publiques.lire, deposer: publiques.deposer, journaliser: publiques.journaliser, manquants: publiques.manquants,
    deposerAvecPieces: publiques.deposerAvecPieces, statut: publiques.statut, contact: publiques.contact, piecesDisponibles: publiques.pieces,
    // le stockage objet, doublé : une clé de la forme exigée par la 560 (ou une autre, pour forcer un refus de la base)
    stocker: async (octets) => {
      const cle = o.cleStockage?.() ?? `location/complements/entrantes/${randomUUID()}.pdf`;
      stockes.push(cle);
      return { depose: true as const, cle, taille: octets.byteLength, empreinte: createHash('sha256').update(octets).digest('hex') };
    },
    effacer: async (cle) => { effaces.push(cle); },
    apresDepot: async () => {}, apresEchec: async () => {},
    maintenant: () => Date.now(), attendre: async () => {}, aujourdhui,
  };
}

/** Une demande « décompte de charges » d'essai, et son jeton (créés sous l'utilisateur normal, dans la transaction annulée). */
async function nouvelleDemande(): Promise<{ jeton: string; empreinte: Buffer; demande: string; jetonId: string }> {
  await c.query('RESET ROLE');
  const { jeton, empreinte } = genererJeton();
  const { rows: d } = await c.query<{ id: string }>(`INSERT INTO location_complement_demande (lot_id, proprietaire_id, destinataire_email, public_adresse, public_prenom, public_nom,
      champs, cree_par_libelle) VALUES ($1, $2, 'test.envoi.decompte@example.invalid', '1 rue _TEST ENVOI DECOMPTE, 75000 Paris', 'Camille', '_TEST ENVOI DECOMPTE',
      ARRAY['decompteExercice','decompteAgo'], 'itest') RETURNING id::text`, [lot!.id, lot!.p]);
  const { rows: j } = await c.query<{ id: string }>(`INSERT INTO location_complement_jeton (demande_id, empreinte, expire_le) VALUES ($1, $2, now() + interval '30 days') RETURNING id::text`,
    [d[0]!.id, empreinte]);
  await c.query('SET LOCAL ROLE svav_complement');
  return { jeton, empreinte, demande: d[0]!.id, jetonId: j[0]!.id };
}

/** L'envoi du formulaire, comme le navigateur (multipart, avec ou sans taille annoncée). */
async function envoi(jeton: string, champs: Record<string, string>, avecLongueur = true): Promise<Request> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(champs)) fd.append(k, v);
  fd.append('piece_decompteAgo', new File([PDF], 'Décompte charges 2025.pdf', { type: 'application/pdf' }));
  const brut = new Request(`https://${HOTE}/complement/${jeton}`, { method: 'POST', body: fd });
  const corps = new Uint8Array(await brut.arrayBuffer());
  return new Request(brut.url, { method: 'POST', body: corps, headers: { host: HOTE, origin: `https://${HOTE}`, 'content-type': brut.headers.get('content-type')!,
    ...(avecLongueur ? { 'content-length': String(corps.byteLength) } : {}) } });
}

/** Ce que la base garde de la demande (lu sous l'utilisateur normal, puis le rôle public est repris). */
async function etat(demande: string, jetonId: string) {
  await c.query('RESET ROLE');
  const r = (await c.query<{ n: string }>('SELECT count(*)::text AS n FROM location_complement_reponse WHERE demande_id = $1', [demande])).rows[0]!.n;
  const p = (await c.query<{ cle: string; type_mime: string }>('SELECT cle, type_mime FROM location_complement_piece WHERE demande_id = $1 ORDER BY id', [demande])).rows;
  const j = (await c.query<{ ferme_motif: string | null }>('SELECT ferme_motif FROM location_complement_jeton WHERE id = $1', [jetonId])).rows[0]!.ferme_motif;
  const journal = (await c.query<{ e: string }>(`SELECT evenement || ':' || coalesce(resultat, '') AS e FROM location_complement_journal WHERE demande_id = $1 ORDER BY id`, [demande])).rows.map((x) => x.e);
  await c.query('SET LOCAL ROLE svav_complement');
  return { reponses: Number(r), pieces: p, ferme: j, journal };
}

beforeAll(async () => {
  vi.stubEnv('GESTION_JETON_CLE', randomBytes(32).toString('hex'));
  await c.connect();
  const { rows } = await c.query<{ ok: boolean }>(`SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement')
      AND coalesce((SELECT prosrc LIKE '%''decompteAgo''%' FROM pg_proc WHERE oid = to_regprocedure('complement_public_deposer_pieces(bytea, jsonb, text, jsonb, text, text)')), false)
      AND to_regprocedure('complement_public_statut(bytea, text)') IS NOT NULL AS ok`);
  pret = rows[0]?.ok === true;
  if (!pret) return;
  await c.query('BEGIN');
  lot = (await c.query<{ id: string; p: string }>('SELECT id::text, proprietaire_id::text AS p FROM gestion_annuaire_lot WHERE proprietaire_id IS NOT NULL ORDER BY id LIMIT 1')).rows[0];
  if (lot === undefined) pret = false;
});

afterAll(async () => {
  await c.query('ROLLBACK').catch(() => undefined);
  await c.end();
  vi.unstubAllEnvs();
});

describe('🔴🔴 le cas exact : bloc décompte + PDF, rôle svav_complement, fonctions 560 et 561', () => {
  it('la base de recette porte les migrations 560 et 561 et le rôle', () => {
    if (!pret) console.warn(`[envoiProprietaire.itest] ${URL_BASE} : migration 560/561 ou rôle absent — épreuve non jouée.`);
    expect(pret).toBe(true);
  });

  it('envoi réussi : la réponse ET sa pièce enregistrées, le jeton fermé par elle ; « Merci » ; le lien rouvert : la confirmation datée, jamais la page neutre', async () => {
    const { jeton, empreinte, demande, jetonId } = await nouvelleDemande();
    const deps = depsReelles();
    const r = await envoyer(await envoi(jeton, { csrf: signerCsrf(empreinte, Date.now()), site_web: '', decompteExercice: '2025', decompteAgo: '2026-06-12', commentaire: '' }), jeton, deps);
    const h = await r.text();
    expect([r.status, h.includes(MESSAGE_MERCI)], h.slice(0, 400)).toEqual([200, true]);
    const e = await etat(demande, jetonId);
    expect(e.reponses).toBe(1);
    expect(e.pieces).toEqual([{ cle: 'decompteAgo', type_mime: 'application/pdf' }]);
    expect(e.ferme).toBe('reponse');
    expect(e.journal).toEqual(['lecture_envoi:ok', 'envoi:ok']);
    // rechargement / lien du mail : la confirmation (la 561 lit le jeton fermé par la réponse)
    const g = await afficher(new Request(`https://${HOTE}/complement/${jeton}`, { headers: { host: HOTE } }), jeton, deps);
    const hg = await g.text();
    // 🔴🔴 (Arno, 17/12/2026) « Merci, vos informations nous ont bien été transmises le JJ/MM/AAAA. Pour toute modification, écrivez à … »
    expect([g.status, hg.includes(MESSAGE_DEJA_TRANSMIS), hg.includes(PHRASE_MODIFICATION), hg.includes(MESSAGE_NEUTRE)]).toEqual([200, true, true, false]);
    expect(hg).toMatch(/Merci, vos informations nous ont bien été transmises le \d\d\/\d\d\/\d{4}\./);
  });

  it('un envoi SANS taille annoncée (relais par morceaux) : lu et enregistré de même', async () => {
    const { jeton, empreinte, demande, jetonId } = await nouvelleDemande();
    const r = await envoyer(await envoi(jeton, { csrf: signerCsrf(empreinte, Date.now()), decompteExercice: '2025', decompteAgo: '2026-06-12' }, false), jeton, depsReelles());
    expect((await r.text()).includes(MESSAGE_MERCI)).toBe(true);
    expect((await etat(demande, jetonId)).reponses).toBe(1);
  });

  it('la base REFUSE le dépôt (pièce hors forme) : rien de consommé, le message d’échec, journalisé ; le MÊME lien, réessayé, passe', async () => {
    const { jeton, empreinte, demande, jetonId } = await nouvelleDemande();
    const mauvaise = depsReelles({ cleStockage: () => 'location/complements/entrantes/pas-une-cle.pdf' });
    const r = await envoyer(await envoi(jeton, { csrf: signerCsrf(empreinte, Date.now()), decompteExercice: '2025', decompteAgo: '2026-06-12' }), jeton, mauvaise);
    const h = await r.text();
    expect([r.status, h.includes(MESSAGE_ECHEC_ENVOI), h.includes(MESSAGE_NEUTRE)]).toEqual([200, true, false]);
    // les saisies sont rendues — 🔴🔴 (Arno, 15/12/2026, b430960e) « exercice concerné » RETIRÉ : le formulaire ne le pose plus, la valeur qu'une ancienne
    // page envoie encore (« 2025 ») est ignorée ; la date de l'AGO, elle, revient dans son champ
    expect(h).toContain('value="2026-06-12"');
    expect(h).not.toContain('name="decompteExercice"');
    expect(mauvaise.effaces).toEqual(mauvaise.stockes); // le fichier posé est effacé (rien d'orphelin)
    const apres = await etat(demande, jetonId);
    expect([apres.reponses, apres.pieces.length, apres.ferme]).toEqual([0, 0, null]); // RIEN n'est consommé
    expect(apres.journal).toEqual(['lecture_envoi:ok', 'envoi:refus_piece', 'envoi:echec_depot']);
    const r2 = await envoyer(await envoi(jeton, { csrf: signerCsrf(empreinte, Date.now()), decompteExercice: '2025', decompteAgo: '2026-06-12' }), jeton, depsReelles());
    expect((await r2.text()).includes(MESSAGE_MERCI)).toBe(true);
    const fin = await etat(demande, jetonId);
    expect([fin.reponses, fin.ferme]).toEqual([1, 'reponse']);
  });

  it('un lien inconnu : la page neutre (404)', async () => {
    await nouvelleDemande();
    const inconnu = genererJeton().jeton;
    const r = await afficher(new Request(`https://${HOTE}/complement/${inconnu}`, { headers: { host: HOTE } }), inconnu, depsReelles());
    expect([r.status, (await r.text()).includes(MESSAGE_NEUTRE)]).toEqual([404, true]);
  });
});

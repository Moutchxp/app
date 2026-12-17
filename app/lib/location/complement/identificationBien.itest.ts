import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Client as ClientPg } from 'pg';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026, après-midi) LE BIEN IDENTIFIÉ, EN BASE RÉELLE ═════════════════════════════════════════════════════════════════════════════════════
 * « ajouter le type de bien, l'étage, le numéro de lot et de porte (du logement principal), les annexes, le nom du locataire actuellement en place s'il y en a
 * un (uniquement les informations dont nous disposons, ne pas inventer) ». Ici : la base de RECETTE (567), dans UNE transaction ANNULÉE à la fin (rien n'est
 * écrit), chaque cas dans son point de sauvegarde ; des biens et locataires d'essai « _TEST » ; la page du propriétaire jugée sous le rôle `svav_complement`.
 * À lancer seul :
 *   npx vitest run --config vitest.integration.config.ts app/lib/location/complement/identificationBien.itest.ts
 */
const H = vi.hoisted(() => ({ c: null as unknown, n: 0 }));
vi.mock('../../db/client', () => {
  // 🔴 jamais un BEGIN / COMMIT / ROLLBACK de l'application sur la transaction de l'épreuve (un COMMIT l'écrirait pour de bon) : refusé, l'épreuve échoue
  const q = (text: string, params?: unknown[]) => {
    if (/^\s*(BEGIN|COMMIT|ROLLBACK|END|START\s+TRANSACTION)\b/i.test(text)) throw new Error(`épreuve : « ${text.trim().slice(0, 20)} » refusé (transaction annulée)`);
    return (H.c as ClientPg).query(text, params as never);
  };
  return {
    query: q,
    pool: { query: q, connect: async () => ({ query: q, release: () => undefined }) },
    closePool: async () => undefined,
    withTransaction: async <T,>(fn: (x: typeof q) => Promise<T>): Promise<T> => {
      const nom = `app_tx_${(H.n += 1)}`;
      await q(`SAVEPOINT ${nom}`);
      try { const r = await fn(q); await q(`RELEASE SAVEPOINT ${nom}`); return r; } catch (e) { await q(`ROLLBACK TO SAVEPOINT ${nom}`); throw e; }
    },
  };
});

const { Client } = await import('pg');
const { identificationDuBien, noterBienPublic } = await import('./identificationBienRepo');
const { genererJeton } = await import('./jeton');
const { afficher, afficherArret } = await import('./pagePublique');
const { fonctionsPubliques } = await import('./publicRepo');
type DepsPage = import('./pagePublique').DepsPage;

const URL_BASE = process.env.COMPLEMENT_ITEST_URL ?? 'postgresql://localhost:5432/svav_recette';
const HOTE = 'recette.exemple.fr';
const c = new Client({ connectionString: URL_BASE });
H.c = c;
let pret = false;
let proprio = 0;
const publiques = fonctionsPubliques(() => async (sql, params) => ({ rows: (await c.query(sql, params as unknown[] | undefined)).rows as Record<string, unknown>[] }));
const depsPage = (): DepsPage => ({
  lire: publiques.lire, deposer: publiques.deposer, journaliser: publiques.journaliser, manquants: publiques.manquants, deposerAvecPieces: publiques.deposerAvecPieces,
  statut: publiques.statut, contact: publiques.contact, piecesDisponibles: async () => false, valeurs: publiques.valeurs, bien: publiques.bien,
  apresDepot: async () => {}, apresEchec: async () => {}, maintenant: () => Date.now(), attendre: async () => {},
  aujourdhui: () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }),
});
const jour = (decalage: number): string => new Date(Date.now() + decalage * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
/** Le texte, ses espaces insécables (la typographie, éprouvée à part) lus comme des espaces. */
const lisible = (t: string | null): string | null => t?.replace(/\u00a0/g, ' ') ?? null;
const id = async (sql: string, p: unknown[]): Promise<number> => Number((await c.query<{ id: string }>(sql, p)).rows[0]!.id);

/** Un bien d'essai : seulement les colonnes données (le reste vide). */
async function bien(cle: string, o: Record<string, string | null> = {}): Promise<number> {
  const cols = Object.keys(o);
  return id(`INSERT INTO gestion_annuaire_lot (wippimmo_id, proprietaire_id, proprietaire_texte, adresse, commune, en_gestion, statut_bien_depuis${cols.map((k) => `, ${k}`).join('')})
     VALUES ($1, $2, '_TEST IDENTIFICATION', '8 rue _TEST IDENTIFICATION', 'COURBEVOIE', true, '2020-01-01'${cols.map((_, i) => `, $${i + 3}`).join('')}) RETURNING id::text`,
  [`_test-ident-${cle}`, proprio, ...cols.map((k) => o[k])]);
}
/** Un locataire d'essai et son occupation (son bail d'abord, la règle des baux). */
async function occupe(lot: number, cle: string, nom: string, prenom: string | null, entree: string, sortie: string | null): Promise<number> {
  const loc = await id(`INSERT INTO gestion_annuaire_locataire (cle_personne, wippimmo_id, nom, nom_normalise, prenom) VALUES ($1, $1, $2, lower($2), $3) RETURNING id::text`,
    [`_test-ident-${cle}`, nom, prenom]);
  const bail = await id('INSERT INTO gestion_bail (lot_id, entree, sortie) VALUES ($1, $2::date, $3::date) RETURNING id::text', [lot, entree, sortie]);
  return id(`INSERT INTO gestion_annuaire_occupation (wippimmo_id, locataire_id, lot_id, lot_wippimmo_id, entree, sortie, bail_id) VALUES ($1, $2, $3, $4, $5::date, $6::date, $7)
     RETURNING id::text`, [`_test-ident-o-${cle}`, loc, lot, `_test-ident-${lot}`, entree, sortie, bail]);
}
async function isole(fn: () => Promise<void>): Promise<void> {
  await c.query('RESET ROLE');
  await c.query('SAVEPOINT cas');
  try { await fn(); } finally { await c.query('ROLLBACK TO SAVEPOINT cas'); }
}

beforeAll(async () => {
  // la clé de signature du formulaire (jamais celle du .env) : la même règle que les autres épreuves de la page
  vi.stubEnv('GESTION_JETON_CLE', randomBytes(32).toString('hex'));
  await c.connect();
  const { rows } = await c.query<{ ok: boolean }>(`SELECT current_database() = 'svav_recette'
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'location_complement_demande' AND column_name = 'public_bien')
      AND to_regprocedure('complement_public_bien(bytea)') IS NOT NULL AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement') AS ok`);
  pret = rows[0]?.ok === true;
  if (!pret) return;
  await c.query('BEGIN');
  proprio = Number((await c.query<{ id: string }>('SELECT id::text FROM gestion_annuaire_proprietaire ORDER BY id LIMIT 1')).rows[0]?.id ?? 0);
  if (proprio === 0) pret = false;
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await c.query('ROLLBACK').catch(() => undefined);
  await c.end();
});

describe('🔴🔴 le bien identifié, en base de recette — rien n’est gardé', () => {
  it('la base de recette porte la 567 et le rôle de la page', () => {
    if (!pret) console.warn(`[identificationBien.itest] ${URL_BASE} : base autre, migration 567 ou rôle absent — épreuve non jouée.`);
    expect(pret).toBe(true);
  });

  it('tout ce qui est connu : type, étage, lot, porte ; les annexes rattachées (une détachée : non) ; les locataires EN PLACE AUJOURD’HUI seulement', () => isole(async () => {
    const lot = await bien('complet', { categorie: 'logement', type_logement: 'appartement', etage: '3', num_lot_copro: '12', porte: '31' });
    const cave = await bien('cave', { categorie: 'cave', num_lot_copro: '45' });
    const garage = await bien('garage', { nature: 'Garage', type_bien: 'Garage', num_lot_copro: '102' });
    const detachee = await bien('detachee', { categorie: 'parking', num_lot_copro: '7' });
    for (const a of [cave, garage, detachee]) await c.query(`INSERT INTO gestion_lot_annexe (annexe_id, parent_id, pose_par_libelle) VALUES ($1, $2, 'itest')`, [a, lot]);
    await c.query('UPDATE gestion_annuaire_lot SET annexe_detachee_le = now() WHERE id = $1', [detachee]);
    await occupe(lot, 'en-place', '_TEST EN PLACE', 'Léa', '2020-01-01', null);
    await occupe(lot, 'partant', '_TEST PARTANT', null, '2021-01-01', jour(60)); // préavis : sortie à venir, encore en place
    await occupe(lot, 'parti', '_TEST PARTI', 'Hugo', '2019-01-01', '2024-06-30');
    await occupe(lot, 'futur', '_TEST FUTUR', 'Zoé', jour(30), null);
    const retire = await occupe(lot, 'retire', '_TEST RETIRE', 'Max', '2020-01-01', null);
    await c.query('UPDATE gestion_annuaire_occupation SET absent_le = now() WHERE id = $1', [retire]);
    expect(lisible(await identificationDuBien(lot))).toBe('appartement, 3e étage, lot n° 12, porte 31 ; annexes : cave (lot n° 45), garage (lot n° 102) ; '
      + 'locataires en place : _TEST EN PLACE Léa, _TEST PARTANT');
  }));

  it('un bien importé : sa nature WIPPIMMO telle quelle ; un bien dont on ne sait rien, ou inconnu : RIEN (ni « — », ni « non renseigné »)', () => isole(async () => {
    expect(lisible(await identificationDuBien(await bien('importe', { nature: 'Appartement meublé', type_bien: 'Type 2' })))).toBe('appartement meublé type 2');
    expect(lisible(await identificationDuBien(await bien('vide')))).toBeNull();
    expect(lisible(await identificationDuBien(-1))).toBeNull();
  }));

  it('gardé sur la demande quand le lien part ; la page du propriétaire (rôle public, vraie fonction) le montre après l’adresse, et la page d’arrêt aussi ; un lien fermé : rien', () => isole(async () => {
    const lot = await bien('page', { categorie: 'logement', type_logement: 'studio', etage: '0', porte: 'B' });
    const texte = await identificationDuBien(lot);
    expect(lisible(texte)).toBe('studio, rez-de-chaussée, porte B');
    expect(texte).toContain('porte\u00a0B'); // la typographie (espace insécable), gardée telle quelle
    const demande = await id(`INSERT INTO location_complement_demande (lot_id, proprietaire_id, destinataire_email, public_adresse, public_prenom, public_nom, champs, cree_par_libelle)
       VALUES ($1, $2, 'test.identification@example.invalid', '8 rue _TEST IDENTIFICATION, 92400 Courbevoie', 'Camille', '_TEST IDENTIFICATION', ARRAY['etage'], 'itest')
       RETURNING id::text`, [lot, proprio]);
    await c.query(`INSERT INTO location_complement_champ (demande_id, cle) VALUES ($1, 'etage')`, [demande]);
    await noterBienPublic((s, p) => c.query(s, p as never), demande, texte);
    const { jeton, empreinte } = genererJeton();
    await c.query(`INSERT INTO location_complement_jeton (demande_id, empreinte, expire_le) VALUES ($1, $2, now() + interval '30 days')`, [demande, empreinte]);
    await c.query('SET LOCAL ROLE svav_complement');
    expect(await publiques.bien(empreinte)).toBe(texte);
    const page = await (await afficher(new Request(`https://${HOTE}/complement/${jeton}`, { headers: { host: HOTE } }), jeton, depsPage())).text();
    expect(lisible(page)).toContain('<span class="cpl-bien">8 rue _TEST IDENTIFICATION, 92400 Courbevoie</span> <span class="cpl-bien-detail" data-bien-detail>(studio, rez-de-chaussée, porte B)</span>');
    const arret = await (await afficherArret(new Request(`https://${HOTE}/complement/${jeton}/arret`, { headers: { host: HOTE } }), jeton, depsPage())).text();
    expect(lisible(arret)).toContain('data-bien-detail>(studio, rez-de-chaussée, porte B)</span> ?</p>');
    expect(await publiques.bien(Buffer.alloc(32))).toBeNull();
    await c.query('RESET ROLE');
    // (Arno, 17/12/2026, 575) un lien « remplacé » reste ouvert désormais : le lien est fermé ici par le CLASSEMENT de la demande (il ne montre plus rien)
    await c.query(`UPDATE location_complement_jeton SET ferme_le = now(), ferme_motif = 'classee' WHERE demande_id = $1`, [demande]);
    await c.query('SET LOCAL ROLE svav_complement');
    expect(await publiques.bien(empreinte)).toBeNull();
  }));
});

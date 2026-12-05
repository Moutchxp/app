import { createHash, randomBytes } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * ══ 🔴🔴 LE RÔLE `svav_complement` ÉPROUVÉ EN BASE RÉELLE (Arno, 05/12/2026 : « le rôle dédié ne peut lire ni écrire aucune autre table ») ══
 *
 * Sur la base de RECETTE (`svav_recette`, migration 553 posée), dans UNE transaction ANNULÉE à la fin : rien n'est écrit. Une demande d'essai
 * est créée sous l'utilisateur normal, puis `SET LOCAL ROLE svav_complement` — dès lors chaque requête est jugée avec les SEULS droits du
 * rôle, par PostgreSQL lui-même. Chaque table et chaque vue du schéma public sont essayées en lecture, et les tables en écriture.
 * Adresse : `COMPLEMENT_ITEST_URL`, sinon la recette locale. Absente ou sans la 553 : l'épreuve le dit et s'arrête.
 */
const URL_BASE = process.env.COMPLEMENT_ITEST_URL ?? 'postgresql://localhost:5432/svav_recette';
/** Les seules relations lisibles par TOUS (PUBLIC) : les métadonnées de PostGIS (et de son extension topologie, vides), sans aucune donnée métier. */
const METADONNEES_POSTGIS = new Set(['public.geography_columns', 'public.geometry_columns', 'public.raster_columns', 'public.raster_overviews', 'public.spatial_ref_sys',
  'topology.topology', 'topology.layer']);

const c = new Client({ connectionString: URL_BASE });
let pret = false;
let jeton = '';
const empreinte = (j: string): Buffer => createHash('sha256').update(j).digest();

async function essai<T>(f: () => Promise<T>): Promise<{ ok: true; v: T } | { ok: false; code: string; message: string }> {
  await c.query('SAVEPOINT essai');
  try {
    const v = await f();
    await c.query('RELEASE SAVEPOINT essai');
    return { ok: true, v };
  } catch (e) {
    await c.query('ROLLBACK TO SAVEPOINT essai');
    return { ok: false, code: (e as { code?: string }).code ?? '', message: (e as Error).message };
  }
}

beforeAll(async () => {
  await c.connect();
  const { rows } = await c.query<{ ok: boolean }>(`SELECT to_regprocedure('complement_public_lire(bytea, text, text, text)') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement') AS ok`);
  pret = rows[0]?.ok === true;
  if (!pret) return;
  await c.query('BEGIN');
  const { rows: l } = await c.query<{ id: string; p: string }>('SELECT id::text, proprietaire_id::text AS p FROM gestion_annuaire_lot WHERE proprietaire_id IS NOT NULL ORDER BY id LIMIT 1');
  const lot = l[0];
  if (lot === undefined) { pret = false; return; }
  jeton = randomBytes(32).toString('base64url');
  const { rows: d } = await c.query<{ id: string }>(`INSERT INTO location_complement_demande (lot_id, proprietaire_id, destinataire_email, public_adresse, public_prenom, public_nom,
      champs, cree_par_libelle) VALUES ($1, $2, 'a.jorel@sansvisavis.com', '1 rue de l''Essai, 75000 Paris', 'Camille', '_TEST ROLE COMPLEMENT', ARRAY['prenom','telephone'], 'itest')
    RETURNING id::text`, [lot.id, lot.p]);
  await c.query(`INSERT INTO location_complement_jeton (demande_id, empreinte, expire_le) VALUES ($1, $2, now() + interval '30 days')`, [d[0]?.id, empreinte(jeton)]);
  await c.query('SET LOCAL ROLE svav_complement');
});

afterAll(async () => {
  await c.query('ROLLBACK').catch(() => undefined);
  await c.end();
});

describe('svav_complement — aucun droit sur aucune table', () => {
  it('la base de recette porte la migration 553 et le rôle', () => {
    if (!pret) console.warn(`[roleComplement.itest] ${URL_BASE} : migration 553 ou rôle absent — épreuve non jouée.`);
    expect(pret).toBe(true);
  });

  it('🔴 LECTURE refusée sur CHAQUE table et vue de TOUS les schémas de la base (sauf les métadonnées PostGIS)', async () => {
    const { rows } = await essai(() => c.query<{ s: string; t: string }>(`SELECT n.nspname AS s, c.relname AS t FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp%'
        AND c.relkind IN ('r', 'v', 'm', 'p', 'f') ORDER BY 1, 2`)).then((r) => (r.ok ? r.v : { rows: [] }));
    expect(rows.length).toBeGreaterThan(100);
    const lisibles: string[] = [];
    for (const { s, t } of rows) {
      const r = await essai(() => c.query(`SELECT 1 FROM ${JSON.stringify(s)}.${JSON.stringify(t)} LIMIT 1`));
      if (r.ok) lisibles.push(`${s}.${t}`);
      else expect(r.code, `${t} : ${r.message}`).toBe('42501'); // insufficient_privilege
    }
    expect(lisibles.filter((t) => !METADONNEES_POSTGIS.has(t))).toEqual([]);
  });

  it('🔴 ÉCRITURE refusée (INSERT / UPDATE / DELETE) — y compris dans les tables de la demande elle-même', async () => {
    for (const sql of [
      `INSERT INTO location_complement_reponse (demande_id, jeton_id) VALUES (1, 1)`,
      `UPDATE location_complement_demande SET statut = 'classee'`,
      `UPDATE location_complement_jeton SET ferme_le = NULL`,
      `DELETE FROM location_complement_journal`,
      `UPDATE gestion_annuaire_lot SET commentaire = 'x'`,
      `INSERT INTO gestion_annuaire_contact (sujet, sujet_id, sorte, valeur) VALUES ('proprietaire', 1, 'email', 'x@y.fr')`,
      `DELETE FROM gestion_annuaire_proprietaire`,
      `CREATE TABLE public.intrus (id int)`,
      // (Une table TEMPORAIRE reste possible : droit TEMPORARY accordé à PUBLIC par PostgreSQL, propre à la session, sans accès à aucune donnée ;
      //  les fonctions SECURITY DEFINER qualifient chaque nom et placent pg_temp en dernier : aucune table temporaire ne peut s'y substituer.)
    ]) {
      const r = await essai(() => c.query(sql));
      expect(r.ok, sql).toBe(false);
    }
  });

  it('seules QUATRE fonctions SECURITY DEFINER lui sont exécutables : lire, déposer, journaliser, et (05/12/2026) les rubriques manquantes de la page d’arrêt', async () => {
    const r = await essai(() => c.query<{ f: string }>(`SELECT p.oid::regprocedure::text AS f FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE p.prosecdef AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND has_function_privilege('svav_complement', p.oid, 'EXECUTE') ORDER BY 1`));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.v.rows.map((x) => x.f)).toEqual([
      'complement_public_deposer(bytea,text,jsonb,text,text,text)', 'complement_public_journaliser(bytea,text,text,text,text)', 'complement_public_lire(bytea,text,text,text)',
      'complement_public_manquants(bytea)']);
  });
  it('(05/12/2026) les rubriques manquantes : les CLÉS de la demande d’un jeton valable, rien d’autre ; un jeton inconnu : rien', async () => {
    const r = await essai(() => c.query<{ r: string[] | null }>('SELECT complement_public_manquants($1) AS r', [empreinte(jeton)]));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.v.rows[0]!.r).toEqual(['prenom', 'telephone']);
    const x = await essai(() => c.query<{ r: string[] | null }>('SELECT complement_public_manquants($1) AS r', [empreinte('inconnu'.padEnd(43, 'x'))]));
    expect(x.ok && x.v.rows[0]!.r).toBeNull();
  });
});

describe('svav_complement — par les fonctions seulement, et seulement l’instantané public', () => {
  it('jeton valide : l’adresse, le prénom, le nom et les clés demandées — rien d’autre', async () => {
    const r = await essai(() => c.query('SELECT * FROM complement_public_lire($1, $2, $3, $4)', [empreinte(jeton), 'ouverture', 'itest', 'vitest']));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.v.rows).toEqual([{ etat: 'ok', adresse: '1 rue de l\'Essai, 75000 Paris', prenom: 'Camille', nom: '_TEST ROLE COMPLEMENT', champs: ['prenom', 'telephone'], civilite: null, famille: null }]); // (05/12/2026) la civilité et la famille de l'instantané public
  });
  it('jeton inconnu ou modifié d’un caractère : « invalide », sans aucune valeur', async () => {
    const modifie = `${jeton.slice(0, 3)}${jeton[3] === 'a' ? 'b' : 'a'}${jeton.slice(4)}`;
    for (const e of [empreinte(modifie), randomBytes(32), Buffer.alloc(31)]) {
      const r = await essai(() => c.query('SELECT * FROM complement_public_lire($1, $2, $3, $4)', [e, 'ouverture', 'itest', 'vitest']));
      if (r.ok) expect(r.v.rows).toEqual([{ etat: 'invalide', adresse: null, prenom: null, nom: null, champs: null, civilite: null, famille: null }]);
      else expect.unreachable(r.message);
    }
  });
  it('🔴 un champ non demandé est refusé ; la réponse valide est déposée et FERME le jeton ; le rejeu est « invalide »', async () => {
    const deposer = (v: object) => essai(() => c.query<{ r: string }>('SELECT complement_public_deposer($1, $2, $3::jsonb, $4, $5, $6) AS r',
      [empreinte(jeton), 'reponse', JSON.stringify(v), null, 'itest', 'vitest']));
    const intrus = await deposer({ prenom: 'A', email: 'pirate@exemple.fr' });
    expect(intrus.ok && intrus.v.rows[0]?.r).toBe('refus');
    const bon = await deposer({ prenom: 'Camille' });
    expect(bon.ok && bon.v.rows[0]?.r).toBe('ok');
    const rejeu = await deposer({ prenom: 'Autre' });
    expect(rejeu.ok && rejeu.v.rows[0]?.r).toBe('invalide');
    const relu = await essai(() => c.query('SELECT etat FROM complement_public_lire($1, $2, $3, $4)', [empreinte(jeton), 'ouverture', 'itest', 'vitest']));
    expect(relu.ok && relu.v.rows[0]).toEqual({ etat: 'invalide' });
  });
  it('le rôle ne peut toujours pas relire ce qu’il a déposé', async () => {
    const r = await essai(() => c.query('SELECT valeurs FROM location_complement_reponse'));
    expect(r.ok).toBe(false);
  });
});

import type { Client as ClientPg } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026, migration 576) L'ALERTE DU CRÉATEUR QUAND UN COLLABORATEUR MODIFIE SON ÉVÉNEMENT — EN BASE RÉELLE ═════════════════════════════
 * « lorsqu'un collègue apporte des informations ou des modifications dans un événement qui n'a pas été créé par lui, alors le créateur de l'événement reçoit
 * une alerte » ; « Tests (déclencheur, créateur exclu, autres collègues sans alerte, remontée en tête, extinction après le dernier « Vu », réapparition après
 * nouvelle modification). »
 * Les gestes sont rejoués par les VRAIES fonctions (`ajouterEtapeManuelle`, `noterModificationEtape`, `enregistrerVisite`, `marquerVu`) et relus par celles
 * des écrans (`resumesNouveautes` : la liste ; `nouveautesDeLaFrise` : la fiche), sur la base de RECETTE, dans UNE transaction ANNULÉE (rien n'est écrit).
 * Dans une transaction, `now()` ne bouge pas : une action « plus tard » est posée à un instant écrit (`+ 1 seconde`), comme la route l'aurait posée ensuite.
 * Décision d'Arno du 18/12/2026 : « quand le créateur modifie lui-même un élément changé par un collègue, cela compte comme « Vu » pour cet élément ».
 * À lancer seul :
 *   npx vitest run --config vitest.integration.config.ts app/lib/gestion/nouveautesColleguesVu.itest.ts
 */
const H = vi.hoisted(() => ({ c: null as unknown, n: 0 }));
vi.mock('../db/client', () => {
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
const { enregistrerVisite, marquerVu, noterModificationEtape, nouveautesDeLaFrise, resumesNouveautes, ACTION_JOURNAL_VU } = await import('./nouveautesColleguesRepo');
const { ajouterEtapeManuelle } = await import('./mongaEtapeRepo');
const { nombreDElementsTiers, remonterLesAlertes, seuilDeLElement } = await import('./nouveautesCollegues');

const URL_BASE = process.env.SUIVIS_ITEST_URL ?? 'postgresql://localhost:5432/svav_recette';
const c = new Client({ connectionString: URL_BASE });
H.c = c;
let pret = false;
const ESSAI = '_TEST ALERTE CRÉATEUR ITEST';
const CREATEUR = { id: 11, libelle: 'essai.createur+itest@test.invalid' };
const COLLEGUE = { id: 12, libelle: 'essai.collegue+itest@test.invalid' };
let tiers = { id: 0, libelle: 'essai.tiers+itest@test.invalid' };
let e1 = 0; let e2 = 0;
let noteCreateur = 0; let noteCollegue = 0; let modifNoteCreateur = 0;

const val = async <T,>(sql: string, p: unknown[] = []): Promise<T> => (await c.query(sql, p as never)).rows[0] as T;
/** Une note posée par la VRAIE fonction de la route d'ajout (« + » de la frise), au nom de `qui`. */
const note = (evenementId: number, qui: { id: number; libelle: string }, texte: string): Promise<number> => ajouterEtapeManuelle({
  evenementId, type: 'note', survenuLe: '2026-12-17T12:00:00+01:00', heureConnue: false, jourConnu: true, texte: `${ESSAI} — ${texte}`,
  montantCents: null, pieceNom: null, titre: null, parId: qui.id, parLibelle: qui.libelle,
});
const resume = async (qui: { id: number; libelle: string }, id: number) => (await resumesNouveautes(qui, [id])).get(id);

beforeAll(async () => {
  try { await c.connect(); } catch { return; }
  const { rows } = await c.query<{ b: string; t: boolean }>(`SELECT current_database() AS b, to_regclass('public.gestion_etape_vu') IS NOT NULL AS t`);
  if (rows[0]?.b !== 'svav_recette' || rows[0]?.t !== true) return;
  await c.query('BEGIN');
  // deux événements d'essai, créés par le compte d'essai « créateur » (11) ; des références libres
  const refs = (await c.query<{ r: string }>(`SELECT 'GES-2099-' || lpad(n::text, 6, '0') AS r FROM generate_series(990576, 990600) n
    WHERE NOT EXISTS (SELECT 1 FROM gestion_evenement e WHERE e.reference = 'GES-2099-' || lpad(n::text, 6, '0')) ORDER BY n LIMIT 2`)).rows.map((x) => x.r);
  const ev = async (ref: string, n: number) => Number((await val<{ id: string }>(`INSERT INTO gestion_evenement (reference, objet, ouvert_par, ouvert_par_libelle)
    VALUES ($1, $2, 11, 'Essai _TEST Créateur') RETURNING id::text`, [ref, `${ESSAI} ${n}`])).id);
  e1 = await ev(refs[0], 1);
  e2 = await ev(refs[1], 2);
  // un troisième collègue, étranger à l'événement (sans mot de passe utilisable ; annulé avec le reste)
  tiers = { id: Number((await val<{ id: string }>(`INSERT INTO admin_utilisateur (identifiant, mot_de_passe, role, prenom, nom)
    SELECT 'itest-alerte-tiers@test.invalid', 'itest-inutilisable', role, 'Essai', '_TEST Tiers itest' FROM admin_utilisateur WHERE id = 12 RETURNING id::text`)).id),
  libelle: 'itest-alerte-tiers@test.invalid' };
  pret = true;
}, 30000);
afterAll(async () => { if (pret) await c.query('ROLLBACK'); await c.end().catch(() => undefined); });

describe('🔴🔴 l’alerte du créateur sur la base de recette (transaction annulée)', () => {
  it('la base de recette est là, avec la 576 (sinon RIEN ne serait éprouvé : l’épreuve échoue au lieu de passer à vide)', () => {
    expect(pret).toBe(true);
  });

  it('CRÉATEUR EXCLU : ce que le créateur fait dans son propre événement (une note ; une autre, puis sa modification) ne déclenche rien', async () => {
    if (!pret) return;
    noteCreateur = await note(e1, CREATEUR, 'note du créateur');
    /* (Arno, 18/12/2026) la modification du créateur vaut « Vu » pour SON élément : elle porte ici sur une autre note que celle que la collègue modifie
       ensuite — dans la transaction, `now()` est figé, et deux modifications du même élément auraient le même instant (« MODIFIER, C'EST VOIR » plus bas). */
    const autre = await note(e1, CREATEUR, 'autre note du créateur');
    await noterModificationEtape(autre, CREATEUR, 'modification');
    expect(await resume(CREATEUR, e1)).toBeUndefined();
  });

  it('DÉCLENCHEUR : une note ajoutée par une collègue, puis la note du créateur modifiée par elle — l’alerte du créateur, sous la règle du « Vu »', async () => {
    if (!pret) return;
    noteCollegue = await note(e1, COLLEGUE, 'note de la collègue');
    await noterModificationEtape(noteCreateur, COLLEGUE, 'modification');
    modifNoteCreateur = Number((await val<{ id: string }>(`SELECT max(id)::text AS id FROM gestion_etape_modification WHERE etape_id = $1 AND par = 12`, [noteCreateur])).id);
    const r = await resume(CREATEUR, e1);
    expect(r).toMatchObject({ commentaires: 2, etapes: 0, gestes: ['ajout', 'modification'], parVu: true });
    expect(r?.auteurs).toEqual(['Essai _TEST COLLÈGUE']);
    const maintenant = (await val<{ t: string }>(`SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS t`)).t;
    expect(r?.derniere).toBe(maintenant);
  });

  it('AUTRES COLLÈGUES SANS ALERTE : ni la collègue qui a modifié, ni un troisième — aucune ligne, aucune frise en rouge', async () => {
    if (!pret) return;
    expect(await resume(COLLEGUE, e1)).toBeUndefined();
    expect(await resume(tiers, e1)).toBeUndefined();
    expect(await nouveautesDeLaFrise(e1, COLLEGUE, [noteCreateur, noteCollegue])).toBeNull();
    expect(await nouveautesDeLaFrise(e1, tiers, [noteCreateur, noteCollegue])).toBeNull();
  });

  it('LA VISITE N’ÉTEINT PLUS RIEN (576) : le créateur ouvre la fiche, l’alerte reste ; la frise lui donne chaque élément, sa version, rien de vu', async () => {
    if (!pret) return;
    expect((await enregistrerVisite(e1, CREATEUR))?.estCreateur).toBe(true);
    expect((await resume(CREATEUR, e1))?.commentaires).toBe(2);
    const f = await nouveautesDeLaFrise(e1, CREATEUR, [noteCreateur, noteCollegue]);
    expect(f?.parVu?.vus).toEqual({});
    expect(f?.parVu?.seuil).toBe(f?.depuis); // aucune visite d'avant la 576 sur cet événement neuf : la mise en service
    expect(f?.actions[String(noteCollegue)]?.map((a) => [a.geste, a.version])).toEqual([['ajout', 'ajout']]);
    expect(f?.actions[String(noteCreateur)]?.map((a) => [a.geste, a.version])).toEqual([['modification', `m${modifNoteCreateur}`]]);
  });

  it('REMONTÉE EN TÊTE : deux événements en alerte passent devant les autres, le plus récemment modifié d’abord, quel que soit l’ordre reçu', async () => {
    if (!pret) return;
    // e2 : une note de la collègue AVANT la mise en service de la 576, déjà vue par une visite d'avant ; une autre APRÈS cette visite (non vue)
    await c.query(`INSERT INTO gestion_monga_etape (evenement_id, type, survenu_le, source, cree_par, cree_par_libelle, cree_le, texte)
      SELECT $1, 'note', now(), 'manuelle', 12, $2, d.depuis - interval '2 hours', $3 FROM gestion_etape_vu_depart d`, [e2, COLLEGUE.libelle, `${ESSAI} — e2 ancienne`]);
    await c.query(`INSERT INTO gestion_evenement_visite (evenement_id, utilisateur_id, visite_le) SELECT $1, 11, d.depuis - interval '1 hour' FROM gestion_etape_vu_depart d`, [e2]);
    await c.query(`INSERT INTO gestion_monga_etape (evenement_id, type, survenu_le, source, cree_par, cree_par_libelle, cree_le, texte)
      SELECT $1, 'note', now(), 'manuelle', 12, $2, d.depuis - interval '30 minutes', $3 FROM gestion_etape_vu_depart d`, [e2, COLLEGUE.libelle, `${ESSAI} — e2 après la visite`]);
    const r2 = await resume(CREATEUR, e2);
    expect(r2?.commentaires).toBe(1); // la note vue par la visite d'avant la 576 ne revient pas
    const resumes = await resumesNouveautes(CREATEUR, [e1, e2]);
    const cartes = [{ id: 999999001 }, { id: e2 }, { id: 999999002 }, { id: e1 }];
    const ordre = remonterLesAlertes(cartes, (x) => resumes.get(x.id)?.derniere ?? null).map((x) => x.id);
    expect(ordre).toEqual([e1, e2, 999999001, 999999002]);
  });

  it('EXTINCTION APRÈS LE DERNIER « VU » : un « Vu » par élément (la version vue, qui, quand, journalisé) ; le premier ne suffit pas, le dernier éteint', async () => {
    if (!pret) return;
    const journalAvant = Number((await val<{ n: string }>(`SELECT count(*)::text AS n FROM gestion_journal WHERE entite = 'evenement' AND entite_id = $1 AND action = $2`, [e1, ACTION_JOURNAL_VU])).n);
    expect(await marquerVu(e1, noteCollegue, 'ajout', CREATEUR)).toMatchObject({ etat: 'ok' });
    expect((await resume(CREATEUR, e1))?.commentaires).toBe(1);
    expect(await marquerVu(e1, noteCreateur, `m${modifNoteCreateur}`, CREATEUR)).toMatchObject({ etat: 'ok' });
    expect(await resume(CREATEUR, e1)).toBeUndefined();
    const vus = (await c.query<{ etape: string; version: string; par: string; par_libelle: string }>(
      `SELECT etape_id::text AS etape, version, par::text AS par, par_libelle FROM gestion_etape_vu WHERE evenement_id = $1 ORDER BY id`, [e1])).rows;
    expect(vus).toEqual([
      { etape: String(noteCollegue), version: 'ajout', par: '11', par_libelle: CREATEUR.libelle },
      { etape: String(noteCreateur), version: `m${modifNoteCreateur}`, par: '11', par_libelle: CREATEUR.libelle },
    ]);
    const journal = (await c.query<{ v: string; a: string }>(`SELECT valeur_apres AS v, auteur_id::text AS a FROM gestion_journal
      WHERE entite = 'evenement' AND entite_id = $1 AND action = $2 ORDER BY id`, [e1, ACTION_JOURNAL_VU])).rows;
    expect(journal.length - journalAvant).toBe(2);
    expect(journal.slice(-2)).toEqual([{ v: `${noteCollegue}:ajout`, a: '11' }, { v: `${noteCreateur}:m${modifNoteCreateur}`, a: '11' }]);
    // la frise : chaque élément vu jusqu'à sa version
    const f = await nouveautesDeLaFrise(e1, CREATEUR, [noteCreateur, noteCollegue]);
    expect(Object.keys(f?.parVu?.vus ?? {}).sort()).toEqual([String(noteCollegue), String(noteCreateur)].sort());
  });

  it('RÉAPPARITION : l’élément vu, de nouveau modifié par la collègue, redevient non vu — l’ancienne version redite « Vu » n’y change rien ; la nouvelle, si', async () => {
    if (!pret) return;
    // la collègue modifie de nouveau sa note, PLUS TARD (dans la transaction, `now()` est figé : l'instant est écrit)
    const m = Number((await val<{ id: string }>(`INSERT INTO gestion_etape_modification (etape_id, par, par_libelle, geste, le)
      VALUES ($1, 12, $2, 'modification', now() + interval '1 second') RETURNING id::text`, [noteCollegue, COLLEGUE.libelle])).id);
    const r = await resume(CREATEUR, e1);
    expect(r).toMatchObject({ commentaires: 1, gestes: ['modification'], parVu: true });
    const f = await nouveautesDeLaFrise(e1, CREATEUR, [noteCreateur, noteCollegue]);
    expect(f?.actions[String(noteCollegue)]?.map((a) => a.version)).toEqual(['ajout', `m${m}`]);
    const nVus = async () => Number((await val<{ n: string }>(`SELECT count(*)::text AS n FROM gestion_etape_vu WHERE evenement_id = $1`, [e1])).n);
    const avant = await nVus();
    expect(await marquerVu(e1, noteCollegue, 'ajout', CREATEUR)).toMatchObject({ etat: 'ok' }); // déjà vue : rien de plus n'est écrit
    expect(await nVus()).toBe(avant);
    expect((await resume(CREATEUR, e1))?.commentaires).toBe(1);
    expect(await marquerVu(e1, noteCollegue, `m${m}`, CREATEUR)).toMatchObject({ etat: 'ok' });
    expect(await resume(CREATEUR, e1)).toBeUndefined();
    expect(await nVus()).toBe(avant + 1);
  });

  it('🔴🔴 MODIFIER, C’EST VOIR (Arno, 18/12/2026) : le créateur modifie lui-même l’élément changé par la collègue — vu, pour CET élément seulement, rien de plus n’est écrit ; une modification de la collègue faite APRÈS rallume', async () => {
    if (!pret) return;
    // dans la transaction, `now()` est figé : chaque modification est posée à son instant, dans l'ordre où elle est faite (comme la route l'aurait notée)
    const modifier = async (etape: number, qui: { id: number; libelle: string }, secondes: number): Promise<void> => {
      await c.query(`INSERT INTO gestion_etape_modification (etape_id, par, par_libelle, geste, le)
        VALUES ($1, $2, $3, 'modification', now() + make_interval(secs => $4))`, [etape, qui.id, qui.libelle, secondes]);
    };
    const instant = async (secondes: number): Promise<string> => (await val<{ t: string }>(
      `SELECT to_char((now() + make_interval(secs => $1)) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS t`, [secondes])).t;
    const compte = async (sql: string): Promise<number> => Number((await val<{ n: string }>(sql, [e1])).n);
    const nVus = () => compte('SELECT count(*)::text AS n FROM gestion_etape_vu WHERE evenement_id = $1');
    const nJournal = () => compte(`SELECT count(*)::text AS n FROM gestion_journal WHERE entite = 'evenement' AND entite_id = $1 AND action = '${ACTION_JOURNAL_VU}'`);
    // la collègue modifie les deux notes : deux éléments à voir
    await modifier(noteCreateur, COLLEGUE, 2);
    await modifier(noteCollegue, COLLEGUE, 2);
    expect((await resume(CREATEUR, e1))?.commentaires).toBe(2);
    const vusAvant = await nVus();
    const journalAvant = await nJournal();
    // le créateur modifie SA note, après elle : cette note est vue ; celle de la collègue reste à voir
    await modifier(noteCreateur, CREATEUR, 3);
    const r = await resume(CREATEUR, e1);
    expect(r).toMatchObject({ commentaires: 1, gestes: ['modification'], parVu: true });
    expect(r?.derniere).toBe(await instant(2));
    const f = await nouveautesDeLaFrise(e1, CREATEUR, [noteCreateur, noteCollegue]);
    const parVu = f?.parVu;
    expect(parVu?.vus[String(noteCreateur)]).toBe(await instant(3));
    expect(f !== null && parVu !== undefined ? nombreDElementsTiers(f, 'non_vues', (id) => seuilDeLElement(parVu, id)) : -1).toBe(1);
    // rien de plus n'est écrit : ni « Vu », ni journal (sa modification est la trace : qui, quand)
    expect(await nVus()).toBe(vusAvant);
    expect(await nJournal()).toBe(journalAvant);
    // il modifie aussi la note de la collègue : plus rien à voir
    await modifier(noteCollegue, CREATEUR, 4);
    expect(await resume(CREATEUR, e1)).toBeUndefined();
    // la collègue la modifie de nouveau, APRÈS lui : l'alerte revient, sur cet élément
    await modifier(noteCollegue, COLLEGUE, 5);
    expect(await resume(CREATEUR, e1)).toMatchObject({ commentaires: 1, gestes: ['modification'], derniere: await instant(5), parVu: true });
  });

  it('« VU » REFUSÉ, sans rien écrire : par la collègue, sur l’élément d’un autre événement, sur l’ajout du créateur lui-même', async () => {
    if (!pret) return;
    const n = async () => Number((await val<{ n: string }>(`SELECT count(*)::text AS n FROM gestion_etape_vu`)).n);
    const avant = await n();
    expect(await marquerVu(e1, noteCollegue, 'ajout', COLLEGUE)).toMatchObject({ etat: 'refus', statut: 403 });
    const autre = Number((await val<{ id: string }>(`SELECT min(id)::text AS id FROM gestion_monga_etape WHERE evenement_id = $1`, [e2])).id);
    expect(await marquerVu(e1, autre, 'ajout', CREATEUR)).toMatchObject({ etat: 'refus', statut: 404 });
    expect(await marquerVu(e1, noteCreateur, 'ajout', CREATEUR)).toMatchObject({ etat: 'refus', statut: 409 });
    expect(await n()).toBe(avant);
  });

  it('RIEN NE S’EFFACE : un « Vu » ne se modifie ni ne se supprime (ajout seul, en base)', async () => {
    if (!pret) return;
    for (const sql of ['UPDATE gestion_etape_vu SET version = version WHERE evenement_id = $1', 'DELETE FROM gestion_etape_vu WHERE evenement_id = $1']) {
      await c.query('SAVEPOINT essai_ajout_seul');
      await expect(c.query(sql, [e1])).rejects.toThrow();
      await c.query('ROLLBACK TO SAVEPOINT essai_ajout_seul');
    }
  });
});

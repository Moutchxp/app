import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Client as ClientPg } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026, après-midi) LE DÉCOMPTE ENVOYÉ À ADDOC, EN BASE RÉELLE ═══════════════════════════════════════════════════════════════════════════
 * « Jamais deux envois automatiques pour le même fichier » ; « En cas d'échec : alerte et bouton « Renvoyer à Addoc » » ; les locataires en attente de
 * restitution des 20 % (la règle de l'écran « 20 % à restituer »). Ici : la base de RECETTE (566), dans UNE transaction ANNULÉE à la fin (rien n'est écrit,
 * journal compris), chaque cas dans son point de sauvegarde. Aucun mail ne part (envoi doublé). À lancer seul :
 *   npx vitest run --config vitest.integration.config.ts app/lib/location/complement/addoc.itest.ts
 */
const H = vi.hoisted(() => ({ c: null as unknown, n: 0 }));
vi.mock('../../db/client', () => {
  // 🔴 jamais un BEGIN / COMMIT / ROLLBACK de l'application sur la transaction de l'épreuve (un COMMIT l'écrirait pour de bon) : refusé, l'épreuve échoue
  const q = (text: string, params?: unknown[]) => {
    if (/^\s*(BEGIN|COMMIT|ROLLBACK|END|START\s+TRANSACTION)\b/i.test(text)) throw new Error(`épreuve : « ${text.trim().slice(0, 20)} » refusé (transaction annulée)`);
    return (H.c as ClientPg).query(text, params as never);
  };
  const client = () => {
    const pile: string[] = [];
    return {
      query: (text: string, params?: unknown[]) => {
        const t = text.trim().replace(/;$/, '').toUpperCase();
        if (t === 'BEGIN') { const n = `app_cx_${(H.n += 1)}`; pile.push(n); return (H.c as ClientPg).query(`SAVEPOINT ${n}`); }
        if (t === 'COMMIT') { const n = pile.pop(); return n === undefined ? Promise.resolve({ rows: [] }) : (H.c as ClientPg).query(`RELEASE SAVEPOINT ${n}`); }
        if (t === 'ROLLBACK') { const n = pile.pop(); return n === undefined ? Promise.resolve({ rows: [] }) : (H.c as ClientPg).query(`ROLLBACK TO SAVEPOINT ${n}`); }
        return q(text, params);
      },
      release: () => undefined,
    };
  };
  return {
    query: q,
    pool: { query: q, connect: async () => client() },
    closePool: async () => undefined,
    withTransaction: async <T,>(fn: (x: typeof q) => Promise<T>): Promise<T> => {
      const nom = `app_tx_${(H.n += 1)}`;
      await q(`SAVEPOINT ${nom}`);
      try { const r = await fn(q); await q(`RELEASE SAVEPOINT ${nom}`); return r; } catch (e) { await q(`ROLLBACK TO SAVEPOINT ${nom}`); throw e; }
    },
  };
});

const { Client } = await import('pg');
const { envoyerDecompteAAddoc, locatairesEnAttenteDeRestitution, renvoyerAAddoc } = await import('./addocRepo');
const { piecesDesDemandes } = await import('./piecesRepo');
type DepsAddoc = import('./addocRepo').DepsAddoc;

const URL_BASE = process.env.COMPLEMENT_ITEST_URL ?? 'postgresql://localhost:5432/svav_recette';
const c = new Client({ connectionString: URL_BASE });
H.c = c;
let pret = false;
let lot: { id: string; p: string } | undefined;
const AUTO = { id: null, libelle: 'itest Addoc (automatique)' };
const COLLEGUE = { id: null, libelle: 'itest Addoc (collaborateur)' };
const envois: { a: string[]; objet: string; pieces: number }[] = [];
const deps = (ok: boolean): DepsAddoc => ({
  envoyer: async (m) => { envois.push({ a: m.a, objet: m.objet, pieces: (m.pieces ?? []).length }); return ok ? { ok: true, a: m.a, redirige: false } : { ok: false, motif: 'refus de la messagerie (essai)' }; },
  octets: async () => new TextEncoder().encode('%PDF-1.7 _TEST'), adresse: async () => 'test.addoc@example.invalid', signature: async () => '',
  classer: async () => ({ messageId: null, classe: false, motif: 'itest' }),
});

/** Une demande d'essai, sa réponse et UN décompte joint (comme la page publique les dépose), sous l'utilisateur normal. */
async function reponseAvecDecompte(): Promise<{ demande: number; reponse: number; piece: number }> {
  const { rows: d } = await c.query<{ id: string }>(`INSERT INTO location_complement_demande (lot_id, proprietaire_id, destinataire_email, public_adresse, public_prenom, public_nom,
      champs, cree_par_libelle) VALUES ($1, $2, 'test.addoc@example.invalid', '1 rue _TEST ADDOC, 75000 Paris', 'Camille', '_TEST ADDOC', ARRAY['decompteAgo'], 'itest') RETURNING id::text`,
    [lot!.id, lot!.p]);
  const demande = Number(d[0]!.id);
  const { rows: j } = await c.query<{ id: string }>(`INSERT INTO location_complement_jeton (demande_id, empreinte, expire_le) VALUES ($1, $2, now() + interval '30 days') RETURNING id::text`,
    [demande, randomBytes(32)]);
  const { rows: r } = await c.query<{ id: string }>(`INSERT INTO location_complement_reponse (demande_id, jeton_id, valeurs) VALUES ($1, $2, $3::jsonb) RETURNING id::text`,
    [demande, Number(j[0]!.id), JSON.stringify({ decompteAgo: '2026-06-12' })]);
  const reponse = Number(r[0]!.id);
  const { rows: p } = await c.query<{ id: string }>(`INSERT INTO location_complement_piece (demande_id, reponse_id, cle, nom, type_mime, taille, empreinte, cle_stockage)
      VALUES ($1, $2, 'decompteAgo', '_TEST décompte 2025.pdf', 'application/pdf', 14, $3, $4) RETURNING id::text`,
    [demande, reponse, createHash('sha256').update('x').digest('hex'), `location/complements/entrantes/${randomUUID()}.pdf`]);
  return { demande, reponse, piece: Number(p[0]!.id) };
}
const lignes = async (piece: number) => (await c.query<{ etat: string; automatique: boolean; destinataire: string; motif: string | null; par: string }>(`SELECT etat, automatique, destinataire,
  motif, auteur_libelle AS par FROM location_complement_piece_addoc WHERE piece_id = $1 ORDER BY id`, [piece])).rows;
async function isole(fn: () => Promise<void>): Promise<void> {
  await c.query('SAVEPOINT cas');
  envois.length = 0;
  try { await fn(); } finally { await c.query('ROLLBACK TO SAVEPOINT cas'); }
}

beforeAll(async () => {
  await c.connect();
  const { rows } = await c.query<{ ok: boolean }>(`SELECT current_database() = 'svav_recette' AND to_regclass('public.location_complement_piece_addoc') IS NOT NULL AS ok`);
  pret = rows[0]?.ok === true;
  if (!pret) return;
  await c.query('BEGIN');
  lot = (await c.query<{ id: string; p: string }>(`SELECT id::text, proprietaire_id::text AS p FROM gestion_annuaire_lot WHERE proprietaire_id IS NOT NULL AND adresse IS NOT NULL
    ORDER BY id LIMIT 1`)).rows[0];
  if (lot === undefined) pret = false;
});
afterAll(async () => {
  await c.query('ROLLBACK').catch(() => undefined);
  await c.end();
});

describe('🔴🔴 le décompte à Addoc, en base de recette — rien n’est gardé', () => {
  it('la base de recette porte la 566', () => {
    if (!pret) console.warn(`[addoc.itest] ${URL_BASE} : base autre ou migration 566 absente — épreuve non jouée.`);
    expect(pret).toBe(true);
  });

  it('AUTOMATIQUE une fois : envoyé, noté ; une seconde fois : rien ne part ; la base refuse elle-même un second envoi automatique du même fichier', () => isole(async () => {
    const r = await reponseAvecDecompte();
    expect(await envoyerDecompteAAddoc({ demandeId: r.demande, reponseId: r.reponse, automatique: true, auteur: AUTO }, deps(true))).toEqual({ etat: 'envoye', fichiers: 1, mails: 1 });
    expect(envois).toEqual([{ a: ['test.addoc@example.invalid'], objet: 'Décompte de charges annuelle — 1 rue _TEST ADDOC, 75000 Paris — _TEST ADDOC Camille', pieces: 1 }]);
    expect(await lignes(r.piece)).toEqual([{ etat: 'envoye', automatique: true, destinataire: 'test.addoc@example.invalid', motif: null, par: AUTO.libelle }]);
    // une seconde passe automatique : rien
    expect(await envoyerDecompteAAddoc({ demandeId: r.demande, reponseId: r.reponse, automatique: true, auteur: AUTO }, deps(true))).toEqual({ etat: 'rien', motif: 'Aucun décompte à envoyer à Addoc.' });
    expect(envois).toHaveLength(1);
    // la base : un second envoi automatique du même fichier est REFUSÉ (index unique)
    await c.query('SAVEPOINT doublon');
    await expect(c.query(`INSERT INTO location_complement_piece_addoc (piece_id, demande_id, etat, automatique, auteur_libelle) VALUES ($1, $2, 'envoye', true, 'itest')`, [r.piece, r.demande]))
      .rejects.toThrow(/location_complement_piece_addoc_auto_unique/);
    await c.query('ROLLBACK TO SAVEPOINT doublon');
    // et le journal le dit
    expect((await c.query<{ e: string }>(`SELECT evenement || ':' || resultat AS e FROM location_complement_journal WHERE demande_id = $1 ORDER BY id`, [r.demande])).rows.map((x) => x.e))
      .toEqual(['mail_addoc:envoye']);
  }));

  it('un ÉCHEC : noté (l’alerte) ; « Renvoyer à Addoc » le renvoie, au nom du collaborateur ; le dernier état : envoyé (renvoyé)', () => isole(async () => {
    const r = await reponseAvecDecompte();
    expect(await envoyerDecompteAAddoc({ demandeId: r.demande, reponseId: r.reponse, automatique: true, auteur: AUTO }, deps(false))).toEqual({ etat: 'echec', motif: 'refus de la messagerie (essai)' });
    expect((await piecesDesDemandes([r.demande]))[0]!.addoc).toMatchObject({ etat: 'echec', motif: 'refus de la messagerie (essai)', automatique: true });
    expect(await renvoyerAAddoc(r.demande, COLLEGUE, deps(true))).toEqual({ etat: 'ok', data: { etat: 'envoye', fichiers: 1, mails: 1 } });
    expect((await lignes(r.piece)).map((x) => [x.etat, x.automatique, x.par])).toEqual([['echec', true, AUTO.libelle], ['envoye', false, COLLEGUE.libelle]]);
    expect((await piecesDesDemandes([r.demande]))[0]!.addoc).toMatchObject({ etat: 'envoye', automatique: false });
    // plus rien à renvoyer
    expect(await renvoyerAAddoc(r.demande, COLLEGUE, deps(true))).toEqual({ etat: 'refus', motif: 'Aucun décompte à renvoyer : tout est déjà parti à Addoc.' });
  }));

  it('les locataires en attente de restitution des 20 % : ceux de l’écran « 20 % à restituer » pour ce bien ; un bien sans sortie retenue : aucun', () => isole(async () => {
    const { rows } = await c.query<{ lot: string; n: string }>(`SELECT s.lot_id::text AS lot, count(*)::text AS n FROM gestion_location_sortie_validee s
      WHERE s.retenue_20 AND NOT EXISTS (SELECT 1 FROM gestion_annuaire_occupation o WHERE o.id = ANY(s.occupation_ids) AND o.sortie IS NULL)
        AND NOT EXISTS (SELECT 1 FROM gestion_location_restitution_vingt f WHERE f.sortie_validee_id = s.id AND f.geste = 'faite'
          AND NOT EXISTS (SELECT 1 FROM gestion_location_restitution_vingt a WHERE a.annule_id = f.id))
      GROUP BY s.lot_id ORDER BY s.lot_id LIMIT 1`);
    if (rows[0] !== undefined) {
      const l = await locatairesEnAttenteDeRestitution(Number(rows[0].lot));
      expect(l).toHaveLength(Number(rows[0].n));
      expect(l.every((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.dateSortie))).toBe(true);
    }
    const { rows: sans } = await c.query<{ id: string }>(`SELECT lo.id::text AS id FROM gestion_annuaire_lot lo WHERE NOT EXISTS (SELECT 1 FROM gestion_location_sortie_validee s
      WHERE s.lot_id = lo.id) ORDER BY lo.id LIMIT 1`);
    expect(await locatairesEnAttenteDeRestitution(Number(sans[0]!.id))).toEqual([]);
  }));
});

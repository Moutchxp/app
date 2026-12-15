import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Client as ClientPg } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026) LE DÉCOMPTE ENVOYÉ AUX DESTINATAIRES RÉGLÉS, EN BASE RÉELLE ═══════════════════════════════════════════════════════════════════════
 * « une option automatique ou non pour l'envoi automatique aux destinataires notifiés » ; « Suivi par destinataire […] jamais deux envois automatiques du même
 * fichier au même destinataire » ; la reprise du réglage précédent (568). Ici : la base de RECETTE, dans UNE transaction ANNULÉE à la fin (rien n'est écrit,
 * journal compris), chaque cas dans son point de sauvegarde. Aucun mail ne part (envoi doublé). À lancer seul :
 *   npx vitest run --config vitest.integration.config.ts app/lib/location/complement/envoiDecompte.itest.ts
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
const { envoyerDecompte, envoyerDecompteALaMain, envoisDesPieces, enregistrerReglageEnvoiDecompte, lireReglageEnvoiDecompte, locatairesEnAttenteDeRestitution } = await import('./envoiDecompteRepo');
const { piecesDesDemandes } = await import('./piecesRepo');
type DepsEnvoiDecompte = import('./envoiDecompteRepo').DepsEnvoiDecompte;

const URL_BASE = process.env.COMPLEMENT_ITEST_URL ?? 'postgresql://localhost:5432/svav_recette';
const c = new Client({ connectionString: URL_BASE });
H.c = c;
let pret = false;
let lot: { id: string; p: string } | undefined;
const AUTO = { id: null, libelle: 'itest envoi du décompte (automatique)' };
const COLLEGUE = { id: null, libelle: 'itest envoi du décompte (collaborateur)' };
const COMPTABLE = { nom: '_TEST COMPTABLE', email: 'comptable.essai@example.invalid' };
const SYNDIC = { nom: '_TEST SYNDIC', email: 'syndic.essai@example.invalid' };
const envois: { a: string[]; objet: string; salutation: string; pieces: number }[] = [];
/** Un réglage FICTIF (deux destinataires d'essai) et un envoi doublé : `refuse` — l'adresse que la messagerie refuse. */
const deps = (o: { automatique?: boolean; refuse?: string } = {}): DepsEnvoiDecompte => ({
  envoyer: async (m) => {
    envois.push({ a: m.a, objet: m.objet, salutation: m.texte.split('\n')[0]!, pieces: (m.pieces ?? []).length });
    return m.a[0] === o.refuse ? { ok: false, motif: 'refus de la messagerie (essai)' } : { ok: true, a: m.a, redirige: false };
  },
  octets: async () => new TextEncoder().encode('%PDF-1.7 _TEST'), signature: async () => '',
  reglage: async () => ({ disponible: true, automatique: o.automatique ?? true, destinataires: [COMPTABLE, SYNDIC], saisi: null }),
  classer: async () => ({ messageId: null, classe: false, motif: 'itest' }),
});

/** Une demande d'essai, sa réponse et UN décompte joint (comme la page publique les dépose), sous l'utilisateur normal. */
async function reponseAvecDecompte(): Promise<{ demande: number; reponse: number; piece: number }> {
  const { rows: d } = await c.query<{ id: string }>(`INSERT INTO location_complement_demande (lot_id, proprietaire_id, destinataire_email, public_adresse, public_prenom, public_nom,
      champs, cree_par_libelle) VALUES ($1, $2, 'test.decompte@example.invalid', '1 rue _TEST DECOMPTE, 75000 Paris', 'Camille', '_TEST DECOMPTE', ARRAY['decompteAgo'], 'itest') RETURNING id::text`,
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
const lignes = async (piece: number) => (await c.query<{ nom: string; email: string; etat: string; automatique: boolean; motif: string | null; par: string }>(`SELECT destinataire_nom AS nom,
  destinataire_email AS email, etat, automatique, motif, auteur_libelle AS par FROM location_complement_envoi_decompte WHERE piece_id = $1 ORDER BY id`, [piece])).rows;
async function isole(fn: () => Promise<void>): Promise<void> {
  await c.query('SAVEPOINT cas');
  envois.length = 0;
  try { await fn(); } finally { await c.query('ROLLBACK TO SAVEPOINT cas'); }
}

beforeAll(async () => {
  await c.connect();
  const { rows } = await c.query<{ ok: boolean }>(`SELECT current_database() = 'svav_recette' AND to_regclass('public.location_complement_envoi_decompte') IS NOT NULL
    AND to_regclass('public.location_complement_envoi_reglage') IS NOT NULL AS ok`);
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

describe('🔴🔴 le décompte aux destinataires réglés, en base de recette — rien n’est gardé', () => {
  it('la base de recette porte la 568 ; la REPRISE : le réglage précédent devient le premier destinataire, envoi automatique', async () => {
    if (!pret) console.warn(`[envoiDecompte.itest] ${URL_BASE} : base autre ou migration 568 absente — épreuve non jouée.`);
    expect(pret).toBe(true);
    const { rows } = await c.query<{ automatique: boolean; destinataires: { nom: string; email: string }[]; par: string }>(
      'SELECT automatique, destinataires, pose_par AS par FROM location_complement_envoi_reglage ORDER BY id LIMIT 1');
    expect(rows[0]).toMatchObject({ automatique: true, par: 'Reprise du réglage précédent (migration 568)' });
    expect(rows[0]!.destinataires).toHaveLength(1);
    expect(rows[0]!.destinataires[0]!.email).toBe('gestion.criterimmo@gmail.com');
    expect(rows[0]!.destinataires[0]!.nom.trim()).not.toBe('');
  });

  it('AUTOMATIQUE : un mail PAR destinataire, à son nom ; une seconde passe : rien ; la base refuse un second envoi automatique du même fichier au même destinataire', () => isole(async () => {
    const r = await reponseAvecDecompte();
    expect(await envoyerDecompte({ demandeId: r.demande, reponseId: r.reponse, automatique: true, auteur: AUTO }, deps())).toMatchObject({ etat: 'envoye',
      envois: [{ nom: COMPTABLE.nom, etat: 'envoye' }, { nom: SYNDIC.nom, etat: 'envoye' }] });
    expect(envois.map((e) => [e.a, e.salutation, e.pieces])).toEqual([[[COMPTABLE.email], 'Bonjour _TEST COMPTABLE,', 1], [[SYNDIC.email], 'Bonjour _TEST SYNDIC,', 1]]);
    expect(await lignes(r.piece)).toEqual([{ ...COMPTABLE, etat: 'envoye', automatique: true, motif: null, par: AUTO.libelle }, { ...SYNDIC, etat: 'envoye', automatique: true, motif: null, par: AUTO.libelle }]);
    expect(await envoyerDecompte({ demandeId: r.demande, reponseId: r.reponse, automatique: true, auteur: AUTO }, deps())).toEqual({ etat: 'rien', motif: 'Aucun décompte à envoyer.' });
    expect(envois).toHaveLength(2);
    await c.query('SAVEPOINT doublon');
    await expect(c.query(`INSERT INTO location_complement_envoi_decompte (piece_id, demande_id, destinataire_nom, destinataire_email, etat, automatique, auteur_libelle)
      VALUES ($1, $2, '_TEST', $3, 'envoye', true, 'itest')`, [r.piece, r.demande, COMPTABLE.email.toUpperCase()])).rejects.toThrow(/location_complement_envoi_decompte_auto_unique/);
    await c.query('ROLLBACK TO SAVEPOINT doublon');
    expect((await c.query<{ e: string }>(`SELECT evenement || ':' || resultat AS e FROM location_complement_journal WHERE demande_id = $1 ORDER BY id`, [r.demande])).rows.map((x) => x.e))
      .toEqual(['envoi_decompte:envoye', 'envoi_decompte:envoye']);
  }));

  it('MANUEL : rien à la réception ; « Envoyer le décompte aux destinataires » envoie à chacun ; un ÉCHEC → « Renvoyer à <nom> », à lui seul', () => isole(async () => {
    const r = await reponseAvecDecompte();
    expect(await envoyerDecompte({ demandeId: r.demande, reponseId: r.reponse, automatique: true, auteur: AUTO }, deps({ automatique: false }))).toMatchObject({ etat: 'rien' });
    expect(await lignes(r.piece)).toEqual([]);
    expect(await envoyerDecompteALaMain(r.demande, COLLEGUE, null, deps({ automatique: false, refuse: SYNDIC.email }))).toEqual({ etat: 'refus',
      motif: 'L’envoi du décompte a échoué — _TEST SYNDIC : refus de la messagerie (essai)' });
    expect((await lignes(r.piece)).map((x) => [x.nom, x.etat, x.automatique])).toEqual([[COMPTABLE.nom, 'envoye', false], [SYNDIC.nom, 'echec', false]]);
    // l'écran : le dernier envoi de chaque destinataire
    expect((await piecesDesDemandes([r.demande]))[0]!.envois?.map((e) => [e.nom, e.etat])).toEqual([[COMPTABLE.nom, 'envoye'], [SYNDIC.nom, 'echec']]);
    envois.length = 0;
    expect(await envoyerDecompteALaMain(r.demande, COLLEGUE, SYNDIC.email, deps({ automatique: false }))).toMatchObject({ etat: 'ok' });
    expect(envois.map((e) => e.a)).toEqual([[SYNDIC.email]]);
    expect([...(await envoisDesPieces([r.piece])).get(r.piece)!.map((e) => [e.nom, e.etat])]).toEqual([[COMPTABLE.nom, 'envoye'], [SYNDIC.nom, 'envoye']]);
    expect(await envoyerDecompteALaMain(r.demande, COLLEGUE, null, deps({ automatique: false }))).toEqual({ etat: 'refus', motif: 'Aucun décompte à envoyer : chaque destinataire l’a déjà reçu.' });
  }));

  it('le RÉGLAGE : chaque enregistrement est une ligne de plus, le dernier vaut, l’ancien reste ; rien ne se modifie', () => isole(async () => {
    const avant = Number((await c.query<{ n: string }>('SELECT count(*)::text AS n FROM location_complement_envoi_reglage')).rows[0]!.n);
    expect(await enregistrerReglageEnvoiDecompte({ automatique: false, destinataires: [COMPTABLE, SYNDIC] }, COLLEGUE)).toEqual({ etat: 'ok' });
    expect(await lireReglageEnvoiDecompte()).toMatchObject({ disponible: true, automatique: false, destinataires: [COMPTABLE, SYNDIC], saisi: { par: COLLEGUE.libelle } });
    expect(Number((await c.query<{ n: string }>('SELECT count(*)::text AS n FROM location_complement_envoi_reglage')).rows[0]!.n)).toBe(avant + 1);
    await c.query('SAVEPOINT modif');
    await expect(c.query('UPDATE location_complement_envoi_reglage SET automatique = true')).rejects.toThrow(/ajout seul/);
    await c.query('ROLLBACK TO SAVEPOINT modif');
  }));

  it('les locataires en attente de restitution des 20 % : un bien sans sortie retenue, aucun', () => isole(async () => {
    const { rows: sans } = await c.query<{ id: string }>(`SELECT lo.id::text AS id FROM gestion_annuaire_lot lo WHERE NOT EXISTS (SELECT 1 FROM gestion_location_sortie_validee s
      WHERE s.lot_id = lo.id) ORDER BY lo.id LIMIT 1`);
    expect(await locatairesEnAttenteDeRestitution(Number(sans[0]!.id))).toEqual([]);
  }));
});

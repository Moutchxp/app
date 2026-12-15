import type { Client as ClientPg } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026, après-midi) « REMPLI PAR L'AGENCE » SANS RIEN, EN BASE RÉELLE ═════════════════════════════════════════════════════════════════
 * Arno : « Pourquoi j'ai des champs qui sont indiqués comme "remplis par l'agence" en cartouche vert alors qu'il n'y a aucune information en base et rien
 * n'a été saisi ? » — l'état exact de la production (demande n° 2) : le décompte et la prochaine AGO marqués « rempli_agence » par la minuterie, sans
 * saisie ni valeur. Ici : la base de RECETTE, dans UNE transaction ANNULÉE à la fin (rien n'est écrit, journal compris), chaque cas dans son point de
 * sauvegarde. Le code interne passe par le même client (`db/client` redirigé). À lancer seul :
 *   npx vitest run --config vitest.integration.config.ts app/lib/location/complement/rempliAgence.itest.ts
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
const { aDemanderEncore, reclasserDemandesOuvertes } = await import('./traitementRepo');
const { lireSuivi } = await import('./suiviRepo');

const URL_BASE = process.env.COMPLEMENT_ITEST_URL ?? 'postgresql://localhost:5432/svav_recette';
const c = new Client({ connectionString: URL_BASE });
H.c = c;
let pret = false;
let lot: { id: string; p: string } | undefined;

/** Une demande d'essai, ses rubriques dans l'état voulu (« rempli_agence » posé par la minuterie : sans saisie ni journal), sous l'utilisateur normal. */
async function demande(champs: readonly string[], etats: Record<string, string>): Promise<number> {
  const { rows: d } = await c.query<{ id: string }>(`INSERT INTO location_complement_demande (lot_id, proprietaire_id, destinataire_email, public_adresse, public_prenom, public_nom,
      champs, cree_par_libelle, cree_le) VALUES ($1, $2, 'test.rempli.agence@example.invalid', '1 rue _TEST REMPLI AGENCE, 75000 Paris', 'Camille', '_TEST REMPLI AGENCE',
      $3::text[], 'itest', now() - interval '1 hour') RETURNING id::text`, [lot!.id, lot!.p, champs]);
  const id = Number(d[0]!.id);
  for (const [cle, etat] of Object.entries(etats)) {
    await c.query(`INSERT INTO location_complement_champ (demande_id, cle, etat, origine, rempli_le, rempli_par_libelle) VALUES ($1, $2, $3,
      CASE WHEN $3 = 'rempli_agence' THEN 'agence' END, CASE WHEN $3 = 'rempli_agence' THEN now() END, CASE WHEN $3 = 'rempli_agence' THEN 'Relances automatiques' END)`, [id, cle, etat]);
  }
  return id;
}
const ref = (id: number, champs: string[]) => ({ id, lot_id: Number(lot!.id), proprietaire_id: Number(lot!.p), champs });
async function etatsAffiches(id: number): Promise<Record<string, string | undefined>> {
  const s = await lireSuivi('');
  const d = s.demandes.find((x) => x.id === id);
  if (d === undefined) throw new Error(`demande ${id} absente du suivi`);
  return Object.fromEntries(d.champs.map((x) => [x.cle, x.rempliAgence]));
}
async function isole(fn: () => Promise<void>): Promise<void> {
  await c.query('SAVEPOINT cas');
  try { await fn(); } finally { await c.query('ROLLBACK TO SAVEPOINT cas'); }
}

beforeAll(async () => {
  await c.connect();
  const { rows } = await c.query<{ ok: boolean }>(`SELECT current_database() = 'svav_recette' AS ok`);
  pret = rows[0]?.ok === true;
  if (!pret) return;
  await c.query('BEGIN');
  // un bien dont la fiche porte l'étage (une rubrique de la fiche, VRAIMENT réglée par elle)
  lot = (await c.query<{ id: string; p: string }>(`SELECT id::text, proprietaire_id::text AS p FROM gestion_annuaire_lot
    WHERE proprietaire_id IS NOT NULL AND adresse IS NOT NULL AND nullif(btrim(etage), '') IS NOT NULL AND coalesce(categorie, '') NOT IN ('parking', 'box')
    ORDER BY id LIMIT 1`)).rows[0];
  if (lot === undefined) pret = false;
});
afterAll(async () => {
  await c.query('ROLLBACK').catch(() => undefined);
  await c.end();
});

describe('🔴🔴 « rempli par l’agence » sans rien : ni pour l’écran, ni pour la minuterie', () => {
  it('la base de recette est là', () => {
    if (!pret) console.warn(`[rempliAgence.itest] ${URL_BASE} : base absente ou autre — épreuve non jouée.`);
    expect(pret).toBe(true);
  });

  it('LE CAS DE LA PRODUCTION : le décompte et la prochaine AGO « remplis » par la minuterie — encore à demander ; la minuterie ne clôt pas ; l’écran dit « Demandé »', () => isole(async () => {
    const champs = ['decompteCloture', 'decompteAgo', 'agoProchaine'];
    const id = await demande(champs, { decompteCloture: 'rempli_agence', decompteAgo: 'rempli_agence', agoProchaine: 'rempli_agence' });
    expect(await aDemanderEncore(ref(id, champs))).toEqual(champs);
    expect(await reclasserDemandesOuvertes({ demandeId: id })).toBe(0);
    expect((await c.query<{ s: string }>('SELECT statut AS s FROM location_complement_demande WHERE id = $1', [id])).rows[0]!.s).toBe('en_attente');
    expect(await etatsAffiches(id)).toEqual({ decompteCloture: 'demande', decompteAgo: 'demande', agoProchaine: 'demande' });
    // aucune donnée modifiée : l'état gardé en base est relu, jamais réécrit
    expect((await c.query<{ n: string }>(`SELECT count(*)::text AS n FROM location_complement_champ WHERE demande_id = $1 AND etat = 'rempli_agence'`, [id])).rows[0]!.n).toBe('3');
  }));

  it('une VRAIE saisie de l’agence (« Compléter », journalisée) : obtenue, « Complété par l’agence »', () => isole(async () => {
    const champs = ['decompteCloture', 'decompteAgo'];
    const id = await demande(champs, { decompteCloture: 'rempli_agence', decompteAgo: 'rempli_agence' });
    await c.query(`INSERT INTO location_complement_journal (demande_id, evenement, resultat, auteur_libelle, detail) VALUES ($1, 'completer_agence', 'ok', 'itest', $2::jsonb)`,
      [id, JSON.stringify({ cle: 'decompteAgo' })]);
    expect(await aDemanderEncore(ref(id, champs))).toEqual(['decompteCloture']);
    expect(await etatsAffiches(id)).toEqual({ decompteCloture: 'demande', decompteAgo: 'agence' });
  }));

  it('une rubrique que la FICHE règle (l’étage, porté par le bien) : « Complété par l’agence » ; une rubrique qui n’est plus demandée : « Non demandé »', () => isole(async () => {
    const id = await demande(['decompteAgo'], { etage: 'rempli_agence', agoProchaine: 'rempli_agence', decompteAgo: 'demande' });
    expect(await etatsAffiches(id)).toEqual({ etage: 'agence', agoProchaine: 'non_demande', decompteAgo: undefined });
  }));
});

import type { Client as ClientPg } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026, 14h10) LE BIEN EN DOUBLE, SUR LES VRAIES DONNÉES DE LA RECETTE ════════════════════════════════════════════════════════════════════
 * « quand je tape mon nom, j'ai maintenant 2 biens pour la même adresse alors que je n'ai qu'un seul bien à cette adresse » — le lot 27 (importé, sans étage)
 * et le lot 673 (créé le 05/12/2026 au 2e étage) du propriétaire 144. La règle d'avant ne voyait rien (un étage inconnu comptait comme une différence) ; la
 * nouvelle avertit. LECTURE SEULE : une transaction « READ ONLY », annulée à la fin (aucune écriture n'y est même possible). À lancer seul :
 *   npx vitest run --config vitest.integration.config.ts app/lib/location/doublonBien.itest.ts
 */
const H = vi.hoisted(() => ({ c: null as unknown }));
vi.mock('../db/client', () => {
  const q = (text: string, params?: unknown[]) => (H.c as ClientPg).query(text, params as never);
  return { query: q, pool: { query: q }, closePool: async () => undefined, withTransaction: async () => { throw new Error('épreuve en lecture seule'); } };
});
vi.mock('server-only', () => ({}));

const { Client } = await import('pg');
const { bienExistantPareil } = await import('./creationBienRepo');
const URL_BASE = process.env.COMPLEMENT_ITEST_URL ?? 'postgresql://localhost:5432/svav_recette';
const c = new Client({ connectionString: URL_BASE });
H.c = c;
let pret = false;
const q = ((sql: string, p?: unknown[]) => c.query(sql, p as never)) as never;

beforeAll(async () => {
  await c.connect();
  pret = (await c.query<{ ok: boolean }>(`SELECT current_database() = 'svav_recette' AND EXISTS (SELECT 1 FROM gestion_annuaire_lot WHERE id IN (27, 673) HAVING count(*) = 2) AS ok`))
    .rows[0]?.ok === true;
  await c.query('BEGIN READ ONLY');
});
afterAll(async () => {
  await c.query('ROLLBACK').catch(() => undefined);
  await c.end();
});

describe('🔴🔴 le bien en double de JOREL Arnaud (recette, lecture seule)', () => {
  it('la recette porte les deux biens (27 importé, 673 créé)', () => {
    if (!pret) console.warn(`[doublonBien.itest] ${URL_BASE} : base autre, ou les lots 27 / 673 absents — épreuve non jouée.`);
    expect(pret).toBe(true);
  });
  it('le même bien saisi à nouveau (2e étage, adresse de la liste BAN) : doublon POSSIBLE du lot 27 — l’avertissement s’affiche désormais', async () => {
    const r = await bienExistantPareil(q, [144], { adresse: '7 Avenue de l’Union', commune: 'ASNIÈRES-SUR-SEINE', etage: '2', porte: null, categorie: 'logement' });
    expect(r).toMatchObject({ id: 27, nature: 'possible' });
  });
  it('un autre étage CONNU des deux côtés n’est pas comparé au 673, mais le 27 (sans étage) reste possible ; une autre adresse : rien', async () => {
    expect(await bienExistantPareil(q, [144], { adresse: '7 Avenue de l’Union', commune: 'ASNIÈRES-SUR-SEINE', etage: '5', porte: null, categorie: 'logement' }))
      .toMatchObject({ id: 27, nature: 'possible' });
    expect(await bienExistantPareil(q, [144], { adresse: '9 rue _TEST AILLEURS', commune: 'ASNIÈRES-SUR-SEINE', etage: '2', porte: null, categorie: 'logement' })).toBeNull();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 14/12/2026, (D)) LE SYNDIC DE LA COPROPRIÉTÉ DU BIEN — celui que montre la fiche : la copropriété de l'immeuble du bien (le contexte des AG,
 * la même règle « Immeuble, sinon adresse »), puis son syndic EN COURS (`fin IS NULL`). LECTURE SEULE. Base doublée.
 */
const base = vi.hoisted(() => ({ contexte: null as unknown, syndics: [] as Record<string, string | null>[], sql: [] as string[] }));
vi.mock('../db/client', () => ({
  query: vi.fn(async (sql: string) => { base.sql.push(sql.replace(/\s+/g, ' ')); return { rows: base.syndics }; }),
  withTransaction: vi.fn(),
}));
vi.mock('./agCoproprieteRepo', () => ({ contexteAgDuLot: vi.fn(async () => base.contexte) }));
import { syndicDeLaCoproprieteDuLot } from './syndicLocationRepo';

beforeEach(() => { base.contexte = null; base.syndics = []; base.sql = []; });

describe('🔴 le syndic de la copropriété du bien', () => {
  it('la copropriété de l’immeuble, puis son syndic EN COURS', async () => {
    base.contexte = { lotId: 176, immeuble: { cle: '25 rue edith cavell', libelle: '25 rue Edith Cavell' }, copropriete: { id: 7, libelle: '25 rue Edith Cavell', cle: '25 rue edith cavell' } };
    base.syndics = [{ id: '2', nom: 'TEST ARNAUD', ville: 'Asnieres Sur Seine' }];
    expect(await syndicDeLaCoproprieteDuLot(176)).toEqual({ id: 2, nom: 'TEST ARNAUD', ville: 'Asnieres Sur Seine' });
    expect(base.sql[0]).toContain('FROM gestion_copropriete_syndic cs JOIN gestion_syndic s ON s.id = cs.syndic_id');
    expect(base.sql[0]).toContain('WHERE cs.copropriete_id = $1 AND cs.fin IS NULL');
  });
  it('pas de copropriété, ou pas de syndic en cours : null (et sans copropriété, aucune lecture du syndic)', async () => {
    base.contexte = { lotId: 9, immeuble: null, copropriete: null };
    expect(await syndicDeLaCoproprieteDuLot(9)).toBeNull();
    expect(base.sql).toEqual([]);
    base.contexte = { lotId: 9, immeuble: { cle: 'x', libelle: 'x' }, copropriete: { id: 8, libelle: 'x', cle: 'x' } };
    expect(await syndicDeLaCoproprieteDuLot(9)).toBeNull();
  });
});

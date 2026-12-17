import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) « ENREGISTRER LE DÉPART » DEPUIS L'ANNUAIRE (la sortie, puis le compte rendu interne par mail) — UNE CLÉ PAR CLIC :
 * la VRAIE route et la VRAIE garde, base SIMULÉE (la table 573 en mémoire) ; la sortie commune et son mail sont simulés et COMPTÉS : une même clé ne
 * produit jamais deux sorties ni deux mails.
 */
interface Ligne { fini_le: Date | null; cree_le: Date; statut: number | null; reponse: unknown }
const table = vi.hoisted(() => new Map<string, Ligne>());
vi.mock('server-only', () => ({}));
vi.mock('../../../../../lib/db/client', () => ({
  query: vi.fn(async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    if (/^INSERT INTO gestion_geste_idempotent/.test(s)) {
      const cle = String(params[0]);
      if (table.has(cle)) return { rows: [], rowCount: 0 };
      table.set(cle, { fini_le: null, cree_le: new Date(), statut: null, reponse: null });
      return { rows: [{ cle }], rowCount: 1 };
    }
    if (/^UPDATE gestion_geste_idempotent/.test(s)) { const l = table.get(String(params[0])); if (l) { l.fini_le = new Date(); l.statut = params[1] as number; l.reponse = JSON.parse(String(params[2])); } return { rows: [], rowCount: 1 }; }
    if (/^SELECT fini_le, cree_le, statut, reponse FROM gestion_geste_idempotent/.test(s)) { const l = table.get(String(params[0])); return { rows: l ? [{ ...l }] : [], rowCount: l ? 1 : 0 }; }
    return { rows: [], rowCount: 0 };
  }),
  withTransaction: vi.fn(), closePool: vi.fn(),
}));
vi.mock('../../../../../lib/gestion/schema', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), gesteIdempotentDisponible: async () => true }));
vi.mock('../../../../../lib/admin/garde', () => ({ exigerCompteActif: async () => null }));
vi.mock('../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 2, libelle: 'a.jorel@x.fr' }) }));
vi.mock('../../../../../lib/admin/sessionServeur', () => ({ lireSessionCuration: async () => ({ jti: 'session-essai' }) }));
const h = vi.hoisted(() => ({ sortie: vi.fn(), notifier: vi.fn() }));
vi.mock('../../../../../lib/location/sortieLocatairesRepo', () => ({ enregistrerSortie: (...a: unknown[]) => h.sortie(...a), notifierSortie: (...a: unknown[]) => h.notifier(...a) }));

import { POST } from './route';

const post = (corps: unknown) => POST(new Request('http://localhost/api/admin/gestion/annuaire', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }));
const DEPART = { action: 'depart', occupationId: 77, sortie: '2026-12-10' };
const FAIT = { etat: 'ok', mail: { envoye: true, ignore: false, motif: null } };

beforeEach(() => {
  table.clear();
  for (const f of Object.values(h)) f.mockReset();
  h.sortie.mockResolvedValue({ etat: 'ok', data: { occupationId: 77, lotId: 40, date: '2026-12-10', vacant: true, restants: [] } });
  h.notifier.mockResolvedValue({ envoye: true, motif: null });
});

describe('🔴🔴 « Enregistrer le départ » : la même clé → UNE sortie, UN compte rendu interne', () => {
  it('trois requêtes de la même clé : la sortie et le mail UNE fois ; les suivantes rejouent la réponse de la première (deja: true)', async () => {
    const corps = { ...DEPART, cleIdempotence: 'annuaire-depart-m1abc-xyz12345' };
    const a = await post(corps); const b = await post(corps); const c = await post(corps);
    expect(h.sortie).toHaveBeenCalledTimes(1);
    expect(h.sortie.mock.calls[0][0]).toEqual({ occupationId: 77, sortants: [77], date: '2026-12-10' });
    expect(h.notifier).toHaveBeenCalledTimes(1);
    expect(await a.json()).toEqual(FAIT);
    expect(await b.json()).toEqual({ ...FAIT, deja: true });
    expect(await c.json()).toEqual({ ...FAIT, deja: true });
    expect(table.get('annuaire-depart-m1abc-xyz12345')).toMatchObject({ statut: 200 });
  });
  it('un REFUS de la sortie (date impossible) est rejoué tel quel, sans mail ; deux clés : deux sorties ; sans clé : comme avant, rien dans la table', async () => {
    h.sortie.mockResolvedValue({ etat: 'refus', motif: 'La date de sortie ne peut pas être dans le futur.' });
    const corps = { ...DEPART, cleIdempotence: 'annuaire-depart-m2abc-xyz12345' };
    await post(corps);
    expect(await (await post(corps)).json()).toEqual({ etat: 'refus', motif: 'La date de sortie ne peut pas être dans le futur.', deja: true });
    expect(h.sortie).toHaveBeenCalledTimes(1);
    expect(h.notifier).not.toHaveBeenCalled();
    await post({ ...DEPART, cleIdempotence: 'annuaire-depart-m3abc-xyz12345' });
    await post({ ...DEPART, cleIdempotence: 'annuaire-depart-m4abc-xyz12345' });
    await post(DEPART); await post(DEPART);
    expect(h.sortie).toHaveBeenCalledTimes(5);
    expect(table.size).toBe(3);
  });
  it('une clé mal formée (trop courte) est ignorée : le geste passe comme sans clé, rien dans la table', async () => {
    const a = await post({ ...DEPART, cleIdempotence: 'court' });
    expect(await a.json()).toEqual(FAIT);
    expect(table.size).toBe(0);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) « ENVOYER À ADHOC & MONGA » (le mail « Nouvelle location ») — UNE CLÉ PAR CLIC, À LA ROUTE. La VRAIE route et la VRAIE
 * garde (`gesteIdempotentRepo`), sur une base SIMULÉE (la table 573 en mémoire) ; le dépôt qui envoie est simulé et COMPTÉ : une même clé n'envoie
 * qu'une fois, la réponse de la première fois est rejouée.
 */
interface Ligne { fini_le: Date | null; cree_le: Date; statut: number | null; reponse: unknown }
const table = vi.hoisted(() => new Map<string, Ligne>());
vi.mock('server-only', () => ({}));
vi.mock('../../../../../lib/location/garde', () => ({ exigerLocation: async () => ({ auteurId: 2 }) }));
vi.mock('../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 2, libelle: 'a.jorel@sansvisavis.com' }) }));
vi.mock('../../../../../lib/db/client', () => ({
  query: vi.fn(async (brut: string, params: unknown[] = []) => {
    const s = brut.replace(/\s+/g, ' ').trim();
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
const envoyer = vi.fn();
vi.mock('../../../../../lib/location/mailNouvelleLocationRepo', () => ({
  apercuNouvelleLocation: vi.fn(), envoyerNouvelleLocation: (...a: unknown[]) => envoyer(...a), bauxEnCoursDuLocataire: vi.fn(), bauxEnCoursDesLots: vi.fn(),
}));
const { POST } = await import('./route');

const post = (corps: unknown) => POST(new Request('http://x/api/admin/location/nouvelle-location', { method: 'POST', body: JSON.stringify(corps) }));
const ENVOI = { bailId: 536, destinataires: [{ adresse: 'adhoc@exemple.test', libelle: 'ADHOC' }], message: 'Bonjour' };
const FAIT = { etat: 'ok', data: { n: 1, envoi: { quand: '2026-12-17T10:00:00.000Z', par: 'Arnaud', destinataires: ['adhoc@exemple.test'], objet: 'Nouvelle location', mention: 'Envoyé le …' } } };

beforeEach(() => { table.clear(); envoyer.mockReset().mockResolvedValue(FAIT); });

describe('🔴🔴 « Envoyer » : la même clé → UN envoi, la réponse rejouée', () => {
  it('trois requêtes de la même clé (le clic, deux tentatives de la reprise) : le dépôt appelé UNE fois ; les suivantes rejouent la réponse, deja: true', async () => {
    const corps = { ...ENVOI, cleIdempotence: 'nouvelle-location-m1abc-xyz12345' };
    const a = await post(corps); const b = await post(corps); const c = await post(corps);
    expect(envoyer).toHaveBeenCalledTimes(1);
    expect(envoyer.mock.calls[0][0]).toBe(536);
    expect(await a.json()).toEqual(FAIT);
    expect(await b.json()).toEqual({ ...FAIT, deja: true });
    expect(await c.json()).toEqual({ ...FAIT, deja: true });
  });
  it('un échec (aucun destinataire valable) est rejoué tel quel ; deux clés différentes : deux envois ; sans clé : comme avant', async () => {
    envoyer.mockResolvedValue({ etat: 'echec', motif: 'aucun destinataire.' });
    const corps = { ...ENVOI, cleIdempotence: 'nouvelle-location-m2abc-xyz12345' };
    await post(corps);
    expect(await (await post(corps)).json()).toEqual({ etat: 'echec', motif: 'aucun destinataire.', deja: true });
    expect(envoyer).toHaveBeenCalledTimes(1);
    await post({ ...ENVOI, cleIdempotence: 'nouvelle-location-m3abc-xyz12345' });
    await post({ ...ENVOI, cleIdempotence: 'nouvelle-location-m4abc-xyz12345' });
    await post(ENVOI); await post(ENVOI);
    expect(envoyer).toHaveBeenCalledTimes(5);
    expect(table.size).toBe(3);
  });
  it('sans bail (400) : refusé AVANT la garde, aucune clé posée', async () => {
    const r = await post({ destinataires: [], cleIdempotence: 'nouvelle-location-m5abc-xyz12345' });
    expect(r.status).toBe(400);
    expect(table.size).toBe(0);
    expect(envoyer).not.toHaveBeenCalled();
  });
});

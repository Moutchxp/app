import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) LES GESTES DE MAIL DE LA FICHE COMMUNE (route `gestion/annuaire/location`) — UNE CLÉ PAR CLIC : la sortie / le retour du
 * portefeuille (mail de portefeuille) et la transition de statut d'un bien. La VRAIE route et la VRAIE garde, base SIMULÉE (la table 573 en mémoire) ;
 * les dépôts qui écrivent et envoient sont simulés et COMPTÉS : une même clé ne produit jamais deux mails.
 */
interface Ligne { fini_le: Date | null; cree_le: Date; statut: number | null; reponse: unknown }
const table = vi.hoisted(() => new Map<string, Ligne>());
vi.mock('server-only', () => ({}));
vi.mock('../../../../../../lib/db/client', () => ({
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
vi.mock('../../../../../../lib/gestion/schema', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), gesteIdempotentDisponible: async () => true }));
vi.mock('../../../../../../lib/admin/garde', () => ({ exigerCompteActif: async () => null }));
vi.mock('../../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 2, libelle: 'a.jorel@x.fr' }) }));
vi.mock('../../../../../../lib/location/perimetreRequete', () => ({ dansLePerimetreDuTest: (_r: unknown, f: () => unknown) => f() }));
const h = vi.hoisted(() => ({ statut: vi.fn(), sortir: vi.fn(), avecMail: vi.fn() }));
vi.mock('../../../../../../lib/gestion/statutBienSuites', () => ({ transitionStatutAvecSuites: (...a: unknown[]) => h.statut(...a) }));
vi.mock('../../../../../../lib/location/portefeuilleRepo', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), sortirDuPortefeuille: (...a: unknown[]) => h.sortir(...a) }));
vi.mock('../../../../../../lib/location/mailPortefeuilleRepo', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), avecMail: (...a: unknown[]) => h.avecMail(...a) }));

import { POST } from './route';

const post = (corps: unknown) => POST(new Request('http://localhost/api/admin/gestion/annuaire/location', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }));
const FAIT_STATUT = { etat: 'ok', data: { lots: [40, 41] }, mail: { envoye: true, ignore: false, motif: null }, drive: { ok: true, motif: null } };

beforeEach(() => {
  table.clear();
  for (const f of Object.values(h)) f.mockReset();
  h.statut.mockResolvedValue(FAIT_STATUT);
  h.sortir.mockResolvedValue({ etat: 'ok', data: { lots: [40] } });
  h.avecMail.mockImplementation(async (r: unknown) => ({ ...(r as object), mail: { envoye: true, ignore: false, motif: null } }));
});

describe('🔴🔴 le statut du bien (sortie de gestion → mail de portefeuille) : la même clé → UNE transition, UN mail', () => {
  it('trois requêtes de la même clé : la transition UNE fois ; les suivantes rejouent la réponse (deja: true)', async () => {
    const corps = { action: 'statut-bien', id: 40, vers: 'hors_gestion', effetLe: '2026-12-17', motif: '', mandat: null, cleIdempotence: 'bien-statut-m1abc-xyz12345' };
    const a = await post(corps); const b = await post(corps); const c = await post(corps);
    expect(h.statut).toHaveBeenCalledTimes(1);
    expect(h.statut.mock.calls[0][0]).toBe(40);
    expect(await a.json()).toEqual(FAIT_STATUT);
    expect(await b.json()).toEqual({ ...FAIT_STATUT, deja: true });
    expect(await c.json()).toEqual({ ...FAIT_STATUT, deja: true });
  });
  it('un refus (409 métier rendu en 200 par la fiche) est rejoué tel quel ; sans clé : comme avant', async () => {
    h.statut.mockResolvedValue({ etat: 'refus', motif: 'Le bien est déjà hors gestion.' });
    const corps = { action: 'statut-bien', id: 40, vers: 'hors_gestion', effetLe: '2026-12-17', cleIdempotence: 'bien-statut-m2abc-xyz12345' };
    await post(corps);
    expect(await (await post(corps)).json()).toEqual({ etat: 'refus', motif: 'Le bien est déjà hors gestion.', deja: true });
    await post({ action: 'statut-bien', id: 40, vers: 'hors_gestion', effetLe: '2026-12-17' });
    await post({ action: 'statut-bien', id: 40, vers: 'hors_gestion', effetLe: '2026-12-17' });
    expect(h.statut).toHaveBeenCalledTimes(3);
    expect(table.size).toBe(1);
  });
});

describe('🔴🔴 la sortie du portefeuille depuis la fiche commune : la même clé → UNE sortie, UN mail', () => {
  it('« Confirmer la sortie » d’un bien : trois requêtes de la même clé → le dépôt et le mail UNE fois', async () => {
    const corps = { action: 'sortir', sujet: 'bien', id: 40, cleIdempotence: 'bien-sortir-m3abc-xyz12345' };
    const a = await post(corps); const b = await post(corps); const c = await post(corps);
    expect(h.sortir).toHaveBeenCalledTimes(1);
    expect(h.avecMail).toHaveBeenCalledTimes(1);
    const ja = await a.json();
    expect(ja).toMatchObject({ etat: 'ok', mail: { envoye: true } });
    expect(await b.json()).toEqual({ ...ja, deja: true });
    expect(await c.json()).toEqual({ ...ja, deja: true });
  });
  it('une demande incomplète (sans sujet) est refusée AVANT la garde : aucune clé posée', async () => {
    const r = await post({ action: 'sortir', id: 40, cleIdempotence: 'bien-sortir-m4abc-xyz12345' });
    expect(r.status).toBe(400);
    expect(table.size).toBe(0);
    expect(h.sortir).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) « VALIDER LA MISE À JOUR ET ENVOYER » UN DIGICODE DE COPROPRIÉTÉ (les avis aux locataires, aux propriétaires et à la
 * Gestion) — UNE CLÉ PAR CLIC : la VRAIE route et la VRAIE garde, base SIMULÉE (la table 573 en mémoire) ; la planification qui prévient est simulée et
 * COMPTÉE : une même clé ne planifie et n'envoie qu'une fois.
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
const h = vi.hoisted(() => ({ planifier: vi.fn(), apercu: vi.fn() }));
vi.mock('../../../../../../lib/gestion/digicodesEnvoiRepo', () => ({ apercuChangement: (...a: unknown[]) => h.apercu(...a), planifierEtPrevenir: (...a: unknown[]) => h.planifier(...a) }));

import { POST } from './route';

const post = (corps: unknown) => POST(new Request('http://localhost/api/admin/gestion/coproprietes/fiche', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }));
const GESTE = { action: 'digicode-planifier-envoyer', immeuble: '_TEST — 1 rue de l’Essai', adresseCle: '1 rue de l essai', batiment: null, appliqueLe: '2026-12-20',
  changements: [{ ligneId: 3, code: '4521B' }], destinataires: { locataires: true, proprietaires: true, gestion: true } };
const FAIT = { etat: 'ok', data: { planifies: 1, envois: [{ a: 'locataire-essai@exemple.test', envoye: true }, { a: 'proprietaire-essai@exemple.test', envoye: true }] } };

beforeEach(() => {
  table.clear();
  for (const f of Object.values(h)) f.mockReset();
  h.planifier.mockResolvedValue({ ok: true, data: FAIT.data });
  h.apercu.mockResolvedValue({ ok: true, data: { destinataires: [] } });
});

describe('🔴🔴 « Valider la mise à jour et envoyer » : la même clé → UNE planification, UNE série d’avis', () => {
  it('trois requêtes de la même clé : la planification UNE fois ; les suivantes rejouent la réponse de la première (deja: true)', async () => {
    const corps = { ...GESTE, cleIdempotence: 'copro-digicode-m1abc-xyz12345' };
    const a = await post(corps); const b = await post(corps); const c = await post(corps);
    expect(h.planifier).toHaveBeenCalledTimes(1);
    expect(h.planifier.mock.calls[0][0]).toMatchObject({ action: 'digicode-planifier-envoyer', appliqueLe: '2026-12-20' });
    expect(await a.json()).toEqual(FAIT);
    expect(await b.json()).toEqual({ ...FAIT, deja: true });
    expect(await c.json()).toEqual({ ...FAIT, deja: true });
  });
  it('un REFUS (aucun changement) est rejoué tel quel ; deux clés : deux planifications ; sans clé : comme avant, rien dans la table', async () => {
    h.planifier.mockResolvedValue({ ok: false, motif: 'Aucun changement à planifier.' });
    const corps = { ...GESTE, cleIdempotence: 'copro-digicode-m2abc-xyz12345' };
    await post(corps);
    expect(await (await post(corps)).json()).toEqual({ etat: 'refus', motif: 'Aucun changement à planifier.', deja: true });
    expect(h.planifier).toHaveBeenCalledTimes(1);
    await post({ ...GESTE, cleIdempotence: 'copro-digicode-m3abc-xyz12345' });
    await post({ ...GESTE, cleIdempotence: 'copro-digicode-m4abc-xyz12345' });
    await post(GESTE); await post(GESTE);
    expect(h.planifier).toHaveBeenCalledTimes(5);
    expect(table.size).toBe(3);
  });
  it('l’APERÇU des destinataires (lecture seule) ne passe jamais par la garde : aucune clé posée, même si l’écran en envoie une', async () => {
    await post({ ...GESTE, action: 'digicode-apercu-envoi', cleIdempotence: 'copro-digicode-m5abc-xyz12345' });
    await post({ ...GESTE, action: 'digicode-apercu-envoi', cleIdempotence: 'copro-digicode-m5abc-xyz12345' });
    expect(h.apercu).toHaveBeenCalledTimes(2);
    expect(h.planifier).not.toHaveBeenCalled();
    expect(table.size).toBe(0);
  });
});

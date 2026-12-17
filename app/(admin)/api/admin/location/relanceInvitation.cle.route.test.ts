import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 17/12/2026) « RELANCER L'INVITATION » — UNE CLÉ PAR CLIC, À LA ROUTE : « une clé unique PAR CLIC, transmise au serveur et gardée par la
 * même garde d'idempotence que le composeur. […] Tests prouvant qu'une reprise avec la même clé ne produit jamais deux mails. » La VRAIE route et la
 * VRAIE garde (`gesteIdempotentRepo`), sur une base SIMULÉE (la table 573 en mémoire) ; le dépôt de la relance (qui envoie le mail) est simulé et COMPTÉ.
 */
interface Ligne { fini_le: Date | null; cree_le: Date; statut: number | null; reponse: unknown }
const table = vi.hoisted(() => new Map<string, Ligne>());
vi.mock('../../../../lib/db/client', () => ({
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
vi.mock('../../../../lib/gestion/schema', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), gesteIdempotentDisponible: async () => true }));
vi.mock('../../../../lib/location/garde', () => ({ exigerLocation: async () => ({ auteurId: 5 }) }));
vi.mock('../../../../lib/mon-espace/compteRepo', () => ({ estObservateur: async () => false, estAdministrateur: async () => false }));
vi.mock('../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 5, libelle: 'jb.pons@exemple.test' }) }));
vi.mock('../../../../lib/location/preavisTestRepo', () => ({
  perimetreDuGeste: async () => ({ ok: true, perimetre: null }), creerPreavisTest: vi.fn(), supprimerPreavisTest: vi.fn(), testDisponible: async () => false,
}));
const h = vi.hoisted(() => ({ relancer: vi.fn(), synchroniser: vi.fn(async (_id: number) => '') }));
vi.mock('../../../../lib/gestion/relanceInvitationRepo', () => ({ relancerInvitation: (...a: unknown[]) => h.relancer(...a), relancesDesTaches: vi.fn(), cleRelance: vi.fn() }));
vi.mock('../../../../lib/gestion/agendaSynchroRepo', () => ({ synchroniserApresGeste: (id: number) => h.synchroniser(id) }));
vi.mock('../../../../lib/location/suiviPreavisRepo', () => ({ lireSuiviPreavis: vi.fn(), poserRelances: vi.fn() }));

import { POST } from './route';

const post = (corps: unknown) => POST(new Request('http://localhost/api/admin/location', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }));
const GESTE = { action: 'relancer-invitation', sorte: 'previsite', demandeId: 96, occupationIds: [555] };
const FAIT = { ok: true, tacheId: 57, demandeId: 96, relanceId: 3, destinataire: 'Arnaud Jorel', statutAvant: 'en_attente', rouvert: false, relanceLe: '2026-12-17T10:00:00.000Z', mail: 'envoye',
  objet: 'Rappel : Pré-visite EDL de sortie — 1 rue Fictive — 22/12/2026 14h00-15h00' };
const ATTENDU = { etat: 'ok', data: { relanceLe: FAIT.relanceLe, statutAvant: 'en_attente', mail: 'envoye', objet: FAIT.objet, agenda: '' } };

beforeEach(() => { table.clear(); h.relancer.mockReset(); h.relancer.mockResolvedValue(FAIT); h.synchroniser.mockClear(); });

describe('🔴🔴 la même clé, renvoyée par la reprise de l’écran : UNE seule relance, la même réponse', () => {
  it('trois requêtes de la même clé (le clic, puis deux tentatives de la reprise) : le dépôt est appelé UNE fois ; la 2e et la 3e réponses sont celle de la 1re, deja: true', async () => {
    const corps = { ...GESTE, cleIdempotence: 'relance-invitation-m1abc-xyz12345' };
    const a = await post(corps);
    expect(a.status).toBe(200);
    expect(await a.json()).toEqual(ATTENDU);
    const b = await post(corps);
    const c = await post(corps);
    expect(h.relancer).toHaveBeenCalledTimes(1);
    expect(b.status).toBe(200);
    expect(await b.json()).toEqual({ ...ATTENDU, deja: true });
    expect(await c.json()).toEqual({ ...ATTENDU, deja: true });
    // la ligne de la garde : posée pour CE geste, par CE compte, finie avec le statut rendu
    expect(table.get('relance-invitation-m1abc-xyz12345')).toMatchObject({ statut: 200, reponse: ATTENDU });
  });

  it('un REFUS (moins de 10 minutes depuis la dernière relance) est rejoué tel quel : même 409, même motif, deja: true — et toujours une seule relance tentée', async () => {
    h.relancer.mockResolvedValue({ ok: false, cause: 'delai', statut: 409, motif: 'Relance possible à 21h15.', possibleLe: '2026-12-17T20:15:00.000Z' });
    const corps = { ...GESTE, cleIdempotence: 'relance-invitation-m2abc-xyz12345' };
    const a = await post(corps);
    const b = await post(corps);
    expect(h.relancer).toHaveBeenCalledTimes(1);
    expect([a.status, b.status]).toEqual([409, 409]);
    expect(await b.json()).toEqual({ etat: 'refus', motif: 'Relance possible à 21h15.', data: { cause: 'delai', possibleLe: '2026-12-17T20:15:00.000Z' }, deja: true });
  });

  it('deux clés DIFFÉRENTES (deux clics volontaires) : deux relances', async () => {
    await post({ ...GESTE, cleIdempotence: 'relance-invitation-m3abc-xyz12345' });
    await post({ ...GESTE, cleIdempotence: 'relance-invitation-m4abc-xyz12345' });
    expect(h.relancer).toHaveBeenCalledTimes(2);
  });

  it('sans clé (un écran d’avant) : le geste d’avant, à chaque requête, sans deja ; une clé trop courte (7 caractères) vaut une absence de clé', async () => {
    const a = await post(GESTE);
    const b = await post(GESTE);
    expect(await a.json()).toEqual(ATTENDU);
    expect(await b.json()).toEqual(ATTENDU);
    await post({ ...GESTE, cleIdempotence: '1234567' });
    expect(h.relancer).toHaveBeenCalledTimes(3);
    expect(table.size).toBe(0);
  });

  it('la garde ne couvre que le geste : une demande incomplète (sans sorte) est refusée AVANT, sans poser de clé ni relancer', async () => {
    const r = await post({ action: 'relancer-invitation', demandeId: 96, occupationIds: [555], cleIdempotence: 'relance-invitation-m5abc-xyz12345' });
    expect(r.status).toBe(400);
    expect(h.relancer).not.toHaveBeenCalled();
    expect(table.size).toBe(0);
  });
});

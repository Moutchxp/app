import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) « JUSTIFICATIF REÇU » (et ses mails « Prévenir ») — UNE CLÉ PAR CLIC, À LA ROUTE DES ENTRETIENS : en JSON (une pièce d'un
 * mail) comme en multipart (un fichier téléversé). La VRAIE route et la VRAIE garde, base SIMULÉE (la table 573 en mémoire) ; l'écriture et l'envoi sont
 * simulés et COMPTÉS : une même clé n'enregistre et n'envoie qu'une fois.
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
vi.mock('../../../../../lib/location/garde', () => ({ exigerLocation: async () => ({ auteurId: 5 }) }));
vi.mock('../../../../../lib/admin/garde', () => ({ exigerAdministrateur: async () => ({ auteurId: 5 }), exigerCompteActif: async () => null }));
vi.mock('../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 5, libelle: 'jb.pons@exemple.test' }) }));
const h = vi.hoisted(() => ({ enregistrer: vi.fn(), prevenir: vi.fn() }));
vi.mock('../../../../../lib/location/suiviEntretienRepo', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), enregistrerFactureRecue: (...a: unknown[]) => h.enregistrer(...a) }));
vi.mock('../../../../../lib/location/prevenirJustificatifRepo', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  envoyerPrevenir: (...a: unknown[]) => h.prevenir(...a), refusPrevenir: async () => null, justificatifPiece: async () => null, justificatifStocke: async () => null,
}));
vi.mock('../../../../../lib/location/driveEntretienRepo', () => ({ deposerJustificatifDrive: vi.fn(async () => null), dossierEntretien: vi.fn() }));

import { POST } from './route';

const json = (corps: unknown) => POST(new Request('http://localhost/api/admin/location/entretiens', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }));
const multipart = (champs: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(champs)) f.set(k, v);
  f.set('fichier', new File([new Uint8Array([37, 80, 68, 70])], 'facture.pdf', { type: 'application/pdf' }));
  return POST(new Request('http://localhost/api/admin/location/entretiens', { method: 'POST', body: f }));
};
const FAIT = { etat: 'ok', data: { nouvellesDates: [{ libelle: 'Chaudière', date: '2027-11-20' }] } };
const CORPS = { action: 'facture-recue', lotId: 7, locataireId: 1, drive: false, dateRealisation: '2026-11-20', entretienIds: [1], pieceId: 3, prevenir: {} };

beforeEach(() => { table.clear(); for (const f of Object.values(h)) f.mockReset(); h.enregistrer.mockResolvedValue(FAIT); h.prevenir.mockResolvedValue({ envoyes: 1, echecs: 0 }); });

describe('🔴🔴 « Enregistrer » le justificatif : la même clé → UNE écriture (et donc une seule mise en file des mails « Prévenir »)', () => {
  it('JSON (une pièce d’un mail) : trois requêtes de la même clé → le dépôt appelé UNE fois ; les suivantes rejouent la réponse (deja: true)', async () => {
    const corps = { ...CORPS, cleIdempotence: 'entretiens-facture-recue-m1abc-xyz12345' };
    const a = await json(corps); const b = await json(corps); const c = await json(corps);
    expect(h.enregistrer).toHaveBeenCalledTimes(1);
    expect(h.enregistrer.mock.calls[0][0]).toBe(7);
    expect(await a.json()).toEqual(FAIT);
    expect(await b.json()).toEqual({ ...FAIT, deja: true });
    expect(await c.json()).toEqual({ ...FAIT, deja: true });
  });
  it('multipart (un fichier téléversé) : la clé est un champ du formulaire ; la même clé → UNE écriture', async () => {
    const champs = { lotId: '7', locataireId: '1', drive: '0', dateRealisation: '2026-11-20', entretienIds: '[1]', prevenir: '{}', cleIdempotence: 'entretiens-facture-recue-m2abc-xyz12345' };
    const a = await multipart(champs); const b = await multipart(champs);
    expect(h.enregistrer).toHaveBeenCalledTimes(1);
    expect(await a.json()).toEqual(FAIT);
    expect(await b.json()).toEqual({ ...FAIT, deja: true });
  });
  it('un refus de l’écriture (409) est rejoué tel quel ; deux clés : deux écritures ; sans clé : comme avant', async () => {
    h.enregistrer.mockResolvedValue({ etat: 'refus', motif: 'La date est dans le futur.' });
    const corps = { ...CORPS, cleIdempotence: 'entretiens-facture-recue-m3abc-xyz12345' };
    const a = await json(corps); const b = await json(corps);
    expect([a.status, b.status]).toEqual([409, 409]);
    expect(await b.json()).toEqual({ etat: 'refus', motif: 'La date est dans le futur.', deja: true });
    await json({ ...CORPS, cleIdempotence: 'entretiens-facture-recue-m4abc-xyz12345' });
    await json(CORPS); await json(CORPS);
    expect(h.enregistrer).toHaveBeenCalledTimes(4);
    expect(table.size).toBe(2);
  });
  it('un bien non désigné (400) est refusé AVANT la garde : aucune clé posée', async () => {
    const r = await json({ ...CORPS, lotId: undefined, cleIdempotence: 'entretiens-facture-recue-m5abc-xyz12345' });
    expect(r.status).toBe(400);
    expect(table.size).toBe(0);
  });
});

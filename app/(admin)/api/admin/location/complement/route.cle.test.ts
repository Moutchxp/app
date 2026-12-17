import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 17/12/2026) LE COMPLÉMENT PROPRIÉTAIRE ET LE DÉCOMPTE — UNE CLÉ PAR CLIC, À LA ROUTE : « une clé unique PAR CLIC, transmise au serveur et
 * gardée par la même garde d'idempotence que le composeur. […] Tests prouvant qu'une reprise avec la même clé ne produit jamais deux mails. » La VRAIE
 * route et la VRAIE garde (`gesteIdempotentRepo`), sur une base SIMULÉE (la table 573 en mémoire) ; les dépôts qui envoient les mails (la demande,
 * « Relancer maintenant », « Redemander », le décompte) sont simulés et COMPTÉS.
 */
interface Ligne { fini_le: Date | null; cree_le: Date; statut: number | null; reponse: unknown }
const table = vi.hoisted(() => new Map<string, Ligne>());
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
vi.mock('../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 5, libelle: 'jb.pons@exemple.test' }) }));
const h = vi.hoisted(() => ({ creer: vi.fn(), relancer: vi.fn(), continuer: vi.fn(), decompte: vi.fn(), arreter: vi.fn() }));
vi.mock('../../../../../lib/location/complement/demandeRepo', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()), creerDemande: (...a: unknown[]) => h.creer(...a),
}));
vi.mock('../../../../../lib/location/complement/suiviRepo', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  relancerMaintenant: (...a: unknown[]) => h.relancer(...a), continuerDemande: (...a: unknown[]) => h.continuer(...a), arreterDemande: (...a: unknown[]) => h.arreter(...a),
}));
vi.mock('../../../../../lib/location/complement/envoiDecompteRepo', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()), envoyerDecompteALaMain: (...a: unknown[]) => h.decompte(...a),
}));

import { POST } from './route';

const post = (corps: unknown) => POST(new Request('http://localhost/api/admin/location/complement', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }));
const CREATION = { action: 'creer', lotId: 9, destinataire: { id: 1 }, email: 'paul@exemple.test', champs: ['etage'], rythmeJours: 2, relancesMax: 5, message: '', civilite: null, origine: 'fiche_bien' };
const FAIT = { etat: 'ok', data: { demandeId: 77, email: 'paul@exemple.test', champs: ['etage'], copie: true, copieA: 'collegue@exemple.test', redirige: false } };

beforeEach(() => {
  table.clear();
  for (const f of Object.values(h)) f.mockReset();
  h.creer.mockResolvedValue(FAIT);
  h.relancer.mockResolvedValue({ etat: 'ok' });
  h.continuer.mockResolvedValue({ etat: 'ok' });
  h.decompte.mockResolvedValue({ etat: 'ok', data: { etat: 'envoye', envois: [{ nom: '_TEST Comptable', email: 'compta@exemple.test', etat: 'envoye', fichiers: 1, mails: 1 }] } });
  h.arreter.mockResolvedValue({ etat: 'ok' });
});

describe('🔴🔴 la demande de complément (« Envoyer la demande au propriétaire ») : la même clé ne crée pas deux demandes ni deux mails', () => {
  it('trois requêtes de la même clé : la demande est créée UNE fois ; les suivantes rejouent la réponse de la première (deja: true)', async () => {
    const corps = { ...CREATION, cleIdempotence: 'complement-creer-m1abc-xyz12345' };
    const a = await post(corps); const b = await post(corps); const c = await post(corps);
    expect(h.creer).toHaveBeenCalledTimes(1);
    expect([a.status, b.status, c.status]).toEqual([200, 200, 200]);
    expect(await a.json()).toEqual(FAIT);
    expect(await b.json()).toEqual({ ...FAIT, deja: true });
    expect(await c.json()).toEqual({ ...FAIT, deja: true });
  });
  it('« la demande est créée mais le mail n’est pas parti » (502 echec_mail) est rejoué tel quel : l’écran dit la même chose, rien n’est recréé', async () => {
    h.creer.mockResolvedValue({ etat: 'echec_mail', motif: 'refus du serveur de messagerie', demandeId: 78 });
    const corps = { ...CREATION, cleIdempotence: 'complement-creer-m2abc-xyz12345' };
    const a = await post(corps); const b = await post(corps);
    expect(h.creer).toHaveBeenCalledTimes(1);
    expect([a.status, b.status]).toEqual([502, 502]);
    expect(await b.json()).toEqual({ etat: 'echec_mail', motif: 'refus du serveur de messagerie', demandeId: 78, deja: true });
  });
  it('deux clés différentes : deux demandes (deux clics volontaires) ; sans clé : comme avant, à chaque requête', async () => {
    await post({ ...CREATION, cleIdempotence: 'complement-creer-m3abc-xyz12345' });
    await post({ ...CREATION, cleIdempotence: 'complement-creer-m4abc-xyz12345' });
    await post(CREATION); await post(CREATION);
    expect(h.creer).toHaveBeenCalledTimes(4);
    expect(table.size).toBe(2);
  });
});

describe('🔴🔴 les gestes du suivi qui envoient un mail : « Relancer maintenant », « Redemander », le décompte', () => {
  it('« Relancer maintenant » : la même clé → UNE relance, la réponse rejouée', async () => {
    const corps = { action: 'relancer', demandeId: 78, cleIdempotence: 'complement-relancer-m5abc-xyz12345' };
    const a = await post(corps); const b = await post(corps);
    expect(h.relancer).toHaveBeenCalledTimes(1);
    expect(h.relancer).toHaveBeenCalledWith(78, { id: 5, libelle: 'jb.pons@exemple.test' });
    expect(await a.json()).toEqual({ etat: 'ok' });
    expect(await b.json()).toEqual({ etat: 'ok', deja: true });
  });
  it('« Redemander » (continuer) : la même clé → UN mail ; son refus (409) rejoué tel quel', async () => {
    h.continuer.mockResolvedValue({ etat: 'refus', motif: 'Plus rien à demander : les informations choisies sont déjà reçues ou remplies.' });
    const corps = { action: 'continuer', demandeId: 78, champs: ['etage'], rythmeJours: 2, relancesMax: 5, message: '', cleIdempotence: 'complement-continuer-m6abc-xyz12345' };
    const a = await post(corps); const b = await post(corps);
    expect(h.continuer).toHaveBeenCalledTimes(1);
    expect([a.status, b.status]).toEqual([409, 409]);
    expect(await b.json()).toEqual({ etat: 'refus', motif: 'Plus rien à demander : les informations choisies sont déjà reçues ou remplies.', deja: true });
  });
  it('« Envoyer le décompte aux destinataires » et « Renvoyer à … » : la même clé → UN envoi ; la réponse (destinataire par destinataire) rejouée', async () => {
    const corps = { action: 'envoi_decompte', demandeId: 78, email: 'compta@exemple.test', cleIdempotence: 'complement-envoi-decompte-m7abc-xyz12345' };
    const a = await post(corps); const b = await post(corps);
    expect(h.decompte).toHaveBeenCalledTimes(1);
    expect(h.decompte).toHaveBeenCalledWith(78, { id: 5, libelle: 'jb.pons@exemple.test' }, 'compta@exemple.test');
    const ja = await a.json(); const jb = await b.json();
    expect(ja).toEqual({ etat: 'ok', data: { etat: 'envoye', envois: [{ nom: '_TEST Comptable', email: 'compta@exemple.test', etat: 'envoye', fichiers: 1, mails: 1 }] } });
    expect(jb).toEqual({ ...ja, deja: true });
  });
  it('un geste sans mail (« Arrêter les relances ») qui porterait une clé est gardé aussi — la garde ne nuit jamais ; sans clé, comme avant', async () => {
    const corps = { action: 'arreter', demandeId: 78, cleIdempotence: 'complement-arreter-m8abc-xyz12345' };
    await post(corps); await post(corps);
    expect(h.arreter).toHaveBeenCalledTimes(1);
    await post({ action: 'arreter', demandeId: 78 }); await post({ action: 'arreter', demandeId: 78 });
    expect(h.arreter).toHaveBeenCalledTimes(3);
  });
  it('une demande non désignée est refusée AVANT la garde : aucune clé posée, aucun geste', async () => {
    const r = await post({ action: 'relancer', cleIdempotence: 'complement-relancer-m9abc-xyz12345' });
    expect(r.status).toBe(400);
    expect(h.relancer).not.toHaveBeenCalled();
    expect(table.size).toBe(0);
  });
});

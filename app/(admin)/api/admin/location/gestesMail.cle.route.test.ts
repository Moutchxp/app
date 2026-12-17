import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) LES GESTES DE MAIL DE LA ROUTE LOCATION — UNE CLÉ PAR CLIC : « tous les gestes encore non couverts reçoivent la clé par
 * clic […]. Tests prouvant qu'une même clé ne produit jamais deux mails. » La VRAIE route et la VRAIE garde (`gesteIdempotentRepo`), sur une base SIMULÉE
 * (la table 573 en mémoire) ; les dépôts qui écrivent et envoient (préavis avec mails, refus de pré-visite, lien du compte rendu, sortie du portefeuille)
 * sont simulés et COMPTÉS. Même modèle que `relanceInvitation.cle.route.test.ts`.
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
const h = vi.hoisted(() => ({ preavis: vi.fn(), refus: vi.fn(), lienCr: vi.fn(), sortir: vi.fn(), avecMail: vi.fn(), synchroniser: vi.fn(async () => '') }));
vi.mock('../../../../lib/location/mailsPreavisSortieRepo', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), enregistrerPreavisAvecMails: (...a: unknown[]) => h.preavis(...a) }));
vi.mock('../../../../lib/location/previsiteRepo', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), envoyerRefus: (...a: unknown[]) => h.refus(...a) }));
vi.mock('../../../../lib/location/previsiteAuto', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), envoyerLienCompteRenduMaintenant: (...a: unknown[]) => h.lienCr(...a) }));
vi.mock('../../../../lib/location/portefeuilleRepo', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), sortirDuPortefeuille: (...a: unknown[]) => h.sortir(...a) }));
vi.mock('../../../../lib/location/mailPortefeuilleRepo', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), avecMail: (...a: unknown[]) => h.avecMail(...a) }));
vi.mock('../../../../lib/gestion/agendaSynchroRepo', () => ({ synchroniserApresGeste: () => h.synchroniser() }));

import { POST } from './route';

const post = (corps: unknown) => POST(new Request('http://localhost/api/admin/location', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }));
const PREAVIS = { action: 'enregistrer-preavis', occupationIds: [11, 12], recuLe: '2026-12-01', choix: { mode: 'mois', duree: 1 }, motif: null, envoyerMails: true, informerPartenaires: true };
const FAIT_PREAVIS = { etat: 'ok', data: { dateMax: '2027-01-01', preavis: 1 }, mails: { etat: 'ok', envois: [{ sorte: 'preavis_locataires', objet: 'Accusé de réception', a: ['alice@exemple.test'], cc: [], envoye: true, motif: null }] } };

beforeEach(() => {
  table.clear();
  for (const f of Object.values(h)) f.mockReset();
  h.preavis.mockResolvedValue(FAIT_PREAVIS);
  h.refus.mockResolvedValue({ etat: 'ok', data: { envois: [{ sorte: 'previsite_refus', objet: 'Pré-visite', a: ['carla@exemple.test'], cc: [], envoye: true, motif: null }], tacheAnnulee: 500 } });
  h.lienCr.mockResolvedValue({ etat: 'ok', envois: [{ sorte: 'previsite_lien_cr', objet: 'Lien du compte rendu', a: ['collegue@exemple.test'], cc: [], envoye: true, motif: null }] });
  h.sortir.mockResolvedValue({ etat: 'ok', data: { lots: [40], biens: 1, locations: 0, locataires: 0 } });
  h.avecMail.mockImplementation(async (r: unknown) => ({ ...(r as object), mail: { envoye: true, ignore: false, motif: null } }));
  h.synchroniser.mockResolvedValue('');
});

describe('🔴🔴 « Valider et envoyer » le préavis (le préavis, puis ses mails) : la même clé → UN enregistrement, UNE série de mails', () => {
  it('trois requêtes de la même clé : le dépôt appelé UNE fois ; les suivantes rejouent la réponse de la première (deja: true)', async () => {
    const corps = { ...PREAVIS, cleIdempotence: 'preavis-enregistrer-m1abc-xyz12345' };
    const a = await post(corps); const b = await post(corps); const c = await post(corps);
    expect(h.preavis).toHaveBeenCalledTimes(1);
    expect(await a.json()).toEqual(FAIT_PREAVIS);
    expect(await b.json()).toEqual({ ...FAIT_PREAVIS, deja: true });
    expect(await c.json()).toEqual({ ...FAIT_PREAVIS, deja: true });
    expect(table.get('preavis-enregistrer-m1abc-xyz12345')).toMatchObject({ statut: 200 });
  });
  it('un REFUS (déjà en préavis) est rejoué tel quel ; deux clés différentes : deux gestes ; sans clé : comme avant, rien dans la table', async () => {
    h.preavis.mockResolvedValue({ etat: 'refus', motif: 'Déjà en préavis.' });
    const corps = { ...PREAVIS, cleIdempotence: 'preavis-enregistrer-m2abc-xyz12345' };
    await post(corps);
    expect(await (await post(corps)).json()).toEqual({ etat: 'refus', motif: 'Déjà en préavis.', deja: true });
    expect(h.preavis).toHaveBeenCalledTimes(1);
    await post({ ...PREAVIS, cleIdempotence: 'preavis-enregistrer-m3abc-xyz12345' });
    await post({ ...PREAVIS, cleIdempotence: 'preavis-enregistrer-m4abc-xyz12345' });
    await post(PREAVIS); await post(PREAVIS);
    expect(h.preavis).toHaveBeenCalledTimes(5);
    expect(table.size).toBe(3);
  });
  it('un texte modifié refusé (400) l’est AVANT la garde : aucune clé posée, rien enregistré', async () => {
    const r = await post({ ...PREAVIS, retouches: { partie_protegee: { texte: 'x' } }, cleIdempotence: 'preavis-enregistrer-m5abc-xyz12345' });
    expect(r.status).toBe(400);
    expect(h.preavis).not.toHaveBeenCalled();
    expect(table.size).toBe(0);
  });
});

describe('🔴🔴 la pré-visite : « Refus / absence » (mails aux locataires, annulation aux collègues) et « Envoyer maintenant le lien du compte rendu »', () => {
  it('le refus : la même clé → UN envoi, UNE synchronisation d’agenda ; la réponse rejouée', async () => {
    const corps = { action: 'refus-previsite', occupationIds: [41], texte: 'Bonjour, aucun rendez-vous…', cleIdempotence: 'refus-previsite-m6abc-xyz12345' };
    const a = await post(corps); const b = await post(corps);
    expect(h.refus).toHaveBeenCalledTimes(1);
    expect(h.synchroniser).toHaveBeenCalledTimes(1);
    const ja = await a.json();
    expect(ja).toMatchObject({ etat: 'ok', data: { tacheAnnulee: 500 } });
    expect(await b.json()).toEqual({ ...ja, deja: true });
  });
  it('le lien du compte rendu : la même clé → UN envoi (aucune garde serveur ailleurs : chaque clic renvoyait) ; la réponse rejouée', async () => {
    const corps = { action: 'envoyer-lien-compte-rendu', occupationIds: [31], cleIdempotence: 'previsite-lien-cr-m7abc-xyz12345' };
    const a = await post(corps); const b = await post(corps); const c = await post(corps);
    expect(h.lienCr).toHaveBeenCalledTimes(1);
    expect(await a.json()).toMatchObject({ etat: 'ok', data: { envois: [{ sorte: 'previsite_lien_cr' }] } });
    expect(await b.json()).toMatchObject({ deja: true });
    expect(await c.json()).toMatchObject({ deja: true });
  });
});

describe('🔴🔴 la sortie du portefeuille (le mail de portefeuille) : la même clé → UNE sortie, UN mail', () => {
  it('« Archiver définitivement » un propriétaire : trois requêtes de la même clé → le dépôt et le mail UNE fois ; la réponse rejouée', async () => {
    const corps = { action: 'sortir', sujet: 'proprietaire', id: 7, origine: { origine: 'mise_en_vente', sousOrigine: 'autre_agence', precision: null }, cleIdempotence: 'proprietaire-sortir-m8abc-xyz12345' };
    const a = await post(corps); const b = await post(corps); const c = await post(corps);
    expect(h.sortir).toHaveBeenCalledTimes(1);
    expect(h.avecMail).toHaveBeenCalledTimes(1);
    const ja = await a.json();
    expect(ja).toMatchObject({ etat: 'ok', mail: { envoye: true } });
    expect(await b.json()).toEqual({ ...ja, deja: true });
    expect(await c.json()).toEqual({ ...ja, deja: true });
  });
});

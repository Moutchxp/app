import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (06/12/2026) — « RELANCER L'INVITATION », À LA ROUTE (règle 6 : « seuls les utilisateurs qui peuvent modifier ce rendez-vous peuvent
 * relancer ; contrôle CÔTÉ SERVEUR. Pour les autres, l'enveloppe n'apparaît pas »). La VRAIE route et le VRAI `peutModifierRdvPreavis` ; le dépôt de
 * la relance, les droits (droit « Location », statut du compte), le périmètre des préavis de test et l'agenda sont simulés.
 */
vi.mock('../../../../lib/db/client', () => ({ query: vi.fn(async () => ({ rows: [] })), withTransaction: vi.fn(), closePool: vi.fn() }));
const droits = vi.hoisted(() => ({ location: true, observateur: false }));
vi.mock('../../../../lib/location/garde', () => ({
  exigerLocation: async () => (droits.location ? { auteurId: 5 } : { refus: new Response(JSON.stringify({ erreur: 'ACCES_REVOQUE' }), { status: 403 }) }),
}));
vi.mock('../../../../lib/mon-espace/compteRepo', () => ({ estObservateur: async () => droits.observateur, estAdministrateur: async () => false }));
vi.mock('../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 5, libelle: 'jb.pons@exemple.test' }) }));
const perim = vi.hoisted(() => ({ issue: { ok: true, perimetre: null } as { ok: true; perimetre: null | { testId: number; createurEmail: string } } | { ok: false; motif: string } }));
vi.mock('../../../../lib/location/preavisTestRepo', () => ({
  perimetreDuGeste: async () => perim.issue, creerPreavisTest: vi.fn(), supprimerPreavisTest: vi.fn(), testDisponible: async () => false,
}));
const h = vi.hoisted(() => ({ relancer: vi.fn(), synchroniser: vi.fn(async (_id: number) => ' Agenda Google à jour.'), lireSuivi: vi.fn(), poserRelances: vi.fn(async (_l: unknown[]) => undefined),
  perimetreVu: [] as unknown[] }));
vi.mock('../../../../lib/gestion/relanceInvitationRepo', () => ({ relancerInvitation: (...a: unknown[]) => h.relancer(...a), relancesDesTaches: vi.fn(), cleRelance: vi.fn() }));
vi.mock('../../../../lib/gestion/agendaSynchroRepo', () => ({ synchroniserApresGeste: (id: number) => h.synchroniser(id) }));
vi.mock('../../../../lib/location/suiviPreavisRepo', () => ({ lireSuiviPreavis: (...a: unknown[]) => h.lireSuivi(...a), poserRelances: (l: unknown[]) => h.poserRelances(l) }));

import { GET, POST } from './route';
import { perimetreCourant } from '../../../../lib/location/perimetreTest';
import { MOTIF_RELANCE_SANS_DROIT } from '../../../../lib/location/droitRdvPreavis';

const post = (corps: unknown) => POST(new Request('http://localhost/api/admin/location', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }));
const GESTE = { action: 'relancer-invitation', sorte: 'previsite', demandeId: 96, occupationIds: [555] };
const FAIT = { ok: true, tacheId: 57, demandeId: 96, relanceId: 3, destinataire: 'Arnaud Jorel', statutAvant: 'en_attente', rouvert: false, relanceLe: '2026-12-06T20:05:00.000Z', mail: 'envoye',
  objet: 'Rappel : Pré-visite EDL de sortie — 1 rue Fictive — 11/12/2026 14h00-15h00' };

beforeEach(() => {
  droits.location = true; droits.observateur = false; perim.issue = { ok: true, perimetre: null }; h.perimetreVu = [];
  h.relancer.mockReset(); h.synchroniser.mockClear(); h.lireSuivi.mockReset(); h.poserRelances.mockClear();
  h.relancer.mockImplementation(async () => { h.perimetreVu.push(perimetreCourant()); return FAIT; });
});

describe('🔴 règle 6 — le droit : celui de modifier le rendez-vous, exigé par le serveur', () => {
  it('ACCÈS BLOQUÉ : sans le droit « Location » (un compte qui n’a que la Gestion) → 403, rien n’est relancé', async () => {
    droits.location = false;
    const r = await post(GESTE);
    expect(r.status).toBe(403);
    expect(h.relancer).not.toHaveBeenCalled();
  });

  it('ACCÈS BLOQUÉ : un compte en lecture seule (observateur), même avec la tuile Location → 403 et son motif, rien n’est relancé', async () => {
    droits.observateur = true;
    const r = await post(GESTE);
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ etat: 'refus', motif: MOTIF_RELANCE_SANS_DROIT });
    expect(h.relancer).not.toHaveBeenCalled();
  });

  it('UTILISATEUR AUTORISÉ : la relance de CETTE demande, pour le rendez-vous de CE préavis, au nom de la personne connectée', async () => {
    const r = await post(GESTE);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ etat: 'ok', data: { relanceLe: FAIT.relanceLe, statutAvant: 'en_attente', mail: 'envoye', objet: FAIT.objet, agenda: '' } });
    expect(h.relancer).toHaveBeenCalledTimes(1);
    expect(h.relancer).toHaveBeenCalledWith({ demandeId: 96, auteur: { id: 5, libelle: 'jb.pons@exemple.test' }, rdv: { sorte: 'previsite', occupationIds: [555] } });
    // « En attente » relancé : aucun statut ne change, l'agenda n'est pas touché
    expect(h.synchroniser).not.toHaveBeenCalled();
  });

  it('un « Refusé » relancé (repassé « En attente ») : l’agenda du rendez-vous suit, comme après une réponse', async () => {
    h.relancer.mockResolvedValue({ ...FAIT, statutAvant: 'refusee', rouvert: true });
    const r = await post({ ...GESTE, sorte: 'edl' });
    expect((await r.json()).data).toMatchObject({ statutAvant: 'refusee', agenda: 'Agenda Google à jour.' });
    expect(h.relancer.mock.calls[0][0]).toMatchObject({ rdv: { sorte: 'edl', occupationIds: [555] } });
    expect(h.synchroniser).toHaveBeenCalledTimes(1);
    expect(h.synchroniser).toHaveBeenCalledWith(57);
  });

  it.each([
    ['sans la sorte du rendez-vous', { ...GESTE, sorte: undefined }], ['une sorte inconnue', { ...GESTE, sorte: 'tache' }],
    ['sans la demande', { ...GESTE, demandeId: undefined }], ['une demande illisible', { ...GESTE, demandeId: '96 OR 1=1' }],
    ['sans le préavis', { ...GESTE, occupationIds: [] }],
  ])('demande incomplète (%s) → 400, rien n’est relancé', async (_nom, corps) => {
    const r = await post(corps);
    expect(r.status).toBe(400);
    expect(h.relancer).not.toHaveBeenCalled();
  });
});

describe('🔴 règle 7 — les refus du dépôt sont rendus tels quels : le motif, sa cause, et l’heure où la relance redevient possible', () => {
  it.each([
    ['moins de 10 minutes', { cause: 'delai', statut: 429, motif: 'Une relance vient d’être envoyée à Arnaud JOREL : relance possible à 21h15 (au plus une toutes les 10 minutes).', possibleLe: '2026-12-06T20:15:00.000Z' }],
    ['rendez-vous passé', { cause: 'passe', statut: 409, motif: 'Rendez-vous passé : l’invitation ne peut plus être renvoyée.' }],
    ['rendez-vous annulé', { cause: 'annule', statut: 409, motif: 'Rendez-vous annulé : l’invitation ne peut plus être renvoyée.' }],
    ['une demande qui n’est pas celle de ce rendez-vous', { cause: 'autre_rdv', statut: 404, motif: 'Cette invitation n’est pas celle de ce rendez-vous : rechargez la page.' }],
    ['le mail n’est pas parti', { cause: 'mail', statut: 502, motif: 'Le mail de relance à Arnaud JOREL n’est pas parti : rien n’a changé.' }],
    ['la migration 554 absente', { cause: 'sans_schema', statut: 503, motif: 'Relancer une invitation : la mise à jour de la base (migration 554) reste à appliquer.' }],
  ])('%s', async (_nom, refus) => {
    h.relancer.mockResolvedValue({ ok: false, ...refus });
    const r = await post(GESTE);
    expect(r.status).toBe(refus.statut);
    const { possibleLe, ...reste } = refus as { cause: string; statut: number; motif: string; possibleLe?: string };
    expect(await r.json()).toEqual({ etat: 'refus', motif: reste.motif, data: { cause: reste.cause, ...(possibleLe ? { possibleLe } : {}) } });
    expect(h.synchroniser).not.toHaveBeenCalled();
  });
});

describe('🔴 un préavis de TEST : la relance s’exécute dans son périmètre (le mail ne part qu’à son créateur)', () => {
  it('le périmètre du test est posé autour de la relance', async () => {
    perim.issue = { ok: true, perimetre: { testId: 2, createurEmail: 'a.jorel@exemple.test' } };
    expect((await post(GESTE)).status).toBe(200);
    expect(h.perimetreVu).toEqual([{ testId: 2, createurEmail: 'a.jorel@exemple.test' }]);
  });
  it('un vrai préavis : aucun périmètre', async () => {
    await post(GESTE);
    expect(h.perimetreVu).toEqual([null]);
  });
  it('un test mêlé à de vrais locataires : refusé avant tout (403), rien n’est relancé', async () => {
    perim.issue = { ok: false, motif: 'Un préavis de test ne se mêle jamais à de vrais locataires : refusé.' };
    expect((await post(GESTE)).status).toBe(403);
    expect(h.relancer).not.toHaveBeenCalled();
  });
});

describe('🔴 la liste : de quoi relancer n’est posé sur les lignes que pour qui peut modifier ces rendez-vous', () => {
  const lire = () => GET(new Request('http://localhost/api/admin/location?preavisEnCours=1'));
  const SUIVI = { disponible: true, lignes: [{ cle: 'A' }] };
  it('compte Location : les lignes du suivi commun, puis les enveloppes', async () => {
    h.lireSuivi.mockResolvedValue(SUIVI);
    const r = await lire();
    expect(await r.json()).toEqual({ etat: 'ok', data: SUIVI });
    expect(h.poserRelances).toHaveBeenCalledTimes(1);
    expect(h.poserRelances).toHaveBeenCalledWith(SUIVI.lignes);
  });
  it('compte en lecture seule (observateur) : le suivi commun, AUCUNE enveloppe', async () => {
    droits.observateur = true;
    h.lireSuivi.mockResolvedValue(SUIVI);
    expect(await (await lire()).json()).toEqual({ etat: 'ok', data: SUIVI });
    expect(h.poserRelances).not.toHaveBeenCalled();
  });
});

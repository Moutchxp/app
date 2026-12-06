import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 Arno (06/12/2026) — « MES TÂCHES » : RÉPONDRE AU RENDEZ-VOUS D'UN PRÉAVIS DE TEST, DANS LE PÉRIMÈTRE DU TEST ════════════════════════════
 * La même réponse que le lien du mail (`/api/tache/reponse`), donnée connecté : par la tâche (sans jeton) ou par le jeton. Elle s'exécutait
 * elle aussi hors de tout périmètre (constaté le 06/12/2026 : la confirmation d'un refus posé depuis « Mes tâches » sur un préavis de test visait
 * gestion@ et le collègue qui avait invité). Désormais : réponse, agenda, récapitulatif et confirmation dans le périmètre du test de la tâche à
 * laquelle on répond ; une tâche ordinaire : rien ne change. Dépôt, agenda et session SIMULÉS : la VRAIE route et le VRAI périmètre
 * (`dansLePerimetreDeLaTache`, `perimetreTest`). Ce que le verrou des mails laisse partir : `app/api/tache/reponse/perimetreTest.itest.ts`.
 */
let session: { sub: number } | null = { sub: 12 };
let compte: { id: number; nom: string } | null = { id: 12, nom: 'Emma Essai' };
let issue: { ok: true; statut: 'acceptee' | 'refusee'; message: string; tacheId: number; demandeId: number } | { ok: false; statut: number; message: string } =
  { ok: true, statut: 'acceptee', message: 'Tâche acceptée. Merci !', tacheId: 64, demandeId: 105 };
/** La tâche que désigne chaque lien connu. */
let tachesDesLiens: Record<string, number> = {};
let perimetreDuTest: { testId: number; createurEmail: string } | null = null;
let perimetreImpossible: string | null = null;
let perimetresDemandes: unknown[] = [];
let reponses: unknown[] = [];
/** Chaque effet de la réponse, et le test dans le périmètre duquel il s'est produit (`null` : hors de tout périmètre). */
let deroule: { quoi: string; test: number | null }[] = [];
let dansQuelTest: () => number | null = () => null;

vi.mock('server-only', () => ({}));
vi.mock('../../../../../lib/admin/session', () => ({
  NOM_COOKIE: 'svv_admin_session',
  verifierJeton: async (jeton: string) => (jeton === 'session-valide' && session !== null ? { sub: String(session.sub) } : null),
  sessionDepuisPayload: (p: { sub: string }) => ({ sub: Number(p.sub) }),
}));
vi.mock('../../../../../lib/gestion/schema', () => ({ acceptationTacheDisponible: async () => true }));
vi.mock('../../../../../lib/gestion/acceptationRepo', () => ({
  compteSelonRegle: async () => compte,
  tacheDuLien: async (jeton: string) => tachesDesLiens[jeton] ?? null,
  repondreDemande: async (o: unknown) => { reponses.push(o); if (issue.ok) deroule.push({ quoi: 'réponse écrite', test: dansQuelTest() }); return issue; },
  agendaApresAcceptation: () => 'ajoutee',
  envoyerRecapitulatif: async () => { deroule.push({ quoi: 'récapitulatif', test: dansQuelTest() }); return null; },
  envoyerConfirmationAcceptation: async () => { deroule.push({ quoi: 'confirmation', test: dansQuelTest() }); return null; },
}));
vi.mock('../../../../../lib/gestion/agendaSynchroRepo', () => ({
  synchroniserApresGeste: async () => { deroule.push({ quoi: 'agenda', test: dansQuelTest() }); return ' Agenda Google à jour.'; },
}));
vi.mock('../../../../../lib/location/perimetreDuGeste', () => ({
  perimetreDuGeste: async (o: unknown) => {
    perimetresDemandes.push(o);
    return perimetreImpossible !== null ? { ok: false, motif: perimetreImpossible } : { ok: true, perimetre: perimetreDuTest };
  },
}));

const { POST } = await import('./route');
const { perimetreCourant } = await import('../../../../../lib/location/perimetreTest');
dansQuelTest = () => perimetreCourant()?.testId ?? null;

const poster = (corps: unknown, cookie: string | null = 'svv_admin_session=session-valide') => POST(new Request('http://local/api/admin/taches/reponse', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie === null ? {} : { cookie }) }, body: JSON.stringify(corps),
}));

beforeEach(() => {
  session = { sub: 12 }; compte = { id: 12, nom: 'Emma Essai' };
  issue = { ok: true, statut: 'acceptee', message: 'Tâche acceptée. Merci !', tacheId: 64, demandeId: 105 };
  tachesDesLiens = { 'JETON-du-mail': 64 };
  perimetreDuTest = null; perimetreImpossible = null; perimetresDemandes = []; reponses = []; deroule = [];
});

const TEST = { testId: 22, createurEmail: 'createur@exemple.test' };
const ACCEPTER = ['réponse écrite', 'agenda', 'récapitulatif', 'confirmation'];
const REFUSER = ['réponse écrite', 'agenda', 'confirmation'];

describe('🔴 « Mes tâches » — le rendez-vous d’un préavis de TEST : la réponse s’exécute dans le périmètre du test', () => {
  it('accepter PAR LA TÂCHE (sans jeton) : réponse, agenda, récapitulatif, confirmation — tout dans le périmètre du test de CETTE tâche', async () => {
    perimetreDuTest = TEST;
    const res = await poster({ tacheId: 64, decision: 'accepter' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ etat: 'ok', statut: 'acceptee', message: 'Tâche acceptée. Merci ! Agenda Google à jour.' });
    expect(perimetresDemandes).toEqual([{ tacheIds: [64] }]);
    expect(deroule).toEqual(ACCEPTER.map((quoi) => ({ quoi, test: 22 })));
    expect(reponses).toEqual([{ jeton: null, tacheId: 64, decision: 'accepter', motif: null, utilisateur: { id: 12, libelle: 'Emma Essai' }, nom: 'Emma Essai' }]);
    expect(dansQuelTest()).toBeNull();
  });

  it('refuser par la tâche : la confirmation du refus dans le périmètre ; pas de récapitulatif, comme avant', async () => {
    perimetreDuTest = TEST;
    issue = { ok: true, statut: 'refusee', message: 'Refus enregistré : la personne qui vous l’a confiée va la réattribuer.', tacheId: 64, demandeId: 105 };
    const res = await poster({ tacheId: 64, decision: 'refuser', motif: 'Pas disponible' });
    expect(res.status).toBe(200);
    expect(deroule).toEqual(REFUSER.map((quoi) => ({ quoi, test: 22 })));
    expect(reponses[0]).toMatchObject({ tacheId: 64, decision: 'refuser', motif: 'Pas disponible' });
  });

  it('répondre PAR LE JETON, connecté : le périmètre de la tâche que le lien désigne (le `tacheId` du corps ne compte pas)', async () => {
    perimetreDuTest = TEST;
    const res = await poster({ jeton: 'JETON-du-mail', tacheId: 999, decision: 'accepter' });
    expect(res.status).toBe(200);
    expect(perimetresDemandes).toEqual([{ tacheIds: [64] }]);
    expect(reponses[0]).toMatchObject({ jeton: 'JETON-du-mail', tacheId: null });
    expect(deroule).toEqual(ACCEPTER.map((quoi) => ({ quoi, test: 22 })));
  });

  it('une tâche ORDINAIRE : les mêmes effets, dans le même ordre, hors de tout périmètre — rien ne change', async () => {
    const res = await poster({ tacheId: 64, decision: 'accepter' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ etat: 'ok', statut: 'acceptee', message: 'Tâche acceptée. Merci ! Agenda Google à jour.' });
    expect(deroule).toEqual(ACCEPTER.map((quoi) => ({ quoi, test: null })));
  });

  it('seule la tâche à laquelle on répond compte : un bien ou des occupations glissés dans le corps sont ignorés', async () => {
    await poster({ tacheId: 64, decision: 'accepter', lotId: 5, lotIds: [5, 6], occupationId: 3, occupationIds: [1, 2] });
    expect(perimetresDemandes).toEqual([{ tacheIds: [64] }]);
  });

  it('la réponse refusée par le dépôt (demande d’un autre, déjà servie…) : son message et son statut, comme avant ; aucun envoi', async () => {
    perimetreDuTest = TEST;
    issue = { ok: false, statut: 409, message: 'Cette demande a déjà reçu une réponse.' };
    const res = await poster({ tacheId: 64, decision: 'accepter' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ erreur: 'Cette demande a déjà reçu une réponse.' });
    expect(deroule).toEqual([]);
  });

  it('périmètre impossible à établir : 403 avec le motif ; la réponse n’est PAS traitée', async () => {
    perimetreImpossible = 'Deux préavis de test dans un même geste : refusé.';
    const res = await poster({ tacheId: 64, decision: 'accepter' });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ erreur: 'Deux préavis de test dans un même geste : refusé.' });
    expect(reponses).toEqual([]);
    expect(deroule).toEqual([]);
  });

  it('les refus d’avant passent AVANT toute lecture du périmètre : sans session 401, compte hors règle 403, décision ou demande manquante 400', async () => {
    expect((await poster({ tacheId: 64, decision: 'accepter' }, null)).status).toBe(401);
    compte = null;
    expect((await poster({ tacheId: 64, decision: 'accepter' })).status).toBe(403);
    compte = { id: 12, nom: 'Emma Essai' };
    expect((await poster({ tacheId: 64, decision: 'peut-être' })).status).toBe(400);
    expect((await poster({ decision: 'accepter' })).status).toBe(400);
    expect((await poster({ tacheId: -3, decision: 'accepter' })).status).toBe(400);
    expect(perimetresDemandes).toEqual([]);
    expect(reponses).toEqual([]);
  });

  it('un jeton inconnu, connecté : aucun périmètre n’est cherché ; le dépôt répond comme avant', async () => {
    issue = { ok: false, statut: 409, message: 'Ce lien n’est pas valable.' };
    const res = await poster({ jeton: 'JETON-inconnu', decision: 'accepter' });
    expect(res.status).toBe(409);
    expect(perimetresDemandes).toEqual([]);
    expect(reponses).toHaveLength(1);
  });
});

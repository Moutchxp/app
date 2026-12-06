import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — « Paramètres Location › Suivis » n'était réservé aux administrateurs QU'À L'ÉCRAN. Un collaborateur
 * qui a la tuile Location pouvait, en appelant la route, réécrire les modèles des mails automatiques (envoyés aux locataires et aux
 * propriétaires), les réglages d'un suivi et ses catégories. Le serveur exige désormais un administrateur (rôle relu en base).
 */
vi.mock('server-only', () => ({}));
vi.mock('../../../../../lib/location/garde', () => ({ exigerLocation: async () => ({ ok: true }) }));
const exigerAdministrateur = vi.fn();
vi.mock('../../../../../lib/admin/garde', () => ({ exigerAdministrateur: (...a: unknown[]) => exigerAdministrateur(...a) }));
vi.mock('../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 8, libelle: 'Collaborateur Location' }) }));
const modeles = { enregistrerModele: vi.fn(async () => ({ etat: 'ok' })), dupliquerModele: vi.fn(async () => ({ etat: 'ok' })), supprimerModele: vi.fn(async () => ({ etat: 'ok' })), revenirAuTexteOrigine: vi.fn(async () => ({ etat: 'ok' })) };
vi.mock('../../../../../lib/suivis/modelesMailRepo', () => modeles);
const reglages = { enregistrerReglagesSuivi: vi.fn(async () => ({ etat: 'ok' })), poserRelancesActives: vi.fn(async () => ({ etat: 'ok' })) };
vi.mock('../../../../../lib/suivis/reglagesSuivisRepo', () => reglages);
const categories = { validerCategories: vi.fn(async () => ({ etat: 'ok' })) };
vi.mock('../../../../../lib/suivis/categoriesSuiviRepo', () => categories);
vi.mock('../../../../../lib/suivis/positionsSuiviRepo', () => ({ positionsDesLignes: async () => ({ positions: [] }) }));
const poserInterrupteurSuivi = vi.fn(async (..._a: unknown[]) => ({ etat: 'ok' }));
vi.mock('../../../../../lib/suivis/passagesSuivisRepo', () => ({ poserInterrupteurSuivi: (...a: unknown[]) => poserInterrupteurSuivi(...a) }));
const desactiverRelancesAvecPremier = vi.fn(async (..._a: unknown[]) => false);
vi.mock('../../../../../lib/suivis/modeAutomatisationRepo', () => ({ desactiverRelancesAvecPremier: (...a: unknown[]) => desactiverRelancesAvecPremier(...a) }));

const { POST } = await import('./route');
const poster = (corps: unknown) => POST(new Request('http://x/api/admin/location/suivis', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }));
const REFUS = { refus: Response.json({ erreur: 'INTERDIT' }, { status: 403 }) };
const GESTES: [string, Record<string, unknown>][] = [
  ['enregistrer un modèle de mail', { action: 'modele-enregistrer', suivi: 'assurance_locataire', cle: 'rappel_1', objet: 'Objet', corps: 'Texte' }],
  ['dupliquer un modèle', { action: 'modele-dupliquer', suivi: 'assurance_locataire', cle: 'rappel_1' }],
  ['supprimer un modèle', { action: 'modele-supprimer', suivi: 'assurance_locataire', cle: 'rappel_1' }],
  ['revenir au texte d’origine', { action: 'modele-origine', suivi: 'assurance_locataire', cle: 'rappel_1' }],
  ['valider les catégories et périodes', { action: 'categories', suivi: 'assurance_locataire', config: {} }],
  ['enregistrer les réglages', { action: 'reglages', suivi: 'assurance_locataire', reglages: {} }],
];
const ecritures = () => [...Object.values(modeles), reglages.enregistrerReglagesSuivi, categories.validerCategories];

beforeEach(() => { vi.clearAllMocks(); });

describe.each(GESTES)('%s', (_nom, corps) => {
  it('🔴 un collaborateur (tuile Location, non administrateur) est refusé : 403, RIEN n’est écrit', async () => {
    exigerAdministrateur.mockResolvedValue(REFUS);
    const r = await poster(corps);
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ etat: 'refus', motif: 'Paramètres Location : réservé aux administrateurs.' });
    for (const f of ecritures()) expect(f).not.toHaveBeenCalled();
  });

  it('un administrateur passe, comme avant', async () => {
    exigerAdministrateur.mockResolvedValue({ auteurId: 1 });
    expect((await poster(corps)).status).toBe(200);
    expect(ecritures().filter((f) => f.mock.calls.length > 0)).toHaveLength(1);
  });
});

describe('les interrupteurs de l’écran de travail ne sont pas concernés', () => {
  it('« relances-interrupteur » ne demande pas le rôle administrateur (posé aussi depuis l’écran du suivi)', async () => {
    exigerAdministrateur.mockResolvedValue(REFUS);
    expect((await poster({ action: 'relances-interrupteur', suivi: 'assurance_locataire', actif: false })).status).toBe(200);
    expect(exigerAdministrateur).not.toHaveBeenCalled();
    expect(reglages.poserRelancesActives).toHaveBeenCalledTimes(1);
  });
});

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 5) — LES INTERRUPTEURS D'ALERTES. « Alertes au service gestion » et « date à renseigner » ne
 * se posent que dans Paramètres Location (réservé aux administrateurs) ; le serveur les acceptait du seul droit Location. Le premier mail
 * automatique (« rappel »), lui, se pose aussi depuis l'écran de travail du suivi (bouton de mode) : il reste au droit Location.
 */
describe('🔴 les interrupteurs d’alertes d’un suivi annuel sont réservés aux administrateurs', () => {
  it.each(['alerte', 'alerte_date'])('ACCÈS BLOQUÉ : un collaborateur ne pose pas « %s » — 403, rien n’est écrit', async (sorte) => {
    exigerAdministrateur.mockResolvedValue(REFUS);
    const r = await poster({ action: 'interrupteur', suivi: 'assurance_locataire', sorte, actif: false });
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ etat: 'refus', motif: 'Paramètres Location : réservé aux administrateurs.' });
    expect(poserInterrupteurSuivi).not.toHaveBeenCalled();
  });

  it.each(['alerte', 'alerte_date'])('UTILISATEUR AUTORISÉ INCHANGÉ : un administrateur pose « %s », comme avant', async (sorte) => {
    exigerAdministrateur.mockResolvedValue({ auteurId: 1 });
    const r = await poster({ action: 'interrupteur', suivi: 'assurance_pno', sorte, actif: true });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ etat: 'ok' });
    expect(poserInterrupteurSuivi).toHaveBeenCalledWith('assurance_pno', sorte, true, { id: 8, libelle: 'Collaborateur Location' });
    expect(desactiverRelancesAvecPremier).not.toHaveBeenCalled();
  });

  it('INCHANGÉ : le premier mail automatique (« rappel ») se pose toujours avec le seul droit Location — le rôle n’est même pas demandé', async () => {
    exigerAdministrateur.mockResolvedValue(REFUS);
    const r = await poster({ action: 'interrupteur', suivi: 'taxe_fonciere', sorte: 'rappel', actif: false });
    expect(r.status).toBe(200);
    expect(exigerAdministrateur).not.toHaveBeenCalled();
    expect(poserInterrupteurSuivi).toHaveBeenCalledWith('taxe_fonciere', 'rappel', false, { id: 8, libelle: 'Collaborateur Location' });
    expect(desactiverRelancesAvecPremier).toHaveBeenCalledTimes(1); // désactiver ① désactive ② : inchangé
  });

  it('une sorte inconnue reste refusée avant tout (400), comme avant', async () => {
    exigerAdministrateur.mockResolvedValue(REFUS);
    expect((await poster({ action: 'interrupteur', suivi: 'assurance_locataire', sorte: 'autre', actif: true })).status).toBe(400);
    expect(poserInterrupteurSuivi).not.toHaveBeenCalled();
  });
});

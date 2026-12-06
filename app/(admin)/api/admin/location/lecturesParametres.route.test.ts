import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 5) — LES LECTURES DE « PARAMÈTRES LOCATION › SUIVIS » SONT RÉSERVÉES AUX ADMINISTRATEURS.
 * Le pendant, en lecture, des gestes d'écriture réservés le même jour (`suivis/parametresAdmin.route.test.ts`). La page Paramètres et sa roue
 * n'existent que pour un administrateur ; ces sept lectures étaient pourtant servies au seul droit Location : réglages complets d'un suivi,
 * mails qui partiraient au prochain passage (destinataires, textes), journaux, modèles et leurs versions, configuration des catégories.
 * Les trois lectures que des écrans de TRAVAIL demandent restent au droit Location. Dépôts simulés : aucune base, rien n'est lu pour de vrai.
 */
vi.mock('server-only', () => ({}));
vi.mock('../../../../lib/db/client', () => ({ query: vi.fn(async () => ({ rows: [], rowCount: 0 })), withTransaction: vi.fn(), closePool: vi.fn() }));
vi.mock('../../../../lib/location/garde', () => ({ exigerLocation: async () => ({ ok: true, auteurId: 8 }) }));
const exigerAdministrateur = vi.fn();
vi.mock('../../../../lib/admin/garde', () => ({ exigerAdministrateur: (...a: unknown[]) => exigerAdministrateur(...a), exigerCompteActif: async () => null }));
vi.mock('../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 8, libelle: 'Collaborateur Location' }) }));

const lus = vi.hoisted(() => ({ appels: [] as string[] }));
const lecteur = <T,>(nom: string, rendu: T) => vi.fn(async (..._a: unknown[]) => { lus.appels.push(nom); return rendu; });
vi.mock('../../../../lib/location/rappelEntretienRepo', async (orig) => ({ ...(await orig<object>()), apercuRappels: lecteur('apercuRappels', { actif: true, mails: [{ a: ['locataire@exemple.fr'] }] }) }));
vi.mock('../../../../lib/location/alerteEntretienRepo', async (orig) => ({ ...(await orig<object>()), apercuAlertes: lecteur('apercuAlertes', { actif: true, alertes: [] }) }));
vi.mock('../../../../lib/location/alerteDateEntretienRepo', async (orig) => ({ ...(await orig<object>()), lireInterrupteurDate: lecteur('lireInterrupteurDate', { actif: true, journal: [] }) }));
vi.mock('../../../../lib/location/alerteVingtRepo', async (orig) => ({ ...(await orig<object>()), passeAlerteVingt: lecteur('passeAlerteVingt', { essai: true }) }));
// la porte commune des suivis annuels : l'aperçu de Paramètres (`apercuSuivi`), et une lecture de travail (`suiviAssuranceLocataire`) pour le contraste
vi.mock('../../../../lib/suivis/lectureSuivis', async (orig) => ({ ...(await orig<object>()),
  lectureSuiviAnnuel: vi.fn(async (p: (k: string) => string | null) => {
    if (p('apercuSuivi') !== null) { lus.appels.push('apercuSuivi'); return { data: { interrupteurs: {}, partiraient: [{ a: ['proprietaire@exemple.fr'] }] } }; }
    if (p('lectureDeTravail') !== null) { lus.appels.push('lectureDeTravail'); return { data: { lignes: [] } }; }
    return undefined;
  }) }));
vi.mock('../../../../lib/suivis/modelesMailRepo', async (orig) => ({ ...(await orig<object>()),
  modelesDeLaCarte: lecteur('modelesDeLaCarte', { modeles: [{ cle: 'rappel_1', corps: 'Texte du modèle' }], versions: [] }),
  lireBibliotheque: lecteur('lireBibliotheque', { suivi: 'assurance_locataire', modeles: [] }) }));
vi.mock('../../../../lib/suivis/categoriesSuiviRepo', async (orig) => ({ ...(await orig<object>()),
  lireCategories: lecteur('lireCategories', { config: { categories: [] }, disponible: true }), versionsCategories: lecteur('versionsCategories', []) }));
vi.mock('../../../../lib/suivis/positionsSuiviRepo', async (orig) => ({ ...(await orig<object>()), positionsDesLignes: lecteur('positionsDesLignes', { positions: [], aujourdhui: '2026-12-06' }) }));
vi.mock('../../../../lib/suivis/reglagesSuivisRepo', async (orig) => ({ ...(await orig<object>()),
  lireReglagesSuivi: lecteur('lireReglagesSuivi', { relancesActives: false, joursFenetre: null, echeanceMoisJour: null }),
  journalDesReglages: lecteur('journalDesReglages', [{ par: 'Arno', quoi: 'délai' }]), derniersEnvois: lecteur('derniersEnvois', [{ a: 'locataire@exemple.fr' }]),
  reglagesDisponibles: lecteur('reglagesDisponibles', true) }));
vi.mock('../../../../lib/suivis/relancesSuivisRepo', async (orig) => ({ ...(await orig<object>()), apercuRelances: lecteur('apercuRelances', [{ a: ['locataire@exemple.fr'], objet: 'Relance' }]) }));

const { GET } = await import('./route');
const lire = (q: string) => GET(new Request(`http://x/api/admin/location?${q}`));
const REFUS = { refus: Response.json({ erreur: 'INTERDIT' }, { status: 403 }) };
const collaborateur = () => exigerAdministrateur.mockResolvedValue(REFUS);
const administrateur = () => exigerAdministrateur.mockResolvedValue({ auteurId: 1 });

/** Les sept lectures de Paramètres : la requête, et le premier lecteur qu'elle appelle une fois admise. */
const PARAMETRES: [string, string, string][] = [
  ['les rappels d’entretien (mails qui partiraient, journal)', 'rappelsEntretien=1', 'apercuRappels'],
  ['les alertes au service gestion', 'alertesEntretien=1', 'apercuAlertes'],
  ['l’alerte « date d’entretien à renseigner »', 'alertesDateEntretien=1', 'lireInterrupteurDate'],
  ['l’aperçu d’un suivi annuel (interrupteurs, ce qui partirait, journal)', 'apercuSuivi=assurance_locataire', 'apercuSuivi'],
  ['la carte des modèles de mail (gabarits, versions)', 'modelesSuivi=assurance_locataire', 'modelesDeLaCarte'],
  ['les catégories et périodes (configuration, historique)', 'categoriesSuivi=assurance_locataire', 'lireCategories'],
  ['les réglages complets (relances qui partiraient, derniers envois, journal)', 'reglagesSuivi=assurance_locataire', 'lireReglagesSuivi'],
];

beforeEach(() => { vi.clearAllMocks(); lus.appels.length = 0; });

describe.each(PARAMETRES)('%s — ?%s', (_nom, requete, premierLecteur) => {
  it('🔴 ACCÈS BLOQUÉ : un collaborateur (tuile Location, non administrateur) est refusé — 403, rien n’est lu', async () => {
    collaborateur();
    const r = await lire(`${requete}&v=3`);
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ etat: 'refus', motif: 'Paramètres Location : réservé aux administrateurs.' });
    expect(r.headers.get('Cache-Control')).toBe('private, no-store');
    expect(lus.appels).toEqual([]);
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : un administrateur reçoit la lecture, comme avant', async () => {
    administrateur();
    const r = await lire(`${requete}&v=3`);
    expect(r.status, JSON.stringify(lus.appels)).toBe(200);
    const corps = await r.json() as { etat: string; data: unknown };
    expect(corps.etat).toBe('ok');
    expect(corps.data).toBeTruthy();
    expect(lus.appels).toContain(premierLecteur);
  });
});

it('UTILISATEUR AUTORISÉ INCHANGÉ : les réglages complets d’un administrateur portent toujours leurs dix rubriques', async () => {
  administrateur();
  const { data } = await (await lire('reglagesSuivi=assurance_locataire')).json() as { data: Record<string, unknown> };
  expect(Object.keys(data).sort()).toEqual(['categories', 'defauts', 'disponible', 'envois', 'journal', 'menu', 'permisChaines', 'reglages', 'relancables', 'relances']);
  expect(data.journal).toEqual([{ par: 'Arno', quoi: 'délai' }]);
  expect(data.envois).toEqual([{ a: 'locataire@exemple.fr' }]);
  expect(data.relances).toEqual([{ a: ['locataire@exemple.fr'], objet: 'Relance' }]);
});

describe('les lectures des écrans de TRAVAIL restent au seul droit Location (le rôle n’est même pas demandé)', () => {
  beforeEach(() => { collaborateur(); });

  it('la bibliothèque des modèles (la fenêtre d’écriture d’un mail)', async () => {
    const r = await lire('bibliothequeSuivi=assurance_locataire');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ etat: 'ok', data: { suivi: 'assurance_locataire', modeles: [] } });
    expect(lus.appels).toEqual(['lireBibliotheque']);
    expect(exigerAdministrateur).not.toHaveBeenCalled();
  });

  it('les réglages LÉGERS (la périodicité proposée par le formulaire du bien) : les réglages seuls, sans journal ni envois', async () => {
    const r = await lire('reglagesSuivi=entretiens&leger=1');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ etat: 'ok', data: { reglages: { relancesActives: false, joursFenetre: null, echeanceMoisJour: null } } });
    expect(lus.appels).toEqual(['lireReglagesSuivi']);
    expect(exigerAdministrateur).not.toHaveBeenCalled();
  });

  it('le mode essai de l’alerte des 20 % et une lecture de travail d’un suivi annuel', async () => {
    expect((await lire('alerteVingtEssai=1')).status).toBe(200);
    expect((await lire('lectureDeTravail=1')).status).toBe(200);
    expect(lus.appels).toEqual(['passeAlerteVingt', 'lectureDeTravail']);
    expect(exigerAdministrateur).not.toHaveBeenCalled();
  });

  it('un suivi inconnu reste refusé par 400 (aucun indice de plus pour un collaborateur)', async () => {
    expect((await lire('reglagesSuivi=inconnu')).status).toBe(400);
    expect((await lire('bibliothequeSuivi=inconnu')).status).toBe(400);
  });
});

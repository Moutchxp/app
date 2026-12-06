import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 5) — ENTRETIENS : LES DEUX INTERRUPTEURS D'ALERTES SONT RÉSERVÉS AUX ADMINISTRATEURS.
 * « Alertes au service gestion » (`interrupteur-alertes`) et « date d'entretien à renseigner » (`interrupteur-date-a-renseigner`) ne se posent
 * que dans Paramètres Location, réservé aux administrateurs ; le serveur les acceptait du seul droit Location. L'interrupteur du premier mail
 * (`interrupteur`) se pose aussi depuis l'écran de travail du suivi (bouton de mode) : il reste au droit Location. Dépôts simulés.
 */
vi.mock('server-only', () => ({}));
vi.mock('../../../../../lib/location/garde', () => ({ exigerLocation: async () => ({ ok: true }) }));
const exigerAdministrateur = vi.fn();
vi.mock('../../../../../lib/admin/garde', () => ({ exigerAdministrateur: (...a: unknown[]) => exigerAdministrateur(...a) }));
vi.mock('../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 8, libelle: 'Collaborateur Location' }) }));
const poserInterrupteur = vi.fn(async (..._a: unknown[]) => ({ etat: 'ok' }));
const poserInterrupteurAlertes = vi.fn(async (..._a: unknown[]) => ({ etat: 'ok' }));
const poserInterrupteurDate = vi.fn(async (..._a: unknown[]) => ({ etat: 'ok' }));
vi.mock('../../../../../lib/location/rappelEntretienRepo', () => ({ poserInterrupteur: (...a: unknown[]) => poserInterrupteur(...a) }));
vi.mock('../../../../../lib/location/alerteEntretienRepo', () => ({ poserInterrupteurAlertes: (...a: unknown[]) => poserInterrupteurAlertes(...a) }));
vi.mock('../../../../../lib/location/alerteDateEntretienRepo', () => ({ poserInterrupteurDate: (...a: unknown[]) => poserInterrupteurDate(...a) }));
vi.mock('../../../../../lib/location/suiviEntretienRepo', () => ({ enregistrerFactureRecue: vi.fn() }));
vi.mock('../../../../../lib/location/mailEntretienRepo', () => ({ noterAppelEntretien: vi.fn() }));
vi.mock('../../../../../lib/location/driveEntretienRepo', () => ({ deposerJustificatifDrive: vi.fn(), dossierEntretien: vi.fn() }));
vi.mock('../../../../../lib/location/entretienAnnexeRepo', () => ({ poserDateAnniversaireManquante: vi.fn() }));
vi.mock('../../../../../lib/location/prevenirJustificatifRepo', () => ({ envoyerPrevenir: vi.fn(), justificatifPiece: vi.fn(), justificatifStocke: vi.fn(), ligneDeLaCle: vi.fn(), lirePrevenir: vi.fn(), refusPrevenir: vi.fn() }));
const desactiverRelancesAvecPremier = vi.fn(async (..._a: unknown[]) => false);
vi.mock('../../../../../lib/suivis/modeAutomatisationRepo', () => ({ desactiverRelancesAvecPremier: (...a: unknown[]) => desactiverRelancesAvecPremier(...a) }));

const { POST } = await import('./route');
const poster = (corps: unknown) => POST(new Request('http://x/api/admin/location/entretiens', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }));
const REFUS = { refus: Response.json({ erreur: 'INTERDIT' }, { status: 403 }) };
const AUTEUR = { id: 8, libelle: 'Collaborateur Location' };
const ALERTES: [string, string, typeof poserInterrupteurAlertes][] = [
  ['« Alertes au service gestion »', 'interrupteur-alertes', poserInterrupteurAlertes],
  ['« Alertes internes : date d’entretien à renseigner »', 'interrupteur-date-a-renseigner', poserInterrupteurDate],
];

beforeEach(() => { vi.clearAllMocks(); });

describe.each(ALERTES)('%s', (_nom, action, ecriture) => {
  it('🔴 ACCÈS BLOQUÉ : un collaborateur (tuile Location, non administrateur) est refusé — 403, rien n’est écrit', async () => {
    exigerAdministrateur.mockResolvedValue(REFUS);
    for (const actif of [true, false]) {
      const r = await poster({ action, actif });
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ etat: 'refus', motif: 'Paramètres Location : réservé aux administrateurs.' });
    }
    for (const f of [poserInterrupteur, poserInterrupteurAlertes, poserInterrupteurDate]) expect(f).not.toHaveBeenCalled();
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : un administrateur le pose, comme avant (même réponse, même écriture)', async () => {
    exigerAdministrateur.mockResolvedValue({ auteurId: 1 });
    const r = await poster({ action, actif: false });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ etat: 'ok' });
    expect(ecriture).toHaveBeenCalledWith(false, AUTEUR);
  });

  it('un état illisible reste refusé (400) pour un administrateur, comme avant', async () => {
    exigerAdministrateur.mockResolvedValue({ auteurId: 1 });
    expect((await poster({ action, actif: 'oui' })).status).toBe(400);
    expect(ecriture).not.toHaveBeenCalled();
  });
});

describe('l’interrupteur de l’écran de travail n’est pas concerné', () => {
  it('INCHANGÉ : « interrupteur » (le premier mail automatique) se pose avec le seul droit Location — le rôle n’est même pas demandé', async () => {
    exigerAdministrateur.mockResolvedValue(REFUS);
    const r = await poster({ action: 'interrupteur', actif: false });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ etat: 'ok' });
    expect(exigerAdministrateur).not.toHaveBeenCalled();
    expect(poserInterrupteur).toHaveBeenCalledWith(false, AUTEUR);
    expect(desactiverRelancesAvecPremier).toHaveBeenCalledWith('entretiens', AUTEUR); // désactiver ① désactive ② : inchangé
  });
});

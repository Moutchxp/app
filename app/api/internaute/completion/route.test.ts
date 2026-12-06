import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mocks des dépendances de la route (mêmes spécificateurs que dans route.ts). On teste l'ORCHESTRATION de l'Écran B
// — CAS 2 (consentement donné SEULEMENT en B → création + frappe du jeton d'émission) et CAS 3 (aucun consentement) —
// SANS base, SANS pipeline, SANS jeton réel. `signerJetonEmission` renvoie un PLACEHOLDER opaque : aucun secret, aucun
// vrai jeton nulle part (ni en clair, ni en log).
const { validerCorpsIngestion, auMoinsUnConsentement } = vi.hoisted(() => ({
  validerCorpsIngestion: vi.fn(),
  auMoinsUnConsentement: vi.fn(),
}));
const { ingererProfil } = vi.hoisted(() => ({ ingererProfil: vi.fn() }));
const { completerParcours } = vi.hoisted(() => ({ completerParcours: vi.fn() }));
const { verifierJetonRectification, signerJetonEmission } = vi.hoisted(() => ({
  verifierJetonRectification: vi.fn(),
  signerJetonEmission: vi.fn(),
}));

// Classes d'erreur : la route fait `e instanceof …` dans son catch (non atteint par ces cas heureux, mais l'export doit
// exister). HOISTÉES avec les mocks : les factory `vi.mock` sont remontées en tête du fichier → une `class` déclarée plus
// bas ne serait pas encore initialisée au moment où la factory s'exécute (ReferenceError).
const { ErreurAucunConsentement, ErreurEmailDuplique } = vi.hoisted(() => ({
  ErreurAucunConsentement: class extends Error {},
  ErreurEmailDuplique: class extends Error {},
}));

vi.mock('../../../lib/internaute/ingestion', () => ({ validerCorpsIngestion, auMoinsUnConsentement }));
vi.mock('../../../lib/internaute/socle', () => ({ ingererProfil, ErreurAucunConsentement }));
vi.mock('../../../lib/internaute/cycleVie', () => ({ completerParcours, ErreurEmailDuplique }));
vi.mock('../../../lib/internaute/jetonRectification', () => ({ verifierJetonRectification, signerJetonEmission }));
// (06/12/2026, E12) la liste des adresses du point, simulée : aucune base n'est lue par ces épreuves
const { adressesProches } = vi.hoisted(() => ({ adressesProches: vi.fn() }));
vi.mock('../../../lib/db/adressesProches', () => ({ adressesProches }));

import { POST } from './route';

// Corps SANS jeton (jetonFourni=false → pas de CAS 1). `validerCorpsIngestion` étant mocké, le contenu réel importe peu ;
// on fournit un `corps` cohérent que la route relit (`corps.consentements`, `corps.identite`).
const CORPS = {
  identite: { prenom: 'Recon', nom: 'EcranB', email: 'recon@example.test', telephone: null },
  consentements: [{ finalite: 'email_marketing', version: 1 }],
  projet: { versionTunnel: 1, payload: {} },
};
const req = (body: unknown) => ({ json: async () => body }) as unknown as Request;

beforeEach(() => {
  validerCorpsIngestion.mockReset();
  auMoinsUnConsentement.mockReset();
  ingererProfil.mockReset();
  completerParcours.mockReset();
  verifierJetonRectification.mockReset();
  signerJetonEmission.mockReset();
  validerCorpsIngestion.mockReturnValue({ ok: true, corps: CORPS });
});

describe('POST /api/internaute/completion — émission à l’Écran B (CAS 2) & non-couplage (CAS 3)', () => {
  it('(a) consentement en B, pas de jeton en A → CAS 2 : frappe le jeton du projet créé et le RENVOIE', async () => {
    auMoinsUnConsentement.mockReturnValue(true); // au moins un consentement coché en B
    ingererProfil.mockResolvedValue({ internauteId: 'internaute-neuf', projetId: 77, creeInternaute: true });
    signerJetonEmission.mockResolvedValue('jeton-emission-mock'); // PLACEHOLDER opaque, jamais un vrai jeton

    const res = await POST(req({ ...CORPS })); // pas de `jeton` → CAS 2 (jamais CAS 1)
    // le jeton est frappé pour le projet RÉELLEMENT créé dans cette requête
    expect(signerJetonEmission).toHaveBeenCalledWith(77);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, cree: true, complete: true, projetId: 77, jetonEmission: 'jeton-emission-mock' });
    // CAS 2 pur : aucune complétion d'un profil existant
    expect(completerParcours).not.toHaveBeenCalled();
  });

  it('(b) aucun consentement nulle part → CAS 3 : aucun profil créé, aucun jeton', async () => {
    auMoinsUnConsentement.mockReturnValue(false); // rien coché en B

    const res = await POST(req({ ...CORPS, consentements: [] }));
    expect(ingererProfil).not.toHaveBeenCalled(); // invariant « consentement avant persistance » : aucune création
    expect(signerJetonEmission).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, cree: false, complete: false });
    expect(body.jetonEmission).toBeUndefined();
    expect(body.projetId).toBeUndefined();
  });
});

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat E12) — le second chemin qui crée un projet (consentement donné à l'Écran B, sans jeton) applique
 * la même règle que l'enregistrement : l'adresse du certificat est une adresse de la liste du point.
 */
describe('🔴 POST /api/internaute/completion (CAS 2) — l’adresse enregistrée est une adresse de la liste du point', () => {
  const LISTE = [{ cle: 'ban-12', libelle: '12 Rue Victor Hugo, Asnières-sur-Seine' }, { cle: 'ban-14', libelle: '14 Rue Victor Hugo, Asnières-sur-Seine' }];
  const avecPoint = (adresse: string) => ({ ...CORPS, projet: { versionTunnel: 1, payload: { cleAdresseBan: 'x' }, lat: 48.9, lon: 2.26, adresseNormalisee: adresse } });
  beforeEach(() => {
    auMoinsUnConsentement.mockReturnValue(true);
    ingererProfil.mockResolvedValue({ internauteId: 'i', projetId: 78, creeInternaute: true });
    signerJetonEmission.mockResolvedValue('jeton-emission-mock');
    adressesProches.mockReset().mockResolvedValue(LISTE);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('ACCÈS BLOQUÉ : adresse hors de la liste → la première de la liste est enregistrée', async () => {
    validerCorpsIngestion.mockReturnValue({ ok: true, corps: avecPoint('1 Avenue Foch, Paris 16e') });
    expect((await POST(req({ ...CORPS }))).status).toBe(200);
    const [enregistre, statut, depuisB] = ingererProfil.mock.calls[0] as [{ projet: Record<string, unknown> }, string, boolean];
    expect(enregistre.projet.adresseNormalisee).toBe('12 Rue Victor Hugo, Asnières-sur-Seine');
    expect(enregistre.projet.payload).toEqual({ cleAdresseBan: 'ban-12' });
    expect([statut, depuisB]).toEqual(['complet', true]); // le reste de l'appel est inchangé
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : adresse de la liste → le projet reçu est enregistré tel quel', async () => {
    const corps = avecPoint('14 Rue Victor Hugo, Asnières-sur-Seine');
    validerCorpsIngestion.mockReturnValue({ ok: true, corps });
    await POST(req({ ...CORPS }));
    expect((ingererProfil.mock.calls[0][0] as { projet: unknown }).projet).toBe(corps.projet);
    expect(ingererProfil.mock.calls[0][0]).toMatchObject({ identite: CORPS.identite, consentements: CORPS.consentements });
  });
});

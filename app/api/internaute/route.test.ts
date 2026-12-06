import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * POST /api/internaute — LIVRAISON (Commit 2). La route de l'Écran A doit désormais ACCEPTER un corps à 0 consentement :
 * elle crée le profil (`ingererProfil`) et frappe le jeton d'émission — le PDF est dû à tous. On mocke `socle`
 * (`ingererProfil`) et les signeurs ; `validerCorpsIngestion` reste RÉEL → on prouve qu'un vrai corps à 0 consentement
 * passe la validation et n'est PLUS refusé (422 supprimé). Aucun secret, aucune base.
 */
const { ingererProfil } = vi.hoisted(() => ({ ingererProfil: vi.fn() }));
const { signerJetonRectification, signerJetonEmission } = vi.hoisted(() => ({
  signerJetonRectification: vi.fn(),
  signerJetonEmission: vi.fn(),
}));
vi.mock('../../lib/internaute/socle', () => ({ ingererProfil, ErreurAucunConsentement: class extends Error {} }));
vi.mock('../../lib/internaute/jetonRectification', () => ({ signerJetonRectification, signerJetonEmission }));
// (06/12/2026, E12) la liste des adresses du point, simulée : aucune base n'est lue par ces épreuves
const { adressesProches } = vi.hoisted(() => ({ adressesProches: vi.fn() }));
vi.mock('../../lib/db/adressesProches', () => ({ adressesProches }));

import { POST } from './route';

function requete(body: unknown): Request {
  return new Request('http://localhost/api/internaute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// Corps VALIDE (identité + projet requis) mais SANS aucun consentement.
const CORPS_SANS_CONSENTEMENT = {
  identite: { prenom: 'Sans', nom: 'Consentement', email: 'livraison@example.com', telephone: null },
  consentements: [],
  projet: { versionTunnel: 1, payload: {}, verdict: 'SANS_VIS_A_VIS', etage: 0, dernierEtage: false },
};

describe('POST /api/internaute — 0 consentement n’est plus refusé (Commit 2)', () => {
  it('0 consentement → 200, profil ingéré, jeton d’émission frappé (le PDF pourra partir)', async () => {
    ingererProfil.mockResolvedValue({ internauteId: 'uuid-livraison', projetId: 77, creeInternaute: true });
    signerJetonRectification.mockResolvedValue('JETON_RECT');
    signerJetonEmission.mockResolvedValue('JETON_EMISSION');

    const res = await POST(requete(CORPS_SANS_CONSENTEMENT));

    expect(res.status).toBe(200); // AVANT Commit 2 : 422 « au moins un consentement requis »
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.projetId).toBe(77);
    expect(data.jetonEmission).toBe('JETON_EMISSION');
    expect(ingererProfil).toHaveBeenCalledTimes(1); // la route INGÈRE au lieu de refuser
  });
});

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat E12, décision 3) — CE QUI EST ENREGISTRÉ EST CE QUE LE FORMULAIRE PEUT ENVOYER. Le certificat
 * relit le projet enregistré ici : son étage et sa hauteur rejouent le verdict, son adresse et son type de bien sont imprimés.
 */
describe('🔴 POST /api/internaute — exactement les bornes du formulaire (E12)', () => {
  const LISTE = [{ cle: 'ban-12', libelle: '12 Rue Victor Hugo, Asnières-sur-Seine', distanceM: 3, memeParcelle: true },
    { cle: 'ban-14', libelle: '14 Rue Victor Hugo, Asnières-sur-Seine', distanceM: 9, memeParcelle: false }];
  const corps = (projet: Record<string, unknown>) => ({
    identite: { prenom: 'Ada', nom: 'Lovelace', email: 'ada@example.com', telephone: null }, consentements: [],
    projet: { versionTunnel: 1, payload: { typeBien: 'Appartement', epoque: 'De 1914 à 1947', cleAdresseBan: 'ban-12' }, verdict: 'SANS_VIS_A_VIS', etage: 2, dernierEtage: false,
      lat: 48.90693182287072, lon: 2.269431435588249, adresseSaisie: '12 Rue Victor Hugo 92600 Asnières-sur-Seine', adresseNormalisee: '12 Rue Victor Hugo, Asnières-sur-Seine',
      hauteurSousPlafondM: 2.5, ...projet },
  });
  const projetEnregistre = () => (ingererProfil.mock.calls[0][0] as { projet: Record<string, unknown> }).projet;

  beforeEach(() => {
    ingererProfil.mockReset().mockResolvedValue({ internauteId: 'uuid', projetId: 91, creeInternaute: true });
    signerJetonRectification.mockReset().mockResolvedValue('JETON_RECT');
    signerJetonEmission.mockReset().mockResolvedValue('JETON_EMISSION');
    adressesProches.mockReset().mockResolvedValue(LISTE);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it.each([
    ['une hauteur sous plafond de 60 m (l’œil passerait au-dessus des toits)', { hauteurSousPlafondM: 60 }, 'hauteurSousPlafondM invalide'],
    ['un étage négatif', { etage: -2 }, 'etage invalide'],
    ['un type de bien hors des boutons', { payload: { typeBien: 'Palais — voir https://exemple.org' } }, 'typeBien invalide'],
    ['une époque hors des boutons', { payload: { epoque: 'Très ancienne' } }, 'epoque invalide'],
  ])('ACCÈS BLOQUÉ : %s → 422, RIEN n’est enregistré, aucun jeton d’émission n’est frappé', async (_nom, forge, erreur) => {
    const res = await POST(requete(corps(forge)));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ ok: false, erreurs: [erreur] });
    expect(ingererProfil).not.toHaveBeenCalled();
    expect(signerJetonEmission).not.toHaveBeenCalled();
    expect(adressesProches).not.toHaveBeenCalled();
  });

  it('ACCÈS BLOQUÉ : une adresse qui n’est pas dans la liste du point n’est pas enregistrée — la première de la liste l’est, avec sa clé', async () => {
    const res = await POST(requete(corps({ adresseNormalisee: '1 Avenue Foch, Paris 16e', payload: { typeBien: 'Appartement', cleAdresseBan: 'forgée' } })));
    expect(res.status).toBe(200); // jamais un refus : la règle de l'écran est appliquée
    expect(adressesProches).toHaveBeenCalledWith(48.90693182287072, 2.269431435588249);
    expect(projetEnregistre().adresseNormalisee).toBe('12 Rue Victor Hugo, Asnières-sur-Seine');
    expect(projetEnregistre().payload).toEqual({ typeBien: 'Appartement', cleAdresseBan: 'ban-12' });
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : ce que l’écran envoie est enregistré tel quel (adresse proposée, ou « Alternatives ») ; même réponse', async () => {
    for (const [adresse, cle] of [['12 Rue Victor Hugo, Asnières-sur-Seine', 'ban-12'], ['14 Rue Victor Hugo, Asnières-sur-Seine', 'ban-14']]) {
      ingererProfil.mockClear();
      const envoye = corps({ adresseNormalisee: adresse, payload: { typeBien: 'Duplex', epoque: 'De 2001 à 2010', surface: '82', nbPieces: 4, cleAdresseBan: cle }, etage: 5, hauteurSousPlafondM: 3.2 });
      const res = await POST(requete(envoye));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, cree: true, projetId: 91, jetonRectification: 'JETON_RECT', jetonEmission: 'JETON_EMISSION' });
      expect(projetEnregistre()).toMatchObject({ adresseNormalisee: adresse, adresseSaisie: '12 Rue Victor Hugo 92600 Asnières-sur-Seine', etage: 5, hauteurSousPlafondM: 3.2,
        payload: { typeBien: 'Duplex', epoque: 'De 2001 à 2010', surface: '82', nbPieces: 4, cleAdresseBan: cle } });
    }
  });

  it('INCHANGÉ : liste vide (commune hors de notre extraction) ou illisible (base indisponible) → l’adresse reçue est enregistrée, le certificat reste dû', async () => {
    adressesProches.mockResolvedValueOnce([]);
    expect((await POST(requete(corps({ adresseNormalisee: '3 Chemin des Vignes, Meaux' })))).status).toBe(200);
    expect(projetEnregistre().adresseNormalisee).toBe('3 Chemin des Vignes, Meaux');
    ingererProfil.mockClear();
    adressesProches.mockRejectedValueOnce(new Error('timeout'));
    expect((await POST(requete(corps({ adresseNormalisee: 'adresse reçue' })))).status).toBe(200);
    expect(projetEnregistre().adresseNormalisee).toBe('adresse reçue');
  });
});

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 2) — l'identifiant interne du dossier ne sort plus. Pour une adresse mail déjà connue, c'était
 * l'identifiant du dossier d'UN AUTRE qui partait vers qui avait tapé cette adresse. L'écran ne lit que les deux jetons et `projetId`.
 */
describe('🔴 POST /api/internaute — la réponse ne porte plus l’identifiant du dossier', () => {
  const CORPS = { identite: { prenom: 'Ada', nom: 'Lovelace', email: 'ada@example.com', telephone: null }, consentements: [],
    projet: { versionTunnel: 1, payload: {}, verdict: 'SANS_VIS_A_VIS', etage: 0, dernierEtage: false } };
  beforeEach(() => {
    signerJetonRectification.mockReset().mockResolvedValue('JETON_RECT');
    signerJetonEmission.mockReset().mockResolvedValue('JETON_EMISSION');
  });

  it('ACCÈS BLOQUÉ : dossier NEUF comme dossier RÉUTILISÉ (adresse déjà cliente) → aucun `internauteId` dans le corps', async () => {
    for (const creeInternaute of [true, false]) {
      ingererProfil.mockReset().mockResolvedValue({ internauteId: 'uuid-du-dossier', projetId: 12, creeInternaute });
      const corps = await (await POST(requete(CORPS))).json();
      expect(corps).not.toHaveProperty('internauteId');
      expect(JSON.stringify(corps)).not.toContain('uuid-du-dossier');
    }
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : ce que l’écran lit (`lireIssueIngestion`) est le même qu’avant, dossier neuf ou réutilisé', async () => {
    const { lireIssueIngestion } = await import('../../lib/tunnel/finTunnelConnecte');
    ingererProfil.mockReset().mockResolvedValue({ internauteId: 'u', projetId: 12, creeInternaute: true });
    expect(lireIssueIngestion(await (await POST(requete(CORPS))).json())).toEqual({ jetonRectification: 'JETON_RECT', jetonEmission: 'JETON_EMISSION', projetId: 12 });
    ingererProfil.mockReset().mockResolvedValue({ internauteId: 'u', projetId: 13, creeInternaute: false });
    // dossier réutilisé : pas de jeton de rectification (l'écran passe en lecture seule, comme avant), le jeton d'émission toujours
    expect(lireIssueIngestion(await (await POST(requete(CORPS))).json())).toEqual({ jetonRectification: null, jetonEmission: 'JETON_EMISSION', projetId: 13 });
  });
});

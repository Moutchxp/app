import { describe, it, expect } from 'vitest';
import { validerCorpsIngestion, consentementServicePresent, auMoinsUnConsentement } from './ingestion';
import { finalitesActivesTunnel, texteExiste, FINALITE_SERVICE } from './textesConsentement';

function corpsValide(overrides: Record<string, unknown> = {}) {
  return {
    identite: { prenom: 'Ada', nom: 'Lovelace', email: 'ada@example.com', telephone: '+33612345678' },
    consentements: [{ finalite: 'recontact_interne', version: 1 }],
    projet: {
      versionTunnel: 1,
      payload: { typeBien: 'Appartement', surface: '75' }, // (06/12/2026) une valeur des boutons de l'écran, telle qu'il l'envoie
      verdict: 'SANS_VIS_A_VIS',
      score: 42.5,
      etage: 3,
      dernierEtage: true,
      residencePrincipale: true,
      communeInsee: '92004',
      lat: 48.9,
      lon: 2.26,
      adresseSaisie: '1 rue X',
      adresseNormalisee: '1 Rue X, 92004',
    },
    ...overrides,
  };
}

describe('validerCorpsIngestion — chemin nominal', () => {
  it('un corps complet et valide → ok, normalisé', () => {
    const r = validerCorpsIngestion(corpsValide());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.corps.identite.email).toBe('ada@example.com');
      expect(r.corps.consentements).toHaveLength(1);
      expect(r.corps.projet.verdict).toBe('SANS_VIS_A_VIS');
      expect(r.corps.projet.score).toBe(42.5);
    }
  });

  it('trim + normalise la casse de l’identité (par segment ; email intact)', () => {
    const r = validerCorpsIngestion(corpsValide({ identite: { prenom: '  jean-pierre  ', nom: ' JOREL ', email: ' Ada@Example.com ' } }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.corps.identite.prenom).toBe('Jean-Pierre'); // trim + 1re lettre de CHAQUE segment
      expect(r.corps.identite.nom).toBe('Jorel'); // segment tout-majuscule → reste minusculisé
      expect(r.corps.identite.email).toBe('Ada@Example.com'); // email : trim SEUL, la casse ne bouge pas
      expect(r.corps.identite.telephone).toBeNull(); // absent → null (nullable)
    }
  });

  it('colonnes stables nullables : un projet INDÉTERMINÉ (verdict null, score null) reste valide', () => {
    const r = validerCorpsIngestion(
      corpsValide({ projet: { versionTunnel: 1, payload: {}, verdict: null, score: null, communeInsee: null } }),
    );
    expect(r.ok).toBe(true);
  });
});

describe('validerCorpsIngestion — mode d’origine (ModeOrigine, migration 033)', () => {
  const projetAvec = (mode: unknown) => ({ projet: { versionTunnel: 1, payload: {}, modeOrigine: mode } });

  it.each(['semi_auto', 'manuel'])('mode valide « %s » → écrit tel quel', (mode) => {
    const r = validerCorpsIngestion(corpsValide(projetAvec(mode)));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.corps.projet.modeOrigine).toBe(mode);
  });

  it('mode ABSENT du corps → null (mode inconnu, admis — pas une erreur)', () => {
    const r = validerCorpsIngestion(corpsValide()); // corpsValide n'envoie aucun modeOrigine
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.corps.projet.modeOrigine).toBeNull();
  });

  it.each([
    ['valeur hors liste fermée', 'automatique'],
    ['chaîne vide', ''],
    ['nombre (mal typé)', 3],
    ['booléen (mal typé)', true],
    ['objet (mal typé)', { x: 1 }],
    ['null explicite', null],
  ])('mode %s → null, corps VALIDE (LENIENT : aucune erreur, aucune exception)', (_l, mode) => {
    const r = validerCorpsIngestion(corpsValide(projetAvec(mode)));
    expect(r.ok).toBe(true); // une valeur de mode illégitime ne DOIT jamais rejeter le corps ni jeter
    if (r.ok) expect(r.corps.projet.modeOrigine).toBeNull();
  });
});

describe('validerCorpsIngestion — rejets', () => {
  it('corps non-objet → erreur', () => {
    expect(validerCorpsIngestion(null).ok).toBe(false);
    expect(validerCorpsIngestion('x').ok).toBe(false);
  });

  it('email invalide → erreur', () => {
    const r = validerCorpsIngestion(corpsValide({ identite: { prenom: 'A', nom: 'B', email: 'pas-un-email' } }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs).toContain('email invalide');
  });

  it('prénom/nom manquants → erreur', () => {
    const r = validerCorpsIngestion(corpsValide({ identite: { prenom: '', nom: '', email: 'a@b.co' } }));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erreurs).toContain('prenom requis');
      expect(r.erreurs).toContain('nom requis');
    }
  });

  it('consentement inconnu (version forgée) → erreur (anti-forge)', () => {
    const r = validerCorpsIngestion(corpsValide({ consentements: [{ finalite: 'recontact_interne', version: 99 }] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs.some((e) => e.includes('consentement inconnu'))).toBe(true);
  });

  it('verdict hors énumération → erreur', () => {
    const r = validerCorpsIngestion(corpsValide({ projet: { versionTunnel: 1, payload: {}, verdict: 'PEUT_ETRE' } }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs).toContain('verdict invalide');
  });

  it('versionTunnel manquant → erreur', () => {
    const r = validerCorpsIngestion(corpsValide({ projet: { payload: {} } }));
    expect(r.ok).toBe(false);
  });

  it('etage fractionnaire forgé (3.5) → erreur (entier attendu)', () => {
    const r = validerCorpsIngestion(corpsValide({ projet: { versionTunnel: 1, payload: {}, etage: 3.5 } }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs).toContain('etage invalide');
  });

  it('commune_insee non conforme au format INSEE → erreur (null reste accepté)', () => {
    const mauvais = validerCorpsIngestion(corpsValide({ projet: { versionTunnel: 1, payload: {}, communeInsee: '9200' } }));
    expect(mauvais.ok).toBe(false);
    if (!mauvais.ok) expect(mauvais.erreurs).toContain('communeInsee invalide');
    const nul = validerCorpsIngestion(corpsValide({ projet: { versionTunnel: 1, payload: {}, communeInsee: null } }));
    expect(nul.ok).toBe(true);
  });
});

describe('consentementServicePresent — recontactabilité F1 (PAS la porte de création)', () => {
  it('F1 présent → true (recontactable par téléphone)', () => {
    expect(consentementServicePresent([{ finalite: 'recontact_interne', version: 1 }])).toBe(true);
  });
  it('seulement F2 → false (pas recontactable par téléphone, même si un profil PEUT être créé)', () => {
    expect(consentementServicePresent([{ finalite: 'email_marketing', version: 1 }])).toBe(false);
  });
  it('liste vide → false', () => {
    expect(consentementServicePresent([])).toBe(false);
  });
});

describe('auMoinsUnConsentement — PORTE DE CRÉATION élargie (au moins un des 3)', () => {
  it('F1 seul → true (profil créé, non-régression)', () => {
    expect(auMoinsUnConsentement([{ finalite: 'recontact_interne', version: 1 }])).toBe(true);
  });
  it('F2 SEUL → true : profil créé + consentement F2 persistable (le trou RGPD est fermé)', () => {
    expect(auMoinsUnConsentement([{ finalite: 'email_marketing', version: 1 }])).toBe(true);
  });
  it('F1 + F2 → true', () => {
    expect(
      auMoinsUnConsentement([
        { finalite: 'recontact_interne', version: 1 },
        { finalite: 'email_marketing', version: 1 },
      ]),
    ).toBe(true);
  });
  it('AUCUN consentement → false (certificat délivré ailleurs, mais AUCUN profil créé — non-couplage)', () => {
    expect(auMoinsUnConsentement([])).toBe(false);
  });
});

describe('catalogue de textes de consentement', () => {
  it('F1 (service) v1 existe', () => {
    expect(texteExiste(FINALITE_SERVICE, 1)).toBe(true);
  });
  it('une version inconnue n’existe pas', () => {
    expect(texteExiste(FINALITE_SERVICE, 999)).toBe(false);
  });
  it('F2 (email marketing) v1 existe', () => {
    expect(texteExiste('email_marketing', 1)).toBe(true);
  });
  it('F1 et F2 sont affichées dans le tunnel ; F3 reste masquée', () => {
    const actives = finalitesActivesTunnel();
    expect(actives.map((t) => t.finalite)).toEqual(['recontact_interne', 'email_marketing']);
  });
  it('F2 porte un titre de section (mise en page dédiée) et son libellé vient du catalogue', () => {
    const f2 = finalitesActivesTunnel().find((t) => t.finalite === 'email_marketing');
    expect(f2?.titre).toBe('Votre accord pour l’envoi de mails');
    expect(f2?.libelleCase).toContain('sansvisavis.com');
  });
  it('aucun texte du catalogue ne mentionne « juriste » ni « provisoire » (textes définitifs)', () => {
    const tous = finalitesActivesTunnel();
    for (const t of tous) {
      expect(`${t.libelleCase} ${t.contenu} ${t.titre ?? ''}`.toLowerCase()).not.toContain('juriste');
      expect(`${t.libelleCase} ${t.contenu} ${t.titre ?? ''}`.toLowerCase()).not.toContain('provisoire');
    }
  });
});

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat E12, décision 3) — L'ENREGISTREMENT D'UN PROJET N'ACCEPTE QUE CE QUE LE FORMULAIRE PEUT ENVOYER.
 * C'est le point unique de la chaîne du certificat : l'émission relit le projet et REJOUE le verdict avec son étage et sa hauteur sous plafond.
 */
describe('🔴 validerCorpsIngestion — exactement les bornes du formulaire (E12)', () => {
  const avec = (projet: Record<string, unknown>) => validerCorpsIngestion(corpsValide({ projet: { ...corpsValide().projet, ...projet } }));
  const erreurs = (projet: Record<string, unknown>): string[] => { const r = avec(projet); return r.ok ? [] : r.erreurs; };

  it.each([60, 2.45, 2.39, 4.51, 4.6, 5, 100, 2.4000001, 2.5000000000000004, 1e9])(
    'ACCÈS BLOQUÉ : une hauteur sous plafond de %s m (que les boutons ne peuvent pas produire) est refusée', (h) => {
      expect(erreurs({ hauteurSousPlafondM: h })).toEqual(['hauteurSousPlafondM invalide']);
    });

  it.each([-1, -30, 2.5, 0.5])('ACCÈS BLOQUÉ : un étage de %s (négatif ou non entier) est refusé', (e) => {
    expect(erreurs({ etage: e })).toEqual(['etage invalide']);
  });

  it.each([
    ['typeBien', 'Château avec vue imprenable — https://exemple.org', 'typeBien invalide'],
    ['typeBien', 'appartement', 'typeBien invalide'],
    ['epoque', 'Bâti par un ami', 'epoque invalide'],
    ['epoque', 'Après 2000', 'epoque invalide'],
  ])('ACCÈS BLOQUÉ : « %s : %s » (imprimé sur le certificat, absent des boutons) est refusé', (cle, valeur, attendu) => {
    expect(erreurs({ payload: { [cle]: valeur } })).toEqual([attendu]);
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : les 22 hauteurs des boutons (rejouées comme l’écran, depuis 2,5) et les étages 0 à 60 passent', () => {
    const ajuster = (h: number, delta: number) => Math.min(4.5, Math.max(2.4, Math.round((h + delta) * 10) / 10)); // `ajusterHauteur` de app/page.tsx
    const vues = new Set<number>([2.5]);
    for (let h = 2.5, i = 0; i < 30; i++) { h = ajuster(h, 0.1); vues.add(h); }
    for (let h = 2.5, i = 0; i < 30; i++) { h = ajuster(h, -0.1); vues.add(h); }
    expect([...vues].sort((a, b) => a - b)).toHaveLength(22);
    for (const h of vues) expect(erreurs({ hauteurSousPlafondM: h }), String(h)).toEqual([]);
    for (let e = 0; e <= 60; e++) expect(erreurs({ etage: e }), String(e)).toEqual([]);
  });

  it('INCHANGÉ : chaque type de bien et chaque époque des boutons passe ; absents ou vides aussi', async () => {
    const { TYPES_BIEN, EPOQUES } = await import('../tunnel/repriseCaracteristiques');
    for (const t of TYPES_BIEN) expect(erreurs({ payload: { typeBien: t } }), t).toEqual([]);
    for (const e of EPOQUES) expect(erreurs({ payload: { epoque: e } }), e).toEqual([]);
    expect(erreurs({ payload: {} })).toEqual([]);
    expect(erreurs({ payload: { typeBien: '', epoque: '' } })).toEqual([]);
    expect(erreurs({ payload: { typeBien: null, epoque: null } })).toEqual([]);
  });

  it('INCHANGÉ : hauteur et étage absents ou nuls restent admis (rejoués à 2,50 m et au rez-de-chaussée) ; une hauteur ≤ 0 est ignorée comme avant', () => {
    expect(erreurs({ hauteurSousPlafondM: null, etage: null })).toEqual([]);
    const sans = validerCorpsIngestion(corpsValide({ projet: { versionTunnel: 1, payload: {} } }));
    expect(sans.ok).toBe(true);
    expect(erreurs({ hauteurSousPlafondM: 0 })).toEqual([]);
    expect(erreurs({ hauteurSousPlafondM: -1 })).toEqual([]);
  });

  it('INCHANGÉ : le projet accepté est enregistré tel qu’envoyé (étage, hauteur, hauteur de vision recalculée par la formule)', () => {
    const r = avec({ etage: 3, hauteurSousPlafondM: 3, payload: { typeBien: 'Duplex', epoque: 'De 1914 à 1947', surface: '82', nbPieces: 4 } });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.corps.projet.etage).toBe(3);
      expect(r.corps.projet.hauteurSousPlafondM).toBe(3);
      expect(r.corps.projet.hauteurVisionM).toBe(3 * (3 + 0.3) + 1.65);
      expect(r.corps.projet.payload).toEqual({ typeBien: 'Duplex', epoque: 'De 1914 à 1947', surface: '82', nbPieces: 4 });
    }
  });
});

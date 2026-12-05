import { describe, expect, it } from 'vitest';
import { htmlDemande, mailAccuse, texteDemande, type DonneesMailDemande } from './mails';
import { salutation } from './style';
import { pageFormulaire } from './rendu';

/** 🔴🔴 Arno (05/12/2026) — la phrase exacte du mail et la salutation (premier envoi, rappels, copie, accusé). */
const PHRASE = 'Vous pouvez les renseigner en quelques instants sur notre page sécurisée, en cliquant sur le bouton ci-dessous.';
const D: DonneesMailDemande = { prenom: 'Camille', nom: 'TESTEUR', adresse: '12 rue des Essais', cles: ['telephone'], lien: 'https://x/complement/J', lienArret: 'https://x/complement/J/arret', messagePerso: null, relance: 0 };

describe('la phrase du mail', () => {
  it('exactement la phrase d’Arno, dans le premier envoi, les rappels et la copie (texte et HTML) ; plus l’ancienne', () => {
    for (const d of [D, { ...D, relance: 2 }, { ...D, lien: null, lienArret: null, copieControle: true }]) {
      expect(texteDemande(d)).toContain(PHRASE);
      expect(htmlDemande(d, '')).toContain(PHRASE);
      expect(texteDemande(d)).not.toMatch(/quelques minutes|rubrique laissée vide/);
      expect(htmlDemande(d, '')).not.toMatch(/quelques minutes|rubrique laissée vide/);
    }
  });
  it('la page du propriétaire garde sa phrase sur les rubriques laissées vides', () => {
    expect(pageFormulaire({ adresse: 'x', prenom: null, nom: 'N', champs: ['telephone'], action: '/a', actionArret: '/b', csrf: 'c' })).toContain('une rubrique laissée vide n’est pas un problème');
  });
});

describe('la salutation', () => {
  it('prénom et nom → « Bonjour Prénom Nom, » ; civilité sans prénom → « Bonjour Monsieur / Madame Nom, » ; sinon « Bonjour, »', () => {
    expect(salutation({ prenom: 'Camille', nom: 'TESTEUR' })).toBe('Bonjour Camille TESTEUR,');
    expect(salutation({ prenom: null, nom: 'DUPONT', civilite: 'M.' })).toBe('Bonjour Monsieur DUPONT,');
    expect(salutation({ prenom: '', nom: 'DUPONT', civilite: 'Mme' })).toBe('Bonjour Madame DUPONT,');
    expect(salutation({ prenom: null, nom: '_TEST ESSAI' })).toBe('Bonjour,');
    expect(salutation({ prenom: null, nom: 'DUPONT', civilite: 'Société' })).toBe('Bonjour,');
    expect(salutation({ prenom: 'Camille', nom: '' })).toBe('Bonjour,');
  });
  it('dans le premier envoi, le rappel, la copie et l’accusé', () => {
    expect(texteDemande({ ...D, prenom: null, nom: '_TEST ESSAI' }).split('\n')[0]).toBe('Bonjour,');
    expect(texteDemande({ ...D, prenom: null, nom: 'DUPONT', civilite: 'Mme', relance: 1 }).split('\n')[0]).toBe('Bonjour Madame DUPONT,');
    expect(texteDemande({ ...D, copieControle: true, lien: null, lienArret: null })).toContain('Bonjour Camille TESTEUR,');
    expect(mailAccuse({ prenom: null, nom: 'DUPONT', civilite: 'M', adresse: null }, '').texte.split('\n')[0]).toBe('Bonjour Monsieur DUPONT,');
  });
});

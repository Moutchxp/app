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

describe('🔴 la salutation (Arno, 05/12/2026) : la civilité et le nom de la fiche ; plus jamais « Bonjour, » seul', () => {
  it('Monsieur → « Bonjour Monsieur Bercier, » ; Madame → « Bonjour Madame Bercier, » (le prénom n’y figure plus)', () => {
    for (const c of ['M.', 'M', 'Mr', 'Monsieur']) expect(salutation({ prenom: 'Paul', nom: 'Bercier', civilite: c })).toBe('Bonjour Monsieur Bercier,');
    for (const c of ['Mme', 'Madame', 'Mlle', 'Ms']) expect(salutation({ prenom: null, nom: 'Bercier', civilite: c })).toBe('Bonjour Madame Bercier,');
    // le nom tel qu'il est enregistré (casse comprise)
    expect(salutation({ nom: 'BERCIER', civilite: 'M.' })).toBe('Bonjour Monsieur BERCIER,');
  });
  it('société ou personne morale → « Bonjour Madame, Monsieur, » (par la civilité, ou la forme juridique en tête du nom)', () => {
    for (const c of ['Sté', 'STE', 'SCI', 'Société', 'SARL']) expect(salutation({ nom: 'LES TILLEULS', civilite: c })).toBe('Bonjour Madame, Monsieur,');
    expect(salutation({ nom: 'SCI LES TILLEULS', civilite: null })).toBe('Bonjour Madame, Monsieur,');
    expect(salutation({ nom: 'SARL Durand', civilite: 'M.' })).toBe('Bonjour Madame, Monsieur,');
  });
  it('un couple → « Bonjour Madame, Monsieur Bercier, » ; civilité inconnue (demande d’avant la règle) : jamais « Bonjour, » seul', () => {
    for (const c of ['Mme et M.', 'M. et Mme', 'Mme ou M.']) expect(salutation({ nom: 'Bercier', civilite: c })).toBe('Bonjour Madame, Monsieur Bercier,');
    expect(salutation({ prenom: 'Camille', nom: 'TESTEUR' })).toBe('Bonjour Madame, Monsieur TESTEUR,');
    expect(salutation({ nom: 'Saint-Martin', civilite: 'Mme' })).toBe('Bonjour Madame Saint-Martin,');
    for (const x of [{ nom: 'X', civilite: 'M.' }, { nom: 'X', civilite: 'Mme' }, { nom: 'X', civilite: 'Sté' }, { nom: 'X' }, { nom: '' }]) {
      expect(salutation(x)).not.toBe('Bonjour,');
    }
  });
  it('dans le premier envoi, le rappel, la copie, l’accusé et la page sécurisée', () => {
    expect(texteDemande({ ...D, prenom: 'Paul', nom: 'Bercier', civilite: 'M.' }).split('\n')[0]).toBe('Bonjour Monsieur Bercier,');
    expect(texteDemande({ ...D, prenom: null, nom: 'DUPONT', civilite: 'Mme', relance: 1 }).split('\n')[0]).toBe('Bonjour Madame DUPONT,');
    expect(texteDemande({ ...D, civilite: 'SCI', copieControle: true, lien: null, lienArret: null })).toContain('Bonjour Madame, Monsieur,');
    expect(mailAccuse({ prenom: null, nom: 'DUPONT', civilite: 'M', adresse: null }, '').texte.split('\n')[0]).toBe('Bonjour Monsieur DUPONT,');
    expect(pageFormulaire({ adresse: 'x', prenom: 'Paul', nom: 'Bercier', civilite: 'M.', champs: ['telephone'], action: '/a', actionArret: '/b', csrf: 'c' } as Parameters<typeof pageFormulaire>[0]))
      .toContain('<p>Bonjour Monsieur Bercier,</p>');
  });
});

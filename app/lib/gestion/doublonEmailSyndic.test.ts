import { describe, expect, it } from 'vitest';
import { cleEmailDoublon, doublonsEmail, motifDoublonAccepte, motifRefusDoublon, titreDoublonEmail, type ContactPourDoublon } from './doublonEmailSyndic';

/** 🔴🔴 (Arno, 29/11/2026, 12h04, point 1) une adresse e-mail en double dans l'annuaire d'un syndic — la règle, PURE. 🔒 Aucune donnée réelle. */
const CLAIRE: ContactPourDoublon = { id: 81, civilite: 'Mme', prenom: 'Claire', nom: '_test', titre: 'Gestionnaire', coproprietes: ['12 rue _TEST'],
  coordonnees: [{ sorte: 'telephone', valeur: '0699991001' }, { sorte: 'email', valeur: 'claire@fictif.test' }] };
const PAUL: ContactPourDoublon = { id: 82, civilite: null, prenom: 'Paul', nom: '_test', titre: null, coproprietes: [], coordonnees: [{ sorte: 'email', valeur: 'paul@fictif.test' }] };
const saisi = (...emails: string[]) => ({ coordonnees: emails.map((valeur) => ({ sorte: 'email', valeur })) });

describe('doublon d’e-mail dans l’annuaire d’un syndic', () => {
  it('même casse, casse différente, espaces autour : le même e-mail', () => {
    expect(doublonsEmail(saisi('claire@fictif.test'), [CLAIRE, PAUL]).map((d) => d.existant.id)).toEqual([81]);
    expect(doublonsEmail(saisi('  CLAIRE@Fictif.Test '), [CLAIRE, PAUL])).toEqual([{ email: 'CLAIRE@Fictif.Test', existant: CLAIRE }]);
    expect(cleEmailDoublon('  A@B.FR ')).toBe('a@b.fr');
  });
  it('CHAQUE e-mail saisi est vérifié (plusieurs possibles) ; un e-mail répété ne compte qu’une fois ; un téléphone ne compte pas', () => {
    expect(doublonsEmail(saisi('autre@fictif.test', 'paul@fictif.test', 'CLAIRE@fictif.test', 'claire@fictif.test'), [CLAIRE, PAUL]).map((d) => [d.email, d.existant.id]))
      .toEqual([['paul@fictif.test', 82], ['CLAIRE@fictif.test', 81]]);
    expect(doublonsEmail({ coordonnees: [{ sorte: 'telephone', valeur: '0699991001' }] }, [CLAIRE])).toEqual([]);
  });
  it('un contact d’un AUTRE syndic n’est pas dans la liste passée : pas de doublon (le périmètre est l’annuaire de CE syndic)', () => {
    expect(doublonsEmail(saisi('claire@fictif.test'), [PAUL])).toEqual([]);
  });
  it('MODIFICATION : un e-mail que le contact portait déjà n’est pas redemandé ; un e-mail confirmé (« Créer quand même ») non plus', () => {
    expect(doublonsEmail(saisi('claire@fictif.test'), [CLAIRE], ['Claire@fictif.test'])).toEqual([]);
    expect(doublonsEmail(saisi('claire@fictif.test', 'paul@fictif.test'), [CLAIRE, PAUL], [], [' CLAIRE@fictif.test'])).toEqual([{ email: 'paul@fictif.test', existant: PAUL }]);
  });
  it('les textes : le titre de la fenêtre, le refus du serveur, la mention du journal', () => {
    expect(titreDoublonEmail('Syndic _TEST')).toBe('Cette adresse e-mail est déjà utilisée par un contact de Syndic _TEST');
    const d = doublonsEmail(saisi('claire@fictif.test'), [CLAIRE]);
    expect(motifRefusDoublon(d, 'Syndic _TEST')).toBe('Cette adresse e-mail est déjà utilisée par un contact de Syndic _TEST : claire@fictif.test. Rien n’a été enregistré : confirmez « Créer quand même », ou utilisez le contact existant.');
    expect(motifDoublonAccepte(d)).toBe('doublon d’e-mail accepté : claire@fictif.test (déjà porté par Mme Claire _TEST)');
  });
});

import { describe, expect, it } from 'vitest';
import { lignesContactModifie, type ContactSaisi } from './syndics';

/** 🔴 (Arno, 29/11/2026, 18h41, point 3) ce qui change dans un contact déjà créé : la même liste à l'écran (« Ce qui change ») et au journal. */
const LEA: ContactSaisi = { id: 4, titre: 'Gestionnaire', prenom: 'Léa', nom: 'Durand', civilite: null, tousImmeubles: false, immeubles: [],
  coordonnees: [{ id: 5, sorte: 'telephone', libelle: 'Portable', valeur: '0613861877' }, { id: 6, sorte: 'email', libelle: '', valeur: 'lea@test.invalid' }] };
describe('lignesContactModifie', () => {
  it('rien de changé : aucune ligne', () => { expect(lignesContactModifie(LEA, { ...LEA })).toEqual([]); });
  it('titre, civilité, prénom, nom ; un téléphone modifié, un e-mail retiré, un e-mail ajouté, un libellé changé', () => {
    expect(lignesContactModifie(LEA, { ...LEA, titre: 'Comptable', civilite: 'Mme', prenom: 'Léana', nom: 'Martin', coordonnees: [
      { id: 5, sorte: 'telephone', libelle: 'Ligne directe', valeur: '0613861878' }, { id: null, sorte: 'email', libelle: 'Email direct', valeur: 'leana@test.invalid' }] }))
      .toEqual(['Titre de Léa DURAND : « Gestionnaire » → « Comptable »', 'Civilité de Léa DURAND : (vide) → « Mme »', 'Prénom de Léa DURAND : « Léa » → « Léana »',
        'Nom de Léa DURAND : « Durand » → « Martin »', 'Téléphone de Léa DURAND : 06 13 86 18 77 (Portable) → 06 13 86 18 78 (Ligne directe)',
        'E-mail de Léa DURAND ajouté : leana@test.invalid (Email direct)', 'E-mail de Léa DURAND retiré : lea@test.invalid']);
  });
  it('une coordonnée vidée compte comme retirée', () => {
    expect(lignesContactModifie(LEA, { ...LEA, coordonnees: [{ ...LEA.coordonnees[0], valeur: ' ' }, LEA.coordonnees[1]] }))
      .toEqual(['Téléphone de Léa DURAND retiré : 06 13 86 18 77 (Portable)']);
  });
});

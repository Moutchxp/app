import { describe, expect, it } from 'vitest';
import { changement, changements, lignesModification, modificationConfirmee, motifModificationNonConfirmee, titreModification } from './confirmerModification';
import { modificationsDejaSaisiesCopro, modificationsDejaSaisiesSyndic } from './modificationsSyndic';
import type { SyndicSaisi } from './syndics';

/** 🔴🔴 (Arno, 29/11/2026, 15h31, point 2) « une fenêtre de validation dès que l'on modifie une information déjà saisie » — la règle commune. */
describe('modifier une information déjà saisie', () => {
  it('aucune fenêtre pour une PREMIÈRE saisie ni sans changement ; une valeur remplacée ou vidée : à confirmer', () => {
    expect(changement('la date d’arrêté des comptes', null, '30/06')).toBeNull();
    expect(changement('la date d’arrêté des comptes', '  ', '30/06')).toBeNull();
    expect(changement('la date d’arrêté des comptes', '30/06', ' 30/06 ')).toBeNull();
    expect(changement('la date d’arrêté des comptes', '30/06', '31/12')).toEqual({ champ: 'la date d’arrêté des comptes', ancienne: '30/06', nouvelle: '31/12' });
    expect(changement('la note', 'Le matin', '')).toEqual({ champ: 'la note', ancienne: 'Le matin', nouvelle: '(vide)' });
  });
  it('la fenêtre : « Modifier <champ> ? », « Ancienne valeur : … → Nouvelle valeur : … » ; plusieurs champs : chacun nommé', () => {
    const un = changements([['la date d’arrêté des comptes', '30/06', '31/12']]);
    expect(titreModification(un)).toBe('Modifier la date d’arrêté des comptes ?');
    expect(lignesModification(un)).toEqual(['Ancienne valeur : 30/06 → Nouvelle valeur : 31/12']);
    const deux = changements([['le nom du cabinet', 'A', 'B'], ['la ville du cabinet', 'Puteaux', 'Paris'], ['la note du cabinet', '', 'x']]);
    expect(titreModification(deux)).toBe('Modifier ces informations déjà saisies ?');
    expect(lignesModification(deux)).toEqual(['Le nom du cabinet — Ancienne valeur : A → Nouvelle valeur : B', 'La ville du cabinet — Ancienne valeur : Puteaux → Nouvelle valeur : Paris']);
    expect(motifModificationNonConfirmee(un)).toBe('Confirmez d’abord la modification (la date d’arrêté des comptes) : rien n’a été enregistré.');
    expect([modificationConfirmee({ confirmeModification: true }), modificationConfirmee({ confirmeModification: 'true' }), modificationConfirmee(null)]).toEqual([true, false, false]);
  });
});

const SYNDIC = (o: Partial<SyndicSaisi> = {}): SyndicSaisi => ({ nom: '_TEST SYNDIC', adresse: '1 rue _TEST', codePostal: '92800', ville: 'Puteaux', telephone: '0140000000', telephone2: '',
  email: '', note: '', immeubles: [],
  coordonneesCabinet: [{ id: 1, sorte: 'telephone', libelle: 'Standard', valeur: '0140000000' }, { id: 2, sorte: 'email', libelle: 'Contact', valeur: 'cab@test.invalid' }],
  contacts: [{ id: 9, titre: 'Comptable', prenom: 'Léa', nom: 'Durand', civilite: 'Mme', tousImmeubles: false, immeubles: [],
    coordonnees: [{ id: 5, sorte: 'telephone', libelle: '', valeur: '0699990001' }] }], ...o });

describe('la fenêtre du syndic : les champs déjà saisis qui déclenchent la fenêtre', () => {
  it('cabinet (nom, adresse, code postal, ville, note, téléphones et e-mails enregistrés) et contacts enregistrés (titre, civilité, prénom, nom, coordonnées)', () => {
    const avant = SYNDIC({ note: 'Joignable le matin' });
    const apres = SYNDIC({ nom: '_TEST SYNDIC BIS', ville: 'Paris', note: '',
      coordonneesCabinet: [{ id: 1, sorte: 'telephone', libelle: 'Standard', valeur: '0140000099' }],
      contacts: [{ ...avant.contacts[0], prenom: 'Léana', coordonnees: [{ id: 5, sorte: 'telephone', libelle: '', valeur: '0699990002' }] }] });
    expect(modificationsDejaSaisiesSyndic(avant, apres).map((c) => [c.champ, c.ancienne, c.nouvelle])).toEqual([
      ['le nom du cabinet', '_TEST SYNDIC', '_TEST SYNDIC BIS'], ['la ville du cabinet', 'Puteaux', 'Paris'], ['la note du cabinet', 'Joignable le matin', '(vide)'],
      ['le téléphone « Standard » du cabinet', '01 40 00 00 00', '01 40 00 00 99'], ['l’e-mail « Contact » du cabinet', 'cab@test.invalid', '(vide)'],
      ['le prénom de Mme Léa DURAND', 'Léa', 'Léana'], ['le téléphone de Mme Léa DURAND', '06 99 99 00 01', '06 99 99 00 02']]);
  });
  it('aucune fenêtre : une première saisie (note vide jusque-là), une coordonnée NOUVELLE, un contact NOUVEAU, un contact parti, rien de changé', () => {
    const avant = SYNDIC();
    expect(modificationsDejaSaisiesSyndic(avant, SYNDIC())).toEqual([]);
    expect(modificationsDejaSaisiesSyndic(avant, SYNDIC({ note: 'Nouvelle note',
      coordonneesCabinet: [...(avant.coordonneesCabinet ?? []), { id: null, sorte: 'email', libelle: '', valeur: 'autre@test.invalid' }],
      contacts: [{ ...avant.contacts[0], parti: true, prenom: 'X' }, { id: null, titre: '', prenom: 'Zoé', nom: 'Neuve', tousImmeubles: false, immeubles: [], coordonnees: [] }] }))).toEqual([]);
  });
});

describe('la fiche copropriété : les champs déjà saisis qui déclenchent la fenêtre', () => {
  const LUE = { nom: 'Résidence _TEST', horsCopropriete: true, contacts: [{ id: 3, categorie: 'gardien' as const, libelle: null, civilite: 'M.' as const, prenom: 'Paul', nom: 'Loge', note: 'Le matin',
    coordonnees: [{ id: 4, sorte: 'telephone' as const, libelle: null, valeur: '0611223344' }] }] };
  it('nom de la copropriété, « hors copropriété » décoché, et l’habitant enregistré (statut, nom, note, coordonnées)', () => {
    expect(modificationsDejaSaisiesCopro(LUE, { nom: 'Résidence _TEST 2', horsCopropriete: false, contacts: [{ id: 3, categorie: 'conseil_syndical', libelle: '', civilite: 'M.',
      prenom: 'Paul', nom: 'Loge', note: '', coordonnees: [] }] }).map((c) => [c.champ, c.ancienne, c.nouvelle])).toEqual([
      ['le nom de la copropriété', 'Résidence _TEST', 'Résidence _TEST 2'], ['« hors copropriété »', 'oui', 'non'],
      ['le statut de M. Paul LOGE', 'Gardien', 'Conseil syndical'], ['la note de M. Paul LOGE', 'Le matin', '(vide)'], ['le téléphone de M. Paul LOGE', '06 11 22 33 44', '(vide)']]);
  });
  it('un nom donné pour la première fois, un habitant NOUVEAU, des contacts non lus : aucune fenêtre', () => {
    expect(modificationsDejaSaisiesCopro({ ...LUE, nom: null }, { nom: 'Résidence', horsCopropriete: true, contacts: [{ id: null, categorie: 'gardien', libelle: '', civilite: null,
      prenom: 'Zoé', nom: 'Neuve', note: '', coordonnees: [] }] })).toEqual([]);
    expect(modificationsDejaSaisiesCopro(LUE, { nom: 'Résidence _TEST', horsCopropriete: null, contacts: null })).toEqual([]);
  });
});

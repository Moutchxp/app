import { describe, expect, it } from 'vitest';
import { syndicDuBienAffiche } from './syndicLocation';

/**
 * 🔴🔴 LE SYNDIC D'UN BIEN, UNE SEULE RÈGLE (Arno, 14/12/2026 : « aligne la ligne « Copropriété › Syndic » du résumé de la fiche sur le syndic de la
 * copropriété (même source que le bouton Syndic et que « Modifier »). Aucune donnée modifiée. ») — celui du bien ; à défaut, celui de sa copropriété.
 */
describe('🔴🔴 le syndic affiché d’un bien', () => {
  it('le bien porte un syndic : le sien (même si la copropriété en a un) ; sinon celui de la copropriété, marqué ; sinon rien', () => {
    expect(syndicDuBienAffiche({ id: 31, nom: 'CABINET ESSAI' }, { id: 2, nom: 'TEST ARNAUD' })).toEqual({ id: 31, nom: 'CABINET ESSAI' });
    expect(syndicDuBienAffiche(null, { id: 2, nom: 'TEST ARNAUD' })).toEqual({ id: 2, nom: 'TEST ARNAUD', deLaCopropriete: true });
    expect(syndicDuBienAffiche(null, null)).toBeNull();
  });
  it('les autres champs suivent (la ville du syndic pour « Modifier »)', () => {
    expect(syndicDuBienAffiche(null, { id: 2, nom: 'TEST ARNAUD', ville: 'Asnieres Sur Seine' }))
      .toEqual({ id: 2, nom: 'TEST ARNAUD', ville: 'Asnieres Sur Seine', deLaCopropriete: true });
  });
});

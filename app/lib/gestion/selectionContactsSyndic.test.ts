import { describe, expect, it } from 'vitest';
import { differenceSelection, phraseSelection, selectionChangee, ordreApresCreation, trierContacts } from './selectionContactsSyndic';

/** 🔴 (Arno, 29/11/2026, 16h49, point 2) la sélection des contacts affectés à la copropriété. */
describe('la sélection des contacts du syndic', () => {
  it('ajoutés = cochés non affectés ; retirés = affectés décochés ; rien de changé : rien', () => {
    expect(differenceSelection([5, 7], [7, 9])).toEqual({ ajouts: [9], retraits: [5] });
    expect(selectionChangee(differenceSelection([5], [5]))).toBe(false);
  });
  it('la phrase nomme la copropriété et TOUTES ses adresses, sans doublon', () => {
    expect(phraseSelection('Résidence _TEST', ['1 rue A', '3 rue B', '1 RUE A'])).toBe('Cette modification change les contacts du syndic affectés à la copropriété Résidence _TEST et à toutes ses adresses : 1 rue A ; 3 rue B.');
    expect(phraseSelection('', [])).toBe('Cette modification change les contacts du syndic affectés à cette copropriété et à toutes ses adresses.');
  });
});

describe('🔴 (Arno, 29/11/2026, 18h41, point 1) l’ordre des contacts', () => {
  const C = (id: number, nom: string, prenom: string) => ({ id, nom, prenom });
  const L = [C(1, 'Pinchon', 'Thomas'), C(2, 'bercier', 'Mira'), C(3, 'Fabre', 'Olivier'), C(4, 'Écuyer', 'Léa'), C(5, 'Bercier', 'Anne'), C(6, 'Durand', 'Zoé')];
  it('d’abord les rattachés, puis les autres ; chacun par NOM puis prénom, sans accents ni majuscules', () => {
    expect(trierContacts(L, [1, 3, 6]).map((c) => c.id)).toEqual([6, 3, 1, 5, 2, 4]);
    expect(trierContacts(L).map((c) => c.id)).toEqual([5, 2, 6, 4, 3, 1]);
  });
  it('après une création : l’ordre d’avant gardé, le nouveau à la fin du groupe des rattachés', () => {
    const avant = trierContacts(L.slice(0, 3), [1]);
    expect(ordreApresCreation(avant, [...L.slice(0, 3), C(9, 'Aaron', 'Zed')], [1]).map((c) => c.id)).toEqual([1, 9, 2, 3]);
  });
});

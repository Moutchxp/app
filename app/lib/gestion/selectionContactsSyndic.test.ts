import { describe, expect, it } from 'vitest';
import { differenceSelection, phraseSelection, selectionChangee } from './selectionContactsSyndic';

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

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FenetreCarte } from './CartesPersonnes';

/**
 * 🔴 (04/12/2026) « Justificatif reçu » : le montant de l'avis ne gardait qu'UN caractère — la fenêtre redonnait le focus à son premier bouton à chaque
 * rendu, parce que l'appelant lui passe une nouvelle fonction `onFermer` à chaque fois. Le focus n'est donné qu'à l'OUVERTURE ; Échap ferme toujours.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let hote: HTMLDivElement;
let root: Root;
let fermetures = 0;
beforeEach(() => { hote = document.createElement('div'); document.body.appendChild(hote); root = createRoot(hote); fermetures = 0; });
afterEach(() => { act(() => { root.unmount(); }); hote.remove(); });

function Banc() {
  const [v, setV] = useState('');
  // une NOUVELLE fonction à chaque rendu, comme « Justificatif reçu »
  return createElement(FenetreCarte, { titre: 'Essai', onFermer: () => { fermetures += 1; },
    boutons: [{ mot: 'Annuler', onClic: () => {} }, { mot: 'Enregistrer', principal: true, onClic: () => {} }],
    contenu: createElement('input', { 'data-essai': '', value: v, onChange: (e: { target: { value: string } }) => setV(e.target.value) }) });
}

describe('la fenêtre ne reprend pas le focus pendant la saisie', () => {
  it('à l’ouverture : le premier bouton ; ensuite, plusieurs caractères tapés dans un champ du contenu y restent ; Échap ferme', async () => {
    await act(async () => { root.render(createElement(Banc)); });
    expect(document.activeElement?.textContent).toBe('Annuler');
    const champ = document.querySelector('[data-essai]') as HTMLInputElement;
    for (const v of ['1', '11', '112', '1120']) {
      await act(async () => {
        champ.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(champ, v);
        champ.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(document.activeElement).toBe(champ);
    }
    expect(champ.value).toBe('1120');
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(fermetures).toBe(1);
  });
});

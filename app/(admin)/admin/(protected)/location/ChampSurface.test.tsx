// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ChampNombre } from './ChampNombre';

/** 🔴🔴 Arno (05/12/2026) — une SURFACE collée : « 45,5 » comme « 45.5 » ; une saisie ambiguë REFUSÉE (bulle claire), jamais interprétée en silence. */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => { root.unmount(); }); container.remove(); });
const coller = (el: HTMLInputElement, texte: string) => {
  const e = new Event('paste', { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
  e.clipboardData = { getData: () => texte };
  act(() => { el.dispatchEvent(e); });
};

describe('🔴🔴 ChampNombre, mode « surface »', () => {
  it('« 45.5 », « 45,5 » et « 45,5 m² » collés : 45,5 ; « 1.234,5 » et « 1,234.5 » : refusés, avec le message d’Arno', () => {
    act(() => { root.render(createElement(ChampNombre, { surface: true, defaultValue: '' })); });
    const el = container.querySelector('input')!;
    expect(el.inputMode).toBe('decimal'); // le clavier décimal du téléphone, conservé
    for (const t of ['45.5', '45,5', '45,5 m²']) { el.value = ''; coller(el, t); expect(el.value).toBe('45,5'); }
    for (const t of ['1.234,5', '1,234.5', 'abc']) {
      el.value = ''; coller(el, t);
      expect(el.value).toBe('');
      expect(el.dataset.collageRefuse).toBe('Saisissez une surface comme 45,5 ou 45.5');
    }
  });
  it('sans le mode « surface » (montants, taux) : le collage d’avant, inchangé', () => {
    act(() => { root.render(createElement(ChampNombre, { defaultValue: '' })); });
    const el = container.querySelector('input')!;
    coller(el, '1.234,56');
    expect(el.value).toBe('1234,56');
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CartoucheMode, CartoucheModeSuivi, CSS_CARTOUCHE_MODE } from './CartoucheMode';
import { annoncerModulesModifies } from './InterrupteurModule';

/**
 * ══ 🔴🔴 (Arno, 04/12/2026) LE CARTOUCHE DU MODE D'AUTOMATISATION — Manuel / Semi-auto (deux variantes) / Automatique ; « Manuel — suivi inactif » ; relu à
 * chaque bascule (la tuile Location, l'écran du suivi). Vrai composant, route simulée : rien n'est écrit. ══
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root;
let etat: { actif: boolean; premier: boolean; relances: boolean };
beforeEach(() => {
  etat = { actif: true, premier: false, relances: false };
  global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data: { disponible: true, peutModifier: false,
    modules: { entretiens: { actif: etat.actif, poseLe: null, posePar: null, journal: [] } }, automatisation: { entretiens: { premier: etat.premier, relances: etat.relances } } } }) }) as unknown as Response) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  annoncerModulesModifies();
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); };
const lu = () => { const c = container.querySelector('[data-mode-auto]') as HTMLElement | null; return c === null ? null : [c.textContent, c.getAttribute('data-mode-teinte')]; };

describe('le cartouche du mode', () => {
  it('les quatre modes et le suivi inactif : texte, couleur, info-bulle', async () => {
    const cas: [boolean, boolean, boolean, string, string][] = [[false, false, true, 'Manuel', 'manuel'], [true, false, true, 'Semi-auto — premier mail auto', 'semi'],
      [false, true, true, 'Semi-auto — relances auto', 'semi'], [true, true, true, 'Automatique', 'automatique'], [true, true, false, 'Manuel — suivi inactif', 'inactif']];
    for (const [premier, relances, suiviActif, texte, teinte] of cas) {
      await act(async () => { root.render(createElement(CartoucheMode, { etat: { premier, relances }, suiviActif })); });
      expect(lu()).toEqual([texte, teinte]);
      expect((container.querySelector('[data-mode-auto]') as HTMLElement).title.length).toBeGreaterThan(40);
    }
  });
  it('relu à chaque bascule, sans rechargement de la page (la tuile Location, l’écran du suivi)', async () => {
    await act(async () => { root.render(createElement(CartoucheModeSuivi, { suivi: 'entretiens', compact: true })); }); await calmer();
    expect(lu()).toEqual(['Manuel', 'manuel']);
    expect(container.querySelector('.cmo--compact')).not.toBeNull();
    etat = { actif: true, premier: false, relances: true };
    await act(async () => { annoncerModulesModifies(); }); await calmer();
    expect(lu()).toEqual(['Semi-auto — relances auto', 'semi']);
    etat = { actif: false, premier: false, relances: true };
    await act(async () => { annoncerModulesModifies(); }); await calmer();
    expect(lu()).toEqual(['Manuel — suivi inactif', 'inactif']);
  });
  it('le texte en encre du thème sur une teinte légère (lisible en Clair et en Sombre)', () => {
    expect(CSS_CARTOUCHE_MODE).toContain('color:var(--color-svv-ink)');
    expect(CSS_CARTOUCHE_MODE).toContain('.cmo--automatique{border-color:var(--color-svv-green-ink);background:color-mix(in srgb, var(--color-svv-green) 16%, var(--color-svv-surface))}');
  });
});

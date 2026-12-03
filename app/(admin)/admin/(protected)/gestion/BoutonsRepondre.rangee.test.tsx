// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { BoutonsRepondre, CSS_RANGEE_REPONDRE } from './BoutonsRepondre';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) « RÉPONDRE / RÉPONDRE À TOUS / TRANSFÉRER » : sur UNE ligne, chacun un tiers de la largeur, même hauteur, même style, même
 * écart ; l'un sous l'autre sur un téléphone ; la règle écrite UNE fois, dans le composant commun (Location et Gestion). Aucun bouton retiré. ══
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
describe('la rangée des trois gestes', () => {
  it('trois colonnes égales sur toute la largeur, une seule sur un écran étroit ; les trois boutons, au même style', async () => {
    expect(CSS_RANGEE_REPONDRE).toContain('.rangee-repondre{display:grid !important;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:12px;width:100%}');
    expect(CSS_RANGEE_REPONDRE).toContain('.rangee-repondre > .gst-btn{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;width:100%;min-width:0;margin:0}');
    expect(CSS_RANGEE_REPONDRE).toContain('@media (max-width:520px){.rangee-repondre{grid-template-columns:minmax(0,1fr)}}');
    const c = document.createElement('div'); document.body.appendChild(c); const root = createRoot(c);
    await act(async () => { root.render(createElement(BoutonsRepondre, { onRepondre: () => undefined })); });
    const g = c.querySelector('[role="group"]')!;
    expect(g.className).toBe('cnv-repondre rangee-repondre');
    expect([...g.querySelectorAll('button')].map((b) => [b.textContent, b.className])).toEqual([
      ['Répondre', 'svv-btn svv-btn-outline gst-btn'], ['Répondre à tous', 'svv-btn svv-btn-outline gst-btn'], ['Transférer', 'svv-btn svv-btn-outline gst-btn']]);
    act(() => { root.unmount(); }); c.remove();
  });
});

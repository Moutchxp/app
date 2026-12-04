// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BoutonModeSuivi, CartoucheMode, CartoucheModeSuivi, CSS_CARTOUCHE_MODE } from './CartoucheMode';
import { BoutonEntretiens, BoutonSuivi } from './Entretiens';
import { annoncerModulesModifies } from './InterrupteurModule';

/**
 * ══ 🔴🔴 (Arno, 04/12/2026) LE CARTOUCHE DU MODE D'AUTOMATISATION — Manuel / Semi-auto (deux variantes) / Automatique ; « Manuel — suivi inactif » ; relu à
 * chaque bascule (la tuile Location, l'écran du suivi). Vrai composant, route simulée : rien n'est écrit. ══
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root;
let etat: { actif: boolean; premier: boolean; relances: boolean };
let posts: { url: string; corps: Record<string, unknown> }[];
beforeEach(() => {
  etat = { actif: true, premier: false, relances: false }; posts = [];
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const corps = JSON.parse(String(init.body)) as Record<string, unknown>; posts.push({ url: String(u), corps });
      if (corps.action === 'interrupteur') etat = { ...etat, premier: corps.actif as boolean };
      if (corps.action === 'relances-interrupteur') etat = { ...etat, relances: corps.actif as boolean };
      return { ok: true, status: 200, json: async () => ({ etat: 'ok' }) } as unknown as Response;
    }
    if (!String(u).includes('/suivis/modules')) return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { pastille: 3, alerte: false, lignes: [] } }) } as unknown as Response;
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { disponible: true, peutModifier: false,
    modules: { entretiens: { actif: etat.actif, poseLe: null, posePar: null, journal: [] }, assurance_locataire: { actif: etat.actif, poseLe: null, posePar: null, journal: [] } }, automatisation: { entretiens: { premier: etat.premier, relances: etat.relances }, assurance_locataire: { premier: etat.premier, relances: etat.relances } } } }) } as unknown as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  annoncerModulesModifies();
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); };
const lu = () => { const c = container.querySelector('[data-mode-auto]') as HTMLElement | null; return c === null ? null : [c.textContent, c.getAttribute('data-mode-teinte')]; };

describe('le cartouche du mode', () => {
  it('🔴🔴 les TROIS modes et le suivi inactif : texte, couleur, info-bulle', async () => {
    const cas: [boolean, boolean, boolean, string, string][] = [[false, false, true, 'Manuel', 'manuel'], [true, false, true, 'Semi-auto — premier mail auto', 'semi'],
      [false, true, true, 'Manuel', 'manuel'], [true, true, true, 'Automatique', 'automatique'], [true, true, false, 'Automatique (en pause : suivi inactif)', 'inactif'], [true, false, false, 'Semi-auto — premier mail auto (en pause : suivi inactif)', 'inactif'],
      [false, false, false, 'Manuel (suivi inactif)', 'inactif']];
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
    etat = { actif: true, premier: true, relances: false };
    await act(async () => { annoncerModulesModifies(); }); await calmer();
    expect(lu()).toEqual(['Semi-auto — premier mail auto', 'semi']);
    etat = { actif: false, premier: false, relances: true };
    await act(async () => { annoncerModulesModifies(); }); await calmer();
    expect(lu()).toEqual(['Manuel (suivi inactif)', 'inactif']);
  });
  it('le texte en encre du thème sur une teinte légère (lisible en Clair et en Sombre)', () => {
    expect(CSS_CARTOUCHE_MODE).toContain('color:var(--color-svv-ink)');
    expect(CSS_CARTOUCHE_MODE).toContain('.cmo--automatique{border-color:var(--color-svv-green-ink);background:color-mix(in srgb, var(--color-svv-green) 16%, var(--color-svv-surface))}');
  });
});

describe('🔴🔴 (Arno, 04/12/2026) le BOUTON DE MODE de l’écran du suivi', () => {
  const bouton = () => container.querySelector('[data-bouton-mode] .bmo-bouton') as HTMLButtonElement;
  it('au format de « Actif / Inactif » ; clic : les TROIS modes (plus « Semi-auto — relances auto »), l’actuel coché', async () => {
    await act(async () => { root.render(createElement(BoutonModeSuivi, { suivi: 'assurance_locataire' })); }); await calmer();
    expect(bouton().textContent).toContain('Manuel');
    expect(CSS_CARTOUCHE_MODE).toContain('.bmo-bouton{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:4px 12px;border-radius:999px;border-width:1px;border-style:solid;font:inherit;font-weight:700;');
    await act(async () => { bouton().click(); });
    expect([...container.querySelectorAll('[data-option-mode]')].map((o) => [o.textContent, o.getAttribute('aria-checked')])).toEqual([
      ['✓Manuel', 'true'], ['Semi-auto — premier mail auto', 'false'], ['Automatique', 'false']]);
    expect(container.querySelector('[data-option-mode="semi_relances"]')).toBeNull();
  });
  it('un mode choisi : la fenêtre l’explique ; « Annuler » ne change rien (aucun envoi au serveur)', async () => {
    await act(async () => { root.render(createElement(BoutonModeSuivi, { suivi: 'assurance_locataire' })); }); await calmer();
    await act(async () => { bouton().click(); });
    await act(async () => { (container.querySelector('[data-option-mode="automatique"]') as HTMLButtonElement).click(); });
    const f = document.querySelector('[data-fenetre-carte]') as HTMLElement;
    expect(f.querySelector('#cpf-titre')?.textContent).toBe('Mode « Automatique »');
    expect(f.textContent).toContain('Tout s’arrête dès que le justificatif est enregistré.');
    await act(async () => { ([...f.querySelectorAll('button')].find((b) => b.textContent === 'Annuler') as HTMLButtonElement).click(); }); await calmer();
    expect(document.querySelector('[data-fenetre-carte]')).toBeNull();
    expect(posts).toEqual([]);
    expect(bouton().textContent).toContain('Manuel');
  });
  it('« Valider » pose les deux interrupteurs par les routes des Paramètres (seulement ceux qui changent) ; le bouton suit aussitôt', async () => {
    await act(async () => { root.render(createElement(BoutonModeSuivi, { suivi: 'assurance_locataire' })); }); await calmer();
    const choisir = async (m: string) => {
      await act(async () => { bouton().click(); });
      await act(async () => { (container.querySelector(`[data-option-mode="${m}"]`) as HTMLButtonElement).click(); });
      await act(async () => { ([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Valider') as HTMLButtonElement).click(); }); await calmer();
    };
    await choisir('automatique');
    expect(posts).toEqual([{ url: '/api/admin/location/suivis', corps: { action: 'interrupteur', sorte: 'rappel', actif: true, suivi: 'assurance_locataire' } },
      { url: '/api/admin/location/suivis', corps: { action: 'relances-interrupteur', suivi: 'assurance_locataire', actif: true } }]);
    expect(bouton().textContent).toContain('Automatique');
    posts = [];
    await choisir('semi_premier');
    expect(posts).toEqual([{ url: '/api/admin/location/suivis', corps: { action: 'relances-interrupteur', suivi: 'assurance_locataire', actif: false } }]);
    expect(bouton().textContent).toContain('Semi-auto — premier mail auto');
    // 🔴🔴 jamais ② sans ① : de « Automatique » à « Manuel », ② est retiré AVANT ①
    await choisir('automatique'); posts = [];
    await choisir('manuel');
    expect(posts.map((p) => p.corps.action)).toEqual(['relances-interrupteur', 'interrupteur']);
    expect(bouton().textContent).toContain('Manuel');
  });
  it('suivi inactif : le bouton le dit, la fenêtre rappelle que rien ne part', async () => {
    etat = { actif: false, premier: false, relances: false };
    await act(async () => { root.render(createElement(BoutonModeSuivi, { suivi: 'assurance_locataire' })); }); await calmer();
    expect(bouton().textContent).toContain('Manuel (suivi inactif)');
    await act(async () => { bouton().click(); });
    await act(async () => { (container.querySelector('[data-option-mode="semi_premier"]') as HTMLButtonElement).click(); });
    expect(document.querySelector('[data-fenetre-carte]')?.textContent).toContain('Ce suivi est « Inactif » : rien ne part');
  });
});

describe('🔴🔴 (Arno, 04/12/2026) la tuile Location : AUCUN cartouche de mode sur les boutons des suivis (l’aspect d’avant)', () => {
  it('Entretiens et un suivi annuel : pas de cartouche', async () => {
    await act(async () => { root.render(createElement('div', null, createElement(BoutonEntretiens), createElement(BoutonSuivi, { suivi: 'assurance_locataire' }))); }); await calmer();
    expect(container.querySelector('[data-bouton-entretiens]')).not.toBeNull();
    expect(container.querySelector('[data-bouton-suivi="assurance_locataire"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-mode-auto], .cmo, [data-bouton-mode]')).toHaveLength(0);
  });
});


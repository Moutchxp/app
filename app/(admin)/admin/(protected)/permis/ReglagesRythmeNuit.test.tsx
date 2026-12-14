// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CONFIG_VEILLE_DEFAUT } from '../../../../lib/sitadel/veilleConfig';

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/permis', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
const { ReglagesVue } = await import('./ReglagesVue');

/**
 * 🔴🔴 (Arno, 15/12/2026) « Réglages (section relève) : début, fin et rythme de nuit (défauts 21:30, 07:00, 30 min) » — Permis › Réglages › Transverse : les trois
 * réglages, à côté de l'intervalle de relève ; les heures dans le champ heure COMMUN (jamais <input type="time">), liste complète ; l'enregistrement envoyé.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;
const IDENTITE = { raisonSociale: '', formeJuridique: '', siegeAdresse: '', representantNom: '', representantQualite: '', emailContact: '', telephone: '' };
let container: HTMLDivElement;
let root: Root;
let patchs: Record<string, unknown>[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  patchs = [];
  const etat = { demandeur: { entreprise: IDENTITE, personne: IDENTITE }, profilDefaut: 'entreprise', veille: CONFIG_VEILLE_DEFAUT,
    bornes: { releve_nuit_minutes: { min: 5, max: 120 }, releve_intervalle_minutes: { min: 15, max: 1440 } }, problemesIdentite: { entreprise: [], personne: [] } };
  global.fetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'PATCH') { patchs.push(JSON.parse(String(init.body)) as Record<string, unknown>); return json({ ok: true, ...etat }); }
    return json(etat);
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });

const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const carte = (libelle: string) => [...container.querySelectorAll('article')].find((a) => a.textContent?.includes(libelle)) ?? null;

describe('🔴🔴 le rythme de nuit dans Permis › Réglages › Transverse', () => {
  it('les trois réglages, leurs valeurs par défaut ; les heures dans le champ heure commun ; l’intervalle avec sa plage lue en base', async () => {
    await act(async () => { root.render(createElement(ReglagesVue)); });
    await calmer();
    await act(async () => { container.querySelector('#onglet-transverse')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await calmer();
    const debut = carte('Rythme de nuit de la boîte : début');
    const fin = carte('Rythme de nuit de la boîte : fin');
    const intervalle = carte('Rythme de nuit de la boîte : intervalle');
    expect([debut, fin, intervalle].every((c) => c !== null)).toBe(true);
    expect((debut!.querySelector('input.chm-saisie') as HTMLInputElement).value).toBe('21:30');
    expect((fin!.querySelector('input.chm-saisie') as HTMLInputElement).value).toBe('07:00');
    expect(container.querySelector('input[type="time"]')).toBeNull();
    expect((intervalle!.querySelector('input[type="number"]') as HTMLInputElement).value).toBe('30');
    expect(intervalle!.textContent).toContain('Plage autorisée : 5 – 120 minutes');
    expect(debut!.textContent).toContain('Format : une heure HH:MM, heure de Paris');
    // l'enregistrement : la valeur du champ heure, telle quelle
    await act(async () => { [...debut!.querySelectorAll('button')].find((b) => b.textContent === 'Enregistrer')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await calmer();
    expect(patchs).toEqual([{ veille: { releve_nuit_debut: '21:30' } }]);
  });
});

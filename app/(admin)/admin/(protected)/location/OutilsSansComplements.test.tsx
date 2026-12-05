// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/location/outils' }));
const { BRIQUES_SUIVI, EcranOutils } = await import('./EcransLocation');

/**
 * 🔴🔴 Arno (05/12/2026) — la tuile « Compléments propriétaires » est RETIRÉE des Outils de suivi ; la page revient EXACTEMENT à sa présentation d'avant
 * (« Suivi du mois », « Suivi annuel », « Annuaire des apporteurs », puis « Autres outils ») ; le suivi reste à son adresse, ouvert par le raccourci de l'accueil.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data: { disponible: true, annuaire: true, apporteurs: [], regles: [], retrocessions: [], negociateurs: [], collegues: [] } }) }) as unknown as Response) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });

describe('Outils de suivi, sans la tuile « Compléments propriétaires »', () => {
  it('les briques d’avant, dans leur ordre ; puis « Autres outils » ; aucun lien vers le suivi des compléments', async () => {
    expect(BRIQUES_SUIVI.map((b) => b.cle)).toEqual(['mois', 'annee']);
    await act(async () => { root.render(createElement(EcranOutils, { administrateur: true })); });
    await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); });
    expect([...container.querySelectorAll('[data-brique]')].map((b) => b.getAttribute('data-brique'))).toEqual(['mois', 'annee', 'annuaire']);
    expect([...container.querySelectorAll('.loc-case-titre')].map((x) => x.textContent)).toEqual(['Suivi du mois', 'Suivi annuel', 'Annuaire des apporteurs', 'Honoraires de gestion']);
    expect(container.querySelector('h3')?.textContent).toBe('Autres outils');
    expect(container.querySelector('a[href^="/admin/location/complements"]')).toBeNull();
    expect(container.textContent).not.toContain('Compléments propriétaires');
  });
  it('le suivi reste à son adresse (sa page existe, gardée par le droit Location)', () => {
    const page = readFileSync('app/(admin)/admin/(protected)/location/complements/page.tsx', 'utf8');
    expect(page).toContain('SuiviComplements');
  });
});

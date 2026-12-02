// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/**
 * 🔴🔴 Arno (02/12/2026, 10h34) — L'INTERRUPTEUR PAR MODULE À L'ÉCRAN : le bouton coulissant (« Actif » vert / « Inactif » rouge), la fenêtre de confirmation,
 * réservé aux administrateurs ; inactif : la pastille grise à croix (« Suivi inactif »), plus de coloration rouge, le bandeau ; réactivé : tout revient.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { InterrupteurModule, BandeauModuleInactif, annoncerModulesModifies } = await import('./InterrupteurModule');
const { BoutonSuivi } = await import('./Entretiens');

type Etat = { actif: boolean; poseLe: string | null; posePar: string | null; journal: never[] };
let modules: Record<string, Etat>; let peutModifier: boolean; let posts: Record<string, unknown>[];
const etat = (actif: boolean): Etat => ({ actif, poseLe: actif ? null : '02/12/2026 11:00', posePar: actif ? null : '_TEST Admin', journal: [] });
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  modules = { vingt_pourcent: etat(true), entretiens: etat(true), assurance_locataire: etat(true), assurance_pno: etat(true), taxe_fonciere: etat(true) };
  peutModifier = true; posts = [];
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    if (String(u) === '/api/admin/suivis/modules' && init?.method === 'POST') {
      const c = JSON.parse(String(init.body)) as { module: string; actif: boolean };
      posts.push({ ...c, confirmation: (init.headers as Record<string, string>)['x-svav-confirmation'] });
      if (!peutModifier) return { ok: false, status: 403, json: async () => ({ etat: 'refus', motif: 'Réservé aux administrateurs : rien n’est modifié.' }) } as unknown as Response;
      modules[c.module] = etat(c.actif);
      return { ok: true, status: 200, json: async () => ({ etat: 'ok' }) } as unknown as Response;
    }
    if (String(u) === '/api/admin/suivis/modules') return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { disponible: true, peutModifier, modules } }) } as unknown as Response;
    // la pastille du bouton : 7, dont un dépassé (trame rouge)
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { pastille: 7, depasse: 1 } }) } as unknown as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  annoncerModulesModifies();
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); };
const monter = async () => {
  await act(async () => { root.render(createElement('div', null, createElement(InterrupteurModule, { module: 'taxe_fonciere' }), createElement(BandeauModuleInactif, { module: 'taxe_fonciere' }),
    createElement(BoutonSuivi, { suivi: 'taxe_fonciere' }))); });
  await calmer();
};
const bascule = () => container.querySelector('[data-interrupteur-module="taxe_fonciere"] [role="switch"]') as HTMLButtonElement;
const bouton = () => container.querySelector('[data-bouton-suivi="taxe_fonciere"]') as HTMLElement;

describe('🔴🔴 le bouton coulissant et les pastilles', () => {
  it('ACTIF par défaut : « Actif » (vert), la pastille rouge et la trame d’alerte ; pas de bandeau', async () => {
    await monter();
    expect(bascule().getAttribute('aria-checked')).toBe('true');
    expect(bascule().textContent).toBe('Actif');
    expect(bascule().className).toContain('intm-bouton--actif');
    expect(bouton().querySelector('[data-pastille-suivi="7"]')).not.toBeNull();
    expect(bouton().className).toContain('trame-alerte');
    expect(container.querySelector('[data-bandeau-module-inactif]')).toBeNull();
  });
  it('désactiver : la fenêtre de confirmation (le texte d’Arno), puis la pastille grise à croix, plus de coloration, le bandeau ; réactiver : tout revient', async () => {
    await monter();
    await act(async () => { bascule().click(); });
    const f = document.querySelector('[data-fenetre-carte]') as HTMLElement;
    expect(f.textContent).toContain('Désactiver le suivi « Taxe foncière » ?');
    expect(f.textContent).toContain('Aucun envoi automatique ni alerte ne partira pour ce module ; les données sont conservées.');
    expect(posts).toEqual([]); // rien ne part sans la confirmation
    await act(async () => { ([...f.querySelectorAll('button')].find((b) => b.textContent === 'Désactiver') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([{ module: 'taxe_fonciere', actif: false, confirmation: 'propre' }]);
    expect(bascule().textContent).toBe('Inactif');
    expect(bascule().className).toContain('intm-bouton--inactif');
    expect(bouton().querySelector('[data-pastille-inactive="taxe_fonciere"]')?.getAttribute('title')).toBe('Suivi inactif');
    expect(bouton().querySelector('[data-pastille-suivi]')).toBeNull();
    expect(bouton().className).not.toContain('trame-alerte');
    expect(container.querySelector('[data-bandeau-module-inactif]')?.textContent).toBe('Suivi inactif — aucun envoi automatique');
    await act(async () => { bascule().click(); });
    const g = document.querySelector('[data-fenetre-carte]') as HTMLElement;
    await act(async () => { ([...g.querySelectorAll('button')].find((b) => b.textContent === 'Réactiver') as HTMLButtonElement).click(); }); await calmer();
    expect(bouton().querySelector('[data-pastille-suivi="7"]')).not.toBeNull();
    expect(bouton().className).toContain('trame-alerte');
    expect(container.querySelector('[data-bandeau-module-inactif]')).toBeNull();
  });
  it('réservé aux administrateurs : la bascule est grisée et le dit ; le serveur refuse de toute façon', async () => {
    peutModifier = false;
    await monter();
    expect(bascule().disabled).toBe(true);
    expect(container.querySelector('[data-interrupteur-module-raison]')?.textContent).toBe('Réservé aux administrateurs');
  });
});

describe('🔴🔴 la route : réservée aux administrateurs, l’auteur pris de la session', () => {
  it('le garde administrateur relu en base sur POST ; la confirmation exigée ; aucune écriture des interrupteurs des Paramètres', async () => {
    const { readFileSync } = await import('node:fs');
    const r = readFileSync('app/(admin)/api/admin/suivis/modules/route.ts', 'utf8');
    const post = r.slice(r.indexOf('export async function POST'));
    expect(post.indexOf('exigerAdministrateur(request)')).toBeGreaterThan(-1);
    expect(post.indexOf('exigerAdministrateur(request)')).toBeLessThan(post.indexOf('poserModuleSuivi'));
    expect(post).toContain("request.headers.get(ENTETE_CONFIRMATION) !== 'propre'");
    expect(post).toContain('auteurDeLaRequete(request)');
    expect(r).not.toMatch(/poserInterrupteur/);
  });
});

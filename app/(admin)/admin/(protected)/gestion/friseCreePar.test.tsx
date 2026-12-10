// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FriseAvancement } from './FriseAvancement';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) EN TÊTE DE CHAQUE FRISE : « Créé par Prénom NOM le JJ/MM/AAAA à HHhMM » — POINT 2 ═══════
 *
 * « chaque événement est taggé avec le nom de son créateur et la date de création, cela permet de les filtrer après
 * par le filtre “ouvert par” ». Avec la VRAIE frise et une route simulée (rien n'est écrit) :
 *   · la phrase est en tête de la frise, hors de la piste qui défile ;
 *   · un événement ancien sans créateur dit « créateur non enregistré » ;
 *   · 🔴 RIEN N'EST RETIRÉ : « créée le … » et « Ouvert par … le … » restent sous la carte Ouverture ;
 *   · une réponse sans créateur (route d'avant) ne rend aucune ligne : la frise est celle d'avant.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;

let hote: HTMLDivElement;
let racine: Root;
let frise: Record<string, unknown>;

beforeEach(() => {
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  Element.prototype.scrollIntoView = vi.fn();
  frise = { etat: 'ok', ouvert: true, ouvertLe: '2026-12-10 17:56:37+01', etapes: [] };
  vi.stubGlobal('fetch', vi.fn(async () => json(frise)));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const monter = async (props: Record<string, unknown> = {}) => {
  await act(async () => { racine.render(createElement(FriseAvancement, { evenementId: 41, compact: true, ...props } as never)); });
  await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); });
};
const enTete = () => hote.querySelector('.fav-cree-par') as HTMLElement | null;
const ARNAUD = { sorte: 'utilisateur', cle: 'u2', nom: 'Arnaud JOREL' };

describe('🔴🔴 l’en-tête de chaque frise dit qui a créé l’événement, et quand', () => {
  it('« Créé par Prénom NOM le JJ/MM/AAAA à HHhMM », en tête de la frise et hors de la piste', async () => {
    frise = { ...frise, ouvreur: ARNAUD, ouvertureCreeeLe: '2026-12-10 17:56:37' };
    await monter();
    expect(enTete()?.textContent).toBe('Créé par Arnaud JOREL le 10/12/2026 à 17h56');
    expect(enTete()?.getAttribute('data-cree-par')).toBe('utilisateur');
    const piste = hote.querySelector('.fav-piste-cadre')!;
    expect(enTete()!.compareDocumentPosition(piste) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(piste.contains(enTete())).toBe(false);
  });

  it('🔴 un événement ancien sans créateur : « créateur non enregistré »', async () => {
    frise = { ...frise, ouvreur: { sorte: 'non_renseigne', cle: 'nr' }, ouvertureCreeeLe: '2026-09-23 22:23:23' };
    await monter();
    expect(enTete()?.textContent).toBe('Créé le 23/09/2026 à 22h23 — créateur non enregistré');
    expect(enTete()?.getAttribute('data-cree-par')).toBe('non_renseigne');
  });

  it('ni créateur ni instant connus : la phrase le dit, sans rien inventer', async () => {
    frise = { ...frise, ouvreur: null, ouvertureCreeeLe: null };
    await monter();
    expect(enTete()?.textContent).toBe('Créateur non enregistré');
  });

  it('un créateur connu mais un instant absent du journal : le nom seul (la date d’ouverture ne le remplace pas)', async () => {
    frise = { ...frise, ouvreur: ARNAUD, ouvertureCreeeLe: null };
    await monter();
    expect(enTete()?.textContent).toBe('Créé par Arnaud JOREL');
  });

  it('la frise en lecture seule (Historique des événements) porte la même phrase', async () => {
    frise = { ...frise, ouvert: false, ouvreur: ARNAUD, ouvertureCreeeLe: '2026-12-10 17:56:37' };
    await monter({ lectureSeule: true });
    expect(enTete()?.textContent).toBe('Créé par Arnaud JOREL le 10/12/2026 à 17h56');
  });
});

describe('🔴🔴 NON-RÉGRESSION — rien n’est retiré de la frise', () => {
  it('sous la carte Ouverture : « créée le … » et « Ouvert par … le … » sont toujours là', async () => {
    frise = { ...frise, ouvreur: ARNAUD, ouvertureCreeeLe: '2026-12-10 17:56:37' };
    await monter();
    expect(hote.querySelector('.fav-cree')?.textContent).toContain('créée le 10/12/2026');
    expect(hote.querySelector('.fav-ouvert-par')?.textContent).toBe('Ouvert par Arnaud JOREL le 10/12/2026');
  });

  it('une réponse sans créateur (route d’avant le 27/11/2026) : aucune ligne en tête, la frise est celle d’avant', async () => {
    await monter();
    expect(enTete()).toBeNull();
    expect(hote.querySelector('.fav-piste-cadre')).not.toBeNull();
  });
});

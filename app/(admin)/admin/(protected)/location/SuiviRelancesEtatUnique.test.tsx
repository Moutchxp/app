// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SuiviComplements } from './SuiviComplements';
import { statutRelances } from '../../../../lib/location/complement/statutsSuivi';

/**
 * 🔴🔴 Arno (14/12/2026) — « j'ai demandé de relancer les relances en cliquant sur "Reprendre les relances", mais le cartouche rouge "Relances arrêtées" est
 * resté en l'état […] en bas j'ai relancé les relances et en haut le statut est resté en cartouche rouge. Cette situation doit être impossible : un seul
 * statut par ligne de propriétaire. » — LE MÊME ÉTAT, AVEC LE MÊME LIBELLÉ, PARTOUT : la pastille de la ligne, le cartouche « Relance Off » de sa
 * catégorie, le détail « Relances », la suite de la demande, le bouton Arrêter / Reprendre, la case « Relances automatiques ». Chaque geste relit la liste :
 * la pastille suit, sans recharger la page. `fetch` doublé (le serveur rejoue la règle de `statutRelances`) : aucune base.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
type Ligne = Record<string, unknown> & { relancesFaites: number; relancesMax: number | null; relancesActives: boolean; prochaineRelanceLe: string | null; statut: string };
const avecEtat = (d: Ligne): Ligne => ({ ...d, relances: statutRelances({ statut: d.statut, relancesActives: d.relancesActives, prochaineRelanceLe: d.prochaineRelanceLe,
  relancesFaites: d.relancesFaites, relancesMax: d.relancesMax, motifArret: null }) });
// la ligne d'Arno : 5 relances envoyées sur 5, puis « Reprendre » (interrupteur et date en base) ; une ligne aux relances actives
const CLAVIERS = (): Ligne => avecEtat({ id: 192, statut: 'en_attente', motifArret: null, classementMotif: null, lotId: 699, proprietaireId: 1, proprietaire: '_TEST CLAVIERS',
  email: 'p@exemple.test', adresse: '7 rue _TEST CLAVIERS', creeLe: '2026-12-05T16:52:51Z', creePar: 'Arnaud Jorel', dernierMailLe: '2026-12-14T08:01:51Z', relancesFaites: 5,
  relancesMax: 5, rythmeJours: 2, relancesActives: true, prochaineRelanceLe: '2026-12-16T10:39:31Z', champsDemandes: ['telephone'], champs: [], historique: [], commentaires: [],
  aDemander: ['telephone'] });
const ACTIVE = (): Ligne => avecEtat({ ...CLAVIERS(), id: 190, proprietaire: '_TEST CLAVIERS BIS', relancesFaites: 4, prochaineRelanceLe: '2026-12-16T08:01:50Z' });
let lot: Ligne[]; let envois: Record<string, unknown>[]; let lectures: number;
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  lot = [CLAVIERS(), ACTIVE()]; envois = []; lectures = 0;
  global.fetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const c = JSON.parse(String(init.body)) as Record<string, unknown>;
      envois.push(c);
      const i = lot.findIndex((x) => x.id === c.demandeId);
      // le serveur : un nouveau cycle (compteur à zéro, une vraie date) ; un arrêt (interrupteur coupé)
      if (c.action === 'reprendre' && c.nouveauCycle === true) lot[i] = avecEtat({ ...lot[i]!, relancesFaites: 0, relancesActives: true, prochaineRelanceLe: '2026-12-16T10:45:00Z' });
      if (c.action === 'arreter') lot[i] = avecEtat({ ...lot[i]!, relancesActives: false, prochaineRelanceLe: null });
      return ok(null);
    }
    lectures += 1;
    return ok({ disponible: true, compteurs: { total: 2, en_attente: 2, retour_partiel: 0, completee: 0, arretee: 0, classee: 0, a_valider: 0, a_traiter: 2, annulees: 0 }, demandes: lot });
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); history.replaceState(null, '', '/'); });
const calmer = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = (s: string) => container.querySelector(s) as HTMLElement;
const ouvrir = async (id: number) => {
  history.replaceState(null, '', `/admin/location/complements?demande=${id}`);
  await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
};
/** Les états affichés pour la ligne : pastille de l'en-tête, détail « Relances », suite de la demande. */
const etats = (id: number) => [`[data-cpls-demande="${id}"] [data-cpls-badge-ligne^="relances_"]`, `[data-cpls-detail="${id}"] [data-cpls-relances-lieu="detail"]`,
  `[data-cpls-detail="${id}"] [data-cpls-relances-lieu="suite"]`].map((s) => container.querySelector(s)?.textContent ?? null);
const cliquer = async (texte: string) => {
  await act(async () => { ([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === texte) as HTMLElement).click(); }); await calmer();
};

describe('🔴🔴 un seul état des relances par ligne', () => {
  it('la ligne d’Arno (5 sur 5, « Reprendre » en base) : « Relances terminées » PARTOUT ; jamais « prochaine le … » ; le bouton propose de reprendre', async () => {
    await ouvrir(192);
    expect(etats(192)).toEqual(['Relances terminées', 'Relances terminées', 'Relances terminées']);
    expect($('[data-cpls-detail="192"] [data-cpls-detail-relances]').textContent).toBe('5 envoyées / 5 · tous les 2 jours · Relances terminées');
    expect($('[data-cpls-detail="192"] [data-cpls-relances-arretees]').textContent).toContain('5 relances sur 5 déjà envoyées');
    expect($('[data-cpls-detail="192"] [data-cpls-arreter]')).toBeNull();
    expect($('[data-cpls-detail="192"] [data-cpls-reprendre]').textContent).toBe('Reprendre les relances');
    // le cartouche de la catégorie : la même source, le détail par état avec les mêmes libellés
    const off = $('[data-cpls-categorie="en_attente"] [data-cpls-badge="relance_off"]');
    expect([off.textContent, off.getAttribute('title')]).toEqual(['Relance Off · 1', '1 ligne sans relance programmée : 1 « Relances terminées »']);
    // la case « Relances automatiques » : décochée (rien n'est programmé), et la raison
    await act(async () => { $('[data-cpls-detail="192"] [data-cpls-ouvrir-rythme]').click(); }); await calmer();
    expect(($('[data-cpls-detail="192"] [data-cpls-actives]') as HTMLInputElement).checked).toBe(false);
    expect($('[data-cpls-detail="192"] [data-cpls-rythme-maximum]').textContent).toContain('5 relances sur 5 déjà envoyées : pour relancer');
  });

  it('« Reprendre » au maximum : la fenêtre le dit, propose un NOUVEAU CYCLE (2 jours, 5) ; après le geste, « Relances actives » partout, avec sa vraie date', async () => {
    await ouvrir(192);
    await act(async () => { $('[data-cpls-detail="192"] [data-cpls-reprendre]').click(); }); await calmer();
    const fenetre = document.querySelector('[data-fenetre-carte]') as HTMLElement;
    expect(fenetre.textContent).toContain('5 relances sur 5 déjà envoyées. Démarrer un nouveau cycle de relances : le compteur repart à zéro pour ce cycle');
    expect(envois).toEqual([]); // rien n'est parti au clic : la fenêtre d'abord
    const avant = lectures;
    await cliquer('Démarrer un nouveau cycle');
    expect(envois).toEqual([{ demandeId: 192, action: 'reprendre', nouveauCycle: true, rythmeJours: 2, relancesMax: '5' }]);
    // la liste est relue (aucun rechargement de page) : la pastille suit, partout
    expect(lectures).toBe(avant + 1);
    expect(etats(192)).toEqual(['Relances actives', 'Relances actives', null]);
    expect($('[data-cpls-detail="192"] [data-cpls-detail-relances]').textContent).toMatch(/^0 envoyée \/ 5 · tous les 2 jours · Relances actives prochaine le 16\/12\/2026/);
    expect($('[data-cpls-detail="192"] [data-cpls-arreter]').textContent).toBe('Arrêter les relances');
    expect($('[data-cpls-categorie="en_attente"] [data-cpls-badge="relance_off"]')).toBeNull();
  });

  it('« Arrêter les relances » : « Relances arrêtées » partout, aussitôt ; « Reprendre » (maximum pas atteint) repart directement, sans fenêtre', async () => {
    await ouvrir(190);
    expect(etats(190)).toEqual(['Relances actives', 'Relances actives', null]);
    await act(async () => { $('[data-cpls-detail="190"] [data-cpls-arreter]').click(); }); await calmer();
    await cliquer('Arrêter les relances');
    expect(etats(190)).toEqual(['Relances arrêtées', 'Relances arrêtées', 'Relances arrêtées']);
    expect($('[data-cpls-detail="190"] [data-cpls-detail-relances]').textContent).not.toContain('prochaine');
    await act(async () => { $('[data-cpls-detail="190"] [data-cpls-reprendre]').click(); }); await calmer();
    expect(document.querySelector('[data-fenetre-carte]')).toBeNull();
    expect(envois.at(-1)).toEqual({ demandeId: 190, action: 'reprendre' });
  });
});

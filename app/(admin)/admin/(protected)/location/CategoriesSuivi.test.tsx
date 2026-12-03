// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CarteCategoriesSuivi, bornesCourtes } from './CategoriesSuivi';
import { configDeDepart, type Position } from '../../../../lib/suivis/categoriesSuivi';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) L'ÉDITEUR « CATÉGORIES ET PÉRIODES » : brouillon jamais appliqué avant « Valider », « Annuler » ne change rien, « Valider » grisé
 * tant qu'il reste une erreur (2b), couper / supprimer avec l'aperçu chiffré, la confirmation qui envoie la configuration, le retour à l'origine. Vrai composant,
 * routes simulées. ══
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const positions: Position[] = [...[-5, 0, 10, 15, 16, 40, 70].map((r) => ({ r })), { etat: 'date_a_renseigner' }, { etat: 'a_jour' }];
let posts: Record<string, unknown>[]; let container: HTMLDivElement; let root: Root;
const lecture = (config = configDeDepart('assurance_locataire')) => ({ config, version: 1, valideLe: 'x', validePar: 'migration 544', disponible: true, origine: configDeDepart('assurance_locataire'),
  versions: [{ version: 1, motif: 'configuration d’origine', valideLe: '03/12/2026 20:27', validePar: 'migration', config: configDeDepart('assurance_locataire') }],
  positions, aujourdhui: '2026-12-03', seuilAJour: 15, echeanceMoisJour: null });
beforeEach(() => {
  posts = [];
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return { ok: true, status: 200, json: async () => ({ etat: 'ok', version: 2 }) } as Response; }
    expect(String(u)).toContain('categoriesSuivi=assurance_locataire');
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: lecture() }) } as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); };
const q = (s: string) => container.querySelector(s) as HTMLElement;
const clic = async (s: string) => { await act(async () => { q(s).click(); }); await calmer(); };
const saisir = async (s: string, v: string) => { const el = q(s) as HTMLInputElement; await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }); };
const blocs = (f: 'actuelle' | 'modifiee') => [...container.querySelectorAll(`[data-frise="${f}"] [data-bloc]`)].map((b) => `${b.getAttribute('data-bloc')}:${b.getAttribute('data-bloc-nombre')}`);
const monter = async () => { await act(async () => { root.render(createElement(CarteCategoriesSuivi, { suivi: 'assurance_locataire' })); }); await calmer(); };

describe('🔴🔴 la frise et le brouillon', () => {
  it('les deux frises, le mur J, les compteurs sur les vraies lignes ; les états en pastilles avec cadenas', async () => {
    await monter();
    expect(blocs('actuelle')).toEqual(['depasse:1', 'alerte:3', 'a_venir:3']);
    expect(blocs('modifiee')).toEqual(['depasse:1', 'alerte:3', 'a_venir:3']);
    expect([...container.querySelectorAll('[data-frise="modifiee"] [data-coupure]')].map((c) => [c.getAttribute('data-coupure-valeur'), c.classList.contains('cat-mur')])).toEqual([['0', true], ['16', false]]);
    expect([...container.querySelectorAll('[data-etat]')].map((e) => e.textContent)).toEqual(['🔒 Date à renseigner 1', '🔒 À jour 1']);
    expect((q('[data-valider-categories]') as HTMLButtonElement).disabled).toBe(true);
  });
  it('couper « À venir » à 61 (« Plus tard ») puis supprimer « À venir » vers la suivante : marques nouvelle / supprimée, résumé chiffré — RIEN n’est envoyé avant Valider', async () => {
    await monter();
    await clic('[data-frise="modifiee"] [data-bloc="a_venir"]');
    await clic('[data-couper]');
    await saisir('[data-coupe-nom]', 'Plus tard'); await saisir('[data-coupe-borne]', '61');
    await clic('[data-coupe-ok]');
    expect(blocs('modifiee')).toEqual(['depasse:1', 'alerte:3', 'a_venir:2', 'categorie_1:1']);
    expect(q('[data-frise="modifiee"] [data-bloc="categorie_1"] [data-marque]').textContent).toBe('nouvelle');
    expect(q('[data-resume]').textContent).toBe('1 ligne passe de « À venir » à « Plus tard »');
    await clic('[data-frise="modifiee"] [data-bloc="a_venir"]');
    await clic('[data-supprimer]');
    // les deux voisines sont du même côté de J : permises ; la précédente est cochée par défaut
    expect([(q('[data-voisine="precedente"]') as HTMLInputElement).disabled, (q('[data-voisine="suivante"]') as HTMLInputElement).disabled]).toEqual([false, false]);
    await clic('[data-voisine="suivante"]'); await clic('[data-suppression-ok]');
    expect(blocs('modifiee')).toEqual(['depasse:1', 'alerte:3', 'categorie_1:3']);
    expect(q('[data-frise="actuelle"] [data-bloc="a_venir"] [data-marque]').textContent).toBe('supprimée');
    expect(q('[data-resume]').textContent).toBe('3 lignes passent de « À venir » à « Plus tard »');
    expect(posts).toEqual([]);
    // Annuler : le brouillon est jeté, rien n'est envoyé
    await clic('[data-annuler-categories]');
    expect(blocs('modifiee')).toEqual(['depasse:1', 'alerte:3', 'a_venir:3']);
    expect(posts).toEqual([]);
  });
  it('🔴 (2b) une borne incohérente : champ rouge avec la raison, blocs hachurés, liste des erreurs, Valider GRISÉ ; corrigée : Valider actif', async () => {
    await monter();
    await saisir('[data-borne="1"]', '-3');
    expect(q('[data-erreur-champ="coupure.1"]').textContent).toBe('Cette borne doit être après la précédente (les tranches ne se chevauchent jamais).');
    expect(container.querySelectorAll('[data-frise="modifiee"] .cat-bloc--erreur').length).toBe(2);
    expect(q('[data-erreurs]').textContent).toContain('après la précédente');
    expect((q('[data-valider-categories]') as HTMLButtonElement).disabled).toBe(true);
    await saisir('[data-borne="1"]', '15,5');
    expect(q('[data-erreur-champ="coupure.1"]').textContent).toMatch(/nombre entier/);
    expect((q('[data-valider-categories]') as HTMLButtonElement).disabled).toBe(true);
    await saisir('[data-borne="1"]', '31');
    expect(container.querySelector('[data-erreurs]')).toBeNull();
    expect((q('[data-valider-categories]') as HTMLButtonElement).disabled).toBe(false);
    expect(q('[data-resume]').textContent).toBe('1 ligne passe de « À venir » à « Alerte / À faire »');
  });
  it('🔴 couper HORS du bloc : refusé (bouton Couper grisé, la raison) ; supprimer une catégorie d’état : impossible (cadenas, aucun bouton)', async () => {
    await monter();
    await clic('[data-frise="modifiee"] [data-bloc="alerte"]');
    await clic('[data-couper]');
    await saisir('[data-coupe-nom]', 'Bientôt'); await saisir('[data-coupe-borne]', '40');
    expect(q('[data-coupe-refus]').textContent).toBe('La borne doit être strictement à l’intérieur de la catégorie coupée.');
    expect((q('[data-coupe-ok]') as HTMLButtonElement).disabled).toBe(true);
    await clic('[data-etat="a_jour"]');
    expect(q('[data-cadenas]').textContent).toContain('ne peut pas être supprimée');
    expect(container.querySelector('[data-supprimer]')).toBeNull();
  });
  it('Valider → la fenêtre reprend le résumé → Confirmer envoie la configuration complète ; « Revenir à la configuration d’origine »', async () => {
    await monter();
    await saisir('[data-borne="1"]', '31');
    await clic('[data-valider-categories]');
    expect(q('[data-confirmer-categories]').textContent).toContain('1 ligne passe de « À venir » à « Alerte / À faire »');
    await clic('[data-confirmer-ok]');
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ action: 'categories', suivi: 'assurance_locataire', motif: 'modification dans l’éditeur', config: { coupures: [0, 31] } });
  });
  it('les bornes courtes des blocs', () => {
    const c = configDeDepart('assurance_locataire');
    expect([0, 1, 2].map((k) => bornesCourtes(c, k))).toEqual(['… J-1', 'J … J+15', 'J+16 …']);
  });
});

describe('🔴 supprimer « Alerte / À faire » : sa voisine précédente est de l’autre côté de J (interdite), la suivante permise', () => {
  it('la radio précédente grisée avec la raison', async () => {
    await monter();
    await clic('[data-frise="modifiee"] [data-bloc="alerte"]');
    await clic('[data-supprimer]');
    expect((q('[data-voisine="precedente"]') as HTMLInputElement).disabled).toBe(true);
    expect(q('[data-suppression]').textContent).toContain('autre côté de la date de référence (J)');
    expect((q('[data-voisine="suivante"]') as HTMLInputElement).checked).toBe(true);
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CarteCategoriesSuivi, type EtatCategories } from './CategoriesSuivi';
import { configDeDepart, type Position } from '../../../../lib/suivis/categoriesSuivi';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) L'ÉDITEUR « CATÉGORIES ET PÉRIODES », compréhensible sans explication : les périodes en toutes lettres, une limite par mur avec sa
 * phrase en direct, « Ajouter une catégorie dans cette période », les aides « i », et UN SEUL bouton de validation — « Enregistrer » au pied de la fenêtre
 * (la carte lui dit où en est le brouillon : `onEtat`). Brouillon jamais appliqué avant la confirmation. Vrai composant, routes simulées. ══
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const positions: Position[] = [...[-5, 0, 10, 15, 16, 40, 70].map((r) => ({ r })), { etat: 'date_a_renseigner' }, { etat: 'a_jour' }];
let posts: Record<string, unknown>[]; let container: HTMLDivElement; let root: Root; let etats: (EtatCategories | null)[];
const lecture = (config = configDeDepart('assurance_locataire')) => ({ config, version: 1, valideLe: 'x', validePar: 'migration 544', disponible: true, origine: configDeDepart('assurance_locataire'),
  versions: [{ version: 1, motif: 'configuration d’origine', valideLe: '03/12/2026 20:27', validePar: 'migration', config: configDeDepart('assurance_locataire') }],
  positions, aujourdhui: '2026-12-03', seuilAJour: 15, echeanceMoisJour: null });
beforeEach(() => {
  posts = []; etats = [];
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
const blocs = (f: 'actuelle' | 'modifiee') => [...container.querySelectorAll(`[data-frise="${f}"] [data-bloc]`)].map((b) => `${b.getAttribute('data-bloc')}:${b.querySelector('[data-bloc-periode]')?.textContent}:${b.getAttribute('data-bloc-nombre')}`);
const monter = async () => { await act(async () => { root.render(createElement(CarteCategoriesSuivi, { suivi: 'assurance_locataire', onEtat: (e) => etats.push(e) })); }); await calmer(); };
const dernier = () => etats[etats.length - 1];

describe('🔴🔴 les périodes en toutes lettres, la date comme repère', () => {
  it('chaque bloc : sa période en clair et ses lignes ; le repère « Date anniversaire » ; aucune notation « J », « borne », « négatif »', async () => {
    await monter();
    expect(blocs('modifiee')).toEqual(['depasse:Date dépassée:1', 'alerte:De 0 à 15 jours avant la date:3', 'a_venir:16 jours ou plus avant la date:3']);
    expect(q('[data-mur]').textContent).toBe('Date anniversaire');
    expect(q('[data-limite-mur]').textContent).toContain('Date anniversaire — limite fixe entre les catégories « avant » et « après »');
    const texte = q('[data-carte-suivi="categories"]').textContent ?? '';
    expect(texte).not.toMatch(/\bJ[+−-]?\d|\bJ …|borne|négatif/i);
    expect([...container.querySelectorAll('[data-etat]')].map((e) => e.textContent)).toEqual(['🔒 Date à renseigner 1', '🔒 À jour 1']);
  });
  it('la limite en jours, avec la phrase de résultat qui suit la saisie', async () => {
    await monter();
    expect((q('[data-borne="1"]') as HTMLInputElement).value).toBe('16');
    expect(q('[data-limite="1"] .cat-limite-champ').textContent).toContain('Limite entre « Alerte / À faire » et « À venir » :');
    expect(q('[data-limite="1"] .cat-limite-champ').textContent).toContain('jours avant la date');
    expect(q('[data-phrase-limite="1"]').textContent).toBe('« Alerte / À faire » couvre de 0 à 15 jours avant la date ; « À venir » commence à 16 jours avant la date.');
    await saisir('[data-borne="1"]', '30');
    expect(q('[data-phrase-limite="1"]').textContent).toBe('« Alerte / À faire » couvre de 0 à 29 jours avant la date ; « À venir » commence à 30 jours avant la date.');
    expect(blocs('modifiee')[1]).toBe('alerte:De 0 à 29 jours avant la date:4');
    expect(q('[data-resume]').textContent).toBe('1 ligne passe de « À venir » à « Alerte / À faire »');
    expect(posts).toEqual([]);
  });
});

describe('🔴🔴 « Ajouter une catégorie dans cette période » et « Supprimer cette catégorie »', () => {
  it('le nom, à combien de jours elle commence, le résultat en direct ; puis la suppression qui nomme la voisine', async () => {
    await monter();
    await clic('[data-frise="modifiee"] [data-bloc="a_venir"]');
    expect(q('[data-couper]').textContent).toBe('✂ Ajouter une catégorie dans cette période');
    await clic('[data-couper]');
    await saisir('[data-coupe-nom]', 'Plus tard'); await saisir('[data-coupe-borne]', '90');
    expect(q('[data-coupe-resultat]').textContent).toBe('Résultat : « À venir » : de 16 à 89 jours avant la date ; « Plus tard » : 90 jours ou plus avant la date.');
    await saisir('[data-coupe-borne]', '10');
    expect(q('[data-coupe-refus]').textContent).toBe('Ce nombre de jours doit être à l’intérieur de la période de la catégorie (les deux gardent au moins 1 jour).');
    expect((q('[data-coupe-ok]') as HTMLButtonElement).disabled).toBe(true);
    await saisir('[data-coupe-borne]', '90');
    await clic('[data-coupe-ok]');
    expect(blocs('modifiee')).toEqual(['depasse:Date dépassée:1', 'alerte:De 0 à 15 jours avant la date:3', 'a_venir:De 16 à 89 jours avant la date:3', 'categorie_1:90 jours ou plus avant la date:0']);
    expect(q('[data-frise="modifiee"] [data-bloc="categorie_1"] [data-marque]').textContent).toBe('nouvelle');
    await clic('[data-frise="modifiee"] [data-bloc="a_venir"]');
    await clic('[data-supprimer]');
    expect(q('[data-suppression-ok]').textContent).toBe('Supprimer cette catégorie — ses lignes iront dans « Alerte / À faire »');
    await clic('[data-voisine="suivante"]');
    expect(q('[data-suppression-ok]').textContent).toBe('Supprimer cette catégorie — ses lignes iront dans « Plus tard »');
    await clic('[data-suppression-ok]');
    expect(blocs('modifiee')).toEqual(['depasse:Date dépassée:1', 'alerte:De 0 à 15 jours avant la date:3', 'categorie_1:16 jours ou plus avant la date:3']);
    expect(posts).toEqual([]);
  });
  it('après la date : la nouvelle catégorie prend les dossiers les plus en retard', async () => {
    await monter();
    await clic('[data-frise="modifiee"] [data-bloc="depasse"]');
    await clic('[data-couper]');
    expect(q('[data-coupe]').textContent).toContain('Elle commence à (jours de dépassement de la date)');
    await saisir('[data-coupe-nom]', 'Très en retard'); await saisir('[data-coupe-borne]', '30');
    expect(q('[data-coupe-resultat]').textContent).toBe('Résultat : « Dépassé » : dépassée de 1 à 29 jours ; « Très en retard » : dépassée de 30 jours ou plus.');
  });
});

describe('🔴🔴 les aides « i »', () => {
  it('le titre, l’ajout, les catégories sans période : chaque « i » ouvre son texte (clic, pas survol)', async () => {
    await monter();
    await clic('[data-aide="cat-aide-assurance_locataire"]');
    expect(q('[data-bulle="cat-aide-assurance_locataire"]').textContent).toMatch(/^Chaque catégorie couvre une période autour de la date anniversaire\. Pour changer une période, déplacez la limite entre deux catégories voisines/);
    expect(q('[data-bulle="cat-aide-assurance_locataire"]').textContent).toContain('Rien n’est appliqué avant « Enregistrer ».');
    await clic('[data-aide="cat-aide-etats-assurance_locataire"]');
    expect(q('[data-bulle="cat-aide-etats-assurance_locataire"]').textContent).toBe('Elles ne dépendent pas d’une date : une ligne « À jour » ou « Date à renseigner » y reste quel que soit le délai.');
    await clic('[data-frise="modifiee"] [data-bloc="a_venir"]');
    await clic('[data-aide="cat-aide-ajout-assurance_locataire"]');
    expect(q('[data-bulle="cat-aide-ajout-assurance_locataire"]').textContent).toContain('Exemple : ajouter « Plus tard » dans « À venir » à 90 jours');
  });
});

describe('🔴🔴 UN SEUL bouton de validation : « Enregistrer » au pied (actif dès un brouillon valide, grisé avec la liste des erreurs)', () => {
  it('aucun bouton « Valider » dans la carte ; l’état transmis au pied ; la confirmation ouverte par le pied envoie la configuration', async () => {
    await monter();
    expect(container.querySelector('[data-valider-categories]')).toBeNull();
    expect(dernier()).toMatchObject({ change: false, erreurs: [] });
    await saisir('[data-borne="1"]', '30');
    await calmer();
    expect(dernier()).toMatchObject({ change: true, erreurs: [] });
    await saisir('[data-borne="1"]', '-3');
    await calmer();
    expect(dernier()?.erreurs).toEqual(['Un nombre entier de jours (sans signe ni virgule).']);
    expect(q('[data-erreur-champ="coupure.1"]').textContent).toBe('Un nombre entier de jours (sans signe ni virgule).');
    await saisir('[data-borne="1"]', '30');
    await calmer();
    expect(dernier()).toMatchObject({ change: true, erreurs: [] });
    await act(async () => { dernier()!.ouvrirConfirmation(); }); await calmer();
    expect(q('[data-confirmer-categories]').textContent).toContain('1 ligne passe de « À venir » à « Alerte / À faire »');
    expect(posts).toEqual([]);
    await clic('[data-confirmer-ok]');
    expect(posts[0]).toMatchObject({ action: 'categories', suivi: 'assurance_locataire', config: { coupures: [0, 30] } });
  });
  it('« Jeter le brouillon » : tout revient, rien n’est envoyé', async () => {
    await monter();
    await saisir('[data-borne="1"]', '30'); await calmer();
    await clic('[data-annuler-categories]');
    expect(blocs('modifiee')[1]).toBe('alerte:De 0 à 15 jours avant la date:3');
    expect(dernier()).toMatchObject({ change: false });
    expect(posts).toEqual([]);
  });
  it('la page du suivi branche la carte sur le pied de la fenêtre (Enregistrer → la confirmation de la carte)', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/location/ParametresSuivis.tsx', 'utf8').replace(/\s+/g, ' ');
    expect(src).toContain('<CarteCategoriesSuivi suivi={cle} onEtat={setEtatCategories}');
    expect(src).toContain('enregistrer: () => (etatCategories?.change === true ? etatCategories.ouvrirConfirmation() : refEnregistrer.current())');
    expect(src).toContain('modifie: modifie || etatCategories?.change === true');
    expect(readFileSync('app/(admin)/admin/(protected)/location/ParametresLocation.tsx', 'utf8')).toContain('data-pied-liste-erreurs');
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { FriseAvancement } from './FriseAvancement';
import { oublierLesVisites } from './visiteEvenement';

/**
 * ══ 🔴🔴 POINT 3 — LE BOUTON FIN À 3 ÉTATS (Arno, 13/12/2026) ═════════════════════════════════════════════════════════════════════════
 *
 * « le bouton est par défaut sélectionné sur “dernières modifications non vues” (les modifs faites par d'autres depuis qu'il n'est pas revenu
 * dans la fiche détail de l'événement). Ce bouton a 3 statuts : celui-là, “Désactivé” et “Toutes les modifications tiers”, qui permet de voir
 * l'ensemble des modifications apportées par d'autres collègues sur toute la vie de l'événement. En “Désactivé”, toutes les couleurs sont
 * normales, comme si toutes les modifications avaient été faites par le créateur de l'événement. » « Un petit bouton fin en haut à droite de
 * la frise, qui ne prend pas de place en hauteur » : au bout de la ligne « Créé par … le … » (sur la ligne URGENCE + actions, il la faisait
 * passer à la ligne dès 1 280 px) ; visible au créateur seul, s'il existe au moins une modification tiers ; accessible au clavier ; le choix
 * ne vaut que pour la consultation en cours et ne modifie aucune donnée. Routes simulées, tout est « _TEST ».
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;
const element = (id: number, type: string) => ({
  id, reference: null, type, survenuLe: '2026-12-10 18:30:00', heureConnue: false, jourConnu: true, heureFin: null, numero: null, rang: null,
  montantCents: null, texte: `_TEST ${id}`, auteur: null, source: 'manuelle', certitude: 'fiable', statut: 'vif', messageId: null, aEuUnMail: false,
  filId: null, pieceNom: null, creeParLibelle: 'x@exemple.test', creeLe: '2026-12-13 20:00:00', titre: null, rangDevis: null, rangPose: id, poseChoisie: false,
});
const AVEC = {
  depuis: '2026-12-13T18:00:00.000Z',
  actions: {
    101: [{ geste: 'ajout', par: 'Alexandra DA SILVA', le: '2026-12-14T08:00:00.000Z' }],      // non vue
    102: [{ geste: 'ajout', par: 'Alexandra DA SILVA', le: '2026-12-13T19:00:00.000Z' }],      // déjà vue (avant la visite précédente)
    201: [{ geste: 'modification', par: 'Cédric MARTIN', le: '2026-12-14T09:00:00.000Z' }],    // non vue
  },
};

let hote: HTMLDivElement;
let racine: Root;
let nouveautes: unknown;
let ouvreur: unknown;
let ecritures: string[];
beforeEach(() => {
  oublierLesVisites();
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  Element.prototype.scrollIntoView = vi.fn();
  nouveautes = AVEC; ecritures = []; ouvreur = undefined;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    const m = (init?.method ?? 'GET').toUpperCase();
    if (u.endsWith('/visite') && m === 'POST') return json({ etat: 'ok', precedente: '2026-12-14T07:00:00.000Z', estCreateur: true, depuis: '2026-12-13T18:00:00.000Z' });
    if (m !== 'GET') { ecritures.push(`${m} ${u}`); return json({ etat: 'ok' }); }
    if (u.includes('/frise')) {
      return json({ etat: 'ok', ouvert: true, ouvertLe: '2026-12-10T17:56:37+01:00', correction: true, evenementReference: 'GES-2026-000061',
        etapes: [element(101, 'note'), element(102, 'note'), element(103, 'note'), element(201, 'devis_recu')],
        ...(nouveautes === null ? {} : { nouveautes }), ...(ouvreur === undefined ? {} : { ouvreur, ouvertureCreeeLe: '2026-12-13 19:52:00' }) });
    }
    return json({ etat: 'ok' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const monter = async (p: Record<string, unknown> = {}) => { await act(async () => { racine.render(createElement(FriseAvancement, { evenementId: 61, ...p })); }); await attendre(); };
const choix = () => [...document.querySelectorAll('[data-mode-nouveautes]')] as HTMLButtonElement[];
const choisi = () => choix().find((b) => b.getAttribute('aria-checked') === 'true')?.getAttribute('data-mode-nouveautes') ?? null;
const bouton = (m: string) => document.querySelector(`[data-mode-nouveautes="${m}"]`) as HTMLButtonElement;
const rouges = () => [...hote.querySelectorAll('.fav-point--tiers, .fav-carre--tiers')].map((e) => e.closest('[data-carte]')?.getAttribute('data-carte') ?? e.getAttribute('data-carte')).sort();
const clic = async (el: HTMLElement) => { await act(async () => { el.click(); }); await attendre(); };
const touche = async (el: HTMLElement, key: string) => { await act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); }); await attendre(); };

describe('🔴🔴 les trois états', () => {
  it('par défaut « Non vues (2) » : seules les non vues sont rouges ; les libellés portent leurs nombres', async () => {
    await monter();
    expect(choix().map((b) => b.textContent)).toEqual(['Non vues (2)', 'Toutes les modifications tiers (3)', 'Désactivé']);
    expect(choisi()).toBe('non_vues');
    expect(rouges()).toEqual(['101', '201']);
  });
  it('« Toutes les modifications tiers » : aussi les anciennes (toute la vie de l’événement)', async () => {
    await monter();
    await clic(bouton('toutes'));
    expect(choisi()).toBe('toutes');
    expect(rouges()).toEqual(['101', '102', '201']);
  });
  it('« Désactivé » : aucun rouge, aucune mention, la fenêtre d’un point sans en-tête — comme si le créateur avait tout fait', async () => {
    await monter();
    await clic(bouton('desactive'));
    expect(choisi()).toBe('desactive');
    expect(rouges()).toEqual([]);
    expect(hote.querySelectorAll('[data-mention-tiers]')).toHaveLength(0);
    const p = hote.querySelector('.fav-point[data-carte="101"]') as HTMLElement;
    await act(async () => { p.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
    expect(hote.querySelector('.fav-flottante')).not.toBeNull();
    expect(hote.querySelector('.fav-flottante .fav-bulle-tiers')).toBeNull();
  });
  it('changer d’état ne modifie AUCUNE donnée (aucune requête d’écriture)', async () => {
    await monter();
    await clic(bouton('toutes'));
    await clic(bouton('desactive'));
    await clic(bouton('non_vues'));
    expect(ecritures).toEqual([]);
  });
  it('« Non vues » à CHAQUE ouverture : aucune préférence enregistrée', async () => {
    await monter();
    await clic(bouton('desactive'));
    act(() => racine.unmount()); racine = createRoot(hote);
    await monter();
    expect(choisi()).toBe('non_vues');
  });
});

describe('🔴 accessible au clavier : un groupe de boutons radio', () => {
  it('Tab entre sur le choix (lui seul est atteignable) ; les flèches, Début et Fin en changent, et le focus suit', async () => {
    await monter();
    expect(document.querySelector('[data-selecteur-nouveautes]')?.getAttribute('role')).toBe('radiogroup');
    expect(choix().map((b) => b.tabIndex)).toEqual([0, -1, -1]);
    await touche(bouton('non_vues'), 'ArrowRight');
    expect(choisi()).toBe('toutes');
    expect(document.activeElement).toBe(bouton('toutes'));
    await touche(bouton('toutes'), 'End');
    expect(choisi()).toBe('desactive');
    await touche(bouton('desactive'), 'ArrowRight');
    expect(choisi()).toBe('non_vues');
    await touche(bouton('non_vues'), 'ArrowLeft');
    expect(choisi()).toBe('desactive');
    await touche(bouton('desactive'), 'Home');
    expect(choisi()).toBe('non_vues');
  });
});

describe('🔴🔴 où il se trouve, et quand il est là', () => {
  it('« en haut à droite de la frise » : au bout de la ligne « Créé par … le … » — aussi pour un événement en cours, jamais sur la ligne URGENCE + actions (elle passerait à la ligne)', async () => {
    ouvreur = { sorte: 'utilisateur', cle: 'u11', nom: 'Essai _TEST CRÉATEUR' };
    const boutons = document.createElement('span'); const panneaux = document.createElement('div');
    document.body.append(boutons, panneaux);
    await monter({ outils: { boutons, panneaux, classeBouton: 'evb-outil' } });
    expect(boutons.querySelector('[data-selecteur-nouveautes]')).toBeNull();
    const tete = hote.querySelector('.fav-tete-frise') as HTMLElement;
    expect([...tete.children].map((e) => e.className)).toEqual(['fav-cree-par', 'fav-nouv']);
    expect(tete.querySelector('.fav-cree-par')?.textContent).toContain('Essai _TEST CRÉATEUR');
  });
  it('l’historique (lecture seule) : au même endroit ; une réponse sans « Créé par » : seul, à droite', async () => {
    ouvreur = { sorte: 'utilisateur', cle: 'u11', nom: 'Essai _TEST CRÉATEUR' };
    await monter({ lectureSeule: true });
    expect(hote.querySelector('.fav-tete-frise [data-selecteur-nouveautes]')).not.toBeNull();
    act(() => racine.unmount()); racine = createRoot(hote);
    ouvreur = undefined;
    await monter();
    expect(hote.querySelector('.fav-tete-frise--seul [data-selecteur-nouveautes]')).not.toBeNull();
  });
  it('sans bouton (pas le créateur), la ligne « Créé par … » est celle d’avant : un paragraphe seul, sans enveloppe', async () => {
    ouvreur = { sorte: 'utilisateur', cle: 'u11', nom: 'Essai _TEST CRÉATEUR' }; nouveautes = null;
    await monter();
    expect(hote.querySelector('.fav-tete-frise')).toBeNull();
    expect(hote.querySelector('section.fav > .fav-cree-par')).not.toBeNull();
  });
  it('pas le créateur (aucune nouveauté reçue), ou aucune modification tiers : pas de bouton', async () => {
    nouveautes = null;
    await monter();
    expect(document.querySelector('[data-selecteur-nouveautes]')).toBeNull();
    act(() => racine.unmount()); racine = createRoot(hote);
    nouveautes = { depuis: '2026-12-13T18:00:00.000Z', actions: {} };
    await monter();
    expect(document.querySelector('[data-selecteur-nouveautes]')).toBeNull();
  });
  it('la feuille : sur ordinateur 20 px visibles et aucune hauteur ajoutée ; au téléphone 28 px, une cible de 44 px, des zones qui se touchent sans se recouvrir', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/gestion/FriseAvancement.tsx', 'utf8');
    expect(src).toContain('.fav-nouv{display:inline-flex;flex-wrap:wrap;align-items:center;gap:16px 4px;');
    expect(src).toContain('.fav-nouv-btn::before{content:\'\';position:absolute;left:0;right:0;top:-8px;bottom:-8px}');
    expect(src).toContain('@media (min-width:601px){ .fav-tete-frise .fav-nouv{margin-block:-2px} }');
    expect(src).toContain('@media (max-width:600px){ .fav-nouv-btn{min-height:28px;white-space:normal;text-align:left} }');
    expect(src).toMatch(/\.fav-tete-frise\{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;/);
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { EvenementsDuBien } from './EvenementsDuBien';
import { EVENEMENT_ELEMENTS_VUS, oublierLesVisites, type ElementsVus } from './visiteEvenement';
import type { ResumeNouveautes } from '../../../../lib/gestion/nouveautesCollegues';

/**
 * ══ 🔴🔴 (Arno, 18/12/2026) LA LISTE DES ÉVÉNEMENTS DE LA FICHE DU BIEN SUIT LA RÈGLE DE L'ÉCRAN ÉVÉNEMENTS ═══════════════════════════════════════════
 *
 * « la liste des événements de la fiche du bien suit la même règle que l'écran Événements (remontée en tête et message rouge « Événement modifié par
 * un collaborateur » en bas) ». La règle (migration 576, lot du 17/12/2026) : vue du CRÉATEUR seulement ; les événements en alerte passent en tête,
 * le plus récemment modifié d'abord, quel que soit l'ordre ; en bas du bloc, le message rouge ; le dernier « Vu » de sa frise l'éteint et il reprend
 * sa place. Sans la 576 : ni remontée ni message (le cadre d'avant).
 * Décision d'Arno du 18/12/2026 (suite) : « sur la fiche du bien, le cadre rouge de l'événement en alerte RESTE quand le bloc est déplié, jusqu'au
 * dernier « Vu » (même règle que l'écran Événements). La règle du 13/12 « déplier = cadre retiré » ne vaut plus, puisque seul « Vu » éteint l'alerte.
 * Rien d'autre ne change. » — la phrase de détail reste dite sur la ligne repliée seulement ; sans la 576, déplié : pas de cadre, comme avant.
 * Routes simulées, tout est « _TEST ».
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown, status = 200) => ({ ok: status < 400, status, json: async () => corps }) as unknown as Response;
const COLLEGUE = 'Essai _TEST COLLÈGUE';
const MESSAGE = 'Événement modifié par un collaborateur';
const alerte = (derniere: string): ResumeNouveautes => ({ commentaires: 1, etapes: 0, auteurs: [COLLEGUE], gestes: ['modification'], derniere, parVu: true });
const ANCIENNE_REGLE: ResumeNouveautes = { commentaires: 1, etapes: 0, auteurs: [COLLEGUE], gestes: ['ajout'] };

const evenement = (id: number, ouvertLe: string, clos: boolean, nouveautesTiers?: ResumeNouveautes) => ({
  id, reference: `GES-2026-0000${id}`, objet: `_TEST événement ${id}`, etat: 'a_traiter', ouvertLe, traiteLe: null,
  closLe: clos ? '2026-12-05T12:00:00+01:00' : null, clos, nbEtapes: 1, derniereEtapeType: null, derniereEtapeLe: null, mongaRefs: [], urgence: 'normale',
  categorie: 'travaux', ouvreur: { sorte: 'utilisateur', cle: 'u11', nom: 'Essai _TEST Créateur' },
  periodes: [{ du: ouvertLe, au: clos ? '2026-12-05T12:00:00+01:00' : null, ouvertLe, ouvertPar: 'x', closLe: null, closPar: null }],
  ...(nouveautesTiers === undefined ? {} : { nouveautesTiers }),
});
/* l'ordre sans alerte (par la dernière ouverture) : 31 (le 15), 33 (le 12), 32 (le 10), 34 (le 1er) ; l'Historique : 41 (20/11), 42 (01/11) */
const EN_ALERTE = [
  evenement(31, '2026-12-15T09:00:00+01:00', false),
  evenement(32, '2026-12-10T09:00:00+01:00', false, alerte('2026-12-17T21:00:00.000Z')),
  evenement(33, '2026-12-12T09:00:00+01:00', false, alerte('2026-12-17T22:00:00.000Z')),
  evenement(34, '2026-12-01T09:00:00+01:00', false),
  evenement(41, '2026-11-20T09:00:00+01:00', true),
  evenement(42, '2026-11-01T09:00:00+01:00', true, alerte('2026-12-16T08:00:00.000Z')),
];

let hote: HTMLDivElement;
let racine: Root;
let evenements: unknown[];
beforeEach(() => {
  oublierLesVisites();
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo'];
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
  evenements = EN_ALERTE;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith('/visite') && init?.method === 'POST') return json({ etat: 'ok', precedente: '2026-12-18T09:00:00.000Z', estCreateur: true, depuis: '2026-12-13T18:00:00.000Z' });
    if (u.startsWith('/api/admin/gestion/biens/evenements')) return json({ etat: 'ok', evenements });
    if (/\/evenements\/\d+\/frise/.test(u)) return json({ etat: 'ok', ouvert: true, ouvertLe: '2026-12-01T09:00:00+01:00', correction: true, evenementReference: 'GES', etapes: [] });
    return json({ etat: 'ok', message: 'Fait.' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const clic = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await attendre(); };
const monter = async () => {
  await act(async () => { racine.render(createElement(EvenementsDuBien, { lotCle: '900', onEvenementCree: vi.fn() } as never)); });
  await attendre();
};
const idDe = (li: Element): number => Number(/_TEST événement (\d+)/.exec(li.querySelector('.evb-objet')?.textContent ?? '')?.[1] ?? 0);
const enCours = (): HTMLElement[] => [...hote.querySelectorAll('ul.evb-liste:not(.evb-liste--histo) > li.evb-item')] as HTMLElement[];
const historique = (): HTMLElement[] => [...hote.querySelectorAll('ul.evb-liste--histo > li.evb-item')] as HTMLElement[];
const li = (id: number): HTMLElement => [...enCours(), ...historique()].find((x) => idDe(x) === id) as HTMLElement;
const message = (id: number) => li(id).querySelector(':scope > [data-alerte-collaborateur]');
const signaler = async (d: ElementsVus) => { await act(async () => { window.dispatchEvent(new CustomEvent(EVENEMENT_ELEMENTS_VUS, { detail: d })); }); };

describe('🔴🔴 la liste des événements de la fiche du bien, vue du créateur : la règle de l’écran Événements', () => {
  it('REMONTÉE EN TÊTE : les événements en cours en alerte passent devant, le plus récemment modifié d’abord ; les autres gardent leur ordre', async () => {
    await monter();
    expect(enCours().map(idDe)).toEqual([33, 32, 31, 34]);
  });

  it('EN BAS DU BLOC, en rouge : « Événement modifié par un collaborateur » — déplié (par défaut) comme replié ; pas sur les autres', async () => {
    await monter();
    for (const id of [33, 32]) {
      expect(li(id).querySelector('.evb-corps, section.fav')).not.toBeNull(); // déplié : sa frise est montée
      expect(message(id)?.textContent).toBe(MESSAGE);
      expect(li(id).lastElementChild).toBe(message(id));
      expect(message(id)?.classList.contains('evb-alerte-collaborateur')).toBe(true);
    }
    for (const id of [31, 34]) expect(message(id)).toBeNull();
    // replié : la phrase de détail d'avant revient (le cadre est déjà là), le message reste EN BAS
    await clic(li(32).querySelector(':scope > .evb-tete'));
    expect(li(32).classList.contains('evb-item--tiers')).toBe(true);
    expect(li(32).querySelector('[data-evb-tiers]')?.textContent).toBe(`1 commentaire modifié par ${COLLEGUE}`);
    expect(li(32).lastElementChild).toBe(message(32));
    // il n'a pas bougé en se repliant
    expect(enCours().map(idDe)).toEqual([33, 32, 31, 34]);
  });

  /* 🔴🔴 Arno (18/12/2026) : « le cadre rouge de l'événement en alerte RESTE quand le bloc est déplié, jusqu'au dernier « Vu » ». */
  it('LE CADRE RESTE DÉPLIÉ : cerclé déplié (par défaut), replié, redéplié ; un « Vu » qui laisse des non vues ne l’éteint pas ; le dernier « Vu », si — déplié', async () => {
    await monter();
    for (const id of [33, 32]) {
      expect(li(id).querySelector(':scope > .evb-tete')?.getAttribute('aria-expanded')).toBe('true');
      expect(li(id).classList.contains('evb-item--tiers')).toBe(true);
      expect(li(id).querySelector(':scope > [data-evb-tiers]')).toBeNull(); // la phrase de détail : sur la ligne repliée seulement, comme avant
    }
    for (const id of [31, 34]) expect(li(id).classList.contains('evb-item--tiers')).toBe(false);
    await clic(li(33).querySelector(':scope > .evb-tete'));   // replier
    expect(li(33).classList.contains('evb-item--tiers')).toBe(true);
    await clic(li(33).querySelector(':scope > .evb-tete'));   // redéplier
    expect(li(33).querySelector(':scope > .evb-tete')?.getAttribute('aria-expanded')).toBe('true');
    expect(li(33).classList.contains('evb-item--tiers')).toBe(true);
    await signaler({ evenementId: 33, nonVues: 1, vuJusqua: null });
    expect(li(33).classList.contains('evb-item--tiers')).toBe(true);
    await signaler({ evenementId: 33, nonVues: 0, vuJusqua: '2026-12-17T22:00:00.000Z' });
    expect(li(33).querySelector(':scope > .evb-tete')?.getAttribute('aria-expanded')).toBe('true');
    expect(li(33).classList.contains('evb-item--tiers')).toBe(false);
    expect(message(33)).toBeNull();
    expect(li(32).classList.contains('evb-item--tiers')).toBe(true); // l'autre, toujours en alerte, garde le sien
  });

  it('EXTINCTION : le dernier « Vu » de sa frise éteint le message, et l’événement reprend sa place ; un « Vu » qui laisse des non vues, non', async () => {
    await monter();
    await signaler({ evenementId: 33, nonVues: 1, vuJusqua: null });
    expect(message(33)?.textContent).toBe(MESSAGE);
    await signaler({ evenementId: 33, nonVues: 0, vuJusqua: '2026-12-17T22:00:00.000Z' });
    expect(message(33)).toBeNull();
    expect(enCours().map(idDe)).toEqual([32, 31, 33, 34]);
    await signaler({ evenementId: 32, nonVues: 0, vuJusqua: '2026-12-17T21:00:00.000Z' });
    expect(enCours().map(idDe)).toEqual([31, 33, 32, 34]);
    expect(hote.querySelectorAll('[data-alerte-collaborateur]')).toHaveLength(0);
  });

  it('L’HISTORIQUE (les clos) : même règle dans sa liste — l’événement en alerte en tête, le message en bas', async () => {
    await monter();
    await clic(hote.querySelector('[data-historique-evenements] .evb-histo-tete'));
    expect(historique().map(idDe)).toEqual([42, 41]);
    expect(li(42).classList.contains('evb-item--tiers')).toBe(true);
    expect(message(42)?.textContent).toBe(MESSAGE);
    expect(li(42).lastElementChild).toBe(message(42));
    expect(message(41)).toBeNull();
    // (Arno, 18/12/2026) déplié, le clos en alerte garde aussi son cadre, jusqu'au dernier « Vu »
    await clic(li(42).querySelector(':scope > .evb-tete'));
    expect(li(42).querySelector(':scope > .evb-tete')?.getAttribute('aria-expanded')).toBe('true');
    expect(li(42).classList.contains('evb-item--tiers')).toBe(true);
    await signaler({ evenementId: 42, nonVues: 0, vuJusqua: '2026-12-16T08:00:00.000Z' });
    expect(li(42).classList.contains('evb-item--tiers')).toBe(false);
  });

  it('LES AUTRES COLLÈGUES (le serveur n’envoie rien) : l’ordre de toujours, aucun message ; SANS LA 576 : le cadre d’avant, sans remontée ni message', async () => {
    evenements = EN_ALERTE.map((e) => ({ ...e, nouveautesTiers: undefined }));
    await monter();
    expect(enCours().map(idDe)).toEqual([31, 33, 32, 34]);
    expect(hote.querySelectorAll('[data-alerte-collaborateur]')).toHaveLength(0);
    act(() => racine.unmount()); racine = createRoot(hote); oublierLesVisites();
    evenements = EN_ALERTE.map((e) => ('nouveautesTiers' in e ? { ...e, nouveautesTiers: ANCIENNE_REGLE } : e));
    await monter();
    expect(enCours().map(idDe)).toEqual([31, 33, 32, 34]);
    expect(hote.querySelectorAll('[data-alerte-collaborateur]')).toHaveLength(0);
    // sans la 576 (la règle de la visite), rien ne change : déplié, pas de cadre
    expect(li(32).querySelector(':scope > .evb-tete')?.getAttribute('aria-expanded')).toBe('true');
    expect(li(32).classList.contains('evb-item--tiers')).toBe(false);
    // le cadre d'avant (la règle de la visite) : sur le clos replié, jamais ouvert — sans message ; l'Historique garde son ordre
    await clic(hote.querySelector('[data-historique-evenements] .evb-histo-tete'));
    expect(historique().map(idDe)).toEqual([41, 42]);
    expect(li(42).classList.contains('evb-item--tiers')).toBe(true);
    expect(message(42)).toBeNull();
  });

  it('la feuille : le message est rouge, gras, et passe à la ligne au téléphone ; l’en-tête replié ne recouvre plus la ligne qui le suit', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/gestion/EvenementsDuBien.tsx', 'utf8');
    expect(src).toMatch(/\.evb-alerte-collaborateur\{[^}]*color:var\(--color-svv-red\);font-weight:700;[^}]*overflow-wrap:anywhere\}/);
    // défaut existant (vu à l'écran le 18/12/2026) : replié, l'en-tête descend de 12 px pour remplir le bas du bloc, et recouvrait la phrase rouge
    expect(src).toContain('.evb-item > .evb-tete[aria-expanded="false"]{margin-bottom:-12px;border-radius:11px}');
    expect(src).toContain('.evb-item > .evb-tete[aria-expanded="false"]:not(:last-child){margin-bottom:0}');
  });
});

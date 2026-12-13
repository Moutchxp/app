// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EvenementsDuBien } from './EvenementsDuBien';

/**
 * ══ 🔴🔴 (Arno, 13/12/2026) ROUVRIR UN ÉVÉNEMENT DE L'HISTORIQUE : IL PASSE EN TÊTE DES « ÉVÉNEMENT(S) EN COURS » ═══════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « Et ensuite on a tout le loisir de cliquer sur l'une de ces lignes pour la déployer si on le souhaite
 * et rouvrir un événement si on le souhaite également. Dans ce dernier cas, cette ligne remonte dans la catégorie "Événement(s) en
 * cours" en première position, puisqu'il s'agit du nouvel événement le plus récent. »
 *
 * Le VRAI bloc, routes simulées (rien n'est écrit, tout est « _TEST ») :
 *   · « Rouvrir » : le geste d'avant — même confirmation, même carte « Réouverture » (datée du jour par la route) ;
 *   · l'événement QUITTE l'Historique et arrive EN TÊTE des en cours, DÉPLIÉ avec sa frise ; les deux compteurs suivent, sans recharger ;
 *   · l'ordre des en cours : la DERNIÈRE ouverture ou réouverture (jamais rouvert : l'ouverture, l'ordre d'avant) — `ordreDesEnCours` ;
 *   · clos de nouveau plus tard, il revient dans l'Historique REPLIÉ, comme tout événement qui y entre.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;

const EVT = (id: number, objet: string, ouvertLe: string, periodes: { du: string; au: string | null; ouvertLe?: string }[]) => ({
  id, reference: `GES-2026-0000${id}`, objet, etat: 'a_traiter', ouvertLe, traiteLe: null, closLe: periodes[periodes.length - 1].au,
  clos: periodes[periodes.length - 1].au !== null, nbEtapes: 1, derniereEtapeType: null, derniereEtapeLe: null, mongaRefs: [], urgence: null,
  categorie: 'travaux', periodes,
});
/* trois en cours, jamais rouverts (ouverts le 10/12, le 20/11, le 01/10) ; deux clos (le plus ancien de tous : ouvert en mars) */
const E1 = EVT(31, '_TEST en cours 1', '2026-12-10T17:56:37+01:00', [{ du: '2026-12-10T17:56:37+01:00', au: null }]);
const E2 = EVT(32, '_TEST en cours 2', '2026-11-20T09:00:00+01:00', [{ du: '2026-11-20T09:00:00+01:00', au: null }]);
const E3 = EVT(33, '_TEST en cours 3', '2026-10-01T09:00:00+02:00', [{ du: '2026-10-01T09:00:00+02:00', au: null }]);
const PERIODE_C1 = { du: '2026-03-01T09:00:00+01:00', au: '2026-04-02T12:00:00+02:00', ouvertLe: '2026-03-01T09:00:00+01:00' };
const C1 = EVT(21, '_TEST clos 1 — ouvert en mars', '2026-03-01T09:00:00+01:00', [PERIODE_C1]);
const C2 = EVT(22, '_TEST clos 2 — ouvert en septembre', '2026-09-01T09:00:00+02:00', [{ du: '2026-09-01T09:00:00+02:00', au: '2026-09-30T12:00:00+02:00' }]);
/* C1 ROUVERT : la carte « Réouverture » datée du jour (midi), le geste à 15 h 42 */
const REOUVERTURE = { du: '2026-12-13T12:00:00+01:00', au: null, ouvertLe: '2026-12-13T15:42:00+01:00' };
const C1_ROUVERT = { ...EVT(21, C1.objet, C1.ouvertLe, [PERIODE_C1, REOUVERTURE]) };

let hote: HTMLDivElement;
let racine: Root;
let evenements: unknown[];
let appels: { url: string; init?: RequestInit }[];
/** Chaque `scrollIntoView` : l'élément et ses options (les poses de la FICHE sont celles faites sur un bloc `li.evb-item`). */
let poses: { el: Element; o: unknown }[];
beforeEach(() => {
  hote = document.createElement('div'); hote.className = 'svv-adm-root'; document.body.appendChild(hote); racine = createRoot(hote);
  evenements = [E1, E2, E3, C1, C2]; appels = []; poses = [];
  Element.prototype.scrollIntoView = vi.fn(function (this: Element, o?: unknown) { poses.push({ el: this, o }); }) as unknown as typeof Element.prototype.scrollIntoView;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    appels.push({ url: u, init });
    if (u.startsWith('/api/admin/gestion/biens/evenements')) return json({ etat: 'ok', evenements });
    if (u.endsWith('/frise') && init?.method === 'POST') return json({ etat: 'ok', message: 'Carte posée.', etatEvenement: 'en_cours' });
    if (u.includes('/frise')) return json({ etat: 'ok', ouvert: true, ouvertLe: '2026-10-01T09:00:00+02:00', etapes: [] });
    return json({ etat: 'ok' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const monter = async (props: Record<string, unknown> = {}) => {
  await act(async () => { racine.render(createElement(EvenementsDuBien, { lotCle: '9990774', onEvenementCree: vi.fn(), ...props } as never)); });
  await attendre();
};
const clic = async (el: Element | null) => { if (!el) throw new Error('élément absent'); await act(async () => { (el as HTMLElement).click(); }); await attendre(); };
const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const enCours = () => [...hote.querySelectorAll('section.evb > .evb-liste > li.evb-item')] as HTMLElement[];
const refsEnCours = () => enCours().map((li) => li.querySelector('.evb-ref')?.textContent);
const repli = () => q('[data-historique-evenements] .evb-histo-tete') as HTMLButtonElement;
const lectures = () => appels.filter((a) => a.url.startsWith('/api/admin/gestion/biens/evenements')).length;
const posesSurUnBloc = () => poses.filter((p) => p.el.matches('li.evb-item')).map((p) => [p.el, JSON.stringify(p.o)]);
/** Le geste d'Arno : ouvrir le repli, déplier la ligne de C1, « Rouvrir », puis confirmer — la route rend alors C1 rouvert. */
const rouvrirC1 = async () => {
  await clic(repli());
  await clic(q(`[data-evenement-historique="${C1.id}"] > .evb-tete`));
  await clic(q(`[data-rouvrir="${C1.id}"]`));
  expect(q('.mis-boite')?.textContent).toContain('Une nouvelle période commencera aujourd’hui.');   // la même confirmation qu'avant
  evenements = [E1, E2, E3, C1_ROUVERT, C2];
  await clic(q('[data-confirmer-rouvrir]'));
};

describe('🔴🔴 rouvert, il passe EN TÊTE des « Événement(s) en cours » (Arno, 13/12/2026)', () => {
  it('à l’arrivée, rien ne change : les en cours dans l’ordre d’ouverture, du plus récent au plus ancien', async () => {
    await monter();
    expect(refsEnCours()).toEqual([E1.reference, E2.reference, E3.reference]);
    expect(q('#evb-titre')?.textContent).toBe('Événement(s) en cours 3');
    expect(repli().textContent).toBe('▶Historique des événements (2)');
  });

  it('« Rouvrir » : la même carte « Réouverture » ; il QUITTE l’Historique et arrive EN TÊTE, DÉPLIÉ avec sa frise ; les deux compteurs suivent, sans recharger', async () => {
    await monter();
    const titre = q('#evb-titre');
    const avant = lectures();
    await rouvrirC1();
    /* le geste d'avant, et lui seul : une carte « Réouverture » par la route de la frise (datée du jour par la route) */
    const posts = appels.filter((a) => a.init?.method === 'POST' && a.url.endsWith('/frise'));
    expect(posts.map((p) => p.url)).toEqual([`/api/admin/gestion/evenements/${C1.id}/frise`]);
    expect(JSON.parse(String(posts[0].init?.body))).toMatchObject({ type: 'reouverture' });
    /* EN TÊTE des en cours — « puisqu'il s'agit du nouvel événement le plus récent » — et les autres gardent leur ordre */
    expect(refsEnCours()).toEqual([C1.reference, E1.reference, E2.reference, E3.reference]);
    /* déplié, avec SA frise (celle des en cours : on peut y écrire, elle n'est pas en lecture seule) */
    const tete = enCours()[0];
    expect(tete.querySelector(':scope > .evb-tete')?.getAttribute('aria-expanded')).toBe('true');
    expect(tete.querySelector('section.fav')).not.toBeNull();
    expect(tete.querySelector('section.fav')?.getAttribute('data-lecture-seule')).toBeNull();
    expect(appels.some((a) => a.url === `/api/admin/gestion/evenements/${C1.id}/frise` && a.init?.method !== 'POST')).toBe(true);
    /* les deux compteurs : 4 en cours, 1 clos ; C1 n'est plus dans l'Historique */
    expect(q('#evb-titre')?.textContent).toBe('Événement(s) en cours 4');
    expect(repli().textContent).toBe('▶Historique des événements (1)');
    expect(q(`[data-evenement-historique="${C1.id}"]`)).toBeNull();
    expect([...hote.querySelectorAll('[data-evenement-historique]')].map((l) => l.getAttribute('data-evenement-historique'))).toEqual([String(C2.id)]);
    /* sans recharger : le bloc s'est relu UNE fois, et c'est le même bloc (son titre est le même nœud) */
    expect(lectures()).toBe(avant + 1);
    expect(q('#evb-titre')).toBe(titre);
  });

  it('un événement rouvert LA VEILLE est rangé à sa réouverture : devant un événement ouvert avant elle, même s’il fut ouvert bien plus tôt', async () => {
    /* E1 (ouvert le 10/12) avait été rouvert : sa réouverture du 12/12 le range, devant un événement ouvert le 11/12 */
    const E4 = EVT(34, '_TEST ouvert le 11/12', '2026-12-11T10:00:00+01:00', [{ du: '2026-12-11T10:00:00+01:00', au: null }]);
    const E1_ROUVERT_LA_VEILLE = EVT(31, E1.objet, '2026-01-05T09:00:00+01:00', [
      { du: '2026-01-05T09:00:00+01:00', au: '2026-02-01T12:00:00+01:00' }, { du: '2026-12-12T12:00:00+01:00', au: null, ouvertLe: '2026-12-12T11:00:00+01:00' }]);
    evenements = [E4, E1_ROUVERT_LA_VEILLE, E2, E3, C1, C2];
    await monter();
    expect(refsEnCours()).toEqual([E1.reference, E4.reference, E2.reference, E3.reference]);
  });

  it('clos de nouveau plus tard, il revient dans l’Historique REPLIÉ — il y a oublié son état déplié', async () => {
    await monter({ signalRelire: 0 });
    await rouvrirC1();
    expect(refsEnCours()[0]).toBe(C1.reference);
    /* plus tard, C1 est clos de nouveau (une carte « Clôture » sur sa frise) : le bloc se relit */
    evenements = [E1, E2, E3, EVT(21, C1.objet, C1.ouvertLe, [PERIODE_C1, { ...REOUVERTURE, au: '2026-12-14T12:00:00+01:00' }]), C2];
    await monter({ signalRelire: 1 });
    expect(refsEnCours()).toEqual([E1.reference, E2.reference, E3.reference]);
    expect(repli().getAttribute('aria-expanded')).toBe('true');                  // le repli ouvert à la main le reste
    const ligne = q(`[data-evenement-historique="${C1.id}"]`)!;
    expect(ligne.querySelector(':scope > .evb-tete')?.getAttribute('aria-expanded')).toBe('false');
    expect(ligne.querySelector('section.fav')).toBeNull();
  });

  it('une réouverture REFUSÉE ne change rien : ni l’ordre, ni les compteurs, ni la ligne dépliée de l’Historique', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url);
      appels.push({ url: u, init });
      if (u.startsWith('/api/admin/gestion/biens/evenements')) return json({ etat: 'ok', evenements });
      if (u.endsWith('/frise') && init?.method === 'POST') return ({ ok: false, status: 409, json: async () => ({ etat: 'refus', erreur: '_TEST refus' }) }) as unknown as Response;
      if (u.includes('/frise')) return json({ etat: 'ok', ouvert: true, ouvertLe: '2026-10-01T09:00:00+02:00', etapes: [] });
      return json({ etat: 'ok' });
    }));
    await monter();
    await clic(repli());
    await clic(q(`[data-evenement-historique="${C1.id}"] > .evb-tete`));
    await clic(q(`[data-rouvrir="${C1.id}"]`));
    await clic(q('[data-confirmer-rouvrir]'));
    expect(refsEnCours()).toEqual([E1.reference, E2.reference, E3.reference]);
    expect(q('#evb-titre')?.textContent).toBe('Événement(s) en cours 3');
    expect(repli().textContent).toBe('▶Historique des événements (2)');
    expect(q(`[data-evenement-historique="${C1.id}"] > .evb-tete`)?.getAttribute('aria-expanded')).toBe('true');
    expect(posesSurUnBloc()).toEqual([]);                                     // et la fiche ne se pose nulle part
  });
});

/* ══ 🔴🔴 (Arno, 13/12/2026, réponse sur le lot) « la fiche se pose sur l'événement rouvert avec son TITRE visible à 72 px, exactement
   comme après la création d'un événement ». ═══════════════════════════════════════════════════════════════════════════════════════ */
describe('🔴🔴 après « Rouvrir », la fiche se pose sur l’événement rouvert, titre visible à 72 px — comme après une création', () => {
  it('UNE pose, sur le bloc rouvert, en tête des en cours : `block: start`, sans animation — la pose d’un événement créé', async () => {
    await monter();
    poses = [];
    await rouvrirC1();
    expect(enCours()[0].querySelector('.evb-ref')?.textContent).toBe(C1.reference);
    expect(posesSurUnBloc()).toEqual([[enCours()[0], '{"block":"start"}']]);
  });

  it('les 72 px : la marge du bloc (`scroll-margin-top`), la même que pour un événement créé ou visé', async () => {
    await monter();
    const feuille = (hote.querySelector('.evb style')?.textContent ?? '').replace(/\s+/g, ' ');
    expect(feuille).toMatch(/\.evb-item\{[^}]*scroll-margin-top:72px\}/);
  });

  it('rouvert une SECONDE fois (clos entre-temps), la fiche s’y pose de nouveau — une pose par réouverture', async () => {
    await monter({ signalRelire: 0 });
    await rouvrirC1();
    /* clos de nouveau (une carte « Clôture ») : le bloc se relit, C1 revient replié dans l'Historique, le repli resté ouvert */
    const FERME = { ...REOUVERTURE, au: '2026-12-14T12:00:00+01:00' };
    evenements = [E1, E2, E3, EVT(21, C1.objet, C1.ouvertLe, [PERIODE_C1, FERME]), C2];
    await monter({ signalRelire: 1 });
    expect(posesSurUnBloc()).toHaveLength(1);                                 // relire le bloc ne pose rien de plus
    poses = [];
    await clic(q(`[data-evenement-historique="${C1.id}"] > .evb-tete`));
    await clic(q(`[data-rouvrir="${C1.id}"]`));
    evenements = [E1, E2, E3, EVT(21, C1.objet, C1.ouvertLe, [PERIODE_C1, FERME, { du: '2026-12-15T12:00:00+01:00', au: null, ouvertLe: '2026-12-15T09:30:00+01:00' }]), C2];
    await clic(q('[data-confirmer-rouvrir]'));
    expect(refsEnCours()[0]).toBe(C1.reference);
    expect(posesSurUnBloc()).toEqual([[enCours()[0], '{"block":"start"}']]);
  });

  it('🔴 la pose ATTEND la relecture : tant que la liste n’est pas relue, rien ne bouge — jamais sur la ligne de l’Historique', async () => {
    /* comme dans le navigateur : la route de la frise répond, puis la relecture de la liste prend son temps */
    const attente: { relire: ((r: Response) => void) | null; apresPost: boolean } = { relire: null, apresPost: false };
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url);
      appels.push({ url: u, init });
      if (u.startsWith('/api/admin/gestion/biens/evenements')) {
        if (!attente.apresPost) return json({ etat: 'ok', evenements });
        return new Promise<Response>((r) => { attente.relire = r; });
      }
      if (u.endsWith('/frise') && init?.method === 'POST') { attente.apresPost = true; return json({ etat: 'ok', message: 'Carte posée.', etatEvenement: 'en_cours' }); }
      if (u.includes('/frise')) return json({ etat: 'ok', ouvert: true, ouvertLe: '2026-10-01T09:00:00+02:00', etapes: [] });
      return json({ etat: 'ok' });
    }));
    await monter();
    await clic(repli());
    await clic(q(`[data-evenement-historique="${C1.id}"] > .evb-tete`));
    await clic(q(`[data-rouvrir="${C1.id}"]`));
    poses = [];
    await clic(q('[data-confirmer-rouvrir]'));
    expect(attente.relire).not.toBeNull();                                     // la relecture est partie, pas encore revenue
    expect(posesSurUnBloc()).toEqual([]);                                      // rien ne bouge — surtout pas la ligne de l'Historique
    await act(async () => { attente.relire?.(json({ etat: 'ok', evenements: [E1, E2, E3, C1_ROUVERT, C2] })); });
    await attendre();
    expect(refsEnCours()[0]).toBe(C1.reference);
    expect(posesSurUnBloc()).toEqual([[enCours()[0], '{"block":"start"}']]);
  });

  it('sans réouverture, la fiche ne se pose nulle part : ni à l’arrivée, ni quand le bloc se relit', async () => {
    await monter({ signalRelire: 0 });
    await monter({ signalRelire: 1 });
    expect(posesSurUnBloc()).toEqual([]);
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { EvenementsDuBien } from './EvenementsDuBien';
import { CarteVive } from './CarteVive';
import { oublierLesVisites } from './visiteEvenement';
import type { CarteEvenement } from '../../../../lib/gestion/fileRepo';
import type { ResumeNouveautes } from '../../../../lib/gestion/nouveautesCollegues';

/**
 * ══ 🔴🔴 POINT 1 — LA LIGNE D'UN ÉVÉNEMENT ENRICHI PAR DES COLLÈGUES (Arno, 13/12/2026) ════════════════════════════════════════════════
 *
 * « Lorsqu'un événement ouvert par un collègue est enrichi d'un commentaire ou d'un carré d'étape par un autre collègue, la ligne d'événement
 * est cerclée de rouge et un message à l'intérieur, en rouge, indique qu'un ou plusieurs commentaires ont été ajoutés par d'autres collègues. »
 * Partout où la ligne s'affiche : écrans Événements et partagé (la carte), liste de la fiche du bien (en cours et historique). Le serveur ne
 * l'envoie qu'au créateur (`nouveautesColleguesRepo`) ; ici, l'écran : le cadre (distinct de la sélection), la phrase, l'extinction une fois la
 * fiche de l'événement ouverte. Routes simulées, tout est « _TEST ».
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;

const UN: ResumeNouveautes = { commentaires: 2, etapes: 1, auteurs: ['Alexandra DA SILVA'], gestes: ['ajout'] };
const DEUX: ResumeNouveautes = { commentaires: 1, etapes: 0, auteurs: ['Alexandra DA SILVA', 'Cédric MARTIN'], gestes: ['ajout', 'modification'] };
const EVT = (id: number, clos: boolean, nouveautesTiers?: ResumeNouveautes) => ({
  id, reference: `GES-2026-0000${id}`, objet: `_TEST événement ${id}`, etat: 'a_traiter', ouvertLe: '2026-12-01T09:00:00+01:00', traiteLe: null,
  closLe: clos ? '2026-12-05T12:00:00+01:00' : null, clos, nbEtapes: 1, derniereEtapeType: null, derniereEtapeLe: null, mongaRefs: [], urgence: 'normale',
  categorie: 'travaux', ouvreur: { sorte: 'utilisateur', cle: 'u2', nom: '_TEST Créateur' },
  periodes: [{ du: '2026-12-01T09:00:00+01:00', au: clos ? '2026-12-05T12:00:00+01:00' : null, ouvertLe: '2026-12-01T09:00:00+01:00', ouvertPar: 'x', closLe: null, closPar: null }],
  ...(nouveautesTiers === undefined ? {} : { nouveautesTiers }),
});

let hote: HTMLDivElement;
let racine: Root;
let evenements: unknown[];
let visites: string[];
beforeEach(() => {
  oublierLesVisites();
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  visites = [];
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo'];
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith('/api/admin/gestion/biens/evenements')) return json({ etat: 'ok', evenements });
    const v = /\/evenements\/(\d+)\/visite$/.exec(u);
    if (v && init?.method === 'POST') { visites.push(v[1]); return json({ etat: 'ok', precedente: null, estCreateur: true, depuis: '2026-12-13T18:00:00.000Z' }); }
    if ((init?.method ?? 'GET') !== 'GET') return json({ ok: true, etat: 'ok' });
    if (/\/evenements\/\d+\/frise/.test(u)) return json({ etat: 'ok', ouvert: true, ouvertLe: '2026-12-01T09:00:00+01:00', correction: true, evenementReference: 'GES', etapes: [] });
    return json({ etat: 'ok' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const monter = async () => {
  await act(async () => { racine.render(createElement(EvenementsDuBien, { lotCle: '900', onEvenementCree: vi.fn() } as never)); });
  await attendre();
};
const clic = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await attendre(); };
const itemDe = (id: number): HTMLElement => (hote.querySelector(`[data-evenement-historique="${id}"]`)
  ?? [...hote.querySelectorAll('li.evb-item')].find((li) => li.textContent?.includes(`_TEST événement ${id}`))) as HTMLElement;
const message = (id: number) => itemDe(id)?.querySelector(':scope > [data-evb-tiers]');

describe('🔴🔴 la liste de la fiche du bien', () => {
  it('un événement en cours arrive DÉPLIÉ — sa fiche est ouverte, la visite part : pas de cadre, même replié ensuite', async () => {
    evenements = [EVT(40, false, UN), EVT(41, false)];
    await monter();
    // les en cours arrivent dépliés (leur frise s'affiche : c'est la fiche ouverte) — on replie le premier comme on le ferait
    await clic(itemDe(40).querySelector(':scope > .evb-tete'));
    expect(itemDe(40).classList.contains('evb-item--tiers')).toBe(false);   // la fiche a été ouverte (visite) : éteint
    expect([...visites].sort()).toEqual(['40', '41']);
  });

  it('ouvrir la fiche de l’événement (son bloc déplié, sa frise affichée) enregistre la visite, UNE fois par page ; le cadre s’éteint', async () => {
    evenements = [EVT(21, true, UN)];
    await monter();
    await clic(hote.querySelector('[data-historique-evenements] .evb-histo-tete'));
    expect(itemDe(21).classList.contains('evb-item--tiers')).toBe(true);
    expect(message(21)?.textContent).toBe('2 commentaires et 1 étape ajoutés par Alexandra DA SILVA');
    expect(visites).toEqual([]);
    await clic(itemDe(21).querySelector(':scope > .evb-tete'));   // déplier : la frise s'affiche, la visite part
    expect(visites).toEqual(['21']);
    expect(itemDe(21).classList.contains('evb-item--tiers')).toBe(false);
    await clic(itemDe(21).querySelector(':scope > .evb-tete'));   // replier : plus de cadre ni de phrase
    expect(itemDe(21).classList.contains('evb-item--tiers')).toBe(false);
    expect(message(21)).toBeNull();
    await clic(itemDe(21).querySelector(':scope > .evb-tete'));   // redéplier : pas de seconde visite dans la page
    expect(visites).toEqual(['21']);
  });

  it('plusieurs auteurs : « … par 2 collègues », leurs noms au survol ET lus à voix haute', async () => {
    evenements = [EVT(22, true, DEUX)];
    await monter();
    await clic(hote.querySelector('[data-historique-evenements] .evb-histo-tete'));
    const m = message(22) as HTMLElement;
    expect(m.getAttribute('title')).toBe('Alexandra DA SILVA, Cédric MARTIN');
    expect(m.textContent).toBe('1 commentaire ajouté ou modifié par 2 collègues : Alexandra DA SILVA, Cédric MARTIN');
    expect(m.querySelector('.evb-sr')?.textContent).toBe(' : Alexandra DA SILVA, Cédric MARTIN');
  });

  it('rien de non vu (ou pas le créateur : le serveur n’envoie rien) : ni cadre ni phrase', async () => {
    evenements = [EVT(23, true)];
    await monter();
    await clic(hote.querySelector('[data-historique-evenements] .evb-histo-tete'));
    expect(itemDe(23).classList.contains('evb-item--tiers')).toBe(false);
    expect(message(23)).toBeNull();
  });

  it('le cadre : un contour ROUGE EXTÉRIEUR de 3 px — distinct de tout cadre intérieur', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/gestion/EvenementsDuBien.tsx', 'utf8');
    expect(src).toContain('.evb-item--tiers{outline:3px solid var(--color-svv-red);outline-offset:2px}');
    expect(src).toMatch(/\.evb-tiers\{[^}]*color:var\(--color-svv-red\)/);
  });
});

const CARTE: CarteEvenement = {
  evenementId: 52, reference: 'GES-2026-000026', objet: '_TEST Intervention lave-linge', demandeur: null,
  adresseLibre: null, etat: 'a_traiter', ouvertLe: '2026-11-07T13:28:34Z', dernierEchangeLe: null, nbFils: 1, nbMailsDeplaces: 0,
  attend: false, derniereEtape: null, derniereEtapeMonga: null, mongaMajLe: null, vuLe: null, mongaRefs: [],
  categorie: null, urgence: null, nbRecusNonLus: 0, nouveauteLe: null,
  bien: { cle: '1', adresse: '33 rue _TEST', commune: 'PUTEAUX', proprietaire: null, locataire: null }, nbBiens: 1,
} as CarteEvenement;
const rendreCarte = async (c: CarteEvenement) => {
  await act(async () => {
    racine.render(createElement(CarteVive, { carte: c, maintenant: new Date('2026-12-14T09:00:00Z'), onOuvrirBien: () => {}, onGeste: () => {} }));
  });
  await attendre();
};
const carte = () => hote.querySelector('li.gst-item') as HTMLElement;

describe('🔴🔴 la carte des écrans Événements et partagé', () => {
  it('cerclée de rouge (contour extérieur, PAS la sélection ni l’encadré « à valider ») ; la phrase rouge sous le titre', async () => {
    await rendreCarte({ ...CARTE, nouveautesTiers: UN });
    expect(carte().classList.contains('gst-item--tiers')).toBe(true);
    expect(carte().classList.contains('gst-item--vise')).toBe(false);
    expect(carte().classList.contains('gst-item--monga')).toBe(false);
    expect(carte().querySelector('[data-tiers]')?.textContent).toBe('2 commentaires et 1 étape ajoutés par Alexandra DA SILVA');
  });
  it('sans nouveauté : rien ne change', async () => {
    await rendreCarte(CARTE);
    expect(carte().classList.contains('gst-item--tiers')).toBe(false);
    expect(carte().querySelector('[data-tiers]')).toBeNull();
  });
  it('la fiche de l’événement ouverte dans la page (visite) : le cercle s’éteint ; une NOUVELLE nouveauté le rallume', async () => {
    await rendreCarte({ ...CARTE, nouveautesTiers: UN });
    await act(async () => { window.dispatchEvent(new CustomEvent('svv:evenement-visite', { detail: { evenementId: 52 } })); });
    expect(carte().classList.contains('gst-item--tiers')).toBe(false);
    await rendreCarte({ ...CARTE, nouveautesTiers: { ...UN, commentaires: 3 } });
    expect(carte().classList.contains('gst-item--tiers')).toBe(true);
  });
  it('les feuilles : le contour extérieur de 3 px ; la sélection et « à valider » restent des traits intérieurs de 2 px', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8');
    expect(src).toContain('.gst-item--tiers{outline:3px solid var(--color-svv-red);outline-offset:2px}');
    expect(src).toContain('.gst-item--vise{box-shadow:inset 0 0 0 2px var(--color-svv-red);scroll-margin:24px 0}');
  });
});

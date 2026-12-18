// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { FriseAvancement } from './FriseAvancement';
import { EvenementsDuBien } from './EvenementsDuBien';
import { CarteVive } from './CarteVive';
import { EVENEMENT_ELEMENTS_VUS, oublierLesVisites, type ElementsVus } from './visiteEvenement';
import type { CarteEvenement } from '../../../../lib/gestion/fileRepo';
import type { NouveautesFrise, ResumeNouveautes } from '../../../../lib/gestion/nouveautesCollegues';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026, migration 576) L'ALERTE DU CRÉATEUR QUAND UN COLLABORATEUR MODIFIE SON ÉVÉNEMENT — À L'ÉCRAN ═══════════════════════════════
 *
 * « Liste des événements, VUE DU CRÉATEUR SEULEMENT : bloc entouré de rouge, remonté en tête de liste […], et en bas du bloc un message en rouge
 * « Événement modifié par un collaborateur ». » — « Fiche de l'événement ouverte par le créateur : comportement actuel conservé […]. NOUVEAU : un bouton
 * « Vu » sur chacun de ces éléments ; un clic retire le cercle de cet élément et décrémente « Non vues (N) ». Pas de bouton « tout marquer vu ». » —
 * « Quand tous les éléments sont vus : « Non vues (0) » repasse en trame blanche, le cadre rouge et le message disparaissent de la liste ».
 * Décision d'Arno du 18/12/2026 : « le bouton « Vu » apparaît aussi en mode « Toutes les modifications tiers », sur les éléments pas encore vus ».
 * Routes simulées, tout est « _TEST ». La règle en base (déclencheur, créateur exclu, réapparition) : `nouveautesColleguesVu.itest.ts`.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown, status = 200) => ({ ok: status < 400, status, json: async () => corps }) as unknown as Response;

type Etape = Record<string, unknown>;
const element = (id: number, type: string, texte: string | null): Etape => ({
  id, reference: null, type, survenuLe: '2026-12-10 18:30:00', heureConnue: false, jourConnu: true, heureFin: null, numero: null, rang: null,
  montantCents: null, texte, auteur: null, source: 'manuelle', certitude: 'fiable', statut: 'vif', messageId: null, aEuUnMail: false, filId: null,
  pieceNom: null, creeParLibelle: 'essai.collegue@exemple.test', creeLe: '2026-12-13 20:00:00', titre: null, rangDevis: null, rangPose: id, poseChoisie: false,
});
const COLLEGUE = 'Essai _TEST COLLÈGUE';
const NOUVEAUTES: NouveautesFrise = {
  depuis: '2026-12-13T18:00:00.000Z',
  actions: {
    101: [{ geste: 'ajout', par: COLLEGUE, le: '2026-12-17T20:00:00.000Z', version: 'ajout' }],                 // non vue
    102: [{ geste: 'ajout', par: COLLEGUE, le: '2026-12-16T10:00:00.000Z', version: 'ajout' }],                 // vue (son « Vu »)
    201: [{ geste: 'ajout', par: COLLEGUE, le: '2026-12-15T10:00:00.000Z', version: 'ajout' },
      { geste: 'modification', par: COLLEGUE, le: '2026-12-17T21:00:00.000Z', version: 'm77' }],                // vue, puis MODIFIÉE : non vue
  },
  parVu: { seuil: '2026-12-14T00:00:00.000Z', vus: { 102: '2026-12-16T10:00:00.000Z', 201: '2026-12-15T10:00:00.000Z' } },
};

let hote: HTMLDivElement;
let racine: Root;
let nouveautes: NouveautesFrise | null;
let envoisVu: { etapeId: unknown; version: unknown }[];
let refusVu: string | null;
let signaux: ElementsVus[];
const surSignal = (e: Event): void => { signaux.push((e as CustomEvent<ElementsVus>).detail); };
beforeEach(() => {
  oublierLesVisites();
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo'];
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
  nouveautes = NOUVEAUTES; envoisVu = []; refusVu = null; signaux = [];
  window.addEventListener(EVENEMENT_ELEMENTS_VUS, surSignal);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    // la visite rend une visite PRÉCÉDENTE postérieure à tout : sous la règle du « Vu », elle ne doit RIEN éteindre
    if (u.endsWith('/visite') && init?.method === 'POST') return json({ etat: 'ok', precedente: '2026-12-18T09:00:00.000Z', estCreateur: true, depuis: NOUVEAUTES.depuis });
    if (u.endsWith('/vu') && init?.method === 'POST') {
      const corps = JSON.parse(String(init.body)) as { etapeId: number; version: string };
      envoisVu.push(corps);
      if (refusVu !== null) return json({ etat: 'refus', motif: refusVu }, 403);
      const a = NOUVEAUTES.actions[String(corps.etapeId)]?.find((x) => x.version === corps.version);
      return json({ etat: 'ok', etapeId: corps.etapeId, version: corps.version, jusqua: a?.le });
    }
    if (u.startsWith('/api/admin/gestion/biens/evenements')) return json({ etat: 'ok', evenements });
    if (/\/evenements\/\d+\/frise/.test(u) && u.includes('/60/')) {
      return json({
        etat: 'ok', ouvert: true, ouvertLe: '2026-12-10T17:56:37+01:00', correction: true, evenementReference: 'GES-2026-000060',
        etapes: [element(101, 'note', '_TEST note de la collègue'), element(102, 'note', '_TEST note déjà vue'), element(201, 'devis_recu', '_TEST devis modifié')],
        ...(nouveautes === null ? {} : { nouveautes }),
      });
    }
    if (/\/evenements\/\d+\/frise/.test(u)) return json({ etat: 'ok', ouvert: true, ouvertLe: '2026-12-01T09:00:00+01:00', correction: true, evenementReference: 'GES', etapes: [] });
    return json({ etat: 'ok', message: 'Fait.' });
  }));
});
afterEach(() => {
  window.removeEventListener(EVENEMENT_ELEMENTS_VUS, surSignal);
  act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks();
});

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const monterFrise = async () => { await act(async () => { racine.render(createElement(FriseAvancement, { evenementId: 60 })); }); await attendre(); };
const clic = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await attendre(); };
const point = (id: number) => hote.querySelector(`.fav-point[data-carte="${id}"]`) as HTMLButtonElement;
const carre = (id: number) => hote.querySelector(`li.fav-el--carre[data-carte="${id}"] .fav-carre`) as HTMLElement;
const nonVues = () => hote.querySelector('[data-mode-nouveautes="non_vues"]') as HTMLButtonElement;
const vuSousLeCarre = (id: number) => hote.querySelector(`li.fav-el--carre[data-carte="${id}"] [data-vu-place="carre"] [data-vu-element="${id}"]`);

describe('🔴🔴 la fiche de l’événement ouverte par le créateur : « Vu » élément par élément', () => {
  it('« Non vues » par défaut ; la visite ne vaut plus « vu » : la note non vue et le carré MODIFIÉ après son « Vu » restent cerclés ; la note vue, non', async () => {
    await monterFrise();
    expect(nonVues().getAttribute('aria-checked')).toBe('true');
    expect(nonVues().textContent).toBe('Non vues (2)');
    expect(point(101).classList.contains('fav-point--tiers')).toBe(true);
    expect(point(102).classList.contains('fav-point--tiers')).toBe(false);
    expect(carre(201).classList.contains('fav-carre--tiers')).toBe(true);
    expect(carre(201).closest('li')?.querySelector('[data-mention-tiers]')?.textContent).toBe(`modifié par ${COLLEGUE}`);
    expect(hote.querySelector('[data-mode-nouveautes="toutes"]')?.textContent).toBe('Toutes les modifications tiers (3)');
    expect(nonVues().classList.contains('fav-nouv-btn--zero')).toBe(false);
    // la liste est prévenue de ce qui reste à voir
    expect(signaux.at(-1)).toEqual({ evenementId: 60, nonVues: 2, vuJusqua: null });
  });

  it('« Vu » sous le carré : la version MONTRÉE (la modification) est envoyée ; le cercle de CET élément s’éteint, « Non vues (1) »', async () => {
    await monterFrise();
    const b = vuSousLeCarre(201);
    expect(b?.textContent).toBe(`Vu — Marquer comme vu : modifié par ${COLLEGUE} le 17/12 à 22h00`);
    await clic(b);
    expect(envoisVu).toEqual([{ etapeId: 201, version: 'm77' }]);
    expect(carre(201).classList.contains('fav-carre--tiers')).toBe(false);
    expect(carre(201).closest('li')?.querySelector('[data-mention-tiers]')).toBeNull();
    expect(vuSousLeCarre(201)).toBeNull();
    expect(point(101).classList.contains('fav-point--tiers')).toBe(true);
    expect(nonVues().textContent).toBe('Non vues (1)');
    expect(signaux.at(-1)).toEqual({ evenementId: 60, nonVues: 1, vuJusqua: null });
  });

  it('un point : « Vu » dans sa fenêtre ÉPINGLÉE (jamais dans celle du survol, qui ne se clique pas) ; au dernier, « Non vues (0) » en trame blanche et la liste apprend que tout est vu', async () => {
    await monterFrise();
    await clic(vuSousLeCarre(201));
    await act(async () => { point(101).dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
    expect(hote.querySelector('.fav-flottante [data-bulle-tiers]')).not.toBeNull();
    expect(hote.querySelector('.fav-flottante [data-vu-element]')).toBeNull();
    await clic(point(101));
    const b = hote.querySelector('.fav-zone [data-vu-place="bulle"] [data-vu-element="101"]');
    expect(b).not.toBeNull();
    await clic(b);
    expect(envoisVu).toEqual([{ etapeId: 201, version: 'm77' }, { etapeId: 101, version: 'ajout' }]);
    expect(point(101).classList.contains('fav-point--tiers')).toBe(false);
    expect(hote.querySelectorAll('.fav-point--tiers, .fav-carre--tiers, [data-vu-element]')).toHaveLength(0);
    expect(nonVues().textContent).toBe('Non vues (0)');
    expect(nonVues().classList.contains('fav-nouv-btn--choisi')).toBe(true);
    expect(nonVues().classList.contains('fav-nouv-btn--zero')).toBe(true);
    expect(signaux.at(-1)).toEqual({ evenementId: 60, nonVues: 0, vuJusqua: '2026-12-17T21:00:00.000Z' });
    // « Toutes les modifications tiers » garde les trois : rien n'est effacé de ce qui a été fait
    expect(hote.querySelector('[data-mode-nouveautes="toutes"]')?.textContent).toBe('Toutes les modifications tiers (3)');
  });

  it('pas de bouton « tout marquer vu » : un « Vu » par élément, et rien d’autre', async () => {
    await monterFrise();
    const libelles = [...hote.querySelectorAll('button')].map((x) => x.textContent ?? '');
    expect(libelles.filter((t) => /tout.*vu/i.test(t))).toEqual([]);
    expect(hote.querySelectorAll('[data-vu-element]')).toHaveLength(1); // le carré ; le point le porte dans sa fenêtre épinglée
  });

  it('refusé (ou sans réponse) : le cercle RESTE, le compte aussi, et la raison est dite sous le bouton', async () => {
    refusVu = 'Seul le créateur de l’événement dit « Vu ».';
    await monterFrise();
    await clic(vuSousLeCarre(201));
    expect(carre(201).classList.contains('fav-carre--tiers')).toBe(true);
    expect(nonVues().textContent).toBe('Non vues (2)');
    const e = hote.querySelector('li.fav-el--carre[data-carte="201"] [data-vu-erreur]');
    expect(e?.textContent).toBe(refusVu);
    expect(e?.getAttribute('role')).toBe('alert');
  });

  /* 🔴🔴 Arno (18/12/2026) : « le bouton « Vu » apparaît aussi en mode « Toutes les modifications tiers », sur les éléments pas encore vus ». */
  it('« Toutes les modifications tiers » : les trois cerclés ; « Vu » sur les éléments PAS ENCORE VUS seulement (sous le carré, dans la fenêtre épinglée du point) — la note déjà vue n’en a pas', async () => {
    await monterFrise();
    await clic(hote.querySelector('[data-mode-nouveautes="toutes"]'));
    expect(point(101).classList.contains('fav-point--tiers')).toBe(true);
    expect(point(102).classList.contains('fav-point--tiers')).toBe(true);
    expect(carre(201).classList.contains('fav-carre--tiers')).toBe(true);
    expect(vuSousLeCarre(201)?.textContent).toBe(`Vu — Marquer comme vu : modifié par ${COLLEGUE} le 17/12 à 22h00`);
    expect(hote.querySelectorAll('[data-vu-element]')).toHaveLength(1); // le carré ; un point le porte dans sa fenêtre épinglée
    // la note DÉJÀ VUE, épinglée : sa fenêtre dit qui l'a ajoutée (le mode montre tout), sans « Vu »
    await clic(point(102));
    expect(hote.querySelector('.fav-zone [data-bulle-tiers]')?.textContent).toBe(`Ajouté par ${COLLEGUE} le 16/12 à 11h00`);
    expect(hote.querySelector('.fav-zone [data-vu-element]')).toBeNull();
    // la note NON VUE, épinglée : « Vu » dans sa fenêtre
    await clic(point(101));
    expect(hote.querySelector('.fav-zone [data-vu-place="bulle"] [data-vu-element="101"]')).not.toBeNull();
  });

  it('« Vu » en « Toutes les modifications tiers » : la version montrée est enregistrée ; le cercle RESTE (le mode montre tout), le bouton s’en va, « Non vues (1) » ; « Désactivé » : ni cercle ni « Vu »', async () => {
    await monterFrise();
    await clic(hote.querySelector('[data-mode-nouveautes="toutes"]'));
    await clic(vuSousLeCarre(201));
    expect(envoisVu).toEqual([{ etapeId: 201, version: 'm77' }]);
    expect(carre(201).classList.contains('fav-carre--tiers')).toBe(true);
    expect(carre(201).closest('li')?.querySelector('[data-mention-tiers]')?.textContent).toBe(`modifié par ${COLLEGUE}`);
    expect(vuSousLeCarre(201)).toBeNull();
    expect(hote.querySelector('[data-mode-nouveautes="toutes"]')?.getAttribute('aria-checked')).toBe('true');
    expect(nonVues().textContent).toBe('Non vues (1)');
    expect(signaux.at(-1)).toEqual({ evenementId: 60, nonVues: 1, vuJusqua: null });
    // de retour en « Non vues » : le carré vu n'y est plus cerclé, la note non vue l'est toujours
    await clic(nonVues());
    expect(carre(201).classList.contains('fav-carre--tiers')).toBe(false);
    expect(point(101).classList.contains('fav-point--tiers')).toBe(true);
    // « Désactivé » : rien en rouge, aucun « Vu »
    await clic(hote.querySelector('[data-mode-nouveautes="desactive"]'));
    expect(hote.querySelectorAll('.fav-point--tiers, .fav-carre--tiers, [data-vu-element]')).toHaveLength(0);
  });

  it('sans la 576 (pas de `parVu`) : aucun « Vu », la règle d’avant (la visite) ; pas le créateur : rien du tout', async () => {
    nouveautes = { depuis: NOUVEAUTES.depuis, actions: NOUVEAUTES.actions };
    await monterFrise();
    expect(hote.querySelectorAll('[data-vu-element]')).toHaveLength(0);
    expect(signaux).toEqual([]);
    act(() => racine.unmount()); racine = createRoot(hote); oublierLesVisites();
    nouveautes = null;
    await monterFrise();
    expect(hote.querySelectorAll('.fav-point--tiers, .fav-carre--tiers, [data-vu-element], [data-selecteur-nouveautes]')).toHaveLength(0);
  });
});

/* ── LA LISTE ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── */

const ALERTE: ResumeNouveautes = {
  commentaires: 1, etapes: 1, auteurs: [COLLEGUE], gestes: ['ajout', 'modification'], derniere: '2026-12-17T21:00:00.000Z', parVu: true,
};
const ANCIENNE_REGLE: ResumeNouveautes = { commentaires: 2, etapes: 1, auteurs: [COLLEGUE], gestes: ['ajout'] };
const CARTE: CarteEvenement = {
  evenementId: 52, reference: 'GES-2026-000026', objet: '_TEST Alerte du créateur', demandeur: null,
  adresseLibre: null, etat: 'a_traiter', ouvertLe: '2026-11-07T13:28:34Z', dernierEchangeLe: null, nbFils: 1, nbMailsDeplaces: 0,
  attend: false, derniereEtape: null, derniereEtapeMonga: null, mongaMajLe: null, vuLe: null, mongaRefs: [],
  categorie: null, urgence: null, nbRecusNonLus: 0, nouveauteLe: null,
  bien: { cle: '1', adresse: '33 rue _TEST', commune: 'PUTEAUX', proprietaire: null, locataire: null }, nbBiens: 1,
} as CarteEvenement;
const rendreCarte = async (c: CarteEvenement) => {
  await act(async () => {
    racine.render(createElement(CarteVive, { carte: c, maintenant: new Date('2026-12-18T09:00:00Z'), onOuvrirBien: () => {}, onGeste: () => {} }));
  });
  await attendre();
};
const carte = () => hote.querySelector('li.gst-item') as HTMLElement;
const message = () => carte().querySelector('[data-alerte-collaborateur]');
const signaler = async (d: ElementsVus) => { await act(async () => { window.dispatchEvent(new CustomEvent(EVENEMENT_ELEMENTS_VUS, { detail: d })); }); };

describe('🔴🔴 la carte de la liste des événements (vue du créateur)', () => {
  it('cerclée de rouge, et EN BAS du bloc, en rouge : « Événement modifié par un collaborateur » ; la phrase de détail reste', async () => {
    await rendreCarte({ ...CARTE, nouveautesTiers: ALERTE });
    expect(carte().classList.contains('gst-item--tiers')).toBe(true);
    expect(message()?.textContent).toBe('Événement modifié par un collaborateur');
    expect(carte().lastElementChild).toBe(message());
    expect(carte().querySelector('[data-tiers]')?.textContent).toBe(`1 commentaire et 1 étape ajoutés ou modifiés par ${COLLEGUE}`);
  });

  it('ouvrir la fiche (la visite) n’éteint plus rien ; un « Vu » qui laisse des non vues non plus ; le DERNIER « Vu » éteint le cadre et le message', async () => {
    await rendreCarte({ ...CARTE, nouveautesTiers: ALERTE });
    await act(async () => { window.dispatchEvent(new CustomEvent('svv:evenement-visite', { detail: { evenementId: 52 } })); });
    expect(carte().classList.contains('gst-item--tiers')).toBe(true);
    await signaler({ evenementId: 52, nonVues: 1, vuJusqua: null });
    expect(carte().classList.contains('gst-item--tiers')).toBe(true);
    await signaler({ evenementId: 99, nonVues: 0, vuJusqua: '2026-12-17T21:00:00.000Z' });   // un autre événement
    expect(carte().classList.contains('gst-item--tiers')).toBe(true);
    await signaler({ evenementId: 52, nonVues: 0, vuJusqua: '2026-12-17T21:00:00.000Z' });
    expect(carte().classList.contains('gst-item--tiers')).toBe(false);
    expect(message()).toBeNull();
    expect(carte().querySelector('[data-tiers]')).toBeNull();
  });

  it('RÉAPPARITION : une relecture apporte une modification plus récente que le dernier « Vu » — l’alerte revient', async () => {
    await rendreCarte({ ...CARTE, nouveautesTiers: ALERTE });
    await signaler({ evenementId: 52, nonVues: 0, vuJusqua: '2026-12-17T21:00:00.000Z' });
    expect(carte().classList.contains('gst-item--tiers')).toBe(false);
    await rendreCarte({ ...CARTE, nouveautesTiers: { ...ALERTE, commentaires: 0, gestes: ['modification'], derniere: '2026-12-18T08:00:00.000Z' } });
    expect(carte().classList.contains('gst-item--tiers')).toBe(true);
    expect(message()?.textContent).toBe('Événement modifié par un collaborateur');
  });

  it('les autres collègues (le serveur n’envoie rien) : la carte normale ; sans la 576 : le cadre d’avant, sans le message', async () => {
    await rendreCarte(CARTE);
    expect(carte().classList.contains('gst-item--tiers')).toBe(false);
    expect(message()).toBeNull();
    await rendreCarte({ ...CARTE, nouveautesTiers: ANCIENNE_REGLE });
    expect(carte().classList.contains('gst-item--tiers')).toBe(true);
    expect(message()).toBeNull();
  });
});

let evenements: unknown[];
const EVT = (id: number, nouveautesTiers?: ResumeNouveautes) => ({
  id, reference: `GES-2026-0000${id}`, objet: `_TEST événement ${id}`, etat: 'a_traiter', ouvertLe: '2026-12-01T09:00:00+01:00', traiteLe: null,
  closLe: '2026-12-05T12:00:00+01:00', clos: true, nbEtapes: 1, derniereEtapeType: null, derniereEtapeLe: null, mongaRefs: [], urgence: 'normale',
  categorie: 'travaux', ouvreur: { sorte: 'utilisateur', cle: 'u11', nom: 'Essai _TEST Créateur' },
  periodes: [{ du: '2026-12-01T09:00:00+01:00', au: '2026-12-05T12:00:00+01:00', ouvertLe: '2026-12-01T09:00:00+01:00', ouvertPar: 'x', closLe: null, closPar: null }],
  ...(nouveautesTiers === undefined ? {} : { nouveautesTiers }),
});
const itemDe = (id: number): HTMLElement => (hote.querySelector(`[data-evenement-historique="${id}"]`)
  ?? [...hote.querySelectorAll('li.evb-item')].find((li) => li.textContent?.includes(`_TEST événement ${id}`))) as HTMLElement;

describe('🔴🔴 la liste de la fiche du bien, sous la règle du « Vu »', () => {
  it('déplier l’événement (sa frise, la visite) puis le replier ne l’éteint plus ; le dernier « Vu » de sa frise, si', async () => {
    evenements = [EVT(21, ALERTE)];
    await act(async () => { racine.render(createElement(EvenementsDuBien, { lotCle: '900', onEvenementCree: vi.fn() } as never)); });
    await attendre();
    await clic(hote.querySelector('[data-historique-evenements] .evb-histo-tete'));
    expect(itemDe(21).classList.contains('evb-item--tiers')).toBe(true);
    await clic(itemDe(21).querySelector(':scope > .evb-tete'));   // déplier : la frise s'affiche, la visite part
    expect(itemDe(21).classList.contains('evb-item--tiers')).toBe(true); // (Arno, 18/12/2026) le cadre RESTE, déplié, jusqu'au dernier « Vu »
    await clic(itemDe(21).querySelector(':scope > .evb-tete'));   // replier : sous la règle du « Vu », le cadre est toujours là
    expect(itemDe(21).classList.contains('evb-item--tiers')).toBe(true);
    await signaler({ evenementId: 21, nonVues: 0, vuJusqua: '2026-12-17T21:00:00.000Z' });
    expect(itemDe(21).classList.contains('evb-item--tiers')).toBe(false);
  });
});

describe('🔴 les feuilles et la remontée en tête dans l’écran', () => {
  it('la remontée passe APRÈS chaque tri (celui de l’écran, celui de la ligne de filtres) ; le message est rouge ; « Non vues (0) » sur la trame des boutons non choisis', () => {
    const vue = readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8');
    expect(vue).toContain('const evenementsRanges = remonterLesAlertes(trierEvenements(d.evenements, tri), alerteDe);');
    expect(vue).toContain('const evenementsFiltres = remonterLesAlertes(trierLigne(appliquerFiltres(evenementsRanges, ligne, idsParFiltre), ligne), alerteDe);');
    expect(vue).toContain('enAlerte(e.nouveautesTiers, vusDeLaPage.get(e.evenementId)) ? e.nouveautesTiers.derniere : null');
    expect(vue).toMatch(/\.gst-tiers-alerte\{[^}]*color:var\(--color-svv-red\)/);
    const frise = readFileSync('app/(admin)/admin/(protected)/gestion/FriseAvancement.tsx', 'utf8');
    expect(frise).toContain('.fav-nouv-btn--choisi.fav-nouv-btn--zero{background:var(--color-svv-surface);border-color:var(--color-svv-ink);color:var(--color-svv-ink)}');
    expect(frise).toContain('.fav-nouv-btn{position:relative;min-height:20px;padding:1px 8px;border-radius:999px;border:1px solid var(--color-svv-line-strong);\n  background:var(--color-svv-surface);');
  });
});

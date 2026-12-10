// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FriseAvancement, MOT_EPINGLER, MOT_EPINGLER_LECTURE } from './FriseAvancement';
import { ECART_SOUS_LE_POINT_PX, gaucheDeLaFenetre, MARGE_BORD_PX, recouvre } from '../../../../lib/gestion/fenetreSousLePoint';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) LE SURVOL DES POINTS D'INFORMATION DE LA FRISE — POINT 3 ═══════════════════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « lorsque l'on survole un point d'information, que la fenêtre s'ouvre centrée depuis la
 * position du point d'origine, mais juste en dessous, que l'on puisse avec le curseur balayer tous les points
 * d'informations les uns après les autres sans que l'ouverture d'une fenêtre empêche de passer au point suivant ».
 *
 * La VRAIE frise, route simulée (rien n'est écrit, tout est « _TEST »). jsdom ne calcule aucune géométrie : celle du
 * cadre, des points et de la fenêtre est POSÉE ici (une rangée de points sur la ligne de la frise), et l'on vérifie que
 * l'écran en tire la bonne place. Les mesures réelles, dans Chrome, sont dans
 * `.captures/creer-evenement-bouton/9-verif-bloc-compact.mjs` ; l'arithmétique seule, dans `fenetreSousLePoint.test.ts`.
 *
 *   · au survol : la fenêtre du point, centrée sous lui, sous la LIGNE des points — elle n'en recouvre aucun ;
 *   · près d'un bord : ramenée dans le cadre ;
 *   · on balaie : la fenêtre suit le point survolé, tout de suite, et se referme tout de suite quand on quitte les points ;
 *   · elle ne capte pas le curseur : rien de cliquable dedans, `pointer-events:none` ;
 *   · son titre est ce que disait la petite bulle noire (« Note · JJ/MM/AAAA ») : le point n'a plus d'attribut `title` ;
 *   · au clic : la fenêtre épinglée, avec Modifier / Retirer / Fermer — et balayer les AUTRES points marche encore ;
 *   · au clavier : le focus ouvre la fenêtre comme le survol.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;

type Etape = Record<string, unknown>;
const note = (id: number, texte: string, p: Etape = {}): Etape => ({
  id, reference: null, type: 'note', survenuLe: '2026-12-10 18:30:00', heureConnue: false, jourConnu: true,
  heureFin: null, numero: null, rang: null, montantCents: null, texte, auteur: 'Arnaud JOREL', source: 'manuelle',
  certitude: 'fiable', statut: 'vif', messageId: null, aEuUnMail: false, filId: null, pieceNom: null, creeParLibelle: 'Arnaud JOREL',
  creeLe: '2026-12-10 18:31:07', titre: null, rangDevis: null, rangPose: id, poseChoisie: false, ...p,
});

/* ── LA GÉOMÉTRIE POSÉE : le cadre de la frise, et une rangée de points sur sa ligne ─────────────────────────────────── */
const CADRE = { gauche: 100, haut: 500, largeur: 800, hauteur: 182 };
const LIGNE = { haut: 554, cote: 11 };                       // les points : 11 px, leur haut à 554 (donc leur bas à 565)
const FENETRE = { largeur: 300, hauteur: 120 };
let abscisses: Record<number, number>;                       // le bord gauche de chaque point, dans la PAGE
const boite = (g: number, h: number, l: number, ht: number): DOMRect =>
  ({ left: g, top: h, width: l, height: ht, right: g + l, bottom: h + ht, x: g, y: h, toJSON: () => ({}) }) as DOMRect;

let container: HTMLDivElement;
let root: Root;
let etapes: Etape[];
let appels: { url: string; methode: string }[];

beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  Element.prototype.scrollIntoView = vi.fn();
  appels = [];
  etapes = [note(101, '_TEST note n° 1 : passage du plombier prévu.'), note(102, '_TEST note n° 2 : devis demandé à deux entreprises.'),
    note(103, '_TEST note n° 3 : relance du syndic.')];
  abscisses = { 101: 480, 102: 495, 103: 510 };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.classList.contains('fav-piste-cadre')) return boite(CADRE.gauche, CADRE.haut, CADRE.largeur, CADRE.hauteur);
    if (this.classList.contains('fav-point')) return boite(abscisses[Number(this.getAttribute('data-carte'))] ?? 0, LIGNE.haut, LIGNE.cote, LIGNE.cote);
    return boite(0, 0, 0, 0);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('fav-flottante') ? FENETRE.largeur : 0;
  });
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('fav-piste-cadre') ? CADRE.largeur : 0;
  });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    appels.push({ url: String(url), methode: (init?.method ?? 'GET').toUpperCase() });
    if (String(url).includes('/frise')) {
      return json({ etat: 'ok', ouvert: true, ouvertLe: '2026-12-10T17:56:37+01:00', correction: true, evenementReference: 'GES-2026-000040', etapes });
    }
    return json({ etat: 'ok', message: 'Fait.' });
  }));
});
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const monter = async (p: Record<string, unknown> = {}) => {
  await act(async () => { root.render(createElement(FriseAvancement, { evenementId: 40, ...p })); });
  await attendre();
};
const point = (id: number) => container.querySelector(`.fav-point[data-carte="${id}"]`) as HTMLButtonElement;
const fenetres = () => [...container.querySelectorAll('.fav-flottante')] as HTMLElement[];
const fenetre = () => fenetres()[0] ?? null;
const epinglee = () => container.querySelector('.fav-zone .fav-bulle') as HTMLElement | null;
/* React tire `onMouseEnter` / `onMouseLeave` des événements `mouseover` / `mouseout` */
const entrer = async (id: number, depuis: Element | null = null) => {
  await act(async () => { point(id).dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: depuis })); });
};
const sortir = async (id: number, vers: Element | null = null) => {
  await act(async () => { point(id).dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: vers })); });
};
/** La boîte de la fenêtre dans le repère du CADRE, telle que l'écran l'a posée (style) et telle que la géométrie posée la donne. */
const boiteFenetre = () => {
  const f = fenetre() as HTMLElement;
  return { gauche: parseFloat(f.style.left), haut: parseFloat(f.style.top), largeur: FENETRE.largeur, hauteur: FENETRE.hauteur };
};
const boitePoint = (id: number) => ({ gauche: abscisses[id] - CADRE.gauche, haut: LIGNE.haut - CADRE.haut, largeur: LIGNE.cote, hauteur: LIGNE.cote });
const centre = (id: number) => abscisses[id] + LIGNE.cote / 2 - CADRE.gauche;

describe('🔴🔴 au survol d’un point, sa fenêtre s’ouvre centrée sur lui, juste en dessous', () => {
  it('le contenu complet de la note : son titre « Note · JJ/MM/AAAA », l’auteur, la date, le texte', async () => {
    await monter();
    expect(fenetre()).toBeNull();
    await entrer(102);
    const f = fenetre() as HTMLElement;
    expect(fenetres()).toHaveLength(1);
    expect(f.getAttribute('data-fenetre-du-point')).toBe('102');
    const titre = f.querySelector('.fav-bulle-tete')?.textContent ?? '';
    expect(titre.startsWith('Note · 10/12/2026')).toBe(true);
    expect(titre).toContain('Arnaud JOREL');                                                    // l'auteur
    expect(f.querySelector('.fav-bulle-pose')?.textContent).toMatch(/10\/12(\/2026)? à 18:31.*Arnaud JOREL/);   // quand elle a été posée, et par qui
    expect(f.querySelector('.fav-bulle-texte')?.textContent).toBe('_TEST note n° 2 : devis demandé à deux entreprises.');
  });

  it('centrée horizontalement sur le point : son milieu tombe sur le centre du point', async () => {
    await monter();
    await entrer(102);
    const b = boiteFenetre();
    expect(Math.abs(b.gauche + b.largeur / 2 - centre(102))).toBeLessThanOrEqual(0.5);
    expect(b.gauche).toBe(gaucheDeLaFenetre(centre(102), FENETRE.largeur, CADRE.largeur));
  });

  it('juste EN DESSOUS de la ligne des points : son haut est sous leur bas, à quelques pixels', async () => {
    await monter();
    await entrer(102);
    const basDesPoints = LIGNE.haut + LIGNE.cote - CADRE.haut;
    expect(boiteFenetre().haut).toBe(basDesPoints + ECART_SOUS_LE_POINT_PX);
    expect(boiteFenetre().haut - basDesPoints).toBeGreaterThan(0);
    expect(boiteFenetre().haut - basDesPoints).toBeLessThanOrEqual(12);
  });

  it('🔴 quel que soit le point survolé, la fenêtre ne recouvre NI LUI NI AUCUN AUTRE', async () => {
    etapes = Array.from({ length: 9 }, (_, i) => note(201 + i, `_TEST note ${i + 1}`));
    abscisses = Object.fromEntries(etapes.map((e, i) => [e.id as number, 300 + i * 15]));
    await monter();
    for (const e of etapes) {
      await entrer(e.id as number);
      for (const autre of etapes) {
        expect(recouvre(boiteFenetre(), boitePoint(autre.id as number)), `survol de ${e.id}, point ${autre.id}`).toBe(false);
      }
      await sortir(e.id as number);
    }
  });

  it('un point plus bas que les autres (une frise sur deux rangées) : la fenêtre passe sous LUI aussi', async () => {
    const basNormal = LIGNE.haut + LIGNE.cote;
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
      if (this.classList.contains('fav-piste-cadre')) return boite(CADRE.gauche, CADRE.haut, CADRE.largeur, CADRE.hauteur);
      if (this.getAttribute('data-carte') === '103') return boite(abscisses[103], LIGNE.haut + 40, LIGNE.cote, LIGNE.cote);
      if (this.classList.contains('fav-point')) return boite(abscisses[Number(this.getAttribute('data-carte'))] ?? 0, LIGNE.haut, LIGNE.cote, LIGNE.cote);
      return boite(0, 0, 0, 0);
    });
    await monter();
    await entrer(101);   // on survole un point de la rangée du haut
    expect(boiteFenetre().haut).toBe(basNormal + 40 - CADRE.haut + ECART_SOUS_LE_POINT_PX);
  });
});

describe('🔴 elle se recentre dans les bords du bloc quand le point est près d’un bord', () => {
  it('près du bord gauche : elle s’arrête au bord ; près du bord droit : son bord droit s’arrête au bord du cadre', async () => {
    abscisses = { 101: CADRE.gauche + 4, 102: 495, 103: CADRE.gauche + CADRE.largeur - 20 };
    await monter();
    await entrer(101);
    expect(boiteFenetre().gauche).toBe(MARGE_BORD_PX);
    await sortir(101);
    await entrer(103);
    expect(boiteFenetre().gauche).toBe(CADRE.largeur - FENETRE.largeur - MARGE_BORD_PX);
    expect(boiteFenetre().gauche + FENETRE.largeur).toBeLessThanOrEqual(CADRE.largeur);
    /* et même ramenée au bord, elle ne recouvre pas le point : elle est sous la ligne */
    expect(recouvre(boiteFenetre(), boitePoint(103))).toBe(false);
  });

  it('téléphone : une fenêtre aussi large que le cadre part du bord gauche', async () => {
    vi.mocked(Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!.get as () => number).mockImplementation(function (this: Element) {
      return this.classList.contains('fav-piste-cadre') ? FENETRE.largeur : 0;
    });
    await monter();
    await entrer(102);
    expect(boiteFenetre().gauche).toBe(0);
  });
});

describe('🔴🔴 on balaie les points un par un : la fenêtre suit le point survolé, immédiatement', () => {
  it('de point en point : UNE seule fenêtre, toujours celle du point sous le curseur, replacée sous lui', async () => {
    await monter();
    let precedent: number | null = null;
    for (const id of [101, 102, 103, 102, 101]) {
      if (precedent !== null) await sortir(precedent, point(id));
      await entrer(id, precedent === null ? null : point(precedent));
      expect(fenetres(), `sur le point ${id}`).toHaveLength(1);
      expect(fenetre()?.getAttribute('data-fenetre-du-point')).toBe(String(id));
      expect(fenetre()?.querySelector('.fav-bulle-texte')?.textContent).toBe(etapes.find((e) => e.id === id)?.texte);
      expect(Math.abs(boiteFenetre().gauche + FENETRE.largeur / 2 - centre(id))).toBeLessThanOrEqual(0.5);
      precedent = id;
    }
  });

  it('🔴 quitter les points referme la fenêtre TOUT DE SUITE — aucun délai, aucun minuteur', async () => {
    vi.useFakeTimers();
    try {
      await monter();
      await entrer(102);
      expect(fenetre()).not.toBeNull();
      await sortir(102);
      /* sans faire avancer l'horloge : elle n'est déjà plus là (avant ce lot, elle restait 300 ms) */
      expect(fenetre()).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  it('🔴🔴 elle ne capte pas le curseur : rien de cliquable dedans, et la feuille la rend transparente à la souris', async () => {
    await monter();
    await entrer(101);
    const f = fenetre() as HTMLElement;
    expect(f.querySelectorAll('button, a, input, select, textarea, [tabindex]')).toHaveLength(0);
    expect(f.getAttribute('role')).toBe('tooltip');
    const feuille = [...container.querySelectorAll('style')].map((s) => s.textContent ?? '').join('\n');
    const regle = /\.fav-flottante\{([^}]*)\}/.exec(feuille)?.[1] ?? '';
    expect(regle).toContain('pointer-events:none');
    expect(regle).toContain('position:absolute');
    /* elle passe au-dessus des cartes voisines, des flèches (6) et de la bulle du « i » (8) */
    expect(Number(/z-index:(\d+)/.exec(regle)?.[1])).toBeGreaterThan(8);
    /* sa largeur ne dépend pas de sa place : la mesurer puis la déplacer ne la redimensionne pas */
    expect(regle).toContain('width:max-content');
  });

  it('sa dernière ligne dit où sont les actions : le clic épingle', async () => {
    await monter();
    await entrer(101);
    expect(fenetre()?.querySelector('[data-indice-epingler]')?.textContent).toBe(MOT_EPINGLER);
    expect(MOT_EPINGLER).toBe('Cliquez sur le point pour garder cette fenêtre ouverte et agir dessus.');
  });
});

describe('🔴 la petite bulle noire « Note · JJ/MM/AAAA » devient le titre de la fenêtre : pas de doublon', () => {
  it('les points n’ont plus d’attribut title ; leur nom reste dit au lecteur d’écran', async () => {
    await monter();
    for (const id of [101, 102, 103]) {
      expect(point(id).hasAttribute('title'), `point ${id}`).toBe(false);
      expect(point(id).querySelector('.fav-sr')?.textContent).toBe('Note du 10/12/2026');
    }
    await entrer(102);
    /* ce que disait la bulle noire est le DÉBUT du titre de la fenêtre */
    expect(fenetre()?.querySelector('.fav-bulle-tete')?.textContent?.startsWith('Note · 10/12/2026')).toBe(true);
    /* et le point survolé désigne sa fenêtre */
    expect(point(102).getAttribute('aria-describedby')).toBe(fenetre()?.id);
    expect(point(101).hasAttribute('aria-describedby')).toBe(false);
  });

  it('un point au titre corrigé à la main : c’est ce titre qui ouvre la fenêtre', async () => {
    etapes = [note(101, '_TEST', { titre: '_TEST Appel du locataire' })];
    await monter();
    await entrer(101);
    expect(fenetre()?.querySelector('.fav-bulle-tete')?.textContent?.startsWith('_TEST Appel du locataire · 10/12/2026')).toBe(true);
  });
});

describe('🔴🔴 au clic : la fenêtre reste ouverte, épinglée, avec Modifier / Retirer / Fermer', () => {
  it('le clic épingle : la fenêtre du point, avec ses actions — et la souris peut s’en aller', async () => {
    await monter();
    await entrer(101);
    await act(async () => { point(101).click(); });
    const e = epinglee() as HTMLElement;
    expect(e.querySelector('.fav-bulle-texte')?.textContent).toBe('_TEST note n° 1 : passage du plombier prévu.');
    expect(e.querySelector('.fav-bulle-tete')?.textContent?.startsWith('Note · 10/12/2026')).toBe(true);
    const actions = [...e.querySelectorAll('.fav-bulle-gestes button')].map((b) => b.textContent?.trim());
    expect(actions).toEqual(expect.arrayContaining(['Modifier', 'Retirer', 'Fermer']));
    /* les actions d'avant ce lot, toutes, dans leur ordre : rien n'a été retiré ni ajouté */
    expect(actions).toEqual(['Modifier', 'Retirer', 'Transformer en étape', 'Fermer']);
    /* le panneau de correction s'ouvre toujours sous elle */
    expect(container.querySelector('.fav-zone .pce')).not.toBeNull();
    /* pas de doublon : le point épinglé n'a pas, en plus, sa fenêtre de survol */
    expect(fenetre()).toBeNull();
    await sortir(101);
    expect(epinglee()?.querySelector('.fav-bulle-texte')?.textContent).toBe('_TEST note n° 1 : passage du plombier prévu.');
    expect(point(101).getAttribute('aria-expanded')).toBe('true');
  });

  it('« Modifier » et « Retirer » font ce qu’ils faisaient : le formulaire prérempli, et le retrait par la route', async () => {
    await monter();
    await act(async () => { point(102).click(); });
    await act(async () => { ([...(epinglee() as HTMLElement).querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Modifier') as HTMLButtonElement).click(); });
    await attendre();
    expect(container.querySelector('.fav-reservoir')).not.toBeNull();
    expect((container.querySelector('.fav-reservoir textarea') as HTMLTextAreaElement | null)?.value).toBe('_TEST note n° 2 : devis demandé à deux entreprises.');
    await act(async () => { root.unmount(); });
    root = createRoot(container);
    await monter();
    await act(async () => { point(102).click(); });
    await act(async () => { ([...(epinglee() as HTMLElement).querySelectorAll('.fav-bulle-gestes button')].find((b) => b.textContent?.trim() === 'Retirer') as HTMLButtonElement).click(); });
    await attendre();
    expect(appels.filter((a) => a.methode !== 'GET')).toEqual([{ url: '/api/admin/gestion/etapes/102', methode: 'DELETE' }]);
  });

  it('« Fermer », Échap ou un clic ailleurs la referment', async () => {
    await monter();
    await act(async () => { point(101).click(); });
    await act(async () => { ([...(epinglee() as HTMLElement).querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Fermer') as HTMLButtonElement).click(); });
    expect(epinglee()).toBeNull();
    await act(async () => { point(101).click(); });
    expect(epinglee()).not.toBeNull();
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(epinglee()).toBeNull();
    await act(async () => { point(101).click(); });
    expect(epinglee()).not.toBeNull();
    await act(async () => { document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); });
    expect(epinglee()).toBeNull();
  });

  it('un second clic sur le point épinglé le défait — et sa fenêtre de survol revient, la souris est encore dessus', async () => {
    await monter();
    await entrer(101);
    await act(async () => { point(101).click(); });
    await act(async () => { point(101).click(); });
    expect(epinglee()).toBeNull();
    expect(fenetre()?.getAttribute('data-fenetre-du-point')).toBe('101');
  });

  it('🔴🔴 un point épinglé n’empêche plus de balayer les autres : leur fenêtre s’ouvre, l’épinglée reste', async () => {
    await monter();
    await entrer(101);
    await act(async () => { point(101).click(); });
    await sortir(101, point(102));
    for (const id of [102, 103, 102]) {
      await entrer(id);
      expect(fenetres(), `sur le point ${id}`).toHaveLength(1);
      expect(fenetre()?.getAttribute('data-fenetre-du-point')).toBe(String(id));
      expect(fenetre()?.querySelector('.fav-bulle-tete')?.textContent?.startsWith('Note · 10/12/2026')).toBe(true);
      /* le point survolé désigne sa fenêtre, même pendant qu'un autre est épinglé */
      expect(point(id).getAttribute('aria-describedby')).toBe(fenetre()?.id);
      expect(point(101).hasAttribute('aria-describedby')).toBe(false);
      /* l'épinglée n'a pas bougé : c'est toujours la note 1, avec ses actions */
      expect(epinglee()?.querySelector('.fav-bulle-texte')?.textContent).toBe('_TEST note n° 1 : passage du plombier prévu.');
      expect([...(epinglee() as HTMLElement).querySelectorAll('.fav-bulle-gestes button')].map((b) => b.textContent?.trim())).toContain('Fermer');
      await sortir(id);
      expect(fenetre()).toBeNull();
    }
    /* repasser sur le point épinglé ne double pas sa fenêtre */
    await entrer(101);
    expect(fenetre()).toBeNull();
  });
});

describe('🔴 clavier : un point qui reçoit le focus ouvre sa fenêtre comme au survol', () => {
  it('le focus l’ouvre sous le point, la perte du focus la referme ; Entrée (le clic du bouton) l’épingle', async () => {
    await monter();
    await act(async () => { point(103).dispatchEvent(new FocusEvent('focusin', { bubbles: true })); });
    expect(fenetre()?.getAttribute('data-fenetre-du-point')).toBe('103');
    expect(Math.abs(boiteFenetre().gauche + FENETRE.largeur / 2 - centre(103))).toBeLessThanOrEqual(0.5);
    expect(boiteFenetre().haut).toBe(LIGNE.haut + LIGNE.cote - CADRE.haut + ECART_SOUS_LE_POINT_PX);
    await act(async () => { point(103).dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
    expect(fenetre()).toBeNull();
    await act(async () => { point(103).dispatchEvent(new FocusEvent('focusin', { bubbles: true })); });
    await act(async () => { point(103).click(); });
    expect(epinglee()?.querySelector('.fav-bulle-texte')?.textContent).toBe('_TEST note n° 3 : relance du syndic.');
  });

  it('les points restent des boutons, atteignables au clavier', async () => {
    await monter();
    for (const id of [101, 102, 103]) {
      expect(point(id).tagName).toBe('BUTTON');
      expect(point(id).getAttribute('type')).toBe('button');
      expect(point(id).hasAttribute('tabindex')).toBe(false);
    }
  });
});

describe('🔴 en lecture seule (l’Historique des événements) : la même fenêtre, la même place', () => {
  it('le survol l’ouvre sous le point ; sa dernière ligne ne promet aucun geste d’écriture ; le clic épingle sans Modifier ni Retirer', async () => {
    await monter({ lectureSeule: true });
    await entrer(102);
    expect(fenetre()?.querySelector('.fav-bulle-texte')?.textContent).toBe('_TEST note n° 2 : devis demandé à deux entreprises.');
    expect(fenetre()?.querySelector('[data-indice-epingler]')?.textContent).toBe(MOT_EPINGLER_LECTURE);
    expect(Math.abs(boiteFenetre().gauche + FENETRE.largeur / 2 - centre(102))).toBeLessThanOrEqual(0.5);
    await act(async () => { point(102).click(); });
    expect([...(epinglee() as HTMLElement).querySelectorAll('.fav-bulle-gestes button')].map((b) => b.textContent?.trim())).toEqual(['Fermer']);
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FriseAvancement } from './FriseAvancement';
import { ECART_SOUS_LE_PICTO_PX, gaucheDeLaFenetre, MARGE_BORD_PX, recouvre } from '../../../../lib/gestion/fenetreSousLePoint';
import { DELAI_FERMETURE_BULLE_MS } from '../../../../lib/gestion/survolBulle';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026, le soir) LA BULLE D'INFORMATION S'OUVRE JUSTE SOUS LE PICTO « i » — POINT 4 ═══════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « Remonter la bulle d'information qui s'ouvre juste en dessous du picto (actuellement
 * elle est trop basse, elle doit s'afficher juste en dessous du picto). »
 *
 * La VRAIE frise, route simulée (rien n'est écrit, tout est « _TEST »). jsdom ne calcule aucune géométrie : celle du cadre,
 * des carrés et de la bulle est POSÉE ici, et l'on vérifie que l'écran en tire la bonne place. Les mesures réelles, dans
 * Chrome : `.captures/creer-evenement-bouton/11-verif-champs-picto-entete.mjs`.
 *
 *   · la bulle s'ouvre juste sous le picto (quelques pixels), centrée sur lui, ramenée dans les bords du bloc ;
 *   · elle ne recouvre aucun picto, ni celui qu'on survole ni ceux des voisins ;
 *   · le texte de la petite bulle sombre du navigateur (« ajoutée le JJ/MM à HH:MM par … ») est en en-tête, et le « i » ne
 *     la déclenche plus — aucune information n'est perdue ;
 *   · son comportement n'a pas changé : sans délai au survol et au focus, 300 ms pour l'atteindre, on peut y entrer.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;

type Etape = Record<string, unknown>;
const carte = (id: number, type: string, texte: string | null, p: Etape = {}): Etape => ({
  id, reference: null, type, survenuLe: '2026-12-10 18:30:00', heureConnue: false, jourConnu: true,
  heureFin: null, numero: null, rang: null, montantCents: null, texte, auteur: 'Arnaud JOREL', source: 'manuelle',
  certitude: 'fiable', statut: 'vif', messageId: null, aEuUnMail: false, filId: null, pieceNom: null, creeParLibelle: 'Arnaud JOREL',
  creeLe: '2026-12-10 18:31:07', titre: null, rangDevis: null, rangPose: id, poseChoisie: false, ...p,
});

/* ── LA GÉOMÉTRIE POSÉE : le cadre de la frise, une rangée de carrés, leurs trois pictos en bas ──────────────────────── */
const CADRE = { gauche: 100, haut: 500, largeur: 800, hauteur: 210 };
const PICTOS = { haut: 600, hauteur: 26, largeur: 29, ecart: 8 };          // la rangée du bas de chaque carré
const BULLE = { largeur: 300, hauteur: 90 };
let gaucheDuCarre: Record<number, number>;                                 // le bord gauche de chaque carré (124 px), dans la PAGE
let hautDesPictos: Record<number, number>;                                 // par carré : un carré plus haut a ses pictos plus bas
const boite = (g: number, h: number, l: number, ht: number): DOMRect =>
  ({ left: g, top: h, width: l, height: ht, right: g + l, bottom: h + ht, x: g, y: h, toJSON: () => ({}) }) as DOMRect;
const idDuCarre = (el: Element) => Number(el.closest('li[data-carte]')?.getAttribute('data-carte'));
/** Les trois pictos d'un carré de 124 px : 3 × 29 + 2 × 8 = 103, centrés ⇒ le premier à 10,5 px du bord. */
const gaucheDuPicto = (id: number, rang: number) => gaucheDuCarre[id] + 10.5 + rang * (PICTOS.largeur + PICTOS.ecart);

let container: HTMLDivElement;
let root: Root;
let etapes: Etape[];

beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  Element.prototype.scrollIntoView = vi.fn();
  etapes = [
    carte(11, 'devis_recu', '_TEST information : devis de l’électricien reçu, 480 € TTC.'),
    carte(12, 'devis_accepte', null),
    carte(13, 'rdv_intervention', '_TEST information : électricien attendu jeudi matin.'),
  ];
  /* trois carrés au milieu du cadre : la bulle de chacun y tient centrée (les bords ont leurs propres cas, plus bas) */
  gaucheDuCarre = { 11: 300, 12: 450, 13: 600 };
  hautDesPictos = {};
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.classList.contains('fav-piste-cadre')) return boite(CADRE.gauche, CADRE.haut, CADRE.largeur, CADRE.hauteur);
    const id = idDuCarre(this);
    const haut = hautDesPictos[id] ?? PICTOS.haut;
    if (this.classList.contains('fav-pictos')) return boite(gaucheDuPicto(id, 0), haut, 103, PICTOS.hauteur);
    if (this.classList.contains('fav-picto-b')) {
      const rang = [...(this.parentElement?.children ?? [])].indexOf(this);
      return boite(gaucheDuPicto(id, rang), haut, PICTOS.largeur, PICTOS.hauteur);
    }
    return boite(0, 0, 0, 0);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('fav-commentaire') ? BULLE.largeur : 0;
  });
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('fav-piste-cadre') ? CADRE.largeur : 0;
  });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (String(url).includes('/frise')) {
      return json({ etat: 'ok', ouvert: true, ouvertLe: '2026-12-10T17:56:37+01:00', correction: true, evenementReference: 'GES-2026-000040', etapes });
    }
    return json({ etat: 'ok' });
  }));
});
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const monter = async (p: Record<string, unknown> = {}) => {
  await act(async () => { root.render(createElement(FriseAvancement, { evenementId: 40, ...p })); });
  await attendre();
};
const picto = (id: number) => container.querySelector(`li[data-carte="${id}"] .fav-picto-i`) as HTMLButtonElement;
const carre = (id: number) => container.querySelector(`li[data-carte="${id}"] .fav-carre`) as HTMLElement;
const bulles = () => [...container.querySelectorAll('.fav-commentaire')] as HTMLElement[];
const bulle = () => bulles()[0] ?? null;
/* React tire `onMouseEnter` / `onMouseLeave` des événements `mouseover` / `mouseout` */
const entrer = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); }); };
const sortir = async (el: Element, vers: Element | null = null) => { await act(async () => { el.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: vers })); }); };
/** La boîte de la bulle dans le repère du CADRE, telle que l'écran l'a posée. */
const boiteBulle = () => ({ gauche: parseFloat(bulle()!.style.left), haut: parseFloat(bulle()!.style.top), largeur: BULLE.largeur, hauteur: BULLE.hauteur });
const centreDuI = (id: number) => gaucheDuPicto(id, 1) + PICTOS.largeur / 2 - CADRE.gauche;
const basDesPictos = (id: number) => (hautDesPictos[id] ?? PICTOS.haut) + PICTOS.hauteur - CADRE.haut;
const boitePicto = (id: number, rang: number) => ({ gauche: gaucheDuPicto(id, rang) - CADRE.gauche, haut: (hautDesPictos[id] ?? PICTOS.haut) - CADRE.haut, largeur: PICTOS.largeur, hauteur: PICTOS.hauteur });

describe('🔴🔴 la bulle s’ouvre JUSTE sous le picto « i », centrée sur lui', () => {
  it('juste en dessous : quelques pixels sous la rangée des pictos — plus sous toute la frise', async () => {
    await monter();
    await entrer(picto(11));
    expect(bulles()).toHaveLength(1);
    expect(boiteBulle().haut).toBe(basDesPictos(11) + ECART_SOUS_LE_PICTO_PX);
    expect(boiteBulle().haut - basDesPictos(11)).toBeGreaterThan(0);
    expect(boiteBulle().haut - basDesPictos(11)).toBeLessThanOrEqual(10);      // « un écart de quelques pixels »
    /* et elle n'est plus posée au bas du cadre (là où elle s'ouvrait : 210 px ici, soit 84 px sous le picto) */
    expect(boiteBulle().haut).toBeLessThan(CADRE.hauteur - 60);
  });

  it('centrée horizontalement sur le picto : son milieu tombe sur le « i »', async () => {
    await monter();
    for (const id of [11, 13]) {
      await entrer(picto(id));
      expect(Math.abs(boiteBulle().gauche + BULLE.largeur / 2 - centreDuI(id)), `carte ${id}`).toBeLessThanOrEqual(1);
      expect(boiteBulle().gauche).toBe(gaucheDeLaFenetre(Math.round(centreDuI(id)), BULLE.largeur, CADRE.largeur));
      await sortir(picto(id));
      await act(async () => { await new Promise((r) => setTimeout(r, DELAI_FERMETURE_BULLE_MS + 40)); });
    }
  });

  it('🔴 elle ne recouvre AUCUN picto : ni les trois du carré survolé, ni ceux des voisins', async () => {
    await monter();
    for (const id of [11, 13]) {
      await entrer(picto(id));
      for (const autre of [11, 12, 13]) for (const rang of [0, 1, 2]) {
        expect(recouvre(boiteBulle(), boitePicto(autre, rang)), `survol du « i » de ${id}, picto ${rang} du carré ${autre}`).toBe(false);
      }
      await sortir(picto(id));
      await act(async () => { await new Promise((r) => setTimeout(r, DELAI_FERMETURE_BULLE_MS + 40)); });
    }
  });

  it('un carré plus haut que les autres (ses pictos sont plus bas) : la bulle passe sous SES pictos aussi', async () => {
    hautDesPictos = { 12: PICTOS.haut + 30 };          // le carré du milieu, plus haut : sa rangée de pictos est 30 px plus bas
    await monter();
    await entrer(picto(11));
    expect(boiteBulle().haut).toBe(basDesPictos(12) + ECART_SOUS_LE_PICTO_PX);
    for (const rang of [0, 1, 2]) expect(recouvre(boiteBulle(), boitePicto(12, rang))).toBe(false);
  });
});

describe('🔴 elle se recentre dans les bords du bloc quand le picto est près d’un bord', () => {
  it('près du bord gauche : elle s’arrête au bord ; près du bord droit : son bord droit s’arrête au bord du bloc', async () => {
    gaucheDuCarre = { 11: CADRE.gauche + 6, 12: 400, 13: CADRE.gauche + CADRE.largeur - 130 };
    await monter();
    await entrer(picto(11));
    expect(boiteBulle().gauche).toBe(MARGE_BORD_PX);
    await sortir(picto(11));
    await act(async () => { await new Promise((r) => setTimeout(r, DELAI_FERMETURE_BULLE_MS + 40)); });
    await entrer(picto(13));
    expect(boiteBulle().gauche).toBe(CADRE.largeur - BULLE.largeur - MARGE_BORD_PX);
    expect(boiteBulle().gauche + BULLE.largeur).toBeLessThanOrEqual(CADRE.largeur);
    /* avant ce lot, centrée sans retenue (translateX(-50%)), elle dépassait du bloc : ici son bord droit serait à 885 px pour un cadre de 800 */
    expect(centreDuI(13) + BULLE.largeur / 2).toBeGreaterThan(CADRE.largeur);
  });

  it('téléphone : une bulle aussi large que le bloc part du bord gauche', async () => {
    vi.mocked(Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!.get as () => number).mockImplementation(function (this: Element) {
      return this.classList.contains('fav-piste-cadre') ? BULLE.largeur : 0;
    });
    await monter();
    await entrer(picto(11));
    expect(boiteBulle().gauche).toBe(0);
  });
});

describe('🔴🔴 la petite bulle sombre du navigateur ne recouvre plus la bulle — et son texte n’est pas perdu', () => {
  it('« ajoutée le JJ/MM à HH:MM par … » est en EN-TÊTE de la bulle, entre l’origine et le texte', async () => {
    await monter();
    await entrer(picto(11));
    expect([...bulle()!.children].map((x) => x.className)).toEqual(['fav-commentaire-origine', 'fav-commentaire-pose', 'fav-commentaire-texte']);
    expect(bulle()!.querySelector('.fav-commentaire-origine')?.textContent).toBe('Ajoutée à la main par Arnaud JOREL');
    expect(bulle()!.querySelector('[data-pose]')?.textContent).toBe('ajoutée le 10/12 à 18:31 par Arnaud JOREL');
    expect(bulle()!.querySelector('.fav-commentaire-texte')?.textContent).toBe('_TEST information : devis de l’électricien reçu, 480 € TTC.');
  });

  it('c’est le texte EXACT de l’infobulle native de la carte : rien n’est perdu, rien n’est réécrit', async () => {
    await monter();
    await entrer(picto(11));
    expect(carre(11).getAttribute('title')).toBe('ajoutée le 10/12 à 18:31 par Arnaud JOREL');
    expect(bulle()!.querySelector('[data-pose]')?.textContent).toBe(carre(11).getAttribute('title'));
  });

  it('🔴 le « i » qui ouvre une bulle porte un title VIDE : le navigateur n’y montre plus l’infobulle de la carte', async () => {
    await monter();
    for (const id of [11, 13]) {
      expect(picto(id).hasAttribute('title'), `carte ${id}`).toBe(true);
      expect(picto(id).getAttribute('title'), `carte ${id}`).toBe('');
    }
    /* la carte, elle, garde la sienne : survolée ailleurs que sur le « i », elle dit toujours quand et par qui elle a été posée */
    for (const id of [11, 12, 13]) expect(carre(id).getAttribute('title'), `carte ${id}`).toBe('ajoutée le 10/12 à 18:31 par Arnaud JOREL');
  });

  it('le « i » SANS information n’ouvre aucune bulle et garde son infobulle simple, comme avant', async () => {
    await monter();
    expect(picto(12).classList.contains('fav-picto-i--sans')).toBe(true);
    expect(picto(12).getAttribute('title')).toBe('ajoutée le 10/12 à 18:31 par Arnaud JOREL');
    await entrer(picto(12));
    expect(bulle()).toBeNull();
    await act(async () => { picto(12).click(); });
    expect(bulle()).toBeNull();
  });

  it('une carte dont la date de pose est inconnue : pas de ligne « ajoutée le … », l’origine et le texte seulement', async () => {
    etapes = [carte(11, 'devis_recu', '_TEST information', { creeLe: null })];
    await monter();
    await entrer(picto(11));
    expect([...bulle()!.children].map((x) => x.className)).toEqual(['fav-commentaire-origine', 'fav-commentaire-texte']);
  });

  it('une carte venue de Monga : « Importée de Monga », puis « ajoutée le … » sans auteur inventé', async () => {
    etapes = [carte(11, 'rapport', '_TEST rapport', { source: 'monga', reference: 'MNG-25126', creeParLibelle: null, auteur: null })];
    await monter();
    await entrer(picto(11));
    expect(bulle()!.querySelector('.fav-commentaire-origine')?.textContent).toBe('Importée de Monga');
    expect(bulle()!.querySelector('[data-pose]')?.textContent).toBe('ajoutée le 10/12 à 18:31');
  });
});

describe('🔴🔴 survol, focus, clic : le comportement de la bulle n’a pas changé', () => {
  it('elle paraît SANS délai au survol, et se referme 300 ms après la sortie — pas avant', async () => {
    vi.useFakeTimers();
    await monter();
    await entrer(picto(11));
    expect(bulle()).not.toBeNull();                                   // aucun minuteur à l'ouverture
    await sortir(picto(11));
    await act(async () => { vi.advanceTimersByTime(DELAI_FERMETURE_BULLE_MS - 20); });
    expect(bulle()).not.toBeNull();                                   // on a 300 ms pour l'atteindre
    await act(async () => { vi.advanceTimersByTime(40); });
    expect(bulle()).toBeNull();
  });

  it('on peut ENTRER dans la bulle : la survoler annule sa fermeture ; la quitter la referme', async () => {
    vi.useFakeTimers();
    await monter();
    await entrer(picto(11));
    await sortir(picto(11), bulle());
    await act(async () => { vi.advanceTimersByTime(100); });
    await entrer(bulle()!);
    await act(async () => { vi.advanceTimersByTime(2000); });
    expect(bulle()).not.toBeNull();                                   // la souris est dedans : elle reste
    await sortir(bulle()!);
    await act(async () => { vi.advanceTimersByTime(DELAI_FERMETURE_BULLE_MS + 20); });
    expect(bulle()).toBeNull();
  });

  it('elle reçoit toujours le pointeur : rien dans la feuille ne la rend transparente à la souris', async () => {
    await monter();
    const feuille = [...container.querySelectorAll('style')].map((x) => x.textContent ?? '').join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
    const regle = feuille.slice(feuille.indexOf('.fav-commentaire{'), feuille.indexOf('.fav-commentaire-vide'));
    expect(regle).toContain('position:absolute');
    expect(regle).not.toContain('pointer-events');
    expect(regle).not.toContain('top:100%');                           // sa hauteur n'est plus celle du bas du cadre
    expect(regle).not.toContain('translateX');                         // son centrage passe par le module pur, qui la retient aux bords
  });

  it('clavier : le focus l’ouvre au même endroit, la perte du focus la referme', async () => {
    vi.useFakeTimers();
    await monter();
    await act(async () => { picto(13).dispatchEvent(new FocusEvent('focusin', { bubbles: true })); });
    expect(boiteBulle().haut).toBe(basDesPictos(13) + ECART_SOUS_LE_PICTO_PX);
    expect(Math.abs(boiteBulle().gauche + BULLE.largeur / 2 - centreDuI(13))).toBeLessThanOrEqual(1);
    await act(async () => { picto(13).dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
    await act(async () => { vi.advanceTimersByTime(DELAI_FERMETURE_BULLE_MS + 20); });
    expect(bulle()).toBeNull();
  });

  it('le clic sur le « i » l’ouvre aussi (tactile), et n’ouvre rien d’autre', async () => {
    await monter();
    await act(async () => { picto(11).click(); });
    expect(bulle()).not.toBeNull();
    expect(container.querySelector('.fav-zone')).toBeNull();           // le détail de la carte, lui, reste au « … »
    expect(container.querySelector('.fav-reservoir')).toBeNull();
  });

  it('d’un « i » à l’autre : une seule bulle, celle du picto survolé, replacée sous lui', async () => {
    await monter();
    await entrer(picto(11));
    expect(bulle()!.querySelector('.fav-commentaire-texte')?.textContent).toContain('devis de l’électricien');
    await sortir(picto(11), picto(13));
    await entrer(picto(13));
    expect(bulles()).toHaveLength(1);
    expect(bulle()!.querySelector('.fav-commentaire-texte')?.textContent).toContain('électricien attendu jeudi');
    expect(Math.abs(boiteBulle().gauche + BULLE.largeur / 2 - centreDuI(13))).toBeLessThanOrEqual(1);
  });

  it('Modifier, Retirer, Fermer restent là où ils étaient : dans le détail de la carte, ouvert par « … »', async () => {
    await monter();
    const menu = [...container.querySelectorAll('li[data-carte="11"] .fav-pictos button')].find((x) => x.textContent === '…') as HTMLButtonElement;
    await act(async () => { menu.click(); });
    const gestes = [...container.querySelectorAll('.fav-zone .fav-bulle-gestes button')].map((x) => x.textContent?.trim());
    expect(gestes).toEqual(expect.arrayContaining(['Modifier', 'Retirer', 'Fermer']));
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { FriseAvancement } from './FriseAvancement';
import { oublierLesVisites } from './visiteEvenement';

/**
 * ══ 🔴🔴 POINT 2 — LE MARQUAGE DANS LA FRISE (Arno, 13/12/2026) ═══════════════════════════════════════════════════════════════════════
 *
 * « Lorsqu'il rentre dans le détail de l'événement, il atterrit sur la frise déployée, et les points d'information ajoutés apparaissent en
 * rouge, l'invitant à les survoler ; pareil pour les carrés d'étape. » Point concerné : ROUGE plein, sa fenêtre dit en tête « Ajouté par
 * Prénom NOM le JJ/MM à HHhMM » ; carré concerné : cadre ROUGE épais et « ajouté par … » dessous ; le « i » rouge existant ne change pas.
 * Par défaut, les NON VUES : faites après la visite PRÉCÉDENTE (elles restent rouges tant qu'on est sur la page). Routes simulées, « _TEST ».
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;

type Etape = Record<string, unknown>;
const element = (id: number, type: string, texte: string | null): Etape => ({
  id, reference: null, type, survenuLe: '2026-12-10 18:30:00', heureConnue: false, jourConnu: true, heureFin: null, numero: null, rang: null,
  montantCents: null, texte, auteur: null, source: 'manuelle', certitude: 'fiable', statut: 'vif', messageId: null, aEuUnMail: false, filId: null,
  pieceNom: null, creeParLibelle: 'collegue@exemple.test', creeLe: '2026-12-13 20:00:00', titre: null, rangDevis: null, rangPose: id, poseChoisie: false,
});
const NOUVEAUTES = {
  depuis: '2026-12-13T18:00:00.000Z',
  actions: {
    101: [{ geste: 'ajout', par: 'Alexandra DA SILVA', le: '2026-12-14T08:00:00.000Z' }],          // après la visite précédente : NON VUE
    102: [{ geste: 'ajout', par: 'Alexandra DA SILVA', le: '2026-12-13T19:00:00.000Z' }],          // avant : déjà vue
    201: [{ geste: 'modification', par: 'Cédric MARTIN', le: '2026-12-14T09:00:00.000Z' }],        // un carré modifié : NON VU
  },
};

let hote: HTMLDivElement;
let racine: Root;
let avecNouveautes: boolean;
let precedente: string | null;
let visites: number;
beforeEach(() => {
  oublierLesVisites();
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  Element.prototype.scrollIntoView = vi.fn();
  avecNouveautes = true; precedente = '2026-12-14T07:00:00.000Z'; visites = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith('/visite') && init?.method === 'POST') { visites += 1; return json({ etat: 'ok', precedente, estCreateur: avecNouveautes, depuis: NOUVEAUTES.depuis }); }
    if (u.includes('/frise')) {
      return json({
        etat: 'ok', ouvert: true, ouvertLe: '2026-12-10T17:56:37+01:00', correction: true, evenementReference: 'GES-2026-000060',
        etapes: [element(101, 'note', '_TEST note de la collègue'), element(102, 'note', '_TEST note ancienne'), element(103, 'note', '_TEST note du créateur'),
          element(201, 'devis_recu', '_TEST devis : texte présent, donc « i » rouge')],
        ...(avecNouveautes ? { nouveautes: NOUVEAUTES } : {}),
      });
    }
    return json({ etat: 'ok', message: 'Fait.' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const monter = async () => { await act(async () => { racine.render(createElement(FriseAvancement, { evenementId: 60 })); }); await attendre(); };
const point = (id: number) => hote.querySelector(`.fav-point[data-carte="${id}"]`) as HTMLButtonElement;
/** Le carré d'un élément : son `<li data-carte>` porte l'identifiant, la boîte bordée est `.fav-carre`. */
const carre = (id: number) => hote.querySelector(`li.fav-el--carre[data-carte="${id}"] .fav-carre`) as HTMLElement;
const entrer = async (id: number) => { await act(async () => { point(id).dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); }); };

describe('🔴🔴 le créateur : les nouveautés NON VUES en rouge (par défaut)', () => {
  it('un point ajouté par une collègue après la visite précédente : ROUGE plein ; un point déjà vu, ou du créateur : inchangé', async () => {
    await monter();
    expect(point(101).classList.contains('fav-point--tiers')).toBe(true);
    expect(point(101).getAttribute('data-point-tiers')).toBe('ajout');
    expect(point(102).classList.contains('fav-point--tiers')).toBe(false);
    expect(point(103).classList.contains('fav-point--tiers')).toBe(false);
    expect(point(101).querySelector('.fav-sr')?.textContent).toContain('Ajouté par Alexandra DA SILVA le 14/12 à 09h00');
  });

  it('survolé : la fenêtre dit EN TÊTE « Ajouté par Prénom NOM le JJ/MM à HHhMM » ; un point sans nouveauté : rien de plus', async () => {
    await monter();
    await entrer(101);
    const bulle = hote.querySelector('.fav-flottante .fav-bulle') as HTMLElement;
    expect(bulle.firstElementChild?.className).toBe('fav-bulle-tiers');
    expect(bulle.firstElementChild?.textContent).toBe('Ajouté par Alexandra DA SILVA le 14/12 à 09h00');
    await act(async () => { point(101).dispatchEvent(new MouseEvent('mouseout', { bubbles: true })); });
    await entrer(103);
    expect(hote.querySelector('.fav-flottante .fav-bulle-tiers')).toBeNull();
  });

  it('un carré modifié par un collègue : cadre ROUGE épais et « modifié par … » dessous — le « i » rouge (texte présent) ne change pas', async () => {
    await monter();
    const c = carre(201);
    expect(c.classList.contains('fav-carre--tiers')).toBe(true);
    expect(c.getAttribute('data-carre-tiers')).toBe('modification');
    expect(c.closest('li')?.querySelector('[data-mention-tiers]')?.textContent).toBe('modifié par Cédric MARTIN');
    const i = c.querySelector('.fav-picto-i') as HTMLElement | null;
    expect(i).not.toBeNull();
    expect(i?.classList.contains('fav-picto-i--sans')).toBe(false);
  });

  it('pendant la visite, les nouveautés restent rouges : la frise remontée dans la page ne refait pas la visite', async () => {
    await monter();
    expect(visites).toBe(1);
    act(() => racine.unmount()); racine = createRoot(hote);
    precedente = '2026-12-14T23:00:00.000Z';   // si une seconde visite partait, elle rendrait celle-ci : plus rien de non vu
    await monter();
    expect(visites).toBe(1);
    expect(point(101).classList.contains('fav-point--tiers')).toBe(true);
  });

  it('une nouvelle page (une visite de plus) : ce qui a été vu à la visite précédente n’est plus rouge', async () => {
    precedente = '2026-12-14T23:00:00.000Z';
    await monter();
    expect(hote.querySelectorAll('.fav-point--tiers, .fav-carre--tiers')).toHaveLength(0);
  });
});

describe('🔴🔴 personne d’autre que le créateur ne voit rien', () => {
  it('le serveur n’envoie pas de nouveautés : aucun rouge, aucune mention', async () => {
    avecNouveautes = false;
    await monter();
    expect(hote.querySelectorAll('.fav-point--tiers, .fav-carre--tiers, [data-mention-tiers]')).toHaveLength(0);
  });
});

describe('🔴 les feuilles', () => {
  it('point rouge plein, cadre rouge de 4 px (l’étape à valider garde son contour de 2 px)', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/gestion/FriseAvancement.tsx', 'utf8');
    expect(src).toContain('.fav-point.fav-point--tiers{background:var(--color-svv-red);border-color:var(--color-svv-red)}');
    expect(src).toContain('.fav-carre.fav-carre--tiers,.fav-carre.fav-carre--tiers:hover,.fav-carre.fav-carre--tiers:focus-within{border:4px solid var(--color-svv-red)}');
    expect(src).toContain('.fav-carre--doute{border-color:var(--color-svv-red);border-style:solid}');
  });
});

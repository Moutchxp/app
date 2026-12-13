// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EvenementsDuBien } from './EvenementsDuBien';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) CHAQUE ÉVÉNEMENT EST UN BLOC ENCADRÉ — POINT 2 ══════════════════════════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « Il faut également encapsuler tout le bloc d'un événement […] pour bien dissocier
 * chaque bloc d'événement les uns des autres. »
 *
 * Avec le VRAI bloc « Événements » et des routes simulées (rien n'est écrit, tout est « _TEST ») :
 *   · chaque événement est UNE carte, et tout ce qui lui appartient vit dedans : titre, ligne GES / état / ouvert par,
 *     ligne URGENCE, « Créé par … », frise ;
 *   · deux événements sont deux cartes sœurs : rien de l'un n'est dans la carte de l'autre ;
 *   · la carte est dessinée par des JETONS (bordure marquée, fond de carte, coins arrondis), avec de l'air entre deux
 *     cartes — donc en clair comme en sombre.
 * Ce que cela donne à l'œil (bordure visible, écart mesuré, clair et sombre) : `.captures/creer-evenement-bouton/9-verif-bloc-compact.mjs`.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;

const EVT = (id: number, objet: string, ouvertLe: string, closLe: string | null = null) => ({
  id, reference: `GES-2026-0000${id}`, objet, etat: 'a_traiter', ouvertLe, traiteLe: null, closLe, clos: closLe !== null,
  nbEtapes: 1, derniereEtapeType: null, derniereEtapeLe: null, mongaRefs: [], urgence: 'normale', categorie: null,
  ouvreur: { sorte: 'utilisateur', cle: 'u2', nom: 'Arnaud JOREL' },
  periodes: [{ du: ouvertLe, au: closLe }],
});
const A = EVT(40, '_TEST A — dégât des eaux', '2026-12-10T17:56:37+01:00');
const B = EVT(41, '_TEST B — interphone en panne', '2026-12-10T18:09:38+01:00');
const C = EVT(12, '_TEST C — volet (clos)', '2026-11-02T09:00:00+01:00', '2026-11-20T12:00:00+01:00');

let hote: HTMLDivElement;
let racine: Root;

beforeEach(() => {
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith('/api/admin/gestion/biens/evenements')) return json({ etat: 'ok', evenements: [B, A, C] });
    if ((init?.method ?? 'GET') !== 'GET') return json({ ok: true, etat: 'ok' });
    const frise = /\/evenements\/(\d+)\/frise/.exec(u);
    if (frise) {
      return json({ etat: 'ok', ouvert: frise[1] !== '12', ouvertLe: A.ouvertLe, ouvreur: A.ouvreur,
        ouvertureCreeeLe: frise[1] === '40' ? '2026-12-10 17:56:37' : '2026-12-10 18:09:38', etapes: [] });
    }
    return json({ etat: 'ok' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const monter = async () => {
  await act(async () => { racine.render(createElement(EvenementsDuBien, { lotCle: '900', onEvenementCree: vi.fn() } as never)); });
  await attendre();
};
const cartes = () => [...hote.querySelectorAll('.evb > .evb-liste > .evb-item')] as HTMLElement[];

describe('🔴🔴 chaque événement est une carte, et tout ce qui lui appartient vit dedans', () => {
  it('le titre, la ligne GES / état / ouvert par, la ligne URGENCE, « Créé par … » et la frise sont DANS la carte de leur événement', async () => {
    await monter();
    const [b, a] = cartes();
    expect(cartes()).toHaveLength(2);
    for (const [carte, e, cree] of [[b, B, '18h09'], [a, A, '17h56']] as const) {
      expect(carte.tagName).toBe('LI');
      expect(carte.querySelector('.evb-objet')?.textContent).toBe(e.objet);
      const ligne = carte.querySelector('.evb-bas')?.textContent ?? '';
      expect(ligne).toContain(e.reference);
      expect(ligne).toContain('en cours');
      expect(ligne).toContain('ouvert par Arnaud JOREL');
      expect(carte.querySelector('.gurg')).not.toBeNull();                                  // la ligne URGENCE
      expect(carte.querySelector('.fav-cree-par')?.textContent).toBe(`Créé par Arnaud JOREL le 10/12/2026 à ${cree}`);
      expect(carte.querySelector('.fav-piste')).not.toBeNull();                             // la frise
    }
  });

  it('deux événements = deux cartes sœurs : aucune n’est dans l’autre, et rien de l’une n’est dans la carte de l’autre', async () => {
    await monter();
    const [b, a] = cartes();
    expect(b.parentElement).toBe(a.parentElement);
    expect(b.contains(a) || a.contains(b)).toBe(false);
    expect(b.querySelectorAll('.evb-objet')).toHaveLength(1);
    expect(a.querySelectorAll('.evb-objet')).toHaveLength(1);
    expect(b.querySelectorAll('.fav')).toHaveLength(1);
    expect(a.querySelectorAll('.fav')).toHaveLength(1);
    /* la ligne de titre du bloc (« ÉVÉNEMENTS N » et son bouton) reste HORS des cartes */
    expect(cartes().some((c) => c.contains(hote.querySelector('.evb-ligne-titre')))).toBe(false);
  });

  it('un événement clos de l’Historique est une carte, lui aussi', async () => {
    await monter();
    /* 🔴🔴 (Arno, 13/12/2026) le repli « Historique des événements (N) » est FERMÉ à l'arrivée : on l'ouvre d'un clic (ses lignes, repliées). */
    await act(async () => { (hote.querySelector('.evb-histo-tete') as HTMLButtonElement).click(); });
    await attendre();
    const clos = hote.querySelector('[data-evenement-historique]') as HTMLElement;
    expect(clos.classList.contains('evb-item')).toBe(true);
    expect(clos.querySelector('.evb-objet')?.textContent).toBe(C.objet);
  });
});

describe('🔴 la carte : bordure marquée, fond de carte, coins arrondis, de l’air entre deux — par des jetons, donc en clair comme en sombre', () => {
  const regle = (feuille: string, selecteur: string) => new RegExp(`(?:^|[}\\n])${selecteur.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&')}\\{([^}]*)\\}`).exec(feuille)?.[1] ?? '';

  it('la feuille du bloc dessine la carte', async () => {
    await monter();
    const feuille = hote.querySelector('.evb style')?.textContent ?? '';
    const carte = regle(feuille, '.evb-item');
    expect(carte).toContain('border:1px solid var(--color-svv-line-strong)');
    expect(carte).toContain('background:var(--color-svv-surface)');
    expect(Number(/border-radius:(\d+)px/.exec(carte)?.[1])).toBeGreaterThanOrEqual(10);
    expect(carte).toMatch(/padding:\d+px/);
    /* de l'air entre deux cartes : au moins 12 px */
    expect(Number(/gap:(\d+)px/.exec(regle(feuille, '.evb-liste'))?.[1])).toBeGreaterThanOrEqual(12);
  });

  it('aucune couleur en dur dans la carte : ni hexadécimal, ni rgb — le thème décide', async () => {
    await monter();
    const feuille = hote.querySelector('.evb style')?.textContent ?? '';
    for (const selecteur of ['.evb-item', '.evb-liste']) {
      expect(regle(feuille, selecteur), selecteur).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    }
  });
});

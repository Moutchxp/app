// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EvenementsDuBien } from './EvenementsDuBien';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) L'ORDRE DES ÉVÉNEMENTS D'UN BIEN — POINT 4 ═══════════════════════════════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « Lorsqu'il y a plusieurs événements, ils doivent s'afficher les uns en dessous des
 * autres du plus récent en haut au plus ancien en bas. »
 *
 * Avec le VRAI bloc « Événements » et une route simulée qui rend les événements DANS LE DÉSORDRE (rien n'est écrit,
 * tout est « _TEST ») :
 *   · les blocs des événements en cours s'empilent du plus récemment OUVERT au plus ancien — c'est l'écran qui range,
 *     il ne se fie pas à l'ordre de la réponse ;
 *   · la liste de l'Historique (les clos) suit la même date : l'ouverture, et non plus la clôture.
 * La règle pure (`ordreParOuverture`) est éprouvée dans `app/lib/gestion/historiqueEvenements.test.ts`.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;

const EVT = (id: number, objet: string, ouvertLe: string, closLe: string | null = null) => ({
  id, reference: `GES-2026-0000${id}`, objet, etat: 'a_traiter', ouvertLe, traiteLe: null, closLe, clos: closLe !== null,
  nbEtapes: 1, derniereEtapeType: null, derniereEtapeLe: null, mongaRefs: [], urgence: null, categorie: null,
  ouvreur: { sorte: 'utilisateur', cle: 'u2', nom: 'Arnaud JOREL' },
  periodes: [{ du: ouvertLe, au: closLe }],
});
const A = EVT(40, '_TEST A — ouvert à 17h56', '2026-12-10T17:56:37+01:00');
const B = EVT(41, '_TEST B — ouvert à 18h09', '2026-12-10T18:09:38+01:00');
const D = EVT(43, '_TEST D — ouvert à 19h17', '2026-12-10T19:17:44+01:00');
/* deux clos qui se CHEVAUCHENT : C1 est ouvert le premier et clos le dernier */
const C1 = EVT(11, '_TEST C1 — ouvert en janvier, clos en septembre', '2026-01-10T09:00:00+01:00', '2026-09-30T12:00:00+02:00');
const C2 = EVT(12, '_TEST C2 — ouvert en février, clos en mars', '2026-02-15T09:00:00+01:00', '2026-03-01T12:00:00+01:00');

let hote: HTMLDivElement;
let racine: Root;
let evenements: unknown[];

beforeEach(() => {
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith('/api/admin/gestion/biens/evenements')) return json({ etat: 'ok', evenements });
    if ((init?.method ?? 'GET') !== 'GET') return json({ ok: true, etat: 'ok' });
    if (/\/evenements\/\d+\/frise/.test(u)) return json({ etat: 'ok', ouvert: true, ouvertLe: A.ouvertLe, etapes: [] });
    return json({ etat: 'ok' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const monter = async (props: Record<string, unknown> = {}) => {
  await act(async () => { racine.render(createElement(EvenementsDuBien, { lotCle: '900', ...props } as never)); });
  await attendre();
};
const blocs = () => [...hote.querySelectorAll('.evb > .evb-liste > .evb-item .evb-objet')].map((x) => x.textContent);

describe('🔴🔴 plusieurs événements sur un bien : du plus récent en haut au plus ancien en bas', () => {
  it('les blocs des événements en cours sont rangés par date d’OUVERTURE décroissante, quel que soit l’ordre de la réponse', async () => {
    for (const reponse of [[A, C1, B, D, C2], [D, B, A], [B, D, C2, A, C1], [A, B, D]]) {
      evenements = reponse;
      await monter({ onEvenementCree: vi.fn() });
      expect(blocs(), JSON.stringify(reponse.map((e) => e.id))).toEqual([D.objet, B.objet, A.objet]);
      await act(async () => { racine.unmount(); });
      racine = createRoot(hote);
    }
  });

  it('à date d’ouverture égale : le dernier créé est en haut', async () => {
    const jumeau = { ...EVT(44, '_TEST jumeau de D', D.ouvertLe) };
    evenements = [D, A, jumeau];
    await monter();
    expect(blocs()).toEqual([jumeau.objet, D.objet, A.objet]);
  });

  it('un événement créé à l’instant entre en tête : il est le plus récent', async () => {
    evenements = [B, A];
    await monter({ signalRelire: 0 });
    expect(blocs()).toEqual([B.objet, A.objet]);
    evenements = [A, B, D];   // la réponse relue le rend en dernier : l'écran le met quand même en tête
    await monter({ signalRelire: 1 });
    expect(blocs()).toEqual([D.objet, B.objet, A.objet]);
  });

  it('🔴 l’Historique des événements (les clos) suit la même date : l’ouverture, et non plus la clôture', async () => {
    evenements = [C1, A, C2];
    await monter();
    const repli = hote.querySelector('[data-historique-evenements] .evb-histo-tete') as HTMLButtonElement;
    expect(repli.textContent).toContain('Historique des événements (2)');
    /* 🔴🔴 (Arno, 13/12/2026, second lot) le repli « Historique des événements (N) » est FERMÉ à l'arrivée : on l'ouvre d'un clic. */
    expect(repli.getAttribute('aria-expanded')).toBe('false');
    await act(async () => { repli.click(); });
    await attendre();
    expect(repli.getAttribute('aria-expanded')).toBe('true');
    /* C2 (ouvert en février) passe devant C1 (ouvert en janvier), bien que C1 ait été clos APRÈS lui */
    expect([...hote.querySelectorAll('[data-evenement-historique] .evb-objet')].map((x) => x.textContent)).toEqual([C2.objet, C1.objet]);
    /* les clos restent dans l'Historique, sous les blocs des événements en cours : ce lot n'y touche pas */
    expect(blocs()).toEqual([A.objet]);
    expect(hote.querySelector('.evb > .evb-liste')!.compareDocumentPosition(hote.querySelector('[data-historique-evenements]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

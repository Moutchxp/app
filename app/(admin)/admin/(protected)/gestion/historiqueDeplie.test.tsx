// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { EvenementsDuBien } from './EvenementsDuBien';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) L'HISTORIQUE DES ÉVÉNEMENTS EST DÉPLIÉ À L'OUVERTURE DE LA FICHE — POINT 6 ══════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « Enfin, la ou les lignes d'événements dans un historique de bien doivent être déployées par
 * défaut. » Et, sur les événements clos : « on GARDE le repli « Historique des événements (N) », mais il s'affiche DÉPLIÉ par
 * défaut ».
 *
 * ══ 🔴🔴 (Arno, 13/12/2026) … MAIS CHAQUE ÉVÉNEMENT CLÔTURÉ Y EST UNE LIGNE, REPLIÉE PAR DÉFAUT ═════════════════════════════════
 * « les événements qui sont clôturés doivent être affichés sur une seule ligne dans la catégorie historique et non ouverts comme
 * c'est le cas actuellement. […] en cliquant dessus on peut ouvrir la frise construite à l'époque pour la visualiser, avec la
 * possibilité de rouvrir l'événement si besoin ». Le repli reste OUVERT (10/12) ; ses événements, eux, ne le sont plus d'office.
 *
 * ══ 🔴🔴 (Arno, 13/12/2026, second lot) … ET LE REPLI LUI-MÊME EST DE NOUVEAU FERMÉ À L'ARRIVÉE ═══════════════════════════════════
 * « La ligne d'historique doit avoir cette apparence par défaut [repliée] avec le nombre de lignes que cette catégorie contient entre
 * parenthèses, et quand on clique dessus on voit les lignes d'événements clos. »
 *
 * Le VRAI bloc « Événements », routes simulées (rien n'est écrit, tout est « _TEST ») :
 *   · à l'arrivée, seule la ligne « Historique des événements (N) », REPLIÉE ; aucune ligne d'événement clos, aucune frise close lue ;
 *   · un clic l'ouvre : chaque événement clos y est une ligne REPLIÉE ; un clic sur une ligne la déplie — ses périodes, sa frise complète
 *     en lecture seule, « Rouvrir » ;
 *   · ce qu'on a ouvert ou déplié le reste quand le bloc se relit ; un événement qui entre dans l'Historique plus tard y arrive replié ;
 *   · rien n'est retiré. La ligne elle-même (son contenu, le clavier, le défilement) : `historiqueLignesCloses.test.tsx`.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;

const EVT = (id: number, objet: string, ouvertLe: string, closLe: string | null) => ({
  id, reference: `GES-2026-0000${id}`, objet, etat: 'a_traiter', ouvertLe, traiteLe: null, closLe, clos: closLe !== null,
  nbEtapes: 1, derniereEtapeType: null, derniereEtapeLe: null, mongaRefs: [], urgence: 'normale', categorie: 'travaux',
  ouvreur: { sorte: 'utilisateur', cle: 'u2', nom: '_TEST Collaborateur' },
  periodes: [{ du: ouvertLe, au: closLe, ouvertLe, ouvertPar: '_TEST Collaborateur', closLe, closPar: closLe === null ? null : '_TEST Collaborateur' }],
});
const EN_COURS = EVT(40, '_TEST en cours', '2026-12-10T17:56:37+01:00', null);
const CLOS_1 = EVT(11, '_TEST clos 1 — volet', '2026-11-02T09:00:00+01:00', '2026-11-20T12:00:00+01:00');
const CLOS_2 = EVT(12, '_TEST clos 2 — interphone', '2026-10-05T09:00:00+02:00', '2026-10-28T12:00:00+01:00');

let hote: HTMLDivElement;
let racine: Root;
let evenements: unknown[];
let frises: string[];

beforeEach(() => {
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  Element.prototype.scrollIntoView = vi.fn();
  evenements = [EN_COURS, CLOS_1, CLOS_2];
  frises = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith('/api/admin/gestion/biens/evenements')) return json({ etat: 'ok', evenements });
    if ((init?.method ?? 'GET') !== 'GET') return json({ ok: true, etat: 'ok' });
    const f = /\/evenements\/(\d+)\/frise/.exec(u);
    if (f) { frises.push(f[1]); return json({ etat: 'ok', ouvert: f[1] === '40', ouvertLe: EN_COURS.ouvertLe, etapes: [] }); }
    return json({ etat: 'ok' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const monter = async (props: Record<string, unknown> = {}) => {
  await act(async () => { racine.render(createElement(EvenementsDuBien, { lotCle: '900', onEvenementCree: vi.fn(), ...props } as never)); });
  await attendre();
};
const clic = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await attendre(); };
const repli = () => hote.querySelector('[data-historique-evenements] .evb-histo-tete') as HTMLButtonElement;
const ligne = (id: number) => hote.querySelector(`[data-evenement-historique="${id}"]`) as HTMLElement | null;
const tete = (id: number) => ligne(id)?.querySelector('.evb-tete') as HTMLButtonElement;

describe('🔴🔴 à l’arrivée : le repli « Historique des événements (N) » est FERMÉ (Arno, 13/12/2026, second lot)', () => {
  it('seule la ligne du repli, REPLIÉE, avec le nombre des clos ; aucune ligne d’événement clos, aucune frise close lue', async () => {
    await monter();
    expect(repli().textContent).toBe('▶Historique des événements (2)');
    expect(repli().getAttribute('aria-expanded')).toBe('false');
    expect(repli().querySelector('.evb-triangle')?.classList.contains('evb-triangle--ouvert')).toBe(false);
    expect(hote.querySelectorAll('[data-evenement-historique]')).toHaveLength(0);
    expect(new Set(frises)).toEqual(new Set(['40']));
  });

  it('un clic l’OUVRE : chaque événement clos y est une ligne REPLIÉE — rien de son corps monté, sa frise pas lue', async () => {
    await monter();
    await clic(repli());
    expect(repli().getAttribute('aria-expanded')).toBe('true');
    expect(repli().querySelector('.evb-triangle')?.classList.contains('evb-triangle--ouvert')).toBe(true);
    expect(hote.querySelectorAll('[data-evenement-historique]')).toHaveLength(2);
    for (const e of [CLOS_1, CLOS_2]) {
      expect(tete(e.id).getAttribute('aria-expanded'), e.objet).toBe('false');
      const l = ligne(e.id)!;
      expect(l.querySelector('[data-ligne-close] .evb-objet')?.textContent, e.objet).toBe(e.objet);
      expect(l.querySelector('[data-liste-periodes]'), e.objet).toBeNull();
      expect(l.querySelector('section.fav'), e.objet).toBeNull();
      expect(l.querySelector('[data-rouvrir]'), e.objet).toBeNull();
    }
    /* seule la frise de l'événement EN COURS est lue à l'arrivée */
    expect(new Set(frises)).toEqual(new Set(['40']));
  });

  it('un clic sur une ligne la DÉPLIE : ses périodes, sa frise complète en lecture seule, « Rouvrir »', async () => {
    await monter();
    await clic(repli());
    for (const e of [CLOS_1, CLOS_2]) {
      await clic(tete(e.id));
      expect(tete(e.id).getAttribute('aria-expanded'), e.objet).toBe('true');
      const l = ligne(e.id)!;
      expect(l.querySelectorAll('[data-liste-periodes] li'), e.objet).toHaveLength(1);
      expect(l.querySelector('section.fav')?.getAttribute('data-lecture-seule'), e.objet).toBe('oui');
      expect(l.querySelector(`[data-rouvrir="${e.id}"]`)?.textContent, e.objet).toBe('Rouvrir');
    }
    expect(new Set(frises)).toEqual(new Set(['40', '11', '12']));
  });

  it('l’événement en cours reste déplié, avec sa frise, comme avant', async () => {
    await monter();
    const enCours = hote.querySelector('.evb > .evb-liste > .evb-item') as HTMLElement;
    expect(enCours.querySelector('.evb-tete')?.getAttribute('aria-expanded')).toBe('true');
    expect(enCours.querySelector('section.fav')?.getAttribute('data-lecture-seule')).toBeNull();
  });
});

describe('🔴🔴 on ouvre, on déplie et on replie à la main', () => {
  it('le repli s’ouvre d’un clic et se referme d’un autre', async () => {
    await monter();
    await clic(repli());
    expect(repli().getAttribute('aria-expanded')).toBe('true');
    expect(hote.querySelectorAll('[data-evenement-historique]')).toHaveLength(2);
    await clic(repli());
    expect(repli().getAttribute('aria-expanded')).toBe('false');
    expect(hote.querySelector('[data-evenement-historique]')).toBeNull();
  });

  it('un événement se déplie d’un clic sur sa ligne ; les autres gardent le leur ; un nouveau clic le replie', async () => {
    await monter();
    await clic(repli());
    await clic(tete(CLOS_1.id));
    expect(tete(CLOS_1.id).getAttribute('aria-expanded')).toBe('true');
    expect(ligne(CLOS_1.id)!.querySelector('section.fav')).not.toBeNull();
    expect(tete(CLOS_2.id).getAttribute('aria-expanded')).toBe('false');
    await clic(tete(CLOS_1.id));
    expect(tete(CLOS_1.id).getAttribute('aria-expanded')).toBe('false');
    expect(ligne(CLOS_1.id)!.querySelector('section.fav')).toBeNull();
    expect(ligne(CLOS_1.id)!.querySelector('.evb-objet')?.textContent).toBe(CLOS_1.objet);   // la ligne reste, repliée
  });

  it('🔴 ce qu’on a OUVERT et DÉPLIÉ le reste quand le bloc se relit (après un geste) ; un événement nouvellement clos arrive REPLIÉ', async () => {
    await monter({ signalRelire: 0 });
    await clic(repli());
    await clic(tete(CLOS_1.id));
    /* le bloc se relit : un événement de plus dans l'Historique (on vient de le clore) */
    const CLOS_3 = EVT(13, '_TEST clos 3 — tout juste clos', '2026-12-01T09:00:00+01:00', '2026-12-10T19:00:00+01:00');
    evenements = [EN_COURS, CLOS_1, CLOS_2, CLOS_3];
    await monter({ signalRelire: 1 });
    expect(repli().textContent).toBe('▶Historique des événements (3)');
    expect(repli().getAttribute('aria-expanded')).toBe('true');           // ouvert à la main : il le reste
    expect(tete(CLOS_1.id).getAttribute('aria-expanded')).toBe('true');    // déplié à la main : il le reste
    expect(tete(CLOS_2.id).getAttribute('aria-expanded')).toBe('false');
    expect(tete(CLOS_3.id).getAttribute('aria-expanded')).toBe('false');   // le nouveau arrive replié, comme tout clos
  });

  it('le repli refermé à la main le reste aussi quand le bloc se relit', async () => {
    await monter({ signalRelire: 0 });
    await clic(repli());
    await clic(repli());
    await monter({ signalRelire: 1 });
    expect(repli().getAttribute('aria-expanded')).toBe('false');
  });
});

describe('🔴 l’événement visé (le gros bouton de l’écran partagé) : déplié et rejoint, même clos', () => {
  it('visé et clos : le repli est ouvert, l’événement déplié, et la fiche s’y pose une fois', async () => {
    await monter({ evenementVise: CLOS_2.id });
    expect(repli().getAttribute('aria-expanded')).toBe('true');
    expect(tete(CLOS_2.id).getAttribute('aria-expanded')).toBe('true');
    expect(tete(CLOS_1.id).getAttribute('aria-expanded')).toBe('false');   // (13/12) les autres clos : des lignes repliées
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('🔴🔴 visé et EN COURS : le repli de l’historique reste FERMÉ, comme à toute arrivée (Arno, 13/12/2026, second lot)', async () => {
    await monter({ evenementVise: EN_COURS.id });
    expect(repli().getAttribute('aria-expanded')).toBe('false');
    expect(hote.querySelectorAll('[data-evenement-historique]')).toHaveLength(0);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);   // la fiche se pose sur l'événement en cours visé
  });
});

describe('🔴🔴 le repli au clavier (Arno, 13/12/2026, second lot : « Clic, ou Entrée / Espace »)', () => {
  it('c’est un vrai bouton : il prend le focus, et Entrée / Espace le déclenchent sans code à part ; aria-expanded dit son état', async () => {
    await monter();
    const r = repli();
    expect(r).toBeInstanceOf(HTMLButtonElement);
    expect(r.type).toBe('button');
    expect(r.disabled).toBe(false);
    r.focus();
    expect(document.activeElement).toBe(r);
    /* aucun gestionnaire de touche à part : le navigateur traduit Entrée / Espace en clic sur un bouton (jsdom ne simule pas
       cette traduction : on éprouve le clic qu'elle produit) */
    expect(r.getAttribute('aria-expanded')).toBe('false');
    await clic(r);
    expect(repli().getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(repli());                         // le focus reste sur le repli
  });
});

describe('🔴 rien n’est retiré, et le reste de la fiche n’est pas touché', () => {
  it('sans événement clos, pas de repli — comme avant', async () => {
    evenements = [EN_COURS];
    await monter();
    expect(hote.querySelector('[data-historique-evenements]')).toBeNull();
  });

  it('les autres replis de la fiche ne sont pas touchés : « Historique des locataires » et « Historique des tâches » restent repliés au départ', () => {
    const annuaire = readFileSync('app/(admin)/admin/(protected)/gestion/Annuaire.tsx', 'utf8');
    const taches = readFileSync('app/(admin)/admin/(protected)/gestion/HistoriqueTaches.tsx', 'utf8');
    expect(taches).toContain('const [ouvert, setOuvert] = useState(false);');
    expect(annuaire).toContain('Historique des locataires <span className="gst-compte">{passes.length}</span>');
  });
});

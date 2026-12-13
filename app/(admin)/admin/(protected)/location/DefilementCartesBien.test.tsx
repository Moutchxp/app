// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CartesDuBloc, CSS_RATTACHEMENT } from './RattachementProprietaires';
import { CSS_CARTES } from '../gestion/CartesPersonnes';

/**
 * 🔴🔴 Arno (13/12/2026) — « Nouveau bien » : « S'il y a beaucoup de copropriétaires, on doit pouvoir faire défiler les cartes de gauche à droite et de
 * droite à gauche, sans les superposer ; quand c'est possible, un repère (une flèche qui clignote) invite à défiler. » Même règle pour la rangée
 * « Contacts ». jsdom ne mesure rien : les largeurs et positions sont posées à la main ; le rendu réel est vérifié au banc Chrome (captures du lot).
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root;
const proprietaire = (id: number) => ({ id, nom: `_TEST ${id}`, telephone: null, email: null, biens: [] });
const contact = (id: number) => ({ id, lotId: 1, email: `c${id}@exemple.fr`, nom: `CONTACT ${id}`, qualite: null, biens: [], telephone: null });
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const rendre = async (n: number, nContacts = 0) => {
  await act(async () => {
    root.render(createElement(CartesDuBloc, {
      proprietaires: Array.from({ length: n }, (_, i) => proprietaire(i + 1)), contacts: Array.from({ length: nContacts }, (_, i) => contact(i + 1)) as never, saisis: [],
      onRetirerProprietaire: () => {}, onRetirerContact: () => {}, onRetirerSaisi: () => {},
      suiteProprietaires: createElement('div', { className: 'loc-ajout-copro', 'data-ajout-copro': '' }, '+ Ajouter'),
    }));
  });
};
/** La piste mesurée à la main : sa largeur visible, sa largeur totale, sa position, et la gauche de chaque carte (relative au bord de la piste). */
const mesurer = async (piste: HTMLElement, o: { client: number; total: number; gauche: number; cartes: number[] }) => {
  Object.defineProperty(piste, 'clientWidth', { configurable: true, value: o.client });
  Object.defineProperty(piste, 'scrollWidth', { configurable: true, value: o.total });
  Object.defineProperty(piste, 'scrollLeft', { configurable: true, writable: true, value: o.gauche });
  piste.getBoundingClientRect = () => ({ left: 100, right: 100 + o.client, top: 0, bottom: 300, width: o.client, height: 300, x: 100, y: 0, toJSON: () => ({}) }) as DOMRect;
  [...piste.children].forEach((c, i) => {
    (c as HTMLElement).getBoundingClientRect = () => ({ left: 100 + (o.cartes[i] ?? 0), right: 0, top: 0, bottom: 0, width: 384, height: 300, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  });
  await act(async () => { piste.dispatchEvent(new Event('scroll')); });
};
const fleches = () => ({ g: container.querySelector('[data-proprietaires] .cp-fleche--g'), d: container.querySelector('[data-proprietaires] .cp-fleche--d') });

describe('🔴🔴 les cartes propriétaires sur UNE ligne qui défile', () => {
  it('propriétaires (et « + Ajouter ») dans la même piste qui défile ; idem pour les contacts ; jamais de retour à la ligne', async () => {
    await rendre(5, 2);
    const piste = container.querySelector('[data-proprietaires] [data-piste-cartes]') as HTMLElement;
    expect(piste.classList.contains('loc-cartes-rangee')).toBe(true);
    expect(piste.querySelectorAll('[data-carte-proprietaire]')).toHaveLength(5);
    expect(piste.lastElementChild?.hasAttribute('data-ajout-copro')).toBe(true);
    expect(container.querySelector('[data-contacts-proprietaire] [data-piste-cartes].loc-cartes-rangee')?.querySelectorAll('[data-carte-contact-existant]')).toHaveLength(2);
    expect(CSS_RATTACHEMENT).toContain('.cp-piste.loc-cartes-rangee{flex-wrap:nowrap;gap:12px}');
    expect(CSS_RATTACHEMENT).toContain('.cp-piste.loc-cartes-rangee>*{flex:0 0 auto;width:min(24rem,calc(100% - 2.5rem));max-width:none;box-sizing:border-box}');
  });

  it('la flèche n’apparaît que du côté où il reste des cartes, clignote, et disparaît au bout', async () => {
    await rendre(5);
    const piste = container.querySelector('[data-proprietaires] [data-piste-cartes]') as HTMLElement;
    await mesurer(piste, { client: 800, total: 800, gauche: 0, cartes: [0, 396] });
    expect(fleches()).toEqual({ g: null, d: null });
    await mesurer(piste, { client: 800, total: 2400, gauche: 0, cartes: [0, 396, 792, 1188, 1584, 1980] });
    expect(fleches().g).toBeNull();
    expect(fleches().d?.classList.contains('cp-fleche--clignote')).toBe(true);
    await mesurer(piste, { client: 800, total: 2400, gauche: 800, cartes: [-800, -404, -8, 388, 784, 1180] });
    expect(fleches().g?.classList.contains('cp-fleche--clignote')).toBe(true);
    expect(fleches().d).not.toBeNull();
    await mesurer(piste, { client: 800, total: 2400, gauche: 1600, cartes: [-1600, -1204, -808, -412, -16, 380] });
    expect(fleches().d).toBeNull();
    expect(fleches().g).not.toBeNull();
  });

  it('un clic fait défiler d’UNE carte (la suivante vient au bord) ; sans animation si l’on en a demandé moins', async () => {
    await rendre(5);
    const piste = container.querySelector('[data-proprietaires] [data-piste-cartes]') as HTMLElement;
    const defiler = vi.fn(); piste.scrollBy = defiler as unknown as typeof piste.scrollBy;
    await mesurer(piste, { client: 800, total: 2400, gauche: 0, cartes: [0, 396, 792, 1188, 1584, 1980] });
    await act(async () => { (fleches().d as HTMLButtonElement).click(); });
    expect(defiler).toHaveBeenLastCalledWith({ left: 396, behavior: 'smooth' });
    await mesurer(piste, { client: 800, total: 2400, gauche: 396, cartes: [-396, 0, 396, 792, 1188, 1584] });
    await act(async () => { (fleches().g as HTMLButtonElement).click(); });
    expect(defiler).toHaveBeenLastCalledWith({ left: -396, behavior: 'smooth' });
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    await act(async () => { (fleches().d as HTMLButtonElement).click(); });
    expect(defiler).toHaveBeenLastCalledWith({ left: 396, behavior: 'auto' });
  });

  it('le clignotement est doux, et s’arrête si l’on a demandé moins d’animations ; les autres rangées ne changent pas', () => {
    expect(CSS_CARTES).toContain('.cp-fleche--clignote{animation:cp-fleche-clignote 1.6s ease-in-out infinite}');
    expect(CSS_CARTES).toContain('@keyframes cp-fleche-clignote{0%,100%{opacity:1}50%{opacity:.4}}');
    expect(CSS_CARTES).toContain('@media (prefers-reduced-motion: reduce){ .cp-fleche--clignote{animation:none} }');
    // l'option est propre au bloc « Propriétaire(s) » de « Nouveau bien » : les rangées de « Nouveau propriétaire », du dossier de location… inchangées
    expect(readFileSync('app/(admin)/admin/(protected)/location/SaisieCartes.tsx', 'utf8')).toContain('<Rangee nb={cartes.length + 1} classe="loc-cartes-creation">');
    expect(readFileSync('app/(admin)/admin/(protected)/location/ModaleDossierLocation.tsx', 'utf8')).toContain('<Rangee nb={l.locataires.length} classe="mdl-cartes">');
  });
});

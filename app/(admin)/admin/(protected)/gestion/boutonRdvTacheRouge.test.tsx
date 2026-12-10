// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { BoutonTache, CSS_BOUTON } from './TachesDuBien';
import { jourParisDe, type Tache } from '../../../../lib/gestion/taches';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) LE BOUTON « + RDV / TÂCHE » DE LA FICHE DU BIEN : TRAME ROUGE, ÉCRITURE BLANCHE — POINT 3 ═════════
 *
 * DEMANDE D'ARNO, mot pour mot : « [Bouton « + RDV / Tâche »] appliquer une trame rouge sur ce bouton avec écriture blanche. »
 *
 * Le VRAI bouton, route des tâches simulée (rien n'est écrit, tout est « _TEST ») :
 *   · il porte les classes du bouton principal — EXACTEMENT celles de « Nouveau message » et de « Créer un événement » —,
 *     avec ou sans tâche en attente ; le rouge et le blanc viennent d'elles, en clair comme en sombre ;
 *   · sa feuille n'écrit plus aucune couleur ;
 *   · même libellé, même action (la fenêtre de création), et « N en attente » sous le libellé quand des tâches attendent.
 * Les couleurs réellement affichées, dans les deux thèmes : `.captures/creer-evenement-bouton/11-verif-champs-picto-entete.mjs`.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const PRINCIPAL = 'svv-btn svv-btn-primary gst-btn';
/** Une tâche, à la forme que la route rend (celle de `TachesDuBien.repli.ecran.test.ts`). */
const tache = (id: number, etat: Tache['etat']): Tache => ({
  id, lotId: 27, lotCle: '26', adresseBien: '7 avenue _TEST', evenement: null, objet: `_TEST tâche ${id}`, note: null,
  jour: jourParisDe(new Date()), heure: null, rappels: [], etat, confieeA: 2, confieeALibelle: '_TEST Collaborateur',
  creeLe: '', creeParLibelle: '', majLe: '2026-12-10T08:00:00.000Z', faiteLe: etat === 'faite' ? new Date().toISOString() : null,
  faiteParLibelle: null, annuleeLe: null, annuleeParLibelle: null, nbContacts: 0,
});
let taches: Tache[];
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  taches = [];
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ etat: 'ok', taches, moi: 2, tronque: false })));
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.unstubAllGlobals(); });

const calmer = async () => { await act(async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); }); };
const monter = async () => {
  await act(async () => { root.render(createElement(BoutonTache, { lotId: 27, lotCle: '26', adresse: '7 avenue _TEST' })); });
  await calmer();
};
const bouton = () => container.querySelector('button') as HTMLButtonElement;

describe('🔴🔴 les classes du bouton principal, avec ou sans tâche en attente', () => {
  it('aucune tâche en attente : exactement les classes du bouton principal, et le libellé d’avant', async () => {
    taches = [tache(4, 'faite')];
    await monter();
    expect(bouton().className).toBe(PRINCIPAL);
    expect(bouton().textContent).toBe('+ RDV / Tâche');
  });

  it('des tâches en attente : les mêmes classes (plus le repère de l’état), et « 2 en attente » sous le libellé', async () => {
    taches = [tache(1, 'a_faire'), tache(2, 'a_faire'), tache(3, 'faite')];
    await monter();
    expect(bouton().className).toBe(`${PRINCIPAL} tch-btn-attente`);
    expect(bouton().classList.contains('svv-btn-outline')).toBe(false);
    expect(bouton().querySelector('.tch-btn-attente-mots > span')?.textContent).toBe('+ RDV / Tâche');
    expect(bouton().querySelector('small')?.textContent).toBe('2 en attente');
    expect(bouton().getAttribute('data-en-attente')).toBe('2');
  });

  it('ce sont EXACTEMENT les classes de « Nouveau message » (colonne de gauche) et de « Créer un événement »', () => {
    const boite = readFileSync('app/(admin)/admin/(protected)/gestion/PleinEcranBoite.tsx', 'utf8');
    const evenements = readFileSync('app/(admin)/admin/(protected)/gestion/EvenementsDuBien.tsx', 'utf8');
    expect(boite.slice(boite.lastIndexOf('<button', boite.indexOf('Nouveau message\n')), boite.indexOf('Nouveau message\n'))).toContain(`className="${PRINCIPAL}"`);
    expect(evenements).toContain(`className="${PRINCIPAL} evb-creer"`);
  });

  it('le clic ouvre toujours la fenêtre de création', async () => {
    await monter();
    await act(async () => { bouton().click(); });
    await calmer();
    expect(container.querySelector('.tchf-titre')?.textContent).toContain('Nouveau RDV / tâche');
  });
});

describe('🔴🔴 aucune couleur écrite : le rouge et le blanc viennent du bouton principal, en clair comme en sombre', () => {
  it('la feuille du bouton ne porte plus ni rouge fixe, ni blanc, ni couleur d’aucune sorte', () => {
    expect(CSS_BOUTON).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|var\(--color/);
    expect(CSS_BOUTON).not.toMatch(/background|(^|[;{])color:|border-color|outline/);
    /* il reste la mise en page du libellé sur deux lignes */
    expect(CSS_BOUTON).toContain('.tch-btn-attente-mots{display:inline-flex;flex-direction:column;align-items:center;line-height:1.1}');
    expect(CSS_BOUTON).toContain('.tch-btn-attente-nb{');
  });

  it('la feuille commune peint le bouton principal avec le JETON rouge — celui qui suit le thème — et du blanc', () => {
    const globals = readFileSync('app/globals.css', 'utf8');
    expect(globals).toContain('.svv-btn-primary{background:var(--color-svv-red);color:#fff;');
    /* le jeton existe en clair et en sombre */
    expect(globals).toMatch(/--color-svv-red: #a30402;/);
    expect(globals).toMatch(/--color-svv-red: #ff6b6b;/);
  });

  it('un seul bouton « + RDV / Tâche » sur la fiche du bien : celui-ci, dans l’en-tête', () => {
    const annuaire = readFileSync('app/(admin)/admin/(protected)/gestion/Annuaire.tsx', 'utf8');
    expect(annuaire.split('<BoutonTache ')).toHaveLength(2);
  });
});

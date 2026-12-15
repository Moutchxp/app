// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SuiviComplements } from './SuiviComplements';

/**
 * 🔴🔴 Arno (15/12/2026, 23h52) — « Ne conserve la modale que pour la validation finale, lorsque l'on choisit l'une des 2 options [Classer définitivement /
 * Redemander], à condition qu'au moins une des informations envoyées par le propriétaire n'ait pas été validée (permettre de confirmer ou de revenir pour
 * vérifier). »
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
const champ = (cle: string, libelle: string, x: Record<string, unknown>) => ({ cle, libelle, etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null,
  valeur: null, prisEnCompte: false, prisLe: null, prisPar: null, ...x });
const A_VALIDER = [
  champ('idFiscal', 'Identifiant fiscal du bien', { etat: 'recu', origine: 'proprietaire', rempli_le: '2026-12-04T11:00:00Z', propose: '123456789012', valeur: '123456789012' }),
  champ('numLotCopro', 'N° de lot de copropriété', { etat: 'propose', rempli_le: '2026-12-04T11:00:00Z', propose: '14' }),
];
const VALIDES = A_VALIDER.map((c) => ({ ...c, etat: 'recu', origine: 'proprietaire', prisEnCompte: true, prisLe: '2026-12-05T12:00:00Z', prisPar: 'collegue' }));
const MANQUANTE = champ('surfaceCarrezM2', 'Surface Carrez/Boutin (m²)', {});
let champs: Record<string, unknown>[];
const demande = () => ({ id: 7, statut: 'retour_partiel', motifArret: null, classementMotif: null, lotId: 9, proprietaireId: 1, proprietaire: 'Paul DUPONT', email: 'p@exemple.test',
  adresse: '3 rue du Port', creeLe: '2026-12-05T10:00:00Z', creePar: 'collegue', dernierMailLe: null, relancesFaites: 1, relancesMax: 5, rythmeJours: 2, relancesActives: false,
  prochaineRelanceLe: null, champsDemandes: champs.map((c) => c.cle), champs, historique: [], commentaires: [], aDemander: ['surfaceCarrezM2'] });
let container: HTMLDivElement; let root: Root; let posts: Record<string, unknown>[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); posts = [];
  champs = [...A_VALIDER, MANQUANTE];
  history.replaceState(null, '', '/admin/location/complements?demande=7');
  Element.prototype.scrollIntoView = function scrollIntoView() {};
  global.fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
    return ok({ disponible: true, compteurs: { total: 1, en_attente: 0, retour_partiel: 1, completee: 0, arretee: 0, classee: 0, a_valider: 1, a_traiter: 1 }, demandes: [demande()] });
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); document.body.innerHTML = ''; vi.restoreAllMocks(); history.replaceState(null, '', '/'); });
const calmer = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const clic = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const ouvrir = async () => { await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer(); };
const boutonFenetre = (mot: string) => [...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === mot) ?? null;
const titre = () => $('[data-fenetre-carte] #cpf-titre')?.textContent ?? null;

describe('« Classer définitivement » et « Redemander » : la vérification, s’il reste des informations à valider', () => {
  it('🔴 « Classer définitivement » : la vérification les LISTE ; « Revenir vérifier » (le focus) ramène à la première ; « Confirmer » mène au motif', async () => {
    await ouvrir();
    await clic($('[data-cpls-choix] [data-cpls-classer]'));
    expect(titre()).toBe('Classer définitivement ?');
    expect($('[data-fenetre-carte] .cpf-texte')!.textContent).toBe('2 informations envoyées par le propriétaire ne sont pas encore validées. Confirmer quand même, ou revenir les vérifier ?');
    // dans l'ordre de l'écran (la carte « Copropriété » : le n° de lot, puis l'identifiant fiscal)
    expect([...document.querySelectorAll('[data-fenetre-carte] .cpf-liste li')].map((l) => l.textContent))
      .toEqual(['N° de lot de copropriété : « 14 »', 'Identifiant fiscal du bien : « 123456789012 »']);
    expect([...document.querySelectorAll('[data-fenetre-carte] button')].map((b) => b.textContent)).toEqual(['Revenir vérifier', 'Confirmer']);
    expect(document.activeElement?.textContent).toBe('Revenir vérifier');
    await clic(boutonFenetre('Revenir vérifier'));
    await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
    expect([$('[data-fenetre-carte]'), posts.length]).toEqual([null, 0]);
    // le focus sur la première information à valider de l'écran (la première de la liste) : son « Valider »
    expect(document.activeElement?.getAttribute('data-cpls-valider')).toBe('numLotCopro');
    // Confirmer : la fenêtre du motif, comme avant
    await clic($('[data-cpls-choix] [data-cpls-classer]'));
    await clic(boutonFenetre('Confirmer'));
    expect(titre()).toBe('Classer définitivement');
    expect($('[data-cpls-motifs]')).not.toBeNull();
    await clic($('[data-cpls-motif-choix]'));
    await clic(boutonFenetre('Classer'));
    expect(posts.map((p) => p.action)).toEqual(['classer']);
  });
  it('🔴 « Redemander » : la même vérification ; « Confirmer » ouvre le panneau d’avant ; rien ne part', async () => {
    await ouvrir();
    await clic($('[data-cpls-continuer]'));
    expect(titre()).toBe('Redemander ?');
    expect($('[data-cpls-panneau-continuer]')).toBeNull();
    await clic(boutonFenetre('Confirmer'));
    expect([$('[data-fenetre-carte]'), $('[data-cpls-panneau-continuer]') !== null, posts.length]).toEqual([null, true, 0]);
  });
  it('🔴 tout est validé : AUCUNE vérification — le motif du classement, le panneau « Redemander », directement', async () => {
    champs = [...VALIDES, MANQUANTE];
    await ouvrir();
    await clic($('[data-cpls-choix] [data-cpls-classer]'));
    expect(titre()).toBe('Classer définitivement');
    await clic(boutonFenetre('Revenir'));
    await clic($('[data-cpls-continuer]'));
    expect([$('[data-fenetre-carte]'), $('[data-cpls-panneau-continuer]') !== null]).toEqual([null, true]);
  });
  it('une seule information à valider : le singulier', async () => {
    champs = [A_VALIDER[0]!, VALIDES[1]!, MANQUANTE];
    await ouvrir();
    await clic($('[data-cpls-choix] [data-cpls-classer]'));
    expect($('[data-fenetre-carte] .cpf-texte')!.textContent).toBe('Une information envoyée par le propriétaire n’est pas encore validée. Confirmer quand même, ou revenir la vérifier ?');
  });
});

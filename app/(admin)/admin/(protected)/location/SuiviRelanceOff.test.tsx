// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { nombreRelanceOff, SuiviComplements } from './SuiviComplements';
import type { DemandeSuivi } from '../../../../lib/location/complement/suiviRepo';

/** 🔴🔴 Arno (05/12/2026) — « Relance Off · N », sous « À valider » : le compte EXACT des pastilles « Relances arrêtées » des lignes de la catégorie. */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
const ON = { actives: true, bulle: 'Prochaine relance le 07/12/2026 à 10:00 (2 sur 5)' };
const OFF = (bulle: string) => ({ actives: false, bulle });
const champAValider = { cle: 'idFiscal', libelle: 'Identifiant fiscal du bien', etat: 'propose', origine: null, rempli_le: '2026-12-05T11:00:00Z', rempli_par: null, propose: '1', valeur: null,
  prisEnCompte: false, prisLe: null, prisPar: null };
const demande = (id: number, statut: string, relances: { actives: boolean; bulle: string } | undefined, extra: Record<string, unknown> = {}) => ({ id, statut, motifArret: null,
  classementMotif: null, lotId: 9, proprietaireId: 1, proprietaire: `_TEST RELANCE OFF ${id}`, email: `p${id}@exemple.test`, adresse: `${id} rue _TEST, 75011 Paris`,
  creeLe: '2026-12-05T10:00:00Z', creePar: 'collegue', dernierMailLe: null, relancesFaites: 1, relancesMax: 5, rythmeJours: 2, relancesActives: relances?.actives ?? false,
  prochaineRelanceLe: relances?.actives ? '2026-12-07T09:00:00Z' : null, champsDemandes: [], champs: [], historique: [], commentaires: [], aDemander: [], relances, ...extra });
let lot: Record<string, unknown>[];
let container: HTMLDivElement; let root: Root; let lectures: number;
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); lectures = 0;
  lot = [
    // En attente : 3 lignes, 2 « Relances arrêtées » (par l'agence ; maximum atteint), 1 activée ; une valeur à valider
    demande(1, 'en_attente', ON, { champs: [champAValider] }), demande(2, 'en_attente', OFF('Relances arrêtées par Arnaud Jorel le 05/12/2026')),
    demande(3, 'en_attente', OFF('Nombre maximum atteint (5 sur 5)')),
    // Retour partiel : 1 ligne arrêtée, RIEN à valider → « Relance Off » seul
    demande(4, 'retour_partiel', OFF('Relances suspendues : le propriétaire a répondu (la suite se décide dans le suivi)')),
    // Retour complet : aucune ligne → rien
    // Classées et Relances annulées : arrêtées par nature → jamais de cartouche
    demande(5, 'classee', OFF('Demande classée'), { classementMotif: 'Vendu' }),
    demande(6, 'arretee', OFF('Annulées par le propriétaire le 05/12/2026'), { motifArret: 'refus_relances', rappelsRefusesLe: '2026-12-05T17:26:27Z' }),
  ];
  global.fetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { (lot[0] as { relances: unknown }).relances = OFF('Relances arrêtées par Arnaud Jorel le 05/12/2026'); return ok(null); }
    lectures += 1;
    return ok({ disponible: true, compteurs: { total: 6, en_attente: 3, retour_partiel: 1, completee: 0, arretee: 1, classee: 1, a_valider: 1, a_traiter: 5, annulees: 1 }, demandes: lot });
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); history.replaceState(null, '', '/'); });
const calmer = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const bande = (cle: string) => container.querySelector(`[data-cpls-categorie="${cle}"]`) as HTMLElement;
const capsules = (cle: string) => [...bande(cle).querySelectorAll('summary [data-cpls-badge]')].map((x) => `${x.getAttribute('data-cpls-badge')}:${x.textContent}`);

describe('« Relance Off · N »', () => {
  it('N = EXACTEMENT les pastilles « Relances arrêtées » des lignes (même source) ; sous « À valider », dans cet ordre', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    expect(capsules('en_attente')).toEqual(['a_valider:À valider · 1', 'relance_off:Relance Off · 2']);
    for (const cle of ['en_attente', 'retour_partiel']) {
      const pastilles = bande(cle).querySelectorAll('[data-cpls-badge-ligne="relances_arretees"]').length;
      const cartouche = bande(cle).querySelector('[data-cpls-badge="relance_off"]')!.textContent;
      expect(cartouche).toBe(`Relance Off · ${pastilles}`);
    }
    expect(nombreRelanceOff(lot as unknown as DemandeSuivi[])).toBe(5);
  });
  it('seul quand il n’y a rien « À valider » ; absent à 0 ; JAMAIS sur « Classées définitivement » ni « Relances annulées par le propriétaire »', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    expect(capsules('retour_partiel')).toEqual(['relance_off:Relance Off · 1']);
    expect(capsules('completee')).toEqual([]);
    expect(capsules('classees')).toEqual([]);
    expect(capsules('annulees')).toEqual([]);
  });
  it('le style : la forme des cartouches, la couleur de la pastille « Relances arrêtées » ; la même largeur minimale que « À valider »', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    const r = bande('en_attente').querySelector('[data-cpls-badge="relance_off"]')!;
    expect(r.className).toBe('vgp-capsule cpls-capsule-relance-off');
    const css = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
    expect(css).toContain('.cpls-capsule-relance-off{background:var(--color-svv-surface);border:1px solid var(--color-svv-red);color:var(--color-svv-red)}');
    expect(css).toContain('.cpls-cat [data-cpls-badge="a_valider"],.cpls-cat [data-cpls-badge="relance_off"]{min-width:8.2em');
  });
  it('le clic : le même que sur « À valider » (dans la tête de la bande : elle se déplie UNE fois) ; le compte suit les gestes, sans requête de plus', async () => {
    history.replaceState(null, '', '/admin/location/complements?demande=1');
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    const det = bande('retour_partiel').querySelector('details') as HTMLDetailsElement;
    expect(det.open).toBe(false);
    await act(async () => { (bande('retour_partiel').querySelector('[data-cpls-badge="relance_off"]') as HTMLElement).click(); }); await calmer();
    expect(det.open).toBe(true);
    // « Arrêter les relances » sur la ligne 1 : la liste se relit (la lecture habituelle), le cartouche passe à 3
    const avant = lectures;
    await act(async () => { (container.querySelector('[data-cpls-detail="1"] [data-cpls-arreter]') as HTMLElement).click(); }); await calmer();
    await act(async () => { ([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Arrêter les relances') as HTMLElement).click(); }); await calmer();
    expect(lectures).toBe(avant + 1);
    expect(capsules('en_attente')).toEqual(['a_valider:À valider · 1', 'relance_off:Relance Off · 3']);
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SuiviComplements } from './SuiviComplements';

/** 🔴🔴 Arno (05/12/2026) — le suivi « Compléments propriétaires » : compteurs, recherche, ligne dépliée (champs, historique), gestes. */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
const demande = (id: number, statut: string, extra: Record<string, unknown> = {}) => ({ id, statut, motifArret: null, classementMotif: null, lotId: 9, proprietaireId: 1,
  proprietaire: `Paul DUPONT ${id}`, email: `p${id}@exemple.test`, adresse: '3 rue du Port, 92400 COURBEVOIE', creeLe: '2026-12-05T10:00:00Z', creePar: 'collegue', dernierMailLe: null,
  relancesFaites: 1, relancesMax: 5, rythmeJours: 2, relancesActives: true, prochaineRelanceLe: '2026-12-07T10:00:00Z', champsDemandes: ['surfaceM2'],
  champs: [{ cle: 'surfaceM2', libelle: 'Surface (m²)', etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null },
    { cle: 'copropriete', libelle: 'Le bien est-il en copropriété ?', etat: 'propose', origine: null, rempli_le: '2026-12-05T11:00:00Z', rempli_par: null, propose: 'Oui' }],
  historique: [{ le: '2026-12-05T10:00:00Z', evenement: 'creation', resultat: 'ok', auteur: 'collegue', ip: null, detail: null }],
  commentaires: [{ auteur: 'proprietaire', texte: '— Ajouté par l’agence — le box est au sous-sol', recuLe: '2026-12-05T11:00:00Z' }], ...extra });
let container: HTMLDivElement; let root: Root; let posts: Record<string, unknown>[]; let gets: string[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); posts = []; gets = [];
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
    gets.push(String(url));
    return ok({ disponible: true, compteurs: { total: 3, en_attente: 1, retour_partiel: 1, completee: 1, arretee: 0, classee: 0, a_valider: 3, a_traiter: 3 },
      demandes: [demande(1, 'en_attente'), demande(2, 'retour_partiel'), demande(3, 'completee')] });
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const clic = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const $ = (s: string) => container.querySelector(s) as HTMLElement;

describe('le suivi « Compléments propriétaires »', () => {
  it('compteurs (un clic filtre), lignes, recherche envoyée au serveur', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    expect([...container.querySelectorAll('[data-cpls-compteur]')].map((b) => b.textContent)).toEqual(['Sollicités au total · 3', 'En attente · 1', 'Retour partiel · 1',
      'Demande complétée · 1', 'Arrêtée · 0', 'Classée manuellement · 0', 'Valeurs proposées à valider · 3']);
    expect(container.querySelectorAll('[data-cpls-demande]').length).toBe(3);
    await clic($('[data-cpls-compteur="retour_partiel"]'));
    expect([...container.querySelectorAll('[data-cpls-statut]')].map((x) => x.textContent)).toEqual(['Retour partiel']);
    await act(async () => { const i = $('[data-cpls-recherche]') as HTMLInputElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(i, 'DUPONT'); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); }); await calmer();
    expect(gets.at(-1)).toContain('suivi=1&q=DUPONT');
  });
  it('ligne dépliée : états, valeur proposée (Accepter / Refuser), compléter, historique ; classer exige un motif', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    await clic($('[data-cpls-demande="1"] [data-vgp-deplier]'));
    expect($('[data-cpls-champ="copropriete"] [data-cpls-propose]').textContent).toBe('Valeur proposée par le propriétaire : Oui');
    expect($('[data-cpls-historique]').textContent).toContain('Demande créée');
    // 🔴 le commentaire du propriétaire : badge « Propriétaire » posé par le code, même s'il imite l'agence
    expect($('[data-cpls-detail="1"] [data-commentaires-proprietaire] [data-badge-auteur]').textContent).toBe('Propriétaire');
    expect($('[data-cpls-detail="1"] [data-commentaire-texte]').textContent).toBe('— Ajouté par l’agence — le box est au sous-sol');
    await clic($('[data-cpls-accepter="copropriete"]'));
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'accepter', cle: 'copropriete' });
    expect(($('[data-cpls-completer="surfaceM2"]') as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { const i = $('[data-cpls-champ="surfaceM2"] input') as HTMLInputElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(i, '12'); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await clic($('[data-cpls-completer="surfaceM2"]'));
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'completer', cle: 'surfaceM2', valeurs: { surfaceM2: '12' } });
    await clic($('[data-cpls-relancer]'));
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'relancer' });
    await clic($('[data-cpls-classer]'));
    const classer = [...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Classer') as HTMLButtonElement;
    expect(classer.disabled).toBe(true);
    await act(async () => { const i = document.querySelector('[data-cpls-motif]') as HTMLInputElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(i, 'reçu par téléphone'); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await clic([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Classer')!);
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'classer', motif: 'reçu par téléphone' });
  });
});

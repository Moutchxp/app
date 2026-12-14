// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SuiviComplements, texteEtatPiece } from './SuiviComplements';

/**
 * 🔴🔴 Arno (14/12/2026) — les fichiers joints par le propriétaire, DANS LE SUIVI : sous leur information, le lien pour les regarder, leur taille, et l'état de
 * leur rangement dans le Drive (à la validation ; rangée : le dossier et le nom ; non rangée : la raison ; refusée). Un échec se reprend (« Ranger de
 * nouveau »). `fetch` doublé : aucune base.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
const PIECES = [
  { id: 7, demandeId: 305, reponseId: 240, cle: 'derniereAg', nom: 'PV AG 2025.pdf', type: 'application/pdf', taille: 1258291, recuLe: '2026-12-14T10:17:33Z', etat: 'a_ranger',
    chemin: null, nomDrive: null, lien: null, motif: null, le: null },
  { id: 8, demandeId: 305, reponseId: 240, cle: 'derniereAg', nom: 'annexe.png', type: 'image/png', taille: 20480, recuLe: '2026-12-14T10:17:33Z', etat: 'echec',
    chemin: '4 Syndic › Assemblées générales › 2025', nomDrive: 'PV AG – 8 rue _TEST – 2025 – 12-06-2025.png', lien: null, motif: 'Google a refusé : pas le droit d’écrire.', le: null },
];
const LIGNE = { id: 305, statut: 'retour_partiel', motifArret: null, classementMotif: null, lotId: 781, proprietaireId: 490, proprietaire: '_TEST PIECES', email: 'p@exemple.test',
  adresse: '8 rue _TEST', creeLe: '2026-12-14T10:00:00Z', creePar: 'Arnaud Jorel', dernierMailLe: null, relancesFaites: 0, relancesMax: 5, rythmeJours: 2, relancesActives: false,
  prochaineRelanceLe: null, champsDemandes: ['derniereAg'], historique: [], commentaires: [], aDemander: [], aRepondu: true,
  champs: [{ cle: 'derniereAg', libelle: 'Dernière assemblée générale ordinaire', etat: 'propose', origine: null, rempli_le: '2026-12-14T10:17:33Z', rempli_par: null, propose: '12/06/2025',
    valeur: null, prisEnCompte: false, prisLe: null, prisPar: null }], pieces: PIECES };
let envois: Record<string, unknown>[];
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); envois = [];
  global.fetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { envois.push(JSON.parse(String(init.body))); return ok({ rangees: 1, echecs: 0 }); }
    return ok({ disponible: true, compteurs: { total: 1, en_attente: 0, retour_partiel: 1, completee: 0, arretee: 0, classee: 0, a_valider: 1, a_traiter: 1, annulees: 0 }, demandes: [LIGNE] });
  }) as unknown as typeof fetch;
  history.replaceState(null, '', '/admin/location/complements?demande=305');
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); history.replaceState(null, '', '/'); });
const calmer = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };

describe('🔴 les pièces jointes du propriétaire, dans le suivi', () => {
  it('sous leur information : le titre, chaque fichier (lien, taille), l’état de son rangement', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    const bloc = container.querySelector('[data-cpls-detail="305"] [data-cpls-pieces="derniereAg"]') as HTMLElement;
    expect(bloc).not.toBeNull();
    // juste sous la ligne de son information
    expect(bloc.closest('tr')?.previousElementSibling?.getAttribute('data-cpls-champ')).toBe('derniereAg');
    expect(bloc.querySelector('.cpls-pieces-titre')?.textContent).toBe('📎 PV de l’assemblée générale — 2 fichiers joints par le propriétaire');
    const voir = bloc.querySelector('[data-cpls-piece-voir="7"]') as HTMLAnchorElement;
    expect([voir.textContent, voir.getAttribute('href'), voir.getAttribute('target')]).toEqual(['PV AG 2025.pdf', '/api/admin/location/complement?piece=7', '_blank']);
    expect(bloc.querySelector('[data-cpls-piece="7"] .cpls-piece-taille')?.textContent).toBe('(1,2 Mo)');
    expect(bloc.querySelector('[data-cpls-piece="8"] .cpls-piece-taille')?.textContent).toBe('(20 Ko)');
    expect([...bloc.querySelectorAll('[data-cpls-piece-texte]')].map((x) => x.textContent)).toEqual(['Rangée dans le Drive du bien à la validation',
      'Non rangée — Google a refusé : pas le droit d’écrire.']);
  });
  it('un échec se reprend : « Ranger de nouveau » envoie le geste de la demande', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    await act(async () => { (container.querySelector('[data-cpls-detail="305"] [data-cpls-ranger]') as HTMLButtonElement).click(); }); await calmer();
    expect(envois).toEqual([{ demandeId: 305, action: 'ranger' }]);
  });
  it('l’état en clair : rangée (le dossier et le nom du fichier), refusée', () => {
    expect(texteEtatPiece({ etat: 'rangee', chemin: '1 Propriétaire › PNO › 2027', nomDrive: 'Attestation PNO – 8 rue _TEST – 2027 – 15-03-2027.pdf', motif: null }))
      .toBe('Rangée dans le Drive : 1 Propriétaire › PNO › 2027 › Attestation PNO – 8 rue _TEST – 2027 – 15-03-2027.pdf');
    expect(texteEtatPiece({ etat: 'refusee', chemin: null, nomDrive: null, motif: null })).toBe('Refusée avec sa valeur : non rangée');
  });
});

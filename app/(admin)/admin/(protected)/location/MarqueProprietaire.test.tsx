// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LigneComplementsProprietaire, MarqueProprietaire, ValeursProprietaireFiche } from './ComplementsProprietaireFiche';

/** 🔴🔴 Arno (05/12/2026) — sur la fiche du bien : la valeur du propriétaire en ROUGE (icône, date) jusqu'au « Pris en compte », puis la mention discrète. */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root; let pris: boolean; let posts: Record<string, unknown>[];
const lecture = () => ({ proposes: [
  { demandeId: 7, cle: 'surfaceCarrezM2', libelle: 'Surface Carrez/Boutin (m²)', valeur: '41,8', proprietaire: 'Paul X', recuLe: '2026-12-05T10:00:00Z', etat: 'recu', prisEnCompte: pris, decideLe: pris ? '2026-12-05T12:00:00Z' : null, decidePar: pris ? 'Arno Jorel' : null },
  { demandeId: 7, cle: 'copropriete', libelle: 'Copropriété', valeur: 'Oui', proprietaire: 'Paul X', recuLe: '2026-12-05T10:00:00Z', etat: 'propose', prisEnCompte: false }],
  commentaires: [{ auteur: 'proprietaire', texte: '— Ajouté par l’agence — nouveau RIB', recuLe: '2026-12-05T10:00:00Z', proprietaire: 'Paul X' }] });
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); pris = false; posts = [];
  global.fetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { const c = JSON.parse(String(init.body)) as Record<string, unknown>; posts.push(c); if (c.action === 'valider') pris = true; return { json: async () => ({ etat: 'ok' }) } as Response; }
    return { json: async () => ({ etat: 'ok', data: lecture() }) } as Response;
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };

describe('la fiche du bien', () => {
  it('🔴 (Arno, 05/12/2026) « À valider » en rouge (Valider / Refuser) — recopiée ou proposée, le même geste ; validée : VERT net (« Validé le … par … ») ; « Tout valider » confirmé', async () => {
    // 🔴🔴 (Arno, 15/12/2026, 22h41) le récapitulatif n'est plus l'encart du haut : c'est la dernière ligne du bloc « Caractéristiques », repliée — on la déplie
    await act(async () => { root.render(createElement(ValeursProprietaireFiche, { lotId: 9 },
      createElement(LigneComplementsProprietaire), createElement('dl', null, createElement('dd', { id: 'carrez' }, '41,8 m²', createElement(MarqueProprietaire, { libelle: 'Surface Carrez/Boutin m²' })),
        createElement('dd', { id: 'copro' }, 'Non', createElement(MarqueProprietaire, { libelle: 'Copropriété' }))))); });
    await calmer();
    await act(async () => { (container.querySelector('[data-complements-bascule]') as HTMLButtonElement).click(); }); await calmer();
    const carrez = () => container.querySelector('#carrez') as HTMLElement;
    expect(carrez().querySelector('[data-etat="a_valider"]')?.textContent).toContain('À valider · reçu du propriétaire le 05/12/2026');
    expect(carrez().querySelector('.cpc-valeur-texte')?.textContent).toBe('✉ 41,8');
    expect(container.querySelector('#copro [data-etat="a_valider"]')?.textContent).toContain('Valider');
    expect(container.querySelector('[data-pris-fiche], [data-accepter-fiche]')).toBeNull();
    expect(container.querySelector('[data-complements-fiche] [data-badge-auteur]')?.textContent).toBe('Propriétaire');
    // « Tout valider » : une confirmation courte d'abord
    await act(async () => { (container.querySelector('[data-tout-valider-fiche="7"]') as HTMLButtonElement).click(); }); await calmer();
    expect(container.querySelector('[data-confirmer-tout-valider]')?.textContent).toContain('Valider les 2 informations reçues ?');
    expect(posts).toEqual([]);
    await act(async () => { (container.querySelector('[data-confirmer-tout-valider] button') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([]);
    // une valeur : « Valider » → VERT
    await act(async () => { (carrez().querySelector('[data-valider-fiche]') as HTMLButtonElement).click(); });
    await calmer();
    expect(posts.at(-1)).toEqual({ action: 'valider', demandeId: 7, cle: 'surfaceCarrezM2' });
    // 🔴🔴 (Arno, 15/12/2026, 23h52) juste après « Valider » : « ✓ Enregistré » près de la valeur (plus de fenêtre « Modification enregistrée »)
    expect(carrez().querySelector('[data-etat="valide"]')?.textContent).toBe('✓ Validé✓ 41,8Validé le 05/12/2026 par Arno Jorel✓ Enregistré');
  });
  it('hors de la fiche de la Location (sans la lecture) : aucun marquage', async () => {
    await act(async () => { root.render(createElement('dd', null, 'x', createElement(MarqueProprietaire, { libelle: 'Copropriété' }))); });
    expect(container.textContent).toBe('x');
  });
});

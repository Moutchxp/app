// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ComplementsProprietaireFiche, MarqueProprietaire, ValeursProprietaireFiche } from './ComplementsProprietaireFiche';

/** 🔴🔴 Arno (05/12/2026) — sur la fiche du bien : la valeur du propriétaire en ROUGE (icône, date) jusqu'au « Pris en compte », puis la mention discrète. */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root; let pris: boolean; let posts: Record<string, unknown>[];
const lecture = () => ({ proposes: [
  { demandeId: 7, cle: 'surfaceCarrezM2', libelle: 'Surface Carrez/Boutin (m²)', valeur: '41,8', proprietaire: 'Paul X', recuLe: '2026-12-05T10:00:00Z', etat: 'recu', prisEnCompte: pris },
  { demandeId: 7, cle: 'copropriete', libelle: 'Copropriété', valeur: 'Oui', proprietaire: 'Paul X', recuLe: '2026-12-05T10:00:00Z', etat: 'propose', prisEnCompte: false }],
  commentaires: [{ auteur: 'proprietaire', texte: '— Ajouté par l’agence — nouveau RIB', recuLe: '2026-12-05T10:00:00Z', proprietaire: 'Paul X' }] });
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); pris = false; posts = [];
  global.fetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { const c = JSON.parse(String(init.body)) as Record<string, unknown>; posts.push(c); if (c.action === 'pris-en-compte') pris = true; return { json: async () => ({ etat: 'ok' }) } as Response; }
    return { json: async () => ({ etat: 'ok', data: lecture() }) } as Response;
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };

describe('la fiche du bien', () => {
  it('rouge (✉, « Fourni par le propriétaire le 05/12/2026 ») jusqu’au « Pris en compte » ; ensuite mention discrète « Propriétaire » ; proposé : Accepter / Refuser', async () => {
    await act(async () => { root.render(createElement(ValeursProprietaireFiche, { lotId: 9 },
      createElement(ComplementsProprietaireFiche), createElement('dl', null, createElement('dd', { id: 'carrez' }, '41,8 m²', createElement(MarqueProprietaire, { libelle: 'Surface Carrez/Boutin m²' })),
        createElement('dd', { id: 'copro' }, 'Non', createElement(MarqueProprietaire, { libelle: 'Copropriété' }))))); });
    await calmer();
    const carrez = () => container.querySelector('#carrez') as HTMLElement;
    expect(carrez().querySelector('[data-valeur-proprietaire]')?.textContent).toContain('Fourni par le propriétaire le 05/12/2026');
    expect(carrez().querySelector('.cpc-valeur-texte')?.textContent).toBe('✉ 41,8');
    expect(container.querySelector('#copro [data-etat="propose"]')?.textContent).toContain('Accepter');
    expect(container.querySelector('[data-complements-fiche] [data-badge-auteur]')?.textContent).toBe('Propriétaire');
    await act(async () => { (carrez().querySelector('[data-pris-fiche]') as HTMLButtonElement).click(); });
    await calmer();
    expect(posts.at(-1)).toEqual({ action: 'pris-en-compte', demandeId: 7, cle: 'surfaceCarrezM2' });
    expect(carrez().querySelector('[data-valeur-proprietaire]')).toBeNull();
    expect(carrez().querySelector('[data-mention-proprietaire]')?.textContent).toBe('Propriétaire');
  });
  it('hors de la fiche de la Location (sans la lecture) : aucun marquage', async () => {
    await act(async () => { root.render(createElement('dd', null, 'x', createElement(MarqueProprietaire, { libelle: 'Copropriété' }))); });
    expect(container.textContent).toBe('x');
  });
});

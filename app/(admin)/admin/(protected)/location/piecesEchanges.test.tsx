// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EchangesLigne } from './EchangesVingt';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) « mail replié = seulement le trombone rouge, aucune miniature ; mail déplié = le bloc des pièces jointes complet […] (miniature,
 * voir, télécharger, Drive) ». Les vrais composants (Échanges → carte de la boîte → PiecesJointes) ; routes simulées, en lecture. ══
 */
vi.mock('../gestion/chargerCorps', () => ({ chargerCorpsDuMessage: async () => ({ texte: 'Bonjour, voici la facture. (_TEST)', html: null, cssMail: '' }) }));
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PIECE = { pieceId: 27679, nomFichier: 'facture chaudière _TEST CAS 14.pdf', typeMime: 'application/pdf', tailleOctets: 646, disponible: true, motifNonStocke: null,
  nomOrigine: 'facture chaudière _TEST CAS 14.pdf', empreinte: 'x' };
const RECU = { messageId: 58533, sens: 'recu', de: 'a.jorel+entretien-cas14@sansvisavis.com', deNom: '_TEST CAS 14 Réponse avec PJ', recuLe: '2026-11-28T18:02:00+01:00',
  objet: 'URGENT — entretien', corps: null, extrait: 'Bonjour, voici la facture.', pieces: [PIECE], html: null, destA: [], destCc: [], destinatairesFondus: null };
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u);
    if (init?.method === 'POST') return { ok: true, status: 200, json: async () => ({ etat: 'ok' }) } as Response;
    if (/\/fils\/\d+\/messages/.test(url)) return { ok: true, status: 200, json: async () => ({ messages: [RECU] }) } as Response;
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', depots: [], emplacements: [] }) } as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); }); };

describe('🔴🔴 la miniature d’une pièce jointe : absente mail replié, présente mail déplié', () => {
  it('replié : le trombone rouge seul (« 1 pièce jointe »), aucune miniature ni bloc ; déplié : la miniature de la pièce et ses gestes', async () => {
    await act(async () => { root.render(createElement(EchangesLigne, { l: { mails: [], echanges: { fils: [37240], nombre: 1, dernierLe: '2026-11-28T18:02' } } as never, maintenant: new Date('2026-12-03T12:00:00Z') })); });
    await calmer();
    const carte = () => container.querySelector('[data-vgp-echange="58533"]')!;
    expect(carte().querySelector('[data-trombone-mail]')?.getAttribute('title')).toBe('1 pièce jointe');
    expect(carte().querySelectorAll('img.pj-vignette, .pj-carte, .pj')).toHaveLength(0);
    await act(async () => { (carte().querySelector('.cnv-ligne') as HTMLElement).click(); });
    await calmer();
    const img = carte().querySelector('img.pj-vignette');
    expect(img?.getAttribute('src')).toBe('/api/admin/gestion/pieces/27679/miniature');
    expect(carte().querySelector('.pj-nom')?.getAttribute('title')).toBe('facture chaudière _TEST CAS 14.pdf');
    expect(carte().querySelectorAll('.pj-action').length).toBeGreaterThan(0);
    // replié de nouveau : plus rien
    await act(async () => { (carte().querySelector('.cnv-ligne') as HTMLElement).click(); });
    await calmer();
    expect(carte().querySelectorAll('img.pj-vignette, .pj-carte')).toHaveLength(0);
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EchangesLigne } from './EchangesVingt';
import { PiecesJointes } from '../gestion/PiecesJointes';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) « mail replié = seulement le trombone rouge, aucune miniature ; mail déplié = le bloc des pièces jointes complet […] (miniature,
 * voir, télécharger, Drive) ». Les vrais composants (Échanges → carte de la boîte → PiecesJointes) ; routes simulées, en lecture. ══
 */
vi.mock('../gestion/chargerCorps', () => ({ chargerCorpsDuMessage: async () => ({ texte: 'Bonjour, voici la facture. (_TEST)', html: null, cssMail: '' }) }));
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PIECE = { pieceId: 27679, nomFichier: 'facture chaudière _TEST CAS 14.pdf', typeMime: 'application/pdf', tailleOctets: 646, disponible: true, motifNonStocke: null,
  nomOrigine: 'facture chaudière _TEST CAS 14.pdf', empreinte: 'x' };
let piecesDuRecu: unknown[] = [];
const RECU = { messageId: 58533, sens: 'recu', de: 'a.jorel+entretien-cas14@sansvisavis.com', deNom: '_TEST CAS 14 Réponse avec PJ', recuLe: '2026-11-28T18:02:00+01:00',
  objet: 'URGENT — entretien', corps: null, extrait: 'Bonjour, voici la facture.', get pieces() { return piecesDuRecu; }, html: null, destA: [], destCc: [], destinatairesFondus: null };
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  piecesDuRecu = [PIECE];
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

/**
 * ══ 🔴🔴 (Arno, 04/12/2026) NON-RÉGRESSION des comportements validés + la vignette GÉNÉRIQUE d'une pièce non conservée ══
 * Mail replié : le trombone ROUGE seul ; déplié : les miniatures, puis les trois boutons de réponse sur UNE ligne. Une pièce que nous n'avons pas (cas réel) :
 * une vignette au même format (étiquette du type, nom, « voir dans Gmail »), jamais une simple ligne ; la boîte Gestion garde sa ligne.
 */
describe('🔴🔴 non-régression : trombone rouge, miniatures seulement déplié, trois boutons de réponse sur une ligne', () => {
  const monter = async () => { await act(async () => { root.render(createElement(EchangesLigne, { l: { mails: [], echanges: { fils: [37240], nombre: 1, dernierLe: '2026-11-28T18:02' } } as never,
    maintenant: new Date('2026-12-03T12:00:00Z'), onRepondre: () => undefined })); }); await calmer(); };
  const carte = () => container.querySelector('[data-vgp-echange="58533"]')!;
  it('le trombone du mail replié est ROUGE (la couleur du thème), sans miniature', async () => {
    await monter();
    expect(carte().querySelector('[data-trombone-mail]')?.classList.contains('cnv-pieces')).toBe(true);
    expect(document.head.innerHTML + container.innerHTML).toContain('font-size:.8rem;font-weight:800;color:var(--color-svv-red)}');
    expect(carte().querySelectorAll('img.pj-vignette, .pj-carte')).toHaveLength(0);
  });
  it('déplié : « Répondre », « Répondre à tous », « Transférer » ensemble, sur une ligne', async () => {
    await monter();
    await act(async () => { (carte().querySelector('.cnv-ligne') as HTMLElement).click(); }); await calmer();
    const b = [...carte().querySelectorAll('button')].filter((x) => ['Répondre', 'Répondre à tous', 'Transférer'].includes((x.textContent ?? '').trim()));
    expect(b.map((x) => (x.textContent ?? '').trim())).toEqual(['Répondre', 'Répondre à tous', 'Transférer']);
    expect(new Set(b.map((x) => x.parentElement)).size).toBe(1);
  });
  it('🔴 une pièce NON conservée (cas réel) : mail replié, rien ; déplié, une VIGNETTE générique (type, nom, « voir dans Gmail »), aucune ligne de texte', async () => {
    piecesDuRecu = [{ ...PIECE, pieceId: 99, nomFichier: 'attestation _TEST.pdf', disponible: false, motifNonStocke: 'pièce trop volumineuse' }];
    await monter();
    expect(carte().querySelectorAll('.pj-carte, .pj-refusee')).toHaveLength(0);
    await act(async () => { (carte().querySelector('.cnv-ligne') as HTMLElement).click(); }); await calmer();
    const v = carte().querySelector('[data-piece-non-stockee="99"]') as HTMLElement;
    expect(v.classList.contains('pj-carte')).toBe(true);
    expect(v.closest('.pj-grille')).not.toBeNull();
    expect(v.querySelector('.pj-type')?.textContent).toBe('PDF');
    expect(v.querySelector('.pj-nom')?.getAttribute('title')).toBe('attestation _TEST.pdf');
    expect(v.querySelector('[data-piece-non-stockee-mention]')?.textContent).toBe('Pièce non récupérée (pièce trop volumineuse)');
    expect(v.querySelector('.pj-actions [aria-label^="Voir attestation _TEST.pdf dans Gmail"], .pj-actions [title^="Voir dans Gmail"]')).not.toBeNull();
    expect(v.querySelector('img, [aria-label^="Télécharger"]')).toBeNull();
    expect(carte().querySelector('.pj-refusee')).toBeNull();
  });
});

describe('🔴 la boîte Gestion (et les historiques) gardent leur ligne « Pièce non récupérée — voir dans Gmail »', () => {
  it('sans l’option : la ligne d’avant, aucune vignette générique', async () => {
    const refusee = { ...PIECE, pieceId: 99, nomFichier: 'attestation _TEST.pdf', disponible: false, motifNonStocke: 'pièce trop volumineuse' };
    await act(async () => { root.render(createElement(PiecesJointes, { messageId: 58533, filId: 37240, vraies: [refusee] as never, signatures: [], gmailDuMail: 'https://mail.google.com/x' })); });
    await calmer();
    expect(container.querySelector('.pj-refusee')?.textContent).toBe('attestation _TEST.pdf — Pièce non récupérée — voir dans Gmail ↗ (pièce trop volumineuse)');
    expect(container.querySelector('[data-piece-non-stockee]')).toBeNull();
  });
});


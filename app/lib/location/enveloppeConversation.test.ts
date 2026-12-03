import { describe, expect, it, vi } from 'vitest';
import { COULEURS_ENVELOPPE, etatEnveloppe, infobulleEnveloppe, type MessageEnveloppe } from './enveloppeConversation';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) L'ENVELOPPE DE CONVERSATION — la règle de couleur (rouge / orange / vert, la plus avancée l'emporte, la signature exclue), le
 * comptage des échanges (envoyés + reçus), l'absence d'enveloppe sans conversation, l'info-bulle. ══
 */
const env = (le: string): MessageEnveloppe => ({ sens: 'envoye', le, vraiesPieces: 0 });
const rec = (le: string, vraiesPieces = 0): MessageEnveloppe => ({ sens: 'recu', le, vraiesPieces });

describe('🔴🔴 la règle de couleur', () => {
  it('aucune conversation : PAS d’enveloppe', () => {
    expect(etatEnveloppe([])).toBeNull();
    expect(etatEnveloppe([], 0)).toBeNull();
  });
  it('ROUGE : des mails envoyés, aucune réponse (1, puis 3 avec deux relances)', () => {
    expect(etatEnveloppe([env('2026-11-10')])).toMatchObject({ couleur: 'rouge', nombre: 1, envoyes: 1, recus: 0 });
    expect(etatEnveloppe([env('2026-11-10'), env('2026-11-15'), env('2026-11-20')])).toMatchObject({ couleur: 'rouge', nombre: 3 });
    expect(etatEnveloppe([], 1)).toMatchObject({ couleur: 'rouge', nombre: 1, envoyes: 1 }); // un mail parti, pas encore relevé
  });
  it('ORANGE : au moins une réponse sans pièce jointe', () => {
    expect(etatEnveloppe([env('2026-11-10'), env('2026-11-15'), rec('2026-11-28')])).toMatchObject({ couleur: 'orange', nombre: 3, envoyes: 2, recus: 1, dateReponse: '2026-11-28' });
  });
  it('VERT : une réponse avec une VRAIE pièce jointe — et le vert l’emporte sur l’orange (la couleur la plus avancée)', () => {
    expect(etatEnveloppe([env('2026-11-10'), rec('2026-11-28', 1)])).toMatchObject({ couleur: 'vert', recusAvecPiece: 1 });
    expect(etatEnveloppe([env('2026-11-10'), rec('2026-11-20'), rec('2026-11-28', 2)])).toMatchObject({ couleur: 'vert', recus: 2, recusAvecPiece: 1, dateReponse: '2026-11-28' });
    expect(etatEnveloppe([env('2026-11-10'), rec('2026-11-28', 1), rec('2026-11-29')])).toMatchObject({ couleur: 'vert' });
  });
  it('la SIGNATURE ne compte pas : une réponse dont la seule pièce est une signature reste ORANGE (le serveur compte 0 vraie pièce)', () => {
    expect(etatEnveloppe([env('2026-11-10'), rec('2026-11-28', 0)])?.couleur).toBe('orange');
  });
  it('le nombre d’échanges = envoyés + reçus (et les mails partis pas encore relevés)', () => {
    expect(etatEnveloppe([env('2026-11-10'), rec('2026-11-28'), rec('2026-11-29', 1)], 2)).toMatchObject({ nombre: 5, envoyes: 3, recus: 2 });
  });
  it('l’info-bulle, en français simple', () => {
    expect(infobulleEnveloppe(etatEnveloppe([env('2026-11-10'), env('2026-11-15'), rec('2026-11-12', 1)])!)).toBe('3 échanges — 2 envoyés, 1 réponse avec pièce jointe (12/11/2026)');
    expect(infobulleEnveloppe(etatEnveloppe([env('2026-11-10')])!)).toBe('1 échange — 1 envoyé, aucune réponse');
    expect(infobulleEnveloppe(etatEnveloppe([env('2026-11-10'), rec('2026-11-28')])!)).toBe('2 échanges — 1 envoyé, 1 réponse sans pièce jointe (28/11/2026)');
    expect(infobulleEnveloppe(etatEnveloppe([env('2026-11-10'), rec('2026-11-20'), rec('2026-11-28', 1)])!)).toBe('3 échanges — 1 envoyé, 2 réponses, dont 1 avec pièce jointe (28/11/2026)');
  });
  it('les couleurs : une seule source, les jetons du thème (clair et sombre), aucune couleur en dur', () => {
    expect(COULEURS_ENVELOPPE).toEqual({ rouge: 'var(--color-svv-red)', orange: 'var(--color-svv-urgence-orange)', vert: 'var(--color-svv-green)' });
  });
});

// ── LE SERVEUR : les vraies pièces, par la règle de la Gestion (la signature exclue) ──────────────────────────────────────────────────────────────────
const h = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock('../db/client', () => ({ query: async () => ({ rows: h.rows }) }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
describe('🔴🔴 le serveur : les messages des fils, leurs VRAIES pièces', () => {
  it('une image de signature (signature-1.png, intégrée) ne compte pas ; un PDF compte ; un fichier système Mac non plus', async () => {
    const { messagesEnveloppeDesFils } = await import('./mailVingtPourcentRepo');
    h.rows = [
      { fil: '9', sens: 'envoye', le: '2026-11-10T09:30', pieces: null },
      { fil: '9', sens: 'recu', le: '2026-11-28T14:05', pieces: [{ id: 1, nom: 'signature-1.png', type: 'image/png', taille: 3120, integree: true }] },
      { fil: '9', sens: 'recu', le: '2026-11-29T10:00', pieces: [{ id: 2, nom: 'attestation.pdf', type: 'application/pdf', taille: 184320, integree: null }, { id: 3, nom: '._attestation.pdf', type: null, taille: 4096, integree: null }] },
    ];
    const m = await messagesEnveloppeDesFils([9]);
    expect(m.get(9)).toEqual([{ sens: 'envoye', le: '2026-11-10T09:30', vraiesPieces: 0 }, { sens: 'recu', le: '2026-11-28T14:05', vraiesPieces: 0 }, { sens: 'recu', le: '2026-11-29T10:00', vraiesPieces: 1 }]);
    expect(etatEnveloppe(m.get(9)!)?.couleur).toBe('vert');
    expect(etatEnveloppe(m.get(9)!.slice(0, 2))?.couleur).toBe('orange');
  });
});

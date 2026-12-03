import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { COULEURS_ENVELOPPE, DESSIN_ENVELOPPE, etatEnveloppe, infobulleEnveloppe, type MessageEnveloppe } from './enveloppeConversation';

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
  it('AMBRE : au moins une réponse sans pièce jointe', () => {
    expect(etatEnveloppe([env('2026-11-10'), env('2026-11-15'), rec('2026-11-28')])).toMatchObject({ couleur: 'ambre', nombre: 3, envoyes: 2, recus: 1, dateReponse: '2026-11-28' });
  });
  it('VERT : une réponse avec une VRAIE pièce jointe — et le vert l’emporte sur l’ambre (la couleur la plus avancée)', () => {
    expect(etatEnveloppe([env('2026-11-10'), rec('2026-11-28', 1)])).toMatchObject({ couleur: 'vert', recusAvecPiece: 1 });
    expect(etatEnveloppe([env('2026-11-10'), rec('2026-11-20'), rec('2026-11-28', 2)])).toMatchObject({ couleur: 'vert', recus: 2, recusAvecPiece: 1, dateReponse: '2026-11-28' });
    expect(etatEnveloppe([env('2026-11-10'), rec('2026-11-28', 1), rec('2026-11-29')])).toMatchObject({ couleur: 'vert' });
  });
  it('la SIGNATURE ne compte pas : une réponse dont la seule pièce est une signature reste AMBRE (le serveur compte 0 vraie pièce)', () => {
    expect(etatEnveloppe([env('2026-11-10'), rec('2026-11-28', 0)])?.couleur).toBe('ambre');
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
    expect(COULEURS_ENVELOPPE).toEqual({
      rouge: { trait: 'var(--color-svv-red)', fond: 'var(--color-svv-red-soft)', bord: 'var(--color-svv-red)' },
      ambre: { trait: 'var(--color-svv-env-ambre)', fond: 'var(--color-svv-env-ambre-soft)', bord: 'var(--color-svv-env-ambre)' },
      vert: { trait: 'var(--color-svv-green-ink)', fond: 'var(--color-svv-green-soft)', bord: 'var(--color-svv-green)' },
    });
    expect(DESSIN_ENVELOPPE).toEqual({ rouge: 'fermee', ambre: 'ouverte_reponse', vert: 'trombone' });
  });
  it('🔴 (03/12/2026) le chiffre LISIBLE (contraste AA ≥ 4,5:1) sur son fond, en Clair ET en Sombre — lu dans les jetons du thème', () => {
    const css = readFileSync('app/globals.css', 'utf8');
    const bloc = (debut: string): string => css.slice(css.indexOf(debut), css.indexOf('}', css.indexOf(debut)));
    const clair = css.slice(0, css.indexOf(".svv-adm-root[data-theme='dark'] {")); const sombre = bloc(".svv-adm-root[data-theme='dark'] {");
    const val = (b: string, j: string): string => { const m = new RegExp(`--color-svv-${j}:\\s*(#[0-9a-fA-F]{6})`).exec(b); if (m === null) throw new Error(j); return m[1]; };
    const lum = (h: string): number => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const ratio = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    for (const b of [clair, sombre]) {
      for (const [t, f] of [['red', 'red-soft'], ['env-ambre', 'env-ambre-soft'], ['green-ink', 'green-soft']]) expect(ratio(val(b, t), val(b, f))).toBeGreaterThanOrEqual(4.5);
      // l'ambre nettement éloigné du rouge (teinte)
      const teinte = (h: string): number => { const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const mx = Math.max(r, g, bl); const mn = Math.min(r, g, bl); const d = mx - mn || 1;
        const hue = mx === r ? ((g - bl) / d) % 6 : mx === g ? (bl - r) / d + 2 : (r - g) / d + 4; return (hue * 60 + 360) % 360; };
      expect(Math.abs(teinte(val(b, 'env-ambre')) - teinte(val(b, 'red')))).toBeGreaterThan(20);
    }
    expect(val(clair, 'env-ambre')).toBe('#b45309');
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
    expect(etatEnveloppe(m.get(9)!.slice(0, 2))?.couleur).toBe('ambre');
  });
});

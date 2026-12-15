import { describe, expect, it, vi } from 'vitest';
import { classerSurLeBien, MOTIFS_CLASSEMENT, type DepsBoite } from './boiteGestionRepo';

/**
 * 🔴🔴 (Arno, 15/12/2026, après-midi) « L'ensemble des échanges/relances doivent se retrouver dans les historiques mails du bien concerné » — UN mail parti :
 * capturé dans la boîte Gestion, puis classé sur le bien, avec le motif de sa sorte ; jamais d'exception. Capture et classement doublés.
 */
const fausses = (o: Partial<DepsBoite> = {}) => {
  const ranges: [number, string, string][] = [];
  const deps: DepsBoite = {
    capturer: vi.fn(async () => ({ messageId: 77 })),
    rattacher: vi.fn(async (id: number, cle: string, motif: string) => { ranges.push([id, cle, motif]); return { ok: true as const }; }),
    lotCle: vi.fn(async () => 'app-TEST-9'),
    ...o,
  };
  return { deps, ranges };
};

describe('🔴🔴 un mail du complément, classé sur le bien', () => {
  it('capturé, puis classé avec le motif de sa sorte', async () => {
    for (const sorte of ['demande', 'relance', 'redemande', 'accuse', 'recapitulatif', 'decompte'] as const) {
      const f = fausses();
      expect(await classerSurLeBien({ gmailId: 'g-1', lotId: 9, sorte }, f.deps)).toEqual({ messageId: 77, classe: true, motif: null });
      expect(f.ranges).toEqual([[77, 'app-TEST-9', MOTIFS_CLASSEMENT[sorte]]]);
    }
    expect(MOTIFS_CLASSEMENT.decompte).toBe('Décompte de charges transmis à un destinataire réglé (complément), classé d’office sur le bien');
  });
  it('sans envoi réel : rien ; capture refusée, bien inconnu, classement refusé, exception : dit, jamais levé', async () => {
    const f = fausses();
    expect(await classerSurLeBien({ gmailId: null, lotId: 9, sorte: 'demande' }, f.deps)).toEqual({ messageId: null, classe: false, motif: 'aucun envoi réel : rien à capturer' });
    expect(f.deps.capturer).not.toHaveBeenCalled();
    expect(await classerSurLeBien({ gmailId: 'g', lotId: 9, sorte: 'demande' }, fausses({ capturer: async () => ({ motif: 'jeton Google absent' }) }).deps))
      .toEqual({ messageId: null, classe: false, motif: 'boîte Gestion : jeton Google absent' });
    expect(await classerSurLeBien({ gmailId: 'g', lotId: null, sorte: 'demande' }, fausses().deps)).toEqual({ messageId: 77, classe: false, motif: 'aucun bien : le mail reste à classer' });
    expect(await classerSurLeBien({ gmailId: 'g', lotId: 9, sorte: 'demande' }, fausses({ rattacher: async () => ({ ok: false, motif: 'refusé' }) }).deps))
      .toEqual({ messageId: 77, classe: false, motif: 'classement : refusé' });
    expect(await classerSurLeBien({ gmailId: 'g', lotId: 9, sorte: 'demande' }, fausses({ capturer: async () => { throw new Error('réseau'); } }).deps))
      .toEqual({ messageId: null, classe: false, motif: 'boîte Gestion : réseau' });
  });
});

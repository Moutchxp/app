import { describe, it, expect, vi } from 'vitest';
import { executerVeille, type DepsVeille } from './executerVeille';
import { millesimeDistantDido, RIDS } from './ingestionMillesime';
import { appelerSource, MARQUE_SOURCE_INDISPONIBLE, SourceIndisponibleError, codeIndisponible } from './sourceExterieure';

/**
 * 🔴🔴 Arno (05/12/2026) — DiDo en HTTP 504 toutes les 15 minutes faisait échouer svav-veille.service (et partir « ⚠ Échec » puis
 * « ✅ Résolu » à chaque quart d'heure). Une source extérieure indisponible ne fait plus échouer la passe ; une erreur de NOTRE code, si.
 */

const RID = RIDS.logements;
const reponse = (statut: number, corps: unknown = {}) => new Response(JSON.stringify(corps), { status: statut, headers: { 'content-type': 'application/json' } });
const sansAttente = { attendre: async () => {}, journal: () => {} };

describe('appelerSource — 3 tentatives, attente croissante, délai maximal par appel', () => {
  it('504 sur les 3 tentatives → SourceIndisponibleError avec le code HTTP et le rid ; attentes 5 s puis 15 s', async () => {
    const f = vi.fn(async () => reponse(504));
    const attendre = vi.fn(async (_ms: number) => {});
    const journal = vi.fn();
    const e = await appelerSource('DiDo métadonnées', RID, 'https://dido/x', {}, { fetch: f as unknown as typeof fetch, attendre, journal }).catch((x) => x);
    expect(e).toBeInstanceOf(SourceIndisponibleError);
    expect(f).toHaveBeenCalledTimes(3);
    expect(attendre.mock.calls.map((c) => c[0])).toEqual([5_000, 15_000]);
    expect((e as SourceIndisponibleError).codeHttp).toBe(504);
    expect((e as Error).message).toBe(`${MARQUE_SOURCE_INDISPONIBLE} — DiDo métadonnées HTTP 504 pour rid ${RID} (3 tentatives)`);
    expect(journal).toHaveBeenCalledTimes(2);
    expect(journal.mock.calls[0][0]).toContain('HTTP 504 (tentative 1/3) — nouvel essai dans 5 s');
  });

  it('504 puis 200 → la réponse est rendue à la 2e tentative', async () => {
    const f = vi.fn().mockResolvedValueOnce(reponse(504)).mockResolvedValueOnce(reponse(200, { ok: 1 }));
    const res = await appelerSource('DiDo métadonnées', RID, 'https://dido/x', {}, { fetch: f as unknown as typeof fetch, ...sansAttente });
    expect(res.status).toBe(200);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('une réponse 4xx (rid disparu) n\'est PAS une indisponibilité : rendue telle quelle, sans nouvel essai', async () => {
    const f = vi.fn(async () => reponse(404));
    const res = await appelerSource('DiDo métadonnées', RID, 'https://dido/x', {}, { fetch: f as unknown as typeof fetch, ...sansAttente });
    expect(res.status).toBe(404);
    expect(f).toHaveBeenCalledTimes(1);
    expect([404, 400, 403].map(codeIndisponible)).toEqual([false, false, false]);
    expect([500, 502, 503, 504, 429, 408].map(codeIndisponible)).toEqual([true, true, true, true, true, true]);
  });

  it('délai dépassé à chaque tentative → indisponible « pas de réponse », sans code HTTP', async () => {
    const f = vi.fn((_u: string, init?: RequestInit) => new Promise<Response>((_r, rejeter) => {
      init?.signal?.addEventListener('abort', () => rejeter(new DOMException('aborted', 'AbortError')));
    }));
    const e = await appelerSource('DiDo métadonnées', RID, 'https://dido/x', {}, { fetch: f as unknown as typeof fetch, delaiAppelMs: 5, ...sansAttente }).catch((x) => x);
    expect(e).toBeInstanceOf(SourceIndisponibleError);
    expect((e as SourceIndisponibleError).codeHttp).toBeNull();
    expect((e as Error).message).toContain('pas de réponse en 0.005 s');
  });

  it('erreur réseau → indisponible', async () => {
    const f = vi.fn(async () => { throw new TypeError('fetch failed'); });
    const e = await appelerSource('DiDo métadonnées', RID, 'https://dido/x', {}, { fetch: f as unknown as typeof fetch, ...sansAttente }).catch((x) => x);
    expect(e).toBeInstanceOf(SourceIndisponibleError);
    expect((e as Error).message).toContain('erreur réseau (fetch failed)');
  });
});

describe('millesimeDistantDido — reprises branchées', () => {
  it('504 puis OK → millésime lu normalement', async () => {
    const f = vi.fn().mockResolvedValueOnce(reponse(504)).mockResolvedValueOnce(reponse(200, { millesime: '2026-11', published: '2026-11-28T06:45:00.000Z' }));
    const m = await millesimeDistantDido({ fetch: f as unknown as typeof fetch, ...sansAttente });
    expect(m.millesime).toBe('2026-11');
  });
  it('404 → erreur ordinaire (changement de rid), PAS une indisponibilité', async () => {
    const f = vi.fn(async () => reponse(404));
    const e = await millesimeDistantDido({ fetch: f as unknown as typeof fetch, ...sansAttente }).catch((x) => x);
    expect(e).not.toBeInstanceOf(SourceIndisponibleError);
    expect((e as Error).message).toBe(`DiDo métadonnées HTTP 404 pour rid ${RID}`);
  });
});

function deps(over: Partial<DepsVeille> = {}): DepsVeille {
  return {
    maintenant: () => new Date('2026-12-05T08:00:00Z'),
    chargerConfig: vi.fn(async () => ({ autoActive: true, autoIntervalleHeures: 24, csvRetentionJours: 0, runDemandeLe: null })),
    dernierSucces: vi.fn(async () => null),
    millesimeEnBase: vi.fn(async () => '2026-10'),
    acquerirVerrou: vi.fn(async () => true),
    libererVerrou: vi.fn(async () => {}),
    insererRun: vi.fn(async () => 7),
    finaliserRun: vi.fn(async () => {}),
    millesimeDistant: vi.fn(async () => ({ millesime: '2026-10', publieLe: null })),
    ingerer: vi.fn(),
    listerCsv: vi.fn(async () => []),
    supprimerFichiers: vi.fn(async () => {}),
    ...over,
  };
}

describe('executerVeille — DiDo indisponible : la passe RÉUSSIT, la trace reste', () => {
  it('504 sur toutes les tentatives → statut « source_indisponible » (aucune exception), veille_run en échec avec code et rid, ligne au journal', async () => {
    const f = vi.fn(async () => reponse(504));
    const finaliserRun = vi.fn(async () => {});
    const lignes: string[] = [];
    const libererVerrou = vi.fn(async () => {});
    const r = await executerVeille({ declencheur: 'planifie' }, deps({
      finaliserRun, libererVerrou, journal: (l) => lignes.push(l),
      millesimeDistant: () => millesimeDistantDido({ fetch: f as unknown as typeof fetch, ...sansAttente }),
    }));
    expect(r.statut).toBe('source_indisponible');
    expect(r.raison).toContain('HTTP 504');
    expect(finaliserRun).toHaveBeenCalledWith(7, expect.objectContaining({ statut: 'echec', erreur: expect.stringMatching(new RegExp(`^${MARQUE_SOURCE_INDISPONIBLE} — .*HTTP 504 pour rid ${RID}`)) }));
    expect(lignes.some((l) => l.startsWith('[veille] source indisponible : ') && l.includes('passe terminée sans erreur'))).toBe(true);
    expect(libererVerrou).toHaveBeenCalled();
  });

  it('504 puis OK à la 2e tentative → passe normale (rien à faire : millésime déjà à jour)', async () => {
    const f = vi.fn().mockResolvedValueOnce(reponse(504)).mockResolvedValueOnce(reponse(200, { millesime: '2026-10' }));
    const r = await executerVeille({ declencheur: 'planifie' }, deps({
      millesimeDistant: () => millesimeDistantDido({ fetch: f as unknown as typeof fetch, ...sansAttente }),
    }));
    expect(r.statut).toBe('rien_a_faire');
    expect(r.raison).toContain('déjà à jour');
  });

  it('DiDo indisponible pendant le TÉLÉCHARGEMENT (nouveau millésime) → même règle, millésime détecté noté', async () => {
    const finaliserRun = vi.fn(async () => {});
    const r = await executerVeille({ declencheur: 'planifie' }, deps({
      finaliserRun,
      millesimeDistant: vi.fn(async () => ({ millesime: '2026-11', publieLe: null })),
      ingerer: vi.fn(async () => { throw new SourceIndisponibleError('DiDo téléchargement', RID, 503, 'HTTP 503', 3); }),
    }));
    expect(r.statut).toBe('source_indisponible');
    expect(finaliserRun).toHaveBeenCalledWith(7, expect.objectContaining({ statut: 'echec', millesimeDetecte: '2026-11' }));
  });

  it('une erreur de NOTRE code fait toujours échouer la passe (exception relancée, échec en base)', async () => {
    const finaliserRun = vi.fn(async () => {});
    await expect(executerVeille({ declencheur: 'planifie' }, deps({
      finaliserRun,
      millesimeEnBase: vi.fn(async () => { throw new Error('connexion à la base perdue'); }),
    }))).rejects.toThrow('connexion à la base perdue');
    expect(finaliserRun).toHaveBeenCalledWith(7, expect.objectContaining({ statut: 'echec', erreur: 'connexion à la base perdue' }));
  });

  it('un 404 DiDo (rid changé) fait toujours échouer la passe', async () => {
    const f = vi.fn(async () => reponse(404));
    await expect(executerVeille({ declencheur: 'planifie' }, deps({
      millesimeDistant: () => millesimeDistantDido({ fetch: f as unknown as typeof fetch, ...sansAttente }),
    }))).rejects.toThrow('HTTP 404');
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const garde = vi.fn();
vi.mock('../../../../../../lib/admin/garde', () => ({ exigerCompteActif: (...a: unknown[]) => garde(...a) }));
const suivis = vi.fn();
vi.mock('../../../../../../lib/gestion/suivisDuBienRepo', () => ({ suivisDuBien: (...a: unknown[]) => suivis(...a) }));
const { GET } = await import('./route');

/** 🔴🔴 Arno (17/12/2026) — « Suivis et historiques » : les suivis utilisés d'un bien, pour sa fiche : au droit Gestion, lus par le bien, sans cache. */
describe('/api/admin/gestion/historique/suivis', () => {
  const LIGNE = { module: 'taxe_fonciere', titre: 'Suivi Taxe foncière', mails: 2, dernierLe: '2026-10-03T14:00', dossiers: [] };
  beforeEach(() => { garde.mockReset().mockResolvedValue(null); suivis.mockReset().mockResolvedValue([LIGNE]); });
  it('au droit « Gestion » : les suivis du bien, sans cache', async () => {
    const r = await GET(new Request('http://x/api/admin/gestion/historique/suivis?lot=781'));
    expect(await r.json()).toEqual({ etat: 'ok', suivis: [LIGNE] });
    expect(r.headers.get('Cache-Control')).toBe('private, no-store');
    expect(garde.mock.calls[0][1]).toBe('gestion');
    expect(suivis).toHaveBeenCalledWith(781);
  });
  it('sans le droit : refus, rien n’est lu ; un bien illisible : 400 ; une base en panne : 503', async () => {
    garde.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await GET(new Request('http://x/api/admin/gestion/historique/suivis?lot=781'))).status).toBe(403);
    garde.mockResolvedValue(null);
    for (const q of ['', '?lot=abc', '?lot=0', '?lot=-3', '?lot=1.5']) expect((await GET(new Request(`http://x/api/admin/gestion/historique/suivis${q}`))).status).toBe(400);
    expect(suivis).not.toHaveBeenCalled();
    suivis.mockRejectedValue(new Error('panne'));
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await GET(new Request('http://x/api/admin/gestion/historique/suivis?lot=781'))).status).toBe(503);
    erreur.mockRestore();
  });
  it('🔴 aucune écriture atteignable : la route n’exporte que GET', async () => {
    expect(Object.keys(await import('./route')).sort()).toEqual(['GET', 'runtime']);
  });
});

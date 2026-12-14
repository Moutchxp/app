import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const garde = vi.fn();
vi.mock('../../../../../../lib/admin/garde', () => ({ exigerCompteActif: (...a: unknown[]) => garde(...a) }));
const lignes = vi.fn();
vi.mock('../../../../../../lib/location/complement/historiqueBienRepo', () => ({ historiqueComplementsDuLot: (...a: unknown[]) => lignes(...a) }));
const { GET } = await import('./route');

/** 🔴🔴 Arno (14/12/2026) — les mails et réponses du « Complément propriétaire » d'un bien, pour son historique : au droit Gestion, lus par le bien. */
describe('/api/admin/gestion/historique/complements', () => {
  beforeEach(() => { garde.mockReset().mockResolvedValue(null); lignes.mockReset().mockResolvedValue([{ cle: 'mail-2685', sorte: 'demande' }]); });
  it('au droit « Gestion » : les lignes du bien, sans cache', async () => {
    const r = await GET(new Request('http://x/api/admin/gestion/historique/complements?lot=781'));
    expect(await r.json()).toEqual({ etat: 'ok', lignes: [{ cle: 'mail-2685', sorte: 'demande' }] });
    expect(r.headers.get('Cache-Control')).toBe('private, no-store');
    expect(garde.mock.calls[0][1]).toBe('gestion');
    expect(lignes).toHaveBeenCalledWith(781);
  });
  it('sans le droit : refus, rien n’est lu ; un bien illisible : 400 ; une base en panne : 503', async () => {
    garde.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await GET(new Request('http://x/api/admin/gestion/historique/complements?lot=781'))).status).toBe(403);
    garde.mockResolvedValue(null);
    for (const q of ['', '?lot=abc', '?lot=0', '?lot=-3']) expect((await GET(new Request(`http://x/api/admin/gestion/historique/complements${q}`))).status).toBe(400);
    expect(lignes).not.toHaveBeenCalled();
    lignes.mockRejectedValue(new Error('panne'));
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await GET(new Request('http://x/api/admin/gestion/historique/complements?lot=781'))).status).toBe(503);
    erreur.mockRestore();
  });
});

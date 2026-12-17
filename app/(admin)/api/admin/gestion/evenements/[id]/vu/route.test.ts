import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const garde = vi.fn();
vi.mock('../../../../../../../lib/admin/garde', () => ({ exigerCompteActif: (...a: unknown[]) => garde(...a) }));
vi.mock('../../../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 11, libelle: 'essai.createur@exemple.test' }) }));
const marquer = vi.fn();
vi.mock('../../../../../../../lib/gestion/nouveautesColleguesRepo', () => ({ marquerVu: (...a: unknown[]) => marquer(...a) }));
const { POST } = await import('./route');

/** 🔴🔴 Arno (17/12/2026, 576) — « Vu » sur un élément : au droit Gestion, la personne de la SESSION, l'élément et sa version du corps. */
const req = (corps: unknown) => new Request('http://x/api/admin/gestion/evenements/53/vu', { method: 'POST', body: typeof corps === 'string' ? corps : JSON.stringify(corps) });
const ctx = { params: Promise.resolve({ id: '53' }) };
describe('POST /api/admin/gestion/evenements/[id]/vu', () => {
  beforeEach(() => { garde.mockReset().mockResolvedValue(null); marquer.mockReset().mockResolvedValue({ etat: 'ok', etapeId: 566, version: 'ajout', jusqua: '2026-12-17T21:00:00.000Z' }); });
  it('au droit « Gestion » : l’événement de l’adresse, l’élément et la version du corps, la personne de la session ; la réponse, sans cache', async () => {
    const r = await POST(req({ etapeId: 566, version: 'ajout' }), ctx);
    expect(await r.json()).toEqual({ etat: 'ok', etapeId: 566, version: 'ajout', jusqua: '2026-12-17T21:00:00.000Z' });
    expect(r.headers.get('Cache-Control')).toBe('private, no-store');
    expect(garde.mock.calls[0][1]).toBe('gestion');
    expect(marquer).toHaveBeenCalledWith(53, 566, 'ajout', { id: 11, libelle: 'essai.createur@exemple.test' });
  });
  it('un refus garde son statut et dit pourquoi ; sans le droit : refusé avant tout ; un corps illisible : la demande part vide (refusée par la règle)', async () => {
    marquer.mockResolvedValue({ etat: 'refus', statut: 403, motif: 'Seul le créateur de l’événement dit « Vu ».' });
    const r = await POST(req({ etapeId: 566, version: 'ajout' }), ctx);
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ etat: 'refus', motif: 'Seul le créateur de l’événement dit « Vu ».' });
    garde.mockResolvedValue(new Response(null, { status: 403 }));
    marquer.mockClear();
    expect((await POST(req({ etapeId: 566, version: 'ajout' }), ctx)).status).toBe(403);
    expect(marquer).not.toHaveBeenCalled();
    garde.mockResolvedValue(null);
    await POST(req('{pas du json'), ctx);
    expect(marquer).toHaveBeenLastCalledWith(53, Number.NaN, '', expect.anything());
  });
  it('une erreur de la base : 503, dite', async () => {
    marquer.mockRejectedValue(new Error('base'));
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await POST(req({ etapeId: 566, version: 'ajout' }), ctx)).status).toBe(503);
    erreur.mockRestore();
  });
});

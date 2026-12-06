import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 2) — PATCH /api/internaute/rectification. Cette route publique n'avait AUCUNE limite et
 * répondait « email déjà utilisé » : un seul jeton (valable 30 minutes) permettait d'y essayer des adresses mail à la chaîne pour savoir
 * lesquelles sont clientes. Aucun écran ne l'appelle depuis le 14/07/2026 : rien de visible ne change. Dépôts simulés.
 */
vi.mock('server-only', () => ({}));
const verifierJetonRectification = vi.fn();
vi.mock('../../../lib/internaute/jetonRectification', () => ({ verifierJetonRectification: (...a: unknown[]) => verifierJetonRectification(...a) }));
const { ErreurEmailDuplique } = vi.hoisted(() => ({ ErreurEmailDuplique: class extends Error {} }));
const rectifierInternaute = vi.fn();
vi.mock('../../../lib/internaute/cycleVie', () => ({ rectifierInternaute: (...a: unknown[]) => rectifierInternaute(...a), ErreurEmailDuplique }));

const { PATCH } = await import('./route');
const { oublierRythmes } = await import('../../../lib/cadence/memoire');
const req = (corps: unknown, ip = '203.0.113.7') => new Request('http://x/api/internaute/rectification', { method: 'PATCH',
  headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify(corps) });

beforeEach(() => {
  verifierJetonRectification.mockReset().mockResolvedValue('internaute-a');
  rectifierInternaute.mockReset().mockResolvedValue({ rectifie: true });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { vi.unstubAllEnvs(); oublierRythmes(); });

describe('🔴 la réponse ne dit plus qu’une adresse mail est déjà cliente', () => {
  it('ACCÈS BLOQUÉ : adresse déjà prise par un autre dossier → même statut et même corps qu’une rectification réussie', async () => {
    const reussie = await PATCH(req({ jeton: 'J', email: 'libre@exemple.fr' }));
    rectifierInternaute.mockRejectedValue(new ErreurEmailDuplique());
    const dejaPrise = await PATCH(req({ jeton: 'J', email: 'cliente@exemple.fr' }));
    expect(dejaPrise.status).toBe(reussie.status);
    expect(await dejaPrise.json()).toEqual(await reussie.json());
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : rectification valide → 200 ; jeton invalide → 401 ; saisie invalide → 422 ; dossier effacé → 404', async () => {
    const ok = await PATCH(req({ jeton: 'J', email: 'nouvelle@exemple.fr', telephone: '0612345678', prenom: 'ignoré' }));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, rectifie: true });
    expect(rectifierInternaute).toHaveBeenCalledWith('internaute-a', expect.objectContaining({ email: 'nouvelle@exemple.fr' }), null, 'tunnel');
    verifierJetonRectification.mockResolvedValue(null);
    expect((await PATCH(req({ jeton: 'périmé', email: 'a@b.fr' }))).status).toBe(401);
    verifierJetonRectification.mockResolvedValue('internaute-a');
    expect((await PATCH(req({ jeton: 'J', email: 'pas une adresse' }))).status).toBe(422);
    rectifierInternaute.mockResolvedValue({ rectifie: false });
    expect((await PATCH(req({ jeton: 'J', email: 'a@b.fr' }))).status).toBe(404);
  });
});

describe('🔴 un rythme maximum (la route n’en avait aucun)', () => {
  it('ACCÈS BLOQUÉ : au-delà de 12 appels en 10 minutes depuis une même adresse → 429, plus rien n’est essayé', async () => {
    vi.stubEnv('SVAV_CADENCE_EPREUVE', '1');
    vi.stubEnv('CADENCE_ENTETE_IP', 'x-forwarded-for');
    oublierRythmes();
    rectifierInternaute.mockRejectedValue(new ErreurEmailDuplique());
    const statuts: number[] = [];
    for (let i = 0; i < 16; i++) statuts.push((await PATCH(req({ jeton: 'J', email: `essai${i}@exemple.fr` }))).status);
    expect(statuts.slice(0, 12).every((s) => s === 200)).toBe(true);
    expect(statuts.slice(12).every((s) => s === 429)).toBe(true);
    expect(rectifierInternaute).toHaveBeenCalledTimes(12);
    // une autre machine n'est pas freinée par la première
    expect((await PATCH(req({ jeton: 'J', email: 'autre@exemple.fr' }, '198.51.100.9'))).status).toBe(200);
  });
});

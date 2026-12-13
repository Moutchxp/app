import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * 🔴🔴 (Arno, 13/12/2026, migration 556) — « Ouvrir la fiche de l'événement enregistre la visite (personne, événement, date) : c'est cela qui
 * vaut « vu ». Pendant la visite en cours, on utilise la date de la visite PRÉCÉDENTE. » La personne vient de la SESSION, jamais du corps.
 */
const gardeMock = vi.fn(async (..._a: unknown[]) => null as Response | null);
vi.mock('../../../../../../../lib/admin/garde', () => ({ exigerCompteActif: (...a: unknown[]) => gardeMock(...a) }));
vi.mock('../../../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 7, libelle: '_test.createur@exemple.test' }) }));
const visite = vi.fn(async (..._a: unknown[]) => ({ precedente: '2026-12-14T07:00:00.000Z', estCreateur: true, depuis: '2026-12-13T18:00:00.000Z' }) as unknown);
vi.mock('../../../../../../../lib/gestion/nouveautesColleguesRepo', () => ({ enregistrerVisite: (...a: unknown[]) => visite(...a) }));

const { POST } = await import('./route');
const appel = (id: string, corps: unknown = {}) => POST(new Request(`http://x/api/admin/gestion/evenements/${id}/visite`, { method: 'POST', body: JSON.stringify(corps) }),
  { params: Promise.resolve({ id }) });

beforeEach(() => { visite.mockClear(); gardeMock.mockClear(); });

describe('POST /evenements/[id]/visite', () => {
  it('enregistre la visite au nom de la SESSION (le corps ne dit rien) et rend la précédente', async () => {
    const r = await appel('50', { utilisateur: 999 });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ etat: 'ok', precedente: '2026-12-14T07:00:00.000Z', estCreateur: true, depuis: '2026-12-13T18:00:00.000Z' });
    expect(visite).toHaveBeenCalledWith(50, { id: 7, libelle: '_test.createur@exemple.test' });
  });
  it('sans la migration 556 : « sans_schema », rien d’écrit', async () => {
    visite.mockResolvedValueOnce(null);
    expect(await (await appel('50')).json()).toEqual({ etat: 'sans_schema' });
  });
  it('identifiant invalide : 400 ; la garde du module passe d’abord', async () => {
    expect((await appel('0')).status).toBe(400);
    gardeMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
    expect((await appel('50')).status).toBe(403);
    expect(visite).not.toHaveBeenCalled();
  });
});

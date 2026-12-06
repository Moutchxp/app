import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — CONNEXION FORCÉE. Les trois routes qui OUVRENT une session internaute (connexion, création de
 * compte, nouveau mot de passe) posent un cookie sans qu'aucune session ne soit exigée : une page tierce pouvait donc, par un formulaire
 * caché, connecter le navigateur d'un visiteur au compte d'un attaquant — qui recevait ensuite ses analyses et son certificat.
 * Elles n'acceptent désormais une requête que de notre site ; un outil sans navigateur (aucun en-tête d'origine) n'est pas concerné.
 */
vi.mock('server-only', () => ({}));
const poserCookie = vi.fn();
vi.mock('next/headers', () => ({ cookies: async () => ({ set: poserCookie, delete: vi.fn(), get: () => undefined }) }));
vi.mock('../../../lib/admin/motDePasse', () => ({ verifier: async () => true, hacher: async () => 'HASH' }));
vi.mock('../../../lib/internaute/authThrottle', () => ({ cleThrottle: (e: string) => `c:${e}`, verifierThrottle: async () => ({ bloque: false, retryAfter: 0 }), noterEchec: async () => undefined, noterSucces: async () => undefined }));
vi.mock('../../../lib/internaute/authCredential', () => ({ resoudreCredentialParEmail: async () => ({ internauteId: 'i-attaquant', hash: 'HASH' }), verifier: async () => true, politiqueMotDePasse: () => ({ ok: true, erreurs: [] }), poserMotDePasse: async () => undefined }));
vi.mock('../../../lib/internaute/authSession', () => ({ signerSession: async () => 'JETON', optionsCookieClient: () => ({}), NOM_COOKIE_CLIENT: 'svv_client_session' }));
vi.mock('../../../lib/internaute/jetonRectification', () => ({ verifierJetonRectification: async () => 'i-attaquant' }));
vi.mock('../../../lib/internaute/authCompte', () => ({ creerCompteInternaute: async () => ({ ok: true }) }));
vi.mock('../../../lib/cadence/limiteur', () => ({ verifierCadence: async () => ({ autorise: true, retryApresS: 0, code: 'cadence_depassee', sansCompte: true }) }));
vi.mock('../../../lib/internaute/resetMotDePasse', () => ({ consommerJetonReset: async () => ({ ok: true, internauteId: 'i-attaquant' }), confirmerReset: async () => ({ ok: true, internauteId: 'i-attaquant' }) }));

const login = (await import('./login/route')).POST;
const creer = (await import('./creer/route')).POST;
const confirmer = (await import('./reinitialiser/confirmer/route')).POST;

const requete = (chemin: string, corps: unknown, entetes: Record<string, string>) =>
  new Request(`https://authentification.sansvisavis.com${chemin}`, { method: 'POST', headers: { host: 'authentification.sansvisavis.com', ...entetes }, body: JSON.stringify(corps) });

const ROUTES: [string, (r: Request) => Promise<Response>, string, unknown][] = [
  ['connexion', login, '/api/internaute/auth/login', { email: 'attaquant@exemple.org', motDePasse: 'mot-de-passe-de-l-attaquant' }],
  ['création de compte', creer, '/api/internaute/auth/creer', { jeton: 'jeton-de-l-attaquant', motDePasse: 'mot-de-passe-de-l-attaquant' }],
  ['nouveau mot de passe', confirmer, '/api/internaute/auth/reinitialiser/confirmer', { jeton: 'jeton-de-l-attaquant', motDePasse: 'mot-de-passe-de-l-attaquant' }],
];

beforeEach(() => { poserCookie.mockClear(); });

describe.each(ROUTES)('%s', (_nom, route, chemin, corps) => {
  it.each([
    ['un autre site (navigateur récent)', { 'sec-fetch-site': 'cross-site', origin: 'https://site-pirate.example' }],
    ['un autre sous-domaine du même site', { 'sec-fetch-site': 'same-site', origin: 'https://blog.sansvisavis.com' }],
    ['un autre site (navigateur ancien : Origin seul)', { origin: 'https://site-pirate.example' }],
    ['un cadre isolé (Origin: null)', { origin: 'null' }],
  ])('🔴 refuse une requête venue de %s : 403, aucun cookie posé', async (_cas, entetes) => {
    const r = await route(requete(chemin, corps, entetes));
    expect(r.status).toBe(403);
    expect(poserCookie).not.toHaveBeenCalled();
  });

  it('accepte une requête de notre propre page', async () => {
    const r = await route(requete(chemin, corps, { 'sec-fetch-site': 'same-origin', origin: 'https://authentification.sansvisavis.com' }));
    expect(r.status).not.toBe(403);
  });
});

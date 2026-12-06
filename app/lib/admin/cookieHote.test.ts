import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat F8) — LE COOKIE DE SESSION DE L'ADMIN PORTE LE PRÉFIXE `__Host-` EN PRODUCTION.
 *
 * Ce que le préfixe empêche : un autre site du même domaine (le site vitrine `sansvisavis.com`, s'il était compromis) pose un cookie
 * « svv_admin_session » valable pour `.sansvisavis.com` ; le navigateur l'envoie à l'application, qui ouvre la session d'un autre compte.
 * Un cookie `__Host-` n'est accepté par le navigateur que `Secure`, de chemin `/`, SANS domaine — et l'application ne lit que lui.
 *
 * Deux familles de preuves : l'ancien nom n'ouvre plus rien en production (accès bloqué) ; rien ne change pour qui se connecte, ni en
 * développement ni en recette (nom inchangé, mêmes options).
 */
const { lireEtatCompte } = vi.hoisted(() => ({ lireEtatCompte: vi.fn() }));
vi.mock('./etatSession', async () => {
  const vrai = await vi.importActual<typeof import('./etatSession')>('./etatSession');
  return { ...vrai, lireEtatCompte };
});

import { nomCookieSession, optionsCookie, optionsEffacementCookie, NOM_COOKIE, NOM_COOKIE_HISTORIQUE, permsToutes, type SessionAdmin } from './session';

const SECRET = 'secret-de-test-suffisamment-long-pour-hs256-0123456789';
const ARNO: SessionAdmin = { sub: 1, identifiant: 'arno', role: 'administrateur', perms: permsToutes(), doitChanger: false, peutModifierPermis: true, empreinteMdp: 'emp-actuelle' };
const COMPTE_ACTIF = { actif: true, role: 'administrateur', perms: permsToutes(), empreinteMdp: 'emp-actuelle', versionSession: null };

beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = SECRET;
  lireEtatCompte.mockReset().mockResolvedValue(COMPTE_ACTIF);
});
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

/** Le serveur tel qu'il tourne en production : modules rechargés avec `NODE_ENV=production`. */
async function enProduction() {
  vi.stubEnv('NODE_ENV', 'production');
  vi.resetModules();
  const session = await import('./session');
  const { proxy } = await import('../../../proxy');
  return { session, proxy };
}
const requete = (chemin: string, cookie: string) => new NextRequest(new URL(`https://authentification.sansvisavis.com${chemin}`), { headers: new Headers({ cookie }) });

describe('nom du cookie de session', () => {
  it('production : préfixe __Host- ; développement, recette, tests : nom inchangé', () => {
    expect(nomCookieSession({ NODE_ENV: 'production' })).toBe('__Host-svv_admin_session');
    for (const env of [{ NODE_ENV: 'development' }, { NODE_ENV: 'test' }, {}]) expect(nomCookieSession(env)).toBe('svv_admin_session');
    expect(NOM_COOKIE_HISTORIQUE).toBe('svv_admin_session');
    expect(NOM_COOKIE).toBe('svv_admin_session'); // ici : ni production ni https
  });

  it('les options du cookie remplissent les trois exigences du préfixe : Secure, chemin /, AUCUN domaine', () => {
    const o = optionsCookie(true);
    expect(o).toMatchObject({ secure: true, path: '/', httpOnly: true, sameSite: 'strict' });
    expect(o).not.toHaveProperty('domain');
    const r = new NextResponse(null);
    r.cookies.set('__Host-svv_admin_session', 'jeton', o);
    const pose = r.headers.get('set-cookie') ?? '';
    expect(pose).toMatch(/^__Host-svv_admin_session=jeton;/);
    expect(pose).toMatch(/;\s*Path=\/(;|$)/);
    expect(pose).toMatch(/;\s*Secure(;|$)/i);
    expect(pose).toMatch(/;\s*HttpOnly(;|$)/i);
    expect(pose).not.toMatch(/Domain=/i);
  });

  it('🔴 l’effacement porte lui aussi Secure et le chemin / en production (sinon le navigateur l’ignore et la déconnexion ne déconnecte plus)', () => {
    expect(optionsEffacementCookie({ NODE_ENV: 'production' })).toEqual({ path: '/', secure: true });
    const r = new NextResponse(null);
    r.cookies.set('__Host-svv_admin_session', '', { ...optionsEffacementCookie({ NODE_ENV: 'production' }), maxAge: 0 });
    const efface = r.headers.get('set-cookie') ?? '';
    expect(efface).toMatch(/^__Host-svv_admin_session=;/);
    expect(efface).toMatch(/;\s*Path=\/(;|$)/);
    expect(efface).toMatch(/;\s*Secure(;|$)/i);
    expect(efface).toMatch(/Max-Age=0/i);
    expect(efface).not.toMatch(/Domain=/i);
  });

  it('hors production : l’effacement est celui d’avant (chemin seul)', () => {
    for (const env of [{ NODE_ENV: 'development' }, { NODE_ENV: 'test' }, {}]) expect(optionsEffacementCookie(env)).toEqual({ path: '/' });
  });
});

describe('🔴 garde central EN PRODUCTION', () => {
  it('ACCÈS BLOQUÉ : une session valide présentée sous l’ANCIEN nom (celui qu’un autre site du domaine peut poser) n’ouvre plus rien', async () => {
    const { session, proxy } = await enProduction();
    expect(session.NOM_COOKIE).toBe('__Host-svv_admin_session');
    const jeton = await session.signerJeton(ARNO);
    const api = await proxy(requete('/api/admin/curation', `svv_admin_session=${jeton}`));
    expect(api.status).toBe(401);
    const page = await proxy(requete('/admin/gestion', `svv_admin_session=${jeton}`));
    expect(page.status).toBe(307);
    expect(page.headers.get('location')).toMatch(/\/admin\/login/);
    expect(lireEtatCompte).not.toHaveBeenCalled(); // le jeton n'est même pas lu
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : la même session sous le nom __Host- passe, page et route', async () => {
    const { session, proxy } = await enProduction();
    const jeton = await session.signerJeton(ARNO);
    for (const chemin of ['/admin/gestion', '/api/admin/curation']) {
      const res = await proxy(requete(chemin, `__Host-svv_admin_session=${jeton}`));
      expect(res.status, chemin).toBe(200);
      expect(res.headers.get('x-middleware-next'), chemin).toBe('1');
    }
  });

  it('les deux noms présentés ensemble : seul le cookie __Host- compte (celui de l’autre site est ignoré)', async () => {
    const { session, proxy } = await enProduction();
    const leSien = await session.signerJeton(ARNO);
    const pose = await session.signerJeton({ ...ARNO, sub: 99, identifiant: 'intrus' });
    const res = await proxy(requete('/api/admin/curation', `svv_admin_session=${pose}; __Host-svv_admin_session=${leSien}`));
    expect(res.status).toBe(200);
    expect(lireEtatCompte).toHaveBeenCalledWith(1);
    expect(lireEtatCompte).not.toHaveBeenCalledWith(99);
  });

  it('session refusée (compte désactivé) : le cookie __Host- est effacé avec Secure et le chemin /', async () => {
    const { session, proxy } = await enProduction();
    lireEtatCompte.mockResolvedValue({ ...COMPTE_ACTIF, actif: false });
    const res = await proxy(requete('/admin/gestion', `__Host-svv_admin_session=${await session.signerJeton(ARNO)}`));
    expect(res.status).toBe(307);
    const efface = res.headers.get('set-cookie') ?? '';
    expect(efface).toMatch(/^__Host-svv_admin_session=;/);
    expect(efface).toMatch(/;\s*Path=\/(;|$)/);
    expect(efface).toMatch(/;\s*Secure(;|$)/i);
    expect(efface).not.toMatch(/Domain=/i);
  });
});

describe('développement et recette : rien ne change', () => {
  it('le garde central lit toujours « svv_admin_session », et l’efface comme avant', async () => {
    const { proxy } = await import('../../../proxy');
    const { signerJeton } = await import('./session');
    const jeton = await signerJeton(ARNO);
    const ok = await proxy(new NextRequest(new URL('http://localhost:3000/api/admin/curation'), { headers: new Headers({ cookie: `svv_admin_session=${jeton}` }) }));
    expect(ok.status).toBe(200);
    lireEtatCompte.mockResolvedValue({ ...COMPTE_ACTIF, actif: false });
    const refus = await proxy(new NextRequest(new URL('http://localhost:3000/admin/gestion'), { headers: new Headers({ cookie: `svv_admin_session=${jeton}` }) }));
    expect(refus.status).toBe(307);
    const efface = refus.headers.get('set-cookie') ?? '';
    expect(efface).toMatch(/^svv_admin_session=;/);
    expect(efface).not.toMatch(/Secure/i); // http local : un effacement « Secure » serait refusé par Safari
  });
});

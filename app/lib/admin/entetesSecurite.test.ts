import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import nextConfig from '../../../next.config';
import { entetesSecuriteAdmin, entetesSecuriteSite, reglesAdmin, CHEMINS_ADMIN, CHEMINS_A_JETON, CSP_CADRE_SITE, ORIGINES_CADRE_SITE, SOURCE_HORS_ADMIN, SOURCE_SITE,
  type RegleEntetes } from './entetesSecurite';

/**
 * AUDIT POINT 7 (15/10/2026) — avant ce lot, `next.config.ts` n'avait AUCUN `headers()` : l'admin ne recevait ni anti-cadre,
 * ni nosniff, ni Referrer-Policy, ni HSTS (audit §4). Ce test lit la VRAIE configuration de Next.
 *
 * 🔴 AUDIT DE SÉCURITÉ DU 06/12/2026 (constat M5 du 13/11/2026) — le reste du site reçoit `nosniff`, une consigne de `Referer` et HSTS.
 * Les en-têtes qu'un chemin reçoit sont calculés ICI comme Next les calcule : toutes les règles qui attrapent le chemin (son propre
 * lecteur de chemins, `getPathMatch`), dans l'ordre, la dernière l'emportant pour un même en-tête.
 */
function entetesDe(regles: RegleEntetes[], chemin: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of regles) {
    if (getPathMatch(r.source, { strict: true, removeUnnamedParams: true })(chemin) === false) continue;
    for (const h of r.headers) out[h.key] = h.value;
  }
  return out;
}
const PROD = entetesSecuriteAdmin(true);
const DEV = entetesSecuriteAdmin(false);

describe('en-têtes de sécurité de l’admin (point 7) — inchangés', () => {
  it('next.config pose bien ces règles (les mêmes que `entetesSecuriteAdmin`)', async () => {
    expect(typeof nextConfig.headers).toBe('function');
    const regles = await nextConfig.headers!();
    expect(regles.map((r) => r.source)).toEqual([SOURCE_SITE, ...CHEMINS_A_JETON, SOURCE_HORS_ADMIN, ...CHEMINS_ADMIN]);
  });

  it.each(['/admin', '/admin/login', '/admin/gestion', '/admin/location/complements', '/api/admin/session', '/api/admin/gestion/pieces/12'])(
    '« %s » : anti-cadre SAMEORIGIN, nosniff, Referrer-Policy same-origin, HSTS en production', (chemin) => {
      expect(entetesDe(PROD, chemin)).toEqual({
        'X-Frame-Options': 'SAMEORIGIN', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Strict-Transport-Security': 'max-age=31536000',
      });
      expect(entetesDe(DEV, chemin)['Strict-Transport-Security']).toBeUndefined(); // pas en développement (http local)
    });

  it.each(['/admin', '/admin/login', '/admin/gestion', '/admin/permis/piece/reponse/12', '/api/admin/session', '/api/admin/gestion/pieces/12',
    '/api/admin/gestion/messages/3/original', '/api/admin/gestion/messages/3/image', '/api/admin/gestion/drive/apercu', '/api/admin/permis/reponses'])(
    'AUCUNE CSP posée par la configuration sur « %s » (les routes de pièces et de mails posent la leur, plus stricte — elle ne doit pas être remplacée)', (chemin) => {
      expect(entetesDe(PROD, chemin)['Content-Security-Policy']).toBeUndefined();
      expect(entetesDe(DEV, chemin)['Content-Security-Policy']).toBeUndefined();
    });

  it('la seule CSP de la configuration est celle du site public, sur la seule source « hors admin »', () => {
    const avecCsp = PROD.filter((r) => r.headers.some((h) => h.key === 'Content-Security-Policy'));
    expect(avecCsp.map((r) => r.source)).toEqual([SOURCE_HORS_ADMIN]);
    for (const r of reglesAdmin(true)) expect(r.headers.find((h) => h.key === 'Content-Security-Policy')).toBeUndefined();
  });

  it('HSTS : un an, SANS includeSubDomains', () => {
    expect(reglesAdmin(true)[0].headers.find((h) => h.key === 'Strict-Transport-Security')?.value).toBe('max-age=31536000');
  });
});

describe('🔴 en-têtes du reste du site (audit du 06/12/2026)', () => {
  it.each(['/', '/origine', '/capteurs', '/espace', '/espace/connexion', '/espace/certificats/12/apercu', '/api/sante', '/api/analyse', '/api/internaute/espace/certificats/3/telecharger',
    '/verifier/document', '/api/tache/piece', '/qui-sommes-nous', '/_next/static/chunks/x.js'])('« %s » : nosniff, Referer limité au nom du site, HSTS en production', (chemin) => {
    expect(entetesDe(PROD, chemin)).toEqual({
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Strict-Transport-Security': 'max-age=31536000',
      'Content-Security-Policy': CSP_CADRE_SITE,
    });
    expect(entetesDe(DEV, chemin)).toEqual({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Content-Security-Policy': CSP_CADRE_SITE });
  });

  it.each(['/tache/reponse', '/rdv/reponse', '/desabonner', '/cada/confirmer', '/espace/reinitialiser', '/verifier'])(
    '🔴 « %s » (adresse à jeton) : aucun Referer n’en part', (chemin) => {
      expect(entetesDe(PROD, chemin)['Referrer-Policy']).toBe('no-referrer');
      expect(entetesDe(PROD, chemin)['X-Content-Type-Options']).toBe('nosniff');
    });

  it('🔴 la page publique /complement n’est PAS touchée : ses propres en-têtes (plus stricts) ne sont remplacés par aucun des nôtres', () => {
    for (const chemin of ['/complement/abcDEF123', '/complement/abcDEF123/arret', '/complement/abcDEF123/adresse', '/complement']) {
      expect(entetesDe(PROD, chemin)).toEqual({});
    }
    expect(entetesDe(PROD, '/complements')['X-Content-Type-Options']).toBe('nosniff'); // un autre chemin qui commence pareil est bien couvert
  });

});

/**
 * 🔴 ANTI-ENCADREMENT DU SITE PUBLIC — décision d'Arno du 06/12/2026 (elle remplace celle du 15/10/2026, « ne rien poser hors de l'admin »).
 * Deux preuves par chemin : un autre site ne peut plus encadrer la page (accès bloqué) ; rien d'autre n'est restreint (écran inchangé).
 */
describe('🔴 anti-encadrement du site public (décision d’Arno du 06/12/2026)', () => {
  const RACINE = join(__dirname, '..', '..', '..');
  const fichiersTs = (dossier: string): string[] => readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : fichiersTs(chemin);
    return /\.tsx?$/.test(e.name) && !/\.(test|itest)\.tsx?$/.test(e.name) ? [chemin] : [];
  });

  it('la liste est EXACTEMENT celle de la décision : le site lui-même, le site vitrine, l’application', () => {
    expect(CSP_CADRE_SITE).toBe("frame-ancestors 'self' https://sansvisavis.com https://www.sansvisavis.com https://authentification.sansvisavis.com");
    expect([...ORIGINES_CADRE_SITE]).toEqual(["'self'", 'https://sansvisavis.com', 'https://www.sansvisavis.com', 'https://authentification.sansvisavis.com']);
    for (const o of ORIGINES_CADRE_SITE) expect(o === "'self'" || /^https:\/\/[a-z0-9.-]+$/.test(o)).toBe(true); // ni joker, ni http, ni chemin
  });

  it('🔴 ÉCRAN INCHANGÉ : la politique ne porte QUE « frame-ancestors » — ni script, ni style, ni image, ni connexion ne sont restreints', () => {
    expect(CSP_CADRE_SITE.split(';').map((d) => d.trim().split(/\s+/)[0])).toEqual(['frame-ancestors']);
    expect(CSP_CADRE_SITE).not.toMatch(/default-src|script-src|style-src|img-src|connect-src|sandbox/);
  });

  it.each(['/', '/origine', '/capteurs', '/verifier', '/verifier/document', '/espace', '/espace/connexion', '/espace/reinitialiser', '/tache/reponse', '/rdv/reponse', '/desabonner',
    '/cada/confirmer', '/api/sante', '/api/certificat', '/api/internaute/espace/certificats/3/telecharger', '/api/tache/piece', '/administrateur', '/api/administration',
    '/complements', '/_next/static/chunks/x.js'])('🔴 ACCÈS BLOQUÉ : « %s » ne peut être encadré que par nous (production et développement)', (chemin) => {
    expect(entetesDe(PROD, chemin)['Content-Security-Policy']).toBe(CSP_CADRE_SITE);
    expect(entetesDe(DEV, chemin)['Content-Security-Policy']).toBe(CSP_CADRE_SITE);
  });

  it('pas de X-Frame-Options sur le site public : il ne sait pas dire une liste, il contredirait « frame-ancestors »', () => {
    for (const r of entetesSecuriteSite(true)) expect(r.headers.find((h) => h.key === 'X-Frame-Options')).toBeUndefined();
    for (const chemin of ['/', '/origine', '/verifier', '/espace/connexion', '/api/sante']) expect(entetesDe(PROD, chemin)['X-Frame-Options']).toBeUndefined();
  });

  it.each(['/admin', '/admin/login', '/admin/gestion', '/api/admin/session', '/ADMIN/login', '/API/ADMIN/session'])(
    '🔴 l’admin garde sa règle, PLUS STRICTE (« %s » : elle-même seulement) — le site vitrine n’y est pas admis', (chemin) => {
      expect(entetesDe(PROD, chemin)['X-Frame-Options']).toBe('SAMEORIGIN');
      expect(entetesDe(PROD, chemin)['Content-Security-Policy']).toBeUndefined();
    });

  it('🔴 /complement garde la sienne, plus stricte encore (aucun cadre) : rien de la configuration ne l’atteint', async () => {
    for (const chemin of ['/complement', '/complement/abcDEF123', '/complement/abcDEF123/arret', '/COMPLEMENT/abc']) expect(entetesDe(PROD, chemin)).toEqual({});
    const { entetesPublics, CSP_PUBLIQUE } = await import('../location/complement/rendu');
    expect(entetesPublics()['X-Frame-Options']).toBe('DENY');
    expect(CSP_PUBLIQUE).toContain("frame-ancestors 'none'");
  });

  /**
   * 🔴 LE PIÈGE QUE CETTE RÈGLE GÉNÉRALE POURRAIT OUVRIR : un en-tête de la configuration REMPLACE celui d'une route. Une route publique qui
   * poserait un jour sa propre `Content-Security-Policy` (un `sandbox` sur un document servi, par exemple) la perdrait EN SILENCE. Deux gardes.
   */
  it('aucune route hors de l’admin et de /complement ne pose de Content-Security-Policy (la règle générale ne remplace donc rien)', () => {
    const routes = fichiersTs(join(RACINE, 'app')).filter((f) => /[\\/]route\.ts$/.test(f)).map((f) => relative(RACINE, f).split('\\').join('/'))
      .filter((f) => !f.startsWith('app/(admin)/') && !f.startsWith('app/complement/'));
    expect(routes.length).toBeGreaterThan(20);
    for (const f of routes) {
      const source = readFileSync(join(RACINE, f), 'utf8');
      expect(source, f).not.toMatch(/content-security-policy/i);
      expect(source, f).not.toMatch(/piecePermisServie|complement\/rendu/); // les deux aides qui en posent une
    }
  });

  it('inventaire des fichiers qui posent une Content-Security-Policy : en ajouter un oblige à relire cette règle', () => {
    const porteurs = [...fichiersTs(join(RACINE, 'app')), join(RACINE, 'proxy.ts'), join(RACINE, 'next.config.ts')]
      .filter((f) => /content-security-policy/i.test(readFileSync(f, 'utf8'))).map((f) => relative(RACINE, f).split('\\').join('/')).sort();
    expect(porteurs).toEqual([
      'app/(admin)/api/admin/gestion/drive/apercu/route.ts',
      'app/(admin)/api/admin/gestion/messages/[id]/image/route.ts',
      'app/(admin)/api/admin/gestion/messages/[id]/integree/route.ts',
      'app/(admin)/api/admin/gestion/messages/[id]/original/route.ts',
      'app/(admin)/api/admin/gestion/signature/image/route.ts',
      'app/lib/admin/entetesSecurite.ts',     // la règle du site public (cette épreuve)
      'app/lib/gestion/cadreMail.ts',         // une balise <meta> dans le cadre d'un mail, pas un en-tête
      'app/lib/location/complement/rendu.ts', // /complement : exclu de la configuration
      'app/lib/permis/piecePermisServie.ts',  // pièces de permis : routes de l'admin seulement (garde ci-dessus)
    ].sort());
  });
});

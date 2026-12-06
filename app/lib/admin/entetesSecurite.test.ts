import { describe, it, expect } from 'vitest';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import nextConfig from '../../../next.config';
import { entetesSecuriteAdmin, entetesSecuriteSite, reglesAdmin, CHEMINS_ADMIN, CHEMINS_A_JETON, SOURCE_SITE, type RegleEntetes } from './entetesSecurite';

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
    expect(regles.map((r) => r.source)).toEqual([SOURCE_SITE, ...CHEMINS_A_JETON, ...CHEMINS_ADMIN]);
  });

  it.each(['/admin', '/admin/login', '/admin/gestion', '/admin/location/complements', '/api/admin/session', '/api/admin/gestion/pieces/12'])(
    '« %s » : anti-cadre SAMEORIGIN, nosniff, Referrer-Policy same-origin, HSTS en production', (chemin) => {
      expect(entetesDe(PROD, chemin)).toEqual({
        'X-Frame-Options': 'SAMEORIGIN', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Strict-Transport-Security': 'max-age=31536000',
      });
      expect(entetesDe(DEV, chemin)['Strict-Transport-Security']).toBeUndefined(); // pas en développement (http local)
    });

  it('PAS de CSP globale (les routes de pièces et de mails posent la leur, plus stricte — elle ne doit pas être remplacée)', () => {
    for (const r of PROD) expect(r.headers.find((h) => h.key === 'Content-Security-Policy')).toBeUndefined();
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
    });
    expect(entetesDe(DEV, chemin)).toEqual({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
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

  it('aucun anti-cadre hors de l’admin (décision du 15/10/2026 conservée : un éventuel encadrement par le site vitrine n’est pas touché)', () => {
    for (const r of entetesSecuriteSite(true)) expect(r.headers.find((h) => h.key === 'X-Frame-Options')).toBeUndefined();
    for (const chemin of ['/', '/origine', '/verifier', '/espace/connexion']) expect(entetesDe(PROD, chemin)['X-Frame-Options']).toBeUndefined();
  });
});

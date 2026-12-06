import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { adresseApplication } from '../gestion/adresseApplication';
import { cookieSecurise, optionsCookie } from '../admin/session';

/**
 * 🔴 Arno (15/11/2026) — LA RECETTE PUBLIÉE PAR UN TUNNEL (test sur iPhone) : les liens des mails de recette mènent au tunnel https (même
 * variable que la production), JAMAIS hors recette ; le cookie de session est `Secure` en https ; le nom d'hôte du tunnel n'est admis
 * par le serveur de développement que par une variable de recette (rien d'écrit en dur).
 */
const TUNNEL = 'https://essai-iphone-xyz.trycloudflare.com';

describe('liens des mails : le tunnel https, en recette seulement', () => {
  it('recette : les liens mènent au tunnel', () => {
    expect(adresseApplication({ SVAV_RECETTE: '1', NODE_ENV: 'development', GESTION_URL_APPLICATION: TUNNEL })).toEqual({ base: TUNNEL, locale: false });
  });
  it('hors recette : un tunnel reste refusé (liens locaux, comme avant)', () => {
    expect(adresseApplication({ NODE_ENV: 'development', GESTION_URL_APPLICATION: TUNNEL }).locale).toBe(true);
    expect(adresseApplication({ SVAV_RECETTE: '1', NODE_ENV: 'production', GESTION_URL_APPLICATION: TUNNEL }).locale).toBe(true);
  });
  it('un tunnel en http n’est jamais accepté', () => {
    expect(adresseApplication({ SVAV_RECETTE: '1', NODE_ENV: 'development', GESTION_URL_APPLICATION: 'http://essai.trycloudflare.com' }).locale).toBe(true);
  });
});

describe('cookie de session `Secure` en https', () => {
  it('production : toujours ; ailleurs : quand la requête arrive en https (tunnel)', () => {
    expect(cookieSecurise(new Headers(), { NODE_ENV: 'production' })).toBe(true);
    expect(cookieSecurise(new Headers({ 'x-forwarded-proto': 'https' }), { NODE_ENV: 'development' })).toBe(true);
    expect(cookieSecurise(new Headers({ 'x-forwarded-proto': 'http' }), { NODE_ENV: 'development' })).toBe(false);
    expect(cookieSecurise(null, { NODE_ENV: 'development' })).toBe(false);
    expect(optionsCookie(true)).toMatchObject({ secure: true, sameSite: 'strict', httpOnly: true });
  });
  it('les quatre endroits qui posent le cookie suivent la requête', () => {
    for (const f of ['app/(admin)/api/admin/session/route.ts', 'app/(admin)/api/admin/reinitialiser/route.ts', 'app/(admin)/api/admin/compte/mot-de-passe/route.ts', 'proxy.ts']) {
      const s = readFileSync(f, 'utf8');
      expect(s, f).toContain('optionsCookie(cookieSecurise(request.headers))');
      expect(s, f).not.toContain("optionsCookie(process.env.NODE_ENV === 'production')");
    }
  });
});

describe('le tunnel n’est admis que par une variable de recette', () => {
  it('next.config lit RECETTE_ORIGINES_DEV ; aucun nouveau nom de tunnel en dur', () => {
    const s = readFileSync('next.config.ts', 'utf8');
    expect(s).toContain("(process.env.RECETTE_ORIGINES_DEV ?? '').split(',')");
  });

  /**
   * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat F9) — n'importe qui peut ouvrir un tunnel `…trycloudflare.com`. Avec le joker
   * `*.trycloudflare.com`, une page servie depuis le tunnel d'un inconnu était admise à interroger l'outillage du serveur de développement
   * (qui sert le code source) ; un ancien nom de tunnel, lui, peut être repris par un autre. Seul le tunnel de la recette en cours est admis.
   */
  it('🔴 ACCÈS BLOQUÉ : plus aucun joker ni nom de tunnel en dur dans les origines admises par le serveur de développement', () => {
    const s = readFileSync('next.config.ts', 'utf8');
    const code = s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n'); // le code, sans ses commentaires
    const liste = code.slice(code.indexOf('allowedDevOrigins:'), code.indexOf('poweredByHeader'));
    expect(liste).toContain("'192.168.1.164'"); // le Mac sur le réseau local (essais depuis le téléphone) : inchangé
    expect(liste).not.toMatch(/\*/);
    expect(code).not.toMatch(/trycloudflare|ngrok|loca\.lt/);
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : le tunnel donné à `npm run recette` (RECETTE_URL_PUBLIQUE) est admis par son nom exact, et lui seul', async () => {
    const lire = async (v: string | undefined) => {
      if (v === undefined) vi.stubEnv('RECETTE_ORIGINES_DEV', ''); else vi.stubEnv('RECETTE_ORIGINES_DEV', v);
      vi.resetModules();
      return ((await import('../../../next.config')).default.allowedDevOrigins ?? []) as string[];
    };
    try {
      expect(await lire('essai-iphone-xyz.trycloudflare.com')).toEqual(['192.168.1.164', 'essai-iphone-xyz.trycloudflare.com']);
      expect(await lire(undefined)).toEqual(['192.168.1.164']); // sans recette publiée : aucun tunnel
      expect(await lire(' a.trycloudflare.com , b.trycloudflare.com ')).toEqual(['192.168.1.164', 'a.trycloudflare.com', 'b.trycloudflare.com']);
    } finally { vi.unstubAllEnvs(); vi.resetModules(); }
  });

  it('🔴 l’en-tête « X-Powered-By » n’est plus envoyé (il annonçait le logiciel du serveur à tout visiteur)', async () => {
    expect((await import('../../../next.config')).default.poweredByHeader).toBe(false);
  });
  it('recette.sh : RECETTE_URL_PUBLIQUE autre qu’un https://…trycloudflare.com → rien n’est lancé', () => {
    const s = readFileSync('scripts/recette.sh', 'utf8');
    expect(s).toContain('^https://[a-z0-9-]+\\.trycloudflare\\.com/?$');
    expect(s).toContain('GESTION_URL_APPLICATION="${APPEL_URL_PUBLIQUE%/}"');
    expect(() => execFileSync('bash', ['-n', 'scripts/recette.sh'])).not.toThrow();
  });
});

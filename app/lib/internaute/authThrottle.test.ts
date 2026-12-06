import { describe, it, expect, beforeEach, vi } from 'vitest';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../db/client', () => ({ query }));

import { delaiPour, verifierThrottle, cleThrottle, cleThrottleSuppression, noterEchec } from './authThrottle';
import { oublierPannes } from '../auth/pannesEssais';

describe('authThrottle — backoff + fail-safe (état séparé, clé HACHÉE)', () => {
  // ⚠️ CORPS DE BLOC (pas d'expression) : `() => query.mockReset()` RENVERRAIT le mock, que vitest prendrait pour un
  // teardown et rappellerait après chaque test → dans le test d'échec, ce rappel déclencherait le throw. (Cf. antiBruteforce.test.)
  beforeEach(() => {
    query.mockReset();
    oublierPannes(); // (06/12/2026, M19) mémoire des pannes remise à zéro entre deux épreuves
    vi.spyOn(console, 'error').mockImplementation(() => undefined); // la ligne « compteurs indisponibles » du journal
  });

  it('cleThrottle : SHA-256 hex, insensible casse/espaces, JAMAIS l’e-mail en clair', () => {
    const c = cleThrottle('  A.Jorel@Example.com ');
    expect(c).toMatch(/^[0-9a-f]{64}$/);
    expect(c).toBe(cleThrottle('a.jorel@example.com')); // normalisé
    expect(c).not.toContain('@');
  });

  it('delaiPour : 0 sous le seuil, backoff exponentiel plafonné à MAX_S', () => {
    expect(delaiPour(4)).toBe(0);
    expect(delaiPour(5)).toBe(2); // base
    expect(delaiPour(6)).toBe(4);
    expect(delaiPour(7)).toBe(8);
    expect(delaiPour(1000)).toBe(300); // plafond
  });

  it('verifierThrottle : BLOQUE après ≥ seuil échecs récents (Retry-After > 0)', async () => {
    query.mockResolvedValue({ rows: [{ n: 6, dernier: new Date().toISOString() }] });
    const v = await verifierThrottle('cle');
    expect(v.bloque).toBe(true);
    expect(v.retryAfter).toBeGreaterThan(0);
  });

  it('verifierThrottle : sous le seuil → ne bloque pas', async () => {
    query.mockResolvedValue({ rows: [{ n: 2, dernier: new Date().toISOString() }] });
    expect((await verifierThrottle('cle')).bloque).toBe(false);
  });

  it('🔴 (06/12/2026, M19 — remplace le « fail-safe ») erreur de la base → l’essai est REFUSÉ (30 s) ; noterEchec ne throw toujours pas', async () => {
    // Throw SYNCHRONE : catché par le try/catch de chaque fonction, SANS créer de promesse rejetée (évite le
    // faux positif « unhandled rejection » de vitest sur les résultats de mock). Le catch couvre les deux cas.
    query.mockImplementation(() => { throw new Error('db down'); });
    expect(await verifierThrottle('cle')).toEqual({ bloque: true, retryAfter: 30 });
    await expect(noterEchec('cle')).resolves.toBeUndefined();
  });

  it('🔴 M19 — un échec qui ne peut pas être enregistré ferme SA clé 30 s, sans relire la base ; une autre clé reste ouverte', async () => {
    query.mockImplementation(async (sql: string) => {
      if (/^\s*INSERT INTO internaute_login_echec/.test(sql)) throw new Error('disque plein');
      return { rows: [{ n: 0, dernier: null }] };
    });
    expect((await verifierThrottle('cle-a')).bloque).toBe(false);
    await noterEchec('cle-a');
    const lectures = query.mock.calls.length;
    const v = await verifierThrottle('cle-a');
    expect(v.bloque).toBe(true);
    expect(v.retryAfter).toBeLessThanOrEqual(30);
    expect(query.mock.calls.length).toBe(lectures);
    expect((await verifierThrottle('cle-b')).bloque).toBe(false);
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : base qui répond → aucun refus de panne', async () => {
    query.mockResolvedValue({ rows: [{ n: 0, dernier: null }] });
    await noterEchec('cle');
    expect(await verifierThrottle('cle')).toEqual({ bloque: false, retryAfter: 0 });
  });
});

import { createHash } from 'node:crypto';
describe('cleThrottleSuppression — espace de clés DISJOINT (préfixe suppr:)', () => {
  it('= sha256("suppr:"+id), keyé par internauteId', () => {
    expect(cleThrottleSuppression('uuid-1')).toBe(createHash('sha256').update('suppr:uuid-1', 'utf8').digest('hex'));
  });
  it('DISJOINT de la clé de login (sha256(email)) — une session volée ne sert pas d’oracle de mot de passe', () => {
    expect(cleThrottleSuppression('uuid-1')).not.toBe(cleThrottle('uuid-1'));
    expect(cleThrottleSuppression('a@b.co')).not.toBe(cleThrottle('a@b.co'));
  });
});

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CSRF_DUREE_MS, egaux, empreinteDe, FORME_JETON, genererJeton, signerCsrf, verifierCsrf } from './jeton';

/** 🔴🔴 Arno (05/12/2026) — le jeton : 256 bits aléatoires, empreinte SHA-256 seule en base ; le contre-CSRF signé. */
const ENV = { GESTION_JETON_CLE: 'ab'.repeat(32) };

describe('jeton', () => {
  it('32 octets aléatoires en base64url (43 caractères) ; l’empreinte est le SHA-256 du jeton ; deux jetons ne se ressemblent pas', () => {
    const a = genererJeton();
    const b = genererJeton();
    expect(a.jeton).toMatch(FORME_JETON);
    expect(Buffer.from(a.jeton, 'base64url')).toHaveLength(32);
    expect(a.empreinte.equals(createHash('sha256').update(a.jeton).digest())).toBe(true);
    expect(a.jeton).not.toBe(b.jeton);
    expect(empreinteDe(a.jeton)?.equals(a.empreinte)).toBe(true);
  });
  it('une forme fausse n’a pas d’empreinte (elle n’atteint jamais la base) ; un caractère modifié donne une autre empreinte', () => {
    const { jeton, empreinte } = genererJeton();
    for (const faux of ['', 'abc', `${jeton}x`, jeton.slice(1), `${jeton.slice(0, 42)}!`, `${jeton.slice(0, 20)}/${jeton.slice(21)}`, 12, null]) expect(empreinteDe(faux)).toBeNull();
    const modifie = `${jeton.slice(0, 10)}${jeton[10] === 'A' ? 'B' : 'A'}${jeton.slice(11)}`;
    expect(empreinteDe(modifie)?.equals(empreinte)).toBe(false);
  });
  it('égalité en temps constant (longueurs différentes : faux)', () => {
    expect(egaux(Buffer.from('ab'), Buffer.from('ab'))).toBe(true);
    expect(egaux(Buffer.from('ab'), Buffer.from('abc'))).toBe(false);
  });
});

describe('contre-CSRF', () => {
  const { empreinte } = genererJeton();
  const t0 = 1_800_000_000_000;
  it('signé pour CE jeton, valable 2 heures, jamais pour un autre jeton ni modifié', () => {
    const c = signerCsrf(empreinte, t0, ENV);
    expect(verifierCsrf(empreinte, c, t0 + 1000, ENV)).toBe(true);
    expect(verifierCsrf(empreinte, c, t0 + CSRF_DUREE_MS + 1, ENV)).toBe(false);
    expect(verifierCsrf(empreinte, c, t0 - 1, ENV)).toBe(false);
    expect(verifierCsrf(genererJeton().empreinte, c, t0 + 1000, ENV)).toBe(false);
    const [t, h] = c.split('.') as [string, string];
    expect(verifierCsrf(empreinte, `${t}.${h.slice(0, 63)}${h[63] === '0' ? '1' : '0'}`, t0 + 1000, ENV)).toBe(false);
    expect(verifierCsrf(empreinte, `${Number(t) + 1}.${h}`, t0 + 1000, ENV)).toBe(false);
    expect(verifierCsrf(empreinte, undefined, t0, ENV)).toBe(false);
  });
  it('sans clé de configuration : jamais valide (aucune exception)', () => {
    expect(verifierCsrf(empreinte, `${t0}.${'0'.repeat(64)}`, t0, {})).toBe(false);
  });
});

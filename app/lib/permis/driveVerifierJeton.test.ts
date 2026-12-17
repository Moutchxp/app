import { describe, expect, it } from 'vitest';
import type { ConfigDrive } from './drive';
import { empreinte8, texteVerdict, verifierJetonDrive } from './driveVerifierJeton';

/** Vérification du jeton Drive (Arno, 17/12/2026) : `fetch` factice, aucun réseau, aucune valeur dans le texte rendu. */
const CONFIG: ConfigDrive = { clientId: 'cid-fictif', clientSecret: 'secret-fictif', refreshToken: '1//0jeton-fictif-de-rafraichissement' };

function fauxFetch(o: { token?: number; drive?: number; fichiers?: number; panne?: 'token' | 'drive' }) {
  const appels: string[] = [];
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    appels.push(`${init?.method ?? 'GET'} ${url}`);
    if (url.includes('oauth2.googleapis.com/token')) {
      if (o.panne === 'token') throw new Error('réseau coupé');
      const st = o.token ?? 200;
      return new Response(st === 200 ? JSON.stringify({ access_token: 'acces-fictif' }) : JSON.stringify({ error: 'invalid_grant' }), { status: st });
    }
    if (o.panne === 'drive') throw new Error('réseau coupé');
    const st = o.drive ?? 200;
    return new Response(st === 200 ? JSON.stringify({ files: Array.from({ length: o.fichiers ?? 1 }, (_, i) => ({ id: `f${i}` })) }) : 'refus', { status: st });
  }) as typeof globalThis.fetch;
  return { fetch, appels };
}

describe('verifierJetonDrive', () => {
  it('OK : échange du jeton, puis UNE lecture minimale de Drive ; l’empreinte est celle du jeton de rafraîchissement', async () => {
    const f = fauxFetch({});
    const v = await verifierJetonDrive(CONFIG, { fetch: f.fetch });
    expect(v).toEqual({ ok: true, empreinte: empreinte8(CONFIG.refreshToken), fichiersVus: 1 });
    expect(f.appels).toEqual(['POST https://oauth2.googleapis.com/token', 'GET https://www.googleapis.com/drive/v3/files?pageSize=1&fields=files(id)']);
    expect(empreinte8('abc')).toBe('ba7816bf');
    expect(empreinte8(CONFIG.refreshToken)).toMatch(/^[0-9a-f]{8}$/);
  });
  it('un Drive vide : OK avec 0 fichier vu', async () => {
    expect(await verifierJetonDrive(CONFIG, fauxFetch({ fichiers: 0 }))).toMatchObject({ ok: true, fichiersVus: 0 });
  });
  it('jeton refusé par Google (invalid_grant) : KO à l’étape « jeton », Drive n’est pas appelé', async () => {
    const f = fauxFetch({ token: 400 });
    const v = await verifierJetonDrive(CONFIG, { fetch: f.fetch });
    expect(v).toEqual({ ok: false, etape: 'jeton', motif: 'jeton refusé (HTTP 400)', empreinte: empreinte8(CONFIG.refreshToken) });
    expect(f.appels).toHaveLength(1);
  });
  it('Drive refuse la lecture (portée absente) : KO à l’étape « drive »', async () => {
    expect(await verifierJetonDrive(CONFIG, fauxFetch({ drive: 403 }))).toMatchObject({ ok: false, etape: 'drive', motif: 'Drive refuse la lecture (HTTP 403)' });
  });
  it('réseau coupé : KO avec le motif, jamais une exception', async () => {
    expect(await verifierJetonDrive(CONFIG, fauxFetch({ panne: 'token' }))).toMatchObject({ ok: false, etape: 'jeton', motif: 'réseau coupé' });
    expect(await verifierJetonDrive(CONFIG, fauxFetch({ panne: 'drive' }))).toMatchObject({ ok: false, etape: 'drive', motif: 'lecture Drive impossible : réseau coupé' });
  });
  it('configuration absente : KO à l’étape « config », sans aucun appel', async () => {
    const f = fauxFetch({});
    expect(await verifierJetonDrive(null, { fetch: f.fetch })).toMatchObject({ ok: false, etape: 'config', empreinte: null });
    expect(f.appels).toEqual([]);
  });
  it('le texte rendu ne contient jamais une valeur (jeton, secret, identifiant)', async () => {
    for (const v of [await verifierJetonDrive(CONFIG, fauxFetch({})), await verifierJetonDrive(CONFIG, fauxFetch({ token: 401 })), await verifierJetonDrive(null, fauxFetch({}))]) {
      const t = texteVerdict(v);
      for (const secret of [CONFIG.refreshToken, CONFIG.clientSecret, CONFIG.clientId, 'acces-fictif']) expect(t).not.toContain(secret);
      expect(t.startsWith(v.ok ? 'OK — ' : 'KO — ')).toBe(true);
    }
    expect(texteVerdict(await verifierJetonDrive(CONFIG, fauxFetch({})))).toContain(`empreinte sha256/8 = ${empreinte8(CONFIG.refreshToken)}`);
  });
});

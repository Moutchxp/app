import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

/**
 * POST /api/internaute/auth/reinitialiser/demander. On MOCKE toutes les dépendances (throttle, résolution de compte,
 * jeton, e-mail). PREUVE CENTRALE : compte existant vs e-mail inconnu/effacé → réponse INDISTINGUABLE (même corps, même
 * statut) ET aucun e-mail envoyé dans le second cas. On prouve aussi : throttle AVANT résolution, réponse générique
 * même si bloqué, fail-safe, et absence totale de log (secret/e-mail).
 */
const { resoudreCredentialParEmail } = vi.hoisted(() => ({ resoudreCredentialParEmail: vi.fn() }));
const { cleThrottleReset, verifierThrottleReset, noterDemandeReset } = vi.hoisted(() => ({
  cleThrottleReset: vi.fn(),
  verifierThrottleReset: vi.fn(),
  noterDemandeReset: vi.fn(),
}));
const { creerJetonReset } = vi.hoisted(() => ({ creerJetonReset: vi.fn() }));
const { lireConfigEmail, obtenirTransporteur, envoyerReinitialisation } = vi.hoisted(() => ({
  lireConfigEmail: vi.fn(),
  obtenirTransporteur: vi.fn(),
  envoyerReinitialisation: vi.fn(),
}));

vi.mock('server-only', () => ({}));
// 🔴 (06/12/2026) la recherche du compte, le jeton et le mail se font APRÈS la réponse (`after`) : les épreuves retiennent ce travail différé et
//    le jouent elles-mêmes (`demander`), ou vérifient qu'il n'a PAS eu lieu avant la réponse.
const differes = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock('next/server', async (orig) => ({ ...(await orig<object>()), after: (fn: () => unknown) => { differes.push(fn); } }));
vi.mock('../../../../../lib/internaute/authCredential', () => ({ resoudreCredentialParEmail }));
vi.mock('../../../../../lib/internaute/resetThrottle', () => ({ cleThrottleReset, verifierThrottleReset, noterDemandeReset }));
vi.mock('../../../../../lib/internaute/resetMotDePasse', () => ({ creerJetonReset }));
vi.mock('../../../../../lib/email', () => ({ lireConfigEmail, obtenirTransporteur, envoyerReinitialisation }));

import { POST } from './route';
import { MESSAGE_REINITIALISATION } from './presentation';

/** Ce que la route a remis à « après la réponse », joué maintenant. */
const apresLaReponse = async (): Promise<void> => { for (const f of differes.splice(0)) await f(); };
/** La demande complète : la réponse, puis le travail différé (comme le serveur le fait une fois la réponse partie). */
const demander = async (r: Request): Promise<Response> => { const res = await POST(r); await apresLaReponse(); return res; };

const req = (body: unknown, brut = false) =>
  new Request('http://localhost/api/internaute/auth/reinitialiser/demander', {
    method: 'POST',
    body: brut ? (body as string) : JSON.stringify(body),
  });

/** Configure le chemin nominal « compte existant + e-mail configuré ». */
function armerCompte(internauteId = 'A', secret = 'SECRET123') {
  verifierThrottleReset.mockResolvedValue({ bloque: false, retryAfter: 0 });
  resoudreCredentialParEmail.mockResolvedValue({ internauteId, hash: 'h' });
  creerJetonReset.mockResolvedValue(secret);
  lireConfigEmail.mockReturnValue({ host: 'h', port: 587, user: 'u', pass: 'p', from: 'noreply@sansvisavis.com' });
  obtenirTransporteur.mockReturnValue({ sendMail: vi.fn() });
  envoyerReinitialisation.mockResolvedValue(undefined);
}

describe('POST reinitialiser/demander — réponse générique uniforme, throttle en amont', () => {
  beforeEach(() => {
    for (const m of [resoudreCredentialParEmail, cleThrottleReset, verifierThrottleReset, noterDemandeReset, creerJetonReset, lireConfigEmail, obtenirTransporteur, envoyerReinitialisation]) m.mockReset();
    cleThrottleReset.mockReturnValue('cle-hachee');
    verifierThrottleReset.mockResolvedValue({ bloque: false, retryAfter: 0 });
    process.env.SITE_URL = 'https://www.sansvisavis.com';
    differes.length = 0;
  });
  afterEach(() => { delete process.env.SITE_URL; });

  it('compte existant → 200 générique + e-mail avec le secret DANS LE LIEN', async () => {
    armerCompte('A', 'SECRET123');
    const res = await demander(req({ email: 'jean@example.com' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ message: MESSAGE_REINITIALISATION });
    expect(creerJetonReset).toHaveBeenCalledWith('A');
    expect(envoyerReinitialisation).toHaveBeenCalledTimes(1);
    const [, from, mail] = envoyerReinitialisation.mock.calls[0];
    expect(from).toBe('noreply@sansvisavis.com');
    expect(mail).toEqual({ to: 'jean@example.com', lien: 'https://www.sansvisavis.com/espace/reinitialiser?j=SECRET123' });
  });

  it('e-mail INCONNU / effacé (résolution → null) → 200 générique, AUCUN jeton, AUCUN e-mail', async () => {
    resoudreCredentialParEmail.mockResolvedValue(null);
    const res = await demander(req({ email: 'inconnu@example.com' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ message: MESSAGE_REINITIALISATION });
    expect(creerJetonReset).not.toHaveBeenCalled();
    expect(envoyerReinitialisation).not.toHaveBeenCalled();
  });

  it('INDISTINGUABLE : compte existant et e-mail inconnu → même statut ET même corps', async () => {
    armerCompte();
    const r1 = await demander(req({ email: 'jean@example.com' }));
    const b1 = await r1.json();

    resoudreCredentialParEmail.mockResolvedValue(null);
    const r2 = await demander(req({ email: 'inconnu@example.com' }));
    const b2 = await r2.json();

    expect(r1.status).toBe(r2.status);
    expect(b1).toEqual(b2); // corps STRICTEMENT identique
  });

  // 🔴 AUDIT DE SÉCURITÉ (06/12/2026) — une demande BLOQUÉE n'est plus comptée (l'ordre que documente `resetThrottle.ts`) : comptée, elle
  //    repoussait le délai à chaque fois, et un tiers qui répétait la demande privait un client de son lien sans fin, en silence.
  it('THROTTLE bloqué → 200 générique, throttle NON révélé, résolution NON tentée, et demande NON comptée (le blocage ne se prolonge pas)', async () => {
    verifierThrottleReset.mockResolvedValue({ bloque: true, retryAfter: 42 });
    const res = await demander(req({ email: 'jean@example.com' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ message: MESSAGE_REINITIALISATION });
    expect(res.headers.get('Retry-After')).toBeNull(); // aucun signal de rate-limit
    expect(noterDemandeReset).not.toHaveBeenCalled(); // une demande bloquée ne prolonge pas le blocage
    expect(resoudreCredentialParEmail).not.toHaveBeenCalled(); // throttle AVANT la résolution
    expect(envoyerReinitialisation).not.toHaveBeenCalled();
  });

  it('ORDRE : throttle vérifié + demande notée AVANT toute résolution de compte', async () => {
    armerCompte();
    await demander(req({ email: 'jean@example.com' }));
    const ordreVerif = verifierThrottleReset.mock.invocationCallOrder[0];
    const ordreNote = noterDemandeReset.mock.invocationCallOrder[0];
    const ordreResol = resoudreCredentialParEmail.mock.invocationCallOrder[0];
    expect(ordreVerif).toBeLessThan(ordreResol);
    expect(ordreNote).toBeLessThan(ordreResol);
  });

  it('normalisation : e-mail trim + minuscules pour throttle, résolution ET destinataire', async () => {
    armerCompte();
    await demander(req({ email: '  JEAN@Example.COM ' }));
    expect(cleThrottleReset).toHaveBeenCalledWith('jean@example.com');
    expect(resoudreCredentialParEmail).toHaveBeenCalledWith('jean@example.com');
    expect(envoyerReinitialisation.mock.calls[0][2].to).toBe('jean@example.com');
  });

  it('corps invalide (non-JSON) → 200 générique, aucun traitement', async () => {
    const res = await demander(req('pas du json', true));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ message: MESSAGE_REINITIALISATION });
    expect(verifierThrottleReset).not.toHaveBeenCalled();
    expect(envoyerReinitialisation).not.toHaveBeenCalled();
  });

  it('e-mail absent / vide → 200 générique, aucun traitement', async () => {
    expect((await demander(req({}))).status).toBe(200);
    expect((await demander(req({ email: '   ' }))).status).toBe(200);
    expect(verifierThrottleReset).not.toHaveBeenCalled();
  });

  it('FAIL-SAFE : résolution de compte qui LÈVE → 200 générique, aucun e-mail (pas d’enfermement, pas de fuite)', async () => {
    resoudreCredentialParEmail.mockRejectedValue(new Error('db down'));
    const res = await demander(req({ email: 'jean@example.com' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ message: MESSAGE_REINITIALISATION });
    expect(creerJetonReset).not.toHaveBeenCalled();
    expect(envoyerReinitialisation).not.toHaveBeenCalled();
  });

  it('SITE_URL absente → 200 générique, aucun e-mail (mais jeton créé sans fuite)', async () => {
    delete process.env.SITE_URL;
    armerCompte();
    const res = await demander(req({ email: 'jean@example.com' }));
    expect(res.status).toBe(200);
    expect(envoyerReinitialisation).not.toHaveBeenCalled();
  });

  /**
   * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 2) — PLUS AUCUN DÉLAI NE DIT SI L'ADRESSE A UN COMPTE. Avant, la recherche du compte et
   * l'écriture du jeton (une transaction en base) précédaient la réponse : une adresse cliente répondait un peu plus tard qu'une inconnue.
   */
  it('🔴 la réponse part AVANT toute recherche du compte : ni recherche, ni jeton, ni mail n’ont eu lieu quand elle est rendue', async () => {
    armerCompte('A', 'SECRET123');
    const res = await POST(req({ email: 'jean@example.com' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ message: MESSAGE_REINITIALISATION });
    expect(resoudreCredentialParEmail).not.toHaveBeenCalled();
    expect(creerJetonReset).not.toHaveBeenCalled();
    expect(envoyerReinitialisation).not.toHaveBeenCalled();
    expect(differes).toHaveLength(1); // le travail est remis à « après la réponse »
  });

  it('🔴 le travail fait AVANT la réponse est le même que l’adresse ait un compte ou non (aucun écart de délai possible)', async () => {
    const avantLaReponse = async (email: string) => {
      for (const m of [cleThrottleReset, verifierThrottleReset, noterDemandeReset, resoudreCredentialParEmail, creerJetonReset, envoyerReinitialisation]) m.mockClear();
      await POST(req({ email }));
      return { throttle: verifierThrottleReset.mock.calls.length, note: noterDemandeReset.mock.calls.length, recherche: resoudreCredentialParEmail.mock.calls.length, jeton: creerJetonReset.mock.calls.length };
    };
    armerCompte();
    const client = await avantLaReponse('jean@example.com');
    resoudreCredentialParEmail.mockResolvedValue(null);
    const inconnu = await avantLaReponse('inconnu@example.com');
    expect(client).toEqual(inconnu);
    expect(client).toEqual({ throttle: 1, note: 1, recherche: 0, jeton: 0 });
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : une fois la réponse partie, le client reçoit le même mail qu’avant (même destinataire, même lien)', async () => {
    armerCompte('A', 'SECRET123');
    await POST(req({ email: 'jean@example.com' }));
    await apresLaReponse();
    expect(creerJetonReset).toHaveBeenCalledWith('A');
    expect(envoyerReinitialisation.mock.calls[0][2]).toEqual({ to: 'jean@example.com', lien: 'https://www.sansvisavis.com/espace/reinitialiser?j=SECRET123' });
  });

  it('un échec du travail différé (envoi impossible, jeton impossible) ne lève jamais', async () => {
    armerCompte();
    envoyerReinitialisation.mockRejectedValue(new Error('smtp'));
    await expect(demander(req({ email: 'jean@example.com' }))).resolves.toBeInstanceOf(Response);
    creerJetonReset.mockRejectedValue(new Error('base'));
    await expect(demander(req({ email: 'jean@example.com' }))).resolves.toBeInstanceOf(Response);
  });

  it('ne logge JAMAIS (ni e-mail, ni secret, ni jeton)', async () => {
    const spies = ['log', 'error', 'warn', 'info'].map((m) => vi.spyOn(console, m as 'log').mockImplementation(() => {}));
    armerCompte('A', 'SECRET123');
    await demander(req({ email: 'jean@example.com' }));
    for (const s of spies) expect(s).not.toHaveBeenCalled();
    for (const s of spies) s.mockRestore();
  });
});

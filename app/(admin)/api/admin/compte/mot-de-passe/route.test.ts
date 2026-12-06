import { describe, it, expect, vi, beforeEach } from 'vitest';

// Cookie store simulé (next/headers cookies() est async côté route).
const cookieStore = { get: vi.fn(), set: vi.fn(), delete: vi.fn() };
vi.mock('next/headers', () => ({ cookies: () => Promise.resolve(cookieStore) }));

// Hachage/vérification argon2 mockés (déterministes, instantanés).
const verifier = vi.fn();
const hacher = vi.fn();
vi.mock('../../../../../lib/admin/motDePasse', () => ({
  verifier: (...a: unknown[]) => verifier(...a),
  hacher: (...a: unknown[]) => hacher(...a),
}));

// Accès DB des comptes mockés.
const trouverCompteParId = vi.fn();
const changerMotDePasseSelf = vi.fn();
vi.mock('../../../../../lib/admin/comptes', () => ({
  trouverCompteParId: (...a: unknown[]) => trouverCompteParId(...a),
  changerMotDePasseSelf: (...a: unknown[]) => changerMotDePasseSelf(...a),
  permsDuCompte: () => ({ pilotage: false, cartes_annee: false, statistiques: false, internautes: false, curation: true, banc_test: false, permis: false }),
  capaciteModifPermis: () => false, // RATT-EDIT lot A3 — capacité de modif (mock)
}));

// Points 4-5 (15/10/2026) — version de session du compte en base, simulée (3).
vi.mock('../../../../../lib/admin/etatSession', async () => {
  const vrai = await vi.importActual<typeof import('../../../../../lib/admin/etatSession')>('../../../../../lib/admin/etatSession');
  return { ...vrai, lireEtatCompte: vi.fn(async () => ({ versionSession: 3 })) };
});

// 🔴 Audit de sécurité (06/12/2026) — la limite d'essais du mot de passe actuel, simulée (aucune base).
const verifierThrottle = vi.fn(async () => ({ bloque: false, retryAfter: 0 }));
const noterEchecMotDePasse = vi.fn(async () => undefined);
const oublierEchecsMotDePasse = vi.fn(async () => undefined);
vi.mock('../../../../../lib/auth/antiBruteforce', () => ({
  cleThrottleMotDePasse: (id: number) => `mdp:${id}`,
  verifierThrottle: (...a: unknown[]) => verifierThrottle(...(a as [])),
  noterEchecMotDePasse: (...a: unknown[]) => noterEchecMotDePasse(...(a as [])),
  oublierEchecsMotDePasse: (...a: unknown[]) => oublierEchecsMotDePasse(...(a as [])),
}));

// 🔴 Audit de sécurité (06/12/2026) — l'invitation en attente du compte est fermée après un changement réussi (simulé : aucune base).
const fermerInvitationsEnAttente = vi.fn(async () => undefined);
vi.mock('../../../../../lib/admin/invitationRepo', () => ({ fermerInvitationsEnAttente: (...a: unknown[]) => fermerInvitationsEnAttente(...(a as [])) }));

import { POST } from './route';
import { signerJeton, verifierJeton, permsToutes, permsAucune, type SessionAdmin } from '../../../../../lib/admin/session';
import { empreinteMotDePasse } from '../../../../../lib/admin/etatSession';

const SECRET = 'secret-de-test-suffisamment-long-pour-hs256-0123456789';

beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = SECRET;
  cookieStore.get.mockReset();
  cookieStore.set.mockReset();
  verifier.mockReset();
  hacher.mockReset();
  trouverCompteParId.mockReset();
  changerMotDePasseSelf.mockReset();
  verifierThrottle.mockReset().mockResolvedValue({ bloque: false, retryAfter: 0 });
  noterEchecMotDePasse.mockClear();
  oublierEchecsMotDePasse.mockClear();
  fermerInvitationsEnAttente.mockClear();
});

/** Pose le cookie de session (jeton réellement signé) pour `session`. */
async function connecte(session: SessionAdmin) {
  const jeton = await signerJeton(session);
  cookieStore.get.mockReturnValue({ value: jeton });
}
function requete(body: unknown): Request {
  return new Request('http://local/api/admin/compte/mot-de-passe', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
const compteLea = (over: Record<string, unknown> = {}) => ({
  id: 5, identifiant: 'lea@x.fr', role: 'collaborateur', actif: true, mot_de_passe: 'HASH:ancien', ...over,
});
const sessionLea = (doitChanger = true): SessionAdmin => ({ sub: 5, identifiant: 'lea@x.fr', role: 'collaborateur', perms: { ...permsAucune(), curation: true }, doitChanger, peutModifierPermis: false });

describe('POST /api/admin/compte/mot-de-passe', () => {
  it('changement réussi → 200, drapeau abaissé (DB), jeton réémis, aucun mot de passe en clair renvoyé', async () => {
    await connecte(sessionLea());
    trouverCompteParId.mockResolvedValue(compteLea());
    verifier.mockResolvedValue(true);
    hacher.mockResolvedValue('HASH:nouveau');
    changerMotDePasseSelf.mockResolvedValue({ id: 5, identifiant: 'lea@x.fr', role: 'collaborateur', actif: true });

    const res = await POST(requete({ ancien: 'ancien-mot-de-passe', nouveau: 'nouveau-mot-de-passe-123', confirmation: 'nouveau-mot-de-passe-123' }));

    expect(res.status).toBe(200);
    const corps = await res.json();
    expect(corps).toEqual({ ok: true });
    expect(changerMotDePasseSelf).toHaveBeenCalledWith(5, 'HASH:nouveau'); // hash, jamais le clair
    expect(hacher).toHaveBeenCalledWith('nouveau-mot-de-passe-123');
    expect(cookieStore.set).toHaveBeenCalledTimes(1); // jeton frais (doitChanger=false)
    expect(JSON.stringify(corps)).not.toContain('nouveau-mot-de-passe-123'); // aucun clair dans la réponse
  });

  it('ancien mot de passe faux → 400, aucun changement', async () => {
    await connecte(sessionLea());
    trouverCompteParId.mockResolvedValue(compteLea());
    verifier.mockResolvedValue(false);
    const res = await POST(requete({ ancien: 'faux', nouveau: 'nouveau-mot-de-passe-123', confirmation: 'nouveau-mot-de-passe-123' }));
    expect(res.status).toBe(400);
    expect(changerMotDePasseSelf).not.toHaveBeenCalled();
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it('confirmation différente → 400', async () => {
    await connecte(sessionLea());
    trouverCompteParId.mockResolvedValue(compteLea());
    verifier.mockResolvedValue(true);
    const res = await POST(requete({ ancien: 'ancien-mot-de-passe', nouveau: 'nouveau-mot-de-passe-123', confirmation: 'autre-chose-123456' }));
    expect(res.status).toBe(400);
    expect(changerMotDePasseSelf).not.toHaveBeenCalled();
  });

  it('nouveau trop court (< 12) → 400', async () => {
    await connecte(sessionLea());
    trouverCompteParId.mockResolvedValue(compteLea());
    verifier.mockResolvedValue(true);
    const res = await POST(requete({ ancien: 'ancien-mot-de-passe', nouveau: 'court', confirmation: 'court' }));
    expect(res.status).toBe(400);
    expect(changerMotDePasseSelf).not.toHaveBeenCalled();
  });

  it('nouveau identique à l’ancien → 400', async () => {
    await connecte(sessionLea());
    trouverCompteParId.mockResolvedValue(compteLea());
    verifier.mockResolvedValue(true);
    const res = await POST(requete({ ancien: 'meme-mot-de-passe-123', nouveau: 'meme-mot-de-passe-123', confirmation: 'meme-mot-de-passe-123' }));
    expect(res.status).toBe(400);
    expect(changerMotDePasseSelf).not.toHaveBeenCalled();
  });

  it('VOIE DE SECOURS (sub=null) → refus PROPRE 400 (pas de 500), aucun accès compte', async () => {
    await connecte({ sub: null, identifiant: null, role: 'administrateur', perms: permsToutes(), doitChanger: false, peutModifierPermis: true });
    const res = await POST(requete({ ancien: 'x', nouveau: 'nouveau-mot-de-passe-123', confirmation: 'nouveau-mot-de-passe-123' }));
    expect(res.status).toBe(400);
    expect(trouverCompteParId).not.toHaveBeenCalled();
    expect(changerMotDePasseSelf).not.toHaveBeenCalled();
  });

  it('compte DÉSACTIVÉ pendant la session → 403 ACCES_REVOQUE, aucun changement', async () => {
    await connecte(sessionLea());
    trouverCompteParId.mockResolvedValue(compteLea({ actif: false }));
    const res = await POST(requete({ ancien: 'ancien-mot-de-passe', nouveau: 'nouveau-mot-de-passe-123', confirmation: 'nouveau-mot-de-passe-123' }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ erreur: 'ACCES_REVOQUE' });
    expect(changerMotDePasseSelf).not.toHaveBeenCalled();
  });

  it('compte SUPPRIMÉ (0 ligne) → 403 ACCES_REVOQUE', async () => {
    await connecte(sessionLea());
    trouverCompteParId.mockResolvedValue(null);
    const res = await POST(requete({ ancien: 'ancien-mot-de-passe', nouveau: 'nouveau-mot-de-passe-123', confirmation: 'nouveau-mot-de-passe-123' }));
    expect(res.status).toBe(403);
    expect(changerMotDePasseSelf).not.toHaveBeenCalled();
  });

  it('non authentifié (aucun cookie) → 401', async () => {
    cookieStore.get.mockReturnValue(undefined);
    const res = await POST(requete({ ancien: 'x', nouveau: 'yyyyyyyyyyyy', confirmation: 'yyyyyyyyyyyy' }));
    expect(res.status).toBe(401);
  });
});

describe('changement de mot de passe et révocation (point 4, 15/10/2026)', () => {
  it('le jeton frais porte l’empreinte du NOUVEAU mot de passe : les autres sessions (ancienne empreinte) tombent, celle-ci continue', async () => {
    await connecte({ sub: 3, identifiant: 'lea', role: 'collaborateur', perms: { ...permsAucune(), curation: true }, doitChanger: true, peutModifierPermis: false });
    trouverCompteParId.mockResolvedValue({ id: 3, identifiant: 'lea', role: 'collaborateur', actif: true, mot_de_passe: 'ANCIEN_HASH' });
    verifier.mockResolvedValue(true);
    hacher.mockResolvedValue('NOUVEAU_HASH');
    changerMotDePasseSelf.mockResolvedValue({ id: 3 });
    const res = await POST(requete({ ancien: 'ancien-mot-de-passe', nouveau: 'nouveau-mot-de-passe-123', confirmation: 'nouveau-mot-de-passe-123' }));
    expect(res.status).toBe(200);
    const payload = await verifierJeton(cookieStore.set.mock.calls[0][1] as string);
    expect(payload?.emp).toBe(empreinteMotDePasse('NOUVEAU_HASH'));
    expect(payload?.emp).not.toBe(empreinteMotDePasse('ANCIEN_HASH'));
    expect(payload?.ver).toBe(3);
  });
});

// ══ 🔴 AUDIT DE SÉCURITÉ (06/12/2026) — une session ouverte ne permet plus d'essayer le mot de passe actuel sans fin ══════════════════
describe('changement de mot de passe — limite d’essais du mot de passe actuel', () => {
  const CORPS = { ancien: 'essai', nouveau: 'nouveau-mot-de-passe-123', confirmation: 'nouveau-mot-de-passe-123' };

  it('🔴 trop d’essais : 429 et Retry-After, SANS vérifier le mot de passe (aucun calcul argon2), aucun changement', async () => {
    await connecte(sessionLea());
    trouverCompteParId.mockResolvedValue(compteLea());
    verifierThrottle.mockResolvedValue({ bloque: true, retryAfter: 37 });
    const res = await POST(requete(CORPS));
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('37');
    expect(verifierThrottle).toHaveBeenCalledWith('mdp:5'); // une clé propre au compte, jamais celle de la connexion
    expect(verifier).not.toHaveBeenCalled();
    expect(changerMotDePasseSelf).not.toHaveBeenCalled();
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it('chaque mot de passe actuel faux est compté ; le bon efface le compteur', async () => {
    await connecte(sessionLea());
    trouverCompteParId.mockResolvedValue(compteLea());
    verifier.mockResolvedValue(false);
    for (let i = 0; i < 3; i++) expect((await POST(requete(CORPS))).status).toBe(400);
    expect(noterEchecMotDePasse).toHaveBeenCalledTimes(3);
    expect(noterEchecMotDePasse).toHaveBeenCalledWith('mdp:5');
    expect(oublierEchecsMotDePasse).not.toHaveBeenCalled();

    verifier.mockResolvedValue(true);
    hacher.mockResolvedValue('HASH:nouveau');
    changerMotDePasseSelf.mockResolvedValue({ id: 5, identifiant: 'lea@x.fr', role: 'collaborateur', actif: true });
    expect((await POST(requete(CORPS))).status).toBe(200);
    expect(oublierEchecsMotDePasse).toHaveBeenCalledWith('mdp:5');
  });

  it('un nouveau mot de passe démesuré est refusé (400) sans hachage', async () => {
    await connecte(sessionLea());
    trouverCompteParId.mockResolvedValue(compteLea());
    verifier.mockResolvedValue(true);
    const long = 'a'.repeat(100_000);
    const res = await POST(requete({ ancien: 'ancien', nouveau: long, confirmation: long }));
    expect(res.status).toBe(400);
    expect(hacher).not.toHaveBeenCalled();
    expect(changerMotDePasseSelf).not.toHaveBeenCalled();
  });
});

describe('🔴 audit du 06/12/2026 — l’invitation en attente cesse d’agir après un changement de mot de passe', () => {
  it('changement réussi : les invitations en attente du compte sont fermées ; échec : elles ne sont pas touchées', async () => {
    await connecte(sessionLea());
    trouverCompteParId.mockResolvedValue(compteLea());
    verifier.mockResolvedValue(false);
    await POST(requete({ ancien: 'faux', nouveau: 'nouveau-mot-de-passe-123', confirmation: 'nouveau-mot-de-passe-123' }));
    expect(fermerInvitationsEnAttente).not.toHaveBeenCalled();
    verifier.mockResolvedValue(true);
    hacher.mockResolvedValue('HASH:nouveau');
    changerMotDePasseSelf.mockResolvedValue({ id: 5, identifiant: 'lea@x.fr', role: 'collaborateur', actif: true });
    expect((await POST(requete({ ancien: 'ancien', nouveau: 'nouveau-mot-de-passe-123', confirmation: 'nouveau-mot-de-passe-123' }))).status).toBe(200);
    expect(fermerInvitationsEnAttente).toHaveBeenCalledWith(5);
  });
});

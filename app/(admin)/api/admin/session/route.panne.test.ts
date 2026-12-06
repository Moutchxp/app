import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat M19) — LA ROUTE DE CONNEXION AVEC LA VRAIE LIMITE D'ESSAIS ET UNE BASE EN PANNE.
 * Avant : compteurs en panne → la limite laissait passer, et les mots de passe s'essayaient sans fin. La limite est ici la VRAIE
 * (`antiBruteforce.ts`) ; seule la base (pool des compteurs) est simulée, pour la faire tomber.
 */
const { verifier, trouverCompte, queryAnalytics } = vi.hoisted(() => ({ verifier: vi.fn(), trouverCompte: vi.fn(), queryAnalytics: vi.fn() }));
const cookieStore = { set: vi.fn(), delete: vi.fn(), get: vi.fn() };

vi.mock('server-only', () => ({}));
vi.mock('../../../../lib/analytics/pool', () => ({ queryAnalytics }));
vi.mock('next/headers', () => ({ cookies: vi.fn(async () => cookieStore) }));
vi.mock('../../../../lib/admin/motDePasse', () => ({ verifier }));
vi.mock('../../../../lib/admin/comptes', () => ({
  trouverCompte,
  marquerConnexion: vi.fn(async () => undefined),
  permsDuCompte: () => ({}),
  capaciteModifPermis: () => false,
}));
vi.mock('../../../../lib/auth/journalConnexion', () => ({ journaliserConnexion: vi.fn(async () => undefined), purgerJournalConnexions: vi.fn(async () => undefined) }));
vi.mock('../../../../lib/admin/etatSession', () => ({
  empreinteMotDePasse: () => 'empreinte',
  lireEtatCompte: vi.fn(async () => ({ versionSession: null })),
  revoquerSessions: vi.fn(async () => false),
}));

import { POST } from './route';
import { oublierPannes } from '../../../../lib/auth/pannesEssais';

const req = (identifiant: string, password: string) => new Request('http://localhost/api/admin/session', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifiant, password }),
});
const COMPTE = { id: 5, identifiant: 'arno', role: 'administrateur', actif: true, mot_de_passe: 'HASH' };

/** La base des compteurs, pilotée : `lire` et `ecrire` disent ce qui marche. */
function base({ lire, ecrire }: { lire: boolean; ecrire: boolean }) {
  queryAnalytics.mockReset().mockImplementation(async (sql: string) => {
    if (/^\s*INSERT INTO login_echec/.test(sql)) { if (!ecrire) throw new Error('écriture impossible'); return { rows: [] }; }
    if (/FROM login_echec/.test(sql) && /SELECT/.test(sql)) { if (!lire) throw new Error('lecture impossible'); return { rows: [{ n: 0, dernier: null }] }; }
    if (!lire && !ecrire) throw new Error('base à terre');
    return { rows: [] };
  });
}

beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = 'secret-de-test-suffisamment-long-pour-hs256-0123456789';
  oublierPannes();
  verifier.mockReset();
  trouverCompte.mockReset().mockImplementation(async (id: string) => (id.toLowerCase() === 'arno' ? COMPTE : null));
  cookieStore.set.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('🔴 connexion — compteurs de la limite d’essais EN PANNE', () => {
  it('ACCÈS BLOQUÉ : compteurs illisibles → 429, le mot de passe n’est même pas vérifié (plus aucun essai gratuit)', async () => {
    base({ lire: false, ecrire: false });
    for (let i = 0; i < 20; i++) {
      const r = await POST(req('arno', `essai-${i}`));
      expect(r.status).toBe(429);
      expect(r.headers.get('Retry-After')).toBe('30');
      expect(await r.json()).toEqual({ erreur: 'Trop de tentatives. Réessayez plus tard.' }); // la réponse ordinaire de la limite
    }
    expect(verifier).not.toHaveBeenCalled();
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it('ACCÈS BLOQUÉ : même le BON mot de passe attend pendant la panne (aucune devinette possible), puis passe quand la base revient', async () => {
    base({ lire: false, ecrire: false });
    verifier.mockResolvedValue(true);
    expect((await POST(req('arno', 'le-bon'))).status).toBe(429);
    expect(cookieStore.set).not.toHaveBeenCalled();
    base({ lire: true, ecrire: true });
    expect((await POST(req('arno', 'le-bon'))).status).toBe(200);
    expect(cookieStore.set).toHaveBeenCalledTimes(1);
  });

  it('ACCÈS BLOQUÉ : la base se lit mais n’enregistre plus les échecs → un seul essai, puis le compte attend (au lieu d’essais sans fin)', async () => {
    base({ lire: true, ecrire: false });
    verifier.mockResolvedValue(false);
    expect((await POST(req('arno', 'faux-1'))).status).toBe(401);
    for (let i = 2; i <= 10; i++) expect((await POST(req('arno', `faux-${i}`))).status).toBe(429);
    expect(verifier).toHaveBeenCalledTimes(1);
  });

  it('… et un AUTRE compte n’est pas fermé par l’échec non enregistré du premier', async () => {
    base({ lire: true, ecrire: false });
    verifier.mockResolvedValue(false);
    expect((await POST(req('lea', 'faux'))).status).toBe(401);
    verifier.mockResolvedValue(true);
    expect((await POST(req('arno', 'le-bon'))).status).toBe(200);
  });
});

describe('connexion — base qui répond : rien ne change pour qui se connecte', () => {
  it('bon mot de passe → 200 et cookie posé ; mauvais → 401 générique, comme avant', async () => {
    base({ lire: true, ecrire: true });
    verifier.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const refus = await POST(req('arno', 'faux'));
    expect(refus.status).toBe(401);
    expect(await refus.json()).toEqual({ erreur: 'Identifiants invalides' });
    const ok = await POST(req('arno', 'le-bon'));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true });
    expect(cookieStore.set).toHaveBeenCalledTimes(1);
  });
});

/**
 * 🔴 TABLE DES COMPTEURS ABSENTE (base où sa migration n'a jamais été appliquée) : ce n'est pas une panne. La limite n'y a jamais fonctionné ;
 * la fermer enfermerait tout le monde dehors pour toujours. La connexion marche comme avant, et le journal du serveur dit qu'une migration manque.
 */
describe('connexion — table des compteurs ABSENTE : personne n’est enfermé dehors', () => {
  const tableAbsente = () => queryAnalytics.mockReset().mockImplementation(async (sql: string) => {
    if (/login_echec/.test(sql)) throw Object.assign(new Error('relation "login_echec" does not exist'), { code: '42P01' });
    return { rows: [] };
  });

  it('le bon mot de passe ouvre la session, le mauvais est refusé (401), et un second essai n’est pas retenu par la mémoire des pannes', async () => {
    tableAbsente();
    verifier.mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect((await POST(req('arno', 'faux-1'))).status).toBe(401);
    expect((await POST(req('arno', 'faux-2'))).status).toBe(401);
    expect((await POST(req('arno', 'le-bon'))).status).toBe(200);
    expect(verifier).toHaveBeenCalledTimes(3);
    expect(cookieStore.set).toHaveBeenCalledTimes(1);
  });
});

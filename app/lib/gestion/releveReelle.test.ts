import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DepsReleveGestion, IssueReleve } from './releve';
import type { ClientDossier } from './clientSurveille';
import type { SessionImap } from './sessionImap';

/**
 * ══ 🔴🔴 (Arno, 07/12/2026) `relever` ET LA CONNEXION GARDÉE — le câblage, sans base ni réseau ═══════════════════════════════════════════
 * La passe elle-même (`executerReleveGestion`), la suite de relève et le dépôt sont remplacés : on regarde seulement ce que `relever` fait
 * de la session qu'on lui passe — et qu'il ne fait rien de neuf quand on ne lui en passe pas (bouton « Relever maintenant », CLI).
 */
const F = vi.hoisted(() => ({
  issue: { resultat: 'ok', raison: '', runId: 1, rapport: null } as IssueReleve,
  deps: null as DepsReleveGestion | null,
  suites: 0,
  compte: null as { host: string; port: number; user: string; pass: string; tls: boolean } | null,
}));

vi.mock('./releve', () => ({
  executerReleveGestion: async (deps: DepsReleveGestion) => { F.deps = deps; return F.issue; },
}));
vi.mock('./captureRepo', () => ({
  depsReellesCapture: () => ({}), finaliserRun: async () => undefined, insererRun: async () => 1, journaliserReconnexion: async () => undefined,
  verrouGestion: () => ({ acquerir: async () => true, liberer: async () => undefined }),
  noterArretBoucle: async () => undefined,
}));
vi.mock('./suiteReleveReel', () => ({
  enchainerApresReleve: async () => { F.suites += 1; return { resultat: 'ignore', ms: 0, comptes: {}, detail: '' }; },
  consignerSuite: async () => undefined,
}));
vi.mock('../email', () => ({ lireCompteImap: () => F.compte }));

import { relever } from './releveReelle';

function fausseSession(): SessionImap & { abandons: number; demandes: number; facade: ClientDossier } {
  const facade = { ouvrir: async () => undefined } as unknown as ClientDossier;
  const s = {
    abandons: 0, demandes: 0, facade,
    client: async () => { s.demandes += 1; return facade; },
    abandonner: async () => { s.abandons += 1; },
    fermer: async () => undefined,
    compteurs: () => ({ connexions: 1, dossiersSurLaConnexion: 0 }),
  };
  return s;
}
const issue = (resultat: IssueReleve['resultat']): IssueReleve => ({ resultat, raison: resultat === 'erreur' ? 'Command failed' : '', runId: resultat === 'ok' ? 1 : null, rapport: null });

beforeEach(() => { F.issue = issue('ok'); F.deps = null; F.suites = 0; F.compte = null; });

describe('avec la session de la relève continue', () => {
  it('le client de la passe EST la façade de la session (aucune connexion neuve n’est fabriquée)', async () => {
    const session = fausseSession();
    await relever(true, undefined, { automatique: true, session });
    expect(await F.deps!.creerClient()).toBe(session.facade);
    expect(session.demandes).toBe(1);
  });

  it('🔴 une passe EN ERREUR ne garde pas sa connexion : `abandonner` est appelé, une fois', async () => {
    const session = fausseSession();
    F.issue = issue('erreur');
    expect((await relever(true, undefined, { automatique: true, session })).resultat).toBe('erreur');
    expect(session.abandons).toBe(1);
    expect(F.suites).toBe(0); // et la suite de relève ne tourne pas après une passe ratée, comme avant
  });

  it('une passe réussie, occupée (verrou) ou sans compte la GARDE : aucun abandon', async () => {
    const session = fausseSession();
    for (const r of ['ok', 'occupe', 'inactif'] as const) { F.issue = issue(r); await relever(true, undefined, { automatique: true, session }); }
    expect(session.abandons).toBe(0);
    expect(F.suites).toBe(1); // la suite de relève : après la passe réussie seulement
  });
});

describe('sans session (bouton « Relever maintenant », CLI) : rien ne change', () => {
  it('aucun compte IMAP configuré : pas de client, comme avant', async () => {
    await relever(true);
    expect(await F.deps!.creerClient()).toBeNull();
  });

  it('un compte : une connexion NEUVE à chaque demande (jamais la même deux fois), et une passe en erreur ne touche à aucune session', async () => {
    F.compte = { host: '127.0.0.1', port: 9, user: 'essai@exemple.test', pass: 'x', tls: false };
    F.issue = issue('erreur');
    await expect(relever(true)).resolves.toMatchObject({ resultat: 'erreur' });
    const a = await F.deps!.creerClient();
    const b = await F.deps!.creerClient();
    expect(a).not.toBeNull();
    expect(a).not.toBe(b);
  });
});

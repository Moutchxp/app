import { beforeEach, describe, expect, it, vi } from 'vitest';
import { refusApresAcceptation, SQL_LIMITE_REFUS } from './acceptationTache';

/**
 * 🔴🔴 Arno (05/12/2026) — REFUSER APRÈS AVOIR ACCEPTÉ : « le lien « Refuser » du mail reste valable jusqu'à l'heure du rendez-vous (usage multiple
 * jusque-là, toujours lié au seul invité concerné, jeton non devinable, inchangé sinon). « Mes tâches » propose aussi « Refuser » pour une invitation
 * déjà acceptée. Effet : statut « Refusé » et événement retiré de son agenda Google. » Base simulée.
 */
const MAINTENANT = new Date('2026-12-10T09:00:00Z');
const D = { statut: 'acceptee', destinataireId: 5 };
describe('la règle (pure)', () => {
  it('sa demande acceptée, tâche à faire, AVANT l’heure du rendez-vous : oui', () => {
    expect(refusApresAcceptation(D, 'a_faire', 5, MAINTENANT, '2026-12-10T10:00:00Z')).toBe(true);
  });
  it('à l’heure du rendez-vous ou après, un autre invité, une demande en attente / refusée / retirée, une tâche terminée : non', () => {
    expect(refusApresAcceptation(D, 'a_faire', 5, MAINTENANT, '2026-12-10T09:00:00Z')).toBe(false);
    expect(refusApresAcceptation(D, 'a_faire', 6, MAINTENANT, '2026-12-10T10:00:00Z')).toBe(false);
    for (const statut of ['en_attente', 'refusee', 'remplacee']) expect(refusApresAcceptation({ ...D, statut }, 'a_faire', 5, MAINTENANT, '2026-12-10T10:00:00Z')).toBe(false);
    expect(refusApresAcceptation({ ...D, inviteRetire: true }, 'a_faire', 5, MAINTENANT, '2026-12-10T10:00:00Z')).toBe(false);
    expect(refusApresAcceptation(D, 'annulee', 5, MAINTENANT, '2026-12-10T10:00:00Z')).toBe(false);
    expect(refusApresAcceptation(D, 'a_faire', 5, MAINTENANT, null)).toBe(false);
  });
  it('la limite : l’heure du rendez-vous à Paris ; sans heure, la fin du jour', () => {
    expect(SQL_LIMITE_REFUS).toBe("((t.jour + coalesce(t.heure, time '23:59:59')) AT TIME ZONE 'Europe/Paris')");
  });
});

let ligne: Record<string, unknown>;
let ecritures: { sql: string; params: unknown[] }[] = [];
const queryMock = vi.fn(async (sql: string, params: unknown[] = []) => {
  const s = sql.replace(/\s+/g, ' ');
  if (s.includes('FOR UPDATE OF d')) return { rows: [ligne] };
  if (/^\s*(UPDATE|INSERT)/.test(s)) ecritures.push({ sql: s, params });
  return { rows: [], rowCount: 1 };
});
vi.mock('../db/client', () => ({
  query: (...a: unknown[]) => queryMock(...(a as [string, unknown[]])),
  withTransaction: async (f: (q: unknown) => unknown) => f((...a: unknown[]) => queryMock(...(a as [string, unknown[]]))),
}));
vi.mock('./schema', async (orig) => ({ ...(await orig() as object), invitesTacheDisponible: async () => true }));
const { repondreDemande } = await import('./acceptationRepo');
const JEAN = { id: 5, libelle: 'Jean-Baptiste PONS' };
beforeEach(() => {
  ecritures = [];
  ligne = { id: 95, tache_id: 56, statut: 'acceptee', destinataire_id: 5, destinataire_libelle: 'Jean-Baptiste PONS', expire_le: new Date('2026-12-01T00:00:00Z'),
    utilise_le: new Date('2026-12-05T22:00:00Z'), tache_etat: 'a_faire', invite_retire: false, limite_refus: new Date('2026-12-21T09:00:00Z') };
});
const statutEcrit = () => ecritures.find((e) => e.sql.includes('UPDATE gestion_tache_demande SET statut'))?.params[1];

describe('repondreDemande', () => {
  it('par le LIEN du mail (déjà utilisé, et même expiré) : le refus après acceptation est enregistré avant l’heure du rendez-vous ; tracé « acceptée → refusée »', async () => {
    const r = await repondreDemande({ jeton: 'x'.repeat(43), decision: 'refuser', motif: 'Indisponible finalement', utilisateur: null, nom: null, identiteParJeton: true, maintenant: MAINTENANT });
    expect(r).toMatchObject({ ok: true, statut: 'refusee', tacheId: 56, demandeId: 95 });
    expect(statutEcrit()).toBe('refusee');
    const trace = ecritures.find((e) => e.sql.includes('gestion_tache_action'));
    expect(JSON.stringify(trace?.params)).toContain('acceptee');
  });
  it('par « Mes tâches » (connecté, sans jeton) : de même', async () => {
    const r = await repondreDemande({ tacheId: 56, decision: 'refuser', motif: 'Empêchement', utilisateur: JEAN, nom: JEAN.libelle, maintenant: MAINTENANT });
    expect(r).toMatchObject({ ok: true, statut: 'refusee' });
  });
  it('APRÈS l’heure du rendez-vous : refusé, rien n’est écrit', async () => {
    const r = await repondreDemande({ tacheId: 56, decision: 'refuser', motif: 'Trop tard', utilisateur: JEAN, nom: JEAN.libelle, maintenant: new Date('2026-12-21T09:00:00Z') });
    expect(r).toMatchObject({ ok: false, cause: 'deja_utilise' });
    expect(statutEcrit()).toBeUndefined();
  });
  it('le lien ne sert qu’une fois pour le reste : une seconde ACCEPTATION est refusée ; un autre que l’invité ne peut rien', async () => {
    expect(await repondreDemande({ tacheId: 56, decision: 'accepter', utilisateur: JEAN, nom: JEAN.libelle, maintenant: MAINTENANT })).toMatchObject({ ok: false, cause: 'deja_utilise' });
    expect(await repondreDemande({ tacheId: 56, decision: 'refuser', motif: 'x', utilisateur: { id: 6, libelle: 'Autre' }, nom: 'Autre', maintenant: MAINTENANT })).toMatchObject({ ok: false });
    expect(statutEcrit()).toBeUndefined();
  });
  it('le motif reste obligatoire', async () => {
    expect(await repondreDemande({ tacheId: 56, decision: 'refuser', motif: '  ', utilisateur: JEAN, nom: JEAN.libelle, maintenant: MAINTENANT })).toMatchObject({ ok: false, statut: 400 });
  });
});

describe('l’effet sur l’agenda : la synchronisation (appelée après chaque réponse, lien ou « Mes tâches ») retire l’événement', () => {
  it('acceptée → présent dans SON agenda ; refusée ensuite → absent (la synchronisation le supprime)', async () => {
    const { placeVoulue } = await import('./agendaTache');
    const base = { etat: 'a_faire', confieeA: 5, confieeActif: true, confieeEmail: 'jb.pons@sansvisavis.com', creePar: 2 } as const;
    expect(placeVoulue({ ...base, acceptation: 'acceptee' } as never, ['sansvisavis.com'])).toMatchObject({ sorte: 'present', agenda: 'jb.pons@sansvisavis.com' });
    expect(placeVoulue({ ...base, acceptation: 'refusee' } as never, ['sansvisavis.com'])).toEqual({ sorte: 'absent', raison: 'refusee' });
    const { readFileSync } = await import('node:fs');
    for (const f of ['app/api/tache/reponse/route.ts', 'app/(admin)/api/admin/taches/reponse/route.ts']) expect(readFileSync(f, 'utf8')).toContain('await synchroniserApresGeste(r.tacheId)');
  });
});

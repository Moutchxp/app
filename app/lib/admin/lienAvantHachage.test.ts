import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — LES DEUX ROUTES PUBLIQUES QUI POSENT UN MOT DE PASSE (activation d'un compte par son lien
 * d'invitation, « mot de passe oublié ») NE CALCULENT PLUS RIEN POUR UN INCONNU. Avant, le mot de passe envoyé était haché (argon2 : 64 Mo
 * et des dizaines de millisecondes de processeur) AVANT de regarder si le lien existait : n'importe qui pouvait occuper le serveur en
 * envoyant des liens inventés. Désormais le lien est lu d'abord ; le hachage n'a lieu que pour un lien qui agit, et la longueur du mot de
 * passe est bornée.
 */
const hacher = vi.fn(async (c: string) => `HASH:${c.length}`);
let lienValide = false;
const query = vi.fn(async (sql: string) => {
  const s = sql.replace(/\s+/g, ' ').trim();
  if (s.includes('information_schema.tables')) return { rows: [{ n: 2 }] };
  if (s.includes('FROM admin_invitation i JOIN admin_utilisateur u') || s.includes('FROM admin_reinitialisation r JOIN admin_utilisateur u')) {
    return { rows: lienValide ? [{ id: 1, utilisateur_id: 9, expire_le: new Date('2099-01-01T00:00:00Z'), utilise_le: null, remplacee_le: null, actif: true, prenom: 'Léa', identifiant: 'lea@criterimmo.fr' }] : [] };
  }
  return { rows: [] };
});
vi.mock('server-only', () => ({}));
vi.mock('../db/client', () => ({ query: (s: string, p?: unknown[]) => query(s), withTransaction: (f: (q: unknown) => unknown) => f((s: string) => query(s)) }));
vi.mock('./motDePasse', () => ({ hacher: (c: string) => hacher(c) }));
vi.mock('./comptes', () => ({ trouverCompte: async () => null, changerMotDePasseSelf: async (id: number) => ({ id }) }));
vi.mock('./etatSession', () => ({ revoquerSessions: async () => true }));
vi.mock('../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));

const { activerParLien } = await import('./invitationRepo');
const { reinitialiserParLien } = await import('./reinitialisationRepo');
const { LONGUEUR_MAX_MOT_DE_PASSE } = await import('./politiqueMdp');

const MAINTENANT = new Date('2026-12-06T12:00:00Z');
const BON = 'un-mot-de-passe-solide';

beforeEach(() => { hacher.mockClear(); query.mockClear(); lienValide = false; vi.spyOn(console, 'info').mockImplementation(() => undefined); });

describe.each([
  ['activation par lien d’invitation', (j: string, m: string) => activerParLien(j, m, m, MAINTENANT)],
  ['« mot de passe oublié »', (j: string, m: string) => reinitialiserParLien(j, m, m, MAINTENANT)],
])('%s', (_nom, poser) => {
  it('🔴 un lien inventé est refusé SANS aucun calcul de mot de passe', async () => {
    for (let i = 0; i < 25; i++) expect(await poser(`lien-invente-${i}`, BON)).toMatchObject({ ok: false, statut: 409 });
    expect(hacher).not.toHaveBeenCalled();
  });

  it('🔴 un mot de passe démesuré est refusé sans calcul, même avec un vrai lien', async () => {
    lienValide = true;
    expect(await poser('vrai-lien', 'a'.repeat(LONGUEUR_MAX_MOT_DE_PASSE + 1))).toMatchObject({ ok: false, statut: 400 });
    expect(await poser('vrai-lien', 'a'.repeat(5_000_000))).toMatchObject({ ok: false, statut: 400 });
    expect(hacher).not.toHaveBeenCalled();
  });

  it('un vrai lien : le mot de passe est haché une fois, et posé', async () => {
    lienValide = true;
    expect(await poser('vrai-lien', BON)).toMatchObject({ ok: true });
    expect(hacher).toHaveBeenCalledTimes(1);
  });

  it('une phrase de passe longue mais raisonnable reste acceptée', async () => {
    lienValide = true;
    expect(await poser('vrai-lien', 'correct cheval batterie agrafe '.repeat(8).trim())).toMatchObject({ ok: true });
  });
});

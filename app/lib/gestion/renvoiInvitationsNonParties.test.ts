import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (04/12/2026) — « L'INVITATION À UN COLLABORATEUR PART RÉELLEMENT DANS TOUS LES CAS ». Après une MODIFICATION du rendez-vous (pré-visite,
 * état des lieux de sortie), un collaborateur GARDÉ dont l'invitation n'est jamais partie la reçoit ; les demandes que le geste vient de poser
 * (et déjà envoyées) ne sont pas doublées ; sans droit d'envoi ni réglage : rien.
 */
const etat = { droit: true, envoiMail: true, lignes: [] as { invite_id: string }[] };
const appels: { sql: string; params: unknown[] }[] = [];
vi.mock('../db/client', () => ({
  query: vi.fn(async (sql: string, params: unknown[] = []) => { appels.push({ sql: sql.replace(/\s+/g, ' '), params }); return { rows: etat.lignes }; }),
}));
vi.mock('./gardeEnvoi', () => ({ peutEnvoyerAuNomDeGestion: vi.fn(async () => etat.droit) }));
vi.mock('./schema', () => ({ invitesTacheDisponible: vi.fn(async () => true) }));
const envoyerSiBesoin = vi.fn(async (_d: unknown, sortie?: { objet?: string }) => { if (sortie) sortie.objet = 'Invitation'; return 'envoye' as const; });
vi.mock('./acceptationRepo', () => ({
  envoyerSiBesoin: (d: unknown, s?: { objet?: string }) => envoyerSiBesoin(d, s),
  lireReglageTaches: vi.fn(async () => ({ envoiMail: etat.envoiMail })),
}));
const renvoyerInvitation = vi.fn(async (tacheId: number, inviteId: number) => ({
  ok: true as const, id: tacheId, message: '', demandes: [{ demandeId: 900 + inviteId, statut: 'en_attente' as const, jeton: `j${inviteId}`, inviteId, destinataireLibelle: 'Jean-Baptiste PONS' }],
}));
vi.mock('./invitesRepo', () => ({ renvoyerInvitation: (t: number, i: number) => renvoyerInvitation(t, i) }));

const { renvoyerInvitationsNonParties, envoyerInvitationsCollegues } = await import('./acceptationAutorisee');
const AUTEUR = { id: 11, libelle: 'Alexandra DA SILVA' };

beforeEach(() => { Object.assign(etat, { droit: true, envoiMail: true, lignes: [] }); appels.length = 0; renvoyerInvitation.mockClear(); envoyerSiBesoin.mockClear(); });

describe('renvoi des invitations jamais parties, après une modification du rendez-vous', () => {
  it('le collaborateur gardé « en attente » dont le mail n’est jamais parti reçoit une invitation (nouveau lien), envoyée par le canal habituel', async () => {
    etat.lignes = [{ invite_id: '62' }];
    const r = await renvoyerInvitationsNonParties(46, AUTEUR, [{ demandeId: 70, statut: 'en_attente', jeton: 'x', inviteId: 63, destinataireLibelle: 'X' }]);
    expect(r).toEqual([{ destinataire: 'Jean-Baptiste PONS', etat: 'envoye', objet: 'Invitation' }]);
    expect(renvoyerInvitation).toHaveBeenCalledWith(46, 62);
    // la requête : invités ACTIFS, demande EN ATTENTE, mail jamais parti, hors des demandes que le geste vient de poser
    const sql = appels[0];
    for (const f of ["i.retire_le IS NULL", "d.statut = 'en_attente'", "d.mail_etat IN ('aucun', 'echec')", 'NOT (d.id = ANY($2::bigint[]))']) expect(sql.sql).toContain(f);
    expect(sql.params).toEqual([46, [70]]);
  });
  it('rien à renvoyer : aucun mail, aucune nouvelle demande', async () => {
    expect(await renvoyerInvitationsNonParties(46, AUTEUR, [])).toEqual([]);
    expect(renvoyerInvitation).not.toHaveBeenCalled();
  });
  it('🔴 (accord d’Arno, 04/12/2026) SANS le droit d’envoi au nom de gestion@, l’invitation interne part quand même ; réglage des mails coupé : rien', async () => {
    etat.lignes = [{ invite_id: '62' }];
    etat.droit = false;
    expect(await renvoyerInvitationsNonParties(46, AUTEUR, [])).toEqual([{ destinataire: 'Jean-Baptiste PONS', etat: 'envoye', objet: 'Invitation' }]);
    renvoyerInvitation.mockClear(); envoyerSiBesoin.mockClear();
    etat.envoiMail = false;
    expect(await renvoyerInvitationsNonParties(46, AUTEUR, [])).toEqual([]);
    expect(renvoyerInvitation).not.toHaveBeenCalled();
    expect(envoyerSiBesoin).not.toHaveBeenCalled();
  });
});

describe('🔴 les invitations entre collègues d’un rendez-vous de préavis partent toujours', () => {
  it('une invitation par collègue en attente, chacune son lien ; l’acceptation d’office (créateur participant) n’envoie rien ; le droit d’envoi n’est pas consulté', async () => {
    etat.droit = false;
    const r = await envoyerInvitationsCollegues([
      { demandeId: 1, statut: 'acceptee', jeton: null, inviteId: 10, destinataireLibelle: 'Alexandra _TEST' },
      { demandeId: 2, statut: 'en_attente', jeton: 'j2', inviteId: 11, destinataireLibelle: 'Jean-Baptiste _TEST' },
      { demandeId: 3, statut: 'en_attente', jeton: 'j3', inviteId: 12, destinataireLibelle: 'Cédric _TEST' },
    ]);
    expect(r.map((x) => [x.destinataire, x.etat])).toEqual([['Jean-Baptiste _TEST', 'envoye'], ['Cédric _TEST', 'envoye']]);
    expect(envoyerSiBesoin).toHaveBeenCalledTimes(2);
    const { peutEnvoyerAuNomDeGestion } = await import('./gardeEnvoi');
    expect(peutEnvoyerAuNomDeGestion).not.toHaveBeenCalled();
  });
});

import { describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (05/12/2026) — DÉPLACEMENT (date ou heure) d'un rendez-vous : « ceux qui avaient ACCEPTÉ (et le créateur « Confirmé ») gardent leur statut.
 * Leur événement est DÉPLACÉ directement dans leur agenda, et ils reçoivent un mail d'information (nouvelle date, avec le lien « Refuser »). Les invités
 * « En attente » restent en attente ; leur mail d'invitation porte la nouvelle date. Les « Refusé » ne reçoivent rien. » Base simulée.
 */
vi.mock('server-only', () => ({}));
vi.mock('./config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));
const ecrites: string[] = [];
const q = vi.fn(async (sql: string, params: unknown[] = []) => {
  const s = sql.replace(/\s+/g, ' ');
  ecrites.push(s);
  const vide = { motif: null, repondu_le: null, demande_le: null, mail_etat: 'envoye', dernier_renvoi_le: null };
  if (s.includes('FROM gestion_tache_invite i JOIN gestion_tache t')) return { rows: [
    { id: 11, tache_id: 56, collaborateur_id: 2, libelle: 'Arnaud Jorel', rang: 0, principal: true, statut: 'acceptee', automatique: true, ...vide },   // le CRÉATEUR (Confirmé)
    { id: 12, tache_id: 56, collaborateur_id: 5, libelle: 'Jean-Baptiste PONS', rang: 1, principal: false, statut: 'acceptee', automatique: false, ...vide },
    { id: 13, tache_id: 56, collaborateur_id: 6, libelle: 'Cédric JULLIEN', rang: 2, principal: false, statut: 'en_attente', automatique: false, ...vide },
    { id: 14, tache_id: 56, collaborateur_id: 7, libelle: 'Essai Invité', rang: 3, principal: false, statut: 'refusee', automatique: false, ...vide },
  ] };
  if (s.startsWith('UPDATE gestion_tache_demande SET jeton_empreinte')) return { rows: [{ id: 900 + Number(params[0]) }] };
  if (s.includes('FROM gestion_tache_reglage')) return { rows: [{ e: true, d: 7, le: new Date(), par: 'x' }] };
  if (s.includes('SELECT identifiant AS e FROM admin_utilisateur')) return { rows: [{ e: 'x@sansvisavis.com' }] };
  if (s.includes('INSERT INTO gestion_tache_demande')) return { rows: [{ id: 950 }] };
  return { rows: [], rowCount: 1 };
});
const { alignerInvites } = await import('./invitesRepo');
const voulus = [{ id: 2, libelle: 'Arnaud Jorel' }, { id: 5, libelle: 'Jean-Baptiste PONS' }, { id: 6, libelle: 'Cédric JULLIEN' }, { id: 7, libelle: 'Essai Invité' }];
const ANCIENNE = { jour: '2026-12-21', heure: '10:00', dureeMinutes: 60 };

describe('🔴🔴 le déplacement garde les acceptations', () => {
  it('déplacé par un AUTRE que le créateur : le créateur et l’invité accepté gardent leur statut (mail d’information, lien « Refuser ») ; l’invité en attente est relancé ; le refusé, rien', async () => {
    ecrites.length = 0;
    const d = await alignerInvites(q as never, { tacheId: 56, voulus, auteur: { id: 5, libelle: 'jb' }, nom: 'Jean-Baptiste PONS', relancer: true, creation: false, ancienneDate: ANCIENNE });
    const parInvite = Object.fromEntries(d.map((x) => [x.destinataireLibelle, { statut: x.statut, maintien: x.maintien === true, jeton: x.jeton !== null, ancienne: x.ancienneDate }]));
    // Jean-Baptiste déplace lui-même (son acceptation… n'est pas d'office : il reçoit l'information, comme tout invité accepté)
    expect(parInvite['Arnaud Jorel']).toEqual({ statut: 'acceptee', maintien: true, jeton: true, ancienne: ANCIENNE });
    expect(parInvite['Jean-Baptiste PONS']).toBeUndefined(); // celui qui déplace (accepté d'office pour lui-même) : rien à lui écrire
    expect(parInvite['Cédric JULLIEN']).toMatchObject({ statut: 'en_attente', maintien: false, jeton: true, ancienne: ANCIENNE }); // nouvelle date à accepter
    expect(parInvite['Essai Invité']).toBeUndefined(); // refusé : rien
    // aucune demande acceptée n'est REMPLACÉE (le statut est gardé) ; seule celle de Cédric l'est (relance)
    expect(ecrites.filter((s) => s.includes("SET statut = 'remplacee'")).length).toBe(1);
    expect(ecrites.some((s) => s.startsWith('UPDATE gestion_tache_demande SET jeton_empreinte') && s.includes("statut = 'acceptee'"))).toBe(true);
  });
  it('déplacé par le CRÉATEUR : lui, rien (il l’a fait) ; Jean-Baptiste (accepté) : information ; Cédric : relance ; le refusé : rien', async () => {
    const d = await alignerInvites(q as never, { tacheId: 56, voulus, auteur: { id: 2, libelle: 'a' }, nom: 'Arnaud Jorel', relancer: true, creation: false, ancienneDate: ANCIENNE });
    expect(d.map((x) => [x.destinataireLibelle, x.statut, x.maintien === true])).toEqual([['Jean-Baptiste PONS', 'acceptee', true], ['Cédric JULLIEN', 'en_attente', false]]);
  });
  it('le mail d’information : « participation maintenue », SEUL le bouton « Refuser », la nouvelle date et l’ancienne barrée', async () => {
    const { mailTache } = await import('./mailTache');
    const c = { sorte: 'invitation' as const, destinataire: 'Jean-Baptiste PONS', expediteur: 'Arnaud Jorel', demandeLe: '2026-12-05T10:00:00Z', jour: '2026-12-22', heure: '11:00',
      dureeMinutes: 60, titre: 'Pré-visite', notes: null, adresse: null, contacts: [], invites: [], pieces: [],
      liens: { accepter: 'https://x/a', refuser: 'https://x/r', expireLe: '2026-12-12T00:00:00Z' }, deplacement: ANCIENNE, maintien: true };
    const m = mailTache(c);
    expect(m.texte).toContain('TÂCHE DÉPLACÉE — PARTICIPATION MAINTENUE');
    expect(m.texte).toContain('Votre participation est maintenue : l’événement est déplacé dans votre agenda.');
    expect(m.texte).toContain('Refuser : https://x/r');
    expect(m.texte).not.toContain('Accepter : https://x/a');
    expect(m.html).not.toContain('https://x/a');
    expect(m.html).toContain('https://x/r');
    expect(m.texte).toContain('ANCIENNE DATE (annulée)');
    // sans maintien : l'invitation « Tâche déplacée » d'avant, avec les deux liens
    const sans = mailTache({ ...c, maintien: undefined });
    expect(sans.texte).toContain('Accepter : https://x/a');
  });
});

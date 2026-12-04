import { describe, expect, it } from 'vitest';
import { ligneSimulation, planRattrapage, type InviteRattrapage, type RdvRattrapage } from './rattrapageRdvPreavis';

/** 🔴🔴 Arno (04/12/2026) — LE RATTRAPAGE DES RENDEZ-VOUS DE PRÉAVIS À VENIR : a / b / c / d, et jamais e. PUR. */
const I = (o: Partial<InviteRattrapage>): InviteRattrapage => ({
  inviteId: 1, collaborateurId: 5, libelle: 'Jean-Baptiste _TEST', retire: false, demande: null, evenement: null, agendaAJour: false, ...o,
});
const R = (invites: InviteRattrapage[], o: Partial<RdvRattrapage> = {}): RdvRattrapage => ({
  tacheId: 46, sorte: 'previsite', dossier: 'Pré-visite — _TEST — 2 rue Anatole France', jour: '2026-12-11', heure: '15:00', createurId: 11, invites, ...o,
});
const codes = (r: RdvRattrapage) => planRattrapage(r).map((a) => `${a.collegue}:${a.code}`);

describe('a — l’invitation jamais partie', () => {
  it('« en attente », mail aucun / desactive / echec, ou aucune demande : son invitation part', () => {
    for (const mailEtat of ['aucun', 'desactive', 'echec'] as const) {
      expect(codes(R([I({ demande: { id: 9, statut: 'en_attente', mailEtat, automatique: false } })]))).toEqual(['Jean-Baptiste _TEST:a']);
    }
    expect(planRattrapage(R([I({})]))[0]).toMatchObject({ code: 'a', cause: 'aucune invitation posée' });
  });
  it('invitation partie (envoyée, ou factice en essai) : on attend sa réponse, rien', () => {
    for (const mailEtat of ['envoye', 'factice'] as const) {
      expect(codes(R([I({ demande: { id: 9, statut: 'en_attente', mailEtat, automatique: false } })]))).toEqual([]);
    }
  });
});

describe('b — le collègue confirmé et son agenda', () => {
  const confirme = { id: 9, statut: 'acceptee' as const, mailEtat: 'envoye' as const, automatique: false };
  it('sans rendez-vous, ou avec un rendez-vous ancien / incomplet : créé ou réécrit ; à jour : rien', () => {
    expect(planRattrapage(R([I({ demande: confirme })]))[0]).toMatchObject({ code: 'b', cause: 'confirmé, sans rendez-vous dans son agenda' });
    expect(planRattrapage(R([I({ demande: confirme, evenement: 'ev1' })]))[0]).toMatchObject({ code: 'b', cause: 'confirmé, rendez-vous ancien ou incomplet dans son agenda' });
    expect(codes(R([I({ demande: confirme, evenement: 'ev1', agendaAJour: true })]))).toEqual([]);
  });
});

describe('c — le créateur participant', () => {
  it('pas encore confirmé (en attente, ou sans demande) : confirmé d’office ; déjà confirmé : comme tout confirmé (b) ; il a refusé : rien', () => {
    const createur = { collaborateurId: 11, libelle: 'Alexandra _TEST' };
    expect(codes(R([I({ ...createur, demande: { id: 9, statut: 'en_attente', mailEtat: 'envoye', automatique: false } })]))).toEqual(['Alexandra _TEST:c']);
    expect(codes(R([I({ ...createur })]))).toEqual(['Alexandra _TEST:c']);
    expect(codes(R([I({ ...createur, demande: { id: 9, statut: 'acceptee', mailEtat: 'aucun', automatique: true } })]))).toEqual(['Alexandra _TEST:b']);
    expect(codes(R([I({ ...createur, demande: { id: 9, statut: 'refusee', mailEtat: 'envoye', automatique: false } })]))).toEqual([]);
  });
});

describe('d — le collègue retiré', () => {
  it('retiré mais encore affiché, ou encore dans son agenda : nettoyé ; retiré proprement : rien', () => {
    expect(planRattrapage(R([I({ retire: true, libelle: 'Alexandra _TEST', demande: { id: 9, statut: 'en_attente', mailEtat: 'aucun', automatique: false } })]))[0])
      .toMatchObject({ code: 'd', cause: 'retiré du rendez-vous mais encore affiché « en attente »', demandeId: 9 });
    expect(codes(R([I({ retire: true, evenement: 'ev1' })]))).toEqual(['Jean-Baptiste _TEST:d']);
    expect(codes(R([I({ retire: true })]))).toEqual([]);
  });
});

describe('e — jamais', () => {
  it('un collègue qui a répondu n’est jamais réinvité', () => {
    expect(codes(R([I({ demande: { id: 9, statut: 'refusee', mailEtat: 'envoye', automatique: false } })]))).toEqual([]);
    expect(planRattrapage(R([I({ demande: { id: 9, statut: 'acceptee', mailEtat: 'envoye', automatique: false }, evenement: 'e', agendaAJour: true })]))).toEqual([]);
  });
  it('le cas SIDERIS : Alexandra retirée encore « en attente » (d), Jean-Baptiste jamais invité (a)', () => {
    const r = R([
      I({ inviteId: 1, collaborateurId: 11, libelle: 'Alexandra _TEST', retire: true, demande: { id: 7, statut: 'en_attente', mailEtat: 'aucun', automatique: false } }),
      I({ inviteId: 2, collaborateurId: 5, libelle: 'Jean-Baptiste _TEST', demande: { id: 8, statut: 'en_attente', mailEtat: 'aucun', automatique: false } }),
    ], { createurId: 11 });
    expect(codes(r)).toEqual(['Alexandra _TEST:d', 'Jean-Baptiste _TEST:a']);
    expect(ligneSimulation(r, planRattrapage(r)[1]))
      .toBe('11/12/2026 15h00 | Pré-visite — _TEST — 2 rue Anatole France | tâche 46 | Jean-Baptiste _TEST | a — envoyer son invitation | invitation jamais partie (mail : aucun)');
  });
});

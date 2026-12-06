import { describe, expect, it } from 'vitest';
import {
  BULLE_RDV_ANNULE, BULLE_RDV_PASSE, DELAI_RELANCE_MS, enveloppeRelance, explicationGrisee, heureCourte, jourHeureCourts, LIBELLE_RELANCER, mentionDerniereRelance,
  phraseRelanceFaite, precisionRelance, PREFIXE_OBJET_RAPPEL, questionRelance, refusMailRelance, refusRelance, relancePossibleLe, texteBulle, type FaitsRelance,
} from './relanceInvitation';
import { invitesDeLigne, type LigneRdv } from '../location/triRdvPreavis';
import { phraseTrace } from './taches';

/**
 * 🔴🔴 Arno (06/12/2026) — « RELANCER L'INVITATION » : les règles pures (l'enveloppe et sa bulle, le refus du serveur, les textes), les invités
 * d'une ligne qui portent une enveloppe, et la phrase de l'historique du rendez-vous.
 */
const RDV = '2026-12-11T13:00:00.000Z'; // vendredi 11/12/2026, 14h00 à Paris
const à = (iso: string): Date => new Date(iso);

describe('règle 1 — la bulle : « Relancer l’invitation », et la dernière relance s’il y en a eu une', () => {
  it('jamais relancé : « Relancer l’invitation », enveloppe active', () => {
    const e = enveloppeRelance({ debutLe: RDV, dernierLe: null }, à('2026-12-06T20:00:00Z'));
    expect(e).toEqual({ etat: 'possible', active: true, bulle: 'Relancer l’invitation', derniere: null, possibleLe: null });
    expect(texteBulle(e)).toBe(LIBELLE_RELANCER);
  });
  it('relancé il y a plus de 10 minutes : active, « Relancé le 06/12 à 21h05 » dans la bulle (heure de Paris)', () => {
    const e = enveloppeRelance({ debutLe: RDV, dernierLe: '2026-12-06T20:05:00Z' }, à('2026-12-06T20:15:00Z'));
    expect(e).toMatchObject({ etat: 'possible', active: true, derniere: 'Relancé le 06/12 à 21h05' });
    expect(texteBulle(e)).toBe('Relancer l’invitation\nRelancé le 06/12 à 21h05');
  });
  it('les heures sont celles de Paris, été comme hiver', () => {
    expect(jourHeureCourts('2026-07-14T07:03:00Z')).toBe('14/07 à 09h03'); // heure d'été : UTC+2
    expect(jourHeureCourts('2026-12-31T23:30:00Z')).toBe('01/01 à 00h30'); // heure d'hiver : UTC+1, le jour de Paris
    expect(heureCourte('2026-12-06T20:15:00Z')).toBe('21h15');
    expect(mentionDerniereRelance(null)).toBeNull();
  });
});

describe('règle 7 — l’enveloppe grisée : 10 minutes entre deux relances ; rendez-vous passé ; rendez-vous annulé', () => {
  it('moins de 10 minutes : grisée, « Relance possible à 21h15 »', () => {
    const e = enveloppeRelance({ debutLe: RDV, dernierLe: '2026-12-06T20:05:00Z' }, à('2026-12-06T20:14:59Z'));
    expect(e).toEqual({ etat: 'attente', active: false, bulle: 'Relance possible à 21h15', derniere: 'Relancé le 06/12 à 21h05', possibleLe: '2026-12-06T20:15:00.000Z' });
    expect(texteBulle(e)).toBe('Relance possible à 21h15\nRelancé le 06/12 à 21h05');
    expect(explicationGrisee(e, 'Arnaud JOREL')).toBe('Une relance vient d’être envoyée à Arnaud JOREL (relancé le 06/12 à 21h05) : au plus une relance toutes les 10 minutes.');
  });
  it('à la 10e minute exactement : de nouveau active', () => {
    expect(enveloppeRelance({ debutLe: RDV, dernierLe: '2026-12-06T20:05:00Z' }, à('2026-12-06T20:15:00Z')).active).toBe(true);
    expect(relancePossibleLe('2026-12-06T20:05:00Z', à('2026-12-06T20:15:00Z'))).toBeNull();
    expect(relancePossibleLe('2026-12-06T20:05:00Z', à('2026-12-06T20:06:00Z'))).toBe(new Date(Date.parse('2026-12-06T20:05:00Z') + DELAI_RELANCE_MS).toISOString());
    expect(DELAI_RELANCE_MS).toBe(600_000);
  });
  it('rendez-vous passé (son heure de début est atteinte) : grisée, « Rendez-vous passé » — même si le délai de 10 minutes court encore', () => {
    for (const maintenant of [RDV, '2026-12-11T13:00:01Z', '2026-12-12T08:00:00Z']) {
      const e = enveloppeRelance({ debutLe: RDV, dernierLe: '2026-12-11T12:55:00Z' }, à(maintenant));
      expect(e).toMatchObject({ etat: 'passe', active: false, bulle: BULLE_RDV_PASSE, possibleLe: null });
      expect(explicationGrisee(e, 'X')).toBe('L’heure de ce rendez-vous est passée : l’invitation ne peut plus être renvoyée.');
    }
    expect(enveloppeRelance({ debutLe: RDV, dernierLe: null }, à('2026-12-11T12:59:59Z')).etat).toBe('possible');
  });
  it('rendez-vous annulé : grisée, « Rendez-vous annulé » (il l’emporte sur tout le reste)', () => {
    const e = enveloppeRelance({ debutLe: RDV, annule: true, dernierLe: null }, à('2026-12-06T20:00:00Z'));
    expect(e).toMatchObject({ etat: 'annule', active: false, bulle: BULLE_RDV_ANNULE });
    expect(enveloppeRelance({ debutLe: RDV, annule: true, dernierLe: null }, à('2026-12-12T20:00:00Z')).etat).toBe('annule');
    expect(explicationGrisee(e, 'X')).toBe('Ce rendez-vous est annulé : l’invitation ne peut plus être renvoyée.');
  });
});

describe('règle 2 — la petite fenêtre et son message', () => {
  it('« Renvoyer l’invitation à Prénom NOM ? »', () => expect(questionRelance('Arnaud JOREL')).toBe('Renvoyer l’invitation à Arnaud JOREL ?'));
  it('sous la question : ce qui part ; pour un « Refusé », son statut qui repasse « En attente » ; la dernière relance', () => {
    expect(precisionRelance({ refuse: false, derniere: null })).toBe('Le mail d’invitation lui est renvoyé (« Rappel : … », avec « Accepter » et « Refuser »).');
    expect(precisionRelance({ refuse: true, derniere: 'Relancé le 06/12 à 21h05' }))
      .toBe('Le mail d’invitation lui est renvoyé (« Rappel : … », avec « Accepter » et « Refuser ») et son statut repasse à « En attente ». Relancé le 06/12 à 21h05.');
  });
  it('après l’envoi', () => {
    expect(phraseRelanceFaite('Arnaud JOREL', false)).toBe('L’invitation a été renvoyée à Arnaud JOREL.');
    expect(phraseRelanceFaite('Arnaud JOREL', true)).toBe('L’invitation a été renvoyée à Arnaud JOREL. Son statut repasse à « En attente ».');
  });
  it('l’objet du mail : préfixé « Rappel : »', () => expect(PREFIXE_OBJET_RAPPEL).toBe('Rappel : '));
});

describe('le refus du serveur, lu avant toute écriture', () => {
  const faits = (o: Partial<FaitsRelance> = {}): FaitsRelance => ({ statut: 'en_attente', inviteRetire: false, tacheEtat: 'a_faire', debutLe: RDV, libelle: 'Arnaud Jorel',
    email: 'a.jorel@exemple.test', adresseGestion: 'gestion@exemple.test', dernierLe: null, ...o });
  const maintenant = à('2026-12-06T20:10:00Z');
  it('« En attente » et « Refusé » : permis', () => {
    expect(refusRelance(faits(), maintenant)).toBeNull();
    expect(refusRelance(faits({ statut: 'refusee' }), maintenant)).toBeNull();
    expect(refusRelance(faits({ debutLe: null }), maintenant)).toBeNull();
  });
  it.each([
    ['demande inconnue', null, { cause: 'inconnue', statut: 404 }],
    ['demande remplacée (rendez-vous modifié)', faits({ statut: 'remplacee' }), { cause: 'remplacee', statut: 409 }],
    ['invité retiré', faits({ inviteRetire: true }), { cause: 'remplacee', statut: 409 }],
    ['rendez-vous annulé', faits({ tacheEtat: 'annulee' }), { cause: 'annule', statut: 409, motif: 'Rendez-vous annulé : l’invitation ne peut plus être renvoyée.' }],
    ['rendez-vous effectué', faits({ tacheEtat: 'faite' }), { cause: 'effectue', statut: 409, motif: 'Rendez-vous effectué : l’invitation ne peut plus être renvoyée.' }],
    ['rendez-vous passé', faits({ debutLe: '2026-12-06T20:10:00Z' }), { cause: 'passe', statut: 409, motif: 'Rendez-vous passé : l’invitation ne peut plus être renvoyée.' }],
    ['« Accepté » / « Confirmé »', faits({ statut: 'acceptee' }), { cause: 'acceptee', statut: 409, motif: 'Arnaud JOREL a déjà accepté : il n’y a pas d’invitation à relancer.' }],
    ['sans adresse', faits({ email: '  ' }), { cause: 'sans_adresse', statut: 409 }],
    ['la boîte du service', faits({ email: 'Gestion@Exemple.test' }), { cause: 'boite_gestion', statut: 409 }],
    ['moins de 10 minutes', faits({ dernierLe: '2026-12-06T20:05:00Z' }),
      { cause: 'delai', statut: 429, possibleLe: '2026-12-06T20:15:00.000Z', motif: 'Une relance vient d’être envoyée à Arnaud JOREL : relance possible à 21h15 (au plus une toutes les 10 minutes).' }],
  ])('%s → refus', (_nom, f, attendu) => expect(refusRelance(f, maintenant)).toMatchObject(attendu));
  it('l’ordre : annulé avant passé ; passé avant « déjà accepté » ; le délai en dernier', () => {
    expect(refusRelance(faits({ tacheEtat: 'annulee', debutLe: '2026-12-01T10:00:00Z', statut: 'acceptee' }), maintenant)?.cause).toBe('annule');
    expect(refusRelance(faits({ debutLe: '2026-12-01T10:00:00Z', statut: 'acceptee', dernierLe: '2026-12-06T20:09:00Z' }), maintenant)?.cause).toBe('passe');
    expect(refusRelance(faits({ statut: 'acceptee', dernierLe: '2026-12-06T20:09:00Z' }), maintenant)?.cause).toBe('acceptee');
  });
  it('le mail qui ne part pas : « rien n’a changé », avec la raison', () => {
    expect(refusMailRelance('Arnaud Jorel', 'Gmail n’a pas répondu.')).toEqual({ cause: 'mail', statut: 502, motif: 'Le mail de relance à Arnaud JOREL n’est pas parti (Gmail n’a pas répondu) : rien n’a changé.' });
    expect(refusMailRelance('Arnaud Jorel', null).motif).toBe('Le mail de relance à Arnaud JOREL n’est pas parti : rien n’a changé.');
  });
});

describe('règle 1 — quels invités d’une ligne portent une enveloppe', () => {
  const R = (demandeId: number) => ({ demandeId, dernierLe: null });
  const ligne: LigneRdv = {
    previsite: { statut: 'programmee', rdv: { jour: '2026-12-11', heure: '14:00' }, collegues: [
      { libelle: 'Arnaud Jorel', statut: 'refusee', relance: R(96) }, { libelle: 'Jean-Baptiste Pons', statut: 'en_attente', relance: R(97) },
      { libelle: 'Cédric Jullien', statut: 'acceptee', relance: R(98) }, { libelle: 'Service Gestion', statut: 'acceptee', createur: true, relance: R(99) },
      { libelle: 'Claire Test', statut: 'en_attente' }] },
    edls: { jour: '2026-12-20', heure: '10:00', confieA: 'Arnaud Jorel', statut: 'en_attente', relance: R(100) },
  };
  it('« En attente » et « Refusé » : l’enveloppe (si le serveur a rendu de quoi relancer) ; « Accepté » et « Confirmé » : JAMAIS, quoi que la ligne porte', () => {
    expect(invitesDeLigne(ligne, 'previsite')).toEqual([
      { qui: 'Arnaud JOREL', etat: 'refuse', relance: R(96) }, { qui: 'Jean-Baptiste PONS', etat: 'attente', relance: R(97) },
      { qui: 'Cédric JULLIEN', etat: 'accepte' }, { qui: 'Service GESTION', etat: 'confirme' },
      { qui: 'Claire TEST', etat: 'attente' }, // le compte connecté ne peut pas relancer (rien n'a été rendu) : pas d'enveloppe
    ]);
    expect(invitesDeLigne(ligne, 'edl')).toEqual([{ qui: 'Arnaud JOREL', etat: 'attente', relance: R(100) }]);
  });
  it('sans rien de rendu : la forme d’avant, à l’identique (aucune clé de plus)', () => {
    const sans: LigneRdv = { previsite: { statut: 'programmee', rdv: { jour: '2026-12-11', heure: '14:00' }, collegues: [{ libelle: 'Arnaud Jorel', statut: 'refusee' }] },
      edls: { jour: '2026-12-20', heure: '10:00', confieA: 'Arnaud Jorel', statut: 'acceptee', createur: true } };
    expect(invitesDeLigne(sans, 'previsite')).toStrictEqual([{ qui: 'Arnaud JOREL', etat: 'refuse' }]);
    expect(invitesDeLigne(sans, 'edl')).toStrictEqual([{ qui: 'Arnaud JOREL', etat: 'confirme' }]);
  });
});

describe('règle 8 — l’historique du rendez-vous dit chaque relance : l’invité, l’auteur, la date', () => {
  const trace = (apres: Record<string, unknown>, avant: Record<string, unknown> | null = null) =>
    phraseTrace({ action: 'modification', avant, apres, survenuLe: '2026-12-06T20:05:00Z', auteurLibelle: 'Jean-Baptiste PONS' });
  it('« En attente » relancé', () => {
    expect(trace({ invitationRelancee: 'Arnaud Jorel' }, { invite: 'Arnaud Jorel', acceptation: 'en_attente' })).toBe('Invitation relancée à Arnaud Jorel par Jean-Baptiste PONS le 06/12/2026 à 21:05');
  });
  it('« Refusé » relancé : son statut repasse « En attente »', () => {
    expect(trace({ invitationRelancee: 'Arnaud Jorel', acceptation: 'en_attente' }, { invite: 'Arnaud Jorel', acceptation: 'refusee' }))
      .toBe('Invitation relancée à Arnaud Jorel par Jean-Baptiste PONS le 06/12/2026 à 21:05 — son statut repasse de « Refusé » à « En attente »');
  });
  it('le mail n’est pas parti : dit comme tel, avec la raison', () => {
    expect(trace({ invitationRelancee: 'Arnaud Jorel', etat: 'echec', erreur: 'Gmail n’a pas répondu.' })).toBe('Relance de l’invitation à Arnaud Jorel non envoyée par Jean-Baptiste PONS le 06/12/2026 à 21:05 (Gmail n’a pas répondu.)');
    expect(trace({ invitationRelancee: 'Arnaud Jorel', etat: 'echec' })).toBe('Relance de l’invitation à Arnaud Jorel non envoyée par Jean-Baptiste PONS le 06/12/2026 à 21:05');
  });
  it('les phrases d’avant ne changent pas (l’existant n’est pas retiré)', () => {
    expect(trace({ invitationRenvoyee: 'Emma Essai' })).toBe('Invitation renvoyée à Emma Essai par Jean-Baptiste PONS le 06/12/2026 à 21:05');
    expect(trace({ acceptation: 'refusee', motif: 'Trop loin' })).toBe('Refusée par Jean-Baptiste PONS le 06/12/2026 à 21:05 (motif : Trop loin)');
    expect(trace({ acceptation: 'acceptee' })).toBe('Acceptée par Jean-Baptiste PONS le 06/12/2026 à 21:05');
    expect(trace({ demandeAcceptation: 'Arnaud Jorel' })).toBe('Demande d’acceptation adressée à Arnaud Jorel par Jean-Baptiste PONS le 06/12/2026 à 21:05');
  });
});

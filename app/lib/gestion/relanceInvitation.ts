/**
 * ══ 🔴🔴 « RELANCER L'INVITATION » D'UN COLLÈGUE INVITÉ À UN RENDEZ-VOUS (Arno, 06/12/2026) — LES RÈGLES. MODULE PUR ════════════════════════════════
 *
 * Sur les lignes « confié à <collègue> » d'un rendez-vous (pré-visite, état des lieux de sortie), une petite enveloppe à droite du cartouche
 * « En attente » ou « Refusé » renvoie au collègue LA MÊME invitation, pour qu'il y réponde. Les règles d'Arno, toutes décidées :
 *   1. l'enveloppe seulement pour un collègue « En attente » ou « Refusé » (jamais « Locataires : … », « Confirmé », « Accepté ») ; la bulle dit
 *      « Relancer l'invitation » et la dernière relance (« Relancé le 06/12 à 21h05 ») ;
 *   2. une petite fenêtre « Renvoyer l'invitation à Prénom NOM ? » (Annuler / Renvoyer), puis « Invitation renvoyée » ;
 *   3. la MÊME invitation (même rendez-vous, même invité, même demande) ; le mail du gabarit commun, objet préfixé « Rappel : », la date et l'heure
 *      ACTUELLES du rendez-vous ; un NOUVEAU lien personnel, celui du mail d'origine reste valable ; tous deux expirent à l'heure du rendez-vous ;
 *   4. accepter ou refuser par le lien de la relance = exactement les effets de l'invitation d'origine (le même code : `repondreDemande`) ;
 *   5. relancer un « Refusé » : son statut repasse « En attente » au moment de l'envoi (journalisé) ;
 *   6. seul qui peut modifier ce rendez-vous peut relancer — le serveur l'exige ; pour les autres, l'enveloppe n'existe pas ;
 *   7. au plus une relance par invité toutes les 10 minutes ; rendez-vous passé ou annulé : enveloppe grisée, aucun envoi ;
 *   8. chaque relance est tracée (invité, auteur, date) dans l'historique du rendez-vous.
 *
 * Ce module décide : le refus d'une relance (les mêmes mots au serveur et dans la bulle), l'état de l'enveloppe, ses textes. Le dépôt
 * (`relanceInvitationRepo.ts`) lit, écrit et envoie. Aucune base, aucun réseau, aucune horloge propre : chargeable dans le navigateur.
 */
import { partiesParis } from '../temps/paris';
import { prenomNom } from '../location/triRdvPreavis';

/** 7. Le délai minimal entre deux relances du même invité (Arno : 10 minutes). */
export const DELAI_RELANCE_MS = 10 * 60_000;

/** 3. Le début de l'objet du mail de relance (le reste est l'objet de l'invitation d'origine). */
export const PREFIXE_OBJET_RAPPEL = 'Rappel : ';

export const LIBELLE_RELANCER = 'Relancer l’invitation';
export const BULLE_RDV_PASSE = 'Rendez-vous passé';
export const BULLE_RDV_ANNULE = 'Rendez-vous annulé';
export const TITRE_RELANCE_FAITE = 'Invitation renvoyée';
export const TITRE_RELANCE_REFUSEE = 'Invitation non renvoyée';
/** 🔴🔴 (Arno, 17/12/2026) dix minutes sans atteindre le serveur (la reprise de l'écran, même clé) : l'invitation n'est pas renvoyée, on le dit, « Réessayer maintenant » garde la clé. */
export const TITRE_RELANCE_NON_ABOUTIE = 'Invitation non renvoyée — serveur sans réponse';
/** 🔴🔴 (Arno, 17/12/2026) « Arrêter » pendant l'attente du serveur : rien ne repart d'ici. */
export const TITRE_RELANCE_ARRETEE = 'Relance arrêtée';
export const MOTIF_RELANCE_SANS_554 = 'Relancer une invitation : la mise à jour de la base (migration 554) reste à appliquer.';

/**
 * Ce que la ligne « confié à … » sait de la relance de son invité. 🔴 Le serveur ne le rend QUE si le compte connecté peut relancer (droit de
 * modifier le rendez-vous) et que l'invité est « En attente » ou « Refusé » : sans lui, l'écran ne montre aucune enveloppe.
 */
export interface RelanceAffichee {
  /** La demande à relancer (celle de l'invité, pour ce rendez-vous). */
  demandeId: number;
  /** La dernière relance partie vers cet invité (instant ISO), ou `null`. */
  dernierLe: string | null;
}

const deux = (n: number): string => String(n).padStart(2, '0');
/** « 21h15 », à l'heure de Paris. PUR. */
export function heureCourte(iso: string | Date): string {
  const p = partiesParis(new Date(iso));
  return `${deux(p.heure)}h${deux(p.minute)}`;
}
/** « 06/12 à 21h05 », à l'heure de Paris. PUR. */
export function jourHeureCourts(iso: string | Date): string {
  const p = partiesParis(new Date(iso));
  return `${deux(p.jour)}/${deux(p.mois)} à ${deux(p.heure)}h${deux(p.minute)}`;
}
/** « Relancé le 06/12 à 21h05 » — la dernière relance, dans la bulle ; `null` s'il n'y en a pas eu. PUR. */
export const mentionDerniereRelance = (dernierLe: string | null): string | null => (dernierLe === null ? null : `Relancé le ${jourHeureCourts(dernierLe)}`);

/** L'instant à partir duquel une nouvelle relance est possible (ISO), ou `null` : tout de suite. PUR. */
export function relancePossibleLe(dernierLe: string | null, maintenant: Date): string | null {
  if (dernierLe === null) return null;
  const t = new Date(dernierLe).getTime() + DELAI_RELANCE_MS;
  return Number.isFinite(t) && t > maintenant.getTime() ? new Date(t).toISOString() : null;
}
/** « Relance possible à 21h15 ». PUR. */
export const bullePossibleA = (possibleLe: string): string => `Relance possible à ${heureCourte(possibleLe)}`;

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   L'ENVELOPPE À L'ÉCRAN
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

export type EtatEnveloppe = 'possible' | 'attente' | 'passe' | 'annule';
export interface EnveloppeRelance {
  etat: EtatEnveloppe;
  /** Un clic ouvre la fenêtre « Renvoyer l'invitation à … ? » ; sinon l'enveloppe est grisée et un clic dit seulement pourquoi. */
  active: boolean;
  /** Le mot de la bulle : « Relancer l'invitation », « Relance possible à 21h15 », « Rendez-vous passé », « Rendez-vous annulé ». */
  bulle: string;
  /** « Relancé le 06/12 à 21h05 », s'il y a eu une relance. */
  derniere: string | null;
  /** État « attente » : l'instant où l'enveloppe redevient active (ISO). */
  possibleLe: string | null;
}

/**
 * L'état de l'enveloppe d'un invité « En attente » ou « Refusé », MAINTENANT (règles 1 et 7). `debutLe` : l'heure de début du rendez-vous —
 * la même borne que les liens de réponse (à cette heure, plus rien ne peut être répondu). L'ordre : annulé, passé, délai de 10 minutes. PUR.
 */
export function enveloppeRelance(o: { debutLe: string | Date | null; annule?: boolean; dernierLe: string | null }, maintenant: Date): EnveloppeRelance {
  const derniere = mentionDerniereRelance(o.dernierLe);
  if (o.annule === true) return { etat: 'annule', active: false, bulle: BULLE_RDV_ANNULE, derniere, possibleLe: null };
  if (o.debutLe !== null && new Date(o.debutLe).getTime() <= maintenant.getTime()) return { etat: 'passe', active: false, bulle: BULLE_RDV_PASSE, derniere, possibleLe: null };
  const possibleLe = relancePossibleLe(o.dernierLe, maintenant);
  if (possibleLe !== null) return { etat: 'attente', active: false, bulle: bullePossibleA(possibleLe), derniere, possibleLe };
  return { etat: 'possible', active: true, bulle: LIBELLE_RELANCER, derniere, possibleLe: null };
}
/** Le texte de la bulle au survol : le mot, puis la dernière relance dessous. PUR. */
export const texteBulle = (e: Pick<EnveloppeRelance, 'bulle' | 'derniere'>): string => (e.derniere === null ? e.bulle : `${e.bulle}\n${e.derniere}`);

/** 2. La question de la petite fenêtre. PUR. */
export const questionRelance = (qui: string): string => `Renvoyer l’invitation à ${qui} ?`;
/** Ce que la fenêtre précise sous la question : ce qui part, et le statut d'un « Refusé » qui repasse « En attente » (règle 5). PUR. */
export function precisionRelance(o: { refuse: boolean; derniere: string | null }): string {
  const quoi = o.refuse
    ? 'Le mail d’invitation lui est renvoyé (« Rappel : … », avec « Accepter » et « Refuser ») et son statut repasse à « En attente ».'
    : 'Le mail d’invitation lui est renvoyé (« Rappel : … », avec « Accepter » et « Refuser »).';
  return o.derniere === null ? quoi : `${quoi} ${o.derniere}.`;
}
/** La phrase après l'envoi. PUR. */
export const phraseRelanceFaite = (qui: string, refuse: boolean): string =>
  (refuse ? `L’invitation a été renvoyée à ${qui}. Son statut repasse à « En attente ».` : `L’invitation a été renvoyée à ${qui}.`);
/** Ce qu'un clic sur une enveloppe GRISÉE explique (au téléphone, il n'y a pas de survol). PUR. */
export function explicationGrisee(e: EnveloppeRelance, qui: string): string {
  if (e.etat === 'annule') return 'Ce rendez-vous est annulé : l’invitation ne peut plus être renvoyée.';
  if (e.etat === 'passe') return 'L’heure de ce rendez-vous est passée : l’invitation ne peut plus être renvoyée.';
  return `Une relance vient d’être envoyée à ${qui}${e.derniere === null ? '' : ` (${e.derniere.charAt(0).toLowerCase()}${e.derniere.slice(1)})`} : au plus une relance toutes les 10 minutes.`;
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   LE REFUS D'UNE RELANCE, CÔTÉ SERVEUR (lu AVANT toute écriture)
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

export type CauseRefusRelance =
  | 'sans_schema' | 'mails_coupes' | 'inconnue' | 'autre_rdv' | 'remplacee' | 'annule' | 'effectue' | 'passe' | 'acceptee' | 'sans_adresse' | 'boite_gestion' | 'delai' | 'mail';
export interface RefusRelance { cause: CauseRefusRelance; statut: number; motif: string; possibleLe?: string }

/** Ce que le serveur sait de la demande à relancer, lu sous verrou. */
export interface FaitsRelance {
  /** Le statut de la demande : en_attente, acceptee, refusee, remplacee. */
  statut: string;
  /** L'invité de cette demande a été retiré ou remplacé par un autre destinataire. */
  inviteRetire: boolean;
  /** L'état de la tâche (le rendez-vous) : a_faire, faite, annulee. */
  tacheEtat: string;
  /** L'heure de début du rendez-vous (ISO ; sans heure : la fin du jour) — la borne des liens de réponse (`SQL_LIMITE_REFUS`). */
  debutLe: string | null;
  libelle: string;
  email: string | null;
  /** La boîte du service (elle ne reçoit jamais d'invitation). */
  adresseGestion: string;
  /** La dernière relance de cet invité qui n'est pas un échec d'envoi (ISO), ou `null`. */
  dernierLe: string | null;
}

export const MOTIF_RELANCE_MAILS_COUPES = 'L’envoi des invitations par mail est désactivé dans les réglages des tâches : rien n’a été envoyé.';
export const MOTIF_RELANCE_INCONNUE = 'Cette invitation est introuvable : rechargez la page.';
export const MOTIF_RELANCE_AUTRE_RDV = 'Cette invitation n’est pas celle de ce rendez-vous : rechargez la page.';
export const MOTIF_RELANCE_REMPLACEE = 'Cette invitation a été remplacée ou retirée (rendez-vous modifié) : rechargez la page.';
export const MOTIF_RELANCE_ANNULE = 'Rendez-vous annulé : l’invitation ne peut plus être renvoyée.';
export const MOTIF_RELANCE_EFFECTUE = 'Rendez-vous effectué : l’invitation ne peut plus être renvoyée.';
export const MOTIF_RELANCE_PASSE = 'Rendez-vous passé : l’invitation ne peut plus être renvoyée.';

/**
 * LA RELANCE EST-ELLE PERMISE, MAINTENANT ? `null` : oui ; sinon le refus (règles 1 et 7), dans cet ordre : invitation introuvable, remplacée ou
 * retirée ; rendez-vous annulé, effectué, passé ; invité qui a déjà accepté ; pas d'adresse où écrire ; moins de 10 minutes depuis la dernière. PUR.
 */
export function refusRelance(f: FaitsRelance | null, maintenant: Date): RefusRelance | null {
  if (f === null) return { cause: 'inconnue', statut: 404, motif: MOTIF_RELANCE_INCONNUE };
  if (f.inviteRetire || f.statut === 'remplacee') return { cause: 'remplacee', statut: 409, motif: MOTIF_RELANCE_REMPLACEE };
  if (f.tacheEtat === 'annulee') return { cause: 'annule', statut: 409, motif: MOTIF_RELANCE_ANNULE };
  if (f.tacheEtat !== 'a_faire') return { cause: 'effectue', statut: 409, motif: MOTIF_RELANCE_EFFECTUE };
  if (f.debutLe !== null && new Date(f.debutLe).getTime() <= maintenant.getTime()) return { cause: 'passe', statut: 409, motif: MOTIF_RELANCE_PASSE };
  const qui = prenomNom(f.libelle);
  if (f.statut === 'acceptee') return { cause: 'acceptee', statut: 409, motif: `${qui} a déjà accepté : il n’y a pas d’invitation à relancer.` };
  if (f.statut !== 'en_attente' && f.statut !== 'refusee') return { cause: 'inconnue', statut: 409, motif: MOTIF_RELANCE_INCONNUE };
  const email = (f.email ?? '').trim().toLowerCase();
  if (email === '') return { cause: 'sans_adresse', statut: 409, motif: `${qui} n’a pas d’adresse e-mail : rien n’a été envoyé.` };
  if (email === f.adresseGestion.trim().toLowerCase()) return { cause: 'boite_gestion', statut: 409, motif: 'La boîte du service ne reçoit pas d’invitation : rien n’a été envoyé.' };
  const possibleLe = relancePossibleLe(f.dernierLe, maintenant);
  if (possibleLe !== null) {
    return { cause: 'delai', statut: 429, possibleLe,
      motif: `Une relance vient d’être envoyée à ${qui} : ${bullePossibleA(possibleLe).charAt(0).toLowerCase()}${bullePossibleA(possibleLe).slice(1)} (au plus une toutes les 10 minutes).` };
  }
  return null;
}

/** Le refus quand le mail « Rappel : … » n'est pas parti : rien n'a changé (le statut d'un « Refusé » reste « Refusé »). PUR. */
export function refusMailRelance(libelle: string, erreur: string | null): RefusRelance {
  const pourquoi = (erreur ?? '').trim();
  return { cause: 'mail', statut: 502, motif: `Le mail de relance à ${prenomNom(libelle)} n’est pas parti${pourquoi === '' ? '' : ` (${pourquoi.replace(/[.\s]+$/, '')})`} : rien n’a changé.` };
}

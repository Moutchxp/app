/**
 * ══ 🔴🔴 LOT TACHES-1 — LES GESTES D'UNE TÂCHE, CÔTÉ ÉCRAN : UNE SEULE PORTE ════════════════════════════════════
 *
 * Arno : « Une seule et même fonction partagée pour ces actions et pour la couleur, pour que tous les écrans disent
 * la même chose. » La couleur vit dans `lib/gestion/taches.ts` ; les GESTES vivent ici. La fiche du bien, le
 * récapitulatif général et la fenêtre de détail appellent `agirSurTache` — aucun d'eux n'écrit son propre `fetch`.
 *
 * 🔴 APRÈS CHAQUE GESTE RÉUSSI, UN SIGNAL (`gestion:taches`) EST ÉMIS SUR LA FENÊTRE. Tous les blocs de tâches
 * affichés l'écoutent et se relisent : une tâche marquée faite dans le récapitulatif se grise aussi sur la fiche,
 * sans qu'aucun des deux connaisse l'autre.
 *
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` : ce fichier vit dans le navigateur (garde `clientBoundary.guard.test.ts`).
 */
import { lireDureesParDefaut, type DureesParDefaut } from '../../../../lib/location/minutesRdv';
import { tacheVisible } from '../../../../lib/gestion/annulationTache';
import type { ApercuLocataires } from '../../../../lib/location/reponsesRdv';
import type { MailParti } from '../../../../lib/location/confirmationEnvois';
import type { EditionMail, Retouches } from '../../../../lib/location/texteModifiable';
import {
  refusDuServeur, type ChampTache, type PieceTache, type RaccourciDecalage, type Rappel, type Tache, type TraceTache,
} from '../../../../lib/gestion/taches';
import type { ContactSource, ContactTache } from '../../../../lib/gestion/contactsTache';
// 🔴🔴 (Arno, 17/12/2026, 2e lot) la reprise d'un geste qui porte une clé : tant que le serveur n'est pas atteint, le même corps repart (module partagé)
import { MOTIF_ARRET_REPRISE, motifLimiteReprise, requeteAvecReprise, type RepriseGeste } from '../../../../lib/gestion/gesteReprise';

export const SIGNAL_TACHES = 'gestion:taches';

export function signalerTaches(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SIGNAL_TACHES));
}

/** S'abonne au signal ; rend la fonction de désabonnement (pour un `useEffect`). */
export function ecouterTaches(f: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(SIGNAL_TACHES, f);
  return () => window.removeEventListener(SIGNAL_TACHES, f);
}

/**
 * 🔴 LOT FICHE-TACHES-EN-ATTENTE — « une tâche vient d'être CRÉÉE depuis la fiche de ce bien » : le bloc « Tâches de ce
 * bien », replié par défaut, se déplie pour montrer le résultat (Arno). Un signal à part, porteur du bien, pour que
 * les autres gestes (récapitulatif général, autres fiches) ne déplient rien.
 */
export const SIGNAL_DEPLIER_TACHES_BIEN = 'gestion:taches:deplier-bien';

export function demanderDepliageBien(lotId: number): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SIGNAL_DEPLIER_TACHES_BIEN, { detail: { lotId } }));
}

export function ecouterDepliageBien(lotId: number, f: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const g = (e: Event) => { if (Number((e as CustomEvent<{ lotId: number }>).detail?.lotId) === Number(lotId)) f(); };
  window.addEventListener(SIGNAL_DEPLIER_TACHES_BIEN, g);
  return () => window.removeEventListener(SIGNAL_DEPLIER_TACHES_BIEN, g);
}

/**
 * L'ISSUE D'UN GESTE. Un refus porte TOUJOURS un message en français, et le champ concerné quand il y en a un
 * (`refusDuServeur`, règle unique) : la fenêtre l'affiche en haut ET à côté du champ. Jamais de clic sans effet.
 */
/** 🔴 Arno (10/11/2026) — les mails RÉELLEMENT tentés par le geste, d'après le serveur (fenêtre de résultat). */
export interface EnvoiCollaborateur { destinataire: string; etat: string; objet?: string }
export interface EnvoiContactExterne { nom: string; email: string | null; sorte: 'invitation' | 'modification' | 'annulation'; envoye: boolean; motif: string | null; objet?: string }
export type IssueGeste =
  | { ok: true; message: string; id?: number; collaborateurs?: EnvoiCollaborateur[]; exterieurs?: EnvoiContactExterne[];
      /** 🔴 Arno (18/11/2026) — les mails aux LOCATAIRES d'un rendez-vous de préavis (absent ailleurs : rien de plus). */
      locataires?: MailParti[];
      /** (17/12/2026) un succès n'est jamais une reprise sans réponse — dit pour que l'issue puisse passer dans `useGesteAvecReprise` */
      reprise?: undefined; essais?: number }
  | { ok: false; message: string; champ?: ChampTache | null;
      /** 🔴🔴 (17/12/2026) le geste est passé par la reprise SANS réponse du serveur : la limite des dix minutes, ou un arrêt demandé (`essais` tentatives). */
      reprise?: 'limite' | 'arret'; essais?: number };

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) `o.cle` + `o.reprise` : UNE CLÉ PAR CLIC pour un geste qui envoie un mail (créer, modifier, décaler, annuler, renvoyer),
 * mise dans le corps (`cleIdempotence`) et renvoyée telle quelle à chaque tentative tant que le serveur n'est pas atteint (5 s, 15 s, 30 s, puis 30 s,
 * 10 min) ; le serveur ne refait jamais un geste dont il a déjà la clé (573). Sans `reprise` : la requête d'avant, une fois.
 */
type ReponseTache = { message?: string; erreur?: string; champ?: string; id?: number; etat?: string; collaborateurs?: EnvoiCollaborateur[]; exterieurs?: EnvoiContactExterne[]; locataires?: MailParti[] };
export interface OptionsGeste { signaler?: boolean; cle?: string; reprise?: RepriseGeste }

async function envoyer(url: string, method: 'POST' | 'PATCH', corps: unknown, o: OptionsGeste = {}): Promise<IssueGeste> {
  const body = JSON.stringify(o.cle !== undefined ? { ...(corps as Record<string, unknown>), cleIdempotence: o.cle } : corps);
  let res: Response;
  let d: ReponseTache | null;
  if (o.reprise !== undefined) {
    const i = await requeteAvecReprise(() => fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body }), o.reprise);
    if (i.issue === 'limite') return { ok: false, message: motifLimiteReprise(i.essais), champ: null, reprise: 'limite', essais: i.essais };
    if (i.issue === 'arret') return { ok: false, message: MOTIF_ARRET_REPRISE, champ: null, reprise: 'arret', essais: i.essais };
    res = i.res;
    d = typeof i.d === 'object' ? i.d as ReponseTache | null : null;
  } else {
    try {
      res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body });
    } catch {
      return { ok: false, message: 'Le serveur ne répond pas : rien n’a été enregistré.', champ: null };
    }
    d = (await res.json().catch(() => null)) as ReponseTache | null;
  }
  if (!res.ok) {
    const r = refusDuServeur(res.status, d);
    return { ok: false, message: r.message, champ: r.champ };
  }
  // ⚠️ UN 200 SANS LA RÉPONSE ATTENDUE (page de connexion servie à la place, par exemple) n'est PAS un succès.
  if (d === null || d.etat !== 'ok') {
    return { ok: false, message: 'Réponse inattendue du serveur : rien ne confirme l’enregistrement. Recharge la page.', champ: null };
  }
  // 🔴 Arno (19/11/2026, choix A) — une annulation ne prévient les listes qu'à la FERMETURE de sa fenêtre de confirmation (la tâche disparaît alors :
  // la carte qui porte la fenêtre ne doit pas s'effacer sous elle) ; `signalerTaches()` est alors appelé par l'écran
  if (o.signaler !== false) signalerTaches();
  return { ok: true, message: d.message ?? 'Enregistré.', id: d.id,
    ...(Array.isArray(d.collaborateurs) ? { collaborateurs: d.collaborateurs } : {}), ...(Array.isArray(d.exterieurs) ? { exterieurs: d.exterieurs } : {}),
    ...(Array.isArray(d.locataires) ? { locataires: d.locataires } : {}) };
}

/** 🔴 Arno (10/11/2026) — le RÉCAPITULATIF avant envoi (lecture seule, rien ne part). */
export interface ApercuEnvois {
  collaborateurs: { libelle: string; mail: boolean; motif: string | null }[];
  exterieurs: { nom: string; email: string | null; sorte: 'invitation' | 'modification' | 'annulation'; mail: boolean; motif: string | null }[];
  total: number; texteCollaborateur: string | null; texteExterieur: string | null;
  /** 🔴 Arno (10/11/2026, texte modifiable) — une édition par sorte de mail extérieur qui part (« Modifier le texte »). */
  editions?: EditionMail[];
  /** 🔴 Arno (18/11/2026) — un rendez-vous de préavis : ce qui part aux LOCATAIRES (choix « Oui / Non ») ; absent ailleurs. */
  locataires?: ApercuLocataires;
  /** 🔴 Arno (19/11/2026, choix A) — une ANNULATION : la phrase d'avertissement, les locataires qui avaient confirmé (eux seuls prévenus). */
  annulation?: { phrase: string; locataires: string[]; motifLocataires: string | null };
}
export async function lireApercuEnvois(corps: Record<string, unknown>): Promise<ApercuEnvois | { erreur: string }> {
  try {
    const res = await fetch('/api/admin/gestion/taches/apercu', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
    const d = (await res.json().catch(() => null)) as (ApercuEnvois & { etat?: string; erreur?: string }) | null;
    if (!res.ok || d === null || d.etat !== 'ok') return { erreur: d?.erreur ?? 'Récapitulatif impossible : rien n’a été envoyé.' };
    return { collaborateurs: d.collaborateurs ?? [], exterieurs: d.exterieurs ?? [], total: Number(d.total ?? 0), texteCollaborateur: d.texteCollaborateur ?? null, texteExterieur: d.texteExterieur ?? null,
      ...(Array.isArray(d.editions) ? { editions: d.editions } : {}),
      // 🔴 Arno (19/11/2026, choix A) — l'annulation : la phrase et les locataires qui avaient confirmé
      ...(d.annulation && typeof d.annulation.phrase === 'string' ? { annulation: { phrase: d.annulation.phrase, locataires: Array.isArray(d.annulation.locataires) ? d.annulation.locataires : [],
        motifLocataires: d.annulation.motifLocataires ?? null } } : {}) };
  } catch {
    return { erreur: 'Le serveur ne répond pas : rien n’a été envoyé.' };
  }
}

/** Ce que l'écran envoie à la création et à la modification. */
export interface SaisieEcran {
  objet: string; jour: string; heure: string | null; note: string; confieeA: number | null;
  evenementId: number | null; rappels: Rappel[];
  /** 🔴 Arno (11/11/2026, lot C) — « Rendez-vous » ou « Tâche » ; absent tant qu'aucun n'est choisi (création), ou sans la 469. */
  sorte?: 'rdv' | 'tache';
  /** 🔴 LOT TACHES-1-BIS — les clés des contacts cochés ; absent ⇒ les contacts ne sont pas touchés. */
  contacts?: string[];
  /** 🔴 Arno (10/11/2026) — les contacts cochés « Envoyer une invitation à ce contact » (décochée par défaut). */
  invitesContacts?: string[];
  /** 🔴 LOT TACHES-PIECES-DRIVE — à la création : les identifiants Drive des pièces choisies. */
  pieces?: string[];
  /** 🔴 LOT TACHES-AGENDA — la durée d'un rendez-vous (minutes) ; `null` = 1 h. */
  dureeMinutes?: number | null;
  /** 🔴 LOT GESTION-INVITATIONS-TACHES — les AUTRES invités (en plus de « Confiée à ») ; absent ⇒ inchangés. */
  invites?: number[];
  /** 🔴 LOT GESTION-TACHES-EVENEMENTS — les événements en cours rattachés ; absent ⇒ inchangés. */
  evenements?: number[];
  /** 🔴 LOT GESTION-TACHES-SANS-BIEN — les contacts saisis à la main (tâche sans bien). */
  contactsManuels?: { nom: string; qualite: string | null; telephone: string | null; email: string | null; inviter?: boolean }[];
}

export type GesteTache =
  | { geste: 'faite' }
  | { geste: 'annuler' }
  | { geste: 'rouvrir' }
  | { geste: 'decaler'; raccourci: RaccourciDecalage }
  | { geste: 'decaler'; jour: string; heure: string | null; dureeMinutes?: number | null }
  | ({ geste: 'modifier' } & SaisieEcran)
  /** 🔴 LOT TACHES-1-BIS — « Mettre à jour » les coordonnées copiées d'un contact. */
  | { geste: 'actualiserContact'; cle: string }
  /** 🔴 LOT TACHES-ACCEPTATION — un nouveau mail, un nouveau lien ; l'ancien cesse d'agir. */
  | { geste: 'renvoyerDemande' }
  /** 🔴 LOT TACHES-PIECES-DRIVE — des RÉFÉRENCES Drive ; le fichier n'est jamais touché. */
  | { geste: 'ajouterPieces'; pieces: string[] }
  | { geste: 'retirerPiece'; driveId: string }
  /** 🔴 LOT TACHES-AGENDA — « Réessayer » l'envoi vers l'agenda Google. */
  | { geste: 'reessayerAgenda' }
  /** 🔴 LOT GESTION-INVITATIONS-TACHES — un autre destinataire pour un invité en attente ; l'ancien lien cesse d'agir. */
  | { geste: 'changerDestinataire'; inviteId: number; collaborateurId: number }
  /** 🔴 LOT GESTION-INVITATIONS-TACHES (lot 2) — un nouveau lien pour cet invité en attente ; l'ancien cesse d'agir. */
  | { geste: 'renvoyerInvitation'; inviteId: number };

/** Les gestes d'une tâche qui ENVOIENT un mail (invitations, avis aux contacts, annulation, renvois) : ils portent une clé par clic et reprennent. */
export const GESTES_TACHE_MAIL: ReadonlySet<GesteTache['geste']> = new Set<GesteTache['geste']>(['modifier', 'decaler', 'annuler', 'renvoyerDemande', 'renvoyerInvitation', 'changerDestinataire']);

/** LA porte des gestes sur une tâche existante. */
/** 🔴 Arno (10/11/2026) — `retouches` : le texte modifié des mails aux contacts extérieurs (récapitulatif) ; absent : le texte proposé. */
/** 🔴🔴 (17/12/2026) `o` : la clé du clic et sa reprise, pour un geste qui envoie un mail (`GESTES_TACHE_MAIL`) ; absent : la requête d'avant. */
export function agirSurTache(id: number, g: GesteTache, retouches?: Retouches, o: Pick<OptionsGeste, 'cle' | 'reprise'> = {}): Promise<IssueGeste> {
  return envoyer(`/api/admin/gestion/taches/${id}`, 'PATCH', retouches && Object.keys(retouches).length > 0 ? { ...g, retouchesExterieurs: retouches } : g,
    { signaler: g.geste !== 'annuler', ...o });
}

/** 🔴 LOT GESTION-TACHES-SANS-BIEN — `lotId` à `null` : une tâche sans bien. 🔴🔴 (17/12/2026) `o` : la clé du clic et sa reprise (la création envoie). */
export function creerTache(lotId: number | null, s: SaisieEcran, retouches?: Retouches, o: Pick<OptionsGeste, 'cle' | 'reprise'> = {}): Promise<IssueGeste> {
  return envoyer('/api/admin/gestion/taches', 'POST', { lotId, ...s, ...(retouches && Object.keys(retouches).length > 0 ? { retouchesExterieurs: retouches } : {}) }, o);
}

export type ListeTaches =
  | { etat: 'ok'; taches: Tache[]; moi: number | null; tronque: boolean }
  | { etat: 'sans_schema' }
  | { etat: 'erreur' };

/** Les tâches d'un bien (`lotId`), ou de tous (`null`). */
export async function lireTaches(lotId: number | null): Promise<ListeTaches> {
  try {
    const res = await fetch(
      lotId === null ? '/api/admin/gestion/taches' : `/api/admin/gestion/taches?bien=${lotId}`, { cache: 'no-store' });
    const d = (await res.json()) as { etat?: string; taches?: Tache[]; moi?: number | null; tronque?: boolean };
    if (d.etat === 'sans_schema') return { etat: 'sans_schema' };
    if (!res.ok || d.etat !== 'ok') return { etat: 'erreur' };
    // 🔴 Arno (19/11/2026, choix A) — une tâche annulée ne s'affiche jamais (le serveur ne la rend plus ; ceinture et bretelles)
    return { etat: 'ok', taches: (d.taches ?? []).filter(tacheVisible), moi: d.moi ?? null, tronque: d.tronque === true };
  } catch {
    return { etat: 'erreur' };
  }
}

export interface DetailTache { tache: Tache; traces: TraceTache[]; contacts: ContactTache[]; pieces: PieceTache[] }

export async function lireDetailTache(id: number): Promise<DetailTache | null> {
  try {
    const res = await fetch(`/api/admin/gestion/taches/${id}`, { cache: 'no-store' });
    const d = (await res.json()) as { etat?: string; tache?: Tache; traces?: TraceTache[]; contacts?: ContactTache[]; pieces?: PieceTache[] };
    return res.ok && d.etat === 'ok' && d.tache
      ? { tache: d.tache, traces: d.traces ?? [], contacts: d.contacts ?? [], pieces: d.pieces ?? [] } : null;
  } catch {
    return null;
  }
}

/** Une personne de la liste « Confiée à ». `accesGestion` faux ⇒ mention « sans accès Gestion » (règle du 13/10/2026). */
export interface CollaborateurEcran { id: number; libelle: string; accesGestion?: boolean }

export async function lireCollaborateurs(): Promise<{ collaborateurs: CollaborateurEcran[]; moi: number | null; invites?: boolean; dureesParDefaut?: DureesParDefaut } | null> {
  try {
    const res = await fetch('/api/admin/gestion/taches/collaborateurs', { cache: 'no-store' });
    const d = (await res.json()) as { etat?: string; collaborateurs?: CollaborateurEcran[]; moi?: number | null; invites?: boolean; dureesParDefaut?: unknown };
    return res.ok && d.etat === 'ok' ? { collaborateurs: d.collaborateurs ?? [], moi: d.moi ?? null, invites: d.invites === true, dureesParDefaut: lireDureesParDefaut(d.dureesParDefaut) } : null;
  } catch {
    return null;
  }
}

/**
 * 🔴 LOT GESTION-TACHES-EVENEMENTS — les événements EN COURS qu'on peut rattacher (ceux du bien d'abord). `null` = la
 * migration 366 n'est pas là (ou la lecture a échoué) : la fenêtre n'affiche pas le sélecteur.
 */
export interface EvenementPropose { id: number; reference: string; objet: string; duBien: boolean }
export async function lireEvenementsProposes(lotCle: string | null): Promise<{ liste: EvenementPropose[]; reprise: boolean } | null> {
  try {
    const res = await fetch(`/api/admin/gestion/taches/evenements${lotCle ? `?bien=${encodeURIComponent(lotCle)}` : ''}`, { cache: 'no-store' });
    const d = (await res.json()) as { etat?: string; evenements?: EvenementPropose[]; reprise?: boolean };
    return res.ok && d.etat === 'ok' ? { liste: d.evenements ?? [], reprise: d.reprise === true } : null;
  } catch {
    return null;
  }
}

/** 🔴 LOT GESTION-RECHERCHE-EVENEMENTS — une proposition du moteur : un locataire, un propriétaire, ou un bien. */
export interface PropositionEvenements { sorte: 'locataire' | 'proprietaire' | 'bien'; libelle: string; detail: string | null; lots: number[];
  /** 🔴 Arno (10/11/2026) — le type de la personne, pour sa couleur ; `null` / absent : une adresse. */
  famille?: 'proprietaire' | 'locataire' | 'ancien_locataire' | null }
export interface GroupeEvenementsOuverts { lotId: number; adresse: string; evenements: { id: number; reference: string; objet: string }[] }

/** Les propositions pour un terme (recherche de l'annuaire). `null` = la lecture a échoué. */
export async function chercherPropositionsEvenements(q: string): Promise<PropositionEvenements[] | null> {
  try {
    const res = await fetch(`/api/admin/gestion/taches/evenements?q=${encodeURIComponent(q)}`, { cache: 'no-store' });
    const d = (await res.json()) as { etat?: string; propositions?: PropositionEvenements[] };
    return res.ok && d.etat === 'ok' ? (d.propositions ?? []) : null;
  } catch { return null; }
}

/** Les événements OUVERTS de ces biens, regroupés par bien. `null` = la lecture a échoué. */
export async function lireEvenementsOuvertsDesLots(lots: readonly number[]): Promise<GroupeEvenementsOuverts[] | null> {
  try {
    const res = await fetch(`/api/admin/gestion/taches/evenements?lots=${lots.join(',')}`, { cache: 'no-store' });
    const d = (await res.json()) as { etat?: string; groupes?: GroupeEvenementsOuverts[] };
    return res.ok && d.etat === 'ok' ? (d.groupes ?? []) : null;
  } catch { return null; }
}

/** Les événements du bien, pour le lien facultatif. La même route que le bloc « Événements » de la fiche. */
export async function lireEvenementsDuBien(lotCle: string): Promise<{ id: number; reference: string; objet: string; ouvert: boolean }[]> {
  try {
    const res = await fetch(`/api/admin/gestion/biens/evenements?bien=${encodeURIComponent(lotCle)}`, { cache: 'no-store' });
    const d = (await res.json()) as { etat?: string; evenements?: { id: number; reference: string; objet: string; ouvert: boolean }[] };
    return d.etat === 'ok' ? (d.evenements ?? []) : [];
  } catch {
    return [];
  }
}

/**
 * 🔴 LOT TACHES-1-BIS — LES CONTACTS DU BIEN, pour la section « Contacts de la tâche ». `null` ⇒ la section ne
 * s'affiche pas (migration 347 absente, ou lecture impossible) : la fenêtre est alors celle du lot 1.
 */
export async function lireContactsDuBien(lotId: number): Promise<ContactSource[] | null> {
  try {
    const res = await fetch(`/api/admin/gestion/taches/contacts?bien=${lotId}`, { cache: 'no-store' });
    const d = (await res.json()) as { etat?: string; contacts?: ContactSource[] };
    return res.ok && d.etat === 'ok' ? (d.contacts ?? []) : null;
  } catch {
    return null;
  }
}

/* ═══ 🔴🔴 LOT TACHES-PIECES-DRIVE — LE SÉLECTEUR DRIVE DES TÂCHES (lecture seule, côté serveur verrouillé) ═══ */

export interface ElementDriveEcran {
  id: string; nom: string; typeMime: string; dossier: boolean; modifieLe: string | null; lien: string | null;
}
export type LectureDrive<T> = { etat: 'ok'; valeur: T } | { etat: 'sans_schema' } | { etat: 'indisponible'; message: string };

async function lireDrive<T>(parametres: string, extraire: (d: Record<string, unknown>) => T): Promise<LectureDrive<T>> {
  try {
    const res = await fetch(`/api/admin/gestion/taches/drive?${parametres}`, { cache: 'no-store' });
    const d = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || d === null) return { etat: 'indisponible', message: refusDuServeur(res.status, d).message };
    if (d.etat === 'sans_schema') return { etat: 'sans_schema' };
    if (d.etat !== 'ok') return { etat: 'indisponible', message: String(d.message ?? 'Le Drive n’a pas pu être lu.') };
    return { etat: 'ok', valeur: extraire(d) };
  } catch {
    return { etat: 'indisponible', message: 'Le serveur ne répond pas.' };
  }
}

/** Le dossier de départ : celui du bien (comme « Dossier Drive ↗ »), ou la racine avec un message. */
export function lireDepartDrive(lotId: number | null) {
  /* 🔴 LOT GESTION-TACHES-SANS-BIEN — sans bien : la racine du Drive. */
  return lireDrive(lotId === null ? 'bien=aucun' : `bien=${lotId}`, (d) => ({
    depart: d.depart as { id: string; nom: string }, message: (d.message as string | null) ?? null,
  }));
}
export function lireDossierDrive(id: string) {
  return lireDrive(`dossier=${encodeURIComponent(id)}`, (d) => ({
    dossier: d.dossier as { id: string; nom: string }, parent: (d.parent as { id: string; nom: string } | null) ?? null,
    elements: (d.elements as ElementDriveEcran[]) ?? [], tronque: d.tronque === true,
  }));
}
export function chercherDansLeDrive(texte: string) {
  return lireDrive(`recherche=${encodeURIComponent(texte)}`, (d) => (d.elements as ElementDriveEcran[]) ?? []);
}

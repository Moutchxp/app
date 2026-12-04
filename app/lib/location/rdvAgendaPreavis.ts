/**
 * ══ 🔴🔴 Arno (04/12/2026) — LE RENDEZ-VOUS D'AGENDA D'UNE PRÉ-VISITE OU D'UN ÉTAT DES LIEUX DE SORTIE : TITRE ET DESCRIPTION. MODULE PUR. ══════
 *
 * Constaté par Arno le 04/12/2026 : un RDV de pré-visite sans titre utile ni description. Désormais, l'événement que l'application pose dans
 * l'agenda du collaborateur en charge (le sien, à son nom — `agendaSynchro.ts`) porte :
 *   · le TITRE « Pré-visite — NOMS DES LOCATAIRES — adresse » ou « État des lieux de sortie — NOMS DES LOCATAIRES — adresse » ;
 *   · la DESCRIPTION, dans cet ordre :
 *       ① (pré-visite seulement) TOUT EN HAUT, le lien vers la page du compte rendu — page de l'interface, connexion obligatoire, AUCUN jeton
 *          ni code dans l'adresse ; l'état des lieux de sortie se fait dans une application dédiée : pas de lien ;
 *       ② le BIEN (adresse, bâtiment / cage d'escalier, étage, n° de porte, type, lots concernés annexes comprises) ;
 *       ③ l'ACCÈS (digicode(s) en vigueur, informations d'accès, ascenseur) ;
 *       ④ les LOCATAIRES (noms, téléphones par paires, e-mails, entrée dans les lieux), les dates du préavis, leur confirmation ;
 *       ⑤ le ou les PROPRIÉTAIRES (noms, téléphones, e-mails) ;
 *       ⑥ le ou les COLLABORATEURS en charge, et la personne qui a fixé le rendez-vous.
 *     Une information absente s'écrit « non renseigné » : jamais omise en silence.
 * La description est en HTML simple (gras, lien, retours à la ligne), ce que Google Agenda affiche ; chaque valeur est échappée.
 *
 * 🔴 CONFIDENTIALITÉ : ce contenu est INTERNE (agenda des collaborateurs, événement PRIVÉ). Il n'entre jamais dans un .ics ni dans un mail
 * envoyé à un locataire ou à un propriétaire. ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
import { telephoneLisible } from '../gestion/telephoneAffichage';
import { dateFrPreavis } from './preavis';
import { NON_RENSEIGNE } from './ficheIntervention';

export type SorteRdvAgenda = 'previsite' | 'edl';

export const TITRE_SORTE_RDV: Record<SorteRdvAgenda, string> = { previsite: 'Pré-visite', edl: 'État des lieux de sortie' };
export const LIBELLE_LIEN_COMPTE_RENDU = '▶ OUVRIR LE COMPTE RENDU DE PRÉ-VISITE';

export interface PersonneRdv { nom: string; telephones: readonly string[]; emails: readonly string[] }
export interface LocataireRdv extends PersonneRdv { entree: string | null }

export interface DonneesRdvAgenda {
  sorte: SorteRdvAgenda;
  /** Le lien de la page du compte rendu (pré-visite) ; `null` : inconnu (le texte le dit) ; ignoré pour l'état des lieux. */
  lienCompteRendu: string | null;
  /** Mention à côté du lien quand il ne marche que sur l'ordinateur de l'application (`localhost`). */
  mentionLien?: string | null;
  bien: { adresse: string | null; batiment: string | null; etage: string | null; porte: string | null; type: string | null; lots: readonly string[] };
  acces: { digicodes: string | null; informations: string | null; ascenseur: string | null };
  locataires: readonly LocataireRdv[];
  preavis: { recuLe: string | null; finLe: string | null };
  /** La confirmation côté locataires (« Locataires : Confirmé (par …) », « En attente »…) ; `null` : non renseigné. */
  confirmationLocataires: string | null;
  proprietaires: readonly PersonneRdv[];
  /** « Prénom NOM — Confirmé » pour chaque collaborateur en charge. */
  collaborateurs: readonly string[];
  fixePar: string | null;
  /** Le lien de la fiche du bien (à la fin, comme pour toute tâche) ; `null` : pas de lien. */
  lienFiche?: string | null;
}

const present = (s: string | null | undefined): s is string => typeof s === 'string' && s.trim() !== '';

/** Échappe une valeur pour la description HTML. PUR. */
export function echapperHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** « Maria SIDERIS SAINTILAN et Enzo SIDERIS SAINTILAN » — les noms des locataires, dans l'ordre. PUR. */
export function nomsLocataires(noms: readonly string[]): string {
  const n = noms.map((x) => x.trim()).filter((x) => x !== '');
  if (n.length === 0) return 'locataires non renseignés';
  return n.length === 1 ? n[0] : `${n.slice(0, -1).join(', ')} et ${n.at(-1)}`;
}

/** Le TITRE de l'événement : « Pré-visite — NOMS — adresse » / « État des lieux de sortie — NOMS — adresse ». PUR. */
export function titreRdvAgenda(sorte: SorteRdvAgenda, noms: readonly string[], adresse: string | null): string {
  return `${TITRE_SORTE_RDV[sorte]} — ${nomsLocataires(noms)} — ${present(adresse) ? adresse.trim() : 'adresse non renseignée'}`;
}

const v = (x: string | null | undefined): string => echapperHtml(present(x) ? x.trim() : NON_RENSEIGNE);
const ligne = (libelle: string, valeur: string | null | undefined): string => `${echapperHtml(libelle)} : ${v(valeur)}`;
const titreBloc = (t: string): string => `<b>━━ ${echapperHtml(t)} ━━</b>`;
const liste = (xs: readonly string[]): string | null => (xs.length === 0 ? null : xs.join(' · '));

function lignesPersonne(p: PersonneRdv, entree?: string | null | undefined): string[] {
  const tels = p.telephones.map((t) => telephoneLisible(t)).filter(present);
  const mails = p.emails.map((m) => m.trim()).filter(present);
  return [
    `• <b>${v(p.nom)}</b>`,
    `&nbsp;&nbsp;${ligne('Tél.', liste(tels))}`,
    `&nbsp;&nbsp;${ligne('E-mail', liste(mails))}`,
    ...(entree !== undefined ? [`&nbsp;&nbsp;${ligne('Entrée dans les lieux', present(entree) ? dateFrPreavis(entree) : null)}`] : []),
  ];
}

/**
 * LES BLOCS de la description, dans l'ordre d'Arno : chaque bloc est une liste de lignes HTML. Rendus séparément pour que les tests disent
 * l'ordre sans dépendre de la mise en forme. PUR.
 */
export function blocsRdvAgenda(d: DonneesRdvAgenda): { cle: string; lignes: string[] }[] {
  const blocs: { cle: string; lignes: string[] }[] = [];
  if (d.sorte === 'previsite') {
    blocs.push({ cle: 'compte_rendu', lignes: present(d.lienCompteRendu)
      ? [`<a href="${echapperHtml(d.lienCompteRendu)}"><b>${LIBELLE_LIEN_COMPTE_RENDU}</b></a>`,
        `<i>${echapperHtml(`Page de l’application : connexion obligatoire${present(d.mentionLien) ? ` ${d.mentionLien}` : ''}.`)}</i>`]
      : [`<b>${LIBELLE_LIEN_COMPTE_RENDU}</b> : lien ${NON_RENSEIGNE}`] });
  }
  blocs.push({ cle: 'bien', lignes: [titreBloc('BIEN'),
    ligne('Adresse', d.bien.adresse), ligne('Bâtiment / cage d’escalier', d.bien.batiment), ligne('Étage', d.bien.etage),
    ligne('N° de porte', d.bien.porte), ligne('Type de bien', d.bien.type), ligne('Lots concernés', liste(d.bien.lots))] });
  blocs.push({ cle: 'acces', lignes: [titreBloc('ACCÈS'),
    ligne('Digicode(s)', d.acces.digicodes), ligne('Informations d’accès', d.acces.informations), ligne('Ascenseur', d.acces.ascenseur)] });
  blocs.push({ cle: 'locataires', lignes: [titreBloc('LOCATAIRES'),
    ...(d.locataires.length === 0 ? [echapperHtml(NON_RENSEIGNE)] : d.locataires.flatMap((l) => lignesPersonne(l, l.entree))),
    ligne('Préavis reçu le', present(d.preavis.recuLe) ? dateFrPreavis(d.preavis.recuLe) : null),
    ligne('Fin du préavis le', present(d.preavis.finLe) ? dateFrPreavis(d.preavis.finLe) : null),
    ligne('Confirmation des locataires', d.confirmationLocataires)] });
  blocs.push({ cle: 'proprietaires', lignes: [titreBloc(d.proprietaires.length > 1 ? 'PROPRIÉTAIRES' : 'PROPRIÉTAIRE'),
    ...(d.proprietaires.length === 0 ? [echapperHtml(NON_RENSEIGNE)] : d.proprietaires.flatMap((p) => lignesPersonne(p)))] });
  blocs.push({ cle: 'collaborateurs', lignes: [titreBloc('COLLABORATEURS'),
    ligne(d.collaborateurs.length > 1 ? 'En charge' : 'Collaborateur en charge', liste(d.collaborateurs)), ligne('Rendez-vous fixé par', d.fixePar)] });
  return blocs;
}

/** LA DESCRIPTION complète (HTML simple). PUR. */
export function descriptionRdvAgenda(d: DonneesRdvAgenda): string {
  const fin = [
    ...(present(d.lienFiche) ? [`Fiche du bien : <a href="${echapperHtml(d.lienFiche)}">${echapperHtml(d.lienFiche)}</a>`] : []),
    `<i>${echapperHtml('Créé depuis l’application. Pour le modifier, passez par l’application.')}</i>`,
  ];
  return [...blocsRdvAgenda(d).map((b) => b.lignes.join('<br>')), fin.join('<br>')].join('<br><br>');
}

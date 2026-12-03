import { libelleEntretien, PERIODICITE_DEFAUT, type SorteEntretien } from './entretien';
import { LIBELLE_CATEGORIE_ALERTE } from '../suivis/libelleAlerte';
import {
  ajouterMois as ajouterMoisMoteur, categorieDesEcheances, classerLignesSuivi, compteursDesCategories, filtrerLignesSuivi, joursAvant as joursAvantMoteur,
  occurrenceLaPlusProche, ORDRE_CATEGORIES_SUIVI, statutEcheanceSuivi, type ReglesSuivi, type StatutSuivi,
} from '../suivis/moteurSuivi';
import type { ContactsSortie, EchangesVingt, MailVingtEnvoye } from './vingtPourcent';

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS (Arno, 01/12/2026, 11h34) — LA RÈGLE. PUR. ═══════════════════════════════════════════════════════════════════════
 * « un suivi un peu à l'image de celui que l'on a créé pour le suivi des "20 % à restituer" ». Le périmètre : les biens EN GESTION dont « Entretien à
 * prévoir » = Oui et qui ont au moins un locataire en place ; UNE ligne par locataire (un bien vacant : aucune ligne ; un locataire sorti : le suivi passe
 * aux suivants). Chaque entretien porte sa date anniversaire (la date limite) et sa périodicité (526).
 *
 * LES CATÉGORIES, dans le style du 20 % :
 *   · « Entretien dépassé » (rouge) : la date anniversaire est passée et aucune facture n'est reçue ;
 *   · « Alerte » (orange) : la date anniversaire est dans 45 jours ou moins ;
 *   · « À venir » : dans plus de 45 jours ;
 *   · « Date à renseigner » : aucune date anniversaire (aucun mail automatique) ;
 *   · « À jour » : la facture est reçue pour l'échéance en cours — l'échéance en cours a été posée par « Facture reçue » (réalisation + périodicité) et
 *     n'est ni en alerte ni dépassée (une périodicité courte la refait passer en « Alerte » à son tour).
 * Une ligne prend la catégorie la plus urgente de ses entretiens : dépassé, alerte, date à renseigner, à venir, à jour.
 */
export const JOURS_ALERTE_ENTRETIEN = 45;
/** 🔴🔴 (Arno, 01/12/2026, 21h28) le seuil « Alerte » des Entretiens (45 jours). Le premier mail (J-45 par défaut) et les alertes : Paramètres › Suivis. */
export const REGLES_ENTRETIENS: ReglesSuivi = { joursAlerte: JOURS_ALERTE_ENTRETIEN };
/** La consigne de la recherche (un moteur de recherche : pas un exemple « ex. »). */
export const PLACEHOLDER_RECHERCHE_ENTRETIENS = 'Rechercher un bien, un locataire, un entretien';

export type StatutEcheance = StatutSuivi;
/** L'ordre d'affichage des catégories (celui d'Arno). */
// 🔴 Arno (01/12/2026, 13h00) « je préfère que "Date à renseigner" soit en première position »
export const ORDRE_CATEGORIES_ENTRETIEN: readonly StatutEcheance[] = ORDRE_CATEGORIES_SUIVI;
export const TITRES_CATEGORIES_ENTRETIEN: Record<StatutEcheance, string> = {
  depasse: 'Entretien dépassé', alerte: LIBELLE_CATEGORIE_ALERTE, a_venir: 'À venir', date_a_renseigner: 'Date à renseigner', a_jour: 'À jour',
};

/** Une échéance : un entretien EN COURS d'un bien (la ligne vivante de gestion_lot_entretien). */
export interface EcheanceEntretien {
  entretienId: number; sorte: SorteEntretien; nom: string | null; dateAnniversaire: string | null; periodiciteMois: number;
  /** L'échéance a été posée par « Facture reçue » (la réalisation de l'échéance d'avant). */
  issueDUneRealisation: boolean;
  /** 🔴 (Arno, 02/12/2026, 10h22) le statut posé par le calendrier propre du suivi (la taxe foncière) : le moteur le rend tel quel */
  statutImpose?: StatutEcheance;
}
export interface RealisationEntretien {
  id: number; sorte: SorteEntretien; nom: string | null; dateAnniversaire: string | null; dateRealisation: string; periodiciteMois: number;
  nouvelleDate: string; factureNom: string; facturePieceId: number | null; saisiLe: string; saisiPar: string;
}
export interface LocataireEntretien { locataireId: number; occupationId: number; nom: string; emails: string[]; entree: string | null;
  /** 🔴 (lot F1) ses téléphones (« 06 12 34 56 78 »), pour l'alerte au service gestion */
  telephones?: string[] }
export interface LigneEntretien {
  /** La clé de la ligne : le bien et le locataire. */
  cle: string; lotId: number; lotCle: string | null; logement: string | null; locataire: LocataireEntretien;
  /** Les autres locataires en place du bien (colocation) : affichés, chacun a sa ligne. */
  colocataires: string[];
  echeances: EcheanceEntretien[]; realisations: RealisationEntretien[];
  /** 🔴 (lot E2) la boîte annexe de la ligne : les mails partis d'elle (528), la conversation (fils, nombre, non lus — le lu / non lu de Gmail). */
  mails?: MailVingtEnvoye[]; echanges?: EchangesVingt;
  /** 🔴🔴 (Arno, 03/12/2026) l'enveloppe de conversation : le nombre d'échanges, la couleur (rouge / orange / vert), l'info-bulle ; absente : aucune conversation */ enveloppe?: import('./enveloppeConversation').EtatEnveloppe;
  /** 🔴 (lot E2, point 9) les pièces jointes REÇUES dans la conversation de la ligne : « Pièce jointe reçue — facture ? » */
  piecesRecues?: { pieceId: number; nom: string; filId: number; messageId: number; recuLe: string | null }[];
  /** 🔴 (lot F2) l'historique des relances de la ligne : les appels notés (ce locataire) et les alertes internes du bien */
  appels?: AppelEntretien[]; alertes?: { jour: string; rang: number }[];
  /** 🔴 (Arno, 01/12/2026, 14h59) les coordonnées « LOCATAIRE / PROPRIÉTAIRE(S) » du 20 % : les locataires en place du bien, ses propriétaires */
  contacts?: ContactsSortie;
  /**
   * 🔴 (Arno, 01/12/2026, 16h20) la ligne d'un bien VACANT : son destinataire est un PROPRIÉTAIRE (`locataire` porte alors le propriétaire : son id, son
   * nom, ses e-mails et téléphones ; `colocataires` : les autres propriétaires en indivision). Absent : un locataire en place.
   */
  pour?: 'proprietaire';
  /** 🔴 (Arno, 01/12/2026, 16h59) bien vacant : la date de sortie du dernier locataire (AAAA-MM-JJ), ou `null` s'il n'y en a pas. */
  derniereSortie?: string | null;
  /**
   * 🔴🔴 (Arno, 01/12/2026, 16h59) bien vacant SANS propriétaire en fiche : la ligne « Propriétaire à renseigner » (comptée dans sa catégorie et la pastille),
   * sans destinataire — aucun rappel automatique, aucune alerte interne, aucun bouton d'envoi tant qu'il n'y en a pas.
   */
  sansDestinataire?: true;
  /** 🔴 (Arno, 01/12/2026, 18h04) les PROPRIÉTAIRES du bien (titulaire et indivision en cours) : les destinataires de « Demande au propriétaire » */
  proprietaires?: { id: number; nom: string; emails: string[] }[];
  /** 🔴 (Arno, 01/12/2026, 19h09) les derniers entretiens DÉCLARÉS (sans justificatif, 536) : « déclaré le … (sans justificatif) » ; jamais « À jour » */
  declarations?: { sorte: SorteEntretien; nom: string | null; dateDernierEntretien: string; sertDeDateAnniversaire: boolean }[];
  /** 🔴🔴 (Arno, 01/12/2026, 22h52) une mention de la ligne d'un suivi annuel (« PNO déclarée absente ») ; absente : rien */
  mentionSuivi?: string;
  /** 🔴 (Arno, 01/12/2026, 15h35) la réserve de modèles de la ligne, calculée par le SERVEUR sur l'échéance réelle (`null` : message libre seul) */
  reserve?: 'rappel' | 'urgence' | null;
  /** 🔴🔴 (Arno, 02/12/2026, 10h42 — 1a) taxe foncière : les années dont l'avis n'a jamais été reçu (« avis {année} non reçu »), consignées dans l'historique */
  avisNonRecus?: number[];
  /** 🔴 (Arno, 02/12/2026, 10h42 — 2a) taxe foncière : la date dérogatoire du bien (son jour et son mois remplacent le 15/10) ; absente : le 15/10 */
  derogationSuivi?: string;
}
/** 🔴 (lot F2) un appel noté sur une ligne : quand (JJ/MM/AAAA HH:MM, Paris), le résultat, le commentaire, qui l'a noté. */
export interface AppelEntretien { id: number; le: string; resultat: string; commentaire: string | null; par: string;
  /** 🔴 (Arno, 01/12/2026, 19h48) l'appel a été passé au PROPRIÉTAIRE (« Noter un appel » en « Date à renseigner ») : son nom */ proprietaire?: string }
export interface SuiviEntretiensLu { aujourdhui: string; lignes: LigneEntretien[]; disponible: boolean; realisationDisponible: boolean;
  /** 🔴 (01/12/2026, 13h00) la pastille du bouton, calculée par le SERVEUR sur les mêmes lignes que les compteurs de l'écran */
  pastille?: number;
  /** 🔴 (Arno, 01/12/2026, 17h29) le nombre de lignes en « Entretien dépassé » (mêmes compteurs) : le bouton « Entretiens » prend la trame rouge dès 1 */
  depasse?: number;
  /** 🔴 (Arno, 03/12/2026) le seuil « Alerte / À faire » DU CLASSEMENT (taxe foncière : sa fenêtre réglée) et l'échéance réglée — l'en-tête des bandes */
  echeanceMoisJour?: string | null;
  /** 🔴🔴 (Arno, 03/12/2026) les catégories et périodes réglées (Paramètres › Suivis) : les bandes, leurs légendes, la pastille */
  categories?: import('../suivis/categoriesSuivi').ConfigCategories;
  /** 🔴🔴 (Arno, 03/12/2026) le plafond anti-harcèlement du suivi : la fenêtre d'écriture avertit avant un envoi manuel */
  plafond?: { plafondMails: number; plafondJours: number } }

/** Le nombre de jours d'aujourd'hui à la date (négatif : passée). PUR. (Le moteur commun.) */
export const joursAvant = joursAvantMoteur;

/** Le statut d'une échéance, à la date du jour. PUR. */
export const statutEcheance = (e: Pick<EcheanceEntretien, 'dateAnniversaire' | 'issueDUneRealisation'>, aujourdhui: string): StatutEcheance =>
  statutEcheanceSuivi(e, aujourdhui, REGLES_ENTRETIENS.joursAlerte);

/** La catégorie d'une ligne : la plus urgente de ses échéances. PUR. */
export const categorieLigne = (l: Pick<LigneEntretien, 'echeances'>, aujourdhui: string): StatutEcheance =>
  categorieDesEcheances(l.echeances, aujourdhui, REGLES_ENTRETIENS.joursAlerte);

/** La date limite d'une ligne : la plus proche de ses dates anniversaires (null : aucune). PUR. */
export const dateLimiteLigne = (l: Pick<LigneEntretien, 'echeances'>): string | null =>
  l.echeances.map((e) => e.dateAnniversaire).filter((d): d is string => d !== null).sort()[0] ?? null;

/** Les lignes par catégorie, chacune par date limite croissante (sans date : en dernier, par bien puis locataire). PUR. */
export const classerEntretiens = (lignes: readonly LigneEntretien[], aujourdhui: string): Record<StatutEcheance, LigneEntretien[]> =>
  classerLignesSuivi(lignes, (l) => categorieLigne(l, aujourdhui), (l) => `${dateLimiteLigne(l) ?? '9999-99-99'}|${l.logement ?? ''}|${l.locataire.nom}`);

/**
 * Le compteur de chaque catégorie (des locataires) et la pastille du bouton : 🔴 (Arno, 01/12/2026, 13h00) Date à renseigner + Entretien dépassé + Alerte
 * (« elle se cumule avec les autres alertes dans le bouton raccourci "Entretiens" »). Une ligne n'est que dans UNE catégorie : chaque locataire compte une fois. PUR.
 */
export const compteursEntretiens = (lignes: readonly LigneEntretien[], aujourdhui: string): Record<StatutEcheance, number> & { pastille: number } =>
  compteursDesCategories(classerEntretiens(lignes, aujourdhui));

/** La recherche (bien, locataire, entretien), sans accents ni majuscules. PUR. */
export const filtrerEntretiens = (lignes: readonly LigneEntretien[], recherche: string): LigneEntretien[] =>
  filtrerLignesSuivi(lignes, recherche, (l) => [l.logement ?? '', l.locataire.nom, ...l.colocataires, ...l.echeances.map((e) => libelleEntretien(e)), String(l.lotCle ?? '')].join(' '));

/** La date + N mois (le 31 → le dernier jour du mois). PUR. */
export const ajouterMois = ajouterMoisMoteur;
/**
 * 🔴🔴 (Arno, 01/12/2026, 20h43) DEUX DATES SAISIES ET DIFFÉRENTES (dernier entretien, date anniversaire) : l'échéance retenue est l'occurrence de la date
 * anniversaire (date anniversaire + k × périodicité, k entier, positif ou négatif) LA PLUS PROCHE de « dernier entretien + périodicité » ; à égalité, la plus
 * tôt. Ex. : 30/11/2026 + 12 mois = 30/11/2027 → 02/12/2027 (et non 02/12/2026 : l'entretien vient d'être fait). La SEULE règle, serveur et fenêtre. PUR.
 */
export const echeanceRetenue = (dernierEntretien: string, dateAnniversaire: string, periodiciteMois: number): string =>
  occurrenceLaPlusProche(dernierEntretien, dateAnniversaire, periodiciteMois > 0 ? periodiciteMois : PERIODICITE_DEFAUT);
/** La NOUVELLE date anniversaire : la date de réalisation + la périodicité de l'entretien. PUR. */
export const nouvelleDateAnniversaire = (dateRealisation: string, periodiciteMois: number | undefined): string =>
  ajouterMois(dateRealisation, periodiciteMois ?? PERIODICITE_DEFAUT);

/** « Échéance le 15/03/2027 — dans 12 jours », « dépassée depuis 3 jours », « date à renseigner ». PUR. */
export function mentionEcheance(e: Pick<EcheanceEntretien, 'dateAnniversaire'>, aujourdhui: string): string {
  if (e.dateAnniversaire === null) return 'date anniversaire à renseigner';
  const j = joursAvant(e.dateAnniversaire, aujourdhui);
  const d = e.dateAnniversaire.split('-').reverse().join('/');
  if (j < 0) return `dépassée depuis le ${d} (${-j} jour${-j > 1 ? 's' : ''})`;
  if (j === 0) return `avant le ${d} — aujourd’hui`;
  return `avant le ${d} — dans ${j} jour${j > 1 ? 's' : ''}`;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const dateValide = (t: string): boolean => {
  const m = DATE.exec(t);
  if (m === null) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) && Number(m[1]) >= 2000;
};

/**
 * « Facture reçue » : la date de réalisation (obligatoire, une vraie date, pas dans le futur), au moins un entretien du bien, la facture (obligatoire :
 * une pièce jointe d'un mail OU un fichier téléversé). PUR.
 */
export function verifierFactureRecue(b: { dateRealisation?: unknown; entretienIds?: unknown; pieceId?: unknown; fichier?: boolean }, aujourdhui: string):
  { ok: true; dateRealisation: string; entretienIds: number[]; pieceId: number | null } | { ok: false; motif: string } {
  const date = typeof b.dateRealisation === 'string' ? b.dateRealisation.trim() : '';
  if (date === '') return { ok: false, motif: 'La date de réalisation est obligatoire.' };
  if (!dateValide(date)) return { ok: false, motif: 'La date de réalisation n’est pas une date valide.' };
  if (date > aujourdhui) return { ok: false, motif: 'La date de réalisation ne peut pas être dans le futur.' };
  const ids = Array.isArray(b.entretienIds) ? [...new Set(b.entretienIds.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))] : [];
  if (ids.length === 0) return { ok: false, motif: 'Choisissez le ou les entretiens réalisés.' };
  const pieceId = b.pieceId === undefined || b.pieceId === null || b.pieceId === '' ? null : Number(b.pieceId);
  if (pieceId !== null && !(Number.isSafeInteger(pieceId) && pieceId > 0)) return { ok: false, motif: 'La pièce jointe choisie est inconnue.' };
  if (pieceId === null && b.fichier !== true) return { ok: false, motif: 'Le justificatif est obligatoire : choisissez une pièce jointe d’un mail ou téléversez le fichier.' };
  if (pieceId !== null && b.fichier === true) return { ok: false, motif: 'Un seul justificatif : une pièce jointe OU un fichier téléversé.' };
  return { ok: true, dateRealisation: date, entretienIds: ids, pieceId };
}

/** 🔴 (Arno, 01/12/2026, 16h59) le libellé de la ligne d'un bien vacant sans propriétaire en fiche. */
export const PROPRIETAIRE_A_RENSEIGNER = 'Propriétaire à renseigner';

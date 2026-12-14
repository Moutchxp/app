/**
 * ══ 🔴🔴 « COMPLÉMENT PROPRIÉTAIRE » À TOUT MOMENT — LE SÉLECTEUR D'INFORMATIONS (Arno, 14/12/2026). MODULE PUR, client et serveur. ══════════════
 *
 * ARNO : « afficher l'ensemble des informations manquantes de la fiche bien et pouvoir les sélectionner indépendamment les unes des autres pour faire
 * des demandes ciblées, sans demander obligatoirement l'intégralité. Par défaut aucune information n'est cochée ; il faut cocher manuellement. Mais il
 * faut aussi un bouton en haut du formulaire "Demander toutes les informations" qui coche tout d'un seul clic. »
 *
 *   · la liste : TOUTES les informations manquantes (même calcul que la création d'une demande), regroupées comme la fiche, la page et le mail
 *     (`groupesRubriques`) ; celles qui ne se demandent jamais au propriétaire restent visibles, « À compléter par l'agence », sans case ;
 *   · rien n'est coché au départ ; « Demander toutes les informations » coche tout, un second clic « Tout décocher » ;
 *   · le compteur « N informations demandées » ; l'envoi reste inactif (la raison écrite) tant que rien n'est coché.
 * La modale de fin de « Nouveau bien » (une case par bloc, cochée par défaut, saisie sur place) ne change pas.
 */
import type { Famille } from '../bienComplet';
import { estEnvoyable, groupesRubriques, morceauxLibelle, TITRE_IDENTITE_INTERNE, type DescripteurChamp } from './catalogue';

/* ── Ce que la lecture du sélecteur rend (`selecteurRepo.ts`, route `?selecteur=1&lot=`) : les types vivent ICI, client et serveur les partagent ── */
export interface ProprietaireSelecteur {
  id: number; nom: string; prenom: string | null; civilite: string | null;
  /** la civilité de la fiche suffit-elle au mail (« Bonjour Monsieur … ») ? sinon, à choisir avant d'envoyer */
  civiliteConnue: boolean;
  /** ses adresses, la principale en tête */
  emails: string[];
  /** SES champs d'identité manquants (prénom, adresse de résidence, téléphone, e-mail) : un destinataire ne reçoit que les siens */
  manques: string[];
}
export interface DemandeOuverte { id: number; statut: string; creeLe: string; destinataire: string }
/** 🔴 (écran Compléments) un bien du propriétaire choisi : son adresse et son type (« Logement — Appartement ») */
export interface BienDuProprietaire { id: number; adresse: string | null; type: string }
export interface SelecteurDuLot {
  disponible: boolean; motifIndisponible: string | null; copieA: string | null;
  lot: { id: number; adresse: string | null; famille: Famille | null };
  /** les propriétaires actuels du bien, le principal d'abord */
  proprietaires: ProprietaireSelecteur[];
  /** ce qui manque au bien, annexes comprises (envoyable ou non) */
  manquesBien: string[];
  /** les demandes auxquelles le propriétaire peut encore répondre (en attente, retour partiel) */
  demandesOuvertes: DemandeOuverte[];
}

export interface InfoSelecteur { cle: string; libelle: string; demandable: boolean }
export interface GroupeSelecteur {
  /** unique : le bloc, ou « annexe_<repère> » */
  groupe: string;
  titre: string;
  /** l'intitulé ROUGE d'une annexe (« Annexe — Parking ») */
  intitule: string | null;
  sousGroupes: { titre: string | null; infos: InfoSelecteur[] }[];
}

/** Le premier choix du rythme et du plafond (Arno : « par défaut une relance tous les 2 jours et 5 relances au maximum »). */
export const RYTHME_DEFAUT = 2;
export const PLAFOND_DEFAUT = '5';
export const MOT_FICHE_COMPLETE = 'La fiche de ce bien est complète';
export const MOT_TOUT_DEMANDER = 'Demander toutes les informations';
export const MOT_TOUT_DECOCHER = 'Tout décocher';

/** Les informations manquantes du destinataire (ses champs d'identité) et du bien, regroupées comme la fiche. PUR. */
export function groupesSelecteur(o: { manquesProprietaire: readonly string[]; manquesBien: readonly string[]; famille: Famille | null; nomProprietaire: string }): GroupeSelecteur[] {
  const info = (d: DescripteurChamp): InfoSelecteur => ({ cle: d.cle, libelle: d.libelle, demandable: estEnvoyable(d.cle) });
  return groupesRubriques([...o.manquesProprietaire, ...o.manquesBien], { famille: o.famille }).map((g) => ({
    groupe: g.groupe,
    titre: g.bloc === 'identite' ? `${TITRE_IDENTITE_INTERNE} — ${o.nomProprietaire}` : g.titre,
    intitule: g.intitule,
    sousGroupes: g.sousGroupes !== undefined
      ? g.sousGroupes.map((s) => ({ titre: s.titre, infos: s.champs.map(info) }))
      : [{ titre: null, infos: g.champs.map(info) }],
  }));
}

/** Les clés qui se demandent (les cases), dans l'ordre de la liste. PUR. */
export const demandablesDe = (groupes: readonly GroupeSelecteur[]): string[] =>
  groupes.flatMap((g) => g.sousGroupes.flatMap((s) => s.infos.filter((i) => i.demandable).map((i) => i.cle)));

/** Le compteur : « Aucune information demandée », « 1 information demandée », « N informations demandées ». PUR. */
export const libelleCompteur = (n: number): string => (n === 0 ? 'Aucune information demandée' : n === 1 ? '1 information demandée' : `${n} informations demandées`);

/** Toutes les cases sont-elles cochées ? (aucune case : non) PUR. */
export const toutCoche = (cochees: readonly string[], demandables: readonly string[]): boolean =>
  demandables.length > 0 && demandables.every((c) => cochees.includes(c));

/** « Demander toutes les informations » : tout cocher ; déjà tout coché, « Tout décocher ». Rend la nouvelle liste, dans l'ordre de la liste. PUR. */
export const basculerTout = (cochees: readonly string[], demandables: readonly string[]): string[] => (toutCoche(cochees, demandables) ? [] : [...demandables]);

/** Une case : cochée ↔ décochée ; l'ordre de la liste est gardé. PUR. */
export const basculerUne = (cochees: readonly string[], cle: string, demandables: readonly string[]): string[] =>
  cochees.includes(cle) ? cochees.filter((c) => c !== cle) : demandables.filter((c) => c === cle || cochees.includes(c));

/** L'intitulé en morceaux (« ordinaire » en rouge, comme partout ailleurs). PUR. */
export const morceauxInfo = (i: Pick<InfoSelecteur, 'libelle'>) => morceauxLibelle(i.libelle);

export const MOTIF_SANS_EMAIL = 'Ce propriétaire n’a pas d’adresse e-mail : ajoutez-en une sur sa fiche pour lui envoyer une demande.';
export const MOTIF_CIVILITE = 'Choisissez la civilité du propriétaire (Monsieur, Madame ou Société) : le mail le salue par son nom.';
export const MOTIF_RIEN_COCHE = 'Cochez au moins une information à demander.';
export const MOTIF_DESTINATAIRE = 'Choisissez d’abord le propriétaire à qui envoyer la demande (un seul).';
export const MOTIF_RIEN_DEMANDABLE = 'Aucune de ces informations ne se demande au propriétaire : elles sont à compléter par l’agence.';

/** Pourquoi l'envoi est inactif (la raison écrite près du bouton) ; `null` : il peut partir. PUR. */
export function raisonPasEnvoi(o: {
  disponible: boolean; motifIndisponible: string | null; destinataire: { emails: readonly string[]; civiliteConnue: boolean } | null;
  civiliteChoisie: string | null; cochees: readonly string[]; nbDemandables: number;
}): string | null {
  if (!o.disponible) return o.motifIndisponible ?? 'La page sécurisée n’est pas en service.';
  if (o.destinataire === null) return MOTIF_DESTINATAIRE;
  if (o.destinataire.emails.length === 0) return MOTIF_SANS_EMAIL;
  if (o.nbDemandables === 0) return MOTIF_RIEN_DEMANDABLE;
  if (!o.destinataire.civiliteConnue && o.civiliteChoisie === null) return MOTIF_CIVILITE;
  if (o.cochees.length === 0) return MOTIF_RIEN_COCHE;
  return null;
}

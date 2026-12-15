/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS AU PROPRIÉTAIRE — LE CATALOGUE DES CHAMPS (Arno, 05/12/2026). MODULE PUR. ═══════════════════════════════
 *
 * La SEULE liste des champs qu'une demande peut porter (docs/COMPLEMENT_PROPRIETAIRE.md § 2). Chaque champ dit s'il entre dans la
 * complétude, s'il est ENVOYABLE au propriétaire (et pourquoi), son type et sa validation STRICTE. La modale, la page publique, le
 * serveur et le recopiage lisent tous ce module : une clé absente d'ici n'existe pas.
 *
 * Règles d'Arno : tout ce qui décrit notre organisation interne n'est JAMAIS envoyable ; aucun champ fichier en v1 ; une fiche
 * propriétaire complète = nom, prénom, adresse de résidence principale, au moins un téléphone, au moins un e-mail.
 */
import {
  CHAUFFAGES, CLASSES_DPE, DPE_NON_SOUMIS, EPOQUES_CONSTRUCTION, LIBELLE_DPE_NON_SOUMIS, LIBELLE_SITUATION_PARKING, LIBELLE_TYPE_LOCAL,
  LIBELLE_TYPE_LOGEMENT, LIBELLE_TYPE_PARKING, SITUATIONS_PARKING, TYPES_LOCAL, TYPES_LOGEMENT, TYPES_PARKING, type Famille,
} from '../bienComplet';
import { aConfirmer, estCleDigicodeEntree, motifConfirmationPage, sorteConfirmation, SUFFIXE_CONFIRME } from '../saisiesAConfirmer';
import { lireSurface } from '../../nombres/decimal';
import { lireCleEntretien, nomEntretien } from './pieces';
import { lireJourMois } from './clotureComptes';

/** 🔴 (Arno, 14/12/2026) `digicode` : le code d'UNE entrée, ou « Pas de digicode » ; `equipements` : des cases (chaudière, ramonage…) et « Aucun ». */
export type TypeChamp = 'liste' | 'ouiNon' | 'entier' | 'nombre' | 'montant' | 'annee' | 'date' | 'texte' | 'email' | 'telephone' | 'adresse' | 'digicode' | 'equipements'
  /** 🔴🔴 (Arno, 15/12/2026) un jour et un mois annuels (« 31/12 ») : la date de clôture des comptes de la copropriété */
  | 'jourMois';
/**
 * 🔴 (Arno, 14/12/2026) `ago` : le bloc « Assemblée générale (AGO) » (dernière et prochaine AGO, chacune avec sa pièce facultative) ; `decompte` : le bloc
 * « Demande de décompte de charges annuelle », la seule information HORS FICHE DU BIEN (une information complémentaire), toujours en dernier.
 */
export type BlocComplement = 'identite' | 'situation' | 'bien' | 'copropriete' | 'ago' | 'annexe' | 'caracteristiques' | 'decompte';
export type CibleChamp = 'bien' | 'proprietaire' | 'annexe';

export interface Option { valeur: string; libelle: string }

export interface DescripteurChamp {
  cle: string;
  libelle: string;
  bloc: BlocComplement;
  cible: CibleChamp;
  /** Les familles de bien où le champ existe (absent : toutes ; sans objet pour le propriétaire). */
  familles?: readonly Famille[];
  type: TypeChamp;
  options?: readonly Option[];
  /** Longueur maximale d'un texte (refus au-delà, jamais tronqué). */
  max?: number;
  /** La phrase d'aide sous le champ (page publique comme modale). */
  aide?: string;
  /** 🔴 (Arno, 05/12/2026) une ADRESSE : l'intitulé ROUGE au-dessus du bloc (« Adresse principale », « Logement loué », « Annexe — Parking »…) */
  intitule?: string;
  /**
   * 🔴 (Arno, 05/12/2026) la RANGÉE : des champs qui vont ensemble, sur leur propre ligne, côte à côte (« DPE » : classe | date ; « PNO » : Oui / Non |
   * date anniversaire ; « construction » : époque | chauffage) — jamais mêlés aux autres. Au téléphone, l'un sous l'autre.
   */
  rangee?: 'construction' | 'dpe' | 'pno' | 'taxe';
  /**
   * 🔴🔴 (Arno, 05/12/2026) JAMAIS recopiée automatiquement : la réponse arrive toujours « À valider », et n'est écrite qu'au « Valider » — les données
   * COMMUNES À L'IMMEUBLE (syndic, digicode, bâtiment, escalier, dernière AG) et la taxe foncière.
   */
  aValiderToujours?: true;
  /** 🔴 (Arno, 05/12/2026) sur la page du propriétaire, « (si concerné) » après l'intitulé (précision d'accès, surface extérieure) */
  siConcerne?: true;
  /** Le champ peut-il être demandé au propriétaire ? (`raison` dit pourquoi, dans le tableau du § 2) */
  envoyable: boolean;
  raison: string;
  /** 🔴 (Arno, 14/12/2026) la question telle que la page du PROPRIÉTAIRE la pose (absente : l'intitulé) */
  question?: string;
  /** 🔴🔴 (Arno, 14/12/2026 : « chaque ligne indique pourquoi on ne la demande pas ») le bloc « À compléter par l'agence » : la phrase de cette ligne */
  pourquoiAgence?: string;
  /**
   * 🔴🔴 (Arno, 15/12/2026) une rubrique RETIRÉE : plus jamais demandée, montrée ni exigée (une demande d'avant qui la porte ne la pose plus) ; ses
   * valeurs déjà reçues restent en base et dans l'historique, rien n'est effacé.
   */
  retiree?: true;
}

/** Le titre des blocs, dans l'ordre du formulaire (l'identité du propriétaire d'abord). */
export const BLOCS: readonly { bloc: BlocComplement; titre: string }[] = [
  { bloc: 'identite', titre: 'Vos coordonnées' },
  { bloc: 'situation', titre: 'Adresse et situation du bien loué' },
  { bloc: 'bien', titre: 'Le bien' },
  { bloc: 'copropriete', titre: 'Copropriété' },
  // 🔴🔴 (Arno, 14/12/2026) « Un bloc spécifique uniquement pour cette demande » : la dernière et la prochaine AGO, chacune avec sa pièce
  { bloc: 'ago', titre: 'Assemblée générale (AGO)' },
  // 🔴 (Arno, 05/12/2026) chaque annexe est un bloc À PART, titré par son intitulé rouge (« Annexe — Parking »…) : ce titre-ci n'est que celui de la famille
  { bloc: 'annexe', titre: 'Annexes' },
  { bloc: 'caracteristiques', titre: 'Caractéristiques complémentaires' },
  // 🔴🔴 (Arno, 14/12/2026) « Appeler ce bloc "Demande de décompte de charges annuelle" » : EN DERNIER, distinct de tous les autres
  { bloc: 'decompte', titre: 'Demande de décompte de charges annuelle' },
];
/**
 * 🔴🔴 (Arno, 14/12/2026) LE BLOC DU DÉCOMPTE DE CHARGES : « c'est la seule information qui ne fait pas partie du formulaire d'un bien, c'est une information
 * complémentaire. On doit pouvoir facilement l'identifier comme étant différente. » — son titre, son badge (sélecteur, page du propriétaire, suivi).
 */
export const TITRE_BLOC_DECOMPTE = 'Demande de décompte de charges annuelle';
export const BADGE_COMPLEMENTAIRE = 'Information complémentaire — hors fiche du bien';
/** L'icône du bloc (un document « + », 20 × 20, trait) : la même partout. */
export const ICONE_COMPLEMENTAIRE = 'M5 3h7l3 3v11H5Z M12 3v3h3 M10 9v5 M7.5 11.5h5';
/** L'information est-elle HORS FICHE DU BIEN (le bloc du décompte) ? Jamais comptée comme manquante, jamais cochée d'office. PUR. */
export const estComplementaire = (cle: string): boolean => descripteur(cle)?.bloc === 'decompte';
/** Le titre d'une rangée (aucun pour « construction » : époque et chauffage sur leur ligne, sans titre). */
export const TITRES_RANGEES: Record<NonNullable<DescripteurChamp['rangee']>, string | null> = {
  construction: null, dpe: 'DPE', pno: 'Assurance propriétaire non occupant (PNO)', taxe: 'Taxe foncière (dernier avis)',
};
/** Le titre interne (modale) du bloc d'identité : « Vos coordonnées » est le mot de la page du propriétaire. */
export const TITRE_IDENTITE_INTERNE = 'Le propriétaire';

const OUI_NON: readonly Option[] = [{ valeur: 'oui', libelle: 'Oui' }, { valeur: 'non', libelle: 'Non' }];
const opts = (l: readonly string[], lib?: Record<string, string>): Option[] => l.map((v) => ({ valeur: v, libelle: lib?.[v] ?? v }));
const LOGEMENT_LOCAL: readonly Famille[] = ['logement', 'local'];

/** 🔴 (Arno, 05/12/2026) les intitulés communs (formulaire, modale, page, suivi, mail) */
export const LIBELLE_PORTE = 'N° de porte (si numéro affiché sur la porte)';
// 🔴 Arno (05/12/2026) — « Dernière assemblée générale ordinaire » (avant : « Date de la dernière… ») ; « ordinaire » en rouge partout
export const LIBELLE_DERNIERE_AG = 'Dernière assemblée générale ordinaire';
/** Le mot mis en ROUGE dans un intitulé (« ordinaire ») : les morceaux à afficher. PUR. */
export function morceauxLibelle(libelle: string): { texte: string; rouge: boolean }[] {
  return libelle.split(/(ordinaire)/).filter((x) => x !== '').map((x) => ({ texte: x, rouge: x === 'ordinaire' }));
}
/** L'intitulé sur la page du propriétaire (« (si concerné) » pour les champs qui ne concernent pas tous les biens). PUR. */
export const libellePage = (d: Pick<DescripteurChamp, 'libelle' | 'siConcerne' | 'question'>): string =>
  (d.question !== undefined ? d.question : d.siConcerne === true ? `${d.libelle} (si concerné)` : d.libelle);

/**
 * ══ 🔴🔴 (Arno, 14/12/2026) « Entretien à prévoir devient demandable, formulé pour le propriétaire » — les ÉQUIPEMENTS proposés en cases (et « Aucun »).
 * Écrits au « Valider » par le module Entretiens : une ligne par équipement (chaudière, ramonage, ou un entretien NOMMÉ), sa date demandée ensuite. ══ */
export const EQUIPEMENTS: readonly Option[] = [
  { valeur: 'chaudiere', libelle: 'Chaudière' }, { valeur: 'ramonage', libelle: 'Ramonage (cheminée, conduit)' },
  { valeur: 'climatisation', libelle: 'Climatisation' }, { valeur: 'vmc', libelle: 'VMC' },
];
export const VALEUR_AUCUN = 'aucun';
export const LIBELLE_AUCUN_EQUIPEMENT = 'Aucun équipement à entretenir';
export const LIBELLE_PAS_DE_DIGICODE = 'Pas de digicode à cette entrée';
/** Le suffixe du champ « Pas de digicode » / « Aucun » d'une rubrique (`<clé>_aucun` = « 1 »). */
export const SUFFIXE_AUCUN = '_aucun';

export const CATALOGUE: readonly DescripteurChamp[] = [
  // ── Le propriétaire ──
  { cle: 'prenom', libelle: 'Prénom', bloc: 'identite', cible: 'proprietaire', type: 'texte', max: 100, envoyable: true, raison: 'Identité du propriétaire.' },
  { cle: 'adresseResidence', libelle: 'Adresse de résidence principale', bloc: 'identite', cible: 'proprietaire', type: 'adresse', envoyable: true, intitule: 'Adresse principale',
    aide: 'Adresse introuvable ? Indiquez-la dans le champ Commentaires.',
    raison: 'Recopiée si la Base Adresse Nationale la retrouve, sinon proposée.' },
  { cle: 'telephone', libelle: 'Téléphone', bloc: 'identite', cible: 'proprietaire', type: 'telephone', envoyable: true, raison: 'Ajouté à la fiche, jamais à la place d’un numéro.' },
  { cle: 'email', libelle: 'E-mail', bloc: 'identite', cible: 'proprietaire', type: 'email', envoyable: true, raison: 'Ajouté à la fiche, jamais à la place d’une adresse.' },
  // ── Adresse et situation du bien loué ──
  // 🔴 (Arno, 14/12/2026 : « AUCUN champ vide ne doit être ignoré ») l'étage, l'ascenseur et le n° de place d'un PARKING aussi (la fiche les montre)
  { cle: 'etage', libelle: 'Étage', bloc: 'situation', cible: 'bien', type: 'texte', max: 10, aide: 'Un nombre (par exemple 3 ou -1), ou RDC.', envoyable: true, raison: 'Texte court.' },
  // 🔴 (Arno, 05/12/2026 : « tout ce qui manque doit pouvoir être demandé ») le n° de porte du logement / local
  { cle: 'porte', libelle: LIBELLE_PORTE, bloc: 'situation', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'texte', max: 20, aide: 'Par exemple : 12, B, gauche.', envoyable: true, raison: 'Texte court.' },
  { cle: 'numeroPlace', libelle: 'N° de place', bloc: 'situation', cible: 'bien', familles: ['parking'], type: 'texte', max: 20, aide: 'Par exemple : 12, B3.', envoyable: true,
    raison: 'Texte court (le « N° de porte » de la fiche d’un parking).' },
  // 🔴 (Arno, 05/12/2026) données de l'IMMEUBLE : demandables, jamais recopiées (« À valider », écrites au « Valider »)
  { cle: 'batiment', libelle: 'Bâtiment', bloc: 'situation', cible: 'bien', type: 'texte', max: 40, aide: 'Par exemple : A, B, Bâtiment 2.', aValiderToujours: true,
    envoyable: true, raison: 'Registre de l’immeuble : à valider (relié au bâtiment de la copropriété).' },
  { cle: 'escalier', libelle: 'Cage d’escalier', bloc: 'situation', cible: 'bien', type: 'texte', max: 40, aValiderToujours: true,
    envoyable: true, raison: 'Commune à l’immeuble : à valider.' },
  { cle: 'digicode', libelle: 'Code d’accès de l’immeuble (digicode)', bloc: 'situation', cible: 'bien', type: 'texte', max: 15,
    aide: 'Le code de la porte d’entrée. S’il n’y en a pas, précisez-le dans le champ Commentaires.', aValiderToujours: true,
    envoyable: true, raison: 'Registre des digicodes de l’immeuble : à valider (jamais à la place d’un code connu).' },
  { cle: 'precisionAcces', libelle: 'Précision d’accès', bloc: 'situation', cible: 'bien', type: 'texte', max: 200, aide: 'Par exemple : porte au fond de la cour.',
    siConcerne: true, envoyable: true, raison: 'Texte de 200 car. ; « (si concerné) » sur la page du propriétaire.' },
  { cle: 'ascenseur', libelle: 'Ascenseur', bloc: 'situation', cible: 'bien', type: 'ouiNon', options: OUI_NON, envoyable: true, raison: 'Oui / Non.' },
  // ── Le bien ──
  { cle: 'typeLogement', libelle: 'Type de logement', bloc: 'bien', cible: 'bien', familles: ['logement'], type: 'liste',
    options: opts(TYPES_LOGEMENT, LIBELLE_TYPE_LOGEMENT), envoyable: true, raison: 'Liste fermée.' },
  { cle: 'typeLocal', libelle: 'Type de local', bloc: 'bien', cible: 'bien', familles: ['local'], type: 'liste',
    options: opts(TYPES_LOCAL, LIBELLE_TYPE_LOCAL), envoyable: true, raison: 'Liste fermée.' },
  { cle: 'parkingType', libelle: 'Type de parking', bloc: 'bien', cible: 'bien', familles: ['parking'], type: 'liste',
    options: opts(TYPES_PARKING, LIBELLE_TYPE_PARKING), envoyable: true, raison: 'Liste fermée.' },
  { cle: 'parkingSituation', libelle: 'Situation du parking', bloc: 'bien', cible: 'bien', familles: ['parking'], type: 'liste',
    options: opts(SITUATIONS_PARKING, LIBELLE_SITUATION_PARKING), envoyable: true, raison: 'Liste fermée.' },
  { cle: 'meuble', libelle: 'Meublé', bloc: 'bien', cible: 'bien', familles: ['logement'], type: 'ouiNon', options: OUI_NON, envoyable: true, raison: 'Oui / Non.' },
  { cle: 'nombrePieces', libelle: 'Nombre de pièces', bloc: 'bien', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'entier', envoyable: true, raison: 'Entier de 1 à 50.' },
  { cle: 'surfaceHabitableM2', libelle: 'Surface habitable (m²)', bloc: 'bien', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'nombre', envoyable: true, raison: 'Nombre positif.' },
  { cle: 'surfaceCarrezM2', libelle: 'Surface Carrez/Boutin (m²)', bloc: 'bien', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'nombre', envoyable: true, raison: 'Nombre positif.' },
  { cle: 'surfaceExterieureM2', libelle: 'Surface extérieure (m²)', bloc: 'bien', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'nombre', aide: 'Balcon, terrasse, jardin.',
    siConcerne: true, envoyable: true, raison: 'Nombre positif ; « (si concerné) » sur la page du propriétaire.' },
  { cle: 'surfaceM2', libelle: 'Surface (m²)', bloc: 'bien', cible: 'bien', familles: ['parking'], type: 'nombre', envoyable: true, raison: 'Nombre positif.' },
  // ── Copropriété ──
  { cle: 'copropriete', libelle: 'Le bien est-il en copropriété ?', bloc: 'copropriete', cible: 'bien', type: 'ouiNon', options: OUI_NON, envoyable: true, raison: 'Oui / Non.' },
  { cle: 'numLotCopro', libelle: 'N° de lot de copropriété', bloc: 'copropriete', cible: 'bien', type: 'texte', max: 40, aide: 'Seulement si le bien est en copropriété.',
    envoyable: true, raison: 'Texte court.' },
  { cle: 'idFiscal', libelle: 'Identifiant fiscal du bien', bloc: 'copropriete', cible: 'bien', type: 'texte', max: 40,
    aide: 'Il figure sur l’avis de taxe foncière (12 chiffres en général).', envoyable: true, raison: 'Texte de 40 caractères au plus.' },
  { cle: 'syndic', libelle: 'Syndic (nom du cabinet)', bloc: 'copropriete', cible: 'bien', type: 'texte', max: 120, aValiderToujours: true, envoyable: true,
    raison: 'Commun à l’immeuble : à valider ; rattaché au syndic de notre annuaire qui porte ce nom.' },
  // ⚠️ (14/12/2026) REMPLACÉE par le bloc « Assemblée générale (AGO) » (`agoDerniere`) : plus jamais comptée ni proposée ; gardée pour les demandes d'avant
  { cle: 'derniereAg', libelle: LIBELLE_DERNIERE_AG, bloc: 'copropriete', cible: 'bien', type: 'date', aValiderToujours: true, envoyable: true,
    raison: 'Commune à l’immeuble : à valider.' },
  /* 🔴🔴 LE BLOC « ASSEMBLÉE GÉNÉRALE (AGO) » (Arno, 14/12/2026 : « Il faut ajouter un bloc qui demande spécifiquement la date de la dernière ou prochaine AGO
     et permettre d'ajouter une pièce jointe […] on doit pouvoir demander la dernière AGO et/ou la prochaine (les deux en même temps possible) ») — deux cases
     indépendantes ; proposées même quand la fiche a déjà une date d'AG (« pour pouvoir le redemander chaque année ») ; écrites au « Valider » dans
     l'historique des AG de la copropriété ; le PV et la convocation rangés dans « 4 Syndic › Assemblées générales › {année de l'AG} ». */
  { cle: 'agoDerniere', libelle: 'Dernière AGO', bloc: 'ago', cible: 'bien', type: 'date', aValiderToujours: true, envoyable: true,
    question: 'Date de la dernière assemblée générale ordinaire (AGO)', aide: 'Joignez le procès-verbal si vous l’avez (facultatif).',
    raison: 'Historique des AG de la copropriété : « Dernière AG tenue », officielle, à valider ; le PV rangé avec les AG.' },
  // 🔴🔴 (Arno, 14/12/2026) « la prochaine AGO (si elle est connue) — ajouter cette remarque pour le propriétaire "si elle est connue", pour qu'il
  //    comprenne que cette information n'est pas forcément en sa possession si la date n'existe pas » : FACULTATIVE (jamais un manque, `manquesBien`)
  { cle: 'agoProchaine', libelle: 'Prochaine AGO (si elle est connue)', bloc: 'ago', cible: 'bien', type: 'date', aValiderToujours: true, envoyable: true,
    question: 'Date de la prochaine assemblée générale ordinaire (AGO), si elle est connue',
    aide: 'Si la date de la prochaine assemblée n’est pas encore fixée ou que vous ne la connaissez pas, laissez ce champ vide. Joignez la convocation si vous l’avez reçue (facultatif).',
    raison: 'Historique des AG de la copropriété : « Prochaine AG », officielle, à valider ; la convocation rangée avec les AG.' },
  { cle: 'chargesCopro', libelle: 'Paiement des charges de copropriété', bloc: 'copropriete', cible: 'bien', type: 'liste',
    options: [{ valeur: 'proprietaire', libelle: 'Propriétaire' }, { valeur: 'agence', libelle: 'Agence' }], envoyable: false,
    raison: 'Organisation interne (agence / propriétaire).', pourquoiAgence: 'Qui paie les charges, l’agence ou le propriétaire : une organisation convenue avec l’agence.' },
  // ── Caractéristiques complémentaires ──
  { cle: 'epoqueConstruction', libelle: 'Époque de construction', bloc: 'caracteristiques', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'liste',
    options: opts(EPOQUES_CONSTRUCTION), rangee: 'construction', envoyable: true, raison: 'Liste fermée.' },
  { cle: 'chauffage', libelle: 'Chauffage', bloc: 'caracteristiques', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'liste', options: opts(CHAUFFAGES),
    rangee: 'construction', envoyable: true, raison: 'Liste fermée.' },
  { cle: 'dpeClasse', libelle: 'DPE : classe énergie', bloc: 'caracteristiques', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'liste',
    options: [...opts(CLASSES_DPE), { valeur: DPE_NON_SOUMIS, libelle: LIBELLE_DPE_NON_SOUMIS }], rangee: 'dpe', envoyable: true, raison: 'A à G, ou « Non soumis ».' },
  { cle: 'dpeDate', libelle: 'DPE : date du diagnostic', bloc: 'caracteristiques', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'date',
    aide: 'Sauf « Non soumis ».', rangee: 'dpe', envoyable: true, raison: 'Date valide, jamais dans le futur.' },
  { cle: 'assurancePno', libelle: 'Assurance propriétaire non occupant (PNO)', bloc: 'caracteristiques', cible: 'bien', type: 'ouiNon', options: OUI_NON,
    rangee: 'pno', envoyable: true, raison: 'Oui / Non.' },
  // 🔴 (Arno, 14/12/2026) « on demande et on alimente la date anniversaire du contrat (champ existant de la fiche), libellée « Date anniversaire (échéance)
  //    du contrat PNO » » — CE QU'IL DISAIT AVANT : « Assurance PNO : date anniversaire du contrat »
  { cle: 'pnoDateAnniversaire', libelle: 'Date anniversaire (échéance) du contrat PNO', bloc: 'caracteristiques', cible: 'bien', type: 'date',
    aide: 'Seulement si vous avez une assurance PNO.', rangee: 'pno', envoyable: true, raison: 'Date valide.' },
  // 🔴 (Arno, 05/12/2026) la taxe foncière : le montant du dernier avis connu et son année, « À valider »
  { cle: 'taxeFonciereMontant', libelle: 'Taxe foncière : montant du dernier avis (€)', bloc: 'caracteristiques', cible: 'bien', type: 'montant', rangee: 'taxe',
    aValiderToujours: true, envoyable: true, raison: 'Montant en euros : à valider avec son année.' },
  { cle: 'taxeFonciereAnnee', libelle: 'Taxe foncière : année de l’avis', bloc: 'caracteristiques', cible: 'bien', type: 'annee', rangee: 'taxe',
    aValiderToujours: true, envoyable: true, raison: 'Année de l’avis : à valider avec le montant.' },
  // 🔴 (Arno, 14/12/2026) l'échéance du suivi annuel de la taxe foncière (« date anniversaire » de la fiche) : jamais demandée, dite dans le bloc de l'agence
  { cle: 'tfEcheance', libelle: 'Taxe foncière : échéance du suivi annuel', bloc: 'caracteristiques', cible: 'bien', type: 'date', envoyable: false,
    raison: 'Rappel annuel de l’agence (date anniversaire et périodicité de la fiche).',
    pourquoiAgence: 'La date du rappel annuel de l’agence : elle se règle d’après l’avis de taxe foncière, sans le propriétaire.' },
  // 🔴🔴 (Arno, 14/12/2026) « « Entretien à prévoir » devient demandable, formulé pour le propriétaire » — CE QU'IL Y AVAIT : jamais demandé (« À compléter par
  //    l'agence »). Des cases et « Aucun » ; écrit au « Valider » par le module Entretiens (une ligne par équipement, sa date demandée ensuite).
  { cle: 'entretien', libelle: 'Entretien à prévoir (équipements à entretenir)', bloc: 'caracteristiques', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'equipements',
    options: EQUIPEMENTS, question: 'Le logement comporte-t-il des équipements à entretenir (chaudière, ramonage, climatisation, VMC…) ?',
    aide: 'Cochez chaque équipement, ou « Aucun ».', aValiderToujours: true, envoyable: true,
    raison: 'Cases et « Aucun » : écrit au « Valider » par le module Entretiens (une ligne par équipement ; sa date se demande ensuite).' },
  /* 🔴🔴 LE BLOC « DEMANDE DE DÉCOMPTE DE CHARGES ANNUELLE » (Arno, 14/12/2026 : « une information qu'on ne demande que lorsqu'on doit restituer les 20 % de
     caution d'un locataire après sa sortie et après la validation des comptes du syndic : le "décompte de charges" validé en dernière Assemblée générale
     ordinaire, avec un espace pour télécharger le document et le joindre à sa réponse ») — HORS FICHE DU BIEN : jamais compté comme manquant, jamais coché
     par « Demander toutes les informations » (il se coche à la main) ; validé, il reste DANS LA DEMANDE (rien n'est écrit sur la fiche) ; son rattachement
     au suivi des 20 % et son rangement dans le Drive attendent la décision d'Arno. L'exercice : l'année de CLÔTURE (celle du suivi des 20 %, « Exercice clos
     le … ») ; le document va avec la date de l'AGO. */
  /* 🔴🔴 (Arno, 15/12/2026) « quel est l'intérêt de demander une confirmation de l'année de "l'exercice concerné", cela n'a aucune importance pour nous à
     partir du moment où on a la date de l'AGO qui concerne le décompte demandé. À la limite on peut remplacer ce champ pour demander la date de clôture
     annuelle des comptes de la copropriété si on ne l'a pas déjà ; si on l'a déjà on ne lui demande pas. » — la date d'ARRÊTÉ DES COMPTES de la
     COPROPRIÉTÉ (512, partagée par tous ses biens) : demandée seulement si elle manque ; validée, écrite sur la copropriété si elle n'en a toujours pas.
     L'exercice du décompte se DÉDUIT de la date de l'AGO et de cet arrêté (`exerciceDuDecompte`). */
  { cle: 'decompteCloture', libelle: 'Date de clôture annuelle des comptes de la copropriété', bloc: 'decompte', cible: 'bien', type: 'jourMois',
    aValiderToujours: true, envoyable: true, question: 'Date de clôture annuelle des comptes de la copropriété', aide: 'Le jour et le mois, par exemple 31/12.',
    raison: 'La copropriété ne l’a pas encore : validée, elle est enregistrée sur la fiche copropriété.' },
  // 🔴🔴 (Arno, 15/12/2026) RETIRÉE (remplacée par la date de clôture ci-dessus) : gardée pour les demandes d'avant (leurs valeurs reçues restent lisibles)
  { cle: 'decompteExercice', libelle: 'Décompte : exercice concerné', bloc: 'decompte', cible: 'bien', type: 'annee', aValiderToujours: true, envoyable: true,
    retiree: true, question: 'Exercice concerné (année de clôture des comptes)', aide: 'Par exemple 2025 pour un exercice clos le 31/12/2025.',
    raison: 'Retirée le 15/12/2026 : l’exercice se déduit de la date de l’AGO et de la date de clôture des comptes.' },
  { cle: 'decompteAgo', libelle: 'Décompte : date de l’AGO qui l’a validé', bloc: 'decompte', cible: 'bien', type: 'date', aValiderToujours: true, envoyable: true,
    question: 'Date de l’assemblée générale (AGO) qui a validé ce décompte',
    raison: 'Information complémentaire, hors fiche du bien : gardée dans la demande, avec le décompte joint.' },
];

const PAR_CLE = new Map(CATALOGUE.map((d) => [d.cle, d]));

/**
 * 🔴🔴 L'INTITULÉ ROUGE D'UN BLOC D'ADRESSE (Arno, 05/12/2026) — la règle pour TOUT bloc d'adresse, d'aujourd'hui ou de demain : la résidence
 * principale du propriétaire → « Adresse principale » ; le logement loué → « Logement loué » ; une annexe → « Annexe — <type> » (Parking, Cave,
 * Box, Autre…). Une adresse inconnue de cette règle garde un intitulé : son libellé. PUR.
 */
export const TYPES_ANNEXE_INTITULE: Record<string, string> = { parking: 'Parking', cave: 'Cave', box: 'Box', autre: 'Autre' };

/* ══ 🔴🔴 LES ANNEXES (Arno, 05/12/2026 : « s'il manque des informations, quelles qu'elles soient, on doit pouvoir les demander au propriétaire, annexes
   comprises ») ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   Une annexe est une fiche à part (cave, parking, box, autre), rattachée au logement. Ses rubriques ont une clé qui la DÉSIGNE :
   « annexe_<repère>_<catégorie>_<champ> » — le repère est l'identifiant de sa fiche (« annexe_4812_parking_etage »), ou, dans la modale d'un bien pas
   encore enregistré, son rang dans le formulaire (« annexe_x0_parking_etage », traduit par le serveur à la création de la demande). */
export const CATEGORIES_ANNEXE = ['cave', 'parking', 'box', 'autre'] as const;
export type CategorieAnnexe = (typeof CATEGORIES_ANNEXE)[number];
export const CHAMPS_ANNEXE = ['adresse', 'parkingSituation', 'parkingType', 'etage', 'porte', 'numLotCopro'] as const;
export type ChampAnnexe = (typeof CHAMPS_ANNEXE)[number];
const FORME_CLE_ANNEXE = /^annexe_(\d{1,15}|x\d{1,3})_(cave|parking|box|autre)_(adresse|parkingSituation|parkingType|etage|porte|numLotCopro)$/;
export interface CleAnnexe { repere: string; categorie: CategorieAnnexe; champ: ChampAnnexe }
/** Une clé d'annexe lue (sinon `null`). PUR. */
export function lireCleAnnexe(cle: string): CleAnnexe | null {
  const m = FORME_CLE_ANNEXE.exec(cle);
  return m === null ? null : { repere: m[1]!, categorie: m[2] as CategorieAnnexe, champ: m[3] as ChampAnnexe };
}
export const cleAnnexe = (repere: string | number, categorie: CategorieAnnexe, champ: ChampAnnexe): string => `annexe_${repere}_${categorie}_${champ}`;
const estParkingAnnexe = (c: CategorieAnnexe): boolean => c === 'parking' || c === 'box';
/** L'intitulé ROUGE d'une annexe : « Annexe — Parking » / « Annexe — Cave » / « Annexe — Box » / « Annexe — Autre ». PUR. */
export const intituleAnnexe = (categorie: string): string => `Annexe — ${TYPES_ANNEXE_INTITULE[categorie] ?? 'Autre'}`;
function descripteurAnnexe(cle: string): DescripteurChamp | undefined {
  const a = lireCleAnnexe(cle);
  if (a === null) return undefined;
  const base = { cle, bloc: 'annexe' as const, cible: 'annexe' as const, envoyable: true };
  switch (a.champ) {
    case 'adresse': return { ...base, libelle: 'Adresse de l’annexe', type: 'adresse', intitule: intituleAnnexe(a.categorie),
      aide: 'Adresse introuvable ? Indiquez-la dans le champ Commentaires.', raison: 'Annexe à une autre adresse que le bien : choisie dans la Base Adresse Nationale.' };
    case 'parkingSituation': return estParkingAnnexe(a.categorie) ? { ...base, libelle: 'Intérieur ou extérieur', type: 'liste', options: opts(SITUATIONS_PARKING, LIBELLE_SITUATION_PARKING), raison: 'Liste fermée.' } : undefined;
    case 'parkingType': return estParkingAnnexe(a.categorie) ? { ...base, libelle: 'Type de parking', type: 'liste', options: opts(TYPES_PARKING, LIBELLE_TYPE_PARKING), raison: 'Liste fermée.' } : undefined;
    case 'etage': return { ...base, libelle: 'Étage', type: 'texte', max: 10, aide: 'Un nombre (par exemple -1 ou 2), ou RDC.', raison: 'Texte court.' };
    case 'porte': return { ...base, libelle: estParkingAnnexe(a.categorie) ? 'N° de place' : LIBELLE_PORTE, type: 'texte', max: 20, raison: 'Texte court.' };
    case 'numLotCopro': return { ...base, libelle: 'N° de lot de copropriété', type: 'texte', max: 40, raison: 'Texte court.' };
    default: return undefined;
  }
}

/**
 * 🔴🔴 (Arno, 14/12/2026) « les attestations d'entretien diverses » — UNE information PAR entretien en cours du bien (le même que le module Entretiens) :
 * la date du dernier entretien, et son attestation (facultative). La clé désigne l'entretien (`pieces.ts`) ; écrite au « Valider » par le module Entretiens
 * (avec l'attestation : « Facture reçue » ; sans : le dernier entretien déclaré), jamais recopiée à la réception.
 */
function descripteurEntretien(cle: string): DescripteurChamp | undefined {
  const e = lireCleEntretien(cle);
  if (e === null) return undefined;
  return { cle, libelle: `Entretien — ${nomEntretien(e)} : date du dernier entretien`, bloc: 'caracteristiques', cible: 'bien', type: 'date',
    aide: 'La date de la dernière intervention (celle de l’attestation).', aValiderToujours: true, envoyable: true,
    raison: 'Date passée ; l’attestation (facultative) range le justificatif dans le module Entretiens et le Drive.' };
}

/* ══ 🔴🔴 LE DIGICODE DE CHAQUE ENTRÉE (Arno, 14/12/2026 : « le digicode devient demandable (un code par entrée affichée sur la fiche, ou « pas de
   digicode ») ») ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   CE QU'IL Y AVAIT : UN champ « digicode » (un code pour tout l'immeuble, « pas de code » dans les commentaires), compté connu dès qu'un code de
   l'immeuble l'était — une autre entrée sans code n'était jamais demandée. DÉSORMAIS : une rubrique par entrée sans code sur la fiche (la porte de
   l'adresse, chaque bâtiment), un code OU « Pas de digicode » ; jamais à la place d'un code connu (écrit au « Valider », première valeur). */
/** La clé d'une entrée : `null` = la porte de l'adresse (`digicode_commun`) ; sinon la clé du bâtiment (`cleBatiment`), réduite à `[a-z0-9_]`. PUR. */
export function cleDigicodeEntree(batimentCle: string | null): string {
  if (batimentCle === null) return 'digicode_commun';
  const slug = batimentCle.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '').slice(0, 50);
  return slug === '' ? 'digicode_commun' : `digicode_b_${slug}`;
}
/** Une clé d'entrée lue : `{ batiment: null }` la porte de l'adresse ; `{ batiment: <slug> }` un bâtiment ; sinon `null`. PUR. */
export function lireCleDigicodeEntree(cle: string): { batiment: string | null } | null {
  if (!estCleDigicodeEntree(cle)) return null;
  return cle === 'digicode_commun' ? { batiment: null } : { batiment: cle.slice('digicode_b_'.length) };
}
/** Ce que la fiche sait d'une entrée (la porte de l'adresse, un bâtiment) : sa valeur EN VIGUEUR, les valeurs à arbitrer, un changement prévu. */
export interface EntreeDigicodeLue {
  digicode: boolean | null; code: string | null;
  etat?: { valeur: { digicode: boolean | null; code: string | null } | null; aArbitrer?: readonly unknown[]; aVenir?: readonly unknown[] };
}
/**
 * 🔴🔴 (Arno, 14/12/2026) LES ENTRÉES SANS CODE de la fiche du bien (la porte de l'adresse, puis chaque bâtiment qu'elle montre — ceux du registre de
 * l'adresse aussi) → leurs clés. Connue : un code, ou « pas de digicode ». Jamais demandée : une entrée À ARBITRER (des valeurs divergentes : l'agence
 * tranche) ou dont un changement est déjà prévu. PUR.
 */
export function clesDigicodesManquants(o: { commun: EntreeDigicodeLue; batiments: readonly (EntreeDigicodeLue & { cle: string })[]; connus?: readonly { cle: string }[] }): string[] {
  const inconnue = (x: EntreeDigicodeLue): boolean => {
    if ((x.etat?.aArbitrer?.length ?? 0) > 0 || (x.etat?.aVenir?.length ?? 0) > 0) return false;
    const v = x.etat !== undefined ? x.etat.valeur : { digicode: x.digicode, code: x.code };
    return v === null || (v.digicode !== false && (v.code ?? '').trim() === '');
  };
  const r: string[] = [];
  if (inconnue(o.commun)) r.push(cleDigicodeEntree(null));
  const vus = new Set<string>();
  for (const b of o.batiments) { vus.add(b.cle); if (inconnue(b)) r.push(cleDigicodeEntree(b.cle)); }
  for (const c of o.connus ?? []) if (!vus.has(c.cle)) { vus.add(c.cle); r.push(cleDigicodeEntree(c.cle)); }
  return [...new Set(r)];
}
/** L'intitulé d'un bâtiment d'après sa clé réduite (« a » → « A », « tour_nord » → « TOUR NORD »). PUR. */
export const libelleBatimentDeCle = (slug: string): string => slug.replace(/_/g, ' ').toLocaleUpperCase('fr-FR');
function descripteurDigicodeEntree(cle: string): DescripteurChamp | undefined {
  const e = lireCleDigicodeEntree(cle);
  if (e === null) return undefined;
  return { cle, libelle: e.batiment === null ? 'Digicode — porte d’entrée de l’immeuble' : `Digicode — bâtiment ${libelleBatimentDeCle(e.batiment)}`,
    bloc: 'situation', cible: 'bien', type: 'digicode', max: 15, aValiderToujours: true, envoyable: true,
    aide: 'Le code de cette porte ; s’il n’y en a pas, cochez « Pas de digicode ».',
    raison: 'Registre des digicodes de l’immeuble : à valider, première valeur de cette entrée (jamais à la place d’un code connu).' };
}

export function intituleAdresse(cle: string): string {
  const d = PAR_CLE.get(cle) ?? descripteurAnnexe(cle);
  if (d?.intitule) return d.intitule;
  if (cle === 'adresseResidence') return 'Adresse principale';
  if (cle === 'adresseLogement') return 'Logement loué';
  const annexe = /^adresseAnnexe_?([a-z]+)?$/i.exec(cle);
  if (annexe !== null) return annexe[1] ? `Annexe — ${TYPES_ANNEXE_INTITULE[annexe[1].toLowerCase()] ?? annexe[1]}` : 'Annexe';
  return d?.libelle ?? 'Adresse';
}
export const descripteur = (cle: string): DescripteurChamp | undefined => PAR_CLE.get(cle) ?? descripteurAnnexe(cle) ?? descripteurEntretien(cle) ?? descripteurDigicodeEntree(cle);
/** Les clés FIXES envoyables (une clé d'annexe l'est aussi : voir `estEnvoyable`). */
// 🔴🔴 (Arno, 15/12/2026) une rubrique RETIRÉE ne se demande plus (aucune nouvelle demande ne la porte)
export const CLES_ENVOYABLES: ReadonlySet<string> = new Set(CATALOGUE.filter((d) => d.envoyable && d.retiree !== true).map((d) => d.cle));
/** 🔴🔴 (Arno, 15/12/2026) les rubriques RETIRÉES : jamais montrées ni exigées, même par une demande d'avant qui les porte. PUR. */
export const estRetiree = (cle: string): boolean => PAR_CLE.get(cle)?.retiree === true;
/** Le libellé d'une rubrique hors de son bloc (historique du bien, journal) : une rubrique d'annexe dit de quelle annexe il s'agit. PUR. */
export function libelleComplet(cle: string): string {
  const a = lireCleAnnexe(cle);
  const d = descripteur(cle);
  return a !== null && d !== undefined ? `${intituleAnnexe(a.categorie)} : ${d.libelle}` : d?.libelle ?? cle;
}
export const estEnvoyable = (cle: string): boolean => CLES_ENVOYABLES.has(cle) || descripteurAnnexe(cle) !== undefined || descripteurEntretien(cle) !== undefined
  || descripteurDigicodeEntree(cle) !== undefined;

/** Les sous-champs d'une adresse (noms des champs du formulaire public : `<cle>_<partie>`). */
export const PARTIES_ADRESSE = ['voie', 'codePostal', 'commune'] as const;
export type AdresseSaisie = { voie: string; codePostal: string; commune: string };

/* ══ LA COMPLÉTUDE ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/** Ce qu'on sait du bien (valeurs de la fiche ou du formulaire, textes ou valeurs brutes ; vide = manquant). */
export interface EtatBien {
  famille: Famille | null;
  etage?: unknown; porte?: unknown; ascenseur?: unknown; typeLogement?: unknown; typeLocal?: unknown; parkingType?: unknown; parkingSituation?: unknown; meuble?: unknown;
  nombrePieces?: unknown; surfaceHabitableM2?: unknown; surfaceCarrezM2?: unknown; surfaceM2?: unknown; copropriete?: unknown; numLotCopro?: unknown;
  idFiscal?: unknown; syndic?: unknown; chargesCopro?: unknown; batiment?: unknown; escalier?: unknown; digicode?: unknown; precisionAcces?: unknown;
  surfaceExterieureM2?: unknown; derniereAg?: unknown; taxeFonciereMontant?: unknown; taxeFonciereAnnee?: unknown; epoqueConstruction?: unknown; chauffage?: unknown; dpeClasse?: unknown; dpeDate?: unknown;
  assurancePno?: unknown; pnoDateAnniversaire?: unknown; entretien?: unknown;
  /** 🔴 (14/12/2026) le n° de place d'un parking (la colonne « porte ») ; l'échéance du suivi annuel de la taxe foncière — ABSENTE (`undefined`) : non lue,
   *  rien n'en est compté (le formulaire « Nouveau bien » ne la porte pas) */
  numeroPlace?: unknown; tfEcheance?: unknown;
  /** 🔴 (14/12/2026) la PROCHAINE AGO officielle à venir (l'historique des AG) — lue pour la note du sélecteur ; jamais un manque (facultative) */
  agoProchaine?: unknown;
}
/** Ce qu'on sait du propriétaire. */
export interface EtatProprietaire { prenom?: unknown; adresse?: unknown; telephones: number; emails: number }

export const estVide = (v: unknown): boolean => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const ouiNonDe = (v: unknown): boolean | null => (v === true || v === 'oui' ? true : v === false || v === 'non' ? false : null);
/** 🔴 (15/12/2026) la copropriété du bien est « Non » : la dernière et la prochaine AGO sont sans objet (ni manque, ni proposable). PUR. */
export const coproprieteNon = (b: Pick<EtatBien, 'copropriete'>): boolean => ouiNonDe(b.copropriete) === false;

/**
 * Les clés du BIEN qui manquent, dans l'ordre du catalogue (envoyables ou non). PUR.
 * 🔴🔴 (Arno, 14/12/2026) CE QU'IL FAISAIT AVANT : une famille inconnue rendait AUCUN manque — un bien importé de WIPPIMMO (catégorie vide) passait
 * « complet » alors que toute sa fiche était vide. Désormais, sans famille : les champs communs à tous les biens (ceux sans famille réservée) ; la famille
 * vient aussi de l'import (`familleDuLotOuImport`, à la lecture).
 */
export function manquesBien(b: EtatBien): string[] {
  const famille = b.famille;
  const copro = ouiNonDe(b.copropriete);
  const pno = ouiNonDe(b.assurancePno);
  const r: string[] = [];
  for (const d of CATALOGUE) {
    if (d.cible !== 'bien') continue;
    if (d.familles !== undefined && (famille === null || !d.familles.includes(famille))) continue;
    // Les champs conditionnels : demandés tant que la condition n'est pas fausse (le propriétaire peut répondre aux deux d'un coup).
    // 🔴🔴 (Arno, 14/12/2026 : « AUCUN champ vide ne doit être ignoré ») CE QU'IL Y AVAIT : syndic, dernière AG et bâtiment n'étaient comptés qu'en
    //    copropriété CONFIRMÉE — une copropriété non renseignée les taisait. Désormais : tant que la copropriété n'est pas « Non ».
    if ((d.cle === 'numLotCopro' || d.cle === 'syndic' || d.cle === 'chargesCopro' || d.cle === 'derniereAg' || d.cle === 'batiment') && copro === false) continue;
    // « Paiement des charges » : la fiche le montre quelle que soit la copropriété (sa portée, `avecCharges`) — compté tant qu'elle n'est pas « Non » (une ligne
    //    de l'agence, jamais demandée) ; « Escalier » : retiré du formulaire depuis la 478, compté en copropriété confirmée seulement (comme avant)
    if (d.cle === 'escalier' && copro !== true) continue;
    if (d.cle === 'tfEcheance' && b.tfEcheance === undefined) continue;
    // 🔴🔴 (Arno, 14/12/2026) le décompte de charges : HORS FICHE DU BIEN — jamais un manque (il se demande à la main, quand une caution est à restituer)
    if (d.bloc === 'decompte') continue;
    if (d.cle === 'pnoDateAnniversaire' && pno === false) continue;
    if (d.cle === 'dpeDate' && b.dpeClasse === DPE_NON_SOUMIS) continue;
    // 🔴🔴 (Arno, 14/12/2026) le bloc « Assemblée générale (AGO) » remplace la « dernière AG » du bloc (D) : un seul endroit, jamais de doublon
    if (d.cle === 'derniereAg') continue;
    if (d.cle === 'agoDerniere' && copro === false) continue;
    // 🔴🔴 (Arno, 14/12/2026) « la prochaine AGO (si elle est connue) » — « Une prochaine AGO laissée vide n'empêche pas un « Retour complet » » :
    //    FACULTATIVE, jamais un manque (elle se propose et se coche à la main). CE QU'IL Y AVAIT : comptée manquante dès qu'elle était lue vide.
    if (d.cle === 'agoProchaine') continue;
    const v = d.cle === 'agoDerniere' ? b.derniereAg : (b as unknown as Record<string, unknown>)[d.cle];
    if (estVide(v)) r.push(d.cle);
  }
  return r;
}

/**
 * 🔴🔴 (Arno, 14/12/2026) LES INFORMATIONS PROPOSÉES MÊME QUAND LA FICHE LES A (« proposé même si la fiche a déjà une date d'AG, pour pouvoir le redemander
 * chaque année ») : la dernière et la prochaine AGO, tant que la copropriété n'est pas « Non ». « Demander toutes les informations » ne les coche que si elles
 * manquent ; la création d'une demande les accepte toujours. PUR.
 */
export function proposablesDuBien(b: Pick<EtatBien, 'copropriete'>, o: {
  /** 🔴 (Arno, 14/12/2026, (A)) le décompte exige son DOCUMENT : proposé seulement quand les pièces jointes sont en service (la 559) */ decompte?: boolean;
  /** 🔴🔴 (Arno, 15/12/2026) la copropriété a déjà sa date de clôture des comptes (512) : elle ne se demande pas */ clotureConnue?: boolean } = {}): string[] {
  // 🔴🔴 (Arno, 14/12/2026) + le décompte de charges annuel (la copropriété le valide en AGO) : proposé, jamais coché d'office
  if (ouiNonDe(b.copropriete) === false) return [];
  // 🔴🔴 (Arno, 15/12/2026) plus d'« exercice concerné » : la date de clôture des comptes, SEULEMENT si la copropriété ne l'a pas
  return ['agoDerniere', 'agoProchaine', ...(o.decompte === false ? [] : [...(o.clotureConnue === true ? [] : ['decompteCloture']), 'decompteAgo'])];
}

/** Les clés du PROPRIÉTAIRE qui manquent (prénom, adresse, téléphone, e-mail). PUR. */
export function manquesProprietaire(p: EtatProprietaire): string[] {
  const r: string[] = [];
  if (estVide(p.prenom)) r.push('prenom');
  if (estVide(p.adresse)) r.push('adresseResidence');
  if (p.telephones === 0) r.push('telephone');
  if (p.emails === 0) r.push('email');
  return r;
}

/** Une demande ne porte que des clés ENVOYABLES, connues, sans doublon — dans l'ordre du catalogue (celui du formulaire). PUR. */
export function clesDemandables(cles: readonly unknown[]): string[] {
  const voulues = new Set(cles.filter((c): c is string => typeof c === 'string' && estEnvoyable(c)));
  return ordonner([...voulues]);
}

/** L'ordre du formulaire : le catalogue fixe, les annexes (par repère, puis l'ordre de leurs champs) avant les caractéristiques complémentaires. PUR. */
export function ordonner(cles: readonly string[]): string[] {
  const rang = (c: string): [number, string, number] => {
    const a = lireCleAnnexe(c);
    if (a !== null) {
      const caract = CATALOGUE.findIndex((d) => d.bloc === 'caracteristiques');
      return [caract - 0.5, a.repere.padStart(16, '0'), CHAMPS_ANNEXE.indexOf(a.champ)];
    }
    // 🔴 (14/12/2026) le digicode d'une entrée : à la place du champ « digicode » (la porte de l'adresse, puis les bâtiments) ; la date d'un entretien : après
    //    « Entretien à prévoir » — CE QU'IL Y AVAIT : hors du catalogue, rangés en TÊTE de leur bloc
    const e = lireCleDigicodeEntree(c);
    if (e !== null) return [CATALOGUE.findIndex((d) => d.cle === 'digicode'), e.batiment ?? '', e.batiment === null ? 0 : 1];
    if (lireCleEntretien(c) !== null) return [CATALOGUE.findIndex((d) => d.cle === 'entretien') + 0.5, c, 0];
    return [CATALOGUE.findIndex((d) => d.cle === c), '', 0];
  };
  return [...new Set(cles)].sort((x, y) => {
    const [a1, a2, a3] = rang(x); const [b1, b2, b3] = rang(y);
    return a1 - b1 || a2.localeCompare(b2) || a3 - b3;
  });
}

/** Les manques d'UNE annexe (vide = complète). `copropriete` : celle du bien (Non : pas de n° de lot). PUR. */
export function manquesAnnexe(a: { repere: string | number; categorie: string; autreAdresse: boolean; adresse?: unknown; etage?: unknown; porte?: unknown;
  numLotCopro?: unknown; parkingType?: unknown; parkingSituation?: unknown }, copropriete: boolean | null): string[] {
  if (!(CATEGORIES_ANNEXE as readonly string[]).includes(a.categorie)) return [];
  const c = a.categorie as CategorieAnnexe;
  const r: string[] = [];
  if (a.autreAdresse && estVide(a.adresse)) r.push(cleAnnexe(a.repere, c, 'adresse'));
  if (estParkingAnnexe(c) && estVide(a.parkingSituation)) r.push(cleAnnexe(a.repere, c, 'parkingSituation'));
  if (estParkingAnnexe(c) && estVide(a.parkingType)) r.push(cleAnnexe(a.repere, c, 'parkingType'));
  if (estVide(a.etage)) r.push(cleAnnexe(a.repere, c, 'etage'));
  if (estVide(a.porte)) r.push(cleAnnexe(a.repere, c, 'porte'));
  if (copropriete !== false && estVide(a.numLotCopro)) r.push(cleAnnexe(a.repere, c, 'numLotCopro'));
  return r;
}

/* ══ LA VALIDATION STRICTE D'UNE RÉPONSE (page publique ; refaite par le code interne avant recopiage) ═══════════════════════════════════ */

export type ValeurNormalisee = string | number | boolean | AdresseSaisie;
export type IssueValidation =
  | { ok: true; valeurs: Record<string, ValeurNormalisee> }
  | { ok: false; raison: 'champ' | 'valeur' | 'taille'; cles: string[]; erreurs: Record<string, string> };

/** Un texte acceptable : pas de caractère de contrôle, pas de balise. */
const TEXTE_SUR = /^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]*$/;
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
/** La longueur brute au-delà de laquelle un champ est refusé d'office (avant toute autre lecture). */
export const LONGUEUR_BRUTE_MAX = 300;
export const COMMENTAIRE_MAX = 4000;

function dateValide(t: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m === null) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) && Number(m[1]) >= 1900 && Number(m[1]) <= 2100;
}

/** Une valeur d'un champ, déjà réduite à une chaîne non vide. Rend la valeur normalisée, ou le motif du refus. PUR. */
export function validerValeur(d: DescripteurChamp, brut: string, aujourdhui: string,
  /** 🔴 (Arno, 05/12/2026) un étage ou un digicode inhabituel, confirmé dans la modale (`<clé>_confirme` = « 1 ») */ confirme = false): { ok: true; valeur: ValeurNormalisee } | { ok: false; motif: string } {
  const t = brut.trim();
  // 🔴🔴 (Arno, 05/12/2026) l'étage (un nombre de −5 à 60 ou « RDC ») et le digicode (au moins un chiffre) : sinon, seulement CONFIRMÉ
  const sorte = sorteConfirmation(d.cle);
  if (sorte !== null && !confirme && t !== '' && aConfirmer(sorte, t)) return { ok: false, motif: motifConfirmationPage(sorte, t) };
  // un champ d'UNE ligne : ni tabulation ni retour à la ligne (audit du 05/12/2026 : ils remonteraient dans un en-tête de mail ailleurs)
  if (!TEXTE_SUR.test(t) || /[\t\r\n]/.test(t)) return { ok: false, motif: 'Caractères non autorisés.' };
  switch (d.type) {
    case 'liste':
    case 'ouiNon': {
      const o = (d.options ?? []).find((x) => x.valeur === t);
      if (o === undefined) return { ok: false, motif: 'Choisissez une valeur de la liste.' };
      return { ok: true, valeur: d.type === 'ouiNon' ? t === 'oui' : t };
    }
    case 'entier': {
      if (!/^\d{1,2}$/.test(t)) return { ok: false, motif: 'Un nombre entier de 1 à 50.' };
      const n = Number(t);
      return n >= 1 && n <= 50 ? { ok: true, valeur: n } : { ok: false, motif: 'Un nombre entier de 1 à 50.' };
    }
    case 'nombre': {
      // 🔴🔴 Arno (05/12/2026) — la lecture unique des surfaces (page du propriétaire, modale des compléments, serveur)
      const r = lireSurface(t);
      if (!r.ok) return { ok: false, motif: `${r.motif}.` };
      return r.valeur !== null && r.valeur > 0 ? { ok: true, valeur: r.valeur } : { ok: false, motif: 'Un nombre de m² positif.' };
    }
    case 'montant': {
      const s = t.replace(/[\s  €]/g, '').replace(',', '.');
      if (!/^\d{1,8}(\.\d{1,2})?$/.test(s)) return { ok: false, motif: 'Un montant en euros, par exemple 1 250,50.' };
      const n = Number(s);
      return n <= 10_000_000 ? { ok: true, valeur: n } : { ok: false, motif: 'Un montant de 10 000 000 € au plus.' };
    }
    case 'jourMois': {
      // 🔴🔴 (Arno, 15/12/2026) « 31/12 » (aussi 31.12, 31-12, 31 12 ou 3112) : un jour qui existe CHAQUE année dans ce mois (le 29/02 refusé, la règle de la 512)
      const a = lireJourMois(t);
      return a.ok ? { ok: true, valeur: a.valeur } : { ok: false, motif: a.motif };
    }
    case 'annee': {
      if (!/^\d{4}$/.test(t)) return { ok: false, motif: 'Une année sur 4 chiffres.' };
      const n = Number(t); const an = Number(aujourdhui.slice(0, 4));
      // 🔴 (14/12/2026) un décompte validé en AGO : un exercice déjà clos (l'année en cours au plus)
      if (d.cle === 'decompteExercice') return n >= 1990 && n <= an ? { ok: true, valeur: n } : { ok: false, motif: `Un exercice déjà clos : une année de 1990 à ${an}.` };
      return n >= 1990 && n <= an + 1 ? { ok: true, valeur: n } : { ok: false, motif: `Une année de 1990 à ${an + 1}.` };
    }
    case 'date': {
      if (!dateValide(t)) return { ok: false, motif: 'Une date valide.' };
      // 🔴 (Arno, 14/12/2026) le dernier entretien : une intervention passée (le module Entretiens refuse une date à venir)
      if ((d.cle === 'dpeDate' || d.cle === 'derniereAg' || d.cle === 'agoDerniere' || d.cle === 'decompteAgo' || lireCleEntretien(d.cle) !== null) && t > aujourdhui) return { ok: false, motif: 'La date ne peut pas être dans le futur.' };
      // 🔴 (14/12/2026) la prochaine AGO : une date à venir (aujourd'hui compris)
      if (d.cle === 'agoProchaine' && t < aujourdhui) return { ok: false, motif: 'La prochaine AGO est une date à venir : une AGO passée se donne comme dernière AGO.' };
      return { ok: true, valeur: t };
    }
    case 'email': {
      if (t.length > 254 || !EMAIL.test(t)) return { ok: false, motif: 'Une adresse e-mail valide.' };
      return { ok: true, valeur: t.toLowerCase() };
    }
    case 'telephone': {
      if (!/^[+0-9 ().-]{8,20}$/.test(t) || (t.match(/\d/g) ?? []).length < 8) return { ok: false, motif: 'Un numéro de téléphone valide.' };
      return { ok: true, valeur: t };
    }
    case 'digicode': {
      // 🔴 (14/12/2026) le code d'UNE entrée (« Pas de digicode » arrive par `<clé>_aucun`, lu par `validerReponse`)
      const code = t.replace(/\s+/g, '');
      if (!/^[A-Za-z0-9#*]{1,15}$/.test(code)) return { ok: false, motif: 'Le code : chiffres, lettres, # ou * (15 au plus).' };
      return { ok: true, valeur: code.toLocaleUpperCase('fr-FR') };
    }
    case 'equipements': {
      // « aucun », ou des équipements de la liste, séparés par des virgules (dans l'ordre de la liste, sans doublon)
      if (t === VALEUR_AUCUN) return { ok: true, valeur: VALEUR_AUCUN };
      const voulus = t.split(',').map((x) => x.trim()).filter((x) => x !== '');
      if (voulus.length === 0 || voulus.some((x) => !(d.options ?? []).some((o) => o.valeur === x))) return { ok: false, motif: 'Cochez des équipements de la liste, ou « Aucun ».' };
      return { ok: true, valeur: (d.options ?? []).filter((o) => voulus.includes(o.valeur)).map((o) => o.valeur).join(',') };
    }
    case 'texte': {
      if (t.length > (d.max ?? 100)) return { ok: false, motif: `${d.max ?? 100} caractères au plus.` };
      if (d.cle === 'digicode' && !/^[A-Za-z0-9#*]{1,15}$/.test(t.replace(/\s+/g, ''))) return { ok: false, motif: 'Le code : chiffres, lettres, # ou *.' };
      if (d.cle === 'idFiscal') return { ok: true, valeur: t.replace(/\s+/g, '') };
      if (d.cle === 'digicode' || d.cle === 'batiment' || d.cle === 'escalier') return { ok: true, valeur: (d.cle === 'digicode' ? t.replace(/\s+/g, '') : t).toLocaleUpperCase('fr-FR') };
      return { ok: true, valeur: t };
    }
    default:
      return { ok: false, motif: 'Champ inconnu.' };
  }
}

/**
 * La réponse du formulaire public (`champs` : nom → valeur, tels que reçus) contre la liste des clés DEMANDÉES. Tout nom qui n'est
 * pas un champ demandé (ou une partie d'adresse demandée) fait refuser la réponse ENTIÈRE (`raison: 'champ'`). Un champ laissé vide
 * est simplement absent. PUR.
 */
export function validerReponse(demandees: readonly string[], champs: Readonly<Record<string, string>>, aujourdhui: string): IssueValidation {
  const permis = new Set<string>();
  for (const c of demandees) {
    const d = descripteur(c);
    if (d === undefined || !d.envoyable) continue;
    // une adresse : ses trois parties et la SIGNATURE de la suggestion choisie (vérifiée par la page publique avant le dépôt)
    if (d.type === 'adresse') { for (const p of PARTIES_ADRESSE) permis.add(`${c}_${p}`); permis.add(`${c}_signature`); }
    // 🔴 (14/12/2026) le digicode d'une entrée : le code, et la case « Pas de digicode » ; les équipements : une case chacun, et « Aucun »
    else if (d.type === 'digicode') { permis.add(c); permis.add(`${c}${SUFFIXE_AUCUN}`); }
    else if (d.type === 'equipements') { for (const o of d.options ?? []) permis.add(`${c}_${o.valeur}`); permis.add(`${c}${SUFFIXE_AUCUN}`); }
    else permis.add(c);
    // 🔴 (Arno, 05/12/2026) la confirmation d'un étage ou d'un digicode inhabituel
    if (sorteConfirmation(c) !== null) permis.add(`${c}${SUFFIXE_CONFIRME}`);
  }
  const intrus = Object.keys(champs).filter((k) => !permis.has(k));
  if (intrus.length > 0) return { ok: false, raison: 'champ', cles: intrus.slice(0, 20), erreurs: {} };
  const trop = Object.entries(champs).filter(([, v]) => typeof v !== 'string' || v.length > LONGUEUR_BRUTE_MAX).map(([k]) => k);
  if (trop.length > 0) return { ok: false, raison: 'taille', cles: trop, erreurs: Object.fromEntries(trop.map((k) => [k, `${LONGUEUR_BRUTE_MAX} caractères au plus.`])) };

  const valeurs: Record<string, ValeurNormalisee> = {};
  const erreurs: Record<string, string> = {};
  for (const c of demandees) {
    const d = descripteur(c);
    if (d === undefined || !d.envoyable) continue;
    if (d.type === 'adresse') {
      const voie = (champs[`${c}_voie`] ?? '').trim();
      const cp = (champs[`${c}_codePostal`] ?? '').trim();
      const commune = (champs[`${c}_commune`] ?? '').trim();
      if (voie === '' && cp === '' && commune === '') continue;
      if (voie === '' || cp === '' || commune === '') { erreurs[c] = 'Indiquez la voie, le code postal et la commune.'; continue; }
      if (![voie, cp, commune].every((x) => TEXTE_SUR.test(x) && !/[\t\r\n]/.test(x))) { erreurs[c] = 'Caractères non autorisés.'; continue; }
      if (voie.length > 200 || commune.length > 100) { erreurs[c] = 'Adresse trop longue.'; continue; }
      if (!/^\d{5}$/.test(cp)) { erreurs[c] = 'Le code postal compte 5 chiffres.'; continue; }
      valeurs[c] = { voie, codePostal: cp, commune };
      continue;
    }
    if (d.type === 'digicode') {
      const aucun = champs[`${c}${SUFFIXE_AUCUN}`] === '1';
      const code = (champs[c] ?? '').trim();
      if (aucun && code !== '') { erreurs[c] = 'Indiquez le code, OU cochez « Pas de digicode » (pas les deux).'; continue; }
      if (aucun) { valeurs[c] = false; continue; }
      if (code === '') continue;
      const v = validerValeur(d, code, aujourdhui, champs[`${c}${SUFFIXE_CONFIRME}`] === '1');
      if (v.ok) valeurs[c] = v.valeur; else erreurs[c] = v.motif;
      continue;
    }
    if (d.type === 'equipements') {
      const aucun = champs[`${c}${SUFFIXE_AUCUN}`] === '1';
      const coches = (d.options ?? []).filter((o) => champs[`${c}_${o.valeur}`] === '1').map((o) => o.valeur);
      if (aucun && coches.length > 0) { erreurs[c] = 'Cochez des équipements, OU « Aucun » (pas les deux).'; continue; }
      if (!aucun && coches.length === 0) continue;
      valeurs[c] = aucun ? VALEUR_AUCUN : coches.join(',');
      continue;
    }
    const brut = champs[c];
    if (brut === undefined || brut.trim() === '') continue;
    const v = validerValeur(d, brut, aujourdhui, champs[`${c}${SUFFIXE_CONFIRME}`] === '1');
    if (v.ok) valeurs[c] = v.valeur; else erreurs[c] = v.motif;
  }
  // 🔴🔴 (Arno, 15/12/2026) l'« exercice concerné » est RETIRÉ : plus jamais exigé, ni contrôlé contre l'AGO (une ancienne page qui l'envoie encore : ignoré)
  delete valeurs.decompteExercice;
  delete erreurs.decompteExercice;
  // 🔴🔴 (Arno, 14/12/2026, (A)) le bloc du décompte : TOUT (la date de l'AGO, la date de clôture des comptes quand elle est demandée, et le document —
  //    contrôlé avec les fichiers) ou RIEN
  if (demandees.includes('decompteCloture') && demandees.includes('decompteAgo') && erreurs.decompteCloture === undefined && erreurs.decompteAgo === undefined) {
    const cl = valeurs.decompteCloture !== undefined; const ag = valeurs.decompteAgo !== undefined;
    if (cl && !ag) erreurs.decompteAgo = 'Indiquez aussi la date de l’AGO qui a validé ce décompte — ou laissez tout le bloc vide.';
    if (ag && !cl) erreurs.decompteCloture = 'Indiquez aussi la date de clôture des comptes de la copropriété — ou laissez tout le bloc vide.';
  }
  if (Object.keys(erreurs).length > 0) return { ok: false, raison: 'valeur', cles: Object.keys(erreurs), erreurs };
  return { ok: true, valeurs };
}

/** Un commentaire du propriétaire : texte libre, borné, sans caractère de contrôle (les sauts de ligne sont gardés). PUR. */
export function validerCommentaire(brut: unknown): { ok: true; texte: string | null } | { ok: false } {
  if (brut === undefined || brut === null) return { ok: true, texte: null };
  if (typeof brut !== 'string' || brut.length > COMMENTAIRE_MAX) return { ok: false };
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(brut)) return { ok: false };
  const t = brut.replace(/\r\n?/g, '\n').trim();
  return { ok: true, texte: t === '' ? null : t };
}

/** Les rubriques d'une demande, regroupées par bloc dans l'ordre du formulaire (le mail les liste, la page les montre). PUR. */
/** 🔴🔴 (Arno, 05/12/2026) L'ENCART UNIQUE du bien principal : son intitulé selon la famille (« Logement loué », « Local loué », « Parking loué »). PUR. */
export const BLOCS_BIEN_PRINCIPAL: readonly BlocComplement[] = ['situation', 'bien', 'copropriete'];
export const SOUS_TITRES_BIEN: Record<string, string> = { situation: 'Situation', bien: 'Description et surfaces', copropriete: 'Copropriété' };
export function titreBienPrincipal(famille: Famille | null | undefined): string {
  return famille === 'logement' ? 'Logement loué' : famille === 'local' ? 'Local loué' : famille === 'parking' ? 'Parking loué' : 'Le bien loué';
}
export interface GroupeRubriques {
  bloc: BlocComplement;
  /** 🔴 (05/12/2026) l'encart unique du bien principal : ses sous-groupes discrets (situation, description et surfaces, copropriété) */
  sousGroupes?: { bloc: BlocComplement; titre: string; champs: DescripteurChamp[] }[];
  /** unique : le bloc, ou « annexe_<repère> » (une annexe = un bloc) */
  groupe: string;
  titre: string;
  /** l'intitulé ROUGE du bloc (une annexe : « Annexe — Parking ») */
  intitule: string | null;
  champs: DescripteurChamp[];
}
/** Les rubriques regroupées par bloc dans l'ordre du formulaire ; chaque ANNEXE est son propre bloc (le mail les liste, la page et la modale les montrent). PUR. */
export function groupesRubriques(cles: readonly string[], o: { envoyablesSeulement?: boolean; famille?: Famille | null; separes?: boolean } = {}): GroupeRubriques[] {
  const voulues = ordonner(cles).filter((c) => descripteur(c) !== undefined && (o.envoyablesSeulement !== true || descripteur(c)!.envoyable));
  const r: GroupeRubriques[] = [];
  for (const b of BLOCS) {
    // 🔴🔴 (Arno, 05/12/2026) « Adresse et situation », « Le bien » et « Copropriété » : UN encart, « Logement loué » / « Local loué » / « Parking loué »
    if (o.separes !== true && BLOCS_BIEN_PRINCIPAL.includes(b.bloc)) {
      if (b.bloc !== BLOCS_BIEN_PRINCIPAL[0]) continue;
      const sousGroupes = BLOCS_BIEN_PRINCIPAL.map((x) => ({ bloc: x, titre: SOUS_TITRES_BIEN[x]!, champs: voulues.map((c) => descripteur(c)!).filter((d) => d.bloc === x) }))
        .filter((g) => g.champs.length > 0);
      if (sousGroupes.length > 0) {
        r.push({ bloc: 'bien', groupe: 'bien', titre: titreBienPrincipal(o.famille), intitule: null, champs: sousGroupes.flatMap((g) => g.champs), sousGroupes });
      }
      continue;
    }
    if (b.bloc !== 'annexe') {
      const champs = voulues.map((c) => descripteur(c)!).filter((d) => d.bloc === b.bloc);
      if (champs.length > 0) r.push({ bloc: b.bloc, groupe: b.bloc, titre: b.titre, intitule: null, champs });
      continue;
    }
    const parAnnexe = new Map<string, DescripteurChamp[]>();
    for (const c of voulues) {
      const a = lireCleAnnexe(c);
      if (a === null) continue;
      const k = `annexe_${a.repere}`;
      parAnnexe.set(k, [...(parAnnexe.get(k) ?? []), descripteur(c)!]);
    }
    // deux annexes de même sorte : numérotées (« Annexe — Parking 1 », « Annexe — Parking 2 »)
    const sortes = [...parAnnexe.values()].map((ch) => lireCleAnnexe(ch[0]!.cle)!.categorie);
    const vus = new Map<string, number>();
    for (const [groupe, champs] of parAnnexe) {
      const cat = lireCleAnnexe(champs[0]!.cle)!.categorie;
      const n = (vus.get(cat) ?? 0) + 1; vus.set(cat, n);
      const intitule = `${intituleAnnexe(cat)}${sortes.filter((x) => x === cat).length > 1 ? ` ${n}` : ''}`;
      r.push({ bloc: 'annexe', groupe, titre: intitule, intitule, champs });
    }
  }
  return r;
}
/** Les rubriques ENVOYABLES d'une demande, par bloc (le mail, la page). PUR. */
export function rubriquesParBloc(cles: readonly string[], famille?: Famille | null): GroupeRubriques[] {
  // 🔴🔴 (Arno, 15/12/2026) une rubrique RETIRÉE (l'« exercice concerné ») n'est plus posée, même par une demande d'avant qui la porte
  return groupesRubriques(cles.filter((c) => !estRetiree(c)), { envoyablesSeulement: true, famille });
}

/** Les champs d'un bloc en RANGÉES (Arno, 05/12/2026) : les champs d'une même rangée ensemble, sur leur ligne ; les autres, un par un. PUR. */
export function rangees(champs: readonly DescripteurChamp[]): { rangee: DescripteurChamp['rangee'] | null; titre: string | null; champs: DescripteurChamp[] }[] {
  const r: { rangee: DescripteurChamp['rangee'] | null; titre: string | null; champs: DescripteurChamp[] }[] = [];
  for (const d of champs) {
    const der = r[r.length - 1];
    if (d.rangee !== undefined && der !== undefined && der.rangee === d.rangee) der.champs.push(d);
    else r.push({ rangee: d.rangee ?? null, titre: d.rangee !== undefined ? TITRES_RANGEES[d.rangee] : null, champs: [d] });
  }
  return r;
}

/* ══ 🔴🔴 « CLASSER DÉFINITIVEMENT » : LES MOTIFS PROPOSÉS (Arno, 05/12/2026), dans cet ordre ; un seul choix ═══════════════════════════════════════ */
export const MOTIFS_CLASSEMENT = [
  'Informations déjà saisies dans la fiche du bien', 'Informations reçues par téléphone', 'Informations reçues par texto', 'Informations reçues par e-mail',
  'Le propriétaire ne souhaite pas répondre', 'Le bien n’est plus en gestion',
] as const;
export const AUTRE_MOTIF = 'Autre motif';
/** Le motif à enregistrer : un motif de la liste, ou « Autre motif : <texte> » (texte obligatoire, 300 car. au plus en tout) ; sinon `null`. PUR. */
export function motifClassementValide(brut: unknown): string | null {
  if (typeof brut !== 'string') return null;
  const t = brut.trim();
  if ((MOTIFS_CLASSEMENT as readonly string[]).includes(t)) return t;
  const m = /^Autre motif\s*:\s*([\s\S]+)$/.exec(t);
  if (m === null) return null;
  const texte = m[1]!.replace(/\s+/g, ' ').trim();
  return texte === '' || /[<>]/.test(texte) || `${AUTRE_MOTIF} : ${texte}`.length > 300 ? null : `${AUTRE_MOTIF} : ${texte}`;
}

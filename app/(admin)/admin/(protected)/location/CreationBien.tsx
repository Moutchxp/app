'use client';

import { PastilleBloc } from '../_composants/PastilleBloc'; // 🔴 (Arno, 29/11/2026, décision (a)) le rond gris « loc-num » devient la pastille partagée
import { adresseImmeuble } from '../../../../lib/gestion/syndics';
import { LIBELLE_CHARGES_COPRO_LIGNE } from '../../../../lib/location/conditionsEntree';
import type { IssueEnvoi } from '../../../../lib/gestion/digicodesEnvoi';
import { ListeChoix } from './ListeChoix';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ModaleIssue } from './ModaleIssue';
import { BoutonFaireDemande, MOT_FAIRE_DEMANDE_COMPLEMENT } from './BoutonFaireDemande';
import { causeDeLaReponse, explicationEchec, explicationEchecDe, type CauseEchec } from '../../../../lib/location/issueEnregistrement';
import { API, CSS_ANNEXE_CARTE, CSS_LOCATION_CREATION, CSS_LOCATION_ECRANS, EnTeteLocation, EtatLecture, journaliserEchecPage, liste, phraseMail, useLecture } from './commun';
// 🔴🔴 (Arno, 17/12/2026, 2e lot) une clé par clic pour « Enregistrer le bien » (le mail du nouveau mandat) et le changement de digicode, et leur reprise
import { envoyerGesteMail, LignesGesteReprise, useGesteAvecReprise, type AvecReprise } from './GesteAvecReprise';
import { nouvelleCleGeste } from '../../../../lib/gestion/gesteIdempotent';
import { MOTIF_ARRET_REPRISE, requeteAvecReprise } from '../../../../lib/gestion/gesteReprise';
import { LigneManques } from './LigneManques';
import { CSS_CHAMP_ADRESSE } from '../gestion/ChampAdresseBan';
import { AdresseBien, CSS_ADRESSE_BIEN } from './AdresseBien';
import { PropositionRattachement } from './PropositionRattachement';
import { FenetreCarte } from '../gestion/CartesPersonnes';
import { TITRE_SANS_NUMERO_PERSONNE, texteSansNumeroPersonne } from '../../../../lib/gestion/adresseSaisie';
import { adresseBienEnLigne, adresseBienTouchee, metaAdresseBien, MOTIF_ADRESSE_BIEN_A_CHOISIR, refusAdresseBienEcran, sansNumeroAConfirmer, type AdresseBienSaisie } from '../../../../lib/location/adresseBienSaisie';
import { ChampCodeDigicode, CSS_CHAMP_CODE_DIGICODE, ChoixBatimentCopro, DigicodesBien, digicodesBienEnvoi, digicodesBienLisibles, motValeur, reporterSaisieBien, saisieDigicodesBien, type DigicodesAdresseSaisis, type DigicodesPourBienLu, choixDigicodeEffectif, codesConnusDuBien, envoiSelonChoixDigicode, useRetraitsBatiment } from '../gestion/DigicodesCopropriete';
import {
  AVERTISSEMENT_ID_FISCAL, CHAUFFAGES, DPE_NON_SOUMIS, idFiscalInhabituel, EPOQUES_CONSTRUCTION, FAMILLES, LIBELLE_FAMILLE, LIBELLE_SITUATION_PARKING, LIBELLE_TYPE_LOCAL,
  LIBELLE_TYPE_LOGEMENT, LIBELLE_TYPE_PARKING, manquesDuBien, manquesFormulaireBien, NOM_FAMILLE, SITUATIONS_PARKING, TYPES_LOCAL, TYPES_LOGEMENT, TYPES_PARKING,
  LIBELLE_CHARGES_COPRO, manqueBloquant, type ChargesCopro, type Famille, type SituationParking, type TypeLocal, type TypeLogement, type TypeParking,
} from '../../../../lib/location/bienComplet';
import { verifierChampsBien, type Categorie } from '../../../../lib/location/locationBien';
import type { ResultatPortefeuille } from '../../../../lib/location/recherchePortefeuille';
import { CSS_CARTES, type ChampsSaisis } from '../gestion/CartesPersonnes';
import { lireContactsEnAttente, oublierContactsEnAttente } from './contactsEnAttente';
import { CartesDuBloc, CSS_RATTACHEMENT, PanneauQuiRattacher } from './RattachementProprietaires';
// 🔴🔴 (Arno, 13/12/2026) « Nouveau bien » : le copropriétaire non client, ajouté sur place (« + Ajouter »), créé avec le bien
import { CarteAjoutCopro, CarteCoproSaisi, CSS_NOUVEAU_COPRO, lireFichesComparees, type NouveauCopro } from './CarteNouveauCoproprietaire';
import { ModaleDoublonProprietaire } from './ModaleDoublonProprietaire';
import type { FicheComparee } from '../../../../lib/location/doublonProprietaire';
import { corpsOrigineProprietaire } from './ChoixOrigineProprietaire';
import { MOTIF_COPRO_EN_COURS } from '../../../../lib/location/coproprietaireNouveau';
import { LIBELLE_AG } from '../../../../lib/location/immeubleAg';
import { ChampFleches, CSS_CHAMP_FLECHES } from './ChampFleches';
import { useConfirmationsSaisie, type SaisieAConfirmer } from './ConfirmationSaisie';
import { digicodesToutEnLettres, etageInhabituel, SUFFIXE_CONFIRME } from '../../../../lib/location/saisiesAConfirmer';
import { BlocEntretien, ChampPeriodicite, CSS_ENTRETIEN, ENTRETIEN_VIDE, versEnvoiEntretien, versSaisieEntretien, type SaisieEntretien } from './EntretienBien';

import { quinzeOctobreProchain } from '../../../../lib/suivis/configSuivis';
import { BlocTaxeFonciere, CSS_TAXE_FONCIERE, MOTIF_ANNEE_A_CONFIRMER, SAISIE_TF_VIDE, anneeTfAConfirmer, enregistrerTf, refusSaisieTf, saisieInitialeTf, saisieTfChangee, useLectureTf, type SaisieTf } from './BlocTaxeFonciere';
import { derniereTf, jourDeLEcran, lireMontantTf, montantTfFr } from '../../../../lib/location/taxeFonciere';
export { quinzeOctobreProchain };
import { CSS_ZONE_AUTO, ZoneAuto } from './ZoneAuto';
import { aujourdhuiParis } from '../../../../lib/location/reglagesDpe';
import { BlocDpe, CSS_DPE_PNO } from './BlocDpe';
import { resumeAnnexe } from '../../../../lib/location/annexeLocation';
import { BadgeCarte } from './SaisieCartes';
import { ajouterContacts, ajouterProprietaires, type ContactProprietaire, type PersonneProprietaire } from '../../../../lib/location/rattachementProprietaires';
import { BlocSyndic, type SyndicChoisi } from './BlocSyndicBien';
import { syndicDuBienAffiche } from '../../../../lib/location/syndicLocation';
import { CSS_FETE } from './FeteOui';
import { QuestionEnGestion } from './QuestionEnGestion';
import { LignesMandat } from './LignesMandat';
import type { SaisieTauxGestion } from './ChampsTauxGestion';
import type { BaseHonoraires } from '../../../../lib/gestion/honorairesGestion';
import { mentionOrigineTaux, motTauxGestion, TAUX_GESTION_REPLI, tauxChange, tauxPourSaisie, verifierTauxSaisi } from '../../../../lib/location/tauxGestionBien';
// 🔴 Arno (26/10/2026, 430) — « Le bien est-il loué au moment de la prise en gestion ? » et l'enchaînement vers le locataire en place.
import { CSS_RENTRE_OCCUPE, QuestionRentreOccupe } from './QuestionRentreOccupe';
import { EXPLICATION_DATE_MANDAT_OCCUPE, lienLocataireEnPlace, manquesRentreOccupe } from '../../../../lib/location/rentreOccupe';
// 🔴🔴 (Arno, 13/12/2026) le mandat de gestion d'un bien en gestion : son N° et sa date de signature, obligatoires (la seule date du mandat)
import { manquesMandatGestion, refusMandatGestion } from '../../../../lib/location/mandatBien';
import { LIBELLE_MANDAT, libelleMandat, type Mandat, type SorteMandat } from '../../../../lib/location/mandatBien';
import { LIBELLE_OUI_NON, OUI_NON, Pilules, versOuiNon } from './Pilules';
import { BlocStatutModification } from './StatutModification';
import { annoncerBienModifie, useAvertissementSortie, type ImportBien } from '../gestion/EditionEncart';
import { contactsSyndicEnTexte, entretiensEnTexte, LIBELLE_CATEGORIE, type ValeursEncart } from '../../../../lib/location/encartBien';
import { changementsFiche, refusFiche, titreAnnexeSaisie, type ChangementFiche, type SaisieFiche, type TransitionSaisie } from '../../../../lib/location/ficheBienEntiere';
import type { LectureFiche } from '../../../../lib/location/ficheBienEntiereRepo';
import { LIBELLE_DESTINATION } from '../../../../lib/gestion/statutBien';
import { ORDRE_BOUTONS_CHARGES } from '../../../../lib/location/chargesDesLots';
import { ChampNombre } from './ChampNombre';
import { AgDuBien } from '../gestion/AgCopropriete';
import { dateFr as dateFrAg, SIGLE_NATURE_AG, type SaisiePv } from '../../../../lib/location/agCopropriete';
import { CHAMPS_DU_CHEMIN, champsRemplisDuChemin, messageEffacement, restreindreAuChemin, viderHorsChemin, type FamilleBien } from '../../../../lib/location/cheminsBien';
// 🔴🔴 (Arno, 05/12/2026) « Demande de compléments au propriétaire » : la modale remplace « Il manque des informations »
import { LIBELLE_PORTE, lireCleAnnexe, manquesAnnexe, manquesBien as manquesBienComplement, proposablesDuBien, titreBienPrincipal } from '../../../../lib/location/complement/catalogue';
import { ModaleComplement, type ProprietaireModale, type ResultatModale } from './ModaleComplement';
import { Libelle } from './ChampsComplement';
import { SaisieClavier } from '../_composants/SaisieClavier';
import { clavierDuChamp } from '../../../../lib/location/claviers';
import { chargerInfoComplement, phraseEnvoi, proprietairesDesCartes, suiteComplement, type InfoComplement } from './complementFormulaire';

/**
 * ══ 🔴🔴 TUILE LOCATION — « AJOUTER UN NOUVEAU BIEN » (/admin/location/nouveau-bien), Arno, 17/10/2026 ══════════════════
 *
 * « Juste au-dessus du formulaire, une ligne de recherche qui ne cherche QUE parmi les propriétaires (nom, prénom,
 * téléphone, e-mail, et adresse postale des biens en gestion de notre portefeuille — aucune autre adresse). Choisir un
 * résultat rattache le bien à ce propriétaire (plusieurs possibles). Si on arrive depuis “Créer un nouveau propriétaire”,
 * les propriétaires sont déjà là, modifiables. »
 * 🔴 Arno, 18/10/2026 : choisir un résultat ouvre, juste en dessous, « Qui rattacher à ce bien ? » (la personne cherchée,
 * les personnes propriétaires liées, leurs contacts — `RattachementProprietaires.tsx`) ; les cartes retenues s'affichent en
 * bas du bloc 1, en lecture seule. Seules les personnes cochées deviennent propriétaires du bien.
 * « Formulaire complet, logique ENTONNOIR (du plus général / important au détail), en sections titrées » : Propriétaire(s)
 * · Adresse et situation du bien loué · Le bien · Copropriété · Annexes · Caractéristiques complémentaires · Commentaires.
 * Bouton « Enregistrer le bien » toujours accessible (en bas et collant). La règle est celle de `bienComplet.ts`, la même
 * que le serveur.
 *
 * ══ FAMILLE DE BIEN (Arno, 17/10/2026) ══════════════════════════════════════════════════════════════════════════════════
 * En tête du bloc « Le bien » : « Logement » · « Un local » · « Parking nu » — tant qu'aucun n'est choisi, les champs du
 * bloc ne s'affichent pas. Un parking nu n'a ni annexes ni caractéristiques complémentaires ; les titres et phrases
 * s'adaptent, l'ordre en entonnoir ne change pas. Ascenseur et digicode pour toutes les familles ; annexes « parking » avec
 * les options du parking ; chaque annexe « Même adresse » (par défaut) ou « Autre adresse ».
 *
 * ══ « BIEN EN GESTION ? » (Arno, 20/10/2026) ════════════════════════════════════════════════════════════════════════════
 * « Ce bien n'est pas forcément en gestion : chaque bien doit porter son propre statut. » Dernier bloc, après
 * « Commentaires » : le MÊME bloc que « Propriétaire(s) en gestion ? » (`QuestionEnGestion`), réponse OBLIGATOIRE (elle
 * entre dans « Reste à renseigner » et bloque « Enregistrer le bien »). Le statut est porté par le BIEN (migration 390). En
 * continuité de « Créer un nouveau propriétaire », la question n'est pas reposée : le bien prend la réponse donnée pour
 * ses propriétaires juste au-dessus.
 */
interface Annexe {
  cle: number; categorie: Categorie; etage: string; numLotCopro: string; porte: string;
  /** Le nom d'une annexe « Autre » (Cellier, Grenier, Local vélo) — obligatoire pour elle (Arno, 18/10/2026). */
  nomAnnexe: string;
  /** Arno, 18/10/2026 — l'annotation libre ; « Détachée » (louable séparément) ; carte repliée ; suppression à confirmer. */
  annotation: string; detachee: boolean; fermee: boolean; aConfirmer: boolean;
  parkingSituation: SituationParking | null; parkingType: TypeParking | null;
  autreAdresse: boolean; adresse: string; codePostal: string; commune: string; adresseVerifiee: boolean;
  /** 🔴 (Arno, 17/11/2026, « Adresses uniformisées », lot 3) la nature de l'« Autre adresse » (« hors liste » confirmée) et la confirmation « sans numéro » ;
   *  l'adresse lue (une annexe existante) : une adresse non touchée n'est ni revérifiée ni requalifiée */
  adresseNature: 'liste' | 'hors_liste' | null; horsListeConfirme: boolean; sansNumeroConfirme: boolean;
  adresseLue?: { adresse: string; codePostal: string; commune: string; nature: 'liste' | 'hors_liste' | null };
  /** « Modifier » la fiche (Arno, 23/10/2026) : l'annexe EXISTANTE (son identifiant), à sortir du portefeuille, et si son adresse se modifie. */
  id?: number | null; sortir?: boolean; adresseModifiable?: boolean;
}

const VIDE = {
  adresse: '', codePostal: '', commune: '', batiment: '', escalier: '', etage: '', porte: '', precisionAcces: '', digicodeCode: '',
  nombrePieces: '', surfaceHabitableM2: '', surfaceCarrezM2: '', surfaceExterieureM2: '', surfaceM2: '',
  numLotCopro: '', syndicId: '', epoqueConstruction: '', chauffage: '', dpeClasse: '', dpeDate: '', commentaire: '', derniereAg: '',
  pnoDateAnniversaire: '', idFiscal: '',
  // 🔴 (Arno, 01/12/2026, 22h52, migration 538) la périodicité de la PNO ; la taxe foncière (date anniversaire, périodicité) — 12 mois par défaut
  pnoPeriodicite: '12', tfDateAnniversaire: '', tfPeriodicite: '12',
};
type Champ = keyof typeof VIDE;

const LIBELLE_ANNEXE: Record<string, string> = { cave: 'Cave', parking: 'Parking', box: 'Box', autre: 'Autre annexe' };
const estParking = (c: Categorie): boolean => c === 'parking' || c === 'box';


/**
 * ══ « CRÉER UN NOUVEAU PROPRIÉTAIRE » → LE BIEN DANS LA CONTINUITÉ (Arno, 18/10/2026) ══════════════════════════════════
 * « Afficher JUSTE EN DESSOUS, sur la même page, exactement le même formulaire (mêmes blocs, mêmes composants, aucune
 * copie), SANS le bloc “Propriétaire(s)” : les propriétaires et contacts qu'on vient de créer sont rattachés d'office (rappel
 * en lecture seule en tête). Numérotation qui démarre à “Le bien”. Un seul enregistrement final crée les fiches puis le
 * bien (si le bien échoue, les fiches déjà créées restent et le message le dit). »
 */
export interface Continuite {
  /** Le rappel, en lecture seule : les propriétaires et les contacts saisis à l'écran. */
  proprietaires: { nom: string }[];
  contacts: ChampsSaisis[];
  /**
   * 🔴🔴 Arno (18/11/2026, « Mandat par bien », 3) — les fiches à créer (cartes, fiches retenues, origine) : envoyées AVEC le bien, en UN seul
   * enregistrement (« tout ou rien ») ; plus de statut « en gestion » du propriétaire : « Bien en gestion ? » et son mandat se posent ici, comme
   * dans « Nouveau bien ».
   */
  proprietairesACreer: { cartes: unknown[]; existants: number[]; origine: unknown };
  /** Ce qui empêche encore d'enregistrer, dit par l'écran du dessus (une carte encore ouverte, aucune carte client, l'origine) ; `null` : rien. */
  empeche?: string | null;
}

/**
 * ══ 🔴🔴 « MODIFIER » LA FICHE DU BIEN : CE MÊME FORMULAIRE, PRÉ-REMPLI (Arno, 23/10/2026) ═════════════════════════════════════════════
 *
 * « UN seul “Modifier” qui ouvre l'intégralité du formulaire “Nouveau bien”, pré-rempli avec toutes les valeurs existantes (adresse,
 * famille, caractéristiques, situation et accès, annexes, copropriété & ID fiscal, DPE, statut et mandat, commentaire…), avec Annuler /
 * Valider, modale de contre-validation et confirmation habituelles. » Le MÊME composant dans la Gestion et dans la Location
 * (`ModifierFicheBien.tsx`). En modification :
 *   · pas de bloc « Propriétaire(s) » (rappel en lecture seule) ; « Bien en gestion ? » devient « Statut du bien » : le statut actuel et
 *     les SEULES transitions permises (`StatutModification.tsx`) ;
 *   · l'adresse d'un bien importé (tenue par WIPPIMMO) est montrée, non modifiable ; une annexe existante garde sa catégorie et son
 *     choix « même / autre adresse » ; « Supprimer » une annexe existante la SORT du portefeuille à la validation (rien n'est effacé) ;
 *   · rien n'est exigé au-delà de ce que le serveur refuserait (une fiche existante n'est jamais bloquée par les obligatoires de la
 *     création) ; « Valider les modifications » montre « Champ : ancienne valeur → nouvelle valeur » (et ce que le statut fera du
 *     dossier Drive) avant d'enregistrer ;
 *   · une empreinte différente en base (`versionDistante`, relue toutes les quelques secondes) : « Ce bien a été modifié par ailleurs —
 *     recharger ? » ; le serveur refuse aussi d'écrire sur une version dépassée.
 */
export interface ModificationBien {
  lotId: number;
  lecture: LectureFiche;
  versionDistante: string | null;
  /** Les valeurs de l'import WIPPIMMO affichées par l'encart quand la Location est vide : DITES, jamais recopiées. */
  importe?: ImportBien;
  onFermer: () => void;
  /** Après « ✓ Modifications enregistrées », fermée : la fiche se relit et le formulaire se referme. */
  onEnregistre: () => void;
  /** « Recharger » : relire la fiche (la saisie en cours est abandonnée). */
  onRecharger: () => void;
  /** Le lien « ← … » de l'en-tête : la fiche du bien d'où l'on vient (Gestion ou Location). */
  retour: { href: string; mot: string };
  /**
   * Arno (24/10/2026) — le formulaire ouvert DANS UNE MODALE (« Caractéristiques du bien loué » de « Nouveau locataire ») : le lien de
   * l'en-tête referme la modale (comme « Annuler », avec la question si la saisie a changé) au lieu de quitter la page.
   */
  dansModale?: boolean;
  /**
   * 🔴 Arno (25/10/2026, 425) — un bloc AJOUTÉ sous « Statut du bien » par l'hôte (le bloc 9 « Origine du contact », seulement depuis le
   * Suivi du mois), avec son numéro ; il a son propre enregistrement, indépendant du formulaire du bien.
   */
  blocApres?: (numero: number) => React.ReactNode;
  /**
   * Les appels de la FICHE COMMUNE (la route de la Gestion, gardée par `perm_gestion`), fournis par l'hôte : ce formulaire de la
   * Location ne parle qu'à sa propre route (garde `locationBien.test.ts`).
   */
  enregistrer: (saisie: SaisieFiche & { confirmeOccupation?: boolean; mandatBien?: { sorte: SorteMandat; numero: string; signeLe: string } | null; confirmeMandat?: boolean }) => Promise<{ statut: number | null; corps: { etat?: string; motif?: string; message?: string; erreur?: string;
    data?: { changements?: ChangementFiche[]; notes?: string[] } } }>;
  /** Combien de locations en cours une annexe a (l'avertissement avant de la sortir du portefeuille). */
  occupationsDe: (annexeId: number) => Promise<number>;
  /**
   * 🔴 Arno (24/10/2026) — depuis « Suivi du mois » : QUI a modifié la fiche et QUAND (« modifiée par X le … à HH:MM, rechargez »),
   * dit dans le bandeau et la fenêtre du conflit ; et « Enregistrer les modifications » inactif tant que rien n'a changé. Absents :
   * l'écran d'avant, inchangé.
   */
  detailConflit?: string | null;
  desactiverSansChangement?: boolean;
  /** 🔴🔴 (Arno, 05/12/2026) ouvert depuis la tuile LOCATION : la modale « Il manque des informations » (demande de compléments au propriétaire)
   *  remplace le refus des obligations. Absent (la Gestion) : l'écran d'avant, inchangé. */
  complement?: boolean;
  /**
   * 🔴🔴 (Arno, 14/12/2026) « Faire une demande de complément propriétaire » sous le titre « Modifier le bien » : l'hôte (la PAGE, jamais la modale) tient
   * la fenêtre du sélecteur — elle survit au rechargement du formulaire. Absent : aucun bouton (l'écran d'avant).
   */
  demandeComplement?: { ouvrir: () => void; ouvert: boolean };
}

const ouiNonDe = (v: string): boolean | null => (v === 'oui' ? true : v === 'non' ? false : null);
const enOuiNon = (v: boolean | null): string => (v === true ? 'oui' : v === false ? 'non' : '');

/** L'état du formulaire, rempli depuis la fiche lue (une seule source). */
/** Le syndic affiché d'un bien (`syndicDuBienAffiche`), sous la forme du bloc « Syndic » de « Modifier » : aucun contact désigné, rien à ajouter. */
function syndicChoisiDe(s: { id: number; nom: string; ville: string | null; deLaCopropriete?: true } | null): SyndicChoisi | null {
  return s === null ? null : { id: s.id, nom: s.nom, ville: s.ville, contactsIds: [], nouveauxContacts: [], ...(s.deLaCopropriete === true ? { deLaCopropriete: true } : {}) };
}

function etatDepuisLecture(l: LectureFiche) {
  const v = l.encart.valeurs;
  const b: typeof VIDE = {
    adresse: v.adresse, codePostal: v.codePostal, commune: v.commune, batiment: v.batiment, escalier: v.escalier, etage: v.etage, porte: v.porte,
    precisionAcces: v.precisionAcces, digicodeCode: v.digicodeCode, nombrePieces: v.nombrePieces, surfaceHabitableM2: v.surfaceHabitableM2,
    surfaceCarrezM2: v.surfaceCarrezM2, surfaceExterieureM2: v.surfaceExterieureM2, surfaceM2: v.surfaceM2, numLotCopro: v.numLotCopro, syndicId: v.syndicId,
    epoqueConstruction: v.epoqueConstruction, chauffage: v.chauffage, dpeClasse: v.dpeClasse, dpeDate: v.dpeDate, commentaire: v.commentaire,
    derniereAg: v.derniereAg, pnoDateAnniversaire: v.pnoDateAnniversaire, idFiscal: v.idFiscal,
    pnoPeriodicite: v.pnoPeriodicite || '12', tfDateAnniversaire: v.tfDateAnniversaire, tfPeriodicite: v.tfPeriodicite || '12',
  };
  const entretiens = (() => { try { return JSON.parse(v.entretiens || '[]') as { sorte: 'chaudiere' | 'ramonage' | 'autre'; nom: string | null; dateAnniversaire: string | null; periodiciteMois?: number }[]; } catch { return []; } })();
  return {
    b, famille: l.encart.famille, type: (v.typeLogement || null) as TypeLogement | null, typeLocal: (v.typeLocal || null) as TypeLocal | null,
    parkingSituation: (v.parkingSituation || null) as SituationParking | null, parkingType: (v.parkingType || null) as TypeParking | null,
    meuble: ouiNonDe(v.meuble), ascenseur: ouiNonDe(v.ascenseur), digicode: ouiNonDe(v.digicode),
    // 🔴🔴 (Arno, 14/12/2026, (D)) « une seule source » : le syndic du bien ; à défaut, celui de sa COPROPRIÉTÉ (celui que montre la fiche), repris sans écriture
    //    — LA règle commune (`syndicDuBienAffiche`), la même que le résumé de la fiche
    syndic: syndicChoisiDe(syndicDuBienAffiche(v.syndicId !== '' ? { id: Number(v.syndicId), nom: v.syndicNom, ville: null } : null, l.syndicCopropriete ?? null)),
    assurancePno: ouiNonDe(v.assurancePno), chargesCopro: (v.chargesCopro || null) as ChargesCopro | null, copropriete: ouiNonDe(v.copropriete),
    entretien: versSaisieEntretien(ouiNonDe(v.entretienAPrevoir), entretiens),
    annexes: l.annexes.map((a): Annexe => ({
      cle: a.id, id: a.id, categorie: a.categorie, etage: a.etage, numLotCopro: a.numLotCopro, porte: a.porte, nomAnnexe: a.nomAnnexe, annotation: a.annotation,
      detachee: a.detachee, fermee: true, aConfirmer: false, parkingSituation: (a.parkingSituation || null) as SituationParking | null,
      parkingType: (a.parkingType || null) as TypeParking | null, autreAdresse: a.autreAdresse, adresse: a.adresse, codePostal: a.codePostal, commune: a.commune,
      adresseVerifiee: true, adresseModifiable: a.adresseModifiable, sortir: false,
      adresseNature: a.adresseNature ?? null, horsListeConfirme: false, sansNumeroConfirme: false,
      adresseLue: { adresse: a.adresse, codePostal: a.codePostal, commune: a.commune, nature: a.adresseNature ?? null },
    })),
  };
}

export function CreationBien({ proprietairesInitiaux, continuite, modification, peutModifierSyndic = false }: { proprietairesInitiaux: number[]; continuite?: Continuite; modification?: ModificationBien;
  /** 🔴 (Arno, 29/11/2026, 16h49, point 3) la fiche du syndic ouverte en fenêtre propose « Modifier » (droit Gestion ; « Modifier le bien » l'exige déjà) */
  peutModifierSyndic?: boolean }) {
  const [init] = useState(() => (modification === undefined ? null : etatDepuisLecture(modification.lecture)));
  const [proprietaires, setProprietaires] = useState<PersonneProprietaire[]>([]);
  /** Les contacts EXISTANTS de la Gestion cochés dans « Qui rattacher à ce bien ? ». */
  const [contactsExistants, setContactsExistants] = useState<ContactProprietaire[]>([]);
  /** Le résultat de la recherche dont le panneau « Qui rattacher à ce bien ? » est ouvert. */
  const [enChoix, setEnChoix] = useState<number | null>(null);
  /**
   * 🔴🔴 (Arno, 13/12/2026) « Nouveau bien » — LES COPROPRIÉTAIRES NON CLIENTS ajoutés sur place : « il faut pouvoir ajouter manuellement un nouveau
   * propriétaire dès cet écran ». Validés sur la page (rien n'est créé avant « Enregistrer ») ; la carte « + Ajouter » déployée, ou repliée.
   */
  const [nouveauxCopro, setNouveauxCopro] = useState<NouveauCopro[]>([]);
  const [ajoutCopro, setAjoutCopro] = useState(false);
  const cleCopro = useRef(0);
  /** 🔴🔴 (Arno, 13/12/2026) « Ce propriétaire existe peut-être déjà », vu par le SERVEUR à l'enregistrement : le copropriétaire concerné et les fiches. */
  const [doublonServeur, setDoublonServeur] = useState<{ cle: number; fiches: FicheComparee[] } | null>(null);
  /**
   * 🔴🔴 (Arno, 13/12/2026) « Rattacher le propriétaire existant » : la fiche trouvée devient une carte propriétaire comme une autre (la carte du moteur de
   * recherche, `cartesProprietaires`) ; faux si elle ne peut pas l'être d'ici (hors portefeuille) — la saisie n'est alors pas abandonnée. Rien n'est fusionné.
   */
  const rattacherFicheExistante = async (f: FicheComparee): Promise<boolean> => {
    try {
      const d = await (await fetch(`${API}?cartesProprietaires=${f.id}`, { cache: 'no-store' })).json() as { etat?: string; data?: PersonneProprietaire[] };
      const cartes = d.etat === 'ok' && Array.isArray(d.data) ? d.data : [];
      if (cartes.length === 0) return false;
      setProprietaires((l) => ajouterProprietaires(l, cartes));
      return true;
    } catch { return false; }
  };
  const [texte, setTexte] = useState('');
  const [terme, setTerme] = useState('');
  const [b, setB] = useState(init?.b ?? VIDE);
  const [famille, setFamille] = useState<Famille | null>(init?.famille ?? null);
  const [type, setType] = useState<TypeLogement | null>(init?.type ?? null);
  const [typeLocal, setTypeLocal] = useState<TypeLocal | null>(init?.typeLocal ?? null);
  const [parkingSituation, setParkingSituation] = useState<SituationParking | null>(init?.parkingSituation ?? null);
  const [parkingType, setParkingType] = useState<TypeParking | null>(init?.parkingType ?? null);
  const [meuble, setMeuble] = useState<boolean | null>(init?.meuble ?? null);
  const [ascenseur, setAscenseur] = useState<boolean | null>(init?.ascenseur ?? null);
  const [digicode, setDigicode] = useState<boolean | null>(init?.digicode ?? null);
  /* 🔴🔴 (Arno, 17/11/2026, « Adresses uniformisées », lot 3) l'adresse du bien : ses trois champs restent dans `b` (la copropriété, les digicodes connus,
     les PV d'AG et le syndic s'en nourrissent, comme avant) ; ici, le choix dans la liste, la nature et les confirmations. Une adresse lue est réputée choisie. */
  const [adrEtat, setAdrEtat] = useState<Omit<AdresseBienSaisie, 'adresse' | 'codePostal' | 'commune'>>(() => ({
    verifiee: init !== null, nature: modification?.lecture.encart.adresseNature ?? null, horsListeConfirme: false, sansNumeroConfirme: false }));
  const adrBien: AdresseBienSaisie = { adresse: b.adresse, codePostal: b.codePostal, commune: b.commune, ...adrEtat };
  const changerAdrBien = (f: (x: AdresseBienSaisie) => AdresseBienSaisie): void => {
    const n = f(adrBien);
    if (n.adresse !== adrBien.adresse || n.nature !== adrBien.nature) sansNumeroOk.current.delete('bien');
    setB((x) => ({ ...x, adresse: n.adresse, codePostal: n.codePostal, commune: n.commune }));
    setAdrEtat({ verifiee: n.verifiee, nature: n.nature, horsListeConfirme: n.horsListeConfirme, sansNumeroConfirme: n.sansNumeroConfirme });
  };
  /** l'adresse lue (« Modifier le bien ») : comparée à la saisie ; un bien à créer : `null` */
  const adrBienLue = modification === undefined ? null : { adresse: modification.lecture.encart.valeurs.adresse, codePostal: modification.lecture.encart.valeurs.codePostal,
    commune: modification.lecture.encart.valeurs.commune, nature: modification.lecture.encart.adresseNature ?? null };
  const adrBienTouchee = (modification === undefined || modification.lecture.encart.adresseModifiable) && adresseBienTouchee(adrBien, adrBienLue);
  /** La fenêtre « Adresse sans numéro » (Q9 : la même fenêtre partout) : l'adresse à confirmer (« bien » ou « annexe-i »), puis l'enregistrement relancé. */
  const [fenetreSansNumero, setFenetreSansNumero] = useState<string | null>(null);
  /** les « sans numéro » confirmées, lues AUSSITÔT par l'enregistrement relancé (l'état, lui, ne sera à jour qu'au rendu suivant) */
  const sansNumeroOk = useRef<Set<string>>(new Set());
  const avecConfirmation = (cle: string, x: AdresseBienSaisie): AdresseBienSaisie => (sansNumeroOk.current.has(cle) ? { ...x, sansNumeroConfirme: true } : x);
  /* 🔴 Arno (25/10/2026) — CHOIX EN CASCADE REMIS À ZÉRO : quitter une famille vide ses sous-choix et ses champs propres (type, meublé,
     pièces, surfaces, type de local, parking) ; les champs communs ne bougent pas. Le message dit ce qui a été effacé. */
  const [effaces, setEffaces] = useState<FamilleBien | null>(null);
  const changerFamille = (f: Famille): void => {
    if (f === famille) return;
    if (famille !== null) {
      const avant = famille as FamilleBien;
      const valeurs: Record<string, unknown> = { ...b, typeLogement: type, typeLocal, parkingSituation, parkingType, meuble };
      // Le message reste tant qu'un autre effacement ne le remplace pas (il est toujours vrai).
      if (champsRemplisDuChemin(avant, valeurs).length > 0) setEffaces(avant);
      const propres = CHAMPS_DU_CHEMIN[avant];
      if (propres.includes('typeLogement')) setType(null);
      if (propres.includes('meuble')) setMeuble(null);
      if (propres.includes('typeLocal')) setTypeLocal(null);
      if (propres.includes('parkingSituation')) setParkingSituation(null);
      if (propres.includes('parkingType')) setParkingType(null);
      setB((x) => ({ ...x, ...Object.fromEntries(propres.filter((k) => k in x).map((k) => [k, ''])) }));
    }
    setFamille(f);
  };
  const [annexes, setAnnexes] = useState<Annexe[]>(init?.annexes ?? []);
  const [tente, setTente] = useState(false);
  /** 🔴 (Arno, 04/12/2026) une modification refusée pour surface / copropriété / charges manquantes : leurs messages et liserés s'affichent */
  const [tenteObligations, setTenteObligations] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  /** Le bien est enregistré, mais le mail « nouveau mandat » n'est pas parti (Arno, 18/10/2026). */
  const [mailEchec, setMailEchec] = useState<{ phrase: string; cible: string } | null>(null);
  /* Arno (21/10/2026, 397) — LE MANDAT selon « Bien en gestion ? » : les deux lignes gardées en mémoire, pré-remplies depuis la
     fiche des propriétaires choisis (tant qu'on n'y a pas touché) ; seul le mandat du choix final part avec le bien. */
  const [mandats, setMandats] = useState<Record<SorteMandat, Mandat>>({ gestion: { numero: null, signeLe: null }, transaction: { numero: null, signeLe: null } });
  const mandatTouche = useRef<Record<SorteMandat, boolean>>({ gestion: false, transaction: false });
  const [notesMandat, setNotesMandat] = useState<Partial<Record<SorteMandat, string | null>>>({});
  const [envoi, setEnvoi] = useState(false);
  /* Arno (21/10/2026) — PLUS AUCUN ÉCHEC SILENCIEUX : l'issue de « Enregistrer le bien » s'ouvre en MODALE (succès : résumé et
     gestes suivants ; échec : quoi, pourquoi, quoi faire). `enCours` interdit le double clic (avant même le rendu suivant) ;
     `enregistre` : le bien est créé — le bouton ne le recrée jamais. */
  const [issue, setIssue] = useState<{ sorte: 'succes'; cible: string; notes: string[]; suite?: string; envoiPhrase?: string } | { sorte: 'erreur'; cause: CauseEchec; motif: string | null }
    | { sorte: 'selection' } | { sorte: 'doublon'; motif: string; lotId: number; certain: boolean }
    // « Modifier » la fiche (Arno, 23/10/2026) : contre-validation, succès, version dépassée, abandon de la saisie.
    | { sorte: 'contre'; changements: ChangementFiche[]; notes: string[]; confirmeOccupation: boolean }
    // `puisDemande` (14/12/2026) : l'enregistrement demandé avant « Faire une demande de complément propriétaire » — la fenêtre mène à la demande
    | { sorte: 'succes-modif'; changements: ChangementFiche[]; notes: string[]; puisDemande?: true }
    | { sorte: 'conflit' } | { sorte: 'abandon' } | { sorte: 'aucune' }
    // 🔴🔴 (Arno, 14/12/2026) « Faire une demande de complément propriétaire » avec des modifications non enregistrées : Enregistrer / Abandonner / Annuler
    | { sorte: 'avant-complement' }
    // 🔴🔴 Arno (18/11/2026, « Mandat par bien ») — « Le mandat n° X est déjà utilisé pour … de ce propriétaire. L'utiliser aussi pour ce bien ? » (Confirmer / Corriger)
    | { sorte: 'mandat'; motif: string; options: { confirmeDoublon?: boolean } } | { sorte: 'mandat-modif'; motif: string; confirmeOccupation: boolean } | null>(null);
  /* Arno (21/10/2026) — GARDE-FOU « SÉLECTION EN ATTENTE » : le panneau « Qui rattacher à ce bien ? » confie ici son geste
     « Rattacher la sélection » tant que des cases cochées n'ont pas été rattachées ; « Rattacher et enregistrer » l'emploie,
     puis enregistre dès que les cartes sont posées. */
  const selectionEnAttente = useRef<(() => boolean) | null>(null);
  const surEnAttente = useCallback((f: (() => boolean) | null) => { selectionEnAttente.current = f; }, []);
  const [enregistrerApresRattachement, setEnregistrerApresRattachement] = useState(false);
  const [enregistre, setEnregistre] = useState<string | null>(null);
  const enCours = useRef(false);
  /* 🔴🔴 (17/12/2026) « Enregistrer le bien » fabrique une clé neuve ; le même corps repart tant que le serveur n'est pas atteint (la barre du bas le dit) ; dix
     minutes : « non abouti », « Réessayer maintenant » reprend la MÊME clé et les mêmes options — jamais deux biens ni deux mails du mandat (573) */
  const g = useGesteAvecReprise();
  const dernieresOptions = useRef<{ confirmeDoublon?: boolean; confirmeMandat?: boolean; apresComplement?: boolean }>({});
  /** 🔴🔴 (17/12/2026) la reprise du changement de digicode (« Valider la mise à jour et envoyer »), distincte de celle du bien */
  const gDigi = useGesteAvecReprise();
  /* 🔴🔴 (Arno, 05/12/2026) LES SAISIES INHABITUELLES CONFIRMÉES (« Confirmer » de la modale, ici ou dans la modale « Il manque des informations ») :
     « etage|<valeur> », « annexe-<repère>|<valeur> », « digicode|<code> ». L'indicateur part avec la valeur ; le serveur refuse sans lui. */
  const confirmes = useRef(new Set<string>());
  const { demander: demanderConfirmation, modale: modaleConfirmation } = useConfirmationsSaisie();
  /* 🔴🔴 (Arno, 05/12/2026) LA MODALE « IL MANQUE DES INFORMATIONS » (demande de compléments) : ce qui bloque (le socle), ce qui manque au bien, l'identité
     des propriétaires ; ce que le collaborateur a choisi (valeurs remplies, demande) attend l'enregistrement dans `suiteComplementRef`. */
  const [complement, setComplement] = useState<{ bloquants: string[]; manquesBien: string[]; proposees: string[]; info: InfoComplement } | null>(null);
  const suiteComplementRef = useRef<ResultatModale | null>(null);
  const proprietairesModale = useRef<ProprietaireModale[]>([]);
  const [reprendreApresComplement, setReprendreApresComplement] = useState(0);
  /** Le contrôle de la PAGE qui bloque l'envoi : dit au journal du serveur (best effort, jamais bloquant). */
  const journalEchec = (cause: CauseEchec | 'selection', raison: string): void => {
    journaliserEchecPage({ ecran: 'nouveau-bien', pour: 'creer-bien', cause, raison });
  };
  /** Les CONTACTS DU PROPRIÉTAIRE saisis à l'écran précédent : enregistrés avec le bien (ils se rangent sur lui). */
  const [contacts, setContacts] = useState<ChampsSaisis[]>([]);
  /** Le SYNDIC choisi (loupe, suggestion « déjà connu pour cette adresse », ou créé dans la modale de la Gestion). */
  const [syndic, setSyndic] = useState<SyndicChoisi | null>(init?.syndic ?? null);
  useEffect(() => { if (continuite === undefined && modification === undefined) setContacts(lireContactsEnAttente(proprietairesInitiaux)); }, [proprietairesInitiaux, continuite, modification]);
  /** L'ASSURANCE PNO (Arno, 18/10/2026) : oui / non / non renseigné ; Non vide la date anniversaire. */
  const [assurancePno, setAssurancePno] = useState<boolean | null>(init?.assurancePno ?? null);
  /** « PAIEMENT DES CHARGES » (Arno, 21/10/2026, migration 400) : Propriétaire / Agence / non renseigné — FACULTATIF. */
  const [chargesCopro, setChargesCopro] = useState<ChargesCopro | null>(init?.chargesCopro ?? null);
  /** 🔴 Arno (06/11/2026, 461) — « Copropriété : Oui / Non » : proposée, jamais obligatoire ; non choisie = « non renseigné ». */
  const [copropriete, setCopropriete] = useState<boolean | null>(init?.copropriete ?? null);
  /** 🔴 (Arno, 17/11/2026) les PV d'AG saisis avant l'enregistrement (rattachés à la copropriété à l'enregistrement du bien) */
  const [pvEnAttente, setPvEnAttente] = useState<SaisiePv[]>([]);
  /** L'ENTRETIEN À PRÉVOIR (Arno, 18/10/2026) : Non vide le tout. */
  const [entretien, setEntretien] = useState<SaisieEntretien>(init?.entretien ?? ENTRETIEN_VIDE);
  /**
   * « BIEN EN GESTION ? » (Arno, 20/10/2026) : `null` tant qu'on n'a pas répondu. En continuité, la question n'est pas
   * posée : la réponse du dessus (toujours donnée avant que ce formulaire s'ouvre), sinon rien (« en gestion » par défaut).
   */
  const [enGestionSaisi, setEnGestion] = useState<boolean | null>(null);
  const enGestion: boolean | null | undefined = enGestionSaisi;
  /* 🔴 Arno (26/10/2026, 430) — « LOUÉ AU MOMENT DE LA PRISE EN GESTION ? » : obligatoire pour un bien en gestion (création seulement).
     La date du mandat est le champ EXISTANT « Mandat de gestion — date de signature » (hors continuité, où ce champ n'existe pas). */
  const [entreOccupe, setEntreOccupe] = useState<boolean | null>(null);
  const schemaOccupe = useLecture<boolean>(modification === undefined ? 'rentreOccupeDisponible' : null);
  /* 🔴🔴 Arno (13/12/2026) — « Lorsque l'on rentre un nouveau bien en gestion, ces 2 informations sont obligatoires, avec par défaut un taux à 4,5 %
     HT sur le loyer charges incluses. » Le TAUX ET SA BASE, montrés DÈS « En gestion » (création), et au PASSAGE en gestion (« Modifier ») :
     pré-remplis au réglage de l'agence quand il est lu, au repli (4,5 % HT, charges comprises) sinon — le champ ne dépend plus de cette lecture
     (le 13/12, un serveur de recette périmé ne la rendait pas : le champ manquait). */
  const lectureTauxDefaut = useLecture<{ disponible: boolean; tauxHt: number; base: BaseHonoraires }>('tauxGestionDefaut');
  const reglageTaux = lectureTauxDefaut.etat.etat === 'ok' && lectureTauxDefaut.etat.data?.disponible === true ? lectureTauxDefaut.etat.data : TAUX_GESTION_REPLI;
  const tauxDefautSaisie: SaisieTauxGestion = { tauxHt: tauxPourSaisie(reglageTaux.tauxHt), base: reglageTaux.base };
  const [tauxCreationSaisi, setTauxCreationSaisi] = useState<SaisieTauxGestion | null>(null);
  const tauxCreation: SaisieTauxGestion = tauxCreationSaisi ?? tauxDefautSaisie;
  const tauxCreationVerifie = verifierTauxSaisi(tauxCreation);
  const occupeDisponible = schemaOccupe.etat.etat === 'ok' && schemaOccupe.etat.data === true;

  // Les propriétaires arrivés de « Créer un nouveau propriétaire » : déjà rattachés, modifiables (retirables).
  const initiaux = useLecture<PersonneProprietaire[]>(proprietairesInitiaux.length > 0 ? `cartesProprietaires=${proprietairesInitiaux.join(',')}` : null);
  const [initiauxPoses, setInitiauxPoses] = useState(false);
  useEffect(() => {
    if (!initiauxPoses && initiaux.etat.etat === 'ok') {
      setProprietaires(liste(initiaux.etat.data).slice());
      setInitiauxPoses(true);
    }
  }, [initiaux.etat, initiauxPoses]);

  useEffect(() => { const t = setTimeout(() => setTerme(texte.trim()), 200); return () => clearTimeout(t); }, [texte]);

  // La DERNIÈRE AG (Arno, 18/10/2026) : partagée par l'immeuble — pré-remplie si elle est déjà connue pour l'adresse saisie,
  // tant qu'on n'y a pas touché ; la modifier ici met à jour l'immeuble à l'enregistrement.
  // En modification, la fiche a déjà SA valeur : rien n'est pré-rempli par-dessus.
  const agTouchee = useRef(modification !== undefined);
  const [agConnue, setAgConnue] = useState<string | null>(null);
  useEffect(() => {
    const adresse = b.adresse.trim();
    if (adresse.length < 5) { setAgConnue(null); return; }
    let vivant = true;
    const t = setTimeout(() => {
      void fetch(`${API}?agPourAdresse=${encodeURIComponent(adresse)}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: string | null }>)
        .then((d) => {
          if (!vivant || d.etat !== 'ok') return;
          const connue = typeof d.data === 'string' ? d.data : null;
          setAgConnue(connue);
          if (!agTouchee.current) setB((x) => ({ ...x, derniereAg: connue ?? '' }));
        }).catch(() => {});
    }, 500);
    return () => { vivant = false; clearTimeout(t); };
  }, [b.adresse]);
  /* Arno (21/10/2026, 396) — LE DIGICODE EST CELUI DE L'IMMEUBLE de l'adresse : connu, il pré-remplit le champ (tant qu'on n'y a
     pas touché), et la mention « Commun à tous les biens du … (N biens) » s'affiche ; le modifier ici le modifie pour l'immeuble. */
  const digicodeTouche = useRef(modification !== undefined);
  const [digicodeImmeuble, setDigicodeImmeuble] = useState<{ mention: string | null; source: string | null; portee?: string } | null>(null);
  useEffect(() => {
    const voie = b.adresse.trim();
    if (voie.length < 5) { setDigicodeImmeuble(null); return; }
    let vivant = true;
    const t = setTimeout(() => {
      // Arno (21/10/2026, 399) : le code du BÂTIMENT saisi (le code général de l'adresse sans bâtiment, ou si le bâtiment n'en a pas).
      const q = `digicodePourAdresse=${encodeURIComponent(voie)}&cp=${encodeURIComponent(b.codePostal.trim())}&commune=${encodeURIComponent(b.commune.trim())}&batiment=${encodeURIComponent(b.batiment.trim())}`;
      void fetch(`${API}?${q}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: { digicode: boolean | null; code: string | null; source: string | null; mention: string | null; portee?: string } | null }>)
        .then((d) => {
          if (!vivant || d.etat !== 'ok' || d.data === null || d.data === undefined) { if (vivant) setDigicodeImmeuble(null); return; }
          const lu = d.data;
          setDigicodeImmeuble({ mention: lu.mention, source: lu.source, portee: lu.portee });
          if (!digicodeTouche.current && lu.source === 'immeuble') {
            setDigicode(lu.digicode);
            setB((x) => ({ ...x, digicodeCode: lu.code ?? '' }));
          }
        }).catch(() => {});
    }, 500);
    return () => { vivant = false; clearTimeout(t); };
  }, [b.adresse, b.codePostal, b.commune, b.batiment]);
  /*
   * ══ 🔴🔴 (« Digicodes unifiés », lot 4) AVEC LA 478 : LE MÊME COMPOSANT QUE LA FICHE COPROPRIÉTÉ ══════════════════════════════════════════
   * La place du bien dans sa copropriété (son adresse) : les codes DÉJÀ connus s'affichent (lus, « Corriger une erreur ») ; le bâtiment se CHOISIT
   * dans le menu de la copropriété (même règle, même avertissement) ; une place sans code se saisit (première valeur, avec l'enregistrement).
   * Sans la 478 (`null`) : la saisie d'avant, inchangée.
   */
  const [digiBien, setDigiBien] = useState<DigicodesPourBienLu | null>(null);
  const [digiSaisie, setDigiSaisie] = useState<DigicodesAdresseSaisis | null>(null);
  const [batimentConfirme, setBatimentConfirme] = useState(false);
  /** 🔴 (Arno, 17/11/2026 : « Chaque bâtiment créé dans la copropriété doit avoir SA ligne, visible et persistante ») les bâtiments créés au menu
   *  pendant la saisie : chacun garde sa ligne de digicode et entre au registre de la copropriété à l'enregistrement */
  const [batimentsCrees, setBatimentsCrees] = useState<{ libelle: string; confirme: boolean }[]>([]);
  /** la copropriété lue en dernier (`undefined` : pas encore lue) */
  const digiCleLue = useRef<string | null | undefined>(undefined);
  /* 🔴 (Arno, 17/11/2026 : « il ne propose QUE les bâtiments qui ont une ligne de digicode affichée à l'écran […] s'il est recréé, il revient. Si la valeur du
     champ désigne un bâtiment retiré, le champ est vidé avec un message court. ») */
  const retraitsBatiment = useRetraitsBatiment(b.batiment, () => { setB((x) => ({ ...x, batiment: '' })); setBatimentConfirme(false); });
  const creerBatiment = (libelle: string, confirme: boolean): void => { setBatimentsCrees((x) => [...x.filter((y) => y.libelle !== libelle), { libelle, confirme }]); retraitsBatiment.reprendre(libelle); };
  const [digiRelire, setDigiRelire] = useState(0);
  /* 🔴 (Arno, 17/11/2026 — l'écart du lot 4) la lecture n'a pas encore répondu : ni l'ancien système, ni le composant ; l'ancien système (Bâtiment
     libre, Digicode Oui / Non, Code) ne s'affiche plus QUE sur une base sans la migration 478 (le serveur répond alors `null`). */
  const [digiCharge, setDigiCharge] = useState(true);
  useEffect(() => {
    const voie = b.adresse.trim();
    const memeAdresse = modification !== undefined && voie === modification.lecture.encart.valeurs.adresse.trim();
    let vivant = true;
    const t = setTimeout(() => {
      // une adresse encore vide ou trop courte : la place VIDE (le composant s'affiche quand même ; les codes connus arrivent avec l'adresse)
      const q = memeAdresse ? `digicodesBien=${modification.lotId}`
        : `digicodesBienAdresse=${encodeURIComponent(voie.length < 5 ? '' : voie)}&cp=${encodeURIComponent(b.codePostal.trim())}&commune=${encodeURIComponent(b.commune.trim())}`;
      void fetch(`${API}?${q}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: DigicodesPourBienLu | null }>)
        .then((d) => { if (!vivant) return; const lu = d.etat === 'ok' ? digicodesBienLisibles(d.data) : null; setDigiBien(lu); setDigiCharge(false);
          // 🔴 (17/11/2026) une AUTRE copropriété : les bâtiments créés pour la précédente ne la suivent pas
          const cle = lu?.adresseCle ?? null;
          if (cle !== digiCleLue.current) { if (digiCleLue.current !== undefined) setBatimentsCrees([]); digiCleLue.current = cle; }
          // ce qui est déjà saisi pour une place sans code connu est REPORTÉ sur la nouvelle place (rien n'est perdu)
          setDigiSaisie((avant) => (lu === null ? null : reporterSaisieBien(avant, saisieDigicodesBien(lu)))); })
        .catch(() => { if (vivant) { setDigiBien(null); setDigiSaisie(null); setDigiCharge(false); } });
    }, memeAdresse || voie.length < 5 ? 0 : 500);
    return () => { vivant = false; clearTimeout(t); };
  }, [b.adresse, b.codePostal, b.commune, digiRelire]); // eslint-disable-line react-hooks/exhaustive-deps
  // 🔴🔴 (Arno, 17/11/2026) « Digicode : Oui / Non » en premier ; « Oui » d'office quand la copropriété a des codes connus
  const [digiChoix, setDigiChoix] = useState<boolean | null>(null);
  const [confirmerSansDigicode, setConfirmerSansDigicode] = useState(false);
  const digiConnus = codesConnusDuBien(digiSaisie);
  const digiChoixVu = choixDigicodeEffectif(digiChoix, digiConnus);
  const digiEnvoi = digiBien !== null && digiSaisie !== null ? envoiSelonChoixDigicode(digicodesBienEnvoi(digiSaisie, b.batiment, batimentConfirme, batimentsCrees, digiBien.connus), digiChoixVu, digiConnus) : null;
  /** 🔴🔴 (Arno, 05/12/2026) l'étage confirmé (inhabituel ET « Confirmer ») : l'indicateur envoyé au serveur. */
  const etageConfirme = (repere: string, v: string): boolean => etageInhabituel(v) && confirmes.current.has(`${repere}|${v.trim()}`);
  const digicodeConfirme = (): boolean => digicodesToutEnLettres(digiEnvoi).some((c) => confirmes.current.has(`digicode|${c}`));
  /** « Corriger une erreur » / « Garder ce code » : immédiats, par le même chemin serveur que la fiche Copropriété ; les digicodes se relisent. */
  /** 🔴 (« Digicodes unifiés », lot 6) l'écran des destinataires et l'envoi, par la route de la Location. */
  const echangeDigi = async <T,>(corpsGeste: Record<string, unknown>): Promise<T | string> => {
    if (digiBien === null) return 'Les digicodes ne sont pas chargés.';
    if (digiEnvoi !== null && (digiEnvoi.commun !== null || digiEnvoi.codeBatiment !== null)) return 'Enregistrez (ou effacez) d’abord les digicodes en cours de saisie : rien n’est enregistré.';
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...corpsGeste, immeuble: digiBien.copropriete.cle }) });
      const d = (await r.json()) as { etat?: string; data?: T; motif?: string };
      return d.etat === 'ok' && d.data !== undefined ? d.data : (d.motif ?? 'Refusé.');
    } catch { return 'Le serveur n’a pas répondu. Rien n’a été modifié.'; }
  };
  /* ══ 🔴🔴 (Arno, 17/12/2026, 2e lot) UNE CLÉ PAR CLIC : « Valider la mise à jour et envoyer » planifie le changement de digicode ET prévient (locataires,
     propriétaires, Gestion) — la clé est fabriquée au clic et renvoyée telle quelle tant que le serveur n'est pas atteint (l'écran des destinataires dit
     « Envoi en attente — il partira automatiquement ») ; le serveur ne refait JAMAIS un geste dont il a la clé (573). Dix minutes : « non abouti »,
     « Réessayer maintenant » reprend la MÊME clé (`cle`). `null` : la ligne le dit, rien d'autre. */
  const envoyerDigicodes = async (corpsGeste: Record<string, unknown>, cle?: string): Promise<IssueEnvoi | string | null> => {
    if (digiBien === null) return 'Les digicodes ne sont pas chargés.';
    if (digiEnvoi !== null && (digiEnvoi.commun !== null || digiEnvoi.codeBatiment !== null)) return 'Enregistrez (ou effacez) d’abord les digicodes en cours de saisie : rien n’est enregistré.';
    const k = cle ?? nouvelleCleGeste('digicode-envoyer');
    const body = JSON.stringify({ ...corpsGeste, immeuble: digiBien.copropriete.cle, cleIdempotence: k });
    const i = await gDigi.executer<AvecReprise & { r?: IssueEnvoi | string }>({ cle: k, libelle: 'Changement de digicode : mails aux locataires, propriétaires ou à la Gestion' }, async (reprise) => {
      const x = await requeteAvecReprise(() => fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }), reprise);
      if (x.issue !== 'reponse') return { reprise: x.issue, essais: x.essais };
      const d = (typeof x.d === 'object' && x.d !== null ? x.d : {}) as { etat?: string; data?: IssueEnvoi; motif?: string };
      return { essais: x.essais, r: d.etat === 'ok' && d.data !== undefined ? d.data : (d.motif ?? 'Refusé.') };
    });
    if (i.reprise === 'limite') return null;
    if (i.reprise === 'arret') return MOTIF_ARRET_REPRISE;
    return i.r ?? 'Refusé.';
  };
  const gesteDigi = (action: 'digicode-corriger' | 'digicode-arbitrer', adresseCle: string, batiment: string | null, v: { digicode: boolean; code: string | null }): Promise<string | null> =>
    appelDigi({ action, adresseCle, batiment, digicode: v.digicode, code: v.code });
  const appelDigi = async (corpsGeste: Record<string, unknown>): Promise<string | null> => {
    if (digiBien === null) return 'Les digicodes ne sont pas chargés.';
    if (digiEnvoi !== null && (digiEnvoi.commun !== null || digiEnvoi.codeBatiment !== null)) return 'Enregistrez (ou effacez) d’abord les digicodes en cours de saisie : rien n’est enregistré.';
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...corpsGeste, immeuble: digiBien.copropriete.cle }) });
      const d = (await r.json()) as { etat?: string; motif?: string };
      if (d.etat !== 'ok') return d.motif ?? 'Enregistrement refusé.';
      setDigiRelire((n) => n + 1);
      return null;
    } catch { return 'Enregistrement impossible : le serveur n’a pas répondu. Rien n’a été modifié.'; }
  };
  const idsProprietaires = proprietaires.map((p) => p.id).join(',');
  useEffect(() => {
    if (idsProprietaires === '' || continuite !== undefined) return;
    let vivant = true;
    void fetch(`${API}?mandatsProprietaires=${idsProprietaires}`, { cache: 'no-store' })
      .then((r) => r.json() as Promise<{ etat?: string; data?: { nom: string; gestion: Mandat; transaction: Mandat }[] }>)
      .then((d) => {
        if (!vivant || d.etat !== 'ok' || !Array.isArray(d.data)) return;
        const notes: Partial<Record<SorteMandat, string | null>> = {};
        const suivants: Partial<Record<SorteMandat, Mandat>> = {};
        for (const sorte of ['gestion', 'transaction'] as const) {
          const connu = d.data.find((p) => p[sorte].numero !== null || p[sorte].signeLe !== null);
          if (connu === undefined || mandatTouche.current[sorte]) continue;
          suivants[sorte] = connu[sorte];
          notes[sorte] = `Pré-rempli avec le ${sorte === 'gestion' ? 'mandat de gestion' : 'mandat de transaction locative'} existant de ${connu.nom} — modifiable.`;
        }
        setMandats((m) => ({ ...m, ...suivants }));
        setNotesMandat(notes);
      }).catch(() => {});
    return () => { vivant = false; };
  }, [idsProprietaires, continuite]);
  const recherche = useLecture<ResultatPortefeuille[]>(terme.length >= 2 ? `proprietairesRecherche=${encodeURIComponent(terme)}` : null);

  const champ = (k: Champ, mot: React.ReactNode, props: React.InputHTMLAttributes<HTMLInputElement> = {}, aide?: string, apres?: React.ReactNode) => (
    // 🔴 (Arno, 05/12/2026) le clavier adapté au champ : surfaces au pavé décimal, n° de lot en chiffres, n° de porte / de place à notre pavé « 0-9 + A-F »
    <label className={`loc-champ${apres ? ' loc-champ--manque' : ''}`}>{mot}<SaisieClavier clavier={clavierDuChamp(k, props.inputMode === 'decimal' ? 'nombre' : undefined)}>{props.inputMode === 'decimal' ? <ChampNombre value={b[k]} surface={/^surface/.test(k)} onChange={(e) => { const val = e.target.value; setB((x) => ({ ...x, [k]: val })); }} {...props} /> : <input value={b[k]} onChange={(e) => { const val = e.target.value; setB((x) => ({ ...x, [k]: val })); }} {...props} />}</SaisieClavier>
      {aide !== undefined && <small className="loc-aide">{aide}</small>}{apres}</label>
  );
  const choix = (k: Champ, mot: string, options: readonly string[]) => (
    <label className="loc-champ">{mot}
      {/* 🔴 Arno (24/10/2026) — la liste verte de Location ; une valeur hors liste (déjà en base) reste montrée et choisie. */}
      <ListeChoix options={[...options, ...(b[k] !== '' && !options.includes(b[k]) ? [b[k]] : [])].map((o) => ({ id: o, libelle: o }))} valeur={b[k]} vide="— non renseigné —" libelle={mot}
        onChange={(val) => setB((x) => ({ ...x, [k]: val }))} donnees={{ 'data-choix-bien': k }} /></label>
  );
  const changerAnnexe = (i: number, f: (a: Annexe) => Annexe): void => setAnnexes((l) => l.map((x, j) => (j === i ? f(x) : x)));
  const ajouterAnnexe = (categorie: Categorie): void => setAnnexes((a) => [...a, {
    cle: Date.now() + a.length, categorie, etage: '', numLotCopro: '', porte: '', nomAnnexe: '', annotation: '', detachee: false, fermee: false, aConfirmer: false,
    parkingSituation: null, parkingType: null,
    autreAdresse: false, adresse: '', codePostal: '', commune: '', adresseVerifiee: false,
    adresseNature: null, horsListeConfirme: false, sansNumeroConfirme: false,
  }]);
  // 🔴 (« Adresses uniformisées », lot 3) l'« Autre adresse » d'une annexe, vue comme une adresse de bien
  const adrAnnexe = (a: Annexe): AdresseBienSaisie => ({ adresse: a.adresse, codePostal: a.codePostal, commune: a.commune, verifiee: a.adresseVerifiee,
    nature: a.adresseNature, horsListeConfirme: a.horsListeConfirme, sansNumeroConfirme: a.sansNumeroConfirme });
  const changerAdrAnnexe = (i: number, f: (x: AdresseBienSaisie) => AdresseBienSaisie): void => changerAnnexe(i, (x) => {
    const n = f(adrAnnexe(x));
    if (n.adresse !== x.adresse || n.nature !== x.adresseNature) sansNumeroOk.current.delete(`annexe-${i}`);
    return { ...x, adresse: n.adresse, codePostal: n.codePostal, commune: n.commune, adresseVerifiee: n.verifiee, adresseNature: n.nature === 'etranger' ? null : n.nature,
      horsListeConfirme: n.horsListeConfirme, sansNumeroConfirme: n.sansNumeroConfirme };
  });
  const annexeAdresseTouchee = (a: Annexe): boolean => a.autreAdresse && a.sortir !== true && (a.id == null || a.adresseModifiable === true)
    && adresseBienTouchee(adrAnnexe(a), a.id == null ? null : a.adresseLue ?? null);

  const nom = famille === null ? 'bien' : NOM_FAMILLE[famille];
  /** En modification : ce que la fiche montre (une annexe n'a pas d'annexes ; l'ID fiscal, la PNO… seulement là où le serveur les écrit). */
  const lu = modification?.lecture.encart;
  const ficheAnnexe = lu?.annexe === true;
  const avecAnnexes = famille !== 'parking' && !ficheAnnexe;
  const avecComplements = famille !== 'parking';
  const montre = (cle: 'avecAg' | 'avecIdFiscal' | 'avecCharges' | 'avecPno' | 'avecEntretien' | 'avecCopropriete'): boolean =>
    lu === undefined || (lu[cle] === true && (cle === 'avecAg' || cle === 'avecEntretien' || !lu.annexe));
  /** « Entretien à prévoir » : dans le bloc des caractéristiques complémentaires (pas pour un parking), là où la fiche le porte. */
  const avecEntretienEncadre = avecComplements && montre('avecEntretien');
  /** 🔴 (Arno, 01/12/2026, 22h52) « Taxe foncière » : sur le bien (jamais une annexe), quand la 538 est là (en création : toujours proposée). */
  const avecTaxeFonciere = !ficheAnnexe && (lu === undefined || lu.avecSuivisBien === true);
  /* 🔴🔴 (Arno, 04/12/2026, 552) « Taxe foncière » : le montant de la dernière taxe connue et l'année de l'avis (enregistrés avec le bien), l'historique.
     La saisie de départ : la dernière taxe connue, sinon l'année proposée ; une saisie touchée n'est jamais réécrasée (relecture après un geste de
     l'historique : seulement si le haut n'a pas été touché). */
  const { lecture: lectureTf, relire: relireTf } = useLectureTf(modification?.lotId ?? null);
  const [tf, setTf] = useState<SaisieTf>(SAISIE_TF_VIDE);
  const [tfInitiale, setTfInitiale] = useState<SaisieTf | null>(null);
  useEffect(() => {
    if (lectureTf === null) return;
    const init = saisieInitialeTf(lectureTf, jourDeLEcran());
    // la saisie de départ, une fois lue (puis après un geste de l'historique, si le haut n'est pas touché)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (tfInitiale === null || (tf.montant === tfInitiale.montant && tf.annee === tfInitiale.annee)) setTf(init);
    setTfInitiale(init);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- relancé à chaque lecture seulement
  }, [lectureTf]);
  const historiqueTf = lectureTf?.historique ?? [];
  const tfChange = avecTaxeFonciere && tfInitiale !== null && (lectureTf?.disponible ?? false) && saisieTfChangee(tf, tfInitiale);
  const tfMontantSaisi = avecTaxeFonciere && (lectureTf?.disponible ?? false) && tf.montant.trim() !== '';
  /** La ligne que le haut représente (la dernière taxe connue, si l'année est la sienne) : une correction de son montant. */
  const ligneTfDuHaut = (): number | null => { const d = derniereTf(historiqueTf); return d !== null && String(d.annee) === tf.annee.trim() ? d.id : null; };
  const changementsTf: ChangementFiche[] = !tfChange || tfInitiale === null ? [] : [{ cle: 'taxeFonciere', champ: 'Taxe foncière (montant de l’avis)',
    avant: (() => { const m = lireMontantTf(tfInitiale.montant); return typeof m === 'number' ? `${tfInitiale.annee} : ${montantTfFr(m)}` : '—'; })(),
    apres: (() => { const m = lireMontantTf(tf.montant); return typeof m === 'number' ? `${tf.annee.trim()} : ${montantTfFr(m)}` : '—'; })() }];
  const [transition, setTransition] = useState<TransitionSaisie | null>(null);
  /** 🔴 Arno (18/11/2026) — la ligne sous la rangée « Bâtiment / cage d'escalier — Étage — N° de porte », où vont ses légendes. */
  const [zoneLegendesSituation, setZoneLegendesSituation] = useState<HTMLDivElement | null>(null);
  /* 🔴🔴 Arno (18/11/2026, « Mandat par bien », 492) — en modification, le mandat PORTÉ PAR LE BIEN, modifiable (« chacun modifiable sur son bien ») :
     celui de son statut actuel (en gestion → mandat de gestion ; location seule → mandat de transaction locative). */
  const mandatBienLu = modification?.lecture.mandatBien ?? null;
  const sorteMandatBien: SorteMandat | null = mandatBienLu === null ? null
    : modification?.lecture.statut?.statut === 'en_gestion' ? 'gestion' : modification?.lecture.statut?.statut === 'location_seule' ? 'transaction' : null;
  const [mandatBienSaisi, setMandatBienSaisi] = useState<Mandat | null>(sorteMandatBien === null || mandatBienLu === null ? null : mandatBienLu[sorteMandatBien]);
  const mandatBienChange = sorteMandatBien !== null && mandatBienLu !== null && mandatBienSaisi !== null
    && ((mandatBienSaisi.numero ?? '').trim() !== (mandatBienLu[sorteMandatBien].numero ?? '') || (mandatBienSaisi.signeLe ?? null) !== (mandatBienLu[sorteMandatBien].signeLe ?? null));
  /* 🔴🔴 Arno (13/12/2026) — LE TAUX DE GESTION DU BIEN, modifiable ici (« Modifier » de la carte, ou le petit « Modifier » de la ligne) : un bien
     en gestion, hors annexe rattachée ; pré-rempli au taux actuel. Envoyé seulement s'il CHANGE et sans changement de statut ; dans le
     récapitulatif « Taux de gestion : ancien → nouveau » ; illisible : refusé avant tout envoi. */
  const tauxLu = modification?.lecture.tauxGestion ?? null;
  const tauxActuel = tauxLu !== null && tauxLu.gere && tauxLu.annexeDe === null && tauxLu.modifiable ? tauxLu.taux : null;
  const [tauxSaisi, setTauxSaisi] = useState<SaisieTauxGestion | null>(tauxActuel === null ? null : { tauxHt: tauxPourSaisie(tauxActuel.tauxHt), base: tauxActuel.base });
  const tauxVerifie = tauxActuel === null || tauxSaisi === null || transition !== null ? null : verifierTauxSaisi(tauxSaisi);
  const refusTaux = tauxVerifie !== null && !tauxVerifie.ok ? tauxVerifie.motif : null;
  const tauxModifie = tauxActuel !== null && tauxVerifie !== null && tauxVerifie.ok && tauxChange(tauxActuel, tauxVerifie) ? tauxVerifie : null;
  /* 🔴🔴 (Arno, 13/12/2026) LE PASSAGE EN GESTION (« Statut du bien » → « En gestion ») : les mêmes champs, les mêmes règles qu'à la création — le
     taux et sa base, pré-remplis au réglage, OBLIGATOIRES ; envoyés avec la transition ; dans le récapitulatif ; illisibles : refusés avant tout envoi. */
  const passageEnGestion = modification !== undefined && transition !== null && transition.vers === 'en_gestion';
  const [tauxPassageSaisi, setTauxPassageSaisi] = useState<SaisieTauxGestion | null>(null);
  const tauxPassage: SaisieTauxGestion | null = passageEnGestion ? tauxPassageSaisi ?? tauxDefautSaisie : null;
  const tauxPassageVerifie = tauxPassage === null ? null : verifierTauxSaisi(tauxPassage);
  const refusTauxPassage = tauxPassageVerifie !== null && !tauxPassageVerifie.ok ? tauxPassageVerifie.motif : null;
  /* 🔴🔴 (Arno, 13/12/2026) « Même règle dans « Modifier le bien » et lors d'un passage en gestion » : le mandat de gestion (N° et date de signature) est
     OBLIGATOIRE au passage en gestion, et quand on modifie celui d'un bien en gestion ; un bien déjà en gestion sans N° ni date n'est jamais bloqué tant
     qu'on ne touche ni à son statut ni à son mandat. Refusé avant tout envoi ; le serveur refait le contrôle. */
  const refusMandatPassage = passageEnGestion ? refusMandatGestion(transition?.mandat ?? null, aujourdhuiParis()) : null;
  const refusMandatBien = mandatBienChange && sorteMandatBien === 'gestion' ? refusMandatGestion(mandatBienSaisi, aujourdhuiParis()) : null;
  /** Les valeurs de l'import WIPPIMMO que l'encart affiche quand la Location est vide : DITES au-dessus des champs vides, jamais recopiées. */
  const importesModif: string[] = (() => {
    const imp = modification?.importe;
    const v = lu?.valeurs;
    if (imp === undefined || v === undefined) return [];
    const parking = famille === 'parking';
    const local = famille === 'local';
    const vide = (avant: string, maintenant: string): boolean => avant === '' && maintenant === '';
    const [typeAvant, typeMaintenant] = parking ? [v.parkingType, parkingType ?? ''] : local ? [v.typeLocal, typeLocal ?? ''] : [v.typeLogement, type ?? ''];
    return [
      ...(imp.type && vide(typeAvant, typeMaintenant) ? [`Type : ${imp.type}`] : []),
      ...(!parking && imp.meuble === true && vide(v.meuble, enOuiNon(meuble)) ? ['Meublé : oui'] : []),
      ...(!parking && imp.pieces != null && vide(v.nombrePieces, b.nombrePieces) ? [`Pièces : ${imp.pieces}`] : []),
      ...(imp.surface != null && vide(parking ? v.surfaceM2 : v.surfaceHabitableM2, parking ? b.surfaceM2 : b.surfaceHabitableM2)
        ? [`Surface : ${String(imp.surface).replace('.', ',')} m²`] : []),
    ];
  })();
  /** La saisie de « Modifier » : les valeurs de l'encart (texte), les annexes, la transition de statut. */
  const saisieModification = (): SaisieFiche | null => {
    if (modification === undefined) return null;
    const l = modification.lecture;
    const v = l.encart.valeurs;
    const e = versEnvoiEntretien(entretien);
    const categorie = l.encart.annexe || famille === null ? v.categorie : famille === 'parking' ? (v.categorie === 'box' ? 'box' : 'parking') : famille;
    // 🔴 25/10/2026 — seuls les champs du chemin choisi partent : ceux des autres chemins sont vidés (viderHorsChemin, plus bas).
    const valeurs: ValeursEncart = {
      ...v, categorie, adresse: b.adresse, codePostal: b.codePostal, commune: b.commune,
      assurancePno: enOuiNon(assurancePno), pnoDateAnniversaire: assurancePno === true ? b.pnoDateAnniversaire : '',
      // 🔴 (22h52) seulement là où la fiche les montre (sinon la valeur lue repart telle quelle : aucun faux changement)
      // 🔴 (Arno, 04/12/2026) la date anniversaire et la périodicité de la taxe foncière : plus saisies ici (la valeur lue repart telle quelle, aucun changement)
      ...(l.encart.avecSuivisBien === true ? { pnoPeriodicite: assurancePno === true ? b.pnoPeriodicite : '' } : {}),
      etage: b.etage, porte: b.porte, numLotCopro: b.numLotCopro, surfaceCarrezM2: b.surfaceCarrezM2, surfaceExterieureM2: b.surfaceExterieureM2,
      typeLogement: type ?? '', typeLocal: typeLocal ?? '', parkingSituation: parkingSituation ?? '', parkingType: parkingType ?? '', meuble: enOuiNon(meuble),
      nombrePieces: b.nombrePieces, surfaceHabitableM2: b.surfaceHabitableM2, surfaceM2: b.surfaceM2, epoqueConstruction: b.epoqueConstruction, chauffage: b.chauffage,
      batiment: b.batiment, escalier: b.escalier, precisionAcces: b.precisionAcces, ascenseur: enOuiNon(ascenseur), digicode: enOuiNon(digicode), digicodeCode: b.digicodeCode,
      // 🔴🔴 (Arno, 14/12/2026, (D)) « Enregistrer sans toucher au syndic ne crée ni ne modifie aucun rattachement » : le syndic de la copropriété, repris de la
      //    fiche et laissé tel quel (aucun contact désigné), repart VIDE — la valeur lue du bien : aucun changement, rien d'écrit
      ...(syndic !== null && syndic.deLaCopropriete === true && syndic.contactsIds.length === 0 && syndic.nouveauxContacts.length === 0
        ? { syndicId: '', syndicNom: '', syndicContacts: '' }
        : { syndicId: syndic === null ? '' : String(syndic.id), syndicNom: syndic?.nom ?? '',
          syndicContacts: syndic === null ? '' : contactsSyndicEnTexte({ contactsIds: syndic.contactsIds, nouveauxContacts: syndic.nouveauxContacts }) }),
      chargesCopro: chargesCopro ?? '', copropriete: enOuiNon(copropriete), idFiscal: b.idFiscal, derniereAg: b.derniereAg, dpeClasse: b.dpeClasse, dpeDate: b.dpeDate,
      entretienAPrevoir: enOuiNon(e.entretienAPrevoir), entretiens: entretiensEnTexte(e.entretiens), commentaire: b.commentaire,
    };
    const valeursDuChemin = l.encart.annexe || famille === null ? valeurs : viderHorsChemin(valeurs, famille as FamilleBien);
    return {
      // 🔴 (« Digicodes unifiés », lot 4) le bâtiment choisi au menu et les premières valeurs, par le chemin serveur unique
      ...(digiEnvoi !== null ? { digicodesBien: digiEnvoi } : {}),
      version: l.version, valeurs: valeursDuChemin, statut: transition,
      // 🔴🔴 (Arno, 05/12/2026) l'étage inhabituel et le digicode sans chiffre, confirmés dans la modale
      ...(etageConfirme('etage', b.etage) ? { etageConfirme: true } : {}), ...(digicodeConfirme() ? { digicodeConfirme: true } : {}),
      ...(mandatBienChange && sorteMandatBien !== null && mandatBienSaisi !== null
        ? { mandatBien: { sorte: sorteMandatBien, numero: (mandatBienSaisi.numero ?? '').trim(), signeLe: mandatBienSaisi.signeLe ?? '' } } : {}),
      // 🔴🔴 (Arno, 13/12/2026) le taux de gestion du bien, seulement s'il change ; au passage en gestion, toujours (obligatoire)
      ...(tauxModifie !== null ? { tauxGestion: { tauxHt: tauxModifie.tauxHt, base: tauxModifie.base } } : {}),
      ...(tauxPassageVerifie !== null && tauxPassageVerifie.ok ? { tauxGestion: { tauxHt: tauxPassageVerifie.tauxHt, base: tauxPassageVerifie.base } } : {}),
      ...(pvEnAttente.length > 0 ? { pvAg: pvEnAttente } : {}),
      // 🔴 (« Adresses uniformisées », lot 3) ce que l'écran dit d'une adresse TOUCHÉE (une adresse non touchée part sans : jamais requalifiée)
      // (la confirmation « sans numéro » y est par l'état : la contre-validation sépare la fenêtre de l'envoi)
      ...(adrBienTouchee ? { adresseSaisie: metaAdresseBien(adrBien) } : {}),
      annexes: annexes.map((a) => ({
        id: a.id ?? null, categorie: a.categorie, etage: a.etage, porte: a.porte, numLotCopro: a.numLotCopro, nomAnnexe: a.nomAnnexe, annotation: a.annotation,
        detachee: a.detachee, parkingSituation: a.parkingSituation ?? '', parkingType: a.parkingType ?? '', autreAdresse: a.autreAdresse,
        adresse: a.adresse, codePostal: a.codePostal, commune: a.commune, ...(a.sortir === true ? { sortir: true } : {}),
        ...(etageConfirme(`annexe-${a.cle}`, a.etage) ? { etageConfirme: true } : {}),
        ...(annexeAdresseTouchee(a) ? { adresseSaisie: metaAdresseBien(adrAnnexe(a)) } : {}),
      })),
    };
  };
  const saisieModif = saisieModification();
  const changementsDigi: ChangementFiche[] = digiEnvoi === null ? [] : [
    ...(digiEnvoi.commun !== null ? [{ cle: 'digicodeCommun', champ: 'Digicode copropriété (première saisie)', avant: '—', apres: motValeur(digiEnvoi.commun.aucun ? { digicode: false, code: null } : { digicode: true, code: digiEnvoi.commun.code }) }] : []),
    ...(digiEnvoi.codeBatiment !== null ? [{ cle: 'digicodeBatiment', champ: `Digicode du bâtiment ${digiEnvoi.batiment ?? ''} (première saisie)`, avant: '—',
      apres: motValeur(digiEnvoi.codeBatiment.aucun ? { digicode: false, code: null } : { digicode: true, code: digiEnvoi.codeBatiment.code }) }] : [])];
  // 🔴 (Arno, 17/11/2026) les PV d'AG en attente : dans le récapitulatif (et ils suffisent à enregistrer)
  const changementsPv: ChangementFiche[] = pvEnAttente.map((x, i) => ({ cle: `pvAg${i}`, champ: 'PV d’AG de la copropriété', avant: '—', apres: `${dateFrAg(x.date)} — ${SIGLE_NATURE_AG[x.nature]}${x.note ? ` (${x.note})` : ''}` }));
  const changementsMandat: ChangementFiche[] = !mandatBienChange || sorteMandatBien === null || mandatBienLu === null || mandatBienSaisi === null ? [] : [{
    cle: 'mandatBien', champ: LIBELLE_MANDAT[sorteMandatBien], avant: libelleMandat(sorteMandatBien, mandatBienLu[sorteMandatBien]) ?? '—',
    apres: libelleMandat(sorteMandatBien, { numero: (mandatBienSaisi.numero ?? '').trim() || mandatBienLu[sorteMandatBien].numero, signeLe: mandatBienSaisi.signeLe ?? mandatBienLu[sorteMandatBien].signeLe }) ?? '—' }];
  // 🔴🔴 (Arno, 13/12/2026) le taux de gestion : « Taux de gestion : 4,5 % HT — sur charges comprises (taux par défaut…) → 4,16 % HT — … »
  const changementsTaux: ChangementFiche[] = tauxModifie === null || tauxActuel === null ? [] : [{
    cle: 'tauxGestion', champ: 'Taux de gestion',
    avant: `${motTauxGestion(tauxActuel)}${mentionOrigineTaux(tauxActuel.origine) === null ? '' : ` (${mentionOrigineTaux(tauxActuel.origine)})`}`,
    apres: motTauxGestion(tauxModifie) }];
  const changementsTauxPassage: ChangementFiche[] = tauxPassageVerifie === null || !tauxPassageVerifie.ok ? [] : [{
    cle: 'tauxGestion', champ: 'Taux de gestion (passage en gestion)', avant: '—', apres: motTauxGestion(tauxPassageVerifie) }];
  const changementsModif = modification === undefined || saisieModif === null ? [] : [...changementsFiche(modification.lecture, saisieModif), ...changementsDigi, ...changementsPv, ...changementsMandat, ...changementsTaux, ...changementsTauxPassage, ...changementsTf];
  const conflit = modification !== undefined && enregistre === null && modification.versionDistante !== null && modification.versionDistante !== modification.lecture.version;
  useAvertissementSortie(modification !== undefined && enregistre === null && changementsModif.length > 0);
  const annulerModification = (): void => {
    if (modification === undefined) return;
    if (changementsModif.length > 0 && enregistre === null) { setIssue({ sorte: 'abandon' }); return; }
    if (enregistre !== null) modification.onEnregistre(); else modification.onFermer();
  };
  const annulerRef = useRef(annulerModification);
  useEffect(() => { annulerRef.current = annulerModification; });
  /**
   * 🔴🔴 (Arno, 14/12/2026) « Faire une demande de complément propriétaire » sous le titre : sans modification en cours, la fenêtre de CE bien s'ouvre ;
   * avec des modifications non enregistrées, la question d'abord (Enregistrer / Abandonner / Annuler) — « pour que la demande parte sur la fiche à jour ».
   * `complementApres` : l'enregistrement a été demandé par ce bouton — son succès mène à la demande (lu et remis à zéro hors du rendu).
   */
  const complementApres = useRef(false);
  const demanderComplement = (): void => {
    if (modification?.demandeComplement === undefined) return;
    if (changementsModif.length > 0 && enregistre === null) { setIssue({ sorte: 'avant-complement' }); return; }
    modification.demandeComplement.ouvrir();
  };
  // Échap referme le formulaire (avec la question si la saisie a changé) — jamais quand une modale est ouverte par-dessus.
  useEffect(() => {
    if (modification === undefined) return;
    const surTouche = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelectorAll('[aria-modal="true"]').length > 1) return;
      e.preventDefault();
      annulerRef.current();
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [modification]);
  /**
   * 🔴🔴 (Arno, 17/11/2026, « Adresses uniformisées », lot 3) LES ADRESSES TOUCHÉES, avant tout envoi (le serveur refait les mêmes contrôles) : une adresse
   * tapée sans être choisie est refusée (sauf « hors liste » confirmée) ; une rue sans numéro ouvre la fenêtre de confirmation (Q9), puis l'enregistrement
   * reprend. Vrai : on peut envoyer.
   */
  const adressesPretes = (): boolean => {
    const liste = [
      { cle: 'bien', quoi: '', s: avecConfirmation('bien', adrBien), touchee: adrBienTouchee },
      ...(avecAnnexes ? annexes.map((a, i) => ({ cle: `annexe-${i}`, quoi: `Annexe ${titreAnnexeSaisie({ ...a, parkingSituation: a.parkingSituation ?? '', parkingType: a.parkingType ?? '' })} : `,
        s: avecConfirmation(`annexe-${i}`, adrAnnexe(a)), touchee: annexeAdresseTouchee(a) })) : []),
    ];
    for (const x of liste) {
      const r = refusAdresseBienEcran(x.s, x.touchee);
      if (r !== null) { setIssue({ sorte: 'erreur', cause: 'saisie', motif: `${x.quoi}${r}` }); return false; }
    }
    const sn = liste.find((x) => sansNumeroAConfirmer(x.s, x.touchee));
    if (sn !== undefined) { setFenetreSansNumero(sn.cle); return false; }
    return true;
  };
  // « Confirmer » dans la fenêtre « Adresse sans numéro » : la confirmation posée, l'enregistrement reprend
  const confirmerSansNumero = (cle: string): void => {
    sansNumeroOk.current.add(cle);
    if (cle === 'bien') setAdrEtat((x) => ({ ...x, sansNumeroConfirme: true }));
    else changerAnnexe(Number(cle.slice('annexe-'.length)), (x) => ({ ...x, sansNumeroConfirme: true }));
    setFenetreSansNumero(null);
    // la modale « Il manque des informations » a déjà été vue (elle précède le contrôle des adresses) : elle ne se rouvre pas
    void enregistrer({ apresComplement: true });
  };
  const validerModification = async (apresComplement = false): Promise<void> => {
    if (modification === undefined || saisieModif === null || enCours.current || enregistre !== null) return;
    // 🔴🔴 (Arno, 13/12/2026) un taux de gestion illisible : refusé AVANT tout (rien n'est envoyé ; le champ dit pourquoi)
    if (refusTaux !== null) { setIssue({ sorte: 'erreur', cause: 'champs', motif: `Taux de gestion : ${refusTaux}` }); return; }
    if (refusMandatPassage !== null) { setIssue({ sorte: 'erreur', cause: 'champs', motif: refusMandatPassage }); return; }
    if (refusMandatBien !== null) { setIssue({ sorte: 'erreur', cause: 'champs', motif: refusMandatBien }); return; }
    if (refusTauxPassage !== null) { setIssue({ sorte: 'erreur', cause: 'champs', motif: `Taux de gestion : ${refusTauxPassage}` }); return; }
    /* 🔴🔴 (Arno, 05/12/2026) un bien existant incomplet ne BLOQUE plus sa modification (surface Carrez/Boutin, copropriété, paiement des charges, le
       04/12/2026) : la modale « Il manque des informations » le dit, le fait remplir sur place ou demander au propriétaire. */
    // La Gestion (sans `complement`) : l'écran d'avant, inchangé — « Aucune modification », puis les obligations du 04/12/2026 refusent l'enregistrement.
    if (modification.complement !== true) {
      if (changementsModif.length === 0) { setIssue({ sorte: 'aucune' }); return; }
      if (obligationsManquantes.length > 0) {
        setTenteObligations(true);
        setIssue({ sorte: 'erreur', cause: 'champs', motif: `Il manque : ${obligationsManquantes.map((m) => m.replace(/\.$/, '')).join(' · ')}.` });
        return;
      }
    } else if (!apresComplement) {
      setTenteObligations(obligationsManquantes.length > 0);
      enCours.current = true;
      let ouverte = false;
      try { ouverte = await ouvrirComplement([]); } finally { enCours.current = false; }
      if (ouverte) return;
    }
    if (changementsModif.length === 0) {
      // rien à enregistrer ; la demande au propriétaire (si elle a été choisie) part quand même
      const choix = suiteComplementRef.current;
      suiteComplementRef.current = null;
      if (choix !== null && (choix.envoi !== null || choix.identites.length > 0)) {
        enCours.current = true; setEnvoi(true);
        try {
          const sc = await suiteComplement(choix, modification.lotId, proprietairesModale.current);
          setIssue({ sorte: 'succes-modif', changements: [], notes: [...(sc.demande !== null ? [phraseEnvoi('Aucune modification de la fiche du bien.', sc.demande)] : []), ...sc.notes] });
        } finally { enCours.current = false; setEnvoi(false); }
        return;
      }
      setIssue({ sorte: 'aucune' }); return;
    }
    if (!(await confirmerSaisies())) return;
    const refus = refusFiche(modification.lecture, saisieModif) ?? (tfMontantSaisi ? refusSaisieTf(tf, historiqueTf, jourDeLEcran()) : null);
    if (refus !== null) { setIssue({ sorte: 'erreur', cause: 'saisie', motif: refus }); return; }
    if (!adressesPretes()) return;
    // « Supprimer » une annexe LOUÉE : l'avertissement de la fiche, dit dans la contre-validation (la sortie clôt ses locations).
    const occupation: string[] = [];
    for (const a of saisieModif.annexes.filter((x) => x.id !== null && x.sortir === true)) {
      try {
        const k = await modification.occupationsDe(a.id as number);
        if (k > 0) occupation.push(`L’annexe ${titreAnnexeSaisie(a)} est louée : la sortir du portefeuille clôt ${k === 1 ? 'sa location en cours' : `ses ${k} locations en cours`}.`);
      } catch { /* le serveur redira le refus */ }
    }
    const st = modification.lecture.statut;
    const notes = [
      ...(saisieModif.statut !== null ? [`Dossier Drive : ${LIBELLE_DESTINATION[saisieModif.statut.vers]} (le déplacement habituel du changement de statut ; aucun autre dossier n’est touché).`,
        ...(st !== null && (st.statut === 'en_gestion' || saisieModif.statut.vers === 'en_gestion') ? ['Le mail de portefeuille part, comme pour le geste de la fiche.'] : [])] : []),
      ...(changementsModif.some((c) => c.cle === 'adresse' || c.cle === 'codePostal' || c.cle === 'commune')
        ? ['Le dossier Drive du bien garde son nom et sa place : un changement d’adresse ne le renomme ni ne le déplace.'] : []),
      ...occupation,
    ];
    setIssue({ sorte: 'contre', changements: changementsModif, notes, confirmeOccupation: occupation.length > 0 });
  };
  const confirmerModification = async (confirmeOccupation: boolean, confirmeMandat = false): Promise<void> => {
    if (modification === undefined || saisieModif === null || enCours.current) return;
    enCours.current = true;
    setEnvoi(true);
    try {
      // 🔴 (Arno, 04/12/2026) la taxe foncière s'enregistre APRÈS le reste de la fiche (sa propre écriture, journalisée) ; seule changée : elle seule
      const autres = changementsModif.filter((c) => c.cle !== 'taxeFonciere');
      let faits: ChangementFiche[] = autres;
      let notes: string[] = [];
      if (autres.length > 0) {
        const { statut, corps: d } = await modification.enregistrer({ ...saisieModif, ...(confirmeOccupation ? { confirmeOccupation: true } : {}), ...(confirmeMandat ? { confirmeMandat: true } : {}) });
        // 🔴🔴 (Arno, 18/11/2026) le n° est déjà celui d'un autre bien de ce propriétaire : la fenêtre (rien n'a été écrit)
        if (d.etat === 'mandat_a_confirmer') { setIssue({ sorte: 'mandat-modif', motif: d.motif ?? '', confirmeOccupation }); return; }
        if (!(statut !== null && statut < 400 && d.etat === 'ok')) {
          if (d.etat === 'conflit') { setIssue({ sorte: 'conflit' }); return; }
          setIssue({ sorte: 'erreur', cause: causeDeLaReponse({ statut, etat: d.etat, erreur: d.erreur }),
            motif: d.etat === 'sans_schema' ? 'La base de données n’est pas à jour pour cet enregistrement.' : d.motif ?? d.message ?? null });
          return;
        }
        faits = d.data?.changements ?? autres;
        notes = d.data?.notes ?? [];
      }
      if (changementsTf.length > 0) {
        const r = await enregistrerTf({ lotId: modification.lotId, ligneId: ligneTfDuHaut(), annee: tf.annee.trim(), montant: tf.montant, confirmer: tf.confirmer });
        if (r.etat !== 'ok') {
          if (autres.length > 0) { setEnregistre('modifie'); annoncerBienModifie(modification.lotId); }
          setIssue({ sorte: 'erreur', cause: 'saisie', motif: `${autres.length > 0 ? 'Les autres modifications sont enregistrées. ' : ''}${r.motif ?? 'La taxe foncière n’est pas enregistrée.'}` });
          return;
        }
        relireTf();
        faits = [...faits, ...changementsTf];
      }
      // 🔴🔴 (Arno, 05/12/2026) la suite de la modale « Il manque des informations » : identité remplie, demande au propriétaire
      const choix = suiteComplementRef.current;
      suiteComplementRef.current = null;
      if (choix !== null) {
        const sc = await suiteComplement(choix, modification.lotId, proprietairesModale.current);
        notes = [...(sc.demande !== null ? [phraseEnvoi('Les modifications sont enregistrées.', sc.demande)
          + (sc.demande.copie ? ` Une copie, avec le lien désactivé, vous a été envoyée${sc.demande.copieA !== null ? ` (${sc.demande.copieA})` : ''}.` : '')] : []), ...sc.notes, ...notes];
      }
      setEnregistre('modifie');
      // 🔴 (Arno, 14/12/2026) enregistré avant « Faire une demande de complément propriétaire » : la fenêtre du succès mène à la demande
      const puisDemande = complementApres.current;
      complementApres.current = false;
      setIssue({ sorte: 'succes-modif', changements: faits, notes, ...(puisDemande ? { puisDemande: true as const } : {}) });
      annoncerBienModifie(modification.lotId);
    } catch {
      setIssue({ sorte: 'erreur', cause: 'technique', motif: null });
    } finally {
      enCours.current = false;
      setEnvoi(false);
    }
  };
  // Arno (18/10/2026) : DPE et « Entretien à prévoir » obligatoires pour un logement / local (la règle de `bienComplet.ts`).
  const aujourdhui = aujourdhuiParis();
  const dpeNonSoumis = b.dpeClasse === DPE_NON_SOUMIS;
  // En continuité, les propriétaires sont ceux qu'on vient de saisir (au moins un, vérifié par l'écran du dessus).
  // En modification : le bien a ses propriétaires, et son statut ne se « choisit » pas (il change par une transition) ; une annexe
  // n'a pas de famille à choisir. « Reste à renseigner » y est une INFORMATION, jamais un blocage.
  const questionOccupe = modification === undefined && enGestionSaisi === true;
  const dateMandatVue = mandats.gestion.signeLe ?? '';
  /* 🔴🔴 (Arno, 13/12/2026) « Supprimer le bloc "Date du mandat de gestion" sous "Oui, loué" : il est en doublon […] Jamais de double saisie ! » La date
     d'entrée dans le suivi est la date de signature du « Mandat de gestion », obligatoire : rien n'est plus pré-rempli au jour (une date se saisit). */
  const choisirOccupe = (oui: boolean): void => { setEntreOccupe(oui); };
  const baseManque = ficheAnnexe ? {} : manquesDuBien({
    proprietaireIds: continuite !== undefined || modification !== undefined ? [1] : proprietaires.map((p) => p.id), adresse: b.adresse, famille, typeLogement: type, typeLocal, parkingType,
    dpeClasse: b.dpeClasse, dpeDate: b.dpeDate, entretienAPrevoir: entretien.aPrevoir, entretiens: versEnvoiEntretien(entretien).entretiens, aujourdhui,
    annexes: avecAnnexes ? annexes.map((a) => ({ autreAdresse: a.autreAdresse, adresse: a.adresse, categorie: a.categorie, nomAnnexe: a.nomAnnexe, detachee: a.detachee })) : [],
    ...(enGestion !== undefined && modification === undefined ? { enGestion } : {}),
  });
  // 🔴🔴 (Arno, 04/12/2026) surface Carrez/Boutin (logement, local), « Copropriété », « Paiement des charges » si copropriété : en création ET en modification
  const obligations = ficheAnnexe ? {} : manquesFormulaireBien({ famille, surfaceCarrez: b.surfaceCarrezM2,
    avecCopropriete: montre('avecCopropriete'), copropriete, avecCharges: montre('avecCharges'), chargesCopro });
  // L'ordre de « Reste à renseigner » suit le formulaire : le bien (sa surface), l'adresse, les annexes, les compléments (DPE, entretien, taxe foncière,
  // paiement des charges, copropriété), le statut.
  const SECTION_BIEN = ['proprietaires', 'famille', 'typeLogement', 'typeLocal', 'parkingType'];
  // 🔴🔴 (Arno, 05/12/2026, point 6a) le socle exige l'adresse du logement CHOISIE dans l'auto-complétion : une adresse tapée sans être choisie (et non
  // confirmée « hors liste ») le dit dès la modale, champ mis en évidence — au lieu d'un refus après coup.
  const adresseAChoisir = !ficheAnnexe && b.adresse.trim() !== '' && refusAdresseBienEcran(avecConfirmation('bien', adrBien), adrBienTouchee) === MOTIF_ADRESSE_BIEN_A_CHOISIR;
  const entreesBase = Object.entries(adresseAChoisir
    ? { ...baseManque, adresse: `Choisissez l’adresse du ${famille === null ? 'bien' : NOM_FAMILLE[famille as Famille]} dans la liste proposée.` } : baseManque);
  // 🔴🔴 (Arno, 13/12/2026) un copropriétaire non client encore ouvert (ajout ou modification) : à valider ou annuler avant d'enregistrer
  const coproEnCours = continuite === undefined && modification === undefined && (ajoutCopro || nouveauxCopro.some((x) => x.ouverte));
  const manque: Record<string, string> = Object.fromEntries([
    ...entreesBase.filter(([k]) => SECTION_BIEN.includes(k)),
    ...(coproEnCours ? [['coproEnCours', MOTIF_COPRO_EN_COURS]] : []),
    ...(obligations.surfaceCarrez !== undefined ? [['surfaceCarrez', obligations.surfaceCarrez]] : []),
    ...entreesBase.filter(([k]) => !SECTION_BIEN.includes(k) && k !== 'enGestion'),
    // 🔴 (Arno, 04/12/2026) un montant de taxe foncière saisi : l'année de l'avis doit être CONFIRMÉE (un clic dans la case, ou une année tapée)
    ...(tfMontantSaisi && anneeTfAConfirmer(tf) ? [['taxeFonciereAnnee', MOTIF_ANNEE_A_CONFIRMER]] : []),
    ...(obligations.chargesCopro !== undefined ? [['chargesCopro', obligations.chargesCopro]] : []),
    ...(obligations.copropriete !== undefined ? [['copropriete', obligations.copropriete]] : []),
    ...entreesBase.filter(([k]) => k === 'enGestion'),
    // 🔴🔴 (Arno, 13/12/2026) un bien en gestion : son taux de gestion lisible (pré-rempli à 4,5 % HT ; vidé ou illisible, il manque)
    // 🔴🔴 (Arno, 13/12/2026) le mandat de gestion d'un bien en gestion : son N° et sa date de signature (valide, jamais dans le futur), obligatoires
    ...(modification === undefined && enGestionSaisi === true ? Object.entries(manquesMandatGestion(mandats.gestion, aujourdhui)) : []),
    // « Modifier » : au passage en gestion, ou quand on modifie le mandat de gestion du bien (sinon un bien sans N° ni date n'est jamais bloqué)
    ...(refusMandatPassage !== null ? Object.entries(manquesMandatGestion(transition?.mandat ?? null, aujourdhui)) : []),
    ...(refusMandatBien !== null ? Object.entries(manquesMandatGestion(mandatBienSaisi, aujourdhui)) : []),
    ...(modification === undefined && enGestionSaisi === true && !tauxCreationVerifie.ok ? [['tauxGestion', tauxCreationVerifie.motif]] : []),
    // la date du mandat d'un bien loué est la date de signature du mandat de gestion (son manque est dit là, une seule fois)
    ...Object.entries(questionOccupe ? manquesRentreOccupe({ enGestion: enGestion ?? true, disponible: occupeDisponible, entreOccupe, dateMandat: dateMandatVue }) : {})
      .filter(([k]) => k !== 'dateMandat'),
  ]);
  /** ce que la modification exige aussi (les autres manques n'y sont qu'une information) */
  const obligationsManquantes = Object.values(obligations);
  const signale = (k: string): boolean => manque[k] !== undefined && (tente || (tenteObligations && k in obligations));
  const manqueDe = (k: string): React.ReactNode => (signale(k) ? <p className="loc-manque" role="alert">{manque[k]}</p> : null);
  // La liste de « Reste à renseigner » (barre du bas) : la ligne, son compteur et la bulle la lisent toutes trois.
  const manquesLigne = Object.values(manque).map((m) => m.replace(/\.$/, ''));

  /* ══ 🔴🔴 (Arno, 05/12/2026) LA MODALE « IL MANQUE DES INFORMATIONS » — DEMANDE DE COMPLÉMENTS AU PROPRIÉTAIRE ══════════════════════════════════
     Seul le SOCLE bloque (propriétaire, famille, adresse — plus une saisie incohérente, et le statut gardé en attendant Arno) ; tout le reste
     peut manquer : la modale le dit, le fait remplir sur place, ou le fait demander au propriétaire (docs/COMPLEMENT_PROPRIETAIRE.md). */
  const manquesComplementBien = (): string[] => {
    if (ficheAnnexe || famille === null) return [];
    // 🔴 (Arno, 14/12/2026) le « N° de place » d'un parking est sa porte (le complément le demande sous ce nom)
    const m = manquesBienComplement({ famille, etage: b.etage, porte: b.porte, numeroPlace: b.porte, ascenseur, typeLogement: type, typeLocal, parkingType, parkingSituation, meuble, nombrePieces: b.nombrePieces,
      surfaceHabitableM2: b.surfaceHabitableM2, surfaceCarrezM2: b.surfaceCarrezM2, surfaceM2: b.surfaceM2, copropriete, numLotCopro: b.numLotCopro, idFiscal: b.idFiscal,
      syndic: syndic?.id ?? null, chargesCopro, epoqueConstruction: b.epoqueConstruction, chauffage: b.chauffage, dpeClasse: b.dpeClasse, dpeDate: b.dpeDate,
      assurancePno, pnoDateAnniversaire: b.pnoDateAnniversaire, entretien: entretien.aPrevoir,
      // 🔴 (Arno, 05/12/2026) désormais demandables : l'immeuble (bâtiment, escalier, digicode, AG), la précision d'accès, la surface extérieure, la taxe foncière
      batiment: b.batiment, escalier: b.escalier, precisionAcces: b.precisionAcces, surfaceExterieureM2: b.surfaceExterieureM2, derniereAg: b.derniereAg,
      digicode: digicode !== null || digiEnvoi !== null ? 'connu' : null,
      taxeFonciereMontant: avecTaxeFonciere ? tf.montant : 'sans objet', taxeFonciereAnnee: avecTaxeFonciere ? tf.annee : 'sans objet' });
    // seulement ce que CETTE fiche montre (une fiche existante sans PNO, sans copropriété… ne fait rien demander de ce qu'elle n'a pas)
    return [...m.filter((k) => !((k === 'copropriete' || k === 'numLotCopro' || k === 'syndic') && !montre('avecCopropriete'))
      && !(k === 'chargesCopro' && !montre('avecCharges')) && !((k === 'assurancePno' || k === 'pnoDateAnniversaire') && !montre('avecPno'))
      && !(k === 'idFiscal' && !montre('avecIdFiscal')) && !(k === 'entretien' && !avecEntretienEncadre)), ...manquesAnnexesComplement()];
  };
  /**
   * 🔴🔴 (Arno, 05/12/2026) « S'il manque des informations, quelles qu'elles soient, on doit pouvoir les demander au propriétaire, annexes comprises » :
   * chaque annexe incomplète, désignée par son RANG dans le formulaire (bien à créer : elle n'a pas encore de fiche) ou par sa fiche (bien existant).
   * Une annexe ajoutée dans « Modifier » n'a pas encore de fiche : elle se demandera à la prochaine fois (son rang ne désigne rien de sûr).
   */
  const repereAnnexe = (a: Annexe, i: number): string | null => (a.id !== undefined && a.id !== null ? String(a.id) : modification === undefined ? `x${i}` : null);
  const manquesAnnexesComplement = (): string[] => (ficheAnnexe || !avecAnnexes ? [] : annexes.flatMap((a, i) => {
    if (a.sortir === true) return [];
    const repere = repereAnnexe(a, i);
    return repere === null ? [] : manquesAnnexe({ repere, categorie: a.categorie, autreAdresse: a.autreAdresse, adresse: a.adresse, etage: a.etage, porte: a.porte,
      numLotCopro: a.numLotCopro, parkingType: a.parkingType, parkingSituation: a.parkingSituation }, montre('avecCopropriete') ? copropriete : false);
  }));
  /**
   * 🔴🔴 (Arno, 14/12/2026) « pour la demande d'AGO il faut pouvoir demander la dernière AGO et la prochaine AGO (si elle est connue) […] On doit pouvoir
   * cocher les deux » : le bloc AGO de la modale propose ses DEUX cases même quand rien n'y manque — tant que la copropriété n'est pas « Non » et que
   * la fiche la montre (jamais pour une annexe). Le décompte de charges reste au sélecteur (hors fiche du bien).
   */
  const proposablesComplementBien = (): string[] => (ficheAnnexe || famille === null || !montre('avecCopropriete') ? []
    : proposablesDuBien({ copropriete }, { decompte: false }));
  /** Ouvre la modale s'il manque quelque chose (ou si le socle bloque) ; faux : rien ne manque, l'enregistrement continue. */
  const ouvrirComplement = async (bloquants: string[]): Promise<boolean> => {
    const mb = manquesComplementBien();
    let info: InfoComplement;
    if (modification !== undefined) info = await chargerInfoComplement({ lotId: modification.lotId });
    else if (continuite !== undefined) {
      const existants = (continuite.proprietairesACreer.existants ?? []).filter((x) => Number.isInteger(x));
      const lu = await chargerInfoComplement({ ids: existants, adresse: b.adresse });
      info = { ...lu, proprietaires: [...proprietairesDesCartes(continuite.proprietairesACreer.cartes ?? []), ...lu.proprietaires] };
    } else info = await chargerInfoComplement({ ids: proprietaires.map((p) => p.id), adresse: b.adresse });
    if (bloquants.length === 0 && mb.length === 0 && !info.proprietaires.some((p) => p.manques.length > 0)) return false;
    proprietairesModale.current = info.proprietaires;
    suiteComplementRef.current = null;
    setComplement({ bloquants, manquesBien: mb, proposees: proposablesComplementBien(), info });
    return true;
  };
  /** Ce que le collaborateur a rempli dans la modale, posé dans le formulaire (il part avec l'enregistrement, comme une saisie du formulaire). */
  const appliquerValeursBien = (v: Record<string, string>): void => {
    const TEXTES = ['etage', 'porte', 'batiment', 'escalier', 'precisionAcces', 'surfaceExterieureM2', 'derniereAg', 'nombrePieces', 'surfaceHabitableM2', 'surfaceCarrezM2', 'surfaceM2', 'numLotCopro', 'idFiscal', 'epoqueConstruction', 'chauffage',
      'dpeClasse', 'dpeDate', 'pnoDateAnniversaire'];
    const textes = Object.entries(v).filter(([k]) => TEXTES.includes(k));
    if (textes.length > 0) setB((x) => ({ ...x, ...Object.fromEntries(textes) }));
    // 🔴 (Arno, 14/12/2026) le « N° de place » d'un parking, rempli dans la modale : c'est sa porte (sinon la saisie se perdrait)
    if ((v.numeroPlace ?? '').trim() !== '') setB((x) => ({ ...x, porte: v.numeroPlace! }));
    // 🔴 (Arno, 14/12/2026) la « Dernière AGO » du bloc « Assemblée générale (AGO) », remplie dans la modale : la date de dernière AG du formulaire
    if ((v.agoDerniere ?? '').trim() !== '') setB((x) => ({ ...x, derniereAg: v.agoDerniere! }));
    // 🔴 (Arno, 05/12/2026) un étage inhabituel confirmé dans la modale : il ne se redemande pas à l'enregistrement
    if (v[`etage${SUFFIXE_CONFIRME}`] === '1' && (v.etage ?? '').trim() !== '') confirmes.current.add(`etage|${v.etage!.trim()}`);
    const ouiNon = (k: string): boolean | null => (v[k] === 'oui' ? true : v[k] === 'non' ? false : null);
    if (v.typeLogement) setType(v.typeLogement as TypeLogement);
    if (v.typeLocal) setTypeLocal(v.typeLocal as TypeLocal);
    if (v.parkingType) setParkingType(v.parkingType as TypeParking);
    if (v.parkingSituation) setParkingSituation(v.parkingSituation as SituationParking);
    if (ouiNon('ascenseur') !== null) setAscenseur(ouiNon('ascenseur'));
    if (ouiNon('meuble') !== null) setMeuble(ouiNon('meuble'));
    if (ouiNon('copropriete') !== null) setCopropriete(ouiNon('copropriete'));
    if (ouiNon('assurancePno') !== null) setAssurancePno(ouiNon('assurancePno'));
    if (v.chargesCopro === 'proprietaire' || v.chargesCopro === 'agence') setChargesCopro(v.chargesCopro);
    // 🔴 (Arno, 05/12/2026) les rubriques d'ANNEXE remplies dans la modale : posées dans l'annexe du formulaire (l'adresse, choisie dans la liste)
    annexes.forEach((a, i) => {
      const repere = repereAnnexe(a, i);
      if (repere === null) return;
      const lu = (champ: string): string | undefined => {
        const k = Object.keys(v).find((x) => { const c = lireCleAnnexe(x.replace(/_(voie|codePostal|commune)$/, '')); return c !== null && c.repere === repere && (x.endsWith(`_${champ}`)); });
        return k === undefined ? undefined : v[k];
      };
      const maj: Partial<Annexe> = {};
      for (const [champ, cle] of [['etage', 'etage'], ['porte', 'porte'], ['numLotCopro', 'numLotCopro']] as const) { const x = lu(champ); if (x !== undefined && x.trim() !== '') maj[cle] = x; }
      if (maj.etage !== undefined && lu(`etage${SUFFIXE_CONFIRME}`) === '1') confirmes.current.add(`annexe-${a.cle}|${maj.etage.trim()}`);
      const sit = lu('parkingSituation'); if (sit) maj.parkingSituation = sit as SituationParking;
      const typ = lu('parkingType'); if (typ) maj.parkingType = typ as TypeParking;
      const voie = lu('adresse_voie'); const cp = lu('adresse_codePostal'); const commune = lu('adresse_commune');
      if (voie && cp && commune) Object.assign(maj, { adresse: voie, codePostal: cp, commune, adresseVerifiee: true, adresseNature: 'liste', horsListeConfirme: false });
      if (Object.keys(maj).length > 0) changerAnnexe(i, (x) => ({ ...x, ...maj }));
    });
  };
  /** « Un message qui dit quoi remplir et défile jusqu'au bloc » (Arno, 18/10/2026) : le premier manque, dans l'ordre du formulaire. */
  const defilerAuPremierManque = (): void => {
    setTimeout(() => {
      const premier = document.querySelector('.loc-page .loc-manque');
      // Le bloc entier s'il tient à l'écran ; sinon le message lui-même (jamais caché sous la barre collante au téléphone).
      const conteneur = premier?.closest('.loc-dpe-pno-bloc, .loc-sous-section, .loc-section') ?? null;
      const bloc = conteneur !== null && conteneur.getBoundingClientRect().height < window.innerHeight * 0.6 ? conteneur : premier;
      const reduit = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (bloc instanceof HTMLElement && typeof bloc.scrollIntoView === 'function') bloc.scrollIntoView({ block: 'center', behavior: reduit ? 'auto' : 'smooth' });
    }, 0);
  };
  // « Valider sans envoyer » / « Enregistrer et envoyer » : l'enregistrement reprend APRÈS que les valeurs de la modale sont posées (rendu suivant).
  useEffect(() => {
    if (reprendreApresComplement === 0) return;
    if (modification !== undefined) void validerModification(true); else void enregistrer({ apresComplement: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- relancé une fois par choix dans la modale
  }, [reprendreApresComplement]);

  /** « Corriger » : le champ du n° de mandat visible reprend la main. */
  const focusMandat = (): void => {
    const champ = [...document.querySelectorAll<HTMLInputElement>('[data-mandat-numero], [data-mandat-bien-numero], [data-mandat-propose] input')].find((x) => x.closest('[inert], [aria-hidden="true"]') === null);
    champ?.scrollIntoView?.({ block: 'center' }); champ?.focus();
    // la fenêtre refermée rend le focus à ce qui l'avait ouverte : le champ le reprend juste après
    setTimeout(() => { champ?.focus(); }, 60);
  };
  /**
   * Avant tout envoi : l'étage du bien et de chaque annexe (nouveau ou changé), et les digicodes saisis, s'ils sont inhabituels → la modale « Modifier » /
   * « Confirmer », l'une après l'autre. Une valeur déjà enregistrée et inchangée ne se redemande pas. Faux : « Modifier » (le focus revient au champ).
   */
  const confirmerSaisies = async (): Promise<boolean> => {
    const l: (SaisieAConfirmer & { cle: string })[] = [];
    const avantBien = modification?.lecture.encart.valeurs.etage ?? '';
    if (b.etage.trim() !== '' && b.etage.trim() !== avantBien.trim()) {
      l.push({ cle: `etage|${b.etage.trim()}`, sorte: 'etage', valeur: b.etage, champ: () => document.querySelector<HTMLElement>('[data-etage-repere="bien"] input') });
    }
    if (avecAnnexes) for (const a of annexes) {
      const avant = a.id !== undefined && a.id !== null ? (modification?.lecture.annexes.find((x) => x.id === a.id)?.etage ?? '') : '';
      if (a.etage.trim() !== '' && a.etage.trim() !== avant.trim()) {
        l.push({ cle: `annexe-${a.cle}|${a.etage.trim()}`, sorte: 'etage', valeur: a.etage, champ: () => document.querySelector<HTMLElement>(`[data-etage-repere="annexe-${a.cle}"] input`) });
      }
    }
    for (const code of digicodesToutEnLettres(digiEnvoi)) l.push({ cle: `digicode|${code}`, sorte: 'digicode', valeur: code });
    const restants = l.filter((x) => !confirmes.current.has(x.cle));
    if (!(await demanderConfirmation(restants))) return false;
    for (const x of restants) confirmes.current.add(x.cle);
    return true;
  };
  const enregistrer = async (options: { confirmeDoublon?: boolean; confirmeMandat?: boolean; apresComplement?: boolean;
    /** 🔴🔴 (17/12/2026) la clé d'un « Réessayer maintenant » après dix minutes sans serveur ; absente : une clé neuve (un clic volontaire) */
    cle?: string | null } = {}): Promise<void> => {
    if (modification !== undefined) { await validerModification(); return; }
    if (enCours.current || enregistre !== null) return;
    dernieresOptions.current = { ...(options.confirmeDoublon !== undefined ? { confirmeDoublon: options.confirmeDoublon } : {}), ...(options.confirmeMandat !== undefined ? { confirmeMandat: options.confirmeMandat } : {}),
      ...(options.apresComplement !== undefined ? { apresComplement: options.apresComplement } : {}) };
    // 🔴🔴 (Arno, 18/11/2026) continuité : ce que l'écran du dessus exige d'abord (une carte client enregistrée, aucune carte ouverte, l'origine)
    if (continuite !== undefined && (continuite.empeche ?? null) !== null) {
      setMotif(continuite.empeche ?? null); setIssue({ sorte: 'erreur', cause: 'champs', motif: continuite.empeche ?? null }); return;
    }
    // Une sélection cochée mais pas rattachée : jamais d'enregistrement silencieux sans elle (Arno, 21/10/2026).
    if (enChoix !== null && selectionEnAttente.current !== null) {
      setIssue({ sorte: 'selection' });
      journalEchec('selection', 'Propriétaire sélectionné sans « Rattacher la sélection ».');
      return;
    }
    setTente(true);
    // 🔴 (Arno, 04/12/2026) la taxe foncière : montant facultatif ; saisi, l'année de l'avis est obligatoire (rien n'est créé sinon)
    const refusTf = tfMontantSaisi ? refusSaisieTf(tf, [], jourDeLEcran()) : null;
    if (refusTf !== null) { setIssue({ sorte: 'erreur', cause: 'champs', motif: refusTf }); return; }
    // 🔴🔴 (Arno, 05/12/2026) seul le SOCLE bloque ; le reste passe par la modale « Il manque des informations » (remplir, ou demander au propriétaire).
    // Un nouvel essai qui suit la modale (ou un doublon / un mandat confirmés) ne la rouvre pas.
    const bloquants = Object.entries(manque).filter(([k, m]) => manqueBloquant(k, m)).map(([, m]) => m.replace(/\.$/, ''));
    if (options.apresComplement !== true && options.confirmeDoublon !== true && options.confirmeMandat !== true) {
      setMotif(null);
      enCours.current = true;
      let ouverte = false;
      try { ouverte = await ouvrirComplement(bloquants); } finally { enCours.current = false; }
      if (ouverte) {
        if (bloquants.length > 0) journalEchec('champs', `Il manque : ${bloquants.join(' · ')}.`);
        return;
      }
    } else if (bloquants.length > 0) {
      setComplement({ bloquants, manquesBien: [], proposees: [], info: { disponible: false, motifIndisponible: null, copieA: null, proprietaires: [] } });
      return;
    }
    if (!(await confirmerSaisies())) return;
    const v = verifierChampsBien({ ...b, etageConfirme: etageConfirme('etage', b.etage) });
    if (!v.ok) { setMotif(v.motif); setIssue({ sorte: 'erreur', cause: 'saisie', motif: v.motif }); journalEchec('saisie', v.motif); return; }
    if (!adressesPretes()) return;
    enCours.current = true;
    setEnvoi(true);
    // 🔴🔴 (Arno, 18/11/2026) continuité : les fiches ET le bien, en UN seul enregistrement (tout ou rien) ; ce que l'écran du dessus exige d'abord
    // 🔴🔴 (17/12/2026) une clé par clic (la création envoie le mail du nouveau mandat) ; le même corps repart tant que le serveur n'est pas atteint
    const r = await envoyerGesteMail(g, { prefixe: continuite !== undefined ? 'proprietaires-et-bien-creer' : 'bien-creer', cle: options.cle ?? null,
      libelle: continuite !== undefined ? 'Création des propriétaires et du bien (mail du nouveau mandat)' : 'Création du bien (mail du nouveau mandat)', corps: {
      ...(continuite !== undefined ? { action: 'creer-proprietaires-et-bien', proprietaires: continuite.proprietairesACreer }
        : { action: 'creer-bien', proprietaireIds: proprietaires.map((p) => p.id),
          // 🔴🔴 (Arno, 13/12/2026) les copropriétaires non clients ajoutés sur place : créés avec le bien, après les propriétaires choisis
          ...(nouveauxCopro.length > 0 ? { nouveauxCoproprietaires: nouveauxCopro.map((x) => ({ champs: x.champs, origine: x.origine === null ? null : corpsOrigineProprietaire(x.origine),
            // 🔴🔴 (Arno, 13/12/2026) « Continuer la création » malgré un doublon signalé : le serveur la crée, et son journal le dit
            ...(x.doublonConfirme === true ? { confirmeDoublon: true } : {}) })) } : {}) }),
      contactsExistants: contactsExistants.map((c) => c.id), enGestion,
      // 🔴 Arno (26/10/2026, 430) — la réponse, et la date du mandat (Oui) : la date d'entrée de la gestion dans le suivi.
      ...(questionOccupe && occupeDisponible && entreOccupe !== null ? { entreOccupe, ...(entreOccupe ? { dateMandat: dateMandatVue } : {}) } : {}),
      ...(options.confirmeDoublon === true ? { confirmeDoublon: true } : {}),
      ...(options.confirmeMandat === true ? { confirmeMandat: true } : {}),
      // 🔴 (Arno, 17/11/2026) les PV d'AG saisis avant l'enregistrement : rattachés à la copropriété du bien, dans sa transaction
      ...(pvEnAttente.length > 0 ? { pvAg: pvEnAttente } : {}),
      // Seul le mandat du choix FINAL (Oui → gestion, Non → transaction locative) ; rien s'il n'est pas saisi.
      ...(enGestionSaisi !== null ? (() => {
        const sorte: SorteMandat = enGestionSaisi ? 'gestion' : 'transaction';
        const m = mandats[sorte];
        return (m.numero ?? '').trim() !== '' || m.signeLe !== null ? { mandat: { sorte, numero: (m.numero ?? '').trim(), signeLe: m.signeLe ?? '' } } : {};
      })() : {}),
      // 🔴🔴 (Arno, 13/12/2026) le taux de gestion d'un bien EN GESTION (pré-rempli au réglage de l'agence), sur la ligne du bien
      ...(enGestionSaisi === true && tauxCreationVerifie.ok
        ? { tauxGestion: { tauxHt: tauxCreationVerifie.tauxHt, base: tauxCreationVerifie.base } } : {}),
      // 🔴 25/10/2026 — seuls les champs du chemin CHOISI partent (ceux des autres familles sont retirés de l'envoi).
      logement: restreindreAuChemin({ ...b, syndicId: syndic === null ? '' : String(syndic.id), famille, typeLogement: type, typeLocal, parkingSituation, parkingType, meuble, ascenseur, digicode,
        assurancePno, pnoDateAnniversaire: assurancePno === true ? b.pnoDateAnniversaire : '', ...(famille === 'parking' ? {} : versEnvoiEntretien(entretien)),
        // 🔴 (Arno, 01/12/2026, 22h52) la périodicité de la PNO ; la taxe foncière (le 15/10 n'est qu'une proposition de la saisie : rien d'écrit sans « Enregistrer »)
        pnoPeriodiciteMois: assurancePno === true ? b.pnoPeriodicite : '',
        // 🔴 (Arno, 04/12/2026) la date anniversaire et la périodicité de la taxe foncière ne se saisissent plus ici (Paramètres › Suivis, pour tous les biens)
        ...(chargesCopro === null ? {} : { chargesCopro }), ...(copropriete === null ? {} : { copropriete }),
        ...(digiEnvoi !== null ? { digicodesBien: digiEnvoi } : {}),
        // 🔴🔴 (Arno, 05/12/2026) l'étage inhabituel et le digicode sans chiffre, confirmés dans la modale
        ...(etageConfirme('etage', b.etage) ? { etageConfirme: true } : {}), ...(digicodeConfirme() ? { digicodeConfirme: true } : {}),
        // 🔴 (« Adresses uniformisées », lot 3) ce que l'écran dit de l'adresse : choisie dans la liste, ou « hors liste » confirmée ; « sans numéro » confirmée
        ...(adrBienTouchee ? { adresseSaisie: metaAdresseBien(avecConfirmation('bien', adrBien)) } : {}) } as Record<string, unknown>, famille as FamilleBien | null),
      syndic: syndic === null ? null : { id: syndic.id, contactsIds: syndic.contactsIds, nouveauxContacts: syndic.nouveauxContacts },
      contacts: continuite !== undefined ? continuite.contacts : contacts,
      annexes: avecAnnexes ? annexes.map((a, i) => {
        const { categorie, etage, numLotCopro, porte, nomAnnexe, annotation, detachee, parkingSituation: s, parkingType: t, autreAdresse, adresse, codePostal, commune } = a;
        return {
          categorie, etage, numLotCopro, porte, parkingSituation: s, parkingType: t, autreAdresse, annotation, detachee,
          ...(etageConfirme(`annexe-${a.cle}`, etage) ? { etageConfirme: true } : {}),
          ...(categorie === 'autre' ? { nomAnnexe } : {}),
          ...(autreAdresse ? { adresse, codePostal, commune, adresseSaisie: metaAdresseBien(avecConfirmation(`annexe-${i}`, adrAnnexe(a))) } : {}),
        };
      }) : [],
    } });
    enCours.current = false;
    setEnvoi(false);
    if (r.reprise === 'limite') return; // dix minutes sans serveur : la ligne « non abouti » le dit, « Réessayer maintenant » reprend la MÊME clé
    // Arno (21/10/2026) — ANTI-DOUBLON : « Ce bien semble déjà exister » (rien n'est créé) ; « Créer quand même » repasse.
    // 🔴🔴 Arno (18/11/2026, « Mandat par bien ») — le n° est déjà celui d'un autre bien de ce propriétaire : la fenêtre (rien n'est créé)
    if (r.etat === 'mandat_a_confirmer') {
      setIssue({ sorte: 'mandat', motif: r.motif ?? '', options: options.confirmeDoublon === true ? { confirmeDoublon: true } : {} });
      return;
    }
    if (r.etat === 'doublon') {
      // 🔴🔴 (Arno, 15/12/2026, 14h10) CERTAIN (même lot, ou même étage et même porte) : refusé, sans « Créer quand même » ; POSSIBLE : l'avertissement
      const d = r.data as { lotId?: number; certain?: boolean } | undefined;
      setIssue({ sorte: 'doublon', motif: r.motif ?? 'Un bien pareil existe déjà pour ce propriétaire.', lotId: Number(d?.lotId), certain: d?.certain === true });
      return;
    }
    // 🔴🔴 (Arno, 13/12/2026) un copropriétaire non client en doublon, vu par le serveur à l'enregistrement : rien n'est créé — le comparatif s'ouvre
    if (r.etat === 'doublon_proprietaire') {
      const d = r.data as { carte?: number; fiches?: { id?: number }[] } | undefined;
      const x = nouveauxCopro[Number(d?.carte)];
      const fiches = x === undefined ? [] : await lireFichesComparees((d?.fiches ?? []).map((f) => Number(f.id)).filter((n) => Number.isInteger(n)));
      if (x !== undefined && fiches.length > 0) { setDoublonServeur({ cle: x.cle, fiches }); return; }
      setMotif(r.motif ?? null);
      setIssue({ sorte: 'erreur', cause: 'saisie', motif: r.motif ?? null });
      return;
    }
    if (r.motif !== null) {
      const dit = continuite !== undefined ? `${r.motif} Rien n’est enregistré : ni les propriétaires, ni le bien.` : r.motif;
      setMotif(dit);
      setIssue({ sorte: 'erreur', cause: r.cause ?? 'saisie', motif: dit });
      return;
    }
    oublierContactsEnAttente();
    const id = (r.data as { logementId?: number } | undefined)?.logementId;
    const cible = id !== undefined ? `/admin/location/bien/${id}` : '/admin/location/proprietaires';
    setEnregistre(cible);
    // Arno (18/10/2026) : le mail « nouveau mandat » n'est jamais bloquant — mais s'il n'est pas parti, on le DIT (modale et page).
    const echec = [phraseMail(r.mail), (r.data as { mandatRefus?: string | null } | undefined)?.mandatRefus ?? null].filter((x) => x !== null).join(' ') || null;
    if (echec !== null) setMailEchec({ phrase: echec, cible });
    // Arno (21/10/2026, 404) : le dossier Drive du bien n'est jamais bloquant — s'il n'a pas pu être créé, on le DIT (la fiche
    // propose « Créer le dossier »).
    const drive = r.drive !== undefined && !r.drive.ok
      ? `Dossier Drive à créer : ${r.drive.motif ?? 'le Drive n’a pas répondu'}. Ouvrez la fiche du bien et cliquez « Créer le dossier ».` : null;
    // 🔴 (Arno, 04/12/2026) le montant de la taxe foncière, dans l'historique du bien qui vient d'être créé ; un échec n'annule rien : il est DIT
    let noteTf: string | null = null;
    if (tfMontantSaisi && id !== undefined && typeof lireMontantTf(tf.montant) === 'number') {
      const t = await enregistrerTf({ lotId: id, annee: tf.annee.trim(), montant: tf.montant });
      if (t.etat !== 'ok') noteTf = `Taxe foncière non enregistrée : ${t.motif ?? 'erreur'} Saisissez-la depuis la fiche du bien (« Modifier »).`;
    }
    // Arno (21/10/2026) : le succès s'ouvre en modale (résumé, « Voir la fiche du bien », « Créer un autre bien », « Fermer »).
    const notes = [echec, drive, noteTf].filter((x): x is string => x !== null);
    // 🔴🔴 (Arno, 05/12/2026) la suite de la modale : l'identité remplie pour un propriétaire, puis la demande de compléments (jamais bloquantes, DITES)
    let envoiPhrase: string | undefined;
    const choix = suiteComplementRef.current;
    suiteComplementRef.current = null;
    if (choix !== null && id !== undefined) {
      const sc = await suiteComplement(choix, id, proprietairesModale.current);
      notes.unshift(...sc.notes);
      if (sc.demande !== null) {
        envoiPhrase = `${phraseEnvoi(continuite !== undefined ? 'Le propriétaire et le bien sont enregistrés.' : 'Le bien est enregistré.', sc.demande)}`
          + (sc.demande.copie ? ` Une copie, avec le lien désactivé, vous a été envoyée${sc.demande.copieA !== null ? ` (${sc.demande.copieA})` : ''}.` : '');
      }
    }
    /* 🔴 Arno (26/10/2026, 430) — RENTRÉ OCCUPÉ : dans la foulée, le formulaire complet « Nouveau locataire » pour le locataire en place. Une
       note à lire (mail, Drive) : la modale d'abord, avec « Saisir le locataire en place » en premier geste. */
    const suite = questionOccupe && entreOccupe === true && id !== undefined ? lienLocataireEnPlace(id) : undefined;
    if (suite !== undefined && notes.length === 0 && envoiPhrase === undefined) { window.location.assign(suite); return; }
    setIssue({ sorte: 'succes', cible, notes, ...(suite !== undefined ? { suite } : {}), ...(envoiPhrase !== undefined ? { envoiPhrase } : {}) });
  };
  // « Rattacher et enregistrer » : dès que la sélection est posée (panneau refermé, cartes ajoutées), l'enregistrement repart.
  useEffect(() => {
    if (!enregistrerApresRattachement || enChoix !== null) return;
    setEnregistrerApresRattachement(false);
    void enregistrer();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- relancé UNE fois, quand le panneau s'est refermé sur les cartes posées
  }, [enregistrerApresRattachement, enChoix, proprietaires]);
  const nomsProprietaires = (continuite !== undefined ? continuite.proprietaires.map((p) => p.nom) : proprietaires.map((p) => p.nom)).filter((x) => x).join(', ');
  const adresseComplete = [b.adresse, [b.codePostal, b.commune].filter((x) => x).join(' ')].filter((x) => x.trim() !== '').join(', ');

  const resultats = recherche.etat.etat === 'ok' ? liste(recherche.etat.data).filter((r) => !proprietaires.some((p) => p.id === r.id)) : [];
  // La numérotation suit les sections AFFICHÉES (un parking nu n'a ni annexes ni caractéristiques complémentaires).
  // Arno (23/10/2026) : en modification, le bloc 1 « Propriétaire(s) » n'apparaît pas, et les suivants GARDENT leur numéro (2, 3, 4…).
  const sections = [...(continuite !== undefined ? [] : ['proprietaires']), 'bien', 'adresse', 'copro', ...(avecAnnexes ? ['annexes'] : []), 'complements', 'commentaires', 'gestion'];
  const n = (cle: string): number => sections.indexOf(cle) + 1;

  return (
    // noValidate : les refus sont ceux de la règle (`bienComplet.ts`), dits sous chaque champ — jamais la bulle du navigateur
    // (la date du DPE porte `max` = aujourd'hui pour griser le futur dans le sélecteur).
    <form className="loc-page loc-ample" noValidate onSubmit={(e) => { e.preventDefault(); complementApres.current = false; void enregistrer(); }}>
      <style>{CSS_CHAMP_CODE_DIGICODE + CSS_LOCATION_ECRANS + CSS_LOCATION_CREATION + CSS_CARTES + CSS_RATTACHEMENT + CSS_NOUVEAU_COPRO + CSS_CHAMP_ADRESSE + CSS_ADRESSE_BIEN + CSS_CHAMP_FLECHES + CSS_ENTRETIEN + CSS_TAXE_FONCIERE + CSS_ZONE_AUTO + CSS_ANNEXE_CARTE + CSS_DPE_PNO + CSS_FETE + CSS_RENTRE_OCCUPE}</style>
      {modaleConfirmation}
      {modification !== undefined ? (
        <>
          {/* Arno (23/10/2026) : la page « Ajouter un nouveau bien », à l'identique, sans le bloc « Propriétaire(s) » (le bien y est
              déjà rattaché) ; tout est pré-rempli. */}
          <EnTeteLocation titre="Modifier le bien" retourVers={modification.dansModale === true ? { ...modification.retour, surClic: annulerModification } : modification.retour}
            sous={<>Toutes les informations du bien, pré-remplies. « Enregistrer les modifications » montre d’abord ce qui change (ancienne valeur → nouvelle valeur), puis enregistre.</>}
            /* 🔴🔴 (Arno, 14/12/2026) LE bouton de l'écran Compléments (la page seulement, jamais la modale) — le soir : « justifié à droite de la ligne de
               titre "Modifier le bien". On va gagner de l'espace en hauteur. » Sa ligne sous le titre a disparu ; au téléphone, sous le titre. */
            {...(modification.demandeComplement !== undefined ? { actionTitre: (
              <div className="mfb-faire-demande" data-complement-modifier>
                <BoutonFaireDemande ouvert={modification.demandeComplement.ouvert} onClick={demanderComplement} donnees={{ 'data-complement-modifier-bouton': modification.lotId }} />
              </div>
            ) } : {})} />
          {conflit && (
            <div className="mfb-conflit" role="alert" data-conflit-version>
              <span>{modification.detailConflit ?? 'Ce bien a été modifié par ailleurs — recharger ?'}</span>
              <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={modification.onRecharger} data-recharger>Recharger</button>
              <span className="mfb-note">Recharger reprend les valeurs enregistrées ; la saisie en cours est abandonnée.</span>
            </div>
          )}
        </>
      ) : continuite === undefined ? (
        <EnTeteLocation titre="Ajouter un nouveau bien"
          sous={<>Obligatoires : au moins un propriétaire, l’adresse, la famille du bien et son type ; pour un logement ou un local, le DPE et l’entretien à prévoir ; et si le bien est en gestion <span className="loc-oblig">*</span>. Tout le reste se complète plus tard.</>} />
      ) : (
        <section className="loc-section loc-rappel" aria-labelledby="loc-rappel-titre" data-rappel-proprietaires>
          <h3 id="loc-rappel-titre">Le bien de ce nouveau propriétaire</h3>
          <p className="loc-section-phrase">Rattachés d’office (lecture seule — à modifier dans les cartes ci-dessus) :</p>
          <ul className="loc-rappel-liste">
            {continuite.proprietaires.map((p, i) => <li key={`p${i}`}><BadgeCarte cote="proprietaire" sorte="client" /> <strong>{p.nom}</strong></li>)}
            {continuite.contacts.map((c, i) => (
              <li key={`c${i}`}><BadgeCarte cote="proprietaire" sorte="contact" /> <strong>{[(c.nom ?? '').toUpperCase(), c.prenom].filter((x) => x).join(' ')}</strong>{c.qualite ? ` · ${c.qualite}` : ''}</li>
            ))}
          </ul>
          <p className="loc-muet" style={{ margin: 0 }}>Obligatoires : l’adresse, la famille du bien et son type ; pour un logement ou un local, le DPE et l’entretien à prévoir <span className="loc-oblig">*</span>. Un seul « Enregistrer le bien » crée les fiches puis le bien.</p>
        </section>
      )}

      {continuite === undefined && modification === undefined && <section className="loc-section" aria-labelledby="loc-b1">
        <h3 id="loc-b1"><PastilleBloc n={n('proprietaires')} />Propriétaire(s) <span className="loc-oblig">*</span></h3>
        <label className="loc-recherche" aria-label="Chercher un propriétaire">
          <span aria-hidden="true">🔎</span>
          <input type="search" value={texte} onChange={(e) => setTexte(e.target.value)}
            placeholder="Chercher un propriétaire : nom, prénom, téléphone, e-mail, ou adresse d’un bien du portefeuille" />
        </label>
        {terme.length >= 2 && (recherche.etat.etat !== 'ok' ? <EtatLecture etat={recherche.etat} /> : resultats.length === 0
          ? <p className="loc-muet">Aucun propriétaire ne correspond à « {terme} ».</p> : (
            <ul className="loc-choix" data-resultats-proprietaires>
              {resultats.map((r) => (
                <li key={r.id}><button type="button" aria-pressed={false}
                  onClick={() => { setEnChoix(r.id); setTexte(''); setTerme(''); }}>
                  <span><strong>{r.titre}</strong></span><span className="loc-muet">{r.detail ?? ''}</span></button></li>
              ))}
            </ul>
          ))}
        {enChoix !== null && (
          <PanneauQuiRattacher key={enChoix} proprietaireId={enChoix} dejaProprietaires={proprietaires.map((p) => p.id)} dejaContacts={contactsExistants}
            onEnAttente={surEnAttente}
            onAnnuler={() => setEnChoix(null)}
            onValider={(ps, cs) => { setProprietaires((l) => ajouterProprietaires(l, ps)); setContactsExistants((l) => ajouterContacts(l, cs)); setEnChoix(null); }} />
        )}
        {proprietaires.length === 0 && enChoix === null
          ? <p className="loc-muet" style={{ margin: 0 }}>Aucun propriétaire rattaché. Cherchez-le ci-dessus, ou <a href="/admin/location/nouveau-proprietaire">créez un nouveau propriétaire</a>.</p> : null}
        <CartesDuBloc proprietaires={proprietaires} contacts={contactsExistants} saisis={contacts}
          onRetirerProprietaire={(id) => setProprietaires((l) => l.filter((x) => x.id !== id))}
          onRetirerContact={(id) => setContactsExistants((l) => l.filter((x) => x.id !== id))}
          onRetirerSaisi={(i) => setContacts((l) => l.filter((_, j) => j !== i))}
          /* 🔴🔴 (Arno, 13/12/2026) à droite des cartes propriétaires : les copropriétaires non clients validés, puis « + Ajouter » — qui n'apparaît
             qu'après le premier propriétaire rattaché par la recherche */
          nbNouveaux={nouveauxCopro.length}
          suiteProprietaires={<>
            {nouveauxCopro.map((x) => (
              <CarteCoproSaisi key={x.cle} copro={x}
                onModifier={() => setNouveauxCopro((l) => l.map((y) => (y.cle === x.cle ? { ...y, ouverte: true } : y)))}
                onRetirer={() => setNouveauxCopro((l) => l.filter((y) => y.cle !== x.cle))}
                onAnnuler={() => setNouveauxCopro((l) => l.map((y) => (y.cle === x.cle ? { ...y, ouverte: false } : y)))}
                onValider={(champs, origine, doublonConfirme) => setNouveauxCopro((l) => l.map((y) => (y.cle === x.cle ? { ...y, champs, origine, ouverte: false, doublonConfirme } : y)))}
                onRattacher={async (f) => {
                  const ok = await rattacherFicheExistante(f);
                  if (ok) setNouveauxCopro((l) => l.filter((y) => y.cle !== x.cle));
                  return ok;
                }} />
            ))}
            {proprietaires.length > 0 && (
              <CarteAjoutCopro ouverte={ajoutCopro} onOuvrir={() => setAjoutCopro(true)} onAnnuler={() => setAjoutCopro(false)}
                onValider={(champs, origine, doublonConfirme) => {
                  cleCopro.current += 1;
                  const cle = cleCopro.current;
                  setNouveauxCopro((l) => [...l, { cle, champs, origine, ouverte: false, doublonConfirme }]);
                  setAjoutCopro(false);
                }}
                onRattacher={async (f) => {
                  const ok = await rattacherFicheExistante(f);
                  if (ok) setAjoutCopro(false);
                  return ok;
                }} />
            )}
          </>} />
        {manqueDe('proprietaires')}
        {manqueDe('coproEnCours')}
      </section>}

      <section className="loc-section" aria-labelledby="loc-b3" data-bloc-bien>
        <h3 id="loc-b3"><PastilleBloc n={n('bien')} />Le bien <span className="loc-oblig">*</span></h3>
        {importesModif.length > 0 && (
          <p className="loc-aide loc-aide--long" data-importe>Affiché d’après l’import WIPPIMMO tant que ces champs sont vides : {importesModif.join(' · ')}.</p>
        )}
        {ficheAnnexe ? (
          <p className="loc-muet" style={{ margin: 0 }} data-categorie-annexe>Annexe : {LIBELLE_CATEGORIE[modification?.lecture.encart.valeurs.categorie ?? ''] ?? 'Annexe'} — elle garde sa catégorie.</p>
        ) : (
        <div className="loc-gros-boutons loc-gros-boutons--3d loc-familles" role="group" aria-label="Famille du bien">
          {FAMILLES.map((f) => (
            <button key={f} type="button" className="loc-gros-bouton loc-gros-bouton--centre" aria-pressed={famille === f} data-famille={f}
              onClick={() => changerFamille(f)}>{famille === f ? `✓ ${LIBELLE_FAMILLE[f]}` : LIBELLE_FAMILLE[f]}</button>
          ))}
        </div>
        )}
        {effaces !== null && <p className="loc-muet" role="status" style={{ margin: 0 }} data-chemin-efface={effaces}>{messageEffacement(effaces)}</p>}
        {manqueDe('famille')}
        {famille === 'logement' && (
          <>
            <div className="loc-sous-section">
              <h4>Type de logement <span className="loc-oblig">*</span></h4>
              <Pilules etiquette="Type de logement" options={TYPES_LOGEMENT} libelle={LIBELLE_TYPE_LOGEMENT} valeur={type} onChoix={setType} />
              {manqueDe('typeLogement')}
            </div>
            <div className="loc-sous-section">
              <h4>Meublé ?</h4>
              <div className="loc-pilules" role="group" aria-label="Meublé ou non">
                <button type="button" aria-pressed={meuble === true} onClick={() => setMeuble(meuble === true ? null : true)}>Meublé</button>
                <button type="button" aria-pressed={meuble === false} onClick={() => setMeuble(meuble === false ? null : false)}>Non meublé</button>
              </div>
            </div>
          </>
        )}
        {famille === 'local' && (
          <div className="loc-sous-section">
            <h4>Type de local <span className="loc-oblig">*</span></h4>
            <div className="loc-gros-boutons loc-oui-non" role="group" aria-label="Type de local">
              {TYPES_LOCAL.map((t) => (
                <button key={t} type="button" className="loc-gros-bouton loc-gros-bouton--centre" aria-pressed={typeLocal === t}
                  onClick={() => setTypeLocal(t)}>{typeLocal === t ? `✓ ${LIBELLE_TYPE_LOCAL[t]}` : LIBELLE_TYPE_LOCAL[t]}</button>
              ))}
            </div>
            {manqueDe('typeLocal')}
          </div>
        )}
        {famille === 'parking' && (
          <>
            <div className="loc-sous-section">
              <h4>Intérieur ou extérieur ?</h4>
              <Pilules etiquette="Intérieur ou extérieur" options={SITUATIONS_PARKING} libelle={LIBELLE_SITUATION_PARKING} valeur={parkingSituation} onChoix={setParkingSituation} />
            </div>
            <div className="loc-sous-section">
              <h4>Type de parking <span className="loc-oblig">*</span></h4>
              <Pilules etiquette="Type de parking" options={TYPES_PARKING} libelle={LIBELLE_TYPE_PARKING} valeur={parkingType} onChoix={setParkingType} />
              {manqueDe('parkingType')}
            </div>
            <div className="loc-sous-section">
              <h4>Surface</h4>
              <div className="loc-grille">{champ('surfaceM2', 'Surface (m², facultative)', { inputMode: 'decimal' })}</div>
            </div>
          </>
        )}
        {(famille === 'logement' || famille === 'local' || (ficheAnnexe && famille === null)) && (
          <div className="loc-sous-section">
            <h4>{famille === 'local' ? 'Bureaux / pièces et surfaces' : 'Pièces et surfaces'}</h4>
            <div className="loc-grille" data-ligne-surfaces>
              <ChampFleches sorte="pieces" libelle={famille === 'local' ? 'Nombre de bureaux / pièces' : 'Nombre de pièces'} placeholder="ex. 3"
                valeur={b.nombrePieces} onChange={(v) => setB((x) => ({ ...x, nombrePieces: v }))} />
              {champ('surfaceHabitableM2', famille === 'local' ? 'Surface (m²)' : 'Surface habitable (m²)', { inputMode: 'decimal' })}
              {/* 🔴 (Arno, 04/12/2026) obligatoire pour un logement ou un local (un nombre strictement positif) */}
              {champ('surfaceCarrezM2', famille === 'logement' || famille === 'local' ? <span data-carrez-intitule>Surface Carrez/Boutin m² <span className="loc-oblig">*</span></span>
                : <span data-carrez-intitule>Surface Carrez/Boutin m²</span>, { inputMode: 'decimal', 'data-carrez': '', ...(signale('surfaceCarrez') ? { 'aria-invalid': true } : {}) } as React.InputHTMLAttributes<HTMLInputElement>,
                undefined, manqueDe('surfaceCarrez'))}
              {champ('surfaceExterieureM2', 'Surface extérieure (m²)', { inputMode: 'decimal' }, 'balcon, terrasse, jardin')}
            </div>
          </div>
        )}
      </section>

      <section className="loc-section" aria-labelledby="loc-b2">
        <h3 id="loc-b2"><PastilleBloc n={n('adresse')} />{/* 🔴 (Arno, 05/12/2026) selon la famille choisie ; aucune encore : l'intitulé d'avant */}
          {famille === 'logement' || famille === 'local' || famille === 'parking' ? titreBienPrincipal(famille) : 'Adresse et situation du bien loué'}</h3>
        {lu !== undefined && !lu.adresseModifiable ? (
          /* L'adresse d'un bien importé est tenue par WIPPIMMO (l'import la réécrirait) : montrée, jamais modifiable ici. */
          <div className="loc-grille mfb-fige" data-adresse-figee>
            <label className="loc-champ loc-pleine"><span>Adresse</span><input value={b.adresse} disabled />
              <small className="loc-aide loc-aide--long">Tenue par l’import WIPPIMMO : elle ne se modifie pas ici.</small></label>
            {champ('codePostal', 'Code postal', { disabled: true })}
            {champ('commune', 'Commune', { disabled: true })}
          </div>
        ) : (
        /* 🔴🔴 (Arno, 17/11/2026, « Adresses uniformisées », lot 3) ChampAdresseBan tel quel : le code postal et la commune remplis par le choix */
        <>
        <AdresseBien nom="bien" id="loc-adresse-bien" etiquette={<>Adresse <span className="loc-oblig">*</span></>} valeur={adrBien} onChange={changerAdrBien} />
        {/* 🔴🔴 (Arno, 17/11/2026, « Adresses multiples d'une copropriété ») « Rattacher à la copropriété <nom> — <adresses> ? » ; rattachée : ses digicodes relus */}
        <PropositionRattachement adresse={{ libelle: b.adresse, codePostal: b.codePostal, commune: b.commune }} onRattache={() => setDigiRelire((n) => n + 1)} />
        </>
        )}
        {lu !== undefined && lu.adresseModifiable && (b.adresse !== lu.valeurs.adresse || b.codePostal !== lu.valeurs.codePostal || b.commune !== lu.valeurs.commune) && (
          <p className="mfb-note" data-note-drive-adresse>Le dossier Drive du bien garde son nom et sa place : un changement d’adresse ne le renomme ni ne le déplace.</p>
        )}
        {manqueDe('adresse')}
        {/* 🔴 (Arno, 17/11/2026 : « le titre « Situation dans l'immeuble » devient « Situation et accès dans l'immeuble ». Le bloc « Accès » (Ascenseur
            Oui/Non + Digicode […]) remonte JUSTE SOUS ce titre, au-dessus de la ligne « Bâtiment / cage d'escalier · Étage · N° de porte ». Précision reste
            après. Rien n'est retiré. ») — l'intertitre « Accès » reste au-dessus de son bloc */}
        <div className="loc-sous-section" data-situation-acces>
          <h4>Situation et accès dans l’immeuble</h4>
          <h4 className="loc-sous-titre-acces">Accès</h4>
          <div className="loc-acces">
            <div className="loc-acces-bloc"><span className="loc-acces-mot">Ascenseur</span>
              <Pilules etiquette="Ascenseur" options={OUI_NON} libelle={LIBELLE_OUI_NON} valeur={versOuiNon(ascenseur)}
                onChoix={(v) => setAscenseur(v === null ? null : v === 'oui')} /></div>
            {/* 🔴🔴 (Arno, 17/11/2026 : « DIGICODE OUI / NON EN PREMIER : dans « Accès », sous « Ascenseur Oui / Non », une ligne « Digicode » avec les
                mêmes boutons « Oui / Non ». Le bloc de saisie (digicode commun, « + », lignes de bâtiment) n'apparaît que sur « Oui ». ») */}
            {digiBien !== null && digiSaisie !== null && (
              <div className="loc-acces-bloc" data-digicode-oui-non><span className="loc-acces-mot">Digicode</span>
                <Pilules etiquette="Digicode" options={OUI_NON} libelle={LIBELLE_OUI_NON} valeur={versOuiNon(digiChoixVu)}
                  onChoix={(v) => { if (v === 'non' && digiConnus) { setConfirmerSansDigicode(true); return; } setDigiChoix(v === null ? null : v === 'oui'); }} /></div>)}
            {digiBien !== null && digiSaisie !== null ? (digiChoixVu !== true ? null :
              /* 🔴 (« Digicodes unifiés », lot 4, accord d'Arno) CE QU'IL Y AVAIT : « Digicode » Oui / Non et « Code ». Avec la 478 : le composant unique —
                 le code commun de l'adresse et celui du bâtiment choisi ; connus : lus, « Corriger une erreur » ; sinon : à saisir. */
              /* 🔴 (Arno, 17/11/2026 : « bloc « Accès » : bien aligner tous les champs à la verticale ») — avec l'accord d'Arno : « retire le second titre « Digicode » du bloc de saisie, qui répète celui de la ligne Oui / Non » */
              <div className="loc-acces-bloc loc-acces-digicodes" data-digicode data-digicodes-unifies>
                <DigicodesBien donnees={digiBien} s={digiSaisie} enAttente={batimentsCrees.map((x) => x.libelle)} onChange={setDigiSaisie} batiment={b.batiment} desactive={envoi} variante="location" tente={tente} reprise={gDigi}
                  onPlusBatiment={() => (document.querySelector('[data-cbc-champ]') as HTMLInputElement | null)?.focus()}
                  onCorriger={(a, bt, v) => gesteDigi('digicode-corriger', a, bt, v)} onArbitrer={(a, bt, v) => gesteDigi('digicode-arbitrer', a, bt, v)}
                  onPlanifier={(a, appliqueLe, changements) => appelDigi({ action: 'digicode-planifier', adresseCle: a, appliqueLe, changements })}
                  onAnnulerChangement={(a, ligneId) => appelDigi({ action: 'digicode-annuler-changement', adresseCle: a, ligneId })}
                  onRetirer={(a, batiment) => appelDigi({ action: 'digicode-retirer', adresseCle: a, batiment, ...(modification !== undefined ? { lotId: modification.lotId } : {}) })}
                  onRetirerBatiment={(a, batiment) => appelDigi({ action: 'digicode-retirer-batiment', adresseCle: a, batiment })}
                  onRetirerEnAttente={(l) => { setBatimentsCrees((x) => x.filter((y) => y.libelle !== l)); retraitsBatiment.retirer(l); }} retires={retraitsBatiment.retires}
                  onApercu={(a, appliqueLe, changements) => echangeDigi({ action: 'digicode-apercu-envoi', adresseCle: a, appliqueLe, changements })}
                  onEnvoyer={async (a, appliqueLe, changements, proprietaires, options, cle) => { const r = await envoyerDigicodes({ action: 'digicode-planifier-envoyer', adresseCle: a, appliqueLe, changements, proprietaires, ...(options ?? {}) }, cle);
                    if (typeof r !== 'string' && r !== null) setDigiRelire((n) => n + 1); return r; }} />
              </div>) : digiCharge ? (
              <div className="loc-acces-bloc" data-digicode data-digicodes-charge><span className="loc-acces-mot">Digicode</span><span className="loc-muet">chargement…</span></div>
            ) : (
            <div className="loc-acces-bloc" data-digicode><span className="loc-acces-mot">Digicode</span>
              <Pilules etiquette="Digicode" options={OUI_NON} libelle={LIBELLE_OUI_NON} valeur={versOuiNon(digicode)}
                onChoix={(v) => { digicodeTouche.current = true; setDigicode(v === null ? null : v === 'oui'); if (v !== 'oui') setB((x) => ({ ...x, digicodeCode: '' })); }} />
              {/* Arno (17/10/2026) : le « Code » À DROITE des boutons ; actif seulement si Oui, vidé sur Non. 🔴🔴 (décision d'Arno, 26/11/2026) la limite
                  unique, 15 caractères (avant : 8), avec son compteur et « 15 caractères au maximum » — jamais coupé */}
              <label className="loc-code-digicode">Code
                <ChampCodeDigicode valeur={b.digicodeCode} placeholder="ex. 57B83" disabled={digicode !== true} aria-label="Code du digicode"
                  onCode={(val) => { digicodeTouche.current = true; setB((x) => ({ ...x, digicodeCode: val })); }} data-loc-code-digicode /></label>
              {digicodeImmeuble?.mention ? <small className="loc-aide loc-aide--long" data-digicode-immeuble>{digicodeImmeuble.mention}{lu !== undefined ? ' — le modifier vaut pour tout l’immeuble (son bâtiment)' : digicodeImmeuble.source === 'immeuble' ? (digicodeImmeuble.portee === 'batiment' ? ' — code du bâtiment, pré-rempli' : ' — pré-rempli') : ''}.</small>
                : lu?.digicodeImmeuble?.mention ? <small className="loc-aide loc-aide--long" data-digicode-immeuble>{lu.digicodeImmeuble.mention} — le modifier vaut pour tout l’immeuble (son bâtiment).</small> : null}
            </div>)}
          </div>
          <div className="loc-grille" data-ligne-situation>
            {/* 🔴 (« Digicodes unifiés », lot 4, accord d'Arno) CE QU'IL Y AVAIT : « Bâtiment » en texte libre. Avec la 478 : le MENU des bâtiments
                de la copropriété (le même que la fiche Copropriété), « Ajouter nouveau bâtiment », l'avertissement de numérotation. */}
            {digiBien !== null
              ? <ChoixBatimentCopro autresAdresses={digiBien.autresAdresses} /* 🔴 (Arno, 29/11/2026, 14h48, point 1) la règle entre les adresses */ sansAdresse={digiBien.adresseCle === ''} adresse={digiBien.plusieursAdresses === true ? adresseImmeuble(digiBien.adresse.voie, digiBien.adresse.codePostal, digiBien.adresse.commune) : null} valeur={b.batiment} connus={digiBien.connus} nomenclature={digiBien.nomenclature} escalier={b.escalier} desactive={envoi} variante="location"
                  onCree={creerBatiment} retires={retraitsBatiment.retires} avis={retraitsBatiment.avis} zoneLegendes={zoneLegendesSituation}
                  /* 🔴 Arno (18/11/2026) — les bâtiments créés pendant la saisie comptent pour la numérotation (A et B créés, « 3 » ouvre la fenêtre) */
                  enAttente={batimentsCrees.map((x) => x.libelle)}
                  onChoix={(l, c) => { retraitsBatiment.effacerAvis(); setB((x) => ({ ...x, batiment: l })); setBatimentConfirme(c); }} />
              : digiCharge ? <p className="loc-muet" data-digicodes-charge>Bâtiment : chargement…</p>
              : champ('batiment', 'Bâtiment', { placeholder: 'ex. B' })}
            {/* 🔴 « Escalier » RETIRÉ à la demande expresse d'Arno (17/11/2026 : « « Bâtiment / cage » et « Escalier » traitent la même information […]
                Le champ « Escalier » est RETIRÉ […] ici ET partout où un bien se crée ou se modifie ») : sa valeur reste en base et repart telle quelle ;
                notée, elle est PROPOSÉE dans le menu « Bâtiment / cage d'escalier » (jamais écrite toute seule). Sans la 478, le champ reste. */}
            {digiBien === null && !digiCharge && champ('escalier', 'Escalier', { placeholder: 'ex. 2' })}
            <ChampFleches sorte="etage" libelle="Étage" placeholder="ex. 3, RDC, -1" valeur={b.etage} onChange={(v) => setB((x) => ({ ...x, etage: v }))} repere="bien" />
            {champ('porte', famille === 'parking' ? 'N° de place' : LIBELLE_PORTE)}
            {/* 🔴 Arno (18/11/2026) — les légendes de la rangée (« Bâtiment A retiré : choisissez un autre bâtiment (ou aucun). », « Bâtiments de l'adresse … »)
                SOUS la rangée entière, sur toute la largeur : les trois titres et les trois champs restent alignés ; c'est « Précision » qui descend. Sur
                téléphone, où les champs s'empilent, la ligne reste juste sous le champ Bâtiment. */}
            <div className="loc-legendes-ligne" ref={setZoneLegendesSituation} data-legendes-situation />
            <label className="loc-champ loc-pleine" data-precision>Précision
              <input value={b.precisionAcces} onChange={(e) => { const val = e.target.value; setB((x) => ({ ...x, precisionAcces: val })); }}
                placeholder="ex. À droite en sortant de l’ascenseur, deuxième porte à gauche" maxLength={500} /></label>
          </div>
        </div>
      </section>

      <section className="loc-section" aria-labelledby="loc-b4">
        <h3 id="loc-b4"><PastilleBloc n={n('copro')} />Copropriété &amp; ID fiscal</h3>
        {/* Arno (21/10/2026) : le N° de lot et l'« ID FISCAL DU BIEN » (migration 401) côte à côte, même largeur, libellés alignés en
            haut ; le syndic dessous ; au téléphone, l'un sous l'autre. L'ID fiscal : le BIEN principal des trois familles (jamais
            une annexe), visible dès l'ouverture ; FACULTATIF ; espaces retirés à l'enregistrement ; avertissement discret, non
            bloquant, s'il ne compte pas 12 chiffres. */}
        <div className="loc-grille loc-grille--debut loc-grille--copro" data-ligne-copro>
          {champ('numLotCopro', 'N° de lot (règlement de copropriété)')}
          {montre('avecIdFiscal') && <label className="loc-champ" data-id-fiscal>ID fiscal du bien
            <SaisieClavier clavier="numeric"><input value={b.idFiscal} inputMode="numeric" maxLength={60} placeholder="ex. 921234567890" aria-describedby="loc-id-fiscal-aide"
              onChange={(e) => { const val = e.target.value; setB((x) => ({ ...x, idFiscal: val })); }} /></SaisieClavier>
            <small className="loc-aide loc-aide--long" id="loc-id-fiscal-aide">Sur l’avis de taxe foncière</small>
            {idFiscalInhabituel(b.idFiscal) && <small className="loc-aide loc-aide--long loc-aide--avert" role="status" data-id-fiscal-avert>{AVERTISSEMENT_ID_FISCAL}</small>}
          </label>}
          {/* 🔴🔴 (Arno, 14/12/2026, (D)) « Modifier » : la fenêtre du syndic ne s'ouvre jamais d'elle-même (« Nouveau bien » : inchangé) */}
          <BlocSyndic adresse={{ libelle: b.adresse, codePostal: b.codePostal, commune: b.commune }} choisi={syndic} onChoisi={setSyndic}
            peutModifierSyndic={peutModifierSyndic || modification !== undefined} ouvertureAuto={modification === undefined} />
        </div>
        {/* 🔴 (Arno, 17/11/2026) le module PV d'AG de la copropriété (le même que la fiche Copropriété) ; bien « hors copropriété » : pas de bloc */}
        {copropriete !== false && !ficheAnnexe && (
          <AgDuBien {...(modification !== undefined ? { lotId: modification.lotId } : {})} immeuble={digiBien?.copropriete.cle ?? null}
            sansAdresse={b.adresse.trim() === ''} enAttente={pvEnAttente} onEnAttente={setPvEnAttente} />)}
      </section>

      {avecAnnexes && (
        <section className="loc-section" aria-labelledby="loc-b5">
          <h3 id="loc-b5"><PastilleBloc n={n('annexes')} />Annexes</h3>
          <p className="loc-section-phrase">Rattachées au {nom} pour toujours ; à son adresse par défaut, ou à une autre adresse.</p>
          <ul className="loc-annexes" data-annexes>
            <li className="loc-racine">{famille === null ? 'Le bien' : `${nom.charAt(0).toUpperCase()}${nom.slice(1)}`}{b.adresse.trim() !== '' ? ` · ${b.adresse}` : ''}</li>
            {annexes.map((a, i) => (
              a.sortir === true ? (
                <li key={a.cle} className="loc-enfant loc-enfant--fermee mfb-sortie" data-annexe={a.categorie} data-annexe-sortie={a.id ?? undefined}>
                  <div className="loc-annexe-tete">
                    <span className="loc-annexe-titre">{resumeAnnexe({ ...a })}</span>
                    <span className="loc-etiquette-detachee">Sortie du portefeuille à la validation</span>
                    <span className="loc-annexe-actions">
                      <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => changerAnnexe(i, (x) => ({ ...x, sortir: false }))} data-annuler-sortie>Annuler la sortie</button>
                    </span>
                  </div>
                </li>
              ) : (
              <li key={a.cle} className={`loc-enfant${a.fermee ? ' loc-enfant--fermee' : ''}`} data-annexe={a.categorie} data-fermee={a.fermee ? 'oui' : undefined} data-annexe-id={a.id ?? undefined}>
                {/* Arno (18/10/2026) : « Retirer » devient Supprimer (après confirmation) · Détacher / Rattacher · Fermer / Ouvrir. */}
                <div className="loc-annexe-tete">
                  {a.fermee
                    ? <button type="button" className="loc-annexe-resume" onClick={() => changerAnnexe(i, (x) => ({ ...x, fermee: false }))} aria-expanded={false} data-resume-annexe>
                      {resumeAnnexe({ ...a, numLotCopro: a.numLotCopro, porte: a.porte })}</button>
                    : <span className="loc-annexe-titre">{a.categorie === 'autre' && a.nomAnnexe.trim() !== '' ? a.nomAnnexe.trim() : LIBELLE_ANNEXE[a.categorie] ?? 'Annexe'}</span>}
                  {a.detachee && <span className="loc-etiquette-detachee">Détachée</span>}
                  <span className="loc-annexe-actions">
                    {/* 🔴 LOT LS4 (Arno) — une annexe EXISTANTE : le lien vers SA fiche (le bouton « Fiche du bien » du Suivi du mois compte les annexes
                        sans lien propre ; c'est ici qu'on les ouvre). Nouvel onglet : la saisie en cours de cette fiche n'est jamais perdue. */}
                    {a.id != null && <a className="svv-btn svv-btn-outline gst-btn" href={`/admin/location/bien/${a.id}`} target="_blank" rel="noopener noreferrer"
                      data-lien-fiche-annexe={a.id}>Fiche de l’annexe ↗</a>}
                    <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => changerAnnexe(i, (x) => ({ ...x, aConfirmer: true }))}>Supprimer</button>
                    <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => changerAnnexe(i, (x) => ({ ...x, detachee: !x.detachee }))}>{a.detachee ? 'Rattacher' : 'Détacher'}</button>
                    <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => changerAnnexe(i, (x) => ({ ...x, fermee: !x.fermee }))} aria-expanded={!a.fermee}>{a.fermee ? 'Ouvrir' : 'Fermer'}</button>
                  </span>
                </div>
                {a.aConfirmer && (
                  <div className="loc-confirmer" role="alert" data-confirmer-suppression>
                    {/* Une annexe EXISTANTE ne s'efface jamais : « Supprimer » la sort du portefeuille, à la validation (la règle de la fiche). */}
                    <span>{a.id != null ? 'Sortir cette annexe du portefeuille à la validation ? Rien n’est effacé : son historique et son lien avec le bien restent.' : 'Supprimer cette annexe du formulaire ?'}</span>
                    <button type="button" className="svv-btn svv-btn-primary gst-btn"
                      onClick={() => (a.id != null ? changerAnnexe(i, (x) => ({ ...x, sortir: true, aConfirmer: false })) : setAnnexes((l) => l.filter((_, j) => j !== i)))}>Oui, supprimer</button>
                    <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => changerAnnexe(i, (x) => ({ ...x, aConfirmer: false }))}>Non</button>
                  </div>
                )}
                {a.detachee && !a.fermee && <p className="loc-muet" style={{ margin: 0 }}>Louable séparément : elle sort de l’ensemble loué avec le {nom}, mais reste rattachée à lui pour toujours.</p>}
                {!a.fermee && <>
                {a.categorie === 'autre' && (
                  <div className="loc-grille">
                    <label className="loc-champ loc-pleine" data-nom-annexe>
                      <span>Nom de l’annexe <span className="loc-oblig">*</span></span>
                      <input value={a.nomAnnexe} maxLength={80} placeholder="ex. Cellier, Grenier, Local vélo"
                        onChange={(e) => { const val = e.target.value; changerAnnexe(i, (x) => ({ ...x, nomAnnexe: val })); }} /></label>
                  </div>
                )}
                {manqueDe(`annexe-nom-${i}`)}
                {a.id != null ? (
                  /* Une annexe existante garde son choix « même / autre adresse » ; l'autre adresse se modifie si l'annexe a été créée ici. */
                  <p className="loc-muet" style={{ margin: 0 }} data-adresse-annexe-fixe>{a.autreAdresse ? 'À une autre adresse que le bien' : 'À l’adresse du bien'}
                    {a.autreAdresse && a.adresseModifiable !== true ? ' — tenue par l’import WIPPIMMO : elle ne se modifie pas ici.' : '.'}</p>
                ) : (
                <div className="loc-pilules loc-annexe-adresse" role="group" aria-label="Adresse de l’annexe">
                  <button type="button" aria-pressed={!a.autreAdresse} onClick={() => changerAnnexe(i, (x) => ({ ...x, autreAdresse: false }))}>Même adresse</button>
                  <button type="button" aria-pressed={a.autreAdresse} onClick={() => changerAnnexe(i, (x) => ({ ...x, autreAdresse: true }))}>Autre adresse</button>
                </div>
                )}
                {a.autreAdresse && (a.id == null || a.adresseModifiable === true) && (
                  <div data-autre-adresse>
                    <AdresseBien nom={`annexe-${i}`} id={`loc-adresse-annexe-${a.cle}`} etiquette={<>Adresse de l’annexe <span className="loc-oblig">*</span></>}
                      valeur={adrAnnexe(a)} onChange={(f) => changerAdrAnnexe(i, f)} />
                  </div>
                )}
                {manqueDe(`annexe-${i}`)}
                {manqueDe(`annexe-detachee-${i}`)}
                {estParking(a.categorie) && (
                  <div className="loc-annexe-parking">
                    <Pilules etiquette="Intérieur ou extérieur" options={SITUATIONS_PARKING} libelle={LIBELLE_SITUATION_PARKING} valeur={a.parkingSituation}
                      onChoix={(v) => changerAnnexe(i, (x) => ({ ...x, parkingSituation: v }))} />
                    <Pilules etiquette="Type de parking" options={TYPES_PARKING} libelle={LIBELLE_TYPE_PARKING} valeur={a.parkingType}
                      onChoix={(v) => changerAnnexe(i, (x) => ({ ...x, parkingType: v }))} />
                  </div>
                )}
                <div className="loc-grille">
                  <ChampFleches sorte="etage" libelle="Étage" placeholder="ex. -1" valeur={a.etage} onChange={(v) => changerAnnexe(i, (x) => ({ ...x, etage: v }))} repere={`annexe-${a.cle}`} />
                  {(['numLotCopro', 'porte'] as const).map((k) => (
                    <label key={k} className="loc-champ">
                      {k === 'numLotCopro' ? 'N° de lot' : estParking(a.categorie) ? 'N° de place' : LIBELLE_PORTE}
                      <SaisieClavier clavier={clavierDuChamp(k)}><input value={a[k]} onChange={(e) => { const val = e.target.value; changerAnnexe(i, (x) => ({ ...x, [k]: val })); }} /></SaisieClavier>
                    </label>
                  ))}
                </div>
                <div className="loc-grille">
                  <ZoneAuto etiquette="Annotation" valeur={a.annotation} placeholder="ex. Accès par la cour, clé chez le gardien"
                    onChange={(v) => changerAnnexe(i, (x) => ({ ...x, annotation: v }))} />
                </div>
                </>}
              </li>
              )
            ))}
          </ul>
          <div className="loc-pilules">
            <button type="button" onClick={() => ajouterAnnexe('cave')}>+ Cave</button>
            <button type="button" onClick={() => ajouterAnnexe('parking')}>+ Parking</button>
            <button type="button" onClick={() => ajouterAnnexe('autre')}>+ Autre</button>
          </div>
        </section>
      )}

      {/* Arno (21/10/2026) : le bloc 6 existe aussi pour un parking nu — il n'y porte que « Paiement des charges ». */}
      <section className="loc-section" aria-labelledby="loc-b6">
          <h3 id="loc-b6"><PastilleBloc n={n('complements')} />Caractéristiques complémentaires</h3>
          {avecComplements && <>
          {/* Arno (18/10/2026) : libellés et champs sur la MÊME ligne (alignés en haut) ; la légende de l'AG reste dessous. */}
          <div className="loc-grille loc-grille--debut" data-ligne-epoque>
            {choix('epoqueConstruction', 'Époque de construction', EPOQUES_CONSTRUCTION)}
            {choix('chauffage', 'Chauffage', CHAUFFAGES)}
            {montre('avecAg') && <label className="loc-champ" data-derniere-ag><span><Libelle texte={LIBELLE_AG} /></span>
              <input type="date" value={b.derniereAg} onChange={(e) => { agTouchee.current = true; const val = e.target.value; setB((x) => ({ ...x, derniereAg: val })); }} />
              <small className="loc-aide loc-aide--long">{agConnue !== null && b.derniereAg === agConnue
                ? 'Déjà connue pour cet immeuble : la modifier met à jour tous ses lots.' : 'Assemblée générale de copropriété — partagée par tous les lots de l’immeuble.'}</small></label>}
          </div>
          {/* Arno (18/10/2026) : DPE (gauche) et assurance PNO (droite), deux blocs de même hauteur aux rangées partagées —
              choix sur une ligne, dates sur la suivante ; la date reste à sa place, grisée, quand elle est sans objet. */}
          <div className="loc-dpe-pno" data-ligne-dpe-pno>
            <BlocDpe classe={b.dpeClasse} date={b.dpeDate} aujourdhui={aujourdhui}
              onClasse={(c) => setB((x) => ({ ...x, dpeClasse: c }))} onDate={(d) => setB((x) => ({ ...x, dpeDate: d }))}
              manque={(k) => manqueDe(k)} />
            {montre('avecPno') && <div className="loc-dpe-pno-bloc" data-pno>
              <h4>Assurance PNO</h4>
              <div className="loc-dpe-pno-choix">
                {/* 🔴 (Arno, 05/12/2026) Oui / Non à gauche, la date anniversaire et la périodicité à droite : intitulés alignés sur le haut */}
                <div className="loc-champ"><span className="loc-dpe-pno-intitule">Assurance souscrite</span>
                <Pilules etiquette="Assurance PNO" options={OUI_NON} libelle={LIBELLE_OUI_NON} valeur={versOuiNon(assurancePno)}
                  onChoix={(v) => { setAssurancePno(v === null ? null : v === 'oui'); if (v !== 'oui') setB((x) => ({ ...x, pnoDateAnniversaire: '' })); }} /></div>
              </div>
              <div className="loc-dpe-pno-date">
                <label className="loc-champ" data-pno-date><span>Date anniversaire</span>
                  <input type="date" value={b.pnoDateAnniversaire} disabled={assurancePno !== true}
                    onChange={(e) => { const val = e.target.value; setB((x) => ({ ...x, pnoDateAnniversaire: val })); }} /></label>
                {/* 🔴🔴 (Arno, 01/12/2026, 22h52) « enrichis le bloc existant « Assurance PNO » à sa place. Ajoute-lui « Périodicité » (12 mois par défaut, 1 à 120) » */}
                {(lu === undefined || lu.avecSuivisBien === true) && <div data-pno-periodicite>
                  <ChampPeriodicite valeur={Number(b.pnoPeriodicite) || 12} desactive={assurancePno !== true} repere="pno"
                    onChange={(n) => setB((x) => ({ ...x, pnoPeriodicite: String(n) }))} /></div>}
              </div>
              <div className="loc-dpe-pno-notes" />
            </div>}
          </div>
          </>}
          {/* 🔴 Arno (25/10/2026) — « ENTRETIEN À PRÉVOIR » dans un petit encadré gris identique à « Paiement des charges », et les deux
              CÔTE À CÔTE sur une même rangée, de même hauteur (comme DPE / Assurance PNO au-dessus) ; au téléphone, l'un sous l'autre.
              « PAIEMENT DES CHARGES » (Arno, 21/10/2026) : FACULTATIF (ne bloque pas « Enregistrer le bien », absent de « Reste à
              renseigner ») ; pour les trois familles ; boutons Agence puis Propriétaire, comme « Nouveau locataire ». */}
          {(avecEntretienEncadre || montre('avecCharges') || avecTaxeFonciere) && (
            <div className={`loc-charges${[avecEntretienEncadre, avecTaxeFonciere, montre('avecCharges')].filter(Boolean).length === 3 ? ' loc-charges--trio'
              : [avecEntretienEncadre, avecTaxeFonciere, montre('avecCharges')].filter(Boolean).length === 2 ? ' loc-charges--paire' : ''}`} data-ligne-entretien-charges>
              {avecEntretienEncadre && <div className="loc-charges-bloc loc-entretien-encadre" data-entretien-encadre>
                {/* 🔴 (Arno, 01/12/2026) en modification, la périodicité changée est dite dans LA fenêtre « ancienne → nouvelle » de la fiche */}
                <BlocEntretien valeur={entretien} onChange={setEntretien} obligatoire={modification === undefined} confirmerPeriodicite={modification === undefined}
                  manques={{ reponse: manqueDe('entretien'), liste: manqueDe('entretienListe'), autre: (k) => manqueDe(`entretien-autre-${k}`) }} />
              </div>}
              {/* 🔴🔴 (Arno, 04/12/2026, accord explicite) « TAXE FONCIÈRE » : « Date anniversaire » et « Périodicité » retirées (l'échéance se règle dans
                  Paramètres › Suivis, pour tous les biens) ; à la place, le montant de la dernière taxe connue, l'année de l'avis et l'historique du bien */}
              {avecTaxeFonciere && <div className="loc-charges-bloc" data-taxe-fonciere>
                <h4>Taxe foncière</h4>
                <BlocTaxeFonciere lotId={modification?.lotId ?? null} lecture={lectureTf} saisie={tf} onSaisie={setTf} onHistoriqueChange={relireTf} />
              </div>}
              {montre('avecCharges') && <div className={`loc-charges-bloc${signale('chargesCopro') ? ' loc-charges-bloc--manque' : ''}`} data-charges-copro>
                {/* 🔴 (Arno, 04/12/2026) obligatoire quand « Copropriété » = Oui ; sinon visible et utilisable, sans astérisque */}
                <h4>{LIBELLE_CHARGES_COPRO_LIGNE}{copropriete === true && <> <span className="loc-oblig">*</span></>}</h4>
                <Pilules etiquette={LIBELLE_CHARGES_COPRO_LIGNE} options={ORDRE_BOUTONS_CHARGES} libelle={LIBELLE_CHARGES_COPRO} valeur={chargesCopro} onChoix={setChargesCopro} />
                <small className="loc-charges-mention">Qui règle les charges de copropriété au syndic</small>
                {manqueDe('chargesCopro')}
              </div>}
            </div>
          )}
          {/* 🔴 Arno (06/11/2026, 461) — « COPROPRIÉTÉ : OUI / NON » : jamais déduite du type ni de l'adresse ; elle décide du paragraphe de la provision
              de 20 % dans l'accusé de préavis et le mail de sortie aux locataires. 🔴 (Arno, 04/12/2026) OBLIGATOIRE pour tout bien (création et modification). */}
          {montre('avecCopropriete') && !ficheAnnexe && (
            <div className="loc-charges" data-ligne-copropriete>
              <div className={`loc-charges-bloc${signale('copropriete') ? ' loc-charges-bloc--manque' : ''}`} data-copropriete>
                <h4>Copropriété <span className="loc-oblig">*</span></h4>
                <Pilules etiquette="Copropriété" options={OUI_NON} libelle={LIBELLE_OUI_NON} valeur={versOuiNon(copropriete)} onChoix={(v) => setCopropriete(v === null ? null : v === 'oui')} />
                <small className="loc-charges-mention">Le logement est-il dans un immeuble en copropriété ?</small>
                {manqueDe('copropriete')}
              </div>
            </div>
          )}
        </section>

      <section className="loc-section" aria-labelledby="loc-b7">
        <h3 id="loc-b7"><PastilleBloc n={n('commentaires')} />Commentaires</h3>
        <label className="loc-champ">Commentaire libre
          <textarea value={b.commentaire} onChange={(e) => { const val = e.target.value; setB((x) => ({ ...x, commentaire: val })); }} maxLength={4000} /></label>
      </section>

      {modification !== undefined ? (
        <>
          <BlocStatutModification numero={n('gestion')} lu={modification.lecture.statut} mandat={modification.lecture.mandat} valeur={transition} onChange={setTransition}
            mandatBien={sorteMandatBien === null || mandatBienLu === null || mandatBienSaisi === null ? null
              : { sorte: sorteMandatBien, valeur: mandatBienSaisi, lu: mandatBienLu, onChange: setMandatBienSaisi }}
            taux={tauxActuel === null || tauxSaisi === null ? null : { actuel: tauxActuel, valeur: tauxSaisi, onChange: setTauxSaisi, refus: refusTaux }}
            tauxPassage={tauxPassage === null ? null : { valeur: tauxPassage, onChange: setTauxPassageSaisi, refus: refusTauxPassage }} />
          {modification.blocApres?.(n('gestion') + 1)}
        </>
      ) : (
        <QuestionEnGestion id="loc-b8" numero={n('gestion')} titre="Statut du bien" sorte="bien" obligatoire valeur={enGestionSaisi}
          libelles={{ oui: 'En gestion', non: 'Location seule' }}
          onChoix={setEnGestion}>{manqueDe('enGestion')}
          <LignesMandat enGestion={enGestionSaisi} mandats={mandats} notes={notesMandat}
            /* 🔴🔴 (Arno, 13/12/2026) le N° et la date de signature du mandat de gestion, obligatoires ; sous la date, l'explication de l'ancien bloc
               « Date du mandat de gestion » (bien loué à la prise en gestion) */
            aujourdhui={aujourdhui} manques={{ numero: manqueDe('mandatNumero'), date: manqueDe('mandatDate') }}
            apresDate={questionOccupe && occupeDisponible && entreOccupe === true ? <p className="loc-muet">{EXPLICATION_DATE_MANDAT_OCCUPE}</p> : null}
            onChange={(sorte, m) => { mandatTouche.current[sorte] = true; setMandats((x) => ({ ...x, [sorte]: m })); }}
            taux={{ valeur: tauxCreation, onChange: setTauxCreationSaisi, refus: signale('tauxGestion') ? manque.tauxGestion ?? null : null }} />
          {questionOccupe && <QuestionRentreOccupe valeur={entreOccupe} onChoix={choisirOccupe} disponible={occupeDisponible} manque={manqueDe('entreOccupe')} />}</QuestionEnGestion>
      )}
      {modification === undefined && mailEchec !== null && (
        <div className="loc-alerte loc-alerte--orange" role="alert" data-mail-echec>
          <p style={{ margin: '0 0 8px' }}>{mailEchec.phrase}</p>
          <a className="svv-btn svv-btn-primary gst-btn" href={mailEchec.cible}>Ouvrir la fiche du bien</a>
        </div>
      )}
      {modification !== undefined ? (
      <div className="loc-collant" data-collant>
        {/* La barre de « Nouveau bien » : « Reste à renseigner » (information — une fiche existante n'est jamais bloquée par les
            obligatoires de la création, règle de `bienComplet.ts`), « Annuler », le bouton rouge. */}
        {!conflit && enregistre === null && manquesLigne.length > 0 ? <LigneManques manques={manquesLigne} attributs={{ 'data-etat-modification': '' }} /> : (
        <p className={`loc-manques${conflit ? ' loc-manques--refus' : ''}`} role="status" data-etat-modification>
          {conflit ? 'Ce bien a été modifié par ailleurs — recharger ?' : enregistre !== null ? '✓ Modifications enregistrées.' : 'Tout l’obligatoire est renseigné.'}
        </p>
        )}
        <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={annulerModification} data-annuler-modification>Annuler</button>
        <button type="submit" className="svv-btn svv-btn-primary gst-btn" aria-busy={envoi} data-valider-modification
          disabled={envoi || enregistre !== null || (modification.desactiverSansChangement === true && changementsModif.length === 0)}>
          {envoi ? 'Enregistrement…' : 'Enregistrer les modifications'}</button>
      </div>
      ) : (
      <div className="loc-collant" data-collant>
        {/* Arno (26/10/2026) — « Reste à renseigner » sur UNE ligne, la liste dans une bulle ; un refus garde sa ligne rouge entière. */}
        {motif === null && manquesLigne.length > 0 ? <LigneManques manques={manquesLigne} /> : (
        <p className={`loc-manques${motif !== null ? ' loc-manques--refus' : ''}`} role="status">
          {motif ?? 'Tout l’obligatoire est renseigné.'}
        </p>
        )}
        <a className="svv-btn svv-btn-outline gst-btn" href="/admin/location/proprietaires">Annuler</a>
        <button type="submit" className="svv-btn svv-btn-primary gst-btn" disabled={envoi || enregistre !== null} aria-busy={envoi}>
          {envoi ? 'Enregistrement…' : enregistre !== null ? '✓ Bien enregistré' : 'Enregistrer le bien'}</button>
        {/* 🔴🔴 (17/12/2026) le serveur n'a pas été atteint : la reprise court (même clé) ; dix minutes : non abouti, « Réessayer maintenant » (même clé, mêmes options) */}
        <LignesGesteReprise g={g} onReessayer={(cle) => { void enregistrer({ ...dernieresOptions.current, cle }); }} />
      </div>
      )}
      {/* 🔴 (Arno, 17/11/2026, « Adresses uniformisées », Q9) une rue sans numéro : la même fenêtre de confirmation partout */}
      {fenetreSansNumero !== null && (() => {
        const a = fenetreSansNumero === 'bien' ? adrBien : annexes[Number(fenetreSansNumero.slice('annexe-'.length))] !== undefined
          ? adrAnnexe(annexes[Number(fenetreSansNumero.slice('annexe-'.length))]) : null;
        if (a === null) return null;
        return (
          <FenetreCarte titre={TITRE_SANS_NUMERO_PERSONNE} lignes={texteSansNumeroPersonne(adresseBienEnLigne(a))}
            boutons={[{ mot: 'Annuler', onClic: () => setFenetreSansNumero(null) }, /* (décision d'Arno, 29/11/2026) « Corriger » devient « Annuler », même effet */
              { mot: 'Confirmer', principal: true, onClic: () => confirmerSansNumero(fenetreSansNumero) }]}
            onFermer={() => setFenetreSansNumero(null)} />
        );
      })()}
      {/* 🔴🔴 (Arno, 17/11/2026) « Choisir « Non » alors ouvre une confirmation (« Cette copropriété a des digicodes connus : les retirer ne se fait que
          par « Modifier » / « Corriger » sur chaque code »), et aucun code n'est effacé par ce choix. » */}
      {confirmerSansDigicode && (
        <ModaleIssue sorte="attention" titre="Digicode : « Non » ?" onFermer={() => setConfirmerSansDigicode(false)}
          notes={['Cette copropriété a des digicodes connus : les retirer ne se fait que par « Modifier » / « Corriger » sur chaque code.', 'Choisir « Non » n’efface aucun code.']}
          actions={[{ libelle: 'Revenir', onClick: () => setConfirmerSansDigicode(false), repere: 'digicode-non-revenir' },
            { libelle: 'Confirmer « Non »', onClick: () => { setDigiChoix(false); setConfirmerSansDigicode(false); }, principal: true, repere: 'digicode-non-confirmer' }]} />)}
      {modification !== undefined && issue !== null && (issue.sorte === 'contre' ? (
        <ModaleIssue sorte="attention" titre="Valider les modifications ?" onFermer={() => { complementApres.current = false; setIssue(null); }} notes={issue.notes}
          actions={[{ libelle: 'Revenir à la saisie', onClick: () => { complementApres.current = false; setIssue(null); }, repere: 'revenir-saisie' },
            { libelle: envoi ? 'Enregistrement…' : 'Confirmer', onClick: () => { void confirmerModification(issue.confirmeOccupation); }, principal: true, repere: 'confirmer-modification' }]}>
          <ul className="eden-liste" data-contre-validation>{issue.changements.map((c) => <li key={c.cle} data-changement={c.cle}>{`${c.champ} : ${c.avant} → ${c.apres}`}</li>)}</ul>
        </ModaleIssue>
      ) : issue.sorte === 'succes-modif' && issue.puisDemande === true && modification.demandeComplement !== undefined ? (
        // 🔴 (Arno, 14/12/2026) enregistré pour que la demande parte sur la fiche à jour : la fenêtre mène à la demande ; la page reste, la fiche
        //    enregistrée relue (le formulaire n'est pas laissé figé sur « ✓ Modifications enregistrées. »)
        <ModaleIssue sorte="succes" titre="Modifications enregistrées" onFermer={() => { setIssue(null); modification.onRecharger(); modification.demandeComplement?.ouvrir(); }}
          notes={issue.notes} lignes={issue.changements.map((c) => [c.champ, `${c.avant} → ${c.apres}`] as [string, string])}
          actions={[{ libelle: MOT_FAIRE_DEMANDE_COMPLEMENT, principal: true, repere: 'continuer-demande-complement',
            onClick: () => { setIssue(null); modification.onRecharger(); modification.demandeComplement?.ouvrir(); } }]} />
      ) : issue.sorte === 'succes-modif' ? (
        <ModaleIssue sorte="succes" titre="Modifications enregistrées" onFermer={modification.onEnregistre} notes={issue.notes}
          lignes={issue.changements.map((c) => [c.champ, `${c.avant} → ${c.apres}`] as [string, string])}
          actions={[{ libelle: 'Fermer', onClick: modification.onEnregistre, principal: true, repere: 'fermer-succes-modification' }]} />
      ) : issue.sorte === 'avant-complement' ? (
        // 🔴🔴 (Arno, 14/12/2026) « S'il y a des modifications non enregistrées, il demande d'abord « Enregistrer / Abandonner / Annuler » avant d'ouvrir la
        //    fenêtre, pour que la demande parte sur la fiche à jour. »
        <ModaleIssue sorte="attention" titre="Modifications non enregistrées" onFermer={() => setIssue(null)}
          notes={[changementsModif.length > 1
            ? `${changementsModif.length} modifications non enregistrées. Pour que la demande parte sur la fiche à jour, enregistrez-les d’abord.`
            : '1 modification non enregistrée. Pour que la demande parte sur la fiche à jour, enregistrez-la d’abord.',
            '« Abandonner » reprend la fiche enregistrée (votre saisie est perdue), puis ouvre la demande.']}
          actions={[{ libelle: 'Enregistrer', principal: true, repere: 'enregistrer-avant-complement', onClick: () => { setIssue(null); complementApres.current = true; void enregistrer(); } },
            { libelle: 'Abandonner', repere: 'abandonner-avant-complement', onClick: () => { setIssue(null); modification.onRecharger(); modification.demandeComplement?.ouvrir(); } },
            { libelle: 'Annuler', repere: 'annuler-avant-complement', onClick: () => setIssue(null) }]} />
      ) : issue.sorte === 'conflit' ? (
        <ModaleIssue sorte="attention" titre="Ce bien a été modifié par ailleurs — recharger ?" onFermer={() => setIssue(null)}
          notes={[modification.detailConflit ?? 'Rien n’a été enregistré : la fiche a changé depuis l’ouverture du formulaire.', '« Recharger » reprend les valeurs enregistrées (votre saisie est abandonnée).']}
          actions={[{ libelle: 'Revenir à la saisie', onClick: () => setIssue(null), repere: 'revenir-saisie' },
            { libelle: 'Recharger', onClick: () => { setIssue(null); modification.onRecharger(); }, principal: true, repere: 'recharger-conflit' }]} />
      ) : issue.sorte === 'abandon' ? (
        <ModaleIssue sorte="attention" titre="Abandonner les modifications ?" onFermer={() => setIssue(null)}
          notes={[`${changementsModif.length} modification${changementsModif.length > 1 ? 's' : ''} non enregistrée${changementsModif.length > 1 ? 's' : ''} : fermer les perdra.`]}
          actions={[{ libelle: 'Revenir à la saisie', onClick: () => setIssue(null), principal: true, repere: 'revenir-saisie' },
            { libelle: 'Abandonner', onClick: () => { setIssue(null); modification.onFermer(); }, repere: 'abandonner-modification' }]} />
      ) : issue.sorte === 'mandat-modif' ? (
        <FenetreMandatPartage motif={issue.motif} onCorriger={() => { setIssue(null); focusMandat(); }}
          onConfirmer={() => { const c = issue.confirmeOccupation; setIssue(null); void confirmerModification(c, true); }} />
      ) : issue.sorte === 'aucune' ? (
        <ModaleIssue sorte="attention" titre="Aucune modification" onFermer={() => setIssue(null)}
          notes={['Rien n’a changé par rapport à la fiche du bien : il n’y a rien à enregistrer.']}
          actions={[{ libelle: 'Fermer', onClick: () => setIssue(null), principal: true, repere: 'fermer-aucune' }]} />
      ) : issue.sorte === 'erreur' ? (
        <ModaleIssue sorte="erreur" titre="Modifications non enregistrées" onFermer={() => setIssue(null)}
          echec={explicationEchecDe('Les modifications n’ont pas été enregistrées.', '« Valider les modifications »', issue.cause, issue.motif)}
          actions={[{ libelle: 'Fermer', onClick: () => setIssue(null), principal: true, repere: 'fermer-erreur-modification' }]} />
      ) : null)}
      {modification === undefined && issue !== null && (issue.sorte === 'succes' ? (
        <ModaleIssue sorte="succes" titre={issue.envoiPhrase !== undefined ? 'Bien enregistré — demande envoyée' : 'Bien enregistré'} onFermer={() => setIssue(null)}
          notes={issue.envoiPhrase !== undefined ? [issue.envoiPhrase, ...issue.notes] : issue.notes}
          lignes={[[nomsProprietaires.includes(',') ? 'Propriétaires' : 'Propriétaire', nomsProprietaires || '—'], ['Adresse', adresseComplete || '—'],
            ...(famille !== null ? [['Bien', LIBELLE_FAMILLE[famille]] as [string, string]] : [])]}
          actions={[
            ...(issue.suite !== undefined ? [{ libelle: 'Saisir le locataire en place', href: issue.suite, principal: true, repere: 'saisir-locataire-en-place' }] : []),
            { libelle: 'Voir la fiche du bien', href: issue.cible, principal: issue.suite === undefined, repere: 'voir-fiche-bien' },
            { libelle: 'Créer un autre bien', href: '/admin/location/nouveau-bien', repere: 'creer-autre' },
            { libelle: 'Fermer', onClick: () => setIssue(null), repere: 'fermer-issue' },
          ]} />
      ) : issue.sorte === 'selection' ? (
        <ModaleIssue sorte="erreur" titre="Sélection non rattachée" onFermer={() => setIssue(null)}
          echec={{ quoi: 'Le bien n’a pas été enregistré.', pourquoi: 'Vous avez sélectionné un propriétaire sans cliquer sur « Rattacher la sélection ».',
            faire: '« Rattacher et enregistrer » rattache la sélection au bien, puis l’enregistre. Ou fermez pour vérifier la sélection.',
            conserve: 'Rien n’a été enregistré. Votre saisie est conservée.' }}
          actions={[
            // « Fermer » d'abord : le focus ne tombe jamais sur un geste qui écrit (une touche Entrée n'enregistre rien).
            { libelle: 'Fermer', onClick: () => setIssue(null), repere: 'fermer-issue' },
            { libelle: 'Rattacher et enregistrer', principal: true, repere: 'rattacher-et-enregistrer', onClick: () => {
              setIssue(null);
              const f = selectionEnAttente.current;
              if (f !== null && f()) setEnregistrerApresRattachement(true);
            } },
          ]} />
      ) : issue.sorte === 'mandat' ? (
        <FenetreMandatPartage motif={issue.motif} onCorriger={() => { setIssue(null); focusMandat(); }}
          onConfirmer={() => { const o = issue.options; setIssue(null); void enregistrer({ ...o, confirmeMandat: true }); }} />
      ) : issue.sorte === 'doublon' && issue.certain ? (
        /* 🔴🔴 (Arno, 15/12/2026, 14h10) « un contrôle qui empêche d'en créer un nouveau (même propriétaire, même adresse normalisée, même lot/étage) avec
            avertissement à l'écran » : rien n'est créé, et rien ne permet de le créer quand même */
        <ModaleIssue sorte="attention" titre="Ce bien existe déjà" onFermer={() => setIssue(null)}
          notes={[issue.motif, 'Rien n’a été créé : un bien ne s’enregistre pas deux fois (même propriétaire, même adresse, même lot ou même étage et porte). Ouvrez le bien existant pour le compléter.']}
          actions={[
            { libelle: 'Voir le bien existant', href: `/admin/location/bien/${issue.lotId}`, principal: true, repere: 'voir-bien-existant' },
            { libelle: 'Fermer', onClick: () => setIssue(null), repere: 'fermer-issue' },
          ]} />
      ) : issue.sorte === 'doublon' ? (
        <ModaleIssue sorte="attention" titre="Ce bien semble déjà exister" onFermer={() => setIssue(null)}
          notes={[issue.motif, 'Rien n’a été créé. Vérifiez le bien existant, ou créez-le quand même s’il s’agit bien d’un autre bien.']}
          actions={[
            { libelle: 'Voir le bien existant', href: `/admin/location/bien/${issue.lotId}`, principal: true, repere: 'voir-bien-existant' },
            { libelle: 'Créer quand même', repere: 'creer-quand-meme', onClick: () => { setIssue(null); void enregistrer({ confirmeDoublon: true }); } },
            { libelle: 'Fermer', onClick: () => setIssue(null), repere: 'fermer-issue' },
          ]} />
      ) : issue.sorte === 'erreur' ? (
        <ModaleIssue sorte="erreur" titre={issue.cause === 'champs' ? 'Il manque des informations' : 'Enregistrement impossible'}
          echec={explicationEchec('nouveau-bien', issue.cause, issue.motif)}
          onFermer={() => setIssue(null)}
          actions={[{ libelle: issue.cause === 'champs' ? 'Compléter' : 'Fermer', onClick: () => setIssue(null), principal: true, repere: 'fermer-issue' }]} />
      ) : null)}
      {/* 🔴🔴 (Arno, 13/12/2026) « Ce propriétaire existe peut-être déjà », vu par le serveur à l'enregistrement : les trois mêmes choix que sur la carte.
          « Continuer la création » relance l'enregistrement ; « Rattacher » remplace le copropriétaire par la fiche existante ; « Annuler » le retire. */}
      {doublonServeur !== null && (() => {
        const x = nouveauxCopro.find((y) => y.cle === doublonServeur.cle);
        if (x === undefined) return null;
        return (
          <ModaleDoublonProprietaire saisie={x.champs} fiches={doublonServeur.fiches}
            onContinuer={() => {
              setNouveauxCopro((l) => l.map((y) => (y.cle === x.cle ? { ...y, doublonConfirme: true } : y)));
              setDoublonServeur(null);
              setReprendreApresComplement((n) => n + 1);
            }}
            onRattacher={(f) => {
              setDoublonServeur(null);
              void rattacherFicheExistante(f).then((ok) => {
                if (ok) { setNouveauxCopro((l) => l.filter((y) => y.cle !== x.cle)); return; }
                setIssue({ sorte: 'erreur', cause: 'saisie', motif: `${f.nomComplet} ne peut pas être rattaché d’ici : sa fiche n’est pas dans le portefeuille. Rien n’est enregistré.` });
              });
            }}
            onAnnuler={() => { setDoublonServeur(null); setNouveauxCopro((l) => l.filter((y) => y.cle !== x.cle)); }} />
        );
      })()}
      {complement !== null && (
        <ModaleComplement objet={modification !== undefined ? 'les modifications' : continuite !== undefined ? 'le propriétaire et le bien' : 'le bien'}
          famille={(famille as Famille | null) ?? null}
          bloquants={complement.bloquants} manquesBien={complement.manquesBien} proposees={complement.proposees} ago={complement.info.ago ?? null}
          proprietaires={complement.info.proprietaires}
          disponible={complement.info.disponible} motifIndisponible={complement.info.motifIndisponible} copieA={complement.info.copieA} enCours={envoi}
          onAnnuler={() => { const bloque = complement.bloquants.length > 0; suiteComplementRef.current = null; setComplement(null); if (bloque) defilerAuPremierManque(); }}
          onValider={(r) => { appliquerValeursBien(r.valeursBien); suiteComplementRef.current = r; setComplement(null); setReprendreApresComplement((n) => n + 1); }} />
      )}
      {/* Après la modale fermée : le succès reste dit sur la page (le bien n'est jamais recréé par erreur). */}
      {modification === undefined && enregistre !== null && issue === null && mailEchec === null && (
        <div className="loc-alerte loc-alerte--verte" role="status" data-bien-enregistre>
          <p style={{ margin: '0 0 8px' }}><strong>✓ Bien enregistré.</strong></p>
          <a className="svv-btn svv-btn-primary gst-btn" href={enregistre}>Ouvrir la fiche du bien</a>
        </div>
      )}
    </form>
  );
}

/**
 * 🔴🔴 Arno (18/11/2026, « Mandat par bien ») — LA FENÊTRE DU N° PARTAGÉ : « Le mandat n° X est déjà utilisé pour <adresse du bien> de ce propriétaire.
 * L'utiliser aussi pour ce bien ? » (Confirmer / Corriger). « Corriger » d'abord : une touche Entrée ne confirme jamais rien.
 */
export function FenetreMandatPartage({ motif, onCorriger, onConfirmer }: { motif: string; onCorriger: () => void; onConfirmer: () => void }) {
  return (
    <ModaleIssue sorte="attention" titre="Mandat déjà utilisé pour ce propriétaire" onFermer={onCorriger} notes={[motif]}
      actions={[{ libelle: 'Corriger', onClick: onCorriger, repere: 'mandat-corriger' },
        { libelle: 'Confirmer', onClick: onConfirmer, principal: true, repere: 'mandat-confirmer' }]} />
  );
}

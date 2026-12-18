'use client';

import { texteCreePar, texteOuvertureFrise, type OuvreurEvenement } from '../../../../lib/gestion/ouvreurEvenement';
import { fermerQuandLaPagePerdLeFocus } from './fermetureMenu';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  actionAMontrer, derniereActionTiers, descriptionVu, enteteActionTiers, libelleMode, mentionActionTiers, MODE_PAR_DEFAUT, MODES_NOUVEAUTES, MOT_VU,
  nombreDElementsTiers, plusTard, seuilDeLElement, seuilNonVu,
  type ActionTiers, type ModeNouveautes, type NouveautesFrise, type VisiteEvenement,
} from '../../../../lib/gestion/nouveautesCollegues';
import { ModaleIssue } from '../location/ModaleIssue';
/**
 * 🔴 DEPUIS LES MODULES **PURS**, JAMAIS DEPUIS LE DÉPÔT. Ce composant vit dans le navigateur : importer
 * `mongaEtapeRepo` le ferait remonter jusqu'à `pg`, donc jusqu'à `dns`, et webpack refuserait de construire
 * TOUTE l'application — page de connexion comprise (incident du 24/09/2026). Le garde
 * `clientBoundary.guard.test.ts` le vérifie.
 */
import {
  carteDeplacable, cartesHorsChronologie,
  cleDOuverture, construireFrise, couleurDeLaCarte, couleurDeLEtape, dateAuCentre, etapeOuvrable, mentionCreation,
  type MentionCreation,
  /* 🔴 LOT FRISE-ORDRE — l'ordre unique de la frise, et le plancher de date d'une carte posée au bout (A1-A3). */
  dernierIdDeLaFrise, dernierJourDeLaFrise, jourDeRepliAuBout, ordreDeLaFrise, poseAuBout,
  motAjout, motGroupeMessages,
  motMailDOrigine, motMontant, motOrigineCarte, motSource, rangerEnLigne, referencesDeLaFrise,
  /* 🔴 LOT FRISE-BULLE-ET-ENREGISTRER — le formulaire naît rempli, et son refus s'explique. Deux fonctions
     PURES, éprouvées dans `frise.test.ts` : l'écran ne reformule ni l'un ni l'autre. */
  refusDEnregistrement, valeursDeLaCarte,
  /* 🔴🔴 LOT FRISE-DATE-OBLIGATOIRE-RENDEZ-VOUS — la règle, sa mention et le jour réellement enregistré. */
  estCarteRendezVous, jourAEnregistrer, MENTION_DATE_RDV,
  /* 🔴🔴 LOT FRISE-DATE-VIDE-PAR-DEFAUT — la date affichée, ou rien si elle n'a pas été saisie. */
  dateAffichee,
  type CaseFrise, type ElementFrise, type EtapeAAfficher,
} from '../../../../lib/gestion/frise';
/* 🔴 LOT GESTION-TACHES-EVENEMENTS — les tâches rattachées : un point rouge à la date de la mission, qui ouvre la tâche. */
import { insererTachesDansLaLigne } from '../../../../lib/gestion/frise';
import type { TacheFrise } from '../../../../lib/gestion/tacheFrise';
import { CSS_POINT_TACHE_FRISE, PointsTachesFrise } from './PointTacheFrise';
import { FenetreTache } from './FenetreTache';
import { ecouterTaches } from './tachesClient';
/* 🔴 LOT MONGA-LIEN-PAR-LE-GESTE — la frise se relit après un rattachement (signal dédié, ou tout classement de mail). */
import { ecouterFrise, friseConcernee } from '../../../../lib/gestion/signalFrise';
import { ecouterClassement } from '../../../../lib/gestion/signalClassement';
import { lignesExpediteur, motSuivieAilleurs } from '../../../../lib/gestion/frise';
/* 🔴 Arno (26/10/2026, R3) — « Transformer en étape » : le geste de correction existant.
   🔴 LOT FRISE-ORDRE, PARTIE B — la grille du « + », composant partagé (`GrilleCartes`), aux deux portes de la transformation. */
import { familleDe as familleCorrection, peutRemettreEnPoint } from '../../../../lib/gestion/correctionEtape';
import { BoutonTransformerEnPoint, GrilleCartes, PanneauTransformerEnEtape } from './GrilleCartes';
/* 🔴 Arno (26/10/2026) — les zones actives des points : centrées, sans chevauchement (module PUR, éprouvé). */
import { CSS_ZONES_POINTS } from '../../../../lib/gestion/zonesPoints';
/* 🔴🔴 (Arno, 10/12/2026) la fenêtre d'un point, posée SOUS le point qu'on survole : l'arithmétique (module PUR, éprouvé). */
import { ECART_SOUS_LE_PICTO_PX, gaucheDeLaFenetre, hautDeLaFenetre } from '../../../../lib/gestion/fenetreSousLePoint';
/* 🔴 LOT FRISE-CORRECTION-MANUELLE — le panneau de correction, la liste des retirés, délier / relier. */
import {
  BoutonsOutilsFrise, CSS_PANNEAU_CORRECTION, ListeRetires, OutilsInterventions, PanneauCorrection, PanneauxOutilsFrise,
  type GesteCorrection, type OutilFrise,
} from './PanneauCorrectionEtape';
/* 🔴🔴 (Arno, 10/12/2026) les deux outils de la frise se posent sur la ligne « URGENCE » du bloc, hors d'elle dans le document. */
import { createPortal } from 'react-dom';
import { signalerFrise } from '../../../../lib/gestion/signalFrise';
import {
  confirmationCarte,
  estRepere, motEtape, TYPES_INFORMATION, TYPES_RESERVOIR, type TypeEtape,
} from '../../../../lib/gestion/mongaEtape';
import { jourParis } from '../../../../lib/temps/paris';
/* 🔴🔴 LOT ETAT-PAR-LA-FRISE — la question posée avant de retirer une clôture vient du module PUR, comme celle
   qui précède sa pose. Deux formulations auraient fini par dire deux choses du même geste. */
import { questionAvantRetrait, retraitCloturerait } from '../../../../lib/gestion/etatParLaFrise';
/* 🔴🔴 LE DÉFILEMENT, PARTAGÉ AVEC LA FRISE DES MAILS. Arno, B.3 : « même code, pas de second chemin. » */
import { useDefilementFrise } from './useDefilementFrise';
/* 🔴🔴 LOT FRISE-ORDRE-POSE-ET-GLISSER — le clic maintenu qui déplace une carte. Même discipline que le
   défilement : le geste vit dans un crochet, l'arithmétique dans un module PUR (`glisserCarte`). */
import { useDrapeauGeste, useGlisserCarte } from './useGlisserCarte';
/* 🔴 LOT FRISE-BULLE-ET-ENREGISTRER — la tolérance de trajet des bulles : le minuteur ici, la règle dans
   `app/lib/gestion/survolBulle.ts`. */
import { useBulleSurvol } from './useBulleSurvol';
import { signalerElementsVus, visiterUneFois } from './visiteEvenement';
import { ChampNombre } from '../location/ChampNombre';
import { ChampHeure } from '../_composants/ChampHeure';
/* 🔴 LOT GESTION-TRADUCTION — le texte d'une étape, traduit s'il y a lieu ; sans traduction, rendu identique à avant. */
import { TexteTraduit } from './TexteTraduit';
import type { TraductionEtape } from '../../../../lib/gestion/traductionCommentaire';

/**
 * ══ 🔴🔴 LOT FRISE-HORIZONTALE — LA FRISE D'AVANCEMENT, EN LIGNE ═════════════════════════════════════════════════
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * DEMANDE D'ARNO (06/10/2026) : « la frise d'avancement devient HORIZONTALE. La liste verticale actuelle
 * disparaît. Données, règles et gestes du lot MONGA-2 inchangés (même module `frise.ts`, aucune perte de
 * fonction). Une seule ligne horizontale, de gauche (plus ancien) à droite (plus récent), reliée par un trait
 * fin. […] VRAIES ÉTAPES = CARRÉS […] MESSAGES SIMPLEMENT INFORMATIFS : petits points discrets posés sur le
 * trait ENTRE les carrés. […] Juste APRÈS le dernier carré d'étape réellement atteinte : un carré “+”. »
 *
 * ═══ 🔴🔴 CE QUI A CHANGÉ, ET CE QUI N'A PAS BOUGÉ D'UN IOTA ════════════════════════════════════════════════════
 *
 * A CHANGÉ : la mise en page, et elle seule. `rangerEnLigne` (module pur) tisse carrés, points et « + » en une
 * suite ; la feuille les pose sur une ligne qui défile.
 *
 * N'A PAS BOUGÉ : `construireFrise`, l'ordre chronologique, les pointillés, les devis comptés par référence, les
 * mots, « étape déduite — aucun mail », la garde SQL sur les étapes Monga, la proposition de clôture, le montant
 * complété à la main, le passage en fiable proposé sans être appliqué. Les épreuves du lot MONGA-2 les tiennent
 * toujours, inchangées.
 *
 * 🔴 LE FORMULAIRE SOUS LA FRISE A ÉTÉ REPRIS PAR LE « + » — et c'est la seule chose retirée, Arno l'ayant
 * accordé en toutes lettres : « Le formulaire “Ajouter une étape” toujours visible sous la frise disparaît,
 * puisqu'il est repris par le “+”. » Rien d'autre n'a été retiré, masqué ni conditionné.
 *
 * ═══ 🔴🔴 LOT FRISE-CONSTRUCTIBLE (06/10/2026) — LA FRISE N'IMPOSE PLUS AUCUNE SUITE ═════════════════════════════
 *
 * DEMANDE D'ARNO : « la frise d'avancement n'impose plus aucune suite d'étapes. Elle se CONSTRUIT avec les vraies
 * étapes, dans l'ordre réel (ex. rendez-vous → devis refusé → nouveau rendez-vous → nouveau devis…). ACCORD
 * D'ARNO : les carrés “attendue” en pointillé sont supprimés. »
 *
 * CE QUI A DISPARU : les carrés en pointillé. Ils PROMETTAIENT un chemin — une ouverture, un devis, une
 * acceptation, une intervention, une clôture, une fois chacun, dans cet ordre — que le dossier réel ne suit pas.
 *
 * CE QUI LES REMPLACE : un RÉSERVOIR. Un clic sur n'importe quel « + » ouvre, sous la frise, les cartes à contour
 * rouge que l'on peut poser ; un clic sur l'une d'elles demande sa date, et elle entre dans la frise en VERT, à
 * sa place chronologique. Chaque type est posable autant de fois que nécessaire.
 *
 * 🔴 TROIS COULEURS, ET CHACUNE DIT UN ÉTAT : ROUGE = à poser (le réservoir, le « + ») · VERT = dans la frise
 * (Monga comme manuelle) · AMBRE = Monga « à confirmer ». Elles ne portent jamais l'information seules — la
 * source est écrite dans la bulle et au lecteur d'écran, et les formes diffèrent aussi.
 *
 * ⚠️ RIEN N'EST PERDU DE MONGA-2 : mêmes données, même module `frise.ts`, mêmes routes, permanence intacte. Les
 * cartes Monga arrivent toujours seules, à leur date, non modifiables ; « à confirmer » garde ses deux boutons ;
 * la proposition de clôture est inchangée.
 *
 * ⚠️ LE DÉFILEMENT HORIZONTAL NE DOIT JAMAIS PIÉGER LA PAGE — révisé au lot FRISES-REPARATION (B). La molette
 * verticale est désormais CONVERTIE en défilement de la frise, mais **uniquement tant que la frise peut encore
 * avancer de ce côté** ; arrivée en butée, elle rend la main à la page, exactement comme avant. C'est la demande
 * d'Arno, et c'est la seule forme qui ne piège pas le lecteur dans le bloc. Tout cela vit dans
 * `useDefilementFrise`, partagé avec la frise des mails.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

interface Reponse {
  etat?: string;
  etapes?: EtapeAAfficher[];
  /** 🔴🔴 (Arno, 13/12/2026, 556) pour le CRÉATEUR seulement : par élément, ce que les collègues ont ajouté ou modifié ; absent / null : rien. */
  nouveautes?: NouveautesFrise | null;
  /** 🔴 LOT GESTION-TACHES-EVENEMENTS — les tâches rattachées (migration 366) ; absent = aucune. */
  taches?: TacheFrise[];
  /**
   * 🔴🔴 LOT CLOTURE-REOUVERTURE — `proposerCloture` A QUITTÉ CE CONTRAT. Il portait la ligne « Clôturer cet
   * événement ? », qui fermait le dossier EN UN CLIC ; Arno demande de la retirer, et de ne fermer que par une
   * carte « Clôture ». À sa place, ce que la GRILLE a besoin de savoir : l'événement est-il ouvert ?
   *
   * ⚠️ `undefined` (une route d'avant ce lot) VAUT « OUVERT », et c'est le repli le moins trompeur : on propose
   * alors « Clôture » comme avant, plutôt que « Réouverture » sur un dossier qui ne l'est pas.
   */
  ouvert?: boolean;
  passagesEnFiableProposes?: { type: TypeEtape; confirmees: number }[];
  /** 🔴 LOT FRISE-CONSTRUCTIBLE — la date d'ouverture de l'ÉVÉNEMENT : la première carte de la frise. */
  ouvertLe?: string;
  /** 🔴 LOT GES-16/21 — l'instant de création de l'événement, lu au journal ; `null`/absent : inconnu. */
  ouvertureCreeeLe?: string | null;
  /** 🔴🔴 (Arno, 27/11/2026, 09h48) qui a ouvert l'événement (ouvreurEvenement) ; absent : réponse d'avant. */
  ouvreur?: OuvreurEvenement | null;
  /** 🔴 LOT MONGA-LIEN-PAR-LE-GESTE — les interventions de cet événement suivies dans un autre ; absent = aucune. */
  suiviesAilleurs?: { reference: string; evenementReference: string }[];
  /** 🔴 LOT FRISE-CORRECTION-MANUELLE — les éléments retirés, les interventions déliées, la 429, la référence GES. */
  retirees?: EtapeAAfficher[];
  deliees?: string[];
  correction?: boolean;
  evenementReference?: string;
  erreur?: string;
}

/**
 * Le jour d'aujourd'hui, en local, au format `AAAA-MM-JJ`.
 *
 * ⚠️ PAS DE `toISOString()`, ET C'EST UN PIÈGE DÉJÀ PAYÉ DANS CE DÉPÔT : il rend l'UTC, et à 23 h à Paris en
 * hiver il écrit DÉJÀ le lendemain. Un formulaire qui propose « demain » par défaut un soir sur deux fabrique des
 * dates fausses sans que personne ne le remarque. On lit donc les champs locaux.
 */
/** « AAAA-MM-JJ » → « JJ/MM/AAAA ». Pas de `Date` construit : le fuseau du lecteur ne doit rien décaler. */
function jourFrCourt(jour: string): string {
  return `${jour.slice(8, 10)}/${jour.slice(5, 7)}/${jour.slice(0, 4)}`;
}

function aujourdhuiLocal(): string {
  return jourParis(new Date()); // jour civil de PARIS, quel que soit le fuseau de la machine (portabilité)
}

/**
 * ══ 🔴🔴 LA FRISE EN LECTURE SEULE — L'HISTORIQUE DES ÉVÉNEMENTS (Arno, 23/10/2026) ═════════════════════════════════════
 *
 * « Chaque événement de l'historique s'ouvre pour afficher sa frise complète et tout son historique (étapes, dates, auteurs,
 * commentaires, pièces), en lecture seule. » La MÊME frise : tout ce qu'elle MONTRE reste (cartes, dates, bulles, « i »,
 * pièces, mail d'origine, tâches) ; tout ce qui ÉCRIT disparaît — les « + », le crayon, Modifier / Retirer, le glisser, ✓ / ✕
 * d'une étape Monga, le montant et la date d'ouverture saisissables. Un contexte plutôt qu'une propriété traversant trois
 * composants : chacun lit `lectureSeule` là où il rend un geste.
 */
const FriseLectureSeule = createContext(false);

/**
 * 🔴🔴 (Arno, 13/12/2026, migration 556) — « les points d'information ajoutés apparaissent en rouge, l'invitant à les survoler ; pareil pour
 * les carrés d'étape ». L'action d'un collègue à montrer pour un élément (son id), selon le mode et la visite précédente — ou `null`. Le
 * point, sa fenêtre et le carré la lisent ici ; hors du créateur (le serveur n'envoie rien), elle rend toujours `null` : rien ne change.
 */
const ContexteNouveautes = createContext<(id: number) => ActionTiers | null>(() => null);

/**
 * 🔴🔴 (Arno, 17/12/2026, migration 576) — « un bouton « Vu » sur chacun de ces éléments ; un clic retire le cercle de cet élément et décrémente
 * « Non vues (N) ». Pas de bouton « tout marquer vu ». » Pour un élément (son id) : l'action non vue qu'il marque (sa version), l'envoi en cours,
 * l'erreur, le geste — `null` : pas de bouton (pas le créateur, rien de non vu, le mode « Désactivé », ou la base sans la 576).
 * 🔴🔴 (Arno, 18/12/2026) « le bouton « Vu » apparaît aussi en mode « Toutes les modifications tiers », sur les éléments pas encore vus » : là, un
 * élément déjà vu garde son cercle (le mode montre tout ce que les collègues ont fait) mais n'a pas de « Vu » ; « Vu » dit, le cercle reste, le
 * bouton s'en va et « Non vues (N) » décompte.
 */
interface VuDeLElement { action: ActionTiers; enCours: boolean; erreur: string | null; dire: () => void }
const ContexteVu = createContext<(id: number) => VuDeLElement | null>(() => null);

/**
 * ══ 🔴🔴 (Arno, 11/12/2026) LA FICHE S'OUVRE SUR UN ÉVÉNEMENT : LES FRISES SE CALENT SANS FAIRE DÉFILER LA PAGE ══════════
 *
 * DEMANDE D'ARNO, mot pour mot : « lorsque je double-clique ou que je clique sur le bouton rouge pour me rendre dans la fiche
 * historique d'un bien sur le détail de la frise de l'événement sélectionné, comme cela le faisait avant, ça ne marche plus !
 * Refaire fonctionner cela comme avant. »
 *
 * CE QUI LE CASSAIT (mesuré en recette) : chaque frise se cale UNE fois, à son ouverture, sur sa dernière étape
 * (`calerSurUneFois`), et ce calage faisait AUSSI défiler la page quand la frise n'était pas à l'écran. Depuis que
 * l'Historique des événements est déplié à l'ouverture de la fiche (10/12/2026), les frises closes, tout en bas, se calaient
 * toutes à l'arrivée et tiraient la fiche loin de l'événement visé.
 *
 * `EvenementsDuBien` fournit ici une RÉFÉRENCE lue au moment du calage : vraie pendant l'arrivée sur un événement visé (jusqu'au
 * premier geste), le calage reste alors horizontal — la piste seule. Absente, ou fausse ⇒ le calage d'avant, à l'identique :
 * l'ouverture ordinaire d'une fiche ne change pas.
 *
 * 🔴🔴 (Arno, 11/12/2026, réponse à la question de l'ouverture ordinaire) : « le calage des frises des événements clos ne doit plus
 * jamais faire défiler la page ». Les frises de l'Historique des événements reçoivent donc une référence TOUJOURS vraie
 * (`CALAGE_TOUJOURS_HORIZONTAL`, `EvenementsDuBien`) : avant 5799e663 elles ne se montaient pas (historique replié), et la page se
 * place de nouveau comme alors.
 */
export const CalageSansDefilerLaPage = createContext<{ readonly current: boolean } | null>(null);

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) OÙ SE POSENT LES DEUX OUTILS DE LA FRISE : SUR LA LIGNE « URGENCE » DU BLOC ═══════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « Il faut que les fonctions du bloc 2 [Retirés de la frise, Interventions Monga de cet
 * événement, Modifier les informations de l'événement] soient intégrées dans la ligne de la copie 3 [ligne URGENCE]. […]
 * L'objectif est de rendre le bloc frise d'un événement plus compact sur la hauteur. »
 *
 * La ligne « URGENCE » appartient à la fiche du bien (`EvenementsDuBien`), pas à la frise ; mais ce que ces deux outils
 * montrent (les éléments retirés, les interventions) et ce qu'ils font (remettre, délier, relier — avec la modale de
 * clôture) appartient à la frise. La fiche réserve donc DEUX EMPLACEMENTS, et la frise y pose elle-même ses boutons et
 * ses panneaux : rien n'est lu deux fois, aucun geste n'est recopié.
 */
export interface EmplacementsOutilsFrise {
  /** Sur la ligne d'actions, à gauche de « Modifier les informations de l'événement ». `null` : la ligne n'est pas encore montée. */
  boutons: HTMLElement | null;
  /** Sous la ligne : les panneaux ouverts s'y posent, avec le contenu et les gestes des replis d'avant. */
  panneaux: HTMLElement | null;
  /** La classe des boutons — celle de la ligne qui les reçoit : ses trois boutons ont ainsi une seule définition. */
  classeBouton: string;
}

export function FriseAvancement({
  evenementId, onGeste, onOuvrirFil, onEtatEvenement, compact = false, lectureSeule = false, outils,
}: {
  /**
   * 🔴🔴 (Arno, 10/12/2026) les deux emplacements de la ligne d'actions du bloc (voir `EmplacementsOutilsFrise`).
   * ⚠️ ABSENT ⇒ LA FRISE EST CELLE D'AVANT : « Retirés de la frise (N) » et « Interventions Monga de cet événement » sont
   * deux replis, sous elle. C'est ce qui la garde entière partout où aucune ligne ne les reçoit.
   */
  outils?: EmplacementsOutilsFrise;
  /** L'historique des événements : la frise se lit, rien ne s'y écrit. */
  lectureSeule?: boolean;
  evenementId: number;
  /** Le compte rendu remonte à l'écran qui porte la frise : un seul bandeau par écran, jamais deux. */
  onGeste?: (message: string) => void;
  /** Ouvrir le mail d'origine d'une étape Monga. Absent = l'étape n'est pas cliquable. */
  onOuvrirFil?: (filId: number) => void;
  /**
   * ══ 🔴🔴 LOT CLOTURE-REOUVERTURE — `onProposerCloture` A ÉTÉ RETIRÉ ════════════════════════════════════════
   *
   * Il portait la ligne « Clôturer cet événement ? » de la frise — la fermeture EN UN CLIC. Arno (08/10/2026) :
   * « Retire la ligne ou le bouton qui permettait de fermer un événement en un seul clic (ailleurs que par la
   * carte Clôture). »
   *
   * 🔴 CE QU'IL PROTÉGEAIT EST RENFORCÉ, PAS PERDU : fermer restait un geste humain (« jamais automatique »),
   * et le reste — mais il passe désormais par une CARTE, qui porte une date et demeure sur la frise. On ne perd
   * pas un garde-fou, on gagne une trace. La fermeture elle-même emprunte toujours `changerEtatEvenement`.
   */
  /**
   * ══ 🔴🔴 LOT MARQUES-EVENEMENT-EN-COURS — « L'ÉTAT DE CET ÉVÉNEMENT VIENT DE CHANGER » ════════════════════
   *
   * CONSTAT D'ARNO (08/10/2026) : il rouvre l'événement du bien 315 par la carte « Réouverture », et la bande
   * orange de la fiche ne revient pas. Elle est pourtant SUR LA MÊME PAGE, quelques centimètres plus haut.
   *
   * 🔴 PARCE QUE PERSONNE NE LA PRÉVIENT. La frise relit SA frise (`charger`), et c'est tout : l'en-tête de la
   * fiche, le bloc « Événements » et les lignes de l'historique gardent ce qu'ils avaient lu en arrivant. Arno
   * demande que la bande « revienne après une réouverture, SANS rechargement manuel » — il faut donc un signal.
   *
   * 🔴 IL NE PART QUE QUAND L'ÉTAT A VRAIMENT CHANGÉ, et la ROUTE le dit (`etatEvenement`). Le faire partir à
   * chaque carte ferait relire toute la fiche pour un simple « Devis reçu ».
   *
   * ⚠️ ABSENT ⇒ RIEN, et la frise est exactement celle d'avant ce lot : c'est ce qui la garde rendable hors de
   * la fiche du bien.
   */
  onEtatEvenement?: () => void;
  /** Dans la fiche du bien, la frise est plus serrée : même contenu, moins de marges. */
  compact?: boolean;
}) {
  const [vue, setVue] = useState<
    { v: 'charge' } | { v: 'erreur'; m: string } | { v: 'ok'; d: Reponse }
  >({ v: 'charge' });
  /**
   * ══ 🔴🔴 LA BULLE VIT **HORS** DE LA PISTE — DÉFAUT MESURÉ À L'ÉCRAN LE 06/10/2026 ═════════════════════════
   *
   * En CSS, `overflow-x:auto` force l'autre axe à `auto` : la piste devient un conteneur de défilement
   * VERTICAL, et tout ce qui en dépasse est COUPÉ. Mesuré : une bulle ouverte était tronquée de 132 px, puis
   * encore de 34 px après avoir réservé de la place sous la rangée — la hauteur visible de la piste (182 px) ne
   * suit pas celle de son contenu (274 px). C'est une impasse : on ne peut pas réserver assez.
   *
   * 🔴 LA BULLE EST DONC RENDUE SOUS LA FRISE, hors du conteneur qui défile. Elle n'est plus jamais coupée, elle
   * tient sur un écran étroit, et elle garde les deux chemins qu'Arno demande : le SURVOL la montre
   * (`apercu`), le CLIC la fixe (`fixe`) — « au survol (et au clic au clavier) ».
   *
   * ═══ 🔴🔴 LOT FRISE-COMPACTE — LES DEUX CHEMINS NE SE POSENT PLUS AU MÊME ENDROIT ═══════════════════════════
   *
   * Arno (06/10/2026) : « L'ESPACE EN DESSOUS ne se déploie QUE lorsqu'une action le demande : clic sur une
   * carte ou un point (bulle de détail), clic sur un “+” (réservoir), formulaire d'ajout ou de modification. »
   *
   * 🔴 LE SURVOL N'EST PAS UNE ACTION QUI DÉPLOIE. S'il déployait, passer la souris sur la frise ferait sauter
   * de 92 px tout ce qui est en dessous — l'historique du bien — à chaque fois qu'on l'effleure. La bulle de
   * SURVOL est donc FLOTTANTE : elle se pose par-dessus, et ne prend aucune place dans le flux.
   *
   * 🔴 LE CLIC, LUI, DÉPLOIE : c'est une intention, elle dure, et l'on veut lire la bulle sans garder la souris
   * immobile. Même composant, même contenu, une seule classe de différence — deux rendus distincts auraient fini
   * par diverger sur « mail supprimé — étape conservée », comme l'avertit déjà `BulleDetail`.
   */
  /**
   * 🔴🔴 LOT FRISE-BULLE-ET-ENREGISTRER — LE SURVOL PASSE PAR UN CROCHET, PLUS PAR UN `useState` NU.
   *
   * ARNO : « la bulle se ferme dès que la souris quitte le point → on ne peut jamais cliquer dans la bulle. »
   * C'était littéral : `onMouseLeave` du point remettait cet état à `null`, et la bulle — rendue SOUS la frise
   * — disparaissait avant que la souris n'y arrive. Ses liens « Modifier » et « Retirer » n'étaient donc
   * atteignables que par le CLIC, qui épingle, et rien ne le disait.
   *
   * 🔴 LA RÈGLE EST AILLEURS (`survolBulle.ts`, module pur) : fermeture DIFFÉRÉE de 300 ms, annulée par une
   * entrée sur le point OU sur la bulle. Ici, on ne garde que le branchement.
   */
  const bulle = useBulleSurvol();
  const apercu = bulle.cible;
  /**
   * ══ 🔴🔴 (Arno, 10/12/2026) LA FENÊTRE D'UN POINT S'OUVRE SOUS LE POINT QU'ON SURVOLE ═══════════════════════════════════
   *
   * DEMANDE D'ARNO, mot pour mot : « lorsque l'on survole un point d'information, que la fenêtre s'ouvre centrée depuis la
   * position du point d'origine, mais juste en dessous, que l'on puisse avec le curseur balayer tous les points
   * d'informations les uns après les autres sans que l'ouverture d'une fenêtre empêche de passer au point suivant ».
   *
   * 🔴 ELLE RETIENT OÙ EST LE POINT — son abscisse, et l'ordonnée sous la LIGNE des points —, lue AU SURVOL dans le repère
   * du cadre, exactement comme la bulle du « i » juste en dessous : la fenêtre est rendue hors de la piste (qui coupe ce
   * qui dépasse) et doit donc se replacer elle-même sous le point.
   *
   * ⚠️ CE QUI COMMANDE L'AFFICHAGE RESTE `bulle.cible` : cette charge-ci ne dit que OÙ. Une charge périmée derrière une
   * fenêtre fermée ne se voit pas, et elle est remplacée au survol suivant.
   */
  const [sousLePoint, setSousLePoint] = useState<{ cle: string; x: number; haut: number } | null>(null);
  /**
   * ══ 🔴🔴 LOT FRISE-HORODATAGE-SECONDE-ET-PICTOS, POINT 7② — LA BULLE DU « i » ══════════════════════════════
   *
   * ARNO : « au SURVOL, affichage INSTANTANÉ (sans délai) d'une bulle avec le texte saisi dans le champ
   * “Texte” de la carte ; si le texte est vide, “i” grisé et bulle “Aucun commentaire” ».
   *
   * 🔴 ELLE RETIENT UNE ABSCISSE, et c'est nécessaire : la bulle est rendue HORS de la piste — qui coupe ce
   * qui dépasse (défaut mesuré au lot FRISE-HORIZONTALE : 132 px de texte tronqués) — et doit donc se replacer
   * sous le « i » qu'on survole. L'abscisse est lue au survol, dans le repère du cadre.
   */
  /**
   * 🔴🔴 (Arno, 10/12/2026, le soir) ELLE RETIENT AUSSI UNE ORDONNÉE, ET LA LIGNE « AJOUTÉE LE … PAR … ».
   * « Remonter la bulle d'information qui s'ouvre juste en dessous du picto (actuellement elle est trop basse, elle doit
   * s'afficher juste en dessous du picto). » Elle se posait à `top:100%` du cadre — sous TOUTE la frise, 90 px sous le
   * picto (mesuré en recette). `haut` est lu au survol, comme l'abscisse : le bas de la rangée des pictos, plus un peu d'air.
   * `pose` est le texte de la petite bulle sombre du navigateur (l'attribut `title` de la carte) : il passe en tête de
   * cette bulle-ci, qui n'est donc plus recouverte par elle (voir le « i », plus bas).
   */
  const [commentaire, setCommentaire] = useState<{
    id?: number; origine: string; pose: string | null; texte: string | null; traduction?: TraductionEtape | null;
    x: number; haut: number;
  } | null>(null);
  /**
   * 🔴 LA BULLE DU « i » SUIT LA MÊME RÈGLE (Arno : « Même comportement pour la bulle du “i” des carrés »).
   * Deux crochets et non un seul : les deux bulles peuvent se succéder sous la souris, et un état partagé
   * ferait fermer l'une au nom de l'autre.
   */
  const bulleTexte = useBulleSurvol();
  const [fixe, setFixe] = useState<string | null>(null);
  const ouvert = fixe ?? apercu;
  const [ajout, setAjout] = useState(false);
  /**
   * ══ 🔴🔴 LOT FRISE-CONSTRUCTIBLE — LE RÉSERVOIR, ET LA DATE QU'IL PROPOSE ══════════════════════════════════
   *
   * `null` = fermé. Ouvert, il porte le JOUR PROPOSÉ par le « + » qui l'a ouvert : aujourd'hui pour le gros
   * « + » de fin, une date entre les deux voisines pour un « + » intercalaire (Arno, point 4).
   *
   * 🔴 UN SEUL RÉSERVOIR POUR TOUS LES « + », et c'est la raison pour laquelle il vit ici plutôt que dans chaque
   * carré : deux réservoirs ouverts côte à côte, chacun avec sa date, seraient deux formulaires concurrents pour
   * le même geste. Le « + » qui l'ouvre ne fait que lui passer une date de départ.
   */
  const [reservoir, setReservoir] = useState<
    /**
     * 🔴🔴 LOT FRISE-PLUS-INTERCALAIRE (08/10/2026) — LE RÉSERVOIR RETIENT D'OÙ IL A ÉTÉ OUVERT.
     *
     * `apresId` : la place demandée (points 1 et 2) — `undefined` pour le gros « + » rouge, qui pose au bout.
     * `forme`   : la forme présélectionnée (point 3) — « Simple information (point) » depuis un intercalaire,
     *             « Étape (carré) » depuis le gros « + ». On peut toujours en changer à la main.
     */
    { jour: string; apresId?: number | 'debut'; forme: 'etape' | 'information' } | null>(null);
  /**
   * 🔴 LE TYPE CHOISI DANS LE RÉSERVOIR. Le formulaire s'ouvre avec sa carte déjà désignée — c'est ce que
   * « clic sur un carré du réservoir → petit formulaire » veut dire (Arno, point 2).
   */
  const [typePose, setTypePose] = useState<TypeEtape | null>(null);
  /**
   * 🔴🔴 LOT ATTENTION-ET-MODIFIER — L'ÉTAPE MANUELLE QU'ON MODIFIE. `null` = on ajoute.
   *
   * DEMANDE D'ARNO : « dans la bulle d'une étape ou d'une information ajoutée à la main, ajoute “Modifier”, à
   * côté de “Retirer”. Il rouvre le même formulaire prérempli (type, date, heure, texte) et passe par la route
   * PATCH existante. Les étapes Monga restent non modifiables. »
   *
   * 🔴 LE MÊME FORMULAIRE, ET NON UN SECOND. Un panneau d'édition écrit à part aurait fini par proposer d'autres
   * types que l'ajout, ou par oublier la bascule « Étape / Simple information ». C'est le même composant, avec
   * une valeur de départ.
   */
  const [modifie, setModifie] = useState<EtapeAAfficher | null>(null);
  /**
   * ══ 🔴🔴 LOT FRISE-PICTOS-PLUS-GRANDS-ET-RECHERCHE-BIEN-ENTIER, POINT 2 — LE CRAYON EST UNE BASCULE ════════
   *
   * ARNO : « 1er clic sur ✎ : le bloc s'ouvre. 2e clic sur le MÊME ✎ : le bloc se referme. 3e clic : il se
   * rouvre […] Si des modifications non enregistrées sont en cours au moment de refermer : petite
   * confirmation “Abandonner les modifications ?” (Oui / Non) — jamais de perte silencieuse. »
   *
   * `saisieSale` — ce que le formulaire DIT de lui-même (il est seul à connaître ses huit champs).
   * `abandon`    — on a demandé à refermer une saisie sale : la question est posée, rien n'est perdu.
   */
  const [saisieSale, setSaisieSale] = useState(false);
  const [abandon, setAbandon] = useState(false);
  const [occupe, setOccupe] = useState(false);
  /**
   * 🔴🔴 (Arno, 10/12/2026) LES DEUX OUTILS POSÉS SUR LA LIGNE D'ACTIONS : lequel a son panneau ouvert. Deux bascules
   * indépendantes, comme les deux replis d'avant (on pouvait ouvrir l'un, l'autre, ou les deux). Ne sert que si la fiche a
   * réservé des emplacements (`outils`) : sans eux, ce sont les replis, qui tiennent leur état eux-mêmes.
   */
  const [outilsOuverts, setOutilsOuverts] = useState<Record<OutilFrise, boolean>>({ retires: false, interventions: false });
  /**
   * ══ 🔴🔴 LE DÉFILEMENT VIENT DU CROCHET PARTAGÉ, ET DE NULLE PART AILLEURS ═════════════════════════════════
   *
   * Arno, point B.3 : « Applique les MÊMES règles de défilement à la frise des mails (A) : même code, pas de
   * second chemin. » Les flèches, la molette, le glisser, le clavier et le calage d'ouverture sont dans
   * `useDefilementFrise` — ce composant n'en garde aucune copie.
   *
   * ⚠️ `vue` EN TÉMOIN DE RELECTURE : la largeur de la piste change à chaque relecture (une étape confirmée,
   * un montant saisi), et les flèches doivent se remesurer sans qu'on touche la frise.
   */
  /**
   * 🔴🔴 LOT FRISE-POIGNEE-DE-SAISIE — LES DEUX GESTES NE SE DISPUTENT PLUS L'APPUI. `gesteDeCarte` dit à la
   * piste de ne pas tirer tant qu'une carte est saisie ; c'est la correction du constat d'Arno (« le geste ne
   * prend pas »). La référence est créée ici parce que les deux crochets doivent la partager.
   */
  const drapeauGeste = useDrapeauGeste();
  const defilement = useDefilementFrise<HTMLOListElement>(vue, drapeauGeste.lire);
  const { bords } = defilement;

  /**
   * ══ 🔴🔴 LOT FRISE-ORDRE-POSE-ET-GLISSER, POINT 8 — LE GLISSER, ET CE QU'IL ENREGISTRE ═════════════════════
   *
   * ARNO : « au relâchement, sa nouvelle place est enregistrée ».
   *
   * 🔴 L'ORDRE COMPLET PART AU SERVEUR, et non « telle carte après telle autre » : c'est idempotent, et la
   * route peut vérifier l'ensemble d'un coup (bornes immobiles, rien avant l'Ouverture).
   *
   * ⚠️ L'OUVERTURE DÉRIVÉE EST RETIRÉE DE L'ENVOI : elle n'est pas une ligne de la table (son identifiant est
   * `0`, qui n'existe pas en base), et la route refuserait l'ensemble entier à cause d'elle.
   */
  /**
   * ══ 🔴🔴 CE QUI PART AU SERVEUR : LA SUITE **COMPLÈTE**, POINTS COMPRIS ════════════════════════════════════
   *
   * 🔴 DÉFAUT TROUVÉ À L'ÉCRAN LE 08/10/2026. Le glisser lit la rangée dans le DOM, qui ne contient que les
   * CARRÉS : les POINTS (messages informatifs) en étaient absents, l'ordre envoyé était incomplet, et le dépôt
   * le refusait en bloc — à juste titre : renuméroter sur un ensemble partiel écraserait l'ordre des absents.
   * Résultat, sur toute frise portant un point, AUCUN déplacement n'aboutissait.
   *
   * 🔴 ON RECONSTITUE DONC LA SUITE ENTIÈRE AVANT D'ENVOYER : les carrés prennent leur nouvel ordre, les points
   * gardent leur place (`sequenceReordonnee`, module pur). La règle se relit en une phrase — « j'ai déplacé un
   * carré, les points n'ont pas bougé ».
   *
   * ⚠️ L'OUVERTURE DÉRIVÉE EST RETIRÉE : son identifiant est `0`, qui n'existe pas en base.
   */
  const deposer = useCallback((ordre: number[]): void => {
    void agirRef.current?.(
      `/api/admin/gestion/evenements/${evenementId}/frise`, 'PATCH',
      { geste: 'ordre', cartes: ordre.filter((id) => id > 0) });
  }, [evenementId]);
  const {
    saisie: carteSaisie, commencer: saisirLaCarte, commencerParLaPoignee: saisirParLaPoignee,
    repere: poserLeRepere,
  } = useGlisserCarte(defilement.ref, deposer, drapeauGeste.poser);

  const charger = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/gestion/evenements/${evenementId}/frise`, { cache: 'no-store' });
      const d = (await res.json()) as Reponse;
      if (d.etat !== 'ok') { setVue({ v: 'erreur', m: d.erreur ?? 'Frise indisponible.' }); return; }
      setVue({ v: 'ok', d });
      /* 🔴🔴 (Arno, 10/12/2026) UN OUTIL QUI N'A PLUS RIEN À MONTRER SE REFERME : son bouton quitte la ligne (« ne pas
         afficher »), et s'il y revient plus tard — un élément de nouveau retiré — il revient FERMÉ. C'était déjà le cas du
         repli d'avant, démonté dès que sa liste se vidait. */
      setOutilsOuverts((o) => {
        const retires = o.retires && (d.retirees ?? []).length > 0;
        const interventions = o.interventions && (referencesDeLaFrise(d.etapes ?? []).length > 0 || (d.deliees ?? []).length > 0);
        return retires === o.retires && interventions === o.interventions ? o : { retires, interventions };
      });
    } catch {
      setVue({ v: 'erreur', m: 'La frise n’a pas répondu.' });
    }
  }, [evenementId]);

  useEffect(() => { void charger(); }, [charger]);
  /* 🔴🔴 Arno (13/12/2026, migration 556) — OUVRIR LA FICHE DE L'ÉVÉNEMENT ENREGISTRE LA VISITE : la frise qui s'affiche la fait, une fois par page
     (`visiterUneFois`). C'est elle qui vaut « vu » pour les nouveautés des collègues ; la ligne de la liste du bien s'éteint. */
  const [visite, setVisite] = useState<VisiteEvenement | null>(null);
  useEffect(() => {
    let vivant = true;
    void visiterUneFois(evenementId).then((v) => { if (vivant) setVisite(v); });
    return () => { vivant = false; };
  }, [evenementId]);
  /* 🔴🔴 (Arno, 13/12/2026) LE ROUGE : « les dernières modifications faites par un autre collègue sont en rouge » — par défaut les NON VUES
     (après la visite PRÉCÉDENTE : elles restent rouges tant qu'on est sur la page), jamais avant la mise en service.
     LE BOUTON À 3 ÉTATS (« Non vues », « Toutes les modifications tiers », « Désactivé ») : « Non vues » à CHAQUE ouverture de la fiche — le
     choix ne vaut que pour la consultation en cours (aucune préférence enregistrée) et ne modifie aucune donnée. */
  const [mode, setMode] = useState<ModeNouveautes>(MODE_PAR_DEFAUT);
  const nouveautes = vue.v === 'ok' ? vue.d.nouveautes ?? null : null;
  /* 🔴🔴 (Arno, 17/12/2026, 576) les « Vu » dits dans cette page (élément → jusqu'où il est vu) et l'envoi en cours (ou son erreur) */
  const [vusDeLaPage, setVusDeLaPage] = useState<Readonly<Record<string, string>>>({});
  const [envoiVu, setEnvoiVu] = useState<{ id: number; erreur: string | null } | null>(null);
  /* Un seul calcul, enfermé dans sa mémorisation : passer `nouveautes` ou le seuil à une fonction APRÈS elle empêche le compilateur React
     de la garder (react-hooks/preserve-manual-memoization). */
  const { actionDe, aVoir, nbNonVues, nbToutes, vuJusqua } = useMemo<{
    actionDe: (id: number) => ActionTiers | null; aVoir: (id: number) => ActionTiers | null; nbNonVues: number; nbToutes: number; vuJusqua: string | null;
  }>(() => {
    const rien = { actionDe: () => null, aVoir: () => null, nbNonVues: 0, nbToutes: 0, vuJusqua: null };
    if (nouveautes === null) return rien;
    /* 🔴🔴 (576) « non vue » = après ce que le créateur a vu de CET élément (son « Vu ») ; la visite de la fiche ne vaut plus « vu » */
    const parVu = nouveautes.parVu;
    if (parVu !== undefined) {
      const seuilDe = (id: string): string => seuilDeLElement(parVu, id, vusDeLaPage);
      const nonVues = nombreDElementsTiers(nouveautes, 'non_vues', seuilDe);
      return {
        actionDe: (id: number): ActionTiers | null => actionAMontrer(nouveautes.actions[String(id)], mode, seuilDe(String(id))),
        /* 🔴🔴 (Arno, 18/12/2026) « Vu » en « Non vues » ET en « Toutes les modifications tiers », sur les éléments pas encore vus ; jamais en « Désactivé » */
        aVoir: (id: number): ActionTiers | null => (mode === 'desactive' ? null : actionAMontrer(nouveautes.actions[String(id)], 'non_vues', seuilDe(String(id)))),
        nbNonVues: nonVues,
        nbToutes: nombreDElementsTiers(nouveautes, 'toutes', seuilDe),
        vuJusqua: nonVues === 0 ? derniereActionTiers(nouveautes) : null,
      };
    }
    if (visite === null) return rien;
    const seuil = seuilNonVu(visite.precedente, nouveautes.depuis);
    return {
      actionDe: (id: number): ActionTiers | null => actionAMontrer(nouveautes.actions[String(id)], mode, seuil),
      aVoir: () => null,
      nbNonVues: nombreDElementsTiers(nouveautes, 'non_vues', seuil),
      nbToutes: nombreDElementsTiers(nouveautes, 'toutes', seuil),
      vuJusqua: null,
    };
  }, [nouveautes, visite, mode, vusDeLaPage]);
  /* 🔴🔴 (576) LA LISTE APPREND CE QUI RESTE À VOIR : à chaque compte (au chargement, puis après chaque « Vu »), et, quand il ne reste rien,
     jusqu'où tout est vu — le cadre rouge, le message et la remontée en tête s'éteignent ; une relecture plus récente les rallume. */
  const regleDuVu = nouveautes?.parVu !== undefined;
  useEffect(() => {
    if (!regleDuVu) return;
    signalerElementsVus({ evenementId, nonVues: nbNonVues, vuJusqua });
  }, [regleDuVu, evenementId, nbNonVues, vuJusqua]);
  /* 🔴🔴 (576) « Vu » sur un élément : la version montrée (la plus récente non vue), enregistrée par le serveur — qui, quand, journalisé. Réussi :
     le cercle de l'élément s'éteint et « Non vues (N) » décompte ; refusé ou sans réponse : le cercle reste, et l'erreur est dite sous le bouton. */
  const direVu = (id: number, a: ActionTiers): void => {
    if (a.version === undefined) return;
    setEnvoiVu({ id, erreur: null });
    void (async () => {
      try {
        const res = await fetch(`/api/admin/gestion/evenements/${evenementId}/vu`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ etapeId: id, version: a.version }), cache: 'no-store',
        });
        const d = (await res.json().catch(() => ({}))) as { etat?: string; jusqua?: unknown; motif?: unknown };
        if (!res.ok || d.etat !== 'ok' || typeof d.jusqua !== 'string') {
          setEnvoiVu({ id, erreur: typeof d.motif === 'string' && d.motif !== '' ? d.motif : '« Vu » n’a pas été enregistré.' });
          return;
        }
        const jusqua = d.jusqua;
        setVusDeLaPage((v) => ({ ...v, [String(id)]: plusTard(v[String(id)], jusqua) ?? jusqua }));
        setEnvoiVu(null);
      } catch {
        setEnvoiVu({ id, erreur: '« Vu » n’a pas été enregistré : le serveur n’a pas répondu.' });
      }
    })();
  };
  const vuDe = (id: number): VuDeLElement | null => {
    const a = aVoir(id);
    if (a === null || a.version === undefined) return null;
    const ici = envoiVu !== null && envoiVu.id === id;
    return { action: a, enCours: ici && envoiVu.erreur === null, erreur: ici ? envoiVu.erreur : null, dire: () => direVu(id, a) };
  };
  /* visible pour le créateur (lui seul reçoit des nouveautés), et seulement s'il existe au moins une modification tiers sur l'événement */
  const selecteurNouveautes = nbToutes > 0
    ? <SelecteurNouveautes mode={mode} onMode={setMode} nonVues={nbNonVues} toutes={nbToutes} /> : null;
  /* 🔴 LOT GESTION-TACHES-EVENEMENTS — la tâche ouverte depuis son point ; tout geste sur une tâche relit la frise. */
  const [tacheOuverte, setTacheOuverte] = useState<number | null>(null);
  useEffect(() => ecouterTaches(() => { void charger(); }), [charger]);
  /**
   * 🔴 LOT MONGA-LIEN-PAR-LE-GESTE — « la frise de l'événement concerné se recharge à l'écran sans avoir à recharger
   * la page » (Arno). Deux signaux : celui des gestes de rattachement (qui nomme l'événement quand il le connaît), et
   * celui de tout classement de mail, déjà émis par les fenêtres d'un mail — un mail qui change de carte peut changer
   * la frise de celle-ci (sa référence Monga vient d'être reliée).
   */
  useEffect(() => ecouterFrise((id) => { if (friseConcernee(id, evenementId)) void charger(); }), [charger, evenementId]);
  useEffect(() => ecouterClassement(() => { void charger(); }), [charger]);

  /**
   * 🔴 « ÉCHAP OU “FERMER” REFERME LE RÉSERVOIR » (Arno, point 2). Les deux, et c'est le minimum : la souris a
   * son bouton, le clavier a sa touche. Un panneau qu'on ne peut fermer qu'à la souris piège celui qui vient
   * d'y saisir une date au clavier.
   *
   * ⚠️ L'ÉCOUTEUR N'EXISTE QUE TANT QUE LE RÉSERVOIR EST OUVERT : un écouteur global permanent intercepterait
   * Échap pour tous les autres panneaux de l'écran, qui ont le leur.
   */
  const fermerReservoir = useCallback((): void => {
    setReservoir(null); setAjout(false); setTypePose(null); setModifie(null);
    /* 🔴 LOT FRISE-PICTOS-PLUS-GRANDS… — refermer, c'est aussi oublier la question posée et l'état de la
       saisie : sans cela, la prochaine ouverture hériterait d'un « sale » qui n'est plus vrai, et le crayon
       demanderait d'abandonner une saisie qui n'existe pas. */
    setSaisieSale(false); setAbandon(false);
  }, []);

  /**
   * ══ 🔴🔴 LOT FRISE-COMPACTE — TOUT REFERMER, ET LES QUATRE FAÇONS DE LE DEMANDER ═══════════════════════════
   *
   * Arno, point 2 : « Il se replie dès que l'action est terminée ou annulée (Échap, “Fermer”, clic à côté,
   * validation). Une seule zone ouverte à la fois. »
   *
   * 🔴 UNE SEULE PORTE DE FERMETURE. Avant ce lot, Échap ne fermait que le réservoir, et la bulle n'avait aucun
   * moyen de se refermer autrement qu'en recliquant exactement la carte qui l'avait ouverte. Quatre chemins vers
   * la même fin demandent une seule fonction, sans quoi l'un d'eux oublie toujours quelque chose.
   */
  const toutRefermer = useCallback((): void => {
    setReservoir(null); setAjout(false); setTypePose(null); setModifie(null);
    setFixe(null);
    /* 🔴 LES DEUX BULLES DE SURVOL AUSSI (lot FRISE-BULLE-ET-ENREGISTRER) : depuis qu'elles survivent à la
       sortie de la souris, Échap et le clic ailleurs sont les deux seules façons de s'en débarrasser quand on
       a quitté la frise sans repasser dessus. Les oublier aurait laissé une bulle sur l'écran. */
    bulle.fermer(); bulleTexte.fermer(); setCommentaire(null);
  }, [bulle, bulleTexte]);

  /**
   * ⚠️ L'ÉCOUTEUR N'EXISTE QUE TANT QU'UNE ZONE EST OUVERTE. Un écouteur global permanent intercepterait Échap
   * pour tous les autres panneaux de l'écran, qui ont le leur — et écouterait chaque clic de la page pour rien.
   *
   * ⚠️ `pointerdown` ET NON `click` POUR LE « CLIC À CÔTÉ » : un `click` naît à la MONTÉE du pointeur, après que
   * nos propres gestionnaires ont agi — et un glisser de la frise qui se termine hors du bloc aurait alors
   * refermé la zone qu'on venait d'ouvrir. La descente dit l'intention au bon moment.
   */
  /* 🔴 LOT FRISE-BULLE-ET-ENREGISTRER — LES BULLES DE SURVOL COMPTENT AUSSI. Depuis qu'elles survivent à la
     sortie de la souris, Échap doit pouvoir les chasser : une bulle qu'on ne peut fermer qu'en la survolant
     puis en attendant est une bulle qui décide à notre place. */
  const quelqueChoseEstOuvert = reservoir !== null || ajout || fixe !== null
    || bulle.cible !== null || bulleTexte.cible !== null;
  const moi = useRef<HTMLElement | null>(null);
  /* 🔴🔴 (Arno, 10/12/2026) les deux emplacements de la ligne d'actions du bloc, quand la fiche les a réservés. */
  const hoteBoutons = outils?.boutons ?? null;
  const hotePanneaux = outils?.panneaux ?? null;

  useEffect(() => {
    if (!quelqueChoseEstOuvert) return undefined;
    const surTouche = (e: KeyboardEvent): void => { if (e.key === 'Escape') toutRefermer(); };
    const surClicAilleurs = (e: PointerEvent): void => {
      const cible = e.target;
      if (cible instanceof Node && moi.current !== null && moi.current.contains(cible)) return;
      /* 🔴🔴 (Arno, 10/12/2026) « Retirés de la frise » et « Interventions Monga » vivent désormais sur la ligne d'actions du
         bloc — HORS de la frise dans le document, mais ce sont toujours SES outils : un clic sur leurs boutons ou dans leurs
         panneaux n'est pas « à côté », exactement comme lorsqu'ils étaient sous elle. Sans cette ligne, ouvrir « Retirés »
         aurait refermé un formulaire d'ajout en cours de saisie. */
      if (cible instanceof Node && (hoteBoutons?.contains(cible) === true || hotePanneaux?.contains(cible) === true)) return;
      /* Arno (23/10/2026) — la modale de confirmation (Clôturer) est rendue HORS de la frise : un clic dedans n'est pas « à côté ». */
      if (cible instanceof Element && cible.closest('.mis-voile, [role="dialog"], [role="alertdialog"]') !== null) return;
      toutRefermer();
    };
    window.addEventListener('keydown', surTouche);
    document.addEventListener('pointerdown', surClicAilleurs);
    /* 🔴 LOT GESTION-MENU-HISTORIQUE — et un clic dans le corps d'un mail (iframe), qui ôte le focus à la page. */
    const lacher = fermerQuandLaPagePerdLeFocus(toutRefermer);
    return () => {
      lacher();
      window.removeEventListener('keydown', surTouche);
      document.removeEventListener('pointerdown', surClicAilleurs);
    };
  }, [quelqueChoseEstOuvert, toutRefermer, hoteBoutons, hotePanneaux]);

  /**
   * Ouvrir le réservoir à partir d'un « + » — gros (aujourd'hui) ou intercalaire (date entre les voisines).
   *
   * 🔴 IL FERME LA BULLE : « une seule zone ouverte à la fois » (Arno). Deux panneaux déployés l'un sous l'autre
   * rendraient au bloc la hauteur de trois lignes qu'on vient justement de lui retirer.
   */
  const ouvrirReservoir = useCallback((
    jour: string, apresId?: number | 'debut', forme: 'etape' | 'information' = 'etape',
  ): void => {
    setFixe(null); bulle.fermer(); bulleTexte.fermer(); setCommentaire(null);
    setModifie(null); setTypePose(null); setAjout(false); setReservoir({ jour, apresId, forme });
  }, [bulle, bulleTexte]);

  /**
   * ══ 🔴🔴 LE GESTE DU CRAYON, EN UN SEUL ENDROIT (point 2) ═══════════════════════════════════════════════
   *
   * Trois cas, et ils sont tous les trois d'Arno :
   *   · le bloc est fermé, ou ouvert sur une AUTRE carte ⇒ il s'ouvre sur celle-ci (« le bloc bascule sur
   *     cette autre carte ») ;
   *   · il est ouvert sur CETTE carte et rien n'a été saisi ⇒ il se referme ;
   *   · il est ouvert sur CETTE carte et une saisie est en cours ⇒ on DEMANDE avant de perdre quoi que ce soit.
   *
   * ⚠️ CHANGER DE CARTE NE DEMANDE RIEN, ET C'EST VOULU : Arno écrit « le bloc bascule sur cette autre carte »,
   * sans condition. Poser la question là aussi aurait transformé un geste de navigation en interrogatoire —
   * et la saisie en cours, elle, n'est pas perdue par mégarde : on la voit partir, elle est remplacée par un
   * formulaire visiblement différent, portant le nom d'une autre carte.
   */
  const crayonDeLaCarte = useCallback((e: EtapeAAfficher): void => {
    const surCetteCarte = ajout && modifie !== null && modifie.id === e.id;
    if (!surCetteCarte) {
      setAbandon(false); setSaisieSale(false);
      setModifie(e); setTypePose(null); setAjout(true); setFixe(null);
      return;
    }
    if (saisieSale) { setAbandon(true); return; }
    fermerReservoir();
  }, [ajout, modifie, saisieSale, fermerReservoir]);

  /** Fixer (ou défixer) la bulle d'une carte. Elle ferme le réservoir, pour la même raison. */
  const setOuvert = useCallback((cle: string | null): void => {
    setReservoir(null); setAjout(false); setTypePose(null); setModifie(null);
    setFixe(cle);
  }, []);

  /**
   * ⚠️ UNE RÉFÉRENCE VERS `agir`, ET C'EST UNE NÉCESSITÉ D'ORDRE : le crochet du glisser se déclare AVANT
   * `agir` (il a besoin de `defilement.ref`), et `deposer` doit pourtant l'appeler. Une référence évite de
   * remonter `agir` au-dessus — ce qui aurait obligé à déplacer `occupe`, `charger` et `onGeste` avec lui.
   */
  const agirRef = useRef<((u: string, m: 'PATCH' | 'DELETE', c?: unknown) => Promise<void>) | null>(null);

  /* 🔴 LOT FRISE-CORRECTION-MANUELLE — `signaler` : la frise se relit par `signalFrise` (elle-même ET toute autre frise du même
     événement affichée ailleurs), au lieu de se relire seule. `POST` pour délier / relier une intervention Monga. */
  const agir = async (url: string, methode: 'PATCH' | 'DELETE' | 'POST', corps?: unknown, signaler = false): Promise<void> => {
    if (occupe) return;
    setOccupe(true);
    try {
      const res = await fetch(url, {
        method: methode,
        ...(corps === undefined ? {} : {
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps),
        }),
      });
      const d = (await res.json().catch(() => ({}))) as {
        etat?: string; message?: string; erreur?: string;
        /* 🔴 LOT ETAT-PAR-LA-FRISE — retirer une carte de BORNE change l'état : la fiche doit le relire. */
        etatEvenement?: 'traite' | 'en_cours' | null;
      };
      onGeste?.(d.etat === 'ok' ? (d.message ?? 'Fait.') : (d.erreur ?? 'Geste impossible.'));
      if (d.etat === 'ok' && (d.etatEvenement === 'traite' || d.etatEvenement === 'en_cours')) {
        onEtatEvenement?.();
      }
      if (d.etat === 'ok') {
        if (signaler) signalerFrise(evenementId); else await charger();
      }
    } catch {
      onGeste?.('Geste impossible : le serveur n’a pas répondu.');
    } finally {
      setOccupe(false);
    }
  };

  /**
   * ══ 🔴🔴 Arno (23/10/2026) — TOUT PASSAGE À LA CLÔTURE DEMANDE LA MÊME MODALE ═══════════════════════════════════════════
   *
   * « Passer un événement à l'étape “Clôture”, PAR QUELQUE CHEMIN QUE CE SOIT […], déclenche la MÊME clôture : d'abord la
   * modale de confirmation […] Annuler : rien ne change. » Deux chemins de la frise n'y passaient pas : CONFIRMER (✓) une
   * Clôture venue de Monga, et RETIRER une Réouverture (ou l'Ouverture) dont le retrait remet l'événement à « Clôture ». Ils
   * attendent ici la réponse ; seul « Clôturer » envoie le geste.
   */
  const [clotureEnAttente, setClotureEnAttente] = useState<{
    /* 🔴 LOT FRISE-CORRECTION-MANUELLE — retirer par le panneau, ou remettre une Clôture : même modale (règle du 23/10). */
    sorte: 'confirmer' | 'retirer' | 'retirer-correction' | 'remettre'; id: number;
  } | null>(null);
  const lues = vue.v === 'ok' ? vue.d : null;
  const bornesAffichees = (lues?.etapes ?? []).map((x) => ({ id: x.id, type: x.type, certitude: x.certitude, survenuLe: x.survenuLe }));
  const retirerCarte = (id: number): void => {
    if (retraitCloturerait(bornesAffichees, lues?.ouvertLe ?? null, id)) { setClotureEnAttente({ sorte: 'retirer', id }); return; }
    void agir(`/api/admin/gestion/etapes/${id}`, 'DELETE');
  };
  /**
   * ══ 🔴🔴 LOT GESTION-VALIDATION-MONGA (Arno, 10/11/2026) — ✗ DEMANDE D'ABORD, ET ✓ / ✗ PRÉVIENNENT TOUT L'ÉCRAN ══════
   *
   * « ✗ Refuser : d'abord une fenêtre de confirmation […] avec “Annuler” et “Effacer l'étape”. » Annuler : rien ne part.
   * Et le geste passe par `signalFrise` (`signaler = true`) : cette frise se relit, toute autre frise du même événement aussi,
   * et la liste des événements (GestionVue) relit ses vignettes — l'encadré rouge s'éteint sans recharger la page.
   */
  const [refusEnAttente, setRefusEnAttente] = useState<number | null>(null);
  const trancherCarte = (id: number, g: 'confirmer' | 'ecarter'): void => {
    const carte = (lues?.etapes ?? []).find((x) => x.id === id);
    if (g === 'confirmer' && carte?.type === 'cloture') { setClotureEnAttente({ sorte: 'confirmer', id }); return; }
    if (g === 'ecarter') { setRefusEnAttente(id); return; }
    void agir(`/api/admin/gestion/etapes/${id}`, 'PATCH', { geste: g }, true);
  };
  const refuserEnAttente = (): void => {
    const id = refusEnAttente;
    setRefusEnAttente(null);
    if (id !== null) void agir(`/api/admin/gestion/etapes/${id}`, 'PATCH', { geste: 'ecarter' }, true);
  };
  const cloturerEnAttente = (): void => {
    const c = clotureEnAttente;
    setClotureEnAttente(null);
    if (c === null) return;
    if (c.sorte === 'retirer') void agir(`/api/admin/gestion/etapes/${c.id}`, 'DELETE');
    else if (c.sorte === 'retirer-correction') void agir(urlCorrection(c.id), 'PATCH', { geste: 'retirer' }, true);
    else if (c.sorte === 'remettre') void agir(urlCorrection(c.id), 'PATCH', { geste: 'remettre' }, true);
    else void agir(`/api/admin/gestion/etapes/${c.id}`, 'PATCH', { geste: 'confirmer' }, true);
  };
  /**
   * ══ 🔴🔴 LOT FRISE-CORRECTION-MANUELLE — LES GESTES DU PANNEAU, DE LA LISTE DES RETIRÉS ET DES INTERVENTIONS ══════════
   * Tous passent par `agir(…, true)` : la frise se relit par `signalFrise`. Un retrait qui CLÔTURERAIT (retirer une
   * Réouverture), ou remettre une Clôture, passe d'abord par la même modale que tout passage à la clôture (Arno, 23/10/2026).
   */
  const urlCorrection = (id: number): string => `/api/admin/gestion/etapes/${id}/correction`;
  const corrigerCarte = (e: EtapeAAfficher, g: GesteCorrection): void => {
    if (g.geste === 'retirer' && retraitCloturerait(bornesAffichees, lues?.ouvertLe ?? null, e.id)) {
      setClotureEnAttente({ sorte: 'retirer-correction', id: e.id }); return;
    }
    void agir(urlCorrection(e.id), 'PATCH', g, true);
  };
  const remettreCarte = (e: EtapeAAfficher): void => {
    if (e.type === 'cloture') { setClotureEnAttente({ sorte: 'remettre', id: e.id }); return; }
    void agir(urlCorrection(e.id), 'PATCH', { geste: 'remettre' }, true);
  };
  const delierIntervention = (reference: string): void => {
    void agir('/api/admin/gestion/monga', 'POST', { reference, delier: true, depuis: 'frise' }, true);
  };
  const relierIntervention = (reference: string): void => {
    void agir('/api/admin/gestion/monga', 'POST', { reference, evenementId, depuis: 'frise' }, true);
  };
  /**
   * 🔴 LOT FRISE-ORDRE, B2 — « “Clôture” déclenche le même parcours de clôture que depuis le “+” » (Arno). Choisir Clôture (ou
   * Réouverture, sur un événement clos) dans la grille d'une transformation ouvre EXACTEMENT ce que le « + » ouvre : le formulaire de
   * la carte de borne, puis sa modale. Le point reste sur la frise.
   */
  const parcoursDeBorneDuPlus = (t: 'cloture' | 'reouverture'): void => {
    ouvrirReservoir(aujourdhuiLocal());
    setTypePose(t);
    setAjout(true);
  };
  const questionCloture = confirmationCarte('cloture');

  agirRef.current = agir;

  if (vue.v === 'charge') return <p className="gst-info" role="status">Lecture de la frise…</p>;
  if (vue.v === 'erreur') {
    return (
      <div className="fav">
        <style>{CSS_FRISE_AVANCEMENT}</style>
        <p className="gst-tronc" role="alert">{vue.m}</p>
      </div>
    );
  }

  const etapes = vue.d.etapes ?? [];
  const aujourdhui = aujourdhuiLocal();
  /**
   * 🔴 LA DATE D'OUVERTURE DE L'ÉVÉNEMENT PORTE LA PREMIÈRE CARTE (Arno, point 1). Quand une étape d'ouverture
   * existe déjà — accusé de réception Monga, repli posé par MONGA-2, ouverture manuelle — c'est ELLE qui compte,
   * et `construireFrise` n'en ajoute aucune : rien n'est doublé, rien n'est remplacé.
   */
  const { majeures, reperes } = construireFrise(etapes, vue.d.ouvertLe ?? null);
  /* 🔴 LOT GESTION-TACHES-EVENEMENTS — les tâches se GLISSENT dans la suite déjà rangée ; rien n'y est déplacé. */
  const ligne = insererTachesDansLaLigne(rangerEnLigne(majeures, reperes, aujourdhui), vue.d.taches ?? []);
  /**
   * 🔴 LOT FRISE-ORDRE, A2-A3 (Arno, 27/10/2026) — UNE CARTE POSÉE AU BOUT (gros « + » rouge, ou petit « + » qui suit le dernier
   * élément) ne se date pas avant le dernier élément de la frise : le formulaire le refuse avec la phrase d'Arno, et une date laissée
   * vide se range au jour de repli (aujourd'hui, ou ce dernier jour s'il est plus tardif). La route tient la même règle.
   */
  const plancherAuBout = dernierJourDeLaFrise(etapes, vue.d.ouvertLe ?? null);
  const ajoutAuBout = modifie === null && poseAuBout(reservoir?.apresId, dernierIdDeLaFrise(etapes));
  const plusieursRefs = referencesDeLaFrise(etapes).length > 1;
  const cleOuverture = cleDOuverture(majeures);
  /**
   * ══ 🔴🔴 LES CARTES QUI NE SONT PLUS À LEUR PLACE CHRONOLOGIQUE, calculées UNE fois pour la rangée ════════
   *
   * La règle — la plus longue suite déjà en ordre de création — vit dans le module pur
   * `cartesHorsChronologie`. La RÉFÉRENCE est l'horodatage de création À LA SECONDE (lot
   * FRISE-HORODATAGE-SECONDE-ET-PICTOS), c'est-à-dire exactement ce que la ligne sous la carte affiche.
   *
   * 🔴🔴 CARRÉS **ET** POINTS, MÊLÉS (Arno, point 2) — ET C'EST UNE CORRECTION, PAS UN AJOUT. Le commentaire
   * qui tenait cette place DISAIT DÉJÀ « elle porte sur toute la rangée, carrés ET points confondus », et
   * expliquait même pourquoi — mais le code juste en dessous ne mappait que `majeures`, c'est-à-dire les
   * carrés. Un carré glissé par-dessus un point paraissait donc resté à sa place. Les points n'affichent pas
   * la mention, mais ils OCCUPENT UN RANG, et les ignorer faisait mentir le calcul de leurs voisins.
   *
   * ⚠️ MESURÉ AVANT D'ÉCRIRE, sur les deux événements de la base (08/10/2026) : l'ancienne règle et la nouvelle
   * donnent EXACTEMENT les mêmes cartes orange — aucune, et `e438` sur l'événement 2. Rien ne change donc à
   * l'écran aujourd'hui (point 6 d'Arno : « rien ne doit bouger ») ; c'est la règle qui cesse de pouvoir
   * mentir demain, dès qu'un carré sera glissé par-dessus un point.
   *
   * ⚠️ LA SUITE EST CELLE DE LA FRISE, dans l'ordre de POSE (`parOrdreDePose`) : c'est la « place réelle »
   * qu'Arno demande de comparer à la référence.
   */
  const deplacees = cartesHorsChronologie(
    /* 🔴 LOT FRISE-ORDRE — l'ordre AFFICHÉ (`ordreDeLaFrise`), le même que la frise : étapes de la relève à leur date, Ouverture en tête. */
    ordreDeLaFrise(etapes)
      /* 🔴 LOT FRISE-PLUS-INTERCALAIRE — `poseChoisie` voyage jusqu'ici : une carte posée à un endroit CHOISI
         sort du calcul, ni marquée ni repère (voir `cartesHorsChronologie`). */
      .map((x) => ({ cle: `e${x.id}`, creeLe: x.creeLe, poseChoisie: x.poseChoisie })));
  /**
   * 🔴 CE QUE L'ON MONTRE, ET OÙ. Une seule bulle à la fois — deux ouvertes feraient lire la mauvaise.
   *
   * 🔴🔴 LOT FRISE-COMPACTE : la FIXÉE (un clic) déploie l'espace sous la frise ; la SURVOLÉE flotte par-dessus
   * et ne pousse rien. `fixe` l'emporte quand les deux désignent quelque chose : on vient de cliquer, la souris
   * n'a pas encore quitté la carte, et c'est la bulle déployée qui doit rester.
   */
  const etapeDe = (cle: string | null): EtapeAAfficher | null => (cle === null ? null
    : etapes.find((x) => `p${x.id}` === cle || `c${x.id}` === cle) ?? null);
  const detailFixe = etapeDe(fixe);
  /**
   * 🔴🔴 (Arno, 10/12/2026) ÉPINGLER UN POINT N'EMPÊCHE PLUS DE BALAYER LES AUTRES. Avant ce jour, une bulle fixée faisait
   * taire TOUT survol (`detailFixe !== null ? null : …`) : tant qu'un point restait épinglé, passer sur ses voisins ne
   * montrait plus rien. Arno demande « que l'on puisse avec le curseur balayer tous les points d'informations les uns
   * après les autres » : seul le survol du point ÉPINGLÉ LUI-MÊME est tu — son contenu est déjà à l'écran, déployé sous la
   * frise, et l'afficher deux fois serait le doublon. La priorité d'avant tient donc toujours, là où elle avait un sens :
   * quand on vient de cliquer, la souris n'a pas quitté le point, et c'est la fenêtre épinglée qui reste.
   */
  const detailApercu = apercu !== null && apercu !== fixe ? etapeDe(apercu) : null;
  /* Le mot d'un élément (« Note », « Devis 2 », un titre corrigé) — pour la fenêtre épinglée ET pour celle du survol, qui
     peuvent désormais montrer deux éléments différents en même temps. */
  const motDe = (d: EtapeAAfficher): string => (majeures.find((c) => c.etape?.id === d.id)?.mot
    /* 🔴 LOT FRISE-CORRECTION-MANUELLE — un point au titre corrigé se nomme par ce titre. */
    ?? ((d.titre ?? '').trim() !== '' ? (d.titre as string).trim() : motEtape(d.type)));

  return (
    <FriseLectureSeule.Provider value={lectureSeule}>
    <ContexteNouveautes.Provider value={actionDe}>
    <ContexteVu.Provider value={vuDe}>
    <section ref={moi} className={`fav${compact ? ' fav--compact' : ''}${lectureSeule ? ' fav--lecture' : ''}`}
      aria-label={lectureSeule ? 'Avancement de l’événement (lecture seule)' : 'Avancement de l’événement'}
      data-lecture-seule={lectureSeule ? 'oui' : undefined}>
      <style>{CSS_FRISE_AVANCEMENT}</style>
      {(vue.d.taches ?? []).length > 0 && <style>{CSS_POINT_TACHE_FRISE}</style>}
      {clotureEnAttente !== null && questionCloture !== null && (
        <ModaleIssue sorte="attention" titre={questionCloture.titre} onFermer={() => setClotureEnAttente(null)} notes={[questionCloture.question]}
          actions={[
            { libelle: 'Annuler', onClick: () => setClotureEnAttente(null), repere: 'annuler-carte-borne' },
            { libelle: questionCloture.valider, onClick: cloturerEnAttente, principal: true, repere: 'confirmer-carte-borne' },
          ]} />
      )}
      {refusEnAttente !== null && (
        <ModaleIssue sorte="attention" titre={TITRE_REFUS_ETAPE} onFermer={() => setRefusEnAttente(null)} notes={[QUESTION_REFUS_ETAPE]}
          actions={[
            { libelle: 'Annuler', onClick: () => setRefusEnAttente(null), repere: 'annuler-refus-etape' },
            { libelle: 'Effacer l’étape', onClick: refuserEnAttente, principal: true, repere: 'confirmer-refus-etape' },
          ]} />
      )}
      {tacheOuverte !== null && (
        <FenetreTache mode={{ sorte: 'detail', id: tacheOuverte }} onFermer={() => { setTacheOuverte(null); void charger(); }} />
      )}

      {/* ══ 🔴🔴 LOT CLOTURE-REOUVERTURE — LA PROPOSITION DE CLÔTURE A ÉTÉ RETIRÉE D'ICI ═══════════════════
          Elle disait « Une intervention est signalée réalisée. Clôturer cet événement ? » et fermait le dossier
          EN UN CLIC. Arno la retire : on ferme en POSANT une carte « Clôture », qui demande confirmation et
          reste sur la frise. `.fav-lien` sert encore ailleurs (le détail d'une carte) ; `.fav-proposition`, en
          revanche, n'avait que cet unique porteur et part avec lui — une règle orpheline finit toujours par
          être recâblée « parce qu'elle est encore là ». */}

      {/* ══ 🔴🔴 (Arno, 10/12/2026) EN TÊTE DE CHAQUE FRISE : « Créé par Prénom NOM le JJ/MM/AAAA à HHhMM » ══════════════
          « chaque événement est taggé avec le nom de son créateur et la date de création ». Le créateur est celui que
          le serveur a écrit à la création (la session) ; l'heure, celle de la ligne de création du journal. Un
          événement ancien sans auteur dit « créateur non enregistré » : rien n'est rempli après coup.

          🔴 UNE LIGNE DE PLUS, RIEN DE RETIRÉ : « créée le … » et « Ouvert par … le … » restent sous la carte
          Ouverture. Mais la frise s'ouvre calée sur sa DERNIÈRE étape, et sur un long dossier la carte Ouverture est
          hors de l'écran, à gauche : en tête, le créateur se lit sans défiler.

          ⚠️ `ouvreur` ABSENT (une réponse d'avant le 27/11/2026) ⇒ aucune ligne : la frise est celle d'avant. */}
      {/* 🔴🔴 (Arno, 13/12/2026) « Un petit bouton fin en haut à droite de la frise, qui ne prend pas de place en hauteur » : au bout de la ligne
          « Créé par … le … », la ligne de tête de la frise — elle a la place, sur ordinateur, des trois libellés entiers (sur la ligne URGENCE +
          actions, ils la faisaient passer à la ligne dès 1 280 px : une hauteur de plus). Au téléphone, il passe sous le texte, sans chevauchement.
          Sans bouton (pas le créateur, rien de tiers), la ligne est celle d'avant, au caractère près. */}
      {vue.d.ouvreur !== undefined && (selecteurNouveautes === null ? (
        <p className="fav-cree-par" data-cree-par={vue.d.ouvreur?.sorte ?? 'non_renseigne'}>
          {texteCreePar(vue.d.ouvreur, vue.d.ouvertureCreeeLe)}
        </p>
      ) : (
        <div className="fav-tete-frise" data-nouveautes-dans-la-frise="">
          <p className="fav-cree-par" data-cree-par={vue.d.ouvreur?.sorte ?? 'non_renseigne'}>
            {texteCreePar(vue.d.ouvreur, vue.d.ouvertureCreeeLe)}
          </p>
          {selecteurNouveautes}
        </div>
      ))}
      {vue.d.ouvreur === undefined && selecteurNouveautes !== null && (
        <div className="fav-tete-frise fav-tete-frise--seul" data-nouveautes-dans-la-frise="">{selecteurNouveautes}</div>
      )}

      <div className="fav-piste-cadre">
        {/* ⚠️ LES FLÈCHES N'APPARAISSENT QUE S'IL RESTE DU CONTENU CACHÉ (Arno). Une flèche qui ne mène nulle
            part apprend à ne plus regarder les flèches. */}
        {bords.gauche && (
          <button type="button" className="fav-fleche fav-fleche--g" aria-label="Voir les étapes précédentes"
            onClick={() => defilement.glisser(-1)}>‹</button>
        )}
        {bords.droite && (
          <button type="button" className="fav-fleche fav-fleche--d" aria-label="Voir les étapes suivantes"
            onClick={() => defilement.glisser(1)}>›</button>
        )}

        {/**
          * 🔴 UNE LISTE ORDONNÉE, et non une rangée de `div` : une frise EST une séquence, et c'est ce qu'un
          * lecteur d'écran doit entendre. Le trait qui relie les carrés est décoratif, posé en CSS.
          *
          * 🔴🔴 TOUS LES GESTES VIENNENT DE `attaches` — molette (en écouteur NON passif, le seul moyen de
          * détourner la molette), glisser, clavier ← →, et l'annulation du clic après un glisser. Il n'y a plus
          * un seul gestionnaire de défilement écrit ici : « même code, pas de second chemin » (Arno).
          */}
        <ol className="fav-piste" ref={defilement.ref} {...defilement.attaches}>
          {/**
            * 🔴🔴 LOT FRISE-POIGNEE-DE-SAISIE — LE REPÈRE DE DÉPÔT (Arno) : « un repère vertical montre où il va
            * tomber entre deux carrés ».
            *
            * 🔴 IL VIT DANS LA PISTE, ET NON DANS LE CADRE : ses coordonnées sont celles du CONTENU, pas de la
            * fenêtre. Posé dans le cadre, il se serait décalé de tout le défilement dès qu'on approche d'un bord
            * — c'est-à-dire exactement quand on en a besoin.
            *
            * ⚠️ `aria-hidden` ET MASQUÉ PAR DÉFAUT : c'est un trait, il ne dit rien qu'un lecteur d'écran doive
            * entendre, et la carte saisie porte déjà sa mention.
            */}
          <span className="fav-repere" ref={poserLeRepere} hidden aria-hidden="true" />
          {ligne.map((el) => (
            <ElementDeLaFrise
              key={el.cle} el={el} avecReference={plusieursRefs} occupe={occupe} onOuvrirTache={setTacheOuverte}
              ouvertureCreeeLe={vue.d.ouvertureCreeeLe ?? null} ouvreur={vue.d.ouvreur}
              cleOuverture={cleOuverture} calerSurUneFois={defilement.calerSurUneFois}
              ouvert={ouvert} epingle={fixe} onOuvrir={setOuvert}
              /* 🔴🔴 (Arno, 10/12/2026) le point dont la fenêtre de SURVOL est affichée : il la désigne (`aria-describedby`).
                 Ce n'est pas `ouvert`, qui vaut le point épinglé dès qu'il y en a un — on en survole alors un autre. */
              fenetreSurvolee={detailApercu !== null ? apercu : null}
              /* 🔴 POINT 2 — « Le ✎ de la carte en cours d'édition reste visiblement “enfoncé” (état actif)
                 tant que le bloc est ouvert. » L'écran dit QUELLE carte ; le carré en tire son état. */
              enEdition={ajout && modifie !== null && !lectureSeule ? modifie.id : null}
              /* 🔴 LOT FRISE-BULLE-ET-ENREGISTRER — `null` veut dire « la souris est sortie », et ce n'était
                 plus « ferme » : c'était « demande la fermeture », que 300 ms et une entrée pouvaient annuler.

                 🔴🔴 (Arno, 10/12/2026) C'EST DE NOUVEAU « FERME », ET TOUT DE SUITE. Les 300 ms laissaient le temps
                 d'ATTEINDRE la bulle pour y cliquer ; la fenêtre d'un point ne se clique plus (« elle ne capte pas le
                 curseur » : ses actions sont dans la fenêtre épinglée par un clic), il n'y a donc plus rien à atteindre.
                 Et la garder 300 ms l'aurait laissée traîner sous la souris pendant qu'on balaie les points.
                 À l'entrée, on lit où est le point : la fenêtre s'ouvre sous lui, et suit le suivant sans attendre. */
              onSurvol={(c, point) => {
                if (c === null) { bulle.fermer(); return; }
                setSousLePoint({ cle: c, ...mesurerSousLePoint(point ?? null, moi.current) });
                bulle.entrerCible(c);
              }}
              onOuvrirFil={onOuvrirFil}
              onConfirmer={trancherCarte}
              onMontant={(id, cents) => void agir(`/api/admin/gestion/etapes/${id}`, 'PATCH', { geste: 'montant', montantCents: cents })}
              onRetirer={retirerCarte}
              onAjouter={ouvrirReservoir} aujourdhui={aujourdhui}
              horsChronologie={el.case !== undefined && deplacees.has(el.case.cle)}
              onModifier={lectureSeule ? undefined : crayonDeLaCarte}
              onCommentaire={(x, ancre) => {
                /* 🔴 LOT FRISE-BULLE-ET-ENREGISTRER — SORTIR NE FERME PLUS, cela DEMANDE la fermeture : 300 ms
                   pour atteindre la bulle, annulés si on y entre. La charge utile (texte, abscisse) n'est pas
                   effacée : l'affichage est commandé par `bulleTexte.cible`, et une charge périmée derrière une
                   bulle fermée ne se voit pas — l'effacer ici viderait la bulle pendant le trajet. */
                if (x === null || ancre === null) { bulleTexte.quitterCible(); return; }
                /* ⚠️ L'ABSCISSE EST CELLE DU CADRE, pas de la page : la bulle y est rendue, et la piste défile
                   sous elle. La lire ici, au survol, évite d'avoir à la recalculer à chaque défilement. */
                const cadre = moi.current?.querySelector('.fav-piste-cadre');
                const r = ancre.getBoundingClientRect();
                const rc = cadre?.getBoundingClientRect();
                /* 🔴🔴 (Arno, 10/12/2026, le soir) L'ORDONNÉE : sous la RANGÉE des pictos — le plus bas d'entre eux, et pas
                   seulement celui qu'on survole. Les carrés ont d'ordinaire la même hauteur, et la bulle tombe alors juste
                   sous SON picto ; mais elle reçoit le curseur, et posée sous un carré plus court elle aurait recouvert les
                   pictos d'un voisin plus haut. */
                const basDesPictos = cadre === null || cadre === undefined || rc === undefined ? []
                  : [...cadre.querySelectorAll('.fav-pictos')].map((p) => p.getBoundingClientRect().bottom - rc.top);
                setCommentaire({
                  /* 🔴 LOT FRISE-EPURE-ET-BANDE-BIEN — l'origine de la carte, qu'un pictogramme disait au prix
                     d'une légende à connaître. Elle est calculée par le module pur, comme le reste. */
                  origine: motOrigineCarte(x),
                  /* « ajoutée le JJ/MM à HHhMM par … » : le texte de l'infobulle native de la carte, désormais en en-tête ici. */
                  pose: motAjout(x.creeLe, x.creeParLibelle),
                  id: x.id, texte: x.texte, traduction: x.traduction ?? null, x: Math.round(r.left + r.width / 2 - (rc?.left ?? 0)),
                  haut: hautDeLaFenetre(basDesPictos, ECART_SOUS_LE_PICTO_PX),
                });
                bulleTexte.entrerCible(`i${x.id}`);
              }}
              saisie={carteSaisie} onSaisir={lectureSeule ? undefined : saisirLaCarte} onPoignee={lectureSeule ? undefined : saisirParLaPoignee}
              /* 🔴 (décision d'Arno du 27/11/2026) le lien « Ajouter une carte RDV intervention » et sa phrase, sous la carte Ouverture, sont RETIRÉS
                 (raccourci en double du « + », jamais utilisé à la main) : la carte RDV intervention se pose par le « + » de la frise, inchangé. */
            />
          ))}
        </ol>

        {/**
          * 🔴🔴 LA BULLE DU « i » — rendue DANS LE CADRE, jamais dans la piste : `overflow-x:auto` force
          * l'autre axe à `auto`, et tout ce qui dépasse y est COUPÉ (défaut mesuré au lot FRISE-HORIZONTALE).
          *
          * ══ 🔴🔴 LOT FRISE-BULLE-ET-ENREGISTRER — ELLE SE SURVOLE, DÉSORMAIS ═══════════════════════════════
          *
          * ARNO : « Même comportement pour la bulle du “i” des carrés. »
          *
          * 🔴 CE QUE DISAIT CE COMMENTAIRE, ET POURQUOI LE VERDICT A CHANGÉ : « `pointer-events:none` EN
          * FEUILLE : une bulle sous la souris masquerait le picto suivant. » La crainte était raisonnable mais
          * fausse en fait, et mesurée depuis : cette bulle est posée à `top:100%` du CADRE, c'est-à-dire SOUS
          * la frise entière — elle ne recouvre aucun picto. En revanche, `pointer-events:none` empêchait de
          * l'atteindre, donc de lire un long commentaire qu'on voudrait suivre à la souris.
          */}
        {/**
          * ══ 🔴🔴 (Arno, 10/12/2026, le soir) ELLE S'OUVRE JUSTE SOUS LE PICTO ════════════════════════════════════
          *
          * « Remonter la bulle d'information qui s'ouvre juste en dessous du picto (actuellement elle est trop basse,
          * elle doit s'afficher juste en dessous du picto). »
          *
          * 🔴 CE QU'ELLE VALAIT : `top:100%` du cadre et `transform:translateX(-50%)` — centrée sur le picto, mais sous
          * toute la frise : 90 px sous lui (mesuré en recette le 10/12). Elle est désormais posée 6 px sous la rangée
          * des pictos, centrée sur le « i », et RAMENÉE DANS LES BORDS du bloc quand le picto en est près (elle pouvait
          * en dépasser). L'arithmétique est celle de la fenêtre des points (`fenetreSousLePoint`, module pur).
          *
          * 🔴 SON COMPORTEMENT N'A PAS CHANGÉ : elle paraît sans délai au survol et au focus, elle reçoit le curseur,
          * la survoler annule sa fermeture (300 ms pour l'atteindre — 6 px à franchir au lieu de 90).
          *
          * 🔴 ELLE NE RECOUVRE AUCUN PICTO : son haut est sous la rangée entière. Ce qu'elle recouvre, tant qu'elle est
          * ouverte, c'est la ligne « créée le … » sous les carrés — qui ne se clique pas.
          */}
        {commentaire !== null && bulleTexte.cible !== null && (
          <BulleDuPicto x={commentaire.x} haut={commentaire.haut}
            onMouseEnter={bulleTexte.entrerBulle} onMouseLeave={bulleTexte.quitterBulle}>
            {/**
              * 🔴 L'ORIGINE EN TÊTE, AVANT LE TEXTE (Arno, point 2). Elle remplace le pictogramme retiré du
              * titre, et elle en dit plus : « Ajoutée à la main par Arnaud » nomme la personne, ce qu'un ✎ ne
              * pouvait pas faire. Elle s'affiche TOUJOURS — y compris quand la carte n'a pas de commentaire,
              * où elle est alors la seule chose que la bulle ait à dire, et c'en est une.
              */}
            <span className="fav-commentaire-origine">{commentaire.origine}</span>
            {/**
              * 🔴🔴 (Arno, 10/12/2026, le soir) « AJOUTÉE LE JJ/MM À HHhMM PAR … », EN EN-TÊTE AUSSI. C'était le texte
              * de la petite bulle sombre du navigateur (l'attribut `title` de la carte), qui paraissait une seconde
              * après le survol, PAR-DESSUS cette bulle. Le « i » ne la déclenche plus (voir son `title` vide) : son
              * texte est écrit ici, et aucune information n'est perdue. `null` (date de pose inconnue) : rien.
              */}
            {commentaire.pose !== null && <span className="fav-commentaire-pose" data-pose="">{commentaire.pose}</span>}
            {(commentaire.texte ?? '').trim() === ''
              ? <span className="fav-commentaire-vide">Aucun commentaire</span>
              : <TexteTraduit key={commentaire.id} texte={commentaire.texte as string} traduction={commentaire.traduction}
                  classe="fav-commentaire-texte" balise="span" />}
          </BulleDuPicto>
        )}
        {/**
          * ══ 🔴🔴 LA BULLE DE SURVOL, FLOTTANTE ═════════════════════════════════════════════════════════════
          *
          * Elle se pose PAR-DESSUS ce qui suit, et ne prend aucune place (lot FRISE-COMPACTE) : c'est ce qui
          * permet de supprimer les 92 px de vide qu'`.fav-zone` réservait en permanence sans faire sauter la
          * page à chaque survol. Elle est rendue dans `.fav-piste-cadre` (positionné) et non dans `.fav-piste`,
          * qui coupe ce qui dépasse — 132 px de texte tronqués, mesurés au lot FRISE-HORIZONTALE.
          *
          * ══ 🔴🔴 (Arno, 10/12/2026) ELLE S'OUVRE SOUS LE POINT, ET ELLE NE CAPTE PLUS LE CURSEUR ═══════════════
          *
          * « lorsque l'on survole un point d'information, que la fenêtre s'ouvre centrée depuis la position du point
          * d'origine, mais juste en dessous, que l'on puisse avec le curseur balayer tous les points d'informations
          * les uns après les autres sans que l'ouverture d'une fenêtre empêche de passer au point suivant ».
          *
          * 🔴 CE QU'ELLE ÉTAIT, ET CE QUI CHANGE. Depuis le lot FRISE-BULLE-ET-ENREGISTRER (08/10/2026) elle se posait
          * au bord gauche, sous toute la frise, portait les gestes de la bulle épinglée (« Modifier », « Retirer »,
          * le mail d'origine) et restait 300 ms après la sortie pour qu'on puisse l'atteindre. Arno la veut SOUS le
          * point et inerte à la souris : elle se LIT. Ses gestes n'ont pas disparu — ils sont, inchangés, dans la
          * fenêtre épinglée par un CLIC sur le point (« Modifier / Retirer / Fermer »), et la fenêtre de survol le
          * dit en toutes lettres, pour qu'on n'ait pas à le deviner.
          *
          * 🔴 ELLE NE RECOUVRE AUCUN POINT : son haut est sous la LIGNE des points (le plus bas d'entre eux), et
          * `pointer-events:none` (en feuille) laisse passer le curseur vers le point suivant même quand elle est
          * sous la souris. Sa place vient du module pur `fenetreSousLePoint` : centrée, ramenée dans les bords.
          *
          * ⚠️ UNE BULLE QUI SE LIT A UN RÔLE : `role="tooltip"`, et le point la nomme par `aria-describedby`.
          */}
        {detailApercu !== null && sousLePoint !== null && sousLePoint.cle === apercu && (
          <FenetreDuPoint e={detailApercu} mot={motDe(detailApercu)} x={sousLePoint.x} haut={sousLePoint.haut} />
        )}
      </div>

      {/**
        * ══ 🔴🔴 LE RÉSERVOIR, JUSTE SOUS LA FRISE (Arno, point 2) ═════════════════════════════════════════════
        *
        * 🔴 SOUS LA FRISE, ET NON DEDANS. La piste est un conteneur de défilement : en CSS, `overflow-x:auto`
        * force l'autre axe à `auto`, et tout ce qui dépasse est COUPÉ — mesuré à 132 px de texte tronqué pour la
        * bulle, au lot FRISE-HORIZONTALE. Un réservoir de quatorze cartes y serait illisible, et il défilerait
        * horizontalement avec la frise au lieu de rester sous les yeux.
        */}
      {!lectureSeule && (reservoir !== null || ajout) && (
        <div className="fav-reservoir" role="group" aria-label="Ajouter une carte à la frise">
          {/**
            * ══ 🔴🔴 POINT 2 — « JAMAIS DE PERTE SILENCIEUSE » ════════════════════════════════════════════
            *
            * ARNO : « Si des modifications non enregistrées sont en cours au moment de refermer : petite
            * confirmation “Abandonner les modifications ?” (Oui / Non). »
            *
            * 🔴 EN TÊTE DU BLOC, ET NON DANS UNE BOÎTE DU NAVIGATEUR : règle du module (« aucune boîte modale
            * du navigateur »), et surtout la question se pose LÀ OÙ EST LA SAISIE qu'elle menace — on voit en
            * même temps ce qu'on s'apprête à perdre.
            *
            * ⚠️ « NON » NE FERME RIEN ET NE PERD RIEN : il retire la question, le formulaire est intact. C'est
            * le défaut par sécurité — un clic à côté laisse donc la saisie en place.
            */}
          {abandon && (
            <p className="fav-confirme" role="alert">
              Abandonner les modifications ?{' '}
              <button type="button" className="fav-lien" onClick={fermerReservoir}>Oui</button>
              {' · '}
              <button type="button" className="fav-lien" onClick={() => setAbandon(false)}>Non</button>
            </p>
          )}
          {ajout ? (
            <AjouterEtape
              /**
               * 🔴🔴 LOT FRISE-BULLE-ET-ENREGISTRER — UNE CLÉ PAR CARTE, ET C'EST LA MOITIÉ DU CORRECTIF.
               *
               * Changer de carte change l'IDENTITÉ du formulaire : React le démonte et en monte un neuf, dont
               * les valeurs de départ sont celles de la carte (`valeursDeLaCarte`). Le préremplissage cesse
               * d'être un effet qui doit se déclencher — il devient ce que le formulaire EST à la naissance.
               *
               * ⚠️ `'ajout'` POUR UNE CARTE NEUVE : passer d'une modification à un ajout doit aussi repartir
               * d'un formulaire vierge, sans traîner le texte de la carte précédente.
               */
              key={modifie === null ? 'ajout' : `modif-${modifie.id}`}
              evenementId={evenementId} typeImpose={typePose} modifie={modifie}
              jourDefaut={ajoutAuBout ? jourDeRepliAuBout(reservoir?.jour ?? aujourdhui, plancherAuBout) : (reservoir?.jour ?? aujourdhui)}
              plancher={ajoutAuBout ? plancherAuBout : null}
              /* 🔴 LOT FRISE-PLUS-INTERCALAIRE — la place demandée (points 1-2) et la forme présélectionnée
                 (point 3). Absentes pour le gros « + » rouge : au bout, en carré, comme avant. */
              insererApres={reservoir?.apresId}
              formeDefaut={reservoir?.forme ?? 'etape'}
              /* 🔴 POINT 2 — le formulaire dit s'il porte une saisie non enregistrée ; le crayon s'en sert
                 pour demander avant de refermer. Lui seul connaît ses huit champs. */
              onSaisieSale={setSaisieSale}
              onFermer={fermerReservoir}
              onRetour={modifie === null ? () => { setAjout(false); setTypePose(null); } : undefined}
              /* 🔴 LOT MARQUES-EVENEMENT-EN-COURS — quand l'état a changé, on prévient la fiche AVANT de relire
                 la frise : la bande orange, le bloc « Événements » et les lignes de mail se mettent à jour du
                 même geste, sans rechargement à la main (Arno). */
              onFait={(m, etatChange) => {
                onGeste?.(m);
                if (etatChange === true) onEtatEvenement?.();
                fermerReservoir();
                void charger();
              }}
            />
          ) : (
            <Reservoir
              /* 🔴 POINT 3 — la forme que le « + » cliqué présélectionne : « Simple information » depuis un
                 intercalaire, « Étape (carré) » depuis le gros « + » rouge. */
              formeDefaut={reservoir?.forme ?? 'etape'}
              /* 🔴 LOT CLOTURE-REOUVERTURE — « Clôture » si le dossier est ouvert, « Réouverture » s'il est
                 clos, jamais les deux (Arno). `undefined` = une route d'avant ce lot : on retombe sur
                 « ouvert », c'est-à-dire la grille d'avant. */
              evenementOuvert={vue.d.ouvert !== false}
              onChoisir={(t) => { setTypePose(t); setAjout(true); }}
              onFermer={fermerReservoir}
            />
          )}
        </div>
      )}

      {/**
        * ══ 🔴🔴 LA BULLE, SOUS LA FRISE ET HORS DU CONTENEUR QUI DÉFILE ═══════════════════════════════════════
        *
        * Arno : « Au survol (et au clic au clavier), une bulle affiche la date, l'auteur et le texte. »
        *
        * 🔴 ELLE EST ICI, ET NON COLLÉE AU POINT, parce qu'une bulle rendue DANS la piste est coupée : en CSS,
        * `overflow-x:auto` force l'autre axe à `auto`, et la hauteur visible de la piste ne suit pas celle de
        * son contenu. Mesuré à l'écran : 132 px de texte coupés, puis encore 34 px après avoir réservé de la
        * place. Sous la frise, elle n'est jamais tronquée, et elle tient sur un écran étroit.
        *
        * ══ 🔴🔴 LOT FRISE-COMPACTE — CE QUI A ÉTÉ RETIRÉ ICI, ET POURQUOI ═════════════════════════════════════
        *
        * `.fav-zone` réservait **92 px de vide en permanence** (mesuré ce 06/10 sur lot-237 : conteneur 234 px =
        * 132 de piste + 10 de marge + 92 de vide). C'est la « deuxième ligne » qu'Arno voit à l'ouverture, et
        * elle était là même sans aucune bulle.
        *
        * Elle avait sa raison : sans elle, la page sautait d'une centaine de pixels à chaque SURVOL d'un point.
        * 🔴 LA VRAIE RÉPONSE N'ÉTAIT PAS DE RÉSERVER LE VIDE, C'ÉTAIT DE SORTIR LE SURVOL DU FLUX. La bulle de
        * survol est maintenant FLOTTANTE (elle se pose par-dessus et ne pousse rien), et seule la bulle FIXÉE
        * par un clic déploie l'espace — qui n'existe alors que tant qu'elle est là.
        */}
      {detailFixe !== null && (
        <div className="fav-zone" aria-live="polite">
          <BulleDetail
            e={detailFixe} occupe={occupe} onOuvrirFil={onOuvrirFil}
            question={questionAvantRetrait(detailFixe.type, vue.d.ouvert !== false)}
            onModifier={crayonDeLaCarte}
            onMontant={(id, cents) => void agir(`/api/admin/gestion/etapes/${id}`, 'PATCH', { geste: 'montant', montantCents: cents })}
            onRetirer={retirerCarte}
            onFermer={() => setFixe(null)}
            /* 🔴 Arno (26/10/2026, R3) — « Transformer en étape » : la liste du « + », le geste de correction de la 429. */
            transformation={lectureSeule ? null : {
              evenementOuvert: vue.d.ouvert !== false, disponible: vue.d.correction === true,
              onCorriger: (g) => corrigerCarte(detailFixe, g), onParcoursBorne: parcoursDeBorneDuPlus }}
            mot={motDe(detailFixe)} />
          {/* 🔴 LOT FRISE-CORRECTION-MANUELLE — au toucher d'un point, ou par ✎ / « … » d'une carte, le panneau de correction
              s'ouvre SOUS le détail, qui reste entier (aucun geste existant n'est retiré). Une clé par élément : passer
              d'un élément à l'autre repart de ses valeurs. */}
          {!lectureSeule && (
            <>
              <style>{CSS_PANNEAU_CORRECTION}</style>
              <PanneauCorrection key={`corr-${detailFixe.id}`} e={detailFixe} disponible={vue.d.correction === true}
                occupe={occupe} question={questionAvantRetrait(detailFixe.type, vue.d.ouvert !== false)}
                evenementOuvert={vue.d.ouvert !== false} onParcoursBorne={parcoursDeBorneDuPlus}
                onGeste={(g) => corrigerCarte(detailFixe, g)} onOuvrirFil={onOuvrirFil} />
            </>
          )}
        </div>
      )}

      {/* ══ LA PROPOSITION D'ARNO : passer un motif en automatique fiable ═══════════════════════════════════
          🔴 PROPOSÉE, JAMAIS APPLIQUÉE (« propose-moi (sans l'appliquer) »). Un seul écart suffit à la retirer,
             même à cinquante confirmations — voir `proposerPassageEnFiable`. */}
      {(vue.d.passagesEnFiableProposes ?? []).length > 0 && (
        <p className="fav-fiable" role="status">
          {(vue.d.passagesEnFiableProposes ?? []).map((p) => (
            <span key={p.type}>
              « {motEtape(p.type)} » a été confirmée {p.confirmees} fois sans être écartée —
              à passer en automatique fiable ? (décision d’Arno, rien n’est appliqué)
            </span>
          ))}
        </p>
      )}

      {/* 🔴 LOT MONGA-LIEN-PAR-LE-GESTE — une intervention de cet événement est suivie dans un autre : le lien n'a pas
          été déplacé (règle d'Arno), la frise le dit plutôt que de taire ses étapes. */}
      {(vue.d.suiviesAilleurs ?? []).length > 0 && (
        <p className="fav-ailleurs" role="note">
          {(vue.d.suiviesAilleurs ?? []).map((s) => (
            <span key={s.reference}>{motSuivieAilleurs(s.reference, s.evenementReference)}</span>
          ))}
        </p>
      )}

      {/* 🔴 LOT FRISE-CORRECTION-MANUELLE — les éléments retirés (repliés, réversibles) et les interventions Monga (délier /
          relier à nouveau). Absents en lecture seule.

          ══ 🔴🔴 (Arno, 10/12/2026) SUR LA FICHE DU BIEN, ILS QUITTENT LE DESSOUS DE LA FRISE POUR LA LIGNE « URGENCE » ══════
          « Il faut que les fonctions du bloc 2 […] soient intégrées dans la ligne de la copie 3 [ligne URGENCE]. La fonction
          retirés de la frise ne doit être affichée que s'il y a eu des retraits, si aucun retrait ne pas afficher, pareil pour
          la fonction "interventions Monga…". » Quand la fiche a réservé ses deux emplacements (`outils`), la frise y pose
          ses boutons (sur la ligne) et ses panneaux (sous la ligne) : même contenu, mêmes gestes, mêmes fonctions — et plus
          rien sous elle.

          🔴 CE QUI DÉCIDE DE LEUR PRÉSENCE N'A PAS BOUGÉ : au moins un élément retiré ; au moins une intervention reliée OU
          déliée (la déliée compte : sans elle, « Relier à nouveau » deviendrait inatteignable). C'étaient déjà les conditions
          des deux replis.

          ⚠️ SANS EMPLACEMENTS : les deux replis d'avant, ici même. */}
      {!lectureSeule && outils === undefined && (
        <>
          {((vue.d.retirees ?? []).length > 0 || referencesDeLaFrise(etapes).length > 0 || (vue.d.deliees ?? []).length > 0) && (
            <style>{CSS_PANNEAU_CORRECTION}</style>
          )}
          <ListeRetires retires={vue.d.retirees ?? []} disponible={vue.d.correction === true} occupe={occupe} onRemettre={remettreCarte} />
          <OutilsInterventions references={referencesDeLaFrise(etapes)} deliees={vue.d.deliees ?? []}
            evenementReference={vue.d.evenementReference ?? null} occupe={occupe}
            onDelier={delierIntervention} onRelier={relierIntervention} />
        </>
      )}
      {!lectureSeule && outils !== undefined && hoteBoutons !== null && createPortal(
        <BoutonsOutilsFrise
          nbRetires={(vue.d.retirees ?? []).length}
          avecInterventions={referencesDeLaFrise(etapes).length > 0 || (vue.d.deliees ?? []).length > 0}
          ouverts={outilsOuverts} classe={outils.classeBouton} prefixeId={`outil-frise-${evenementId}`}
          onBasculer={(o) => setOutilsOuverts((x) => ({ ...x, [o]: !x[o] }))} />,
        hoteBoutons)}
      {!lectureSeule && outils !== undefined && hotePanneaux !== null && createPortal(
        <PanneauxOutilsFrise
          ouverts={outilsOuverts} prefixeId={`outil-frise-${evenementId}`}
          retires={{ retires: vue.d.retirees ?? [], disponible: vue.d.correction === true, occupe, onRemettre: remettreCarte }}
          interventions={{
            references: referencesDeLaFrise(etapes), deliees: vue.d.deliees ?? [],
            evenementReference: vue.d.evenementReference ?? null, occupe,
            onDelier: delierIntervention, onRelier: relierIntervention,
          }} />,
        hotePanneaux)}
    </section>
    </ContexteVu.Provider>
    </ContexteNouveautes.Provider>
    </FriseLectureSeule.Provider>
  );
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   ══ 🔴🔴 LOT FRISE-COULEURS-DATES — DE LA RÈGLE PURE À LA CLASSE DE FEUILLE ═════════════════════════════════════

   Une seule table, lue par les DEUX cartes de la frise (la réelle et l'ouverture dérivée). La règle elle-même
   (quel type est de quelle couleur) vit dans `couleurDeLaCarte`, module pur : ici il n'y a que le nom de la
   classe, c'est-à-dire la seule chose qui relève de la feuille.

   🔴 `ordinaire` REND LA CHAÎNE VIDE, ET C'EST VOULU : le vert est déjà celui de `.fav-carre--dans`, posé sans
   condition de type sur toute carte de la frise depuis le lot FRISE-CONSTRUCTIBLE. Une classe « --ordinaire »
   qui redirait le même vert aurait fait deux endroits où le changer.
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
const CLASSE_COULEUR: Record<ReturnType<typeof couleurDeLaCarte>, string> = {
  debut: ' fav-carre--debut',
  cloture: ' fav-carre--close',
  ordinaire: '',
};

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   UN ÉLÉMENT DE LA LIGNE : un carré, un groupe de points, ou le « + »
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

function ElementDeLaFrise(p: {
  el: ElementFrise; avecReference: boolean; occupe: boolean; cleOuverture: string | null;
  calerSurUneFois: (cible: HTMLElement | null, horizontalSeul?: boolean) => void;
  ouvert: string | null; onOuvrir: (c: string | null) => void;
  /**
   * ══ 🔴🔴 LOT FRISE-BULLE-ET-ENREGISTRER — LA BULLE ÉPINGLÉE, ET ELLE SEULE ═══════════════════════════════
   *
   * ARNO : « Un CLIC sur le point épingle la bulle : elle reste ouverte jusqu'à un clic ailleurs ou Échap. »
   *
   * 🔴 LE CLIC NE POUVAIT PAS ÉPINGLER, ET C'EST MESURÉ À L'ÉCRAN (08/10/2026). Le point basculait sur
   * `ouvert`, qui vaut `fixe ?? apercu` : quand on CLIQUE un point, on le SURVOLE forcément, donc `ouvert`
   * valait déjà sa clé, donc la bascule lisait « déjà ouvert » et envoyait `null`. Le clic DÉFAISAIT une
   * épingle qui n'avait jamais été posée. Il fallait distinguer les deux états, et c'est ce que ceci fait :
   * `ouvert` dit ce qui est MONTRÉ (survol compris), `epingle` dit ce qui est RETENU par un clic.
   */
  epingle: string | null;
  /** 🔴🔴 (Arno, 10/12/2026) la clé du point dont la fenêtre de survol est affichée, ou `null`. Les carrés ne la lisent pas. */
  fenetreSurvolee?: string | null;
  /** 🔴 POINT 2 — l'identifiant de la carte dont le bloc « Modifier » est ouvert, ou `null`. */
  enEdition: number | null;
  /** 🔴🔴 (Arno, 10/12/2026) `point` : le point qu'on survole (ou qui reçoit le focus) — la fenêtre s'ouvre SOUS lui. */
  onSurvol: (cle: string | null, point?: HTMLElement) => void;
  onOuvrirFil?: (filId: number) => void;
  onConfirmer: (id: number, geste: 'confirmer' | 'ecarter') => void;
  onMontant: (id: number, cents: number | null) => void;
  onRetirer: (id: number) => void;
  /** Ouvrir le réservoir avec une date de départ — le gros « + » comme les intercalaires. */
  /**
   * 🔴 LOT FRISE-PLUS-INTERCALAIRE — le « + » dit SA PLACE et la FORME qu'il présélectionne. Le gros « + »
   * rouge n'envoie ni l'une ni l'autre : il pose au bout, sur « Étape (carré) », comme avant ce lot.
   */
  onAjouter: (jour: string, apresId?: number | 'debut', forme?: 'etape' | 'information') => void;
  aujourdhui: string;
  /** 🔴 LOT GES-16/21 — l'instant de création de l'événement (journal), pour la carte d'ouverture dérivée. */
  ouvertureCreeeLe?: string | null;
  /** 🔴🔴 (Arno, 27/11/2026, 09h48) qui a ouvert l'événement : « Ouvert par … le … » sous la carte Ouverture. */
  ouvreur?: OuvreurEvenement | null;
  /* 🔴 LOT FRISE-ORDRE-POSE-ET-GLISSER — ce qui ne concerne que les carrés traverse sans être lu ici. */
  horsChronologie?: boolean;
  saisie?: number | null;
  onSaisir?: (id: number, ev: ReactPointerEvent) => void;
  onPoignee?: (id: number, ev: ReactPointerEvent) => void;
  onModifier?: (e: EtapeAAfficher) => void;
  onCommentaire?: (e: EtapeAAfficher | null, ancre: HTMLElement | null) => void;
  /** 🔴 LOT GESTION-TACHES-EVENEMENTS — ouvrir la tâche d'un point. */
  onOuvrirTache?: (id: number) => void;
}) {
  if (p.el.sorte === 'taches') {
    return (
      <li className="fav-el fav-el--taches">
        <PointsTachesFrise taches={p.el.taches ?? []} onOuvrir={(id) => p.onOuvrirTache?.(id)} />
      </li>
    );
  }
  const lecture = useContext(FriseLectureSeule);
  if ((p.el.sorte === 'plus' || p.el.sorte === 'plus-entre') && lecture) return null;
  if (p.el.sorte === 'plus') {
    return (
      <li className="fav-el fav-el--plus">
        {/**
          * 🔴 LE GROS « + » ROUGE FERME LA MARCHE (Arno, point 1 : « suivi d'un carré “+” rouge »). Sur une frise
          * qui ne porte que son ouverture — le cas de départ — il est la seule autre chose à l'écran.
          *
          * ⚠️ IL PROPOSE AUJOURD'HUI : on ajoute d'ordinaire ce qui vient d'arriver. Un « + » intercalaire, lui,
          * propose une date entre ses deux voisines, parce qu'il sert à rattraper un oubli.
          */}
        <button type="button" className="fav-carre fav-carre--plus" onClick={() => p.onAjouter(p.aujourdhui)}
          aria-label="Ajouter une étape ou une information">
          <span className="fav-plus-rond" aria-hidden="true">+</span>
        </button>
      </li>
    );
  }

  /**
   * 🔴🔴 LE « + » INTERCALAIRE (Arno, point 4) : « entre deux carrés consécutifs, un petit “+” encapsulé (petit
   * cercle discret sur le trait, plus marqué au survol) ouvre le même réservoir, avec une date proposée entre
   * celles des deux voisins (modifiable). Il sert à ajouter une étape ou une information oubliée. »
   *
   * ⚠️ DISCRET, MAIS JAMAIS INVISIBLE : il garde une cible tactile de 24 px (le cercle n'en fait que 14), parce
   * qu'une commande qu'on ne peut atteindre qu'à la souris précise n'existe pas sur un portable.
   */
  if (p.el.sorte === 'plus-entre') {
    const jour = p.el.jourPropose ?? p.aujourdhui;
    return (
      <li className="fav-el fav-el--entre">
        {/* 🔴 POINTS 1 À 3 — il pose À SA PLACE (`apresId`) et ouvre sur « Simple information » : c'est le
            chemin court vers une note oubliée, et c'est ce qu'Arno vient y chercher. */}
        <button type="button" className="fav-entre"
          onClick={() => p.onAjouter(jour, p.el.apresId, 'information')}
          title="Ajouter une étape ou une information oubliée ici"
          aria-label={`Ajouter une étape ou une information au ${jour.slice(8, 10)}/${jour.slice(5, 7)}/${jour.slice(0, 4)}`}>
          <span className="fav-entre-rond" aria-hidden="true">+</span>
        </button>
      </li>
    );
  }

  if (p.el.sorte === 'points') {
    const messages = p.el.messages ?? [];
    return (
      <li className="fav-el fav-el--points">
        <span className="fav-sr">{motGroupeMessages(messages.length)}</span>
        <span className="fav-points">
          {messages.map((m) => (
            <Point key={m.id} m={m} actif={p.ouvert === `p${m.id}`}
              /* 🔴🔴 (Arno, 10/12/2026) sa fenêtre de survol flotte sous lui : il la nomme. */
              survole={p.fenetreSurvolee === `p${m.id}`}
              onSurvol={p.onSurvol}
              /* 🔴 LA BASCULE LIT `epingle`, ET NON `ouvert` : voir la raison au-dessus de la propriété. Un
                 deuxième clic sur un point déjà épinglé le défait, ce qui est le geste attendu ; un premier
                 clic sur un point seulement survolé l'épingle, ce qui ne marchait pas. */
              onOuvrir={() => p.onOuvrir(p.epingle === `p${m.id}` ? null : `p${m.id}`)} />
          ))}
        </span>
      </li>
    );
  }

  const c = p.el.case as CaseFrise;
  return (
    <Carre {...p} c={c} />
  );
}

/* ── UN POINT : un message simplement informatif ───────────────────────────────────────────────────────────── */

function Point({
  m, actif, survole = false, onSurvol, onOuvrir,
}: {
  m: EtapeAAfficher; actif: boolean;
  /** Sa fenêtre de survol est affichée (il n'est pas épinglé) : il la désigne par `aria-describedby`. */
  survole?: boolean;
  onSurvol: (cle: string | null, point?: HTMLElement) => void; onOuvrir: () => void;
}) {
  /**
   * ⚠️ UN `<button>`, PAS UNE ZONE DE SURVOL. Arno demande la bulle « au survol (et au clic au clavier) » : le
   * survol et le focus la montrent, le clic la fixe. Une info-bulle accessible au seul survol est invisible au
   * tactile et au clavier (CLAUDE.md §15).
   */
  /* 🔴 LOT FRISE-CORRECTION-MANUELLE — un titre corrigé à la main nomme le point. */
  const nomDuPoint = (m.titre ?? '').trim() !== '' ? (m.titre as string).trim() : motEtape(m.type);
  /* 🔴🔴 (Arno, 13/12/2026) ajouté ou modifié par un collègue (non vu, ou selon le mode) : point ROUGE plein — redit au lecteur d'écran */
  const tiers = useContext(ContexteNouveautes)(m.id);
  return (
    <button
      type="button" className={`fav-point fav-point--${m.type}${actif ? ' fav-point--actif' : ''}${tiers !== null ? ' fav-point--tiers' : ''}`}
      data-point-tiers={tiers !== null ? tiers.geste : undefined}
      /* 🔴🔴 LOT FRISE-POIGNEE-DE-SAISIE — LE POINT PORTE SON IDENTIFIANT, ET SE DIT FIXE. L'ordre envoyé au
         serveur doit être COMPLET : sans les points, le dépôt le refuse en bloc et aucun déplacement
         n'aboutit (défaut mesuré le 08/10/2026). `data-fixe` dit qu'il ne se déplace pas : un point de 11 px
         ne se saisit pas, et Arno ne le demande pas. */
      data-carte={m.id} data-fixe="oui"
      aria-expanded={actif} onClick={onOuvrir}
      aria-describedby={survole ? idFenetreDuPoint(m.id) : undefined}
      /* 🔴🔴 (Arno, 10/12/2026) le point se passe LUI-MÊME : c'est sous lui que sa fenêtre s'ouvre. Le survol ET le focus
         (« un point qui reçoit le focus ouvre sa fenêtre comme au survol »), par le même rappel. */
      onMouseEnter={(ev) => onSurvol(`p${m.id}`, ev.currentTarget)} onMouseLeave={() => onSurvol(null)}
      onFocus={(ev) => onSurvol(`p${m.id}`, ev.currentTarget)} onBlur={() => onSurvol(null)}
      /**
        * 🔴🔴 (Arno, 10/12/2026) PLUS D'ATTRIBUT `title` : « La petite bulle noire actuelle “Note · JJ/MM/AAAA” devient le
        * titre de cette fenêtre (pas de doublon). » Elle disait le nom du point et sa date une seconde après le survol,
        * PAR-DESSUS la fenêtre qui les dit déjà en titre — deux bulles pour un point. Le nom reste dit au lecteur d'écran
        * (le texte masqué ci-dessous), et un point sans date saisie se nomme toujours sans se dater (lot
        * FRISE-DATE-VIDE-PAR-DEFAUT) : c'est `ContenuBulle` qui l'écrit, par la même règle (`dateAffichee`).
        */
    >
      <span className="fav-sr">
        {dateAffichee(m) === null ? nomDuPoint : `${nomDuPoint} du ${dateAffichee(m)}`}
        {tiers !== null && ` — ${enteteActionTiers(tiers)}`}
      </span>
    </button>
  );
}

/**
 * 🔴🔴 (Arno, 17/12/2026, migration 576) — LE BOUTON « VU » D'UN ÉLÉMENT. Sous le carré (après « ajouté par … ») et dans la fenêtre épinglée d'un
 * point ou d'un carré. Il marque vue la version montrée ; il ne modifie rien de l'élément. La descente du pointeur ne démarre pas le glisser de la
 * carte. Au lecteur d'écran : ce qu'il marque (« Marquer comme vu : ajouté par … le … »). En « Non vues » comme en « Toutes les modifications
 * tiers » (Arno, 18/12/2026), sur un élément pas encore vu seulement.
 */
function BoutonVu({ id, place }: { id: number; place: 'carre' | 'bulle' }) {
  const vu = useContext(ContexteVu)(id);
  if (vu === null) return null;
  return (
    <span className={`fav-vu fav-vu--${place}`} data-vu-place={place}>
      <button type="button" className="fav-vu-btn" data-vu-element={id} disabled={vu.enCours} aria-busy={vu.enCours || undefined}
        onPointerDown={(ev) => ev.stopPropagation()} onClick={(ev) => { ev.stopPropagation(); vu.dire(); }}>
        {MOT_VU}<span className="fav-sr"> — {descriptionVu(vu.action)}</span>
      </button>
      {vu.erreur !== null && <span className="fav-vu-erreur" role="alert" data-vu-erreur="">{vu.erreur}</span>}
    </span>
  );
}

/**
 * 🔴🔴 (Arno, 13/12/2026) — LE BOUTON FIN À 3 ÉTATS : « Non vues (N) » (par défaut), « Toutes les modifications tiers (N) », « Désactivé ».
 * « En “Désactivé”, toutes les couleurs sont normales, comme si toutes les modifications avaient été faites par le créateur de l'événement. »
 * Un groupe de boutons radio : un clic choisit ; au clavier, Tab entre sur le choix, les flèches (et Début / Fin) en changent. Il ne modifie
 * aucune donnée. Visible au créateur seul, et seulement s'il existe au moins une modification tiers sur l'événement (la frise en décide).
 */
function SelecteurNouveautes({ mode, onMode, nonVues, toutes }: {
  mode: ModeNouveautes; onMode: (m: ModeNouveautes) => void; nonVues: number; toutes: number;
}) {
  const choisir = (m: ModeNouveautes, groupe: HTMLElement | null): void => {
    onMode(m);
    (groupe?.querySelector(`[data-mode-nouveautes="${m}"]`) as HTMLButtonElement | null)?.focus();
  };
  const auClavier = (ev: React.KeyboardEvent<HTMLButtonElement>, m: ModeNouveautes): void => {
    const i = MODES_NOUVEAUTES.indexOf(m);
    const n = MODES_NOUVEAUTES.length;
    const vers = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? MODES_NOUVEAUTES[(i + 1) % n]
      : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? MODES_NOUVEAUTES[(i - 1 + n) % n]
        : ev.key === 'Home' ? MODES_NOUVEAUTES[0] : ev.key === 'End' ? MODES_NOUVEAUTES[n - 1] : null;
    if (vers === null) return;
    ev.preventDefault();
    choisir(vers, ev.currentTarget.parentElement);
  };
  return (
    <span className="fav-nouv" role="radiogroup" aria-label="Modifications faites par vos collègues" data-selecteur-nouveautes="">
      {MODES_NOUVEAUTES.map((m) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} tabIndex={mode === m ? 0 : -1} data-mode-nouveautes={m}
          className={`fav-nouv-btn${mode === m ? ' fav-nouv-btn--choisi' : ''}${m === 'non_vues' && nonVues === 0 ? ' fav-nouv-btn--zero' : ''}`}
          onClick={(ev) => choisir(m, ev.currentTarget.parentElement)} onKeyDown={(ev) => auClavier(ev, m)}>
          {libelleMode(m, m === 'non_vues' ? nonVues : toutes)}
        </button>
      ))}
    </span>
  );
}

/** 🔴 LOT GESTION-VALIDATION-MONGA — la fenêtre de refus, mot pour mot (Arno, 10/11/2026). */
export const TITRE_REFUS_ETAPE = 'Effacer cette étape ?';
export const QUESTION_REFUS_ETAPE = 'Cette étape sera effacée de la frise chronologique de l’événement. Confirmer ?';

/* ── UN CARRÉ : une vraie étape ────────────────────────────────────────────────────────────────────────────── */

function Carre({
  c, avecReference, occupe, cleOuverture, calerSurUneFois, ouvert, onOuvrir,
  onOuvrirFil, onConfirmer, onMontant, onRetirer,
  horsChronologie = false, saisie = null, onSaisir, onPoignee, onModifier, onCommentaire,
  enEdition = null, ouvertureCreeeLe = null, ouvreur,
}: {
  c: CaseFrise; avecReference: boolean; occupe: boolean; cleOuverture: string | null;
  calerSurUneFois: (cible: HTMLElement | null, horizontalSeul?: boolean) => void;
  ouvert: string | null; onOuvrir: (c: string | null) => void;
  onOuvrirFil?: (filId: number) => void;
  onConfirmer: (id: number, geste: 'confirmer' | 'ecarter') => void;
  onMontant: (id: number, cents: number | null) => void;
  onRetirer: (id: number) => void;
  /** 🔴 LOT GES-16/21 — l'instant de création de l'événement (journal) ; `null` : la carte dérivée dit « inconnue ». */
  ouvertureCreeeLe?: string | null;
  /** 🔴🔴 (Arno, 27/11/2026, 09h48) qui a ouvert l'événement ; `undefined` : réponse d'avant (rien n'est écrit). */
  ouvreur?: OuvreurEvenement | null;
  /** 🔴 POINT 10 — cette carte n'est plus à sa place chronologique : sa ligne « créée le » passe à l'orange. */
  horsChronologie?: boolean;
  /** L'identifiant de la carte actuellement saisie au clic maintenu, ou `null`. */
  saisie?: number | null;
  /** 🔴 POINT 8 — le clic maintenu commence ici ; le reste du geste vit dans `useGlisserCarte`. */
  onSaisir?: (id: number, ev: ReactPointerEvent) => void;
  /** 🔴🔴 LOT FRISE-POIGNEE-DE-SAISIE — la poignée ⠿ : elle démarre le glisser SANS délai (Arno). */
  onPoignee?: (id: number, ev: ReactPointerEvent) => void;
  /** 🔴 LOT HORODATAGE-ET-PICTOS — le crayon du bas : le MÊME formulaire que « Modifier » dans la bulle. */
  onModifier?: (e: EtapeAAfficher) => void;
  /** 🔴 LOT HORODATAGE-ET-PICTOS — le « i » : la bulle de commentaire, au survol, sans délai. */
  onCommentaire?: (e: EtapeAAfficher | null, ancre: HTMLElement | null) => void;
  /**
   * 🔴 LOT FRISE-PICTOS-PLUS-GRANDS-ET-RECHERCHE-BIEN-ENTIER, POINT 2 — la carte dont le bloc « Modifier »
   * est ouvert. Son crayon reste « enfoncé » : sans cela, rien ne relie le bloc à la carte qu'il édite, et un
   * second clic sur un bouton d'apparence inchangée est un pari.
   */
  enEdition?: number | null;
}) {
  const lectureCarre = useContext(FriseLectureSeule);
  /* 🔴🔴 (Arno, 11/12/2026) la fiche s'ouvre sur un événement visé : le calage reste horizontal (voir `CalageSansDefilerLaPage`) */
  const sansDefilerLaPage = useContext(CalageSansDefilerLaPage);
  const moi = useRef<HTMLLIElement | null>(null);

  /**
   * ══ 🔴🔴 « À L'OUVERTURE, LA FRISE EST POSITIONNÉE POUR MONTRER LA DERNIÈRE ÉTAPE ATTEINTE » (Arno) ═══════════
   *
   * 🔴 LE VERROU « UNE SEULE FOIS » N'EST PLUS ICI : il est dans `useDefilementFrise`, partagé avec la frise des
   * mails, et c'est `calerSurUneFois` qui le porte. Sans lui, chaque relecture (après un confirmer, un ajout, un
   * montant) ramènerait la frise à la dernière étape atteinte — et l'on perdrait l'endroit qu'on regardait,
   * juste après avoir agi dessus. Arno : « UNE SEULE FOIS à l'ouverture, puis plus jamais ».
   *
   * 🔴🔴 (Arno, 11/12/2026) LE DRAPEAU EST LU AU MOMENT DU CALAGE (une référence, jamais une valeur figée au rendu) : vrai
   * pendant l'arrivée sur un événement visé, il se baisse au premier geste — les frises ouvertes ensuite se calent comme avant.
   */
  useEffect(() => {
    if (c.cle !== cleOuverture) return;
    calerSurUneFois(moi.current, sansDefilerLaPage?.current === true);
  }, [c.cle, cleOuverture, calerSurUneFois, sansDefilerLaPage]);

  const e = c.etape;
  /* 🔴🔴 (Arno, 13/12/2026) ajouté ou modifié par un collègue : cadre ROUGE ÉPAIS et « ajouté par … » sous le carré. Lu ICI, avant toute sortie
     anticipée (c'est un crochet) ; la carte « Ouverture » dérivée n'a pas d'action (elle n'est pas une ligne de la frise). */
  const tiers = useContext(ContexteNouveautes)(e?.id ?? 0);

  /**
   * ── ① LA CARTE D'OUVERTURE DÉRIVÉE (Arno, point 1) ─────────────────────────────────────────────────────────
   *
   * Elle affiche `gestion_evenement.ouvert_le`, et la corriger corrige l'ÉVÉNEMENT — une seule vérité. Elle
   * n'est donc ni « Monga » ni « manuelle » : elle n'est pas une étape, c'est la date de naissance du dossier.
   *
   * 🔴 ELLE RÉAGIT COMME LES AUTRES (Arno, point 5 : « tous les carrés de la frise réagissent pareil au survol »)
   * et elle est dans la frise comme les autres. Seul son contenu diffère.
   *
   * 🔴🔴 LOT FRISE-COULEURS-DATES — ELLE EST ROUGE COMME L'AUTRE OUVERTURE, et c'est tout l'intérêt de passer
   * par `couleurDeLaCarte(c.type)` plutôt que d'écrire la classe ici : une carte d'ouverture DÉRIVÉE et une
   * carte d'ouverture ENREGISTRÉE racontent la même chose à l'internaute, et doivent donc se peindre pareil.
   * Deux écritures séparées auraient fini par en laisser une au vert.
   *
   * ⚠️ ELLE N'A PAS DE DATE DE CRÉATION, ET N'EN AURA JAMAIS : elle n'est pas une ligne de la table des étapes,
   * elle AFFICHE `gestion_evenement.ouvert_le`. C'est aussi un type de borne, donc sa date va au centre, en
   * gras — ce que `ChampOuverture` fait de son côté.
   */
  if (e === null) {
    return (
      <li className="fav-el fav-el--carre" ref={moi} data-fixe="oui">
        <div className={`fav-carre fav-carre--dans${CLASSE_COULEUR[couleurDeLaCarte(c.type)]}`}>
          <ChampOuverture jour={c.survenuLe.slice(0, 10)} mot={c.mot} />
        </div>
        {/* 🔴 (décision d'Arno du 27/11/2026) ici se trouvaient « Pour une date à venir, ajoutez une carte RDV intervention. » et son lien : retirés.
            Sous la carte Ouverture ne restent que « créée le … » et « Ouvert par … le … ». */}
        {/**
          * ══ 🔴🔴 LOT FRISE-DATE-CREATION-TOUTES-CARTES — « SANS EXCEPTION » L'INCLUT, ELLE AUSSI ═══════════
          *
          * ⚠️ ET ELLE N'A PAS DE DATE DE CRÉATION, PAR NATURE : cette carte n'est pas une ligne de
          * `gestion_monga_etape`, elle AFFICHE `gestion_evenement.ouvert_le` — une date MÉTIER, que
          * l'internaute corrige à la main juste au-dessus. La table des événements ne porte aucun instant de
          * création : `ouvert_le` est modifiable, et `maj_le` est écrasée à chaque modification.
          *
          * 🔴 ELLE L'AVOUE DONC EN GRIS, et n'invente rien (Arno, point 3 : « n'invente rien : n'affiche pas
          * de date fausse »). Prendre `maj_le` aurait donné une date qui a l'air juste le jour de la création
          * et devient fausse à la première retouche — le pire des deux. Mesuré le 08/10/2026 : **2 cartes**
          * sont dans ce cas, une par événement sans étape « ouverture » enregistrée.
          *
          * 🔴 LOT GES-16/21 (10/11/2026) — L'INSTANT EXISTE POURTANT, AU JOURNAL : la création de l'événement y
          * écrit sa ligne `ouverture`, append-only, que ni `ouvert_le` ni `maj_le` ne remplacent. La route la
          * lit (`ouvertureCreeeLe`) et la carte dit « créée le … ». Sans cette ligne, elle avoue toujours
          * « date de création inconnue », en gris : rien n'est inventé.
          */}
        <LigneCreation creation={mentionCreation(ouvertureCreeeLe)} />
        {/* 🔴🔴 (Arno, 27/11/2026, 09h48) « le nom de celui ou celle qui a ouvert l'événement doit être écrit sous le bloc d'ouverture avec la date
            d'ouverture » — « Ouvert par Prénom NOM le JJ/MM/AAAA » ; le lien « Ajouter une carte RDV intervention » reste au-dessus, inchangé */}
        {ouvreur !== undefined && (
          <p className="fav-ouvert-par" data-ouvert-par={ouvreur?.sorte ?? 'non_renseigne'}>
            {texteOuvertureFrise(ouvreur, c.survenuLe.slice(0, 10).split('-').reverse().join('/'))}</p>)}
        {/**
          * ══ 🔴🔴 LOT FRISE-HORODATAGE-SECONDE-ET-PICTOS, POINT 8 — ET POURQUOI CETTE CARTE-CI N'A PAS LA RANGÉE
          *
          * ARNO NOMME QUATRE CARTES : « Même rangée de 3 pictos sur Ouverture, Clôture, Réouverture et Clôture
          * Monga ». Les quatre sont des ÉTAPES enregistrées, et les quatre passent donc par la branche du bas,
          * qui porte la rangée. L'ouverture DÉRIVÉE, elle, n'est pas une étape : elle affiche
          * `gestion_evenement.ouvert_le`.
          *
          * 🔴 RIEN N'EST RETIRÉ ICI — elle n'a jamais porté ni crayon, ni « … », ni « i ». Et les trois pictos
          * n'auraient rien à désigner : le crayon ouvrirait une seconde porte vers une date qu'on corrige DÉJÀ
          * dans la carte, d'un clic (`ChampOuverture`) ; le « i » montrerait un champ « Texte » qui n'existe pas
          * pour elle ; le « … » ouvrirait un détail d'étape qu'elle n'a pas. Trois boutons qui ne mènent nulle
          * part se lisent comme une panne.
          *
          * ⚠️ QUESTION POSÉE À ARNO, PAS TRANCHÉE ICI : s'il veut la rangée sur cette carte aussi, il faudra
          * d'abord décider ce que chaque picto y ferait. En attendant, elle garde exactement ses gestes.
          */}
      </li>
    );
  }

  const aConfirmer = e.certitude === 'a_confirmer';
  const montant = motMontant(e.montantCents);
  const detailOuvert = ouvert === `c${e.id}`;
  const ouvrable = etapeOuvrable(e) && onOuvrirFil !== undefined;
  /* 🔴 « ajoutée le 06/10 à 22:31 par Arnaud », au survol (Arno, point 3). Jamais seul porteur d'information. */
  const pose = motAjout(e.creeLe, e.creeParLibelle);
  /**
   * ══ 🔴🔴 LOT FRISE-DATE-CREATION-TOUTES-CARTES (08/10/2026) — PLUS AUCUNE EXCEPTION ════════════════════════
   *
   * CETTE LIGNE VALAIT : `dateAuCentre(e.type) ? null : mentionCreation(e.creeLe)`. Les trois cartes de BORNE
   * (Ouverture, Clôture, Réouverture, Clôture Monga comprise) n'avaient donc PAS de date de création dessous —
   * c'était le point 3.a du lot FRISE-COULEURS-DATES, mot pour mot : « Pas de date de création en dessous ».
   *
   * 🔴 ARNO REVIENT DESSUS, ET C'EST SA DÉCISION : « TOUTES les cartes de la frise, SANS EXCEPTION, portent
   * sous elles la ligne verte “créée le JJ/MM/AAAA”. » Constat qui la motive : sur GES-2026-000001, la Clôture
   * du 14/10/2026 et la Réouverture du 17/10/2026 n'avaient rien dessous, là où leurs onze voisines le
   * disaient — et savoir QUAND une clôture a été saisie est précisément ce qu'on vient chercher quand on
   * conteste une fermeture.
   *
   * ⚠️ LA DATE DE L'ÉTAPE NE BOUGE PAS : elle reste au centre, en gras, dans le carré (`fav-date--centree`).
   * Les deux dates ne disent pas la même chose — l'une quand la chose a eu lieu, l'autre quand on l'a saisie —
   * et c'est quand elles DIFFÈRENT qu'on a besoin des deux. `dateAuCentre` sert donc toujours, juste en dessous.
   *
   * ⚠️ LES POINTS (messages simplement informatifs) N'EN PORTENT TOUJOURS PAS : ce sont des points de 11 px sur
   * le trait, pas des cartes, et Arno écrit « sous la CARTE ». Leur date de pose reste lue dans leur bulle, par
   * `motAjout` — rien n'est perdu.
   */
  const creation = mentionCreation(e.creeLe);
  /* 🔴 POINT 9 — les bornes ne se déplacent pas, et la règle vient du module pur (`carteDeplacable`). */
  const deplacable = carteDeplacable(c) && onSaisir !== undefined;
  const glisse = saisie === e.id;

  return (
    <li className={`fav-el fav-el--carre${glisse ? ' fav-el--saisie' : ''}`} ref={moi}
      data-carte={e.id}
      /* 🔴 POINT 9 — `data-fixe` dit au crochet qu'une borne ne se déplace pas ; il lit la rangée dans le DOM,
         et doit donc y trouver la règle. La source reste `carteDeplacable`, module pur. */
      data-fixe={deplacable ? undefined : 'oui'}
      /**
       * ══ 🔴🔴 LOT FRISE-ORDRE-POSE-ET-GLISSER, POINT 8 — LA CARTE SE SAISIT AU CLIC MAINTENU ══════════════
       *
       * 🔴 L'ÉCOUTE EST SUR LE `<li>` ENTIER, et non sur un bouton dédié : « une carte posée peut être saisie
       * par clic maintenu », sans poignée à viser. Et c'est `pointerdown` — un seul événement pour la souris,
       * le doigt et le stylet.
       *
       * ⚠️ LE CLIC, LE CRAYON ET LE MENU « … » CONTINUENT DE FONCTIONNER : rien n'est intercepté ici. C'est le
       * SEUIL (220 ms + 6 px, module pur `glisserCarte`) qui décide, et tant qu'il n'est pas franchi la
       * descente de pointeur n'a strictement aucun effet. Au franchissement, le composant annule le clic qui
       * suivrait — exactement comme le glisser de la piste le fait déjà depuis `useDefilementFrise`.
       *
       * ⚠️ `onPointerDown` SEULEMENT ICI : le déplacement et le relâchement s'écoutent sur la FENÊTRE, parce
       * qu'un doigt qui sort de la carte ne doit pas abandonner le glisser en cours.
       */
      onPointerDown={deplacable ? (ev) => (onSaisir as (i: number, v: ReactPointerEvent) => void)(e.id, ev) : undefined}
    >
      {/**
        * ══ 🔴🔴 LOT FRISE-COULEURS-DATES — LES COULEURS DE LA FRISE, RÉVISÉES PAR ARNO LE 08/10/2026 ═══════
        *
        * ARNO : « Carte “Clôture” (et “Clôture Monga” une fois validée) : ENTIÈREMENT verte, contour ET fond
        * […] pour bien voir la clôture de l'événement. Cartes “Ouverture” et “Réouverture” : contour ROUGE.
        * Toutes les autres cartes : contour VERT (comme aujourd'hui). »
        *
        * 🔴 CE QUE CELA CORRIGE DU LOT CLOTURE-REOUVERTURE : la réouverture y était « la SEULE carte à contour
        * rouge », et la clôture restait verte comme les autres. Arno étend le rouge à l'OUVERTURE — les deux
        * cartes d'où une période part — et donne à la clôture un vert PLEIN, qui se repère de loin. La règle
        * elle-même est dans `couleurDeLaCarte` (module pur) : ici on ne fait que nommer la classe.
        *
        * 🔴🔴 L'AMBRE « À CONFIRMER » PASSE DEVANT, ET SEULEMENT POUR LA CLÔTURE. C'est la parenthèse d'Arno
        * (« et “Clôture Monga” UNE FOIS VALIDÉE ») : une clôture lue dans un mail mais pas encore confirmée
        * n'est pas une clôture acquise, et la peindre en vert plein l'affirmerait. Mesuré le 08/10/2026 :
        * **5 clôtures Monga** sont dans cet état. Ouverture et Réouverture, elles, prennent leur rouge dans
        * tous les cas — Arno ne les assortit d'aucune condition, et leurs **37 ouvertures Monga à confirmer**
        * gardent par ailleurs leurs deux boutons ✓ / ✕, qui sont AMBRE et disent l'état sans la bordure.
        *
        * ⚠️ LA COULEUR NE PORTE JAMAIS L'INFORMATION SEULE : le MOT de la carte est écrit dedans, la source est
        * lue dans la bulle et au lecteur d'écran, et les deux boutons ✓ / ✕ restent là où ils étaient.
        */}
      <div className={`fav-carre fav-carre--dans${aConfirmer ? ' fav-carre--doute' : ''}`
        + (aConfirmer && e.type === 'cloture' ? '' : CLASSE_COULEUR[couleurDeLEtape(e)]) + (tiers !== null ? ' fav-carre--tiers' : '')}
        data-carre-tiers={tiers !== null ? tiers.geste : undefined}
        title={pose ?? undefined}>
        {/**
          * ══ 🔴🔴 LOT FRISE-POIGNEE-DE-SAISIE — LA POIGNÉE, ET ELLE DÉMARRE LE GLISSER SUR-LE-CHAMP ════════
          *
          * ARNO : « sur chaque carré déplaçable, une petite poignée visible (icône ⠿, discrète, EN HAUT À
          * GAUCHE du carré, sans chevaucher le titre, le crayon ni le “…”). Au survol : curseur “main
          * ouverte”, puis “main fermée” pendant le glisser. Saisir la poignée démarre le glisser IMMÉDIATEMENT,
          * sans délai de maintien. »
          *
          * 🔴 C'EST LE CHEMIN SÛR, ET C'EST POURQUOI ELLE EXISTE. Le clic maintenu, lui, doit se distinguer d'un
          * clic et d'un défilement : il lui faut donc un seuil, et un seuil est une course qu'on peut perdre —
          * c'est exactement ce qui s'est passé. Une poignée n'a rien à deviner : elle ne sert qu'à cela.
          *
          * ⚠️ UN `<button>`, ET NON UNE `<div>` : elle est atteignable au clavier et nommée pour le lecteur
          * d'écran. Le glisser lui-même reste à la souris — le clavier a l'ordre de pose, qui ne ment pas.
          *
          * ⚠️ PAS DE POIGNÉE SUR UNE BORNE NI SUR L'OUVERTURE DÉRIVÉE (Arno) : elles ne se déplacent pas, et
          * `deplacable` dit déjà laquelle est laquelle — une seconde condition aurait pu diverger.
          */}
        {deplacable && onPoignee !== undefined && (
          <button type="button" className="fav-poignee" aria-label={`Déplacer la carte ${c.mot}`}
            title="Glisser pour déplacer cette carte"
            onPointerDown={(ev) => onPoignee(e.id, ev)}
            /* ⚠️ ELLE N'EST PAS UN BOUTON QUI « FAIT » QUELQUE CHOSE AU CLIC : un clic sec dessus ne doit ni
               ouvrir la bulle ni rien enregistrer. On arrête donc le clic ici. */
            onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); }}>
            <span aria-hidden="true">⠿</span>
          </button>
        )}
        {/**
          * 🔴 UN CLIC SUR UN CARRÉ MONGA OUVRE LE MAIL D'ORIGINE (Arno). Quand il n'y en a pas — étape manuelle,
          * mail supprimé, étape déduite — le carré ouvre son détail plutôt que de ne rien faire : un carré qui
          * ne réagit pas au clic se lit comme une panne.
          */}
        <button
          /* 🔴🔴 LOT FRISE-DATE-OBLIGATOIRE-RENDEZ-VOUS, POINT 3 — le bloc titre+date d'une BORNE se centre
             aussi en hauteur. Le même juge que le gras et le centrage horizontal (`dateAuCentre`) : une
             seconde condition écrite ici aurait fini par désigner un autre ensemble de cartes. */
          type="button" className={`fav-carre-clic${dateAuCentre(e.type) ? ' fav-carre-clic--borne' : ''}`}
          onClick={() => {
            if (ouvrable) { (onOuvrirFil as (f: number) => void)(e.filId as number); return; }
            onOuvrir(detailOuvert ? null : `c${e.id}`);
          }}
          aria-expanded={ouvrable ? undefined : detailOuvert}
          title={ouvrable ? (motMailDOrigine(e) ?? undefined) : 'Voir le détail'}
        >
          {/* 🔴 LOT FRISE-ORDRE-POSE-ET-GLISSER, POINT 6 — « Le TITRE et la DATE de ces cartes sont tous deux
              CENTRÉS dans le carré » (Arno). Le titre d'une Clôture était calé à gauche sous une date centrée. */}
          {/**
            * ══ 🔴🔴 LOT FRISE-EPURE-ET-BANDE-BIEN, POINT 2 — LE PICTO DE SOURCE A QUITTÉ LE TITRE ════════════
            *
            * ARNO (accord explicite pour CE retrait) : « RETIRER les doublons du haut du carré : le ✎ rouge à
            * côté du titre […]. L'information “ajoutée à la main” / “venue de Monga” qu'il portait n'est pas
            * perdue : elle s'affiche en tête de la bulle du “i”. »
            *
            * 🔴 LE DOUBLON ÉTAIT RÉEL ET IL MENTAIT UN PEU : depuis la rangée du bas, une carte manuelle
            * portait DEUX ✎ — celui-ci, qui informait, et celui du pied, qui ouvre le formulaire. Le même
            * signe pour « d'où ça vient » et pour « clique ici » ne peut que se lire de travers.
            *
            * ⚠️ RIEN N'EST PERDU, ET C'EST VÉRIFIABLE : `motOrigineCarte` ouvre la bulle du « i », et
            * `motSource` reste lu par le lecteur d'écran juste en dessous, comme avant.
            */}
          <span className={`fav-titre${dateAuCentre(e.type) ? ' fav-titre--centree' : ''}`
            + (deplacable && onPoignee !== undefined ? ' fav-titre--poignee' : '')}>
            {c.mot}
          </span>
          {/**
            * 🔴🔴 LOT FRISE-COULEURS-DATES, POINT 3.a — « Cartes “Ouverture”, “Clôture” et “Réouverture” : leur
            * date (date de la carte) est écrite en GRAS, CENTRÉE dans la carte. » (Arno)
            *
            * 🔴 C'EST LA MÊME DATE QU'AVANT, ET LE MÊME MOT (`motDateEtape`) : seule sa mise en forme change.
            * Sur une carte de borne, cette date EST le fait — « l'événement s'est fermé CE jour-là » —, d'où le
            * gras au centre ; sur les autres, elle accompagne un intitulé qui porte déjà le sens.
            */}
          {/* 🔴🔴 LOT FRISE-DATE-VIDE-PAR-DEFAUT — « Une carte validée sans date n'affiche AUCUNE date dans le
              carré (pas de date inventée) » (Arno). Rien n'est rendu, pas même un tiret : un « — » se lirait
              comme une date manquante par erreur, alors que c'est une date qu'on a choisi de ne pas donner. La
              ligne verte « créée le … » sous le carré, elle, ne change pas. */}
          {dateAffichee(e) !== null && (
            <span className={`fav-date${dateAuCentre(e.type) ? ' fav-date--centree' : ''}`}>
              {dateAffichee(e)}
            </span>
          )}
          {montant !== null && <span className="fav-montant">{montant}</span>}
          {avecReference && e.reference !== null && <span className="fav-ref">{e.reference}</span>}
          <span className="fav-sr">{motSource(e)}</span>
        </button>

        {/* 🔴 LES DEUX PETITS BOUTONS D'UNE ÉTAPE « À CONFIRMER » (Arno : « confirmer ✓ / écarter ✕ »). */}
        {aConfirmer && !lectureCarre && (
          <span className="fav-doute">
            <button type="button" className="fav-mini" disabled={occupe} title="Confirmer cette étape" data-valider-etape=""
              onClick={() => onConfirmer(e.id, 'confirmer')}>✓<span className="fav-sr"> confirmer</span></button>
            <button type="button" className="fav-mini" disabled={occupe} title="Écarter cette étape" data-refuser-etape=""
              onClick={() => onConfirmer(e.id, 'ecarter')}>✕<span className="fav-sr"> écarter</span></button>
          </span>
        )}

        {/**
          * ══ 🔴🔴 LOT FRISE-HORODATAGE-SECONDE-ET-PICTOS, POINT 7 — LES TROIS PICTOS, EN BAS, CENTRÉS ═══════
          *
          * ARNO : « En bas de chaque carré, une rangée de 3 pictos centrée : ① ✎ crayon = modifier les infos
          * du carré ; ② “i” = au SURVOL, affichage INSTANTANÉ d'une bulle avec le texte saisi ; ③ “…” = le menu
          * actuel, inchangé. Le crayon et le “…” sont DÉPLACÉS en bas (accord explicite d'Arno pour ce
          * déplacement) : aucune de leurs actions n'est retirée ni modifiée. »
          *
          * 🔴 ET SUR LES BORNES AUSSI (point 8), avec leur règle intacte : le crayon y ouvre le même formulaire,
          * où la date reste non modifiable (la route la relit et la réécrit à l'identique).
          *
          * ⚠️ LE « … » GARDE EXACTEMENT SON ACTION : ouvrir le détail. Seule sa PLACE change — il quittait le
          * coin haut droit, qui empêchait de centrer le titre.
          */}
        <span className="fav-pictos">
          {/**
            * ① LE CRAYON. Il ouvre le formulaire de modification, celui-là même que « Modifier » ouvre depuis
            * la bulle — aucune seconde porte d'édition.
            *
            * ⚠️ IL N'EXISTE QUE SUR UNE ÉTAPE MANUELLE, comme « Modifier » : « les étapes Monga restent non
            * modifiables » (Arno, lot ATTENTION-ET-MODIFIER), et le dépôt refuse en SQL. Un crayon qu'on ne
            * devrait pas voir est une invitation à découvrir un refus. Sur une carte Monga la place reste
            * tenue, pour que les trois pictos ne dansent pas d'une carte à l'autre.
            */}
          {e.source === 'manuelle' && onModifier !== undefined ? (
            <button type="button"
              className={`fav-picto-b${enEdition === e.id ? ' fav-picto-b--enfonce' : ''}`}
              disabled={occupe} aria-pressed={enEdition === e.id}
              aria-label={`Modifier la carte ${c.mot}`}
              /* 🔴 POINT 2 — le titre DIT la bascule : « Modifier cette carte » n'annonce pas qu'un second
                 clic referme. Un bouton qui fait deux choses doit le dire avant, pas après. */
              title={enEdition === e.id ? 'Refermer le formulaire' : 'Modifier cette carte'}
              onClick={() => onModifier(e)}>✎</button>
          ) : !lectureCarre && e.source !== 'manuelle' ? (
            /* 🔴 LOT FRISE-CORRECTION-MANUELLE — la place vide du crayon des cartes Monga porte désormais « Corriger » : il
               ouvre le détail ET le panneau de correction sous la frise. Le clic sur la carte, lui, ouvre toujours son mail. */
            <button type="button" className="fav-picto-b" disabled={occupe}
              aria-label={`Corriger la carte ${c.mot}`} title="Corriger cette carte"
              onClick={() => onOuvrir(detailOuvert ? null : `c${e.id}`)}>✎</button>
          ) : <span className="fav-picto-b fav-picto-b--vide" aria-hidden="true" />}

          {/**
            * ② LE « i ». Arno : « au SURVOL, affichage INSTANTANÉ (sans délai) d'une bulle avec le texte saisi
            * dans le champ “Texte” de la carte ; si le texte est vide, “i” grisé et bulle “Aucun
            * commentaire” ».
            *
            * 🔴 UNE BULLE À NOUS, ET NON L'ATTRIBUT `title` DU NAVIGATEUR : celui-ci attend une seconde avant
            * de paraître, et « sans délai » est la demande. Elle est rendue hors de la piste, qui coupe ce qui
            * dépasse — défaut mesuré au lot FRISE-HORIZONTALE (132 px de texte tronqués).
            *
            * ⚠️ LE SURVOL **ET** LE FOCUS : une bulle qui ne vient qu'à la souris n'existe pas au clavier ni au
            * tactile (CLAUDE.md §15). Et le « i » grisé reste ATTEIGNABLE — il dit « aucun commentaire », ce
            * qui est une information.
            */}
          {/**
            * ══ 🔴🔴 LOT FRISE-PICTO-INFO-ET-ORANGE-URGENCE — LE « i » DANS UN CERCLE, ET MUET SANS COMMENTAIRE ══════
            * ARNO (11/10/2026) : « le “i” est à peine visible » ⇒ un petit cercle (18 px, bord fin de la couleur du
            * texte secondaire), plus foncé au survol. Carte SANS commentaire : survol et clic N'OUVRENT PLUS la
            * bulle, le cercle est grisé, et seule l'info-bulle simple « ajoutée le … à … par … » reste (`title`).
            * CE QU'IL FAISAIT AVANT : la bulle s'ouvrait aussi sans texte, pour dire « Aucun commentaire ».
            */}
          {(e.texte ?? '').trim() === '' ? (
            <button type="button" className="fav-picto-b fav-picto-i fav-picto-i--sans"
              aria-label={`Aucun commentaire sur la carte ${c.mot}`}
              title={pose ?? 'Aucun commentaire'}
              onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); }}>
              <span className="fav-i-cercle" aria-hidden="true">i</span>
            </button>
          ) : (
            <button type="button" className="fav-picto-b fav-picto-i"
              aria-label={`Commentaire de la carte ${c.mot}`}
              /**
                * 🔴🔴 (Arno, 10/12/2026, le soir) UN `title` VIDE, ET C'EST VOULU. La carte porte un `title` (« ajoutée le
                * JJ/MM à HHhMM par … ») que le navigateur montre pour tout ce qu'elle contient, ce « i » compris : au
                * bout d'une seconde de survol, sa petite bulle sombre venait recouvrir la bulle du commentaire. Un
                * attribut vide dit au navigateur que CET élément n'a pas d'infobulle, sans toucher à celle de la carte.
                * Rien n'est perdu : le même texte est désormais en en-tête de la bulle, et la carte le montre toujours
                * partout ailleurs. Le « i » SANS commentaire, juste au-dessus, garde son infobulle : il n'ouvre aucune bulle.
                */
              title=""
              onMouseEnter={(ev) => onCommentaire?.(e, ev.currentTarget)}
              onMouseLeave={() => onCommentaire?.(null, null)}
              onFocus={(ev) => onCommentaire?.(e, ev.currentTarget)}
              onBlur={() => onCommentaire?.(null, null)}
              onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); onCommentaire?.(e, ev.currentTarget); }}>
              <span className="fav-i-cercle" aria-hidden="true">i</span>
            </button>
          )}

          {/* ③ LE MENU « … » : détail, montant, modifier/retirer pour une étape manuelle (Arno). Inchangé. */}
          <button type="button" className="fav-picto-b" aria-expanded={detailOuvert}
            aria-label={`Détail de l’étape ${c.mot}`}
            onClick={() => onOuvrir(detailOuvert ? null : `c${e.id}`)}>…</button>
        </span>
      </div>

      {/**
        * ══ 🔴🔴 LA DATE DE CRÉATION, **HORS DU CADRE**, CENTRÉE SOUS LA CARTE (Arno, point 3.b) ═════════════
        *
        * ARNO : « sous la carte (en dehors du cadre, centré sous elle), en petit et en VERT, la date à laquelle
        * la carte a été CRÉÉE (enregistrée dans l'application), par exemple “créée le 08/10/2026”. Ne pas
        * confondre avec la date de l'étape, qui reste affichée dans la carte. »
        *
        * 🔴 ELLE NE DÉCALE AUCUN CONNECTEUR, et c'est la condition d'Arno (« La frise garde son alignement : la
        * ligne des dates de création ne doit pas décaler les connecteurs (+) entre les cartes »). Elle tient à
        * une seule propriété, déjà posée : `.fav-piste{align-items:flex-start}`. Les éléments de la rangée sont
        * alignés par le HAUT, jamais par le milieu ni par le bas — un élément plus haut que ses voisins pousse
        * donc vers le BAS, et rien ne bouge au-dessus de lui. Les « + » intercalaires, les groupes de points et
        * le trait comptent tous depuis ce même haut — et depuis le lot FRISE-PLUS-INTERCALAIRE (point 4) ils se
        * calent sur UNE seule mesure, `--fav-mi-carre`, au lieu de trois nombres écrits à la main.
        *
        * ⚠️ ELLE EST DANS LE `<li>` ET NON DANS `.fav-carre` : « en dehors du cadre » veut dire hors de la boîte
        * bordée. Dedans, elle aurait mangé 15 px des 92 px du carré et poussé le montant hors de la vue.
        *
        * ⚠️ `connue === false` ⇒ ELLE L'AVOUE EN GRIS, et n'invente rien (Arno : « n'invente pas de date »).
        */}
      <LigneCreation creation={creation} deplacee={horsChronologie} />
      {/* 🔴🔴 (Arno, 13/12/2026) la mention discrète sous le carré : « ajouté par Prénom NOM » (ou « modifié par … ») */}
      {tiers !== null && <span className="fav-tiers-mention" data-mention-tiers={tiers.geste}>{mentionActionTiers(tiers)}</span>}
      {/* 🔴🔴 (Arno, 17/12/2026, 576) et, dessous, « Vu » : un clic retire le cercle de cet élément */}
      <BoutonVu id={e.id} place="carre" />
    </li>
  );
}

/**
 * ══ 🔴🔴 LOT FRISE-DATE-CREATION-TOUTES-CARTES — LA LIGNE « CRÉÉE LE », ÉCRITE UNE SEULE FOIS ═══════════════════
 *
 * ARNO (08/10/2026) : « TOUTES les cartes de la frise, SANS EXCEPTION, portent sous elles la ligne verte
 * “créée le JJ/MM/AAAA”. MÊME STYLE, MÊME POSITION, MÊME ALIGNEMENT que sous les autres cartes. »
 *
 * 🔴 « MÊME STYLE, MÊME POSITION, MÊME ALIGNEMENT » EST UNE EXIGENCE, PAS UN SOUHAIT — d'où ce composant
 * minuscule. Les DEUX cartes de la frise (la réelle et l'ouverture dérivée) le rendent, et il n'y a donc
 * qu'un endroit où la classe, la couleur et la place sont décidées. Deux balises recopiées auraient fini par
 * diverger d'un pixel ou d'un gris, et c'est exactement ce qu'Arno demande d'éviter.
 */
function LigneCreation({ creation, deplacee = false }: {
  creation: MentionCreation;
  /**
   * 🔴🔴 LOT FRISE-ORDRE-POSE-ET-GLISSER, POINT 10 — « la carte qu'on a déplacée et qui n'est plus à sa place
   * chronologique (selon sa date de création) voit sa ligne “créée le …” passer de VERT à ORANGE. Si on la
   * remet à sa place chronologique, elle redevient verte. »
   *
   * ⚠️ LA COULEUR NE PORTE PAS L'INFORMATION SEULE : la mention est redite en toutes lettres au lecteur
   * d'écran, juste à côté. Un orange et un vert ne se distinguent pas pour tout le monde.
   */
  deplacee?: boolean;
}) {
  return (
    <span className={`fav-cree${creation.connue ? '' : ' fav-cree--inconnue'}${deplacee ? ' fav-cree--deplacee' : ''}`}>
      {creation.mot}
      {deplacee && <span className="fav-sr"> — déplacée hors de son ordre de création</span>}
    </span>
  );
}

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) CE QUE LA BULLE RACONTE — ÉCRIT UNE FOIS, LU À DEUX ENDROITS ═════════════════════════════════
 *
 * Le titre (« Note · 10/12/2026 · ajoutée à la main · Arnaud »), l'expéditeur, « Ajoutée le … par … », le numéro, le
 * texte et la phrase du mail perdu. La bulle ÉPINGLÉE (`BulleDetail`) le rend, puis ses gestes ; la fenêtre de SURVOL
 * d'un point (`FenetreDuPoint`) le rend seul — « contenu complet de la note : titre “Note · JJ/MM/AAAA”, auteur, date,
 * texte ». Deux écritures auraient fini par diverger sur la phrase « mail supprimé — étape conservée », exactement comme
 * l'en-tête de `BulleDetail` le craignait déjà pour le point et le carré.
 *
 * 🔴 SON TITRE EST CE QUE DISAIT LA PETITE BULLE NOIRE DU POINT (l'attribut `title`, retiré le 10/12/2026) : le nom du
 * point, puis sa date — « pas de doublon » (Arno).
 */
function ContenuBulle({ e, mot, avecVu = false }: {
  e: EtapeAAfficher; mot: string;
  /** 🔴🔴 (576) la bulle ÉPINGLÉE porte « Vu » sous son en-tête ; la fenêtre de survol, qui ne se clique pas, jamais. */
  avecVu?: boolean;
}) {
  /* 🔴 R2 — l'expéditeur réel du mail d'origine et l'auteur réel du message ; `null` : élément sans mail (bulle d'avant). */
  const expediteur = lignesExpediteur(e);
  /* 🔴🔴 (Arno, 13/12/2026) EN TÊTE de la fenêtre : « Ajouté par Prénom NOM le JJ/MM à HHhMM » (ou « Modifié par … ») — un collègue, pour le créateur */
  const tiers = useContext(ContexteNouveautes)(e.id);
  return (
    <>
      {tiers !== null && <p className="fav-bulle-tiers" data-bulle-tiers={tiers.geste}>{enteteActionTiers(tiers)}</p>}
      {avecVu && <BoutonVu id={e.id} place="bulle" />}
      <p className="fav-bulle-tete">
        {/* 🔴 LOT FRISE-DATE-VIDE-PAR-DEFAUT — même règle que le carré : pas de date saisie, pas de date écrite. */}
        {mot}{dateAffichee(e) !== null && <> · {dateAffichee(e)}</>} · {motSource(e)}
        {/* 🔴 R2 — issu d'un mail : l'auteur passe sur la ligne « À l'origine », sous « Envoyé par » (jamais pris pour l'expéditeur). */}
        {e.auteur !== null && expediteur === null && <> · {e.auteur}</>}
      </p>
      {expediteur !== null && <p className="fav-bulle-pose" data-envoye-par>Envoyé par : {expediteur.envoyePar}</p>}
      {expediteur !== null && expediteur.aLOrigine !== null && <p className="fav-bulle-pose" data-a-l-origine>À l’origine : {expediteur.aLOrigine}</p>}
      {/**
        * 🔴 QUAND LA CARTE A ÉTÉ POSÉE, ET PAR QUI (Arno, point 3 : « ajoutée le 06/10 à 22:31 par Arnaud »).
        *
        * ⚠️ C'EST UNE AUTRE DATE QUE CELLE DE LA LIGNE DU DESSUS, et c'est tout l'intérêt : celle-là dit quand
        * la chose a eu lieu, celle-ci quand quelqu'un l'a écrite. Elles diffèrent dès qu'on rattrape un oubli
        * par un « + » intercalaire — c'est-à-dire exactement quand on a besoin de savoir qui a ajouté quoi.
        */}
      {motAjout(e.creeLe, e.creeParLibelle) !== null && (
        <p className="fav-bulle-pose">{motAjout(e.creeLe, e.creeParLibelle)}</p>
      )}
      {e.numero !== null && <p className="fav-bulle-texte">N° {e.numero}</p>}
      {e.texte !== null && <TexteTraduit key={e.id} texte={e.texte} traduction={e.traduction} classe="fav-bulle-texte" />}
      {/* 🔴 LA PHRASE QUI JUSTIFIE TOUT LE LOT MONGA-2 : sans la table des étapes, il n'y aurait rien à garder. */}
      {e.source === 'monga' && e.filId === null && <p className="fav-perdu">{motMailDOrigine(e)}</p>}
    </>
  );
}

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) LA FENÊTRE D'UN POINT D'INFORMATION, SOUS LE POINT QU'ON SURVOLE ═══════════════════════════════
 *
 * « Au SURVOL d'un point, sa fenêtre […] s'ouvre centrée horizontalement sur le point, juste EN DESSOUS de la ligne des
 * points, sans jamais recouvrir un autre point. Elle ne capte pas le curseur : on peut balayer les points un par un, la
 * fenêtre suit immédiatement le point survolé. Elle se recentre dans les bords du bloc si le point est près d'un bord. »
 *
 * 🔴 SA PLACE EST CALCULÉE PAR LE MODULE PUR (`fenetreSousLePoint`) : `haut` arrive déjà calculé — sous le plus bas des
 * points, lu au survol —, et le bord gauche se pose ICI, parce qu'il dépend de la largeur de la fenêtre, qui n'existe
 * qu'une fois le texte rendu. C'est fait AVANT que le navigateur ne peigne (`useLayoutEffect`) : on ne la voit jamais
 * ailleurs qu'à sa place. Sa largeur ne dépend pas de sa position (`width:max-content`, bornée par le cadre) : la mesurer
 * puis la déplacer ne la redimensionne pas.
 *
 * ⚠️ L'EFFET N'A PAS DE LISTE DE DÉPENDANCES, ET C'EST VOULU : d'un point à l'autre le texte change, donc la largeur, donc
 * le bord gauche — à chaque rendu. Il ne fait que poser une propriété de style ; il n'écrit aucun état.
 *
 * ⚠️ ELLE SE LIT, ELLE NE SE CLIQUE PAS (`pointer-events:none`, en feuille) : aucun bouton ici. Sa dernière ligne dit où
 * sont les actions — sans elle, il faudrait deviner que le clic épingle (le reproche du 08/10/2026 : « personne ne le
 * savait »).
 */
function FenetreDuPoint({ e, mot, x, haut }: { e: EtapeAAfficher; mot: string; x: number; haut: number }) {
  const lecture = useContext(FriseLectureSeule);
  const moi = usePlaceSousLAncre(x);
  return (
    <div ref={moi} className="fav-flottante" role="tooltip" id={idFenetreDuPoint(e.id)} data-fenetre-du-point={e.id}
      style={{ top: `${haut}px` }}>
      <div className="fav-bulle">
        <ContenuBulle e={e} mot={mot} />
        <p className="fav-bulle-indice" data-indice-epingler="">{lecture ? MOT_EPINGLER_LECTURE : MOT_EPINGLER}</p>
      </div>
    </div>
  );
}

/**
 * LE BORD GAUCHE D'UNE BULLE POSÉE SOUS CE QU'ON SURVOLE — la fenêtre d'un point, la bulle du « i ». Centrée sur l'abscisse
 * `x` (repère du cadre), ramenée dans les bords : le module pur décide, cet effet applique. Il n'a pas de liste de
 * dépendances, et c'est voulu : d'une ancre à l'autre le texte change, donc la largeur, donc le bord gauche. Il ne fait que
 * poser une propriété de style, avant que le navigateur ne peigne ; il n'écrit aucun état.
 */
function usePlaceSousLAncre(x: number) {
  const moi = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = moi.current;
    const cadre = el?.parentElement ?? null;
    if (el === null || cadre === null) return;
    el.style.left = `${gaucheDeLaFenetre(x, el.offsetWidth, cadre.clientWidth)}px`;
  });
  return moi;
}

/**
 * ══ 🔴🔴 (Arno, 10/12/2026, le soir) LA BULLE DU « i », JUSTE SOUS LE PICTO ══════════════════════════════════════════════
 * Le cadre de la bulle : sa place (`haut` lu au survol, le bord gauche par `usePlaceSousLAncre`) et ses deux écoutes de
 * survol, qui annulent sa fermeture. Son contenu — l'origine, « ajoutée le … », le texte — reste écrit par la frise.
 */
function BulleDuPicto({ x, haut, onMouseEnter, onMouseLeave, children }: {
  x: number; haut: number; onMouseEnter: () => void; onMouseLeave: () => void; children: React.ReactNode;
}) {
  const moi = usePlaceSousLAncre(x);
  return (
    <div ref={moi} className="fav-commentaire" style={{ top: `${haut}px` }} role="status" data-bulle-du-picto=""
      onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
      {children}
    </div>
  );
}

/** Ce que la fenêtre de survol dit du clic. En lecture seule (l'Historique), le clic épingle mais n'offre aucun geste d'écriture. */
export const MOT_EPINGLER = 'Cliquez sur le point pour garder cette fenêtre ouverte et agir dessus.';
export const MOT_EPINGLER_LECTURE = 'Cliquez sur le point pour garder cette fenêtre ouverte.';

/** L'identifiant de la fenêtre de survol d'un point : le point la désigne (`aria-describedby`). */
function idFenetreDuPoint(id: number): string { return `fav-fenetre-point-${id}`; }

/**
 * OÙ EST LE POINT, dans le repère du cadre de la frise : l'abscisse de son centre, et l'ordonnée où poser la fenêtre —
 * sous le PLUS BAS des points de la frise (ceux des messages comme ceux des tâches), pour n'en recouvrir aucun. Lu AU
 * SURVOL : la piste défile sous le cadre, et une abscisse lue plus tôt serait fausse dès le premier défilement.
 */
function mesurerSousLePoint(point: HTMLElement | null, frise: HTMLElement | null): { x: number; haut: number } {
  const cadre = frise?.querySelector('.fav-piste-cadre') ?? null;
  if (point === null || cadre === null) return { x: 0, haut: hautDeLaFenetre([]) };
  const rc = cadre.getBoundingClientRect();
  const r = point.getBoundingClientRect();
  const bas = [...cadre.querySelectorAll('.fav-point, .fav-point-tache')].map((p) => p.getBoundingClientRect().bottom - rc.top);
  return { x: r.left + r.width / 2 - rc.left, haut: hautDeLaFenetre(bas) };
}

/**
 * ══ 🔴 LA BULLE : ce qu'un point ou un carré raconte, et ce qu'on peut en faire ═══════════════════════════════
 *
 * Elle sert aux DEUX : un message informatif (point) et une étape (carré). Le contenu est le même — date,
 * auteur, texte, numéro, mail d'origine — et les gestes dépendent de ce qu'on regarde. Deux composants auraient
 * fini par diverger sur la phrase « mail supprimé — étape conservée ».
 */
function BulleDetail({
  e, mot, occupe, question = null, onOuvrirFil, onMontant, onRetirer, onModifier, onFermer, transformation = null,
}: {
  e: EtapeAAfficher; mot: string; occupe: boolean;
  /**
   * ══ 🔴🔴 Arno (26/10/2026, R3) — « TRANSFORMER EN ÉTAPE » DANS LA BULLE DÉPLIÉE ══════════════════════════════════════════════════
   * La liste des cartes du « + » (`cartesPourTransformer`), le geste de correction de la 429 (la correction humaine fait foi, la relève
   * ne l'écrase jamais, journalisée), « Remettre en point d'information » sur une carte qui était un point. `disponible` faux (429
   * absente) : bouton visible, inactif, avec la mention. `null` : bulle de survol ou frise en lecture seule (rien d'ajouté).
   */
  /* 🔴 LOT FRISE-ORDRE, PARTIE B — la grille du « + » (`PanneauTransformerEnEtape`, composant partagé) à la place de la liste de
     liens ; « Clôture » / « Réouverture » ouvrent le parcours de clôture du « + » (`onParcoursBorne`). */
  transformation?: {
    evenementOuvert: boolean; disponible: boolean; onCorriger: (g: GesteCorrection) => void;
    onParcoursBorne: (t: 'cloture' | 'reouverture') => void;
  } | null;
  /**
   * 🔴🔴 LOT ETAT-PAR-LA-FRISE, POINT 2 — LA QUESTION À POSER AVANT DE RETIRER CETTE CARTE, ou `null` quand il
   * n'y a rien à demander. Elle vient du module PUR (`questionAvantRetrait`), calculée sur la suite des bornes
   * de la frise : seule une Clôture qui ferme VRAIMENT l'événement la déclenche.
   */
  question?: string | null;
  onOuvrirFil?: (filId: number) => void;
  onMontant: (id: number, cents: number | null) => void;
  onRetirer: (id: number) => void;
  /** 🔴 LOT ATTENTION-ET-MODIFIER — rouvrir le formulaire, prérempli avec cette étape. */
  onModifier: (e: EtapeAAfficher) => void;
  /**
   * 🔴 LOT FRISE-COMPACTE — « Il se replie dès que l'action est terminée ou annulée (Échap, “Fermer”, clic à
   * côté, validation) » (Arno, point 2). Absent sur la bulle FLOTTANTE : elle ne se ferme pas, elle s'efface
   * quand la souris s'en va.
   */
  onFermer?: () => void;
}) {
  const lectureBulle = useContext(FriseLectureSeule);
  const ouvrable = etapeOuvrable(e) && onOuvrirFil !== undefined;
  /**
   * ⚠️ LA QUESTION SE REFERME DÈS QU'ON CHANGE DE CARTE : sans cela, un « oui » préparé pour une clôture
   * vaudrait pour la carte suivante, qu'on n'a jamais confirmée. Même garde qu'à l'ajout (`setConfirme`).
   *
   * 🔴 ELLE RETIENT L'IDENTIFIANT DE LA CARTE, ET NON UN BOOLÉEN, et c'est ce qui évite un effet : la question
   * n'est posée que pour LA carte dont on vient de cliquer « Retirer ». Changer de carte la referme de
   * lui-même, sans qu'aucun code n'ait à y penser — donc sans le rendu en cascade qu'un `useEffect` qui écrit
   * un état déclenche (règle React de ce dépôt).
   */
  const [demandePour, setDemandePour] = useState<number | null>(null);
  const demande = demandePour === e.id;
  /* 🔴 R3 — la liste des cartes s'ouvre pour CE point seulement (changer de point la referme, sans effet). */
  const [listePour, setListePour] = useState<number | null>(null);
  const estPoint = familleCorrection(e.type) === 'point';
  return (
    <div className="fav-bulle" role="status">
      <ContenuBulle e={e} mot={mot} avecVu />
      <p className="fav-bulle-gestes">
        {ouvrable && (
          <button type="button" className="fav-lien"
            onClick={() => (onOuvrirFil as (f: number) => void)(e.filId as number)}>
            {motMailDOrigine(e)}
          </button>
        )}
        {/**
          * 🔴 MODIFIER ET RETIRER, CÔTE À CÔTE, ET SEULEMENT SUR UNE ÉTAPE MANUELLE (Arno : « Les étapes Monga
          * restent non modifiables »). La garde d'affichage double celle du dépôt, qui refuse en SQL : un bouton
          * qu'on ne devrait pas voir est une invitation à découvrir un refus.
          */}
        {e.source === 'manuelle' && !lectureBulle && (
          <button type="button" className="fav-lien" disabled={occupe} onClick={() => onModifier(e)}>
            Modifier
          </button>
        )}
        {e.source === 'manuelle' && !lectureBulle && (
          <button type="button" className="fav-lien" disabled={occupe}
            onClick={() => { if (question === null) { onRetirer(e.id); return; } setDemandePour(e.id); }}>
            Retirer
          </button>
        )}
        {/* 🔴 R3 — « Transformer en étape » (un point) ; « Remettre en point d'information » (une carte qui était un point). */}
        {transformation !== null && estPoint && (
          <button type="button" className="fav-lien" disabled={occupe || !transformation.disponible}
            aria-expanded={listePour === e.id} onClick={() => setListePour(listePour === e.id ? null : e.id)} data-transformer-en-etape={e.id}
            title={!transformation.disponible ? 'Disponible après la mise à jour de la base (migration 429).' : undefined}>
            Transformer en étape
          </button>
        )}
        {/* 🔴 LOT FRISE-ORDRE, B3 — « Transformer en point d'information » depuis une carte (« … » de la carte). Sur une borne, il
            reste visible et dit pourquoi il ne transforme pas. */}
        {transformation !== null && !estPoint && (
          <BoutonTransformerEnPoint carte={e} occupe={occupe} disponible={transformation.disponible} classe="fav-lien"
            onCorriger={transformation.onCorriger} />
        )}
        {transformation !== null && peutRemettreEnPoint({ ...e, source: e.source }) && (
          <button type="button" className="fav-lien" disabled={occupe || !transformation.disponible}
            onClick={() => transformation.onCorriger({ geste: 'automatique' })} data-remettre-en-point={e.id}>
            Remettre en point d’information
          </button>
        )}
        {/* 🔴 « FERMER » REPLIE LA ZONE (Arno, point 2), au même titre qu'Échap et qu'un clic à côté. */}
        {onFermer !== undefined && (
          <button type="button" className="fav-lien" onClick={onFermer}>Fermer</button>
        )}
      </p>
      {transformation !== null && !transformation.disponible && (
        <p className="fav-perdu" data-transformation-indisponible>Transformer : disponible après la mise à jour de la base (migration 429).</p>
      )}
      {transformation !== null && estPoint && listePour === e.id && transformation.disponible && (
        <PanneauTransformerEnEtape point={e} evenementOuvert={transformation.evenementOuvert} occupe={occupe}
          onCorriger={(g) => { setListePour(null); transformation.onCorriger(g); }}
          onParcoursBorne={(t) => { setListePour(null); transformation.onParcoursBorne(t); }}
          onAnnuler={() => setListePour(null)} />
      )}
      {/**
        * ══ 🔴🔴 LOT ETAT-PAR-LA-FRISE, POINT 2 — « SUPPRIMER CETTE CLÔTURE ROUVRIRA L'ÉVÉNEMENT. » ═════════════
        *
        * ARNO, mot pour mot : « Supprimer la carte Clôture d'un événement clos le ROUVRE, sans carte
        * Réouverture. Confirmation avant suppression : “Supprimer cette clôture rouvrira l'événement.”
        * (Annuler / Supprimer). »
        *
        * 🔴 ELLE NE SE POSE QUE SUR UNE CARTE QUI FERME VRAIMENT, et c'est `questionAvantRetrait` (module pur)
        * qui tranche : une Clôture suivie d'une Réouverture ne ferme rien, et promettre une réouverture là
        * serait une phrase fausse. Les douze autres cartes se retirent comme avant, sans question — une
        * confirmation sur chaque geste s'apprend, et l'on cesse de la lire.
        *
        * 🔴 DANS LA BULLE, ET NON DANS UNE BOÎTE DU NAVIGATEUR : règle de ce dépôt, et même forme que la
        * confirmation d'ajout d'une Clôture (lot CLOTURE-REOUVERTURE). Un `confirm()` bloque la page entière et
        * ne porte pas les mots d'Arno dans la typographie du module.
        */}
      {question !== null && demande && (
        <>
          <p className="fav-confirme" role="alert">{question}</p>
          <p className="fav-bulle-gestes">
            <button type="button" className="fav-lien" onClick={() => setDemandePour(null)}>Annuler</button>
            <button type="button" className="fav-lien" disabled={occupe}
              onClick={() => { setDemandePour(null); onRetirer(e.id); }}>Supprimer</button>
          </p>
        </>
      )}
      {/**
        * 🔴 LE MONTANT SE COMPLÈTE À LA MAIN, Y COMPRIS SUR UNE ÉTAPE MONGA (décision d'Arno du 06/10) :
        * l'audit a mesuré qu'il n'est jamais dans le mail — 2 sur 120, et ce sont des phrases humaines.
        */}
      {e.type === 'devis_recu' && !lectureBulle && (
        <ChampMontant cents={e.montantCents} occupe={occupe} onPoser={(v) => onMontant(e.id, v)} />
      )}
      {e.type === 'devis_recu' && lectureBulle && e.montantCents !== null && (
        <p className="fav-perdu" data-montant-lecture>Montant : {(e.montantCents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}</p>
      )}
    </div>
  );
}

/** Le champ de montant d'un devis. Il part vide dans l'immense majorité des cas — c'est ce que l'audit dit. */
function ChampMontant({
  cents, occupe, onPoser,
}: { cents: number | null; occupe: boolean; onPoser: (cents: number | null) => void }) {
  const [saisie, setSaisie] = useState(cents === null ? '' : String(cents / 100).replace('.', ','));
  return (
    <p className="fav-montant-champ">
      <label className="fav-label" htmlFor="fav-montant">Montant du devis</label>
      <ChampNombre
        id="fav-montant" className="fav-champ" value={saisie}
        placeholder="non renseigné" onChange={(ev) => setSaisie(ev.target.value)}
      />
      <span className="fav-unite">€</span>
      <button
        type="button" className="fav-btn" disabled={occupe}
        onClick={() => {
          const net = saisie.trim().replace(/\s/g, '').replace(',', '.');
          if (net === '') { onPoser(null); return; }
          const v = Number(net);
          if (!Number.isFinite(v) || v < 0) return;
          /* ⚠️ EN CENTIMES, ARRONDIS : un montant en flottant finirait par afficher 885,4999999. */
          onPoser(Math.round(v * 100));
        }}
      >Enregistrer</button>
    </p>
  );
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   ══ 🔴🔴 LOT FRISE-CONSTRUCTIBLE — LA DATE D'OUVERTURE, MODIFIABLE SUR PLACE ═══════════════════════════════════

   Arno, point 1 : « le carré “Ouverture” (date d'ouverture de l'événement, modifiable) ».

   🔴 SUR PLACE, ET NON DANS UN PANNEAU. C'est une seule date, déjà affichée : la rouvrir ailleurs demanderait de
   quitter la frise des yeux pour corriger ce qu'on y lit. Le champ ne s'enregistre qu'au clic sur « Enregistrer »
   — une date qui part à chaque frappe enverrait trois dates fausses avant la bonne.
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

function ChampOuverture({ jour, mot }: { jour: string; mot: string }) {
  /**
   * 🔴🔴 Arno (23/10/2026, option A, accord explicite) — LA DATE D'OUVERTURE EST EN LECTURE SEULE : c'est celle de la création de
   * l'événement. Plus de champ « Date d'ouverture », plus de geste « Corriger la date d'ouverture ». Même rendu que la carte en
   * lecture seule (Historique des événements), sur toutes les frises.
   */
  return (
    <span className="fav-carre-clic fav-carre-clic--borne" data-ouverture-lecture="">
      <span className="fav-titre fav-titre--centree">{mot}</span>
      <span className="fav-date fav-date--centree">{`${jour.slice(8, 10)}/${jour.slice(5, 7)}/${jour.slice(0, 4)}`}</span>
      <span className="fav-sr">date d’ouverture de l’événement : celle de sa création</span>
    </span>
  );
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   ══ 🔴🔴 LOT FRISE-CONSTRUCTIBLE — LE RÉSERVOIR ════════════════════════════════════════════════════════════════

   Arno, point 2 : « un clic sur le “+” ouvre, JUSTE EN DESSOUS de la frise, un réservoir de carrés à contour
   ROUGE, un par type d'étape […] plus un carré LIBRE (titre à saisir). Plus un choix “Simple information”
   (posée en point, pas en carré). Clic sur un carré du réservoir → petit formulaire […] Échap ou “Fermer”
   referme le réservoir. »

   🔴 LES CARTES DU RÉSERVOIR ONT LA FORME DE CELLES DE LA FRISE, en plus petit et en rouge : on voit ce qu'on va
   poser. Une liste déroulante aurait demandé d'imaginer le résultat — et c'est précisément ce que la frise
   constructible cherche à éviter.

   ⚠️ LA LISTE VIENT DU MODULE PUR (`TYPES_RESERVOIR`), jamais réécrite ici : deux listes du même ensemble
   finissent toujours par diverger, et c'est la route qui refuserait silencieusement celle qui a dérivé.
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

function Reservoir({
  onChoisir, onFermer, evenementOuvert, formeDefaut = 'etape',
}: {
  onChoisir: (t: TypeEtape) => void; onFermer: () => void;
  /**
   * ══ 🔴🔴 LOT FRISE-PLUS-INTERCALAIRE, POINT 3 — LA FORME PRÉSÉLECTIONNÉE ═════════════════════════════════
   *
   * ARNO : « Quand “Ajouter une carte” s'ouvre depuis un “+” INTERCALAIRE : la forme est présélectionnée sur
   * “Simple information (point)”. Depuis le grand carré rouge “+” : inchangé. »
   *
   * 🔴 C'EST ICI QUE ÇA SE VOIT, ET NON DANS LE FORMULAIRE. La grille s'ouvre AVANT lui : c'est sa bascule
   * à elle qu'Arno regarde en premier, et c'est elle qui décide quelles cartes sont proposées. Le formulaire
   * la reçoit aussi — pour le cas où l'on y arrive sans passer par la grille —, mais la régler là seulement
   * aurait laissé la grille offrir des carrés quand on vient chercher une note.
   */
  formeDefaut?: 'etape' | 'information';
  /**
   * 🔴🔴 LOT CLOTURE-REOUVERTURE — L'ÉTAT DÉCIDE DE DEUX CARTES, ET DE DEUX SEULEMENT. Arno : « La carte
   * “Clôture” n'est proposée que si l'événement est ouvert. […] La carte “Réouverture” n'est proposée que si
   * l'événement est clos. » C'est `cartesDuReservoir` (module PUR) qui filtre, et la route applique la MÊME
   * fonction à ce qu'elle annonce — une seule règle, deux lecteurs.
   */
  evenementOuvert: boolean;
}) {
  const [forme, setForme] = useState<'etape' | 'information'>(formeDefaut);
  /**
   * ══ 🔴🔴 LOT ETAT-PAR-LA-FRISE, POINT 4 — UN DOSSIER CLOS N'OFFRE QUE « RÉOUVERTURE » ══════════════════════
   *
   * ARNO : « Quand l'événement est clos, la grille “Ajouter une carte” ne propose QUE “Réouverture” : aucune
   * autre carte ne peut être posée après une Clôture. »
   *
   * 🔴 LES DEUX FACES DE LA GRILLE SONT CONCERNÉES : un point « Note » posé après la dernière borne serait
   * aussi hors période qu'un carré. Les deux listes viennent du module pur, et la route applique la même règle.
   *
   * ⚠️ LA BASCULE N'EST PAS RETIRÉE (garde-fou CLAUDE.md) : son second bouton devient INACTIF sur un dossier
   * clos, et la raison est écrite juste en dessous. Un bouton qu'on retire ne s'explique pas.
   */
  return (
    <>
      <p className="fav-ajout-titre">
        Ajouter une carte
        {/* ══ 🔴🔴 LOT FRISE-DATE-VIDE-PAR-DEFAUT — LE LIBELLÉ « — date proposée : JJ/MM/AAAA » EST RETIRÉ ══════
            ARNO, nommément pour CET élément : « plus de “date proposée” pré-remplie, y compris le libellé
            “— date proposée : JJ/MM/AAAA” du bloc “Ajouter une carte” s'il ne sert plus qu'à ça ».
            🔴 IL NE SERVAIT QU'À ÇA, VÉRIFIÉ : son seul contenu était le jour du « + », et ce jour n'est plus
            proposé nulle part — ni dans le champ (vide à l'ouverture), ni sur la carte (aucune date affichée si
            on n'en saisit pas). L'annoncer aurait promis une date que le formulaire ne pose plus. Sa classe CSS
            `.fav-ajout-date` n'avait pas d'autre porteur ; elle part avec lui. */}
      </p>

      <div className="fav-ajout-ligne">
        <span className="fav-label" id="fav-forme">Forme</span>
        <span className="fav-bascule" role="group" aria-labelledby="fav-forme">
          <button type="button" className={`fav-bascule-b${forme === 'etape' ? ' fav-bascule-b--actif' : ''}`}
            aria-pressed={forme === 'etape'} onClick={() => setForme('etape')}>Étape (carré)</button>
          <button type="button" className={`fav-bascule-b${forme === 'information' ? ' fav-bascule-b--actif' : ''}`}
            aria-pressed={forme === 'information'} disabled={!evenementOuvert}
            title={evenementOuvert ? undefined : 'Cet événement est clos : rouvrez-le pour poser une information.'}
            onClick={() => setForme('information')}>Simple information (point)</button>
        </span>
      </div>

      {/* 🔴 LOT ETAT-PAR-LA-FRISE, POINT 4 — LA RAISON EST ÉCRITE, et pas seulement subie : une grille qui se
          réduit à une carte sans rien dire se lit comme une panne. */}
      {!evenementOuvert && (
        <p className="fav-perdu">
          Cet événement est clos : seule une « Réouverture » peut être posée. Elle rend la grille entière.
        </p>
      )}

      {/* 🔴 LOT FRISE-ORDRE, PARTIE B — la grille est un composant PARTAGÉ (`GrilleCartes`) : la transformation d'un point en
          carte rend exactement la même (mêmes cartes, même ordre, même style). Les couleurs de Clôture / Réouverture y vivent. */}
      <GrilleCartes porte="ajout" forme={forme} evenementOuvert={evenementOuvert} onChoisir={onChoisir} />

      <div className="fav-ajout-ligne">
        <button type="button" className="fav-btn" onClick={onFermer}>Fermer</button>
        <span className="fav-unite">ou Échap</span>
      </div>
    </>
  );
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   LE PANNEAU « AJOUTER » — ouvert par une carte du réservoir (Arno)
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

function AjouterEtape({
  evenementId, typeImpose, modifie, jourDefaut, onFermer, onRetour, onFait, onSaisieSale,
  insererApres, formeDefaut = 'etape', plancher = null,
}: {
  evenementId: number; typeImpose: TypeEtape | null;
  /** 🔴 LOT FRISE-ORDRE, A3 — le jour du dernier élément quand la carte se pose au bout ; `null` : aucun plancher (intercalaire, modification). */
  plancher?: string | null;
  /**
   * 🔴 LA DATE PROPOSÉE PAR LE « + » QUI A OUVERT LE RÉSERVOIR (Arno, points 2 et 4) : aujourd'hui pour le gros
   * « + », une date entre les deux voisines pour un intercalaire. Obligatoire, et modifiable.
   */
  jourDefaut: string;
  /** Revenir au réservoir sans tout fermer. Absent quand on MODIFIE : il n'y a pas de réservoir derrière. */
  onRetour?: () => void;
  /**
   * 🔴🔴 LOT ATTENTION-ET-MODIFIER — L'ÉTAPE MANUELLE QU'ON MODIFIE. `null` = on ajoute.
   *
   * Arno : « Il rouvre le MÊME formulaire prérempli (type, date, heure, texte) et passe par la route PATCH
   * existante. » Un second panneau d'édition aurait fini par proposer d'autres types, ou par oublier la bascule
   * « Étape / Simple information ».
   */
  modifie: EtapeAAfficher | null;
  onFermer: () => void;
  /**
   * 🔴 LOT MARQUES-EVENEMENT-EN-COURS — `onFait` PORTE DÉSORMAIS DEUX CHOSES : le message, et le fait que la
   * carte a changé l'ÉTAT de l'événement. Sans le second, la frise ne pourrait pas prévenir la fiche, et la
   * bande orange resterait absente jusqu'à un rechargement à la main.
   */
  onFait: (message: string, etatChange?: boolean) => void;
  /**
   * 🔴 LOT FRISE-PICTOS-PLUS-GRANDS-ET-RECHERCHE-BIEN-ENTIER, POINT 2 — « ce formulaire porte-t-il une saisie
   * non enregistrée ? ». La frise s'en sert pour demander confirmation avant de refermer au crayon.
   *
   * ⚠️ FACULTATIVE : un appelant qui ne propose pas la bascule n'a pas à connaître cette question.
   */
  onSaisieSale?: (sale: boolean) => void;
  /** 🔴 LOT FRISE-PLUS-INTERCALAIRE, POINT 1 — la place que le « + » cliqué demande. Absente ⇒ au bout. */
  insererApres?: number | 'debut';
  /**
   * 🔴 LOT FRISE-PLUS-INTERCALAIRE, POINT 3 — la forme présélectionnée. Arno : « Quand “Ajouter une carte”
   * s'ouvre depuis un “+” INTERCALAIRE : la forme est présélectionnée sur “Simple information (point)”.
   * Depuis le grand carré rouge “+” : inchangé. On peut toujours changer de forme à la main. »
   */
  formeDefaut?: 'etape' | 'information';
}) {
  /**
   * ══ 🔴🔴 LOT FRISE-BULLE-ET-ENREGISTRER — LES VALEURS DE DÉPART SE DÉRIVENT, ELLES NE S'APPLIQUENT PLUS ════
   *
   * ARNO : « Le formulaire de modification doit être pré-rempli avec TOUTES les valeurs actuelles de la carte
   * (forme, type, date, heure, montant, texte, pièce jointe). »
   *
   * 🔴 C'EST LE CŒUR DU CORRECTIF DU POINT 2, ET C'EST UN CHANGEMENT DE NATURE. Le préremplissage était un
   * `useEffect` : un GESTE, qui peut ne pas avoir lieu. Il est maintenant l'état INITIAL, calculé par une
   * fonction pure (`valeursDeLaCarte`) — et l'écran monte un formulaire NEUF par carte (voir la clé React sur
   * `<AjouterEtape>`). Un formulaire ne peut plus exister à moitié rempli : il naît rempli.
   *
   * ⚠️ L'EFFET RESTE, ET IL A ENCORE UN RÔLE : après un enregistrement, la frise est relue et la carte revient
   * avec de nouvelles valeurs sous le MÊME identifiant. La clé ne change pas, donc le composant ne remonte pas.
   * Il ne porte plus la charge du premier remplissage, seulement celle de suivre la donnée.
   */
  const depart = valeursDeLaCarte(modifie, jourDefaut, typeImpose ?? 'autre');
  /**
   * 🔴 LOT FRISE-PLUS-INTERCALAIRE, POINT 3 — LA FORME PRÉSÉLECTIONNÉE, POUR UNE CARTE NEUVE SEULEMENT.
   *
   * ⚠️ UNE MODIFICATION GARDE LA FORME DE SA CARTE : `valeursDeLaCarte` la lit de l'étape elle-même, et un
   * carré rouvert pour correction ne doit pas se changer en point parce qu'on a cliqué un « + » auparavant.
   */
  /* 🔴🔴 (Arno, 13/12/2026, « Échange téléphonique ») UNE CARTE CHOISIE DANS LA GRILLE NAÎT DANS SA FORME (`depart.forme`, la règle de
     `estRepere`). Partir de la forme du « + » cliqué (« Étape » pour le gros « + » rouge) laissait l'effet « changer de forme change le type »
     remplacer, au premier rendu, un point absent du réservoir par la première information : choisir « Contact injoignable » (ou « Échange
     téléphonique ») après avoir basculé sur « Simple information » ouvrait « Ajouter — Note » — constaté en recette le 13/12/2026. */
  const [forme, setForme] = useState<'etape' | 'information'>(
    modifie === null && typeImpose === null ? formeDefaut : depart.forme);
  const [type, setType] = useState<TypeEtape>(depart.type);
  /* 🔴 « date (obligatoire, aujourd'hui par défaut) » — ou la date proposée par un « + » intercalaire (Arno). */
  const [jour, setJour] = useState(depart.jour);
  const [heure, setHeure] = useState(depart.heure);
  const [texte, setTexte] = useState(depart.texte);
  const [titre, setTitre] = useState(depart.titre);
  const [montant, setMontant] = useState(depart.montant);
  const [piece, setPiece] = useState(depart.piece);
  const [occupe, setOccupe] = useState(false);

  /**
   * ══ 🔴🔴 LOT FRISE-PICTOS-PLUS-GRANDS-ET-RECHERCHE-BIEN-ENTIER, POINT 2 — « JAMAIS DE PERTE SILENCIEUSE » ══
   *
   * ARNO : « Si des modifications non enregistrées sont en cours au moment de refermer : petite confirmation
   * “Abandonner les modifications ?” (Oui / Non) — jamais de perte silencieuse. »
   *
   * 🔴 LE FORMULAIRE EST LE SEUL À SAVOIR S'IL EST SALE, et c'est pour cela qu'il le DIT au lieu qu'on le lui
   * demande. Ses huit valeurs vivent ici ; la frise, qui porte le crayon, ne les voit pas. Une référence
   * partagée pour aller les lire de l'extérieur aurait été refusée par le compilateur React — et elle aurait
   * surtout mis la règle à deux endroits.
   *
   * ⚠️ LA COMPARAISON EST FAITE AVEC LES VALEURS DE DÉPART (`valeursDeLaCarte`, module pur), donc remettre un
   * champ à sa valeur d'origine REND la carte propre : on ne demande pas de confirmer l'abandon de rien.
   */
  const sale = forme !== depart.forme || type !== depart.type || jour !== depart.jour
    || heure !== depart.heure || texte !== depart.texte || titre !== depart.titre
    || montant !== depart.montant || piece !== depart.piece;
  useEffect(() => { onSaisieSale?.(sale); }, [sale, onSaisieSale]);

  useEffect(() => {
    if (typeImpose !== null) { setType(typeImpose); setForme(estRepere(typeImpose) ? 'information' : 'etape'); }
  }, [typeImpose]);

  /**
   * 🔴 LE PRÉREMPLISSAGE, UNE SEULE FOIS PAR ÉTAPE OUVERTE. Il ne dépend que de l'identifiant : sans cela,
   * chaque frappe dans le champ « texte » redéclencherait l'effet et réécrirait ce qu'on vient de taper.
   *
   * 🔴🔴 IL N'EST PLUS LE SEUL CHEMIN (lot FRISE-BULLE-ET-ENREGISTRER) : les valeurs de départ viennent
   * maintenant de `valeursDeLaCarte`, à la construction. Cet effet ne sert plus qu'au cas où la MÊME carte
   * revient avec d'autres valeurs — après un enregistrement suivi d'une relecture — sans que le composant soit
   * remonté. Il appelle donc EXACTEMENT la même fonction pure : deux préremplissages écrits séparément auraient
   * fini par diverger, et c'est le genre d'écart qui ne se voit que sur un champ, un jour, chez quelqu'un.
   *
   * ⚠️ `survenuLe` SE DÉCOUPE, il ne passe pas par un `Date` : le fuseau du lecteur ne doit pas décaler le jour
   * d'un rendez-vous. Même règle que dans `frise.ts`, et c'est `valeursDeLaCarte` qui la tient.
   */
  useEffect(() => {
    if (modifie === null) return;
    const v = valeursDeLaCarte(modifie, jourDefaut, modifie.type);
    setForme(v.forme); setType(v.type); setJour(v.jour); setHeure(v.heure);
    setTexte(v.texte); setTitre(v.titre); setMontant(v.montant); setPiece(v.piece);
  }, [modifie?.id]);

  /**
   * La liste offerte au choix du type. Le réservoir pour une étape, les informations pour un point.
   *
   * 🔴 LE TYPE DE L'ÉTAPE QU'ON MODIFIE Y EST TOUJOURS AJOUTÉ, ET C'EST UNE GARDE, PAS UN CONFORT. `ouverture`
   * n'est pas dans le réservoir (la frise porte sa propre carte d'ouverture), mais des étapes d'ouverture
   * MANUELLES existent en base depuis le lot MONGA-2. Sans cet ajout, rouvrir l'une d'elles pour corriger son
   * texte aurait changé son TYPE en silence — une correction qui casse ce qu'elle corrige.
   */
  const listeTypes: readonly TypeEtape[] = (() => {
    const base = forme === 'etape' ? TYPES_RESERVOIR : TYPES_INFORMATION;
    const sien = modifie?.type;
    return sien !== undefined && !base.includes(sien) ? [sien, ...base] : base;
  })();

  /* ⚠️ CHANGER DE FORME CHANGE LE TYPE s'il ne convient plus : sinon on poserait une « Clôture » en point. */
  useEffect(() => {
    if (!listeTypes.includes(type)) setType(listeTypes[0]);
  }, [listeTypes, type]);

  /**
   * 🔴 LE MONTANT, EN CENTIMES ET ARRONDI. Un montant en flottant finirait par afficher 885,4999999.
   * `undefined` = saisie illisible : on ne l'envoie pas, plutôt que d'envoyer zéro.
   */
  const montantEnCents = (): number | null | undefined => {
    const net = montant.trim().replace(/\s/g, '').replace(',', '.');
    if (net === '') return null;
    const v = Number(net);
    return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : undefined;
  };

  /**
   * ══ 🔴🔴 LOT FRISE-BULLE-ET-ENREGISTRER, POINT 2 — LE REFUS A UNE PHRASE, TOUJOURS ════════════════════════
   *
   * ARNO : « Si une règle bloque l'enregistrement (champ requis, format), un message clair s'affiche à côté du
   * bouton au lieu d'un bouton grisé muet. »
   *
   * 🔴🔴 C'EST EXACTEMENT LE DÉFAUT QU'IL A VU. Le bouton se désactivait sur TROIS conditions —
   * `occupe || jour === '' || titreManquant || montantFaux` — dont DEUX seulement écrivaient leur raison.
   * La troisième, `jour === ''`, n'en avait aucune : un bouton gris, et pas un mot pour dire qu'il manque une
   * date. Un refus muet se lit comme une panne, et l'on cherche la panne là où il n'y en a pas.
   *
   * 🔴 LA RÈGLE ET SA PHRASE VIENNENT DONC DU MÊME ENDROIT (`refusDEnregistrement`, module pur) : il ne peut
   * plus exister de refus sans phrase, parce qu'il n'y a plus qu'une seule fonction pour dire les deux.
   */
  const refus = refusDEnregistrement({
    jour, type, titre, montantLisible: montantEnCents() !== undefined,
    /* 🔴 LOT FRISE-ORDRE, A3 — à l'ajout seulement : une modification garde sa date, et sa place. */
    plancher: modifie === null ? plancher : null,
  });
  /**
   * 🔴🔴 LOT FRISE-DATE-OBLIGATOIRE-RENDEZ-VOUS — « dès l'ouverture », et jusqu'à la saisie.
   *
   * 🔴 L'ÉTAT SE DÉDUIT, IL NE SE MÉMORISE PAS : un drapeau « on a déjà cliqué Valider » aurait fait attendre
   * un premier refus avant de montrer le cercle, alors qu'Arno le veut dès l'ouverture. Et il disparaît tout
   * seul à la première date saisie, sans qu'aucune ligne n'ait à l'éteindre.
   */
  const dateManquante = estCarteRendezVous(type) && jour === '';

  /**
   * ══ 🔴🔴 LOT FRISE-DATE-OBLIGATOIRE-RENDEZ-VOUS — « SI ON CHANGE LE TYPE, LA RÈGLE SUIT » (Arno) ═══════════
   *
   * Deux sens, et ils ne sont pas symétriques par hasard :
   *   · vers un RENDEZ-VOUS → la date proposée s'efface, pour qu'on ne valide pas le jour du « + » sans le
   *     lire. Mais SEULEMENT si elle n'a pas été touchée (elle vaut encore le défaut) : une date qu'on vient
   *     de saisir ne se jette pas parce qu'on a corrigé le type juste après ;
   *   · depuis un RENDEZ-VOUS, champ laissé vide → la date proposée revient, puisqu'elle redevient utile.
   *
   * ⚠️ EN MODIFICATION, ON NE TOUCHE À RIEN : la carte a sa date, et c'est elle qui fait foi. L'effacer parce
   * qu'on a ouvert le menu du type serait perdre une donnée saisie — et une carte de rendez-vous existante ne
   * peut de toute façon pas être vidée (le refus la retient).
   */
  /* ══ 🔴🔴 LOT FRISE-DATE-VIDE-PAR-DEFAUT — LES DEUX SENS CI-DESSUS N'ONT PLUS D'OBJET ═══════════════════════
     Ils géraient une date PROPOSÉE : l'effacer en allant vers un rendez-vous, la rendre en le quittant. Il n'y
     en a plus (Arno : Date ET Heure vides à l'ouverture, pour toutes les cartes). Le champ garde donc ce que la
     personne y a mis, quel que soit le type — et c'est la seule chose qu'il doit garder. La règle du rendez-vous
     suit toujours le type : le cercle et le refus se DÉDUISENT de `type` et `jour` (`dateManquante`, `refus`). */
  const changerDeType = (suivant: TypeEtape): void => { setType(suivant); };
  /**
   * 🔴 LE JOUR DE REPLI d'une carte validée sans date — celui qui la RANGE, jamais celui qu'elle affiche.
   * À l'ajout : le jour du « + » (`jourDefaut`). En MODIFICATION : le jour que la carte porte déjà, pour
   * qu'enregistrer une carte sans date ne la déplace pas au jour où on l'a rouverte (« aucune date réécrite »).
   */
  const jourRepli = modifie === null ? jourDefaut : (modifie.survenuLe.slice(0, 10) || jourDefaut);

  /**
   * ══ 🔴🔴 LOT CLOTURE-REOUVERTURE — LA CONFIRMATION, AVANT DE POSER ═════════════════════════════════════════
   *
   * ARNO : « Confirmation avant de poser la carte Clôture : “Clôturer cet événement ? Le bien n'aura plus
   * d'événement ouvert.” avec Annuler / Clôturer. » Et la symétrique pour la réouverture.
   *
   * 🔴 DANS LE PANNEAU, ET NON DANS UNE BOÎTE DU NAVIGATEUR. Un `confirm()` bloque la page entière, ne se lit
   * pas au clavier comme le reste, et ne porte pas les mots d'Arno dans la typographie du module. C'est aussi
   * la règle de ce dépôt : aucune boîte modale du navigateur.
   *
   * 🔴 ELLE N'EST DEMANDÉE QUE SI LA CARTE CHANGE L'ÉTAT DU DOSSIER (`confirmationCarte` rend `null` pour les
   * douze autres) : une confirmation sur chaque carte s'apprend, et l'on cesse de la lire — c'est précisément
   * ce qui la rendrait inutile le jour où elle compte.
   *
   * ⚠️ ELLE NE S'APPLIQUE PAS À UNE MODIFICATION : corriger la date d'une Clôture déjà posée ne referme rien,
   * l'état a changé le jour où la carte a été posée. `modifie === null` borne donc la question à l'AJOUT.
   */
  /* 🔴 Arno (23/10/2026) — SAUF si la modification CHANGE LE TYPE en Clôture (ou en Réouverture) : c'est alors un passage à la
     clôture comme un autre, et la même modale le précède. */
  const demande = modifie === null || modifie.type !== type ? confirmationCarte(type) : null;
  const [confirme, setConfirme] = useState(false);
  /* ⚠️ CHANGER DE TYPE REDEMANDE : sans cela, une confirmation donnée pour une Clôture vaudrait pour la carte
     suivante, qu'on n'a jamais confirmée. */
  useEffect(() => { setConfirme(false); }, [type]);

  const envoyer = async (): Promise<void> => {
    if (occupe || refus !== null) return;
    if (demande !== null && !confirme) { setConfirme(true); return; }
    setOccupe(true);
    try {
      /**
       * 🔴 LA MÊME SAISIE, DEUX PORTES — et ce sont les portes QUI EXISTAIENT DÉJÀ (Arno : « passe par la route
       * PATCH existante »). Rien de neuf côté serveur : `POST …/frise` ajoute, `PATCH …/etapes/[id]` modifie, et
       * c'est le `WHERE source = 'manuelle'` du dépôt qui refuse une étape Monga — pas cet écran.
       */
      const corps = {
        type,
        /* 🔴 LOT FRISE-DATE-OBLIGATOIRE-RENDEZ-VOUS — une date laissée vide (carte ordinaire) se range au jour
           du « + » d'où le bloc s'est ouvert. Une carte de rendez-vous n'arrive jamais ici sans date : le refus
           l'a arrêtée avant. */
        survenuLe: heure === '' ? jourAEnregistrer(jour, jourRepli) : `${jourAEnregistrer(jour, jourRepli)}T${heure}`,
        heureConnue: heure !== '',
        /* 🔴🔴 LOT FRISE-DATE-VIDE-PAR-DEFAUT — LE JOUR A-T-IL ÉTÉ SAISI ? `false` = le jour envoyé n'est que le
           repli : il range la carte, et son carré n'affiche aucune date (migration 323). */
        jourConnu: jour !== '',
        texte: texte.trim() === '' ? null : texte.trim(),
        /* ⚠️ LE TITRE N'EST GARDÉ QUE SUR UNE CARTE LIBRE — la route le vérifie aussi, et pour la même raison :
           ailleurs, le mot de la carte vient du TYPE, écrit une seule fois dans `motEtape`. */
        titre: type === 'autre' ? titre.trim() : null,
        /* 🔴 LE MONTANT EST DANS LE FORMULAIRE (Arno, point 2 : « montant pour un devis »). Il ne s'y affiche que
           pour un devis, mais il part toujours : l'omettre à la modification EFFACERAIT celui qui est saisi. */
        montantCents: montantEnCents() ?? null,
      };
      const res = modifie === null
        ? await fetch(`/api/admin/gestion/evenements/${evenementId}/frise`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...corps, pieceNom: piece.trim() === '' ? null : piece.trim(),
            /* 🔴 POINT 1 — la place voyage avec la carte. Absente, la route pose au bout : c'est le défaut. */
            insererApres,
          }),
        })
        : await fetch(`/api/admin/gestion/etapes/${modifie.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          /* 🔴 LA PIÈCE PART AUSSI À LA MODIFICATION, comme à l'ajout : même corps, deux portes. L'omettre
             aurait EFFACÉ l'intitulé existant, la route lisant une absence comme un `null`. */
          body: JSON.stringify({
            ...corps, geste: 'modifier', pieceNom: piece.trim() === '' ? null : piece.trim(),
          }),
        });
      const d = (await res.json().catch(() => ({}))) as {
        etat?: string; message?: string; erreur?: string;
        /* 🔴 LA ROUTE DIT LE FAIT, et l'écran ne relit pas une phrase pour le deviner. */
        etatEvenement?: 'traite' | 'en_cours' | null;
      };
      const defaut = modifie === null ? 'Étape ajoutée.' : 'Étape modifiée.';
      onFait(
        d.etat === 'ok' ? (d.message ?? defaut) : (d.erreur ?? 'Enregistrement impossible.'),
        d.etat === 'ok' && (d.etatEvenement === 'traite' || d.etatEvenement === 'en_cours'),
      );
    } catch {
      onFait('Enregistrement impossible : le serveur n’a pas répondu.');
    } finally {
      setOccupe(false);
    }
  };

  return (
    <>
      <p className="fav-ajout-titre">
        {modifie === null ? `Ajouter — ${motEtape(type)}` : `Modifier — ${motEtape(type)}`}
      </p>

      {/**
        * 🔴 LA FORME SE CHOISIT AU RÉSERVOIR À L'AJOUT, et reste ici pour la MODIFICATION : une carte posée par
        * erreur en étape doit pouvoir devenir une information sans être retirée puis reposée (c'est une
        * possibilité du lot ATTENTION-ET-MODIFIER, et on ne retire rien).
        */}
      {modifie !== null && (
        <div className="fav-ajout-ligne">
          <span className="fav-label" id="fav-forme-m">Forme</span>
          <span className="fav-bascule" role="group" aria-labelledby="fav-forme-m">
            <button type="button" className={`fav-bascule-b${forme === 'etape' ? ' fav-bascule-b--actif' : ''}`}
              aria-pressed={forme === 'etape'} onClick={() => setForme('etape')}>Étape (carré)</button>
            <button type="button"
              className={`fav-bascule-b${forme === 'information' ? ' fav-bascule-b--actif' : ''}`}
              aria-pressed={forme === 'information'}
              onClick={() => setForme('information')}>Simple information (point)</button>
          </span>
        </div>
      )}

      <div className="fav-ajout-ligne">
        <label className="fav-label" htmlFor="fav-type">Type</label>
        <select id="fav-type" className="fav-champ" value={type}
          onChange={(e) => changerDeType(e.target.value as TypeEtape)}>
          {listeTypes.map((t) => <option key={t} value={t}>{motEtape(t)}</option>)}
        </select>
      </div>

      {/* 🔴 LE TITRE D'UNE CARTE LIBRE (Arno : « un carré LIBRE (titre à saisir) »), et lui seul le porte. */}
      {type === 'autre' && (
        <div className="fav-ajout-ligne">
          <label className="fav-label" htmlFor="fav-titre">Titre</label>
          <input id="fav-titre" className="fav-champ fav-champ--texte" value={titre} maxLength={80}
            placeholder="ce que raconte cette carte" onChange={(e) => setTitre(e.target.value)} />
        </div>
      )}

      {/**
        * ══ 🔴🔴 LOT FRISE-ORDRE-POSE-ET-GLISSER, POINT 5 — PAS DE DATE À SAISIR SUR UNE BORNE ═══════════════
        *
        * ARNO : « Aucune date saisissable à la main pour ces cartes : la date inscrite dans la carte est celle
        * du jour de leur pose, fixée automatiquement. Dans “Ajouter une carte”, quand on choisit Clôture, le
        * champ date NE S'APPLIQUE PAS (Arno a donné son accord explicite pour CE champ, pour CES cartes
        * uniquement). »
        *
        * 🔴 C'EST LE SEUL ÉLÉMENT QUE CE LOT RETIRE DE L'ÉCRAN, et l'accord porte sur lui, nommément. Le reste
        * du formulaire — type, titre, montant, texte, pièce jointe — est intact, pour toutes les cartes.
        *
        * 🔴 ET LA PHRASE REMPLACE LE CHAMP, elle ne le laisse pas disparaître en silence : un formulaire qui
        * perd une ligne sans rien dire se lit comme une panne. Elle annonce la date qui sera inscrite.
        *
        * ⚠️ LE SERVEUR L'IMPOSE DE TOUTE FAÇON (route de la frise) : ce qui est envoyé dans `survenuLe` est
        * ignoré pour ces trois types. L'écran ne fait qu'éviter de poser une question dont la réponse ne
        * servira pas.
        */}
      {dateAuCentre(type) ? (
        <p className="fav-perdu" aria-live="polite">
          {modifie === null
            ? `Date fixée automatiquement au jour de la pose — ${jourFrCourt(aujourdhuiLocal())}.`
            : 'La date de cette carte n’est pas modifiable : elle est celle du jour de sa pose.'}
        </p>
      ) : (
        /* ══ 🔴🔴 LOT FRISE-DATE-OBLIGATOIRE-RENDEZ-VOUS — LA DATE D'UN RENDEZ-VOUS SE VOIT MANQUER ═════════
            ARNO : « le champ Date est cerclé de ROUGE dès l'ouverture, avec la mention “Date du rendez-vous
            obligatoire” […] Dès qu'une date est saisie, le cercle rouge disparaît. »
            🔴 LE CERCLE **ET** LE MOT, jamais l'un sans l'autre : une couleur seule ne dit rien à qui ne la
            voit pas, et `aria-invalid` + la mention liée par `aria-describedby` la disent au lecteur d'écran.
            ⚠️ L'HEURE RESTE FACULTATIVE, sur un rendez-vous comme ailleurs (Arno) : on sait souvent le jour
            avant l'heure, et refuser la carte pour cela ferait perdre l'information qu'on a. */
        <div className="fav-ajout-ligne">
          <label className="fav-label" htmlFor="fav-jour">Date</label>
          <input id="fav-jour" type="date"
            className={`fav-champ${dateManquante ? ' fav-champ--exige' : ''}`}
            value={jour} required aria-invalid={dateManquante}
            aria-describedby={dateManquante ? 'fav-jour-exige' : undefined}
            onChange={(e) => setJour(e.target.value)} />
          <label className="fav-label" htmlFor="fav-heure">Heure</label>
          {/* 🔴🔴 (Arno, 13/12/2026) le champ heure commun, avec « Maintenant » (l'heure de Paris, et la date du jour si « Date » est vide) */}
          <ChampHeure id="fav-heure" className="fav-champ" valeur={heure} onChange={setHeure} date={jour} onDate={setJour} />
          {dateManquante && (
            <span id="fav-jour-exige" className="fav-exige" role="note">{MENTION_DATE_RDV}</span>
          )}
        </div>
      )}

      {/**
        * 🔴 LE MONTANT, « pour un devis » (Arno, point 2). Offert sur les trois cartes de devis : un devis refusé
        * et un devis accepté portent un montant autant que celui qu'on reçoit — et c'est souvent le montant qui
        * explique le refus.
        */}
      {(type === 'devis_recu' || type === 'devis_refuse' || type === 'devis_accepte') && (
        <div className="fav-ajout-ligne">
          <label className="fav-label" htmlFor="fav-montant-ajout">Montant</label>
          <ChampNombre id="fav-montant-ajout" className="fav-champ" value={montant}
            placeholder="non renseigné" onChange={(e) => setMontant(e.target.value)} />
          <span className="fav-unite">€</span>
        </div>
      )}

      <div className="fav-ajout-ligne">
        <label className="fav-label" htmlFor="fav-texte">Texte</label>
        <textarea id="fav-texte" className="fav-champ fav-champ--texte" rows={2} value={texte}
          onChange={(e) => setTexte(e.target.value)} />
      </div>

      {/**
        * ══ 🔴🔴 LOT FRISE-BULLE-ET-ENREGISTRER — LA PIÈCE JOINTE EST OFFERTE À LA MODIFICATION AUSSI ════════
        *
        * ARNO : « pré-rempli avec TOUTES les valeurs actuelles de la carte (forme, type, date, heure, montant,
        * texte, pièce jointe) ».
        *
        * 🔴 CE QUE DISAIT CE COMMENTAIRE, ET POURQUOI IL A CESSÉ D'ÊTRE VRAI : « LA PIÈCE NE SE MODIFIE PAS
        * ICI : `modifierEtapeManuelle` ne la touche pas, et un champ qui ne s'enregistre pas est pire qu'un
        * champ absent. » Le raisonnement était juste, et c'est la PRÉMISSE qui a changé : le dépôt écrit
        * désormais `piece_nom` à la modification, et la route le lui passe. Le champ s'enregistre, donc il
        * s'affiche — l'inverse aurait été de montrer un champ menteur.
        */}
      <div className="fav-ajout-ligne">
        <label className="fav-label" htmlFor="fav-piece">Pièce jointe</label>
        {/* ⚠️ LE NOM DE LA PIÈCE, PAS LE FICHIER : le dépôt range les pièces par le Drive (lot FENETRE-DRIVE-UNIQUE),
            et ouvrir ici un second chemin de dépôt aurait fait deux endroits où un fichier peut vivre. */}
        <input id="fav-piece" className="fav-champ" value={piece} placeholder="nom du document (facultatif)"
          onChange={(e) => setPiece(e.target.value)} />
      </div>

      {/**
        * ⚠️ LE REFUS SE DIT AVANT LE CLIC, pas après : un bouton éteint sans raison écrite se lit comme une
        * panne. Il valait deux lignes conditionnelles — une par règle — et c'est précisément ainsi qu'une
        * troisième règle (la date manquante) a pu exister sans la sienne. Une seule ligne, nourrie par la
        * fonction qui décide : on ne peut plus en oublier une.
        *
        * ⚠️ `role="status"` ET NON `alert` : la phrase apparaît pendant qu'on saisit, et une alerte
        * interromprait la lecture d'écran à chaque frappe.
        */}
      {refus !== null && <p className="fav-perdu" role="status">{refus}</p>}

      {/* 🔴 LA QUESTION D'ARNO, MOT POUR MOT, et elle dit la CONSÉQUENCE SUR LE BIEN — pas le nom du bouton.
          Arno (23/10/2026) : dans une MODALE, style habituel de Location / Gestion — Annuler / Clôturer. */}
      {demande !== null && confirme && (
        <ModaleIssue sorte="attention" titre={demande.titre} onFermer={() => setConfirme(false)} notes={[demande.question]}
          actions={[
            { libelle: 'Annuler', onClick: () => setConfirme(false), repere: 'annuler-carte-borne' },
            { libelle: occupe ? 'Enregistrement…' : demande.valider, onClick: () => { void envoyer(); }, principal: true, repere: 'confirmer-carte-borne' },
          ]} />
      )}

      <div className="fav-ajout-ligne">
        <button type="button" className="fav-btn fav-btn--fort"
          disabled={occupe || refus !== null}
          onClick={() => void envoyer()}>
          {modifie === null ? 'Valider' : 'Enregistrer'}
        </button>
        {onRetour !== undefined && (
          <button type="button" className="fav-btn" onClick={onRetour}>Choisir une autre carte</button>
        )}
        <button type="button" className="fav-btn" onClick={onFermer}>Fermer</button>
      </div>
    </>
  );
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   LA FEUILLE
   ⚠️ JETONS `--color-svv-*` UNIQUEMENT : aucune couleur en dur, Clair et Sombre suivent d'eux-memes. Le garde
      de feuille du depot refuse un hexadecimal ou un rgba() ici, commentaire compris.
   ⚠️ AUCUN ACCENT GRAVE DANS CES COMMENTAIRES : ils vivent dans un litteral gabarit.
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   ══ 🔴🔴 LOT FRISES-REPARATION — LE PREFIXE EST `fav-`, ET PLUS JAMAIS `frs-` ══════════════════════════════════

   🔴 LE DEFAUT QUE CELA REPARE, MESURE A L'ECRAN (06/10/2026, fiche lot-237). Cette feuille employait le prefixe
   `frs-`, celui de la frise des MAILS (FriseDuBien, lots 17-18). Les deux frises coexistent sur la fiche d'un
   bien — le bloc « Evenements » au-dessus du moteur Historique — et TROIS selecteurs entraient en collision :
   `.frs`, `.frs-piste` et `.frs-fleche`.

   MESURE SUR LA FRISE DES MAILS, lot-237 (un evenement, donc cette feuille injectee) :
     · sa piste passait de 88 px a **132 px** (min-height, padding 10/30, display:flex, overflow-x:auto — tout
       venu d'ici) ;
     · la zone orange d'evenement gardait ses 62 px : elle ne couvrait plus que **47 %** de la hauteur haute ;
     · les traits de mails commencaient a **54 px sur 132**, soit a mi-hauteur, le haut vide ;
     · les reperes d'entree/sortie gardaient 62 px sur 132 : leur trait paraissait COUPE ;
     · la fleche passait en **z-index 6** (contre 2) et a `top:50%` d'une boite de 132 : elle se posait SUR les
       traits et les masquait.

   🔴 ET LA PREUVE PAR LE TEMOIN : sur lot-146, qui n'a AUCUN evenement, le bloc « Evenements » ne rend rien,
   cette feuille n'est pas injectee — et la frise des mails mesurait 88 px, traits a 10 px, reperes a 62 px.
   Parfaitement saine. C'est la coexistence qui cassait, pas la frise.

   ⚠️ LA FRISE DES MAILS EST LA PLUS ANCIENNE : c'est au nouveau venu de ceder le prefixe. Une epreuve interdit
   desormais toute intersection entre les deux feuilles.
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
const CSS_FRISE_AVANCEMENT = `
.fav-ouvert-par{margin:4px 0 0;max-width:150px;font-size:.72rem;line-height:1.35;font-weight:700;color:var(--color-svv-ink);text-align:center;overflow-wrap:anywhere}
.fav{margin:0}
/* (Arno, 10/12/2026) En tete de chaque frise : « Cree par Prenom NOM le JJ/MM/AAAA a HHhMM ». Discrete, sur une ligne
   qui se replie ; elle ne defile pas avec la piste. */
.fav-cree-par{margin:0 0 6px;font-size:.78rem;line-height:1.35;color:var(--color-svv-muted);overflow-wrap:anywhere}

/* Le cadre porte les fleches ; la piste defile sous elles. */
.fav-piste-cadre{position:relative}
/* ══ 🔴🔴 LE BAS RESERVE AUX BULLES — DEFAUT MESURE A L'ECRAN LE 06/10/2026 ══════════════════════════════════
   En CSS, overflow-x:auto force l'autre axe a auto : overflow-y:visible ne tient pas, et la piste devient
   un conteneur de defilement VERTICAL aussi. Mesure : une bulle ouverte depassait de 132 px et se trouvait
   COUPEE — son texte, c'est-a-dire tout son interet, etait illisible.
   On reserve donc la hauteur d'une bulle sous la rangee. La bulle vit dans la piste (elle suit son point quand
   on defile, ce qui est juste) et ne depasse plus. */
/* ⚠️ LE BAS RESERVE A LA BARRE DE DEFILEMENT. Mesure a l'ecran : avec 14 px, le bas des carres (et leurs
   boutons ✓ / ✕) passait SOUS la barre de defilement horizontale et se faisait rogner de 14 px. La barre
   occupe la place, il faut la lui donner. */
/* ⚠️ UNE HAUTEUR MINIMALE EXPLICITE, ET ELLE EST NECESSAIRE. Mesure a l'ecran : la piste se rendait a 88 px
   alors que son contenu en demande 132 (10 de marge haute + 92 de carre + 30 pour la barre de defilement), et
   le bas des carres — avec leurs boutons ✓ / ✕ — se faisait rogner de 14 px. Aucun ancetre ne la contraignait :
   c'est le conteneur de defilement lui-meme qui ne prend pas la hauteur de ses enfants. On la lui donne.
   132 = 10 + 92 (la hauteur d'un carre, cf. .fav-carre) + 30. */
/* ══ 🔴🔴 CE QUI A ETE RETIRE ICI, ET POURQUOI : « scroll-behavior:smooth » ══════════════════════════════════════
   Mesure sur lot-237 (82 px de defilement disponible) : AVEC cette propriete, CHAQUE geste rendait 0 —
   molette 0, Maj+molette 0, trackpad 0, et jusqu'a « scrollLeft = 9999 » qui rendait 0 apres 600 ms.
   Explication : « smooth » transforme TOUTE affectation de scrollLeft en animation, et une animation est
   annulee par l'affectation suivante ; un geste continu, qui pose scrollLeft a chaque image, se bat donc
   contre lui-meme. Avec « auto », les memes gestes rendent 82 — le maximum.
   La douceur n'est pas perdue : elle est posee en JavaScript sur les FLECHES seules (COMPORTEMENT_SAUT), qui
   sont un saut voulu et unique. Voir lib/gestion/defilementFrise.ts.
   ⚠️ NE PAS LA REMETTRE ICI : posee en feuille, elle s'applique a tout, y compris au continu.
   ⚠️ overscroll-behavior-x: contain — arriver au bout de la frise ne doit pas emporter la page en arriere
   (geste de retour du trackpad). Meme regle que la frise des mails. */
/* ⚠️ position:relative DEPUIS LE LOT FRISE-POIGNEE-DE-SAISIE : le repere de depot (.fav-repere) se pose en
   absolu dans le repere du CONTENU de la piste, celui qui defile. Rien d'autre ne s'en trouve change — les
   enfants etaient deja tous dans le flux.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.fav-piste{position:relative;list-style:none;margin:0;padding:10px 2px 30px;min-height:132px;box-sizing:border-box;
  display:flex;align-items:flex-start;
  gap:0;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin}
/* ══ 🔴🔴 LOT FRISE-COMPACTE, POINT 4 — LE GRAND CADRE ROUGE, DIAGNOSTIQUE ET REMPLACE ════════════════════════
   CE QUE C'ETAIT : un CONTOUR DE FOCUS CLAVIER, et non un etat « selectionne ». La regle valait
   « outline:2px solid var(--color-svv-red); outline-offset:-2px », posee au lot FRISES-REPARATION (B) en meme
   temps que le tabIndex 0 qui rend la rangee atteignable aux fleches ← → du clavier.
   POURQUOI ELLE CREVAIT L'ECRAN : c'est le traitement de focus des PETITS BOUTONS de l'application, applique a
   une REGION de 1074 x 132 px. Mesure sur lot-237. Le meme defaut existait sur la frise des mails
   (.frs-cadre), pour la meme raison et depuis le meme lot.
   CE QUI LE REMPLACE : un lisere rouge de 3 px sur le bord gauche, pose en ombre interne — l'accent deja
   employe par .fav-bulle dans cette meme feuille (et par .fav-proposition jusqu'au lot CLOTURE-REOUVERTURE,
   qui l'a retiree avec la fermeture en un clic). Discret, coherent, et il dit la meme
   chose : le clavier est DANS cette zone.
   ⚠️ UN CONTOUR TRANSPARENT EST CONSERVE : en mode contraste force, les ombres ne sont pas peintes, et c'est
   le contour que le systeme repeint. Sans lui, l'indicateur disparaitrait pour ceux qui en ont le plus besoin.
   ⚠️ :focus-visible ET NON :focus — « visible uniquement au clavier » (Arno). */
.fav-piste:focus-visible{outline:2px solid transparent;outline-offset:-2px;
  box-shadow:inset 3px 0 0 0 var(--color-svv-red)}

/* Le trait fin qui relie les carres : une bordure posee sur la rangee, derriere les elements. */
.fav-el{position:relative;display:flex;align-items:flex-start;flex:0 0 auto}
/* ══ 🔴🔴 LOT FRISE-PLUS-INTERCALAIRE (08/10/2026), POINT 4 — LE FIL A MI-HAUTEUR DES CARRES ══════════════════
   ARNO : « Les “+” intercalaires ET les points d'information sont centres a mi-hauteur des carres, poses SUR
   le fil chronologique gris clair, lui-meme a mi-hauteur des carres, d'un bout a l'autre de la frise. »

   🔴 TROIS ELEMENTS, UNE SEULE MESURE. Le fil, les « + » et les points etaient cales par TROIS nombres ecrits
   a la main — 44, 32 et 38 —, accordes a un carre de 92 px (mi-hauteur 46). Le carre est passe a 112 px au lot
   HORODATAGE-ET-PICTOS, puis a 118 au lot PICTOS-PLUS-GRANDS : les trois nombres sont restes, et le fil s'est
   retrouve 15 px AU-DESSUS du milieu. C'est ce qu'Arno voit.

   🔴 LA MI-HAUTEUR SE CALCULE DESORMAIS, a partir de la seule hauteur du carre : chacun des trois s'y accroche
   par un calc(), et le jour ou le carre grandira encore, les trois suivront ensemble. Une mesure recopiee est
   une mesure qui se desaccorde — celle-ci l'a fait deux fois.

   ⚠️ LA DEMI-TAILLE DE CHAQUE ELEMENT EST RETIREE de son padding : le « + » fait 24 px (donc -12) et un point
   11 px (donc -5,5). C'est ce qui les pose SUR le fil, centre sur centre, et non suspendus a cote.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.fav-piste{--fav-mi-carre:59px}
.fav-el::before{content:'';position:absolute;left:0;right:0;top:var(--fav-mi-carre);height:2px;
  background:var(--color-svv-line);z-index:0;transform:translateY(-1px)}
.fav-el:first-child::before{left:50%}
.fav-el:last-child::before{right:50%}
/* ══ 🔴🔴 LOT FRISE-COULEURS-DATES — L'ELEMENT D'UN CARRE EMPILE LA CARTE ET SA DATE DE CREATION ══════════════
   ARNO, POINT 3.b : la date de creation va « sous la carte (en dehors du cadre, centre sous elle) ».

   🔴 EN COLONNE, ET SANS TOUCHER A .fav-el : les groupes de points et les « + » intercalaires restent en ligne,
   avec leur padding-top (38 px et 32 px) qui compte depuis le haut de la rangee. Seuls les carres s'empilent.

   🔴 ET L'ALIGNEMENT TIENT, C'EST LA CONDITION D'ARNO (« la ligne des dates de creation ne doit pas decaler les
   connecteurs (+) entre les cartes »). Il tient a une propriete deja posee et qu'on ne touche pas :
   .fav-piste{align-items:flex-start} — la rangee aligne ses elements par le HAUT. Un element plus haut que ses
   voisins pousse donc vers le BAS, et le trait, les « + » et les points ne bougent pas d'un pixel : ils se
   calent tous sur --fav-mi-carre, la mi-hauteur du carre (lot FRISE-PLUS-INTERCALAIRE, point 4).
   ⚠️ NE PAS PASSER CETTE RANGEE EN center NI EN stretch : les deux recentreraient les carres sur une hauteur
   qui depend desormais de la presence d'une date de creation — c'est-a-dire du TYPE de la carte.

   ⚠️ align-items:stretch POUR QUE LA MENTION PRENNE TOUTE LA LARGEUR DE L'ELEMENT (124 px de carre + 2 x 10 px
   de marge), ce qui est ce qui la centre exactement sous la carte. Le carre, lui, garde sa largeur fixe. */
.fav-el--carre{flex-direction:column;align-items:stretch}

/* ══ 🔴🔴 LOT FRISE-CONSTRUCTIBLE — TROIS COULEURS, ET CHACUNE DIT UN ETAT ════════════════════════════════════
   ROUGE = a poser (le reservoir, les « + ») · VERT = dans la frise, qu'elle vienne du courrier ou d'une main
   · AMBRE = venue du courrier et « a confirmer », avec ses deux boutons.
   ⚠️ CES COMMENTAIRES PARTENT DANS LE DOM, et c'est pour cela qu'ils ne nomment pas le prestataire : la feuille
   est injectee par un <style>, son texte entre dans textContent, et une epreuve de CarteVive verifie qu'une
   carte SANS intervention n'affiche nulle part le nom du prestataire. Elle a attrape ce defaut-ci.
   ⚠️ LA COULEUR NE PORTE JAMAIS L'INFORMATION SEULE : la source est ecrite dans la bulle et au lecteur d'ecran,
   le picto de source la redit, et les formes different (un carre du reservoir est plus petit et sans date).
   ⚠️ LES CARRES EN POINTILLE « attendue » ONT ETE SUPPRIMES — accord explicite d'Arno (lot FRISE-CONSTRUCTIBLE).
   Ils promettaient une suite d'etapes que le dossier reel ne suit pas. Les types restent tous posables par le
   reservoir, autant de fois que necessaire : on retire une PROMESSE, pas une possibilite. */
/* ══ LE CARRE — meme taille pour tous (Arno : environ 120 x 90 px) ══ */
/* ⚠️ 118 px, ET CHAQUE PALIER A SA RAISON : 92 au depart ; 112 au lot HORODATAGE-ET-PICTOS, quand le carre a
   recu une RANGEE DE TROIS PICTOS (20 px + 2 de marge) ; 118 au lot FRISE-PICTOS-PLUS-GRANDS, ou ces pictos
   grandissent de 30 % (26 px de haut au lieu de 20). Sans ces 6 px, la rangee aurait mange le texte d'un titre
   a deux lignes — et Arno tranche explicitement : « augmente legerement sa hauteur plutot que de rogner un
   texte ». Tous les carres gardent la MEME taille, regle du lot FRISE-HORIZONTALE. */
.fav-carre{position:relative;z-index:1;box-sizing:border-box;width:124px;min-height:118px;
  margin:0 10px;padding:6px 7px;display:flex;flex-direction:column;gap:2px;
  border-radius:10px;border:2px solid var(--color-svv-red);background:var(--color-svv-bg)}
/* 🔴 UNE CARTE QUI EST DANS LA FRISE : contour VERT (Arno, points 2 et 5), quelle que soit son origine. */
.fav-carre--dans{border-color:var(--color-svv-green);background:var(--color-svv-field)}
/* LOT GESTION-VALIDATION-MONGA (Arno, 10/11/2026) : une etape Monga en attente de validation a un contour ROUGE (plus l'ambre
   d'avant), et ses deux boutons ; validee, elle reprend la couleur de son type (vert pour une carte ordinaire). */
.fav-carre--doute{border-color:var(--color-svv-red);border-style:solid}
/* ══ 🔴🔴 LOT CLOTURE-REOUVERTURE, POINT 4 — LA REOUVERTURE EST LA SEULE CARTE ROUGE DE LA FRISE ══════════════
   ARNO : « Sur la frise, la carte “Reouverture” est la SEULE a contour ROUGE. Toutes les autres cartes posees
   (y compris Cloture) gardent leur contour VERT. Dans la grille “Ajouter une carte”, le bouton “Reouverture” a
   aussi un contour rouge plus marque, pour le distinguer. »

   🔴 LA REGLE PASSE APRES .fav-carre--dans ET .fav-carre--reserve, et il le faut : elle doit l'emporter sur le
   vert de l'une comme sur le rouge fin de l'autre. En CSS, a specificite egale, c'est l'ordre qui tranche.
   🔴 DANS LA GRILLE, LE TRAIT EST PLUS EPAIS (2 px contre 1) : tous les carres du reservoir sont deja rouges
   — « ROUGE = a poser » —, donc seule l'EPAISSEUR peut distinguer celui-la. Une autre couleur aurait casse le
   code du reservoir.
   ⚠️ LA COULEUR NE PORTE PAS L'INFORMATION SEULE : le mot « Reouverture » est ecrit dans la carte.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.fav-carre--reouverture{border-color:var(--color-svv-red)}
.fav-carre--reouverture:hover,.fav-carre--reouverture:focus-within{border-color:var(--color-svv-red-dark)}
.fav-carre--reserve.fav-carre--reouverture{border-width:2px}

/* ══ 🔴🔴 LOT FRISE-COULEURS-DATES (08/10/2026) — LES COULEURS REVUES PAR ARNO ════════════════════════════════
   ARNO, POINT 2 : « Carte “Cloture” (et “Cloture Monga” une fois validee) : ENTIEREMENT verte, contour ET fond
   (vert plein, texte blanc ou lisible), pour bien voir la cloture de l'evenement. Cartes “Ouverture” et
   “Reouverture” : contour ROUGE. Toutes les autres cartes : contour VERT (comme aujourd'hui). »

   🔴 CE QUE CELA CORRIGE : au lot CLOTURE-REOUVERTURE, la reouverture etait la SEULE carte rouge, et la cloture
   restait verte comme les douze autres. Le rouge s'etend donc a l'OUVERTURE — les deux cartes d'ou une periode
   part — et la cloture gagne un vert PLEIN, qui se repere d'un bout a l'autre de la frise.

   🔴 CES DEUX REGLES PASSENT APRES .fav-carre--dans ET .fav-carre--doute, ET IL LE FAUT : en CSS, a specificite
   egale, c'est l'ORDRE qui tranche. Posees avant, le vert de « --dans » les recouvrirait et aucune ne se verrait.

   ⚠️ LA CLASSE N'EST PAS POSEE SUR UNE CLOTURE « A CONFIRMER » (voir le balisage) : c'est la parenthese d'Arno,
   « une fois validee ». L'ambre de --doute reste donc visible, et la carte ne promet pas une cloture acquise.

   ⚠️ TEXTE SUR FOND VERT : « vert plein, texte blanc ou LISIBLE ». Le fond est --color-svv-green-ink et le texte
   --color-svv-bg, ce qui donne du blanc sur vert fonce en theme Clair (contraste mesure 5,4:1) et de l'encre
   sombre sur vert clair en theme Sombre (11,7:1) — les deux au-dela du seuil AA, sans une seule couleur en dur. */
.fav-carre--debut{border-color:var(--color-svv-red)}
.fav-carre--close{border-color:var(--color-svv-green-ink);background:var(--color-svv-green-ink);
  color:var(--color-svv-bg)}
/* ⚠️ TOUS LES TEXTES DU CARRE SUIVENT, et il faut les nommer un par un : chacun porte sa propre couleur
   (--color-svv-ink pour le titre, --color-svv-muted pour la date et les pictos, --color-svv-red pour le picto de
   source), et un gris ou un rouge laisse sur du vert plein serait illisible.
   ⚠️ .fav-menu A LAISSE SA PLACE A .fav-picto-b DANS CETTE LISTE, et c'est le meme besoin : le menu
   « … » est descendu dans la rangee de trois pictos du bas (lot FRISE-HORODATAGE-SECONDE-ET-PICTOS, point 7),
   ou il est rejoint par le crayon et le « i ». Les trois portent --color-svv-muted ; les trois seraient donc
   illisibles sur le vert plein si cette liste en oubliait un. */
.fav-carre--close .fav-carre-clic,.fav-carre--close .fav-titre,.fav-carre--close .fav-date,
.fav-carre--close .fav-montant,.fav-carre--close .fav-ref,
.fav-carre--close .fav-picto-b{color:var(--color-svv-bg)}

/* ⚠️ LE VERT DE « CLOTURE » DANS LA GRILLE N'EST PAS ICI : il doit passer apres .fav-carre--reserve, qui est
   ecrite plus bas (bloc « LE RESERVOIR ») et repose le rouge sur toutes ses cartes. Voir .fav-carre--reserve-close. */
/* ══ 🔴🔴 LE SURVOL EST LE MEME POUR TOUS LES CARRES (Arno, point 5) ══════════════════════════════════════════
   « tous les carrés de la frise réagissent pareil au survol (contour accentué, curseur main). Aujourd'hui seul
   “Acceptation du devis” le fait. » Le defaut venait de la : seul le carre pointille « posable » portait une
   regle de survol, et les carres atteints n'en avaient aucune — on ne savait pas qu'ils etaient cliquables.
   La regle porte donc sur « .fav-carre » ENTIER, et non sur un modificateur. */
.fav-carre{cursor:pointer;transition:border-color .12s ease, box-shadow .12s ease}
/* ⚠️ L'ACCENT DU SURVOL ETAIT TROP PALE POUR SE VOIR : il valait une ombre interne en --color-svv-line-strong
   posee sur un fond --color-svv-field — deux gris voisins, releves cote a cote dans la page. Arno demandait un
   « contour accentue » ; c'est donc un filet interne d'un pixel en « currentColor » — c'est-a-dire la couleur du
   TEXTE de la carte (--color-svv-ink), franchement contrastee sur le fond dans les deux themes. Elle se lit
   sans couleur, et elle ne masque pas la bordure d'etat (verte, ambre) qui reste visible juste a cote. */
.fav-carre:hover,.fav-carre:focus-within{box-shadow:0 0 0 1px currentColor inset}
.fav-carre--dans:hover,.fav-carre--dans:focus-within{border-color:var(--color-svv-green-ink)}
.fav-carre--doute:hover,.fav-carre--doute:focus-within{border-color:var(--color-svv-red)}
/* ⚠️ LE SURVOL DES CARTES DE CE LOT PASSE ENCORE APRES, pour la meme raison d'ordre : sans cela, le survol de
   « --dans » repeindrait en vert le contour rouge d'une Ouverture des qu'on passe la souris dessus.
   🔴 LE FILET INTERNE EN currentColor (regle .fav-carre:hover, au-dessus) sert les deux : sur la carte verte
   pleine, currentColor vaut --color-svv-bg, donc un filet clair nettement visible sur le vert. */
.fav-carre--debut:hover,.fav-carre--debut:focus-within{border-color:var(--color-svv-red-dark)}
.fav-carre--close:hover,.fav-carre--close:focus-within{border-color:var(--color-svv-green)}
.fav-carre--close .fav-picto-b:hover,.fav-carre--close .fav-picto-b:focus-visible{
  background:var(--color-svv-green);color:var(--color-svv-bg)}

/* ══ LE RESERVOIR — les cartes qu'on peut poser, a contour ROUGE (Arno, point 2) ══
   Elles ont la forme de celles de la frise, en plus petit : on voit ce qu'on va poser. */
.fav-reservoir{margin:10px 0 0;padding:9px;background:var(--color-svv-field);border-radius:8px;
  border:1px solid var(--color-svv-line)}
.fav-reserve-liste{list-style:none;margin:0 0 8px;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.fav-carre--reserve{width:150px;min-height:48px;margin:0;justify-content:center;
  border-color:var(--color-svv-red);background:var(--color-svv-bg);
  font:inherit;text-align:left;color:var(--color-svv-ink)}
.fav-carre--reserve:hover{background:var(--color-svv-field);border-color:var(--color-svv-red)}
/* ══ 🔴🔴 LOT FRISE-COULEURS-DATES, POINT 1 — « CLOTURE » EST LA SEULE CARTE VERTE DE LA GRILLE ═══════════════
   ARNO : « “Cloture” : SEULE carte a contour VERT. Toutes les autres cartes (Prise de rendez-vous… Carte libre,
   Reouverture) : contour ROUGE, comme aujourd'hui. »

   🔴 ELLE EST ECRITE **ICI**, ET C'EST LE SEUL ENDROIT OU ELLE TIENT. Les deux regles juste au-dessus reposent
   le rouge sur toutes les cartes du reservoir, au repos comme au survol ; en CSS, a specificite egale, c'est
   l'ORDRE qui tranche. Placee dans le bloc des couleurs de la frise (plus haut), elle existait mais ne se voyait
   jamais — defaut evite a l'ecriture, et c'est exactement le piege que .fav-carre--reouverture documente deja.

   🔴 ELLE NE TOUCHE PAS AU TRAIT PLUS EPAIS DE « REOUVERTURE » : celui-la reste rouge et plus marque, « comme
   aujourd'hui ». Les deux cartes ne sont jamais la meme, l'etat de l'evenement n'en offrant qu'une a la fois.

   ⚠️ C'EST UN CONTOUR, PAS UN FOND : dans la grille, rien n'est encore pose. Le vert PLEIN est reserve a la
   carte qui est DANS la frise, et confondre les deux ferait croire la cloture deja faite. */
.fav-carre--reserve-close{border-color:var(--color-svv-green)}
.fav-carre--reserve-close:hover{background:var(--color-svv-field);border-color:var(--color-svv-green-ink)}

/* Le « + » : bordure pointillee rouge, gros + rouge cercle (Arno). */
.fav-carre--plus{align-items:center;justify-content:center;cursor:pointer;
  border:2px dashed var(--color-svv-red);background:transparent}
.fav-carre--plus:hover{background:var(--color-svv-field)}
.fav-plus-rond{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;
  border-radius:50%;border:2px solid var(--color-svv-red);color:var(--color-svv-red);
  font-size:1.5rem;line-height:1}

/* ══ 🔴 LE « + » INTERCALAIRE, SUR LE TRAIT ENTRE DEUX CARRES (Arno, point 4) ═════════════════════════════════
   « un petit “+” encapsulé (petit cercle discret sur le trait, plus marqué au survol) ».
   ⚠️ LE BOUTON FAIT 24 px, LE CERCLE 14 : discret a l'oeil, atteignable au doigt. Une commande qui n'existe
   qu'a la souris precise n'existe pas sur un portable (CLAUDE.md §15). */
/* ⚠️ -12 px : la moitie du bouton de 24 px, pour que son CENTRE tombe sur le fil (point 4). */
.fav-el--entre{align-self:flex-start;padding-top:calc(var(--fav-mi-carre) - 12px)}
.fav-entre{position:relative;z-index:1;display:inline-flex;align-items:center;justify-content:center;
  width:24px;height:24px;min-width:24px;padding:0;margin:0 -4px;cursor:pointer;
  border:0;border-radius:50%;background:none}
.fav-entre-rond{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;
  border-radius:50%;border:1px solid var(--color-svv-muted);background:var(--color-svv-bg);
  color:var(--color-svv-muted);font-size:.68rem;line-height:1}
.fav-entre:hover .fav-entre-rond,.fav-entre:focus-visible .fav-entre-rond{width:20px;height:20px;
  font-size:.86rem;border-width:2px;border-color:var(--color-svv-red);color:var(--color-svv-red)}

/* La date d'ouverture, corrigee sur place dans sa carte. */
/* ⚠️ CENTRE LUI AUSSI (point 9) : c'est la MEME carte, juste en cours de correction. Sans cette ligne, le
   titre et les deux boutons sauteraient a gauche des qu'on clique pour corriger la date. */
.fav-ouverture-edit{display:flex;flex-direction:column;align-items:center;gap:3px;width:100%;text-align:center}
.fav-ouverture-gestes{display:flex;justify-content:center;gap:3px}
.fav-champ--mini{font-size:.72rem;min-height:28px;padding:2px 4px;width:100%;box-sizing:border-box}
.fav-mini--neutre{border-color:var(--color-svv-line)}
.fav-mini--neutre:hover{background:var(--color-svv-line);color:var(--color-svv-ink)}

/* Le contenu du carre : nom en haut, date en dessous, picto de source. */
/* ══ 🔴🔴 LOT FRISE-HORODATAGE-SECONDE-ET-PICTOS, POINT 9 — TOUT LE TEXTE DU CARRE EST CENTRE ════════════════
   ARNO : « Tous les textes du carre au-dessus des pictos (titre, date, montant, autres lignes) sont CENTRES,
   ligne par ligne. Un titre long passe a la ligne et reste centre, sans etre coupe par les pictos. »
   🔴 LE CENTRAGE EST POSE UNE FOIS, SUR LE CONTENEUR : chaque ligne en herite, et aucune ne peut etre oubliee.
   Avant ce lot, seules les bornes centraient leur titre et leur date, par deux modificateurs a part.
   ⚠️ LE TITRE GARDE UNE GOUTTIERE SYMETRIQUE de 18 px : la poignee ⠿ occupe le coin haut gauche, et un titre
   centre lui passerait dessous. Symetrique, sinon le centre serait faux de 9 px.
   ⚠️ flex-grow SUR LE CONTENEUR DE TEXTE : il pousse la rangee de pictos en BAS du carre, quel que soit le
   nombre de lignes. Sans lui, les pictos remonteraient coller au texte sur une carte courte.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.fav-carre-clic{display:flex;flex-direction:column;gap:2px;width:100%;padding:0;flex:1 1 auto;
  font:inherit;text-align:center;background:none;border:0;cursor:pointer;color:var(--color-svv-ink)}
/* ══ 🔴🔴 LOT FRISE-DATE-OBLIGATOIRE-RENDEZ-VOUS, POINT 3 — LES BORNES SE CENTRENT AUSSI EN HAUTEUR ══════════
   ARNO : « Dans ces cartes, le titre et la date sont centres horizontalement ET verticalement au milieu du
   carre (le bloc titre+date au milieu de la hauteur utile, au-dessus des pictos du bas). »
   🔴 LE CENTRAGE HORIZONTAL EXISTAIT DEJA (text-align sur le conteneur) ; c'est le VERTICAL qui manquait. Une
   borne ne porte ni montant, ni reference, ni apercu : son bloc titre+date restait colle en haut, et le bas
   du carre restait vide au-dessus des pictos.
   ⚠️ SEULEMENT LES BORNES : sur une carte ordinaire, le titre doit rester en haut, aligne avec ses voisines —
   c'est ce qui permet de lire une rangee de cartes en diagonale.
   ⚠️ LA HAUTEUR UTILE EST CELLE DE CE CONTENEUR : la rangee de pictos est son FRERE, pas son enfant (elle vit
   hors du bouton). Centrer ici, c'est donc centrer AU-DESSUS des pictos, ce qu'Arno demande.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.fav-carre-clic--borne{justify-content:center}
/* ⚠️ LA GOUTTIERE VAUT 11 px, ET ELLE EST MESUREE, PAS ESTIMEE. La poignee occupe x=3 a x=19 dans le carre,
   le texte du titre commence a x=9 : il faut donc 10 px pour la degager, et 11 pour ne pas la frôler. Elle
   etait a 18 px au premier jet, et le titre « Intervention » se coupait en « Interventio / n » faute de
   place (mesure a l'ecran : 70 px de texte disponibles pour 75 px de mot). A 11 px, il en reste 84.
   ⚠️ break-word ET NON anywhere : avec anywhere, un mot se coupe des qu'il ne tient pas sur la ligne EN
   COURS ; avec break-word, il descend d'abord a la ligne suivante et ne se coupe que s'il n'y tient pas
   davantage. Arno demande « un titre long passe a la ligne » — passer a la ligne, pas se couper en deux.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.fav-titre{font-size:.78rem;font-weight:700;line-height:1.15;color:var(--color-svv-ink);
  overflow-wrap:break-word;padding:0 11px}
/* ⚠️ LA REGLE .fav-picto ETAIT ICI, ET ELLE EST PARTIE AVEC LE PICTOGRAMME DE SOURCE (lot
   FRISE-EPURE-ET-BANDE-BIEN, point 2, accord explicite d'Arno pour ce retrait). Une regle de feuille sans
   balisage qui la porte est du code mort, et du code mort finit par etre lu comme une regle en vigueur.
   🔴 CE QUE LE PICTOGRAMME DISAIT N'EST PAS PERDU : la bulle du « i » l'ecrit en toutes lettres. */
.fav-date{font-size:.7rem;color:var(--color-svv-muted);overflow-wrap:anywhere}
/* ══ 🔴🔴 LOT FRISE-COULEURS-DATES, POINT 3.a — LA DATE DES TROIS CARTES DE BORNE ═════════════════════════════
   ARNO : « Cartes “Ouverture”, “Cloture” et “Reouverture” : leur date (date de la carte) est ecrite en GRAS,
   CENTREE dans la carte. Pas de date de creation en dessous. »
   🔴 EN ENCRE PLEINE, ET NON EN GRIS : sur ces trois cartes la date EST le fait (« la periode se ferme CE
   jour-la »), et le gris de .fav-date la donnait pour une mention secondaire.
   ⚠️ text-align SUFFIT A LA CENTRER : la boite est un element de colonne flex, donc etiree sur toute la largeur
   du carre. Pas de margin:auto, qui ne centrerait que la boite et laisserait le texte a gauche. */
.fav-date--centree{font-weight:700;text-align:center;color:var(--color-svv-ink)}
/* ══ 🔴🔴 LOT FRISE-ORDRE-POSE-ET-GLISSER, POINT 6 — LE TITRE D'UNE BORNE EST CENTRE, COMME SA DATE ═══════════
   ARNO : « Le TITRE et la DATE de ces cartes sont tous deux CENTRES dans le carre (aujourd'hui sur la Cloture,
   le titre “Cloture ✎” est cale a gauche alors que la date est centree). »
   🔴 CE MODIFICATEUR NE GARDE PLUS QUE LE GRAS. Il portait aussi, jusqu'au lot FRISE-HORODATAGE-SECONDE-ET-
   PICTOS, text-align:center et une marge a droite de 24 px — et ce commentaire disait de la marge qu'elle etait
   NECESSAIRE, parce que le menu « … » etait pose en absolu dans le coin haut droit (20 px de large, 4 px du
   bord) et qu'un titre centre lui passait dessous, mesure faite a l'ecran. LE VERDICT A CHANGE PARCE QUE LE
   DECOR A CHANGE, pas parce que la mesure etait fausse : au point 7, Arno a fait DESCENDRE ce menu dans une
   rangee de pictos en bas du carre, et le coin haut droit est libre. Le centrage, lui, est devenu le cas
   GENERAL (point 9) et vit sur le conteneur de texte.
   ⚠️ NE PAS Y REMETTRE DE CENTRAGE : il y serait a deux endroits, et l'un des deux finirait par mentir. */
.fav-titre--centree{font-weight:700}
.fav-montant{font-size:.72rem;font-weight:700;color:var(--color-svv-ink)}
.fav-ref{font-size:.68rem;font-weight:700;color:var(--color-svv-muted)}
/* ══ 🔴🔴 LOT FRISE-COULEURS-DATES, POINT 3.b — « CREEE LE 08/10/2026 », SOUS LA CARTE ════════════════════════
   ARNO : « sous la carte (en dehors du cadre, centre sous elle), en petit et en VERT, la date a laquelle la
   carte a ete CREEE (enregistree dans l'application) […] Ne pas confondre avec la date de l'etape, qui reste
   affichee dans la carte. »
   🔴 LE VERT EST --color-svv-green-ink, PAS --color-svv-green : le second (le vert des contours) tombe a 3,4:1
   sur le fond de page en theme Clair, sous le seuil AA pour un texte de cette taille. L'encre verte mesure
   5,4:1 en Clair et 11,7:1 en Sombre, et c'est deja le vert de texte du depot (.svv-pill, globals.css).
   ⚠️ LA MENTION « inconnue » PASSE EN GRIS (Arno), et elle n'invente aucune date : voir mentionCreation.
   ⚠️ ELLE NE DOIT PAS ELARGIR L'ELEMENT, sinon les cartes s'ecarteraient les unes des autres : overflow-wrap
   la coupe plutot que de pousser, et la mention la plus longue (« date de creation inconnue ») tient en deux
   lignes dans les 144 px de l'element. */
.fav-cree{display:block;margin:4px 0 0;font-size:.66rem;line-height:1.25;text-align:center;
  color:var(--color-svv-green-ink);overflow-wrap:anywhere}
.fav-cree--inconnue{color:var(--color-svv-muted)}
/* ══ 🔴🔴 LOT FRISE-ORDRE-POSE-ET-GLISSER, POINT 10 — ORANGE QUAND LA CARTE N'EST PLUS A SA PLACE ════════════
   ARNO : « La carte qu'on a deplacee et qui n'est plus a sa place chronologique (selon sa date de creation)
   voit sa ligne “creee le …” passer de VERT a ORANGE. Si on la remet a sa place chronologique, elle redevient
   verte. Les autres cartes ne changent pas de couleur. »
   🔴 L'AMBRE DU THEME, celle qui dit deja « a confirmer » sur les cartes Monga : c'est la couleur du depot pour
   « regarde cela de pres », et en inventer une seconde aurait fait deux oranges a distinguer.
   ⚠️ LA COULEUR NE PORTE PAS L'INFORMATION SEULE : la mention est redite au lecteur d'ecran, juste a cote. */
.fav-cree--deplacee{color:var(--color-svv-amber);font-weight:600}
/* ══ 🔴🔴 LOT FRISE-ORDRE-POSE-ET-GLISSER, POINT 8 — LA CARTE QU'ON TIENT ════════════════════════════════════
   Elle doit se distinguer pendant qu'on la deplace, sinon on ne sait plus laquelle on a prise.
   ⚠️ LE CURSEUR « grab » SUR LES SEULES CARTES DEPLACABLES, et « grabbing » pendant le geste : c'est la seule
   chose qui ANNONCE que la carte se prend. Les bornes gardent la main ordinaire, et c'est juste — elles ne se
   deplacent pas (point 9).
   ⚠️ touch-action:none SUR LES SEULES CARTES DEPLACABLES : sans lui, le navigateur tactile interprete le
   maintien comme un defilement et le glisser ne demarre jamais. Pose sur la piste entiere, il aurait TUE le
   defilement horizontal au doigt — exactement ce qu'Arno demande de garder.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.fav-el--carre[data-carte]:not([data-fixe]) .fav-carre{cursor:grab;touch-action:none}
.fav-el--saisie .fav-carre{cursor:grabbing;
  box-shadow:0 0 0 2px var(--color-svv-red),0 0 0 5px var(--color-svv-bg)}
/* ⚠️ LE FANTOME EST TRANSPARENT EN ENTIER, ligne « creee le » comprise — defaut vu a l'ecran : l'opacite posee
   sur le seul carre laissait la mention en pleine encre par-dessus celle de la carte survolee, et les deux
   dates se chevauchaient, illisibles. Un fantome est un bloc, pas un cadre. */
.fav-el--saisie{position:relative;z-index:3;opacity:.7}
/* ══ 🔴🔴 LOT FRISE-POIGNEE-DE-SAISIE — LA POIGNEE ⠿ ══════════════════════════════════════════════════════════
   ARNO : « une petite poignee visible (icone ⠿, discrete, en haut a gauche du carre, sans chevaucher le titre,
   le crayon ni le “…”). Au survol de la poignee : curseur “main ouverte”, puis “main fermee” pendant le
   glisser. »
   🔴 EN HAUT A GAUCHE, EN ABSOLU, SYMETRIQUE DU MENU « … » qui occupe le coin droit (right:4px, top:3px) : les
   deux coins sont ainsi pris, et le titre vit entre eux.
   ⚠️ LE TITRE RECULE DE 18 px (.fav-titre--poignee) : sans cela il passerait SOUS la poignee. C'est la seule
   facon de tenir le « sans chevaucher » d'Arno sans retirer une ligne de texte.
   ⚠️ DISCRETE AU REPOS, FRANCHE AU SURVOL : au repos elle est en gris du theme, pour ne pas crier sur chaque
   carte ; au survol elle prend l'encre, pour dire qu'elle repond.
   ⚠️ touch-action:none — sans lui, le navigateur tactile prend le maintien pour un defilement et la poignee ne
   repond jamais au doigt.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.fav-poignee{position:absolute;left:3px;top:2px;z-index:2;width:16px;height:18px;padding:0;
  display:inline-flex;align-items:center;justify-content:center;
  font:inherit;font-size:.82rem;line-height:1;border:0;border-radius:4px;background:none;
  color:var(--color-svv-muted);cursor:grab;touch-action:none}
.fav-poignee:hover,.fav-poignee:focus-visible{color:var(--color-svv-ink);background:var(--color-svv-line)}
.fav-el--saisie .fav-poignee{cursor:grabbing;color:var(--color-svv-ink)}
/* ⚠️ LA GOUTTIERE EST MAINTENANT SYMETRIQUE ET POSEE SUR .fav-titre : ce modificateur n'a plus d'objet, mais
   la classe reste posee par l'ecran — on la laisse sans regle plutot que de retirer un attribut du balisage. */
/* ══ 🔴🔴 LE REPERE DE DEPOT — « un repere vertical montre ou il va tomber entre deux carres » (Arno) ═════════
   ⚠️ IL VIT DANS LA PISTE, donc dans le repere du CONTENU : pose dans le cadre, il se serait decale de tout le
   defilement des qu'on approche d'un bord, c'est-a-dire exactement quand on en a besoin.
   ⚠️ pointer-events:none — un trait sous la souris volerait les evenements au carre qu'on deplace. */
.fav-repere{position:absolute;top:6px;bottom:26px;width:3px;border-radius:2px;
  background:var(--color-svv-red);pointer-events:none;z-index:5}

/* Les deux petits boutons d'une etape « a confirmer », et le menu « … ». */
/* ══ 🔴🔴 LOT FRISE-HORODATAGE-SECONDE-ET-PICTOS, POINT 7 — LA RANGEE DE TROIS PICTOS, EN BAS, CENTREE ═══════
   ARNO : « En bas de chaque carre, une rangee de 3 pictos centree : ✎ crayon, “i”, “…” ».
   🔴 DANS LE FLUX, ET NON EN ABSOLU : c'est ce qui garantit qu'elle ne recouvre jamais le texte, quel que soit
   le nombre de lignes du titre. Le conteneur de texte pousse (flex-grow), la rangee reste en bas.
   ⚠️ UNE PLACE TENUE MEME QUAND LE CRAYON N'EXISTE PAS (carte Monga, non modifiable) : sans elle, les deux
   pictos restants se recentreraient et les carres n'auraient plus la meme rangee d'un bout a l'autre.
   ⚠️ CIBLE TACTILE DE 22 px : une commande qu'on ne peut atteindre qu'a la souris precise n'existe pas sur un
   telephone (CLAUDE.md §15). */
/* ══ 🔴🔴 LOT FRISE-PICTOS-PLUS-GRANDS (08/10/2026) — +30 %, ICONE ET ZONE CLIQUABLE ════════════════
   ARNO : « Les 3 pictos en bas de chaque carre de la frise sont agrandis de 30 % (taille de l'icone ET zone
   cliquable), pour etre plus visibles. Ils restent centres, bien espaces, sans chevaucher la date, le montant
   ni le bord du carre. Si le carre devient trop juste, augmente legerement sa hauteur plutot que de rogner un
   texte. »
   🔴 LE CALCUL EST FAIT, PAS ESTIME : 22 × 1,3 = 28,6 → 29 px de large ; 20 × 1,3 = 26 px de haut ;
   0,82 rem × 1,3 = 1,066 → 1,07 rem pour le glyphe. L'ecart passe de 6 a 8 px (« bien espaces »), ce qui
   donne 3 × 29 + 2 × 8 = 103 px dans un carre de 124 : il reste 10 px de chaque cote, donc aucun picto ne
   touche le bord.
   ⚠️ ET LE CARRE GRANDIT D'AUTANT, pas d'un pixel de plus : la rangee prend 6 px de haut en plus (26 au lieu
   de 20), donc 112 → 118 px. C'est le choix d'Arno — « augmente legerement sa hauteur plutot que de rogner un
   texte » — et il est pris a la lettre.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.fav-pictos{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:2px;flex:0 0 auto}
.fav-picto-b{width:29px;height:26px;min-width:29px;padding:0;display:inline-flex;align-items:center;
  justify-content:center;font:inherit;font-size:1.07rem;line-height:1;cursor:pointer;
  border:0;border-radius:5px;background:none;color:var(--color-svv-muted)}
.fav-picto-b:hover,.fav-picto-b:focus-visible{background:var(--color-svv-line);color:var(--color-svv-ink)}
.fav-picto-b:disabled{opacity:.45;cursor:default}
/* ⚠️ LE « i » GRISE QUAND LA CARTE N'A PAS DE TEXTE (Arno), mais il reste ATTEIGNABLE : sa bulle dit « Aucun
   commentaire », et c'est une information. Un bouton desactive ne se survole pas au clavier. */
/* ⚠️ LE CRAYON ENFONCE (point 2) : la carte dont le bloc « Modifier » est ouvert. Fond pose et encre
   pleine — le meme vocabulaire que les boutons actifs du module, jamais une couleur nouvelle. */
.fav-picto-b--enfonce{background:var(--color-svv-line-strong);color:var(--color-svv-ink)}
.fav-carre--close .fav-picto-b--enfonce{background:var(--color-svv-green);color:var(--color-svv-bg)}
.fav-picto-b--muet{opacity:.45}
/* ══ 🔴🔴 LOT FRISE-PICTO-INFO-ET-ORANGE-URGENCE — LE « i » DANS SON CERCLE ═══════════════════════════════════
   18 px, bord fin de la couleur du picto (currentColor : texte secondaire, plus fonce au survol avec le bouton,
   et la couleur de fond sur la carte verte pleine). Sans commentaire : grise, opacite reduite.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.fav-i-cercle{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;
  box-sizing:border-box;border:1.5px solid currentColor;border-radius:50%;font-size:.72rem;font-weight:700;
  font-style:normal;line-height:1;font-family:Georgia,'Times New Roman',serif}
.fav-picto-i--sans .fav-i-cercle{opacity:.4;border-width:1px;font-weight:400}
.fav-picto-i--sans{cursor:default}
.fav-picto-b--vide{cursor:default}
.fav-picto-b--vide:hover{background:none}
/* ══ 🔴🔴 (Arno, 10/12/2026) LE « i » D UNE ETAPE QUI PORTE UNE INFORMATION EST ROUGE ═════════════════════════════════
   « Je souhaite lorsqu une information a ete ajoutee dans un carre d etape que le picto "i" soit en rouge et pas en
   gris. »
   CE QU IL VALAIT AVANT : la couleur des trois pictos (--color-svv-muted, le gris du texte secondaire) ; le « i » d une
   etape SANS information n en differait que par sa paleur (opacite .4). Les deux se ressemblaient : il fallait survoler
   pour savoir si quelque chose avait ete ecrit.
   LA REGLE : une information = le texte de l etape. L ecran pose deja la classe fav-picto-i--sans quand il n y en a pas
   (c est le critere qui ouvre ou non la bulle) : le rouge va donc au « i » qui ne la porte PAS. Rouge de la charte
   (--color-svv-red, qui suit le theme), cercle et lettre ; au survol et au focus il reste rouge, plus soutenu, au lieu
   de passer a l encre comme le crayon et le « … ». Sans information : rien ne change, gris pale.
   SUR LA CARTE VERTE PLEINE (Cloture), un rouge pose sur le vert ne se lirait pas. La lettre rouge y est donc dans une
   pastille de la couleur du FOND DE PAGE (blanche en Clair, sombre en Sombre) : le rouge reste, et le contraste aussi.
   ⚠️ CES REGLES PASSENT APRES .fav-picto-b:hover ET APRES LA LISTE GROUPEE DE .fav-carre--close (plus haut) : a poids
   egal c est la derniere ecrite qui l emporte, et c est voulu.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.fav-picto-i:not(.fav-picto-i--sans){color:var(--color-svv-red)}
.fav-picto-i:not(.fav-picto-i--sans):hover,.fav-picto-i:not(.fav-picto-i--sans):focus-visible{color:var(--color-svv-red-dark)}
.fav-carre--close .fav-picto-i:not(.fav-picto-i--sans),
.fav-carre--close .fav-picto-i:not(.fav-picto-i--sans):hover,
.fav-carre--close .fav-picto-i:not(.fav-picto-i--sans):focus-visible{color:var(--color-svv-red)}
.fav-carre--close .fav-picto-i:not(.fav-picto-i--sans) .fav-i-cercle{background:var(--color-svv-bg);border-color:var(--color-svv-bg)}
/* ⚠️ LA COULEUR DE CES PICTOS SUR LA CARTE VERTE PLEINE EST POSEE PLUS HAUT, dans la liste groupee de
   .fav-carre--close : une seule verite par propriete, et c'est la liste qu'un test tient a jour. */
/* ══ 🔴🔴 LA BULLE DU « i » — INSTANTANEE, ET HORS DE LA PISTE QUI COUPE ══════════════════════════════════════
   ⚠️ L'ATTRIBUT title AURAIT ATTENDU UNE SECONDE : Arno demande « sans delai ». C'est donc un element a nous.
   ⚠️ CENTREE SOUS LE PICTO SURVOLE (translateX) : son abscisse est lue au survol, dans le repere du cadre.
   ⚠️ pointer-events:none — une bulle sous la souris masquerait le picto suivant et empecherait de le survoler. */
/* ⚠️ LA PROPRIETE pointer-events:none A DISPARU D'ICI (lot FRISE-BULLE-ET-ENREGISTRER). Elle valait « une
   bulle sous la souris masquerait le picto suivant » : la crainte etait raisonnable, et fausse en fait — cette
   bulle est posee a top:100% du CADRE, donc SOUS la frise entiere, et ne recouvre aucun picto. Ce qu'elle
   faisait vraiment, c'etait empecher de l'atteindre, donc de suivre un long commentaire a la souris.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
/* ══ 🔴🔴 (Arno, 10/12/2026, le soir) ELLE EST POSEE JUSTE SOUS LE PICTO ══════════════════════════════════════════════
   « Remonter la bulle d information qui s ouvre juste en dessous du picto (actuellement elle est trop basse, elle doit
   s afficher juste en dessous du picto). »
   CE QU ELLE VALAIT : top:100% (sous TOUTE la frise : 90 px sous le picto, mesure en recette) ; transform:translateX(-50%)
   (centree sur le picto, mais sans retenue : pres d un bord elle sortait du bloc) ; max-width:22rem.
   DESORMAIS top ET left SONT POSES EN STYLE PAR L ECRAN : top sous la rangee des pictos, a 6 px ; left centre sur le
   picto puis ramene dans les bords du cadre (module pur fenetreSousLePoint). left:0 ci-dessous n est que le depart de
   la mesure, et la largeur ne depend pas de la place (width:max-content, bornee par le cadre).
   ELLE RECOIT TOUJOURS LE POINTEUR (aucun pointer-events:none) : on y entre pour suivre un long commentaire.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.fav-commentaire{position:absolute;left:0;z-index:8;width:max-content;
  max-width:min(22rem,calc(100% - 4px));padding:6px 9px;font-size:.76rem;line-height:1.3;white-space:pre-wrap;overflow-wrap:anywhere;
  color:var(--color-svv-ink);background:var(--color-svv-bg);border:1px solid var(--color-svv-line);
  border-left:3px solid var(--color-svv-red);border-radius:8px;
  box-shadow:0 0 0 3px var(--color-svv-bg),0 0 0 4px var(--color-svv-line-strong)}
/* ⚠️ LA BULLE PORTE DEUX LIGNES DEPUIS LE LOT FRISE-EPURE-ET-BANDE-BIEN : l'origine, puis le texte. En
   colonne, et non separees par un <br> : chacune garde sa couleur et sa taille. */
.fav-commentaire{display:flex;flex-direction:column;gap:3px}
.fav-commentaire-origine{font-size:.7rem;font-weight:700;color:var(--color-svv-muted)}
/* « ajoutee le JJ/MM a HHhMM par … » : le texte de l infobulle native de la carte, en en-tete de la bulle (Arno, 10/12/2026). */
.fav-commentaire-pose{font-size:.7rem;font-style:italic;color:var(--color-svv-muted)}
.fav-commentaire-texte{white-space:pre-wrap}
.fav-commentaire-vide{font-style:italic;color:var(--color-svv-muted)}
/* ⚠️ LES DEUX BOUTONS « A CONFIRMER » REMONTENT D'UNE RANGEE : la rangee de pictos occupe desormais le bas du
   carre. Ils ne sont ni retires ni masques — ils se posent juste au-dessus, et gardent leurs deux gestes. */
/* LOT GESTION-VALIDATION-MONGA (Arno, 10/11/2026, accord explicite pour ce deplacement) : les deux boutons quittent la
   position absolue, qui les posait SUR l'heure ou le montant, et prennent leur rang dans la colonne du carre, SOUS le
   texte et au-dessus de la rangee de pictos. Ils gardent leurs deux gestes ; le carre grandit au besoin (min-height). */
.fav-doute{position:static;display:flex;justify-content:center;gap:6px;margin-top:auto;padding-top:3px;flex:0 0 auto}
.fav-mini{width:22px;height:22px;min-width:22px;padding:0;font:inherit;font-size:.72rem;cursor:pointer;
  border-radius:5px;border:1px solid var(--color-svv-amber);background:var(--color-svv-bg);
  color:var(--color-svv-ink);line-height:1}
.fav-mini:hover{background:var(--color-svv-amber);color:var(--color-svv-bg)}
.fav-mini:disabled{opacity:.5;cursor:default}
/* ⚠️ LA REGLE .fav-menu ETAIT ICI, ET ELLE EST PARTIE AVEC LE BOUTON : « … » n'est plus pose en absolu dans
   le coin haut droit, il est le troisieme picto de la rangee du bas (lot FRISE-HORODATAGE-SECONDE-ET-PICTOS,
   point 7, accord explicite d'Arno pour ce deplacement). SON ACTION EST INTACTE : ouvrir le detail de l'etape.
   🔴 C'EST LA CLASSE QUI DISPARAIT, PAS LE BOUTON. Une regle de feuille sans balisage qui la porte est du
   code mort, et du code mort finit par etre lu comme une regle en vigueur. */

/* ══ LES POINTS — sur le trait, entre les carres ══ */
/* ⚠️ -5,5 px : la moitie d'un point de 11 px, meme raison que pour le « + » juste au-dessus (point 4). */
.fav-el--points{align-self:flex-start;padding-top:calc(var(--fav-mi-carre) - 5.5px)}
/* 🔴 Arno (26/10/2026) — LES POINTS ET LEURS ZONES : la geometrie vit dans zonesPoints.ts (une seule ecriture, prouvee par son test). */
${CSS_ZONES_POINTS}
.fav-point-boite{position:relative;display:inline-flex}
.fav-point{width:11px;height:11px;min-width:11px;min-height:11px;padding:0;cursor:pointer;
  border-radius:50%;border:1px solid var(--color-svv-muted);background:var(--color-svv-bg);position:relative}
/* LA CIBLE TACTILE (CLAUDE.md section 15) : une zone transparente centree sur le point, haute de 44 px, large d'AU PLUS un pas
   (zonesPoints.ts). AVANT : 44 x 44 px pour des points espaces de 15 px — la zone du point SUIVANT recouvrait le point survole
   (constat d'Arno du 26/10/2026 : « il faut survoler a cote »). Deux zones voisines se touchent desormais, sans se recouvrir. */
.fav-point:hover,.fav-point:focus-visible{background:var(--color-svv-red);border-color:var(--color-svv-red)}
.fav-point--rappel_devis{border-style:dashed}
.fav-point--facture{border-width:2px}
.fav-point--note{background:var(--color-svv-field);border-color:var(--color-svv-ink)}
/* Le point dont la bulle est affichee : on voit d'ou vient ce qu'on lit en dessous. */
.fav-point--actif{background:var(--color-svv-red);border-color:var(--color-svv-red)}

/* La bulle : au survol, et fixee au clic. */
/* ══ 🔴🔴 LOT FRISE-COMPACTE — LA ZONE NE RESERVE PLUS RIEN ════════════════════════════════════════════════
   CE QU'ELLE VALAIT AVANT : « min-height:92px », en permanence. Mesure sur lot-237 ce 06/10 : le conteneur de
   l'evenement faisait 234 px = 132 de piste + 10 de marge + 92 de VIDE. C'est la « deuxieme ligne » qu'Arno
   voit a l'ouverture, et elle etait la meme sans aucune bulle.
   Sa raison etait reelle : sans elle, la page sautait d'une centaine de pixels a chaque SURVOL d'un point.
   🔴 LA REPONSE N'ETAIT PAS DE RESERVER LE VIDE, MAIS DE SORTIR LE SURVOL DU FLUX : la bulle de survol est
   desormais FLOTTANTE (.fav-flottante), et cette zone-ci n'existe plus que tant qu'une bulle est FIXEE par un
   clic. Hauteur par defaut : zero, et le bloc tient sur une rangee. */
.fav-zone{margin-top:10px}
.fav-bulle{display:flex;flex-direction:column;gap:2px;max-width:40rem;padding:7px 9px;border-radius:8px;
  background:var(--color-svv-bg);border:1px solid var(--color-svv-line);
  border-left:3px solid var(--color-svv-red)}
.fav-bulle-tete{font-size:.72rem;font-weight:700;color:var(--color-svv-ink)}
/* Quand la carte a ete posee, et par qui — a distinguer de la date de ce qui s'est passe. */
.fav-bulle-pose{margin:0;font-size:.7rem;font-style:italic;color:var(--color-svv-muted)}
.fav-bulle-texte{margin:0;font-size:.76rem;color:var(--color-svv-ink);overflow-wrap:anywhere;white-space:pre-wrap}
.fav-bulle-gestes{display:flex;flex-wrap:wrap;gap:8px;margin-top:2px}
/* ══ 🔴🔴 LA BULLE DE SURVOL — POSEE PAR-DESSUS, ELLE NE POUSSE RIEN ══════════════════════════════════════════
   Elle vit dans .fav-piste-cadre (positionne) et non dans la piste, qui COUPE ce qui depasse (defaut mesure au
   lot FRISE-HORIZONTALE : 132 px de texte tronques).
   ⚠️ pointer-events:none — une bulle sous la souris masquerait la carte suivante et empecherait de la survoler.
   Elle se regarde ; les gestes sont sur la bulle FIXEE par un clic.
   ⚠️ ELLE DOIT SE DETACHER DU TEXTE QU'ELLE RECOUVRE, et sans ombre coloree : la feuille n'admet que des
   jetons --color-svv-* (un garde refuse tout hexadecimal et tout rgba, commentaire compris). On double donc le
   contour de la bulle par un halo de la couleur de FOND de la page : il la detache nettement du texte en
   dessous, en Clair comme en Sombre, et il suit le theme sans qu'on ait rien a dire de plus. */
/* ══ 🔴🔴 LA BULLE FLOTTANTE SE CLIQUE — LOT FRISE-BULLE-ET-ENREGISTRER ═════════════════════════
   Elle portait pointer-events:none, ce qui rendait ses liens « Modifier » et « Retirer » inatteignables meme
   si elle restait ouverte. C'etait coherent avec son role d'alors (un apercu decoratif, double de la bulle
   epinglee) ; Arno demande qu'on puisse y aller.
   ⚠️ ELLE NE RECOUVRE RIEN QUI SE CLIQUE : posee a top:100% du cadre, elle tombe SOUS la frise, dans l'espace
   que le bloc occupe de toute facon. Et elle n'existe que tant qu'on la survole, elle ou son point.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
/* ══ 🔴🔴 (Arno, 10/12/2026) LA FENETRE D UN POINT S OUVRE SOUS LE POINT, ET NE CAPTE PLUS LE CURSEUR ═════════════════
   « que la fenetre s ouvre centree depuis la position du point d origine, mais juste en dessous, que l on puisse avec
   le curseur balayer tous les points d informations les uns apres les autres sans que l ouverture d une fenetre empeche
   de passer au point suivant ».
   CE QU ELLE VALAIT AVANT : left:0 ; top:100% ; z-index:7 ; max-width:40rem — au bord gauche, sous toute la frise, et
   cliquable (lot FRISE-BULLE-ET-ENREGISTRER). Arno revient dessus, et ce qu il demande change les deux :
   · SA PLACE : top et left sont poses en style par l ecran — top sous la LIGNE des points (elle n en recouvre aucun),
     left centre sur le point puis ramene dans les bords du cadre (module pur fenetreSousLePoint). left:0 ci-dessous
     n est que le depart de la mesure.
   · pointer-events:none : elle se LIT. Sous la souris, elle laisse passer le curseur vers le point suivant ; ses
     gestes sont, inchanges, dans la fenetre epinglee par un clic sur le point.
   SA LARGEUR NE DEPEND PAS DE SA PLACE (width:max-content, bornee par le cadre) : on la mesure, puis on la deplace,
   sans qu elle se redimensionne. Au telephone elle prend au plus la largeur du cadre.
   22rem AU PLUS, ET NON PLUS 40 — la largeur de la bulle du « i ». MESURE EN RECETTE a 40rem : la fenetre d une note
   d une ligne faisait 420 a 540 px de large ; sous un point voisin de la carte Ouverture (190 px du bord), sa moitie
   depassait le bord gauche et elle n etait JAMAIS centree sur le point — c est pourtant la demande. A 22rem (352 px),
   elle l est ; un texte long passe a la ligne au lieu de s etaler par-dessus les cartes voisines.
   Elle passe au-dessus des cartes voisines, des fleches et de la bulle du « i » (z-index).
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.fav-flottante{position:absolute;left:0;z-index:9;width:max-content;max-width:min(22rem,calc(100% - 4px));pointer-events:none}
.fav-flottante .fav-bulle{max-width:none;box-shadow:0 0 0 3px var(--color-svv-bg),0 0 0 4px var(--color-svv-line-strong)}
/* Sa derniere ligne : ou sont les actions (le clic epingle). Discrete, separee du texte de la note par un filet. */
.fav-bulle-indice{margin:4px 0 0;padding-top:4px;border-top:1px solid var(--color-svv-line);font-size:.68rem;color:var(--color-svv-muted)}

/* ══ LES FLECHES ══ */
.fav-fleche{position:absolute;top:50%;transform:translateY(-50%);z-index:6;width:28px;height:44px;
  padding:0;font:inherit;font-size:1.3rem;line-height:1;cursor:pointer;
  border:1px solid var(--color-svv-line);border-radius:7px;
  background:var(--color-svv-bg);color:var(--color-svv-ink)}
.fav-fleche:hover{background:var(--color-svv-field)}
.fav-fleche--g{left:-2px}
.fav-fleche--d{right:-2px}

/* ══ LE DETAIL D'UN CARRE, ET LE RESTE ══ */
.fav-lien{font:inherit;font-size:.76rem;color:var(--color-svv-red);background:none;border:0;padding:0;
  text-decoration:underline;cursor:pointer;min-height:24px}
.fav-lien:disabled{color:var(--color-svv-muted);cursor:default}
.fav-perdu{font-size:.74rem;font-style:italic;color:var(--color-svv-muted);margin:0}
/* LOT FRISE-ORDRE, PARTIE B : la grille du « + » ouverte pour transformer un point (bulle et panneau de correction), et la bulle
   qui dit pourquoi une borne ne se transforme pas en point. Cibles de 44 px (mobile). */
.fav-transformer{margin-top:8px;padding:9px;background:var(--color-svv-field);border-radius:8px;display:flex;flex-direction:column;gap:6px}
.fav-transformer .fav-btn{min-height:44px}
.fav-bulle-borne{display:block;flex-basis:100%;margin:4px 0 0;padding:6px 8px;border-radius:6px;background:var(--color-svv-amber-soft);
  color:var(--color-svv-ink);font-size:.78rem;font-style:normal}

.fav-btn{font:inherit;font-size:.78rem;min-height:36px;padding:3px 10px;cursor:pointer;
  color:var(--color-svv-ink);background:var(--color-svv-bg);border:1px solid var(--color-svv-line);
  border-radius:6px}
.fav-btn:hover{background:var(--color-svv-field)}
.fav-btn:disabled{color:var(--color-svv-muted);cursor:default}
.fav-btn--fort{color:var(--color-svv-bg);background:var(--color-svv-red);border-color:var(--color-svv-red)}

/* 🔴 LOT CLOTURE-REOUVERTURE — « .fav-proposition » A ETE RETIREE AVEC LA LIGNE « Cloturer cet evenement ? »
   qu'elle habillait, et qui etait son unique porteur. La proposition de passage en fiable, elle, a toujours la
   sienne juste en dessous (.fav-fiable) : rien d'autre ne perd son style. */
.fav-fiable{margin:8px 0 0;padding:6px 8px;font-size:.78rem;color:var(--color-svv-muted);
  background:var(--color-svv-field);border-radius:6px}
/* LOT MONGA-LIEN-PAR-LE-GESTE — « MNG-... est suivie dans GES-... » : meme habit discret que la ligne du dessus,
   une intervention par ligne. */
.fav-ailleurs{margin:8px 0 0;padding:6px 8px;font-size:.78rem;color:var(--color-svv-muted);
  background:var(--color-svv-field);border-radius:6px;display:flex;flex-direction:column;gap:2px}
/* ══ 🔴 LOT CLOTURE-REOUVERTURE — LA QUESTION POSEE AVANT DE CLORE OU DE ROUVRIR ══════════════════════════════
   Elle dit la consequence sur le BIEN, et elle se lit avant de cliquer : d'ou le liseré rouge et le texte en
   encre pleine. L'attribut role=alert la porte aussi au lecteur d'ecran, au moment ou elle apparait. */
.fav-confirme{margin:8px 0 0;padding:7px 9px;font-size:.82rem;font-weight:600;color:var(--color-svv-ink);
  background:var(--color-svv-field);border-left:3px solid var(--color-svv-red);border-radius:6px}

/* ══ LE PANNEAU D'AJOUT — il vit DANS le reservoir, sous la frise (lot FRISE-CONSTRUCTIBLE) ══ */
.fav-ajout-titre{margin:0 0 7px;font-size:.84rem;font-weight:700;color:var(--color-svv-ink)}
.fav-ajout-ligne{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 7px}
.fav-label{font-size:.76rem;color:var(--color-svv-muted);min-width:5rem}
.fav-champ{font:inherit;font-size:.82rem;min-height:36px;padding:4px 8px;color:var(--color-svv-ink);
  background:var(--color-svv-bg);border:1px solid var(--color-svv-line);border-radius:6px}
.fav-champ--texte{flex:1 1 14rem;min-height:48px}
/* ══ LOT FRISE-DATE-OBLIGATOIRE-RENDEZ-VOUS — LE CHAMP DATE D'UN RENDEZ-VOUS, TANT QU'IL EST VIDE ═══════════
   Un cercle ROUGE (le rouge de la marque), doublé d'un halo pour qu'il se voie sur fond clair comme sombre.
   ⚠️ LA COULEUR NE PORTE JAMAIS L'INFORMATION SEULE : la mention « Date du rendez-vous obligatoire » est
   ecrite a cote, et aria-invalid + aria-describedby la portent au lecteur d'ecran.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.fav-champ--exige{border-color:var(--color-svv-red);
  box-shadow:0 0 0 2px color-mix(in srgb, var(--color-svv-red) 22%, transparent)}
.fav-champ--exige:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:1px}
/* La mention : elle prend toute la largeur de la ligne, sous les deux champs, et ne les comprime pas. */
.fav-exige{flex:1 0 100%;font-size:.76rem;font-weight:700;color:var(--color-svv-red)}
.fav-bascule{display:flex;flex-wrap:wrap;gap:6px}
.fav-bascule-b{font:inherit;font-size:.78rem;min-height:36px;padding:3px 10px;cursor:pointer;
  color:var(--color-svv-ink);background:var(--color-svv-bg);
  border:1px solid var(--color-svv-line);border-radius:6px}
.fav-bascule-b--actif{color:var(--color-svv-bg);background:var(--color-svv-red);
  border-color:var(--color-svv-red)}
.fav-montant-champ{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:6px 0 0}
.fav-unite{font-size:.82rem;color:var(--color-svv-muted)}

.fav-sr{position:absolute;top:0;left:0;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;
  clip-path:inset(50%);white-space:nowrap;border:0}

/* Ecran etroit : la frise DEFILE, rien ne se superpose et rien ne se replie (Arno). Les bulles et les
   detachements se recadrent pour ne pas sortir de l'ecran. */
@media (max-width:600px){
  .fav-ajout-ligne{flex-direction:column;align-items:stretch}
  .fav-label{min-width:0}
  .fav-champ{width:100%}
  .fav-bulle{max-width:100%}
  /* ⚠️ LE RESERVOIR NE DEFILE PAS LATERALEMENT : ses cartes se mettent les unes sous les autres, pleine
     largeur. Quatorze cartes de 150 px sur un telephone auraient demande un second defilement horizontal,
     a cote de celui de la frise — deux conteneurs qui defilent, exactement ce qu'Arno a fait reparer. */
  .fav-carre--reserve{width:100%}
}
/* 🔴🔴 (Arno, 13/12/2026, migration 556) CE QUE LES COLLEGUES ONT AJOUTE OU MODIFIE, pour le createur — en fin de feuille : ces regles l'emportent
   sur les couleurs de type. Un point : ROUGE PLEIN, toujours (plus seulement au survol). Un carre : cadre ROUGE EPAIS de 4 px — distinct du contour
   rouge de 2 px d'une etape a valider ; le "i" rouge (une information presente) ne change pas. La fenetre du point dit en tete qui et quand ;
   sous le carre, une mention discrete. */
.fav-point.fav-point--tiers{background:var(--color-svv-red);border-color:var(--color-svv-red)}
.fav-carre.fav-carre--tiers,.fav-carre.fav-carre--tiers:hover,.fav-carre.fav-carre--tiers:focus-within{border:4px solid var(--color-svv-red)}
.fav-bulle-tiers{margin:0 0 2px;font-size:.72rem;font-weight:800;color:var(--color-svv-red)}
.fav-tiers-mention{display:block;margin:2px 0 0;font-size:.66rem;line-height:1.25;text-align:center;font-weight:600;color:var(--color-svv-red);overflow-wrap:anywhere}
/* Le bouton fin a 3 etats, au bout de la ligne de tete de la frise ("Cree par ... le ...").
   ORDINATEUR : 20 px visibles, et 2 px de marge negative en haut et en bas : la ligne garde sa hauteur, le bouton n'en ajoute aucune.
   TELEPHONE : il passe sous le texte ; 28 px visibles, une cible de 44 px (le pseudo-element, 8 px de part et d'autre), 16 px entre deux
   rangees de libelles et 8 px sous le texte : deux zones voisines se touchent sans se recouvrir (la regle des points, Arno, 26/10/2026). */
.fav-tete-frise{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;margin:0 0 6px}
.fav-tete-frise .fav-cree-par{margin:0;flex:1 1 16rem;min-width:0}
.fav-tete-frise--seul{justify-content:flex-end}
.fav-nouv{display:inline-flex;flex-wrap:wrap;align-items:center;gap:16px 4px;max-width:100%;min-width:0}
.fav-nouv-btn{position:relative;min-height:20px;padding:1px 8px;border-radius:999px;border:1px solid var(--color-svv-line-strong);
  background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-size:.72rem;font-weight:600;line-height:1.2;cursor:pointer;white-space:nowrap}
.fav-nouv-btn::before{content:'';position:absolute;left:0;right:0;top:-8px;bottom:-8px}
.fav-nouv-btn--choisi{background:var(--color-svv-red);border-color:var(--color-svv-red);color:var(--color-svv-blanc)}
/* (Arno, 17/12/2026) "Non vues (0)" repasse en trame blanche : la trame des boutons non choisis ; un bord d'encre garde le choix visible */
.fav-nouv-btn--choisi.fav-nouv-btn--zero{background:var(--color-svv-surface);border-color:var(--color-svv-ink);color:var(--color-svv-ink)}
.fav-nouv-btn:focus-visible{outline:2px solid var(--color-svv-ink);outline-offset:2px}
@media (min-width:601px){ .fav-tete-frise .fav-nouv{margin-block:-2px} }
@media (max-width:600px){ .fav-nouv-btn{min-height:28px;white-space:normal;text-align:left} }
/* (Arno, 17/12/2026, 576) "Vu" : petit, rouge sur la trame de la carte, centre sous le carre, a gauche dans la fenetre epinglee ; une cible
   agrandie (le pseudo-element) ; au telephone, 28 px visibles. L'erreur, en rouge, dessous. */
.fav-vu{display:flex;flex-direction:column;align-items:center;gap:2px;margin:3px 0 0}
.fav-vu--bulle{align-items:flex-start;margin:2px 0 6px}
.fav-vu-btn{position:relative;min-height:22px;padding:1px 12px;border-radius:999px;border:1px solid var(--color-svv-red);background:var(--color-svv-surface);
  color:var(--color-svv-red);font:inherit;font-size:.72rem;font-weight:700;line-height:1.2;cursor:pointer}
.fav-vu-btn::before{content:'';position:absolute;left:-6px;right:-6px;top:-6px;bottom:-6px}
.fav-vu-btn:hover{background:var(--color-svv-red);color:var(--color-svv-blanc)}
.fav-vu-btn:focus-visible{outline:2px solid var(--color-svv-ink);outline-offset:2px}
.fav-vu-btn:disabled{opacity:.6;cursor:progress}
.fav-vu-erreur{font-size:.66rem;line-height:1.25;font-weight:600;color:var(--color-svv-red);text-align:center;overflow-wrap:anywhere}
.fav-vu--bulle .fav-vu-erreur{text-align:left}
@media (max-width:600px){ .fav-vu-btn{min-height:28px} }
`;

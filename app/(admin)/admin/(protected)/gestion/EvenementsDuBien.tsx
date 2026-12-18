'use client';

import { texteOuvertPar, type OuvreurEvenement } from '../../../../lib/gestion/ouvreurEvenement';
import { useCallback, useEffect, useRef, useState } from 'react';
/* 🔴 MODULE PUR UNIQUEMENT : ce composant vit dans le navigateur (incident du 24/09/2026). */
import { motEtape, type TypeEtape } from '../../../../lib/gestion/mongaEtape';
/* 🔴 LOT URGENCE-EVENEMENT, POINT 2 — le mot d'un niveau, depuis la SOURCE UNIQUE. Module PUR. */
import { motUrgence } from '../../../../lib/gestion/evenementQualite';
import { CalageSansDefilerLaPage, FriseAvancement } from './FriseAvancement';
import { garderLeBlocEnPlace } from './garderLeBlocEnPlace';
/* 🔴 LOT EVENEMENT-MINIMALISTE, POINT 3 — le MÊME formulaire que la vue de l'événement, jamais une copie. */
import { FormulaireCarte } from './CarteVive';
/**
 * 🔴🔴 LOT URGENCE-EVENEMENT, POINT 3b — LE MÊME SÉLECTEUR QUE LA CARTE, « AU MÊME COMPOSANT » (Arno), et c'est
 * pour cela qu'il vit dans son propre fichier plutôt que dans `CarteVive` : il porte sa feuille avec lui, parce
 * que celle de `CarteVive` vit dans `GestionVue` et n'est pas injectée sur une fiche de bien.
 */
import { SelecteurUrgence } from './SelecteurUrgence';
import { ecouterElementsVus, ecouterVisites } from './visiteEvenement';
import {
  enAlerte, MESSAGE_ALERTE_COLLABORATEUR, nomsDesAuteurs, phraseNouveautes, remonterLesAlertes, resumeASignaler, type ResumeNouveautes,
} from '../../../../lib/gestion/nouveautesCollegues';
import { ModaleIssue } from '../location/ModaleIssue';
import { motCategorie } from '../../../../lib/gestion/evenementQualite';
import {
  motCloture, motDuAu, motOuverture, motPeriode, motRattacheDepuis, motReouvertures, nbReouvertures, ordreDesEnCours, ordreHistorique,
  type PeriodeLue,
} from '../../../../lib/gestion/historiqueEvenements';
/* 🔴🔴 (Arno, 10/12/2026) le bouton « Créer un événement » vit sur la ligne de titre de ce bloc : sa fenêtre (le MÊME formulaire
   que depuis un mail, sans mail), et ses mots, qui viennent du module PUR. */
import { FenetreEvenementBien } from './FenetreEvenementBien';
import { AIDE_CREER_UN_EVENEMENT, MOT_CREER_UN_EVENEMENT, motEvenementCree } from '../../../../lib/gestion/evenementSansMail';

/**
 * ══ 🔴🔴 (Arno, 11/12/2026) LES FRISES DES ÉVÉNEMENTS CLOS NE FONT JAMAIS DÉFILER LA PAGE ══════════════════════════════════════
 *
 * RÉPONSE D'ARNO, mot pour mot : « la fiche ne doit PAS descendre jusqu'au bas de l'historique. On rétablit exactement le
 * comportement en place depuis le 06/10 et avant le commit 5799e663 (historique déplié) : à l'ouverture ordinaire d'une fiche
 * (sans événement visé), la page se place comme avant. L'historique reste déplié par défaut, mais le calage des frises des
 * événements clos ne doit plus jamais faire défiler la page (calage horizontal seulement, comme ta correction 0d976cc1). »
 *
 * Avant 5799e663, l'historique s'ouvrait replié : aucune frise close ne se montait, et seules les frises EN COURS se calaient — en
 * faisant descendre la page jusqu'à elles quand elles n'étaient pas à l'écran (comportement d'avant, inchangé). Déplié, chaque
 * frise close se calait à son tour et tirait la page jusqu'au bas de l'historique (bien d'essai : 3 785 px au lieu de 3 151 ;
 * lot 487 : 1 823 au lieu de 1 808 — mesuré en recette). La référence fournie aux frises de l'historique est donc TOUJOURS vraie :
 * elles se calent sur leur piste seule (`calerSurUneFois(…, true)`), en tout temps — pas seulement pendant l'arrivée sur un
 * événement visé. Les frises en cours, elles, gardent la référence `arrivee` du bloc : comme avant hors arrivée.
 */
const CALAGE_TOUJOURS_HORIZONTAL: { readonly current: boolean } = { current: true };

/** 🔴🔴 (Arno, 13/12/2026) le titre du bloc : « Événement(s) en cours » (« Événements » jusqu'au 13/12). */
export const MOT_TITRE_EVENEMENTS = 'Événement(s) en cours';

/**
 * ⚠️ LE TYPE DU DÉTAIL VIENT DU **COMPOSANT**, ET NON DU DÉPÔT — et c'est une garde du dépôt qui l'a imposé.
 * Un premier jet écrivait `import type { CarteDetail } from '.../carteRepo'` : l'épreuve « aucun des deux
 * écrans n'importe un dépôt » l'a refusé. L'import de TYPE est pourtant effacé à la compilation et ne crée
 * aucune arête dans le graphe — mais la garde est TEXTUELLE, et c'est ce qui fait sa force : elle ne demande
 * pas à celui qui la lit de juger si tel import est « vraiment » dangereux. Le prendre ici ne coûte rien et
 * ferme la question.
 */
type DetailEvenement = Parameters<typeof FormulaireCarte>[0]['detail'];

/**
 * ══ 🔴🔴 LOT MONGA-2, POINT 4 — LE BLOC « ÉVÉNEMENTS » DE LA FICHE D'UN BIEN ═════════════════════════════════════
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * DEMANDE D'ARNO (06/10/2026), mot pour mot : « Dans la fiche du BIEN, UNIQUEMENT si le bien a au moins un
 * événement : un bloc “Événements” placé juste au-dessus du moteur Historique. Les événements en cours sont
 * dépliés avec leur frise, les clos sont repliés (une ligne : titre, dates, dernière étape). Rien d'autre ne
 * bouge dans la fiche (preuve d'empreintes sur une fiche sans événement : identique). »
 *
 * ═══ 🔴🔴 « UNIQUEMENT SI » EST UNE RÈGLE DE RENDU, PAS UNE PRÉFÉRENCE ══════════════════════════════════════════
 *
 * Ce composant rend `null` — rien, pas même un conteneur vide — tant que la liste est vide OU en cours de
 * lecture. C'est ce qui tient la promesse « rien d'autre ne bouge dans la fiche » : une fiche sans événement
 * doit avoir EXACTEMENT la même empreinte qu'avant ce lot, et un `<section>` vide, même sans texte, déplacerait
 * ce qui suit d'une marge.
 *
 * ⚠️ ET IL NE REND RIEN NON PLUS PENDANT LE CHARGEMENT : afficher « Lecture… » puis disparaître ferait sauter la
 * page à chaque ouverture de fiche, sur l'immense majorité des biens qui n'ont aucun événement.
 *
 * ═══ 🔴🔴 (Arno, 10/12/2026) SUR LA FICHE DU BIEN, LA LIGNE DE TITRE EST DÉSORMAIS TOUJOURS LÀ ═══════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « il faut placer le bouton "créer un événement" justifié à droite de la ligne
 * [ÉVÉNEMENTS 1] et le bouton doit être sous trame rouge avec écriture blanche ». Et, pour un bien sans aucun
 * événement : « la ligne “ÉVÉNEMENTS 0” s'affiche quand même, avec le bouton à droite, pour qu'il soit toujours
 * accessible ».
 *
 * C'EST SA DÉCISION, ET ELLE REMPLACE POUR LA FICHE DU BIEN LE « UNIQUEMENT SI » DU 06/10/2026 : dès que la fiche passe
 * `onEvenementCree`, ce bloc rend sa ligne de titre — le titre et son compteur à gauche, le bouton à droite — qu'il y
 * ait des événements ou non, et dès le montage (la ligne ne « saute » donc pas : elle est là avant la réponse, sans
 * nombre tant qu'il n'est pas su). SANS ce rappel, tout ce qui est écrit ci-dessus vaut encore, à la lettre : rien.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

interface EvenementDuBien {
  id: number;
  reference: string;
  objet: string;
  etat: string;
  ouvertLe: string;
  /** 🔴🔴 (Arno, 27/11/2026, 09h48) qui a ouvert l'événement ; absent : réponse d'avant. */
  ouvreur?: OuvreurEvenement;
  /** 🔴🔴 (Arno, 13/12/2026, migration 556) ce que les collègues ont ajouté ou modifié, non vu par moi, le créateur ; absent : rien à signaler. */
  nouveautesTiers?: ResumeNouveautes;
  /** 🔴 Arno (23/10/2026) — la date de début de rattachement des mails (absente sans la migration 410). */
  rattacheDepuis?: string | null;
  traiteLe: string | null;
  /**
   * 🔴🔴 LOT ETAT-PAR-LA-FRISE — LA DATE DE LA DERNIÈRE CARTE CLÔTURE, ou `null` si l'événement est ouvert.
   *
   * C'est ELLE qu'on affiche, et plus `traiteLe` : sur GES-2026-000001, l'en-tête disait « en cours · … · clos
   * le 08/10/2026 » après que ce lot eut rendu l'événement à son état réel — la colonne gardait l'instant du
   * clic d'une fermeture dont la carte n'existe plus. Deux dates qui se contredisent sur la même ligne.
   *
   * ⚠️ `traiteLe` RESTE DANS LE CONTRAT, et n'est pas retirée : elle dit QUAND quelqu'un a cliqué, ce qu'aucune
   * carte ne raconte. Elle n'est simplement plus ce qu'on écrit à côté de « clos ».
   */
  closLe: string | null;
  clos: boolean;
  nbEtapes: number;
  derniereEtapeType: TypeEtape | null;
  derniereEtapeLe: string | null;
  /** 🔴 LOT EVENEMENT-MINIMALISTE, POINT 1 — les références MNG reliées. Vide = pas suivi par Monga. */
  mongaRefs?: string[];
  /**
   * 🔴🔴 LOT URGENCE-EVENEMENT, POINT 3b — le niveau d'urgence enregistré, qui met en évidence le bon bouton du
   * sélecteur. `null` = aucun ; ABSENT = une réponse antérieure à ce lot, et le sélecteur se lit pareil.
   */
  urgence?: string | null;
  /** Arno (23/10/2026) — le type de l'événement et ses PÉRIODES (ouverture, clôture, auteurs), pour l'Historique des événements. */
  categorie?: string | null;
  periodes?: PeriodeLue[];
}

export function EvenementsDuBien({
  lotCle, onGeste, onOuvrirFil, onEtatEvenement, evenementVise = null, signalRelire = 0, evenementAMontrer = null,
  onEvenementCree,
}: {
  /**
   * ══ 🔴🔴 (Arno, 10/12/2026) LE BOUTON « CRÉER UN ÉVÉNEMENT », SUR LA LIGNE DE TITRE, JUSTIFIÉ À DROITE ══════════════
   *
   * « il faut placer le bouton "créer un événement" justifié à droite de la ligne [ÉVÉNEMENTS 1] et le bouton doit être
   * sous trame rouge avec écriture blanche ». PRÉSENT ⇒ la ligne de titre porte le bouton (les classes du bouton
   * « Nouveau message » : rien n'est repeint ici), il ouvre la fenêtre de création sans mail, et après une création CE
   * rappel prévient la fiche, qui relit ce bloc, la bande orange et l'historique. La ligne s'affiche alors même sur un
   * bien sans événement (« ÉVÉNEMENTS 0 »), pour que le bouton soit toujours accessible.
   *
   * ⚠️ ABSENT ⇒ PAS DE BOUTON, et ce bloc est exactement celui d'avant : rien du tout sur un bien sans événement.
   */
  onEvenementCree?: (evenementId: number) => void;
  /**
   * ══ 🔴🔴 (Arno, 10/12/2026) « CRÉER UN ÉVÉNEMENT » SANS MAIL — LA FRISE NEUVE PARAÎT TOUT DE SUITE ═════════════════
   *
   * `signalRelire` est un compteur que la fiche fait avancer à chaque création : il fait RELIRE la liste, et
   * l'événement neuf — en cours, donc déplié avec sa frise — entre en tête. `evenementAMontrer` est son identifiant :
   * la fiche s'y pose UNE fois, pour qu'on le voie sans chercher.
   *
   * ⚠️ UN COMPTEUR À PART, et non le signal « l'état d'un événement a changé » : celui-là part de CE bloc à chaque
   * clôture ou réouverture, et s'en servir ici ferait relire deux fois la liste à chaque geste sur une frise.
   * ⚠️ ABSENTS ⇒ ce bloc est exactement celui d'avant.
   */
  signalRelire?: number;
  evenementAMontrer?: number | null;
  /** La clé WIPPIMMO du lot — la même identité que l'historique juste en dessous. */
  lotCle: string;
  onGeste?: (message: string) => void;
  onOuvrirFil?: (filId: number) => void;
  /**
   * 🔴🔴 LOT MARQUES-EVENEMENT-EN-COURS — « L'ÉTAT D'UN ÉVÉNEMENT DE CE BIEN VIENT DE CHANGER ».
   *
   * Ce bloc relit DÉJÀ sa propre liste ; ce signal sert à ce qu'il ne connaît pas : la bande orange de
   * l'en-tête de la fiche, et les lignes de mail qui portent la capsule « Événement ouvert ». Arno demande que
   * la bande « revienne après une réouverture, sans rechargement manuel ».
   *
   * ⚠️ ABSENT ⇒ CE BLOC EST CELUI D'AVANT, et il relit quand même sa propre liste.
   */
  onEtatEvenement?: () => void;
  /**
   * ══ 🔴🔴 LOT VIGNETTE-EVENEMENT, POINT 1 — L'ÉVÉNEMENT SUR LEQUEL ON ARRIVE ═════════════════════════════════
   *
   * Arno : le gros bouton de l'écran partagé « ouvre la fiche du bien, défile jusqu'au bloc Événements, déplie
   * cet événement et centre sa frise sur la dernière étape ».
   *
   * 🔴 LE CENTRAGE SUR LA DERNIÈRE ÉTAPE EST DÉJÀ TENU, et il n'y a rien à ajouter : `FriseAvancement` cale sur
   * `cleDOuverture` — la dernière carte réelle — UNE SEULE FOIS à son montage (lot FRISES-REPARATION). Déplier
   * l'événement monte la frise, et la frise se cale. Un second calage écrit ici l'aurait fait deux fois.
   */
  evenementVise?: number | null;
}) {
  const [evenements, setEvenements] = useState<EvenementDuBien[] | null>(null);
  const [deplies, setDeplies] = useState<ReadonlySet<number>>(new Set());
  /* 🔴🔴 (Arno, 13/12/2026, migration 556) les événements dont la fiche a été ouverte dans cette page (leur frise a enregistré la visite) :
     « une fois la fiche de l'événement ouverte, le cadre et le message disparaissent de la liste ». */
  const [visites, setVisites] = useState<ReadonlySet<number>>(new Set());
  useEffect(() => ecouterVisites((id) => setVisites((s) => (s.has(id) ? s : new Set([...s, id])))), []);
  /* 🔴🔴 (Arno, 17/12/2026, migration 576) sous la règle du « Vu » (`parVu`), la visite n'éteint plus la ligne : le dernier « Vu » dans la frise, oui
     (son signal dit jusqu'où tout est vu) ; une relecture plus récente la rallume. Sans la 576 : la visite, comme avant. */
  const [vusDeLaPage, setVusDeLaPage] = useState<ReadonlyMap<number, string>>(() => new Map());
  useEffect(() => ecouterElementsVus((v) => {
    if (v.nonVues !== 0 || v.vuJusqua === null) return;
    const jusqua = v.vuJusqua;
    setVusDeLaPage((m) => (m.get(v.evenementId) === jusqua ? m : new Map(m).set(v.evenementId, jusqua)));
  }), []);
  const nouveautesDe = (e: EvenementDuBien): ResumeNouveautes | null => (e.nouveautesTiers?.parVu === true
    ? (enAlerte(e.nouveautesTiers, vusDeLaPage.get(e.id)) ? e.nouveautesTiers : null)
    : (!visites.has(e.id) && resumeASignaler(e.nouveautesTiers) ? e.nouveautesTiers : null));
  /* 🔴🔴 (Arno, 18/12/2026) « la liste des événements de la fiche du bien suit la même règle que l'écran Événements (remontée en tête et message rouge
     « Événement modifié par un collaborateur » en bas) ». L'instant de la plus récente action non vue d'un événement en alerte — sous la règle du « Vu »
     seulement (sans la 576 : ni remontée ni message, comme l'écran Événements) —, `null` sinon. Déplié ou non : un bloc ne saute pas quand on le
     déplie ; le dernier « Vu » de sa frise l'éteint, et il reprend sa place. */
  const alerteDe = (e: EvenementDuBien): string | null => (enAlerte(e.nouveautesTiers, vusDeLaPage.get(e.id)) ? e.nouveautesTiers.derniere : null);
  /**
   * 🔴 LOT EVENEMENT-MINIMALISTE, POINT 3 — L'ÉVÉNEMENT DONT ON MODIFIE LES INFORMATIONS, et son détail chargé.
   * `null` = aucun. Le détail n'est lu qu'AU CLIC sur « Modifier » : une fiche de bien n'a pas à payer une
   * requête par événement pour un formulaire que personne n'ouvrira.
   */
  const [modifie, setModifie] = useState<{ id: number; detail: DetailEvenement } | null>(null);
  const [occupe, setOccupe] = useState(false);
  /**
   * ══ 🔴🔴 L'HISTORIQUE DES ÉVÉNEMENTS (Arno, 23/10/2026) ═════════════════════════════════════════════════════════════════
   * « Une ligne repliée “Historique des événements (N)” ; dépliée, elle liste tous les événements clôturés du bien, du plus récent
   * au plus ancien : intitulé, type, périodes, nombre de réouvertures. Chaque événement s'ouvre pour afficher sa frise complète […]
   * en lecture seule. » Et « Rouvrir », avec confirmation : une NOUVELLE période, datée du jour.
   */
  /**
   * ══ 🔴🔴 (Arno, 10/12/2026) L'HISTORIQUE DES ÉVÉNEMENTS EST DÉPLIÉ À L'OUVERTURE DE LA FICHE ══════════════════════════════
   * DEMANDE D'ARNO, mot pour mot : « Enfin, la ou les lignes d'événements dans un historique de bien doivent être déployées
   * par défaut. » Et, à la question posée sur les événements clos : « on GARDE le repli « Historique des événements (N) »,
   * mais il s'affiche DÉPLIÉ par défaut ». Le repli est donc OUVERT à l'arrivée — ce qui reste vrai.
   *
   * ══ 🔴🔴 (Arno, 13/12/2026) … MAIS CHAQUE ÉVÉNEMENT CLÔTURÉ Y EST UNE LIGNE, REPLIÉE PAR DÉFAUT ═════════════════════════════
   * DEMANDE D'ARNO, mot pour mot : « lorsque l'on ouvre un historique de bien, la frise du ou des événements en cours sont ouvertes
   * par défaut (ok c'est ce que je veux), par contre les événements qui sont clôturés doivent être affichés sur une seule ligne dans
   * la catégorie historique et non ouverts comme c'est le cas actuellement. Donc mettre tous les événements clôturés sur une seule
   * ligne et en cliquant dessus on peut ouvrir la frise construite à l'époque pour la visualiser, avec la possibilité de rouvrir
   * l'événement si besoin, si jamais l'événement doit être réactivé. »
   *   · le repli « Historique des événements (N) » reste visible et OUVERT à l'arrivée (décision du 10/12, inchangée) ;
   *   · chaque événement clôturé y est UNE ligne repliée : flèche ▸, titre, référence GES, catégorie, « du … au … », « ouvert par … » ;
   *   · un clic (ou Entrée / Espace : c'est un bouton) le déplie : le bloc d'aujourd'hui à l'identique — en-tête, périodes, frise
   *     complète en lecture seule, « Rouvrir » (le geste qui existait déjà, avec sa confirmation) ; flèche ▾ ; un nouveau clic le
   *     replie. Plusieurs peuvent être dépliés à la fois, et ce qu'on a déplié le RESTE quand le bloc se relit (après un geste) ;
   *   · l'événement VISÉ (arrivée depuis l'écran Événements), s'il est clos, est déplié et posé en haut — comme avant.
   * D'où, de nouveau, l'ensemble des événements DÉPLIÉS (vide au départ) — celui du 23/10, avant le 10/12 —, et non plus celui des
   * événements repliés à la main. Seuls les événements CLÔTURÉS changent : les en cours restent dépliés, sans aucun changement.
   * CE QUE C'ÉTAIT : du 10/12 (5799e663) au 13/12, chaque événement clos dépliait sa frise dès l'arrivée ; avant le 10/12, le repli
   * lui-même était fermé (décision du 23/10/2026 : « Une ligne repliée “Historique des événements (N)” »).
   * ⚠️ LA FICHE REMONTE CE BLOC À CHAQUE BIEN OUVERT (elle repasse par « Chargement… », `Annuaire.tsx`) : « à l'ouverture de
   * la page » est donc l'état initial, sans effet à écrire.
   *
   * ══ 🔴🔴 (Arno, 13/12/2026, second lot) … ET LE REPLI LUI-MÊME EST DE NOUVEAU FERMÉ À L'ARRIVÉE ══════════════════════════════════
   * DEMANDE D'ARNO, mot pour mot : « La ligne d'historique doit avoir cette apparence par défaut [replié] avec le nombre de lignes que
   * cette catégorie contient entre parenthèses, et quand on clique dessus on voit les lignes d'événements clos. Et ensuite on a tout le
   * loisir de cliquer sur l'une de ces lignes pour la déployer si on le souhaite et rouvrir un événement si on le souhaite également. »
   *   · à l'arrivée : la seule ligne « Historique des événements (N) », REPLIÉE (N = les événements clôturés) ;
   *   · un clic (ou Entrée / Espace) l'ouvre : les lignes des clos, chacune repliée (règle ci-dessus, inchangée) ;
   *   · l'événement VISÉ, s'il est clos, ouvre le repli ET sa ligne (l'effet plus bas : `setHistoriqueOuvert(true)` + `historiqueDeplies`).
   * Ce qui change : la valeur de départ (vrai du 10 au 13/12). Arno demande LUI-MÊME ce repliage par défaut.
   */
  const [historiqueOuvert, setHistoriqueOuvert] = useState(false);
  const [historiqueDeplies, setHistoriqueDeplies] = useState<ReadonlySet<number>>(new Set());
  const [aRouvrir, setARouvrir] = useState<EvenementDuBien | null>(null);
  const [refusRouvrir, setRefusRouvrir] = useState<string | null>(null);
  /** 🔴🔴 (Arno, 13/12/2026) l'événement qu'on vient de rouvrir, où la fiche se pose (voir l'effet `poseRouvert`) ; `jeton` : une pose par
      réouverture, même du même événement. */
  const [rouvertAPoser, setRouvertAPoser] = useState<{ id: number; jeton: number } | null>(null);
  /** 🔴🔴 (Arno, 10/12/2026) la fenêtre « Créer un événement » (sans mail) est-elle ouverte, et le compte rendu de la dernière création. */
  const [creationOuverte, setCreationOuverte] = useState(false);
  const [motCreation, setMotCreation] = useState<string | null>(null);
  /**
   * La liste n'a pas pu être lue. Sans le bouton, cela ne change rien (le bloc ne rend rien, comme avant). Avec lui, la
   * ligne de titre est là : elle ne dit alors AUCUN nombre — « ÉVÉNEMENTS 0 » affirmerait que le bien n'en a pas.
   */
  const [lectureRatee, setLectureRatee] = useState(false);

  const charger = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/admin/gestion/biens/evenements?bien=${encodeURIComponent(lotCle)}`, { cache: 'no-store' });
      const d = (await res.json()) as { etat?: string; evenements?: EvenementDuBien[] };
      setLectureRatee(d.etat !== 'ok');
      setEvenements(d.etat === 'ok' ? (d.evenements ?? []) : []);
    } catch {
      /* ⚠️ UN ÉCHEC SE TAIT ICI, et c'est délibéré : ce bloc est un PLUS sur la fiche d'un bien. Une bannière
         d'erreur en travers d'une fiche qu'on ouvrait pour autre chose ferait plus de mal que l'absence. */
      setLectureRatee(true);
      setEvenements([]);
    }
  }, [lotCle]);

  /* 🔴🔴 (Arno, 10/12/2026) `signalRelire` : un événement vient d'être créé par le bouton de la fiche — la liste est relue. */
  useEffect(() => { void charger(); }, [charger, signalRelire]);

  /**
   * « Rouvrir » : la carte « Réouverture » par la route de la frise — le geste qui existait déjà (Réouverture, lot
   * CLOTURE-REOUVERTURE). La route la DATE DU JOUR elle-même (une borne ne se date pas à la main) : c'est la nouvelle période.
   */
  const rouvrir = useCallback(async (e: EvenementDuBien): Promise<void> => {
    if (occupe) return;
    setOccupe(true); setRefusRouvrir(null);
    try {
      const res = await fetch(`/api/admin/gestion/evenements/${e.id}/frise`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'reouverture', texte: null, titre: null, montantCents: null, pieceNom: null }),
      });
      const d = (await res.json().catch(() => ({}))) as { etat?: string; erreur?: string };
      if (!res.ok || d.etat !== 'ok') { setRefusRouvrir(d.erreur ?? 'Réouverture impossible.'); return; }
      setARouvrir(null);
      /* 🔴🔴 (Arno, 13/12/2026) rouvert, il QUITTE l'Historique — et il y oublie son état déplié : clos de nouveau un jour, il y
         reviendra replié, comme tout événement qui entre dans l'Historique (règle du 13/12 au matin). Dans les en cours, il arrive
         EN TÊTE (`ordreDesEnCours`), déplié avec sa frise (l'effet « les en cours sont dépliés », à la relecture qui suit). */
      setHistoriqueDeplies((x) => { if (!x.has(e.id)) return x; const n = new Set(x); n.delete(e.id); return n; });
      /* … et la fiche s'y posera, titre visible à 72 px, dès qu'il sera déplié en tête (Arno, 13/12/2026 — l'effet `poseRouvert`) */
      setRouvertAPoser((p) => ({ id: e.id, jeton: (p?.jeton ?? 0) + 1 }));
      onGeste?.(`Événement ${e.reference} rouvert : une nouvelle période commence aujourd’hui.`);
      await charger();
      onEtatEvenement?.();
    } catch {
      setRefusRouvrir('Réouverture impossible : le serveur n’a pas répondu.');
    } finally {
      setOccupe(false);
    }
  }, [occupe, onGeste, onEtatEvenement, charger]);

  /**
   * ══ 🔴🔴 LOT EVENEMENT-MINIMALISTE, POINT 3 — LES DEUX GESTES RAPATRIÉS DEPUIS L'ÉCRAN PARTAGÉ ═════════════
   *
   * Arno a accordé le retrait du bloc sous la vignette de l'écran partagé, à condition que « tout ce qui est
   * retiré reste disponible sur la fiche du bien : la frise, la proposition “Clôturer cet événement ?” et le
   * “Modifier” des informations de l'événement (ajoute-les dans le bloc Événements de la fiche s'ils n'y sont
   * pas) ». La frise y était déjà ; les deux autres arrivent ici.
   *
   * 🔴 LA MÊME PORTE D'ÉCRITURE QUE LA VUE DE L'ÉVÉNEMENT : `PATCH /evenements/[id]`, celle de
   * `changerEtatEvenement` et de `modifierEvenement`. Même journal, même réversibilité — rouvrir un dossier est
   * un geste normal, pas une réparation.
   */
  const ecrire = useCallback(async (id: number, corps: unknown, succes: string): Promise<void> => {
    if (occupe) return;
    setOccupe(true);
    try {
      const res = await fetch(`/api/admin/gestion/evenements/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps),
      });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; erreur?: string };
      if (!res.ok || d.ok !== true) { onGeste?.(d.erreur ?? 'Modification impossible.'); return; }
      onGeste?.(succes);
      setModifie(null);
      await charger();
    } catch {
      onGeste?.('Modification impossible : le serveur n’a pas répondu.');
    } finally {
      setOccupe(false);
    }
  }, [occupe, onGeste, charger]);

  /**
   * 🔴 LE DÉTAIL N'EST LU QU'AU CLIC SUR « MODIFIER » — chargement paresseux, comme la carte vivante depuis le
   * lot 4c. Une fiche de bien n'a pas à payer une requête par événement pour un formulaire que personne
   * n'ouvrira.
   */
  const ouvrirModification = useCallback(async (id: number): Promise<void> => {
    try {
      const res = await fetch(`/api/admin/gestion/evenements/${id}`, { cache: 'no-store' });
      if (!res.ok) { onGeste?.('Lecture impossible.'); return; }
      setModifie({ id, detail: (await res.json()) as DetailEvenement });
    } catch {
      onGeste?.('Lecture impossible : le serveur n’a pas répondu.');
    }
  }, [onGeste]);

  /**
   * ══ 🔴🔴 LOT VIGNETTE-EVENEMENT, POINT 3 — OUVRIR LA FICHE DU BIEN ÉTEINT L'EFFET ═══════════════════════════
   *
   * Arno : l'effet « mis à jour par Monga » s'éteint quand ce collaborateur « ouvre la fiche du bien concerné
   * (PAR N'IMPORTE QUEL CHEMIN) ». Ce bloc n'existe QUE sur une fiche de bien, et il n'est monté que si le bien
   * a au moins un événement : être ici, c'est avoir ouvert la fiche.
   *
   * 🔴 LA MÊME PORTE QUE LE CLIC SUR UNE VIGNETTE (`POST /evenements/vus`), avec une liste au lieu d'un
   * identifiant. Deux portes auraient écrit deux dates, et l'effet se serait éteint ici sans s'éteindre là.
   *
   * ⚠️ UNE SEULE FOIS PAR LISTE D'ÉVÉNEMENTS, et le verrou est une clé — pas un booléen : la fiche se relit
   * après un changement d'état, et l'on ne veut pas réécrire à chaque relecture. Mais si la LISTE change (un
   * événement nouvellement rattaché), il faut bien le marquer lui aussi.
   *
   * ⚠️ L'ÉCHEC SE TAIT : marquer vu est un geste de confort. Une bannière en travers d'une fiche qu'on ouvrait
   * pour autre chose ferait plus de mal que l'effet qui reste allumé.
   */
  const marques = useRef('');
  useEffect(() => {
    if (evenements === null || evenements.length === 0) return;
    const ids = evenements.map((e) => e.id).sort((a, b) => a - b);
    const cle = ids.join(',');
    if (marques.current === cle) return;
    marques.current = cle;
    void fetch('/api/admin/gestion/evenements/vus', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    }).catch(() => undefined);
  }, [evenements]);

  /**
   * 🔴 LES EN COURS SONT DÉPLIÉS, LES CLOS REPLIÉS (Arno). Posé une fois, à l'arrivée des données — et non
   * recalculé à chaque rendu, sans quoi replier un événement en cours le rouvrirait aussitôt.
   */
  useEffect(() => {
    if (evenements === null) return;
    /**
     * 🔴 LOT VIGNETTE-EVENEMENT — L'ÉVÉNEMENT VISÉ EST DÉPLIÉ, MÊME S'IL EST CLOS. On vient de cliquer un bouton
     * qui promet de l'ouvrir : le laisser replié parce qu'il est clos tiendrait la lettre de la règle (« les clos
     * restent repliés ») contre son esprit — cette règle vaut pour ce qu'on n'a pas demandé.
     */
    const ouverts = new Set(evenements.filter((e) => !e.clos).map((e) => e.id));
    if (evenementVise !== null && evenements.some((e) => e.id === evenementVise && !e.clos)) ouverts.add(evenementVise);
    setDeplies(ouverts);
    /* Arno (23/10/2026) — un événement visé mais CLOS vit dans l'Historique : on l'y déplie.
       🔴🔴 (Arno, 13/12/2026) les clos y sont des lignes repliées : le visé est AJOUTÉ aux dépliés — lui seul ; les autres gardent
       l'état qu'on leur a donné. */
    if (evenementVise !== null && evenements.some((e) => e.id === evenementVise && e.clos)) {
      setHistoriqueOuvert(true);
      setHistoriqueDeplies((x) => { if (x.has(evenementVise)) return x; const n = new Set(x); n.add(evenementVise); return n; });
    }
  }, [evenements, evenementVise]);

  /**
   * ══ 🔴🔴 LOT VIGNETTE-EVENEMENT, POINT 1 — SE POSER SUR L'ÉVÉNEMENT VISÉ ═════════════════════════════════════
   *
   * ⚠️ UNE SEULE FOIS, ET LE VERROU EST ICI. Sans lui, chaque relecture du bloc — un changement d'état, un geste
   * sur la frise — ramènerait la page sur l'événement, et l'on perdrait l'endroit qu'on regardait. Même règle,
   * et même raison, que le calage de la frise (lot FRISES-REPARATION).
   *
   * ⚠️ `block: 'start'` : on veut voir l'événement ET ce qui le suit, pas le centrer au milieu d'un écran dont la
   * moitié haute serait vide.
   *
   * ⚠️ SANS `behavior: 'smooth'`, ET C'EST MESURÉ. Premier jet avec la douceur : le défilement partait de 0 et
   * s'arrêtait à 459 px pour une cible à 1078 — à mi-chemin. Une animation de défilement est pilotée par les
   * images du navigateur, et elle s'interrompt dès que la page cesse d'en produire. Le bouton PROMET d'arriver
   * sur l'événement ; arriver à moitié est pire que d'arriver sec. Même arbitrage que le défilement continu des
   * frises (lot FRISES-REPARATION), et pour la même raison.
   */
  const pose = useRef(false);
  const ancres = useRef(new Map<number, HTMLLIElement | null>());
  /**
   * ══ 🔴🔴 (Arno, 11/12/2026) « REFAIRE FONCTIONNER CELA COMME AVANT » — L'ARRIVÉE SUR L'ÉVÉNEMENT VISÉ TIENT ═══════════════
   *
   * DEMANDE D'ARNO, mot pour mot : « lorsque je double-clique ou que je clique sur le bouton rouge pour me rendre dans la fiche
   * historique d'un bien sur le détail de la frise de l'événement sélectionné, comme cela le faisait avant, ça ne marche
   * plus ! »
   *
   * La pose ci-dessous se faisait bien, mais deux choses défaisaient l'arrivée APRÈS elle (mesuré en recette) :
   *   · les frises qui se calent sur leur dernière étape faisaient défiler la PAGE quand elles n'étaient pas à l'écran — depuis
   *     que l'Historique des événements est déplié (10/12/2026), les frises closes, tout en bas, tiraient la fiche jusqu'à
   *     elles ⇒ `arrivee` : tant qu'elle dure, les frises de ce bloc se calent à l'horizontale seulement
   *     (`CalageSansDefilerLaPage`) ;
   *   · la frise d'un événement placé AU-DESSUS du bloc visé arrive après la pose et le repousse (205 px sur le lot 315) ⇒
   *     `garde` : le bloc visé est reposé s'il a bougé, jusqu'au premier geste ou 20 s (`garderLeBlocEnPlace`).
   * L'arrivée prend fin au premier geste, après la durée de garde, ou tout de suite si l'événement visé n'est pas sur ce bien.
   * ⚠️ SANS ÉVÉNEMENT VISÉ, RIEN DE TOUT CELA : `arrivee` est faux dès le départ, aucune garde ne tourne, et la fiche s'ouvre
   * exactement comme avant.
   */
  const arrivee = useRef(evenementVise !== null);
  const garde = useRef<(() => void) | null>(null);
  useEffect(() => () => { garde.current?.(); }, []);
  useEffect(() => {
    /* ⚠️ ON ATTEND QUE L'ÉVÉNEMENT SOIT DÉPLIÉ : sa frise se monte alors, et la page cesse de bouger sous le
       défilement. Mesuré sans cette garde : on arrivait 30 px trop bas, le titre du bloc rogné. */
    if (pose.current || evenementVise === null || evenements === null) return;
    /* (Arno, 11/12/2026) l'événement visé n'est pas sur ce bien : il n'y a pas d'arrivée, les frises se calent comme avant */
    if (!evenements.some((e) => e.id === evenementVise)) { arrivee.current = false; return; }
    /* (Arno, 13/12/2026) un événement de l'Historique est déplié s'il est parmi les dépliés (le visé y est ajouté), repli ouvert */
    const deplieDansLHistorique = historiqueOuvert && historiqueDeplies.has(evenementVise)
      && evenements.some((e) => e.id === evenementVise && e.clos);
    if (!(deplies.has(evenementVise) || deplieDansLHistorique)) return;
    const el = ancres.current.get(evenementVise);
    if (el === null || el === undefined) return;
    pose.current = true;
    el.scrollIntoView({ block: 'start' });
    garde.current = garderLeBlocEnPlace(() => ancres.current.get(evenementVise) ?? null, {
      surArret: () => { arrivee.current = false; },
    });
  }, [evenementVise, evenements, deplies, historiqueOuvert, historiqueDeplies]);

  /**
   * 🔴🔴 (Arno, 10/12/2026) SE POSER SUR L'ÉVÉNEMENT QUI VIENT D'ÊTRE CRÉÉ — une fois par événement créé (le verrou est son
   * identifiant, pas un booléen : on peut en créer deux de suite), et seulement quand sa frise est montée (il est déplié),
   * pour la même raison que ci-dessus : la page cesse alors de bouger sous le défilement. Sans animation, comme ci-dessus.
   */
  const montre = useRef<number | null>(null);
  useEffect(() => {
    if (evenementAMontrer === null || montre.current === evenementAMontrer || evenements === null) return;
    if (!deplies.has(evenementAMontrer)) return;
    const el = ancres.current.get(evenementAMontrer);
    if (el === null || el === undefined) return;
    montre.current = evenementAMontrer;
    el.scrollIntoView?.({ block: 'start' });
  }, [evenementAMontrer, evenements, deplies]);

  /**
   * ══ 🔴🔴 (Arno, 13/12/2026) … ET SUR L'ÉVÉNEMENT QU'ON VIENT DE ROUVRIR ═══════════════════════════════════════════════════════════
   *
   * RÉPONSE D'ARNO : « la fiche se pose sur l'événement rouvert avec son TITRE visible à 72 px, exactement comme après la création d'un
   * événement ». C'est la pose ci-dessus, à l'identique : `block: 'start'`, sans animation, la marge de 72 px de `.evb-item`, une fois que
   * le bloc rouvert est déplié EN TÊTE des en cours (sa frise montée). Une pose par réouverture : le verrou est un JETON, car on peut rouvrir
   * deux fois le même événement (l'identifiant, verrou de la création, ne le permettrait pas).
   * CE QUE C'ÉTAIT (mesuré en recette) : seul le calage de sa frise (`scrollIntoView` « nearest ») remontait la page — jusqu'à la frise,
   * son titre caché au-dessus de l'écran (bloc de −158 à 214 px). Posé d'abord en haut, le bloc laisse sa frise à l'écran : son calage ne
   * fait plus défiler la page.
   */
  const poseRouvert = useRef(0);
  useEffect(() => {
    if (rouvertAPoser === null || poseRouvert.current === rouvertAPoser.jeton || evenements === null) return;
    if (!deplies.has(rouvertAPoser.id) || !evenements.some((e) => e.id === rouvertAPoser.id && !e.clos)) return;
    const el = ancres.current.get(rouvertAPoser.id);
    if (el === null || el === undefined) return;
    poseRouvert.current = rouvertAPoser.jeton;
    el.scrollIntoView?.({ block: 'start' });
  }, [rouvertAPoser, evenements, deplies]);

  /**
   * ══ 🔴🔴 LOT EVENEMENT-MINIMALISTE, POINT 1 — LES TROIS BOUTONS D'ÉTAT SONT RETIRÉS ═════════════════════════
   *
   * ACCORD D'ARNO (07/10/2026) : « retire les boutons “À traiter / En cours / Traité” (ils ne servent à rien).
   * […] L'état existant en base n'est pas modifié. »
   *
   * 🔴 CE QUI DISPARAÎT EST UNE **PORTE D'ÉCRITURE**, PAS UNE DONNÉE. L'état reste lu à onze endroits, recensés
   * avant le retrait et donnés à Arno : le tri de la liste des événements (`fileRepo`), le texte de la vignette
   * (écran partagé et plein écran), le filtre « Événement ouvert » de l'historique et la capsule de chaque
   * ligne de mail (`historiqueRepo`), le tri du bloc Événements et son `clos` (`historiqueBienRepo`), le
   * cartouche « Événement en cours » de l'annuaire (`annuaireRepo`), les événements proposés au rattachement
   * Monga (`mongaRepo`), le tri de la recherche (`recherche`), la liste des ouverts au classement (`gestes`),
   * et la proposition de clôture (`proposerCloture`). Aucune de ces lectures ne perd sa donnée.
   *
   * ⚠️ ET IL RESTE UNE PORTE D'ÉCRITURE : celle de la vue de l'événement en plein écran (`CarteVive`), qui
   * passe par la même route. L'état ne devient donc pas immuable — il cesse d'être proposé ICI.
   */

  /* 🔴 SANS LE BOUTON : RIEN DU TOUT, ni pendant la lecture, ni sur un bien sans événement. Voir l'encadré.
     🔴🔴 (Arno, 10/12/2026) AVEC LE BOUTON (la fiche du bien) : la ligne de titre est toujours rendue — « ÉVÉNEMENTS 0 » compris. */
  if (onEvenementCree === undefined && (evenements === null || evenements.length === 0)) return null;
  const liste = evenements ?? [];
  /* Arno (23/10/2026) — un événement CLÔTURÉ quitte la liste (sa frise disparaît de la fiche) : il vit dans l'Historique. */
  /* 🔴🔴 (Arno, 10/12/2026) L'ORDRE : « du plus récent en haut au plus ancien en bas », selon la date d'OUVERTURE — pour les blocs des
     événements en cours comme pour la liste de l'Historique. L'écran le tient lui-même, sans se fier à l'ordre de la réponse.
     🔴🔴 (Arno, 13/12/2026) LES EN COURS : par leur DERNIÈRE ouverture OU RÉOUVERTURE (`ordreDesEnCours`) — un événement qu'on vient de
     rouvrir « remonte dans la catégorie "Événement(s) en cours" en première position, puisqu'il s'agit du nouvel événement le plus
     récent ». Jamais rouvert : sa date d'ouverture, l'ordre du 10/12 à l'identique. L'Historique (les clos) garde l'ordre d'ouverture. */
  /* 🔴🔴 (Arno, 18/12/2026) puis les événements EN ALERTE passent EN TÊTE de leur liste (le plus récemment modifié d'abord), quel que soit cet ordre */
  const enCours = remonterLesAlertes(ordreDesEnCours(liste.filter((e) => !e.clos)), alerteDe);
  const historique = remonterLesAlertes(ordreHistorique(liste), alerteDe);
  /* Le nombre n'est écrit que s'il est SU : ni pendant la lecture, ni après une lecture ratée (voir `lectureRatee`). */
  const compteConnu = evenements !== null && !lectureRatee;
  /* Le titre et son compteur. Seul change ce qui les entoure quand le bouton est là.
     🔴🔴 (Arno, 13/12/2026) « renommer "événement(s)" par "Événement(s) en cours" » : le mot seulement — même style (la casse vient de
     .ann-bloc-titre : « ÉVÉNEMENT(S) EN COURS N »), même place, même nombre : celui des événements EN COURS, comme avant. */
  const titre = (
    <h4 className="ann-bloc-titre" id="evb-titre">
      {MOT_TITRE_EVENEMENTS} {compteConnu && <span className="gst-compte">{enCours.length}</span>}
    </h4>
  );

  return (
    /* 🔴🔴 (Arno, 11/12/2026) pendant l'arrivée sur un événement visé, les frises de ce bloc se calent sans faire défiler la page */
    <CalageSansDefilerLaPage.Provider value={arrivee}>
    <section className="ann-bloc evb" aria-labelledby="evb-titre">
      <style>{CSS_EVENEMENTS_DU_BIEN}</style>
      {/* ══ 🔴🔴 (Arno, 10/12/2026) LA LIGNE DE TITRE : « ÉVÉNEMENTS N » À GAUCHE, « CRÉER UN ÉVÉNEMENT » À DROITE ═══════════
          « il faut placer le bouton "créer un événement" justifié à droite de la ligne [ÉVÉNEMENTS 1] et le bouton doit
          être sous trame rouge avec écriture blanche ». Le bouton porte les classes du bouton « Nouveau message » de la
          colonne de gauche (`svv-btn svv-btn-primary gst-btn`) : le rouge et le blanc viennent d'elles, en clair comme en
          sombre — rien n'est repeint ici. Il ouvre la fenêtre de création sans mail, la même qu'à son ancienne place
          (au-dessus du cadre « Période » de l'historique), où il n'est plus : un seul bouton sur la fiche.
          ⚠️ Sans `onEvenementCree`, la ligne est le seul titre, comme avant. */}
      {onEvenementCree === undefined ? titre : (
        <div className="evb-ligne-titre">
          {titre}
          <button type="button" className="svv-btn svv-btn-primary gst-btn evb-creer" data-creer-evenement=""
            title={AIDE_CREER_UN_EVENEMENT}
            onClick={() => { setMotCreation(null); setCreationOuverte(true); }}>
            {MOT_CREER_UN_EVENEMENT}
          </button>
        </div>
      )}
      {/* ⚠️ LE COMPTE RENDU EST ÉCRIT LÀ OÙ L'ON A FAIT LE GESTE (`role="status"`), juste sous la ligne du bouton : un geste
          qui écrit doit le DIRE. La frise neuve paraît juste en dessous, et la fiche s'y pose. */}
      {motCreation !== null && <p className="gst-note evb-cree-mot" role="status" data-compte-rendu-creation="">{motCreation}</p>}
      {creationOuverte && (
        <FenetreEvenementBien lotCle={lotCle}
          onFerme={() => setCreationOuverte(false)}
          onFait={(cree) => {
            setCreationOuverte(false);
            setMotCreation(motEvenementCree(cree.reference));
            onEvenementCree?.(cree.evenementId);
          }} />
      )}
      {liste.length > 0 && enCours.length === 0 && <p className="evb-aucun" data-aucun-evenement-en-cours>Aucun événement en cours.</p>}
      {/* Sur un bien sans AUCUN événement (la ligne « ÉVÉNEMENTS 0 »), rien d'autre que la ligne : ni liste, ni phrase. */}
      {liste.length > 0 && <ul className="evb-liste">
        {enCours.map((e) => {
          const ouvert = deplies.has(e.id);
          /* 🔴🔴 (Arno, 13/12/2026) un bloc DÉPLIÉ est la fiche de l'événement ouverte (sa frise montre les nouveautés en rouge) : la phrase de détail n'est
             dite que sur la ligne repliée.
             🔴🔴 (Arno, 18/12/2026) LE CADRE ROUGE, LUI, RESTE quand le bloc est déplié, jusqu'au dernier « Vu » — même règle que l'écran Événements : « déplier
             = cadre retiré » ne vaut plus, puisque seul « Vu » éteint l'alerte. Sans la 576 (la règle de la visite), rien ne change : déplié, pas de cadre. */
          const tiers = ouvert ? null : nouveautesDe(e);
          const cadre = tiers !== null || alerteDe(e) !== null;
          return (
            <li key={e.id} className={`evb-item${e.clos ? ' evb-item--clos' : ''}${cadre ? ' evb-item--tiers' : ''}`}
              ref={(el) => { ancres.current.set(e.id, el); }}>
              <button
                type="button" className="evb-tete" aria-expanded={ouvert}
                onClick={() => setDeplies((s) => {
                  const n = new Set(s);
                  if (n.has(e.id)) n.delete(e.id); else n.add(e.id);
                  return n;
                })}
              >
                <span className="evb-objet">{e.objet}</span>
                <span className="evb-bas">
                  <span className="evb-ref">{e.reference}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{e.clos ? 'clos' : 'en cours'}</span>
                  <span aria-hidden="true"> · </span>
                  {/* ⚠️ LES DATES SE DÉCOUPENT, elles ne passent pas par `Date` : le fuseau du lecteur ne doit
                      pas décaler le jour d'ouverture d'un dossier. Même règle que dans `frise.ts`. */}
                  <span>ouvert le {jourFr(e.ouvertLe)}</span>
                  {/* 🔴🔴 (Arno, 27/11/2026, 09h48) « ouvert par Prénom NOM » dans l'en-tête de l'événement */}
                  {e.ouvreur !== undefined && <><span aria-hidden="true"> · </span><span data-evb-ouvert-par>{texteOuvertPar(e.ouvreur)}</span></>}
                  {e.closLe !== null && <>
                    <span aria-hidden="true"> · </span>
                    <span>clos le {jourFr(e.closLe)}</span>
                  </>}
                  {/* 🔴 LA DERNIÈRE ÉTAPE SUR LA LIGNE REPLIÉE — c'est la demande d'Arno pour les clos, et elle
                      sert tout autant sur un en cours qu'on vient de replier. */}
                  {e.derniereEtapeType !== null && <>
                    <span aria-hidden="true"> · </span>
                    <span className="evb-etape">
                      {motEtape(e.derniereEtapeType)}
                      {e.derniereEtapeLe !== null && <> le {jourFr(e.derniereEtapeLe)}</>}
                    </span>
                  </>}
                  {/**
                    * ══ 🔴🔴 LA VIGNETTE « MONGA », AU BOUT DE LA LIGNE (Arno, point 1) ═══════════════════════
                    *
                    * « si l'événement est suivi par Monga (au moins une référence MNG reliée) : une vignette
                    * “MONGA” bien visible, fond vert, texte blanc, avec la référence au survol. »
                    *
                    * 🔴 AU BOUT, c'est-à-dire APRÈS « Intervention le … » : la ligne se lit de gauche à droite
                    * — ce qu'est le dossier, puis où il en est, puis qui le suit.
                    *
                    * ⚠️ LA RÉFÉRENCE N'EST PAS QUE DANS LE SURVOL : elle est aussi lue à voix haute. Un
                    * renseignement qui n'existe qu'au survol n'existe ni au tactile ni au clavier (CLAUDE.md
                    * §15). Le survol est un CONFORT, jamais le seul chemin.
                    *
                    * ⚠️ PLUSIEURS RÉFÉRENCES : elles sont toutes dites, séparées par une virgule. Un événement
                    * peut porter plusieurs interventions — c'est tout l'objet de `gestion_monga_lien`.
                    */}
                  {(e.mongaRefs ?? []).length > 0 && (
                    <span className="evb-monga" title={(e.mongaRefs ?? []).join(', ')}>
                      MONGA
                      <span className="evb-sr"> — suivi par Monga, {(e.mongaRefs ?? []).join(', ')}</span>
                    </span>
                  )}
                </span>
                {/* 🔴 Arno (23/10/2026) — la date de début de rattachement, quand elle diffère de l'ouverture : discrète, sous « ouvert le ». */}
                {motRattacheDepuis(e.ouvertLe, e.rattacheDepuis ?? null) !== null && (
                  <span className="evb-rattache" data-rattache-depuis="">{motRattacheDepuis(e.ouvertLe, e.rattacheDepuis ?? null)}</span>
                )}
              </button>
              {/* 🔴🔴 (Arno, 13/12/2026) ce que les collègues ont ajouté ou modifié — sous l'en-tête rouge (illisible dedans), pour le créateur */}
              {tiers !== null && <MessageNouveautes r={tiers} />}
              {ouvert && (
                <CorpsEvenementEnCours
                  evenementId={e.id} urgence={e.urgence} occupe={occupe}
                  /**
                    * 🔴 LA MÊME PORTE D'ÉCRITURE QUE LA VUE DE L'ÉVÉNEMENT : `ecrire` → `PATCH /evenements/[id]`,
                    * c'est-à-dire `modifierEvenement`. Même garde, même journal, même réversibilité. Deux portes
                    * auraient fini par écrire deux histoires dans le journal.
                    */
                  onUrgence={(u) => void ecrire(e.id, { urgence: u },
                    `Événement ${e.reference} — urgence : ${motUrgence(u).toLowerCase()}.`)}
                  detailModifie={modifie !== null && modifie.id === e.id ? modifie.detail : null}
                  onModifier={() => void ouvrirModification(e.id)}
                  onFermerModification={() => setModifie(null)}
                  onValider={(champs) => {
                    /* 🔴 LOT MARGES-MODALE-ET-LOCATAIRES-DE-L-EVENEMENT — le choix des personnes concernées part par
                       son propre appel (`{ concernes }`), PAR LA MÊME PORTE `ecrire`, puis les champs, comme avant. */
                    const { concernes, ...reste } = champs;
                    void (async () => {
                      if (concernes !== undefined) await ecrire(e.id, { concernes }, 'Personnes concernées mises à jour.');
                      await ecrire(e.id, reste, `Événement ${e.reference} mis à jour.`);
                    })();
                  }}
                  onGeste={onGeste} onOuvrirFil={onOuvrirFil}
                  /* 🔴 LOT MARQUES-EVENEMENT-EN-COURS — clore ou rouvrir depuis la frise relit CE bloc (son
                     en-tête dit « en cours » ou « clos ») ET prévient la fiche, qui porte la bande orange et
                     les lignes de mail. Sans les deux, la moitié de l'écran mentirait jusqu'au rechargement. */
                  onEtatEvenement={() => { void charger(); onEtatEvenement?.(); }}
                />
              )}
              {/* 🔴🔴 (Arno, 18/12/2026) EN BAS DU BLOC, en rouge, comme sur l'écran Événements — déplié ou non, tant qu'il reste à voir */}
              {alerteDe(e) !== null && <p className="evb-alerte-collaborateur" data-alerte-collaborateur="">{MESSAGE_ALERTE_COLLABORATEUR}</p>}
            </li>
          );
        })}
      </ul>}
      {historique.length > 0 && (
        <div className="evb-histo" data-historique-evenements>
          <button type="button" className="evb-histo-tete" aria-expanded={historiqueOuvert} onClick={() => setHistoriqueOuvert((v) => !v)}>
            <span aria-hidden="true" className={`evb-triangle${historiqueOuvert ? ' evb-triangle--ouvert' : ''}`}>▶</span>
            Historique des événements ({historique.length})
          </button>
          {historiqueOuvert && (
            <ul className="evb-liste evb-liste--histo">
              {historique.map((e) => {
                const periodes = e.periodes ?? [];
                /* 🔴🔴 (Arno, 13/12/2026) replié par défaut — une ligne ; déplié au clic, ou parce qu'il est l'événement visé. */
                const deplie = historiqueDeplies.has(e.id);
                const derniere = periodes[periodes.length - 1];
                /* La ligne repliée, et son texte COMPLET pour le survol (la ligne est coupée par « … » quand elle est trop longue). */
                const duAu = motDuAu(periodes, e.ouvertLe, e.closLe);
                const texteComplet = [e.objet, e.reference, motCategorie(e.categorie ?? null), duAu,
                  ...(e.ouvreur !== undefined ? [texteOuvertPar(e.ouvreur)] : [])].join(' · ');
                const tiersClos = deplie ? null : nouveautesDe(e);
                /* 🔴🔴 (Arno, 18/12/2026) le cadre reste quand le bloc est déplié, jusqu'au dernier « Vu » (sous la règle du « Vu ») ; la phrase, repliée seulement */
                const cadreClos = tiersClos !== null || alerteDe(e) !== null;
                return (
                  <li key={e.id} className={`evb-item evb-item--clos${cadreClos ? ' evb-item--tiers' : ''}`} data-evenement-historique={e.id}
                    ref={(el) => { ancres.current.set(e.id, el); }}>
                    <button type="button" className="evb-tete evb-tete--clos" aria-expanded={deplie} {...(deplie ? {} : { title: texteComplet })}
                      onClick={() => setHistoriqueDeplies((x) => { const n = new Set(x); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); return n; })}>
                      <span className="evb-fleche" aria-hidden="true">{deplie ? '▾' : '▸'}</span>
                      {deplie ? (
                        /* DÉPLIÉ : l'en-tête d'avant le 13/12, à l'identique, à droite de la flèche. */
                        <span className="evb-tete-texte">
                          <span className="evb-objet">{e.objet}</span>
                          <span className="evb-bas">
                            <span className="evb-ref">{e.reference}</span>
                            <span aria-hidden="true"> · </span>
                            <span data-type-evenement>{motCategorie(e.categorie ?? null)}</span>
                            <span aria-hidden="true"> · </span>
                            <span data-periodes>{periodes.length === 0 ? `ouvert le ${jourFr(e.ouvertLe)}${e.closLe ? ` · clos le ${jourFr(e.closLe)}` : ''}` : periodes.map(motPeriode).join(' · ')}</span>
                            <span aria-hidden="true"> · </span>
                            <span data-reouvertures>{motReouvertures(nbReouvertures(periodes))}</span>
                            {/* 🔴🔴 (Arno, 27/11/2026, 09h48) « ouvert par Prénom NOM » — aussi dans l'en-tête d'un événement clos */}
                            {e.ouvreur !== undefined && <><span aria-hidden="true"> · </span><span data-evb-ouvert-par>{texteOuvertPar(e.ouvreur)}</span></>}
                          </span>
                        </span>
                      ) : (
                        /* 🔴🔴 (Arno, 13/12/2026) REPLIÉ : UNE seule ligne — « titre de l'événement, référence GES, catégorie, “du JJ/MM/AAAA au
                           JJ/MM/AAAA”, “ouvert par Prénom NOM” », coupée par « … » si elle est trop longue (texte complet au survol, et dans
                           l'en-tête déplié). Mêmes classes que l'en-tête : son rouge et son blanc, rien n'est repeint. */
                        <span className="evb-ligne-close" data-ligne-close="">
                          <span className="evb-objet">{e.objet}</span>
                          <span className="evb-bas">
                            <span aria-hidden="true"> · </span>
                            <span className="evb-ref">{e.reference}</span>
                            <span aria-hidden="true"> · </span>
                            <span data-type-evenement>{motCategorie(e.categorie ?? null)}</span>
                            <span aria-hidden="true"> · </span>
                            <span data-du-au>{duAu}</span>
                            {e.ouvreur !== undefined && <><span aria-hidden="true"> · </span><span data-evb-ouvert-par>{texteOuvertPar(e.ouvreur)}</span></>}
                          </span>
                        </span>
                      )}
                    </button>
                    {tiersClos !== null && <MessageNouveautes r={tiersClos} />}
                    {deplie && (
                      <div className="evb-frise">
                        {periodes.length > 0 && (
                          <ol className="evb-periodes" data-liste-periodes>
                            {periodes.map((p, i) => (
                              <li key={`${p.du}-${i}`}>
                                <strong>Période {i + 1}</strong> — {motPeriode(p)} : {motOuverture(p, i === 0)}{motCloture(p) ? `, ${motCloture(p)}` : ''}.
                              </li>
                            ))}
                          </ol>
                        )}
                        {/* La frise COMPLÈTE, en lecture seule : étapes, dates, auteurs, commentaires, pièces — rien ne s'y écrit.
                            🔴🔴 (Arno, 11/12/2026) elle se cale TOUJOURS à l'horizontale : voir `CALAGE_TOUJOURS_HORIZONTAL`. */}
                        <CalageSansDefilerLaPage.Provider value={CALAGE_TOUJOURS_HORIZONTAL}>
                          <FriseAvancement evenementId={e.id} compact lectureSeule onGeste={onGeste} onOuvrirFil={onOuvrirFil} />
                        </CalageSansDefilerLaPage.Provider>
                        <p className="evb-gestes">
                          <button type="button" className="evb-modifier evb-rouvrir" disabled={occupe}
                            onClick={() => { setRefusRouvrir(null); setARouvrir(e); }} data-rouvrir={e.id}>Rouvrir</button>
                          {derniere !== undefined && motCloture(derniere) !== null && <span className="evb-bas"> Dernière clôture : {motCloture(derniere)}.</span>}
                        </p>
                      </div>
                    )}
                    {/* 🔴🔴 (Arno, 18/12/2026) en bas du bloc, comme pour un événement en cours */}
                    {alerteDe(e) !== null && <p className="evb-alerte-collaborateur" data-alerte-collaborateur="">{MESSAGE_ALERTE_COLLABORATEUR}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {aRouvrir !== null && (
        <ModaleIssue sorte="attention" titre="Rouvrir cet événement ?" onFermer={() => setARouvrir(null)}
          notes={[
            `${aRouvrir.reference} — ${aRouvrir.objet}`,
            'Une nouvelle période commencera aujourd’hui. L’événement revient dans la fiche et dans le bloc « Événements » de la page partagée, et sa frise reprend sur cette nouvelle période ; les périodes précédentes restent visibles.',
            ...(refusRouvrir !== null ? [refusRouvrir] : []),
          ]}
          actions={[
            { libelle: 'Annuler', onClick: () => setARouvrir(null), repere: 'annuler-rouvrir' },
            { libelle: occupe ? 'Réouverture…' : 'Rouvrir', onClick: () => { void rouvrir(aRouvrir); }, principal: true, repere: 'confirmer-rouvrir' },
          ]} />
      )}
    </section>
    </CalageSansDefilerLaPage.Provider>
  );
}

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) LE CORPS DÉPLIÉ D'UN ÉVÉNEMENT EN COURS : LA LIGNE « URGENCE » ET SES ACTIONS, PUIS LA FRISE ══════
 *
 * DEMANDE D'ARNO, mot pour mot : « Il faut que les fonctions du bloc 2 [Retirés de la frise, Interventions Monga de cet
 * événement, Modifier les informations de l'événement] soient intégrées dans la ligne de la copie 3 [ligne URGENCE]. La
 * fonction retirés de la frise ne doit être affichée que s'il y a eu des retraits, si aucun retrait ne pas afficher, pareil
 * pour la fonction "interventions Monga…". Si les 3 fonctions doivent être affichées, bien les séparer sur cette ligne.
 * L'objectif est de rendre le bloc frise d'un événement plus compact sur la hauteur. »
 *
 * ═══ CE QUE LA LIGNE PORTE ═════════════════════════════════════════════════════════════════════════════════════════════
 *   · à gauche, le sélecteur d'urgence — le même composant, à la même place sous l'en-tête (lot URGENCE-EVENEMENT, 3b) ;
 *   · à droite, trois boutons distincts, dans cet ordre : « Retirés de la frise (N) » (seulement s'il y a eu des retraits),
 *     « Interventions Monga de cet événement » (seulement si l'événement en a), « Modifier les informations de
 *     l'événement » (toujours).
 * Le panneau de chacun s'ouvre SOUS la ligne, avec le contenu et les gestes d'avant. Le bloc qui les portait sous la frise
 * n'existe plus : la frise est la dernière chose du bloc.
 *
 * ═══ 🔴 DEUX EMPLACEMENTS, ET C'EST LA FRISE QUI LES REMPLIT ═════════════════════════════════════════════════════════════
 * Les deux premiers boutons ne sont pas les miens : ce qu'ils montrent et ce qu'ils font appartient à la frise, qui a lu
 * ses éléments retirés et ses interventions, et qui tient leurs gestes (remettre, délier, relier — et la modale de
 * clôture). Ce composant ne fait donc que RÉSERVER deux emplacements — un sur la ligne, un dessous — que `FriseAvancement`
 * remplit elle-même. Tant que la frise n'est pas lue, ou si elle ne répond pas, la ligne porte l'urgence et « Modifier » :
 * ni l'un ni l'autre ne dépendent d'elle.
 *
 * ⚠️ UN COMPOSANT, ET NON TROIS LIGNES DE PLUS DANS LA BOUCLE : les emplacements sont des éléments du document, et il en
 * faut une paire PAR événement. Les tenir dans un état local à chaque bloc évite une table d'éléments indexée par
 * identifiant, qu'il aurait fallu purger à chaque repli.
 *
 * ⚠️ « MODIFIER » EST UNE BASCULE, COMME SES DEUX VOISINS : il ouvre le formulaire sous la ligne, il le referme. Avant ce
 * lot le bouton laissait sa place au formulaire, qu'on ne refermait que par son « Annuler » — qui reste. Le formulaire est
 * LE MÊME que celui de la vue de l'événement (importé, jamais recopié).
 */
/**
 * 🔴🔴 (Arno, 13/12/2026, migration 556) — LA PHRASE ROUGE d'une ligne : « 2 commentaires et 1 étape ajoutés par Alexandra DA SILVA » ; plusieurs
 * auteurs : « … par 2 collègues », leurs noms au survol ET lus à voix haute (le survol n'est jamais le seul chemin).
 */
function MessageNouveautes({ r }: { r: ResumeNouveautes }) {
  const plusieurs = new Set(r.auteurs).size > 1;
  return (
    <p className="evb-tiers" data-evb-tiers="" {...(plusieurs ? { title: nomsDesAuteurs(r) } : {})}>
      {phraseNouveautes(r)}{plusieurs && <span className="evb-sr"> : {nomsDesAuteurs(r)}</span>}
    </p>
  );
}

function CorpsEvenementEnCours({
  evenementId, urgence, occupe, onUrgence, detailModifie, onModifier, onFermerModification, onValider,
  onGeste, onOuvrirFil, onEtatEvenement,
}: {
  evenementId: number;
  urgence: string | null | undefined;
  occupe: boolean;
  onUrgence: Parameters<typeof SelecteurUrgence>[0]['onUrgence'];
  /** Le détail chargé quand le formulaire « Modifier » est ouvert sur CET événement ; `null` : il est fermé. */
  detailModifie: DetailEvenement | null;
  onModifier: () => void;
  onFermerModification: () => void;
  onValider: Parameters<typeof FormulaireCarte>[0]['onValider'];
  onGeste?: (message: string) => void;
  onOuvrirFil?: (filId: number) => void;
  onEtatEvenement: () => void;
}) {
  const [hoteBoutons, setHoteBoutons] = useState<HTMLElement | null>(null);
  const [hotePanneaux, setHotePanneaux] = useState<HTMLElement | null>(null);
  const formulaireOuvert = detailModifie !== null;
  return (
    <>
      {/**
        * ══ 🔴🔴 LOT URGENCE-EVENEMENT, POINT 3b — LE SÉLECTEUR D'URGENCE, PRÈS DE L'EN-TÊTE ══════════════════════
        *
        * ARNO : « Dans la fiche du bien quand un événement est en cours : le même sélecteur, AU MÊME COMPOSANT, près
        * de l'en-tête de l'événement. »
        *
        * 🔴 JUSTE SOUS L'EN-TÊTE, ET NON DEDANS : `evb-tete` EST un `<button>`, et trois boutons dans un bouton
        * seraient du HTML invalide et injouables au clavier. C'est l'arbitrage que ce module a déjà pris trois fois
        * (le menu d'un échange, la capsule de type) — on est VOISIN du repli, pas dedans. « Près de » est donc tenu à
        * la lettre : première chose sous le titre, avant la frise.
        *
        * ⚠️ `compact` : le bloc « Événements » vit dans une colonne de fiche, plus serrée que la vue de l'événement.
        * Le pas se réduit, JAMAIS la cible tactile (44 px, exigence transverse §15).
        */}
      <div className="evb-ligne-actions" data-ligne-actions="">
        <SelecteurUrgence urgence={urgence} occupe={occupe} compact onUrgence={onUrgence} />
        <div className="evb-actions" role="group" aria-label="Outils de l’événement">
          {/* L'emplacement des deux boutons de la frise. Vide, il ne prend aucune place (`display:contents`). */}
          <span className="evb-outils" ref={setHoteBoutons} data-outils-frise="" />
          <button type="button" className="evb-modifier" disabled={occupe} aria-expanded={formulaireOuvert}
            data-modifier-evenement=""
            onClick={() => { if (formulaireOuvert) onFermerModification(); else onModifier(); }}>
            Modifier les informations de l’événement
          </button>
        </div>
      </div>
      {/* SOUS LA LIGNE : les panneaux ouverts, dans l'ordre des boutons. Rien d'ouvert ⇒ aucune hauteur. */}
      <div className="evb-panneaux" data-panneaux-evenement="">
        <div className="evb-panneaux-frise" ref={setHotePanneaux} />
        {/**
          * 🔴 « MODIFIER » LES INFORMATIONS DE L'ÉVÉNEMENT (quoi / qui demande / adresse), rapatrié ici avec l'accord
          * d'Arno. C'est LE MÊME formulaire que la vue de l'événement — importé, pas recopié : une copie aurait fini
          * par proposer d'autres champs d'un côté que de l'autre.
          */}
        {detailModifie !== null && (
          <div className="evb-formulaire" data-formulaire-evenement="">
            <FormulaireCarte detail={detailModifie} occupe={occupe} onValider={onValider} onAnnuler={onFermerModification} />
          </div>
        )}
      </div>
      <div className="evb-frise">
        {/**
          * ══ 🔴🔴 LOT CLOTURE-REOUVERTURE — `onProposerCloture` A ÉTÉ DÉBRANCHÉ ═══════════════════════════════════
          *
          * Il portait la ligne « Clôturer cet événement ? » de la frise, qui fermait le dossier EN UN CLIC. ARNO
          * (08/10/2026) : « Retire la ligne ou le bouton qui permettait de fermer un événement en un seul clic
          * (ailleurs que par la carte Clôture). »
          *
          * 🔴 LA FERMETURE N'EST PAS PERDUE, ELLE A CHANGÉ DE GESTE : on pose une carte « Clôture » dans cette même
          * frise, et c'est la route de la frise qui appelle `changerEtatEvenement` — la MÊME fonction que cette ligne
          * employait. Même journal, même réversibilité.
          */}
        <FriseAvancement
          evenementId={evenementId} compact
          onGeste={onGeste} onOuvrirFil={onOuvrirFil} onEtatEvenement={onEtatEvenement}
          /* 🔴🔴 (Arno, 10/12/2026) la frise pose ses deux outils sur la ligne ci-dessus, et leurs panneaux dessous. */
          outils={{ boutons: hoteBoutons, panneaux: hotePanneaux, classeBouton: 'evb-modifier' }}
        />
      </div>
    </>
  );
}

/** `2026-09-23T17:02:00+02:00` → `23/09/2026`. PUR, par découpage — jamais un `Date`. */
export function jourFr(iso: string): string {
  const [a, m, j] = iso.slice(0, 10).split('-');
  return j === undefined ? iso : `${j}/${m}/${a}`;
}

/* ⚠️ JETONS `--color-svv-*` UNIQUEMENT, et aucun accent grave : cette feuille vit dans un litteral gabarit. */
const CSS_EVENEMENTS_DU_BIEN = `
/* (Arno, 10/12/2026) LA LIGNE DE TITRE « EVENEMENTS N » ET, JUSTIFIE A DROITE, LE BOUTON « CREER UN EVENEMENT ».
   Le titre prend toute la place libre (9999) et pousse le bouton au bord droit, a sa largeur naturelle. Quand la ligne
   est trop etroite (telephone), le bouton passe dessous : seul sur sa ligne, c est lui qui la remplit (1) — pleine
   largeur, sans chevauchement, et sans seuil de largeur a deviner. Le rouge et le blanc viennent des classes du bouton
   principal (celles de « Nouveau message ») : aucune couleur n est ecrite ici. Cible tactile : les 44 px de .gst-btn. */
.evb-ligne-titre{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem .8rem;min-width:0}
.evb-ligne-titre > .ann-bloc-titre{flex:9999 1 auto;min-width:0}
.evb-ligne-titre > .evb-creer{flex:1 0 auto;white-space:nowrap}
.evb-cree-mot{margin:0;min-width:0;overflow-wrap:anywhere;color:var(--color-svv-ink)}
/* ══ (Arno, 10/12/2026) CHAQUE EVENEMENT EST UN BLOC ENCADRE ══════════════════════════════════════════════════════
   « Il faut egalement encapsuler tout le bloc d un evenement […] pour bien dissocier chaque bloc d evenement les uns
   des autres. » Une carte : bordure marquee, fond de carte, coins arrondis, et de l air entre deux blocs. Tout ce
   qui tient a l evenement vit dedans : son titre, sa ligne GES / etat / ouvert par, sa ligne URGENCE et ses
   actions, « Cree par », sa frise et les panneaux qu on y ouvre.
   AVANT : un filet (--color-svv-line), 8 px de rayon, 8 px de marge interieure, 8 px entre deux evenements, pas de
   fond — deux evenements voisins se lisaient comme un seul bloc coupe d un trait.
   JETONS SEULEMENT : le fond de carte et la bordure marquee suivent le theme (en Sombre la carte se detache du fond
   de page ; en Clair, ou les deux sont blancs, ce sont la bordure et l espace qui la detachent). */
.evb-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:14px}
.evb-item{border:1px solid var(--color-svv-line-strong);border-radius:12px;padding:12px 14px;
  background:var(--color-svv-surface);
  /* ⚠️ DE L'AIR AU-DESSUS QUAND ON ATTERRIT DESSUS (lot VIGNETTE-EVENEMENT) : le gros bouton de l'ecran partage
     amene ici, et un evenement colle au bord haut se lit mal — le titre du bloc passerait sous l'en-tete. */
  scroll-margin-top:72px}
/* Au telephone, la marge interieure se resserre : la frise garde sa largeur utile. */
@media (max-width:600px){.evb-item{padding:10px}}
/* 🔴🔴 (Arno, 13/12/2026) la ligne d'un événement enrichi par des collègues (créateur seulement) : un contour ROUGE extérieur de 3 px, distinct de
   tout cadre intérieur ; la phrase rouge sous l'en-tête. */
.evb-item--tiers{outline:3px solid var(--color-svv-red);outline-offset:2px}
.evb-tiers{margin:6px 2px 0;color:var(--color-svv-red);font-weight:700;font-size:.82rem;line-height:1.35;overflow-wrap:anywhere}
/* (Arno, 18/12/2026) le message rouge en bas du bloc en alerte, comme sur l ecran Evenements */
.evb-alerte-collaborateur{margin:6px 2px 0;color:var(--color-svv-red);font-weight:700;font-size:.82rem;line-height:1.35;overflow-wrap:anywhere}
/* (18/12/2026) DEFAUT CORRIGE : replie, l en-tete descend de 12 px (10 au telephone) pour remplir le bas du bloc ; SUIVI de la phrase des
   nouveautes ou du message, il en recouvrait la premiere ligne. Suivi de quelque chose, il garde sa marge ; seul, rien ne change. */
.evb-item > .evb-tete[aria-expanded="false"]:not(:last-child){margin-bottom:0}
.evb-item--clos{opacity:.85}
.evb-tete{display:flex;flex-direction:column;gap:2px;width:100%;min-height:44px;padding:2px;
  font:inherit;text-align:left;background:none;border:0;cursor:pointer;color:var(--color-svv-ink)}
.evb-tete:hover{background:var(--color-svv-field)}
.evb-tete:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:-2px}
.evb-objet{font-size:.88rem;font-weight:700;overflow-wrap:anywhere}
.evb-bas{font-size:.78rem;color:var(--color-svv-muted);overflow-wrap:anywhere}
.evb-rattache{display:block;margin-top:2px;font-size:.74rem;color:var(--color-svv-muted);font-style:italic;overflow-wrap:anywhere}
.evb-ref{font-weight:700}
.evb-etape{color:var(--color-svv-ink)}
/* ══ (Arno, 10/12/2026) L EN-TETE DE CHAQUE EVENEMENT EN TRAME ROUGE, TEXTES BLANCS ═══════════════════════════════════
   « [En-tete de l evenement : titre + ligne GES…] je veux que ce bloc soit en trame rouge (rouge plein, comme les
   boutons) avec les textes en blanc. »
   LE ROUGE EST CELUI DES BOUTONS PRINCIPAUX (--color-svv-red, qui suit le theme) ; le blanc, --color-svv-blanc (le meme
   dans les deux themes — c est deja le blanc des boutons pleins du panneau de correction). TOUS les textes de l en-tete
   passent au blanc : le titre, la reference GES, l etat, « ouvert le », « ouvert par », la derniere etape (qui etait a
   l encre) et « Mails rattaches depuis le … » (qui etait gris). La vignette « MONGA » garde sa pastille verte et son
   texte : c est une etiquette, avec son propre fond.
   L EN-TETE VA D UN BORD A L AUTRE DE LA CARTE, EN HAUT : il rattrape la marge interieure de la carte (marges negatives)
   et prend ses coins du haut (12 px de la carte, moins 1 px de bordure). Evenement REPLIE (rien dessous) : il remplit la
   carte entiere, coins du bas compris.
   Survol : le rouge plus soutenu du survol des boutons ; focus clavier : un contour blanc, a l interieur (un contour
   rouge ne se verrait pas sur du rouge).
   AVANT : aucun fond (le fond de la carte), titre a l encre, ligne GES en gris, 2 px de marge interieure.
   Le reste du bloc ne change pas.
   ⚠️ AUCUN ACCENT GRAVE ICI : cette feuille vit DANS un litteral gabarit. */
.evb-item > .evb-tete{box-sizing:border-box;width:calc(100% + 28px);margin:-12px -14px 0;padding:10px 14px;
  background:var(--color-svv-red);color:var(--color-svv-blanc);border-radius:11px 11px 0 0}
.evb-item > .evb-tete[aria-expanded="false"]{margin-bottom:-12px;border-radius:11px}
.evb-item > .evb-tete:hover{background:var(--color-svv-red-dark)}
.evb-item > .evb-tete:focus-visible{outline:2px solid var(--color-svv-blanc);outline-offset:-4px}
.evb-item > .evb-tete .evb-objet,.evb-item > .evb-tete .evb-bas,.evb-item > .evb-tete .evb-rattache,
.evb-item > .evb-tete .evb-ref,.evb-item > .evb-tete .evb-etape{color:var(--color-svv-blanc)}
@media (max-width:600px){
  .evb-item > .evb-tete{width:calc(100% + 20px);margin:-10px -10px 0;padding:10px}
  .evb-item > .evb-tete[aria-expanded="false"]{margin-bottom:-10px}
}
.evb-frise{margin-top:6px;padding-top:6px;border-top:1px solid var(--color-svv-line)}
/* ══ (Arno, 10/12/2026) LA LIGNE « URGENCE » PORTE AUSSI LES OUTILS DE L EVENEMENT, ALIGNES A DROITE ═════════════════
   « Il faut que les fonctions du bloc 2 […] soient integrees dans la ligne de la copie 3 [ligne URGENCE]. […] Si les 3
   fonctions doivent etre affichees, bien les separer sur cette ligne. L objectif est de rendre le bloc frise d un
   evenement plus compact sur la hauteur. »
   L urgence a gauche ; le groupe des boutons pousse a droite (margin-left:auto). Les boutons sont DISTINCTS — chacun
   sa bordure — et separes par un espace : jamais deux libelles ne se touchent.
   TELEPHONE : la ligne se replie (flex-wrap). Le groupe passe SOUS l urgence, et ses boutons, s ils ne tiennent pas
   cote a cote, passent a la ligne a leur tour ; un libelle plus large que l ecran revient a la ligne dans son bouton.
   Aucun chevauchement n est possible, et il n y a aucun seuil de largeur a deviner.
   L emplacement des boutons de la frise (.evb-outils) et celui de ses panneaux (.evb-panneaux-frise) n ont pas de boite
   (display:contents) : vides, ils ne prennent ni place ni espace. */
.evb-ligne-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;margin-top:6px;min-width:0}
.evb-ligne-actions > .gurg{margin:0}
.evb-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:6px 8px;margin-left:auto;min-width:0}
.evb-outils,.evb-panneaux-frise{display:contents}
.evb-actions .evb-modifier{max-width:100%;overflow-wrap:anywhere}
.evb-modifier[aria-expanded="true"]{background:var(--color-svv-field);border-color:var(--color-svv-ink)}
.evb-panneaux{min-width:0}
.evb-formulaire{margin-top:8px}
/* ══ 🔴🔴 LOT EVENEMENT-MINIMALISTE, POINT 1 — LA VIGNETTE « MONGA » ══════════════════════════════════════════
   Arno : « une vignette “MONGA” bien visible, fond vert, texte blanc, avec la reference au survol ».
   ⚠️ LE TEXTE EST BLANC SUR VERT, ET LE JETON DE FOND EST --color-svv-bg : en theme Sombre, « blanc » est le
   fond de la page, et c'est lui qui donne le contraste contre le vert. Ecrire du blanc en dur aurait rendu la
   vignette illisible dans un theme et pas dans l'autre.
   ⚠️ LES REGLES D'ETAT (.evb-etats, .evb-etat) ONT ETE RETIREES AVEC LEURS BOUTONS (accord d'Arno) : une regle
   orpheline finit toujours par etre recablee « parce qu'elle est encore la ». */
/* ══ 🔴 LOT EVENEMENT-MINIMALISTE, POINT 3 — LE « MODIFIER » RAPATRIE DEPUIS L'ECRAN PARTAGE ══════════════════
   Discret : c'est un geste de correction, pas l'action principale du bloc. Cible 44 px (exigence transverse). */
.evb-gestes{margin:8px 0 0}
/* Arno (23/10/2026) — l'Historique des evenements : une ligne repliee, cible 44 px ; les periodes, lisibles au telephone. */
.evb-aucun{margin:0 0 8px;font-size:.82rem;color:var(--color-svv-muted)}
.evb-histo{margin-top:10px;border-top:1px solid var(--color-svv-line);padding-top:6px}
.evb-histo-tete{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;padding:2px;font:inherit;font-size:.86rem;font-weight:700;
  text-align:left;background:none;border:0;cursor:pointer;color:var(--color-svv-ink)}
.evb-histo-tete:hover{background:var(--color-svv-field)}
.evb-histo-tete:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:-2px}
.evb-triangle{display:inline-block;font-size:.7rem;transition:transform .15s}
.evb-triangle--ouvert{transform:rotate(90deg)}
@media (prefers-reduced-motion: reduce){ .evb-triangle{transition:none} }
.evb-liste--histo{margin-top:6px}
/* ══ (Arno, 13/12/2026) CHAQUE EVENEMENT CLOTURE SUR UNE LIGNE, DEPLIABLE ══════════════════════════════════════════════
   « les evenements qui sont clotures doivent etre affiches sur une seule ligne dans la categorie historique et non ouverts ».
   La fleche a gauche (▸ replie, ▾ deplie), le texte a cote. REPLIE : UNE seule ligne — titre, reference GES, categorie,
   « du … au … », « ouvert par … » — coupee par « … » si elle est trop longue (le texte complet est dans le survol, et dans
   l en-tete deplie), centree dans les 44 px de la cible tactile. DEPLIE : l en-tete d avant, a l identique, a droite de la
   fleche (alignee sur la premiere ligne). Les couleurs — le rouge, le texte blanc, attenues par l opacite du bloc clos —
   restent celles de .evb-item > .evb-tete : rien n est repeint ici. Au telephone, la ligne se coupe a la largeur du bloc :
   aucun chevauchement, aucun defilement horizontal. */
.evb-tete--clos{flex-direction:row;align-items:flex-start;gap:8px}
.evb-tete--clos[aria-expanded="false"]{align-items:center}
.evb-fleche{flex:none;width:1em;text-align:center;font-size:1rem;line-height:1.05}
.evb-tete-texte{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 auto}
.evb-ligne-close{display:block;min-width:0;flex:1 1 auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.evb-periodes{margin:0 0 8px;padding-left:1.2em;font-size:.8rem;color:var(--color-svv-ink);display:flex;flex-direction:column;gap:4px;overflow-wrap:anywhere}
.evb-modifier{font:inherit;font-size:.78rem;min-height:44px;padding:4px 10px;cursor:pointer;
  color:var(--color-svv-ink);background:var(--color-svv-bg);
  border:1px solid var(--color-svv-line);border-radius:6px}
.evb-modifier:hover:not(:disabled){background:var(--color-svv-field)}
.evb-modifier:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.evb-modifier:disabled{color:var(--color-svv-muted);cursor:default}

.evb-monga{display:inline-block;margin-left:.35rem;padding:1px 7px;border-radius:999px;
  font-size:.68rem;font-weight:700;letter-spacing:.04em;
  color:var(--color-svv-bg);background:var(--color-svv-green)}
.evb-sr{position:absolute;top:0;left:0;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;
  clip-path:inset(50%);white-space:nowrap;border:0}
`;

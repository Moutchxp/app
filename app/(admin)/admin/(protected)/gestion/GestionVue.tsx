'use client';

import { contexteRedactionLu } from './useContexteRedaction';
import { noterDepart, retourVersOrigine } from '../_composants/NavigationRetour';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CarteEvenement, EtatEcran, LigneFile } from '../../../../lib/gestion/fileRepo';
import {
  depuis, etatVeille, formaterDateFr, libelleEtat, LIBELLE_CLASSER, mentionTroncature, messageErreurHttp,
  messageEvenementsVide, messageFileVide, messageReleve, TITRE_PAGE_TACHES,
} from '../../../../lib/gestion/ecran';
import {
  colonneSuivante, ecrireEtatUrl, ETAT_DEFAUT, ETIQUETTE_ARRIVEE, ETIQUETTE_RECEPTION, lireEtatUrl, memeEtat,
  type EtatEcranUrl, type Etiquette, type FicheUrl,
} from '../../../../lib/gestion/ecranUrl';
import { decisionRetour, lireMemoire, memoirePour } from '../../../../lib/gestion/retourEcran';
/* 🔴🔴 LOT HISTORIQUE-BIEN-12, POINT 1 — « Sortir du suivi » change le classement d'un mail : les compteurs suivent. */
import { ecouterClassement } from '../../../../lib/gestion/signalClassement';
import { ecouterFrise } from '../../../../lib/gestion/signalFrise';
import type { DemandeEcriture } from '../../../../lib/gestion/mailSyndic';
/* 🔴🔴 LOT HISTORIQUE-BIEN-3, POINT 4 — de quoi relire l'état rangé derrière le jeton de retour. Le module
   est PUR : l'importer ici ne tire ni `pg` ni React. */
import { CLE_RETOUR_BIEN, etatRetourDepuisBrut } from '../../../../lib/gestion/historiqueBien';
import { ficheHistoriqueDuBien } from '../../../../lib/gestion/boutonHistoriqueMail';
import { nettoyerObjet } from '../../../../lib/gestion/objet';
import { InfoBulle, INFOBULLE_CSS } from '../InfoBulle';
import { useReleveGestion } from './useReleveGestion';
// 🔴 LOT LISTE-PAGINATION — la MÊME barre que la boîte, les brouillons et la file à rattacher.
import { BarrePages, CSS_BARRE_PAGES } from './BarrePages';
import { PAR_PAGE } from '../../../../lib/gestion/pagination';
import { PanneauAffecter } from './PanneauAffecter';
import { CarteVive } from './CarteVive';
/* 🔴🔴 LOT EVENEMENTS-TABLEAU-DE-BORD — le portefeuille en chiffres, tout en haut de l'écran des événements. */
import { TableauBordEvenements } from './TableauBordEvenements';
/* 🔴🔴 LOT TACHES-1 — le récapitulatif général des tâches, tout en bas de l'écran partagé. */
import { TableauTaches } from './TableauTaches';
import { BlocPreavisAccueil } from '../location/PreavisAccueil';
import { EcranVingtPourcent } from '../location/VingtPourcent';
import { mailVingtDuContexte } from '../location/MailVingtPourcent';
import { API_PREAVIS_GESTION, usePreavisEnAlerte } from '../location/preavisSynchro';
import { usePastillesVingt } from '../location/BoutonVingtPourcent';
import { ValeursProprietaireFiche } from '../location/ComplementsProprietaireFiche';
import { ContexteDroitLocation } from '../location/EnvoiAdhocMonga';
import { EcranEntretiens, useBoutonEntretiens } from '../location/Entretiens';
import { CONFIG_ASSURANCE_LOCATAIRE, CONFIG_ASSURANCE_PNO, CONFIG_TAXE_FONCIERE, configDuSuivi } from '../../../../lib/suivis/configSuivis';
/* 🔴 LOT GESTION-TACHES-PAGE — la pastille du raccourci « Tâches » : les tâches d'aujourd'hui, ni faites ni annulées. */
import { ecouterTaches, lireTaches } from './tachesClient';
import { compterTachesDuJour, type Tache } from '../../../../lib/gestion/taches';
/* 🔴🔴 LOT …-ET-LIGNE-DE-FILTRES — la ligne de filtres et de tris du plein écran Événements, et son module PUR. */
import { LigneFiltresEvenements } from './LigneFiltresEvenements';
import {
  appliquerFiltres, auStadeCloture, basculer, comptesOuvreurs, choisirTri, ecrireLigne, LIGNE_PAR_DEFAUT, ligneParDefaut, lireLigne, trierLigne,
  type EtatLigne, choisirOuvreurs } from '../../../../lib/gestion/ligneFiltresEvenements';
/* 🔴🔴 LOT ACCUEIL-GESTION-ANNUAIRE, POINT 3 — la barre de recherche de l'annuaire, sur l'accueil. */
import { BarreAnnuaire } from './BarreAnnuaire';
/* 🔴🔴 LOT ACCUEIL-GESTION-ANNUAIRE, POINT 2 — la feuille du bouton rond, partagée avec la boîte. */
import { CSS_BOUTON_ROND } from './BoutonRond';
/**
 * 🔴🔴 LOT HARMONIE-BOUTONS-ET-TROMBONE, POINT 2a — « New » et « Urgent » portent le format des filtres.
 * ⚠️ LA FEUILLE EST INJECTÉE ICI AUSSI, et pas seulement par `BoiteReception` : l'écran « Événements » en
 * plein écran montre les deux boutons SANS monter la boîte de réception. Sans cette ligne, ils y arriveraient
 * nus — c'est exactement l'accident que `CSS_BOUTON_ROND` a déjà évité deux lignes plus haut.
 */
import { BoutonPilule, CSS_BOUTON_PILULE } from './BoutonPilule';
import { Conversation } from './Conversation';
// LOT ENVOI-ARRIERE-PLAN — les mails encore en route, et ceux qui ne sont PAS partis.
import { BandeauEnvois } from './BandeauEnvois';
// LOT STATUT-PAR-MAIL — la colonne de gauche montre les MAILS reçus, un par ligne.
import { BoiteReception } from './BoiteReception';
import { ColonneMode } from './ColonneMode';
import { PleinEcranBoite, type EtiquetteAffichee } from './PleinEcranBoite';
import { Annuaire } from './Annuaire';
import { EcranSyndics } from './EcranSyndics';
import { EcranCoproprietes } from './EcranCoproprietes';
import { EcranAdressesAVerifier } from './EcranAdressesAVerifier';
import { FileATrier } from './FileATrier';
import { etatSuite } from '../../../../lib/gestion/suiteReleve';
import { etatCopie } from '../../../../lib/gestion/copieArretee';
import {
  aRafraichir, empreinteSuivante, peutBattre, PERIODE_BATTEMENT_MS, veilleAAfficher, veilleSuivante,
  type Empreinte, type VeilleVive,
} from '../../../../lib/gestion/rafraichir';
/* 🔴 LOT HISTORIQUE-PERSONNE — l'historique des échanges d'une fiche propriétaire ou locataire. */
import { HistoriquePersonne } from './HistoriquePersonne';
import type { Cible } from '../../../../lib/gestion/rattachement';
import { HistoriqueCible } from './HistoriqueCible';
import { cibleDepuisTexte, texteCible } from '../../../../lib/gestion/historique';
/* 🔴🔴 LOT FILTRES-EVENEMENTS-NEW — L'UNIQUE SOURCE DE CALCUL de l'ordre des cartes, partagée par les deux
   écrans (Arno). Module PUR : aucun import, aucune base. */
import {
  motTri, TRIS_EVENEMENT, trierEvenements, triValide, type TriEvenement,
} from '../../../../lib/gestion/triEvenements';
/* 🔴🔴 (Arno, 17/12/2026, 576) l'alerte du créateur : la remontée en tête (module PUR) et le signal du dernier « Vu » d'une frise de la page. */
import { enAlerte, remonterLesAlertes } from '../../../../lib/gestion/nouveautesCollegues';
import { ecouterElementsVus } from './visiteEvenement';
import type { ContexteRedactionEcran } from './Redaction';
/* 🔴🔴 LOT COMPTEURS-CORBEILLE-RECEPTION — les compteurs de la colonne suivent toute action. Module PUR. */
import {
  appliquerDelta, appliquerDeltaBrouillons, type DeltaCompteurs,
} from '../../../../lib/gestion/compteursColonne';

/**
 * LOT 2/3/4b — l'écran à deux côtés, et les DEUX GESTES.
 *
 * Chaque geste est RÉVERSIBLE DEPUIS CET ÉCRAN, et c'est une exigence, pas un confort : ce qui se fait d'un clic doit se
 * défaire d'un clic. « Classer sans suite » a son pendant « Rouvrir », dans une section qui reste visible — sans quoi
 * écarter un échange serait une suppression déguisée.
 *
 * La FILE ne montre que ce qui a bougé récemment (fenêtre réglée en base, 30 jours par défaut). Les échanges plus
 * anciens ne sont NI supprimés NI masqués en silence : leur nombre est annoncé en toutes lettres.
 *
 * MOBILE D'ABORD (exigence transverse §15) : une seule colonne sous 900 px, LA FILE D'ABORD — et c'est l'ordre du DOM
 * qui le garantit, jamais un `order` CSS qui mentirait au clavier et aux lecteurs d'écran. Aucun débordement horizontal
 * (les objets et adresses cassent en fin de ligne), aucune interaction au survol seul, cibles tactiles ≥ 44 px.
 *
 * COULEURS : uniquement des jetons `--color-svv-*`. L'attente d'une réponse est signalée par un MOT (« attend une
 * réponse »), pas par une couleur seule — elle reste lisible en niveaux de gris comme aux daltoniens.
 */

type Chargement = { etat: 'charge' } | { etat: 'ok'; data: EtatEcran } | { etat: 'erreur'; message: string };


/**
 * LOT 5-FUSION — LES TROIS ÉCRANS, ET LA DISPARITION DES DEUX ONGLETS.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 LES ONGLETS « POSTE DE TRI » / « BOÎTE MAIL » N'EXISTENT PLUS. C'est le SEUL retrait de ce lot, et c'est une
 * décision d'Arno : deux onglets obligeaient à choisir entre « ce que j'ai à faire » et « ce qui existe », alors que
 * les deux servent au même geste. Il n'y a plus qu'une boîte, augmentée : l'écran partagé pour travailler, et le plein
 * écran pour chercher.
 *
 * AUCUNE FONCTION N'A DISPARU AVEC EUX. Ce que montrait l'onglet « Boîte mail » est devenu l'étiquette « Réception »
 * de la boîte en plein écran, avec sa recherche, ses filtres, son interrupteur de courrier automatique et sa
 * pagination. Ce que montrait l'onglet « Poste de tri » est resté l'écran d'arrivée, inchangé.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * L'ÉTAT DE L'ÉCRAN VIT DANS L'ADRESSE (`ecranUrl.ts`, module pur) : recharger la page revient où l'on était, le
 * bouton « Précédent » du navigateur refait le chemin en arrière au lieu de quitter le module, et un écran se copie
 * à quelqu'un d'autre. On empile une entrée d'historique quand l'écran CHANGE, on remplace sinon — sans quoi trois
 * clics sur la même étiquette demanderaient trois « Précédent ».
 */
export function GestionVue({ intro, location = false }: {
  /**
   * LOT 5-GMAIL — la phrase de description du module. En plein écran, l'en-tête de la page est COMPACTÉ sur une
   * ligne : la phrase passe alors dans une info-bulle CLIQUABLE (jamais au survol seul). Elle vient de la page, qui
   * la donne aussi à `EnTetePage` — une seule phrase, deux endroits, aucune divergence possible.
   */
  intro?: string;
  /**
   * 🔴 Arno (10/11/2026, option A) — le compte a-t-il le droit « Location » (un administrateur a tout) ? Le bloc « Locataires en préavis »,
   * l'entrée « Préavis » du menu et sa pleine page sont rendus pour TOUT compte Gestion, lus par la route de lecture de la Gestion ; sans ce
   * droit, les boutons qui écrivent restent visibles, INACTIFS, avec « Réservé aux comptes Location ».
   */
  location?: boolean;
}) {
  const [vue, setVue] = useState<Chargement>({ etat: 'charge' });
  // Instant de référence des « il y a … », figé au rendu et rafraîchi avec les données. JAMAIS calculé pendant le rendu
  //   d'une ligne : deux lignes d'une même page doivent parler du même « maintenant ».
  const [maintenant, setMaintenant] = useState<Date | null>(null);
  /**
   * ══ 🔴 LOT LISTE-PAGINATION — LA PAGE DE LA FILE « SANS ÉVÉNEMENT » ═════════════════════════════════════════
   *
   * DEUX déclarations pour une seule valeur, et ce n'est pas un doublon :
   *   · l'ÉTAT fait rendre l'écran quand on tourne la page ;
   *   · la RÉFÉRENCE est lue par `lire`, qui doit garder la même identité d'un rendu à l'autre — la mettre dans
   *     ses dépendances relancerait l'effet de montage à chaque changement, et la liste clignoterait.
   * Les deux sont écrites au MÊME endroit (`allerPageFile`), jamais séparément : c'est ce qui les empêche de
   * diverger.
   */
  const [pageFile, setPageFile] = useState(0);
  const pageFileRef = useRef(0);

  /**
   * LOT 4b/4c — état des GESTES. `panneau` retient l'IDENTIFIANT DE L'ÉCHANGE dont le panneau est ouvert, jamais son
   * rang dans la liste : la file change sous l'écran (relève, rattachement, classement) et un rang ne désigne alors
   * plus le même échange. Déclaré AVANT `charger`, qui le remet à zéro à chaque relecture.
   */
  const [panneau, setPanneau] = useState<number | null>(null);
  const [geste, setGeste] = useState<{ ton: 'ok' | 'erreur'; texte: string } | null>(null);
  const [gesteEnCours, setGesteEnCours] = useState(false);
  /** LOT 5-FUSION — quel écran, quelle étiquette, quel échange ouvert. Lu et écrit dans l'adresse (voir `ecranUrl`). */
  const [etatUrl, setEtatUrl] = useState<EtatEcranUrl>(ETAT_DEFAUT);
  const [auto, setAuto] = useState(false);
  /**
   * LOT ANNUAIRE-1 — l'adresse à qui écrire, cliquée dans une fiche de l'annuaire. Elle traverse jusqu'à la boîte,
   * qui possède le SEUL écran d'écriture du module, puis est aussitôt consommée.
   *
   * ⚠️ `consommerEcrireA` est un `useCallback` SANS dépendance, et ce n'est pas un détail : passé tel quel à un
   * effet de `PleinEcranBoite`, un rappel recréé à chaque rendu relancerait l'effet en boucle — le défaut déjà
   * mesuré au lot 5-BOITE (`onNonLus`), et dont le seul symptôme visible est un écran qui rame.
   */
  const [ecrireA, setEcrireA] = useState<DemandeEcriture | null>(null);
  const consommerEcrireA = useCallback(() => setEcrireA(null), []);
  /**
   * 🔴🔴 LOT EVENEMENTS-TABLEAU-DE-BORD — les ensembles d'événements que chaque chiffre du tableau de bord a
   * comptés, remontés par lui une fois lus. `null` = pas encore lus : la liste reste alors ENTIÈRE, jamais
   * vide. Voir `evenementsFiltres`.
   */
  const [idsParFiltre, setIdsParFiltre] = useState<Record<string, number[]> | null>(null);
  /* 🔴🔴 (Arno, 27/11/2026, 09h48, point 3) les boutons de « OUVERT PAR », lus avec les ensembles du tableau de bord */
  const [ouvreursFiltre, setOuvreursFiltre] = useState<{ cle: string; mot: string; n: number }[] | null>(null);
  const [comptesBoite, setComptesBoite] = useState<
    {
      lisibles: number; automatiques: number; envoyes: number; reception: number; corbeille: number | null;
      /** LOT ERGO-BOITE-3 — absent tant que la migration 263 n'est pas appliquée : l'entrée « Spam » reste alors
       *  sans nombre, et `etiquettesVisibles` l'écarte, comme toute étiquette vide. */
      spam?: number;
      /** 🔴🔴 LOT DOSSIER-A-CLASSER — les échanges qui portent la pastille rouge. Absent d'une réponse plus
       *  ancienne que ce lot : l'entrée reste alors sans compteur, jamais à zéro. */
      aClasser?: number;
    } | null
  >(null);
  /**
   * ══ 🔴🔴 LOT STATUT-LIGNE-APRES-CLASSEMENT — QUAND REDEMANDER LES COMPTEURS DE LA COLONNE ════════════════════
   *
   * DEMANDE D'ARNO : « le compteur “À classer” baisse » après une validation. Il ne descend pas tout seul : les
   * sept nombres de la colonne viennent d'UNE lecture (`/api/admin/gestion/boite/comptes`), faite UNE FOIS en
   * entrant en plein écran. Un mail marqué « Interne » depuis la conversation le laissait donc inchangé jusqu'au
   * rechargement de la page.
   *
   * 🔴 UN NUMÉRO DE VERSION, ET NON `setComptesBoite(null)`. Remettre l'état à `null` aurait redéclenché la même
   * lecture — mais `null` veut dire « on ne sait pas » dans toute cette colonne : les entrées auraient perdu leur
   * nombre le temps de l'aller-retour, et « Corbeille » aurait DISPARU puis reparu (son absence de nombre la
   * retire de la liste, cf. l'encadré de son entrée). Avec une version, les anciens nombres restent affichés
   * jusqu'à l'arrivée des nouveaux.
   *
   * ⚠️ LA RÉFÉRENCE SERT DE GARDE D'UNICITÉ, à la place de l'ancien `comptesBoite !== null` : elle retient la
   * version DÉJÀ lue, de sorte qu'aller et revenir en plein écran ne redemande rien — exactement ce que faisait le
   * garde d'avant.
   */
  const [versionComptes, setVersionComptes] = useState(0);
  const comptesCharges = useRef(-1);
  /**
   * LOT 5-BOITE — combien d'échanges me restent NON LUS, remonté par la liste elle-même (elle l'obtient du serveur,
   * calculé pour MA session). `null` = on ne sait pas encore, ou le suivi de lecture n'est pas disponible : on
   * n'affiche alors rien, plutôt qu'un « 0 » qui ressemblerait à une bonne nouvelle.
   */
  const [nonLus, setNonLus] = useState<{ n: number | null; partiel: boolean }>({ n: null, partiel: false });
  /**
   * ══ 🔴🔴 LOT RACCOURCI-EVENEMENTS — LE COMPTEUR « À RATTACHER » EST PARTI AVEC SON ENTRÉE ══════════════════
   *
   * CE QUI VIVAIT ICI : l'état `aRattacher` et la lecture `chargerARattacher`
   * (`/api/admin/gestion/rattachements?chiffres=1`, au montage), qui alimentaient le nombre de l'entrée
   * « À rattacher » de la colonne de la boîte. Arno a demandé le retrait de cette entrée (accord explicite),
   * remplacée par « Événements » ; plus personne ne lisait ce nombre, et la lecture partait quand même à
   * chaque ouverture de l'écran.
   *
   * 🔴 CE N'EST PAS UNE FONCTION QUI DISPARAÎT, C'EST UN CHIFFRE SANS LECTEUR. L'écran « À rattacher » garde
   * ses deux chemins (bouton de la barre d'actions, adresse directe) et affiche LUI-MÊME ses totaux, « à
   * départager » et « sans candidat », en clair — c'est la même route, lue par celui qui s'en sert.
   *
   * ⚠️ LA ROUTE N'EST PAS TOUCHÉE : `FileATrier` l'appelle toujours. Seul cet appel-ci, devenu muet, s'arrête.
   */
  /**
   * 🔴 STABLE, ET ON NE REMPLACE L'ÉTAT QUE S'IL CHANGE VRAIMENT. Deux pièges se referment ici, et ils s'étaient
   * refermés en test (rendu en boucle, suite bloquée) :
   *   ① une fonction recréée à chaque rendu est une NOUVELLE dépendance pour l'effet de la liste, qui la rappelle,
   *      ce qui refait un rendu — d'où le `useCallback` sans dépendance ;
   *   ② `setNonLus({ … })` fabrique un objet NEUF même quand les valeurs sont identiques, donc un nouveau rendu à
   *      chaque appel. On rend la MÊME référence quand rien n'a bougé : c'est ce qui arrête la boucle pour de bon.
   */
  const majNonLus = useCallback((n: number | null, partiel?: boolean) => {
    setNonLus((avant) => (avant.n === n && avant.partiel === (partiel === true)
      ? avant
      : { n, partiel: partiel === true }));
  }, []);
  /**
   * ══ 🔴🔴 LOT DOSSIER-A-CLASSER — LE COMPTEUR « À CLASSER » SUIT LA LISTE, EN DIRECT ═══════════════════════════
   *
   * DEMANDE D'ARNO : « Le compteur se met à jour quand un mail est classé (il sort du dossier, avec la même mise
   * à jour optimiste que la Réception). »
   *
   * 🔴 C'EST LE MÊME PATRON QUE `majNonLus` JUSTE AU-DESSUS, et c'est ce qui le rend juste : la liste est la seule
   * à savoir ce qu'elle montre. Un mail classé disparaît de la liste à sa relecture, la liste rapporte son nouveau
   * total, et la colonne baisse — sans seconde requête, et sans qu'un second calcul puisse la contredire.
   *
   * ⚠️ SEULEMENT POUR SON PROPRE DOSSIER : le total de « Réception » ne doit pas venir écraser celui d'« À
   * classer ». La sorte voyage avec le nombre, et c'est elle qui décide si l'on écoute.
   *
   * ⚠️ ET SEULEMENT SI L'ON A DÉJÀ DES COMPTES : tant que la colonne n'a rien chargé, on ne fabrique pas un objet
   * partiel dont les six autres nombres seraient inventés.
   */
  const majTotalEtiquette = useCallback((sorte: string, total: number | null) => {
    if (sorte !== 'a_classer_statut' || total === null) return;
    setComptesBoite((avant) => (avant === null || avant.aClasser === total
      ? avant
      : { ...avant, aClasser: total }));
  }, []);
  /**
   * LOT 5e — CE QUE L'ÉCRAN SAIT DE LA RÉDACTION : base à jour ? droit d'envoyer ? connexion Google ? quelle
   * signature, quel délai d'annulation. `null` = pas encore demandé. Chargé au montage, une seule fois : ces
   * réponses ne changent pas pendant qu'on lit un mail.
   */
  const [redaction, setRedaction] = useState<ContexteRedactionEcran | null>(null);
  const [brouillonsTotal, setBrouillonsTotal] = useState<number | null>(null);
  /**
   * ══ 🔴🔴 LOT COMPTEURS-CORBEILLE-RECEPTION — LE TOTAL DES BROUILLONS SE RELIT ═══════════════════════════════════
   *
   * Il arrivait avec le contexte de rédaction, lu UNE fois au montage : jeter un brouillon ne le faisait donc pas
   * bouger. C'est le constat exact d'Arno. On extrait la lecture pour pouvoir la rejouer — la route est la même,
   * et c'est bien la même source de vérité que l'écran des brouillons.
   *
   * ⚠️ ON NE TOUCHE QUE CE NOMBRE : le reste du contexte (signature, droits, sondes de migration) ne change pas
   * pendant qu'on travaille, et le réécrire ferait repartir l'éditeur ouvert sur un objet neuf.
   */
  const chargerBrouillonsTotal = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/gestion/redaction', { cache: 'no-store' });
      if (!res.ok) return;
      const c = (await res.json()) as { brouillons?: number };
      if (typeof c.brouillons === 'number') setBrouillonsTotal(c.brouillons);
    } catch { /* un compteur qu'on n'a pas pu relire garde sa valeur : jamais d'écran vidé pour si peu */ }
  }, []);
  const { ecran, etiquette, filOuvert } = etatUrl;

  /**
   * ══ 🔴 LOT BIEN-RATTACHE — LE COMPTE RENDU S'EFFACE À LA NAVIGATION ═══════════════════════════════════════════
   *
   * LE DÉFAUT, VU PAR ARNO SUR LE FIL 36494 : l'écran affichait « Mail lié à l'événement. » au-dessus d'un mail
   * dont la capsule disait « Événement : aucun ». Vérification en base : ce fil et ce mail n'ont JAMAIS porté
   * d'affectation — aucune ligne, aucun journal. Le bandeau venait d'un geste fait **sur un autre échange**
   * (mail 57111, lié puis délié à 15:51), et il était resté à l'écran pendant qu'on naviguait ailleurs.
   *
   * 🔴 UN COMPTE RENDU PARLE DE CE QU'ON VIENT DE FAIRE, ET DE RIEN D'AUTRE. Survivant à la navigation, il devient
   * une affirmation sur le mail qu'on regarde maintenant — et il est alors faux. Changer d'écran, d'étiquette ou
   * d'échange l'efface donc, sans exception.
   */
  useEffect(() => { setGeste(null); }, [ecran, etiquette.sorte, etiquette.evenementId, filOuvert]);
  /**
   * LOT MESSAGE-CLIQUÉ — le message visé. Lu ici, et NON dans chaque écran : l'adresse fait foi, et `filOuvert`
   * commande — sans échange ouvert, un message visé ne désigne rien (voir `ecranUrl`).
   */
  const messageOuvert = filOuvert === null ? null : (etatUrl.messageOuvert ?? null);
  /** LOT BROUILLONS-GMAIL — le brouillon à rouvrir dans la conversation. Il ne vaut rien sans son échange. */
  const brouillonOuvert = filOuvert === null ? null : (etatUrl.brouillonOuvert ?? null);

  /**
   * L'adresse fait FOI. On la lit au montage — jamais au rendu serveur, où `window` n'existe pas et où une lecture
   * ferait diverger l'hydratation — puis à chaque « Précédent » / « Suivant » du navigateur.
   */
  useEffect(() => {
    const relire = () => setEtatUrl(lireEtatUrl(window.location.search));
    relire();
    window.addEventListener('popstate', relire);
    return () => window.removeEventListener('popstate', relire);
  }, []);

  /* 🔴🔴 (Arno, 17/12/2026, migration 576) les événements dont la frise, dans cette page, a tout vu (le dernier « Vu ») : jusqu'où. Leur carte ne
     remonte plus en tête ; une relecture qui apporte une action plus récente la fait remonter de nouveau (`enAlerte`). */
  const [vusDeLaPage, setVusDeLaPage] = useState<ReadonlyMap<number, string>>(() => new Map());
  useEffect(() => ecouterElementsVus((v) => {
    if (v.nonVues !== 0 || v.vuJusqua === null) return;
    const jusqua = v.vuJusqua;
    setVusDeLaPage((m) => (m.get(v.evenementId) === jusqua ? m : new Map(m).set(v.evenementId, jusqua)));
  }), []);

  /**
   * ══ 🔴🔴 LOT COMPTEURS-CORBEILLE-RECEPTION, POINT 1 — TOUS LES COMPTEURS SUIVENT TOUTE ACTION ════════════════════
   *
   * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   * CONSTAT D'ARNO (03/10/2026) : « mettre un brouillon à la corbeille ne met pas à jour les compteurs
   * (Brouillons, Corbeille…). Il faut recharger la page. »
   *
   * 🔴 LA CAUSE : les sept nombres de la colonne venaient d'UNE lecture gardée par un numéro de version, et UN
   * SEUL geste la redemandait (le classement, lot STATUT-LIGNE-APRES-CLASSEMENT). Tous les autres la laissaient
   * telle quelle. Le compteur n'était pas faux, il était VIEUX — ce qui est pire, parce que rien ne le dit.
   *
   * RÈGLE D'ARNO : corbeille et restauration (mail ou brouillon), envoi, création et suppression de brouillon,
   * classement, lu/non lu, spam — TOUS mettent les compteurs à jour IMMÉDIATEMENT. « Mise à jour optimiste, puis
   * relecture serveur pour confirmer (même source de vérité que les listes). »
   *
   * ═══ LES DEUX TEMPS, ET POURQUOI IL EN FAUT DEUX ═════════════════════════════════════════════════════════════
   *
   *   ① LE DELTA, TOUT DE SUITE. Mesuré le 03/10/2026 : `comptesBoite()` prend 123 à 258 ms sur la base d'Arno
   *      (57 476 messages). C'est peu pour une page, c'est beaucoup pour un chiffre qui doit bouger sous le
   *      doigt — un quart de seconde d'immobilité se lit comme « il ne s'est rien passé ».
   *   ② LA RELECTURE, DANS LA FOULÉE, et c'est elle qui fait foi : même source que les listes. Si les deux
   *      divergent (un autre onglet a travaillé, la relève a posé un mail), c'est elle qui gagne.
   *
   * ⚠️ LE DELTA EST FACULTATIF, et beaucoup de gestes n'en portent pas : l'effet d'un mail mis à la corbeille sur
   * « Réception » dépend de ce qui reste dans l'échange, ce que l'écran ne sait pas. On s'abstient alors de
   * deviner — la relecture dira juste, 150 ms plus tard.
   *
   * 🔴 TROIS LECTURES, PARCE QUE LES NOMBRES VIENNENT DE TROIS ENDROITS : la colonne (`/boite/comptes`), les
   * brouillons (le contexte de rédaction) et « À rattacher » (les chiffres de rattachement). Les réunir en une
   * route serait un autre chantier ; les relire ensemble suffit, et garde chaque nombre à sa source.
   * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════
   */
  const rafraichirComptes = useCallback((delta?: DeltaCompteurs, avantEcriture = false) => {
    // ① OPTIMISTE — ce qu'on sait du geste, posé immédiatement.
    if (delta !== undefined) {
      setComptesBoite((avant) => appliquerDelta(avant, delta));
      setBrouillonsTotal((avant) => appliquerDeltaBrouillons(avant, delta));
    }
    /**
     * ══ 🔴🔴 LOT INSTANTANE-ETOILE-CORBEILLE, POINT 2 — ON NE DEMANDE RIEN AVANT D'AVOIR ÉCRIT ═══════════════════
     *
     * 🔴 LE DÉFAUT, MESURÉ À L'ÉCRAN (06/10/2026). Depuis le point 2, un geste de corbeille applique son delta
     * AVANT d'écrire. La confirmation ② partait donc elle aussi avant l'écriture, revenait ~150 ms plus tard avec
     * le nombre d'AVANT, et écrasait le delta : la Corbeille affichait **89** quand le serveur répondait **88**,
     * et elle y restait — plus aucune lecture ne venait la corriger.
     *
     * 🔴 LE GESTE CONFIRME LUI-MÊME, une fois l'écriture revenue, par un second appel SANS delta : ② part alors
     * après le `COMMIT`, et dit la vérité. Rien n'est perdu — simplement demandé au bon moment.
     *
     * ⚠️ `false` PAR DÉFAUT : tous les autres gestes appliquent leur delta APRÈS leur écriture et ne changent pas
     * d'un iota. Ce drapeau ne vaut que pour ce qui ANTICIPE.
     */
    if (avantEcriture) return;
    // ② CONFIRMATION — la vérité, demandée aux trois sources.
    setVersionComptes((v) => v + 1);
    void chargerBrouillonsTotal();
    /* ⚠️ `chargerARattacher()` A DISPARU D'ICI avec le compteur qu'il servait (lot RACCOURCI-EVENEMENTS) :
       plus personne ne lisait ce nombre, et il se relisait après CHAQUE geste. La route, elle, reste — c'est
       l'écran « À rattacher » qui l'appelle, pour l'afficher. */
  }, [chargerBrouillonsTotal]);

  /**
   * ══ 🔴🔴 LOT HISTORIQUE-BIEN-12, POINT 1 — LES COMPTEURS SUIVENT « SORTIR DU SUIVI » ═════════════════════════
   *
   * DEMANDE D'ARNO : « Si le mail n'a plus AUCUN bien : il repasse “À classer” dans la boîte (pas Interne), et
   * les compteurs du menu de gauche se mettent à jour. »
   *
   * 🔴 LE GESTE PART DU FOND DE L'ÉCRAN « Annuaire » (`Annuaire` → `VueLot` → `HistoriqueDuBien`), et les
   * compteurs vivent ICI. Un rappel passé de main en main aurait ajouté une propriété à trois composants qui
   * n'ont rien à voir avec le classement — voir l'encadré de `signalClassement`.
   *
   * ⚠️ AUCUN DELTA : on ne sait pas, d'ici, si ce mail avait d'autres biens ni si son échange est « interne ».
   * On redemande, et la vérité arrive 150 ms plus tard — c'est exactement ce que fait `rafraichirComptes()`
   * sans argument.
   */
  useEffect(() => ecouterClassement(() => rafraichirComptes()), [rafraichirComptes]);

  /**
   * ══ LE COMPTE RENDU D'UN GESTE, EN UN SEUL ENDROIT ═══════════════════════════════════════════════════════════
   *
   * ⚠️ IL ÉTAIT ÉCRIT SIX FOIS, à six endroits de ce fichier, et c'est exactement pour cela que les compteurs ne
   * suivaient qu'à un seul : il suffisait d'en oublier cinq. Une seule fonction, et plus aucun geste ne peut
   * passer à côté.
   */
  const surGeste = useCallback((
    message: string,
    options?: { rechargerTout?: boolean; compteurs?: DeltaCompteurs; avantEcriture?: boolean },
  ) => {
    /**
     * ⚠️ UN MESSAGE VIDE NE S'AFFICHE PAS, MAIS LE GESTE COMPTE QUAND MÊME. Certains gestes portent déjà leur
     * propre bandeau (« Mis à la corbeille — Annuler ») : un second compte rendu par-dessus serait du bruit. Ils
     * appellent tout de même cette porte, pour que les compteurs suivent — c'est exactement l'oubli qui a produit
     * le constat d'Arno, et on le rend impossible plutôt que de compter sur la vigilance.
     */
    if (message !== '') setGeste({ ton: 'ok', texte: message });
    rafraichirComptes(options?.compteurs, options?.avantEcriture === true);
  }, [rafraichirComptes]);

  /** Aller à un écran : on l'affiche, ET on l'écrit dans l'adresse. Les deux ensemble, toujours, ou l'un mentirait. */
  const aller = useCallback((brut: EtatEcranUrl) => {
    /**
     * 🔴 LOT MESSAGE-CLIQUÉ — UN MESSAGE VISÉ NE SURVIT JAMAIS À SON ÉCHANGE. Une trentaine d'appels construisent
     * leur état par `{ ...etatUrl, filOuvert: null }` : sans cette remise à zéro, le message de l'échange qu'on
     * vient de fermer resterait dans l'état, et le prochain échange ouvert sans message précisé s'ouvrirait sur un
     * message qui n'est pas le sien. On le nettoie ICI, en un seul endroit, plutôt que dans chacun des appels — un
     * oubli parmi trente ne se verrait pas.
     */
    const net = brut.filOuvert === null ? { ...brut, messageOuvert: null } : brut;
    /* 🔴🔴 (Arno, 02/12/2026, 01h16) la colonne de la boîte en plein écran reste à gauche d'un écran à l'autre (voir `colonneSuivante`) */
    const avant = typeof window === 'undefined' ? null : lireEtatUrl(window.location.search);
    const suivant: EtatEcranUrl = { ...net, col: colonneSuivante(avant, net) };
    setEtatUrl(suivant);
    if (typeof window === 'undefined') return;
    const url = `${window.location.pathname}${ecrireEtatUrl(suivant)}`;
    const courant = avant ?? lireEtatUrl(window.location.search);
    /**
     * 🔴🔴 LOT FLECHES-RETOUR — CHAQUE ENTRÉE D'HISTORIQUE EMPORTE L'ÉCRAN D'OÙ L'ON VIENT.
     *
     * C'est tout le mécanisme : la question « où revenir ? » ne se pose plus à chaque flèche, elle est RÉPONDUE
     * ici, une fois, au moment où l'on quitte un écran. Le module pur `retourEcran` décide ce qu'il faut retenir
     * (descendre pose un parent, se déplacer au même niveau l'hérite) ; cette ligne se contente de le ranger.
     *
     * ⚠️ L'OBJET DOIT RESTER SÉRIALISABLE : le navigateur le garde dans son historique et le relit après un
     * rechargement. C'est pourquoi `MemoireEntree` ne porte que des données, jamais une fonction.
     */
    const memoire = memoirePour(courant, suivant, lireMemoire(window.history.state));
    // Empiler une entrée seulement si l'écran CHANGE : sinon « Précédent » demanderait autant de clics qu'on en a
    //   donné pour rien. `pushState` (et non `router.push`) : aucun aller-retour serveur pour un changement d'écran.
    // 🔴 Arno (11/11/2026) — un CHANGEMENT d'écran note aussi un départ (le « ← Retour » commun rend l'écran quitté dans son état).
    if (!memeEtat(courant, suivant)) noterDepart(url);
    if (memeEtat(courant, suivant)) window.history.replaceState(memoire, '', url);
    else window.history.pushState(memoire, '', url);
  }, []);

  /**
   * ══ 🔴🔴 LOT FLECHES-RETOUR — LE RETOUR, UNE SEULE FOIS POUR TOUT LE MODULE ════════════════════════════════════
   *
   * RÈGLE D'ARNO (01/10/2026) : « Toute flèche ou tout bouton de retour ramène à l'ÉCRAN PRÉCÉDENT réellement
   * visité, dans l'état exact où on l'a quitté […]. Jamais vers une destination fixe quand on venait d'ailleurs. »
   *
   * 🔴 IL RECULE DANS L'HISTORIQUE QUAND IL LE PEUT, et c'est ce qui rend la position de défilement, la page de
   * liste et la recherche sans que personne ait à les sauvegarder : le navigateur les tient déjà. « ← » fait alors
   * EXACTEMENT ce que fait le bouton « Précédent » — autre exigence d'Arno.
   *
   * ⚠️ ET IL VA DROIT AU PARENT QUAND RECULER RENDRAIT AUTRE CHOSE : un mail atteint depuis un mail voisin a bien
   * la liste pour parent, mais l'entrée juste avant lui est l'autre mail. Le module pur tranche (`decisionRetour`).
   *
   * ⚠️ SANS RIEN DERRIÈRE (adresse collée, nouvel onglet), on ne sort jamais de l'application : on remonte d'un
   * cran logique — le dossier du mail, la liste de l'annuaire, l'écran partagé.
   */
  /**
   * ══ 🔴🔴 LOT HISTORIQUE-BIEN-3, POINT 4 — REVENIR À « L'HISTORIQUE DU BIEN » DEPUIS LA CONVERSATION ══════════
   *
   * DEMANDE D'ARNO (05/10/2026) : « un bouton “← Retour à l'historique du bien” dans la conversation [ramène]
   * EXACTEMENT au même état ».
   *
   * 🔴 `undefined` QUAND ON NE VIENT PAS DE LÀ, et c'est ce qui fait que le bouton n'existe pas alors. Un bouton
   * toujours présent aurait proposé de « revenir » à un écran où l'on n'est jamais allé.
   *
   * 🔴 LA FICHE EST RELUE DANS L'ÉTAT RANGÉ, et non devinée : la conversation ne sait pas de quel bien elle a
   * été ouverte, et le jeton, lui, le sait. Deviner la fiche depuis le fil aurait pu ramener sur un AUTRE bien
   * — un même échange peut porter plusieurs logements.
   *
   * ⚠️ `pousser: true` : on AJOUTE une entrée d'historique plutôt que de reculer, parce qu'on peut être arrivé
   * dans la conversation par un autre chemin que le bloc (un clic dans la boîte, puis une navigation). Reculer
   * aurait alors quitté un écran qu'on n'avait pas ouvert depuis la fiche.
   */
  /**
   * 🔴 LE DERNIER JETON POSÉ PAR LE BLOC « HISTORIQUE DU BIEN ». Une référence et non un état : il est lu dans
   * le MÊME geste que celui qui le pose, avant tout nouveau rendu. Voir la correction notée sur `onOuvrirFil`.
   */
  const jetonPose = useRef<string | null>(null);

  const retourHistoriqueBien = useMemo(() => {
    const j = etatUrl.hdb ?? null;
    if (j === null || typeof window === 'undefined') return undefined;
    let fiche: FicheUrl | null = null;
    try {
      const brut = window.sessionStorage.getItem(`${CLE_RETOUR_BIEN}${j}`);
      const e = brut === null ? null : etatRetourDepuisBrut(JSON.parse(brut));
      /* La clé rangée est la clé WIPPIMMO du bien : l'adresse de la fiche l'écrit `bien-<n>` (lot
         HISTORIQUES-UNE-SEULE-REGLE, point 6), la seule forme qui marche avec un numéro de lot. */
      const n = e === null ? Number.NaN : Number(e.fiche);
      if (Number.isSafeInteger(n) && n > 0) fiche = { sorte: 'bien', id: n };
    } catch { fiche = null; }
    if (fiche === null) return undefined;
    const cible = fiche;
    return () => aller({ ...ETAT_DEFAUT, ecran: 'annuaire', fiche: cible, hdb: j });
  }, [etatUrl.hdb, aller]);

  /**
   * 🔴🔴 LOT BOUTON-HISTORIQUE-SUR-LES-MAILS-RATTACHES — le bouton « Historique » d'un mail ouvre la fiche du bien, posée
   * sur son historique (`bloc=vie`). Et le bien d'où l'on vient (jeton `hdb`, même lecture que `retourHistoriqueBien`)
   * n'y est pas proposé : on y est déjà.
   */
  const ouvrirFicheBien = useCallback((cle: string) => {
    const f = ficheHistoriqueDuBien(cle);
    if (f !== null) aller({ ...ETAT_DEFAUT, ecran: 'annuaire', fiche: f, bloc: 'vie' });
  }, [aller]);
  const bienDuRetour = useMemo((): string | null => {
    const j = etatUrl.hdb ?? null;
    if (j === null || typeof window === 'undefined') return null;
    try {
      const brut = window.sessionStorage.getItem(`${CLE_RETOUR_BIEN}${j}`);
      const e = brut === null ? null : etatRetourDepuisBrut(JSON.parse(brut));
      return e === null ? null : e.fiche;
    } catch { return null; }
  }, [etatUrl.hdb]);

  const retour = useCallback(() => {
    if (typeof window === 'undefined') return;
    const courant = lireEtatUrl(window.location.search);
    const memoire = lireMemoire(window.history.state);
    // 🔴 Arno (11/11/2026) — arrivé ici d'une AUTRE page (aucune mémoire du module) : le « ← Retour » y ramène, dans son état.
    if ((memoire?.parent ?? null) === null && retourVersOrigine()) return;
    const d = decisionRetour(courant, memoire);
    if (d.sorte === 'reculer') { window.history.back(); return; }
    aller(d.etat);
  }, [aller]);
  /**
   * 🔴 Arno (11/11/2026) — « ← Retour à la Gestion » / « ← Boîte » : venu d'un écran de la Gestion, il y revient TEL QU'IL ÉTAIT (ligne
   * dépliée, filtres, défilement), sans recharger ; sinon, l'écran par défaut, comme avant.
   */
  const retourEcranOuDefaut = useCallback(() => {
    if (retourVersOrigine({ memePage: true, naviguer: (u) => aller(lireEtatUrl(new URL(u, window.location.origin).search)) })) return;
    aller({ ...ETAT_DEFAUT });
  }, [aller]);

  /**
   * Lit l'écran et RENVOIE le résultat sans toucher à aucun état : c'est l'appelant qui décide quoi en faire. Un refus
   * (403/401) n'est pas une panne, et il est dit pour ce qu'il est — envoyer chercher un bug là où le motif est « pas
   * le droit » fait perdre une demi-journée.
   */
  const lire = useCallback(async (): Promise<Chargement> => {
    try {
      /**
       * 🔴 LOT LISTE-PAGINATION — LE RANG DE LA PAGE DE LA FILE VOYAGE AVEC LA DEMANDE. `0` (le défaut) n'est PAS
       * écrit dans l'adresse : un défaut écrit n'est plus un défaut, et la route rend alors exactement ce qu'elle
       * rendait avant ce lot. Le rang est lu dans une référence et non dans les dépendances de ce rappel : `lire`
       * doit garder la MÊME identité d'un rendu à l'autre, sans quoi l'effet de montage se rejouerait sans fin.
       */
      const rang = pageFileRef.current;
      const res = await fetch(`/api/admin/gestion${rang > 0 ? `?filePage=${rang}` : ''}`, { cache: 'no-store' });
      if (!res.ok) return { etat: 'erreur', message: messageErreurHttp(res.status) };
      return { etat: 'ok', data: (await res.json()) as EtatEcran };
    } catch {
      return { etat: 'erreur', message: messageErreurHttp(0) };
    }
  }, []);

  // Chargement au montage. Le premier acte de l'effet est un `await` → aucun `setState` synchrone dans le corps de
  //   l'effet (cascade de rendus), et `annule` empêche d'écrire dans un composant démonté. Même patron que les autres
  //   écrans de l'admin.
  useEffect(() => {
    let annule = false;
    void (async () => {
      const r = await lire();
      if (annule) return;
      setMaintenant(new Date());
      setVue(r);
    })();
    return () => { annule = true; };
  }, [lire]);

  /**
   * Relecture DEMANDÉE (clic) : ici l'indicateur d'attente est attendu par celui qui vient de cliquer.
   *
   * LOT 4c — elle REFERME tout panneau ouvert, et c'est structurel, pas cosmétique : la liste qu'on vient de relire
   * n'est plus celle sur laquelle l'utilisateur avait cliqué (un échange rattaché en sort, les suivants remontent).
   * Le faire ICI plutôt qu'à chaque appelant est le seul moyen qu'aucun chemin ne l'oublie — relève automatique et
   * bouton « Rafraîchir » compris.
   */
  const charger = useCallback(async () => {
    setPanneau(null);
    setVue({ etat: 'charge' });
    /* ⚠️ `chargerARattacher()` A DISPARU D'ICI pour la même raison qu'au-dessus : son compteur n'existe plus. */
    const r = await lire();
    setMaintenant(new Date());
    setVue(r);
  }, [lire]);

  /**
   * ══ LOT ÉCRAN-VIVANT — LE RAFRAÎCHISSEMENT DISCRET ═══════════════════════════════════════════════════════════
   * Le MÊME chargement que `charger`, MOINS les deux choses qui se voient :
   *   · il ne referme AUCUN panneau ouvert — personne n'a cliqué, rien ne doit se replier sous les doigts ;
   *   · il ne passe PAS par « chargement » — sinon l'écran clignoterait toutes les 30 secondes.
   * Il remplace les données en place, et c'est tout. Un mail ouvert, un brouillon en cours, une recherche tapée
   * vivent dans des composants enfants qui ne sont pas remontés : rien de cela n'est touché.
   */
  const rafraichirDiscret = useCallback(async () => {
    const r = await lire();
    setMaintenant(new Date());
    // ⚠️ ON N'ÉCRASE PAS UN ÉCHEC PAR UN ÉCHEC : si la lecture rate alors que l'écran affiche déjà des données,
    //   on garde ce qui est affiché. Un battement qui échoue ne doit pas vider l'écran de quelqu'un qui travaille.
    setVue((avant) => (r.etat === 'ok' || avant.etat !== 'ok' ? r : avant));
  }, [lire]);

  /* 🔴 LOT GESTION-VALIDATION-MONGA (Arno, 10/11/2026) — une étape validée ou refusée sur une frise (événement ouvert, fiche du
     bien) relit les vignettes : l'encadré rouge s'éteint, et l'événement reprend sa place, sans recharger la page. */
  useEffect(() => ecouterFrise(() => { void rafraichirDiscret(); }), [rafraichirDiscret]);

  // LOT 3 — une passe réussie change ce qui est à l'écran : on recharge, sans recharger la page.
  const { enCours: releveEnCours, message: releveMsg, releverMaintenant } = useReleveGestion(() => { void charger(); });

  /**
   * ══ 🔴 LOT ÉCRAN-VIVANT — LE BATTEMENT : L'ÉCRAN SE MET À JOUR TOUT SEUL ══════════════════════════════════════
   * LE DÉFAUT RÉPARÉ, constaté le 26/09/2026. Arno signale « la relève automatique ne fonctionne pas ». Elle
   * fonctionnait : 83 messages étiquetés depuis la veille, 83 en base, aucun manquant. C'est cet écran qui ne
   * bougeait pas — chargé UNE FOIS au montage, et plus jamais. Il répétait « dernière passe il y a 46 s » une heure
   * durant, et la Réception restait figée sur le dernier mail connu au chargement.
   *
   * ⚠️ DEUX HORLOGES, ET IL FAUT LES DEUX :
   *   · `maintenant` avance à CHAQUE battement, même quand rien n'a changé — sans quoi « il y a 46 s » reste écrit
   *     indéfiniment. Il ne coûte aucune requête ;
   *   · les DONNÉES ne se relisent que si l'empreinte a changé (1,2 ms mesuré, contre une lecture complète de la
   *     file, des cartes, des compteurs, de la veille et de la copie).
   *
   * 🔴 CE QUI EMPÊCHE LA BOUCLE DE RENDU QUI A SATURÉ LA MÉMOIRE DANS `BoiteMail` :
   *   ① `empreinteSuivante` rend la MÊME référence quand rien n'a bougé — aucun rendu inutile, aucun effet relancé ;
   *   ② l'empreinte vit dans une RÉFÉRENCE (`useRef`), pas dans un état : la comparer ne déclenche aucun rendu ;
   *   ③ l'effet ne dépend QUE de fonctions mémoïsées et d'une période constante — il est posé UNE fois, et son
   *      `clearInterval` est rendu dans tous les cas ;
   *   ④ rien ne s'accumule : on remplace, on n'ajoute jamais.
   */
  const empreinte = useRef<Empreinte | null>(null);
  const enVol = useRef(false);
  /**
   * LOT VEILLE-VIVE — l'état de la relève tel que le BATTEMENT l'a vu, et non tel que la page l'a chargé.
   *
   * ⚠️ UN ÉTAT, PAS UNE RÉFÉRENCE — contrairement à l'empreinte. L'empreinte sert à DÉCIDER (comparer sans provoquer
   * de rendu) ; celui-ci est AFFICHÉ, donc un rendu est exactement ce qu'on veut quand il change. `veilleSuivante`
   * garantit qu'il ne change que lorsque la valeur change vraiment.
   */
  const [veilleVive, setVeilleVive] = useState<VeilleVive | null>(null);
  /**
   * LOT VEILLE-VIVE — QUAND LE DERNIER BATTEMENT A-T-IL RÉUSSI ? Initialisé au montage : la page vient d'être servie,
   * ses valeurs sont donc fraîches. Mis à jour à chaque battement RÉUSSI, jamais à un battement raté — c'est tout
   * l'objet du champ : distinguer « la relève est arrêtée » de « je ne peux plus le vérifier ».
   */
  const [mesureLe, setMesureLe] = useState<string>(() => new Date().toISOString());
  /** Ce que le battement a vu arriver sans pouvoir le montrer. Remis à zéro dès que la liste se recharge. */
  const [courrierNouveau, setCourrierNouveau] = useState(0);
  /* 🔴 LOT GESTION-TACHES-PAGE — les tâches lues pour la pastille du raccourci « Tâches » (relues après chaque geste sur
     une tâche) ; le chiffre se recalcule chaque minute (passage de minuit). Sans la migration 346 : aucune pastille. */
  const [tachesLues, setTachesLues] = useState<Tache[]>([]);
  const [minute, setMinute] = useState(() => new Date());
  useEffect(() => {
    let vivant = true;
    const lire = () => { void lireTaches(null).then((r) => { if (vivant && r.etat === 'ok') setTachesLues(r.taches); }); };
    lire();
    const lacher = ecouterTaches(lire);
    const t = window.setInterval(() => setMinute(new Date()), 60_000);
    return () => { vivant = false; lacher(); window.clearInterval(t); };
  }, []);
  const tachesDuJour = compterTachesDuJour(tachesLues, minute);
  // 🔴 Arno (10/11/2026) — la pastille « Préavis » du menu : les préavis EN ALERTE, relus comme le bloc (30 s, retour sur l'onglet, après un geste).
  const preavisEnAlerte = usePreavisEnAlerte(true, API_PREAVIS_GESTION);
  // 🔴 Arno (24/11/2026) — les deux pastilles de « 20 % à restituer » dans la colonne de gauche (copropriétés à compléter ; locataires en urgence)
  const pastillesVingt = usePastillesVingt(API_PREAVIS_GESTION);
  // 🔴 Arno (01/12/2026, 11h34) — la pastille de « Entretiens » (Alerte + Dépassé)
  const { pastille: pastilleEntretiens, alerte: alerteEntretiens } = useBoutonEntretiens(API_PREAVIS_GESTION);
  // 🔴🔴 (Arno, 01/12/2026, 21h28) les trois suivis annuels : leur pastille et leur coloration, calculées par le serveur (le moteur commun)
  const boutonAL = useBoutonEntretiens(API_PREAVIS_GESTION, CONFIG_ASSURANCE_LOCATAIRE);
  const boutonPNO = useBoutonEntretiens(API_PREAVIS_GESTION, CONFIG_ASSURANCE_PNO);
  const boutonTF = useBoutonEntretiens(API_PREAVIS_GESTION, CONFIG_TAXE_FONCIERE);
  // 🔴 (Arno, 20/11/2026, lot 6) le nombre d'écritures dans la file « Adresses à vérifier » (relu à chaque écran ; l'écran de la file le tient à jour)
  const [adressesAVerifier, setAdressesAVerifier] = useState(0);
  useEffect(() => {
    let vivant = true;
    fetch('/api/admin/gestion/adresses-a-verifier?compte=1', { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: { compte: number } }>)
      .then((j) => { if (vivant && j.etat === 'ok' && j.data) setAdressesAVerifier(j.data.compte); }).catch(() => undefined);
    return () => { vivant = false; };
  }, [ecran]);

  useEffect(() => {
    // 🔴 LOT GESTION-TITRE-TACHES — la page Tâches n'affiche plus l'état de la relève : pas de battement ici. Il
    //   reprend (avec une mesure immédiate) dès qu'on revient sur un autre écran. L'ADRESSE est lue aussi : au premier
    //   rendu, `ecran` vaut encore le défaut (la boîte) le temps que l'effet de montage la lise — sans quoi une
    //   ouverture directe de `?ecran=taches` mesurait une fois la relève pour rien.
    // 🔴 Arno (10/11/2026) — la pleine page Préavis n'affiche pas non plus l'état de la relève (même raison).
    const sansReleve = (e: string): boolean => e === 'taches' || e === 'preavis';
    if (sansReleve(ecran) || sansReleve(lireEtatUrl(window.location.search).ecran)) return;
    let vivant = true;

    const battre = async (): Promise<void> => {
      if (!vivant || enVol.current) return;
      if (!peutBattre({
        visible: typeof document === 'undefined' || document.visibilityState !== 'hidden',
        chargementEnCours: false, gesteEnCours, releveEnCours,
      })) return;

      enVol.current = true;
      try {
        const res = await fetch('/api/admin/gestion/empreinte', { cache: 'no-store' });
        if (!res.ok || !vivant) return;
        const apres = (await res.json()) as Empreinte & { veille?: VeilleVive };
        if (!vivant || typeof apres.messageMax !== 'number') return;

        const avant = empreinte.current;
        const quoi = aRafraichir(avant, apres);
        empreinte.current = avant === null ? apres : empreinteSuivante(avant, apres);

        // L'HEURE AVANCE À CHAQUE BATTEMENT. C'est le correctif du « il y a 46 s » figé, et il ne coûte rien.
        setMaintenant(new Date());

        /**
         * ══ 🔴 LOT VEILLE-VIVE — ET L'ÉTAT DE LA RELÈVE AVANCE AVEC ELLE ════════════════════════════════════════
         * C'EST LE CORRECTIF DU BANDEAU MENTEUR, prouvé le 27/09/2026 : « arrêtée depuis 12 min » à 01:43 alors que
         * le journal montre une passe chaque minute de 01:05 à 01:45. `aRafraichir` rendait déjà un drapeau
         * `bandeau` pour exactement ce cas — et RIEN ne le lisait. L'horloge avançait, l'heure de la dernière passe
         * restait celle du chargement de la page, et le seuil des dix intervalles finissait par être franchi.
         *
         * ⚠️ ON MET À JOUR SANS RECHARGER L'ÉCRAN. Une passe vide ne justifie pas de relire la file, les cartes et
         * les compteurs — mais elle change l'heure de la dernière passe, et c'est tout ce qu'il faut suivre.
         * `veilleSuivante` garde la MÊME référence quand rien n'a changé : aucun rendu inutile, et la boucle qui a
         * saturé la mémoire dans `BoiteMail` ne peut pas revenir par ici.
         */
        if (apres.veille) setVeilleVive((v) => veilleSuivante(v, apres.veille as VeilleVive));
        // ⚠️ SEULEMENT SUR UN BATTEMENT RÉUSSI. Un `catch` plus bas laisse donc cette date vieillir, et le bandeau
        //   passe à « impossible de vérifier » au lieu d'accuser la relève d'être arrêtée.
        setMesureLe(new Date().toISOString());

        if (quoi.donnees) {
          if (avant !== null && apres.messageMax > avant.messageMax) {
            setCourrierNouveau((n) => n + (apres.messageMax - avant.messageMax));
          }
          await rafraichirDiscret();
        }
      } catch {
        // Silence volontaire : l'écran garde ce qu'il affiche. Un battement raté n'est pas une panne à annoncer.
      } finally {
        enVol.current = false;
      }
    };

    const minuterie = setInterval(() => { void battre(); }, PERIODE_BATTEMENT_MS);
    // Un onglet qui redevient visible a peut-être manqué des battements (le navigateur les ralentit) : on rattrape
    //   tout de suite, sinon l'heure affichée serait fausse au retour.
    const surVisibilite = (): void => { if (document.visibilityState === 'visible') void battre(); };
    document.addEventListener('visibilitychange', surVisibilite);
    void battre();   // une première mesure, pour avoir un point de comparaison

    return () => {
      vivant = false;
      clearInterval(minuterie);
      document.removeEventListener('visibilitychange', surVisibilite);
    };
  }, [rafraichirDiscret, gesteEnCours, releveEnCours, ecran]);

  /**
   * LOT 5e — le contexte de rédaction, demandé UNE FOIS au montage. Un échec le laisse à `null` : aucun bouton
   * d'écriture ne s'affiche alors, et la conversation reste exactement celle d'avant ce lot. Se taire vaut mieux que
   * proposer un geste dont on ne sait pas s'il aboutira.
   */
  useEffect(() => {
    let annule = false;
    void (async () => {
      try {
        const res = await fetch('/api/admin/gestion/redaction', { cache: 'no-store' });
        if (!res.ok || annule) return;
        const c = (await res.json()) as ContexteRedactionEcran & { brouillons?: number };
        if (annule || typeof c.schemaPret !== 'boolean') return;
        // 🔴 (Arno, 27/11/2026, 12h37) la lecture du contexte vit dans contexteRedactionLu (la Location la partage) : DÉPLACÉE, pas copiée
        setRedaction(contexteRedactionLu(c));
        setBrouillonsTotal(typeof c.brouillons === 'number' ? c.brouillons : 0);
      } catch { /* aucun bouton d'écriture : voir l'encadré */ }
    })();
    return () => { annule = true; };
  }, []);

  /**
   * LOT 5-FUSION — les nombres des trois étiquettes qui se calculent sur TOUTE la boîte. Demandés SEULEMENT en entrant
   * en plein écran : ce regroupement balaie les 56 000 messages, et le faire payer à l'écran d'accueil pour une
   * colonne qu'on n'y affiche pas serait une lenteur offerte. Un échec laisse les étiquettes SANS nombre plutôt
   * qu'avec des nombres faux — l'écran reste utilisable, il ne raconte simplement rien qu'il ne sait pas.
   */
  useEffect(() => {
    if (ecran !== 'boite') return;
    /**
     * 🔴🔴 LOT STATUT-LIGNE-APRES-CLASSEMENT — LE GARDE D'UNICITÉ EST DEVENU UNE VERSION.
     *
     * Il s'écrivait `comptesBoite !== null` : une seule lecture, jamais rejouée. On lit maintenant « ai-je déjà
     * lu CETTE version ? », ce qui garde le même comportement (aller et revenir en plein écran ne redemande
     * rien) tout en permettant à un classement de réclamer une relecture. La référence est posée AVANT la
     * requête : deux rendus rapprochés ne lanceraient pas deux fois la même lecture.
     *
     * ⚠️ UN ÉCHEC NE REMET PAS LA RÉFÉRENCE EN ARRIÈRE, exactement comme avant ce lot : la colonne reste alors
     * sans nombres plutôt que de réessayer en boucle à chaque rendu.
     */
    if (comptesCharges.current === versionComptes) return;
    comptesCharges.current = versionComptes;
    let annule = false;
    void (async () => {
      try {
        const res = await fetch('/api/admin/gestion/boite/comptes', { cache: 'no-store' });
        if (!res.ok || annule) return;
        const c = (await res.json()) as {
          lisibles?: number; automatiques?: number; envoyes?: number; reception?: number; corbeille?: number | null;
          spam?: number; aClasser?: number;
        };
        if (!annule && typeof c.lisibles === 'number') {
          // `reception` est le compte de l'étiquette Réception (au moins un message reçu). Une réponse plus ancienne
          //   que ce lot ne le porte pas : on retombe alors sur `lisibles`, le comportement d'avant.
          setComptesBoite({
            lisibles: c.lisibles, automatiques: c.automatiques ?? 0, envoyes: c.envoyes ?? 0,
            reception: c.reception ?? c.lisibles,
            // `null` = migration 251 absente : l'étiquette « Corbeille » ne s'affiche pas du tout (voir plus bas).
            corbeille: c.corbeille ?? null,
            // LOT ERGO-BOITE-3 — `undefined` (réponse plus ancienne, ou migration 263 absente) se PROPAGE tel quel :
            //   l'entrée « Spam » reste alors sans nombre et disparaît de la colonne, au lieu d'annoncer un zéro
            //   qu'on n'a pas mesuré. Un `?? 0` ici aurait été le mensonge poli.
            spam: c.spam,
            // 🔴🔴 LOT DOSSIER-A-CLASSER — `undefined` SE PROPAGE TEL QUEL, comme `spam` juste au-dessus : sans
            //   le nombre, l'entrée s'affiche sans compteur plutôt que d'annoncer un zéro qu'on n'a pas mesuré.
            aClasser: c.aClasser,
          });
        }
      } catch { /* étiquettes sans nombre : voir l'encadré */ }
    })();
    /**
     * ══ 🔴🔴 LOT FILTRE-NON-LUS-BLOQUANT, POINT 1 — UNE LECTURE ABANDONNÉE DOIT POUVOIR ÊTRE REPRISE ═════════
     *
     * CONSTAT D'ARNO : « la colonne de gauche perd des informations : le total de Réception disparaît, les
     * compteurs d'Envoyés, Courrier automatique, À classer, Spam disparaissent, et l'entrée Corbeille
     * disparaît complètement. »
     *
     * 🔴 CE N'EST PAS LE FILTRE — mesuré : un chargement direct de `?filtre=non-lus` rend une colonne
     * COMPLÈTE. C'est `comptesBoite` resté `null`, et les sept nombres en dépendent tous.
     *
     * 🔴 ET VOICI COMMENT IL POUVAIT LE RESTER POUR DE BON. La référence est posée AVANT la requête (garde
     * d'unicité), et un échec ne la remet pas en arrière — c'est voulu, pour ne pas réessayer en boucle. Mais
     * la MÊME règle s'appliquait à une lecture seulement ABANDONNÉE : changer d'écran pendant les ~124 ms que
     * prend la route (mesuré) déclenche ce nettoyage, la réponse est jetée… et la version est déjà consommée.
     * Au retour, l'effet se tait, et la colonne n'a plus de nombres jusqu'au prochain rechargement complet.
     *
     * ⚠️ UN ABANDON N'EST PAS UN ÉCHEC, et c'est toute la distinction : personne n'a répondu « non », on a
     * simplement cessé d'écouter. On rend donc la version, et seulement dans ce cas — un échec, lui, continue
     * de ne pas réessayer, exactement comme avant ce lot.
     */
    return () => {
      annule = true;
      if (comptesCharges.current === versionComptes && comptesBoite === null) comptesCharges.current = -1;
    };
  }, [ecran, versionComptes, comptesBoite]);

  /** Un geste = un appel, un compte rendu, un rechargement. Jamais un silence, succès comme échec. */
  const agir = useCallback(async (url: string, methode: 'POST' | 'DELETE', succes: string, corps?: unknown) => {
    if (gesteEnCours) return;
    setGesteEnCours(true);
    setGeste(null);
    try {
      const res = await fetch(url, {
        method: methode,
        ...(corps === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; erreur?: string };
      if (!res.ok || !data.ok) {
        setGeste({ ton: 'erreur', texte: data.erreur ?? (res.status === 403 ? 'Droit retiré : reconnectez-vous.' : 'Geste impossible.') });
        return;
      }
      /* 🔴🔴 LOT COMPTEURS-CORBEILLE-RECEPTION — `agir` est la porte des gestes de la FILE (sans suite, affectation,
         rattachement) : ils déplacent « À classer » et « À rattacher ». Ils passent donc par la même porte que les
         autres, et les compteurs suivent. */
      surGeste(succes);
      setPanneau(null);
      await charger();
    } catch {
      setGeste({ ton: 'erreur', texte: 'Geste impossible : le serveur n’a pas répondu.' });
    } finally {
      setGesteEnCours(false);
    }
  }, [gesteEnCours, charger]);

  if (vue.etat === 'charge') return <><style>{CSS_GESTION}</style><style>{CSS_BARRE_PAGES}</style><p className="gst-info" role="status">Chargement…</p></>;
  if (vue.etat === 'erreur') {
    return (
      <>
        <style>{CSS_GESTION}</style><style>{CSS_BARRE_PAGES}</style>
        <p className="gst-erreur" role="status">{vue.message}</p>
        <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => void charger()}>Réessayer</button>
      </>
    );
  }

  const d = vue.data;
  const ref = maintenant ?? new Date();
  const troncEv = mentionTroncature(d.evenements.length, d.evenementsTotal);
  /**
   * LE POSTE DE TRI, RENDU UNE SEULE FOIS, et affiché à deux endroits : dans la colonne de gauche de l'écran partagé,
   * et sous l'étiquette « À classer » du plein écran. Un seul rendu, donc un seul comportement — le recopier aurait
   * fait deux files qui divergent au premier changement.
   *
   * LOT 5-FUSION-B — le bouton dit « Classer dans une carte » PARTOUT, écran partagé compris (décision d'Arno du
   * 24/09/2026 ; il disait « Affecter à un événement »). Même bouton, même route, même journal : seul le mot change,
   * comme « Replier » avait remplacé « Fermer » au lot 4c. Deux mots pour un même geste font douter qu'il s'agisse du
   * même geste — c'est précisément ce qu'on évite.
   */
  /**
   * ══ 🔴🔴 LOT LISTE-PAGINATION — LA BARRE DE LA FILE « SANS ÉVÉNEMENT » ═══════════════════════════════════════
   *
   * CE QUE ÇA RÉPARE. Cette liste montrait les 50 premiers échanges et le disait honnêtement (« 50 affichés sur
   * 523 ») — mais sans AUCUN moyen d'atteindre les 473 autres. La mention de troncature disait la vérité et
   * laissait sans recours ; la barre donne le recours, et le total devient celui de la catégorie, comme partout.
   *
   * 🔴 LA SUITE SE DÉDUIT DU TOTAL ICI, et c'est l'exception qui confirme la règle du lot. Ailleurs on refuse de
   * la déduire, parce que le serveur sait mieux (il lit une ligne de plus). Ici la file est bornée à la fenêtre
   * d'activité et son total sort de la MÊME requête que les lignes, dans la même transaction logique : les deux
   * ne peuvent pas s'écarter d'un cran. Au pire, la dernière page serait vide — et la barre y reste visible pour
   * pouvoir revenir (cf. `barrePagination`).
   *
   * ⚠️ CHANGER DE PAGE RELIT L'ÉCRAN : la file vit côté serveur, on ne la découpe pas en mémoire. On pose la
   * référence AVANT l'appel, puisque c'est elle que `lire` consulte.
   */
  const allerPageFile = (vers: number) => {
    const rang = Math.max(0, vers);
    pageFileRef.current = rang;
    setPageFile(rang);
    setPanneau(null);
    void charger();
  };
  const barreFile = (ou: 'haut' | 'bas') => (
    <BarrePages ou={ou} page={pageFile} lignes={d.file.length} total={d.filsTotal}
      suite={(pageFile + 1) * PAR_PAGE < d.filsTotal} nom="la file" onPage={allerPageFile} />
  );
  /**
   * 🔴🔴 LOT RETRAIT-ECHANGES-SANS-EVENEMENT, CHOIX « 1 » D'ARNO (14/10/2026) — LES DEUX MENTIONS DE LA SECTION RETIRÉE
   * de l'écran partagé sont ici, EN TÊTE de la vue « À classer » de la boîte mail (la même file), au mot près : la
   * troncature, et la fenêtre d'activité avec sa sortie « Les voir dans la boîte mail ». Un outil qui cache sans le dire
   * ment.
   */
  const troncFile = mentionTroncature(d.file.length, d.filsTotal);
  const mentionsFile = (
    <>
      {troncFile && <p className="gst-tronc">{troncFile}</p>}
      {d.filsTropAnciens > 0 && (
        <p className="gst-tronc">
          {d.filsTropAnciens} échange{d.filsTropAnciens > 1 ? 's' : ''} plus ancien{d.filsTropAnciens > 1 ? 's' : ''} que {d.fenetreJours} jours
          {' '}ne {d.filsTropAnciens > 1 ? 'sont' : 'est'} pas affiché{d.filsTropAnciens > 1 ? 's' : ''} dans la file.
          {' '}Rien n’est supprimé : {d.filsTropAnciens > 1 ? 'ils restent' : 'il reste'} en base.
          {' '}
          <button type="button" className="gst-lien-bouton"
            onClick={() => { setPanneau(null); aller({ ecran: 'boite', etiquette: ETIQUETTE_RECEPTION, filOuvert: null }); }}>
            Les voir dans la boîte mail
          </button>
        </p>
      )}
    </>
  );
  const fileAClasser = d.file.length === 0 && pageFile === 0
    ? <>{mentionsFile}<p className="gst-vide">{messageFileVide(d)}</p></>
    : (
      <>
      {mentionsFile}
      {barreFile('haut')}
      <ul className="gst-liste">
        {d.file.map((f) => (
          <LigneFil key={f.filId} fil={f} maintenant={ref}
            ouvert={panneau === f.filId}
            onOuvrir={() => aller({ ...etatUrl, filOuvert: f.filId })}
            occupe={gesteEnCours}
            onAffecter={() => setPanneau(panneau === f.filId ? null : f.filId)}
            onSansSuite={() => void agir(`/api/admin/gestion/fils/${f.filId}/sans-suite`, 'POST', 'Échange classé sans suite. Il reviendra dans la file si un nouveau message y arrive.', {})}
            onFait={(m) => { surGeste(m); setPanneau(null); void charger(); }}
            onAnnuler={() => setPanneau(null)} />
        ))}
      </ul>
      {barreFile('bas')}
      </>
    );

  /**
   * ══ 🔴🔴 LOT VIGNETTE-EVENEMENT, POINT 1 — OUVRIR LA FICHE DU BIEN SUR CET ÉVÉNEMENT ══════════════════════════
   *
   * Arno : « ouvre la fiche du bien, défile jusqu'au bloc Événements, déplie cet événement et centre sa frise sur
   * la dernière étape ».
   *
   * 🔴 LA FICHE D'UN BIEN S'ADRESSE PAR SA CLÉ WIPPIMMO (`SORTES_FICHE_PAR_CLE`), et l'événement visé voyage dans
   * l'adresse à côté d'elle : c'est la fiche qui se pose dessus, et elle le refera après un rechargement ou sur
   * un lien envoyé à un collègue.
   */
  const ouvrirBienSurEvenement = (cleBien: string, evenementId: number): void => {
    const n = Number(cleBien);
    if (!Number.isSafeInteger(n) || n <= 0) return;
    aller({ ...ETAT_DEFAUT, ecran: 'annuaire', fiche: { sorte: 'bien', id: n }, evenementVise: evenementId });
  };

  /**
   * ══ 🔴🔴 LOT CARTES-EVENEMENT-MEME-GESTE — LE SAUT AU PLEIN ÉCRAN PAR DOUBLE-CLIC A ÉTÉ RETIRÉ ══════════════
   *
   * Il vivait ici (`ouvrirPleinEcranSurEvenement`), posé la veille par le lot URGENCE-EVENEMENT. ARNO revient
   * dessus le 08/10/2026 : « Le double-clic de l'écran partagé N'OUVRE PLUS l'écran Événements centré. On passe
   * à l'écran Événements UNIQUEMENT par le bouton “Plein écran” de la colonne Événements. »
   *
   * 🔴 L'ADRESSE, ELLE, RESTE : `?ecran=evenements&evenement=<id>` centre, lisère et déplie toujours la carte —
   * « peut rester comme fonction d'adresse, mais plus aucun geste ne doit l'appeler par défaut » (Arno). C'est
   * pourquoi `vise` est toujours calculé ci-dessous : l'écran sait encore lire ce qu'on lui écrit, il ne l'écrit
   * simplement plus tout seul.
   */

  /**
   * ══ 🔴🔴 LOT FILTRES-EVENEMENTS-NEW, POINT 2 — LE TRI COURANT, ET LA LISTE RANGÉE ════════════════════════════
   *
   * ARNO : « Mêmes règles sur l'écran partagé et sur l'écran Événements en plein écran. UNE SEULE SOURCE DE
   * CALCUL, partagée par les deux écrans. […] Le choix du bouton est conservé entre l'écran partagé et le plein
   * écran (paramètre d'adresse &tri=new|urgent). »
   *
   * 🔴 LE TRI SE FAIT ICI, UNE FOIS, ET LES DEUX LISTES LISENT LE MÊME TABLEAU. `cartesDe(true)` et
   * `cartesDe(false)` partent donc du même ordre par construction — il n'y a pas deux endroits où il pourrait
   * diverger.
   *
   * 🔴 « L'ORDRE SE MET À JOUR SANS RECHARGEMENT » (Arno) : le tri est recalculé à CHAQUE rendu, à partir de
   * `d.evenements`. Lire un mail ou changer une urgence relit l'écran (`charger`), les cartes reviennent avec
   * leur nouveau statut, et la liste se reclasse au rendu suivant — sans que personne n'ait à l'ordonner.
   *
   * ⚠️ LE TRI NE MASQUE AUCUNE CARTE, et le plein écran compte `d.evenementsTotal`. Seule la colonne de la page partagée
   * retire les événements CLOS (Arno, 23/10/2026 — `evenementsEnCours`, juste dessous) : un filtre décidé et dit. `trierEvenements`
   * rend une COPIE de la même longueur, et c'est éprouvé.
   */
  const tri: TriEvenement = triValide(etatUrl.tri ?? undefined);
  /* 🔴🔴 (Arno, 17/12/2026) « remonté en tête de liste (plusieurs en alerte : le plus récemment modifié d'abord, avant tous les autres, quel que
     soit le tri choisi) » — la vue du créateur seulement (lui seul reçoit un résumé). Après CHAQUE tri : celui de l'écran, puis celui de la ligne de
     filtres plus bas. Un dernier « Vu » dans la page l'éteint ; l'événement reprend alors la place que le tri lui donne. */
  const alerteDe = (e: CarteEvenement): string | null => (enAlerte(e.nouveautesTiers, vusDeLaPage.get(e.evenementId)) ? e.nouveautesTiers.derniere : null);
  const evenementsRanges = remonterLesAlertes(trierEvenements(d.evenements, tri), alerteDe);
  /* Arno (23/10/2026) — la colonne « Événements » de la page partagée ne montre que les événements EN COURS (lus sur la frise :
     `etatAffiche` rend « traite » pour un événement clos). Le plein écran garde la liste entière (filtres, tableau de bord). */
  /* 🔴 Et, par sécurité (Arno, 23/10/2026), jamais un événement dont l'étape courante est « Clôture » (`auStadeCloture`). */
  const evenementsEnCours = evenementsRanges.filter((e) => !auStadeCloture(e));
  /**
   * ══ 🔴🔴 LOT EVENEMENTS-TABLEAU-DE-BORD — LA LISTE RESTREINTE PAR UN CHIFFRE DU TABLEAU DE BORD ═══════════
   *
   * 🔴 ON FILTRE PAR IDENTIFIANTS, et non en recalculant le prédicat ici. C'est la seule façon que le chiffre
   * affiché (« 4 devis en attente ») et la liste qu'il ouvre disent la MÊME chose : l'ensemble est celui que
   * le serveur a compté, et le chiffre en est la taille. Deux calculs auraient fini par différer d'un.
   *
   * ⚠️ TANT QUE LES ENSEMBLES NE SONT PAS ARRIVÉS, LA LISTE EST ENTIÈRE : `null` se lit « je ne sais pas
   * encore », jamais « rien ne correspond ». Afficher une liste vide pendant la lecture ferait croire que le
   * filtre n'a rien trouvé.
   *
   * ⚠️ LE TRI N'EST PAS TOUCHÉ : on filtre la liste DÉJÀ rangée, donc « New » et « Urgent » gardent leur sens
   * à l'intérieur du filtre.
   */
  /**
   * ⚠️ CE QUI ÉTAIT ÉCRIT ICI (lot EVENEMENTS-TABLEAU-DE-BORD) : UNE seule clé de filtre, lue telle quelle, et
   * un bandeau « N événements sur M ✕ » pour en sortir. C'était le minimum pour qu'un chiffre cliquable mène
   * quelque part, en attendant la ligne de filtres. Elle existe maintenant : les filtres se COMBINENT, et
   * l'état visible des boutons remplace le bandeau — demande d'Arno, mot pour mot.
   *
   * 🔴 LA MÊME CLÉ D'ADRESSE (`&evf=`), QUI PORTE DÉSORMAIS UNE LISTE. Un clic sur un chiffre du tableau de
   * bord allume donc le bouton correspondant de la ligne, et réciproquement : il n'y a qu'un seul endroit où
   * l'état est écrit.
   */
  const ligne = lireLigne(etatUrl.evf ?? null, etatUrl.tric ?? null, etatUrl.sens ?? null);
  const evenementsFiltres = remonterLesAlertes(trierLigne(appliquerFiltres(evenementsRanges, ligne, idsParFiltre), ligne), alerteDe);
  /** Poser un état de ligne dans l'adresse — une seule écriture, comme partout ailleurs dans cet écran. */
  const allerLigne = (suivant: EtatLigne) => aller({
    ...etatUrl, evf: ecrireLigne(suivant), tric: suivant.tri,
    sens: suivant.tri === null ? null : suivant.sens, filOuvert: null,
  });

  /**
   * LES DEUX BOUTONS, écrits une seule fois et rendus dans les deux en-têtes.
   *
   * 🔴 ILS ÉCRIVENT DANS L'ADRESSE, et non dans un état de composant : c'est ce qui conserve le choix d'un écran
   * à l'autre (la demande d'Arno), et ce qui le fait survivre au rechargement et au bouton « Précédent ».
   *
   * ⚠️ `...etatUrl` ET NON `...ETAT_DEFAUT` : changer de tri ne doit RIEN fermer d'autre — ni l'échange ouvert,
   * ni l'étiquette choisie. On ne déplace qu'une chose à la fois.
   */
  const boutonsDeTri = (
    <span className="gst-tris" role="group" aria-label="Trier les événements">
      {/**
        * 🔴🔴 LOT HARMONIE-BOUTONS-ET-TROMBONE, POINT 2a — LE FORMAT DES FILTRES DE LA BOÎTE, SANS COPIE.
        * Arno : « boutons “New” et “Urgent” → exactement ce format (actif = fond sombre comme “Tous”, inactif
        * = blanc). Le bleu clair actuel de “New” disparaît au profit de ce format. »
        * 🔴 PLUS AUCUNE CLASSE DE TON ICI : `.gst-tri--new` et `.gst-tri--urgent` ne peignaient QUE l'actif,
        * et c'est précisément ce que ce point remplace. L'état actif se dit toujours deux fois — le fond
        * sombre ET `aria-pressed`, que `BoutonPilule` porte.
        * ⚠️ LE GESTE NE CHANGE PAS D'UN IOTA : même `aller()`, même `&tri=` dans l'adresse, même « New » qui
        * s'écrit en retirant le paramètre plutôt qu'en l'écrivant.
        */}
      {TRIS_EVENEMENT.map((t) => (
        <BoutonPilule key={t} mot={motTri(t)} actif={tri === t}
          onClick={() => aller({ ...etatUrl, tri: t === 'new' ? null : t })} />
      ))}
    </span>
  );

  /**
   * Les cartes, écrites une seule fois : mêmes fonctions dans la colonne et en plein écran.
   *
   * 🔴 UN SEUL ARGUMENT LES SÉPARE (lot VIGNETTE-EVENEMENT, point 1) : dans l'écran PARTAGÉ, le bloc d'état cède
   * la place au gros bouton « Ouvrir la fiche du bien sur cet événement → » (accord d'Arno) ; en plein écran,
   * l'état reste. Deux listes écrites à la main auraient fini par diverger sur tout le reste.
   *
   * 🔴 LOT URGENCE-EVENEMENT, POINT 4 — ET C'EST CE MÊME ARGUMENT QUI DÉCIDE DU DOUBLE-CLIC : la carte sait dans
   * quel écran elle est rendue, et elle n'a donc pas besoin d'un second drapeau pour savoir où mener. L'événement
   * VISÉ, lui, ne peut l'être qu'en plein écran : dans l'écran partagé, `evenementVise` n'est pas lu de l'adresse
   * (`lireEtatUrl`), et la comparaison rend donc toujours faux — aucune carte n'y porte de liseré.
   */
  const cartesDe = (partage: boolean, liste: readonly CarteEvenement[] = evenementsRanges) => liste.map((e) => (
    <CarteVive key={e.evenementId} carte={e} maintenant={ref}
      partage={partage} onOuvrirBien={ouvrirBienSurEvenement}
      vise={!partage && (etatUrl.evenementVise ?? null) === e.evenementId}
      /* 🔴 LOT CARTES-EVENEMENT-MEME-GESTE — `onHistorique` est RETIRÉ avec le bouton « Tout l'historique des
         échanges → » qu'il servait : la carte dépliée ne montre plus que les infos manquantes et le bouton
         rouge. L'écran historique reste atteignable par le bien et par les personnes, comme avant. */
      onGeste={(message, options) => {
        surGeste(message, options);
        // Un détachement change AUSSI la file (l'échange y revient) : là, tout l'écran est relu. Une
        //   correction ou un changement d'état ne concernent que la carte — la relire elle seule évite
        //   de replier le dossier qu'on est en train de lire.
        if (options?.rechargerTout) void charger();
      }} />
  ));

  const etiquettes = etiquettesDeLEcran(d, comptesBoite, brouillonsTotal, nonLus.n, nonLus.partiel, etiquette);
  // LOT 5-VEILLE — l'état de la relève AUTOMATIQUE, calculé ici pour être rendu à l'identique dans les trois écrans.
  //   `ref` est l'instant de rendu déjà utilisé par le reste du bandeau : une seule horloge, aucun écart entre deux
  //   phrases voisines. Le repli couvre une réponse d'API plus ancienne que ce lot — l'écran ne doit jamais tomber
  //   parce qu'un champ manque.
  /**
   * LOT RATTACHEMENT-2 — l'enchaînement qui suit la relève (adresses, rattachement). Il se TAIT quand tout va bien :
   * une ligne de plus qui répète « tout va bien » chaque minute finirait par cacher celle qui dit le contraire.
   */
  const suite = etatSuite(d.suite ?? { resultat: null, detail: null, ms: null });

  /**
   * LOT COPIE-SURV — la COPIE des pièces vers le Drive. Trois tons, et la différence n'est pas cosmétique : une
   * alerte pour un arrêt SUBI que personne n'a voulu ni vu, une ligne calme pour un arrêt VOULU dont il reste du
   * travail, et rien du tout pendant qu'elle tourne ou quand tout est copié.
   */
  const copie = etatCopie(d.copie ?? { derniere: null, restantes: null, motifs: [] });

  /**
   * LOT RATTACHEMENT-2 — la cible de l'historique, LUE ici et nulle part ailleurs. `ecranUrl` la garde en texte brut
   * (c'est un module sans aucun import, c'est sa garantie) ; c'est `cibleDepuisTexte` qui juge si elle désigne
   * quelque chose, et une valeur illisible rend `null` plutôt qu'un écran blanc.
   */
  const cibleHistorique = cibleDepuisTexte(etatUrl.cible ?? null);
  /** 🔴 LOT HISTORIQUE-PERSONNE-SANS-BANDEAU — l'écran d'historique d'une fiche propriétaire ou locataire. */
  const historiquePersonne = ecran === 'historique' && cibleHistorique !== null
    && (cibleHistorique.sorte === 'proprietaire' || cibleHistorique.sorte === 'locataire');
  /** 🔴 LOT GESTION-TITRE-TACHES — la page Tâches n'a plus le bloc d'en-tête (relève, alertes, copie Drive). */
  /* 🔴 Arno (10/11/2026, accord explicite) — la pleine page Préavis perd, comme la page Tâches, tout le bloc d'en-tête de la Gestion. */
  const sansBlocEnTete = ecran === 'taches' || ecran === 'preavis';
  /* 🔴 Arno (20/11/2026, accord explicite pour CET écran) — « supprime-moi tout ce bloc dans cette page » : sur `?ecran=coproprietes`, ni le
     titre « Gestion » ni sa phrase ni « Rapprochement des dossiers clients » (feuille ci-dessous), ni le cadre de relève et ses boutons, ni
     l'alerte « relève arrêtée », ni « Copie des pièces vers le Drive à reprendre ». AFFICHAGE SEULEMENT, sur cet écran : partout ailleurs le bloc
     reste exactement le même, et les deux alertes qui ne sont pas dans la demande (rattachement en échec, copie ARRÊTÉE) restent ici aussi. */
  const sansBlocCopro = ecran === 'coproprietes';
  /* 🔴 Arno (25/11/2026, retrait accordé pour CET écran) — Gestion › « 20 % à restituer » (`?ecran=vingt_pourcent`) : le MÊME traitement que
     Copropriétés (f4e736fc) — ni titre « Gestion » ni sa phrase ni « Rapprochement des dossiers clients », ni le cadre de relève et ses boutons, ni
     l'alerte « relève arrêtée », ni « Copie des pièces vers le Drive à reprendre ». La page commence par « ← Retour à la Gestion ». AFFICHAGE
     SEULEMENT : aucun composant supprimé ; la boîte et les autres écrans gardent le bloc ; les deux alertes hors demande restent ici aussi. */
  /* 🔴 Arno (01/12/2026, 14h59, retrait accordé pour CET écran) — Gestion › « Entretiens » (`?ecran=entretiens`) : « supprimer le bloc de la copie 1 dans
     la page de la copie 2 » — le MÊME traitement que « 20 % à restituer ». « ← Retour à la Gestion » et l'écran Gestion lui-même ne changent pas. */
  /* 🔴 Arno (02/12/2026, 01h11, retrait accordé pour CES TROIS écrans) — Gestion › « Assurance locataire », « Assurance PNO », « Taxe foncière »
     (`?ecran=assurance_locataire|assurance_pno|taxe_fonciere`) : « supprime le bloc sur les pages "Assurance locataire", "Assurance PNO" et "Taxe
     foncière" » — le MÊME traitement que « Entretiens ». « ← Retour à la Gestion » et l'écran Gestion lui-même ne changent pas. */
  const sansBlocVingt = ecran === 'vingt_pourcent' || ecran === 'entretiens' || ecran === 'assurance_locataire' || ecran === 'assurance_pno' || ecran === 'taxe_fonciere';
  /* 🔴 Arno (26/11/2026, 11h36, retrait accordé pour CET écran) — Gestion › Syndics (`?ecran=syndics`) : « il faut supprimer le bloc d'en-tête dans
     cette page » — le MÊME traitement que Copropriétés et « 20 % à restituer » : ni titre « Gestion » ni sa phrase, ni le cadre « Dernière relève… »
     et ses boutons (Relever maintenant, Rafraîchir, Annuaire, À rattacher), ni la ligne « Relève automatique… », ni « Copie des pièces vers le
     Drive… ». La page commence par « ← Boîte · Syndics (N) · + Ajouter un syndic ». AFFICHAGE SEULEMENT : aucun composant supprimé ; la boîte et les
     autres écrans gardent le bloc (tous ces boutons y restent) ; les deux alertes hors demande (rattachement en échec, copie ARRÊTÉE) restent ici. */
  const sansBlocSyndics = ecran === 'syndics';

  /**
   * ══ 🔴 LOT VEILLE-VIVE — LE BANDEAU JUGE SUR CE QUE LE BATTEMENT A VU ═══════════════════════════════════════════
   * L'heure de la dernière passe vient du BATTEMENT quand il en a une, de la page sinon. Sans cette inversion, le
   * bandeau comparait une horloge vivante (`ref`, qui avance toutes les 30 s) à une heure gelée au chargement — et
   * annonçait « arrêtée » au bout de dix intervalles d'accalmie, pendant que la relève tournait chaque minute.
   *
   * Les deux RÉGLAGES (cadence attendue, tolérance) continuent de venir de la page : ils ne changent pas d'une
   * minute à l'autre, et les faire voyager à chaque battement serait payer pour rien.
   */
  const veillePage = d.veille ?? { derniereLe: null, resultat: null, erreur: null, intervalleS: 60, toleranceIntervalles: 10 };
  const veilleFraiche = veilleAAfficher(
    { derniereLe: veillePage.derniereLe, resultat: veillePage.resultat, dernierMailLe: d.dernierMailLe ?? null },
    veilleVive,
  );
  const veille = etatVeille({ ...veillePage, ...veilleFraiche, mesureLe }, ref);

  /**
   * ══ 🔴 LOT ERGO-BOITE — L'ORDINAIRE DESCEND, L'EXCEPTIONNEL RESTE EN HAUT ══════════════════════════════════════
   * Trois informations occupaient le haut de la page : l'heure de la dernière relève, la cadence, l'état de la copie
   * des pièces. Elles se CONSULTENT — on veut pouvoir y jeter un œil —, elles ne se LISENT pas à chaque ouverture.
   * Les descendre en petit dans la colonne rend au bandeau d'alerte, resté en haut, le pouvoir de se faire
   * remarquer : à force de trois pavés gris permanents, on n'en lisait plus aucun.
   *
   * 🔴 SEUL L'ORDINAIRE DESCEND. Une relève arrêtée, une copie arrêtée sur échec, un rattachement en échec : ces
   * trois-là s'affichent en haut de page, en rouge, comme aujourd'hui. C'est le partage qui fait tout l'intérêt du
   * déplacement, et c'est pour cela que la condition est écrite ici plutôt que dans la colonne.
   */
  const etatDiscret: string[] = [
    messageReleve({
      ...d,
      derniereReleveLe: veilleFraiche.derniereLe ?? d.derniereReleveLe,
      dernierMailLe: veilleFraiche.dernierMailLe,
    }, ref),
    ...(veille.niveau === 'ok' ? [veille.texte] : []),
    ...(copie.niveau === 'calme' ? [copie.texte] : []),
  ];

  /**
   * ══ 🔴🔴 (Arno, 02/12/2026, 01h16) « NE PAS CHANGER LE MENU DE LA COLONNE DE GAUCHE QUAND JE CLIQUE SUR L'UN DES BOUTONS » ══════════════════════════
   * LA CAUSE : la colonne de la boîte en plein écran n'existe que DANS `PleinEcranBoite` (elle s'y pose dans la barre de l'administration par un portail,
   * `ColonneMode`), et `PleinEcranBoite` n'était rendu QUE sur l'écran « boîte ». Un raccourci changeait d'écran : la boîte se démontait, sa colonne et
   * l'attribut `data-gst-plein` partaient avec elle, et la barre rendait ses tuiles (Statistiques, Internautes, Pilotage…).
   * LE REMÈDE, SANS COPIE : la MÊME boîte (`boiteAvec`, mêmes propriétés, mêmes pastilles) reste montée et rend l'écran demandé à droite, à la place de sa
   * liste, tant que l'adresse porte `col=boite` (posé par chaque entrée de la colonne, voir `colonneSuivante`). Hors plein écran : rien ne change.
   */
  const colonneBoite = etatUrl.col === 'boite' && ecran !== 'boite' && ecran !== 'partage';
  const boiteAvec = (enfants?: ReactNode): ReactNode => (
        <PleinEcranBoite
          ecrireA={ecrireA} onEcrireAConsomme={consommerEcrireA}
          onFicheAnnuaire={(sorte, id) => aller({ ...ETAT_DEFAUT, ecran: 'annuaire', fiche: { sorte, id } })}
          onHistorique={(c) => aller({ ...ETAT_DEFAUT, ecran: 'historique', cible: texteCible(c) })}
          onFicheBien={ouvrirFicheBien} bienCourant={bienDuRetour}
          /* LOT ÉCRAN-VIVANT — le battement a vu du courrier : la liste se relit si elle peut le faire sans rien
             perdre, sinon elle l'annonce. Le compteur retombe à zéro dès qu'elle s'est relue. */
          versionDonnees={courrierNouveau} onListeRelue={() => setCourrierNouveau(0)}
          etiquette={etiquette} etiquettes={etiquettes} filOuvert={filOuvert} maintenant={ref}
          /* 🔴🔴 LOT HISTORIQUE-BIEN-3, POINT 4 — voir `retourHistoriqueBien` : c'est l'écran « boîte » qui
             rend la conversation ouverte depuis « Voir la conversation d'origine → ». */
          onRetourHistoriqueBien={retourHistoriqueBien}
          /* LOT MESSAGE-CLIQUÉ — le message que la ligne cliquée représentait, lu dans l'adresse. */
          messageOuvert={messageOuvert}
          auto={auto} onAuto={setAuto} onNonLus={majNonLus} onTotalEtiquette={majTotalEtiquette}
          corbeilleDisponible={comptesBoite?.corbeille !== null && comptesBoite?.corbeille !== undefined}
          peutEcrire={redaction?.peutEnvoyer === true}
          piecesDisponibles={redaction?.piecesDisponibles === true}
          /**
           * 🔴🔴 LOT FILTRE-NON-LUS-BLOQUANT — UNE ENTRÉE DE COLONNE ÉCRIT L'ÉTAT ENTIER, EN UNE FOIS.
           * L'étiquette ET le sélecteur « non lus » ET l'étoile partent dans le MÊME `aller()`. Deux appels
           * successifs partiraient du même instantané `etatUrl` et le second écraserait le premier — c'est le
           * défaut qui faisait perdre l'étiquette quand un filtre l'accompagnait.
           * ⚠️ `f ?? null` : une entrée qui ne dit rien demande la liste COMPLÈTE. C'est la règle d'Arno pour
           * « Réception », et elle vaut pour toutes les entrées — aucune ne doit enfermer dans un filtre.
           */
          onEtiquette={(e, f) => {
            setPanneau(null);
            /* 🔴 (Arno, 02/12/2026, 01h16) depuis un écran ouvert à droite de la colonne : « le retour à la boîte de réception se fait depuis cette même
               colonne » — une étiquette ramène à la boîte (sans rien traîner de l'écran quitté) */
            aller({ ...(etatUrl.ecran === 'boite' ? etatUrl : ETAT_DEFAUT), ecran: 'boite', etiquette: e, filtre: f ?? null, etoile: false, filOuvert: null });
          }}
          /* LOT BROUILLONS-GMAIL — un brouillon de réponse voyage avec l'échange : la conversation sait alors
             lequel rouvrir, et sous quel message le poser. Absent ⇒ comportement d'avant ce lot. */
          onOuvrir={(id, messageId, brouillonId) => aller({
            ...etatUrl, filOuvert: id, messageOuvert: messageId ?? null, brouillonOuvert: brouillonId ?? null,
          })}
          brouillonOuvert={brouillonOuvert}
          /* 🔴🔴 LOT FLECHES-RETOUR — la flèche du mail revient D'OÙ L'ON VIENT (« À rattacher », une recherche,
             l'annuaire…), et non à l'étiquette courante. Avant ce lot, « À rattacher → mail → ← » rendait
             « Réception » : le défaut qu'Arno a constaté. */
          onFermerFil={retour}
          /* ⚠️ « ← Écran partagé » DOIT NOMMER SON ÉCRAN. Depuis le lot ERGO-BOITE, `ETAT_DEFAUT` EST la boîte :
             s'en remettre à lui ferait un bouton de retour qui ne sort de nulle part. */
          onRetour={() => aller({ ...ETAT_DEFAUT, ecran: 'partage', etiquette: ETIQUETTE_ARRIVEE })}
          /* LOT ERGO-BOITE-3 — le sélecteur « non lus / total » de Réception. Il passe par l'ADRESSE, comme
             l'étiquette et l'échange ouvert : un rechargement, un « Précédent », le rafraîchissement automatique
             de 30 s et l'icône « Relever et actualiser » le conservent sans que rien n'ait à s'en souvenir. */
          filtre={etatUrl.filtre ?? null}
          onFiltre={(f) => aller({ ...etatUrl, filtre: f, filOuvert: null })}
          /* LOT FILTRE-ETOILE — comme le sélecteur des non-lus, le filtre vit dans l'ADRESSE : il survit au
             rechargement, au « Précédent » et au rafraîchissement automatique de 30 s. */
          etoile={etatUrl.etoile === true}
          onEtoileFiltre={(actif) => aller({ ...etatUrl, etoile: actif, filOuvert: null })}
          /**
           * 🔴🔴 LOT RACCOURCI-EVENEMENTS — « ÉVÉNEMENTS » À LA PLACE EXACTE DE « À RATTACHER » (accord d'Arno).
           * Le compteur dit les événements EN COURS, pas leur total. L'écran « À rattacher » garde ses deux
           * chemins : le bouton de la barre d'actions (rendue sur tous les écrans SAUF la boîte) et l'adresse
           * directe `?ecran=a_trier` — vérifiés avant le retrait, et listés dans `PleinEcranBoite`.
           */
          onEvenements={() => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'evenements', col: 'boite' }); }}
          evenementsOuverts={d.evenementsOuverts}
          /* 🔴 LOT ANNUAIRE-SYNDICS — l'entrée « Syndics », juste sous « Événements ». */
          onSyndics={() => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'syndics', col: 'boite' }); }}
          /* 🔴 Arno (16/11/2026) — « Copropriétés », juste sous « Syndics ». */
          onCoproprietes={() => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'coproprietes', col: 'boite' }); }}
          /* 🔴 (Arno, 20/11/2026, lot 6) « Adresses à vérifier », juste sous « Copropriétés » ; sa pastille : le nombre d'écritures à vérifier. */
          onAdressesAVerifier={() => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'adresses_a_verifier', col: 'boite' }); }}
          adressesAVerifier={adressesAVerifier}
          /* 🔴 LOT GESTION-TACHES-PAGE — « Tâches », entre « Événements » et « Syndics » ; la page pleine du module. */
          onTaches={() => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'taches', col: 'boite' }); }}
          tachesDuJour={tachesDuJour}
          /* 🔴 Arno (10/11/2026) — « Préavis », entre « Tâches » et « Syndics » ; sa pastille : les préavis en alerte. */
          onPreavis={() => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'preavis', col: 'boite' }); }}
          preavisEnAlerte={preavisEnAlerte}
          /* 🔴 Arno (23/11/2026) — « 20 % à restituer », juste sous « Préavis ». */
          onVingtPourcent={() => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'vingt_pourcent', col: 'boite' }); }}
          vingtCopros={pastillesVingt.copros}
          vingtUrgences={pastillesVingt.urgences}
          vingtRetards={pastillesVingt.retards}
          vingtAPreparer={pastillesVingt.aPreparer}
          /* 🔴 Arno (01/12/2026, 11h34) — « Entretiens », juste sous « 20 % à restituer ». */
          onEntretiens={() => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'entretiens', col: 'boite' }); }}
          entretiensPastille={pastilleEntretiens}
          entretiensAlerte={alerteEntretiens}
          /* 🔴🔴 (Arno, 01/12/2026, 21h28) sous « Entretiens » : « Assurance locataire », « Assurance PNO », « Taxe foncière » */
          suivisAnnuels={([[CONFIG_ASSURANCE_LOCATAIRE, boutonAL], [CONFIG_ASSURANCE_PNO, boutonPNO], [CONFIG_TAXE_FONCIERE, boutonTF]] as const).map(([c, b]) => ({
            cle: c.cle, titre: c.titre, infobulle: c.infobulle, detail: c.detailPastille, pastille: b.pastille, alerte: b.alerte,
            onOuvrir: () => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: c.ecranGestion as never, col: 'boite' }); } }))}
          onAnnuaire={() => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'annuaire', col: 'boite' }); }}
          etatDiscret={etatDiscret}
          /* UN SEUL GESTE : `releverMaintenant` relève PUIS rappelle `charger()` — c'est déjà ainsi qu'il est câblé. */
          onRelever={() => void releverMaintenant()} releveEnCours={releveEnCours}
          onGeste={(m, o) => { surGeste(m, o); if (o?.rechargerTout) void charger(); }}
          /**
           * 🔴🔴 LOT STATUT-LIGNE-APRES-CLASSEMENT — LES COMPTEURS DE LA COLONNE SUIVENT LE CLASSEMENT.
           *
           * La LISTE se met à jour toute seule (`versionStatuts`, dans `PleinEcranBoite`) ; les sept nombres de
           * la colonne, eux, viennent d'ici — et « À classer » en est un. Voir l'encadré de `versionComptes`.
           *
           * ⚠️ ON NE RAPPELLE PAS `charger()` : cette lecture-là (file, cartes, veille) n'a rien à voir avec le
           * classement d'un mail, et la payer à chaque geste ferait relire l'écran entier pour un chiffre.
           */
          onClassementChange={() => setVersionComptes((v) => v + 1)}
          /* 🔴 LOT BROUILLON-ACCES-SUPPRESSION — le compteur « Brouillons » de la colonne suit la suppression. */
          onBrouillonsChange={() => setVersionComptes((v) => v + 1)}
          redaction={redaction}
          enfantAClasser={fileAClasser}
          ecranActif={enfants === undefined ? undefined : ecran}>{enfants}</PleinEcranBoite>
  );

  return (
    <>
      <style>{CSS_GESTION}</style><style>{CSS_BARRE_PAGES}</style>
      <style>{INFOBULLE_CSS}</style>

      {/* ══ 🔴🔴 LOT FICHES-ANNUAIRE — LE TITRE DE LA PAGE N'A RIEN À FAIRE SUR UNE FICHE ════════════════════
          « Gestion » et sa description sont rendus par `EnTetePage`, dans `page.tsx` — un composant SERVEUR, au
          DESSUS de cette vue. Sur la fiche d'une personne, ils occupaient 130 px à répéter le nom du module et à
          expliquer la boîte mail, au-dessus de coordonnées qu'on venait lire.

          🔴 POURQUOI UNE RÈGLE DE STYLE ET NON UNE CONDITION : l'écran courant est un état du CLIENT (il change
          sans recharger la page) ; le composant serveur, lui, a déjà rendu. Une feuille conditionnelle est la
          seule façon honnête de le masquer sans déplacer l'en-tête de TOUS les modules, qui s'en servent.

          ⚠️ RIEN N'EST SUPPRIMÉ : l'en-tête revient dès qu'on quitte l'annuaire, et la page garde son `<h1>`
          dans le document — un lecteur d'écran qui parcourt les titres le trouve toujours. */}
      {ecran === 'annuaire' && <style>{'.gst-page > .svv-page-head{display:none}'}</style>}
      {/* ══ 🔴🔴 LOT ACCUEIL-GESTION-ANNUAIRE, POINT 1 — LE PARAGRAPHE D'EXPLICATION QUITTE L'ACCUEIL ═══════════
          ACCORD D'ARNO : « Courrier de gestion locative : à gauche la boîte de réception… » disparaît de l'écran
          partagé. Le TITRE « Gestion » reste — il n'est pas dans la demande.

          🔴 LA PHRASE N'EST PAS SUPPRIMÉE, ELLE N'EST PLUS AFFICHÉE **ICI** : `INTRO_GESTION` reste la seule
          écriture de ce texte, et le plein écran la porte toujours dans l'info-bulle cliquable de son bandeau
          compact. La retirer du module l'aurait enlevée des deux endroits.

          ⚠️ PAR LA FEUILLE, COMME POUR L'ANNUAIRE JUSTE AU-DESSUS : l'en-tête est rendu par la PAGE (un composant
          serveur qui ne connaît pas l'écran courant, lequel vit dans l'adresse et n'est lu qu'ici). C'est le
          patron déjà en place dans ce fichier, et non un contournement nouveau. */}
      {ecran === 'partage' && <style>{'.gst-page > .svv-page-head > .svv-page-sub{display:none}'}</style>}
      {/* ══ 🔴🔴 LOT HISTORIQUE-PERSONNE-SANS-BANDEAU (accord explicite d'Arno, 14/10/2026) — l'historique d'une fiche
          PROPRIÉTAIRE ou LOCATAIRE ne montre plus le bloc sous le titre « Gestion » : la phrase « Courrier de gestion
          locative… », le cadre « Dernière relève… » et ses boutons, « Relève automatique : dernière passe… » et « Copie
          des pièces vers le Drive à reprendre… ». AFFICHAGE SEULEMENT, sur ces deux écrans : le bloc reste partout
          ailleurs, la relève et la copie tournent comme avant, et les ALERTES (relève arrêtée, copie arrêtée,
          rattachement en échec) s'affichent toujours, ici compris. Le titre « Gestion » reste. */}
      {historiquePersonne && <style>{'.gst-page > .svv-page-head > .svv-page-sub{display:none}'}</style>}
      {/* ══ 🔴🔴 LOT GESTION-TITRE-TACHES (accord explicite d'Arno, 17/10/2026, LIMITÉ À LA PAGE TÂCHES) ════════════════
          Sur `?ecran=taches`, tout le bloc au-dessus du cadre des tâches s'en va : le titre « Gestion » et sa phrase
          (rendus par la page serveur, d'où la feuille, même patron que l'annuaire), le cadre « Dernière relève… » et
          ses quatre boutons, les lignes de relève automatique, de rattachement et de copie vers le Drive (alertes
          comprises). À la place, le titre « Tableau de bord des tâches », mêmes classes que celui de `EnTetePage`.
          🔴 PARTOUT AILLEURS RIEN NE BOUGE — la boîte, les événements, l'annuaire gardent exactement ce qu'ils
          avaient. Les mécanismes tournent toujours (relève automatique, copie) : on retire un affichage. Le battement
          qui ne servait qu'à ce bloc (statut de relève) ne tourne plus sur cette page, et reprend dès qu'on la quitte. */}
      {ecran === 'taches' && <style>{'.gst-page > .svv-page-head:not(.gst-titre-taches){display:none}'}</style>}
      {/* 🔴 Arno (10/11/2026, accord explicite pour CETTE page) — pleine page Préavis : ni « Gestion » ni sa phrase, ni « Rapprochement des
          dossiers clients » (rendus par la page serveur, d'où la feuille, même patron que la page Tâches) ; ni relève, ni ses boutons, ni ses
          alertes (`sansBlocEnTete`). La page commence par « ← Retour à la Gestion ». Partout ailleurs, rien ne change. */}
      {ecran === 'preavis' && <style>{'.gst-page > .svv-page-head{display:none}'}</style>}
      {(sansBlocCopro || sansBlocVingt || sansBlocSyndics) && <style>{'.gst-page > .svv-page-head{display:none}'}</style>}
      {ecran === 'taches' && (
        <header className="svv-page-head gst-titre-taches">
          <div className="svv-page-head-ligne"><h1 className="svv-page-title">{TITRE_PAGE_TACHES}</h1></div>
        </header>
      )}
      {/* ══ 🔴🔴 RETIRÉ LE 07/10/2026 — LOT ADMIN-PLEINE-LARGEUR ═══════════════════════════════════════════════
          Vivait ici une règle conditionnelle qui levait `.gst-page{max-width:1120px}` POUR LE SEUL écran partagé
          (lot ECRAN-PARTAGE-PLEINE-LARGEUR, 0ae9eb79). Elle était bornée à cet écran parce que l'annuaire et
          « À rattacher » n'étaient alors pas dans la demande.

          🔴 ARNO ÉTEND LA RÈGLE À TOUTE L'ADMINISTRATION, son exemple étant justement la fiche du bien sur
          l'écran annuaire. Le plafond de base est donc supprimé (voir la feuille), et il n'y a plus rien à lever :
          garder cette règle aurait laissé croire que l'écran partagé est un cas à part, alors qu'il est devenu
          la règle commune. Le résultat à l'écran est identique. */}

      {/* BANDEAU D'ÉTAT — toujours présent : un outil qui dit depuis quand il n'a pas regardé reste honnête.
          LOT 5-GMAIL — en PLEIN ÉCRAN il devient une ligne compacte qui porte AUSSI le titre du module et sa phrase
          de description (dans une info-bulle cliquable), parce que l'en-tête de page, lui, est replié pour rendre sa
          hauteur à la liste. Rien n'est perdu : ni le titre, ni la phrase, ni l'heure de la dernière relève, ni les
          deux boutons — ce sont exactement les mêmes, sur une ligne au lieu de trois. */}
      {/* ══ 🔴 LOT ERGO-BOITE-3 — LE BLOC « GESTION ⓘ » EST SUPPRIMÉ ═══════════════════════════════════════════
          Retrait demandé explicitement par Arno le 27/09/2026. Le titre du module et son icône d'information
          occupaient une bande grise en haut de chaque écran, au-dessus d'une boîte mail qui dit déjà ce qu'elle est.

          🔴 CE QUI RESTE, ET POURQUOI LE BLOC N'EST PAS RAYÉ PARTOUT. Sur les écrans AUTRES que la boîte, la même
          bande porte encore l'heure de la dernière relève et les boutons « Relever maintenant », « Rafraîchir »,
          « Annuaire » et « À rattacher » : les supprimer là retirerait des fonctions, ce qui n'est pas demandé (et
          la boîte, elle, a son icône et sa colonne pour les remplacer). Le bloc disparaît donc entièrement de la
          BOÎTE — où il ne portait plus que le titre — et perd son titre et son icône partout ailleurs.

          🔴 LE BANDEAU D'ALERTE N'EST PAS CELUI-CI. « Relève arrêtée », « copie arrêtée » vivent dans le `<p
          className="gst-veille--alerte">` juste en dessous, sur TOUS les écrans, boîte comprise. C'est même ce
          retrait qui lui rend le haut de page. */}
      {/* ══ 🔴🔴 LOT FICHES-ANNUAIRE — L'ANNUAIRE N'EST PAS UNE PAGE DE SERVICE ═══════════════════════════════
          Arno, devant la fiche de M. ROI Nathan : « elle est nulle, il faut totalement la restructurer ». Elle
          commençait à 590 px du haut, sous cinq blocs qui ne la concernaient pas : le titre du module, sa
          description, le bandeau de relève et ses boutons, « Relève automatique », « Copie des pièces ».

          🔴 CE BLOC EST DONC RETIRÉ DE L'ANNUAIRE, comme il l'avait été de la boîte au lot ERGO-BOITE-3 — et pour
          la même raison : il n'y porte plus rien qu'on vienne y chercher. Il RESTE partout ailleurs (événements,
          « À rattacher », écran partagé), où il est le seul moyen de relever.

          ⚠️ LES ALERTES, ELLES, NE BOUGENT PAS. « Relève arrêtée », « copie arrêtée », « envoi en échec » restent
          affichées sur TOUS les écrans, annuaire compris : ce sont des sécurités, et masquer une sécurité pour
          gagner de la place, c'est la retirer. Seul l'ORDINAIRE descend. */}
      {/* ══ 🔴🔴 LOT ACCUEIL-GESTION-ANNUAIRE, POINT 1 — CE BLOC QUITTE AUSSI L'ÉCRAN PARTAGÉ ═══════════════
          ACCORD D'ARNO (07/10/2026) : sur l'accueil Gestion, le cadre « Dernière relève… / Dernier mail reçu… /
          N messages en base… » et ses boutons « Relever maintenant », « Annuaire », « À rattacher » sont retirés.
          Il reste sur les écrans « Événements » et « À rattacher », où il est encore le seul moyen de relever.

          🔴 CHAQUE FONCTION A ÉTÉ RETROUVÉE AILLEURS AVANT LE RETRAIT, et aucune ne disparaît :
            · RELEVER MAINTENANT → le bouton rond « Relever et actualiser » de la boîte en plein écran ;
            · RAFRAÎCHIR        → conservé, devenu le bouton rond à droite de l'en-tête de la colonne (point 2) ;
            · ANNUAIRE          → la barre de recherche ci-dessous mène directement aux fiches (point 3), et la
                                  colonne de la boîte en plein écran garde son entrée « Annuaire » ;
            · À RATTACHER       → l'entrée « À rattacher » de cette même colonne, avec son compteur ;
            · LES INFORMATIONS DE RELÈVE et L'AVANCEMENT DE LA COPIE DRIVE → la colonne de la boîte en plein
                                  écran les porte déjà (lot ERGO-BOITE, `etatDiscret`).

          ⚠️ LES ALERTES NE SONT PAS TOUCHÉES. « Relève arrêtée », « copie arrêtée », « envoi en échec » restent
          affichées sur TOUS les écrans, accueil compris : ce sont des sécurités, et masquer une sécurité pour
          gagner de la place, c'est la retirer. Seul l'ORDINAIRE s'en va.

          ⚠️ ET LES MÉCANISMES TOURNENT TOUJOURS : la relève automatique (une passe par minute) et la reprise de
          copie vers le Drive ne sont pas touchées — on retire un affichage, jamais un rouage. */}
      {/* ══ 🔴🔴 LOT EVENEMENTS-CARTES-PLEINES, POINT 1 — ET IL QUITTE AUSSI L'ÉCRAN « ÉVÉNEMENTS » ═════════════
          DEMANDE D'ARNO (07/10/2026) : sur `?ecran=evenements`, le cadre « Dernière relève… / Dernier mail reçu… /
          N messages en base… » et ses quatre boutons « Relever maintenant », « Rafraîchir », « Annuaire »,
          « À rattacher » sont retirés.

          🔴 CHAQUE FONCTION A ÉTÉ RETROUVÉE AVANT LE RETRAIT, dans la boîte en plein écran (`?ecran=boite`), et
          le fichier d'épreuves le VÉRIFIE dans le code — c'est la garde qui empêche qu'un lot suivant retire le
          dernier chemin sans s'en apercevoir :
            · RELEVER MAINTENANT → le bouton rond « Relever et actualiser » de l'en-tête de la liste ;
            · RAFRAÎCHIR        → ce même bouton rond relit la liste APRÈS avoir relevé (il fait les deux, c'est
                                  tout son objet depuis le lot ERGO-BOITE) ; et l'écran partagé garde son propre
                                  bouton rond « Rafraîchir », qui relit sans relever ;
            · ANNUAIRE          → l'entrée « Annuaire » de la colonne de la boîte, et la barre Annuaire de
                                  l'écran partagé ;
            · À RATTACHER       → l'entrée « À rattacher » de cette même colonne, avec son compteur ;
            · LES INFORMATIONS DE RELÈVE → la colonne les porte déjà dans « Détails relève » (`etatDiscret`).

          ⚠️ LES DEUX LIGNES DU DESSOUS NE SONT PAS DANS LA DEMANDE, et elles restent donc sur cet écran :
          « Relève automatique : dernière passe… » et « Copie des pièces vers le Drive à reprendre… ». Leurs
          conditions, juste plus bas, ne sont pas touchées.
          ⚠️ LES ALERTES NON PLUS : « relève arrêtée », « copie arrêtée », « envoi en échec » s'affichent sur TOUS
          les écrans, celui-ci compris. Masquer une sécurité pour gagner de la place, c'est la retirer. */}
      {sansBlocEnTete ? null : (<>
      {ecran !== 'boite' && ecran !== 'annuaire' && ecran !== 'partage' && ecran !== 'evenements' && !historiquePersonne && !sansBlocCopro && !sansBlocVingt && !sansBlocSyndics && (
      <div className="gst-bandeau gst-bandeau--compact" role="status">
        {/* ══ 🔴 LOT ERGO-BOITE — EN PLEIN ÉCRAN, CE BANDEAU NE PORTE PLUS QUE LE TITRE ═══════════════════════════
            L'heure de la dernière relève et l'état de la copie sont descendus dans la colonne (`etatDiscret`), et
            les deux boutons sont devenus UNE icône à côté du titre de la liste. Sur l'ÉCRAN PARTAGÉ, qui n'a pas de
            colonne de gestion, ils restent ici : les y retirer aurait supprimé une fonction, ce qui n'est pas
            demandé. */}
        {/* ⚠️ PLUS DE `ecran !== 'boite'` ICI : depuis le lot ERGO-BOITE-3, tout ce bloc ne s'affiche PLUS dans la
            boîte (voir ci-dessus). La condition était devenue toujours vraie — TypeScript l'a dit, et une
            condition qui ne peut pas être fausse est un piège pour qui la relira. */}
        <span>{messageReleve({
          ...d,
          derniereReleveLe: veilleFraiche.derniereLe ?? d.derniereReleveLe,
          dernierMailLe: veilleFraiche.dernierMailLe,
        }, ref)}</span>
        <span className="gst-actions">
          {/* Les deux boutons restent sur les écrans qui n'ont pas la colonne de la boîte — événements, annuaire,
              file de rattachement : là, aucune icône ne les remplace, et sans eux il n'y aurait plus aucun moyen de
              relever. Dans la boîte, c'est l'icône « Relever et actualiser » qui fait les deux. */}
          <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={releveEnCours}
            onClick={() => void releverMaintenant()}>
            {releveEnCours ? 'Relève en cours…' : 'Relever maintenant'}
          </button>
          <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={releveEnCours}
            onClick={() => void charger()}>Rafraîchir</button>
          {/* LOT ANNUAIRE-1 — L'ANNUAIRE, atteignable depuis N'IMPORTE QUEL écran du module. Il ne remplace rien :
              c'est un quatrième écran, et son bouton de retour ramène à l'écran partagé.
              LOT ERGO-BOITE — en plein écran il vit dans la colonne ; ailleurs, il reste ici.
              ⚠️ PLUS DE `ecran !== 'annuaire'` ICI : depuis le lot FICHES-ANNUAIRE, tout ce bloc ne s'affiche PLUS
              dans l'annuaire (voir l'encadré au-dessus). La condition était devenue toujours vraie — TypeScript
              l'a dit, et une condition qui ne peut pas être fausse est un piège pour qui la relira. */}
          <button type="button" className="svv-btn svv-btn-outline gst-btn"
            onClick={() => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'annuaire' }); }}>
            Annuaire
          </button>
          {/* LOT RATTACHEMENT-1 — LA FILE des mails sans rattachement certain, atteignable depuis n'importe quel
              écran. Elle ne remplace rien : ni l'étiquette « À classer » de la boîte (quels ÉCHANGES poser sur une
              carte), ni les cartes. Elle répond à une autre question : quels MAILS n'ont pas de rattachement certain.
              LOT ERGO-BOITE — renommée « À rattacher », ce qui dit ce qu'elle fait ; en plein écran elle vit dans la
              colonne, avec son compteur. Même écran, même fonction. */}
          {ecran !== 'a_trier' && (
            <button type="button" className="svv-btn svv-btn-outline gst-btn"
              onClick={() => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'a_trier' }); }}>
              À rattacher
            </button>
          )}
        </span>
      </div>
      )}

      {/* ══ LOT 5-VEILLE — LA RELÈVE AUTOMATIQUE EST-ELLE EN VIE ? ══
          Le 25/09/2026, dix heures de courrier ont manqué pendant que le bandeau affichait, en gris, « dernière
          relève il y a 9 h ». Exact, et illisible : aucun seuil, et la cadence attendue écrite nulle part. Cette
          ligne-ci dit l'état EN MOTS — « arrêtée depuis 9 h » se lit en niveaux de gris — et, quand il y a un
          problème, le GESTE qui le répare. Elle est posée SOUS le bandeau, sans rien lui retirer : le compte des
          messages, l'heure de la dernière passe et les deux boutons restent exactement où ils étaient.
          `role="alert"` seulement quand ça ne va pas : une lecture d'écran ne doit pas être interrompue pour dire
          que tout va bien. */}
      {/* 🔴 LOT ERGO-BOITE — EN HAUT, SEULEMENT CE QUI ALERTE. Dans la boîte, la ligne ORDINAIRE (« dernière passe il
          y a 47 s ») est descendue dans la colonne : la laisser aussi ici l'afficherait DEUX FOIS, ce qui est
          exactement ce qu'on cherchait à éviter — trois pavés gris permanents à force desquels on ne lit plus rien.
          L'alerte, elle, reste en haut sur TOUS les écrans. */}
      {sansBlocCopro || sansBlocVingt || sansBlocSyndics ? null : veille.niveau !== 'ok' ? (
        <p className="gst-veille gst-veille--alerte" role="alert">
          <span className="gst-veille-texte">{veille.texte}</span>
          {veille.aide && <span className="gst-veille-aide">{veille.aide}</span>}
        </p>
      ) : ecran !== 'boite' && ecran !== 'annuaire' && ecran !== 'partage' && ecran !== 'evenements' && !historiquePersonne && (
        /* 🔴 LOT ACCUEIL-GESTION-ANNUAIRE, POINT 1 — la ligne ORDINAIRE quitte aussi l'accueil (accord d'Arno).
           Elle reste dans la colonne de la boîte en plein écran. L'ALERTE, elle, s'affiche partout.
           🔴🔴 LOT …-ET-LIGNE-DE-FILTRES — elle quitte aussi l'ÉCRAN DES ÉVÉNEMENTS (accord d'Arno) : cet écran
           porte désormais un tableau de bord et une ligne de filtres, et trois bandeaux gris au-dessus les
           repoussaient sous la ligne de flottaison. OÙ ELLE RESTE : la colonne de la boîte en plein écran
           (« Détails relève », `etatDiscret`), l'écran « À rattacher » et l'écran « Historique ».
           ⚠️ L'ALERTE, ELLE, N'EST PAS TOUCHÉE : « relève arrêtée » s'affiche sur TOUS les écrans, celui-ci
           compris — c'est la branche du dessus, et masquer une sécurité pour gagner de la place, c'est la
           retirer. */
        <p className="gst-veille" role="status">{veille.texte}</p>
      )}
      {/* LOT RATTACHEMENT-2 — LE COURRIER EST ARRIVÉ, MAIS SON RATTACHEMENT A ÉCHOUÉ. Une ligne SÉPARÉE de celle de
          la veille, et c'est tout le point : mélanger les deux verdicts ferait crier l'alerte de relève pour une
          raison qui n'est pas la sienne, et on apprendrait à l'ignorer. Elle n'apparaît QUE sur échec. */}
      {suite.niveau === 'echec' && (
        <p className="gst-veille gst-veille--alerte" role="alert">
          <span className="gst-veille-texte">{suite.texte}</span>
          {suite.aide && <span className="gst-veille-aide">{suite.aide}</span>}
        </p>
      )}
      {/* ══ LOT COPIE-SURV — LA COPIE DES PIÈCES EST-ELLE ARRÊTÉE ? ═══════════════════════════════════════════════
          Le 26/09/2026 elle s'est arrêtée sur dix échecs d'affilée alors qu'il restait 24 000 pièces, et AUCUN écran
          ne le disait : l'arrêt a été découvert par hasard deux heures plus tard. `role="alert"` SEULEMENT pour un
          arrêt subi — un arrêt qu'on a demandé n'a pas à interrompre une lecture d'écran. */}
      {copie.niveau === 'alerte' && (
        <p className="gst-veille gst-veille--alerte" role="alert">
          <span className="gst-veille-texte">{copie.texte}</span>
          {copie.aide && <span className="gst-veille-aide gst-veille-commande">{copie.aide}</span>}
        </p>
      )}
      {/* Même partage pour la copie : l'arrêt SUBI crie en haut, l'avancement ordinaire descend dans la colonne. */}
      {copie.niveau === 'calme' && ecran !== 'boite' && ecran !== 'annuaire' && ecran !== 'partage'
        && ecran !== 'evenements' && !historiquePersonne && !sansBlocCopro && !sansBlocVingt && !sansBlocSyndics && (
        /* 🔴 LOT ACCUEIL-GESTION-ANNUAIRE, POINT 1 — idem : l'avancement ORDINAIRE de la copie quitte l'accueil,
           et reste dans la colonne de la boîte en plein écran. L'ARRÊT SUBI, lui, crie partout. */
        <p className="gst-veille" role="status">{copie.texte}</p>
      )}
      </>)}
      {/* COMPTE RENDU de la dernière passe — succès comme échec, jamais un silence. */}
      {/* ══ 🔴 LOT ENVOI-ARRIERE-PLAN — CE QUI N'EST PAS (ENCORE) PARTI ═══════════════════════════════════════
          En TÊTE du module, et pas au fond d'un écran : un mail qui n'est pas parti doit se voir là où l'on
          travaille, quel que soit l'écran ouvert. Il ne s'affiche que s'il a quelque chose à dire — un bandeau
          permanent cesse d'être lu, et le jour où il parle, personne ne le voit. */}
      {/* 🔴 LOT PJ-APRES-VIDAGE — `sauf` : ce que le fil ouvert annonce déjà, la tête de page ne le redit pas.
          Sans lui, regarder l'échange concerné affichait le MÊME échec deux fois, à dix centimètres d'écart. */}
      <BandeauEnvois sauf={filOuvert} />
      {releveMsg && <p className={`gst-compte-rendu gst-ton-${releveMsg.ton}`} role="status">{releveMsg.texte}</p>}
      {geste && <p className={`gst-compte-rendu gst-ton-${geste.ton}`} role="status">{geste.texte}</p>}

      {/* LOT 5-FUSION — LES TROIS ÉCRANS. Une conversation ouverte occupe l'écran partagé, comme depuis le lot 5b ;
          en plein écran elle a sa propre colonne. C'est la MÊME vue dans les deux cas. */}
      {/* LOT RATTACHEMENT-2 — L'HISTORIQUE D'UNE CIBLE. Atteint par un clic depuis l'annuaire, depuis une étiquette du
          bandeau « Rattaché à » d'un mail, ou depuis une carte d'événement. Sans cible lisible dans l'adresse, on
          n'affiche pas un écran vide : on revient à l'écran partagé, comme pour toute valeur illisible. */}
      {(colonneBoite ? boiteAvec : (x: ReactNode) => x)(ecran === 'taches' ? (
        /* 🔴🔴 LOT GESTION-TACHES-PAGE — LA PAGE PLEINE « TÂCHES » : le MÊME composant que le module de l'écran partagé
           (filtres, pastilles, « Faites ou annulées »), avec son retour. Rien n'est copié. */
        <div className="pe pe-taches">
          <TableauTaches
            /* 🔴 Arno (10/11/2026) — « ← Retour à la Gestion » ; la pleine page : recherche, tris, filtres cumulables, conservés. */
            plein
            retour={<button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={retourEcranOuDefaut} data-retour-gestion>← Retour à la Gestion</button>}
            onOuvrirBien={(lotId) => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'annuaire', fiche: { sorte: 'lot', id: lotId } }); }}
            onEcrire={redaction?.schemaPret && redaction.peutEnvoyer
              ? (email) => { setEcrireA(email); aller({ ecran: 'boite', etiquette: ETIQUETTE_RECEPTION, filOuvert: null }); }
              : undefined} />
        </div>
      ) : ecran === 'preavis' ? (
        /* 🔴🔴 Arno (10/11/2026) — LE MODULE « PRÉAVIS » EN PLEINE PAGE : le MÊME composant et la MÊME donnée que le bloc de la Location
           (et que celui sous les Tâches), avec tous ses tris, ses filtres et la recherche. */
        <div className="pe pe-preavis">
          <p style={{ margin: '0 0 8px' }}><button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={retourEcranOuDefaut} data-retour-gestion>← Retour à la Gestion</button></p>
          <BlocPreavisAccueil gestion plein lecture="gestion" ecriture={location} />
        </div>
      ) : ecran === 'vingt_pourcent' ? (
        /* 🔴 Arno (23/11/2026) — « 20 % à restituer », ouvert par l'entrée de la colonne de gauche (sous « Préavis ») : le MÊME écran que la
           pleine page de la Location, lu côté Gestion (lecture seule). */
        <div className="pe pe-vingt-pourcent" data-ecran-gestion-vingt-pourcent>
          {/* 🔴 (Arno, 25/11/2026) « Envoyer un mail » : le module d'envoi de la Gestion (absent tant que le contexte n'est pas lu ou sans droit d'envoi) */}
          <EcranVingtPourcent api={API_PREAVIS_GESTION}
            mail={mailVingtDuContexte(redaction, (m, o) => { surGeste(m, o); if (o?.rechargerTout) void charger(); })}
            retour={<p style={{ margin: '0 0 8px' }}><button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={retourEcranOuDefaut} data-retour-gestion>← Retour à la Gestion</button></p>} />
        </div>
      ) : ecran === 'entretiens' ? (
        /* 🔴🔴 Arno (01/12/2026, 11h34) — « Entretiens », ouvert par l'entrée de la colonne de gauche (sous « 20 % à restituer ») : le MÊME écran que la
           pleine page de la Location (une seule route, lecture avec le droit Gestion). */
        <div className="pe pe-entretiens" data-ecran-gestion-entretiens>
          <EcranEntretiens api={API_PREAVIS_GESTION}
            mail={mailVingtDuContexte(redaction, (m, o) => { surGeste(m, o); if (o?.rechargerTout) void charger(); })}
            retour={<p style={{ margin: '0 0 8px' }}><button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={retourEcranOuDefaut} data-retour-gestion>← Retour à la Gestion</button></p>} />
        </div>
      ) : ecran === 'assurance_locataire' || ecran === 'assurance_pno' || ecran === 'taxe_fonciere' ? (
        /* 🔴🔴 Arno (01/12/2026, 21h28) — les suivis annuels de justificatif, ouverts par leurs entrées de la colonne de gauche (sous « Entretiens ») : le MÊME
           écran que les Entretiens (le moteur commun), avec la configuration du suivi ; un suivi pas encore branché n'ouvre rien. */
        configDuSuivi(ecran) === null ? null : <div className="pe pe-entretiens" data-ecran-gestion-suivi={ecran}>
          <EcranEntretiens api={API_PREAVIS_GESTION} config={configDuSuivi(ecran)!}
            mail={mailVingtDuContexte(redaction, (m, o) => { surGeste(m, o); if (o?.rechargerTout) void charger(); })}
            retour={<p style={{ margin: '0 0 8px' }}><button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={retourEcranOuDefaut} data-retour-gestion>← Retour à la Gestion</button></p>} />
        </div>
      ) : ecran === 'syndics' ? (
        /* 🔴🔴 LOT ANNUAIRE-SYNDICS — L'ÉCRAN « SYNDICS ». Le composant ne sait rien de cet écran : il reçoit son
           retour et le composeur, et la future tuile Location le posera tel quel. */
        <EcranSyndics
          retour={<button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={retourEcranOuDefaut}>← Boîte</button>}
          onEcrire={redaction?.schemaPret && redaction.peutEnvoyer
            ? (email, contexte) => {
              /* LOT MAIL-SYNDIC-PREREMPLI — le syndic (et le bien) voyagent avec l'adresse : le message s'ouvre pré-rempli. */
              setEcrireA(contexte === undefined ? email : { email, contexte });
              aller({ ecran: 'boite', etiquette: ETIQUETTE_RECEPTION, filOuvert: null });
            }
            : undefined} />
      ) : ecran === 'adresses_a_verifier' ? (
        /* 🔴 (Arno, 20/11/2026, « Adresse officielle BAN », lot 6) la file des adresses à vérifier */
        <EcranAdressesAVerifier onCompte={setAdressesAVerifier} retour={<button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={retourEcranOuDefaut}>← Boîte</button>} />
      ) : ecran === 'coproprietes' ? (
        /* 🔴 Arno (16/11/2026, fiche Copropriété, lot 4) — L'ÉCRAN « COPROPRIÉTÉS », juste sous « Syndics » */
        <EcranCoproprietes retour={<button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={retourEcranOuDefaut}>← Boîte</button>} />
      ) : ecran === 'historique' ? (
        /* 🔴🔴 LOT HISTORIQUE-PERSONNE (Arno, 14/10/2026) — une fiche PROPRIÉTAIRE ou LOCATAIRE ouvre l'historique de
           ses échanges, avec le composant de l'historique d'un bien. Un bien et une carte gardent l'écran d'avant. */
        cibleHistorique !== null && (cibleHistorique.sorte === 'proprietaire' || cibleHistorique.sorte === 'locataire') ? (
          <HistoriquePersonne cible={cibleHistorique as Cible & { sorte: 'proprietaire' | 'locataire' }} maintenant={ref}
            redaction={redaction}
            onGesteMail={(m, o) => { surGeste(m, o); if (o?.rechargerTout) void charger(); }}
            onRetour={() => aller({ ...ETAT_DEFAUT, ecran: 'partage', etiquette: ETIQUETTE_ARRIVEE })}
            onReception={() => aller({ ...ETAT_DEFAUT, ecran: 'boite', etiquette: ETIQUETTE_RECEPTION })}
            onOuvrirFil={(id, messageId) => aller({ ecran: 'boite', etiquette: ETIQUETTE_RECEPTION, filOuvert: id, messageOuvert: messageId ?? null })}
            onOuvrirLogement={(c) => {
              const n = Number(c);
              if (Number.isSafeInteger(n) && n > 0) aller({ ...ETAT_DEFAUT, ecran: 'annuaire', fiche: { sorte: 'bien', id: n }, bloc: 'vie' });
            }} />
        ) : cibleHistorique !== null ? (
          <HistoriqueCible cible={cibleHistorique} maintenant={ref}
            /* ⚠️ « ← » DOIT NOMMER SON ÉCRAN. Depuis le lot ERGO-BOITE, `ETAT_DEFAUT` EST la boîte : s'en remettre à
             lui ferait un bouton de retour qui ne sort de nulle part. */
          onRetour={() => aller({ ...ETAT_DEFAUT, ecran: 'partage', etiquette: ETIQUETTE_ARRIVEE })}
          /* 🔴🔴 LOT COMPTEURS-CORBEILLE-RECEPTION, POINT 3 — même raison qu'au-dessus : pas de colonne ici. */
          onReception={() => aller({ ...ETAT_DEFAUT, ecran: 'boite', etiquette: ETIQUETTE_RECEPTION })}
            onCible={(c) => aller({ ...ETAT_DEFAUT, ecran: 'historique', cible: texteCible(c) })}
            onOuvrirFil={(id, messageId) => aller({ ecran: 'boite', etiquette: ETIQUETTE_RECEPTION, filOuvert: id, messageOuvert: messageId ?? null })}
            onGeste={(m) => surGeste(m)} />
        ) : (
          <p className="gst-tronc">
            L’adresse ne désigne aucun logement, propriétaire ni événement.{' '}
            <button type="button" className="gst-lien-bouton" onClick={() => aller({ ...ETAT_DEFAUT })}>
              Revenir à l’écran partagé
            </button>
          </p>
        )
      ) : ecran === 'a_trier' ? (
        <FileATrier
          /* LOT ERGO-BOITE — le retour mène à la BOÎTE, d'où l'on vient maintenant (entrée « À rattacher » de la
             colonne). Auparavant il menait à l'écran partagé, parce que le bouton y vivait. Rien n'est perdu :
             l'écran partagé reste à un clic depuis la colonne. */
          onRetour={retourEcranOuDefaut}
          /* 🔴🔴 LOT COMPTEURS-CORBEILLE-RECEPTION, POINT 3 — « la liste Réception, depuis n'importe quel
             écran » : cet écran n'a pas la colonne, donc pas de tuile. On lui donne le chemin. */
          onReception={() => aller({ ...ETAT_DEFAUT, ecran: 'boite', etiquette: ETIQUETTE_RECEPTION })}
          /* Lire l'échange avant de trancher : on part dans la boîte, où vit la conversation en pleine page. */
          onOuvrirFil={(id, messageId) => aller({ ecran: 'boite', etiquette: ETIQUETTE_RECEPTION, filOuvert: id, messageOuvert: messageId ?? null })}
          onGeste={(m) => surGeste(m)} />
      ) : ecran === 'annuaire' ? (
        /* 🔴🔴 (Arno, 15/12/2026, 22h41 : « Fiche du bien, Location ET Gestion, c'est la même fiche ») les réponses du propriétaire lues pour la fiche d'un
           BIEN ouverte ici, comme depuis la Location — lignes vertes, cartouche « Complément propriétaire », dernière ligne « ✉ Compléments envoyés par le
           propriétaire » ; seulement pour un compte qui a le droit Location (la lecture est réservée à ce droit). Toujours posée (aucun bien : aucune
           lecture), pour que l'annuaire garde le même arbre d'une fiche à l'autre. */
        <ValeursProprietaireFiche lotId={location && etatUrl.fiche?.sorte === 'lot' ? etatUrl.fiche.id : null}>
        {/* 🔴🔴 (Arno, 15/12/2026, 23h52) le droit Location du compte : sans lui, la lecture des baux en cours (le lien ADHOC & MONGA) n'est pas faite */}
        <ContexteDroitLocation.Provider value={location}>
        <Annuaire
          /* 🔴🔴 LOT REPONDRE-DEPUIS-HISTORIQUE-DU-BIEN — le contexte d'écriture, lu une seule fois pour tout
             l'écran (`/api/admin/gestion/redaction`, au montage), descend jusqu'au bloc « Historique du bien ».
             C'est la MÊME valeur que reçoit la conversation : il n'y a pas deux lectures, donc pas deux états.
             ⚠️ `null` tant qu'elle n'est pas revenue (ou si elle échoue) ⇒ aucun bouton de réponse, et les
             fiches sont exactement celles d'avant ce lot. */
          redaction={redaction}
          onGesteMail={(m, o) => { surGeste(m, o); if (o?.rechargerTout) void charger(); }}
          fiche={etatUrl.fiche ?? null}
          /* 🔴🔴 LOT PICTO-PIECE-DANS-LE-DRIVE, POINT 0 — « Historique du bien » arrive avec `&bloc=vie` et la
             fiche se pose sur son historique. ⚠️ `bloc: null` EN CHANGEANT DE FICHE : une fiche ouverte à la main
             depuis l'annuaire s'ouvre par le haut, sinon le paramètre collerait à toutes les suivantes. */
          poserSurVie={etatUrl.bloc === 'vie'}
          /* 🔴 LOT VIGNETTE-EVENEMENT, POINT 1 — l'événement sur lequel le gros bouton demande de se poser. */
          evenementVise={etatUrl.evenementVise ?? null}
          onFiche={(f) => aller({ ...etatUrl, fiche: f, bloc: null })}
          /* 🔴 LOT FICHES-ANNUAIRE étape B — l'heure de référence de l'écran, et le chemin vers un échange :
             « la vie du bien » liste les mails du logement, et un clic doit pouvoir en ouvrir un dans la boîte. */
          maintenant={ref}
          /* 🔴🔴 LOT HISTORIQUE-BIEN-3, POINT 4 — LE JETON SUIT JUSQU'À LA CONVERSATION. Sans lui, la
             conversation ne saurait pas qu'elle a un « historique du bien » où revenir, et le bouton « ← Retour
             à l'historique du bien » n'aurait rien à viser. `etatUrl.hdb` a été posé juste avant, par
             `onPoserJeton`, sur l'adresse de la FICHE — c'est elle que « Précédent » retrouve. */
          onOuvrirFil={(id, messageId) => aller({
            ecran: 'boite', etiquette: ETIQUETTE_RECEPTION, filOuvert: id, messageOuvert: messageId ?? null,
            /**
             * 🔴🔴 LE JETON VIENT DE LA **RÉFÉRENCE**, ET NON DE `etatUrl` — correction mesurée dans Chrome.
             * Le bloc pose son jeton puis ouvre la conversation dans le MÊME geste : à cet instant, `setEtatUrl`
             * n'a pas encore re-rendu, et `etatUrl` porte donc encore l'état d'AVANT (jeton nul). La conversation
             * arrivait sans jeton, et son bouton « ← Retour à l'historique du bien » n'avait rien à viser.
             * Une référence, elle, est à jour immédiatement.
             */
            hdb: jetonPose.current ?? etatUrl.hdb ?? null,
          })}
          /* 🔴 LE JETON S'ÉCRIT DANS L'ADRESSE COURANTE, SANS EMPILER D'ENTRÉE. `memeEtat` ignore `hdb`
             exprès : `aller` fait donc un `replaceState`, et l'entrée qu'on quitte porte le jeton. */
          jetonHistorique={etatUrl.hdb ?? null}
          onPoserJeton={(j) => { jetonPose.current = j; aller({ ...etatUrl, hdb: j }); }}
          /* 🔴🔴 LOT FLECHES-RETOUR — « ← Retour » revient à l'écran précédent RÉELLEMENT visité : la liste de
             l'annuaire quand on y a ouvert une fiche, le MAIL quand on est venu d'un mail. Avant ce lot, il
             ramenait toujours à la boîte — le second défaut constaté par Arno. */
          onRetour={retour}
          /* LOT RATTACHEMENT-2 — « Tout l'historique des échanges » depuis une fiche de logement ou de propriétaire. */
          onHistorique={(c) => aller({ ...ETAT_DEFAUT, ecran: 'historique', cible: texteCible(c) })}
          /* Écrire à quelqu'un trouvé dans l'annuaire : on part dans la boîte, où vit le SEUL écran d'écriture. */
          onEcrire={redaction?.schemaPret && redaction.peutEnvoyer
            ? (email, contexte) => {
              /* LOT MAIL-SYNDIC-PREREMPLI / MAIL-DEPUIS-BIEN — le syndic et le bien d'où l'on écrit voyagent avec l'adresse. */
              setEcrireA(contexte === undefined ? email : { email, contexte });
              aller({ ecran: 'boite', etiquette: ETIQUETTE_RECEPTION, filOuvert: null });
            }
            : undefined} />
        </ContexteDroitLocation.Provider>
        </ValeursProprietaireFiche>
      ) : ecran === 'boite' ? (
                boiteAvec()
      ) : ecran === 'evenements' ? (
        /* ÉVÉNEMENTS EN PLEIN ÉCRAN — les MÊMES cartes, avec toutes leurs fonctions : rien n'est retiré, la largeur
           disponible sert seulement à en montrer deux de front au lieu d'une. */
        <div className="pe">
          {/**
            * ══ 🔴🔴 LOT EVENEMENTS-TABLEAU-DE-BORD — TOUT EN HAUT, AU-DESSUS DE TOUT LE RESTE ════════════════
            *
            * ARNO : « il se place TOUT EN HAUT de l'écran, AU-DESSUS de la ligne de filtres, séparé
            * visuellement ». Il est donc le premier enfant de l'écran, dans son propre cadre.
            *
            * ⚠️ LA « LIGNE DE FILTRES » N'EXISTE PAS DANS CE DÉPÔT — vérifié, et dit à Arno. Voir l'encadré de
            * `TableauBordEvenements` : les chiffres posent leur filtre dans l'adresse (`&evf=`), et le bandeau
            * juste au-dessus de la liste dit lequel est actif. Le jour où la ligne existera, elle lira la même
            * clé.
            *
            * ⚠️ IL SE MONTE MÊME REPLIÉ, et il le faut : c'est lui qui rapporte les ensembles d'identifiants
            * dont la liste a besoin pour s'appliquer un filtre venu de l'adresse.
            */}
          <TableauBordEvenements
            ouvert={etatUrl.tb === true}
            onOuvrir={(v) => aller({ ...etatUrl, tb: v })}
            filtre={etatUrl.evf ?? null}
            onFiltre={(cle) => aller({ ...etatUrl, evf: cle, filOuvert: null })}
            onDonnees={(tb) => { setIdsParFiltre(tb.idsParFiltre); setOuvreursFiltre(tb.ouvreurs ?? null); }} />
          {/* LOT 5-FUSION-B — la colonne du mode prend la place des liens de modules. ⚠️ Elle ne contient QUE ce que
              la colonne des cartes portait déjà : son titre, son compteur, la mention de troncature, et le retour.
              La colonne des cartes n'a JAMAIS eu de recherche ni de filtre (la recherche d'événement, elle, vit dans
              les panneaux « Classer dans une carte » et « Déplacer », et elle y reste) — on n'en invente donc pas. */}
          {/* 🔴 (Arno, 02/12/2026, 01h16) ouvert depuis la colonne de la boîte : c'est ELLE qui reste à gauche ; le titre et son compteur viennent en tête
              de l'écran (le « ← Écran partagé » est déjà dans la colonne) */}
          {colonneBoite ? (
            <div className="gst-ev-titre-colonne" data-ev-titre-colonne>
              <h2 className="gst-ev-titre-h2">Événements <span className="gst-compte">{d.evenementsTotal}</span></h2>
              {troncEv && <p className="loc-muet">{troncEv}</p>}
            </div>
          ) : (
          <ColonneMode actif panneauMobile="contenu" titre="Événements">
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => aller({ ...ETAT_DEFAUT })}>
                ← Écran partagé
              </button>
              <h2 className="cm-titre" id="gst-titre-ev-plein">
                Événements <span className="gst-compte">{d.evenementsTotal}</span>
                {/* ⚠️ `{boutonsDeTri}` A QUITTÉ CE TITRE (lot …-ET-LIGNE-DE-FILTRES) : Arno — « Les boutons
                    New / Urgent de la colonne de gauche passent dans la ligne ». Ils ne sont ni retirés ni
                    réécrits : c'est la MÊME variable, rendue en tête de `LigneFiltresEvenements`. Et ils
                    restent en place dans l'en-tête de l'écran PARTAGÉ, qui n'a pas de ligne de filtres. */}
              </h2>
              {troncEv && <p className="cm-note">{troncEv}</p>}
            </ColonneMode>
          )}
          {filOuvert !== null && (
            <section className="gst-col">
              <Conversation filId={filOuvert} maintenant={ref} messageVise={messageOuvert}
                /* 🔴 LOT FLECHES-RETOUR — le MÊME retour que partout ailleurs. */
                onFerme={retour}
                /* 🔴🔴 LOT HISTORIQUE-BIEN-3, POINT 4 — « ← Retour à l'historique du bien », offert SEULEMENT
                   quand on vient de là (le jeton est dans l'adresse). Voir `retourHistoriqueBien`. */
                onRetourHistoriqueBien={retourHistoriqueBien}
                onFicheAnnuaire={(sorte, id) => aller({ ...ETAT_DEFAUT, ecran: 'annuaire', fiche: { sorte, id } })}
                onHistorique={(c) => aller({ ...ETAT_DEFAUT, ecran: 'historique', cible: texteCible(c) })}
                onFicheBien={ouvrirFicheBien} bienCourant={bienDuRetour}
                onGeste={(m, o) => { surGeste(m, o); if (o?.rechargerTout) { aller({ ...etatUrl, filOuvert: null }); void charger(); } }} />
            </section>
          )}
          {/**
            * ══ 🔴🔴 LOT …-ET-LIGNE-DE-FILTRES, POINT 3 — LA LIGNE, SOUS LE TABLEAU DE BORD ════════════════════
            *
            * CE QUI ÉTAIT ICI : le bandeau provisoire « N événements sur M ✕ », posé au lot
            * EVENEMENTS-TABLEAU-DE-BORD pour qu'un chiffre cliquable mène quelque part en l'absence de ligne
            * de filtres. Arno demande expressément de le REMPLACER par « l'état visible des boutons » — c'est
            * fait : un filtre actif se lit sur le bouton allumé, et se retire en le recliquant.
            *
            * 🔴 ELLE EST ICI, ET NON DANS LE TABLEAU DE BORD : « distincte du tableau de bord » (Arno). Deux
            * cadres, deux rôles — l'un dit ce qu'est le portefeuille, l'autre choisit ce qu'on en regarde.
            *
            * ⚠️ « New » ET « Urgent » LUI SONT PASSÉS TELS QUELS (`boutonsDeTri`) : ce sont les deux tris
            * existants, et Arno écrit « comportement actuel ». Ils ne sont pas réécrits, ils déménagent.
            */}
          <LigneFiltresEvenements
            etat={ligne} ids={idsParFiltre} ouvreurs={ouvreursFiltre && comptesOuvreurs(evenementsRanges, ligne, idsParFiltre, ouvreursFiltre)} onOuvreurs={(cles) => allerLigne(choisirOuvreurs(ligne, cles))}
            boutonsNewUrgent={boutonsDeTri}
            onBasculer={(cle) => allerLigne(basculer(ligne, cle))}
            onTri={(cle) => allerLigne(choisirTri(ligne, cle))}
            onReinitialiser={() => allerLigne(LIGNE_PAR_DEFAUT)} />
          {evenementsFiltres.length === 0
            ? (
              <p className="gst-vide">
                {ligneParDefaut(ligne) && d.evenements.length === 0
                  ? messageEvenementsVide()
                  : 'Aucun événement ne correspond à ces filtres.'}
              </p>
            )
            : <ul className="gst-liste gst-cartes-larges">{cartesDe(false, evenementsFiltres)}</ul>}
        </div>
      ) : filOuvert !== null ? (
        <section className="gst-col">
          <Conversation filId={filOuvert} maintenant={ref} messageVise={messageOuvert}
            /* 🔴 LOT FLECHES-RETOUR — le MÊME retour que partout ailleurs. */
            onFerme={retour}
            /* 🔴🔴 LOT HISTORIQUE-BIEN-3, POINT 4 — voir `retourHistoriqueBien`. */
            onRetourHistoriqueBien={retourHistoriqueBien}
            onFicheAnnuaire={(sorte, id) => aller({ ...ETAT_DEFAUT, ecran: 'annuaire', fiche: { sorte, id } })}
            onHistorique={(c) => aller({ ...ETAT_DEFAUT, ecran: 'historique', cible: texteCible(c) })}
            onFicheBien={ouvrirFicheBien} bienCourant={bienDuRetour}
            onGeste={(m, o) => { surGeste(m, o); if (o?.rechargerTout) { aller({ ...etatUrl, filOuvert: null }); void charger(); } }} />
        </section>
      ) : (
      /* ORDRE DU DOM = ordre mobile : la file d'abord, les événements ensuite.
         🔴 LOT ACCUEIL-GESTION, POINT 3 — UN FRAGMENT, parce que cette branche porte désormais DEUX éléments :
         les deux colonnes, puis le bloc « Échanges sans événement » qui est passé SOUS elles. */
      <>
      {/* ══ 🔴🔴 LOT ANNUAIRE-BLOC-DEDIE, POINT 1 — L'ANNUAIRE EST UN OUTIL À PART ═════════════════════════════
          Arno : « la fonction Annuaire doit se lire comme un outil à part entière, nettement séparé de l'écran
          partagé en dessous. Le bloc a son propre cadre (fond blanc, bord net, coins arrondis, légère ombre), une
          marge franche au-dessus et en dessous, AUCUN cadre commun avec les colonnes. »

          🔴 UN BLOC, PUIS UN TRAIT, PUIS L'ÉCRAN PARTAGÉ : deux zones qu'on distingue d'un coup d'œil. Le trait
          est discret (`gst-separation`) — l'espacement seul laissait encore lire une seule colonne de contenu.

          🔴 ET AUCUN ÉTAT PARTAGÉ, c'est la demande explicite : `BarreAnnuaire` ne reçoit QUE `onFiche`. Elle ne
          connaît ni la liste des mails, ni les événements, ni les filtres, ni le rafraîchissement — elle ne peut
          donc rien leur faire, et aucune relecture de l'écran ne la touche.

          ⚠️ LA LISTE DE SUGGESTIONS S'OUVRE PAR-DESSUS SANS RIEN DÉCALER, comme avant : elle est posée en
          absolu DANS le bloc (`position:relative` sur la barre), donc rattachée à lui et au-dessus du reste. */}
      <section className="gst-bloc-annuaire" aria-label="Annuaire">
        <BarreAnnuaire
          onFiche={(f) => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'annuaire', fiche: f }); }} />
      </section>
      <hr className="gst-separation" />

      <div className="gst-deux">
        {/* ══ 🔴 LOT STATUT-PAR-MAIL — CETTE COLONNE MONTRE LES MAILS REÇUS, PLUS LA FILE DES ÉCHANGES ═══════════
            Demande d'Arno. Elle montrait une file de CONVERSATIONS à poser sur un événement ; elle montre désormais
            les derniers MAILS REÇUS, un par ligne, avec le statut de CHACUN.

            La différence n'est pas cosmétique : une conversation de douze messages occupait UNE ligne, et ses onze
            autres mails étaient invisibles — or le classement se fait mail par mail. Une liste d'échanges ne
            pouvait donc pas dire ce qui restait à classer.

            🔴 RIEN N'EST SUPPRIMÉ : la file des échanges sans événement est en dessous, repliée, avec ses gestes
            et son compteur ; son lien direct est au bas de la boîte de réception. */}
        <section className="gst-col" aria-labelledby="gst-titre-reception">
          <BoiteReception
            maintenant={ref}
            /**
             * ══ 🔴🔴 LOT ACCUEIL-GESTION-ANNUAIRE, POINT 2 — « RAFRAÎCHIR » DEVIENT LE BOUTON ROND ══════════════
             *
             * Arno : « transforme le bouton “Rafraîchir” en bouton rond à icône, identique à celui de la boîte
             * mail ouverte (même composant, pas une copie). Place-le juste à droite de l'en-tête “Boîte de
             * réception · gestion@criterimmo.fr · N mails reçus”. Il garde exactement l'action de l'actuel bouton
             * Rafraîchir de l'écran partagé. »
             *
             * 🔴 C'EST DONC `charger()`, MOT POUR MOT CE QUE FAISAIT « Rafraîchir » : on relit l'écran, on ne
             * relève pas. Le bouton rond de la BOÎTE, lui, relève PUIS actualise — deux gestes différents sous le
             * même dessin, et Arno demande de n'en changer aucun.
             */
            onRafraichir={() => void charger()}
            onOuvrir={(filId, messageId) => aller({
              ecran: 'boite', etiquette: ETIQUETTE_RECEPTION, filOuvert: filId, messageOuvert: messageId,
            })}
            /* 🔴 LE PLEIN ÉCRAN DE CETTE COLONNE OUVRE TOUJOURS « RÉCEPTION » — demande d'Arno. L'étiquette est
               ÉCRITE, jamais héritée de `etiquette` : sinon le bouton rouvrirait la dernière liste consultée
               (Envoyés, Spam, une carte…), et on ne saurait pas pourquoi la boîte s'ouvre ailleurs. */
            onPleinEcran={() => {
              setPanneau(null);
              aller({ ecran: 'boite', etiquette: ETIQUETTE_RECEPTION, filOuvert: null, messageOuvert: null });
            }}
            onFileEchanges={() => { setPanneau(null); aller({ ecran: 'boite', etiquette: ETIQUETTE_ARRIVEE, filOuvert: null }); }}
            compteEchanges={d.filsTotal}
            /**
             * ══ 🔴🔴 LOT ACCUEIL-GESTION, POINT 2 — `auto` NE PART PLUS VERS CETTE COLONNE ═══════════════════════
             *
             * ACCORD D'ARNO (06/10/2026) : « sur l'écran partagé, le lien est retiré, et la colonne mail affiche
             * TOUJOURS la Réception SANS courrier automatique, quel que soit l'état choisi en plein écran ».
             *
             * 🔴 LE LOT RENOMMER-PARTOUT-ET-FINITIONS (point 8) l'y avait amené pour que les deux écrans partagent
             * un seul interrupteur. Arno retire l'interrupteur d'ICI : la colonne n'a donc plus d'état à
             * recevoir, et ne pas le lui passer est la seule façon honnête de le dire — un composant qui reçoit
             * une valeur qu'il ignore se relit six mois plus tard comme un défaut.
             *
             * ⚠️ `auto` NE DISPARAÎT PAS : il reste la variable du PLEIN ÉCRAN, passée à `PleinEcranBoite`
             * quelques lignes plus haut, avec son interrupteur et son comportement inchangés.
             */
             />

        </section>

        <section className="gst-col" aria-labelledby="gst-titre-ev">
          {/* ══ 🔴🔴 LOT ACCUEIL-GESTION, POINT 3 — LE MÊME EN-TÊTE QUE LA COLONNE DE GAUCHE ════════════════════
              Deux rangées, et les mêmes deux dans les deux colonnes : le TITRE (avec son compteur) sur la
              première, les OUTILS sur la seconde. La colonne de gauche met ses filtres dans la seconde ; celle-ci
              n'en a pas, et c'est « Plein écran » qui l'occupe — dans les deux cas la rangée sert, et les deux
              listes commencent à la même hauteur. Voir l'encadré de `.gst-tete-partage` dans la feuille. */}
          <div className="gst-tete-partage">
            <div className="gst-tete-partage-titre">
              {/* Arno (23/10/2026) — un événement CLÔTURÉ quitte ce bloc (son rappel / suivi disparaît de la page partagée) : le
                  compteur dit les événements EN COURS. Il reste dans le plein écran, son tableau de bord et l'Historique de la fiche. */}
              <h2 className="gst-titre" id="gst-titre-ev">
                Événements <span className="gst-compte">{d.evenementsOuverts}</span>
              </h2>
            </div>
            {/**
              * ══ 🔴🔴 LOT FRISE-PLUS-INTERCALAIRE…, POINT 5 — « New » ET « Urgent » DESCENDENT D'UNE RANGÉE ═══
              *
              * ARNO : « 1re ligne = titre “Événements” + compteur ; 2e ligne = “New” et “Urgent” à gauche,
              * “Plein écran” à droite, sur la même ligne et à la même hauteur que la ligne “Tous / À classer /
              * Classés / Hors gestion … Plein écran” du panneau de gauche. »
              *
              * 🔴 ILS ÉTAIENT DANS LE `<h2>`, et c'est ce qui cassait la symétrie : la colonne de gauche met
              * ses filtres dans la rangée des OUTILS (`brc-filtres gst-tete-partage-outils`, `BoiteReception`),
              * celle-ci les mettait dans son TITRE. Les deux en-têtes avaient donc la même hauteur par
              * accident — la rangée d'outils de droite ne portait qu'un bouton — et les filtres des deux
              * colonnes ne se lisaient pas à la même ligne.
              *
              * 🔴 LA MÊME CLASSE QUE LA COLONNE DE GAUCHE, ET NON UNE IMITATION : `gst-tete-partage-outils`
              * porte déjà `min-height:44px` et `.gst-plein{margin-left:auto}`. « Plein écran » part donc à
              * droite tout seul, et les deux rangées font la même hauteur par construction.
              *
              * ⚠️ RIEN N'EST RETIRÉ : ce sont les MÊMES boutons (`boutonsDeTri`), avec le même état, les mêmes
              * gestes et le même comportement de filtre. Ils changent de ligne, pas de nature.
              */}
            <div className="gst-tete-partage-outils">
              {boutonsDeTri}
              {/* 🔴🔴 LOT FILTRES-EVENEMENTS-NEW — LE TRI TRAVERSE AVEC NOUS. Arno : « Le choix du bouton est
                  conservé entre l'écran partagé et le plein écran. » Ce bouton est LA transition entre les deux
                  (et, depuis le lot CARTES-EVENEMENT-MEME-GESTE, la seule) : sans `tri`, passer en plein écran
                  rejetait silencieusement la liste dans l'ordre par défaut. Un mot de plus, et la promesse tient. */}
              <button type="button" className="svv-btn svv-btn-outline gst-btn gst-plein"
                onClick={() => aller({ ecran: 'evenements', etiquette, filOuvert: null, tri: etatUrl.tri })}>
                Plein écran
              </button>
            </div>
          </div>
          {/* 🔴 LA LISTE DÉFILE POUR ELLE-MÊME, à la MÊME hauteur visible que celle de gauche (feuille). Le
              message « aucun événement » prend la même boîte : sinon la colonne se raccourcirait quand elle est
              vide, et les deux pieds ne seraient plus alignés. */}
          <div className="gst-corps-partage">
            {troncEv && <p className="gst-tronc">{troncEv}</p>}
            {evenementsEnCours.length === 0
              ? <p className="gst-vide">{messageEvenementsVide()}</p>
              : <ul className="gst-liste">{cartesDe(true, evenementsEnCours)}</ul>}
          </div>
          {/* ⚠️ LE PIED EXISTE MÊME VIDE : il réserve la même hauteur qu'à gauche, pour que les deux colonnes se
              terminent sur la même ligne. C'est le prix de la symétrie, et il est de 44 px. */}
          <div className="gst-pied-partage" />
        </section>
      </div>

      {/* 🔴🔴 LOT RETRAIT-ECHANGES-SANS-EVENEMENT (accord explicite d'Arno, 14/10/2026) — la section repliable « Échanges
          sans événement » (et son « Plein écran », sa file, ses « Classés sans suite ») n'est plus rendue ici, entre la
          boîte et les Tâches. RIEN N'EST PERDU : le lien « File des échanges sans événement (N) », à côté de « Voir les
          mails plus anciens », ouvre la même file dans la boîte mail (étiquette « À classer ») ; les classés sans suite
          ont leur étiquette « Sans suite » dans la boîte, et « Rouvrir » reste dans la conversation ; les deux mentions
          (troncature, fenêtre d'activité et « Les voir dans la boîte mail ») sont en tête de « À classer » (choix « 1 »
          d'Arno, `mentionsFile`). Aucune donnée modifiée. */}

      {/* 🔴🔴 LOT TACHES-1 — LE RÉCAPITULATIF GÉNÉRAL DES TÂCHES, TOUT EN BAS DE L'ÉCRAN PARTAGÉ. C'est la seule place
          qui ne déplace, ne rétrécit ni ne masque rien : annuaire, boîte à gauche, événements à droite et « Échanges
          sans événement » restent exactement où ils étaient. L'adresse de chaque ligne ouvre la fiche du bien. */}
      {/* 🔴 Arno (10/11/2026, accord explicite) — replié à l'ouverture, « Tâches · N » et le repère rouge des urgentes visibles fermés. */}
      <TableauTaches repliable pleinePage={() => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'taches' }); }} onOuvrirBien={(lotId) => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'annuaire', fiche: { sorte: 'lot', id: lotId } }); }}
        /* 🔴 LOT TACHES-1-BIS — l'e-mail d'un contact de la tâche ouvre LE composeur « Nouveau message » de la boîte,
           adresse pré-remplie, comme depuis l'annuaire (même garde : rédaction prête et envoi permis). Rien ne part. */
        onEcrire={redaction?.schemaPret && redaction.peutEnvoyer
          ? (email) => { setEcrireA(email); aller({ ecran: 'boite', etiquette: ETIQUETTE_RECEPTION, filOuvert: null }); }
          : undefined} />
      {/* 🔴🔴 Arno (10/11/2026) — SOUS LES TÂCHES : le bloc « Locataires en préavis » de la Location — le MÊME composant, la MÊME donnée
          (une action d'un côté se voit de l'autre), avec « Ouvrir en pleine page ». Rien n'est déplacé : il s'ajoute en dessous. */}
      <div className="gst-preavis" data-bloc-preavis-gestion>
        {/* 🔴 Arno (10/11/2026, accord explicite) — replié à l'ouverture, compteurs visibles fermés. */}
        <BlocPreavisAccueil gestion lecture="gestion" ecriture={location} repliable
          pleinePage={() => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'preavis' }); }} />
      </div>
      </>
      ))}
    </>
  );
}

/**
 * LOT 5-FUSION — LA COLONNE D'ÉTIQUETTES, construite à partir de ce que l'écran SAIT DÉJÀ. PURE, donc éprouvable.
 *
 * 🔴 AUCUN COMPTEUR N'EST RECALCULÉ ICI. « À classer » et « Sans suite » sont ceux du poste de tri, mot pour mot ;
 * « Réception », « Envoyés » et « Courrier automatique » viennent de l'unique lecture `comptesBoite` ; le nombre
 * d'échanges d'une carte est celui qu'elle affiche déjà dans sa colonne. Deux calculs auraient donné, tôt ou tard,
 * deux chiffres différents pour la même chose — et c'est toujours l'écran le moins regardé qui garde le faux.
 *
 * ⚠️ AUCUNE ÉTIQUETTE « À TRAITER » : l'état par échange n'existe pas en base (il vient dans un lot dédié), et une
 * étiquette qui ne s'appuierait sur rien mentirait dès le premier clic.
 */
export function etiquettesDeLEcran(
  d: EtatEcran,
  comptes: {
    lisibles: number; automatiques: number; envoyes: number; reception?: number; corbeille?: number | null;
    spam?: number;
    /** 🔴🔴 LOT DOSSIER-A-CLASSER — les échanges à classer. Absent ⇒ l'entrée s'affiche sans compteur. */
    aClasser?: number;
  } | null,
  brouillons: number | null = null,
  nonLus: number | null = null,
  nonLusPartiel = false,
  /**
   * LOT ERGO-BOITE — L'ÉTIQUETTE OUVERTE, quand c'en est une. Sert à UNE seule chose : garder dans la colonne la
   * carte qu'on regarde. Absente ⇒ aucune carte, ce qui est le cas ordinaire.
   */
  ouverte: Etiquette | null = null,
): EtiquetteAffichee[] {
  return [
    // ══ LOT ERGO-BOITE — L'ORDRE EST CELUI D'ARNO, du plus lu au moins lu ════════════════════════════════════════
    //   Réception, Envoyés, Courrier automatique, À classer, Brouillons. Il ne se déduit d'aucune règle : c'est
    //   l'ordre dans lequel il travaille, et c'est la seule justification qui vaille pour une colonne de navigation.
    // LOT 5-BOITE — « Réception » ne compte plus TOUTE la boîte : seulement les échanges où quelqu'un nous a écrit,
    //   exactement comme son filtre. `reception` absent = réponse d'API plus ancienne que ce lot ⇒ ancien compte.
    {
      etiquette: ETIQUETTE_RECEPTION, libelle: 'Réception',
      compte: comptes?.reception ?? comptes?.lisibles ?? null, nonLus, nonLusPartiel,
    },
    { etiquette: { sorte: 'envoyes', evenementId: null }, libelle: 'Envoyés', compte: comptes?.envoyes ?? null },
    { etiquette: { sorte: 'automatique', evenementId: null }, libelle: 'Courrier automatique', compte: comptes?.automatiques ?? null },
    /**
     * ══ 🔴🔴 LOT DOSSIER-A-CLASSER — « SANS ÉVÉNEMENT » CÈDE SA PLACE À « À CLASSER » ═════════════════════════
     *
     * DÉCISION D'ARNO (02/10/2026), accord explicite : « Le dossier “Sans événement” (641) ne me sert à rien. Il
     * est remplacé, À LA MÊME PLACE, par un dossier “À classer” qui affiche tous les mails portant le statut
     * “À classer” (la pastille rouge des listes). »
     *
     * HISTOIRE DE CETTE LIGNE, en deux temps. Au lot STATUT-PAR-MAIL, l'entrée s'appelait « À classer » et
     * comptait les échanges SANS ÉVÉNEMENT : le mot promettait un arriéré de classement, le nombre parlait d'autre
     * chose. On avait alors corrigé LE MOT (« Sans événement »). Arno tranche aujourd'hui dans l'autre sens : ce
     * qu'il veut à cette place, c'est le travail de classement — donc on change LA CHOSE, et le mot d'origine
     * redevient juste.
     *
     * 🔴 CE QUI N'EST PAS RETIRÉ, ET IL FAUT LE SAVOIR. Seule l'ENTRÉE DE LA COLONNE change. L'étiquette
     * `a_classer` (le poste de tri, sa fenêtre d'activité, son écran plein, ses gestes) vit toujours : l'écran
     * PARTAGÉ garde son panneau « Sans événement » avec le même compteur `d.filsTotal`, et son bouton « Plein
     * écran ». Rien de la logique « sans événement » n'est touché — ni la pastille « Événement : aucun », ni la
     * recherche, ni les autres écrans.
     *
     * ⚠️ `?? null` ET NON `?? 0` : une réponse d'API plus ancienne que ce lot ne porte pas ce nombre. `null` se lit
     * « on ne sait pas encore » et laisse l'entrée SANS compteur ; un `0` se lirait « il n'y a plus rien à
     * classer », ce qui serait la plus mauvaise des nouvelles à annoncer à tort.
     */
    {
      etiquette: { sorte: 'a_classer_statut', evenementId: null }, libelle: 'À classer',
      compte: comptes?.aClasser ?? null,
    },
    // LOT 5e — les BROUILLONS. Comme les autres : pas d'étiquette vide, et son nombre vient d'une seule lecture.
    { etiquette: { sorte: 'brouillons', evenementId: null }, libelle: 'Brouillons', compte: brouillons },
    /**
     * ══ LOT ERGO-BOITE-3 — « SPAM », APRÈS BROUILLONS (place demandée par Arno) ═══════════════════════════════
     * Le courrier que GMAIL a classé indésirable. Ce n'est pas notre jugement : on le constate, on le garde — Gmail,
     * lui, l'efface au bout de 30 jours — et on ne le laisse entrer nulle part ailleurs (ni Réception, ni À classer,
     * ni À rattacher, et aucune proposition de rattachement).
     *
     * ⚠️ `undefined` (réponse d'API plus ancienne, ou migration 263 absente) ⇒ `null` : l'entrée est alors écartée
     * par `etiquettesVisibles` comme toute étiquette vide, au lieu d'afficher un zéro qu'on n'a pas mesuré.
     */
    { etiquette: { sorte: 'spam', evenementId: null }, libelle: 'Spam', compte: comptes?.spam ?? null },
    /**
     * ══ 🔴 LOT BOITE-INTERNE-CORBEILLE — « CORBEILLE », JUSTE SOUS « SPAM » (place demandée par Arno) ═══════════
     *
     * Les mails que GMAIL tient pour supprimés. Un seul état, synchronisé, comme le spam juste au-dessus et comme
     * le lu/non lu : la relève relit « [Gmail]/Corbeille » à chaque passe et fait coïncider les deux.
     *
     * 🔴 ELLE REMPLACE l'entrée « Corbeille » du lot 5-BOITE-3, qui était plus haut dans cette liste et désignait
     * une corbeille INTERNE (cacher un échange de nos boîtes sans toucher Gmail). Celle-là n'a jamais servi —
     * 0 échange sur 36 531 — et deux entrées du même nom, aux deux sens différents, n'auraient rien voulu dire.
     *
     * ══ 🔴 `null` ⇒ L'ENTRÉE EST RETIRÉE DE LA LISTE, et il faut l'écrire ICI. VU À L'ÉCRAN le 29/09/2026 :
     * première version, `compte: comptes?.corbeille ?? null`, en croyant que `etiquettesVisibles` l'écarterait
     * « comme toute étiquette vide ». C'EST FAUX, et le code le dit : `e.compte === null` veut dire « on ne sait
     * pas encore » — un état d'attente, pendant lequel l'entrée RESTE, sans son nombre. La colonne affichait donc
     * « Corbeille » sans compteur, menant à une liste vide par construction, avant même la migration.
     *
     * Le retrait est donc explicite, comme le faisait déjà l'entrée qu'on remplace : sans la migration 275, le
     * geste « Supprimer » n'existe pas non plus, et une corbeille qu'on ne peut pas remplir n'a rien à faire dans
     * le sommaire. `undefined` = réponse d'API plus ancienne que ce lot : même traitement.
     */
    /**
     * ══ 🔴🔴 LOT FILTRE-NON-LUS-BLOQUANT — « ON NE SAIT PAS ENCORE » N'EST PAS « IL N'Y EN A PAS » ═══════════
     *
     * CE QUI ÉTAIT ÉCRIT : `comptes?.corbeille === null || comptes?.corbeille === undefined ? [] : …`. Le `?.`
     * confondait DEUX situations que rien ne distinguait ensuite :
     *   · `comptes === null` — les compteurs ne sont pas encore arrivés (ou leur lecture s'est perdue) ;
     *   · `comptes.corbeille == null` — la route a répondu, et elle dit qu'il n'y a pas de corbeille
     *     (migration 251/275 absente). C'est LE cas que le retrait vise, et il est conservé tel quel.
     * Dans le premier, l'entrée disparaissait de la colonne alors que PERSONNE n'avait dit qu'elle n'existait
     * pas — c'est exactement ce qu'Arno a vu : « l'entrée Corbeille disparaît complètement ».
     *
     * 🔴 TANT QU'ON NE SAIT PAS, L'ENTRÉE RESTE, SANS SON NOMBRE. C'est la règle que ce fichier écrit déjà pour
     * toutes les autres : « `null` = on ne sait pas encore — un état d'attente, pendant lequel l'entrée RESTE,
     * sans son nombre ». La Corbeille en était la seule exception, et elle l'était par accident.
     *
     * ⚠️ LE RETRAIT VOULU N'EST PAS TOUCHÉ : réponse reçue et corbeille absente ⇒ l'entrée part, pour la raison
     * écrite en 2026-09-29 (une corbeille qu'on ne peut pas remplir n'a rien à faire dans le sommaire).
     */
    ...(comptes !== null && (comptes.corbeille === null || comptes.corbeille === undefined)
      ? []
      : [{
        etiquette: { sorte: 'corbeille' as const, evenementId: null },
        libelle: 'Corbeille', compte: comptes?.corbeille ?? null,
      }]),
    /**
     * ⚠️ « Sans suite » VIENT APRÈS, et n'est PAS retirée. Arno a donné l'ordre des entrées qu'il regarde ; il a
     * aussi écrit « rien d'autre n'est retiré ». Elle garde donc sa place, à la suite — et `etiquettesVisibles`
     * l'écarte d'elle-même quand elle est vide, comme avant ce lot.
     */
    { etiquette: { sorte: 'sans_suite', evenementId: null }, libelle: 'Sans suite', compte: d.sansSuiteTotal },
    /**
     * ══ 🔴 LOT ERGO-BOITE — LES CARTES D'ÉVÉNEMENT NE SONT PLUS DANS CETTE COLONNE ═══════════════════════════════
     * Retrait demandé explicitement par Arno. Une carte n'est pas un dossier de courrier : la mettre parmi
     * « Réception » et « Envoyés » faisait cohabiter deux choses de nature différente, et une carte au long titre
     * (« GES-2026-000001 Re: NOTE INFORMATION RESIDENCE DE L'ORNE — CHANGEMENT DES CODES… ») occupait à elle seule
     * le quart de la colonne.
     *
     * 🔴 AUCUN ÉVÉNEMENT N'EST SUPPRIMÉ NI MASQUÉ. Ils restent sur l'écran partagé, dans leur propre colonne
     * « Événements », avec son bouton « Plein écran » — et le bouton « ← Écran partagé », premier élément de cette
     * colonne-ci, y ramène en un clic. `EtatEcran.evenements` n'est pas touché, et l'étiquette `carte` reste
     * parfaitement valide : un lien direct `?etiquette=carte-12` continue d'ouvrir la carte 12.
     *
     * ⚠️ UNE SEULE EXCEPTION : LA CARTE QU'ON REGARDE. Un lien `?etiquette=carte-12` — celui que produit le cartouche
     * d'une conversation classée — doit continuer d'ouvrir une liste NOMMÉE, avec son entrée sélectionnée dans la
     * colonne. Sans cette exception, le lien marcherait encore mais l'écran s'intitulerait « Boîte mail » et aucune
     * entrée ne serait active : on ne saurait plus ce qu'on regarde. Elle n'ajoute jamais qu'UNE ligne, et seulement
     * pendant qu'on est dessus.
     */
    ...(ouverte?.sorte === 'carte'
      ? d.evenements
        .filter((e) => e.evenementId === ouverte.evenementId)
        .map((e): EtiquetteAffichee => ({
          etiquette: { sorte: 'carte', evenementId: e.evenementId },
          libelle: e.objet, reference: e.reference, compte: e.nbFils,
        }))
      : []),
  ];
}

/** Une ligne de la file = UN ÉCHANGE (pas un message) : à ce volume, six mails ne doivent pas prendre six lignes.
 *  EXPORTÉ pour être rendu en test (contrat visible : mot « attend une réponse », pluriels, jamais de couleur seule). */
export function LigneFil({ fil, maintenant, ouvert = false, occupe = false, onAffecter, onSansSuite, onFait, onAnnuler, onOuvrir }: {
  fil: LigneFile; maintenant: Date;
  ouvert?: boolean; occupe?: boolean;
  onAffecter?: () => void; onSansSuite?: () => void;
  onFait?: (message: string) => void; onAnnuler?: () => void;
  /** LOT 5b — ouvrir la CONVERSATION depuis la file de tri. Optionnel : sans lui, la ligne est exactement celle d'avant. */
  onOuvrir?: () => void;
}) {
  return (
    <li className="gst-item">
      <div className="gst-item-haut">
        {/* LOT 4d-C — AFFICHAGE seulement : la cascade de « Re: / TR: / Fwd: » ne dit rien de plus que l'objet,
            elle dit juste que le mail a beaucoup circulé. L'objet enregistré, lui, n'est pas touché. */}
        {/* LOT 5b — l'objet devient la porte d'entrée de la conversation, comme dans n'importe quelle messagerie.
            Sans `onOuvrir`, il reste le texte simple d'avant : aucune ligne existante ne change de comportement. */}
        {onOuvrir
          ? <button type="button" className="gst-objet gst-objet-bouton" onClick={onOuvrir}>{nettoyerObjet(fil.objet) || '(sans objet)'}</button>
          : <span className="gst-objet">{nettoyerObjet(fil.objet) || '(sans objet)'}</span>}
        {fil.attend && <span className="gst-attend">attend une réponse</span>}
      </div>
      <div className="gst-item-bas">
        <span className="gst-qui">{fil.interlocuteur ?? '(expéditeur inconnu)'}</span>
        <span className="gst-sep" aria-hidden="true">·</span>
        <span title={formaterDateFr(fil.dernierLe)}>{depuis(fil.dernierLe, maintenant)}</span>
        <span className="gst-sep" aria-hidden="true">·</span>
        <span>{fil.nbMessages} message{fil.nbMessages > 1 ? 's' : ''}</span>
        {fil.nbPieces > 0 && <><span className="gst-sep" aria-hidden="true">·</span><span>{fil.nbPieces} pièce{fil.nbPieces > 1 ? 's' : ''} jointe{fil.nbPieces > 1 ? 's' : ''}</span></>}
      </div>
      {/* LES DEUX GESTES. Rendus seulement si l'appelant les fournit → la ligne reste rendable en lecture seule. */}
      {(onAffecter || onSansSuite) && (
        <div className="gst-actions">
          {onAffecter && (
            // LOT 4c — « Replier », et non « Fermer » : dans un outil de gestion locative, « fermer » se comprend
            //   comme « clore le dossier ». Le bouton ne fait que replier le panneau ; il le dit maintenant.
            <button type="button" className={`svv-btn ${ouvert ? 'svv-btn-outline' : 'svv-btn-primary'} gst-btn`}
              aria-expanded={ouvert} disabled={occupe} onClick={onAffecter}>
              {ouvert ? 'Replier' : LIBELLE_CLASSER}
            </button>
          )}
          {onSansSuite && (
            <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={occupe} onClick={onSansSuite}>
              Classer sans suite
            </button>
          )}
        </div>
      )}
      {/* Le panneau porte le NOM de l'échange sur lequel il agit : après un geste la liste remonte d'un cran, et un
          panneau anonyme ouvert à la même place que le précédent ferait rattacher le mauvais échange sans rien dire. */}
      {ouvert && onFait && onAnnuler && (
        <PanneauAffecter filId={fil.filId} objet={nettoyerObjet(fil.objet) || '(sans objet)'} onFait={onFait} onAnnuler={onAnnuler} />
      )}
    </li>
  );
}

/**
 * Une carte d'événement : qui demande, quoi, depuis quand, dernier échange, état. EXPORTÉE pour être rendue en test.
 *
 * ⚠️ ELLE N'EST RENDUE NULLE PART EN PRODUCTION — la vignette vivante est le titre de `CarteVive`. Elle garde
 * pourtant le contrat à jour : deux vignettes d'événement qui ne diraient pas la même chose finiraient par être
 * lues l'une pour l'autre.
 *
 * 🔴 LOT VIGNETTE-EVENEMENT, POINT 2 — LA CAPSULE « attend une réponse » EST RETIRÉE (accord d'Arno). Elle reste
 * sur les ÉCHANGES (`LigneFil`), où elle dit autre chose : un fil qui attend une réponse de notre part. Sur un
 * ÉVÉNEMENT, elle doublait ce que l'état et la dernière étape disent déjà mieux.
 */
export function CarteEv({ carte, maintenant }: { carte: CarteEvenement; maintenant: Date }) {
  return (
    <li className="gst-item">
      <div className="gst-item-haut">
        <span className="gst-objet">{carte.objet}</span>
      </div>
      <div className="gst-item-bas">
        <span className="gst-ref">{carte.reference}</span>
        <span className="gst-sep" aria-hidden="true">·</span>
        <span>{libelleEtat(carte.etat)}</span>
        <span className="gst-sep" aria-hidden="true">·</span>
        <span title={formaterDateFr(carte.ouvertLe)}>ouvert {depuis(carte.ouvertLe, maintenant)}</span>
      </div>
      <div className="gst-item-bas">
        {carte.demandeur && <><span className="gst-qui">{carte.demandeur}</span><span className="gst-sep" aria-hidden="true">·</span></>}
        {carte.adresseLibre && <><span>{carte.adresseLibre}</span><span className="gst-sep" aria-hidden="true">·</span></>}
        <span>{carte.nbFils} échange{carte.nbFils > 1 ? 's' : ''}</span>
        {carte.dernierEchangeLe && <>
          <span className="gst-sep" aria-hidden="true">·</span>
          <span title={formaterDateFr(carte.dernierEchangeLe)}>dernier échange {depuis(carte.dernierEchangeLe, maintenant)}</span>
        </>}
      </div>
    </li>
  );
}

/** Exporté pour la FICHE COMMUNE ouverte depuis la tuile Location (même rendu que dans la Gestion). */
export const CSS_GESTION = `
/* ══ LOT ANNUAIRE-BLOC-DEDIE, POINT 1 — LE BLOC ANNUAIRE, ET SA SEPARATION D'AVEC L'ECRAN PARTAGE ══
   Son propre cadre : fond de surface (BLANC en theme Clair, et ce qui en tient lieu en Sombre — un blanc en dur
   y serait illisible), bord net, coins arrondis. Marge franche au-dessus et en dessous, puis un trait discret :
   on voit deux zones, l'outil en haut, le courrier et les evenements en dessous.
   🔴 UN LISERE PLUTOT QU'UNE OMBRE (Arno laisse le choix : « legere ombre OU lisere ») : la feuille de ce module
   n'admet AUCUNE couleur en dur, et une ombre portee en demande une (un rgba). Un second anneau pose sur un
   jeton donne le meme relief, et il suit le theme Sombre sans rien dire de lui.
   ⚠️ AUCUN CADRE COMMUN avec les colonnes : ce bloc se ferme avant elles, et le trait le dit.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.gst-bloc-annuaire{margin:0 0 14px;padding:14px;border:1px solid var(--color-svv-line-strong);border-radius:14px;
  background:var(--color-svv-surface);box-shadow:0 0 0 3px var(--color-svv-field)}
.gst-separation{height:0;margin:0 0 16px;border:0;border-top:1px solid var(--color-svv-line)}
/* 🔴🔴 LOT ACCUEIL-GESTION-ANNUAIRE, POINT 2 — la feuille du bouton rond, la MEME que celle de la boite en plein
   ecran (cf. BoutonRond.tsx). Sans elle, le bouton arriverait nu sur l'accueil : carre, sans bordure, sans
   rotation. Une classe partagee dont la feuille ne l'est pas n'est pas partagee.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
${CSS_BOUTON_ROND}
/* 🔴🔴 LOT HARMONIE-BOUTONS-ET-TROMBONE, POINT 2 — la feuille de la pilule, la MEME que celle des filtres de la
   boite de reception et des trois niveaux d'urgence (cf. BoutonPilule.tsx). Meme raison que le bouton rond
   juste au-dessus : l'ecran « Evenements » en plein ecran montre « New » et « Urgent » sans monter la boite.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
${CSS_BOUTON_PILULE}
/* DEUX CÔTÉS au-dessus de 900 px ; UNE colonne en dessous, la file d'abord — par l'ordre du DOM, jamais par un order CSS. */
/* ── LOT 5-GMAIL : LA PAGE, ET SON EN-TÊTE REPLIÉ EN PLEIN ÉCRAN ───────────────────────────────────────────────── */
/* ══ 🔴🔴 LOT ADMIN-PLEINE-LARGEUR — LE MODULE N'A PLUS DE PLAFOND DE LARGEUR ════════════════════════════════
   Vivaient ici deux regles : « .gst-page{max-width:1120px} » — la largeur de confort de l'ecran partage — et sa
   levee en plein ecran. La seconde ne servait qu'a defaire la premiere.

   🔴 ARNO (07/10/2026) : « toutes les pages de l'administration qui laissent une marge vide a droite doivent
   occuper toute la largeur disponible ». Son exemple est la fiche du bien, sur l'ecran annuaire — qui passait
   par ce plafond-ci. Les deux regles partent donc ensemble, et la largeur vient desormais de .svv-adm-main,
   ecrite UNE fois pour toute l'administration.

   ⚠️ LA REGLE CONDITIONNELLE DE L'ECRAN PARTAGE PART AUSSI (lot ECRAN-PARTAGE-PLEINE-LARGEUR, 0ae9eb79) : elle
   levait ce plafond pour ce seul ecran, et n'a plus rien a lever. Le resultat a l'ecran est identique.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
/* L'en-tête de page (titre + phrase) se replie : son titre et sa phrase repassent dans le bandeau compact, qui les
   porte l'un à côté de l'autre. Rien n'est retiré — c'est un déménagement, et il est réversible au clic sur retour. */
:root[data-gst-plein="1"] .svv-page-head{display:none}
/* (Arno, 02/12/2026, 10h34) un ecran de suivi ouvert DANS la colonne de la boite (col=boite) garde SON en-tete : son titre, sa phrase, et le bouton
   coulissant du module en haut a droite — la regle du dessus ne vise que l'en-tete de la Gestion */
:root[data-gst-plein="1"] .pe-ecran-colonne :is([data-ecran-entretiens], [data-ecran-vingt-pourcent]) > .svv-page-head{display:block}
.gst-bandeau--compact{padding:6px 10px;margin-bottom:.6rem;gap:.5rem}
.gst-bandeau-titre{display:inline-flex;align-items:center;gap:.4rem;font-size:15px;font-weight:700;color:var(--color-svv-ink)}
/* LOT 5-FUSION — L'EN-TÊTE D'UNE COLONNE : son titre, et son bouton « Plein écran » au bout. Il passe à la ligne sur
   téléphone plutôt que de comprimer le titre — un bouton de 44 px et un titre lisible ne tiennent pas sur 320 px. */
.gst-entete-col{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem;margin:0 0 .5rem}
.gst-entete-col .gst-titre{margin:0}
/* ══ 🔴🔴 LOT ECRAN-PARTAGE-PLEINE-LARGEUR, POINT 2 — DEUX ZONES CLAIREMENT SEPAREES ══════════════════════════
   ARNO (07/10/2026) : « Chaque colonne devient une zone encadree : un lisere fin qui entoure globalement toute la
   partie Boite de reception (en-tete, filtres, liste, "Voir les mails plus anciens") et un autre qui entoure toute
   la partie Evenements (en-tete, Plein ecran, cartes). Coins arrondis, fond blanc, meme style de cadre que le bloc
   Annuaire, pour un ensemble coherent. Un espace net entre les deux zones. »

   🔴 LE CADRE EST CELUI DU BLOC ANNUAIRE, AU CARACTERE PRES — meme bordure, meme rayon, meme fond, meme anneau.
   C'est ce qu'Arno demande (« meme style de cadre »), et c'est aussi ce qui fait qu'on lit trois zones d'une meme
   famille plutot que deux cadres et un troisieme qui leur ressemble.

   🔴 LA GOUTTIERE PASSE DE 16 A 24 px, ET IL LE FALLAIT : l'anneau de 3 px de chaque cote mangeait 6 des 16, et
   « un espace net » serait devenu 10 px entre deux bords lumineux. Le RAPPORT entre les colonnes ne bouge pas —
   la grille reste 1fr 1fr, c'est-a-dire 50/50, exactement comme avant ce lot.

   ⚠️ LE SELECTEUR VISE LES ENFANTS DIRECTS DE .gst-deux, ET NON .gst-col TOUT COURT : cette classe sert AUSSI a
   la conversation de l'ecran « Evenements » en plein ecran, qui n'est pas dans la demande. Encadrer .gst-col
   partout l'aurait emportee avec.
   ⚠️ LES CARTES D'EVENEMENT GARDENT LEUR PROPRE CADRE : c'est la ligne de titre du repli qui le porte
   (.svv-repli-titre), et rien ici ne la touche.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-deux{display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:start}
.gst-deux > .gst-col{padding:14px;border:1px solid var(--color-svv-line-strong);border-radius:14px;
  background:var(--color-svv-surface);box-shadow:0 0 0 3px var(--color-svv-field)}

/* ══════════════════════════════════════════════════════════════════════════════════════════════════════════════
   🔴🔴 LOT ACCUEIL-GESTION, POINT 3 — LES DEUX COLONNES SE REPONDENT
   ══════════════════════════════════════════════════════════════════════════════════════════════════════════════

   DEMANDE D'ARNO (06/10/2026) : « meme largeur (50/50), meme hauteur d'en-tete (titre + compteur + filtres
   alignes sur une meme ligne de base), memes marges, meme hauteur de ligne de liste, memes pieds (pagination
   alignee), defilement independant mais meme hauteur visible. Aucune fonction retiree ni masquee. »

   ETAT MESURE AVANT (fenetre 1456 px) : la grille etait DEJA 50/50 (552 + 16 + 552). Tout le reste divergeait —
   colonne de gauche 3 386 px de haut contre 264 a droite, listes commencant a 497 px et 445 px, lignes de 106 px
   d'un cote et de 88 a 116 de l'autre, un pied de deux rangees a gauche et aucun a droite.

   TROIS RANGEES, LES MEMES DES DEUX COTES :
     ① l'EN-TETE, lui-meme en deux : le titre (avec son compteur) puis les outils. A gauche les filtres et
        « Plein ecran » ; a droite « Plein ecran » seul. Aucune rangee vide nulle part.
     ② le CORPS, qui defile pour lui-meme, a hauteur FIXE et identique : c'est « defilement independant, meme
        hauteur visible ». Fixe et non plafonnee, sinon la colonne des evenements (deux cartes) serait plus
        courte que celle des mails, et les pieds ne s'aligneraient plus.
     ③ le PIED, de meme hauteur, cale en bas.

   ⚠️ TOUT CECI NE VAUT QUE SUR LARGE. Sous 900 px les colonnes passent l'une sous l'autre (regle existante), et
   deux boites a defilement empilees dans un petit ecran seraient un piege : la hauteur fixe est donc LEVEE, et
   la page reprend son defilement unique. C'est pour cela que les regles vivent dans une media query.

   ⚠️ AUCUNE COULEUR, AUCUNE FONCTION ICI : ce bloc ne fait que de la mise en page. Rien n'est retire ni masque —
   les gestes du pied de la colonne de gauche sont passes cote a cote, pas supprimes. */

/* L'EN-TETE COMMUN : deux rangees, les memes hauteurs des deux cotes. */
.gst-tete-partage{display:flex;flex-direction:column;gap:.4rem;margin:0 0 .5rem}
/* ⚠️ 30 px ET NON 23 : meme raison que le pied ci-dessous, et meme mesure. A gauche, le bouton « relever » de
   la boite de reception porte la rangee du titre a 30 px ; a droite, « Evenements » + son compteur n'en
   demandent que 22,5. Les deux tetes faisaient donc 80 et 73, et les deux listes commencaient a 341 et 334 —
   7 px d'ecart, visibles. On fixe la MEME hauteur des deux cotes plutot que de la laisser au contenu, sinon
   l'alignement depend de ce que la colonne de gauche contient ce jour-la.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
/* ⚠️ PAS DE align-content ICI, ET C'EST MESURE. La cale par defaut ETIRE la ligne unique sur toute la hauteur
   de la rangee : les deux titres font alors exactement la meme hauteur, et leurs compteurs tombent au meme
   pixel (256,59 des deux cotes a 1512 px). Essaye avec flex-start : la ligne de droite se replie sur ses
   22,5 px naturels pendant que celle de gauche en fait 30 (son bouton rond), et le compteur de droite remonte
   de 3,75 px. La rangee des outils, elle, est calee en bas — leurs situations ne sont pas les memes, et c'est
   la mesure qui a tranche dans les deux cas. */
.gst-tete-partage-titre{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;min-height:30px}
/* ══ 🔴🔴 LOT BOUTONS-PLATS-ET-SYMETRIE-PANNEAUX, POINT 2 — LE COMPTEUR A LA MEME HAUTEUR DES DEUX COTES ═════
   ARNO : « titre + compteur(s) a la meme hauteur des deux cotes (meme hauteur de ligne, meme alignement
   vertical du texte) ».
   🔴 CE QUI CLOCHAIT, MESURE : la pastille du compteur etait a 256,6 px a gauche et 252,8 a droite — 3,8 px
   d'ecart, sur la ligne meme qu'on compare d'un coup d'oeil. La cause n'etait pas la RANGEE (deja a la meme
   hauteur depuis le lot precedent) mais l'INTERIEUR du titre : il se disposait en ligne, a la MAJUSCULE DE
   BASE, et le bouton rond « relever » de la boite de reception, haut de 30 px et cale au milieu, abaissait la
   ligne de base de tout ce qui le suivait. A droite, rien ne l'abaissait.
   🔴 LE TITRE SE DISPOSE DONC EN RANGEE CENTREE : texte, adresse, compteur et bouton rond sont centres
   verticalement sur les 30 px, des deux cotes, quoi que le titre contienne ce jour-la. Un calage qui depend du
   contenu de la colonne de gauche n'est pas un calage.
   ⚠️ RIEN N'EST RETIRE : memes elements, meme ordre, meme place a 0,5 rem les uns des autres. Seule la regle
   de calage change (ligne de base -> centre).
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-tete-partage-titre .gst-titre{margin:0;display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;min-width:0}
/* ⚠️ LE ROW-GAP PASSE A 12 px, ET LE COLUMN-GAP NE BOUGE PAS (6 px) : sur une seule ligne, rien ne change.
   Repliee sur un telephone, deux lignes de boutons de 32 px espacees de 6 px auraient des zones de clic de
   44 px qui se CHEVAUCHENT — 12 px les separent exactement. Voir l'encadre du ::after dans BoutonPilule. */
/* ══ 🔴🔴 LOT BOUTONS-PLATS-ET-SYMETRIE-PANNEAUX — LA RANGEE SUIT LA HAUTEUR VISIBLE, PAS LA TACTILE ═════════
   CE QUI ETAIT ECRIT ICI : min-height:44px. C'etait la cible tactile du §15, reservee par la RANGEE parce que
   les boutons la portaient dans leur propre hauteur. Depuis le point 1, ils ne font plus que 32 px visibles
   et tiennent leurs 44 px par un rectangle invisible : la rangee n'a plus a reserver 12 px de vide. Elle
   epouse donc ses boutons.
   🔴 ET C'EST CE QUI PERMET A « Plein ecran » D'ETRE SUR LA MEME LIGNE DES DEUX COTES. Mesure a 1000 px : les
   filtres de gauche se replient sur deux lignes, « Plein ecran » tombe sur la seconde (363 px) ; a droite, ou
   il est seul, il restait centre dans une rangee etiree a la meme hauteur (341 px) — 22 px d'ecart.
   align-content:flex-end cale les lignes EN BAS : le bouton solitaire de droite rejoint la derniere ligne de
   gauche, a tout moment. Sans slack dans la rangee, « en bas » et « au centre » sont la meme chose quand il
   n'y a qu'une ligne — rien ne bouge sur large.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-tete-partage-outils{display:flex;flex-wrap:wrap;align-items:center;align-content:flex-end;gap:12px 6px;
  min-height:32px}
/* ══ 🔴🔴 LOT FILTRES-EVENEMENTS-NEW, POINT 2 — LES DEUX BOUTONS DE TRI, A COTE DU COMPTEUR ═══════════════════
   ARNO : « DEUX BOUTONS DE TRI en haut de la colonne et de l'ecran Evenements, a cote du compteur : “New” et
   “Urgent”. Un seul actif a la fois. » La RANGEE reste ici ; le DESSIN des deux boutons, non.
   ══ 🔴🔴 LOT HARMONIE-BOUTONS-ET-TROMBONE, POINT 2a — LE DESSIN EST PARTI DANS BoutonPilule ══════════════════
   CE QUI ETAIT ECRIT ICI : .gst-tri (44 px, texte estompe sur fond de page, GRAS, 0.76rem), son survol, son
   focus, .gst-tri--actif (fond field), et les deux tons .gst-tri--new (bleu pale) et .gst-tri--urgent
   (rouge tamise) qui ne peignaient QUE l'actif.
   ARNO : « boutons “New” et “Urgent” → exactement ce format (actif = fond sombre comme “Tous”, inactif =
   blanc). Le bleu clair actuel de “New” disparait au profit de ce format. » Les deux boutons portent donc
   .gpil, injecte plus haut dans cette meme feuille. AUCUN bouton retire, aucun mot change, aucun geste
   touche : seul leur dessin rejoint celui de « Tous ».
   ⚠️ 44 px DE CIBLE TACTILE : l'exigence §15 est tenue par .gpil, qui l'a reprise de ces deux boutons-ci.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-tris{display:inline-flex;flex-wrap:wrap;align-items:center;gap:12px 4px;margin-left:.5rem}
/* « Plein ecran » ferme la rangee, a droite, dans les DEUX colonnes. */
/* ══ 🔴🔴 LOT BOUTONS-PLATS-ET-SYMETRIE-PANNEAUX, POINT 1 — IL PREND LA HAUTEUR VISIBLE DES AUTRES ═══════════
   ARNO : « Le bouton “Plein ecran” des deux panneaux prend la meme hauteur visible (32 px) pour que la 2e
   ligne soit homogene. » Il faisait 44 px pleins (.gst-btn), a cote de boutons qui n'en font plus que 32.
   🔴 ET IL GARDE SA CIBLE TACTILE, par le MEME moyen que les pilules : un rectangle transparent de 44 px.
   Perdre 12 px de zone cliquable sur le seul bouton qui change d'ecran aurait ete le pire endroit ou le faire.
   ⚠️ LA REGLE EST SCOPEE A LA RANGEE DE L'EN-TETE : .gst-btn sert a des dizaines de boutons ailleurs dans le
   module, et la demande ne parle que de ces deux-la.
   ⚠️ 8 px DE RAYON, comme les pilules : c'est le chiffre qu'Arno ecrit, et .gst-btn arrondissait a 9,6.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
/* ⚠️ LA MARGE INTERIEURE VERTICALE PASSE A .25rem, L'HORIZONTALE NE BOUGE PAS (1rem, de .gst-btn) : mesure a
   l'ecran, min-height:32px seul laissait le bouton a 33,2 px, parce qu'un minimum ne RABAISSE rien — ses
   8,8 px de marge haute et basse, sa ligne de texte et son liseret le portaient deja au-dessus. Arno demande
   32 px visibles et « marges interieures horizontales conservees » : c'est exactement ce que fait cette ligne. */
.gst-tete-partage-outils .gst-plein{margin-left:auto;position:relative;min-height:32px;border-radius:8px;
  padding-top:.25rem;padding-bottom:.25rem}
.gst-tete-partage-outils .gst-plein::after{content:"";position:absolute;left:0;right:0;top:50%;height:44px;
  transform:translateY(-50%)}
/* Le corps et le pied : memes marges, meme hauteur de pied. */
/* ══ 🔴🔴 LOT BOUTONS-PLATS-ET-SYMETRIE-PANNEAUX, POINT 2 — LE SEPARATEUR, UNE SEULE FOIS, POUR LES DEUX ═════
   ARNO : « Separateur sous l'en-tete : meme epaisseur, meme position des deux cotes. Le PREMIER mail de la
   boite de reception et la PREMIERE capsule d'evenement commencent exactement a la meme hauteur. »
   🔴 CE QUI CLOCHAIT, MESURE : le filet existait A GAUCHE SEULEMENT — il etait porte par .brc-liste
   (border-top), dans la feuille de la boite de reception. La colonne des evenements n'en avait aucun, et ses
   cartes commencaient donc 1 px plus haut : 342 a gauche contre 341 a droite.
   🔴 IL EST DONC PORTE PAR LE CORPS LUI-MEME, le conteneur que les DEUX colonnes partagent. Meme epaisseur et
   meme position ne sont plus une coincidence a verifier : c'est la meme declaration, une seule fois, et le
   jour ou elle change elle change des deux cotes.
   ⚠️ RIEN N'EST RETIRE A GAUCHE : le filet de .brc-liste est remplace par celui-ci, a la meme place (le haut
   de la liste EST le haut du corps), de la meme epaisseur et du meme jeton. L'oeil ne voit aucune difference
   a gauche ; la droite, elle, gagne le filet qui lui manquait.
   ⚠️ ET IL NE DEFILE PAS AVEC LA LISTE : pose sur le conteneur a defilement, il reste colle sous l'en-tete —
   ce qu'un filet pose sur la liste ne faisait pas.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-corps-partage{min-width:0;border-top:1px solid var(--color-svv-line)}
/* ⚠️ 48 px ET NON 44 : un bouton de 44 px pose dans une rangee alignee au centre occupe 48 px avec son liset.
   Mesure a l'ecran : le pied de gauche faisait 48 et celui de droite 44, et les deux colonnes se terminaient a
   4 px l'une de l'autre. On fixe donc la MEME hauteur des deux cotes plutot que de la laisser au contenu. */
.gst-pied-partage{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;min-height:48px;margin-top:8px}

/* ══════════════════════════════════════════════════════════════════════════════════════════════════════════
   🔴🔴 LOT BOUTONS-PLATS-ET-SYMETRIE-PANNEAUX, POINT 2 — LES QUATRE RANGEES SONT CELLES DE LA GRILLE
   ══════════════════════════════════════════════════════════════════════════════════════════════════════════

   ARNO : « Ligne 1 : titre + compteur(s) a la meme hauteur des deux cotes. Ligne 2 : boutons-filtres a gauche,
   “Plein ecran” a droite, sur exactement la meme ligne horizontale des deux cotes. […] ecart 0 px attendu […]
   en plein ecran de fenetre comme EN LARGEUR REDUITE. »

   ══ 🔴🔴 CE QUI CLOCHAIT, ET POURQUOI « MEME HAUTEUR MINIMALE » NE SUFFISAIT PAS ═══════════════════════════

   Chaque colonne empilait ses quatre rangees POUR ELLE-MEME, en flex. A 1512 px cela tombait juste, parce que
   les deux titres tenaient sur une ligne et les deux rangees d'outils aussi. MESURE A 1000 px : le titre de
   gauche — « Boite de reception » + l'adresse + « 17087 mails recus » + le bouton rond — passait a DEUX
   lignes (60,5 px contre 30), ses outils aussi (76 contre 44), et les deux listes commencaient a 404 et 342.
   62 px d'ecart. Un min-height est un PLANCHER : il ne peut pas faire descendre la colonne d'en face.

   🔴 LES DEUX COLONNES PARTAGENT DONC LES MEMES LIGNES DE GRILLE (subgrid), au lieu de se ressembler par
   accident. La hauteur de chaque rangee est celle du plus grand des deux cotes, quelle que soit la largeur et
   quel que soit le contenu du jour : titre contre titre, outils contre outils, corps contre corps, pied
   contre pied. Il n'y a plus rien a « verifier » — l'alignement est ce que la grille EST.

   ⚠️ LA CHAINE DOIT ETRE COMPLETE : la colonne de gauche delegue son contenu a BoiteReception, dont le
   .brc s'intercale entre la colonne et ses rangees. Il est donc subgrid lui aussi, sinon la gauche
   empilerait ses rangees dans UNE seule ligne de la grille et tout l'etage s'ecroulerait. Idem pour
   .gst-tete-partage, qui porte les deux rangees d'en-tete a lui seul.

   ⚠️ LES ECARTS DE RANGEE REDEVIENNENT DES MARGES : en subgrid, l'espace entre deux rangees vient du
   row-gap du PARENT, qui vaut 24 px ici (l'ecart entre les deux colonnes) et ruinerait l'en-tete. On le met
   donc a zero SUR LARGE, et les deux respirations d'avant sont rendues par des marges — 0,4 rem sous le
   titre, 0,5 rem sous l'en-tete : exactement les valeurs que .gst-tete-partage portait en gap et en
   margin. En dessous de 901 px, les colonnes s'empilent et le row-gap de 24 px reprend son office.

   ⚠️ RIEN N'EST RETIRE NI MASQUE : aucune rangee ne disparait, aucune ne se rogne. Une rangee plus courte que
   sa voisine est simplement ETIREE — c'est de l'espace vide, pas du contenu coupe.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
@media (min-width:901px){
  /* Les deux colonnes font la meme hauteur : c'est la grille qui l'impose, pas leur contenu. */
  .gst-deux{align-items:stretch;row-gap:0;grid-template-rows:auto auto 1fr auto}
  .gst-deux > .gst-col{grid-row:1 / span 4;display:grid;grid-template-rows:subgrid;min-height:0}
  /* La colonne de gauche delegue son contenu a BoiteReception : il relaie les memes rangees. */
  .gst-deux > .gst-col > .brc{grid-row:1 / span 4;display:grid;grid-template-rows:subgrid;min-height:0;gap:0}
  /* ① L'EN-TETE OCCUPE LES DEUX PREMIERES RANGEES, et les relaie a son tour. */
  .gst-deux .gst-tete-partage{grid-row:1 / span 2;display:grid;grid-template-rows:subgrid;gap:0;margin:0}
  .gst-deux .gst-tete-partage-titre{margin-bottom:.4rem}
  /* ② LA HAUTEUR VISIBLE COMMUNE. max() donne un plancher : sur un ecran bas, la liste reste utilisable. */
  .gst-deux .gst-corps-partage{min-height:0;height:max(22rem,52vh);overflow-y:auto;margin-top:.5rem}
  /* ③ LE PIED EST SA PROPRE RANGEE, la derniere : il n'a plus besoin d'etre pousse en bas. */
  .gst-deux .gst-pied-partage{margin-top:8px}
}

/* ══ ① LE MEME RYTHME DE LIGNE DANS LES DEUX LISTES ════════════════════════════════════════════════════════════

   Meme hauteur MINIMALE, memes marges internes, meme separateur : une ligne de mail et une carte d'evenement se
   lisent desormais sur la meme trame. Mesure avant : 106 px a gauche contre 88 a 116 a droite, avec des cartes
   detachees (bordure + coins arrondis + fond) face a des lignes separees par un filet.

   ⚠️ C'EST UN MINIMUM, PAS UN PLAFOND, et c'est delibere. Une carte d'evenement qui porte une pastille « attend
   une reponse » depasse les 106 px ; la rogner reviendrait a MASQUER du contenu, ce qu'Arno interdit dans la
   meme phrase qu'il demande l'harmonie (« aucune fonction retiree ni masquee »). Entre un pixel identique et un
   contenu entier, c'est le contenu qui gagne — et la trame commune suffit a ce que les deux colonnes se
   repondent.

   ⚠️ CE BLOC NE VAUT QUE DANS .gst-deux : en plein ecran, la liste des evenements garde ses cartes detachees. */
.gst-deux .brc-li,
.gst-deux .gst-item{min-height:var(--gst-ligne,106px)}
.gst-deux .gst-liste{gap:0}
.gst-deux .gst-item{border-radius:0;border:0;border-bottom:1px solid var(--color-svv-line);
  background:transparent;padding:8px 4px}
/* Les cartes en plein écran : deux de front quand la largeur le permet, une seule sinon. Aucune fonction n'y change.
   Point de rupture en max-width, comme tout le reste de cette feuille : c'est la convention du fichier, et elle évite
   qu'une largeur minimale en dur se glisse dans une règle. */
/* ══ 🔴🔴 LOT EVENEMENTS-CARTES-PLEINES, POINT 2 — TOUTES LES CARTES ONT LA MEME LARGEUR ══════════════════════
   ARNO (07/10/2026) : « Toutes les cartes d'une meme liste ont la meme largeur : toute la largeur de leur colonne
   ou zone, quelle que soit la longueur de leur titre. Aujourd'hui la carte _TEST est plus etroite que l'autre. »

   ═══ CE QUI SE PASSAIT, MESURE A L'ECRAN LE 07/10/2026 ═══════════════════════════════════════════════════════
   Sur le plein ecran Evenements (liste de 1232 px), les deux cartes faisaient 961 px et 552 px — chacune a la
   largeur de son titre. La cause tient en deux regles qui se marchent dessus :
     · .gst-cartes-larges posait display:grid (deux cartes de front) ET align-items:start ;
     · .gst-liste, DECLAREE PLUS BAS dans cette meme feuille, repose display:flex — donc la grille n'a JAMAIS
       pris, depuis le jour ou elle a ete ecrite.
   Il restait de la grille son SEUL effet valable en flex : align-items:start, qui en colonne veut dire « chaque
   carte prend la largeur de son contenu ». D'ou deux cartes de largeurs differentes.

   🔴 ON NE RESSUSCITE PAS LA GRILLE, et c'est un choix qu'il faut dire : deux cartes de front donneraient des
   cartes DEUX FOIS PLUS ETROITES, c'est-a-dire l'inverse de ce qu'Arno demande (« toute la largeur de leur
   colonne »). La regle garde donc son nom et son role d'ancrage, mais cesse de poser un alignement qui ne la
   concernait plus.

   🔴 ET LA LISTE ETIRE SES CARTES EXPLICITEMENT : align-items:stretch est le defaut de flex, mais l'ecrire ici
   est ce qui empeche une regle voisine de le reprendre en douce — c'est exactement ce qui vient d'arriver.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-cartes-larges{gap:8px}
@media (max-width:900px){.gst-deux{grid-template-columns:1fr}}
.gst-col{min-width:0}  /* sans ça, une grille laisse un enfant déborder de sa colonne */
/* LOT ERGO-BOITE-4 — flex-wrap : la mention « courrier automatique » vit maintenant sur cette ligne, poussée à
   droite. Sur un écran étroit elle doit pouvoir descendre sous le titre plutôt que l'écraser.
   ⚠️ AUCUN ACCENT GRAVE ICI : littéral gabarit. */
.gst-titre{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;font-size:15px;font-weight:700;color:var(--color-svv-ink);margin:0 0 .5rem}
.gst-compte{display:inline-block;background:var(--color-svv-field);color:var(--color-svv-muted);font-size:12px;font-weight:700;border-radius:999px;padding:2px 9px}
/* (Arno, 02/12/2026) Événements ouverts depuis la colonne de la boîte : le titre et son compteur en tête de l'écran */
.gst-ev-titre-colonne{display:flex;flex-direction:column;gap:2px}
.gst-ev-titre-h2{margin:0;font-size:1.05rem;font-weight:700;color:var(--color-svv-ink)}
.gst-bandeau{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.75rem;background:var(--color-svv-field);border:1px solid var(--color-svv-line);border-radius:10px;padding:10px 12px;margin:0 0 1rem;font-size:.85rem;color:var(--color-svv-ink);line-height:1.45}
.gst-btn{width:auto;flex-shrink:0;min-height:44px;padding:.55rem 1rem;font-size:.85rem;border-radius:.6rem}
.gst-actions{display:flex;flex-wrap:wrap;gap:.5rem;flex-shrink:0}
/* Arno (16/11/2026, lot B) : au telephone, les boutons passent a la ligne au lieu de deborder (rien de retire) */
@media (max-width:600px){.gst-actions{flex-shrink:1;min-width:0;max-width:100%}}
/* ── LOT 5-VEILLE — l'état de la relève AUTOMATIQUE ──
   Une seule colonne, qui se replie naturellement à 390 px ; le texte porte l'information À LUI SEUL, la bordure et la
   couleur ne font que le redire (une information tenue par la seule couleur n'existe pas pour qui ne la distingue pas). */
/* LOT RATTACHEMENT-2 — le bouton d'entrée de l'historique, sur une carte dépliée. */
.gst-histo{align-self:flex-start;margin:.2rem 0 .4rem}
.gst-veille{display:flex;flex-direction:column;gap:.2rem;font-size:.82rem;line-height:1.45;margin:-.4rem 0 1rem;
  padding:8px 12px;border-radius:10px;border:1px solid var(--color-svv-line);background:var(--color-svv-surface);
  color:var(--color-svv-muted);overflow-wrap:anywhere}
.gst-veille--alerte{border-color:var(--color-svv-red);color:var(--color-svv-ink);font-weight:600}
.gst-veille-texte{color:inherit}
/* L'aide est le GESTE à faire : toujours visible, jamais repliée derrière un survol — il n'y a pas de survol sur un téléphone. */
.gst-veille-aide{font-weight:400;color:var(--color-svv-muted)}
/* LOT COPIE-SURV — l'aide de l'alerte de copie porte une COMMANDE à recopier : elle doit rester lisible et
   sélectionnable au doigt, et casser proprement sur un téléphone plutôt que déborder. */
.gst-veille-commande{font-size:.78rem;overflow-wrap:anywhere;user-select:all}
/* AUCUNE animation, AUCUNE transition, et pas davantage de clignotement : une alerte qui bouge attire l'œil une fois
   puis fatigue. La préférence "mouvement réduit" n'a donc rien à neutraliser ici — c'est la façon la plus sûre de la
   respecter. (Pas d'accent grave dans ce commentaire : il est DANS un littéral gabarit, qu'il terminerait.) */
/* Compte rendu de passe : le TON est porté par un mot dans le texte autant que par la couleur (jamais la couleur seule). */
.gst-compte-rendu{font-size:.85rem;line-height:1.5;margin:0 0 1rem;padding:10px 12px;border-radius:10px;border:1px solid var(--color-svv-line);background:var(--color-svv-surface);color:var(--color-svv-ink)}
.gst-ton-erreur{border-color:var(--color-svv-red);color:var(--color-svv-red);font-weight:600}
.gst-ton-info{color:var(--color-svv-muted)}
.gst-info,.gst-vide,.gst-tronc{font-size:.85rem;color:var(--color-svv-muted);line-height:1.5;margin:0 0 .5rem}
.gst-vide{background:var(--color-svv-surface);border:1px dashed var(--color-svv-line-strong);border-radius:10px;padding:14px 16px}
.gst-erreur{font-size:.9rem;font-weight:600;color:var(--color-svv-red);margin:0 0 .6rem}
/* ══ 🔴🔴 LOT EVENEMENTS-TABLEAU-DE-BORD — LE BANDEAU DU FILTRE OUVERT PAR UN CHIFFRE ════════════════════════
   Meme dessin que le repere « Non lus uniquement ✕ » de la boite (lot FILTRE-NON-LUS-BLOQUANT) : un filtre se
   voit et se quitte de la meme facon dans tout le module, sinon chaque ecran apprend le sien.
   ⚠️ 44 px DE CIBLE TACTILE POUR LE ✕ (exigence §15), tenus par un rectangle invisible.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-filtre-ev{display:flex;align-items:center;gap:.4rem;margin:0 0 8px;padding:4px 10px;
  border:1px solid var(--color-svv-amber-soft);border-radius:8px;background:var(--color-svv-amber-soft);
  color:var(--color-svv-amber);font-size:.78rem;font-weight:700}
.gst-filtre-ev-sortie{position:relative;display:inline-flex;align-items:center;justify-content:center;
  min-width:24px;min-height:24px;padding:0;font:inherit;font-size:.9rem;line-height:1;cursor:pointer;
  color:inherit;background:transparent;border:0;border-radius:6px}
.gst-filtre-ev-sortie::after{content:"";position:absolute;left:50%;top:50%;width:44px;height:44px;
  transform:translate(-50%,-50%)}
.gst-filtre-ev-sortie:hover:not(:disabled){background:var(--color-svv-field)}
.gst-filtre-ev-sortie:not(:disabled):focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.gst-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;align-items:stretch;gap:8px}
/* Cible tactile confortable ; tout casse en fin de ligne → jamais de débordement horizontal, même sur un objet sans espace. */
.gst-item{min-height:44px;background:var(--color-svv-surface);border:1px solid var(--color-svv-line);border-radius:10px;padding:10px 12px;overflow-wrap:anywhere}
.gst-item-haut{display:flex;flex-wrap:wrap;align-items:baseline;gap:.5rem}
.gst-item-bas{display:flex;flex-wrap:wrap;align-items:baseline;gap:.35rem;font-size:.8rem;color:var(--color-svv-muted);margin-top:4px}
.gst-objet-bouton{background:none;border:0;padding:0;margin:0;text-align:left;cursor:pointer;color:inherit;font:inherit;font-weight:inherit;min-height:44px;text-decoration:underline;text-underline-offset:3px}
.gst-objet-bouton:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.gst-objet{font-weight:700;font-size:.92rem;color:var(--color-svv-ink);line-height:1.35}
.gst-qui{font-weight:600;color:var(--color-svv-ink)}
.gst-ref{font-variant-numeric:tabular-nums;font-weight:600;color:var(--color-svv-ink)}
.gst-sep{color:var(--color-svv-line-strong)}
/* L'attente est dite par un MOT, jamais par la seule couleur (lisible en niveaux de gris et aux daltoniens). */
.gst-attend{flex-shrink:0;font-size:11px;font-weight:700;letter-spacing:.02em;color:var(--color-svv-red);border:1px solid var(--color-svv-red);border-radius:999px;padding:2px 8px}
/* PANNEAU d'affectation, ouvert sous la ligne. */
.gst-panneau{margin-top:10px;padding:12px;background:var(--color-svv-field);border:1px solid var(--color-svv-line);border-radius:10px;display:flex;flex-direction:column;gap:10px}
/* Sur QUOI on agit, rappelé dans le panneau : la liste bouge sous l'écran, pas la mémoire de celui qui clique. */
.gst-panneau-titre{margin:0;font-size:.8rem;color:var(--color-svv-muted);line-height:1.4}
.gst-voies{display:flex;flex-wrap:wrap;gap:.5rem}
.gst-voie{min-height:44px;padding:.5rem .9rem;font-size:.85rem;font-weight:600;border-radius:.6rem;border:1px solid var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-ink);cursor:pointer}
.gst-voie--active{border-color:var(--color-svv-red);color:var(--color-svv-red)}
.gst-voie:disabled{opacity:.5;cursor:not-allowed}
.gst-champs{display:flex;flex-direction:column;gap:10px}
.gst-champ{display:flex;flex-direction:column;gap:4px}
/* 16px minimum : en dessous, les navigateurs mobiles zooment à la mise au point du champ. */
.gst-saisie{min-height:44px;width:100%;box-sizing:border-box;padding:.5rem .7rem;font-size:16px;--svv-champ-taille:16px;border:1px solid var(--color-svv-line-strong);border-radius:.6rem;background:var(--color-svv-surface);color:var(--color-svv-ink)}
.gst-note{margin:0;font-size:.78rem;line-height:1.4;color:var(--color-svv-muted)}
/* ── LOT 4c : LA CARTE VIVANTE ─────────────────────────────────────────────────────────────────────────────────── */
/* La ligne de titre d'un bloc repliable est un vrai bouton : on la laisse occuper toute la largeur et respirer. */
.gst-repli{align-items:flex-start;padding:.6rem .7rem}
.gst-carte-titre{display:flex;flex-wrap:wrap;align-items:baseline;gap:.5rem;min-width:0}
/* ══ 🔴🔴 LOT VIGNETTE-EVENEMENT, POINT 2 — LA VIGNETTE : LE TEXTE A GAUCHE, LA MINIATURE A DROITE ════════════
   Arno : « Ajoute A DROITE de la vignette une miniature de la DERNIERE carte d'etape de sa frise […] Le titre se
   coupe proprement avec “…” pour laisser la place. »
   🔴 LE TEXTE PREND CE QUI RESTE (flex:1 1 auto + min-width:0, sans quoi un enfant en flex refuse de retrecir
   sous sa largeur de contenu) ; la miniature ne se laisse PAS ecraser (flex-shrink:0). L'inverse l'aurait
   reduite a un trait sur les titres longs — c'est-a-dire la ou l'on a le plus besoin de savoir ou en est le
   dossier. */
.gst-carte-titre--avec-etape{flex-wrap:nowrap;align-items:flex-start;gap:.6rem}
.gst-carte-texte{display:flex;flex-direction:column;gap:2px;flex:1 1 auto;min-width:0}
/* ⚠️ LA COUPURE GARDE LE TITRE ENTIER DANS SON ATTRIBUT « title » (balisage) : une coupure qui perd
   l'information serait un titre faux. */
/* ══ 🔴🔴 LOT EVENEMENTS-CARTES-PLEINES, POINT 2 — LE TITRE NE SE COUPE PLUS ══════════════════════════════════
   ARNO : « Plus aucun texte coupe par "…" dans la carte : le titre complet […]. Les textes longs passent a la
   ligne au lieu d'etre tronques, et la carte grandit en hauteur. »

   ⚠️ CETTE REGLE DISAIT L'INVERSE (overflow:hidden + text-overflow:ellipsis + white-space:nowrap), et c'etait la
   demande du lot VIGNETTE-EVENEMENT : « Le titre se coupe proprement avec "…" pour laisser la place [a la
   miniature]. » La place est toujours laissee — la colonne de droite garde ses 132 px fixes —, mais c'est
   desormais la HAUTEUR qui absorbe les titres longs, et non plus l'information qu'on jette.

   🔴 overflow-wrap:anywhere EST NECESSAIRE, ET PAS SEULEMENT word-break : une reference sans espace (un objet de
   mail recopie d'un systeme) ne se couperait nulle part et deborderait de la carte. La classe est renommee
   --entier plutot que --coupe : un nom qui dit le contraire de sa regle est un piege pour qui la relira.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-objet--entier{display:block;white-space:normal;overflow-wrap:anywhere}

/* ══ LA MINIATURE — meme dessin qu'un carre de la frise, en reduit ══
   ⚠️ PREFIXE « gst-mini- » ET NON « fav- » : la feuille de la frise n'est pas injectee sur l'ecran partage, et deux
   composants ne partagent JAMAIS un prefixe de classe (leçon du lot FRISES-REPARATION — il n'y a pas de portee
   en CSS). */
/* ══ LOT CARTE-EVENEMENT-EPUREE, POINT 3 — LA COLONNE DE DROITE : la miniature, et la capsule Monga dessous ══
   Arno : « afficher la capsule verte Monga JUSTE EN DESSOUS de la vignette de droite ». La colonne a la LARGEUR
   DE LA MINIATURE (132 px) et ne s'etire pas : c'est le texte de gauche qui prend la place restante, comme avant.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-carte-droite{flex:0 0 auto;display:flex;flex-direction:column;align-items:stretch;gap:3px;width:132px}
.gst-mini{flex:0 0 auto;box-sizing:border-box;width:132px;min-height:46px;padding:4px 6px;
  display:flex;flex-direction:column;gap:1px;position:relative;
  border-radius:8px;border:2px solid var(--color-svv-green);background:var(--color-svv-field)}
/* 🔴 AMBRE QUAND L'ETAPE EST « A CONFIRMER » — la meme regle que la frise, et le MOT est ecrit en dessous. */
/* LOT GESTION-VALIDATION-MONGA : une etape en attente de validation est ROUGE (plus l'ambre), comme son carre de la frise. */
.gst-mini--doute{border-color:var(--color-svv-red)}
.gst-mini-titre{font-size:.72rem;font-weight:700;line-height:1.15;color:var(--color-svv-ink);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gst-mini-picto{color:var(--color-svv-red)}
.gst-mini-date{font-size:.68rem;color:var(--color-svv-muted)}
.gst-mini-doute{font-size:.64rem;font-style:italic;color:var(--color-svv-red)}
.gst-sr-only{position:absolute;top:0;left:0;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;
  clip-path:inset(50%);white-space:nowrap;border:0}

/* ══ 🔴🔴 LOT EVENEMENT-MINIMALISTE, POINT 1 — LA VIGNETTE « MONGA » ══════════════════════════════════════════
   Arno : « une vignette “MONGA” bien visible, fond vert, texte blanc, avec la reference au survol ». La MEME
   que sur la fiche du bien (.evb-monga), au meme dessin.
   ⚠️ LE JETON DE TEXTE EST --color-svv-bg, ET NON UN BLANC EN DUR : en theme Sombre, « blanc » est le fond de
   la page, et c'est lui qui donne le contraste contre le vert. */
.gst-monga-vignette{display:inline-block;margin-left:.35rem;padding:1px 7px;border-radius:999px;
  font-size:.68rem;font-weight:700;letter-spacing:.04em;white-space:nowrap;
  color:var(--color-svv-bg);background:var(--color-svv-green)}
/* ══ LOT CARTE-EVENEMENT-EPUREE, POINT 3 — LA MEME CAPSULE, SOUS LA MINIATURE ══
   Meme dessin (fond vert, texte blanc) : seule sa POSE change. Elle porte en plus la derniere etape Monga, qui
   est un texte et non un sigle — elle passe donc a la ligne plutot que de deborder de sa colonne de 132 px.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-monga-vignette--sous{display:block;margin-left:0;white-space:normal;line-height:1.25;
  text-align:center;letter-spacing:.02em}

/* ══ 🔴🔴 LOT EVENEMENT-MINIMALISTE, POINT 2 — LES LIGNES COURTES DE LA VIGNETTE ══════════════════════════════
   Arno : « ajoute, sur des lignes COURTES ». Chacune tient sur une ligne et se coupe proprement — la vignette
   vit dans une colonne etroite, et un retour a la ligne par adresse la ferait grandir du double.
   ⚠️ « min-width:0 » EST NECESSAIRE sur le parent (.gst-carte-texte, deja pose) : sans lui, un enfant en flex
   refuse de retrecir sous la largeur de son contenu, et la coupure ne se declenche jamais. */
/* ══ 🔴🔴 LOT EVENEMENTS-CARTES-PLEINES, POINT 2 — LES LIGNES DU DOSSIER NON PLUS ════════════════════════════
   ARNO : « la ligne "Proprietaire : … · Demande par …" complete, l'adresse complete ».
   ⚠️ ELLES SE COUPAIENT, et c'etait la demande du lot EVENEMENT-MINIMALISTE (« sur des lignes COURTES »). Elles
   restent courtes quand elles le peuvent ; quand elles ne le peuvent pas, elles passent a la ligne au lieu de
   perdre la fin — un nom de proprietaire tronque ne sert a rien.
   ⚠️ LA REGLE D'ECRAN ETROIT QUI VIVAIT PLUS BAS DISPARAIT AVEC LA TRONCATURE : elle ne faisait que retablir ce
   qui est desormais le comportement de base, a toutes les largeurs. */
/* ══ 🔴🔴 LOT FILTRES-EVENEMENTS-NEW, POINT 1 — LA PASTILLE « NEW », PRES DU TITRE ════════════════════════════
   ARNO : « Pastille “New” discrete, d'une couleur tamisee du theme, pres du titre de la carte. Lisible en Clair
   et en Sombre. »
   🔴 LA FAMILLE BLEUE, ET NON LE ROUGE : le rouge est la couleur d'ATTENTION du depot (la mise a jour Monga, le
   lisere de selection, les refus). « New » n'est pas une alerte — c'est un fait, et il doit se distinguer des
   trois tons d'urgence qui vivent a dix pixels de la, sur la capsule. Le bleu tamise ne dit rien d'autre que
   « c'est arrive depuis ».
   ⚠️ UNE PAIRE DE JETONS DU THEME, qui porte sa variante Sombre : aucune couleur en dur, donc la pastille suit
   les trois themes sans rien dire d'eux.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-neuf{display:inline-block;margin-left:.4rem;padding:1px 7px;border-radius:999px;vertical-align:middle;
  font-size:.64rem;font-weight:700;letter-spacing:.04em;line-height:1.5;
  background:var(--color-svv-blue-soft);color:var(--color-svv-blue)}
.gst-carte-ligne{display:block;font-size:.74rem;line-height:1.3;color:var(--color-svv-muted);
  white-space:normal;overflow-wrap:anywhere}
.gst-carte-ligne--adresse{color:var(--color-svv-ink)}
/* ══ 🔴🔴 LOT CAPSULE-TYPE-EVENEMENT, POINT 1 — LA CAPSULE DU TYPE, SOUS LA VIGNETTE ══════════════════════════
   ARNO : « une capsule qui affiche le type, placee JUSTE EN DESSOUS de la vignette d'etape de droite. Meme
   largeur exacte que cette vignette, alignee dessus, petit ecart vertical. […] l'ordre est : vignette d'etape →
   capsule de type → capsule Monga. Toutes a la meme largeur. »

   🔴 LA LARGEUR N'EST PAS RECRITE : la colonne .gst-carte-droite est en align-items:stretch, donc chacune de ses
   filles prend ses 132 px — et ses 100 % sur ecran etroit, ou la colonne s'elargit. Reposer « width:132px » ici
   aurait fait une troisieme valeur a tenir, et c'est elle qui aurait fini par diverger.
   🔴 L'ECART VERTICAL VIENT DU « gap:3px » DE LA COLONNE, deja pose pour la capsule Monga : le meme ecart entre
   les trois, sans marge ajoutee a l'une d'elles.
   🔴 L'ORDRE VIENT DU DOM, et de rien d'autre : vignette, puis type, puis Monga.

   ⚠️ CE QUI REMPLACE .gst-carte-type (retire avec ce lot) : le type ne vit plus dans la colonne de texte de
   gauche, ou il n'etait qu'un mot en gras. Il est DEPLACE, pas supprime — et il est desormais la meme quand il
   manque.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-type-capsule{display:block;box-sizing:border-box;padding:3px 7px;border-radius:999px;
  font-size:.68rem;font-weight:700;letter-spacing:.02em;line-height:1.25;text-align:center;
  overflow:hidden;text-overflow:ellipsis}
/* ══ LES SEPT TONS TAMISES — fond pale + texte fonce, sur le modele de l'entree active du menu de gauche ══
   Chacun est une PAIRE DE JETONS du theme, qui porte sa variante Sombre : la capsule suit donc les trois themes
   sans qu'une seule couleur soit ecrite ici. Le ton d'un type est calcule par tonDuType, a partir de sa CLE —
   la feuille n'en choisit aucun, elle ne fait que les offrir. */
.gst-type-capsule--vert{background:var(--color-svv-green-soft);color:var(--color-svv-green-ink)}
.gst-type-capsule--rouge{background:var(--color-svv-red-soft);color:var(--color-svv-red-dark)}
.gst-type-capsule--ambre{background:var(--color-svv-amber-soft);color:var(--color-svv-amber)}
.gst-type-capsule--bleu{background:var(--color-svv-blue-soft);color:var(--color-svv-blue)}
.gst-type-capsule--violet{background:var(--color-svv-violet-soft);color:var(--color-svv-violet)}
.gst-type-capsule--sarcelle{background:var(--color-svv-sarcelle-soft);color:var(--color-svv-sarcelle)}
.gst-type-capsule--rose{background:var(--color-svv-rose-soft);color:var(--color-svv-rose)}
/* ══ 🔴🔴 LOT URGENCE-EVENEMENT, POINT 1 — LA COULEUR DIT L'URGENCE, PLUS LE TYPE ═════════════════════════════
   ARNO (08/10/2026) : « La couleur de fond de la capsule de type ne dépend plus du type : elle traduit le degre
   d'urgence de l'evenement. Le texte affiche reste le type (“Travaux”, “Fuite”…). Trois niveaux, en couleurs
   TAMISEES (fond pale + texte fonce, memes familles que les capsules de role de l'Annuaire) : Normal → vert ;
   Intermediaire → orange ; Urgent → rouge. »

   🔴 LES SEPT REGLES CI-DESSUS NE SONT PLUS APPLIQUEES, ET ELLES NE SONT PAS RETIREES. Arno n'a pas demande de
   supprimer le mecanisme de couleur par type (tonDuType) — seulement de cesser de le porter sur cette capsule.
   Elles restent donc, SANS PORTEUR, et le module pur le dit au meme endroit que son calcul. A supprimer d'un mot
   d'Arno, qui a ete prevenu.

   🔴 DEUX AXES, DEUX CLASSES, ET C'EST CE QUI REND LES QUATRE COMBINAISONS JUSTES. Le TEXTE vient du type (ou
   « Type a definir »), le FOND vient de l'urgence (ou du gris). Un evenement peut tres bien porter un niveau sans
   type, ou l'inverse : melanger les deux axes dans une seule classe aurait rendu impossible « Type a definir en
   rouge » — c'est-a-dire le cas le plus interessant, un dossier urgent qu'on n'a pas encore qualifie.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-type-capsule--urg-vert{background:var(--color-svv-green-soft);color:var(--color-svv-green-ink)}
.gst-type-capsule--urg-orange{background:var(--color-svv-orange-soft);color:var(--color-svv-urgence-orange-texte)}
.gst-type-capsule--urg-rouge{background:var(--color-svv-red-soft);color:var(--color-svv-red-dark)}
/* ══ AUCUN NIVEAU ENREGISTRE : GRIS NEUTRE ══
   Arno : « Evenement sans niveau d'urgence enregistre : capsule grise neutre (comme aujourd'hui pour “Type a
   definir”). » C'est mot pour mot le fond et le texte que --vide portait avant ce lot — ils DEMENAGENT ici,
   parce qu'ils disent desormais l'absence de NIVEAU et non l'absence de TYPE.
   ⚠️ NE PAS LIRE « gris = pas urgent ». Ne pas avoir choisi n'est pas avoir choisi « Normal », et c'est pour cela
   qu'un quatrieme etat existe : le vert affirme quelque chose, le gris dit qu'on n'a rien affirme. */
.gst-type-capsule--sans-urgence{background:var(--color-svv-field);color:var(--color-svv-muted)}
/* ══ SANS TYPE : GRIS NEUTRE, ET CA SE CLIQUE ══
   Arno : « Evenement SANS type : la capsule est quand meme la, en gris neutre, avec “Type a definir”. Un clic
   dessus ouvre l'endroit existant ou l'on choisit le type. »
   🔴 ELLE DIT QU'ELLE EST A REMPLIR autrement que par sa couleur : le MOT « Type a definir » l'ecrit, le bord
   est en POINTILLE — le dessin de ce qui reste a faire dans ce module — et le curseur devient une main.

   ⚠️ AUCUNE REGLE DE SURVOL ICI, ET C'EST DELIBERE. L'exigence transverse du module veut que tout selecteur qui
   reagit au survol ait son pendant au clavier (:focus-visible), et le garde de ce fichier le verifie. Or cette
   capsule vit DANS le bouton de titre du repli : elle ne peut pas etre un bouton elle-meme (bouton dans bouton)
   ni prendre le focus sans creer un arret de tabulation faux. Lui donner un effet de survol aurait promis une
   interaction que le clavier ne peut pas atteindre — on ne la promet donc pas. Le chemin clavier existe et ne
   change pas : deplier le dossier, puis « Modifier les informations de l'evenement », ou vit le vrai choix. */
/* 🔴🔴 LOT URGENCE-EVENEMENT, POINT 1 — --vide NE PORTE PLUS DE COULEUR, ET C'EST TOUT CE QUI CHANGE ICI.
   Son fond et son texte gris sont passes a --sans-urgence ci-dessus, parce que le gris dit desormais « aucun
   niveau » et non « aucun type ». Ce qui reste est ce que --vide disait DEJA de propre : le bord POINTILLE —
   le dessin de ce qui reste a faire dans ce module — et la main du curseur. Un evenement URGENT et non qualifie
   garde donc son fond rouge ET son bord pointille : les deux informations tiennent ensemble.
   ⚠️ LA CLASSE GARDE SON NOM : c'est elle que auClic interroge pour savoir qu'on vient de cliquer « Type a
   definir » (closest sur .gst-type-capsule--vide). La renommer aurait casse le raccourci sans qu'aucun type ne
   s'en plaigne. */
.gst-type-capsule--vide{border:1px dashed var(--color-svv-line-strong);cursor:pointer}

/* ══ 🔴🔴 LOT EVENEMENT-MINIMALISTE, POINT 4 — « MIS A JOUR PAR MONGA » PASSE AU ROUGE ════════════════════════
   Arno (07/10/2026) : « Le message “Mis a jour par Monga · <heure>” s'ecrit en ROUGE, et TOUTE la vignette de
   l'evenement est cerclee de rouge (au lieu du lisere vert). Effet discret si “reduire les animations” est
   active. »

   ⚠️ CE QUE C'ETAIT AU LOT PRECEDENT : un lisere VERT. Le vert disait « dans la frise » partout ailleurs dans
   l'application (les cartes d'etape, la vignette MONGA) — il ne pouvait donc pas dire AUSSI « regarde-moi ».
   Le rouge est la couleur d'attention du depot (--color-svv-red), et elle ne sert a rien d'autre ici.

   🔴 LE CERCLE EST UNE OMBRE, PAS UNE BORDURE : une bordure deplacerait la vignette de 3 px en s'allumant, et
   toute la liste sauterait a chaque relecture. L'ombre ne prend aucune place.

   🔴🔴 ET C'EST UNE OMBRE **INTERIEURE**, DEFAUT MESURE A L'ECRAN. Premier jet : une ombre exterieure. Mesure
   sur l'ecran partage — la vignette est collee aux bords de .gst-corps-partage (marges 0 en haut, a gauche, a
   droite), et ce conteneur defile donc porte overflow:auto. Le cercle etait COUPE SUR TROIS COTES : seul le bas
   se voyait. Arno demande que « TOUTE la vignette soit cerclee » ; un cercle coupe sur trois cotes n'est pas un
   cercle. Une ombre « inset » se dessine a l'interieur de la boite : rien ne peut la rogner.

   🔴 « SANS CLIGNOTEMENT AGRESSIF » : le cercle ne DISPARAIT jamais, il respire — la pulsation joue sur le halo
   exterieur, le trait de 2 px reste. 2,4 s par cycle, bien au-dessous des 3 clignotements par seconde que les
   regles d'accessibilite interdisent, et sans aucun changement de couleur.

   ⚠️ L'EFFET NE PORTE JAMAIS L'INFORMATION SEUL : le badge l'ECRIT sur la miniature, et le lecteur d'ecran
   l'entend. Un cercle rouge tout seul ne dit rien a qui ne le voit pas. */
.gst-item--monga{position:relative;border-radius:10px;
  box-shadow:inset 0 0 0 2px var(--color-svv-red),inset 0 0 12px 0 var(--color-svv-red);
  animation:gst-monga-respire 2.4s ease-in-out infinite}
@keyframes gst-monga-respire{
  0%,100%{box-shadow:inset 0 0 0 2px var(--color-svv-red),inset 0 0 12px 0 var(--color-svv-red)}
  50%{box-shadow:inset 0 0 0 2px var(--color-svv-red),inset 0 0 2px 0 var(--color-svv-red)}
}
/* 🔴 « EFFET DISCRET SI “REDUIRE LES ANIMATIONS” EST ACTIVE » (Arno) : le cercle reste, le mouvement s'arrete,
   et le halo exterieur tombe — il ne reste que le trait. On retire le mouvement, jamais l'information. */
@media (prefers-reduced-motion: reduce){
  .gst-item--monga{animation:none;box-shadow:inset 0 0 0 2px var(--color-svv-red)}
}
/* Le badge, sur la miniature. Il porte l'HEURE : l'effet ne survit qu'a une mise a jour recente.
   🔴 EN ROUGE DEPUIS LE LOT EVENEMENT-MINIMALISTE (point 4), comme le cercle : les deux disent la meme chose,
   et deux couleurs pour un seul fait se liraient comme deux faits.
   🔴 DEFAUT MESURE A L'ECRAN : « white-space:nowrap » etait HERITE de la vignette, et le badge se faisait
   couper — « Mis a jour par Monga · 19: », l'heure amputee (135 px de texte pour 116 de place). On le remet
   donc explicitement a « normal » : le badge tient sur deux lignes plutot que de perdre ce qu'il annonce. */
/* LOT GESTION-VALIDATION-MONGA : la mention qui accompagne l'encadre rouge, ecrite en rouge comme lui. */
.gst-mini-a-valider{display:block;margin-top:2px;font-size:.62rem;font-weight:700;line-height:1.2;white-space:normal;
  color:var(--color-svv-red)}
.gst-mini-monga{display:block;margin-top:1px;font-size:.62rem;font-weight:700;line-height:1.2;
  white-space:normal;color:var(--color-svv-red);overflow-wrap:anywhere}
/* ⚠️ ECRAN ETROIT : la miniature passe SOUS le texte plutot que de l'etrangler. Elle reste entiere — c'est
   l'information qu'on vient chercher. */
@media (max-width:600px){
  .gst-carte-titre--avec-etape{flex-wrap:wrap}
  .gst-mini{width:100%}
  /* Sur telephone, la colonne de droite passe sous le texte et prend toute la largeur, comme la miniature. */
  .gst-carte-droite{width:100%}
}
.gst-carte-bas{display:flex;flex-wrap:wrap;align-items:baseline;gap:.35rem;flex-basis:100%;font-size:.8rem;font-weight:400;color:var(--color-svv-muted)}
.gst-corps{display:flex;flex-direction:column;gap:12px;padding:12px 2px 2px}
/* ══ 🔴🔴 LOT URGENCE-EVENEMENT, POINT 5 — LES PARTIES QUE LA CARTE REPLIEE NE DIT PAS ════════════════════════
   Des LIGNES COURTES, et chacune se tait quand elle n'a rien a dire — meme forme et meme raison que les lignes
   du dossier dans la vignette (.gst-carte-ligne). Le ROLE est en gras, les noms derriere.
   ⚠️ overflow-wrap:anywhere : un nom a rallonge passe a la ligne au lieu d'elargir la carte (regle du module
   depuis le lot EVENEMENTS-CARTES-PLEINES — plus aucun texte coupe).
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-parties{display:flex;flex-direction:column;gap:2px;margin:0;min-width:0}
.gst-parties-ligne{display:block;font-size:.78rem;line-height:1.35;color:var(--color-svv-ink);
  overflow-wrap:anywhere}
.gst-parties-role{font-weight:700;color:var(--color-svv-muted)}
/* ══ LOT ACCUEIL-GESTION-ANNUAIRE, POINT 4 — LE GROS BOUTON FAIT PARTIE DE SA CAPSULE ══
   Arno : « aucun vide entre la carte et le bouton, un ecart net avec l'evenement suivant, et il doit se lire
   clairement comme faisant partie de sa capsule ».
   🔴 TROIS REGLES, ET CHACUNE REPARE UNE CHOSE VUE A L'ECRAN : le corps colle a la carte (plus de padding ni de
   gap en haut) ; le bloc du bouton perd son cadre et son fond, qui en faisaient un troisieme objet pose entre
   deux evenements ; et l'ecart se met SOUS le bouton, a l'interieur de la capsule, avant le filet qui separe
   de l'evenement suivant.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral gabarit. */
.gst-corps--partage{padding:0;gap:0;margin-bottom:10px}
.gst-corps--partage .gst-bloc{background:transparent;border:0;border-radius:0;padding:8px 0 0}
.gst-bloc{display:flex;flex-direction:column;gap:8px;background:var(--color-svv-field);border:1px solid var(--color-svv-line);border-radius:10px;padding:10px 12px}
.gst-sous-titre{margin:.25rem 0 0;font-size:13px;font-weight:700;color:var(--color-svv-ink);display:flex;align-items:center;gap:.5rem}
/* LOT MONGA-1, POINT 4 — l'intervention Monga d'une carte : badge, derniere etape, lien, et la PROPOSITION de
   clore. Aucune couleur en dur : rien que les jetons SVAV, donc le theme Sombre marche sans rien dire de lui. */
.gst-monga{margin:.25rem 0 0;padding:6px 10px;border:1px solid var(--color-svv-line-strong);
  border-radius:.5rem;background:var(--color-svv-field);min-width:0}
.gst-monga-tete{margin:0;display:flex;flex-wrap:wrap;align-items:baseline;gap:.5rem;font-size:12px}
.gst-monga-badge{padding:.05rem .45rem;border-radius:999px;font-size:11px;font-weight:700;
  color:var(--color-svv-ink);border:1px solid var(--color-svv-line-strong)}
.gst-monga-etape{font-weight:700;color:var(--color-svv-ink);overflow-wrap:anywhere}
.gst-monga-lien{color:var(--color-svv-red);text-decoration:underline}
.gst-monga-clore{margin:6px 0 0;display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;font-size:12px;
  color:var(--color-svv-ink)}
@media (max-width:420px){ .gst-monga-clore button{width:100%} }
/* Fiche d'une carte : deux colonnes au large, une seule sur mobile — jamais un tableau qui déborde. */
.gst-fiche{display:grid;grid-template-columns:auto 1fr;gap:.35rem .75rem;margin:0;font-size:.85rem}
.gst-fiche dt{font-weight:700;color:var(--color-svv-muted)}
.gst-fiche dd{margin:0;color:var(--color-svv-ink);overflow-wrap:anywhere}
@media (max-width:520px){.gst-fiche{grid-template-columns:1fr;gap:.1rem}.gst-fiche dd{margin-bottom:.4rem}}
/* Une donnée absente est DITE absente — un blanc laisserait croire à un oubli d'affichage. */
.gst-absent{color:var(--color-svv-muted);font-style:italic}
/* ══ 🔴🔴 LOT URGENCE-EVENEMENT, POINT 4 (CORRECTION D'ARNO) — L'EVENEMENT SUR LEQUEL ON ARRIVE ══════════════
   ARNO : « la liste defilee et CENTREE sur l'evenement double-clique, cet evenement mis en evidence (lisere de
   selection) et deplie. »

   🔴 UN LISERE DE SELECTION, ET NON L'EFFET MONGA. --monga crie (il pulse, il a un halo) parce qu'il annonce
   une NOUVELLE que personne n'a demandee. Ici on vient d'arriver volontairement : le lisere ne fait que dire
   « c'est celui-la », une fois, sans bouger. Deux effets qui se ressemblent auraient fini par se lire comme un
   seul fait.
   🔴 UNE OMBRE INTERIEURE, PAS UNE BORDURE : une bordure deplacerait la carte de 2 px en s'allumant, et toute
   la liste sauterait a l'arrivee — exactement ce que --monga a deja tranche quelques regles plus haut.
   🔴 scroll-margin DONNE L'AIR DU CENTRAGE : c'est scrollIntoView(block:center) qui centre, cette marge
   evite seulement qu'un bord colle a l'en-tete quand la carte est plus haute que la fenetre.
   ⚠️ LA COULEUR NE PORTE PAS L'INFORMATION SEULE : la carte visee est DEPLIEE, ce qui la distingue deja des
   autres, et aria-current le dit au lecteur d'ecran.
   ⚠️ AUCUN ACCENT GRAVE ICI : ce commentaire vit DANS un litteral de gabarit. */
.gst-item--vise{box-shadow:inset 0 0 0 2px var(--color-svv-red);scroll-margin:24px 0}
/* 🔴🔴 (Arno, 13/12/2026) un événement enrichi par des collègues (créateur seulement) : un contour ROUGE EXTÉRIEUR de 3 px — la sélection et l'encadré
   « étapes à valider » sont des traits INTÉRIEURS de 2 px : on ne les confond pas ; la phrase rouge sous le titre. */
.gst-item--tiers{outline:3px solid var(--color-svv-red);outline-offset:2px}
.gst-deux .gst-item--tiers{outline-offset:-3px}
/* (18/12/2026) white-space:normal, comme les autres lignes de la carte : sans lui, le libelle repliable (nowrap) coupait la phrase a 390 px ("plus aucun
   texte coupe dans la carte", Arno, 07/10/2026) */
.gst-tiers{display:block;margin-top:4px;color:var(--color-svv-red);font-weight:700;font-size:.8rem;line-height:1.35;white-space:normal;overflow-wrap:anywhere}
/* (Arno, 17/12/2026, 576) en bas de la carte en alerte : "Evenement modifie par un collaborateur", en rouge */
.gst-tiers-alerte{margin:6px 0 0;padding:0 .7rem;color:var(--color-svv-red);font-weight:700;font-size:.8rem;line-height:1.35;overflow-wrap:anywhere}
.gst-item--fil{background:var(--color-svv-field)}
.gst-fil{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
/* Un message : le sens est porté par un MOT (« reçu de » / « nous avons écrit »), la bordure ne fait que l'appuyer. */
.gst-msg{background:var(--color-svv-surface);border:1px solid var(--color-svv-line);border-left:3px solid var(--color-svv-line-strong);border-radius:8px;padding:8px 10px}
.gst-msg--envoye{border-left-color:var(--color-svv-green)}
.gst-msg-haut{display:flex;flex-wrap:wrap;align-items:baseline;gap:.35rem;font-size:.78rem;color:var(--color-svv-muted)}
/* pre-wrap : le texte du mail garde ses paragraphes ; anywhere : une URL à rallonge ne fait pas déborder l'écran. */
.gst-msg-corps{margin:.4rem 0 0;font-size:.85rem;line-height:1.5;color:var(--color-svv-ink);white-space:pre-wrap;overflow-wrap:anywhere}
.gst-etiquette{font-size:11px;font-weight:700;color:var(--color-svv-muted);border:1px solid var(--color-svv-line-strong);border-radius:999px;padding:1px 7px}
.gst-pieces{list-style:none;margin:.5rem 0 0;padding:0;display:flex;flex-direction:column;gap:.3rem}
.gst-piece{display:flex;flex-wrap:wrap;align-items:baseline;gap:.35rem;font-size:.8rem;color:var(--color-svv-muted)}
/* Cible tactile : un lien de pièce jointe se clique au doigt comme un bouton. */
.gst-lien{min-height:44px;display:inline-flex;align-items:center;font-weight:600;color:var(--color-svv-red);text-decoration:underline}
/* ── LOT 4d : LE MENU DISCRET, ET LA RECHERCHE D'ÉVÉNEMENT ─────────────────────────────────────────────────────── */
/* Le menu se pose dans le coin de l'élément, SANS entrer dans le bouton de titre (un bouton dans un bouton n'existe pas). */
.gst-coin{position:absolute;top:6px;right:6px;z-index:2}
/* …et le titre lui réserve sa place, pour qu'aucun texte ne passe sous le menu. */
.gst-repli--avec-menu{padding-right:52px}
.gst-item--fil{position:relative}
.gst-menu{position:relative;display:inline-block}
/* DISCRET AU REPOS, jamais introuvable : le glyphe est pâle, mais la cible fait 44 px et le focus est très visible. */
.gst-menu-bouton{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;padding:0;
  font-size:18px;line-height:1;color:var(--color-svv-muted);background:transparent;border:1px solid transparent;
  border-radius:.5rem;cursor:pointer}
.gst-menu-bouton:hover{color:var(--color-svv-ink);border-color:var(--color-svv-line)}
.gst-menu-bouton:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px;color:var(--color-svv-ink)}
.gst-menu-bouton[aria-expanded="true"]{color:var(--color-svv-ink);border-color:var(--color-svv-line-strong)}
.gst-menu-bouton:disabled{opacity:.4;cursor:not-allowed}
.gst-menu-liste{position:absolute;top:100%;right:0;z-index:5;min-width:min(260px,80vw);display:flex;flex-direction:column;
  /* Pas d'ombre portée : elle exigerait une couleur en dur, et la charte n'en a pas. Une bordure franche suffit à
     détacher le menu du fond, et reste lisible en contraste élevé. */
  background:var(--color-svv-surface);border:2px solid var(--color-svv-line-strong);border-radius:.6rem;overflow:hidden}
.gst-menu-entree{min-height:44px;padding:.6rem .8rem;text-align:left;font-size:.85rem;color:var(--color-svv-ink);
  background:transparent;border:0;border-bottom:1px solid var(--color-svv-line);cursor:pointer}
.gst-menu-entree:last-child{border-bottom:0}
/* LOT 5-FIDÈLE — les séparateurs et les sections de Gmail. Un trait, un titre : on vise sans lire. */
.gst-menu-groupe{border-top:2px solid var(--color-svv-line-strong)}
.gst-menu-section{margin:0;padding:.45rem .8rem .1rem;font-size:.7rem;font-weight:700;letter-spacing:.04em;
  text-transform:uppercase;color:var(--color-svv-muted)}
.gst-menu-entree{display:flex;flex-direction:column;gap:2px}
.gst-menu-aide{font-size:.72rem;line-height:1.35;color:var(--color-svv-muted);white-space:normal}
/* SUR TÉLÉPHONE, le menu est une FEUILLE PLEINE LARGEUR : un menu de 260 px collé à droite déborde de l'écran. */
@media (max-width:599px){
  .gst-menu-liste{position:fixed;left:0;right:0;bottom:0;top:auto;min-width:0;width:100%;max-height:75vh;
    overflow-y:auto;border-radius:.9rem .9rem 0 0;border-width:2px 0 0}
}
.gst-menu-entree:hover,.gst-menu-entree:focus-visible{background:var(--color-svv-field)}
/* Défaire n'est pas dangereux dans ce module : la teinte est SOBRE, jamais un rouge d'alerte qui ferait hésiter. */
.gst-menu-entree--discrete{color:var(--color-svv-muted)}
/* RECHERCHE D'ÉVÉNEMENT — la même partout : file, déplacement d'un échange, déplacement d'un mail. */
.gst-choix{display:flex;flex-direction:column;gap:8px}
.gst-resultats{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;max-height:min(46vh,340px);overflow-y:auto}
.gst-resultat{width:100%;min-height:44px;display:flex;flex-direction:column;gap:2px;padding:.5rem .6rem;text-align:left;
  background:var(--color-svv-surface);border:1px solid var(--color-svv-line);border-radius:.5rem;cursor:pointer}
.gst-resultat:hover,.gst-resultat:focus-visible{border-color:var(--color-svv-line-strong)}
.gst-resultat--choisi{border-color:var(--color-svv-red)}
.gst-resultat--nouveau{font-weight:700;color:var(--color-svv-ink);border-style:dashed}
.gst-resultat-haut{display:flex;flex-wrap:wrap;align-items:baseline;gap:.5rem;justify-content:space-between}
.gst-resultat-bas{display:flex;flex-wrap:wrap;align-items:baseline;gap:.35rem;font-size:.78rem;color:var(--color-svv-muted)}
/* LOT 4d-B2 — LES MAILS PARTIS d'un échange : annoncés, et remis d'un clic. Discret, mais jamais tu. */
.gst-partis{list-style:none;margin:.5rem 0 0;padding:0;display:flex;flex-direction:column;gap:.35rem}
.gst-parti{display:flex;flex-wrap:wrap;align-items:baseline;gap:.5rem;font-size:.8rem;color:var(--color-svv-muted);
  border-left:3px solid var(--color-svv-line-strong);padding:.25rem .5rem}
.gst-lien-bouton{min-height:44px;padding:0;font-size:.8rem;font-weight:600;color:var(--color-svv-red);background:transparent;
  border:0;text-decoration:underline;cursor:pointer}
/* Le menu d'un message se range au bout de sa ligne d'en-tête, sans pousser le texte. */
.gst-msg-menu{margin-left:auto}
/* LOT 4d-C — le texte CITÉ et les images de signature : présents, repliés, jamais supprimés. */
/* ══ 🔴 LOT LECTURE-HTML-FIL-TROMBONE — LA CITATION EST VISIBLE, MISE À DISTANCE PAR LE STYLE ═══════════════════
   Elle était repliée derrière « Afficher le message cité » (le .gst-cite ci-dessous, conservé pour la RÉDACTION,
   où le repli garde son sens : on n'y relit pas ce qu'on cite, on vérifie qu'il est bien joint).
   Dans la LECTURE, le repli obligeait à cliquer pour savoir à quoi on répondait. Retrait + filet gris : l'œil
   distingue le neuf de l'ancien sans un seul geste, et il n'y a plus aucun état à tenir. */
.gst-cite-bloc{margin:.5rem 0 0;padding:0 0 0 .7rem;border-left:3px solid var(--color-svv-line-strong)}
.gst-cite-bloc .gst-cite-corps{border-left:0;padding-left:0;margin:0}
.gst-cite{margin-top:.4rem}
.gst-cite-titre{min-height:44px;display:flex;align-items:center;font-size:.78rem;font-weight:600;color:var(--color-svv-muted);cursor:pointer}
.gst-cite-corps{color:var(--color-svv-muted);border-left:2px solid var(--color-svv-line-strong);padding-left:.6rem}
/* CLASSÉS SANS SUITE — replié par défaut : présent sans encombrer. */
/* LOT STATUT-PAR-MAIL — la file des echanges sans evenement, repliee sous la boite de reception. Rien n'est
   retire : elle garde son plein ecran, sa fenetre d'activite, ses gestes et son compteur. */
`;

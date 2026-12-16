'use client';

import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
/* 🔴🔴 LOT BROUILLON-APERCU-SUPPRESSION — la confirmation sort du DOM de l'éditeur : aucun conteneur à défilement,
   aucun `transform` d'ancêtre ne peut plus la rogner. Voir l'encadré de `FenetreConfirmation`. */
import { createPortal } from 'react-dom';
import { hoteDeLaBulle } from './InfoBien';
/* 🔴🔴 LOT COMPTEURS-CORBEILLE-RECEPTION — ce qu'un geste de rédaction déplace dans la colonne. Module PUR. */
import {
  DELTA_BROUILLON_ABANDONNE, DELTA_BROUILLON_CORBEILLE, DELTA_BROUILLON_RESTAURE, DELTA_ENVOI,
  type DeltaCompteurs,
} from '../../../../lib/gestion/compteursColonne';
import { CSS_PIECES_BROUILLON, PiecesBrouillon, type PoigneePieces } from './PiecesBrouillon';
import { CSS_DEPOT_PIECES, useDepotPieces } from './DepotPieces';
/* 🔴🔴 LOT EDITEUR-SIGNATURE-SOMBRE-ET-MINIATURES — la MÊME visionneuse que la lecture d'un mail, ouverte par
   l'œil d'une vignette de l'éditeur. En écrire une seconde aurait fait deux écrans à corriger au premier défaut. */
import { ApercuFichierDrive } from './ApercuFichierDrive';
import { PARENT_PIECES_CONVERSATION } from '../../../../lib/gestion/piecesConversation';
// LOT REDACTION-GMAIL — le corps en texte mis en forme, et le nettoyage du HTML collé (module PUR, partagé serveur).
import { CSS_EDITEUR_RICHE, EditeurRiche, type ApiEditeur } from './EditeurRiche';
import { htmlVersTexte, texteVersHtml } from '../../../../lib/gestion/htmlMail';
import { formulePour, suivreSurlignage, type AppelAuto } from '../../../../lib/gestion/mailSyndic';
import {
  filtrerSuggestions, LIBELLES_NATURE_SYNDIC_IMMEUBLE, natureSyndicImmeuble, roleAffiche, type GroupeSuggestions, type SuggestionAdresse,
} from '../../../../lib/gestion/suggestionsBien';
import {
  classesPuce, cleAdresse, famillesDesSuggestions, infobullePuce, type FamillesConnues,
} from '../../../../lib/gestion/familleAdresse';
import {
  ADRESSES_PAR_LECTURE_BIENS, biensAutomatiques, clesDesClientsPresents, clesDuContexte, clientsDuBien, adressesEnAttente, famillesDesPuces,
  attenteDuBouton, fusionnerSuggestions, marquerOrigines, motifDuLien, recalculerCibles, type BiensDesClients,
} from '../../../../lib/gestion/contexteClients';
import {
  SelecteurFichierDrive, CSS_SELECTEUR_FICHIER, type ChoixFichierDrive,
} from './SelecteurFichierDrive';
import { ChampClassement, CSS_CHAMP_CLASSEMENT } from './ChampClassement';
// 🔴 LOT RATTACHER-EN-ECRIVANT — la modale « Rattacher ce mail à… », ouverte dès qu'une adresse est validée.
import { CSS_RATTACHER_EN_ECRIVANT, RattacherEnEcrivant } from './RattacherEnEcrivant';
/* 🔴 LOT FENETRE-CLASSEMENT-UNIQUE — la fenêtre partagée de « Modifier le rattachement », en mode brouillon. */
import { RattachementsDuFil } from './RattachementsDuFil';
/* 🔴 LOT PLEIN-ECRAN-COMPOSEUR — le plein écran, une seule géométrie pour tous les cadres du composeur. */
import { cssPleinEcranComposeur } from './pleinEcranComposeur';
import {
  adresseValide, decouperAdresses, MENTION_DESTINATAIRES_APPROXIMATIFS, MENTION_PIECES_NON_JOINTES, MENTION_REPLI_SUR_REPONDRE,
  MENTION_SANS_SIGNATURE, motsJeterBrouillon, pretAEnvoyer, secondesRestantes,
  type Brouillon, type CibleBrouillon, type VoieRedaction, brouillonTouche} from '../../../../lib/gestion/redaction';
// 🔴🔴 LOT CLASSER-AVANT-ENVOI — « classé ou non » est une DÉCISION, prise dans un module PUR et partagée mot
//   pour mot avec le serveur. L'écran grise un bouton ; le serveur, lui, refuse.
import { classementExigePour, classementFait, MOTIF_NON_CLASSE }
  from '../../../../lib/gestion/classementAvantEnvoi';
// 🔴🔴 LOT BROUILLON-ACCES-SUPPRESSION — les mots de la suppression définitive et la suite du geste, module PUR.
import {
  MOTS_SUPPRIMER_BROUILLON, suiteSuppressionBrouillon, type SortGmailBrouillon,
} from '../../../../lib/gestion/brouillonEnAttente';
// 🔴🔴 (Arno, 17/12/2026) un envoi qui n'atteint pas le serveur REPREND tout seul (5 s, 15 s, 30 s, puis 30 s, pendant 10 min), même clé.
import {
  creerCommandeReprise, envoyerAvecReprise, reponseVientDuServeur, type CommandeReprise,
} from '../../../../lib/gestion/repriseEnvoi';
import {
  CHEMIN_SIGNALER_NON_ABOUTI, motifNonAboutiLisible, noterEnvoiEnAttente, oublierEnvoiEnAttente, type EnvoiEnAttente, type MotifNonAbouti,
} from '../../../../lib/gestion/envoiNonAbouti';
import { heureCourteFr } from '../../../../lib/gestion/fileEnvoi';
// Le contexte rendu par le moteur de classement — type seul : rien de ce module ne vient dans le navigateur.
import type { ContexteRedaction } from '../../../../lib/gestion/classementBien';
// LOT BROUILLONS-GMAIL — quand enregistrer, et comment savoir que quelque chose a VRAIMENT changé. Module PUR.
import {
  brouillonAQuelqueChose, delaiPour, MOTS_ENREGISTREMENT, signatureBrouillon, sorteDuChangement,
  type EtatEnregistrement,
} from '../../../../lib/gestion/brouillonEnregistrement';
// 🔴🔴 LOT REPONDRE-TRANSFERER-SANS-PERTE — changer de mode sans rien perdre. La RÈGLE vit dans un module PUR.
import {
  changerDeVoie, estBasculable, type OrigineVoies, type VoieBasculable,
} from '../../../../lib/gestion/changerVoie';
import { IconeVoie, VOIES_REPONSE } from './BoutonsRepondre';
import type { MessageDeFil } from '../../../../lib/gestion/carteRepo';

/**
 * LOT 5e — ÉCRIRE UN MESSAGE. Composant CLIENT.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 ON N'ENVOIE QUE SUR CLIC EXPLICITE DU BOUTON « ENVOYER ». Jamais sur Entrée, jamais à la perte de focus, jamais
 * par un raccourci. Le formulaire n'a PAS de `onSubmit` qui envoie — un « Entrée » dans le champ objet ne doit pas
 * expédier un message à moitié écrit à un locataire. C'est la décision d'Arno, et c'est aussi la seule forme qui
 * pardonne une erreur de frappe.
 *
 * 🔴 PUIS UNE FENÊTRE POUR SE RAVISER. Après le clic, N secondes (réglage en base, 10 par défaut) pendant lesquelles
 * RIEN N'EST PARTI : aucune requête n'a quitté le navigateur. « Annuler l'envoi » revient simplement au brouillon.
 * Un envoi différé côté serveur aurait demandé une file d'attente et un moyen de l'annuler — trois choses de plus à
 * surveiller pour un besoin que dix secondes d'attente résolvent exactement.
 *
 * 🔴 DOUBLE-CLIC = UN SEUL ENVOI. Une clé d'idempotence est tirée à l'ouverture de la fenêtre d'annulation et
 * accompagne la requête ; c'est la BASE qui tranche (contrainte UNIQUE). Le bouton se désactive aussi, mais un bouton
 * désactivé ne protège pas d'un navigateur qui rejoue la requête.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * MOBILE D'ABORD : plein écran sur téléphone, champs à 16 px (en dessous, iOS zoome à chaque mise au point), pastilles
 * de destinataires qui passent à la ligne, aucune barre fixée en bas (le clavier iOS la recouvrirait), cibles ≥ 44 px,
 * aucune interaction au survol seul. Jetons `--color-svv-*` uniquement.
 */

export interface ContexteRedactionEcran {
  schemaPret: boolean;
  /** LOT 5-PJ-ENVOI — la migration 252 est-elle appliquée ? Sinon, aucune zone de pièces jointes n'est rendue. */
  piecesDisponibles?: boolean;
  peutEnvoyer: boolean;
  jetonPresent: boolean;
  signature: string;
  nomExpediteur: string;
  adresseGestion: string;
  delaiAnnulationS: number;
  /**
   * LOT REDACTION-GMAIL — la migration 265 est-elle appliquée ? Deux sondes SÉPARÉES (elles peuvent diverger si la
   * migration est appliquée à moitié) :
   *   · `htmlDisponible`     : le brouillon ENREGISTRÉ garde-t-il sa mise en forme ? Sinon on l'écrit à l'écran —
   *     l'éditeur riche fonctionne quand même, et l'ENVOI part bien en HTML (il lit l'écran, pas la base) ;
   *   · `classementDisponible` : peut-on garder les cibles de « Classer ce mail » ? Sinon le champ n'est PAS
   *     affiché — proposer un classement qui se perdrait au rechargement serait pire qu'une fonction absente.
   */
  htmlDisponible?: boolean;
  classementDisponible?: boolean;
  /**
   * 🔴 LOT CLASSER-DEUX-BOUTONS — le classement SURVIT-IL à la fermeture de la fenêtre (migration 285) ? Faux ⇒
   * les deux boutons marchent, mais le choix ne sera pas retrouvé à la réouverture du brouillon, et l'écran le
   * DIT. Absent ⇒ on suppose que oui, comme pour les autres sondes facultatives de ce contexte.
   */
  classementBrouillonDisponible?: boolean;
  /**
   * 🔴 LOT RATTACHER-EN-ECRIVANT — la migration 281 est-elle appliquée ? Elle porte « Interne ». Absente (ou
   * réponse d'API plus ancienne que ce lot ⇒ `undefined`), le bouton est GRISÉ avec son motif : on ne propose pas
   * un geste dont on sait qu'il ne pourra pas aboutir.
   */
  interneDisponible?: boolean;
  /**
   * 🔴 LOT CLASSER-AVANT-ENVOI — la migration 289 est-elle appliquée ? Elle porte « HORS GESTION » HÉRITÉ en
   * répondant. Faux ⇒ la case verte s'affiche quand même et débloque l'envoi (c'est le geste demandé), mais le
   * choix ne survit pas à la fermeture et la marque n'est pas reportée sur le message envoyé — et l'écran le
   * DIT. Absent ⇒ on suppose que oui, comme les autres sondes facultatives de ce contexte.
   */
  classementHorsGestionDisponible?: boolean;
  /**
   * 🔴 LOT LECTURE-HTML-FIL-TROMBONE — la migration 276 est-elle appliquée ? Elle seule rend un brouillon jeté
   * RÉINTÉGRABLE. Absente (ou réponse plus ancienne que ce lot ⇒ `undefined`), le geste redevient celui d'avant :
   * « Supprimer le brouillon », sans bandeau « Annuler ». Les mots viennent de `motsJeterBrouillon`.
   */
  corbeilleBrouillon?: boolean;
  /**
   * LOT REDACTION-GMAIL — la signature Gmail de gestion@, EN HTML (logo compris), déjà assainie par la route.
   * Vide ⇒ on garde la signature TEXTE, exactement comme avant ce lot. Lisible avec la portée déjà accordée
   * (`gmail.settings.basic`) : rien de nouveau n'a été autorisé pour l'obtenir.
   */
  signatureHtml?: string;
}

/**
 * Le bandeau « Annuler » d'un brouillon jeté vit 10 secondes — demande d'Arno, et le même rythme que le Drive et
 * que la corbeille des mails. Un seul chiffre pour toute l'application : on n'apprend pas trois délais.
 */
export const DUREE_JETE_MS = 10_000;

/**
 * 🔴 LOT CLASSER-AVANT-ENVOI — LE DÉLAI DE CALME AVANT DE PRÉ-CHARGER LES PROPOSITIONS.
 *
 * Le même rythme que les autres lectures différées du module (suggestions d'adresses, recherche de biens) :
 * coller cinq destinataires d'un coup ne doit pas faire cinq lectures. Un peu plus long qu'une recherche
 * tapée, parce que personne n'attend ce résultat — il doit seulement être prêt AVANT le clic sur « Rattacher ».
 */
export const DELAI_PRECHARGE_CLASSEMENT_MS = 600;

type Etat =
  | { v: 'ecriture' }
  | { v: 'compte_a_rebours'; clicLe: Date; cle: string }
  | { v: 'envoi' }
  | { v: 'parti' }
  | { v: 'echec'; motif: string }
  /** 🔴🔴 (17/12/2026) le serveur n'a pas été atteint : la reprise court — « Envoi en attente — il partira automatiquement ». */
  | { v: 'attente_reseau'; cle: string; essais: number; prochaineLe: Date; depuisLe: Date }
  /** 🔴🔴 (17/12/2026) dix minutes sans l'atteindre : le brouillon est conservé et marqué, l'administrateur prévenu. */
  | { v: 'non_abouti'; cle: string; essais: number }
  /**
   * 🔴 LOT LECTURE-HTML-FIL-TROMBONE — LE BROUILLON VIENT D'ALLER À LA CORBEILLE, et l'éditeur tient la promesse
   * des 10 secondes AVANT de se fermer. Le geste se défait LÀ OÙ IL A ÉTÉ FAIT — c'est la règle du module depuis
   * le bandeau du Drive, et elle vaut d'autant plus ici que la fenêtre va disparaître.
   */
  | { v: 'jete'; brouillonId: number };

/** Ce que l'écran garde du brouillon, plus son identifiant en base une fois enregistré. */
/**
 * 🔴 `repris` — CE BROUILLON VIENT DE LA BASE, L'ÉDITEUR NE L'A PAS CRÉÉ.
 *
 * L'éditeur abandonne, à la fermeture, un brouillon que personne n'a touché (règle du lot BROUILLON-SILENCIEUX :
 * c'est elle qui empêche de semer des lignes vides). Un brouillon ROUVERT part exactement de ce qu'il contient :
 * l'écart avec « ce que l'éditeur a pré-rempli » est nul, et la règle, prise au mot, l'abandonnerait pour l'avoir
 * seulement REGARDÉ. Absent ou faux ⇒ comportement d'avant, mot pour mot.
 */
/** Le `localStorage` du navigateur, ou `null` s'il est refusé (navigation privée stricte) : l'envoi reste alors en mémoire seulement. */
function stockageLocal(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) SIGNALER AU SERVEUR QU'UN ENVOI N'A PAS ABOUTI ═════════════════════════════════════════════════════════════════
 * À la limite des 10 minutes (`fetch`, `keepalive`), ou quand on part (`beacon`, qui survit à la page). L'entrée retenue dans le navigateur porte
 * désormais son motif ; elle n'est oubliée que si le serveur a répondu — sinon `RepriseEnvoisNonAboutis` la signalera au prochain chargement.
 */
async function signalerEnvoiNonAbouti(
  s: { cle: string; brouillonId: number | null; motif: MotifNonAbouti; essais: number; depuis: string; objet: string | null }, voie: 'fetch' | 'beacon',
): Promise<void> {
  const stockage = stockageLocal();
  noterEnvoiEnAttente(stockage, { cle: s.cle, brouillonId: s.brouillonId, depuis: s.depuis, essais: s.essais, objet: s.objet, motif: s.motif });
  const corps = JSON.stringify(s);
  if (voie === 'beacon') {
    try {
      if (typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(CHEMIN_SIGNALER_NON_ABOUTI, new Blob([corps], { type: 'application/json' }))) return;
    } catch { /* on retombe sur fetch keepalive */ }
  }
  try {
    const res = await fetch(CHEMIN_SIGNALER_NON_ABOUTI, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: corps });
    if (res.ok) oublierEnvoiEnAttente(stockage, s.cle);
  } catch { /* le serveur ne répond toujours pas : l'entrée reste, signalée au prochain chargement */ }
}

export interface BrouillonEcran extends Brouillon {
  id: number | null; repris?: boolean;
  /** 🔴🔴 (17/12/2026) la marque « envoi non abouti » d'un brouillon rouvert (572) : l'éditeur la dit avant qu'on renvoie. */
  envoiNonAboutiLe?: string | null; envoiNonAboutiMotif?: string | null;
  /**
   * 🔴 LOT MAIL-PREREMPLI-TEXTE-B-ET-NOM-DANS-OBJET — la plage de l'OBJET SURLIGNÉE en rouge : le nom du compte connecté
   * (« Arnaud JOREL / Cabinet Criterimmo / … »). Ce n'est PAS une sélection : taper ne l'efface pas. Elle suit la frappe
   * (`suivreSurlignage`) et disparaît si l'on efface le nom. Champ d'écran : jamais enregistré, jamais envoyé (l'objet
   * part en texte brut). Absent ⇒ l'objet s'affiche comme avant.
   */
  surlignageObjet?: [number, number] | null;
  /**
   * 🔴 LOT MAIL-PREREMPLI-TEXTE-B-ET-NOM-DANS-OBJET — à l'OUVERTURE, le curseur se pose à la FIN de l'objet, sans rien
   * sélectionner. Un geste d'ouverture, fait UNE fois par fenêtre : ni l'enregistrement du brouillon (qui lui donne un
   * numéro), ni rien d'autre ne le rejoue. Absent ⇒ rien ne change.
   */
  curseurEnFinDObjet?: boolean;
  /**
   * 🔴 LOT MAIL-DEPUIS-BIEN-RATTACHEMENT-ET-SUGGESTIONS — les adresses liées au bien d'où l'on écrit, en trois groupes,
   * proposées dès qu'on clique dans À, Cc ou Cci. Champ d'écran : jamais enregistré. Absent ⇒ rien ne change.
   */
  suggestionsBien?: GroupeSuggestions[] | null;
  /**
   * 🔴 Arno (25/11/2026) — écrit depuis l'écran « 20 % à restituer » : la sortie d'où part le mail. Il part avec l'envoi, et le serveur y applique
   * « un mail par locataire » (adresses relues en base). Absent ⇒ rien ne change.
   */
  vingtPourcent?: { sortieId: number; modele?: string | null; /** 🔴 (Arno, 30/11/2026) ce que le mail d'un modèle de demande demande */ demande?: ('ago' | 'cloture')[] } | null;
  /**
   * 🔴 Arno (01/12/2026, 11h34) — écrit depuis la boîte annexe d'une ligne du suivi des entretiens (le bien et le locataire) : le serveur y contrôle « un mail
   * par locataire », impose le bien de la ligne (« ce mail + futurs échanges ») et note le lien (528). Absent ⇒ rien ne change.
   */
  // 🔴 (01/12/2026, 16h20) le destinataire : un locataire, ou le propriétaire d'un bien vacant
  /** 🔴 (21h28) `suivi` : la ligne d'un suivi annuel (assurance locataire, PNO, taxe foncière) — absent : les Entretiens */
  entretien?: { lotId: number; locataireId?: number; proprietaireId?: number; modele?: string | null; suivi?: string;
    /** 🔴 (Arno, 02/12/2026, 10h42) taxe foncière : l'année de l'avis, et les AUTRES biens que le mail liste (le serveur les relit) */ annee?: number; lotIds?: number[] } | null;
  /** La formule d'appel écrite en tête du corps, et de quoi la recalculer quand « À » change. Absent ⇒ rien. */
  appel?: AppelAuto | null;
  /**
   * 🔴 LOT MAIL-DEPUIS-BIEN-MISE-EN-PAGE-OBJET-DRIVE — écrit depuis une fiche bien : le bouton Drive s'ouvre DIRECTEMENT
   * sur le dossier Drive du bien (arbre déplié jusqu'à lui, dossier en évidence), en LECTURE SEULE stricte. Sans
   * dossier associé : ouverture habituelle, avec la mention « Aucun dossier Drive associé à ce bien ». Champs d'écran.
   */
  depuisLeBien?: boolean;
  dossierDriveBien?: { id: string; nom: string } | null;
  /**
   * ══ 🔴🔴 LOT REPONDRE-TRANSFERER-SANS-PERTE — DE QUOI CHANGER DE MODE (champs d'écran, jamais enregistrés) ═════════
   *   · `origineVoies` : le message auquel on répond, pour rejouer `preparerBrouillon` dessus. Absent (brouillon
   *     rouvert depuis la liste) ⇒ relu au premier changement de mode, par la route de la conversation ;
   *   · `voieDeNaissance` : le mode à l'ouverture. Les CLÉS de l'éditeur (corps, étalon, ouverture) le lisent à la
   *     place du mode courant : changer de mode ne remonte donc ni l'éditeur ni l'étalon — c'est ce qui perdait le texte ;
   *   · `retiresALaMain` : les adresses automatiques retirées par la personne. Elles ne reviennent pas.
   * Absents ⇒ tout se comporte comme avant ce lot.
   */
  origineVoies?: OrigineVoies | null;
  voieDeNaissance?: VoieRedaction;
  retiresALaMain?: string[];
}

/**
 * UN CHAMP DE DESTINATAIRES. Autant d'adresses que voulu, chacune en PASTILLE retirable — et le « × » est visible en
 * PERMANENCE, jamais au survol : au doigt, le survol n'existe pas, et une croix qui n'apparaît qu'à la souris est une
 * fonction inaccessible sur téléphone.
 *
 * On valide à la VALIDATION (Entrée, virgule, point-virgule, ou perte de focus), pas à chaque lettre : souligner en
 * rouge une adresse qu'on est en train de taper est un reproche permanent adressé à quelqu'un qui n'a rien fait.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 CORRECTIF DU 24/09/2026 — LA SUGGESTION QU'ON NE POUVAIT PAS CHOISIR (défaut constaté par Arno au premier usage).
 *
 * LA CAUSE, établie en la rejouant dans `Redaction.suggestions.test.ts` avant d'écrire une ligne de correctif : un clic
 * sur une suggestion commence par faire PERDRE LE FOCUS au champ. `onBlur` validait alors le texte en cours de frappe
 * (« a. »), ce qui vidait la saisie — et la liste, conditionnée à deux caractères saisis, disparaissait de la page
 * AVANT que le clic n'arrive. On obtenait une pastille « a. » marquée incorrecte, et jamais l'adresse choisie.
 *
 * LE CORRECTIF tient en deux gestes, et il en faut DEUX parce qu'ils ne protègent pas de la même chose :
 *   ① `onMouseDown` annule son comportement par défaut → le focus NE QUITTE PAS le champ, donc `onBlur` ne se
 *      déclenche plus du tout. C'est la correction de la cause.
 *   ② le choix est fait DÈS `mousedown`, pas au `click` → même si un navigateur (ou un lecteur d'écran, ou un futur
 *      remaniement) refaisait perdre le focus, l'adresse est déjà entrée. `onClick` reste branché pour les chemins qui
 *      ne passent pas par la souris, et ajouter deux fois la même adresse ne fait rien : elle est déjà là.
 *
 * Et puisqu'on y était : les FLÈCHES parcourent la liste, « Entrée » choisit la proposition mise en avant, « Échap »
 * referme — au clavier, on ne devrait jamais avoir à viser à la souris.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
export function ChampDestinataires({
  libelle, valeurs, onChange, suggestions, onChercher, autoFocus = false, actions, propositions = null, dejaPresentes,
  actif, onActiver, onDesactiver, onQuitter, refSaisie, familles,
}: {
  /**
   * 🔴 LOT FORMULE-CONTACT-PRIME-ET-PUCES-COLOREES — la famille de chaque adresse (clé : adresse en minuscules), lue par
   * le composeur : la puce prend le fond teinté de sa famille (propre plein, rattaché pâle à contour), une adresse
   * inconnue un fond neutre à contour gris pointillé. Absent ⇒ les puces d'avant.
   */
  familles?: FamillesConnues;
  /**
   * ══ 🔴🔴 LOT COMPOSEUR-CC-CCI-REFERMABLES-ET-SUGGESTIONS — LA LISTE PILOTÉE PAR LE COMPOSEUR ══════════════════════
   * ARNO : « une seule liste ouverte à la fois » ; elle se ferme sur un clic hors de la liste et du champ (y compris
   * sur « Cc » / « Cci »), avec Échap, et quand une adresse est ajoutée ; elle se rouvre au clic dans le champ (ou en
   * tapant). C'est le COMPOSEUR qui sait quel champ a la liste : `actif` le dit, `onActiver` / `onDesactiver` le
   * demandent. Absent (`actif` indéfini) ⇒ le champ garde son comportement d'avant, seul.
   * ⚠️ Fermer la liste ne retire jamais une adresse.
   */
  actif?: boolean;
  onActiver?: () => void;
  onDesactiver?: () => void;
  /** Le champ perd le focus : la liste des adresses qu'il porte APRÈS validation du texte tapé (« Cc » vide ⇒ se referme). */
  onQuitter?: (valeurs: string[]) => void;
  /** Pour que le composeur pose le curseur dans ce champ (« Cc » qu'on vient d'ouvrir). */
  refSaisie?: React.Ref<HTMLInputElement>;
  libelle: string;
  valeurs: string[];
  onChange: (v: string[]) => void;
  suggestions: { adresse: string; nom: string | null }[];
  onChercher: (q: string) => void;
  autoFocus?: boolean;
  /**
   * ══ 🔴🔴 LOT MAIL-DEPUIS-BIEN-RATTACHEMENT-ET-SUGGESTIONS — LES ADRESSES DU BIEN, DÈS LE CLIC ════════════════════
   * Quand on écrit depuis une fiche bien, la liste s'ouvre DÈS QU'ON CLIQUE dans le champ (sans rien taper), avec
   * les adresses du bien en trois groupes titrés. Taper filtre (nom ou adresse, sans accents ni casse) ; une adresse
   * déjà dans À, Cc ou Cci n'est plus proposée ; une adresse libre reste possible. Les suggestions d'avant (les
   * correspondants déjà vus) restent, sous un dernier intertitre.
   * `null` (le défaut) ⇒ le champ se comporte EXACTEMENT comme avant ce lot.
   */
  propositions?: readonly GroupeSuggestions[] | null;
  /** Les adresses déjà présentes dans À, Cc ET Cci (une adresse en Cc n'est plus proposée en À). Défaut : ce champ. */
  dejaPresentes?: readonly string[];
  /**
   * 🔴 LOT BROUILLONS-GMAIL — CE QUI SE RANGE DANS LE CHAMP, À DROITE : les boutons « Cc » et « Cci » du champ
   * « À ». Ils vivaient SOUS le champ, en lien « Ajouter Cc / Cci » ; c'est un déplacement, pas un ajout — la
   * fonction est identique, elle est simplement là où l'œil la cherche, comme dans Gmail.
   *
   * ⚠️ FACULTATIF, et absent partout ailleurs : les champs « Cc » et « Cci » eux-mêmes n'ont rien à y mettre.
   */
  actions?: React.ReactNode;
}) {
  const [saisie, setSaisie] = useState('');
  // La proposition MISE EN AVANT au clavier. −1 = aucune : « Entrée » vaut alors ce qu'il a toujours valu, la
  //   validation du texte tapé. On ne met JAMAIS la première en avant d'office — ce serait choisir à la place d'Arno.
  const [avance, setAvance] = useState(-1);
  // « Échap » referme la liste sans rien choisir. Taper à nouveau la rouvre.
  const [repliee, setRepliee] = useState(false);
  // Les NOMS qu'on a appris en choisissant une suggestion. La valeur transmise reste l'ADRESSE seule (c'est elle qu'on
  //   envoie) ; le nom ne sert qu'à l'affichage — « Arno Jorel » se relit, « a.jorel@… » se déchiffre.
  const [noms, setNoms] = useState<Record<string, string>>({});
  const id = `dest-${libelle.toLowerCase().replace(/[^a-z]/g, '')}`;
  /* LOT COMPOSEUR-FERMETURE-SUGGESTIONS-PARTOUT — la saisie, tenue ici ET transmise au composeur (`refSaisie`) : le
     libellé y pose le curseur lui-même (cf. son `onClick`), sans passer par l'id — deux composeurs ouverts ensemble
     portent les mêmes. */
  const saisieLocale = useRef<HTMLInputElement | null>(null);
  const poserSaisie = useCallback((el: HTMLInputElement | null): void => {
    saisieLocale.current = el;
    if (typeof refSaisie === 'function') refSaisie(el);
    else if (refSaisie) (refSaisie as React.MutableRefObject<HTMLInputElement | null>).current = el;
  }, [refSaisie]);

  /** LOT MAIL-DEPUIS-BIEN — le champ a-t-il le focus ? La liste du bien s'ouvre au clic et se referme en sortant. */
  const [focus, setFocus] = useState(false);
  const presentes = dejaPresentes ?? valeurs;
  const groupes = propositions === null ? [] : filtrerSuggestions(propositions, saisie, presentes);
  const lignesBien: SuggestionAdresse[] = groupes.flatMap((g) => g.lignes);
  const plusieursBiens = new Set(lignesBien.map((l) => l.bien).filter((b) => b !== undefined)).size > 1;
  /* Les correspondants d'avant, SOUS les groupes du bien : sans ceux que le bien propose déjà, ni ceux déjà ajoutés. */
  const dejaVues = new Set([...lignesBien.map((l) => l.adresse), ...presentes.map((x) => x.trim().toLowerCase())]);
  const autres = propositions === null ? suggestions
    : (saisie.trim().length >= 2 ? suggestions.filter((x) => !dejaVues.has(x.adresse.trim().toLowerCase())) : []);
  const items: { adresse: string; nom: string | null }[] = [...lignesBien, ...autres];
  const pilote = actif !== undefined;
  const ouverte = pilote
    ? actif && (propositions === null ? suggestions.length > 0 && saisie.trim().length >= 2 : items.length > 0)
    : propositions === null
      ? suggestions.length > 0 && saisie.trim().length >= 2 && !repliee
      : focus && !repliee && items.length > 0;
  // Borné à CHAQUE rendu : la liste change pendant qu'on la parcourt (les suggestions arrivent du serveur), et un
  //   indice resté au-delà de la fin désignerait une proposition qui n'existe plus.
  const enAvant = ouverte && avance >= 0 && avance < items.length ? avance : -1;

  const ajouter = (brut: string, nom?: string | null): string[] => {
    const nouvelles = decouperAdresses(brut);
    const deja = new Set(valeurs);
    const ajouts = nouvelles.filter((a) => !deja.has(a));
    if (nom && nouvelles.length === 1) setNoms((n) => ({ ...n, [nouvelles[0]]: nom }));
    setAvance(-1);
    setRepliee(false);
    // Rien de neuf (champ vide, ou adresse déjà présente) : on vide quand même la saisie, mais on ne prévient pas le
    //   parent — un `onChange` qui rend la MÊME liste n'apporte rien et déclenche un enregistrement de brouillon.
    if (ajouts.length === 0) { if (brut !== '') { setSaisie(''); onChercher(''); } return valeurs; }
    const apres = [...valeurs, ...ajouts];
    onChange(apres);
    setSaisie('');
    onChercher('');
    // LOT COMPOSEUR-CC-CCI-REFERMABLES — une adresse ajoutée referme la liste (un clic ou une frappe la rouvre).
    if (pilote) onDesactiver?.();
    return apres;
  };

  /** Ce qu'on affiche dans la pastille : le nom s'il est connu, l'adresse sinon. L'adresse reste dans l'infobulle. */
  const libelleDe = (a: string) => noms[a] ?? a;
  const familleDe = (a: string) => familles?.[cleAdresse(a)];
  const infobulleDe = (a: string) => (adresseValide(a) ? infobullePuce(a, familleDe(a)) : `Adresse incorrecte : ${a}`);

  return (
    <div className="red-champ" data-champ={libelle}>
      {/* ══ 🔴 LOT COMPOSEUR-FERMETURE-SUGGESTIONS-PARTOUT — LE LIBELLÉ FERME LA LISTE ════════════════════════════
          Un clic sur un `<label for>` est RENVOYÉ par le navigateur à la saisie qu'il désigne, sous forme de clic :
          ce clic rouvrait la liste que le clic sur le libellé venait de fermer (mesuré dans Chrome, application
          réelle). Piloté, le libellé garde son rôle — il pose le curseur dans le champ — mais ne rouvre rien :
          `mousedown` annulé (le focus reste où il est, rien n'est validé en route), clic renvoyé annulé, curseur posé
          à la main. Hors pilotage : le comportement natif d'avant. */}
      <label className="red-label" htmlFor={id}
        onMouseDown={pilote ? (e) => e.preventDefault() : undefined}
        onClick={pilote ? (e) => { e.preventDefault(); saisieLocale.current?.focus(); } : undefined}>{libelle}</label>
      <div className="red-pastilles">
        {/* ══ 🔴 LOT BROUILLONS-GMAIL — « Cc » ET « Cci » SONT DANS LE CHAMP, à droite, comme dans Gmail ═════════
            Ils vivaient sous le champ, en lien « Ajouter Cc / Cci ». C'est un DÉPLACEMENT : la fonction est la
            même, elle est simplement là où l'œil la cherche — au bout de la ligne des destinataires.
            ⚠️ RENDUS EN DERNIER DANS LE DOM, mais poussés à droite par la mise en page : au clavier, on traverse
            d'abord la saisie (ce qu'on vient faire), et seulement ensuite ces deux boutons. */}
        {valeurs.map((a) => (
          <span key={a} className={`red-pastille${adresseValide(a) ? classesPuce(familleDe(a)) : ' red-pastille--fautive'}`}
            title={infobulleDe(a)}>
            <span className="red-pastille-texte">{libelleDe(a)}</span>
            {/* Le « × » est un VRAI bouton, de 44 px, avec un libellé accessible : « retirer » doit se dire. */}
            <button type="button" className="red-retirer" aria-label={`Retirer ${a}`}
              onClick={() => onChange(valeurs.filter((x) => x !== a))}>
              ×
            </button>
          </span>
        ))}
        <input id={id} ref={poserSaisie} className="red-saisie" type="text" inputMode="email" autoComplete="off" autoFocus={autoFocus}
          value={saisie}
          role="combobox" aria-expanded={ouverte} aria-controls={`${id}-liste`} aria-autocomplete="list"
          aria-activedescendant={enAvant >= 0 ? `${id}-s${enAvant}` : undefined}
          onChange={(e) => {
            const v = e.target.value;
            // Une virgule ou un point-virgule VALIDE l'adresse : c'est le geste qu'on fait sans y penser.
            if (/[,;]$/.test(v)) { ajouter(v); return; }
            setSaisie(v);
            setAvance(-1);
            setRepliee(false);
            if (pilote) onActiver?.();
            onChercher(v);
          }}
          onKeyDown={(e) => {
            // ⚠️ « Entrée » AJOUTE UNE ADRESSE — il n'envoie RIEN. `preventDefault` empêche toute soumission.
            if (e.key === 'Enter') {
              e.preventDefault();
              const choisie = enAvant >= 0 ? items[enAvant] : null;
              if (choisie) ajouter(choisie.adresse, choisie.nom);
              else ajouter(saisie);
              return;
            }
            if (ouverte && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              // On ne sort JAMAIS de la liste par le haut ni par le bas : elle se borne à ses deux extrémités, pour
              //   qu'une flèche tenue ne ramène pas silencieusement sur la première ligne.
              e.preventDefault();
              const pas = e.key === 'ArrowDown' ? 1 : -1;
              const dernier = items.length - 1;
              setAvance(Math.min(dernier, Math.max(0, (enAvant < 0 ? -1 : enAvant) + pas)));
              return;
            }
            if (e.key === 'Escape' && ouverte) {
              e.preventDefault(); setRepliee(true); setAvance(-1);
              if (pilote) onDesactiver?.();
              return;
            }
            if (e.key === 'Backspace' && saisie === '' && valeurs.length > 0) onChange(valeurs.slice(0, -1));
          }}
          /* LOT COMPOSEUR-CC-CCI-REFERMABLES — piloté : la liste s'ouvre au CLIC (ou à la frappe), pas au simple focus —
             « Cc » qu'on vient d'ouvrir reçoit le curseur sans faire surgir une liste qu'on n'a pas demandée. */
          onFocus={() => { setFocus(true); if (!pilote) setRepliee(false); }}
          onClick={() => { setFocus(true); setRepliee(false); if (pilote) onActiver?.(); }}
          onBlur={() => {
            setFocus(false);
            const apres = ajouter(saisie);
            if (pilote) onDesactiver?.();
            onQuitter?.(apres);
          }} />
        {actions !== undefined && <span className="red-champ-actions">{actions}</span>}
      </div>
      {ouverte && propositions === null && (
        <ul className="red-suggestions" id={`${id}-liste`} role="listbox">
          {suggestions.map((x, i) => (
            <li key={x.adresse} role="presentation">
              {/* 🔴 `onMouseDown` : on ANNULE le comportement par défaut (le focus reste dans le champ, donc `onBlur`
                  ne valide plus le texte à moitié tapé) ET on choisit TOUT DE SUITE. Les deux, pas l'un ou l'autre —
                  cf. l'encadré en tête de fichier. `onClick` sert les chemins sans souris ; il est sans effet une
                  seconde fois, l'adresse étant déjà entrée. */}
              <button type="button" id={`${id}-s${i}`} role="option" aria-selected={i === enAvant}
                className={`red-suggestion${i === enAvant ? ' red-suggestion--avance' : ''}`}
                onMouseDown={(e) => { e.preventDefault(); ajouter(x.adresse, x.nom); }}
                onClick={() => ajouter(x.adresse, x.nom)}>
                {x.nom ? `${x.nom} — ` : ''}{x.adresse}
              </button>
            </li>
          ))}
        </ul>
      )}
      {/* ══ 🔴🔴 LOT MAIL-DEPUIS-BIEN-RATTACHEMENT-ET-SUGGESTIONS — LES ADRESSES DU BIEN, PAR GROUPE ═══════════════
          Un intertitre par groupe (clients, immeuble, autres), puis les correspondants d'avant. Chaque ligne : la
          pastille de la couleur de sa partie (PLEINE pour l'e-mail propre, en CONTOUR pour un e-mail rattaché, avec
          « rattaché » en gris), le nom, le rôle et l'adresse. Mêmes gestes qu'avant : clic ou Entrée, Échap. */}
      {ouverte && propositions !== null && (
        <ul className="red-suggestions red-suggestions--bien" id={`${id}-liste`} role="listbox" aria-label={`Adresses proposées pour ${libelle}`}>
          {groupes.map((g) => (
            <Fragment key={g.cle}>
              <li role="presentation" className="red-sugg-titre">{g.titre}</li>
              {g.lignes.map((l, k) => {
                const i = lignesBien.indexOf(l);
                /* LOT NOUVEAU-MESSAGE-CONTEXTE-BIEN-PAR-CLIENT — plusieurs biens dans le contexte : un petit intertitre
                   gris par bien, dans chaque groupe, au premier de ses lignes. */
                const sousTitre = plusieursBiens && l.bien !== undefined && (k === 0 || g.lignes[k - 1].bien !== l.bien)
                  ? l.bien : null;
                /* 🔴 Arno (14/12/2026) — dans « Syndic / Immeuble », la puce dit QUI : pleine pour un contact du syndic, CREUSE (même couleur,
                   même taille) pour un contact de la copropriété, et un libellé accessible le dit (« contact syndic » / « contact de la
                   copropriété »). Les autres rubriques : leur puce ne change pas (toujours muette pour le lecteur d'écran). */
                const nature = g.cle === 'immeuble' ? natureSyndicImmeuble(l) : null;
                return (
                  <Fragment key={`${g.cle}-${l.adresse}`}>
                  {sousTitre !== null && <li role="presentation" className="red-sugg-sous-titre">{sousTitre}</li>}
                  <li role="presentation">
                    <button type="button" id={`${id}-s${i}`} role="option" aria-selected={i === enAvant}
                      className={`red-suggestion red-suggestion--bien${i === enAvant ? ' red-suggestion--avance' : ''}`}
                      data-groupe={g.cle}
                      onMouseDown={(e) => { e.preventDefault(); ajouter(l.adresse, l.nom); }}
                      onClick={() => ajouter(l.adresse, l.nom)}>
                      <span className={`red-sugg-pastille red-sugg-pastille--${l.ton}${l.propre ? '' : ' red-sugg-pastille--contour'}${nature === 'copropriete' ? ' red-sugg-pastille--creuse' : ''}`}
                        {...(nature === null ? { 'aria-hidden': true } : { role: 'img', 'aria-label': LIBELLES_NATURE_SYNDIC_IMMEUBLE[nature] })} />
                      <span className="red-sugg-texte">
                        <span className="red-sugg-nom">{l.nom ?? l.adresse}</span>
                        <span className="red-sugg-role">
                          {roleAffiche(l)}
                          {!l.propre && <span className="red-sugg-rattache"> · rattaché</span>}
                        </span>
                        {l.nom !== null && <span className="red-sugg-adresse">{l.adresse}</span>}
                      </span>
                    </button>
                  </li>
                  </Fragment>
                );
              })}
            </Fragment>
          ))}
          {autres.length > 0 && (
            <li role="presentation" className="red-sugg-titre">Autres correspondants</li>
          )}
          {autres.map((x, k) => {
            const i = lignesBien.length + k;
            return (
              <li key={`corr-${x.adresse}`} role="presentation">
                <button type="button" id={`${id}-s${i}`} role="option" aria-selected={i === enAvant}
                  className={`red-suggestion${i === enAvant ? ' red-suggestion--avance' : ''}`}
                  onMouseDown={(e) => { e.preventDefault(); ajouter(x.adresse, x.nom); }}
                  onClick={() => ajouter(x.adresse, x.nom)}>
                  {x.nom ? `${x.nom} — ` : ''}{x.adresse}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * ══ 🔴🔴 LOT BROUILLON-APERCU-SUPPRESSION — UNE QUESTION QUI NE PEUT PAS ÊTRE ROGNÉE ═════════════════════════════
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * RÈGLE D'ARNO (07/10/2026) : « la confirmation est TOUJOURS visible à l'écran au moment du clic, quel que soit
 * l'éditeur (fenêtre flottante, réponse dans une conversation, plein écran) […]. Choisis la solution la plus
 * fiable, et la même pour tous les éditeurs. »
 *
 * 🔴 LE PORTAIL EST LA PIÈCE MAÎTRESSE, et il va dans `.svv-adm-root` plutôt que dans `document.body` : c'est lui
 * qui porte `data-theme`, donc les jetons de couleur. Dans le `body`, la fenêtre serait arrivée en thème Clair
 * au milieu d'un écran Sombre. `hoteDeLaBulle` dit déjà cette règle pour la bulle des biens — on l'appelle, on
 * ne la réécrit pas.
 *
 * 🔴 ÉCHAP ANNULE, et le focus part sur « Annuler » : le geste sans retour n'est jamais celui qu'on atteint par
 * réflexe, ni à la tabulation, ni à la touche Entrée.
 *
 * ⚠️ `role="dialog"` + `aria-modal` : un lecteur d'écran annonce une fenêtre et s'y enferme. Sans cela, il
 * continuerait de lire l'éditeur derrière, qui n'est plus la question posée.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
export function FenetreConfirmation({ question, annuler, confirmer, echec = null, onAnnuler, onConfirmer }: {
  question: string;
  annuler: string;
  confirmer: string;
  /** Le motif d'un refus, quand le geste a été tenté et n'a pas abouti. La fenêtre reste alors ouverte. */
  echec?: string | null;
  onAnnuler: () => void;
  onConfirmer: () => void;
}) {
  const refuser = useRef<HTMLButtonElement | null>(null);
  const titre = useId();
  useEffect(() => { refuser.current?.focus(); }, []);
  useEffect(() => {
    const surTouche = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      /* ⚠️ À LA CAPTURE, ET ON ARRÊTE LA PROPAGATION : une fenêtre posée par-dessus répond la première, sinon la
         fenêtre flottante de dessous se fermerait avec la question. */
      e.stopPropagation();
      onAnnuler();
    };
    window.addEventListener('keydown', surTouche, true);
    return () => window.removeEventListener('keydown', surTouche, true);
  }, [onAnnuler]);

  const fenetre = (
    <div className="red-conf-voile" role="presentation"
      /* ⚠️ UN CLIC SUR LE VOILE ANNULE, jamais ne confirme : c'est le geste de celui qui veut en sortir. */
      onMouseDown={(e) => { if (e.target === e.currentTarget) onAnnuler(); }}>
      <div className="red-conf" role="dialog" aria-modal="true" aria-labelledby={titre}>
        <p className="red-conf-question" id={titre}>{question}</p>
        {/* 🔴 LE MOTIF DU REFUS, DANS LA FENÊTRE : c'est là qu'on regarde, et « Supprimer » est juste en dessous. */}
        {echec !== null && <p className="red-conf-echec" role="alert">{echec}</p>}
        <div className="red-conf-boutons">
          <button type="button" ref={refuser} className="svv-btn svv-btn-outline gst-btn"
            onClick={onAnnuler}>{annuler}</button>
          <button type="button" className="svv-btn svv-btn-primary gst-btn red-conf-oui"
            onClick={onConfirmer}>{confirmer}</button>
        </div>
      </div>
    </div>
  );
  /* ⚠️ SANS `document` (rendu serveur), ON NE REND RIEN : la fenêtre n'existe que sur un geste, donc jamais au
     premier rendu. Même précaution que la bulle des biens. */
  return typeof document === 'undefined' ? null : createPortal(fenetre, hoteDeLaBulle());
}

/** La phrase sous « Rattaché » du classement verrouillé du « 20 % à restituer » (Arno, 25/11/2026). */
export const NOTE_CLASSEMENT_VERROUILLE_VINGT = 'Bien du locataire, de son préavis à la restitution des 20 % : non modifiable ici.';

export function Redaction({
  brouillon, contexte, onChange, onFerme, onEnvoye, onGeste, dansFenetre = false, fermetureDemandee = 0,
  reduite = false, calerAVue = true, calage = 'start', appel = 0, lotFiche = null, onPleinEcran, voieDemandee = null, classementVerrouille = null,
  filtreSuggestions = null,
}: {
  /**
   * 🔴 (décision d'Arno, 25/11/2026) — un filtre des suggestions du bien, appliqué à la liste proposée dans À / Cc / Cci. La ligne « 20 % à restituer »
   * le passe pour ne proposer, côté locataires, que le(s) locataire(s) sorti(s). ABSENT (partout ailleurs) ⇒ la liste d'avant, telle quelle.
   */
  filtreSuggestions?: ((groupes: readonly GroupeSuggestions[]) => GroupeSuggestions[]) | null;
  /**
   * 🔴🔴 Arno (25/11/2026) — écrit depuis une ligne de « 20 % à restituer » : « ce processus étant attaché à un locataire donc à un bien unique, il ne peut
   * pas y avoir d'autre choix que celui qui concerne le bien auquel était rattaché le locataire avant sa sortie ». Présent ⇒ « Classer ce mail » est
   * VERROUILLÉ sur ce seul bien (« Rattaché — [libellé] ») : aucune proposition, aucun bien ajouté d'après les destinataires, rien de modifiable.
   * ABSENT (partout ailleurs) ⇒ exactement le comportement d'avant. Le serveur, lui, repose de toute façon le bien de la sortie (route `envois`).
   */
  /** 🔴 (Arno, 01/12/2026, 17h29) `note` : `null` = sans la phrase sous « Rattaché » (écran Entretiens) ; absente = la phrase du 20 % (inchangée). */
  classementVerrouille?: { libelle: string; note?: string | null } | null;
  /**
   * 🔴🔴 LOT REPONDRE-TRANSFERER-SANS-PERTE — UN BOUTON DU MAIL CLIQUÉ PENDANT QUE CE COMPOSEUR EST OUVERT SUR LUI.
   * Chaque nouveau `n` demande de passer au mode `voie` — exactement comme le sélecteur du composeur, donc sans rien
   * perdre. Un compteur, pas le mode seul : recliquer le même bouton doit pouvoir redemander. `null` = rien.
   */
  voieDemandee?: { voie: VoieRedaction; n: number } | null;
  /**
   * ══ 🔴🔴 LOT SUGGESTIONS-DANS-TOUS-COMPOSEURS-DEPUIS-BIEN — LE BIEN DE LA FICHE OUVERTE ══════════════════════════════
   * ARNO : depuis la fiche d'un bien, un clic dans À, Cc ou Cci propose les contacts de l'historique de CE bien, avec
   * les mêmes mécaniques que « Écrire depuis gestion@ ». Le composeur qui reçoit l'identifiant du bien
   * (`gestion_annuaire_lot.id`) lit la liste lui-même (route `/biens/[id]/ecrire`, lecture seule) : clients,
   * immeuble, autres contacts de l'historique. Tout composeur ouvert depuis une fiche bien en hérite par cette seule
   * propriété. Absent ⇒ rien ne change (Réception, Envoyés…). Une liste déjà portée par le brouillon prime.
   * ⚠️ Rien d'autre ne bouge : ni l'objet, ni la citation, ni la signature, ni la formule d'appel (aucune n'est
   * ajoutée à une réponse).
   */
  lotFiche?: number | null;
  brouillon: BrouillonEcran;
  contexte: ContexteRedactionEcran;
  onChange: (b: BrouillonEcran) => void;
  onFerme: () => void;
  onEnvoye: () => void;
  /**
   * 🔴🔴 LOT COMPTEURS-CORBEILLE-RECEPTION — LE COMPTE RENDU PORTE CE QUE LE GESTE DÉPLACE. Un brouillon jeté,
   * réintégré ou envoyé change les compteurs de la colonne : il le DIT, au lieu de laisser l'écran le découvrir
   * au prochain rechargement (c'est le constat d'Arno). Les options sont facultatives — un appelant qui n'en
   * passe pas se comporte exactement comme avant.
   */
  onGeste: (message: string, options?: { rechargerTout?: boolean; compteurs?: DeltaCompteurs }) => void;
  /**
   * LOT REDACTION-GMAIL — l'éditeur est-il rendu DANS une fenêtre flottante ? Alors la fenêtre porte déjà le titre
   * et la croix : on ne les répète pas. `false` (le défaut) = rendu en place, sous un message — l'en-tête reste,
   * exactement comme avant ce lot.
   */
  dansFenetre?: boolean;
  /**
   * 🔴 LA CROIX DE LA FENÊTRE, COMPTÉE. Chaque incrément est une demande de fermeture venue du CADRE (la barre de
   * titre d'une fenêtre flottante). L'éditeur la traite par `fermer` — la même porte que « Garder en brouillon » —
   * pour qu'un brouillon resté vide soit abandonné quelle que soit la croix employée. `0` = aucune demande.
   */
  fermetureDemandee?: number;
  /**
   * ══ 🔴🔴 LOT PLEIN-ECRAN-DU-COMPOSITEUR-DANS-LA-FICHE — LE PLEIN ÉCRAN CONFIÉ AU CADRE ═══════════════════════════════
   * Présent ⇒ le bouton « Plein écran » de l'en-tête l'appelle, au lieu de poser `red--plein` sur l'éditeur : c'est le
   * CADRE qui monte alors la fenêtre plein écran de la colonne (celle de `FenetresRedaction`). Seule la fiche d'un bien
   * le passe (« Nouveau message » de l'historique). ABSENT (partout ailleurs) ⇒ exactement le comportement d'avant.
   */
  onPleinEcran?: () => void;
  /**
   * 🔴 LA FENÊTRE EST-ELLE REPLIÉE SUR SA BARRE DE TITRE ? Réduire est une façon de dire « je m'en occupe plus
   * tard » : le brouillon doit être en base à cet instant, pas deux secondes après. L'éditeur n'est PAS démonté
   * quand on réduit (il perdrait le texte non enregistré), il est seulement caché — il peut donc s'enregistrer.
   */
  reduite?: boolean;
  /**
   * ══ 🔴🔴 LOT VISUALISER-UNIFIE-ET-BROUILLON-EN-HAUT, POINT 1 — L'ÉDITEUR S'AMÈNE-T-IL SOUS LES YEUX ? ═════════
   *
   * RÈGLE D'ARNO (03/10/2026) : « ouvrir un mail qui a un brouillon de réponse en attente l'affiche comme un mail
   * normal, positionné au DÉBUT du mail, sans défilement automatique vers la zone de réponse. »
   *
   * 🔴 LA DIFFÉRENCE EST CELLE DE L'INTENTION, pas du contenu. Cliquer « Répondre », ou cliquer un brouillon dans
   * la liste des brouillons, c'est DEMANDER l'éditeur : l'amener sous les yeux est alors le service rendu (lot
   * REPONSE-VISIBLE — « un bouton dont l'effet est invisible est un bouton cassé »). Ouvrir un mail pour le LIRE
   * n'est pas cette demande-là : l'éditeur se rouvre en bas parce que le brouillon est vivant, mais il n'a pas à
   * tirer la page à lui — on voulait lire le mail.
   *
   * `true` (le défaut) = le comportement d'avant ce lot, mot pour mot, pour tous les autres points d'entrée.
   */
  calerAVue?: boolean;
  /**
   * 🔴🔴 LOT BROUILLON-ACCES-SUPPRESSION, POINT 1 — OÙ L'ÉDITEUR SE POSE QUAND IL S'AMÈNE.
   *
   * `'start'` (le défaut) = son HAUT en haut de la zone visible, le comportement d'avant ce lot pour tous les
   * points d'entrée existants. `'center'` = CENTRÉ, ce qu'Arno demande pour le brouillon ouvert depuis sa
   * pastille : « la page défile pour le centrer à l'écran ». Un brouillon qu'on vient CHERCHER se montre en
   * entier ; un éditeur qu'on vient d'ouvrir pour écrire a besoin de son haut et de la place en dessous.
   *
   * ⚠️ SANS EFFET SI `calerAVue` EST FAUX : il n'y a alors aucun défilement à caler.
   */
  calage?: 'start' | 'center';
  /**
   * 🔴🔴 LOT BROUILLON-ACCES-SUPPRESSION, POINT 1 — ON RAPPELLE UN ÉDITEUR DÉJÀ OUVERT.
   *
   * Chaque incrément est une demande venue du parent : « montre-toi, et prends le curseur ». Elle existe parce que
   * `calerAVue` et `autoFocus` sont des gestes d'OUVERTURE — ils ne se rejouent pas sur un éditeur déjà monté, et
   * la pastille doit pourtant tenir sa promesse quand on la clique une deuxième fois.
   *
   * `0` (le défaut) = aucune demande, comportement d'avant ce lot.
   */
  appel?: number;
}) {
  /**
   * 🔴 LES MOTS DU GESTE QUI JETTE, TIRÉS D'UNE SEULE SOURCE. Ils dépendent de la migration 276 : sans elle, rien
   * n'est réintégrable, et l'éditeur redit « Supprimer le brouillon » sans bandeau « Annuler » (voir
   * `motsJeterBrouillon`). Info-bulle, question, bouton et compte rendu viennent tous d'ici — écrits en quatre
   * endroits, ils finiraient par se contredire, et c'est le mot le plus rassurant qu'on croirait.
   */
  const motsJeter = motsJeterBrouillon(contexte.corbeilleBrouillon === true);
  const [etat, setEtat] = useState<Etat>({ v: 'ecriture' });
  /**
   * ══ 🔴🔴 (Arno, 17/12/2026) LA REPRISE D'UN ENVOI QUI N'ATTEINT PAS LE SERVEUR ═══════════════════════════════════════════════════════════
   * « Je préfère avoir des petits trous sur les relèves que sur les envois mails. » Plus de « Envoi impossible : le serveur n'a pas répondu » :
   * l'envoi REPREND tout seul (5 s, 15 s, 30 s, puis toutes les 30 s, pendant 10 min), avec la MÊME clé — le serveur ne met jamais deux fois le
   * même message en file —, et l'écran le dit (« Envoi en attente — il partira automatiquement », « Réessayer maintenant »). Au bout de 10 min :
   * le brouillon est conservé et marqué « envoi non abouti » (572), l'administrateur est prévenu. Fenêtre ou onglet fermé pendant l'attente :
   * la marque est signalée par `sendBeacon`, et retenue dans le navigateur (`localStorage`) pour l'être au prochain chargement si besoin.
   *
   * `commandeReprise` : ce que les boutons tiennent (réessayer, arrêter). `attenteEnCours` : ce qu'il faudra signaler si l'on part.
   */
  const commandeReprise = useRef<CommandeReprise | null>(null);
  const attenteEnCours = useRef<EnvoiEnAttente | null>(null);
  /**
   * LE MINUTEUR DES 10 SECONDES du bandeau « Annuler » d'un brouillon jeté. En RÉFÉRENCE, pas en état : le
   * modifier ne doit pas provoquer de rendu, et « Annuler » doit pouvoir l'arrêter depuis un gestionnaire.
   */
  const minuteurJete = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * 🔴 LOT BROUILLONS-GMAIL — « Cc » ET « Cci » S'OUVRENT SÉPARÉMENT, chacun par son bouton dans le champ « À ».
   * Ils s'ouvraient ENSEMBLE, par un lien sous le champ : demander une copie cachée affichait aussi un champ « Cc »
   * vide dont on n'avait que faire. Un brouillon qui EN PORTE DÉJÀ les montre d'emblée — sans quoi on rouvrirait un
   * brouillon en croyant ses destinataires en copie perdus.
   */
  const [afficheCc, setAfficheCc] = useState(brouillon.cc.length > 0);
  const [afficheCci, setAfficheCci] = useState(brouillon.cci.length > 0);
  /**
   * ══ 🔴🔴 LOT COMPOSEUR-CC-CCI-REFERMABLES-ET-SUGGESTIONS — UNE SEULE LISTE, DES LIGNES QUI SE REFERMENT ════════════
   * Valable pour TOUS les composeurs : ils rendent tous ce composant (fenêtre flottante, réponse dans la conversation,
   * réponse depuis l'historique du bien).
   *   · `listeDe` : le seul champ dont la liste de suggestions peut être ouverte (« une seule liste à la fois ») ;
   *   · « Cc » / « Cci » : un clic ouvre la ligne (curseur dedans) ; ligne VIDE ⇒ un second clic la referme ; une ligne
   *     vide qui perd le focus se referme d'elle-même ; une ligne qui porte une adresse reste ouverte.
   *   · un clic hors de la liste et du champ (zone vide, « Cc », autre champ) ferme la liste. Rien n'est jamais retiré.
   */
  const [listeDe, setListeDe] = useState<'À' | 'Cc' | 'Cci' | null>(null);
  const saisieCc = useRef<HTMLInputElement | null>(null);
  const saisieCci = useRef<HTMLInputElement | null>(null);
  const ccAOuvrir = useRef<'Cc' | 'Cci' | null>(null);
  /** Le curseur va dans la ligne qu'on vient d'ouvrir — APRÈS son rendu (elle n'existe pas encore au clic). */
  useEffect(() => {
    const c = ccAOuvrir.current;
    if (c === null) return;
    ccAOuvrir.current = null;
    (c === 'Cc' ? saisieCc : saisieCci).current?.focus();
  }, [afficheCc, afficheCci]);
  const basculerCopie = (quoi: 'Cc' | 'Cci'): void => {
    setListeDe(null);
    const ouverte = quoi === 'Cc' ? afficheCc : afficheCci;
    const remplie = (quoi === 'Cc' ? brouillon.cc : brouillon.cci).length > 0;
    const poser = quoi === 'Cc' ? setAfficheCc : setAfficheCci;
    if (!ouverte) { ccAOuvrir.current = quoi; poser(true); return; }
    if (!remplie) { poser(false); return; }
    (quoi === 'Cc' ? saisieCc : saisieCci).current?.focus();
  };
  /**
   * LE CLIC AILLEURS. Un seul écouteur (à la capture du `mousedown`) pour les deux règles : fermer la liste si l'on
   * clique hors de SON champ ; refermer une ligne Cc / Cci restée VIDE si l'on clique hors d'elle — c'est le cas
   * « on retire sa dernière adresse puis on clique ailleurs », où le champ n'a plus le focus à perdre.
   * ⚠️ Les boutons « Cc » / « Cci » sont exclus de la seconde règle : c'est leur propre clic qui ouvre ou referme.
   *
   * ══ 🔴🔴 LOT COMPOSEUR-FERMETURE-SUGGESTIONS-PARTOUT — « DEDANS », C'EST LA SAISIE ET LA LISTE, RIEN D'AUTRE ══════════
   * DÉFAUT CONSTATÉ PAR ARNO (« Écrire depuis gestion@ », 25 rue Edith Cavell) : une adresse validée dans Cc ou Cci,
   * la liste ne se fermait plus au clic ailleurs. LA CAUSE, mesurée dans Chrome sur l'application réelle : la liste
   * ne se fermait que si l'on cliquait hors du BLOC entier du champ (`[data-champ]` : libellé, puces, rangée, saisie,
   * liste). Un clic sur son libellé la rouvrait même (le libellé renvoie un clic à la saisie) ; un clic sur une puce
   * ou dans la rangée ne la fermait que PAR RICOCHET, si la saisie perdait le focus — ce qui n'arrive pas toujours.
   * Et une puce n'existe qu'une fois une adresse validée : d'où « dès qu'au moins une adresse ».
   * LA RÈGLE : la liste se ferme sur TOUT appui hors de la saisie en cours et hors de la liste — libellés, puces
   * (y compris celles du champ), rangée, objet, corps, barre d'outils, barre de titre, marges, « Cc » / « Cci », et
   * hors de la fenêtre. Fermer ne retire jamais une adresse.
   *   · `pointerdown` ET `mousedown` : un appui dont le `pointerdown` est annulé (doigt, stylet, composant tiers)
   *     n'émet pas de `mousedown` du tout. Les deux gestes sont idempotents ;
   *   · `useLayoutEffect` : l'écouteur est à jour DÈS le rendu qui ouvre la liste, pas après le dessin.
   */
  useLayoutEffect(() => {
    const surClic = (e: Event): void => {
      const cible = e.target as Element | null;
      const bloc = (champ: string): Element | null => racine.current?.querySelector(`[data-champ="${champ}"]`) ?? null;
      const dans = (champ: string): boolean => !!cible && !!bloc(champ)?.contains(cible);
      const dansSaisieOuListe = (champ: string): boolean => !!cible
        && [...(bloc(champ)?.querySelectorAll('input.red-saisie, [role="listbox"]') ?? [])].some((el) => el.contains(cible));
      if (listeDe !== null && !dansSaisieOuListe(listeDe)) setListeDe(null);
      const surBascule = (quoi: string): boolean => !!cible?.closest?.(`[data-bascule="${quoi}"]`);
      if (afficheCc && brouillon.cc.length === 0 && !dans('Cc') && !surBascule('Cc')) setAfficheCc(false);
      if (afficheCci && brouillon.cci.length === 0 && !dans('Cci') && !surBascule('Cci')) setAfficheCci(false);
    };
    document.addEventListener('pointerdown', surClic, true);
    document.addEventListener('mousedown', surClic, true);
    return () => {
      document.removeEventListener('pointerdown', surClic, true);
      document.removeEventListener('mousedown', surClic, true);
    };
  }, [listeDe, afficheCc, afficheCci, brouillon.cc.length, brouillon.cci.length]);
  /** Ce que chaque champ reçoit pour que la liste soit pilotée par le composeur. */
  const pilotage = (champ: 'À' | 'Cc' | 'Cci') => ({
    actif: listeDe === champ,
    onActiver: () => setListeDe(champ),
    onDesactiver: () => setListeDe((c) => (c === champ ? null : c)),
  });
  const [citationOuverte, setCitationOuverte] = useState(false);
  const [suggestions, setSuggestions] = useState<{ adresse: string; nom: string | null }[]>([]);
  /**
   * ══ 🔴🔴 LOT FORMULE-CONTACT-PRIME-ET-PUCES-COLOREES — LA FAMILLE DE CHAQUE ADRESSE DE À / Cc / Cci ═════════════════
   * Connue d'emblée pour les adresses que la fiche bien propose (même couleur que dans la liste) ; les autres sont
   * lues au serveur (`/adresses/familles`, lecture seule), une fois chacune, quel que soit le chemin d'ajout — une
   * adresse connue tapée à la main est colorée elle aussi. Tant qu'une adresse n'est pas lue, sa puce reste neutre.
   */
  const [familles, setFamilles] = useState<FamillesConnues>(() => famillesDesSuggestions(brouillon.suggestionsBien));
  const famillesDemandees = useRef(new Set<string>(Object.keys(famillesDesSuggestions(brouillon.suggestionsBien))));
  const lotOuvert = lotFiche ?? (brouillon.depuisLeBien
    ? ((brouillon.cibles ?? []) as Array<{ sorte?: string; id?: number | null }>).find((c) => c.sorte === 'lot')?.id ?? null
    : null);
  /**
   * ══ 🔴🔴 LOT SUGGESTIONS-DANS-TOUS-COMPOSEURS-DEPUIS-BIEN + LOT NOUVEAU-MESSAGE-CONTEXTE-BIEN-PAR-CLIENT ═════════════
   * LES BIENS DU CONTEXTE, ET LEURS ADRESSES PROPOSÉES. Le contexte = le bien de la fiche ouverte (`lotFiche`), plus
   * les biens CIBLES du brouillon (cochés à la main, ou amenés d'office par un client à bien unique). Les adresses de
   * chaque bien sont lues une fois (`/biens/[id]/ecrire`, lecture seule) puis regroupées (`fusionnerSuggestions`) :
   * les groupes ① ② ③ restent, avec un intertitre gris par bien s'il y en a plus d'un.
   */
  /** Les familles données par les listes des biens du contexte : elles priment sur la lecture générale. */
  const [famillesDesBiens, setFamillesDesBiens] = useState<FamillesConnues>({});
  const [listesParLot, setListesParLot] = useState<Record<number, { cle: string; libelle: string; groupes: GroupeSuggestions[] }>>({});
  const listesDemandees = useRef(new Set<number>());
  const ciblesLots = ((brouillon.cibles ?? []) as Array<{ sorte?: string; cle?: string | null; id?: number | null; libelle?: string }>)
    .filter((c) => c.sorte === 'lot');
  /* ⚠️ La liste que le brouillon porte déjà (« Écrire depuis gestion@ ») EST celle du bien d'origine — le bien de la
     fiche, premier des cibles : on ne la relit pas, on ne lit que les biens AJOUTÉS au contexte. */
  const dejaPortee = (brouillon.suggestionsBien ?? null) !== null
    ? new Set([lotFiche, ciblesLots[0]?.id].filter((x): x is number => typeof x === 'number')) : new Set<number>();
  /**
   * ══ 🔴🔴 LOT REGRESSION-SUGGESTIONS-ADRESSES-DANS-REPONDRE — LE BIEN HÉRITÉ N'A QUE SA CLÉ ═════════════════════════
   * Une réponse (Répondre, Répondre à tous, Transférer) hérite du bien rattaché au mail (`classementHerite`) avec sa
   * CLÉ WIPPIMMO, sans identifiant interne : `cible_id` n'est jamais renseigné en base. La liste d'un bien se lit par
   * identifiant (`/biens/<id>/ecrire`) — le bien hérité était donc ignoré, et il bloquait en plus l'ajout d'office du
   * même bien par le client tapé en À (« déjà dans le contexte »). Constat d'Arno sur le mail 58133 (bien-396).
   * 🔴 L'IDENTIFIANT EST RETROUVÉ À PART, par la lecture existante de la fiche par clé (`/annuaire?lotCle=`, celle de la
   * pastille « i »), et ne sert QU'À lire la liste : les cibles du brouillon ne sont pas touchées (le lien posé à l'envoi
   * reste exactement celui d'avant). Lecture seule ; un échec laisse le composeur tel qu'il était.
   */
  const [idsDesCles, setIdsDesCles] = useState<Record<string, number>>({});
  const clesDemandees = useRef(new Set<string>());
  const clesSansId = [...new Set(ciblesLots
    .filter((c) => (c.id === null || c.id === undefined) && typeof c.cle === 'string' && c.cle.trim() !== '')
    .map((c) => (c.cle as string).trim()))];
  const cleClesSansId = clesSansId.join(',');
  useEffect(() => {
    const manque = clesSansId.filter((k) => !clesDemandees.current.has(k));
    for (const k of manque) {
      clesDemandees.current.add(k);
      void (async () => {
        try {
          const res = await fetch(`/api/admin/gestion/annuaire?lotCle=${encodeURIComponent(k)}`, { cache: 'no-store' });
          const d = (await res.json()) as { etat?: string; data?: { id?: number } };
          const id = Number(d.data?.id);
          if (!res.ok || d.etat !== 'ok' || !Number.isSafeInteger(id) || id <= 0) { clesDemandees.current.delete(k); return; }
          setIdsDesCles((m) => ({ ...m, [k]: id }));
        } catch { clesDemandees.current.delete(k); /* une liste de suggestions est un confort */ }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la clé des clés suffit.
  }, [cleClesSansId]);
  const lotsDuContexte: number[] = [...new Set([
    ...(lotFiche !== null ? [lotFiche] : []),
    ...ciblesLots.map((c) => c.id).filter((x): x is number => typeof x === 'number' && x > 0),
    ...clesSansId.map((k) => idsDesCles[k]).filter((x): x is number => typeof x === 'number' && x > 0),
  ])].filter((id) => !dejaPortee.has(id));
  const cleLotsDuContexte = lotsDuContexte.join(',');
  useEffect(() => {
    const manque = lotsDuContexte.filter((id) => !listesDemandees.current.has(id));
    if (manque.length === 0) return;
    for (const id of manque) listesDemandees.current.add(id);
    /* ⚠️ AUCUNE GARDE « vivant » (lot MODALE-BIEN-DEJA-RATTACHE-PARTIES) : en mode strict, React remonte l'effet, et
       la garde jetait la seule réponse d'une liste déjà marquée demandée. */
    for (const id of manque) {
      void (async () => {
        try {
          const res = await fetch(`/api/admin/gestion/biens/${id}/ecrire`, { cache: 'no-store' });
          const d = (await res.json()) as { etat?: string; groupes?: GroupeSuggestions[]; cible?: { cle?: string; libelle?: string } };
          if (!res.ok || d.etat !== 'ok' || !Array.isArray(d.groupes)) { listesDemandees.current.delete(id); return; }
          const groupes = d.groupes;
          setListesParLot((m) => ({ ...m, [id]: { cle: d.cible?.cle ?? String(id), libelle: d.cible?.libelle ?? `Lot ${id}`, groupes } }));
          // Les couleurs des puces : celles de la liste (la famille la plus proche du bien), sans attendre de lecture.
          const duBien = famillesDesSuggestions(groupes);
          for (const k of Object.keys(duBien)) famillesDemandees.current.add(k);
          setFamillesDesBiens((f) => ({ ...duBien, ...f }));   // le premier bien du contexte garde la main
        } catch { listesDemandees.current.delete(id); /* une liste de suggestions est un confort */ }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la clé des lots suffit.
  }, [cleLotsDuContexte]);
  /** La liste proposée : celle que le brouillon porte (« Écrire depuis gestion@ »), puis celles des biens du contexte. */
  const propositionsBien: readonly GroupeSuggestions[] | null = (() => {
    const parBien: Array<{ cle: string; libelle: string; groupes: readonly GroupeSuggestions[] }> = [];
    const base = brouillon.suggestionsBien ?? null;
    if (base !== null) {
      const c0 = ciblesLots[0];
      parBien.push({ cle: c0?.cle ?? '', libelle: c0?.libelle ?? '', groupes: base });
    }
    for (const id of lotsDuContexte) {
      const l = listesParLot[id];
      if (l === undefined || parBien.some((x) => x.cle !== '' && x.cle === l.cle)) continue;
      parBien.push(l);
    }
    const liste = base !== null && parBien.length === 1 ? base : fusionnerSuggestions(parBien);
    return filtreSuggestions !== null && liste !== null ? filtreSuggestions(liste) : liste;
  })();
  const adressesDesChamps = [...brouillon.a, ...brouillon.cc, ...brouillon.cci].map(cleAdresse).filter((x) => x.includes('@'));
  const cleAdressesDesChamps = adressesDesChamps.join(',');
  useEffect(() => {
    const manque = [...new Set(adressesDesChamps)].filter((x) => !famillesDemandees.current.has(x));
    if (manque.length === 0) return undefined;
    const t = setTimeout(() => {
      for (const x of manque) famillesDemandees.current.add(x);
      const params = new URLSearchParams();
      for (const x of manque) params.append('a', x);
      if (lotOuvert !== null) params.set('lot', String(lotOuvert));
      void (async () => {
        try {
          const res = await fetch(`/api/admin/gestion/adresses/familles?${params.toString()}`, { cache: 'no-store' });
          const d = (await res.json()) as { familles?: FamillesConnues };
          if (!res.ok || d.familles === undefined || typeof d.familles !== 'object') throw new Error('illisible');
          /* Une famille DÉJÀ CONNUE (celle de la liste du bien, la plus proche) n'est jamais écrasée par une lecture
             arrivée après elle ; seule une adresse inconnue ou pas encore lue prend la réponse du serveur. */
          const lues = d.familles;
          setFamilles((f) => {
            const n = { ...f };
            for (const [k, v] of Object.entries(lues)) if ((n[k] ?? null) === null) n[k] = v;
            return n;
          });
        } catch {
          // Une couleur est un CONFORT : en cas d'échec, la puce reste neutre et l'adresse pourra être relue.
          for (const x of manque) famillesDemandees.current.delete(x);
        }
      })();
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la clé des adresses suffit.
  }, [cleAdressesDesChamps, lotOuvert]);

  /**
   * ══ 🔴🔴 LOT NOUVEAU-MESSAGE-CONTEXTE-BIEN-PAR-CLIENT — LE BIEN RETROUVÉ PAR LES CLIENTS TAPÉS ═════════════════════
   * Chaque adresse de À / Cc / Cci est lue une fois (`/adresses/biens`, lecture seule) : les biens du portefeuille où
   * elle est l'e-mail d'un propriétaire ou d'un locataire (actuel ou ancien).
   *   a. un seul bien ⇒ il entre d'office dans les CIBLES (le mécanisme des biens cochés avant l'envoi) — sauf depuis
   *      une fiche bien (le bien de la fiche est le contexte), et sauf un mail classé « Interne » ou « hors gestion » ;
   *   b. plusieurs biens ⇒ le bouton de rattachement pulse, et c'est dans la modale qu'on choisit (lot
   *      RATTACHER-LIGNE-SUPPRIMEE-BOUTON-PULSE : la ligne « Rattacher ce mail à : » a été retirée).
   * Retirer l'adresse retire le bien qu'elle avait amené d'office ; décocher un bien amené d'office ne le fait pas
   * revenir. Rien n'est écrit en base : seules les cibles du brouillon changent, comme au bloc « Classer ce mail ».
   */
  const [biensClients, setBiensClients] = useState<BiensDesClients>({});
  const biensDemandes = useRef(new Set<string>());
  const refusesAuto = useRef(new Set<string>());            // « adresse|clé » : ajout d'office défait à la main
  const clientsPrecedents = useRef(new Set<string>());      // les biens « client » du dernier recalcul
  const contexteFiche = lotFiche !== null || brouillon.depuisLeBien === true;
  /**
   * ══ 🔴🔴 LOT DEUX-ECARTS-SUGGESTIONS (décision d'Arno, écart 1806463e) — LES COULEURS AU-DELÀ DE 20 ADRESSES ══════════
   * La route `/adresses/biens` ne lit que 20 adresses par appel. Une lecture de plus de 20 adresses laissait les suivantes
   * « demandées » mais jamais lues : leur puce restait neutre pour toujours (`famillesDesPuces` attend les biens).
   * 🔴 LES SUIVANTES SONT LUES PAR PAQUETS DE 20, POUR LES COULEURS SEULEMENT. Elles vont dans `biensPourCouleurs`, que
   * seul `famillesDesPuces` consulte : `biensClients` — qui décide des biens d'office, des retraits, du bouton qui
   * pulse et de ce qui part à l'envoi — reste exactement celui d'avant (les 20 premières adresses de chaque lecture).
   */
  const [biensPourCouleurs, setBiensPourCouleurs] = useState<BiensDesClients>({});
  useEffect(() => {
    const manque = [...new Set(adressesDesChamps)].filter((x) => !biensDemandes.current.has(x));
    if (manque.length === 0) return undefined;
    const t = setTimeout(() => {
      for (const x of manque) biensDemandes.current.add(x);
      /* ⚠️ Les 20 premières : la lecture d'avant, au caractère près (la route n'en lisait de toute façon que 20). */
      const premieres = manque.slice(0, ADRESSES_PAR_LECTURE_BIENS);
      const params = new URLSearchParams();
      for (const x of premieres) params.append('a', x);
      void (async () => {
        try {
          const res = await fetch(`/api/admin/gestion/adresses/biens?${params.toString()}`, { cache: 'no-store' });
          const d = (await res.json()) as { biens?: BiensDesClients };
          if (!res.ok || d.biens === undefined || typeof d.biens !== 'object') throw new Error('illisible');
          const lus = d.biens;
          setBiensClients((b) => ({ ...b, ...lus }));
        } catch { for (const x of premieres) biensDemandes.current.delete(x); }
      })();
      /* Les suivantes : par paquets de 20, pour la couleur de leur puce et rien d'autre. Un échec laisse la puce
         neutre, comme avant ; elle n'est pas redemandée (comme avant). */
      for (let i = ADRESSES_PAR_LECTURE_BIENS; i < manque.length; i += ADRESSES_PAR_LECTURE_BIENS) {
        const paquet = manque.slice(i, i + ADRESSES_PAR_LECTURE_BIENS);
        const p = new URLSearchParams();
        for (const x of paquet) p.append('a', x);
        void (async () => {
          try {
            const res = await fetch(`/api/admin/gestion/adresses/biens?${p.toString()}`, { cache: 'no-store' });
            const d = (await res.json()) as { biens?: BiensDesClients };
            if (!res.ok || d.biens === undefined || typeof d.biens !== 'object') return;
            const lus = d.biens;
            setBiensPourCouleurs((b) => ({ ...b, ...lus }));
          } catch { /* une couleur est un confort */ }
        })();
      }
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la clé des adresses suffit.
  }, [cleAdressesDesChamps]);
  const contexteCles = clesDuContexte((brouillon.cibles ?? []) as Array<{ sorte: string; cle: string | null }>);
  const cleContexte = [...contexteCles].sort().join(',');
  const cleBiensClients = Object.keys(biensClients).sort().join(',');
  const cleOrigines = ((brouillon.cibles ?? []) as CibleBrouillon[])
    .map((c) => `${c.sorte}:${c.cle ?? ''}:${c.origine ?? ''}:${c.manuelConfirme === true ? 1 : 0}`).join(',');
  /**
   * ══ 🔴🔴 LOT RATTACHEMENT-BIENS-SUIT-LES-ADRESSES — LES BIENS RATTACHÉS SONT RECALCULÉS, JAMAIS ACCUMULÉS ══════════
   * À chaque changement des champs, des cibles ou des biens lus : `recalculerCibles` retire tout bien `client` dont
   * plus aucun propriétaire ni locataire n'est destinataire (le compteur « Rattaché — N logements » et la modale
   * suivent : ils lisent les mêmes cibles), tranche les `a_determiner`, puis les clients à bien unique amènent leur
   * bien d'office. CE QU'IL FAISAIT AVANT : seul l'ajout d'office savait d'où il venait ; un bien coché à la main
   * restait après le départ de son client (bug d'Arno : 1bis rue Manessier, lot 432).
   * Un bien d'office décoché à la main ne revient pas tant que son client reste ; client retiré puis remis : la règle
   * habituelle rejoue (bien unique d'office, plusieurs biens à choisir).
   */
  useEffect(() => {
    if (classementVerrouille !== null) return; // 🔴 (25/11/2026) classement verrouillé : aucun bien ajouté ni retiré d'après les destinataires
    const presentes = [...new Set(adressesDesChamps)];
    for (const r of [...refusesAuto.current]) if (!presentes.includes(r.split('|')[0])) refusesAuto.current.delete(r);
    for (const cleBien of clientsPrecedents.current) {
      if (contexteCles.has(cleBien)) continue;           // décoché à la main alors qu'un client est là : un refus
      for (const a of clientsDuBien(cleBien, presentes, biensClients)) refusesAuto.current.add(`${a}|${cleBien}`);
    }
    const r = recalculerCibles((brouillon.cibles ?? []) as CibleBrouillon[], presentes, biensClients);
    const cibles = [...r.cibles];
    let change = r.change;
    let ajout = false;
    if (!contexteFiche && brouillon.interne !== true && brouillon.horsGestion !== true) {
      for (const { bien } of biensAutomatiques(presentes, biensClients, clesDuContexte(cibles), refusesAuto.current)) {
        cibles.push({ sorte: 'lot', cle: bien.cle, id: bien.lotId, libelle: bien.libelle, categorie: bien.categorie, origine: 'client' });
        change = true; ajout = true;
      }
    }
    clientsPrecedents.current = new Set(cibles.filter((c) => c.sorte === 'lot' && c.origine === 'client').map((c) => c.cle ?? ''));
    if (change) modifier(ajout ? { cibles, interne: false, horsGestion: false } : { cibles });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- les clés (adresses, cibles et origines, biens lus) suffisent.
  }, [cleAdressesDesChamps, cleContexte, cleOrigines, cleBiensClients, contexteFiche]);
  /** Les biens ajoutés à la main SANS client destinataire, pas encore confirmés : à signaler avant l'envoi. */
  const manuelsAConfirmer = recalculerCibles((brouillon.cibles ?? []) as CibleBrouillon[], adressesDesChamps, biensClients)
    .manuelsSansClient.filter((c) => c.manuelConfirme !== true);
  const clesClientsPresents = clesDesClientsPresents(adressesDesChamps, biensClients);
  const [confirmationManuels, setConfirmationManuels] = useState(false);
  /**
   * ══ 🔴🔴 LOT PUCE-COHERENTE-AVEC-RATTACHEMENT-TOUTES-FAMILLES — CE QUI EST « RATTACHÉ », POUR LES PUCES ═══════════
   * Les biens cibles du brouillon, plus le bien de la fiche ouverte (le contexte de base, même s'il n'est pas — ou
   * pas encore — parmi les cibles).
   */
  const contexteAspect = new Set([
    ...contexteCles,
    ...(lotOuvert === null ? [] : Object.values(biensClients).flat().filter((b) => b.lotId === lotOuvert).map((b) => b.cle)),
  ]);
  /**
   * ══ 🔴🔴 LOT RATTACHER-LIGNE-SUPPRIMEE-BOUTON-PULSE — DES BIENS ATTENDENT UN CHOIX ═══════════════════════════════
   * Une adresse liée à des biens dont AUCUN n'est encore dans le contexte « attend » : le bouton de rattachement pulse,
   * avec « N propositions en attente ». La pulsation s'arrête à l'ouverture de la modale (les adresses en attente à
   * cet instant sont « vues ») ou à sa fermeture (un bien d'office qu'on vient d'y décocher ne fait pas repulser), ou
   * quand plus personne n'attend (bien coché, adresse retirée). Elle reprend pour une adresse NOUVELLE — une adresse
   * retirée puis remise compte comme nouvelle.
   * LOT PUCE-COHERENTE-AVEC-RATTACHEMENT-TOUTES-FAMILLES : toutes les familles (contact ou e-mail général du syndic,
   * carnet de l'immeuble, e-mail rattaché, ancien locataire), et dès UN bien non rattaché — sauf l'instant où un bien
   * unique va entrer d'office.
   */
  const ajoutOfficeActif = !contexteFiche && brouillon.interne !== true && brouillon.horsGestion !== true;
  const enAttente = adressesEnAttente(adressesDesChamps, biensClients, contexteAspect,
    { actif: ajoutOfficeActif, refuses: refusesAuto.current });
  const [vusALaModale, setVusALaModale] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const presentes = new Set(adressesDesChamps);
    if ([...vusALaModale].some((a) => !presentes.has(a))) setVusALaModale(new Set([...vusALaModale].filter((a) => presentes.has(a))));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la clé des adresses suffit.
  }, [cleAdressesDesChamps]);
  const mentionAChoisir = enAttente.some((c) => !vusALaModale.has(c.adresse)) ? attenteDuBouton(enAttente) : null;
  /**
   * Les familles affichées : la lecture générale, celles des biens du contexte, puis l'aspect décidé par les BIENS de
   * chaque adresse (`famillesDesPuces`) — TRAME PLEINE ⇔ un de ses biens est rattaché, pour toutes les familles.
   */
  const famillesAffichees: FamillesConnues = famillesDesPuces(
    /* 🔴 LOT DEUX-ECARTS-SUGGESTIONS — les biens lus pour la COULEUR seule (au-delà de 20 adresses) complètent ceux des
       clients, ICI SEULEMENT ; les lectures « client » gardent la main là où elles existent. */
    { ...familles, ...famillesDesBiens }, adressesDesChamps, { ...biensPourCouleurs, ...biensClients }, contexteAspect,
    // Les listes des biens DU CONTEXTE ACTUEL (pas celles d'un bien décoché depuis) : leurs adresses sont liées à un
    // bien rattaché.
    famillesDesSuggestions(propositionsBien));
  const [reste, setReste] = useState(0);
  /** LOT 5-PJ-ENVOI — combien de pièces sont jointes, remonté par la zone des pièces (pour le bouton d'envoi). */
  const [piecesJointes, setPiecesJointes] = useState(0);
  /** LOT REDACTION-GMAIL — la barre de mise en forme est-elle dépliée ? Le bouton « Aa » la bascule, comme Gmail. */
  const [barreOutils, setBarreOutils] = useState(true);
  /** Le sélecteur de fichier Drive, et la petite fenêtre « insérer un lien ». `null` = fermés. */
  const [drive, setDrive] = useState(false);
  /**
   * 🔴🔴 LOT EDITEUR-SIGNATURE-SOMBRE-ET-MINIATURES — la pièce ouverte dans la visionneuse, par l'œil d'une
   * vignette. `null` = aucune. C'est la MÊME visionneuse que la lecture d'un mail.
   */
  const [pieceVue, setPieceVue] = useState<{ id: number; nom: string; typeMime: string | null } | null>(null);
  const [lien, setLien] = useState<{ texte: string; url: string } | null>(null);
  /** La confirmation de MISE À LA CORBEILLE. Un brouillon se jette EXPRÈS, jamais par un clic au passage. */
  const [supprime, setSupprime] = useState(false);
  /**
   * 🔴🔴 LOT BROUILLON-ACCES-SUPPRESSION, POINT 2 — la confirmation de la suppression DÉFINITIVE. Un état à part,
   * et c'est voulu : les deux questions ne disent pas la même chose, et deux boutons voisins dont l'un est sans
   * retour ne doivent jamais pouvoir ouvrir la confirmation de l'autre.
   */
  const [supprimeDef, setSupprimeDef] = useState(false);
  /**
   * 🔴 CE QUI S'AFFICHE QUAND LA SUPPRESSION N'A PAS EU LIEU. `null` = rien à dire. Arno : « garder le brouillon
   * affiché » — l'éditeur reste donc ouvert, et c'est ce bandeau, et lui seul, qui change.
   */
  const [echecGmail, setEchecGmail] = useState<string | null>(null);
  /**
   * ══ 🔴 LOT REDACTION-GMAIL — LA RÉPONSE EN PLACE PASSE EN PLEIN ÉCRAN ═════════════════════════════════════════
   * Demande d'Arno (A8). Une réponse s'écrit sous le message auquel elle répond — c'est bien pour les trois lignes
   * qu'on écrit neuf fois sur dix, et c'est étroit pour la dixième.
   *
   * 🔴 LE COMPOSANT N'EST PAS DÉMONTÉ : seule sa classe change. C'est la garantie qui compte — démonter puis
   * remonter perdrait le texte non encore enregistré, une pièce en cours de dépôt, et un compte à rebours d'envoi
   * en train de courir. On déplace un CADRE, jamais l'éditeur.
   *
   * ⚠️ SANS EFFET DANS UNE FENÊTRE : celle-ci a déjà son propre bouton de plein écran, dans sa barre de titre.
   */
  const [plein, setPlein] = useState(false);
  /** Remonte la zone des pièces après un ajout venu du Drive : elle relit alors la liste. */
  const [versionPieces, setVersionPieces] = useState(0);
  /** De quoi insérer un lien ou une pièce Drive à la position du curseur. Posé par l'éditeur quand il est prêt. */
  const editeur = useRef<ApiEditeur | null>(null);
  // La clé d'idempotence et le minuteur vivent dans des `ref` : un nouveau rendu ne doit ni en tirer une seconde, ni
  //   relancer le compte à rebours.
  const minuteur = useRef<ReturnType<typeof setInterval> | null>(null);

  /**
   * ══ 🔴 LOT REPONSE-VISIBLE — L'ÉDITEUR SE MONTRE, ET IL SE MONTRE OÙ IL FAUT ═══════════════════════════════════
   * Constat d'Arno : on cliquait « Répondre » et il ne se passait rien — l'éditeur s'ouvrait bien, mais hors de
   * l'écran, sous une conversation de douze messages. Un bouton dont l'effet est invisible est un bouton cassé.
   *
   * Trois choses à l'ouverture, et elles vont ensemble :
   *   ① on AMÈNE l'éditeur en haut de la zone visible (`block: 'start'`, avec la marge de `scroll-margin-top`) ;
   *   ② on met le curseur là où l'on va taper — dans le MESSAGE, au tout DÉBUT, donc au-dessus de la signature ;
   *      pour un transfert, dans le champ « À », qui est vide et qu'il faut remplir d'abord ;
   *   ③ un bref surlignage confirme que quelque chose s'est ouvert, pour l'œil qui suivait le curseur ailleurs.
   *
   * ⚠️ `prefers-reduced-motion` COUPE LE DÉFILEMENT DOUX, pas le défilement : on arrive au même endroit, d'un coup.
   * Le surlignage, lui, est une animation CSS que la même requête média neutralise.
   *
   * ⚠️ UNE SEULE FOIS PAR OUVERTURE. L'effet ne dépend que de la VOIE et de l'identifiant du brouillon : il ne se
   * rejoue ni à la frappe, ni à l'enregistrement automatique — sans quoi l'écran sauterait toutes les deux secondes
   * pendant qu'on écrit, et le curseur reviendrait au début du texte.
   */
  const racine = useRef<HTMLElement | null>(null);
  /**
   * 🔴🔴 Arno (23/10/2026) — GLISSER-DÉPOSER ET COLLER DES FICHIERS N'IMPORTE OÙ SUR LE BLOC (texte, objet, destinataires) : ils
   * rejoignent les pièces jointes par le MÊME ajout que « Joindre » (`PiecesBrouillon`, sa poignée). Actif seulement quand la base
   * sait garder les pièces — exactement la condition qui affiche le bouton.
   */
  const poigneePieces = useRef<PoigneePieces | null>(null);
  const depot = useDepotPieces({
    actif: contexte.piecesDisponibles === true,
    onFichiers: (f) => poigneePieces.current?.deposer(f),
  });
  const [ouvre, setOuvre] = useState(true);
  /**
   * 🔴🔴 LOT REPONDRE-TRANSFERER-SANS-PERTE — LES TROIS CLÉS DE L'ÉDITEUR LISENT LE MODE DE NAISSANCE. Elles lisaient
   * le mode courant : changer de mode remontait l'éditeur de texte et remettait l'étalon « a-t-on écrit ? » à zéro —
   * le brouillon passait pour vide, et se faisait abandonner à la fermeture. Sans changement de mode, les deux valent
   * la même chose : rien ne bouge pour les autres chemins.
   */
  const voieCle = brouillon.voieDeNaissance ?? brouillon.voie;
  const cleOuverture = `${voieCle}:${brouillon.id ?? 'neuf'}`;
  useEffect(() => {
    const doux = !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    /**
     * 🔴 APRÈS LA MISE EN PAGE, PAS PENDANT. Mesuré dans le navigateur : appelé dans l'effet, le défilement partait
     * alors que l'éditeur n'avait pas encore sa hauteur définitive (la zone des pièces et le bloc de citation
     * s'installent juste après) — le bloc finissait 83 px trop bas au lieu des 12 px voulus. Une image de retard
     * suffit à le faire arriver pile.
     *
     * ⚠️ ON VÉRIFIE QUE LA MÉTHODE EXISTE. `scrollIntoView` est une fonction du navigateur : elle manque dans
     * jsdom, et rien ne garantit qu'un futur environnement la fournisse. Sans ce test, l'ouverture de l'éditeur
     * JETTE — c'est-à-dire que le geste le plus fréquent du module tombe pour une raison qui n'a rien à voir avec
     * lui. Amener l'éditeur sous les yeux est un confort ; écrire ne l'est pas.
     */
    const caler = () => {
      const el = racine.current;
      if (typeof el?.scrollIntoView === 'function') {
        el.scrollIntoView({ block: calage, behavior: doux ? 'smooth' : 'auto' });
      }
    };
    /**
     * 🔴🔴 LOT VISUALISER-UNIFIE-ET-BROUILLON-EN-HAUT — ON NE TIRE PAS LA PAGE QUAND PERSONNE N'A DEMANDÉ L'ÉDITEUR.
     *
     * Ouvrir un mail qui porte un brouillon rouvre sa zone de réponse (c'est la règle du lot précédent), mais ce
     * geste-là voulait LIRE le mail : les trois calages l'emmenaient en bas, et Arno se retrouvait dans l'éditeur
     * sans l'avoir demandé. Le surlignage, lui, RESTE — il ne déplace rien, et il dit où est la zone.
     */
    if (!calerAVue) { const fin0 = setTimeout(() => setOuvre(false), 1100); return () => clearTimeout(fin0); }
    const apresMiseEnPage = (f: () => void): ReturnType<typeof setTimeout> | number =>
      (typeof globalThis.requestAnimationFrame === 'function'
        ? globalThis.requestAnimationFrame(f)
        : setTimeout(f, 0));
    const image = apresMiseEnPage(caler);
    /**
     * ══ 🔴 DEUX RECALAGES, ET VOICI POURQUOI ILS SONT NÉCESSAIRES ═════════════════════════════════════════════
     * MESURÉ dans le navigateur, et ce n'est pas ce que je croyais au départ. Le bloc finissait 83 px trop bas au
     * lieu de 12, et il n'y restait pas par erreur de calcul : **le navigateur avait défilé au maximum possible à
     * cet instant-là**. Au moment du premier appel, l'éditeur n'a pas encore sa hauteur définitive — la zone des
     * pièces jointes et les suggestions arrivent après leur requête — donc la PAGE est plus courte, et son bas
     * arrive avant la position visée. Quand la page s'allonge ensuite, plus rien ne redéplace la vue : le bloc
     * reste là où il s'était arrêté. Échantillonné toutes les 200 ms : position figée à 83 px, défilement à 1470
     * pour un maximum de 1558.
     *
     * On rappelle donc le calage deux fois, une fois le contenu arrivé. ⚠️ EN DÉFILEMENT INSTANTANÉ (`auto`) : un
     * second défilement DOUX interromprait le premier et donnerait une glissade en deux temps, visible et laide.
     *
     * ⚠️ BORNÉ, ET COURT. Deux rappels, terminés avant que le surlignage s'efface (1,1 s). Recaler plus longtemps
     * ferait sauter l'écran pendant qu'on écrit — le bloc change de hauteur à chaque ligne tapée.
     */
    const recalages = [250, 700].map((ms) => setTimeout(() => {
      const el = racine.current;
      if (typeof el?.scrollIntoView === 'function') el.scrollIntoView({ block: calage, behavior: 'auto' });
    }, ms));
    /**
     * LE CURSEUR DANS LE MESSAGE, À LA POSITION 0. `focus()` seul poserait le curseur à la FIN — c'est-à-dire sous
     * la signature et sous la citation, là où personne n'écrit une réponse.
     *
     * ⚠️ PAS POUR UN TRANSFERT NI UN MESSAGE NEUF : là, le champ « À » est vide et c'est lui qu'il faut remplir
     * d'abord. Il porte déjà `autoFocus` — on ne lui reprend donc pas le curseur.
     */
    // ⚠️ LE CURSEUR EST POSÉ PAR L'ÉDITEUR LUI-MÊME depuis le lot REDACTION-GMAIL (`autoFocus`) : le corps n'est
    //   plus un `textarea` mais une zone de texte mis en forme, dont seul l'éditeur sait placer le point d'insertion.
    const fin = setTimeout(() => setOuvre(false), 1100);
    return () => {
      clearTimeout(fin);
      for (const t of recalages) clearTimeout(t);
      if (typeof globalThis.cancelAnimationFrame === 'function') globalThis.cancelAnimationFrame(image as number);
      else clearTimeout(image as ReturnType<typeof setTimeout>);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- volontaire : SEULE une nouvelle ouverture doit
    //   déclencher tout cela. Ajouter `brouillon` ferait sauter l'écran à chaque frappe.
  }, [cleOuverture, calerAVue, calage]);

  /**
   * ══ 🔴🔴 LOT BROUILLON-ACCES-SUPPRESSION, POINT 1 — LE RAPPEL D'UN ÉDITEUR DÉJÀ OUVERT ════════════════════════
   *
   * RÈGLE D'ARNO (07/10/2026) : « la page défile pour le centrer à l'écran, et le curseur est placé dans le texte ».
   *
   * 🔴 POURQUOI UN EFFET À PART, et non une dépendance de plus sur celui du dessus. Celui du dessus est l'effet
   * d'OUVERTURE : il vise le haut, il pose le surlignage, il lance deux recalages parce que l'éditeur n'a pas
   * encore sa hauteur. Le rappel, lui, s'adresse à un éditeur DÉJÀ mesuré et déjà peuplé — un seul défilement
   * suffit. Les mêler aurait fait partir trois défilements pour un clic sur une pastille.
   *
   * ⚠️ `appelVu` DÉMARRE À LA VALEUR REÇUE : un éditeur qui NAÎT avec un appel en cours ne se rappelle pas
   * lui-même — c'est l'effet d'ouverture qui l'amène, et deux défilements concurrents se verraient.
   *
   * ⚠️ LE CURSEUR D'ABORD, LE DÉFILEMENT ENSUITE. Prendre le focus défile aussi (le navigateur amène l'élément
   * focalisé sous les yeux, mesuré au lot VISUALISER-UNIFIE) : caler avant serait caler pour rien.
   */
  const appelVu = useRef(appel);
  useEffect(() => {
    if (appel === 0 || appel === appelVu.current) return;
    appelVu.current = appel;
    setOuvre(true);
    editeur.current?.curseurAuDebut();
    const el = racine.current;
    if (typeof el?.scrollIntoView === 'function') el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [appel]);

  const modifier = (p: Partial<BrouillonEcran>) => onChange({ ...brouillon, ...p });

  /** LOT MAIL-DEPUIS-BIEN — les adresses déjà présentes dans À, Cc et Cci : aucune n'est reproposée. */
  const presentes = [...brouillon.a, ...brouillon.cc, ...brouillon.cci];

  /**
   * ══ 🔴🔴 LOT MAIL-DEPUIS-BIEN-RATTACHEMENT-ET-SUGGESTIONS — « À » CHANGE, LA FORMULE D'APPEL SUIT ═══════════════
   * Selon la civilité des destinataires en À SEULEMENT (Cc et Cci n'y entrent pas). La première ligne du message
   * n'est réécrite que si elle est encore la formule calculée : une formule retouchée à la main reste telle quelle.
   * ⚠️ UN SEUL CHANGEMENT pour les destinataires ET le corps : deux `onChange` successifs partiraient du même
   * brouillon, et le second effacerait le premier.
   */
  /**
   * ══ 🔴🔴 LOT FORMULE-APPEL-RECALCUL-AU-RETRAIT — LA FORMULE SUIT LE CHAMP « À », EN TEMPS RÉEL ═══════════════════════
   * CE QU'IL FAISAIT AVANT : le recalcul vivait ICI, au seul changement de « À » par ce champ, et il remplaçait la
   * première ligne À CONDITION qu'elle soit mot pour mot la formule mémorisée (`appel.formule`). Au moindre écart (une
   * première ligne retouchée, des espaces différents), le remplacement était REFUSÉ EN SILENCE — et la formule
   * mémorisée n'était plus jamais mise à jour : le calcul restait figé, à l'ajout comme au retrait, sans rien dire.
   * DÉSORMAIS : TOUT changement de « À » passe par ici (suggestion, saisie, collage, « × », Retour arrière — c'est le
   * seul `onChange` du champ), et la formule est recalculée DANS LA MÊME mise à jour (un effet séparé aurait pu
   * écraser, ou être écrasé par, l'effet qui recalcule les biens rattachés : deux `onChange` partis du même brouillon).
   * On remplace la première ligne RÉELLEMENT présente, comparée à la formule mémorisée sans tenir compte des espaces.
   * Une première ligne modifiée à la main n'est jamais écrasée : la mention « Formule d'appel modifiée à la main —
   * rétablir l'automatique » apparaît sous « À ». Cc et Cci n'y entrent jamais.
   */
  const sansEspaces = (t: string): string => t.replace(/\s+/g, ' ').trim();
  const premiereLigneDuCorps = (brouillon.corps ?? '').split('\n')[0] ?? '';
  const formuleALaMain = brouillon.appel != null
    && sansEspaces(premiereLigneDuCorps) !== sansEspaces(brouillon.appel.formule);
  /** La première ligne remplacée par `nouvelle` (le reste du corps intact), à fondre dans UNE mise à jour. */
  const avecFormule = (nouvelle: string): Partial<BrouillonEcran> | null => {
    const appel = brouillon.appel;
    if (!appel || editeur.current === null) return null;
    const v = editeur.current.remplacerPremiereLigne(premiereLigneDuCorps, nouvelle);
    return v === null ? null : { corpsHtml: v.html, corps: v.texte, appel: { ...appel, formule: nouvelle } };
  };
  const modifierA = (a: string[]): void => {
    const appel = brouillon.appel;
    if (appel && !formuleALaMain) {
      const nouvelle = formulePour(a, appel.civilites);
      if (sansEspaces(nouvelle) !== sansEspaces(appel.formule)) {
        const maj = avecFormule(nouvelle);
        if (maj !== null) { modifier({ a, ...maj }); return; }
      }
    }
    modifier({ a });
  };

  /* ══ 🔴🔴 LOT RATTACHER-EN-ECRIVANT — LA MODALE « RATTACHER CE MAIL À… » ═════════════════════════════════════
     Demande d'Arno : « dès qu'une adresse est VALIDÉE dans À, Cc ou Cci […] une modale s'ouvre au centre de
     l'écran ». Trois états, et chacun répond à une contrainte nommée de la demande. */
  /**
   * La modale est-elle ouverte ?
   *
   * 🔴🔴 LOT CLASSER-AVANT-ENVOI — ELLE NE S'OUVRE PLUS QU'À LA DEMANDE. Demande d'Arno, mot pour mot :
   * « Saisir ou valider une adresse dans À / Cc / Cci n'ouvre PLUS la modale “Rattacher ce mail à…”. On écrit
   * son mail normalement. […] la modale ne s'ouvre qu'au clic sur le gros bouton rouge “Rattacher” (ou sur la
   * case verte “Rattaché” pour modifier). »
   *
   * CE QU'IL Y AVAIT ICI, ET QUI A ÉTÉ RETIRÉ : un effet qui ouvrait la fenêtre dès qu'un nouvel ensemble de
   * destinataires était validé, avec la référence `dejaProposePour` qui l'empêchait de boucler. Les deux
   * disparaissent ensemble — la seconde n'existait que pour contenir la première.
   */
  const [rattacherOuvert, setRattacherOuvert] = useState(false);
  /**
   * LOT PUCE-COHERENTE-AVEC-RATTACHEMENT-TOUTES-FAMILLES — À LA FERMETURE DE LA MODALE, ce qui attend encore a été VU :
   * un bien d'office qu'on vient d'y décocher ne fait pas repulser le bouton (la puce, elle, reste en contour). Calculé
   * ICI, après l'effet du recalcul des cibles (déclaré plus haut, donc joué avant) : les refus qu'il vient de noter
   * sont lus frais.
   */
  const modaleEtaitOuverte = useRef(false);
  useEffect(() => {
    if (modaleEtaitOuverte.current && !rattacherOuvert) {
      const encore = adressesEnAttente(adressesDesChamps, biensClients, contexteAspect,
        { actif: ajoutOfficeActif, refuses: refusesAuto.current });
      if (encore.length > 0) setVusALaModale((v) => new Set([...v, ...encore.map((c) => c.adresse)]));
    }
    modaleEtaitOuverte.current = rattacherOuvert;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seul le passage ouvert → fermé compte.
  }, [rattacherOuvert]);
  /**
   * ══ 🔴🔴 LOT CLASSER-DEUX-BOUTONS — « INTERNE » A QUITTÉ L'ÉTAT REACT POUR LE BROUILLON ══════════════════
   *
   * Il ne peut pas être POSÉ tout de suite : la marque porte sur un ÉCHANGE, et un message neuf n'en a pas
   * encore — c'est l'envoi qui le crée. L'INTENTION, elle, appartient au brouillon, exactement comme les biens
   * cochés : elle s'enregistre avec lui et se retrouve à sa réouverture (demande d'Arno).
   *
   * 🔴 CE QU'ELLE ÉTAIT, ET QUI SE PERDAIT : un `useState` local. Fermer la fenêtre, ou recharger la page,
   * effaçait la décision SANS RIEN DIRE — on rouvrait le brouillon et « Interne » n'avait jamais existé.
   *
   * ⚠️ `interneVoulu` RESTE LE NOM LU PARTOUT AILLEURS dans ce fichier (l'envoi s'en sert) : seule sa SOURCE
   * change. Renommer aurait touché huit endroits pour ne rien apprendre à personne.
   */
  const interneVoulu = brouillon.interne === true;
  const setInterneVoulu = (v: boolean) => modifier({ interne: v });

  /**
   * ══ 🔴 « RÉINITIALISER » — REVENIR À L'ÉTAT INITIAL, PROPOSITIONS RECALCULÉES ════════════════════════════
   *
   * Demande d'Arno : « il revient à l'état initial (les deux boutons), comme si rien n'avait été cliqué. Les
   * propositions de l'automatisation sont recalculées depuis les destinataires actuels, avec le même
   * pré-cochage qu'au départ. »
   *
   * 🔴 LA CLÉ DE MONTAGE DE LA MODALE CHANGE, et c'est ce qui fait le « recalculées ». Sans elle, la modale
   * rouverte garderait sa mémoire : les biens trouvés à la main y seraient encore, et la pré-coche — posée une
   * seule fois au chargement, exprès — ne serait pas refaite. On la remonte donc à neuf.
   *
   * ⚠️ IL NE ROUVRE RIEN. « Réinitialiser » puis voir la fenêtre resurgir aussitôt serait hostile : on vient
   * justement de dire qu'on ne voulait pas de ce classement. Elle se rouvre au clic sur « Rattacher », et
   * depuis le lot CLASSER-AVANT-ENVOI, c'est la SEULE façon de l'ouvrir.
   *
   * 🔴 LOT CLASSER-AVANT-ENVOI — IL DÉFAIT AUSSI L'HÉRITAGE « hors gestion ». Une réponse dans une conversation
   * déjà marquée naît verte ; « Réinitialiser » doit la ramener aux deux boutons comme pour les deux autres
   * états, sinon la case resterait verte et le mot « Réinitialiser » ne voudrait rien dire.
   */
  const [versionRattachement, setVersionRattachement] = useState(0);
  const reinitialiserClassement = () => {
    onChange({ ...brouillon, cibles: [], interne: false, horsGestion: false });
    setVersionRattachement((v) => v + 1);
  };

  /**
   * ══ 🔴 LES DESTINATAIRES VALIDÉS — ce dont le moteur déduit les biens ═══════════════════════════════════════
   *
   * `brouillon.a/cc/cci` ne changent QUE lorsqu'une adresse est réellement ajoutée — par Entrée, par une virgule,
   * en quittant le champ, ou en choisissant dans la liste. C'est `ChampDestinataires` qui le tient depuis le lot
   * BROUILLONS-GMAIL : le pré-chargement ci-dessous ne part donc jamais à chaque frappe d'adresse.
   */
  const destinatairesValides = [...brouillon.a, ...brouillon.cc, ...brouillon.cci]
    .map((x) => x.trim().toLowerCase()).filter((x) => x !== '');
  const cleDestinataires = [...new Set(destinatairesValides)].sort().join(',');

  /**
   * ══ 🔴🔴 LOT CLASSER-AVANT-ENVOI — LES PROPOSITIONS, CALCULÉES EN ARRIÈRE-PLAN ══════════════════════════════
   *
   * Demande d'Arno : « Les propositions continuent d'être calculées en arrière-plan à partir des destinataires
   * (pour être prêtes et pré-cochées), mais la modale ne s'ouvre qu'au clic sur le gros bouton rouge. »
   *
   * 🔴 C'EST LA CONTREPARTIE EXACTE DE L'OUVERTURE AUTOMATIQUE RETIRÉE. Tant que la fenêtre surgissait seule,
   * elle chargeait pendant qu'on la lisait. Ouverte à la demande, un « Lecture des biens possibles… » d'une
   * seconde à chaque clic ferait du geste principal une attente — et le but de ce lot est qu'on classe TOUJOURS.
   *
   * 🔴 SUR LES DESTINATAIRES, ET SUR EUX SEULS (ce sont les mots d'Arno). L'objet et le corps entrent bien dans
   * la question posée au serveur — le moteur y cherche une adresse ou un n° de lot —, mais ils ne RELANCENT pas
   * la lecture : sinon on émettrait une requête par phrase écrite. La modale, elle, rafraîchit en silence à son
   * ouverture, avec le texte du moment : on montre tout de suite, et on complète ensuite.
   *
   * ⚠️ APRÈS UN DÉLAI DE CALME, comme toutes les lectures différées du module : coller cinq adresses d'un coup
   * ne doit pas faire cinq lectures.
   *
   * ⚠️ UN ÉCHEC EST SILENCIEUX ET SANS CONSÉQUENCE : la modale chargera elle-même à l'ouverture, exactement
   * comme avant ce lot. Un pré-chargement est une avance, jamais une dépendance.
   */
  const [prechargeClassement, setPrecharge] =
    useState<{ cle: string; contexte: ContexteRedaction } | null>(null);
  /**
   * ⚠️ L'OBJET ET LE CORPS SONT LUS DANS UNE RÉFÉRENCE, jamais dans les dépendances de l'effet : les y mettre
   * relancerait la lecture à chaque phrase écrite. Le ref suit le brouillon DANS UN EFFET — React interdit
   * d'écrire un ref pendant le rendu, et le faire quand même casse le rendu concurrent.
   */
  const texteCourant = useRef({ objet: brouillon.objet, corps: brouillon.corps });
  useEffect(() => {
    texteCourant.current = { objet: brouillon.objet, corps: brouillon.corps };
  }, [brouillon.objet, brouillon.corps]);
  useEffect(() => {
    if (contexte.classementDisponible !== true || cleDestinataires === '') { setPrecharge(null); return undefined; }
    let vivant = true;
    const minuteur = setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch('/api/admin/gestion/classement', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              destinataires: cleDestinataires.split(','),
              objet: texteCourant.current.objet, corps: texteCourant.current.corps, pieces: [],
            }),
          });
          const d = (await res.json()) as { etat?: string; contexte?: ContexteRedaction };
          if (!vivant || d.etat !== 'ok' || d.contexte === undefined) return;
          setPrecharge({ cle: cleDestinataires, contexte: d.contexte });
        } catch { /* silencieux : la modale chargera d'elle-même */ }
      })();
    }, DELAI_PRECHARGE_CLASSEMENT_MS);
    return () => { vivant = false; clearTimeout(minuteur); };
  }, [cleDestinataires, contexte.classementDisponible]);


  /**
   * ══ LE CORPS À L'OUVERTURE, EN HTML ══════════════════════════════════════════════════════════════════════════
   * Trois cas, dans cet ordre :
   *   ① le brouillon a DÉJÀ du HTML (rouvert, ou déjà tapé) → on le reprend tel quel ;
   *   ② on connaît la signature GMAIL en HTML → le corps naît vide, deux lignes, puis la signature AVEC son logo,
   *      comme dans Gmail. Le curseur se pose au-dessus (voir `autoFocus`) ;
   *   ③ à défaut → le corps texte converti, c'est-à-dire le comportement d'avant ce lot.
   *
   * ⚠️ CALCULÉ UNE SEULE FOIS PAR BROUILLON (`useMemo` sur sa clé) : recalculé à chaque rendu, il remonterait
   * l'éditeur et effacerait ce qu'on est en train d'écrire.
   */
  const cleCorps = `${voieCle}:${brouillon.id ?? 'neuf'}:${brouillon.repondALeMessageId ?? 0}`;

  /**
   * ══ 🔴🔴 LOT MAIL-PREREMPLI-TEXTE-B-ET-NOM-DANS-OBJET — LE CURSEUR À LA FIN DE L'OBJET, UNE FOIS ════════════════════
   * Remplace « XXXXXXXX sélectionné » (lot MAIL-SYNDIC-PREREMPLI). CE QU'IL FAISAIT AVANT, mesuré dans Chrome sur
   * l'application réelle : la sélection était rattachée à la CLÉ du brouillon, qui contient son numéro ; au premier
   * enregistrement (la première adresse validée), le numéro arrivait, la clé changeait, et le curseur était repris
   * dans l'objet avec « XXXXXXXX » sélectionné — la frappe suivante l'écrasait. Désormais : UNE fois par fenêtre
   * (`ouvertureFaite`), jamais rejoué, et RIEN n'est sélectionné. Jamais dans une fenêtre réduite : prendre le
   * curseur, c'est la montrer.
   */
  const champObjet = useRef<HTMLInputElement | null>(null);
  const miroirObjet = useRef<HTMLDivElement | null>(null);
  /**
   * ══ 🔴 LOT OBJET-CARTOUCHE-NOM-SELON-PROFIL-GESTION, POINT 1 — EFFACER LE CARTOUCHE EN UN CLIC ════════════════════
   * Un clic sur le nom surligné retire le CARTOUCHE seulement : le nom reste écrit, l'objet prend un aspect uniforme, le
   * curseur va où l'on a cliqué (le navigateur le pose ; rien n'est sélectionné, rien n'est effacé). Le cartouche ne
   * revient plus dans cette fenêtre, même si l'on modifie l'objet. État d'ÉCRAN : rien n'est enregistré pour autant
   * (un clic n'est pas une modification du brouillon). Au survol du nom : « Cliquer pour valider le nom ».
   */
  const [cartoucheValide, setCartoucheValide] = useState(false);
  const [surLeCartouche, setSurLeCartouche] = useState(false);
  const clicSurLeCartouche = useRef(false);
  const dansLeCartouche = (x: number, y: number): boolean => {
    const r = miroirObjet.current?.querySelector('.red-objet-nom')?.getBoundingClientRect();
    return r !== undefined && r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  const ouvertureFaite = useRef(false);
  /** Le surlignage est dessiné SOUS le champ (`miroirObjet`) : il défile avec lui. */
  const calerMiroir = (): void => {
    if (miroirObjet.current !== null && champObjet.current !== null) miroirObjet.current.scrollLeft = champObjet.current.scrollLeft;
  };
  useEffect(() => {
    if (!brouillon.curseurEnFinDObjet || reduite || ouvertureFaite.current) return;
    const champ = champObjet.current;
    if (champ === null) return;
    ouvertureFaite.current = true;
    /* ⚠️ SANS DÉFILEMENT de la fenêtre : l'objet est en haut d'une fenêtre qu'on vient d'ouvrir (le défilement que le
       focus déclenche faisait glisser « De : … » sous la barre de titre — mesuré dans Chrome). */
    champ.focus({ preventScroll: true });
    const fin = champ.value.length;
    champ.setSelectionRange(fin, fin);
    /* MESURÉ DANS CHROME (fiche du 25 rue Edith Cavell) : le focus fait défiler le champ jusqu'au curseur, et le nom
       surligné, en tête, sortait de la vue — alors qu'il est là pour attirer l'œil. Le curseur RESTE à la fin ; seul
       l'affichage revient au début, maintenant et au prochain dessin. La première frappe ramène la vue au curseur. */
    champ.scrollLeft = 0;
    calerMiroir();
    requestAnimationFrame(() => { champ.scrollLeft = 0; calerMiroir(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- geste d'ouverture : fait une fois, jamais rejoué.
  }, [brouillon.curseurEnFinDObjet, reduite]);
  const corpsInitialHtml = useMemo(() => {
    if ((brouillon.corpsHtml ?? '').trim() !== '') return brouillon.corpsHtml as string;
    const sig = (contexte.signatureHtml ?? '').trim();
    if (sig !== '') return `<p><br /></p><p><br /></p>${sig}`;
    return texteVersHtml(brouillon.corps);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- volontaire : SEUL un changement de brouillon doit
    //   reconstruire le corps initial. Le suivre ferait remonter l'éditeur à chaque frappe.
  }, [cleCorps]);

  // ── ENREGISTREMENT AUTOMATIQUE. 🔴 Il n'envoie JAMAIS rien : la route des brouillons n'importe aucun chemin
  //    d'envoi (un test statique le vérifie). On attend que la frappe se calme — enregistrer à chaque lettre ferait
  //    une requête par caractère.
  /**
   * ══ 🔴 LOT BROUILLON-SILENCIEUX — LE BROUILLON TEL QU'IL EST NÉ ═══════════════════════════════════════════════
   * Gardé à l'ouverture, et jamais remplacé ensuite : c'est l'étalon auquel on compare pour savoir si quelqu'un a
   * réellement saisi quelque chose. Une réponse naît remplie (objet « Re: … », destinataire, signature) — sans cet
   * étalon, « ce n'est pas vide » se confondait avec « on a écrit », et ouvrir puis fermer « Répondre » laissait un
   * brouillon derrière soi. Mes essais du lot précédent en ont créé douze.
   *
   * ⚠️ `useRef` ET NON `useState` : c'est une mémoire, pas un affichage. Et il n'est repris QUE lorsque l'éditeur
   * change de brouillon (autre voie, autre message) — s'il suivait le brouillon courant, l'écart serait toujours
   * nul et la règle ne dirait plus rien.
   */
  const origine = useRef<BrouillonEcran>(brouillon);
  const cleBrouillon = `${voieCle}:${brouillon.filId ?? 0}:${brouillon.repondALeMessageId ?? 0}`;
  const cleOrigine = useRef(cleBrouillon);
  if (cleOrigine.current !== cleBrouillon) { cleOrigine.current = cleBrouillon; origine.current = brouillon; }

  /**
   * A-t-on saisi quelque chose ? La seule question qui décide qu'un brouillon mérite d'exister.
   *
   * ══ 🔴 LES PIÈCES D'UN BROUILLON ROUVERT NE SONT PAS UNE SAISIE ═══════════════════════════════════════════════
   *
   * DÉFAUT VU À L'ÉCRAN LE 29/09/2026, une minute après avoir livré la réouverture : rouvrir un brouillon qui
   * portait quatorze pièces suffisait à le FAIRE REMONTER EN TÊTE DE LISTE. « Joindre est une saisie » (lot
   * EDITEUR-PJ) est vrai quand on vient de joindre ; appliqué à des pièces DÉJÀ LÀ, il déclarait « touché » un
   * brouillon qu'on avait seulement ouvert, l'enregistrement automatique repartait, et `maj_le` était réécrite.
   * On changeait la date de dernière modification d'un travail qu'on venait de regarder.
   *
   * ⚠️ RIEN N'EST PERDU POUR AUTANT : une pièce ajoutée à un brouillon rouvert est écrite par SA propre route
   * (`POST …/pieces`), qui n'attend pas l'enregistrement du texte. Et modifier le texte, l'objet ou un
   * destinataire rend bien « touché » — c'est la comparaison au contenu rouvert qui le dit.
   */
  /**
   * 🔴 LOT BROUILLONS-GMAIL — LA RÈGLE D'ARNO, AJOUTÉE À CELLE-CI : « au moins un destinataire, un objet, du texte
   * hors signature ou une pièce jointe ». Les deux tiennent ensemble, et il en faut DEUX :
   *   · `brouillonTouche` répond « quelqu'un a-t-il modifié ce que j'avais pré-rempli ? » — c'est ce qui empêche
   *     une réponse, née remplie, de se croire écrite ;
   *   · `brouillonAQuelqueChose` répond « reste-t-il quelque chose à garder ? » — c'est ce qui empêche un
   *     surlignage posé sur la signature de créer un brouillon vide (défaut vu en base le 29/09 au matin, n° 51).
   */
  const touche = brouillonTouche(origine.current, brouillon, brouillon.repris !== true && piecesJointes > 0)
    && brouillonAQuelqueChose(brouillon, origine.current, brouillon.repris !== true && piecesJointes > 0);

  const aEnregistrer = useRef<BrouillonEcran>(brouillon);
  // Le ref suit le brouillon DANS UN EFFET, jamais pendant le rendu : React interdit d'écrire un ref au rendu, et
  //   le faire quand même casse le rendu concurrent (l'état lu n'est alors plus celui qu'on affiche).
  useEffect(() => { aEnregistrer.current = brouillon; }, [brouillon]);
  /** Le même jugement, lisible par l'effet différé — qui s'exécute bien après le rendu qui l'a armé. */
  const toucheRef = useRef(touche);
  useEffect(() => { toucheRef.current = touche; }, [touche]);

  /**
   * ══════════════════════════════════════════════════════════════════════════════════════════════════════════════
   * 🔴🔴 LOT BROUILLONS-GMAIL — L'ENREGISTREMENT EN CONTINU. CE QU'IL REMPLACE, MESURÉ AVANT D'Y TOUCHER :
   *
   *   · minuterie de 1 200 ms (premier enregistrement observé à +1,6 s) ;
   *   · RIEN à la fermeture, à la réduction, au rechargement ni à la fermeture de l'onglet — pas un `pagehide` ;
   *   · aucun indicateur ;
   *   · et un DOUBLON systématique : un brouillon neuf partait DEUX fois (+1,6 s puis +3,6 s), parce que recevoir
   *     son identifiant changeait l'état du brouillon, donc relançait la minuterie.
   *
   * 🔴 LA SIGNATURE TUE LE DOUBLON. On compare ce qu'on s'apprête à écrire à ce qu'on a écrit : un identifiant qui
   * arrive, une citation qu'on replie, un déplacement à l'écran ne changent rien et n'écrivent donc rien.
   *
   * 🔴 DEUX DÉLAIS. Deux secondes après la frappe ; un quart de seconde pour un geste discret (destinataire, objet,
   * pièce) — ce sont ceux qu'on oublie d'enregistrer parce qu'on ferme dans la foulée.
   * ══════════════════════════════════════════════════════════════════════════════════════════════════════════════
   */
  const [etatEnreg, setEtatEnreg] = useState<EtatEnregistrement>('repos');
  /** La signature de ce qui est DÉJÀ en base. `null` = rien n'y est encore. */
  const signatureEcrite = useRef<string | null>(brouillon.repris === true ? signatureBrouillon(brouillon) : null);
  /** Un envoi en cours : on ne s'enchevêtre pas, et la fermeture peut l'attendre. */
  const envoiEnCours = useRef<Promise<void> | null>(null);
  /**
   * 🔴🔴 LOT REPONDRE-TRANSFERER-SANS-PERTE — LE BROUILLON EN BASE SUIT LE CHANGEMENT DE MODE.
   *   · `ecrireLaVoie` : un brouillon qui existe déjà en base (rouvert, ou enregistré) s'écrit au changement de mode
   *     même si rien d'autre n'a bougé — sinon il garderait l'ancien mode, et le rouvrir le ramènerait ;
   *   · `relirePiecesApres` : passé en Transférer, c'est cet enregistrement qui reprend les pièces du message
   *     d'origine (route des brouillons) — la zone des pièces les relit ensuite.
   */
  const ecrireLaVoie = useRef(false);
  const relirePiecesApres = useRef(false);

  const corpsPourEnvoi = useCallback((b: BrouillonEcran) => JSON.stringify({
    id: b.id, filId: b.filId, repondAMessageId: b.repondALeMessageId, voie: b.voie,
    a: b.a, cc: b.cc, cci: b.cci, objet: b.objet, corps: b.corps, citation: b.citation,
    // 🔴 LOT EDITEUR-PJ — LA MISE EN FORME PART AVEC : sans elle un brouillon rouvert revient en texte brut.
    corpsHtml: b.corpsHtml ?? null,
    /**
     * 🔴🔴 LOT CLASSER-DEUX-BOUTONS — LE CLASSEMENT PART AVEC, LUI AUSSI. Sans ces deux lignes, la colonne
     * existe, la route sait l'écrire, et rien ne lui arrive : le travail de classement se perd aussi sûrement
     * qu'avant la migration. C'est le pendant exact de `corpsHtml` ci-dessus, et le même défaut qu'il a réparé.
     */
    cibles: b.cibles ?? [],
    interne: b.interne === true,
    /**
     * 🔴 LOT CLASSER-AVANT-ENVOI — ET L'HÉRITAGE « HORS GESTION », pour la même raison exactement : un brouillon
     * rouvert doit retrouver sa case verte, sans quoi il faudrait reclasser un courrier déjà classé. Sans la
     * migration 289, la route l'ignore — et le bloc l'annonce.
     */
    horsGestion: b.horsGestion === true,
    /* 🔴 LOT COMPOSEUR-FENETRE-COMPLETE — la portée et les biens du suivi de fond décochés, gardés avec le brouillon. */
    rattachement: b.rattachement ?? null,
  }), []);

  /**
   * ENREGISTRE MAINTENANT, si et seulement s'il y a quelque chose de neuf à écrire.
   *
   * ⚠️ `auVol` = on part (fermeture d'onglet, changement de page) : la requête doit SURVIVRE à la page. `keepalive`
   * le garantit pour un corps de cette taille ; `sendBeacon` prend le relais si le navigateur refuse. On ne lit
   * alors pas la réponse — il n'y a plus personne pour l'entendre.
   */
  const enregistrerMaintenant = useCallback(async (auVol = false): Promise<void> => {
    if (!contexte.schemaPret || !contexte.peutEnvoyer) return;
    if (!toucheRef.current && !ecrireLaVoie.current) return;
    const b = aEnregistrer.current;
    const signature = signatureBrouillon(b);
    if (signature === signatureEcrite.current) return;
    const corps = corpsPourEnvoi(b);

    if (auVol) {
      // On marque AVANT de partir : la page peut disparaître à l'instant qui suit.
      signatureEcrite.current = signature;
      try {
        const envoye = globalThis.fetch !== undefined && await Promise.resolve(
          fetch('/api/admin/gestion/brouillons', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps, keepalive: true,
          }).then(() => true, () => false));
        if (!envoye && typeof navigator !== 'undefined' && navigator.sendBeacon) {
          navigator.sendBeacon('/api/admin/gestion/brouillons', new Blob([corps], { type: 'application/json' }));
        }
      } catch { /* on part : il n'y a plus d'écran pour recevoir un message d'échec */ }
      return;
    }

    setEtatEnreg('enregistrement');
    const promesse = (async () => {
      try {
        const res = await fetch('/api/admin/gestion/brouillons', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps,
        });
        const d = (await res.json().catch(() => ({}))) as { brouillon?: { id: number } };
        if (!res.ok || !d.brouillon) { setEtatEnreg('echec'); return; }
        signatureEcrite.current = signature;
        ecrireLaVoie.current = false;
        if (relirePiecesApres.current) { relirePiecesApres.current = false; setVersionPieces((v) => v + 1); }
        if (aEnregistrer.current.id === null) {
          // ⚠️ L'identifiant remonte, et il ne relance RIEN : il ne fait pas partie de la signature.
          aEnregistrer.current = { ...aEnregistrer.current, id: d.brouillon.id };
          onChange(aEnregistrer.current);
        }
        setEtatEnreg('enregistre');
      } catch {
        setEtatEnreg('echec');
      } finally {
        envoiEnCours.current = null;
      }
    })();
    envoiEnCours.current = promesse;
    return promesse;
  }, [contexte.schemaPret, contexte.peutEnvoyer, corpsPourEnvoi, onChange]);

  /** La minuterie : deux secondes après la frappe, un quart de seconde après un geste. */
  const precedent = useRef<BrouillonEcran | null>(null);
  useEffect(() => {
    const sorte = sorteDuChangement(precedent.current, brouillon);
    precedent.current = brouillon;
    if (sorte === 'aucun') return undefined;
    if (signatureBrouillon(brouillon) === signatureEcrite.current) return undefined;
    const t = setTimeout(() => { void enregistrerMaintenant(); }, delaiPour(sorte));
    return () => clearTimeout(t);
  }, [brouillon, enregistrerMaintenant]);

  /**
   * 🔴 ON PART : LA PAGE SE FERME, SE RECHARGE, OU PASSE AU SECOND PLAN. C'est LE moment que l'ancien code ne
   * couvrait pas du tout — deux secondes de frappe non enregistrées disparaissaient avec l'onglet.
   *
   * ⚠️ `pagehide` ET `visibilitychange`, LES DEUX. Safari (et iOS surtout) ne déclenche pas toujours `pagehide`
   * quand on change d'application ; `visibilitychange` vers « caché » est le seul signal fiable dans ce cas.
   * `beforeunload` n'est pas employé : il sert à POSER UNE QUESTION, et nous n'en posons aucune.
   */
  /** 🔴 RÉDUIRE ENREGISTRE. On replie la fenêtre pour y revenir plus tard : « plus tard » suppose que c'est gardé. */
  const reduiteAvant = useRef(reduite);
  useEffect(() => {
    const passeAReduite = reduite && !reduiteAvant.current;
    reduiteAvant.current = reduite;
    if (passeAReduite) void enregistrerMaintenant();
  }, [reduite, enregistrerMaintenant]);

  useEffect(() => {
    const partir = () => { void enregistrerMaintenant(true); };
    const surVisibilite = () => { if (document.visibilityState === 'hidden') partir(); };
    window.addEventListener('pagehide', partir);
    document.addEventListener('visibilitychange', surVisibilite);
    return () => {
      window.removeEventListener('pagehide', partir);
      document.removeEventListener('visibilitychange', surVisibilite);
    };
  }, [enregistrerMaintenant]);

  /**
   * ══ 🔴 FERMER : UN BROUILLON REDEVENU VIDE EST ABANDONNÉ ══════════════════════════════════════════════════════
   * On écrit trois lignes, on les efface, on ferme : il ne doit rien rester. L'abandon est le geste EXISTANT de la
   * route (`DELETE`), qui date la ligne et ne supprime rien — elle reste en base, consultable.
   *
   * 🔴 ET UN BROUILLON AVEC DU CONTENU N'EST JAMAIS PERDU : on n'abandonne QUE si rien n'a été saisi. En cas de
   * doute — l'appel échoue, le réseau tombe — on ferme quand même et on ne touche à rien. Perdre un brouillon écrit
   * serait bien pire que d'en laisser un vide.
   */
  /**
   * ══ JOINDRE UN FICHIER VENU DU DRIVE ═════════════════════════════════════════════════════════════════════════
   * Les octets sont déjà chez nous (la route les a lus, APRÈS avoir vérifié que le fichier n'est pas sous
   * « Documents clients scannés »). On les dépose par la MÊME porte que les pièces venues du Mac : la route des
   * pièces d'un brouillon. Un second chemin de dépôt aurait deux limites de taille, deux listes d'extensions et,
   * un jour, deux comportements.
   *
   * ⚠️ IL FAUT UN BROUILLON EN BASE pour y attacher une pièce. Si l'enregistrement automatique n'a pas encore eu
   * lieu, on le DIT plutôt que de perdre le fichier en silence.
   */
  /**
   * ══ 🔴 LOT EDITEUR-PJ — LE BROUILLON EST CRÉÉ À LA DEMANDE ════════════════════════════════════════════════════
   *
   * LE DÉFAUT, CONSTATÉ PAR ARNO : « Joindre un fichier » restait grisé avec « Le brouillon s'enregistre… », et ne
   * s'activait JAMAIS. Ce n'était pas une lenteur, c'était une impasse. L'enregistrement automatique ne part que si
   * quelque chose a été SAISI (règle du lot BROUILLON-SILENCIEUX, qui évite de semer des brouillons vides à chaque
   * ouverture) — or sur un message neuf, on veut souvent joindre AVANT d'écrire. Les deux règles se contredisaient,
   * et c'est l'attente qui perdait : le message promettait un enregistrement qui n'arriverait pas.
   *
   * 🔴 LA SORTIE N'EST PAS DE RELÂCHER LA RÈGLE — ce serait recréer les brouillons fantômes. C'est de dire que
   * JOINDRE EST UNE SAISIE : on ne joint pas un fichier par accident. Le brouillon est donc créé À CE MOMENT-LÀ,
   * parce qu'il y a désormais quelque chose à garder.
   *
   * ⚠️ RÉENTRANT : deux clics rapprochés ne doivent pas créer deux brouillons. La promesse en cours est mémorisée
   * et partagée — le second appel attend le premier au lieu d'en lancer un second.
   */
  const creationEnCours = useRef<Promise<number | null> | null>(null);
  const assurerBrouillon = useCallback(async (): Promise<number | null> => {
    const deja = aEnregistrer.current.id ?? brouillon.id;
    if (deja !== null) return deja;
    if (creationEnCours.current !== null) return creationEnCours.current;
    const p = (async (): Promise<number | null> => {
      const b = aEnregistrer.current;
      try {
        const res = await fetch('/api/admin/gestion/brouillons', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: null, filId: b.filId, repondAMessageId: b.repondALeMessageId, voie: b.voie,
            a: b.a, cc: b.cc, cci: b.cci, objet: b.objet, corps: b.corps, citation: b.citation,
            corpsHtml: b.corpsHtml ?? null,
          }),
        });
        const d = (await res.json().catch(() => ({}))) as { brouillon?: { id: number } };
        if (!res.ok || !d.brouillon) return null;
        onChange({ ...aEnregistrer.current, id: d.brouillon.id });
        aEnregistrer.current = { ...aEnregistrer.current, id: d.brouillon.id };
        return d.brouillon.id;
      } catch {
        return null;
      } finally {
        creationEnCours.current = null;
      }
    })();
    creationEnCours.current = p;
    return p;
  }, [brouillon.id, onChange]);

  /**
   * ══ 🔴🔴 LOT TRANSFERT-AVEC-PIECES — UN TRANSFERT NAÎT AVEC SES PIÈCES ═════════════════════════════════════
   *
   * ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
   * CONSTAT D'ARNO (03/10/2026) : « Transférer sur un mail reçu avec pièces ouvre l'éditeur SANS AUCUNE pièce
   * jointe. »
   *
   * 🔴 LA CAUSE, ET ELLE N'EST PAS CELLE QU'ON CROIT. La reprise des pièces existait, et elle marchait : le
   * brouillon 101 (transfert du message 57429) porte bien ses 3 pièces en base. Mais elle est faite par
   * l'ENREGISTREMENT du brouillon — et un brouillon qu'on vient d'ouvrir n'est pas encore enregistré
   * (`id: null`). Tant qu'on n'avait pas tapé une lettre, il n'existait pas, donc ses pièces non plus, et la
   * zone des pièces jointes était vide. On fermait l'éditeur en croyant que le transfert ne les emportait pas.
   *
   * 🔴 D'OÙ CET APPEL, ET SEULEMENT POUR UN TRANSFERT. Répondre et Répondre à tous ne reprennent RIEN (règle
   * d'Arno, comme Gmail) : leur créer un brouillon d'avance poserait une ligne vide dans « Brouillons » pour un
   * message qu'on n'a pas commencé à écrire. Un transfert, lui, a déjà un contenu — les pièces.
   *
   * ⚠️ UNE SEULE FOIS, ET SEULEMENT SUR UN BROUILLON NEUF : `brouillon.id === null` le dit, et `assurerBrouillon`
   * est de toute façon idempotent (il rend l'identifiant existant, et sérialise les créations concurrentes).
   */
  const transfertNeuf = brouillon.voie === 'transferer' && brouillon.id === null
    && brouillon.repondALeMessageId !== null;
  useEffect(() => {
    if (!transfertNeuf) return;
    void assurerBrouillon();
  }, [transfertNeuf, assurerBrouillon]);

  /**
   * ══ 🔴🔴 LOT REPONDRE-TRANSFERER-SANS-PERTE — CHANGER DE MODE, ICI, SANS RIEN PERDRE ════════════════════════════
   *
   * Arno : « passer librement entre Répondre / Répondre à tous / Transférer, dans n'importe quel ordre et autant de
   * fois que je veux, SANS JAMAIS perdre ce que j'ai déjà écrit ».
   *
   * 🔴 LA DÉCISION EST DANS `changerDeVoie` (module PUR, éprouvé sans écran) : elle retire ce que l'application avait
   * rempli pour l'ancien mode, garde tout ce que la personne a fait, applique le nouveau mode.
   *
   * 🔴 LE MÊME BROUILLON CONTINUE : même numéro, même éditeur de texte (les clés lisent le mode de naissance), même
   * zone de pièces. L'ÉTALON « a-t-on écrit ? » change de mode avec lui : basculer seul n'est pas écrire, et un
   * brouillon où l'on n'a rien tapé reste abandonné à la fermeture, comme avant ce lot.
   *
   * ⚠️ LE MESSAGE D'ORIGINE EST RELU s'il n'est pas déjà là (brouillon rouvert depuis la liste) — par la route de la
   * conversation, en lecture seule. S'il ne peut pas l'être, on le DIT et l'on ne touche à rien.
   */
  const [echecVoie, setEchecVoie] = useState<string | null>(null);
  const lireOrigineVoies = async (b: BrouillonEcran): Promise<OrigineVoies | null> => {
    if (b.origineVoies) return b.origineVoies;
    if (b.filId === null || b.repondALeMessageId === null) return null;
    try {
      const res = await fetch(`/api/admin/gestion/fils/${b.filId}/messages`, { cache: 'no-store' });
      if (!res.ok) return null;
      const d = (await res.json()) as { messages?: MessageDeFil[] };
      // ⚠️ `Number` des deux côtés : un identifiant bigint peut arriver en chaîne.
      const m = (d.messages ?? []).find((x) => Number(x.messageId) === Number(b.repondALeMessageId));
      if (m === undefined) return null;
      return {
        message: {
          messageId: Number(m.messageId), de: m.de, deNom: m.deNom, objet: m.objet, recuLe: m.recuLe,
          corps: m.corps ?? m.extrait, destA: m.destA, destCc: m.destCc, destinatairesFondus: m.destinatairesFondus,
        },
      };
    } catch {
      return null;
    }
  };
  const basculerVers = async (voie: VoieRedaction): Promise<void> => {
    if (!estBasculable(voie) || !estBasculable(brouillon.voie) || voie === brouillon.voie) return;
    if (etat.v !== 'ecriture' && etat.v !== 'echec') return;
    setEchecVoie(null);
    const org = await lireOrigineVoies(aEnregistrer.current);
    if (org === null) {
      setEchecVoie('Changement de mode impossible : le message d’origine n’a pas pu être relu. Rien n’a été modifié.');
      return;
    }
    // ⚠️ LE BROUILLON LE PLUS RÉCENT, pas celui de la fermeture : on a pu écrire pendant la relecture du message.
    const b = aEnregistrer.current;
    if (!estBasculable(b.voie) || b.voie === voie) return;
    const ctx = { adresseGestion: contexte.adresseGestion, signature: contexte.signature };
    const ch = changerDeVoie(b, voie as VoieBasculable, org, ctx);
    const etalon = origine.current;
    if (estBasculable(etalon.voie)) origine.current = { ...etalon, ...changerDeVoie(etalon, voie as VoieBasculable, org, ctx) };
    if (b.id !== null) {
      ecrireLaVoie.current = true;
      if (voie === 'transferer') relirePiecesApres.current = true;
    }
    if (ch.cc.length > 0) setAfficheCc(true);
    else if (b.cc.length > 0) setAfficheCc(false);
    if (ch.cci.length > 0) setAfficheCci(true);
    onChange({
      ...b, ...ch, origineVoies: org, voieDeNaissance: b.voieDeNaissance ?? b.voie,
      // Le surlignage du nom dans l'objet n'a plus de sens si le préfixe a bougé.
      ...(ch.objet !== b.objet && b.surlignageObjet != null ? { surlignageObjet: null } : {}),
    });
  };
  /** Un bouton du MAIL cliqué pendant que ce composeur est ouvert sur lui : même geste que le sélecteur. */
  const demandeVue = useRef(voieDemandee?.n ?? 0);
  useEffect(() => {
    if (voieDemandee == null || voieDemandee.n === demandeVue.current) return;
    demandeVue.current = voieDemandee.n;
    void basculerVers(voieDemandee.voie);
    const el = racine.current;
    if (typeof el?.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seule une NOUVELLE demande agit.
  }, [voieDemandee]);

  /**
   * ══ 🔴🔴 LOT ENVOI-ARRIERE-PLAN — JOINDRE UNE PIÈCE DU DRIVE, SANS ATTENDRE SES OCTETS ═══════════════════════
   *
   * On n'envoie plus que l'IDENTIFIANT Drive. Le serveur lit les métadonnées (un appel court), inscrit la pièce et
   * rend la main ; les octets sont tirés derrière, par le travailleur de fond. C'est ce qui rend le « Joindre »
   * suivant cliquable immédiatement — le constat d'Arno.
   *
   * 🔴 ON LÈVE EN CAS DE REFUS, et c'est délibéré : le sélecteur a marqué la pièce « ajoutée » par avance pour que
   * le clic suivant soit instantané. C'est l'exception qui lui dit de RETIRER cette marque. Rendre silencieusement
   * laisserait une pièce marquée jointe alors qu'elle ne l'est pas.
   */
  const joindreDepuisDrive = async (c: ChoixFichierDrive): Promise<void> => {
    const f = c.drive;
    if (!f) return;
    const id = await assurerBrouillon();
    if (id === null) throw new Error('Le brouillon n’a pas pu être créé : la pièce n’a pas été jointe.');

    const corps = new FormData();
    corps.append('drive', f.fichierId);
    if (f.dossierId) corps.append('driveDossier', f.dossierId);
    if (f.dossierNom) corps.append('driveDossierNom', f.dossierNom);

    const res = await fetch(`/api/admin/gestion/brouillons/${id}/pieces`, { method: 'POST', body: corps });
    const d = (await res.json().catch(() => ({}))) as { etat?: string; message?: string };
    if (d.etat !== 'ok') throw new Error(d.message ?? 'Cette pièce n’a pas pu être jointe.');
    // La zone des pièces se relit d'elle-même : on la remonte par la clé, comme après un dépôt ordinaire.
    setVersionPieces((v) => v + 1);
  };

  /**
   * ══ 🔴🔴 METTRE LE BROUILLON À LA CORBEILLE — LOT LECTURE-HTML-FIL-TROMBONE ═════════════════════════════════
   *
   * LE GESTE N'A PAS CHANGÉ : il date la ligne (`DELETE`), il n'efface rien en base — c'est ce qu'il faisait déjà.
   * CE QUI CHANGE, c'est qu'on peut désormais REVENIR : le brouillon apparaît dans la liste « Corbeille », d'où
   * « Réintégrer » le remet dans « Brouillons », réouvrable avec son contenu et ses pièces.
   *
   * 🔴 ET LES MOTS SUIVENT LE GESTE. « Supprimer le brouillon » promettait une destruction qui n'avait pas lieu —
   * un mot plus effrayant que la réalité fait hésiter devant un geste anodin, et fait douter de tous les autres.
   * L'infobulle dit maintenant « Mettre à la corbeille », et le compte rendu dit où il est allé.
   *
   * ⚠️ CE N'EST PAS LA CORBEILLE DE GMAIL, et on ne le laisse pas croire : nos brouillons ne sont jamais poussés
   * chez Google (voir `abandonnerBrouillon`). Le bloc de la liste le dit en toutes lettres.
   */
  const supprimerBrouillon = async (): Promise<void> => {
    const id = aEnregistrer.current.id ?? brouillon.id;
    /* 🔴 LOT BROUILLON-SANS-CLASSEMENT — la corbeille non plus n'exige rien : même règle, même module. */
    if (classementExigePour('corbeille')) return;
    setEnvoiRefuse(false);
    if (id !== null) {
      try { await fetch(`/api/admin/gestion/brouillons?id=${id}`, { method: 'DELETE' }); }
      catch { /* silence : on ferme de toute façon */ }
    }
    setSupprime(false);
    /**
     * 🔴 L'ÉDITEUR NE SE FERME PAS TOUT DE SUITE : il montre le bandeau « Annuler » pendant 10 secondes, puis se
     * ferme seul. C'est le même patron que la fenêtre d'annulation d'envoi, dix lignes plus haut — un geste dont
     * on peut revenir se défait LÀ OÙ IL A ÉTÉ FAIT, pas dans un coin de l'écran qu'il faut aller chercher.
     *
     * ⚠️ SANS IDENTIFIANT (brouillon jamais enregistré, donc jamais en base), il n'y a rien à réintégrer : on
     * ferme sans promettre un retour impossible.
     */
    if (id === null) { onGeste('Brouillon abandonné.', { compteurs: DELTA_BROUILLON_ABANDONNE }); onFerme(); return; }
    /**
     * 🔴 ET SANS LA MIGRATION 276, AUCUN BANDEAU : il n'y a pas de corbeille des brouillons, donc rien à
     * réintégrer. On ferme en disant ce qui s'est passé, exactement comme avant ce lot.
     */
    /* ⚠️ SANS LA MIGRATION 276 LE BROUILLON NE VA PAS EN CORBEILLE, il disparaît : le delta le dit, et c'est
       pour cela qu'il y a deux constantes plutôt qu'une. */
    if (!motsJeter.reversible) {
      onGeste(motsJeter.compteRendu, { compteurs: DELTA_BROUILLON_ABANDONNE });
      onFerme();
      return;
    }
    onGeste(motsJeter.compteRendu, { compteurs: DELTA_BROUILLON_CORBEILLE });
    setEtat({ v: 'jete', brouillonId: id });
  };

  /**
   * ══ 🔴🔴 LOT BROUILLON-ACCES-SUPPRESSION, POINT 2 — SUPPRIMER LE BROUILLON, POUR DE BON ═══════════════════════
   *
   * RÈGLE D'ARNO (07/10/2026) : « après confirmation, le brouillon est supprimé en base et dans Gmail (le même
   * chemin que celui qui l'a créé/mis à jour) […]. Le message reçu, ses pièces jointes, son statut et son
   * classement ne sont jamais touchés. Si la suppression dans Gmail échoue, afficher “Brouillon non supprimé dans
   * Gmail, réessayer” et garder le brouillon affiché. »
   *
   * 🔴 IL VIT À CÔTÉ DE LA CORBEILLE, il ne la remplace pas. `supprimerBrouillon` (juste au-dessus) MET À LA
   * CORBEILLE et promet un retour ; celui-ci EFFACE la ligne. Deux gestes, deux mots, et le mot « définitivement »
   * n'est que sur celui qui l'est — c'est ce qui permet de cliquer l'un ou l'autre sans hésiter.
   *
   * 🔴 L'ÉCHEC GARDE TOUT : le bandeau le dit, l'éditeur reste ouvert sur son brouillon, et la ligne n'a pas bougé
   * en base (le serveur tente Gmail AVANT d'effacer). « Réessayer » est donc une instruction tenable — le même
   * bouton, au même endroit, refait exactement le même geste.
   *
   * ⚠️ SANS IDENTIFIANT, IL N'Y A RIEN À SUPPRIMER EN BASE : le brouillon n'y est jamais entré. On ferme, et on le
   * dit avec les mêmes mots — l'écran n'a pas à expliquer une différence qui ne regarde que la base.
   */
  const supprimerDefinitivement = async (): Promise<void> => {
    const id = aEnregistrer.current.id ?? brouillon.id;
    setEchecGmail(null);
    /* 🔴🔴 LOT BROUILLON-SANS-CLASSEMENT — SUPPRIMER N'EXIGE AUCUN CLASSEMENT (Arno). La règle est lue dans le
       module pur, et non devinée ici : `classementExigePour('supprimer')` vaut `false`, et c'est la MÊME fonction
       qui dit `true` pour « envoyer ». Et l'avertissement du classement s'efface — il ne répond qu'à « Envoyer ». */
    if (classementExigePour('supprimer')) return;
    setEnvoiRefuse(false);
    if (id === null) {
      setSupprimeDef(false);
      onGeste(suiteSuppressionBrouillon('sans_objet').phrase, { compteurs: DELTA_BROUILLON_ABANDONNE });
      onFerme();
      return;
    }
    let reponse: { ok?: boolean; gmail?: SortGmailBrouillon; message?: string; erreur?: string };
    try {
      const res = await fetch(`/api/admin/gestion/brouillons?id=${id}&definitif=1`, { method: 'DELETE' });
      reponse = (await res.json().catch(() => ({}))) as typeof reponse;
    } catch {
      /* 🔴 LE RÉSEAU TOMBÉ SE TRAITE COMME UN ÉCHEC GMAIL : on ne sait pas ce qui a été fait, donc on ne promet
         rien et on garde le brouillon sous les yeux. Le pire serait de dire « supprimé » sans l'avoir vu. */
      setEchecGmail(suiteSuppressionBrouillon('echec').phrase);
      return;
    }
    const suite = suiteSuppressionBrouillon(reponse.gmail ?? (reponse.ok === true ? 'sans_objet' : 'echec'));
    if (reponse.ok !== true) {
      setEchecGmail(suite.garderAffiche ? suite.phrase : (reponse.erreur ?? 'Suppression impossible.'));
      return;
    }
    setSupprimeDef(false);
    /* 🔴 LE COMPTEUR « BROUILLONS » PERD UN, ET LA CORBEILLE N'EN GAGNE PAS : le brouillon n'y va pas. C'est
       exactement `DELTA_BROUILLON_ABANDONNE`, qui dit cela et rien de plus. */
    onGeste(reponse.message ?? suite.phrase, { compteurs: DELTA_BROUILLON_ABANDONNE });
    onFerme();
  };

  /**
   * ⚠️ LE MINUTEUR EST POSÉ DANS UN EFFET, jamais dans le gestionnaire de clic : posé là-bas, il survivrait au
   * démontage de la fenêtre (fermée à la main, écran changé) et fermerait quelque chose qui n'existe plus. Ici,
   * le nettoyage de l'effet l'emporte avec lui.
   */
  useEffect(() => {
    if (etat.v !== 'jete') return;
    minuteurJete.current = setTimeout(() => { minuteurJete.current = null; onFerme(); }, DUREE_JETE_MS);
    return () => {
      if (minuteurJete.current !== null) { clearTimeout(minuteurJete.current); minuteurJete.current = null; }
    };
  }, [etat, onFerme]);

  /** LE SORT DE LA CORBEILLE, depuis le bandeau. Le geste inverse, par la même porte. */
  const reintegrerLeBrouillon = async (id: number): Promise<void> => {
    if (minuteurJete.current !== null) { clearTimeout(minuteurJete.current); minuteurJete.current = null; }
    try {
      const res = await fetch(`/api/admin/gestion/brouillons?id=${id}`, { method: 'PATCH' });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; erreur?: string };
      onGeste(d.ok === true ? (d.message ?? 'Brouillon réintégré.') : (d.erreur ?? 'Réintégration impossible.'),
        d.ok === true ? { compteurs: DELTA_BROUILLON_RESTAURE } : undefined);
      // 🔴 ON REVIENT À L'ÉCRITURE : le brouillon est de nouveau vivant, la fenêtre doit le montrer.
      if (d.ok === true) { setEtat({ v: 'ecriture' }); return; }
    } catch {
      onGeste('Réintégration impossible : le serveur n’a pas répondu.');
    }
    onFerme();
  };

  /**
   * ══ 🔴🔴 FERMER : UN BROUILLON RESTÉ VIDE EST ABANDONNÉ, PAR QUELQUE CROIX QU'ON PASSE ════════════════════════
   *
   * DEUX CORRECTIONS ICI, le 29/09/2026, et chacune répare une façon différente de laisser une ligne vide en base.
   *
   * ① L'IDENTIFIANT EST LU DANS LA RÉFÉRENCE D'ABORD. Il était lu dans la propriété `brouillon.id`, qui n'arrive
   *    qu'au rendu SUIVANT la création (elle remonte par `onChange`). Fermer juste après avoir joint une pièce puis
   *    l'avoir retirée trouvait donc `null`, et n'abandonnait rien. `supprimerBrouillon`, deux fonctions plus haut,
   *    lisait déjà la référence : les deux gestes lisent désormais la même chose.
   *
   * ② UN BROUILLON ROUVERT N'EST JAMAIS ABANDONNÉ. Il part de ce qu'il contient, donc « rien n'a été touché » est
   *    vrai dès la première seconde. Sans cette garde, ouvrir un brouillon pour le RELIRE l'effacerait de la liste.
   *
   * 🔴 ET UN BROUILLON AVEC DU CONTENU N'EST JAMAIS PERDU : on n'abandonne QUE si rien n'a été saisi. En cas de
   * doute — l'appel échoue, le réseau tombe — on ferme quand même et on ne touche à rien. Perdre un brouillon écrit
   * serait bien pire que d'en laisser un vide.
   */
  const fermer = async () => {
    /* 🔴🔴 LOT BROUILLON-SANS-CLASSEMENT — « GARDER EN BROUILLON » N'EXIGE AUCUN CLASSEMENT (Arno). Même règle,
       même module pur que « Supprimer » et que la corbeille : `classementExigePour('garder')` vaut `false`. Et
       l'avertissement du classement s'efface — fermer n'est pas envoyer. */
    if (classementExigePour('garder')) return;
    setEnvoiRefuse(false);
    /**
     * 🔴 LOT BROUILLONS-GMAIL — ON ENREGISTRE D'ABORD, ON FERME ENSUITE. La croix ne perdait rien de dramatique
     * jusqu'ici (la minuterie avait souvent tourné), mais les deux dernières secondes de frappe partaient avec la
     * fenêtre. Fermer, c'est le geste après lequel on n'a plus aucune chance de rattraper.
     *
     * ⚠️ ET SEULEMENT S'IL Y A QUELQUE CHOSE À GARDER : `enregistrerMaintenant` se tait tout seul quand rien n'a
     * été saisi, donc cette ligne ne peut pas ressusciter la création de brouillons vides.
     */
    await enregistrerMaintenant();
    const id = aEnregistrer.current.id ?? brouillon.id;
    if (!touche && brouillon.repris !== true && id !== null) {
      try {
        await fetch(`/api/admin/gestion/brouillons?id=${id}`, { method: 'DELETE' });
      } catch { /* silence : on ferme de toute façon, et la ligne restera simplement en base */ }
    }
    onFerme();
  };

  /**
   * ══ 🔴🔴 LA CROIX DE LA FENÊTRE PASSE PAR LA MÊME PORTE ═══════════════════════════════════════════════════════
   *
   * LE DÉFAUT, trouvé en cherchant d'où venaient les brouillons vides du 28/09 : dans une fenêtre flottante, la
   * croix de la barre de titre fermait la fenêtre DIRECTEMENT, sans passer par `fermer`. Tout le raisonnement
   * ci-dessus était donc contourné par le geste le plus naturel — celui qu'on fait sans réfléchir. « Garder en
   * brouillon » l'appliquait ; la croix, non. Deux façons de fermer, deux comportements, et un seul des deux dit.
   *
   * ⚠️ UN COMPTEUR, PAS UN BOOLÉEN : la fenêtre peut demander la fermeture plusieurs fois (on reclique), et un
   * booléen déjà à `vrai` ne redéclencherait rien. Zéro = personne n'a rien demandé, et c'est le cas ordinaire.
   */
  const fermetureVue = useRef(fermetureDemandee);
  useEffect(() => {
    if (fermetureDemandee === fermetureVue.current) return;
    fermetureVue.current = fermetureDemandee;
    void fermer();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- volontaire : SEULE une nouvelle demande agit. Suivre
    //   `fermer` (qui change d'identité à chaque frappe) fermerait la fenêtre pendant qu'on écrit.
  }, [fermetureDemandee]);

  const chercherCorrespondants = useCallback((q: string) => {
    if (q.trim().length < 2) { setSuggestions([]); return; }
    void (async () => {
      try {
        const res = await fetch(`/api/admin/gestion/correspondants?q=${encodeURIComponent(q)}`, { cache: 'no-store' });
        if (!res.ok) return;
        const d = (await res.json()) as { correspondants: { adresse: string; nom: string | null }[] };
        setSuggestions(d.correspondants ?? []);
      } catch { setSuggestions([]); }
    })();
  }, []);

  /**
   * L'ENVOI RÉEL. Appelé UNIQUEMENT quand la fenêtre d'annulation est écoulée — jamais directement par un clic (ou par « Réessayer maintenant »
   * après dix minutes sans serveur, avec la MÊME clé).
   */
  const envoyerVraiment = useCallback(async (cle: string) => {
    setEtat({ v: 'envoi' });
    const b = aEnregistrer.current;
    // 🔴🔴 (17/12/2026) LE CORPS EST FABRIQUÉ UNE FOIS, AVEC SA CLÉ : chaque tentative de la reprise renvoie exactement le même.
    const corpsRequete = JSON.stringify({
          cleIdempotence: cle, brouillonId: b.id, filId: b.filId, repondAMessageId: b.repondALeMessageId,
          a: b.a, cc: b.cc, cci: b.cci, objet: b.objet,
          // La citation part À LA SUITE du message : ce qu'on a écrit d'abord, ce qu'on cite ensuite.
          corps: b.citation ? `${b.corps}\n\n${b.citation}` : b.corps,
          /**
           * 🔴 LOT REDACTION-GMAIL — LA VERSION HTML PART AVEC. Le serveur la RÉASSAINIT avant de la mettre dans le
           * message : l'écran nettoie pour qu'on voie ce qu'on envoie, le serveur nettoie parce que lui seul ne
           * peut pas être contourné. Vide ⇒ le message part en texte seul, exactement comme avant ce lot.
           *
           * ⚠️ LA CITATION EST AJOUTÉE DANS LES DEUX VERSIONS, et dans le même ordre : sans cela, le destinataire
           * qui lit en HTML verrait la citation et celui qui lit en texte ne la verrait pas (ou l'inverse).
           */
          corpsHtml: (b.corpsHtml ?? '').trim() === '' ? null
            : (b.citationHtml ? `${b.corpsHtml}<br /><br />${b.citationHtml}` : b.corpsHtml),
          /** LOT REDACTION-GMAIL — les cibles de « Classer ce mail » : elles deviennent des rattachements manuels. */
          cibles: (b.cibles ?? []).length > 0 ? b.cibles : undefined,
          /**
           * ══ 🔴🔴 LOT CLASSER-AVANT-ENVOI — « INTERNE » PART MAINTENANT DANS TOUS LES CAS ═════════════════
           *
           * CE QUI ÉTAIT ÉCRIT ICI : « POUR UN MESSAGE NEUF seulement — une réponse ne passe pas par là, son
           * échange existe déjà et l'écran le marque directement après l'envoi ; envoyer les deux ferait poser
           * la marque deux fois ».
           *
           * 🔴 POURQUOI ÇA NE TIENT PLUS. Le serveur REFUSE désormais un mail non classé, et il ne peut le
           * juger que sur ce qu'on lui envoie. Taire « Interne » sur une RÉPONSE revenait à lui cacher la
           * seule chose qui la classait : le refus serait tombé sur le cas le plus fréquent du module.
           *
           * ⚠️ ET LA DOUBLE POSE N'EN EST PAS UNE : le rattrapage de la relève pose la marque sur l'ÉCHANGE
           * avec un `ON CONFLICT … DO NOTHING` sur l'index des marques vivantes (`envoiCiblesRepo`). Si
           * l'écran l'a déjà posée juste après l'envoi — ce qu'il continue de faire, parce que c'est
           * IMMÉDIAT —, le rattrapage ne fait rien et éteint simplement le drapeau.
           */
          interne: interneVoulu ? true : undefined,
          /**
           * 🔴 LOT CLASSER-AVANT-ENVOI — « HORS GESTION » HÉRITÉ. Il classe le mail aux yeux du serveur, et il
           * sera posé sur le message envoyé dès que la relève l'aura capturé (migration 289).
           */
          horsGestion: b.horsGestion === true ? true : undefined,
          /** 🔴 Arno (25/11/2026) — écrit depuis « 20 % à restituer » : le serveur y contrôle « un mail par locataire ». */
          vingtPourcent: b.vingtPourcent != null ? { sortieId: b.vingtPourcent.sortieId, modele: b.vingtPourcent.modele ?? null,
            ...(b.vingtPourcent.demande !== undefined ? { demande: b.vingtPourcent.demande } : {}) } : undefined,
          /** 🔴 Arno (01/12/2026) — écrit depuis la boîte d'une ligne du suivi des entretiens : le serveur y contrôle « un mail par locataire ». */
          entretien: b.entretien != null ? { lotId: b.entretien.lotId, locataireId: b.entretien.locataireId, modele: b.entretien.modele ?? null,
            ...(b.entretien.proprietaireId !== undefined ? { proprietaireId: b.entretien.proprietaireId } : {}), ...(b.entretien.suivi !== undefined ? { suivi: b.entretien.suivi } : {}) } : undefined,
          /**
           * 🔴🔴 LOT COMPOSEUR-FENETRE-COMPLETE — LE RESTE DE LA FENÊTRE (portée du suivi, biens du suivi de fond
           * décochés). Il part TOUJOURS, même vide : c'est lui qui fait passer les biens par la fonction de « Modifier
           * le rattachement » après l'envoi, à la position par défaut de la fenêtre si personne n'a touché la glissière.
           */
          rattachement: b.rattachement ?? { position: null, retires: [] },
        });
    /**
     * ══ 🔴🔴 (Arno, 17/12/2026) LA REPRISE : TANT QUE LE SERVEUR N'EST PAS ATTEINT, ON RENVOIE LE MÊME CORPS ═══════════════════════════════
     * Une réponse du serveur, même un refus, sort de la boucle et est dite comme avant. Ce qui n'atteint pas notre route (`fetch` qui jette, ou un
     * 502 / 503 / 504 d'un serveur frontal pendant un redémarrage) fait attendre 5 s, 15 s, 30 s, puis 30 s — l'écran dit « Envoi en attente — il
     * partira automatiquement », retient l'envoi dans le navigateur, et offre « Réessayer maintenant » et « Garder en brouillon ».
     */
    const commande = creerCommandeReprise();
    commandeReprise.current = commande;
    const depuis = new Date();
    const issue = await envoyerAvecReprise<{ res: Response; d: { ok?: boolean; erreur?: string } }>({
      requete: async () => {
        const res = await fetch('/api/admin/gestion/envois', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpsRequete });
        const d = (await res.json().catch(() => ({}))) as { ok?: boolean; erreur?: string };
        if (!reponseVientDuServeur(res.status, d)) throw new Error(`serveur non atteint (${res.status})`);
        return { res, d };
      },
      attendre: commande.attendre,
      maintenant: () => Date.now(),
      surAttente: (a) => {
        const entree: EnvoiEnAttente = { cle, brouillonId: b.id, depuis: depuis.toISOString(), essais: a.essais, objet: b.objet };
        attenteEnCours.current = entree;
        noterEnvoiEnAttente(stockageLocal(), entree);
        setEtat({ v: 'attente_reseau', cle, essais: a.essais, prochaineLe: new Date(Date.now() + a.prochaineDansS * 1000), depuisLe: depuis });
      },
    });
    commandeReprise.current = null;
    if (issue.issue === 'arret') {
      attenteEnCours.current = null;
      if (issue.motif === 'garder') {
        oublierEnvoiEnAttente(stockageLocal(), cle);
        setEtat({ v: 'ecriture' });
        onGeste('Envoi arrêté : votre message est resté en brouillon. Si le serveur avait déjà reçu une tentative, il partira quand même (même clé, jamais deux fois).');
      }
      return; // fermeture : la fenêtre n'est plus là ; le signal « envoi non abouti » est parti de la fermeture
    }
    if (issue.issue === 'limite') {
      attenteEnCours.current = null;
      setEtat({ v: 'non_abouti', cle, essais: issue.essais });
      void signalerEnvoiNonAbouti({ cle, brouillonId: b.id, motif: 'limite', essais: issue.essais, depuis: depuis.toISOString(), objet: b.objet }, 'fetch');
      return;
    }
    attenteEnCours.current = null;
    oublierEnvoiEnAttente(stockageLocal(), cle);
    const { res, d } = issue.reponse;
    try {
      if (!res.ok || !d.ok) { setEtat({ v: 'echec', motif: d.erreur ?? 'Envoi impossible.' }); return; }
      setEtat({ v: 'parti' });
      /**
       * ══ 🔴🔴 LOT RATTACHER-EN-ECRIVANT — « INTERNE », POSÉ APRÈS L'ENVOI, SUR L'ÉCHANGE ════════════════════
       *
       * ⚠️ IL NE PEUT PAS ÊTRE POSÉ AVANT. La marque porte sur un ÉCHANGE : une RÉPONSE en a déjà un (`filId`),
       * un message NEUF n'en a pas encore — c'est l'envoi qui le crée, et son identifiant n'existe qu'ensuite.
       * On pose donc ce qu'on peut poser, maintenant, et pour un message neuf le geste reste à faire depuis la
       * conversation une fois qu'elle existe. C'est dit à l'écran plutôt que tenté en silence.
       *
       * 🔴 IL NE PEUT RIEN FAIRE ÉCHOUER : le message est PARTI. Une marque manquée se repose en deux clics ; un
       * message renvoyé parce qu'on a cru qu'il n'était pas parti, non. C'est la règle du 24/09/2026.
       */
      if (interneVoulu) {
        if (b.filId !== null) {
          try {
            await fetch('/api/admin/gestion/interne', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ filIds: [b.filId] }),
            });
            onGeste('Message envoyé — conversation marquée « interne ».', { compteurs: DELTA_ENVOI });
          } catch {
            onGeste('Message envoyé. La marque « interne » n’a pas pu être posée : à refaire depuis la conversation.',
              { compteurs: DELTA_ENVOI });
          }
        } else {
          /**
           * 🔴 UN MESSAGE NEUF : l'intention a voyagé AVEC l'envoi (`interne` ci-dessus), et la relève posera la
           * marque dès qu'elle aura capturé le message — c'est-à-dire dès que l'échange existera. On le DIT,
           * parce que ce n'est pas immédiat : sans cette phrase, on rouvrirait la conversation en croyant que
           * le geste a été perdu.
           *
           * ⚠️ SANS LA MIGRATION 283, l'intention n'est retenue nulle part. La phrase reste vraie dans les deux
           * cas (« à la prochaine relève » ou jamais), mais l'écran ne peut pas distinguer — et il vaut mieux
           * une phrase prudente qu'une promesse que la base ne tiendra pas.
           */
          onGeste('Message envoyé. La conversation sera marquée « interne » à la prochaine relève, dès qu’elle '
            + 'existera — sinon, marquez-la depuis « Classer ».', { compteurs: DELTA_ENVOI });
        }
      } else {
        onGeste('Message envoyé.', { compteurs: DELTA_ENVOI });
      }
      onEnvoye();
    } catch (e) {
      // 🔴 LE MESSAGE EST PARTI (la réponse l'a dit) : ce qui échoue ici est l'après. On ne dit jamais « envoi impossible » d'un mail parti.
      console.error('[gestion/redaction] après l’envoi', e);
      onGeste('Message envoyé. La suite (marque, compteurs) n’a pas pu être faite : rechargez la boîte.', { compteurs: DELTA_ENVOI });
    }
    // ⚠️ `interneVoulu` ENTRE DANS LES DÉPENDANCES : sans lui, la fermeture capturerait la valeur du premier
    //   rendu, et cocher « Interne » juste avant d'envoyer n'aurait aucun effet — le genre de défaut qu'on ne
    //   voit qu'en le cherchant.
  }, [onEnvoye, onGeste, interneVoulu]);

  // LE COMPTE À REBOURS. Tant qu'il court, RIEN n'est parti : aucune requête n'a quitté le navigateur.
  useEffect(() => {
    if (etat.v !== 'compte_a_rebours') return;
    const { clicLe, cle } = etat;
    const tic = () => {
      const r = secondesRestantes(clicLe, new Date(), contexte.delaiAnnulationS);
      setReste(r);
      if (r === 0) {
        if (minuteur.current) clearInterval(minuteur.current);
        void envoyerVraiment(cle);
      }
    };
    tic();
    minuteur.current = setInterval(tic, 250);
    return () => { if (minuteur.current) clearInterval(minuteur.current); };
  }, [etat, contexte.delaiAnnulationS, envoyerVraiment]);

  // 🔴🔴 (17/12/2026) PENDANT L'ATTENTE DU SERVEUR : le compte à rebours de la prochaine tentative, à la seconde.
  useEffect(() => {
    if (etat.v !== 'attente_reseau') return;
    const { prochaineLe } = etat;
    const tic = () => setReste(Math.max(0, Math.ceil((prochaineLe.getTime() - Date.now()) / 1000)));
    tic();
    const t = setInterval(tic, 250);
    return () => clearInterval(t);
  }, [etat]);

  /**
   * ══ 🔴🔴 (Arno, 17/12/2026) « Si l'onglet est fermé pendant l'attente, le brouillon reste marqué « envoi non abouti » » ═══════════════════
   * On part (onglet fermé, page quittée) ou la fenêtre de rédaction se démonte pendant que la reprise court : le signal part par `sendBeacon`
   * (il survit à la page) — et l'envoi reste retenu dans le navigateur, pour être signalé au prochain chargement si le serveur ne répondait
   * toujours pas. La reprise elle-même est arrêtée (motif « fermeture » : rien n'est oublié, rien n'est dit à un écran qui n'existe plus).
   */
  useEffect(() => {
    const signaler = () => {
      const a = attenteEnCours.current;
      if (a === null) return;
      attenteEnCours.current = null;
      void signalerEnvoiNonAbouti({ cle: a.cle, brouillonId: a.brouillonId, motif: 'onglet_ferme', essais: a.essais, depuis: a.depuis, objet: a.objet }, 'beacon');
    };
    window.addEventListener('pagehide', signaler);
    return () => {
      window.removeEventListener('pagehide', signaler);
      signaler();
      commandeReprise.current?.arreter('fermeture');
    };
  }, []);

  const pret = pretAEnvoyer(brouillon);
  /**
   * ══ 🔴🔴 LOT CLASSER-AVANT-ENVOI — « ENVOYER » EST INACTIF TANT QUE LE MAIL N'EST PAS CLASSÉ ═══════════════
   *
   * Demande d'Arno : « “Envoyer” est inactif tant que le bloc “Classer ce mail” n'est pas une case VERTE
   * (“Interne”, ou “Rattaché” avec au moins un bien). Infobulle et ligne rouge sous le bouton. »
   *
   * 🔴 CONDITIONNÉ À `classementDisponible`, ET IL LE FAUT. Sans la migration 265, le bloc « Classer ce mail »
   * n'est pas rendu du tout (règle du lot REDACTION-GMAIL : on ne propose pas un classement que la base ne
   * saurait pas garder). Bloquer l'envoi sur un bloc ABSENT rendrait la fenêtre de rédaction inutilisable, sans
   * qu'aucun geste à l'écran ne puisse la débloquer — on exigerait un classement impossible à faire.
   *
   * ⚠️ LE SERVEUR LE VÉRIFIE AUSSI, avec le MÊME module pur et le MÊME motif : l'écran évite une erreur, le
   * serveur est la seule autorité. C'est exactement le partage de `pretAEnvoyer`, juste au-dessus.
   */
  const classe = classementFait(brouillon);
  const bloqueParClassement = contexte.classementDisponible === true && !classe;
  const peutEnvoyer = pret.pret && !bloqueParClassement;
  /**
   * ══ 🔴🔴 LOT BROUILLON-SANS-CLASSEMENT — LA LIGNE ROUGE RÉPOND À **ENVOYER**, ET À RIEN D'AUTRE ═══════════════
   *
   * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   * ═══ LA CAUSE DU CONSTAT D'ARNO, MESURÉE À L'ÉCRAN LE 07/10/2026 ═════════════════════════════════════════════
   *
   * Il ouvre un brouillon non classé, clique « Supprimer le brouillon », et lit « Classez ce mail avant de
   * l'envoyer ». Rien ne refusait pourtant sa suppression — ni l'écran, ni la route, qui n'a jamais eu le moindre
   * contrôle de classement. CE QUI LE REFUSAIT, C'EST LA MISE EN PAGE :
   *   · la ligne rouge était rendue EN PERMANENCE dès qu'un brouillon n'était pas classé, sans qu'on ait cliqué
   *     quoi que ce soit — elle était donc déjà là avant le clic, et elle y restait après ;
   *   · elle est JUSTE SOUS la rangée des boutons (mesuré : bouton 1105-1149 px, ligne 1163-1181 px), c'est-à-dire
   *     exactement là où l'œil revient après un clic ;
   *   · tandis que la confirmation « Supprimer définitivement ce brouillon ? » était rendue 132 px AU-DESSUS du
   *     bouton (973-1033 px), de l'autre côté de toute la rangée — hors du regard, et souvent hors de l'écran.
   * Le seul texte qui bougeait près du doigt disait donc « classez ce mail ». Un écran qui répond à côté de la
   * question est lu comme un refus, et c'est ce qu'Arno a lu.
   *
   * 🔴 LES DEUX SONT RÉPARÉS : la ligne ne paraît qu'APRÈS un clic sur « Envoyer » (règle d'Arno, point 4), et la
   * confirmation a rejoint le dessous de la rangée, là où le geste a eu lieu.
   *
   * ⚠️ ELLE S'EFFACE DÈS QUE LE MAIL EST CLASSÉ : un avertissement qui survit à sa cause se lit comme une panne.
   * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   */
  const [envoiRefuse, setEnvoiRefuse] = useState(false);
  useEffect(() => { if (!bloqueParClassement) setEnvoiRefuse(false); }, [bloqueParClassement]);
  const titre = brouillon.voie === 'transferer' ? 'Transférer'
    : brouillon.voie === 'nouveau' ? 'Nouveau message'
      : brouillon.voie === 'repondre_tous' ? 'Répondre à tous' : 'Répondre';

  // ── ÉTATS D'APRÈS-CLIC ────────────────────────────────────────────────────────────────────────────────────────
  if (etat.v === 'compte_a_rebours') {
    return (
      <section className="red red-apres" aria-live="polite">
        <style>{CSS_REDACTION}</style>
        <p className="red-etat">Envoi dans {reste} seconde{reste > 1 ? 's' : ''}… <strong>rien n’est encore parti.</strong></p>
        <div className="gst-actions">
          <button type="button" className="svv-btn svv-btn-primary gst-btn"
            onClick={() => { if (minuteur.current) clearInterval(minuteur.current); setEtat({ v: 'ecriture' }); onGeste('Envoi annulé : votre message est resté en brouillon.'); }}>
            Annuler l’envoi
          </button>
        </div>
      </section>
    );
  }
  /**
   * ══ 🔴 LE BROUILLON EST À LA CORBEILLE — 10 SECONDES POUR REVENIR ══════════════════════════════════════════
   * `aria-live="polite"` comme les autres états d'après-clic : on annonce sans voler le focus. La fermeture est
   * portée par le minuteur ; « Annuler » l'arrête ET restaure, dans cet ordre — l'inverse laisserait une fenêtre
   * se fermer sur une restauration en cours.
   */
  if (etat.v === 'jete') {
    return (
      <section className="red red-apres" aria-live="polite">
        <style>{CSS_REDACTION}</style>
        <p className="red-etat">
          {motsJeter.compteRendu} <strong>Rien n’est supprimé</strong> — il est dans « Corbeille », et il
          revient d’un clic.
        </p>
        <div className="gst-actions">
          <button type="button" className="svv-btn svv-btn-primary gst-btn"
            onClick={() => void reintegrerLeBrouillon(etat.brouillonId)}>
            Annuler
          </button>
        </div>
      </section>
    );
  }
  if (etat.v === 'envoi') {
    return (
      <section className="red red-apres" aria-live="polite">
        <style>{CSS_REDACTION}</style>
        <p className="red-etat" role="status">Envoi en cours…</p>
      </section>
    );
  }
  /**
   * ══ 🔴🔴 (Arno, 17/12/2026) « Envoi en attente — il partira automatiquement » ═══════════════════════════════════════════════════════════
   * Le serveur n'a pas été atteint ; la reprise court (5 s, 15 s, 30 s, puis 30 s, pendant 10 min) avec la même clé. « Réessayer maintenant »
   * raccourcit l'attente ; « Garder en brouillon » arrête la reprise — en disant qu'une tentative déjà reçue par le serveur partira quand même.
   */
  if (etat.v === 'attente_reseau') {
    return (
      <section className="red red-apres" aria-live="polite" data-red-attente={etat.essais}>
        <style>{CSS_REDACTION}</style>
        <p className="red-etat" role="status">
          <strong>Envoi en attente — il partira automatiquement.</strong> Le serveur n’a pas répondu (essai {etat.essais}, depuis {heureCourteFr(etat.depuisLe)}) ;
          nouvelle tentative dans {reste} s. Rien n’est perdu : le même message, avec la même clé, repart tel quel — jamais deux fois.
        </p>
        <div className="gst-actions">
          <button type="button" className="svv-btn svv-btn-primary gst-btn" data-red-reessayer
            onClick={() => commandeReprise.current?.reessayer()}>Réessayer maintenant</button>
          <button type="button" className="svv-btn svv-btn-outline gst-btn" data-red-garder
            onClick={() => commandeReprise.current?.arreter('garder')}>Garder en brouillon</button>
        </div>
      </section>
    );
  }
  /** 🔴🔴 (17/12/2026) dix minutes sans serveur : message clair, brouillon conservé et marqué, administrateur prévenu ; on peut réessayer (même clé). */
  if (etat.v === 'non_abouti') {
    return (
      <section className="red red-apres" aria-live="assertive" data-red-non-abouti={etat.essais}>
        <style>{CSS_REDACTION}</style>
        <p className="red-etat gst-ton-erreur" role="alert">
          <strong>Le message n’est pas parti</strong> : le serveur n’a pas répondu pendant 10 minutes ({etat.essais} essais). Votre brouillon est conservé
          et marqué « envoi non abouti » en tête de la boîte ; l’administrateur est prévenu.
        </p>
        <div className="gst-actions">
          <button type="button" className="svv-btn svv-btn-primary gst-btn" data-red-reessayer
            onClick={() => void envoyerVraiment(etat.cle)}>Réessayer maintenant</button>
          <button type="button" className="svv-btn svv-btn-outline gst-btn" data-red-garder
            onClick={() => setEtat({ v: 'ecriture' })}>Garder en brouillon</button>
        </div>
      </section>
    );
  }
  if (etat.v === 'parti') {
    return (
      <section className="red red-apres" aria-live="polite">
        <style>{CSS_REDACTION}</style>
        <p className="red-etat">✅ Message <strong>envoyé</strong>.</p>
      </section>
    );
  }

  /** 🔴 LOT NOUVEAU-MESSAGE-RATTACHE-CLIQUABLE — le brouillon porte-t-il déjà un bien (ex. « Nouveau message » de la fiche) ? */
  const unBienChoisi = ((brouillon.cibles ?? []) as CibleBrouillon[]).some((c) => c.sorte === 'lot');

  return (
    <section className={`red pjd-cible${ouvre ? ' red--ouvre' : ''}${plein ? ' red--plein' : ''}`}
      aria-label={titre} ref={racine} {...depot.proprietes}>
      <style>{CSS_REDACTION}</style>
      <style>{CSS_DEPOT_PIECES}</style>
      {depot.calque}
      <style>{CSS_EDITEUR_RICHE}</style>
      <style>{CSS_CHAMP_CLASSEMENT}</style>
      <style>{CSS_RATTACHER_EN_ECRIVANT}</style>

      {/* ⚠️ DANS UNE FENÊTRE, CET EN-TÊTE N'EXISTE PAS : la barre de titre de la fenêtre porte déjà le même mot et
          la même croix. Les afficher tous les deux donnait deux « Nouveau message » et deux façons de fermer, à
          deux centimètres l'un de l'autre — vu à l'écran avant livraison. */}
      {!dansFenetre && (
        <div className="red-haut">
          <h3 className="gst-titre">{titre}</h3>
          {/* 🔴 LOT PLEIN-ECRAN-COMPOSEUR — « Plein écran / Réduire » et « Fermer » GROUPÉS À DROITE (Arno) : avec trois
              éléments répartis sur la largeur, le bouton du milieu restait au milieu. Mêmes boutons, mêmes gestes. */}
          <div className="red-haut-boutons">
          {/* 🔴 LOT REDACTION-GMAIL — le plein écran de la réponse en place. Le MOT change avec l'état : une
              icône seule ne dirait pas dans quel sens elle agit. */}
          <button type="button" className="svv-btn svv-btn-outline gst-btn"
            aria-pressed={plein}
            onClick={() => { if (onPleinEcran !== undefined) { onPleinEcran(); return; } setPlein((v) => !v); }}>
            {plein ? 'Réduire' : 'Plein écran'}
          </button>
          {/* 🔴 LOT BANDEAU-ET-BROUILLONS — `onMouseDown` ANNULÉ : voir l'encadré de la croix, dans
              `FenetresRedaction.tsx`. Sans lui, ce bouton fait perdre le focus au champ « À », ce qui valide le
              texte à moitié tapé — et le geste de fermeture fabrique le destinataire qui fait garder le brouillon.
              ⚠️ « Garder en brouillon », plus bas, N'A PAS cette garde, et c'est voulu : son mot promet de garder,
              donc valider ce qui est en train d'être tapé est exactement ce qu'on lui demande. */}
          <button type="button" className="svv-btn svv-btn-outline gst-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void fermer()}>Fermer</button>
          </div>
        </div>
      )}

      {/* ══ 🔴🔴 LOT REPONDRE-TRANSFERER-SANS-PERTE — LE SÉLECTEUR À TROIS POSITIONS ══════════════════════════════
          Les trois mots et les trois dessins sont CEUX des boutons du mail (`VOIES_REPONSE`, `IconeVoie`) : une seule
          écriture. Le mode courant est enfoncé (`aria-pressed`) ET marqué par un trait, jamais par la couleur seule.
          `onMouseDown` annulé : le champ en cours de saisie garde le focus, rien n'est validé à la place de la personne.
          N'apparaît que sur une réponse ou un transfert d'un message connu — jamais sur « Nouveau message ». */}
      {estBasculable(brouillon.voie) && brouillon.repondALeMessageId !== null
        && (brouillon.origineVoies != null || brouillon.filId !== null) && (
        <div className="red-voies" role="group" aria-label="Mode du message">
          {VOIES_REPONSE.map(([v, mot]) => (
            <button key={v} type="button"
              className={`red-voie${brouillon.voie === v ? ' red-voie--active' : ''}`}
              aria-pressed={brouillon.voie === v}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void basculerVers(v)}>
              <IconeVoie voie={v} />
              <span>{mot}</span>
            </button>
          ))}
        </div>
      )}
      {echecVoie !== null && <p className="gst-compte-rendu gst-ton-erreur" role="status">{echecVoie}</p>}

      <p className="gst-note">De : {contexte.nomExpediteur} &lt;{contexte.adresseGestion}&gt;</p>

      {/* 🔴 CE QUI EMPÊCHERAIT D'ENVOYER, DIT AVANT D'ÉCRIRE. On n'attend pas le clic pour l'annoncer. */}
      {!contexte.jetonPresent && (
        <p className="gst-tronc">
          La connexion Google de gestion@ n’est pas encore faite : vous pouvez écrire et enregistrer, mais l’envoi
          échouera. Voir <code>docs/GUIDE_CONNEXION_GOOGLE_GESTION.md</code>.
        </p>
      )}
      {etat.v === 'echec' && <p className="gst-compte-rendu gst-ton-erreur" role="status">{etat.motif}</p>}
      {/* 🔴🔴 (17/12/2026) un brouillon rouvert dont l'envoi N'AVAIT PAS ABOUTI (572) : on le dit avant qu'on renvoie — et l'envoi réussi efface la marque. */}
      {brouillon.envoiNonAboutiLe != null && (
        <p className="gst-compte-rendu gst-ton-erreur" role="status" data-red-marque-non-abouti={brouillon.envoiNonAboutiMotif ?? 'inconnu'}>
          Cet envoi n’avait pas abouti ({motifNonAboutiLisible(brouillon.envoiNonAboutiMotif)}, le {heureCourteFr(brouillon.envoiNonAboutiLe)}) :
          vérifiez le message, puis renvoyez-le. Si une tentative avait atteint le serveur, il est déjà parti.
        </p>
      )}

      {/* ⚠️ LOT REPONSE-VISIBLE — PLUS D'AUTOFOCUS SUR UNE RÉPONSE. Le champ « À » d'une réponse est DÉJÀ rempli :
          y poser le curseur obligeait à en sortir avant d'écrire. Il le garde là où il est vide et où il faut
          commencer — un transfert, un message neuf. Pour une réponse, c'est le corps qui prend le curseur (voir
          l'encadré de l'effet d'ouverture). */}
      <ChampDestinataires libelle="À" valeurs={brouillon.a} onChange={modifierA} familles={famillesAffichees}
        suggestions={suggestions} onChercher={chercherCorrespondants}
        propositions={propositionsBien} dejaPresentes={presentes} {...pilotage('À')}
        /* 🔴🔴 LOT VISUALISER-UNIFIE-ET-BROUILLON-EN-HAUT — `calerAVue` COUPE AUSSI LE CURSEUR. Voir l'encadré
           du champ MESSAGE, plus bas : prendre le focus, c'est faire défiler. */
        autoFocus={calerAVue && brouillon.a.length === 0
          && brouillon.voie !== 'repondre' && brouillon.voie !== 'repondre_tous'}
        /* 🔴 LOT BROUILLONS-GMAIL — les deux boutons DANS le champ, collés à droite, comme dans Gmail. Un clic
           ouvre le champ correspondant ; `aria-expanded` dit s'il est déjà ouvert, pour qui ne voit pas l'écran. */
        actions={(
          <>
            {/* LOT COMPOSEUR-CC-CCI-REFERMABLES — `onMouseDown` annulé : le champ garde le focus (sinon sa perte
                refermerait la ligne avant que le clic ne la rouvre). Ouverte et vide, un second clic la referme. */}
            <button type="button" className="red-copie-bouton" aria-expanded={afficheCc} data-bascule="Cc"
              title={afficheCc ? (brouillon.cc.length === 0 ? 'Refermer la ligne Cc' : 'Aller à la ligne Cc') : 'Ajouter des destinataires en copie'}
              onMouseDown={(e) => e.preventDefault()} onClick={() => basculerCopie('Cc')}>Cc</button>
            <button type="button" className="red-copie-bouton" aria-expanded={afficheCci} data-bascule="Cci"
              title={afficheCci ? (brouillon.cci.length === 0 ? 'Refermer la ligne Cci' : 'Aller à la ligne Cci') : 'Ajouter des destinataires en copie cachée'}
              onMouseDown={(e) => e.preventDefault()} onClick={() => basculerCopie('Cci')}>Cci</button>
          </>
        )} />
      {formuleALaMain && (
        <p className="red-formule-main">
          Formule d’appel modifiée à la main —{' '}
          <button type="button" className="gst-lien-bouton red-formule-retablir"
            onClick={() => {
              if (!brouillon.appel) return;
              const maj = avecFormule(formulePour(brouillon.a, brouillon.appel.civilites));
              if (maj !== null) modifier(maj);
            }}>
            rétablir l’automatique
          </button>
        </p>
      )}

      {/* Cc et Cci REPLIÉS par défaut : neuf messages sur dix n'en ont pas, et deux champs vides de plus font croire
          qu'il faut les remplir. Leurs deux boutons sont maintenant DANS le champ « À », à droite (voir plus haut). */}
      {afficheCc && (
        <ChampDestinataires libelle="Cc" valeurs={brouillon.cc} onChange={(cc) => modifier({ cc })} familles={famillesAffichees}
          suggestions={suggestions} onChercher={chercherCorrespondants}
          propositions={propositionsBien} dejaPresentes={presentes} {...pilotage('Cc')}
          refSaisie={saisieCc} onQuitter={(v) => { if (v.length === 0) setAfficheCc(false); }} />
      )}
      {afficheCci && (
        <ChampDestinataires libelle="Cci" valeurs={brouillon.cci} onChange={(cci) => modifier({ cci })} familles={famillesAffichees}
          suggestions={suggestions} onChercher={chercherCorrespondants}
          propositions={propositionsBien} dejaPresentes={presentes} {...pilotage('Cci')}
          refSaisie={saisieCci} onQuitter={(v) => { if (v.length === 0) setAfficheCci(false); }} />
      )}

      {/* ══ 🔴🔴 LOT RATTACHER-LIGNE-SUPPRIMEE-BOUTON-PULSE — LA LIGNE « RATTACHER CE MAIL À : » A ÉTÉ RETIRÉE ═══════
          (accord explicite d'Arno). CE QU'IL Y AVAIT : sous les champs d'adresses, les biens d'un client à plusieurs
          biens, à cocher. Elle faisait doublon avec la modale « Rattacher ce mail à… », qui porte plus d'informations
          (parties, motifs, moteur de recherche). LE GESTE N'EST PAS PERDU : la modale est désormais la SEULE porte, et
          le bouton qui l'ouvre PULSE tant que des biens attendent un choix (voir `ChampClassement`, `aChoisir`). */}
      {brouillon.destinatairesApproximatifs && (
        <p className="gst-tronc red-avertit">⚠ {MENTION_DESTINATAIRES_APPROXIMATIFS}</p>
      )}
      {/* 🔴 (Arno, 03/12/2026) « Répondre à tous » sans destinataire connu : il n'est ni masqué ni grisé ; il répond à l'expéditeur, et le dit */}
      {brouillon.voie === 'repondre_tous' && brouillon.repliSurRepondre === true && (
        <p className="gst-tronc red-avertit" data-repli-sur-repondre>⚠ {MENTION_REPLI_SUR_REPONDRE}</p>
      )}

      <div className="red-champ">
        <label className="red-label" htmlFor="red-objet">Objet</label>
        {/* ⚠️ « Entrée » ici ne doit RIEN envoyer : le champ n'est pas dans un formulaire, et rien n'écoute la touche. */}
        {/* ══ 🔴🔴 LOT MAIL-PREREMPLI-TEXTE-B-ET-NOM-DANS-OBJET — LE NOM SURLIGNÉ EN ROUGE ═══════════════════════════
            Un champ d'une ligne ne sait pas colorer une partie de son texte : le texte est donc DESSINÉ dessous
            (`red-objet-miroir`, ignoré des lecteurs d'écran) avec le nom surligné, et le champ, au-dessus, garde la
            saisie, le curseur et la sélection, son propre texte rendu transparent. Les deux défilent ensemble.
            Sans surlignage (message ordinaire, nom effacé) : le champ d'avant, tel quel. */}
        {(() => {
          const plage = cartoucheValide ? null : (brouillon.surlignageObjet ?? null);
          const champ = (
            <input id="red-objet" ref={champObjet}
              className={`red-saisie red-saisie--pleine${plage !== null ? ' red-objet--surligne' : ''}`}
              value={brouillon.objet} maxLength={500}
              title={plage !== null && surLeCartouche ? 'Cliquer pour valider le nom' : undefined}
              onMouseMove={plage === null ? undefined : (e) => setSurLeCartouche(dansLeCartouche(e.clientX, e.clientY))}
              onMouseLeave={plage === null ? undefined : () => setSurLeCartouche(false)}
              onMouseDown={plage === null ? undefined : (e) => { clicSurLeCartouche.current = dansLeCartouche(e.clientX, e.clientY); }}
              onClick={() => {
                if (!clicSurLeCartouche.current) return;
                clicSurLeCartouche.current = false;
                setCartoucheValide(true);
                setSurLeCartouche(false);
              }}
              onChange={(e) => {
                const objet = e.target.value;
                if (brouillon.surlignageObjet === undefined) { modifier({ objet }); return; }
                modifier({ objet, surlignageObjet: suivreSurlignage(brouillon.objet, objet, brouillon.surlignageObjet) });
              }}
              onScroll={calerMiroir} onSelect={calerMiroir} onKeyUp={calerMiroir} />
          );
          /* ⚠️ LE CADRE EST TOUJOURS LÀ, et le champ toujours à la même place dedans : avec ou sans cartouche, c'est le
             MÊME élément. CE QU'IL FAISAIT AVANT (mesuré dans Chrome) : sans cartouche, le champ était rendu seul ; le
             retirer d'un clic recréait l'élément, qui perdait le focus — le curseur n'était pas posé là où l'on avait
             cliqué. */
          return (
            <div className="red-objet-cadre">
              {plage !== null && (
                <div ref={miroirObjet} className="red-objet-miroir" aria-hidden="true">
                  {brouillon.objet.slice(0, plage[0])}
                  <mark className="red-objet-nom">{brouillon.objet.slice(plage[0], plage[1])}</mark>
                  {brouillon.objet.slice(plage[1])}
                </div>
              )}
              {champ}
            </div>
          );
        })()}
      </div>

      {/* ══ 🔴 LOT REDACTION-GMAIL — LE CORPS EN TEXTE MIS EN FORME ══════════════════════════════════════════════
          L'éditeur tient les DEUX versions d'accord à chaque frappe : `corpsHtml` est ce qu'on voit, `corps` est son
          rendu texte fidèle. Les deux partent dans le message (`multipart/alternative`), et la version texte n'est
          pas un sous-produit : une partie des destinataires ne verra qu'elle.

          ⚠️ L'ÉDITEUR N'EST PAS « CONTRÔLÉ » : il lit son contenu initial UNE fois. La `key` le remonte quand on
          change de brouillon — sans elle, répondre à un autre message rouvrirait l'ancien texte. */}
      <div className="red-champ">
        <label className="red-label" id="red-corps-label">Message</label>
        <div className="red-corps-riche">
          <EditeurRiche
            key={cleCorps}
            htmlInitial={corpsInitialHtml}
            barreVisible={barreOutils}
            ariaLabel="Message"
            /* ⚠️ LE CURSEUR DANS LE MESSAGE POUR UNE RÉPONSE, au tout début — règle du lot REPONSE-VISIBLE,
               reprise telle quelle. Pour un transfert ou un message neuf, c'est le champ « À » qui le prend :
               il est vide, et c'est lui qu'il faut remplir d'abord. */
            /**
             * ══ 🔴🔴 LOT VISUALISER-UNIFIE-ET-BROUILLON-EN-HAUT — PRENDRE LE FOCUS, C'EST FAIRE DÉFILER ═══════
             *
             * MESURÉ DANS LE NAVIGATEUR LE 03/10/2026 (fil 36671, mail 57471). Les trois calages coupés, la page
             * descendait ENCORE dans la zone de réponse à l'ouverture du mail — et `scrollIntoView` n'était
             * appelé nulle part : relevé à zéro appel, pour un défilement de 790 px. C'est `focus()` qui déplace
             * la page, le navigateur amenant d'office l'élément focalisé sous les yeux.
             *
             * 🔴 UN ÉDITEUR QU'ON N'A PAS DEMANDÉ NE PREND DONC PAS LE CURSEUR. On ouvrait un mail pour le LIRE :
             * le curseur dans la zone de réponse déplace la page ET détourne la frappe suivante.
             *
             * ⚠️ `preventScroll` AURAIT ÉTÉ PIRE : le curseur serait dans une zone qu'on ne voit pas — on taperait
             * dans un brouillon sans savoir où va le texte.
             */
            autoFocus={calerAVue && (brouillon.voie === 'repondre' || brouillon.voie === 'repondre_tous')}
            onPret={(api) => { editeur.current = api; }}
            onChange={(v) => modifier({ corpsHtml: v.html, corps: v.texte })} />
        </div>
      </div>

      {/* ══ 🔴🔴 LOT RATTACHER-EN-ECRIVANT — CLASSER DÈS L'ÉCRITURE, DANS **TOUTE** FENÊTRE DE RÉDACTION ══════
          CE QUI ÉTAIT ÉCRIT ICI, ET QUI NE VAUT PLUS : « nouveau message sans historique UNIQUEMENT », au motif
          qu'« une réponse hérite du classement de son échange ».

          🔴 POURQUOI ÇA NE TIENT PAS. Un rattachement porte sur un MAIL, pas sur un échange : une réponse
          n'hérite de rien, elle part « à classer » comme les autres — c'est même le cas le plus fréquent, puisque
          l'essentiel du courrier écrit est une réponse. La restriction privait donc la fonction de son terrain
          principal. Demande d'Arno, mot pour mot : « Dans toute fenêtre de rédaction (nouveau message, réponse,
          transfert, brouillon rouvert) ».

          ⚠️ LE BLOC RESTE CONDITIONNÉ À `classementDisponible` : proposer un classement que la base ne saurait
          pas garder au rechargement serait pire qu'une fonction absente. */}
      {contexte.classementDisponible === true && (
        classementVerrouille !== null ? (
          /* 🔴🔴 (Arno, 25/11/2026) verrouillé sur le bien de la ligne « 20 % à restituer » : la case verte, inerte, et aucune proposition */
          <div className="red-classement-verrouille" data-classement-verrouille>
            <p className="red-classement-verrouille-titre">Classer ce mail</p>
            <p className="red-classement-verrouille-case" role="status">
              <span><strong>Rattaché</strong> — {classementVerrouille.libelle}</span>
              {classementVerrouille.note !== null && <span className="red-classement-verrouille-note">{classementVerrouille.note ?? NOTE_CLASSEMENT_VERROUILLE_VINGT}</span>}
            </p>
          </div>
        ) : <ChampClassement
          cibles={brouillon.cibles ?? []}
          interne={interneVoulu}
          /* 🔴 LOT CLASSER-AVANT-ENVOI — « HORS GESTION », HÉRITÉ de la conversation. Il n'a pas de bouton :
             on ne le pose pas en écrivant, on le reprend en répondant dans un fil déjà marqué ainsi. */
          horsGestion={brouillon.horsGestion === true}
          /* 🔴🔴 LOT CLASSER-AVANT-ENVOI — « Rattacher » est désormais LA SEULE façon d'ouvrir la modale (avec
             la case verte, qui la rouvre sur les choix en cours). L'ouverture automatique a été retirée. */
          /* 🔴 LOT NOUVEAU-MESSAGE-RATTACHE-CLIQUABLE (Arno, 14/10/2026) — CAUSE DU BOUTON GRISÉ : la fenêtre ne s'ouvrait
             qu'avec au moins un destinataire. Un « Nouveau message » écrit depuis la fiche d'un bien part déjà rattaché à
             ce bien, SANS destinataire : la case verte « Rattaché » était donc rendue désactivée. Elle s'ouvre désormais
             dès qu'un bien est déjà choisi (le bien de la fiche y est coché). Sans bien ni destinataire, rien ne change :
             « Rattacher » attend toujours un destinataire pour en déduire les biens. */
          onRattacher={destinatairesValides.length > 0 || unBienChoisi ? () => {
            setRattacherOuvert(true);
            setVusALaModale(new Set([...vusALaModale, ...enAttente.map((c) => c.adresse)]));
          } : undefined}
          aChoisir={rattacherOuvert ? null : mentionAChoisir}
          /* 🔴 LES TROIS RÉPONSES S'EXCLUENT : choisir « Interne » lève les biens ET l'héritage, comme cocher
             un bien lève « Interne » (voir la modale). Une contradiction enregistrée ne se rattrape pas. */
          onInterne={() => onChange({ ...brouillon, interne: true, cibles: [], horsGestion: false })}
          onReinitialiser={reinitialiserClassement}
          interneDisponible={contexte.interneDisponible === true}
          persistant={contexte.classementBrouillonDisponible !== false}
          persistantHorsGestion={contexte.classementHorsGestionDisponible !== false} />
      )}

      {/* ══ 🔴🔴 LA MODALE, AU CENTRE DE L'ÉCRAN ════════════════════════════════════════════════════════════
          Elle ne se monte QUE quand il y a des destinataires : sans eux, le moteur n'a rien à déduire, et une
          fenêtre vide ferait douter qu'on ait oublié quelque chose. */}
      {/* ══ 🔴🔴 LOT FENETRE-CLASSEMENT-UNIQUE (Arno, 13/10/2026) — LA FENÊTRE DE « MODIFIER LE RATTACHEMENT » ══════════
          Le composeur ouvre la MÊME fenêtre (`RattachementsDuFil`, mode brouillon) : son cadre, son titre, les biens
          suivis dans la conversation pour une réponse ; dedans, le contenu d'avant (propositions d'après les
          destinataires, recherche, « Valider »). Glissière masquée : l'envoi reste « one shot ». Rien n'est écrit
          avant l'envoi : les choix vont dans le brouillon, comme avant. */}
      {rattacherOuvert && (destinatairesValides.length > 0 || unBienChoisi) && (
        <RattachementsDuFil
          brouillon={{
            filId: brouillon.filId ?? null, messageId: brouillon.repondALeMessageId ?? null,
            /* 🔴 LOT COMPOSEUR-FENETRE-COMPLETE — le bloc « Biens actuellement suivis » dès qu'il y a une conversation
               (Répondre, Répondre à tous, Transférer) ; jamais pour un Nouveau message. */
            conversation: (brouillon.filId ?? null) !== null && brouillon.voie !== 'nouveau',
            rattachement: brouillon.rattachement ?? null,
            biens: ((brouillon.cibles ?? []) as CibleBrouillon[]).filter((c) => c.sorte === 'lot' && (c.cle ?? '') !== '')
              .map((c) => ({ cle: c.cle as string, libelle: c.libelle })),
            evenements: ((brouillon.cibles ?? []) as CibleBrouillon[]).filter((c) => c.sorte === 'evenement')
              .map((c) => ({ id: c.id, libelle: c.libelle })),
            /* 🔴 LOT COMPOSEUR-BLOC-VERT — pour la ligne « Brouillon · objet · destinataires ». */
            objet: brouillon.objet, destinataires: destinatairesValides,
          }}
          onFerme={() => setRattacherOuvert(false)}>
        {(fenetre) => (
        <RattacherEnEcrivant
          integre
          /* 🔴 LOT COMPOSEUR-FENETRE-COMPLETE — ce que la grande fenêtre tient : les biens du suivi de fond (bloc du
             haut), la portée et l'événement (au-dessus du bouton), le bouton final de la portée. */
          masquees={fenetre.masquees}
          onBasculerMasquees={fenetre.onBasculerMasquees}
          titrePropositions={fenetre.titrePropositions}
          onSelection={fenetre.onSelection}
          piedSupplementaire={fenetre.pied}
          validerExterne={fenetre.validerExterne}
          selectionInitiale={fenetre.selectionInitiale}
          /* 🔴 « Réinitialiser » CHANGE CETTE CLÉ : la modale se remonte à neuf, donc les propositions sont
             relues et la pré-coche refaite — c'est ce que demande Arno, et c'est la seule façon de l'obtenir
             d'un composant qui, exprès, ne pré-coche qu'une fois. */
          /* ⚠️ UNE CLÉ TEXTUELLE, PAS LE NOMBRE NU : un `0` posé comme clé se confond avec la clé implicite
             d'un autre enfant, et React signale alors « two children with the same key, 0 » — un avertissement
             qui ne dit pas d'où il vient. Le préfixe coûte zéro et ferme la question. */
          key={`rec-${versionRattachement}-${fenetre.cle}`}
          destinataires={destinatairesValides}
          objet={brouillon.objet}
          /**
           * ══ 🔴🔴 LE CORPS, PRIVÉ DE NOTRE PROPRE SIGNATURE ══════════════════════════════════════════════
           *
           * VU À L'ÉCRAN LE 30/09/2026 : la modale proposait — et PRÉ-COCHAIT — « 2 Rue Mars et Roty, Puteaux
           * — lot 494 » sur un message neuf, avec pour motif « adresse citée dans le mail ». L'adresse citée
           * était la NÔTRE : celle de la signature de gestion@, qui se trouve être un lot géré. Sur tout
           * message neuf, ce bien aurait été proposé et coché d'avance — une erreur silencieuse dans
           * l'historique d'un client, exactement ce que le moteur cherche à éviter.
           *
           * 🔴 C'EST LE MÊME PRINCIPE QUE LE CAS (e) DU MOTEUR : nos propres coordonnées ne servent jamais de
           * clé de rattachement. Là-bas ce sont nos ADRESSES ÉLECTRONIQUES ; ici c'est notre adresse POSTALE,
           * et elle n'arrive dans le texte que par la signature — qu'on retire donc avant de chercher.
           *
           * ⚠️ ON NE RETIRE QUE CE QU'ON A MIS. `contexte.signature` est le texte exact que l'éditeur a inséré :
           * ce que la personne écrit, elle, est intégralement conservé — y compris une adresse qu'elle taperait
           * elle-même, qui doit justement proposer son bien.
           */
          corps={contexte.signature.trim() === ''
            ? brouillon.corps
            : brouillon.corps.split(contexte.signature).join(' ')}
          pieces={[]}
          cibles={brouillon.cibles ?? []}
          clesClients={clesClientsPresents}
          /* LOT MODALE-PROPOSITIONS-TOUJOURS-VISIBLES — TOUS les biens des adresses présentes, rattachés ou non (et plus
             seulement ceux des adresses en attente : un bien choisi faisait disparaître les autres à la réouverture). */
          biensDesAdresses={[...new Set(adressesDesChamps)]
            .filter((a) => (biensClients[a] ?? []).length > 0)
            .map((a) => ({
              adresse: a,
              biens: (biensClients[a] ?? []).map((b) => ({ cle: b.cle, lotId: b.lotId, libelle: b.libelle, categorie: b.categorie, motif: motifDuLien(b) })),
            }))}
          clesDeBase={new Set(((brouillon.cibles ?? []) as CibleBrouillon[])
            .filter((c) => c.sorte === 'lot' && c.origine === undefined).map((c) => c.cle ?? ''))}
          /* 🔴 LOT PARTENAIRE-INTERNE-JAMAIS-UNE-CLE (R3) — le bien de la fiche d'où l'on écrit le dit (« rattaché car écrit
             depuis la fiche du bien »), au lieu de « déjà rattaché » qui le faisait passer pour un bien venu de l'adresse. */
          clesDeFiche={contexteFiche && lotOuvert !== null
            ? new Set(((brouillon.cibles ?? []) as CibleBrouillon[])
              .filter((c) => c.sorte === 'lot' && c.origine === undefined && c.id === lotOuvert).map((c) => c.cle ?? ''))
            : null}
          onChange={(cibles) => {
            // 🔴 COCHER UN BIEN LÈVE « INTERNE » : les deux réponses s'excluent (voir l'encadré de la modale).
            //   Les deux champs partent DANS LE MÊME appel : deux `modifier` successifs perdraient le premier,
            //   puisque chacun repart du `brouillon` du rendu courant.
            // 🔴 LOT CLASSER-AVANT-ENVOI — un bien coché lève AUSSI l'héritage « hors gestion » : les trois
            //   réponses s'excluent, et il n'y a jamais deux cases vertes.
            const unBien = cibles.some((c) => c.sorte === 'lot');
            onChange({
              ...brouillon,
              /* 🔴 LOT RATTACHEMENT-BIENS-SUIT-LES-ADRESSES — chaque bien garde (ou reçoit) son origine : client d'un
                 destinataire, ou ajout manuel. C'est elle qui décide s'il suit les adresses. */
              cibles: marquerOrigines((brouillon.cibles ?? []) as CibleBrouillon[], cibles as CibleBrouillon[],
                adressesDesChamps, biensClients).map((c) => (c.sorte === 'lot' && c.id === null
                /* La modale rend les biens de son moteur SANS identifiant interne (la clé suffit au rattachement) ;
                   on le reprend du brouillon ou des biens des clients : c'est par lui qu'on lit les adresses du
                   bien (`/biens/[id]/ecrire`). */
                ? { ...c, id: ((brouillon.cibles ?? []) as CibleBrouillon[]).find((x) => x.sorte === 'lot' && x.cle === c.cle && x.id !== null)?.id
                    ?? Object.values(biensClients).flat().find((b) => b.cle === c.cle)?.lotId ?? null }
                : c)),
              interne: unBien ? false : interneVoulu,
              horsGestion: unBien ? false : brouillon.horsGestion === true,
              /* 🔴 LOT COMPOSEUR-FENETRE-COMPLETE — la portée et les biens du suivi de fond décochés, avec les biens. */
              rattachement: fenetre.rattachementVoulu(),
            });
          }}
          /* 🔴🔴 LOT CLASSER-AVANT-ENVOI — LES PROPOSITIONS SONT DÉJÀ LÀ quand le pré-chargement a abouti pour
             CES destinataires-ci. La clé est recomposée dans la forme que la modale emploie (ordre de saisie,
             doublons compris) : une clé qui ne correspondrait pas ferait simplement charger normalement. */
          precharge={prechargeClassement !== null && prechargeClassement.cle === cleDestinataires
            ? { cle: destinatairesValides.join(','), contexte: prechargeClassement.contexte }
            : null}
          onFerme={() => setRattacherOuvert(false)} />
        )}
        </RattachementsDuFil>
      )}

      {contexte.signature.trim() === '' && <p className="gst-note">{MENTION_SANS_SIGNATURE}</p>}
      {brouillon.voie === 'transferer' && piecesJointes > 0 && <p className="gst-note">{MENTION_PIECES_NON_JOINTES}</p>}

      {/* ══ LOT 5-PJ-ENVOI — LES PIÈCES JOINTES ══ Rendues seulement si la base sait les mémoriser : proposer de
          joindre un fichier qu'on ne saurait pas retenir ferait perdre le fichier ET le message. */}
      {contexte.piecesDisponibles && (
        <PiecesBrouillon key={versionPieces} brouillonId={brouillon.id} onChange={setPiecesJointes}
          poignee={poigneePieces} depotExterieur
          onBesoinDeBrouillon={assurerBrouillon}
          /* 🔴🔴 LOT REPONDRE-TRANSFERER-SANS-PERTE — les pièces reprises du message d'origine ne vivent qu'en
             Transférer. Elles n'existent que sur un brouillon qui a été un transfert : ailleurs, rien ne change. */
          masquerReprises={brouillon.voie !== 'transferer'}
          /**
           * ══ 🔴🔴 LOT EDITEUR-SIGNATURE-SOMBRE-ET-MINIATURES — L'ŒIL D'UNE VIGNETTE ════════════════════════════
           *
           * Arno : « les pictos œil “Visualiser” (même visionneuse) ». C'est donc `ApercuFichierDrive`,
           * `source: 'piece'` — celle que la lecture d'un mail emploie déjà. En écrire une seconde ici aurait fait
           * deux visionneuses à corriger au premier défaut.
           */
          onVisualiser={(p) => setPieceVue(p)}
          /**
           * 🔴 LOT EDITEUR-PJ — LES DEUX ICÔNES REJOIGNENT LA ZONE DES PIÈCES (demande d'Arno). Elles vivaient en
           * bas, à côté d'« Envoyer », parmi les outils du message. Or « joindre depuis le Drive » et « joindre un
           * fichier » sont LE MÊME geste avec deux sources : les séparer de trente centimètres obligeait à chercher.
           * Le Drive d'abord, le lien ensuite — l'ordre demandé.
           *
           * ⚠️ RIEN N'EST RETIRÉ : ce sont les mêmes boutons, avec les mêmes libellés et les mêmes actions. Seul
           * leur emplacement change, et leur taille (alignée sur « Joindre un fichier »).
           */
          actions={(
            <>
              <button type="button" className="pjb-outil" title="Insérer depuis Google Drive"
                aria-label="Insérer un fichier depuis Google Drive" onClick={() => setDrive(true)}>
                <span aria-hidden="true">▲</span>
              </button>
              <button type="button" className="pjb-outil" title="Insérer un lien" aria-label="Insérer un lien"
                onClick={() => setLien({ texte: editeur.current?.texteSelectionne() ?? '', url: '' })}>
                <span aria-hidden="true">🔗</span>
              </button>
            </>
          )} />
      )}

      {/* LA CITATION, REPLIÉE : on écrit au-dessus, on ne relit pas ce qu'on vient de lire. Elle part avec le message. */}
      {brouillon.citation && (
        <details className="gst-cite" open={citationOuverte} onToggle={(e) => setCitationOuverte((e.target as HTMLDetailsElement).open)}>
          <summary className="gst-cite-titre">Message d’origine (envoyé avec la réponse)</summary>
          <p className="gst-msg-corps gst-cite-corps">{brouillon.citation}</p>
        </details>
      )}

      {!pret.pret && <p className="gst-note red-avertit">{pret.motif}</p>}

      {/* ══ 🔴 LOT REDACTION-GMAIL — LA PETITE FENÊTRE « INSÉRER UN LIEN » ════════════════════════════════════════
          Deux champs — le TEXTE affiché, et l'ADRESSE. C'est la forme de Gmail, et elle évite le défaut que
          produirait un champ unique : un mail truffé d'URL nues, illisible et impossible à relire. */}
      {lien !== null && (
        <div className="red-lien" role="group" aria-label="Insérer un lien">
          <div className="red-champ">
            <label className="red-label" htmlFor="red-lien-texte">Texte affiché</label>
            <input id="red-lien-texte" className="red-saisie red-saisie--pleine" value={lien.texte}
              placeholder="le contrat de location"
              onChange={(e) => setLien({ ...lien, texte: e.target.value })} />
          </div>
          <div className="red-champ">
            <label className="red-label" htmlFor="red-lien-url">Adresse</label>
            <input id="red-lien-url" className="red-saisie red-saisie--pleine" value={lien.url}
              placeholder="https://…" inputMode="url"
              onChange={(e) => setLien({ ...lien, url: e.target.value })} />
          </div>
          <div className="gst-actions">
            {/* ⚠️ `insererLien` ASSAINIT l'adresse : un `javascript:` collé ici ne devient jamais un lien. */}
            <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={lien.url.trim() === ''}
              onClick={() => { editeur.current?.insererLien(lien.texte, lien.url.trim()); setLien(null); }}>
              Insérer
            </button>
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setLien(null)}>
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* ══ 🔴🔴 LE SÉLECTEUR DRIVE ══ « Joindre » y est INTERDIT sous « Documents clients scannés » ; seul le lien
          y est proposé. La route refuse de son côté — l'écran explique, le serveur protège. */}
      {/* 🔴 LOT EDITEUR-PJ — LA FENÊTRE NE SE FERME PLUS À CHAQUE PIÈCE : on en prend autant qu'on veut, dans
          autant de dossiers qu'on veut, et c'est « Terminé » qui ferme. Insérer un LIEN, en revanche, referme :
          c'est un geste qui finit dans le corps du message, et l'on veut voir où il a atterri. */}
      {/* ══ 🔴🔴 LOT EDITEUR-SIGNATURE-SOMBRE-ET-MINIATURES — LA VISIONNEUSE, OUVERTE PAR L'ŒIL D'UNE VIGNETTE ══
          Arno : « les pictos œil “Visualiser” (même visionneuse) ». C'est celle de la lecture, à l'identique.

          ⚠️ SANS VOISINAGE, ET C'EST VOULU : les flèches ◀ ▶ font le tour des pièces d'une CONVERSATION. Ici on
          regarde ce qu'on s'apprête à ENVOYER — un brouillon n'est pas un fil, et promettre un tour qui sauterait
          d'un message à l'autre ferait passer sans prévenir d'une pièce qu'on joint à une pièce qu'on ne joint pas.

          ⚠️ NI RENOMMAGE NI « RANGER DANS LE DRIVE » : on vérifie avant d'envoyer, on ne réorganise pas. Les deux
          gestes existent, à leur place, dans la lecture du message. */}
      {pieceVue !== null && (
        <ApercuFichierDrive
          fichier={{
            id: String(pieceVue.id), nom: pieceVue.nom, typeMime: pieceVue.typeMime ?? '', lien: null,
            parentId: PARENT_PIECES_CONVERSATION, source: 'piece',
          }}
          etiquetteNav="Pièce jointe au message"
          /* ⚠️ AUCUN BOUTON D'ACTION : on REGARDE ce qu'on s'apprête à envoyer. « Joindre » ici n'aurait aucun
             sens — la pièce EST déjà jointe, c'est tout l'objet de la vignette qui vient de l'ouvrir. */
          joindreAutorise={false}
          estDeja={() => false}
          onJoindre={() => { /* sans objet : le bouton n'est pas affiché (voir ci-dessus) */ }}
          onFermer={() => setPieceVue(null)}
        />
      )}

      {drive && (
        <SelecteurFichierDrive
          /* 🔴🔴 LOT MAIL-DEPUIS-BIEN-MISE-EN-PAGE-OBJET-DRIVE — depuis une fiche bien : le dossier du bien, parents dépliés,
             lui-même en évidence (le repère de la loupe), et le Drive en LECTURE SEULE. Hors fiche bien : inchangé. */
          {...(brouillon.depuisLeBien === true ? {
            lectureSeule: true,
            ...(brouillon.dossierDriveBien
              ? { dossierDepart: brouillon.dossierDriveBien, arrivee: 'arborescence' as const,
                documentEnEvidence: { driveFileId: brouillon.dossierDriveBien.id } }
              : { mentionDepart: 'Aucun dossier Drive associé à ce bien' }),
          } : {})}
          /**
           * 🔴 LOT DRIVE-DOSSIER-DU-BIEN — DE QUOI SAVOIR À QUEL BIEN CE MAIL EST RELIÉ.
           *
           * Deux sources, et elles ne se recouvrent pas :
           *   · l'ÉCHANGE auquel on répond — ses rattachements vivants donnent les biens ;
           *   · les LOTS CHOISIS À L'ÉCRITURE (« Classer ce mail »), pour un message neuf qui n'a pas d'échange.
           *
           * ⚠️ UN ÉCHANGE « HORS GESTION » N'A AUCUN RATTACHEMENT VIVANT : il ne produit donc aucune ligne
           * prioritaire, sans qu'aucune règle de plus soit écrite ici.
           */
          filId={brouillon.filId ?? null}
          lots={(brouillon.cibles ?? [])
            .filter((c) => c.sorte === 'lot' && typeof c.cle === 'string' && c.cle !== '')
            .map((c) => c.cle as string)}
          /**
           * ══ 🔴🔴 LOT DRIVE-RACCOURCI-PAR-DESTINATAIRE — LA TROISIÈME SOURCE : LE CHAMP « À » ═══════════════
           *
           * DEMANDE D'ARNO (07/10/2026) : « Sinon : on prend la PREMIÈRE adresse destinataire (À) qui n'est pas
           * une adresse de l'agence, et on cherche dans l'annuaire. »
           *
           * 🔴 `brouillon.a`, ET LUI SEUL — ni Cc, ni Cci. Arno écrit « destinataire (À) », et c'est la bonne
           * borne : on met en copie sa hiérarchie, un syndic, un artisan ; le dossier qu'on vise est celui de la
           * personne à qui l'on ÉCRIT.
           *
           * ⚠️ DANS L'ORDRE DE SAISIE, jamais trié : « la PREMIÈRE adresse » n'a de sens que dans cet ordre-là.
           *
           * ⚠️ IL NE CHANGE RIEN À UNE RÉPONSE : le serveur applique d'abord les biens rattachés à l'échange, et
           * ne regarde le « À » que s'il n'y en a aucun. Retoucher les destinataires d'une réponse ne déplace
           * donc aucune vignette — « pour une réponse, il vaut dès l'ouverture ».
           */
          adressesA={brouillon.a}
          onFermer={() => setDrive(false)}
          onChoisir={async (c) => {
            if (c.lien) { setDrive(false); editeur.current?.insererLien(c.lien.nom, c.lien.url); return; }
            await joindreDepuisDrive(c);
          }} />
      )}

      {/* ══ 🔴🔴 LOT RATTACHEMENT-BIENS-SUIT-LES-ADRESSES — L'AVERTISSEMENT ORANGE, AVANT L'ENVOI ═══════════════════
          Un bien ajouté à la main par le moteur de recherche, sans aucun propriétaire ni locataire de ce bien parmi
          les destinataires (un mail à un artisan au sujet d'un bien) : la possibilité reste, mais elle se CONFIRME.
          « Retirer ce bien » le sort du rattachement ; « Envoyer quand même » le confirme et lance l'envoi. */}
      {confirmationManuels && manuelsAConfirmer.length > 0 && (
        <div className="red-avertit-manuel" role="alertdialog" aria-label="Confirmer le rattachement">
          {manuelsAConfirmer.map((c) => (
            <p key={c.cle ?? ''} className="red-avertit-manuel-ligne">
              <span>Ce mail sera rattaché à <strong>{(c as CibleBrouillon).libelle}</strong> alors qu’aucun propriétaire ni
                locataire de ce bien n’est destinataire. Confirmer ?</span>
              <button type="button" className="svv-btn gst-btn red-avertit-manuel-retirer"
                onClick={() => modifier({ cibles: ((brouillon.cibles ?? []) as CibleBrouillon[])
                  .filter((x) => !(x.sorte === 'lot' && x.cle === c.cle)) })}>
                Retirer ce bien
              </button>
            </p>
          ))}
          <div className="red-avertit-manuel-actions">
            <button type="button" className="svv-btn svv-btn-primary gst-btn"
              onClick={() => {
                const confirmes = new Set(manuelsAConfirmer.map((c) => c.cle ?? ''));
                modifier({ cibles: ((brouillon.cibles ?? []) as CibleBrouillon[])
                  .map((x) => (x.sorte === 'lot' && confirmes.has(x.cle ?? '') ? { ...x, manuelConfirme: true } : x)) });
                setConfirmationManuels(false);
                setEtat({
                  v: 'compte_a_rebours', clicLe: new Date(),
                  cle: `${brouillon.id ?? 'x'}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
                });
              }}>
              Envoyer quand même
            </button>
            <button type="button" className="svv-btn gst-btn" onClick={() => setConfirmationManuels(false)}>Annuler</button>
          </div>
        </div>
      )}

      <div className="gst-actions red-bas">
        {/* 🔴 LE SEUL CHEMIN D'ENVOI : ce clic, et lui seul. Il n'envoie même pas tout de suite — il ouvre la fenêtre
            d'annulation. Aucun `type="submit"`, aucun formulaire : « Entrée » ne peut pas déclencher cela.
            🔴🔴 LOT CLASSER-AVANT-ENVOI — ET IL EST INACTIF TANT QUE LE MAIL N'EST PAS CLASSÉ. Puisqu'il n'y a
            qu'un chemin d'envoi, il n'y a qu'un endroit où poser la règle : « Ctrl/Cmd+Entrée et l'envoi
            programmé respectent la même règle » est vrai par construction — aucun raccourci clavier n'envoie
            (c'est l'invariant du haut de ce fichier), et l'envoi différé passe par la MÊME requête, que le
            serveur garde de son côté.
            ⚠️ L'INFOBULLE EST SUR L'ENVELOPPE, pas sur le bouton : un bouton désactivé n'émet plus d'événement
            de survol dans plusieurs navigateurs, et son `title` ne s'affiche jamais. */}
        <span className="red-envoi" title={bloqueParClassement ? MOTIF_NON_CLASSE : undefined}>
          {/**
            * ══ 🔴🔴 LOT BROUILLON-SANS-CLASSEMENT — LE BOUTON SE CLIQUE, ET C'EST LUI QUI REFUSE ═══════════════
            *
            * Il était DÉSACTIVÉ tant que le mail n'était pas classé. Arno demande maintenant que la ligne rouge
            * « ne s'affiche qu'APRÈS un clic sur Envoyer » : un bouton qu'on ne peut pas cliquer ne l'afficherait
            * jamais, et le motif du blocage disparaîtrait de l'écran. Il redevient donc cliquable, et le clic
            * REFUSE — ce qui est la même protection, dite au bon moment.
            *
            * 🔴 « UN MAIL NE PART JAMAIS SANS CLASSEMENT » (Arno, règle 1) EST INTACT, et il l'est à trois
            * niveaux : ce `return` ici, `refusSiNonClasse` dans `envoyerMessage`, et le MÊME garde dans la route
            * qui met en file. L'écran n'a jamais été la protection — il en est la lisibilité.
            *
            * ⚠️ `disabled` RESTE POUR TOUT LE RESTE (`!pret.pret`) : destinataire manquant, objet vide, envoi déjà
            * en cours. Ces cas-là ne sont pas un classement à faire, et leur avertissement est ailleurs.
            */}
          <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={!pret.pret}
            title={bloqueParClassement ? MOTIF_NON_CLASSE : undefined}
            aria-describedby={envoiRefuse ? 'red-non-classe' : undefined}
            onClick={() => {
              if (!peutEnvoyer) { setEnvoiRefuse(true); return; }
              // 🔴 LOT RATTACHEMENT-BIENS-SUIT-LES-ADRESSES — un bien ajouté à la main sans client destinataire se
              //   CONFIRME avant de partir (avertissement orange, plus haut).
              if (manuelsAConfirmer.length > 0) { setConfirmationManuels(true); return; }
              setEtat({
                v: 'compte_a_rebours', clicLe: new Date(),
                cle: `${brouillon.id ?? 'x'}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
              });
            }}>
            Envoyer{piecesJointes > 0 ? ` (${piecesJointes} pièce${piecesJointes > 1 ? 's' : ''} jointe${piecesJointes > 1 ? 's' : ''})` : ''}
          </button>
        </span>

        {/* ══ LOT REDACTION-GMAIL — LES OUTILS, À CÔTÉ D'« ENVOYER », comme dans Gmail ══════════════════════════
            Chacun porte un MOT dans son libellé accessible et son info-bulle : une rangée d'icônes muettes est
            inutilisable au lecteur d'écran, et devinette pour tout le monde. */}
        <span className="red-outils" role="group" aria-label="Outils du message">
          <button type="button" className="red-outil" title="Mise en forme du texte"
            aria-label="Afficher ou masquer la barre de mise en forme" aria-pressed={barreOutils}
            onClick={() => setBarreOutils((v) => !v)}>
            <span aria-hidden="true">Aa</span>
          </button>
          {/* ⚠️ LE DRIVE ET LE LIEN ONT DÉMÉNAGÉ dans la zone PIÈCES JOINTES (lot EDITEUR-PJ) : ils y sont à côté
              de « Joindre un fichier », qui est le même geste avec une autre source. Rien n'a été retiré. */}
          {/* ⚠️ LA CORBEILLE EST LA DERNIÈRE, et elle DEMANDE confirmation : c'est le seul geste de cette rangée
              qui détruit quelque chose. */}
          {/* 🔴 LOT LECTURE-HTML-FIL-TROMBONE — « Mettre à la corbeille », et non plus « Supprimer le brouillon ».
              Le geste n'a jamais supprimé : il DATE la ligne. Le mot disait plus que ce qui se passait, ce qui
              fait hésiter devant l'anodin — et douter des mots employés ailleurs. */}
          <button type="button" className="red-outil red-outil--rouge" title={motsJeter.infobulle}
            aria-label={motsJeter.infobulle}
            /* 🔴 LOT BROUILLON-SANS-CLASSEMENT — même règle que pour « Supprimer le brouillon ». */
            onClick={() => { setEnvoiRefuse(false); setSupprime(true); }}>
            <span aria-hidden="true">🗑</span>
          </button>
        </span>
        {/* ⚠️ « GARDER EN BROUILLON » PASSE PAR LA MÊME PORTE. Son mot promet de garder ; si rien n'a été saisi,
            il n'y a rien à garder, et laisser une ligne vide en base ne tiendrait pas cette promesse — ce serait
            la contourner. `fermer` ne touche qu'aux brouillons restés vides. */}
        <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => void fermer()}>
          Garder en brouillon
        </button>

        {/* ══ 🔴🔴 LOT BROUILLON-ACCES-SUPPRESSION, POINT 2 — « SUPPRIMER LE BROUILLON », À CÔTÉ DES AUTRES ══════
            Demande d'Arno : « à côté des boutons existants (sans en retirer aucun) ». AUCUN n'a été retiré ni
            déplacé : « Envoyer », les outils (dont la corbeille), « Garder en brouillon » et l'indicateur
            d'enregistrement sont exactement où ils étaient.

            🔴 IL PORTE SON MOT, PAS UNE ICÔNE. La corbeille de la rangée d'outils, elle, est un dessin — et c'est
            cohérent : elle fait un geste réversible. Celui-ci est sans retour, il s'annonce donc en toutes lettres.

            🔴 ET IL N'OUVRE QUE SA PROPRE CONFIRMATION. Cliquer ici ne supprime rien : cela POSE LA QUESTION. */}
        <button type="button" className="svv-btn svv-btn-outline gst-btn red-supprimer-def"
          /* 🔴 LOT BROUILLON-SANS-CLASSEMENT — POSER LA QUESTION ÉTEINT DÉJÀ L'AVERTISSEMENT DE L'ENVOI : la
             ligne rouge ne doit pas rester sous une question qui n'est pas la sienne. */
          aria-expanded={supprimeDef}
          onClick={() => { setEchecGmail(null); setEnvoiRefuse(false); setSupprimeDef(true); }}>
          {MOTS_SUPPRIMER_BROUILLON.bouton}
        </button>

        {/* ══ 🔴 L'INDICATEUR D'ENREGISTREMENT — discret, en bas, comme dans Gmail ═══════════════════════════════
            Deux mots, jamais une alerte : `role="status"` n'interrompt pas une lecture d'écran en cours. Il ne dit
            rien tant qu'il n'y a rien à dire — annoncer « Brouillon enregistré » avant la première lettre serait
            faux, et un indicateur qui ment ne se lit plus. */}
        <span className={`red-enreg${etatEnreg === 'echec' ? ' red-enreg--echec' : ''}`} role="status">
          {MOTS_ENREGISTREMENT[etatEnreg]}
        </span>
      </div>

      {/* ══ 🔴🔴 LOT BROUILLON-APERCU-SUPPRESSION — LA CONFIRMATION EST UNE FENÊTRE, ET ELLE EST VUE ═══════════
          ═══ LA CAUSE, MESURÉE DANS CHROME LE 07/10/2026 (fenêtre flottante, écran de 861 px utiles) ══════════
          Au lot précédent, la confirmation est passée SOUS la rangée des boutons — ce qui la rapprochait du
          doigt, mais la laissait DANS le contenu défilant de l'éditeur. Relevé au clic sur « Supprimer le
          brouillon », la fenêtre flottante étant descendue jusqu'à ses boutons :
              confirmation         y 820 → 880  (60 px de haut)
              zone visible du corps  y 202 → 828  (.fre-corps, overflow-y:auto)
              → 8 px visibles sur 60, et ces 8 px sont le padding haut du bloc, qui porte son BORD GAUCHE ROUGE
              → « Annuler » et « Supprimer » (y 828 → 872) ENTIÈREMENT hors de la zone visible
              → le corps était à 249 de défilement pour un maximum de 330 : 81 px restaient, sans rien le dire.
          C'est exactement ce qu'Arno décrit : « un petit trait rouge apparaît tout en bas de la fenêtre, et rien
          d'autre ne se passe ». Le trait rouge ÉTAIT la confirmation, rognée à son liseré.

          🔴 LA CORRECTION EST UNE FENÊTRE CENTRÉE, RENDUE DANS UN PORTAIL, et c'est le seul moyen FIABLE :
            · un bloc dans le flux est à la merci du conteneur qui défile — c'est le défaut qu'on vient de lire ;
            · « amener la confirmation dans la vue » demanderait de faire défiler le bon ancêtre parmi trois
              (la page, `.fre-corps`, la conversation), au bon moment, et de recommencer si la hauteur change ;
            · un simple `position:fixed` NE SUFFIT PAS : en plein écran, `.fre--plein` porte un `transform`, et un
              descendant fixe s'ancre alors sur LUI, pas sur l'écran. Le piège est déjà consigné dans ce dépôt.
          Le portail sort du DOM de l'éditeur : aucun `overflow`, aucun `transform`, aucun empilement d'ancêtre ne
          peut plus la couper. Et c'est la MÊME fenêtre pour les trois éditeurs (flottante, conversation, plein
          écran), parce qu'ils montent tous ce composant.

          ⚠️ RIEN N'EST RETIRÉ : mêmes questions, mêmes mots, mêmes boutons, même ordre (« Annuler » d'abord — le
          geste sans retour n'est jamais celui qu'on atteint par réflexe). */}
      {supprime && (
        <FenetreConfirmation
          /* ⚠️ LA PHRASE NE PROMET PLUS LA PERTE DU TEXTE — mais SEULEMENT si la corbeille existe : sans la
             migration 276, `motsJeterBrouillon` redonne la phrase d'avant, qui, elle, ne promet aucun retour. */
          question={motsJeter.question}
          annuler="Annuler" confirmer={motsJeter.confirmer}
          onAnnuler={() => setSupprime(false)} onConfirmer={() => void supprimerBrouillon()} />
      )}

      {/* ══ 🔴🔴 LOT BROUILLON-ACCES-SUPPRESSION, POINT 2 — LA CONFIRMATION DE LA SUPPRESSION DÉFINITIVE ═════════
          Mot pour mot la demande d'Arno : « Supprimer définitivement ce brouillon ? » avec Annuler et Supprimer.

          🔴🔴 L'ÉCHEC RESTE **DANS** LA FENÊTRE (lot BROUILLON-APERCU-SUPPRESSION). Il était rendu en bas de
          l'éditeur, donc exposé au même rognage que la question elle-même — et il devait précisément être LU.
          La fenêtre reste ouverte avec le motif, et « Supprimer » est à la même place : « réessayer » (Arno) est
          alors un seul clic, au lieu d'un message qu'on ne voit pas sous un bouton qu'il faut retrouver.
          ⚠️ LE BROUILLON RESTE AFFICHÉ DERRIÈRE, intact : c'est la règle d'Arno, et elle n'a pas bougé. */}
      {supprimeDef && (
        <FenetreConfirmation
          question={MOTS_SUPPRIMER_BROUILLON.question}
          annuler={MOTS_SUPPRIMER_BROUILLON.annuler} confirmer={MOTS_SUPPRIMER_BROUILLON.confirmer}
          echec={echecGmail}
          onAnnuler={() => { setEchecGmail(null); setSupprimeDef(false); }}
          onConfirmer={() => void supprimerDefinitivement()} />
      )}

      {/* ══ 🔴🔴 LOT CLASSER-AVANT-ENVOI — LA LIGNE ROUGE, SOUS LE BOUTON ════════════════════════════════════
          Demande d'Arno : « Infobulle ET ligne rouge sous le bouton ». Les deux, et pas l'une ou l'autre : au
          doigt, une infobulle n'existe pas (exigence transverse du dépôt), et un bouton gris sans explication
          se lit comme une panne.

          ⚠️ SOUS LE BOUTON, et non au-dessus comme l'avertissement de `pretAEnvoyer` : c'est là qu'Arno la
          demande, et c'est là que l'œil revient après avoir cliqué sans effet.

          ⚠️ REQUALIFIÉ LE 07/10/2026 — LOT BROUILLON-SANS-CLASSEMENT : `role="alert"`, ET NON PLUS `status`. Le
          motif d'avant tenait : « interrompre une lecture d'écran à chaque fois que la fenêtre s'ouvre serait
          insupportable ». Elle ne s'ouvre PLUS avec la fenêtre — elle répond à un clic délibéré sur « Envoyer »,
          et c'est précisément le moment où une alerte est juste : la personne vient d'agir, et rien ne s'est
          passé. L'`aria-describedby` du bouton suit le même interrupteur. */}
      {/* 🔴🔴 LOT BROUILLON-SANS-CLASSEMENT — `envoiRefuse` ET NON `bloqueParClassement` : elle répond au clic sur
          « Envoyer », jamais à une suppression ni à « Garder en brouillon » (Arno, point 4). Voir l'encadré de
          `envoiRefuse` pour la cause mesurée. */}
      {envoiRefuse && (
        <p className="gst-note red-avertit red-non-classe" id="red-non-classe" role="alert">
          {MOTIF_NON_CLASSE}
        </p>
      )}

      {/* ⚠️ « GARDER EN BROUILLON » N'EST JAMAIS BLOQUÉ, et c'est écrit noir sur blanc dans la demande :
          « Brouillons : on peut toujours enregistrer, fermer ou rouvrir sans classer. Seul l'envoi est
          bloqué. » Le bouton ci-dessus n'a donc aucune condition, et l'enregistrement automatique non plus. */}
    </section>
  );
}

const CSS_REDACTION = `
/* ══ 🔴 LOT REDACTION-GMAIL — LA REPONSE EN PLACE, EN PLEIN ECRAN ════════════════════════════════════════════════
   Le composant n'est PAS demonte : seule sa classe change. Demonter perdrait le texte non enregistre, une piece
   en cours de depot et un compte a rebours d'envoi. On deplace un CADRE, jamais l'editeur.
   ⚠️ Le voile est un pseudo-element : pas de noeud de plus dans le DOM, donc rien a demonter non plus. */
.red--plein{padding:14px 16px}
/* LOT PLEIN-ECRAN-COMPOSEUR — LA GEOMETRIE PARTAGEE (pleinEcranComposeur.ts) : toute la zone de travail, fond opaque,
   aucun transform, aucun pseudo-element de voile (c'etaient les deux causes du fond gris et de la page visible). */
${cssPleinEcranComposeur('.red.red--plein')}
.red.red--plein{padding:14px 16px}
.red.red--plein > .red-haut{position:sticky;top:-14px;z-index:2;margin:-14px -16px 0;padding:10px 16px;
  background:var(--color-svv-surface);border-bottom:1px solid var(--color-svv-line)}
/* ══ LOT REDACTION-GMAIL — le corps mis en forme, les outils du bas, le lien, la suppression ══════════════════════ */
.red-corps-riche{border:1px solid var(--color-svv-line);border-radius:.5rem;background:var(--color-svv-surface);
  padding:2px 6px;min-width:0}
/* Les outils vivent A COTE d'« Envoyer », comme dans Gmail. Ils passent a la ligne plutot que de deborder. */
.red-outils{display:inline-flex;flex-wrap:wrap;align-items:center;gap:2px;margin-left:.2rem}
.red-outil{display:inline-flex;align-items:center;justify-content:center;min-width:40px;min-height:40px;padding:0;
  font:inherit;font-size:.9rem;color:var(--color-svv-muted);background:transparent;border:1px solid transparent;
  border-radius:.4rem;cursor:pointer}
.red-outil:hover{background:var(--color-svv-field);color:var(--color-svv-ink)}
.red-outil:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:1px}
.red-outil[aria-pressed="true"]{background:var(--color-svv-field);color:var(--color-svv-ink)}
.red-outil--rouge:hover{color:var(--color-svv-red)}
.red-lien{display:flex;flex-direction:column;gap:6px;padding:10px;margin:6px 0;
  border:1px solid var(--color-svv-line);border-radius:.5rem;background:var(--color-svv-field)}
.red-supprime{margin:6px 0;padding:8px 10px;font-size:.85rem;color:var(--color-svv-ink);
  background:var(--color-svv-field);border-left:3px solid var(--color-svv-red);border-radius:0 .4rem .4rem 0}
/* ══ 🔴🔴 LOT BROUILLON-APERCU-SUPPRESSION — LA FENETRE DE CONFIRMATION ════════════════════════════════════════
   Elle est rendue dans un PORTAIL (.svv-adm-root), donc hors de tout conteneur a defilement : c'est la seule
   facon fiable de garantir qu'une question posee soit VUE. Voir l'encadre de FenetreConfirmation.
   z-index 95 : au-dessus de la fenetre flottante (60), de son voile (58) et de la modale de rattachement (80).
   AUCUN ACCENT GRAVE DANS CE COMMENTAIRE : il vit dans un litteral gabarit. */
.red-conf-voile{position:fixed;inset:0;z-index:95;display:flex;align-items:center;justify-content:center;
  padding:16px;background:color-mix(in srgb, var(--color-svv-ink) 42%, transparent)}
.red-conf{width:min(26rem,100%);display:flex;flex-direction:column;gap:.8rem;padding:1.1rem 1.2rem;
  background:var(--color-svv-surface);border:1px solid var(--color-svv-line-strong);border-radius:.7rem;
  box-shadow:0 8px 30px color-mix(in srgb, var(--color-svv-ink) 28%, transparent)}
.red-conf-question{margin:0;font-size:.95rem;font-weight:600;color:var(--color-svv-ink);line-height:1.35}
/* Le motif d'un refus : en gras et dans le rouge de la charte, qui a sa variante en theme Sombre. */
.red-conf-echec{margin:0;font-size:.85rem;font-weight:700;color:var(--color-svv-red);line-height:1.35}
/* « Annuler » A GAUCHE et en premier dans l'ordre de tabulation : le geste sans retour ne s'atteint pas par
   reflexe. Les deux boutons gardent les cibles tactiles du module (gst-btn). */
.red-conf-boutons{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:.6rem}
.red-conf-oui{background:var(--color-svv-red);border-color:var(--color-svv-red)}
/* 🔴 LOT BROUILLON-ACCES-SUPPRESSION — l'echec de suppression PESE PLUS QU'UNE QUESTION : le mot est en gras.
   Aucune couleur ecrite en dur : c'est le rouge de la charte, qui a sa variante en theme Sombre. */
.red-echec-gmail{font-weight:700;color:var(--color-svv-red)}
/* Le bouton de la suppression definitive : la MEME forme que « Garder en brouillon » (c'est son voisin), et son
   mot en rouge. Il ne se distingue pas par sa taille — un bouton plus gros attire le clic qu'il faut eviter. */
.red-supprimer-def{color:var(--color-svv-red);border-color:var(--color-svv-red)}

/* ══ LOT REPONSE-VISIBLE — L'ÉDITEUR S'ANNONCE ══════════════════════════════════════════════════════════════════
   scroll-margin-top : le petit espace au-dessus quand on l'amène en haut de la zone visible. Écrit ici plutôt que
   calculé en pixels dans le code — c'est le navigateur qui sait où commence la zone visible.
   Le surlignage dure 1 s et s'estompe. Il ne porte AUCUNE information : il confirme un geste, rien de plus, et une
   personne qui ne le voit pas n'a rien perdu (le curseur est déjà dans le champ). */
.red{display:flex;flex-direction:column;gap:10px;min-width:0;padding:12px 0;border-top:1px solid var(--color-svv-line);
  scroll-margin-top:12px;border-radius:8px}
.red--ouvre{animation:red-ouvre 1s ease-out}
@keyframes red-ouvre{from{background:var(--color-svv-field)}to{background:transparent}}
@media (prefers-reduced-motion:reduce){.red--ouvre{animation:none}}
.red-apres{align-items:flex-start}
.red-haut{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem}
.red-haut .gst-titre{margin:0}
.red-haut-boutons{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:.5rem;margin-left:auto}
/* LOT REPONDRE-TRANSFERER-SANS-PERTE — le selecteur a trois positions. Cibles de 44 px, aucun effet au survol seul ;
   le mode courant se lit par le TRAIT (bordure epaisse, texte gras), pas par la couleur seule. Jetons seulement :
   valable en Clair comme en Sombre. Pas d'accent grave ici : ce bloc vit dans un litteral de gabarit. */
.red-voies{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 .4rem}
.red-voie{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 .8rem;font:inherit;font-size:.82rem;
  color:var(--color-svv-ink);background:var(--color-svv-surface);border:1px solid var(--color-svv-line-strong);
  border-radius:999px;cursor:pointer}
.red-voie:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.red-voie--active{font-weight:700;border:2px solid var(--color-svv-red);color:var(--color-svv-red);cursor:default}
.red-champ{display:flex;flex-direction:column;gap:3px;min-width:0}
.red-label{font-size:.75rem;font-weight:700;letter-spacing:.02em;text-transform:uppercase;color:var(--color-svv-muted)}
/* Les pastilles PASSENT À LA LIGNE : sur un téléphone, six destinataires ne tiennent pas sur une ligne, et une barre
   qui défile horizontalement cache la moitié des adresses sans le dire. */
.red-pastilles{display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding:4px;min-height:44px;
  border:1px solid var(--color-svv-line-strong);border-radius:.6rem;background:var(--color-svv-surface)}
.red-pastille{display:inline-flex;align-items:center;gap:2px;max-width:100%;padding:2px 2px 2px 8px;border-radius:999px;
  background:var(--color-svv-field);border:1px solid var(--color-svv-line);font-size:.8rem;color:var(--color-svv-ink)}
/* Une adresse fautive est dite par un MOT dans son infobulle ET par une bordure : jamais par la seule couleur. */
.red-pastille--fautive{border-color:var(--color-svv-red);border-style:dashed;color:var(--color-svv-red)}
.red-pastille-texte{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* LOT FORMULE-CONTACT-PRIME-ET-PUCES-COLOREES — la puce teintée de sa FAMILLE, les mêmes jetons que les pastilles de la
   liste. Seul le FOND est teinté : le texte reste l'encre (contraste AA éprouvé en Clair et en Sombre). E-mail
   rattaché : fond plus pâle et contour de la couleur. Adresse inconnue : fond de surface, contour gris pointillé. */
.red-pastille--proprietaire{--red-puce-ton:var(--color-svv-proprio)}
.red-pastille--locataire{--red-puce-ton:var(--color-svv-green)}
.red-pastille--ancien_locataire{--red-puce-ton:var(--color-svv-violet)}
/* Le rose du syndic est DÉJÀ un pastel en Clair (#f9a8d4) : à la dose commune, la puce paraissait blanche (mesuré dans
   Chrome). Il prend une dose plus forte — le contraste reste éprouvé par le test, en Clair comme en Sombre. */
.red-pastille--syndic,.red-pastille--immeuble{--red-puce-ton:var(--color-svv-syndic-bord);--red-puce-dose:50%;--red-puce-dose-pale:22%}
/* LOT PASTILLE-TIERS-INDEPENDANT-DANS-LES-SUGGESTIONS — le BLEU du « tiers indépendant », le jeton de la légende des PARTIES. */
.red-pastille--independant{--red-puce-ton:var(--color-svv-blue)}
.red-pastille--neutre{--red-puce-ton:var(--color-svv-muted)}
.red-pastille--famille{background:color-mix(in srgb,var(--red-puce-ton) var(--red-puce-dose,20%),var(--color-svv-surface));
  border-color:color-mix(in srgb,var(--red-puce-ton) var(--red-puce-dose,20%),var(--color-svv-surface));color:var(--color-svv-ink)}
.red-pastille--famille.red-pastille--rattache{background:color-mix(in srgb,var(--red-puce-ton) var(--red-puce-dose-pale,8%),var(--color-svv-surface));
  border-color:var(--red-puce-ton)}
/* LOT PROFIL-GESTION-ET-ROUGE-PROPRIETAIRE — le PROPRIÉTAIRE a sa propre trame : le rouge dilué dans le blanc tirait vers
   le saumon (Arno). Rouge pur, plus franc, en Clair comme en Sombre ; les autres familles ne bougent pas. */
.red-pastille--famille.red-pastille--proprietaire{background:var(--color-svv-proprio-trame);border-color:var(--color-svv-proprio-trame)}
.red-pastille--famille.red-pastille--proprietaire.red-pastille--rattache{background:var(--color-svv-proprio-trame-pale);
  border-color:var(--color-svv-proprio)}
/* LOT NOUVEAU-MESSAGE-CONTEXTE-BIEN-PAR-CLIENT — client lié à PLUSIEURS biens, aucun encore choisi : fond de surface
   (blanc en Clair), CONTOUR PLEIN de sa couleur — ni la trame pleine (bien connu), ni le pâle à contour (e-mail
   rattaché), ni le pointillé (inconnue). Texte à l'encre. */
.red-pastille--famille.red-pastille--a-choisir{background:var(--color-svv-surface);border:1.5px solid var(--red-puce-ton)}
/* ⚠️ flex:0 0 auto : la liste est une colonne flexible — sans lui, l'intertitre était écrasé à 2 px (mesuré dans Chrome). */
.red-sugg-sous-titre{flex:0 0 auto;padding:4px 10px 0;font-size:.72rem;line-height:1.3;color:var(--color-svv-muted);
  font-style:italic;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.red-formule-main{margin:-2px 0 2px;font-size:.75rem;color:var(--color-svv-muted)}
.red-formule-retablir{font-size:.75rem}
/* 🔴 (Arno, 25/11/2026) « Classer ce mail » verrouillé (ligne « 20 % à restituer ») : la case verte, inerte */
.red-classement-verrouille{display:flex;flex-direction:column;gap:4px;min-width:0}
.red-classement-verrouille-titre{margin:0;font-size:.75rem;font-weight:700;text-transform:uppercase;letter-spacing:.03em;color:var(--color-svv-muted)}
.red-classement-verrouille-case{margin:0;padding:8px 12px;border-radius:10px;border:1px solid var(--color-svv-green);background:var(--color-svv-green-soft);color:var(--color-svv-green-ink);display:flex;flex-direction:column;gap:2px;overflow-wrap:anywhere}
.red-classement-verrouille-note{font-size:.78rem;font-weight:400;color:var(--color-svv-ink)}
.red-avertit-manuel{margin:8px 0;padding:10px 12px;border:1.5px solid var(--color-svv-orange);border-radius:.6rem;
  background:var(--color-svv-orange-soft);color:var(--color-svv-ink);font-size:.9rem}
.red-avertit-manuel-ligne{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 6px}
.red-avertit-manuel-actions{display:flex;flex-wrap:wrap;gap:8px}
.red-pastille--inconnue{background:var(--color-svv-surface);border:1px dashed var(--color-svv-muted);color:var(--color-svv-ink)}
.red-pastille--famille .red-retirer,.red-pastille--inconnue .red-retirer{color:var(--color-svv-ink)}
.red-pastille--famille .red-retirer:hover,.red-pastille--inconnue .red-retirer:hover{color:var(--color-svv-red)}
/* Le « × » est visible EN PERMANENCE, jamais au survol : au doigt, le survol n'existe pas. */
.red-retirer{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;margin:-10px 0;
  padding:0;font-size:1.1rem;line-height:1;color:var(--color-svv-muted);background:transparent;border:0;cursor:pointer}
.red-retirer:hover{color:var(--color-svv-red)}
.red-retirer:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px;border-radius:999px}
/* 16 px MINIMUM : en dessous, iOS zoome à chaque mise au point et l'écran part de travers. */
.red-saisie{flex:1 1 8rem;min-width:0;min-height:40px;padding:.35rem .4rem;font-size:16px;--svv-champ-taille:16px;border:0;background:transparent;
  color:var(--color-svv-ink)}
.red-saisie:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px;border-radius:.3rem}
/* 🔴 flex:0 0 auto OBLIGATOIRE. La classe red-saisie porte flex:1 1 8rem : dans la barre de destinataires (en LIGNE),
   ces 8 rem sont une largeur de départ, ce qu'on veut. Mais l'objet vit dans red-champ, qui est une COLONNE — la même
   base devenait une HAUTEUR, et le champ « Objet » s'affichait haut de 8 rem au lieu d'une ligne (défaut vu par Arno
   le 24/09/2026). On remet une hauteur dictée par le contenu ; min-height:44px garde la cible tactile. */
.red-saisie--pleine{flex:0 0 auto;min-height:44px;height:44px;padding:.5rem .7rem;
  border:1px solid var(--color-svv-line-strong);border-radius:.6rem;
  background:var(--color-svv-surface);width:100%;box-sizing:border-box}
/* LOT MAIL-PREREMPLI-TEXTE-B-ET-NOM-DANS-OBJET — le nom du compte surligné dans l'objet. Le miroir reprend EXACTEMENT
   la boîte du champ (bordure transparente comprise) pour que chaque lettre tombe sous la sienne ; le champ, au-dessus,
   rend son texte transparent et garde le curseur (couleur d'encre) et la sélection (voile rouge translucide). */
.red-objet-cadre{position:relative;width:100%}
.red-objet-miroir{position:absolute;inset:0;box-sizing:border-box;padding:.5rem .7rem;border:1px solid transparent;
  border-radius:.6rem;background:var(--color-svv-surface);color:var(--color-svv-ink);font-size:16px;line-height:26px;
  white-space:pre;overflow:hidden;pointer-events:none}
.red-objet-nom{background:var(--color-svv-red-soft);color:var(--color-svv-red);border-radius:.25rem;
  box-shadow:0 0 0 2px var(--color-svv-red-soft)}
.red-saisie--pleine.red-objet--surligne{position:relative;background:transparent;color:transparent;
  caret-color:var(--color-svv-ink);line-height:26px}
.red-objet--surligne::selection{background:color-mix(in srgb,var(--color-svv-red) 28%,transparent);color:transparent}
.red-corps{width:100%;box-sizing:border-box;min-height:180px;padding:.6rem .7rem;font:inherit;font-size:16px;
  line-height:1.5;border:1px solid var(--color-svv-line-strong);border-radius:.6rem;background:var(--color-svv-surface);
  color:var(--color-svv-ink);resize:vertical}
.red-corps:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.red-suggestions{list-style:none;margin:2px 0 0;padding:0;display:flex;flex-direction:column;gap:2px;
  max-height:min(40vh,240px);overflow-y:auto}
.red-suggestion{width:100%;min-height:44px;padding:.4rem .6rem;text-align:left;font:inherit;font-size:.85rem;
  color:var(--color-svv-ink);background:var(--color-svv-surface);border:1px solid var(--color-svv-line);
  border-radius:.5rem;cursor:pointer}
.red-suggestion:hover,.red-suggestion:focus-visible{border-color:var(--color-svv-line-strong);background:var(--color-svv-field)}
/* La proposition mise en avant AU CLAVIER. Elle se distingue par une bordure ET un fond, pas par la seule teinte :
   au clavier comme au doigt, il faut voir OÙ l'on est sans avoir à comparer deux nuances de gris. */
.red-suggestion--avance{border-color:var(--color-svv-red);background:var(--color-svv-field);font-weight:600}
/* LOT MAIL-DEPUIS-BIEN-RATTACHEMENT-ET-SUGGESTIONS : les adresses du bien, par groupe, sous un intertitre. La liste
   est plus haute que celle des correspondants : trois groupes doivent pouvoir se lire sans tout faire defiler. */
.red-suggestions--bien{max-height:min(55vh,360px)}
.red-sugg-titre{margin:.45rem 0 .1rem;padding:0 .2rem;font-size:.7rem;font-weight:700;letter-spacing:.06em;
  text-transform:uppercase;color:var(--color-svv-muted)}
.red-sugg-titre:first-child{margin-top:.1rem}
.red-suggestion--bien{display:flex;align-items:center;gap:.6rem}
.red-suggestion--bien.red-suggestion--avance{font-weight:inherit}
.red-suggestion--bien.red-suggestion--avance .red-sugg-nom{font-weight:700}
/* La pastille : PLEINE pour l'e-mail propre d'un client, en CONTOUR (meme couleur) pour un e-mail rattache. Les
   tons sont ceux des parties, deja definis pour les deux themes : rien n'est a redefinir en Sombre. */
.red-sugg-pastille{flex:0 0 auto;width:12px;height:12px;border-radius:50%;box-sizing:border-box;
  border:2px solid var(--red-sugg-ton);background:var(--red-sugg-ton)}
.red-sugg-pastille--contour{background:transparent}
/* 🔴 Arno (14/12/2026) — « la même puce, mais en creux » : un contact de la copropriété dans « Syndic / Immeuble ». Même couleur (le rose du
   syndic, ci-dessous), même taille, le même anneau de 2 px que le contour : essayé à l'écran contre 3 px, où le creux ne fait plus que 6 px. */
.red-sugg-pastille--creuse{background:transparent}
/* LOT PROFIL-GESTION-ET-ROUGE-PROPRIETAIRE — le rouge propriétaire PUR (0°, sans jaune), le même que la puce. */
.red-sugg-pastille--proprietaire{--red-sugg-ton:var(--color-svv-proprio)}
.red-sugg-pastille--locataire{--red-sugg-ton:var(--color-svv-green)}
.red-sugg-pastille--ancien_locataire{--red-sugg-ton:var(--color-svv-violet)}
/* LOT SUGGESTIONS-COULEUR-IMMEUBLE-ROSE : le ROSE des boutons du syndic sur les cartes de bien (jeton syndic-bord :
   rose en Clair, rose soutenu en Sombre), pour TOUT le groupe Immeuble (syndic, e-mail general, gardien, conseil
   syndical, habitants). Ce qu'il prenait avant, le jeton syndic-texte, est un bordeaux qui se confondait avec le
   rouge du proprietaire. */
.red-sugg-pastille--syndic,.red-sugg-pastille--immeuble{--red-sugg-ton:var(--color-svv-syndic-bord)}
/* LOT PASTILLE-TIERS-INDEPENDANT-DANS-LES-SUGGESTIONS — tiers independant : le BLEU de la legende des PARTIES (jeton --color-svv-blue, Clair et Sombre). */
.red-sugg-pastille--independant{--red-sugg-ton:var(--color-svv-blue)}
.red-sugg-pastille--neutre{--red-sugg-ton:var(--color-svv-muted)}
.red-sugg-texte{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:.5rem;row-gap:0;min-width:0}
.red-sugg-nom{color:var(--color-svv-ink);font-weight:600;overflow-wrap:anywhere}
.red-sugg-role{color:var(--color-svv-muted);font-size:.78rem}
.red-sugg-rattache{color:var(--color-svv-muted);font-style:italic}
.red-sugg-adresse{flex-basis:100%;color:var(--color-svv-muted);font-size:.78rem;overflow-wrap:anywhere}
.red-avertit{color:var(--color-svv-red);font-weight:600}
/* 🔴🔴 LOT CLASSER-AVANT-ENVOI — LA LIGNE ROUGE SOUS LE BOUTON, et l'enveloppe qui porte son infobulle.
   L'enveloppe est un simple inline-flex : elle ne change RIEN a la mise en page de la barre du bas, elle
   existe pour qu'une infobulle survive a un bouton desactive (plusieurs navigateurs n'emettent plus
   d'evenement de survol sur un bouton inerte, et son infobulle ne s'affiche donc jamais). */
.red-envoi{display:inline-flex}
.red-non-classe{margin:4px 0 0}
.red-etat{margin:0;font-size:.9rem;color:var(--color-svv-ink)}
/* AUCUNE barre fixée en bas : le clavier d'iOS la recouvrirait, et le bouton « Envoyer » deviendrait inatteignable. */
.red-bas{margin-top:4px}

/* ══ 🔴 LOT BROUILLONS-GMAIL — « Cc » ET « Cci » DANS LE CHAMP « A », colles a droite ═══════════════════════════
   Ils sont pousses au bout de la ligne par margin-left:auto, et restent APRES la saisie dans l'ordre du clavier :
   on entre une adresse d'abord, on demande une copie ensuite. */
.red-champ-actions{display:flex;align-items:center;gap:2px;margin-left:auto;flex:0 0 auto}
.red-copie-bouton{min-height:32px;padding:2px 8px;font:inherit;font-size:.78rem;font-weight:600;
  color:var(--color-svv-muted);background:transparent;border:0;border-radius:.4rem;cursor:pointer}
.red-copie-bouton:hover{color:var(--color-svv-ink);background:var(--color-svv-field)}
.red-copie-bouton:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:1px}
/* LOT COMPOSEUR-CC-CCI-REFERMABLES : ouvert, le bouton reste ACTIF (il referme une ligne vide) et le montre :
   texte fonce, fond de champ, souligne. Il n'est plus grise. */
.red-copie-bouton[aria-expanded="true"]{color:var(--color-svv-ink);background:var(--color-svv-field);cursor:pointer;
  text-decoration:underline;text-underline-offset:3px}

/* ══ 🔴 L'INDICATEUR D'ENREGISTREMENT — discret, a cote des boutons du bas ═════════════════════════════════════
   Il n'occupe aucune place quand il n'a rien a dire : pas de hauteur reservee, pas de saut de mise en page. */
.red-enreg{margin-left:auto;font-size:.76rem;color:var(--color-svv-muted);white-space:nowrap}
.red-enreg--echec{color:var(--color-svv-red);font-weight:600}

${CSS_PIECES_BROUILLON}
`;

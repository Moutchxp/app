'use client';

import { accordContact, accorde } from '../../../../lib/gestion/accordContact';
import { modificationsDejaSaisiesSyndic } from '../../../../lib/gestion/modificationsSyndic';
import type { Changement } from '../../../../lib/gestion/confirmerModification';
import { CSS_MODIFICATION, FenetreConfirmerModification } from '../_composants/FenetreConfirmerModification';
import { decouperLigneRecap } from '../../../../lib/gestion/confirmerModification';
import { bienEnGestion } from '../../../../lib/gestion/bienEnGestion';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  lotsDuPortefeuille,
  cleEmail, doublonsLocaux, emailsDe, motDoublon, type ContactAilleurs,
  detacher, nomAvecVille, filtrerCatalogue, trierParNom,
  affecter, motBiens, motContacts, suiviParDefaut, suitImmeuble,
  casserNom, casserPrenom, MINIMUM_ADRESSE,
  appliquerBrouillon, contactModifie, copieContact, nomAffiche, telephoneComplet, type EditionContact as EtatEdition,
  adresseImmeuble, adresseManquante, apercuPropagation, cabinetModifie, MOTIF_ADRESSE_INCOMPLETE, prenomNom, prenomNomCivil, CIVILITES, trierParVoie,
  marquerParti, reintegrer, departEnLignes, boutonDepart, type AncienContact, alerteCoordonnees, coordonneesManquantes,
  CATEGORIES_IMMEUBLE, refusContactImmeuble,
  avertissementsCoordonnees, cleTelephone, coordonneesDuFormulaire, phraseManque, type CoordonneeConnue,
  resumeFermeture, type ChampAdresse, cleImmeuble, contactNomme, contactVide, coordonneeVide, coproprietesRetirees,
  emailPlausible, formulaireModifie, formulaireVide, immeublesQuiRepondent, libellesDe, choixDe, libellesCabinetDe, LIBELLE_DEFAUT_CABINET, changementsSyndic,
  lienTelephone, MINIMUM_AUTOCOMPLETION, motBiensEnGestion, nomDuContact, PERSONNALISE, saisieTelephone,
  TITRES_CONTACT, valeurDuChoix, versFormulaire, versSaisie,
  type ContactForm, type CoordonneeForm, type FicheSyndic as Fiche, type ImmeubleConnu,
  type ImmeubleSaisi, type SorteCoordonnee, type SyndicForm, type SyndicResume,
} from '../../../../lib/gestion/syndics';
import { rafraichirImmeubles, useImmeublesSyndics } from './useImmeublesSyndics';
import { FicheCopropriete } from './FicheCopropriete';
import type { EcrireDepuisGestionFn } from '../../../../lib/gestion/mailSyndic';
import { sourceAdressesSyndic } from './adressesSyndic';
import { ChampAdresseOfficielle } from '../../../../components/adresse/ChampAdresseOfficielle';
import { BoutonCopier, CSS_BOUTON_COPIER } from './BoutonCopier';
import { BoutonEcrireSelection, CaseMail, CSS_SELECTION_MAILS, FournisseurSelectionMails, useEtatSelectionMails } from './SelectionMails';
import { BoutonPilule, CSS_BOUTON_PILULE } from './BoutonPilule';
/* 🔴🔴 LOT SYNDIC-ANTI-DOUBLON-ET-PROPOSITION-PAR-ADRESSE — doublon possible à la création, syndic connu pour l'adresse. */
import {
  comparableDeLaSaisie, doublonsDuSyndic, MOT_CREER_MALGRE_DOUBLON, saisieComparable, type DoublonIgnore, type DoublonSyndic, type SyndicComparable,
} from '../../../../lib/gestion/doublonSyndic';
import {
  BandeauDoublonSyndic, ConfirmationRattachement, EncadreSyndicConnu, PiedDoublonSyndic, rattacherAuBien, useSyndicsConnus,
} from './PropositionsSyndic';
import { EncadreSyndicConnuLocation } from './SyndicConnuLocation';
/* 🔴🔴 LOT FICHE-SYNDIC-UNIQUE-ET-PARTAGEE — la fiche est COMMUNE : ce que touche une modification, et à combien de biens. */
import {
  biensDeLaCopropriete, biensDuCabinet, motAvertissementPartage, niveauxModifies, type ResumeRattachement,
} from '../../../../lib/gestion/partageSyndic';
import { createPortal } from 'react-dom';
import { FenetreDoublonEmail } from './DoublonEmailSyndic';
import { numeroter, PastilleBloc } from '../_composants/PastilleBloc';
import { cleEmailDoublon, doublonsEmail, type ContactPourDoublon, type DoublonEmail } from '../../../../lib/gestion/doublonEmailSyndic';
/* 🔴🔴 (16/11/2026) le conflit de parcelle : la MÊME question que la fiche copropriété, posée quand le serveur la demande. */
import { questionConflitParcelle, type ConflitAConfirmer } from '../../../../lib/gestion/conflitParcelle';
/* 🔴🔴 LOT PARTAGE-CABINET-IMMEUBLE-ET-FUSION-CONTACTS-RETOUR — réintégrer un ancien contact plutôt que le recréer. */
import { ancienDuMemeNom, motProposeReintegration, reintegrerAvecSaisie } from '../../../../lib/gestion/reintegrationContact';
import { telephoneLisible } from '../../../../lib/gestion/telephoneAffichage';
import { CoordonneesEnLignes, CSS_CONTACT_EN_LIGNES } from './ContactEnLignes';

/**
 * ══ 🔴🔴 LOT ANNUAIRE-SYNDICS-ET-ENTETE-BIEN — LA FICHE SYNDIC (UN SEUL COMPOSANT, RÉUTILISABLE TEL QUEL) ═══════════
 *
 * Elle s'ouvre de trois façons, et c'est toujours elle :
 *   · depuis la carte d'un bien dont l'immeuble a un syndic   → `syndicId` connu : la fiche, pré-remplie ;
 *   · depuis la carte d'un bien sans syndic                   → `syndicId` nul + `immeubleDepart` : RECHERCHE d'un
 *     syndic existant (« Rattacher cet immeuble à ce syndic »), sinon « Créer un nouveau syndic » ;
 *   · depuis l'écran « Syndics »                              → l'un ou l'autre, sans immeuble de départ.
 *
 * ══ 🔴🔴 LOT FICHE-SYNDIC-FINITIONS — CE QU'ARNO A DEMANDÉ, ET OÙ C'EST ══════════════════════════════════════════
 *
 *   ① COMPACTE. Les grands vides venaient de `flex:1 1 12rem` posé sur CHAQUE champ : dans une colonne flex, cette
 *     base devient une HAUTEUR de 12rem. La base ne vit plus que dans les rangées (`.fsy-duo`).
 *   ② LE PIED EST TOUJOURS VISIBLE : la fenêtre est une colonne (en-tête / corps qui défile / pied), et le pied est
 *     HORS de la zone qui défile. « Annuler » ferme sans enregistrer (confirmation si quelque chose a bougé) ;
 *     « Valider » enregistre PUIS ferme. La croix, Échap et le clic sur le voile = Annuler.
 *   ③ « Valider ce contact » replie le contact en une ligne (titre · prénom nom · e-mails · téléphones) ; « Modifier »
 *     le rouvre ; « + Ajouter un contact » ouvre un bloc déplié. Les contacts existants arrivent repliés.
 *   ④ DEUX STANDARDS AU PLUS (« + »), chacun retirable ; tous les numéros s'affichent et se tapent par paires.
 *   ⑤ ADRESSE = rue + code postal + ville ; les copropriétés se lisent « 25 rue Edith Cavell, 92400 Courbevoie ».
 *   ⑥ AUTO-COMPLÉTION dès 2 caractères : le PORTEFEUILLE d'abord (« N bien(s) en gestion à cette adresse »), puis
 *     la BAN LOCALE (« aucun bien en gestion à cette adresse »). Une copropriété d'un autre syndic est signalée et ne
 *     se prend qu'après confirmation (l'ancien lien passe en historique).
 *   ⑦ « Supprimer ce syndic », discret, en bas : confirmation qui liste les biens qui le perdront.
 *
 * 🔴 RIEN NE S'ENREGISTRE SANS QUE LA LISTE DES BIENS SOIT SOUS LES YEUX : « Biens qui recevront ce syndic » est
 * affichée en permanence sous les copropriétés, avec les changements de syndic et les retraits — c'est elle qui
 * tient la règle « afficher la liste des biens AVANT validation », sans étape de plus.
 *
 * MOBILE : plein écran sous 640 px, champs à 16 px (iOS ne zoome pas), cibles ≥ 44 px.
 */
type Mode = 'chargement' | 'recherche' | 'edition' | 'erreur';

export function FicheSyndic({ syndicId: idInitial, immeubleDepart = null, onFerme, onEcrire, lotDepart = null,
  onRetireDeLaResidence, ancienSyndicId = null, adresseBien = null, departCreation = false, variante = 'gestion', onChoisi, contexteCopropriete = null, departContacts = false, departContact = null, epuree = false }: {
  /**
   * TUILE LOCATION (Arno, 17/10/2026) — « location » : modale du formulaire « Ajouter un nouveau bien ». Un seul bouton de
   * création (pas de « Créer un nouveau syndic » en tête), l'encadré « déjà connu » à 3 boutons avec le détail en lecture
   * seule, et le CHOIX rendu au formulaire (`onChoisi`) SANS écriture : le bien n'existe pas encore, il sera rattaché à son
   * enregistrement. Absent (« gestion ») ⇒ la modale de la Gestion, inchangée.
   */
  variante?: 'gestion' | 'location' | 'copropriete';
  /** 🔴 (Arno, 28/11/2026, 14h00, point 3) ouverte par « Modifier » du bloc « Contacts du syndic » (Location) : la fiche s'ouvre sur les contacts. */
  departContacts?: boolean;
  /** 🔴 (Arno, 29/11/2026, 18h41, point 3) ouverte par le « Modifier » d'UN contact (fiche syndic de la Location) : ce contact, ouvert EN MODIFICATION */
  departContact?: number | null;
  /** 🔴🔴 (Arno, 28/11/2026, 15h03, accord explicite pour CETTE fenêtre) « un formulaire épuré, clean, structuré et symétrique » : ouverte depuis la
   *  fiche syndic de la LOCATION (qui garde « Copier », la case et « Écrire depuis gestion@ » sur ses propres lignes), la fenêtre n'a plus ces actions
   *  et se range en grille régulière. Ouverte depuis la Gestion : inchangée — l'écran Syndics de la Gestion n'a aucun autre endroit où copier et écrire. */
  epuree?: boolean;
  /**
   * 🔴 (Arno, 20/11/2026) « copropriete » : la modale « Copropriété » ouvre CETTE fenêtre (« même méthode qu'en copie 1 ») — la même recherche, le
   * même « Ajouter un syndic », la même création depuis les résultats avec la garde anti-doublon ; mais le CHOIX est rendu à la copropriété
   * (`onChoisi`) SANS écriture : il ne s'applique qu'à son « Valider » (le changement de syndic reste préparé). Un syndic créé ici l'est sans
   * copropriété : il est rattaché à celle-ci à sa validation.
   */
  contexteCopropriete?: { libelle: string; syndicActuel: string | null } | null;
  /** Le syndic choisi (rattaché au clic, ou créé) — rendu à l'écran hôte. */
  onChoisi?: (s: { id: number; nom: string; ville: string | null }) => void;
  /** TUILE LOCATION (17/10/2026) — le « + » du formulaire du bien ouvre directement « Créer un nouveau syndic ». Absent ⇒
   *  la fiche commence par la recherche, comme dans la Gestion. */
  departCreation?: boolean;
  /** LOT COPRO-PLUSIEURS-ADRESSES — l'adresse PROPRE du bien quand elle est une adresse SECONDAIRE de la copropriété
   *  (`immeubleDepart` est alors l'adresse principale) : c'est elle que le bloc 1 affiche. */
  adresseBien?: ImmeubleSaisi | null;
  /** `null` = aucun syndic encore : on commence par chercher un syndic existant. */
  syndicId: number | null;
  /** L'immeuble du bien depuis lequel on vient : pré-rempli comme copropriété. */
  immeubleDepart?: ImmeubleSaisi | null;
  onFerme: () => void;
  /** Écrire depuis gestion@ par le composeur existant. Absent ⇒ le lien `mailto:` suffit.
   *  LOT MAIL-SYNDIC-PREREMPLI — le syndic et le bien d'où l'on vient voyagent avec l'adresse : le message s'ouvre
   *  pré-rempli (objet, formule d'appel, corps). */
  onEcrire?: EcrireDepuisGestionFn;
  /** LOT SYNDIC-NOTE-PAR-BIEN — le lot depuis lequel la fiche est ouverte : sa note (couple lot, syndic). */
  lotDepart?: number | null;
  /** LOT SYNDIC-RETIRER-DE-LA-RESIDENCE — après le retrait, l'écran hôte enchaîne (choix d'un autre syndic). Absent :
   *  la fiche se ferme simplement. */
  onRetireDeLaResidence?: (ancienSyndicId: number) => void;
  /** LOT SYNDIC-RETIRER-DE-LA-RESIDENCE — le syndic qu'on vient de retirer : jamais proposé en tête de la recherche. */
  ancienSyndicId?: number | null;
}) {
  const [syndicId, setSyndicId] = useState<number | null>(idInitial);
  const [mode, setMode] = useState<Mode>(idInitial === null ? (departCreation ? 'edition' : 'recherche') : 'chargement');
  const [fiche, setFiche] = useState<Fiche | null>(null);
  const [form, setForm] = useState<SyndicForm>(() => formulaireVide(immeubleDepart, lotDepart));
  /** Le formulaire tel qu'il était à l'ouverture : ce qui permet de dire « des modifications sont en cours ». */
  const [initial, setInitial] = useState<SyndicForm>(() => formulaireVide(null));
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [abandon, setAbandon] = useState(false);
  /** LOT SYNDIC-BOUTONS-DETACHER-ET-FERMETURE — 0 : rien ; 1 : première confirmation ; 2 : seconde. */
  const [suppression, setSuppression] = useState<0 | 1 | 2>(0);
  /** « Supprimer ce syndic pour cause de fermeture définitive » : des modifications en cours ⇒ le bandeau le dit d'abord. */
  const demanderSuppression = (): void => {
    if (modifie) { setErreur('Validez ou abandonnez vos modifications avant de supprimer ce syndic'); return; }
    setErreur(null); setSuppression(1);
  };
  /** LOT SYNDIC-RETIRER-DE-LA-RESIDENCE — la confirmation « Retirer … de la copropriété … ? » est affichée. */
  const [retrait, setRetrait] = useState(false);
  /** Un « Valider » a été refusé pour une adresse incomplète : les champs vides se cerclent de rouge. */
  const [tente, setTente] = useState(false);
  /**
   * 🔴 LOT FICHE-SYNDIC-CONTACTS-TROIS-ETATS — l'état des contacts vit ICI, et non dans la section : le PIED doit
   * savoir qu'un contact est en cours de modification (« Valider aussi les modifications du contact … ? »), et
   * « Annuler » doit le compter comme une modification en cours.
   */
  const [ouverts, setOuverts] = useState<string[]>([]);
  const [edition, setEdition] = useState<EtatEdition | null>(null);
  const [questionContact, setQuestionContact] = useState(false);
  const boite = useRef<HTMLDivElement | null>(null);
  /** LOT FICHE-SYNDIC-UNIQUE-ET-PARTAGEE — une fiche est ouverte par-dessus : Échap est à elle. */
  const ficheVueOuverte = useRef(false);
  const immeubles = useImmeublesSyndics();
  /** LOT MAIL-SYNDIC-PREREMPLI — l'adresse cliquée part avec ce syndic et ce bien. Un syndic pas encore créé : le bien
   *  seul (LOT MAIL-DEPUIS-BIEN-RATTACHEMENT-ET-SUGGESTIONS), et rien du tout hors d'une fiche bien. */
  const ecrire = useMemo(() => (onEcrire === undefined ? undefined
    : (email: string) => onEcrire(email, syndicId !== null ? { syndicId, lotId: lotDepart }
      : lotDepart !== null ? { lotId: lotDepart } : undefined)),
  [onEcrire, syndicId, lotDepart]);
  /** 🔴 (Arno, 28/11/2026, 12h17, point 2) « Écrire aux adresses sélectionnées » : le même geste, UN mail, toutes les adresses cochées en « À ». */
  const ecrirePlusieurs = useMemo(() => (onEcrire === undefined ? undefined
    : (emails: string[]) => { if (emails.length > 0) onEcrire(emails[0], { ...(syndicId !== null ? { syndicId } : {}), lotId: lotDepart, autres: emails.slice(1) }); }),
  [onEcrire, syndicId, lotDepart]);

  const charger = useCallback(async (id: number): Promise<Fiche | null> => {
    setMode('chargement');
    try {
      const r = await fetch(`/api/admin/gestion/syndics/${id}${lotDepart !== null ? `?lot=${lotDepart}` : ''}`, { cache: 'no-store' });
      const j = (await r.json()) as { etat?: string; fiche?: Fiche; message?: string };
      if (!r.ok || j.etat !== 'ok' || !j.fiche) { setErreur(j.message ?? 'Lecture impossible.'); setMode('erreur'); return null; }
      setFiche(j.fiche);
      const f = versFormulaire(j.fiche, lotDepart);
      setForm(f); setInitial(f);
      setMode('edition');
      return j.fiche;
    } catch {
      setErreur('Lecture impossible : le serveur n’a pas répondu.'); setMode('erreur'); return null;
    }
  }, []);

  useEffect(() => { if (idInitial !== null) void charger(idInitial); }, [idInitial, charger]);

  const origineEdition = edition === null ? null
    : edition.nouveau ? (edition.depart ?? null)
      : ((edition.immeuble === true ? (form.immeubleContacts?.contacts ?? []) : form.contacts).find((c) => c.cle === edition.cle) ?? null);
  /** LOT SYNDIC-CONTACTS-PAR-COPROPRIETE — l'immeuble du bien depuis lequel on a ouvert la fiche (sinon `null`). */
  const cleDepart = immeubleDepart !== null && immeubleDepart.libelle.trim() !== '' ? cleImmeuble(immeubleDepart.libelle) : null;
  /**
   * ══ LOT COPRO-CONTACTS-IMMEUBLE — LE CARNET DE L'IMMEUBLE DU BIEN, LU À PART ══ (il ne dépend pas du syndic). Une
   * fois lu, il entre dans le formulaire ET dans son état initial (il n'est donc pas « une modification »), et voyage
   * avec la saisie. Non lu (erreur) : rien n'est envoyé — jamais une liste vide qui retirerait tout.
   */
  /* 🔴 LOT 6 (accord d'Arno, 16/11/2026) — le carnet de l'immeuble (habitants et gardien) n'est PLUS lu ni envoyé par la fiche
     syndic : il se gère dans la fiche copropriété. Non lu ⇒ rien n'est envoyé (jamais une liste vide qui retirerait tout). */
  const contactEnCours = edition !== null && contactModifie(origineEdition, edition.brouillon);
  const modifie = mode === 'edition' && (formulaireModifie(initial, form) || contactEnCours);

  /** ANNULER — la croix, Échap et le voile y mènent aussi. Des modifications en cours ⇒ on demande d'abord. */
  const annuler = useCallback((): void => {
    if (modifie && !abandon) { setAbandon(true); return; }
    onFerme();
  }, [modifie, abandon, onFerme]);

  useEffect(() => {
    const auClavier = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      // LOT FICHE-SYNDIC-UNIQUE-ET-PARTAGEE — une fiche ouverte PAR-DESSUS (« Voir la fiche ») se ferme seule.
      if (ficheVueOuverte.current || coprosOuvertes.n > 0) return;
      // LOT SYNDIC-CATALOGUE-ANNULER-ET-TITRE — Échap DANS une tuile dépliée du catalogue la replie (son propre
      // gestionnaire), SANS fermer la fiche : on la laisse passer.
      if ((e.target as Element | null)?.closest?.('[data-echap-local]')) return;
      e.stopPropagation();
      // LOT SYNDIC-CONTACT-VALIDATION-SIMPLE-ET-IMMEUBLES-SUIVIS — Échap referme d'abord le bandeau « Enregistrer … ? »,
      // sans rien faire d'autre.
      if (questionContact) { setQuestionContact(false); return; }
      annuler();
    };
    document.addEventListener('keydown', auClavier, true);
    return () => document.removeEventListener('keydown', auClavier, true);
  }, [annuler, questionContact]);
  /** Un clic (appui) HORS du bandeau « Enregistrer … ? » le referme sans rien faire. `pointerdown`/`mousedown` et non
   *  `click` : le clic qui a OUVERT le bandeau ne peut pas le refermer aussitôt. */
  const bandeau = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!questionContact) return;
    const dehors = (e: Event): void => {
      if (bandeau.current !== null && !bandeau.current.contains(e.target as Node)) setQuestionContact(false);
    };
    document.addEventListener('mousedown', dehors, true);
    document.addEventListener('touchstart', dehors, true);
    return () => { document.removeEventListener('mousedown', dehors, true); document.removeEventListener('touchstart', dehors, true); };
  }, [questionContact]);
  useEffect(() => { boite.current?.focus(); }, []);

  /**
   * ══ 🔴🔴 LOT SYNDIC-ANTI-DOUBLON-ET-PROPOSITION-PAR-ADRESSE ═════════════════════════════════════════════════════
   * PARTIE 1 — pendant la création (dès qu'un champ compte, sans attendre « Valider »), la saisie est comparée à TOUT
   * l'annuaire : nom, adresse, e-mail, téléphone (cabinet ET contacts). Un seul critère suffit pour AVERTIR ; « Créer
   * quand même » reste possible, et le serveur trace la création avec les critères ignorés.
   * PARTIE 2 — à l'ouverture depuis un bien ou une adresse, AVANT le formulaire : les syndics déjà connus pour la même
   * adresse postale (autre bien du portefeuille, adresse de la copropriété, même parcelle).
   */
  const [comparables, setComparables] = useState<SyndicComparable[] | null>(null);
  const creation = mode === 'edition' && syndicId === null;
  useEffect(() => {
    if (!creation || comparables !== null) return undefined;
    let vivant = true;
    void fetch('/api/admin/gestion/syndics/comparables', { cache: 'no-store' })
      .then((r) => r.json() as Promise<{ etat?: string; syndics?: SyndicComparable[] }>)
      .then((j) => { if (vivant) setComparables(j.etat === 'ok' && Array.isArray(j.syndics) ? j.syndics : []); })
      .catch(() => { if (vivant) setComparables([]); });
    return () => { vivant = false; };
  }, [creation, comparables]);
  const doublons = useMemo((): DoublonSyndic[] => {
    if (!creation || comparables === null) return [];
    const c = comparableDeLaSaisie({ ...form, contacts: [...form.contacts, ...(edition?.brouillon ? [edition.brouillon] : [])] });
    return saisieComparable(c) ? doublonsDuSyndic(c, comparables) : [];
  }, [creation, comparables, form, edition]);
  /** « Créer quand même » : ce qui a été montré et accepté (renvoyé au serveur, qui trace la création). */
  const [accepte, setAccepte] = useState<DoublonIgnore[] | null>(null);
  const [etapeDoublon, setEtapeDoublon] = useState<DoublonSyndic[] | null>(null);
  const depuisUnBien = immeubleDepart !== null && immeubleDepart.libelle.trim() !== '';
  /** « Sélectionner ce syndic pour ce bien » / « Le rattacher à ce bien » : le syndic EXISTANT reçoit l'immeuble du
   *  bien (comme adresse de sa copropriété quand on la connaît), puis la fenêtre se ferme. Rien n'est créé. */
  /**
   * 🔴 LOT FICHE-SYNDIC-UNIQUE-ET-PARTAGEE — après le rattachement, la fenêtre ne se ferme plus d'un coup : elle dit
   * « Syndic X rattaché — N contacts syndic et M habitants / gardien partagés avec K autres biens », et propose les
   * contacts du cabinet quand l'immeuble est une copropriété NOUVELLE de ce syndic. Le bien rejoint la copropriété
   * existante quand il est dans le même immeuble (le serveur la retrouve par l'adresse) — aucune copropriété en double.
   */
  const [confirmation, setConfirmation] = useState<ResumeRattachement | null>(null);
  /** 🔴 (16/11/2026) le conflit de parcelle demandé par le serveur, et la reprise avec le choix « Oui, je confirme ». */
  const [etapeConflit, setEtapeConflit] = useState<{ conflits: ConflitAConfirmer[]; reprendre: (k: ConflitAConfirmer[]) => void } | null>(null);
  /** 🔴 (Arno, 29/11/2026, 15h31, point 2) des informations DÉJÀ saisies modifiées : la fenêtre « Modifier … ? » (ancienne → nouvelle), puis la reprise */
  const [aConfirmerModif, setAConfirmerModif] = useState<{ changements: Changement[]; reprendre: () => void } | null>(null);
  /** 🔴 (décision d'Arno, 29/11/2026, (1)) le récapitulatif « Ce qui change » porte une modification de valeur déjà saisie : il en est la confirmation */
  const [recapModif, setRecapModif] = useState(false);
  /** Variante « location » : le choix est rendu au formulaire du bien, SANS écriture (le bien n'existe pas encore). */
  const choisirSansEcrire = (s: { id: number; nom: string; ville: string | null }): void => { onChoisi?.(s); onFerme(); };
  const choisirParId = async (id: number): Promise<void> => {
    try {
      const r = await fetch(`/api/admin/gestion/syndics/${id}`, { cache: 'no-store' });
      const j = (await r.json()) as { etat?: string; fiche?: Fiche };
      if (j.etat === 'ok' && j.fiche) { choisirSansEcrire({ id, nom: j.fiche.nom, ville: j.fiche.ville }); return; }
    } catch { /* repli ci-dessous */ }
    setErreur('Ce syndic n’a pas pu être lu.');
  };
  const selectionner = async (id: number, coproCle: string | null = null, confirmes: readonly ConflitAConfirmer[] = []): Promise<void> => {
    if (immeubleDepart === null || immeubleDepart.libelle.trim() === '') return;
    setEnvoi(true); setErreur(null); setEtapeConflit(null);
    const r = await rattacherAuBien(id, immeubleDepart, coproCle, lotDepart, confirmes);
    setEnvoi(false);
    /* 🔴 (16/11/2026) conflit de parcelle : la question est posée ; « Oui, je confirme » renvoie le rattachement avec le choix noté. */
    if (r.conflits !== undefined) { setEtapeConflit({ conflits: r.conflits, reprendre: (k) => void selectionner(id, coproCle, k) }); return; }
    if (r.erreur !== null) { setErreur(r.erreur); return; }
    if (r.resume === null) { onFerme(); return; }
    setConfirmation(r.resume);
  };
  /**
   * « Voir la fiche » — 🔴 LOT FICHE-SYNDIC-UNIQUE-ET-PARTAGEE (Arno) : la fiche existante s'ouvre PAR-DESSUS ; la
   * saisie en cours n'est pas perdue, on la retrouve en refermant.
   */
  const [ficheVue, setFicheVue] = useState<number | null>(null);
  const voirLaFiche = (id: number): void => { setFicheVue(id); };
  useEffect(() => { ficheVueOuverte.current = ficheVue !== null; }, [ficheVue]);

  /**
   * ══ 🔴🔴 LOT FICHE-SYNDIC-UNIQUE-ET-PARTAGEE — « CETTE MODIFICATION S'APPLIQUERA AUX N BIENS » ═══════════════════
   * Depuis un bien, une modification de la fiche COMMUNE est annoncée avant d'être enregistrée : niveau cabinet (tous
   * les biens du cabinet), niveau copropriété (tous les biens de l'immeuble). Retirer un contact (« Ne travaille plus
   * ici », « Détacher de la copropriété ») ou un habitant passe par le même « Valider », donc par le même avertissement.
   * Rien n'est annoncé quand la fiche ne sert qu'à ce bien.
   */
  const motPartage = (f: SyndicForm): string | null => {
    if (syndicId === null || fiche === null || lotDepart === null) return null;
    const n = niveauxModifies(initial, f, cleDepart);
    return motAvertissementPartage({
      cabinet: n.cabinet ? biensDuCabinet(fiche).length : null,
      copropriete: n.copropriete ? biensDeLaCopropriete(fiche, cleDepart).length : null,
    });
  };
  const [etapePartage, setEtapePartage] = useState<string | null>(null);
  /** 🔴 (Arno, 28/11/2026, 14h00, point 3) ouverte par « Modifier » des contacts : une fois la fiche lue, elle défile jusqu'aux contacts (une seule fois) */
  const departContactsFait = useRef(false);
  useEffect(() => {
    if (!departContacts || departContactsFait.current || mode !== 'edition' || typeof document === 'undefined') return;
    departContactsFait.current = true;
    (document.querySelector('[data-fsy-titre-contacts]') as HTMLElement | null)?.scrollIntoView?.({ block: 'start' });
  }, [departContacts, mode]);
  // (18h41, point 3) le contact demandé, ouvert en modification dès la fiche lue — une fois ; la saisie peut être recalculée juste après la lecture (les
  // clés d'écran des contacts changent alors) : tant que la clé posée a disparu, on la repose sur le même contact (même identifiant)
  const departContactFait = useRef<string | null>(null);
  useEffect(() => {
    if (departContact === null || mode !== 'edition') return;
    if (departContactFait.current !== null && form.contacts.some((x) => x.cle === departContactFait.current)) return;
    const c = form.contacts.find((x) => x.id !== null && Number(x.id) === Number(departContact)); // (un identifiant peut arriver en chaîne)
    if (c === undefined) return;
    departContactFait.current = c.cle;
    /* une synchronisation avec la fiche LUE (une seule fois par clé : le garde ci-dessus) ; elle ne peut se faire au rendu, la fiche arrivant du serveur */
    /* eslint-disable react-hooks/set-state-in-effect */
    setOuverts((o) => (o.includes(c.cle) ? o : [...o, c.cle]));
    setEdition({ cle: c.cle, brouillon: copieContact(c), nouveau: false });
    /* eslint-enable react-hooks/set-state-in-effect */
    setTimeout(() => (document.querySelector('.fsy-contact-edit') as HTMLElement | null)?.scrollIntoView?.({ block: 'center' }), 0);
  }, [departContact, mode, form.contacts]);
  /** 🔴 (Arno, 28/11/2026, décision « 2A ») les lignes de « Ce qui change », montrées avec l'étape d'enregistrement */
  const [recap, setRecap] = useState<string[]>([]);
  /* 🔴🔴 (Arno, 29/11/2026, 18h41, point 3) « Valider » d'un contact DÉJÀ ENREGISTRÉ l'enregistre : « Ce qui change » (une seule confirmation, aa017912,
     détaillée champ par champ), puis « Confirmer » → la même fonction serveur (PUT du syndic), journalisée. CE QU'IL Y AVAIT : le contact était reporté
     dans la fiche, sans rien dire ; il fallait encore « Valider » le pied puis « Confirmer » — sans quoi la modification se perdait à la fermeture. */
  const enregistrerContact = (f: SyndicForm): void => {
    if (syndicId === null) return;
    const lignes = changementsSyndic(initial, f);
    if (lignes.length === 0) return;
    setRecapModif(modificationsDejaSaisiesSyndic(versSaisie(initial), versSaisie(f)).length > 0);
    setEtapePartage(motPartage(f) ?? ''); setRecap(lignes);
  };
  const connus = useSyndicsConnus(mode === 'recherche' && depuisUnBien ? immeubleDepart : null, lotDepart, ancienSyndicId);
  const [connusEcartes, setConnusEcartes] = useState(false);
  /** 🔴 (Arno, 17/11/2026) « Ajouter un syndic » (en-tête, Gestion) : la recherche d'abord — le curseur va dans le champ de recherche. */
  const [appelRecherche, setAppelRecherche] = useState(0);

  /** « Rattacher cet immeuble à ce syndic » : SA fiche s'ouvre, l'immeuble déjà ajouté (et donc à valider). */
  const rattacherA = async (id: number): Promise<void> => {
    setSyndicId(id);
    const f = await charger(id);
    if (f === null || immeubleDepart === null || immeubleDepart.libelle.trim() === '') return;
    const base = versFormulaire(f, lotDepart);
    if (!base.immeubles.some((x) => cleImmeuble(x.libelle) === cleImmeuble(immeubleDepart.libelle))) {
      setForm({ ...base, immeubles: [...base.immeubles, immeubleDepart] });
    }
  };

  /**
   * VALIDER — enregistre puis ferme. Rien n'a bougé ⇒ on ferme simplement.
   * 🔴 Un contact en cours de modification NON validé ⇒ on demande d'abord « Valider aussi les modifications du
   * contact … ? » (`questionContact`), puis `validerAvec` reprend avec ou sans lui.
   */
  const valider = async (passe: { ignores?: DoublonIgnore[]; partage?: boolean; modifConfirmee?: boolean } = {}, f: SyndicForm = form): Promise<void> => {
    /* 🔴 LOT FICHE-SYNDIC-UNIQUE-ET-PARTAGEE — la fiche est commune : on le dit avant d'enregistrer. */
    if (!passe.partage) {
      /* Un contact en cours de modification compte aussi : c'est lui que la question « Enregistrer … ? » ajoutera. */
      const fx = edition !== null && contactEnCours ? appliquerBrouillon(f, edition) : f;
      const m = motPartage(fx);
      // 🔴🔴 (Arno, 28/11/2026, décision « 2A ») « Ce qui change », avant « Enregistrer » : la liste de ce qui sera écrit (syndic existant)
      const lignes = syndicId !== null ? changementsSyndic(initial, fx) : [];
      // 🔴 (décision d'Arno, 29/11/2026, (1)) une valeur DÉJÀ saisie change : CE récapitulatif est la fenêtre « Modifier … ? » (ancienne → nouvelle), sans seconde
      setRecapModif(syndicId !== null && modificationsDejaSaisiesSyndic(versSaisie(initial), versSaisie(fx)).length > 0);
      if (m !== null || lignes.length > 0) { setEtapePartage(m ?? ''); setRecap(lignes); return; }
    }
    /* 🔴 LOT SYNDIC-ANTI-DOUBLON — à la création, un doublon possible non encore accepté : le pied le dit d'abord. Une
       fois accepté (« Créer quand même »), les étapes existantes du Valider (parcelle, conflit) suivent normalement. */
    if (syndicId === null && doublons.length > 0 && accepte === null && passe.ignores === undefined) { setEtapeDoublon(doublons); return; }
    /* 🔴 LOT 6 (accord d'Arno, 16/11/2026) — conflit de parcelle, « Même syndic : regrouper ? » et l'alerte « autres adresses
       postales » ont QUITTÉ la fiche syndic : ils sont posés par la fiche copropriété, à son « Valider ». */
    if (contactEnCours) { setQuestionContact(true); return; }
    await validerAvec(f, false, { ignores: passe.ignores, modifConfirmee: passe.modifConfirmee });
  };

  /** LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — le serveur a renvoyé des coordonnées déjà utilisées, NON confirmées
   *  (un chemin qui n'est pas passé par le « Valider » d'un contact) : on les montre, et on confirme ou on revient. */
  const [avertServeur, setAvertServeur] = useState<{ lignes: string[]; f: SyndicForm; conflits?: ConflitAConfirmer[] } | null>(null);
  // 🔴 (Arno, 29/11/2026, 12h04, point 1) le serveur a refusé un e-mail en doublon dans l'annuaire de ce syndic (deux personnes en même temps) : la même fenêtre
  const [doublonServeur, setDoublonServeur] = useState<{ rang: number; doublons: DoublonEmail[]; f: SyndicForm; confirme: boolean; conflits?: ConflitAConfirmer[] } | null>(null);
  const validerAvec = async (f: SyndicForm, confirme = false, ctx: { conflits?: ConflitAConfirmer[]; ignores?: DoublonIgnore[]; modifConfirmee?: boolean } = {}): Promise<void> => {
    const ignores = ctx.ignores ?? accepte;
    setAvertServeur(null); setEtapeConflit(null);
    setQuestionContact(false);
    setEdition(null);
    // Rien n'a bougé sur un syndic existant ⇒ on ferme : un syndic ancien sans adresse complète reste CONSULTABLE.
    if (syndicId !== null && !formulaireModifie(initial, f)) { onFerme(); return; }
    if (f !== form) setForm(f);
    if (f.nom.trim() === '') { setTente(true); setErreur('Le nom du cabinet est obligatoire.'); return; }
    // 🔴 LOT FICHE-SYNDIC-COORDONNEES-ET-ENTETE — rue, code postal (5 chiffres) et ville obligatoires.
    // 🔴 (décision d'Arno, 29/11/2026) exigées seulement si les coordonnées du CABINET changent (ou à la création) : modifier un CONTACT reste permis
    if (adresseManquante(f).length > 0 && (syndicId === null || cabinetModifie(versSaisie(initial), versSaisie(f)))) { setTente(true); setErreur(MOTIF_ADRESSE_INCOMPLETE); return; }
    const sansNom = f.contacts.find((c) => !contactNomme({ titre: valeurDuChoix(c.titreChoix, c.titreLibre), prenom: c.prenom, nom: c.nom })
      && c.coordonnees.some((k) => k.valeur.trim() !== ''));
    if (sansNom) { setErreur('Chaque contact doit avoir au moins un nom ou un titre.'); return; }
    // 🔴🔴 (Arno, 29/11/2026, 15h31, point 2) un syndic EXISTANT dont une information déjà saisie change (cabinet, contact enregistré) : la fenêtre d'abord
    if (syndicId !== null && ctx.modifConfirmee !== true) {
      const ch = modificationsDejaSaisiesSyndic(versSaisie(initial), versSaisie(f));
      if (ch.length > 0) { setAConfirmerModif({ changements: ch, reprendre: () => void validerAvec(f, confirme, { ...ctx, modifConfirmee: true }) }); return; }
    }
    setAConfirmerModif(null);
    setEnvoi(true); setErreur(null);
    try {
      const r = await fetch(syndicId === null ? '/api/admin/gestion/syndics' : `/api/admin/gestion/syndics/${syndicId}`, {
        method: syndicId === null ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          /* 🔴 LOT 6 — les adresses de la copropriété ne partent PLUS de la fiche syndic (elles se gèrent dans la fiche copropriété) :
             un formulaire ouvert avant un ajout fait là-bas retirerait cette adresse à son « Valider ». */
          ...sansAdressesCopro(versSaisie(f)), ...(confirme ? { confirmeDoublons: true } : {}), ...(ctx.modifConfirmee === true ? { confirmeModification: true } : {}),
          // LOT SYNDIC-ANTI-DOUBLON — « Créer quand même » : les doublons possibles montrés et acceptés.
          ...(syndicId === null && ignores !== null && ignores.length > 0 ? { doublonsSyndicIgnores: ignores } : {}),
          // 🔴 (16/11/2026) les conflits de parcelle confirmés (« Oui, je confirme ») : le serveur les note
          ...(ctx.conflits !== undefined && ctx.conflits.length > 0
            ? { conflitsParcelle: ctx.conflits.map((k) => ({ immeuble: k.immeuble, autre: k.libelle, parcelle: k.parcelle })) } : {}),
        }),
      });
      const j = (await r.json()) as { ok?: boolean; id?: number; erreur?: string; avertissement?: string[]; doublonsSyndic?: DoublonSyndic[]; conflitsParcelle?: ConflitAConfirmer[];
        doublonsEmail?: Array<{ rang: number; doublons: DoublonEmail[] }>; aConfirmer?: Changement[] };
      // 🔴 (15h31, point 2) le serveur a vu des informations déjà saisies modifiées (la fiche a changé entre-temps) : la même fenêtre, rien n'est écrit
      if (Array.isArray(j.aConfirmer) && j.aConfirmer.length > 0) { setAConfirmerModif({ changements: j.aConfirmer, reprendre: () => void validerAvec(f, confirme, { ...ctx, modifConfirmee: true }) }); return; }
      // 🔴 (12h04, point 1) rien n'a été écrit : la fenêtre « déjà utilisée », pour le premier contact concerné
      if (Array.isArray(j.doublonsEmail) && j.doublonsEmail.length > 0) {
        setDoublonServeur({ rang: j.doublonsEmail[0].rang, doublons: j.doublonsEmail[0].doublons, f, confirme, conflits: ctx.conflits }); return;
      }
      /* LOT SYNDIC-ANTI-DOUBLON — le serveur a trouvé un doublon que l'écran n'avait pas fait accepter (l'annuaire a pu
         changer entre-temps) : on le montre, rien n'a été écrit. */
      if (Array.isArray(j.doublonsSyndic) && j.doublonsSyndic.length > 0) { setAccepte(null); setEtapeDoublon(j.doublonsSyndic); return; }
      if (Array.isArray(j.avertissement) && j.avertissement.length > 0 && !confirme) { setAvertServeur({ lignes: j.avertissement, f, conflits: ctx.conflits }); return; }
      /* 🔴 (16/11/2026) une copropriété reçue, une adresse de la même parcelle gérée par un AUTRE syndic : la même question que la fiche
         copropriété ; rien n'a été écrit. « Oui, je confirme » renvoie la saisie avec le choix, que le serveur note. */
      if (Array.isArray(j.conflitsParcelle) && j.conflitsParcelle.length > 0) {
        const conflits = j.conflitsParcelle;
        setEtapeConflit({ conflits, reprendre: (k) => void validerAvec(f, confirme, { ...ctx, ignores: ignores ?? undefined, conflits: k }) }); return;
      }
      if (!r.ok || j.ok !== true) { setErreur(j.erreur ?? 'Enregistrement impossible.'); return; }
      await rafraichirImmeubles();
      // Variante « location » : le syndic créé (ou complété) est rendu au formulaire du bien.
      const idFinal = syndicId ?? (typeof j.id === 'number' ? j.id : null);
      if (onChoisi !== undefined && idFinal !== null) onChoisi({ id: idFinal, nom: f.nom, ville: f.ville || null });
      onFerme();
    } catch {
      setErreur('Enregistrement impossible : le serveur n’a pas répondu.');
    } finally {
      setEnvoi(false);
    }
  };

  const supprimer = async (): Promise<void> => {
    if (syndicId === null) return;
    setEnvoi(true); setErreur(null);
    try {
      const r = await fetch(`/api/admin/gestion/syndics/${syndicId}`, { method: 'DELETE' });
      const j = (await r.json()) as { ok?: boolean; erreur?: string };
      if (!r.ok || j.ok !== true) { setErreur(j.erreur ?? 'Suppression impossible.'); return; }
      await rafraichirImmeubles();
      onFerme();
    } catch {
      setErreur('Suppression impossible : le serveur n’a pas répondu.');
    } finally {
      setEnvoi(false);
    }
  };

  /**
   * ══ 🔴 LOT SYNDIC-RETIRER-DE-LA-RESIDENCE — « SUPPRIMER CE SYNDIC DE CETTE RÉSIDENCE » ═══════════════════════════
   * DEPUIS UN BIEN seulement, et seulement si sa copropriété est ENREGISTRÉE chez ce syndic (une copropriété encore
   * « en attente de validation » n'a pas de lien à fermer). Des modifications en cours ⇒ le bandeau le dit d'abord ;
   * sinon une confirmation, puis le retrait est enregistré AUSSITÔT (fermé, historisé, rien d'effacé), et l'écran hôte
   * enchaîne sur le choix d'un autre syndic pour ce bien.
   */
  const coproDuBien = mode === 'edition' && syndicId !== null && fiche !== null && cleDepart !== null
    ? (fiche.coproprietes.find((c) => c.cle === cleDepart) ?? null) : null;
  const demanderRetrait = (): void => {
    if (modifie) { setErreur('Validez ou abandonnez vos modifications avant de retirer ce syndic'); return; }
    setErreur(null); setRetrait(true);
  };
  const retirer = async (): Promise<void> => {
    if (syndicId === null || coproDuBien === null) return;
    setEnvoi(true); setErreur(null);
    try {
      const r = await fetch(`/api/admin/gestion/syndics/${syndicId}/retirer-copropriete`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ immeuble: coproDuBien.libelle }),
      });
      const j = (await r.json()) as { ok?: boolean; erreur?: string };
      if (!r.ok || j.ok !== true) { setErreur(j.erreur ?? 'Retrait impossible.'); return; }
      await rafraichirImmeubles();
      if (onRetireDeLaResidence) onRetireDeLaResidence(syndicId); else onFerme();
    } catch {
      setErreur('Retrait impossible : le serveur n’a pas répondu.');
    } finally {
      setEnvoi(false);
    }
  };
  const blocRetrait = coproDuBien === null || fiche === null ? null : retrait ? (
    <div className="fsy-retrait-confirmer" role="group" aria-label="Confirmer le retrait du syndic de cette résidence">
      {/* LOT SYNDIC-RETRAIT-RESIDENCE-MESSAGE-SIMPLE — CE QU'IL Y AVAIT : « Retirer X de la copropriété A ? Lots
          concernés : lot …. Le syndic, ses autres copropriétés et son catalogue de contacts sont conservés. » Trois lignes
          plus simples ; « Lots concernés » retiré du message (accord d'Arno) — le comportement, lui, est inchangé : TOUS
          les lots du portefeuille de cette copropriété perdent ce syndic. */}
      <p className="fsy-retrait-question"><strong>Détacher {nomAvecVille(fiche.nom, fiche.ville)} de cette copropriété ?</strong></p>
      <p className="fsy-retrait-adresse">{adresseImmeuble(coproDuBien.libelle, coproDuBien.codePostal, coproDuBien.commune)}</p>
      <p className="fsy-retrait-note fsy-discret">Le syndic et ses contacts restent enregistrés dans la base des syndics.</p>
      <div className="fsy-boutons">
        <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setRetrait(false)} disabled={envoi}>Annuler</button>
        <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => void retirer()} disabled={envoi}>Oui, retirer de cette résidence</button>
      </div>
    </div>
  ) : (
    /* LOT SYNDIC-BOUTONS-DETACHER-ET-FERMETURE — CE QU'IL Y AVAIT : « Supprimer ce syndic de cette résidence ». */
    <button type="button" className="fsy-retrait" onClick={demanderRetrait}>Détacher / remplacer le syndic de cette résidence</button>
  );

  /** « Choisir celui-ci » (doublon) : Location — rendu au formulaire du bien, sans écriture ; Gestion depuis un bien — rattaché à son immeuble (le geste
   *  « Sélectionner ce syndic pour ce bien » d'avant) ; sans bien (écran « Syndics ») — pas de choix. */
  const choisirDoublon = variante !== 'gestion' ? (id: number) => void choisirParId(id) : depuisUnBien ? (id: number) => void selectionner(id) : undefined;
  /** « Créer un nouveau syndic » : le formulaire vide (l'immeuble du bien pré-rempli) ; 🔴 (Arno, 17/11/2026) depuis la recherche, le NOM tapé pré-rempli. */
  const creer = (nom = ''): void => { setForm({ ...formulaireVide(immeubleDepart, lotDepart), nom: nom.trim() }); setInitial(formulaireVide(null, lotDepart)); setMode('edition'); };

  // LOT SYNDIC-TITRE-APRES-RETRAIT — juste après « Supprimer ce syndic de cette résidence » (l'hôte passe l'ancien
  // syndic), la recherche s'intitule « Rattacher un nouveau syndic de copropriété » ; par tout autre chemin, inchangé.
  const titre = mode === 'recherche' ? (ancienSyndicId !== null ? 'Rattacher un nouveau syndic de copropriété' : 'Syndic de la copropriété')
    // LOT SYNDIC-NOM-VILLE-ET-NOTE-VIDE — « NOM / Ville » : le nom affiché, calculé ; jamais réécrit en base.
    : syndicId === null ? 'Créer un syndic' : (fiche !== null ? nomAvecVille(fiche.nom, fiche.ville) : 'Syndic');

  // 🔴 (Arno, 29/11/2026, 12h04, point 1) le refus du serveur (e-mail en doublon dans l'annuaire de ce syndic) : la même fenêtre
  /** l'existant, dans la fiche : par son identifiant, sinon par l'e-mail en cause (un contact encore nouveau) */
  const cleExistantServeur = (d: NonNullable<typeof doublonServeur>, x: DoublonEmail): string | undefined => d.f.contacts.find((c, i) => i !== d.rang && (x.existant.id !== null
    ? c.id === x.existant.id : c.coordonnees.some((k) => k.sorte === 'email' && cleEmailDoublon(k.valeur) === cleEmailDoublon(x.email))))?.cle;
  /** « Utiliser ce contact existant » : un contact NOUVEAU en doublon est retiré de la saisie (rien n'était écrit) ; l'existant s'ouvre */
  const utiliserExistantServeur = (d: NonNullable<typeof doublonServeur>, x: DoublonEmail): void => {
    setDoublonServeur(null);
    const soi = d.f.contacts[d.rang];
    const cle = cleExistantServeur(d, x);
    if (soi !== undefined && soi.id === null) setForm({ ...d.f, contacts: d.f.contacts.filter((_, i) => i !== d.rang) });
    if (cle !== undefined && !ouverts.includes(cle)) setOuverts([...ouverts, cle]);
  };
  /** « Créer quand même » : la saisie renvoyée, les e-mails en doublon confirmés pour ce contact */
  const creerQuandMemeServeur = (d: NonNullable<typeof doublonServeur>): void => {
    setDoublonServeur(null);
    const soi = d.f.contacts[d.rang];
    if (soi === undefined) return;
    const accepte = { ...soi, doublonsEmailAcceptes: [...(soi.doublonsEmailAcceptes ?? []), ...d.doublons.map((x) => x.email)] };
    void validerAvec({ ...d.f, contacts: d.f.contacts.map((c, i) => (i === d.rang ? accepte : c)) }, d.confirme, { conflits: d.conflits });
  };
  const fenetreDoublonServeur = doublonServeur === null ? null : (
    <FenetreDoublonEmail syndic={nomAvecVille(doublonServeur.f.nom, doublonServeur.f.ville)} doublons={doublonServeur.doublons} envoi={envoi}
      onAnnuler={() => setDoublonServeur(null)} onUtiliser={(x) => utiliserExistantServeur(doublonServeur, x)} onCreer={() => creerQuandMemeServeur(doublonServeur)} />
  );

  return (
    <div className="fsy-voile" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) annuler(); }}>
      <style>{CSS_FICHE_SYNDIC}</style>
      <style>{CSS_BOUTON_COPIER + CSS_SELECTION_MAILS + CSS_CONTACT_EN_LIGNES}</style>
      {/* Variante « location » : texte des boutons rouges en couleur de SURFACE (convention de la tuile Location), lisible sur
          le rouge clair du thème Sombre. La Gestion garde son style. */}
      {variante === 'location' && <style>{'.fsy--location .svv-btn-primary{color:var(--color-svv-surface)}'}</style>}
      <EpureeContexte.Provider value={epuree}>
      {fenetreDoublonServeur}
      {/* 🔴 (Arno, 29/11/2026, 15h31, point 4) la trame rose du syndic (classe partagée, globals.css) */}
      <div className={`fsy trame-syndic${variante === 'location' ? ' fsy--location' : ''}${epuree ? ' fsy-epuree' : ''}`} role="dialog" aria-modal="true" aria-labelledby="fsy-titre" tabIndex={-1} ref={boite}
        {...(epuree ? { 'data-fsy-epuree': '' } : {})}>
        <div className="fsy-tete">
          <h2 className="fsy-titre" id="fsy-titre">{titre}</h2>
          {/* 🔴🔴 (Arno, 17/11/2026 : « MÊME RÈGLE PARTOUT, recherche d'abord, création seulement depuis les résultats : le bouton « Créer un nouveau syndic »
              de la fenêtre côté Gestion […] ouvre désormais la recherche des syndics existants ; « Créer le syndic « <texte tapé> » » n'apparaît que sous les
              résultats […] Les boutons restent à leur place, seul leur parcours change ; libellé possible « Ajouter un syndic ». ») — le bouton reste dans la
              ligne de titre ; il mène à la recherche (l'encadré « déjà connu » écarté, le curseur dans le champ), jamais au formulaire. */}
          {/* 🔴 LOT SYNDIC-CONTACT-PARTI-ET-BOUTON-CREER-EN-HAUT (accord d'Arno pour ce déplacement) — CE QU'IL Y AVAIT :
              « Créer un nouveau syndic » sous la liste des résultats (hors de vue d'une longue liste). Il est dans la
              ligne de TITRE, fixe, juste à gauche de la croix ; seule la liste défile. Comportement inchangé. */}
          <span className="fsy-tete-actions">
            {mode === 'recherche' && variante !== 'location' && (
              <button type="button" className="svv-btn svv-btn-primary gst-btn fsy-creer-tete" onClick={() => { setConnusEcartes(true); setAppelRecherche((n) => n + 1); }}
                data-fsy-ajouter-syndic>Ajouter un syndic</button>
            )}
            <button type="button" className="fsy-croix" aria-label="Annuler et fermer" onClick={annuler}>×</button>
          </span>
        </div>

        <div className="fsy-corps">
          {/* 🔴 LOT FICHE-SYNDIC-UNIQUE-ET-PARTAGEE — le rattachement est fait : ce qui est désormais partagé. */}
          {confirmation !== null && <ConfirmationRattachement resume={confirmation} />}
          {confirmation === null && immeubles !== null && !immeubles.disponible && (
            <p className="fsy-alerte">L’annuaire des syndics n’est pas encore installé (migrations 324-325).</p>
          )}
          {confirmation === null && mode === 'chargement' && <p className="fsy-discret">Chargement…</p>}
          {/* 🔴 LOT SYNDIC-ANTI-DOUBLON — PARTIE 2 : un syndic déjà connu pour cette adresse, AVANT le formulaire. */}
          {confirmation === null && mode === 'recherche' && depuisUnBien && connus === null && <p className="fsy-discret">Recherche des syndics connus pour cette adresse…</p>}
          {confirmation === null && mode === 'recherche' && connus !== null && connus.length > 0 && !connusEcartes && (variante === 'location'
            ? <EncadreSyndicConnuLocation syndics={connus} envoi={envoi}
              /* 🔴🔴 (Arno, 17/11/2026 : « La création n'est JAMAIS accessible sans être passé par la recherche. ») — « Non » mène à la recherche */
              onRattacher={(c) => choisirSansEcrire({ id: c.syndic.id, nom: c.syndic.nom, ville: c.syndic.ville })} onNon={() => setConnusEcartes(true)} />
            : <EncadreSyndicConnu syndics={connus} envoi={envoi}
              onRattacher={(c) => void selectionner(c.syndic.id, c.copro.cle)} onNon={() => setConnusEcartes(true)} />
          )}
          {confirmation === null && mode === 'recherche' && (connus === null ? !depuisUnBien : (connus.length === 0 || connusEcartes)) && (
            <Recherche immeubleDepart={immeubleDepart} ancienSyndicId={ancienSyndicId} contexteCopropriete={contexteCopropriete}
              onRattacher={(id) => void (variante !== 'gestion' ? choisirParId(id) : rattacherA(id))}
              onCreer={creer} appel={appelRecherche} />
          )}
          {/* 🔴 LOT SYNDIC-ANTI-DOUBLON — PARTIE 1 : pendant la saisie d'un NOUVEAU syndic. */}
          {confirmation === null && creation && (
            <BandeauDoublonSyndic doublons={doublons} envoi={envoi} onVoir={voirLaFiche}
              /* 🔴 (Arno, 17/11/2026) Location : « Choisir celui-ci » — le choix rendu au formulaire du bien, sans écriture (comme un résultat de la recherche) */
              onSelectionner={choisirDoublon}
              /* 🔴 (Arno, 17/11/2026) « le même garde-fou de doublon » partout : les mêmes mots, Location et Gestion */
              motSelectionner="Choisir celui-ci" motCreer={MOT_CREER_MALGRE_DOUBLON} />
          )}
          {confirmation === null && mode === 'edition' && (
            <Edition onEnregistrerContact={enregistrerContact} form={form} setForm={setForm} fiche={fiche} syndicId={syndicId} onEcrire={ecrire} onEcrirePlusieurs={ecrirePlusieurs}
              connus={immeubles?.immeubles ?? []} suppression={suppression} setSuppression={setSuppression} demanderSuppression={demanderSuppression}
              envoi={envoi} onSupprimer={() => void supprimer()} tente={tente}
              ouverts={ouverts} setOuverts={setOuverts} edition={edition} setEdition={setEdition} cleDepart={cleDepart} adresseBien={adresseBien}
              retrait={blocRetrait} />
          )}
        </div>

        {aConfirmerModif !== null && (
          <FenetreConfirmerModification changements={aConfirmerModif.changements} onConfirmer={aConfirmerModif.reprendre} onAnnuler={() => setAConfirmerModif(null)} />)}
        {/* ══ LE PIED, TOUJOURS VISIBLE — hors de la zone qui défile ══ */}
        <div className="fsy-pied">
          {erreur !== null && <p className="fsy-alerte fsy-pied-alerte" role="alert">{erreur}</p>}
          {confirmation !== null ? (
            <div className="fsy-boutons">
              <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={onFerme}>Fermer</button>
            </div>
          ) : etapePartage !== null ? (
            <div className="fsy-boutons fsy-partage" role="group" aria-label={recap.length > 0 ? 'Ce qui change' : 'La fiche est partagée'} data-fsy-recap>
              {/* 🔴 (Arno, 28/11/2026, décision « 2A ») « Ce qui change », puis « Enregistrer » */}
              {recap.length > 0 && (
                <div className="fsy-recap">
                  {/* 🔴 (décisions d'Arno, 29/11/2026, (1) et (2)) une valeur déjà saisie qui change : « Modifier ces informations déjà saisies ? », chaque ligne
                      « … → … » en ancienne valeur grise barrée → nouvelle valeur ; « Annuler » / « Confirmer » (mêmes boutons partout, (3)) */}
                  <p className="fsy-recap-titre" data-fsy-recap-titre>{recapModif ? 'Modifier ces informations déjà saisies ?' : 'Ce qui change'}</p>
                  <ul className="fsy-recap-liste"><style>{CSS_MODIFICATION}</style>{recap.map((l, i) => {
                    const d = decouperLigneRecap(l);
                    return d === null ? <li key={i} data-fsy-recap-ligne>{l}</li>
                      : <li key={i} data-fsy-recap-ligne className="mdf-ligne"><span className="mdf-champ">{d.champ} : </span><del className="mdf-ancienne" data-ancienne>{d.ancienne}</del>
                        <span className="mdf-fleche" aria-hidden="true"> → </span><span className="mdf-nouvelle" data-nouvelle>{d.nouvelle}</span></li>;
                  })}</ul>
                </div>)}
              {etapePartage !== '' && <span className="fsy-question">{etapePartage}</span>}
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setEtapePartage(null)} disabled={envoi}>{recapModif ? 'Annuler' : 'Revenir'}</button>
              <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={envoi}
                onClick={() => { setEtapePartage(null); void valider({ partage: true, modifConfirmee: recapModif }); }}>{recapModif ? 'Confirmer' : 'Enregistrer'}</button>
            </div>
          ) : etapeDoublon !== null && etapeDoublon.length > 0 ? (
            <PiedDoublonSyndic doublons={etapeDoublon} envoi={envoi} onRevenir={() => setEtapeDoublon(null)}
              motCreer={MOT_CREER_MALGRE_DOUBLON} onChoisir={choisirDoublon}
              onCreer={() => {
                const acc = etapeDoublon.map((d) => ({ id: d.syndic.id, criteres: d.criteres }));
                setAccepte(acc); setEtapeDoublon(null);
                void valider({ ignores: acc });
              }} />
          ) : etapeConflit !== null ? (
            /* 🔴 (16/11/2026) le conflit de parcelle — la question de la fiche copropriété, mot pour mot. */
            <div className="fsy-boutons" role="alert" aria-label="Conflit de parcelle" data-fsy-conflit-parcelle>
              <span className="fsy-question">{questionConflitParcelle(etapeConflit.conflits)}</span>
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setEtapeConflit(null)} disabled={envoi}>Annuler</button>
              <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={envoi} data-fsy-conflit-oui
                onClick={() => etapeConflit.reprendre(etapeConflit.conflits)}>Oui, je confirme</button>
            </div>
          ) : avertServeur !== null ? (
            <div className="fsy-boutons fsy-avert-serveur" role="group" aria-label="Coordonnées déjà utilisées">
              <span className="fsy-question fsy-alerte-coord-texte">
                {avertServeur.lignes.map((l, i) => <span key={i}>{l}</span>)}
                <span>Enregistrer quand même ?</span>
              </span>
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setAvertServeur(null)}>Revenir</button>
              <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => void validerAvec(avertServeur.f, true, { conflits: avertServeur.conflits })}>Enregistrer quand même</button>
            </div>
          ) : questionContact && edition !== null ? (
            <div className="fsy-boutons" role="group" aria-label="Enregistrer les modifications de ce contact ?" ref={bandeau}>
              {/* 🔴 LOT SYNDIC-CONTACT-VALIDATION-SIMPLE-ET-IMMEUBLES-SUIVIS (accord d'Arno) — CE QU'IL Y AVAIT :
                  « Valider aussi les modifications de … ? » et trois boutons (Revenir / Non, sans ce contact / Oui,
                  valider aussi). Désormais un oui ou un non : « Non » abandonne CE contact et enregistre le reste ;
                  « Oui » enregistre tout. « Revenir » n'existe plus : Échap ou un clic hors du bandeau le referme. */}
              <span className="fsy-question">{questionDuContact(edition)}</span>
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => void validerAvec(form)}>Non</button>
              <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => {
                const b = edition.brouillon;
                if (!contactNomme({ titre: valeurDuChoix(b.titreChoix, b.titreLibre), prenom: b.prenom, nom: b.nom })) {
                  setQuestionContact(false); setErreur('Le contact en cours n’a ni prénom, ni nom, ni titre : complétez-le ou annulez-le.'); return;
                }
                void validerAvec(appliquerBrouillon(form, edition));
              }}>Oui</button>
            </div>
          ) : abandon ? (
            <div className="fsy-boutons" role="group" aria-label="Abandonner les modifications ?">
              <span className="fsy-question">Abandonner les modifications ?</span>
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setAbandon(false)}>Non, continuer</button>
              <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={onFerme}>Oui, abandonner</button>
            </div>
          ) : (
            <div className="fsy-boutons">
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={annuler} disabled={envoi}>Annuler</button>
              {mode === 'edition' && (
                <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => void valider()} disabled={envoi}>
                  {envoi ? 'Enregistrement…' : 'Valider'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      </EpureeContexte.Provider>
      {/* 🔴 LOT FICHE-SYNDIC-UNIQUE-ET-PARTAGEE — « Voir la fiche » : la fiche existante PAR-DESSUS, dans le même
          portail que la fenêtre (thème Sombre compris) ; en la fermant, on retrouve sa saisie intacte. */}
      {ficheVue !== null && typeof document !== 'undefined' && createPortal(
        <FicheSyndic key={`vue-${ficheVue}`} syndicId={ficheVue} onFerme={() => setFicheVue(null)} onEcrire={onEcrire} />,
        document.querySelector('.svv-adm-root') ?? document.body,
      )}
    </div>
  );
}

/**
 * LOT SYNDIC-CONTACT-VALIDATION-SIMPLE-ET-IMMEUBLES-SUIVIS — la question du bandeau : « Enregistrer les modifications
 * de Augustin JOREL ? » pour un contact existant, « Enregistrer le nouveau contact Prénom NOM ? » pour un nouveau.
 */
function questionDuContact(e: EtatEdition): string {
  const nom = prenomNom(e.brouillon.prenom, e.brouillon.nom);
  if (e.nouveau) return nom !== '' ? `Enregistrer le nouveau contact ${nom} ?` : 'Enregistrer le nouveau contact ?';
  return `Enregistrer les modifications de ${nom !== '' ? nom : 'ce contact'} ?`;
}

/**
 * ══ 🔴🔴 LOT 6 — « OUVRIR LA FICHE COPROPRIÉTÉ » (accord d'Arno, 16/11/2026) ════════════════════════════════════════════════════════════
 * Ce qui a quitté la fiche syndic (adresses de l'immeuble, contrôles de parcelle, habitants et gardien, digicodes, AG) vit dans la fiche
 * copropriété : ce lien l'ouvre PAR-DESSUS la fiche syndic, qui reste ouverte dessous (Échap ferme d'abord la fiche copropriété).
 */
const coprosOuvertes = { n: 0 };
function LienFicheCopropriete({ immeuble }: { immeuble: string }) {
  const [ouverte, setOuverte] = useState(false);
  useEffect(() => {
    if (!ouverte) return undefined;
    coprosOuvertes.n += 1;
    return () => { coprosOuvertes.n -= 1; };
  }, [ouverte]);
  return (
    <>
      <button type="button" className="fsy-lien-bouton fsy-ouvrir-copro" onClick={() => setOuverte(true)} data-fsy-ouvrir-copro={cleImmeuble(immeuble)}>
        Ouvrir la fiche copropriété
      </button>
      {ouverte && <FicheCopropriete immeuble={immeuble} onFerme={() => setOuverte(false)} />}
    </>
  );
}

/** Les adresses secondaires des copropriétés NE PARTENT PLUS de la fiche syndic (`adresses` absent : le serveur n'y touche pas). */
function sansAdressesCopro<T extends { immeubles: ReadonlyArray<{ adresses?: unknown }> }>(saisie: T): T {
  // `undefined` ne part pas dans le JSON : le serveur ne voit pas `adresses`, et n'y touche pas
  return { ...saisie, immeubles: saisie.immeubles.map((im) => ({ ...im, adresses: undefined })) };
}

// ══ ÉTAPE 1 — CHERCHER UN SYNDIC EXISTANT ═══════════════════════════════════════════════════════════════════════

function Recherche({ immeubleDepart, onRattacher, ancienSyndicId = null, onCreer, appel = 0, contexteCopropriete = null }: {
  immeubleDepart: ImmeubleSaisi | null; onRattacher: (id: number) => void;
  /** 🔴 (Arno, 20/11/2026) ouverte depuis la modale « Copropriété » : sa ligne de contexte et « Rattacher cette copropriété à ce syndic ». */
  contexteCopropriete?: { libelle: string; syndicActuel: string | null } | null;
  /** 🔴 (Arno, 17/11/2026) « Ajouter un syndic » a été cliqué : le curseur revient dans le champ de recherche. */
  appel?: number;
  /** 🔴🔴 (Arno, 17/11/2026 : « Aucun résultat (ou aucun ne convient) → sous la liste, un bouton « Créer le syndic « <texte tapé> » » qui ouvre la création
   *  existante avec le nom pré-rempli. ») — Location (46a5de61), puis partout (Arno, 17/11/2026 : « MÊME RÈGLE PARTOUT »). */
  onCreer?: (nom: string) => void;
  /** LOT SYNDIC-RETIRER-DE-LA-RESIDENCE — le syndic qu'on vient de retirer de cette copropriété : sans recherche, il
   *  passe en FIN de liste (jamais proposé en tête) ; une recherche le trouve comme les autres. */
  ancienSyndicId?: number | null;
}) {
  const [q, setQ] = useState('');
  const [liste, setListe] = useState<SyndicResume[] | null>(null);
  const champ = useRef<HTMLInputElement | null>(null);
  useEffect(() => { if (appel > 0) champ.current?.focus(); }, [appel]);
  useEffect(() => {
    let vivant = true;
    const t = setTimeout(() => {
      void fetch(`/api/admin/gestion/syndics?q=${encodeURIComponent(q)}`, { cache: 'no-store' })
        .then((r) => r.json() as Promise<{ syndics?: SyndicResume[] }>)
        .then((j) => { if (vivant) setListe(j.syndics ?? []); })
        .catch(() => { if (vivant) setListe([]); });
    }, 200);
    return () => { vivant = false; clearTimeout(t); };
  }, [q]);
  const i = immeubleDepart?.libelle.trim() ?? '';
  return (
    <div className="fsy-bloc">
      {contexteCopropriete !== null ? (
        <p className="fsy-discret" data-fsy-contexte-copro>
          Copropriété : <strong>{contexteCopropriete.libelle}</strong> — {contexteCopropriete.syndicActuel !== null
            ? <>syndic actuel : <strong>{contexteCopropriete.syndicActuel}</strong>.</> : 'aucun syndic connu.'}
        </p>
      ) : i !== '' && immeubleDepart !== null ? (
        <p className="fsy-discret">
          Immeuble : <strong>{adresseImmeuble(i, immeubleDepart.codePostal, immeubleDepart.commune)}</strong> — aucun syndic connu.
        </p>
      ) : immeubleDepart !== null && (
        <p className="fsy-discret">Ce bien n’a pas d’« Immeuble » dans l’export WIPPIMMO : il ne recevra un syndic que par son immeuble.</p>
      )}
      <label className="fsy-champ">
        <span>Chercher un syndic existant (nom, e-mail, téléphone, domaine)</span>
        <input type="search" ref={champ} value={q} onChange={(e) => setQ(e.target.value)} placeholder="ex. Citya, foncia.com…" autoFocus />
      </label>
      {liste === null ? <p className="fsy-discret">Recherche…</p> : liste.length === 0 ? (
        <p className="fsy-discret">Aucun syndic {q.trim() === '' ? 'enregistré pour l’instant' : 'ne répond à cette recherche'}.</p>
      ) : (
        <ul className="fsy-liste">
          {(ancienSyndicId !== null && q.trim() === ''
            ? [...liste.filter((s) => s.id !== ancienSyndicId), ...liste.filter((s) => s.id === ancienSyndicId)] : liste).map((s) => (
            <li key={s.id} className="fsy-resultat">
              <span className="fsy-resultat-nom">
                <strong>{nomAvecVille(s.nom, s.ville)}</strong>
                <span className="fsy-discret">{s.nbCoproprietes} copropriété{s.nbCoproprietes > 1 ? 's' : ''} · {s.nbBiens} bien{s.nbBiens > 1 ? 's' : ''}{s.email ? ` · ${s.email}` : ''}</span>
              </span>
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => onRattacher(s.id)} data-fsy-rattacher={s.id}>
                {contexteCopropriete !== null ? 'Rattacher cette copropriété à ce syndic' : i !== '' ? 'Rattacher cet immeuble à ce syndic' : 'Ouvrir'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {onCreer !== undefined && (q.trim() === ''
        ? <p className="fsy-discret" data-fsy-creer-apres-recherche>Tapez le nom, l’e-mail ou le téléphone du syndic : s’il n’est pas dans la liste, vous pourrez le créer.</p>
        : liste !== null && <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-creer-recherche" onClick={() => onCreer(q)} data-fsy-creer-recherche>
          Créer le syndic « {q.trim()} »</button>)}
    </div>
  );
}

// ══ LES LIENS : e-mail (mailto + composeur), téléphone (tel) ══════════════════════════════════════════════════════

function LienTel({ tel }: { tel: string }) {
  return <a href={lienTelephone(tel)}>{telephoneLisible(tel)}</a>;
}

/**
 * 🔴 LOT FICHE-SYNDIC-COORDONNEES-ET-ENTETE — LES LIENS D'ACTION, À DROITE, SUR LA MÊME LIGNE.
 * « Écrire depuis gestion@ » n'apparaît que pour un e-mail valide ; sans composeur disponible, c'est un `mailto:`.
 * « Copier » (qui a remplacé « Appeler ») n'apparaît que pour un numéro complet (10 chiffres au moins).
 */
/** 🔴🔴 (Arno, 28/11/2026, 15h03) la fenêtre « épurée » (ouverte depuis la fiche syndic de la Location) : ni « Copier », ni case, ni « Écrire depuis
 *  gestion@ » sur ses lignes — ces actions restent sur la fiche Location elle-même. Faux partout ailleurs. */
/** 🔴 (Arno, 29/11/2026, point 5) exporté : la fiche copropriété monte le formulaire de contact de cette fenêtre, épuré, sans le copier. */
export const EpureeContexte = createContext(false);

function ActionEcrire({ email, onEcrire }: { email: string; onEcrire?: (email: string) => void }) {
  if (useContext(EpureeContexte)) return null;
  const e = email.trim();
  if (!emailPlausible(e)) return null;
  // 🔴 (Arno, 28/11/2026, 12h17, point 2) « dans le prolongement de chaque ligne un bouton copier » ; la case pour écrire à plusieurs (avec le droit d'envoi)
  return (
    <span className="fsy-action fsy-actions-mail">
      <BoutonCopier valeur={e} quoi={`l’adresse ${e}`} />
      {onEcrire
        ? <><CaseMail email={e} /><button type="button" className="fsy-lien-bouton" onClick={() => onEcrire(e)}
            title="Écrire depuis gestion@ avec le composeur de l’application">Écrire depuis gestion@</button></>
        : <a href={`mailto:${e}`}>Écrire</a>}
    </span>
  );
}

/**
 * 🔴 LOT FICHE-SYNDIC-LIBELLES-ET-ALIGNEMENTS — « COPIER » REMPLACE « APPELER » (accord d'Arno). Il copie le numéro
 * AU FORMAT PAR PAIRES et dit « Copié » ; c'est le bouton du module (`BoutonCopier`), avec son repli quand le
 * presse-papiers refuse. Seulement pour un numéro complet. Le numéro lui-même reste cliquable (tel:) en lecture.
 */
/**
 * ══ 🔴🔴 Arno (28/11/2026, 14h00, point 2 ; décision « 1A », 524) — LES COORDONNÉES DU CABINET, EN LISTE ═══════════════════════════════════════════
 * « on doit pouvoir tout modifier : adresse, mail, téléphone, ajouter des numéros et des mails » : une ligne par téléphone (« Téléphone standard ») et par
 * e-mail (« E-mail contact »), chacune avec son libellé (menu : Standard, Ligne directe, Portable / Contact, Email service, Email direct, ou Personnalisé),
 * « × » pour la retirer, « + téléphone » / « + e-mail » pour en ajouter. Les mêmes actions qu'avant au bout de chaque ligne (« Copier », la case,
 * « Écrire depuis gestion@ »). Le premier téléphone et le premier e-mail gardent les noms d'avant (« Téléphone standard », « E-mail contact »).
 */
/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 11h24, point 3) LE BOUTON DE LA NOTE NE DISPARAÎT PLUS ═══════════════════════════════════════════════════════════════════════
 * « Note vide → fermée par défaut, “+ note” l'ouvre et devient “− note” ; si la note est vide (ou seulement des espaces), “− note” la referme ; si elle
 * contient du texte, elle reste ouverte et le bouton n'offre pas de la fermer (désactivé, avec la mention “note remplie”). À l'ouverture de la fenêtre,
 * une note déjà remplie s'affiche ouverte. » CE QU'IL Y AVAIT : « + note » disparaissait dès que la note était ouverte. PUR.
 */
export function etatBoutonNote(ouverte: boolean, texte: string): 'ouvrir' | 'fermer' | 'remplie' {
  if (texte.trim() !== '') return 'remplie';
  return ouverte ? 'fermer' : 'ouvrir';
}
export function BoutonNote({ ouverte, texte, onOuvrir, onFermer }: { ouverte: boolean; texte: string; onOuvrir: () => void; onFermer: () => void }) {
  const etat = etatBoutonNote(ouverte, texte);
  if (etat === 'ouvrir') return <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn fsy-ajout" onClick={onOuvrir} aria-expanded={false} data-ajouter-note>+ note</button>;
  if (etat === 'fermer') return <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn fsy-ajout" onClick={onFermer} aria-expanded data-fermer-note>− note</button>;
  return (
    <span className="fsy-note-remplie">
      <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn fsy-ajout" disabled aria-expanded title="La note contient du texte : elle reste ouverte"
        data-fermer-note data-note-remplie>− note</button>
      <span className="fsy-discret">note remplie</span>
    </span>
  );
}

function CoordonneesCabinetEdit({ form, setForm, onEcrire, ajoutNote = null }: { form: SyndicForm; setForm: (f: SyndicForm) => void; onEcrire?: (email: string) => void;
  /** (Arno, 28/11/2026, 15h03) fenêtre épurée : « + note » sur la même ligne que « + téléphone » et « + e-mail », de même taille */
  ajoutNote?: React.ReactNode }) {
  const liste = form.cabinet ?? [];
  const maj = (cle: string, k: CoordonneeForm): void => setForm({ ...form, cabinet: liste.map((x) => (x.cle === cle ? k : x)) });
  const retirer = (cle: string): void => setForm({ ...form, cabinet: liste.filter((x) => x.cle !== cle) });
  const ajouter = (sorte: 'telephone' | 'email'): void => {
    const k = coordonneeVide(sorte);
    const c = choixDe(LIBELLE_DEFAUT_CABINET[sorte], libellesCabinetDe(sorte));
    setForm({ ...form, cabinet: [...liste, { ...k, choix: c.choix, libre: c.libre }] });
  };
  const ligne = (k: CoordonneeForm, n: number) => {
    const tel = k.sorte === 'telephone';
    const nom = tel ? (n === 0 ? 'Téléphone standard' : n === 1 ? 'Second téléphone standard' : `Téléphone standard ${n + 1}`)
      : (n === 0 ? null : `E-mail contact ${n + 1}`);
    return (
      <div key={k.cle} className={`fsy-duo fsy-coord-cabinet${onEcrire !== undefined ? ' fsy-coord--ecrire' : ''}`} data-coord-cabinet={k.sorte} data-cle-coord={k.cle}>
        <SelectChoix libelle="Libellé" choix={k.choix} libre={k.libre} options={libellesCabinetDe(k.sorte)}
          onChange={(choix, libre) => maj(k.cle, { ...k, choix, libre })} />
        <div className="fsy-champ fsy-champ--large">
          <span id={!tel && n === 0 ? 'fsy-email-generique' : undefined}>{tel ? 'Téléphone standard' : 'E-mail contact'}</span>
          <span className={tel ? 'fsy-ligne-tel' : 'fsy-ligne-champ'}>
            <input type={tel ? 'tel' : 'email'} inputMode={tel ? 'tel' : undefined} value={k.valeur} placeholder={tel ? '01 23 45 67 89' : undefined}
              {...(nom !== null ? { 'aria-label': nom } : { 'aria-labelledby': 'fsy-email-generique' })}
              onChange={(ev) => maj(k.cle, { ...k, valeur: tel ? saisieTelephone(k.valeur, ev.target.value) : ev.target.value })} />
            {tel ? <ActionCopier tel={k.valeur} reserver={onEcrire !== undefined} /> : <ActionEcrire email={k.valeur} onEcrire={onEcrire} />}
          </span>
        </div>
        {/* (Arno, 28/11/2026, 15h03) « × » en dernière colonne de la ligne, comme pour les coordonnées d'un contact */}
        <button type="button" className="fsy-mini" aria-label={`Retirer ${tel ? 'ce numéro' : 'cette adresse'}${k.valeur ? ` (${k.valeur})` : ''}`} onClick={() => retirer(k.cle)}>×</button>
      </div>
    );
  };
  const tels = liste.filter((k) => k.sorte === 'telephone');
  const mails = liste.filter((k) => k.sorte === 'email');
  return (
    <div className="fsy-cabinet" data-coordonnees-cabinet>
      {tels.map((k, i) => ligne(k, i))}
      {mails.map((k, i) => ligne(k, i))}
      <div className="fsy-ligne-ajouts">
        <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => ajouter('telephone')} data-ajouter-cabinet="telephone">+ téléphone</button>
        <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => ajouter('email')} data-ajouter-cabinet="email">+ e-mail</button>
        {ajoutNote}
      </div>
    </div>
  );
}

function ActionCopier({ tel, reserver = false }: { tel: string; reserver?: boolean }) {
  const epuree = useContext(EpureeContexte);
  if (epuree || !telephoneComplet(tel)) return null;
  // 🔴 (Arno, 28/11/2026, 13h18, point 1) « Copier » dans la colonne de celui des e-mails : avec le droit d'envoi, la place (invisible) de la case et
  //    d'« Écrire depuis gestion@ » reste à sa droite
  return (
    <span className="fsy-action fsy-actions-mail"><BoutonCopier valeur={telephoneLisible(tel)} quoi={`le numéro ${telephoneLisible(tel)}`} />
      {reserver && <span className="fsy-place-vide" aria-hidden="true" data-place-vide><span className="slm-case" /><span className="fsy-lien-bouton">Écrire depuis gestion@</span></span>}</span>
  );
}

/**
 * LOT SYNDIC-BOUTONS-DETACHER-ET-FERMETURE — le GROS triangle jaune (48 px) au point d'exclamation rouge, en SVG inline.
 * Le jaune est le seul ton figé (aucun jeton jaune dans le dépôt) : il se lit sur fond Clair comme Sombre ; le contour
 * et le point d'exclamation suivent les jetons du thème.
 */
function TriangleAlerte() {
  return (
    <svg className="fsy-triangle" width="96" height="96" viewBox="0 0 48 48" role="img" aria-label="Attention">
      <path d="M24 4 L45 42 H3 Z" className="fsy-triangle-fond" strokeLinejoin="round" />
      <rect x="21.5" y="15" width="5" height="16" rx="2" className="fsy-triangle-signe" />
      <circle cx="24" cy="36.5" r="2.8" className="fsy-triangle-signe" />
    </svg>
  );
}

/**
 * ══ 🔴 LA RUE DU SYNDIC — un choix remplit rue, code postal ET ville ═══════════════════════════════════════════════
 *
 * LOT SYNDIC-ADRESSE-AUTOCOMPLETE-ET-CASSE-NOMS. La CAUSE de « aucune suggestion pour 8 Rue Denfert Rochereau » :
 * la rue d'un syndic déjà enregistré arrive PRÉ-REMPLIE, et l'ancien champ ne cherchait qu'APRÈS une frappe
 * (`ouvert` à faux au montage, et l'effet sortait aussitôt). Rien n'était demandé — le journal du serveur ne porte
 * aucune requête d'adresse. Le champ cherche donc aussi DÈS QU'ON Y ENTRE, s'il porte déjà 3 caractères.
 *
 * La source : l'API Adresse (la même que les fiches de l'annuaire), puis la BAN locale en repli (`chercherAdresses`).
 * Les trois champs restent modifiables à la main.
 */
function ChampRue({ form, setForm, manque, libre, setLibre }: { form: SyndicForm; setForm: (f: SyndicForm) => void; manque: boolean; libre: boolean; setLibre: (v: boolean) => void }) {
  // 🔴🔴 (Arno, 20/11/2026, lot 7a) un EMBALLAGE du composant unique : sa source (l'API Adresse, la BAN locale en repli), sa liste, son affichage ;
  // l'habillage de la fiche syndic et la recherche dès qu'on entre dans un champ pré-rempli restent.
  // 🔴🔴 (Arno, 20/11/2026, lot 7d — décision d'Arno) le choix dans la liste remplit la rue, le code postal ET la ville ; la saisie À LA MAIN des trois reste
  // possible derrière « Adresse absente de la liste ? » (« Revenir aux suggestions » la referme)
  const lien = 'fsy-lien-adresse';
  return (
    <div className="fsy-bloc fsy-bloc--serre">
      <label className={`fsy-champ${manque ? ' fsy-champ--manque' : ''}`}>
        <span>Adresse (rue) *</span>
        {libre
          ? <input type="text" value={form.adresse} aria-invalid={manque} onChange={(e) => setForm({ ...form, adresse: e.target.value, adresseNature: 'libre' })} data-fsy-rue-libre />
          : <ChampAdresseOfficielle valeur={form.adresse} onChange={(v) => setForm({ ...form, adresse: v, adresseNature: null })} chercher={sourceAdressesSyndic}
            minimum={MINIMUM_ADRESSE} chercherAuFocus listeId="fsy-adresses" prefixeOption="fsy-adresse"
            attributs={{ type: 'text', 'aria-invalid': manque }}
            apparence={{ enveloppe: { className: 'fsy-adresse' }, champ: { className: '' }, liste: { className: 'fsy-liste' },
              proposition: { className: 'fsy-proposition', viseeClassName: 'fsy-proposition--visee', texteClassName: 'fsy-proposition-adresse' } }}
            onChoisir={(a) => setForm({ ...form, adresse: a.voie, codePostal: a.codePostal || form.codePostal, ville: a.commune, adresseNature: 'liste' })} />}
      </label>
      {libre
        ? <button type="button" className={lien} onClick={() => setLibre(false)} data-fsy-adresse-retour>Revenir aux suggestions</button>
        : <button type="button" className={lien} onClick={() => { setLibre(true); setForm({ ...form, adresseNature: 'libre' }); }} data-fsy-adresse-hors-liste>Adresse absente de la liste ?</button>}
    </div>
  );
}

/** Le CODE POSTAL (5 chiffres) et la VILLE ; le code postal propose la ou les villes connues de l'application. */
function ChampsCpVille({ form, setForm, manques, libre = true }: { form: SyndicForm; setForm: (f: SyndicForm) => void; manques: ChampAdresse[];
  /** 🔴 (lot 7d) faux : le code postal et la ville se LISENT (remplis par le choix de l'adresse) ; vrai : « Adresse absente de la liste ? », ils se tapent */
  libre?: boolean }) {
  const [villes, setVilles] = useState<string[]>([]);
  useEffect(() => {
    if (!/^\d{5}$/.test(form.codePostal)) { setVilles([]); return; }
    let vivant = true;
    void fetch(`/api/admin/gestion/syndics/communes?cp=${form.codePostal}`, { cache: 'no-store' })
      .then((r) => r.json() as Promise<{ communes?: string[] }>)
      .then((j) => { if (vivant) setVilles(j.communes ?? []); })
      .catch(() => { if (vivant) setVilles([]); });
    return () => { vivant = false; };
  }, [form.codePostal]);
  const propositions = villes.filter((v) => v !== form.ville.trim());
  return (
    <>
      <div className="fsy-duo">
        <label className={`fsy-champ fsy-champ--cp${manques.includes('codePostal') ? ' fsy-champ--manque' : ''}`}>
          <span>Code postal *</span>
          <input type="text" inputMode="numeric" maxLength={5} value={form.codePostal} aria-invalid={manques.includes('codePostal')}
            readOnly={!libre} aria-readonly={!libre} className={libre ? undefined : 'fsy-auto'} title={libre ? undefined : 'Rempli par le choix de l’adresse dans la liste'} data-fsy-cp
            onChange={(e) => setForm({ ...form, codePostal: e.target.value.replace(/\D/g, '').slice(0, 5), adresseNature: 'libre' })} />
        </label>
        <label className={`fsy-champ${manques.includes('ville') ? ' fsy-champ--manque' : ''}`}>
          <span>Ville *</span>
          <input type="text" value={form.ville} aria-invalid={manques.includes('ville')}
            readOnly={!libre} aria-readonly={!libre} className={libre ? undefined : 'fsy-auto'} title={libre ? undefined : 'Remplie par le choix de l’adresse dans la liste'} data-fsy-ville
            onChange={(e) => setForm({ ...form, ville: e.target.value, adresseNature: 'libre' })} />
        </label>
      </div>
      {libre && propositions.length > 0 && (
        <p className="fsy-villes">
          <span className="fsy-discret">Ville pour {form.codePostal} :</span>
          {propositions.map((v) => (
            <button key={v} type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn"
              onClick={() => setForm({ ...form, ville: v })}>{v}</button>
          ))}
        </p>
      )}
    </>
  );
}

// ══ LA FICHE ═════════════════════════════════════════════════════════════════════════════════════════════════════

function Edition({ form, setForm, fiche, syndicId, onEcrire, onEcrirePlusieurs, connus, suppression, setSuppression, demanderSuppression, envoi, onSupprimer, tente,
  ouverts, setOuverts, edition, setEdition, cleDepart, retrait = null, adresseBien = null, onEnregistrerContact }: {
  /** 🔴 (18h41, point 3) « Valider » d'un contact déjà enregistré : la fiche à enregistrer (la fenêtre ouvre « Ce qui change ») */
  onEnregistrerContact?: (f: SyndicForm) => void;
  /** LOT COPRO-PLUSIEURS-ADRESSES — l'adresse propre du bien, si c'est une adresse secondaire de sa copropriété. */
  adresseBien?: ImmeubleSaisi | null;
  form: SyndicForm; setForm: (f: SyndicForm) => void; fiche: Fiche | null; syndicId: number | null;
  /** LOT SYNDIC-RETIRER-DE-LA-RESIDENCE — le gros bouton (ou sa confirmation), sous le bloc 2, depuis un bien. */
  retrait?: React.ReactNode;
  onEcrire?: (email: string) => void; connus: ImmeubleConnu[];
  /** 🔴 (Arno, 28/11/2026, 12h17, point 2) plusieurs adresses cochées → UN mail */
  onEcrirePlusieurs?: (emails: string[]) => void;
  suppression: 0 | 1 | 2; setSuppression: (v: 0 | 1 | 2) => void; demanderSuppression: () => void; envoi: boolean; onSupprimer: () => void;
  /** Vrai après un « Valider » refusé : les champs d'adresse vides se cerclent de rouge. */
  tente: boolean;
  ouverts: string[]; setOuverts: (o: string[]) => void;
  edition: EtatEdition | null; setEdition: (e: EtatEdition | null) => void;
  cleDepart: string | null;
}) {
  // 🔴 (Arno, 20/11/2026, lot 7d) « Adresse absente de la liste ? » : la saisie à la main de la rue, du code postal et de la ville (fermée par défaut)
  const [adresseLibre, setAdresseLibre] = useState(false);
  /** Les copropriétés de la fiche, avec leur adresse complète : pour « Immeubles suivis » et les cases à cocher. */
  const adresses = form.immeubles.map((im) => {
    const c = connus.find((x) => x.cle === cleImmeuble(im.libelle));
    return { cle: cleImmeuble(im.libelle), adresse: adresseImmeuble(im.libelle, c?.codePostal ?? im.codePostal, c?.commune ?? im.commune) };
  });
  const origineEdition = edition === null ? null
    : edition.nouveau ? (edition.depart ?? null)
      : ((edition.immeuble === true ? (form.immeubleContacts?.contacts ?? []) : form.contacts).find((c) => c.cle === edition.cle) ?? null);
  const contactEnCours = edition !== null && contactModifie(origineEdition, edition.brouillon) ? nomAffiche(edition.brouillon) : null;
  /** « Créer un nouveau contact » depuis une copropriété : il naît dans le catalogue, affecté à CET immeuble. */
  const creerContactPour = (cle: string): string | null => {
    if (contactEnCours !== null) return contactEnCours;
    const c = contactVide({ tousImmeubles: false, immeubles: [cle] });
    setEdition({ cle: c.cle, brouillon: c, nouveau: true, depart: copieContact(c) });
    return null;
  };
  const manques = tente ? adresseManquante(form) : [];
  const [noteOuverte, setNoteOuverte] = useState(false);
  // 🔴 (Arno, 28/11/2026, 15h03) fenêtre épurée : « + note » rejoint « + téléphone » et « + e-mail » (même ligne, même taille) ; même geste
  const epuree = useContext(EpureeContexte);
  const noteDansLesAjouts = epuree && form.cabinet !== undefined;
  // 🔴 (Arno, 29/11/2026, 11h24, point 3) la note éditée ici (celle du bien depuis un bien, sinon celle du cabinet) : ouverte si on l'a ouverte ou si
  // elle contient du texte ; « − note » la referme (vide), le bouton reste toujours là
  const texteNote = form.lotNote !== null ? form.noteBien : form.note;
  const noteAffichee = noteOuverte || texteNote.trim() !== '';
  const boutonNote = <BoutonNote ouverte={noteAffichee} texte={texteNote} onOuvrir={() => setNoteOuverte(true)}
    onFermer={() => { setNoteOuverte(false); setForm(form.lotNote !== null ? { ...form, noteBien: '' } : { ...form, note: '' }); }} />;
  /** LOT SYNDIC-MODALE-DEUX-BLOCS — depuis un bien dont l'immeuble est une copropriété de la fiche ? Et laquelle. */
  const adresseDuBien = cleDepart !== null ? (adresses.find((x) => x.cle === cleDepart)?.adresse ?? null) : null;
  /*
   * ══ LOT COPRO-PLUSIEURS-ADRESSES — LES ADRESSES DE LA COPROPRIÉTÉ DU BIEN ══ seule celle du bien s'affiche ; les
   * autres (la principale si le bien est à une adresse secondaire, puis les secondaires) se déplient sous la mention
   * grise. Ajouts et retraits vont dans le formulaire : enregistrés au « Valider ».
   */
  const coproDuBien = adresseDuBien !== null ? (form.immeubles.find((x) => cleImmeuble(x.libelle) === cleDepart) ?? null) : null;
  const cleBien = adresseBien !== null && adresseBien.libelle.trim() !== '' ? cleImmeuble(adresseBien.libelle) : cleDepart;
  const lotsDe = (cle: string): string[] => (connus.find((x) => x.cle === cle)?.lots ?? []).map((l) => l.numero);
  const toutesAdresses = coproDuBien === null ? [] : [
    { cle: cleImmeuble(coproDuBien.libelle), affichee: adresseDuBien as string, secondaire: false, lots: lotsDe(cleImmeuble(coproDuBien.libelle)) },
    ...(coproDuBien.adresses ?? []).map((a) => {
      const k = cleImmeuble(a.libelle);
      const c = connus.find((x) => x.cle === k);
      return { cle: k, affichee: adresseImmeuble(a.libelle, c?.codePostal ?? a.codePostal, c?.commune ?? a.commune), secondaire: true, lots: lotsDe(k) };
    }),
  ];
  const adresseAffichee = toutesAdresses.find((a) => a.cle === cleBien)?.affichee ?? null;
  /* 🔴 LOT 6 (accord d'Arno, 16/11/2026) — les adresses de la copropriété (« + », champ, autres adresses, adresses de la même
     parcelle) et les contrôles de parcelle ont QUITTÉ la fiche syndic : ils sont dans la fiche copropriété, ouverte par le lien. */
  const [lotsOuverts, setLotsOuverts] = useState(false);
  const [anciensOuverts, setAnciensOuverts] = useState(false);
  const groupesTous = lotsDuPortefeuille(form.immeubles, connus, adresseDuBien !== null ? cleDepart : null,
    new Set((fiche?.coproprietes ?? []).flatMap((c) => [c.cle, ...(c.adresses ?? []).map((a) => a.cle)])));
  // 🔴 Arno (19/11/2026) — les biens EN GESTION ACTUELLE d'abord ; l'ancienne gestion à part, repliée (même définition que la carte du bien)
  const enGestionLot = (l: { fin?: string | null; statut?: 'en_gestion' | 'ancienne_gestion' | 'location_seule' }): boolean =>
    bienEnGestion({ fin: l.fin ?? null, ...(l.statut ? { statut: l.statut } : {}) });
  const groupes = groupesTous.map((g) => ({ ...g, lots: g.lots.filter(enGestionLot) })).filter((g) => g.lots.length > 0);
  const groupesAnciens = groupesTous.map((g) => ({ ...g, lots: g.lots.filter((l) => !enGestionLot(l)) })).filter((g) => g.lots.length > 0);
  const nbAnciens = groupesAnciens.reduce((n, g) => n + g.lots.length, 0);
  const lots = groupes.flatMap((g) => g.lots);
  const contacts = useContacts({ form, setForm, onEcrire, ouverts, setOuverts, edition, setEdition, cleDepart, adresses, syndicId, onEnregistrerContact });
  // 🔴 (Arno, 29/11/2026, 12h57, point 2) les numéros des blocs affichés (le bloc d'ajout n'existe que pendant un ajout)
  const numerosBlocs = numeroter<'coordonnees' | 'ajout' | 'portefeuille'>(['coordonnees', contacts.ajout !== null && 'ajout', 'portefeuille']);
  const majTel = (i: number, v: string): void =>
    setForm({ ...form, telephones: form.telephones.map((t, j) => (j === i ? saisieTelephone(t, v) : t)) });
  const retirerTel = (i: number): void => {
    const reste = form.telephones.filter((_, j) => j !== i);
    setForm({ ...form, telephones: reste.length === 0 ? [''] : reste });
  };
  const a = apercuPropagation(form.immeubles, connus, syndicId);
  const retirees = coproprietesRetirees(fiche === null ? [] : versFormulaire(fiche).immeubles, form.immeubles);
  const biensPerdus = fiche?.coproprietes.flatMap((c) => c.lots.map((l) => ({ ...l, immeuble: adresseImmeuble(c.libelle, c.codePostal, c.commune) }))) ?? [];
  // 🔴 (Arno, 28/11/2026, 12h17, point 2) les adresses cochées (cases des lignes d'e-mail, seulement avec le droit d'envoi)
  const selection = useEtatSelectionMails();

  return (
    <FournisseurSelectionMails selection={selection}>
    <div className="fsy-bloc fsy-deux-blocs">
      {/* ══ 🔴🔴 LOT SYNDIC-MODALE-DEUX-BLOCS — DEUX BLOCS ENCADRÉS, L'UN SOUS L'AUTRE, SANS RIEN RETIRER ══════════════
          ARNO : « la fiche syndic est peu claire ». BLOC 1 = ce qui est déjà validé pour cet immeuble (coordonnées du
          cabinet + ses contacts) ; BLOC 2 = « Gérer ce syndic » (ajouter un contact, copropriétés, propagation).
          L'historique, la trace et « Supprimer ce syndic » restent en dessous, comme avant. */}
      <section className="fsy-cadre" aria-labelledby="fsy-bloc-1">
      {/* 🔴 (Arno, 29/11/2026, 12h57, point 2) les blocs de la fenêtre numérotés : la pastille partagée, 1 à N dans l'ordre affiché */}
      <h3 className="fsy-sous-titre fsy-cadre-titre" id="fsy-bloc-1">
        <PastilleBloc n={numerosBlocs.coordonnees} />{adresseDuBien !== null ? `Syndic de l’immeuble · ${adresseAffichee ?? adresseDuBien}` : 'Coordonnées et contacts du syndic'}
      </h3>
      {onEcrirePlusieurs !== undefined && <BoutonEcrireSelection onEcrire={onEcrirePlusieurs} />}
      {/* 🔴 LOT 6 — à la place du « + », des autres adresses et des adresses de la parcelle : le lien vers la fiche copropriété. */}
      {coproDuBien !== null && <p className="fsy-lien-copro"><LienFicheCopropriete immeuble={coproDuBien.libelle} /></p>}
      {/* 🔴 UN SYNDIC EXISTANT SANS ADRESSE COMPLÈTE reste consultable ; l'obligation vaut à la prochaine modification. */}
      {fiche !== null && adresseManquante(fiche).length > 0 && (
        <p className="fsy-alerte">Complétez code postal et ville{fiche.adresse ? '' : ', et la rue'} : ils sont obligatoires pour enregistrer une modification.</p>
      )}
      <label className={`fsy-champ${tente && form.nom.trim() === '' ? ' fsy-champ--manque' : ''}`}>
        <span>Nom du cabinet *</span>
        <input type="text" value={form.nom} onChange={(e) => setForm({ ...form, nom: e.target.value })} />
      </label>
      <ChampRue form={form} setForm={setForm} manque={manques.includes('adresse')} libre={adresseLibre} setLibre={setAdresseLibre} />
      <ChampsCpVille form={form} setForm={setForm} manques={manques} libre={adresseLibre} />

      {form.cabinet !== undefined ? <CoordonneesCabinetEdit form={form} setForm={setForm} onEcrire={onEcrire}
        ajoutNote={epuree ? boutonNote : null} /> : <>
      <div className="fsy-champ fsy-champ--groupe">
        <span>Téléphone standard</span>
        {form.telephones.map((t, i) => (
          <span key={i} className="fsy-ligne-tel">
            <input type="tel" inputMode="tel" aria-label={i === 0 ? 'Téléphone standard' : 'Second téléphone standard'}
              value={t} onChange={(e) => majTel(i, e.target.value)} placeholder="01 23 45 67 89" />
            {(form.telephones.length > 1 || t.trim() !== '') && (
              <button type="button" className="fsy-mini" aria-label={`Retirer ce numéro${t ? ` (${t})` : ''}`} onClick={() => retirerTel(i)}>×</button>
            )}
            {i === 0 && form.telephones.length < 2 && (
              <button type="button" className="fsy-mini" aria-label="Ajouter un second numéro de standard" title="Ajouter un second numéro"
                onClick={() => setForm({ ...form, telephones: [...form.telephones, ''] })}>+</button>
            )}
            <ActionCopier tel={t} reserver={onEcrire !== undefined} />
          </span>
        ))}
      </div>
      {/* 🔴 LOT FICHE-SYNDIC-COORDONNEES-ET-ENTETE — LA LIGNE EN DOUBLON (numéros et e-mail répétés sous ce champ)
          EST RETIRÉE, avec l'accord d'Arno pour CE doublon : « Copier » est au bout de chaque numéro, et « Écrire
          depuis gestion@ » au bout du champ, sur la même ligne. */}
      <div className="fsy-champ">
        {/* 🔴 (Arno, 28/11/2026, 14h00, point 1) « E-mail contact » (était « E-mail générique ») */}
        <span id="fsy-email-generique">E-mail contact</span>
        <span className="fsy-ligne-champ">
          <input type="email" aria-labelledby="fsy-email-generique" value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <ActionEcrire email={form.email} onEcrire={onEcrire} />
        </span>
      </div>
      </>}
      {/* 🔴 LOT SYNDIC-NOM-VILLE-ET-NOTE-VIDE — UNE NOTE VIDE NE S'AFFICHE PAS (accord d'Arno pour ce masquage) : à sa
          place, « + note », au style de « + téléphone ». Un clic ouvre le champ vide, le curseur dedans. Une note
          vidée puis validée disparaît à la réouverture (on relit `form.note` à l'ouverture). */}
      {/* ══ 🔴 LOT SYNDIC-NOTE-PAR-BIEN — DEPUIS UN BIEN, la note est CELLE DE CE BIEN (couple lot, syndic) : « Note pour ce
          bien », vide par défaut, enregistrée au « Valider ». La note générale du cabinet ne s'y édite pas : elle est
          montrée en LECTURE SEULE sous « Note du cabinet », si elle n'est pas vide, et reste éditable depuis l'écran
          « Syndics ». Sans bien : « Note », la note du cabinet, comme avant. */}
      {form.lotNote !== null && form.note.trim() !== '' && (
        <div className="fsy-champ">
          <span>Note du cabinet</span>
          <p className="fsy-note-cabinet">{form.note}</p>
        </div>
      )}
      {/* 🔴 (Arno, 29/11/2026, 11h24, point 3) le bouton reste, toujours là. 🔴 (Arno, 29/11/2026, 14h16, point 2) « le champ Note doit s'afficher EN
          DESSOUS du bouton note, pas au-dessus » : le bouton d'abord (ici, ou dans la ligne des ajouts de la fenêtre épurée, déjà au-dessus), puis le champ.
          CE QU'IL Y AVAIT : le champ, puis le bouton. Comportement inchangé. */}
      {noteDansLesAjouts ? null : <div className="fsy-ligne-ajouts fsy-ligne-note">{boutonNote}</div>}
      {form.lotNote !== null ? (noteAffichee ? (
        <label className="fsy-champ">
          <span>Note pour ce bien</span>
          <textarea rows={2} value={form.noteBien} autoFocus={noteOuverte && form.noteBien === ''}
            onChange={(e) => { setNoteOuverte(true); setForm({ ...form, noteBien: e.target.value }); }} />
        </label>
      ) : null) : noteAffichee ? (
        <label className="fsy-champ">
          <span>Note</span>
          <textarea rows={2} value={form.note} autoFocus={noteOuverte && form.note === ''}
            /* ⚠️ Une note qu'on EFFACE reste à l'écran le temps de la saisie (sinon le champ disparaîtrait sous le
               curseur) ; vide, « − note » la referme. */
            onChange={(e) => { setNoteOuverte(true); setForm({ ...form, note: e.target.value }); }} />
        </label>
      ) : null}

      {/* 🔴 LOT SYNDIC-MODALE-DEUX-BLOCS — « Contacts de cet immeuble » (depuis un bien) ou « Contacts du cabinet » (au
          lieu de « AUTRES CONTACTS ») ; mêmes tuiles, mêmes trois états. Un contact ajouté dans le bloc 2 apparaît ICI. */}
      {/* LOT SYNDIC-TITRES-COPROPRIETE — « Contacts de cet immeuble » devient « Contacts de cette copropriété ». */}
      {/* LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — « Contacts de cette copropriété » devient : */}
      <h4 className="fsy-sous-titre" data-fsy-titre-contacts>{adresseDuBien !== null ? 'Contact(s) syndic de cette copropriété' : 'Contacts du syndic'}</h4>
      {contacts.liste}
      {/* 🔴 LOT 6 — la rubrique « Habitants et gardien de l'immeuble » a quitté la fiche syndic (fiche copropriété). */}
      {contacts.bouton}
      </section>

      {/* ══ 🔴🔴 LOT SYNDIC-BLOC-AJOUT-CONTACT — LE BLOC D'AJOUT, SON PROPRE CADRE, entre le bloc 1 et « Gérer ce syndic »,
          et SEULEMENT pendant un ajout. « × Fermer » le ferme sans rien rattacher ni créer. Après « Ajouter à cette
          copropriété » ou « Valider » du nouveau contact, il se ferme et le contact apparaît dans la liste du bloc 1. */}
      {contacts.ajout !== null && (
        <section className="fsy-cadre fsy-cadre--ajout" aria-labelledby="fsy-bloc-ajout">
          <div className="fsy-cadre-tete">
            <h3 className="fsy-sous-titre fsy-cadre-titre" id="fsy-bloc-ajout">
              {/* LOT SYNDIC-TITRES-COPROPRIETE — « Ajouter un contact à cet immeuble » devient : */}
              <PastilleBloc n={numerosBlocs.ajout} />{adresseDuBien !== null ? 'Ajouter un contact syndic à cette copropriété' : 'Ajouter un contact au cabinet'}
            </h3>
            <button type="button" className="fsy-lien-bouton fsy-fermer-ajout" onClick={() => setEdition(null)}
              aria-label="Fermer l’ajout de contact sans rien rattacher ni créer">× Fermer</button>
          </div>
          {contacts.ajout}
        </section>
      )}
      {/* 🔴 LOT 6 — le cadre « Ajouter un contact de l'immeuble » a quitté la fiche syndic (fiche copropriété). */}
      <section className="fsy-cadre" aria-labelledby="fsy-bloc-2">
      {/* LOT SYNDIC-BLOC-PORTEFEUILLE — « Gérer ce syndic » devient « Syndic & portefeuille de gestion ». */}
      <h3 className="fsy-sous-titre fsy-cadre-titre" id="fsy-bloc-2"><PastilleBloc n={numerosBlocs.portefeuille} />Syndic &amp; portefeuille de gestion</h3>

      <EditionCopros immeubles={form.immeubles} connus={connus} syndicId={syndicId}
        /* LOT SYNDIC-CONTACTS-PAR-COPROPRIETE — une copropriété retirée sort aussi des contacts qui la suivaient. */
        onChange={(l) => {
          const restent = new Set(l.map((i) => cleImmeuble(i.libelle)));
          setForm({ ...form, immeubles: l, contacts: form.contacts.map((c) => ({ ...c, immeubles: c.immeubles.filter((k) => restent.has(k)) })) });
        }}
        contacts={form.contacts} onContacts={(cs) => setForm({ ...form, contacts: cs })}
        enModification={edition?.nouveau === false ? edition.cle : null}
        onCreerContact={creerContactPour} />

      {/* ══ 🔴 LOT SYNDIC-BLOC-PORTEFEUILLE — « LOTS DU PORTEFEUILLE LIÉS À CE SYNDIC (N) », au format de la ligne des
          copropriétés, repliée par défaut. Elle remplace « Biens qui recevront ce syndic » et en garde l'information :
          un lot qui ne recevra ce syndic qu'au « Valider » porte la pastille orange « en attente de validation » (LOT
          SYNDIC-LOTS-DEUX-LIGNES-ET-PASTILLE ; avant : la mention grise « au Valider », incomprise). Groupés par immeuble
          (la copropriété du bien d'abord, puis par nom de voie et numéro) ; dans un groupe, par premier propriétaire. */}
      {lots.length === 0 ? (
        <div className="fsy-copros-ligne fsy-copros-ligne--vide fsy-lots-ligne">
          <strong>Lots du portefeuille liés à ce syndic (0)</strong>
        </div>
      ) : (
        <button type="button" className="fsy-copros-ligne fsy-lots-ligne" aria-expanded={lotsOuverts} onClick={() => setLotsOuverts(!lotsOuverts)}>
          <strong>Lots du portefeuille liés à ce syndic ({lots.length})</strong>
          <span className="fsy-fleche" aria-hidden="true">{lotsOuverts ? '▾' : '▸'}</span>
        </button>
      )}
      {lotsOuverts && lots.length > 0 && (
        <div className="fsy-lots">
          {/* 🔴 LOT SYNDIC-NOTE-PAR-BIEN-ET-GROUPES-COPROS — chaque copropriété est un SOUS-CADRE : en-tête (adresse en gras
              foncé, nombre de lots à droite, pastille « copropriété de ce bien » pour la première depuis un bien), un
              trait fin, puis les lignes de lots, inchangées. */}
          {groupes.map((g) => (
            <div key={g.cle} className="fsy-lots-groupe">
              <div className="fsy-lots-tete">
                <span className="fsy-lots-adresse">{g.adresse}</span>
                {adresseDuBien !== null && g.cle === cleDepart && <span className="fsy-pastille">copropriété de ce bien</span>}
                <span className="fsy-lots-nombre">{g.lots.length === 1 ? '1 lot' : `${g.lots.length} lots`}</span>
              </div>
              <ul className="fsy-liste fsy-liste--serree">
                {/* LOT SYNDIC-LOTS-DEUX-LIGNES-ET-PASTILLE — DEUX LIGNES par lot : ① « lot N » — adresse, pastille éventuelle ;
                    ② dessous, à gauche, les propriétaires tels qu'en base (aucune réécriture), petit et gris. Retour à la
                    ligne naturel : jamais de « … », jamais de colonne de droite (un long nom cassait la ligne du lot 406). */}
                {g.lots.map((l) => {
                  const proprios = l.proprietaires ?? [];
                  return (
                    <li key={l.id} className="fsy-lot">
                      <span className="fsy-lot-ligne1">
                        <strong>lot {l.numero}</strong> — {[l.adresse, l.commune].filter((x) => x).join(', ')}
                        {l.aValider && (
                          <> <span className="fsy-pastille-attente" title="Ce lot recevra ce syndic quand vous cliquerez sur Valider">en attente de validation</span></>
                        )}
                      </span>
                      <span className="fsy-lot-proprios">
                        {proprios.length === 0 ? 'Propriétaire non renseigné'
                          : `${proprios.length > 1 ? 'Propriétaires' : 'Propriétaire'} : ${proprios.join(' · ')}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
      {/* 🔴 Arno (19/11/2026) — « Ancienne gestion (N) » : les biens qui ne sont plus en gestion chez nous, au même format, repliés ; rien n'est effacé */}
      {nbAnciens > 0 && (
        <button type="button" className="fsy-copros-ligne fsy-lots-ligne" aria-expanded={anciensOuverts} onClick={() => setAnciensOuverts(!anciensOuverts)} data-ouvrir-ancienne-gestion>
          <strong>Ancienne gestion ({nbAnciens})</strong>
          <span className="fsy-fleche" aria-hidden="true">{anciensOuverts ? '▾' : '▸'}</span>
        </button>
      )}
      {anciensOuverts && nbAnciens > 0 && (
        <div className="fsy-lots" data-bloc-ancienne-gestion>
          {groupesAnciens.map((g) => (
            <div key={`a-${g.cle}`} className="fsy-lots-groupe">
              <div className="fsy-lots-tete">
                <span className="fsy-lots-adresse">{g.adresse}</span>
                <span className="fsy-lots-nombre">{g.lots.length === 1 ? '1 lot' : `${g.lots.length} lots`}</span>
              </div>
              <ul className="fsy-liste fsy-liste--serree">
                {g.lots.map((l) => {
                  const proprios = l.proprietaires ?? [];
                  return (
                    <li key={l.id} className="fsy-lot" data-lot-ancienne>
                      <span className="fsy-lot-ligne1">
                        <strong>lot {l.numero}</strong> — {[l.adresse, l.commune].filter((x) => x).join(', ')} <span className="fsy-pastille-ancienne">Ancienne gestion</span>
                      </span>
                      <span className="fsy-lot-proprios">
                        {proprios.length === 0 ? 'Propriétaire non renseigné'
                          : `${proprios.length > 1 ? 'Propriétaires' : 'Propriétaire'} : ${proprios.join(' · ')}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
      {a.changements.length > 0 && (
        <div className="fsy-alerte">
          Changement de syndic à la validation :
          <ul>{a.changements.map((x, i) => <li key={`${i}-${x.immeuble}`}>{x.immeuble} — aujourd’hui {x.ancien} (le lien passera en historique)</li>)}</ul>
        </div>
      )}
      {retirees.length > 0 && (
        <div className="fsy-alerte">
          Copropriétés retirées à la validation (le lien passe en historique, rien n’est effacé) :
          <ul>{retirees.map((l, i) => <li key={`${i}-${l}`}>{l}</li>)}</ul>
        </div>
      )}
      </section>

      {/* LOT SYNDIC-RETIRER-DE-LA-RESIDENCE — sous « Syndic & portefeuille de gestion », au-dessus de « Créé le … ». */}
      {retrait}

      {fiche !== null && fiche.historique.length > 0 && (
        <details className="fsy-historique">
          <summary>Historique des copropriétés ({fiche.historique.length})</summary>
          <ul>
            {fiche.historique.map((h, i) => (
              <li key={i}>{h.libelle} — du {jour(h.debut)} au {jour(h.fin)}{h.motif ? ` (${h.motif})` : ''}</li>
            ))}
          </ul>
        </details>
      )}
      {fiche !== null && (
        <p className="fsy-discret fsy-trace">
          Créé le {jour(fiche.creeLe)} par {fiche.creeParLibelle}
          {fiche.majLe ? ` · modifié le ${jour(fiche.majLe)} par ${fiche.majParLibelle ?? '—'}` : ''}
        </p>
      )}

      {/* ══ 🔴 « SUPPRIMER CE SYNDIC » — discret, en bas, avec la liste des biens qui le perdront ══ */}
      {/* 🔴 LOT SYNDIC-BOUTONS-DETACHER-ET-FERMETURE — CE QU'IL Y AVAIT : le lien « Supprimer ce syndic » et UNE
          confirmation qui listait les biens. Désormais « … pour cause de fermeture définitive » et DEUX confirmations,
          dans un encadré d'alerte au GROS triangle jaune : les vrais chiffres, puis « Confirmez-vous … ? ». */}
      {/* LOT SYNDIC-FERMETURE-ALERTE-MISE-EN-FORME — CE QU'IL Y AVAIT : triangle de 48 px et trois phrases aux seuls
          chiffres. Désormais triangle de 96 px, titre, une ligne par copropriété (avec ses lots) et par contact, listes qui
          défilent seules au-delà de 6 lignes, boutons en bas à droite de l'encadré. */}
      {fiche !== null && syndicId !== null && (suppression !== 0 ? (
        <div className="fsy-fermeture" role="group" aria-label="Confirmer la suppression définitive du syndic">
          <TriangleAlerte />
          <div className="fsy-fermeture-texte">
            {suppression === 1 ? (() => {
              const r = resumeFermeture(fiche);
              return (
                <>
                  {/* LOT SYNDIC-FERMETURE-TEXTE-ET-CONTACTS-LIBERES — CE QU'IL Y AVAIT : le titre sur une ligne
                      (« Fermeture définitive du syndic NOM »), les copropriétés AVANT les contacts, « Copropriétés
                      détachées » / « Contacts supprimés ». Désormais le nom seul sur sa ligne, les contacts d'abord. */}
                  <div className="fsy-fermeture-entete">
                    <p className="fsy-fermeture-titre">{r.titre}</p>
                    <p className="fsy-fermeture-syndic">{r.syndic}</p>
                  </div>
                  <p>Cette action va :</p>
                  <section className="fsy-fermeture-partie" aria-label="Contacts supprimés">
                    <p className="fsy-fermeture-sous-titre">Supprimer tous les contacts internes du syndic ({r.contacts.length})</p>
                    {r.contacts.length === 0 ? <p className="fsy-fermeture-vide">Aucun contact</p> : (
                      <>
                        <ul className="fsy-fermeture-liste">
                          {r.contacts.map((c, i) => <li key={i}>{c}</li>)}
                        </ul>
                        <p>Leurs numéros de téléphone et adresses e-mail seront également effacés de l’application.</p>
                      </>
                    )}
                  </section>
                  <section className="fsy-fermeture-partie" aria-label="Copropriétés orphelines">
                    <p className="fsy-fermeture-sous-titre">Copropriétés qui seront orphelines de syndic ({r.coproprietes.length})</p>
                    {r.coproprietes.length === 0 ? <p className="fsy-fermeture-vide">Aucune copropriété rattachée</p> : (
                      <ul className="fsy-fermeture-liste">
                        {r.coproprietes.map((c, i) => (
                          <li key={i}>{c.adresse} — {c.lots}{c.secondaires !== null && <span className="fsy-fermeture-gris"> {c.secondaires}</span>}</li>
                        ))}
                      </ul>
                    )}
                    <p>{r.phraseLots}</p>
                  </section>
                  <p className="fsy-fermeture-gris">Le gardien et les habitants des immeubles (carnet de l’immeuble) ne sont pas touchés.</p>
                </>
              );
            })() : (
              <p><strong>Confirmez-vous la fermeture définitive de {nomAvecVille(fiche.nom, fiche.ville)} ?</strong> Cette action ne peut pas être annulée depuis l’application.</p>
            )}
          </div>
          <div className="fsy-boutons fsy-fermeture-boutons">
            {suppression === 1 ? (
              <>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setSuppression(0)} disabled={envoi}>Annuler</button>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setSuppression(2)} disabled={envoi}>Continuer</button>
              </>
            ) : (
              <>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setSuppression(1)} disabled={envoi}>Non, revenir</button>
                <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={onSupprimer} disabled={envoi}>Oui, supprimer définitivement</button>
              </>
            )}
          </div>
        </div>
      ) : (
        <button type="button" className="fsy-lien-bouton fsy-supprimer-lien" onClick={demanderSuppression}>Supprimer ce syndic pour cause de fermeture définitive</button>
      ))}
    </div>
    </FournisseurSelectionMails>
  );
}

function jour(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
}

/**
 * ══ 🔴 LE CATALOGUE — LOT SYNDIC-CATALOGUE-DANS-NOUVEAU-CONTACT, réorganisé au lot SYNDIC-AJOUT-CONTACT-CATALOGUE-OUVERT
 *
 * Un BLOC à part, AU-DESSUS de « Nouveau contact », OUVERT d'office : « Catalogue (N) », une recherche sur toute la
 * largeur (vide au départ ; filtre à chaque lettre — prénom, nom, titre, téléphone, e-mail ; sans accents ni casse),
 * puis TOUTES les tuiles, par ordre alphabétique du nom puis du prénom (`trierParNom`). La liste montre 5 tuiles au
 * plus et défile EN ELLE-MÊME au-delà (`.fsy-catalogue-liste`), pas la fiche. Une tuile dépliée : coordonnées en
 * lecture seule (libellés, Copier), « Déjà rattaché à : », « Ajouter à cette copropriété » (lot
 * SYNDIC-LIBELLES-COPROS-REPLIEES-UN-CONTACT — c'était « Sélectionner pour cet immeuble » ; comportement inchangé).
 *
 * ⚠️ « NOTE » : un contact de syndic n'a pas de champ note (seul le cabinet en a une) — rien à afficher.
 */
function Catalogue({ contacts, adresses, onSelectionner, aDeplier = null }: {
  contacts: ContactForm[]; adresses: Array<{ cle: string; adresse: string }>; onSelectionner: (cle: string) => void;
  /** LOT SYNDIC-CONTACTS-ANTI-DOUBLON — « Voir dans le catalogue » : la tuile à déplier (et à faire défiler). */
  aDeplier?: { cle: string; n: number } | null;
}) {
  const epuree = useContext(EpureeContexte);
  const [q, setQ] = useState('');
  /** Une seule tuile dépliée à la fois : en déplier une autre replie la précédente. */
  const [deplie, setDeplie] = useState<string | null>(null);
  const resultats = filtrerCatalogue(contacts, q);
  const liste = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (aDeplier === null) return;
    setQ(''); setDeplie(aDeplier.cle);
    setTimeout(() => {
      const el = liste.current?.querySelector(`[data-cle-ouverte="${aDeplier.cle}"]`) as HTMLElement | null;
      el?.scrollIntoView?.({ block: 'nearest' });
    }, 0);
  }, [aDeplier]);
  /**
   * LOT SYNDIC-CATALOGUE-ANNULER-ET-TITRE — « Annuler », ▾ et Échap REPLIENT la tuile : rien n'est rattaché, rien
   * n'est écrit, la recherche reste telle quelle. Le focus revient sur la tuile repliée (sinon il tomberait sur la page).
   */
  const replier = (cle: string): void => {
    setDeplie(null);
    setTimeout(() => (liste.current?.querySelector(`[data-cle="${cle}"]`) as HTMLElement | null)?.focus(), 0);
  };
  const libelle = (k: CoordonneeForm): string => valeurDuChoix(k.choix, k.libre);
  return (
    <section className="fsy-catalogue" aria-label="Catalogue des contacts du syndic">
      {/* LOT SYNDIC-CATALOGUE-ANNULER-ET-TITRE — « Catalogue (N) » devient « Catalogue des contacts du syndic (N) ». */}
      <p className="fsy-catalogue-titre">Catalogue des contacts du syndic <span className="fsy-discret">({contacts.length})</span></p>
      <input type="search" className="fsy-catalogue-recherche" aria-label="Rechercher dans le catalogue" value={q}
        onChange={(ev) => setQ(ev.target.value)} placeholder="Rechercher : nom, titre, téléphone, e-mail…" />
      <div className="fsy-catalogue-liste" ref={liste}>
        {resultats.length === 0 && <p className="fsy-discret fsy-sans-marge">Aucun contact</p>}
        {resultats.map((c) => (deplie === c.cle ? (
          <div key={c.cle} className="fsy-contact-ouvert fsy-tuile-catalogue" data-echap-local="" data-cle-ouverte={c.cle}
            onKeyDown={(ev) => { if (ev.key === 'Escape') { ev.preventDefault(); replier(c.cle); } }}>
            <button type="button" className="fsy-contact-tete-btn" aria-expanded={true} onClick={() => replier(c.cle)}>
              <EnteteContact c={c} />
              <span className="fsy-fleche" aria-hidden="true">▾</span>
            </button>
            {c.coordonnees.filter((k) => k.valeur.trim() !== '').map((k) => (
              <div key={k.cle} className="fsy-contact-coord">
                <span className="fsy-coord-gauche">
                  {libelle(k) !== '' && <span className="fsy-discret">{libelle(k)} : </span>}
                  <span>{k.sorte === 'telephone' ? telephoneLisible(k.valeur) : k.valeur.trim()}</span>
                </span>
                {!epuree && (
                <span className="fsy-action">
                  <BoutonCopier valeur={k.sorte === 'telephone' ? telephoneLisible(k.valeur) : k.valeur.trim()}
                    quoi={k.sorte === 'telephone' ? 'le numéro' : 'l’adresse e-mail'} />
                </span>)}
              </div>
            ))}
            {c.coordonnees.every((k) => k.valeur.trim() === '') && <p className="fsy-discret fsy-sans-marge">Aucun téléphone ni e-mail.</p>}
            <p className="fsy-suivis"><span className="fsy-discret">Déjà {accorde(c.civilite, 'rattaché')} à :</span> {motImmeublesSuivis(c, adresses)}</p>
            <div className="fsy-boutons fsy-boutons--contact">
              <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => replier(c.cle)}>Annuler</button>
              <button type="button" className="svv-btn svv-btn-primary gst-btn fsy-mini-btn" onClick={() => onSelectionner(c.cle)}>
                Ajouter à cette copropriété
              </button>
            </div>
          </div>
        ) : (
          <button key={c.cle} type="button" className="fsy-contact-replie fsy-tuile-catalogue" aria-expanded={false} data-cle={c.cle} onClick={() => setDeplie(c.cle)}>
            <EnteteContact c={c} />
            <span className="fsy-fleche" aria-hidden="true">▸</span>
          </button>
        )))}
      </div>
    </section>
  );
}

function SelectChoix({ libelle, choix, libre, options, onChange }: {
  libelle: string; choix: string; libre: string; options: readonly string[];
  onChange: (choix: string, libre: string) => void;
}) {
  return (
    <>
      <label className="fsy-champ">
        <span>{libelle}</span>
        <select value={choix} onChange={(e) => onChange(e.target.value, libre)}>
          <option value="">—</option>
          {options.map((o) => <option key={o} value={o}>{o}</option>)}
          <option value={PERSONNALISE}>{PERSONNALISE}…</option>
        </select>
      </label>
      {choix === PERSONNALISE && (
        <label className="fsy-champ">
          <span>{libelle} personnalisé</span>
          <input type="text" value={libre} onChange={(e) => onChange(choix, e.target.value)} />
        </label>
      )}
    </>
  );
}

/**
 * ══ 🔴🔴 LOT FICHE-SYNDIC-CONTACTS-TROIS-ETATS — LES « AUTRES CONTACTS » ═══════════════════════════════════════════
 *
 * ARNO : « On ne peut pas ouvrir un contact replié ; le bloc “Nouveau contact” a un lien “Retirer ce contact” au lieu
 * de vrais boutons. Chaque contact a TROIS ÉTATS. »
 *
 *   ① REPLIÉ — une ligne « Prénom NOM · Titre » ; un clic n'importe où (ou sur ▸) l'OUVRE.
 *   ② OUVERT EN LECTURE — une ligne par téléphone (« Copier » à droite) et par e-mail (« Écrire depuis gestion@ »
 *      au bout) ; « Modifier », « Supprimer ce contact » (confirmé), « Fermer » ; un clic sur l'en-tête le FERME.
 *   ③ EN MODIFICATION — des champs ; « Annuler » (« Abandonner les modifications ? » si quelque chose a bougé) ;
 *      « Modifier » devient « Valider » (plein, rouge) dès qu'un champ change ; « Supprimer ce contact » reste.
 *
 * NOUVEAU CONTACT : directement EN MODIFICATION ; « Annuler » le retire sans rien créer ; « Valider » l'ajoute,
 * REPLIÉ. Le lien « Retirer ce contact » a disparu (accord d'Arno). « Valider » refuse sans prénom, nom ni titre.
 *
 * 🔴 UN SEUL CONTACT EN MODIFICATION À LA FOIS : en ouvrir un autre pendant une modification non enregistrée demande
 * « Abandonner les modifications ? ».
 *
 * ⚠️ « VALIDER » D'UN CONTACT LE REPORTE DANS LA FICHE ; c'est « Valider » du pied qui enregistre en base, comme pour
 * tout le reste de la fiche. Sans quoi « Annuler » la fenêtre ne pourrait plus défaire un contact déjà écrit.
 */
type Action = { genre: 'ouvrir' | 'modifier'; cle: string; immeuble?: boolean } | { genre: 'ajouter' } | { genre: 'ajouterImmeuble' };

/**
 * ══ 🔴 « AUTRES CONTACTS » — LOT SYNDIC-CONTACTS-PAR-COPROPRIETE, corrigé au lot SYNDIC-CATALOGUE-DANS-NOUVEAU-CONTACT
 *
 * Les mêmes trois états, et « Immeubles suivis ». ARNO (correction) : le titre redevient « AUTRES CONTACTS » ;
 * ouverte DEPUIS UN BIEN, la section n'affiche QUE les contacts de la copropriété de ce bien (affectés à cet immeuble +
 * « Tous les immeubles ») ; les autres contacts du syndic passent dans le « Catalogue », en haut du formulaire
 * « Nouveau contact ». Ouverte sans bien (écran « Syndics ») : tous les contacts, comme avant.
 * Un contact créé depuis un bien suit par défaut l'immeuble de ce bien ; créé sans bien, « Tous les immeubles ».
 */
/**
 * ══ 🔴 LOT SYNDIC-MODALE-DEUX-BLOCS — LES CONTACTS EN DEUX MORCEAUX ═════════════════════════════════════════════════
 * La LISTE (« Contacts de cet immeuble » / « Contacts du cabinet ») vit dans le BLOC 1 ; l'AJOUT (« + Ajouter un
 * contact », Catalogue, Nouveau contact) dans le BLOC 2. Les deux partagent le MÊME état (contact en cours, abandon,
 * sélection) : c'est un crochet qui les rend tous deux, et non deux composants qui se contrediraient.
 */
function useContacts({ form, setForm, onEcrire, ouverts, setOuverts, edition, setEdition, cleDepart, adresses, syndicId, onEnregistrerContact }: {
  /** 🔴 (18h41, point 3) « Valider » d'un contact déjà enregistré : la fiche à enregistrer (la confirmation « Ce qui change » s'ouvre) */
  onEnregistrerContact?: (f: SyndicForm) => void;
  form: SyndicForm; setForm: (f: SyndicForm) => void; onEcrire?: (email: string) => void;
  ouverts: string[]; setOuverts: (o: string[]) => void;
  edition: EtatEdition | null; setEdition: (e: EtatEdition | null) => void;
  cleDepart: string | null; adresses: Array<{ cle: string; adresse: string }>;
  /** LOT SYNDIC-CONTACTS-ANTI-DOUBLON — pour chercher les doublons dans les AUTRES syndics. */
  syndicId: number | null;
}): { liste: React.ReactNode; bouton: React.ReactNode; ajout: React.ReactNode | null } {
  /** Une action demandée pendant qu'un AUTRE contact a des modifications non enregistrées. */
  const [enAttente, setEnAttente] = useState<Action | null>(null);
  const [aSupprimer, setASupprimer] = useState<string | null>(null);
  /** LOT COPRO-CONTACTS-IMMEUBLE — le choix ① / ② affiché à la place de « + Ajouter un contact ». */
  const [choixAjout, setChoixAjout] = useState(false);
  /**
   * ══ 🔴 LOT SYNDIC-CONTACT-ARRIVEE-ROSE-ET-COPROS-REPLIEES — L'ARRIVÉE D'UN CONTACT ══════════════════════════════
   * ARNO : un contact qui vient d'entrer dans « Contacts de cette copropriété » (« Ajouter à cette copropriété » du
   * catalogue, ou « Valider » d'un nouveau contact) y apparaît sur le fond ROSE des tuiles du catalogue, puis passe
   * PROGRESSIVEMENT au gris normal en 3 s. Ce n'est qu'un ÉTAT D'ÉCRAN : il naît au geste et meurt avec la fiche —
   * il ne se rejoue donc ni à la réouverture, ni au « Valider » de la fiche (qui la ferme).
   * La classe vit 3 s (le temps du fondu CSS), puis le minuteur la retire. Moins d'animations demandées : pas de
   * fondu, le rose tient 3 s puis le retrait de la classe rend le gris d'un coup (règle @media de la feuille).
   */
  const [arrives, setArrives] = useState<string[]>([]);
  const [derniereArrivee, setDerniereArrivee] = useState<{ cle: string; n: number } | null>(null);
  const minuteurs = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => { minuteurs.current.forEach(clearTimeout); }, []);
  const marquerArrivee = (cle: string): void => {
    setArrives((l) => (l.includes(cle) ? l : [...l, cle]));
    setDerniereArrivee((d) => ({ cle, n: (d?.n ?? 0) + 1 }));
    minuteurs.current.push(setTimeout(() => setArrives((l) => l.filter((x) => x !== cle)), DUREE_ARRIVEE_MS));
  };
  // La liste défile, s'il le faut, pour que la tuile arrivée soit visible AU DÉBUT du fondu.
  useEffect(() => {
    if (derniereArrivee === null || typeof document === 'undefined') return;
    const el = document.querySelector(`[data-cle-arrivee="${derniereArrivee.cle}"]`) as HTMLElement | null;
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [derniereArrivee]);
  /** LOT COPRO-CONTACTS-IMMEUBLE — le carnet de l'immeuble du bien (vide tant qu'il n'est pas lu). */
  const carnet = form.immeubleContacts?.contacts ?? [];
  const origine = (e: EtatEdition): ContactForm | null => (e.nouveau ? (e.depart ?? null)
    : ((e.immeuble === true ? carnet : form.contacts).find((c) => c.cle === e.cle) ?? null));
  const enCours = edition !== null && contactModifie(origine(edition), edition.brouillon);

  const executer = (a: Action): void => {
    setASupprimer(null);
    if (a.genre === 'ajouter') {
      const c = contactVide(suiviParDefaut(cleDepart, form.immeubles));
      setEdition({ cle: c.cle, brouillon: c, nouveau: true, depart: copieContact(c) });
      return;
    }
    if (a.genre === 'ajouterImmeuble') {
      const c = contactVide();
      setEdition({ cle: c.cle, brouillon: c, nouveau: true, depart: copieContact(c), immeuble: true });
      return;
    }
    const c = (a.immeuble === true ? carnet : form.contacts).find((x) => x.cle === a.cle);
    if (c === undefined) return;
    if (!ouverts.includes(a.cle)) setOuverts([...ouverts, a.cle]);
    setEdition(a.genre === 'modifier' ? { cle: a.cle, brouillon: copieContact(c), nouveau: false, ...(a.immeuble === true ? { immeuble: true } : {}) }
      : (edition?.cle === a.cle ? edition : null));
  };
  /** Toute action passe par ici : une modification non enregistrée d'un AUTRE contact demande confirmation. */
  const demander = (a: Action): void => {
    const autre = edition !== null && (a.genre === 'ajouter' || a.genre === 'ajouterImmeuble' || edition.cle !== a.cle);
    if (autre && enCours) { setEnAttente(a); return; }
    executer(a);
  };
  const fermer = (cle: string): void => setOuverts(ouverts.filter((x) => x !== cle));
  /**
   * LOT SYNDIC-DETACHER-DE-LA-COPROPRIETE — « Détacher de la copropriété » : seule l'affectation à l'immeuble du bien
   * est retirée (`detacher`) ; le contact quitte « Contacts de cette copropriété » et redevient sélectionnable dans le
   * Catalogue. « Valider » de la fiche enregistre (affectation historisée, jamais effacée), « Annuler » défait tout.
   */
  const detacherDeLaCopro = (cle: string): void => {
    if (cleDepart === null) return;
    const toutes = adresses.map((a) => a.cle);
    setForm({ ...form, contacts: form.contacts.map((c) => (c.cle === cle ? detacher(c, cleDepart, toutes) : c)) });
    setOuverts(ouverts.filter((x) => x !== cle));
    if (edition?.cle === cle) setEdition(null);
  };
  /** LOT SYNDIC-CONTACT-PARTI — « Oui, il ne travaille plus ici » : le contact quitte le catalogue de la saisie
   *  (et donc toutes les listes) ; enregistré au « Valider » de la fiche, défait par son « Annuler ». */
  const partir = (cle: string): void => {
    setForm(marquerParti(form, cle));
    setOuverts(ouverts.filter((x) => x !== cle));
    if (edition?.cle === cle) setEdition(null);
  };
  const supprimer = (cle: string): void => {
    setForm({ ...form, contacts: form.contacts.filter((c) => c.cle !== cle) });
    setOuverts(ouverts.filter((x) => x !== cle));
    if (edition?.cle === cle) setEdition(null);
    setASupprimer(null);
  };
  /**
   * ══ 🔴🔴 LOT PARTAGE-CABINET-IMMEUBLE-ET-FUSION-CONTACTS-RETOUR — « RÉINTÉGRER » PLUTÔT QUE RECRÉER ══════════════
   * Un NOUVEAU contact (syndic, ou habitant / gardien) qui porte le nom d'un ancien contact de CE cabinet (« ne travaille
   * plus ici ») : AVANT la création, « M. X a travaillé ici jusqu'au JJ/MM/AAAA — Réintégrer cette personne ? ».
   * « Réintégrer » remet la fiche existante en poste, ce qu'on venait de saisir lui étant proposé (`reintegrerAvecSaisie`) ;
   * « Non, c'est une autre personne » crée le contact, comme avant, et ne repose plus la question pour cet ancien.
   */
  const [retour, setRetour] = useState<{ e: EtatEdition; ancien: AncienContact } | null>(null);
  const [ecartes, setEcartes] = useState<number[]>([]);
  const valider = (e: EtatEdition, ecarte: number | null = null): void => {
    if (e.nouveau) {
      const a = ancienDuMemeNom(form.anciens ?? [], e.brouillon, ecarte === null ? ecartes : [...ecartes, ecarte]);
      if (a !== null) { setRetour({ e, ancien: a }); return; }
    }
    setRetour(null);
    const f2 = appliquerBrouillon(form, e);
    setForm(f2);
    // (18h41, point 3) un contact déjà enregistré : enregistré aussitôt (la confirmation « Ce qui change »)
    if (!e.nouveau && e.immeuble !== true) onEnregistrerContact?.(f2);
    if (e.nouveau && parImmeuble && (e.immeuble === true || suitImmeuble(e.brouillon, cleDepart as string))) marquerArrivee(e.cle);
    // Un contact existant revient OUVERT EN LECTURE ; un nouveau s'affiche REPLIÉ.
    if (!e.nouveau && !ouverts.includes(e.cle)) setOuverts([...ouverts, e.cle]);
    setEdition(null);
  };

  /* 🔴🔴 (Arno, 28/11/2026, 14h00, point 3) — CE QU'IL Y AVAIT : « Supprimer Léa DURAND ? », « Non » / « Oui, supprimer ». Désormais « Retirer ce
     contact » : la question, LES COPROPRIÉTÉS OÙ IL EST AFFECTÉ (une par ligne), et ce qui reste (ses mails, son historique). Le geste est le même : il
     quitte la saisie, et le serveur le RETIRE (retire_le) au « Valider » de la fiche, au journal avec ses affectations — rien n'est effacé. */
  const confirmerSuppression = (c: ContactForm) => {
    if (aSupprimer !== c.cle) return null;
    const copros = c.immeubles.map((k) => adresses.find((a) => a.cle === k)?.adresse ?? k);
    return (
      <div className="fsy-parti-confirmer fsy-retrait-contact" role="group" aria-label="Confirmer le retrait du contact" data-fsy-retrait-contact>
        <p className="fsy-parti-question">Retirer {nomAffiche(c)} de la fiche du syndic ?</p>
        <p className="fsy-parti-annonce">{copros.length === 0 ? `${accordContact(c.civilite).sujet} n’est ${accorde(c.civilite, 'affecté')} à aucune copropriété.` /* (20h59, point 2) */
          : copros.length > 1 ? 'Ses affectations seront retirées :' : 'Son affectation sera retirée :' /* (20h59, point 2) était « Ses affectation sera retirée » */}</p>
        {copros.length > 0 && <ul className="fsy-parti-copros" data-fsy-retrait-copros>{copros.map((a, i) => <li key={`${i}-${a}`}>{a}</li>)}</ul>}
        <p className="fsy-parti-annonce">Ses mails et son historique restent.</p>
        <div className="fsy-confirmer fsy-confirmer--contact">
          <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => setASupprimer(null)}>Non</button>
          <button type="button" className="svv-btn svv-btn-primary gst-btn fsy-mini-btn" onClick={() => supprimer(c.cle)}>Oui, retirer</button>
        </div>
      </div>
    );
  };

  const rendre = (c: ContactForm) => (edition !== null && edition.cle === c.cle ? (
    <ContactEnModification key={c.cle} e={edition} origine={c} onEcrire={onEcrire} adresses={adresses}
      onChange={(b) => setEdition({ ...edition, brouillon: b })}
      onAnnuler={() => setEdition(null)} onValider={(p) => valider(p ? { ...edition, brouillon: { ...edition.brouillon, ...p } } : edition)} verifier={verifierContact}
      onSupprimer={() => setASupprimer(c.cle)} confirmation={confirmerSuppression(c)}
      autresDuSyndic={autresDuSyndic(c.cle)} syndicNom={syndicAffiche} onUtiliserExistant={revenirSur} />
  ) : ouverts.includes(c.cle) ? (
    <ContactOuvert key={c.cle} c={c} onEcrire={onEcrire} adresses={adresses} onFermer={() => fermer(c.cle)}
      arrivee={arrives.includes(c.cle)} copropriteDuBien={parImmeuble ? cleDepart : null}
      onParti={c.id !== null ? () => partir(c.cle) : undefined}
      questionParti={departEnLignes(c, nomAvecVille(form.nom, form.ville), adresses)} ouiParti={boutonDepart(c)}
      onModifier={() => demander({ genre: 'modifier', cle: c.cle })} onSupprimer={() => setASupprimer(c.cle)}
      onDetacher={parImmeuble ? () => detacherDeLaCopro(c.cle) : undefined}
      confirmation={confirmerSuppression(c)} />
  ) : (
    <button key={c.cle} type="button" className={`fsy-contact-replie${arrives.includes(c.cle) ? ' fsy-arrivee' : ''}`} aria-expanded={false}
      data-cle-arrivee={c.cle} onClick={() => demander({ genre: 'ouvrir', cle: c.cle })}>
      <EnteteContact c={c} />
      <span className="fsy-fleche" aria-hidden="true">▸</span>
    </button>
  ));

  // Depuis un BIEN dont l'immeuble est une copropriété de la fiche : SEULS ses contacts ici ; les autres → Catalogue.
  const parImmeuble = cleDepart !== null && adresses.some((a) => a.cle === cleDepart);
  const affiches = parImmeuble ? form.contacts.filter((c) => suitImmeuble(c, cleDepart as string)) : form.contacts;
  const catalogue = parImmeuble ? trierParNom(form.contacts.filter((c) => !suitImmeuble(c, cleDepart as string))) : [];
  /** « Sélectionner pour cet immeuble » : affecté à l'immeuble du bien EN PLUS de ses affectations ; le formulaire
   *  « Nouveau contact » se referme. Enregistré par « Valider » de la fiche, annulé par son « Annuler ». */
  const selectionner = (cle: string): void => {
    if (!parImmeuble) return;
    setForm({ ...form, contacts: form.contacts.map((c) => (c.cle === cle ? affecter(c, cleDepart as string, true) : c)) });
    setEdition(null);
    marquerArrivee(cle);
  };

  const avecCatalogue = edition !== null && edition.nouveau && parImmeuble && catalogue.length > 0
    && suitSeulement(edition.depart, cleDepart as string);

  /**
   * ══ 🔴 LOT SYNDIC-CONTACTS-ANTI-DOUBLON — LA VÉRIFICATION D'UN CONTACT EN SAISIE ════════════════════════════════
   * Dans CE syndic, c'est le FORMULAIRE qui fait foi (contacts pas encore enregistrés compris) : même e-mail ou même
   * Prénom + NOM ⇒ bloquant. Dans les AUTRES syndics, le serveur répond : même e-mail ⇒ bloquant ; même nom ⇒
   * avertissement orange (le contact a pu changer de cabinet). Un doublon du même syndic encore au Catalogue offre
   * « Voir dans le catalogue » ; un doublon déjà dans « Contacts de cette copropriété » le dit.
   */
  const [aDeplier, setADeplier] = useState<{ cle: string; n: number } | null>(null);
  /**
   * ══ LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — QUI PORTE DÉJÀ CES E-MAILS / TÉLÉPHONES ══ dans LES DEUX carnets
   * (tous les syndics, tous les immeubles). Le serveur répond pour ce qui est enregistré ; pour CE syndic et CET
   * immeuble, c'est le FORMULAIRE qui fait foi (contacts pas encore enregistrés, coordonnées modifiées).
   */
  const interroger = async (b: ContactForm, avecNom: boolean): Promise<{ noms: ContactAilleurs[]; coordonnees: CoordonneeConnue[] }> => {
    const mes = emailsDe(b);
    const tels = b.coordonnees.filter((k) => k.sorte === 'telephone').map((k) => cleTelephone(k.valeur)).filter((t) => t !== '');
    if (mes.length + tels.length === 0 && (!avecNom || (b.nom.trim() === '' && b.prenom.trim() === ''))) return { noms: [], coordonnees: [] };
    try {
      const u = `/api/admin/gestion/syndics/doublons?syndic=${syndicId ?? ''}&prenom=${encodeURIComponent(avecNom ? b.prenom : '')}`
        + `&nom=${encodeURIComponent(avecNom ? b.nom : '')}&emails=${encodeURIComponent(mes.join(','))}&telephones=${encodeURIComponent(tels.join(','))}`;
      const j = (await (await fetch(u, { cache: 'no-store' })).json()) as { noms?: ContactAilleurs[]; coordonnees?: CoordonneeConnue[] };
      return { noms: j.noms ?? [], coordonnees: j.coordonnees ?? [] };
    } catch { return { noms: [], coordonnees: [] }; } // le serveur contrôle de nouveau à l'enregistrement
  };
  const adresseDuBienIci = adresses.find((a) => a.cle === cleDepart)?.adresse ?? '';
  const doublonsCoordonnees = (b: ContactForm, serveur: readonly CoordonneeConnue[]): Array<{ cleCoord: string; lignes: string[] }> => {
    const exterieures = serveur.filter((k) => !(k.proprietaire.genre === 'syndic' && syndicId !== null && k.proprietaire.syndicId === syndicId)
      && !(k.proprietaire.genre === 'immeuble' && form.immeubleContacts != null && k.proprietaire.immeubleCle === cleDepart));
    const locales = [
      ...coordonneesDuFormulaire(form.contacts, { genre: 'syndic', syndicId, syndicNom: form.nom, syndicVille: form.ville }),
      ...(cleDepart !== null ? coordonneesDuFormulaire(carnet, { genre: 'immeuble', immeubleCle: cleDepart, immeubleAdresse: adresseDuBienIci }) : []),
    ];
    return avertissementsCoordonnees(b, [...exterieures, ...locales], parImmeuble ? cleDepart : null);
  };
  const verifierContact = async (b: ContactForm): Promise<VerifDoublon> => {
    const loc = doublonsLocaux(b, form.contacts.filter((x) => x.cle !== b.cle));
    const syndicAffiche = nomAvecVille(form.nom, form.ville);
    // LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — CE QU'IL Y AVAIT : « Ce contact existe déjà : … » (+ « — déjà
    // rattaché à cette copropriété »). Le nom en double reste BLOQUANT ; le texte dit précisément où.
    const dire = (d: ContactForm): DoublonTrouve => ({
      message: `Un contact nommé ${prenomNom(d.prenom, d.nom)} existe déjà chez ${syndicAffiche}.`,
      voirCle: parImmeuble && avecCatalogue && !suitImmeuble(d, cleDepart as string) ? d.cle : undefined,
      emails: emailsDe(d),
    });
    const ailleurs = await interroger(b, true);
    const autreNom = ailleurs.noms[0];
    return {
      email: null,
      nom: loc.nom !== null ? dire(loc.nom) : null,
      avertissement: loc.nom === null && autreNom !== undefined
        ? `Un contact du même nom existe chez ${nomAvecVille(autreNom.syndicNom, autreNom.syndicVille)}` : null,
      coordonnees: doublonsCoordonnees(b, ailleurs.coordonnees),
    };
  };
  const voir = (cle: string): void => setADeplier({ cle, n: (aDeplier?.n ?? 0) + 1 });
  /** 🔴 (Arno, 29/11/2026, 12h04, point 1) les AUTRES contacts actifs de ce syndic (la fiche fait foi), pour la fenêtre « déjà utilisée » */
  const autresDuSyndic = (cleSoi: string): ContactPourDoublon[] => form.contacts.filter((x) => x.cle !== cleSoi).map((x) => ({
    id: x.id, cle: x.cle, civilite: x.civilite, prenom: x.prenom, nom: x.nom, titre: valeurDuChoix(x.titreChoix, x.titreLibre) || null,
    coordonnees: x.coordonnees.filter((k) => k.valeur.trim() !== '').map((k) => ({ sorte: k.sorte, valeur: k.valeur })),
    coproprietes: x.immeubles.map((k) => adresses.find((a) => a.cle === k)?.adresse ?? k) }));
  /** « Utiliser ce contact existant » : la saisie est abandonnée, on revient sur lui (ouvert dans la liste, ou déplié au Catalogue) */
  const revenirSur = (cle: string): void => {
    setEdition(null);
    if (affiches.some((x) => x.cle === cle)) { if (!ouverts.includes(cle)) setOuverts([...ouverts, cle]); } else voir(cle);
  };
  const syndicAffiche = nomAvecVille(form.nom, form.ville);

  const liste = (
    <>
      {enAttente !== null && edition !== null && (
        <div className="fsy-alerte fsy-confirmer" role="group" aria-label="Abandonner les modifications du contact ?">
          <span>Abandonner les modifications ({nomAffiche(edition.brouillon)}) ?</span>
          <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => setEnAttente(null)}>Non</button>
          <button type="button" className="svv-btn svv-btn-primary gst-btn fsy-mini-btn" onClick={() => {
            const a = enAttente; setEnAttente(null); setEdition(null); executer(a);
          }}>Oui, abandonner</button>
        </div>
      )}
      {affiches.length === 0 && (
        <p className="fsy-discret">{parImmeuble ? 'Aucun contact pour cet immeuble.' : 'Aucun contact.'}</p>
      )}
      {affiches.map(rendre)}
      {/* LOT SYNDIC-CONTACT-PARTI — écran « Syndics » : les anciens contacts, repliés, en bas de la liste (N = 0 : rien). */}
      {!parImmeuble && (form.anciens ?? []).length > 0 && (
        <AnciensContacts anciens={form.anciens ?? []} onReintegrer={(id) => setForm(reintegrer(form, id))} />
      )}
    </>
  );
  /**
   * LE CONTENU DU BLOC D'AJOUT (lot SYNDIC-BLOC-AJOUT-CONTACT) — `null` hors ajout : le bloc n'existe pas alors.
   * ① « Catalogue des contacts du syndic (N) », en sous-cadre, s'il a quelque chose à proposer ;
   * ② « Nouveau contact », en sous-cadre : la création complète, inchangée (lot SYNDIC-AJOUT-CONTACT-CATALOGUE-OUVERT :
   *    depuis un bien, rattaché QU'À l'immeuble du bien, « Sera rattaché à : … » à la place des cases).
   */
  const propositionRetour = retour !== null && edition !== null && retour.e.cle === edition.cle ? (
    <div className="fsy-alerte fsy-confirmer fsy-retour" role="group" aria-label="Réintégrer cette personne ?">
      <span>{motProposeReintegration(retour.ancien)}</span>
      <button type="button" className="svv-btn svv-btn-primary gst-btn fsy-mini-btn" onClick={() => {
        /* Depuis le carnet de l'immeuble, la catégorie (« Gardien »…) n'est pas un titre de contact syndic : on la laisse. */
        const saisie = retour.e.immeuble === true ? { ...retour.e.brouillon, titreChoix: '', titreLibre: '' } : retour.e.brouillon;
        setForm(reintegrerAvecSaisie(form, retour.ancien.id, saisie, cleDepart));
        setRetour(null); setEdition(null);
      }}>Réintégrer</button>
      <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => {
        const a = retour.ancien.id; setEcartes([...ecartes, a]); valider(retour.e, a);
      }}>Non, c’est une autre personne</button>
    </div>
  ) : null;
  const ajout = edition !== null && edition.nouveau && edition.immeuble !== true ? (
    <>
      {propositionRetour}
      {avecCatalogue && (
        <div className="fsy-sous-cadre">
          <Catalogue contacts={catalogue} adresses={adresses} onSelectionner={selectionner} aDeplier={aDeplier} />
        </div>
      )}
      <div className="fsy-sous-cadre">
        <ContactEnModification e={edition} origine={edition.depart ?? null} onEcrire={onEcrire} adresses={adresses}
          onChange={(b) => setEdition({ ...edition, brouillon: b })}
          onAnnuler={() => setEdition(null)} onValider={(p) => valider(p ? { ...edition, brouillon: { ...edition.brouillon, ...p } } : edition)}
          verifier={verifierContact} onVoir={voir}
          autresDuSyndic={autresDuSyndic(edition.cle)} syndicNom={syndicAffiche} onUtiliserExistant={revenirSur}
          rattacheA={parImmeuble ? adresses.filter((a) => edition.brouillon.immeubles.includes(a.cle)).map((a) => a.adresse).join(' · ') : undefined} />
      </div>
    </>
  ) : null;
  /* 🔴 LOT SYNDIC-LIBELLES-COPROS-REPLIEES-UN-CONTACT — UN SEUL CONTACT EN CRÉATION À LA FOIS (accord d'Arno pour ce
     masquage) : tant que le bloc d'ajout est ouvert, pas de « + Ajouter un contact ». Il revient dès que le bloc se
     ferme : × Fermer, Annuler, Valider, ou « Ajouter à cette copropriété ».
     LOT SYNDIC-BLOC-AJOUT-CONTACT : le bouton est DÉPLACÉ en bas du bloc 1, sous la liste des contacts. */
  /*
   * ══ 🔴 LOT COPRO-CONTACTS-IMMEUBLE — LE CHOIX PRÉALABLE (fiche ouverte DEPUIS UN BIEN) ══════════════════════════
   * « + Ajouter un contact » laisse place à deux gros boutons : ① « Contact du syndic de copropriété » — EXACTEMENT
   * l'ajout d'aujourd'hui ; ② « Habitant / gardien de l'immeuble » — le carnet de l'immeuble. « Annuler » remet le
   * bouton. Depuis l'écran « Syndics » : pas de choix, comportement inchangé.
   */
  const bouton = edition?.nouveau !== true ? (
    /* LOT SYNDIC-BOUTON-AJOUT-CENTRE — centré sur sa ligne ; taille, style et comportement inchangés. */
    parImmeuble && choixAjout ? (
      <div className="fsy-choix-ajout" role="group" aria-label="Quel contact ajouter ?">
        <div className="fsy-choix-ajout-boutons">
          <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-choix" onClick={() => { setChoixAjout(false); demander({ genre: 'ajouter' }); }}>
            Contact du syndic de copropriété
          </button>
          {/* 🔴 LOT 6 — « Habitant / gardien de l'immeuble » a quitté la fiche syndic : ils s'ajoutent dans la fiche copropriété. */}
          {cleDepart !== null && <LienFicheCopropriete immeuble={form.immeubles.find((x) => cleImmeuble(x.libelle) === cleDepart)?.libelle ?? cleDepart} />}
        </div>
        <button type="button" className="fsy-lien-bouton fsy-choix-annuler" onClick={() => setChoixAjout(false)}>Annuler</button>
      </div>
    ) : (
      <div className="fsy-ajout-centre">
        <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-ajout"
          onClick={() => (parImmeuble ? setChoixAjout(true) : demander({ genre: 'ajouter' }))}>
          + Ajouter un contact
        </button>
      </div>
    )
  ) : null;

  /* 🔴 LOT 6 (accord d'Arno, 16/11/2026) — « Habitants et gardien de l'immeuble » (liste, tuiles, ajout) : dans la fiche copropriété. */
  return { liste, bouton, ajout };
}

/** LOT SYNDIC-CONTACTS-ANTI-DOUBLON — un doublon trouvé, et ce que l'écran en dit. */
interface DoublonTrouve { message: string; voirCle?: string; emails: string[] }
interface VerifDoublon {
  email: DoublonTrouve | null; nom: DoublonTrouve | null; avertissement: string | null;
  /** LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — chaque e-mail / téléphone DÉJÀ UTILISÉ : les lignes de l'avertissement
   *  (orange, NON bloquant), rattachées à la coordonnée (clé d'écran). */
  coordonnees?: Array<{ cleCoord: string; lignes: string[] }>;
}

/** Ce contact (nouveau) ne suit-il QUE cet immeuble ? C'est le cas d'un ajout depuis le bien — et non depuis une
 *  autre copropriété, où le Catalogue du bien n'aurait rien à faire. */
function suitSeulement(c: ContactForm | undefined, cle: string): boolean {
  return c !== undefined && !c.tousImmeubles && c.immeubles.length === 1 && c.immeubles[0] === cle;
}

/**
 * LOT SYNDIC-CONTACT-VALIDATION-SIMPLE-ET-IMMEUBLES-SUIVIS — « IMMEUBLES SUIVIS (N) » EN MODIFICATION D'UN CONTACT.
 * Les lignes : les copropriétés que le contact suivait en ouvrant la modification (et celles cochées depuis), et
 * elles seules — une décochée RESTE affichée, pour pouvoir la recocher. N = celles cochées à l'instant. Aucune ligne ⇒
 * « Aucun immeuble suivi », non dépliable. Repliée par défaut.
 */
function ImmeublesSuivisEdit({ c, origine, adresses, onChange }: {
  c: ContactForm; origine: ContactForm | null; adresses: Array<{ cle: string; adresse: string }>; onChange: (c: ContactForm) => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const lignes = trierParVoie(adresses.filter((a) => c.immeubles.includes(a.cle) || (origine?.immeubles ?? []).includes(a.cle)));
  if (lignes.length === 0) return <p className="fsy-suivis fsy-discret">Aucun immeuble suivi</p>;
  const n = lignes.filter((a) => c.immeubles.includes(a.cle)).length;
  return (
    <div className="fsy-suivis-repli fsy-suivis-edit-repli">
      <button type="button" className="fsy-suivis-tete" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
        <span>Immeubles suivis ({n})</span>
        <span className="fsy-fleche" aria-hidden="true">{ouvert ? '▾' : '▸'}</span>
      </button>
      {ouvert && (
        <div className="fsy-suivis-liste" role="group" aria-label="Immeubles suivis">
          {lignes.map((a) => (
            <label key={a.cle} className="fsy-case">
              <input type="checkbox" checked={c.immeubles.includes(a.cle)}
                onChange={(ev) => onChange(affecter(c, a.cle, ev.target.checked))} />
              <span>{a.adresse}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * LOT SYNDIC-CONTACT-PARTI — « ANCIENS CONTACTS (N) » (écran « Syndics »), replié par défaut. Déplié : nom, titre et
 * « parti le … », en lecture seule, et « Réintégrer au catalogue » (sans copropriété ; enregistré au Valider).
 */
function AnciensContacts({ anciens, onReintegrer }: { anciens: AncienContact[]; onReintegrer: (id: number) => void }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <div className="fsy-suivis-repli fsy-anciens">
      <button type="button" className="fsy-suivis-tete" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
        <span>Anciens contacts ({anciens.length})</span>
        <span className="fsy-fleche" aria-hidden="true">{ouvert ? '▾' : '▸'}</span>
      </button>
      {ouvert && (
        <ul className="fsy-suivis-liste">
          {anciens.map((a) => (
            <li key={a.id} className="fsy-ancien">
              <span>
                <strong>{prenomNomCivil(a.civilite, a.prenom, a.nom) || (a.titre ?? '').trim() || 'Contact'}</strong>
                {(a.titre ?? '').trim() !== '' && prenomNom(a.prenom, a.nom) !== '' && <span className="fsy-discret"> · {(a.titre ?? '').trim()}</span>}
                <span className="fsy-discret"> · parti le {jour(a.partiLe)}</span>
              </span>
              <button type="button" className="fsy-lien-bouton fsy-action" onClick={() => onReintegrer(a.id)}>Réintégrer au catalogue</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** LOT SYNDIC-CONTACT-ARRIVEE-ROSE-ET-COPROS-REPLIEES — durée du fondu rose → gris d'un contact arrivé. */
const DUREE_ARRIVEE_MS = 3000;

/**
 * LOT SYNDIC-CONTACT-ARRIVEE-ROSE-ET-COPROS-REPLIEES — LES COPROPRIÉTÉS SUIVIES, REPLIÉES (tuile dépliée en lecture).
 * Depuis un bien : « Autres copropriétés du portefeuille suivies (N) », SANS celle du bien ouvert ; depuis l'écran
 * Syndics : « Copropriétés suivies (N) ». Repliée par défaut ; dépliée : une copropriété par ligne, par nom de voie.
 * N = 0 : une phrase, non dépliable.
 */
function CoprosSuivies({ c, adresses, copropriteDuBien }: {
  c: ContactForm; adresses: Array<{ cle: string; adresse: string }>; copropriteDuBien: string | null;
}) {
  const [ouvert, setOuvert] = useState(false);
  const l = trierParVoie(adresses.filter((a) => c.immeubles.includes(a.cle) && a.cle !== copropriteDuBien));
  if (l.length === 0) {
    return <p className="fsy-suivis fsy-discret">{copropriteDuBien !== null ? 'Aucune autre copropriété suivie' : 'Aucune copropriété suivie'}</p>;
  }
  const mot = copropriteDuBien !== null ? 'Autres copropriétés du portefeuille suivies' : 'Copropriétés suivies';
  return (
    <div className="fsy-suivis-repli">
      <button type="button" className="fsy-suivis-tete" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
        <span>{mot} ({l.length})</span>
        <span className="fsy-fleche" aria-hidden="true">{ouvert ? '▾' : '▸'}</span>
      </button>
      {ouvert && (
        <ul className="fsy-suivis-liste">
          {l.map((a) => <li key={a.cle}>{a.adresse}</li>)}
        </ul>
      )}
    </div>
  );
}

/** « Tous les immeubles », ou la liste des copropriétés suivies (adresse complète). */
function motImmeublesSuivis(c: ContactForm, adresses: Array<{ cle: string; adresse: string }>): string {
  const l = adresses.filter((a) => c.immeubles.includes(a.cle)).map((a) => a.adresse);
  return l.length === 0 ? 'aucun immeuble' : l.join(' · ');
}

/**
 * « Prénom NOM » en gras, À GAUCHE ; le TITRE en gris, À DROITE, juste avant la flèche (lot
 * FICHE-SYNDIC-LIBELLES-ET-ALIGNEMENTS). Sans nom, le titre seul, en gras, à gauche.
 */
function EnteteContact({ c }: { c: ContactForm }) {
  // LOT SYNDIC-CONTACT-CIVILITE — « M. Mathis BERCIER » quand la civilité est renseignée, sinon comme avant.
  const nom = prenomNomCivil(c.civilite, c.prenom, c.nom);
  const titre = valeurDuChoix(c.titreChoix, c.titreLibre);
  return (
    <span className="fsy-contact-ligne">
      <strong className="fsy-contact-nom">{nom !== '' ? nom : titre}</strong>
      {nom !== '' && titre !== '' && <span className="fsy-contact-titre">{titre}</span>}
    </span>
  );
}

/** ② OUVERT EN LECTURE — aucune saisie ; une ligne par téléphone et par e-mail, l'action au bout. */
function ContactOuvert({ c, onEcrire, onFermer, onModifier, onSupprimer, confirmation, adresses, onDetacher, arrivee = false, copropriteDuBien = null,
  onParti, questionParti = { question: '', annonce: '', coproprietes: [] }, ouiParti = '', onRetirerImmeuble }: {
  /** LOT COPRO-CONTACTS-IMMEUBLE — un contact de l'IMMEUBLE : « Retirer de l'immeuble » remplace les actions du syndic. */
  onRetirerImmeuble?: () => void;
  /** LOT SYNDIC-CONTACT-PARTI — « Ne travaille plus ici » (absent pour un contact jamais enregistré), sa question et
   *  son bouton de confirmation. */
  onParti?: () => void; questionParti?: { question: string; annonce: string; coproprietes: string[] }; ouiParti?: string;
  c: ContactForm; onEcrire?: (email: string) => void; onFermer: () => void; onModifier: () => void; onSupprimer: () => void;
  confirmation: React.ReactNode; adresses: Array<{ cle: string; adresse: string }>;
  /** LOT SYNDIC-CONTACT-ARRIVEE-ROSE-ET-COPROS-REPLIEES — vient d'arriver dans la liste : fond rose qui s'efface. */
  arrivee?: boolean;
  /** Fiche ouverte DEPUIS UN BIEN de cette copropriété : elle est retirée de « Autres copropriétés … suivies ». */
  copropriteDuBien?: string | null;
  /** Fiche ouverte DEPUIS UN BIEN : « Détacher de la copropriété » remplace « Supprimer ce contact » (accord d'Arno). */
  onDetacher?: () => void;
}) {
  const libelle = (k: CoordonneeForm): string => valeurDuChoix(k.choix, k.libre);
  const tels = c.coordonnees.filter((k) => k.sorte === 'telephone' && k.valeur.trim() !== '');
  const emails = c.coordonnees.filter((k) => k.sorte === 'email' && k.valeur.trim() !== '');
  const [depart, setDepart] = useState(false);
  const [retrait, setRetrait] = useState(false);
  /* 🔴🔴 (décision d'Arno du 29/11/2026, 17h16, point 3) les lignes du composant commun (CoordonneesEnLignes, celles de ContactEnLignes) : « Téléphone : » /
     « E-mail : », la valeur (le numéro reste le lien d'appel), le libellé de la coordonnée à DROITE, PUIS les gestes — « Copier », la case, « Écrire depuis
     gestion@ » — alignés en colonne. Aucun geste retiré ; fenêtre épurée (ouverte depuis la Location) : pas de gestes, comme avant. CE QU'IL Y AVAIT :
     « Ligne directe : 06… » à gauche, les gestes au bout. */
  const epuree = useContext(EpureeContexte);
  /* 🔴🔴 (Arno, 29/11/2026, 18h41, point 3) « Modifier » petit, en haut à droite du contact, sur la ligne du nom (le style du « Modifier » des habitants et
     gardiens) ; il FUSIONNE avec le « Modifier » du bas (CE QU'IL Y AVAIT : en bas, sous « Ne travaille plus ici » / « Fermer », peu visible). L'en-tête
     garde son geste : un clic sur le nom referme le contact. */
  const enTete = () => (
    <div className="fsy-contact-tete">
      <button type="button" className="fsy-contact-tete-btn" aria-expanded={true} onClick={onFermer} title="Fermer">
        <EnteteContact c={c} />
        <span className="fsy-fleche" aria-hidden="true">▾</span>
      </button>
      <button type="button" className="fsy-modifier-contact" onClick={onModifier} data-fsy-modifier-contact={c.cle}>Modifier</button>
    </div>);
  const lignesCoord = (
    <div className="fsy-coords-en-lignes" data-coords-en-lignes>
      <CoordonneesEnLignes coordonnees={[...tels, ...emails].map((k) => ({ sorte: k.sorte, valeur: k.valeur, libelle: libelle(k) }))}
        ligne={() => ({ className: 'fsy-ligne-coord' })}
        valeur={(k, texte) => (k.sorte === 'telephone' && telephoneComplet(k.valeur) ? <a href={lienTelephone(k.valeur)}>{texte}</a> : k.sorte === 'email' ? <>{k.valeur.trim()}</> : texte)}
        actions={epuree ? undefined : (k) => (k.sorte === 'telephone' ? <ActionCopier tel={k.valeur} reserver={onEcrire !== undefined} /> : <ActionEcrire email={k.valeur} onEcrire={onEcrire} />)} />
    </div>);
  if (onRetirerImmeuble) {
    const qui = prenomNom(c.prenom, c.nom) || valeurDuChoix(c.titreChoix, c.titreLibre) || 'ce contact';
    return (
      <div className={`fsy-contact-ouvert fsy-contact-immeuble${arrivee ? ' fsy-arrivee' : ''}`} data-cle-arrivee={c.cle}>
        {enTete()}
        {tels.length === 0 && emails.length === 0 && <p className="fsy-discret fsy-sans-marge">Aucun téléphone ni e-mail.</p>}
        {lignesCoord}
        {(c.note ?? '').trim() !== '' && <p className="fsy-suivis fsy-note-contact"><span className="fsy-discret">Note :</span> {(c.note ?? '').trim()}</p>}
        {retrait ? (
          <div className="fsy-confirmer fsy-confirmer--contact" role="group" aria-label="Confirmer le retrait de l’immeuble">
            <span>Retirer {qui} de l’immeuble ?</span>
            <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => setRetrait(false)}>Non</button>
            <button type="button" className="svv-btn svv-btn-primary gst-btn fsy-mini-btn" onClick={() => { setRetrait(false); onRetirerImmeuble(); }}>Oui</button>
          </div>
        ) : (
          <div className="fsy-boutons fsy-boutons--contact">
            <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn fsy-detacher fsy-pousse-gauche" onClick={() => setRetrait(true)}>
              Retirer de l’immeuble
            </button>
            <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={onFermer}>Fermer</button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className={`fsy-contact-ouvert${arrivee ? ' fsy-arrivee' : ''}`} data-cle-arrivee={c.cle}>
      {enTete()}
      {tels.length === 0 && emails.length === 0 && <p className="fsy-discret fsy-sans-marge">Aucun téléphone ni e-mail.</p>}
      {lignesCoord}
      {/* LOT SYNDIC-CONTACT-ARRIVEE-ROSE-ET-COPROS-REPLIEES (accord d'Arno pour ce repli) — CE QU'IL Y AVAIT : la
          ligne « Immeubles suivis : A · B · C ». Elle devient une petite ligne REPLIÉE, une copropriété par ligne une
          fois dépliée. */}
      <CoprosSuivies c={c} adresses={adresses} copropriteDuBien={copropriteDuBien} />
      {confirmation ?? (depart && onParti ? (
        /* LOT SYNDIC-CONTACT-PARTI — la confirmation, DANS la tuile. */
        <div className="fsy-parti-confirmer" role="group" aria-label="Confirmer le départ du contact">
          {/* LOT SYNDIC-CONFIRMATION-DEPART-UNE-COPRO-PAR-LIGNE — la question, l'annonce, puis UNE copropriété par ligne. */}
          <p className="fsy-parti-question">{questionParti.question}</p>
          <p className="fsy-parti-annonce">{questionParti.annonce}</p>
          {questionParti.coproprietes.length > 0 && (
            <ul className="fsy-parti-copros">{questionParti.coproprietes.map((a, i) => <li key={`${i}-${a}`}>{a}</li>)}</ul>
          )}
          <div className="fsy-confirmer fsy-confirmer--contact">
            <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => setDepart(false)}>Annuler</button>
            <button type="button" className="svv-btn svv-btn-primary gst-btn fsy-mini-btn" onClick={() => { setDepart(false); onParti(); }}>{ouiParti}</button>
          </div>
        </div>
      ) : (
        <div className="fsy-boutons fsy-boutons--contact">
          {/* LOT SYNDIC-DETACHER-DE-LA-COPROPRIETE — depuis un bien, un BOUTON « Détacher de la copropriété », même place,
              même gabarit que « Fermer » / « Modifier », texte rouge de la marque. Depuis l'écran « Syndics », la
              suppression d'un contact du cabinet reste « Supprimer ce contact », inchangée. */}
          {onDetacher ? (
            <button type="button" className={`svv-btn svv-btn-outline gst-btn fsy-mini-btn fsy-detacher${onParti ? '' : ' fsy-pousse-gauche'}`} onClick={onDetacher}>
              Détacher de la copropriété
            </button>
          ) : (
            <button type="button" className={`fsy-lien-bouton${onParti ? '' : ' fsy-pousse-gauche'}`} onClick={onSupprimer}>Retirer ce contact</button>
          )}
          {/* LOT SYNDIC-CONTACT-PARTI — « Ne travaille plus ici » : petit bouton blanc, texte gris foncé, À CÔTÉ. */}
          {onParti && (
            <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn fsy-parti fsy-pousse-gauche" onClick={() => setDepart(true)}>
              Ne travaille plus ici
            </button>
          )}
          <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={onFermer}>Fermer</button>
        </div>
      ))}
    </div>
  );
}

/** ③ EN MODIFICATION — des champs ; « Modifier » devient « Valider » dès qu'un champ change. */
/** 🔴 (Arno, 29/11/2026, 10h53, point 5) exporté : LE composant d’édition de contact, réutilisé tel quel par la fiche copropriété (« Créer un nouveau contact dans l’annuaire syndic »). */
export function ContactEnModification({ e, origine, onChange, onAnnuler, onValider, onSupprimer, confirmation, onEcrire, adresses,
  rattacheA, rattacheTexte, verifier, onVoir, immeuble, autresDuSyndic, syndicNom = '', onUtiliserExistant }: {
  /** LOT COPRO-CONTACTS-IMMEUBLE — un contact de l'IMMEUBLE (l'adresse de la copropriété) : catégorie en pilules,
   *  note, « Sera rattaché à : … » ; ni titre, ni « Immeubles suivis ». */
  immeuble?: string;
  e: EtatEdition; origine: ContactForm | null; onChange: (c: ContactForm) => void;
  onAnnuler: () => void; onSupprimer?: () => void; confirmation?: React.ReactNode;
  /** Valide le brouillon ; `patch` s'y applique d'abord (LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT : doublons confirmés). */
  onValider: (patch?: Partial<ContactForm>) => void;
  onEcrire?: (email: string) => void; adresses: Array<{ cle: string; adresse: string }>;
  /** LOT SYNDIC-AJOUT-CONTACT-CATALOGUE-OUVERT — création DEPUIS UN BIEN : l'immeuble imposé, dit en lecture à la
   *  place des cases « Immeubles suivis ». Absent ⇒ les cases, comme avant. */
  rattacheA?: string;
  /** 🔴 (Arno, 29/11/2026, 11h50, point 3) la PHRASE entière du rattachement d'un contact nouveau, fournie par l'appelant (la fiche copropriété :
   *  « Sera rattaché à la copropriété … » / « … à cette copropriété ») ; elle prime sur `rattacheA`. */
  rattacheTexte?: string;
  /** 🔴 (Arno, 29/11/2026, 12h04, point 1) les AUTRES contacts actifs de ce syndic : un e-mail nouveau qu'ils portent déjà ouvre la fenêtre « déjà
   *  utilisée » au Valider ; `onUtiliserExistant` « revient sur ce contact » (sa clé d'écran). Absents : pas de contrôle ici (la fiche copropriété le
   *  fait au serveur). */
  autresDuSyndic?: readonly ContactPourDoublon[]; syndicNom?: string; onUtiliserExistant?: (cle: string) => void;
  /** LOT SYNDIC-CONTACTS-ANTI-DOUBLON — la vérification (en quittant Prénom, Nom ou un E-mail, et au Valider). */
  verifier?: (c: ContactForm) => Promise<VerifDoublon>;
  /** « Voir dans le catalogue » : déplie la tuile du doublon dans le Catalogue. */
  onVoir?: (cle: string) => void;
}) {
  const c = e.brouillon;
  const [verif, setVerif] = useState<VerifDoublon | null>(null);
  // LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — seul un NOM en double bloque encore « Valider » (plus un e-mail).
  const bloque = verif !== null && verif.nom !== null;
  const lancer = async (cc: ContactForm): Promise<VerifDoublon | null> => {
    if (!verifier) return null;
    const v = await verifier(cc);
    setVerif(v);
    return v;
  };
  const Doublon = ({ d }: { d: DoublonTrouve }) => (
    <p className="fsy-doublon" role="alert">
      {d.message}
      {d.voirCle !== undefined && onVoir && (
        <> · <button type="button" className="fsy-lien-bouton" onClick={() => onVoir(d.voirCle as string)}>Voir dans le catalogue</button></>
      )}
    </p>
  );
  /** Les champs RETOUCHÉS : seuls ceux-là reçoivent la casse en quittant le champ (un nom existant qu'on ne fait que
   *  traverser au clavier n'est pas réécrit). */
  const touches = useRef(new Set<'prenom' | 'nom'>());
  const [refus, setRefus] = useState<string | null>(null);
  const [abandon, setAbandon] = useState(false);
  const [noteContactOuverte, setNoteContactOuverte] = useState(false);
  const change = contactModifie(origine, c);
  const majCoord = (cle: string, k: CoordonneeForm): void =>
    onChange({ ...c, coordonnees: c.coordonnees.map((x) => (x.cle === cle ? k : x)) });
  const ajouter = (sorte: SorteCoordonnee): void => onChange({ ...c, coordonnees: [...c.coordonnees, coordonneeVide(sorte)] });
  /**
   * ══ LOT SYNDIC-CONTACT-ALERTE-COORDONNEES-MANQUANTES ══ au « Valider » du contact, APRÈS l'anti-doublon : sans
   * téléphone et/ou sans e-mail RÉELLEMENT remplis, un avertissement orange (jamais bloquant) — « Compléter » met le
   * curseur dans le champ manquant (en ouvrant sa ligne s'il n'y en a pas), « Valider quand même » valide.
   */
  /**
   * L'encadré orange du « Valider » : les lignes (doublons de coordonnées, puis manque), et la coordonnée à « Corriger »
   * (LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT) — sans doublon, « Compléter » comme avant.
   */
  const [alerte, setAlerte] = useState<{ lignes: string[]; corriger: string | null; doublons: boolean } | null>(null);
  const [aCompleter, setACompleter] = useState<SorteCoordonnee | null>(null);
  const bloc = useRef<HTMLFieldSetElement | null>(null);
  useEffect(() => {
    if (aCompleter === null) return;
    const vides = [...(bloc.current?.querySelectorAll<HTMLInputElement>(
      `input[aria-label="${aCompleter === 'email' ? 'E-mail du contact' : 'Téléphone du contact'}"]`) ?? [])]
      .filter((i) => i.value.trim() === '');
    if (vides.length > 0) { vides[0].focus(); setACompleter(null); }
  }, [aCompleter, c.coordonnees]);
  /** « Corriger » : le curseur dans le champ de la coordonnée en double. */
  const corriger = (cleCoord: string): void => {
    setAlerte(null);
    bloc.current?.querySelector<HTMLInputElement>(`[data-cle-coord="${cleCoord}"] input[aria-label$="du contact"]`)?.focus();
  };
  const completer = (): void => {
    const m = coordonneesManquantes(c);
    const sorte: SorteCoordonnee = m.telephone ? 'telephone' : 'email';
    setAlerte(null);
    const vide = c.coordonnees.some((k) => k.sorte === sorte && k.valeur.trim() === '');
    if (!vide) ajouter(sorte);
    setACompleter(sorte);
  };
  // 🔴 (Arno, 29/11/2026, 12h04, point 1) la fenêtre « Cette adresse e-mail est déjà utilisée par un contact de … »
  const [doublonEmail, setDoublonEmail] = useState<DoublonEmail[] | null>(null);
  const valider = async (malgreManque = false, acceptes: readonly string[] = []): Promise<void> => {
    const refusImmeuble = immeuble !== undefined ? refusContactImmeuble(c) : null;
    if (refusImmeuble !== null) { setRefus(refusImmeuble); return; }
    if (!contactNomme({ titre: valeurDuChoix(c.titreChoix, c.titreLibre), prenom: c.prenom, nom: c.nom })) {
      setRefus('Indiquez au moins un prénom, un nom ou un titre.'); return;
    }
    setRefus(null);
    // 🔴 (point 1) AVANT les avertissements : un e-mail NOUVEAU déjà porté par un autre contact de ce syndic (création ET modification)
    const confirmes = [...(c.doublonsEmailAcceptes ?? []), ...acceptes];
    if (autresDuSyndic !== undefined) {
      const avant = e.nouveau ? [] : (origine?.coordonnees ?? []).filter((k) => k.sorte === 'email').map((k) => k.valeur);
      const d = doublonsEmail(c, autresDuSyndic, avant, confirmes);
      if (d.length > 0) { setAlerte(null); setDoublonEmail(d); return; }
    }
    // « Créer quand même » : les e-mails confirmés partent avec le contact (le serveur les exige) ; la suite du « Valider » reste la même
    // (un NOM en double bloque toujours)
    const extra: Partial<ContactForm> = acceptes.length > 0 ? { doublonsEmailAcceptes: confirmes } : {};
    const poursuivre = (p?: Partial<ContactForm>): void => onValider(p !== undefined || acceptes.length > 0 ? { ...extra, ...(p ?? {}) } : undefined);
    // LOT SYNDIC-CONTACTS-ANTI-DOUBLON — vérifié de nouveau au Valider : un NOM en double arrête ici (et les
    // avertissements n'apparaissent pas).
    const v = await lancer(c);
    if (v !== null && v.nom !== null) { setAlerte(null); return; }
    // LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — un e-mail / téléphone déjà utilisé : un AVERTISSEMENT, regroupé
    // avec celui des coordonnées manquantes ; « Valider quand même » confirme (le serveur en exige la preuve).
    const doublons = v?.coordonnees ?? [];
    if (malgreManque) { setAlerte(null); poursuivre(doublons.length > 0 || alerte?.doublons === true ? { doublonsConfirmes: true } : undefined); return; }
    const manque = alerteCoordonnees(c);
    if (doublons.length > 0) {
      const m = phraseManque(c);
      setAlerte({ lignes: [...doublons.flatMap((d) => d.lignes), ...(m !== null ? [m] : []), 'Valider quand même ?'], corriger: doublons[0].cleCoord, doublons: true });
      return;
    }
    if (manque !== null) { setAlerte({ lignes: [manque], corriger: null, doublons: false }); return; }
    setAlerte(null);
    poursuivre();
  };
  const annuler = (): void => { if (change) { setAbandon(true); return; } onAnnuler(); };
  return (
    <fieldset className="fsy-contact-edit" ref={bloc}>
      <legend>{e.nouveau ? (immeuble !== undefined ? 'Nouveau contact de l’immeuble' : 'Nouveau contact') : nomAffiche(origine ?? c)}</legend>
      {immeuble !== undefined ? (
        /* LOT COPRO-CONTACTS-IMMEUBLE — la CATÉGORIE : trois pilules ; « Personnalisé » ouvre un libellé libre obligatoire. */
        <div className="fsy-duo">
          <div className="fsy-champ fsy-champ--civilite" role="group" aria-label="Catégorie">
            <style>{CSS_BOUTON_PILULE}</style>
            <span>Catégorie *</span>
            <span className="fsy-civilites">
              {CATEGORIES_IMMEUBLE.map((v) => (
                <BoutonPilule key={v} mot={v} actif={c.titreChoix === v}
                  onClick={() => onChange({ ...c, titreChoix: v, titreLibre: v === PERSONNALISE ? c.titreLibre : '' })} />
              ))}
            </span>
          </div>
          {c.titreChoix === PERSONNALISE && (
            <label className="fsy-champ"><span>Libellé personnalisé *</span>
              <input type="text" value={c.titreLibre} placeholder="Habitant, Femme de ménage…"
                onChange={(ev) => onChange({ ...c, titreLibre: ev.target.value })} /></label>
          )}
        </div>
      ) : (
      <div className="fsy-duo">
        <SelectChoix libelle="Titre" choix={c.titreChoix} libre={c.titreLibre} options={TITRES_CONTACT}
          onChange={(choix, libre) => onChange({ ...c, titreChoix: choix, titreLibre: libre })} />
      </div>
      )}
      <div className="fsy-duo fsy-duo--civilite">
        {/* LOT SYNDIC-CONTACT-CIVILITE — à GAUCHE de Prénom et Nom, sur leur ligne : deux bascules « M. » / « Mme ».
            Un clic choisit, un clic sur l'actif revient à vide. Jamais obligatoire. Les pilules de l'app (actif rouge). */}
        <div className="fsy-champ fsy-champ--civilite" role="group" aria-label="Civilité">
          <style>{CSS_BOUTON_PILULE}</style>
          <span>Civilité</span>
          <span className="fsy-civilites">
            {CIVILITES.map((v) => (
              <BoutonPilule key={v} mot={v} actif={c.civilite === v}
                onClick={() => onChange({ ...c, civilite: c.civilite === v ? null : v })} />
            ))}
          </span>
        </div>
        {/* 🔴 LOT SYNDIC-ADRESSE-AUTOCOMPLETE-ET-CASSE-NOMS — la casse se met EN QUITTANT le champ, jamais pendant la
            frappe : « jean-pierre » → « Jean-Pierre », « lefèvre » → « LEFÈVRE ». Rien n'est réécrit en base hors d'une
            modification : un contact existant garde sa casse tant qu'on ne touche pas à son champ. */}
        <label className="fsy-champ"><span>Prénom</span>
          <input type="text" value={c.prenom} onChange={(ev) => { touches.current.add('prenom'); onChange({ ...c, prenom: ev.target.value }); }}
            onBlur={() => {
              const v = casserPrenom(c.prenom);
              const cc = touches.current.has('prenom') && v !== c.prenom ? { ...c, prenom: v } : c;
              if (cc !== c) onChange(cc);
              void lancer(cc);
            }} /></label>
        <label className="fsy-champ"><span>Nom</span>
          <input type="text" value={c.nom} onChange={(ev) => { touches.current.add('nom'); onChange({ ...c, nom: ev.target.value }); }}
            onBlur={() => {
              const v = casserNom(c.nom);
              const cc = touches.current.has('nom') && v !== c.nom ? { ...c, nom: v } : c;
              if (cc !== c) onChange(cc);
              void lancer(cc);
            }} /></label>
      </div>
      {/* LOT SYNDIC-CONTACTS-ANTI-DOUBLON — sous le nom : le doublon bloquant (rouge) ou l'avertissement (orange). */}
      {verif?.nom && <Doublon d={verif.nom} />}
      {verif?.avertissement && <p className="fsy-alerte fsy-avertissement">{verif.avertissement}</p>}
      {c.coordonnees.map((k) => (
        <div key={k.cle} className={`fsy-duo fsy-coord-edit${onEcrire !== undefined ? ' fsy-coord--ecrire' : ''}`} data-cle-coord={k.cle}>
          <SelectChoix libelle="Libellé" choix={k.choix} libre={k.libre} options={libellesDe(k.sorte)}
            onChange={(choix, libre) => majCoord(k.cle, { ...k, choix, libre })} />
          <div className="fsy-champ fsy-champ--large">
            <span>{k.sorte === 'email' ? 'E-mail' : 'Téléphone'}</span>
            <span className="fsy-ligne-champ">
              <input type={k.sorte === 'email' ? 'email' : 'tel'} value={k.valeur}
                aria-label={k.sorte === 'email' ? 'E-mail du contact' : 'Téléphone du contact'}
                onChange={(ev) => majCoord(k.cle, { ...k, valeur: k.sorte === 'telephone' ? saisieTelephone(k.valeur, ev.target.value) : ev.target.value })}
                onBlur={() => { void lancer(c); }} />
              {k.sorte === 'email' ? <ActionEcrire email={k.valeur} onEcrire={onEcrire} /> : <ActionCopier tel={k.valeur} reserver={onEcrire !== undefined} />}
            </span>
          </div>
          <button type="button" className="fsy-mini" aria-label="Retirer cette coordonnée"
            onClick={() => onChange({ ...c, coordonnees: c.coordonnees.filter((x) => x.cle !== k.cle) })}>×</button>
          {/* LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — CE QU'IL Y AVAIT : sous un e-mail en double, un message
              ROUGE et bloquant. Désormais, sous l'e-mail OU le téléphone déjà utilisé, un avertissement ORANGE précis
              (un porteur par ligne s'ils sont plusieurs), dès qu'on quitte le champ. */}
          {(verif?.coordonnees ?? []).filter((d) => d.cleCoord === k.cle).map((d) => (
            <p key={d.cleCoord} className="fsy-alerte fsy-avertissement fsy-doublon-coord">
              {d.lignes.map((l, i) => <span key={i}>{l}</span>)}
            </p>
          ))}
        </div>
      ))}
      <div className="fsy-ligne-ajouts">
        <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => ajouter('telephone')}>+ téléphone</button>
        <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => ajouter('email')}>+ e-mail</button>
      </div>
      {/* 🔴 LOT SYNDIC-CONTACT-VALIDATION-SIMPLE-ET-IMMEUBLES-SUIVIS (accord d'Arno) — CE QU'IL Y AVAIT : un cadre de
          cases, « Tous les immeubles » + TOUTES les copropriétés du syndic. Désormais une ligne REPLIÉE « Immeubles
          suivis (N) ▸ » ; dépliée, SEULEMENT les copropriétés que ce contact suit, cochées : décocher le détache (au
          Valider, historisé). On rattache à un autre immeuble par le Catalogue, depuis le bien concerné. */}
      {immeuble !== undefined ? (
        <>
          {/* LOT COPRO-CONTACTS-IMMEUBLE — la note du contact, puis l'immeuble auquel il est (ou sera) rattaché. */}
          {/* 🔴 (Arno, 29/11/2026, 11h24, point 3) la note du contact : le même bouton (ouverte si remplie, « + note » / « − note ») */}
          {/* 🔴 (Arno, 29/11/2026, 14h16, point 2) le bouton d'abord, le champ EN DESSOUS (avant : le champ, puis le bouton) */}
          <div className="fsy-ligne-ajouts fsy-ligne-note">
            <BoutonNote ouverte={noteContactOuverte || (c.note ?? '').trim() !== ''} texte={c.note ?? ''} onOuvrir={() => setNoteContactOuverte(true)}
              onFermer={() => { setNoteContactOuverte(false); onChange({ ...c, note: '' }); }} />
          </div>
          {(noteContactOuverte || (c.note ?? '').trim() !== '') && (
            <label className="fsy-champ"><span>Note</span>
              <textarea rows={2} value={c.note ?? ''} autoFocus={noteContactOuverte && (c.note ?? '') === ''}
                onChange={(ev) => { setNoteContactOuverte(true); onChange({ ...c, note: ev.target.value }); }} /></label>)}
          <p className="fsy-suivis"><span className="fsy-discret">{e.nouveau ? `Sera ${accorde(c.civilite, 'rattaché')} à :` : `${accorde(c.civilite, 'Rattaché')} à :`}</span> {immeuble}</p>
        </>
      ) : rattacheTexte !== undefined && e.nouveau ? (
        <p className="fsy-suivis" data-fsy-rattache>{rattacheTexte}</p>
      ) : rattacheA !== undefined && e.nouveau ? (
        <p className="fsy-suivis"><span className="fsy-discret">Sera {accorde(c.civilite, 'rattaché')} à :</span> {rattacheA}</p>
      ) : (
        <ImmeublesSuivisEdit c={c} origine={origine} adresses={adresses} onChange={onChange} />
      )}
      {refus !== null && <p className="fsy-alerte" role="alert">{refus}</p>}
      {doublonEmail !== null && (
        <FenetreDoublonEmail syndic={syndicNom} doublons={doublonEmail} onAnnuler={() => setDoublonEmail(null)}
          onUtiliser={(d) => { setDoublonEmail(null); if (d.existant.cle !== undefined) onUtiliserExistant?.(d.existant.cle); }}
          onCreer={() => { const emails = doublonEmail.map((x) => x.email); setDoublonEmail(null); void valider(true, emails); }} />)}
      {alerte !== null && (
        <div className="fsy-alerte-coord" role="alert">
          <span className="fsy-alerte-coord-texte">{alerte.lignes.map((l, i) => <span key={i}>{l}</span>)}</span>
          <span className="fsy-alerte-coord-boutons">
            {alerte.corriger !== null
              ? <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => corriger(alerte.corriger as string)}>Corriger</button>
              : <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={completer}>Compléter</button>}
            <button type="button" className="svv-btn svv-btn-primary gst-btn fsy-mini-btn" onClick={() => void valider(true)}>Valider quand même</button>
          </span>
        </div>
      )}
      {confirmation ?? (abandon ? (
        <div className="fsy-confirmer fsy-confirmer--contact" role="group" aria-label="Abandonner les modifications ?">
          <span>Abandonner les modifications ?</span>
          <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => setAbandon(false)}>Non</button>
          <button type="button" className="svv-btn svv-btn-primary gst-btn fsy-mini-btn" onClick={() => { setAbandon(false); onAnnuler(); }}>Oui, abandonner</button>
        </div>
      ) : (
        <div className="fsy-boutons fsy-boutons--contact">
          {onSupprimer && <button type="button" className="fsy-lien-bouton fsy-pousse-gauche" onClick={onSupprimer}>Retirer ce contact</button>}
          <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={annuler}>Annuler</button>
          {e.nouveau || change ? (
            <button type="button" className="svv-btn svv-btn-primary gst-btn fsy-mini-btn" onClick={() => void valider()} disabled={bloque}
              title={bloque ? 'Ce contact existe déjà : corrigez le nom ou l’e-mail' : undefined}>Valider</button>
          ) : (
            <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" disabled aria-disabled="true"
              title="Changez un champ : le bouton devient « Valider »">Modifier</button>
          )}
        </div>
      ))}
    </fieldset>
  );
}

// ══ LES COPROPRIÉTÉS — liste, auto-complétion (portefeuille puis BAN locale), confirmation de reprise ══════════════


function EditionCopros({ immeubles, connus, syndicId, onChange, contacts, onContacts, enModification, onCreerContact }: {
  immeubles: ImmeubleSaisi[]; connus: ImmeubleConnu[]; syndicId: number | null; onChange: (l: ImmeubleSaisi[]) => void;
  /** LOT SYNDIC-CONTACTS-PAR-COPROPRIETE — le catalogue, pour afficher et modifier les affectations par immeuble. */
  contacts: ContactForm[]; onContacts: (c: ContactForm[]) => void;
  /** Le contact EXISTANT en cours de modification (ses affectations se règlent dans son bloc, pas ici). */
  enModification: string | null;
  /** Crée un contact affecté à cet immeuble ; rend le nom du contact qui bloque, s'il y en a un. */
  onCreerContact: (cle: string) => string | null;
}) {
  const [deplie, setDeplie] = useState<string | null>(null);
  /** La liste des copropriétés déjà rattachées : repliée à l'ouverture de la fiche. */
  const [listeOuverte, setListeOuverte] = useState(false);
  const [aCocher, setACocher] = useState<string[] | null>(null);
  const [bloque, setBloque] = useState<string | null>(null);
  const [aRetirer, setARetirer] = useState<string | null>(null);
  const parCle = useMemo(() => new Map(connus.map((i) => [i.cle, i])), [connus]);


  return (
    <div className="fsy-bloc">
      {/* 🔴 LOT SYNDIC-LIBELLES-COPROS-REPLIEES-UN-CONTACT — LA LISTE DES COPROPRIÉTÉS DÉJÀ RATTACHÉES TIENT EN UNE LIGNE,
          repliée à l'ouverture de la fiche, au format des lignes repliées (fond gris clair, ▸ à droite). Un clic la
          déplie juste dessous, telle qu'avant ; un nouveau clic la replie. Aucune copropriété : « (0) », non dépliable. */}
      {immeubles.length === 0 ? (
        <div className="fsy-copros-ligne fsy-copros-ligne--vide">
          <strong>Copropriétés déjà rattachées à ce syndic (0)</strong>
        </div>
      ) : (
        <button type="button" className="fsy-copros-ligne" aria-expanded={listeOuverte}
          onClick={() => setListeOuverte(!listeOuverte)}>
          <strong>Copropriétés déjà rattachées à ce syndic ({immeubles.length})</strong>
          <span className="fsy-fleche" aria-hidden="true">{listeOuverte ? '▾' : '▸'}</span>
        </button>
      )}
      {immeubles.length > 0 && listeOuverte && (
        <ul className="fsy-liste">
          {immeubles.map((im) => {
            const c = parCle.get(cleImmeuble(im.libelle));
            const affiche = adresseImmeuble(im.libelle, c?.codePostal ?? im.codePostal, c?.commune ?? im.commune);
            const cle = cleImmeuble(im.libelle);
            const suivent = contacts.filter((x) => suitImmeuble(x, cle));
            const ouvert = deplie === cle;
            const libres = contacts.filter((x) => !suitImmeuble(x, cle) && x.cle !== enModification);
            return (
              <li key={cle} className="fsy-copro">
                {/* « 25 rue Edith Cavell, 92400 Courbevoie · 2 contacts · 1 bien en gestion » ; un clic la déplie. */}
                <button type="button" className="fsy-copro-tete" aria-expanded={ouvert}
                  onClick={() => { setDeplie(ouvert ? null : cle); setACocher(null); setBloque(null); }}>
                  <span className="fsy-copro-adresse">
                    <span>{affiche}{(im.adresses ?? []).length > 0 && (
                      /* LOT COPRO-PLUSIEURS-ADRESSES — ses autres adresses, en gris. */
                      <span className="fsy-discret fsy-plus-adresses"> + {(im.adresses ?? []).length === 1 ? '1 adresse' : `${(im.adresses ?? []).length} adresses`}</span>
                    )}</span>
                    <span className="fsy-discret">{motContacts(suivent.length)} · {motBiens((c?.lots.length ?? 0)
                      + (im.adresses ?? []).reduce((n, a) => n + (parCle.get(cleImmeuble(a.libelle))?.lots.length ?? 0), 0))}</span>
                  </span>
                  <span className="fsy-fleche" aria-hidden="true">{ouvert ? '▾' : '▸'}</span>
                </button>
                {aRetirer === im.libelle ? (
                  <span className="fsy-confirmer" role="group" aria-label="Confirmer le retrait">
                    <span>Retirer ? Le lien passe en historique.</span>
                    <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn"
                      onClick={() => { onChange(immeubles.filter((x) => x.libelle !== im.libelle)); setARetirer(null); }}>Oui, retirer</button>
                    <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => setARetirer(null)}>Non</button>
                  </span>
                ) : (
                  <button type="button" className="fsy-lien-bouton" onClick={() => setARetirer(im.libelle)}>Retirer</button>
                )}
                {ouvert && (
                  <div className="fsy-copro-contacts">
                    {/* 🔴 LOT 6 (accord d'Arno, 16/11/2026) — digicodes et AG de la copropriété : dans la fiche copropriété. */}
                    <LienFicheCopropriete immeuble={im.libelle} />
                    {suivent.length === 0 && <p className="fsy-discret fsy-sans-marge">Aucun contact pour cet immeuble.</p>}
                    {suivent.map((x) => (
                      <div key={x.cle} className="fsy-contact-coord">
                        <span className="fsy-coord-gauche">
                          <strong>{prenomNomCivil(x.civilite, x.prenom, x.nom) || nomAffiche(x)}</strong>
                          {valeurDuChoix(x.titreChoix, x.titreLibre) !== '' && prenomNom(x.prenom, x.nom) !== '' && (
                            <span className="fsy-discret"> · {valeurDuChoix(x.titreChoix, x.titreLibre)}</span>
                          )}
                        </span>
                        {/* LOT SYNDIC-FIN-TOUS-LES-IMMEUBLES — plus de contact « commun » : chaque contact affiché ici l'est
                            par SON affectation, et se retire de la même façon. */}
                        {x.cle === enModification
                          ? <span className="fsy-discret">en modification</span>
                          : <button type="button" className="fsy-lien-bouton fsy-action"
                              aria-label={`Retirer l’affectation de ${nomAffiche(x)}`}
                              onClick={() => onContacts(contacts.map((y) => (y.cle === x.cle ? affecter(y, cle, false) : y)))}>Retirer</button>}
                      </div>
                    ))}
                    {aCocher !== null ? (
                      <div className="fsy-affecter" role="group" aria-label="Affecter des contacts du catalogue">
                        {libres.length === 0 && <p className="fsy-discret fsy-sans-marge">Tous les contacts du catalogue suivent déjà cet immeuble.</p>}
                        {libres.map((x) => (
                          <label key={x.cle} className="fsy-case">
                            <input type="checkbox" checked={aCocher.includes(x.cle)}
                              onChange={(ev) => setACocher(ev.target.checked ? [...aCocher, x.cle] : aCocher.filter((k) => k !== x.cle))} />
                            <span>{prenomNomCivil(x.civilite, x.prenom, x.nom) || nomAffiche(x)}{valeurDuChoix(x.titreChoix, x.titreLibre) && prenomNom(x.prenom, x.nom) ? ` · ${valeurDuChoix(x.titreChoix, x.titreLibre)}` : ''}</span>
                          </label>
                        ))}
                        <div className="fsy-boutons fsy-boutons--contact">
                          <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => setACocher(null)}>Annuler</button>
                          <button type="button" className="svv-btn svv-btn-primary gst-btn fsy-mini-btn" disabled={aCocher.length === 0}
                            onClick={() => { onContacts(contacts.map((y) => (aCocher.includes(y.cle) ? affecter(y, cle, true) : y))); setACocher(null); }}>
                            Affecter
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="fsy-ligne-ajouts">
                        <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn" onClick={() => setACocher([])}>+ Affecter un contact</button>
                        <button type="button" className="svv-btn svv-btn-outline gst-btn fsy-mini-btn"
                          onClick={() => setBloque(onCreerContact(cle))}>Créer un nouveau contact</button>
                      </div>
                    )}
                    {bloque !== null && (
                      <p className="fsy-alerte" role="alert">Terminez d’abord la modification en cours du contact {bloque} (Valider ou Annuler).</p>
                    )}
                  </div>
                )}
              </li>

            );
          })}
        </ul>
      )}
      {/* 🔴 LOT SYNDIC-BLOC-PORTEFEUILLE — « + Ajouter une copropriété (immeuble) » est RETIRÉ de la fiche (accord d'Arno),
          avec ses propositions et la confirmation de reprise. Une copropriété se rattache toujours quand on choisit ce
          syndic sur un bien (« Rattacher cet immeuble à ce syndic », immeuble du bien pré-rempli) ; le serveur
          (`enregistrerSyndic`) est inchangé. */}
    </div>
  );
}

/* ⚠️ AUCUN ACCENT GRAVE DANS CE LITTERAL : il le fermerait. Jetons --color-svv-* uniquement.
   🔴 COMPACTE : un seul pas d'espacement (.45rem) entre tous les blocs ; AUCUNE base flex sur un champ hors d'une
   rangee .fsy-duo — dans une colonne, une base devient une hauteur (c'etait le grand vide constate par Arno). */
export const CSS_FICHE_SYNDIC = `
.fsy-voile{position:fixed;inset:0;z-index:72;display:flex;align-items:center;justify-content:center;padding:16px;
  background:rgba(17,19,24,.45);text-align:left}
.fsy{width:min(44rem,100%);max-height:92vh;display:flex;flex-direction:column;overflow:hidden;
  border-radius:12px;background:var(--color-svv-surface);border:1px solid var(--color-svv-line);color:var(--color-svv-ink);
  box-shadow:0 12px 40px rgba(17,19,24,.25)}
.fsy:focus{outline:none}
.fsy-tete{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:.5rem;padding:8px 8px 6px 16px;
  border-bottom:1px solid var(--color-svv-line)}
.fsy-titre{margin:0;font-size:1.05rem;font-weight:700;min-width:0;overflow-wrap:anywhere}
/* LOT SYNDIC-CONTACT-PARTI-ET-BOUTON-CREER-EN-HAUT — « Creer un nouveau syndic » + la croix : un bloc qui ne se
   comprime pas ; le titre, lui, passe a la ligne. Jamais de chevauchement (flex, aucun positionnement absolu). */
.fsy-tete-actions{flex:0 0 auto;display:flex;align-items:center;gap:.35rem;margin-left:auto}
/* Sur un ecran etroit, la ligne de titre se replie : le titre garde au moins 10rem, sinon les boutons passent dessous,
   a droite. */
.fsy-tete{flex-wrap:wrap}
.fsy-tete > .fsy-titre{flex:1 1 10rem}
.fsy-creer-tete{min-height:34px;padding:.25rem .7rem;font-size:.82rem;white-space:nowrap}
.fsy-creer-recherche{display:block;width:100%;box-sizing:border-box;margin-top:10px;white-space:normal;overflow-wrap:anywhere;text-align:center}
.fsy-croix{flex:0 0 auto;min-width:44px;min-height:44px;border:0;background:transparent;font-size:1.4rem;color:var(--color-svv-muted);cursor:pointer}
.fsy-corps{flex:1 1 auto;min-height:0;overflow-y:auto;padding:10px 16px 12px}
.fsy-pied{flex:0 0 auto;display:flex;flex-direction:column;gap:.4rem;padding:10px 16px;border-top:1px solid var(--color-svv-line);
  background:var(--color-svv-surface)}
.fsy-bloc{display:flex;flex-direction:column;gap:.45rem}
.fsy-sous-titre{margin:.35rem 0 0;font-size:.78rem;font-weight:700;color:var(--color-svv-muted);text-transform:uppercase;letter-spacing:.03em}
.fsy-discret{color:var(--color-svv-muted);font-size:.8rem}
.fsy-alerte{margin:0;padding:6px 10px;border-radius:8px;background:var(--color-svv-amber-soft);color:var(--color-svv-amber);font-size:.84rem}
.fsy-alerte ul{margin:.25rem 0 0;padding-left:1.1rem}
.fsy-sans-marge{margin:0}
.fsy-adresse{display:block;min-width:0}
.fsy-lien-adresse{align-self:flex-start;min-height:44px;padding:0;border:0;background:none;color:var(--color-svv-red);font:inherit;font-size:.78rem;font-weight:700;text-decoration:underline;cursor:pointer}
.fsy-champ input.fsy-auto{background:var(--color-svv-field);color:var(--color-svv-muted);cursor:default}
.fsy-adresse > input{width:100%;box-sizing:border-box}
.fsy-proposition--visee{background:var(--color-svv-field)}
.fsy-champ{display:flex;flex-direction:column;gap:.15rem;font-size:.78rem;color:var(--color-svv-muted);min-width:0}
.fsy-champ input,.fsy-champ select,.fsy-champ textarea{min-height:36px;padding:5px 9px;border-radius:8px;border:1px solid var(--color-svv-line-strong);
  background:var(--color-svv-field);color:var(--color-svv-ink);font:inherit;font-size:.92rem;box-sizing:border-box;width:100%}
.fsy-champ textarea{min-height:0;resize:vertical}
.fsy-duo{display:flex;flex-wrap:wrap;gap:.45rem}
.fsy-duo > .fsy-champ{flex:1 1 11rem}
/* LOT SYNDIC-CONTACT-CIVILITE — le petit champ a gauche de Prenom/Nom : sa largeur, pas celle d'un champ texte. */
.fsy-duo > .fsy-champ.fsy-champ--civilite{flex:0 0 auto}
.fsy-civilites{display:flex;gap:.3rem;align-items:center;min-height:36px}
.fsy-duo > .fsy-champ--cp{flex:0 0 7rem}
.fsy-duo > .fsy-champ--large{flex:2 1 13rem}
.fsy-champ--groupe{gap:.3rem}
.fsy-ligne-tel{display:flex;align-items:center;gap:.35rem}
.fsy-ligne-tel input{flex:0 1 14rem;min-width:0}
.fsy-mini{flex:0 0 auto;min-width:36px;min-height:36px;border-radius:8px;border:1px solid var(--color-svv-line-strong);
  background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-size:1.05rem;line-height:1;cursor:pointer;align-self:flex-end}
.fsy-mini:hover,.fsy-mini:focus-visible{background:var(--color-svv-field)}
.fsy-mini-btn{min-height:34px;padding:.25rem .65rem;font-size:.82rem}
.fsy-ligne-champ{display:flex;align-items:center;gap:.6rem;min-width:0}
.fsy-ligne-champ input{flex:0 1 20rem;min-width:0}
/* 🔴 (Arno, 28/11/2026, 12h17, point 2) « Copier », la case et « Écrire » : sous l'adresse quand la place manque (téléphone), jamais l'adresse écrasée */
.fsy-ligne-champ{flex-wrap:wrap}
.fsy-ligne-champ input[type="email"]{flex:1 1 14rem}
.fsy-contact-coord{flex-wrap:wrap}
.fsy-contact-coord > .fsy-coord-gauche{flex:1 1 12rem}
.fsy-action{flex:0 0 auto;margin-left:auto;font-size:.82rem;white-space:nowrap}
.fsy-actions-mail{display:inline-flex;align-items:center;gap:6px;flex-wrap:nowrap}
/* (Arno, 28/11/2026, 2A) le recapitulatif « Ce qui change » au-dessus des boutons d'enregistrement */
.fsy-recap{flex:1 1 100%;min-width:0;padding:8px 10px;border:1px solid var(--color-svv-line-strong);border-radius:10px;background:var(--color-svv-field)}
.fsy-recap-titre{margin:0 0 4px;font-weight:800;color:var(--color-svv-ink)}
.fsy-recap-liste{margin:0;padding-left:18px;font-size:.86rem;color:var(--color-svv-ink);overflow-wrap:anywhere;max-height:40vh;overflow:auto}
.fsy-place-vide{display:inline-flex;align-items:center;gap:6px;visibility:hidden;pointer-events:none}
.fsy-ligne-tel{flex-wrap:wrap}
.fsy-ligne-tel input{flex:1 1 10rem;min-width:8rem}
.fsy-bloc--serre{gap:.3rem}
.fsy-champ--manque input{border-color:var(--color-svv-red);box-shadow:0 0 0 1px var(--color-svv-red)}
.fsy-champ--manque > span:first-child{color:var(--color-svv-red)}
.fsy-villes{margin:0;display:flex;flex-wrap:wrap;align-items:center;gap:.35rem}
.fsy-contact-tete{display:flex;align-items:center;justify-content:space-between;gap:.5rem}
.fsy-contact-coord{display:flex;align-items:center;justify-content:space-between;gap:.5rem;font-size:.86rem;padding-left:.2rem;min-height:32px}
.fsy-coord-gauche{min-width:0;overflow-wrap:anywhere}
/* (Arno, 29/11/2026, 18h41, point 3) l en-tete d un contact deplie : le nom (son clic referme), puis « Modifier » petit, a droite, sur la meme ligne */
.fsy-contact-tete{display:flex;align-items:center;gap:8px}
.fsy-contact-tete > .fsy-contact-tete-btn{flex:1 1 auto;min-width:0}
.fsy-modifier-contact{flex:0 0 auto;border:0;background:transparent;color:var(--color-svv-ink);text-decoration:underline;cursor:pointer;padding:4px 6px;min-height:32px;font:inherit;font-size:.86rem}
/* (decision d Arno, 29/11/2026, 17h16, point 3) le contact ouvert : les lignes du composant commun PARTAGENT leurs colonnes (subgrid) — libelle | valeur |
   libelle de la coordonnee | gestes ; les gestes partent du meme bord : « Copier » aligne d une ligne a l autre, meme quand l e-mail porte « Ecrire » en plus */
.fsy-coords-en-lignes{display:grid;grid-template-columns:5.6em minmax(0,1fr) max-content max-content;column-gap:.35em;font-size:.86rem;padding-left:.2rem}
.fsy-coords-en-lignes > .csc-coord{grid-column:1 / -1;grid-template-columns:subgrid;min-height:32px;align-items:center}
.fsy-coords-en-lignes .csc-actions{justify-content:flex-start}
.fsy-coords-en-lignes .csc-actions > .fsy-action{margin-left:0}
@media (max-width: 600px){.fsy-coords-en-lignes{grid-template-columns:5.6em minmax(0,1fr) auto}.fsy-coords-en-lignes .csc-coord--actions .csc-actions{grid-column:2 / -1;justify-content:flex-start;padding-left:0}}
.fsy-contact-ligne{flex:1 1 auto;min-width:0;display:flex;align-items:baseline;justify-content:space-between;gap:.6rem}
.fsy-contact-nom{min-width:0;overflow-wrap:anywhere}
.fsy-contact-titre{margin-left:auto;text-align:right;color:var(--color-svv-muted);font-size:.84rem}
.fsy-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.3rem}
.fsy-liste--serree{gap:.1rem;font-size:.86rem}
.fsy-coord{display:inline-flex;flex-wrap:wrap;gap:.4rem;align-items:baseline}
.fsy-lien-bouton{border:0;background:transparent;color:var(--color-svv-red);font:inherit;font-size:.82rem;text-decoration:underline;cursor:pointer;min-height:32px;padding:0 .2rem}
.fsy-resultat{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.45rem;padding:6px 10px;border-radius:8px;background:var(--color-svv-field)}
.fsy-resultat-nom{display:flex;flex-direction:column;min-width:0}
.fsy-contact-replie,.fsy-contact-tete-btn,.fsy-copros-ligne{width:100%;min-height:40px;display:flex;align-items:center;justify-content:space-between;gap:.5rem;
  padding:6px 10px;border-radius:8px;border:1px solid transparent;background:var(--color-svv-field);color:var(--color-svv-ink);
  font:inherit;font-size:.88rem;text-align:left;cursor:pointer}
.fsy-contact-replie:hover,.fsy-contact-replie:focus-visible,.fsy-contact-tete-btn:hover,.fsy-contact-tete-btn:focus-visible,
button.fsy-copros-ligne:hover,button.fsy-copros-ligne:focus-visible{
  border-color:var(--color-svv-line-strong)}
.fsy-contact-tete-btn{background:transparent;padding:2px 0;min-height:32px}
.fsy-contact-ouvert{display:flex;flex-direction:column;gap:.25rem;padding:6px 10px 8px;border-radius:8px;background:var(--color-svv-field)}
.fsy-fleche{flex:0 0 auto;color:var(--color-svv-muted)}
.fsy-boutons--contact{gap:6px;margin-top:.2rem}
.fsy-pousse-gauche{margin-right:auto}
/* LOT SYNDIC-CONTACT-PARTI — « Ne travaille plus ici » : petit bouton blanc, texte gris fonce. */
.fsy-parti,.fsy-parti:hover{background:var(--color-svv-surface);color:var(--color-svv-gray)}
.fsy-parti-confirmer{display:flex;flex-direction:column;gap:.15rem;font-size:.84rem;margin-top:.2rem}
.fsy-parti-confirmer p{margin:0;overflow-wrap:anywhere}
/* LOT SYNDIC-CONFIRMATION-DEPART-UNE-COPRO-PAR-LIGNE — une copropriete par ligne : puces discretes, en retrait. */
.fsy-parti-copros{margin:.05rem 0 .2rem;padding-left:1.4rem;list-style:disc;overflow-wrap:anywhere}
.fsy-parti-copros li::marker{color:var(--color-svv-muted)}
.fsy-alerte-coord{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.35rem .6rem;padding:6px 10px;
  border-radius:8px;border:1px solid var(--color-svv-orange);background:var(--color-svv-orange-soft);color:var(--color-svv-ink);font-size:.84rem}
.fsy-alerte-coord-boutons{display:flex;gap:6px;margin-left:auto}
/* LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — une ligne par phrase (et par porteur d'une meme coordonnee). */
.fsy-alerte-coord-texte{display:flex;flex-direction:column;gap:.1rem;min-width:0;overflow-wrap:anywhere}
.fsy-doublon-coord{display:flex;flex-direction:column;gap:.1rem;overflow-wrap:anywhere;background:var(--color-svv-orange-soft);color:var(--color-svv-orange)}
.fsy-coord-edit > .fsy-doublon-coord{flex:1 1 100%}
.fsy-coord-cabinet > .fsy-doublon-coord{flex:1 1 100%}
.fsy-choix-ajout{display:flex;flex-direction:column;align-items:center;gap:.3rem}
/* LOT COPRO-CONTACTS-IMMEUBLE — le choix : deux GROS boutons cote a cote (l'un sous l'autre sur un ecran etroit). */
.fsy-choix-ajout-boutons{display:flex;flex-wrap:wrap;justify-content:center;gap:.5rem;width:100%}
.fsy-choix{flex:1 1 13rem;min-height:52px;font-weight:700}
.fsy-sous-titre--immeuble{margin-top:.6rem}
/* LOT COPRO-BOUTON-PLUS-PROPRE — CE QU'IL Y AVAIT : rond de 20 px, bord de 1 px, « + » de police, survol rose pâle.
   Désormais rond de 22 px, bord de 1,5 px, « + » SVG de 10 px ; survol rempli rouge ; anneau au clavier. */
/* Centré sur les CAPITALES du titre, en restant DANS la ligne : un titre en flex enverrait le rond seul à la ligne
   dès que l'adresse est longue. « middle » pose le MILIEU du rond à mi-hauteur des minuscules ; « top » le remonte de
   la demi-différence avec les capitales (repli -.09em pour les navigateurs sans l'unité « cap »). */
.fsy-plus-adresse{display:inline-flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box;width:22px;height:22px;margin-left:8px;padding:0;
  vertical-align:middle;top:-.09em;top:calc(.5ex - .5cap);
  border-radius:50%;border:1.5px solid var(--color-svv-red);background:var(--color-svv-surface);color:var(--color-svv-red);
  cursor:pointer;position:relative;transition:background-color .15s ease,color .15s ease}
.fsy-plus-adresse-icone{display:block;width:10px;height:10px;pointer-events:none}
/* la cible tactile du §15 (au moins 32 px), invisible : la taille affichée ne change pas */
.fsy-plus-adresse::after{content:"";position:absolute;left:50%;top:50%;width:44px;height:44px;transform:translate(-50%,-50%)}
.fsy-plus-adresse:hover{background:var(--color-svv-red);color:var(--color-svv-surface)}
.fsy-plus-adresse:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
/* LOT COPRO-PARCELLE-PROPOSITIONS-IMMEDIATES — le « + » PULSE quand des propositions attendent : un halo rouge
   transparent en SURIMPRESSION (::before, position absolue : rien ne bouge autour), deux pulsations amples (~2,5 fois
   le bouton, 0,8 s chacune), puis une douce et lente toutes les 2 s. Moins d'animations : pas de halo, un « + » rempli. */
@keyframes fsy-pulse-ample{from{transform:scale(1);opacity:.55}to{transform:scale(2.5);opacity:0}}
@keyframes fsy-pulse-douce{0%{transform:scale(1);opacity:0}30%{opacity:.28}100%{transform:scale(1.7);opacity:0}}
.fsy-plus-adresse--pulse::before{content:"";position:absolute;inset:-1.5px;border-radius:50%;pointer-events:none;
  background:color-mix(in srgb, var(--color-svv-red) 45%, transparent);
  animation:fsy-pulse-ample .8s ease-out 0s 2, fsy-pulse-douce 2s ease-in-out 1.6s infinite}
@media (prefers-reduced-motion: reduce){
  .fsy-plus-adresse--pulse::before{animation:none;display:none}
  .fsy-plus-adresse--pulse{background:var(--color-svv-red);color:var(--color-svv-surface)}
  .fsy-plus-adresse{transition:none}}
.fsy-prises-ailleurs{color:var(--color-svv-muted)}
/* LOT COPRO-PARCELLE-ALERTE-UNIQUE-ET-CONFLIT-SYNDICS — le conflit possible : un encadre ORANGE dans le pied. */
.fsy-pastille-ancienne{display:inline-flex;align-items:center;padding:0 6px;border-radius:999px;border:1px solid currentColor;font-size:.78rem;font-weight:700;color:var(--color-svv-muted)}
.fsy-conflit-parcelle{padding:6px 10px;border-radius:8px;border:1px solid var(--color-svv-orange);background:var(--color-svv-orange-soft);color:var(--color-svv-ink)}
.fsy-autres-adresses{margin-left:.35rem;padding:0;border:0;background:transparent;color:var(--color-svv-muted);font:inherit;font-size:.8rem;
  font-weight:400;text-transform:none;letter-spacing:normal;cursor:pointer}
.fsy-autres-adresses:hover,.fsy-autres-adresses:focus-visible{color:var(--color-svv-ink);text-decoration:underline}
.fsy-adresse-copro{display:flex;align-items:center;justify-content:space-between;gap:.4rem}
/* LOT COPRO-ADRESSES-SUGGEREES-PAR-PARCELLE — une adresse deja prise ailleurs : grisee, sans bouton, avec sa raison. */
.fsy-adresse-prise{color:var(--color-svv-muted)}
.fsy-lien-copro{margin:0 0 .2rem}
.fsy-ajout-adresse{display:flex;flex-direction:column;gap:.3rem;margin:.1rem 0 .3rem}
.fsy-ajout-adresse input{flex:1 1 12rem;min-width:0;min-height:36px;padding:5px 9px;border-radius:8px;border:1px solid var(--color-svv-line-strong);
  background:var(--color-svv-field);color:var(--color-svv-ink);font:inherit}
.fsy-ancien{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:.2rem .6rem}
.gst-btn.fsy-detacher{color:var(--color-svv-red)}
/* LOT SYNDIC-CONTACTS-ANTI-DOUBLON — doublon bloquant en rouge, avertissement en orange (paire d'alerte existante). */
.fsy-doublon{flex:1 1 100%;margin:0;font-size:.84rem;color:var(--color-svv-red)}
.fsy-avertissement{font-size:.82rem}
.fsy-confirmer--contact{justify-content:flex-end;margin-top:.2rem}
.fsy-contact-ligne{min-width:0;overflow-wrap:anywhere}
.fsy-point{color:var(--color-svv-muted)}
.fsy-contact-edit{border:1px solid var(--color-svv-line);border-radius:10px;padding:6px 10px 8px;display:flex;flex-direction:column;gap:.45rem;margin:0}
.fsy-contact-edit legend{font-weight:700;font-size:.84rem;padding:0 .3rem}
.fsy-coord-edit{align-items:flex-end}
.fsy-coord-cabinet{align-items:flex-end}
/* 🔴 (Arno, 29/11/2026, 20h59, point 1) une ligne de téléphone comme une ligne d'e-mail (contact, création, coordonnées du cabinet) : une GRILLE
   [Libellé | Valeur | Copier (Écrire pour un mail) | ×], le libellé sur la MÊME ligne que la valeur, mêmes hauteurs ; la colonne des gestes a une largeur
   FIXE (plus large avec « Écrire depuis gestion@ ») : les champs s'alignent d'une ligne à l'autre, même pendant la saisie d'un numéro. CE QU'IL Y AVAIT :
   une rangée souple calée en bas — sur un téléphone, « Copier » et la place d'« Écrire » passaient sous le numéro et le libellé descendait. */
.fsy-coord-edit,.fsy-coord-cabinet{display:grid;grid-template-columns:minmax(0,10rem) minmax(0,1fr) auto;column-gap:.45rem;row-gap:.3rem;align-items:end}
.fsy-coord-edit > .fsy-doublon-coord,.fsy-coord-cabinet > .fsy-doublon-coord{grid-column:1 / -1}
.fsy-coord-edit > label.fsy-champ:first-child,.fsy-coord-cabinet > label.fsy-champ:first-child{grid-column:1;grid-row:1}
.fsy-coord-edit > label.fsy-champ + label.fsy-champ,.fsy-coord-cabinet > label.fsy-champ + label.fsy-champ{grid-column:1;grid-row:2}
.fsy-coord-edit > .fsy-champ--large,.fsy-coord-cabinet > .fsy-champ--large{grid-column:2;grid-row:1}
.fsy-coord-edit > .fsy-mini,.fsy-coord-cabinet > .fsy-mini{grid-column:3;grid-row:1}
.fsy-coord-edit .fsy-ligne-champ,.fsy-coord-cabinet .fsy-ligne-champ,.fsy-coord-cabinet .fsy-ligne-tel{display:grid;grid-template-columns:minmax(0,1fr) var(--fsy-actions-w,8.5rem);gap:.45rem;align-items:center;flex-wrap:nowrap}
.fsy-coord--ecrire{--fsy-actions-w:18.5rem}
.fsy-coord-edit .fsy-ligne-champ input,.fsy-coord-cabinet .fsy-ligne-champ input,.fsy-coord-cabinet .fsy-ligne-tel input{width:100%;min-width:0}
.fsy-coord-edit .fsy-ligne-champ > .fsy-action,.fsy-coord-cabinet .fsy-ligne-champ > .fsy-action,.fsy-coord-cabinet .fsy-ligne-tel > .fsy-action{margin-left:0;justify-self:start}
@media (max-width: 640px){
  /* écran étroit : le libellé AU-DESSUS de la valeur ; « × » à droite de la valeur ; les gestes sous la valeur */
  .fsy-coord-edit,.fsy-coord-cabinet{grid-template-columns:minmax(0,1fr) auto}
  .fsy-coord-edit > label.fsy-champ:first-child,.fsy-coord-cabinet > label.fsy-champ:first-child{grid-column:1 / -1;grid-row:1}
  .fsy-coord-edit > label.fsy-champ + label.fsy-champ,.fsy-coord-cabinet > label.fsy-champ + label.fsy-champ{grid-column:1 / -1;grid-row:2}
  .fsy-coord-edit > .fsy-champ--large,.fsy-coord-cabinet > .fsy-champ--large{grid-column:1;grid-row:2}
  /* « × » en face du CHAMP (pas en bas de la cellule, sous « Copier ») : décalé de la hauteur de l'étiquette « Téléphone » / « E-mail » */
  .fsy-coord-edit > .fsy-mini,.fsy-coord-cabinet > .fsy-mini{grid-column:2;grid-row:2;align-self:start;margin-top:21px}
  .fsy-coord-edit:has(> label.fsy-champ + label.fsy-champ) > .fsy-champ--large,.fsy-coord-cabinet:has(> label.fsy-champ + label.fsy-champ) > .fsy-champ--large{grid-row:3}
  .fsy-coord-edit:has(> label.fsy-champ + label.fsy-champ) > .fsy-mini,.fsy-coord-cabinet:has(> label.fsy-champ + label.fsy-champ) > .fsy-mini{grid-row:3}
  .fsy-coord-edit .fsy-ligne-champ,.fsy-coord-cabinet .fsy-ligne-champ,.fsy-coord-cabinet .fsy-ligne-tel{grid-template-columns:minmax(0,1fr)}
}
.fsy-ligne-ajouts{display:flex;flex-wrap:wrap;gap:.4rem;align-items:center}
/* (Arno, 29/11/2026, point 3) le bouton de la note, toujours la ; rempli : desactive, avec « note remplie » a cote */
.fsy-note-remplie{display:inline-flex;align-items:center;gap:.4rem}
.fsy-epuree .fsy-ligne-ajouts .fsy-note-remplie{display:flex;flex-direction:column;align-items:stretch;gap:2px}
.fsy-epuree .fsy-ligne-ajouts .fsy-note-remplie .fsy-discret{text-align:center;font-size:.75rem}
/* (Arno, 30/11/2026, 22h53) note remplie : le bouton de l enveloppe a la hauteur et la largeur des deux autres (avant : 34 px, sa propre largeur) */
.fsy-epuree .fsy-ligne-ajouts > .fsy-note-remplie{min-width:0}
.fsy-epuree .fsy-ligne-ajouts > .fsy-note-remplie > .gst-btn{width:100%;margin:0;height:var(--fsy-h);min-height:var(--fsy-h)}
.fsy-pousse{margin-left:auto}
.fsy-copro{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.45rem;padding:5px 10px;border-radius:8px;background:var(--color-svv-field)}
.fsy-copros-ligne{margin-top:.35rem}
/* LOT SYNDIC-BLOC-PORTEFEUILLE — les lots du portefeuille : une adresse en tete de groupe.
   LOT SYNDIC-LOTS-DEUX-LIGNES-ET-PASTILLE — chaque lot sur DEUX lignes (le lot, puis ses proprietaires dessous, a
   gauche, petit et gris) ; passage a la ligne naturel, jamais de troncature, jamais de colonne de droite. */
.fsy-lots{display:flex;flex-direction:column;gap:.6rem}
/* LOT SYNDIC-NOTE-PAR-BIEN-ET-GROUPES-COPROS — une copropriete = un sous-cadre blanc, borde, arrondi. */
.fsy-lots-groupe{display:flex;flex-direction:column;gap:.3rem;padding:6px 10px 8px;border:1px solid var(--color-svv-line);border-radius:10px;
  background:var(--color-svv-surface)}
.fsy-lots-tete{display:flex;flex-wrap:wrap;align-items:baseline;gap:.4rem;padding-bottom:.3rem;border-bottom:1px solid var(--color-svv-line)}
.fsy-lots-adresse{font-size:.88rem;font-weight:700;color:var(--color-svv-ink);min-width:0;overflow-wrap:anywhere}
.fsy-lots-nombre{margin-left:auto;font-size:.8rem;color:var(--color-svv-muted);white-space:nowrap}
.fsy-pastille{padding:0 .45rem;border-radius:999px;background:var(--color-svv-field);border:1px solid var(--color-svv-line);
  font-size:.72rem;color:var(--color-svv-muted);white-space:nowrap}
.fsy-note-cabinet{margin:0;padding:6px 9px;border-radius:8px;background:var(--color-svv-field);color:var(--color-svv-ink);
  font-size:.92rem;white-space:pre-wrap}
.fsy-lot{display:flex;flex-direction:column;align-items:flex-start;gap:.05rem;min-width:0}
.fsy-lot + .fsy-lot{margin-top:.3rem}
.fsy-lot-ligne1{min-width:0;max-width:100%;overflow-wrap:anywhere}
.fsy-lot-proprios{min-width:0;max-width:100%;overflow-wrap:anywhere;white-space:normal;text-align:left;font-size:.8rem;color:var(--color-svv-muted)}
.fsy-pastille-attente{display:inline-block;padding:0 .45rem;border-radius:999px;background:var(--color-svv-orange-soft);
  color:var(--color-svv-orange);border:1px solid var(--color-svv-orange);font-size:.72rem;font-weight:600;white-space:nowrap;cursor:help}
/* LOT SYNDIC-MODALE-DEUX-BLOCS — deux cadres arrondis, un fond à peine différent de la modale, un espace net entre eux. */
.fsy-deux-blocs{gap:1rem}
.fsy-cadre{display:flex;flex-direction:column;gap:.45rem;padding:10px 12px 12px;border:1px solid var(--color-svv-line);border-radius:12px;
  background:color-mix(in srgb, var(--color-svv-field) 45%, var(--color-svv-surface))}
.fsy-cadre-titre{margin:0 0 .1rem}
/* LOT SYNDIC-BLOC-AJOUT-CONTACT — le titre du bloc d'ajout et son « × Fermer » sur une ligne ; deux sous-cadres. */
.fsy-cadre-tete{display:flex;align-items:baseline;justify-content:space-between;gap:.5rem}
.fsy-fermer-ajout{flex:0 0 auto;color:var(--color-svv-muted);text-decoration:none}
.fsy-sous-cadre{display:flex;flex-direction:column;gap:.35rem;padding:8px 10px;border-radius:10px;border:1px solid var(--color-svv-line);
  background:var(--color-svv-surface)}
.fsy-sous-cadre > .fsy-catalogue{border:0;padding:0}
.fsy-sous-cadre > .fsy-contact-edit{border:0;padding:0}
.fsy-sous-cadre > .fsy-contact-edit > legend{padding:0;margin-bottom:.2rem;font-size:.82rem;font-weight:700}
.fsy-copros-ligne--vide{cursor:default}
.fsy-copro-tete{flex:1 1 16rem;min-width:0;min-height:40px;display:flex;align-items:center;justify-content:space-between;gap:.5rem;
  border:0;background:transparent;color:var(--color-svv-ink);font:inherit;text-align:left;cursor:pointer;padding:0}
.fsy-copro-contacts{flex:1 1 100%;display:flex;flex-direction:column;gap:.3rem;padding:.3rem 0 .2rem;border-top:1px solid var(--color-svv-line)}
.fsy-affecter{display:flex;flex-direction:column;gap:.25rem}
.fsy-case{display:flex;align-items:center;gap:.45rem;min-height:32px;font-size:.88rem;cursor:pointer}
.fsy-case input{width:18px;height:18px}
.fsy-suivis{margin:.1rem 0 0;font-size:.86rem;padding-left:.2rem}
.fsy-suivis-edit{border:1px dashed var(--color-svv-line);border-radius:8px;padding:4px 10px 6px;margin:0;display:flex;flex-direction:column;gap:.1rem}
.fsy-suivis-edit legend{font-size:.78rem;color:var(--color-svv-muted);padding:0 .3rem}
.fsy-catalogue{display:flex;flex-direction:column;gap:.35rem;padding:6px 10px 8px;border:1px solid var(--color-svv-line);border-radius:10px}
.fsy-catalogue-titre{margin:0;font-size:.86rem;font-weight:700}
.fsy-catalogue-recherche{display:block;width:100%;box-sizing:border-box;min-height:36px;padding:4px 9px;border-radius:8px;
  border:1px solid var(--color-svv-line-strong);background:var(--color-svv-field);color:var(--color-svv-ink);font:inherit;font-size:.88rem}
/* 5 TUILES AU PLUS (40 px chacune + 4 intervalles de .3rem) ; au-delà, la LISTE défile, pas la fiche. */
.fsy-catalogue-liste{display:flex;flex-direction:column;gap:.3rem;max-height:calc(5 * 40px + 4 * .3rem);overflow-y:auto;overscroll-behavior:contain}
.fsy-catalogue-liste > .fsy-contact-replie{flex:0 0 40px;min-height:40px;max-height:40px}
/* LOT SYNDIC-CATALOGUE-TUILES-ROSES — les tuiles du CATALOGUE (« a ajouter ») sur le rose des boutons syndic, a faible
   opacite (le jeton --color-svv-syndic-texte a sa variante Sombre : le texte --color-svv-ink reste contraste) ; un peu
   plus fonce au survol. Les tuiles deja rattachees restent grises. */
.fsy-catalogue-liste .fsy-tuile-catalogue{background:color-mix(in srgb, var(--color-svv-syndic-texte) 10%, transparent)}
/* LOT SYNDIC-CONTACT-ARRIVEE-ROSE-ET-COPROS-REPLIEES — un contact ARRIVE dans « Contacts de cette copropriete » : le
   rose des tuiles du catalogue (meme jeton, 10 %), puis le gris normal en 3 s, en douceur. Le theme Sombre suit par
   les jetons. Moins d'animations : aucun fondu, le rose tient jusqu'au retrait de la classe (3 s), puis le gris. */
@keyframes fsy-arrivee{
  from{background-color:color-mix(in srgb, var(--color-svv-syndic-texte) 10%, transparent)}
  to{background-color:var(--color-svv-field)}}
.fsy-contact-replie.fsy-arrivee,.fsy-contact-ouvert.fsy-arrivee{animation:fsy-arrivee 3s ease-out forwards}
@media (prefers-reduced-motion: reduce){
  .fsy-contact-replie.fsy-arrivee,.fsy-contact-ouvert.fsy-arrivee{animation:none;
    background-color:color-mix(in srgb, var(--color-svv-syndic-texte) 10%, transparent)}}
/* LOT SYNDIC-CONTACT-ARRIVEE-ROSE-ET-COPROS-REPLIEES — « Copropriétes suivies (N) » : une petite ligne depliable. */
.fsy-suivis-repli{display:flex;flex-direction:column;gap:.1rem;padding-left:.2rem}
.fsy-suivis-tete{position:relative;display:inline-flex;align-items:center;gap:.35rem;align-self:flex-start;min-height:32px;padding:0;border:0;
  background:transparent;color:var(--color-svv-muted);font:inherit;font-size:.86rem;cursor:pointer;text-align:left}
.fsy-suivis-tete:hover,.fsy-suivis-tete:focus-visible{color:var(--color-svv-ink);text-decoration:underline}
/* la cible tactile du §15 : 44 px qu'on touche, 32 px qu'on voit (comme les pilules). */
.fsy-suivis-tete::after{content:"";position:absolute;left:0;right:0;top:50%;height:44px;transform:translateY(-50%)}
/* LOT SYNDIC-CONTACT-VALIDATION-SIMPLE-ET-IMMEUBLES-SUIVIS — le contenu deplie sur FOND BLANC, dans un petit cadre
   arrondi a bord fin, en retrait : il se detache nettement des tuiles grises autour (lecture et modification). */
.fsy-suivis-liste{list-style:none;margin:.15rem 0 .1rem .6rem;padding:5px 9px;display:flex;flex-direction:column;gap:.15rem;
  font-size:.86rem;overflow-wrap:anywhere;background:var(--color-svv-surface);border:1px solid var(--color-svv-line);border-radius:8px}
.fsy-catalogue-liste .fsy-tuile-catalogue:hover{background:color-mix(in srgb, var(--color-svv-syndic-texte) 16%, transparent)}
.fsy-copro-adresse{display:flex;flex-direction:column;min-width:0;font-size:.9rem}
.fsy-confirmer{display:flex;flex-wrap:wrap;align-items:center;gap:.35rem;font-size:.84rem}
.fsy-proposition{width:100%;min-height:40px;display:flex;flex-direction:column;align-items:flex-start;gap:.05rem;text-align:left;
  border:1px solid var(--color-svv-line);border-radius:8px;background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;padding:5px 10px;cursor:pointer}
.fsy-proposition:hover,.fsy-proposition:focus-visible{border-color:var(--color-svv-line-strong);background:var(--color-svv-field)}
.fsy-proposition-adresse{font-size:.9rem}
/* (Arno, 30/11/2026, 22h53) « les 3 boutons sont mal disposés » : plus d alignement en haut DANS la ligne des ajouts (la grille de la fenetre epuree
   les dispose) ; ailleurs, comme avant */
.fsy-ajout:not(.fsy-ligne-ajouts .fsy-ajout){align-self:flex-start}
.fsy-ajout-centre{display:flex;justify-content:center}
.fsy-biens summary,.fsy-historique summary{cursor:pointer;font-size:.84rem;font-weight:700;color:var(--color-svv-muted);min-height:28px}
.fsy-historique ul{margin:.25rem 0 0;padding-left:1.1rem;font-size:.84rem}
.fsy-trace{margin:0}
.fsy-supprimer-lien{align-self:flex-start;color:var(--color-svv-muted)}
/* LOT SYNDIC-BOUTONS-DETACHER-ET-FERMETURE — l'encadre d'alerte de la fermeture : le triangle a gauche, le texte a droite. */
.fsy-fermeture{display:grid;grid-template-columns:96px minmax(0,1fr);align-items:start;column-gap:1.1rem;row-gap:1rem;padding:16px 18px;border-radius:12px;border:1px solid var(--color-svv-red);background:var(--color-svv-red-soft);color:var(--color-svv-ink);font-size:.88rem}
.fsy-fermeture p{margin:0}
.fsy-fermeture-texte{display:flex;flex-direction:column;gap:.7rem;min-width:0}
.fsy-fermeture-entete{display:flex;flex-direction:column;gap:1.3em}
.fsy-fermeture-titre{font-weight:600;font-size:.95rem;line-height:1.3}
.fsy-fermeture-syndic{font-weight:700;font-size:1.2rem;line-height:1.25;overflow-wrap:anywhere}
.fsy-fermeture-partie{display:flex;flex-direction:column;gap:.35rem}
.fsy-fermeture-sous-titre{font-variant-caps:all-small-caps;letter-spacing:.06em;font-weight:600;font-size:.95rem;color:var(--color-svv-muted)}
.fsy-fermeture-liste{margin:0;padding-left:1.1rem;list-style:disc;line-height:1.5;max-height:calc(6 * 1.5em);overflow-y:auto;overscroll-behavior:contain}
.fsy-fermeture-liste li::marker{color:var(--color-svv-muted)}
.fsy-fermeture-gris,.fsy-fermeture-vide{color:var(--color-svv-muted)}
.fsy-fermeture-vide{font-style:italic}
.fsy-fermeture-boutons{grid-column:1 / -1}
.fsy-triangle{width:96px;height:96px}
@media (max-width:420px){.fsy-fermeture{grid-template-columns:minmax(0,1fr)}}
.fsy-triangle-fond{fill:#f5c400;stroke:var(--color-svv-ink);stroke-width:1.5}
.fsy-triangle-signe{fill:var(--color-svv-red)}
/* LOT SYNDIC-RETIRER-DE-LA-RESIDENCE — le GROS bouton : pleine largeur, fond blanc, bord et texte rouge de la marque. */
.fsy-retrait{width:100%;min-height:52px;padding:10px 14px;border-radius:10px;border:2px solid var(--color-svv-red);
  background:var(--color-svv-surface);color:var(--color-svv-red);font:inherit;font-size:.95rem;font-weight:700;cursor:pointer;text-align:center}
.fsy-retrait:hover:not(:disabled),.fsy-retrait:not(:disabled):focus-visible{background:var(--color-svv-red-soft)}
.fsy-retrait:not(:disabled):focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.fsy-retrait-confirmer{display:flex;flex-direction:column;gap:.3rem;padding:10px 12px;border-radius:10px;
  border:2px solid var(--color-svv-red);background:var(--color-svv-surface);font-size:.9rem}
.fsy-retrait-confirmer p{margin:0;overflow-wrap:anywhere}
.fsy-boutons{display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:8px}
.fsy-question{margin-right:auto;font-weight:700;font-size:.9rem}
.fsy-pied-alerte{font-size:.84rem}
@media (max-width:640px){
  .fsy-voile{padding:0}
  .fsy{width:100%;max-height:none;height:100%;border-radius:0}
  .fsy-champ input,.fsy-champ select,.fsy-champ textarea{font-size:16px;--svv-champ-taille:16px;min-height:44px}
  .fsy-boutons .gst-btn{flex:1 1 auto;min-height:44px}
  .fsy-mini{min-width:44px;min-height:44px}
  .fsy-catalogue-recherche{font-size:16px;--svv-champ-taille:16px;min-height:44px}
}
/* (Arno, 28/11/2026, 15h03) LA FENETRE EPUREE (ouverte depuis la fiche syndic de la Location) : une grille reguliere et symetrique.
   Chaque telephone / e-mail sur UNE ligne : Libelle | Valeur | x, memes colonnes d'une ligne a l'autre, champs a la meme hauteur ;
   les ajouts alignes et de meme taille ; adresse : rue pleine largeur, puis code postal + ville ; contacts : la meme grille ;
   des espacements identiques entre les sections. A 390 px : le libelle au-dessus de la valeur, le x a droite. */
.fsy-epuree{--fsy-h:40px;--fsy-col-libelle:12rem;--fsy-ecart:12px}
.fsy-epuree .fsy-champ input,.fsy-epuree .fsy-champ select{height:var(--fsy-h);min-height:var(--fsy-h);box-sizing:border-box;width:100%}
.fsy-epuree .fsy-cadre{gap:var(--fsy-ecart)}
.fsy-epuree .fsy-cadre > .fsy-champ,.fsy-epuree .fsy-cadre > .fsy-bloc,.fsy-epuree .fsy-cadre > .fsy-duo,.fsy-epuree .fsy-cabinet{margin:0}
.fsy-epuree .fsy-lien-adresse{min-height:28px}
.fsy-epuree .fsy-cabinet{display:grid;row-gap:var(--fsy-ecart)}
.fsy-epuree .fsy-coord-cabinet,.fsy-epuree .fsy-coord-edit{display:grid;grid-template-columns:minmax(0,var(--fsy-col-libelle)) minmax(0,1fr) var(--fsy-h);
  column-gap:10px;row-gap:6px;align-items:end;margin:0}
.fsy-epuree .fsy-coord-cabinet > label.fsy-champ:first-child,.fsy-epuree .fsy-coord-edit > label.fsy-champ:first-child{grid-column:1;grid-row:1}
.fsy-epuree .fsy-coord-cabinet > label.fsy-champ + label.fsy-champ,.fsy-epuree .fsy-coord-edit > label.fsy-champ + label.fsy-champ{grid-column:1;grid-row:2}
.fsy-epuree .fsy-coord-cabinet > .fsy-champ--large,.fsy-epuree .fsy-coord-edit > .fsy-champ--large{grid-column:2;grid-row:1}
.fsy-epuree .fsy-coord-cabinet > .fsy-mini,.fsy-epuree .fsy-coord-edit > .fsy-mini{grid-column:3;grid-row:1;width:var(--fsy-h);height:var(--fsy-h);min-width:0;min-height:0;align-self:end}
.fsy-epuree .fsy-coord-cabinet > .fsy-doublon-coord,.fsy-epuree .fsy-coord-edit > .fsy-doublon-coord{grid-column:1 / -1}
.fsy-epuree .fsy-ligne-tel,.fsy-epuree .fsy-ligne-champ{display:block}
.fsy-epuree .fsy-ligne-tel input,.fsy-epuree .fsy-ligne-champ input{width:100%}
.fsy-epuree .fsy-ligne-ajouts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;align-items:stretch}
.fsy-epuree .fsy-ligne-ajouts > .gst-btn{width:100%;margin:0;height:var(--fsy-h);min-height:var(--fsy-h);align-self:stretch}
.fsy-epuree .fsy-contact-edit .fsy-ligne-ajouts{grid-template-columns:repeat(2,minmax(0,1fr))}
/* 🔴 (Arno, 29/11/2026, 14h16, point 1) TOUTES les confirmations en ligne de cette fenetre (« Retirer ? Le lien passe en historique. », Oui / Non d un
   contact, « Abandonner les modifications ? »…) : la question sur sa ligne, puis les boutons qui se partagent TOUTE la largeur, a la hauteur des
   boutons « + Affecter un contact » / « Creer un nouveau contact » */
.fsy-epuree .fsy-confirmer{display:flex;flex-wrap:wrap;align-items:stretch;gap:10px}
.fsy-epuree .fsy-confirmer > :not(button){flex:1 1 100%;min-width:0}
.fsy-epuree .fsy-confirmer > button{flex:1 1 0;min-width:0;width:100%;margin:0;height:var(--fsy-h);min-height:var(--fsy-h)}
.fsy-epuree .fsy-copro > .fsy-confirmer{flex:1 1 100%}
/* (meme point) sous une copropriete, « + Affecter un contact » / « Creer un nouveau contact » : deux boutons, deux colonnes — toute la largeur, sans
   la troisieme colonne vide de la ligne des ajouts (prevue pour « + telephone / + e-mail / + note ») */
.fsy-epuree .fsy-copro-contacts .fsy-ligne-ajouts{grid-template-columns:repeat(2,minmax(0,1fr))}
.fsy-epuree .fsy-duo:has(> .fsy-champ--cp){display:grid;grid-template-columns:minmax(0,var(--fsy-col-libelle)) minmax(0,1fr);gap:10px}
.fsy-epuree .fsy-contact-edit{display:grid;row-gap:var(--fsy-ecart)}
.fsy-epuree .fsy-contact-edit > .fsy-duo{display:grid;grid-template-columns:minmax(0,var(--fsy-col-libelle)) minmax(0,1fr);gap:10px;margin:0;align-items:end}
.fsy-epuree .fsy-contact-edit > .fsy-duo.fsy-duo--civilite{grid-template-columns:minmax(0,var(--fsy-col-libelle)) minmax(0,1fr) minmax(0,1fr)}
.fsy-epuree .fsy-contact-edit > .fsy-duo.fsy-coord-edit{grid-template-columns:minmax(0,var(--fsy-col-libelle)) minmax(0,1fr) var(--fsy-h)}
.fsy-epuree .fsy-civilites{display:flex;gap:6px;min-height:var(--fsy-h);align-items:center}
@media (max-width:640px){
  .fsy-epuree{--fsy-h:44px}
  /* (Arno, 30/11/2026, 22h53) au telephone : « + telephone », « + e-mail », « + note » les uns sous les autres, chacun sur toute la largeur */
  .fsy-epuree .fsy-ligne-ajouts,.fsy-epuree .fsy-contact-edit .fsy-ligne-ajouts{grid-template-columns:minmax(0,1fr)}
  .fsy-epuree .fsy-lien-adresse{min-height:44px}
  .fsy-epuree .fsy-contact-edit > .fsy-duo{grid-template-columns:repeat(2,minmax(0,1fr))}
  .fsy-epuree .fsy-coord-cabinet,.fsy-epuree .fsy-coord-edit,.fsy-epuree .fsy-contact-edit > .fsy-duo.fsy-coord-edit{grid-template-columns:minmax(0,1fr) var(--fsy-h)}
  .fsy-epuree .fsy-coord-cabinet > label.fsy-champ:first-child,.fsy-epuree .fsy-coord-edit > label.fsy-champ:first-child{grid-column:1 / -1;grid-row:1}
  .fsy-epuree .fsy-coord-cabinet > label.fsy-champ + label.fsy-champ,.fsy-epuree .fsy-coord-edit > label.fsy-champ + label.fsy-champ{grid-column:1 / -1;grid-row:2}
  .fsy-epuree .fsy-coord-cabinet > .fsy-champ--large,.fsy-epuree .fsy-coord-edit > .fsy-champ--large{grid-column:1;grid-row:2}
  .fsy-epuree .fsy-coord-cabinet > .fsy-mini,.fsy-epuree .fsy-coord-edit > .fsy-mini{grid-column:2;grid-row:2}
  .fsy-epuree .fsy-coord-cabinet:has(> label.fsy-champ + label.fsy-champ) > .fsy-champ--large,.fsy-epuree .fsy-coord-edit:has(> label.fsy-champ + label.fsy-champ) > .fsy-champ--large{grid-row:3}
  .fsy-epuree .fsy-coord-cabinet:has(> label.fsy-champ + label.fsy-champ) > .fsy-mini,.fsy-epuree .fsy-coord-edit:has(> label.fsy-champ + label.fsy-champ) > .fsy-mini{grid-row:3}
  .fsy-epuree .fsy-contact-edit > .fsy-duo.fsy-duo--civilite{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
  .fsy-epuree .fsy-contact-edit > .fsy-duo.fsy-duo--civilite > .fsy-champ--civilite{grid-column:1 / -1}
}
`;

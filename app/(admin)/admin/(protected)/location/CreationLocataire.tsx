'use client';

import { resumeAbreges, SEPARATEUR_BIEN } from '../../../../lib/location/abregeBien';
import { PastilleBloc } from '../_composants/PastilleBloc'; // 🔴 (Arno, 29/11/2026, décision (a)) le rond gris « loc-num » devient la pastille partagée
import { ListeChoix } from './ListeChoix';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { CSS_LOCATION_CREATION, CSS_LOCATION_ECRANS, EnTeteLocation, EtatLecture, envoyer, journaliserEchecPage, liste, useLecture } from './commun';
// 🔴🔴 (Arno, 17/12/2026, 2e lot) une clé par clic pour « Enregistrer » / « Confirmer » (le mail du mandat après le premier locataire) et sa reprise
import { envoyerGesteMail, LignesGesteReprise, useGesteAvecReprise } from './GesteAvecReprise';
import { LigneManques } from './LigneManques';
import { etageFr } from '../../../../lib/location/sortieLocataires';
import { CSS_CARTES } from '../gestion/CartesPersonnes';
import { CSS_CHAMP_ADRESSE } from '../gestion/ChampAdresseBan';
import { nomDeCarte, SaisieCartes, type EtatCartes } from './SaisieCartes';
import { BlocConditionsEntree, CSS_CONDITIONS } from './ConditionsEntree';
import { aujourdhuiParis, BlocSuiviCommercial, CSS_SUIVI_COMMERCIAL, motifSuivi, posterSuivi, SUIVI_VIDE, useParametresSuivi, type SaisieSuivi } from './SuiviCommercial';
/* 🔴 Arno (10/11/2026, lot DOUBLON-RENVOI-ADHOC, A) — le mois compté d'une nouvelle location = le mois de la date d'entrée. */
import { alerteMoisCompte, dateSignatureProposee } from '../../../../lib/location/moisCompte';
/* 🔴 Arno (10/11/2026, B) — une ligne importée sans bail existe peut-être déjà pour cette location : la question, jamais une seconde ligne en silence. */
import {
  LIBELLE_NOUVELLE, LIBELLE_RELIER, PRECISION_RELIER, questionLigneImportee, type ChoixLigneImportee, type LigneImporteeProposee,
} from '../../../../lib/location/suivi/ligneImportee';
import { BlocEntretien, CSS_ENTRETIEN, ENTRETIEN_VIDE, versEnvoiEntretien, versSaisieEntretien, type SaisieEntretien } from './EntretienBien';
import { CONDITIONS_VIDES, manquesConditions, montantSaisi, versEnvoiConditions, type SaisieConditions } from '../../../../lib/location/conditionsEntree';
import { familleDeCategorie, manquesEntretien, type ChargesCopro } from '../../../../lib/location/bienComplet';
import { chargesDesLots, choixSelonFiche, signalCharges } from '../../../../lib/location/chargesDesLots';
import { typeDeBienDesLots } from '../../../../lib/location/suivi/suivi';
import type { FicheBienLocation } from '../../../../lib/location/locationRepo';
import { estGarant, QUALITE_GARANT } from '../../../../lib/location/cartesLocation';
import { MOTIF_MONTANT_SAISI, montantHonorairesSaisi, type CalculHonoraires } from '../../../../lib/location/honorairesProprietaire';
import { EnvoiAdhocMonga } from './EnvoiAdhocMonga';
import { ModaleIssue } from './ModaleIssue';
import { BlocsEnvois, InfoDestinataires } from './ConfirmationEnvois';
import { mailInterneSortie, TITRE_ENREGISTRE, type MailParti } from '../../../../lib/location/confirmationEnvois';
import { ModaleCaracteristiquesBien } from './ModaleCaracteristiquesBien';
import { explicationEchec, type CauseEchec } from '../../../../lib/location/issueEnregistrement';
// 🔴 Arno (26/10/2026, 430) — le locataire EN PLACE à la prise en gestion (bien « rentré occupé »).
import { activiteEnPlace, dateFr, MENTION_EN_PLACE, type RentreOccupeDuBien, honorairesDeLocationSaisis, TITRE_EN_PLACE_AVEC_HONORAIRES, LIBELLE_LOCATION_AGENCE,
  LIBELLE_EN_PLACE_SANS_HONORAIRES, notesEnPlaceAvecHonoraires, NOTE_CHOIX_LOCATION_AGENCE, NOTE_CHOIX_SANS_HONORAIRES } from '../../../../lib/location/rentreOccupe';

/** Une ligne de lot, telle que la route `lotsBail` la rend (le module `regroupement`). */
interface LotLu { id: number; role: 'logement' | 'annexe'; libelle: string; type: string | null; etage: string | null; numeroLot: string | null;
  porte: string | null; place: boolean; occupants: number[]; noms: string[]; categorie?: string | null; chargesCopro?: ChargesCopro | null }

/**
 * Arno (19/10/2026) — « LOTS LOUÉS » : une ligne par lot du bien choisi (le logement et chaque annexe), avec type, étage,
 * n° de lot, n° de porte ou de place et son état écrit en toutes lettres. Tous les lots LIBRES sont cochés d'office ; un
 * lot loué à quelqu'un d'autre est affiché, non cochable, « loué à X ». Au moins un lot doit être coché.
 */
export function LotsLoues({ lotId, coches, onCoches, onLots }: { lotId: number; coches: number[] | null; onCoches: (c: number[]) => void;
  /** Arno (24/10/2026) — les lots lus, pour l'hôte (le « Type de bien » du suivi commercial suit les lots loués). */
  onLots?: (lots: LotLu[]) => void }) {
  const lu = useLecture<{ lots: LotLu[]; sorte: string; origineLibelle: string }>(`lotsBail=${lotId}`);
  const lots = useMemo(() => (lu.etat.etat === 'ok' && Array.isArray(lu.etat.data.lots) ? lu.etat.data.lots : []), [lu.etat]);
  // Seulement une fois les lots LUS : pendant la lecture, l'état est recréé à chaque rendu (une liste vide signalée en boucle).
  const lus = lu.etat.etat === 'ok';
  useEffect(() => { if (lus) onLots?.(lots); }, [lus, lots, onLots]);
  // Tous les lots libres cochés par défaut, à la première lecture.
  useEffect(() => { if (coches === null && lots.length > 0) onCoches(lots.filter((l) => l.occupants.length === 0).map((l) => l.id)); }, [coches, lots, onCoches]);
  if (lu.etat.etat !== 'ok') return <EtatLecture etat={lu.etat} />;
  const cases = coches ?? [];
  return (
    <fieldset className="loc-lots-loues" data-lots-loues>
      <legend>Lots loués</legend>
      <ul>
        {lots.map((l) => {
          const libre = l.occupants.length === 0;
          const details = [l.type, etageFr(l.etage), l.numeroLot ? `lot n° ${l.numeroLot}` : null, l.porte ? `${l.place ? 'place' : 'porte'} n° ${l.porte}` : null]
            .filter((x) => x !== null && x !== '').join(' · ');
          return (
            <li key={l.id} data-lot={l.id} data-role={l.role}>
              <label className={`loc-lot${libre ? '' : ' loc-lot--pris'}`}>
                <input type="checkbox" checked={libre && cases.includes(l.id)} disabled={!libre}
                  onChange={() => onCoches(cases.includes(l.id) ? cases.filter((x) => x !== l.id) : [...cases, l.id])} data-coche-lot={l.id} />
                <span className="loc-lot-textes">
                  <strong>{l.libelle.charAt(0).toUpperCase() + l.libelle.slice(1)}</strong>
                  {details !== '' && <span className="loc-muet">{details}</span>}
                  <span className={libre ? 'loc-lot-etat' : 'loc-lot-etat loc-lot-etat--pris'} data-etat-lot>{libre ? 'libre' : `loué à ${l.noms.join(', ')}`}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {cases.length === 0 && lots.length > 0 && <p className="cp-refus" role="status" data-aucun-lot>Cochez au moins un lot loué.</p>}
    </fieldset>
  );
}

/**
 * ══ 🔴🔴 TUILE LOCATION — « NOUVEAU LOCATAIRE » (/admin/location/nouveau-locataire), refonte du 17/10/2026 ═══════════
 * « Création d'un locataire rattaché à un bien (dédoublonnage dès la saisie comme pour le propriétaire). » Un téléphone ou
 * un e-mail déjà connu est SIGNALÉ ; « Utiliser cette fiche » rattache le locataire existant au bien — jamais de fusion.
 * Le bien se choisit parmi ceux du PORTEFEUILLE (en gestion, non sortis).
 *
 * ══ CLIENTS ET CONTACTS (Arno, 17/10/2026) ═════════════════════════════════════════════════════════════════════════════
 * Même principe que le propriétaire : « + Ajouter… » → « Locataire (client) » (un ou plusieurs : colocation, couple) ou
 * « Contact du locataire » (garant, conjoint, employeur…). Au moins UN locataire ; les contacts sont rangés sur le bien,
 * côté locataire, comme « Contact du locataire » de la Gestion. Obligatoires allégés pour un locataire : le nom, un
 * téléphone ou un e-mail.
 *
 * ⚠️ PAS DE <form> AUTOUR DES CARTES (correctif du 19/10/2026). Chaque carte (`FormulaireCarte`) est elle-même un <form> ;
 * un <form> dans un <form> est du HTML invalide : le navigateur jette le formulaire intérieur à la lecture de la page
 * serveur, et React tombe en erreur d'hydratation. Le formulaire de la PAGE reste, mais VIDE, et se relie par l'attribut
 * HTML `form` au bouton « Enregistrer » et aux champs de la page : la touche Entrée et le bouton font exactement ce
 * qu'ils faisaient.
 *
 * ══ BLOC 3 « CONDITIONS D'ENTRÉE » (Arno, 20/10/2026) ═══════════════════════════════════════════════════════════════════
 * La fiche papier « Nouveau dossier » : dépôt de garantie, prélèvement, garanties, entretien à prévoir, honoraires, sommes
 * dues, mode de règlement, commentaires (`ConditionsEntree.tsx`). Les choix sont OBLIGATOIRES (« Reste à renseigner »,
 * « Enregistrer » bloqué) ; montants et commentaire non. Enregistrées sur le BAIL créé (migration 391). L'ENTRETIEN À
 * PRÉVOIR est la donnée DU BIEN (même composant, même donnée que « Nouveau bien ») : pré-rempli depuis le bien, posé sur
 * lui ; un parking ou une cave n'en a pas. Sans la migration 391, le bloc le dit et le locataire se crée comme avant.
 */
/**
 * 🔴 Arno (26/10/2026, 430) — `bienInitial` + `enPlace` : ouvert dans la foulée de « Nouveau bien » (« loué au moment de la prise en
 * gestion ? » Oui). Le MÊME formulaire, rien de retiré : le bien est choisi d'office, la date d'entrée est la date RÉELLE du bail du
 * locataire en place (ex. 2014), et le suivi commercial est celui du MANDAT DE GESTION (« Mandat de gestion seul », daté du mandat,
 * sans honoraire de location : ni « Baux signés », ni CA). Le bail créé est marqué « locataire en place à la prise en gestion ».
 * Absents : l'écran de toujours.
 */
export function CreationLocataire({ bienInitial = null, enPlace = false }: { bienInitial?: number | null; enPlace?: boolean }) {
  const [etat, setEtat] = useState<EtatCartes>({ clients: [], contacts: [], existants: [], ouvertes: 1 });
  const [filtreBien, setFiltreBien] = useState('');
  const [terme, setTerme] = useState('');
  const [bien, setBien] = useState<{ id: number; titre: string; enGestion?: boolean } | null>(null);
  const occupeLu = useLecture<RentreOccupeDuBien | null>(enPlace && bienInitial !== null ? `rentreOccupe=${bienInitial}` : null);
  const occupe = occupeLu.etat.etat === 'ok' && occupeLu.etat.data !== null && occupeLu.etat.data.entreOccupe === true ? occupeLu.etat.data : null;
  // Le bien choisi d'office, UNE fois, dès la réponse lue (mise à jour pendant le rendu, gardée : pas d'effet en cascade).
  const [bienPose, setBienPose] = useState(false);
  if (!bienPose && occupe !== null) {
    setBienPose(true);
    setBien({ id: occupe.lotId, titre: occupe.titre, enGestion: true });
  }
  /* 🔴🔴 Arno (30/11/2026, après le bail 549) — « locataire en place » avec des honoraires de location : la fenêtre demande, jamais d'enregistrement en
     silence. `agence` : c'est une location faite par l'agence — le mode « locataire en place » est quitté (le bail n'est pas marqué, son suivi est un
     « Bail » avec ces honoraires) ; `sans_honoraires` : le locataire est bien en place — les honoraires sont remis à 0. */
  const [choixEnPlace, setChoixEnPlace] = useState<'agence' | 'sans_honoraires' | null>(null);
  const [questionEnPlace, setQuestionEnPlace] = useState<{ proprietaire: number; locataire: number } | null>(null);
  const relancer = useRef(false);
  /** Le mode « locataire en place » ne vaut que pour LE bien rentré occupé ; changer de bien revient à l'écran de toujours. */
  const modeEnPlace = occupe !== null && bien?.id === occupe.lotId && choixEnPlace !== 'agence' ? occupe : null;
  /* Arno (21/10/2026, 403) — l'envoi à ADHOC & MONGA ne concerne que les biens EN GESTION : un bien en location seule (ou en
     ancienne gestion) choisi ne montre ni « Enregistrer et envoyer », ni l'envoi après l'enregistrement. */
  const envoiPermis = bien === null || bien.enGestion !== false;
  const [entree, setEntree] = useState('');
  const [motif, setMotif] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  // Arno (19/10/2026) — les LOTS LOUÉS cochés, le récapitulatif avant validation, et l'annonce d'une réintégration.
  const [coches, setCoches] = useState<number[] | null>(null);
  const [recap, setRecap] = useState<string[] | null>(null);
  const [fait, setFait] = useState<{ messages: string[]; lien: string; bailId?: number | null; ouvrirEnvoi?: boolean } | null>(null);
  /* Arno (21/10/2026) — « Enregistrer et envoyer à ADHOC & MONGA » : le MÊME enregistrement que « Enregistrer » (récapitulatif
     puis confirmation compris), puis la fenêtre d'envoi s'ouvre pour le bail créé. Le dernier bouton cliqué décide. */
  const envoyerApres = useRef(false);
  const [intentionEnvoi, setIntentionEnvoi] = useState(false);
  /* Arno (21/10/2026) — PLUS AUCUN ÉCHEC SILENCIEUX : l'issue s'ouvre en MODALE (succès : résumé et gestes suivants ; échec :
     quoi, pourquoi, quoi faire) ; `enCours` interdit le double clic ; quitter le récapitulatif sans confirmer est averti. */
  const [issue, setIssue] = useState<{ sorte: 'succes'; titre: string; lignes: [string, string][]; notes: string[]; lien: string; bailId: number | null; mails: MailParti[] }
    | { sorte: 'erreur'; cause: CauseEchec; motif: string | null } | { sorte: 'quitter' } | null>(null);
  const enCours = useRef(false);
  /* 🔴🔴 (17/12/2026) « Confirmer » fabrique une clé neuve ; le même corps repart tant que le serveur n'est pas atteint (la barre du bas le dit) ; dix minutes :
     « non abouti », « Réessayer maintenant » reprend la MÊME clé — jamais deux baux ni deux mails du mandat (573) */
  const g = useGesteAvecReprise();
  /** Relance la fenêtre « Envoi ADHOC & MONGA » du bail créé (depuis la modale de succès). */
  const [envoiCle, setEnvoiCle] = useState(0);
  const echec = (cause: CauseEchec, motifDit: string, journal = true): void => {
    setMotif(motifDit);
    setIssue({ sorte: 'erreur', cause, motif: motifDit });
    if (journal) journaliserEchecPage({ ecran: 'nouveau-locataire', pour: 'creer-locataires', cause, raison: motifDit });
  };
  const idForm = useId();
  // Bloc 3 — les conditions d'entrée et l'entretien du bien ; `tente` : les messages sous chaque champ après un essai.
  /* 🔴🔴 Arno (30/11/2026, après le bail 549) — « en mode « locataire en place », le champ « Honoraires agence » (part du locataire) est pré-rempli à 0,
     comme la part du propriétaire. Le champ reste modifiable, et le garde-fou de 87f8ed3d s'applique si on y saisit un montant. » (règle du 26/10 :
     un locataire en place ne paie pas d'honoraires de location). 0 « saisi à la main » : le barème ne l'écrase pas. Hors de ce mode : inchangé. */
  const [conditions, setConditions] = useState<SaisieConditions>(enPlace
    ? { ...CONDITIONS_VIDES, sommes: { ...CONDITIONS_VIDES.sommes, honorairesAgence: '0' }, agenceManuel: true } : CONDITIONS_VIDES);
  const [entretien, setEntretien] = useState<SaisieEntretien>(ENTRETIEN_VIDE);
  const [entretienDuBien, setEntretienDuBien] = useState<number | null>(null);
  const [tente, setTente] = useState(false);
  /* Arno (24/10/2026) — « CARACTÉRISTIQUES DU BIEN » : la fiche du bien (le formulaire « Modifier le bien ») en grande modale ;
     enregistrée, le bien est relu (fiche, honoraires au barème, lots) — `versionBien` remonte la liste des lots. */
  const [caracteristiquesOuvertes, setCaracteristiquesOuvertes] = useState(false);
  // Sans bien : visible, inactif (`aria-disabled` plutôt que `disabled`, pour que l'info-bulle s'affiche).
  const boutonCaracteristiques = (ou: 'bien-loue' | 'conditions' | 'sommes'): React.ReactNode => (
    <button type="button" className={`svv-btn svv-btn-outline gst-btn ${ou === 'sommes' ? 'loc-bouton-compact' : 'loc-bouton-bien'}`} data-caracteristiques-bien={ou}
      aria-disabled={bien === null} title={bien === null ? 'Choisissez d’abord le bien' : undefined}
      onClick={() => { if (bien !== null) setCaracteristiquesOuvertes(true); }}>Caractéristiques du bien loué</button>
  );
  const [versionBien, setVersionBien] = useState(0);
  /* Arno (22/10/2026, 406) — BLOC 4 « SUIVI COMMERCIAL » : le suivi mensuel de l'activité (date de signature, honoraires HT,
     négociateur, apporteur, gestion, origine client), enregistré sur le bail créé, juste après lui. */
  const [suivi, setSuivi] = useState<SaisieSuivi>(SUIVI_VIDE);
  /* 🔴 Arno (10/11/2026, A) — la date de signature a-t-elle été changée À LA MAIN ? Tant que non, elle suit la date d'entrée. */
  const [signatureALaMain, setSignatureALaMain] = useState(false);
  /* 🔴 Arno (10/11/2026, B) — la question « la relier à ce bail ? », en attente de la réponse (la promesse de l'enregistrement en cours). */
  const [questionImportee, setQuestionImportee] = useState<{ ligne: LigneImporteeProposee; repondre: (c: ChoixLigneImportee | null) => void } | null>(null);
  const parametresSuivi = useParametresSuivi();
  /* 🔴 Arno (24/10/2026) — LE NÉGOCIATEUR PAR DÉFAUT = la personne connectée (le compte de la session), toujours modifiable. Posé
     ici par une mise à jour FONCTIONNELLE (elle ne peut être écrasée par une autre mise à jour du bloc dans le même rendu). */
  useEffect(() => {
    const lu = parametresSuivi.lu;
    if (lu === null || lu.moi === null || !lu.negociateurs.some((n) => n.id === lu.moi && n.actif !== false)) return;
    setSuivi((v) => (v.negociateurId === null || v.negociateurId === undefined ? { ...v, negociateurId: lu.moi } : v));
  }, [parametresSuivi.lu]);
  /* 🔴 Arno (24/10/2026) — les lots du bien choisi : le « Type de bien » du suivi commercial suit les lots loués cochés. */
  const [lotsDuBien, setLotsDuBien] = useState<{ lotId: number; lots: LotLu[] } | null>(null);
  const avecSuivi = parametresSuivi.lu?.disponible === true;
  // Arno (20/10/2026) — partie par partie, ce que la base sait enregistrer : le bloc est TOUJOURS montré ; ce qui manque est dit
  // par un bandeau (« migration NNN ») et seule l'écriture de la partie concernée est désactivée.
  const lu = useLecture<{ conditions: boolean; loyer: boolean; rattachements?: boolean; charges?: boolean; manquantes: string[] }>('schemaConditionsEntree');
  const schema = lu.etat.etat === 'ok' && lu.etat.data !== null && typeof lu.etat.data === 'object' && !Array.isArray(lu.etat.data) ? lu.etat.data : null;
  const avecConditions = schema?.conditions === true;
  const avecLoyer = schema?.loyer === true;
  // 🔴 Arno (25/10/2026) — « Paiement des charges » (la donnée du bien, migration 400) : posé à « pas encore répondu » dès que la base
  // l'a — jamais un choix par défaut ; sans elle, le bloc le dit et rien n'est exigé.
  const avecCharges = avecConditions && schema?.charges === true;
  /* 🔴 Arno (25/10/2026) — « PAIEMENT DES CHARGES » PRÉSÉLECTIONNÉ DEPUIS LE BIEN : la valeur des lots loués cochés (la même donnée que
     la fiche du bien, relue avec les lots — après « Caractéristiques du bien loué » aussi). Elle SUIT le bien choisi tant que le choix
     n'a pas été fait à la main ; un choix à la main est gardé, et signalé s'il diffère de la fiche. Des lots divergents : aucun choix. */
  const [chargesManuel, setChargesManuel] = useState(false);
  const lotsLus = bien !== null && lotsDuBien !== null && lotsDuBien.lotId === bien.id ? lotsDuBien.lots : null;
  const ficheCharges = lotsLus === null ? null
    : chargesDesLots(lotsLus.filter((l) => (coches ?? lotsLus.filter((x) => x.occupants.length === 0).map((x) => x.id)).includes(l.id)).map((l) => l.chargesCopro));
  // Dérivée au rendu (aucun effet) : tant que rien n'a été choisi à la main, la valeur montrée ET envoyée est celle de la fiche.
  const chargesVues = !avecCharges ? conditions.chargesCopro
    : ficheCharges === null ? (conditions.chargesCopro ?? null) : choixSelonFiche(conditions.chargesCopro ?? null, chargesManuel, ficheCharges);
  const saisieConditions: SaisieConditions = chargesVues === conditions.chargesCopro ? conditions : { ...conditions, chargesCopro: chargesVues };
  const ficheBien = useLecture<FicheBienLocation>(bien !== null ? `lot=${bien.id}` : null);
  const lueBien = ficheBien.etat.etat === 'ok' && bien !== null && ficheBien.etat.data.bien?.id === bien.id ? ficheBien.etat.data : null;
  const famille = lueBien === null ? null : familleDeCategorie(lueBien.bien.categorie);
  // L'entretien n'existe que pour un logement / local, et avec la migration 379 (sinon `entretiens` est absent).
  const avecEntretien = lueBien !== null && (famille === 'logement' || famille === 'local') && Array.isArray(lueBien.complements?.entretiens);
  // Pré-rempli UNE fois par bien choisi, avec ce que le bien sait déjà (la même donnée que sa fiche).
  useEffect(() => {
    if (lueBien === null || entretienDuBien === lueBien.bien.id) return;
    setEntretienDuBien(lueBien.bien.id);
    setEntretien(versSaisieEntretien(lueBien.complements?.entretienAPrevoir ?? null, lueBien.complements?.entretiens));
  }, [lueBien, entretienDuBien]);
  const envoiEntretien = versEnvoiEntretien(entretien);
  // Ce qui manque, seulement pour ce qui s'ENREGISTRE : les choix (391/392), le loyer (370 : son format), l'entretien du bien (379).
  // 🔴 Arno (25/10/2026) — le dossier COMPLET : loyer, dépôt, honoraires agence obligatoires (0 accepté, seul le vide manque).
  const manquesBloc = manquesConditions(versEnvoiConditions(saisieConditions), { complet: true });
  /* Arno (21/10/2026, 402) — LE MONTANT DES HONORAIRES PROPRIÉTAIRE : toujours saisissable ; pré-rempli par le calcul tant qu'il
     n'a pas été modifié à la main ; modifié → envoyé tel quel (« saisi à la main »), jamais recalculé ensuite. */
  // 🔴 430 — locataire en place : aucun honoraire de location n'est dû à l'agence — 0 pré-rempli (modifiable, comme toujours).
  const [honoSaisie, setHonoSaisie] = useState<{ valeur: string; manuel: boolean }>(enPlace ? { valeur: '0', manuel: true } : { valeur: '', manuel: false });
  const montantHono = honoSaisie.manuel ? montantHonorairesSaisi(honoSaisie.valeur) : null;
  const manqueHono: Record<string, string> = !avecConditions ? {}
    // 🔴 Arno (25/10/2026) — le montant est OBLIGATOIRE : calculé au barème (pré-rempli), sinon à saisir ; 0 accepté.
    : !honoSaisie.manuel ? (honoSaisie.valeur.trim() === '' && bien !== null ? { honorairesProprietaireMontant: 'Honoraires propriétaire : le montant (€ HT), 0 si aucun.' } : {})
    : montantHono === false ? { honorairesProprietaireMontant: MOTIF_MONTANT_SAISI }
      : montantHono === null ? { honorairesProprietaireMontant: 'Honoraires propriétaire : saisissez le montant, ou « recalculer ».' } : {};
  const motifDuSuivi = avecSuivi ? motifSuivi(suivi, parametresSuivi.lu?.annuaire === true) : null;
  const manque: Record<string, string> = {
    ...manqueHono,
    ...(motifDuSuivi !== null ? { suivi: motifDuSuivi } : {}),
    ...Object.fromEntries(Object.entries(manquesBloc).filter(([k]) => (k.startsWith('loyer-') ? avecLoyer : avecConditions))),
    ...(avecEntretien ? manquesEntretien({ entretienAPrevoir: envoiEntretien.entretienAPrevoir, entretiens: envoiEntretien.entretiens }) : {}),
  };
  // Le LOYER DE DÉPART déjà connu pour le bien (migration 370) : pré-remplit le « Loyer mensuel », une fois par bien, s'il est vide.
  const loyerConnu = useLecture<{ principal: number | null; provisions: number | null; entree: string | null } | null>(avecLoyer && bien !== null ? `loyerDuBien=${bien.id}` : null);
  const [loyerDuBien, setLoyerDuBien] = useState<{ id: number; note: string | null } | null>(null);
  useEffect(() => {
    if (bien === null || loyerConnu.etat.etat !== 'ok' || loyerDuBien?.id === bien.id) return;
    const l = loyerConnu.etat.data;
    const connu = l !== null && typeof l === 'object' && !Array.isArray(l) && (l.principal !== null || l.provisions !== null) ? l : null;
    setLoyerDuBien({ id: bien.id, note: connu === null ? null
      : `Pré-rempli avec le loyer de départ de la location précédente${connu.entree ? ` (entrée le ${connu.entree.split('-').reverse().join('/')})` : ''} — modifiable.` });
    if (connu !== null) {
      setConditions((c) => (c.loyer.principal.trim() !== '' || c.loyer.provisions.trim() !== '' ? c
        : { ...c, loyer: { principal: montantSaisi(connu.principal), provisions: montantSaisi(connu.provisions) } }));
    }
  }, [bien, loyerConnu.etat, loyerDuBien]);
  /* 🔴 Arno (25/10/2026) — tant qu'il manque quelque chose, « Enregistrer » et « Enregistrer et envoyer » sont INACTIFS (rien ne part) ;
     un clic dit quoi compléter et descend au premier champ (le guidage d'avant est gardé). */
  const incomplet = Object.keys(manque).length > 0;
  const manqueDe = (k: string): React.ReactNode => (tente && manque[k] !== undefined ? <p className="loc-manque" role="alert">{manque[k]}</p> : null);
  // Arno (20/10/2026) — LES GARANTS : les contacts « Garant » validés au bloc 1. S'il y en a, « Garant personne physique » passe
  // d'office à Oui (à chaque NOUVEAU garant ; on peut toujours répondre Non) ; « Ajouter un garant » ouvre une carte contact.
  const garants = etat.contacts.filter((c) => estGarant(c.qualite)).map((c) => [(c.nom ?? '').toUpperCase(), c.prenom].filter((x) => x).join(' '));
  const nbGarants = useRef(0);
  useEffect(() => {
    if (garants.length > nbGarants.current) setConditions((c) => (c.garant === true ? c : { ...c, garant: true }));
    nbGarants.current = garants.length;
  }, [garants.length]);
  const [demandeGarant, setDemandeGarant] = useState({ n: 0, qualite: QUALITE_GARANT });
  // Arno (20/10/2026) — LES HONORAIRES PROPRIÉTAIRE du bien loué, à la date d'entrée : calculés par le serveur (barème daté,
  // zone, surface Carrez/Boutin de la fiche du bien), relus quand le bien ou la date change.
  const hono = useLecture<CalculHonoraires>(bien !== null
    ? `honorairesProprietaire=${bien.id}${/^\d{4}-\d{2}-\d{2}$/.test(entree) ? `&entree=${entree}` : ''}` : null);
  const surCartes = useCallback((e: EtatCartes) => { setEtat(e); setMotif(null); }, []);
  const idBien = bien?.id ?? null;
  const onLots = useCallback((lots: LotLu[]) => { if (idBien !== null) setLotsDuBien({ lotId: idBien, lots }); }, [idBien]);
  const typeBien = bien === null || lotsDuBien === null || lotsDuBien.lotId !== bien.id ? null
    : typeDeBienDesLots(lotsDuBien.lots.filter((l) => (coches ?? []).includes(l.id)));
  // Le « Type de bien » SUIT les lots loués : posé à chaque changement de la sélection (mise à jour fonctionnelle) ; un choix à la main
  // tient jusqu'au prochain changement de lots.
  const typeAuto = typeBien?.type ?? null;
  useEffect(() => {
    if (typeAuto === null) return;
    setSuivi((v) => (v.categoriePrime === typeAuto ? v : { ...v, categoriePrime: typeAuto }));
  }, [typeAuto]);
  /* Arno (20/10/2026, 393) — GARANTS ET CONTACTS RATTACHÉS. Les locataires de l'écran (cartes validées puis fiches retenues, l'ordre
     du serveur) ; chaque contact validé dit à qui il se rattache : un garant « Garantit : » (tous cochés par défaut), un autre
     contact « Contact de : » (le premier par défaut). Un seul locataire : d'office, rien à choisir. */
  const avecRattachements = schema?.rattachements === true;
  const locatairesEcran = [
    ...etat.clients.map((c, i) => ({ cle: `c${etat.clesClients?.[i] ?? i}`, nom: nomDeCarte(c) })),
    ...etat.existants.map((x) => ({ cle: `e${x.id}`, nom: x.nom })),
  ];
  const [liens, setLiens] = useState<Record<number, { garantit?: string[]; locataire?: string }>>({});
  const garantitDe = (cle: number): string[] => (liens[cle]?.garantit ?? locatairesEcran.map((l) => l.cle)).filter((k) => locatairesEcran.some((l) => l.cle === k));
  const contactDe = (cle: number): string | null => {
    const k = liens[cle]?.locataire;
    return k !== undefined && locatairesEcran.some((l) => l.cle === k) ? k : (locatairesEcran[0]?.cle ?? null);
  };
  const sousContact = (cle: number, champs: { qualite?: string | null }): React.ReactNode => {
    if (!avecRattachements || locatairesEcran.length === 0) return null;
    if (locatairesEcran.length === 1) {
      return <span className="loc-muet" data-rattachement="auto">{estGarant(champs.qualite) ? 'Garantit' : 'Contact de'} : {locatairesEcran[0].nom}</span>;
    }
    if (estGarant(champs.qualite)) {
      const coches = garantitDe(cle);
      return (
        <fieldset className="loc-garantit" data-garantit={cle}>
          <legend>Garantit :</legend>
          {locatairesEcran.map((l) => (
            <label key={l.cle} className="loc-garantit-choix">
              <input type="checkbox" checked={coches.includes(l.cle)} data-garantit-locataire={l.cle}
                onChange={() => setLiens((x) => ({ ...x, [cle]: { ...x[cle], garantit: coches.includes(l.cle) ? coches.filter((k) => k !== l.cle) : [...coches, l.cle] } }))} />
              <span>{l.nom}</span>
            </label>
          ))}
          {coches.length === 0 && <span className="loc-manque" role="alert">Cochez au moins un locataire garanti.</span>}
        </fieldset>
      );
    }
    return (
      <label className="loc-champ loc-contact-de" data-contact-de={cle}>Contact de :
        <ListeChoix options={locatairesEcran.map((l) => ({ id: l.cle, libelle: l.nom }))} valeur={String(contactDe(cle) ?? '')} vide={null} libelle="Contact de"
          onChange={(v) => setLiens((x) => ({ ...x, [cle]: { ...x[cle], locataire: v } }))} donnees={{ 'data-contact-de-liste': '' }} />
      </label>
    );
  };
  const rattachementsAEnvoyer = (): { garantit?: number[]; locataire?: number | null }[] => etat.contacts.map((c, i) => {
    const cle = etat.clesContacts?.[i] ?? -1;
    const rang = (k: string | null): number => locatairesEcran.findIndex((l) => l.cle === k);
    if (estGarant(c.qualite)) return { garantit: garantitDe(cle).map(rang).filter((x) => x >= 0) };
    const r = rang(contactDe(cle));
    return { locataire: r >= 0 ? r : null };
  });
  const garantSansLocataire = avecRattachements && locatairesEcran.length > 1
    && etat.contacts.some((c, i) => estGarant(c.qualite) && garantitDe(etat.clesContacts?.[i] ?? -1).length === 0);
  // Arno (20/10/2026, faille 7) : sans date d'entrée, le barème du JOUR sert au calcul des honoraires — dit, jamais bloquant.
  const AVERTISSEMENT_DATE = 'Sans date d’entrée, le barème du jour a été utilisé.';

  useEffect(() => { const t = setTimeout(() => setTerme(filtreBien.trim()), 250); return () => clearTimeout(t); }, [filtreBien]);
  /* 🔴🔴 (Arno, 28/11/2026, 15h56) une ligne par BIEN (règle du titre « Lots vacants ») avec ses annexes rattachées dessous, et `libres` = le total du
     titre. CE QU'IL Y AVAIT : un tableau de LOTS (une annexe rattachée sur sa propre ligne). Les deux formes se lisent (tableau seul : pas de compteur). */
  type LigneBien = { id: number; titre: string; detail: string | null; loue?: boolean; enGestion?: boolean; annexes?: LigneBien[];
    /* 🔴 (Arno, 29/11/2026, 14h16, point 3) adresse · propriétaires · bien abrégé (biensPourLocataire, abregerBien) */ adresse?: string | null; proprietaires?: string | null; bien?: string };
  const biens = useLecture<LigneBien[] | { lignes: LigneBien[]; libres: number }>(`biensPourLocataire=${encodeURIComponent(terme)}`);
  type ReponseBiens = LigneBien[] | { lignes: LigneBien[]; libres: number } | null | undefined;
  const lignesBiens = (d: ReponseBiens): readonly LigneBien[] => (Array.isArray(d) ? d : liste(d?.lignes));
  const nbLibres = (d: ReponseBiens): number | null => (d != null && !Array.isArray(d) && typeof d.libres === 'number' ? d.libres : null);

  const nbLocataires = etat.clients.length + etat.existants.length;
  const dateEntreeSaisie = /^\d{4}-\d{2}-\d{2}$/.test(entree);
  /* 🔴🔴 Arno (10/11/2026, A) — « Le mois compté d'une nouvelle location = le mois de la DATE D'ENTRÉE du locataire (pas la date de saisie).
     Champ modifiable. » La date de signature du suivi (qui fait le mois compté) SUIT la date d'entrée tant qu'on ne l'a pas changée à la
     main (mise à jour fonctionnelle, comme le négociateur et le type de bien). Le locataire en place garde la date de son mandat. */
  useEffect(() => {
    if (modeEnPlace !== null) return;
    setSuivi((v) => {
      const d = dateSignatureProposee({ entree, saisie: v.dateSignature, changeeALaMain: signatureALaMain });
      return d === v.dateSignature ? v : { ...v, dateSignature: d };
    });
  }, [entree, signatureALaMain, modeEnPlace]);
  const alerteMois = modeEnPlace !== null ? null : alerteMoisCompte({ entree, signature: suivi.dateSignature, aujourdhui: aujourdhuiParis() });
  // La liste de la barre du bas, dans l'ordre des messages d'avant (le bien loué à choisir garde sa phrase propre).
  const manquesLigne: string[] = nbLocataires === 0 ? ['au moins un locataire (client)'] : bien === null ? []
    : !dateEntreeSaisie ? ['la date d’entrée dans les lieux'] : Object.values(manque).map((m) => m.replace(/\s*[.?]$/, ''));
  const enregistrer = async (cleExistante: string | null = null): Promise<void> => {
    if (enCours.current || fait !== null) return;
    if (nbLocataires === 0) {
      echec('champs', etat.contacts.length > 0 ? 'Un contact n’est pas un client : ajoutez au moins une carte « Locataire (client) ».'
        : 'Remplissez et enregistrez au moins une carte « Locataire (client) » (ou utilisez une fiche déjà connue).');
      return;
    }
    if (etat.ouvertes > 0) { echec('champs', 'Une carte est encore ouverte : enregistrez-la (ou annulez-la) avant de continuer.'); return; }
    if (bien === null) { echec('champs', 'Choisissez le bien loué.'); return; }
    if (!dateEntreeSaisie) { echec('champs', 'Indiquez la date d’entrée dans les lieux.'); return; }
    if (coches !== null && coches.length === 0) { echec('champs', 'Cochez au moins un lot loué.'); return; }
    if (garantSansLocataire) { echec('champs', 'Un garant doit garantir au moins un locataire : cochez-le sous « Garantit : ».'); return; }
    // Bloc 3 : tant qu'un choix manque, rien n'est envoyé ; le message est sous le champ et la page y descend.
    if (Object.keys(manque).length > 0) {
      const raison = `Il manque : ${Object.values(manque).map((m) => m.replace(/\s*[.?]$/, '')).join(' · ')}.`;
      setIssue({ sorte: 'erreur', cause: 'champs', motif: raison });
      journaliserEchecPage({ ecran: 'nouveau-locataire', pour: 'creer-locataires', cause: 'champs', raison });
      setTente(true); setMotif(null);
      setTimeout(() => {
        const premier = document.querySelector('[data-conditions-entree] .loc-manque, [data-suivi-commercial] .loc-manque');
        const bloc = premier?.closest('.loc-cond-bloc') ?? premier;
        const reduit = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (bloc instanceof HTMLElement && typeof bloc.scrollIntoView === 'function') bloc.scrollIntoView({ block: 'center', behavior: reduit ? 'auto' : 'smooth' });
      }, 0);
      return;
    }
    // 🔴🔴 (Arno, 30/11/2026) locataire en place + honoraires de location > 0 : la fenêtre décide AVANT le récapitulatif et avant la confirmation.
    const honorairesEnPlace = modeEnPlace !== null ? honorairesDeLocationSaisis({ proprietaire: honoSaisie.valeur, locataire: conditions.sommes.honorairesAgence }) : null;
    if (honorairesEnPlace !== null) { setRecap(null); setQuestionEnPlace(honorairesEnPlace); return; }
    // ① LE RÉCAPITULATIF d'abord : ce que le bail va faire des lots (rien n'est écrit).
    if (recap === null) {
      enCours.current = true;
      setEnvoi(true);
      const a = await envoyer({ action: 'apercu-lots', lotId: bien.id, lotIds: coches ?? [bien.id] });
      enCours.current = false;
      setEnvoi(false);
      if (a.motif !== null) { echec(a.cause ?? 'saisie', a.motif, false); return; }
      setRecap((a.data as { recap?: string[] } | undefined)?.recap ?? []);
      return;
    }
    // ② LA CONFIRMATION : l'entrée des locataires, les fiches autonomes, la réintégration — une seule transaction.
    enCours.current = true;
    setEnvoi(true);
    // 🔴🔴 (17/12/2026) une clé par clic (l'enregistrement envoie le mail du mandat du premier locataire) ; le même corps repart tant que le serveur n'est pas atteint
    const r = await envoyerGesteMail(g, { prefixe: 'locataires-creer', cle: cleExistante, libelle: `Enregistrement de ${nbLocataires} locataire${nbLocataires > 1 ? 's' : ''} (mail du mandat)`, corps: {
      action: 'creer-locataires', cartes: etat.clients, existants: etat.existants.map((x) => x.id), contacts: etat.contacts,
      lotId: bien.id, entree: entree === '' ? null : entree, lotIds: coches ?? [bien.id],
      ...(avecConditions ? { conditions: versEnvoiConditions(saisieConditions) } : {}),
      ...(avecLoyer ? { loyer: { ...conditions.loyer } } : {}),
      ...(avecConditions && typeof montantHono === 'string' ? { honorairesSaisis: honoSaisie.valeur } : {}),
      ...(avecEntretien ? { entretien: { aPrevoir: envoiEntretien.entretienAPrevoir, entretiens: envoiEntretien.entretiens } } : {}),
      ...(avecRattachements && etat.contacts.length > 0 ? { rattachements: rattachementsAEnvoyer() } : {}),
    } });
    enCours.current = false;
    setEnvoi(false);
    if (r.reprise === 'limite') return; // dix minutes sans serveur : la ligne « non abouti » le dit, « Réessayer maintenant » reprend la MÊME clé
    if (r.motif !== null) { echec(r.cause ?? 'saisie', r.motif, false); setRecap(null); return; }
    const d = r.data as { locataireIds?: number[]; reintegrations?: string[]; entretienRefus?: string | null; contactsRefus?: string | null;
      dateBaremeSupposee?: boolean; drive?: { ok: boolean; motif?: string }; bailId?: number | null } | undefined;
    const ids = d?.locataireIds ?? [];
    const lien = ids[0] !== undefined ? `/admin/location/locataire/${ids[0]}` : '/admin/location/locataires';
    // Une réintégration s'ANNONCE à l'écran avant de quitter la page.
    const annonces = [...(choixEnPlace === 'agence' ? [NOTE_CHOIX_LOCATION_AGENCE] : choixEnPlace === 'sans_honoraires' ? [NOTE_CHOIX_SANS_HONORAIRES] : []),
      ...(d?.reintegrations ?? []), ...(d?.entretienRefus ? [d.entretienRefus] : []), ...(d?.contactsRefus ? [d.contactsRefus] : []),
      ...(d?.dateBaremeSupposee === true ? [AVERTISSEMENT_DATE] : []),
      // Arno (20/10/2026, 394) : le Drive a échoué — le locataire est enregistré, son dossier reste à créer (bouton sur sa fiche).
      ...(d?.drive?.ok === false ? [`Le locataire est enregistré, mais le dossier Drive du bail n’a pas été créé : ${d.drive.motif ?? 'erreur'} « Créer le dossier » sur sa fiche le relance.`] : [])];
    /* Arno (21/10/2026) — après « Enregistrer » (bail créé, bien rattaché), l'écran RESTE et affiche le gros bouton « Envoi ADHOC
       & MONGA » ; le lien vers la fiche du locataire est dessous. Sans bail (base d'avant la 393), le départ vers la fiche est
       celui de toujours. */
    const bailId = typeof d?.bailId === 'number' ? d.bailId : null;
    // « Enregistrer et envoyer » : la fenêtre ne s'ouvre qu'ICI, après un enregistrement réussi et pour un bail créé.
    // Arno (21/10/2026) : l'écran RESTE (plus de départ silencieux vers la fiche) et le succès s'ouvre en modale — sauf
    // « Enregistrer et envoyer », qui ouvre directement la fenêtre d'envoi du bail créé (choix du 21/10/2026).
    // Bloc 4 — le suivi commercial du bail créé : un échec est DIT (le locataire, lui, est enregistré).
    // 🔴 430 — le bail du locataire en place est MARQUÉ (avant son suivi : le serveur en déduit le « Mandat de gestion seul »).
    if (modeEnPlace !== null && bailId !== null) {
      const m = await envoyer({ action: 'marquer-bail-en-place', bailId });
      if (m.motif !== null) annonces.push(`Le locataire est enregistré, mais son bail n’est pas encore marqué « ${MENTION_EN_PLACE} » : ${m.motif}`);
    }
    if (avecSuivi && bailId !== null) {
      const base = { ...suivi, loyerHc: conditions.loyer.principal, charges: conditions.loyer.provisions };
      const activite = modeEnPlace !== null ? activiteEnPlace(base, modeEnPlace.dateMandat) : base;
      let rs = await posterSuivi({ action: 'enregistrer-activite', bailId, activite }, { propre: true });
      /* 🔴🔴 Arno (10/11/2026, B) — « Une ligne importée existe déjà pour ce bien en [mois] : la relier à ce bail ? » Oui / Non, créer une
         nouvelle ligne. Le serveur a refusé SANS RIEN ÉCRIRE et rendu la ligne trouvée ; la réponse repart avec la saisie (tracée au
         journal). Fermer sans répondre : le suivi n'est pas enregistré, et c'est dit. */
      const proposees = (rs.lignesImportees ?? []) as LigneImporteeProposee[];
      if (proposees.length > 0) {
        const choix = await new Promise<ChoixLigneImportee | null>((repondre) => setQuestionImportee({ ligne: proposees[0], repondre }));
        setQuestionImportee(null);
        if (choix !== null) rs = await posterSuivi({ action: 'enregistrer-activite', bailId, activite: { ...activite, ligneImportee: choix } }, { propre: true });
      }
      if (rs.motif !== null) annonces.push(`Le locataire est enregistré, mais pas son suivi commercial : ${rs.motif}`);
      // 🔴 Arno (25/10/2026) — le « Type de bien » n'a pas été reporté sur la fiche du bien (lots de familles différentes) : dit.
      const note = (rs.data as { note?: unknown } | undefined)?.note;
      if (typeof note === 'string') annonces.push(note);
    }
    const envoiDirect = envoyerApres.current && bailId !== null;
    setFait({ messages: annonces, lien, bailId, ouvrirEnvoi: envoiDirect });
    if (!envoiDirect) {
      const noms = [...etat.clients.map((c) => nomDeCarte(c)), ...etat.existants.map((x) => x.nom)].filter((x) => x);
      // 🔴 Arno (05/11/2026) — « Enregistrer » seul : titre « Enregistré », le message, et les mails RÉELLEMENT partis selon le serveur
      // (aucun aujourd'hui : l'enregistrement d'un locataire n'envoie rien) ; les quatre boutons restent.
      const interne = mailInterneSortie(r.mail);
      setIssue({ sorte: 'succes', titre: TITRE_ENREGISTRE,
        lignes: [['Action', 'Nouvelle location'], [noms.length > 1 ? 'Locataires' : 'Locataire', noms.join(', ') || '—'], ['Bien', bien.titre], ['Date d’entrée', entree.split('-').reverse().join('/')]],
        notes: annonces, lien, bailId, mails: interne === null ? [] : [{ ...interne, sorte: 'interne' }] });
    }
  };
  /* 🔴 (Arno, 30/11/2026) le choix de la fenêtre posé, l'enregistrement reprend là où il s'était arrêté — au RÉCAPITULATIF : rien n'est écrit avant
     « Confirmer », et l'écran montre déjà le choix (suivi « Bail » avec les honoraires, ou honoraires à 0). */
  useEffect(() => {
    if (!relancer.current || enCours.current) return;
    relancer.current = false;
    void enregistrer();
  });
  const choisirEnPlace = (c: 'agence' | 'sans_honoraires'): void => {
    setQuestionEnPlace(null);
    setChoixEnPlace(c);
    if (c === 'agence') {
      // le suivi redevient celui d'une location : un « Bail », daté comme toute location (la date d'entrée, tant qu'elle n'a pas été changée à la main)
      setSuivi((v) => ({ ...v, type: 'bail', dateSignature: dateSignatureProposee({ entree, saisie: '', changeeALaMain: false }) }));
    } else {
      setHonoSaisie({ valeur: '0', manuel: true });
      setConditions((c0) => ({ ...c0, sommes: { ...c0.sommes, honorairesAgence: '0' }, agenceManuel: true }));
    }
    relancer.current = true;
  };
  // Le récapitulatif affiché, rien d'enregistré : quitter la page (onglet, rechargement) est averti par le navigateur.
  useEffect(() => {
    if (recap === null || fait !== null) return;
    const avertir = (e: BeforeUnloadEvent): void => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', avertir);
    return () => window.removeEventListener('beforeunload', avertir);
  }, [recap, fait]);

  return (
    <div className="loc-page loc-ample">
      <form id={idForm} hidden onSubmit={(e) => { e.preventDefault(); envoyerApres.current = false; setIntentionEnvoi(false); void enregistrer(); }} data-formulaire-page />
      <style>{CSS_LOCATION_ECRANS + CSS_LOCATION_CREATION + CSS_CARTES + CSS_CHAMP_ADRESSE + CSS_LOTS_LOUES + CSS_CONDITIONS + CSS_ENTRETIEN + CSS_SUIVI_COMMERCIAL + CSS_BOUTON_BIEN}</style>
      <EnTeteLocation titre="Nouveau locataire" sous="Au moins un locataire (client) et le bien loué. Les contacts du locataire sont facultatifs." />
      {modeEnPlace !== null && (
        <p className="loc-alerte loc-alerte--orange" role="status" data-locataire-en-place>
          <strong>Locataire en place à la prise en gestion</strong> — {modeEnPlace.titre}. Saisissez le locataire déjà dans les lieux, avec la date
          <strong> réelle</strong> de son bail (ex. 2014). Ce bail n’est pas un bail signé par l’agence : il n’entre pas dans « Baux signés » et ne
          génère aucun honoraire de location. Le suivi commercial (bloc 4) est celui du mandat de gestion
          {modeEnPlace.dateMandat !== null ? ` du ${dateFr(modeEnPlace.dateMandat)}` : ''}.</p>
      )}
      {enPlace && bienInitial !== null && occupeLu.etat.etat === 'ok' && occupe === null && (
        <p className="loc-alerte loc-alerte--orange" role="status" data-locataire-en-place-indisponible>
          Ce bien n’est pas marqué « loué au moment de la prise en gestion » : le formulaire est celui d’une location ordinaire.</p>
      )}

      <section className="loc-section" aria-labelledby="loc-l1">
        <h3 id="loc-l1"><PastilleBloc n={1} />Le ou les locataires</h3>
        <p className="loc-section-phrase">« + Ajouter… » : un <strong>locataire (client)</strong> ou un <strong>contact du locataire</strong> (conjoint,
          artisan, avocat, voisin…). « Enregistrer » valide la carte ; tout est enregistré en bas de page. Rien n’est jamais fusionné.</p>
        {schema !== null && !avecRattachements && etat.contacts.length > 0 && (
          <p className="loc-alerte loc-alerte--orange" style={{ margin: 0 }} role="status" data-rattachements-sans-migration>
            Mise à jour de la base à appliquer (migration 393) : les contacts seront enregistrés sur le bien comme d’habitude, sans être
            rattachés à un locataire.</p>
        )}
        <SaisieCartes cote="locataire" onChange={surCartes} demandeContact={demandeGarant} confirmerRetrait sousContact={sousContact} />
      </section>

      <section className="loc-section loc-section--bouton-bien" aria-labelledby="loc-l2" data-bloc-bien-loue>
        <h3 id="loc-l2"><PastilleBloc n={2} />Bien loué</h3>
        {/* 🔴 Arno (24/10/2026) — « Caractéristiques du bien loué » LÀ OÙ L'ON CHOISIT LE BIEN, à droite du titre (et toujours au bloc 3). */}
        {boutonCaracteristiques('bien-loue')}
        {bien !== null ? (
          <p>Bien : <a href={`/admin/location/bien/${bien.id}`}><strong>{bien.titre}</strong></a>{' '}
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => { setBien(null); setCoches(null); setRecap(null); }}>Changer de bien</button></p>
        ) : (
          <>
            {/* Arno (19/10/2026) — par l'adresse OU le nom du propriétaire (accents et casse ignorés), en temps réel. */}
            <label className="loc-champ">Chercher le bien par son adresse ou le nom du propriétaire (biens du portefeuille)
              <input form={idForm} value={filtreBien} onChange={(e) => setFiltreBien(e.target.value)} placeholder="ex. rue des Lilas ou Dupont" data-recherche-bien /></label>
            {/* 🔴 (Arno, 28/11/2026, 15h56) le compteur : exactement le total du titre « Location (Lots vacants : N …) » (même règle, même lecture) */}
            {biens.etat.etat === 'ok' && nbLibres(biens.etat.data) !== null && (
              <p className="loc-compteur-libres" data-biens-libres={nbLibres(biens.etat.data) ?? 0}>
                {nbLibres(biens.etat.data) === 0 ? 'Aucun bien libre' : `${nbLibres(biens.etat.data)} bien${(nbLibres(biens.etat.data) ?? 0) > 1 ? 's' : ''} libre${(nbLibres(biens.etat.data) ?? 0) > 1 ? 's' : ''}`}
              </p>)}
            {biens.etat.etat === 'ok' && (
              lignesBiens(biens.etat.data).length === 0 ? <p className="loc-muet">Aucun bien du portefeuille ne correspond.</p> : (
                <ul className="loc-choix">
                  {lignesBiens(biens.etat.data).map((b) => (
                    <li key={b.id} data-ligne-bien={b.id}><button type="button" aria-pressed={false} onClick={() => { setBien({ id: b.id, titre: b.titre, enGestion: b.enGestion }); setCoches(null); setRecap(null); }}>
                      {/* 🔴 (Arno, 29/11/2026, 14h16, point 3) « toujours mettre l'adresse en premier, ensuite le nom du propriétaire, ensuite le bien, en réduisant au
                          maximum les écritures » : UNE ligne « adresse · propriétaires · bien », « Libre » à droite. CE QU'IL Y AVAIT : « Cave n° 2 — adresse » puis
                          « type · étage · propriétaire : … » (le détail reste dans la fiche du bien). */}
                      {b.bien !== undefined
                        ? <span className="loc-bien-ligne" data-ligne-texte>
                          {/* à 390 px : l'adresse sur la 1re ligne, « propriétaires · bien » sur la 2e (le séparateur du milieu ne s'y voit pas), le bien jamais coupé */}
                          {/* 🔴 (Arno, 29/11/2026, 17h16, point 1) séparation plus marquée : « — » entouré d'un espace plus large ; les propriétaires en GRAS */}
                          <span className="loc-bien-adresse">{b.adresse ?? ''}</span>{(b.adresse ?? '') !== '' && <span className="loc-bien-sep">{SEPARATEUR_BIEN}</span>}
                          <span className="loc-bien-suite">{(b.proprietaires ?? '').trim() !== '' && <><strong className="loc-bien-proprio" data-bien-proprietaires>{(b.proprietaires ?? '').trim()}</strong>
                            <span className="loc-bien-sep loc-bien-sep--suite">{SEPARATEUR_BIEN}</span></>}<span className="loc-bien-mot">{b.bien}</span></span></span>
                        : <><span>{b.titre}</span><span>{b.detail}</span></>}
                      {/* Arno (20/10/2026) : le MOT et la couleur (vert « Libre », rouge « déjà loué ») — jamais la couleur seule. */}
                      {b.loue !== undefined && <span className={`loc-etat-bien loc-etat-bien--${b.loue ? 'loue' : 'libre'}`} data-etat-bien={b.loue ? 'loue' : 'libre'}>{b.loue ? 'déjà loué' : 'Libre'}</span>}
                      {/* (14h16, point 3) ses annexes rattachées, dessous en petit, mêmes abréviations : « + Cave, Pk (2) » */}
                      {(b.annexes ?? []).length > 0 && (b.annexes ?? []).every((a) => a.bien !== undefined) && (
                        <span className="loc-bien-annexes" data-resume-annexes>+ {resumeAbreges((b.annexes ?? []).map((a) => a.bien as string))}</span>)}</button>
                      {/* 🔴 (Arno, 28/11/2026, 15h56) ses annexes RATTACHÉES, en petit dessous ; chacune se choisit à part (louer une annexe seule), avec SON état */}
                      {(b.annexes ?? []).length > 0 && (
                        <ul className="loc-choix-annexes" aria-label={`Annexes rattachées à ${b.titre}`}>
                          {(b.annexes ?? []).map((a) => (
                            <li key={a.id} data-annexe-de={b.id}><button type="button" aria-pressed={false} onClick={() => { setBien({ id: a.id, titre: a.titre, enGestion: a.enGestion }); setCoches(null); setRecap(null); }}>
                              {/* (14h16, point 3) chaque annexe reste choisissable seule, avec SON état ; son nom abrégé (« Cave », « Pk ») */}
                              <span>{a.bien ?? a.titre}</span>
                              {a.loue !== undefined && <span className={`loc-etat-bien loc-etat-bien--${a.loue ? 'loue' : 'libre'}`} data-etat-bien={a.loue ? 'loue' : 'libre'}>{a.loue ? 'déjà loué' : 'Libre'}</span>}</button></li>
                          ))}
                        </ul>)}</li>
                  ))}
                </ul>
              ))}
          </>
        )}
        {bien !== null && <LotsLoues key={`${bien.id}-${versionBien}`} lotId={bien.id} onLots={onLots} coches={coches} onCoches={(c) => { setCoches(c); setRecap(null); setMotif(null); }} />}
        <div className="loc-grille">
          {/* Arno (20/10/2026) : la date d'entrée est OBLIGATOIRE — le dossier Drive du bail porte la date (« BAIL 01/09/2024 MARTIN »). */}
          <label className="loc-champ"><span>Date d’entrée <span className="loc-oblig">*</span></span><input form={idForm} type="date" value={entree} required
            onChange={(e) => { setEntree(e.target.value); setMotif(null); }} data-date-entree /></label>
        </div>
      </section>

      <section className="loc-section loc-section--bouton-bien" aria-labelledby="loc-l3" data-bloc-conditions>
        <h3 id="loc-l3"><PastilleBloc n={3} />Conditions d’entrée</h3>
        {/* Arno (24/10/2026) — sur la première ligne du bloc, à droite : la fiche du bien en grande modale. Sans bien : inactif, et
            l'info-bulle le dit (`aria-disabled` plutôt que `disabled`, pour que la bulle s'affiche). */}
        {boutonCaracteristiques('conditions')}
        {lu.etat.etat !== 'ok' ? <EtatLecture etat={lu.etat} /> : (
          <>
            {schema !== null && !avecConditions && (
              <p className="loc-alerte loc-alerte--orange" style={{ margin: 0 }} role="status" data-conditions-sans-migration>
                Mise à jour de la base à appliquer (migration {schema.manquantes.filter((m) => m !== '370' && m !== '393').join(' et ')}) : les choix de ce bloc
                ne seront pas enregistrés (ni exigés). Le locataire et l’entretien du bien s’enregistrent comme d’habitude.</p>
            )}
            <p className="loc-section-phrase">La fiche « Nouveau dossier » : enregistrée sur le bail créé. Les choix marqués <span className="loc-oblig">*</span> sont obligatoires ; montants et commentaire facultatifs.</p>
            <BlocConditionsEntree valeur={saisieConditions} onChange={(v) => { setConditions(v); setMotif(null); }} manque={manqueDe}
              garants={{ noms: garants, onAjouter: () => setDemandeGarant((d) => ({ ...d, n: d.n + 1 })) }}
              loyer={{ note: bien !== null && loyerDuBien?.id === bien.id ? loyerDuBien.note : null, indisponible: schema !== null && !avecLoyer }}
              dateEntree={entree} actionSommes={boutonCaracteristiques('sommes')} agenceEnHt indice={{ famille }} complet
              charges={schema === null ? undefined : { indisponible: !avecCharges, onChoix: () => setChargesManuel(true),
                signal: ficheCharges === null ? null : signalCharges(saisieConditions.chargesCopro, ficheCharges) }}
              honoraires={{ calcul: bien === null ? null : hono.etat.etat === 'ok' ? hono.etat.data : null,
                charge: bien !== null && hono.etat.etat === 'charge', lienBien: bien === null ? null : `/admin/location/bien/${bien.id}`,
                saisie: { ...honoSaisie, onChange: setHonoSaisie, erreur: manqueDe('honorairesProprietaireMontant') } }}
              entretien={avecEntretien ? (
                <BlocEntretien valeur={entretien} onChange={setEntretien} obligatoire
                  manques={{ reponse: manqueDe('entretien'), liste: manqueDe('entretienListe'), autre: (k) => manqueDe(`entretien-autre-${k}`) }} />
              ) : undefined} />
            {avecEntretien && <p className="loc-muet" style={{ margin: 0 }} data-entretien-du-bien>« Entretien à prévoir » est celui du bien : le modifier ici le modifie sur sa fiche.</p>}
          </>
        )}
      </section>

      {caracteristiquesOuvertes && bien !== null && (
        <ModaleCaracteristiquesBien lotId={bien.id} onFermer={() => setCaracteristiquesOuvertes(false)}
          onEnregistre={() => { setCaracteristiquesOuvertes(false); ficheBien.rafraichir(); hono.rafraichir(); setVersionBien((n) => n + 1); }} />
      )}

      <section className="loc-section" aria-labelledby="loc-l4" data-bloc-suivi>
        <h3 id="loc-l4"><PastilleBloc n={4} />Suivi commercial</h3>
        <p className="loc-section-phrase">Pour le tableau de bord « Outils de suivi » : les honoraires se saisissent <strong>HT</strong> (le TTC des conditions
          d’entrée suit, à 20 %). La date de signature est obligatoire.</p>
        <BlocSuiviCommercial valeur={suivi}
          onChange={(v) => { if (modeEnPlace === null && v.dateSignature !== suivi.dateSignature) setSignatureALaMain(true); setSuivi(v); }}
          parametres={parametresSuivi} lotId={bien?.id ?? null}
          locataireIds={etat.existants.map((x) => x.id)}
          ttcProprietaire={honoSaisie.valeur} ttcLocataire={conditions.sommes.honorairesAgence}
          onTtcProprietaire={(t) => setHonoSaisie(t === '' ? { valeur: '', manuel: false } : { valeur: t, manuel: true })}
          onTtcLocataire={(t) => setConditions((c) => ({ ...c, sommes: { ...c.sommes, honorairesAgence: t }, agenceManuel: t !== '' }))}
          manque={manqueDe('suivi')} loyer={conditions.loyer} typeBien={typeBien}
          {...(modeEnPlace !== null ? { enPlace: { dateMandat: modeEnPlace.dateMandat } } : {})} />
        {/* 🔴 Arno (10/11/2026, A) — « alerte visible si l'entrée tombe dans un autre mois que la saisie ». */}
        {alerteMois !== null && <p className="loc-alerte loc-alerte--orange" role="status" data-alerte-mois-compte>{alerteMois}</p>}
      </section>

      {recap !== null && (
        <section className="loc-section loc-recap-lots" aria-label="Ce qui va se passer" data-recap-lots>
          <h3>Avant d’enregistrer : ce qui va se passer</h3>
          <ul>{recap.map((x, i) => <li key={`${i}-${x}`}>{x}</li>)}</ul>
          {avecConditions && entree === '' && <p className="loc-alerte loc-alerte--orange" style={{ margin: 0 }} role="status" data-avertissement-date>{AVERTISSEMENT_DATE}</p>}
          <p className="loc-muet" style={{ margin: 0 }}>« Confirmer » enregistre le bail ; « Modifier » revient au choix des lots. Rien n’est effacé.</p>
          <div className="loc-boutons" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setRecap(null)} data-modifier-lots>Modifier</button>
          </div>
        </section>
      )}
      {fait !== null && (
        <section className="loc-section" role="status" data-reintegration>
          {fait.messages.map((m, i) => <p key={`${i}-${m}`} className="gst-info" style={{ margin: 0 }}>{m}</p>)}
          {fait.bailId !== undefined && fait.bailId !== null && envoiPermis && (
            <div className="loc-apres-enregistrer" data-apres-enregistrer>
              <p style={{ margin: 0 }}><strong>Le locataire et son bail sont enregistrés.</strong> Envoyez le dossier à ADHOC &amp; MONGA :</p>
              <EnvoiAdhocMonga key={envoiCle} bailId={fait.bailId} ouvrirAuMontage={fait.ouvrirEnvoi === true || envoiCle > 0} confirmationApresEnvoi />
            </div>
          )}
          <p style={{ margin: 0 }}><a href={fait.lien}>Ouvrir la fiche du locataire</a></p>
        </section>
      )}
      {motif !== null && <p className="cp-refus" role="alert">{motif}</p>}
      {questionEnPlace !== null && (
        <ModaleIssue sorte="attention" titre={TITRE_EN_PLACE_AVEC_HONORAIRES} onFermer={() => setQuestionEnPlace(null)}
          notes={notesEnPlaceAvecHonoraires(questionEnPlace)}
          actions={[
            { libelle: LIBELLE_LOCATION_AGENCE, onClick: () => choisirEnPlace('agence'), principal: true, repere: 'en-place-location-agence' },
            { libelle: LIBELLE_EN_PLACE_SANS_HONORAIRES, onClick: () => choisirEnPlace('sans_honoraires'), repere: 'en-place-sans-honoraires' },
          ]} />
      )}
      {questionImportee !== null && (
        <ModaleIssue sorte="attention" titre="Une ligne importée existe déjà" onFermer={() => questionImportee.repondre(null)}
          notes={[questionLigneImportee(questionImportee.ligne),
            `Ligne n° ${questionImportee.ligne.id} du fichier de suivi : ${questionImportee.ligne.dateSignature.split('-').reverse().join('/')} · `
              + `${questionImportee.ligne.libelleLocataire || 'locataire non renseigné'} · ${questionImportee.ligne.caHt.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € HT.`,
            PRECISION_RELIER]}
          actions={[
            { libelle: LIBELLE_RELIER, onClick: () => questionImportee.repondre({ relier: questionImportee.ligne.id }), principal: true, repere: 'relier-ligne-importee' },
            { libelle: LIBELLE_NOUVELLE, onClick: () => questionImportee.repondre('nouvelle'), repere: 'nouvelle-ligne' },
          ]} />
      )}
      {issue !== null && (issue.sorte === 'succes' ? (
        <ModaleIssue sorte="succes" titre={issue.titre} lignes={issue.lignes} notes={issue.notes} onFermer={() => setIssue(null)}
          // 🔴 Arno (05/11/2026) — sans envoi aux partenaires : le message et les mails réellement partis.
          children={<BlocsEnvois issue={{ informer: false, mails: issue.mails, motifGlobal: null }} />}
          actions={[
            { libelle: 'Voir la fiche du locataire', href: issue.lien, principal: true, repere: 'voir-fiche-locataire' },
            ...(issue.bailId !== null ? [{ libelle: 'Envoi ADHOC & MONGA', onClick: () => { setIssue(null); setEnvoiCle((k) => k + 1); }, repere: 'envoi-depuis-issue' }] : []),
            { libelle: 'Créer un autre locataire', href: '/admin/location/nouveau-locataire', repere: 'creer-autre' },
            { libelle: 'Fermer', onClick: () => setIssue(null), repere: 'fermer-issue' },
          ]} />
      ) : issue.sorte === 'quitter' ? (
        <ModaleIssue sorte="attention" titre="Quitter sans confirmer ?" onFermer={() => setIssue(null)}
          notes={['Le récapitulatif est affiché mais le locataire n’est pas encore enregistré : « Confirmer » l’enregistre. Si vous quittez maintenant, rien ne sera enregistré.']}
          actions={[
            { libelle: 'Rester sur la page', onClick: () => setIssue(null), principal: true, repere: 'rester' },
            { libelle: 'Quitter sans enregistrer', href: '/admin/location/locataires', repere: 'quitter-sans-enregistrer' },
          ]} />
      ) : (
        <ModaleIssue sorte="erreur" titre={issue.cause === 'champs' ? 'Il manque des informations' : 'Enregistrement impossible'}
          echec={explicationEchec('nouveau-locataire', issue.cause, issue.motif)} onFermer={() => setIssue(null)}
          actions={[{ libelle: issue.cause === 'champs' ? 'Compléter' : 'Fermer', onClick: () => setIssue(null), principal: true, repere: 'fermer-issue' }]} />
      ))}
      <div className="loc-collant" data-collant>
        {/* Arno (26/10/2026) — « Reste à renseigner » tient sur UNE ligne (compteur, « … »), la liste complète dans une bulle (`LigneManques`). */}
        {manquesLigne.length > 0 ? <LigneManques manques={manquesLigne} /> : (
        <p className="loc-manques" role="status">
          {bien === null ? 'Reste à choisir : le bien loué.'
            : `${nbLocataires} locataire${nbLocataires > 1 ? 's' : ''}${etat.contacts.length > 0 ? ` et ${etat.contacts.length} contact${etat.contacts.length > 1 ? 's' : ''}` : ''}, prêt${nbLocataires + etat.contacts.length > 1 ? 's' : ''} à enregistrer.`}
        </p>
        )}
        <a className="svv-btn svv-btn-outline gst-btn" href="/admin/location/locataires" data-annuler-locataire
          onClick={(e) => { if (recap !== null && fait === null) { e.preventDefault(); setIssue({ sorte: 'quitter' }); } }}>Annuler</a>
        {/* Arno (21/10/2026) — à côté d'« Enregistrer », mêmes conditions d'activation : enregistre de la même façon, puis ouvre la
            fenêtre d'envoi du bail créé (jamais en cas d'échec ; rien ne part sans « Envoyer » dans la fenêtre). */}
        {envoiPermis && (
        <button type="button" className="svv-btn svv-btn-outline gst-btn loc-enregistrer-envoyer" disabled={envoi || fait !== null || bien === null || !dateEntreeSaisie}
          aria-disabled={incomplet || undefined}
          onClick={() => { envoyerApres.current = true; setIntentionEnvoi(true); void enregistrer(); }} data-enregistrer-envoyer>
          {envoi && intentionEnvoi ? 'Enregistrement…' : recap === null ? 'Enregistrer et envoyer à ADHOC & MONGA' : 'Confirmer et envoyer à ADHOC & MONGA'}</button>
        )}
        {/* 🔴 Arno (05/11/2026) — le picto « i » : les destinataires de la liste « Nouvelles locations », lus à l'ouverture. */}
        {envoiPermis && <InfoDestinataires action="nouvelle_location" />}
        {/* Arno (20/10/2026) : un locataire ne s'enregistre pas sans bien du portefeuille NI sans date d'entrée — « Enregistrer »
            reste inactif sans eux. */}
        <button type="submit" form={idForm} className="svv-btn svv-btn-primary gst-btn" disabled={envoi || fait !== null || bien === null || !dateEntreeSaisie}
          aria-disabled={incomplet || undefined} data-enregistrer-locataire>{envoi && !intentionEnvoi ? 'Enregistrement…' : recap === null ? 'Enregistrer' : 'Confirmer'}</button>
        {/* 🔴🔴 (17/12/2026) le serveur n'a pas été atteint : la reprise court (même clé) ; dix minutes : non abouti, « Réessayer maintenant » (même clé) */}
        <LignesGesteReprise g={g} onReessayer={(cle) => { void enregistrer(cle); }} />
      </div>
    </div>
  );
}

/** Jetons du thème seulement ; cibles ≥ 44 px ; l'état toujours écrit. */
const CSS_LOTS_LOUES = `
.loc-lots-loues{border:1px solid var(--color-svv-line);border-radius:12px;padding:10px 12px;margin:0;min-width:0}
.loc-lots-loues legend{font-weight:800;padding:0 4px}
.loc-lots-loues ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.loc-lot{display:flex;align-items:flex-start;gap:10px;min-height:44px;padding:6px 4px;cursor:pointer}
.loc-lot input{width:22px;height:22px;margin-top:2px;flex:0 0 auto}
.loc-lot--pris{cursor:not-allowed}
.loc-lot-textes{display:flex;flex-direction:column;gap:2px;min-width:0;overflow-wrap:anywhere}
.loc-lot-etat{font-weight:700;color:var(--color-svv-green-ink)}
.loc-lot-etat--pris{color:var(--color-svv-muted)}
.loc-etat-bien{font-weight:800}
.loc-etat-bien--libre{color:var(--color-svv-green-ink)}
.loc-etat-bien--loue{color:var(--color-svv-red)}
/* (Arno, 28/11/2026, 15h56) le compteur des biens libres ; les annexes rattachees d'un bien, en petit sous sa ligne, chacune choisissable */
.loc-compteur-libres{margin:.2rem 0 .4rem;font-weight:700;color:var(--color-svv-ink)}
.loc-choix-annexes{list-style:none;margin:.2rem 0 .1rem 1.1rem;padding:0;display:grid;gap:.25rem}
.loc-choix-annexes button{font-size:.8rem;min-height:36px;padding:.25rem .6rem}
/* (Arno, 29/11/2026, 14h16, point 3) une ligne « adresse · proprietaires · bien » ; a 390 px elle passe sur deux lignes, « Libre » reste a droite ; le
   resume des annexes dessous en petit ; les annexes choisissables en une rangee de petits boutons */
.loc-choix button > .loc-bien-ligne{flex:1 1 0;min-width:0;overflow-wrap:anywhere}
.loc-choix button > .loc-etat-bien{flex:0 0 auto;align-self:flex-start}
.loc-choix button > .loc-bien-annexes{flex:1 1 100%;font-size:.8rem;color:var(--color-svv-muted)}
.loc-bien-mot{white-space:nowrap}
/* (Arno, 29/11/2026, 17h16, point 1) le separateur « — », un espace plus large de chaque cote ; les proprietaires en gras */
.loc-bien-sep{padding:0 .45em;color:var(--color-svv-muted)}
.loc-bien-proprio{font-weight:800}
@media (max-width: 600px){
  .loc-choix button:has(> .loc-bien-ligne){display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:10px;row-gap:2px}
  .loc-choix button > .loc-bien-ligne{display:contents}
  .loc-bien-adresse{grid-column:1;grid-row:1;min-width:0;overflow-wrap:anywhere}
  .loc-choix button > .loc-etat-bien{grid-column:2;grid-row:1}
  .loc-bien-ligne > .loc-bien-sep{display:none} /* seul celui qui suit l adresse (17h16 : celui entre proprietaires et bien reste) */
  .loc-bien-suite{grid-column:1 / -1;grid-row:2;min-width:0;overflow-wrap:anywhere}
  .loc-choix button > .loc-bien-annexes{grid-column:1 / -1;grid-row:3}
}
.loc-choix-annexes{display:flex;flex-wrap:wrap;gap:.3rem}
.loc-choix-annexes > li{flex:0 0 auto}
.loc-choix .loc-choix-annexes button,.loc-ample .loc-choix .loc-choix-annexes button{width:auto;gap:.4rem;border:1px solid var(--color-svv-line);border-radius:999px;
  min-height:36px;padding:4px 12px;font-size:.85rem}
.loc-recap-lots ul{margin:0;padding-left:1.2rem;display:flex;flex-direction:column;gap:4px}
.loc-garantit{border:0;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:4px 14px;align-items:center;min-width:0}
.loc-garantit legend{font-weight:700;padding:0;float:left;margin-right:6px}
.loc-garantit-choix{display:inline-flex;align-items:center;gap:8px;min-height:44px;cursor:pointer;overflow-wrap:anywhere}
.loc-garantit-choix input{width:22px;height:22px;flex:0 0 auto}
.loc-contact-de select{min-height:44px}
.loc-collant .loc-enregistrer-envoyer{width:auto;white-space:normal;text-align:center}
@media (max-width:760px){ .loc-collant .loc-enregistrer-envoyer{flex:1 1 100%;order:3} }
.loc-apres-enregistrer{display:flex;flex-direction:column;gap:10px;padding:14px;border:1.5px solid var(--color-svv-line-strong);border-radius:14px}
`;

/**
 * AUCUN ACCENT GRAVE DANS CE LITTERAL. Arno (24/10/2026) — le bouton « Caractéristiques du bien loué » sur la ligne du titre du bloc 3,
 * a droite : le titre reste l'enfant direct de la section (`.loc-section > h3`) ; la section passe en grille a deux colonnes, tout le
 * reste sur la largeur. Au telephone, le bouton passe sous le titre, a droite.
 */
export const CSS_BOUTON_BIEN = `
.loc-section.loc-section--bouton-bien{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:12px;row-gap:18px;align-items:center}
.loc-section--bouton-bien > *:not(h3):not(.loc-bouton-bien){grid-column:1 / -1}
.loc-section--bouton-bien > .loc-bouton-bien{justify-self:end;width:auto;margin:0;min-height:44px}
.loc-bouton-bien[aria-disabled="true"],.loc-bouton-compact[aria-disabled="true"]{opacity:.55;cursor:not-allowed}
/* 🔴 Arno (25/10/2026) — dossier incomplet : les deux boutons d’enregistrement inactifs (le clic explique quoi compléter). */
.loc-collant .svv-btn[aria-disabled="true"]{opacity:.55;cursor:not-allowed}
@media (max-width:520px){ .loc-section--bouton-bien > .loc-bouton-bien{grid-column:1 / -1} }
`;

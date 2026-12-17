'use client';

import { categorieDeLaPosition, categorieDuLien, configDeDepart, legendeDeLaCategorie, ordreDesBandes, type CleSuiviCategories, type ConfigCategories } from '../../../../lib/suivis/categoriesSuivi';
import { useRaccourcisInitiaux } from './RaccourcisInitiaux';
import { positionDeLaLigneSuivi, vocabulaireDuSuivi } from '../../../../lib/suivis/positionsSuivi';
import { MOT_CATEGORIE_ALERTE } from '../../../../lib/suivis/libelleAlerte';
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CSS_LOCATION_ECRANS } from './commun';
import { CSS_VINGT_POURCENT, PhraseEchanges } from './VingtPourcent';
import { AUCUN_PROPRIETAIRE_EN_FICHE, biensEnAttenteTf, lienMailEntretienGestion, PlafondCtx, useMailEntretien } from './MailEntretien';
import { Coordonnees } from './VingtPourcent';
import type { MailVingt } from './MailVingtPourcent';
import { LIBELLES_RESULTAT_APPEL, libelleModeleEntretien, MODELE_DEMANDE_PROPRIETAIRE, MODELES_ENTRETIEN, MODELES_VERS_PROPRIETAIRES, texteInformationProprietaire, texteRemerciementLocataire, modeleSuiteAppel, repereFactureRecue, type CleModeleEntretien } from '../../../../lib/location/mailEntretien';
import { cheminDossierEntretien } from '../../../../lib/location/driveEntretien';
import { phraseDernierMailEchange } from '../../../../lib/location/vingtPourcent';
import { ecrireEtatEntretiens, lireEtatEntretiens, type EtatEcranEntretiens } from '../../../../lib/location/etatEcranEntretiens';
import { avecRetour } from '../../../../lib/navigation/retour';
import { CONFIG_ENTRETIENS, configDuSuivi, quinzeOctobreProchain, type ConfigSuivi } from '../../../../lib/suivis/configSuivis';
import { categorieDesEcheances, classerLignesSuivi, filtrerLignesSuivi, premiereOccurrenceAPartirDe, statutEcheanceSuivi } from '../../../../lib/suivis/moteurSuivi';
import { libelleModeleSuivi, modeleSuiteAppelSuivi, texteInformationSuivi, texteRemerciementSuivi, type CleSuiviAnnuel } from '../../../../lib/suivis/modelesSuivis';
import { mentionAvisNonRecu } from '../../../../lib/suivis/calendrierTaxeFonciere';
import { CSS_BOUTON_VINGT_POURCENT } from './BoutonVingtPourcent';
import { BandeauModuleInactif, InterrupteurModule, PastilleInactive, useModuleActif, useModuleInactif } from './InterrupteurModule';
import { BoutonModeSuivi } from './CartoucheMode';

/**
 * 🔴🔴 (Arno, 01/12/2026, 21h28) LE SUIVI QUE L'ÉCRAN MONTRE (le moteur commun) : posé par `EcranEntretiens`, lu par la ligne, la saisie de date,
 * « Justificatif reçu » et « Noter un appel ». Absent : les Entretiens. Les règles ci-dessous appellent le moteur avec les réglages du suivi — pour les
 * Entretiens, exactement les fonctions d'avant (mêmes résultats).
 */
const SuiviCtx = createContext<ConfigSuivi>(CONFIG_ENTRETIENS);
/** 🔴🔴 (Arno, 02/12/2026, 10h42 — 3a) les lignes de l'écran : un mail taxe foncière liste tous les biens en attente du propriétaire */
const AUCUNE_LIGNE: readonly LigneEntretien[] = [];
const LignesCtx = createContext<readonly LigneEntretien[]>(AUCUNE_LIGNE);
/** 🔴🔴 (Arno, 03/12/2026) la catégorie AFFICHÉE d'une ligne : les catégories et périodes réglées (la même fonction que le serveur, ses compteurs et l'éditeur). */
const categoriesDe = (cfg: ConfigSuivi, d: { categories?: ConfigCategories } | null): ConfigCategories => d?.categories ?? configDeDepart(cfg.cle as CleSuiviCategories);
const bandeDe = (cfg: ConfigSuivi, cats: ConfigCategories, l: Pick<LigneEntretien, 'echeances'>, j: string): string => categorieDeLaPosition(positionDeLaLigneSuivi(cfg.cle as CleSuiviCategories, l, j), cats);
const statutDe = (cfg: ConfigSuivi, e: Parameters<typeof statutEcheance>[0], j: string): StatutEcheance => statutEcheanceSuivi(e, j, cfg.regles.joursAlerte);
const categorieDe = (cfg: ConfigSuivi, l: Pick<LigneEntretien, 'echeances'>, j: string): StatutEcheance => categorieDesEcheances(l.echeances, j, cfg.regles.joursAlerte);
const libelleDe = (cfg: ConfigSuivi, e: { sorte: string; nom: string | null }): string => cfg.libelleEcheance(e);
const suiviAnnuel = (cfg: ConfigSuivi): CleSuiviAnnuel | null => (cfg.cle === 'entretiens' ? null : cfg.cle);
/** Le libellé d'un modèle, quelle que soit la bibliothèque du suivi. */
const libelleModeleDe = (cfg: ConfigSuivi, m: string | null): string => (suiviAnnuel(cfg) === null ? libelleModeleEntretien(m) : libelleModeleSuivi(suiviAnnuel(cfg)!, m));
/** Le corps d'une écriture : le geste et le suivi. */
const corpsDe = (cfg: ConfigSuivi, x: Record<string, unknown>): string => JSON.stringify({ ...x, ...cfg.corpsEcriture });
export { LIBELLES_RESULTAT_APPEL };
import { BlocCategorieSuivi, CarteLigneSuivi, type TonCompteur } from './SuiviCartes';
import { FenetreCarte } from '../gestion/CartesPersonnes';
import { ListeChoix } from './ListeChoix';
import { ChampPeriodicite } from './EntretienBien';
import { PastilleBloc } from '../_composants/PastilleBloc';
import { ApercuFichierDrive } from '../gestion/ApercuFichierDrive';
import { PARENT_PIECES_CONVERSATION } from '../../../../lib/gestion/piecesConversation';
import { formulePour } from '../../../../lib/gestion/mailSyndic';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
// 🔴🔴 (Arno, 17/12/2026, 2e lot) une clé par clic pour « Justificatif reçu » avec « Prévenir » (des mails mis en file) et sa reprise si le serveur n'est pas atteint
import { nouvelleCleGeste } from '../../../../lib/gestion/gesteIdempotent';
import { MOTIF_ARRET_REPRISE, requeteAvecReprise } from '../../../../lib/gestion/gesteReprise';
import { LignesGesteReprise, useGesteAvecReprise, type AvecReprise } from './GesteAvecReprise';
import { libelleEntretien, libellePeriodicite, PERIODICITE_DEFAUT } from '../../../../lib/location/entretien';
import { TEINTES_CATEGORIES_SUIVI } from '../../../../lib/suivis/couleursCategories';
import { allerALaConversation, CSS_ENVELOPPE, EnveloppeLigne } from './EnveloppeConversation';
import { ChampAnneeAvis, ChampMontantTf, CSS_TAXE_FONCIERE, MOTIF_ANNEE_A_CONFIRMER, anneeAConfirmer, useLectureTf } from './BlocTaxeFonciere';
import { REGLAGE_ANNEE_TF_DEFAUT, jourDeLEcran, montantTfFr, verifierSaisieTf } from '../../../../lib/location/taxeFonciere';
import {
  categorieLigne, dateLimiteLigne, echeanceRetenue, classerEntretiens, filtrerEntretiens, mentionEcheance, nouvelleDateAnniversaire, ORDRE_CATEGORIES_ENTRETIEN, statutEcheance, TITRES_CATEGORIES_ENTRETIEN,
  type LigneEntretien, type StatutEcheance, type SuiviEntretiensLu,
} from '../../../../lib/location/suiviEntretien';

/**
 * ══ 🔴🔴 « ENTRETIENS » — LE SUIVI DES ENTRETIENS (Arno, 01/12/2026, 11h34) ══════════════════════════════════════════════════════════════════════
 * « un suivi un peu à l'image de celui que l'on a créé pour le suivi des "20 % à restituer" […] une cohérence de suivi avec une catégorie alerte ».
 * Les enveloppes du 20 % (`SuiviCartes` : blocs colorés, compteurs, cartes de ligne) et sa feuille de style ; une ligne par locataire en place d'un bien
 * en gestion dont « Entretien à prévoir » = Oui. « Facture reçue » : la date de réalisation et la facture (une pièce jointe d'un mail du bien, ou un
 * fichier téléversé) ; la nouvelle date anniversaire = réalisation + périodicité. Le même écran sert la Location et la Gestion (une seule route).
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` (les types du dépôt seulement).
 */
/** Les écritures (« Facture reçue ») : droit Location, comme les gestes du 20 %. */
export const API_ENTRETIENS = '/api/admin/location/entretiens';
/** Les lectures : la route de la tuile (Location, ou Gestion en lecture seule), comme le 20 % — jamais la route de la Location depuis la Gestion. */
export const API_LECTURE_LOCATION = '/api/admin/location';
export const TITRE_ENTRETIENS = CONFIG_ENTRETIENS.titre;
const dateFr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
/** L'année en cours (Paris) : celle du dossier Drive d'un entretien. */
const anneeCourante = (): number => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric' }).format(new Date()));

/** La teinte de chaque catégorie : les jetons du 20 % (rouge, orange, attente, faites) ; « Date à renseigner » : sans teinte, comme « Dates manquantes ». */
// 🔴 (03/12/2026) la table des teintes vit dans `couleursCategories.ts` : la SEULE source (les pastilles de catégorie des modèles la lisent aussi)
export const TEINTES_ENTRETIEN: Readonly<Record<StatutEcheance, string | null>> = TEINTES_CATEGORIES_SUIVI;
// 🔴 (Arno, 01/12/2026, 13h00) « Date à renseigner » : pastille ROUGE dès 1 locataire (le style de « Alerte ») ; à 0, neutre — la teinte du bloc ne change pas
const TON_COMPTEUR: Record<StatutEcheance, TonCompteur> = { depasse: 'rouge', alerte: 'rouge', a_venir: null, date_a_renseigner: 'rouge', a_jour: 'vert' };
/** La bordure rouge « à faire » du 20 % : Dépassé et Alerte seulement (« Les couleurs de catégorie ne changent pas »). */
const BORDURE_A_FAIRE: ReadonlySet<StatutEcheance> = new Set(['depasse', 'alerte']);
/** Le ton du compte à rebours d'une échéance : les classes `vgp-rebours--*` du 20 % (rouge, normal, gris), et l'orange de l'alerte. */
const CLASSE_REBOURS: Record<StatutEcheance, string> = { depasse: 'vgp-rebours vgp-rebours--rouge', alerte: 'vgp-rebours ent-rebours--orange', a_venir: 'vgp-rebours ent-rebours--neutre',
  date_a_renseigner: 'vgp-rebours vgp-rebours--gris', a_jour: 'vgp-rebours ent-rebours--vert' };

/**
 * Les catégories dépliées à l'ouverture de l'écran : 🔴 (Arno, 01/12/2026, 14h59, remplace ce3bade9) « les 5 lignes doivent être fermées par défaut » —
 * AUCUNE. Gestion et Location (le même écran). Seule exception : l'ouverture par le lien d'une alerte (F2) déplie la catégorie et la ligne visées.
 */
export const CATEGORIES_DEPLIEES_ENTRETIEN: readonly StatutEcheance[] = [];

/** La pastille du bouton (Date à renseigner + Dépassé + Alerte), CALCULÉE PAR LE SERVEUR : lue une fois ; aucune pendant la lecture, ni en échec, ni à 0. */
export function usePastilleEntretiens(api: string = API_LECTURE_LOCATION): number {
  return useBoutonEntretiens(api).pastille;
}
/**
 * 🔴🔴 (Arno, 01/12/2026, 17h29) la pastille ET la coloration du bouton « Entretiens » : `alerte` dès qu'au moins un locataire ou propriétaire est en
 * « Entretien dépassé » — la trame rouge partagée de « 20 % à restituer » en alerte (`.trame-alerte`). Calculé par le SERVEUR (mêmes compteurs) ; pendant la
 * lecture ou en échec : l'aspect normal, sans pastille.
 */
export function useBoutonEntretiens(api: string = API_LECTURE_LOCATION, config: ConfigSuivi = CONFIG_ENTRETIENS): { pastille: number; alerte: boolean } {
  // 🔴 (Arno, 05/12/2026, audit de la lenteur) la valeur du premier rendu serveur (accueil Location) : pas de lecture au premier affichage
  const initial = useRaccourcisInitiaux()?.suivis[config.parametrePastille] ?? null;
  const [n, setN] = useState(initial !== null ? { pastille: Math.max(0, initial.pastille), alerte: initial.depasse > 0 } : { pastille: 0, alerte: false });
  const dejaLu = initial !== null;
  useEffect(() => {
    let vivant = true;
    const nombre = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);
    const lire = (): void => {
      fetch(`${api}?${config.parametrePastille}=1`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: { pastille?: unknown; depasse?: unknown } }>)
        .then((d) => { if (vivant && d.etat === 'ok' && d.data !== undefined) setN({ pastille: nombre(d.data.pastille), alerte: nombre(d.data.depasse) > 0 }); })
        .catch(() => { /* sans pastille */ });
    };
    if (!dejaLu) lire();
    // 🔴 (17h29) une saisie de l'écran (date anniversaire) : la pastille et la coloration se relisent aussitôt
    window.addEventListener(config.evenementModifie, lire);
    return () => { vivant = false; window.removeEventListener(config.evenementModifie, lire); };
  }, [api, config, dejaLu]);
  return n;
}

/** Prévient les boutons « Entretiens » de la page (pastille, coloration) qu'une donnée vient de changer. */
export const annoncerEntretiensModifies = (config: ConfigSuivi = CONFIG_ENTRETIENS): void => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(config.evenementModifie)); };
export const MESSAGE_DATE_ENREGISTREE = 'Date anniversaire et périodicité enregistrées dans les caractéristiques du bien';
/** « 3 entretiens en alerte ou dépassés ». PUR. */
export const detailPastilleEntretiens = CONFIG_ENTRETIENS.detailPastille;
export const INFOBULLE_ENTRETIENS = CONFIG_ENTRETIENS.infobulle;

/**
 * 🔴🔴 (Arno, 01/12/2026, 21h28) un suivi annuel dans la ligne de titre de la Location, après « Entretiens » : le même bouton (pastille, trame rouge s'il y a
 * un dépassé, infobulle), sa page pleine.
 */
export function BoutonSuivi({ suivi, seulementActif = false }: { suivi: CleSuiviAnnuel;
  /** 🔴🔴 Arno (05/12/2026) — l'accueil Location : visible seulement avec au moins une ligne à traiter (la pastille du suivi), même inactif */ seulementActif?: boolean }) {
  // la clé seulement (la page de la Location est un composant serveur : une configuration porte des fonctions)
  const config = configDuSuivi(suivi) ?? CONFIG_ENTRETIENS;
  const { pastille: n0, alerte: a0 } = useBoutonEntretiens(API_LECTURE_LOCATION, config);
  // 🔴🔴 (Arno, 02/12/2026, 10h34) module INACTIF : la pastille grise à croix, plus de coloration rouge d'alerte
  const inactif = useModuleInactif(config.cle);
  const n = inactif ? 0 : n0; const alerte = !inactif && a0;
  // 🔴🔴 (Arno, 05/12/2026) l'accueil : seulement un suivi « Actif » ET avec au moins une ligne à traiter
  const actif = useModuleActif(config.cle);
  if (seulementActif && (actif !== true || n0 === 0)) return null;
  return (
    <a className={`svv-btn svv-btn-outline gst-btn bvp${alerte ? ' trame-alerte' : ''}`} href={config.pagePleine} data-bouton-suivi={config.cle}
      data-ent-bouton-alerte={alerte ? '1' : '0'} title={inactif ? `${config.infobulle} — suivi inactif` : config.infobulle} aria-label={inactif ? `${config.titre} — suivi inactif` : n > 0 ? `${config.titre} — ${config.detailPastille(n)}` : config.titre}>
      <span>{config.titre}</span>
      <span className="bvp-plein" aria-hidden="true">⤢</span>
      {inactif && <PastilleInactive module={config.cle} />}
      {n > 0 && <span className="bvp-pastille" data-pastille-suivi={n} aria-hidden="true" title={config.detailPastille(n)}>{n}</span>}
      <style>{CSS_BOUTON_VINGT_POURCENT}</style>
    </a>
  );
}

/** Le bouton de la ligne de titre de la Location, à côté de « 20 % à restituer » (la Location n'a pas de colonne de gauche). */
export function BoutonEntretiens({ seulementActif = false }: { seulementActif?: boolean } = {}) {
  const { pastille: n0, alerte: a0 } = useBoutonEntretiens();
  // 🔴🔴 (Arno, 02/12/2026, 10h34) module INACTIF : la pastille grise à croix, plus de coloration rouge d'alerte
  const inactif = useModuleInactif('entretiens');
  const n = inactif ? 0 : n0; const alerte = !inactif && a0;
  // 🔴🔴 (Arno, 05/12/2026) l'accueil : seulement un suivi « Actif » ET avec au moins une ligne à traiter
  const actif = useModuleActif('entretiens');
  if (seulementActif && (actif !== true || n0 === 0)) return null;
  return (
    <a className={`svv-btn svv-btn-outline gst-btn bvp${alerte ? ' trame-alerte' : ''}`} href="/admin/location/entretiens" data-bouton-entretiens
      data-ent-bouton-alerte={alerte ? '1' : '0'} title={inactif ? `${INFOBULLE_ENTRETIENS} — suivi inactif` : INFOBULLE_ENTRETIENS}
      aria-label={inactif ? `${TITRE_ENTRETIENS} — suivi inactif` : n > 0 ? `${TITRE_ENTRETIENS} — ${detailPastilleEntretiens(n)}` : TITRE_ENTRETIENS}>
      <span>{TITRE_ENTRETIENS}</span>
      <span className="bvp-plein" aria-hidden="true">⤢</span>
      {inactif && <PastilleInactive module="entretiens" />}
      {n > 0 && <span className="bvp-pastille" data-pastille-entretiens={n} aria-hidden="true" title={detailPastilleEntretiens(n)}>{n}</span>}
      <style>{CSS_BOUTON_VINGT_POURCENT}</style>
      {/* à côté de « 20 % à restituer » : un écart de 12 px ; au téléphone, à la ligne si la place manque */}
      <style>{'.svv-page-actions:has([data-bouton-entretiens]){display:inline-flex;flex-wrap:wrap;gap:12px;justify-content:flex-end}'}</style>
    </a>
  );
}

/**
 * 🔴 (lot E2) arrivé de la Location par « Envoyer un mail » : la ligne (`entretienMail`) ; 🔴 (lot F2) arrivé par le bouton de l'alerte au service gestion :
 * la ligne ET le rang (`entretienRang`, la fenêtre s'ouvre sur le modèle de ce rang). Lus une fois, puis retirés de l'adresse. PUR (hors l'adresse).
 */
export function lienInitial(recherche: string): { cle: string; rang: number | null; modele?: CleModeleEntretien | null; proprietaireId?: number } | null {
  const p = new URLSearchParams(recherche);
  const v = p.get('entretienMail');
  // 🔴 (16h20) « 7-12 » : un locataire ; « 7-p12 » : le propriétaire d'un bien vacant
  if (v === null || !/^\d+-p?\d+$/.test(v)) return null;
  const r = Number(p.get('entretienRang'));
  // 🔴 (01/12/2026, 15h54) un modèle désigné (« Suite à un appel », depuis la Location) : lu strictement dans la liste des modèles
  const m = p.get('entretienModele');
  // 🔴 (18h04) + « Demande au propriétaire » (le bouton du mail « Date d'entretien à renseigner »)
  // 🔴 (Arno, 01/12/2026, 21h04) + les deux « Suite à appel » au propriétaire (la proposition après « Noter un appel », interlocuteur Propriétaire)
  const modele = m !== null && ([...MODELES_ENTRETIEN, MODELE_DEMANDE_PROPRIETAIRE].some((x) => x.cle === m) || MODELES_VERS_PROPRIETAIRES.includes(m as CleModeleEntretien)) ? m as CleModeleEntretien : null;
  // … et le propriétaire de l'appel (la proposition ne s'adresse qu'à lui) : un entier, seulement avec un modèle au propriétaire
  const pr = p.get('entretienProprietaire');
  const proprietaireId = modele !== null && MODELES_VERS_PROPRIETAIRES.includes(modele) && pr !== null && /^[1-9]\d{0,15}$/.test(pr) && Number.isSafeInteger(Number(pr)) ? Number(pr) : null;
  return { cle: v, rang: Number.isInteger(r) && r >= 1 && r <= 999 ? r : null, ...(modele !== null ? { modele } : {}), ...(proprietaireId !== null ? { proprietaireId } : {}) };
}
const lireMailInitial = (): ReturnType<typeof lienInitial> => {
  if (typeof window === 'undefined') return null;
  const u = new URL(window.location.href);
  const l = lienInitial(u.search);
  if (!u.searchParams.has('entretienMail') && !u.searchParams.has('entretienRang')) return null;
  u.searchParams.delete('entretienMail'); u.searchParams.delete('entretienRang'); u.searchParams.delete('entretienModele'); u.searchParams.delete('entretienProprietaire');
  window.history.replaceState(window.history.state, '', `${u.pathname}${u.search}${u.hash}`);
  return l;
};

/**
 * `mail` (lot E2, « Envoyer un mail ») : absent = l'écran de la Location (le bouton mène à la Gestion) ; `null` = la Gestion sans droit d'envoi (bouton
 * inactif, dit pourquoi) ; sinon le contexte du module d'envoi de la Gestion — la règle du 20 %.
 */
/** 🔴🔴 (Arno, 01/12/2026, 21h28) `config` : le suivi que l'écran montre (le moteur commun) ; absent : les Entretiens, comme avant. */
export function EcranEntretiens({ api, retour, mail, config = CONFIG_ENTRETIENS }: { api: string; retour?: ReactNode; mail?: MailVingt | null; config?: ConfigSuivi }) {
  const [lien] = useState(lireMailInitial);
  const mailInitial = lien?.cle ?? null;
  const [appel, setAppel] = useState<LigneEntretien | null>(null);
  const [choixDrive, setChoixDrive] = useState<LigneEntretien | null>(null);
  // 🔴🔴 (Arno, 01/12/2026, 15h54) après « Noter un appel » : proposer le mail « Suite à un appel » prérempli ; la demande d'ouverture passée à la ligne
  const [proposition, setProposition] = useState<{ l: LigneEntretien; modele: CleModeleEntretien; proprietaire?: { id: number; nom: string } } | null>(null);
  const [demandeMail, setDemandeMail] = useState<{ cle: string; modele: CleModeleEntretien; n: number; proprietaireId?: number } | null>(null);
  /**
   * 🔴🔴 (Arno, 01/12/2026, option 1) LE BOUTON « DRIVE » : le serveur trouve (ou crée une fois) « 6 Entretien › {entretien} › {année en cours} » dans le bail
   * du locataire, puis le dossier s'ouvre dans un nouvel onglet (ouvert AVANT la réponse : jamais bloqué par le navigateur). Plusieurs entretiens : on choisit.
   */
  const ouvrirDrive = async (l: LigneEntretien, entretienId: number): Promise<void> => {
    const onglet = typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null;
    try {
      const r = await fetch(config.apiEcriture, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' },
        body: corpsDe(config, { action: 'dossier-drive', lotId: l.lotId, locataireId: l.locataire.locataireId, entretienId }) });
      const d = await r.json().catch(() => ({})) as { etat?: string; motif?: string; data?: { lien: string; chemin: string; crees: string[] } };
      if (d.etat === 'ok' && d.data) {
        if (onglet !== null) onglet.location.href = d.data.lien;
        setMessage(`${config.cle === 'entretiens' || config.destinataire === 'locataire' ? 'Drive du bail' : 'Drive du bien'} — ${d.data.chemin}${d.data.crees.length > 0 ? ` (créé : ${d.data.crees.join(', ')})` : ''}`);
        return;
      }
      onglet?.close();
      setMessage(d.motif ?? (r.status === 403 ? 'Accès refusé : droit « Location » nécessaire.' : 'Le dossier Drive n’a pas pu être ouvert.'));
    } catch { onglet?.close(); setMessage('Le dossier Drive n’a pas pu être ouvert : le serveur n’a pas répondu.'); }
  };
  const ouvrirDriveLigne = (l: LigneEntretien): void => {
    // 🔴 (16h20) un bien vacant n'a pas de bail en cours : le dossier de l'entretien est celui du bail (il s'ouvrira avec le prochain locataire)
    if (l.pour === 'proprietaire' && config.destinataire === 'locataire') { setMessage(config.textes.driveVacant); return; }
    if (l.echeances.length === 1) void ouvrirDrive(l, l.echeances[0].entretienId); else setChoixDrive(l);
  };
  const [lu, setLu] = useState<{ etat: 'charge' } | { etat: 'erreur'; message: string } | { etat: 'ok'; data: SuiviEntretiensLu }>({ etat: 'charge' });
  const [version, setVersion] = useState(0);
  const [recherche, setRecherche] = useState('');
  const [ouverts, setOuverts] = useState<ReadonlySet<string>>(new Set(CATEGORIES_DEPLIEES_ENTRETIEN));
  /**
   * 🔴🔴 (Arno, 01/12/2026, 16h59) « revenir directement d'où je suis parti, c'est-à-dire l'écran Entretiens, dans l'état où je l'ai quitté (déployé du premier
   * niveau ou totalement déployé) » : les lignes dépliées et leurs blocs vivent ici, et tout l'état s'écrit dans l'adresse (`etatEcranEntretiens`) — le
   * « ← Retour » de la fiche et le bouton « précédent » du navigateur y ramènent. Lu au montage (après l'hydratation : le rendu du serveur ne change pas).
   */
  const [lignesOuvertes, setLignesOuvertes] = useState<ReadonlySet<string>>(() => new Set(mailInitial !== null ? [mailInitial] : []));
  const [blocsOuverts, setBlocsOuverts] = useState<ReadonlyMap<string, ReadonlySet<string>>>(new Map());
  const [etatLu, setEtatLu] = useState(false);
  const defilementAuRetour = useRef<number | null>(null);
  useEffect(() => {
    const e = lireEtatEntretiens(window.location.search);
    if (e.categories.size > 0) setOuverts(e.categories);
    if (e.lignes.size > 0) setLignesOuvertes((s) => new Set([...s, ...e.lignes]));
    if (e.blocs.size > 0) setBlocsOuverts(e.blocs);
    if (e.recherche !== '') { setRecherche(e.recherche); depliesPendantRecherche.current = new Set(e.lignes); } // dépliées pendant la recherche, avant le départ
    defilementAuRetour.current = e.defilement;
    setEtatLu(true);
  }, []);
  const etatCourant = (defilement: number | null): EtatEcranEntretiens => ({ categories: ouverts, lignes: lignesOuvertes, blocs: blocsOuverts, recherche, defilement });
  const adresseIci = (defilement: number | null): string =>
    `${window.location.pathname}${ecrireEtatEntretiens(window.location.search, etatCourant(defilement))}${window.location.hash}`;
  useEffect(() => {
    if (!etatLu) return;
    const vers = adresseIci(null);
    if (vers !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(window.history.state, '', vers);
  }, [etatLu, ouverts, lignesOuvertes, blocsOuverts, recherche]); // eslint-disable-line react-hooks/exhaustive-deps
  /** « Fiche du bien » : l'adresse de départ (l'état ET le défilement), notée aussi dans l'historique (le bouton « précédent » y ramène). */
  const retourIci = (): string => {
    const vers = adresseIci(window.scrollY);
    window.history.replaceState(window.history.state, '', vers);
    return vers;
  };
  /**
   * 🔴🔴 (Arno, 01/12/2026, 16h59) « lorsque j'efface tous les caractères du champ de recherche, toutes les catégories restent ouvertes ; il faut que toutes
   * les catégories soient fermées par défaut » : le champ redevenu vide replie les cinq catégories (la recherche les ouvrait, et leur ouverture était notée)
   * et les lignes dépliées pendant la recherche. Pendant la saisie : le tri et le dépliage ne changent pas.
   */
  const depliesPendantRecherche = useRef<Set<string>>(new Set());
  const changerRecherche = (v: string): void => {
    if (recherche.trim() !== '' && v.trim() === '') {
      const replier = depliesPendantRecherche.current;
      setOuverts(new Set());
      setLignesOuvertes((s) => new Set([...s].filter((c) => !replier.has(c))));
      setBlocsOuverts((m) => new Map([...m].filter(([c]) => !replier.has(c))));
      depliesPendantRecherche.current = new Set();
    }
    setRecherche(v);
  };
  const basculerLigne = (cle: string, o: boolean): void => {
    if (o && recherche.trim() !== '') depliesPendantRecherche.current.add(cle);
    setLignesOuvertes((s) => { if (s.has(cle) === o) return s; const n = new Set(s); if (o) n.add(cle); else n.delete(cle); return n; });
    if (!o) setBlocsOuverts((m) => { if (!m.has(cle)) return m; const n = new Map(m); n.delete(cle); return n; });
  };
  const noterBlocs = (cle: string, b: ReadonlySet<string>): void => setBlocsOuverts((m) => new Map(m).set(cle, b));
  const [facture, setFacture] = useState<{ l: LigneEntretien; piece: NonNullable<LigneEntretien['piecesRecues']>[number] | null } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // 🔴 (Arno, 01/12/2026, 20h23) après l'enregistrement d'une date : la fenêtre « Date enregistrée » (elle porte le message, à la place du bandeau)
  const [dateEnregistree, setDateEnregistree] = useState<DateEnregistree | null>(null);
  useEffect(() => {
    let vivant = true;
    fetch(`${api}?${config.parametreLecture}=1&v=${version}`, { cache: 'no-store' })
      .then(async (r) => ({ statut: r.status, d: await r.json() as { etat?: string; data?: SuiviEntretiensLu; message?: string } }))
      .then(({ statut, d }) => {
        if (!vivant) return;
        if (d.etat === 'ok' && d.data) {
          setLu({ etat: 'ok', data: d.data });
          // la ligne visée par « Envoyer un mail » : sa catégorie s'ouvre
          const vise = mailInitial === null ? undefined : d.data.lignes.find((x) => x.cle === mailInitial);
          if (vise !== undefined) { const k = bandeDe(config, categoriesDe(config, d.data), vise, d.data.aujourdhui); setOuverts((s) => (s.has(k) ? s : new Set([...s, k]))); }
        }
        else setLu({ etat: 'erreur', message: statut === 403 ? 'Accès refusé.' : d.message ?? 'Lecture impossible.' });
      })
      .catch(() => { if (vivant) setLu({ etat: 'erreur', message: 'Lecture impossible : le serveur n’a pas répondu.' }); });
    return () => { vivant = false; };
  }, [api, version, config]); // eslint-disable-line react-hooks/exhaustive-deps
  // le défilement du départ, rendu quand la liste est là et assez haute (au plus ~6 s), une fois
  useEffect(() => {
    const cible = defilementAuRetour.current;
    if (lu.etat !== 'ok' || cible === null) return;
    defilementAuRetour.current = null;
    let essais = 0;
    const t = window.setInterval(() => {
      essais += 1;
      if (document.documentElement.scrollHeight - window.innerHeight >= cible - 2) window.scrollTo(0, cible);
      if (Math.abs(window.scrollY - cible) < 3 || essais > 60) window.clearInterval(t);
    }, 100);
    return () => window.clearInterval(t);
  }, [lu.etat]);
  const ouvert = (k: string) => ({ ouvert: ouverts.has(k) || recherche.trim() !== '', onBasculer: (o: boolean) => setOuverts((s) => {
    if (s.has(k) === o) return s;
    const n = new Set(s); if (o) n.add(k); else n.delete(k); return n;
  }) });
  return (
    <SuiviCtx.Provider value={config}><PlafondCtx.Provider value={lu.etat === 'ok' ? lu.data.plafond ?? null : null}>
    <LignesCtx.Provider value={lu.etat === 'ok' ? lu.data.lignes : AUCUNE_LIGNE}>
    <div className="loc-page vgp ent" data-ecran-entretiens data-ecran-suivi={config.cle}>
      <style>{CSS_LOCATION_ECRANS + CSS_VINGT_POURCENT + CSS_ENTRETIENS + CSS_ENVELOPPE + CSS_TAXE_FONCIERE}</style>
      {retour}
      <header className="svv-page-head">
        {/* 🔴🔴 (Arno, 02/12/2026, 10h34) le bouton coulissant du module, en haut à droite : « Actif » (vert) / « Inactif » (rouge) */}
        <div className="svv-page-head-ligne"><h1 className="svv-page-title">{config.titre}</h1>
          {/* 🔴🔴 (Arno, 04/12/2026) le bouton de mode (menu des quatre modes), à gauche de l'interrupteur « Actif / Inactif », au même format */}
          <span className="ent-tete-droite"><BoutonModeSuivi suivi={config.cle} /><InterrupteurModule module={config.cle} /></span></div>
        <p className="svv-page-sub">{config.sousTitre}</p>
      </header>
      <BandeauModuleInactif module={config.cle} />
      {message !== null && <p className="gst-info" role="status" data-ent-message>{message}</p>}
      {lu.etat === 'charge' ? <p className="loc-muet" role="status">Lecture…</p>
        : lu.etat === 'erreur' ? <p className="cp-refus" role="alert">{lu.message}</p> : (() => {
          const d = lu.data;
          if (!d.disponible) return <p className="loc-alerte loc-alerte--orange" role="status">Mise à jour de la base à appliquer (migration 379) : le suivi des entretiens se remplira dès qu’elle le sera.</p>;
          const vues = config.cle === 'entretiens' ? filtrerEntretiens(d.lignes, recherche)
            : filtrerLignesSuivi(d.lignes, recherche, (l) => [l.logement ?? '', l.locataire.nom, ...l.colocataires, String(l.lotCle ?? '')].join(' '));
          // 🔴🔴 (Arno, 03/12/2026) les bandes VIENNENT de la configuration réglée : nom, couleur, ordre, compteur, légende ; le tri à l'intérieur, celui d'avant
          const cats = categoriesDe(config, d);
          const voc = vocabulaireDuSuivi(config.cle as CleSuiviCategories, d.echeanceMoisJour);
          const cleTri = (l: LigneEntretien): string => (config.cle === 'entretiens' ? `${dateLimiteLigne(l) ?? '9999-99-99'}|${l.logement ?? ''}|${l.locataire.nom}`
            : `${l.echeances[0]?.dateAnniversaire ?? '9999-99-99'}|${l.logement ?? ''}|${l.locataire.nom}`);
          const cl: Record<string, LigneEntretien[]> = Object.fromEntries(ordreDesBandes(cats).map((k) => [k.id, [] as LigneEntretien[]]));
          for (const l of vues) cl[bandeDe(config, cats, l, d.aujourdhui)].push(l);
          for (const k of Object.keys(cl)) cl[k].sort((a, b) => cleTri(a).localeCompare(cleTri(b), 'fr'));
          // un lien vers une catégorie supprimée ouvre celle qui a reçu ses lignes
          const ouvertsVus = new Set([...ouverts].map((k) => categorieDuLien(cats, k)).filter((k): k is string => k !== null));
          return <>
            {!d.realisationDisponible && <p className="loc-alerte loc-alerte--orange" role="status" data-ent-sans-527>Mise à jour de la base à appliquer (migrations 526 et 527) : « Justificatif reçu » sera disponible dès qu’elle le sera.</p>}
            <div className="vgp-recherche" role="search">
              <input type="search" value={recherche} onChange={(e) => changerRecherche(e.target.value)} placeholder={config.placeholderRecherche}
                aria-label={config.placeholderRecherche} autoComplete="off" data-ent-recherche />
              {recherche !== '' && <button type="button" className="vgp-recherche-effacer" onClick={() => changerRecherche('')} aria-label="Effacer la recherche">×</button>}
            </div>
            {d.lignes.length === 0 && <p className="loc-muet" data-ent-aucun>{config.aucuneLigne}</p>}
            {ordreDesBandes(cats).filter((cat) => !(recherche.trim() !== '' && cl[cat.id].length === 0)).map((cat) => {
              const k = cat.id;
              const t = cat.couleur === 'neutre' ? null : cat.couleur;
              const etat = k === 'date_a_renseigner' || k === 'a_jour';
              const ton = cl[k].length === 0 ? null : k === 'a_jour' ? 'vert' as const : cat.pastille ? 'rouge' as const : null;
              return (
                <BlocCategorieSuivi key={k} classes={`ent-cat--${k}${t === null ? '' : ` vgp-teinte vgp-teinte--${t}`}${!etat && cat.pastille && cl[k].length > 0 ? ' vgp-cat--a-faire' : ''}`}
                  titre={cat.nom} compteur={cl[k].length} ton={ton} ouvert={ouvertsVus.has(k) || recherche.trim() !== ''} onBasculer={ouvert(k).onBasculer}
                  fenetre={cat.legende ? legendeDeLaCategorie(cats, k, voc) : undefined}
                  donnees={{ 'data-ent-categorie': k, 'data-ent-nombre': cl[k].length, ...(t === null ? {} : { 'data-vgp-teinte': t }) }}>
                  {cl[k].length === 0 ? <p className="loc-muet">{config.aucuneDansCategorie}</p>
                    : <ul className="vgp-liste">{cl[k].map((l) => <LigneEntretienCarte key={l.cle} l={l} aujourdhui={d.aujourdhui} categorie={categorieDe(config, l, d.aujourdhui)}
                      peutFacturer={d.realisationDisponible} onFacture={(x, piece = null) => setFacture({ l: x, piece })} mail={mail} mailInitial={mailInitial === l.cle}
                      rangInitial={mailInitial === l.cle ? lien?.rang ?? null : null} modeleInitial={mailInitial === l.cle ? lien?.modele ?? null : null}
                      proprietaireInitial={mailInitial === l.cle ? lien?.proprietaireId ?? null : null}
                      demandeMail={demandeMail?.cle === l.cle ? demandeMail : null} onAppel={setAppel} onDrive={ouvrirDriveLigne}
                      ouvert={lignesOuvertes.has(l.cle)} onOuvert={(o) => basculerLigne(l.cle, o)} blocsOuverts={blocsOuverts.get(l.cle)}
                      onBlocs={(b) => noterBlocs(l.cle, b)} retourIci={retourIci}
                      onDateEnregistree={(x) => { setDateEnregistree(x); setVersion((v) => v + 1); annoncerEntretiensModifies(config); }}
                      onRelire={() => setVersion((v) => v + 1)} />)}</ul>}
                </BlocCategorieSuivi>
              );
            })}
          </>;
        })()}
      {dateEnregistree !== null && <FenetreCarte titre="Date enregistrée" onFermer={() => setDateEnregistree(null)} texte={`${config.saisieDate === 'entree' ? 'Date d’entrée enregistrée dans l’occupation et le bail' : MESSAGE_DATE_ENREGISTREE}.`}
        contenu={<dl className="ent-saisie-dl" data-ent-date-enregistree>
          <div><dt>{config.textes.intituleEcheance}</dt><dd>{dateEnregistree.entretien}</dd></div>
          <div><dt>Date retenue pour le rappel</dt><dd>{dateFr(dateEnregistree.date)}</dd></div>
          <div><dt>Catégorie</dt><dd>{config.titresCategories[dateEnregistree.categorie]}</dd></div></dl>}
        boutons={[{ mot: 'Fermer', principal: true, onClic: () => setDateEnregistree(null) }]} />}
      {choixDrive !== null && <FenetreCarte titre={config.textes.driveChoixTitre} onFermer={() => setChoixDrive(null)}
        texte={config.textes.driveChoixTexte}
        boutons={[...choixDrive.echeances.map((e) => ({ mot: libelleDe(config, e), onClic: () => { const l = choixDrive; setChoixDrive(null); void ouvrirDrive(l, e.entretienId); } })),
          { mot: 'Annuler', onClic: () => setChoixDrive(null) }]} />}
      {appel !== null && lu.etat === 'ok' && <FenetreNoterAppel l={appel} aujourdhui={lu.data.aujourdhui} onFermer={(fait, resultat, interlocuteur) => {
        const l = appel; setAppel(null);
        if (fait === null) return;
        setMessage(fait); setVersion((v) => v + 1);
        // « Injoignable » : rien n'est proposé ; sans droit d'écrire (Gestion sans envoi) : rien non plus
        // 🔴 (19h48) la proposition SUIT l'interlocuteur : au propriétaire d'un bien loué, la version « recherche d'information »
        const auProprio = interlocuteur?.sorte === 'proprietaire' ? interlocuteur : null;
        const modele = resultat === undefined ? null : suiviAnnuel(config) !== null ? modeleSuiteAppelSuivi(suiviAnnuel(config)!, resultat) as CleModeleEntretien | null
          : modeleSuiteAppel(resultat, auProprio !== null ? 'proprietaire' : (l.pour ?? 'locataire'), auProprio !== null);
        if (modele !== null && mail !== null) setProposition({ l, modele, ...(auProprio !== null ? { proprietaire: { id: auProprio.id, nom: auProprio.nom } } : {}) });
      }} />}
      {proposition !== null && <FenetreCarte titre={proposition.proprietaire !== undefined || proposition.l.pour === 'proprietaire' ? 'Écrire au propriétaire ?' : 'Écrire au locataire ?'} onFermer={() => setProposition(null)}
        texte={`L’appel est enregistré. Ouvrir le mail « ${libelleModeleDe(config, proposition.modele)} », prérempli pour ${proposition.proprietaire?.nom ?? proposition.l.locataire.nom} ? Rien ne part sans « Envoyer ».`}
        boutons={[{ mot: 'Plus tard', onClic: () => setProposition(null) }, { mot: 'Ouvrir le mail', principal: true, onClic: () => {
          const { l, modele, proprietaire } = proposition; setProposition(null);
          if (mail === undefined) { window.location.assign(lienMailEntretienGestion(l.cle, modele, proprietaire?.id ?? null, config.ecranGestion)); return; } // la Location n'écrit pas : la Gestion, module ouvert
          if (lu.etat === 'ok') { const k = bandeDe(config, categoriesDe(config, lu.data), l, lu.data.aujourdhui); setOuverts((s) => (s.has(k) ? s : new Set([...s, k]))); }
          setDemandeMail((d) => ({ cle: l.cle, modele, n: (d?.n ?? 0) + 1, ...(proprietaire !== undefined ? { proprietaireId: proprietaire.id } : {}) }));
        } }]} />}
      {facture !== null && lu.etat === 'ok' && <FenetreFactureRecue api={api} l={facture.l} pieceInitiale={facture.piece} aujourdhui={lu.data.aujourdhui}
        onFermer={(fait) => { setFacture(null); if (fait !== null) { setMessage(fait); setVersion((v) => v + 1); } }} />}
    </div>
    </LignesCtx.Provider>
    </PlafondCtx.Provider></SuiviCtx.Provider>
  );
}

/** Une ligne : le bien, le locataire (et ses colocataires), chaque entretien et son échéance ; à droite « Facture reçue ». */
function LigneEntretienCarte({ l, aujourdhui, categorie, peutFacturer, onFacture, mail, mailInitial, onRelire, rangInitial = null, onAppel, onDrive, modeleInitial = null, proprietaireInitial = null, demandeMail = null,
  ouvert, onOuvert, blocsOuverts, onBlocs, retourIci, onDateEnregistree }: { l: LigneEntretien; aujourdhui: string; categorie: StatutEcheance;
  /** 🔴 (16h59) dépliée ou non : l'état est celui de l'écran (il s'écrit dans l'adresse) */ ouvert: boolean; onOuvert: (o: boolean) => void;
  blocsOuverts?: ReadonlySet<string>; onBlocs: (b: ReadonlySet<string>) => void; retourIci: () => string;
  /** 🔴 (17h29) une date anniversaire manquante vient d'être enregistrée */ onDateEnregistree: (d: DateEnregistree) => void;
  modeleInitial?: CleModeleEntretien | null; /** 🔴 (21h04) le propriétaire de l'appel, venu par le lien */ proprietaireInitial?: number | null; demandeMail?: { modele: CleModeleEntretien; n: number; proprietaireId?: number } | null;
  rangInitial?: number | null; onAppel?: (l: LigneEntretien) => void; onDrive?: (l: LigneEntretien) => void;
  peutFacturer: boolean; onFacture: (l: LigneEntretien, piece?: NonNullable<LigneEntretien['piecesRecues']>[number] | null) => void;
  mail: MailVingt | null | undefined; mailInitial: boolean; onRelire: () => void }) {
  const cfg = useContext(SuiviCtx);
  const setOuvert = (o: boolean | ((x: boolean) => boolean)): void => onOuvert(typeof o === 'function' ? o(ouvert) : o);
  const lignesDuSuivi = useContext(LignesCtx);
  const { bouton, echanges, module, ouvrirAvecModele } = useMailEntretien(l, aujourdhui, mail, mailInitial, onRelire, rangInitial, modeleInitial, proprietaireInitial, cfg, lignesDuSuivi);
  // 🔴 (Arno, 01/12/2026, 15h54) « Ouvrir le mail » après « Noter un appel » : la ligne se déplie, la fenêtre s'ouvre sur le modèle (rien ne part sans « Envoyer »)
  useEffect(() => {
    if (demandeMail === null) return;
    setOuvert(true); ouvrirAvecModele(demandeMail.modele, demandeMail.proprietaireId ?? null);
    const t = setTimeout(() => document.querySelector(`[data-ent-ligne="${l.cle}"]`)?.scrollIntoView?.({ block: 'start' }), 80);
    return () => clearTimeout(t);
  }, [demandeMail?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  // 🔴 (lot F2) la ligne visée par le lien de l'alerte : amenée à l'écran (une fois)
  useEffect(() => {
    if (!mailInitial) return;
    const t = setTimeout(() => document.querySelector(`[data-ent-ligne="${l.cle}"]`)?.scrollIntoView?.({ block: 'start' }), 80);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 🔴 (point 9) une réponse du locataire avec une pièce jointe : « Pièce jointe reçue — justificatif ? » (14h59), accès direct à « Justificatif reçu » qui la propose
  const pj = (l.piecesRecues ?? []).length > 0 && l.echeances.some((e) => statutDe(cfg, e, aujourdhui) !== 'a_jour') ? l.piecesRecues![0] : null;
  const detailId = useId();
  const adresse = l.logement ?? `Bien ${l.lotId}`;
  return (
    <CarteLigneSuivi classes={`ent-ligne ent-ligne--${categorie}`} donnees={{ 'data-ent-ligne': l.cle, 'data-ent-categorie-ligne': categorie }} ouvert={ouvert}
      onBasculer={() => setOuvert((o) => !o)} detailId={detailId}
      gauche={<>
        <p className="vgp-ligne-adresse vgp-une-ligne" title={adresse} data-ent-adresse>{adresse}</p>
        {/* 🔴 (Arno, 01/12/2026, 16h20) un bien VACANT : le propriétaire à la place du locataire (et l'indivision) */}
        {/* 🔴🔴 (Arno, 01/12/2026, 16h59) bien vacant sans propriétaire en fiche : « Propriétaire à renseigner », en rouge */}
        {l.sansDestinataire === true
          ? <p className="vgp-nom vgp-une-ligne" data-ent-locataire>{cfg.cle !== 'entretiens' && cfg.destinataire === 'proprietaire' ? null /* 🔴 (L7) PNO, taxe foncière : le bien n'est pas forcément vacant */
            : <span className="ent-vacant" data-ent-vacant>Bien vacant — </span>}<span className="ent-a-renseigner" data-ent-proprietaire-a-renseigner>{l.locataire.nom}</span></p>
          : <p className="vgp-nom vgp-une-ligne" data-ent-locataire>{l.pour === 'proprietaire' && (cfg.cle !== 'entretiens' && cfg.destinataire === 'proprietaire'
            ? <span className="ent-vacant" data-ent-proprietaire-ligne>Propriétaire : </span>
            : <span className="ent-vacant" data-ent-vacant>Bien vacant — propriétaire : </span>)}{l.locataire.nom}
          {l.colocataires.length > 0 && <span className="loc-muet"> · {l.pour === 'proprietaire' ? 'indivision avec' : 'colocation avec'} {l.colocataires.join(', ')}</span>}</p>}
        <p className="vgp-ligne-limite ent-echeances" data-ent-echeances>
          {l.echeances.length === 0 ? <span className="vgp-rebours ent-rebours--orange">{cfg.textes.aucuneEcheance}</span>
            : l.echeances.map((e, i) => { const s = statutDe(cfg, e, aujourdhui); return (
              <span key={e.entretienId} className="ent-echeance" data-ent-echeance={e.entretienId} data-ent-statut={s}>{i > 0 && ' · '}
                <strong>{libelleDe(cfg, e)}</strong> <span className={CLASSE_REBOURS[s]}>{mentionEcheance(e, aujourdhui)}</span></span>); })}
        </p>
        {l.locataire.emails.length === 0 && l.sansDestinataire !== true && <p className="ent-sans-email" data-ent-sans-email>adresse e-mail manquante</p>}
        {/* 🔴🔴 (Arno, 01/12/2026, 22h52) « si la réponse est « Non », la ligne affiche « PNO déclarée absente » » */}
        {l.mentionSuivi !== undefined && <p className="ent-sans-email" data-ent-mention-suivi>{l.mentionSuivi}</p>}
        {(l.echanges != null || pj !== null) && <p className="ent-ligne-mails">
          <PhraseEchanges e={l.echanges} />
          {pj !== null && <button type="button" className="ent-pj-recue" disabled={!peutFacturer} data-ent-pj-recue={pj.pieceId}
            title={`« ${pj.nom} »${pj.recuLe !== null ? `, reçue le ${pj.recuLe}` : ''} : ouvrir « Justificatif reçu » avec cette pièce`}
            onClick={(e) => { e.stopPropagation(); onFacture(l, pj); }}>Pièce jointe reçue — justificatif ?</button>}
        </p>}
      </>}
      droite={<span className="vgp-ligne-boutons">
        {/* 🔴🔴 (Arno, 01/12/2026, 16h59) la fiche reçoit l'adresse de départ (`?retour=`) : son « ← Retour » ramène ici, dans cet état */}
        {/* 🔴🔴 (Arno, 03/12/2026) l'enveloppe de la conversation de la ligne, juste à GAUCHE de « Fiche du bien » (sans conversation : sa place, vide) ; au clic, la
            ligne se déplie sur ses « Échanges » (la vue de lecture — en Location, lecture seule) */}
        <EnveloppeLigne e={l.enveloppe} repere={l.cle} onOuvrir={() => allerALaConversation(() => setOuvert(true), `[data-ent-ligne="${CSS.escape(l.cle)}"]`, () => {
          const b = document.querySelector<HTMLButtonElement>(`[data-ent-blocs="${CSS.escape(l.cle)}"] [data-ent-bloc="echanges"]`);
          if (b !== null && b.getAttribute('data-ent-bloc-ouvert') !== '1') b.click(); })} />
        <a className="svv-btn svv-btn-outline gst-btn vgp-restituer" href={`/admin/location/bien/${l.lotId}`} data-ent-fiche={l.lotId}
          onClick={(e) => { e.currentTarget.href = avecRetour(`/admin/location/bien/${l.lotId}`, retourIci()); }}>Fiche du bien</a>
        <button type="button" className="svv-btn svv-btn-outline gst-btn vgp-restituer" disabled={!peutFacturer || l.echeances.length === 0}
          onClick={() => onFacture(l)} data-ent-facture={l.cle}>Justificatif reçu</button>
        {/* 🔴 (Arno, 01/12/2026, 14h07, lot F2) les relances aussi par téléphone : « Noter un appel » */}
        {onAppel !== undefined && l.sansDestinataire !== true && <button type="button" className="svv-btn svv-btn-outline gst-btn vgp-restituer" onClick={() => onAppel(l)} data-ent-noter-appel={l.cle}>Noter un appel</button>}
        {/* 🔴 (Arno, 01/12/2026, option 1) « Drive » : le dossier « 6 Entretien › {entretien} › {année en cours} » du bail du locataire */}
        {onDrive !== undefined && l.echeances.length > 0 && l.sansDestinataire !== true && <button type="button" className="svv-btn svv-btn-outline gst-btn vgp-restituer" onClick={() => onDrive(l)} data-ent-drive={l.cle}
          title={cfg.textes.driveInfobulle}>Drive</button>}
      </span>}
      detail={<>
        {/* le bloc gris du 20 % : les entretiens du bien, leur date anniversaire et leur périodicité */}
        <dl className="vgp-dl-sortie" data-ent-detail>
          {l.echeances.map((e) => (
            <div key={e.entretienId} className={e.dateAnniversaire === null ? 'ent-sans-date' : undefined}><dt><Tiret />{libelleDe(cfg, e)}</dt>
              <dd>{e.dateAnniversaire === null ? (cfg.saisieDate === 'entree' ? 'date d’entrée à renseigner' : 'date anniversaire à renseigner') : `${cfg.cle === 'entretiens' ? 'date anniversaire' : 'prochaine échéance'} le ${dateFr(e.dateAnniversaire)}`} · périodicité {libellePeriodicite(e.periodiciteMois)}
                {e.issueDUneRealisation && <span className="loc-muet"> (posée par un justificatif reçu)</span>}
                {/* 🔴🔴 (Arno, 02/12/2026, 10h22 et 10h42 — 2a) taxe foncière : le 15 octobre pour tous ; la date du bien en dérogation (son jour et son mois) */}
                {cfg.cle === 'taxe_fonciere' && <span className="loc-muet" data-ent-echeance-tf={l.derogationSuivi !== undefined ? 'derogation' : '15-10'}>{l.derogationSuivi !== undefined
                  ? ` · date dérogatoire du bien : le ${l.derogationSuivi.slice(8, 10)}/${l.derogationSuivi.slice(5, 7)} de chaque année (${MOT_CATEGORIE_ALERTE} 30 jours avant)`
                  : ` · le 15 octobre de chaque année (${MOT_CATEGORIE_ALERTE} à partir du 15 septembre)`}</span>}</dd>
              {/* 🔴🔴 (Arno, 01/12/2026, 17h29) la date manquante, saisie ici, justifiée à droite : la donnée du formulaire du bien */}
              {/* 🔴 (Arno, 04/12/2026, accord explicite) taxe foncière : plus de date propre au bien — l'échéance se règle dans Paramètres › Suivis (la PNO garde l'action) */}
              {e.dateAnniversaire === null && cfg.cle !== 'taxe_fonciere' && (cfg.saisieDate === 'entree' ? <SaisieDateEntree l={l} e={e} aujourdhui={aujourdhui} onEnregistre={onDateEnregistree} />
                : cfg.saisieDate === 'anniversaire' ? <SaisieDateAnniversaireSuivi l={l} e={e} aujourdhui={aujourdhui} onEnregistre={onDateEnregistree} />
                : <SaisieDateManquante l={l} e={e} aujourdhui={aujourdhui} onEnregistre={onDateEnregistree} />)}</div>
          ))}
          {/* 🔴🔴 (Arno, 01/12/2026, 16h59) « toutes les informations contenues dans cette ligne d'information sont en doublon, il ne faut garder que la date
              d'entrée dans les lieux » : le nom, l'e-mail et le téléphone sont dans la colonne LOCATAIRE dessous (l'absence d'e-mail : en rouge, en tête de ligne) */}
          {cfg.cle !== 'entretiens' && cfg.destinataire === 'proprietaire' ? null : l.pour === 'proprietaire'
            ? (l.derniereSortie != null
              ? <div data-ent-date-occupation="sortie"><dt><Tiret />Date de sortie du dernier locataire</dt><dd>{dateFr(l.derniereSortie)}</dd></div>
              : <div data-ent-date-occupation="vacant"><dt><Tiret />Bien vacant</dt></div>)
            : <div data-ent-date-occupation="entree"><dt><Tiret />Date d’entrée du locataire dans le bien</dt><dd>{l.locataire.entree !== null ? dateFr(l.locataire.entree) : 'non renseignée'}</dd></div>}
        </dl>
        {/* 🔴 (Arno, 01/12/2026, 14h59) « comme dans le suivi des 20 % » : les colonnes LOCATAIRE / PROPRIÉTAIRE(S) (le composant du 20 %), « Envoyer un mail »
            à la même place ; la fenêtre d'écriture dessous */}
        {/* sans destinataire : aucun bouton d'envoi, aucune fenêtre d'écriture */}
        <Coordonnees c={l.contacts} action={l.sansDestinataire === true ? undefined : bouton} />
        {l.sansDestinataire !== true && module}
        {/* 🔴 (Arno, 01/12/2026, 14h59) « ces 3 infos […] les unes à côté des autres […] 2 lignes […] déployer chacune […] s'il y a eu des échanges mails,
            ce bloc doit être ouvert par défaut » */}
        <BlocsDeLaLigne l={l} initiaux={blocsOuverts} onChange={onBlocs} blocs={[
          { cle: 'echanges', titre: 'Échanges', compteur: l.echanges?.nombre ?? (l.mails ?? []).length,
            enveloppe: (l.echanges?.nonLus ?? 0) > 0 ? l.echanges!.nonLus! : 0,
            resume: resumeEchanges(l), contenu: echanges, ouvertParDefaut: (l.echanges?.nombre ?? (l.mails ?? []).length) > 0 },
          { cle: 'relances', titre: 'Historique des relances', compteur: (l.alertes ?? []).length + (l.appels ?? []).length + (l.avisNonRecus ?? []).length, resume: resumeRelances(l),
            contenu: <>
        {(l.alertes ?? []).length === 0 && (l.appels ?? []).length === 0 && (l.avisNonRecus ?? []).length === 0 ? <p className="loc-muet" data-ent-relances-vide>Aucune alerte ni aucun appel pour l’instant.</p> : (
          <ul className="ent-historique" data-ent-relances>
            {/* 🔴🔴 (Arno, 02/12/2026, 10h42 — 1a) « l'avis non reçu de l'année passée reste consigné dans l'historique de la ligne » */}
            {(l.avisNonRecus ?? []).map((a) => <li key={`n${a}`} data-ent-avis-non-recu={a}><strong>{mentionAvisNonRecu(a).replace(/^a/, 'A')}</strong></li>)}
            {(l.alertes ?? []).map((a) => <li key={`a${a.jour}`} data-ent-relance-alerte={a.rang}><strong>Alerte au service gestion n°{a.rang}</strong> le {dateFr(a.jour)}</li>)}
            {(l.appels ?? []).map((a) => <li key={`p${a.id}`} data-ent-relance-appel={a.id}><strong>Appel le {a.le}</strong>{a.proprietaire !== undefined && <> au propriétaire {a.proprietaire}</>} — {LIBELLES_RESULTAT_APPEL[a.resultat] ?? a.resultat}
              {a.commentaire !== null && a.commentaire !== '' && <> · {a.commentaire}</>} <span className="loc-muet">— noté par {a.par}</span></li>)}
          </ul>)}
            </> },
          { cle: 'realises', titre: cfg.textes.blocRealises, compteur: l.realisations.length + (l.declarations ?? []).length, resume: resumeRealises(l, cfg),
            contenu: <>
        {l.realisations.length === 0 && (l.declarations ?? []).length === 0 ? <p className="loc-muet" data-ent-realisations-vide>{cfg.textes.aucunJustificatif}.</p> : l.realisations.length === 0 ? null : (
          <ul className="ent-historique" data-ent-realisations>
            {l.realisations.map((r) => (
              <li key={r.id} data-ent-realisation={r.id}><strong>{libelleDe(cfg, r)}</strong> {cfg.textes.realiseLe} {dateFr(r.dateRealisation)}{r.dateAnniversaire !== null ? ` (échéance du ${dateFr(r.dateAnniversaire)})` : ''}
                {' '}→ prochaine {cfg.cle === 'entretiens' ? 'date anniversaire' : 'échéance'} le {r.nouvelleDate !== '' ? dateFr(r.nouvelleDate) : '—'} · justificatif « {r.factureNom} » <span className="loc-muet">— saisi le {r.saisiLe} par {r.saisiPar}</span></li>
            ))}
          </ul>
        )}
        {/* 🔴 (Arno, 01/12/2026, 19h09) le dernier entretien DÉCLARÉ (sans justificatif) : il ne fait pas passer la ligne en « À jour » */}
        {(l.declarations ?? []).length > 0 && (
          <ul className="ent-historique" data-ent-declarations>
            {(l.declarations ?? []).map((d, i) => (
              <li key={i} data-ent-declaration={i}><strong>{libelleDe(cfg, d)}</strong> déclaré le {dateFr(d.dateDernierEntretien)} <span className="loc-muet">(sans justificatif)</span></li>
            ))}
          </ul>
        )}
            </> },
        ]} />
      </>} />
  );
}

/** « 28/11/2026 » d'un « AAAA-MM-JJ… » ou d'un « JJ/MM/AAAA HH:MM ». PUR. */
const jourDe = (d: string): string => (/^\d{4}-/.test(d) ? dateFr(d.slice(0, 10)) : d.slice(0, 10));
/** Le résumé du bloc « Échanges » : « Dernier mail échangé le … » ; sinon « Aucun échange pour l'instant ». PUR. */
export function resumeEchanges(l: Pick<LigneEntretien, 'echanges' | 'mails'>): string {
  const n = l.echanges?.nombre ?? (l.mails ?? []).length;
  if (n === 0) return 'Aucun échange pour l’instant';
  const der = l.echanges?.dernierLe ?? (l.mails ?? []).map((m) => m.le).sort().at(-1) ?? null;
  // 🔴🔴 (Arno, 04/12/2026) « Dernier mail échangé le JJ/MM/AAAA » : la même phrase que sous le nom du locataire (une seule source)
  return phraseDernierMailEchange(n, der) ?? 'Aucun échange pour l’instant';
}
/** Le résumé de « Historique des relances » : la plus récente (alerte au service gestion ou appel) avec sa date ; sinon « Aucune relance ». PUR. */
export function resumeRelances(l: Pick<LigneEntretien, 'alertes' | 'appels' | 'avisNonRecus'>): string {
  const cle = (d: string): string => (/^\d{4}-/.test(d) ? d : `${d.slice(6, 10)}-${d.slice(3, 5)}-${d.slice(0, 2)}${d.slice(10)}`);
  const tout = [...(l.alertes ?? []).map((a) => ({ k: cle(a.jour), t: `Alerte au service gestion n°${a.rang} le ${jourDe(a.jour)}` })),
    ...(l.appels ?? []).map((a) => ({ k: cle(a.le), t: `Appel le ${a.le.slice(0, 10)} — ${LIBELLES_RESULTAT_APPEL[a.resultat] ?? a.resultat}` })),
    // l'avis non reçu d'une année : rangé au lendemain de son échéance (le 16/10)
    ...(l.avisNonRecus ?? []).map((a) => ({ k: `${a}-10-16`, t: mentionAvisNonRecu(a).replace(/^a/, 'A') }))];
  if (tout.length === 0) return 'Aucune relance ni aucun appel pour l’instant';
  return tout.sort((a, b) => b.k.localeCompare(a.k))[0].t;
}
/** Le résumé de « Entretiens réalisés » : le dernier avec sa date ; sinon « Aucun justificatif reçu ». PUR. */
export function resumeRealises(l: Pick<LigneEntretien, 'realisations' | 'declarations'>, cfg: ConfigSuivi = CONFIG_ENTRETIENS): string {
  if (l.realisations.length === 0) {
    const d = (l.declarations ?? [])[0];
    return d === undefined ? cfg.textes.aucunJustificatif : `${libelleDe(cfg, d)} déclaré le ${dateFr(d.dateDernierEntretien)} (sans justificatif)`;
  }
  const r = [...l.realisations].sort((a, b) => b.dateRealisation.localeCompare(a.dateRealisation))[0];
  return `${libelleDe(cfg, r)} ${cfg.textes.realiseLe} ${dateFr(r.dateRealisation)}`;
}
export interface BlocLigne { cle: 'echanges' | 'relances' | 'realises'; titre: string; compteur: number; resume: string; contenu: ReactNode; ouvertParDefaut?: boolean; enveloppe?: number }
/**
 * 🔴 (Arno, 01/12/2026, 18h04) « mettre des tirets devant le début de chaque catégorie, devant le mot "Chaudière" et le mot "Date", pour bien voir les deux
 * informations dissociées » : chaque information du bloc gris commence par « — », sa ligne de détail en retrait dessous. Le tiret est décoratif (lecteurs
 * d'écran : la liste se lit déjà élément par élément).
 */
function Tiret() { return <span className="ent-tiret" aria-hidden="true">— </span>; }

/**
 * 🔴🔴 (Arno, 01/12/2026, 17h29) LA DATE ANNIVERSAIRE MANQUANTE, SAISIE SUR LA LIGNE DE L'ENTRETIEN : « pouvoir saisir et la date et la périodicité comme
 * dans le formulaire de création d'un bien, avec 12 mois par défaut. Lorsque l'on valide cette date et périodicité, une modale s'ouvre pour demander la
 * confirmation et la double validation. » Le champ date, le sélecteur « Périodicité » du formulaire du bien (1 à 120 mois, 12 par défaut) et « Valider »,
 * justifiés à droite (à 390 px : sous le nom, toute la largeur). La fenêtre récapitule (bien, entretien, date, périodicité, catégorie d'arrivée) ;
 * « Confirmer » reste inactif tant que la case n'est pas cochée ; « Annuler » ferme sans rien écrire. Aucun mail.
 */
export interface DateEnregistree { entretien: string; date: string; categorie: StatutEcheance }
function SaisieDateManquante({ l, e, aujourdhui, onEnregistre }: { l: LigneEntretien; e: LigneEntretien['echeances'][number]; aujourdhui: string; onEnregistre: (d: DateEnregistree) => void }) {
  const [periodicite, setPeriodicite] = useState(PERIODICITE_DEFAUT);
  /**
   * 🔴🔴 (Arno, 01/12/2026, 19h09, remplace les deux boutons de 18h04) « par défaut la date du dernier entretien devient la nouvelle date anniversaire du
   * prochain entretien, donc par défaut on coche les deux cases ; on peut dissocier si on le souhaite, et dans ce cas on a 2 dates à enregistrer » :
   *   · les deux cases : un champ (le dernier entretien) ; le prochain rappel = dernier entretien + périodicité ;
   *   · « Elle sert de date anniversaire » décochée : deux champs, la date anniversaire saisie sert telle quelle ; le dernier entretien, une information ;
   *   · « Date du dernier entretien » décochée : la date anniversaire seule.
   */
  const [avecDernier, setAvecDernier] = useState(true);
  const [sertAnniv, setSertAnniv] = useState(true);
  const [dateDernier, setDateDernier] = useState('');
  const [dateAnniv, setDateAnniv] = useState('');
  const sorteDate: 'anniversaire' | 'dernier' | 'dernier_et_anniversaire' = !avecDernier ? 'anniversaire' : sertAnniv ? 'dernier' : 'dernier_et_anniversaire';
  // 🔴 (20h43) dissociées : l'occurrence de la date anniversaire la plus proche de « dernier entretien + périodicité » (la règle du serveur)
  const anniversaire = sorteDate === 'dernier' ? (dateDernier === '' ? '' : nouvelleDateAnniversaire(dateDernier, periodicite))
    : sorteDate === 'dernier_et_anniversaire' && dateDernier !== '' && dateAnniv !== '' ? echeanceRetenue(dateDernier, dateAnniv, periodicite) : dateAnniv;
  const futur = avecDernier && dateDernier !== '' && dateDernier > aujourdhui;
  const pret = (!avecDernier || dateDernier !== '') && (sorteDate === 'dernier' || dateAnniv !== '') && !futur;
  const [fenetre, setFenetre] = useState(false);
  const [coche, setCoche] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  const repere = `${l.cle}-${e.entretienId}`;
  const apres = categorieLigne({ ...l, echeances: l.echeances.map((x) => (x.entretienId === e.entretienId ? { ...x, dateAnniversaire: anniversaire, periodiciteMois: periodicite } : x)) }, aujourdhui);
  // 🔴 (20h23) la date anniversaire = le dernier entretien (les deux cases) : la case de confirmation cochée d'office ; deux dates différentes : « Oui » / « Non »
  const [reponse, setReponse] = useState<'oui' | null>(null);
  const ouvrirFenetre = (): void => { setCoche(sorteDate === 'dernier'); setReponse(null); setMotif(null); setFenetre(true); };
  const fermer = (): void => { setFenetre(false); setCoche(false); setReponse(null); setMotif(null); };
  const confirmer = async (): Promise<void> => {
    setEnvoi(true); setMotif(null);
    try {
      const r = await fetch(API_ENTRETIENS, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' },
        body: JSON.stringify({ action: 'date-anniversaire', lotId: l.lotId, entretienId: e.entretienId, periodicite, sorteDate,
          ...(avecDernier ? { dateDernierEntretien: dateDernier } : {}), ...(sorteDate !== 'dernier' ? { dateAnniversaire: dateAnniv } : {}) }) });
      const d = await r.json().catch(() => ({})) as { etat?: string; motif?: string };
      if (r.ok && d.etat === 'ok') { fermer(); onEnregistre({ entretien: libelleEntretien(e), date: anniversaire, categorie: apres }); return; }
      setMotif(d.motif ?? 'Enregistrement impossible : rien n’est enregistré.');
    } catch { setMotif('Le serveur n’a pas répondu : rien n’est enregistré.'); } finally { setEnvoi(false); }
  };
  return (
    <div className="ent-saisie-date" data-ent-saisie-date={repere}>
      <fieldset className="ent-saisie-sorte" data-ent-saisie-sorte={repere}><legend className="ent-saisie-sorte-titre">Je saisis</legend>
        <label className="ent-saisie-sorte-choix"><input type="checkbox" checked={avecDernier} onChange={(x) => setAvecDernier(x.target.checked)} data-ent-saisie-case="dernier" />Date du dernier entretien</label>
        <label className="ent-saisie-sorte-choix"><input type="checkbox" checked={avecDernier && sertAnniv} disabled={!avecDernier} onChange={(x) => setSertAnniv(x.target.checked)} data-ent-saisie-case="sert" />Elle sert de date anniversaire</label>
      </fieldset>
      {avecDernier && <label className="loc-champ"><span>Date du dernier entretien</span>
        <input type="date" value={dateDernier} max={aujourdhui} onChange={(x) => setDateDernier(x.target.value)} data-ent-saisie-date-champ={repere} data-ent-saisie-champ="dernier" /></label>}
      {sorteDate !== 'dernier' && <label className="loc-champ"><span>Date anniversaire</span>
        <input type="date" value={dateAnniv} onChange={(x) => setDateAnniv(x.target.value)} {...(avecDernier ? {} : { 'data-ent-saisie-date-champ': repere })} data-ent-saisie-champ="anniversaire" /></label>}
      <ChampPeriodicite valeur={periodicite} onChange={setPeriodicite} repere={repere} />
      <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={!pret} onClick={ouvrirFenetre} data-ent-saisie-date-valider={repere}>Valider</button>
      {futur && <p className="cp-refus" role="alert" data-ent-saisie-futur>La date du dernier entretien ne peut pas être dans le futur.</p>}
      {fenetre && <FenetreCarte titre="Enregistrer la date anniversaire ?" onFermer={fermer}
        texte="Cette date et cette périodicité seront enregistrées dans les caractéristiques du bien (la même donnée que sa fiche). Aucun mail n’est envoyé."
        contenu={<div className="ent-saisie-recap" data-ent-saisie-recap={repere}>
          <section className="ent-saisie-bloc"><h3 className="ent-saisie-bloc-titre"><PastilleBloc n={1} />Récapitulatif</h3>
            <dl className="ent-saisie-dl">
              <div><dt>Bien</dt><dd>{l.logement ?? `Bien ${l.lotId}`}</dd></div>
              <div><dt>Entretien</dt><dd>{libelleEntretien(e)}</dd></div>
              {/* 🔴 (Arno, 01/12/2026, 20h23) les dates sur DEUX lignes, l'une sous l'autre */}
              {sorteDate === 'dernier'
                ? <div><dt>Dates</dt><dd className="ent-saisie-dates" data-ent-saisie-deux-dates>
                  <span data-ent-saisie-dernier>Dernier entretien le {dateFr(dateDernier)}</span><span data-ent-saisie-rappel>Prochain rappel avant le {dateFr(anniversaire)}</span></dd></div>
                : sorteDate === 'dernier_et_anniversaire'
                  ? <div><dt>Dates</dt><dd className="ent-saisie-dates" data-ent-saisie-deux-dates>
                    <span data-ent-saisie-dernier>Dernier entretien le {dateFr(dateDernier)}</span><span data-ent-saisie-anniversaire>Date anniversaire le {dateFr(dateAnniv)}</span>
                    <span data-ent-saisie-rappel>Prochain rappel avant le {dateFr(anniversaire)}</span></dd></div>
                  : <div><dt>Date anniversaire</dt><dd>{dateAnniv === '' ? '—' : `Date anniversaire le ${dateFr(dateAnniv)}`}</dd></div>}
              <div><dt>Périodicité</dt><dd>{libellePeriodicite(periodicite)}</dd></div>
              <div><dt>La ligne passera dans</dt><dd data-ent-saisie-categorie={apres}>{TITRES_CATEGORIES_ENTRETIEN[apres]}</dd></div>
            </dl></section>
          <section className="ent-saisie-bloc"><h3 className="ent-saisie-bloc-titre"><PastilleBloc n={2} />Confirmation</h3>
            {/* 🔴🔴 (Arno, 01/12/2026, 20h23) deux dates DIFFÉRENTES : plus de case, la question et « Oui » / « Non » (aucun choisi) ; « Non » ferme sans rien écrire */}
            {sorteDate === 'dernier_et_anniversaire'
              ? <div className="ent-saisie-question" data-ent-saisie-question={repere}>
                <p>Les deux dates sont différentes : la date du dernier entretien ({dateFr(dateDernier)}) est conservée comme information, et c’est la date anniversaire qui servira de rappel. Le prochain entretien devra donc être réalisé avant le {dateFr(anniversaire)} : c’est cette date qui servira aux relances. Confirmez-vous ?</p>
                <div className="ent-saisie-ouinon" role="radiogroup" aria-label="Confirmez-vous ?">
                  <button type="button" role="radio" aria-checked={reponse === 'oui'} className={`svv-btn svv-btn-outline gst-btn${reponse === 'oui' ? ' ent-saisie-ouinon--choisi' : ''}`}
                    onClick={() => setReponse('oui')} data-ent-saisie-oui={repere}>Oui</button>
                  <button type="button" role="radio" aria-checked={false} className="svv-btn svv-btn-outline gst-btn" onClick={fermer} data-ent-saisie-non={repere}>Non</button>
                </div></div>
              : <label className="ent-saisie-coche"><input type="checkbox" checked={coche} onChange={(x) => setCoche(x.target.checked)} data-ent-saisie-coche={repere} />
                Je confirme l’enregistrement de cette date anniversaire dans les caractéristiques du bien</label>}</section>
          {motif !== null && <p className="cp-refus" role="alert" data-ent-saisie-refus>{motif}</p>}
        </div>}
        boutons={[{ mot: 'Annuler', onClic: fermer }, { mot: envoi ? 'Enregistrement…' : 'Confirmer', principal: true,
          inactif: (sorteDate === 'dernier_et_anniversaire' ? reponse !== 'oui' : !coche) || envoi, onClic: () => { void confirmer(); } }]} />}
    </div>
  );
}

/**
 * 🔴🔴 (Arno, 01/12/2026, 21h28 et 21h48 — VALIDÉ) ASSURANCE LOCATAIRE, « DATE À RENSEIGNER » : la date d'entrée du locataire, saisie sur la ligne, écrite dans
 * l'occupation et le bail SEULEMENT s'ils sont vides (le serveur ne remplace jamais une date existante) et notée au journal. La même double validation que la
 * date anniversaire des Entretiens : la fenêtre récapitule (locataire, date d'entrée, prochaine échéance, catégorie d'arrivée) ; « Confirmer » reste inactif
 * tant que la case n'est pas cochée ; « Annuler » ferme sans rien écrire. Aucun mail.
 */
function SaisieDateEntree({ l, e, aujourdhui, onEnregistre }: { l: LigneEntretien; e: LigneEntretien['echeances'][number]; aujourdhui: string; onEnregistre: (d: DateEnregistree) => void }) {
  const cfg = useContext(SuiviCtx);
  const [date, setDate] = useState('');
  const [fenetre, setFenetre] = useState(false);
  const [coche, setCoche] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  const repere = `${l.cle}-${e.entretienId}`;
  const futur = date !== '' && date > aujourdhui;
  const echeance = date === '' || futur ? '' : premiereOccurrenceAPartirDe(date, e.periodiciteMois, aujourdhui);
  const apres = categorieDe(cfg, { echeances: [{ ...e, dateAnniversaire: echeance === '' ? null : echeance }] }, aujourdhui);
  const fermer = (): void => { setFenetre(false); setCoche(false); setMotif(null); };
  const confirmer = async (): Promise<void> => {
    if (envoi || !coche) return;
    setEnvoi(true); setMotif(null);
    try {
      const r = await fetch(cfg.apiEcriture, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' },
        body: corpsDe(cfg, { action: 'date-entree', lotId: l.lotId, entretienId: e.entretienId, dateEntree: date }) });
      const d = await r.json().catch(() => ({})) as { etat?: string; motif?: string; message?: string; data?: { dateAnniversaire: string } };
      if (r.ok && d.etat === 'ok') { fermer(); onEnregistre({ entretien: libelleDe(cfg, e), date: d.data?.dateAnniversaire ?? echeance, categorie: apres }); return; }
      setMotif(d.motif ?? d.message ?? (r.status === 403 ? 'Accès refusé : droit « Location » nécessaire.' : 'Enregistrement impossible.'));
    } catch { setMotif('Enregistrement impossible : le serveur n’a pas répondu. Rien n’est enregistré.'); } finally { setEnvoi(false); }
  };
  return (
    <div className="ent-saisie-date" data-ent-saisie-date={repere} data-ent-saisie-entree>
      <label className="loc-champ"><span>Date d’entrée dans le logement</span>
        <input type="date" value={date} max={aujourdhui} onChange={(x) => setDate(x.target.value)} data-ent-saisie-champ="entree" /></label>
      {futur && <p className="cp-refus" role="alert" data-ent-saisie-futur>La date d’entrée ne peut pas être dans le futur.</p>}
      <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={date === '' || futur} onClick={() => setFenetre(true)} data-ent-saisie-date-valider>Valider</button>
      {fenetre && <FenetreCarte titre="Enregistrer la date d’entrée ?" onFermer={fermer}
        contenu={<div className="ent-saisie-recap" data-ent-saisie-question>
          <dl className="ent-saisie-dl">
            <div><dt>Bien</dt><dd>{l.logement ?? `Bien ${l.lotId}`}</dd></div>
            <div><dt>Locataire</dt><dd>{l.locataire.nom}</dd></div>
            <div><dt>Date d’entrée</dt><dd data-ent-saisie-entree-date>{dateFr(date)}</dd></div>
            <div><dt>Prochaine échéance</dt><dd data-ent-saisie-rappel>{echeance !== '' ? `avant le ${dateFr(echeance)}` : '—'}</dd></div>
            <div><dt>La ligne passera dans</dt><dd data-ent-saisie-categorie={apres}>{cfg.titresCategories[apres]}</dd></div>
          </dl>
          <p>La date d’entrée est enregistrée dans l’occupation et dans le bail, seulement s’ils sont vides : une date existante n’est jamais remplacée.</p>
          <label className="ent-saisie-coche"><input type="checkbox" checked={coche} onChange={(x) => setCoche(x.target.checked)} data-ent-saisie-coche={repere} />
            Je confirme l’enregistrement de cette date d’entrée dans l’occupation et le bail</label>
          {motif !== null && <p className="cp-refus" role="alert" data-ent-saisie-refus>{motif}</p>}
        </div>}
        boutons={[{ mot: 'Annuler', onClic: fermer }, { mot: envoi ? 'Enregistrement…' : 'Confirmer', principal: true, inactif: !coche || envoi, onClic: () => { void confirmer(); } }]} />}
    </div>
  );
}

/**
 * 🔴🔴 (Arno, 01/12/2026, 22h52) ASSURANCE PNO, TAXE FONCIÈRE — « DATE À RENSEIGNER » : la date anniversaire et la périodicité (12 mois par défaut) saisies sur
 * la ligne, écrites dans la donnée du formulaire du bien, seulement si elle est vide ; la même double validation. La taxe foncière : le 15/10 PROPOSÉ à la
 * saisie (jamais écrit sans « Confirmer »). La PNO : « Assurance PNO » passe à « Oui » (une date n'existe qu'avec « Oui ») — la fenêtre le dit.
 */
function SaisieDateAnniversaireSuivi({ l, e, aujourdhui, onEnregistre }: { l: LigneEntretien; e: LigneEntretien['echeances'][number]; aujourdhui: string; onEnregistre: (d: DateEnregistree) => void }) {
  const cfg = useContext(SuiviCtx);
  const [date, setDate] = useState('');
  const [periodicite, setPeriodicite] = useState(PERIODICITE_DEFAUT);
  const [fenetre, setFenetre] = useState(false);
  const [coche, setCoche] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  const repere = `${l.cle}-${e.entretienId}`;
  const echeance = date === '' ? '' : premiereOccurrenceAPartirDe(date, periodicite, aujourdhui);
  const apres = categorieDe(cfg, { echeances: [{ ...e, dateAnniversaire: echeance === '' ? null : echeance, periodiciteMois: periodicite }] }, aujourdhui);
  const fermer = (): void => { setFenetre(false); setCoche(false); setMotif(null); };
  const confirmer = async (): Promise<void> => {
    if (envoi || !coche) return;
    setEnvoi(true); setMotif(null);
    try {
      const r = await fetch(cfg.apiEcriture, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' },
        body: corpsDe(cfg, { action: 'date-anniversaire', lotId: l.lotId, dateAnniversaire: date, periodicite }) });
      const d = await r.json().catch(() => ({})) as { etat?: string; motif?: string; message?: string; data?: { dateAnniversaire: string } };
      if (r.ok && d.etat === 'ok') { fermer(); onEnregistre({ entretien: libelleDe(cfg, e), date: d.data?.dateAnniversaire ?? echeance, categorie: apres }); return; }
      setMotif(d.motif ?? d.message ?? (r.status === 403 ? 'Accès refusé : droit « Location » nécessaire.' : 'Enregistrement impossible.'));
    } catch { setMotif('Enregistrement impossible : le serveur n’a pas répondu. Rien n’est enregistré.'); } finally { setEnvoi(false); }
  };
  return (
    <div className="ent-saisie-date" data-ent-saisie-date={repere} data-ent-saisie-anniversaire-suivi>
      <label className="loc-champ"><span>Date anniversaire</span>
        <input type="date" value={date} onFocus={() => { if (date === '' && cfg.cle === 'taxe_fonciere') setDate(quinzeOctobreProchain()); }}
          onChange={(x) => setDate(x.target.value)} data-ent-saisie-champ="anniversaire" /></label>
      <ChampPeriodicite valeur={periodicite} onChange={setPeriodicite} repere={`saisie-${repere}`} />
      <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={date === ''} onClick={() => setFenetre(true)} data-ent-saisie-date-valider>Valider</button>
      {fenetre && <FenetreCarte titre="Enregistrer la date anniversaire ?" onFermer={fermer}
        contenu={<div className="ent-saisie-recap" data-ent-saisie-question>
          <dl className="ent-saisie-dl">
            <div><dt>Bien</dt><dd>{l.logement ?? `Bien ${l.lotId}`}</dd></div>
            <div><dt>{cfg.textes.intituleEcheance}</dt><dd>date anniversaire le {dateFr(date)} · {libellePeriodicite(periodicite)}</dd></div>
            <div><dt>Prochaine échéance</dt><dd data-ent-saisie-rappel>{echeance !== '' ? `avant le ${dateFr(echeance)}` : '—'}</dd></div>
            <div><dt>La ligne passera dans</dt><dd data-ent-saisie-categorie={apres}>{cfg.titresCategories[apres]}</dd></div>
          </dl>
          {cfg.cle === 'assurance_pno' && l.mentionSuivi !== undefined && <p data-ent-saisie-pno-oui>« Assurance PNO » passera de « Non » à « Oui » dans le formulaire du bien.</p>}
          <label className="ent-saisie-coche"><input type="checkbox" checked={coche} onChange={(x) => setCoche(x.target.checked)} data-ent-saisie-coche={repere} />
            Je confirme l’enregistrement de cette date anniversaire dans les caractéristiques du bien</label>
          {motif !== null && <p className="cp-refus" role="alert" data-ent-saisie-refus>{motif}</p>}
        </div>}
        boutons={[{ mot: 'Annuler', onClic: fermer }, { mot: envoi ? 'Enregistrement…' : 'Confirmer', principal: true, inactif: !coche || envoi, onClic: () => { void confirmer(); } }]} />}
    </div>
  );
}

type PieceDeConversationVue = { pieceId: number; nom: string; typeMime: string | null; recuLe: string | null; de: string; objet: string | null };
/** 🔴 (20h23) l'aperçu MODIFIABLE d'un mail à prévenir (objet et texte ; la signature s'ajoute à l'envoi). */
function ApercuTexte({ titre, valeur, onChange, repere }: { titre: string; valeur: { objet: string; texte: string }; onChange: (v: { objet: string; texte: string }) => void; repere: string }) {
  return (
    <details className="ent-apercu-texte" data-ent-apercu={repere}><summary>{titre}</summary>
      <label className="loc-champ">Objet<input type="text" value={valeur.objet} onChange={(e) => onChange({ ...valeur, objet: e.target.value })} data-ent-apercu-objet={repere} /></label>
      <label className="loc-champ">Texte<textarea value={valeur.texte} rows={9} onChange={(e) => onChange({ ...valeur, texte: e.target.value })} data-ent-apercu-texte={repere} /></label>
    </details>
  );
}

/**
 * 🔴🔴 (Arno, 01/12/2026, 14h59) LA RANGÉE DES TROIS BLOCS : trois colonnes de même largeur (ligne 1 : le titre et son compteur ; ligne 2 : le résumé),
 * chacune se déplie à la demande, toute la largeur, sous la rangée ; « Échanges » déplié d'office s'il y a au moins un mail (l'enveloppe rouge reste). À
 * 390 px : l'une sous l'autre.
 */
function BlocsDeLaLigne({ l, blocs, initiaux, onChange }: { l: LigneEntretien; blocs: readonly BlocLigne[];
  /** 🔴 (16h59) les blocs dépliés notés dans l'adresse (absent : « Échanges » d'office s'il y a des mails) */ initiaux?: ReadonlySet<string>; onChange?: (b: ReadonlySet<string>) => void }) {
  const [ouverts, setOuverts] = useState<ReadonlySet<string>>(() => initiaux ?? new Set(blocs.filter((b) => b.ouvertParDefaut).map((b) => b.cle)));
  const basculer = (k: string): void => { const n = new Set(ouverts); if (n.has(k)) n.delete(k); else n.add(k); setOuverts(n); onChange?.(n); };
  return (
    <div className="ent-blocs" data-ent-blocs={l.cle}>
      <div className="ent-blocs-rangee">
        {blocs.map((b) => (
          <button key={b.cle} type="button" className={ouverts.has(b.cle) ? 'ent-bloc ent-bloc--ouvert' : 'ent-bloc'} aria-expanded={ouverts.has(b.cle)}
            onClick={() => basculer(b.cle)} data-ent-bloc={b.cle} data-ent-bloc-ouvert={ouverts.has(b.cle) ? '1' : '0'}>
            <span className="ent-bloc-titre"><span className="ent-bloc-fleche" aria-hidden="true">{ouverts.has(b.cle) ? '▾' : '▸'}</span>
              {b.titre} ({b.compteur})
              {(b.enveloppe ?? 0) > 0 && <span className="vgp-enveloppe" role="img" aria-label={`${b.enveloppe} mail${(b.enveloppe ?? 0) > 1 ? 's' : ''} non lu${(b.enveloppe ?? 0) > 1 ? 's' : ''}`} data-vgp-non-lus={b.enveloppe}>
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor"
                  d="M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm1.4 2L12 12.2 19.6 7H4.4ZM20 8.3l-7.4 5.1a1 1 0 0 1-1.2 0L4 8.3V17h16V8.3Z" /></svg></span>}
            </span>
            <span className="ent-bloc-resume" data-ent-bloc-resume={b.cle}>{b.resume}</span>
          </button>
        ))}
      </div>
      {blocs.filter((b) => ouverts.has(b.cle)).map((b) => (
        <section key={b.cle} className="ent-bloc-contenu" data-ent-bloc-contenu={b.cle} aria-label={b.titre}>
          <p className="ent-bloc-contenu-titre">{b.titre} ({b.compteur})</p>
          {b.contenu}
        </section>
      ))}
    </div>
  );
}

/**
 * « Facture reçue » : les entretiens réalisés (ceux en alerte ou dépassés cochés d'avance), la date de réalisation (obligatoire, pas dans le futur), la
 * facture (obligatoire) : une pièce jointe d'un mail du bien, ou un fichier téléversé. La nouvelle date anniversaire est montrée avant d'enregistrer.
 */
function FenetreFactureRecue({ api, l, aujourdhui, onFermer, pieceInitiale = null }: { api: string; l: LigneEntretien; aujourdhui: string; onFermer: (fait: string | null) => void;
  /** 🔴 (point 9) la pièce reçue dans la conversation de la ligne : proposée et choisie d'office */
  pieceInitiale?: { pieceId: number; nom: string; recuLe: string | null } | null }) {
  const cfg = useContext(SuiviCtx);
  const sa = suiviAnnuel(cfg);
  // 🔴🔴 (Arno, 02/12/2026, 10h22 — A4) taxe foncière : « un même avis peut valider plusieurs biens du même propriétaire » — ses autres biens en attente pour
  //    l'année de l'échéance couverte, PROPOSÉS à cocher (rien de coché d'office) ; le serveur les relit
  const lignesDuSuivi = useContext(LignesCtx);
  const anneeAvis = Number((l.echeances[0]?.dateAnniversaire ?? aujourdhui).slice(0, 4));
  const autresBiens = sa !== 'taxe_fonciere' ? [] : [...new Map((l.proprietaires ?? []).flatMap((p) => biensEnAttenteTf(l, lignesDuSuivi, p.id, anneeAvis).slice(1))
    .map((b) => [b.lotId, b] as const)).values()].sort((a, b) => a.logement.localeCompare(b.logement, 'fr'));
  const [autresCoches, setAutresCoches] = useState<ReadonlySet<number>>(new Set());
  /* 🔴🔴 (Arno, 04/12/2026, 552) taxe foncière : « Montant de l'avis » (facultatif) et son année (celle du suivi concerné, modifiable à la main, en rouge
     pendant la période de transition) — écrits dans l'historique de la taxe foncière DU BIEN, la même table que sa fiche ; rien d'autre ne change ici */
  const { lecture: lectureTf } = useLectureTf(sa === 'taxe_fonciere' ? l.lotId : null);
  const [montantTf, setMontantTf] = useState('');
  const [anneeTf, setAnneeTf] = useState(String(anneeAvis));
  const [confirmerTf, setConfirmerTf] = useState(false);
  // 🔴 (Arno, 04/12/2026) l'année du suivi n'est que PROPOSÉE : un clic dans la case (ou une année tapée) la confirme ; montant vidé : de nouveau proposée
  const [anneeTfConfirmee, setAnneeTfConfirmee] = useState(false);
  const jourTf = jourDeLEcran();
  const collisionTf = sa === 'taxe_fonciere' && lectureTf !== null ? anneeAConfirmer({ montant: montantTf, annee: anneeTf }, lectureTf.historique, null, jourTf) : null;
  const urgents = l.echeances.filter((e) => ['depasse', 'alerte'].includes(statutDe(cfg, e, aujourdhui))).map((e) => e.entretienId);
  const [choisis, setChoisis] = useState<ReadonlySet<number>>(new Set(urgents.length > 0 ? urgents : l.echeances.map((e) => e.entretienId)));
  const [date, setDate] = useState('');
  const [pieces, setPieces] = useState<{ id: number; nom: string; recuLe: string | null; objet: string | null }[] | null>(null);
  const [pieceId, setPieceId] = useState<number | null>(pieceInitiale?.pieceId ?? null);
  // un bien vacant n'a pas de dossier de bail : pas de dépôt proposé
  const sansBail = l.pour === 'proprietaire' && cfg.destinataire === 'locataire';
  const [drive, setDrive] = useState(!sansBail);
  const [fichier, setFichier] = useState<File | null>(null);
  const [motif, setMotif] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  /* 🔴🔴 (17/12/2026) « Enregistrer » fabrique une clé neuve (les mails « Prévenir » partent avec elle) ; le même corps repart tant que le serveur n'est pas atteint
     (la fenêtre le dit) ; dix minutes : « non abouti », « Réessayer maintenant » reprend la MÊME clé — jamais deux justificatifs ni deux séries de mails (573) */
  const g = useGesteAvecReprise();
  const champ = useRef<HTMLInputElement | null>(null);
  /**
   * 🔴🔴 (Arno, 01/12/2026, 20h23) les pièces jointes de TOUTE la conversation de la ligne (la règle des boîtes annexes), en MINIATURES (celles de la boîte
   * générale, aperçu au clic), avec le nom, la date du mail et l'expéditeur, la plus récente d'abord ; une seule se choisit (ou « Téléverser »).
   */
  const [conversation, setConversation] = useState<PieceDeConversationVue[] | null>(null);
  const [apercu, setApercu] = useState<PieceDeConversationVue | null>(null);
  useEffect(() => {
    let vivant = true;
    fetch(`${api}?piecesConversation=${l.lotId}&ligne=${encodeURIComponent(l.cle)}${cfg.requetePieces}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: PieceDeConversationVue[] }>)
      .then((d) => { if (vivant) setConversation(d.etat === 'ok' && Array.isArray(d.data) ? d.data : []); }).catch(() => { if (vivant) setConversation([]); });
    return () => { vivant = false; };
  }, [api, l.lotId, l.cle]);
  /**
   * 🔴🔴 (Arno, 01/12/2026, 20h23) « Prévenir (facultatif) », RIEN de coché : « Remercier le locataire » (une case par adresse) et « Informer le propriétaire »
   * (une case par adresse, plus « Joindre le justificatif »). Les mails partent après « Enregistrer » et sa réussite ; un aperçu modifiable de chaque texte.
   */
  const vacant = l.pour === 'proprietaire';
  const [remercier, setRemercier] = useState<ReadonlySet<string>>(new Set());
  const [informer, setInformer] = useState<ReadonlySet<string>>(new Set());
  const [joindre, setJoindre] = useState(false);
  const [texteLoc, setTexteLoc] = useState<{ objet: string; texte: string } | null>(null);
  const [textePro, setTextePro] = useState<{ objet: string; texte: string } | null>(null);
  const realises = /^\d{4}-\d{2}-\d{2}$/.test(date) ? l.echeances.filter((e) => choisis.has(e.entretienId)).map((e) => ({ sorte: e.sorte, nom: e.nom, dateRealisation: date })) : [];
  const prochaine = realises.length === 0 ? '' : l.echeances.filter((e) => choisis.has(e.entretienId)).map((e) => cfg.prochaineEcheance(e, date)).sort()[0];
  // 🔴 (21h28) un suivi annuel : ses textes « Remerciement » et « Information » (l'échéance couverte, la prochaine)
  const echeanceCouverte = l.echeances.find((e) => choisis.has(e.entretienId))?.dateAnniversaire ?? null;
  const proposeLoc = (): { objet: string; texte: string } => { const t = sa !== null ? texteRemerciementSuivi(sa, { logement: l.logement ?? `Bien ${l.lotId}`, echeance: echeanceCouverte, prochaine })
    : texteRemerciementLocataire({ logement: l.logement ?? `Bien ${l.lotId}`, realises, prochaine });
    return { objet: t.objet, texte: `${formulePour([...remercier], {})}\n\n${t.texte}` }; };
  // 🔴 (22h52) un suivi au PROPRIÉTAIRE (PNO, taxe foncière) : « Remercier le propriétaire », son texte de remerciement
  const auProprietaire = sa !== null && cfg.destinataire === 'proprietaire';
  const proposePro = (): { objet: string; texte: string } => { const t = (sa !== null ? (auProprietaire ? texteRemerciementSuivi(sa, { logement: l.logement ?? `Bien ${l.lotId}`, echeance: echeanceCouverte, prochaine })
    : texteInformationSuivi(sa, { logement: l.logement ?? `Bien ${l.lotId}`, echeance: echeanceCouverte, prochaine })) : null)
    ?? texteInformationProprietaire({ logement: l.logement ?? `Bien ${l.lotId}`, realises, prochaine, vacant });
    return { objet: t.objet, texte: `${formulePour([...informer], {})}\n\n${t.texte}` }; };
  const basculer = (setX: (f: (s: ReadonlySet<string>) => ReadonlySet<string>) => void, a: string, o: boolean): void =>
    setX((s) => { const n = new Set(s); if (o) n.add(a); else n.delete(a); return n; });
  useEffect(() => {
    let vivant = true;
    fetch(`${api}?piecesEntretien=${l.lotId}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: { id: number; nom: string; recuLe: string | null; objet: string | null }[] }>)
      .then((d) => d.etat === 'ok' && d.data ? d.data : []).catch(() => [])
      .then((liste) => {
        if (!vivant) return;
        // la pièce de la conversation, en tête si la liste des mails du bien ne la porte pas encore (relève en cours)
        const p = pieceInitiale;
        setPieces(p !== null && !liste.some((x) => x.id === p.pieceId) ? [{ id: p.pieceId, nom: p.nom, recuLe: p.recuLe, objet: null }, ...liste] : liste);
      });
    return () => { vivant = false; };
  }, [api, l.lotId]); // eslint-disable-line react-hooks/exhaustive-deps
  const enregistrer = async (cleExistante: string | null = null): Promise<void> => {
    if (envoi) return;
    if (sa === 'taxe_fonciere' && montantTf.trim() !== '') {
      const v = verifierSaisieTf({ montant: montantTf, annee: anneeTf }, jourTf);
      if (!v.ok) { setMotif(v.motif); return; }
      if (!anneeTfConfirmee) { setMotif(`${MOTIF_ANNEE_A_CONFIRMER}.`); return; }
      if (collisionTf !== null && !confirmerTf) { setMotif(`L’année ${collisionTf.annee} existe déjà dans l’historique du bien (${montantTfFr(collisionTf.montant)}) : cochez la confirmation pour la mettre à jour.`); return; }
    }
    const champsTf = sa === 'taxe_fonciere' && montantTf.trim() !== '' ? { montantAvis: montantTf, anneeAvis: anneeTf, confirmerAnnee: confirmerTf } : null;
    setEnvoi(true); setMotif(null);
    try {
      const ids = [...choisis];
      // les mails cochés (rien : aucun mail) ; le texte de l'aperçu, modifié ou non
      const prevenir = {
        ...(remercier.size > 0 && !vacant ? { locataire: { adresses: [...remercier], ...(texteLoc ?? proposeLoc()) } } : {}),
        ...(informer.size > 0 ? { proprietaire: { adresses: [...informer], ...(textePro ?? proposePro()), joindre } } : {}),
      };
      // 🔴🔴 (17/12/2026) la clé du clic dans la requête (champ du formulaire, ou du corps JSON) ; la MÊME à chaque tentative de la reprise
      const cle = cleExistante ?? nouvelleCleGeste(`${cfg.cle}-facture-recue`);
      const requete = (): Promise<Response> => (fichier !== null
        ? fetch(cfg.apiEcriture, { method: 'POST', headers: { [ENTETE_CONFIRMATION]: 'propre' }, body: (() => { const f = new FormData();
          for (const [k, v] of Object.entries(cfg.corpsEcriture)) f.set(k, v);
          if (champsTf !== null) { f.set('montantAvis', champsTf.montantAvis); f.set('anneeAvis', champsTf.anneeAvis); f.set('confirmerAnnee', champsTf.confirmerAnnee ? '1' : '0'); }
          f.set('lotId', String(l.lotId)); f.set('locataireId', String(l.locataire.locataireId)); f.set('drive', drive ? '1' : '0'); f.set('dateRealisation', date); f.set('entretienIds', JSON.stringify(ids)); f.set('fichier', fichier); f.set('ligne', l.cle); f.set('prevenir', JSON.stringify(prevenir)); if (autresCoches.size > 0) f.set('autresLots', JSON.stringify([...autresCoches])); f.set('cleIdempotence', cle); return f; })() })
        : fetch(cfg.apiEcriture, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' },
          body: corpsDe(cfg, { action: 'facture-recue', cleIdempotence: cle, lotId: l.lotId, locataireId: l.locataire.locataireId, drive, dateRealisation: date, entretienIds: ids, pieceId, ligne: l.cle, prevenir,
            ...(autresCoches.size > 0 ? { autresLots: [...autresCoches] } : {}), ...(champsTf ?? {}) }) }));
      const nbMails = (remercier.size > 0 && !vacant ? remercier.size : 0) + informer.size;
      const i = await g.executer<AvecReprise & { statut?: number; d?: unknown }>({ cle, libelle: `Justificatif reçu${nbMails > 0 ? ` et ${nbMails} mail${nbMails > 1 ? 's' : ''} « Prévenir »` : ''} (${l.logement ?? `bien ${l.lotId}`})` },
        async (reprise) => { const x = await requeteAvecReprise(requete, reprise); return x.issue === 'reponse' ? { essais: x.essais, statut: x.res.status, d: x.d } : { reprise: x.issue, essais: x.essais }; });
      if (i.reprise === 'limite') return; // dix minutes sans serveur : la ligne « non abouti » le dit, « Réessayer maintenant » reprend la MÊME clé
      if (i.reprise === 'arret') { setMotif(MOTIF_ARRET_REPRISE); return; }
      const r = { status: i.statut ?? 0 };
      const d = (typeof i.d === 'object' && i.d !== null ? i.d : {}) as { etat?: string; motif?: string; message?: string; data?: { nouvellesDates: { libelle: string; date: string }[]; realisations?: number };
        drive?: { chemin: string | null; etat: 'depose' | 'deja' | 'echec'; motif?: string }[] | null; mails?: { envoyes: number; echecs: number } };
      if (d.etat === 'ok' && d.data) {
        // 🔴 (01/12/2026) le Drive après l'enregistrement : un Drive en échec ne défait rien, l'écran le dit
        const motDrive = d.drive === undefined ? '' : d.drive === null ? ' · Drive : le dépôt n’a pas pu être tenté.'
          : ` · Drive : ${d.drive.map((x) => (x.etat === 'echec' ? `non déposé${x.chemin ? ` (${x.chemin})` : ''} — ${x.motif ?? ''}` : `${x.etat === 'deja' ? 'déjà là' : 'déposé'} dans ${x.chemin}`)).join(' ; ')}`;
        const motMails = d.mails === undefined || d.mails.envoyes + d.mails.echecs === 0 ? ''
          : ` · ${d.mails.envoyes} mail${d.mails.envoyes > 1 ? 's' : ''} mis en file${d.mails.echecs > 0 ? `, ${d.mails.echecs} en échec` : ''}`;
        onFermer(`✓ Justificatif enregistré — ${d.data.nouvellesDates.map((x) => `${x.libelle} : prochaine ${cfg.cle === 'entretiens' ? 'date anniversaire' : 'échéance'} le ${x.date !== '' ? dateFr(x.date) : '—'}`).join(' · ')}${(d.data.realisations ?? 1) > 1 ? ` · le même avis enregistré aussi pour ${(d.data.realisations ?? 1) - 1} autre${(d.data.realisations ?? 1) > 2 ? 's' : ''} bien${(d.data.realisations ?? 1) > 2 ? 's' : ''}` : ''}${motDrive}${motMails}`); return;
      }
      setMotif(d.motif ?? d.message ?? (r.status === 403 ? 'Accès refusé : droit « Location » nécessaire.' : 'Enregistrement impossible.'));
    } catch { setMotif('Enregistrement impossible : le serveur n’a pas répondu. Rien n’est enregistré.'); } finally { setEnvoi(false); }
  };
  const valide = choisis.size > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= aujourdhui && (pieceId !== null || fichier !== null);
  return (
    <FenetreCarte titre="Justificatif reçu" onFermer={() => onFermer(null)}
      boutons={[{ mot: 'Annuler', onClic: () => onFermer(null) }, { mot: envoi ? 'Enregistrement…' : 'Enregistrer', principal: true, onClic: () => { if (valide) void enregistrer(); else setMotif(manque()); } }]}
      contenu={<div className="ent-facture" data-ent-fenetre-facture>
        <p className="loc-muet">{l.logement ?? `Bien ${l.lotId}`} · {l.locataire.nom}</p>
        <fieldset className="ent-facture-groupe"><legend>{cfg.textes.legendeEcheances}</legend>
          {l.echeances.map((e) => (
            <label key={e.entretienId} className="loc-coche"><input type="checkbox" checked={choisis.has(e.entretienId)} data-ent-choix={e.entretienId}
              onChange={(ev) => setChoisis((s) => { const n = new Set(s); if (ev.target.checked) n.add(e.entretienId); else n.delete(e.entretienId); return n; })} />
              {libelleDe(cfg, e)} <span className="loc-muet">({mentionEcheance(e, aujourdhui)} · {libellePeriodicite(e.periodiciteMois)})</span></label>
          ))}
        </fieldset>
        {autresBiens.length > 0 && <fieldset className="ent-facture-groupe" data-ent-autres-biens><legend>Le même avis vaut aussi pour (facultatif)</legend>
          <p className="loc-muet">Les autres biens de ce propriétaire en attente de l’avis {anneeAvis} : cochez ceux que cet avis regroupe.</p>
          {autresBiens.map((b) => <label key={b.lotId} className="loc-coche"><input type="checkbox" checked={autresCoches.has(b.lotId)} data-ent-autre-bien={b.lotId}
            onChange={(ev) => setAutresCoches((s) => { const n = new Set(s); if (ev.target.checked) n.add(b.lotId); else n.delete(b.lotId); return n; })} />
            {b.logement}{b.vacant === true && <span className="loc-muet"> (actuellement vacant)</span>}</label>)}
        </fieldset>}
        <label className="loc-champ">{cfg.textes.dateJustificatif}
          <input type="date" value={date} max={aujourdhui} onChange={(e) => setDate(e.target.value)} data-ent-date-realisation /></label>
        {sa === 'taxe_fonciere' && (lectureTf === null || lectureTf.disponible) && <div className="tf-champs" data-ent-montant-tf>
          <ChampMontantTf valeur={montantTf} onChange={(v) => { setMontantTf(v); setConfirmerTf(false); if (v.trim() === '') setAnneeTfConfirmee(false); }} libelle="Montant de l’avis (facultatif)" repere="justificatif" />
          <ChampAnneeAvis valeur={anneeTf} onChange={(v) => { setAnneeTf(v); setConfirmerTf(false); setAnneeTfConfirmee(true); }} aujourdhui={jourTf} reglage={lectureTf?.reglage ?? REGLAGE_ANNEE_TF_DEFAUT} repere="justificatif"
            confirmee={anneeTfConfirmee} onConfirmer={() => setAnneeTfConfirmee(true)} aConfirmer={montantTf.trim() !== '' && !anneeTfConfirmee} />
        </div>}
        {collisionTf !== null && <label className="loc-coche tf-confirmer" data-tf-confirmer>
          <input type="checkbox" checked={confirmerTf} onChange={(e) => setConfirmerTf(e.target.checked)} />
          L’année {collisionTf.annee} existe déjà dans l’historique du bien ({montantTfFr(collisionTf.montant)}) : mettre à jour sa ligne</label>}
        {/^\d{4}-\d{2}-\d{2}$/.test(date) && choisis.size > 0 && <p className="ent-nouvelle-date" data-ent-nouvelle-date>
          {cfg.textes.nouvelleDate} : {l.echeances.filter((e) => choisis.has(e.entretienId)).map((e) => { const n = cfg.prochaineEcheance(e, date); return `${libelleDe(cfg, e)} le ${n !== '' ? dateFr(n) : '—'}`; }).join(' · ')}</p>}
        <fieldset className="ent-facture-groupe"><legend>{cfg.textes.legendeJustificatif}</legend>
          {conversation === null ? <p className="loc-muet">Lecture des pièces de la conversation…</p> : conversation.length === 0
            ? <p className="loc-muet" data-ent-conversation-vide>Aucune pièce jointe dans la conversation de cette ligne.</p> : (
            <div className="ent-miniatures" data-ent-miniatures>{conversation.map((p) => (
              <label key={p.pieceId} className={`ent-miniature${pieceId === p.pieceId ? ' ent-miniature--choisie' : ''}`} data-ent-miniature={p.pieceId}>
                <input type="radio" name="ent-piece" checked={pieceId === p.pieceId} data-ent-piece={p.pieceId} onChange={() => { setPieceId(p.pieceId); setFichier(null); }} />
                <img className="ent-miniature-image" src={`/api/admin/gestion/pieces/${p.pieceId}/miniature`} alt="" loading="lazy" />
                <span className="ent-miniature-nom">{p.nom}</span>
                <span className="loc-muet ent-miniature-meta">{[p.recuLe, p.de].filter(Boolean).join(' · ')}</span>
                <button type="button" className="ent-miniature-voir" onClick={(ev) => { ev.preventDefault(); setApercu(p); }} data-ent-miniature-voir={p.pieceId}>Aperçu</button>
              </label>))}</div>)}
          {pieces !== null && pieces.some((p) => !(conversation ?? []).some((c) => c.pieceId === p.id)) && <p className="ent-autres-pieces-titre">Autres pièces jointes des mails du bien</p>}
          {pieces === null ? <p className="loc-muet">Lecture des pièces jointes…</p> : pieces.length === 0 ? <p className="loc-muet" data-ent-pieces-vide>Aucune pièce jointe dans les mails de ce bien.</p> : (
            <div className="ent-pieces">{pieces.filter((p) => !(conversation ?? []).some((c) => c.pieceId === p.id)).map((p) => (
              <label key={p.id} className="loc-coche"><input type="radio" name="ent-piece" checked={pieceId === p.id} data-ent-piece={p.id}
                onChange={() => { setPieceId(p.id); setFichier(null); }} />{p.nom} <span className="loc-muet">{[p.recuLe, p.objet].filter(Boolean).join(' · ')}</span></label>
            ))}</div>)}
          <p className="ent-ou">ou</p>
          <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => champ.current?.click()} data-ent-televerser>Téléverser le justificatif</button>
          <input ref={champ} type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,.doc,.docx" data-ent-fichier
            onChange={(e) => { const f = e.target.files?.[0] ?? null; setFichier(f); if (f !== null) setPieceId(null); e.target.value = ''; }} />
          {fichier !== null && <p data-ent-fichier-choisi>Fichier choisi : {fichier.name}</p>}
        </fieldset>
        {/* 🔴 (Arno, 01/12/2026, option 1) « Justificatif reçu propose d'y déposer le document » : le dossier de l'entretien dans le Drive du bail */}
        <label className="loc-coche" data-ent-depot-drive><input type="checkbox" checked={drive} disabled={sansBail} onChange={(e) => setDrive(e.target.checked)} data-ent-drive-coche />
          {sansBail ? 'Bien vacant : pas de dossier de bail dans le Drive — le justificatif reste rattaché au bien.'
            : <>{cfg.textes.driveDepot} : {l.echeances.filter((e) => choisis.has(e.entretienId)).map((e) => cfg.cheminDrive(e, anneeCourante())).join(' · ') || '—'}</>}</label>
        <fieldset className="ent-facture-groupe" data-ent-prevenir><legend>Prévenir (facultatif)</legend>
          {!vacant && l.locataire.emails.length > 0 && <div className="ent-prevenir-bloc" data-ent-prevenir-locataire>
            <p className="ent-prevenir-titre">Remercier le locataire</p>
            {l.locataire.emails.map((a) => <label key={a} className="loc-coche"><input type="checkbox" checked={remercier.has(a)} onChange={(ev) => basculer(setRemercier, a, ev.target.checked)} data-ent-remercier={a} />{l.locataire.nom} — {a}</label>)}
            {remercier.size > 0 && <ApercuTexte titre="Aperçu du remerciement" valeur={texteLoc ?? proposeLoc()} onChange={setTexteLoc} repere="locataire" />}
          </div>}
          {/* 🔴🔴 (Arno, 01/12/2026, 21h28) « Il faut aussi pouvoir prévenir les propriétaires si besoin » : le bloc TOUJOURS affiché ; grisé, et dit pourquoi, sans propriétaire joignable */}
          {!(l.proprietaires ?? []).some((p) => p.emails.length > 0) ? <div className="ent-prevenir-bloc ent-prevenir-bloc--grise" data-ent-prevenir-proprietaire data-ent-prevenir-grise aria-disabled="true">
            <p className="ent-prevenir-titre">{auProprietaire ? 'Remercier le propriétaire' : 'Informer le propriétaire'}</p>
            {(l.proprietaires ?? []).length === 0 ? <p className="loc-muet" data-ent-prevenir-sans-proprietaire>{AUCUN_PROPRIETAIRE_EN_FICHE}</p>
              : (l.proprietaires ?? []).map((p) => <label key={p.id} className="loc-coche"><input type="checkbox" disabled data-ent-informer-sans-adresse={p.id} />{p.nom} — aucune adresse e-mail en fiche</label>)}
          </div> : <div className="ent-prevenir-bloc" data-ent-prevenir-proprietaire>
            <p className="ent-prevenir-titre">{auProprietaire ? 'Remercier le propriétaire' : 'Informer le propriétaire'}</p>
            {(l.proprietaires ?? []).flatMap((p) => p.emails.map((a) => <label key={`${p.id}-${a}`} className="loc-coche"><input type="checkbox" checked={informer.has(a)} onChange={(ev) => basculer(setInformer, a, ev.target.checked)} data-ent-informer={a} />{p.nom} — {a}</label>))}
            <label className="loc-coche"><input type="checkbox" checked={joindre} onChange={(ev) => setJoindre(ev.target.checked)} data-ent-joindre />Joindre le justificatif</label>
            {informer.size > 0 && <ApercuTexte titre={auProprietaire ? 'Aperçu du remerciement' : 'Aperçu de l’information'} valeur={textePro ?? proposePro()} onChange={setTextePro} repere="proprietaire" />}
          </div>}
          <p className="loc-muet ent-prevenir-note">Un mail par adresse cochée, envoyé seulement après « Enregistrer ». Rien n’est coché d’office.</p>
        </fieldset>
        {motif !== null && <p className="cp-refus" role="alert" data-ent-refus>{motif}</p>}
        {/* 🔴🔴 (17/12/2026) le serveur n'a pas été atteint : la reprise court (même clé) ; dix minutes : non abouti, « Réessayer maintenant » (même clé) */}
        <LignesGesteReprise g={g} onReessayer={(cle) => { void enregistrer(cle); }} />
        {apercu !== null && <ApercuFichierDrive fichier={{ id: String(apercu.pieceId), nom: apercu.nom, typeMime: apercu.typeMime ?? '', lien: null, parentId: PARENT_PIECES_CONVERSATION, source: 'piece' }}
          etiquetteNav="Pièces de la conversation" joindreAutorise={false} estDeja={() => false} onJoindre={() => {}} onFermer={() => setApercu(null)} />}
      </div>} />
  );

  function manque(): string {
    if (choisis.size === 0) return cfg.textes.choisirEcheance;
    if (date === '') return cfg.textes.dateObligatoire;
    if (date > aujourdhui) return cfg.textes.dateFuture;
    return 'Le justificatif est obligatoire : choisissez une pièce jointe d’un mail ou téléversez le fichier.';
  }
}

/** « 2026-12-01T10:30 » à l'heure de Paris, pour le champ « date et heure » (par défaut : maintenant). */
const maintenantParis = (): string => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};

/**
 * 🔴🔴 (Arno, 01/12/2026, 14h07, lot F2) « NOTER UN APPEL » : la date et l'heure (par défaut maintenant), l'interlocuteur (le locataire de la ligne), le résultat
 * (Joint / Messagerie / Injoignable / Promet d'envoyer la facture), un commentaire. Journalisé avec l'auteur de la session, dans l'historique du bien et
 * dans l'historique des relances de la ligne ; rien ne s'efface.
 */
/** L'interlocuteur d'un appel noté : la personne de la ligne, ou un PROPRIÉTAIRE du bien (en « Date à renseigner »). */
export type InterlocuteurAppel = { sorte: 'ligne' } | { sorte: 'proprietaire'; id: number; nom: string };
function FenetreNoterAppel({ l, aujourdhui, onFermer }: { l: LigneEntretien; aujourdhui: string;
  onFermer: (fait: string | null, resultat?: string, interlocuteur?: InterlocuteurAppel) => void }) {
  /**
   * 🔴🔴 (Arno, 01/12/2026, 19h48) « Noter un appel » en « Date à renseigner », sur la ligne d'un locataire : le choix de l'interlocuteur, « Locataire » ou
   * « Propriétaire » ; par défaut le propriétaire s'il y en a un en fiche. Ailleurs, l'interlocuteur reste celui de la ligne.
   */
  const cfg = useContext(SuiviCtx);
  // 🔴 (21h28) un suivi au propriétaire (PNO, taxe foncière) : l'interlocuteur est l'un des propriétaires du bien ; l'assurance locataire : le locataire
  const proprios = cfg.cle === 'entretiens' ? (l.pour !== 'proprietaire' && categorieLigne(l, aujourdhui) === 'date_a_renseigner' ? (l.proprietaires ?? []) : [])
    : cfg.destinataire === 'proprietaire' ? (l.proprietaires ?? []) : [];
  const resultats = { ...LIBELLES_RESULTAT_APPEL, promet_facture: cfg.textes.promet };
  const [qui, setQui] = useState<string>(proprios.length > 0 ? `p${proprios[0].id}` : 'ligne');
  const seulementProprios = cfg.cle !== 'entretiens' && cfg.destinataire === 'proprietaire';
  const choisi = qui === 'ligne' ? null : proprios.find((p) => `p${p.id}` === qui) ?? null;
  const [quand, setQuand] = useState(maintenantParis);
  const [resultat, setResultat] = useState('');
  const [commentaire, setCommentaire] = useState('');
  const [motif, setMotif] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const enregistrer = async (): Promise<void> => {
    if (envoi) return;
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(quand)) { setMotif('La date et l’heure de l’appel sont obligatoires.'); return; }
    if (resultat === '') { setMotif('Choisissez le résultat de l’appel.'); return; }
    setEnvoi(true); setMotif(null);
    try {
      const r = await fetch(cfg.apiEcriture, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' },
        body: corpsDe(cfg, { action: 'appel', lotId: l.lotId,
          ...(choisi !== null ? { proprietaireId: choisi.id } : l.pour === 'proprietaire' ? { proprietaireId: l.locataire.locataireId } : { locataireId: l.locataire.locataireId }), appeleLe: quand, resultat, commentaire }) });
      const d = await r.json().catch(() => ({})) as { etat?: string; motif?: string; message?: string };
      if (d.etat === 'ok') {
        onFermer(`✓ Appel noté — ${choisi !== null ? `${choisi.nom} (propriétaire)` : l.locataire.nom} : ${resultats[resultat as keyof typeof resultats]}`, resultat,
          choisi !== null ? { sorte: 'proprietaire', id: choisi.id, nom: choisi.nom } : { sorte: 'ligne' });
        return;
      }
      setMotif(d.motif ?? d.message ?? (r.status === 403 ? 'Accès refusé : droit « Location » nécessaire.' : 'Enregistrement impossible.'));
    } catch { setMotif('Enregistrement impossible : le serveur n’a pas répondu. Rien n’est enregistré.'); } finally { setEnvoi(false); }
  };
  return (
    <FenetreCarte titre="Noter un appel" onFermer={() => onFermer(null)}
      boutons={[{ mot: 'Annuler', onClic: () => onFermer(null) }, { mot: envoi ? 'Enregistrement…' : 'Enregistrer', principal: true, onClic: () => { void enregistrer(); } }]}
      contenu={<div className="ent-facture" data-ent-fenetre-appel>
        <p className="loc-muet">{l.logement ?? `Bien ${l.lotId}`}</p>
        {proprios.length > 0
          ? <div className="loc-champ"><span>Interlocuteur *</span>
            <ListeChoix options={[...(seulementProprios ? [] : [{ id: 'ligne', libelle: `Locataire — ${l.locataire.nom}` }]), ...proprios.map((p) => ({ id: `p${p.id}`, libelle: `Propriétaire — ${p.nom}` }))]} valeur={qui} vide={null}
              libelle="Interlocuteur" onChange={(id) => setQui(id)} donnees={{ 'data-ent-appel-qui': '' }} /></div>
          : <p data-ent-appel-interlocuteur><strong>Interlocuteur :</strong> {l.locataire.nom}{(l.locataire.telephones ?? []).length > 0 ? ` · ${(l.locataire.telephones ?? []).join(', ')}` : ' · aucun téléphone renseigné'}</p>}
        <label className="loc-champ">Date et heure de l’appel *
          <input type="datetime-local" value={quand} onChange={(e) => setQuand(e.target.value)} data-ent-appel-quand /></label>
        <div className="loc-champ"><span>Résultat *</span>
          <ListeChoix options={Object.entries(resultats).map(([id, libelle]) => ({ id, libelle }))} valeur={resultat} vide="— choisir —" libelle="Résultat de l’appel"
            onChange={(id) => setResultat(id)} donnees={{ 'data-ent-appel-resultat': '' }} /></div>
        <label className="loc-champ">Commentaire
          <textarea value={commentaire} maxLength={2000} rows={3} onChange={(e) => setCommentaire(e.target.value)} data-ent-appel-commentaire /></label>
        {motif !== null && <p className="cp-refus" role="alert" data-ent-appel-refus>{motif}</p>}
      </div>} />
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme ; les classes vgp-* sont celles du 20 %. */
export const CSS_ENTRETIENS = `
/* (04/12/2026) en haut a droite : le mode d automatisation, puis l interrupteur Actif / Inactif */
.ent-tete-droite{display:inline-flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;margin-left:auto}
.ent-tete-droite .intm{margin-left:0}
/* plusieurs entretiens par ligne : la ligne prend la hauteur qu il faut (le 20 % reserve deux lignes au telephone) */
.ent .vgp-ligne-gauche > .vgp-ligne-limite.ent-echeances{display:block;white-space:normal;height:auto;overflow:visible;line-height:1.35}
.ent-rebours--orange{color:var(--color-svv-orange);font-weight:700}
.ent-rebours--neutre{color:var(--color-svv-ink);font-weight:600}
.ent-rebours--vert{color:var(--color-svv-green-ink);font-weight:700}
.ent-echeance strong{font-weight:700;color:var(--color-svv-ink)}
.ent-sans-email{margin:2px 0 0;color:var(--color-svv-red);font-weight:700;font-size:.85rem}
.ent-historique-titre{margin:10px 0 4px;font-size:.9rem}
.ent-historique{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px;font-size:.88rem}
.ent-facture{display:flex;flex-direction:column;gap:10px;text-align:left}
.ent-facture-groupe{border:1px solid var(--color-svv-line);border-radius:12px;padding:8px 12px;margin:0;display:flex;flex-direction:column;gap:4px}
.ent-facture-groupe legend{font-weight:700;padding:0 4px}
.ent-pieces{display:flex;flex-direction:column;gap:2px;max-height:220px;overflow-y:auto}
.ent-ou{margin:2px 0;color:var(--color-svv-muted);font-size:.85rem}
.ent-nouvelle-date{margin:0;font-weight:700;color:var(--color-svv-green-ink)}

.ent .ent-ligne-mails{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-start;gap:4px 12px;margin:4px 0 0;text-align:left}
.ent .ent-annee-tf{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:4px 0}
.ent .ent-annee-tf > div{flex:0 0 120px;width:120px}
.ent .ent-annee-tf-aide{display:block;flex:1 1 100%}
.ent .ent-pj-recue{font:inherit;font-size:13px;font-weight:600;color:var(--color-svv-red);background:none;border:1px solid currentColor;border-radius:999px;padding:2px 10px;min-height:28px;cursor:pointer}
.ent .ent-pj-recue:disabled{opacity:.5;cursor:default}
.ent .ent-mail-actions{margin-top:12px}
.ent-miniatures{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0 0 10px}
.ent-miniature{position:relative;display:flex;flex-direction:column;gap:4px;padding:8px;border:1px solid var(--color-svv-line-strong);border-radius:10px;background:var(--color-svv-surface);cursor:pointer;min-width:0}
.ent-miniature input{position:absolute;top:8px;left:8px;width:20px;height:20px;margin:0;accent-color:var(--color-svv-green)}
.ent-miniature--choisie{border-color:var(--color-svv-green);box-shadow:0 0 0 2px var(--color-svv-green)}
.ent-miniature-image{width:100%;height:96px;object-fit:contain;border-radius:6px;background:var(--color-svv-field)}
.ent-miniature-nom{font-size:.85rem;font-weight:700;color:var(--color-svv-ink);overflow-wrap:anywhere}
.ent-miniature-meta{font-size:.75rem}
.ent-miniature-voir{align-self:flex-start;min-height:32px;padding:0 8px;border:1px solid var(--color-svv-line-strong);border-radius:8px;background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-size:.8rem;cursor:pointer}
.ent-autres-pieces-titre{margin:8px 0 4px;font-size:.85rem;font-weight:700;color:var(--color-svv-muted)}
.ent-prevenir-bloc{display:flex;flex-direction:column;gap:4px;margin:0 0 10px}
.ent-prevenir-titre{margin:0;font-weight:700;color:var(--color-svv-ink)}
.ent-prevenir-bloc--grise{opacity:.6}
.ent-apercu-texte summary{cursor:pointer;min-height:32px;font-size:.85rem;color:var(--color-svv-ink)}
.ent-apercu-texte textarea{width:100%;box-sizing:border-box;font:inherit}
.ent-prevenir-note{font-size:.8rem;margin:0}
.ent .ent-vacant{color:var(--color-svv-muted);font-weight:700}
.ent .ent-a-renseigner{color:var(--color-svv-red);font-weight:700}
.ent .ent-blocs{margin-top:12px;display:flex;flex-direction:column;gap:8px}
.ent .ent-blocs-rangee{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.ent .ent-bloc{appearance:none;font:inherit;text-align:left;display:flex;flex-direction:column;gap:2px;min-width:0;padding:8px 10px;border:1px solid var(--color-svv-line);border-radius:10px;background:var(--color-svv-surface);color:var(--color-svv-ink);cursor:pointer;min-height:44px}
.ent .ent-bloc--ouvert{border-color:var(--color-svv-ink)}
.ent .ent-bloc-titre{display:flex;align-items:center;gap:6px;font-size:.75rem;font-weight:800;text-transform:uppercase;letter-spacing:.02em;color:var(--color-svv-muted)}
.ent .ent-bloc-fleche{font-size:.7rem}
.ent .ent-bloc-resume{font-size:.85rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ent .ent-bloc-contenu{border:1px solid var(--color-svv-line);border-radius:10px;padding:10px 12px;min-width:0}
.ent .ent-bloc-contenu-titre{margin:0 0 6px;font-size:.75rem;font-weight:800;text-transform:uppercase;letter-spacing:.02em;color:var(--color-svv-muted)}
@media (max-width:600px){.ent .ent-blocs-rangee{grid-template-columns:minmax(0,1fr)}.ent .ent-bloc-resume{white-space:normal}}
/* 🔴 (Arno, 01/12/2026, 19h09) le texte qui suit chaque tiret en GRAS ; la ligne de détail dessous en graisse normale */
.ent [data-ent-detail] dt{font-weight:700}
.ent [data-ent-detail] dt .ent-tiret{font-weight:400}
.ent [data-ent-detail] dd{margin:0;padding-left:1.35em;font-weight:400}
.ent .ent-sans-date{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:16px;align-items:center}
.ent .ent-sans-date > dt,.ent .ent-sans-date > dd{grid-column:1}
.ent .ent-sans-date > .ent-saisie-date{grid-column:2;grid-row:1 / span 2;display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:flex-end;gap:8px}
.ent .ent-saisie-date .loc-champ{margin:0;min-width:10rem}
.ent .ent-saisie-sorte{display:flex;flex-direction:column;gap:2px;margin:0;padding:0;border:0;min-width:0}
.ent .ent-saisie-sorte-titre{padding:0;font-size:.8rem;color:var(--color-svv-muted)}
.ent .ent-saisie-sorte-choix{display:flex;align-items:center;gap:6px;min-height:28px;font-size:.88rem;cursor:pointer}
.ent .ent-saisie-date .cp-refus{flex:1 1 100%;margin:0;text-align:right}
.ent .ent-saisie-date .gst-btn{width:auto;min-height:44px;margin:0}
@media (max-width:600px){.ent .ent-sans-date{grid-template-columns:minmax(0,1fr)}.ent .ent-sans-date > .ent-saisie-date{grid-column:1;grid-row:auto;justify-content:stretch;margin-top:6px}.ent .ent-saisie-date > *{flex:1 1 100%}.ent .ent-saisie-date .gst-btn{width:100%}}
.ent-saisie-recap{display:grid;gap:12px;margin:10px 0}
.ent-saisie-bloc-titre{display:flex;align-items:center;gap:8px;margin:0 0 6px;font-size:.95rem;font-weight:800;color:var(--color-svv-ink)}
.ent-saisie-dl{display:grid;gap:4px;margin:0}
.ent-saisie-dl > div{display:flex;flex-wrap:wrap;gap:2px 10px}
.ent-saisie-dl dt{font-weight:700;color:var(--color-svv-muted);min-width:10rem}
.ent-saisie-dl dd{margin:0;color:var(--color-svv-ink)}
.ent-saisie-dates{display:flex;flex-direction:column;gap:2px}
.ent-saisie-question p{margin:0 0 10px;color:var(--color-svv-ink)}
/* 🔴 (20h43) « Oui » / « Non » sur toute la largeur, côte à côte (une moitié chacun) ; à 390 px, l'un sous l'autre */
.ent-saisie-ouinon{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.ent-saisie-ouinon .gst-btn{width:100%;min-height:44px;margin:0}
@media (max-width:600px){.ent-saisie-ouinon{grid-template-columns:1fr}}
.ent-saisie-ouinon .ent-saisie-ouinon--choisi{background:var(--color-svv-green-soft);border-color:var(--color-svv-green);color:var(--color-svv-green-ink)}
.ent-saisie-coche{display:flex;align-items:flex-start;gap:10px;min-height:44px;cursor:pointer;color:var(--color-svv-ink)}
.ent-saisie-coche input{width:22px;height:22px;flex:0 0 auto;margin:1px 0 0;accent-color:var(--color-svv-red)}
.ent-facture textarea[data-ent-appel-commentaire]{display:block;width:100%;box-sizing:border-box;min-height:5.2em;padding:10px 12px;border:1px solid var(--color-svv-line-strong);border-radius:9px;font:inherit;line-height:1.5;color:var(--color-svv-ink);background:var(--color-svv-surface);resize:vertical}
.ent-facture textarea[data-ent-appel-commentaire]:focus{border-color:var(--color-svv-ink);outline:none}
`;

'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ListeChoix, type OptionChoix } from '../location/ListeChoix';
import { NouvelApporteur } from './NouvelApporteur';
import { bilanVente, commissionNetteHt, coutTtcApporteur, htApporteur, LIBELLE_PARTIE, tvaApporteur, societePorteuse, LIBELLE_SOCIETE, partsHt, SOCIETES, TVA, type Partie, type Societe, type Unite } from '../../../../lib/transaction/modele';
import { autreUnite, LIBELLE_UNITE, TAUX_REMUNERATION_DEFAUT, tauxDuMontant } from '../../../../lib/transaction/commissions';
import { LES_DEUX, LIBELLE_SOCIETE_COMPTE, societeDOffice, type SocieteCompte } from '../../../../lib/transaction/societeNegociateur';
import { commissionneDePartie } from '../../../../lib/transaction/statutLigne';
import { auCentime, centimesRepartition, motifSomme, partieExterieure, partsParSociete, pourcentageDe, pourcentagesParSociete, totalRepartition, verifierRepartition } from '../../../../lib/transaction/repartition';
import { classeSens, ESPACE, eur, grouperSaisie, montantAffiche, Montants, montantsTexte, MOT_UNITE, nombreFr, pctFr, useAffichage } from './commun';
import { texteSaisie } from '../../../../lib/transaction/format';

/**
 * ══ 🔴 TUILE « TRANSACTION », LOTS D ET E (Arno, 27/10/2026) — LE BLOC « NÉGOCIATEURS ET RÉPARTITION », PARTAGÉ ═══════════════
 * Le même composant dans « Nouvelle vente » et dans le formulaire d'un compromis (aucune copie).
 *   · Apporteur (annuaire des apporteurs de la Location) et sa rétrocession TTC, déduite avant toute répartition.
 *   · LOT E — le TABLEAU DES PARTIES est affiché DÈS L'OUVERTURE, même sans négociateur : une ligne « Entrée du mandat » et une ligne
 *     « Sortie du mandat », chacune avec son négociateur (tous les comptes actifs, ceux sans société signalés), sa société, son % ET son
 *     montant € HT (l'un recalcule l'autre) ; « + Ajouter une partie extérieure » ajoute une ligne (nom, coordonnées, %, €) qu'une croix
 *     retire ; une ligne « Total » (% et commission nette) ; « Revenir au 50/50 » toujours visible.
 *   · Par défaut : deux négociateurs différents ⇒ 50 / 50 ; un seul, ou le même des deux côtés ⇒ 100 % (l'autre ligne à 0).
 *   · Somme ≠ 100 % : message en rouge sur la ligne Total ; le formulaire désactive « Enregistrer » avec l'explication (`etatSomme`), et
 *     la saisie reste à l'écran. Le serveur revérifie tout.
 */

/** LOT K — `societe` : « les_deux » pour un collaborateur des deux sociétés (la société se choisit alors vente par vente). */
export interface NegociateurRef { id: number; nom: string; societe: SocieteCompte | null;
  /** LOT S (441) — commissionné aujourd'hui (absent : oui ; un collaborateur l'est toujours). */
  commissionne?: boolean;
  /** 🔴 Mon espace (07/11/2026, 462) — le taux de commission de son profil (%) ; absent : non renseigné (à saisir dans « Mon espace »).
   *  🔴 (06/12/2026, décision 4) dans « Mon espace », la page ne porte que MON taux : celui d'un collègue est demandé au serveur au moment où
   *  je le choisis (`tauxADemander`, `LectureTaux`) — absent veut alors dire « pas dans la page », et non « non renseigné ». */
  tauxCommission?: number }
export interface ApporteurRef { id: number; nom: string;
  /** 🔴 D29 — un collaborateur (sa commission porte la TVA) ; absent ou faux : un apporteur externe (sans TVA). */
  interne?: boolean;
  /** 🔴 LOT AC — le libellé de l'annuaire (NOM Prénom) et le texte cherchable (nom, prénom, société, téléphones, e-mails). */
  libelle?: string; recherche?: string }
/**
 * Une partie à l'écran : sa part telle que saisie (texte), en % ou en € HT (la forme enregistrée : `montantHt`).
 * 🔴 LOT AN — `saisieTtc` : le texte tapé quand le sélecteur général est en TTC (montré tel quel) ; `texte` en porte la conversion en HT au
 * centime (même règle de TVA et des centimes que l'affichage). Jamais enregistré.
 */
export interface PartieEcran extends Omit<Partie, 'pourcentage' | 'montantHt'> { mode: 'pct' | 'eur'; texte: string; saisieTtc?: string }
/** Un montant à l'écran, tel que saisi, avec SON unité (LOT I). */
export interface MontantEcran { texte: string; unite: Unite;
  /**
   * LOT O — vrai : la commission n'est pas saisie, elle est PROPOSÉE (part de ce côté × commission TTC), recalculée à l'écran et convertie
   * quand l'unité change ; une frappe la rend saisie. Rien n'est écrit avant « Valider » / « Enregistrer ».
   */
  auto?: boolean;
  /**
   * 🔴 LOT R — le taux de rémunération (%) d'une commission de négociateur, tel que saisi ; absent ou vide : 50 %. Le montant proposé =
   * taux × la base (le CA que la vente apporte à sa société) ; un montant saisi recalcule le taux (l'un recalcule l'autre).
   */
  taux?: string;
  /**
   * 🔴 Mon espace (Arno, 07/11/2026) — le taux DOIT être saisi (aucun 50 % par défaut) : vide, pas de montant proposé, et « Enregistrer » est
   * refusé avec un message. Absent (la tuile Suivi CA) : vide vaut 50 %, comme avant.
   */
  tauxObligatoire?: boolean;
  /**
   * 🔴 (06/12/2026, décision 4) — le taux du collègue choisi n'a pas pu être lu au serveur (pas de réponse, ou refus) : le champ est vide, à
   * saisir, et le message le dit sans prétendre que son profil n'en a pas. Jamais enregistré.
   */
  tauxIllisible?: boolean }
/**
 * `parties[0]` : la ligne « Entrée du mandat », `parties[1]` : « Sortie du mandat » (toujours là) ; ensuite les parties extérieures.
 * LOT I (437) — `retroUnite` : l'unité de la rétrocession ; `commissions` : les commissions versées aux négociateurs d'entrée et de sortie
 * (null : la 437 n'est pas appliquée — rien ne se saisit, rien ne s'envoie, tout reste en TTC comme avant).
 */
export interface EtatRepartition { entreeId: number | null; sortieId: number | null; apporteurId: number | null; retroTexte: string; retroUnite?: Unite;
  /** 🔴 D29 — l'apporteur de la vente telle qu'elle est lue est un collaborateur (sinon externe, sans TVA) ; l'annuaire du formulaire prime. */
  apporteurInterne?: boolean;
  /** 🔴 LOT BH — l'apporteur écrit hors annuaire (import) gardé tel quel ; null ou absent : aucun (ou celui de l'annuaire). */
  apporteurNom?: string | null;
  /** 🔴 LOT BH — « Supprimer » : le lien apporteur ↔ affaire est retiré (même un nom écrit hors annuaire). */
  retirerApporteur?: boolean;
  commissions?: Record<'entree' | 'sortie', MontantEcran> | null; parties: PartieEcran[] }

/** LOT I — la rétrocession saisie : le montant VERSÉ, tel que la base le relira ; vide : 0. 🔴 D29 — un apporteur externe n'a pas de TVA : le
 *  montant tapé est le versé, quelle que soit l'unité ; un interne (collaborateur) : son TTC, comme avant. PUR. */
export const retroTtcDe = (etat: Pick<EtatRepartition, 'retroTexte' | 'retroUnite'>, interne = false): number => {
  const x = nombre(etat.retroTexte) ?? 0;
  return interne && etat.retroUnite === 'ht' ? x * TVA : x;
};

export function nombre(s: string): number | null {
  const t = s.replace(/[\s  €%]/g, '').replace(',', '.');
  return t === '' || !/^-?\d+(\.\d+)?$/.test(t) ? null : Number(t);
}
const texteNombre = (x: number): string => String(x).replace('.', ',');

/** Partie (modèle) → partie à l'écran. */
export const versEcran = (p: Partie): PartieEcran => ({ sorte: p.sorte, compteId: p.compteId, negociateur: p.negociateur, societe: p.societe, nom: p.nom, coordonnees: p.coordonnees,
  mode: p.pourcentage !== null ? 'pct' : 'eur', texte: texteNombre(p.pourcentage ?? p.montantHt ?? 0),
  // LOT S — non commissionné sur cette vente (figé, sinon son compte) : l'écran ne propose ni commission, ni calcul.
  ...(p.compteId !== null && !commissionneDePartie(p) ? { commissionne: false } : {}) });
const versModeleUne = (p: PartieEcran): Partie => {
  const x = nombre(p.texte) ?? (p.texte.trim() === '' ? 0 : Number.NaN);
  return { sorte: p.sorte, compteId: p.compteId, negociateur: p.negociateur, societe: p.societe, nom: p.nom, coordonnees: p.coordonnees,
    pourcentage: p.mode === 'pct' ? x : null, montantHt: p.mode === 'eur' ? x : null };
};
/**
 * Les lignes à l'écran → les parties enregistrées : une ligne interne SANS négociateur n'est pas une partie ; la ligne « Sortie » du
 * MÊME négociateur que l'entrée, à 0, non plus (il porte tout, une fois). PUR.
 */
export function versModele(parties: readonly PartieEcran[]): Partie[] {
  const entree = parties.find((p) => p.sorte === 'entree' || p.sorte === 'entree_sortie');
  return parties.filter((p) => {
    if (p.sorte === 'exterieure') return true;
    if (p.compteId === null) return false;
    if (p.sorte === 'sortie' && entree !== undefined && entree.compteId === p.compteId) return (nombre(p.texte) ?? 0) !== 0;
    return true;
  }).map(versModeleUne);
}

const ligne = (sorte: 'entree' | 'sortie', n: NegociateurRef | undefined, pct: number): PartieEcran => ({ sorte, compteId: n?.id ?? null, negociateur: n?.nom ?? null,
  societe: societeDOffice(n?.societe), nom: null, coordonnees: null, mode: 'pct', texte: texteNombre(pct), ...(n?.commissionne === false ? { commissionne: false } : {}) });
/** 🔴 LOT S — la partie (à l'écran) est-elle celle d'un négociateur NON COMMISSIONNÉ ? PUR. */
export const nonCommissionne = (p: Pick<PartieEcran, 'commissionne'> | undefined): boolean => p?.commissionne === false;
/** Les pourcentages par défaut des deux lignes : différents ⇒ 50/50 ; un seul ou le même ⇒ 100/0 ; aucun ⇒ 50/50 (à choisir). PUR. */
export function defautsLignes(entreeId: number | null, sortieId: number | null): [number, number] {
  if (entreeId !== null && sortieId !== null) return entreeId === sortieId ? [100, 0] : [50, 50];
  if (entreeId !== null) return [100, 0];
  if (sortieId !== null) return [0, 100];
  return [50, 50];
}
/** Les deux lignes internes par défaut, la ou les parties extérieures gardées (`garder`). PUR. */
export function partiesPour(negos: readonly NegociateurRef[], entreeId: number | null, sortieId: number | null, garder: readonly PartieEcran[] = []): PartieEcran[] {
  const [e, s] = defautsLignes(entreeId, sortieId);
  return [ligne('entree', negos.find((x) => x.id === entreeId), e), ligne('sortie', negos.find((x) => x.id === sortieId), s), ...garder.filter((p) => p.sorte === 'exterieure')];
}
/**
 * 🔴 LOT AZ (Arno) — « REVENIR AU 50/50 » : l'entrée et la sortie du mandat à 50 % CHACUNE de ce que laissent les parties extérieures (gardées
 * telles quelles : 20 % à une agence → 40 / 40) — y compris quand le MÊME négociateur tient les deux côtés (avant ce lot, la règle des lignes
 * par défaut lui donnait 100 / 0 : le lien semblait ne rien faire). Les lignes gardent leur négociateur et leur société ; les montants se
 * recalculent depuis la base (centimes du lot AH, à l'affichage). Un seul côté tenu (ou aucun) : les lignes par défaut d'avant — 50/50 n'y
 * serait pas enregistrable (une ligne sans négociateur n'est pas une partie). Rien n'est enregistré avant « Valider ». PUR.
 */
export function revenirAuCinquante(parties: readonly PartieEcran[], negos: readonly NegociateurRef[], entreeId: number | null, sortieId: number | null, netHt: number): PartieEcran[] {
  const exterieures = parties.filter((p) => p.sorte === 'exterieure');
  const defaut = partiesPour(negos, entreeId, sortieId, exterieures);
  if (entreeId === null || sortieId === null) return defaut;
  const pctExterieures = exterieures.reduce((t, p) => {
    const x = nombre(p.texte) ?? 0;
    return t + (p.mode === 'pct' ? x : pourcentageDe(x, netHt));
  }, 0);
  const moitie = texteNombre(Number((Math.max(0, 100 - pctExterieures) / 2).toPrecision(12)));
  const garde = (sorte: 'entree' | 'sortie', id: number, repli: PartieEcran): PartieEcran =>
    parties.find((p) => (p.sorte === sorte || (sorte === 'entree' && p.sorte === 'entree_sortie')) && p.compteId === id) ?? repli;
  return [{ ...garde('entree', entreeId, defaut[0]), sorte: 'entree', mode: 'pct', texte: moitie }, { ...garde('sortie', sortieId, defaut[1]), sorte: 'sortie', mode: 'pct', texte: moitie }, ...exterieures];
}
/** Une répartition enregistrée → les lignes de l'écran (toujours une ligne d'entrée et une de sortie). PUR. */
export function lignesDe(parties: readonly Partie[], negos: readonly NegociateurRef[]): PartieEcran[] {
  const es = parties.find((p) => p.sorte === 'entree_sortie');
  const e = parties.find((p) => p.sorte === 'entree');
  const s = parties.find((p) => p.sorte === 'sortie');
  const vide = (sorte: 'entree' | 'sortie'): PartieEcran => ligne(sorte, undefined, 0);
  const entree = es !== undefined ? { ...versEcran(es), sorte: 'entree' as const } : e !== undefined ? versEcran(e) : vide('entree');
  const sortie = s !== undefined ? versEcran(s) : es !== undefined ? { ...ligne('sortie', negos.find((x) => x.id === es.compteId), 0), negociateur: es.negociateur, societe: es.societe } : vide('sortie');
  return [entree, sortie, ...parties.filter((p) => p.sorte === 'exterieure').map(versEcran)];
}

/**
 * 🔴 LOT G (Arno) — SAISIR UNE PART. Exactement DEUX lignes : AUTO-COMPENSATION — la part saisie (en % ou en € HT) est bornée entre 0 et
 * 100 %, et l'autre ligne passe à son complément (60 → 40), le total fait toujours 100 %. Trois lignes ou plus (une partie extérieure) :
 * chaque ligne se saisit librement, la ligne Total vérifie la somme. PUR.
 */
export function saisirPart(parties: readonly PartieEcran[], i: number, mode: 'pct' | 'eur', texte: string, netHt: number): PartieEcran[] {
  const lignes = parties.map((p, j) => (j === i ? { ...p, mode, texte } : p));
  if (lignes.length !== 2) return lignes;
  const x = nombre(texte);
  const pct = x === null ? 0 : mode === 'pct' ? x : pourcentageDe(x, netHt);
  const borne = Math.min(100, Math.max(0, pct));
  if (x !== null && borne !== pct) lignes[i] = { ...lignes[i], mode: 'pct', texte: texteNombre(borne) };
  lignes[1 - i] = { ...lignes[1 - i], mode: 'pct', texte: texteNombre(Number((100 - borne).toPrecision(12))) };
  return lignes;
}

/** LOT G — retirer une partie extérieure : revenu à deux lignes, la première garde sa valeur et la seconde se recale sur 100 %. PUR. */
export function retirerPartie(parties: readonly PartieEcran[], i: number, netHt: number): PartieEcran[] {
  const reste = parties.filter((_, j) => j !== i);
  return reste.length === 2 ? saisirPart(reste, 0, reste[0].mode, reste[0].texte, netHt) : reste;
}

/**
 * LOT G — CHOISIR, CHANGER OU RETIRER le négociateur d'un côté (le formulaire ET le bouton de la carte : la même règle). Deux négociateurs
 * différents avant et après : la répartition personnalisée est CONSERVÉE ; sinon, les parts par défaut (50/50, ou 100 % pour un seul ou le
 * même négociateur). Avec une partie extérieure, les pourcentages restent tels quels (la ligne Total dit s'il faut les revoir). PUR.
 */
export function changerNegociateur(etat: EtatRepartition, cote: 'entree' | 'sortie', id: number | null, negos: readonly NegociateurRef[]): EtatRepartition {
  const entreeId = cote === 'entree' ? id : etat.entreeId;
  const sortieId = cote === 'sortie' ? id : etat.sortieId;
  const n = id === null ? undefined : negos.find((x) => x.id === id);
  const i = cote === 'entree' ? 0 : 1;
  const garder = (): PartieEcran[] => etat.parties.map((p, j) => (j === i ? { ...p, compteId: n?.id ?? null, negociateur: n?.nom ?? null, societe: societeDOffice(n?.societe),
    commissionne: n?.commissionne === false ? false : undefined } : p));
  const deux = (e: number | null, s: number | null): boolean => e !== null && s !== null && e !== s;
  // LOT I — le négociateur retiré : la commission de ce côté n'a plus de destinataire, elle est vidée (rien n'est encore enregistré).
  // LOT S — le négociateur d'avant était NON COMMISSIONNÉ : sa commission (gardée en base) n'est jamais reportée sur le nouveau ; ce côté repart proposé.
  const avant = etat.parties[i];
  const commissions = id === null && etat.commissions != null ? { ...etat.commissions, [cote]: { ...etat.commissions[cote], texte: '', auto: false } }
    : nonCommissionne(avant) && avant?.compteId !== id && etat.commissions != null ? { ...etat.commissions, [cote]: { texte: '', unite: etat.commissions[cote].unite, auto: true } } : etat.commissions;
  if (etat.parties.some((p) => p.sorte === 'exterieure') || (deux(etat.entreeId, etat.sortieId) && deux(entreeId, sortieId))) return { ...etat, entreeId, sortieId, commissions, parties: garder() };
  // 🔴 Mon espace (07/11/2026) — l'AUTRE côté, s'il garde son négociateur, garde aussi la structure déjà choisie pour cette vente (collaborateur des
  // deux structures) : choisir le collègue d'en face ne la redemande pas.
  const parties = partiesPour(negos, entreeId, sortieId).map((p, j) => {
    const avantJ = etat.parties[j];
    return j !== i && j < 2 && avantJ !== undefined && p.compteId !== null && p.compteId === avantJ.compteId && p.societe === null && avantJ.societe !== null ? { ...p, societe: avantJ.societe } : p;
  });
  return { ...etat, entreeId, sortieId, commissions, parties };
}

/** LOT E — l'état de la somme pour le formulaire : les parties retenues et, si elle ne fait pas 100 %, la phrase (Enregistrer désactivé). PUR. */
export function etatSomme(etat: EtatRepartition, honorairesTtc: number, interne = etat.apporteurInterne === true): { parties: Partie[]; netHt: number; motif: string | null } {
  const commission = Number.isFinite(honorairesTtc) ? honorairesTtc : 0;
  const netHt = commissionNetteHt(commission, retroTtcDe(etat, interne), interne);
  const parties = versModele(etat.parties);
  return { parties, netHt, motif: parties.length === 0 ? null : motifSomme(parties, netHt) };
}

// ── 🔴 MON ESPACE (Arno, 07/11/2026) : RÉPARTITION DES HONORAIRES ≠ TAUX DE COMMISSION ─────────────────────────────────────────

/**
 * Le TAUX DE COMMISSION d'un côté pré-rempli depuis le PROFIL de son négociateur (migration 462) : son taux s'il est renseigné, sinon VIDE, à
 * saisir (Arno, 07/11/2026 : aucun 50 % par défaut). Il reste modifiable pour ce compromis. Sans commissions à l'écran (avant la 437) : rien ne change. PUR.
 */
export function avecTauxDuProfil(etat: EtatRepartition, cote: 'entree' | 'sortie', negos: readonly NegociateurRef[]): EtatRepartition {
  const id = cote === 'entree' ? etat.entreeId : etat.sortieId;
  return avecTaux(etat, cote, id === null ? null : negos.find((n) => n.id === id)?.tauxCommission ?? null);
}
/**
 * Le taux de commission d'un côté POSÉ tel qu'il vient du profil de son négociateur : `taux` s'il est renseigné, sinon VIDE, à saisir (Arno,
 * 07/11/2026 : aucun 50 % par défaut). 🔴 (06/12/2026, décision 4) `illisible` : le serveur n'a pas pu le rendre — vide aussi, et le message le
 * dit (`motifTauxCote`). Il reste modifiable pour ce compromis. Sans commissions à l'écran (avant la 437) : rien ne change. PUR.
 */
export function avecTaux(etat: EtatRepartition, cote: 'entree' | 'sortie', taux: number | null, illisible = false): EtatRepartition {
  if (etat.commissions == null) return etat;
  const c: MontantEcran = { ...etat.commissions[cote] };
  delete c.tauxIllisible; // (la marque d'une lecture manquée ne survit pas à un nouveau choix)
  return { ...etat, commissions: { ...etat.commissions, [cote]: { ...c, taux: taux !== null ? texteTaux(taux) : '', tauxObligatoire: true, ...(illisible ? { tauxIllisible: true } : {}) } } };
}

// ── 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 4) : LE TAUX D'UN COLLÈGUE EST DEMANDÉ AU SERVEUR AU MOMENT DU CHOIX ─────────────────────────

/** Ce que le serveur rend du taux du collègue choisi : son taux (null : non renseigné dans son profil), ou « illisible » (pas de réponse, ou refus). */
export type TauxLu = { taux: number | null } | { illisible: true };
/** La lecture du taux du collègue choisi, pour CE compromis. Ne rejette jamais : un échec est « illisible ». */
export type LectureTaux = (negociateurId: number) => Promise<TauxLu>;
/**
 * Le taux de ce négociateur est-il À DEMANDER au serveur ? Oui s'il est commissionné (sinon l'écran n'affiche jamais de taux pour lui) et que
 * son taux n'est pas dans la page — la page de « Mon espace » ne porte que le mien. PUR.
 */
export const tauxADemander = (n: NegociateurRef | undefined): n is NegociateurRef => n !== undefined && n.commissionne !== false && n.tauxCommission === undefined;

/** Le motif d'un taux de commission hors bornes (0 à 100 %) d'un côté, ou null ; vide : le défaut (50 %), sauf taux obligatoire (Mon espace) : à saisir.
 *  Non commissionné : sans objet. PUR. */
export function motifTauxCote(etat: Pick<EtatRepartition, 'parties' | 'commissions'>, cote: 'entree' | 'sortie'): string | null {
  const c = etat.commissions?.[cote];
  const brut = c?.taux;
  const p = etat.parties[cote === 'entree' ? 0 : 1];
  if (p === undefined || p.compteId === null || nonCommissionne(p)) return null;
  // 🔴 (06/12/2026) le taux n'a pas pu être lu au serveur au moment du choix : on ne dit pas que son profil n'en a pas
  if ((brut === undefined || brut.trim() === '') && c?.tauxObligatoire === true && c.tauxIllisible === true)
    return `Saisissez le taux de commission de ${p.negociateur ?? 'ce collaborateur'} (entre 0 et 100 %) : son profil n’a pas pu être lu.`;
  if ((brut === undefined || brut.trim() === '') && c?.tauxObligatoire === true)
    return `Saisissez le taux de commission de ${p.negociateur ?? 'ce collaborateur'} (entre 0 et 100 %) : aucun taux n’est renseigné dans son profil.`;
  if (brut === undefined || brut.trim() === '') return null;
  const x = nombre(brut);
  return x !== null && x >= 0 && x <= 100 ? null : `Le taux de commission de ${p.negociateur ?? 'ce collaborateur'} doit être compris entre 0 et 100 %.`;
}
/** Le premier taux hors bornes (le formulaire désactive « Enregistrer » ; le serveur refuse aussi). PUR. */
export const motifTaux = (etat: Pick<EtatRepartition, 'parties' | 'commissions'>): string | null => motifTauxCote(etat, 'entree') ?? motifTauxCote(etat, 'sortie');

/**
 * 🔴 « LES DEUX CÔTÉS » (Arno, 07/11/2026) — 100 % des honoraires reviennent à la structure du collaborateur : UNE ligne « entrée et sortie du
 * mandat » à 100 % (la forme que le calcul des commissions compte une seule fois), non modifiable ; seul son taux de commission se saisit
 * (pré-rempli depuis son profil). Plus de partage entrée / sortie ni de cumul à saisir. PUR.
 */
export function repartitionDeuxCotes(base: EtatRepartition, compte: NegociateurRef, societe: Societe): EtatRepartition {
  const partie: PartieEcran = { ...ligne('entree', compte, 100), sorte: 'entree_sortie', societe };
  const commissions = base.commissions == null ? base.commissions : { entree: { texte: '', unite: base.commissions.entree.unite, auto: true }, sortie: { texte: '', unite: base.commissions.sortie.unite, auto: true } };
  return avecTauxDuProfil({ ...base, entreeId: compte.id, sortieId: compte.id, commissions, parties: [partie] }, 'entree', [compte]);
}
/** La répartition à l'écran est-elle celle des « deux côtés » (une seule ligne « entrée et sortie ») ? PUR. */
export const estDeuxCotes = (etat: Pick<EtatRepartition, 'parties'>): boolean => etat.parties.length === 1 && etat.parties[0].sorte === 'entree_sortie';
/** « Entrée et sortie du mandat — Prénom NOM — STRUCTURE — 100 % des honoraires ». PUR. */
export const libelleDeuxCotes = (p: Pick<PartieEcran, 'negociateur' | 'societe'>): string =>
  `Entrée et sortie du mandat — ${p.negociateur ?? 'collaborateur'} — ${p.societe === null ? 'structure à renseigner' : LIBELLE_SOCIETE[p.societe]} — 100 % des honoraires`;

export function BlocRepartition({ etat, onChange, negociateurs, apporteurs, honorairesTtc, societeVente, desactive = false, seulementParts = false, collegues, apporteurEnLigne, commissionsMasquees = false,
  tauxDuProfil = false, motTaux, parCote = false, lireTaux, onAttenteTaux }: {
  /**
   * 🔴 MON ESPACE (Arno, 07/11/2026) — PRÉSENTATION « par côté » : un grand bloc par côté, coupé en ① « Répartition du chiffre d'affaires » et
   * ② « Commission du négociateur » ; le total coupé de même. Les MÊMES champs et contrôles, seule la disposition change. Absent (la tuile) : inchangé.
   */
  parCote?: boolean;
  /** 🔴 MON ESPACE (07/11/2026) — un négociateur choisi pré-remplit le taux de commission de son côté depuis son profil (462). Absent : rien ne change. */
  tauxDuProfil?: boolean;
  /**
   * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 4) — avec `tauxDuProfil` : la lecture, au serveur, du taux du collègue que l'on vient de
   * choisir (la page ne porte plus les taux des collègues). Absent : le taux se lit dans la liste, comme avant.
   */
  lireTaux?: LectureTaux;
  /** 🔴 (06/12/2026) — l'hôte sait qu'un taux arrive (vrai) ou que plus rien n'est attendu (faux) : il n'enregistre pas entre le choix et son taux. */
  onAttenteTaux?: (enAttente: boolean) => void;
  /** 🔴 MON ESPACE (07/11/2026) — le mot du champ du taux (« Taux de commission (%) ») ; absent : « Taux de rémunération (%) », inchangé. */
  motTaux?: string;
  /**
   * 🔴 MON ESPACE, LOT 6 — la vue personnelle : les commissions versées aux négociateurs ne se voient ni ne se modifient ici (celle de l'autre
   * collègue reste privée ; le serveur reprend celles qui sont enregistrées) ; absent (la tuile Suivi CA) : rien ne change.
   */
  commissionsMasquees?: boolean;
  /** 🔴 LOT BH — une affaire DÉJÀ créée (« Modifier ») : la ligne de l'apporteur et ses boutons (le composant des Informations communes), au-dessus
   *  du sélecteur et du champ de la création, qui restent (aucun retrait sans l'accord d'Arno pour eux) : tous écrivent le même état. */
  apporteurEnLigne?: ReactNode;
  etat: EtatRepartition; onChange: (e: EtatRepartition) => void; negociateurs: readonly NegociateurRef[]; apporteurs: readonly ApporteurRef[];
  /** La commission TTC saisie (NaN : pas encore lisible). */
  honorairesTtc: number;
  /** La société où la vente est saisie (sans négociateur : toute la commission lui revient, comme avant). */
  societeVente: Societe;
  desactive?: boolean;
  /**
   * 🔴 LOT T — le réglage de la répartition ouvert depuis le bouton « CRITERIMMO · 40 % » d'une colonne de la carte : les parts seules (% / €,
   * auto-compensation à deux parties, partie extérieure, société d'un collaborateur des deux sociétés) ; ni apporteur, ni choix du négociateur,
   * ni commission (ils restent dans « Modifier » et sous le bouton du négociateur). Absent : le bloc complet, inchangé.
   */
  seulementParts?: boolean;
  /**
   * 🔴 LOT AC — les comptes de l'interface (collègue rattaché, compte d'un interne) : avec eux, « + Ajouter un nouvel apporteur » sous la liste
   * des apporteurs (absents : réponse d'avant ce lot, pas de création).
   */
  collegues?: readonly OptionChoix[];
}) {
  // LOT AC — les apporteurs créés ici s'ajoutent à la liste (l'annuaire est relu au prochain chargement) ; la fenêtre de création.
  const [ajoutes, setAjoutes] = useState<ApporteurRef[]>([]);
  const [nouveau, setNouveau] = useState<string | null>(null);
  const annuaire = [...apporteurs, ...ajoutes.filter((a) => !apporteurs.some((x) => x.id === a.id))];
  const creation = collegues !== undefined;
  // 🔴 D29 — l'apporteur choisi est-il un collaborateur (l'annuaire) ? Sinon externe : sans TVA, déduit en entier du HT
  const fiche = annuaire.find((a) => a.id === etat.apporteurId);
  const apporteurInterne = fiche !== undefined ? fiche.interne === true : etat.apporteurInterne === true;
  const retro = retroTtcDe(etat, apporteurInterne);
  const commission = Number.isFinite(honorairesTtc) ? honorairesTtc : 0;
  const net = commissionNetteHt(commission, retro, apporteurInterne);
  const lignesModele = etat.parties.map(versModeleUne);
  const parts = partsHt(lignesModele, net);
  // LOT U — les montants des cases « Part (€ HT) » calculées, au centime, la somme juste sur la base.
  // 🔴 LOT AH — la règle unique des centimes (celle du tableau de la carte) : la porteuse absorbe l'écart ; à défaut (somme ≠ 100 %), la règle du lot U.
  const porteuseEcran = societePorteuse({ societe: societeVente, repartition: { parties: lignesModele, retroApporteurTtc: retro } });
  const eurAffiches = centimesRepartition(lignesModele, commission, retro, porteuseEcran, 'ht', apporteurInterne)?.parts ?? montantsAffiches(etat.parties, parts, net);
  const { parties, motif: motifTotal } = etatSomme(etat, honorairesTtc, apporteurInterne);
  // Sans aucun négociateur (rien n'est encore une partie), le total se lit sur les lignes affichées.
  const total = totalRepartition(parties.length === 0 ? lignesModele : parties, net);
  const parSociete = partsParSociete(parties, commission, retro, apporteurInterne);
  const pcts = pourcentagesParSociete(parties, net);
  const pctTexte = (x: number): string => pctFr(x);
  // 🔴 LOT AM — l'unité affichée en grand (« HT | TTC » de l'onglet) ; les champs de saisie gardent la leur.
  const u = useAffichage();
  const autre = parties.length === 0 ? null : verifierRepartition(parties, commission, retro, apporteurInterne);
  const motifAutre = autre !== null && motifTotal === null && motifSocieteVente(etat, negociateurs) === null ? autre : null;
  const optionsNego = negociateurs.map((n) => ({ id: n.id, libelle: `${n.nom} — ${n.societe === null ? 'société à renseigner dans Comptes' : LIBELLE_SOCIETE_COMPTE[n.societe]}` }));
  // LOT K — un collaborateur des deux sociétés : la société de SA partie se choisit pour cette vente (obligatoire).
  const deux = (p: PartieEcran): boolean => estDesDeux(p, negociateurs);
  const motifChoix = motifSocieteVente(etat, negociateurs);
  // 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 4) — LE TAUX D'UN COLLÈGUE N'EST PLUS DANS LA PAGE : il est demandé au serveur AU MOMENT
  // DU CHOIX (`lireTaux`). Le choix et son taux arrivent ENSEMBLE à l'écran, d'un seul geste, comme avant : pendant l'aller-retour, seule la
  // liste montre déjà le nom choisi (`enAttente`), le reste du formulaire ne bouge pas — jamais de champ vide ni de « aucun taux n'est
  // renseigné » qui passe. Un autre choix sur le même côté, ou la fermeture du formulaire, périme la lecture en cours (`jetons`) : sa réponse
  // est ignorée. La réponse s'applique à l'état que l'écran montre À SON ARRIVÉE (`suivi`), pas à celui du moment du clic.
  const [enAttente, setEnAttente] = useState<Partial<Record<'entree' | 'sortie', number>>>({});
  const suivi = useRef({ jetons: { entree: 0, sortie: 0 }, enAttente: {} as Partial<Record<'entree' | 'sortie', number>>, etat, onChange, negociateurs, onAttenteTaux });
  useLayoutEffect(() => { Object.assign(suivi.current, { etat, onChange, negociateurs, onAttenteTaux }); });
  useEffect(() => { const s = suivi.current; return () => { s.jetons.entree += 1; s.jetons.sortie += 1; }; }, []);
  const poserAttente = (cote: 'entree' | 'sortie', id: number | null): void => {
    const s = suivi.current;
    const a = { ...s.enAttente };
    if (id === null) delete a[cote]; else a[cote] = id;
    s.enAttente = a;
    setEnAttente(a);
    s.onAttenteTaux?.(a.entree !== undefined || a.sortie !== undefined);
  };
  const choisirNego = (i: 0 | 1, v: string): void => {
    const cote = i === 0 ? 'entree' : 'sortie';
    const id = v === '' ? null : Number(v);
    const s = suivi.current;
    const jeton = ++s.jetons[cote];
    const n = id === null ? undefined : negociateurs.find((x) => x.id === id);
    if (!tauxDuProfil || lireTaux === undefined || !tauxADemander(n)) {
      // le taux est dans la page (le mien), ou l'écran n'en affiche pas (aucun négociateur, non commissionné) : d'un seul geste, comme avant
      if (s.enAttente[cote] !== undefined) poserAttente(cote, null);
      const suivant = changerNegociateur(etat, cote, id, negociateurs);
      onChange(tauxDuProfil ? avecTauxDuProfil(suivant, cote, negociateurs) : suivant);
      return;
    }
    poserAttente(cote, n.id);
    void lireTaux(n.id).then((lu) => lu, (): TauxLu => ({ illisible: true })).then((lu) => {
      if (s.jetons[cote] !== jeton) return;
      const suivant = avecTaux(changerNegociateur(s.etat, cote, n.id, s.negociateurs), cote, 'taux' in lu ? lu.taux : null, 'illisible' in lu);
      s.etat = suivant;
      // (d'un seul rendu, tout de suite : le négociateur, son taux, et la fin de l'attente)
      flushSync(() => { s.onChange(suivant); poserAttente(cote, null); });
    });
  };
  const changerPartie = (i: number, p: Partial<PartieEcran>): void => onChange({ ...etat, parties: etat.parties.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const changerPart = (i: number, mode: 'pct' | 'eur', texte: string): void => onChange({ ...etat, parties: saisirPart(etat.parties, i, mode, texte, net).map((p) => (p.saisieTtc === undefined ? p : { ...p, saisieTtc: undefined })) });
  // 🔴 LOT AN — une part en € tapée en TTC (sélecteur général) : convertie en HT au centime pour la répartition ; le texte tapé reste affiché.
  const changerPartTtc = (i: number, texte: string): void => {
    const x = nombre(texte);
    const ht = x === null ? texte : texteNombre(auCentime(x / TVA));
    const lignes = saisirPart(etat.parties, i, 'eur', ht, net).map((p) => (p.saisieTtc === undefined ? p : { ...p, saisieTtc: undefined }));
    onChange({ ...etat, parties: lignes.map((p, j) => (j === i && p.mode === 'eur' ? { ...p, saisieTtc: texte } : p)) });
  };
  const eurTtc = centimesRepartition(lignesModele, commission, retro, porteuseEcran, 'ttc', apporteurInterne)?.parts;
  // 🔴 LOT AN — la case « Part (€) » en cours de frappe (tel que tapé) ; les autres, mises en forme.
  const [eurEnSaisie, setEurEnSaisie] = useState<number | null>(null);
  const deuxCotes = estDeuxCotes(etat);
  const liens = <>
    <button type="button" className="trx-bouton-lien" onClick={() => onChange({ ...etat, parties: [...etat.parties, versEcran(partieExterieure())] })} data-ajouter-exterieure>+ Ajouter une partie extérieure</button>
    <button type="button" className="trx-bouton-lien" onClick={() => onChange({ ...etat, parties: revenirAuCinquante(etat.parties, negociateurs, etat.entreeId, etat.sortieId, commissionNetteHt(commission, retro, apporteurInterne)) })} data-revenir-5050>Revenir au 50/50</button>
  </>;

  return (
    <fieldset className="trx-plein trx-parts" data-bloc-repartition disabled={desactive}>
      <legend className="loc-muet">{seulementParts ? 'Répartition des honoraires' : 'Apporteur et répartition des honoraires'}</legend>
      {parCote && <style>{CSS_PAR_COTE}</style>}
      {!seulementParts && apporteurEnLigne !== undefined && <div className="trx-form"><div className="trx-plein" data-apporteur-formulaire>
        <span className="loc-muet">Apporteur d’affaires</span> {apporteurEnLigne}</div></div>}
      {!seulementParts && <div className="trx-form">
        <label>Apporteur d’affaires
          {/* 🔴 LOT AC (Arno) — le sélecteur avec recherche (celui des négociateurs) : « Rechercher un apporteur » (nom, prénom, société) ; tout en
              bas, et seul choix quand rien n'est trouvé : « + Ajouter un nouvel apporteur « texte » ». */}
          <ListeChoix options={[...annuaire.map((a) => ({ id: a.id, libelle: a.nom, ...(a.recherche !== undefined ? { recherche: a.recherche } : {}) })),
            ...(creation ? [{ id: '+', libelle: '+ Ajouter un nouvel apporteur' }] : [])]} valeur={etat.apporteurId === null ? '' : String(etat.apporteurId)} vide="Aucun"
            libelle="Apporteur d’affaires" onChange={(v) => { if (v === '+') { setNouveau(''); return; } onChange({ ...etat, apporteurId: v === '' ? null : Number(v) }); }}
            donnees={{ 'data-champ': 'apporteur-annuaire' }}
            recherche={{ placeholder: 'Rechercher un apporteur', ...(creation ? { onCreer: (t: string) => setNouveau(t), libelleCreer: (t: string) => `+ Ajouter un nouvel apporteur « ${t} »` } : {}) }} />
          <span className="loc-muet">L’annuaire des apporteurs de la Location.</span></label>
        {nouveau !== null && collegues !== undefined && (
          <div className="trx-plein">
            <NouvelApporteur texte={nouveau} annuaire={annuaire} collegues={collegues} onFermer={() => setNouveau(null)}
              onChoisir={(id) => { setNouveau(null); onChange({ ...etat, apporteurId: id }); }}
              onCree={(a) => { setAjoutes((x) => [...x, a]); setNouveau(null); onChange({ ...etat, apporteurId: a.id }); }} />
          </div>
        )}
        <ChampMontantUnite mot="Rétrocession de l’apporteur" valeur={{ texte: etat.retroTexte, unite: etat.retroUnite ?? 'ttc' }} avecHt={etat.commissions != null}
          onChange={(m) => onChange({ ...etat, retroTexte: m.texte, retroUnite: m.unite })} champ="retro" aide="Déduite avant toute répartition." />
      </div>}

      {/* 🔴 LOT U (Arno) — en tête, la base de répartition : commission de la vente − apporteur(s) = base (TTC et HT), en direct. */}
      <ResumeBase commissionTtc={commission} apporteurs={etat.apporteurId === null && retro === 0 ? []
        : [{ nom: apporteurs.find((a) => a.id === etat.apporteurId)?.nom ?? null, ttc: retro, interne: apporteurInterne }]} />
      {deuxCotes && <DeuxCotes etat={etat} onChange={onChange} commission={commission} retro={retro} apporteurInterne={apporteurInterne} commissionsMasquees={commissionsMasquees}
        {...(motTaux === undefined ? {} : { motTaux })} parCote={parCote} />}
      {!deuxCotes && <ul className="trx-journal trx-parties" data-parties>
        {etat.parties.map((p, i) => {
          const interne = p.sorte !== 'exterieure';
          const pctAffiche = p.mode === 'pct' ? p.texte : (Number.isFinite(parts[i]) ? texteNombre(pourcentageDe(parts[i], net)) : '');
          // 🔴 LOT AN — la case « Part (€) » dans l'unité du sélecteur général : en TTC, le texte tapé ou la part TTC au centime (règle du lot AH).
          const eurAffiche = u === 'ttc'
            ? (p.mode === 'eur' ? p.saisieTtc ?? texteDansUnite(p.texte, 'ht', 'ttc') : (eurTtc !== undefined && Number.isFinite(eurTtc[i]) ? texteCentimes(eurTtc[i]) : Number.isFinite(eurAffiches[i]) ? texteCentimes(eurAffiches[i] * TVA) : ''))
            : (p.mode === 'eur' ? p.texte : (Number.isFinite(eurAffiches[i]) ? texteCentimes(eurAffiches[i]) : ''));
          const cote: 'entree' | 'sortie' = i === 0 ? 'entree' : 'sortie';
          const tete = <div className="trx-partie-tete">
                <strong>{interne ? LIBELLE_PARTIE[p.sorte] : 'Partie extérieure'}</strong>
                {interne && <span className={p.compteId !== null && p.societe === null ? 'trx-alerte' : 'loc-muet'} data-societe-partie={i}>
                  {p.compteId === null ? 'négociateur à choisir' : p.societe === null ? (deux(p) ? 'société à choisir pour cette vente' : '⚠ société à renseigner dans Comptes') : LIBELLE_SOCIETE[p.societe]}</span>}
                {!interne && <button type="button" className="trx-croix" aria-label="Retirer cette partie extérieure" title="Retirer cette partie extérieure"
                  onClick={() => onChange({ ...etat, parties: retirerPartie(etat.parties, i, net) })} data-retirer-exterieure>×</button>}
              </div>;
          const repartitionDuCote = <>
              <div className="trx-part">
                {interne && seulementParts ? <span className="trx-partie-nego" data-nego-partie={i}>{p.negociateur ?? 'négociateur à choisir'}</span> : interne ? (
                  <label>Négociateur
                    <ListeChoix options={optionsNego} valeur={enAttente[cote] !== undefined ? String(enAttente[cote]) : p.compteId === null ? '' : String(p.compteId)} vide="— à choisir —" libelle={LIBELLE_PARTIE[p.sorte]}
                      onChange={(v) => choisirNego(i === 0 ? 0 : 1, v)} donnees={{ 'data-champ': i === 0 ? 'entree' : 'sortie' }} recherche={{ placeholder: 'Rechercher un négociateur' }} /></label>
                ) : <>
                  <label>Nom (autre agence, confrère)<input value={p.nom ?? ''} onChange={(e) => changerPartie(i, { nom: e.target.value })} data-partie-nom /></label>
                  <label>Coordonnées (facultatif)<input value={p.coordonnees ?? ''} onChange={(e) => changerPartie(i, { coordonnees: e.target.value })} data-partie-coordonnees /></label>
                </>}
                <label>Part (%)<input inputMode="decimal" value={pctAffiche} onChange={(e) => changerPart(i, 'pct', e.target.value)} data-partie-pct={i} /></label>
                <label>Part (€ {MOT_UNITE[u]})<input inputMode="decimal" value={eurEnSaisie === i ? eurAffiche : grouperSaisie(eurAffiche)} onChange={(e) => (u === 'ttc' ? changerPartTtc(i, e.target.value) : changerPart(i, 'eur', e.target.value))}
                  onFocus={() => setEurEnSaisie(i)} onBlur={() => setEurEnSaisie(null)} data-partie-eur={i} /></label>
              </div>
              {interne && deux(p) && <ChoixSocieteVente valeur={p.societe} onChoisir={(s) => onChange(choisirSocietePartie(etat, i, s))} cle={`partie-${i}`} />}
              {interne && p.compteId !== null && p.societe === null && !deux(p) && (
                <span className="trx-alerte" role="status" data-explication-societe={i}>
                  La répartition ne peut pas affecter cette part : {p.negociateur} n’a pas de société (CRITERIMMO ou MACJ). Renseignez-la dans Comptes.</span>
              )}
              {interne && p.compteId === null && (nombre(p.texte) ?? 0) !== 0 && <span className="loc-muet">Sans négociateur, cette part n’est pas comptée.</span>}
            </>;
          const propose = interne && i < 2 ? propositionCommission(etat, cote, commission, apporteurInterne) : null;
          const commissionDuCote = <>
              {/* LOT I — la commission versée au négociateur de ce côté (entrée : ligne 0, sortie : ligne 1), HT ou TTC au choix. */}
              {interne && i < 2 && !seulementParts && commissionsMasquees && <span className="loc-muet" data-commission-masquee={i === 0 ? 'entree' : 'sortie'}>Commission versée : non modifiable depuis « Mon espace » (elle reste telle qu’enregistrée).</span>}
              {interne && i < 2 && !seulementParts && !commissionsMasquees && (etat.commissions != null ? (
                p.compteId === null ? <span className="loc-muet" data-commission-sans-negociateur={i === 0 ? 'entree' : 'sortie'}>Commission versée : choisissez d’abord le négociateur.</span>
                  // 🔴 LOT S — non commissionné : ni commission, ni taux, ni calcul ; sa part reste dans la répartition.
                  : nonCommissionne(p) ? <span className="loc-muet" data-non-commissionne-form={i === 0 ? 'entree' : 'sortie'}>Non commissionné</span>
                  : <><ChampMontantUnite mot={`Commission versée à ${p.negociateur ?? 'ce négociateur'}`} valeur={etat.commissions[i === 0 ? 'entree' : 'sortie']} avecHt
                    propose={propose} {...(motTaux === undefined ? {} : { motTaux })} sansLignePropose={parCote}
                    onChange={(m) => onChange({ ...etat, commissions: { ...etat.commissions!, [i === 0 ? 'entree' : 'sortie']: m } })} champ={`commission-${i === 0 ? 'entree' : 'sortie'}`} />
                    {/* 🔴 Mon espace (07/11/2026) — la base de SA commission : sa part des honoraires. */}
                    {parCote && propose !== null && <span className="loc-muet" data-base-commission={cote}>calculée sur sa part de {eur(propose.baseTtc)}{ESPACE}TTC</span>}
                    {/* 🔴 Mon espace (07/11/2026) — propre à chaque collaborateur, sans plafond commun : seulement entre 0 et 100 %. */}
                    {motifTauxCote(etat, i === 0 ? 'entree' : 'sortie') !== null && <span className="trx-alerte" role="status" data-motif-taux={i === 0 ? 'entree' : 'sortie'}>{motifTauxCote(etat, i === 0 ? 'entree' : 'sortie')}</span>}</>
              ) : <span className="loc-muet" data-commission-indisponible>Commission versée au négociateur : disponible après la mise à jour de la base (migration 437).</span>)}
            </>;
          const noteExterieure = !interne && <span className="loc-muet">Inter-cabinet extérieur : reversé par la société porteuse du mandat (dans ses commissions versées).</span>;
          // 🔴 Mon espace (Arno, 07/11/2026) — un GRAND BLOC par côté : ① la répartition du CA, ② la commission du négociateur (une partie extérieure : ① seule).
          if (parCote) return (
            <li key={i} className="trx-partie trx-cote" data-partie={p.sorte} data-ligne-partie={i} data-cote-bloc={interne ? cote : 'exterieure'}>
              <h5 className="trx-cote-titre" data-titre-cote>{interne ? TITRE_COTE[cote] : 'Partie extérieure'}</h5>
              <div className="trx-zones">
                <section className="trx-zone trx-zone--ca" data-zone="ca" aria-label="Répartition du chiffre d’affaires">
                  <h6 className="trx-zone-titre">① Répartition du chiffre d’affaires</h6>
                  <p className="trx-zone-rappel">{RAPPEL_CA}</p>
                  {tete}
                  {repartitionDuCote}
                  {noteExterieure}
                </section>
                {interne && <section className="trx-zone trx-zone--commission" data-zone="commission" aria-label="Commission du négociateur">
                  <h6 className="trx-zone-titre">② Commission du négociateur</h6>
                  <p className="trx-zone-rappel">{RAPPEL_COMMISSION}</p>
                  {commissionDuCote}
                </section>}
              </div>
            </li>
          );
          return (
            <li key={i} className="trx-partie" data-partie={p.sorte} data-ligne-partie={i}>
              {tete}
              {repartitionDuCote}
              {commissionDuCote}
              {noteExterieure}
            </li>
          );
        })}
        {!parCote && <li className="trx-partie trx-partie--total" data-total-repartition>
          <div className="trx-partie-tete">
            <strong>Total</strong>
            <span className="trx-total" data-total-pct>{Number.isFinite(total.pourcentage) ? pctFr(total.pourcentage) : '—'}</span>
            <span data-total-eur>{Number.isFinite(total.montantHt) ? <Montants disposition="ligne" ht={total.montantHt} ttc={total.montantHt * TVA} /> : `—${ESPACE}${MOT_UNITE[u]}`}</span>
          </div>
          {parties.length === 0 && <span className="loc-muet" data-sans-repartition>Aucun négociateur choisi : pas de répartition, toute la commission va à {LIBELLE_SOCIETE[societeVente]}.</span>}
          {motifTotal !== null && <span className="trx-alerte" role="status" data-motif-repartition>{motifTotal}</span>}
          {motifAutre !== null && <span className="trx-alerte" role="status" data-motif-repartition-autre>{motifAutre}</span>}
          {motifChoix !== null && <span className="trx-alerte" role="status" data-motif-societe-vente>{motifChoix}</span>}
          {parties.length > 0 && (() => {
            // 🔴 LOT R — la société PORTEUSE (négociateur d'entrée) encaisse le CA de la vente ; la part de l'autre société lui est reversée.
            const b = bilanVente({ societe: societeVente, honorairesTtc: commission, repartition: { parties, retroApporteurTtc: retro, apporteurInterne } }, null);
            const porteuse = b.porteuse;
            // 🔴 LOT AJ (Arno) — les montants au centime par LA règle du lot AH (`centimesRepartition`, celle de la carte) ; à défaut (somme ≠ 100 %),
            // l'arrondi simple d'avant. « Part X » et « reversé vers X » portaient le même montant : UNE mention « Part X − Reversé en inter-cabinet
            // vers X », en rouge (fusion autorisée par Arno) ; idem pour l'extérieur. La part de la porteuse reste la sienne, en tête.
            const c = centimesRepartition(parties, commission, retro, porteuse, 'ht', apporteurInterne);
            // LOT AM — le TTC au centime par la même règle (`unite: 'ttc'`), pour l'unité affichée en grand.
            const cT = centimesRepartition(parties, commission, retro, porteuse, 'ttc', apporteurInterne);
            const caHt = c?.commissionHt ?? b.caHt;
            const partDe = (s: Societe): number => c?.parSociete[s] ?? parSociete.societe[s];
            const ttcDe = (s: Societe): number => cT?.parSociete[s] ?? parSociete.societe[s] * TVA;
            const recoit = SOCIETES.filter((s) => s !== porteuse && partDe(s) > 0);
            const exterieurHt = c === null ? parSociete.exterieurHt : c.exterieurs.reduce((t, e) => t + e.ht, 0);
            const noms = c === null ? [] : c.exterieurs.filter((e) => e.ht > 0).map((e) => e.nom);
            const exterieurTtc = cT === null ? exterieurHt * TVA : cT.exterieurs.reduce((t, e) => t + e.ht, 0);
            return <>
              <span className="loc-muet" data-inter-cabinet-form>CA de la vente : {LIBELLE_SOCIETE[porteuse]} (société porteuse du mandat), <Montants disposition="ligne" sens="recu" ht={caHt} ttc={commission} />
                {recoit.length === 0 && exterieurHt === 0 ? ' · rien de reversé en inter-cabinet' : ''}</span>
              <span className="loc-muet" data-parts-societes>
                <span data-part-societe-form={porteuse}>Part {LIBELLE_SOCIETE[porteuse]} : <Montants disposition="ligne" ht={partDe(porteuse)} ttc={ttcDe(porteuse)} /> · {pctTexte(pcts.societe[porteuse])}</span>
                {SOCIETES.filter((s) => s !== porteuse).map((s) => recoit.includes(s)
                  ? <span key={s} className="trx-rouge" data-part-societe-form={s} data-reverse-form={s}> · Part {LIBELLE_SOCIETE[s]} − Reversé en inter-cabinet vers {LIBELLE_SOCIETE[s]} : <Montants disposition="ligne" sens="verse" ht={partDe(s)} ttc={ttcDe(s)} /> · {pctTexte(pcts.societe[s])}</span>
                  : <span key={s} data-part-societe-form={s}> · Part {LIBELLE_SOCIETE[s]} : <Montants disposition="ligne" ht={partDe(s)} ttc={ttcDe(s)} /> · {pctTexte(pcts.societe[s])}</span>)}
                {exterieurHt > 0 && <span className="trx-rouge" data-reverse-form="exterieur"> · {noms.length === 1 ? `Part ${noms[0]} − Reversé à ${noms[0]}` : `Part extérieure − Reversé à l’extérieur${noms.length > 1 ? ` (${noms.join(', ')})` : ''}`} : <Montants disposition="ligne" sens="verse" ht={exterieurHt} ttc={exterieurTtc} /> · {pctTexte(pcts.exterieur)}</span>}
              </span>
            </>;
          })()}
        </li>}
        {/* 🔴 Mon espace (Arno, 07/11/2026) — le TOTAL coupé en deux : ① la répartition du CA entre structures (avec les liens qui ne concernent que
            le CA) ; ② les commissions des négociateurs, sans aucune référence à 100 %. Les mêmes éléments qu'au-dessus, seule la disposition change. */}
        {parCote && <li className="trx-partie trx-partie--total trx-cote" data-total-repartition data-cote-bloc="total">
          <h5 className="trx-cote-titre">Total</h5>
          <div className="trx-zones">
            <section className="trx-zone trx-zone--ca" data-zone="ca-total" aria-label="Répartition du CA entre structures">
              <h6 className="trx-zone-titre">① Répartition du CA entre structures</h6>
          <div className="trx-partie-tete">
            <strong>Total</strong>
            <span className="trx-total" data-total-pct>{Number.isFinite(total.pourcentage) ? pctFr(total.pourcentage) : '—'}</span>
            <span data-total-eur>{Number.isFinite(total.montantHt) ? <Montants disposition="ligne" ht={total.montantHt} ttc={total.montantHt * TVA} /> : `—${ESPACE}${MOT_UNITE[u]}`}</span>
          </div>
              {parties.length > 0 && <LigneCaStructures parties={parties} commission={commission} retro={retro} apporteurInterne={apporteurInterne} societeVente={societeVente} total={total.pourcentage} />}
          {parties.length === 0 && <span className="loc-muet" data-sans-repartition>Aucun négociateur choisi : pas de répartition, toute la commission va à {LIBELLE_SOCIETE[societeVente]}.</span>}
          {motifTotal !== null && <span className="trx-alerte" role="status" data-motif-repartition>{motifTotal}</span>}
          {motifAutre !== null && <span className="trx-alerte" role="status" data-motif-repartition-autre>{motifAutre}</span>}
          {motifChoix !== null && <span className="trx-alerte" role="status" data-motif-societe-vente>{motifChoix}</span>}
          {parties.length > 0 && (() => {
            // 🔴 LOT R — la société PORTEUSE (négociateur d'entrée) encaisse le CA de la vente ; la part de l'autre société lui est reversée.
            const b = bilanVente({ societe: societeVente, honorairesTtc: commission, repartition: { parties, retroApporteurTtc: retro, apporteurInterne } }, null);
            const porteuse = b.porteuse;
            // 🔴 LOT AJ (Arno) — les montants au centime par LA règle du lot AH (`centimesRepartition`, celle de la carte) ; à défaut (somme ≠ 100 %),
            // l'arrondi simple d'avant. « Part X » et « reversé vers X » portaient le même montant : UNE mention « Part X − Reversé en inter-cabinet
            // vers X », en rouge (fusion autorisée par Arno) ; idem pour l'extérieur. La part de la porteuse reste la sienne, en tête.
            const c = centimesRepartition(parties, commission, retro, porteuse, 'ht', apporteurInterne);
            // LOT AM — le TTC au centime par la même règle (`unite: 'ttc'`), pour l'unité affichée en grand.
            const cT = centimesRepartition(parties, commission, retro, porteuse, 'ttc', apporteurInterne);
            const caHt = c?.commissionHt ?? b.caHt;
            const partDe = (s: Societe): number => c?.parSociete[s] ?? parSociete.societe[s];
            const ttcDe = (s: Societe): number => cT?.parSociete[s] ?? parSociete.societe[s] * TVA;
            const recoit = SOCIETES.filter((s) => s !== porteuse && partDe(s) > 0);
            const exterieurHt = c === null ? parSociete.exterieurHt : c.exterieurs.reduce((t, e) => t + e.ht, 0);
            const noms = c === null ? [] : c.exterieurs.filter((e) => e.ht > 0).map((e) => e.nom);
            const exterieurTtc = cT === null ? exterieurHt * TVA : cT.exterieurs.reduce((t, e) => t + e.ht, 0);
            return <>
              <span className="loc-muet" data-inter-cabinet-form>CA de la vente : {LIBELLE_SOCIETE[porteuse]} (société porteuse du mandat), <Montants disposition="ligne" sens="recu" ht={caHt} ttc={commission} />
                {recoit.length === 0 && exterieurHt === 0 ? ' · rien de reversé en inter-cabinet' : ''}</span>
              <span className="loc-muet" data-parts-societes>
                <span data-part-societe-form={porteuse}>Part {LIBELLE_SOCIETE[porteuse]} : <Montants disposition="ligne" ht={partDe(porteuse)} ttc={ttcDe(porteuse)} /> · {pctTexte(pcts.societe[porteuse])}</span>
                {SOCIETES.filter((s) => s !== porteuse).map((s) => recoit.includes(s)
                  ? <span key={s} className="trx-rouge" data-part-societe-form={s} data-reverse-form={s}> · Part {LIBELLE_SOCIETE[s]} − Reversé en inter-cabinet vers {LIBELLE_SOCIETE[s]} : <Montants disposition="ligne" sens="verse" ht={partDe(s)} ttc={ttcDe(s)} /> · {pctTexte(pcts.societe[s])}</span>
                  : <span key={s} data-part-societe-form={s}> · Part {LIBELLE_SOCIETE[s]} : <Montants disposition="ligne" ht={partDe(s)} ttc={ttcDe(s)} /> · {pctTexte(pcts.societe[s])}</span>)}
                {exterieurHt > 0 && <span className="trx-rouge" data-reverse-form="exterieur"> · {noms.length === 1 ? `Part ${noms[0]} − Reversé à ${noms[0]}` : `Part extérieure − Reversé à l’extérieur${noms.length > 1 ? ` (${noms.join(', ')})` : ''}`} : <Montants disposition="ligne" sens="verse" ht={exterieurHt} ttc={exterieurTtc} /> · {pctTexte(pcts.exterieur)}</span>}
              </span>
            </>;
          })()}
              <p className="trx-actions">{liens}</p>
            </section>
            <section className="trx-zone trx-zone--commission" data-zone="commission-total" aria-label="Commissions des négociateurs">
              <h6 className="trx-zone-titre">② Commissions des négociateurs</h6>
              <CommissionsNegociateurs etat={etat} commission={commission} apporteurInterne={apporteurInterne} commissionsMasquees={commissionsMasquees} />
            </section>
          </div>
        </li>}
      </ul>}
      {/* 🔴 Mon espace (Arno, 07/11/2026) — « Les deux côtés » : une seule ligne à 100 %, non modifiable ; ni partage, ni « Revenir au 50/50 ». */}
      {!deuxCotes && !parCote && <p className="trx-actions">{liens}</p>}
    </fieldset>
  );
}

// ── 🔴 MON ESPACE (Arno, 07/11/2026) : PRÉSENTATION « PAR CÔTÉ » — ① LA RÉPARTITION DU CA, ② LA COMMISSION DU NÉGOCIATEUR ───────────────────────

/**
 * La disposition « par côté » (Mon espace) : un grand bloc par côté, bordé ; ① (CA) et ② (commission) côte à côte sur grand écran, chacune son
 * fond léger et sa bordure — ① en bleu, ② en violet, partout (blocs et total) ; empilées dans le même ordre sur téléphone. Jetons de la charte.
 */
export const CSS_PAR_COTE = `
.trx-parties .trx-cote{list-style:none;border:2px solid var(--color-svv-line-strong);border-radius:14px;padding:12px;gap:10px;background:var(--color-svv-surface)}
.trx-parties .trx-partie--total.trx-cote{background:var(--color-svv-surface)}
.trx-cote-titre{margin:0;font-size:1rem;font-weight:800;color:var(--color-svv-ink)}
.trx-zones{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:12px;align-items:stretch}
.trx-zone{display:flex;flex-direction:column;gap:8px;min-width:0;margin:0;padding:10px 12px;border-radius:12px}
.trx-zone:only-child{grid-column:1/-1}
.trx-zone--ca{background:var(--color-svv-blue-soft);border:1px solid var(--color-svv-blue)}
.trx-zone--commission{background:var(--color-svv-violet-faint);border:1px solid var(--color-svv-violet)}
.trx-zone-titre{margin:0;font-size:.92rem;font-weight:800;color:var(--color-svv-ink)}
.trx-zone-rappel{margin:0;font-size:.82rem;color:var(--color-svv-muted)}
.trx-zone .trx-actions{margin:0}
.trx-ca-structures{margin:0;font-weight:600;color:var(--color-svv-ink)}
.trx-commissions-total{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;color:var(--color-svv-ink)}
.trx-commissions-somme{border-top:1px solid var(--color-svv-line-strong);padding-top:4px}
@container trx-dossier (max-width:760px){ .trx-zones{grid-template-columns:minmax(0,1fr)} }
@media (max-width:640px){ .trx-zones{grid-template-columns:minmax(0,1fr)} }
`;

export const TITRE_COTE = { entree: 'Côté vendeur — Entrée du mandat', sortie: 'Côté acquéreur — Sortie du mandat' } as const;
export const TITRE_DEUX_COTES = 'Côtés vendeur et acquéreur — Entrée et sortie du mandat';
export const RAPPEL_CA = 'Le total des deux côtés fait toujours 100 % des honoraires.';
export const RAPPEL_COMMISSION = 'Taux propre à ce négociateur, indépendant de l’autre côté.';

/** ① du total — « CRITERIMMO … € (… %) · MACJ … € (… %) = 100 % » : la part de chaque structure (et de l'extérieur), la même règle des centimes. */
function LigneCaStructures({ parties, commission, retro, apporteurInterne, societeVente, total }: { parties: Partie[]; commission: number; retro: number; apporteurInterne: boolean;
  societeVente: Societe; total: number }) {
  const u = useAffichage();
  const porteuse = bilanVente({ societe: societeVente, honorairesTtc: commission, repartition: { parties, retroApporteurTtc: retro, apporteurInterne } }, null).porteuse;
  const c = centimesRepartition(parties, commission, retro, porteuse, 'ht', apporteurInterne);
  const cT = centimesRepartition(parties, commission, retro, porteuse, 'ttc', apporteurInterne);
  const brut = partsParSociete(parties, commission, retro, apporteurInterne);
  const pcts = pourcentagesParSociete(parties, commissionNetteHt(commission, retro, apporteurInterne));
  const morceaux = SOCIETES.map((s) => ({ cle: s, mot: LIBELLE_SOCIETE[s], ht: c?.parSociete[s] ?? brut.societe[s], ttc: cT?.parSociete[s] ?? brut.societe[s] * TVA, pct: pcts.societe[s] }));
  const extHt = c === null ? brut.exterieurHt : c.exterieurs.reduce((t, e) => t + e.ht, 0);
  if (extHt > 0) morceaux.push({ cle: 'exterieur' as Societe, mot: 'Extérieur', ht: extHt, ttc: cT === null ? extHt * TVA : cT.exterieurs.reduce((t, e) => t + e.ht, 0), pct: pcts.exterieur });
  return <p className="trx-ca-structures" data-ca-structures>{morceaux.map((m, i) => <span key={m.cle} data-ca-structure={m.cle}>{i > 0 ? ' · ' : ''}<strong>{m.mot}</strong> {montantAffiche(u, m.ht, m.ttc)} ({pctFr(m.pct)})</span>)}
    <span data-ca-total> = {Number.isFinite(total) ? pctFr(total) : '—'}</span></p>;
}

/** ② du total — une ligne par négociateur (nom, taux, commission TTC / HT) et leur total, SANS aucune référence à 100 %. */
function CommissionsNegociateurs({ etat, commission, apporteurInterne, commissionsMasquees }: { etat: EtatRepartition; commission: number; apporteurInterne: boolean; commissionsMasquees: boolean }) {
  const u = useAffichage();
  if (commissionsMasquees) return <p className="loc-muet" data-commissions-total-masquees>Commissions versées : non visibles depuis « Mon espace ».</p>;
  if (etat.commissions == null) return <p className="loc-muet">Commissions versées : disponibles après la mise à jour de la base (migration 437).</p>;
  const cotes = (estDeuxCotes(etat) ? ['entree'] : ['entree', 'sortie']) as ('entree' | 'sortie')[];
  const lignes = cotes.flatMap((cote) => {
    const p = etat.parties[cote === 'entree' ? 0 : 1];
    if (p === undefined || p.compteId === null) return [];
    if (nonCommissionne(p)) return [{ cote, nom: p.negociateur ?? '', taux: null, ttc: null, non: true }];
    const c = etat.commissions![cote];
    const m = montantEffectif(c, propositionCommission(etat, cote, commission, apporteurInterne));
    const x = nombre(m.texte);
    const vide = (c.taux ?? '').trim() === '';
    return [{ cote, nom: p.negociateur ?? '', taux: vide && c.tauxObligatoire === true ? null : texteTaux(tauxDe(c)), ttc: x === null ? null : m.unite === 'ttc' ? x : x * TVA, non: false }];
  });
  if (lignes.length === 0) return <p className="loc-muet" data-commissions-aucune>Aucun négociateur choisi.</p>;
  const sommes = lignes.filter((l) => l.ttc !== null).reduce((t, l) => t + (l.ttc as number), 0);
  return (
    <ul className="trx-commissions-total" data-commissions-negociateurs>
      {lignes.map((l) => <li key={l.cote} data-commission-negociateur={l.cote}>
        <strong>{l.nom}</strong>{l.non ? ' — Non commissionné' : <> — taux {l.taux === null ? 'à saisir' : `${l.taux}${ESPACE}%`} — {l.ttc === null ? 'à calculer' : montantsTexte(u, l.ttc / TVA, l.ttc)}</>}</li>)}
      <li className="trx-commissions-somme" data-commissions-somme><strong>Total des commissions</strong> — {montantsTexte(u, sommes / TVA, sommes)}</li>
    </ul>
  );
}

/**
 * 🔴 MON ESPACE (Arno, 07/11/2026) — « LES DEUX CÔTÉS » : la ligne unique « Entrée et sortie du mandat — Prénom NOM — STRUCTURE — 100 % des
 * honoraires », non modifiable, ses honoraires (100 % de la base), puis SON taux de commission avec le montant calculé à côté (non
 * commissionné : la mention, rien à saisir). Le CA : 100 % à sa structure.
 */
function DeuxCotes({ etat, onChange, commission, retro, apporteurInterne, commissionsMasquees, motTaux, parCote = false }: { etat: EtatRepartition; onChange: (e: EtatRepartition) => void;
  commission: number; retro: number; apporteurInterne: boolean; commissionsMasquees: boolean; motTaux?: string; parCote?: boolean }) {
  const p = etat.parties[0];
  const net = commissionNetteHt(commission, retro, apporteurInterne);
  const motif = motifTauxCote(etat, 'entree');
  const propose = propositionCommission(etat, 'entree', commission, apporteurInterne);
  const ligne = <div className="trx-partie-tete"><strong data-ligne-deux-cotes>{libelleDeuxCotes(p)}</strong></div>;
  const honoraires = <span className="loc-muet" data-honoraires-deux-cotes>Honoraires : <Montants disposition="ligne" ht={net} ttc={net * TVA} /> · 100{ESPACE}% · non modifiable</span>;
  const commissionPiece = commissionsMasquees ? null : etat.commissions == null
    ? <span className="loc-muet" data-commission-indisponible>Commission versée au négociateur : disponible après la mise à jour de la base (migration 437).</span>
    : nonCommissionne(p) ? <span className="loc-muet" data-non-commissionne-form="entree">Non commissionné</span>
    : <>
      <ChampMontantUnite mot={`Commission versée à ${p.negociateur ?? 'ce négociateur'}`} valeur={etat.commissions.entree} avecHt {...(motTaux === undefined ? {} : { motTaux })}
        propose={propose} sansLignePropose={parCote} onChange={(m) => onChange({ ...etat, commissions: { ...etat.commissions!, entree: m } })} champ="commission-entree" />
      {parCote && propose !== null && <span className="loc-muet" data-base-commission="entree">calculée sur sa part de {eur(propose.baseTtc)}{ESPACE}TTC</span>}
      {motif !== null && <span className="trx-alerte" role="status" data-motif-taux="entree">{motif}</span>}
    </>;
  const caLigne = <span className="loc-muet" data-parts-societes><span data-part-societe-form={p.societe ?? ''}>CA : {p.societe === null ? 'structure à renseigner' : LIBELLE_SOCIETE[p.societe]} reçoit 100{ESPACE}% des honoraires,{' '}
    <Montants disposition="ligne" sens="recu" ht={net} ttc={net * TVA} /></span></span>;
  // 🔴 Mon espace (Arno, 07/11/2026) — UN grand bloc « Côtés vendeur et acquéreur », ① la répartition du CA, ② la commission ; le total de même.
  if (parCote) return (
    <ul className="trx-journal trx-parties" data-parties data-deux-cotes>
      <li className="trx-partie trx-cote" data-partie="entree_sortie" data-ligne-partie={0} data-cote-bloc="deux">
        <h5 className="trx-cote-titre" data-titre-cote>{TITRE_DEUX_COTES}</h5>
        <div className="trx-zones">
          <section className="trx-zone trx-zone--ca" data-zone="ca" aria-label="Répartition du chiffre d’affaires">
            <h6 className="trx-zone-titre">① Répartition du chiffre d’affaires</h6><p className="trx-zone-rappel">{RAPPEL_CA}</p>{ligne}{honoraires}
          </section>
          <section className="trx-zone trx-zone--commission" data-zone="commission" aria-label="Commission du négociateur">
            <h6 className="trx-zone-titre">② Commission du négociateur</h6><p className="trx-zone-rappel">{RAPPEL_COMMISSION}</p>{commissionPiece}
          </section>
        </div>
      </li>
      <li className="trx-partie trx-partie--total trx-cote" data-total-repartition data-cote-bloc="total">
        <h5 className="trx-cote-titre">Total</h5>
        <div className="trx-zones">
          <section className="trx-zone trx-zone--ca" data-zone="ca-total" aria-label="Répartition du CA entre structures">
            <h6 className="trx-zone-titre">① Répartition du CA entre structures</h6>{caLigne}
          </section>
          <section className="trx-zone trx-zone--commission" data-zone="commission-total" aria-label="Commissions des négociateurs">
            <h6 className="trx-zone-titre">② Commissions des négociateurs</h6>
            <CommissionsNegociateurs etat={etat} commission={commission} apporteurInterne={apporteurInterne} commissionsMasquees={commissionsMasquees} />
          </section>
        </div>
      </li>
    </ul>
  );
  return (
    <ul className="trx-journal trx-parties" data-parties data-deux-cotes>
      <li className="trx-partie" data-partie="entree_sortie" data-ligne-partie={0}>
        <div className="trx-partie-tete"><strong data-ligne-deux-cotes>{libelleDeuxCotes(p)}</strong></div>
        <span className="loc-muet" data-honoraires-deux-cotes>Honoraires : <Montants disposition="ligne" ht={net} ttc={net * TVA} /> · 100{ESPACE}% · non modifiable</span>
        {commissionsMasquees ? null : etat.commissions == null
          ? <span className="loc-muet" data-commission-indisponible>Commission versée au négociateur : disponible après la mise à jour de la base (migration 437).</span>
          : nonCommissionne(p) ? <span className="loc-muet" data-non-commissionne-form="entree">Non commissionné</span>
          : <>
            <ChampMontantUnite mot={`Commission versée à ${p.negociateur ?? 'ce négociateur'}`} valeur={etat.commissions.entree} avecHt {...(motTaux === undefined ? {} : { motTaux })}
              propose={propositionCommission(etat, 'entree', commission, apporteurInterne)}
              onChange={(m) => onChange({ ...etat, commissions: { ...etat.commissions!, entree: m } })} champ="commission-entree" />
            {motif !== null && <span className="trx-alerte" role="status" data-motif-taux="entree">{motif}</span>}
          </>}
      </li>
      <li className="trx-partie trx-partie--total" data-total-repartition>
        <span className="loc-muet" data-parts-societes><span data-part-societe-form={p.societe ?? ''}>CA : {p.societe === null ? 'structure à renseigner' : LIBELLE_SOCIETE[p.societe]} reçoit 100{ESPACE}% des honoraires,{' '}
          <Montants disposition="ligne" sens="recu" ht={net} ttc={net * TVA} /></span></span>
      </li>
    </ul>
  );
}

/** LOT I — le montant dans l'autre unité, pour la ligne « soit … » (vide : rien). PUR. */
export function equivalent(m: MontantEcran): string | null {
  const x = nombre(m.texte);
  if (x === null) return null;
  const a = autreUnite({ montant: x, unite: m.unite });
  return `soit ${eur(a.montant)}${ESPACE}${LIBELLE_UNITE[a.unite]}`;
}

/**
 * 🔴 LOT I (Arno) — UN MONTANT AVEC SON UNITÉ, et l'équivalent dans l'autre unité dessous. Sans la 437 : TTC seulement.
 * 🔴 LOT AN (Arno) — l'unité du champ est celle du sélecteur général « HT | TTC » (bloc, formulaire, panneau) : les boutons HT / TTC propres
 * au champ sont retirés (accord d'Arno). Une valeur saisie dans l'autre unité est MONTRÉE convertie (au centime, règle de l'affichage) sans
 * être réécrite : non retouchée, elle s'enregistre telle qu'elle était, au centime, même après plusieurs bascules. Une frappe la remplace par
 * ce qui est tapé, dans l'unité affichée (montant + unité : la forme enregistrée ne change pas).
 */
export function ChampMontantUnite({ mot, valeur: brute, onChange, avecHt, champ, aide, propose, motTaux = 'Taux de rémunération (%)', sansLignePropose = false }: {
  /** 🔴 Mon espace (Arno, 07/11/2026) — « Nouveau compromis » : la ligne « proposé : … (sa part : …) » retirée (accord d'Arno, ce formulaire seul ;
   *  « calculée sur sa part de … € TTC » la remplace). Absent (la tuile Suivi CA) : inchangé. */
  sansLignePropose?: boolean;
  /** 🔴 Mon espace (07/11/2026) — le mot du champ du taux ; absent : « Taux de rémunération (%) », inchangé. */
  motTaux?: string;
  mot: string; valeur: MontantEcran; onChange: (m: MontantEcran) => void; avecHt: boolean; champ: string; aide?: string;
  /**
   * LOT O / R — la rémunération proposée (taux × la part de ce côté) ; montrée tant que le champ n'est pas saisi (`auto`). Avec elle, le
   * champ « Taux de rémunération (%) » (l'un recalcule l'autre) et, pour une valeur saisie qui diffère du calcul, « Appliquer le calcul ».
   * 🔴 LOT AI (Arno, 29/10/2026) — ABSENT (non passé) : PAS de champ taux. Le taux ne s'affiche que pour la commission d'un négociateur
   * (qui passe toujours `propose`, même null) ; la rétrocession de l'apporteur n'en a plus (retrait autorisé par Arno). Aucun calcul ne change.
   */
  propose?: Proposition | null;
}) {
  const choisie = useAffichage();
  // 🔴 LOT AN — hors saisie, le montant se lit mis en forme (« 7 500 », « 1 625,50 ») ; pendant la frappe, tel que tapé. Le texte saisi
  // (celui qui s'enregistre) ne change jamais.
  const [enSaisie, setEnSaisie] = useState(false);
  // Sans la 437, rien ne se saisit en HT : le champ reste en TTC.
  const u: Unite = avecHt ? choisie : 'ttc';
  const avecTaux = propose !== undefined;
  // Ce que le champ montre : une proposition, calculée dans l'unité affichée ; une valeur saisie, dans l'unité affichée (convertie au besoin).
  const valeur = brute.auto === true ? montantEffectif({ ...brute, unite: u }, propose ?? null) : { ...brute, texte: texteDansUnite(brute.texte, brute.unite, u), unite: u };
  const eq = equivalent(valeur);
  const pctTexte = (x: number): string => nombreFr(x, { maximumFractionDigits: 4 });
  return (
    <div className="trx-montant-unite" data-montant-unite={champ} data-unite-champ={u}>
      {avecTaux && <label>{motTaux}
        <input inputMode="decimal" value={brute.taux ?? texteTaux(TAUX_REMUNERATION_DEFAUT)} onChange={(e) => onChange(saisirTaux(brute, e.target.value))} data-taux={champ} /></label>}
      <label>{mot} ({LIBELLE_UNITE[u]})
        <input inputMode="decimal" value={enSaisie ? valeur.texte : grouperSaisie(valeur.texte)} onChange={(e) => onChange(avecTaux ? saisirMontant({ ...brute, unite: u }, e.target.value, propose ?? null) : { texte: e.target.value, unite: u, auto: false })}
          onFocus={() => setEnSaisie(true)} onBlur={() => setEnSaisie(false)} data-champ={champ} /></label>
      {eq !== null && <span className="loc-muet" data-equivalent={champ}>{eq}</span>}
      {brute.auto === true && propose != null && !sansLignePropose && <span className="loc-muet" data-propose={champ}>
        proposé : {pctTexte(propose.taux)}{ESPACE}% de {montantAffiche(choisie, propose.baseTtc / TVA, propose.baseTtc)} (sa part : {pctTexte(propose.pct)}{ESPACE}% des honoraires nets)</span>}
      {ecartCalcul(brute, propose ?? null) && propose != null && <span className="trx-ecart-calcul" data-ecart-calcul={champ}>
        <span className="trx-alerte">valeur saisie — calcul proposé : {montantsTexte(choisie, propose.ttc / TVA, propose.ttc)}</span>
        <button type="button" className="trx-bouton-lien" onClick={() => onChange({ ...brute, auto: true })} data-appliquer-calcul={champ}>Appliquer le calcul</button></span>}
      {aide !== undefined && <span className="loc-muet">{aide}</span>}
      {!avecHt && <span className="loc-muet" data-ht-indisponible={champ}>Saisie en HT : disponible après la mise à jour de la base (migration 437).</span>}
    </div>
  );
}

// ── LOT K : un collaborateur des deux sociétés ───────────────────────────────────────────────────────────────────────────

/** La partie est-elle celle d'un collaborateur « CRITERIMMO et MACJ » (sa société se choisit pour la vente) ? PUR. */
export const estDesDeux = (p: Pick<PartieEcran, 'sorte' | 'compteId'>, negos: readonly NegociateurRef[]): boolean =>
  p.sorte !== 'exterieure' && p.compteId !== null && negos.find((n) => n.id === p.compteId)?.societe === LES_DEUX;

/** La société choisie pour cette vente sur la partie `i`. PUR. */
export const choisirSocietePartie = (etat: EtatRepartition, i: number, societe: Societe): EtatRepartition =>
  ({ ...etat, parties: etat.parties.map((p, j) => (j === i ? { ...p, societe } : p)) });

/**
 * 🔴 LOT K — LE CHOIX OBLIGATOIRE : null si chaque collaborateur des deux sociétés a sa société pour cette vente, sinon la phrase (le
 * formulaire désactive « Enregistrer », la saisie reste ; le serveur refuse aussi). PUR.
 */
export function motifSocieteVente(etat: Pick<EtatRepartition, 'parties'>, negos: readonly NegociateurRef[]): string | null {
  const p = etat.parties.find((x, i) => estDesDeux(x, negos) && x.societe === null && !(i === 1 && x.compteId === etat.parties[0]?.compteId && (nombre(x.texte) ?? 0) === 0));
  return p === undefined ? null
    : `${p.negociateur ?? 'Ce négociateur'} travaille pour CRITERIMMO et pour MACJ : choisissez pour quelle société il travaille sur cette vente (${p.sorte === 'sortie' ? 'sortie' : 'entrée'} du mandat).`;
}

/** « Pour cette vente, il travaille pour : CRITERIMMO / MACJ » — deux boutons de 44 px, le choisi enfoncé (le mot, jamais la couleur seule). */
export function ChoixSocieteVente({ valeur, onChoisir, cle }: { valeur: Societe | null; onChoisir: (s: Societe) => void; cle: string }) {
  return (
    <div className="trx-societe-vente" role="group" aria-label="Pour cette vente, il travaille pour" data-choix-societe-vente={cle}>
      <span className="trx-societe-vente-mot">Pour cette vente, il travaille pour :</span>
      <div className="trx-unites">
        {SOCIETES.map((s) => (
          <button key={s} type="button" className="trx-unite" aria-pressed={valeur === s} onClick={() => onChoisir(s)} data-societe-vente={s}>{LIBELLE_SOCIETE[s]}</button>
        ))}
      </div>
      {valeur === null && <span className="trx-alerte" data-societe-vente-manque>choix obligatoire</span>}
    </div>
  );
}

// ── LOT O : la commission versée proposée ─────────────────────────────────────────────────────────────────────────────────

/**
 * La rémunération proposée d'un côté : la part de ce côté (en % de la commission nette), sa BASE (le CA que la vente apporte à la société
 * du négociateur, TTC), le taux de rémunération (%), et le calcul (TTC).
 */
export interface Proposition { pct: number; baseTtc: number; taux: number; ttc: number }

/**
 * 🔴 LOT R (Arno) — LA RÉMUNÉRATION PROPOSÉE d'un côté = taux de rémunération (50 % par défaut, modifiable) × la BASE : la part de ce côté
 * dans la répartition (sa ligne : en %, ou en € HT ramenée en %) × la commission nette de l'apporteur, en TTC — le CA que la vente apporte
 * à sa société (ex. Pierre : 50 % × 2 000 € = 1 000 € TTC). Remplace la proposition du lot O (100 % de la part, sur la commission
 * entière). null : pas de négociateur, part nulle, ou commission illisible — le champ reste vide. PUR.
 */
export function propositionCommission(etat: Pick<EtatRepartition, 'parties' | 'retroTexte' | 'retroUnite'> & Partial<Pick<EtatRepartition, 'commissions' | 'apporteurInterne'>>, cote: 'entree' | 'sortie', honorairesTtc: number,
  /** 🔴 D29 — l'apporteur est un collaborateur ; faux : externe, son coût TTC (versé + TVA non récupérable) est déduit de la base. */
  interne = etat.apporteurInterne === true): Proposition | null {
  const p = etat.parties[cote === 'entree' ? 0 : 1];
  // LOT S — un négociateur non commissionné : aucune proposition (le champ ne s'affiche pas, rien ne s'écrit pour lui).
  if (p === undefined || p.compteId === null || nonCommissionne(p) || !Number.isFinite(honorairesTtc) || honorairesTtc <= 0) return null;
  const x = nombre(p.texte);
  if (x === null) return null;
  const netTtc = honorairesTtc - coutTtcApporteur(retroTtcDe(etat, interne), interne);
  const pct = p.mode === 'pct' ? x : pourcentageDe(x, commissionNetteHt(honorairesTtc, retroTtcDe(etat, interne), interne));
  const c = etat.commissions?.[cote];
  // 🔴 Mon espace (07/11/2026) — un taux obligatoire encore vide : aucun montant proposé (jamais un 50 % implicite).
  if (c?.tauxObligatoire === true && (c.taux ?? '').trim() === '') return null;
  const taux = tauxDe(c);
  const baseTtc = (netTtc * pct) / 100;
  return pct > 0 ? { pct, baseTtc, taux, ttc: (baseTtc * taux) / 100 } : null;
}

/** Le taux de rémunération d'un champ (saisi, sinon 50 %). PUR. */
export const tauxDe = (m: Pick<MontantEcran, 'taux'> | null | undefined): number => nombre(m?.taux ?? '') ?? TAUX_REMUNERATION_DEFAUT;
/** Le texte d'un taux (« 50 », « 62,5 »). PUR. */
export const texteTaux = (x: number): string => String(Number(x.toPrecision(12))).replace('.', ',');

/** 🔴 LOT R — un montant saisi recalcule le taux (montant TTC ÷ base) ; sans base, le taux reste. PUR. */
export function saisirMontant(m: MontantEcran, texte: string, propose: Proposition | null): MontantEcran {
  const x = nombre(texte);
  const ttc = x === null ? null : m.unite === 'ttc' ? x : x * TVA;
  const t = ttc === null || propose === null ? null : tauxDuMontant(ttc, propose.baseTtc);
  return { ...m, texte, auto: false, ...(t !== null ? { taux: texteTaux(t) } : {}) };
}
/** 🔴 LOT R — un taux saisi recalcule le montant : le champ redevient « proposé » (taux × base). PUR. */
export const saisirTaux = (m: MontantEcran, taux: string): MontantEcran => ({ ...m, taux, auto: true });

/** 🔴 LOT R — la valeur saisie diffère-t-elle du calcul (« valeur saisie — calcul proposé : X € ») ? PUR. */
export function ecartCalcul(m: MontantEcran, propose: Proposition | null): boolean {
  if (m.auto === true || propose === null) return false;
  const x = nombre(m.texte);
  if (x === null) return false;
  return Math.abs((m.unite === 'ttc' ? x : x * TVA) - propose.ttc) >= 0.005;
}

// 🔴 LOT AN — la même règle que l'affichage : au centime, sans « ,00 » (« 1 875 », « 2 708,34 »).
const texteCentimes = (x: number): string => texteSaisie(x);

/**
 * 🔴 LOT AN — un texte saisi dans une unité, montré dans l'autre (« HT | TTC » général) : le montant au centime, même règle de TVA et des
 * centimes que l'affichage ; illisible ou vide : tel quel. Ce n'est qu'un affichage : la valeur saisie (son texte, son unité) ne change pas. PUR.
 */
export function texteDansUnite(texte: string, de: Unite, vers: Unite): string {
  if (de === vers) return texte;
  const x = nombre(texte);
  return x === null ? texte : texteSaisie(auCentime(vers === 'ttc' ? x * TVA : x / TVA));
}

/**
 * Ce que le champ montre (et ce qui s'enverra) : une commission saisie, telle quelle ; une commission PROPOSÉE, le montant proposé dans
 * l'unité choisie (TTC ; HT = TTC ÷ 1,2), sans proposition : vide. PUR.
 */
export function montantEffectif(m: MontantEcran, propose: Proposition | null): MontantEcran {
  if (m.auto !== true) return m;
  if (propose === null) return { texte: '', unite: m.unite, auto: true };
  return { texte: texteCentimes(m.unite === 'ttc' ? propose.ttc : propose.ttc / TVA), unite: m.unite, auto: true };
}

/** Les commissions telles qu'elles s'enregistrent : la proposition affichée devient le montant envoyé (« Enregistrer » la valide). PUR. */
export function commissionsResolues(etat: EtatRepartition, honorairesTtc: number, interne = etat.apporteurInterne === true): EtatRepartition {
  if (etat.commissions == null) return etat;
  const c = etat.commissions;
  const r = (cote: 'entree' | 'sortie'): MontantEcran => { const e = montantEffectif(c[cote], propositionCommission(etat, cote, honorairesTtc, interne));
    return { texte: e.texte, unite: e.unite, ...(c[cote].taux !== undefined ? { taux: c[cote].taux } : {}) }; };
  return { ...etat, commissions: { entree: r('entree'), sortie: r('sortie') } };
}

// ── 🔴 LOT U : la base de répartition en tête ; les parts en € au centime ────────────────────────────────────────────────────


/**
 * 🔴 LOT U (Arno) — LES MONTANTS AFFICHÉS des cases « Part (€ HT) » : chaque part CALCULÉE (saisie en %) arrondie au centime pour l'affichage
 * seulement (le calcul garde sa précision) ; quand les parts font la base, l'écart d'arrondi est reporté sur la DERNIÈRE part calculée, pour
 * que la somme affichée tombe juste au centime sur la base. Une part saisie en € garde sa saisie (comptée au centime). PUR.
 */
export function montantsAffiches(lignes: readonly Pick<PartieEcran, 'mode' | 'texte'>[], parts: readonly number[], netHt: number): number[] {
  const c = (x: number): number => Math.round(x * 100) / 100;
  const affiches = parts.map((x, i) => (lignes[i]?.mode === 'eur' ? x : c(x)));
  const somme = parts.reduce((t, x) => t + (Number.isFinite(x) ? x : Number.NaN), 0);
  const derniere = lignes.map((l, i) => (l.mode === 'eur' ? -1 : i)).filter((i) => i >= 0).at(-1);
  if (derniere === undefined || !Number.isFinite(somme) || Math.abs(somme - netHt) > 1e-6) return affiches;
  const autres = affiches.reduce((t, x, i) => t + (i === derniere ? 0 : c(x)), 0);
  affiches[derniere] = c(c(netHt) - autres);
  return affiches;
}

/** 🔴 D29 (Arno, 03/11/2026) — le mot de la ligne TTC de la TVA non récupérable (fiche, formulaire, résultat). */
export const MOT_TVA_APPORTEUR = 'TVA sur la commission de l’apporteur (non récupérable)';
/** 🔴 D29 — la commission d'un apporteur externe : UN seul montant, « sans TVA » (jamais un « (… € TTC) » trompeur), en rouge (déduite). */
export function MontantSansTva({ montant, donnee, rouge = true }: { montant: number; donnee?: string; rouge?: boolean }) {
  return <span className={rouge ? 'trx-rouge trx-sans-tva' : 'trx-sans-tva'} data-sans-tva={donnee ?? ''}><strong>{eur(montant)}</strong> <span className="trx-mt-petit">sans TVA</span></span>;
}
/**
 * 🔴 D38 (Arno, 04/11/2026) — LA TVA NON RÉCUPÉRABLE (apporteurs Particuliers) n'existe qu'en TTC : en vue HT, « — (… € TTC) » au lieu de
 * « 0 € HT » ; en vue TTC, « … € TTC (— HT) ». La ligne reste à sa place, en rouge (déduite).
 */
export function MontantTvaApporteur({ ttc, donnees }: { ttc: number; donnees?: Record<string, string> }) {
  const u = useAffichage();
  return <span className="trx-rouge trx-tva-apporteur" data-tva-ttc-seulement="" {...donnees}>{u === 'ht'
    ? <><strong>—</strong> <span className="trx-mt-petit">({eur(ttc)}{ESPACE}{MOT_UNITE.ttc})</span></>
    : <><strong>{eur(ttc)}{ESPACE}{MOT_UNITE.ttc}</strong> <span className="trx-mt-petit">(—{ESPACE}{MOT_UNITE.ht})</span></>}</span>;
}
export function SansTva({ montant, donnee }: { montant: number; donnee?: string }) {
  return <td className="trx-resume-montants"><MontantSansTva montant={montant} {...(donnee === undefined ? {} : { donnee })} /></td>;
}

/**
 * 🔴 LOT U (Arno) — LA BASE DE RÉPARTITION, en tête du panneau (carte et formulaire) : « Commission de la vente », une ligne « − Apporteur :
 * Nom » par apporteur (le MONTANT en rouge, le signe et le mot avec lui ; aucun : « Aucun apporteur », sans rouge), puis « = Base de
 * répartition » en gras — HT (gras) puis TTC (vert, entre parenthèses) en colonnes alignées à droite (lot V). Elle se lit sur la saisie en cours : elle suit l'apporteur et la commission.
 */
export function ResumeBase({ commissionTtc, apporteurs }: { commissionTtc: number;
  /** `ttc` : le montant VERSÉ ; 🔴 D29 — `interne` faux (défaut) : un apporteur externe, sans TVA (un seul montant) et sa TVA non récupérable à part. */
  apporteurs: readonly { nom: string | null; ttc: number; interne?: boolean }[] }) {
  // 🔴 D29 — la base TTC = la base HT × 1,2 : le COÛT TTC de l'apporteur est déduit (externe : versé + TVA non récupérable)
  const baseTtc = commissionTtc - apporteurs.reduce((t, a) => t + coutTtcApporteur(a.ttc, a.interne), 0);
  const tva = apporteurs.reduce((t, a) => t + tvaApporteur(a.ttc, a.interne), 0);
  // 🔴 LOT V (Arno) — le HT en gras d'abord, puis le TTC entre parenthèses, en vert (« TTC » écrit) ; l'apporteur : tout en rouge.
  // 🔴 LOT W — HT et TTC l'un sous l'autre, dans une colonne de largeur fixe alignée à droite : les montants ne se coupent jamais.
  // 🔴 LOT AH — la base HT = la commission au centime − l'apporteur au centime (la même que le tableau de la carte : tout tombe juste).
  const baseHt = auCentime(auCentime(commissionTtc / TVA) - apporteurs.reduce((t, a) => t + auCentime(htApporteur(a.ttc, a.interne)), 0));
  // 🔴 LOT AM — l'unité choisie (« HT | TTC ») en grand (gras), l'autre dessous entre parenthèses, de la même couleur : l'apporteur (déduit)
  // en rouge, la commission de la vente (CA) en vert, la base à l'encre.
  const u = useAffichage();
  const autre = u === 'ttc' ? 'ht' : 'ttc';
  const montants = (ttc: number, sens: 'verse' | 'recu' | 'neutre', donnee?: string, htForce?: number) => {
    const couleur = classeSens(sens, htForce ?? ttc / TVA, ttc) || undefined; // 🔴 LOT CM — un coût nul en gris
    const texte = (x: 'ht' | 'ttc'): string => `${eur(x === 'ttc' ? ttc : htForce ?? ttc / TVA)}${ESPACE}${MOT_UNITE[x]}`;
    const marque = (x: 'ht' | 'ttc') => (x === 'ht' ? { 'data-resume-ht': donnee } : { 'data-resume-ttc': donnee });
    return (
      <td className="trx-resume-montants"><span className={couleur} {...marque(u)}><strong>{texte(u)}</strong></span>{' '}
        <span className={couleur === undefined ? 'trx-mt-petit' : `trx-mt-petit ${couleur}`} {...marque(autre)}>({texte(autre)})</span></td>);
  };
  return (
    <table className="trx-resume-base" aria-label="Base de répartition" data-resume-base>
      <thead><tr><td /><th scope="col">{MOT_UNITE[u]} ({MOT_UNITE[autre]})</th></tr></thead>
      <tbody>
        <tr className="trx-somme-ligne" data-resume="commission"><th scope="row">Honoraires de la vente</th>{montants(commissionTtc, 'recu', 'commission')}</tr>
        {apporteurs.length === 0
          ? <tr data-resume="aucun-apporteur"><th scope="row" className="loc-muet">Aucun apporteur</th><td /></tr>
          : apporteurs.map((a, i) => <tr key={i} data-resume="apporteur"><th scope="row">− Apporteur{a.nom === null ? '' : ` : ${a.nom}`}</th>
            {a.interne === true ? montants(a.ttc, 'verse', `apporteur-${i}`) : <SansTva montant={a.ttc} donnee={`apporteur-${i}`} />}</tr>)}
        {/* 🔴 D29 — la TVA que l'agence doit sur la part d'un apporteur Particulier, sans pouvoir la récupérer : en TTC seulement (🔴 D38 : « — » en HT) */}
        {tva > 0 && <tr data-resume="tva-apporteur"><th scope="row">− {MOT_TVA_APPORTEUR}</th>
          <td className="trx-resume-montants"><MontantTvaApporteur ttc={tva} donnees={{ 'data-resume-ttc': 'tva-apporteur' }} /></td></tr>}
        <tr className="trx-resume-base-total trx-somme-ligne" data-resume="base"><th scope="row">= Base de répartition{' '}
          <span className="trx-resume-base-note">tous les calculs ci-dessous partent de cette base</span></th>{montants(baseTtc, 'neutre', 'base', baseHt)}</tr>
      </tbody>
    </table>
  );
}

/**
 * ══ 🔴🔴 « MODIFIER » : VIDER UNE INFORMATION DONNÉE PAR LE PROPRIÉTAIRE (Arno, 15/12/2026, 23h52). MODULE PUR. ═══════════════════════════════════════
 *
 * Arno, mot pour mot : « Lorsque l'on utilise le bouton Modifier, on doit pouvoir modifier l'info envoyée par le propriétaire et effacer l'information
 * (pouvoir sauvegarder une info du propriétaire en enregistrant un champ vide). »
 * Un champ vide enregistré : l'information du BIEN redevient « non renseigné » ; l'ancienne valeur et celle du propriétaire restent au journal (rien n'est
 * effacé de l'historique). Se vident ici les informations qui sont une COLONNE de la fiche du bien (celles que la réponse recopie : `COLONNES_BIEN`), le
 * bâtiment et la cage d'escalier, et les champs d'une annexe (sauf son adresse). Les autres vivent dans un registre ou une autre fiche, où elles se
 * corrigent : la raison est dite, rien n'est vidé.
 */
import { descripteur, LIBELLE_AUCUN_EQUIPEMENT, LIBELLE_PAS_DE_DIGICODE, lireCleAnnexe, lireCleDigicodeEntree, SUFFIXE_AUCUN } from './catalogue';
import { lireCleEntretien } from './pieces';
import { SUFFIXE_CONFIRME } from '../saisiesAConfirmer';

/** Les rubriques du BIEN qui se vident ici : les colonnes de sa fiche (les clés de `COLONNES_BIEN`), le bâtiment et la cage d'escalier. */
export const RUBRIQUES_VIDABLES: ReadonlySet<string> = new Set([
  'etage', 'porte', 'numeroPlace', 'precisionAcces', 'ascenseur', 'typeLogement', 'typeLocal', 'parkingType', 'parkingSituation', 'meuble', 'nombrePieces',
  'surfaceHabitableM2', 'surfaceCarrezM2', 'surfaceExterieureM2', 'surfaceM2', 'copropriete', 'numLotCopro', 'idFiscal', 'epoqueConstruction', 'chauffage',
  'dpeClasse', 'dpeDate', 'assurancePno', 'pnoDateAnniversaire', 'batiment', 'escalier',
]);

/** Pourquoi cette information ne se vide pas ici ; `null` : elle se vide. */
export function raisonNonVidable(cle: string): string | null {
  if (RUBRIQUES_VIDABLES.has(cle)) return null;
  const a = lireCleAnnexe(cle);
  if (a !== null) return a.champ === 'adresse' ? 'L’adresse d’une annexe ne se vide pas : corrigez-la.' : null;
  const d = descripteur(cle);
  if (d?.cible === 'proprietaire') return 'Les coordonnées du propriétaire ne se vident pas ici : elles se corrigent sur sa fiche.';
  if (cle === 'digicode' || lireCleDigicodeEntree(cle) !== null) return 'Un digicode ne se vide pas ici : le registre des digicodes de l’immeuble se corrige sur la fiche du bien.';
  if (cle === 'agoDerniere' || cle === 'agoProchaine' || cle === 'derniereAg') return 'Une date d’AG ne se vide pas ici : l’historique des AG se corrige sur la fiche copropriété.';
  if (cle === 'entretien' || lireCleEntretien(cle) !== null) return 'Un entretien ne se vide pas ici : il se corrige dans le module Entretiens.';
  if (d?.bloc === 'decompte') return 'Le décompte de charges reste avec la demande : il ne se vide pas.';
  return 'Cette information ne se vide pas ici.';
}

/**
 * La saisie de la rubrique est-elle VIDE ? Rien, ou des chaînes vides (un oui / non décoché, « — Choisir — », un champ effacé) ; l'indicateur de
 * confirmation d'un étage ne compte pas ; « Pas de digicode » / « Aucun » (`<clé>_aucun` = « 1 ») et une case cochée sont des réponses.
 */
export function saisieVide(cle: string, champs: Readonly<Record<string, string>>): boolean {
  return Object.entries(champs).filter(([k]) => k === cle || k.startsWith(`${cle}_`))
    .every(([k, v]) => k.endsWith(SUFFIXE_CONFIRME) || (k !== `${cle}${SUFFIXE_AUCUN}` && v.trim() === '') || (k === `${cle}${SUFFIXE_AUCUN}` && v !== '1'));
}

/**
 * 🔴🔴 (Arno, 15/12/2026, 23h52) la NOUVELLE valeur, telle que la fenêtre « Valider cette information ? » la dit (« Oui », le libellé d'une liste, une date
 * jj/mm/aaaa, une adresse en clair) ; `null` : vide.
 */
export function texteSaisie(cle: string, champs: Readonly<Record<string, string>>): string | null {
  if (saisieVide(cle, champs)) return null;
  const d = descripteur(cle);
  if (champs[`${cle}${SUFFIXE_AUCUN}`] === '1') return d?.type === 'equipements' ? LIBELLE_AUCUN_EQUIPEMENT : LIBELLE_PAS_DE_DIGICODE;
  const brut = (champs[cle] ?? '').trim();
  switch (d?.type) {
    case 'ouiNon': return brut === 'oui' ? 'Oui' : brut === 'non' ? 'Non' : brut;
    case 'liste': return d.options?.find((o) => o.valeur === brut)?.libelle ?? brut;
    case 'date': return /^\d{4}-\d{2}-\d{2}$/.test(brut) ? `${brut.slice(8, 10)}/${brut.slice(5, 7)}/${brut.slice(0, 4)}` : brut;
    case 'adresse': return [champs[`${cle}_voie`], [champs[`${cle}_codePostal`], champs[`${cle}_commune`]].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    case 'equipements': return (d.options ?? []).filter((o) => champs[`${cle}_${o.valeur}`] === '1').map((o) => o.libelle).join(', ');
    default: return brut;
  }
}

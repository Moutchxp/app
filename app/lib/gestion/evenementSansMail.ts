/**
 * ══ 🔴🔴 (Arno, 10/12/2026) « CRÉER UN ÉVÉNEMENT » SANS PASSER PAR UN MAIL — LES MOTS ET LE CORPS. MODULE PUR. ══════
 *
 * DEMANDE D'ARNO, mot pour mot : « que l'on puisse créer un événement via un bouton “créer un événement” et que l'on
 * ne soit pas obligé de passer par un mail pour le faire (… il faut conserver aussi cette technique actuelle) ».
 *
 * Le bouton vit sur la fiche du bien, au-dessus du cadre « Période » de l'historique ; il ouvre le MÊME formulaire que
 * la création depuis un mail (`ChampsEvenement`), sans mail source. Ce module ne fait que des mots et le corps de la
 * requête : l'écran place, le serveur écrit (`evenementSurLeBien.ts`, puis `gestes.ts`).
 *
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` : l'écran importe ce fichier (garde `clientBoundary.guard.test.ts`).
 */
import { corpsCreation, type EvenementACreer } from './evenementDuMail';

/** Le mot du bouton, et le titre de la fenêtre qu'il ouvre. */
export const MOT_CREER_UN_EVENEMENT = 'Créer un événement';

/** L'info-bulle du bouton : ce qu'il fait, et que le chemin par un mail reste. */
export const AIDE_CREER_UN_EVENEMENT =
  'Créer un événement sur ce bien sans passer par un mail. La création depuis un mail reste possible, comme avant.';

/** Sous le titre de la fenêtre : ce qui distingue cette création de celle d'un mail. */
export const MOT_EVENEMENT_SANS_MAIL = 'Événement créé directement sur ce bien, sans mail. Un mail pourra y être lié ensuite.';

/** Le libellé du champ, et sa ligne d'aide : ce que la date de début change, et ce qu'elle ne change pas. */
export const MOT_DATE_DE_DEBUT = 'Date de début';
export const AIDE_DATE_DE_DEBUT =
  'Aujourd’hui par défaut. Les mails du bien datés à partir de ce jour portent « Événement en cours ». '
  + 'La date d’ouverture reste celle de la création.';

/** L'adresse d'écriture et de lecture de la fenêtre. */
export const ROUTE_EVENEMENTS_DU_BIEN = '/api/admin/gestion/biens/evenements';

/**
 * LE CORPS DE `POST /biens/evenements`. PUR.
 *
 * 🔴 `nouveau` EST CELUI DE LA CRÉATION DEPUIS UN MAIL (`corpsCreation`), AUQUEL S'AJOUTE LA DATE DE DÉBUT : mêmes
 * champs, même règle pour le type et l'urgence sans la migration 268, même règle pour un choix modifié des personnes
 * concernées. Les parties ne sont PAS envoyées : le serveur les lit sur la clé du bien — une liste écrite ici n'aurait
 * aucun effet, et laisserait croire que le navigateur décide de ce à quoi l'événement est rattaché.
 */
export function corpsCreationSansMail(
  lotCle: string, v: EvenementACreer, qualifie: boolean, debutLe: string | null,
): { bien: string; nouveau: Record<string, unknown> } {
  const nouveau: Record<string, unknown> = { ...corpsCreation(v, qualifie, []).nouveau, debutLe };
  delete nouveau.parties;
  return { bien: lotCle, nouveau };
}

/** Le compte rendu, sous le bouton, après la création. PUR. */
export function motEvenementCree(reference: string | null | undefined): string {
  const r = (reference ?? '').trim();
  return `${r === '' ? 'Événement créé' : `Événement ${r} créé`} : sa frise est dans le bloc « Événements » de cette fiche.`;
}

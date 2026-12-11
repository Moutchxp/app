/**
 * ══ 🔴🔴 Arno (28/11/2026, 09h56) — LA LIGNE DES LOCATAIRES D'UN PRÉAVIS (ligne repliée de « Locataires en préavis ») ══════════════════════════════
 * « une ligne qui contient tous les locataires avec NOM et Prénom séparés par un "/", ex. "DURANT Stéphane / BERCIER Caroline / JOREL Arnaud" ».
 * Seulement les cartes de LOCATAIRES du préavis (une occupation = un locataire ; jamais un garant ni un contact du locataire), dans l'ordre des
 * cartes ; chacune au format « NOM Prénom » de `nomContactAffiche` (e7334caf) : une fiche sans prénom séparé (société, nom non séparé) s'écrit
 * TELLE QU'ELLE EST ENREGISTRÉE. PUR, sans `pg`.
 */
import { nomContactAffiche } from './vingtPourcent';

export const SEPARATEUR_LOCATAIRES = ' / ';

/** « NOM Prénom » d'une carte de locataire (`nom` = le nom de famille quand la fiche a un prénom séparé). PUR. */
export function nomLocataireAffiche(x: { nom: string; prenom?: string | null }): string {
  return nomContactAffiche({ nom: x.nom, prenom: x.prenom ?? null, nomSepare: x.nom });
}

/** Tous les locataires du préavis, dans l'ordre des cartes, séparés par « / ». PUR. */
export function ligneDesLocataires(locataires: readonly { nom: string; prenom?: string | null }[]): string {
  return locataires.map(nomLocataireAffiche).join(SEPARATEUR_LOCATAIRES);
}

/**
 * ══ 🔴🔴 Arno (11/12/2026) — LA LIGNE DU OU DES PROPRIÉTAIRES, AU-DESSUS DE CELLE DES LOCATAIRES ═══════════════════════════════════════════════
 * « on va écrire à la place de la ligne destinée actuellement aux noms des locataires le nom du/des propriétaires (même police et même gras) et
 * en dessous on affiche le nom des locataires en même police mais sans le gras. »
 * Les noms arrivent TELS QUE LA FICHE DU BIEN (Gestion) LES AFFICHE, dans son ordre (`nomsProprietairesDesBiens`) ; plusieurs copropriétaires :
 * sur la même ligne, séparés par « , ». Aucun : « propriétaire non renseigné » (`inconnu`, écrit en gris italique par l'écran).
 * ⚠️ `undefined` = la réponse ne porte pas les propriétaires (une page restée ouverte pendant une mise à jour) ⇒ `null` : pas de ligne, et la
 * ligne repliée reste celle d'avant. PUR.
 */
export const SEPARATEUR_PROPRIETAIRES = ', ';
export const MOT_PROPRIETAIRE_NON_RENSEIGNE = 'propriétaire non renseigné';

export function ligneDesProprietaires(proprietaires: readonly string[] | undefined): { texte: string; inconnu: boolean } | null {
  if (proprietaires === undefined) return null;
  const noms = proprietaires.map((n) => n.trim()).filter((n) => n !== '');
  return noms.length === 0 ? { texte: MOT_PROPRIETAIRE_NON_RENSEIGNE, inconnu: true } : { texte: noms.join(SEPARATEUR_PROPRIETAIRES), inconnu: false };
}

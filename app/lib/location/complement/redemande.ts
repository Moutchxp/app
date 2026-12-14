/**
 * ══ 🔴🔴 « REDEMANDER » — LA RELANCE CIBLÉE, AVEC SON TEXTE (Arno, 14/12/2026). MODULE PUR, client et serveur. ═════════════════════════════════════
 *
 * ARNO : « Si une information n'est pas validée (erreur suspectée), il doit être possible de relancer une nouvelle demande (retour en "En attente") avec
 * l'envoi d'un nouveau mail uniquement pour les informations redemandées, toujours via le bouton du formulaire. Il faut pouvoir ajouter du texte au mail
 * de relance pour expliquer pourquoi on redemande l'information : erronée, ou manquante si on répond à un retour incomplet. Pour cette relance, on doit
 * encore pouvoir personnaliser le rythme de relance comme lors du premier envoi, avec par défaut une relance tous les 2 jours et 5 relances au maximum. »
 *
 * Le geste existe (`continuerDemande` : un nouveau lien, un mail « Rappel — … » qui ne demande que ce qui manque, la ligne « En attente ») ; ce module
 * dit ce que la fenêtre propose d'emblée : les informations cochées (refusées ou encore manquantes — une valeur refusée manque, elle se redemande),
 * le message selon le cas, le rythme de départ. Tout reste modifiable.
 * Le message suit, dans le mail, la liste des informations et le bouton du formulaire : il les désigne « ci-dessus ».
 */
import { PLAFOND_DEFAUT, RYTHME_DEFAUT } from './selecteur';

export const MOT_REDEMANDER = 'Redemander';
export const AIDE_REDEMANDER = 'Les informations refusées ou encore manquantes : un nouveau lien, un mail qui ne demande qu’elles.';
export const MESSAGE_REDEMANDE_ERRONEE = 'Certaines informations que vous nous avez transmises semblent erronées : merci de les vérifier et de nous renvoyer celles listées ci-dessus.';
export const MESSAGE_REDEMANDE_MANQUANTE = 'Il manque encore les informations listées ci-dessus : merci de les renseigner pour compléter le dossier de votre bien.';

/** Les informations REFUSÉES (erreur suspectée) parmi celles qui se redemandent. PUR. */
export const refuseesParmi = (champs: readonly { cle: string; etat: string }[], manquantes: readonly string[]): string[] =>
  manquantes.filter((c) => champs.some((x) => x.cle === c && x.etat === 'refuse'));

/** Le message prérempli : « erronées » s'il y a une valeur refusée parmi celles redemandées ; sinon « manquantes » (un retour incomplet). PUR. */
export const messageRedemande = (refusees: readonly string[]): string => (refusees.length > 0 ? MESSAGE_REDEMANDE_ERRONEE : MESSAGE_REDEMANDE_MANQUANTE);

/** Ce que la fenêtre « Redemander » propose d'emblée. PUR. */
export function propositionRedemande(champs: readonly { cle: string; etat: string }[], manquantes: readonly string[]): {
  cochees: string[]; message: string; rythme: string; plafond: string;
} {
  return { cochees: [...manquantes], message: messageRedemande(refuseesParmi(champs, manquantes)), rythme: String(RYTHME_DEFAUT), plafond: PLAFOND_DEFAUT };
}

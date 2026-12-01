import type { ReglesSuivi, StatutSuivi } from './moteurSuivi';
import { REGLES_ENTRETIENS, TITRES_CATEGORIES_ENTRETIEN, PLACEHOLDER_RECHERCHE_ENTRETIENS } from '../location/suiviEntretien';

/**
 * ══ 🔴🔴 LES CONFIGURATIONS DU MOTEUR COMMUN DES SUIVIS (Arno, 01/12/2026, 21h28) — « Chaque suivi est une configuration de ce moteur : nom,
 * destinataire, source de la date anniversaire, délai d'alerte et de rappel, modèles, dossier Drive, textes. » PUR, lisible par l'écran.
 * Les Entretiens sont la PREMIÈRE configuration ; leurs textes sont ceux d'avant, mot pour mot (une épreuve le tient).
 */
export type CleSuivi = 'entretiens';

export interface ConfigSuivi {
  cle: CleSuivi;
  /** Le nom du suivi : titre de l'écran et du bouton raccourci. */
  titre: string;
  /** La phrase sous le titre de l'écran. */
  sousTitre: string;
  /** L'infobulle du bouton raccourci. */
  infobulle: string;
  /** La légende de la pastille : « 3 locataires : … ». */
  detailPastille: (n: number) => string;
  placeholderRecherche: string;
  titresCategories: Record<StatutSuivi, string>;
  /** L'écran sans aucune ligne. */
  aucuneLigne: string;
  /** Une catégorie vide. */
  aucuneDansCategorie: string;
  /** Les paramètres de lecture de la route de la tuile (le suivi, la pastille). */
  parametreLecture: string;
  parametrePastille: string;
  /** L'évènement qui fait relire la pastille et la coloration des boutons du suivi. */
  evenementModifie: string;
  /** La page pleine de la Location. */
  pagePleine: string;
  regles: ReglesSuivi;
}

export const CONFIG_ENTRETIENS: ConfigSuivi = {
  cle: 'entretiens',
  titre: 'Entretiens',
  sousTitre: 'Les entretiens à prévoir des biens en gestion (chaudière, ramonage, autres) : une ligne par locataire en place, la date anniversaire avant laquelle l’entretien doit être fait, les justificatifs reçus.',
  infobulle: 'Les entretiens à prévoir des biens en gestion : date anniversaire, alerte à 45 jours, entretiens dépassés, justificatifs reçus',
  detailPastille: (n) => `${n} locataire${n > 1 ? 's' : ''} : date à renseigner, entretien dépassé ou en alerte`,
  placeholderRecherche: PLACEHOLDER_RECHERCHE_ENTRETIENS,
  titresCategories: TITRES_CATEGORIES_ENTRETIEN,
  aucuneLigne: 'Aucun locataire en place dans un bien en gestion avec un entretien à prévoir.',
  aucuneDansCategorie: 'Aucun locataire.',
  parametreLecture: 'suiviEntretiens',
  parametrePastille: 'pastilleEntretiens',
  evenementModifie: 'svav-entretiens-modifies',
  pagePleine: '/admin/location/entretiens',
  regles: REGLES_ENTRETIENS,
};

import { CONFIGS_SUIVIS } from './configSuivis';
import { statutEcheanceSuivi, type StatutSuivi } from './moteurSuivi';
import { statutEcheance, JOURS_ALERTE_ENTRETIEN, type LigneEntretien } from '../location/suiviEntretien';
import { positionDepuisEcheances, vocabulaire, type CleSuiviCategories, type Position, type Vocabulaire } from './categoriesSuivi';

/**
 * ══ 🔴🔴 LA POSITION D'UNE LIGNE DE SUIVI SUR L'AXE DES CATÉGORIES (Arno, 03/12/2026) — PUR. ══════════════════════════════════════════════════════════
 * Le statut MÉTIER d'une échéance ne change pas (réponse 1a : relances, premier mail, modèles et refus le lisent comme avant) : il décide des catégories
 * d'état (« Date à renseigner », « À jour », la taxe foncière par son calendrier). La catégorie temporelle vient de r (`categoriesSuivi`).
 */
export function statutMetier(s: CleSuiviCategories, aujourdhui: string): (e: LigneEntretien['echeances'][number]) => StatutSuivi {
  return s === 'entretiens' ? (e) => statutEcheance(e, aujourdhui) : (e) => statutEcheanceSuivi(e, aujourdhui, CONFIGS_SUIVIS[s]!.regles.joursAlerte);
}
/** La position d'une ligne. PUR. */
export const positionDeLaLigneSuivi = (s: CleSuiviCategories, l: Pick<LigneEntretien, 'echeances'>, aujourdhui: string): Position =>
  positionDepuisEcheances(l.echeances, aujourdhui, statutMetier(s, aujourdhui));
/** Le seuil (inchangé) de « À jour » : un justificatif reçu et la prochaine date au-delà. PUR. */
export const seuilAJour = (s: CleSuiviCategories): number => (s === 'entretiens' ? JOURS_ALERTE_ENTRETIEN : CONFIGS_SUIVIS[s]!.regles.joursAlerte);
/** Le vocabulaire des légendes d'un suivi (la taxe foncière : son échéance réglée). PUR. */
export const vocabulaireDuSuivi = (s: CleSuiviCategories, echeanceMoisJour?: string | null): Vocabulaire => vocabulaire(s, { seuilAJour: seuilAJour(s), echeanceMoisJour });

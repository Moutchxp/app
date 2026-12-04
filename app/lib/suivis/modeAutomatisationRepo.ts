import type { EtatAutomatisation } from './modeAutomatisation';
import type { CleSuiviReglable } from './reglagesSuivis';

/**
 * ══ 🔴🔴 L'ÉTAT DES DEUX INTERRUPTEURS D'UN SUIVI (Arno, 04/12/2026) — LECTURE SEULE. ════════════════════════════════════════════════════════════════════════
 * ① « Envoi automatique du premier mail » : Entretiens, l'interrupteur des rappels (529) ; les suivis annuels, leur interrupteur « rappel » (537).
 * ② « Relances automatiques » : les réglages du suivi (541). Les mêmes lectures que les passages. Aucune ligne : désactivé.
 */
export async function lireEtatAutomatisation(c: CleSuiviReglable): Promise<EtatAutomatisation> {
  const premier = c === 'entretiens'
    ? (await (await import('../location/rappelEntretienRepo')).lireInterrupteur()).actif
    : (await (await import('./passagesSuivisRepo')).lireInterrupteurSuivi(c, 'rappel')).actif;
  const relances = (await (await import('./reglagesSuivisRepo')).lireReglagesSuivi(c)).relancesActives === true;
  return { premier, relances };
}

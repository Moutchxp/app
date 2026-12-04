import type { EtatAutomatisation } from './modeAutomatisation';
import type { CleSuiviReglable } from './reglagesSuivis';

/**
 * ══ 🔴🔴 L'ÉTAT DES DEUX INTERRUPTEURS D'UN SUIVI (Arno, 04/12/2026) — LECTURE SEULE. ════════════════════════════════════════════════════════════════════════
 * ① « Envoi automatique du premier mail » : Entretiens, l'interrupteur des rappels (529) ; les suivis annuels, leur interrupteur « rappel » (537).
 * ② « Relances automatiques » : les réglages du suivi (541). Les mêmes lectures que les passages. Aucune ligne : désactivé.
 */
/** ① « Envoi automatique du premier mail » est-il activé ? (la même lecture que les passages ; aucune ligne : non) LECTURE SEULE. */
export async function premierAutomatiqueActif(c: CleSuiviReglable): Promise<boolean> {
  return c === 'entretiens'
    ? (await (await import('../location/rappelEntretienRepo')).lireInterrupteur()).actif
    : (await (await import('./passagesSuivisRepo')).lireInterrupteurSuivi(c, 'rappel')).actif;
}

export async function lireEtatAutomatisation(c: CleSuiviReglable): Promise<EtatAutomatisation> {
  const premier = await premierAutomatiqueActif(c);
  const relances = (await (await import('./reglagesSuivisRepo')).lireReglagesSuivi(c)).relancesActives === true;
  return { premier, relances };
}

/**
 * 🔴🔴 (Arno, 04/12/2026) DÉSACTIVER ① DÉSACTIVE ② : appelé par les routes qui posent ① (Entretiens, suivis annuels), après l'avoir désactivé — ② activé passe à
 * « désactivées » (journalisé, l'auteur de la session). Rien si ② l'était déjà.
 */
export async function desactiverRelancesAvecPremier(c: CleSuiviReglable, auteur: import('../gestion/gestes').Auteur): Promise<boolean> {
  const { lireReglagesSuivi, poserRelancesActives } = await import('./reglagesSuivisRepo');
  if ((await lireReglagesSuivi(c)).relancesActives !== true) return false;
  return (await poserRelancesActives(c, false, auteur)).etat === 'ok';
}


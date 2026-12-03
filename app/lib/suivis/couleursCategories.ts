import type { StatutSuivi } from './moteurSuivi';

/**
 * ══ 🔴🔴 LES COULEURS DES CATÉGORIES DES SUIVIS — UNE SEULE SOURCE (Arno, 03/12/2026). PUR, lisible par l'écran. ═══════════════════════════════════════
 * Le bandeau de chaque catégorie de l'écran d'un suivi (/admin/location/entretiens et équivalents) prend la TEINTE ci-dessous (les jetons
 * `--color-svv-vgp-<teinte>-accent` / `-fond` de globals.css, thème clair et sombre) ; `null` : pas de teinte (le bloc neutre, `--color-svv-field`). La pastille
 * de catégorie d'un modèle de mail (Paramètres › Suivis) lit EXACTEMENT ces jetons, par cette table : un bandeau qui change de couleur, la pastille suit.
 */
export const TEINTES_CATEGORIES_SUIVI: Readonly<Record<StatutSuivi, string | null>> = { depasse: 'alerte', alerte: 'urgence', a_venir: 'attente', date_a_renseigner: null, a_jour: 'faites' };

/** La couleur du bandeau d'une catégorie : le fond (l'accent de sa teinte, ou le bloc neutre) et la bordure, en variables CSS. PUR. */
export function couleurDuBandeau(statut: StatutSuivi | null): { fond: string; bord: string } {
  if (statut === null) return { fond: 'var(--color-svv-line)', bord: 'var(--color-svv-line-strong)' }; // « Suite à un appel » : neutre, gris clair, bordure grise
  const t = TEINTES_CATEGORIES_SUIVI[statut];
  return t === null ? { fond: 'var(--color-svv-field)', bord: 'var(--color-svv-line-strong)' } : { fond: `var(--color-svv-vgp-${t}-accent)`, bord: `var(--color-svv-vgp-${t}-accent)` };
}

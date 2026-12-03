import type { CleSuiviCategories, Position } from './categoriesSuivi';

/**
 * 🔴🔴 (Arno, 03/12/2026) Les positions des VRAIES lignes d'un suivi (l'aperçu chiffré de l'éditeur, la vérification sur les données à la validation).
 * Module à part : les lectures des suivis lisent elles-mêmes les catégories (`categoriesSuiviRepo`) — aucun cycle d'import. LECTURE SEULE.
 */
export async function positionsDesLignes(suivi: CleSuiviCategories): Promise<{ aujourdhui: string; positions: Position[] }> {
  const { positionDeLaLigneSuivi } = await import('./positionsSuivi');
  const lu = suivi === 'entretiens'
    ? await (await import('../location/suiviEntretienRepo')).lireSuiviEntretiens({ nonLus: false })
    : await (await import('./suiviAnnuelRepo')).lireSuiviAnnuel(suivi, { nonLus: false });
  return { aujourdhui: lu.aujourdhui, positions: lu.lignes.map((l) => positionDeLaLigneSuivi(suivi, l, lu.aujourdhui)) };
}

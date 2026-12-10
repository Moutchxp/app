/**
 * ══ 🔴🔴 (Arno, 10/12/2026) FRISE — LA FENÊTRE D'UN POINT D'INFORMATION, POSÉE SOUS LE POINT QU'ON SURVOLE. PUR. ══════
 *
 * DEMANDE D'ARNO, mot pour mot : « lorsque l'on survole un point d'information, que la fenêtre s'ouvre centrée depuis
 * la position du point d'origine, mais juste en dessous, que l'on puisse avec le curseur balayer tous les points
 * d'informations les uns après les autres sans que l'ouverture d'une fenêtre empêche de passer au point suivant ».
 *
 * CE MODULE NE FAIT QUE L'ARITHMÉTIQUE, et c'est pour cela qu'il existe : l'écran mesure (le point, la fenêtre, le
 * cadre de la frise) et applique ; la règle — centrée sur le point, ramenée dans les bords, juste sous la ligne des
 * points — s'éprouve ici sans navigateur. Même partage que `zonesPoints.ts` et `survolBulle.ts`.
 *
 * Toutes les abscisses et ordonnées sont dans le repère du CADRE de la frise (`.fav-piste-cadre`), en pixels.
 */

/** L'air laissé entre le bas du point et le haut de la fenêtre : elle est « juste en dessous », sans toucher le point. */
export const ECART_SOUS_LE_POINT_PX = 8;
/** L'air gardé entre la fenêtre et les bords du cadre, quand elle doit y être ramenée. */
export const MARGE_BORD_PX = 2;
/**
 * 🔴🔴 (Arno, 10/12/2026, le soir) LA BULLE DU « i » D'UN CARRÉ D'ÉTAPE, ELLE AUSSI : « Remonter la bulle d'information qui
 * s'ouvre juste en dessous du picto (actuellement elle est trop basse, elle doit s'afficher juste en dessous du picto). »
 * Même arithmétique, même module : centrée sur le picto, ramenée dans les bords, et posée sous la RANGÉE des pictos (le
 * plus bas d'entre eux) — elle reçoit le curseur, elle ne doit donc en recouvrir aucun. L'air laissé sous le picto :
 */
export const ECART_SOUS_LE_PICTO_PX = 6;

/**
 * LE BORD GAUCHE DE LA FENÊTRE.
 *
 * Centrée sur le point quand elle tient ; sinon ramenée dans le cadre — collée au bord gauche, ou au bord droit —,
 * et le point reste au-dessus d'elle. Une fenêtre plus large que le cadre part du bord gauche : son début se lit.
 */
export function gaucheDeLaFenetre(xDuPoint: number, largeurFenetre: number, largeurCadre: number, marge = MARGE_BORD_PX): number {
  const centree = xDuPoint - largeurFenetre / 2;
  const maximum = largeurCadre - largeurFenetre - marge;
  if (maximum < marge) return 0;
  return Math.round(Math.min(Math.max(centree, marge), maximum));
}

/**
 * LE HAUT DE LA FENÊTRE : juste sous la LIGNE DES POINTS — c'est-à-dire sous le plus bas des points de la frise, et pas
 * seulement sous celui qu'on survole. Elle ne peut donc recouvrir aucun point, quel que soit celui qu'elle décrit.
 */
export function hautDeLaFenetre(basDesPoints: readonly number[], ecart = ECART_SOUS_LE_POINT_PX): number {
  const bas = basDesPoints.filter((y) => Number.isFinite(y));
  return Math.round((bas.length === 0 ? 0 : Math.max(...bas)) + ecart);
}

/** La fenêtre recouvre-t-elle un point ? Vrai si leurs boîtes se croisent (elle sert d'épreuve, à l'écran comme ici). */
export function recouvre(
  fenetre: { gauche: number; haut: number; largeur: number; hauteur: number },
  point: { gauche: number; haut: number; largeur: number; hauteur: number },
): boolean {
  return !(point.gauche >= fenetre.gauche + fenetre.largeur || point.gauche + point.largeur <= fenetre.gauche
    || point.haut >= fenetre.haut + fenetre.hauteur || point.haut + point.hauteur <= fenetre.haut);
}

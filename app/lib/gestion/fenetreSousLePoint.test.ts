import { describe, expect, it } from 'vitest';
import { ECART_SOUS_LE_POINT_PX, gaucheDeLaFenetre, hautDeLaFenetre, MARGE_BORD_PX, recouvre } from './fenetreSousLePoint';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) LA FENÊTRE D'UN POINT D'INFORMATION, SOUS LE POINT QU'ON SURVOLE — L'ARITHMÉTIQUE ════════
 *
 * « que la fenêtre s'ouvre centrée depuis la position du point d'origine, mais juste en dessous, que l'on puisse avec
 * le curseur balayer tous les points d'informations les uns après les autres sans que l'ouverture d'une fenêtre
 * empêche de passer au point suivant ».
 *
 * Tenu ici, sans navigateur : centrée sur le point ; ramenée dans les bords du bloc quand le point est près d'un bord ;
 * posée sous la LIGNE des points, donc incapable d'en recouvrir un. L'écran (mesures réelles) : `survolPointFrise.test.tsx`
 * et `.captures/creer-evenement-bouton/9-verif-bloc-compact.mjs`.
 */
describe('🔴🔴 centrée horizontalement sur le point', () => {
  it('au milieu du cadre, la fenêtre est centrée sur le point : son milieu tombe sur lui', () => {
    for (const [x, largeur] of [[400, 300], [512, 240], [333, 199]] as const) {
      const gauche = gaucheDeLaFenetre(x, largeur, 1000);
      expect(Math.abs(gauche + largeur / 2 - x), `${x}/${largeur}`).toBeLessThanOrEqual(0.5);
    }
  });
  it('elle suit le point : un point plus à droite, une fenêtre plus à droite, du même pas', () => {
    expect(gaucheDeLaFenetre(415, 300, 1000) - gaucheDeLaFenetre(400, 300, 1000)).toBe(15);
  });
});

describe('🔴 elle se recentre dans les bords du bloc quand le point est près d’un bord', () => {
  it('près du bord gauche : elle s’arrête au bord, sans sortir', () => {
    expect(gaucheDeLaFenetre(20, 300, 1000)).toBe(MARGE_BORD_PX);
    expect(gaucheDeLaFenetre(0, 300, 1000)).toBe(MARGE_BORD_PX);
    expect(gaucheDeLaFenetre(-50, 300, 1000)).toBe(MARGE_BORD_PX);
  });
  it('près du bord droit : son bord droit s’arrête au bord du cadre', () => {
    const gauche = gaucheDeLaFenetre(990, 300, 1000);
    expect(gauche).toBe(1000 - 300 - MARGE_BORD_PX);
    expect(gauche + 300).toBeLessThanOrEqual(1000);
    expect(gaucheDeLaFenetre(5000, 300, 1000)).toBe(1000 - 300 - MARGE_BORD_PX);
  });
  it('quel que soit le point, la fenêtre reste ENTIÈRE dans le cadre', () => {
    for (let x = -100; x <= 1100; x += 7) {
      for (const largeur of [120, 300, 640]) {
        const gauche = gaucheDeLaFenetre(x, largeur, 1000);
        expect(gauche, `x=${x}`).toBeGreaterThanOrEqual(0);
        expect(gauche + largeur, `x=${x}`).toBeLessThanOrEqual(1000);
      }
    }
  });
  it('téléphone : une fenêtre aussi large que le cadre (ou plus) part du bord gauche, où son début se lit', () => {
    expect(gaucheDeLaFenetre(200, 322, 322)).toBe(0);
    expect(gaucheDeLaFenetre(10, 400, 322)).toBe(0);
    expect(gaucheDeLaFenetre(300, 320, 322)).toBe(0);
  });
});

describe('🔴🔴 juste en dessous de la LIGNE des points — elle n’en recouvre aucun', () => {
  it('son haut est sous le plus bas des points, à quelques pixels', () => {
    expect(hautDeLaFenetre([71, 71, 71])).toBe(71 + ECART_SOUS_LE_POINT_PX);
    expect(hautDeLaFenetre([60, 71.4, 66])).toBe(Math.round(71.4 + ECART_SOUS_LE_POINT_PX));
    expect(ECART_SOUS_LE_POINT_PX).toBeGreaterThan(0);
    expect(ECART_SOUS_LE_POINT_PX).toBeLessThanOrEqual(12);   // « juste » en dessous
  });
  it('sans mesure exploitable, elle ne part pas à l’infini', () => {
    expect(hautDeLaFenetre([])).toBe(ECART_SOUS_LE_POINT_PX);
    expect(hautDeLaFenetre([Number.NaN, 40])).toBe(40 + ECART_SOUS_LE_POINT_PX);
  });
  it('balayer les points : pour CHAQUE point survolé, la fenêtre ne recouvre ni lui ni aucun autre', () => {
    /* une rangée de points de 11 px, espacés de 15 px, sur la ligne (haut 60, bas 71) — et une fenêtre de 300 × 120 */
    const points = Array.from({ length: 12 }, (_, i) => ({ gauche: 180 + i * 15, haut: 60, largeur: 11, hauteur: 11 }));
    const haut = hautDeLaFenetre(points.map((p) => p.haut + p.hauteur));
    for (const survole of points) {
      const fenetre = { gauche: gaucheDeLaFenetre(survole.gauche + survole.largeur / 2, 300, 700), haut, largeur: 300, hauteur: 120 };
      for (const p of points) expect(recouvre(fenetre, p), `survol du point en ${survole.gauche}, point en ${p.gauche}`).toBe(false);
    }
  });
  it('« recouvre » dit vrai quand deux boîtes se croisent, faux quand elles se touchent seulement', () => {
    const f = { gauche: 100, haut: 80, largeur: 200, hauteur: 100 };
    expect(recouvre(f, { gauche: 150, haut: 90, largeur: 11, hauteur: 11 })).toBe(true);
    expect(recouvre(f, { gauche: 150, haut: 69, largeur: 11, hauteur: 11 })).toBe(false);   // son bas touche le haut de la fenêtre
    expect(recouvre(f, { gauche: 89, haut: 90, largeur: 11, hauteur: 11 })).toBe(false);
    expect(recouvre(f, { gauche: 300, haut: 90, largeur: 11, hauteur: 11 })).toBe(false);
  });
});

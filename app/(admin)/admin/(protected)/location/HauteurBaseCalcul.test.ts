import { describe, expect, it } from 'vitest';
import { CSS_CHAMPS_TAUX } from './ChampsTauxGestion';
import { CSS_LOCATION_CREATION } from './commun';

/**
 * 🔴🔴 Arno (13/12/2026) — « Pour les 2 boutons de base de calcul, même hauteur que le champ de saisie du taux à leur gauche. » jsdom ne mesure rien :
 * on éprouve la règle (une seule hauteur pour le champ et les deux boutons) ; l'égalité au pixel, clair et sombre, ordinateur et 390 px, « Nouveau bien »
 * et « Modifier », est mesurée au banc Chrome (`.captures/coproprietaire-nouveau-bien/6-verif-hauteurs.sortie.txt`).
 */
describe('🔴🔴 la base de calcul a la hauteur du champ du taux', () => {
  it('une seule hauteur : 44 px, 58 px dans les champs amples de « Nouveau bien » (celle de leurs champs)', () => {
    expect(CSS_CHAMPS_TAUX).toContain('.ctg-champ{--ctg-hauteur:44px}');
    expect(CSS_CHAMPS_TAUX).toContain('.loc-ample .loc-champ.ctg-champ{--ctg-hauteur:58px}');
    expect(CSS_LOCATION_CREATION).toContain('.loc-ample .loc-champ input,.loc-ample .loc-champ select,.loc-ample .loc-champ textarea{min-height:58px');
  });
  it('le champ du taux ET les deux boutons prennent cette hauteur ; le texte des boutons tient sur une ligne', () => {
    expect(CSS_CHAMPS_TAUX).toMatch(/\.ctg-champ input\{[^}]*height:var\(--ctg-hauteur\)/);
    expect(CSS_CHAMPS_TAUX).toContain('.loc-ample .loc-champ.ctg-champ input{height:var(--ctg-hauteur);min-height:var(--ctg-hauteur)}');
    expect(CSS_CHAMPS_TAUX).toMatch(/\.ctg-base-btn\{flex:1 1 auto;box-sizing:border-box;height:var\(--ctg-hauteur\);min-height:0;[^}]*white-space:nowrap/);
    // le libellé ne se coupe plus sur deux lignes dans le bouton (c'est ce qui le rendait plus haut que le champ)
    expect(/\.ctg-base-btn\{[^}]*\}/.exec(CSS_CHAMPS_TAUX)?.[0]).not.toContain('overflow-wrap');
  });
});

// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EnTeteLocation } from './commun';

/**
 * 🔴🔴 Arno (14/12/2026, le soir) — « déplacer le bouton [« Faire une demande de complément propriétaire »] justifié à droite de la ligne de titre
 * "Modifier le bien". On va gagner de l'espace en hauteur. » L'en-tête des pages de la Location (`EnTeteLocation`) est PARTAGÉ (cinq écrans) : il gagne
 * une action facultative sur la ligne du titre (`actionTitre`). Sans elle, il rend EXACTEMENT ce qu'il rendait — mêmes éléments, mêmes classes.
 */
describe('🔴 EnTeteLocation : l’action sur la ligne du titre, et rien de changé sans elle', () => {
  it('sans `actionTitre` : le rendu d’avant, à l’identique (titre et sous-titre dans un bloc, `actions` à droite du bloc)', () => {
    expect(renderToStaticMarkup(createElement(EnTeteLocation, { titre: 'Titre', sous: 'Sous', actions: createElement('button', null, 'A'), retour: false })))
      .toBe('<header class="loc-tete"><div class="loc-tete-ligne"><div><h2 class="loc-titre">Titre</h2><p class="loc-sous">Sous</p></div>'
        + '<div class="loc-actions"><button>A</button></div></div></header>');
    expect(renderToStaticMarkup(createElement(EnTeteLocation, { titre: 'Titre', retour: false })))
      .toBe('<header class="loc-tete"><div class="loc-tete-ligne"><div><h2 class="loc-titre">Titre</h2></div></div></header>');
  });

  it('avec `actionTitre` : le titre et l’action sur UNE ligne (l’action après le titre), le sous-titre dessous, le bloc sur toute la largeur', () => {
    expect(renderToStaticMarkup(createElement(EnTeteLocation, { titre: 'Modifier le bien', sous: 'Sous', actionTitre: createElement('button', null, 'B'), retour: false })))
      .toBe('<header class="loc-tete"><div class="loc-tete-ligne"><div class="loc-tete-bloc"><div class="loc-titre-ligne"><h2 class="loc-titre">Modifier le bien</h2>'
        + '<div class="loc-titre-action"><button>B</button></div></div><p class="loc-sous">Sous</p></div></div></header>');
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement, useState } from 'react';
import { readFileSync } from 'node:fs';
import { createRoot, type Root } from 'react-dom/client';
import { ChoixBatimentCopro } from '../gestion/DigicodesCopropriete';

/**
 * 🔴 Arno (18/11/2026) — rangée « Bâtiment / cage d'escalier — Étage — N° de porte » : « lorsque l'on retire une ligne cela fait apparaitre une légende qui
 * décale la case de saisie et dénature l'esthétique de la ligne et de la page. ne déplace pas le champ de saisie, mais déplace plutôt l'affichage de la
 * ligne du dessous (on garde tous les champs de saisie sur la même ligne). » ; « Le texte de la légende et son comportement ne changent pas ; aucune
 * légende supprimée ni masquée. »
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => { root.unmount(); }); container.remove(); });
const AVIS = 'Bâtiment A retiré : choisissez un autre bâtiment (ou aucun).';
const props = { valeur: '', connus: [], nomenclature: 'lettres' as const, escalier: '', desactive: false, onChoix: () => {}, variante: 'location' as const, avis: AVIS, adresse: '3 rue _TEST Deux Adresses, 92600 Asnières-sur-Seine' };

describe('🔴 les légendes du champ Bâtiment, sous la rangée entière', () => {
  it('avec la ligne sous la rangée : les deux légendes y vont (mêmes textes), plus rien SOUS le champ ; la ligne est une case pleine largeur de la rangée', async () => {
    function Rangee() {
      const [zone, setZone] = useState<HTMLDivElement | null>(null);
      return createElement('div', { className: 'loc-grille', 'data-ligne-situation': '' },
        createElement(ChoixBatimentCopro, { ...props, zoneLegendes: zone }),
        createElement('label', { className: 'loc-champ' }, 'Étage', createElement('input')),
        createElement('label', { className: 'loc-champ' }, 'N° de porte', createElement('input')),
        createElement('div', { className: 'loc-legendes-ligne', ref: setZone, 'data-legendes-situation': '' }));
    }
    await act(async () => { root.render(createElement(Rangee)); });
    const ligne = container.querySelector('[data-legendes-situation]')!;
    expect(ligne.querySelector('[data-cbc-avis]')?.textContent).toBe(AVIS);
    expect(ligne.querySelector('[data-cbc-adresse]')?.textContent).toBe('Bâtiments de l’adresse 3 rue _TEST Deux Adresses, 92600 Asnières-sur-Seine');
    expect(container.querySelector('[data-cbc] [data-cbc-avis], [data-cbc] [data-cbc-adresse]')).toBeNull();
    expect(ligne.querySelector('[data-cbc-avis]')?.getAttribute('role')).toBe('status');
  });
  it('sans ligne fournie (fiche Copropriété, fiche du bien Gestion) : les légendes restent sous le champ, comme avant', async () => {
    await act(async () => { root.render(createElement(ChoixBatimentCopro, props)); });
    expect(container.querySelector('[data-cbc] [data-cbc-avis]')?.textContent).toBe(AVIS);
  });
  it('la règle de style : la rangée alignée en haut, la ligne des légendes pleine largeur et sans place quand elle est vide ; au téléphone, juste sous le champ Bâtiment', () => {
    const css = readFileSync('app/(admin)/admin/(protected)/location/commun.tsx', 'utf8');
    expect(css).toContain('.loc-grille[data-ligne-situation]{align-items:start}');
    expect(css).toContain('.loc-legendes-ligne{grid-column:1/-1;');
    expect(css).toContain('.loc-legendes-ligne:empty{display:none}');
    expect(css).toContain('.loc-grille[data-ligne-situation] > [data-cbc]{order:1} .loc-grille[data-ligne-situation] > .loc-legendes-ligne{order:2;');
    const bien = readFileSync('app/(admin)/admin/(protected)/location/CreationBien.tsx', 'utf8');
    expect(bien).toContain('zoneLegendes={zoneLegendesSituation}');
    expect(bien.indexOf('data-legendes-situation')).toBeLessThan(bien.indexOf('data-precision>Précision'));
  });
});

/**
 * 🔴🔴 Arno (05/12/2026) — « N° de porte (si numéro affiché sur la porte) » passait sur deux lignes : son champ était plus bas que « Bâtiment » et « Étage ».
 * Les trois CHAMPS sur la même ligne : colonne « N° de porte » plus large ; sinon, libellés calés en bas d'une rangée commune (subgrid). Libellé inchangé.
 */
describe('🔴🔴 les champs Bâtiment, Étage et N° de porte sur la même ligne', () => {
  const css = readFileSync('app/(admin)/admin/(protected)/location/commun.tsx', 'utf8');
  it('le libellé, gardé tel quel', async () => {
    const { LIBELLE_PORTE } = await import('../../../../lib/location/complement/catalogue');
    expect(LIBELLE_PORTE).toBe('N° de porte (si numéro affiché sur la porte)');
  });
  it('la colonne « N° de porte » plus large dès que la rangée a la place (3 colonnes, la 3ᵉ à 1,5 part) ; au-dessous, la grille d’avant', () => {
    expect(css).toContain('.loc-sous-section[data-situation-acces]{container-type:inline-size}');
    expect(css).toContain('@container (min-width:760px){ .loc-grille[data-ligne-situation]:has(> [data-cbc]){grid-template-columns:minmax(200px,1fr) minmax(280px,1fr) minmax(220px,1.5fr)} }');
    const bien = readFileSync('app/(admin)/admin/(protected)/location/CreationBien.tsx', 'utf8');
    expect(bien).toContain('<div className="loc-sous-section" data-situation-acces>');
  });
  it('libellé trop long : chaque case sur DEUX rangées partagées — libellés en bas, champs en haut (ce qui suit le champ Bâtiment ne décale rien)', () => {
    expect(css).toContain('.loc-grille[data-ligne-situation] > .loc-champ:not(.loc-pleine){display:grid;grid-row:span 2;grid-template-rows:subgrid;row-gap:4px;align-items:end}');
    expect(css).toContain('.loc-grille[data-ligne-situation] > .loc-champ:not(.loc-pleine) > *{align-self:start}');
    expect(css).toContain('.loc-grille[data-ligne-situation] > .loc-champ[data-cbc] > span:first-child{align-self:end}');
    // au téléphone, le même écart libellé–champ qu'avant (8 px, celui de .loc-ample .loc-champ)
    expect(css).toContain('.loc-ample .loc-champ{font-size:1rem;gap:8px;');
    expect(css).toContain('.loc-ample .loc-grille[data-ligne-situation] > .loc-champ:not(.loc-pleine){row-gap:8px}');
  });
  it('la condition de la subgrid : chaque case n’a que DEUX éléments dans le flux (le libellé, puis le champ et ce qui le suit)', async () => {
    const { ChampFleches } = await import('./ChampFleches');
    // comme dans le formulaire : les légendes du champ Bâtiment partent dans la ligne SOUS la rangée (la case garde son libellé et son champ)
    function Rangee() {
      const [zone, setZone] = useState<HTMLDivElement | null>(null);
      return createElement('div', { className: 'loc-grille', 'data-ligne-situation': '' },
        createElement(ChoixBatimentCopro, { ...props, zoneLegendes: zone }),
        createElement(ChampFleches, { sorte: 'etage', libelle: 'Étage', placeholder: '', valeur: '', onChange: () => {} }),
        createElement('div', { className: 'loc-legendes-ligne', ref: setZone, 'data-legendes-situation': '' }));
    }
    await act(async () => { root.render(createElement(Rangee)); });
    expect(container.querySelector('[data-legendes-situation] [data-cbc-avis]')?.textContent).toBe(AVIS);
    const dansLeFlux = (c: Element) => [...c.childNodes].filter((n) => (n.nodeType === 3 ? (n.textContent ?? '').trim() !== '' : !['STYLE', 'SMALL'].includes((n as Element).tagName)));
    for (const c of container.querySelectorAll('[data-ligne-situation] > .loc-champ')) expect(dansLeFlux(c)).toHaveLength(2);
    expect((container.querySelector('[data-cbc] > span') as HTMLElement).textContent).toBe('Bâtiment / cage d’escalier');
  });
});

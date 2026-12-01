// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FenetreCarte } from './CartesPersonnes';
import { blocagesOuverts } from '../_composants/verrouDefilement';

/**
 * ══ 🔴🔴 (Arno, 01/12/2026, 20h53) LA FENÊTRE PARTAGÉE : le contenu défile À L'INTÉRIEUR, la page derrière est bloquée, les boutons restent FIXÉS en bas ══
 * Une fenêtre plus haute que l'écran (700 px, 390 px) : titre en tête, corps qui défile, barre des boutons hors du défilement — rien de retiré.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let racine: Root | null = null;
afterEach(async () => { await act(async () => { racine?.unmount(); }); racine = null; document.body.innerHTML = ''; });

describe('🔴🔴 la fenêtre partagée (FenetreCarte)', () => {
  it('titre, puis le corps (texte, lignes, contenu), puis les boutons HORS du corps ; la page derrière bloquée tant qu’elle est ouverte', async () => {
    const hote = document.createElement('div'); document.body.appendChild(hote);
    await act(async () => {
      racine = createRoot(hote);
      racine.render(createElement(FenetreCarte, { titre: 'T', texte: 'Texte', lignes: ['a', 'b'], contenu: createElement('p', { 'data-x': '' }, 'contenu'), boutons: [{ mot: 'Non', onClic: () => {} }, { mot: 'Oui', principal: true, onClic: () => {} }], onFermer: () => {} }));
    });
    const f = document.querySelector('[data-fenetre-carte]') as HTMLElement;
    expect([...f.children].map((x) => x.className)).toEqual(['cpf-titre', 'cpf-corps', 'cpf-boutons']);
    const corps = f.querySelector('[data-fenetre-carte-corps]') as HTMLElement;
    expect(corps.querySelector('.cpf-texte')?.textContent).toBe('Texte');
    expect(corps.querySelectorAll('.cpf-liste li')).toHaveLength(2);
    expect(corps.querySelector('[data-x]')).not.toBeNull();
    expect(corps.querySelector('button')).toBeNull();
    expect([...f.querySelectorAll('.cpf-boutons button')].map((b) => b.textContent)).toEqual(['Non', 'Oui']);
    expect(blocagesOuverts()).toBe(1);
    expect(document.body.style.overflow).toBe('hidden');
    await act(async () => { racine?.unmount(); }); racine = null;
    expect(blocagesOuverts()).toBe(0);
    expect(document.body.style.overflow).toBe('');
  });
  it('le CSS : hauteur bornée à l’écran, corps qui défile (sans rétrécir ses blocs), barre des boutons fixe et opaque en bas', () => {
    const css = readFileSync('app/(admin)/admin/(protected)/gestion/CartesPersonnes.tsx', 'utf8');
    expect(css).toContain('max-height:calc(100dvh - 32px);overflow:hidden;');
    expect(css).toContain('.cpf-corps{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;');
    expect(css).toContain('.cpf-corps>*{flex-shrink:0}');
    expect(css).toContain('.cpf-boutons{flex:0 0 auto;');
    expect(css).toContain('background:var(--color-svv-surface)}');
  });
});

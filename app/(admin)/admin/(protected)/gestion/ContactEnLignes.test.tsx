// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { ContactEnLignes, CSS_CONTACT_EN_LIGNES } from './ContactEnLignes';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let hote: HTMLDivElement | null = null;
afterEach(() => { hote?.remove(); hote = null; });
const rendre = async (n: React.ReactNode) => { hote = document.createElement('div'); document.body.appendChild(hote); await act(async () => { createRoot(hote!).render(n); }); return hote; };
const css = CSS_CONTACT_EN_LIGNES.replace(/\s+/g, ' ');
const G = { id: 1, civilite: 'M.' as const, prenom: 'Thomas', nom: 'PINCHON', titre: 'Gestionnaire',
  coordonnees: [{ sorte: 'telephone' as const, valeur: '0145635435', libelle: 'Ligne directe' }, { sorte: 'email' as const, valeur: 'hdgfgfh@hdhd.fr', libelle: 'Email direct' }] };

/** 🔴 (décision d'Arno, 29/11/2026) à 390 px le libellé passe SOUS la valeur ; une valeur n'est jamais coupée au milieu ; à l'ordinateur, rien ne change. */
describe('ContactEnLignes : le libellé à l’écran étroit, les valeurs jamais coupées', () => {
  it('à l’ordinateur : le libellé à droite (colonne 3), inchangé', () => {
    expect(css).toContain('.csc-etiquette{grid-column:3;justify-self:end;text-align:right;');
  });
  it('≤ 600 px : le libellé dans la colonne de la valeur, sous elle, aligné à gauche, plus petit', () => {
    expect(css).toContain('@media (max-width: 600px){.csc-valeur[data-csc-tel]{white-space:nowrap}.csc-etiquette{grid-column:2;justify-self:start;text-align:left;padding-left:0;white-space:normal;font-size:.78em;');
  });
  it('une valeur ne se coupe pas au milieu ; un e-mail porte un point de coupure après « @ » seulement ; le texte lu est inchangé', async () => {
    expect(css).toContain('.csc-valeur{min-width:0;overflow-wrap:normal;word-break:normal}');
    expect(css).not.toMatch(/\.csc-valeur\{[^}]*anywhere/);
    const h = await rendre(<ContactEnLignes g={G} />);
    const mail = h.querySelector('[data-csc-mail]')!;
    expect(mail.textContent).toBe('hdgfgfh@hdhd.fr');
    expect(mail.innerHTML).toContain('hdgfgfh@<wbr>');
    expect(mail.querySelectorAll('wbr')).toHaveLength(1);
    expect(h.querySelector('[data-csc-tel]')!.querySelectorAll('wbr')).toHaveLength(0);
    // surligné : la coupure reste après « @ », le surlignage aussi
    hote?.remove();
    const h2 = await rendre(<ContactEnLignes g={G} surligne="hdhd" />);
    expect(h2.querySelector('[data-csc-mail]')!.textContent).toBe('hdgfgfh@hdhd.fr');
    expect(h2.querySelector('[data-csc-mail] [data-csc-trouve]')?.textContent).toBe('hdhd');
    expect(h2.querySelector('[data-csc-mail] wbr')).not.toBeNull();
  });
});

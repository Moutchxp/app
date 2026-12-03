// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OeilModele, remplirExemple, valeursExemple } from './OeilModele';
import { ListeChoix } from './ListeChoix';
import { CSS_CHAINES } from './ChainesRelances';

/**
 * ══ 🔴🔴 (Arno, 04/12/2026) L'ŒIL « VOIR LE MAIL » : l'aperçu en lecture seule (objet, texte, valeurs d'EXEMPLE signalées, destinataire type, « Modifier ce
 * modèle »), fermé par × ou Échap ; l'œil d'une ligne de la liste ne la choisit pas. Le mur des relances sur toute la hauteur. Rien n'est écrit. ══
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root; let lectures: string[];
beforeEach(() => {
  lectures = [];
  global.fetch = vi.fn(async (u: string | URL | Request) => {
    lectures.push(String(u));
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: {
      modeles: [{ cle: 'p_depasse', nom: 'Entretien dépassé — urgence (propriétaire)', pour: 'proprietaire', gabarit: { objet: 'URGENT — {noms_entretiens} — {adresse_bien}', corps: 'Le bien {adresse_bien} : dépassé de {jours_de_retard}.\n{champ_inconnu}' } }],
      champs: [{ cle: 'adresse_bien', libelle: 'Adresse du bien' }, { cle: 'champ_inconnu', libelle: 'Un champ' }] } }) } as unknown as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); };

describe('l’œil « Voir le mail »', () => {
  it('l’aperçu : l’objet et le texte, les champs remplis par l’EXEMPLE et surlignés, le destinataire type ; × et Échap le ferment', async () => {
    await act(async () => { root.render(createElement(OeilModele, { suivi: 'entretiens', cle: 'p_depasse', pour: 'proprietaire', date: '2027-03-15' })); }); await calmer();
    const oeil = container.querySelector('[data-oeil="p_depasse"]') as HTMLButtonElement;
    expect(oeil.title).toBe('Voir le mail');
    await act(async () => { oeil.click(); }); await calmer();
    const a = document.querySelector('[data-apercu-modele="p_depasse"]') as HTMLElement;
    expect(a.querySelector('[data-apercu-objet]')?.textContent).toBe('Objet URGENT — Chaudière — 12 rue de l’Exemple, 75011 Paris');
    expect(a.querySelector('[data-apercu-corps]')?.textContent).toBe('Le bien 12 rue de l’Exemple, 75011 Paris : dépassé de 16 jours.\n[Un champ]');
    expect([...a.querySelectorAll('[data-champ-exemple]')].map((x) => x.getAttribute('data-champ-exemple'))).toEqual(['noms_entretiens', 'adresse_bien', 'adresse_bien', 'jours_de_retard', 'champ_inconnu']);
    expect(a.querySelector('[data-champ-exemple]')?.getAttribute('title')).toContain('Valeur d’exemple');
    expect(a.querySelector('[data-apercu-destinataire]')?.textContent).toBe('Destinataire type : le propriétaire');
    expect(a.querySelector('[data-apercu-modifier]')?.textContent).toBe('Modifier ce modèle');
    expect(lectures).toEqual(['/api/admin/location?modelesSuivi=entretiens']);
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }); await calmer();
    expect(document.querySelector('[data-apercu-modele]')).toBeNull();
    await act(async () => { oeil.click(); }); await calmer();
    await act(async () => { (document.querySelector('[data-apercu-fermer]') as HTMLButtonElement).click(); }); await calmer();
    expect(document.querySelector('[data-apercu-modele]')).toBeNull();
  });
  it('les valeurs d’exemple : jamais celles d’un dossier ; la date d’exemple ; un champ inconnu nommé entre crochets', () => {
    const v = valeursExemple('2027-03-15');
    expect([v.adresse_bien, v.date_echeance, v.jours_de_retard]).toEqual(['12 rue de l’Exemple, 75011 Paris', '15/03/2027', '16 jours']);
    expect(remplirExemple('A {x} B', {}, { x: 'Le X' }).length).toBe(3);
  });
  it('l’œil d’une ligne de la liste ouvre l’aperçu SANS choisir la ligne', async () => {
    const choisis: string[] = [];
    function Banc() {
      const [v, setV] = useState('relance');
      return createElement(ListeChoix, { options: [{ id: 'depasse', libelle: 'Entretien dépassé — urgence (propriétaire)' }, { id: 'relance', libelle: 'Relance' }], valeur: v, vide: null,
        multiligne: true, largeurMenuMin: 420, onChange: (x: string) => { choisis.push(x); setV(x); },
        actionOption: (id: string) => createElement(OeilModele, { suivi: 'entretiens', cle: `p_${id}`, pour: 'proprietaire', date: '2027-03-15' }), donnees: { 'data-liste': '' } });
    }
    await act(async () => { root.render(createElement(Banc)); }); await calmer();
    expect(container.querySelector('.lch')?.classList.contains('lch--multiligne')).toBe(true);
    await act(async () => { (container.querySelector('[data-liste]') as HTMLButtonElement).click(); }); await calmer();
    const oeil = container.querySelector('[data-action-option="depasse"] [data-oeil]') as HTMLButtonElement;
    await act(async () => { oeil.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); oeil.click(); }); await calmer();
    expect(document.querySelector('[data-apercu-modele="p_depasse"]')).not.toBeNull();
    expect(choisis).toEqual([]);
    expect((container.querySelector('[data-liste]') as HTMLElement).getAttribute('data-valeur')).toBe('relance');
  });
});

describe('le mur « Date anniversaire » des relances', () => {
  it('sur TOUTE la hauteur des blocs (étiré, son texte centré), lisible dans les deux thèmes', () => {
    expect(CSS_CHAINES).toContain('.chn-mur{flex:0 0 auto;display:flex;align-items:stretch;align-self:stretch}');
    expect(CSS_CHAINES).toContain('.chn-mur span{display:flex;align-items:center;justify-content:center;writing-mode:vertical-rl;transform:rotate(180deg);background:var(--color-svv-ink);color:var(--color-svv-surface);');
    expect(CSS_CHAINES).toContain('.chn-blocs{--cat-fond:var(--color-svv-line-strong);display:flex;align-items:stretch;');
  });
});

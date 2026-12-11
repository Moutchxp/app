// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BlocPreavisAccueil, CSS_PREAVIS_ACCUEIL } from './PreavisAccueil';
import type { LignePreavisAccueil } from '../../../../lib/location/preavis';

/**
 * ══ 🔴🔴 (Arno, 11/12/2026) TABLEAU DE SUIVI DES PRÉAVIS : LA LIGNE DU OU DES PROPRIÉTAIRES, EN GRAS, AU-DESSUS DES LOCATAIRES SANS GRAS ══════
 *
 * DEMANDE D'ARNO, mot pour mot : « on va juste ajouter une ligne destinée à afficher le nom du propriétaire. En fait on va écrire à la place de
 * la ligne destinée actuellement aux noms des locataires le nom du/des propriétaires (même police et même gras) et en dessous on affiche le nom
 * des locataires en même police mais sans le gras. Donc on ne touche aucun fonctionnement, juste on ajoute une ligne pour afficher le nom
 * du/des propriétaires (ligne propriétaire en gras, et ligne locataire sans gras). »
 *
 * Le VRAI bloc « Locataires en préavis » (celui de admin/location, de sa pleine page et de la Gestion : un seul suivi), liste simulée, données
 * fictives : l'ordre des lignes du bloc de gauche, les mots, les classes et la feuille de style qui leur donnent police et gras ; et le reste de
 * chaque ligne, inchangé à l'octet. La mise en page réelle (ordinateur, 390 px, clair, sombre) : `.captures/location-proprietaire/`.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
const ligne = (cle: string, adresse: string, o: Partial<LignePreavisAccueil> = {}): LignePreavisAccueil => ({
  cle, lotId: 7, adresse, occupationId: 11, occupationIds: [11],
  locataires: [{ occupationId: 11, locataireId: 101, nom: 'BERNARD', prenom: 'Alice' }, { occupationId: 12, locataireId: 102, nom: 'BERNARD', prenom: 'Paul' }],
  recuLe: '2026-10-01', dateMax: '2099-11-01', etatDesLieuxLe: null, ...o,
});
const LIGNES: LignePreavisAccueil[] = [
  ligne('UN', '1 rue Fictive, 92800 Puteaux', { proprietaires: ['DUPONT Jean'] }),
  ligne('CO', '2 rue Fictive, 92800 Puteaux', { proprietaires: ['DUPONT Jean', 'MARTIN Claire'], dateMax: '2099-11-02' }),
  ligne('AUCUN', '3 rue Fictive, 92800 Puteaux', { proprietaires: [], dateMax: '2099-11-03' }),
  ligne('AVANT', '4 rue Fictive, 92800 Puteaux', { dateMax: '2099-11-04' }),
];
let lignes: LignePreavisAccueil[];
let racine: Root;
let hote: HTMLDivElement;
beforeEach(() => {
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  lignes = LIGNES;
  globalThis.fetch = vi.fn(async (u: string | URL | Request) => (String(u).includes('preavisEnCours=1')
    ? ok({ disponible: true, etatDesLieux: true, planification: false, lignes })
    : ok({ lignes: [], total: 0, page: 0 }))) as unknown as typeof fetch;
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.restoreAllMocks(); });

const rendre = async () => {
  await act(async () => { racine.render(createElement(BlocPreavisAccueil, { gestion: true })); });
  await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); });
};
const ligneDe = (cle: string) => hote.querySelector(`li[data-ligne-preavis="${cle}"]`) as HTMLElement;
/** Les lignes du bloc de gauche, dans l'ordre : ce que chacune est (adresse, propriétaires, locataires, préavis). */
const ordre = (cle: string) => [...ligneDe(cle).querySelector('.pva-textes')!.children].map((e) => (e.hasAttribute('data-ligne-adresse') ? 'adresse'
  : e.hasAttribute('data-ligne-proprietaires') ? 'propriétaires' : e.hasAttribute('data-ligne-noms') ? 'locataires' : e.classList.contains('pva-l2') ? 'préavis' : e.className));
/** Les déclarations d'une règle de la feuille (sélecteur en début de ligne). */
const regle = (css: string, sel: string) => new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\{([^}]*)\\}`).exec(css)?.[1] ?? null;

describe('🔴🔴 la ligne du ou des propriétaires, en gras, au-dessus des locataires sans gras', () => {
  it('l’ordre devient : adresse, PROPRIÉTAIRE(S), locataires, ligne du préavis', async () => {
    await rendre();
    expect(ordre('UN')).toEqual(['adresse', 'propriétaires', 'locataires', 'préavis']);
    expect(ligneDe('UN').querySelector('[data-ligne-proprietaires]')?.textContent).toBe('DUPONT Jean');
    expect(ligneDe('UN').querySelector('[data-ligne-noms]')?.textContent).toBe('BERNARD Alice / BERNARD Paul');   // même texte qu'avant
  });

  it('EXACTEMENT la police, la taille et le gras qu’avait la ligne des locataires ; les locataires, même police et même taille, SANS gras', async () => {
    await rendre();
    const pro = ligneDe('UN').querySelector('[data-ligne-proprietaires]')!;
    const noms = ligneDe('UN').querySelector('[data-ligne-noms]')!;
    expect(pro.className).toBe('pva-proprietaires');
    expect(noms.className).toBe('pva-noms pva-noms--sous-proprietaires');
    /* la règle des propriétaires reprend, déclaration pour déclaration, celle des locataires (gras 800, encre, même bloc) */
    expect(regle(CSS_PREAVIS_ACCUEIL, '.pva-proprietaires')).toBe(regle(CSS_PREAVIS_ACCUEIL, '.pva-noms'));
    expect(regle(CSS_PREAVIS_ACCUEIL, '.pva-noms')).toContain('font-weight:800');
    expect(regle(CSS_PREAVIS_ACCUEIL, '.pva-noms')).not.toMatch(/font-size|font-family/);   // la taille et la police : celles de la ligne, communes
    /* les locataires sous les propriétaires : seul le gras change */
    expect(regle(CSS_PREAVIS_ACCUEIL, '.pva-noms--sous-proprietaires')).toBe('font-weight:400');
    expect(CSS_PREAVIS_ACCUEIL.indexOf('.pva-noms--sous-proprietaires{')).toBeGreaterThan(CSS_PREAVIS_ACCUEIL.indexOf('\n.pva-noms{'));
  });

  it('plusieurs copropriétaires : sur la même ligne, séparés par « , »', async () => {
    await rendre();
    expect(ligneDe('CO').querySelector('[data-ligne-proprietaires]')?.textContent).toBe('DUPONT Jean, MARTIN Claire');
    expect(ordre('CO')).toEqual(['adresse', 'propriétaires', 'locataires', 'préavis']);
  });

  it('propriétaire inconnu : « propriétaire non renseigné », en gris italique (le style des champs manquants), sans gras', async () => {
    await rendre();
    const pro = ligneDe('AUCUN').querySelector('[data-ligne-proprietaires]')!;
    expect(pro.textContent).toBe('propriétaire non renseigné');
    expect(pro.className).toBe('pva-proprietaires pva-proprietaires--inconnu');
    expect(pro.hasAttribute('data-proprietaire-inconnu')).toBe(true);
    expect(regle(CSS_PREAVIS_ACCUEIL, '.pva-proprietaires--inconnu')).toBe('font-weight:400;font-style:italic;color:var(--color-svv-muted)');
    /* le style des champs manquants existant (fiche d'intervention du préavis) : même couleur, même italique */
    const fiche = readFileSync('app/(admin)/admin/(protected)/location/FicheInterventionPreavis.tsx', 'utf8');
    expect(fiche).toContain('.fip-manque{color:var(--color-svv-muted);font-style:italic}');
    expect(ligneDe('AUCUN').querySelector('[data-ligne-noms]')?.className).toBe('pva-noms pva-noms--sous-proprietaires');
  });

  it('⚠️ une réponse sans les propriétaires (page restée ouverte pendant une mise à jour) : la ligne repliée D’AVANT, à l’identique', async () => {
    await rendre();
    expect(ordre('AVANT')).toEqual(['adresse', 'locataires', 'préavis']);
    expect(ligneDe('AVANT').querySelector('[data-ligne-noms]')?.className).toBe('pva-noms');
    expect(ligneDe('AVANT').querySelector('.pva-textes')?.classList.contains('pva-textes--proprio')).toBe(false);
  });
});

describe('🔴🔴 rien d’autre ne bouge', () => {
  it('chaque ligne, une fois retirés la ligne ajoutée et ses deux classes, est À L’OCTET celle que rend la liste sans propriétaires', async () => {
    await rendre();
    const avec = Object.fromEntries(['UN', 'CO', 'AUCUN', 'AVANT'].map((k) => {
      const c = ligneDe(k).cloneNode(true) as HTMLElement;
      c.querySelectorAll('[data-ligne-proprietaires]').forEach((x) => x.remove());
      c.querySelectorAll('.pva-noms--sous-proprietaires').forEach((x) => x.classList.remove('pva-noms--sous-proprietaires'));
      c.querySelectorAll('.pva-textes--proprio').forEach((x) => x.classList.remove('pva-textes--proprio'));
      return [k, c.outerHTML];
    }));
    act(() => racine.unmount()); racine = createRoot(hote);
    lignes = LIGNES.map((l) => { const sans = { ...l }; delete sans.proprietaires; return sans; });
    await rendre();
    for (const k of ['UN', 'CO', 'AUCUN', 'AVANT']) expect(avec[k], k).toBe(ligneDe(k).outerHTML);
  });

  it('à l’ordinateur, la grille du bloc gagne UNE rangée (les propriétaires) : les locataires, « Locataires : … » et les rendez-vous descendent d’un cran ; sans la ligne, la grille d’avant', () => {
    const css = CSS_PREAVIS_ACCUEIL.replace(/\s+/g, ' ');
    for (const r of ['.pva-textes--proprio{grid-template-rows:auto auto auto auto}', '.pva-ligne--deux-rdv .pva-textes--proprio{grid-template-rows:auto auto auto auto auto}',
      '.pva-textes--proprio > .pva-proprietaires{grid-column:1 / -1;grid-row:2}', '.pva-textes--proprio > .pva-noms{grid-row:3}',
      '.pva-textes--proprio > .pva-l2 > *{grid-row:4 / -1}', '.pva-textes--proprio > .pva-l2 > .pva-colconf{grid-row:3 / -1}']) {
      expect(css, r).toContain(r);
      /* placées APRÈS les règles qu'elles complètent (à force égale, la dernière l'emporte) */
      expect(css.indexOf(r), r).toBeGreaterThan(css.indexOf('.pva-l2 > .pva-colconf{grid-column:3 / span 2;grid-row:2 / -1}'));
    }
    /* la grille d'avant, intacte, pour une ligne sans propriétaires */
    expect(css).toContain('.pva-textes > .pva-noms{grid-column:1 / -1;grid-row:2}');
    expect(css).toContain('.pva-l2 > *{grid-row:3 / -1}');
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { readFileSync } from 'node:fs';
import { createRoot, type Root } from 'react-dom/client';
const nav = vi.hoisted(() => ({ chemin: '/admin/location/bien/7' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.chemin, useRouter: () => ({ push: vi.fn() }) }));
import { CSS_RESUME_BIEN, ResumeBienFiche } from './ResumeBien';
import { annoncerBienModifie } from './EditionEncart';
import { ValeursProprietaireFiche } from '../location/ComplementsProprietaireFiche';
import { TEXTE_CARTOUCHE_COMPLEMENT } from '../../../../lib/location/complement/valeursVertes';
import type { FicheLot } from '../../../../lib/gestion/annuaireRepo';
import type { ResumeBien } from '../../../../lib/location/resumeBienRepo';

/**
 * 🔴🔴 Arno (15/12/2026, 22h41) — « il faut retirer l'encart [« ✉ Compléments envoyés par le propriétaire »] et juste ajouter dans le bloc Caractéristiques, en
 * première ligne juste à gauche du bouton "Modifier", un cartouche vert "Complément propriétaire" […] et écrire en vert toutes les informations qui sont
 * arrivées depuis le formulaire propriétaire […]. En dernière ligne du bloc Caractéristiques, tu peux ajouter une ligne "✉ Compléments envoyés par le
 * propriétaire" qui ouvre sur le tableau récapitulatif que tu as déjà construit. »
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;

const FICHE = { id: 7, numero: '613', nature: 'Appartement', typeBien: 'T2', immeuble: '1 rue _TEST ESSAI', adresse: '1 rue _TEST ESSAI', commune: 'PARIS',
  codePostal: '75011', debut: '2025-01-01', fin: null, absent: false, surfaceM2: null, proprietaireId: 146, proprietaireNom: '_TEST ESSAI' } as unknown as FicheLot;
const RESUME: ResumeBien = {
  caracteristiques: { famille: 'Logement', type: 'Appartement', meuble: null, nombrePieces: null, etage: '4', porte: '12', batiment: null, escalier: null, numLotCopro: null,
    surfaceHabitableM2: null, surfaceCarrezM2: 45, surfaceExterieureM2: null, surfaceM2: null, annexes: [], familleCle: 'logement', typeLogement: 'Appartement',
    typeLocal: null, parkingSituation: null, parkingType: null, epoqueConstruction: null, chauffage: null, annexesDetail: [] },
  situation: { batiment: null, escalier: null, etage: '4', porte: '12', precisionAcces: null, ascenseur: null, digicode: null, digicodeCode: null },
  copropriete: { numLotCopro: null, syndic: null, derniereAg: null, agApplicable: false },
  dpe: { classe: 'D', nonSoumis: false, date: '2026-12-02', assurancePno: null, pnoDateAnniversaire: null },
  commentaire: null,
  gestion: { enGestionBien: null, zone: 'autre', bareme: null, entretienAPrevoir: null, entretiens: [] },
  location: { statut: 'libre', locataires: [], entree: null, loyer: null, loyerSource: null, depot: null, prelevement: null },
};
const valide = (cle: string, libelle: string, valeur: string, brute: unknown) => ({ demandeId: 7, cle, libelle, valeur, brute, proprietaire: '_TEST ESSAI',
  recuLe: '2026-12-05T10:00:00Z', etat: 'recu', prisEnCompte: true, decideLe: '2026-12-05 13:49:00+01', decidePar: 'Arnaud Jorel' });
/** Le bien 613 de la recette : la surface Carrez et le DPE validés ; le n° de porte reçu, encore À VALIDER ; un commentaire du propriétaire. */
const LECTURE_613 = {
  proposes: [valide('dpeDate', 'DPE : date du diagnostic', '2026-12-02', '2026-12-02'), valide('dpeClasse', 'DPE : classe énergie', 'D', 'D'),
    valide('surfaceCarrezM2', 'Surface Carrez/Boutin (m²)', '45', 45),
    { demandeId: 7, cle: 'porte', libelle: 'N° de porte', valeur: '12', brute: '12', proprietaire: '_TEST ESSAI', recuLe: '2026-12-05T10:00:00Z', etat: 'recu', prisEnCompte: false }],
  commentaires: [{ auteur: 'proprietaire', texte: 'Test bla bla', recuLe: '2026-12-05T12:04:00Z', proprietaire: '_TEST ESSAI' }],
};
const SANS_REPONSE = { proposes: [], commentaires: [] };

let container: HTMLDivElement; let root: Root; let resume: ResumeBien; let lecture: unknown; let lecturesComplement: number;
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  resume = RESUME; lecture = LECTURE_613; lecturesComplement = 0; nav.chemin = '/admin/location/bien/7';
  global.fetch = vi.fn(async (u: string | URL | Request) => {
    if (String(u).includes('/api/admin/location/complement')) { lecturesComplement += 1; return ok(lecture); }
    return ok(resume);
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const rendre = async ({ lecture: avecLecture = true, lotId = 7 as number | null } = {}) => {
  const fiche = createElement(ResumeBienFiche, { f: FICHE, ouvrir: () => {}, modifiable: true });
  await act(async () => { root.render(avecLecture ? createElement(ValeursProprietaireFiche, { lotId }, fiche) : fiche); });
  await calmer();
};
const bloc = () => container.querySelector('[data-resume-bien]') as HTMLElement;
const dd = (k: string) => bloc().querySelector(`dd[data-rb="${k}"]`) as HTMLElement;
const sansIds = (html: string) => html.replace(/_r_[a-z0-9]+_|:r[a-z0-9]+:|«r[a-z0-9]+»/g, 'ID');
const cliquer = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await calmer(); };

describe('le cartouche vert « Complément propriétaire » et les valeurs en vert', () => {
  it('🔴 présent, juste à gauche de « Modifier », dès qu’une ligne est verte ; les lignes vertes : la surface Carrez (résumé) et le DPE (détail)', async () => {
    await rendre();
    const tete = bloc().querySelector('.eden-tete') as HTMLElement;
    const actions = tete.querySelector('.rb-tete-actions') as HTMLElement;
    expect(actions.children).toHaveLength(2);
    expect(actions.children[0].querySelector('[data-cartouche-complement]')?.textContent).toBe('Complément propriétaire');
    expect(actions.children[1].matches('a[data-modifier-fiche]')).toBe(true);
    expect([...bloc().querySelectorAll('dd[data-rb-proprietaire]')].map((x) => (x as HTMLElement).dataset.rb)).toEqual(['surface-carrez', 'dpe']);
    expect(dd('surface-carrez').className).toBe('rb-proprietaire');
    expect(dd('surface-carrez').textContent).toBe('45 m² (fourni par le propriétaire)');
    expect(dd('surface-carrez').querySelector('.sr-only')?.textContent).toBe(' (fourni par le propriétaire)');
    // le n° de porte : reçu mais pas encore validé — normal ; l'étage, le type : saisis par l'agence — normaux
    for (const k of ['porte', 'etage', 'type']) { expect(dd(k).hasAttribute('data-rb-proprietaire')).toBe(false); expect(dd(k).className).toBe(''); }
  });
  it('la bulle : au survol (et elle se referme en le quittant), au toucher / clic (gardée ouverte, refermée au 2e appui), Échap la referme', async () => {
    await rendre();
    const zone = bloc().querySelector('.rb-cartouche') as HTMLElement;
    const bouton = zone.querySelector('[data-cartouche-complement]') as HTMLButtonElement;
    const bulle = () => zone.querySelector('[role="tooltip"]');
    expect(bulle()).toBeNull();
    await act(async () => { zone.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body })); });
    expect(bulle()?.textContent).toBe(TEXTE_CARTOUCHE_COMPLEMENT);
    expect(bulle()?.textContent).toBe('Certaines caractéristiques de ce bien ont été fournies par le propriétaire via le formulaire de complément. Elles sont écrites en vert.');
    expect(bouton.getAttribute('aria-describedby')).toBe(bulle()?.id);
    await act(async () => { zone.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); });
    expect(bulle()).toBeNull();
    // le toucher : le navigateur « survole » puis clique — la bulle reste ouverte ; un second appui la ferme
    await act(async () => { zone.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body })); });
    await cliquer(bouton);
    expect(bulle()).not.toBeNull();
    await cliquer(bouton);
    expect(bulle()).toBeNull();
    await cliquer(bouton);
    expect(bouton.getAttribute('aria-expanded')).toBe('true');
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(bulle()).toBeNull();
    // un appui sur le cartouche ne déplie pas le détail du bien
    expect(bloc().dataset.deplie).toBe('non');
  });
  it('🔴 absent sans ligne verte : des réponses, mais rien de validé ; validé mais modifié depuis ; aucune réponse', async () => {
    lecture = { proposes: LECTURE_613.proposes.map((p) => ({ ...p, prisEnCompte: false })), commentaires: [] };
    await rendre();
    expect(bloc().querySelector('[data-cartouche-complement]')).toBeNull();
    expect(bloc().querySelector('dd[data-rb-proprietaire]')).toBeNull();
    act(() => root.unmount()); root = createRoot(container);
    lecture = LECTURE_613; resume = { ...RESUME, caracteristiques: { ...RESUME.caracteristiques, surfaceCarrezM2: 46 }, dpe: { ...RESUME.dpe!, classe: 'C' } };
    await rendre();
    expect(bloc().querySelector('[data-cartouche-complement]')).toBeNull();
    expect(bloc().querySelector('dd[data-rb-proprietaire]')).toBeNull();
  });
  it('🔴 une valeur verte, puis modifiée par l’agence : elle redevient normale (et le cartouche part avec la dernière ligne verte)', async () => {
    lecture = { proposes: [valide('surfaceCarrezM2', 'Surface Carrez/Boutin (m²)', '45', 45)], commentaires: [] };
    await rendre();
    expect(dd('surface-carrez').hasAttribute('data-rb-proprietaire')).toBe(true);
    expect(bloc().querySelector('[data-cartouche-complement]')).not.toBeNull();
    // l'agence enregistre 46 m² (« Modifier ») : la fiche se relit
    resume = { ...RESUME, caracteristiques: { ...RESUME.caracteristiques, surfaceCarrezM2: 46 } };
    await act(async () => { annoncerBienModifie(7); });
    await calmer();
    expect(dd('surface-carrez').textContent).toBe('46 m²');
    expect(dd('surface-carrez').hasAttribute('data-rb-proprietaire')).toBe(false);
    expect(dd('surface-carrez').className).toBe('');
    expect(bloc().querySelector('[data-cartouche-complement]')).toBeNull();
  });
  it('le vert est celui de la charte (jetons) et la couleur n’est jamais seule (souligné pointillé) ; aucune couleur écrite en dur', () => {
    expect(CSS_RESUME_BIEN).toContain('.rb .ann-champs dd.rb-proprietaire{color:var(--color-svv-green-ink);font-weight:600;text-decoration:underline dotted;');
    expect(CSS_RESUME_BIEN).toContain('background:var(--color-svv-green-soft);color:var(--color-svv-green-ink)');
    expect(CSS_RESUME_BIEN).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});

describe('la dernière ligne « ✉ Compléments envoyés par le propriétaire »', () => {
  it('🔴 dernière ligne du bloc, repliée par défaut ; dépliée : le récapitulatif (rubrique, valeur, « Validé le … par … ») et le lien du suivi ; repliée de nouveau', async () => {
    await rendre();
    const ligne = bloc().lastElementChild as HTMLElement;
    expect(ligne.matches('[data-complements-fiche]')).toBe(true);
    const bascule = ligne.querySelector('[data-complements-bascule]') as HTMLButtonElement;
    expect(bascule.textContent).toBe('▸✉ Compléments envoyés par le propriétaire · 1 à valider');
    expect(bascule.getAttribute('aria-expanded')).toBe('false');
    const recap = () => ligne.querySelector('[data-complements-recap]') as HTMLElement;
    expect(recap().hidden).toBe(true);
    expect(bascule.getAttribute('aria-controls')).toBe(recap().id);
    await cliquer(bascule);
    expect(bascule.getAttribute('aria-expanded')).toBe('true');
    expect(bascule.textContent?.startsWith('▾')).toBe(true);
    expect(recap().hidden).toBe(false);
    expect([...recap().querySelectorAll('[data-propose-fiche]')].map((x) => `${(x as HTMLElement).dataset.proposeFiche}:${(x as HTMLElement).dataset.etat}`))
      .toEqual(['dpeDate:valide', 'dpeClasse:valide', 'surfaceCarrezM2:valide', 'porte:a_valider']);
    expect(recap().querySelector('[data-propose-fiche="surfaceCarrezM2"] [data-etat="valide"]')?.textContent).toBe('✓ Validé✓ 45Validé le 05/12/2026 par Arnaud Jorel');
    expect(recap().querySelector('[data-valider-fiche="porte"]')).not.toBeNull();
    expect(recap().querySelector('[data-tout-valider-fiche="7"]')?.textContent).toBe('Tout valider (1)');
    expect(recap().querySelector('[data-commentaire-texte]')?.textContent).toBe('Test bla bla');
    const lien = recap().querySelector('a[href="/admin/location/complements"]');
    expect(lien?.textContent).toBe('Voir le suivi « Compléments propriétaires »');
    // un clic dans le récapitulatif ne déplie pas le détail du bien
    await cliquer(recap().querySelector('[data-commentaire-texte]'));
    expect(bloc().dataset.deplie).toBe('non');
    await cliquer(bascule);
    expect(recap().hidden).toBe(true);
    expect(bascule.getAttribute('aria-expanded')).toBe('false');
  });
  it('absente sans aucune réponse du propriétaire ; présente avec un commentaire seul', async () => {
    lecture = SANS_REPONSE;
    await rendre();
    expect(bloc().querySelector('[data-complements-fiche]')).toBeNull();
    act(() => root.unmount()); root = createRoot(container);
    lecture = { proposes: [], commentaires: LECTURE_613.commentaires };
    await rendre();
    expect(bloc().querySelector('[data-complements-bascule]')?.textContent).toBe('▸✉ Compléments envoyés par le propriétaire');
    expect(bloc().querySelector('[data-cartouche-complement]')).toBeNull();
  });
});

describe('🔴 une fiche sans réponse du propriétaire est inchangée ; le même rendu depuis la Gestion', () => {
  it('sans réponse : le bloc est exactement celui d’avant (rendu sans la lecture, le chemin d’avant ce lot)', async () => {
    await rendre({ lecture: false });
    const avant = sansIds(bloc().outerHTML);
    expect(lecturesComplement).toBe(0);
    act(() => root.unmount()); root = createRoot(container);
    lecture = SANS_REPONSE;
    await rendre();
    expect(lecturesComplement).toBe(1);
    expect(sansIds(bloc().outerHTML)).toBe(avant);
    // et la Gestion sans le droit Location (aucun bien désigné) : aucune lecture, le même bloc
    act(() => root.unmount()); root = createRoot(container);
    lecturesComplement = 0;
    await rendre({ lotId: null });
    expect(lecturesComplement).toBe(0);
    expect(sansIds(bloc().outerHTML)).toBe(avant);
  });
  it('le même bloc depuis la Location et depuis la Gestion (seule la page « Modifier » de la tuile diffère, comme avant)', async () => {
    nav.chemin = '/admin/location/bien/7';
    await rendre();
    await cliquer(bloc().querySelector('[data-complements-bascule]'));
    const location = sansIds(bloc().outerHTML);
    act(() => root.unmount()); root = createRoot(container);
    nav.chemin = '/admin/gestion';
    await rendre();
    await cliquer(bloc().querySelector('[data-complements-bascule]'));
    const gestion = sansIds(bloc().outerHTML);
    expect(location).toContain('href="/admin/location/bien/7/modifier');
    expect(gestion).toContain('href="/admin/gestion/bien/7/modifier');
    expect(gestion.replace('/admin/gestion/bien/7/modifier', 'MODIFIER')).toBe(location.replace('/admin/location/bien/7/modifier', 'MODIFIER'));
  });
  it('les deux pages : la Location n’a plus l’encart du haut ; la Gestion entoure sa fiche de la même lecture, pour le seul droit Location et la fiche d’un bien', () => {
    const page = readFileSync('app/(admin)/admin/(protected)/location/bien/[id]/page.tsx', 'utf8');
    expect(page).not.toContain('<ComplementsProprietaireFiche');
    expect(page).toContain('<ValeursProprietaireFiche lotId={id}>');
    const vue = readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8');
    const debut = vue.indexOf("ecran === 'annuaire' ? (");
    const bloc = vue.slice(debut, vue.indexOf("ecran === 'boite' ? (", debut));
    expect(bloc).toContain("<ValeursProprietaireFiche lotId={location && etatUrl.fiche?.sorte === 'lot' ? etatUrl.fiche.id : null}>");
    expect(bloc.indexOf('<ValeursProprietaireFiche')).toBeLessThan(bloc.indexOf('<Annuaire'));
    expect(bloc).toContain('</ValeursProprietaireFiche>');
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/page.tsx', 'utf8')).toContain('location={session?.perms.location === true}');
  });
});

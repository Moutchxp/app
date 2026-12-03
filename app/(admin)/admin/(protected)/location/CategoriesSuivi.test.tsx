// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CarteCategoriesSuivi, type EtatCategories } from './CategoriesSuivi';
import { configDeDepart, type Position } from '../../../../lib/suivis/categoriesSuivi';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026, refonte) L'ÉDITEUR « CATÉGORIES ET PÉRIODES » : le début et la fin DANS chaque bloc, les « + » partout, les trous et chevauchements
 * hachurés qui rendent l'enregistrement impossible, « Corriger » qui ne fait que proposer, la suppression qui laisse un trou, et UN SEUL bouton de validation
 * — « Enregistrer » au pied (`onEtat`). Vrai composant, routes simulées : rien n'est écrit avant la confirmation. ══
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const positions: Position[] = [...[-5, 0, 10, 15, 16, 40, 70].map((r) => ({ r })), { etat: 'date_a_renseigner' }, { etat: 'a_jour' }];
let posts: Record<string, unknown>[]; let container: HTMLDivElement; let root: Root; let etats: (EtatCategories | null)[];
const lecture = () => ({ config: configDeDepart('assurance_locataire'), version: 1, valideLe: 'x', validePar: 'migration 544', disponible: true, origine: configDeDepart('assurance_locataire'),
  versions: [{ version: 1, motif: 'configuration d’origine', valideLe: '03/12/2026 20:27', validePar: 'migration', config: configDeDepart('assurance_locataire') }],
  positions, aujourdhui: '2026-12-03', seuilAJour: 15, echeanceMoisJour: null });
beforeEach(() => {
  posts = []; etats = [];
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return { ok: true, status: 200, json: async () => ({ etat: 'ok', version: 2 }) } as Response; }
    expect(String(u)).toContain('categoriesSuivi=assurance_locataire');
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: lecture() }) } as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); };
const q = (s: string) => container.querySelector(s) as HTMLElement;
const clic = async (s: string) => { await act(async () => { q(s).click(); }); await calmer(); };
const saisir = async (s: string, v: string) => { const el = q(s) as HTMLInputElement; await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }); await calmer(); };
const F = '[data-frise="modifiee"]';
const champs = () => [...container.querySelectorAll(`${F} [data-champ]`)].map((i) => `${i.getAttribute('data-champ')}=${(i as HTMLInputElement).value}`);
const blocs = () => [...container.querySelectorAll(`${F} [data-bloc]`)].map((b) => `${b.getAttribute('data-bloc')}:${b.getAttribute('data-bloc-nombre')}`);
const monter = async () => { await act(async () => { root.render(createElement(CarteCategoriesSuivi, { suivi: 'assurance_locataire', onEtat: (e) => etats.push(e) })); }); await calmer(); };
const dernier = () => etats[etats.length - 1];
const zones = () => [...container.querySelectorAll('[data-probleme]')].map((z) => `${z.getAttribute('data-probleme-sorte')}|${z.querySelector('.cat-zone-texte')?.textContent}`);

describe('🔴🔴 le début et la fin dans chaque bloc ; la frise suit la saisie', () => {
  it('les champs de chaque bloc, « sans limite » aux deux extrémités, le repère « Date anniversaire », les lignes', async () => {
    await monter();
    // 🔴 (Arno, 04/12/2026) dans le sens du temps : « À venir », « Alerte / À faire » (de 15 à 0), le repère, « Dépassé »
    expect(champs()).toEqual(['proche.a_venir=16', 'loin.alerte=15', 'proche.alerte=0', 'proche.depasse=1']);
    expect([...container.querySelectorAll(`${F} [data-sans-limite]`)].map((c) => [c.getAttribute('data-sans-limite'), (c as HTMLInputElement).checked])).toEqual([['a_venir', true], ['depasse', true]]);
    expect(q(`${F} [data-periode="alerte"]`).textContent).toBe('de  à  jours avant la date anniversaire');
    expect(q(`${F} [data-mur]`).textContent).toBe('Date anniversaire');
    expect(blocs()).toEqual(['a_venir:3', 'alerte:3', 'depasse:1']);
    expect(dernier()).toMatchObject({ change: false, erreurs: [] });
  });
  it('taper la fin de « Alerte / À faire » et le début de « À venir » : compteurs à jour, cohérent, Enregistrer actif ; le résumé chiffré', async () => {
    await monter();
    await saisir(`${F} [data-champ="loin.alerte"]`, '29'); await saisir(`${F} [data-champ="proche.a_venir"]`, '30');
    expect(blocs()).toEqual(['a_venir:2', 'alerte:4', 'depasse:1']);
    expect(dernier()).toMatchObject({ change: true, erreurs: [] });
    expect(q('[data-resume]').textContent).toBe('1 ligne passe de « À venir » à « Alerte / À faire »');
    expect(posts).toEqual([]);
    await act(async () => { dernier()!.ouvrirConfirmation(); }); await calmer();
    await clic('[data-confirmer-ok]');
    expect(posts[0]).toMatchObject({ action: 'categories', suivi: 'assurance_locataire', config: { coupures: [0, 30] } });
  });
});

describe('🔴🔴 trous et chevauchements : signalés, Enregistrer grisé ; « Corriger » n’agit qu’au clic', () => {
  it('trou (« À venir » à 20) et chevauchement (« À venir » à 10) : zones hachurées, liste au pied, Enregistrer grisé', async () => {
    await monter();
    await saisir(`${F} [data-champ="proche.a_venir"]`, '20');
    expect(zones()).toEqual(['trou|Trou : de 19 à 16 jours avant la date anniversaire — aucune catégorie (1 ligne sans catégorie)']);
    expect(dernier()?.erreurs.map((e) => e.texte)).toEqual(['Trou : de 19 à 16 jours avant la date anniversaire — aucune catégorie']);
    expect(container.querySelector('[data-resume-indisponible]')).not.toBeNull();
    await saisir(`${F} [data-champ="proche.a_venir"]`, '10');
    expect(zones()).toEqual(['chevauchement|Chevauchement : de 15 à 10 jours avant la date anniversaire dans « Alerte / À faire » et « À venir »']);
    expect(dernier()?.erreurs).toHaveLength(1);
  });
  it('« Corriger » : les propositions avec leur aperçu ; RIEN ne change avant le clic ; appliquée, le trou disparaît', async () => {
    await monter();
    await saisir(`${F} [data-champ="proche.a_venir"]`, '20');
    await clic('[data-corriger="0"]');
    expect([...container.querySelectorAll('[data-propositions="0"] li')].map((l) => l.textContent)).toEqual([
      'Aperçu : « Alerte / À faire » : de 19 à 0 jours avant la date anniversaireÉtendre « Alerte / À faire » jusqu’à 19 jours',
      'Aperçu : « À venir » : de 16 jours ou plus avant la date anniversaireFaire commencer « À venir » à 16 jours']);
    expect(champs()).toContain('loin.alerte=15');
    await clic('[data-appliquer="0.0"]');
    expect(champs()).toContain('loin.alerte=19');
    expect(zones()).toEqual([]);
    expect(dernier()).toMatchObject({ change: true, erreurs: [] });
  });
  it('champ vide, fin avant le début : le champ en rouge avec la raison', async () => {
    await monter();
    await saisir(`${F} [data-champ="loin.alerte"]`, '');
    expect(q(`${F} [data-erreur-champ="loin.alerte"]`).textContent).toBe('« Alerte / À faire » : la fin est à renseigner (ou « sans limite »).');
    await saisir(`${F} [data-champ="proche.alerte"]`, '9'); await saisir(`${F} [data-champ="loin.alerte"]`, '5');
    expect(q(`${F} [data-erreur-champ="loin.alerte"]`).textContent).toBe('« Alerte / À faire » : la fin (5) est avant le début (9).');
    expect(dernier()?.erreurs.length).toBeGreaterThan(0);
  });
});

describe('🔴🔴 les « + » : partout, une nouvelle catégorie aux champs vides', () => {
  it('cinq « + » (début, de part et d’autre de la date anniversaire, entre deux, fin) ; « + » à la fin : nouvelle, sans limite, l’ancienne extrémité à renseigner', async () => {
    await monter();
    expect([...container.querySelectorAll(`${F} [data-plus]`)].map((b) => b.getAttribute('data-plus'))).toEqual(['3.avant', '2.avant', '1.avant', '1.apres', '0.apres']);
    expect(q(`${F} [data-plus="3.avant"]`).getAttribute('title')).toBe('Ajouter une catégorie ici');
    await clic(`${F} [data-plus="3.avant"]`);
    // « À venir » n'a plus de fin : sa période est à renseigner, elle ne compte plus aucune ligne (signalé : trou)
    expect(blocs()).toEqual(['categorie_1:0', 'a_venir:0', 'alerte:3', 'depasse:1']);
    expect(q(`${F} [data-bloc="categorie_1"] [data-marque]`).textContent).toBe('nouvelle');
    expect(champs()).toEqual(['proche.categorie_1=', 'loin.a_venir=', 'proche.a_venir=16', 'loin.alerte=15', 'proche.alerte=0', 'proche.depasse=1']);
    expect(dernier()?.erreurs.map((e) => e.texte)).toEqual(['« À venir » : la fin est à renseigner (ou « sans limite »).', '« Nouvelle catégorie » : le début est à renseigner.',
      'Une catégorie sans nom : le nom est obligatoire.', 'Trou : de 16 jours ou plus avant la date anniversaire — aucune catégorie']);
    await saisir('[data-nom="categorie_1"]', 'Plus tard');
    await saisir(`${F} [data-champ="loin.a_venir"]`, '59'); await saisir(`${F} [data-champ="proche.categorie_1"]`, '60');
    expect(blocs()).toEqual(['categorie_1:1', 'a_venir:2', 'alerte:3', 'depasse:1']);
    expect(dernier()).toMatchObject({ change: true, erreurs: [] });
  });
  it('« + » de part et d’autre de la date anniversaire : la nouvelle catégorie est du bon côté', async () => {
    await monter();
    await clic(`${F} [data-plus="1.apres"]`);
    expect(q(`${F} [data-periode="categorie_1"]`).textContent).toMatch(/^dépassée de/);
    await clic('[data-annuler-categories]');
    await clic(`${F} [data-plus="1.avant"]`);
    expect(q(`${F} [data-periode="categorie_1"]`).textContent).toMatch(/^de .* avant la date anniversaire/);
  });
});

describe('🔴🔴 la suppression laisse un trou ; les catégories d’état ne se suppriment pas ; l’aide', () => {
  it('supprimer « Alerte / À faire » : trou du 0 au 15 jours, Enregistrer grisé ; « Corriger » l’attribue à la voisine nommée', async () => {
    await monter();
    await clic(`${F} [data-bloc="alerte"] .cat-bloc-nom`);
    await clic('[data-supprimer]');
    expect(zones()).toEqual(['trou|Trou : de 15 à 0 jours avant la date anniversaire — aucune catégorie (3 lignes sans catégorie)']);
    expect(dernier()?.erreurs).toHaveLength(1);
    await clic('[data-corriger="0"]');
    expect([...container.querySelectorAll('[data-propositions="0"] button')].map((b) => b.textContent)).toEqual(['Faire commencer « À venir » à 0 jour']);
    await clic('[data-etat="a_jour"]');
    expect(q('[data-cadenas]').textContent).toContain('ne peut pas être supprimée');
    expect(container.querySelector('[data-supprimer]')).toBeNull();
  });
  it('la bulle « i » du titre : le nouveau mode d’emploi ; plus aucun « Ajouter une catégorie dans cette période » ni bloc des limites', async () => {
    await monter();
    await clic('[data-aide="cat-aide-assurance_locataire"]');
    expect(q('[data-bulle="cat-aide-assurance_locataire"]').textContent).toMatch(/^Chaque catégorie a un début et une fin, en jours par rapport à la date anniversaire : tapez-les dans son bloc\. Pour ajouter une catégorie, cliquez sur un « \+ » à l’endroit voulu\./);
    expect(container.textContent).not.toContain('Ajouter une catégorie dans cette période');
    expect(container.querySelector('[data-limites]')).toBeNull();
    expect(container.querySelector('[data-valider-categories]')).toBeNull();
  });
  it('la page du suivi branche la carte sur le pied ; la liste d’erreurs du pied est cliquable', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/location/ParametresSuivis.tsx', 'utf8').replace(/\s+/g, ' ');
    expect(src).toContain('<CarteCategoriesSuivi suivi={cle} onEtat={setEtatCategories}');
    expect(readFileSync('app/(admin)/admin/(protected)/location/ParametresLocation.tsx', 'utf8')).toContain('data-pied-erreur={i}');
  });
});

describe('🔴 (Arno, 03/12/2026, retouches) enregistrée en haut, brouillon dessous ; la frise tient dans la largeur ; les chiffres centrés', () => {
  it('🔴 (Arno, 04/12/2026) les repères sous la frise dans le sens du temps, et la flèche « le temps passe → »', async () => {
    await monter();
    expect([...container.querySelectorAll('[data-frise="modifiee"] .cat-legende-axe span')].map((x) => x.textContent)).toEqual(['← date encore loin', 'Date anniversaire (limite fixe)', 'date anniversaire dépassée →']);
    expect(container.querySelector('[data-frise="modifiee"] [data-fleche-temps]')?.textContent).toBe('le temps passe →');
  });
  it('l’ordre des frises, le repère dans chaque frise entre ses deux moitiés', async () => {
    await monter();
    expect([...container.querySelectorAll('[data-frise]')].map((f) => [f.getAttribute('data-frise'), f.querySelector('.cat-frise-titre')?.textContent])).toEqual([
      ['actuelle', 'La configuration enregistrée'], ['modifiee', 'Votre brouillon (identique — tapez le début et la fin dans chaque bloc)']]);
    for (const f of container.querySelectorAll('[data-frise]')) {
      expect([...f.querySelector('.cat-axe')!.children].map((x) => x.getAttribute('data-moitie') ?? (x.hasAttribute('data-mur') ? 'repère' : null))).toEqual(['avant', 'repère', 'apres']);
    }
    expect([...container.querySelectorAll('[data-frise="modifiee"] [data-moitie="apres"] [data-bloc]')].map((b) => b.getAttribute('data-bloc'))).toEqual(['depasse']);
    expect([...container.querySelectorAll('[data-frise="modifiee"] [data-moitie="avant"] [data-bloc]')].map((b) => b.getAttribute('data-bloc'))).toEqual(['a_venir', 'alerte']);
  });
  it('🔴 (03/12/2026) le défilement horizontal revenu (barre visible, flèches aux bords), les deux champs côte à côte sur une ligne, chiffres centrés', async () => {
    const { CSS_CATEGORIES } = await import('./CategoriesSuivi');
    expect(CSS_CATEGORIES).toContain('.cat-defile{overflow-x:auto;');
    expect(CSS_CATEGORIES).toContain('.cat-defile::-webkit-scrollbar{height:10px}');
    expect(CSS_CATEGORIES).toContain('.cat-paire{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}');
    expect(CSS_CATEGORIES).toContain('.cat-bloc{flex:0 0 auto;width:220px;');
    expect(CSS_CATEGORIES).toContain('.cat-champ-jours .cat-jours{width:3.4rem !important;min-height:32px !important;padding:0 4px !important;text-align:center}');
    await monter();
    // « du [0] au [15] » : les deux champs dans le même groupe insécable
    expect([...q('[data-frise="modifiee"] [data-paire="alerte"]').querySelectorAll('[data-champ]')].map((i) => i.getAttribute('data-champ'))).toEqual(['loin.alerte', 'proche.alerte']);
    expect([...container.querySelectorAll('[data-defile]')].map((d) => d.getAttribute('data-defile'))).toEqual(['actuelle', 'modifiee']);
  });
});

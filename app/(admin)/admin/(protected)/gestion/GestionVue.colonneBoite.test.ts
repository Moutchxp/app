// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement, Fragment } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/gestion', useRouter: () => ({ push: () => {} }) }));

import { Sidebar, ATTR_MOBILE, ATTR_PLEIN_ECRAN, ID_EMPLACEMENT_MODE } from '../Sidebar';
import { GestionVue } from './GestionVue';
import { permsToutes } from '../../../../lib/admin/session';
import { colonneSuivante, ecrireEtatUrl, ETAT_DEFAUT, lireEtatUrl, memeEtat } from '../../../../lib/gestion/ecranUrl';

/**
 * ══ 🔴🔴 (Arno, 02/12/2026, 01h16) « NE PAS CHANGER LE MENU DE LA COLONNE DE GAUCHE QUAND JE CLIQUE SUR L'UN DES BOUTONS, IDEM POUR TOUS LES BOUTONS » ══
 * En venant de la boîte mail en plein écran, CHAQUE entrée de sa colonne ouvre sa page à droite et laisse la MÊME colonne à gauche (entrée active mise en
 * évidence, pastilles) ; la boîte se retrouve depuis cette colonne ; « Précédent », le rechargement et le retour depuis la fiche du bien (`?retour=`,
 * l'adresse de départ) la gardent ; hors plein écran, rien ne change. La barre ET l'écran montés ensemble, comme la coquille de l'admin.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ECRAN = {
  file: [], filsTotal: 0, fenetreJours: 30, filsTropAnciens: 0, sansSuite: [], sansSuiteTotal: 0,
  evenements: [], evenementsTotal: 0, evenementsOuverts: 0, messagesCaptures: 10, messagesExclus: 0, derniereReleveLe: '2026-12-02T00:00:00Z',
};
const COMPTES = { lisibles: 10, automatiques: 2, envoyes: 3 };
const SUIVI_VIDE = { aujourdhui: '2026-12-02', lignes: [], disponible: true, realisationDisponible: true, pastille: 0, depasse: 0 };

let container: HTMLDivElement;
let root: Root;
let ecrits: string[];
beforeEach(() => {
  document.documentElement.removeAttribute(ATTR_PLEIN_ECRAN);
  document.documentElement.removeAttribute(ATTR_MOBILE);
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  ecrits = [];
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if ((init?.method ?? 'GET') !== 'GET') ecrits.push(u);
    const rep = (j: unknown) => ({ ok: true, json: async () => j }) as unknown as Response;
    if (u.includes('/boite/comptes')) return rep(COMPTES);
    if (u.includes('/boite')) return rep({ lignes: [], suivant: null, total: null, comptes: COMPTES });
    if (/suivi(Entretiens|AssuranceLocataire|AssurancePno|TaxeFonciere)=1/.test(u)) return rep({ etat: 'ok', data: SUIVI_VIDE });
    if (/pastille(Entretiens|AssuranceLocataire|AssurancePno|TaxeFonciere)=1/.test(u)) return rep({ etat: 'ok', data: { pastille: 0, depasse: 0 } });
    if (u.includes('vingtPourcent=1')) return rep({ etat: 'ok', data: { aujourdhui: '2026-12-02', lignes: [], manquantes: [], faites: [] } });
    if (u.includes('/coproprietes/liste')) return rep({ etat: 'ok', data: { lignes: [] } });
    if (u.includes('/coproprietes/officielles')) return rep({ etat: 'ok', data: { lignes: {} } });
    if (u.includes('/coproprietes/regroupement')) return rep({ etat: 'ok', data: { groupes: [] } });
    if (u.includes('/syndics')) return rep({ syndics: [] });
    if (u.includes('/empreinte')) return rep({ messageMax: 1 });
    if (u.includes('/session')) return rep({ ok: true });
    return rep(ECRAN);
  }) as unknown as typeof fetch;
});
afterEach(() => {
  act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks();
  document.documentElement.removeAttribute(ATTR_PLEIN_ECRAN);
});

const calmer = async () => { await act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); }); };
const monter = async (adresse: string) => {
  window.history.replaceState(null, '', `/admin/gestion${adresse}`);
  await act(async () => {
    root.render(createElement(Fragment, null, createElement(Sidebar, { role: 'administrateur', perms: permsToutes() }), createElement(GestionVue)));
  });
  await calmer();
};
const emplacement = () => document.getElementById(ID_EMPLACEMENT_MODE) as HTMLElement;
const entrees = () => [...emplacement().querySelectorAll('.cm-entree')] as HTMLElement[];
const entree = (libelle: string) => entrees().find((b) => (b.querySelector('.cm-texte')?.textContent ?? '').trim() === libelle);
const cliquer = async (b: HTMLElement | undefined) => { expect(b).toBeDefined(); await act(async () => { (b?.querySelector('button.cm-nom-bouton') as HTMLElement ?? b)?.click(); }); await calmer(); };
const plein = () => document.documentElement.getAttribute(ATTR_PLEIN_ECRAN);

/** Les entrées-raccourcis de la colonne et l'écran qu'elles ouvrent (l'ordre de la colonne). */
const RACCOURCIS = [
  ['Événements', 'evenements'], ['RDV / Tâches', 'taches'], ['Préavis', 'preavis'], ['20 % à restituer', 'vingt_pourcent'], ['Entretiens', 'entretiens'],
  ['Assurance locataire', 'assurance_locataire'], ['Assurance PNO', 'assurance_pno'], ['Taxe foncière', 'taxe_fonciere'],
  ['Syndics', 'syndics'], ['Copropriétés', 'coproprietes'], ['Adresses à vérifier', 'adresses_a_verifier'], ['Annuaire', 'annuaire'],
] as const;

describe('🔴🔴 depuis la boîte en plein écran, CHAQUE entrée de la colonne garde la MÊME colonne à gauche', () => {
  it('la colonne de départ porte bien toutes ces entrées (aucune retirée, ni déplacée)', async () => {
    await monter('?ecran=boite');
    expect(plein()).toBe('1');
    const libelles = entrees().map((b) => (b.querySelector('.cm-texte')?.textContent ?? '').trim());
    const presents = RACCOURCIS.map(([l]) => l).filter((l) => libelles.includes(l));
    expect(presents).toEqual(RACCOURCIS.map(([l]) => l));
  });
  it.each(RACCOURCIS)('« %s » : sa page à droite, la colonne reste (plein écran, mêmes entrées), son entrée active, l’adresse la garde', async (libelle, ecran) => {
    await monter('?ecran=boite');
    const avant = entrees().map((b) => (b.querySelector('.cm-texte')?.textContent ?? '').trim());
    await cliquer(entree(libelle));
    const ici = lireEtatUrl(window.location.search);
    expect(ici.ecran).toBe(ecran);
    expect(ici.col).toBe('boite');
    expect(plein()).toBe('1');                                        // la barre ne repasse PAS aux tuiles
    expect(entrees().map((b) => (b.querySelector('.cm-texte')?.textContent ?? '').trim())).toEqual(avant);
    const e = entree(libelle)!;
    expect(e.className).toContain('cm-entree--active');
    expect(e.getAttribute('aria-current')).toBe('page');
    expect(entrees().filter((b) => b.className.includes('cm-entree--active')).length).toBe(1);   // « Réception » n'est plus l'endroit où l'on est
    expect(container.querySelector(`[data-pe-ecran="${ecran}"]`)).not.toBeNull();               // la page à droite, à la place de la liste
    expect(ecrits).toEqual([]);
  });
  it('d’une entrée à l’autre : toujours la même colonne ; une étiquette ramène à la boîte (sans la marque)', async () => {
    await monter('?ecran=boite');
    await cliquer(entree('Assurance PNO'));
    await cliquer(entree('Syndics'));
    expect(lireEtatUrl(window.location.search)).toMatchObject({ ecran: 'syndics', col: 'boite' });
    expect(entree('Syndics')!.className).toContain('cm-entree--active');
    expect(entree('Assurance PNO')!.className).not.toContain('cm-entree--active');
    await cliquer(entree('Réception'));
    expect(lireEtatUrl(window.location.search)).toMatchObject({ ecran: 'boite', col: null });
    expect(window.location.search).not.toContain('col=');
    expect(plein()).toBe('1');
    expect(container.querySelector('[data-pe-ecran]')).toBeNull();
  });
  it('le rechargement et le retour depuis la fiche du bien (l’adresse de départ, `?retour=`) gardent la colonne', async () => {
    await monter('?ecran=assurance_pno&col=boite');
    expect(plein()).toBe('1');
    expect(entree('Assurance PNO')!.className).toContain('cm-entree--active');
    expect(container.querySelector('[data-pe-ecran="assurance_pno"]')).not.toBeNull();
  });
  it('« Précédent » : l’adresse d’avant est relue (popstate), la colonne de la boîte est là avec son étiquette', async () => {
    await monter('?ecran=boite');
    await cliquer(entree('Entretiens'));
    await act(async () => {
      window.history.replaceState(null, '', '/admin/gestion?ecran=boite');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await calmer();
    expect(plein()).toBe('1');
    expect(container.querySelector('[data-pe-ecran]')).toBeNull();
    expect(entree('Entretiens')!.className).not.toContain('cm-entree--active');
  });
  it('Événements ouverts depuis la colonne : une SEULE colonne (celle de la boîte), le titre et son compteur en tête de l’écran', async () => {
    await monter('?ecran=boite');
    await cliquer(entree('Événements'));
    expect(emplacement().querySelectorAll('nav.cm').length).toBe(1);
    expect(container.querySelector('[data-ev-titre-colonne]')?.textContent).toContain('Événements');
  });
});

describe('🔴 hors plein écran, rien ne change', () => {
  it.each(['syndics', 'assurance_pno', 'evenements'])('« %s » ouvert sans la marque : aucune colonne de la boîte', async (e) => {
    await monter(`?ecran=${e}`);
    expect(container.querySelector('[data-pe-ecran]')).toBeNull();
    if (e !== 'evenements') expect(plein()).toBeNull();
  });
  it('la marque n’a aucun effet sur la boîte ni sur l’écran partagé (jamais écrite, jamais lue)', () => {
    expect(lireEtatUrl('?ecran=partage&col=boite').col).toBeNull();
    expect(lireEtatUrl('?col=boite').col).toBeNull();
    expect(ecrireEtatUrl({ ...ETAT_DEFAUT, col: 'boite' })).toBe('');
    expect(ecrireEtatUrl({ ...ETAT_DEFAUT, ecran: 'partage', col: 'boite' })).toBe('?ecran=partage');
    expect(ecrireEtatUrl({ ...ETAT_DEFAUT, ecran: 'assurance_pno' as never, col: 'boite' })).toBe('?ecran=assurance_pno&col=boite');
  });
});

describe('🔴 la règle pure : la colonne suit le parcours', () => {
  const e = (ecran: string, col: 'boite' | null = null) => ({ ...ETAT_DEFAUT, ecran: ecran as never, col });
  it('demandée par une entrée ; gardée d’un écran à l’autre ; retirée par la boîte ou l’écran partagé ; absente hors plein écran', () => {
    expect(colonneSuivante(e('boite'), e('syndics', 'boite'))).toBe('boite');
    expect(colonneSuivante(e('syndics', 'boite'), e('annuaire'))).toBe('boite');
    expect(colonneSuivante(e('syndics', 'boite'), e('boite'))).toBeNull();
    expect(colonneSuivante(e('syndics', 'boite'), e('partage'))).toBeNull();
    expect(colonneSuivante(e('partage'), e('syndics'))).toBeNull();
    expect(colonneSuivante(null, e('syndics'))).toBeNull();
  });
  it('avec ou sans la colonne, ce n’est pas le même endroit (« Précédent » a une entrée à rendre)', () => {
    expect(memeEtat(e('syndics'), e('syndics', 'boite'))).toBe(false);
    expect(memeEtat(e('syndics', 'boite'), e('syndics', 'boite'))).toBe(true);
  });
});

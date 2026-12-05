// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BoutonComplements } from './BoutonComplements';
import { BoutonEntretiens, BoutonSuivi } from './Entretiens';
import { BoutonVingtPourcent } from './BoutonVingtPourcent';
import { CommentairesProprietaire } from './ComplementsProprietaireFiche';
import { annoncerModulesModifies } from './InterrupteurModule';

/**
 * 🔴🔴 Arno (05/12/2026) — la ligne de raccourcis de l'accueil Location : un raccourci ne s'affiche que si son suivi a au moins une ligne à
 * traiter, avec ce nombre en pastille ; « Compléments propriétaires » rejoint la ligne. Et le commentaire du propriétaire : badge posé par le code.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
let container: HTMLDivElement; let root: Root;
let reponses: Record<string, unknown>;
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  // 🔴 (Arno, 05/12/2026) les interrupteurs des suivis : tous « Actif » par défaut ici
  reponses = { 'suivis/modules': modules({}) };
  annoncerModulesModifies();
  global.fetch = vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    for (const [motif, d] of Object.entries(reponses)) if (u.includes(motif)) return ok(d);
    return ok(null);
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const modules = (inactifs: Record<string, boolean>) => ({ disponible: true, peutModifier: false, modules: Object.fromEntries(
  ['vingt_pourcent', 'entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere'].map((m) => [m, { actif: inactifs[m] !== true, journal: [] }])) });
const rendre = async (el: React.ReactElement) => { await act(async () => { root.render(el); }); for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };

describe('« Compléments propriétaires » dans la ligne de raccourcis', () => {
  it('rien à traiter : AUCUN raccourci', async () => {
    reponses['complement?pastille=1'] = { aTraiter: 0 };
    await rendre(createElement(BoutonComplements));
    expect(container.querySelector('[data-bouton-complements]')).toBeNull();
  });
  it('🔴 (05/12/2026) rien de NOUVEAU, 3 à traiter : pastille GRISE « 3 », le suivi', async () => {
    reponses['complement?pastille=1'] = { aTraiter: 3, nouvelles: 0 };
    await rendre(createElement(BoutonComplements));
    const a = container.querySelector('[data-bouton-complements]') as HTMLAnchorElement;
    expect(a.getAttribute('href')).toBe('/admin/location/complements');
    expect(a.className).toContain('bvp');
    const p = a.querySelector('[data-pastille-complements]') as HTMLElement;
    expect([p.textContent, p.dataset.pastilleTon, p.className.includes('bvp-pastille--grise')]).toEqual(['3', 'gris', true]);
    expect(a.getAttribute('aria-label')).toBe('Compléments propriétaires — 3 demandes à traiter : en attente, retour partiel ou information à valider');
  });
  it('🔴 (05/12/2026) 2 NOUVELLES réponses : pastille ROUGE « 2 », le clic mène droit à la première (?nouvelle=1)', async () => {
    reponses['complement?pastille=1'] = { aTraiter: 5, nouvelles: 2 };
    await rendre(createElement(BoutonComplements));
    const a = container.querySelector('[data-bouton-complements]') as HTMLAnchorElement;
    expect(a.getAttribute('href')).toBe('/admin/location/complements?nouvelle=1');
    const p = a.querySelector('[data-pastille-complements]') as HTMLElement;
    expect([p.textContent, p.dataset.pastilleTon, p.className.includes('bvp-pastille--grise')]).toEqual(['2', 'rouge', false]);
    expect(a.getAttribute('aria-label')).toBe('Compléments propriétaires — 2 nouvelles réponses du propriétaire, pas encore ouvertes');
    // 🔴 (05/12/2026) le style commun des raccourcis voyage avec le bouton (le « 20 % », inactif et donc absent, ne le porte plus pour lui)
    expect(a.querySelector('style')?.textContent).toContain('.bvp{position:relative');
  });
});

describe('les suivis existants : seulement s’ils ont une ligne à traiter (accueil Location)', () => {
  it('Taxe foncière : pastille 0 → masqué ; 2 → affiché avec 2 ; sans l’option (ailleurs) : affiché comme avant', async () => {
    reponses['pastilleTaxeFonciere=1'] = { pastille: 0, depasse: 0 };
    await rendre(createElement(BoutonSuivi, { suivi: 'taxe_fonciere', seulementActif: true }));
    expect(container.querySelector('[data-bouton-suivi]')).toBeNull();
    await rendre(createElement(BoutonSuivi, { suivi: 'taxe_fonciere' }));
    expect(container.querySelector('[data-bouton-suivi]')).not.toBeNull();
    reponses['pastilleTaxeFonciere=1'] = { pastille: 2, depasse: 0 };
    act(() => { root.unmount(); }); root = createRoot(container);
    await rendre(createElement(BoutonSuivi, { suivi: 'taxe_fonciere', seulementActif: true }));
    expect(container.querySelector('[data-pastille-suivi]')?.textContent).toBe('2');
  });
  it('Entretiens : 0 → masqué ; 4 → pastille 4', async () => {
    reponses['pastilleEntretiens=1'] = { pastille: 0, depasse: 0 };
    await rendre(createElement(BoutonEntretiens as (p: { seulementActif?: boolean }) => React.ReactElement | null, { seulementActif: true }));
    expect(container.querySelector('[data-bouton-entretiens]')).toBeNull();
    reponses['pastilleEntretiens=1'] = { pastille: 4, depasse: 1 };
    act(() => { root.unmount(); }); root = createRoot(container);
    await rendre(createElement(BoutonEntretiens as (p: { seulementActif?: boolean }) => React.ReactElement | null, { seulementActif: true }));
    expect(container.querySelector('[data-pastille-entretiens]')?.textContent).toBe('4');
  });
  it('20 % à restituer : rien en retard, en urgence, sans date ni à préparer → masqué ; sinon affiché', async () => {
    const lecture = (aPreparer: boolean) => ({ lignes: [], aPreparer: aPreparer ? [{}] : [] });
    reponses['vingtPourcent=1'] = lecture(false);
    await rendre(createElement(BoutonVingtPourcent as (p: { seulementActif?: boolean }) => React.ReactElement | null, { seulementActif: true }));
    expect(container.querySelector('[data-bouton-vingt-pourcent]')).toBeNull();
  });
});

describe('🔴🔴 (Arno, 05/12/2026) un suivi « Inactif » n’apparaît JAMAIS dans la ligne de raccourcis, même avec des lignes à traiter', () => {
  it('20 % à restituer inactif : absent de la ligne de raccourcis ; ailleurs (« Outils de suivi ») : inchangé, pastille grise à croix', async () => {
    reponses['vingtPourcent=1'] = { lignes: [], aPreparer: [] };
    reponses['suivis/modules'] = modules({ vingt_pourcent: true });
    annoncerModulesModifies();
    await rendre(createElement(BoutonVingtPourcent as (p: { seulementActif?: boolean }) => React.ReactElement | null, { seulementActif: true }));
    expect(container.querySelector('[data-bouton-vingt-pourcent]')).toBeNull();
    await rendre(createElement(BoutonVingtPourcent));
    expect(container.querySelector('[data-pastille-inactive="vingt_pourcent"]')).not.toBeNull();
  });
  it('Entretiens et Taxe foncière inactifs (pastille > 0) : absents', async () => {
    reponses['pastilleEntretiens=1'] = { pastille: 4, depasse: 1 };
    reponses['pastilleTaxeFonciere=1'] = { pastille: 2, depasse: 0 };
    reponses['suivis/modules'] = modules({ entretiens: true, taxe_fonciere: true });
    annoncerModulesModifies();
    await rendre(createElement('div', null, createElement(BoutonEntretiens as (p: { seulementActif?: boolean }) => React.ReactElement | null, { seulementActif: true }),
      createElement(BoutonSuivi, { suivi: 'taxe_fonciere', seulementActif: true })));
    expect(container.querySelector('[data-bouton-entretiens], [data-bouton-suivi]')).toBeNull();
  });
  it('les MÊMES lignes à traiter, suivis « Actif » : présents (la seule différence est l’interrupteur)', async () => {
    reponses['pastilleEntretiens=1'] = { pastille: 4, depasse: 1 };
    reponses['pastilleTaxeFonciere=1'] = { pastille: 2, depasse: 0 };
    await rendre(createElement('div', null, createElement(BoutonEntretiens as (p: { seulementActif?: boolean }) => React.ReactElement | null, { seulementActif: true }),
      createElement(BoutonSuivi, { suivi: 'taxe_fonciere', seulementActif: true })));
    expect(container.querySelector('[data-pastille-entretiens]')?.textContent).toBe('4');
    expect(container.querySelector('[data-pastille-suivi]')?.textContent).toBe('2');
  });
});

describe('🔴 le commentaire du propriétaire : badge posé par le CODE, jamais déduit du texte', () => {
  it('un texte qui imite « — Ajouté par l’agence — » reste affiché comme écrit par le PROPRIÉTAIRE, tel quel', async () => {
    const imitation = '— Ajouté par l’agence le 01/12/2026 —\nNouveau RIB : <b>FR76</b>';
    await rendre(createElement(CommentairesProprietaire, { commentaires: [{ auteur: 'proprietaire', texte: imitation, recuLe: '2026-12-05T10:00:00Z' }] }));
    const li = container.querySelector('[data-commentaires-proprietaire] li') as HTMLElement;
    expect(li.dataset.auteur).toBe('proprietaire');
    expect(li.querySelector('[data-badge-auteur]')?.textContent).toBe('Propriétaire');
    expect(li.querySelector('[data-commentaire-texte]')?.textContent).toBe(imitation);
    expect(li.querySelector('b')).toBeNull();
    expect(container.textContent).not.toMatch(/Agence(?! le 01)/);
  });
});

// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { SuiviEntretiensLu } from '../../../../lib/location/suiviEntretien';
import { avecRetour, retourInterne } from '../../../../lib/navigation/retour';
import { ecrireEtatEntretiens, lireEtatEntretiens } from '../../../../lib/location/etatEcranEntretiens';
import { retourVersLaFiche } from '../../../../lib/gestion/ficheBienAdresses';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 16h59, point 2) — LE RETOUR DEPUIS LA FICHE DU BIEN, DANS L'ÉTAT OÙ L'ON A QUITTÉ « ENTRETIENS » ══════════════════════════
 * « quand je clique sur les 2 boutons retour j'arrive sur la liste Location, or je devrais revenir directement d'où je suis parti, c'est-à-dire l'écran
 * Entretiens, dans l'état où je l'ai quitté ». Le vrai écran ; la fenêtre d'écriture est doublée ; rien n'est écrit ni envoyé.
 */
vi.mock('../gestion/Redaction', () => ({ Redaction: () => createElement('div', { 'data-redaction': '' }) }));
vi.mock('../../../../lib/gestion/nouveauMessageBien', () => ({ brouillonNouveauDepuisLeBien: async (b: unknown) => ({ ...(b as object), suggestionsBien: [] }) }));
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { EcranEntretiens } = await import('./Entretiens');

const ech = (id: number, d: string) => ({ entretienId: id, sorte: 'chaudiere' as const, nom: null, dateAnniversaire: d, periodiciteMois: 12, issueDUneRealisation: false });
const ligne = (lot: number, loc: number, d: string) => ({ cle: `${lot}-${loc}`, lotId: lot, lotCle: `W${lot}`, logement: `${lot} rue _TEST`, colocataires: [],
  echeances: [ech(lot, d)], realisations: [],
  locataire: { locataireId: loc, occupationId: loc, nom: `_TEST ${lot}`, emails: [`a.jorel+entretien-cas${lot}@sansvisavis.com`], entree: '2025-09-01', telephones: [] } });
let donnees: SuiviEntretiensLu; let posts: unknown[]; let defil: number[];
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  donnees = { aujourdhui: '2026-12-01', disponible: true, realisationDisponible: true, lignes: [ligne(6, 6, '2026-11-15'), ligne(7, 7, '2026-11-20'), ligne(8, 8, '2027-09-01')] };
  posts = []; defil = [];
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(init.body); return { ok: true, status: 200, json: async () => ({ etat: 'ok' }) } as unknown as Response; }
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: String(u).includes('pastille') ? { pastille: 1 } : donnees }) } as unknown as Response;
  }) as unknown as typeof fetch;
  window.scrollTo = ((_x: number, y: number) => { defil.push(y); }) as typeof window.scrollTo;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/'); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); };
const monter = async () => { await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/location' })); }); await calmer(); };
const q = (s: string) => container.querySelector(s) as HTMLElement;
const categorie = async (k: string) => { await act(async () => { const d = q(`[data-ent-categorie="${k}"] details`) as HTMLDetailsElement; d.open = true; d.dispatchEvent(new Event('toggle')); }); };
const photo = () => ({
  categories: [...container.querySelectorAll('[data-ent-categorie] details')].filter((d) => (d as HTMLDetailsElement).open).map((d) => d.closest('[data-ent-categorie]')!.getAttribute('data-ent-categorie')),
  lignes: [...container.querySelectorAll('[data-ent-ligne][data-vgp-ouvert="1"]')].map((l) => l.getAttribute('data-ent-ligne')),
  blocs: [...container.querySelectorAll('[data-ent-bloc][data-ent-bloc-ouvert="1"]')].map((b) => `${b.closest('[data-ent-blocs]')!.getAttribute('data-ent-blocs')}:${b.getAttribute('data-ent-bloc')}`),
  recherche: (q('[data-ent-recherche]') as HTMLInputElement).value,
});

describe('🔴🔴 le paramètre `retour` : un chemin interne /admin/… seulement', () => {
  it('retenu : /admin/… ; IGNORÉ : adresse complète, //hôte, barre oblique inverse, javascript:, autre chemin, caractère de contrôle', () => {
    expect(retourInterne('/admin/location/entretiens?entCats=depasse')).toBe('/admin/location/entretiens?entCats=depasse');
    for (const v of ['https://exemple.test/admin/x', '//exemple.test/admin', '/\\exemple.test', 'javascript:alert(1)', '/autre', '/admin/\u0000x', '', null, undefined, `/admin/${'x'.repeat(2100)}`])
      expect(retourInterne(v as string), String(v)).toBeNull();
    expect(avecRetour('/admin/location/bien/7', 'https://exemple.test/admin')).toBe('/admin/location/bien/7');
    expect(avecRetour('/admin/location/bien/7', '/admin/gestion?ecran=entretiens&entQ=a b'))
      .toBe('/admin/location/bien/7?retour=%2Fadmin%2Fgestion%3Fecran%3Dentretiens%26entQ%3Da%2520b');
  });
  it('« Modifier le bien » : son retour (← Retour, Annuler, après l’enregistrement) est la fiche, qui garde le lien de retour ; sans retour : comme avant', () => {
    expect(retourVersLaFiche(7, true, '/admin/location/entretiens')).toEqual({ href: '/admin/location/bien/7?retour=%2Fadmin%2Flocation%2Fentretiens', mot: 'Fiche du bien' });
    expect(retourVersLaFiche(7, true)).toEqual({ href: '/admin/location/bien/7', mot: 'Fiche du bien' });
    expect(retourVersLaFiche(7, true, 'https://exemple.test/')).toEqual({ href: '/admin/location/bien/7', mot: 'Fiche du bien' });
    const m = readFileSync('app/(admin)/admin/(protected)/gestion/ModifierFicheBien.tsx', 'utf8');
    expect(m).toContain('router.push(retour.href)'); // « Annuler », « ← Retour » de l'en-tête et la fin de l'enregistrement
    expect(m).toContain('onEnregistre: () => { annoncerBienModifie(lotId); if (modale !== undefined) modale.onEnregistre(); else revenir(); }');
  });
  it('la fiche : ses DEUX retours vont à l’adresse de départ ; sans paramètre : « ← Location » comme avant', () => {
    const f = readFileSync('app/(admin)/admin/(protected)/gestion/FicheCommune.tsx', 'utf8');
    expect(f).toContain('<LienRetour href={retour} direct data-fiche-retour-depart="" />');
    expect(f).toContain("if (retour !== undefined) { router.push(retour); return; }");
    expect(f).toContain('<LienRetour href="/admin/location" mot="Location" />');
    const p = readFileSync('app/(admin)/admin/(protected)/location/bien/[id]/page.tsx', 'utf8');
    expect(p).toContain('const retour = retourInterne((await searchParams).retour);');
    expect(readFileSync('app/(admin)/admin/(protected)/location/bien/[id]/modifier/page.tsx', 'utf8')).toContain('retourVersLaFiche(id, true, retour)');
  });
});

describe('🔴🔴 l’aller-retour Entretiens → fiche → Modifier → Annuler / Enregistrer → fiche → Retour', () => {
  it('l’état rétabli est IDENTIQUE : catégories, lignes, blocs, recherche ; et le défilement', async () => {
    window.history.replaceState(null, '', '/admin/location/entretiens');
    await monter();
    await categorie('depasse');
    await act(async () => { (q('[data-ent-ligne="7-7"] [data-vgp-deplier]') as HTMLButtonElement).click(); });
    await act(async () => { (q('[data-ent-ligne="7-7"] [data-ent-bloc="relances"]') as HTMLButtonElement).click(); });
    await act(async () => { (q('[data-ent-ligne="7-7"] [data-ent-bloc="realises"]') as HTMLButtonElement).click(); });
    const avant = photo();
    expect(avant).toEqual({ categories: ['depasse'], lignes: ['7-7'], blocs: ['7-7:relances', '7-7:realises'], recherche: '' });
    // l'adresse suit l'état (le bouton « précédent » du navigateur y ramène)
    expect(window.location.search).toBe('?entCats=depasse&entLignes=7-7&entBlocs=7-7%3Arelances.realises');
    // « Fiche du bien » : l'adresse de départ, avec le défilement
    Object.defineProperty(window, 'scrollY', { value: 640, configurable: true });
    const a = q('[data-ent-fiche="7"]') as HTMLAnchorElement;
    a.addEventListener('click', (e) => e.preventDefault(), { once: true });
    await act(async () => { a.click(); });
    const fiche = new URL(a.href);
    expect(fiche.pathname).toBe('/admin/location/bien/7');
    const R = retourInterne(fiche.searchParams.get('retour'))!;
    expect(R).toBe('/admin/location/entretiens?entCats=depasse&entLignes=7-7&entBlocs=7-7%3Arelances.realises&entDefil=640');
    expect(window.location.search).toContain('entDefil=640'); // noté dans l'historique aussi
    // la fiche → « Modifier » (le lien porte le retour) → « Annuler » ou l'enregistrement : la fiche, avec le même retour
    const modifier = avecRetour('/admin/location/bien/7/modifier', R);
    const versLaFiche = retourVersLaFiche(7, true, retourInterne(new URL(modifier, 'http://x').searchParams.get('retour'))).href;
    expect(retourInterne(new URL(versLaFiche, 'http://x').searchParams.get('retour'))).toBe(R);
    // la fiche → « ← Retour » : R ; l'écran se remonte dans le même état
    act(() => { root.unmount(); }); root = createRoot(container);
    window.history.replaceState(null, '', R);
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 5000, configurable: true }); // une page assez haute (jsdom n'en calcule pas)
    await monter(); await calmer();
    await act(async () => { await new Promise((r) => setTimeout(r, 150)); });
    expect(photo()).toEqual(avant);
    expect(defil).toContain(640);
    expect(posts).toEqual([]);
  });
  it('la recherche aussi : écrite dans l’adresse, rendue au retour', async () => {
    window.history.replaceState(null, '', `/admin/gestion?ecran=entretiens${ecrireEtatEntretiens('', { ...lireEtatEntretiens(''), recherche: '_TEST 8' }).replace('?', '&')}`);
    await monter();
    expect((q('[data-ent-recherche]') as HTMLInputElement).value).toBe('_TEST 8');
    expect(container.querySelectorAll('[data-ent-ligne]').length).toBe(1);
    expect(new URLSearchParams(window.location.search).get('entQ')).toBe('_TEST 8');
  });
  it('lu STRICTEMENT : une ligne ou un bloc inconnus, une catégorie mal formée sont ignorés ; 🔴 (03/12/2026) une catégorie bien formée est gardée (une catégorie ajoutée par Arno, ou supprimée : l’écran la mène à celle qui a reçu ses lignes, ou l’ignore)', () => {
    const e = lireEtatEntretiens('?entCats=depasse,categorie_1,<x>,Pirate&entLignes=7-7,<x>&entBlocs=7-7:relances.pirate;zz:echanges&entDefil=-4');
    expect([[...e.categories], [...e.lignes], [...e.blocs].map(([k, v]) => [k, [...v]]), e.defilement]).toEqual([['depasse', 'categorie_1'], ['7-7'], [['7-7', ['relances']]], null]);
  });
});

describe('🔴 le « ← Retour » direct (`?retour=`) passe AVANT l’origine de l’onglet', () => {
  it('une origine notée existe : le lien direct ne la suit pas, il va à son adresse ; sans `direct` : l’origine, comme avant', async () => {
    const { LienRetour, naviguerRetour, noterDepart } = await import('../_composants/NavigationRetour');
    const vers: string[] = []; naviguerRetour.vers = (u) => { vers.push(u); };
    window.history.replaceState(null, '', '/admin/location'); noterDepart('/admin/location/bien/7');
    window.history.replaceState(null, '', '/admin/location/bien/7');
    await act(async () => { root.render(createElement('div', null, createElement(LienRetour, { href: '/admin/location/entretiens?entCats=depasse', direct: true, 'data-t': 'd' }),
      createElement(LienRetour, { href: '/admin/location', mot: 'Location', 'data-t': 'o' }))); }); await calmer();
    const d = q('[data-t="d"]') as HTMLAnchorElement;
    expect(d.textContent).toBe('← Retour');
    expect(d.getAttribute('href')).toBe('/admin/location/entretiens?entCats=depasse');
    let empeche = true; d.addEventListener('click', (e) => { empeche = e.defaultPrevented; e.preventDefault(); }, { once: true });
    await act(async () => { d.click(); });
    expect([empeche, vers]).toEqual([false, []]); // le navigateur suit l'adresse de départ
    await act(async () => { (q('[data-t="o"]') as HTMLAnchorElement).click(); });
    expect(vers).toEqual(['/admin/location']); // l'origine de l'onglet, comme avant
  });
});

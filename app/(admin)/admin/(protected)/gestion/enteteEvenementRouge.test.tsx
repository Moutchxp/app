// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { EvenementsDuBien } from './EvenementsDuBien';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) L'EN-TÊTE DE CHAQUE ÉVÉNEMENT EN TRAME ROUGE, TEXTES BLANCS — POINT 5 ═══════════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « [En-tête de l'événement : titre + ligne GES…] je veux que ce bloc soit en trame rouge
 * (rouge plein, comme les boutons) avec les textes en blanc. »
 *
 * Le VRAI bloc « Événements », routes simulées (rien n'est écrit, tout est « _TEST »). jsdom ne calcule pas une feuille :
 * on tient donc ① le balisage de l'en-tête — inchangé — et ② la feuille, règle par règle. Les couleurs réellement
 * affichées, les bords, les coins et le contraste, en clair et en sombre : `.captures/creer-evenement-bouton/11-verif-champs-picto-entete.mjs`.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;

const EVT = (id: number, objet: string, ouvertLe: string, p: Record<string, unknown> = {}) => ({
  id, reference: `GES-2026-0000${id}`, objet, etat: 'a_traiter', ouvertLe, traiteLe: null, closLe: null, clos: false,
  nbEtapes: 1, derniereEtapeType: 'devis_recu', derniereEtapeLe: '2026-12-10T18:00:00+01:00', mongaRefs: [], urgence: 'normale',
  categorie: 'travaux', ouvreur: { sorte: 'utilisateur', cle: 'u2', nom: '_TEST Collaborateur' }, periodes: [{ du: ouvertLe, au: null }], ...p,
});
const A = EVT(40, '_TEST A — en-tête rouge', '2026-12-10T17:56:37+01:00', { rattacheDepuis: '2026-12-07T00:00:00+01:00' });
const B = EVT(41, '_TEST B — suivi par Monga', '2026-12-10T18:09:38+01:00', { mongaRefs: ['MNG-25126'] });
const C = EVT(12, '_TEST C — clos', '2026-11-02T09:00:00+01:00', { clos: true, closLe: '2026-11-20T12:00:00+01:00', periodes: [{ du: '2026-11-02T09:00:00+01:00', au: '2026-11-20T12:00:00+01:00' }] });

let hote: HTMLDivElement;
let racine: Root;

beforeEach(() => {
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith('/api/admin/gestion/biens/evenements')) return json({ etat: 'ok', evenements: [B, A, C] });
    if ((init?.method ?? 'GET') !== 'GET') return json({ ok: true, etat: 'ok' });
    if (/\/evenements\/\d+\/frise/.test(u)) return json({ etat: 'ok', ouvert: !u.includes('/12/'), ouvertLe: A.ouvertLe, etapes: [] });
    return json({ etat: 'ok' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const monter = async () => {
  await act(async () => { racine.render(createElement(EvenementsDuBien, { lotCle: '900', onEvenementCree: vi.fn() } as never)); });
  await attendre();
};
const cartes = () => [...hote.querySelectorAll('.evb .evb-item')] as HTMLElement[];
const feuilleBrute = () => hote.querySelector('.evb style')?.textContent ?? '';
/** La feuille, sans ses commentaires, règle par règle : chaque sélecteur EXACT → ses déclarations (les @media à part). */
const regles = () => {
  const f = feuilleBrute().replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{([^{}]*\{[^{}]*\})*[^{}]*\}/g, '').replace(/\s+/g, ' ');
  const m = new Map<string, string>();
  for (const r of f.matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const s of r[1].split(',')) m.set(s.trim(), (m.has(s.trim()) ? `${m.get(s.trim())};` : '') + r[2].trim());
  return m;
};
const ENTETE = '.evb-item > .evb-tete';

describe('🔴🔴 le balisage de l’en-tête ne change pas : seule sa feuille change', () => {
  it('chaque carte d’événement commence par son en-tête — un bouton qui replie et déplie, comme avant', async () => {
    await monter();
    const [b, a] = cartes();
    for (const c of [b, a]) {
      const t = c.firstElementChild as HTMLElement;
      expect(t.tagName).toBe('BUTTON');
      expect(t.className).toBe('evb-tete');
      expect(t.getAttribute('aria-expanded')).toBe('true');
    }
    /* le titre, puis la ligne GES · état · ouvert le · ouvert par · dernière étape, puis (s'il y a lieu) « Mails rattachés depuis » */
    expect([...a.firstElementChild!.children].map((x) => x.className)).toEqual(['evb-objet', 'evb-bas', 'evb-rattache']);
    expect([...b.firstElementChild!.children].map((x) => x.className)).toEqual(['evb-objet', 'evb-bas']);
    const ligne = a.querySelector('.evb-bas')!;
    expect(ligne.querySelector('.evb-ref')?.textContent).toBe('GES-2026-000040');
    expect(ligne.textContent).toContain('en cours');
    expect(ligne.textContent).toContain('ouvert par _TEST Collaborateur');
    expect(ligne.querySelector('.evb-etape')?.textContent).toContain('Devis reçu');
    /* la vignette « MONGA » est toujours là, au bout de la ligne */
    expect(b.querySelector('.evb-bas .evb-monga')?.textContent).toContain('MONGA');
  });

  it('un clic sur l’en-tête replie l’événement, un autre le déplie — le geste d’avant', async () => {
    await monter();
    const t = cartes()[1].firstElementChild as HTMLButtonElement;
    await act(async () => { t.click(); });
    expect(t.getAttribute('aria-expanded')).toBe('false');
    expect(cartes()[1].querySelector('.evb-ligne-actions')).toBeNull();
    await act(async () => { t.click(); });
    expect(t.getAttribute('aria-expanded')).toBe('true');
    expect(cartes()[1].querySelector('.evb-ligne-actions')).not.toBeNull();
  });
});

describe('🔴🔴 la feuille : trame rouge — le rouge des boutons principaux —, tous les textes en blanc', () => {
  it('l’en-tête prend le JETON rouge des boutons principaux, et le blanc des boutons pleins', async () => {
    await monter();
    const r = regles().get(ENTETE) ?? '';
    expect(r).toContain('background:var(--color-svv-red)');
    expect(r).toContain('color:var(--color-svv-blanc)');
    /* « comme les boutons » : le bouton principal est peint par ce même jeton */
    expect(readFileSync('app/globals.css', 'utf8')).toContain('.svv-btn-primary{background:var(--color-svv-red);color:#fff;');
  });

  it('🔴 TOUS les textes de l’en-tête passent au blanc : titre, ligne GES, référence, dernière étape, mails rattachés', async () => {
    await monter();
    const r = regles();
    for (const enfant of ['.evb-objet', '.evb-bas', '.evb-rattache', '.evb-ref', '.evb-etape']) {
      expect(r.get(`${ENTETE} ${enfant}`), enfant).toBe('color:var(--color-svv-blanc)');
    }
    /* ces deux-là étaient à l'encre et en gris : leur règle d'origine est restée, c'est la règle de l'en-tête, plus précise, qui l'emporte */
    expect(r.get('.evb-etape')).toBe('color:var(--color-svv-ink)');
    expect(r.get('.evb-bas')).toContain('color:var(--color-svv-muted)');
  });

  it('d’un bord à l’autre de la carte, en haut, avec ses coins du haut (12 px de la carte, moins 1 px de bordure)', async () => {
    await monter();
    const r = regles();
    const entete = r.get(ENTETE) ?? '';
    expect(entete).toContain('margin:-12px -14px 0');
    expect(entete).toContain('width:calc(100% + 28px)');
    expect(entete).toContain('border-radius:11px 11px 0 0');
    expect(entete).toContain('box-sizing:border-box');
    /* la carte : 12 px de marge en haut, 14 sur les côtés, coins de 12, bordure d'1 px — ce que l'en-tête rattrape */
    const carte = r.get('.evb-item') ?? '';
    expect(carte).toContain('padding:12px 14px');
    expect(carte).toContain('border-radius:12px');
    expect(carte).toContain('border:1px solid');
  });

  it('replié (rien dessous), l’en-tête remplit la carte entière, coins du bas compris', async () => {
    await monter();
    expect(regles().get(`${ENTETE}[aria-expanded="false"]`)).toBe('margin-bottom:-12px;border-radius:11px');
  });

  it('au téléphone, il suit la marge plus étroite de la carte (10 px)', async () => {
    await monter();
    const f = feuilleBrute().replace(/\s+/g, ' ');
    expect(f).toContain('@media (max-width:600px){.evb-item{padding:10px}}');
    expect(f).toContain('.evb-item > .evb-tete{width:calc(100% + 20px);margin:-10px -10px 0;padding:10px}');
    expect(f).toContain('.evb-item > .evb-tete[aria-expanded="false"]{margin-bottom:-10px}');
  });

  it('survol : le rouge plus soutenu du survol des boutons ; focus clavier : un contour BLANC (un contour rouge ne se verrait pas)', async () => {
    await monter();
    const r = regles();
    expect(r.get(`${ENTETE}:hover`)).toBe('background:var(--color-svv-red-dark)');
    expect(readFileSync('app/globals.css', 'utf8')).toContain('.svv-btn-primary:hover{background:var(--color-svv-red-dark)}');
    expect(r.get(`${ENTETE}:focus-visible`)).toBe('outline:2px solid var(--color-svv-blanc);outline-offset:-4px');
  });

  it('les règles de l’en-tête passent APRÈS celles qu’elles remplacent, et sont plus précises qu’elles', async () => {
    await monter();
    const f = feuilleBrute();
    const rouge = f.indexOf('.evb-item > .evb-tete{');
    expect(rouge).toBeGreaterThan(f.indexOf('.evb-tete{'));
    expect(rouge).toBeGreaterThan(f.indexOf('.evb-tete:hover{'));
    expect(rouge).toBeGreaterThan(f.indexOf('.evb-etape{'));
  });

  it('aucune couleur en dur : des jetons seulement, donc le rouge de la charte dans les deux thèmes', async () => {
    await monter();
    for (const [selecteur, declarations] of regles()) {
      if (selecteur.startsWith(ENTETE)) expect(declarations, selecteur).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    }
  });
});

describe('🔴 ce qui ne change pas', () => {
  it('la vignette « MONGA » garde sa pastille verte et son texte : c’est une étiquette, avec son propre fond', async () => {
    await monter();
    const r = regles().get('.evb-monga') ?? '';
    expect(r).toContain('color:var(--color-svv-bg)');
    expect(r).toContain('background:var(--color-svv-green)');
    for (const s of regles().keys()) expect(s.includes('evb-monga') && s.startsWith(ENTETE), s).toBe(false);
  });

  it('le reste du bloc garde ses règles : la ligne URGENCE, ses boutons, la frise, la carte', async () => {
    await monter();
    const r = regles();
    expect(r.get('.evb-ligne-actions')).toBe('display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;margin-top:6px;min-width:0');
    expect(r.get('.evb-frise')).toBe('margin-top:6px;padding-top:6px;border-top:1px solid var(--color-svv-line)');
    expect(r.get('.evb-modifier')).toContain('background:var(--color-svv-bg)');
    expect(r.get('.evb-item')).toContain('background:var(--color-svv-surface)');
  });

  it('un événement clos de l’Historique a le même en-tête : c’est une carte d’événement, elle aussi', async () => {
    await monter();
    /* (Arno, 13/12/2026) le repli « Historique des événements (N) » est FERMÉ à l'arrivée : on l'ouvre d'un clic */
    await act(async () => { (hote.querySelector('.evb-histo-tete') as HTMLButtonElement).click(); });
    await attendre();
    const clos = hote.querySelector('[data-evenement-historique]') as HTMLElement;
    expect(clos.matches('.evb-item')).toBe(true);
    expect(clos.firstElementChild?.matches('.evb-tete')).toBe(true);
    expect(clos.firstElementChild?.parentElement).toBe(clos);   // « .evb-item > .evb-tete » le désigne aussi
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { ChampHeure } from './ChampHeure';

/**
 * ══ 🔴🔴 LE CHAMP « HEURE » COMMUN ET SON BOUTON « MAINTENANT » (Arno, 13/12/2026) ══════════════════════════════════════════════════════════
 * « pour saisir l'heure, je veux en bas de la fenêtre qui s'ouvre un bouton "Maintenant", et si la fenêtre s'ouvre en bas, afficher ce bouton
 * "Maintenant" en haut. Le bouton "Maintenant" doit simplement être au plus près du champ de saisie. »
 * Épreuves : le bouton est là ; il est du côté du champ selon le sens d'ouverture ; il pose l'heure (de Paris) et la date vide ; la saisie au
 * clavier ne change pas (frappe, flèches, Entrée, Échap) ; vide reste permis.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let hote: HTMLDivElement;
let racine: Root;
let heures: string[];
let dates: string[];
beforeEach(() => {
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  heures = []; dates = [];
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.useRealTimers(); vi.restoreAllMocks(); });

/** Un écran d'essai : une date et une heure tenues par le « parent », comme dans les formulaires de l'admin. */
function Banc({ depart, jour, desactive, complete }: { depart: string; jour: string; desactive?: boolean; complete?: boolean }) {
  const [h, setH] = useState(depart);
  const [d, setD] = useState(jour);
  return createElement('div', null,
    createElement('label', null, 'Heure ', createElement(ChampHeure, {
      valeur: h, date: d, desactive, className: 'fav-champ', id: 'essai-heure', donnees: { 'data-champ-heure': '' }, ...(complete ? { listeComplete: true } : {}),
      onChange: (v: string) => { heures.push(v); setH(v); }, onDate: (j: string) => { dates.push(j); setD(j); },
    })),
    createElement('button', { type: 'button', 'data-effacer': '', onClick: () => setH('') }, 'Effacer'),
    createElement('output', { 'data-date': '' }, d));
}
const monter = async (depart = '', jour = '', desactive = false, complete = false) => {
  await act(async () => { racine.render(createElement(Banc, { depart, jour, desactive, complete })); });
};
const champ = () => hote.querySelector('input[data-champ-heure]') as HTMLInputElement;
const fenetre = () => hote.querySelector('[data-fenetre-heure]') as HTMLElement | null;
/** La frappe telle que les épreuves des écrans la font déjà (valeur posée, puis l'événement « input »). */
const taper = async (v: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(champ(), v);
    champ().dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const touche = async (key: string, opts: KeyboardEventInit = {}) => {
  await act(async () => { champ().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...opts })); });
};
const appuyer = async () => { await act(async () => { champ().dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); }); };
const placerLeChamp = (top: number) => {
  champ().getBoundingClientRect = () => ({ top, bottom: top + 36, left: 100, right: 186, width: 86, height: 36, x: 100, y: top, toJSON: () => ({}) });
};

describe('🔴🔴 le bouton « Maintenant », toujours du côté du champ', () => {
  it('fenêtre ouverte SOUS le champ (place en bas) : le bouton est EN HAUT, au plus près du champ', async () => {
    await monter();
    placerLeChamp(120);
    await appuyer();
    expect(fenetre()?.getAttribute('data-fenetre-heure')).toBe('bas');
    const b = fenetre()!.querySelector('[data-maintenant]') as HTMLButtonElement;
    expect(b.textContent).toBe('Maintenant');
    expect(fenetre()!.firstElementChild).toBe(b);
    expect(b.getAttribute('data-maintenant')).toBe('haut');
  });
  it('champ en bas de l’écran : la fenêtre s’ouvre AU-DESSUS, le bouton est EN BAS', async () => {
    await monter();
    placerLeChamp(window.innerHeight - 60);
    await appuyer();
    expect(fenetre()?.getAttribute('data-fenetre-heure')).toBe('haut');
    const b = fenetre()!.querySelector('[data-maintenant]') as HTMLButtonElement;
    expect(fenetre()!.lastElementChild).toBe(b);
    expect(b.getAttribute('data-maintenant')).toBe('bas');
  });
  it('un clic pose l’heure de Paris et, la date étant vide, la date du jour ; puis la fenêtre se ferme', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T19:52:30Z'));
    await monter();
    await appuyer();
    await act(async () => { (fenetre()!.querySelector('[data-maintenant]') as HTMLButtonElement).click(); });
    expect(heures).toEqual(['20:52']);
    expect(dates).toEqual(['2026-12-13']);
    expect(champ().value).toBe('20:52');
    expect(hote.querySelector('[data-date]')?.textContent).toBe('2026-12-13');
    expect(fenetre()).toBeNull();
  });
  it('une date déjà saisie n’est pas touchée', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-01T06:05:00Z'));
    await monter('09:00', '2026-06-15');
    await appuyer();
    await act(async () => { (fenetre()!.querySelector('[data-maintenant]') as HTMLButtonElement).click(); });
    expect(heures).toEqual(['08:05']);
    expect(dates).toEqual([]);
    expect(hote.querySelector('[data-date]')?.textContent).toBe('2026-06-15');
  });
});

describe('🔴 la fenêtre : deux colonnes, heures et minutes', () => {
  it('🔴🔴 (Arno, 14/12/2026) les heures 07 à 21, les minutes 00 / 15 / 30 / 45 ; la valeur du champ y est choisie', async () => {
    await monter('14:30');
    await appuyer();
    const h = fenetre()!.querySelector('[data-colonne-heures]')!; const m = fenetre()!.querySelector('[data-colonne-minutes]')!;
    expect([...h.querySelectorAll('[role="option"]')].map((x) => x.textContent))
      .toEqual(['07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21']);
    expect([...m.querySelectorAll('[role="option"]')].map((x) => x.textContent)).toEqual(['00', '15', '30', '45']);
    expect(fenetre()!.getAttribute('data-grille')).toBe('quarts');
    expect(h.querySelector('[aria-selected="true"]')?.textContent).toBe('14');
    expect(m.querySelector('[aria-selected="true"]')?.textContent).toBe('30');
    expect(champ().getAttribute('aria-expanded')).toBe('true');
  });
  it('un clic sur une heure puis sur des minutes : l’heure se pose, la fenêtre reste ouverte (comme la native)', async () => {
    await monter();
    await appuyer();
    await act(async () => { (fenetre()!.querySelector('[data-colonne-heures] [data-valeur="09"]') as HTMLElement).click(); });
    await act(async () => { (fenetre()!.querySelector('[data-colonne-minutes] [data-valeur="45"]') as HTMLElement).click(); });
    expect(heures).toEqual(['09:00', '09:45']);
    expect(fenetre()).not.toBeNull();
  });
  it('Entrée la ferme ; Alt + ↓ l’ouvre au clavier', async () => {
    await monter('10:00');
    await touche('ArrowDown', { altKey: true });
    expect(fenetre()).not.toBeNull();
    await touche('Enter');
    expect(fenetre()).toBeNull();
    expect(heures).toEqual([]);
  });
  it('Échap ne ferme QUE la fenêtre de l’heure, jamais la fenêtre autour ; fenêtre fermée, Échap passe comme avant', async () => {
    const autour = vi.fn();
    window.addEventListener('keydown', autour);
    try {
      await monter('10:00');
      await appuyer();
      await touche('Escape');
      expect(fenetre()).toBeNull();
      expect(autour).not.toHaveBeenCalled();
      await touche('Escape');
      expect(autour).toHaveBeenCalledTimes(1);
    } finally { window.removeEventListener('keydown', autour); }
  });
  it('🔴🔴 (Arno, 14/12/2026 : « une fenêtre de champ grisé ne s’ouvre pas ») un champ grisé PAR SON BLOC (`<fieldset disabled>`) ne s’ouvre pas non plus', async () => {
    const recus: string[] = [];
    await act(async () => { racine.render(createElement('fieldset', { disabled: true }, createElement(ChampHeure, { valeur: '', onChange: (v: string) => recus.push(v),
      donnees: { 'data-champ-heure': '' } }))); });
    expect(champ().matches(':disabled')).toBe(true);
    await appuyer();
    await act(async () => { champ().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'touch' })); });
    expect([fenetre(), recus]).toEqual([null, []]);
    // le bloc redevient actif (« Tâche » choisi) : la fenêtre s'ouvre de nouveau
    await act(async () => { racine.render(createElement('fieldset', { disabled: false }, createElement(ChampHeure, { valeur: '', onChange: (v: string) => recus.push(v),
      donnees: { 'data-champ-heure': '' } }))); });
    await appuyer();
    expect(fenetre()).not.toBeNull();
  });
  it('un champ inactif ne s’ouvre pas', async () => {
    await monter('10:00', '', true);
    await appuyer();
    expect(fenetre()).toBeNull();
    expect(champ().disabled).toBe(true);
  });
});

describe('🔴 la saisie au clavier ne change pas', () => {
  it('« 10:30 » tapé d’un coup (comme les épreuves des écrans) part tel quel', async () => {
    await monter();
    await taper('10:30');
    expect(heures).toEqual(['10:30']);
    expect(champ().value).toBe('10:30');
  });
  it('chiffre par chiffre : « 1430 » s’affiche « 14:30 », seule l’heure complète part', async () => {
    await monter();
    await taper('1'); expect(champ().value).toBe('1');
    await taper('14'); expect(champ().value).toBe('14:');
    await taper('14:3'); expect(champ().value).toBe('14:3');
    expect(heures).toEqual([]);
    await taper('14:30');
    expect(heures).toEqual(['14:30']);
  });
  it('↑ ↓ font avancer les heures ou les minutes selon le curseur', async () => {
    await monter('14:30');
    champ().setSelectionRange(1, 1);
    await touche('ArrowUp');
    expect(heures).toEqual(['15:30']);
    champ().setSelectionRange(4, 4);
    await touche('ArrowDown');
    expect(heures).toEqual(['15:30', '15:29']);
  });
  it('vider le champ envoie « » (vide permis) ; une saisie incomplète revient à la dernière valeur en quittant le champ', async () => {
    await monter('14:30');
    await taper('');
    expect(heures).toEqual(['']);
    await taper('9');
    expect(champ().value).toBe('09:');
    await act(async () => { champ().focus(); champ().blur(); });
    expect(champ().value).toBe('');
    expect(heures).toEqual(['']);
  });
  it('une valeur changée de l’extérieur (« Effacer l’heure ») est reprise par le champ', async () => {
    await monter('14:30');
    await act(async () => { (hote.querySelector('[data-effacer]') as HTMLButtonElement).click(); });
    expect(champ().value).toBe('');
  });
  it('le champ garde ce que l’écran lui donne : id, classe, repères `data-…`, étiquette', async () => {
    await monter('08:15');
    expect(champ().id).toBe('essai-heure');
    expect(champ().classList.contains('fav-champ')).toBe(true);
    expect(champ().closest('label')?.textContent).toContain('Heure');
    expect(champ().getAttribute('placeholder')).toBe('--:--');
    expect(champ().type).toBe('text');
  });
});

/** La mise en page que jsdom n'a pas : des lignes de 36 px, des colonnes de 6 lignes ; le défilement posé est retenu. Rend de quoi tout remettre. */
const avecMiseEnPage = (): (() => void) => {
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  const cles = ['offsetHeight', 'offsetTop', 'clientHeight', 'scrollHeight', 'scrollTop'];
  const avant = cles.map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)] as const);
  const defile = new WeakMap<Element, number>();
  const ligne = (e: HTMLElement) => e.tagName === 'LI' && e.parentElement?.classList.contains('chm-colonne') === true;
  const colonne = (e: HTMLElement) => e.tagName === 'UL' && e.classList.contains('chm-colonne');
  Object.defineProperty(proto, 'offsetHeight', { configurable: true, get(this: HTMLElement) { return ligne(this) ? 36 : 0; } });
  Object.defineProperty(proto, 'offsetTop', { configurable: true, get(this: HTMLElement) { return ligne(this) ? [...this.parentElement!.children].indexOf(this) * 36 : 0; } });
  Object.defineProperty(proto, 'clientHeight', { configurable: true, get(this: HTMLElement) { return colonne(this) ? 216 : 0; } });
  Object.defineProperty(proto, 'scrollHeight', { configurable: true, get(this: HTMLElement) { return colonne(this) ? this.children.length * 36 : 0; } });
  Object.defineProperty(proto, 'scrollTop', { configurable: true, get(this: HTMLElement) { return defile.get(this) ?? 0; }, set(this: HTMLElement, v: number) { defile.set(this, v); } });
  return () => { for (const [k, d] of avant) { if (d !== undefined) Object.defineProperty(proto, k, d); else delete proto[k]; } };
};
/** La ligne au milieu d'une colonne (6 lignes visibles, la 3e en partant du haut : celle sur laquelle la colonne s'est placée). */
const auMilieu = (sel: string): string | null => {
  const col = fenetre()!.querySelector(sel) as HTMLUListElement;
  const premiere = Math.round(col.scrollTop / 36);
  const lignes = [...col.children].map((x) => x.textContent);
  return lignes[Math.min(lignes.length - 1, premiere + 2)] ?? null;
};

/**
 * 🔴🔴 Arno (14/12/2026) — « limiter le choix des minutes entre "00", "15", "30" ou "45", et pour les heures limiter le choix entre 7 et 21. De
 * cette façon il sera plus facile de sélectionner l'heure. » Seule la LISTE est raccourcie : la frappe reste libre, « Maintenant » pose l'heure
 * exacte, une valeur hors de la grille s'affiche telle quelle et n'est jamais modifiée — la fenêtre se place sur le créneau le plus proche.
 */
describe('🔴🔴 la grille 07–21 / quarts d’heure : seule la liste est raccourcie', () => {
  it('la saisie au clavier reste libre : « 18:40 » et « 22:10 » partent tels quels', async () => {
    await monter();
    await taper('18:40');
    await taper('22:10');
    expect(heures).toEqual(['18:40', '22:10']);
    expect(champ().value).toBe('22:10');
  });

  it('« Maintenant » pose l’heure EXACTE de Paris, même hors de la grille (22:43)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T21:43:20Z'));
    await monter('', '2026-12-14');
    await appuyer();
    await act(async () => { (fenetre()!.querySelector('[data-maintenant]') as HTMLButtonElement).click(); });
    expect(heures).toEqual(['22:43']);
    expect([champ().value, fenetre()]).toEqual(['22:43', null]);
  });

  it('une valeur hors de la grille (14:57) : affichée telle quelle, jamais modifiée ; la fenêtre se place sur 15:00', async () => {
    const remettre = avecMiseEnPage();
    try {
      await monter('14:57');
      placerLeChamp(120);
      await appuyer();
      expect([champ().value, heures]).toEqual(['14:57', []]);
      expect(fenetre()!.querySelector('[data-colonne-heures] [aria-selected="true"]')?.textContent).toBe('14');
      expect(fenetre()!.querySelector('[data-colonne-minutes] [aria-selected="true"]')).toBeNull();
      expect(auMilieu('[data-colonne-heures]')).toBe('15');
      await touche('Escape');
      expect([champ().value, heures]).toEqual(['14:57', []]);
    } finally { remettre(); }
  });

  it('06:30 : la fenêtre s’ouvre en haut de la liste (07) ; 23:10 : en bas (21) ; la valeur ne bouge pas', async () => {
    const remettre = avecMiseEnPage();
    try {
      await monter('06:30');
      placerLeChamp(120);
      await appuyer();
      const h = fenetre()!.querySelector('[data-colonne-heures]') as HTMLUListElement;
      expect([h.scrollTop, h.querySelector('[aria-selected="true"]'), champ().value]).toEqual([0, null, '06:30']);
      expect(fenetre()!.querySelector('[data-colonne-minutes] [aria-selected="true"]')?.textContent).toBe('30');
      await touche('Escape');
      act(() => racine.unmount()); racine = createRoot(hote);
      await monter('23:10');
      placerLeChamp(120);
      await appuyer();
      const h2 = fenetre()!.querySelector('[data-colonne-heures]') as HTMLUListElement;
      expect([h2.scrollTop, h2.scrollHeight - h2.clientHeight, champ().value]).toEqual([324, 324, '23:10']);
      expect(heures).toEqual([]);
    } finally { remettre(); }
  });

  it('un clic sur une heure garde les minutes tapées (14:57 → 16:57) : rien n’est « recalé » sur la grille sans le geste', async () => {
    await monter('14:57');
    await appuyer();
    await act(async () => { (fenetre()!.querySelector('[data-colonne-heures] [data-valeur="16"]') as HTMLElement).click(); });
    expect(heures).toEqual(['16:57']);
    await act(async () => { (fenetre()!.querySelector('[data-colonne-minutes] [data-valeur="30"]') as HTMLElement).click(); });
    expect(heures).toEqual(['16:57', '16:30']);
  });

  it('`listeComplete` (les digicodes) : la liste d’avant, 24 heures et 60 minutes, placée sur la valeur elle-même', async () => {
    const remettre = avecMiseEnPage();
    try {
      await monter('22:57', '', false, true);
      placerLeChamp(120);
      await appuyer();
      expect(fenetre()!.getAttribute('data-grille')).toBe('complete');
      expect(fenetre()!.querySelectorAll('[data-colonne-heures] [role="option"]')).toHaveLength(24);
      expect(fenetre()!.querySelectorAll('[data-colonne-minutes] [role="option"]')).toHaveLength(60);
      // placée sur la valeur même (22, 57) — en bout de liste, la colonne s'arrête à sa fin : la valeur est visible, choisie, sans être au milieu
      const h = fenetre()!.querySelector('[data-colonne-heures]') as HTMLUListElement; const m = fenetre()!.querySelector('[data-colonne-minutes]') as HTMLUListElement;
      expect([h.scrollTop, m.scrollTop]).toEqual([(24 - 6) * 36, (60 - 6) * 36]);
      expect([h.querySelector('[aria-selected="true"]')?.textContent, m.querySelector('[aria-selected="true"]')?.textContent]).toEqual(['22', '57']);
      expect([champ().value, heures]).toEqual(['22:57', []]);
    } finally { remettre(); }
  });

  it('les écrans : la frise, la fenêtre et la ligne d’une tâche prennent la grille ; les digicodes gardent la liste complète', () => {
    const lire = (f: string) => readFileSync(`app/(admin)/admin/(protected)/gestion/${f}`, 'utf8');
    const appels = (src: string) => src.match(/<ChampHeure\b[^>]*/g) ?? [];
    for (const f of ['FriseAvancement.tsx', 'FenetreTache.tsx', 'LigneTache.tsx']) {
      expect(appels(lire(f)).length).toBeGreaterThan(0);
      for (const a of appels(lire(f))) expect(a).not.toContain('listeComplete');
    }
    expect(appels(lire('DigicodesCopropriete.tsx')).map((a) => a.includes('listeComplete'))).toEqual([true]);
  });
});

describe('🔴 les feuilles', () => {
  it('position fixe dans l’arbre de la page (le thème suit), jetons de l’interface, lignes de 44 px au doigt', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/_composants/ChampHeure.tsx', 'utf8');
    expect(src).toContain("position: 'fixed'");
    expect(src).toContain('.chm-colonne>li[aria-selected="true"]{background:var(--color-svv-green-soft);color:var(--color-svv-green-ink);font-weight:700}');
    expect(src).toContain('@media (pointer:coarse){.chm-maintenant,.chm-colonne>li{min-height:44px}}');
    expect(src).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
});

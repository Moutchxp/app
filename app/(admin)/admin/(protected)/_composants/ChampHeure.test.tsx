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
function Banc({ depart, jour, desactive }: { depart: string; jour: string; desactive?: boolean }) {
  const [h, setH] = useState(depart);
  const [d, setD] = useState(jour);
  return createElement('div', null,
    createElement('label', null, 'Heure ', createElement(ChampHeure, {
      valeur: h, date: d, desactive, className: 'fav-champ', id: 'essai-heure', donnees: { 'data-champ-heure': '' },
      onChange: (v: string) => { heures.push(v); setH(v); }, onDate: (j: string) => { dates.push(j); setD(j); },
    })),
    createElement('button', { type: 'button', 'data-effacer': '', onClick: () => setH('') }, 'Effacer'),
    createElement('output', { 'data-date': '' }, d));
}
const monter = async (depart = '', jour = '', desactive = false) => {
  await act(async () => { racine.render(createElement(Banc, { depart, jour, desactive })); });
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
  it('24 heures, 60 minutes ; la valeur du champ y est choisie', async () => {
    await monter('14:30');
    await appuyer();
    const h = fenetre()!.querySelector('[data-colonne-heures]')!; const m = fenetre()!.querySelector('[data-colonne-minutes]')!;
    expect(h.querySelectorAll('[role="option"]')).toHaveLength(24);
    expect(m.querySelectorAll('[role="option"]')).toHaveLength(60);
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

describe('🔴 les feuilles', () => {
  it('position fixe dans l’arbre de la page (le thème suit), jetons de l’interface, lignes de 44 px au doigt', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/_composants/ChampHeure.tsx', 'utf8');
    expect(src).toContain("position: 'fixed'");
    expect(src).toContain('.chm-colonne>li[aria-selected="true"]{background:var(--color-svv-green-soft);color:var(--color-svv-green-ink);font-weight:700}');
    expect(src).toContain('@media (pointer:coarse){.chm-maintenant,.chm-colonne>li{min-height:44px}}');
    expect(src).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
});

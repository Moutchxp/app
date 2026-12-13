// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validerSansEnvoyer } from './modaleComplementEssai';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CreationBien } from './CreationBien';
import { choisirAdresseBan } from './choisirAdresseEssai';

/**
 * 🔴🔴 Arno (13/12/2026) — « Il faut pouvoir le faire pour tous les biens que l'on rentre (chaque bien indépendamment, avec un taux par défaut à
 * 4,5 % HT). » « Nouveau bien », « En gestion » : le TAUX DE GESTION dans la ligne du mandat de gestion, pré-rempli au réglage de l'agence
 * (4,5 % HT, charges comprises), modifiable ; envoyé avec le bien ; jamais pour un bien en location seule ; vidé : il manque. Les VRAIS
 * composants, routes simulées : rien n'est écrit.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
let container: HTMLDivElement; let root: Root; let posts: Record<string, unknown>[]; let defaut: unknown;
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  posts = []; defaut = { disponible: true, tauxHt: 4.5, base: 'cc' };
  Element.prototype.scrollIntoView = function scrollIntoView() {};
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { const c = JSON.parse(String(init.body)) as Record<string, unknown>; posts.push(c); return ok({ logementId: 9 }); }
    const u = String(url);
    if (u.includes('tauxGestionDefaut')) return ok(defaut);
    if (u.includes('mandatsProprietaires=')) return ok([{ id: 1, nom: 'DUPONT Paul', gestion: { numero: null, signeLe: null }, transaction: { numero: null, signeLe: null } }]);
    if (u.includes('cartesProprietaires=')) return ok([{ id: 1, nom: 'DUPONT Paul', telephone: null, email: null, biens: [] }]);
    return ok(null);
  }) as unknown as typeof fetch;
  Object.defineProperty(window, 'location', { value: { href: '' }, writable: true, configurable: true });
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const clic = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); };
const saisir = async (el: HTMLInputElement, v: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
};
/** La liste verte de la base : ouvrir, puis cliquer l'option. */
const choisir = async (el: HTMLElement, v: string) => {
  await clic(el);
  await clic(el.closest('.lch')!.querySelector(`[data-option="${v}"]`)!);
};
const bloc = () => container.querySelector('[data-question-gestion="bien"]') as HTMLElement;
const bouton = (mot: 'En gestion' | 'Location seule') => [...bloc().querySelectorAll('.loc-oui-non button')].find((b) => b.textContent?.replace('✓ ', '') === mot) as HTMLButtonElement;
const ligne = (s: 'gestion' | 'transaction') => bloc().querySelector(`[data-mandat-ligne="${s}"]`) as HTMLElement;
const taux = () => ligne('gestion').querySelector('[data-taux-gestion-saisie]') as HTMLInputElement;
const baseTaux = () => ligne('gestion').querySelector('[data-taux-gestion-base]') as HTMLElement;
const barre = () => container.querySelector('[data-collant] .loc-manques')?.textContent ?? '';
const soumettre = async () => {
  await act(async () => { (container.querySelector('[data-collant] button[type="submit"]') as HTMLButtonElement).click(); }); await validerSansEnvoyer();
  await calmer(); await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
};
const rendre = async () => {
  await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [1] })); });
  await calmer(); await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); await calmer();
  await clic(container.querySelector('[data-famille="parking"]')!);
  await clic(container.querySelectorAll('[aria-label="Type de parking"] button')[0]);
  await choisirAdresseBan(container.querySelector('.cab-enveloppe input') as HTMLInputElement, '3 rue du Port');
  await clic([...container.querySelectorAll('[data-copropriete] button')].find((b) => b.textContent?.replace('✓ ', '') === 'Non')!);
};

describe('🔴🔴 « Nouveau bien » en gestion : le taux de gestion, 4,5 % HT par défaut', () => {
  it('dans la ligne du mandat de gestion, sous le n° et la date : PRÉ-REMPLI à 4,5 % HT, charges comprises', async () => {
    await rendre();
    await clic(bouton('En gestion'));
    expect([...ligne('gestion').querySelectorAll('label')].map((l) => l.firstChild?.textContent))
      .toEqual(['N° de mandat', 'Date de signature', 'Taux de gestion (% HT)']);
    expect(baseTaux().getAttribute('aria-labelledby')).not.toBeNull();
    expect(document.getElementById(baseTaux().getAttribute('aria-labelledby')!)?.textContent).toBe('Base des honoraires');
    expect([taux().value, baseTaux().getAttribute('data-valeur'), baseTaux().textContent]).toEqual(['4,5', 'cc', 'Charges comprises']);
    expect(barre()).toBe('Tout l’obligatoire est renseigné.');
  });

  it('envoyé avec le bien, tel quel ou modifié (« 4,16 », hors charges)', async () => {
    await rendre();
    await clic(bouton('En gestion'));
    await soumettre();
    expect(posts.at(-1)).toMatchObject({ action: 'creer-bien', enGestion: true, tauxGestion: { tauxHt: 4.5, base: 'cc' } });
    act(() => { root.unmount(); }); root = createRoot(container); document.body.querySelectorAll('[data-modale-issue]').forEach((m) => m.closest('.mis-voile')?.remove());
    await rendre();
    await clic(bouton('En gestion'));
    await saisir(taux(), '4,16');
    await choisir(baseTaux(), 'hc');
    await soumettre();
    expect(posts.at(-1)).toMatchObject({ action: 'creer-bien', enGestion: true, tauxGestion: { tauxHt: 4.16, base: 'hc' } });
  });

  it('un bien en LOCATION SEULE n’a pas de taux de gestion : rien n’est envoyé', async () => {
    await rendre();
    await clic(bouton('Location seule'));
    await soumettre();
    expect(posts).toHaveLength(1);
    expect(posts[0]).not.toHaveProperty('tauxGestion');
  });

  it('vidé ou illisible : il MANQUE (« Reste à renseigner »), rien n’est envoyé', async () => {
    await rendre();
    await clic(bouton('En gestion'));
    await saisir(taux(), '');
    expect(barre()).toMatch(/Le taux de gestion est obligatoire/);
    await soumettre();
    expect(posts.filter((p) => p.action === 'creer-bien')).toEqual([]);
  });

  it('sans la migration 555 (« disponible: false ») : pas de champ, rien d’envoyé — la proposition de toujours au premier bail', async () => {
    defaut = { disponible: false, tauxHt: 0, base: 'cc' };
    await rendre();
    await clic(bouton('En gestion'));
    expect(ligne('gestion').querySelector('[data-taux-gestion-saisie]')).toBeNull();
    await soumettre();
    expect(posts[0]).not.toHaveProperty('tauxGestion');
  });
});

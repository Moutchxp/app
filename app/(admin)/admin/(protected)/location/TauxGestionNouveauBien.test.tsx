// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validerSansEnvoyer } from './modaleComplementEssai';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CreationBien } from './CreationBien';
import { choisirAdresseBan } from './choisirAdresseEssai';
import { remplirMandatGestion } from './mandatGestionEssai';

/**
 * 🔴🔴 Arno (13/12/2026) — « Il faut pouvoir le faire pour tous les biens que l'on rentre (chaque bien indépendamment, avec un taux par défaut à
 * 4,5 % HT). » 🔴🔴 Puis (13/12/2026, soir) : « Lorsque l'on rentre un nouveau bien en gestion, ces 2 informations sont obligatoires, avec par
 * défaut un taux à 4,5 % HT sur le loyer charges incluses. » « Nouveau bien », « En gestion » : la ligne « Taux de gestion * » JUSTE SOUS le mandat
 * de gestion, pré-remplie au réglage de l'agence (repli 4,5 % HT, loyer charges comprises — même si la lecture du réglage échoue), modifiable ;
 * envoyée avec le bien ; jamais pour un bien en location seule ; vidée ou à 0 : elle manque. Les VRAIS composants, routes simulées : rien n'est écrit.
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
/** 🔴 (13/12/2026) la « Base de calcul » : deux boutons. */
const baseBouton = (b: 'cc' | 'hc') => ligne('gestion').querySelector(`[data-base-calcul="${b}"]`) as HTMLButtonElement;
const bloc = () => container.querySelector('[data-question-gestion="bien"]') as HTMLElement;
const bouton = (mot: 'En gestion' | 'Location seule') => [...bloc().querySelectorAll('.loc-oui-non button')].find((b) => b.textContent?.replace('✓ ', '') === mot) as HTMLButtonElement;
const ligne = (s: 'gestion' | 'transaction') => bloc().querySelector(`[data-mandat-ligne="${s}"]`) as HTMLElement;
const taux = () => ligne('gestion').querySelector('[data-taux-gestion-saisie]') as HTMLInputElement;
const baseTaux = () => ligne('gestion').querySelector('[data-taux-gestion-base]') as HTMLElement;
const ligneTaux = () => ligne('gestion').querySelector('[data-taux-gestion-ligne]') as HTMLElement | null;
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

describe('🔴🔴 « Nouveau bien » en gestion : le taux de gestion et sa base, OBLIGATOIRES, 4,5 % HT sur le loyer charges incluses par défaut', () => {
  /** Arno (13/12/2026) : « lorsque j'ai cliqué sur Gestion, la ligne qui demande le taux de gestion et le statut charges incluses ou non ne s'est pas affichée. » */
  it('dès « En gestion » : la ligne « Taux de gestion * », JUSTE SOUS « Mandat de gestion », pré-remplie à 4,5 % HT, « Loyer charges comprises »', async () => {
    await rendre();
    await clic(bouton('En gestion'));
    await remplirMandatGestion(container);  // 🔴🔴 (Arno, 13/12/2026) le mandat de gestion, obligatoire
    const encarts = [...ligne('gestion').querySelectorAll('fieldset.lmd-champs')];
    // 🔴🔴 (Arno, 13/12/2026) le mandat de gestion est obligatoire : plus de « (facultatif) »
    expect(encarts.map((f) => f.querySelector('legend')?.textContent)).toEqual(['Mandat de gestion', 'Taux de gestion *']);
    expect([...encarts[0].querySelectorAll('label')].map((l) => (l.querySelector(':scope > span')?.firstChild ?? l.firstChild)?.textContent?.trim())).toEqual(['N° de mandat', 'Date de signature']);
    expect(ligneTaux()?.querySelector('label')?.firstChild?.textContent).toBe('Taux de gestion (% HT)');
    expect(document.getElementById(baseTaux().getAttribute('aria-labelledby')!)?.textContent).toBe('Base de calcul');
    expect([taux().value, baseTaux().getAttribute('data-valeur')]).toEqual(['4,5', 'cc']);
    expect([baseBouton('cc').textContent, baseBouton('hc').textContent]).toEqual(['✓ Loyer charges comprises', 'Loyer hors charges']);
    expect([baseBouton('cc').getAttribute('aria-pressed'), baseBouton('hc').getAttribute('aria-pressed')]).toEqual(['true', 'false']);
    expect(barre()).toBe('Tout l’obligatoire est renseigné.');
  });

  it('visible quel que soit « Oui, loué / Non, vide »', async () => {
    await rendre();
    await clic(bouton('En gestion'));
    await remplirMandatGestion(container);  // 🔴🔴 (Arno, 13/12/2026) le mandat de gestion, obligatoire
    for (const choix of ['oui', 'non']) {
      await clic(container.querySelector(`[data-rentre-occupe-choix="${choix}"]`)!);
      expect(ligneTaux()).not.toBeNull();
      expect(taux().value).toBe('4,5');
    }
  });

  it('envoyé avec le bien, tel quel ou modifié (« 4,16 », loyer hors charges)', async () => {
    await rendre();
    await clic(bouton('En gestion'));
    await remplirMandatGestion(container);  // 🔴🔴 (Arno, 13/12/2026) le mandat de gestion, obligatoire
    await soumettre();
    expect(posts.at(-1)).toMatchObject({ action: 'creer-bien', enGestion: true, tauxGestion: { tauxHt: 4.5, base: 'cc' } });
    act(() => { root.unmount(); }); root = createRoot(container); document.body.querySelectorAll('[data-modale-issue]').forEach((m) => m.closest('.mis-voile')?.remove());
    await rendre();
    await clic(bouton('En gestion'));
    await remplirMandatGestion(container);  // 🔴🔴 (Arno, 13/12/2026) le mandat de gestion, obligatoire
    await saisir(taux(), '4,16');
    await clic(baseBouton('hc'));
    expect([baseBouton('hc').textContent, baseTaux().getAttribute('data-valeur')]).toEqual(['✓ Loyer hors charges', 'hc']);
    await soumettre();
    expect(posts.at(-1)).toMatchObject({ action: 'creer-bien', enGestion: true, tauxGestion: { tauxHt: 4.16, base: 'hc' } });
  });

  it('« Location seule » : pas de ligne (sans objet), rien d’envoyé', async () => {
    await rendre();
    await clic(bouton('Location seule'));
    expect(ligne('gestion').getAttribute('data-ouverte')).toBe('non');
    expect(ligne('transaction').querySelector('[data-taux-gestion-ligne]')).toBeNull();
    await soumettre();
    expect(posts).toHaveLength(1);
    expect(posts[0]).not.toHaveProperty('tauxGestion');
  });

  it('vidé, illisible ou à 0 : il MANQUE (« Reste à renseigner »), rien n’est envoyé', async () => {
    for (const v of ['', 'quatre', '0']) {
      await rendre();
      await clic(bouton('En gestion'));
      await remplirMandatGestion(container);  // 🔴🔴 (Arno, 13/12/2026) le mandat de gestion, obligatoire
      await saisir(taux(), v);
      expect(barre()).toMatch(v === '0' ? /supérieur à 0/ : /Le taux de gestion est obligatoire/);
      await soumettre();
      expect(posts.filter((p) => p.action === 'creer-bien')).toEqual([]);
      act(() => { root.unmount(); }); root = createRoot(container); document.body.querySelectorAll('[data-modale-issue]').forEach((m) => m.closest('.mis-voile')?.remove());
    }
  });

  it('🔴 le réglage illisible (lecture refusée, réponse d’un serveur périmé, migration 555 absente) : la ligne est LÀ quand même, au repli 4,5 % HT, charges comprises', async () => {
    for (const lu of [{ disponible: false, tauxHt: 0, base: 'cc' }, { proprietaires: [], locataires: [], biens: [], tronque: false }, null]) {
      defaut = lu;
      await rendre();
      await clic(bouton('En gestion'));
      await remplirMandatGestion(container);  // 🔴🔴 (Arno, 13/12/2026) le mandat de gestion, obligatoire
      expect([taux().value, baseTaux().getAttribute('data-valeur')]).toEqual(['4,5', 'cc']);
      await soumettre();
      expect(posts.at(-1)).toMatchObject({ action: 'creer-bien', enGestion: true, tauxGestion: { tauxHt: 4.5, base: 'cc' } });
      act(() => { root.unmount(); }); root = createRoot(container); document.body.querySelectorAll('[data-modale-issue]').forEach((m) => m.closest('.mis-voile')?.remove());
      posts = [];
    }
  });

  it('un autre réglage de l’agence (4,2 % HT, hors charges) : pré-rempli à ce réglage', async () => {
    defaut = { disponible: true, tauxHt: 4.2, base: 'hc' };
    await rendre();
    await clic(bouton('En gestion'));
    await remplirMandatGestion(container);  // 🔴🔴 (Arno, 13/12/2026) le mandat de gestion, obligatoire
    expect([taux().value, baseTaux().getAttribute('data-valeur')]).toEqual(['4,2', 'hc']);
  });
});

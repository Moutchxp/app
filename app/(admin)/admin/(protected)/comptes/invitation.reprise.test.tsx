// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import ComptesPage, { LIB_RENVOYER_INVITATION, MOT_DE_PASSE_PERDU_A_LA_REPRISE } from './page-contenu';
import { CHEMIN_SIGNALER_NON_ABOUTI } from '../../../../lib/gestion/envoiNonAbouti';

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) L'INVITATION D'UN COMPTE — UNE CLÉ PAR CLIC ET LA REPRISE À L'ÉCRAN : « Renvoyer le mail d'invitation » et « Créer le
 * compte ». La VRAIE page montée, réseau simulé et COUPÉ : trois tentatives, UNE clé ; le serveur revenu, la phrase vraie. 🔒 Une création dont la réponse
 * est REJOUÉE (deja: true, sans le mot de passe) : la modale le dit et renvoie à « Régénérer le mot de passe » — jamais un faux mot de passe.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const COMPTE = { id: 9, identifiant: 'lea@criterimmo.fr', prenom: 'Léa', nom: 'Essai', role: 'collaborateur', actif: true, perms: {}, peutModifierPermis: false, derniere_connexion_a: null, cree_a: '2026-12-01T10:00:00Z',
  invitation: { active: false, dernierEnvoi: '2026-12-01T10:00:00Z', mailEtat: 'envoye', mailErreur: null, expireLe: null } };
type Mode = 'coupure' | 'ok' | 'rejouee';
let mode: Mode; let posts: { url: string; corps: Record<string, unknown> }[]; let signaux: string[];
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  mode = 'coupure'; posts = []; signaux = [];
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST' && url.endsWith(CHEMIN_SIGNALER_NON_ABOUTI)) { signaux.push(String(init.body)); return { ok: true, status: 200, json: async () => ({ etat: 'ok' }) }; }
    if (init?.method === 'POST') {
      posts.push({ url, corps: JSON.parse(String(init.body)) as Record<string, unknown> });
      if (mode === 'coupure') throw new TypeError('Failed to fetch');
      if (url.endsWith('/invitation')) return { ok: true, status: 200, json: async () => ({ ok: true, etat: 'envoye', message: 'Mail renvoyé à lea@criterimmo.fr.', ...(mode === 'rejouee' ? { deja: true } : {}) }) };
      // la création : la réponse de la première fois (201, le mot de passe en clair), ou la même REJOUÉE par la garde (sans le mot de passe)
      return { ok: true, status: 201, json: async () => ({ compte: { id: 10 }, motDePasseTemporaire: mode === 'rejouee' ? null : 'Tmp-essai-0000',
        invitation: { ok: true, phrase: 'Mail d’invitation envoyé à essai.repli@exemple.test.' }, societe: null, statut: null, commissionne: null, ...(mode === 'rejouee' ? { deja: true } : {}) }) };
    }
    return { ok: true, status: 200, json: async () => ({ comptes: [COMPTE], societeDisponible: false, statutDisponible: false, commissionneDisponible: false }) };
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.useRealTimers(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); };
const avancer = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await calmer(); };
const clic = async (el: Element | null) => { expect(el, 'élément absent').not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const rendre = async () => { await act(async () => { root.render(createElement(ComptesPage)); }); await calmer(); await calmer(); };
const boutonRenvoi = () => [...container.querySelectorAll('button')].find((b) => b.textContent === LIB_RENVOYER_INVITATION) ?? null;
const carte = () => boutonRenvoi()?.closest('.cpt-carte') ?? null;
const cles = (fin: string) => posts.filter((p) => p.url.endsWith(fin)).map((p) => String(p.corps.cleIdempotence));
const saisir = (el: HTMLInputElement, v: string) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };

describe('🔴🔴 « Renvoyer le mail d’invitation » : le serveur n’est pas atteint → la reprise, même clé', () => {
  it('coupure, coupure (5 s), puis « Réessayer maintenant » : trois requêtes, UNE clé, puis « Mail renvoyé à … »', async () => {
    await rendre();
    const c = carte()!; // la carte du compte (le bouton dit « Envoi… » pendant la reprise)
    await clic(boutonRenvoi());
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe('/api/admin/comptes/9/invitation');
    expect(cles('/invitation')[0]).toMatch(/^compte-renvoyer-invitation-[a-z0-9]+-[a-z0-9]+$/);
    expect(c.querySelector('[data-geste-attente="1"]')).not.toBeNull();
    expect(c.textContent).toContain('Envoi en attente — il partira automatiquement.');
    await avancer(5_100);
    expect(posts).toHaveLength(2);
    mode = 'ok';
    await clic(c.querySelector('[data-geste-reessayer]'));
    expect(posts).toHaveLength(3);
    expect(new Set(cles('/invitation')).size).toBe(1); // 🔴 la MÊME clé : jamais deux invitations
    expect(c.querySelector('.cpt-invit--ok')?.textContent).toBe('Mail renvoyé à lea@criterimmo.fr.');
    expect(c.querySelector('[data-geste-attente]')).toBeNull();
    expect(signaux).toEqual([]);
  });
});

describe('🔒 « Créer le compte » : la réponse rejouée par la garde n’a plus le mot de passe', () => {
  it('coupure puis réponse REJOUÉE (deja: true, motDePasseTemporaire nul) : la modale dit que le mot de passe ne peut plus être affiché et renvoie à « Régénérer »', async () => {
    await rendre();
    await clic(container.querySelector('[data-replier-creation]'));
    act(() => { saisir(container.querySelector('input[placeholder="Prénom"]') as HTMLInputElement, 'Essai'); saisir(container.querySelector('input[placeholder="Nom"]') as HTMLInputElement, 'REPRISE'); saisir(container.querySelector('input[placeholder="adresse e-mail"]') as HTMLInputElement, 'essai.repli@exemple.test'); });
    const form = container.querySelector('form.cpt-form')!;
    await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }); await calmer();
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe('/api/admin/comptes');
    expect(cles('/comptes')[0]).toMatch(/^compte-creer-/);
    expect(form.querySelector('[data-geste-attente="1"]')).not.toBeNull();
    mode = 'rejouee';
    await clic(form.querySelector('[data-geste-reessayer]'));
    expect(posts).toHaveLength(2);
    expect(cles('/comptes')[1]).toBe(cles('/comptes')[0]);
    const modale = document.querySelector('[role="alertdialog"] .cpt-modale')!;
    expect(modale.querySelector('[data-mot-de-passe-perdu]')?.textContent).toContain(MOT_DE_PASSE_PERDU_A_LA_REPRISE);
    expect(modale.querySelector('code')).toBeNull(); // aucun mot de passe affiché
    expect(modale.textContent).toContain('Mail d’invitation envoyé à essai.repli@exemple.test.');
  });
  it('sans coupure : la première réponse (le mot de passe en clair) s’affiche comme avant', async () => {
    mode = 'ok';
    await rendre();
    await clic(container.querySelector('[data-replier-creation]'));
    act(() => { saisir(container.querySelector('input[placeholder="Prénom"]') as HTMLInputElement, 'Essai'); saisir(container.querySelector('input[placeholder="Nom"]') as HTMLInputElement, 'DIRECT'); saisir(container.querySelector('input[placeholder="adresse e-mail"]') as HTMLInputElement, 'essai.direct@exemple.test'); });
    await act(async () => { container.querySelector('form.cpt-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }); await calmer();
    expect(document.querySelector('[role="alertdialog"] .cpt-modale code')?.textContent).toBe('Tmp-essai-0000');
    expect(document.querySelector('[data-mot-de-passe-perdu]')).toBeNull();
  });
});

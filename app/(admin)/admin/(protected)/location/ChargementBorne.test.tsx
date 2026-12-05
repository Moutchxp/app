// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { lireComplement, MOTIF_SESSION_EXPIREE } from './complementFormulaire';
import { SuiviComplements } from './SuiviComplements';

/** 🔴🔴 Arno (05/12/2026) — plus jamais de « Chargement… » infini : délai maximal, erreur dite avec « Réessayer », session expirée appelée par son nom. */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const rep = (status: number, corps: unknown) => ({ status, ok: status < 400, json: async () => { if (corps === null) throw new SyntaxError('vide'); return corps; } }) as unknown as Response;

describe('lireComplement — toujours une issue finie', () => {
  it('401 (session expirée) : « Votre session a expiré, reconnectez-vous. », jamais une panne', async () => {
    expect(await lireComplement('suivi=1', { fetch: (async () => rep(401, null)) as typeof fetch })).toEqual({ etat: 'erreur', message: MOTIF_SESSION_EXPIREE, session: true });
  });
  it('403, 500 illisible, réseau coupé, délai dépassé : une erreur DITE', async () => {
    expect((await lireComplement('suivi=1', { fetch: (async () => rep(403, null)) as typeof fetch })).etat).toBe('erreur');
    expect(await lireComplement('suivi=1', { fetch: (async () => rep(500, null)) as typeof fetch })).toEqual({ etat: 'erreur', message: 'Lecture impossible (réponse 500).', session: false });
    expect(await lireComplement('suivi=1', { fetch: (async () => { throw new TypeError('x'); }) as typeof fetch })).toMatchObject({ message: 'Lecture impossible : le serveur n’a pas répondu.' });
    const jamais = ((_u: string, init?: RequestInit) => new Promise<Response>((_r, rejeter) => { init?.signal?.addEventListener('abort', () => rejeter(new DOMException('a', 'AbortError'))); })) as typeof fetch;
    expect(await lireComplement('suivi=1', { fetch: jamais, delaiMs: 20 })).toMatchObject({ etat: 'erreur', message: 'Le serveur met trop de temps à répondre.' });
  });
});

describe('le suivi : l’erreur avec « Réessayer », la session expirée avec « Se reconnecter »', () => {
  let container: HTMLDivElement; let root: Root;
  beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
  afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
  const calmer = async () => { for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
  it('session expirée', async () => {
    global.fetch = vi.fn(async () => rep(401, null)) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    expect(container.querySelector('[data-cpls-erreur="session"]')?.textContent).toContain('Votre session a expiré, reconnectez-vous.');
    expect(container.querySelector('[data-cpls-reconnecter]')?.getAttribute('href')).toBe('/admin/login?retour=%2Fadmin%2Flocation%2Fcomplements');
    expect(container.textContent).not.toContain('Chargement…');
  });
  it('panne : le message et « Réessayer », qui relit', async () => {
    let n = 0;
    global.fetch = vi.fn(async () => { n++; return n === 1 ? rep(500, null) : rep(200, { etat: 'ok', data: { disponible: true, compteurs: { total: 0, en_attente: 0, retour_partiel: 0, completee: 0, arretee: 0, classee: 0, a_valider: 0, a_traiter: 0 }, demandes: [] } }); }) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    expect(container.querySelector('[data-cpls-erreur="lecture"]')?.textContent).toContain('Lecture impossible (réponse 500).');
    await act(async () => { (container.querySelector('[data-cpls-reessayer]') as HTMLButtonElement).click(); }); await calmer();
    expect(container.querySelector('[data-cpls-erreur]')).toBeNull();
    expect(container.querySelector('[data-cpls-compteurs]')).not.toBeNull();
  });
});

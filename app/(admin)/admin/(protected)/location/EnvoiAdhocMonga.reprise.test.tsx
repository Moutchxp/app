// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EnvoiAdhocMonga } from './EnvoiAdhocMonga';
import { listeProposee } from '../../../../lib/location/mailNouvelleLocation';
import { CHEMIN_SIGNALER_NON_ABOUTI } from '../../../../lib/gestion/envoiNonAbouti';
import { LIMITE_REPRISE_MS } from '../../../../lib/gestion/repriseEnvoi';

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) « ENVOYER » À ADHOC & MONGA — UNE CLÉ PAR CLIC ET LA REPRISE À L'ÉCRAN : « tous les gestes encore non couverts reçoivent la
 * clé par clic et la reprise automatique, sur le modèle exact du lot précédent ». La VRAIE fenêtre montée, réseau simulé et COUPÉ sous elle : trois
 * tentatives, UNE clé ; un refus du serveur n'est pas une coupure ; dix minutes : « non abouti », le signal, « Réessayer maintenant » (même clé).
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const CONFIG = [{ adresse: 'gestion@criterimmo.fr', libelle: 'Service gestion (copie de confirmation)' }, { adresse: 'laura@monga.io', libelle: 'MONGA' }];
const json = (corps: unknown, status = 200) => ({ ok: status < 400, status, json: async () => corps }) as unknown as Response;
type Mode = 'coupure' | 'frontal503' | 'ok' | 'refus';
let mode: Mode; let posts: Record<string, unknown>[]; let signaux: string[];
let container: HTMLDivElement; let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  mode = 'coupure'; posts = []; signaux = [];
  container = document.createElement('div'); container.className = 'svv-adm-root'; document.body.appendChild(container); root = createRoot(container);
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const s = String(url);
    if (init?.method === 'POST' && s.endsWith(CHEMIN_SIGNALER_NON_ABOUTI)) { signaux.push(String(init.body)); return json({ etat: 'ok', resultat: 'sans_brouillon', alerte: true }); }
    if (init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      if (mode === 'coupure') throw new TypeError('Failed to fetch');
      if (mode === 'frontal503') return { ok: false, status: 503, json: async () => { throw new SyntaxError('<html>'); } } as unknown as Response;
      if (mode === 'refus') return json({ etat: 'echec', motif: 'le bien n’est pas en gestion.' });
      return json({ etat: 'ok', data: { n: 2, envoi: { quand: '2026-12-17T10:00:00.000Z', par: 'Arnaud Jorel', destinataires: ['gestion@criterimmo.fr', 'laura@monga.io'], objet: 'Nouvelle location', mention: 'Envoyé le 17/12/2026 à 11:00 par Arnaud Jorel' } } });
    }
    return json({ etat: 'ok', data: { bailId: 536, objet: 'Nouvelle location · ESSAI', html: '<html><body>Aperçu fictif</body></html>', texte: 'x', expediteur: 'gestion@criterimmo.fr',
      destinataires: listeProposee(CONFIG, { email: 'a.jorel@sansvisavis.com', nom: 'Arnaud Jorel' }), dernierEnvoi: null, envoiPossible: true } });
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.useRealTimers(); vi.restoreAllMocks(); });

const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const avancer = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await calmer(); };
const clic = async (el: Element | null) => { expect(el, 'élément absent').not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const ouvrir = async () => { await act(async () => { root.render(createElement(EnvoiAdhocMonga, { bailId: 536 })); }); await calmer(); await clic(container.querySelector('[data-ouvrir-envoi]')); };
const cles = () => posts.map((p) => String(p.cleIdempotence));
const pied = () => container.querySelector('.eam-pied');

describe('🔴🔴 « Envoyer » : le serveur n’est pas atteint → la reprise, même clé ; une réponse → comme avant', () => {
  it('coupure, coupure (5 s), puis « Réessayer maintenant » avec le serveur revenu : trois requêtes, UNE clé, « Mail envoyé à 2 destinataires »', async () => {
    await ouvrir();
    await clic(container.querySelector('[data-envoyer]'));
    expect(posts).toHaveLength(1);
    expect(cles()[0]).toMatch(/^nouvelle-location-[a-z0-9]+-[a-z0-9]+$/);
    expect(pied()!.querySelector('[data-geste-attente="1"]')).not.toBeNull();
    expect(pied()!.textContent).toContain('Envoi en attente — il partira automatiquement.');
    expect((container.querySelector('[data-envoyer]') as HTMLButtonElement).disabled).toBe(true); // « Envoi… » : un second clic ne fait pas une seconde clé
    await avancer(5_100);
    expect(posts).toHaveLength(2);
    expect(pied()!.querySelector('[data-geste-attente="2"]')).not.toBeNull();
    mode = 'ok';
    await clic(pied()!.querySelector('[data-geste-reessayer]'));
    expect(posts).toHaveLength(3);
    expect(new Set(cles()).size).toBe(1); // 🔴 la MÊME clé à chaque tentative : jamais deux envois à ADHOC & MONGA
    expect(container.querySelector('[data-envoi-ok]')?.textContent).toBe('Mail envoyé à 2 destinataires.');
    expect(container.querySelector('[data-fenetre-envoi]')).toBeNull();
    expect(signaux).toEqual([]);
  });

  it('un 503 sans notre JSON (frontal) est une coupure : on reprend ; un REFUS du serveur n’en est pas une : « Envoi impossible » + la raison, et « Réessayer » = un nouveau clic, clé NEUVE', async () => {
    mode = 'frontal503';
    await ouvrir();
    await clic(container.querySelector('[data-envoyer]'));
    expect(pied()!.querySelector('[data-geste-attente="1"]')).not.toBeNull();
    mode = 'refus';
    await avancer(5_100);
    expect(posts).toHaveLength(2);
    expect(pied()!.querySelector('[data-geste-attente]')).toBeNull();
    expect(container.querySelector('[data-envoi-echec]')?.textContent).toContain('le bien n’est pas en gestion.');
    await avancer(60_000);
    expect(posts).toHaveLength(2);
    mode = 'ok';
    await clic(container.querySelector('[data-envoyer]')); // « Réessayer »
    expect(posts).toHaveLength(3);
    expect(cles()[2]).not.toBe(cles()[0]);
  });

  it('« Arrêter » pendant l’attente : plus rien ne repart, le motif le dit ; dix minutes sans serveur : « non abouti », le signal part, « Réessayer maintenant » reprend la MÊME clé', async () => {
    await ouvrir();
    await clic(container.querySelector('[data-envoyer]'));
    await clic(pied()!.querySelector('[data-geste-arreter]'));
    expect(container.querySelector('[data-envoi-echec]')?.textContent).toContain('même clé, jamais deux fois');
    await avancer(60_000);
    expect(posts).toHaveLength(1);
    // un nouveau clic volontaire, puis dix minutes sans serveur
    await clic(container.querySelector('[data-envoyer]'));
    expect(cles()[1]).not.toBe(cles()[0]);
    for (let i = 0; i < 12; i++) await avancer(LIMITE_REPRISE_MS / 12 + 100);
    expect(posts.length).toBeGreaterThanOrEqual(20);
    expect(new Set(cles().slice(1)).size).toBe(1);
    expect(pied()!.querySelector('[data-geste-non-abouti]')).not.toBeNull();
    expect(pied()!.textContent).toContain('Le serveur n’a pas répondu pendant 10 minutes');
    expect(signaux).toHaveLength(1);
    expect(JSON.parse(signaux[0])).toMatchObject({ cle: cles()[1], brouillonId: null, motif: 'limite', libelle: expect.stringMatching(/^Mail « Nouvelle location » à ADHOC & MONGA/) });
    mode = 'ok';
    const n = posts.length;
    await clic(pied()!.querySelector('[data-geste-reessayer]'));
    expect(posts).toHaveLength(n + 1);
    expect(cles()[n]).toBe(cles()[1]);
    expect(container.querySelector('[data-envoi-ok]')?.textContent).toBe('Mail envoyé à 2 destinataires.');
  });
});

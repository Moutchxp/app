// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BlocDemandePieces, type PieceManquante } from './BlocDemandePieces';
import { CHEMIN_SIGNALER_NON_ABOUTI } from '../../../../lib/gestion/envoiNonAbouti';
import { LIMITE_REPRISE_MS } from '../../../../lib/gestion/repriseEnvoi';

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) « ENVOYER À LA MAIRIE » (demande de pièces d'un permis) — UNE CLÉ PAR CLIC ET LA REPRISE DANS LE BLOC : le VRAI bloc monté,
 * réseau simulé et COUPÉ sous lui : trois tentatives, UNE clé ; un refus du serveur n'est pas une coupure ; dix minutes : « non abouti », le signal,
 * « Réessayer maintenant » (même clé). Aucun mail ne part : la route est simulée.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ETAT = { numDau: 'PC0930012500081', destinataire: 'urbanisme@mairie-essai.fr', repliable: true, motif: null, adresses: [], destinataireDefaut: 'urbanisme@mairie-essai.fr', historique: [] };
const MANQUANTES: PieceManquante[] = [
  { code: 'situation', libelle: 'Plan de situation (PC1)', libelleCorps: 'le plan de situation (PC1)', ordre: 20 },
  { code: 'masse', libelle: 'Plan de masse (PC2)', libelleCorps: 'le plan de masse (PC2)', ordre: 30 },
];
type Mode = 'coupure' | 'ok' | 'refus';
let mode: Mode; let posts: Record<string, unknown>[]; let signaux: string[]; let lectures = 0;
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  mode = 'coupure'; posts = []; signaux = []; lectures = 0;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const s = String(url);
    if (init?.method === 'POST' && s.endsWith(CHEMIN_SIGNALER_NON_ABOUTI)) { signaux.push(String(init.body)); return { ok: true, status: 200, json: async () => ({ etat: 'ok' }) } as unknown as Response; }
    if (init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      if (mode === 'coupure') throw new TypeError('Failed to fetch');
      if (mode === 'refus') return { ok: false, status: 422, json: async () => ({ erreur: 'l’objet est vide' }) } as unknown as Response;
      return { ok: true, status: 200, json: async () => ({ ok: true, destinataire: 'urbanisme@mairie-essai.fr' }) } as unknown as Response;
    }
    lectures += 1;
    return { ok: true, status: 200, json: async () => ETAT } as unknown as Response;
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.useRealTimers(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const avancer = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await calmer(); };
const boutonPar = (motif: RegExp): HTMLButtonElement | null => [...container.querySelectorAll('button')].find((b) => motif.test(b.textContent ?? '')) ?? null;
const clic = async (el: Element | null) => { expect(el, 'élément absent').not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const ouvrirApercu = async () => {
  await act(async () => { root.render(createElement(BlocDemandePieces, { dossierId: 12, famillesManquantes: MANQUANTES })); }); await calmer();
  await clic(boutonPar(/^Préparer le message$/));
  expect(boutonPar(/Envoyer à la mairie/)).not.toBeNull();
};
const cles = () => posts.map((p) => String(p.cleIdempotence));
const statut = () => container.querySelector('[role="status"]')?.textContent ?? null;

describe('🔴🔴 « Envoyer à la mairie » : le serveur n’est pas atteint → la reprise dans le bloc, même clé ; une réponse → comme avant', () => {
  it('coupure, coupure (5 s), puis « Réessayer maintenant » avec le serveur revenu : trois requêtes, UNE clé, « Demande envoyée à … », l’état relu', async () => {
    await ouvrirApercu();
    const lecturesAvant = lectures;
    await clic(boutonPar(/Envoyer à la mairie/));
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ dossierId: 12, familles: ['situation', 'masse'], cleIdempotence: expect.stringMatching(/^permis-demander-pieces-[a-z0-9]+-[a-z0-9]+$/) });
    expect(container.querySelector('[data-geste-attente="1"]')).not.toBeNull();
    expect(container.textContent).toContain('Envoi en attente — il partira automatiquement.');
    expect(boutonPar(/^Envoi…$/)?.disabled).toBe(true); // un second clic ne fait pas une seconde clé
    await avancer(5_100);
    expect(posts).toHaveLength(2);
    expect(container.querySelector('[data-geste-attente="2"]')).not.toBeNull();
    mode = 'ok';
    await clic(container.querySelector('[data-geste-reessayer]'));
    expect(posts).toHaveLength(3);
    expect(new Set(cles()).size).toBe(1); // 🔴 la MÊME clé à chaque tentative : jamais deux mails à la mairie
    expect(statut()).toBe('Demande envoyée à urbanisme@mairie-essai.fr.');
    expect(container.querySelector('[data-geste-attente]')).toBeNull();
    expect(boutonPar(/^Préparer le message$/)).not.toBeNull(); // retour aux cases
    expect(lectures).toBe(lecturesAvant + 1); // l'état relu après l'envoi
    expect(signaux).toEqual([]);
  });

  it('un REFUS du serveur (422) n’est pas une coupure : le motif, aucune reprise ; « Envoyer » de nouveau = un nouveau clic, clé NEUVE', async () => {
    mode = 'refus';
    await ouvrirApercu();
    await clic(boutonPar(/Envoyer à la mairie/));
    expect(posts).toHaveLength(1);
    expect(container.querySelector('[data-geste-attente]')).toBeNull();
    expect(statut()).toContain('l’objet est vide');
    await avancer(60_000);
    expect(posts).toHaveLength(1);
    mode = 'ok';
    await clic(boutonPar(/Envoyer à la mairie/));
    expect(posts).toHaveLength(2);
    expect(cles()[1]).not.toBe(cles()[0]);
  });

  it('« Arrêter » : plus rien ne repart, le motif le dit ; dix minutes sans serveur : « non abouti », le signal part (dossier n° 12), « Réessayer maintenant » garde la clé', async () => {
    await ouvrirApercu();
    await clic(boutonPar(/Envoyer à la mairie/));
    await clic(container.querySelector('[data-geste-arreter]'));
    expect(statut()).toContain('même clé, jamais deux fois');
    await avancer(60_000);
    expect(posts).toHaveLength(1);
    await clic(boutonPar(/Envoyer à la mairie/)); // un nouveau clic volontaire : clé neuve
    expect(cles()[1]).not.toBe(cles()[0]);
    for (let i = 0; i < 12; i++) await avancer(LIMITE_REPRISE_MS / 12 + 100);
    expect(posts.length).toBeGreaterThanOrEqual(20);
    expect(new Set(cles().slice(1)).size).toBe(1);
    expect(container.querySelector('[data-geste-non-abouti]')).not.toBeNull();
    expect(container.textContent).toContain('Le serveur n’a pas répondu pendant 10 minutes');
    expect(signaux).toHaveLength(1);
    expect(JSON.parse(signaux[0])).toMatchObject({ cle: cles()[1], brouillonId: null, motif: 'limite', libelle: 'Demande de pièces à la mairie (dossier n° 12)' });
    mode = 'ok';
    const n = posts.length;
    await clic(container.querySelector('[data-geste-reessayer]'));
    expect(posts).toHaveLength(n + 1);
    expect(cles()[n]).toBe(cles()[1]);
    expect(statut()).toBe('Demande envoyée à urbanisme@mairie-essai.fr.');
  });
});

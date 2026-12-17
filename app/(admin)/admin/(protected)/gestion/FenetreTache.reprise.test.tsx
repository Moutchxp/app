// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FenetreTache } from './FenetreTache';
import type { Tache } from '../../../../lib/gestion/taches';
import { CHEMIN_SIGNALER_NON_ABOUTI } from '../../../../lib/gestion/envoiNonAbouti';
import { LIMITE_REPRISE_MS } from '../../../../lib/gestion/repriseEnvoi';

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) ANNULER UNE TÂCHE (les avis aux collègues, locataires et contacts) — UNE CLÉ PAR CLIC ET LA REPRISE DANS LE RÉCAPITULATIF :
 * la VRAIE fenêtre de la tâche montée, réseau simulé et COUPÉ sous elle : « Confirmer l'annulation » → coupure → « Envoi en attente » dans le récapitulatif,
 * la 2e tentative 5 s plus tard avec la MÊME clé, « Réessayer maintenant » quand le serveur revient → la confirmation habituelle ; dix minutes : « non
 * abouti », le bouton du récapitulatif devient « Réessayer maintenant » et garde la clé.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const T = {
  id: 41, lotId: 10, lotCle: '315', adresseBien: '7 avenue de l’Union', evenement: null, objet: 'Visite', note: null, jour: '2099-01-06', heure: '10:00',
  rappels: [], etat: 'a_faire', confieeA: 1, confieeALibelle: 'Arno Jorel', creeLe: '2026-11-18T10:00:00Z', creeParLibelle: 'Arno Jorel', majLe: '2026-11-18T10:00:00Z',
  faiteLe: null, faiteParLibelle: null, annuleeLe: null, annuleeParLibelle: null, nbContacts: 0, nbPieces: 0, creePar: 1, acceptation: null, sorte: 'rdv', dureeMinutes: 30,
} as unknown as Tache;
type Mode = 'coupure' | 'ok' | 'refus';
let mode: Mode; let gestes: Record<string, unknown>[]; let signaux: string[];
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  mode = 'coupure'; gestes = []; signaux = [];
  vi.stubGlobal('fetch', vi.fn(async (u: unknown, init?: { method?: string; body?: string }) => {
    const url = String(u);
    if (init?.method === 'POST' && url.endsWith(CHEMIN_SIGNALER_NON_ABOUTI)) { signaux.push(String(init.body)); return Response.json({ etat: 'ok', resultat: 'sans_brouillon', alerte: true }); }
    if (/\/taches\/41$/.test(url) && init?.method === 'PATCH') {
      gestes.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      if (mode === 'coupure') throw new TypeError('Failed to fetch');
      if (mode === 'refus') return Response.json({ erreur: 'Cette tâche n’est plus à faire.' }, { status: 409 });
      return Response.json({ etat: 'ok', id: 41, collaborateurs: [{ destinataire: 'Cédric JULLIEN', etat: 'envoye' }], exterieurs: [], locataires: [],
        message: 'La tâche « Visite » est annulée : elle n’apparaît plus dans l’interface. 1 personne a été prévenue par mail.' });
    }
    if (/\/taches\/41$/.test(url)) return Response.json({ etat: 'ok', tache: T, traces: [], contacts: [], pieces: [] });
    if (url.includes('/taches/apercu')) return Response.json({ etat: 'ok', total: 1, collaborateurs: [{ libelle: 'Cédric JULLIEN', mail: true, motif: null }], exterieurs: [],
      texteCollaborateur: null, texteExterieur: null, editions: [], annulation: { phrase: 'La tâche disparaîtra de l’interface et les personnes ayant accepté le rendez-vous seront prévenues par mail.', locataires: [], motifLocataires: null } });
    if (url.includes('/taches/collaborateurs')) return Response.json({ etat: 'ok', collaborateurs: [{ id: 1, libelle: 'Arno Jorel' }], moi: 1 });
    if (url.includes('/biens/evenements')) return Response.json({ etat: 'ok', evenements: [] });
    if (url.includes('/taches/contacts')) return Response.json({ etat: 'ok', contacts: [] });
    return Response.json({});
  }));
  container = document.createElement('div'); container.className = 'svv-adm-root'; document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 14; i++) await Promise.resolve(); }); };
const avancer = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await calmer(); };
const clic = async (el: Element | null) => { expect(el, 'élément absent').not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const recap = () => document.querySelector('[data-fenetre-envois="recap"]');
const cles = () => gestes.map((g) => String(g.cleIdempotence));
const ouvrirAnnulation = async () => {
  await act(async () => { root.render(createElement(FenetreTache, { mode: { sorte: 'detail', id: 41 }, onFermer: () => {} })); }); await calmer(); await calmer();
  await clic(container.querySelector('[data-annuler-tache]'));
  expect(recap()).not.toBeNull();
};

describe('🔴🔴 « Confirmer l’annulation » : le serveur n’est pas atteint → la reprise dans le récapitulatif, même clé', () => {
  it('coupure, coupure (5 s), puis « Réessayer maintenant » : trois requêtes PATCH, UNE clé, puis la confirmation habituelle et la fenêtre se ferme', async () => {
    await ouvrirAnnulation();
    await clic(recap()!.querySelector('[data-confirmer-recap]'));
    expect(gestes).toHaveLength(1);
    expect(gestes[0]).toMatchObject({ geste: 'annuler', cleIdempotence: expect.stringMatching(/^tache-annuler-[a-z0-9]+-[a-z0-9]+$/) });
    const r = recap()!;
    expect(r.querySelector('[data-geste-attente="1"]')).not.toBeNull();
    expect(r.textContent).toContain('Envoi en attente — il partira automatiquement.');
    expect((r.querySelector('[data-confirmer-recap]') as HTMLButtonElement).disabled).toBe(true); // « Envoi… »
    expect(r.querySelector('[data-recap-erreur]')).toBeNull(); // aucune erreur affichée pendant l'attente : la ligne suffit
    await avancer(5_100);
    expect(gestes).toHaveLength(2);
    expect(recap()!.querySelector('[data-geste-attente="2"]')).not.toBeNull();
    mode = 'ok';
    await clic(recap()!.querySelector('[data-geste-reessayer]'));
    expect(gestes).toHaveLength(3);
    expect(new Set(cles()).size).toBe(1); // 🔴 la MÊME clé à chaque tentative : jamais deux annulations, jamais deux séries d'avis
    expect(recap()).toBeNull();
    expect(document.querySelector('[data-modale-confirmation] [data-phrase-confirmation]')?.textContent).toContain('est annulée');
    expect(signaux).toEqual([]);
  });

  it('un REFUS du serveur (409) n’est pas une coupure : le motif dans le récapitulatif, aucune reprise ; « Confirmer » de nouveau = un nouveau clic, clé NEUVE', async () => {
    mode = 'refus';
    await ouvrirAnnulation();
    await clic(recap()!.querySelector('[data-confirmer-recap]'));
    expect(recap()!.querySelector('[data-recap-erreur]')?.textContent).toContain('Cette tâche n’est plus à faire.');
    expect(recap()!.querySelector('[data-geste-attente]')).toBeNull();
    await avancer(60_000);
    expect(gestes).toHaveLength(1);
    await clic(recap()!.querySelector('[data-confirmer-recap]'));
    expect(gestes).toHaveLength(2);
    expect(cles()[1]).not.toBe(cles()[0]);
  });

  it('dix minutes sans serveur : « non abouti » dans le récapitulatif, le signal part (le libellé du geste), le bouton devient « Réessayer maintenant » et garde la MÊME clé', async () => {
    await ouvrirAnnulation();
    await clic(recap()!.querySelector('[data-confirmer-recap]'));
    for (let i = 0; i < 12; i++) await avancer(LIMITE_REPRISE_MS / 12 + 100);
    expect(gestes.length).toBeGreaterThanOrEqual(20);
    expect(new Set(cles()).size).toBe(1);
    const r = recap()!;
    expect(r.querySelector('[data-geste-non-abouti]')).not.toBeNull();
    expect(r.querySelector('[data-confirmer-recap]')?.textContent).toBe('Réessayer maintenant');
    expect(signaux).toHaveLength(1);
    expect(JSON.parse(signaux[0])).toMatchObject({ cle: cles()[0], brouillonId: null, motif: 'limite', libelle: expect.stringMatching(/^Annulation de la tâche/) });
    mode = 'ok';
    const n = gestes.length;
    await clic(r.querySelector('[data-confirmer-recap]'));
    expect(gestes).toHaveLength(n + 1);
    expect(cles()[n]).toBe(cles()[0]);
    expect(document.querySelector('[data-modale-confirmation]')).not.toBeNull();
  });
});

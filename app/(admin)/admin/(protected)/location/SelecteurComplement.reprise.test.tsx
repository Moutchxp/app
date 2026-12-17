// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SelecteurComplement } from './SelecteurComplement';
import type { SelecteurDuLot } from '../../../../lib/location/complement/selecteur';
import { CHEMIN_SIGNALER_NON_ABOUTI } from '../../../../lib/gestion/envoiNonAbouti';
import { LIMITE_REPRISE_MS } from '../../../../lib/gestion/repriseEnvoi';

/**
 * 🔴🔴 (Arno, 17/12/2026) « COMPLÉMENT PROPRIÉTAIRE » — UNE CLÉ PAR CLIC ET LA REPRISE À L'ÉCRAN : « Envoyer la demande au propriétaire » n'atteint pas le
 * serveur → la fenêtre dit « Envoi en attente — il partira automatiquement », reprend avec la MÊME clé (jamais deux demandes, jamais deux mails), « Réessayer
 * maintenant », « Arrêter » ; dix minutes : non abouti, l'administrateur prévenu, « Réessayer maintenant » (même clé). La vraie fenêtre, réseau simulé et coupé.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const PAUL = { id: 1, nom: 'DUPONT', prenom: 'Paul', civilite: 'M.', civiliteConnue: true, emails: ['paul@exemple.test'], manques: ['telephone'] };
const LU: SelecteurDuLot = { disponible: true, motifIndisponible: null, copieA: 'collegue@exemple.test', lot: { id: 9, adresse: '3 rue du Port, 92400 COURBEVOIE', famille: 'logement' },
  proprietaires: [PAUL], manquesBien: ['etage', 'ascenseur'], demandesOuvertes: [] };

type Mode = 'coupure' | 'ok' | 'echec_mail';
let mode: Mode;
let container: HTMLDivElement;
let root: Root;
let posts: string[];
/** l'en-tête de confirmation de chaque POST : « reprise » = l'hôte des confirmations se tait sur une coupure, garde ses fenêtres de succès et de refus */
let entetes: string[];
let signaux: string[];

beforeEach(() => {
  vi.useFakeTimers();
  mode = 'coupure'; posts = []; entetes = []; signaux = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'POST') {
      if (url.endsWith(CHEMIN_SIGNALER_NON_ABOUTI)) { signaux.push(String(init!.body)); return new Response(JSON.stringify({ etat: 'ok', resultat: 'sans_brouillon', alerte: true }), { status: 200 }); }
      posts.push(String(init!.body));
      entetes.push((init!.headers as Record<string, string>)['x-svav-confirmation'] ?? '(aucun)');
      if (mode === 'coupure') throw new TypeError('Failed to fetch');
      const b = JSON.parse(String(init!.body)) as Record<string, unknown>;
      if (mode === 'echec_mail') return new Response(JSON.stringify({ etat: 'echec_mail', motif: 'refus du serveur de messagerie', demandeId: 78 }), { status: 502 });
      return new Response(JSON.stringify({ etat: 'ok', data: { demandeId: 77, email: b.email, champs: b.champs, copie: true, copieA: 'collegue@exemple.test', redirige: false } }), { status: 200 });
    }
    return new Response(JSON.stringify({ etat: 'ok', data: LU }), { status: 200 });
  }));
  container = document.createElement('div'); container.className = 'svv-adm-root'; document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const calmer = async (): Promise<void> => { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); };
const avancer = async (ms: number): Promise<void> => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await calmer(); };
const monter = async (): Promise<void> => { await act(async () => { root.render(createElement(SelecteurComplement, { lotId: 9, origine: 'fiche_bien', onFermer: () => {}, onEnvoye: () => {} })); }); await calmer(); };
const $ = (sel: string): HTMLElement | null => document.querySelector(sel);
const cliquer = async (el: Element | null): Promise<void> => { expect(el, 'élément absent').not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const cleDe = (corps: string): string => (JSON.parse(corps) as { cleIdempotence: string }).cleIdempotence;
/** Coche « Étage » puis clique « Envoyer la demande au propriétaire » : la première tentative part. */
const envoyer = async (): Promise<void> => { await cliquer($('[data-csel-info="etage"]')); await cliquer($('[data-csel-envoyer]')); };

describe('🔴🔴 le serveur n’est pas atteint : la demande REPREND, même clé, et la fenêtre le dit', () => {
  it('coupure, coupure (5 s), puis « Réessayer maintenant » avec le serveur revenu : trois requêtes, UN corps (une clé), « Demande envoyée »', async () => {
    await monter();
    await envoyer();
    expect(posts).toHaveLength(1);
    expect(cleDe(posts[0])).toMatch(/^complement-creer-/);
    expect(entetes[0]).toBe('reprise');
    expect($('[data-geste-attente="1"]')).not.toBeNull();
    expect($('[data-fenetre-complement]')!.textContent).toContain('Envoi en attente — il partira automatiquement.');
    expect(($('[data-csel-envoyer]') as HTMLButtonElement).disabled).toBe(true); // un second clic n'est pas possible pendant la reprise
    await avancer(5_100);
    expect(posts).toHaveLength(2);
    expect($('[data-geste-attente="2"]')).not.toBeNull();
    mode = 'ok';
    await cliquer($('[data-geste-reessayer]'));
    expect(posts).toHaveLength(3);
    expect(new Set(posts).size).toBe(1); // 🔴 le MÊME corps, la MÊME clé : jamais deux demandes
    expect($('[data-geste-attente]')).toBeNull();
    expect($('[data-csel-envoyee]')?.textContent).toContain('Le mail est parti à paul@exemple.test');
    expect(signaux).toEqual([]);
  });

  it('un REFUS du serveur après une coupure (502 : demande créée, mail non parti) est dit comme avant, sans autre reprise', async () => {
    await monter();
    await envoyer();
    mode = 'echec_mail';
    await avancer(5_100);
    expect(posts).toHaveLength(2);
    expect($('[data-geste-attente]')).toBeNull();
    expect($('[data-csel-refus]')?.textContent).toContain('La demande n° 78 est créée, mais le mail n’est pas parti');
    await avancer(60_000);
    expect(posts).toHaveLength(2);
  });

  it('« Arrêter » pendant l’attente : rien ne repart, le motif le dit ; un nouveau clic = une nouvelle clé', async () => {
    await monter();
    await envoyer();
    await cliquer($('[data-geste-arreter]'));
    expect($('[data-geste-attente]')).toBeNull();
    expect($('[data-csel-refus]')?.textContent).toContain('Envoi arrêté');
    await avancer(60_000);
    expect(posts).toHaveLength(1);
    mode = 'ok';
    await cliquer($('[data-csel-envoyer]'));
    expect(posts).toHaveLength(2);
    expect(cleDe(posts[1])).not.toBe(cleDe(posts[0]));
    expect($('[data-csel-envoyee]')).not.toBeNull();
  });

  it('dix minutes sans serveur : la ligne « non abouti », le signal « limite » (sans brouillon, le libellé du geste), « Réessayer maintenant » reprend la MÊME clé', async () => {
    await monter();
    await envoyer();
    for (let i = 0; i < 12; i++) await avancer(LIMITE_REPRISE_MS / 12 + 100);
    expect(posts.length).toBeGreaterThanOrEqual(21);
    expect(new Set(posts).size).toBe(1);
    const cle = cleDe(posts[0]);
    expect($('[data-geste-attente]')).toBeNull();
    expect($('[data-geste-non-abouti]')).not.toBeNull();
    expect($('[data-csel-refus]')).toBeNull(); // un seul message : la ligne « non abouti »
    expect(signaux).toHaveLength(1);
    expect(JSON.parse(signaux[0])).toMatchObject({ cle, brouillonId: null, motif: 'limite', libelle: 'Demande de complément à Paul DUPONT' });
    mode = 'ok';
    const n = posts.length;
    await cliquer($('[data-geste-non-abouti] [data-geste-reessayer]'));
    expect(posts).toHaveLength(n + 1);
    expect(cleDe(posts[n])).toBe(cle);
    expect($('[data-csel-envoyee]')).not.toBeNull();
  });
});

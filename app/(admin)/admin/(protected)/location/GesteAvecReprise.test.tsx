// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { GesteNonAboutiLigne, LigneAttenteGeste, useGesteAvecReprise } from './GesteAvecReprise';
import { requeteAvecReprise } from '../../../../lib/gestion/gesteReprise';
import { nouvelleCleGeste } from '../../../../lib/gestion/gesteIdempotent';
import { CHEMIN_SIGNALER_NON_ABOUTI } from '../../../../lib/gestion/envoiNonAbouti';
import { LIMITE_REPRISE_MS } from '../../../../lib/gestion/repriseEnvoi';

/**
 * 🔴🔴 (Arno, 17/12/2026) LA REPRISE D'UN GESTE DE MAIL DE SERVICE, À L'ÉCRAN — le module partagé par la relance d'invitation, le complément et le
 * décompte, monté pour de vrai (jsdom, réseau simulé et coupé) : « 5 s, 15 s, 30 s, puis toutes les 30 s pendant 10 min, « Envoi en attente — il partira
 * automatiquement », « Réessayer maintenant », la MÊME clé à chaque tentative ; après 10 min : message clair, alerte ; fenêtre fermée pendant l'attente :
 * signal ». Les mêmes mots que le composeur.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Mode = 'coupure' | 'frontal503' | 'ok' | 'refus409';
let mode: Mode;
let corpsVus: string[];
let signaux: string[];
let balises: { url: string; corps: string }[];
let container: HTMLDivElement;
let root: Root;

/** Un écran minimal qui fait UN geste avec sa clé et montre les deux lignes partagées. */
function Harnais() {
  const g = useGesteAvecReprise();
  const [issue, setIssue] = useState('');
  const [cle, setCle] = useState<string | null>(null);
  const lancer = (cleExistante: string | null = null): void => {
    const k = cleExistante ?? nouvelleCleGeste('essai-geste');
    setCle(k);
    const corps = JSON.stringify({ action: 'essai', cleIdempotence: k });
    void g.executer({ cle: k, libelle: 'Essai à Paul DUPONT', objet: null }, async (reprise) => {
      const i = await requeteAvecReprise(() => fetch('/api/essai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps }), reprise);
      setIssue(i.issue === 'reponse' ? `reponse ${i.res.status} ${JSON.stringify(i.d)}` : i.issue);
      return i.issue === 'reponse' ? { essais: i.essais } : { reprise: i.issue, essais: i.essais };
    });
  };
  return createElement('div', null,
    createElement('button', { type: 'button', 'data-lancer': true, onClick: () => lancer() }, 'Lancer'),
    g.attente !== null ? createElement(LigneAttenteGeste, { attente: g.attente, onReessayer: g.reessayer, onArreter: g.arreter }) : null,
    g.nonAbouti !== null ? createElement(GesteNonAboutiLigne, { x: g.nonAbouti, onReessayer: () => lancer(cle) }) : null,
    createElement('output', { 'data-issue': true }, issue));
}

beforeEach(() => {
  vi.useFakeTimers();
  mode = 'coupure'; corpsVus = []; signaux = []; balises = [];
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  vi.stubGlobal('fetch', vi.fn(async (entree: unknown, init?: { method?: string; body?: string }) => {
    const url = String(entree);
    const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } });
    if (url.endsWith(CHEMIN_SIGNALER_NON_ABOUTI)) { signaux.push(String(init?.body ?? '')); return json({ etat: 'ok', resultat: 'sans_brouillon', alerte: true }); }
    corpsVus.push(String(init?.body ?? ''));
    if (mode === 'coupure') throw new TypeError('Failed to fetch');
    if (mode === 'frontal503') return new Response('<html>Service Unavailable</html>', { status: 503, headers: { 'Content-Type': 'text/html' } });
    if (mode === 'refus409') return json({ etat: 'refus', motif: 'Relance possible à 21h15.' }, 409);
    return json({ etat: 'ok', data: { fait: true } });
  }));
  vi.stubGlobal('navigator', Object.assign(Object.create(Object.getPrototypeOf(navigator)), navigator, {
    sendBeacon: vi.fn((url: string, corps: Blob) => { void corps.text().then((t) => balises.push({ url, corps: t })); return true; }),
  }));
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const avancer = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await calmer(); };
const texte = () => container.textContent ?? '';
const monter = async () => { await act(async () => { root.render(createElement(Harnais)); }); await calmer(); };
const cliquer = async (sel: string) => { const b = container.querySelector(sel) as HTMLButtonElement | null; expect(b, `bouton absent : ${sel}`).not.toBeNull(); await act(async () => { b!.click(); }); await calmer(); };
const cleDe = (corps: string): string => (JSON.parse(corps) as { cleIdempotence: string }).cleIdempotence;

describe('🔴🔴 le serveur n’est pas atteint : le geste REPREND, même clé, et l’écran le dit', () => {
  it('coupure, coupure (5 s), puis « Réessayer maintenant » avec le serveur revenu : trois requêtes, UN seul corps (une seule clé), et le geste aboutit', async () => {
    await monter();
    await cliquer('[data-lancer]');
    expect(corpsVus).toHaveLength(1);
    expect(texte()).toContain('Envoi en attente — il partira automatiquement.');
    expect(texte()).toContain('essai 1');
    expect(texte()).toContain('nouvelle tentative dans 5 s');
    expect(container.querySelector('[data-geste-attente="1"]')).not.toBeNull();
    expect(container.querySelector('[data-geste-reessayer]')?.textContent).toBe('Réessayer maintenant');
    expect(container.querySelector('[data-geste-arreter]')?.textContent).toBe('Arrêter');
    // le compte à rebours descend à la seconde
    await avancer(2_100);
    expect(texte()).toContain('nouvelle tentative dans 3 s');
    await avancer(2_900);
    expect(corpsVus).toHaveLength(2);
    expect(container.querySelector('[data-geste-attente="2"]')).not.toBeNull();
    expect(texte()).toContain('nouvelle tentative dans 15 s');
    mode = 'ok';
    await cliquer('[data-geste-reessayer]');
    expect(corpsVus).toHaveLength(3);
    expect(new Set(corpsVus).size).toBe(1); // 🔴 le MÊME corps, la MÊME clé : jamais deux gestes
    expect(container.querySelector('[data-geste-attente]')).toBeNull();
    expect(container.querySelector('[data-issue]')?.textContent).toBe('reponse 200 {"etat":"ok","data":{"fait":true}}');
    expect(signaux).toEqual([]); expect(balises).toEqual([]);
  });

  it('un 503 SANS le JSON de nos routes (serveur frontal pendant un redémarrage) est une coupure : on reprend ; un REFUS (409) ne l’est pas : dit tout de suite, sans reprise', async () => {
    mode = 'frontal503';
    await monter();
    await cliquer('[data-lancer]');
    expect(container.querySelector('[data-geste-attente="1"]')).not.toBeNull();
    await avancer(5_100);
    expect(corpsVus).toHaveLength(2);
    mode = 'refus409';
    await cliquer('[data-geste-reessayer]');
    expect(corpsVus).toHaveLength(3);
    expect(container.querySelector('[data-geste-attente]')).toBeNull();
    expect(container.querySelector('[data-issue]')?.textContent).toContain('reponse 409');
    await avancer(60_000);
    expect(corpsVus).toHaveLength(3);
  });

  it('« Arrêter » pendant l’attente : la reprise s’arrête, rien ne repart, l’écran reçoit « arret »', async () => {
    await monter();
    await cliquer('[data-lancer]');
    await cliquer('[data-geste-arreter]');
    expect(container.querySelector('[data-geste-attente]')).toBeNull();
    expect(container.querySelector('[data-issue]')?.textContent).toBe('arret');
    await avancer(60_000);
    expect(corpsVus).toHaveLength(1);
    expect(signaux).toEqual([]);
  });

  it('un nouveau clic volontaire = une nouvelle clé (deux corps distincts) ; « Réessayer maintenant » après dix minutes = la MÊME clé', async () => {
    await monter();
    await cliquer('[data-lancer]');
    await cliquer('[data-geste-arreter]');
    await cliquer('[data-lancer]');
    expect(corpsVus).toHaveLength(2);
    expect(cleDe(corpsVus[0])).not.toBe(cleDe(corpsVus[1]));
    for (let i = 0; i < 12; i++) await avancer(LIMITE_REPRISE_MS / 12 + 100);
    expect(container.querySelector('[data-geste-non-abouti]')).not.toBeNull();
    const cle = cleDe(corpsVus[1]);
    mode = 'ok';
    const n = corpsVus.length;
    await cliquer('[data-geste-non-abouti] [data-geste-reessayer]');
    expect(corpsVus).toHaveLength(n + 1);
    expect(cleDe(corpsVus[n])).toBe(cle);
    expect(container.querySelector('[data-geste-non-abouti]')).toBeNull();
  });
});

describe('🔴🔴 « après 10 min sans succès : message clair, alerte » et « onglet fermé pendant l’attente »', () => {
  it('dix minutes de coupure : la ligne « non abouti » (21 essais au moins, même clé), le signal « limite » part sans brouillon, avec le libellé du geste', async () => {
    await monter();
    await cliquer('[data-lancer]');
    const cle = cleDe(corpsVus[0]);
    for (let i = 0; i < 12; i++) await avancer(LIMITE_REPRISE_MS / 12 + 100);
    expect(corpsVus.length).toBeGreaterThanOrEqual(21);
    expect(new Set(corpsVus).size).toBe(1);
    expect(container.querySelector('[data-geste-attente]')).toBeNull();
    expect(container.querySelector('[data-geste-non-abouti]')).not.toBeNull();
    expect(texte()).toContain('Le serveur n’a pas répondu pendant 10 minutes');
    expect(texte()).toContain('L’administrateur est prévenu');
    expect(texte()).toContain('la même clé l’empêche de partir deux fois');
    expect(container.querySelector('[data-issue]')?.textContent).toBe('limite');
    expect(signaux).toHaveLength(1);
    expect(JSON.parse(signaux[0])).toMatchObject({ cle, brouillonId: null, motif: 'limite', libelle: 'Essai à Paul DUPONT', objet: null });
    expect((JSON.parse(signaux[0]) as { essais: number }).essais).toBeGreaterThanOrEqual(21);
  });

  it('pagehide pendant l’attente : le signal part par sendBeacon (motif onglet_ferme, même clé, sans brouillon) ; le démontage aussi, et la reprise s’arrête', async () => {
    await monter();
    await cliquer('[data-lancer]');
    const cle = cleDe(corpsVus[0]);
    await act(async () => { window.dispatchEvent(new Event('pagehide')); });
    await calmer();
    expect(balises).toHaveLength(1);
    expect(balises[0].url).toBe(CHEMIN_SIGNALER_NON_ABOUTI);
    expect(JSON.parse(balises[0].corps)).toMatchObject({ cle, brouillonId: null, motif: 'onglet_ferme', essais: 1, libelle: 'Essai à Paul DUPONT' });
    // un second départ (démontage) ne signale pas deux fois le même geste, mais arrête la reprise
    await act(async () => { root.unmount(); });
    root = createRoot(container);
    await calmer();
    expect(balises).toHaveLength(1);
    await avancer(60_000);
    expect(corpsVus).toHaveLength(1);
  });

  it('pas de coupure (le geste répond du premier coup) : aucune ligne, aucun signal, même si l’on quitte la page', async () => {
    mode = 'ok';
    await monter();
    await cliquer('[data-lancer]');
    expect(container.querySelector('[data-geste-attente]')).toBeNull();
    await act(async () => { window.dispatchEvent(new Event('pagehide')); });
    await calmer();
    expect(balises).toEqual([]); expect(signaux).toEqual([]);
  });
});

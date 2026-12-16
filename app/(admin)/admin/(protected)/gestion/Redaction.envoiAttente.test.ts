// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Redaction, type BrouillonEcran, type ContexteRedactionEcran } from './Redaction';
import { CHEMIN_SIGNALER_NON_ABOUTI, CLE_STOCKAGE_ENVOIS_EN_ATTENTE, lireEnvoisEnAttente } from '../../../../lib/gestion/envoiNonAbouti';
import { LIMITE_REPRISE_MS } from '../../../../lib/gestion/repriseEnvoi';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) « si la requête d'envoi n'atteint pas le serveur (pas de réponse, réseau coupé, serveur en redémarrage), ne plus
 * afficher « Envoi impossible » : réessayer automatiquement côté écran (5 s, 15 s, 30 s, puis toutes les 30 s pendant 10 min) en affichant
 * « Envoi en attente — il partira automatiquement » avec un bouton « Réessayer maintenant ». La MÊME clé unique est renvoyée à chaque tentative.
 * Après 10 min sans succès : message clair, brouillon conservé, alerte. Si l'onglet est fermé pendant l'attente, le brouillon reste marqué
 * « envoi non abouti ». » ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ CE FICHIER MONTE LE VRAI COMPOSEUR et coupe le réseau sous lui : un test qui relirait le source dirait que le mot « reprise » est écrit ; il
 * ne dirait pas qu'un clic sur « Envoyer » pendant un redémarrage du serveur finit par partir, une seule fois.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const CONTEXTE: ContexteRedactionEcran = {
  schemaPret: true, peutEnvoyer: true, jetonPresent: true, piecesDisponibles: false,
  signature: 'Service Gestion', nomExpediteur: 'Gestion', adresseGestion: 'gestion@exemple.test',
  delaiAnnulationS: 5,
};
/** Un brouillon PRÊT à partir, déjà enregistré (n° 4242) : destinataire, objet, texte. */
const PRET: BrouillonEcran = {
  id: 4242, repris: true, voie: 'nouveau', a: ['locataire@exemple.test'], cc: [], cci: [], objet: 'Essai de reprise', corps: 'Bonjour,\n\nService Gestion',
  citation: null, destinatairesApproximatifs: false, filId: null, repondALeMessageId: null,
};

type Mode = 'coupure' | 'frontal503' | 'ok' | 'refus422';
let mode: Mode;
let envois: string[];           // les corps des POST /api/admin/gestion/envois, dans l'ordre
let signaux: string[];          // les corps des POST …/envois/non-abouti (fetch)
let balises: { url: string; corps: string }[]; // les sendBeacon
let gestes: string[];
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  mode = 'coupure'; envois = []; signaux = []; balises = []; gestes = [];
  window.localStorage.clear();
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  vi.stubGlobal('fetch', vi.fn(async (entree: unknown, init?: { method?: string; body?: string }) => {
    const url = String(entree);
    const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } });
    if (init?.method === 'POST' && url.endsWith(CHEMIN_SIGNALER_NON_ABOUTI)) { signaux.push(String(init.body ?? '')); return json({ etat: 'ok', resultat: 'marque', alerte: true }); }
    if (init?.method === 'POST' && /\/api\/admin\/gestion\/envois$/.test(url)) {
      envois.push(String(init.body ?? ''));
      if (mode === 'coupure') throw new TypeError('Failed to fetch');
      if (mode === 'frontal503') return new Response('<html>Service Unavailable</html>', { status: 503, headers: { 'Content-Type': 'text/html' } });
      if (mode === 'refus422') return json({ erreur: 'Indiquez un objet.', code: 'invalide' }, 422);
      return json({ ok: true, enFile: true, fileId: 1, deja: false });
    }
    if (/\/brouillons/.test(url)) return json({ ok: true, brouillon: { id: 4242 } });
    return json({ ok: true });
  }));
  vi.stubGlobal('navigator', Object.assign(Object.create(Object.getPrototypeOf(navigator)), navigator, {
    sendBeacon: vi.fn((url: string, corps: Blob) => { void corps.text().then((t) => balises.push({ url, corps: t })); return true; }),
  }));
  document.getSelection = () => null as unknown as Selection;
});
afterEach(() => {
  act(() => { root.unmount(); }); container.remove(); vi.unstubAllGlobals(); vi.useRealTimers();
});

const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const avancer = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await calmer(); };
const texte = () => container.textContent ?? '';
const bouton = (regle: (b: HTMLButtonElement) => boolean) => [...container.querySelectorAll('button')].find(regle) ?? null;
const cliquer = async (b: HTMLButtonElement | null) => { expect(b, 'bouton absent').not.toBeNull(); await act(async () => { b!.click(); }); await calmer(); };

const monter = async () => {
  await act(async () => {
    root.render(createElement(Redaction, {
      dansFenetre: true, brouillon: PRET, contexte: CONTEXTE, onChange: () => {}, onFerme: () => {}, onEnvoye: () => {}, onGeste: (m: string) => { gestes.push(m); },
    } as never));
  });
  await calmer();
};
/** Clique « Envoyer » et laisse passer le compte à rebours : la première tentative part. */
const envoyer = async () => {
  await cliquer(bouton((b) => (b.textContent ?? '').trim().startsWith('Envoyer') && !(b.textContent ?? '').includes('quand même')));
  expect(texte()).toContain('rien n’est encore parti');
  await avancer(5_100);
};
const cleDe = (corps: string): string => (JSON.parse(corps) as { cleIdempotence: string }).cleIdempotence;

describe('🔴🔴 le serveur n’est pas atteint : l’envoi REPREND, même clé, et l’écran le dit', () => {
  it('coupure, coupure, puis « Réessayer maintenant » avec le serveur revenu : trois tentatives, UN seul corps, et le message part', async () => {
    await monter();
    await envoyer();
    expect(envois).toHaveLength(1);
    expect(texte()).toContain('Envoi en attente — il partira automatiquement');
    expect(texte()).not.toContain('Envoi impossible');
    expect(container.querySelector('[data-red-attente="1"]')).not.toBeNull();
    // retenu dans le navigateur, sans motif (la reprise court)
    const retenus = lireEnvoisEnAttente(window.localStorage);
    expect(retenus).toHaveLength(1);
    expect(retenus[0]).toMatchObject({ cle: cleDe(envois[0]), brouillonId: 4242, essais: 1, objet: 'Essai de reprise' });
    expect(retenus[0].motif).toBeUndefined();
    // 5 s plus tard (la 1re tentative est partie à la 5e seconde du compte à rebours), la deuxième, identique
    await avancer(4_700);
    expect(envois).toHaveLength(1);
    await avancer(400);
    expect(envois).toHaveLength(2);
    expect(container.querySelector('[data-red-attente="2"]')).not.toBeNull();
    // le serveur revient ; « Réessayer maintenant » n'attend pas les 15 s
    mode = 'ok';
    await cliquer(container.querySelector('[data-red-reessayer]'));
    expect(envois).toHaveLength(3);
    expect(new Set(envois).size).toBe(1); // 🔴 le MÊME corps, la MÊME clé : jamais deux mails
    expect(texte()).toContain('Message envoyé');
    expect(gestes).toContain('Message envoyé.');
    expect(window.localStorage.getItem(CLE_STOCKAGE_ENVOIS_EN_ATTENTE)).toBeNull(); // parti : oublié
    expect(signaux).toEqual([]); expect(balises).toEqual([]);
  });

  it('un 503 SANS le JSON de nos routes (serveur frontal pendant un redémarrage) est une coupure : on reprend', async () => {
    mode = 'frontal503';
    await monter();
    await envoyer();
    expect(texte()).toContain('Envoi en attente — il partira automatiquement');
    await avancer(5_100);
    expect(envois).toHaveLength(2);
  });

  it('⚠️ un REFUS du serveur (422) n’est pas une coupure : dit tout de suite, comme avant, sans aucune reprise', async () => {
    mode = 'refus422';
    await monter();
    await envoyer();
    expect(envois).toHaveLength(1);
    expect(texte()).toContain('Indiquez un objet.');
    expect(texte()).not.toContain('Envoi en attente');
    await avancer(60_000);
    expect(envois).toHaveLength(1);
    expect(window.localStorage.getItem(CLE_STOCKAGE_ENVOIS_EN_ATTENTE)).toBeNull();
  });

  it('« Garder en brouillon » arrête la reprise : retour à l’écriture, rien ne repart, et l’on dit qu’une tentative déjà reçue partirait quand même', async () => {
    await monter();
    await envoyer();
    await cliquer(container.querySelector('[data-red-garder]'));
    expect(bouton((b) => (b.textContent ?? '').trim().startsWith('Envoyer'))).not.toBeNull(); // on écrit de nouveau
    expect(gestes.some((g) => g.startsWith('Envoi arrêté') && g.includes('partira quand même'))).toBe(true);
    await avancer(60_000);
    expect(envois).toHaveLength(1);
    expect(window.localStorage.getItem(CLE_STOCKAGE_ENVOIS_EN_ATTENTE)).toBeNull();
  });
});

describe('🔴🔴 « Si l’onglet est fermé pendant l’attente, le brouillon reste marqué « envoi non abouti » »', () => {
  it('pagehide pendant l’attente : le signal part par sendBeacon (motif onglet_ferme, même clé, brouillon 4242), et l’entrée retenue porte le motif', async () => {
    await monter();
    await envoyer();
    const cle = cleDe(envois[0]);
    await act(async () => { window.dispatchEvent(new Event('pagehide')); });
    await calmer();
    expect(balises).toHaveLength(1);
    expect(balises[0].url).toBe(CHEMIN_SIGNALER_NON_ABOUTI);
    expect(JSON.parse(balises[0].corps)).toMatchObject({ cle, brouillonId: 4242, motif: 'onglet_ferme', essais: 1, objet: 'Essai de reprise' });
    const retenus = lireEnvoisEnAttente(window.localStorage);
    expect(retenus).toHaveLength(1);
    expect(retenus[0].motif).toBe('onglet_ferme'); // gardé : si le beacon n'est pas arrivé, la boîte le signalera au prochain chargement
  });

  it('la fenêtre de rédaction qui se ferme pendant l’attente signale aussi, et la reprise s’arrête', async () => {
    await monter();
    await envoyer();
    await act(async () => { root.unmount(); });
    root = createRoot(container); // pour l'afterEach
    await calmer();
    expect(balises).toHaveLength(1);
    expect(JSON.parse(balises[0].corps).motif).toBe('onglet_ferme');
    await avancer(60_000);
    expect(envois).toHaveLength(1);
  });
});

describe('🔴🔴 « Après 10 min sans succès : message clair, brouillon conservé, alerte »', () => {
  it('dix minutes de coupure : « Le message n’est pas parti », le signal « limite » part (fetch keepalive), et « Réessayer maintenant » relance avec la même clé', async () => {
    await monter();
    await envoyer();
    const cle = cleDe(envois[0]);
    for (let i = 0; i < 12; i++) await avancer(LIMITE_REPRISE_MS / 12 + 100);
    expect(container.querySelector('[data-red-non-abouti]')).not.toBeNull();
    expect(texte()).toContain('Le message n’est pas parti');
    expect(texte()).toContain('marqué « envoi non abouti »');
    expect(envois.length).toBeGreaterThanOrEqual(21);
    expect(new Set(envois).size).toBe(1);
    expect(signaux).toHaveLength(1);
    expect(JSON.parse(signaux[0])).toMatchObject({ cle, brouillonId: 4242, motif: 'limite', objet: 'Essai de reprise' });
    expect(window.localStorage.getItem(CLE_STOCKAGE_ENVOIS_EN_ATTENTE)).toBeNull(); // le serveur a reçu le signal : oublié
    // le serveur revient : « Réessayer maintenant » renvoie le même corps, et le message part
    mode = 'ok';
    const n = envois.length;
    await cliquer(container.querySelector('[data-red-reessayer]'));
    expect(envois).toHaveLength(n + 1);
    expect(cleDe(envois[n])).toBe(cle);
    expect(texte()).toContain('Message envoyé');
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BlocPreavisAccueil } from './PreavisAccueil';
import type { LignePreavisAccueil } from '../../../../lib/location/preavis';
import type { ReponseDuCollegue } from '../../../../lib/location/previsite';
import { TITRE_RELANCE_ARRETEE, TITRE_RELANCE_FAITE, TITRE_RELANCE_NON_ABOUTIE, TITRE_RELANCE_REFUSEE } from '../../../../lib/gestion/relanceInvitation';
import { CHEMIN_SIGNALER_NON_ABOUTI } from '../../../../lib/gestion/envoiNonAbouti';
import { LIMITE_REPRISE_MS } from '../../../../lib/gestion/repriseEnvoi';

/**
 * 🔴🔴 (Arno, 17/12/2026) « RELANCER L'INVITATION » — UNE CLÉ PAR CLIC ET LA REPRISE À L'ÉCRAN : « si la requête d'envoi n'atteint pas le serveur […]
 * réessayer automatiquement côté écran (5 s, 15 s, 30 s, puis toutes les 30 s pendant 10 min) […] « Envoi en attente — il partira automatiquement »,
 * « Réessayer maintenant ». La MÊME clé unique à chaque tentative (jamais de double envoi). Un nouveau clic volontaire = une nouvelle clé. »
 * Le VRAI bloc « Locataires en préavis » (l'enveloppe, sa fenêtre), réseau simulé et COUPÉ sous lui : rien ne part, rien n'est écrit.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
const refus = (statut: number, motif: string, data: unknown) => ({ ok: false, status: statut, json: async () => ({ etat: 'refus', motif, data }) }) as unknown as Response;
const frontal503 = () => ({ ok: false, status: 503, json: async () => { throw new SyntaxError('<html>Service Unavailable</html>'); } }) as unknown as Response;
const jourDans = (n: number): string => new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });

const collegue = (collaborateurId: number, libelle: string, statut: ReponseDuCollegue['statut'], o: Partial<ReponseDuCollegue> = {}): ReponseDuCollegue =>
  ({ collaborateurId, libelle, email: null, statut, motif: null, ...o });
const ligne = (cle: string, o: Partial<LignePreavisAccueil> = {}): LignePreavisAccueil => ({
  cle, lotId: 7, adresse: `${cle} rue Fictive, 92800 Puteaux`, occupationId: 11, occupationIds: [11, 12],
  locataires: [{ occupationId: 11, locataireId: 101, nom: 'BERNARD Alice' }], recuLe: '2026-10-01', dateMax: '2099-11-01', etatDesLieuxLe: null, ...o,
});
const previsite = (collegues: ReponseDuCollegue[], jour = jourDans(5)): NonNullable<LignePreavisAccueil['previsite']> =>
  ({ statut: 'programmee', rdv: { jour, heure: '14:00', dureeMinutes: 30 }, tacheId: 57, collegues, tousRefusent: false, rdvPasse: false, alerteEnvoyeeLe: null });
const lignesDEssai = (): LignePreavisAccueil[] => [
  ligne('A', { occupationIds: [555], previsite: previsite([collegue(5, 'Jean-Baptiste Pons', 'en_attente', { relance: { demandeId: 97, dernierLe: null } }),
    collegue(9, 'Claire Test', 'acceptee', { createur: true })]) }),
];

type Mode = 'coupure' | 'frontal503' | 'ok' | 'refus';
let mode: Mode;
let container: HTMLDivElement;
let root: Root;
let posts: Record<string, unknown>[];
let signaux: string[];
let lectures = 0;

beforeEach(() => {
  vi.useFakeTimers();
  mode = 'coupure'; posts = []; signaux = []; lectures = 0;
  container = document.createElement('div'); container.className = 'svv-adm-root'; document.body.appendChild(container); root = createRoot(container);
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    const s = String(u);
    if (init?.method === 'POST' && s.endsWith(CHEMIN_SIGNALER_NON_ABOUTI)) { signaux.push(String(init.body)); return ok({ resultat: 'sans_brouillon', alerte: true }); }
    if (init?.method === 'POST') {
      const corps = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push(corps);
      if (corps.action !== 'relancer-invitation') return ok({});
      if (mode === 'coupure') throw new TypeError('Failed to fetch');
      if (mode === 'frontal503') return frontal503();
      if (mode === 'refus') return refus(409, 'Relance possible à 21h15.', { cause: 'delai', possibleLe: new Date(Date.now() + 600_000).toISOString() });
      return ok({ relanceLe: new Date().toISOString(), statutAvant: 'en_attente', mail: 'envoye', objet: 'Rappel : …', agenda: '' });
    }
    if (s.includes('preavisEnCours=1')) { lectures += 1; return ok({ disponible: true, etatDesLieux: true, planification: true, previsite: true, lignes: lignesDEssai() }); }
    if (s.includes('rdvVersion=1')) return ok({ version: 'v1' });
    return ok({});
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); document.querySelectorAll('.mcf-voile').forEach((x) => x.remove()); });

const calmer = async (): Promise<void> => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const avancer = async (ms: number): Promise<void> => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await calmer(); };
async function rendre(): Promise<void> {
  await act(async () => { root.render(createElement(BlocPreavisAccueil, { gestion: true } as never)); });
  await calmer(); await calmer();
}
const enveloppe = (): HTMLButtonElement => container.querySelector('[data-relance-demande="97"]') as HTMLButtonElement;
const clic = async (el: Element | null): Promise<void> => { expect(el, 'élément absent').not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const question = () => document.querySelector('[data-modale-question]');
const fait = () => document.querySelector('[data-modale-confirmation]');
const info = () => document.querySelector('[data-modale-info-relance]');
const cles = (): string[] => posts.filter((p) => p.action === 'relancer-invitation').map((p) => String(p.cleIdempotence));
const relances = () => posts.filter((p) => p.action === 'relancer-invitation');
/** Clique l'enveloppe puis « Renvoyer » : la première tentative part. */
const renvoyer = async (): Promise<void> => { await clic(enveloppe()); await clic(question()!.querySelector('[data-confirmer-question]')); };

describe('🔴🔴 le serveur n’est pas atteint : la relance REPREND, même clé, et la fenêtre le dit', () => {
  it('coupure, coupure (5 s), puis « Réessayer maintenant » avec le serveur revenu : trois requêtes, UNE clé, « Invitation renvoyée », la liste relue', async () => {
    await rendre();
    await renvoyer();
    expect(relances()).toHaveLength(1);
    expect(cles()[0]).toMatch(/^relance-invitation-[a-z0-9]+-[a-z0-9]+$/);
    const q = question()!;
    expect(q.querySelector('[data-geste-attente="1"]')).not.toBeNull();
    expect(q.textContent).toContain('Relance en attente — il partira automatiquement.');
    expect(q.textContent).toContain('nouvelle tentative dans 5 s');
    // pendant l'attente : « Envoi… » et les deux boutons de la fenêtre inactifs (un second clic ne crée pas une seconde clé), les gestes de la reprise actifs
    expect((q.querySelector('[data-confirmer-question]') as HTMLButtonElement).disabled).toBe(true);
    expect((q.querySelector('[data-annuler-question]') as HTMLButtonElement).disabled).toBe(true);
    expect(q.querySelector('[data-geste-reessayer]')?.textContent).toBe('Réessayer maintenant');
    expect(q.querySelector('[data-geste-arreter]')?.textContent).toBe('Arrêter');
    await avancer(5_100);
    expect(relances()).toHaveLength(2);
    expect(question()!.querySelector('[data-geste-attente="2"]')).not.toBeNull();
    const avant = lectures;
    mode = 'ok';
    await clic(question()!.querySelector('[data-geste-reessayer]'));
    expect(relances()).toHaveLength(3);
    expect(new Set(cles()).size).toBe(1); // 🔴 la MÊME clé à chaque tentative : jamais deux relances
    expect(relances().every((p) => JSON.stringify(p) === JSON.stringify(relances()[0]))).toBe(true);
    expect(question()).toBeNull();
    expect(fait()!.querySelector('h2')!.textContent).toContain(TITRE_RELANCE_FAITE);
    expect(lectures).toBeGreaterThan(avant);
    expect(signaux).toEqual([]);
  });

  it('un 503 sans le JSON de nos routes (serveur frontal pendant un redémarrage) est une coupure : on reprend ; un REFUS du serveur n’est pas une coupure : dit, sans reprise', async () => {
    mode = 'frontal503';
    await rendre();
    await renvoyer();
    expect(question()!.querySelector('[data-geste-attente="1"]')).not.toBeNull();
    mode = 'refus';
    await avancer(5_100);
    expect(relances()).toHaveLength(2);
    expect(question()).toBeNull();
    expect(info()!.querySelector('h2')!.textContent).toBe(TITRE_RELANCE_REFUSEE);
    expect(info()!.textContent).toContain('Relance possible à 21h15.');
    await avancer(60_000);
    expect(relances()).toHaveLength(2);
  });

  it('« Arrêter » pendant l’attente : plus rien ne repart, la fenêtre dit « Relance arrêtée » et qu’une tentative déjà reçue partira quand même', async () => {
    await rendre();
    await renvoyer();
    await clic(question()!.querySelector('[data-geste-arreter]'));
    expect(question()).toBeNull();
    expect(info()!.querySelector('h2')!.textContent).toBe(TITRE_RELANCE_ARRETEE);
    expect(info()!.textContent).toContain('même clé, jamais deux fois');
    await avancer(60_000);
    expect(relances()).toHaveLength(1);
    // un NOUVEAU clic volontaire sur l'enveloppe : une NOUVELLE clé
    await clic(info()!.querySelector('[data-ok-info-relance]'));
    mode = 'ok';
    await renvoyer();
    expect(relances()).toHaveLength(2);
    expect(cles()[1]).not.toBe(cles()[0]);
    expect(fait()).not.toBeNull();
  });

  it('dix minutes sans serveur : « Invitation non renvoyée — serveur sans réponse », le signal « limite » part (sans brouillon, le libellé du geste), et « Réessayer maintenant » reprend la MÊME clé', async () => {
    await rendre();
    await renvoyer();
    for (let i = 0; i < 12; i++) await avancer(LIMITE_REPRISE_MS / 12 + 100);
    expect(relances().length).toBeGreaterThanOrEqual(21);
    expect(new Set(cles()).size).toBe(1);
    const cle = cles()[0];
    const q = question()!;
    expect(q.querySelector('h2')!.textContent).toBe(TITRE_RELANCE_NON_ABOUTIE);
    expect(q.textContent).toContain('Le serveur n’a pas répondu pendant 10 minutes');
    expect(q.textContent).toContain('L’administrateur est prévenu');
    expect(q.querySelector('[data-confirmer-question]')!.textContent).toBe('Réessayer maintenant');
    expect(signaux).toHaveLength(1);
    expect(JSON.parse(signaux[0])).toMatchObject({ cle, brouillonId: null, motif: 'limite', libelle: expect.stringMatching(/^Relance de l’invitation à Jean-Baptiste/) });
    mode = 'ok';
    const n = relances().length;
    await clic(q.querySelector('[data-confirmer-question]'));
    expect(relances()).toHaveLength(n + 1);
    expect(cles()[n]).toBe(cle);
    expect(fait()!.querySelector('h2')!.textContent).toContain(TITRE_RELANCE_FAITE);
  });
});

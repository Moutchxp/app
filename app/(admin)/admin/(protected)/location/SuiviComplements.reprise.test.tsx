// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SuiviComplements } from './SuiviComplements';
import { CHEMIN_SIGNALER_NON_ABOUTI } from '../../../../lib/gestion/envoiNonAbouti';
import { LIMITE_REPRISE_MS } from '../../../../lib/gestion/repriseEnvoi';
import { CLE_PIECE_DECOMPTE } from '../../../../lib/location/complement/pieces';

/**
 * 🔴🔴 (Arno, 17/12/2026) LE SUIVI « COMPLÉMENTS PROPRIÉTAIRES » — UNE CLÉ PAR CLIC ET LA REPRISE pour les gestes qui ENVOIENT un mail : « Relancer
 * maintenant », « Redemander », « Envoyer le décompte aux destinataires ». Le serveur n'est pas atteint → la ligne dit « Envoi en attente — il partira
 * automatiquement », reprend avec la MÊME clé (jamais deux mails), « Réessayer maintenant », « Arrêter » ; dix minutes : non abouti, même clé. Les gestes
 * sans mail (valider, rythme, arrêter…) restent ceux d'avant, sans clé. Le vrai écran, réseau simulé et coupé.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => new Response(JSON.stringify({ etat: 'ok', data }), { status: 200, headers: { 'Content-Type': 'application/json' } });
const demande = (id: number, statut: string, extra: Record<string, unknown> = {}) => ({ id, statut, motifArret: null, classementMotif: null, lotId: 9, proprietaireId: 1,
  proprietaire: `Paul DUPONT ${id}`, email: `p${id}@exemple.test`, adresse: '3 rue du Port, 92400 COURBEVOIE', creeLe: '2026-12-05T10:00:00Z', creePar: 'collegue', dernierMailLe: null,
  relancesFaites: 1, relancesMax: 5, rythmeJours: 2, relancesActives: true, prochaineRelanceLe: '2026-12-07T10:00:00Z', champsDemandes: ['surfaceM2'],
  champs: [{ cle: 'surfaceM2', libelle: 'Surface (m²)', etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null, valeur: null, prisEnCompte: false, prisLe: null, prisPar: null }],
  historique: [{ le: '2026-12-05T10:00:00Z', evenement: 'creation', resultat: 'ok', auteur: 'collegue', ip: null, detail: null }], commentaires: [], ...extra });
const SYNDIC = 'syndic.essai@exemple.test';
/** la demande 7 : un décompte reçu (sa rubrique proposée, sa pièce), envoyé à personne encore — le bouton « Envoyer le décompte aux destinataires » est là */
const PIECE_DECOMPTE = { id: 501, demandeId: 7, reponseId: 70, cle: CLE_PIECE_DECOMPTE, nom: '_TEST décompte 501.pdf', type: 'application/pdf', taille: 412_000,
  recuLe: '2026-12-15T09:00:00.000Z', etat: 'a_ranger', chemin: null, nomDrive: null, lien: null, motif: null, le: null, envois: [] };
const CHAMP_DECOMPTE = { cle: CLE_PIECE_DECOMPTE, libelle: 'Décompte : date de l’AGO qui l’a validé', etat: 'propose', origine: null, rempli_le: '2026-12-15T09:00:00Z', rempli_par: null,
  propose: '12/06/2026', valeur: null, prisEnCompte: false, prisLe: null, prisPar: null };

type Mode = 'coupure' | 'ok' | 'refus';
let mode: Mode;
let container: HTMLDivElement;
let root: Root;
let posts: string[];
/** l'en-tête de confirmation de chaque POST : « reprise » (l'hôte se tait sur une coupure), « propre » (l'écran confirme lui-même), ou aucun */
let entetes: string[];
let signaux: string[];
let lectures: number;

beforeEach(() => {
  vi.useFakeTimers();
  mode = 'coupure'; posts = []; entetes = []; signaux = []; lectures = 0;
  container = document.createElement('div'); container.className = 'svv-adm-root'; document.body.appendChild(container); root = createRoot(container);
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const s = String(url);
    if (init?.method === 'POST') {
      if (s.endsWith(CHEMIN_SIGNALER_NON_ABOUTI)) { signaux.push(String(init.body)); return ok({ resultat: 'sans_brouillon', alerte: true }); }
      posts.push(String(init.body));
      entetes.push((init.headers as Record<string, string>)['x-svav-confirmation'] ?? '(aucun)');
      const b = JSON.parse(String(init.body)) as Record<string, unknown>;
      if (b.action === 'vu') return ok(null);
      if (mode === 'coupure') throw new TypeError('Failed to fetch');
      if (mode === 'refus') return new Response(JSON.stringify({ etat: 'refus', motif: 'Une réponse du propriétaire est en attente de validation.' }), { status: 409 });
      return ok(null);
    }
    lectures += 1;
    return ok({ disponible: true, compteurs: { total: 2, en_attente: 2, retour_partiel: 0, completee: 0, arretee: 0, classee: 0, a_valider: 0, a_traiter: 0 },
      envoiDecompte: { disponible: true, saisi: null, automatique: false, destinataires: [{ nom: 'Syndic Essai', email: SYNDIC }] },
      demandes: [demande(1, 'en_attente'), demande(7, 'retour_partiel', { champsDemandes: [CLE_PIECE_DECOMPTE], aDemander: [], champs: [CHAMP_DECOMPTE], pieces: [PIECE_DECOMPTE] })] });
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); vi.useRealTimers(); });

const calmer = async (): Promise<void> => { await act(async () => { await vi.advanceTimersByTimeAsync(20); for (let i = 0; i < 6; i++) await Promise.resolve(); }); };
const avancer = async (ms: number): Promise<void> => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await calmer(); };
const clic = async (el: Element | null): Promise<void> => { expect(el, 'élément absent').not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const $ = (s: string): HTMLElement | null => container.querySelector(s);
const monter = async (): Promise<void> => { await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer(); await calmer(); };
const corps = (i: number): Record<string, unknown> => JSON.parse(posts[i]) as Record<string, unknown>;
const relances = (): string[] => posts.filter((p) => (JSON.parse(p) as { action: string }).action !== 'vu');

describe('🔴🔴 « Relancer maintenant » : le serveur n’est pas atteint → la ligne reprend, même clé', () => {
  it('coupure, coupure (5 s), puis « Réessayer maintenant » avec le serveur revenu : trois requêtes, UN corps (une clé), puis la liste est relue', async () => {
    await monter();
    await clic($('[data-cpls-demande="1"] [data-vgp-deplier]'));
    await clic($('[data-cpls-detail="1"] [data-cpls-relancer]'));
    expect(relances()).toHaveLength(1);
    expect(corps(posts.indexOf(relances()[0]))).toMatchObject({ demandeId: 1, action: 'relancer', cleIdempotence: expect.stringMatching(/^complement-relancer-/) });
    // l'hôte des confirmations est prévenu : il se tait sur la coupure (la ligne « en attente » la dit), il garde ses fenêtres de succès et de refus
    expect(entetes[posts.indexOf(relances()[0])]).toBe('reprise');
    const detail = $('[data-cpls-detail="1"]')!;
    expect(detail.querySelector('[data-geste-attente="1"]')).not.toBeNull();
    expect(detail.textContent).toContain('Envoi en attente — il partira automatiquement.');
    expect((detail.querySelector('[data-cpls-relancer]') as HTMLButtonElement).disabled).toBe(true); // pas de second clic pendant la reprise
    await avancer(5_100);
    expect(relances()).toHaveLength(2);
    expect($('[data-cpls-detail="1"] [data-geste-attente="2"]')).not.toBeNull();
    const avant = lectures;
    mode = 'ok';
    await clic($('[data-cpls-detail="1"] [data-geste-reessayer]'));
    expect(relances()).toHaveLength(3);
    expect(new Set(relances()).size).toBe(1); // 🔴 le MÊME corps, la MÊME clé : jamais deux mails
    expect($('[data-geste-attente]')).toBeNull();
    expect(lectures).toBeGreaterThan(avant);
    expect(signaux).toEqual([]);
  });

  it('un REFUS du serveur après une coupure est dit comme avant (le motif), sans autre reprise ; « Arrêter » pendant l’attente arrête tout', async () => {
    await monter();
    await clic($('[data-cpls-demande="1"] [data-vgp-deplier]'));
    await clic($('[data-cpls-detail="1"] [data-cpls-relancer]'));
    mode = 'refus';
    await avancer(5_100);
    expect(relances()).toHaveLength(2);
    expect($('[data-geste-attente]')).toBeNull();
    expect($('[data-cpls-detail="1"] [data-cpls-refus]')?.textContent).toBe('Une réponse du propriétaire est en attente de validation.');
    mode = 'coupure';
    await clic($('[data-cpls-detail="1"] [data-cpls-relancer]'));
    expect(relances()).toHaveLength(3);
    expect(corps(posts.indexOf(relances()[2])).cleIdempotence).not.toBe(corps(posts.indexOf(relances()[0])).cleIdempotence); // nouveau clic = nouvelle clé
    await clic($('[data-cpls-detail="1"] [data-geste-arreter]'));
    expect($('[data-geste-attente]')).toBeNull();
    expect($('[data-cpls-detail="1"] [data-cpls-refus]')?.textContent).toContain('Envoi arrêté');
    await avancer(60_000);
    expect(relances()).toHaveLength(3);
  });

  it('dix minutes sans serveur : la ligne « non abouti » (un seul message), le signal « limite » avec le libellé du geste, « Réessayer maintenant » reprend la MÊME clé', async () => {
    await monter();
    await clic($('[data-cpls-demande="1"] [data-vgp-deplier]'));
    await clic($('[data-cpls-detail="1"] [data-cpls-relancer]'));
    for (let i = 0; i < 12; i++) await avancer(LIMITE_REPRISE_MS / 12 + 100);
    expect(relances().length).toBeGreaterThanOrEqual(21);
    expect(new Set(relances()).size).toBe(1);
    const cle = String(corps(posts.indexOf(relances()[0])).cleIdempotence);
    expect($('[data-cpls-detail="1"] [data-geste-non-abouti]')).not.toBeNull();
    expect($('[data-cpls-detail="1"] [data-cpls-refus]')).toBeNull();
    expect(signaux).toHaveLength(1);
    expect(JSON.parse(signaux[0])).toMatchObject({ cle, brouillonId: null, motif: 'limite', libelle: 'Relance de la demande de complément n° 1 (Paul DUPONT 1)' });
    mode = 'ok';
    const n = relances().length;
    await clic($('[data-cpls-detail="1"] [data-geste-non-abouti] [data-geste-reessayer]'));
    expect(relances()).toHaveLength(n + 1);
    expect(corps(posts.indexOf(relances()[n])).cleIdempotence).toBe(cle);
    expect($('[data-geste-non-abouti]')).toBeNull();
  });
});

describe('🔴🔴 le décompte (« Envoyer le décompte aux destinataires ») et les gestes sans mail', () => {
  it('le décompte : une clé par clic, la reprise, le libellé du geste dans le signal', async () => {
    await monter();
    await clic($('[data-cpls-demande="7"] [data-vgp-deplier]'));
    await clic($('[data-cpls-detail="7"] [data-cpls-envoi-decompte="envoyer"]'));
    expect(relances()).toHaveLength(1);
    expect(corps(posts.indexOf(relances()[0]))).toMatchObject({ demandeId: 7, action: 'envoi_decompte', cleIdempotence: expect.stringMatching(/^complement-envoi_decompte-/) });
    expect($('[data-cpls-detail="7"] [data-geste-attente="1"]')).not.toBeNull();
    mode = 'ok';
    await clic($('[data-cpls-detail="7"] [data-geste-reessayer]'));
    expect(relances()).toHaveLength(2);
    expect(new Set(relances()).size).toBe(1);
    expect($('[data-geste-attente]')).toBeNull();
  });

  it('un geste SANS mail (« Rythme » : enregistrer) ne porte pas de clé et ne reprend pas : le serveur injoignable est dit tout de suite, comme avant', async () => {
    await monter();
    await clic($('[data-cpls-demande="1"] [data-vgp-deplier]'));
    // le panneau « Rythme » s'ouvre par son bouton (le texte), puis « Enregistrer le rythme »
    const rythme = [...container.querySelectorAll('[data-cpls-detail="1"] button')].find((b) => (b.textContent ?? '').trim() === 'Rythme') ?? null;
    await clic(rythme);
    await clic($('[data-cpls-detail="1"] [data-cpls-enregistrer-rythme]'));
    const geste = relances().map((p) => JSON.parse(p) as Record<string, unknown>).find((p) => p.action === 'rythme');
    expect(geste).toBeDefined();
    expect(geste!.cleIdempotence).toBeUndefined();
    expect(entetes[posts.findIndex((p) => (JSON.parse(p) as { action: string }).action === 'rythme')]).toBe('(aucun)'); // l'hôte annonce, comme avant
    expect($('[data-geste-attente]')).toBeNull();
    expect($('[data-cpls-detail="1"] [data-cpls-refus]')?.textContent).toBe('Le serveur n’a pas répondu : rien n’a été modifié.');
    await avancer(60_000);
    expect(relances().filter((p) => (JSON.parse(p) as { action: string }).action === 'rythme')).toHaveLength(1);
  });
});

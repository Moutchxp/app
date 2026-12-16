// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BandeauEnvois } from './BandeauEnvois';

/**
 * 🔴🔴 Arno (16/12/2026) — « Écran : pour la personne qui écrit, états clairs et sans jargon : « Envoi en cours » → « Envoyé à 14h32 » ; ou « Envoi en
 * attente — il partira automatiquement » avec l'heure de la prochaine tentative et un bouton « Réessayer maintenant ». Une liste « En attente d'envoi »
 * visible dans la boîte (compteur). Aucun mail perdu, aucun message d'erreur technique brut. » Routes simulées : rien n'est écrit, rien ne part.
 */
let container: HTMLDivElement; let root: Root; let appels: { url: string; init?: RequestInit }[]; let reponse: Record<string, unknown>;
const t = (h: number, m: number) => new Date(Date.UTC(2026, 11, 16, h - 1, m)).toISOString(); // Paris = UTC + 1 en décembre
const ligne = (o: Record<string, unknown> = {}) => ({
  id: 7, filId: 3, objet: 'Relance loyer', destinataires: ['locataire@exemple.test'], etat: 'attente', demandeLe: t(14, 30), cause: null,
  brouillonId: 42, essais: 0, prochaineTentativeLe: null, termineLe: null, ...o,
});
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); appels = [];
  reponse = { etat: 'ok', lignes: [], enAttente: 0, ignorable: true, maintenant: t(14, 31) };
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    appels.push({ url: String(u), init });
    return { status: 200, json: async () => reponse } as Response;
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); }); };
const rendre = async () => { await act(async () => { root.render(createElement(BandeauEnvois, {})); }); await calmer(); };
const texte = (sel: string) => container.querySelector(sel)?.textContent ?? null;

describe('🔴🔴 le bandeau des envois : états clairs, compteur, « Réessayer maintenant »', () => {
  it('rien à dire : rien n’est affiché', async () => {
    await rendre();
    expect(container.querySelector('.bev-envois')).toBeNull();
  });

  it('« Envoi en cours » (neutre), puis « Envoyé à 14h32 » (vert) — sans cause, sans bouton', async () => {
    reponse = { ...reponse, lignes: [ligne()] };
    await rendre();
    expect(texte('[data-bev-mot]')).toBe('Envoi en cours');
    expect(container.querySelector('[data-bev-ton="neutre"]')).not.toBeNull();
    expect(container.querySelector('[data-bev-reessayer]')).toBeNull();
    reponse = { ...reponse, lignes: [ligne({ etat: 'envoye', termineLe: t(14, 32) })] };
    await act(async () => { root.render(createElement(BandeauEnvois, { filId: 3 })); }); await calmer();
    expect(texte('[data-bev-mot]')).toBe('Envoyé à 14h32');
    expect(container.querySelector('[data-bev-ton="vert"]')).not.toBeNull();
  });

  it('🔴 une tentative a échoué : « Envoi en attente », orange, la cause en français, la prochaine tentative, et « Réessayer maintenant » ; le compteur en tête', async () => {
    reponse = { ...reponse, enAttente: 2, lignes: [ligne({ essais: 2, cause: 'Gmail a refusé l’envoi : HTTP 429.', prochaineTentativeLe: t(14, 35) })] };
    await rendre();
    expect(texte('[data-bev-compteur]')).toBe('2 mails en attente d’envoi');
    expect(texte('[data-bev-mot]')).toBe('Envoi en attente');
    expect(container.querySelector('[data-bev-ton="orange"]')).not.toBeNull();
    expect(texte('[data-bev-cause]')).toBe('Gmail a refusé l’envoi : HTTP 429.');
    expect(texte('[data-bev-note]')).toBe('Il partira automatiquement — prochaine tentative à 14h35.');
    expect(texte('[data-bev-reessayer]')).toBe('Réessayer maintenant');
    expect(container.textContent).not.toContain('Brouillons'); // plus de retour en brouillon : on ne le dit plus
  });

  it('🔴 « Réessayer maintenant » envoie PATCH { id, reessayer: true }, dit tout de suite « Nouvelle tentative lancée. », puis relit', async () => {
    reponse = { ...reponse, enAttente: 1, lignes: [ligne({ essais: 2, cause: 'x', prochaineTentativeLe: t(14, 35) })] };
    await rendre();
    const avant = appels.length;
    await act(async () => { (container.querySelector('[data-bev-reessayer]') as HTMLButtonElement).click(); }); await calmer();
    const patch = appels.find((a) => a.init?.method === 'PATCH')!;
    expect(patch.url).toBe('/api/admin/gestion/envois-en-cours');
    expect(JSON.parse(String(patch.init!.body))).toEqual({ id: 7, reessayer: true });
    expect(appels.length).toBeGreaterThan(avant + 1); // la relecture suit
    // la relecture rend la même ligne (la file ne l'a pas encore reprise) : le mot « lancée » tient jusqu'à ce que la base dise autre chose
    expect(texte('[data-bev-note]')).toBe('Nouvelle tentative lancée.');
    expect(container.querySelector('[data-bev-reessayer]')).toBeNull(); // pas de second clic possible tant que la relance court
    // la file a repris la ligne (une tentative de plus) et a de nouveau échoué : la vérité de la base revient, bouton compris
    reponse = { ...reponse, lignes: [ligne({ essais: 3, cause: 'Gmail a refusé l’envoi : HTTP 429.', prochaineTentativeLe: t(14, 36) })] };
    await act(async () => { root.render(createElement(BandeauEnvois, { filId: 3 })); }); await calmer();
    expect(texte('[data-bev-note]')).toBe('Il partira automatiquement — prochaine tentative à 14h36.');
    expect(texte('[data-bev-reessayer]')).toBe('Réessayer maintenant');
  });

  it('🔴 au-delà de 30 min d’attente : ROUGE — la pastille rouge de la boîte', async () => {
    reponse = { ...reponse, enAttente: 1, maintenant: t(15, 5), lignes: [ligne({ essais: 12, cause: 'x', prochaineTentativeLe: t(15, 7) })] };
    await rendre();
    expect(container.querySelector('[data-bev-ton="rouge"]')).not.toBeNull();
    expect(texte('[data-bev-mot]')).toBe('Envoi en attente');
  });

  it('les lignes d’AVANT ce lot (« Non envoyé ») gardent leur cause, « Rouvrir le brouillon » et « Ignorer »', async () => {
    const onRouvrir = vi.fn();
    reponse = { ...reponse, lignes: [ligne({ etat: 'echec', essais: 1, cause: 'ancienne cause' })] };
    await act(async () => { root.render(createElement(BandeauEnvois, { onRouvrir })); }); await calmer();
    expect(texte('[data-bev-mot]')).toBe('Non envoyé');
    expect(container.querySelector('[data-bev-ton="rouge"]')).not.toBeNull();
    expect([...container.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Rouvrir le brouillon', 'Ignorer']);
    expect(container.textContent).toContain('Le message est retourné dans les Brouillons.');
    await act(async () => { (container.querySelector('button') as HTMLButtonElement).click(); });
    expect(onRouvrir).toHaveBeenCalledWith(42);
  });

  it('une erreur de lecture laisse l’affichage tel quel (on n’efface pas une alerte sur un hoquet de réseau)', async () => {
    reponse = { ...reponse, enAttente: 1, lignes: [ligne({ essais: 1, cause: 'x' })] };
    await rendre();
    expect(texte('[data-bev-mot]')).toBe('Envoi en attente');
    reponse = { etat: 'erreur', lignes: [] };
    await act(async () => { (container.querySelector('[data-bev-reessayer]') as HTMLButtonElement).click(); }); await calmer();
    expect(texte('[data-bev-mot]')).toBe('Envoi en attente');
  });
});

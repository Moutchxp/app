// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { GestionVue } from './GestionVue';

/**
 * ══ 🔴🔴 Arno (02/12/2026, 01h11, retrait accordé pour CES TROIS écrans de la Gestion) — « supprime le bloc sur les pages "Assurance locataire",
 * "Assurance PNO" et "Taxe foncière" », exactement comme sur « Entretiens » : ni « Courrier de gestion locative… », ni « Dernière relève… » et ses
 * boutons (Relever maintenant, Rafraîchir, Annuaire, À rattacher), ni « relève automatique arrêtée », ni « Copie des pièces vers le Drive ».
 * « ← Retour à la Gestion » reste ; l'écran Gestion (la boîte) et les autres écrans gardent EXACTEMENT ce qu'ils avaient.
 * Le VRAI écran, routes simulées : rien ne part, rien n'est écrit.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const il = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
// La relève arrêtée depuis 5 h (→ l'alerte rouge) et une copie arrêtée volontairement (→ la ligne « à reprendre »).
const ECRAN = {
  file: [], filsTotal: 0, fenetreJours: 30, filsTropAnciens: 0, sansSuite: [], sansSuiteTotal: 0,
  evenements: [], evenementsTotal: 0, evenementsOuverts: 0, messagesCaptures: 56000, messagesExclus: 120,
  derniereReleveLe: il(5), dernierMailLe: il(5),
  veille: { derniereLe: il(5), resultat: 'ok', erreur: null, intervalleS: 60, toleranceIntervalles: 10 },
  suite: { resultat: null, detail: null, ms: null },
  copie: { derniere: { id: 4, resultat: 'arret', termineLe: il(30), motifArret: 'limite atteinte', echecs: 0, piecesCopiees: 10, vivant: false }, restantes: 1234, motifs: [] },
};
let container: HTMLDivElement;
let root: Root;
let ecrits: string[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  ecrits = [];
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if ((init?.method ?? 'GET') !== 'GET') ecrits.push(u);
    const rep = (j: unknown) => ({ ok: true, json: async () => j }) as unknown as Response;
    if (u.includes('/empreinte')) return rep({ messageMax: 1 });
    if (/suivi(AssuranceLocataire|AssurancePno|TaxeFonciere)=1/.test(u)) return rep({ etat: 'ok', data: { aujourdhui: '2026-12-02', lignes: [], disponible: true, realisationDisponible: true, pastille: 0, depasse: 0 } });
    if (/pastille(AssuranceLocataire|AssurancePno|TaxeFonciere|Entretiens)=1/.test(u)) return rep({ etat: 'ok', data: { pastille: 0, depasse: 0 } });
    if (u.includes('vingtPourcent=1')) return rep({ etat: 'ok', data: { aujourdhui: '2026-11-25', lignes: [], manquantes: [], faites: [] } });
    if (u.includes('/coproprietes/liste')) return rep({ etat: 'ok', data: { lignes: [] } });
    if (u.includes('/coproprietes/officielles')) return rep({ etat: 'ok', data: { lignes: {} } });
    if (u.includes('/coproprietes/regroupement')) return rep({ etat: 'ok', data: { groupes: [] } });
    if (u.includes('/boite')) return rep({ lignes: [], suivant: null, total: null, comptes: {} });
    if (u.includes('/syndics')) return rep({ syndics: [] });
    return rep(ECRAN);
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });

const calmer = async () => { await act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); }); };
const monter = async (adresse: string) => {
  window.history.replaceState(null, '', `/admin/gestion${adresse}`);
  await act(async () => { root.render(createElement(GestionVue)); });
  await calmer();
};
const boutons = () => [...container.querySelectorAll('button')].map((b) => (b.textContent ?? '').trim());
const styles = () => [...container.querySelectorAll('style')].map((s) => s.textContent ?? '');
const texte = () => container.textContent ?? '';
const MASQUE_EN_TETE = '.gst-page > .svv-page-head{display:none}';

const SUIVIS = [['assurance_locataire', 'Assurance locataire'], ['assurance_pno', 'Assurance PNO'], ['taxe_fonciere', 'Taxe foncière']] as const;

describe('🔴🔴 « Assurance locataire », « Assurance PNO », « Taxe foncière » de la Gestion : plus aucun élément du bloc d’état', () => {
  it.each(SUIVIS)('« %s » : la feuille qui masque l’en-tête, ni relève ni ses boutons, ni alerte, ni ligne Drive', async (e) => {
    await monter(`?ecran=${e}`);
    expect(styles()).toContain(MASQUE_EN_TETE);
    expect(container.querySelector('.gst-bandeau')).toBeNull();
    for (const mot of ['Relever maintenant', 'Rafraîchir', 'Annuaire', 'À rattacher']) expect(boutons()).not.toContain(mot);
    expect(texte()).not.toMatch(/Dernière relève|messages en base|Courrier de gestion locative/);
    expect(texte()).not.toMatch(/relève automatique est arrêtée/i);
    expect(texte()).not.toContain('Copie des pièces vers le Drive');
    expect(container.querySelector('.gst-veille')).toBeNull();
  });
  it.each(SUIVIS)('« %s » : l’écran est là et commence par « ← Retour à la Gestion » ; rien n’est écrit', async (e, titre) => {
    await monter(`?ecran=${e}`);
    const ecran = container.querySelector(`[data-ecran-gestion-suivi="${e}"]`)!;
    expect(ecran).not.toBeNull();
    expect(ecran.querySelector('[data-retour-gestion]')?.textContent).toBe('← Retour à la Gestion');
    expect(texte()).toContain(titre);
    expect(ecrits).toEqual([]);
  });
});

describe('🔴 l’écran Gestion et les autres écrans ne changent pas', () => {
  it('la boîte (accueil) : aucune feuille du lot, l’alerte de relève reste', async () => {
    await monter('');
    expect(styles()).not.toContain(MASQUE_EN_TETE);
    expect(texte()).toMatch(/relève automatique est arrêtée/i);
  });
  it.each(['a_trier', 'adresses_a_verifier'])('« %s » garde tout le bloc : relève, boutons, alerte, ligne Drive', async (e) => {
    await monter(`?ecran=${e}`);
    expect(styles()).not.toContain(MASQUE_EN_TETE);
    expect(container.querySelector('.gst-bandeau')).not.toBeNull();
    for (const mot of ['Relever maintenant', 'Rafraîchir', 'Annuaire']) expect(boutons()).toContain(mot);
    expect(texte()).toContain('Copie des pièces vers le Drive à reprendre');
  });
});

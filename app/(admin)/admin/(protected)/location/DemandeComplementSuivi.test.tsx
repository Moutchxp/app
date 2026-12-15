// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BoutonDemandeComplement } from './DemandeComplementSuivi';
import { SuiviComplements } from './SuiviComplements';

/**
 * 🔴🔴 Arno (14/12/2026) — « depuis l'écran Compléments propriétaires, avec un bouton "Faire une demande de complément propriétaire" : on sélectionne le
 * propriétaire via un champ de recherche habituel (filtre à chaque caractère, comme l'annuaire) ; s'il a plusieurs biens, on sélectionne le bien ; puis
 * on affiche les informations manquantes avec le fonctionnement décrit. » Monté pour de vrai (jsdom, réseau simulé).
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const RECHERCHE = [{ id: 5, titre: 'DUPONT Paul', detail: '06 11 22 33 44 · paul@exemple.test' }, { id: 6, titre: 'DUPUIS Léa', detail: null }];
const BIENS: Record<number, unknown[]> = {
  5: [{ id: 12, adresse: '7 rue A, 92400 COURBEVOIE', type: 'Logement — Appartement' }],
  6: [{ id: 13, adresse: '9 rue B, 92400 COURBEVOIE', type: 'Parking — Box simple' }, { id: 14, adresse: '11 rue C, 75001 PARIS', type: 'Local — Bureaux' }],
};
const selecteur = (lot: number) => ({ disponible: true, motifIndisponible: null, copieA: null, lot: { id: lot, adresse: `Bien ${lot}`, famille: 'logement' },
  proprietaires: [{ id: 9, nom: 'AUTRE', prenom: 'Zoé', civilite: 'Mme', civiliteConnue: true, emails: ['zoe@exemple.test'], manques: [] },
    { id: 5, nom: 'DUPONT', prenom: 'Paul', civilite: 'M.', civiliteConnue: true, emails: ['paul@exemple.test'], manques: ['telephone'] },
    { id: 6, nom: 'DUPUIS', prenom: 'Léa', civilite: 'Mme', civiliteConnue: true, emails: ['lea@exemple.test'], manques: [] }],
  manquesBien: ['etage'], demandesOuvertes: [] });

let container: HTMLDivElement;
let root: Root;
let gets: string[];
let posts: Record<string, unknown>[];
const rep = (data: unknown): Response => new Response(JSON.stringify({ etat: 'ok', data }), { status: 200 });
beforeEach(() => {
  gets = []; posts = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'POST') {
      const b = JSON.parse(String(init!.body)) as Record<string, unknown>; posts.push(b);
      return rep({ demandeId: 90, email: b.email, champs: b.champs, copie: false, copieA: null, redirige: false });
    }
    gets.push(url);
    const u = new URL(url, 'http://localhost');
    if (u.searchParams.has('proprietairesRecherche')) return rep(RECHERCHE.filter((r) => r.titre.toLowerCase().startsWith(u.searchParams.get('proprietairesRecherche')!.toLowerCase())));
    if (u.searchParams.has('biensProprietaire')) return rep(BIENS[Number(u.searchParams.get('biensProprietaire'))] ?? []);
    if (u.searchParams.get('selecteur') === '1') return rep(selecteur(Number(u.searchParams.get('lot'))));
    if (u.searchParams.get('suivi') === '1') {
      return rep({ disponible: true, compteurs: { total: 2, en_attente: 1, retour_partiel: 0, completee: 1, arretee: 0, classee: 0, a_valider: 0, a_traiter: 1 }, demandes: [] });
    }
    return rep(null);
  }));
  container = document.createElement('div'); container.className = 'svv-adm-root'; document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.unstubAllGlobals(); });

const calmer = async (ms = 0): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 12; i++) await Promise.resolve(); }); };
const $ = (sel: string): HTMLElement | null => document.querySelector(sel);
const cliquer = async (el: Element | null): Promise<void> => { await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const taper = async (v: string): Promise<void> => {
  const e = $('[data-csel-recherche]') as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); });
  await calmer(260); await calmer();
};
const onEnvoye = vi.fn();

describe('🔴 « Faire une demande de complément propriétaire » : ① le propriétaire, ② le bien, ③ les informations', () => {
  it('la recherche se filtre à chaque caractère (dès le 2ᵉ) ; un seul bien : choisi d’office ; le sélecteur, ce propriétaire pour destinataire ; l’envoi', async () => {
    await act(async () => { root.render(createElement(BoutonDemandeComplement, { onEnvoye })); });
    const bouton = $('[data-cpls-faire-demande]') as HTMLButtonElement;
    expect(bouton.textContent).toBe('Faire une demande de complément propriétaire');
    await cliquer(bouton);
    expect($('[data-fenetre-complement="recherche"] h2')?.textContent).toBe('Faire une demande de complément propriétaire');
    await taper('d');
    expect(gets.some((g) => g.includes('proprietairesRecherche'))).toBe(false);
    await taper('du');
    expect(gets.filter((g) => g.includes('proprietairesRecherche'))).toEqual(['/api/admin/location?proprietairesRecherche=du']);
    expect([...document.querySelectorAll('[data-csel-proprietaire]')].map((b) => b.textContent)).toEqual(['DUPONT Paul06 11 22 33 44 · paul@exemple.test', 'DUPUIS Léa']);
    await taper('dupo');
    expect([...document.querySelectorAll('[data-csel-proprietaire]')].map((b) => (b as HTMLElement).dataset.cselProprietaire)).toEqual(['5']);
    await cliquer($('[data-csel-proprietaire="5"]'));
    await calmer();
    // un seul bien : choisi d'office → le sélecteur de CE bien, DUPONT présélectionné (un autre copropriétaire existe)
    expect(gets).toContain('/api/admin/location/complement?biensProprietaire=5');
    expect(gets).toContain('/api/admin/location/complement?selecteur=1&lot=12');
    expect($('[data-csel-choisi]')?.textContent).toContain('Propriétaire : DUPONT Paul · Bien : 7 rue A, 92400 COURBEVOIE (Logement — Appartement)');
    expect(($('[data-csel-destinataire="5"]') as HTMLInputElement).checked).toBe(true);
    expect([...document.querySelectorAll('[data-csel-info]')].map((c) => (c as HTMLElement).dataset.cselInfo)).toEqual(['telephone', 'etage']);
    await cliquer($('[data-csel-info="etage"]'));
    await cliquer($('[data-csel-envoyer]'));
    expect(posts).toEqual([expect.objectContaining({ action: 'creer', lotId: 12, destinataire: { id: 5 }, email: 'paul@exemple.test', champs: ['etage'], origine: 'ecran_complements' })]);
    expect(onEnvoye).toHaveBeenCalledTimes(1);
    expect($('[data-csel-envoyee="90"]')).not.toBeNull();
  });
  it('plusieurs biens : la liste (adresse et type) ; on en choisit un ; « Changer » y revient', async () => {
    await act(async () => { root.render(createElement(BoutonDemandeComplement, { onEnvoye })); });
    await cliquer($('[data-cpls-faire-demande]'));
    await taper('dupu');
    await cliquer($('[data-csel-proprietaire="6"]'));
    await calmer();
    expect([...document.querySelectorAll('[data-csel-bien-choix]')].map((b) => b.textContent)).toEqual(['9 rue B, 92400 COURBEVOIEParking — Box simple', '11 rue C, 75001 PARISLocal — Bureaux']);
    expect(gets.some((g) => g.includes('selecteur=1'))).toBe(false);
    await cliquer($('[data-csel-bien-choix="14"]'));
    await calmer();
    expect(gets).toContain('/api/admin/location/complement?selecteur=1&lot=14');
    expect(($('[data-csel-destinataire="6"]') as HTMLInputElement).checked).toBe(true);
    await cliquer($('[data-csel-changer]'));
    expect(document.querySelectorAll('[data-csel-bien-choix]')).toHaveLength(2);
  });
  it('un propriétaire sans bien dans le portefeuille : dit', async () => {
    RECHERCHE.push({ id: 7, titre: 'DURAND Max', detail: null });
    try {
      await act(async () => { root.render(createElement(BoutonDemandeComplement, { onEnvoye })); });
      await cliquer($('[data-cpls-faire-demande]'));
      await taper('dur');
      await cliquer($('[data-csel-proprietaire="7"]'));
      await calmer();
      expect($('[data-csel-aucun-bien]')?.textContent).toBe('Ce propriétaire n’a aucun bien dans le portefeuille : il n’y a rien à lui demander pour un bien.');
    } finally { RECHERCHE.pop(); }
  });
});

describe('🔴 sa place : en haut de l’écran Compléments ; une demande envoyée relit la liste', () => {
  it('le bouton sous le compteur ; après l’envoi, le suivi se relit (« Sollicité en cours », la ligne « En attente »)', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer(10); await calmer(10);
    const total = $('[data-cpls-compteur="en_cours"]') as HTMLElement;
    const bouton = $('[data-cpls-faire-demande]') as HTMLElement;
    expect(total.textContent).toBe('Sollicité en cours : 2');
    expect(bouton.textContent).toBe('Faire une demande de complément propriétaire');
    expect(total.compareDocumentPosition(bouton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const lecturesSuivi = (): number => gets.filter((g) => g.includes('suivi=1')).length;
    const avant = lecturesSuivi();
    await cliquer(bouton);
    await taper('dupo');
    await cliquer($('[data-csel-proprietaire="5"]'));
    await calmer();
    await cliquer($('[data-csel-info="telephone"]'));
    await cliquer($('[data-csel-envoyer]'));
    await calmer(10);
    expect(posts).toHaveLength(1);
    expect(lecturesSuivi()).toBeGreaterThan(avant);
  });
});

/* 🔴 (14/12/2026) l'historique de la ligne dit d'où la demande est partie. */
describe('🔴 la provenance, dans l’historique de la ligne', () => {
  it('« Demande créée · … · depuis la fiche du bien »', async () => {
    const d = { id: 31, statut: 'en_attente', motifArret: null, classementMotif: null, lotId: 12, proprietaireId: 5, proprietaire: 'Paul DUPONT', email: 'paul@exemple.test',
      adresse: '7 rue A, 92400 COURBEVOIE', creeLe: '2026-12-14T09:00:00Z', creePar: 'collegue', dernierMailLe: '2026-12-14T09:00:00Z', relancesFaites: 0, relancesMax: 5, rythmeJours: 2,
      relancesActives: true, prochaineRelanceLe: '2026-12-16T09:00:00Z', champsDemandes: ['etage'],
      champs: [{ cle: 'etage', libelle: 'Étage', etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null, valeur: null, prisEnCompte: false, prisLe: null, prisPar: null }],
      historique: [{ le: '2026-12-14T09:00:00Z', evenement: 'creation', resultat: 'ok', auteur: 'collegue', ip: null, detail: { champs: ['etage'], origine: 'fiche_bien' } }],
      commentaires: [] };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      gets.push(url);
      return rep({ disponible: true, compteurs: { total: 1, en_attente: 1, retour_partiel: 0, completee: 0, arretee: 0, classee: 0, a_valider: 0, a_traiter: 1 }, demandes: [d] });
    }));
    window.history.pushState({}, '', '/admin/location/complements?demande=31');
    try {
      await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer(10); await calmer(10);
      await cliquer(document.querySelector('[data-cpls-demande="31"] [data-cpls-ouvrir-historique]'));
      expect(document.querySelector('[data-cpls-demande="31"] [data-cpls-historique] li')?.textContent).toMatch(/— Demande créée · collegue · depuis la fiche du bien$/);
    } finally { window.history.pushState({}, '', '/'); }
  });
});

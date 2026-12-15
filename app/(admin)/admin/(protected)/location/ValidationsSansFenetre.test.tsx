// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, Fragment } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ConfirmationsEnregistrement } from './ConfirmationsEnregistrement';
import { SuiviComplements } from './SuiviComplements';
import { LigneComplementsProprietaire, ValeursProprietaireFiche } from './ComplementsProprietaireFiche';
import { BadgeEnregistre, MOT_ENREGISTRE, useRetourEnregistre } from './RetourEnregistre';
import { ENTETE_CONFIRMATION, requeteAConfirmer } from '../../../../lib/location/confirmationEnregistrement';

/**
 * 🔴🔴 Arno (15/12/2026, 23h52) — « À chaque fois que je valide une information dans les infos envoyées par un propriétaire, je vois apparaître une modale
 * de validation, c'est pénible. » Après « Valider », « Refuser », « Tout valider » : plus de fenêtre « ✓ Modification enregistrée / Fermer » (l'hôte des
 * confirmations, le vrai, est monté) ; « ✓ Enregistré » près de la ligne, qui disparaît seul, annoncé aux lecteurs d'écran. Les autres gestes : inchangés.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { 'Content-Type': 'application/json' } });
const champ = (cle: string, libelle: string, x: Record<string, unknown>) => ({ cle, libelle, etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null,
  valeur: null, prisEnCompte: false, prisLe: null, prisPar: null, ...x });
const CHAMPS = [
  champ('etage', 'Étage', { etat: 'rempli_agence', origine: 'agence', rempli_le: '2026-12-05T11:00:00Z', rempli_par: 'collegue', valeur: '3', saisie: { etage: '3' } }),
  champ('idFiscal', 'Identifiant fiscal du bien', { etat: 'recu', origine: 'proprietaire', rempli_le: '2026-12-04T11:00:00Z', propose: '123456789012', valeur: '123456789012',
    saisie: { idFiscal: '123456789012' } }),
  champ('numLotCopro', 'N° de lot de copropriété', { etat: 'propose', origine: null, rempli_le: '2026-12-04T11:00:00Z', propose: '14', valeur: null, saisie: { numLotCopro: '14' } }),
];
const DEMANDE = { id: 7, statut: 'retour_partiel', motifArret: null, classementMotif: null, lotId: 9, proprietaireId: 1, proprietaire: 'Paul DUPONT', email: 'p@exemple.test',
  adresse: '3 rue du Port, 92400 COURBEVOIE', creeLe: '2026-12-05T10:00:00Z', creePar: 'collegue', dernierMailLe: null, relancesFaites: 1, relancesMax: 5, rythmeJours: 2,
  relancesActives: false, prochaineRelanceLe: null, champsDemandes: CHAMPS.map((c) => c.cle), champs: CHAMPS, historique: [], commentaires: [], aDemander: [] };
const SUIVI = { disponible: true, compteurs: { total: 1, en_attente: 0, retour_partiel: 1, completee: 0, arretee: 0, classee: 0, a_valider: 2, a_traiter: 1 }, demandes: [DEMANDE] };
/** La fiche : la valeur du propriétaire « À valider » ; validée par le POST, la relecture la rend validée (comme le serveur). */
let valideeSurLaFiche = false;
const fiche = () => ({ proposes: [{ demandeId: 7, cle: 'surfaceCarrezM2', libelle: 'Surface Carrez/Boutin (m²)', valeur: '41,8', brute: 41.8, proprietaire: 'Paul DUPONT',
  recuLe: '2026-12-05T10:00:00Z', etat: 'recu', prisEnCompte: valideeSurLaFiche, ...(valideeSurLaFiche ? { decideLe: '2026-12-15T23:55:00Z', decidePar: 'Arnaud Jorel' } : {}) }],
commentaires: [] });

let hote: HTMLDivElement; let racine: Root; let posts: { corps: Record<string, unknown>; entetes: Headers }[];
beforeEach(() => {
  delete (window as unknown as { __svavConfirmations?: unknown }).__svavConfirmations;
  const adm = document.createElement('div'); adm.className = 'svv-adm-root'; document.body.appendChild(adm);
  posts = []; valideeSurLaFiche = false;
  history.replaceState(null, '', '/admin/location/complements?demande=7');
  window.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'POST') {
      const corps = JSON.parse(String(init?.body)) as Record<string, unknown>;
      posts.push({ corps, entetes: new Headers(init?.headers) });
      if (corps.cle === 'surfaceCarrezM2' && corps.action === 'valider') valideeSurLaFiche = true;
      return json({ etat: 'ok' });
    }
    return json({ etat: 'ok', data: String(url).includes('fiche=') ? fiche() : SUIVI });
  }) as unknown as typeof fetch;
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
});
afterEach(() => { act(() => racine.unmount()); document.body.innerHTML = ''; vi.restoreAllMocks(); history.replaceState(null, '', '/'); });
const calmer = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const clic = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const fenetreHote = () => $('[data-modale-issue]');
const monter = async (ecran: ReturnType<typeof createElement>) => { await act(async () => { racine.render(createElement(Fragment, null, createElement(ConfirmationsEnregistrement), ecran)); }); await calmer(); };

describe('l’écran Compléments : « Valider », « Refuser », « Tout valider » sans fenêtre', () => {
  it('🔴 « Valider » : aucune fenêtre de l’hôte ; « ✓ Enregistré » près de la ligne ; annoncé ; la requête dit « je confirme moi-même »', async () => {
    await monter(createElement(SuiviComplements));
    await clic($('[data-cpls-valider="idFiscal"]'));
    expect(posts.map((p) => [p.corps, p.entetes.get(ENTETE_CONFIRMATION)])).toEqual([[{ demandeId: 7, action: 'valider', cle: 'idFiscal' }, 'propre']]);
    expect(fenetreHote()).toBeNull();
    const badge = $('[data-cpls-champ="idFiscal"] [data-retour-enregistre="idFiscal"]');
    expect(badge?.textContent).toBe(MOT_ENREGISTRE);
    expect(badge?.getAttribute('aria-hidden')).toBe('true');
    expect($('[data-annonce-enregistre]')!.textContent).toBe('Enregistré : « Identifiant fiscal du bien » validé.');
    expect($('[data-annonce-enregistre]')!.getAttribute('role')).toBe('status');
    // les autres lignes n'ont rien
    expect(document.querySelectorAll('[data-retour-enregistre]').length).toBe(1);
  });
  it('🔴 « Refuser » : de même', async () => {
    await monter(createElement(SuiviComplements));
    await clic($('[data-cpls-refuser="numLotCopro"]'));
    expect(posts.map((p) => [p.corps.action, p.entetes.get(ENTETE_CONFIRMATION)])).toEqual([['refuser', 'propre']]);
    expect(fenetreHote()).toBeNull();
    expect($('[data-cpls-champ="numLotCopro"] [data-retour-enregistre="numLotCopro"]')).not.toBeNull();
    expect($('[data-annonce-enregistre]')!.textContent).toBe('Enregistré : « N° de lot de copropriété » refusé.');
  });
  it('🔴 « Tout valider » : sa question d’avant reste (Revenir / Tout valider) ; ensuite aucune fenêtre ; « ✓ Enregistré » à côté du bouton', async () => {
    await monter(createElement(SuiviComplements));
    await clic($('[data-cpls-tout-valider]'));
    const boutons = [...document.querySelectorAll('[data-fenetre-carte] button')];
    expect(boutons.map((b) => b.textContent)).toEqual(['Revenir', 'Tout valider']);
    await clic(boutons[1]!);
    expect(posts.map((p) => [p.corps, p.entetes.get(ENTETE_CONFIRMATION)])).toEqual([[{ demandeId: 7, action: 'valider' }, 'propre']]);
    expect([$('[data-fenetre-carte]'), fenetreHote()]).toEqual([null, null]);
    expect($('[data-cpls-etape="1"] [data-retour-enregistre="tout"]')?.textContent).toBe(MOT_ENREGISTRE);
  });
  it('un AUTRE geste (« Modifier » une valeur de l’agence) : la fenêtre « Modification enregistrée » de l’hôte reste, comme avant', async () => {
    await monter(createElement(SuiviComplements));
    await clic($('[data-cpls-modifier="etage"]'));
    const ch = $('[data-cpls-saisie="etage"] input') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(ch, '4'); ch.dispatchEvent(new Event('input', { bubbles: true })); });
    await clic($('[data-cpls-completer="etage"]'));
    expect(posts.map((p) => [p.corps.action, p.entetes.get(ENTETE_CONFIRMATION)])).toEqual([['modifier', null]]);
    expect(fenetreHote()?.textContent).toContain('Modification enregistrée');
  });
  it('un refus du serveur : dit par l’écran (rouge), jamais tu ; pas de « ✓ Enregistré »', async () => {
    window.fetch = vi.fn(async (_u: string, init?: RequestInit) => ((init?.method ?? 'GET') === 'POST' ? json({ etat: 'refus', motif: 'Cette information n’est pas à valider.' }, 409)
      : json({ etat: 'ok', data: SUIVI }))) as unknown as typeof fetch;
    await monter(createElement(SuiviComplements));
    await clic($('[data-cpls-valider="idFiscal"]'));
    expect(fenetreHote()).toBeNull();
    expect($('[data-cpls-refus]')!.textContent).toBe('Cette information n’est pas à valider.');
    expect($('[data-retour-enregistre]')).toBeNull();
  });
});

describe('la ligne dépliée de la fiche du bien', () => {
  it('🔴 « Valider » : aucune fenêtre ; « ✓ Enregistré » près de la valeur ; annoncé', async () => {
    await monter(createElement(ValeursProprietaireFiche, { lotId: 9 }, createElement(LigneComplementsProprietaire)));
    await clic($('[data-complements-bascule]'));
    await clic($('[data-valider-fiche="surfaceCarrezM2"]'));
    expect(posts.map((p) => [p.corps, p.entetes.get(ENTETE_CONFIRMATION)])).toEqual([[{ action: 'valider', demandeId: 7, cle: 'surfaceCarrezM2' }, 'propre']]);
    expect(fenetreHote()).toBeNull();
    expect($('[data-propose-fiche="surfaceCarrezM2"] [data-retour-enregistre="surfaceCarrezM2"]')?.textContent).toBe(MOT_ENREGISTRE);
    expect($('[data-annonce-enregistre]')!.textContent).toBe('Enregistré : « Surface Carrez/Boutin (m²) » validé.');
    // vu à l'écran (16/12/2026) : dans la colonne de la valeur (une colonne flex), le badge s'étirait sur toute la largeur — il garde sa taille de pastille
    const badge = $('[data-retour-enregistre="surfaceCarrezM2"]')!;
    expect(badge.closest('.cpc-valeur-validee')).not.toBeNull();
    expect(getComputedStyle(badge).alignSelf).toBe('flex-start');
  });
});

describe('le retour discret', () => {
  it('« ✓ Enregistré » disparaît SEUL', async () => {
    vi.useFakeTimers();
    try {
      let signaler: (cle: string, phrase: string) => void = () => {};
      function Essai() { const r = useRetourEnregistre(1000); signaler = r.signaler; return r.retour === null ? null : createElement(BadgeEnregistre, { cle: r.retour.cle }); }
      await act(async () => { racine.render(createElement(Essai)); });
      await act(async () => { signaler('etage', 'Enregistré.'); });
      expect($('[data-retour-enregistre="etage"]')).not.toBeNull();
      await act(async () => { vi.advanceTimersByTime(999); });
      expect($('[data-retour-enregistre="etage"]')).not.toBeNull();
      await act(async () => { vi.advanceTimersByTime(2); });
      expect($('[data-retour-enregistre="etage"]')).toBeNull();
    } finally { vi.useRealTimers(); }
  });
  it('l’hôte des confirmations n’annonce pas une écriture qui porte « je confirme moi-même » (et annonce les autres, comme avant)', () => {
    const corps = JSON.stringify({ action: 'valider', demandeId: 7, cle: 'etage' });
    expect(requeteAConfirmer('/api/admin/location/complement', 'POST', corps, new Headers({ [ENTETE_CONFIRMATION]: 'propre' }))).toBeNull();
    expect(requeteAConfirmer('/api/admin/location/complement', 'POST', corps, new Headers())?.action).toBe('complement:valider');
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, Fragment } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ConfirmationsEnregistrement } from './ConfirmationsEnregistrement';
import { SuiviComplements } from './SuiviComplements';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
import { texteSaisie } from '../../../../lib/location/complement/vider';

/**
 * 🔴🔴 Arno (15/12/2026, 23h52) — « Lorsque l'on valide une modification d'un propriétaire et que l'on clique sur le bouton "Enregistrer", une modale doit
 * s'afficher pour demander la confirmation de validation d'une information apportée directement par le propriétaire, ou le bouton Revenir pour revenir en
 * arrière et modifier si besoin la saisie du champ (donc 2 boutons dans la modale "Valider" et "Revenir"). »
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { 'Content-Type': 'application/json' } });
const champ = (cle: string, libelle: string, x: Record<string, unknown>) => ({ cle, libelle, etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null,
  valeur: null, prisEnCompte: false, prisLe: null, prisPar: null, ...x });
const CHAMPS = [
  champ('etage', 'Étage', { etat: 'rempli_agence', origine: 'agence', rempli_le: '2026-12-05T11:00:00Z', rempli_par: 'collegue', valeur: '3', saisie: { etage: '3' } }),
  champ('idFiscal', 'Identifiant fiscal du bien', { etat: 'recu', origine: 'proprietaire', rempli_le: '2026-12-04T11:00:00Z', propose: '123456789012', valeur: '123456789012',
    saisie: { idFiscal: '123456789012' } }),
  champ('numLotCopro', 'N° de lot de copropriété', { etat: 'rempli_agence', origine: 'agence', rempli_le: '2026-12-05T13:00:00Z', valeur: '41', valeurProprietaire: '14',
    proprietaireLe: '2026-12-02T09:00:00Z', modifieLe: '2026-12-05T13:00:00Z', modifiePar: 'Arnaud Jorel', saisie: { numLotCopro: '41' } }),
];
const SUIVI = { disponible: true, compteurs: { total: 1, en_attente: 0, retour_partiel: 1, completee: 0, arretee: 0, classee: 0, a_valider: 1, a_traiter: 1 }, demandes: [{ id: 7,
  statut: 'retour_partiel', motifArret: null, classementMotif: null, lotId: 9, proprietaireId: 1, proprietaire: 'Paul DUPONT', email: 'p@exemple.test', adresse: '3 rue du Port',
  creeLe: '2026-12-05T10:00:00Z', creePar: 'collegue', dernierMailLe: null, relancesFaites: 1, relancesMax: 5, rythmeJours: 2, relancesActives: false, prochaineRelanceLe: null,
  champsDemandes: CHAMPS.map((c) => c.cle), champs: CHAMPS, historique: [], commentaires: [], aDemander: [] }] };

let hote: HTMLDivElement; let racine: Root; let posts: { corps: Record<string, unknown>; entetes: Headers }[];
beforeEach(() => {
  delete (window as unknown as { __svavConfirmations?: unknown }).__svavConfirmations;
  const adm = document.createElement('div'); adm.className = 'svv-adm-root'; document.body.appendChild(adm);
  posts = [];
  history.replaceState(null, '', '/admin/location/complements?demande=7');
  window.fetch = vi.fn(async (_u: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'POST') { posts.push({ corps: JSON.parse(String(init?.body)) as Record<string, unknown>, entetes: new Headers(init?.headers) }); return json({ etat: 'ok' }); }
    return json({ etat: 'ok', data: SUIVI });
  }) as unknown as typeof fetch;
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
});
afterEach(() => { act(() => racine.unmount()); document.body.innerHTML = ''; vi.restoreAllMocks(); history.replaceState(null, '', '/'); });
const calmer = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const clic = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const saisir = async (el: HTMLInputElement, v: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await calmer();
};
const monter = async () => { await act(async () => { racine.render(createElement(Fragment, null, createElement(ConfirmationsEnregistrement), createElement(SuiviComplements))); }); await calmer(); };
const boutonFenetre = (mot: string) => [...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === mot) ?? null;
const ouvrirIdFiscal = async (valeur: string) => {
  await clic($('[data-cpls-modifier="idFiscal"]'));
  await clic(boutonFenetre('Modifier quand même'));
  await saisir($('[data-cpls-saisie="idFiscal"] input') as HTMLInputElement, valeur);
  await clic($('[data-cpls-completer="idFiscal"]'));
};

describe('« Enregistrer » une information du propriétaire modifiée : « Valider cette information ? »', () => {
  it('🔴 la fenêtre : la valeur envoyée par le propriétaire et la nouvelle ; « Revenir » et « Valider » ; le focus sur « Revenir » ; rien n’est parti', async () => {
    await monter();
    await ouvrirIdFiscal('210987654321');
    expect($('[data-fenetre-carte] #cpf-titre')!.textContent).toBe('Valider cette information ?');
    expect($('[data-fenetre-carte] .cpf-texte')!.textContent).toBe('Identifiant fiscal du bien — information envoyée par le propriétaire (Paul DUPONT).');
    expect($('[data-cpls-valeur-envoyee]')!.textContent).toBe('« 123456789012 »');
    expect($('[data-cpls-valeur-nouvelle]')!.textContent).toBe('« 210987654321 »');
    expect([...document.querySelectorAll('[data-fenetre-carte] button')].map((b) => b.textContent)).toEqual(['Revenir', 'Valider']);
    expect(document.activeElement?.textContent).toBe('Revenir');
    expect(posts).toEqual([]);
  });
  it('🔴 « Revenir » : la fenêtre se ferme, le champ reste ouvert AVEC la saisie et reprend le focus ; rien ne part (Échap : de même)', async () => {
    await monter();
    await ouvrirIdFiscal('210987654321');
    await clic(boutonFenetre('Revenir'));
    await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
    const ch = $('[data-cpls-saisie="idFiscal"] input') as HTMLInputElement;
    expect([$('[data-fenetre-carte]'), ch.value, document.activeElement === ch, posts.length]).toEqual([null, '210987654321', true, 0]);
    await clic($('[data-cpls-completer="idFiscal"]'));
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    await calmer();
    expect([$('[data-fenetre-carte]'), ($('[data-cpls-saisie="idFiscal"] input') as HTMLInputElement).value, posts.length]).toEqual([null, '210987654321', 0]);
  });
  it('🔴 « Valider » : la modification part (sans autre fenêtre) ; « ✓ Enregistré » près de la ligne et son annonce', async () => {
    await monter();
    await ouvrirIdFiscal('210987654321');
    await clic(boutonFenetre('Valider'));
    expect(posts.map((p) => [p.corps, p.entetes.get(ENTETE_CONFIRMATION)]))
      .toEqual([[{ demandeId: 7, action: 'modifier', cle: 'idFiscal', valeurs: { idFiscal: '210987654321' } }, 'propre']]);
    expect([$('[data-fenetre-carte]'), $('[data-modale-issue]')]).toEqual([null, null]);
    expect($('[data-cpls-champ="idFiscal"] [data-retour-enregistre="idFiscal"]')).not.toBeNull();
    expect($('[data-annonce-enregistre]')!.textContent).toBe('Enregistré : « Identifiant fiscal du bien » modifié.');
  });
  it('🔴 un champ VIDE : « Nouvelle valeur : vide » (la fiche redeviendra « non renseigné ») ; validé, la saisie vide part', async () => {
    await monter();
    await ouvrirIdFiscal('');
    expect($('[data-cpls-valeur-nouvelle]')!.textContent).toBe('vide (la fiche du bien redeviendra « non renseigné »)');
    await clic(boutonFenetre('Valider'));
    expect(posts.map((p) => p.corps)).toEqual([{ demandeId: 7, action: 'modifier', cle: 'idFiscal', valeurs: { idFiscal: '' } }]);
    expect($('[data-annonce-enregistre]')!.textContent).toBe('Enregistré : « Identifiant fiscal du bien » vidé.');
  });
  it('une valeur du propriétaire DÉJÀ modifiée par l’agence : la fenêtre rappelle sa valeur d’origine', async () => {
    await monter();
    await clic($('[data-cpls-modifier="numLotCopro"]'));
    await saisir($('[data-cpls-saisie="numLotCopro"] input') as HTMLInputElement, '42');
    await clic($('[data-cpls-completer="numLotCopro"]'));
    expect([$('[data-cpls-valeur-envoyee]')!.textContent, $('[data-cpls-valeur-nouvelle]')!.textContent]).toEqual(['« 14 »', '« 42 »']);
  });
  it('une valeur de l’AGENCE : aucune question, elle part comme avant (et l’hôte l’annonce comme avant)', async () => {
    await monter();
    await clic($('[data-cpls-modifier="etage"]'));
    await saisir($('[data-cpls-saisie="etage"] input') as HTMLInputElement, '4');
    await clic($('[data-cpls-completer="etage"]'));
    expect($('[data-cpls-valider-modif]')).toBeNull();
    expect(posts.map((p) => [p.corps.action, p.entetes.get(ENTETE_CONFIRMATION)])).toEqual([['modifier', null]]);
    expect($('[data-modale-issue]')?.textContent).toContain('Modification enregistrée');
  });
  it('la nouvelle valeur dite en clair (oui / non, liste, date) ; vide : null', () => {
    expect(texteSaisie('ascenseur', { ascenseur: 'oui' })).toBe('Oui');
    expect(texteSaisie('dpeDate', { dpeDate: '2026-12-02' })).toBe('02/12/2026');
    expect(texteSaisie('chauffage', { chauffage: 'Collectif' })).toBe('Collectif');
    expect(texteSaisie('etage', { etage: '' })).toBeNull();
  });
});

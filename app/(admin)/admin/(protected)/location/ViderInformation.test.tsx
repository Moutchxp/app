// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SuiviComplements } from './SuiviComplements';

/**
 * 🔴🔴 Arno (15/12/2026, 23h52) — « Lorsque l'on utilise le bouton Modifier, on doit pouvoir modifier l'info envoyée par le propriétaire et effacer
 * l'information (pouvoir sauvegarder une info du propriétaire en enregistrant un champ vide). »
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
const champ = (cle: string, libelle: string, x: Record<string, unknown>) => ({ cle, libelle, etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null,
  valeur: null, prisEnCompte: false, prisLe: null, prisPar: null, ...x });
const CHAMPS = [
  champ('etage', 'Étage', { etat: 'rempli_agence', origine: 'agence', rempli_le: '2026-12-05T11:00:00Z', rempli_par: 'collegue', valeur: '3', saisie: { etage: '3' } }),
  champ('idFiscal', 'Identifiant fiscal du bien', { etat: 'recu', origine: 'proprietaire', rempli_le: '2026-12-04T11:00:00Z', propose: '123456789012', valeur: '123456789012',
    saisie: { idFiscal: '123456789012' } }),
  champ('porte', 'N° de porte', { etat: 'recu', origine: 'proprietaire', rempli_le: '2026-12-03T11:00:00Z', propose: '12B', valeur: '12B', prisEnCompte: true,
    prisLe: '2026-12-05T12:00:00Z', prisPar: 'collegue', saisie: { porte: '12B' } }),
  champ('numLotCopro', 'N° de lot de copropriété', { etat: 'rempli_agence', origine: 'agence', rempli_le: '2026-12-05T13:00:00Z', valeur: '41', valeurProprietaire: '14',
    proprietaireLe: '2026-12-02T09:00:00Z', modifieLe: '2026-12-05T13:00:00Z', modifiePar: 'Arnaud Jorel', saisie: { numLotCopro: '41' } }),
  champ('agoDerniere', 'Dernière AGO', { etat: 'propose', origine: null, rempli_le: '2026-12-04T11:00:00Z', propose: '12/06/2026', valeur: null, saisie: { agoDerniere: '2026-06-12' } }),
];
const HISTORIQUE = [{ le: '2026-12-15T23:58:00Z', evenement: 'modifier_agence', resultat: 'ok', auteur: 'Arnaud Jorel', ip: null,
  detail: { cle: 'idFiscal', origine: 'proprietaire', apres: null, vide: true, valeurProprietaire: '123456789012', recueLe: '2026-12-04 12:00:00.5+01' } }];
const demande = () => ({ id: 7, statut: 'retour_partiel', motifArret: null, classementMotif: null, lotId: 9, proprietaireId: 1, proprietaire: 'Paul DUPONT', email: 'p@exemple.test',
  adresse: '3 rue du Port, 92400 COURBEVOIE', creeLe: '2026-12-05T10:00:00Z', creePar: 'collegue', dernierMailLe: null, relancesFaites: 1, relancesMax: 5, rythmeJours: 2,
  relancesActives: false, prochaineRelanceLe: null, champsDemandes: CHAMPS.map((c) => c.cle), champs: CHAMPS, historique: HISTORIQUE, commentaires: [], aDemander: [] });
let container: HTMLDivElement; let root: Root; let posts: Record<string, unknown>[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); posts = [];
  history.replaceState(null, '', '/admin/location/complements?demande=7');
  global.fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
    return ok({ disponible: true, compteurs: { total: 1, en_attente: 0, retour_partiel: 1, completee: 0, arretee: 0, classee: 0, a_valider: 2, a_traiter: 1 }, demandes: [demande()] });
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); document.body.innerHTML = ''; vi.restoreAllMocks(); history.replaceState(null, '', '/'); });
const calmer = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const clic = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const vider = async (el: HTMLInputElement) => {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await calmer();
};
const ouvrir = async () => { await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer(); };
const boutonFenetre = (mot: string) => [...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === mot) ?? null;
const enregistrer = (cle: string) => $(`[data-cpls-completer="${cle}"]`) as HTMLButtonElement;

describe('« Modifier » une information du propriétaire : le champ se VIDE', () => {
  it('🔴 « À valider » : après l’avertissement, le champ vidé, « Enregistrer » reste ACTIF ; la saisie vide part', async () => {
    await ouvrir();
    await clic($('[data-cpls-modifier="idFiscal"]'));
    await clic(boutonFenetre('Modifier quand même'));
    await vider($('[data-cpls-saisie="idFiscal"] input') as HTMLInputElement);
    expect(enregistrer('idFiscal').disabled).toBe(false);
    expect($('[data-cpls-vide-raison]')).toBeNull();
    await clic(enregistrer('idFiscal'));
    // (point 3 du lot : la question « Valider cette information ? » vient d'abord)
    const valider = boutonFenetre('Valider');
    if (valider !== null) await clic(valider);
    expect(posts).toEqual([{ demandeId: 7, action: 'modifier', cle: 'idFiscal', valeurs: { idFiscal: '' } }]);
  });
  it('🔴 « Validé » et « Modifié par l’agence » (la valeur du propriétaire à l’origine) : de même', async () => {
    await ouvrir();
    await clic($('[data-cpls-modifier="porte"]'));
    await clic(boutonFenetre('Modifier quand même'));
    await vider($('[data-cpls-saisie="porte"] input') as HTMLInputElement);
    expect(enregistrer('porte').disabled).toBe(false);
    await clic($('[data-cpls-annuler-completer="porte"]'));
    await clic($('[data-cpls-modifier="numLotCopro"]'));
    await vider($('[data-cpls-saisie="numLotCopro"] input') as HTMLInputElement);
    expect(enregistrer('numLotCopro').disabled).toBe(false);
  });
  it('une information qui vit ailleurs (une date d’AG) : « Enregistrer » reste grisé champ vide, et la raison est dite sous le champ', async () => {
    await ouvrir();
    await clic($('[data-cpls-modifier="agoDerniere"]'));
    await clic(boutonFenetre('Modifier quand même'));
    await vider($('[data-cpls-saisie="agoDerniere"] input') as HTMLInputElement);
    expect(enregistrer('agoDerniere').disabled).toBe(true);
    expect($('[data-cpls-vide-raison="agoDerniere"]')!.textContent).toBe('Une date d’AG ne se vide pas ici : l’historique des AG se corrige sur la fiche copropriété.');
  });
  it('une valeur de l’AGENCE : comme avant, champ vide, « Enregistrer » grisé (sans phrase)', async () => {
    await ouvrir();
    await clic($('[data-cpls-modifier="etage"]'));
    await vider($('[data-cpls-saisie="etage"] input') as HTMLInputElement);
    expect(enregistrer('etage').disabled).toBe(true);
    expect($('[data-cpls-vide-raison]')).toBeNull();
  });
  it('l’historique dit « vidée », et garde la valeur du propriétaire', async () => {
    await ouvrir();
    await clic($('[data-cpls-ouvrir-historique]'));
    expect($('[data-cpls-historique] li')!.textContent).toContain('Identifiant fiscal du bien : vidée (valeur du propriétaire : « 123456789012 » reçue le 04/12/2026)');
  });
});

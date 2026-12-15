// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { avertissementModifier, etatAffiche, nombreAValider, PASTILLES, SuiviComplements } from './SuiviComplements';

/**
 * 🔴🔴 Arno (05/12/2026) — « Modifier » sur chaque information renseignée du suivi (agence : sur place ; propriétaire : l'avertissement d'abord), l'état
 * « Modifié par l'agence » (valeur d'origine au survol), l'étage et le digicode inhabituels CONFIRMÉS avant l'envoi, le bouton « RDC ».
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
const champ = (cle: string, libelle: string, x: Record<string, unknown>) => ({ cle, libelle, etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null,
  valeur: null, prisEnCompte: false, prisLe: null, prisPar: null, ...x });
const demande = (champs: Record<string, unknown>[]) => ({ id: 7, statut: 'retour_partiel', motifArret: null, classementMotif: null, lotId: 9, proprietaireId: 1,
  proprietaire: 'Paul DUPONT', email: 'p@exemple.test', adresse: '3 rue du Port, 92400 COURBEVOIE', creeLe: '2026-12-05T10:00:00Z', creePar: 'collegue', dernierMailLe: null,
  relancesFaites: 1, relancesMax: 5, rythmeJours: 2, relancesActives: false, prochaineRelanceLe: null, champsDemandes: champs.map((c) => c.cle as string), champs,
  historique: [{ le: '2026-12-05T13:00:00Z', evenement: 'modifier_agence', resultat: 'ok', auteur: 'Arnaud Jorel', ip: null,
    detail: { cle: 'numLotCopro', origine: 'proprietaire', apres: '41', valeurProprietaire: '14', recueLe: '2026-12-02 09:00:00.5+01' } }], commentaires: [], aDemander: [] });
const CHAMPS = [
  champ('etage', 'Étage', { etat: 'rempli_agence', origine: 'agence', rempli_le: '2026-12-05T11:00:00Z', rempli_par: 'collegue', valeur: '3', saisie: { etage: '3' } }),
  champ('idFiscal', 'Identifiant fiscal du bien', { etat: 'recu', origine: 'proprietaire', rempli_le: '2026-12-04T11:00:00Z', rempli_par: 'Propriétaire', propose: '123456789012',
    valeur: '123456789012', saisie: { idFiscal: '123456789012' } }),
  champ('porte', 'N° de porte', { etat: 'recu', origine: 'proprietaire', rempli_le: '2026-12-03T11:00:00Z', propose: '12B', valeur: '12B', prisEnCompte: true, prisLe: '2026-12-05T12:00:00Z',
    prisPar: 'collegue', saisie: { porte: '12B' } }),
  champ('numLotCopro', 'N° de lot de copropriété', { etat: 'rempli_agence', origine: 'agence', rempli_le: '2026-12-05T13:00:00Z', valeur: '41', valeurProprietaire: '14',
    proprietaireLe: '2026-12-02T09:00:00Z', modifieLe: '2026-12-05T13:00:00Z', modifiePar: 'Arnaud Jorel', saisie: { numLotCopro: '41' } }),
  champ('digicode', 'Code d’accès de l’immeuble (digicode)', {}),
];
let container: HTMLDivElement; let root: Root; let posts: Record<string, unknown>[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); posts = [];
  history.replaceState(null, '', '/admin/location/complements?demande=7');
  global.fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
    return ok({ disponible: true, compteurs: { total: 1, en_attente: 0, retour_partiel: 1, completee: 0, arretee: 0, classee: 0, a_valider: 1, a_traiter: 1 }, demandes: [demande(CHAMPS)] });
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); document.body.innerHTML = ''; vi.restoreAllMocks(); history.replaceState(null, '', '/'); });
const calmer = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const clic = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const saisir = async (el: HTMLInputElement, v: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await calmer();
};
const ouvrir = async () => { await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer(); };
const boutonFenetre = (mot: string) => [...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === mot) ?? null;

describe('« Modifier » une information renseignée (suivi « Compléments propriétaires »)', () => {
  it('les états purs : « Modifié par l’agence » (couleur de « Complété par l’agence ») ; une valeur modifiée n’est plus « À valider » (compteurs)', () => {
    expect(etatAffiche({ etat: 'rempli_agence', origine: 'agence', prisEnCompte: false, valeurProprietaire: '14' })).toBe('modifie');
    expect(etatAffiche({ etat: 'rempli_agence', origine: 'agence', prisEnCompte: false, valeurProprietaire: null })).toBe('agence');
    expect(PASTILLES.modifie.mot).toBe('Modifié par l’agence');
    // « À valider » modifiée par l'agence : la ligne passe « rempli_agence » → elle ne compte plus
    const avant = { champs: [CHAMPS[1]!] as never };
    const apres = { champs: [{ ...CHAMPS[1]!, etat: 'rempli_agence', origine: 'agence', valeurProprietaire: '123456789012' }] as never };
    expect([nombreAValider(avant), nombreAValider(apres)]).toEqual([1, 0]);
    expect(avertissementModifier('Paul DUPONT', { propose: '123456789012', valeur: null, rempli_le: '2026-12-04T11:00:00Z' }))
      .toBe('Cette information a été donnée par le propriétaire (Paul DUPONT) le 04/12/2026 : « 123456789012 ». Voulez-vous vraiment la modifier ?');
  });

  it('valeur de l’AGENCE : « Modifier » tout à droite, le champ se rouvre SUR PLACE avec la valeur ; un étage inhabituel se CONFIRME (Modifier / Confirmer), puis part confirmé', async () => {
    await ouvrir();
    const b = $('[data-cpls-modifier="etage"]')!;
    expect(b.className).toContain('cpls-btn-modifier'); // margin-left:auto (tout à droite)
    await clic(b);
    const champEtage = $('[data-cpls-saisie="etage"] input') as HTMLInputElement;
    expect([$('[data-cpls-saisie="etage"]')!.dataset.cplsSaisieSorte, champEtage.value]).toEqual(['modifier', '3']);
    expect($('[data-cpls-modifier="etage"]')).toBeNull(); // le bouton s'efface pendant la saisie (Enregistrer / Annuler)
    await saisir(champEtage, 'Entresol');
    await clic($('[data-cpls-completer="etage"]'));
    expect($('[data-question-confirmation="etage"]')!.textContent).toBe('L’étage est normalement un nombre. Vous avez saisi « Entresol ». Confirmez-vous cette valeur ?');
    expect(posts).toEqual([]);
    // « Modifier » : rien n'est envoyé, la saisie reste
    await clic($('[data-confirmation-modifier]'));
    expect([$('[data-question-confirmation]'), posts.length, ($('[data-cpls-saisie="etage"] input') as HTMLInputElement).value]).toEqual([null, 0, 'Entresol']);
    // « Confirmer » : l'indicateur part avec la valeur
    await clic($('[data-cpls-completer="etage"]'));
    await clic($('[data-confirmation-confirmer]'));
    expect(posts).toEqual([{ demandeId: 7, action: 'modifier', cle: 'etage', valeurs: { etage: 'Entresol', etage_confirme: '1' } }]);
  });

  it('le bouton « RDC » : la valeur rez-de-chaussée sans clavier ; un nombre ou « RDC » part sans modale', async () => {
    await ouvrir();
    await clic($('[data-cpls-modifier="etage"]'));
    await clic($('[data-cpls-saisie="etage"] [data-bouton-rdc]'));
    expect(($('[data-cpls-saisie="etage"] input') as HTMLInputElement).value).toBe('RDC');
    await clic($('[data-cpls-completer="etage"]'));
    expect($('[data-question-confirmation]')).toBeNull();
    expect(posts).toEqual([{ demandeId: 7, action: 'modifier', cle: 'etage', valeurs: { etage: 'RDC' } }]);
  });

  it('valeur du PROPRIÉTAIRE (« À valider ») : l’avertissement d’abord ; « Annuler » ne fait rien ; « Modifier quand même » rouvre le champ ; Valider / Refuser restent en place', async () => {
    await ouvrir();
    expect([...document.querySelectorAll('[data-cpls-champ="idFiscal"] .cpls-gestes button')].map((x) => x.textContent)).toEqual(['Valider', 'Refuser', 'Modifier']);
    await clic($('[data-cpls-modifier="idFiscal"]'));
    expect($('[data-fenetre-carte] .cpf-texte')!.textContent)
      .toBe('Cette information a été donnée par le propriétaire (Paul DUPONT) le 04/12/2026 : « 123456789012 ». Voulez-vous vraiment la modifier ?');
    expect([...document.querySelectorAll('[data-fenetre-carte] button')].map((x) => x.textContent)).toEqual(['Annuler', 'Modifier quand même']);
    await clic(boutonFenetre('Annuler'));
    expect([$('[data-fenetre-carte]'), $('[data-cpls-saisie="idFiscal"]'), posts.length]).toEqual([null, null, 0]);
    await clic($('[data-cpls-modifier="idFiscal"]'));
    await clic(boutonFenetre('Modifier quand même'));
    const ch = $('[data-cpls-saisie="idFiscal"] input') as HTMLInputElement;
    expect(ch.value).toBe('123456789012');
    expect($('[data-cpls-valider="idFiscal"]')).not.toBeNull(); // Valider / Refuser toujours là
    await saisir(ch, '210987654321');
    await clic($('[data-cpls-completer="idFiscal"]'));
    // 🔴🔴 (Arno, 15/12/2026, 23h52) une information du propriétaire : « Valider cette information ? » d'abord (rien ne part avant « Valider »)
    expect(posts).toEqual([]);
    await clic(boutonFenetre('Valider'));
    expect(posts).toEqual([{ demandeId: 7, action: 'modifier', cle: 'idFiscal', valeurs: { idFiscal: '210987654321' } }]);
  });

  it('valeur du propriétaire VALIDÉE : même avertissement ; « Modifié par l’agence » : la valeur d’origine au survol et écrite en petit', async () => {
    await ouvrir();
    await clic($('[data-cpls-modifier="porte"]'));
    expect($('[data-fenetre-carte] .cpf-texte')!.textContent).toContain('(Paul DUPONT) le 03/12/2026 : « 12B »');
    await clic(boutonFenetre('Annuler'));
    const l = $('[data-cpls-champ="numLotCopro"]')!;
    expect(l.dataset.cplsEtatAffiche).toBe('modifie');
    expect(l.querySelector('[data-cpls-etat]')!.textContent).toBe('✎ Modifié par l’agence');
    expect(l.querySelector('[data-cpls-etat]')!.getAttribute('title')).toBe('Valeur du propriétaire : 14 le 02/12/2026');
    expect(l.querySelector('[data-cpls-valeur-modifiee] small')!.textContent).toBe('Valeur du propriétaire : 14 le 02/12/2026 · modifiée le 05/12/2026 par Arnaud Jorel');
    // une valeur modifiée par l'agence se modifie de nouveau SANS avertissement (c'est désormais celle de l'agence)
    await clic(l.querySelector('[data-cpls-modifier="numLotCopro"]'));
    expect([$('[data-fenetre-carte]'), ($('[data-cpls-saisie="numLotCopro"] input') as HTMLInputElement).value]).toEqual([null, '41']);
  });

  it('l’HISTORIQUE garde la valeur d’origine du propriétaire (« Information modifiée par l’agence · … (valeur du propriétaire : « 14 » reçue le …) »)', async () => {
    await ouvrir();
    await clic($('[data-cpls-ouvrir-historique]'));
    expect($('[data-cpls-historique] li')!.textContent).toContain(
      'Information modifiée par l’agence · Arnaud Jorel · N° de lot de copropriété : « 41 » (valeur du propriétaire : « 14 » reçue le 02/12/2026)');
  });

  it('« Compléter » un digicode tout en lettres : la modale (« Ce digicode ne contient que des lettres… ») ; confirmé, l’indicateur part', async () => {
    await ouvrir();
    await clic($('[data-cpls-ouvrir-completer="digicode"]'));
    await saisir($('[data-cpls-saisie="digicode"] input') as HTMLInputElement, 'ABCD');
    await clic($('[data-cpls-completer="digicode"]'));
    expect($('[data-question-confirmation="digicode"]')!.textContent)
      .toBe('Ce digicode ne contient que des lettres (« ABCD »). Un digicode comporte généralement des chiffres. Confirmez-vous ce code ?');
    await clic($('[data-confirmation-confirmer]'));
    expect(posts).toEqual([{ demandeId: 7, action: 'completer', cle: 'digicode', valeurs: { digicode: 'ABCD', digicode_confirme: '1' } }]);
  });
});

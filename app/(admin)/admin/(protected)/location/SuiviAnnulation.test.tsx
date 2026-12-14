// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { categorieDeDemande, mentionAnnulationAnterieure, SuiviComplements } from './SuiviComplements';
import { statutRelances } from '../../../../lib/location/complement/statutsSuivi';
import type { DemandeSuivi } from '../../../../lib/location/complement/suiviRepo';

/** 🔴🔴 Arno (05/12/2026) — « Relances annulées par le propriétaire » : la 5ᵉ bande, séparée ; toute relance grisée (la raison écrite) ; Classer reste. */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
const REFUS = '2026-12-05T17:26:27Z';
const demande = (id: number, statut: string, extra: Record<string, unknown> = {}) => ({ id, statut, motifArret: null, classementMotif: null, lotId: 9, proprietaireId: 1,
  proprietaire: `_TEST ARRET ${id}`, email: `p${id}@exemple.test`, adresse: `${id} rue _TEST, 75011 Paris`, creeLe: '2026-12-05T10:00:00Z', creePar: 'collegue', dernierMailLe: null,
  relancesFaites: 1, relancesMax: 5, rythmeJours: 2, relancesActives: false, prochaineRelanceLe: null, champsDemandes: ['surfaceM2'],
  champs: [{ cle: 'surfaceM2', libelle: 'Surface (m²)', etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null, valeur: null, prisEnCompte: false, prisLe: null, prisPar: null }],
  historique: [], commentaires: [], aDemander: ['surfaceM2'], ...extra });
const ANNULEE = demande(4, 'arretee', { motifArret: 'refus_relances', rappelsRefusesLe: REFUS }) as unknown as DemandeSuivi;
const REPONDU = demande(5, 'retour_partiel', { motifArret: 'refus_relances', rappelsRefusesLe: REFUS }) as unknown as DemandeSuivi;
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  global.fetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => (init?.method === 'POST' ? ok(null)
    : ok({ disponible: true, compteurs: { total: 4, en_attente: 1, retour_partiel: 1, completee: 0, arretee: 2, classee: 0, a_valider: 0, a_traiter: 3, annulees: 1 },
      demandes: [demande(1, 'en_attente', { relancesActives: true, prochaineRelanceLe: '2026-12-07T10:00:00Z' }), REPONDU, ANNULEE,
        demande(6, 'arretee', { motifArret: 'stoppee' })] }))) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); history.replaceState(null, '', '/'); });
const calmer = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = (s: string) => container.querySelector(s) as HTMLElement | null;

describe('« Relances annulées par le propriétaire »', () => {
  it('la catégorie (PUR) : arrêt confirmé → annulées ; il répond → Retour partiel / complet (avec la mention) ; classée → Classées ; un arrêt de l’agence → Classées', () => {
    expect(categorieDeDemande(ANNULEE)).toBe('annulees');
    expect(categorieDeDemande(REPONDU)).toBe('retour_partiel');
    expect(categorieDeDemande({ statut: 'completee', motifArret: 'refus_relances' })).toBe('completee');
    expect(categorieDeDemande({ statut: 'classee', motifArret: 'refus_relances' })).toBe('classees');
    expect(categorieDeDemande({ statut: 'arretee', motifArret: 'stoppee' })).toBe('classees');
    expect(mentionAnnulationAnterieure(REPONDU)).toBe('Le propriétaire avait annulé les rappels le 05/12/2026');
    expect(mentionAnnulationAnterieure(ANNULEE)).toBeNull();
    // 🔴 (Arno, 14/12/2026) l'un des quatre états, avec son libellé : « Annulées par le propriétaire »
    expect(statutRelances({ ...ANNULEE, relancesActives: false })).toMatchObject({ actives: false, etat: 'annulees', mot: 'Annulées par le propriétaire', bulle: 'Annulées par le propriétaire le 05/12/2026' });
  });

  it('la 5ᵉ bande, SOUS « Classées définitivement », après un séparateur titré ; sa teinte à elle ; la pastille rouge « Annulées par le propriétaire » avec la raison', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    const bandes = [...container.querySelectorAll('[data-cpls-categorie]')] as HTMLElement[];
    expect(bandes.map((b) => [b.dataset.cplsCategorie, b.dataset.cplsNombre])).toEqual([['en_attente', '1'], ['retour_partiel', '1'], ['completee', '0'], ['classees', '1'], ['annulees', '1']]);
    expect([...bandes[4]!.classList]).toContain('vgp-teinte--annulees');
    const sep = $('[data-cpls-separation]')!;
    expect([sep.getAttribute('role'), sep.textContent, sep.nextElementSibling === bandes[4]]).toEqual(['separator', 'Rappels arrêtés par le propriétaire', true]);
    const pastille = bandes[4]!.querySelector('[data-cpls-demande="4"] [data-cpls-badge-ligne^="relances_"]')!;
    // 🔴 (Arno, 14/12/2026) un seul état par ligne, avec son libellé (CE QU'IL DISAIT AVANT : « Relances arrêtées », la raison au survol)
    expect([pastille.textContent, pastille.getAttribute('title'), pastille.className]).toEqual(['Annulées par le propriétaire', 'Annulées par le propriétaire le 05/12/2026', 'cpls-relances cpls-relances--annulees']);
    // la ligne qui a répondu ensuite : dans « Retour partiel », avec la mention
    expect(bandes[1]!.querySelector('[data-cpls-annulation-anterieure]')!.textContent).toBe('Le propriétaire avait annulé les rappels le 05/12/2026');
  });

  it('la ligne dépliée : « Relancer maintenant », « Reprendre » GRISÉS, la raison écrite ; « Classer définitivement » disponible ; « Compléter » reste', async () => {
    history.replaceState(null, '', '/admin/location/complements?demande=4');
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    const det = $('[data-cpls-detail="4"]')!;
    expect(det.querySelector('[data-cpls-raison-refus]')!.textContent).toBe('Le propriétaire a demandé l’arrêt des rappels le 05/12/2026 : aucune relance ne peut lui être envoyée. Il manque encore : Surface (m²).');
    const relancer = det.querySelector('[data-cpls-relancer]') as HTMLButtonElement;
    const reprendre = det.querySelector('[data-cpls-reprendre]') as HTMLButtonElement;
    expect([relancer.disabled, relancer.title, reprendre.disabled]).toEqual([true, 'Le propriétaire a demandé l’arrêt des rappels le 05/12/2026', true]);
    expect((det.querySelector('[data-cpls-classer]') as HTMLButtonElement).disabled).toBe(false);
    expect(det.querySelector('[data-cpls-ouvrir-completer="surfaceM2"]')).not.toBeNull();
  });

  it('après une réponse (Retour partiel) : « Continuer à demander » grisé, la raison écrite ; « Classer » disponible', async () => {
    history.replaceState(null, '', '/admin/location/complements?demande=5');
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    const det = $('[data-cpls-detail="5"]')!;
    expect((det.querySelector('[data-cpls-continuer]') as HTMLButtonElement).disabled).toBe(true);
    expect(det.querySelector('[data-cpls-raison-refus]')!.textContent).toContain('Le propriétaire a demandé l’arrêt des rappels le 05/12/2026');
    expect((det.querySelector('[data-cpls-classer]') as HTMLButtonElement).disabled).toBe(false);
  });
});

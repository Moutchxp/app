// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { SuiviEntretiensLu } from '../../../../lib/location/suiviEntretien';

/**
 * 🔴🔴 Arno (02/12/2026, 10h22) — « TAXE FONCIÈRE » SUR LE VRAI ÉCRAN : « Propriétaire à renseigner » (plus de « Date à renseigner »), l'échéance du 15/10 ou
 * la date dérogatoire, « Justificatif reçu » qui propose les autres biens du propriétaire en attente (A4), « avis {année} non reçu » dans l'historique.
 * Rien ne part : aucun « Envoyer ».
 */
vi.mock('../gestion/Redaction', () => ({ Redaction: () => createElement('div', { 'data-redaction': '' }) }));
vi.mock('../../../../lib/gestion/nouveauMessageBien', () => ({ brouillonNouveauDepuisLeBien: async (b: unknown) => ({ ...(b as object), suggestionsBien: [] }) }));
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { EcranEntretiens } = await import('./Entretiens');
const { CONFIG_TAXE_FONCIERE } = await import('../../../../lib/suivis/configSuivis');

const P = { id: 40, nom: '_TEST Propriétaire', emails: ['a.jorel+tf40@sansvisavis.com'] };
const ligne = (lot: number, statut: string, extra: Record<string, unknown> = {}, proprios = [P]) => ({
  cle: `${lot}-p${proprios[0]?.id ?? 0}`, lotId: lot, lotCle: `W${lot}`, logement: `${lot} rue _TEST`, pour: 'proprietaire', colocataires: [], proprietaires: proprios, realisations: [],
  echeances: [{ entretienId: lot, sorte: 'taxe_fonciere', nom: null, dateAnniversaire: '2027-10-15', periodiciteMois: 12, issueDUneRealisation: statut === 'a_jour', statutImpose: statut }],
  locataire: { locataireId: proprios[0]?.id ?? 0, occupationId: 0, nom: proprios[0]?.nom ?? 'Propriétaire à renseigner', emails: proprios[0]?.emails ?? [], entree: null, telephones: [] }, ...extra });
let donnees: SuiviEntretiensLu; let posts: { url: string; corps: Record<string, unknown> }[];
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  donnees = { aujourdhui: '2027-09-20', disponible: true, realisationDisponible: true, lignes: [
    ligne(20, 'alerte', { avisNonRecus: [2027] }), ligne(21, 'alerte', { derogationSuivi: '2025-03-31' }), ligne(22, 'a_jour', { realisations: [{ id: 3, sorte: 'taxe_fonciere', nom: null, dateAnniversaire: '2027-10-15', dateRealisation: '2027-09-10', periodiciteMois: 12, nouvelleDate: '2028-10-15', factureNom: 'avis.pdf', facturePieceId: 3, saisiLe: '', saisiPar: '' }] }),
    ligne(23, 'date_a_renseigner', {}, [{ id: 50, nom: '_TEST Sans adresse', emails: [] }])] } as never;
  posts = [];
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push({ url: String(u), corps: JSON.parse(String(init.body)) }); return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { realisations: 2, nouvellesDates: [{ libelle: 'Taxe foncière', date: '2028-10-15' }] } }) } as unknown as Response; }
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: String(u).includes('pieces') ? (String(u).includes('piecesEntretien') ? [{ id: 9, nom: '_TEST avis.pdf', recuLe: null, objet: null }] : []) : donnees }) } as unknown as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/'); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); };
const monter = async () => { await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/location', config: CONFIG_TAXE_FONCIERE } as never)); }); await calmer(); };
const ouvrirCategorie = async (k: string) => { await act(async () => { (container.querySelector(`[data-ent-categorie="${k}"] button`) as HTMLButtonElement).click(); }); await calmer(); };

describe('🔴🔴 l’écran « Taxe foncière »', () => {
  it('« Propriétaire à renseigner » en tête (plus de « Date à renseigner ») ; les catégories du calendrier', async () => {
    await monter();
    const titres = [...container.querySelectorAll('[data-ent-categorie]')].map((x) => x.textContent ?? '');
    expect(titres.join(' | ')).toContain('Propriétaire à renseigner');
    expect(titres.join(' | ')).not.toContain('Date à renseigner');
    expect(container.querySelector('[data-ent-categorie="alerte"]')?.getAttribute('data-ent-nombre')).toBe('2');
    expect(container.querySelector('[data-ent-categorie="date_a_renseigner"]')?.getAttribute('data-ent-nombre')).toBe('1');
  });
  it('le détail : le 15 octobre, ou la date dérogatoire du bien ; « Avis 2027 non reçu » dans l’historique ; aucune saisie de date sur la ligne', async () => {
    await monter();
    await ouvrirCategorie('alerte');
    for (const lot of [20, 21]) await act(async () => { (container.querySelector(`[data-ent-ligne="${lot}-p40"] [data-vgp-deplier]`) as HTMLButtonElement).click(); });
    await calmer();
    expect(container.querySelector('[data-ent-ligne="20-p40"] [data-ent-echeance-tf]')?.getAttribute('data-ent-echeance-tf')).toBe('15-10');
    expect(container.querySelector('[data-ent-ligne="21-p40"] [data-ent-echeance-tf]')?.textContent).toContain('date dérogatoire du bien : le 31/03');
    // le bloc « Historique des relances » est replié : son résumé le dit
    expect(container.querySelector('[data-ent-ligne="20-p40"]')?.textContent).toContain('Avis 2027 non reçu');
    expect(container.querySelector('[data-ent-saisie-champ]')).toBeNull();
  });
  it('A4 « Justificatif reçu » : les autres biens du propriétaire en attente, proposés (rien de coché) ; cochés : envoyés au serveur', async () => {
    await monter();
    await ouvrirCategorie('alerte');
    await act(async () => { (container.querySelector('[data-ent-facture="20-p40"]') as HTMLButtonElement).click(); }); await calmer();
    const f = document.querySelector('[data-ent-fenetre-facture]') as HTMLElement;
    const cases = [...f.querySelectorAll('[data-ent-autre-bien]')] as HTMLInputElement[];
    // le bien 21 (même propriétaire, en attente) ; pas le 22 (son avis 2027 est reçu) ; jamais le 23 (un autre propriétaire)
    expect(cases.map((c) => c.getAttribute('data-ent-autre-bien'))).toEqual(['21']);
    expect(cases.every((c) => !c.checked)).toBe(true);
    await act(async () => { cases[0].click(); });
    const date = f.querySelector('[data-ent-date-realisation]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(date, '2027-09-19'); date.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { (f.querySelector('[data-ent-piece="9"]') as HTMLInputElement).click(); });
    await act(async () => { ([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Enregistrer') as HTMLButtonElement).click(); }); await calmer();
    expect(posts[0].corps).toMatchObject({ action: 'facture-recue', suivi: 'taxe_fonciere', lotId: 20, autresLots: [21], pieceId: 9 });
    expect(container.querySelector('[data-ent-message]')?.textContent).toContain('le même avis enregistré aussi pour 1 autre bien');
  });
});

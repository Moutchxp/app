// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { SuiviEntretiensLu } from '../../../../lib/location/suiviEntretien';

/**
 * 🔴🔴 Arno (01/12/2026, 21h28) — « ASSURANCE PNO » SUR LE VRAI ÉCRAN (le moteur commun : `EcranEntretiens` + sa configuration). La fenêtre d'écriture
 * est doublée (destinataire et objet seulement) : rien ne part, AUCUN « Envoyer ».
 */
vi.mock('../gestion/Redaction', () => ({
  Redaction: (p: { brouillon: { a: string[]; objet: string } }) => createElement('div', { 'data-redaction': '', 'data-a': p.brouillon.a.join(','), 'data-objet': p.brouillon.objet }),
}));
vi.mock('../../../../lib/gestion/nouveauMessageBien', () => ({ brouillonNouveauDepuisLeBien: async (b: unknown) => ({ ...(b as object), suggestionsBien: [] }) }));
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { EcranEntretiens } = await import('./Entretiens');
const { CONFIG_ASSURANCE_PNO } = await import('../../../../lib/suivis/configSuivis');

const proprios = [{ id: 40, nom: '_TEST Propriétaire', emails: ['a.jorel+pno40@sansvisavis.com'] }, { id: 41, nom: '_TEST Indivisaire', emails: ['a.jorel+pno41@sansvisavis.com'] }];
const ligne = (lot: number, d: string | null, extra: Record<string, unknown> = {}) => ({
  cle: `${lot}-p40`, lotId: lot, lotCle: `W${lot}`, logement: `${lot} rue _TEST`, pour: 'proprietaire', colocataires: ['_TEST Indivisaire'], proprietaires: proprios, realisations: [],
  echeances: [{ entretienId: lot, sorte: 'assurance_pno', nom: null, dateAnniversaire: d, periodiciteMois: 12, issueDUneRealisation: false }],
  locataire: { locataireId: 40, occupationId: 0, nom: '_TEST Propriétaire', emails: ['a.jorel+pno40@sansvisavis.com'], entree: null, telephones: [] }, ...extra });
let donnees: SuiviEntretiensLu; let posts: { url: string; corps: Record<string, unknown> }[];
let container: HTMLDivElement; let root: Root;
const contexte = { schemaPret: true, peutEnvoyer: true, jetonPresent: true, signature: 'S', signatureHtml: null, nomExpediteur: 'G', adresseGestion: 'gestion@criterimmo.fr', delaiAnnulationS: 10 };
beforeEach(() => {
  donnees = { aujourdhui: '2026-12-01', disponible: true, realisationDisponible: true, lignes: [ligne(20, '2026-12-10'), ligne(21, null, { mentionSuivi: 'PNO déclarée absente' })] } as never;
  posts = [];
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push({ url: String(u), corps: JSON.parse(String(init.body)) }); return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { dateAnniversaire: '2027-03-15' } }) } as unknown as Response; }
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: String(u).includes('pieces') ? [] : donnees }) } as unknown as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/'); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); };
const monter = async (mail?: unknown) => { await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/location', config: CONFIG_ASSURANCE_PNO, ...(mail !== undefined ? { mail } : {}) } as never)); }); await calmer(); };
const ouvrirCategorie = async (k: string) => { await act(async () => { (container.querySelector(`[data-ent-categorie="${k}"] button`) as HTMLButtonElement).click(); }); await calmer(); };

describe('🔴🔴 l’écran « Assurance PNO »', () => {
  it('la ligne d’un bien : « Propriétaire : », l’indivision ; « PNO déclarée absente » en « Date à renseigner »', async () => {
    await monter();
    expect(container.querySelector('h1')?.textContent).toBe('Assurance PNO');
    await ouvrirCategorie('date_a_renseigner');
    const l = container.querySelector('[data-ent-ligne="21-p40"]') as HTMLElement;
    expect(l.querySelector('[data-ent-proprietaire-ligne]')?.textContent).toBe('Propriétaire : ');
    expect(l.querySelector('[data-ent-vacant]')).toBeNull();
    expect(l.querySelector('[data-ent-mention-suivi]')?.textContent).toBe('PNO déclarée absente');
  });
  it('« Date à renseigner » : date anniversaire et périodicité sur la ligne, « Assurance PNO » passera à « Oui », écrit par la route des suivis', async () => {
    await monter();
    await ouvrirCategorie('date_a_renseigner');
    const l = container.querySelector('[data-ent-ligne="21-p40"]') as HTMLElement;
    await act(async () => { (l.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); }); await calmer();
    const champ = l.querySelector('[data-ent-saisie-champ="anniversaire"]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(champ, '2027-03-15'); champ.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { (l.querySelector('[data-ent-saisie-date-valider]') as HTMLButtonElement).click(); });
    const f = document.querySelector('[data-fenetre-carte]') as HTMLElement;
    expect(f.querySelector('[data-ent-saisie-pno-oui]')?.textContent).toBe('« Assurance PNO » passera de « Non » à « Oui » dans le formulaire du bien.');
    await act(async () => { (f.querySelector('[data-ent-saisie-coche]') as HTMLInputElement).click(); });
    await act(async () => { ([...f.querySelectorAll('button')].find((b) => b.textContent === 'Confirmer') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([{ url: '/api/admin/location/suivis', corps: { action: 'date-anniversaire', lotId: 21, dateAnniversaire: '2027-03-15', periodicite: 12, suivi: 'assurance_pno' } }]);
  });
  it('« Justificatif reçu » : « Remercier le propriétaire » (chaque adresse) ; le Drive du BIEN', async () => {
    await monter();
    await ouvrirCategorie('alerte');
    await act(async () => { (container.querySelector('[data-ent-facture="20-p40"]') as HTMLButtonElement).click(); }); await calmer();
    const f = document.querySelector('[data-ent-fenetre-facture]') as HTMLElement;
    expect(f.querySelector('[data-ent-prevenir-locataire]')).toBeNull();
    expect(f.querySelector('[data-ent-prevenir-proprietaire] .ent-prevenir-titre')?.textContent).toBe('Remercier le propriétaire');
    expect([...f.querySelectorAll('[data-ent-informer]')].map((x) => x.getAttribute('data-ent-informer'))).toEqual(['a.jorel+pno40@sansvisavis.com', 'a.jorel+pno41@sansvisavis.com']);
    expect(f.querySelector('[data-ent-depot-drive]')?.textContent).toMatch(/Déposer aussi l’attestation dans le Drive du bien : 1 Propriétaire › PNO › \d{4}/);
  });
  it('la bibliothèque (Gestion) : les modèles « (propriétaire) » ; un brouillon PAR propriétaire ; rien ne part', async () => {
    window.history.replaceState(null, '', '/admin/gestion?ecran=assurance_pno&entretienMail=20-p40');
    await monter({ contexte });
    await act(async () => { (container.querySelector('[data-ent-mail="20-p40"] [data-vgp-mail-modele]') as HTMLElement).click(); }); await calmer();
    await act(async () => { ([...document.querySelectorAll('[role="option"]')].find((o) => o.getAttribute('data-option') === 'p_rappel') as HTMLElement).click(); }); await calmer();
    expect([...container.querySelectorAll('[data-ent-mail="20-p40"] [data-redaction]')].map((r) => r.getAttribute('data-a'))).toEqual(['a.jorel+pno40@sansvisavis.com', 'a.jorel+pno41@sansvisavis.com']);
    expect(posts).toEqual([]);
  });
});

describe('🔴 (L7, vu au banc) la ligne d’un bien SANS propriétaire : « Propriétaire à renseigner », jamais « Bien vacant » (le bien peut être loué)', () => {
  it('le libellé', async () => {
    donnees = { aujourdhui: '2026-12-01', disponible: true, realisationDisponible: true, lignes: [ligne(30, '2027-01-10', { cle: '30-p0', sansDestinataire: true,
      locataire: { locataireId: 0, occupationId: 0, nom: 'Propriétaire à renseigner', emails: [], entree: null, telephones: [] } })] } as never;
    await monter();
    await ouvrirCategorie('a_venir');
    const l = container.querySelector('[data-ent-ligne="30-p0"]') as HTMLElement;
    expect(l.querySelector('[data-ent-locataire]')?.textContent).toBe('Propriétaire à renseigner');
    expect(l.querySelector('[data-ent-vacant]')).toBeNull();
  });
});

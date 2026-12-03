// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { SuiviEntretiensLu } from '../../../../lib/location/suiviEntretien';

/**
 * 🔴🔴 Arno (01/12/2026, 21h28) — « ASSURANCE LOCATAIRE » SUR LE VRAI ÉCRAN (le moteur commun : `EcranEntretiens` + sa configuration). La fenêtre d'écriture
 * est doublée (destinataire et objet seulement) : rien ne part, AUCUN « Envoyer ».
 */
vi.mock('../gestion/Redaction', () => ({
  Redaction: (p: { brouillon: { a: string[]; objet: string } }) => createElement('div', { 'data-redaction': '', 'data-a': p.brouillon.a.join(','), 'data-objet': p.brouillon.objet }),
}));
vi.mock('../../../../lib/gestion/nouveauMessageBien', () => ({ brouillonNouveauDepuisLeBien: async (b: unknown) => ({ ...(b as object), suggestionsBien: [] }) }));
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { EcranEntretiens } = await import('./Entretiens');
const { CONFIG_ASSURANCE_LOCATAIRE } = await import('../../../../lib/suivis/configSuivis');

const ech = (id: number, d: string | null) => ({ entretienId: id, sorte: 'assurance_locataire' as never, nom: null, dateAnniversaire: d, periodiciteMois: 12, issueDUneRealisation: false });
const ligne = (lot: number, loc: number, nom: string, d: string | null, entree: string | null) => ({
  cle: `${lot}-${loc}`, lotId: lot, lotCle: `W${lot}`, logement: `${lot} rue _TEST`, colocataires: [], echeances: [ech(900 + loc, d)], realisations: [],
  locataire: { locataireId: loc, occupationId: 900 + loc, nom, emails: [`a.jorel+al${loc}@sansvisavis.com`], entree, telephones: [] } });
let donnees: SuiviEntretiensLu; let posts: { url: string; corps: Record<string, unknown> }[]; let lectures: string[];
let container: HTMLDivElement; let root: Root;
const contexte = { schemaPret: true, peutEnvoyer: true, jetonPresent: true, signature: 'S', signatureHtml: null, nomExpediteur: 'G', adresseGestion: 'gestion@criterimmo.fr', delaiAnnulationS: 10 };
beforeEach(() => {
  donnees = { aujourdhui: '2026-12-01', disponible: true, realisationDisponible: true, lignes: [
    ligne(10, 1, '_TEST AL Alerte', '2026-12-10', '2019-12-10'), ligne(11, 2, '_TEST AL À venir', '2027-05-01', '2020-05-01'), ligne(12, 3, '_TEST AL Sans date', null, null),
  ] } as never;
  posts = []; lectures = [];
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push({ url: String(u), corps: JSON.parse(String(init.body)) }); return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { dateAnniversaire: '2027-03-15' } }) } as unknown as Response; }
    lectures.push(String(u));
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: String(u).includes('pieces') ? [] : donnees }) } as unknown as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/'); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); };
const monter = async (mail?: unknown) => { await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/location', config: CONFIG_ASSURANCE_LOCATAIRE, ...(mail !== undefined ? { mail } : {}) } as never)); }); await calmer(); };

describe('🔴🔴 l’écran « Assurance locataire »', () => {
  it('le titre, la lecture du suivi, les cinq catégories (« Dépassé »), repliées, le seuil J-15', async () => {
    await monter();
    expect(container.querySelector('h1')?.textContent).toBe('Assurance locataire');
    // (02/12/2026, 10h34) l'état des modules se lit à part (`/api/admin/suivis/modules`) : la lecture du suivi est la première des autres
    expect(lectures.filter((u) => !u.includes('/suivis/modules'))[0]).toContain('/api/admin/location?suiviAssuranceLocataire=1');
    expect([...container.querySelectorAll('[data-ent-categorie]')].map((c) => `${c.getAttribute('data-ent-categorie')}:${c.getAttribute('data-ent-nombre')}`))
      .toEqual(['date_a_renseigner:1', 'depasse:0', 'alerte:1', 'a_venir:1', 'a_jour:0']);
    expect(container.textContent).toContain('Dépassé');
    expect([...container.querySelectorAll('[data-ent-categorie] > button, [data-ent-categorie] button[aria-expanded]')].map((b) => b.getAttribute('aria-expanded')).filter((x) => x !== null).every((x) => x === 'false')).toBe(true); // repliées par défaut
  });
  it('« Date à renseigner » : la date d’entrée saisie sur la ligne, double validation, écrite par la route des suivis', async () => {
    await monter();
    await act(async () => { (container.querySelector('[data-ent-categorie="date_a_renseigner"] button') as HTMLButtonElement).click(); }); await calmer();
    const l = container.querySelector('[data-ent-ligne="12-3"]') as HTMLElement;
    await act(async () => { (l.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); }); await calmer();
    const champ = l.querySelector('[data-ent-saisie-champ="entree"]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(champ, '2019-03-15'); champ.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { (l.querySelector('[data-ent-saisie-date-valider]') as HTMLButtonElement).click(); });
    const f = document.querySelector('[data-fenetre-carte]') as HTMLElement;
    expect(f.querySelector('[data-ent-saisie-rappel]')?.textContent).toBe('avant le 15/03/2027');
    expect(f.querySelector('[data-ent-saisie-categorie]')?.textContent).toBe('À venir');
    const confirmer = [...f.querySelectorAll('button')].find((b) => b.textContent === 'Confirmer') as HTMLButtonElement;
    await act(async () => { confirmer.click(); }); await calmer();
    expect(posts).toEqual([]); // la case n'est pas cochée : rien ne part
    await act(async () => { (f.querySelector('[data-ent-saisie-coche]') as HTMLInputElement).click(); });
    await act(async () => { confirmer.click(); }); await calmer();
    expect(posts).toEqual([{ url: '/api/admin/location/suivis', corps: { action: 'date-entree', lotId: 12, entretienId: 903, dateEntree: '2019-03-15', suivi: 'assurance_locataire' } }]);
  });
  it('« Justificatif reçu » : l’attestation, sa date, le Drive du bail « 5 Assurances › Assurance habitation › année »', async () => {
    await monter();
    await act(async () => { (container.querySelector('[data-ent-categorie="alerte"] button') as HTMLButtonElement).click(); }); await calmer();
    await act(async () => { (container.querySelector('[data-ent-facture="10-1"]') as HTMLButtonElement).click(); }); await calmer();
    const f = document.querySelector('[data-ent-fenetre-facture]') as HTMLElement;
    expect(f.querySelector('legend')?.textContent).toBe('Attestation reçue *');
    expect(f.textContent).toContain('Date de l’attestation *');
    expect(f.querySelector('[data-ent-depot-drive]')?.textContent).toMatch(/Déposer aussi l’attestation dans le Drive du bail : 5 Assurances › Assurance habitation › \d{4}/);
    expect(lectures.some((u) => u.includes('piecesConversation=10&ligne=10-1&suivi=assurance_locataire'))).toBe(true);
  });
  it('la bibliothèque (Gestion) : les modèles du suivi pour la catégorie, au seul locataire ; le texte du modèle, rien ne part', async () => {
    window.history.replaceState(null, '', '/admin/gestion?ecran=assurance_locataire&entretienMail=10-1');
    await monter({ contexte });
    await act(async () => { (container.querySelector('[data-ent-mail="10-1"] [data-vgp-mail-modele]') as HTMLElement).click(); }); await calmer();
    const options = [...document.querySelectorAll('[role="option"]')].map((o) => (o.textContent ?? '').replace(o.querySelector('[data-pastille-choix]')?.textContent ?? '', '').replace(/^✓/, ''));
    expect(options).toEqual(['Message libre', 'Demande d’attestation d’assurance habitation', 'Rappel — attestation d’assurance habitation', 'Relance — attestation à transmettre',
      'Suite à appel — échange', 'Suite à appel — message laissé']);
    await act(async () => { ([...document.querySelectorAll('[role="option"]')].find((o) => o.getAttribute('data-option') === 'rappel') as HTMLElement).click(); }); await calmer();
    expect([...container.querySelectorAll('[data-ent-mail="10-1"] [data-redaction]')].map((r) => [r.getAttribute('data-a'), r.getAttribute('data-objet')]))
      .toEqual([['a.jorel+al1@sansvisavis.com', 'Rappel — attestation d’assurance habitation avant le 10/12/2026 — 10 rue _TEST']]);
    expect(posts).toEqual([]);
  });
});

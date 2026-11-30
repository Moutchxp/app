// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CreationLocataire } from './CreationLocataire';
import {
  honorairesDeLocationSaisis, LIBELLE_EN_PLACE_SANS_HONORAIRES, LIBELLE_LOCATION_AGENCE, NOTE_CHOIX_LOCATION_AGENCE, NOTE_CHOIX_SANS_HONORAIRES,
  notesEnPlaceAvecHonoraires, TITRE_EN_PLACE_AVEC_HONORAIRES,
} from '../../../../lib/location/rentreOccupe';

/**
 * ══ 🔴🔴 Arno (30/11/2026, après le bail 549) — « quand on enregistre un « locataire en place » avec des honoraires de location supérieurs à 0, une
 * fenêtre demande de confirmer. Ses deux boutons sont « C'est une location faite par l'agence » (la marque est levée et la ligne « Bail » est créée)
 * et « Locataire déjà en place, sans honoraires » (les honoraires sont remis à 0). Aucun enregistrement silencieux. » ════════════════════════════
 * Les VRAIS composants de « Nouveau locataire », ouvert pour le locataire en place (bien 7 rentré occupé, mandat du 30/11/2026) ; routes simulées.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
const CALCUL_OK = { etat: 'ok', surface: '61.8', zone: 'tres_tendue', date: '2026-11-01', dateSupposee: false, baremeId: 1, baremeDepuis: '2026-01-01',
  source: 'Arrêté', tarifZone: '12.1', tarifEdl: '3.03', visiteBail: '747.78', etatDesLieux: '187.254', total: '935.034' };
let container: HTMLDivElement;
let root: Root;
let posts: Record<string, unknown>[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  posts = [];
  Element.prototype.scrollIntoView = function scrollIntoView() {};
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = decodeURIComponent(String(url));
    if (init?.method === 'POST') {
      const corps = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push({ ...corps, url: u });
      if (u.includes('/suivi')) return ok({ id: 1 });
      return ok(corps.action === 'apercu-lots' ? { recap: ['Le logement est loué.'] } : corps.action === 'marquer-bail-en-place' ? { lotId: 7, dateMandat: '2026-11-30' }
        : { locataireIds: [50], reintegrations: [], bailId: 99 });
    }
    if (u.includes('rentreOccupe=7')) return ok({ lotId: 7, entreOccupe: true, dateMandat: '2026-11-30', titre: '42 Rue Fictive, PARIS' });
    if (u.includes('/suivi?vue=proposition')) return ok({ avecGestion: true, categoriePrime: 'logement', origineProprietaire: 'deja', origineLocataire: 'nouveau' });
    if (u.includes('/suivi')) return ok({ disponible: true, moi: 5, negociateurs: [{ id: 5, libelle: 'Jean-Baptiste PONS' }], apporteurs: [], regles: [], retrocessions: [] });
    if (u.includes('schemaConditionsEntree')) return ok({ conditions: true, loyer: true, manquantes: [] });
    if (u.includes('honorairesProprietaire=7')) return ok(CALCUL_OK);
    if (u.includes('biensPourLocataire=')) return ok([{ id: 7, titre: '42 Rue Fictive, PARIS', detail: 'Appartement', loue: false }]);
    if (u.includes('lotsBail=7')) return ok({ lots: [{ id: 7, role: 'logement', libelle: 'logement', type: null, etage: null, numeroLot: null, porte: null, place: false, occupants: [], noms: [], categorie: null }], sorte: 'simple', origineLibelle: '' });
    if (u.includes('lot=7')) return ok({ bien: { id: 7, categorie: 'logement' }, complements: { entretienAPrevoir: null, entretiens: [] } });
    return ok([]);
  }) as unknown as typeof fetch;
  Object.defineProperty(window, 'location', { value: { href: '' }, writable: true, configurable: true });
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); document.body.querySelectorAll('.mis-voile').forEach((m) => m.remove()); vi.restoreAllMocks(); });

const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); await act(async () => { await new Promise((r) => setTimeout(r, 300)); }); };
const clic = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); };
const saisir = async (el: HTMLInputElement, v: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
};
const pilule = (groupe: string, mot: string) => [...container.querySelectorAll(`[aria-label="${groupe}"] button`)].find((b) => b.textContent === mot) as HTMLButtonElement;
const proprio = () => container.querySelector('[data-hono-montant] input') as HTMLInputElement;
const agence = () => container.querySelector('[data-somme="honorairesAgence"] input') as HTMLInputElement;
const soumettre = async () => { await clic(container.querySelector('[data-collant] button[type="submit"]')!); await calmer(); };
const fenetre = () => document.querySelector('[data-en-place-location-agence]')?.closest('[data-modale-issue]') ?? null;
const actions = () => posts.map((p) => String(p.action));

const preparer = async (o: { enPlace?: boolean } = {}) => {
  await act(async () => { root.render(createElement(CreationLocataire, o.enPlace === false ? {} : { bienInitial: 7, enPlace: true })); });
  await calmer(); await calmer();
  const form = container.querySelector('[data-sorte="client"] .cp-form') as HTMLElement;
  const nom = [...form.querySelectorAll('label.cp-champ')].find((l) => l.querySelector('.cp-champ-mot')?.textContent === 'Nom')?.querySelector('input') as HTMLInputElement;
  await saisir(nom, 'ZHAO');
  const v = form.querySelectorAll('.cp-saisie--valeur');
  await saisir(v[0] as HTMLInputElement, '06 12 34 56 78');
  await saisir(v[1] as HTMLInputElement, 'fictif@exemple.test');
  await clic(form.querySelector('button[type="submit"]')!);
  if (o.enPlace === false) {
    await saisir(container.querySelector('input[data-recherche-bien]') as HTMLInputElement, 'Fictive');
    await calmer();
    await clic(container.querySelector('.loc-choix button')!);
    await calmer();
  }
  await saisir(container.querySelector('input[data-date-entree]') as HTMLInputElement, '2026-11-27');
  await calmer();
  await clic(pilule('Dépôt de garantie', 'Reversé au bailleur'));
  await clic(pilule('Prélèvement du loyer', 'Non'));
  await clic(pilule('Garant personne physique', 'Non'));
  await clic(pilule('Assurance loyers impayés', 'Visale'));
  await clic(container.querySelector('[data-entretien-reponse="non"]')!);
  await clic(pilule('Honoraires du locataire', 'Compte bancaire transaction'));
  await clic(pilule('Honoraires du propriétaire', 'Compte bancaire gestion'));
  await clic(pilule('Mode de règlement', 'Chèque'));
  for (const sel of ['[data-loyer="principal"] input', '[data-loyer="provisions"] input', '[data-somme="depotGarantie"] input', '[data-somme="honorairesAgence"] input', '[data-hono-montant] input']) {
    const c = container.querySelector(sel) as HTMLInputElement | null;
    if (c !== null && c.value === '' && !c.disabled) await saisir(c, '0');
  }
  const charges = pilule('Paiement des charges de copropriété', 'Agence');
  if (charges !== undefined && charges.getAttribute('aria-pressed') !== 'true') await clic(charges);
};
/** Les honoraires du bail 549 : 450,37 € HT propriétaire, 562,96 € HT locataire. */
const quitter = async (el: HTMLInputElement) => { await act(async () => { el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); el.dispatchEvent(new FocusEvent('blur')); }); };
const avecHonoraires = async () => { await saisir(proprio(), '450,37'); await quitter(proprio()); await saisir(agence(), '562,96'); await quitter(agence()); await calmer(); };
/** Les deux parts à 0 (ce que l'écran pré-remplit côté propriétaire pour un locataire en place ; côté locataire, le barème — voir plus bas). */
const sansHonoraires = async () => { await saisir(proprio(), '0'); await quitter(proprio()); await saisir(agence(), '0'); await quitter(agence()); await calmer(); };

describe('la règle : des honoraires de location saisis (> 0), propriétaire OU locataire', () => {
  it('montants français ; 0, vide, illisible : aucun', () => {
    expect(honorairesDeLocationSaisis({ proprietaire: '540,44', locataire: '675,55' })).toEqual({ proprietaire: 540.44, locataire: 675.55 });
    expect(honorairesDeLocationSaisis({ proprietaire: '0', locataire: '1 013,33' })).toEqual({ proprietaire: 0, locataire: 1013.33 });
    expect(honorairesDeLocationSaisis({ proprietaire: '0', locataire: '0,00' })).toBeNull();
    expect(honorairesDeLocationSaisis({ proprietaire: '', locataire: null })).toBeNull();
    expect(honorairesDeLocationSaisis({ proprietaire: 'abc', locataire: undefined })).toBeNull();
  });
});

describe('🔴 « locataire en place » avec des honoraires de location : la fenêtre demande, rien n’est enregistré avant', () => {
  it('« Enregistrer » : la fenêtre s’ouvre (titre, montants TTC, deux boutons) ; rien n’est envoyé, pas même le récapitulatif ; fermer : rien', async () => {
    await preparer();
    expect(container.querySelector('[data-locataire-en-place]')).not.toBeNull();
    await avecHonoraires();
    await soumettre();
    const f = fenetre();
    expect(f).not.toBeNull();
    expect(f?.textContent).toContain(TITRE_EN_PLACE_AVEC_HONORAIRES);
    expect(f?.textContent).toContain(notesEnPlaceAvecHonoraires({ proprietaire: 540.44, locataire: 675.55 })[0]);
    expect([...f!.querySelectorAll('.mis-actions button')].map((b) => b.textContent)).toEqual([LIBELLE_LOCATION_AGENCE, LIBELLE_EN_PLACE_SANS_HONORAIRES]);
    expect(posts).toEqual([]);
    await clic(f!.querySelector('[data-mis-fermer], .mis-fermer, button[aria-label="Fermer"]') ?? document.body);
    await calmer();
  });

  it('« C’est une location faite par l’agence » : la marque n’est PAS posée, le suivi est un « Bail » daté de l’entrée avec les honoraires ; le récapitulatif, puis « Confirmer »', async () => {
    await preparer();
    await avecHonoraires();
    await soumettre();
    await clic(document.querySelector('[data-en-place-location-agence]')!);
    await calmer();
    expect(fenetre()).toBeNull();
    expect(container.querySelector('[data-locataire-en-place]')).toBeNull();         // l'écran n'est plus celui d'un locataire en place
    expect(actions()).toEqual(['apercu-lots']);                                          // le récapitulatif seulement : rien n'est écrit
    await soumettre();                                                                   // « Confirmer »
    expect(actions()).toEqual(['apercu-lots', 'creer-locataires', 'enregistrer-activite']);
    const c = posts.find((p) => p.action === 'creer-locataires')!;
    expect(c).toMatchObject({ honorairesSaisis: '540,44' });
    expect((c.conditions as { sommes: Record<string, string> }).sommes.honorairesAgence).toBe('675,55');
    expect(posts.find((p) => p.action === 'enregistrer-activite')).toMatchObject({ url: '/api/admin/location/suivi', bailId: 99,
      activite: { type: 'bail', dateSignature: '2026-11-27', honoProprietaireHt: '450,37', honoLocataireHt: '562,96' } });
    expect(document.body.textContent).toContain(NOTE_CHOIX_LOCATION_AGENCE);
  });

  it('« Locataire déjà en place, sans honoraires » : les honoraires remis à 0, la marque posée, le « Mandat de gestion seul » à 0 ; le récapitulatif, puis « Confirmer »', async () => {
    await preparer();
    await avecHonoraires();
    await soumettre();
    await clic(document.querySelector('[data-en-place-sans-honoraires]')!);
    await calmer();
    expect(fenetre()).toBeNull();
    expect([proprio().value, agence().value]).toEqual(['0,00', '0,00']);
    expect(container.querySelector('[data-locataire-en-place]')).not.toBeNull();
    expect(actions()).toEqual(['apercu-lots']);
    await soumettre();
    expect(actions()).toEqual(['apercu-lots', 'creer-locataires', 'marquer-bail-en-place', 'enregistrer-activite']);
    const c = posts.find((p) => p.action === 'creer-locataires')!;
    expect(Number(String(c.honorairesSaisis).replace(',', '.'))).toBe(0);
    expect(Number((c.conditions as { sommes: Record<string, string> }).sommes.honorairesAgence.replace(',', '.'))).toBe(0);
    expect(posts.find((p) => p.action === 'enregistrer-activite')).toMatchObject({ activite: { type: 'gestion_seule', dateSignature: '2026-11-30', honoProprietaireHt: '0', honoLocataireHt: '0' } });
    expect(document.body.textContent).toContain(NOTE_CHOIX_SANS_HONORAIRES);
  });

  it('honoraires changés après le récapitulatif : la fenêtre redemande avant « Confirmer » — jamais d’écriture en silence', async () => {
    await preparer();
    await sansHonoraires();
    await soumettre();                                                                   // sans honoraires : le récapitulatif, sans fenêtre
    expect(actions()).toEqual(['apercu-lots']);
    await avecHonoraires();
    await soumettre();                                                                   // « Confirmer » … avec des honoraires
    expect(fenetre()).not.toBeNull();
    expect(actions()).toEqual(['apercu-lots']);
  });
});

describe('🔴 Arno (30/11/2026) — pour un locataire en place, la part du LOCATAIRE est pré-remplie à 0, comme celle du propriétaire', () => {
  it('les deux parts à 0 d’office (le barème n’écrase pas) : « Enregistrer » ne demande rien ; le champ reste modifiable, et un montant saisi ouvre la fenêtre', async () => {
    await preparer();
    expect([proprio().value, agence().value]).toEqual(['0,00', '0,00']);
    expect(agence().disabled).toBe(false);
    expect(container.querySelector('[data-agence-mention]')?.textContent ?? '').not.toContain('calculé avec la surface du bien');
    await soumettre();
    expect(fenetre()).toBeNull();
    expect(actions()).toEqual(['apercu-lots']);
    act(() => { root.unmount(); }); root = createRoot(container); posts = [];
    await preparer();
    await saisir(agence(), '562,96'); await quitter(agence()); await calmer();
    await soumettre();
    expect(fenetre()).not.toBeNull();
    expect(posts).toEqual([]);
  });
  it('hors de ce mode : la part du locataire reste pré-remplie au barème (inchangé)', async () => {
    await preparer({ enPlace: false });
    expect(agence().value).toBe('779,19');                                               // 935,03 € TTC au barème ÷ 1,2
  });
});

describe('non-régression', () => {
  it('locataire en place SANS honoraires (0) : aucune fenêtre ; la marque et le « Mandat de gestion seul » de toujours', async () => {
    await preparer();
    await sansHonoraires();
    await soumettre();
    expect(fenetre()).toBeNull();
    await soumettre();
    expect(actions()).toEqual(['apercu-lots', 'creer-locataires', 'marquer-bail-en-place', 'enregistrer-activite']);
    expect(posts.find((p) => p.action === 'enregistrer-activite')).toMatchObject({ activite: { type: 'gestion_seule', honoProprietaireHt: '0', honoLocataireHt: '0' } });
  });
  it('« Nouveau locataire » de toujours (location faite par l’agence), avec honoraires : aucune fenêtre, aucune marque', async () => {
    await preparer({ enPlace: false });
    await avecHonoraires();
    await soumettre();
    expect(fenetre()).toBeNull();
    await soumettre();
    expect(actions()).toEqual(['apercu-lots', 'creer-locataires', 'enregistrer-activite']);
    expect(posts.find((p) => p.action === 'enregistrer-activite')).toMatchObject({ activite: { type: 'bail', honoProprietaireHt: '450,37', honoLocataireHt: '562,96' } });
  });
});

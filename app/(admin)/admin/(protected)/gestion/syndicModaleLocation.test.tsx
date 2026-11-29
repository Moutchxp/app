// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FicheSyndic } from './FicheSyndic';
import { TITRES_CONTACT } from '../../../../lib/gestion/syndics';

/**
 * 🔴 MODALE « SYNDIC DE LA COPROPRIÉTÉ » DU FORMULAIRE DU BIEN (variante « location », Arno 17/10/2026) — et la Gestion
 * inchangée : un seul bouton de création ; 3 boutons sur une ligne sous l'encadré « déjà connu » ; « Voir le détail »
 * déplie les informations de l'annuaire (lecture seule) ; le rattachement depuis le détail est rendu au formulaire SANS
 * écriture ; « Non, chercher un autre syndic » mène à la RECHERCHE (Arno, 17/11/2026 : « La création n'est JAMAIS accessible sans être passé par
 * la recherche. »). Routes simulées : rien n'est écrit.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const reponse = (d: unknown) => new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } });
const CONNU = { syndic: { id: 2, nom: 'TEST ARNAUD', ville: 'Asnieres Sur Seine' }, copro: { cle: '15 rue carle hebert', libelle: '15 rue Carle Hebert' }, via: ['bien'], biens: [{ id: 7, numero: '219', adresse: '15 rue Carle Hebert' }] };
const FICHE = {
  id: 2, nom: 'TEST ARNAUD', adresse: '1 rue du Cabinet', codePostal: '92600', ville: 'Asnieres Sur Seine', telephone: '0140000000', telephone2: '',
  email: 'cabinet@exemple.test', note: 'Joignable le matin.',
  contacts: [{ id: 21, civilite: 'M.', prenom: 'Arnaud', nom: 'JOREL', titre: 'Responsable de copropriété', tousImmeubles: false, immeubles: [], coordonnees: [{ id: 1, sorte: 'email', libelle: null, valeur: 'arnaud@exemple.test' }] }],
  coproprietes: [{ id: 3, cle: '15 rue carle hebert', libelle: '15 rue Carle Hebert', codePostal: '92400', commune: 'Courbevoie', debut: '2026-01-01', lots: [{ id: 7, numero: '219', adresse: '15 rue Carle Hebert', commune: 'Courbevoie' }] }],
  historique: [],
};

let hote: HTMLDivElement;
let racine: Root;
let ecritures: string[];
let fiche: unknown = FICHE;
beforeEach(() => {
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  ecritures = [];
  fiche = FICHE;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (init?.method !== undefined && init.method !== 'GET') {
      ecritures.push(`${init.method} ${u} ${String(init.body ?? '')}`);
      if (u === '/api/admin/location') {
        fiche = { ...(fiche as typeof FICHE), contacts: [...(fiche as typeof FICHE).contacts, { id: 23, civilite: 'Mme', prenom: 'Zoé', nom: 'NOUVELLE', titre: 'Assistante', tousImmeubles: false, immeubles: [], coordonnees: [{ id: 9, sorte: 'email', libelle: null, valeur: 'zoe@exemple.test' }] }] };
        return reponse({ etat: 'ok', data: { contactId: 23 } });
      }
      return reponse({ ok: true });
    }
    if (u.includes('/syndics/connus')) return reponse({ etat: 'ok', syndics: [CONNU] });
    if (u.includes('/syndics/2')) return reponse({ etat: 'ok', fiche });
    if (u.includes('/syndics/immeubles')) return reponse({ etat: 'ok', disponible: true, immeubles: [] });
    return reponse({ etat: 'ok', syndics: [], comparables: [], contacts: [] });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); vi.unstubAllGlobals(); });

const calmer = async () => { await act(async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); }); };
const bouton = (t: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === t) as HTMLButtonElement | undefined;
const IMMEUBLE = { libelle: '15 rue Carle Hebert', codePostal: '92400', commune: 'Courbevoie' };

describe('🔴 modale syndic — variante « location »', () => {
  it('un seul bouton de création ; 3 boutons sur une ligne ; détail ; rattachement rendu SANS écriture', async () => {
    const choisis: unknown[] = [];
    let fermee = false;
    await act(async () => { racine.render(createElement(FicheSyndic, { syndicId: null, immeubleDepart: IMMEUBLE, variante: 'location', onChoisi: (s: unknown) => choisis.push(s), onFerme: () => { fermee = true; } })); });
    await calmer();
    expect(bouton('Créer un nouveau syndic')).toBeUndefined();
    expect(document.querySelector('[data-syndic-connu]')?.textContent).toContain('Un syndic est déjà connu pour cette adresse');
    expect([...document.querySelectorAll('[data-trois-boutons] button')].map((b) => b.textContent)).toEqual(['Le rattacher à ce bien', 'Voir le détail', 'Non, chercher un autre syndic']);
    await act(async () => { bouton('Voir le détail')!.click(); });
    await calmer();
    const detail = document.querySelector('[data-detail-syndic]') as HTMLElement;
    for (const t of ['TEST ARNAUD', '1 rue du Cabinet', '01 40 00 00 00', 'cabinet@exemple.test', 'M. Arnaud JOREL', 'Responsable de copropriété', 'arnaud@exemple.test', '15 rue Carle Hebert', 'lot 219', 'Joignable le matin.']) {
      expect(detail.textContent, t).toContain(t);
    }
    // Plus aucun lien vers la fiche syndic dans le détail (accord d'Arno, 18/10/2026).
    expect(detail.querySelector('a')).toBeNull();
    expect(detail.textContent).not.toContain('Ouvrir la fiche syndic');
    // Les 3 boutons restent accessibles, détail ouvert ; UN SEUL « Masquer le détail » (celui de la ligne des 3 boutons).
    expect([...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'Masquer le détail')).toHaveLength(1);
    expect([...detail.querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual(['+ Ajouter un contact']);
    expect(document.querySelectorAll('[data-trois-boutons] button')).toHaveLength(3);
    await act(async () => { bouton('Le rattacher à ce bien')!.click(); });
    expect(choisis).toEqual([{ id: 2, nom: 'TEST ARNAUD', ville: 'Asnieres Sur Seine' }]);
    expect(fermee).toBe(true);
    expect(ecritures).toEqual([]);
  });

  it('« Non, chercher un autre syndic » mène à la RECHERCHE (jamais directement à la création)', async () => {
    await act(async () => { racine.render(createElement(FicheSyndic, { syndicId: null, immeubleDepart: IMMEUBLE, variante: 'location', onFerme: () => {} })); });
    await calmer();
    await act(async () => { bouton('Non, chercher un autre syndic')!.click(); });
    await calmer();
    expect(document.querySelector('#fsy-titre')?.textContent).toBe('Syndic de la copropriété');
    expect(document.querySelector('input[type="search"]')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Nom du cabinet');
  });

  it('DÉTAIL : 3 blocs titrés et encadrés ; biens PAR ADRESSE triés commune → voie → numéro ; zone limitée à 3 adresses', async () => {
    const lot = (id: number, numero: string, adresse: string, commune: string, extra = {}) => ({ id, numero, adresse, commune, ...extra });
    const copro = (id: number, libelle: string, codePostal: string, commune: string, lots: unknown[]) => ({ id, cle: libelle.toLowerCase(), libelle, codePostal, commune, debut: '2026-01-01', lots });
    fiche = { ...FICHE, note: null, contacts: [...FICHE.contacts, { id: 22, civilite: null, prenom: null, nom: 'COMPTA', titre: 'Comptable', tousImmeubles: false, immeubles: [],
      coordonnees: [{ id: 2, sorte: 'telephone', libelle: null, valeur: '0611223344' }] }],
      coproprietes: [
        copro(5, '155 avenue Paul Vaillant Couturier', '94250', 'Gentilly', [lot(9, '58', '155 avenue Paul Vaillant Couturier', 'Gentilly')]),
        copro(3, '15 rue Carle Hebert', '92400', 'Courbevoie', [lot(8, '406', '15 rue Carle Hebert', 'Courbevoie', { type: 'Appartement', proprietaires: ['M. JULLIEN'] }), lot(7, '219', '15 rue Carle Hebert', 'Courbevoie')]),
        copro(4, '25 rue Edith Cavell', '92400', 'Courbevoie', [lot(10, '3', '25 rue Edith Cavell', 'Courbevoie')]),
        copro(6, '2 rue Carle Hebert', '92400', 'Courbevoie', []),
      ] };
    await act(async () => { racine.render(createElement(FicheSyndic, { syndicId: null, immeubleDepart: IMMEUBLE, variante: 'location', onFerme: () => {} })); });
    await calmer();
    await act(async () => { bouton('Voir le détail')!.click(); });
    await calmer();
    const detail = document.querySelector('[data-detail-syndic]') as HTMLElement;
    expect([...detail.querySelectorAll('[data-bloc]')].map((b) => b.querySelector('h4')?.textContent))
      .toEqual(['Syndic', 'Contacts du syndic (2)', 'Immeubles et biens gérés (4)']);
    const blocSyndic = detail.querySelector('[data-bloc="syndic"]') as HTMLElement;
    expect(blocSyndic.querySelector('.syl-nom')?.textContent).toBe('TEST ARNAUD');
    expect(blocSyndic.querySelector('a')).toBeNull();
    expect(blocSyndic.textContent).not.toContain('Notes');
    expect(detail.querySelectorAll('[data-carte-contact]')).toHaveLength(2);
    expect([...detail.querySelectorAll('[data-carte-contact]')][1].textContent).toBe('COMPTAComptable06 11 22 33 44'); // 🔴 (Arno, 28/11/2026, 12h17) règle commune
    const adresses = [...detail.querySelectorAll('[data-groupe-adresse] .syl-adresse strong')].map((x) => x.textContent);
    expect(adresses).toEqual(['2 rue Carle Hebert', '15 rue Carle Hebert', '25 rue Edith Cavell', '155 avenue Paul Vaillant Couturier']);
    const lots = [...detail.querySelectorAll('[data-groupe-adresse]')[1].querySelectorAll('[data-lot]')].map((x) => x.textContent);
    expect(lots).toEqual(['lot 219', 'lot 406AppartementM. JULLIEN']);
    // Plus de 3 adresses : zone limitée, défilement interne (la hauteur exacte se mesure au bas de la 3e adresse).
    expect(detail.querySelector('[data-zone-biens]')?.classList.contains('syl-biens--limite')).toBe(true);
    expect(detail.querySelector('[data-indice-defilement]')?.textContent).toBe('↓ Faire défiler : 1 autre adresse');
    const css = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
    expect(css.replace(/\s+/g, '')).toContain('.syl-biens--limite{max-height:19rem;overflow-y:auto');
  });

  it('3 adresses ou moins : aucune limite ; et AUCUN bleu pour le syndic (rose de la Gestion)', async () => {
    await act(async () => { racine.render(createElement(FicheSyndic, { syndicId: null, immeubleDepart: IMMEUBLE, variante: 'location', onFerme: () => {} })); });
    await calmer();
    await act(async () => { bouton('Voir le détail')!.click(); });
    await calmer();
    expect(document.querySelector('[data-zone-biens]')?.classList.contains('syl-biens--limite')).toBe(false);
    expect(document.querySelector('[data-indice-defilement]')).toBeNull();
    const css = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
    const regles = css.split('}').filter((r) => /\.syl-|\.psy-bandeau--connu/.test(r));
    expect(regles.filter((r) => /blue/i.test(r))).toEqual([]);
    expect(css).toContain('.syl-bloc-titre{');
    expect(regles.join('}')).toContain('var(--color-svv-syndic-fond)');
  });

  it('CONTACTS : ceux déjà associés à CETTE adresse en tête, avec le repère rose ; les autres suivent', async () => {
    fiche = { ...FICHE, contacts: [
      { id: 31, civilite: null, prenom: null, nom: 'AUTRE', titre: 'Comptable', tousImmeubles: false, immeubles: ['25 rue edith cavell'], coordonnees: [] },
      { id: 21, civilite: 'M.', prenom: 'Arnaud', nom: 'JOREL', titre: 'Gestionnaire', tousImmeubles: false, immeubles: ['15 rue carle hebert'], coordonnees: [] },
    ] };
    await act(async () => { racine.render(createElement(FicheSyndic, { syndicId: null, immeubleDepart: IMMEUBLE, variante: 'location', onFerme: () => {} })); });
    await calmer();
    await act(async () => { bouton('Voir le détail')!.click(); });
    await calmer();
    const cartes = [...document.querySelectorAll('[data-carte-contact]')];
    expect(cartes.map((c) => c.querySelector('strong')?.textContent)).toEqual(['M. Arnaud JOREL', 'AUTRE']);
    expect(cartes[0].getAttribute('data-associe')).toBe('oui');
    expect(cartes[0].querySelector('.syl-repere')?.textContent).toBe('Déjà associé à cette adresse');
    expect(cartes[1].querySelector('.syl-repere')).toBeNull();
    const css = [...document.querySelectorAll('style')].map((x) => x.textContent).join('').replace(/\s+/g, '');
    expect(css).toContain('.syl-carte--associe{border:2pxsolidvar(--color-svv-syndic-bord)');
  });

  // 🔴🔴 (Arno, 29/11/2026, 14h48, point 3) CE QUE CETTE ÉPREUVE DISAIT AVANT : un petit formulaire à plat (Civilité, Nom *, Prénom, Fonction, Téléphone,
  // E-mail). Désormais LE composant d'édition de contact de la fiche syndic, épuré, avec le contrôle de doublon d'e-mail ; la saisie entière part au serveur.
  const ouvrirAjout = async () => {
    await act(async () => { racine.render(createElement(FicheSyndic, { syndicId: null, immeubleDepart: IMMEUBLE, variante: 'location', onFerme: () => {} })); });
    await calmer();
    await act(async () => { bouton('Voir le détail')!.click(); });
    await calmer();
    await act(async () => { (document.querySelector('[data-ajouter-contact-syndic]') as HTMLButtonElement).click(); });
    return document.querySelector('[data-form-contact-syndic]') as HTMLElement;
  };
  const saisirDans = async (el: Element, v: string) => { await act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, v); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); }); };
  const champDe = (form: HTMLElement, libelle: string) => [...form.querySelectorAll('label.fsy-champ')].find((l) => l.querySelector('span')?.textContent === libelle)!
    .querySelector('input, select') as HTMLInputElement;
  const boutonDe = (form: HTMLElement, t: string) => [...form.querySelectorAll('button')].find((b) => b.textContent === t) as HTMLButtonElement;
  it('« + Ajouter un contact » : LE composant de la fiche syndic (épuré), la saisie entière enregistrée dans l’annuaire du syndic (route), ajouté à la liste', async () => {
    const form = await ouvrirAjout();
    expect(form.className).toContain('fsy-epuree');
    expect(form.querySelector('fieldset.fsy-contact-edit')).not.toBeNull();
    expect([...form.querySelectorAll('.fsy-civilites button')].map((x) => x.textContent)).toEqual(['M.', 'Mme']);
    // la FONCTION : la liste de la GESTION (même source, `TITRES_CONTACT`) + « Personnalisé… »
    expect([...(champDe(form, 'Titre') as unknown as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(['—', ...TITRES_CONTACT, 'Personnalisé…']);
    expect(form.querySelectorAll('input[aria-label="Téléphone du contact"]')).toHaveLength(1);
    expect(boutonDe(form, '+ téléphone')).toBeDefined();
    expect([...form.querySelectorAll('button')].filter((b) => (b.textContent ?? '').includes('Copier') || (b.textContent ?? '').includes('Écrire'))).toEqual([]);
    await act(async () => { boutonDe(form, 'Mme').click(); });
    await saisirDans(champDe(form, 'Prénom'), 'Zoé');
    await saisirDans(champDe(form, 'Nom'), 'Nouvelle');
    await saisirDans(champDe(form, 'Titre'), TITRES_CONTACT[0]);
    await saisirDans(form.querySelector('input[aria-label="Téléphone du contact"]') as Element, '0699990077');
    await saisirDans(form.querySelector('input[aria-label="E-mail du contact"]') as Element, 'zoe@exemple.test');
    await act(async () => { boutonDe(form, 'Valider').click(); });
    await calmer();
    expect(ecritures).toHaveLength(1);
    expect(ecritures[0]).toContain('POST /api/admin/location');
    const corps = JSON.parse(ecritures[0].slice(ecritures[0].indexOf('{')));
    expect(corps).toMatchObject({ action: 'ajouter-contact-syndic', syndicId: 2,
      contact: { civilite: 'Mme', nom: 'Nouvelle', prenom: 'Zoé', fonction: TITRES_CONTACT[0], telephone: '0699990077', email: 'zoe@exemple.test' } });
    expect(corps.contact.saisie).toEqual({ id: null, titre: TITRES_CONTACT[0], prenom: 'Zoé', nom: 'Nouvelle', civilite: 'Mme', tousImmeubles: false, immeubles: [],
      coordonnees: [{ id: null, sorte: 'telephone', libelle: '', valeur: '0699990077' }, { id: null, sorte: 'email', libelle: '', valeur: 'zoe@exemple.test' }] });
    expect([...document.querySelectorAll('[data-carte-contact] strong')].map((x) => x.textContent)).toContain('Mme Zoé NOUVELLE');
    expect(document.querySelector('.syl-ajoute')?.textContent).toContain('rejoint l’annuaire de ce syndic');
    expect(document.querySelector('[data-form-contact-syndic]')).toBeNull();
  });
  it('🔴 (14h48, point 3) un e-mail déjà porté par un contact de ce syndic : la fenêtre « déjà utilisée » AVANT tout envoi ; « Utiliser ce contact existant » : rien n’est créé', async () => {
    const form = await ouvrirAjout();
    await saisirDans(champDe(form, 'Nom'), 'Doublon');
    await saisirDans(form.querySelector('input[aria-label="Téléphone du contact"]') as Element, '0699990078');
    await saisirDans(form.querySelector('input[aria-label="E-mail du contact"]') as Element, 'ARNAUD@exemple.test');
    await act(async () => { boutonDe(form, 'Valider').click(); });
    await calmer();
    expect(ecritures).toEqual([]);
    const fen = document.querySelector('[role="dialog"], [role="alertdialog"]') as HTMLElement;
    expect(fen.textContent).toContain('JOREL');
    await act(async () => { ([...fen.querySelectorAll('button')].find((b) => (b.textContent ?? '').startsWith('Utiliser')) as HTMLButtonElement).click(); });
    await calmer();
    expect(ecritures).toEqual([]);
    expect(document.querySelector('[data-form-contact-syndic]')).toBeNull();
    expect(document.querySelector('.syl-ajoute')?.textContent).toBe('Ce contact est déjà dans l’annuaire de ce syndic : rien n’a été créé.');
  });

  it('la GESTION garde son bouton d’en-tête (« Ajouter un syndic » ; avant : « Créer un nouveau syndic », Arno 17/11/2026) et son encadré à elle', async () => {
    await act(async () => { racine.render(createElement(FicheSyndic, { syndicId: null, immeubleDepart: IMMEUBLE, onFerme: () => {} })); });
    await calmer();
    expect(bouton('Ajouter un syndic')).toBeDefined();
    expect(document.querySelector('[data-trois-boutons]')).toBeNull();
    expect(bouton('Le rattacher à ce bien')).toBeDefined();
  });
});

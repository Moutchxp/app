// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CreationBien } from './CreationBien';
import { ChampFleches } from './ChampFleches';
import { choisirAdresseBan } from './choisirAdresseEssai';
import {
  MANQUE_CHARGES_COPRO, MANQUE_COPROPRIETE, MANQUE_SURFACE_CARREZ, manquesFormulaireBien, surfaceStrictementPositive,
} from '../../../../lib/location/bienComplet';

/**
 * 🔴🔴 Arno (04/12/2026) — LE FORMULAIRE DE BIEN, quatre retouches : ① les flèches « ▼ » à gauche, « ▲ » à droite (actions inchangées) ;
 * ② « Surface Carrez/Boutin m² » obligatoire (astérisque) pour un logement ou un local ; ③ la confirmation de l'année de la taxe foncière (clic,
 * saisie, Entrée) n'envoie JAMAIS le formulaire ; Entrée dans le montant non plus ; ④ « Copropriété » obligatoire, « Paiement des charges »
 * obligatoire quand la copropriété est « Oui ». Les VRAIS composants, routes simulées.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
let container: HTMLDivElement;
let root: Root;
let posts: Record<string, unknown>[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  posts = [];
  Element.prototype.scrollIntoView = function scrollIntoView() {};
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok({ logementId: 9 }); }
    if (String(url).includes('cartesProprietaires=')) return ok([{ id: 1, nom: 'DUPONT Paul', telephone: null, email: null, biens: [] }]);
    // la base à jour (552) : le bloc Taxe foncière propose ses champs
    if (String(url).includes('taxeFonciere=')) return ok({ disponible: true, historique: [], reglage: { bascule: '09-20', debut: '09-01', fin: '10-31' } });
    return ok(null);
  }) as unknown as typeof fetch;
  Object.defineProperty(window, 'location', { value: { href: '' }, writable: true, configurable: true });
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });

const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const clic = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); };
const saisir = async (el: HTMLInputElement, v: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
};
const barre = () => container.querySelector('[data-collant] .loc-manques')?.textContent ?? '';
const modale = () => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].map((d) => d.textContent ?? '').join(' ');
const soumettre = async () => {
  await act(async () => { (container.querySelector('[data-collant] button[type="submit"]') as HTMLButtonElement).click(); });
  await calmer();
  await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
};
const rendre = async () => { await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [1] })); }); await calmer(); };
const pilule = (bloc: string, mot: string) => [...container.querySelectorAll(`${bloc} button`)].find((b) => b.textContent?.replace('✓ ', '') === mot) as HTMLButtonElement;

describe('① les flèches : « ▼ » à gauche, « ▲ » à droite — actions, style et ordre de tabulation suivent', () => {
  function Banc({ sorte, depart }: { sorte: 'etage' | 'pieces'; depart: string }) {
    const [v, setV] = useState(depart);
    return createElement(ChampFleches, { sorte, libelle: 'Essai', valeur: v, onChange: setV });
  }
  for (const [sorte, depart, bas, haut] of [['etage', '3', '2', '4'], ['pieces', '3', '2', '4']] as const) {
    it(`${sorte === 'etage' ? 'Étage' : 'Nombre de pièces'} : ▼ puis ▲ dans le DOM (donc à la tabulation) ; ▼ retire 1, ▲ ajoute 1`, async () => {
      await act(async () => { root.render(createElement(Banc, { sorte, depart })); });
      const boutons = [...container.querySelectorAll('.loc-fleches-boutons button')] as HTMLButtonElement[];
      expect(boutons.map((b) => [b.textContent, b.getAttribute('data-fleche'), b.className, b.type])).toEqual([
        ['▼', 'bas', 'loc-fleche', 'button'], ['▲', 'haut', 'loc-fleche', 'button']]);
      const champ = container.querySelector('input') as HTMLInputElement;
      await clic(boutons[0]);
      expect(champ.value).toBe(bas);
      await clic(container.querySelector('[data-fleche="haut"]')!);
      await clic(container.querySelector('[data-fleche="haut"]')!);
      expect(champ.value).toBe(haut);
    });
  }
  it('dans le formulaire : les deux endroits (« Nombre de pièces », « Étage ») ont ▼ à gauche', async () => {
    await rendre();
    await clic(container.querySelector('[data-famille="logement"]')!);
    for (const sorte of ['pieces', 'etage']) {
      const f = container.querySelector(`[data-champ-fleches="${sorte}"]`) as HTMLElement;
      expect([...f.querySelectorAll('button.loc-fleche')].map((b) => b.textContent)).toEqual(['▼', '▲']);
      expect(f.querySelector('input')?.getAttribute('inputmode')).toBe('numeric'); // (05/12/2026) pavé numérique, « ABC » dans le champ
      expect(f.querySelector('.clv-bascule')?.textContent).toBe('ABC');
    }
  });
});

describe('les règles PURES des obligations', () => {
  it('surface strictement positive, virgule acceptée', () => {
    for (const v of ['45', '45,5', '45.5', '1 045', '0,1']) expect([v, surfaceStrictementPositive(v)]).toEqual([v, true]);
    for (const v of ['', ' ', '0', '0,0', '-3', 'abc', '12m', null, undefined]) expect([v, surfaceStrictementPositive(v)]).toEqual([v, false]);
  });
  it('logement / local : surface exigée ; parking : non ; copropriété exigée si posée ; charges seulement si copropriété = Oui', () => {
    const base = { surfaceCarrez: '', avecCopropriete: true, copropriete: null, avecCharges: true, chargesCopro: null };
    expect(manquesFormulaireBien({ ...base, famille: 'logement' })).toEqual({ surfaceCarrez: MANQUE_SURFACE_CARREZ, copropriete: MANQUE_COPROPRIETE });
    expect(manquesFormulaireBien({ ...base, famille: 'local' })).toEqual({ surfaceCarrez: MANQUE_SURFACE_CARREZ, copropriete: MANQUE_COPROPRIETE });
    expect(manquesFormulaireBien({ ...base, famille: 'parking' })).toEqual({ copropriete: MANQUE_COPROPRIETE });
    expect(manquesFormulaireBien({ ...base, famille: 'logement', surfaceCarrez: '45', copropriete: true })).toEqual({ chargesCopro: MANQUE_CHARGES_COPRO });
    expect(manquesFormulaireBien({ ...base, famille: 'logement', surfaceCarrez: '45', copropriete: true, chargesCopro: 'agence' })).toEqual({});
    expect(manquesFormulaireBien({ ...base, famille: 'logement', surfaceCarrez: '45', copropriete: false })).toEqual({});
    // la question non posée (base sans la 461) : rien d'exigé pour elle
    expect(manquesFormulaireBien({ ...base, famille: 'parking', avecCopropriete: false })).toEqual({});
    expect([MANQUE_SURFACE_CARREZ, MANQUE_COPROPRIETE, MANQUE_CHARGES_COPRO]).toEqual(['Indiquez la surface Carrez/Boutin.',
      'Indiquez si le bien est en copropriété.', 'Indiquez qui paie les charges de copropriété.']);
  });
});

describe('② « Surface Carrez/Boutin m² » obligatoire pour un logement ou un local', () => {
  it('logement : astérisque rouge, ligne dans « Reste à renseigner », liseré et message après l’essai ; une surface > 0 la retire', async () => {
    await rendre();
    await clic(container.querySelector('[data-famille="logement"]')!);
    const intitule = container.querySelector('[data-carrez-intitule]') as HTMLElement;
    expect(intitule.textContent).toBe('Surface Carrez/Boutin m² *');
    expect(intitule.querySelector('.loc-oblig')?.textContent).toBe('*');
    expect(barre()).toContain('Indiquez la surface Carrez/Boutin');
    await soumettre();
    expect(posts).toEqual([]);
    const champ = container.querySelector('[data-carrez]') as HTMLInputElement;
    expect(champ.getAttribute('aria-invalid')).toBe('true');
    expect(champ.closest('.loc-champ')?.classList.contains('loc-champ--manque')).toBe(true);
    expect(champ.closest('.loc-champ')?.querySelector('.loc-manque')?.textContent).toBe('Indiquez la surface Carrez/Boutin.');
    await saisir(champ, '0');
    expect(barre()).toContain('Indiquez la surface Carrez/Boutin');
    await saisir(champ, '45,5');
    expect(barre()).not.toContain('Indiquez la surface Carrez/Boutin');
    expect(champ.hasAttribute('aria-invalid')).toBe(false);
  });
  it('local : la même obligation ; parking nu : aucune (sa surface reste facultative, sans astérisque)', async () => {
    await rendre();
    await clic(container.querySelector('[data-famille="local"]')!);
    expect(container.querySelector('[data-carrez-intitule]')?.textContent).toBe('Surface Carrez/Boutin m² *');
    expect(barre()).toContain('Indiquez la surface Carrez/Boutin');
    await clic(container.querySelector('[data-famille="parking"]')!);
    expect(barre()).not.toContain('Carrez');
    expect(container.textContent).toContain('Surface (m², facultative)');
  });
});

describe('④ « Copropriété » obligatoire ; « Paiement des charges » obligatoire si Copropriété = Oui', () => {
  it('astérisque, plus de « (facultatif) » ; non répondu : dans « Reste à renseigner » ; Oui : les charges exigées (astérisque) ; Non : visibles, facultatives', async () => {
    await rendre();
    await clic(container.querySelector('[data-famille="logement"]')!);
    const copro = container.querySelector('[data-copropriete]') as HTMLElement;
    expect(copro.querySelector('h4')?.textContent).toBe('Copropriété *');
    expect(copro.textContent).toContain('Le logement est-il dans un immeuble en copropriété ?');
    expect(copro.textContent).not.toContain('facultatif');
    expect(barre()).toContain('Indiquez si le bien est en copropriété');
    expect(barre()).not.toContain('Indiquez qui paie les charges de copropriété');
    expect(container.querySelector('[data-charges-copro] h4')?.textContent).toBe('Paiement des charges de copropriété');
    await soumettre();
    expect(posts).toEqual([]);
    expect(copro.classList.contains('loc-charges-bloc--manque')).toBe(true);
    expect(copro.querySelector('.loc-manque')?.textContent).toBe('Indiquez si le bien est en copropriété.');
    await clic(pilule('[data-copropriete]', 'Oui'));
    expect(barre()).not.toContain('Indiquez si le bien est en copropriété');
    expect(barre()).toContain('Indiquez qui paie les charges de copropriété');
    const charges = container.querySelector('[data-charges-copro]') as HTMLElement;
    expect(charges.querySelector('h4')?.textContent).toBe('Paiement des charges de copropriété *');
    expect(charges.classList.contains('loc-charges-bloc--manque')).toBe(true);
    await clic(pilule('[data-charges-copro]', 'Agence'));
    expect(barre()).not.toContain('Indiquez qui paie');
    await clic(pilule('[data-charges-copro]', 'Agence')); // désélectionnée
    expect(barre()).toContain('Indiquez qui paie');
    await clic(pilule('[data-copropriete]', 'Non'));
    expect(barre()).not.toContain('Indiquez qui paie');
    expect(container.querySelector('[data-charges-copro]')).not.toBeNull(); // rien n'est masqué
    expect(container.querySelector('[data-charges-copro] h4')?.textContent).toBe('Paiement des charges de copropriété');
  });
  it('« Reste à renseigner » suit l’ordre du formulaire : la surface avec le bien, puis l’adresse, … les charges, la copropriété', async () => {
    await rendre();
    await clic(container.querySelector('[data-famille="logement"]')!);
    await clic(pilule('[data-copropriete]', 'Oui'));
    const t = barre();
    const i = (m: string) => t.indexOf(m);
    expect(i('Le type de logement est obligatoire')).toBeLessThan(i('Indiquez la surface Carrez/Boutin'));
    expect(i('Indiquez la surface Carrez/Boutin')).toBeLessThan(i('L’adresse du logement est obligatoire'));
    expect(i('Entretien à prévoir')).toBeLessThan(i('Indiquez qui paie les charges de copropriété'));
  });
});

describe('③ la confirmation de l’année de la taxe foncière n’envoie JAMAIS le formulaire', () => {
  const tf = () => container.querySelector('[data-taxe-fonciere]') as HTMLElement;
  const annee = () => tf().querySelector('[data-tf-annee="fiche"] input') as HTMLInputElement;
  const montant = () => tf().querySelector('[data-tf-montant="fiche"] input') as HTMLInputElement;
  const entree = async (el: HTMLInputElement) => {
    let empeche = false;
    await act(async () => { el.focus(); empeche = !el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); });
    await calmer();
    return empeche;
  };
  it('Entrée dans l’année : l’année confirmée, l’envoi implicite empêché, ni modale ni enregistrement ; Entrée dans le montant : rien n’est envoyé', async () => {
    await rendre();
    await clic(container.querySelector('[data-famille="logement"]')!);
    await saisir(montant(), '980');
    expect(annee().getAttribute('data-tf-annee-confirmee')).toBe('non');
    expect(await entree(montant())).toBe(true); // le navigateur n'envoie pas le formulaire
    expect(await entree(annee())).toBe(true);
    expect(annee().getAttribute('data-tf-annee-confirmee')).toBe('oui');
    expect(modale()).not.toContain('Il manque des informations');
    expect(posts).toEqual([]);
    expect(container.querySelector('.loc-manque')).toBeNull(); // aucun « essai » d'enregistrement : pas de messages sous les champs
  });
  it('un CLIC dans l’année, ou une année tapée : confirmée, sans modale ni enregistrement', async () => {
    await rendre();
    await clic(container.querySelector('[data-famille="logement"]')!);
    await saisir(montant(), '980');
    await act(async () => { annee().dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); annee().dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await calmer();
    expect(annee().getAttribute('data-tf-annee-confirmee')).toBe('oui');
    await saisir(annee(), '2025');
    expect(modale()).not.toContain('Il manque des informations');
    expect(posts).toEqual([]);
    expect(container.querySelector('.loc-manque')).toBeNull();
  });
  it('la modale « Il manque des informations » ne s’ouvre QUE sur « Enregistrer le bien »', async () => {
    await rendre();
    await clic(container.querySelector('[data-famille="logement"]')!);
    await soumettre();
    expect(modale()).toContain('Il manque des informations');
  });
});

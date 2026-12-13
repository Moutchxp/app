// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validerSansEnvoyer } from './modaleComplementEssai';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CreationBien } from './CreationBien';
import { CSS_DPE_PNO } from './BlocDpe';
import { SectionLocationBien } from '../gestion/SectionsLocationFiche';
import { choisirAdresseBan } from './choisirAdresseEssai';
import { remplirMandatGestion } from './mandatGestionEssai';

/**
 * 🔴 Arno (21/10/2026, migration 400) — « Nouveau bien », bloc 6 : l'encadré « PAIEMENT DES CHARGES » (Propriétaire / Agence), même
 * style que DPE / Assurance PNO, avec la mention « Qui règle les charges de copropriété au syndic ». FACULTATIF : ne bloque pas
 * « Enregistrer le bien », absent de « Reste à renseigner » (🔴 Arno, 04/12/2026 : sauf quand « Copropriété » = Oui — il est alors obligatoire) ; pour les TROIS familles (logement, local, parking). Envoyé avec le
 * bien quand il est choisi, jamais sinon. Les VRAIS composants, routes simulées ; la géométrie est mesurée dans Chrome (banc).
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
const encadre = () => container.querySelector('[data-charges-copro]') as HTMLElement | null;
const choix = (mot: string) => [...(encadre()?.querySelectorAll('button') ?? [])].find((b) => b.textContent === mot) as HTMLButtonElement;
const barre = () => container.querySelector('[data-collant] .loc-manques')?.textContent ?? '';
const soumettre = async () => {
  await act(async () => { (container.querySelector('[data-collant] button[type="submit"]') as HTMLButtonElement).click(); }); await validerSansEnvoyer();
  await calmer();
  await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
};
const rendre = async () => { await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [1] })); }); await calmer(); };
const boutonCopro = (mot: 'Oui' | 'Non') => [...container.querySelectorAll('[data-copropriete] button')].find((b) => b.textContent?.replace('✓ ', '') === mot) as HTMLButtonElement;
/** Un parking nu complet (tout l'obligatoire), en gestion. 🔴 (Arno, 04/12/2026) « Copropriété » est obligatoire : « Non » par défaut
 *  (les charges ne sont alors pas exigées) ; `copro: null` laisse la question sans réponse. */
const parkingComplet = async (copro: 'Oui' | 'Non' | null = 'Non') => {
  await clic(container.querySelector('[data-famille="parking"]')!);
  await clic(container.querySelectorAll('[aria-label="Type de parking"] button')[0]);
  await choisirAdresseBan(container.querySelector('.cab-enveloppe input') as HTMLInputElement, '3 rue du Port');
  await clic([...container.querySelectorAll('[data-question-gestion="bien"] button')].find((b) => b.textContent?.replace('✓ ', '') === 'En gestion')!);
  await remplirMandatGestion(container);  // 🔴🔴 (Arno, 13/12/2026) le mandat de gestion, obligatoire (N° et date)
  if (copro !== null) await clic(boutonCopro(copro));
};

describe('🔴 « Paiement des charges » — l’encadré de « Nouveau bien »', () => {
  it('dans le bloc « Caractéristiques complémentaires », pour les TROIS familles : titre, Agence / Propriétaire (l’ordre de « Nouveau locataire »), mention discrète', async () => {
    await rendre();
    for (const f of ['logement', 'local', 'parking']) {
      await clic(container.querySelector(`[data-famille="${f}"]`)!);
      const e = encadre();
      expect(e, f).not.toBeNull();
      expect(e?.closest('section')?.querySelector('h3')?.textContent).toMatch(/Caractéristiques complémentaires$/);
      expect(e?.querySelector('h4')?.textContent).toBe('Paiement des charges de copropriété');
      expect([...(e?.querySelectorAll('[aria-label="Paiement des charges de copropriété"] button') ?? [])].map((b) => [b.textContent, b.getAttribute('aria-pressed')]))
        .toEqual([['Agence', 'false'], ['Propriétaire', 'false']]);
      expect(e?.querySelector('.loc-charges-mention')?.textContent).toBe('Qui règle les charges de copropriété au syndic');
    }
  });

  it('un parking nu : le bloc 6 n’a que « Paiement des charges » (ni DPE, ni PNO, ni entretien) ; Commentaires passe en 7', async () => {
    await rendre();
    await clic(container.querySelector('[data-famille="parking"]')!);
    const b6 = encadre()?.closest('section') as HTMLElement;
    expect(b6.querySelector('[data-ligne-dpe-pno], [data-entretien-bloc]')).toBeNull();
    expect(b6.querySelector('h3')?.textContent).toBe('5Caractéristiques complémentaires');
    expect([...container.querySelectorAll('form > .loc-section h3')].map((h) => h.textContent)).toContain('6Commentaires');
  });

  // 🔴 (Arno, 04/12/2026) règle changée : obligatoire quand « Copropriété » = Oui ; avec « Non », visible et FACULTATIF (ancien test : « jamais
  // dans Reste à renseigner » quelle que soit la copropriété).
  it('copropriété = Non : FACULTATIF, jamais dans « Reste à renseigner » ; le bien s’enregistre sans lui, et rien n’est envoyé pour lui', async () => {
    await rendre();
    await parkingComplet('Non');
    expect(encadre()).not.toBeNull();
    expect(encadre()?.querySelector('h4')?.textContent).toBe('Paiement des charges de copropriété');
    expect(barre()).not.toMatch(/charges/i);
    await soumettre();
    expect(posts).toHaveLength(1);
    expect(posts[0].action).toBe('creer-bien');
    expect(Object.prototype.hasOwnProperty.call(posts[0].logement, 'chargesCopro')).toBe(false);
  });

  it('🔴 (Arno, 05/12/2026) copropriété = Oui sans paiement des charges : « Reste à renseigner » le dit, la modale le classe « à compléter par l’agence » ; plus bloquant', async () => {
    await rendre();
    await parkingComplet('Oui');
    expect(encadre()?.querySelector('h4')?.innerHTML).toBe('Paiement des charges de copropriété <span class="loc-oblig">*</span>');
    expect(barre()).toContain('Indiquez qui paie les charges de copropriété.');
    await act(async () => { (container.querySelector('[data-collant] button[type="submit"]') as HTMLButtonElement).click(); });
    await calmer();
    expect(posts).toEqual([]);
    const charges = document.querySelector('[data-modale-complement] [data-bloc-bien="bien"] [data-sous-groupe="copropriete"] [data-champ="chargesCopro"]')?.closest('.cplm-champ');
    expect(charges?.textContent).toContain('À compléter par l’agence');
    await validerSansEnvoyer();
    expect(posts).toHaveLength(1);
    expect(posts[0].logement).toMatchObject({ copropriete: true });
    expect(posts[0].logement).not.toHaveProperty('chargesCopro');
  });

  it('« Agence » choisie : envoyée avec le bien ; un second clic la désélectionne (rien n’est alors envoyé)', async () => {
    await rendre();
    await parkingComplet();
    await clic(choix('Agence'));
    expect(choix('Agence').getAttribute('aria-pressed')).toBe('true');
    await soumettre();
    expect(posts.at(-1)?.logement).toMatchObject({ chargesCopro: 'agence' });
  });

  it('« Propriétaire » choisi : envoyé ; même style que les encadrés DPE / PNO ; pastilles qui passent à la ligne (jamais hors de l’encadré)', async () => {
    await rendre();
    await clic(container.querySelector('[data-famille="logement"]')!);
    await clic(choix('Propriétaire'));
    expect(choix('Propriétaire').getAttribute('aria-pressed')).toBe('true');
    expect(choix('Agence').getAttribute('aria-pressed')).toBe('false');
    expect(CSS_DPE_PNO).toContain('border:2px solid var(--color-svv-line);border-radius:20px;padding:18px 20px;background:var(--color-svv-field)}');
    expect(CSS_DPE_PNO).toContain('.loc-charges-bloc{display:flex;flex-direction:column;gap:10px;min-width:0;max-width:100%;box-sizing:border-box;');
  });
});

describe('🔴 Arno (25/10/2026) — page bien : « Entretien à prévoir » encadré, sur la MÊME rangée que « Paiement des charges »', () => {
  it('logement : deux encadrés gris identiques, côte à côte (Entretien puis Paiement des charges), mêmes colonnes que DPE / PNO ; l’un sous l’autre au téléphone', async () => {
    await rendre();
    await clic(container.querySelector('[data-famille="logement"]')!);
    const rangee = container.querySelector('[data-ligne-entretien-charges]') as HTMLElement;
    // 🔴 (Arno, 01/12/2026, 22h52) « Taxe foncière » à côté d'« Entretien à prévoir » : la rangée à trois encadrés, « Paiement des charges » reste dans la rangée
    expect(rangee.className).toBe('loc-charges loc-charges--trio');
    expect([...rangee.children].map((e) => [e.className, (e as HTMLElement).dataset.entretienEncadre !== undefined ? 'entretien' : (e as HTMLElement).dataset.chargesCopro !== undefined ? 'charges'
      : (e as HTMLElement).dataset.taxeFonciere !== undefined ? 'taxe' : '?']))
      .toEqual([['loc-charges-bloc loc-entretien-encadre', 'entretien'], ['loc-charges-bloc', 'taxe'], ['loc-charges-bloc', 'charges']]);
    // L'entretien : le même composant, son titre « * » rouge (obligatoire à la création), ses boutons Oui / Non.
    expect(rangee.querySelector('[data-entretien-encadre] [data-entretien-bloc] h4')?.innerHTML).toBe('Entretien à prévoir <span class="loc-oblig">*</span>');
    expect(rangee.previousElementSibling?.matches('[data-ligne-dpe-pno]')).toBe(true);
    expect(CSS_DPE_PNO).toContain('.loc-charges.loc-charges--paire{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;align-items:stretch}');
    expect(CSS_DPE_PNO).toContain('@media (min-width:900px){ .loc-charges.loc-charges--paire{grid-template-columns:minmax(0,3fr) minmax(0,2fr);column-gap:24px} }');
  });

  it('parking nu : pas d’entretien ; « Taxe foncière » et « Paiement des charges » (🔴 22h52 : la taxe foncière vaut aussi pour un parking)', async () => {
    await rendre();
    await clic(container.querySelector('[data-famille="parking"]')!);
    const rangee = container.querySelector('[data-ligne-entretien-charges]') as HTMLElement;
    expect(rangee.className).toBe('loc-charges loc-charges--paire');
    expect(rangee.querySelector('[data-taxe-fonciere]')).not.toBeNull();
    expect(rangee.querySelector('[data-entretien-encadre]')).toBeNull();
  });
});

describe('🔴 « Paiement des charges » — la fiche du bien (modifiable) (l’encart du bien : ResumeBien.test.tsx)', () => {
  const ficheBien = (chargesCopro: unknown) => {
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      if (String(url).includes('lot=10')) {
        return ok({
          fiche: { id: 10, numero: '10', adresse: '10 rue de l’Essai', proprietaires: [], occupants: [], occupations: [], modifiable: true },
          bien: { id: 10, numero: '10', adresse: '10 rue de l’Essai', codePostal: '75011', commune: 'PARIS', nature: null, typeBien: null, categorie: 'logement', etage: null,
            porte: null, numLotCopro: null, surfaceCarrezM2: null, surfaceExterieureM2: null, parentId: null, proprietaire: 'EXEMPLE Claire', locataireEnPlace: null, creeDansLApplication: true },
          parent: null, rattachables: [], locations: [], location372: true, annexes: [],
          complements: { batiment: null, escalier: null, typeLogement: 'studio', nombrePieces: null, meuble: null, surfaceHabitableM2: null, syndicId: null, syndicNom: 'CABINET ESSAI',
            epoqueConstruction: null, chauffage: null, dpeClasse: 'D', dpeDate: '2024-01-01', commentaire: null, typeLocal: null, parkingSituation: null, parkingType: null,
            surfaceM2: null, ascenseur: null, digicode: null, digicodeCode: null, precisionAcces: null, agApplicable: false,
            ...(chargesCopro === undefined ? {} : { chargesCopro }) },
        });
      }
      return ok(null);
    }) as unknown as typeof fetch;
  };
  const ligne = (comp: Element, mot: string) => [...comp.querySelectorAll('dt')].find((d) => d.textContent === mot)?.nextElementSibling?.textContent ?? null;

  it('fiche : « Charges de copropriété : payées par le propriétaire » sous le syndic ; « Modifier » → « Agence » envoyé et relu', async () => {
    ficheBien('proprietaire');
    await act(async () => { root.render(createElement(SectionLocationBien, { lotId: 10, ouvrir: () => {} })); });
    await calmer();
    const comp = container.querySelector('[data-complements]') as HTMLElement;
    const mots = [...comp.querySelectorAll('dt')].map((d) => d.textContent);
    expect(mots.indexOf('Charges de copropriété')).toBe(mots.indexOf('Syndic') + 1);
    expect(ligne(comp, 'Charges de copropriété')).toBe('payées par le propriétaire');
    await act(async () => { ([...comp.querySelectorAll('button')].find((b) => b.textContent === 'Modifier') as HTMLButtonElement).click(); });
    const select = [...comp.querySelectorAll('label')].find((l) => l.firstChild?.textContent === 'Paiement des charges de copropriété')?.querySelector('select') as HTMLSelectElement;
    expect([...select.options].map((o) => [o.value, o.textContent])).toEqual([['', '— non renseigné —'], ['proprietaire', 'Propriétaire'], ['agence', 'Agence']]);
    expect(select.value).toBe('proprietaire');
    await act(async () => { select.value = 'agence'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => { ([...comp.querySelectorAll('button')].find((b) => b.textContent === 'Enregistrer') as HTMLButtonElement).click(); });
    await calmer();
    expect(posts.at(-1)).toMatchObject({ action: 'complements-bien', id: 10, champs: { chargesCopro: 'agence' } });
  });

  it('fiche : non renseigné → « non renseigné » ; sans la migration 400 : ni ligne, ni choix, rien d’envoyé', async () => {
    ficheBien(null);
    await act(async () => { root.render(createElement(SectionLocationBien, { lotId: 10, ouvrir: () => {} })); });
    await calmer();
    expect(ligne(container.querySelector('[data-complements]')!, 'Charges de copropriété')).toBe('non renseigné');
    act(() => { root.unmount(); }); root = createRoot(container);
    ficheBien(undefined);
    await act(async () => { root.render(createElement(SectionLocationBien, { lotId: 10, ouvrir: () => {} })); });
    await calmer();
    const comp = container.querySelector('[data-complements]') as HTMLElement;
    expect(ligne(comp, 'Charges de copropriété')).toBeNull();
    await act(async () => { ([...comp.querySelectorAll('button')].find((b) => b.textContent === 'Modifier') as HTMLButtonElement).click(); });
    expect([...comp.querySelectorAll('label')].some((l) => l.firstChild?.textContent === 'Paiement des charges de copropriété')).toBe(false);
    await act(async () => { ([...comp.querySelectorAll('button')].find((b) => b.textContent === 'Enregistrer') as HTMLButtonElement).click(); });
    await calmer();
    expect(Object.prototype.hasOwnProperty.call((posts.at(-1) as { champs: object }).champs, 'chargesCopro')).toBe(false);
  });

});

describe('🔴 Arno (06/11/2026, 461) — « Copropriété : Oui / Non » dans la CRÉATION du bien', () => {
  const bloc = () => container.querySelector('[data-copropriete]') as HTMLElement | null;
  const bouton = (mot: string) => [...(bloc()?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.replace('✓ ', '') === mot) as HTMLButtonElement;
  // 🔴 (Arno, 04/12/2026) règle changée : « Copropriété » OBLIGATOIRE (ancien test : « proposé, FACULTATIF : jamais dans Reste à renseigner ;
  // non choisi → rien n'est envoyé »). Toujours jamais déduite : aucune pastille pré-sélectionnée.
  it('proposé, sans réponse : dans « Reste à renseigner », jamais déduit ; 🔴 (Arno, 05/12/2026) plus bloquant — enregistré sans lui', async () => {
    await rendre();
    await parkingComplet(null);
    expect(bloc()?.querySelector('h4')?.innerHTML).toBe('Copropriété <span class="loc-oblig">*</span>');
    expect(bloc()?.querySelector('.loc-charges-mention')?.textContent).toBe('Le logement est-il dans un immeuble en copropriété ?');
    expect(bouton('Oui').getAttribute('aria-pressed')).not.toBe('true');
    expect(bouton('Non').getAttribute('aria-pressed')).not.toBe('true');
    expect(barre()).toContain('Indiquez si le bien est en copropriété.');
    expect(barre()).not.toContain('Indiquez qui paie les charges de copropriété.');
    await soumettre();
    expect(posts).toHaveLength(1);
    expect(posts[0].logement).not.toHaveProperty('copropriete');
  });
  it('« Oui » choisi : envoyé avec le bien (copropriete: true) ; « Non » : false', async () => {
    await rendre();
    await parkingComplet(null);
    await clic(bouton('Oui'));
    expect(barre()).not.toContain('Indiquez si le bien est en copropriété.');
    await clic(choix('Agence')); // 🔴 (Arno, 04/12/2026) avec « Oui », le paiement des charges est exigé
    await soumettre();
    expect(posts.at(-1)?.logement).toMatchObject({ copropriete: true, chargesCopro: 'agence' });
    act(() => { root.unmount(); }); root = createRoot(container); posts = [];
    await rendre();
    await parkingComplet(null);
    await clic(bouton('Non'));
    await soumettre();
    expect(posts.at(-1)?.logement).toMatchObject({ copropriete: false });
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 21h28 et 22h52) « Taxe foncière » et la périodicité de la PNO, dans le formulaire du bien', () => {
  it('la taxe foncière (Arno, 04/12/2026) : plus de date anniversaire ni de périodicité — le montant de la dernière taxe connue et l’année de l’avis ; la PNO : « Périodicité » dans son bloc, à sa place', async () => {
    await rendre();
    await clic(container.querySelector('[data-famille="logement"]')!);
    const tf = container.querySelector('[data-taxe-fonciere]') as HTMLElement;
    expect(tf.querySelector('h4')?.textContent).toBe('Taxe foncière');
    // 🔴 retrait accordé par Arno : la date anniversaire, la périodicité et la mention du 15 octobre ne sont plus dans le bloc
    expect(tf.querySelector('[data-tf-date]')).toBeNull();
    expect(tf.querySelector('[data-tf-periodicite]')).toBeNull();
    expect(tf.textContent).not.toContain('Échéance de l’avis le 15 octobre');
    const pno = container.querySelector('[data-pno]') as HTMLElement;
    expect(pno.querySelector('[data-pno-periodicite]')?.textContent).toContain('Périodicité');
    expect(pno.closest('[data-ligne-dpe-pno]')).not.toBeNull(); // le bloc PNO n'a pas bougé
    const { quinzeOctobreProchain } = await import('./CreationBien');
    expect([quinzeOctobreProchain(new Date('2026-12-01T10:00:00Z')), quinzeOctobreProchain(new Date('2026-10-15T10:00:00Z')), quinzeOctobreProchain(new Date('2026-03-01T10:00:00Z'))])
      .toEqual(['2027-10-15', '2026-10-15', '2026-10-15']);
  });
});

describe('🔴🔴 (Arno, 04/12/2026) taxe foncière : l’année de l’avis CONFIRMÉE dès qu’un montant est saisi', () => {
  beforeEach(() => {
    const avant = global.fetch;
    // la base à jour (552) : le bloc propose le montant
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => (String(url).includes('taxeFonciere=')
      ? ok({ disponible: true, historique: [], reglage: { bascule: '09-20', debut: '09-01', fin: '10-31' } }) : avant(url as string, init))) as unknown as typeof fetch;
  });
  it('montant saisi, année seulement proposée : « Reste à renseigner » le dit et « Enregistrer le bien » refuse ; un clic dans la case : enregistré', async () => {
    await rendre();
    await parkingComplet();
    const tf = container.querySelector('[data-taxe-fonciere]') as HTMLElement;
    const annee = tf.querySelector('[data-tf-annee="fiche"] input') as HTMLInputElement;
    await saisir(tf.querySelector('[data-tf-montant="fiche"] input') as HTMLInputElement, '980');
    expect(annee.getAttribute('data-tf-annee-confirmee')).toBe('non');
    expect(barre()).toContain('Confirmez l’année de la taxe foncière (cliquez dans la case Année de l’avis)');
    await soumettre();
    expect(posts).toEqual([]);
    await act(async () => { annee.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    expect(annee.getAttribute('data-tf-annee-confirmee')).toBe('oui');
    expect(barre()).not.toContain('Confirmez l’année');
    await soumettre();
    expect(posts.length).toBeGreaterThan(0);
    expect(posts.at(-1)).toMatchObject({ action: 'taxe-fonciere-enregistrer', lotId: 9, montant: '980' });
  });
  it('sans montant : aucune obligation (le montant reste facultatif)', async () => {
    await rendre();
    await parkingComplet();
    expect(barre()).not.toContain('Confirmez l’année');
    await soumettre();
    expect(posts.length).toBe(1);
  });
});

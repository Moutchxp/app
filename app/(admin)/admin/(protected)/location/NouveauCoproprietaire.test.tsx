// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { validerSansEnvoyer } from './modaleComplementEssai';
import { CreationBien } from './CreationBien';
import { choisirAdresseBan } from './choisirAdresseEssai';
import { LEGENDE_AJOUT_COPRO, MOTIF_COPRO_EN_COURS, manquesNouveauCopro } from '../../../../lib/location/coproprietaireNouveau';

/**
 * 🔴🔴 Arno (13/12/2026) — « Nouveau bien » : « il faut pouvoir ajouter manuellement un nouveau propriétaire dès cet écran, en affichant à droite du ou des
 * contacts déjà rattachés (cette case ne s'affiche qu'après avoir sélectionné et rattaché via le moteur de recherche au moins un contact propriétaire)
 * une case du même type que la case "Ajouter" de l'écran Nouveau propriétaire […] elle ne se déploie que si on clique sur "Ajouter". » Les VRAIS
 * composants ; routes simulées : rien n'est écrit.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
let container: HTMLDivElement; let root: Root; let posts: Record<string, unknown>[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  posts = [];
  Element.prototype.scrollIntoView = function scrollIntoView() {};
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok({ logementId: 9 }); }
    const u = String(url);
    if (u.includes('cartesProprietaires=')) return ok([{ id: 1, nom: 'DUPONT Paul', telephone: '+33611111111', email: 'paul@exemple.fr', biens: ['3 rue du Port'] }]);
    return ok(null);
  }) as unknown as typeof fetch;
  Object.defineProperty(window, 'location', { value: { href: '' }, writable: true, configurable: true });
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const clic = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await calmer(); };
const saisir = async (el: HTMLInputElement, v: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
};
const rendre = async (ids: number[]) => {
  await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: ids })); });
  await calmer(); await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); await calmer();
};
const formulaire = () => container.querySelector('[data-copro-formulaire]') as HTMLElement | null;
const champNom = () => [...formulaire()!.querySelectorAll('label.cp-champ')].find((l) => l.querySelector('.cp-champ-mot')?.textContent === 'Nom')!.querySelector('input') as HTMLInputElement;
const valeurs = () => [...formulaire()!.querySelectorAll('input[aria-label="Valeur"]')] as HTMLInputElement[];
const bouton = (dans: Element, mot: string) => [...dans.querySelectorAll('button')].find((b) => b.textContent?.trim() === mot) as HTMLButtonElement | undefined;
const remplir = async (nom: string, tel: string, mel: string) => {
  await saisir(champNom(), nom);
  const [t, m] = valeurs();
  await saisir(t, tel);
  await saisir(m, mel);
};
const valider = async () => { await act(async () => { (formulaire()!.querySelector('[data-enregistrer-carte]') as HTMLButtonElement).click(); }); await calmer(); };
const barre = () => container.querySelector('[data-collant] .loc-manques')?.textContent ?? '';

describe('🔴🔴 la règle de la carte (le nom, un téléphone ET un e-mail) — la même pour l’écran et le serveur', () => {
  it('chaque manque sous son champ ; complète : rien', () => {
    expect(manquesNouveauCopro({ nom: '', coordonnees: [] })).toEqual({ nom: 'Le nom est obligatoire.', telephone: 'Un téléphone est obligatoire.', email: 'Un e-mail est obligatoire.' });
    expect(manquesNouveauCopro({ nom: 'MARTIN', coordonnees: [{ sorte: 'telephone', valeur: '06 12 34 56 78', libelle: 'Mobile' }] })).toEqual({ email: 'Un e-mail est obligatoire.' });
    expect(manquesNouveauCopro({ nom: 'MARTIN', coordonnees: [{ sorte: 'telephone', valeur: '0612345678', libelle: '' }, { sorte: 'email', valeur: 'a@b.fr', libelle: '' }] })).toEqual({});
  });
});

describe('🔴🔴 « + Ajouter » à droite des cartes propriétaires', () => {
  it('aucune carte avant le premier propriétaire rattaché', async () => {
    await rendre([]);
    expect(container.querySelector('[data-ajout-copro]')).toBeNull();
  });

  it('après le rattachement : à DROITE de la dernière carte propriétaire, repliée, avec la légende d’Arno ; « Annuler » la replie sans rien garder', async () => {
    await rendre([1]);
    const tuile = container.querySelector('[data-ajout-copro]') as HTMLElement;
    expect(tuile).not.toBeNull();
    const carte = container.querySelector('[data-carte-proprietaire="1"]') as HTMLElement;
    expect(carte.compareDocumentPosition(tuile) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tuile.parentElement).toBe(carte.parentElement);
    expect(tuile.querySelector('[data-ajout-copro-bouton]')?.textContent).toBe('+ Ajouter');
    expect(tuile.querySelector('[data-ajout-copro-legende]')?.textContent).toBe(LEGENDE_AJOUT_COPRO);
    expect(LEGENDE_AJOUT_COPRO).toBe('(Ajout d’un nouveau copropriétaire non encore client)');
    expect(formulaire()).toBeNull();
    await clic(tuile.querySelector('[data-ajout-copro-bouton]')!);
    expect(formulaire()?.getAttribute('data-copro-formulaire')).toBe('ajout');
    expect(bouton(formulaire()!, 'Valider')).toBeDefined();
    expect(bouton(formulaire()!, 'Annuler')).toBeDefined();
    expect(container.querySelector('[data-ajout-copro]')).toBeNull();
    await saisir(champNom(), 'MARTIN');
    await clic(bouton(formulaire()!, 'Annuler')!);
    expect(formulaire()).toBeNull();
    expect(container.querySelector('[data-ajout-copro]')).not.toBeNull();
    expect(container.querySelector('[data-copro-saisi]')).toBeNull();
    await clic(container.querySelector('[data-ajout-copro-bouton]')!);
    expect(champNom().value).toBe('');
  });

  it('« Valider » reste grisé sans le nom, un téléphone ET un e-mail ; une carte ouverte bloque l’enregistrement (« Reste à renseigner »)', async () => {
    await rendre([1]);
    await clic(container.querySelector('[data-ajout-copro-bouton]')!);
    const valide = () => (formulaire()!.querySelector('[data-enregistrer-carte]') as HTMLButtonElement).disabled;
    expect(valide()).toBe(true);
    await saisir(champNom(), 'MARTIN');
    await saisir(valeurs()[0], '0622334455');
    expect(valide()).toBe(true);
    await saisir(valeurs()[1], 'claire.martin@exemple.fr');
    expect(valide()).toBe(false);
    expect(barre()).toContain(MOTIF_COPRO_EN_COURS.replace(/\.$/, ''));
  });

  it('validé : une carte au format des cartes propriétaires, « + Ajouter » revient à droite ; un deuxième, puis l’envoi crée les deux AVEC le bien', async () => {
    await rendre([1]);
    await clic(container.querySelector('[data-ajout-copro-bouton]')!);
    await remplir('MARTIN', '0622334455', 'claire.martin@exemple.fr');
    await valider();
    const premier = container.querySelector('[data-copro-saisi]') as HTMLElement;
    expect(premier.classList.contains('loc-carte-lue')).toBe(true);
    expect(premier.querySelector('.cp-nom')?.textContent).toBe('MARTIN');
    expect(premier.querySelector('[data-copro-mention]')?.textContent).toBe('Nouveau copropriétaire : sa fiche est créée avec le bien.');
    expect(container.querySelector('[data-proprietaires] h4')?.textContent).toBe('Propriétaires (2)');
    const tuile = container.querySelector('[data-ajout-copro]') as HTMLElement;
    expect(premier.compareDocumentPosition(tuile) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await clic(tuile.querySelector('[data-ajout-copro-bouton]')!);
    await remplir('LEROY', '0633445566', 'paul.leroy@exemple.fr');
    await valider();
    expect(container.querySelectorAll('[data-copro-saisi]')).toHaveLength(2);
    expect(barre()).not.toContain(MOTIF_COPRO_EN_COURS.replace(/\.$/, ''));
    // le reste du socle, puis l'envoi
    await clic(container.querySelector('[data-famille="parking"]')!);
    await clic(container.querySelectorAll('[aria-label="Type de parking"] button')[0]);
    await choisirAdresseBan(container.querySelector('.cab-enveloppe input') as HTMLInputElement, '3 rue du Port');
    await clic([...container.querySelectorAll('[data-copropriete] button')].find((b) => b.textContent?.replace('✓ ', '') === 'Non')!);
    await clic([...container.querySelectorAll('[data-question-gestion="bien"] .loc-oui-non button')].find((b) => b.textContent?.replace('✓ ', '') === 'Location seule')!);
    await act(async () => { (container.querySelector('[data-collant] button[type="submit"]') as HTMLButtonElement).click(); }); await validerSansEnvoyer();
    await calmer(); await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    const envoi = posts.find((p) => p.action === 'creer-bien') as Record<string, unknown> | undefined;
    expect(envoi?.proprietaireIds).toEqual([1]);
    const nouveaux = envoi?.nouveauxCoproprietaires as { champs: { nom: string; coordonnees: { sorte: string; valeur: string }[] }; origine: unknown }[];
    expect(nouveaux.map((x) => x.champs.nom)).toEqual(['MARTIN', 'LEROY']);
    expect(nouveaux[0].champs.coordonnees.map((k) => k.sorte)).toEqual(['telephone', 'email']);
    expect(nouveaux[0].origine).toBeNull();
  });

  it('la carte vit DANS le formulaire du bien : pas de <form> dans un <form>, « Valider » ne soumet pas le bien, « Entrée » valide la carte seule', async () => {
    await rendre([1]);
    await clic(container.querySelector('[data-ajout-copro-bouton]')!);
    const carte = formulaire()!;
    expect(carte.querySelector('form')).toBeNull();
    expect(carte.querySelector('[data-carte-imbriquee]')?.tagName).toBe('DIV');
    expect(container.querySelectorAll('form')).toHaveLength(1);
    expect((carte.querySelector('[data-enregistrer-carte]') as HTMLButtonElement).type).toBe('button');
    const entree = async (el: HTMLElement) => {
      const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      await act(async () => { el.dispatchEvent(e); }); await calmer();
      return e.defaultPrevented;
    };
    // incomplète : « Entrée » est retenue (aucun envoi du bien), la carte reste ouverte
    await saisir(champNom(), 'MARTIN');
    expect(await entree(champNom())).toBe(true);
    expect(formulaire()).not.toBeNull();
    // complète : « Entrée » la valide, elle seule
    await saisir(valeurs()[0], '0622334455');
    await saisir(valeurs()[1], 'claire.martin@exemple.fr');
    expect(await entree(valeurs()[1])).toBe(true);
    expect(formulaire()).toBeNull();
    expect(container.querySelector('[data-copro-saisi] .cp-nom')?.textContent).toBe('MARTIN');
    expect(posts).toHaveLength(0);
  });

  it('✕ retire un copropriétaire validé (rien n’était créé) ; « Modifier » le rouvre sur place, avec sa saisie', async () => {
    await rendre([1]);
    await clic(container.querySelector('[data-ajout-copro-bouton]')!);
    await remplir('MARTIN', '0622334455', 'claire.martin@exemple.fr');
    await valider();
    await clic(container.querySelector('[data-copro-modifier]')!);
    expect(formulaire()?.getAttribute('data-copro-formulaire')).toBe('modification');
    expect(champNom().value).toBe('MARTIN');
    await clic(bouton(formulaire()!, 'Annuler')!);
    expect(container.querySelector('[data-copro-saisi] .cp-nom')?.textContent).toBe('MARTIN');
    await clic(container.querySelector('[data-copro-saisi] [aria-label="Retirer MARTIN de ce bien"]')!);
    expect(container.querySelector('[data-copro-saisi]')).toBeNull();
    expect(container.querySelector('[data-proprietaires] h4')?.textContent).toBe('Propriétaires (1)');
  });
});

describe('🔴🔴 le serveur : contrôlé avant tout, créé DANS la transaction du bien, APRÈS les propriétaires choisis', () => {
  const src = readFileSync('app/lib/location/creationBienRepo.ts', 'utf8').replace(/\s+/g, ' ');
  it('« Nouveau bien » prépare les copropriétaires avant toute écriture, et les suites après un succès seulement', () => {
    const f = src.slice(src.indexOf('export async function creerBienVerifie('), src.indexOf('export interface CoproprietaireSaisi'));
    expect(f).toContain('const nc = await preparerNouveauxCoproprietaires(s.nouveauxCoproprietaires, auteur);');
    // 🔴🔴 (Arno, 13/12/2026, point 2) un doublon signalé : l'issue « doublon_proprietaire » (le comparatif) ; tout autre refus : le refus
    expect(f).toContain("if (!nc.ok) return nc.doublon !== undefined ? { etat: 'doublon_proprietaire', motif: nc.motif, data: nc.doublon } : { etat: 'refus', motif: nc.motif };");
    expect(f).toContain('creerBienInterne({ ...s, nouveauxProprietaires: nc.preparees, nouveauxEnDernier: true }, auteur, { exigerTauxGestion: true, exigerMandat: true });');
    expect(f).toContain("if (r.etat === 'ok') for (const p of nc.preparees) await apresCreationPersonne(p);");
  });
  it('la carte exige le nom, un téléphone et un e-mail (la règle de l’écran), l’origine avec la 425, la préparation commune de l’annuaire', () => {
    const f = src.slice(src.indexOf('export async function preparerNouveauxCoproprietaires('), src.indexOf('async function creerBienInterne('));
    expect(f).toContain('manquesNouveauCopro({ nom: c.nom, coordonnees: c.coordonnees })');
    expect(f).toContain('verifierOrigineProprietaire(item.origine)');
    expect(f).toContain("preparerPersonne('proprietaire', { ...c, nom: (c.nom ?? '').trim() }, { origine, ...(noteJournal !== undefined ? { noteJournal } : {}) })");
  });
  it('le titulaire reste le client : les fiches créées viennent après les propriétaires choisis', () => {
    expect(src).toContain('ids = s.nouveauxEnDernier === true ? [...choisis, ...crees] : [...crees, ...choisis];');
  });
});

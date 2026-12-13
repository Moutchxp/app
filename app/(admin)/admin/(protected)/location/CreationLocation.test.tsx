// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validerSansEnvoyer } from './modaleComplementEssai';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { CreationProprietaires } from './CreationProprietaires';
import { CreationBien } from './CreationBien';
import { CreationLocataire, LotsLoues } from './CreationLocataire';
import { choisirAdresseBan } from './choisirAdresseEssai';
import { remplirMandatGestion } from './mandatGestionEssai';

/**
 * 🔴 TUILE LOCATION — « Créer un nouveau propriétaire » et « Ajouter un nouveau bien » (Arno, 17/10/2026).
 * Les VRAIS composants, routes simulées : rien ne part, rien n'est écrit.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** « Bien en gestion ? » (Arno, 20/10/2026) : obligatoire ; ces épreuves portent sur autre chose, on y répond Oui d'emblée. */
const repondreEnGestion = async () => {
  const oui = document.querySelector('[data-question-gestion="bien"] button');
  if (oui !== null) await act(async () => { oui.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  // 🔴🔴 (Arno, 13/12/2026) un bien en gestion a son mandat de gestion complet (N° et date de signature, obligatoires) : rempli d'emblée, lui aussi
  if (oui !== null) await remplirMandatGestion(document);
};

const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
let container: HTMLDivElement;
let root: Root;
let posts: Record<string, unknown>[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  posts = [];
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok({ ids: [1, 2], logementId: 9 }); }
    if (u.includes('cartesProprietaires=')) return ok([{ id: 1, nom: 'DUPONT Paul', telephone: null, email: null, biens: [] }, { id: 2, nom: 'DUPONT Anne', telephone: null, email: null, biens: [] }]);
    if (u.includes('proprietairesRecherche=')) return ok([{ id: 3, titre: 'MARTIN Léa', detail: '3 rue du Port, PARIS' }]);
    if (u.includes('agPourAdresse=')) return ok(decodeURIComponent(u).includes('15 rue Carle Hebert') ? '2026-03-12' : null);
    if (u.includes('syndics=1')) return ok([{ id: 5, nom: 'FONCIA', ville: 'Paris' }]);
    if (u.includes('syndicPourAdresse=')) return ok([{ id: 5, nom: 'FONCIA', ville: 'Paris', motif: 'un autre bien du portefeuille à cette adresse' }]);
    if (u.includes('syndic=5')) return ok({ id: 5, nom: 'FONCIA', contacts: [{ id: 51, civilite: 'Mme', prenom: 'Léa', nom: 'GESTION', titre: 'Gestionnaire', coordonnees: [{ id: 1, sorte: 'email', libelle: null, valeur: 'lea@foncia.test' }] }], coproprietes: [] });
    return ok([]);
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });

const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
/**
 * Arno (20/10/2026) — « Enregistrer » est INACTIF tant qu'aucun bien n'est choisi ni la date d'entrée saisie : pour éprouver
 * ce que dit l'écran au clic, on choisit d'abord un bien (le lot 1, libre) et la date.
 */
const choisirUnBien = async () => {
  const avant = global.fetch;
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.includes('biensPourLocataire=')) return ok([{ id: 1, titre: '4 rue Fictive, Puteaux', detail: 'libre' }]);
    if (u.includes('lotsBail=')) return ok({ lots: [{ id: 1, role: 'logement', libelle: 'logement', type: null, etage: null, numeroLot: null, porte: null, place: false, occupants: [], noms: [] }], sorte: 'simple', origineLibelle: '' });
    return (avant as (u: unknown, i?: RequestInit) => Promise<Response>)(url, init);
  }) as unknown as typeof fetch;
  const champ = container.querySelector('input[data-recherche-bien]') as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(champ, 'Fictive'); champ.dispatchEvent(new Event('input', { bubbles: true })); });
  await act(async () => { await new Promise((r) => { setTimeout(r, 300); }); });
  await calmer();
  await act(async () => { (container.querySelector('.loc-choix button') as HTMLButtonElement).click(); });
  await calmer();
  await saisirDate('2026-11-01');
};
const saisirDate = async (v: string) => {
  const d = container.querySelector('input[data-date-entree]') as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(d, v); d.dispatchEvent(new Event('input', { bubbles: true })); });
  await calmer();
};
const bouton = (texte: string) => [...container.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(texte)) as HTMLButtonElement;
const transaction = async (v: string) => {
  const el = container.querySelector('[data-mandat-transaction] input') as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
};

describe('🔴 Créer un nouveau propriétaire', () => {
  const remplir = async (form: Element, nom: string, coord: { tel?: string; email?: string }) => {
    await act(async () => {
      const set = (el: HTMLInputElement, v: string) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
      const nomInput = [...form.querySelectorAll('label.cp-champ')].find((l) => l.querySelector('.cp-champ-mot')?.textContent === 'Nom')?.querySelector('input') as HTMLInputElement;
      set(nomInput, nom);
      const v = form.querySelectorAll('.cp-saisie--valeur');
      if (coord.tel !== undefined) set(v[0] as HTMLInputElement, coord.tel);
      if (coord.email !== undefined) set(v[1] as HTMLInputElement, coord.email);
    });
  };

  it('« + Ajouter… » propose, comme la Gestion : Propriétaire (client) / Contact du propriétaire / Annuler ; étiquettes et Qualité mise en avant', async () => {
    await act(async () => { root.render(createElement(CreationProprietaires)); });
    expect(container.querySelectorAll('.cp-form')).toHaveLength(1);
    expect([...container.querySelectorAll('[data-badge]')].map((x) => x.getAttribute('data-badge'))).toEqual(['client']);
    await act(async () => { bouton('+ Ajouter…').click(); });
    expect([...container.querySelectorAll('[data-choix] button')].map((x) => x.textContent)).toEqual(['Propriétaire (client)', 'Contact du propriétaire', 'Annuler']);
    expect(container.querySelector('[data-choix] .cp-choix-btn--premier')?.textContent).toBe('Propriétaire (client)');
    await act(async () => { bouton('Contact du propriétaire').click(); });
    expect([...container.querySelectorAll('[data-badge]')].map((x) => x.textContent)).toEqual(['Propriétaire', 'Contact du propriétaire']);
    const contact = container.querySelector('[data-sorte="contact"] .cp-form') as HTMLElement;
    expect(contact.querySelector('.cp-form-titre')?.textContent).toBe('Nouveau contact du propriétaire');
    // « Qualité » juste sous le nom, avec les exemples d'Arno.
    const mots = [...contact.querySelectorAll('.cp-champ-mot')].map((m) => m.textContent?.trim());
    expect(mots.slice(1, 3)).toEqual(['Nom', 'Qualité']);
    // Arno (20/10/2026) : la Qualité est un MENU (« Garant » d'abord … « Personnalisé ») ; l'aide commence par « Garant ».
    expect([...contact.querySelectorAll('.cp-champ--en-avant select option')].map((o) => o.textContent))
      .toEqual(['— choisir —', 'Garant', 'Conjoint', 'Artisan', 'Avocat', 'Voisin', 'Personnalisé']);
    expect(contact.querySelector('.cp-aide-qualite')?.textContent).toBe('ex. Garant, conjoint, artisan, avocat, voisin… ou « Personnalisé »');
    // Aucune question « en gestion » ni mandat sur la carte contact : ils sont propres à la page (propriétaires).
    expect(contact.textContent).not.toMatch(/en gestion|mandat/i);
  });

  it('PREMIÈRE carte client : le nom, un téléphone ET un e-mail (civilité, prénom, adresse facultatifs) — Arno, 18/10/2026', async () => {
    await act(async () => { root.render(createElement(CreationProprietaires)); });
    const form = container.querySelector('.cp-form') as HTMLElement;
    const enregistrer = () => form.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(enregistrer().disabled).toBe(true);
    await remplir(form, 'Dupont', { tel: '06 12 34 56 78' });
    // Le téléphone seul ne suffit plus : le message est sous les champs.
    expect(enregistrer().disabled).toBe(true);
    expect(form.textContent).toContain('Première carte client : un e-mail est obligatoire.');
    await remplir(form, 'Dupont', { tel: '06 12 34 56 78', email: 'dupont@exemple.test' });
    expect(enregistrer().disabled).toBe(false);
  });

  it('carte client SUIVANTE incomplète → fenêtre des manques (retour / enregistrer quand même) ; retirer la dernière carte complète → refusé', async () => {
    await act(async () => { root.render(createElement(CreationProprietaires)); });
    const premiere = container.querySelector('[data-carte="1"] .cp-form') as HTMLElement;
    await remplir(premiere, 'Dupont', { tel: '06 12 34 56 78', email: 'dupont@exemple.test' });
    await act(async () => { (premiere.querySelector('button[type="submit"]') as HTMLButtonElement).click(); });
    expect(container.querySelectorAll('[data-recap="client"]')).toHaveLength(1);
    await act(async () => { bouton('+ Ajouter…').click(); });
    await act(async () => { bouton('Propriétaire (client)').click(); });
    const seconde = container.querySelector('[data-carte="2"] .cp-form') as HTMLElement;
    // Carte suivante : le nom suffit pour cliquer ; le téléphone et l'e-mail passent par la fenêtre.
    await remplir(seconde, 'Dupont', { tel: '06 98 76 54 32' });
    const enregistrer = seconde.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(enregistrer.disabled).toBe(false);
    await act(async () => { enregistrer.click(); });
    const fen = () => document.querySelector('[data-fenetre-carte]');
    expect([...(fen()?.querySelectorAll('li') ?? [])].map((l) => l.textContent)).toEqual(['E-mail manquant']);
    await act(async () => { [...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Revenir modifier la carte')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(fen()).toBeNull();
    expect(container.querySelectorAll('[data-recap="client"]')).toHaveLength(1);
    await act(async () => { enregistrer.click(); });
    await act(async () => { [...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Enregistrer quand même')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(container.querySelectorAll('[data-recap="client"]')).toHaveLength(2);
    // La première est la SEULE complète : la retirer est refusé, avec une fenêtre qui dit quoi faire.
    const retirer = [...(container.querySelector('[data-carte="1"]') as HTMLElement).querySelectorAll('button')].find((b) => b.textContent === 'Retirer cette carte')!;
    await act(async () => { retirer.click(); });
    expect(fen()?.textContent).toContain('Suppression impossible');
    expect(fen()?.textContent).toContain('dernière carte complète');
    expect(container.querySelectorAll('[data-recap="client"]')).toHaveLength(2);
    await act(async () => { [...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Compris')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    // La seconde (incomplète) se retire librement.
    await act(async () => { [...(container.querySelector('[data-carte="2"]') as HTMLElement).querySelectorAll('button')].find((b) => b.textContent === 'Retirer cette carte')!.click(); });
    expect(container.querySelectorAll('[data-recap="client"]')).toHaveLength(1);
  });

  it('un contact SEUL ne suffit pas : au moins une carte « Propriétaire (client) »', async () => {
    await act(async () => { root.render(createElement(CreationProprietaires)); });
    await act(async () => { bouton('+ Ajouter…').click(); });
    await act(async () => { bouton('Contact du propriétaire').click(); });
    const contact = container.querySelector('[data-sorte="contact"] .cp-form') as HTMLElement;
    await remplir(contact, 'Martin', { email: 'martin@exemple.test' });
    await act(async () => { (contact.querySelector('button[type="submit"]') as HTMLButtonElement).click(); });
    // Sans téléphone : la fenêtre d'alerte (Arno, 18/10/2026) — « Enregistrer quand même ».
    await act(async () => { [...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Enregistrer quand même')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    // La carte client vide est annulée : il ne reste que le contact (validé).
    await act(async () => { [...(container.querySelector('[data-sorte="client"] .cp-form') as HTMLElement).querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Annuler')!.click(); });
    expect(container.querySelectorAll('[data-recap="contact"]')).toHaveLength(1);
    // 🔴 (Arno, 18/11/2026) « Souhaitez-vous créer un bien immédiatement ? » Non → « Enregistrer le propriétaire (sans bien) »
    await act(async () => { bouton('Non').click(); });
    await act(async () => { bouton('Enregistrer le propriétaire (sans bien)').click(); });
    expect(container.textContent).toContain('Un contact n’est pas un client : ajoutez au moins une carte « Propriétaire (client) ».');
    expect(posts).toEqual([]);
  });

  // 🔴🔴 Arno (18/11/2026, « Mandat par bien ») — « la question « Propriétaire(s) en gestion ? » est RETIRÉE de la création du propriétaire, avec l'accord
  // d'Arno […] À la place de l'ancienne question : « Souhaitez-vous créer un bien immédiatement ? » Oui / Non (aucun choix par défaut). »
  it('« Souhaitez-vous créer un bien immédiatement ? » : aucun choix par défaut ; Oui → le formulaire du bien dessous ; Non → « Enregistrer le propriétaire (sans bien) » ; plus aucun statut ni mandat sur la page', async () => {
    await act(async () => { root.render(createElement(CreationProprietaires)); });
    const q = () => container.querySelector('[data-question-gestion="creer-bien"]');
    expect(q()?.querySelector('h3')?.textContent).toContain('Souhaitez-vous créer un bien immédiatement ?');
    expect([...(q()?.querySelectorAll('button') ?? [])].map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['Oui', 'false'], ['Non(Sauvegarde du propriétaire)', 'false']]);
    expect(container.querySelector('[data-formulaire-bien]')).toBeNull();
    expect(container.querySelector('[data-enregistrer-proprietaire]')).toBeNull();
    // plus aucune question « en gestion » du propriétaire, plus de mandat sur la page, plus de gros bouton « Ajouter un bien à ce nouveau propriétaire »
    expect(container.querySelector('[data-question-gestion="proprietaires"]')).toBeNull();
    expect(container.querySelector('[data-mandat], [data-mandat-transaction], [data-continuer]')).toBeNull();
    expect(container.textContent).not.toContain('Propriétaire(s) en gestion ?');
    await act(async () => { bouton('Oui').click(); });
    expect(container.querySelector('[data-formulaire-bien]')).not.toBeNull();
    expect(container.querySelector('[data-enregistrer-proprietaire]')).toBeNull();
    expect(container.querySelector('[data-creer-bien-aide]')?.textContent).toContain('un seul « Enregistrer » crée le propriétaire et le bien ensemble (tout ou rien)');
    // le formulaire du bien, sans la recherche de propriétaire
    expect(container.querySelector('[data-formulaire-bien] [data-proprietaires]')).toBeNull();
    // 🔴 (Arno, 18/11/2026) « Non » enregistre le propriétaire : sans carte enregistrée, refusé et dit en rouge — rien n'est envoyé, aucune modale
    await act(async () => { bouton('Non').click(); });
    expect(container.querySelector('[data-formulaire-bien]')).toBeNull();
    expect(container.textContent).toContain('Remplissez et enregistrez au moins une carte');
    expect(document.querySelector('[data-modale-issue]')).toBeNull();
    await act(async () => { bouton('Enregistrer le propriétaire (sans bien)').click(); });
    expect(container.textContent).toContain('Remplissez et enregistrez au moins une carte');
    expect(posts).toEqual([]);
  });
});

describe('🔴 Ajouter un nouveau bien', () => {
  it('les propriétaires arrivés de la création sont déjà là ; 8 sections en entonnoir (dont « Bien en gestion ? ») ; bouton collant', async () => {
    await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [1, 2] })); });
    await repondreEnGestion();
    await calmer();
    expect([...container.querySelectorAll('[data-proprietaires] [data-carte-proprietaire] .cp-nom')].map((x) => x.textContent)).toEqual(['DUPONT Paul', 'DUPONT Anne']);
    expect([...container.querySelectorAll('.loc-section > h3')].map((h) => h.textContent?.replace(/^\d/, '').replace('*', '').trim()))
      .toEqual(['Propriétaire(s)', 'Le bien', 'Adresse et situation du bien loué', 'Copropriété & ID fiscal', 'Annexes', 'Caractéristiques complémentaires', 'Commentaires', 'Statut du bien']);
    expect(container.querySelector('[data-collant] button[type="submit"]')?.textContent).toBe('Enregistrer le bien');
    // Syndic : libellé et UN SEUL bouton « Choisir le syndic » (Arno, 17/11/2026 : à la place de la loupe et du « + »), désactivé tant que l'adresse n'est pas saisie.
    expect(container.querySelector('[data-syndic] .loc-syndic-mot')?.textContent).toBe('Syndic');
    expect((container.querySelector('[data-choisir-syndic]') as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelector('[data-choisir-syndic]')?.textContent).toBe('Choisir / créer le syndic'); // CE QU’IL DISAIT AVANT : « Choisir le syndic » (Arno, 17/11/2026)
    expect(container.querySelector('[data-loupe]')).toBeNull();
    expect(container.querySelector('[data-creer-syndic]')).toBeNull();
  });

  it('obligatoires : sans adresse ni type, « Enregistrer le bien » dit ce qui manque et n’envoie rien', async () => {
    await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [] })); });
    await repondreEnGestion();
    await calmer();
    await act(async () => { (container.querySelector('[data-collant] button[type="submit"]') as HTMLButtonElement).click(); });
    expect(container.textContent).toContain('Choisissez au moins un propriétaire.');
    expect(container.textContent).toContain('L’adresse du bien est obligatoire.');
    expect(container.textContent).toContain('Choisissez la famille du bien : Logement, Local ou Parking nu.');
    expect(posts).toEqual([]);
  });

  const famille = async (f: string) => { await act(async () => { (container.querySelector(`[data-famille="${f}"]`) as HTMLButtonElement).click(); }); };
  const titres = () => [...container.querySelectorAll('.loc-section > h3')].map((h) => h.textContent?.replace(/^\d/, '').replace('*', '').trim());
  const soumettre = async () => { await act(async () => { (container.querySelector('[data-collant] button[type="submit"]') as HTMLButtonElement).click(); }); await validerSansEnvoyer(); };

  it('FAMILLE : rien du bloc « Le bien » tant qu’aucune n’est choisie ; chaque famille montre ses champs', async () => {
    await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [] })); });
    await repondreEnGestion();
    const bloc = () => container.querySelector('[data-bloc-bien]') as HTMLElement;
    expect([...bloc().querySelectorAll('[data-famille]')].map((x) => x.textContent)).toEqual(['Logement', 'Local', 'Parking nu']);
    expect(bloc().querySelector('.loc-gros-boutons--3d')).not.toBeNull();
    expect(bloc().querySelector('input')).toBeNull();
    // Logement : type, meublé, pièces et surfaces (aide SOUS le champ extérieur).
    await famille('logement');
    expect(bloc().textContent).toContain('Type de logement');
    // Ordre des types voulu par Arno (17/10/2026).
    expect([...bloc().querySelectorAll('[aria-label="Type de logement"] button')].map((x) => x.textContent))
      .toEqual(['Appartement', 'Chambre', 'Studio', 'Duplex', 'Loft', 'Maison', 'Autre']);
    expect(bloc().textContent).toContain('Meublé ?');
    expect(bloc().textContent).toContain('Nombre de pièces');
    expect(bloc().querySelector('.loc-aide')?.textContent).toBe('balcon, terrasse, jardin');
    // Un local : Local commercial / Bureaux, pièces facultatives renommées ; ni meublé ni type de logement.
    await famille('local');
    expect(bloc().textContent).toContain('Local commercial');
    expect(bloc().textContent).toContain('Nombre de bureaux / pièces');
    expect(bloc().textContent).not.toContain('Meublé ?');
    expect(bloc().textContent).not.toContain('Type de logement');
    // Parking nu : Intérieur / Extérieur, les 4 types ; ni pièces, ni meublé, ni Carrez ; ni Annexes. Arno (21/10/2026) : le bloc
    // « Caractéristiques complémentaires » existe désormais pour lui, avec le SEUL encadré « Paiement des charges » (ni DPE, ni PNO, ni entretien).
    await famille('parking');
    expect(bloc().textContent).toContain('Intérieur');
    expect([...bloc().querySelectorAll('[aria-label="Type de parking"] button')].map((x) => x.textContent)).toEqual(['Place simple', 'Place double', 'Box simple', 'Box double']);
    expect(bloc().textContent).not.toMatch(/Nombre de pièces|Meublé|Carrez/);
    // 🔴 (Arno, 05/12/2026) l'intitulé selon la famille : « Parking loué »
    expect(titres()).toEqual(['Propriétaire(s)', 'Le bien', 'Parking loué', 'Copropriété & ID fiscal', 'Caractéristiques complémentaires', 'Commentaires', 'Statut du bien']);
    expect(container.querySelector('[data-charges-copro]')).not.toBeNull();
    expect(container.querySelector('[data-ligne-dpe-pno], [data-entretien-bloc]')).toBeNull();
    // « N° de porte » devient « N° de place » dans la situation d'un parking nu.
    expect([...container.querySelectorAll('[data-ligne-situation] .loc-champ')].map((l) => l.firstChild?.textContent)).toContain('N° de place');
    expect([...container.querySelectorAll('.pastille-bloc') /* (29/11/2026, décision (a)) */].map((x) => x.textContent)).toEqual(['1', '2', '3', '4', '5', '6', '7']);
  });

  it('obligatoires PAR FAMILLE : type de local, type de parking', async () => {
    await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [] })); });
    await repondreEnGestion();
    await famille('local'); await soumettre();
    expect(container.textContent).toContain('Choisissez : Local commercial ou Bureaux.');
    await famille('parking'); await soumettre();
    expect(container.textContent).toContain('Choisissez : Place simple, Place double, Box simple ou Box double.');
    expect(posts).toEqual([]);
  });

  it('ACCÈS : le « Code » à droite des boutons du digicode — 15 caractères au plus (décision d’Arno, 26/11/2026 ; avant : 8), actif sur Oui, vidé sur Non ; « Précision »', async () => {
    await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [] })); });
    await repondreEnGestion();
    expect(container.querySelector('[aria-label="Ascenseur"]')).not.toBeNull();
    const code = () => container.querySelector('[data-digicode] input') as HTMLInputElement;
    expect(code().placeholder).toBe('ex. 57B83');
    expect(code().hasAttribute('maxlength')).toBe(false); // borné à 15 par ChampCodeDigicode, jamais coupé
    expect(code().disabled).toBe(true);
    const digi = (mot: string) => [...container.querySelectorAll('[aria-label="Digicode"] button')].find((x) => x.textContent?.replace('✓ ', '') === mot) as HTMLButtonElement;
    await act(async () => { digi('Oui').click(); });
    expect(code().disabled).toBe(false);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(code(), '57b83xyz99'); code().dispatchEvent(new Event('input', { bubbles: true })); });
    expect(code().value).toBe('57B83XYZ99'); // 10 caractères : acceptés entiers, en majuscules
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(code(), '57B83XYZ99ABCDEF'); code().dispatchEvent(new Event('input', { bubbles: true })); });
    expect([code().value, container.querySelector('[data-digicode] [data-ccd-trop]')?.textContent]).toEqual(['57B83XYZ99', '15 caractères au maximum']); // 16 : refusé, rien de coupé
    await act(async () => { digi('Non').click(); });
    expect(code().value).toBe('');
    expect(code().disabled).toBe(true);
    const precision = container.querySelector('[data-precision] input') as HTMLInputElement;
    expect(precision.placeholder).toBe('ex. À droite en sortant de l’ascenseur, deuxième porte à gauche');
  });

  it('DERNIÈRE AG (bloc 6) : pré-remplie si connue pour l’immeuble, envoyée avec le bien ; absente pour un parking nu', async () => {
    await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [1] })); });
    await repondreEnGestion();
    await calmer();
    await famille('logement');
    const ag = () => container.querySelector('[data-derniere-ag] input') as HTMLInputElement | null;
    expect(ag()?.type).toBe('date');
    expect(ag()?.closest('.loc-section')?.querySelector('h3')?.textContent).toContain('Caractéristiques complémentaires');
    expect(ag()?.value).toBe('');
    const adr = container.querySelector('.cab-enveloppe input') as HTMLInputElement;
    await choisirAdresseBan(adr, '15 rue Carle Hebert');
    await act(async () => { await new Promise((r) => setTimeout(r, 600)); });
    await calmer();
    expect(ag()?.value).toBe('2026-03-12');
    expect(container.querySelector('[data-derniere-ag] .loc-aide')?.textContent).toContain('Déjà connue pour cet immeuble');
    // Une phrase d'aide : dans le flux (elle passe à la ligne), jamais en `nowrap` absolu qui déborderait au téléphone.
    expect(container.querySelector('[data-derniere-ag] .loc-aide')?.classList.contains('loc-aide--long')).toBe(true);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(ag(), '2026-06-30'); ag()!.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { [...container.querySelectorAll('[aria-label="Type de logement"] button')][0].dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    // Arno (18/10/2026) : DPE et « Entretien à prévoir » obligatoires pour un logement (classe D, date, Non).
    await act(async () => { [...container.querySelectorAll('[aria-label="Classe DPE"] button')].find((b) => b.textContent === 'D')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    const dpeDate = container.querySelector('[data-dpe-date] input') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(dpeDate, '2024-03-01'); dpeDate.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { (container.querySelector('[data-entretien-reponse="non"]') as HTMLButtonElement).dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    // 🔴 (Arno, 04/12/2026) surface Carrez/Boutin et « Copropriété » obligatoires : 45 m², « Non » (le paiement des charges n'est alors pas exigé)
    const carrez = container.querySelector('[data-carrez]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(carrez, '45'); carrez.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { [...container.querySelectorAll('[data-copropriete] button')].find((b) => b.textContent?.replace('✓ ', '') === 'Non')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await soumettre();
    await calmer();
    expect((posts[0]?.logement as Record<string, unknown> | undefined)?.derniereAg).toBe('2026-06-30');
    // Parking nu : pas de « Caractéristiques complémentaires », donc pas de date d'AG.
    await famille('parking');
    expect(ag()).toBeNull();
  });

  it('SYNDIC : plus de bandeau en double sous le champ ; la modale s’ouvre d’elle-même UNE fois pour une adresse connue', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [] })); });
    await repondreEnGestion();
    const adr = container.querySelector('.cab-enveloppe input') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(adr, '14 rue des Lilas'); adr.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { vi.advanceTimersByTime(700); });
    await calmer();
    vi.useRealTimers();
    // Le bandeau « déjà connu — Rattacher » sous le champ n'existe plus ; la modale (portail) est ouverte, rien n'est choisi.
    expect(container.querySelector('[data-suggestions-syndic]')).toBeNull();
    expect(document.querySelector('.fsy')).not.toBeNull();
    expect(container.querySelector('[data-syndic-choisi]')).toBeNull();
    expect((container.querySelector('[data-choisir-syndic]') as HTMLButtonElement).disabled).toBe(false);
  });

  it('ANNEXES : un parking a les options du parking nu ; « Autre adresse » fait apparaître une adresse', async () => {
    await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [] })); });
    await repondreEnGestion();
    await famille('logement');
    await act(async () => { bouton('+ Parking').click(); });
    const annexe = () => container.querySelector('[data-annexes] > li.loc-enfant') as HTMLElement;
    expect([...annexe().querySelectorAll('[aria-label="Type de parking"] button')].map((x) => x.textContent)).toEqual(['Place simple', 'Place double', 'Box simple', 'Box double']);
    expect(annexe().querySelector('[aria-label="Adresse de l’annexe"] button[aria-pressed="true"]')?.textContent).toBe('Même adresse');
    expect(annexe().querySelector('[data-autre-adresse]')).toBeNull();
    await act(async () => { [...annexe().querySelectorAll('button')].find((x) => x.textContent === 'Autre adresse')!.click(); });
    expect(annexe().querySelector('[data-autre-adresse]')).not.toBeNull();
    await soumettre();
    expect(container.textContent).toContain('Annexe 1 : l’autre adresse est à renseigner.');
  });

  it('« + Cave » / « + Parking » : les annexes s’affichent SOUS le logement', async () => {
    await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [] })); });
    await repondreEnGestion();
    await famille('logement');
    await act(async () => { bouton('+ Cave').click(); });
    await act(async () => { bouton('+ Parking').click(); });
    expect([...container.querySelectorAll('[data-annexes] > li')].map((li) => li.className)).toEqual(['loc-racine', 'loc-enfant', 'loc-enfant']);
    expect(container.textContent).toContain('N° de place');
  });
});

describe('🔴 Nouveau locataire : clients et contacts', () => {
  it('« + Ajouter… » : Locataire (client) / Contact du locataire ; un contact seul est refusé', async () => {
    await act(async () => { root.render(createElement(CreationLocataire)); });
    await act(async () => { bouton('+ Ajouter…').click(); });
    expect([...container.querySelectorAll('[data-choix] button')].map((x) => x.textContent)).toEqual(['Locataire (client)', 'Contact du locataire', 'Annuler']);
    await act(async () => { bouton('Contact du locataire').click(); });
    expect(container.querySelector('[data-sorte="contact"] .cp-champ--en-avant select option:nth-child(2)')?.textContent).toBe('Garant');
    expect(container.querySelector('[data-sorte="client"] [data-badge]')?.className).toContain('cp-role--en_place');
    await choisirUnBien();
    await act(async () => { (container.querySelector('[data-collant] button[type="submit"]') as HTMLButtonElement).click(); });
    expect(container.textContent).toContain('Remplissez et enregistrez au moins une carte « Locataire (client) »');
    expect(posts).toEqual([]);
  });
});

/**
 * 🔴 CORRECTIF DU 19/10/2026 — « In HTML, <form> cannot be a descendant of <form> » puis échec d'hydratation sur
 * /admin/location/nouveau-locataire (CartesPersonnes.tsx:895, la carte dans le formulaire de la page). Le rendu SERVEUR
 * est celui que le navigateur lit : on y compte la profondeur des <form>.
 */
function profondeurMaxForm(html: string): number {
  let p = 0; let max = 0;
  for (const m of html.matchAll(/<(\/?)form\b/g)) { p += m[1] === '/' ? -1 : 1; max = Math.max(max, p); }
  return max;
}

describe('🔴 Nouveau locataire : aucun <form> dans un <form>', () => {
  it('le rendu serveur (carte client ouverte d’office) n’imbrique aucun formulaire', () => {
    const html = renderToString(createElement(CreationLocataire));
    expect(html).toContain('class="cp-form"');
    expect(profondeurMaxForm(html)).toBe(1);
    expect(profondeurMaxForm('<form><div><form></form></div></form>')).toBe(2);
  });

  it('rien ne change à l’écran : « Enregistrer », la recherche du bien et la date d’entrée restent reliés au formulaire de la page', async () => {
    await act(async () => { root.render(createElement(CreationLocataire)); });
    expect(container.querySelectorAll('form form')).toHaveLength(0);
    const page = container.querySelector('form[data-formulaire-page]') as HTMLFormElement;
    const bouton = container.querySelector('[data-collant] button[type="submit"]') as HTMLButtonElement;
    expect(bouton.textContent).toBe('Enregistrer');
    expect(bouton.form).toBe(page);
    expect((container.querySelector('input[placeholder="ex. rue des Lilas ou Dupont"]') as HTMLInputElement).form).toBe(page);
    expect((container.querySelector('input[type="date"]') as HTMLInputElement).form).toBe(page);
    // La carte garde SON formulaire, à elle.
    expect(container.querySelector('[data-sorte="client"] form.cp-form')).not.toBeNull();
    // Sans bien, « Enregistrer » est inactif ; une fois le bien choisi, le clic dit ce qui manque.
    expect(bouton.disabled).toBe(true);
    await choisirUnBien();
    expect(bouton.disabled).toBe(false);
    await act(async () => { bouton.click(); });
    expect(container.textContent).toContain('Remplissez et enregistrez au moins une carte « Locataire (client) »');
  });
});

describe('Arno (19/10/2026) — « Bien loué » : par l’adresse OU le nom du propriétaire', () => {
  it('libellé et exemple ; chaque résultat montre l’adresse, le type, l’étage et le propriétaire', async () => {
    const f = global.fetch as ReturnType<typeof vi.fn>;
    f.mockImplementation(async (url: string | URL | Request) => (String(url).includes('biensPourLocataire=')
      ? ok([{ id: 7, titre: '4 rue Fictive, Puteaux', detail: 'Appartement T3 · 3e étage · propriétaire : DUPONT Jean · libre' }]) : ok([])));
    await act(async () => { root.render(createElement(CreationLocataire)); });
    const champ = container.querySelector('input[data-recherche-bien]') as HTMLInputElement;
    expect(champ.placeholder).toBe('ex. rue des Lilas ou Dupont');
    expect(champ.closest('label')?.textContent).toContain('Chercher le bien par son adresse ou le nom du propriétaire (biens du portefeuille)');
    await act(async () => { await new Promise((r) => { setTimeout(r, 300); }); });
    expect(container.querySelector('.loc-choix li')?.textContent).toBe('4 rue Fictive, PuteauxAppartement T3 · 3e étage · propriétaire : DUPONT Jean · libre');
  });

  // 🔴🔴 (Arno, 28/11/2026, 15h56) « Libre » = la règle du titre : une ligne par bien, ses annexes rattachées dessous (chacune choisissable),
  //    et « N biens libres » = le total du titre (rendu par le serveur dans `libres`)
  it('« N biens libres » au-dessus de la liste ; un bien = une ligne, ses annexes en petit dessous ; une annexe se choisit seule', async () => {
    const f = global.fetch as ReturnType<typeof vi.fn>;
    f.mockImplementation(async (url: string | URL | Request) => (String(url).includes('biensPourLocataire=')
      ? ok({ libres: 30, lignes: [
        { id: 1, titre: '1 rue A, Puteaux', detail: 'Appartement T3', loue: false, enGestion: true,
          annexes: [{ id: 2, titre: 'Cave n° 3 — 1 rue A, Puteaux', detail: null, loue: false, enGestion: true }, { id: 3, titre: 'Parking n° 9 — 1 rue A, Puteaux', detail: null, loue: true, enGestion: true }] },
        { id: 4, titre: 'Parking n° 12 — 1 rue A, Puteaux', detail: null, loue: false, enGestion: true },
        { id: 5, titre: '2 rue B, Puteaux', detail: 'Studio', loue: true, enGestion: true }] }) : ok([])));
    await act(async () => { root.render(createElement(CreationLocataire)); });
    await act(async () => { await new Promise((r) => { setTimeout(r, 300); }); });
    expect(container.querySelector('[data-biens-libres]')?.textContent).toBe('30 biens libres');
    expect([...container.querySelectorAll('.loc-choix > li')].map((li) => li.getAttribute('data-ligne-bien'))).toEqual(['1', '4', '5']);
    const annexes = [...container.querySelectorAll('[data-annexe-de="1"]')];
    expect(annexes.map((a) => a.textContent)).toEqual(['Cave n° 3 — 1 rue A, PuteauxLibre', 'Parking n° 9 — 1 rue A, Puteauxdéjà loué']);
    expect(container.querySelector('[data-ligne-bien="1"] > button [data-etat-bien]')?.textContent).toBe('Libre');
    await act(async () => { (annexes[0].querySelector('button') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-bloc-bien-loue] p strong')?.textContent).toBe('Cave n° 3 — 1 rue A, Puteaux');
  });

  // 🔴🔴 (Arno, 29/11/2026, 14h16, point 3) « toujours mettre l'adresse en premier, ensuite le nom du propriétaire, ensuite le bien, en réduisant au maximum
  //    les écritures » : une ligne « adresse · propriétaires · bien », « Libre » à droite ; les annexes dessous en petit (« + Cave, Pk (2) »), chacune
  //    toujours choisissable seule ; le compteur et la sélection inchangés
  it('une ligne = « adresse · propriétaires · bien » puis « Libre » ; annexes « + Cave, Pk (2) » en petit ; chacune choisissable', async () => {
    const f = global.fetch as ReturnType<typeof vi.fn>;
    const A = (id: number, bien: string, loue: boolean) => ({ id, titre: `${bien} n° ${id} — 1 rue A, Puteaux`, detail: null, loue, enGestion: true,
      adresse: '1 rue A, Puteaux', proprietaires: 'DUPONT Jean', bien });
    f.mockImplementation(async (url: string | URL | Request) => (String(url).includes('biensPourLocataire=')
      ? ok({ libres: 2, lignes: [
        { id: 1, titre: '1 rue A, Puteaux', detail: 'Appartement T3 · 2e étage · propriétaire : DUPONT Jean', loue: false, enGestion: true,
          adresse: '1 rue A, Puteaux', proprietaires: 'DUPONT Jean', bien: 'Appart T3 meublé', annexes: [A(2, 'Cave', false), A(3, 'Pk', false), A(6, 'Pk', true)] },
        { id: 4, titre: 'Cave n° 2 — 9 rue C, Puteaux', detail: 'sous-sol 1', loue: false, enGestion: true, adresse: '9 rue C, Puteaux', proprietaires: null, bien: 'Cave' },
        { id: 5, titre: '2 rue B, Puteaux', detail: null, loue: true, enGestion: true, adresse: '2 rue B, Puteaux', proprietaires: 'MARTIN Léa', bien: 'À renseigner' }] }) : ok([])));
    await act(async () => { root.render(createElement(CreationLocataire)); });
    await act(async () => { await new Promise((r) => { setTimeout(r, 300); }); });
    expect(container.querySelector('[data-biens-libres]')?.textContent).toBe('2 biens libres');
    const texte = (id: number) => container.querySelector(`[data-ligne-bien="${id}"] > button [data-ligne-texte]`)?.textContent;
    expect(texte(1)).toBe('1 rue A, Puteaux — DUPONT Jean — Appart T3 meublé');
    expect(texte(4)).toBe('9 rue C, Puteaux — Cave'); // l'adresse en tête, jamais « Cave n° 2 — … » ; ni « sous-sol 1 »
    expect(texte(5)).toBe('2 rue B, Puteaux — MARTIN Léa — À renseigner');
    // 🔴 (Arno, 29/11/2026, 17h16, point 1) les propriétaires en GRAS ; le séparateur « — » espacé ; à 390 px seul celui qui suit l'adresse s'efface (deux lignes)
    expect(container.querySelector('[data-ligne-bien="1"] [data-bien-proprietaires]')!.tagName).toBe('STRONG');
    expect(container.querySelector('[data-ligne-bien="4"] [data-bien-proprietaires]')).toBeNull(); // sans propriétaire : pas de séparateur vide
    const css = [...document.querySelectorAll('style')].map((x) => x.textContent).join('').replace(/\s+/g, ' ');
    expect(css).toContain('.loc-bien-sep{padding:0 .45em;color:var(--color-svv-muted)}');
    expect(css).toContain('.loc-bien-proprio{font-weight:800}');
    expect(css).toContain('.loc-bien-ligne > .loc-bien-sep{display:none}');
    // l'état À DROITE, après la ligne ; plus de « propriétaire : », plus d'étage
    const b1 = container.querySelector('[data-ligne-bien="1"] > button') as HTMLElement;
    expect([...b1.children].map((x) => x.textContent)).toEqual(['1 rue A, Puteaux — DUPONT Jean — Appart T3 meublé', 'Libre', '+ Cave, Pk (2)']);
    expect(container.querySelector('[data-bloc-bien-loue]')!.textContent).not.toContain('propriétaire :');
    // chaque annexe reste choisissable seule, abrégée, avec son état
    const annexes = [...container.querySelectorAll('[data-annexe-de="1"]')];
    expect(annexes.map((a) => a.textContent)).toEqual(['CaveLibre', 'PkLibre', 'Pkdéjà loué']);
    await act(async () => { (annexes[1].querySelector('button') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-bloc-bien-loue] p strong')?.textContent).toBe('Pk n° 3 — 1 rue A, Puteaux');
  });
});

/**
 * Arno (19/10/2026) — « BIEN LOUÉ » : les LOTS LOUÉS (un par lot, libres cochés d'office, loué à un autre non cochable, au moins
 * un), le RÉCAPITULATIF avant validation, puis l'annonce d'une réintégration.
 */
describe('🔴 Nouveau locataire : choix des lots loués, récapitulatif, réintégration', () => {
  const FICHE = { origineId: 1, origineLibelle: '4 rue Fictive', teteId: 1, sorte: 'origine', regroupementId: null, lots: [
    { id: 1, role: 'logement', libelle: 'l’appartement T3', type: 'Appartement T3', etage: '3', numeroLot: '100', porte: 'G', place: false, occupants: [], noms: [] },
    { id: 3, role: 'annexe', libelle: 'la cave n°3', type: 'cave', etage: '-1', numeroLot: null, porte: '3', place: false, occupants: [], noms: [] },
    { id: 14, role: 'annexe', libelle: 'le parking n°14', type: 'parking', etage: null, numeroLot: null, porte: '14', place: true, occupants: [9], noms: ['MARTIN Léa'] },
  ] };
  beforeEach(() => {
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (init?.method === 'POST') {
        const corps = JSON.parse(String(init.body)) as Record<string, unknown>;
        posts.push(corps);
        if (corps.action === 'apercu-lots') return ok({ recap: ['La cave n°3 deviendra un bien autonome, disponible à la location.'] });
        if (corps.action === 'creer-locataires') return ok({ locataireIds: [7], reintegrations: ['Réintégration : la cave n°3 revient dans la fiche de 4 rue Fictive — tous ses lots sont loués aux mêmes locataires.'] });
        return ok({});
      }
      if (u.includes('lotsBail=')) return ok(FICHE);
      if (u.includes('biensPourLocataire=')) return ok([{ id: 1, titre: '4 rue Fictive, Puteaux', detail: 'libre' }]);
      return ok([]);
    }) as unknown as typeof fetch;
  });

  it('une ligne par lot, avec type, étage, n° et état ; libres cochés d’office ; loué à un autre non cochable ; au moins un', async () => {
    let coches: number[] | null = null;
    function Enveloppe() {
      const [c, setC] = useState<number[] | null>(null);
      coches = c;
      return createElement(LotsLoues, { lotId: 1, coches: c, onCoches: setC });
    }
    await act(async () => { root.render(createElement(Enveloppe)); });
    await calmer();
    expect(coches).toEqual([1, 3]);
    const lignes = [...container.querySelectorAll('[data-lots-loues] li')];
    expect(lignes.map((l) => l.getAttribute('data-role'))).toEqual(['logement', 'annexe', 'annexe']);
    expect(lignes[0].textContent).toContain('L’appartement T3');
    expect(lignes[0].textContent).toContain('3e étage');
    expect(lignes[0].textContent).toContain('lot n° 100');
    expect(lignes[0].textContent).toContain('porte n° G');
    expect(lignes[2].textContent).toContain('place n° 14');
    expect([...container.querySelectorAll('[data-etat-lot]')].map((x) => x.textContent)).toEqual(['libre', 'libre', 'loué à MARTIN Léa']);
    const cases = [...container.querySelectorAll('input[data-coche-lot]')] as HTMLInputElement[];
    expect(cases.map((c) => [c.checked, c.disabled])).toEqual([[true, false], [true, false], [false, true]]);
    act(() => cases[0].click());
    await calmer();
    act(() => (container.querySelector('input[data-coche-lot="3"]') as HTMLInputElement).click());
    await calmer();
    expect(coches).toEqual([]);
    expect(container.querySelector('[data-aucun-lot]')?.textContent).toBe('Cochez au moins un lot loué.');
  });

  it('« Enregistrer » montre d’abord le récapitulatif (rien n’est écrit) ; « Confirmer » envoie les lots cochés ; la réintégration est annoncée', async () => {
    await act(async () => { root.render(createElement(CreationLocataire)); });
    await calmer();
    const form = container.querySelector('[data-sorte="client"] form.cp-form') as HTMLElement;
    await act(async () => {
      const set = (el: HTMLInputElement, v: string) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
      const nomInput = [...form.querySelectorAll('label.cp-champ')].find((l) => l.querySelector('.cp-champ-mot')?.textContent === 'Nom')?.querySelector('input') as HTMLInputElement;
      set(nomInput, 'BERNARD Alice');
      const v = form.querySelectorAll('.cp-saisie--valeur');
      set(v[0] as HTMLInputElement, '06 11 22 33 44');
      set(v[1] as HTMLInputElement, 'alice@exemple.test');
    });
    await act(async () => { (form.querySelector('button[type="submit"]') as HTMLButtonElement).click(); });
    await calmer();
    await act(async () => { await new Promise((r) => { setTimeout(r, 300); }); });
    await calmer();
    await act(async () => { (container.querySelector('.loc-choix button') as HTMLButtonElement).click(); });
    await calmer();
    await saisirDate('2026-11-01');
    expect(container.querySelector('[data-lots-loues]')).not.toBeNull();
    const enregistrer = () => container.querySelector('[data-collant] button[type="submit"]') as HTMLButtonElement;
    await act(async () => { enregistrer().click(); });
    await calmer();
    expect(posts.map((p) => p.action)).toEqual(['apercu-lots']);
    expect(posts[0]).toEqual({ action: 'apercu-lots', lotId: 1, lotIds: [1, 3] });
    expect(container.querySelector('[data-recap-lots]')?.textContent).toContain('La cave n°3 deviendra un bien autonome, disponible à la location.');
    expect(enregistrer().textContent).toBe('Confirmer');
    await act(async () => { enregistrer().click(); });
    await calmer();
    expect(posts.at(-1)).toMatchObject({ action: 'creer-locataires', lotId: 1, lotIds: [1, 3] });
    expect(container.querySelector('[data-reintegration]')?.textContent).toContain('Réintégration : la cave n°3 revient dans la fiche de 4 rue Fictive');
  });
});

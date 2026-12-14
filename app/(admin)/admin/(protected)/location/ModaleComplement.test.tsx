// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CreationBien } from './CreationBien';
import { ModaleComplement, type ProprietaireModale, type ResultatModale } from './ModaleComplement';
import { choisirAdresseBan } from './choisirAdresseEssai';
import { remplirMandatGestion } from './mandatGestionEssai';

/**
 * 🔴🔴 Arno (05/12/2026) — « Demande de compléments au propriétaire », lot 2 : la modale « Il manque des informations » à l'enregistrement.
 * Remplir sur place (n'est plus envoyable), « À demander au propriétaire » cochée par défaut (champs envoyables seuls), un seul destinataire
 * (ses propres champs d'identité + ceux du bien), e-mail obligatoire pour envoyer, rythme 2 jours / 5 relances par défaut, message personnel.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
let container: HTMLDivElement;
let root: Root;
let posts: { url: string; corps: Record<string, unknown> }[];
let identites: unknown[];
let disponible: boolean;
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  posts = [];
  disponible = true;
  identites = [{ id: 1, nom: 'DUPONT', prenom: 'Paul', civilite: 'M.', adresse: '1 rue A, 75001 Paris', telephones: 1, emails: ['paul.dupont@exemple.test'] }];
  Element.prototype.scrollIntoView = function scrollIntoView() {};
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (init?.method === 'POST') {
      const corps = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push({ url: u, corps });
      if (u.includes('/complement')) {
        return corps.action === 'creer' ? ok({ demandeId: 5, prenom: 'Paul', nom: 'DUPONT', email: 'paul.dupont@exemple.test', champs: corps.champs, copie: true, copieA: 'collegue@exemple.test', redirige: false })
          : ok({ ecrits: Object.keys((corps.valeurs ?? {}) as object), proposes: [], motifs: [] });
      }
      return ok({ logementId: 9 });
    }
    if (u.includes('/api/admin/location/complement?')) return ok({ disponible, motifIndisponible: disponible ? null : 'Service arrêté (essai).', proprietaires: identites, copieA: 'collegue@exemple.test' });
    if (u.includes('cartesProprietaires=')) return ok([{ id: 1, nom: 'DUPONT Paul', telephone: null, email: null, biens: [] }]);
    return ok(null);
  }) as unknown as typeof fetch;
  Object.defineProperty(window, 'location', { value: { href: '', assign: () => {} }, writable: true, configurable: true });
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });

const calmer = async () => { for (let i = 0; i < 3; i++) await act(async () => { for (let k = 0; k < 10; k++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 3)); }); };
const clic = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await calmer(); };
const saisir = async (el: HTMLInputElement | HTMLTextAreaElement, v: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
};
const modale = () => document.querySelector('[data-modale-complement]') as HTMLElement | null;
const $m = (sel: string) => modale()?.querySelector(sel) as HTMLElement | null;
/** Un parking nu : socle (propriétaire, famille, adresse) + statut ; tout le reste manque. */
const parkingSocle = async () => {
  await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [1] })); });
  await calmer();
  await clic(container.querySelector('[data-famille="parking"]')!);
  await choisirAdresseBan(container.querySelector('.cab-enveloppe input') as HTMLInputElement, '3 rue du Port');
  await clic([...container.querySelectorAll('[data-question-gestion="bien"] button')].find((b) => b.textContent?.replace('✓ ', '') === 'En gestion')!);
  await remplirMandatGestion(container);  // 🔴🔴 (Arno, 13/12/2026) le mandat de gestion, obligatoire (N° et date)
  await act(async () => { (container.querySelector('[data-collant] button[type="submit"]') as HTMLButtonElement).click(); });
  await calmer();
};

describe('« Nouveau bien » incomplet : la modale « Il manque des informations »', () => {
  it('le résumé, les blocs incomplets « À demander au propriétaire » COCHÉS par défaut, l’agence à part ; rien n’est enregistré à l’ouverture', async () => {
    await parkingSocle();
    expect(modale()).not.toBeNull();
    expect(posts).toEqual([]);
    expect($m('h2')?.textContent).toBe('Il manque des informations');
    // (05/12/2026) le bien principal : UN encart, « Parking loué » (situation, description et surfaces, copropriété)
    // 🔴🔴 (Arno, 14/12/2026 : « AUCUN champ vide ne doit être ignoré ») un parking : son étage, son n° de place, le bâtiment, l'ascenseur ; la copropriété non
    //    renseignée : le syndic et la dernière AGO aussi — CE QU'IL Y AVAIT : « code d'accès…, précision d'accès, type de parking, situation du parking, surface »
    //    🔴🔴 (Arno, 14/12/2026) la dernière AG : le bloc « Assemblée générale (AGO) », à part (« un seul endroit ») ; les charges, une ligne de l'agence
    expect($m('[data-resume-manques]')?.textContent).toContain('Parking loué : étage, N° de place, bâtiment, code d’accès de l’immeuble (digicode), précision d’accès, ascenseur, '
      + 'type de parking, situation du parking, surface (m²), le bien est-il en copropriété ?, N° de lot de copropriété, identifiant fiscal du bien, syndic (nom du cabinet), '
      + 'paiement des charges de copropriétéAssemblée générale (AGO) : dernière AGO');
    expect([...modale()!.querySelectorAll('[data-demander]')].map((c) => [(c as HTMLInputElement).dataset.demander, (c as HTMLInputElement).checked]))
      // (05/12/2026) + « Adresse et situation du bien loué » : le digicode et la précision d'accès sont désormais demandables
      // (05/12/2026) UNE case par bloc : l'encart du bien principal (situation, description, copropriété) et les caractéristiques
      // 🔴🔴 (Arno, 14/12/2026) + le bloc « Assemblée générale (AGO) » — puis (Arno, 14/12/2026, soir : « On doit pouvoir cocher les deux ») UNE case par
      //    AGO : la dernière (elle manque : cochée d'office), la prochaine si elle est connue (proposée : à cocher à la main). CE QU'IL Y AVAIT : ['bien-ago', true]
      .toEqual([['bien-bien', true], ['ago-agoDerniere', true], ['ago-agoProchaine', false], ['bien-caracteristiques', true]]);
    expect(modale()!.querySelectorAll('[data-demander-champ]').length).toBe(0);
    // le destinataire unique (complet) et son adresse ; le rythme par défaut
    expect($m('[data-email-destinataire]')?.textContent).toBe('À : Paul DUPONT <paul.dupont@exemple.test>');
    expect($m('[data-rythme]')?.textContent).toContain('Tous les 2 jours');
    expect($m('[data-plafond]')?.textContent).toContain('5 relances au maximum');
    await clic($m('[data-complement-annuler]')!);
    expect(modale()).toBeNull();
    expect(posts).toEqual([]);
  });

  it('« Enregistrer et envoyer » : le bien PUIS la demande (champs envoyables encore vides seulement ; rempli dans la modale = enregistré, plus demandé) ; confirmation', async () => {
    await parkingSocle();
    await saisir($m('[data-champ="surfaceM2"] input') as HTMLInputElement, '12,5');
    // 🔴 (Arno, 14/12/2026) le « N° de place » rempli dans la modale part avec le bien, dans sa PORTE (il n'est plus demandé)
    await saisir($m('[data-champ="numeroPlace"] input') as HTMLInputElement, 'B12');
    // un bloc décoché : ses champs ne sont pas demandés
    await clic($m('[data-demander="bien-caracteristiques"]')!);
    await saisir($m('[data-message]') as HTMLTextAreaElement, 'Merci de votre aide.');
    await clic($m('[data-complement-envoyer]')!);
    await calmer();
    expect(posts.map((p) => [p.url, p.corps.action])).toEqual([['/api/admin/location', 'creer-bien'], ['/api/admin/location/complement', 'creer']]);
    expect((posts[0]!.corps.logement as Record<string, unknown>).surfaceM2).toBe('12,5');
    expect((posts[0]!.corps.logement as Record<string, unknown>).porte).toBe('B12');
    expect(posts[1]!.corps).toMatchObject({ lotId: 9, destinataire: { id: 1 }, email: 'paul.dupont@exemple.test', rythmeJours: 2, relancesMax: 5, message: 'Merci de votre aide.' });
    // (05/12/2026) le digicode est demandable ; la précision d'accès ne part pas (« À demander » décochée par défaut)
    // (05/12/2026) UNE case par bloc : la précision d'accès part avec les autres
    // 🔴🔴 (Arno, 14/12/2026) + l'étage, le n° de place, le bâtiment, l'ascenseur, le syndic et la dernière AGO (voir le résumé)
    expect(posts[1]!.corps.champs).toEqual(['etage', 'batiment', 'digicode', 'precisionAcces', 'ascenseur', 'parkingType', 'parkingSituation', 'copropriete',
      'numLotCopro', 'idFiscal', 'syndic', 'agoDerniere']);
    const succes = document.querySelector('[data-modale-issue="succes"]') as HTMLElement;
    expect(succes.querySelector('h2')?.textContent).toBe('✓ Bien enregistré — demande envoyée');
    expect(succes.textContent).toContain('Le bien est enregistré. La demande de compléments a été envoyée à Paul DUPONT <paul.dupont@exemple.test>.');
    expect(succes.textContent).toContain('Une copie, avec le lien désactivé, vous a été envoyée (collegue@exemple.test).');
  });

  it('« Valider sans envoyer » : le bien seul, aucune demande', async () => {
    await parkingSocle();
    await clic($m('[data-complement-sans-envoi]')!);
    await calmer();
    expect(posts.map((p) => p.corps.action)).toEqual(['creer-bien']);
    expect(document.querySelector('[data-modale-issue="succes"] h2')?.textContent).toBe('✓ Bien enregistré');
  });

  it('page sécurisée hors service : « Enregistrer et envoyer » inactif, et dit pourquoi', async () => {
    disponible = false;
    await parkingSocle();
    expect(($m('[data-complement-envoyer]') as HTMLButtonElement).disabled).toBe(true);
    expect($m('[data-pourquoi-pas-envoi]')?.textContent).toBe('Service arrêté (essai).');
  });
});

describe('la modale seule : destinataire, e-mail, propriétaires', () => {
  const rendre = async (proprietaires: ProprietaireModale[], manquesBien: string[] = ['copropriete'], onValider = vi.fn()) => {
    await act(async () => {
      root.render(createElement(ModaleComplement, { objet: 'le bien', bloquants: [], manquesBien, proprietaires, disponible: true, motifIndisponible: null,
        copieA: null, enCours: false, onAnnuler: () => {}, onValider }));
    });
    await calmer();
    return onValider;
  };
  const A: ProprietaireModale = { cle: 'id-1', id: 1, nom: 'DUPONT', prenom: 'Paul', civilite: 'M.', manques: ['adresseResidence'], emails: ['p@exemple.test'] };
  const B: ProprietaireModale = { cle: 'id-2', id: 2, nom: 'MARTIN', prenom: 'Anne', civilite: 'Mme', manques: ['telephone', 'prenom'], emails: [] };

  it('plusieurs propriétaires : UN destinataire ; il ne reçoit que SES champs d’identité et ceux du bien, jamais ceux de l’autre', async () => {
    const f = await rendre([A, B]);
    expect([...modale()!.querySelectorAll('[data-destinataire]')].length).toBe(2);
    expect($m('[data-bloc-identite="id-2"]')?.textContent).toContain('À compléter par l’agence : la demande ne part qu’à un seul propriétaire');
    expect($m('[data-bloc-identite="id-2"] [data-demander]')).toBeNull();
    await clic($m('[data-complement-envoyer]')!);
    const r = f.mock.calls[0]![0] as ResultatModale;
    expect(r.envoi).toMatchObject({ destinataire: 'id-1', email: 'p@exemple.test', champs: ['adresseResidence', 'copropriete'], rythmeJours: 2, relancesMax: 5 });
    expect(r.envoi!.champs).not.toContain('telephone');
  });

  it('sans e-mail : « Enregistrer et envoyer » inactif et dit pourquoi ; saisi valide → actif, et l’e-mail n’est plus demandé', async () => {
    const f = await rendre([{ ...B, manques: ['email', 'telephone'] }]);
    const envoyer = () => $m('[data-complement-envoyer]') as HTMLButtonElement;
    expect(envoyer().disabled).toBe(true);
    expect($m('[data-pourquoi-pas-envoi]')?.textContent).toBe('Ce propriétaire n’a pas d’adresse e-mail : saisissez-en une valide pour envoyer la demande.');
    await saisir($m('[data-email-saisi]') as HTMLInputElement, 'pas-un-mail');
    expect(envoyer().disabled).toBe(true);
    await saisir($m('[data-email-saisi]') as HTMLInputElement, 'anne.martin@exemple.test');
    expect(envoyer().disabled).toBe(false);
    await clic(envoyer());
    expect((f.mock.calls[0]![0] as ResultatModale).envoi).toMatchObject({ email: 'anne.martin@exemple.test', champs: ['telephone', 'copropriete'] });
  });

  it('une information remplie par le collaborateur n’est plus demandée ; décocher un bloc le retire ; plus rien à demander → inactif', async () => {
    const f = await rendre([{ ...A, manques: [] }], ['copropriete', 'idFiscal']);
    await clic($m('[data-champ="copropriete"] input[value="non"]')!);
    await clic($m('[data-complement-envoyer]')!);
    const r = f.mock.calls[0]![0] as ResultatModale;
    expect(r.valeursBien).toEqual({ copropriete: 'non' });
    expect(r.envoi!.champs).toEqual(['idFiscal']);
    await clic($m('[data-demander="bien-bien"]')!);
    expect(($m('[data-complement-envoyer]') as HTMLButtonElement).disabled).toBe(true);
    expect($m('[data-pourquoi-pas-envoi]')?.textContent).toMatch(/^Aucune information à demander/);
  });

  it('les champs NON envoyables (paiement des charges, entretien) : à compléter par l’agence ; le syndic (🔴 05/12/2026) : demandable, rempli dans le formulaire', async () => {
    const f = await rendre([{ ...A, manques: [] }], ['copropriete', 'syndic', 'chargesCopro']);
    expect($m('[data-agence]')?.textContent).toContain('Paiement des charges de copropriété');
    expect($m('[data-dans-formulaire="syndic"]')?.textContent).toBe('Syndic (nom du cabinet) : se remplit dans le formulaire, ou se demande au propriétaire (réponse « À valider »).');
    await clic($m('[data-complement-envoyer]')!);
    expect((f.mock.calls[0]![0] as ResultatModale).envoi!.champs).toEqual(['copropriete', 'syndic']);
  });

  it('propriétaire seul (aucun champ du bien) : seulement son identité', async () => {
    const f = await rendre([A], []);
    expect(modale()!.querySelectorAll('[data-bloc-bien]').length).toBe(0);
    await clic($m('[data-complement-envoyer]')!);
    expect((f.mock.calls[0]![0] as ResultatModale).envoi!.champs).toEqual(['adresseResidence']);
  });
});

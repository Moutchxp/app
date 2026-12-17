// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SelecteurComplement } from './SelecteurComplement';
import { MOTIF_CIVILITE, MOTIF_RIEN_COCHE, MOTIF_SANS_EMAIL, type SelecteurDuLot } from '../../../../lib/location/complement/selecteur';

/**
 * 🔴🔴 Arno (14/12/2026) — « Complément propriétaire » à tout moment : LA FENÊTRE ET SON SÉLECTEUR, montés pour de vrai (jsdom, réseau simulé).
 * « Par défaut aucune information n'est cochée ; il faut cocher manuellement. Mais il faut aussi un bouton en haut du formulaire "Demander toutes les
 * informations" qui coche tout d'un seul clic. » L'envoi est la création existante (un seul mécanisme, un seul destinataire).
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PAUL = { id: 1, nom: 'DUPONT', prenom: 'Paul', civilite: 'M.', civiliteConnue: true, emails: ['paul@exemple.test', 'paul.pro@exemple.test'], manques: ['telephone'] };
const LU = (o: Partial<SelecteurDuLot> = {}): SelecteurDuLot => ({
  disponible: true, motifIndisponible: null, copieA: 'collegue@exemple.test',
  lot: { id: 9, adresse: '3 rue du Port, 92400 COURBEVOIE', famille: 'logement' },
  proprietaires: [PAUL], manquesBien: ['etage', 'ascenseur', 'chargesCopro', 'dpeClasse'], demandesOuvertes: [], ...o,
});

let container: HTMLDivElement;
let root: Root;
let lecture: { status: number; corps: unknown };
let posts: Record<string, unknown>[];
let lectures: string[];

beforeEach(() => {
  posts = []; lectures = []; lecture = { status: 200, corps: { etat: 'ok', data: LU() } };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'POST') {
      const b = JSON.parse(String(init!.body)) as Record<string, unknown>;
      posts.push(b);
      return new Response(JSON.stringify({ etat: 'ok', data: { demandeId: 77, email: b.email, champs: b.champs, copie: true, copieA: 'collegue@exemple.test', redirige: false } }), { status: 200 });
    }
    lectures.push(url);
    return new Response(JSON.stringify(lecture.corps), { status: lecture.status });
  }));
  container = document.createElement('div'); container.className = 'svv-adm-root'; document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.unstubAllGlobals(); });

const calmer = async (): Promise<void> => { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); };
const onEnvoye = vi.fn();
const onFermer = vi.fn();
const monter = async (o: { proprietaireId?: number | null } = {}): Promise<void> => {
  await act(async () => { root.render(createElement(SelecteurComplement, { lotId: 9, origine: 'fiche_bien', onFermer, onEnvoye, ...o })); });
  await calmer();
};
const $ = (sel: string): HTMLElement | null => document.querySelector(sel);
const cases = (): HTMLInputElement[] => [...document.querySelectorAll('[data-csel-info]')] as HTMLInputElement[];
const cliquer = async (el: Element | null): Promise<void> => { await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const envoyer = (): HTMLButtonElement => $('[data-csel-envoyer]') as HTMLButtonElement;

describe('🔴 la liste : tout ce qui manque, rien de coché', () => {
  it('lit le bien ; les groupes de la fiche ; une case par information, aucune cochée ; « À compléter par l’agence » sans case ; l’envoi inactif, sa raison dite', async () => {
    await monter();
    expect(lectures).toEqual(['/api/admin/location/complement?selecteur=1&lot=9']);
    expect($('[data-csel-bien]')?.textContent).toBe('3 rue du Port, 92400 COURBEVOIE');
    // 🔴🔴 (Arno, 14/12/2026) le bloc « À compléter par l'agence », à part, en dernier
    expect([...document.querySelectorAll('[data-csel-groupe] h3')].map((h) => h.textContent)).toEqual(['Le propriétaire — Paul DUPONT', 'Logement loué', 'Caractéristiques complémentaires',
      'À compléter par l’agence']);
    expect(cases().map((c) => c.dataset.cselInfo)).toEqual(['telephone', 'etage', 'ascenseur', 'dpeClasse']);
    expect(cases().every((c) => !c.checked)).toBe(true);
    // 🔴🔴 (Arno, 14/12/2026) le bloc de l'agence : sa phrase d'aide sous le titre ; chaque ligne dit POURQUOI on ne la demande pas ; aucune case
    expect($('[data-csel-groupe="agence"] [data-csel-aide-agence]')?.textContent).toBe('Informations que l’agence renseigne elle-même ; elles ne sont pas envoyées au propriétaire.');
    expect($('[data-csel-groupe="agence"] [data-csel-agence="chargesCopro"] [data-csel-pourquoi-agence]')?.textContent)
      .toBe('Qui paie les charges, l’agence ou le propriétaire : une organisation convenue avec l’agence.');
    expect($('[data-csel-agence="chargesCopro"] input')).toBeNull();
    expect($('[data-csel-compteur]')?.textContent).toBe('Aucune information demandée');
    expect(envoyer().disabled).toBe(true);
    expect($('[data-csel-pourquoi]')?.textContent).toBe(MOTIF_RIEN_COCHE);
    expect($('[data-csel-email-unique]')).toBeNull(); // deux adresses : la liste, la principale présélectionnée
  });
  it('« Demander toutes les informations » coche tout d’un clic ; le second « Tout décocher » ; le compteur suit', async () => {
    await monter();
    const tout = $('[data-csel-tout]') as HTMLButtonElement;
    expect(tout.textContent).toBe('Demander toutes les informations');
    await cliquer(tout);
    expect(cases().every((c) => c.checked)).toBe(true);
    expect($('[data-csel-compteur]')?.textContent).toBe('4 informations demandées');
    expect(($('[data-csel-tout]') as HTMLButtonElement).textContent).toBe('Tout décocher');
    await cliquer($('[data-csel-tout]'));
    expect(cases().some((c) => c.checked)).toBe(false);
    expect($('[data-csel-compteur]')?.textContent).toBe('Aucune information demandée');
  });
});

describe('🔴 l’envoi : la création existante, un seul destinataire', () => {
  it('une case cochée : l’envoi part (adresse principale, tous les 2 jours, 5 relances, provenance) ; « Demande envoyée », le lien vers la ligne', async () => {
    await monter();
    await cliquer($('[data-csel-info="etage"]'));
    expect($('[data-csel-compteur]')?.textContent).toBe('1 information demandée');
    expect(envoyer().disabled).toBe(false);
    await cliquer(envoyer());
    // 🔴🔴 (Arno, 17/12/2026) + la clé du clic (`cleIdempotence`) : la même à chaque tentative de la reprise, neuve à chaque clic (SelecteurComplement.reprise.test.tsx)
    expect(posts).toEqual([{ action: 'creer', cleIdempotence: expect.stringMatching(/^complement-creer-/), lotId: 9, destinataire: { id: 1 }, email: 'paul@exemple.test', champs: ['etage'],
      rythmeJours: 2, relancesMax: 5, message: '', civilite: null, origine: 'fiche_bien' }]);
    expect($('[data-csel-envoyee]')?.textContent).toContain('Le mail est parti à paul@exemple.test');
    expect($('[data-csel-envoyee]')?.textContent).toContain('catégorie « En attente »');
    expect(($('[data-csel-voir-suivi]') as HTMLAnchorElement).getAttribute('href')).toBe('/admin/location/complements?demande=77');
    expect(onEnvoye).toHaveBeenCalledWith({ demandeId: 77, email: 'paul@exemple.test', champs: ['etage'], copie: true, copieA: 'collegue@exemple.test' });
  });
  it('« La fiche de ce bien est complète » : rien à demander, aucune case, pas de bouton d’envoi', async () => {
    lecture.corps = { etat: 'ok', data: LU({ manquesBien: [], proprietaires: [{ ...PAUL, manques: [] }] }) };
    await monter();
    expect($('[data-csel-complete]')?.textContent).toBe('La fiche de ce bien est complète : il n’y a rien à demander à Paul DUPONT.');
    expect(cases()).toEqual([]);
    expect($('[data-csel-envoyer]')).toBeNull();
  });
  it('un propriétaire sans e-mail : dit clairement, et l’envoi reste impossible', async () => {
    lecture.corps = { etat: 'ok', data: LU({ proprietaires: [{ ...PAUL, emails: [], manques: ['telephone', 'email'] }] }) };
    await monter();
    expect($('[data-csel-sans-email]')?.textContent).toBe(MOTIF_SANS_EMAIL);
    await cliquer($('[data-csel-info="etage"]'));
    expect(envoyer().disabled).toBe(true);
    expect($('[data-csel-pourquoi]')?.textContent).toBe(MOTIF_SANS_EMAIL);
  });
  it('plusieurs propriétaires : on choisit d’abord à qui envoyer ; chacun ne voit que SES informations d’identité', async () => {
    const MARIE = { id: 2, nom: 'MARTIN', prenom: 'Marie', civilite: 'Mme', civiliteConnue: true, emails: ['marie@exemple.test'], manques: ['adresseResidence'] };
    lecture.corps = { etat: 'ok', data: LU({ proprietaires: [PAUL, MARIE] }) };
    await monter();
    expect(cases()).toEqual([]);
    expect(envoyer().disabled).toBe(true);
    await cliquer($('[data-csel-destinataire="2"]'));
    expect(cases().map((c) => c.dataset.cselInfo)).toEqual(['adresseResidence', 'etage', 'ascenseur', 'dpeClasse']);
    expect($('[data-csel-email-unique]')?.textContent).toBe('À : Marie MARTIN <marie@exemple.test>');
    // changer de destinataire : rien ne reste coché
    await cliquer($('[data-csel-info="etage"]'));
    await cliquer($('[data-csel-destinataire="1"]'));
    expect(cases().map((c) => c.dataset.cselInfo)).toEqual(['telephone', 'etage', 'ascenseur', 'dpeClasse']);
    expect(cases().some((c) => c.checked)).toBe(false);
  });
  it('le destinataire choisi avant (écran Compléments) : présélectionné', async () => {
    const MARIE = { id: 2, nom: 'MARTIN', prenom: 'Marie', civilite: 'Mme', civiliteConnue: true, emails: ['marie@exemple.test'], manques: [] };
    lecture.corps = { etat: 'ok', data: LU({ proprietaires: [PAUL, MARIE] }) };
    await monter({ proprietaireId: 2 });
    expect(($('[data-csel-destinataire="2"]') as HTMLInputElement).checked).toBe(true);
    expect(cases().map((c) => c.dataset.cselInfo)).toEqual(['etage', 'ascenseur', 'dpeClasse']);
  });
  it('sans civilité sur la fiche : à choisir avant d’envoyer ; elle part avec la demande', async () => {
    lecture.corps = { etat: 'ok', data: LU({ proprietaires: [{ ...PAUL, civilite: null, civiliteConnue: false }] }) };
    await monter();
    await cliquer($('[data-csel-info="etage"]'));
    expect(envoyer().disabled).toBe(true);
    expect($('[data-csel-pourquoi]')?.textContent).toBe(MOTIF_CIVILITE);
    await cliquer($('[data-csel-civilite-choix="Mme"]'));
    await cliquer(envoyer());
    expect(posts[0]).toMatchObject({ civilite: 'Mme', champs: ['etage'] });
  });
  it('une demande déjà en cours pour ce bien : signalée, avec son lien ; l’envoi reste possible', async () => {
    lecture.corps = { etat: 'ok', data: LU({ demandesOuvertes: [{ id: 41, statut: 'en_attente', creeLe: '2026-12-10T09:00:00.000Z', destinataire: 'Paul DUPONT' }] }) };
    await monter();
    expect($('[data-csel-demandes-ouvertes]')?.textContent).toContain('Une demande est déjà en cours pour ce bien');
    expect(($('[data-csel-demandes-ouvertes] a') as HTMLAnchorElement).getAttribute('href')).toBe('/admin/location/complements?demande=41');
    await cliquer($('[data-csel-info="dpeClasse"]'));
    expect(envoyer().disabled).toBe(false);
  });
  it('sans le droit Location : dit, rien ne s’affiche à cocher', async () => {
    lecture = { status: 403, corps: { erreur: 'INTERDIT' } };
    await monter();
    expect($('[data-csel-erreur]')?.textContent).toBe('Le droit « Location » est nécessaire pour demander un complément au propriétaire.');
    expect(cases()).toEqual([]);
  });
});

/* 🔴 (14/12/2026) une demande ciblée doit pouvoir se valider : la taxe foncière (montant et année) se demande en paire, d'une seule case. */
describe('🔴 la taxe foncière : une case, les deux informations', () => {
  it('une case « montant et année » ; cochée : « 1 information demandée », et les deux clés partent', async () => {
    lecture.corps = { etat: 'ok', data: LU({ manquesBien: ['taxeFonciereMontant', 'taxeFonciereAnnee'], proprietaires: [{ ...PAUL, manques: [] }] }) };
    await monter();
    expect(cases().map((c) => c.dataset.cselInfo)).toEqual(['taxeFonciereMontant']);
    expect(document.querySelector('[data-csel-info="taxeFonciereMontant"]')?.closest('label')?.textContent).toBe('Taxe foncière : montant et année du dernier avis');
    await cliquer($('[data-csel-info="taxeFonciereMontant"]'));
    expect($('[data-csel-compteur]')?.textContent).toBe('1 information demandée');
    await cliquer(envoyer());
    expect(posts[0]).toMatchObject({ champs: ['taxeFonciereMontant', 'taxeFonciereAnnee'] });
  });
});

describe('🔴🔴 (Arno, 14/12/2026) l’AGO et le décompte de charges : proposés, jamais cochés d’office', () => {
  it('le bloc AGO, puis l’agence, puis — TOUT EN BAS — le décompte, distinct (sa classe, son badge, son icône) ; « tout demander » ne coche que ce qui manque', async () => {
    lecture = { status: 200, corps: { etat: 'ok', data: LU({ manquesBien: ['etage', 'chargesCopro', 'agoDerniere'],
      proposees: ['agoDerniere', 'agoProchaine', 'decompteCloture', 'decompteAgo'] }) } };
    await monter();
    const groupes = [...document.querySelectorAll('[data-csel-groupe]')].map((g) => (g as HTMLElement).dataset.cselGroupe);
    expect(groupes).toEqual(['identite', 'bien', 'ago', 'agence', 'decompte']);
    const d = $('[data-csel-groupe="decompte"]')!;
    expect(d.classList.contains('cpl-bloc--complementaire')).toBe(true);
    expect([...document.querySelectorAll('.cpl-bloc--complementaire')].length).toBe(1);
    expect(d.querySelector('h3')?.textContent).toBe('Demande de décompte de charges annuelle');
    expect(d.querySelector('[data-csel-badge-complementaire]')?.textContent).toBe('Information complémentaire — hors fiche du bien');
    expect(d.querySelector('[data-csel-badge-complementaire] svg')).not.toBeNull();
    // 🔴 (Arno, 14/12/2026, nuit) plus aucune note sous les cases (« sur la fiche : … ») — CE QU'IL Y AVAIT : « annoncée sur la fiche : 10/06/2027 »
    expect(document.querySelectorAll('[data-csel-note], .csel-note').length).toBe(0);
    await cliquer($('[data-csel-tout]'));
    const coche = Object.fromEntries(cases().map((c) => [c.dataset.cselInfo, c.checked]));
    expect(coche).toMatchObject({ etage: true, agoDerniere: true, agoProchaine: false, decompteCloture: false });
    // à la main : la case du décompte prend la date de clôture (la copropriété ne l'a pas) ET la date de l'AGO ; l'envoi les porte (🔴🔴 15/12/2026 : plus d'exercice)
    await cliquer($('[data-csel-info="decompteCloture"]'));
    expect(($('[data-csel-info="decompteCloture"]') as HTMLInputElement).checked).toBe(true);
    await cliquer(envoyer());
    expect(posts[0]?.champs).toEqual(expect.arrayContaining(['etage', 'agoDerniere', 'decompteCloture', 'decompteAgo']));
    expect(posts[0]?.champs).not.toContain('decompteExercice');
    expect(posts[0]?.champs).not.toContain('agoProchaine');
  });

  /* 🔴🔴 (Arno, 14/12/2026, soir) « On doit pouvoir cocher les deux. Il faut aussi afficher dans ce bloc la dernière date d'AGO connue dans le système […]
     cette date d'AGO appartient à la copropriété » */
  it('en tête du bloc AGO : les AGO connues de la COPROPRIÉTÉ (et d’où vient la date) ; « Prochaine AGO (si elle est connue) » ; les deux cochées, les deux partent', async () => {
    lecture = { status: 200, corps: { etat: 'ok', data: LU({ manquesBien: ['etage'], proposees: ['agoDerniere', 'agoProchaine'],
      ago: { portee: 'copropriete', libelle: '10 rue _TEST AGO', derniere: { date: '2026-06-12', source: '10 rue _TEST AGO (bien 437)' }, prochaine: null } }) } };
    await monter();
    const ago = $('[data-csel-groupe="ago"]')!;
    expect(ago.querySelector('[data-ago-derniere-connue]')?.textContent)
      .toBe('Dernière AGO connue pour la copropriété : 12/06/2026 (saisie depuis : 10 rue _TEST AGO (bien 437))');
    expect(ago.querySelector('[data-ago-prochaine-connue]')?.textContent).toBe('Prochaine AGO connue : aucune connue');
    expect(ago.textContent).toContain('Prochaine AGO (si elle est connue)');
    // 🔴 (Arno, 14/12/2026, nuit) la date n'est plus répétée sous la case (« sur la fiche : 12/06/2026 ») : seulement dans l'en-tête
    expect(ago.textContent?.match(/12\/06\/2026/g)).toHaveLength(1);
    expect(ago.textContent).not.toContain('sur la fiche');
    // jamais ailleurs que dans le bloc AGO
    expect(document.querySelectorAll('[data-ago-connues]').length).toBe(1);
    await cliquer($('[data-csel-info="agoDerniere"]'));
    await cliquer($('[data-csel-info="agoProchaine"]'));
    expect([($('[data-csel-info="agoDerniere"]') as HTMLInputElement).checked, ($('[data-csel-info="agoProchaine"]') as HTMLInputElement).checked]).toEqual([true, true]);
    await cliquer(envoyer());
    expect(posts[0]?.champs).toEqual(['agoDerniere', 'agoProchaine']);
  });
});

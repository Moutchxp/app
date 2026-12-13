// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, Fragment } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { EvenementsDuBien } from './EvenementsDuBien';
import { HistoriqueDuBien } from './HistoriqueDuBien';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) LE BOUTON « CRÉER UN ÉVÉNEMENT », SUR LA LIGNE « ÉVÉNEMENTS N », À DROITE, ROUGE À TEXTE BLANC ══
 *
 * DEMANDE D'ARNO, mot pour mot : « il faut placer le bouton "créer un événement" justifié à droite de la ligne
 * [ÉVÉNEMENTS 1] et le bouton doit être sous trame rouge avec écriture blanche ».
 *
 * Avec les VRAIS composants et des routes simulées (rien n'est écrit, tout est « _TEST ») :
 *   · le bouton est sur la ligne de titre du bloc « Événements », APRÈS le titre et son compteur — avec 0, 1 et
 *     plusieurs événements ; sur un bien sans événement, la ligne « ÉVÉNEMENTS 0 » est là quand même, et elle seule ;
 *   · il porte les classes du bouton « Nouveau message » de la colonne de gauche (le rouge et le blanc viennent d'elles) ;
 *   · il n'y en a QU'UN sur la fiche : l'historique, où il était, ne le porte plus ;
 *   · il ouvre la même fenêtre, la fiche est prévenue après une création, le compte rendu est écrit sous sa ligne ;
 *   · 🔴 RIEN D'AUTRE NE BOUGE : le reste du bloc est, élément pour élément, celui d'avant ; sans le rappel de la fiche,
 *     le bloc est exactement celui d'avant (aucun bouton, et rien du tout sur un bien sans événement).
 * La mise en page (à droite sur la ligne ; dessous et en pleine largeur quand la ligne est trop étroite) se mesure dans un
 * vrai navigateur : `.captures/creer-evenement-bouton/8-verif-bouton-ligne.mjs`. Ici, on tient les règles qui la font.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown, statut = 200) => ({ ok: statut < 400, status: statut, json: async () => corps }) as unknown as Response;

const EVT = (id: number, objet: string, ouvertLe: string, clos = false) => ({
  id, reference: `GES-2026-0000${id}`, objet, etat: 'a_traiter', ouvertLe, traiteLe: null, closLe: clos ? '2026-11-20T12:00:00+01:00' : null, clos,
  nbEtapes: 1, derniereEtapeType: null, derniereEtapeLe: null, mongaRefs: [], urgence: null, categorie: null,
  ouvreur: { sorte: 'utilisateur', cle: 'u2', nom: 'Arnaud JOREL' },
  periodes: clos ? [{ du: ouvertLe, au: '2026-11-20T12:00:00+01:00' }] : [{ du: ouvertLe, au: null }],
});
const A = EVT(40, '_TEST A — dégât des eaux', '2026-12-10T17:56:37+01:00');
const B = EVT(41, '_TEST B — interphone en panne', '2026-12-10T18:20:00+01:00');
const C = EVT(12, '_TEST C — volet (clos)', '2026-11-02T09:00:00+01:00', true);

let hote: HTMLDivElement;
let racine: Root;
let evenements: unknown[];
let appels: { url: string; methode: string }[];
/** Quand elle est posée, la lecture de la liste attend qu'on la libère (pour regarder l'écran PENDANT la lecture) ou échoue. */
let lecture: { attendre?: Promise<void>; echec?: 'panne' | 'refus' } = {};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T18:30:00Z'));
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  appels = []; evenements = [B, A, C]; lecture = {};
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url); const methode = init?.method ?? 'GET';
    appels.push({ url: u, methode });
    if (u.startsWith('/api/admin/gestion/biens/evenements') && methode === 'POST') return json({ ok: true, evenementId: 31, reference: 'GES-2026-000031' });
    if (u.startsWith('/api/admin/gestion/biens/evenements') && u.includes('creation=1')) {
      return json({ etat: 'ok', cle: '900', libelle: '12 rue _TEST LIGNE, 75011 PARIS — lot 900', proprietaires: ['_TEST PROPRIETAIRE'], qualifie: true });
    }
    if (u.startsWith('/api/admin/gestion/biens/evenements')) {
      if (lecture.attendre) await lecture.attendre;
      if (lecture.echec === 'panne') throw new TypeError('Failed to fetch');
      if (lecture.echec === 'refus') return json({ erreur: 'Lecture impossible : erreur interne du serveur.' }, 503);
      return json({ etat: 'ok', evenements });
    }
    if (methode !== 'GET') return json({ ok: true, etat: 'ok' });
    if (/\/evenements\/\d+\/frise/.test(u)) return json({ etat: 'ok', ouvert: !u.includes('/12/'), ouvertLe: A.ouvertLe, ouvreur: A.ouvreur, ouvertureCreeeLe: '2026-12-10 17:56:37', etapes: [] });
    if (u.includes('/annuaire?lotCle=')) return json({ etat: 'ok', data: { occupations: [] } });
    if (u.includes('/historique/evenements')) return json({ etat: 'ok', parLocataire: [], evenements: [] });
    if (u.includes('/historique/pieces')) return json({ etat: 'ok', messages: [], total: 0 });
    if (u.includes('/historique/accolades')) return json({ etat: 'ok', accolades: [] });
    if (u.includes('/pieces-drive')) return json({ etat: 'ok', depots: [], emplacements: [] });
    return json({ etat: 'ok', data: { lignes: [], suite: false, entete: { nbMails: 0 }, selection: { nbMails: 0 }, interlocuteurs: [], interlocuteursTronques: false } });
  }));
  vi.stubGlobal('open', vi.fn());
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const clic = async (e: Element | null | undefined) => { if (!e) throw new Error('élément absent'); await act(async () => { (e as HTMLElement).click(); }); await attendre(); };
const monterLeBloc = async (props: Record<string, unknown> = {}) => {
  await act(async () => { racine.render(createElement(EvenementsDuBien, { lotCle: '900', ...props } as never)); });
  await attendre();
};
const ligne = () => hote.querySelector('.evb-ligne-titre');
const boutons = () => [...document.querySelectorAll('[data-creer-evenement]')] as HTMLButtonElement[];
const boutonsParLeurTexte = () => [...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'Créer un événement');
const enfantsDuBloc = () => [...(hote.querySelector('.evb')?.children ?? [])].filter((x) => x.tagName !== 'STYLE').map((x) => x.className || x.tagName.toLowerCase());
const SOURCE = (f: string) => readFileSync(`app/(admin)/admin/(protected)/gestion/${f}`, 'utf8');

describe('🔴🔴 le bouton est sur la ligne « ÉVÉNEMENTS N », après le titre et son compteur', () => {
  it.each([
    ['aucun événement', 0, []],
    ['un événement en cours', 1, [A]],
    ['plusieurs événements (deux en cours, un clos)', 2, [B, A, C]],
  ] as const)('%s → « Événements %i » : le titre à gauche, le bouton à sa droite, un seul exemplaire', async (_nom, enCours, liste) => {
    evenements = [...liste];
    await monterLeBloc({ onEvenementCree: vi.fn() });
    const l = ligne()!;
    /* la ligne : le titre (inchangé) PUIS le bouton — et rien d'autre */
    expect([...l.children].map((x) => x.tagName.toLowerCase())).toEqual(['h4', 'button']);
    const titre = l.children[0];
    expect(titre.id).toBe('evb-titre');
    expect(titre.className).toBe('ann-bloc-titre');
    expect(titre.textContent).toBe(`Événement(s) en cours ${enCours}`);
    expect(titre.querySelector('.gst-compte')?.textContent).toBe(String(enCours));
    const b = l.children[1] as HTMLButtonElement;
    expect(b).toBe(boutons()[0]);
    expect(b.textContent?.trim()).toBe('Créer un événement');
    expect(b.disabled).toBe(false);
    expect(b.type).toBe('button');
    /* un seul exemplaire — par sa marque, et par son texte */
    expect(boutons()).toHaveLength(1);
    expect(boutonsParLeurTexte()).toHaveLength(1);
    /* la ligne de titre est la première chose du bloc, et le bloc garde son nom accessible */
    expect(enfantsDuBloc()[0]).toBe('evb-ligne-titre');
    expect(hote.querySelector('section.evb')?.getAttribute('aria-labelledby')).toBe('evb-titre');
  });

  it('🔴 bien sans AUCUN événement : la ligne « ÉVÉNEMENTS 0 » s’affiche quand même, avec le bouton — et rien d’autre', async () => {
    evenements = [];
    await monterLeBloc({ onEvenementCree: vi.fn() });
    expect(hote.querySelector('#evb-titre')?.textContent).toBe('Événement(s) en cours 0');
    expect(enfantsDuBloc()).toEqual(['evb-ligne-titre']);
    expect(hote.querySelector('.evb-liste')).toBeNull();
    expect(hote.querySelector('[data-aucun-evenement-en-cours]')).toBeNull();
    expect(hote.querySelector('[data-historique-evenements]')).toBeNull();
    /* aucun événement à marquer « vu » : rien n'est écrit en ouvrant la fiche */
    expect(appels.filter((x) => x.methode !== 'GET')).toEqual([]);
  });

  it('bien dont tous les événements sont clos : « Événements 0 », « Aucun événement en cours. » et l’historique — comme avant —, plus le bouton', async () => {
    evenements = [C];
    await monterLeBloc({ onEvenementCree: vi.fn() });
    expect(hote.querySelector('#evb-titre')?.textContent).toBe('Événement(s) en cours 0');
    expect(hote.querySelector('[data-aucun-evenement-en-cours]')?.textContent).toBe('Aucun événement en cours.');
    expect(hote.querySelector('[data-historique-evenements]')?.textContent).toContain('Historique des événements (1)');
    expect(boutons()).toHaveLength(1);
  });

  it('pendant la lecture : la ligne et le bouton sont déjà là (la page ne saute pas), sans nombre ; le nombre arrive avec la réponse', async () => {
    let liberer = () => {};
    lecture = { attendre: new Promise<void>((ok) => { liberer = ok; }) };
    evenements = [A];
    await monterLeBloc({ onEvenementCree: vi.fn() });
    expect(hote.querySelector('#evb-titre')?.textContent?.trim()).toBe('Événement(s) en cours');
    expect(hote.querySelector('#evb-titre .gst-compte')).toBeNull();
    expect(boutons()).toHaveLength(1);
    expect(boutons()[0].disabled).toBe(false);
    await act(async () => { liberer(); });
    await attendre();
    expect(hote.querySelector('#evb-titre')?.textContent).toBe('Événement(s) en cours 1');
    expect(boutons()).toHaveLength(1);
  });

  it.each(['panne', 'refus'] as const)('lecture impossible (%s) : la ligne et le bouton restent, AUCUN nombre n’est affirmé', async (echec) => {
    lecture = { echec };
    await monterLeBloc({ onEvenementCree: vi.fn() });
    expect(hote.querySelector('#evb-titre')?.textContent?.trim()).toBe('Événement(s) en cours');
    expect(hote.querySelector('#evb-titre .gst-compte')).toBeNull();
    expect(boutons()).toHaveLength(1);
    expect(enfantsDuBloc()).toEqual(['evb-ligne-titre']);
  });
});

describe('🔴🔴 « sous trame rouge avec écriture blanche » : le style du bouton « Nouveau message »', () => {
  it('les classes du bouton sont EXACTEMENT celles de « Nouveau message » (colonne de gauche), plus une classe de placement', async () => {
    await monterLeBloc({ onEvenementCree: vi.fn() });
    /* « Nouveau message », tel qu'il est écrit dans la colonne de gauche de la boîte */
    const nouveauMessage = /<button type="button" className="([^"]+)"[^>]*>[\s\S]{0,700}?\n\s*Nouveau message\n/.exec(SOURCE('PleinEcranBoite.tsx'));
    expect(nouveauMessage?.[1]).toBe('svv-btn svv-btn-primary gst-btn');
    expect(boutons()[0].className).toBe(`${nouveauMessage![1]} evb-creer`);
    /* aucune couleur posée à la main : ni style en ligne… */
    expect(boutons()[0].getAttribute('style')).toBeNull();
  });

  it('…ni dans la feuille du bloc : la règle du bouton ne fait que le PLACER (le rouge et le blanc viennent de ses classes, en clair comme en sombre)', async () => {
    await monterLeBloc({ onEvenementCree: vi.fn() });
    const feuille = hote.querySelector('.evb style')?.textContent ?? '';
    const regle = (selecteur: string) => new RegExp(`${selecteur.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&')}\\{([^}]*)\\}`).exec(feuille)?.[1] ?? null;
    expect(regle('.evb-ligne-titre')).toContain('display:flex');
    /* la ligne se replie quand elle est trop étroite : le bouton passe dessous, sans chevauchement */
    expect(regle('.evb-ligne-titre')).toContain('flex-wrap:wrap');
    /* le titre prend la place libre et pousse le bouton au bord droit ; seul sur sa ligne, le bouton la remplit */
    expect(regle('.evb-ligne-titre > .ann-bloc-titre')).toContain('flex:9999 1 auto');
    expect(regle('.evb-ligne-titre > .evb-creer')).toBe('flex:1 0 auto;white-space:nowrap');
    expect(regle('.evb-ligne-titre > .evb-creer')).not.toMatch(/color|background|#[0-9a-fA-F]{3}/);
    expect(feuille).not.toContain('`');
  });
});

describe('🔴🔴 un SEUL bouton « Créer un événement » sur la fiche', () => {
  it('le bloc « Événements » et l’historique montés ensemble, comme sur la fiche : un seul bouton, sur la ligne du bloc, au-dessus de l’historique', async () => {
    await act(async () => {
      racine.render(createElement(Fragment, null,
        createElement(EvenementsDuBien, { lotCle: '900', onEvenementCree: vi.fn() } as never),
        createElement(HistoriqueDuBien, { lotCle: '900', maintenant: new Date('2026-12-10T18:30:00Z'), occupations: [], categories: new Map() } as never)));
    });
    await attendre();
    const hdb = hote.querySelector('.hdb')!;
    expect(hdb).not.toBeNull();
    expect(boutons()).toHaveLength(1);
    expect(boutonsParLeurTexte()).toHaveLength(1);
    expect(ligne()!.contains(boutons()[0])).toBe(true);
    expect(hdb.querySelector('[data-creer-evenement]')).toBeNull();
    expect(hdb.querySelector('[data-creer-evenement-zone]')).toBeNull();
    expect(boutons()[0].compareDocumentPosition(hdb) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    /* le cadre « Période » est toujours là, et plus rien ne le précède à l'ancienne place du bouton */
    expect([...hote.querySelectorAll('fieldset.hdb-pave legend')].map((x) => x.textContent)).toContain('Période');
  });

  it('l’ancienne place est vide dans le code aussi : ni bouton, ni fenêtre, ni règle de style orpheline dans l’historique', () => {
    const hdb = SOURCE('HistoriqueDuBien.tsx');
    for (const reste of ['data-creer-evenement', '<FenetreEvenementBien', 'hdb-creer-evt', 'hdb-btn-creer-evt', 'onEvenementCree', 'MOT_CREER_UN_EVENEMENT']) {
      expect(hdb, reste).not.toContain(reste);
    }
  });
});

describe('🔴 il garde son libellé et ouvre la même fenêtre', () => {
  it('un clic ouvre « Créer un événement » (la fenêtre de la création sans mail) ; « Fermer » n’écrit rien', async () => {
    await monterLeBloc({ onEvenementCree: vi.fn() });
    expect(document.querySelector('[data-fenetre-evenement-bien]')).toBeNull();
    await clic(boutons()[0]);
    const fenetre = document.querySelector('[data-fenetre-evenement-bien]')!;
    expect(fenetre.querySelector('h2')?.textContent).toBe('Créer un événement');
    expect(fenetre.querySelector('.fem-biens')?.textContent).toContain('12 rue _TEST LIGNE, 75011 PARIS — lot 900');
    await clic([...fenetre.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Fermer'));
    expect(document.querySelector('[data-fenetre-evenement-bien]')).toBeNull();
    expect(appels.filter((x) => x.methode === 'POST' && x.url.startsWith('/api/admin/gestion/biens/evenements'))).toEqual([]);
    /* la fenêtre fermée, il n'y a toujours qu'un bouton */
    expect(boutons()).toHaveLength(1);
  });

  it('après une création : la fiche est prévenue, et le compte rendu est écrit juste sous la ligne du bouton', async () => {
    const onEvenementCree = vi.fn();
    evenements = [A];
    await monterLeBloc({ onEvenementCree });
    await clic(boutons()[0]);
    const titre = document.querySelector('[data-fenetre-evenement-bien] .bev-saisie') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(titre, '_TEST fuite');
      titre.dispatchEvent(new Event('input', { bubbles: true }));
    });
    /* 🔴🔴 (Arno, 10/12/2026, le soir) la catégorie et l'urgence sont obligatoires : on les choisit */
    for (const [liste, valeur] of [['categorie', 'travaux'], ['urgence', 'normale']] as const) {
      const s = document.querySelector(`[data-fenetre-evenement-bien] [data-champ-obligatoire="${liste}"] select`) as HTMLSelectElement;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(s, valeur);
        s.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
    await clic(document.querySelector('[data-creer-evenement-valider]'));
    expect(onEvenementCree).toHaveBeenCalledTimes(1);
    expect(onEvenementCree).toHaveBeenCalledWith(31);
    expect(document.querySelector('[data-fenetre-evenement-bien]')).toBeNull();
    const compteRendu = hote.querySelector('[data-compte-rendu-creation]')!;
    expect(compteRendu.textContent).toBe('Événement GES-2026-000031 créé : sa frise est dans le bloc « Événements » de cette fiche.');
    expect(compteRendu.getAttribute('role')).toBe('status');
    expect(compteRendu.previousElementSibling).toBe(ligne());
    /* rouvrir la fenêtre efface le compte rendu de la création précédente (comme à l'ancienne place) */
    await clic(boutons()[0]);
    expect(hote.querySelector('[data-compte-rendu-creation]')).toBeNull();
  });
});

describe('🔴🔴 RIEN D’AUTRE NE BOUGE', () => {
  /** Le bloc, ramené à sa forme d'avant : la ligne de titre redevient le seul titre ; la feuille de style est mise de côté. */
  const formeDAvant = (): string => {
    const bloc = hote.querySelector('.evb')!.cloneNode(true) as HTMLElement;
    bloc.querySelectorAll('style').forEach((s) => s.remove());
    const l = bloc.querySelector('.evb-ligne-titre');
    if (l) l.replaceWith(l.querySelector('#evb-titre')!);
    return bloc.outerHTML;
  };

  it.each([
    ['un événement en cours', [A]],
    ['deux en cours et un clos', [B, A, C]],
    ['un clos seul', [C]],
  ] as const)('%s : avec le bouton, le reste du bloc est, élément pour élément, celui d’avant', async (_nom, liste) => {
    evenements = [...liste];
    await monterLeBloc();
    expect(boutons()).toHaveLength(0);
    /* sans le rappel : le titre est un enfant direct du bloc, sans enveloppe — la forme d'avant, à la lettre */
    expect(hote.querySelector('.evb-ligne-titre')).toBeNull();
    expect(hote.querySelector('.evb > #evb-titre')).not.toBeNull();
    const sans = formeDAvant();
    await act(async () => { racine.unmount(); });
    racine = createRoot(hote);
    await monterLeBloc({ onEvenementCree: vi.fn() });
    expect(boutons()).toHaveLength(1);
    expect(formeDAvant()).toBe(sans);
  });

  it('sans le rappel de la fiche, sur un bien sans événement : RIEN, pas même un conteneur vide — la règle du 06/10/2026 tient', async () => {
    evenements = [];
    await monterLeBloc();
    expect(hote.innerHTML).toBe('');
    let liberer = () => {};
    lecture = { attendre: new Promise<void>((ok) => { liberer = ok; }) };
    await act(async () => { racine.unmount(); });
    racine = createRoot(hote);
    await monterLeBloc();
    expect(hote.innerHTML).toBe('');   // ni pendant la lecture
    await act(async () => { liberer(); });
    await attendre();
    expect(hote.innerHTML).toBe('');
  });

  it('la fiche du bien passe le rappel au BLOC, et elle seule monte ce bloc', () => {
    const ann = SOURCE('Annuaire.tsx');
    const iBloc = ann.indexOf('<EvenementsDuBien');
    const iHistorique = ann.indexOf('<HistoriqueDuBien', iBloc);
    const iRappel = ann.indexOf('onEvenementCree={(id) => {');
    expect(iBloc).toBeGreaterThan(0);
    expect(iRappel).toBeGreaterThan(iBloc);
    expect(iRappel).toBeLessThan(iHistorique);
    expect(ann.split('<EvenementsDuBien').length - 1).toBe(1);
  });
});

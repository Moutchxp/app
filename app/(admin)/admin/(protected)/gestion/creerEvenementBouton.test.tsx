// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { ChampsEvenement } from './BlocEvenement';
import { FenetreEvenementBien } from './FenetreEvenementBien';
import { HistoriqueDuBien } from './HistoriqueDuBien';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) « CRÉER UN ÉVÉNEMENT » SANS PASSER PAR UN MAIL — POINT 1, À L'ÉCRAN ═════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « que l'on puisse créer un événement via un bouton “créer un événement” et que l'on
 * ne soit pas obligé de passer par un mail pour le faire (… il faut conserver aussi cette technique actuelle) ».
 *
 * Avec les VRAIS composants et des routes simulées (rien n'est écrit, aucune donnée réelle : tout est « _TEST ») :
 *   · le bouton est sur la fiche d'un bien, AU-DESSUS du cadre « Période », et seulement là ;
 *   · il ouvre le MÊME formulaire que la création depuis un mail (`ChampsEvenement`), plus la date de début ;
 *   · date de début : aujourd'hui par défaut, modifiable, refusée dans le futur ; titre requis ;
 *   · ce qui part au serveur ne nomme ni l'auteur, ni l'heure, ni les parties ;
 *   · 🔴 NON-RÉGRESSION : le formulaire monté depuis un mail est celui d'avant, au caractère près.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown, statut = 200) => ({ ok: statut < 400, status: statut, json: async () => corps }) as unknown as Response;
const LIBELLE = '12 rue _TEST BOUTON, 75011 PARIS — lot 900';

let hote: HTMLDivElement;
let racine: Root;
let appels: { url: string; init?: RequestInit }[];
let reponseCreation: { corps: unknown; statut: number };

beforeEach(() => {
  /* Jeudi 10/12/2026, 10 h à Paris : « aujourd'hui » ne dépend pas du jour où l'épreuve tourne. */
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  appels = [];
  reponseCreation = { corps: { ok: true, evenementId: 31, reference: 'GES-2026-000031' }, statut: 200 };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    appels.push({ url: u, init });
    if (u.startsWith('/api/admin/gestion/biens/evenements') && init?.method === 'POST') return json(reponseCreation.corps, reponseCreation.statut);
    if (u.startsWith('/api/admin/gestion/biens/evenements') && u.includes('creation=1')) {
      return json({ etat: 'ok', cle: '900', libelle: LIBELLE, proprietaires: ['_TEST PROPRIETAIRE'], qualifie: true });
    }
    if (u.startsWith('/api/admin/gestion/annuaire?lotCle=')) return json({ etat: 'ok', data: { occupations: [] } });
    if (u.includes('/historique/evenements')) return json({ etat: 'ok', evenements: [], parLocataire: [] });
    if (u.includes('/historique/pieces')) return json({ etat: 'ok', messages: [], total: 0 });
    if (u.includes('/historique/accolades')) return json({ etat: 'ok', accolades: [] });
    if (u.includes('/pieces-drive')) return json({ etat: 'ok', depots: [], emplacements: [] });
    return json({ etat: 'ok', data: { lignes: [], suite: false, entete: { nbMails: 0 }, selection: { nbMails: 0 }, interlocuteurs: [], interlocuteursTronques: false } });
  }));
  vi.stubGlobal('open', vi.fn());
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.useRealTimers(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const bouton = (texte: string, dans: ParentNode = document) => [...dans.querySelectorAll('button')].find((b) => b.textContent?.trim() === texte) ?? null;
const clic = async (e: Element | null) => { if (!e) throw new Error('élément absent'); await act(async () => { (e as HTMLElement).click(); }); await attendre(); };
const saisir = async (el: Element | null, valeur: string) => {
  if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) throw new Error('champ absent');
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const poser = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  await act(async () => { poser.call(el, valeur); el.dispatchEvent(new Event('input', { bubbles: true })); });
};
const champ = (libelle: string): HTMLElement | null => {
  const l = [...document.querySelectorAll('.bev-champ')].find((x) => x.querySelector('.bev-label')?.textContent?.trim() === libelle);
  return (l?.querySelector('input, select, textarea') as HTMLElement | null) ?? null;
};
const posts = () => appels.filter((a) => a.init?.method === 'POST');

describe('🔴🔴 la fenêtre « Créer un événement » : le formulaire de la création depuis un mail, sans mail', () => {
  const monter = async (onFait = vi.fn(), onFerme = vi.fn()) => {
    await act(async () => { racine.render(createElement(FenetreEvenementBien, { lotCle: '900', onFait, onFerme })); });
    await attendre();
    return { onFait, onFerme };
  };

  it('elle montre le bien, et les mêmes blocs que la fenêtre du mail : Événement, Qualification, Parties concernées, Note', async () => {
    await monter();
    const fenetre = document.querySelector('[data-fenetre-evenement-bien]')!;
    expect(fenetre.querySelector('h2')?.textContent).toBe('Créer un événement');
    expect(fenetre.querySelector('.fem-biens')?.textContent).toContain(LIBELLE);
    expect([...fenetre.querySelectorAll('.bev-bloc-titre')].map((t) => t.textContent?.replace(/^\d+/, '').trim()))
      .toEqual(expect.arrayContaining(['Événement', 'Qualification', 'Note']));
    for (const l of ['Titre', 'Date de début', 'Date de clôture (facultative)', 'Catégorie', 'Urgence', 'Note (facultative)']) {
      expect(champ(l), l).not.toBeNull();
    }
    /* la date d'ouverture reste l'instant de la création : une mention, pas un champ (décision d'Arno du 23/10/2026) */
    expect(fenetre.querySelector('[data-ouverture-auto]')?.textContent).toContain('à la création (automatique)');
    expect(fenetre.querySelector('[data-ouverture-auto] input')).toBeNull();
    /* 🔴🔴 (Arno, 10/12/2026) l'intitulé s'ouvre VIERGE : il ne part plus du bien — détail dans intituleObligatoire.test.tsx */
    expect((champ('Titre') as HTMLInputElement).value).toBe('');
  });

  it('🔴 date de début : aujourd’hui par défaut, bornée à aujourd’hui, modifiable', async () => {
    await monter();
    await saisir(champ('Titre'), '_TEST fuite');   // l'intitulé est obligatoire : sans lui le bouton reste inactif
    const d = champ('Date de début') as HTMLInputElement;
    expect(d.type).toBe('date');
    expect(d.value).toBe('2026-12-10');
    expect(d.max).toBe('2026-12-10');
    await saisir(d, '2026-12-07');
    expect((champ('Date de début') as HTMLInputElement).value).toBe('2026-12-07');
    expect(document.querySelector('.bev-refus')).toBeNull();
    expect((bouton('Créer l’événement') as HTMLButtonElement).disabled).toBe(false);
  });

  it('🔴 une date de début dans le futur est refusée : la phrase est écrite, et le bouton ne crée pas', async () => {
    await monter();
    await saisir(champ('Titre'), '_TEST fuite');   // intitulé saisi : seul le refus de la date éteint le bouton
    await saisir(champ('Date de début'), '2026-12-11');
    expect(document.querySelector('.bev-refus')?.textContent).toBe('La date de début ne peut pas être dans le futur.');
    expect((bouton('Créer l’événement') as HTMLButtonElement).disabled).toBe(true);
    expect(posts()).toHaveLength(0);
  });

  it('le titre est requis : fait d’espaces, le bouton reste inactif et n’envoie rien', async () => {
    await monter();
    await saisir(champ('Titre'), '   ');
    const b = bouton('Créer l’événement') as HTMLButtonElement;
    expect(b.getAttribute('aria-disabled')).toBe('true');
    await clic(b);
    expect(posts()).toHaveLength(0);
  });

  it('🔴🔴 « Créer l’événement » envoie le formulaire et la date de début — ni auteur, ni heure, ni parties', async () => {
    const { onFait } = await monter();
    await saisir(champ('Titre'), '_TEST fuite cuisine');
    await saisir(champ('Date de début'), '2026-12-07');
    await saisir(champ('Note (facultative)'), '_TEST note');
    await clic(bouton('Créer l’événement'));
    expect(posts()).toHaveLength(1);
    expect(posts()[0].url).toBe('/api/admin/gestion/biens/evenements');
    const corps = JSON.parse(String(posts()[0].init?.body)) as { bien: string; nouveau: Record<string, unknown> };
    expect(corps).toEqual({
      bien: '900',
      nouveau: { objet: '_TEST fuite cuisine', categorie: null, urgence: null, closLe: null, note: '_TEST note', debutLe: '2026-12-07' },
    });
    expect(onFait).toHaveBeenCalledWith({ evenementId: 31, reference: 'GES-2026-000031' });
  });

  it('un refus du serveur est écrit dans la fenêtre, qui reste ouverte', async () => {
    reponseCreation = { corps: { erreur: 'La date de début ne peut pas être dans le futur.' }, statut: 409 };
    const { onFait } = await monter();
    await saisir(champ('Titre'), '_TEST fuite');
    await clic(bouton('Créer l’événement'));
    expect(document.querySelector('[role="alert"]')?.textContent).toBe('La date de début ne peut pas être dans le futur.');
    expect(onFait).not.toHaveBeenCalled();
  });

  it('fermer n’écrit rien', async () => {
    const { onFerme } = await monter();
    await clic(bouton('Fermer'));
    expect(onFerme).toHaveBeenCalledTimes(1);
    expect(posts()).toHaveLength(0);
  });
});

describe('🔴🔴 le bouton « Créer un événement », au-dessus du cadre « Période » de la fiche du bien', () => {
  const monter = async (props: Record<string, unknown> = {}) => {
    await act(async () => {
      racine.render(createElement(HistoriqueDuBien, {
        lotCle: '900', maintenant: new Date('2026-12-10T09:00:00Z'), occupations: [], categories: new Map(), ...props,
      } as never));
    });
    await attendre();
  };
  const cadrePeriode = () => [...hote.querySelectorAll('fieldset.hdb-pave')].find((f) => f.querySelector('legend')?.textContent === 'Période') ?? null;

  it('il est là, avant le cadre « Période », et il s’appelle « Créer un événement »', async () => {
    await monter({ onEvenementCree: vi.fn() });
    const b = hote.querySelector('[data-creer-evenement]') as HTMLButtonElement;
    expect(b.textContent?.trim()).toBe('Créer un événement');
    expect(b.disabled).toBe(false);
    const cadre = cadrePeriode()!;
    expect(b.compareDocumentPosition(cadre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    /* …et juste au-dessus : rien d'autre que sa propre ligne ne le sépare du tableau de bord qui porte le cadre */
    expect(hote.querySelector('[data-creer-evenement-zone]')?.nextElementSibling).toBe(hote.querySelector('.hdb-bord'));
  });

  it('🔴 il reste là quand un ou plusieurs événements sont déjà en cours sur le bien', async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.includes('/historique/evenements')) return json({ etat: 'ok', parLocataire: [], evenements: [
        { id: 31, reference: 'GES-2026-000031', objet: '_TEST fuite', etat: 'a_traiter', ouvert: true, ouvertLe: '2026-12-10T09:00:00Z', closLe: null, nbMails: 0 },
        { id: 30, reference: 'GES-2026-000030', objet: '_TEST volet', etat: 'a_traiter', ouvert: true, ouvertLe: '2026-12-09T09:00:00Z', closLe: null, nbMails: 2 },
      ] });
      if (u.includes('/historique/pieces')) return json({ etat: 'ok', messages: [], total: 0 });
      if (u.includes('/historique/accolades')) return json({ etat: 'ok', accolades: [] });
      if (u.includes('/pieces-drive')) return json({ etat: 'ok', depots: [], emplacements: [] });
      return json({ etat: 'ok', data: { lignes: [], suite: false, entete: { nbMails: 0 }, selection: { nbMails: 0 }, interlocuteurs: [], interlocuteursTronques: false } });
    });
    await monter({ onEvenementCree: vi.fn() });
    expect((hote.querySelector('[data-creer-evenement]') as HTMLButtonElement).disabled).toBe(false);
  });

  it('il ouvre la fenêtre ; après la création la fiche est prévenue et le compte rendu est écrit à côté du bouton', async () => {
    const onEvenementCree = vi.fn();
    await monter({ onEvenementCree });
    expect(document.querySelector('[data-fenetre-evenement-bien]')).toBeNull();
    await clic(hote.querySelector('[data-creer-evenement]'));
    expect(document.querySelector('[data-fenetre-evenement-bien]')).not.toBeNull();
    await saisir(champ('Titre'), '_TEST fuite');   // l'intitulé est obligatoire (Arno, 10/12/2026)
    await clic(bouton('Créer l’événement'));
    expect(onEvenementCree).toHaveBeenCalledWith(31);
    expect(document.querySelector('[data-fenetre-evenement-bien]')).toBeNull();
    expect(hote.querySelector('.hdb-creer-evt-mot')?.textContent)
      .toBe('Événement GES-2026-000031 créé : sa frise est dans le bloc « Événements » de cette fiche.');
  });

  it('sans le rappel de la fiche, ou sur une fiche de personne : pas de bouton (un événement porte sur un bien)', async () => {
    await monter();
    expect(hote.querySelector('[data-creer-evenement]')).toBeNull();
    await act(async () => { racine.unmount(); });
    racine = createRoot(hote);
    await monter({
      onEvenementCree: vi.fn(),
      personne: { sorte: 'proprietaire', cle: 'P-1', nom: '_TEST PROPRIETAIRE', adresses: [], interlocuteurs: [] },
    });
    expect(hote.querySelector('[data-creer-evenement]')).toBeNull();
  });
});

describe('🔴🔴 NON-RÉGRESSION — la création depuis un mail garde son formulaire, au caractère près', () => {
  const props = {
    titre: '_TEST', onTitre: () => {}, categorie: '', onCategorie: () => {}, urgence: '', onUrgence: () => {},
    qualifieDisponible: true, libellesDesBiens: [LIBELLE], closLe: '', onClosLe: () => {}, note: '', onNote: () => {},
  };
  it('sans « onDebutLe », le formulaire ne rend AUCUN champ « Date de début » (les deux mises en page)', () => {
    for (const enBlocs of [false, true]) {
      const html = renderToStaticMarkup(createElement(ChampsEvenement, { ...props, enBlocs }));
      expect(html).not.toContain('Date de début');
      expect(html).not.toContain('data-debut-evenement');
      expect(html).toContain('Date d’ouverture');
      expect(html).toContain('Date de clôture (facultative)');
    }
  });
  it('avec « onDebutLe », le champ s’ajoute et rien d’autre ne change', () => {
    for (const enBlocs of [false, true]) {
      const sans = renderToStaticMarkup(createElement(ChampsEvenement, { ...props, enBlocs }));
      const avec = renderToStaticMarkup(createElement(ChampsEvenement, { ...props, enBlocs, debutLe: '2026-12-10', onDebutLe: () => {} }));
      const debut = avec.indexOf('<label class="bev-champ" data-debut-evenement="">');
      const fin = avec.indexOf('</label>', debut) + '</label>'.length;
      expect(debut).toBeGreaterThan(0);
      expect(avec.slice(0, debut) + avec.slice(fin)).toBe(sans);
    }
  });
  it('les trois écrans qui créent depuis un mail ne passent pas la date de début', () => {
    for (const f of ['BlocEvenement.tsx', 'FenetreEvenementMail.tsx', 'RattachementsDuFil.tsx']) {
      const src = readFileSync(`app/(admin)/admin/(protected)/gestion/${f}`, 'utf8');
      expect(src.match(/<ChampsEvenement[\s\S]*?\/>/g)?.join('\n') ?? '', f).not.toContain('onDebutLe');
    }
  });
  it('la fenêtre du bouton MONTE le formulaire partagé : aucun champ n’y est recopié', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/gestion/FenetreEvenementBien.tsx', 'utf8');
    expect(src).toContain("import { ChampsEvenement, CSS_BLOC_EVENEMENT } from './BlocEvenement';");
    expect(src).toContain('<ChampsEvenement enBlocs titre={titre} onTitre={setTitre}');
    for (const mot of ['Date de clôture (facultative)', 'Note (facultative)', 'Catégorie', 'non précisée']) expect(src).not.toContain(mot);
  });
  it('la fiche du bien relie le bouton au bloc « Événements » : relecture, et la fiche se pose sur la frise neuve', () => {
    const ann = readFileSync('app/(admin)/admin/(protected)/gestion/Annuaire.tsx', 'utf8');
    expect(ann).toContain('signalRelire={creations} evenementAMontrer={evenementCree}');
    expect(ann).toContain('onEvenementCree={(id) => {');
    const hdb = readFileSync('app/(admin)/admin/(protected)/gestion/HistoriqueDuBien.tsx', 'utf8');
    expect(hdb).toContain('{personne === null && onEvenementCree !== undefined && (');
  });
});

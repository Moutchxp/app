// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { ChampsEvenement } from './BlocEvenement';
import { CSS_FENETRE_EVENEMENT_BIEN, FenetreEvenementBien } from './FenetreEvenementBien';
import { FenetreEvenementMail } from './FenetreEvenementMail';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026, le soir) QUATRE CHAMPS OBLIGATOIRES DANS « CRÉER UN ÉVÉNEMENT » — À L'ÉCRAN ════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « Les 4 champs [Titre, Date de début, Catégorie, Urgence] doivent obligatoirement être
 * renseignés pour pouvoir valider l'événement. Concernant la date, celle qui est déjà instruite par défaut dans son champ
 * est considérée comme validée par défaut, par contre ce champ peut être modifié, mais il ne doit jamais être vide. »
 *
 * Avec les VRAIS composants et des routes simulées (rien n'est écrit, tout est « _TEST ») :
 *   · à l'ouverture : titre vide, date du jour, catégorie et urgence sur « non précisée » — « Créer l'événement » inactif ;
 *   · tant qu'un des quatre manque, le bouton est inactif et n'envoie rien ; y appuyer écrit sous CHAQUE champ manquant
 *     sa phrase, et pose le curseur sur le premier ;
 *   · « non précisée » n'est pas une réponse ; la date du jour est valide sans y toucher ; effacée, elle est refusée ;
 *   · les quatre remplis : la création part, avec la catégorie, l'urgence et la date ;
 *   · 🔴 NON-RÉGRESSION : la création depuis un mail garde sa catégorie et son urgence FACULTATIVES.
 * La règle pure et le serveur : `app/lib/gestion/champsObligatoires.test.ts`.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown, statut = 200) => ({ ok: statut < 400, status: statut, json: async () => corps }) as unknown as Response;

const PHRASES = {
  intitule: 'Donnez un intitulé à l’événement pour le qualifier.',
  debut: 'Indiquez la date de début.',
  categorie: 'Choisissez une catégorie.',
  urgence: 'Choisissez un niveau d’urgence.',
};
const LIBELLE = '12 rue _TEST OBLIGATOIRES, 75011 PARIS — lot 900';
const MAIL = 9123;

let hote: HTMLDivElement;
let racine: Root;
let appels: { url: string; init?: RequestInit }[];
let reponseCreation: { corps: unknown; statut: number };
let qualifie: boolean;

beforeEach(() => {
  /* Jeudi 10/12/2026, 10 h à Paris : « aujourd'hui » ne dépend pas du jour où l'épreuve tourne. */
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  appels = []; qualifie = true;
  reponseCreation = { corps: { ok: true, evenementId: 31, reference: 'GES-2026-000031' }, statut: 200 };
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    appels.push({ url: u, init });
    const methode = init?.method ?? 'GET';
    if (u.startsWith('/api/admin/gestion/biens/evenements') && methode === 'POST') return json(reponseCreation.corps, reponseCreation.statut);
    if (u.startsWith('/api/admin/gestion/biens/evenements') && u.includes('creation=1')) {
      return json({ etat: 'ok', cle: '900', libelle: LIBELLE, proprietaires: ['_TEST PROPRIETAIRE'], qualifie });
    }
    if (methode !== 'GET') return json({ ok: true });
    if (u.includes('/affectation')) return json({ etat: 'ok', qualifie: true, evenement: null, lus: { rattaches: [], duBien: [] } });
    if (u.includes('rattachements?fiche=')) {
      return json({ etat: 'ok', data: {
        filId: 77, objet: 'Facture', nbMailsDuFil: 2, horsGestion: false, messageRecentId: MAIL,
        enTete: { messageId: MAIL, de: 'banc@exemple.test', deNom: 'BANC _TEST', recuLe: '2026-09-24T07:40:27Z', objet: 'Re: _TEST facture diagnostic' },
        disponible: true, biens: [],
      } });
    }
    if (u.includes('/annuaire?lotCle=')) return json({ etat: 'ok', data: { occupations: [] } });
    return json({ etat: 'ok', resultats: [] });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.useRealTimers(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const bouton = (texte: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === texte) as HTMLButtonElement | undefined;
const clic = async (e: Element | null | undefined) => { if (!e) throw new Error('élément absent'); await act(async () => { (e as HTMLElement).click(); }); await attendre(); };
const poser = async (el: Element | null, valeur: string) => {
  if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLSelectElement)) throw new Error('champ absent');
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const ecrire = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  await act(async () => { ecrire.call(el, valeur); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); });
};
const etiquette = (libelle: string) => [...document.querySelectorAll('.bev-champ')].find((x) => x.querySelector('.bev-label')?.textContent?.trim() === libelle) ?? null;
const champ = (libelle: string) => (etiquette(libelle)?.querySelector('input, select') as HTMLInputElement | HTMLSelectElement | null) ?? null;
const refus = (quoi: 'intitule' | 'debut' | 'categorie' | 'urgence') => document.querySelector(`[data-refus-${quoi}]`);
const refusAffiches = () => (['intitule', 'debut', 'categorie', 'urgence'] as const).filter((q) => refus(q) !== null);
const posts = () => appels.filter((a) => a.init?.method === 'POST');
const creer = () => bouton('Créer l’événement')!;
const inactif = () => creer().getAttribute('aria-disabled') === 'true' && creer().classList.contains('feb-inactif') && !creer().disabled;
const actif = () => creer().getAttribute('aria-disabled') === null && !creer().disabled && !creer().classList.contains('feb-inactif');
const monter = async (onFait = vi.fn(), onFerme = vi.fn()) => {
  await act(async () => { racine.render(createElement(FenetreEvenementBien, { lotCle: '900', onFait, onFerme })); });
  await attendre();
  return { onFait, onFerme };
};
const remplir = async (sauf: readonly string[] = []) => {
  if (!sauf.includes('intitule')) await poser(champ('Titre'), '_TEST fuite salle de bains');
  if (!sauf.includes('categorie')) await poser(champ('Catégorie'), 'fuite_eau');
  if (!sauf.includes('urgence')) await poser(champ('Urgence'), 'haute');
  if (sauf.includes('debut')) await poser(champ('Date de début'), '');
};

describe('🔴🔴 à l’ouverture : trois champs à remplir, la date déjà là', () => {
  it('titre vide, date du jour, catégorie et urgence sur « non précisée » — les quatre annoncés obligatoires', async () => {
    await monter();
    expect((champ('Titre') as HTMLInputElement).value).toBe('');
    expect((champ('Date de début') as HTMLInputElement).value).toBe('2026-12-10');
    for (const liste of ['Catégorie', 'Urgence']) {
      const s = champ(liste) as HTMLSelectElement;
      expect(s.value, liste).toBe('');
      expect(s.options[0].textContent, liste).toBe('non précisée');
      expect(s.options.length, liste).toBeGreaterThan(1);
    }
    for (const c of ['Titre', 'Date de début', 'Catégorie', 'Urgence']) expect(champ(c)!.getAttribute('aria-required'), c).toBe('true');
  });

  it('« Créer l’événement » est inactif, et rien n’est encore reproché : aucune phrase sous aucun champ', async () => {
    await monter();
    expect(inactif()).toBe(true);
    expect(refusAffiches()).toEqual([]);
    expect(posts()).toHaveLength(0);
  });
});

describe('🔴🔴 tant qu’un des quatre manque : bouton inactif, rien d’envoyé, et chaque manque est dit SOUS son champ', () => {
  it('tentative à l’ouverture : le titre, la catégorie et l’urgence sont signalés — pas la date, valide par défaut', async () => {
    const { onFait } = await monter();
    await clic(creer());
    expect(posts()).toHaveLength(0);
    expect(onFait).not.toHaveBeenCalled();
    expect(refusAffiches()).toEqual(['intitule', 'categorie', 'urgence']);
    expect(refus('intitule')!.textContent).toBe(PHRASES.intitule);
    expect(refus('categorie')!.textContent).toBe(PHRASES.categorie);
    expect(refus('urgence')!.textContent).toBe(PHRASES.urgence);
    for (const q of ['intitule', 'categorie', 'urgence'] as const) expect(refus(q)!.getAttribute('role')).toBe('alert');
    /* le curseur va sur le PREMIER champ qui manque */
    expect(document.activeElement).toBe(champ('Titre'));
    expect(document.querySelector('[data-fenetre-evenement-bien]')).not.toBeNull();   // la fenêtre reste ouverte
  });

  it('chaque phrase est SOUS son champ, dans sa colonne, et le champ la désigne', async () => {
    await monter();
    await clic(creer());
    for (const [libelle, quoi] of [['Catégorie', 'categorie'], ['Urgence', 'urgence']] as const) {
      const colonne = document.querySelector(`[data-champ-obligatoire="${quoi}"]`)!;
      expect([...colonne.children]).toEqual([etiquette(libelle), refus(quoi)]);          // l'étiquette (et sa liste), puis la phrase
      expect(champ(libelle)!.getAttribute('aria-invalid')).toBe('true');
      expect(champ(libelle)!.getAttribute('aria-describedby')).toBe(refus(quoi)!.id);
    }
    expect(etiquette('Titre')!.nextElementSibling).toBe(refus('intitule'));
    /* quatre identifiants distincts pour quatre phrases possibles */
    expect(new Set([refus('intitule')!.id, refus('categorie')!.id, refus('urgence')!.id]).size).toBe(3);
  });

  it.each([
    ['intitule', 'Titre'], ['categorie', 'Catégorie'], ['urgence', 'Urgence'], ['debut', 'Date de début'],
  ] as const)('seul « %s » manque : inactif, rien d’envoyé ; la tentative le signale lui seul et y pose le curseur', async (quoi, libelle) => {
    await monter();
    await remplir([quoi]);
    expect(inactif()).toBe(true);
    await clic(creer());
    expect(posts()).toHaveLength(0);
    expect(refusAffiches()).toEqual([quoi]);
    expect(refus(quoi)!.textContent).toBe(PHRASES[quoi]);
    expect(document.activeElement).toBe(champ(libelle));
  });

  it('on remplit un à un : le curseur de la tentative suit le premier manque, les phrases s’effacent une à une', async () => {
    await monter();
    await clic(creer());
    expect(document.activeElement).toBe(champ('Titre'));
    await poser(champ('Titre'), '_TEST fuite');
    expect(refusAffiches()).toEqual(['categorie', 'urgence']);
    await clic(creer());
    expect(document.activeElement).toBe(champ('Catégorie'));
    await poser(champ('Catégorie'), 'travaux');
    expect(refusAffiches()).toEqual(['urgence']);
    expect(inactif()).toBe(true);
    await clic(creer());
    expect(document.activeElement).toBe(champ('Urgence'));
    await poser(champ('Urgence'), 'normale');
    expect(refusAffiches()).toEqual([]);
    expect(actif()).toBe(true);
    expect(posts()).toHaveLength(0);
  });

  it('🔴🔴 « non précisée » n’est pas une réponse : y revenir après un vrai choix rend le champ manquant', async () => {
    await monter();
    await remplir();
    expect(actif()).toBe(true);
    for (const [libelle, quoi] of [['Catégorie', 'categorie'], ['Urgence', 'urgence']] as const) {
      await poser(champ(libelle), '');
      expect((champ(libelle) as HTMLSelectElement).selectedOptions[0].textContent).toBe('non précisée');
      expect(inactif(), libelle).toBe(true);
      await clic(creer());
      expect(refusAffiches(), libelle).toEqual([quoi]);
      expect(posts()).toHaveLength(0);
      await poser(champ(libelle), (champ(libelle) as HTMLSelectElement).options[1].value);
      expect(actif(), libelle).toBe(true);
    }
  });
});

describe('🔴🔴 la date de début : valide d’emblée, modifiable, jamais vide', () => {
  it('la date du jour, laissée telle quelle, est acceptée : elle ne manque jamais à l’ouverture', async () => {
    await monter();
    await remplir();
    expect(refus('debut')).toBeNull();
    expect(actif()).toBe(true);
    await clic(creer());
    expect(JSON.parse(String(posts()[0].init?.body)).nouveau.debutLe).toBe('2026-12-10');
  });

  it('modifiée vers le passé : acceptée', async () => {
    await monter();
    await remplir();
    await poser(champ('Date de début'), '2026-11-28');
    expect(refus('debut')).toBeNull();
    expect(actif()).toBe(true);
    await clic(creer());
    expect(JSON.parse(String(posts()[0].init?.body)).nouveau.debutLe).toBe('2026-11-28');
  });

  it('🔴 effacée : la phrase s’écrit TOUT DE SUITE sous le champ, le bouton devient inactif, rien ne part', async () => {
    await monter();
    await remplir();
    await poser(champ('Date de début'), '');
    expect(refus('debut')!.textContent).toBe(PHRASES.debut);
    expect(refus('debut')!.getAttribute('role')).toBe('alert');
    expect(etiquette('Date de début')!.nextElementSibling).toBe(refus('debut'));
    expect(champ('Date de début')!.getAttribute('aria-invalid')).toBe('true');
    expect(champ('Date de début')!.getAttribute('aria-describedby')).toBe(refus('debut')!.id);
    expect(inactif()).toBe(true);
    await clic(creer());
    expect(posts()).toHaveLength(0);
    expect(document.activeElement).toBe(champ('Date de début'));
    /* la remettre la rend valide, et le bouton se rallume */
    await poser(champ('Date de début'), '2026-12-09');
    expect(refus('debut')).toBeNull();
    expect(actif()).toBe(true);
  });

  it('dans le futur : toujours refusée, sous le champ — et le bouton est alors DÉSACTIVÉ pour de bon, comme avant', async () => {
    await monter();
    await remplir();
    await poser(champ('Date de début'), '2026-12-11');
    expect(refus('debut')!.textContent).toBe('La date de début ne peut pas être dans le futur.');
    expect(creer().disabled).toBe(true);
    expect(creer().getAttribute('aria-disabled')).toBeNull();
    expect(posts()).toHaveLength(0);
  });
});

describe('🔴🔴 les quatre remplis : la création part', () => {
  it('le bouton s’allume, et le corps porte le titre, la date, la catégorie et l’urgence choisies', async () => {
    const { onFait } = await monter();
    await poser(champ('Titre'), '_TEST remplacement chaudière');
    await poser(champ('Catégorie'), 'travaux');
    await poser(champ('Urgence'), 'urgent');
    expect(actif()).toBe(true);
    await clic(creer());
    expect(posts()).toHaveLength(1);
    expect(posts()[0].url).toBe('/api/admin/gestion/biens/evenements');
    expect(JSON.parse(String(posts()[0].init?.body))).toEqual({
      bien: '900',
      nouveau: { objet: '_TEST remplacement chaudière', categorie: 'travaux', urgence: 'urgent', closLe: null, note: null, debutLe: '2026-12-10' },
    });
    expect(onFait).toHaveBeenCalledWith({ evenementId: 31, reference: 'GES-2026-000031' });
  });

  it('si le serveur refuse malgré tout, sa phrase est écrite dans la fenêtre, qui reste ouverte', async () => {
    reponseCreation = { corps: { erreur: PHRASES.categorie }, statut: 409 };
    const { onFait } = await monter();
    await remplir();
    await clic(creer());
    expect(posts()).toHaveLength(1);
    expect([...document.querySelectorAll('[role="alert"]')].map((e) => e.textContent)).toContain(PHRASES.categorie);
    expect(onFait).not.toHaveBeenCalled();
    expect(document.querySelector('[data-fenetre-evenement-bien]')).not.toBeNull();
  });

  it('sans la migration 268, catégorie et urgence ne sont pas proposées : elles ne peuvent pas manquer à l’écran', async () => {
    qualifie = false;
    await monter();
    expect(champ('Catégorie')).toBeNull();
    expect(champ('Urgence')).toBeNull();
    expect(inactif()).toBe(true);               // il manque le titre
    await poser(champ('Titre'), '_TEST fuite');
    expect(actif()).toBe(true);                 // le serveur, lui, répondra par la phrase de la 268
  });
});

describe('🔴🔴 NON-RÉGRESSION — la création depuis un mail garde sa catégorie et son urgence FACULTATIVES', () => {
  const props = {
    titre: '_TEST', onTitre: () => {}, categorie: '', onCategorie: () => {}, urgence: '', onUrgence: () => {},
    qualifieDisponible: true, libellesDesBiens: [LIBELLE], closLe: '', onClosLe: () => {}, note: '', onNote: () => {},
  };

  it('le formulaire partagé, sans la propriété « obligatoires » : ni mention « obligatoire », ni colonne, ni phrase (les deux mises en page)', () => {
    for (const enBlocs of [false, true]) {
      const html = renderToStaticMarkup(createElement(ChampsEvenement, { ...props, enBlocs }));
      expect(html).not.toContain('aria-required');
      expect(html).not.toContain('bev-requis');
      expect(html).not.toContain('data-champ-obligatoire');
      for (const q of ['categorie', 'urgence', 'debut']) expect(html).not.toContain(`data-refus-${q}`);
      for (const p of [PHRASES.categorie, PHRASES.urgence, PHRASES.debut]) expect(html).not.toContain(p);
      /* « non précisée » reste le premier choix des deux listes (React y écrit « selected » : c'est l'état de départ) */
      expect((html.match(/<option value=""[^>]*>non précisée<\/option>/g) ?? [])).toHaveLength(2);
    }
  });

  it('avec « obligatoires » sans refus : SEULES la colonne et la mention « obligatoire » s’ajoutent autour des deux listes', () => {
    const sans = renderToStaticMarkup(createElement(ChampsEvenement, { ...props, enBlocs: true }));
    const avec = renderToStaticMarkup(createElement(ChampsEvenement, { ...props, enBlocs: true, obligatoires: { refusCategorie: null, refusUrgence: null } }));
    const nettoye = avec.replace(/<div class="bev-requis" data-champ-obligatoire="(categorie|urgence)">(<label class="bev-champ">.*?<\/label>)<\/div>/g, '$2')
      .replace(/ aria-required="true"/g, '');
    expect(avec).not.toBe(sans);
    expect(nettoye).toBe(sans);
  });

  it('les trois écrans qui créent depuis un mail ne passent pas la propriété « obligatoires »', () => {
    for (const f of ['BlocEvenement.tsx', 'FenetreEvenementMail.tsx', 'RattachementsDuFil.tsx']) {
      const src = readFileSync(`app/(admin)/admin/(protected)/gestion/${f}`, 'utf8');
      expect(src.match(/<ChampsEvenement[\s\S]*?\/>/g)?.join('\n') ?? '', f).not.toContain('obligatoires');
    }
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/FenetreEvenementBien.tsx', 'utf8')).toContain('obligatoires={{');
  });

  it('fenêtre « Événement de ce mail » : « Créer » reste actif avec catégorie et urgence sur « non précisée », et la création part', async () => {
    await act(async () => { racine.render(createElement(FenetreEvenementMail, { messageId: MAIL, filId: 77, onFerme: () => {}, onFait: () => {} })); });
    await attendre();
    await clic(bouton('Créer un événement à partir de ce mail'));
    expect((champ('Catégorie') as HTMLSelectElement).value).toBe('');
    expect((champ('Urgence') as HTMLSelectElement).value).toBe('');
    expect(champ('Catégorie')!.getAttribute('aria-required')).toBeNull();
    expect(champ('Date de début')).toBeNull();                         // pas de date de début depuis un mail
    expect(document.querySelector('.bev-requis')).toBeNull();
    const b = creer();
    expect(b.disabled).toBe(false);
    expect(b.getAttribute('aria-disabled')).toBeNull();
    await clic(b);
    expect(refusAffiches()).toEqual([]);
    const ecrits = posts();
    expect(ecrits.length).toBeGreaterThan(0);
    expect(JSON.stringify(ecrits.map((a) => a.init?.body))).not.toContain('fuite_eau');
  });

  it('la feuille de la fenêtre du bouton reste sans accent ni accent grave, et sans couleur en dur', () => {
    expect(CSS_FENETRE_EVENEMENT_BIEN).toContain('.bev-requis');
    expect(CSS_FENETRE_EVENEMENT_BIEN).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect([...CSS_FENETRE_EVENEMENT_BIEN].every((c) => c.charCodeAt(0) < 128)).toBe(true);
  });
});

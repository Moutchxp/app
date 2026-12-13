// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EvenementsDuBien } from './EvenementsDuBien';

/**
 * ══ 🔴🔴 (Arno, 13/12/2026) HISTORIQUE DES ÉVÉNEMENTS : CHAQUE ÉVÉNEMENT CLÔTURÉ SUR UNE LIGNE, DÉPLIABLE ═════════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « lorsque l'on ouvre un historique de bien, la frise du ou des événements en cours sont ouvertes par
 * défaut (ok c'est ce que je veux), par contre les événements qui sont clôturés doivent être affichés sur une seule ligne dans la
 * catégorie historique et non ouverts comme c'est le cas actuellement. Donc mettre tous les événements clôturés sur une seule ligne et
 * en cliquant dessus on peut ouvrir la frise construite à l'époque pour la visualiser, avec la possibilité de rouvrir l'événement si
 * besoin, si jamais l'événement doit être réactivé. »
 *
 * Le VRAI bloc « Événements » de la fiche du bien, routes simulées (rien n'est écrit, tout est « _TEST ») :
 *   ① chaque clos est UNE ligne repliée — ▸, titre, référence GES, catégorie, « du … au … », « ouvert par … » —, du plus récent au plus
 *     ancien (date d'ouverture), coupée par « … » si trop longue, texte complet au survol, aux couleurs des en-têtes clos d'aujourd'hui ;
 *   ② un clic (ou Entrée / Espace : c'est un bouton) la déplie : le bloc d'aujourd'hui à l'identique ; ▾ ; un nouveau clic la replie ;
 *     plusieurs à la fois ;
 *   ③ « Rouvrir » : le geste d'aujourd'hui, depuis le bloc déplié — même confirmation, même carte posée, même relecture ;
 *   ④ arrivée par un événement visé clos : sa ligne dépliée et posée en haut, les autres repliées ;
 *   ⑤ déplier / replier ne fait jamais défiler la page ;
 *   ⑥ rien d'autre ne bouge : les en cours, le repli, la ligne « ÉVÉNEMENTS N ».
 * 🔴🔴 (Arno, 13/12/2026, second lot) le repli « Historique des événements (N) » est FERMÉ à l'arrivée : chaque épreuve qui lit les lignes
 * l'ouvre d'abord d'un clic (`ouvrirLeRepli`) ; l'arrivée sur un clos visé, elle, l'ouvre toute seule (④).
 * À l'écran (recette, ordinateur et 390 px, clair et sombre) : `.captures/historique-evenements-lignes/`.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;

type Periode = { du: string; au: string | null };
const EVT = (id: number, objet: string, categorie: string, periodes: Periode[]) => {
  const derniere = periodes[periodes.length - 1];
  const clos = derniere.au !== null;
  return {
    id, reference: `GES-2026-0000${id}`, objet, etat: 'a_traiter', ouvertLe: periodes[0].du, traiteLe: null, closLe: clos ? derniere.au : null, clos,
    nbEtapes: 2, derniereEtapeType: null, derniereEtapeLe: null, mongaRefs: [], urgence: 'normale', categorie,
    ouvreur: { sorte: 'utilisateur', cle: 'u2', nom: '_TEST Collaborateur' },
    periodes: periodes.map((p, i) => ({ ...p, ouvertLe: p.du, ouvertPar: i === 0 ? 'arno@exemple.test' : 'lea@exemple.test', closLe: p.au, closPar: p.au === null ? null : 'arno@exemple.test' })),
  };
};
const EN_COURS = EVT(40, '_TEST en cours — chaudière', 'travaux', [{ du: '2026-12-10T17:56:37+01:00', au: null }]);
const CLOS_RECENT = EVT(21, '_TEST clos récent — volet roulant bloqué', 'travaux', [{ du: '2026-11-02T09:00:00+01:00', au: '2026-11-20T12:00:00+01:00' }]);
const CLOS_ROUVERT = EVT(22, '_TEST clos rouvert une fois — fuite sous l’évier', 'fuite_eau', [
  { du: '2026-03-01T09:00:00+01:00', au: '2026-04-02T17:24:00+02:00' }, { du: '2026-06-05T08:10:00+02:00', au: '2026-07-01T18:00:00+02:00' }]);
const CLOS_ANCIEN = EVT(23, '_TEST clos ancien — un intitulé très long qui ne tiendra jamais sur une ligne de téléphone', 'litige', [
  { du: '2025-10-05T09:00:00+02:00', au: '2025-10-28T12:00:00+01:00' }]);
/* une frise qui a de vraies étapes (donc qui se cale) — les aides de `ouvrirFicheSurEvenement.test.tsx` */
const etape = (id: number, type: string) => ({
  id, reference: null, type, survenuLe: '2026-12-05 10:00:00', heureConnue: false, jourConnu: true, heureFin: null, numero: null, rang: null,
  montantCents: null, texte: null, auteur: '_TEST Collaborateur', source: 'manuelle', certitude: 'fiable', statut: 'vif', messageId: null,
  aEuUnMail: false, filId: null, pieceNom: null, creeParLibelle: '_TEST Collaborateur', creeLe: '2026-12-05 10:01:00', titre: null,
  rangDevis: null, rangPose: id, poseChoisie: false,
});
const frise = (id: number, ouvert: boolean) => ({
  etat: 'ok', ouvert, ouvertLe: '2026-09-23T22:23:00+02:00', correction: true, evenementReference: `GES-2026-0000${id}`,
  etapes: [etape(id * 10 + 1, 'devis_recu'), etape(id * 10 + 2, ouvert ? 'devis_accepte' : 'cloture')],
});

let hote: HTMLDivElement;
let racine: Root;
let evenements: unknown[];
let frises: string[];
let appels: { url: string; init?: RequestInit }[];
/** Ce qui fait défiler : la PAGE (`scrollIntoView`, `window.scrollTo / scrollBy`), ou la seule piste d'une frise (`Element.scrollTo`). */
let pages: { el: Element; o: unknown }[];
let fenetre: unknown[];
/** ⚠️ RELEVÉ AU MOMENT DE L’APPEL (piège 20) : une frise repliée ensuite est détachée, et n’a plus d’ancêtre à la fin de l’épreuve. */
let pistes: { piste: boolean; historique: boolean }[];

beforeEach(() => {
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  pages = []; fenetre = []; pistes = []; frises = []; appels = [];
  Element.prototype.scrollIntoView = vi.fn(function (this: Element, o?: unknown) { pages.push({ el: this, o }); });
  Element.prototype.scrollTo = vi.fn(function (this: Element) { pistes.push({ piste: this.classList.contains("fav-piste"), historique: this.closest("[data-evenement-historique]") !== null }); }) as unknown as Element['scrollTo'];
  vi.spyOn(window, 'scrollTo').mockImplementation((...a: unknown[]) => { fenetre.push(a); });
  vi.spyOn(window, 'scrollBy').mockImplementation((...a: unknown[]) => { fenetre.push(a); });
  evenements = [EN_COURS, CLOS_ANCIEN, CLOS_RECENT, CLOS_ROUVERT];   // l'ordre de la réponse n'est pas celui de l'écran
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    appels.push({ url: u, init });
    if (u.startsWith('/api/admin/gestion/biens/evenements')) return json({ etat: 'ok', evenements });
    if ((init?.method ?? 'GET') !== 'GET') return json({ ok: true, etat: 'ok' });
    const f = /\/evenements\/(\d+)\/frise/.exec(u);
    if (f) { frises.push(f[1]); return json(frise(Number(f[1]), f[1] === '40')); }
    return json({ etat: 'ok' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const monter = async (props: Record<string, unknown> = {}) => {
  await act(async () => { racine.render(createElement(EvenementsDuBien, { lotCle: '900', onEvenementCree: vi.fn(), ...props } as never)); });
  await attendre();
};
const clic = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await attendre(); };
const ligne = (id: number) => hote.querySelector(`[data-evenement-historique="${id}"]`) as HTMLElement;
/** 🔴🔴 (Arno, 13/12/2026, second lot) le repli « Historique des événements (N) » est FERMÉ à l'arrivée : on l'ouvre d'un clic, comme Arno. */
const ouvrirLeRepli = async () => { await clic(hote.querySelector('[data-historique-evenements] .evb-histo-tete')); };
const tete = (id: number) => ligne(id).querySelector(':scope > .evb-tete') as HTMLButtonElement;
const feuille = () => hote.querySelector('section.evb > style')?.textContent ?? '';
/** Les déclarations d'une règle de la feuille (sélecteur exact, en début de ligne). */
const regle = (sel: string) => new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\{([^}]*)\\}`).exec(feuille())?.[1] ?? null;

describe('① chaque événement clôturé est UNE ligne, repliée par défaut', () => {
  it('▸, titre, référence GES, catégorie, « du … au … », « ouvert par … » — dans cet ordre ; du plus récemment OUVERT au plus ancien', async () => {
    await monter();
    await ouvrirLeRepli();
    expect([...hote.querySelectorAll('[data-evenement-historique]')].map((l) => l.getAttribute('data-evenement-historique'))).toEqual(['21', '22', '23']);
    const attendus: Record<number, [string, string, string]> = {
      21: ['Travaux', 'du 02/11/2026 au 20/11/2026', CLOS_RECENT.objet],
      22: ['Fuite d’eau', 'du 01/03/2026 au 01/07/2026', CLOS_ROUVERT.objet],   // de la première ouverture à la dernière clôture
      23: ['Litige', 'du 05/10/2025 au 28/10/2025', CLOS_ANCIEN.objet],
    };
    for (const [id, [categorie, duAu, objet]] of Object.entries(attendus)) {
      const t = tete(Number(id));
      expect(t.getAttribute('aria-expanded'), id).toBe('false');
      expect(t.querySelector('.evb-fleche')?.textContent, id).toBe('▸');
      expect(t.querySelector('.evb-fleche')?.getAttribute('aria-hidden'), id).toBe('true');
      const l = t.querySelector('[data-ligne-close]') as HTMLElement;
      expect(l.querySelector('.evb-objet')?.textContent, id).toBe(objet);
      expect(l.querySelector('.evb-ref')?.textContent, id).toBe(`GES-2026-0000${id}`);
      expect(l.querySelector('[data-type-evenement]')?.textContent, id).toBe(categorie);
      expect(l.querySelector('[data-du-au]')?.textContent, id).toBe(duAu);
      expect(l.querySelector('[data-evb-ouvert-par]')?.textContent, id).toBe('ouvert par _TEST Collaborateur');
      expect(l.textContent, id).toBe(`${objet} · GES-2026-0000${id} · ${categorie} · ${duAu} · ouvert par _TEST Collaborateur`);
    }
  });

  it('repliée : rien de son corps n’est monté — ni périodes, ni frise (elle n’est pas lue), ni « Rouvrir », ni l’en-tête complet', async () => {
    await monter();
    await ouvrirLeRepli();
    for (const id of [21, 22, 23]) {
      const l = ligne(id);
      expect(l.querySelector('[data-liste-periodes]'), String(id)).toBeNull();
      expect(l.querySelector('section.fav'), String(id)).toBeNull();
      expect(l.querySelector('[data-rouvrir]'), String(id)).toBeNull();
      expect(l.querySelector('[data-periodes], [data-reouvertures]'), String(id)).toBeNull();
    }
    expect(frises).toEqual(['40']);   // seule la frise de l'événement EN COURS est lue
  });

  it('trop longue, elle se coupe par « … » (une seule ligne) ; le texte COMPLET est au survol', async () => {
    await monter();
    await ouvrirLeRepli();
    for (const id of [21, 22, 23]) {
      expect(tete(id).getAttribute('title'), String(id)).toBe(ligne(id).querySelector('[data-ligne-close]')?.textContent);
    }
    const r = regle('.evb-ligne-close')!;
    for (const d of ['display:block', 'min-width:0', 'white-space:nowrap', 'overflow:hidden', 'text-overflow:ellipsis']) expect(r, d).toContain(d);
    /* la ligne et sa flèche côte à côte, la ligne centrée dans la cible tactile de 44 px (celle de .evb-tete, inchangée) */
    expect(regle('.evb-tete--clos')).toBe('flex-direction:row;align-items:flex-start;gap:8px');
    expect(regle('.evb-tete--clos[aria-expanded="false"]')).toBe('align-items:center');
    expect(regle('.evb-tete')).toContain('min-height:44px');
  });

  it('aux couleurs des en-têtes clos d’aujourd’hui (rouge atténué, texte blanc) : les MÊMES classes, et rien n’est repeint', async () => {
    await monter();
    await ouvrirLeRepli();
    expect(ligne(21).className).toBe('evb-item evb-item--clos');
    expect(tete(21).className).toBe('evb-tete evb-tete--clos');
    /* le rouge, le blanc et l'atténuation viennent des règles d'avant, intactes */
    expect(regle('.evb-item--clos')).toBe('opacity:.85');
    expect(regle('.evb-item > .evb-tete')).toContain('background:var(--color-svv-red);color:var(--color-svv-blanc)');
    /* les règles ajoutées ne portent aucune couleur ni aucun fond */
    for (const sel of ['.evb-tete--clos', '.evb-tete--clos[aria-expanded="false"]', '.evb-fleche', '.evb-tete-texte', '.evb-ligne-close']) {
      expect(regle(sel), sel).not.toMatch(/color|background/);
    }
  });
});

describe('② un clic (ou Entrée / Espace) déplie la ligne : le bloc complet d’aujourd’hui', () => {
  it('▾ ; l’en-tête d’aujourd’hui (périodes, réouvertures) ; « Période 1, 2 » ; la frise de l’époque en lecture seule ; « Rouvrir » — puis un nouveau clic replie', async () => {
    await monter();
    await ouvrirLeRepli();
    await clic(tete(22));
    const t = tete(22);
    expect(t.getAttribute('aria-expanded')).toBe('true');
    expect(t.querySelector('.evb-fleche')?.textContent).toBe('▾');
    expect(t.hasAttribute('title')).toBe(false);   // déplié, l'en-tête dit déjà tout
    expect(t.querySelector('[data-ligne-close]')).toBeNull();
    expect(t.querySelector('.evb-tete-texte .evb-objet')?.textContent).toBe(CLOS_ROUVERT.objet);
    expect(t.querySelector('[data-periodes]')?.textContent).toBe('du 01/03/2026 au 02/04/2026 · du 05/06/2026 au 01/07/2026');
    expect(t.querySelector('[data-reouvertures]')?.textContent).toBe('1 réouverture');
    expect(t.querySelector('[data-evb-ouvert-par]')?.textContent).toBe('ouvert par _TEST Collaborateur');
    const l = ligne(22);
    expect([...l.querySelectorAll('[data-liste-periodes] > li')].map((x) => x.querySelector('strong')?.textContent)).toEqual(['Période 1', 'Période 2']);
    expect(l.querySelector('section.fav')?.getAttribute('data-lecture-seule')).toBe('oui');
    expect(frises).toContain('22');
    expect(l.querySelector('[data-rouvrir="22"]')?.textContent).toBe('Rouvrir');
    await clic(tete(22));
    expect(tete(22).getAttribute('aria-expanded')).toBe('false');
    expect(tete(22).querySelector('.evb-fleche')?.textContent).toBe('▸');
    expect(ligne(22).querySelector('section.fav')).toBeNull();
  });

  it('au clavier : la ligne est un vrai bouton — il prend le focus, et Entrée / Espace le déclenchent sans code à part', async () => {
    await monter();
    await ouvrirLeRepli();
    const t = tete(21);
    expect(t).toBeInstanceOf(HTMLButtonElement);
    expect(t.type).toBe('button');
    expect(t.disabled).toBe(false);
    t.focus();
    expect(document.activeElement).toBe(t);
  });

  it('plusieurs lignes dépliées en même temps ; les autres restent repliées', async () => {
    await monter();
    await ouvrirLeRepli();
    await clic(tete(21));
    await clic(tete(23));
    expect([21, 22, 23].map((id) => tete(id).getAttribute('aria-expanded'))).toEqual(['true', 'false', 'true']);
    expect(hote.querySelectorAll('[data-evenement-historique] section.fav')).toHaveLength(2);
  });
});

describe('③ « Rouvrir » : le geste qui existait déjà, depuis le bloc déplié', () => {
  it('même confirmation, même carte « Réouverture » (datée du jour par la route), même relecture ; « Annuler » ne pose rien', async () => {
    const etat = vi.fn();
    await monter({ onEtatEvenement: etat });
    await ouvrirLeRepli();
    await clic(tete(21));
    await clic(ligne(21).querySelector('[data-rouvrir="21"]'));
    /* la confirmation se monte au niveau de la PAGE (hors du bloc), comme aujourd’hui */
    const modale = document.querySelector('[data-modale-issue="attention"]') as HTMLElement;
    expect(modale.getAttribute('role')).toBe('alertdialog');
    expect(modale.textContent).toContain('Rouvrir cet événement ?');
    expect(modale.textContent).toContain(`${CLOS_RECENT.reference} — ${CLOS_RECENT.objet}`);
    expect(modale.textContent).toContain('Une nouvelle période commencera aujourd’hui.');
    await clic(modale.querySelector('[data-annuler-rouvrir]'));
    expect(document.querySelector('[data-modale-issue]')).toBeNull();
    /* (le seul envoi à l'ouverture de la fiche est « vus », comme avant ; aucune carte n'est partie vers la frise) */
    const versLaFrise = () => appels.filter((a) => a.init?.method === 'POST' && a.url.endsWith('/frise'));
    expect(versLaFrise()).toEqual([]);
    /* puis on confirme : la carte part par la route de la frise, et la fiche se relit */
    await clic(ligne(21).querySelector('[data-rouvrir="21"]'));
    const lectures = appels.filter((a) => a.url.startsWith('/api/admin/gestion/biens/evenements')).length;
    await clic(document.querySelector('[data-confirmer-rouvrir]'));
    expect(versLaFrise()).toHaveLength(1);
    const post = versLaFrise()[0];
    expect(post.url).toBe('/api/admin/gestion/evenements/21/frise');
    expect(JSON.parse(String(post.init?.body))).toEqual({ type: 'reouverture', texte: null, titre: null, montantCents: null, pieceNom: null });
    expect(appels.filter((a) => a.url.startsWith('/api/admin/gestion/biens/evenements')).length).toBe(lectures + 1);
    expect(etat).toHaveBeenCalledTimes(1);
  });
});

describe('④ l’arrivée par un événement visé clôturé (écran Événements, « Clôturés »)', () => {
  it('sa ligne est dépliée et la fiche s’y pose une fois, en haut ; les autres clos restent des lignes repliées', async () => {
    await monter({ evenementVise: 22 });
    expect([21, 22, 23].map((id) => tete(id).getAttribute('aria-expanded'))).toEqual(['false', 'true', 'false']);
    expect(ligne(22).querySelector('section.fav')).not.toBeNull();
    expect(pages.map((p) => [p.el.getAttribute('data-evenement-historique'), JSON.stringify(p.o)])).toEqual([['22', '{"block":"start"}']]);
  });
});

describe('⑤ déplier, replier : la page ne défile JAMAIS', () => {
  it('ni à l’ouverture du repli, ni au dépliage (la frise de l’époque se cale sur sa seule piste), ni au repliage, ni sur plusieurs lignes', async () => {
    await monter();
    pages = []; fenetre = []; pistes = [];
    /* (Arno, 13/12/2026, second lot) le repli s'ouvre d'un clic — compté lui aussi */
    await ouvrirLeRepli();
    await clic(tete(23));
    await clic(tete(21));
    await clic(tete(23));
    await clic(tete(21));
    /* et tout l'historique refermé puis rouvert (la ligne 21 dépliée y revient, sa frise se recale sur sa piste) */
    await clic(tete(21));
    await ouvrirLeRepli(); await ouvrirLeRepli();
    expect(pages).toEqual([]);     // aucun scrollIntoView
    expect(fenetre).toEqual([]);   // ni window.scrollTo, ni window.scrollBy
    expect(pistes.length).toBeGreaterThan(0);
    expect(pistes.every((p) => p.piste && p.historique)).toBe(true);   // chaque calage : la piste d'une frise de l'historique
  });
});

describe('⑥ rien d’autre ne bouge', () => {
  it('les événements EN COURS : dépliés avec leur frise, et leur en-tête d’avant — sans flèche, sans ligne compacte, sans survol', async () => {
    await monter();
    const li = hote.querySelector('.evb > .evb-liste > .evb-item') as HTMLElement;
    const t = li.querySelector(':scope > .evb-tete') as HTMLButtonElement;
    expect(t.className).toBe('evb-tete');
    expect(t.getAttribute('aria-expanded')).toBe('true');
    expect(t.querySelector('.evb-fleche, [data-ligne-close], .evb-tete-texte')).toBeNull();
    expect(t.hasAttribute('title')).toBe(false);
    expect([...t.children].map((c) => c.className)).toEqual(['evb-objet', 'evb-bas']);
    expect(li.querySelector('section.fav')?.getAttribute('data-lecture-seule')).toBeNull();
  });

  it('le repli « Historique des événements (N) » : là, FERMÉ à l’arrivée (13/12, second lot), son ▶ ; la ligne du titre et « Créer un événement » : là', async () => {
    await monter();
    const repli = hote.querySelector('[data-historique-evenements] .evb-histo-tete') as HTMLButtonElement;
    expect(repli.textContent).toBe('▶Historique des événements (3)');
    expect(repli.getAttribute('aria-expanded')).toBe('false');
    expect(hote.querySelector('[data-evenement-historique]')).toBeNull();
    expect(hote.querySelector('#evb-titre')?.textContent).toBe('Événement(s) en cours 1');
    expect(hote.querySelector('[data-creer-evenement]')?.textContent).toBe('Créer un événement');
  });
});

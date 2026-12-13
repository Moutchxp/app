// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { EvenementsDuBien } from './EvenementsDuBien';
import { CarteVive } from './CarteVive';
import type { CarteEvenement } from '../../../../lib/gestion/fileRepo';
import { ETAT_DEFAUT, ecrireEtatUrl, lireEtatUrl } from '../../../../lib/gestion/ecranUrl';
import { DUREE_GARDE_MS, GESTES_QUI_ARRETENT, garderLeBlocEnPlace, type HorlogesDeGarde } from './garderLeBlocEnPlace';
import { gaucheQuiCentre } from '../../../../lib/gestion/defilementFrise';

/**
 * ══ 🔴🔴 (Arno, 11/12/2026) OUVRIR LA FICHE DU BIEN SUR L'ÉVÉNEMENT SÉLECTIONNÉ — ÉPREUVE DE NON-RÉGRESSION ══════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « lorsque je double-clique ou que je clique sur le bouton rouge pour me rendre dans la fiche
 * historique d'un bien sur le détail de la frise de l'événement sélectionné, comme cela le faisait avant, ça ne marche plus !
 * Refaire fonctionner cela comme avant. »
 *
 * CE QUI LE CASSAIT (mesuré en recette, `.captures/creer-evenement-bouton/14-…`, `15-…`) :
 *   · chaque frise, en se calant sur sa dernière étape, faisait défiler la PAGE quand elle n'était pas à l'écran ; depuis que
 *     l'Historique des événements est déplié à l'ouverture (10/12/2026), les frises closes tiraient la fiche jusqu'à elles ;
 *   · la frise d'un événement placé au-dessus du bloc visé arrivait après la pose et le repoussait (205 px sur le lot 315).
 *
 * 🔴🔴 PUIS LA RÉPONSE D'ARNO SUR L'OUVERTURE ORDINAIRE (même jour) : « la fiche ne doit PAS descendre jusqu'au bas de
 * l'historique […] le calage des frises des événements clos ne doit plus jamais faire défiler la page ». Sans événement visé, la
 * page se place comme avant 5799e663 : seules les frises en cours la font défiler, les frises closes se calent sur leur piste (④).
 *
 * Toute la chaîne, routes simulées (rien n'est écrit, tout est « _TEST ») : la carte de l'écran Événements (double-clic, bouton
 * rouge) → l'adresse (`fiche=bien-<clé>&evenement=<n°>`) → le bloc « Événements » de la fiche, qui se pose sur le bloc de CET
 * événement — bien à un seul événement, bien à plusieurs, événement clos — et l'y garde. jsdom ne fait ni mise en page ni
 * défilement : les positions sont POSÉES, les défilements demandés sont COMPTÉS (`scrollIntoView` pour la page, `scrollTo` pour
 * la piste d'une frise).
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;
const CLE = '9990774';

/* ── les données : des événements « _TEST », chacun avec une frise qui a de vraies étapes (donc qui se cale) ─────────────── */
const EVT = (id: number, objet: string, ouvertLe: string, closLe: string | null) => ({
  id, reference: `GES-2026-${String(id).padStart(6, '0')}`, objet, etat: 'a_traiter', ouvertLe, traiteLe: null, closLe, clos: closLe !== null,
  nbEtapes: 2, derniereEtapeType: null, derniereEtapeLe: null, mongaRefs: [], urgence: 'normale', categorie: 'travaux',
  ouvreur: { sorte: 'utilisateur', cle: 'u2', nom: '_TEST Collaborateur' },
  periodes: [{ du: ouvertLe, au: closLe, ouvertLe, ouvertPar: '_TEST Collaborateur', closLe, closPar: closLe === null ? null : '_TEST Collaborateur' }],
});
const PLUS_RECENT = EVT(46, '_TEST le plus récent (au-dessus)', '2026-12-10T23:56:00+01:00', null);
const PLUS_ANCIEN = EVT(1, '_TEST le plus ancien (en dessous)', '2026-09-23T22:23:00+02:00', null);
const CLOS_RECENT = EVT(11, '_TEST clos le plus récent', '2026-11-02T09:00:00+01:00', '2026-11-20T12:00:00+01:00');
const CLOS_ANCIEN = EVT(12, '_TEST clos le plus ancien', '2026-10-05T09:00:00+02:00', '2026-10-28T12:00:00+01:00');
const SEUL = EVT(40, '_TEST le seul événement du bien', '2026-12-01T09:00:00+01:00', null);
const ref = (e: { id: number }) => `GES-2026-${String(e.id).padStart(6, '0')}`;

const etape = (id: number, type: string) => ({
  id, reference: null, type, survenuLe: '2026-12-05 10:00:00', heureConnue: false, jourConnu: true, heureFin: null, numero: null, rang: null,
  montantCents: null, texte: null, auteur: '_TEST Collaborateur', source: 'manuelle', certitude: 'fiable', statut: 'vif', messageId: null,
  aEuUnMail: false, filId: null, pieceNom: null, creeParLibelle: '_TEST Collaborateur', creeLe: '2026-12-05 10:01:00', titre: null,
  rangDevis: null, rangPose: id, poseChoisie: false,
});
const frise = (id: number, ouvert: boolean) => ({
  etat: 'ok', ouvert, ouvertLe: '2026-09-23T22:23:00+02:00', correction: true, evenementReference: `GES-2026-${String(id).padStart(6, '0')}`,
  etapes: [etape(id * 10 + 1, 'devis_recu'), etape(id * 10 + 2, ouvert ? 'devis_accepte' : 'cloture')],
});

let hote: HTMLDivElement;
let racine: Root;
let evenements: unknown[];
/** Les frises dont la lecture est RETENUE : elles n'arrivent qu'à `liberer(id)` (une frise qui s'ouvre plus tard). */
let retenues: Map<number, () => void>;
/**
 * Ce qui fait défiler : la page (`scrollIntoView`), ou la seule piste d'une frise (`scrollTo`). ⚠️ LE BLOC EST RELEVÉ AU MOMENT DE
 * L'APPEL : une frise démontée ensuite (repli) n'a plus d'ancêtre, et un relevé fait plus tard la perdrait — y compris un défilement
 * de page qu'elle aurait demandé.
 */
type Appel = { el: Element; o: unknown; bloc: string | null; frise: boolean; historique: string | null };
let pages: Appel[];
let pistes: Appel[];
const appel = (el: Element, o: unknown): Appel => ({
  el, o, bloc: el.closest('li.evb-item')?.querySelector('.evb-ref')?.textContent ?? null, frise: el.closest('section.fav') !== null,
  historique: el.closest('[data-evenement-historique]')?.getAttribute('data-evenement-historique') ?? null,
});
/** La position posée du haut de chaque bloc d'événement, par référence (0 par défaut). */
let hauts: Record<string, number>;
/** Les images du navigateur, déroulées à la main. */
let images: Map<number, () => void>;
let numeroImage: number;

const boite = (haut: number): DOMRect => ({ left: 0, top: haut, width: 100, height: 50, right: 100, bottom: haut + 50, x: 0, y: haut, toJSON: () => ({}) }) as DOMRect;

beforeEach(() => {
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  pages = []; pistes = []; hauts = {}; retenues = new Map(); images = new Map(); numeroImage = 0;
  Element.prototype.scrollIntoView = vi.fn(function (this: Element, o?: unknown) { pages.push(appel(this, o)); });
  Element.prototype.scrollTo = vi.fn(function (this: Element, o?: unknown) { pistes.push(appel(this, o)); }) as unknown as Element['scrollTo'];
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (!this.matches('li.evb-item')) return boite(0);
    return boite(hauts[this.querySelector('.evb-ref')?.textContent ?? ''] ?? 0);
  });
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { const n = ++numeroImage; images.set(n, () => f(0)); return n; });
  vi.stubGlobal('cancelAnimationFrame', (n: number) => { images.delete(n); });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith('/api/admin/gestion/biens/evenements')) return json({ etat: 'ok', evenements });
    if ((init?.method ?? 'GET') !== 'GET') return json({ ok: true, etat: 'ok' });
    const f = /\/evenements\/(\d+)\/frise/.exec(u);
    if (f) {
      const id = Number(f[1]);
      const corps = frise(id, !(evenements as { id: number; clos: boolean }[]).some((e) => e.id === id && e.clos));
      if (!retenues.has(id)) return json(corps);
      return new Promise<Response>((ok) => { retenues.set(id, () => ok(json(corps))); });
    }
    return json({ etat: 'ok' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); }); };
const monter = async (props: Record<string, unknown> = {}) => {
  await act(async () => { racine.render(createElement(EvenementsDuBien, { lotCle: CLE, onEvenementCree: vi.fn(), ...props } as never)); });
  await attendre();
};
/** Une image du navigateur : ce qui attendait la prochaine image s'exécute (la garde du bloc visé). */
const uneImage = async () => { const a = [...images.values()]; images.clear(); await act(async () => { for (const f of a) f(); }); };
/** Les défilements de la PAGE demandés, lus comme Arno les verrait : sur quel bloc, et comment (relevés au moment de l'appel). */
const defilementsDeLaPage = () => pages.map((p) => ({
  bloc: p.bloc, frise: p.frise, historique: p.historique !== null, options: JSON.stringify(p.o ?? null),
}));
/** Les calages posés sur la piste d'une frise de l'Historique des événements (relevés au moment de l'appel). */
const pistesDeLHistorique = () => pistes.filter((p) => p.historique !== null);
const poses = () => defilementsDeLaPage().filter((d) => d.options === '{"block":"start"}');
const tirees = () => defilementsDeLaPage().filter((d) => d.frise);

/* ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   ① LA CARTE DE L'ÉCRAN ÉVÉNEMENTS → LA FICHE DU BON BIEN, SUR CET ÉVÉNEMENT
   ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
const CARTE: CarteEvenement = {
  evenementId: 1, reference: 'GES-2026-000001', objet: '_TEST la carte de l’événement', demandeur: null, adresseLibre: null,
  etat: 'a_traiter', ouvertLe: '2026-09-23T20:23:00Z', dernierEchangeLe: null, nbFils: 1, nbMailsDeplaces: 0, attend: false,
  derniereEtape: null, derniereEtapeMonga: null, mongaMajLe: null, vuLe: null, mongaRefs: [], categorie: 'travaux', urgence: 'normale',
  nbRecusNonLus: 0, nouveauteLe: null,
  bien: { cle: CLE, adresse: '21 rue _TEST', commune: '_TEST VILLE', proprietaire: null, locataire: null }, nbBiens: 1,
};
const DETAIL = {
  evenementId: 1, reference: 'GES-2026-000001', objet: '_TEST la carte de l’événement', demandeurNom: null, demandeurEmail: null,
  adresseLibre: null, etat: 'a_traiter', categorie: 'travaux', urgence: 'normale', ouvertLe: '2026-09-23T20:23:00Z', ouvertPar: null,
  traiteLe: null, traitePar: null, fils: [], mailsDeplaces: [], monga: null,
  biens: [{ cle: CLE, adresse: '21 rue _TEST', commune: '_TEST VILLE' }], parties: [], concernes: null,
};
const rendreCarte = async (onOuvrirBien: (cle: string, id: number) => void) => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url) === '/api/admin/gestion/evenements/1' ? json(DETAIL) : json({ ok: true, etat: 'ok' }))));
  await act(async () => {
    racine.render(createElement('ul', null, createElement(CarteVive, { carte: CARTE, maintenant: new Date('2026-12-11T09:00:00Z'), onOuvrirBien, onGeste: () => {} })));
  });
  await attendre();
};
const cliquerLeTitre = async (detail: number) => {
  await act(async () => { hote.querySelector('.gst-objet')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail })); });
  await attendre();
};

describe('🔴🔴 ① la carte de l’écran Événements mène à la fiche du bon bien, sur cet événement', () => {
  it('DOUBLE-CLIC sur la carte → la fiche du bien (sa clé), sur CET événement (son numéro)', async () => {
    const onOuvrirBien = vi.fn();
    await rendreCarte(onOuvrirBien);
    await cliquerLeTitre(1);
    expect(onOuvrirBien).not.toHaveBeenCalled();            // le premier clic déplie la carte, comme avant
    await cliquerLeTitre(2);
    expect(onOuvrirBien).toHaveBeenCalledTimes(1);
    expect(onOuvrirBien).toHaveBeenCalledWith(CLE, 1);
  });

  it('BOUTON ROUGE « Ouvrir la fiche du bien sur cet événement → » → la même fiche, le même événement', async () => {
    const onOuvrirBien = vi.fn();
    await rendreCarte(onOuvrirBien);
    await cliquerLeTitre(1);
    const bouton = hote.querySelector('.gst-ouvrir-fiche') as HTMLButtonElement;
    expect(bouton.textContent).toBe('Ouvrir la fiche du bien sur cet événement →');
    expect(bouton.className).toContain('svv-btn-primary');
    await act(async () => { bouton.click(); });
    expect(onOuvrirBien).toHaveBeenCalledTimes(1);
    expect(onOuvrirBien).toHaveBeenCalledWith(CLE, 1);
  });

  it('l’adresse porte la fiche ET l’événement, et se relit à l’identique (rechargement, lien collé)', () => {
    const adresse = ecrireEtatUrl({ ...ETAT_DEFAUT, ecran: 'annuaire', fiche: { sorte: 'bien', id: Number(CLE) }, evenementVise: 1 });
    expect(adresse).toBe(`?ecran=annuaire&fiche=bien-${CLE}&evenement=1`);
    const relue = lireEtatUrl(adresse);
    expect(relue.fiche).toEqual({ sorte: 'bien', id: Number(CLE) });
    expect(relue.evenementVise).toBe(1);
  });

  it('la chaîne est intacte : la clé du bien devient la fiche, l’événement voyage avec elle jusqu’au bloc « Événements »', () => {
    const vue = readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8');
    expect(vue).toContain("aller({ ...ETAT_DEFAUT, ecran: 'annuaire', fiche: { sorte: 'bien', id: n }, evenementVise: evenementId });");
    expect(vue).toContain('evenementVise={etatUrl.evenementVise ?? null}');
    const annuaire = readFileSync('app/(admin)/admin/(protected)/gestion/Annuaire.tsx', 'utf8');
    expect(annuaire).toContain('<EvenementsDuBien lotCle={f.numero} onOuvrirFil={onOuvrirFil} evenementVise={evenementVise}');
  });
});

/* ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   ② LA FICHE SE POSE SUR LE BLOC DE CET ÉVÉNEMENT — UN SEUL, PLUSIEURS, CLOS
   ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
describe('🔴🔴 ② la fiche se pose sur le bloc de CET événement, et aucune frise ne l’en éloigne', () => {
  it('bien à UN seul événement : un seul défilement de la page, sur son bloc, en haut ; sa frise se cale sur la piste seule', async () => {
    evenements = [SEUL];
    await monter({ evenementVise: SEUL.id });
    expect(poses()).toEqual([{ bloc: ref(SEUL), frise: false, historique: false, options: '{"block":"start"}' }]);
    expect(defilementsDeLaPage()).toHaveLength(1);                         // rien d'autre ne fait défiler la page
    const tete = hote.querySelector('li.evb-item .evb-tete') as HTMLElement;
    expect(tete.getAttribute('aria-expanded')).toBe('true');                // déplié, avec sa frise
    expect(hote.querySelector('li.evb-item section.fav')).not.toBeNull();
    /* la frise s'est bien calée sur sa dernière étape — sur la PISTE (scrollTo), sans défiler la page */
    expect(pistes.filter((p) => p.el.classList.contains('fav-piste'))).toHaveLength(1);
    expect(JSON.stringify(pistes[0].o)).toContain('"behavior":"instant"');
  });

  it('bien à PLUSIEURS événements : le bloc du plus ancien (2e dans l’ordre « plus récent en haut »), pas un autre', async () => {
    evenements = [PLUS_RECENT, PLUS_ANCIEN, CLOS_RECENT, CLOS_ANCIEN];
    await monter({ evenementVise: PLUS_ANCIEN.id });
    /* le nouvel ordre est tenu : le plus récent en haut, le visé dessous */
    expect([...hote.querySelectorAll('.evb > .evb-liste > li.evb-item .evb-ref')].map((x) => x.textContent)).toEqual([ref(PLUS_RECENT), ref(PLUS_ANCIEN)]);
    expect(poses()).toEqual([{ bloc: ref(PLUS_ANCIEN), frise: false, historique: false, options: '{"block":"start"}' }]);
    /* 🔴 les DEUX frises en cours se sont calées — sur leur piste. 🔴🔴 (Arno, 13/12/2026) les deux clos sont des lignes REPLIÉES :
       leur frise n'est pas montée (CE QUE C'ÉTAIT, du 10 au 13/12 : quatre frises, l'historique déplié). */
    expect(hote.querySelectorAll('section.fav')).toHaveLength(2);
    /* (Arno, 13/12/2026, second lot) le repli de l'historique est même FERMÉ : aucune ligne de clos n'est rendue */
    expect(hote.querySelector('[data-historique-evenements] .evb-histo-tete')?.getAttribute('aria-expanded')).toBe('false');
    expect(hote.querySelectorAll('[data-evenement-historique]')).toHaveLength(0);
    expect(pistes.filter((p) => p.el.classList.contains('fav-piste'))).toHaveLength(2);
    expect(tirees()).toEqual([]);                                           // AUCUNE frise n'a fait défiler la page
    /* et le visé, lui seul, est le bloc rejoint, au même rang qu'il occupe à l'écran */
    expect(defilementsDeLaPage()).toHaveLength(1);
  });

  it('événement CLOS : le repli de l’historique ouvert, l’événement déplié, la fiche posée sur SON bloc de l’historique', async () => {
    evenements = [PLUS_RECENT, PLUS_ANCIEN, CLOS_RECENT, CLOS_ANCIEN];
    await monter({ evenementVise: CLOS_ANCIEN.id });
    expect(hote.querySelector('[data-historique-evenements] .evb-histo-tete')?.getAttribute('aria-expanded')).toBe('true');
    const visee = hote.querySelector(`[data-evenement-historique="${CLOS_ANCIEN.id}"]`) as HTMLElement;
    expect(visee.querySelector('.evb-tete')?.getAttribute('aria-expanded')).toBe('true');
    expect(visee.querySelector('section.fav')?.getAttribute('data-lecture-seule')).toBe('oui');
    expect(poses()).toEqual([{ bloc: ref(CLOS_ANCIEN), frise: false, historique: true, options: '{"block":"start"}' }]);
    expect(tirees()).toEqual([]);                                           // les frises closes ne tirent plus la page
    /* 🔴🔴 (Arno, 13/12/2026) le clos visé est déplié — lui seul : l'autre clos reste une ligne repliée, sans frise ⇒ trois frises
       (les deux en cours, le visé), toutes calées sur leur piste */
    const autre = hote.querySelector(`[data-evenement-historique="${CLOS_RECENT.id}"]`) as HTMLElement;
    expect(autre.querySelector('.evb-tete')?.getAttribute('aria-expanded')).toBe('false');
    expect(autre.querySelector('section.fav')).toBeNull();
    expect(pistes.filter((p) => p.el.classList.contains('fav-piste'))).toHaveLength(3);
  });
});

/* ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   ③ L'ARRIVÉE TIENT PENDANT QUE LA FICHE FINIT DE SE CHARGER — ET LA PAGE EST RENDUE AU PREMIER GESTE
   ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
describe('🔴🔴 ③ le bloc visé reste à sa place pendant que la fiche finit de se charger', () => {
  it('la frise du bloc du dessus arrive et le repousse (205 px, mesurés sur le lot 315) : il est reposé à l’image suivante', async () => {
    evenements = [PLUS_RECENT, PLUS_ANCIEN];
    retenues.set(PLUS_RECENT.id, () => {});                                 // la frise du dessus arrive APRÈS la pose
    hauts[ref(PLUS_ANCIEN)] = 72;
    await monter({ evenementVise: PLUS_ANCIEN.id });
    expect(poses()).toHaveLength(1);
    await uneImage();
    expect(poses()).toHaveLength(1);                                        // immobile : rien n'est reposé
    /* la frise du dessus arrive : le bloc visé descend de 205 px */
    await act(async () => { retenues.get(PLUS_RECENT.id)!(); });
    await attendre();
    hauts[ref(PLUS_ANCIEN)] = 277;
    await uneImage();
    expect(poses()).toEqual([
      { bloc: ref(PLUS_ANCIEN), frise: false, historique: false, options: '{"block":"start"}' },
      { bloc: ref(PLUS_ANCIEN), frise: false, historique: false, options: '{"block":"start"}' },
    ]);
    /* reposé, il ne bouge plus : la garde ne s'acharne pas */
    await uneImage(); await uneImage();
    expect(poses()).toHaveLength(2);
    expect(tirees()).toEqual([]);                                           // et la frise arrivée tard s'est calée sur sa piste
  });

  it('au PREMIER GESTE (molette), la page est rendue : plus rien n’est reposé ; une frise EN COURS qui s’ouvre ensuite se cale comme avant, une frise CLOSE sur sa piste', async () => {
    evenements = [PLUS_RECENT, PLUS_ANCIEN, CLOS_RECENT];
    retenues.set(PLUS_RECENT.id, () => {});                                 // ces deux frises n'arriveront qu'après le geste
    retenues.set(CLOS_RECENT.id, () => {});
    await monter({ evenementVise: PLUS_ANCIEN.id });
    expect(poses()).toHaveLength(1);
    await act(async () => { window.dispatchEvent(new Event('wheel')); });
    hauts[ref(PLUS_ANCIEN)] = 400;
    await uneImage(); await uneImage();
    expect(poses()).toHaveLength(1);                                        // la page est à la personne : rien n'est disputé
    /* 🔴🔴 (Arno, 13/12/2026) l'événement clos est une ligne repliée, dans un repli fermé : c'est la personne qui ouvre le repli puis
       déplie la ligne, et sa frise se lit alors */
    await act(async () => { (hote.querySelector('[data-historique-evenements] .evb-histo-tete') as HTMLButtonElement).click(); });
    await attendre();
    await act(async () => { (hote.querySelector(`[data-evenement-historique="${CLOS_RECENT.id}"] .evb-tete`) as HTMLButtonElement).click(); });
    await attendre();
    await act(async () => { retenues.get(PLUS_RECENT.id)!(); retenues.get(CLOS_RECENT.id)!(); });
    await attendre();
    /* la frise EN COURS ouverte après le geste se cale comme elle l'a toujours fait (`scrollIntoView` « nearest / center ») ;
       la frise CLOSE, elle, ne fait jamais défiler la page (Arno, 11/12/2026) : elle se cale sur sa piste */
    expect(tirees()).toEqual([{ bloc: ref(PLUS_RECENT), frise: true, historique: false, options: '{"block":"nearest","inline":"center"}' }]);
    expect(pistesDeLHistorique().map((p) => p.historique)).toContain(String(CLOS_RECENT.id));
  });
});

/* ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   ④ SANS ÉVÉNEMENT VISÉ, LA FICHE S'OUVRE EXACTEMENT COMME AVANT
   ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
describe('🔴🔴 ④ sans événement visé, la fiche s’ouvre comme avant 5799e663 (Arno, 11/12/2026)', () => {
  /**
   * RÉPONSE D'ARNO, mot pour mot : « la fiche ne doit PAS descendre jusqu'au bas de l'historique. On rétablit exactement le
   * comportement en place depuis le 06/10 et avant le commit 5799e663 (historique déplié) […]. L'historique reste déplié par
   * défaut, mais le calage des frises des événements clos ne doit plus jamais faire défiler la page. »
   * Avant 5799e663, l'historique s'ouvrait replié : SEULES les frises en cours se calaient (et faisaient descendre la page jusqu'à
   * elles, quand il le fallait). Mesuré en recette : bien d'essai 3 151 px, lot 487 1 808 px, lot 315 1 727 px — comme avant.
   */
  it('aucune pose, aucune garde ; seules les frises EN COURS font défiler la page, comme avant ; les frises CLOSES se calent sur leur piste', async () => {
    evenements = [PLUS_RECENT, PLUS_ANCIEN, CLOS_RECENT, CLOS_ANCIEN];
    await monter();
    expect(poses()).toEqual([]);
    expect(images.size).toBe(0);                                            // aucune garde ne tourne
    /* les mêmes défilements de page qu'avant 5799e663 : ceux des frises en cours, et d'elles seules */
    expect(tirees().map((t) => `${t.bloc} ${t.historique ? 'historique' : 'en cours'} ${t.options}`).sort()).toEqual([
      `${ref(PLUS_ANCIEN)} en cours {"block":"nearest","inline":"center"}`,
      `${ref(PLUS_RECENT)} en cours {"block":"nearest","inline":"center"}`,
    ].sort());
    /* 🔴🔴 (Arno, 13/12/2026, second lot) le repli de l'historique est FERMÉ à l'arrivée — aucune ligne de clos, aucune frise close montée,
       aucune ne se cale (CE QUE C'ÉTAIT : du 10 au 13/12, deux frises closes calées sur leur piste ; le 13/12 matin, deux lignes repliées) */
    expect(hote.querySelector('[data-historique-evenements] .evb-histo-tete')?.getAttribute('aria-expanded')).toBe('false');
    expect(hote.querySelectorAll('[data-evenement-historique]')).toHaveLength(0);
    expect(pistesDeLHistorique()).toHaveLength(0);
    expect(pistes.filter((p) => p.historique === null)).toHaveLength(0);   // les frises en cours, elles, n'ont pas changé de calage
  });

  it('un événement clos DÉPLIÉ à la main (replié, redéplié), ou tout l’historique refermé puis rouvert : sa frise se cale sur sa piste, jamais sur la page', async () => {
    evenements = [PLUS_RECENT, CLOS_RECENT, CLOS_ANCIEN];
    await monter();
    const avant = tirees().length;
    const tete = () => hote.querySelector(`[data-evenement-historique="${CLOS_RECENT.id}"] .evb-tete`) as HTMLButtonElement;
    const repli = hote.querySelector('[data-historique-evenements] .evb-histo-tete') as HTMLButtonElement;
    expect(hote.querySelectorAll('[data-evenement-historique] section.fav')).toHaveLength(0);   // (Arno, 13/12/2026) replié à l'arrivée
    await act(async () => { repli.click(); }); await attendre();              // (13/12, second lot) le repli fermé s'ouvre d'un clic
    await act(async () => { tete().click(); }); await attendre();             // déplié : sa frise se monte et se cale
    expect(hote.querySelectorAll('[data-evenement-historique] section.fav')).toHaveLength(1);
    await act(async () => { tete().click(); }); await attendre();             // replié
    expect(hote.querySelectorAll('[data-evenement-historique] section.fav')).toHaveLength(0);
    await act(async () => { tete().click(); }); await attendre();             // redéplié : sa frise se remonte et se recale
    await act(async () => { repli.click(); }); await attendre();              // tout l'historique replié…
    expect(hote.querySelectorAll('[data-evenement-historique] section.fav')).toHaveLength(0);
    await act(async () => { repli.click(); }); await attendre();              // … et rouvert : ce qu'on avait déplié l'est resté
    expect(hote.querySelectorAll('[data-evenement-historique] section.fav')).toHaveLength(1);
    expect(tirees().length).toBe(avant);                                    // aucune de ces frises n'a fait défiler la page
    expect(tirees().every((t) => !t.historique)).toBe(true);
    /* 1 calage au premier dépli, 1 au second, 1 à la réouverture de l'historique : tous sur une piste */
    expect(pistesDeLHistorique().map((p) => p.historique)).toEqual([String(CLOS_RECENT.id), String(CLOS_RECENT.id), String(CLOS_RECENT.id)]);
  });

  it('un événement visé qui n’est pas sur ce bien : aucune pose, et les frises se calent comme avant', async () => {
    evenements = [PLUS_RECENT, PLUS_ANCIEN];
    await monter({ evenementVise: 999 });
    expect(poses()).toEqual([]);
    expect(images.size).toBe(0);
    expect(tirees().map((t) => t.options)).toEqual(Array(2).fill('{"block":"nearest","inline":"center"}'));
  });
});

/* ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   ⑤ LA GARDE ET LE CALAGE À L'HORIZONTALE, SEULS — HORLOGES ET POSITIONS POSÉES
   ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
function horlogesPosees() {
  let t = 0; let n = 0;
  const file = new Map<number, () => void>();
  const h: HorlogesDeGarde = { image: (f) => { const k = ++n; file.set(k, f); return k; }, annuler: (k) => { file.delete(k); }, maintenant: () => t };
  return { h, avancer: (ms: number) => { t += ms; }, image: () => { const a = [...file.values()]; file.clear(); for (const f of a) f(); }, enAttente: () => file.size };
}
function blocPose(depart: number, repose: number | null) {
  const b = { haut: depart, appels: 0 };
  const el = {
    isConnected: true,
    getBoundingClientRect: () => ({ top: b.haut }),
    scrollIntoView: () => { b.appels++; if (repose !== null) b.haut = repose; },
  } as unknown as HTMLElement;
  return { b, el };
}

describe('🔴 ⑤ la garde du bloc visé, seule', () => {
  it('immobile : rien n’est reposé ; déplacé : reposé une fois, à l’image suivante', () => {
    const c = horlogesPosees(); const { b, el } = blocPose(72, 72);
    garderLeBlocEnPlace(() => el, { horloges: c.h, ecoute: new EventTarget() });
    c.image(); c.image();
    expect(b.appels).toBe(0);
    b.haut = 277;
    c.image();
    expect(b.appels).toBe(1);
    expect(b.haut).toBe(72);
    c.image(); c.image();
    expect(b.appels).toBe(1);
  });

  it('une page trop courte pour l’amener plus haut : un seul essai, jamais d’acharnement', () => {
    const c = horlogesPosees(); const { b, el } = blocPose(72, null);
    garderLeBlocEnPlace(() => el, { horloges: c.h, ecoute: new EventTarget() });
    b.haut = 300;
    for (let i = 0; i < 10; i++) c.image();
    expect(b.appels).toBe(1);
  });

  it.each(GESTES_QUI_ARRETENT)('le geste « %s » rend la page : la garde s’arrête, une seule fois', (geste) => {
    const c = horlogesPosees(); const { b, el } = blocPose(72, 72); const ecoute = new EventTarget(); const surArret = vi.fn();
    garderLeBlocEnPlace(() => el, { horloges: c.h, ecoute, surArret });
    ecoute.dispatchEvent(new Event(geste));
    ecoute.dispatchEvent(new Event(geste));
    expect(surArret).toHaveBeenCalledTimes(1);
    expect(c.enAttente()).toBe(0);
    b.haut = 400; c.image();
    expect(b.appels).toBe(0);
  });

  it(`au bout de ${DUREE_GARDE_MS} ms, la garde s’arrête d’elle-même`, () => {
    const c = horlogesPosees(); const { b, el } = blocPose(72, 72); const surArret = vi.fn();
    garderLeBlocEnPlace(() => el, { horloges: c.h, ecoute: new EventTarget(), surArret });
    c.avancer(DUREE_GARDE_MS - 1); c.image();
    expect(surArret).not.toHaveBeenCalled();
    c.avancer(1); c.image();
    expect(surArret).toHaveBeenCalledTimes(1);
    b.haut = 400; c.image();
    expect(b.appels).toBe(0);
  });

  it('le bloc remonté par React reste suivi : il est relu à chaque image', () => {
    const c = horlogesPosees(); const premier = blocPose(72, 72); const second = blocPose(72, 72);
    let courant = premier.el;
    garderLeBlocEnPlace(() => courant, { horloges: c.h, ecoute: new EventTarget() });
    courant = second.el; second.b.haut = 150;
    c.image();
    expect(premier.b.appels).toBe(0);
    expect(second.b.appels).toBe(1);
  });

  it('sans images du navigateur (rendu sans navigateur) : rien ne tourne, et l’arrivée se termine aussitôt', () => {
    const { el } = blocPose(72, 72); const surArret = vi.fn();
    const arreter = garderLeBlocEnPlace(() => el, { horloges: null, ecoute: new EventTarget(), surArret });
    expect(surArret).toHaveBeenCalledTimes(1);
    expect(() => arreter()).not.toThrow();
  });
});

describe('🔴 ⑤ le calage à l’horizontale : la position de « inline: center », sur la piste seule', () => {
  const piste = { gauchePiste: 100, bordPiste: 0, largeurVisible: 800, largeurTotale: 2000, defilement: 0 };
  it('la carte au centre de la partie visible de la piste', () => {
    /* carte de 124 px à 1 200 px du bord de la piste : 1 200 − (800 − 124) / 2 = 862 */
    expect(gaucheQuiCentre({ ...piste, gaucheCarte: 1300, largeurCarte: 124 })).toBe(862);
    /* déjà défilée de 500 : la carte est à 700 px du bord visible ⇒ même position finale */
    expect(gaucheQuiCentre({ ...piste, defilement: 500, gaucheCarte: 800, largeurCarte: 124 })).toBe(862);
  });
  it('bornée à ce que la piste peut défiler, et la bordure de la piste comptée', () => {
    expect(gaucheQuiCentre({ ...piste, gaucheCarte: 150, largeurCarte: 124 })).toBe(0);
    expect(gaucheQuiCentre({ ...piste, gaucheCarte: 2050, largeurCarte: 124 })).toBe(1200);
    expect(gaucheQuiCentre({ ...piste, bordPiste: 2, gaucheCarte: 1300, largeurCarte: 124 })).toBe(860);
  });
});

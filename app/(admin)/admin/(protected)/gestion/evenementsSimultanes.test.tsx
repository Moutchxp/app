// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EvenementsDuBien } from './EvenementsDuBien';
import { HistoriqueDuBien } from './HistoriqueDuBien';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) PLUSIEURS ÉVÉNEMENTS EN MÊME TEMPS SUR UN BIEN — POINT 3, À L'ÉCRAN ═════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « un seul et même bien peut avoir plusieurs événements en simultané … les frises de
 * chaque événement s'affichent indépendamment les unes en dessous des autres ».
 *
 * Avec les VRAIS composants et des routes simulées (rien n'est écrit ; tout est « _TEST ») :
 *   · deux événements en cours sur un même bien : deux frises, l'une sous l'autre, le plus récent en haut ; le clos
 *     après eux, dans « Historique des événements » ;
 *   · chaque frise lit et écrit par l'adresse de SON événement : un geste sur l'une ne touche pas l'autre ;
 *   · après une création par le bouton, la liste est relue et la fiche se pose sur la frise neuve ;
 *   · le cadre « Période » : « Un événement » propose de choisir LEQUEL ; la ligne « Événement en cours » les nomme tous.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown, statut = 200) => ({ ok: statut < 400, status: statut, json: async () => corps }) as unknown as Response;

/** B a été créé après A : c'est lui que le serveur rend en premier (`ORDER BY e.ouvert_le DESC`). */
const EVT = (id: number, objet: string, ouvertLe: string, clos = false) => ({
  id, reference: `GES-2026-0000${id}`, objet, etat: 'a_traiter', ouvertLe, traiteLe: null, closLe: clos ? '2026-11-20T12:00:00+01:00' : null, clos,
  nbEtapes: 1, derniereEtapeType: null, derniereEtapeLe: null, mongaRefs: [], urgence: null, categorie: null,
  ouvreur: { sorte: 'utilisateur', cle: 'u2', nom: 'Arnaud JOREL' },
  periodes: clos ? [{ du: ouvertLe, au: '2026-11-20T12:00:00+01:00' }] : [{ du: ouvertLe, au: null }],
});
const A = EVT(40, '_TEST A — dégât des eaux', '2026-12-10T17:56:37+01:00');
const B = EVT(41, '_TEST B — interphone en panne', '2026-12-10T18:20:00+01:00');
const C = EVT(12, '_TEST C — volet (clos)', '2026-11-02T09:00:00+01:00', true);
const ETAPE = (id: number, type: string, survenuLe: string) => ({ id, reference: null, type, survenuLe, heureConnue: false, heureFin: null, numero: null, rang: null,
  montantCents: null, texte: '_TEST', auteur: null, source: 'manuelle', certitude: 'fiable', messageId: null, aEuUnMail: false, filId: null,
  creeParLibelle: 'a.jorel@sansvisavis.com', rangDevis: null, creeLe: survenuLe, rangPose: id, poseChoisie: false, jourConnu: true, titre: null, pieceNom: null });

let hote: HTMLDivElement;
let racine: Root;
let evenements: unknown[];
let appels: { url: string; methode: string }[];

beforeEach(() => {
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  appels = []; evenements = [B, A, C];
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url); const methode = init?.method ?? 'GET';
    appels.push({ url: u, methode });
    if (u.startsWith('/api/admin/gestion/biens/evenements')) return json({ etat: 'ok', evenements });
    if (methode !== 'GET') return json({ ok: true, etat: 'ok' });
    /* la frise de A porte une carte de plus que celle de B : les deux frises ne peuvent pas être confondues */
    if (u.includes('/evenements/40/frise')) return json({ etat: 'ok', ouvert: true, ouvertLe: A.ouvertLe, ouvreur: A.ouvreur, ouvertureCreeeLe: '2026-12-10 17:56:37',
      etapes: [ETAPE(401, 'devis_recu', '2026-12-10T18:00:00+01:00')] });
    if (u.includes('/evenements/41/frise')) return json({ etat: 'ok', ouvert: true, ouvertLe: B.ouvertLe, ouvreur: B.ouvreur, ouvertureCreeeLe: '2026-12-10 18:20:00', etapes: [] });
    if (u.includes('/evenements/12/frise')) return json({ etat: 'ok', ouvert: false, ouvertLe: C.ouvertLe, etapes: [ETAPE(121, 'cloture', '2026-11-20T12:00:00+01:00')] });
    if (u.includes('/historique/evenements')) return json({ etat: 'ok', parLocataire: [], evenements: [
      { id: 41, reference: B.reference, objet: B.objet, etat: 'a_traiter', ouvert: true, ouvertLe: '2026-12-10T17:20:00Z', closLe: null, nbMails: 0 },
      { id: 40, reference: A.reference, objet: A.objet, etat: 'a_traiter', ouvert: true, ouvertLe: '2026-12-07T16:56:37Z', closLe: null, nbMails: 0 },
      { id: 12, reference: C.reference, objet: C.objet, etat: 'traite', ouvert: false, ouvertLe: '2026-11-02T08:00:00Z', closLe: '2026-11-20T11:00:00Z', nbMails: 3 },
    ] });
    if (u.includes('/historique/pieces')) return json({ etat: 'ok', messages: [], total: 0 });
    if (u.includes('/historique/accolades')) return json({ etat: 'ok', accolades: [] });
    if (u.includes('/pieces-drive')) return json({ etat: 'ok', depots: [], emplacements: [] });
    return json({ etat: 'ok', data: { lignes: [], suite: false, entete: { nbMails: 0 }, selection: { nbMails: 0 }, interlocuteurs: [], interlocuteursTronques: false } });
  }));
  vi.stubGlobal('open', vi.fn());
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const clic = async (e: Element | null | undefined) => { if (!e) throw new Error('élément absent'); await act(async () => { (e as HTMLElement).click(); }); await attendre(); };
const enCours = () => [...hote.querySelectorAll('.evb > .evb-liste > .evb-item')] as HTMLElement[];
const titre = (li: Element) => li.querySelector('.evb-objet')?.textContent ?? '';

describe('🔴🔴 deux événements en cours sur un même bien : deux frises, l’une sous l’autre', () => {
  const monter = async (props: Record<string, unknown> = {}) => {
    await act(async () => { racine.render(createElement(EvenementsDuBien, { lotCle: '900', ...props } as never)); });
    await attendre();
  };

  it('en cours d’abord — le plus récent en haut —, puis le clos, dans « Historique des événements »', async () => {
    await monter();
    expect(hote.querySelector('#evb-titre')?.textContent).toBe('Événement(s) en cours 2');
    expect(enCours().map(titre)).toEqual(['_TEST B — interphone en panne', '_TEST A — dégât des eaux']);
    const histo = hote.querySelector('[data-historique-evenements]')!;
    expect(histo.textContent).toContain('Historique des événements (1)');
    /* l'historique des clos vient APRÈS les frises des événements en cours */
    expect(enCours()[1].compareDocumentPosition(histo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('chaque événement en cours a SA frise, lue par SON adresse, avec ses propres cartes', async () => {
    await monter();
    const [b, a] = enCours();
    expect(b.querySelectorAll('.fav')).toHaveLength(1);
    expect(a.querySelectorAll('.fav')).toHaveLength(1);
    expect(appels.some((x) => x.url.endsWith('/evenements/41/frise'))).toBe(true);
    expect(appels.some((x) => x.url.endsWith('/evenements/40/frise'))).toBe(true);
    /* A porte l'Ouverture et un devis ; B l'Ouverture seule : les frises ne se mélangent pas */
    expect(a.querySelectorAll('.fav-el--carre')).toHaveLength(2);
    expect(b.querySelectorAll('.fav-el--carre')).toHaveLength(1);
    /* et chacune dit son créateur et son heure de création */
    expect(a.querySelector('.fav-cree-par')?.textContent).toBe('Créé par Arnaud JOREL le 10/12/2026 à 17h56');
    expect(b.querySelector('.fav-cree-par')?.textContent).toBe('Créé par Arnaud JOREL le 10/12/2026 à 18h20');
  });

  it('🔴 un geste sur un événement n’écrit que sur CET événement (ici : son urgence)', async () => {
    await monter();
    const b = enCours()[0];
    await clic([...b.querySelectorAll('button')].find((x) => x.textContent?.trim() === 'Urgent'));
    const ecritures = appels.filter((x) => x.methode !== 'GET' && !x.url.endsWith('/evenements/vus'));
    expect(ecritures).toEqual([{ url: '/api/admin/gestion/evenements/41', methode: 'PATCH' }]);
    expect(appels.some((x) => x.methode !== 'GET' && x.url.includes('/evenements/40'))).toBe(false);
    /* les deux frises sont toujours là après le geste */
    expect(enCours().map(titre)).toEqual(['_TEST B — interphone en panne', '_TEST A — dégât des eaux']);
    expect(hote.querySelectorAll('.evb > .evb-liste .fav')).toHaveLength(2);
  });

  it('replier l’un ne replie pas l’autre', async () => {
    await monter();
    await clic(enCours()[0].querySelector('.evb-tete'));
    expect(enCours()[0].querySelector('.fav')).toBeNull();
    expect(enCours()[1].querySelector('.fav')).not.toBeNull();
  });

  it('🔴 après une création par le bouton : la liste est relue, la frise neuve entre en tête, et la fiche s’y pose', async () => {
    evenements = [A, C];
    await monter({ signalRelire: 0, evenementAMontrer: null });
    expect(enCours().map(titre)).toEqual(['_TEST A — dégât des eaux']);
    const lectures = () => appels.filter((x) => x.url.startsWith('/api/admin/gestion/biens/evenements')).length;
    const avant = lectures();
    evenements = [B, A, C];   // le serveur connaît maintenant B
    (Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mockClear();
    await monter({ signalRelire: 1, evenementAMontrer: 41 });
    expect(lectures()).toBe(avant + 1);
    expect(enCours().map(titre)).toEqual(['_TEST B — interphone en panne', '_TEST A — dégât des eaux']);
    expect(enCours()[0].querySelector('.fav')).not.toBeNull();
    const poses = (Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts;
    expect(poses).toContain(enCours()[0]);
    /* une seule fois : une relecture de plus ne ramène pas la page sur lui */
    (Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mockClear();
    await monter({ signalRelire: 2, evenementAMontrer: 41 });
    expect((Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts).not.toContain(enCours()[0]);
  });

  it('sans les deux propriétés neuves, le bloc est celui d’avant (une lecture au montage, la page ne se pose sur aucun événement)', async () => {
    await monter();
    expect(appels.filter((x) => x.url.startsWith('/api/admin/gestion/biens/evenements'))).toHaveLength(1);
    /* (chaque frise se cale d'elle-même sur sa dernière étape — c'est son défilement à elle, horizontal ; la PAGE, elle, ne bouge pas) */
    const poses = (Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts as Element[];
    expect(poses.filter((el) => el.classList?.contains('evb-item'))).toEqual([]);
  });

  /* 🔴🔴 (Arno, 10/12/2026) le bouton a quitté l'historique pour la ligne de titre de CE bloc : c'est ici qu'il doit rester
     disponible quand plusieurs événements sont en cours (son emplacement et son style : `boutonLigneEvenements.test.tsx`). */
  it('le bouton « Créer un événement » reste disponible avec deux événements en cours', async () => {
    await monter({ onEvenementCree: vi.fn() });
    expect(enCours()).toHaveLength(2);
    expect((hote.querySelector('.evb-ligne-titre [data-creer-evenement]') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('🔴🔴 le cadre « Période » : choisir LEQUEL des événements', () => {
  const monter = async () => {
    await act(async () => {
      racine.render(createElement(HistoriqueDuBien, {
        lotCle: '900', maintenant: new Date('2026-12-10T18:30:00Z'), occupations: [], categories: new Map(),
      } as never));
    });
    await attendre();
  };
  const segment = (mot: string) => [...hote.querySelectorAll('.hdb-seg')].find((x) => x.textContent?.trim() === mot) as HTMLButtonElement | undefined;

  /* 🔴🔴 (Arno, 13/12/2026) « Il y a deux historiques, il faut supprimer celui du bas » : les lignes « Événement en cours GES-… » ne sont
     plus en tête de « Historique du bien » — le bloc « Événement(s) en cours » de la fiche montre déjà chaque événement en cours, avec sa
     frise. CE QUE C'ÉTAIT (10/12/2026) : une ligne par événement en cours, ici. */
  it('🔴 plus aucune ligne « Événement en cours » en tête de l’historique du bien, même avec plusieurs événements en cours (Arno, 13/12/2026)', async () => {
    await monter();
    expect(hote.querySelectorAll('.hdb-evt, .hdb-evt-capsule, [data-autre-evenement-en-cours]')).toHaveLength(0);
    /* le reste de la section est là : son titre, et le choix « Un événement » (éprouvé juste en dessous) */
    expect(hote.querySelector('#hdb-titre')?.textContent).toMatch(/^Historique du bien/);
    expect(segment('Un événement')).toBeDefined();
  });

  it('« Un événement » est actif, et sa liste propose les trois : les deux en cours d’abord, puis le clos', async () => {
    await monter();
    expect(segment('Un événement')?.disabled).toBe(false);
    await clic(segment('Un événement'));
    const select = hote.querySelector('.hdb-select') as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      `${B.reference} — ${B.objet} · en cours · 0 mail`,
      `${A.reference} — ${A.objet} · en cours · 0 mail`,
      `${C.reference} — ${C.objet} · clos · 3 mails`,
    ]);
    expect(select.value).toBe('41');
    expect(hote.querySelector('.hdb-effective-valeur')?.textContent).toContain('10/12/2026');
  });

  it('🔴 choisir l’autre événement règle la période sur LUI', async () => {
    await monter();
    await clic(segment('Un événement'));
    const select = hote.querySelector('.hdb-select') as HTMLSelectElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, '40');
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await attendre();
    expect((hote.querySelector('.hdb-select') as HTMLSelectElement).value).toBe('40');
    expect(hote.querySelector('.hdb-effective-valeur')?.textContent).toContain('07/12/2026');
    /* le clos se choisit aussi, et sa période est bornée par sa clôture */
    const s2 = hote.querySelector('.hdb-select') as HTMLSelectElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(s2, '12');
      s2.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await attendre();
    expect(hote.querySelector('.hdb-effective-valeur')?.textContent).toMatch(/02\/11\/2026.*20\/11\/2026/);
  });

  it('🔴 (Arno, 10/12/2026) l’historique ne porte plus le bouton « Créer un événement » : il est sur la ligne du bloc « Événements »', async () => {
    await monter();
    expect(hote.querySelector('[data-creer-evenement]')).toBeNull();
    expect([...hote.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Créer un événement')).toBe(false);
  });
});

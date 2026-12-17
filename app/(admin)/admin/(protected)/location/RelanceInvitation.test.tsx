// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BlocPreavisAccueil } from './PreavisAccueil';
import type { LignePreavisAccueil } from '../../../../lib/location/preavis';
import type { ReponseDuCollegue } from '../../../../lib/location/previsite';
import { DELAI_RELANCE_MS, heureCourte, jourHeureCourts } from '../../../../lib/gestion/relanceInvitation';

/**
 * 🔴🔴 Arno (06/12/2026) — « RELANCER L'INVITATION » À L'ÉCRAN : l'enveloppe des lignes « confié à … », sa fenêtre, ses états grisés.
 * Le VRAI bloc « Locataires en préavis » (le seul composant qui rend ces lignes : accueil Location, pleine page, Gestion), routes simulées :
 * rien ne part, rien n'est écrit.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
const refus = (statut: number, motif: string, data: unknown) => ({ ok: false, status: statut, json: async () => ({ etat: 'refus', motif, data }) }) as unknown as Response;
const jourDans = (n: number): string => new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
const DEMAIN = jourDans(5);
const HIER = jourDans(-1);

const collegue = (collaborateurId: number, libelle: string, statut: ReponseDuCollegue['statut'], o: Partial<ReponseDuCollegue> = {}): ReponseDuCollegue =>
  ({ collaborateurId, libelle, email: null, statut, motif: null, ...o });
const ligne = (cle: string, o: Partial<LignePreavisAccueil> = {}): LignePreavisAccueil => ({
  cle, lotId: 7, adresse: `${cle} rue Fictive, 92800 Puteaux`, occupationId: 11, occupationIds: [11, 12],
  locataires: [{ occupationId: 11, locataireId: 101, nom: 'BERNARD Alice' }], recuLe: '2026-10-01', dateMax: '2099-11-01', etatDesLieuxLe: null, ...o,
});
const previsite = (collegues: ReponseDuCollegue[], jour = DEMAIN): NonNullable<LignePreavisAccueil['previsite']> =>
  ({ statut: 'programmee', rdv: { jour, heure: '14:00', dureeMinutes: 30 }, tacheId: 57, collegues, tousRefusent: false, rdvPasse: jour < jourDans(0), alerteEnvoyeeLe: null });
const edls = (statut: 'en_attente' | 'acceptee' | 'refusee', o: Partial<NonNullable<LignePreavisAccueil['edls']>> = {}): NonNullable<LignePreavisAccueil['edls']> =>
  ({ edlsId: 3, tacheId: 60, jour: jourDans(9), heure: '10:00', dureeMinutes: 60, confieA: 'Jean-Baptiste Pons', confieAId: 5, statut, reponduPar: null, motifRefus: null, ...o });
const R = (demandeId: number, dernierLe: string | null = null) => ({ demandeId, dernierLe });

/** Ce qu'un compte qui PEUT relancer reçoit ; `sansRelances` : la même liste pour un compte qui ne le peut pas (le serveur ne rend rien de la relance). */
function lignesDEssai(): LignePreavisAccueil[] {
  return [
    ligne('A', { occupationIds: [555], reponsesRdv: { disponible: true, edl: null, previsite: { etat: 'attente', main: false, par: null, reponses: [] } } as never,
      previsite: previsite([collegue(2, 'Arnaud Jorel', 'refusee', { motif: 'Trop loin', relance: R(96) }), collegue(5, 'Jean-Baptiste Pons', 'en_attente', { relance: R(97) }),
        collegue(6, 'Cédric Jullien', 'acceptee'), collegue(9, 'Claire Test', 'acceptee', { createur: true })]),
      edls: edls('en_attente', { relance: R(98) }) }),
    ligne('B', { occupationIds: [556], previsite: previsite([collegue(6, 'Cédric Jullien', 'acceptee')]), edls: edls('acceptee', { confieA: 'Claire Test', confieAId: 9, createur: true }) }),
    ligne('C', { occupationIds: [557] }),
  ];
}
const sansRelances = (l: LignePreavisAccueil[]): LignePreavisAccueil[] => JSON.parse(JSON.stringify(l, (k, v) => (k === 'relance' ? undefined : v))) as LignePreavisAccueil[];

let container: HTMLDivElement;
let root: Root;
let lignes: LignePreavisAccueil[];
let posts: Record<string, unknown>[];
let lectures = 0;
/** La réponse du serveur à une relance (par défaut : envoyée). */
let reponse: (corps: Record<string, unknown>) => Response;
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  try { window.localStorage.clear(); } catch { /* sans stockage */ }
  lignes = lignesDEssai(); posts = []; lectures = 0;
  reponse = () => ok({ relanceLe: new Date().toISOString(), statutAvant: 'en_attente', mail: 'envoye', objet: 'Rappel : …', agenda: '' });
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const corps = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push(corps);
      return corps.action === 'relancer-invitation' ? reponse(corps) : ok({});
    }
    const s = String(u);
    if (s.includes('preavisEnCours=1')) { lectures += 1; return ok({ disponible: true, etatDesLieux: true, planification: true, previsite: true, lignes }); }
    if (s.includes('rdvVersion=1')) return ok({ version: 'v1' });
    return ok({});
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); document.querySelectorAll('.mcf-voile').forEach((x) => x.remove()); });

const attendre = async (): Promise<void> => { await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }); };
async function rendre(props: Record<string, unknown> = { gestion: true }): Promise<void> {
  await act(async () => { root.render(createElement(BlocPreavisAccueil, props as never)); });
  await attendre(); await attendre();
}
const li = (cle: string): HTMLElement => container.querySelector(`li[data-ligne-preavis="${cle}"]`) as HTMLElement;
const invites = (cle: string) => [...li(cle).querySelectorAll('.pva-invite')].map((x) => ({
  qui: x.getAttribute('data-invite'), etat: x.getAttribute('data-invite-etat'), enveloppe: x.querySelector('[data-relance-invitation]')?.getAttribute('data-relance-invitation') ?? null }));
const enveloppe = (demandeId: number): HTMLButtonElement => container.querySelector(`[data-relance-demande="${demandeId}"]`) as HTMLButtonElement;
const clic = async (el: Element | null): Promise<void> => { await act(async () => { (el as HTMLElement).click(); }); await attendre(); };
const question = () => document.querySelector('[data-modale-question]');
const fait = () => document.querySelector('[data-modale-confirmation]');
const info = () => document.querySelector('[data-modale-info-relance]');

describe('🔴 règle 1 — l’enveloppe : seulement à droite du cartouche d’un collègue « En attente » ou « Refusé »', () => {
  it('« Refusé » et « En attente » : une enveloppe ; « Accepté », « Confirmé », « Locataires : … » : jamais', async () => {
    await rendre();
    expect(invites('A')).toEqual([
      { qui: 'Arnaud JOREL', etat: 'refuse', enveloppe: 'possible' }, { qui: 'Jean-Baptiste PONS', etat: 'attente', enveloppe: 'possible' },
      { qui: 'Cédric JULLIEN', etat: 'accepte', enveloppe: null }, { qui: 'Claire TEST', etat: 'confirme', enveloppe: null },
      { qui: 'Jean-Baptiste PONS', etat: 'attente', enveloppe: 'possible' }, // l'état des lieux de sortie, confié à une personne
    ]);
    expect(invites('B')).toEqual([{ qui: 'Cédric JULLIEN', etat: 'accepte', enveloppe: null }, { qui: 'Claire TEST', etat: 'confirme', enveloppe: null }]);
    expect(container.querySelectorAll('[data-relance-invitation]')).toHaveLength(3);
    // le cartouche des LOCATAIRES n'a jamais d'enveloppe : aucune n'est hors d'une ligne d'invité
    expect(li('A').querySelector('[data-cartouche-locataires]')).not.toBeNull();
    for (const e of container.querySelectorAll('[data-relance-invitation]')) expect(e.closest('.pva-invite')).not.toBeNull();
    expect(container.querySelector('.pva-locs [data-relance-invitation], .pva-loc [data-relance-invitation]')).toBeNull();
  });

  it('juste à DROITE du cartouche, dans sa case : le cartouche d’abord (le même qu’avant), l’enveloppe ensuite', async () => {
    await rendre();
    const case96 = enveloppe(96).parentElement as HTMLElement;
    expect(case96.className).toBe('pva-etat-relance');
    expect([...case96.children].map((x) => x.className)).toEqual(['pva-etat-mission pva-etat-mission--refuse', 'pva-relance']);
    expect(case96.firstElementChild!.outerHTML).toBe('<span class="pva-etat-mission pva-etat-mission--refuse" data-etat-mission="refuse">Refusé</span>');
    expect(enveloppe(97).previousElementSibling!.outerHTML).toBe('<span class="pva-etat-mission pva-etat-mission--attente" data-etat-mission="attente">En attente</span>');
  });

  it('une ligne qui écrit « État des lieux le … » dans la colonne des détails : l’enveloppe y prend sa place dans la ligne (jamais par-dessus ce texte)', async () => {
    lignes = [ligne('D', { occupationIds: [558], etatDesLieuxLe: '2099-01-10', previsite: previsite([collegue(5, 'Jean-Baptiste Pons', 'en_attente', { relance: R(97) })]) })];
    await rendre();
    expect(li('D').querySelector('[data-col-details]')!.textContent).toBe('État des lieux le 10/01/2099');
    expect(enveloppe(97).parentElement!.className).toBe('pva-etat-relance pva-etat-relance--flux');
  });

  it('la bulle : « Relancer l’invitation » ; avec la dernière relance, s’il y en a eu une', async () => {
    const il_y_a_une_heure = new Date(Date.now() - 3_600_000).toISOString();
    lignes[0].previsite!.collegues[1].relance = R(97, il_y_a_une_heure);
    await rendre();
    expect(enveloppe(96).title).toBe('Relancer l’invitation');
    expect(enveloppe(96).getAttribute('aria-label')).toBe('Relancer l’invitation à Arnaud JOREL');
    expect(enveloppe(96).getAttribute('aria-disabled')).toBe('false');
    expect(enveloppe(97).title).toBe(`Relancer l’invitation\nRelancé le ${jourHeureCourts(il_y_a_une_heure)}`);
  });

  it('🔴 règle 6 (écran) — un compte qui ne peut pas relancer ne reçoit rien de la relance : AUCUNE enveloppe, et chaque ligne est celle d’AVANT, au caractère près', async () => {
    const avec = lignesDEssai();
    lignes = sansRelances(avec);
    await rendre({ gestion: true, lecture: 'gestion', ecriture: false });
    expect(container.querySelector('[data-relance-invitation], .pva-etat-relance, .pva-invite--relance')).toBeNull();
    // le balisage d'un invité, tel qu'il était avant ce lot
    expect(li('A').querySelector('.pva-invite')!.outerHTML).toBe('<span class="pva-invite" data-invite="Arnaud JOREL" data-invite-etat="refuse">'
      + '<span class="pva-confie" title="confié à Arnaud JOREL">confié à Arnaud JOREL</span><span class="pva-etat-mission pva-etat-mission--refuse" data-etat-mission="refuse">Refusé</span></span>');
    const sans = Object.fromEntries(['A', 'B', 'C'].map((c) => [c, li(c).innerHTML]));

    // 🔴 règle 9 — AVEC les enveloppes, rien d'autre ne change dans la liste : l'enveloppe retirée, chaque ligne redevient celle d'avant
    act(() => root.unmount()); root = createRoot(container);
    lignes = avec;
    await rendre({ gestion: true, lecture: 'gestion', ecriture: false });
    expect(container.querySelectorAll('[data-relance-invitation]')).toHaveLength(3);
    for (const c of ['A', 'B', 'C']) {
      const copie = li(c).cloneNode(true) as HTMLElement;
      for (const x of copie.querySelectorAll('.pva-etat-relance')) x.replaceWith(x.querySelector('.pva-etat-mission')!);
      for (const x of copie.querySelectorAll('.pva-invite--relance')) x.className = 'pva-invite';
      expect(copie.innerHTML).toBe(sans[c]);
    }
    // les lignes qui n'ont aucune enveloppe sont identiques telles quelles
    expect(li('B').innerHTML).toBe(sans.B);
    expect(li('C').innerHTML).toBe(sans.C);
  });
});

describe('🔴 règle 2 — un clic : « Renvoyer l’invitation à Prénom NOM ? » (Annuler / Renvoyer), puis « Invitation renvoyée »', () => {
  it('la petite fenêtre ; « Annuler » ne fait rien', async () => {
    await rendre();
    await clic(enveloppe(97));
    const q = question()!;
    expect(q.querySelector('h2')!.textContent).toBe('Renvoyer l’invitation à Jean-Baptiste PONS ?');
    expect(q.querySelector('[data-phrase-question]')!.textContent).toBe('Le mail d’invitation lui est renvoyé (« Rappel : … », avec « Accepter » et « Refuser »).');
    expect([...q.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Annuler', 'Renvoyer']);
    expect(q.querySelector('[role="alertdialog"]')!.getAttribute('aria-modal')).toBe('true');
    await clic(q.querySelector('[data-annuler-question]'));
    expect(question()).toBeNull();
    expect(posts).toEqual([]);
    expect(enveloppe(97).getAttribute('data-relance-invitation')).toBe('possible');
  });

  it('« Renvoyer » : la relance de CETTE demande, pour le rendez-vous de CE préavis ; « Invitation renvoyée » ; la liste se relit', async () => {
    await rendre();
    const avant = lectures;
    await clic(enveloppe(97));
    await clic(question()!.querySelector('[data-confirmer-question]'));
    // 🔴🔴 (Arno, 17/12/2026) + la clé du clic (`cleIdempotence`) : la même à chaque tentative de la reprise, neuve à chaque clic (RelanceInvitation.reprise.test.tsx)
    expect(posts).toEqual([{ action: 'relancer-invitation', cleIdempotence: expect.stringMatching(/^relance-invitation-/), sorte: 'previsite', demandeId: 97, occupationIds: [555] }]);
    expect(question()).toBeNull();
    expect(fait()!.querySelector('h2')!.textContent).toBe('✓ Invitation renvoyée');
    expect(fait()!.querySelector('[data-phrase-confirmation]')!.textContent).toBe('L’invitation a été renvoyée à Jean-Baptiste PONS.');
    expect(lectures).toBeGreaterThan(avant);
    await clic(fait()!.querySelector('[data-ok-confirmation]'));
    expect(fait()).toBeNull();
    expect(posts).toHaveLength(1);
  });

  it('l’état des lieux de sortie : la même enveloppe, sa sorte à elle', async () => {
    await rendre();
    await clic(enveloppe(98));
    expect(question()!.querySelector('h2')!.textContent).toBe('Renvoyer l’invitation à Jean-Baptiste PONS ?');
    await clic(question()!.querySelector('[data-confirmer-question]'));
    expect(posts).toEqual([{ action: 'relancer-invitation', cleIdempotence: expect.stringMatching(/^relance-invitation-/), sorte: 'edl', demandeId: 98, occupationIds: [555] }]);
  });

  it('pendant l’envoi : « Envoi… », les deux boutons inactifs (un second clic n’envoie rien de plus)', async () => {
    let liberer: (r: Response) => void = () => {};
    reponse = () => { throw new Error('remplacée ci-dessous'); };
    const attente = new Promise<Response>((r) => { liberer = r; });
    (global.fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(async (u: string, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return attente; }
      return String(u).includes('preavisEnCours=1') ? ok({ disponible: true, etatDesLieux: true, planification: true, previsite: true, lignes }) : ok({ version: 'v1' });
    });
    await rendre();
    await clic(enveloppe(97));
    await clic(question()!.querySelector('[data-confirmer-question]'));
    const boutons = [...question()!.querySelectorAll('button')] as HTMLButtonElement[];
    expect(boutons.map((b) => [b.textContent, b.disabled])).toEqual([['Annuler', true], ['Envoi…', true]]);
    await clic(boutons[1]);
    expect(posts).toHaveLength(1);
    await act(async () => { liberer(ok({ relanceLe: new Date().toISOString() })); });
    await attendre();
    expect(fait()).not.toBeNull();
  });
});

describe('🔴 règle 5 — relancer un « Refusé » : son statut repasse « En attente »', () => {
  it('la fenêtre le dit avant ; après l’envoi, la ligne relue montre « En attente », enveloppe grisée pour 10 minutes', async () => {
    await rendre();
    await clic(enveloppe(96));
    expect(question()!.querySelector('[data-phrase-question]')!.textContent)
      .toBe('Le mail d’invitation lui est renvoyé (« Rappel : … », avec « Accepter » et « Refuser ») et son statut repasse à « En attente ».');
    const maintenant = new Date().toISOString();
    reponse = () => {
      // le serveur a renvoyé le mail : la même demande est de nouveau « en attente », sa dernière relance est notée
      lignes[0].previsite!.collegues[0] = collegue(2, 'Arnaud Jorel', 'en_attente', { relance: R(96, maintenant) });
      return ok({ relanceLe: maintenant, statutAvant: 'refusee', mail: 'envoye', objet: 'Rappel : …', agenda: '' });
    };
    await clic(question()!.querySelector('[data-confirmer-question]'));
    expect(fait()!.querySelector('[data-phrase-confirmation]')!.textContent).toBe('L’invitation a été renvoyée à Arnaud JOREL. Son statut repasse à « En attente ».');
    await clic(fait()!.querySelector('[data-ok-confirmation]'));
    await attendre();
    expect(invites('A')[0]).toEqual({ qui: 'Arnaud JOREL', etat: 'attente', enveloppe: 'attente' });
    expect(enveloppe(96).previousElementSibling!.textContent).toBe('En attente');
    expect(enveloppe(96).title).toBe(`Relance possible à ${heureCourte(new Date(Date.parse(maintenant) + DELAI_RELANCE_MS))}\nRelancé le ${jourHeureCourts(maintenant)}`);
  });
});

describe('🔴 règle 7 — l’enveloppe grisée : 10 minutes, rendez-vous passé, rendez-vous annulé ; un clic n’envoie rien', () => {
  it('relancé il y a 2 minutes : grisée, « Relance possible à … » ; un clic dit pourquoi, sans rien envoyer', async () => {
    const dernier = new Date(Date.now() - 2 * 60_000).toISOString();
    lignes[0].previsite!.collegues[1].relance = R(97, dernier);
    await rendre();
    const e = enveloppe(97);
    expect(e.getAttribute('data-relance-invitation')).toBe('attente');
    expect(e.getAttribute('aria-disabled')).toBe('true');
    expect(e.title).toBe(`Relance possible à ${heureCourte(new Date(Date.parse(dernier) + DELAI_RELANCE_MS))}\nRelancé le ${jourHeureCourts(dernier)}`);
    await clic(e);
    expect(question()).toBeNull();
    expect(info()!.querySelector('h2')!.textContent).toBe(`Relance possible à ${heureCourte(new Date(Date.parse(dernier) + DELAI_RELANCE_MS))}`);
    expect(info()!.querySelector('[data-phrase-info-relance]')!.textContent).toContain('au plus une relance toutes les 10 minutes');
    await clic(info()!.querySelector('[data-ok-info-relance]'));
    expect(info()).toBeNull();
    expect(posts).toEqual([]);
    // l'autre invité du même rendez-vous n'est pas concerné
    expect(enveloppe(96).getAttribute('data-relance-invitation')).toBe('possible');
  });

  it('à la fin des 10 minutes, l’enveloppe redevient active toute seule (sans attendre une relecture)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    lignes[0].previsite!.collegues[1].relance = R(97, new Date(Date.now() - DELAI_RELANCE_MS + 5_000).toISOString());
    await rendre();
    expect(enveloppe(97).getAttribute('data-relance-invitation')).toBe('attente');
    await act(async () => { vi.advanceTimersByTime(6_000); });
    expect(enveloppe(97).getAttribute('data-relance-invitation')).toBe('possible');
    expect(enveloppe(97).getAttribute('aria-disabled')).toBe('false');
  });

  it('rendez-vous passé : grisée, « Rendez-vous passé » ; un clic n’envoie rien', async () => {
    lignes[0].previsite = previsite([collegue(5, 'Jean-Baptiste Pons', 'en_attente', { relance: R(97) })], HIER);
    await rendre();
    const e = enveloppe(97);
    expect([e.getAttribute('data-relance-invitation'), e.getAttribute('aria-disabled'), e.title]).toEqual(['passe', 'true', 'Rendez-vous passé']);
    await clic(e);
    expect(info()!.querySelector('h2')!.textContent).toBe('Rendez-vous passé');
    expect(question()).toBeNull();
    expect(posts).toEqual([]);
    // l'état des lieux du même préavis, à venir : son enveloppe reste active
    expect(enveloppe(98).getAttribute('data-relance-invitation')).toBe('possible');
  });

  it('le serveur refuse (rendez-vous annulé entre-temps) : il dit pourquoi, l’enveloppe se grise « Rendez-vous annulé », la liste se relit', async () => {
    reponse = () => refus(409, 'Rendez-vous annulé : l’invitation ne peut plus être renvoyée.', { cause: 'annule' });
    await rendre();
    const avant = lectures;
    await clic(enveloppe(97));
    await clic(question()!.querySelector('[data-confirmer-question]'));
    expect(fait()).toBeNull();
    expect(info()!.querySelector('h2')!.textContent).toBe('Invitation non renvoyée');
    expect(info()!.querySelector('[data-phrase-info-relance]')!.textContent).toBe('Rendez-vous annulé : l’invitation ne peut plus être renvoyée.');
    expect([enveloppe(97).getAttribute('data-relance-invitation'), enveloppe(97).title]).toEqual(['annule', 'Rendez-vous annulé']);
    expect(lectures).toBeGreaterThan(avant);
  });

  it('le serveur refuse (une relance vient de partir d’un autre poste) : l’enveloppe se grise jusqu’à l’heure qu’il donne', async () => {
    const possibleLe = new Date(Date.now() + 7 * 60_000).toISOString();
    reponse = () => refus(429, 'Une relance vient d’être envoyée à Jean-Baptiste PONS : relance possible à … (au plus une toutes les 10 minutes).', { cause: 'delai', possibleLe });
    await rendre();
    await clic(enveloppe(97));
    await clic(question()!.querySelector('[data-confirmer-question]'));
    expect(info()!.querySelector('h2')!.textContent).toBe('Invitation non renvoyée');
    expect(enveloppe(97).getAttribute('data-relance-invitation')).toBe('attente');
    expect(enveloppe(97).title.split('\n')[0]).toBe(`Relance possible à ${heureCourte(possibleLe)}`);
  });

  it('après une relance réussie : grisée AUSSITÔT (avant même que la liste ne soit relue)', async () => {
    await rendre();
    await clic(enveloppe(97));
    await clic(question()!.querySelector('[data-confirmer-question]'));
    // la liste simulée rend encore l'ancienne ligne (dernière relance : aucune) : l'écran sait déjà
    expect(enveloppe(97).getAttribute('data-relance-invitation')).toBe('attente');
    expect(enveloppe(97).getAttribute('aria-disabled')).toBe('true');
  });
});

describe('le même composant dans toutes les vues', () => {
  it.each([
    ['accueil Location', { gestion: true }], ['pleine page Location', { gestion: true, plein: true }],
    ['pleine page Gestion', { gestion: true, plein: true, lecture: 'gestion', ecriture: true }],
  ])('%s : les trois enveloppes', async (_nom, props) => {
    await rendre(props);
    expect([...container.querySelectorAll('[data-relance-demande]')].map((x) => x.getAttribute('data-relance-demande'))).toEqual(['96', '97', '98']);
  });
  it('bloc replié de la Gestion : ouvert, les mêmes enveloppes', async () => {
    await rendre({ gestion: true, lecture: 'gestion', ecriture: true, repliable: true });
    expect(container.querySelector('[data-relance-demande]')).toBeNull();
    await clic(container.querySelector('[data-repli-preavis]'));
    await attendre();
    expect(container.querySelectorAll('[data-relance-demande]')).toHaveLength(3);
  });
});

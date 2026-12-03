// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OngletSuivis } from './ParametresSuivis';
import { reglagesParDefaut } from '../../../../lib/suivis/reglagesSuivis';
import type { ApercuRappels } from '../../../../lib/location/rappelEntretienRepo';

/**
 * 🔴🔴 Arno (01/12/2026, 11h34, lot E3) — l'interrupteur « Envoi automatique des rappels d'entretien », DÉSACTIVÉ par défaut ; l'activer demande une
 * confirmation ; l'aperçu « Mails qui partiraient au prochain passage » ; le journal des passages. 🔴🔴 (Arno, 03/12/2026) ils vivent désormais dans
 * Paramètres Location › Suivis › Entretiens (cartes 1, 4, 5, 6, 7, 8) : rien n'a disparu. Vrai composant, route simulée : rien n'est écrit.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let dateInter: { disponible: boolean; actif: boolean; poseLe: string | null; posePar: string | null; journal: { le: string; actif: boolean; par: string }[] };
let donnees: ApercuRappels;
let alertes: import('../../../../lib/location/alerteEntretienRepo').ApercuAlertes;
let posts: unknown[];
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  donnees = { disponible: true, interrupteur: { actif: false, poseLe: null, posePar: null }, jour: '2026-12-02', reglages: reglagesParDefaut('entretiens'),
    rappels: [{ cle: '7-1', logement: '7 rue _TEST', locataire: '_TEST Durand', a: ['durand@exemple.test'], entretiens: [{ libelle: 'Chaudière', date: '2027-01-15' }, { libelle: 'Ramonage', date: '2027-01-16' }] }],
    ignores: [{ cle: '8-2', logement: '8 rue _TEST', locataire: '_TEST Martin', raison: 'adresse_manquante', entretiens: ['Chaudière'], motif: 'adresse e-mail manquante' }],
    passages: [{ jour: '2026-12-01', sorte: 'interrupteur_coupe', envoyes: 0, ignores: 1, le: '01/12/2026 09:05', detail: {} }] };
  posts = [];
  alertes = { disponible: true, interrupteur: { actif: false, poseLe: null, posePar: null }, jour: '2026-12-02', destinataire: 'gestion@criterimmo.fr', cadence: 15,
    alertes: [{ lotId: 9, logement: '9 rue _TEST', rang: 2, echeances: [{ libelle: 'Chaudière', date: '2026-11-01', joursRetard: 31, rang: 2 }],
      locataires: [{ nom: '_TEST Petit', telephones: ['06 12 34 56 78'], emails: ['petit@exemple.test'] }, { nom: '_TEST Roux', telephones: [], emails: [] }] }],
    passages: [{ jour: '2026-12-01', sorte: 'passage', envoyes: 1, le: '01/12/2026 09:10' }] };
  dateInter = { disponible: true, actif: true, poseLe: null, posePar: null, journal: [] };
  const reglages = reglagesParDefaut('entretiens');
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    // 🔴 (03/12/2026) la carte « Modèles de mail du suivi »
    if (init?.method !== 'POST' && String(u).includes('modelesSuivi=')) return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { disponible: true, cas: '_TEST Durand — 7 rue _TEST',
      champs: [{ cle: 'adresse_bien', libelle: 'Adresse du bien' }], menu: ['rappel'],
      modeles: [{ cle: 'rappel', nom: 'Rappel d’entretien', reserve: 'rappel', libelleReserve: 'Rappels — date non dépassée', origine: 'systeme', pour: 'locataire', modifie: false,
        badges: ['Premier mail', 'Relance', 'Envoi manuel'], gabarit: { objet: 'Entretien à prévoir — {adresse_bien}', corps: 'Bonjour {adresse_bien}' }, apercu: { objet: 'Entretien à prévoir — 7 rue _TEST', texte: 'Bonjour 7 rue _TEST' }, versions: [] }] } }) } as unknown as Response;
    // 🔴 (03/12/2026) les réglages du suivi (Paramètres › Suivis)
    if (init?.method !== 'POST' && String(u).includes('reglagesSuivi=')) return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { disponible: true, reglages, defauts: reglages,
      menu: [{ cle: 'rappel', libelle: 'Rappel d’entretien' }], relancables: [], relances: { disponible: true, actives: false, jour: '2026-12-02', relances: [], arrets: [], ignores: [] }, envois: [], journal: [] } }) } as unknown as Response;
    // 🔴 (Arno, 01/12/2026, 18h04) « Alertes internes : date d'entretien à renseigner »
    if (init?.method !== 'POST' && String(u).includes('alertesDateEntretien=')) return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: dateInter }) } as unknown as Response;
    if (init?.method === 'POST' && String(init.body).includes('interrupteur-date-a-renseigner')) { posts.push(JSON.parse(String(init.body)));
      dateInter = { ...dateInter, actif: false, poseLe: '01/12/2026 18:30', posePar: 'a.jorel@sansvisavis.com', journal: [{ le: '01/12/2026 18:30', actif: false, par: 'a.jorel@sansvisavis.com' }] };
      return { ok: true, status: 200, json: async () => ({ etat: 'ok' }) } as unknown as Response; }
    if (init?.method !== 'POST' && String(u).includes('alertesEntretien=')) return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: alertes }) } as unknown as Response;
    if (init?.method === 'POST' && String(init.body).includes('interrupteur-alertes')) { posts.push(JSON.parse(String(init.body)));
      alertes = { ...alertes, interrupteur: { actif: true, poseLe: '01/12/2026 14:30', posePar: 'a.jorel@sansvisavis.com' } };
      return { ok: true, status: 200, json: async () => ({ etat: 'ok' }) } as unknown as Response; }
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); donnees = { ...donnees, interrupteur: { actif: true, poseLe: '01/12/2026 14:00', posePar: 'a.jorel@sansvisavis.com' } };
      return { ok: true, status: 200, json: async () => ({ etat: 'ok' }) } as unknown as Response; }
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as unknown as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const monter = async () => { await act(async () => { root.render(createElement(OngletSuivis, { suivi: 'entretiens', onSuivi: () => undefined })); }); await calmer(); };

describe('🔴🔴 l’interrupteur, désactivé par défaut', () => {
  it('aucune ligne en base : « Désactivé », réglage par défaut', async () => {
    await monter();
    expect(container.querySelector('[data-rpe-interrupteur]')?.getAttribute('data-rpe-interrupteur')).toBe('coupe');
    expect((container.querySelector('[data-rpe-bascule]') as HTMLInputElement).checked).toBe(false);
    expect(container.querySelector('[data-rpe-etat]')?.textContent).toBe('Désactivé — réglage par défaut : aucun rappel automatique ne part');
  });
  it('activer demande une confirmation (les mails partent pour de bon) ; « Annuler » ne pose rien ; « Activer » pose la ligne', async () => {
    await monter();
    await act(async () => { (container.querySelector('[data-rpe-bascule]') as HTMLInputElement).click(); }); await calmer();
    expect(container.querySelector('[data-rpe-confirmer]')?.textContent).toContain('RÉELLEMENT');
    expect(posts).toEqual([]);
    await act(async () => { (container.querySelector('[data-rpe-annuler]') as HTMLButtonElement).click(); }); await calmer();
    expect(container.querySelector('[data-rpe-confirmer]')).toBeNull();
    expect(posts).toEqual([]);
    await act(async () => { (container.querySelector('[data-rpe-bascule]') as HTMLInputElement).click(); }); await calmer();
    await act(async () => { (container.querySelector('[data-rpe-valider]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([{ action: 'interrupteur', actif: true }]);
    expect(container.querySelector('[data-rpe-etat]')?.textContent).toBe('Activé — depuis le 01/12/2026 14:00 par a.jorel@sansvisavis.com');
  });
  it('sans la migration 529 : la mention, et l’interrupteur inactif', async () => {
    donnees = { ...donnees, disponible: false };
    await monter();
    expect(container.textContent).toContain('Mise à jour de la base à appliquer (migration 529)');
    expect((container.querySelector('[data-rpe-bascule]') as HTMLInputElement).disabled).toBe(true);
  });
});

describe('🔴🔴 l’aperçu et le journal', () => {
  it('« Mails qui partiraient au prochain passage » : locataire, bien, entretiens, date ; les ignorés et pourquoi ; le journal', async () => {
    await monter();
    expect(container.textContent).toContain('Mails qui partiraient au prochain passage — le 02/12/2026');
    const r = container.querySelector('[data-apercu-prevu="7-1"]')!;
    expect(r.textContent).toBe('_TEST Durand · durand@exemple.test7 rue _TESTChaudière avant le 15/01/2027 · Ramonage avant le 16/01/2027');
    expect(container.querySelector('[data-rpe-ignore="adresse_manquante"]')?.textContent).toContain('adresse e-mail manquante');
    expect(container.querySelector('[data-passage="interrupteur_coupe"]')?.textContent).toBe('01/12/2026 09:05 — Premiers envois : Interrupteur coupé : aucun envoi · 0 envoyé, 1 ignoré');
  });
  it('les Paramètres Location : 🔴 (03/12/2026) UN onglet « Suivis » en dernier, à la place de « Rappels d’entretien » et « Suivis annuels » ; les autres inchangés', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/location/ParametresLocation.tsx', 'utf8');
    expect(src).toContain("['apporteurs', 'Apporteurs'], ['commissions', 'Commissions'], ['indices', 'Indices'],");
    expect(src).toContain("['suivis', 'Suivis']] as const");
    expect(src).not.toContain("'Rappels d’entretien'");
    // 🔴 (03/12/2026) l'onglet rendu dans le contexte du pied (« Enregistrer » à côté d'« Annuler »)
    expect(src).toContain("onglet === 'suivis' ? <PiedSuivisCtx.Provider value={setPiedSuivis}><OngletSuivis suivi={suivi}");
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 14h07, lot F1) « Alertes au service gestion »', () => {
  it('un interrupteur À PART, désactivé par défaut ; l’activer demande une confirmation ; il ne touche pas celui des rappels', async () => {
    await monter();
    expect(container.querySelector('[data-rpa-interrupteur]')?.getAttribute('data-rpa-interrupteur')).toBe('coupe');
    expect(container.querySelector('[data-rpa-etat]')?.textContent).toBe('Désactivé — réglage par défaut : aucune alerte ne part');
    await act(async () => { (container.querySelector('[data-rpa-bascule]') as HTMLInputElement).click(); }); await calmer();
    expect(container.querySelector('[data-rpa-confirmer]')?.textContent).toContain('gestion@criterimmo.fr');
    expect(container.querySelector('[data-rpe-confirmer]')).toBeNull();
    await act(async () => { (container.querySelector('[data-rpa-valider]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([{ action: 'interrupteur-alertes', actif: true }]);
    expect(container.querySelector('[data-rpa-etat]')?.textContent).toBe('Activé — depuis le 01/12/2026 14:30 par a.jorel@sansvisavis.com');
    expect(container.querySelector('[data-rpe-interrupteur]')?.getAttribute('data-rpe-interrupteur')).toBe('coupe');
  });
  it('« Alertes qui partiraient au prochain passage » : bien, rang, retard, locataires et téléphones ; le journal', async () => {
    await monter();
    expect(container.querySelector('[data-rpa-alerte="9"]')?.textContent).toBe('9 rue _TEST · relance n°2Chaudière : date limite le 01/11/2026, 31 jours de retard_TEST Petit (06 12 34 56 78) · _TEST Roux (aucun téléphone)');
    expect(container.querySelector('[data-rpa-passage="passage"]')?.textContent).toBe('01/12/2026 09:10 — Passage · 1 alerte');
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 18h04, point 3) « Alertes internes : date d’entretien à renseigner »', () => {
  it('ACTIVÉ par défaut (aucune ligne) ; le couper demande une confirmation, pose la ligne, et le journal le montre', async () => {
    await monter();
    const sec = container.querySelector('[data-rpd-section]') as HTMLElement;
    expect(sec.querySelector('[data-rpd-interrupteur]')?.getAttribute('data-rpd-interrupteur')).toBe('actif');
    expect(sec.querySelector('[data-rpd-etat]')?.textContent).toBe('Activé — réglage par défaut : activé (envoi interne à l’équipe uniquement)');
    expect(sec.querySelector('[data-rpd-journal-vide]')).not.toBeNull();
    await act(async () => { (sec.querySelector('[data-rpd-bascule]') as HTMLInputElement).click(); });
    expect(sec.querySelector('[data-rpd-confirmer]')?.getAttribute('data-rpd-confirmer')).toBe('desactiver');
    expect(posts).toEqual([]);
    await act(async () => { (sec.querySelector('[data-rpd-valider]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([{ action: 'interrupteur-date-a-renseigner', actif: false }]);
    expect(container.querySelector('[data-rpd-interrupteur]')?.getAttribute('data-rpd-interrupteur')).toBe('coupe');
    expect(container.querySelector('[data-rpd-bascule="coupe"]')?.textContent).toBe('01/12/2026 18:30 — Désactivé par a.jorel@sansvisavis.com');
  });
});

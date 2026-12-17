// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createContext, createElement, useContext } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { SuiviDuBien } from '../../../../lib/gestion/suivisDuBien';
import type { ModuleSuivi } from '../../../../lib/suivis/modulesSuivis';

/**
 * 🔴🔴 Arno (17/12/2026) — « Ligne de suivi dépliée : la MÊME boîte mail que dans le module (même composant, mêmes données, AUCUNE copie en base) […]
 * et possibilité de répondre / écrire comme depuis le module (mêmes destinataires par défaut, même clé par geste, même reprise automatique). »
 * Ce qui est éprouvé ici : la ligne lit les lignes du MODULE par la route de ses écrans Gestion, garde celles de CE bien, et monte pour chacune LE code de
 * la ligne du module (`useMailDeLaLigne` pour le 20 %, `useMailEntretien` pour les autres) — doublé ici pour voir ce qu'il reçoit ; un dossier que le module
 * ne montre plus reste lisible. Le code des modules a ses propres épreuves. `fetch` doublé : aucune base.
 */
const appelsEntretien: unknown[][] = [];
const appelsVingt: { l: unknown; ouvertInitial: unknown; contexte: unknown }[] = [];
const GestesLigne = createContext<Record<string, unknown>>({ onFiche: () => {} });
const PlafondCtx = createContext<unknown>(null);
const echangesLecture: unknown[] = [];
vi.mock('../location/VingtPourcent', () => ({
  CSS_VINGT_POURCENT: '.vgp-module{}',
  GestesLigne,
  useMailDeLaLigne: (l: { sortieId: number }, ouvertInitial: boolean) => {
    const contexte = useContext(GestesLigne);
    appelsVingt.push({ l, ouvertInitial, contexte });
    return { bouton: createElement('button', { 'data-bouton-module': `vingt-${l.sortieId}` }, 'Envoyer un mail'),
      suite: (deplie: boolean) => createElement('div', { 'data-suite-module': `vingt-${l.sortieId}`, 'data-deplie': String(deplie) }) };
  },
}));
vi.mock('../location/MailEntretien', () => ({
  PlafondCtx,
  useMailEntretien: (...a: unknown[]) => {
    appelsEntretien.push([...a, useContext(PlafondCtx)]);
    const l = a[0] as { cle: string };
    return { bouton: createElement('button', { 'data-bouton-module': l.cle }, 'Envoyer un mail'), echanges: createElement('div', { 'data-echanges-module': l.cle }),
      module: createElement('div', { 'data-composeur-module': l.cle }) };
  },
}));
vi.mock('../location/EchangesVingt', () => ({
  libelleModeleVingt: () => 'Message libre',
  EchangesLigne: (p: { l: unknown; onRepondre?: unknown }) => { echangesLecture.push(p); return createElement('div', { 'data-echanges-lecture': '', 'data-repondre': String(p.onRepondre !== undefined) }); },
}));
vi.mock('../location/Entretiens', () => ({ CSS_ENTRETIENS: '.ent-module{}' }));
vi.mock('../location/BlocTaxeFonciere', () => ({ CSS_TAXE_FONCIERE: '.tf-module{}' }));
vi.mock('../location/commun', () => ({ CSS_LOCATION_ECRANS: '.loc-module{}' }));
const { BoiteDuSuivi, MENTION_DOSSIER_FAIT, MENTION_DOSSIER_HORS_MODULE, parametreDeLecture } = await import('./BoiteDuSuivi');

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  appelsEntretien.length = 0; appelsVingt.length = 0; echangesLecture.length = 0; });
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); });

const echanges = (nombre: number, dernierLe: string) => ({ fils: [1], nombre, dernierLe });
const dossier = (cle: string, intitule: string) => ({ cle, intitule, mails: [{ le: '2026-12-01T09:00', a: ['x@exemple.test'], copies: 0, modele: null, lien: null, messageId: 1, filId: 1 }],
  echanges: echanges(2, '2026-12-01T09:00') });
const suivi = (module: ModuleSuivi, dossiers: ReturnType<typeof dossier>[]): SuiviDuBien & { module: ModuleSuivi } =>
  ({ module, titre: `Suivi ${module}`, mails: 2, dernierLe: '2026-12-01T09:00', dossiers });
const MAIL = { contexte: { adresseGestion: 'gestion@criterimmo.fr' } } as never;
const rendre = async (s: SuiviDuBien & { module: ModuleSuivi }, corps: unknown, mail: unknown = MAIL, onRelire = vi.fn()) => {
  global.fetch = vi.fn(async () => ({ status: 200, json: async () => corps }) as unknown as Response) as unknown as typeof fetch;
  await act(async () => { root.render(createElement(BoiteDuSuivi, { lotId: 77, s, mail: mail as never, onRelire })); });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
  return onRelire;
};

describe('🔴 la boîte d’une ligne « Suivi … » : les MÊMES données que le module', () => {
  it('chaque module est lu par la route de ses écrans Gestion, avec SON paramètre de lecture', () => {
    expect((['vingt_pourcent', 'entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere'] as ModuleSuivi[]).map(parametreDeLecture))
      .toEqual(['vingtPourcent', 'suiviEntretiens', 'suiviAssuranceLocataire', 'suiviAssurancePno', 'suiviTaxeFonciere']);
  });

  it('Assurance locataire : la route du module, puis LE code de sa ligne (`useMailEntretien`) pour chaque dossier du bien — sa ligne du module, le droit d’écrire, sa configuration, toutes ses lignes, son plafond', async () => {
    const lignes = [{ cle: '77-6', lotId: 77 }, { cle: '77-5', lotId: 77 }, { cle: '90-1', lotId: 90 }];
    await rendre(suivi('assurance_locataire', [dossier('77-6', 'Albert _TEST (locataire)'), dossier('77-5', 'Zoé _TEST (locataire)')]),
      { etat: 'ok', data: { aujourdhui: '2026-12-17', lignes, plafond: { plafondMails: 3, plafondJours: 30 } } });
    expect(String((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0])).toBe('/api/admin/gestion/preavis?suiviAssuranceLocataire=1');
    expect(appelsEntretien.map((a) => (a[0] as { cle: string }).cle)).toEqual(['77-6', '77-5']);
    const [l, aujourdhui, mail, ouvertInitial, , rang, modele, proprio, cfg, toutes, plafond] = appelsEntretien[0];
    expect([aujourdhui, mail, ouvertInitial, rang, modele, proprio]).toEqual(['2026-12-17', MAIL, false, null, null, null]);
    expect(l).toBe(lignes[0]);
    expect((cfg as { cle: string }).cle).toBe('assurance_locataire');
    expect(toutes).toBe(lignes);
    expect(plafond).toEqual({ plafondMails: 3, plafondJours: 30 });
    // ce que le code du module rend : le bouton « Envoyer un mail », les « Échanges », le module d'écriture — sous l'intitulé du dossier
    const d = container.querySelector('[data-suivi-dossier="77-6"]')!;
    expect(d.querySelector('[data-suivi-dossier-intitule]')!.textContent).toBe('Albert _TEST (locataire)');
    expect(d.querySelector('[data-bouton-module="77-6"]')).not.toBeNull();
    expect(d.querySelector('[data-echanges-module="77-6"]')).not.toBeNull();
    expect(d.querySelector('[data-composeur-module="77-6"]')).not.toBeNull();
    expect(d.textContent).toContain('Échanges (2)');
    // les règles des écrans de suivi, là où leur code est monté
    const css = container.querySelector('[data-suivi-boite] style')!.textContent!;
    for (const x of ['.loc-module{}', '.vgp-module{}', '.ent-module{}', '.tf-module{}']) expect(css).toContain(x);
    expect(container.querySelector('[data-suivi-boite]')!.classList.contains('ent')).toBe(true);
  });

  it('Taxe foncière, PNO : la ligne du module EST le bien (clé « bien-p<propriétaire> »)', async () => {
    await rendre(suivi('taxe_fonciere', [dossier('77', 'Propriétaire : Paule _TEST')]),
      { etat: 'ok', data: { aujourdhui: '2026-12-17', lignes: [{ cle: '90-p1', lotId: 90 }, { cle: '77-p40', lotId: 77 }] } });
    expect(String((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0])).toBe('/api/admin/gestion/preavis?suiviTaxeFonciere=1');
    expect(appelsEntretien.map((a) => (a[0] as { cle: string }).cle)).toEqual(['77-p40']);
    expect((appelsEntretien[0][8] as { cle: string }).cle).toBe('taxe_fonciere');
  });

  it('20 % : LE code de la ligne du module (`useMailDeLaLigne`), sous ses gestes (le droit d’écrire, la relecture) ; une restitution faite : en lecture, comme dans le module', async () => {
    const relire = await rendre(suivi('vingt_pourcent', [dossier('900', 'Albert _TEST — sortie le 15/10/2026'), dossier('901', 'Zoé _TEST — sortie le 01/09/2026')]),
      { etat: 'ok', data: { aujourdhui: '2026-12-17', lignes: [{ sortieId: 900, lotId: 77 }, { sortieId: 950, lotId: 90 }], manquantes: [],
        faites: [{ sortieId: 901, mails: [], echanges: echanges(3, '2026-09-10T10:00') }] } });
    expect(String((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0])).toBe('/api/admin/gestion/preavis?vingtPourcent=1');
    expect(appelsVingt.map((a) => [(a.l as { sortieId: number }).sortieId, a.ouvertInitial])).toEqual([[900, false]]);
    const ctx = appelsVingt[0].contexte as { mail: unknown; onRelire: () => void };
    expect(ctx.mail).toBe(MAIL);
    expect(container.querySelector('[data-suivi-dossier="900"] [data-suite-module="vingt-900"]')!.getAttribute('data-deplie')).toBe('true');
    expect(container.querySelector('[data-suivi-dossier="900"] [data-bouton-module="vingt-900"]')).not.toBeNull();
    // la restitution faite : ses échanges en lecture (aucun « Répondre »), dits
    const faite = container.querySelector('[data-suivi-dossier="901"]')!;
    expect(faite.querySelector('[data-suivi-dossier-mention]')!.textContent).toBe(MENTION_DOSSIER_FAIT);
    expect(faite.querySelector('[data-echanges-lecture]')!.getAttribute('data-repondre')).toBe('false');
    // un geste du module (un mail lu…) relit le module ET la ligne « Suivi … »
    await act(async () => { ctx.onRelire(); await Promise.resolve(); });
    expect(relire).toHaveBeenCalledTimes(1);
    expect((global.fetch as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2);
  });

  it('un dossier que le module ne montre plus : sa conversation reste lisible ici (les données de la ligne « Suivi … »), dit pourquoi', async () => {
    await rendre(suivi('entretiens', [dossier('77-5', 'Zoé _TEST (locataire)')]), { etat: 'ok', data: { aujourdhui: '2026-12-17', lignes: [] } });
    const d = container.querySelector('[data-suivi-dossier="77-5"]')!;
    expect(d.hasAttribute('data-suivi-dossier-lecture')).toBe(true);
    expect(d.querySelector('[data-suivi-dossier-mention]')!.textContent).toBe(MENTION_DOSSIER_HORS_MODULE);
    expect((echangesLecture[0] as { l: { echanges: { nombre: number } } }).l.echanges.nombre).toBe(2);
    expect(appelsEntretien).toEqual([]);
  });

  it('le module illisible : dit, et les conversations restent lisibles', async () => {
    global.fetch = vi.fn(async () => ({ status: 503, json: async () => ({ etat: 'erreur', message: 'Lecture impossible : la base n’a pas répondu.' }) }) as unknown as Response) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(BoiteDuSuivi, { lotId: 77, s: suivi('assurance_pno', [dossier('77', 'Propriétaire : Paule _TEST')]), mail: null, onRelire: () => {} })); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(container.querySelector('[data-suivi-boite-erreur]')!.textContent).toBe('Lecture impossible : la base n’a pas répondu.');
    expect(container.querySelector('[data-suivi-dossier="77"] [data-echanges-lecture]')).not.toBeNull();
  });

  it('sans droit d’envoi (`mail` null) : le code du module le reçoit tel quel (il grise « Envoyer un mail » et le dit, comme dans le module)', async () => {
    await rendre(suivi('assurance_locataire', [dossier('77-6', 'Albert _TEST (locataire)')]), { etat: 'ok', data: { aujourdhui: '2026-12-17', lignes: [{ cle: '77-6', lotId: 77 }] } }, null);
    expect(appelsEntretien[0][2]).toBeNull();
  });
});

// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MOT_ECART_AGO } from '../../../../lib/location/complement/ecartAgo';
import type { SuiviDuBien } from '../../../../lib/gestion/suivisDuBien';

/**
 * 🔴🔴 Arno (17/12/2026) — « les catégories s'accumulent… ça devient un bloc énorme qui commence à devenir illisible ». Le bloc « Suivis et historiques »
 * de la fiche du bien : replié à l'ouverture ; déplié, une ligne « Suivi <module> » par suivi utilisé (nombre de mails, du plus récent au plus ancien),
 * « Suivi Complément propriétaire » (l'ancienne bande, déplacée), puis les tâches, la gestion du bien, les modifications de la fiche, puis (décision d'Arno
 * du 17/12/2026, « tous les blocs/catégories en dessous de Non affectés ») les envois de la Location, les annexes, les tiers ajoutés par une tâche. Ces
 * bandes et celle du Complément sont doublées (chacune a ses propres épreuves) : ici, leur PLACE et leur ORDRE. `fetch` doublé : aucune base.
 */
const rendus: string[] = [];
vi.mock('./HistoriqueTaches', () => ({ HistoriqueTaches: ({ lotId }: { lotId: number }) => { rendus.push(`taches:${lotId}`); return createElement('div', { 'data-double': 'taches' }); } }));
vi.mock('./StatutDuBien', () => ({ HistoriqueStatut: ({ lotId }: { lotId: number }) => { rendus.push(`statut:${lotId}`); return createElement('div', { 'data-double': 'statut' }); } }));
vi.mock('./EditionEncart', () => ({ HistoriqueEncart: ({ lotId }: { lotId: number }) => { rendus.push(`encart:${lotId}`); return createElement('div', { 'data-double': 'encart' }); } }));
// 🔴🔴 (décision d'Arno du 17/12/2026) les trois bandes qui restaient sous le bloc : dedans, après les trois historiques, dans leur ordre d'avant
vi.mock('./HistoriqueEnvoisLocation', () => ({ HistoriqueEnvoisLocation: ({ lotId }: { lotId: number }) => { rendus.push(`envois:${lotId}`); return createElement('div', { 'data-double': 'envois' }); } }));
vi.mock('./AnnexesDuBien', () => ({ HistoriqueAnnexes: ({ lotId }: { lotId: number }) => { rendus.push(`annexes:${lotId}`); return createElement('div', { 'data-double': 'annexes' }); } }));
vi.mock('./TiersDuBien', () => ({ BandeTiersDuBien: ({ lotId }: { lotId: number }) => { rendus.push(`tiers:${lotId}`); return createElement('div', { 'data-double': 'tiers' }); } }));
const boites: Array<{ lotId: number; module: string; mail: unknown; onRelire: () => void }> = [];
vi.mock('./BoiteDuSuivi', () => ({ BoiteDuSuivi: ({ lotId, s, mail, onRelire }: { lotId: number; s: { module: string; dossiers: { cle: string; intitule: string }[] }; mail: unknown; onRelire: () => void }) => {
  boites.push({ lotId, module: s.module, mail, onRelire });
  return createElement('div', { 'data-double': `boite-${s.module}` }, s.dossiers.map((d) => createElement('p', { key: d.cle, 'data-dossier-double': d.cle }, d.intitule)));
} }));
const surModifie: Array<() => void> = [];
vi.mock('./HistoriqueComplements', () => ({
  CSS_HISTORIQUE_COMPLEMENTS: '.hdc-capsule-ecart{}',
  HistoriqueComplements: ({ lotId, titre, onModifie }: { lotId: number; titre: string; onModifie?: () => void }) => {
    rendus.push(`complement:${lotId}`); if (onModifie) surModifie.push(onModifie);
    return createElement('section', { 'data-double': 'complement', 'data-titre': titre });
  },
}));
const { SuivisEtHistoriques } = await import('./SuivisEtHistoriques');

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); rendus.length = 0; surModifie.length = 0; boites.length = 0; });
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); });

const D = (cle: string, intitule: string, nombre: number, dernierLe: string) => ({ cle, intitule, mails: [], echanges: { fils: [1], nombre, dernierLe } });
const SUIVIS: SuiviDuBien[] = [
  { module: 'assurance_locataire', titre: 'Suivi Assurance locataire', mails: 6, dernierLe: '2026-12-16T10:00',
    dossiers: [D('77-6', 'Albert _TEST (locataire)', 4, '2026-12-16T10:00'), D('77-5', 'Zoé _TEST (locataire)', 2, '2026-11-02T09:00')] },
  { module: 'complement', titre: 'Suivi Complément propriétaire', mails: 3, dernierLe: '2026-12-12T09:00', dossiers: [], ecartsEnAttente: 2 },
  { module: 'taxe_fonciere', titre: 'Suivi Taxe foncière', mails: 2, dernierLe: '2026-10-03T14:00', dossiers: [D('77', 'Propriétaire : Marie _TEST', 2, '2026-10-03T14:00')] },
];
const rendre = async (corps: unknown, props: Record<string, unknown> = {}) => {
  global.fetch = vi.fn(async () => ({ json: async () => corps }) as unknown as Response) as unknown as typeof fetch;
  await act(async () => { root.render(createElement(SuivisEtHistoriques, { lotId: 77, ...props })); });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
};
const bloc = () => container.querySelector('[data-suivis-historiques]')!;
const ouvrir = () => act(() => (bloc().querySelector('[data-suivis-historiques-replier]') as HTMLButtonElement).click());

describe('🔴 « Suivis et historiques » : une ligne repliable, REPLIÉE à l’ouverture de la fiche', () => {
  it('lue par le bien ; repliée : son seul titre, rien de monté dedans (ni suivi, ni historique)', async () => {
    await rendre({ etat: 'ok', suivis: SUIVIS });
    expect(String((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0])).toBe('/api/admin/gestion/historique/suivis?lot=77');
    const b = bloc().querySelector('[data-suivis-historiques-replier]')!;
    expect(b.getAttribute('aria-expanded')).toBe('false');
    expect(b.textContent).toContain('Suivis et historiques');
    expect(bloc().querySelector('[data-suivis-contenu]')).toBeNull();
    expect(rendus).toEqual([]);
  });

  it('🔴 (Arno, 17/12/2026) « détacher de quelques pixels la ligne Suivis et historiques du bloc des lignes au-dessus » : 12 px au-dessus du SEUL bloc', async () => {
    const { CSS_SUIVIS_ET_HISTORIQUES } = await import('./SuivisEtHistoriques');
    // deux classes : la règle l'emporte sur `.hdb-groupe{margin:0}` (une classe) — et ne vise que le bloc
    expect(CSS_SUIVIS_ET_HISTORIQUES.replace(/\s+/g, '')).toContain('.hdb-groupe.sdh{margin-top:12px}');
    await rendre({ etat: 'ok', suivis: SUIVIS });
    expect(bloc().classList.contains('hdb-groupe') && bloc().classList.contains('sdh')).toBe(true);
    ouvrir();
    // ses lignes « Suivi … » n'ont pas la classe du bloc : elles ne bougent pas
    for (const l of bloc().querySelectorAll('[data-suivi-module]')) expect(l.classList.contains('sdh')).toBe(false);
  });

  it('🔴 l’alerte du Complément (date d’AGO modifiée qui attend sa décision) reste VISIBLE bloc replié — comme sur l’ancienne bande ; dépliée, elle est sur la ligne du Complément', async () => {
    await rendre({ etat: 'ok', suivis: SUIVIS });
    const capsule = bloc().querySelector('[data-suivis-ecarts-attente]')!;
    expect(capsule.textContent).toBe(`${MOT_ECART_AGO} · 2`);
    ouvrir();
    expect(bloc().querySelector('[data-suivis-ecarts-attente]')).toBeNull();
  });

  it('dépliée : les suivis utilisés, dans l’ordre reçu (du plus récemment actif au plus ancien), avec leur nombre de mails ; le Complément = sa bande, titrée « Suivi Complément propriétaire » ; PUIS les tâches, la gestion du bien, les modifications de la fiche', async () => {
    await rendre({ etat: 'ok', suivis: SUIVIS });
    ouvrir();
    const enfants = [...bloc().querySelector('[data-suivis-contenu]')!.children].map((e) => e.getAttribute('data-suivi-module') ?? e.getAttribute('data-double'));
    expect(enfants).toEqual(['assurance_locataire', 'complement', 'taxe_fonciere', 'taches', 'statut', 'encart', 'envois', 'annexes', 'tiers']);
    const al = bloc().querySelector('[data-suivi-module="assurance_locataire"]')!;
    expect(al.querySelector('[data-suivi-replier]')!.textContent).toBe('▶Suivi Assurance locataire6');
    expect(al.querySelector('[data-suivi-replier]')!.getAttribute('aria-expanded')).toBe('false');
    expect(bloc().querySelector('[data-double="complement"]')!.getAttribute('data-titre')).toBe('Suivi Complément propriétaire');
    expect(rendus).toEqual(['complement:77', 'taches:77', 'statut:77', 'encart:77', 'envois:77', 'annexes:77', 'tiers:77']);
  });

  it('une ligne de suivi dépliée : LA boîte mail du module pour ce bien (`BoiteDuSuivi`), ses dossiers dans l’ordre reçu ; sans droit d’envoi : `mail` nul', async () => {
    await rendre({ etat: 'ok', suivis: SUIVIS });
    ouvrir();
    expect(boites).toEqual([]);
    act(() => (bloc().querySelector('[data-suivi-replier="assurance_locataire"]') as HTMLButtonElement).click());
    expect(boites.map((b) => [b.lotId, b.module, b.mail])).toEqual([[77, 'assurance_locataire', null]]);
    const d = [...bloc().querySelectorAll('[data-suivi-module="assurance_locataire"] [data-dossier-double]')];
    expect(d.map((x) => x.textContent)).toEqual(['Albert _TEST (locataire)', 'Zoé _TEST (locataire)']);
  });

  it('avec le droit d’envoi de la fiche : le MÊME calcul que les écrans de suivi (`mailVingtDuContexte`) ; un geste de mail est dit par la fiche et relit le bloc', async () => {
    const redaction = { schemaPret: true, peutEnvoyer: true, adresseGestion: 'gestion@criterimmo.fr', signature: '' };
    const onGesteMail = vi.fn();
    await rendre({ etat: 'ok', suivis: SUIVIS }, { redaction, onGesteMail });
    ouvrir();
    act(() => (bloc().querySelector('[data-suivi-replier="taxe_fonciere"]') as HTMLButtonElement).click());
    const m = boites[0].mail as { contexte: unknown; onGeste: (x: string, o?: unknown) => void };
    expect(m.contexte).toBe(redaction);
    await act(async () => { m.onGeste('Message envoyé.', { rechargerTout: true }); await Promise.resolve(); });
    expect(onGesteMail).toHaveBeenCalledWith('Message envoyé.', { rechargerTout: true });
    expect((global.fetch as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2);
    // le compte sans droit d'envoi (ou base pas à jour) : rien d'écrivable, comme dans le module
    act(() => root.unmount()); root = createRoot(container); boites.length = 0;
    await rendre({ etat: 'ok', suivis: SUIVIS }, { redaction: { ...redaction, peutEnvoyer: false } });
    ouvrir();
    act(() => (bloc().querySelector('[data-suivi-replier="taxe_fonciere"]') as HTMLButtonElement).click());
    expect(boites[0].mail).toBeNull();
  });

  it('une décision prise dans la ligne du Complément relit le bloc (son alerte repliée suit)', async () => {
    await rendre({ etat: 'ok', suivis: SUIVIS });
    ouvrir();
    expect(surModifie.length).toBeGreaterThan(0);
    await act(async () => { surModifie[surModifie.length - 1](); await Promise.resolve(); });
    expect((global.fetch as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2);
  });

  it('aucun suivi utilisé : aucune ligne « Suivi … » ; les trois historiques restent là, dépliés', async () => {
    await rendre({ etat: 'ok', suivis: [] });
    ouvrir();
    expect(bloc().querySelector('[data-suivi-module]')).toBeNull();
    expect(rendus).toEqual(['taches:77', 'statut:77', 'encart:77', 'envois:77', 'annexes:77', 'tiers:77']);
  });

  it('la lecture en échec : dit, sans rien cacher des historiques', async () => {
    await rendre({ etat: 'erreur' });
    ouvrir();
    expect(bloc().querySelector('[data-suivis-erreur]')?.textContent).toContain('n’ont pas pu être lus');
    expect(rendus).toEqual(['taches:77', 'statut:77', 'encart:77', 'envois:77', 'annexes:77', 'tiers:77']);
  });
});

describe('🔴 la place du bloc dans la fiche du bien, et RIEN DE RETIRÉ', () => {
  const histo = readFileSync('app/(admin)/admin/(protected)/gestion/HistoriqueDuBien.tsx', 'utf8');
  const bloc = readFileSync('app/(admin)/admin/(protected)/gestion/SuivisEtHistoriques.tsx', 'utf8');
  it('juste sous les bandes (« Non affectés » en dernier) ; 🔴🔴 (décision d’Arno, 17/12/2026) PLUS AUCUNE bande sous le bloc, hors de lui', () => {
    const i = (s: string) => histo.indexOf(s);
    expect(i('BANDES_SOUS_LES_ENCARTS.map')).toBeGreaterThan(0);
    expect(i('<SuivisEtHistoriques lotId={lotId} redaction={redaction} onGesteMail={onGesteMail} />')).toBeGreaterThan(i('BANDES_SOUS_LES_ENCARTS.map'));
    // la fiche d'un BIEN ne rend plus aucune bande d'historique elle-même : toutes sont dans le bloc
    for (const c of ['<HistoriqueEnvoisLocation lotId', '<HistoriqueAnnexes', '<BandeTiersDuBien', '<HistoriqueTaches', '<HistoriqueComplements', '<HistoriqueStatut',
      '<HistoriqueEncart']) expect(histo).not.toContain(c);
    // la fiche d'un LOCATAIRE ou d'un PROPRIÉTAIRE garde ses mails Location, à leur place (rien n'y change)
    expect(histo).toContain('<HistoriqueEnvoisLocation locataire={personne.cle} />');
    expect(histo).toContain('<HistoriqueEnvoisLocation proprietaire={personne.cle} />');
  });
  it('chaque bande d’avant est rendue UNE fois, dans le bloc, dans l’ordre : tâches, gestion du bien, modifications de la fiche, puis envois de la Location, annexes, tiers', () => {
    const ordre = ['<HistoriqueTaches ', '<HistoriqueStatut ', '<HistoriqueEncart ', '<HistoriqueEnvoisLocation ', '<HistoriqueAnnexes ', '<BandeTiersDuBien '];
    for (const c of [...ordre, '<HistoriqueComplements ']) expect(bloc.split(c).length - 1).toBe(1);
    const places = ordre.map((c) => bloc.indexOf(c));
    expect([...places].sort((a, b) => a - b)).toEqual(places);
    // les lignes « Suivi … » d'abord : la boucle des suivis précède les historiques
    expect(bloc.indexOf('(suivis ?? []).map')).toBeLessThan(places[0]);
  });
});

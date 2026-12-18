import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 Arno (17/12/2026, migration 576) — « Vu », élément par élément : « « Vu » est enregistré par élément et par version (qui a vu, quand),
 * journalisé, sans rien supprimer de l'historique. » Seul le créateur de l'événement est entendu ; un élément hors de sa frise, retiré, ou une version
 * qui n'est pas celle d'un collègue : refusé, rien d'écrit. On vérifie le COMPORTEMENT (paramètres liés, écritures), jamais la forme d'une requête. ══
 */
const { requetes, reponses, vus } = vi.hoisted(() => ({ requetes: [] as { sql: string; p: unknown[] }[], reponses: [] as unknown[][], vus: { oui: true } }));
vi.mock('server-only', () => ({}));
vi.mock('../db/client', () => {
  const q = (sql: string, p: unknown[] = []) => { requetes.push({ sql: sql.replace(/\s+/g, ' '), p }); return Promise.resolve({ rows: reponses.shift() ?? [] }); };
  return { query: q, withTransaction: (f: (x: typeof q) => unknown) => f(q) };
});
vi.mock('./schema', () => ({ nouveautesColleguesDisponibles: async () => true, vusParElementDisponibles: async () => vus.oui }));

import { ACTION_JOURNAL_VU, marquerVu, nouveautesDeLaFrise, resumesNouveautes } from './nouveautesColleguesRepo';
import {
  derniereActionTiers, descriptionVu, enAlerte, MESSAGE_ALERTE_COLLABORATEUR, nombreDElementsTiers, plusTard, remonterLesAlertes, seuilDeLElement,
  type NouveautesFrise, type ResumeNouveautes,
} from './nouveautesCollegues';

const CREATEUR = { id: 11, libelle: 'essai.createur@exemple.test' };
const ecritures = () => requetes.filter((r) => /^\s*INSERT /.test(r.sql));
beforeEach(() => { requetes.length = 0; reponses.length = 0; vus.oui = true; });

describe('🔴🔴 « Vu » : enregistré par élément et par version, journalisé, par le créateur seul', () => {
  it('le créateur, sur l’AJOUT d’une note par une collègue : une ligne « Vu » (élément, événement, version, son instant, qui) et une ligne de journal', async () => {
    reponses.push([{ createur: '11' }], [{ cree_par: '12', cree_le: '2026-12-17T21:00:00.000Z' }], [{ id: '1' }], [], [{ jusqua: '2026-12-17T21:00:00.000Z' }]);
    expect(await marquerVu(53, 566, 'ajout', CREATEUR)).toEqual({ etat: 'ok', etapeId: 566, version: 'ajout', jusqua: '2026-12-17T21:00:00.000Z' });
    const [vu, journal] = ecritures();
    expect(vu.sql).toContain('INSERT INTO gestion_etape_vu');
    expect(vu.p).toEqual([53, 566, 'ajout', '2026-12-17T21:00:00.000Z', 11, 'essai.createur@exemple.test']);
    expect(journal.sql).toContain('INSERT INTO gestion_journal');
    expect(journal.p.slice(0, 3)).toEqual([53, ACTION_JOURNAL_VU, '566:ajout']);
    expect(journal.p.slice(4)).toEqual([11, 'essai.createur@exemple.test']);
    // l'élément est cherché dans la frise de CET événement (la sienne, ou une référence suivie), vivant
    expect(requetes[1].p).toEqual([53, 566]);
    expect(requetes[1].sql).toContain("m.statut = 'vif'");
  });

  it('une MODIFICATION d’un collègue : sa version « m<n°> », son instant relu en base (jamais celui du navigateur) ; le créateur exclu de la recherche', async () => {
    reponses.push([{ createur: '11' }], [{ cree_par: '11', cree_le: '2026-12-10T08:00:00.000Z' }], [{ le: '2026-12-17T22:15:00.000Z' }], [{ id: '2' }], [], [{ jusqua: '2026-12-17T22:15:00.000Z' }]);
    const r = await marquerVu(53, 567, 'm42', CREATEUR);
    expect(r).toEqual({ etat: 'ok', etapeId: 567, version: 'm42', jusqua: '2026-12-17T22:15:00.000Z' });
    expect(requetes[2].p).toEqual([42, 567, 11]);
    expect(ecritures()[0].p).toEqual([53, 567, 'm42', '2026-12-17T22:15:00.000Z', 11, 'essai.createur@exemple.test']);
  });

  it('une version déjà vue : rien de plus n’est écrit (ni « Vu » en double, ni journal), et ce n’est pas un refus', async () => {
    reponses.push([{ createur: '11' }], [{ cree_par: '12', cree_le: '2026-12-17T21:00:00.000Z' }], [], [{ jusqua: '2026-12-17T21:00:00.000Z' }]);
    expect((await marquerVu(53, 566, 'ajout', CREATEUR)).etat).toBe('ok');
    expect(ecritures().map((x) => x.sql.slice(0, 30))).toEqual(['INSERT INTO gestion_etape_vu (']);
    expect(ecritures()[0].sql).toContain('ON CONFLICT (etape_id, version, par) DO NOTHING');
  });

  it('REFUSÉ, sans rien écrire : un autre que le créateur ; un événement inconnu ; un élément hors de la frise ou retiré ; l’ajout du créateur lui-même ; une modification inconnue ou du créateur', async () => {
    reponses.push([{ createur: '11' }]);
    expect(await marquerVu(53, 566, 'ajout', { id: 12, libelle: 'collegue@exemple.test' })).toMatchObject({ etat: 'refus', statut: 403 });
    reponses.push([]);
    expect(await marquerVu(999, 566, 'ajout', CREATEUR)).toMatchObject({ etat: 'refus', statut: 404 });
    reponses.push([{ createur: '11' }], []);
    expect(await marquerVu(53, 566, 'ajout', CREATEUR)).toMatchObject({ etat: 'refus', statut: 404 });
    reponses.push([{ createur: '11' }], [{ cree_par: '11', cree_le: '2026-12-17T21:00:00.000Z' }]);
    expect(await marquerVu(53, 566, 'ajout', CREATEUR)).toMatchObject({ etat: 'refus', statut: 409 });
    reponses.push([{ createur: '11' }], [{ cree_par: null, cree_le: '2026-12-17T21:00:00.000Z' }]);
    expect(await marquerVu(53, 566, 'ajout', CREATEUR)).toMatchObject({ etat: 'refus', statut: 409 });
    reponses.push([{ createur: '11' }], [{ cree_par: '12', cree_le: '2026-12-17T21:00:00.000Z' }], []);
    expect(await marquerVu(53, 566, 'm7', CREATEUR)).toMatchObject({ etat: 'refus', statut: 409 });
    expect(ecritures()).toEqual([]);
  });

  it('une demande mal formée, un compte inconnu, la base sans la 576 : refusé AVANT toute lecture', async () => {
    for (const v of ['', 'Ajout', 'm0', 'm-1', 'm12a', 'mx']) expect(await marquerVu(53, 566, v, CREATEUR)).toMatchObject({ etat: 'refus', statut: 400 });
    expect(await marquerVu(0, 566, 'ajout', CREATEUR)).toMatchObject({ statut: 400 });
    expect(await marquerVu(53, 0, 'ajout', CREATEUR)).toMatchObject({ statut: 400 });
    expect(await marquerVu(53, 566, 'ajout', { id: null, libelle: 'x' } as never)).toMatchObject({ statut: 403 });
    vus.oui = false;
    expect(await marquerVu(53, 566, 'ajout', CREATEUR)).toMatchObject({ etat: 'refus', statut: 503 });
    expect(requetes).toEqual([]);
  });

  it('🔴 la 576 : deux tables en AJOUT SEUL (rien n’est jamais effacé), une version vue une fois par personne ; aucune table existante modifiée', () => {
    const sql = readFileSync('db/migrations/576_gestion_etape_vu.sql', 'utf8');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS gestion_etape_vu (');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS gestion_etape_vu_depart (');
    expect(sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS gestion_etape_vu_une_fois ON gestion_etape_vu (etape_id, version, par)');
    for (const t of ['gestion_etape_vu', 'gestion_etape_vu_depart']) {
      expect(sql).toContain(`BEFORE UPDATE OR DELETE ON ${t}\n  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser()`);
      expect(sql).toContain(`BEFORE TRUNCATE ON ${t}\n  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser()`);
    }
    expect(sql).not.toMatch(/ALTER TABLE|DROP TABLE|DELETE FROM|UPDATE \w+ SET/i);
  });
});

describe('🔴🔴 (576) la frise du créateur : chaque action porte sa version ; le seuil commun et, par élément, la dernière version vue', () => {
  it('rend `parVu` (seuil : mise en service ou visites d’AVANT la 576 ; vus : par élément) et la version de chaque action', async () => {
    reponses.push(
      [{ createur: '11', depuis: '2026-12-13T18:17:00.000Z', seuil_vu: '2026-12-14T08:00:00.000Z' }],
      [{ etape: '566', geste: 'ajout', prenom: 'Essai', nom: '_TEST Collègue', libelle: 'x', le: '2026-12-17T21:00:00.000Z', version: 'ajout' },
        { etape: '567', geste: 'modification', prenom: 'Essai', nom: '_TEST Collègue', libelle: 'x', le: '2026-12-17T22:00:00.000Z', version: 'm42' }],
      [{ etape: '566', jusqua: '2026-12-17T21:00:00.000Z' }],
    );
    const f = await nouveautesDeLaFrise(53, CREATEUR, [566, 567]);
    expect(f).toEqual({
      depuis: '2026-12-13T18:17:00.000Z',
      actions: {
        566: [{ geste: 'ajout', par: 'Essai _TEST COLLÈGUE', le: '2026-12-17T21:00:00.000Z', version: 'ajout' }],
        567: [{ geste: 'modification', par: 'Essai _TEST COLLÈGUE', le: '2026-12-17T22:00:00.000Z', version: 'm42' }],
      },
      parVu: { seuil: '2026-12-14T08:00:00.000Z', vus: { 566: '2026-12-17T21:00:00.000Z' } },
    });
    expect(requetes[0].p).toEqual([53, 11]);
    expect(requetes[0].sql).toContain('v.visite_le < (SELECT x.depuis FROM gestion_etape_vu_depart x WHERE x.id = 1)');
    expect(requetes[2].sql).toContain('FROM gestion_etape_vu v');
    expect(requetes[2].p).toEqual([[566, 567], 11]);
  });

  /* 🔴🔴 Arno (18/12/2026) : « quand le créateur modifie lui-même un élément changé par un collègue, cela compte comme « Vu » pour cet élément ». */
  it('MODIFIER, C’EST VOIR : jusqu’où un élément est vu se lit dans les « Vu » du créateur ET dans ses propres modifications (la plus récente) ; rien n’est écrit', async () => {
    reponses.push(
      [{ createur: '11', depuis: '2026-12-13T18:17:00.000Z', seuil_vu: '2026-12-14T08:00:00.000Z' }],
      [{ etape: '567', geste: 'modification', prenom: 'Essai', nom: '_TEST Collègue', libelle: 'x', le: '2026-12-17T22:00:00.000Z', version: 'm42' }],
      [{ etape: '567', jusqua: '2026-12-17T23:00:00.000Z' }], // sa propre modification, après celle de la collègue
    );
    const f = await nouveautesDeLaFrise(53, CREATEUR, [567]);
    expect(f?.parVu?.vus).toEqual({ 567: '2026-12-17T23:00:00.000Z' });
    expect(nombreDElementsTiers(f as NouveautesFrise, 'non_vues', (id) => seuilDeLElement(f?.parVu as NonNullable<NouveautesFrise['parVu']>, id))).toBe(0);
    expect(requetes[2].sql).toContain('FROM gestion_etape_vu v WHERE v.etape_id = ANY($1::bigint[]) AND v.par = $2');
    expect(requetes[2].sql).toContain('FROM gestion_etape_modification gm WHERE gm.etape_id = ANY($1::bigint[]) AND gm.par = $2');
    expect(requetes[2].p).toEqual([[567], 11]);
    // la ligne de la liste : le seuil de chaque élément lit les deux, pour la session (le créateur)
    reponses.push([]);
    expect((await resumesNouveautes(CREATEUR, [53])).size).toBe(0);
    expect(requetes[3].sql).toContain('FROM gestion_etape_vu x WHERE x.etape_id = m.id AND x.par = $2');
    expect(requetes[3].sql).toContain('FROM gestion_etape_modification gm WHERE gm.etape_id = m.id AND gm.par = $2');
    expect(requetes[3].p).toEqual([[53], 11]);
    expect(ecritures()).toEqual([]);
  });

  it('pas le créateur : rien (personne d’autre ne voit rien) ; sans la 576 : la frise d’avant, sans `parVu`', async () => {
    reponses.push([{ createur: '11', depuis: '2026-12-13T18:17:00.000Z', seuil_vu: '2026-12-14T08:00:00.000Z' }]);
    expect(await nouveautesDeLaFrise(53, { id: 12, libelle: 'collegue@exemple.test' }, [566])).toBeNull();
    vus.oui = false;
    reponses.push([{ createur: '11', depuis: '2026-12-13T18:17:00.000Z' }], []);
    expect(await nouveautesDeLaFrise(53, CREATEUR, [566])).toEqual({ depuis: '2026-12-13T18:17:00.000Z', actions: {} });
  });
});

describe('🔴🔴 (576) la ligne de la liste : « non vue » = après le « Vu » de l’élément ; la plus récente action non vue est rendue', () => {
  it('le seuil de chaque élément est sa dernière version vue ; les visites ne comptent que d’AVANT la 576 ; `derniere` et `parVu` rendus', async () => {
    reponses.push([
      { evenement: '53', etape: '566', type: 'note', geste: 'ajout', prenom: 'Essai', nom: '_TEST Collègue', libelle: 'x', le: '2026-12-17T21:00:00.000Z' },
      { evenement: '53', etape: '567', type: 'devis_recu', geste: 'modification', prenom: 'Essai', nom: '_TEST Collègue', libelle: 'x', le: '2026-12-17T22:30:00.000Z' },
    ]);
    const m = await resumesNouveautes(CREATEUR, [53]);
    expect(m.get(53)).toEqual({ commentaires: 1, etapes: 1, auteurs: ['Essai _TEST COLLÈGUE'], gestes: ['ajout', 'modification'], derniere: '2026-12-17T22:30:00.000Z', parVu: true });
    expect(requetes[0].sql).toContain('FROM gestion_etape_vu x WHERE x.etape_id = m.id AND x.par = $2');
    expect(requetes[0].sql).toContain('v.visite_le < (SELECT x.depuis FROM gestion_etape_vu_depart x WHERE x.id = 1)');
  });
  it('sans la 576 : la règle de la visite (aucune lecture du « Vu »), ni `derniere` ni `parVu`', async () => {
    vus.oui = false;
    reponses.push([{ evenement: '53', etape: '566', type: 'note', geste: 'ajout', prenom: 'Essai', nom: '_TEST Collègue', libelle: 'x', le: '2026-12-17T21:00:00.000Z' }]);
    const m = await resumesNouveautes(CREATEUR, [53]);
    expect(m.get(53)).toEqual({ commentaires: 1, etapes: 0, auteurs: ['Essai _TEST COLLÈGUE'], gestes: ['ajout'] });
    expect(requetes[0].sql).not.toContain('gestion_etape_vu');
  });
});

describe('🔴🔴 (576) les règles pures : seuil d’un élément, compte, alerte, remontée en tête', () => {
  const N: NouveautesFrise = {
    depuis: '2026-12-13T18:00:00.000Z',
    actions: {
      101: [{ geste: 'ajout', par: 'A', le: '2026-12-17T20:00:00.000Z', version: 'ajout' }],
      102: [{ geste: 'ajout', par: 'A', le: '2026-12-16T10:00:00.000Z', version: 'ajout' }],
      201: [{ geste: 'ajout', par: 'A', le: '2026-12-15T10:00:00.000Z', version: 'ajout' }, { geste: 'modification', par: 'B', le: '2026-12-17T21:00:00.000Z', version: 'm77' }],
    },
    parVu: { seuil: '2026-12-14T00:00:00.000Z', vus: { 102: '2026-12-16T10:00:00.000Z', 201: '2026-12-15T10:00:00.000Z' } },
  };
  const v = N.parVu as NonNullable<NouveautesFrise['parVu']>;
  it('le seuil d’un élément : sa dernière version vue (au serveur, ou dans la page), jamais avant le seuil commun', () => {
    expect(seuilDeLElement(v, '101')).toBe('2026-12-14T00:00:00.000Z');
    expect(seuilDeLElement(v, '102')).toBe('2026-12-16T10:00:00.000Z');
    expect(seuilDeLElement(v, '101', { 101: '2026-12-17T20:00:00.000Z' })).toBe('2026-12-17T20:00:00.000Z');
    expect(seuilDeLElement({ seuil: '2026-12-14T00:00:00.000Z', vus: { 1: '2026-12-01T00:00:00.000Z' } }, '1')).toBe('2026-12-14T00:00:00.000Z');
    expect(plusTard(null, undefined)).toBeNull();
    expect(plusTard('2026-12-17T20:00:00.000Z', '2026-12-17T19:00:00.000Z')).toBe('2026-12-17T20:00:00.000Z');
  });
  it('« Non vues (N) » : l’élément vu puis MODIFIÉ par un collègue redevient non vu ; « Vu » dans la page le décompte', () => {
    const seuil = (vusPage: Record<string, string>) => (id: string) => seuilDeLElement(v, id, vusPage);
    expect(nombreDElementsTiers(N, 'non_vues', seuil({}))).toBe(2);                               // 101, et 201 (modifié après son « Vu »)
    expect(nombreDElementsTiers(N, 'toutes', seuil({}))).toBe(3);
    expect(nombreDElementsTiers(N, 'non_vues', seuil({ 201: '2026-12-17T21:00:00.000Z' }))).toBe(1);
    expect(nombreDElementsTiers(N, 'non_vues', seuil({ 201: '2026-12-17T21:00:00.000Z', 101: '2026-12-17T20:00:00.000Z' }))).toBe(0);
    expect(nombreDElementsTiers(N, 'non_vues', '2026-12-17T20:30:00.000Z')).toBe(1);             // un seuil commun : la règle d'avant
    expect(derniereActionTiers(N)).toBe('2026-12-17T21:00:00.000Z');
    expect(derniereActionTiers({ depuis: 'x', actions: {} })).toBeNull();
  });
  it('la ligne en alerte : sous la règle du « Vu » seulement ; le dernier « Vu » l’éteint ; une action plus récente la rallume', () => {
    const r: ResumeNouveautes = { commentaires: 1, etapes: 0, auteurs: ['A'], gestes: ['ajout'], derniere: '2026-12-17T21:00:00.000Z', parVu: true };
    expect(enAlerte(r)).toBe(true);
    expect(enAlerte(r, '2026-12-17T21:00:00.000Z')).toBe(false);
    expect(enAlerte({ ...r, derniere: '2026-12-17T21:05:00.000Z' }, '2026-12-17T21:00:00.000Z')).toBe(true);
    expect(enAlerte({ ...r, parVu: undefined })).toBe(false);                                       // sans la 576 : la règle d'avant (la visite)
    expect(enAlerte({ ...r, commentaires: 0 })).toBe(false);
    expect(enAlerte(undefined)).toBe(false);
    expect(MESSAGE_ALERTE_COLLABORATEUR).toBe('Événement modifié par un collaborateur');
  });
  it('remontée en tête : les alertes devant, la plus récente d’abord ; les autres dans l’ordre du tri ; rien de retiré ni de doublé', () => {
    const evts = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
    const d: Record<string, string> = { c: '2026-12-17T10:00:00.000Z', e: '2026-12-17T11:00:00.000Z' };
    const r = remonterLesAlertes(evts, (x) => d[x.id] ?? null);
    expect(r.map((x) => x.id)).toEqual(['e', 'c', 'a', 'b', 'd']);
    expect(remonterLesAlertes(evts, () => null).map((x) => x.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(remonterLesAlertes(evts, () => null)).not.toBe(evts);
  });
  it('« Vu » au lecteur d’écran : ce qu’il marque', () => {
    expect(descriptionVu({ geste: 'modification', par: 'Essai _TEST COLLÈGUE', le: '2026-12-17T21:00:00.000Z', version: 'm77' }))
      .toBe('Marquer comme vu : modifié par Essai _TEST COLLÈGUE le 17/12 à 22h00');
  });
});

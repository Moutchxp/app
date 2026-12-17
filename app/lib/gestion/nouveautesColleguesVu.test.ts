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

import { ACTION_JOURNAL_VU, marquerVu } from './nouveautesColleguesRepo';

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


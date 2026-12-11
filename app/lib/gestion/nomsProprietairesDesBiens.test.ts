import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * 🔴🔴 Arno (11/12/2026) — LES NOMS DES PROPRIÉTAIRES DE PLUSIEURS BIENS, TELS QUE LA FICHE DU BIEN (GESTION) LES AFFICHE.
 *
 * DEMANDE (tableau de suivi des préavis) : « on va juste ajouter une ligne destinée à afficher le nom du propriétaire » ; source : « le(s)
 * propriétaire(s) du bien tel(s) qu'affiché(s) sur la fiche du bien dans Gestion (même donnée, pas de nouvelle requête inventée si une existe
 * déjà) ». `nomsProprietairesDesBiens` reprend la règle de la fiche (`ficheLot` + `personnesDe('proprietaire', …)` + `BlocCartes`), pour une
 * LISTE de biens, en une requête. Base SIMULÉE : le comportement, les paramètres liés, et le SQL par FRAGMENTS sémantiques (AGENTS.md).
 */
const emis: { sql: string; params: unknown[] }[] = [];
let rendues: { lot_id: string; nom: string | null }[] = [];
const migration278 = vi.fn(async () => true);
vi.mock('./schema', () => ({
  annuaireDisponible: async () => true,
  annuaireModifiableDisponible: () => migration278(),
  suppressionPersonneDisponible: async () => true,
}));
vi.mock('./personneVivanteSql', () => ({ sqlPersonneVivante: async (a: string) => `${a}.supprime_le IS NULL` }));
vi.mock('../db/client', () => ({
  query: vi.fn(async (sql: string, params: unknown[] = []) => { emis.push({ sql: sql.replace(/\s+/g, ' ').trim(), params }); return { rows: rendues, rowCount: rendues.length }; }),
  withTransaction: vi.fn(),
}));

import { nomsProprietairesDesBiens } from './annuaireRepo';

beforeEach(() => { emis.length = 0; rendues = []; migration278.mockResolvedValue(true); });

describe('les mêmes personnes, le même nom, le même ordre que la fiche du bien', () => {
  it('le propriétaire de l’import, puis les copropriétaires EN COURS ; vivants, non archivés ; le nom affiché ; l’ordre de la fiche', async () => {
    await nomsProprietairesDesBiens([7, 3]);
    expect(emis).toHaveLength(1);
    const { sql, params } = emis[0];
    expect(params).toEqual([[7, 3]]);
    /* les personnes : l'import, puis les liens en cours (une personne comptée une fois : UNION) */
    expect(sql).toContain('SELECT lo.id AS lot_id, lo.proprietaire_id FROM gestion_annuaire_lot lo WHERE lo.id = ANY($1::bigint[]) AND lo.proprietaire_id IS NOT NULL');
    expect(sql).toContain('UNION SELECT lp.lot_id, lp.proprietaire_id FROM gestion_annuaire_lot_proprietaire lp WHERE lp.lot_id = ANY($1::bigint[]) AND lp.jusqu_a IS NULL');
    expect(sql).toContain('JOIN gestion_annuaire_proprietaire pe ON pe.id = x.proprietaire_id');
    /* vivantes, et seulement les cartes que la fiche MONTRE (pas les archivées) */
    expect(sql).toContain('WHERE pe.supprime_le IS NULL AND pe.archive_le IS NULL');
    /* le nom affiché par les cartes de la fiche */
    expect(sql).toContain('pe.nom_complet AS nom');
    /* l'ordre de la fiche : rang réglé à la main, Monsieur, Madame, les autres, nom, identifiant — par bien */
    expect(sql).toContain("ORDER BY x.lot_id, (pe.rang = 0), pe.rang, CASE WHEN pe.civilite ILIKE 'mme%' OR pe.civilite ILIKE 'mad%' THEN 1 WHEN pe.civilite ILIKE 'm%' THEN 0 ELSE 2 END, pe.nom, pe.id");
  });

  it('🔴 l’ordre recopié est CELUI de la fiche (`personnesDe`) : si l’un change, cette épreuve le dit', () => {
    const src = readFileSync('app/lib/gestion/annuaireRepo.ts', 'utf8');
    const fiche = src.slice(src.indexOf('async function personnesDe('), src.indexOf('export async function nomsProprietairesDesBiens'));
    const liste = src.slice(src.indexOf('export async function nomsProprietairesDesBiens'));
    const civilite = (s: string) => /CASE WHEN ([\s\S]*?) END/.exec(s)?.[1].replace(/\s+/g, ' ').replace(/\$\{civiliteTri\}/g, 'C').replace(/pe\.civilite/g, 'C');
    expect(civilite(liste)).toBe(civilite(fiche));
    expect(fiche).toContain('ORDER BY (${rangTri} = 0), ${rangTri},');
    expect(liste).toContain('ORDER BY x.lot_id, (${rangTri} = 0), ${rangTri},');
    expect(fiche).toContain('nom, id`,');
    expect(liste).toContain('pe.nom, pe.id`,');
    /* les mêmes sources que la fiche du bien */
    expect(src).toContain('let idsProprietaires: number[] = l.proprietaire_id === null ? [] : [Number(l.proprietaire_id)];');
    expect(src).toContain('WHERE lot_id = $1 AND jusqu_a IS NULL ORDER BY (rang = 0), rang, id');
    /* et ce que la fiche MONTRE : les cartes non archivées (« voir les archivées » à la demande) */
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/CartesPersonnes.tsx', 'utf8')).toContain('const vivantes = personnes.filter((p) => !p.archive);');
  });

  it('par bien, les noms DANS L’ORDRE RENDU ; un nom vide ne compte pas ; un bien sans propriétaire n’a pas d’entrée', async () => {
    rendues = [{ lot_id: '3', nom: 'DUPONT Jean' }, { lot_id: '3', nom: 'DUPONT Marie' }, { lot_id: '7', nom: 'SCI DES TILLEULS' }, { lot_id: '7', nom: '  ' }];
    const m = await nomsProprietairesDesBiens([3, 7, 9]);
    expect([...m.entries()]).toEqual([[3, ['DUPONT Jean', 'DUPONT Marie']], [7, ['SCI DES TILLEULS']]]);
    expect(m.has(9)).toBe(false);
  });

  it('liste vide, ou sans un seul identifiant valable : AUCUNE requête', async () => {
    expect((await nomsProprietairesDesBiens([])).size).toBe(0);
    expect((await nomsProprietairesDesBiens([0, -2, Number.NaN])).size).toBe(0);
    expect(emis).toHaveLength(0);
  });

  it('chaque bien une seule fois dans la requête, même cité deux fois', async () => {
    await nomsProprietairesDesBiens([4, 4, 2]);
    expect(emis[0].params).toEqual([[4, 2]]);
  });

  it('sans la migration 278 : le seul propriétaire de l’import, aucun rang ni archive nommés (comme `personnesDe`)', async () => {
    migration278.mockResolvedValue(false);
    await nomsProprietairesDesBiens([5]);
    const { sql } = emis[0];
    expect(sql).not.toContain('gestion_annuaire_lot_proprietaire');
    expect(sql).not.toContain('archive_le');
    expect(sql).not.toContain('pe.rang');
    expect(sql).toContain('ORDER BY x.lot_id, (0::int = 0), 0::int,');
  });
});

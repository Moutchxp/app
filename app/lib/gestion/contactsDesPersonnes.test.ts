import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * 🔴🔴 (Arno, 16/12/2026, 10h21) — LES COORDONNÉES ET LES PROPRIÉTAIRES DE LA FICHE, EN LECTURES GROUPÉES (colonne « Propriétaire » des Compléments).
 *
 * « on puisse aussi y voir les coordonnées du propriétaire : téléphone et mail » : la liste des Compléments lit toutes ses demandes à la fois.
 * `contactsDesPersonnes` rend les coordonnées de la fiche (`contactsDe`) pour plusieurs personnes en UNE requête ; `proprietairesDesBiens` rend les
 * personnes de `nomsProprietairesDesBiens` avec leur identifiant. Base SIMULÉE : comportement, paramètres liés, SQL par FRAGMENTS (AGENTS.md).
 */
const emis: { sql: string; params: unknown[] }[] = [];
let rendues: Record<string, unknown>[] = [];
const migration278 = vi.fn(async () => true);
const migration268 = vi.fn(async () => true);
vi.mock('./schema', () => ({
  annuaireDisponible: async () => true,
  annuaireModifiableDisponible: () => migration278(),
  libelleSourceContactDisponible: () => migration268(),
  suppressionPersonneDisponible: async () => true,
}));
vi.mock('./personneVivanteSql', () => ({ sqlPersonneVivante: async (a: string) => `${a}.supprime_le IS NULL` }));
vi.mock('../db/client', () => ({
  query: vi.fn(async (sql: string, params: unknown[] = []) => { emis.push({ sql: sql.replace(/\s+/g, ' ').trim(), params }); return { rows: rendues, rowCount: rendues.length }; }),
  withTransaction: vi.fn(),
}));

import { contactsDesPersonnes, nomsProprietairesDesBiens, proprietairesDesBiens } from './annuaireRepo';

beforeEach(() => { emis.length = 0; rendues = []; migration278.mockResolvedValue(true); migration268.mockResolvedValue(true); });

describe('contactsDesPersonnes : les coordonnées de la fiche, pour plusieurs personnes en une requête', () => {
  it('les mêmes lignes que la fiche (non archivées, « retirées de l’export » comprises), le même ordre par personne, une seule requête', async () => {
    await contactsDesPersonnes('proprietaire', [12, 11, 12]);
    expect(emis).toHaveLength(1);
    const { sql, params } = emis[0]!;
    expect(params).toEqual(['proprietaire', [12, 11]]);
    expect(sql).toContain('FROM gestion_annuaire_contact WHERE sujet = $1 AND sujet_id = ANY($2::bigint[]) AND archive_le IS NULL');
    expect(sql).toContain('ORDER BY sujet_id, absent_le NULLS FIRST, rang, id');
    expect(sql).toContain('coalesce(libelle, libelle_source) AS libelle');
    expect(sql).not.toContain('absent_le IS NULL');
  });

  it('sans la migration 278 : ni archive_le ni libelle nommés, le tri d’avant (comme la fiche)', async () => {
    migration278.mockResolvedValue(false);
    await contactsDesPersonnes('proprietaire', [3]);
    expect(emis[0]!.sql).toContain('libelle_source AS libelle');
    expect(emis[0]!.sql).not.toContain('archive_le');
    expect(emis[0]!.sql).toContain('ORDER BY sujet_id, sorte, absent_le NULLS FIRST, rang, id');
  });

  it('par personne, dans l’ordre rendu, MISES EN FORME comme sur la fiche (numéro groupé par deux, e-mail tel qu’écrit) ; une personne sans coordonnée n’a pas d’entrée', async () => {
    rendues = [
      { id: '1', sujet_id: '11', sorte: 'telephone', valeur: '+33641414141', valeur_brute: '0641414141', absent_le: null, libelle: 'Mobile' },
      { id: '2', sujet_id: '11', sorte: 'email', valeur: 'paul@exemple.test', valeur_brute: 'Paul@Exemple.test', absent_le: null, libelle: 'Email' },
      { id: '3', sujet_id: '12', sorte: 'email', valeur: 'claire@exemple.test', valeur_brute: '', absent_le: '2026-10-20', libelle: null },
    ];
    const m = await contactsDesPersonnes('proprietaire', [11, 12, 13]);
    expect([...m.keys()]).toEqual([11, 12]);
    expect(m.get(11)).toEqual([
      { id: 1, sorte: 'telephone', valeur: '+33641414141', affichage: '06 41 41 41 41', note: null, typeAnnotation: null, absent: false, libelle: 'Mobile' },
      { id: 2, sorte: 'email', valeur: 'paul@exemple.test', affichage: 'Paul@Exemple.test', note: null, typeAnnotation: null, absent: false, libelle: 'Email' },
    ]);
    expect(m.get(12)).toEqual([{ id: 3, sorte: 'email', valeur: 'claire@exemple.test', affichage: 'claire@exemple.test', note: null, typeAnnotation: null, absent: true, libelle: null }]);
    expect(m.has(13)).toBe(false);
  });

  it('liste vide, ou sans un seul identifiant valable : AUCUNE requête', async () => {
    expect((await contactsDesPersonnes('proprietaire', [])).size).toBe(0);
    expect((await contactsDesPersonnes('proprietaire', [0, -1, Number.NaN])).size).toBe(0);
    expect(emis).toHaveLength(0);
  });

  it('🔴 la fiche et la lecture groupée partagent les colonnes, le filtre et la mise en forme (si l’une change, l’autre suit)', () => {
    const src = readFileSync('app/lib/gestion/annuaireRepo.ts', 'utf8');
    const fiche = src.slice(src.indexOf('const contactsDe = async'), src.indexOf('export async function contactsDesPersonnes'));
    const groupee = src.slice(src.indexOf('export async function contactsDesPersonnes'), src.indexOf('async function personnesDe('));
    for (const s of [fiche, groupee]) {
      expect(s).toContain('await lectureContacts()');
      expect(s).toContain('versContactAffiche');
      expect(s).toContain("${modifiable ? ' AND archive_le IS NULL' : ''}");
      expect(s).toContain("${modifiable ? '' : 'sorte, '}absent_le NULLS FIRST, rang, id`");
    }
  });
});

describe('proprietairesDesBiens : les personnes de nomsProprietairesDesBiens, avec leur identifiant', () => {
  it('une requête, la même règle que la fiche ; par bien, les personnes dans l’ordre (nom rogné, vide gardé) ; les noms seuls écartent les vides comme avant', async () => {
    rendues = [{ lot_id: '3', id: '11', nom: 'DUPONT Jean ' }, { lot_id: '3', id: '12', nom: null }, { lot_id: '7', id: '13', nom: 'SCI DES TILLEULS' }];
    const m = await proprietairesDesBiens([3, 7, 9]);
    expect(emis).toHaveLength(1);
    expect(emis[0]!.sql).toContain('SELECT x.lot_id::text, pe.id::text AS id, pe.nom_complet AS nom');
    expect(emis[0]!.sql).toContain('WHERE pe.supprime_le IS NULL AND pe.archive_le IS NULL');
    expect(emis[0]!.params).toEqual([[3, 7, 9]]);
    expect([...m.entries()]).toEqual([[3, [{ id: 11, nom: 'DUPONT Jean' }, { id: 12, nom: '' }]], [7, [{ id: 13, nom: 'SCI DES TILLEULS' }]]]);
    expect([...(await nomsProprietairesDesBiens([3, 7, 9])).entries()]).toEqual([[3, ['DUPONT Jean']], [7, ['SCI DES TILLEULS']]]);
  });
});

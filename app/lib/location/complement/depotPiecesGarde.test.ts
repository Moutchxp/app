import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOGUE } from './catalogue';
import { sortePiece } from './pieces';

/**
 * ══ 🔴🔴 GARDE : LA BASE ACCEPTE LES PIÈCES DE CHAQUE RUBRIQUE QUI EN DEMANDE UNE (Arno, 14/12/2026) ══════════════════════════════════════════════════
 * Trouvé au parcours de bout en bout : la fonction de dépôt (559) gardait une liste FERMÉE des informations qui acceptent une pièce, et refusait celles du
 * bloc « Assemblée générale (AGO) » et du décompte de charges (« refus_piece ») — le formulaire les proposait, la base les rejetait, et aucune épreuve ne le
 * voyait (le dépôt y est doublé). La 560 élargit la liste ; CETTE GARDE compare la DERNIÈRE définition de la fonction au catalogue : toute rubrique dont
 * le formulaire propose une pièce doit être admise par la base (les entretiens, par leur motif).
 */
describe('🔴🔴 la base admet la pièce de chaque rubrique qui en propose une', () => {
  const migrations = readdirSync('db/migrations').filter((f) => /^\d+_.*\.sql$/.test(f)).sort();
  const derniere = [...migrations].reverse().find((f) => readFileSync(`db/migrations/${f}`, 'utf8').includes('CREATE OR REPLACE FUNCTION complement_public_deposer_pieces('))!;
  const sql = readFileSync(`db/migrations/${derniere}`, 'utf8');
  const liste = /OR NOT \(\(p->>'cle'\) IN \(([^)]*)\)/.exec(sql)?.[1] ?? '';
  const admises = [...liste.matchAll(/'([A-Za-z0-9_]+)'/g)].map((m) => m[1]);
  it('la dernière définition (560 ou plus récente) admet chaque rubrique à pièce du catalogue', () => {
    expect(Number(derniere.slice(0, 3))).toBeGreaterThanOrEqual(560);
    const aPiece = CATALOGUE.map((d) => d.cle).filter((c) => sortePiece(c) !== null);
    expect(aPiece).toEqual(expect.arrayContaining(['agoDerniere', 'agoProchaine', 'decompteAgo', 'taxeFonciereMontant', 'pnoDateAnniversaire']));
    for (const c of aPiece) expect(admises, `${c} doit être admise par ${derniere}`).toContain(c);
  });
  it('les entretiens, par leur motif (une clé par entretien) ; rien d’autre de neuf', () => {
    expect(sql).toContain("OR (p->>'cle') ~ '^entretien_[0-9]{1,15}_(chaudiere|ramonage|a_[a-z0-9_]{1,30})$')");
    expect(admises.sort()).toEqual(['agoDerniere', 'agoProchaine', 'decompteAgo', 'derniereAg', 'pnoDateAnniversaire', 'taxeFonciereMontant']);
  });
});

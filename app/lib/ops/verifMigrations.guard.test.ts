import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/* ══ 🔴🔴 Arno (06/12/2026) — le rejeu des migrations sur une base vide jetable reste dans le contrôle de fin de lot ══════════════════════════════
   (la 553 a échoué en production : un UPDATE lisait une table créée plus loin dans la même migration). */
const lire = (f: string): string => readFileSync(f, 'utf8');

describe('🔴 verif:migrations', () => {
  it('npm run verif:migrations existe et verif:build le lance', () => {
    expect(JSON.parse(lire('package.json')).scripts['verif:migrations']).toBe('tsx scripts/verif-migrations.ts');
    expect(lire('scripts/verif-build.sh')).toContain('scripts/verif-migrations.ts');
  });
  it('chaque migration écartée existe et porte sa raison ; jamais plus de 5 sans le dire ici', () => {
    const lignes = lire('db/socle-imports/ecartees.txt').split('\n').filter((l) => /^\d+\s/.test(l));
    const fichiers = readdirSync('db/migrations');
    for (const l of lignes) {
      const [, n, raison] = /^(\d+)\s+(.*)$/.exec(l)!;
      expect(fichiers.some((f) => f.startsWith(`${n}_`)), `migration ${n} introuvable`).toBe(true);
      expect(raison.trim().length, `raison manquante pour ${n}`).toBeGreaterThan(10);
    }
    expect(lignes.map((l) => l.split(/\s/)[0])).toEqual(['121', '200', '279', '509', '510']);
  });
  it('la base jetable porte un nom svav_test_migrations_… et DATABASE_URL n’est jamais lue', () => {
    const src = lire('scripts/verif-migrations.ts');
    expect(src).toContain('svav_test_migrations_');
    expect(src).toMatch(/for \(const k of \['DATABASE_URL', 'PGDATABASE'/);
  });
  it('le socle des imports n’est pas une migration (jamais appliqué en production)', () => {
    const socle = readdirSync('db/socle-imports');
    expect(socle.sort()).toEqual(['apres-049.sql', 'avant-001.sql', 'ecartees.txt']);
    for (const f of socle) expect(/^\d+_.+\.sql$/.test(f), `${f} aurait la forme d'une migration`).toBe(false);
  });
});

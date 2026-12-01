import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { lecturesDesEcrans } from './sondeEcrans';
import { CONFIGS_SUIVIS } from './configSuivis';

/**
 * ══ 🔴🔴 (Arno, 01/12/2026, 23h48) « Ton banc ne l'a pas vu » — la panne était celle du SERVEUR EN COURS (Turbopack avait perdu un module de la route
 * `/api/admin/gestion/preavis`) : seule une requête au VRAI serveur la voit. La sonde `sondeEcrans.itest.ts` le fait ; cette épreuve tient
 * qu'elle couvre TOUS les écrans (un suivi ajouté est sondé d'office) et que les deux routes de tuile se chargent avec tous leurs modules. ══
 */
describe('🔴🔴 la sonde des écrans', () => {
  it('chaque suivi (lecture et pastille) et « 20 % à restituer », sur la Gestion ET la Location ; l’écran de la Gestion et la boîte', () => {
    const l = lecturesDesEcrans();
    for (const tuile of ['Gestion', 'Location'] as const) {
      expect(l.some((x) => x.tuile === tuile && x.chemin.endsWith('?vingtPourcent=1'))).toBe(true);
      for (const c of Object.values(CONFIGS_SUIVIS)) {
        expect(l.some((x) => x.tuile === tuile && x.chemin.endsWith(`?${c!.parametreLecture}=1`)), `${tuile} ${c!.titre}`).toBe(true);
        expect(l.some((x) => x.tuile === tuile && x.chemin.endsWith(`?${c!.parametrePastille}=1`)), `${tuile} ${c!.titre} pastille`).toBe(true);
      }
    }
    expect(l.map((x) => x.chemin)).toEqual(expect.arrayContaining(['/api/admin/gestion', '/api/admin/gestion/boite?']));
    // une réponse sans données n'est pas un succès (« Lecture impossible » : 500, ou un corps sans lignes)
    const pno = l.find((x) => x.chemin === '/api/admin/gestion/preavis?suiviAssurancePno=1')!;
    expect([pno.donnees({ lignes: [] }), pno.donnees(null), pno.donnees({ message: 'erreur' })]).toEqual([true, false, false]);
  });
  it('lecture seule, serveur local et base de recette seulement ; la session n’est jamais affichée', () => {
    const s = readFileSync('app/lib/suivis/sondeEcrans.itest.ts', 'utf8');
    expect(s).toContain("if (nomDeBase(process.env.DATABASE_URL) !== 'svav_recette') throw");
    expect(s).toContain('/^http:\\/\\/(localhost|127\\.0\\.0\\.1)(:\\d+)?$/');
    expect(s).not.toMatch(/method:\s*'(POST|PUT|DELETE|PATCH)'/);
    expect(s).not.toMatch(/console\.log\([^)]*jeton/);
  });
  it('les deux routes de tuile se chargent avec tous leurs modules (le 20 %, les suivis)', async () => {
    const g = await import('../../(admin)/api/admin/gestion/preavis/route');
    const l = await import('../../(admin)/api/admin/location/route');
    expect([typeof g.GET, typeof l.GET]).toEqual(['function', 'function']);
  });
});

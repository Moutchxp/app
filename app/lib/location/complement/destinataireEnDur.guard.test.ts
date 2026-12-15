import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * ══ 🔴🔴 GARDE : AUCUN DESTINATAIRE DU DÉCOMPTE ÉCRIT EN DUR (Arno, 15/12/2026, 14h10) ═════════════════════════════════════════════════════════════════════════
 *
 * ARNO : « Ne pas écrire [le nom du destinataire] en dur. » Les destinataires du décompte de charges viennent du RÉGLAGE (Location › Paramètres
 * « Complément propriétaire », migration 568) : leur nom n'a rien à faire dans le code, les libellés, les mails ni les épreuves.
 *
 * Le nom interdit n'est pas recopié ici : il se lit dans le nom du fichier de la migration 566, qui l'avait écrit en dur (l'historique, laissé intact, comme la
 * reprise de la 568 qui en fait le PREMIER destinataire, une donnée modifiable). Sont parcourus : `app/` et `scripts/` (code et épreuves, .ts .tsx .mjs .js).
 * Casse respectée (minuscules, Capitale, MAJUSCULES) : « loadDocument » n'est pas une citation.
 */
const RACINE = process.cwd();
const m566 = readdirSync(path.join(RACINE, 'db/migrations')).find((n) => n.startsWith('566_')) ?? '';
const nom = m566.replace(/^566_location_complement_/, '').replace(/\.sql$/, '');
const formes = [nom, nom.charAt(0).toUpperCase() + nom.slice(1), nom.toUpperCase()];

function fichiers(dossier: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dossier)) {
    if (n === 'node_modules' || n.startsWith('.')) continue;
    const p = path.join(dossier, n);
    if (statSync(p).isDirectory()) out.push(...fichiers(p));
    else if (/\.(ts|tsx|mjs|js)$/.test(n)) out.push(p);
  }
  return out;
}

describe('🔴🔴 aucun destinataire du décompte écrit en dur (Arno, 15/12/2026)', () => {
  it('le nom interdit se lit bien dans la 566 (sinon le garde ne garderait rien)', () => {
    expect(nom.length).toBeGreaterThanOrEqual(4);
    expect(nom).toMatch(/^[a-z]+$/);
  });
  it('ni le code, ni les libellés, ni les mails, ni les épreuves ne le citent', () => {
    const citations = ['app', 'scripts'].flatMap((d) => fichiers(path.join(RACINE, d))).flatMap((f) => {
      const t = readFileSync(f, 'utf8');
      return formes.some((x) => t.includes(x)) ? [path.relative(RACINE, f)] : [];
    });
    expect(citations).toEqual([]);
  });
});

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * ══ 🔴🔴 GARDE — LE TAUX DE GESTION : UNE SEULE SOURCE (Arno, 13/12/2026) ══════════════════════════════════════════════════════════════
 *
 * « N'invente pas de nouveau stockage s'il en existe déjà un : réutilise celui que tous les tableaux lisent déjà (Nouvelles gestions du mois,
 * Portefeuille, tuile, Valorisation), pour qu'il n'y ait qu'une seule source. »
 *   · les tableaux lisent le taux des CONDITIONS DU BAIL (`gestion_location_conditions.taux_gestion_ht`) — c'est là que la ligne « Taux de
 *     gestion » d'un bien loué écrit (par `enregistrerConditions`, la carte) ;
 *   · la table de la migration 555 (`gestion_lot_taux_gestion`, le taux d'un bien SANS locataire) n'est lue que par la proposition du taux et
 *     par la ligne de la fiche — jamais par un tableau : un module de plus qui la lit ferait une seconde source. Ce garde le refuse.
 */
const RACINE = process.cwd();
const fichiers = (dossier: string): string[] => readdirSync(dossier).flatMap((n) => {
  const p = path.join(dossier, n);
  if (statSync(p).isDirectory()) return n === 'node_modules' || n.startsWith('.') ? [] : fichiers(p);
  return /\.(ts|tsx)$/.test(n) && !/\.(test|itest)\.(ts|tsx)$/.test(n) ? [p] : [];
});
const relatif = (p: string): string => path.relative(RACINE, p).split(path.sep).join('/');

describe('🔴🔴 garde : le taux de gestion n’a qu’une source', () => {
  it('seuls les modules du taux du bien lisent ou écrivent la table de la 555 (le taux d’un bien sans locataire)', () => {
    const lecteurs = fichiers(path.join(RACINE, 'app')).filter((f) => readFileSync(f, 'utf8').includes('gestion_lot_taux_gestion')).map(relatif).sort();
    expect(lecteurs).toEqual([
      'app/lib/location/ligneTauxGestionRepo.ts',
      'app/lib/location/tauxGestionBienRepo.ts',
      'app/lib/location/tauxGestionBienSchema.ts',
    ]);
  });

  it('les tableaux (Nouvelles gestions du mois, Portefeuille, tuile, mail « Valorisation ») lisent le taux des conditions du bail', () => {
    for (const f of ['app/lib/location/suivi/tableauBordRepo.ts', 'app/lib/location/mailPortefeuilleRepo.ts', 'app/lib/gestion/honorairesGestionRepo.ts']) {
      const texte = readFileSync(path.join(RACINE, f), 'utf8');
      expect(texte, f).toContain('gestion_location_conditions');
      expect(texte, f).toContain('taux_gestion_ht');
    }
  });

  it('la ligne de la fiche écrit le taux d’un bien loué PAR la carte (`enregistrerConditions`), jamais par une écriture à elle', () => {
    const texte = readFileSync(path.join(RACINE, 'app/lib/location/ligneTauxGestionRepo.ts'), 'utf8');
    expect(texte).toContain('enregistrerConditions(');
    expect(texte).not.toMatch(/INSERT INTO gestion_location_conditions/);
    expect(texte).not.toMatch(/UPDATE gestion_location_conditions/);
  });
});

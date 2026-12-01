import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/** 🔴🔴 (Arno, 01/12/2026, 21h28, L7) le jeu de démonstration des suivis annuels : recette SEULEMENT, rejouable, rien d'effacé, aucun mail. */
describe('🔴🔴 app/scripts/suivis-demo.ts', () => {
  const s = readFileSync('app/scripts/suivis-demo.ts', 'utf8');
  it('refuse toute base autre que svav_recette (ou une copie jetable svav_test_… explicitement demandée) ; aucun envoi, aucun effacement', () => {
    expect(s).toContain("if (nomDeBase(process.env.DATABASE_URL) !== 'svav_recette' && process.env.SUIVIS_DEMO_COPIE !== '1')");
    expect(s).toContain("if (base !== 'svav_recette' && !(process.env.SUIVIS_DEMO_COPIE === '1' && /^svav_test_/.test(base)))");
    expect(s).not.toMatch(/mettreEnFile|DELETE FROM|TRUNCATE|passeRappelsSuivi|passeAlertesSuivi/);
    expect(s).toContain('if (deja.rows.length > 0)'); // rejouable : un cas posé n'est jamais reposé
  });
  it('pour chaque suivi : un cas par catégorie, une colocation ou une indivision, un bien vacant, un cas sans adresse ; adresses a.jorel+… seulement', () => {
    for (const t of ['Date à renseigner', 'À venir', 'Alerte', 'Dépassé', 'À jour', 'Colocation', 'Indivision', 'Bien vacant', 'Sans adresse e-mail', 'PNO déclarée absente', 'Sans propriétaire']) expect(s).toContain(`'${t}'`);
    expect(s).toContain('`a.jorel+suivi-${c}-${k.n}${sorte}');
    expect(s).toContain('enregistrerJustificatifSuivi'); // « À jour » par la vraie fonction
  });
});

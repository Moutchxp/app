import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 GARDE — « Nouveau bien » en gestion : le taux et sa base OBLIGATOIRES CÔTÉ SERVEUR AUSSI (Arno, 13/12/2026) ══════════════════════════
 * « Lorsque l'on rentre un nouveau bien en gestion, ces 2 informations sont obligatoires, avec par défaut un taux à 4,5 % HT sur le loyer charges
 * incluses. » La règle elle-même est pure et éprouvée (`tauxALaCreation`, tauxGestionBien.test.ts). Cette garde tient ses BRANCHEMENTS : les deux
 * routes de l'écran (« Nouveau bien », « Nouveau propriétaire » + bien) l'exigent ; l'ancien contrat (`creerBienComplet`, des épreuves d'intégration)
 * la garde facultative ; sans la migration 555, où le taux s'écrit, rien n'est créé.
 */
const REPO = readFileSync('app/lib/location/creationBienRepo.ts', 'utf8');
const ROUTE = readFileSync('app/(admin)/api/admin/location/route.ts', 'utf8');

describe('🔴🔴 le taux de gestion exigé par les routes de l’écran, et par elles seules', () => {
  it('« Nouveau bien » (`creerBienVerifie`) et « Nouveau propriétaire » + bien (`creerProprietairesEtBien`) l’exigent', () => {
    // 🔴🔴 (Arno, 13/12/2026) les mêmes routes exigent aussi le mandat de gestion complet (`exigerMandat`)
    expect(REPO).toContain('return creerBienInterne(s, auteur, { exigerTauxGestion: true, exigerMandat: true });');
    expect(REPO).toContain('creerBienInterne({ ...s, proprietaireIds: existants, nouveauxProprietaires: prepa.preparees }, auteur, { exigerTauxGestion: true, exigerMandat: true });');
    expect(ROUTE).toContain('await creerBienVerifie(saisieBienDuCorps(corps), auteur)');
    expect(ROUTE.replace(/\s+/g, ' ')).toContain('const r = await creerProprietairesEtBien({');
  });
  it('l’ancien contrat (`creerBienComplet`) le garde facultatif', () => {
    expect(REPO).toContain('const r = await creerBienInterne({ ...s, confirmeDoublon: true }, auteur);');
  });
  it('la règle pure décide ; sans la 555, rien n’est créé ; le taux s’écrit dans la transaction de création', () => {
    const r = REPO.replace(/\s+/g, ' ');
    expect(r).toContain('const tc = tauxALaCreation({ enGestion: v.enGestion, tauxGestion: s.tauxGestion, exiger: exigeTaux });');
    expect(r).toContain("if (tc.etat === 'refus') return { etat: 'refus', motif: tc.motif };");
    expect(r).toContain("if (tc.etat === 'ok' && exigeTaux && !(await tauxBienDisponible())) return { etat: 'sans_schema' };");
    expect(r).toContain('if (vt !== null && vt.ok) await ecrireTauxALaCreation(q, logementId, { tauxHt: vt.tauxHt, base: vt.base }, auteur);');
  });
});

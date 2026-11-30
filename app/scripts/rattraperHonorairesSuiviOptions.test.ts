import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { classer, ligneBail, lireOptions, seulementLesCasesVides, type BailLu } from './rattraperHonorairesSuiviOptions';

/**
 * 🔴 (Arno, 30/11/2026, 14h55-14h56, lot 2) le rattrapage des honoraires du formulaire sur les lignes du Suivi : « Il ne remplit QUE les cases
 * vides. Il ne modifie jamais une valeur existante : les différences sont seulement listées pour Arno. » ; rien ne s'écrit sans le demander.
 */
describe('🔴 le mode est exigé', () => {
  it('sans --essai ni --appliquer, ou avec les deux, ou une option inconnue : refus', () => {
    expect(lireOptions([])).toEqual({ refus: expect.stringContaining('--essai') });
    expect(lireOptions(['--essai', '--appliquer'])).toHaveProperty('refus');
    expect(lireOptions(['--essai', '--jours=30'])).toHaveProperty('refus');
  });
  it('--plafond : 2000 par défaut, borné', () => {
    expect(lireOptions(['--essai'])).toEqual({ mode: 'essai', plafond: 2000 });
    expect(lireOptions(['--appliquer', '--plafond=50'])).toEqual({ mode: 'appliquer', plafond: 50 });
    expect(lireOptions(['--essai', '--plafond=0'])).toHaveProperty('refus');
    expect(lireOptions(['--essai', '--plafond=1; DROP'])).toHaveProperty('refus');
  });
});

/** Le formulaire de PASGRIMAUD (500 € TTC propriétaire, 272,34 € TTC d'agence) sur des baux aux lignes différentes. */
const bail = (o: Partial<BailLu>): BailLu => ({
  bailId: 549, lotId: 448, formulaireId: 18, saisiLe: '30/11/2026', adresse: '42 Rue Rosenwald PARIS', proprietaires: 'PASGRIMAUD Jean',
  proprietaireTtc: '500.00', agenceCentimes: 27234, ligne: null, enPlace: false, ...o,
});

describe('🔴 le classement : cases vides à remplir, différences listées, baux sans ligne listés', () => {
  const c = classer([
    bail({ bailId: 1, ligne: { id: 11, proprietaireHt: 0, locataireHt: 0, mois: '11/2026' } }),
    bail({ bailId: 2, ligne: { id: 12, proprietaireHt: 300, locataireHt: 0, mois: '11/2026' } }),
    bail({ bailId: 3, entree: '2026-11-30', auteurBail: null }),
    bail({ bailId: 6, entree: '2026-11-30', auteurBail: { id: 4, libelle: 'jb.pons@sansvisavis.com' } }),
    bail({ bailId: 7, entree: '2026-11-30', auteurBail: { id: 4, libelle: 'jb.pons@sansvisavis.com' }, importees: [77] }),
    bail({ bailId: 8, entree: null, auteurBail: { id: 4, libelle: 'jb.pons@sansvisavis.com' } }),
    bail({ bailId: 4, ligne: { id: 14, proprietaireHt: 416.67, locataireHt: 226.95, mois: '11/2026' } }),
    bail({ bailId: 5, enPlace: true, ligne: null }),
  ]);
  it('bail 1 : deux cases vides ; bail 2 : une vide (locataire) ET une différence (propriétaire) ; bail 3 : sans ligne ; 4 à jour ; 5 en place', () => {
    expect(c.aRemplir.map((b) => [b.bailId, b.remplir.map((e) => e.colonne)])).toEqual([[1, ['hono_proprietaire_ht', 'hono_locataire_ht']], [2, ['hono_locataire_ht']]]);
    expect(c.differents.map((b) => [b.bailId, b.differents.map((e) => [e.avant, e.apres])])).toEqual([[2, [[300, 416.67]]]]);
    // 🔴 (décision du 30/11/2026) sans ligne : créée seulement avec l'auteur du journal, la date d'entrée, et aucune ligne importée en concurrence
    expect(c.aCreer.map((b) => b.bailId)).toEqual([6]);
    expect(c.sansLigne.map((b) => [b.bailId, b.motif])).toEqual([
      [3, 'auteur de l’enregistrement du bail introuvable dans le journal'],
      [7, 'une ligne importée décrit peut-être déjà cette location (n° 77) : à relier au bloc « Suivi commercial »'],
      [8, 'date d’entrée du bail inconnue']]);
    expect([c.aJour, c.enPlace]).toEqual([1, 1]);
  });
  it('🔴 ce qui s’écrit : les SEULES cases vides — la valeur existante (300 €) n’est jamais dans l’écriture', () => {
    expect(seulementLesCasesVides(c.aRemplir[1])).toEqual({ proprietaireHt: null, locataireHt: 226.95 });
    expect(seulementLesCasesVides(c.aRemplir[0])).toEqual({ proprietaireHt: 416.67, locataireHt: 226.95 });
  });
  it('les lignes de la liste nomment le propriétaire (PASGRIMAUD apparaît), le bien, le bail et ce qui change', () => {
    expect(ligneBail(c.aRemplir[1], 'remplir')).toBe('PASGRIMAUD Jean · bien 448 (42 Rue Rosenwald PARIS) · bail 2 · formulaire n° 18 du 30/11/2026 · ligne 12 (11/2026) · CASE VIDE → Honoraires locataire HT : 0,00 € → 226,95 €');
    expect(ligneBail(c.differents[0], 'differents')).toContain('DIFFÉRENT (non touché) : Honoraires propriétaire HT : 300,00 € → 416,67 €');
    expect(ligneBail(c.sansLigne[0], 'sans_ligne')).toBe('PASGRIMAUD Jean · bien 448 (42 Rue Rosenwald PARIS) · bail 3 · formulaire n° 18 du 30/11/2026 · formulaire HT : propriétaire 416,67 €, locataire 226,95 € · AUCUNE LIGNE DU SUIVI, NON CRÉÉE : auteur de l’enregistrement du bail introuvable dans le journal (absent du reporting)');
    expect(ligneBail(c.aCreer[0], 'creer')).toBe('PASGRIMAUD Jean · bien 448 (42 Rue Rosenwald PARIS) · bail 6 · formulaire n° 18 du 30/11/2026 · formulaire HT : propriétaire 416,67 €, locataire 226,95 € · AUCUNE LIGNE → ligne « À qualifier » datée du 30/11/2026, négociateur jb.pons@sansvisavis.com (auteur de l’enregistrement, journal)');
  });
});

describe('🔴 l’essai n’écrit rien ; l’écriture passe par la règle du formulaire, journalisée, sans rien supprimer', () => {
  const src = readFileSync('app/scripts/rattraper-honoraires-suivi.ts', 'utf8');
  const repo = readFileSync('app/lib/location/suivi/rattrapageHonorairesRepo.ts', 'utf8');
  it('il exige que la base confirme la lecture seule, et s’arrête avant toute écriture', () => {
    expect(src).toContain("o.mode === 'essai' && rows[0].lecture_seule !== 'on'");
    expect(src.indexOf('ESSAI TERMINÉ — rien n’a été écrit')).toBeLessThan(src.indexOf('await remplirLesCasesVides('));
  });
  it('l’écriture : `synchroniserHonorairesSuivi` avec les seules cases vides, une transaction par bail ; aucun DELETE, aucune ligne écrite ici en direct', () => {
    expect(repo).toContain('synchroniserHonorairesSuivi(q, b.bailId, seulementLesCasesVides(b), AUTEUR_RATTRAPAGE');
    expect(repo).not.toMatch(/DELETE|INSERT INTO gestion_location_activite|TRUNCATE/i);
    expect(repo).toContain('if (e instanceof RefusHonorairesSuivi) renonces.push(b.bailId)');
  });
  it('🔴 la ligne manquante : la fonction du formulaire, négociateur = l’auteur LU DANS LE JOURNAL ; introuvable → rien', () => {
    expect(repo).toContain("creerLigneAQualifier(q, b.bailId, b.formulaire, negociateur, AUTEUR_RATTRAPAGE");
    expect(repo).toContain("j.action = 'location_conditions_entree' AND j.valeur_apres = c.bail_cle");
    expect(repo).toContain("nonCreees.push({ bailId: b.bailId, motif: 'auteur introuvable' }); continue;");
    expect(src.indexOf('ESSAI TERMINÉ — rien n’a été écrit')).toBeLessThan(src.indexOf('await creerLesLignesManquantes('));
  });
});

import { describe, expect, it } from 'vitest';
import { familleDuLot, familleDuLotOuImport } from '../bienComplet';
import { CATALOGUE, manquesBien, type EtatBien } from './catalogue';
import { casesCochees, demandablesDe, groupesSelecteur } from './selecteur';

/**
 * 🔴🔴 Arno (14/12/2026) — « quand je sélectionne un propriétaire et son bien, il me dit systématiquement que les informations sont complètes alors qu'il
 * s'agit d'anciens dossiers non saisis via notre nouvelle interface/outil. Je pense donc qu'il manque énormément d'informations. »
 * CAUSE (recette, 31 rue Camille Pelletan et deux autres) : un bien importé de WIPPIMMO a sa catégorie VIDE ; `familleDuLot` ne lit que la catégorie (et
 * reconnaît les parkings) → famille inconnue → `manquesBien` rendait AUCUN manque → « La fiche de ce bien est complète », fiche pourtant toute vide.
 */
const VIDE: EtatBien = { famille: null };
const logementImporte = (o: Partial<EtatBien> = {}): EtatBien => ({ ...VIDE, famille: familleDuLotOuImport({ categorie: null, nature: 'Appartement', typeBien: 'Type 3' }), ...o });

describe('🔴 la famille d’un bien pour le complément, quel que soit son mode de création', () => {
  it('l’import WIPPIMMO (catégorie vide) : sa nature et son type disent la famille', () => {
    const f = (nature: string | null, typeBien: string | null, categorie: string | null = null) => familleDuLotOuImport({ categorie, nature, typeBien });
    expect([f('Appartement', 'Type 3'), f('Appartement meublé', 'Studio'), f('Maison', 'Type 6'), f('A renseigner', 'Studio')]).toEqual(['logement', 'logement', 'logement', 'logement']);
    expect([f('Local commercial', null), f('Parking', 'Garage'), f('Garage', null), f('Box', 'Garage')]).toEqual(['local', 'parking', 'parking', 'parking']);
    expect([f(null, null), f('A renseigner', null)]).toEqual([null, null]);
    // une catégorie posée l'emporte ; une catégorie sans famille (cave) n'en prend pas une à la nature
    expect([f('Appartement', 'Type 3', 'local'), f('Appartement', null, 'cave'), f(null, null, 'logement')]).toEqual(['local', null, 'logement']);
  });
  it('la règle du suivi commercial (`familleDuLot`) ne change pas : un appartement importé n’y a toujours pas de famille', () => {
    expect(familleDuLot({ categorie: null, nature: 'Appartement', typeBien: 'Type 3' })).toBeNull();
    expect(familleDuLot({ categorie: null, nature: 'Parking', typeBien: null })).toBe('parking');
  });
});

describe('🔴 le calcul liste tout champ demandable vide, selon le type du bien', () => {
  it('un logement importé tout vide (31 rue Camille Pelletan) : ses champs de logement, plus « complète »', () => {
    const m = manquesBien(logementImporte());
    for (const c of ['etage', 'porte', 'typeLogement', 'meuble', 'nombrePieces', 'surfaceHabitableM2', 'surfaceCarrezM2', 'copropriete', 'idFiscal', 'dpeClasse', 'dpeDate',
      'assurancePno', 'taxeFonciereMontant', 'taxeFonciereAnnee']) expect(m, c).toContain(c);
    expect(m).not.toContain('parkingType');
    const g = groupesSelecteur({ manquesProprietaire: [], manquesBien: m, famille: 'logement', nomProprietaire: 'JULLIEN - GARRIDO' });
    // 🔴🔴 (Arno, 14/12/2026) 25 (avant : 21) : bâtiment, syndic et dernière AG (copropriété non renseignée), et « Entretien à prévoir » (demandable)
    expect(casesCochees(g, demandablesDe(g))).toBe(25);
  });
  it('une famille inconnue (cave, nature vide) : les champs communs à tous les biens — jamais plus « aucun manque »', () => {
    const m = manquesBien(VIDE);
    const communs = CATALOGUE.filter((d) => d.cible === 'bien' && d.familles === undefined).map((d) => d.cle);
    expect(m.length).toBeGreaterThan(0);
    for (const c of m) expect(communs, c).toContain(c);
    expect(m).toEqual(expect.arrayContaining(['copropriete', 'assurancePno']));
  });
  it('un bien vraiment complet : aucun manque → « La fiche de ce bien est complète »', () => {
    const plein = logementImporte({ etage: '2', porte: 'B', digicode: 'connu', precisionAcces: 'Porte au fond', ascenseur: true, typeLogement: 'appartement', meuble: false, nombrePieces: 3,
      surfaceHabitableM2: '60', surfaceCarrezM2: '58', surfaceExterieureM2: '0', copropriete: false, idFiscal: '123', epoqueConstruction: '1949-1974', chauffage: 'individuel_gaz',
      dpeClasse: 'C', dpeDate: '2024-01-01', assurancePno: false, taxeFonciereMontant: 900, taxeFonciereAnnee: 2025, entretien: false });
    expect(manquesBien(plein)).toEqual([]);
    expect(groupesSelecteur({ manquesProprietaire: [], manquesBien: [], famille: 'logement', nomProprietaire: 'P' })).toEqual([]);
  });
});

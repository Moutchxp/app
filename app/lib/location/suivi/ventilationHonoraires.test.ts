import { describe, expect, it } from 'vitest';
import { adresseDuDossier, LIBELLE_COMPTE_VERSEMENT, ventilationHonoraires } from './ventilationHonoraires';
import { caLigne, type ActiviteLue } from './tableauBord';
import { caTtcC, ttcCentimes } from '../../transaction/locationCa';

/**
 * 🔴🔴 (Arno, 15/12/2026) « VENTILATION VERSEMENT HONORAIRES » — la règle PURE : « la distinction entre "Compte bancaire transaction" et "Compte bancaire
 * gestion", pas entre locataire et propriétaire. Une ligne de chaque catégorie avec le cumul du mois en cours ». Les honoraires du LOCATAIRE vont sur
 * le compte choisi pour le locataire, ceux du PROPRIÉTAIRE sur le compte choisi pour le propriétaire ; « Compte non renseigné » seulement s'il a des
 * montants ; le Total est celui de « Locations du mois ». Données fictives.
 */
const ligne = (o: Partial<ActiviteLue>): ActiviteLue => ({
  id: 1, type: 'bail', dateSignature: '2026-12-01', libelleProprietaire: 'PROPRIÉTAIRE _TEST', libelleLocataire: 'LOCATAIRE _TEST', honoProprietaireHt: 0, honoLocataireHt: 0,
  primeSaisie: 0, mandatGestion: false, categoriePrime: 'logement', apporteurId: null, apporteurNom: null, apporteurTaux: null, commissionSaisie: null,
  negociateurId: null, negociateurLibelle: 'Nég', avecGestion: true, origineProprietaire: null, origineLocataire: null, loyerHc: null, charges: null,
  assurance: null, parking: false, vacanceJours: null, rattachement: 'rattache', origineContact: 'internet', primeMode: 'aucune', lotId: 10, bailId: 20,
  source: 'saisie', locataires: [], lots: [{ id: 10, libelle: 'Appartement — 1 rue _TEST Paris' }], ...o,
});
const comptes = (locataire: 'agence' | 'gestion' | null, proprietaire: 'agence' | 'gestion' | null) => ({ locataire, proprietaire, source: 'conditions' as const });
const lignePar = (v: ReturnType<typeof ventilationHonoraires>, c: string) => v.lignes.find((l) => l.compte === c);

/** Un mois : un dossier MIXTE, un dossier tout « gestion », un sans choix, un à moitié renseigné, un mandat de gestion seul (0 €). */
const MOIS: ActiviteLue[] = [
  ligne({ id: 1, honoLocataireHt: 500, honoProprietaireHt: 300, comptesHonoraires: comptes('agence', 'gestion'), libelleLocataire: 'MARTIN Léa' }),
  ligne({ id: 2, honoLocataireHt: 229.85, honoProprietaireHt: 416.67, comptesHonoraires: comptes('gestion', 'gestion'), lotId: 11, lots: [{ id: 11, libelle: 'Studio — 2 rue _TEST Paris' }] }),
  ligne({ id: 3, honoLocataireHt: 120, honoProprietaireHt: 80.5, source: 'import', bailId: null, lotId: null, lots: [] }),
  ligne({ id: 4, honoLocataireHt: 64.36, honoProprietaireHt: 100, comptesHonoraires: { locataire: 'agence', proprietaire: null, source: 'ligne' } }),
  ligne({ id: 5, type: 'gestion_seule', honoLocataireHt: 0, honoProprietaireHt: 0 }),
];

describe('🔴🔴 la ventilation du mois, compte par compte', () => {
  it('un dossier MIXTE (locataire → transaction, propriétaire → gestion) compte dans les DEUX lignes, chacune avec sa part', () => {
    const v = ventilationHonoraires([MOIS[0]]);
    expect(v.lignes.map((l) => [l.compte, l.dossiers.length, l.ht, l.ttcC])).toEqual([['agence', 1, 500, 60000], ['gestion', 1, 300, 36000]]);
    expect(lignePar(v, 'agence')!.dossiers[0]).toMatchObject({ id: 1, locataire: 'MARTIN Léa', proprietaire: 'PROPRIÉTAIRE _TEST', adresse: 'Appartement — 1 rue _TEST Paris',
      parts: [{ cote: 'locataire', ht: 500, ttcC: 60000 }], ht: 500, ttcC: 60000 });
    expect(lignePar(v, 'gestion')!.dossiers[0].parts).toEqual([{ cote: 'proprietaire', ht: 300, ttcC: 36000 }]);
    expect(lignePar(v, 'non_renseigne')).toBeUndefined();
    expect([lignePar(v, 'agence')!.part, lignePar(v, 'gestion')!.part]).toEqual([500 / 800, 300 / 800]);
  });

  it('les deux parts sur le même compte : UN dossier dans la ligne, ses deux parts ; « Dossiers » compte les dossiers DISTINCTS', () => {
    const v = ventilationHonoraires(MOIS);
    const gestion = lignePar(v, 'gestion')!;
    expect(gestion.dossiers.map((d) => [d.id, d.parts.map((p) => p.cote)])).toEqual([[1, ['proprietaire']], [2, ['locataire', 'proprietaire']]]);
    expect(gestion.dossiers.length).toBe(2);
    expect(lignePar(v, 'agence')!.dossiers.map((d) => d.id)).toEqual([1, 4]);
  });

  it('« Compte non renseigné » : SEULEMENT s’il y a des montants sans choix — le dossier sans choix, la part du propriétaire du dossier à moitié renseigné', () => {
    const v = ventilationHonoraires(MOIS);
    expect(v.lignes.map((l) => l.compte)).toEqual(['agence', 'gestion', 'non_renseigne']);
    expect(v.lignes.map((l) => l.libelle)).toEqual(['Compte bancaire transaction', 'Compte bancaire gestion', 'Compte non renseigné']);
    expect(lignePar(v, 'non_renseigne')!.dossiers.map((d) => [d.id, d.parts.map((p) => p.cote)])).toEqual([[3, ['locataire', 'proprietaire']], [4, ['proprietaire']]]);
    expect(lignePar(v, 'non_renseigne')!.dossiers[0].adresse).toBe('Bien non rattaché');
    // tout renseigné : la ligne n'existe pas ; une part à 0 € sans choix non plus
    expect(ventilationHonoraires([MOIS[0], MOIS[1]]).lignes.map((l) => l.compte)).toEqual(['agence', 'gestion']);
    const zero = ventilationHonoraires([ligne({ id: 9, honoLocataireHt: 0, honoProprietaireHt: 250, comptesHonoraires: comptes(null, 'gestion') })]);
    expect(zero.lignes.map((l) => [l.compte, l.dossiers.length])).toEqual([['agence', 0], ['gestion', 1]]);
  });

  it('un dossier sans honoraires (mandat de gestion seul) : sur aucun compte, compté au total des dossiers', () => {
    const v = ventilationHonoraires(MOIS);
    expect(v.sansHonoraires).toBe(1);
    expect(v.total.dossiers).toBe(5);
    expect(v.lignes.flatMap((l) => l.dossiers.map((d) => d.id))).not.toContain(5);
  });

  it('🔴 le TOTAL = celui de « Locations du mois » (HT et TTC, le même calcul sur les mêmes lignes) ; la somme des lignes de comptes l’égale', () => {
    const v = ventilationHonoraires(MOIS);
    // « Locations du mois » : `duMois.reduce((t, a) => t + caLigne(a), 0)` et `duMois.reduce((t, a) => t + caTtcC(a), 0)` (FeuilleDuMois)
    expect(v.total.ht).toBe(MOIS.reduce((t, a) => t + caLigne(a), 0));
    expect(v.total.ttcC).toBe(MOIS.reduce((t, a) => t + caTtcC(a), 0));
    expect(Math.abs(v.lignes.reduce((t, l) => t + l.ht, 0) - v.total.ht)).toBeLessThan(0.005);
    expect(v.lignes.reduce((t, l) => t + l.ttcC, 0)).toBe(v.total.ttcC);
    expect(v.lignes.reduce((t, l) => t + (l.part ?? 0), 0)).toBeCloseTo(1, 12);
  });

  it('le TTC d’une part : la règle du Suivi — propriétaire × 1,20 au centime, locataire = TTC de la ligne − celui du propriétaire (jamais un écart d’arrondi)', () => {
    const a = MOIS[1];
    const v = ventilationHonoraires([a]);
    const [loc, pro] = lignePar(v, 'gestion')!.dossiers[0].parts;
    expect(pro.ttcC).toBe(ttcCentimes(416.67));
    expect(loc.ttcC).toBe(caTtcC(a) - ttcCentimes(416.67));
    expect(loc.ttcC + pro.ttcC).toBe(caTtcC(a));
  });

  it('un mois vide : les deux comptes à 0, aucun « non renseigné », part « — »', () => {
    const v = ventilationHonoraires([]);
    expect(v.lignes.map((l) => [l.compte, l.dossiers.length, l.ht, l.part])).toEqual([['agence', 0, 0, null], ['gestion', 0, 0, null]]);
    expect(v.total).toEqual({ dossiers: 0, ht: 0, ttcC: 0 });
  });

  it('le bien d’un dossier : le lot de la ligne, sinon le bien principal du bail, sinon « Bien non rattaché »', () => {
    expect(adresseDuDossier({ lotId: 11, lots: [{ id: 10, libelle: 'A' }, { id: 11, libelle: 'B' }] })).toBe('B');
    expect(adresseDuDossier({ lotId: null, lots: [{ id: 12, libelle: 'Cave', annexeDe: 13 }, { id: 13, libelle: 'Appartement' }] })).toBe('Appartement');
    expect(adresseDuDossier({ lotId: null, lots: [] })).toBe('Bien non rattaché');
    expect(LIBELLE_COMPTE_VERSEMENT).toEqual({ agence: 'Compte bancaire transaction', gestion: 'Compte bancaire gestion', non_renseigne: 'Compte non renseigné' });
  });
});

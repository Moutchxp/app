import { describe, expect, it } from 'vitest';
import { estOccupationAnnexe, repartirLogementsDuLocataire, titreAnnexe, type LotOccupe } from './logementsDuLocataire';

/**
 * 🔴🔴 Arno (16/12/2026, 11h50) — « Il n'y a qu'un seul bien principal avec 2 annexes et le système affiche 3 cadres de logements alors qu'il n'y en a qu'un
 * seul avec ses annexes. […] un parking et une cave sont des annexes et non un logement. » La règle PURE des cadres de la fiche locataire.
 */
const lot = (lotId: number, x: Partial<LotOccupe> = {}): LotOccupe => ({ lotId, categorie: null, nature: null, typeBien: null, annexeDe: null, detachee: false, ...x });
const LOGEMENT = lot(1, { categorie: 'logement' });
const CAVE = lot(2, { categorie: 'cave', annexeDe: 1 });
const PARKING = lot(3, { categorie: 'parking', annexeDe: 1 });
const ids = (l: readonly LotOccupe[]) => l.map((o) => o.lotId);

describe('les cadres d’une liste d’occupations', () => {
  it('un logement + 2 annexes rattachées = UN cadre (les annexes dans le sien) ; le compteur compte 1 logement', () => {
    const r = repartirLogementsDuLocataire([PARKING, CAVE, LOGEMENT]);
    expect(ids(r.logements)).toEqual([1]);
    expect(ids(r.rangees)).toEqual([3, 2]);
    expect(r.annexes).toEqual([]);
  });
  it('une annexe DÉTACHÉE : rubrique « Ses annexes », cadre « Annexe · Cave » ; l’autre reste dans le cadre du logement', () => {
    const r = repartirLogementsDuLocataire([LOGEMENT, { ...CAVE, detachee: true }, PARKING]);
    expect(ids(r.logements)).toEqual([1]);
    expect(r.annexes.map((o) => [o.lotId, titreAnnexe(o)])).toEqual([[2, 'Annexe · Cave']]);
    expect(ids(r.rangees)).toEqual([3]);
  });
  it('une annexe louée SEULE (son logement n’est pas loué à ce locataire) : « Ses annexes », jamais « Ses logements »', () => {
    const r = repartirLogementsDuLocataire([PARKING]);
    expect(r.logements).toEqual([]);
    expect(r.annexes.map((o) => [o.lotId, titreAnnexe(o)])).toEqual([[3, 'Annexe · Parking']]);
  });
  it('le TYPE d’un lot cave / parking / box / garage / cellier fait une annexe, quel que soit le chemin : catégorie de l’application ou nature de l’import', () => {
    expect(estOccupationAnnexe(lot(4, { categorie: 'box' }))).toBe(true);
    expect(estOccupationAnnexe(lot(5, { nature: 'Garage', typeBien: 'Garage' }))).toBe(true);
    expect(estOccupationAnnexe(lot(6, { nature: 'Parking' }))).toBe(true);
    expect(estOccupationAnnexe(lot(7, { nature: 'Appartement', typeBien: 'Type 2' }))).toBe(false);
    expect(titreAnnexe(lot(5, { nature: 'Garage', typeBien: 'Garage' }))).toBe('Annexe · Garage');
    expect(titreAnnexe(lot(8, { categorie: 'autre' }))).toBe('Annexe · Autre');
    // un lot rattaché comme annexe est une annexe, même mal catégorisé (« logement ») : le lien le dit
    expect(estOccupationAnnexe(lot(9, { categorie: 'logement', annexeDe: 1 }))).toBe(true);
    // la catégorie saisie l'emporte sur la nature de l'import (la règle de `estLotAnnexe`, celle de la fiche propriétaire)
    expect(estOccupationAnnexe(lot(10, { categorie: 'logement', nature: 'Parking' }))).toBe(false);
  });
  it('les compteurs : deux logements et leurs annexes = 2 ; un garage à part = 1 annexe ; un lot hors gestion (sans fiche) reste un logement', () => {
    const autre = lot(20, { categorie: 'logement' }); const caveAutre = lot(21, { categorie: 'cave', annexeDe: 20 });
    const garage = lot(30, { nature: 'Garage' }); const horsGestion = lot(0, { lotId: null });
    const r = repartirLogementsDuLocataire([LOGEMENT, CAVE, PARKING, autre, caveAutre, garage, horsGestion]);
    expect(r.logements.length).toBe(3);
    expect(ids(r.logements)).toEqual([1, 20, null]);
    expect(ids(r.annexes)).toEqual([30]);
    expect(ids(r.rangees)).toEqual([2, 3, 21]);
  });
  it('aucune occupation : rien ; une liste vide ne plante pas', () => {
    expect(repartirLogementsDuLocataire([])).toEqual({ logements: [], annexes: [], rangees: [] });
  });
});

import { describe, expect, it } from 'vitest';
import {
  accordOccupe, compterLogementsEtAnnexes, estOccupationAnnexe, motLogementsEtAnnexes, motLotsOccupes, repartirLogementsDuLocataire, titreAnnexe,
  type LotOccupe,
} from './logementsDuLocataire';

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

/**
 * 🔴🔴 Arno (16/12/2026) — réponse 1 : la carte d'une annexe « doit s'intituler « Annexe · <type> » (Cave, Parking, Box, Garage, Cellier) et ne
 * jamais être présentée ni comptée comme un logement ». Le titre (une annexe « Autre » nommée : son nom) et les comptes de l'écran Historique.
 */
describe('le titre « Annexe · <type> » et les comptes qui ne rangent jamais une annexe parmi les logements', () => {
  it('chaque type : Cave, Parking, Box, Garage (nature de l’import), Cellier (une annexe « Autre » nommée) ; sans nom, « Autre »', () => {
    expect(titreAnnexe(lot(1, { categorie: 'cave' }))).toBe('Annexe · Cave');
    expect(titreAnnexe(lot(2, { categorie: 'parking' }))).toBe('Annexe · Parking');
    expect(titreAnnexe(lot(3, { categorie: 'box' }))).toBe('Annexe · Box');
    expect(titreAnnexe(lot(4, { nature: 'Garage', typeBien: 'Garage' }))).toBe('Annexe · Garage');
    expect(titreAnnexe(lot(5, { categorie: 'autre', nomAnnexe: 'Cellier' }))).toBe('Annexe · Cellier');
    expect(titreAnnexe(lot(6, { categorie: 'autre', nomAnnexe: '   ' }))).toBe('Annexe · Autre');
    // le nom ne vaut que pour une annexe « Autre » : une cave reste « Cave »
    expect(titreAnnexe(lot(7, { categorie: 'cave', nomAnnexe: 'Cellier' }))).toBe('Annexe · Cave');
    // rattaché comme annexe mais classé « logement » (donnée à reprendre) : « Annexe », jamais « Annexe · Logement »
    expect(titreAnnexe(lot(8, { categorie: 'logement', annexeDe: 1 }))).toBe('Annexe');
    expect(titreAnnexe(lot(9, { nature: 'Appartement', typeBien: 'Type 2', annexeDe: 1 }))).toBe('Annexe');
  });
  it('« 1 logement », « 2 logements et 1 annexe », « 2 annexes » ; l’accord de « occupé »', () => {
    expect(motLogementsEtAnnexes(1, 0)).toBe('1 logement');
    expect(motLogementsEtAnnexes(3, 0)).toBe('3 logements');
    expect(motLogementsEtAnnexes(1, 2)).toBe('1 logement et 2 annexes');
    expect(motLogementsEtAnnexes(2, 1)).toBe('2 logements et 1 annexe');
    expect(motLogementsEtAnnexes(0, 1)).toBe('1 annexe');
    expect(motLogementsEtAnnexes(0, 2)).toBe('2 annexes');
    expect(motLogementsEtAnnexes(0, 0)).toBe('0 logement');
    expect([accordOccupe(1, 0), accordOccupe(2, 0), accordOccupe(0, 1), accordOccupe(0, 2), accordOccupe(1, 2)])
      .toEqual(['occupé', 'occupés', 'occupée', 'occupées', 'occupés']);
  });
  it('les lots DISTINCTS : deux baux du même logement = 1 logement ; le titre d’annexe fait l’annexe', () => {
    expect(compterLogementsEtAnnexes([
      { cle: 'L', annexe: null }, { cle: 'C', annexe: 'Annexe · Cave' }, { cle: 'P', annexe: 'Annexe · Parking' }, { cle: 'L', annexe: null },
    ])).toEqual({ logements: 1, annexes: 2 });
    expect(compterLogementsEtAnnexes([{ cle: 'A' }, { cle: 'B' }])).toEqual({ logements: 2, annexes: 0 });
    expect(compterLogementsEtAnnexes([])).toEqual({ logements: 0, annexes: 0 });
  });
  it('le mot devant la liste des lots occupés suit la liste', () => {
    expect(motLotsOccupes([{ annexe: null }, {}])).toBe('Logements occupés :');
    expect(motLotsOccupes([{ annexe: null }, { annexe: 'Annexe · Cave' }])).toBe('Logements et annexes occupés :');
    expect(motLotsOccupes([{ annexe: 'Annexe · Garage' }])).toBe('Annexes occupées :');
  });
});

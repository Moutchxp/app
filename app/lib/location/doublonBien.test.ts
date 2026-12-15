import { describe, expect, it, vi } from 'vitest';
import { estDoublon, natureDoublon, phraseDoublon } from './doublonBien';
import { etageDeLaSaisie, pastillesBien } from '../gestion/pastillesBien';

vi.mock('server-only', () => ({}));

/** 🔴 Arno (21/10/2026) — l'anti-doublon de « Nouveau bien » : même propriétaire, même adresse normalisée, même étage, même porte. */
describe('estDoublon', () => {
  const B = { adresse: '25 Rue Henri Barbusse', commune: 'GENNEVILLIERS', etage: '4', porte: 'C43', categorie: 'logement' };
  it('même adresse (accents, casse, ponctuation), même étage, même porte → doublon', () => {
    expect(estDoublon(B, { adresse: '25 rue Henri-Barbusse', commune: 'Gennevilliers', etage: '4 ', porte: 'c43', categorie: 'logement' })).toBe(true);
    expect(estDoublon({ ...B, etage: 'RDC' }, { ...B, etage: '0' })).toBe(true);
  });
  it('autre étage, autre porte, autre adresse, ou catégorie différente (logement / cave) → pas un doublon', () => {
    expect(estDoublon(B, { ...B, etage: '5' })).toBe(false);
    expect(estDoublon(B, { ...B, porte: 'C44' })).toBe(false);
    expect(estDoublon(B, { ...B, adresse: '27 rue Royer Bendélé' })).toBe(false);
    expect(estDoublon(B, { ...B, categorie: 'cave' })).toBe(false);
  });
  it('un bien importé sans catégorie, sans étage ni porte, à la même adresse : doublon d’un nouveau bien sans étage ni porte', () => {
    expect(estDoublon({ ...B, etage: null, porte: null }, { adresse: '25 RUE HENRI BARBUSSE', commune: 'GENNEVILLIERS', etage: null, porte: null, categorie: null })).toBe(true);
    expect(estDoublon({ ...B, adresse: '' , commune: '' }, { ...B, adresse: '', commune: '' })).toBe(false);
  });
  it('la phrase dit l’adresse, l’étage et la porte', () => {
    expect(phraseDoublon({ ...B, id: 436 })).toBe('Un bien de ce propriétaire existe déjà au 25 Rue Henri Barbusse, GENNEVILLIERS (étage 4, porte C43).');
  });
});

/* 🔴🔴 (Arno, 15/12/2026, 14h10) « quand je tape mon nom, j'ai maintenant 2 biens pour la même adresse alors que je n'ai qu'un seul bien à cette adresse […] ajoute
   un contrôle qui empêche d'en créer un nouveau (même propriétaire, même adresse normalisée, même lot/étage) avec avertissement à l'écran ». LA CAUSE : un étage
   inconnu sur le bien importé (lot 27) comptait comme une différence avec l'étage saisi (2) du bien créé le 05/12/2026 (lot 673). */
describe('🔴🔴 (Arno, 15/12/2026) natureDoublon : CERTAIN (refusé), POSSIBLE (l’avertissement), ou un autre bien', () => {
  const IMPORTE = { adresse: '7 avenue de l\'Union', commune: 'ASNIERES SUR SEINE', etage: null, porte: null, categorie: 'logement', numLotCopro: null };
  const CREE = { adresse: '7 Avenue de l’Union', commune: 'ASNIÈRES-SUR-SEINE', etage: '2', porte: null, categorie: 'logement', numLotCopro: null };
  const B = { adresse: '25 Rue Henri Barbusse', commune: 'GENNEVILLIERS', etage: '4', porte: 'C43', categorie: 'logement' };
  it('LE CAS D’ARNO : le bien importé sans étage, le nouveau au 2e — doublon POSSIBLE (avant : rien n’était dit)', () => {
    expect(natureDoublon(CREE, IMPORTE)).toBe('possible');
    expect(estDoublon(CREE, IMPORTE)).toBe(true);
    expect(phraseDoublon({ ...IMPORTE, id: 27 })).toBe('Un bien de ce propriétaire existe déjà au 7 avenue de l\'Union, ASNIERES SUR SEINE (ni étage, ni porte, ni lot connus).');
  });
  it('CERTAIN : le même n° de lot (connu des deux côtés), ou le même étage ET la même porte ; sa phrase', () => {
    expect(natureDoublon({ ...CREE, numLotCopro: '12' }, { ...IMPORTE, numLotCopro: 'lot n° 12' })).toBe('certain');
    expect(natureDoublon(B, { ...B, adresse: '25 rue Henri-Barbusse' })).toBe('certain');
    expect(phraseDoublon({ ...B, numLotCopro: '7', id: 436 }, 'certain')).toBe('Ce propriétaire a déjà ce bien : 25 Rue Henri Barbusse, GENNEVILLIERS (lot n° 7, étage 4, porte C43).');
  });
  it('un AUTRE bien du même immeuble : un autre lot, un autre étage, une autre porte (connus des deux côtés) ; une autre famille ; un box est un parking', () => {
    expect(natureDoublon({ ...CREE, numLotCopro: '12' }, { ...IMPORTE, numLotCopro: '13', etage: '2' })).toBeNull();
    expect(natureDoublon(CREE, { ...IMPORTE, etage: '3' })).toBeNull();
    expect(natureDoublon({ ...CREE, porte: 'A' }, { ...IMPORTE, porte: 'B' })).toBeNull();
    expect(natureDoublon(CREE, { ...IMPORTE, categorie: 'parking' })).toBeNull();
    expect(natureDoublon({ ...CREE, categorie: 'parking' }, { ...IMPORTE, categorie: 'box' })).toBe('possible');
    expect(natureDoublon(CREE, { ...IMPORTE, categorie: null })).toBe('possible');
  });
});

describe('🔴🔴 (Arno, 15/12/2026) bienExistantPareil : un CERTAIN d’abord ; la famille d’un bien importé, par sa nature', () => {
  it('le certain l’emporte sur un possible ; un parking importé (« Garage ») n’est pas comparé à un logement', async () => {
    vi.doMock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
    const { bienExistantPareil } = await import('./creationBienRepo');
    const q = vi.fn(async () => ({ rows: [
      { id: '20', adresse: '7 avenue de l\'Union', commune: 'ASNIERES SUR SEINE', etage: null, porte: null, categorie: null, nature: 'Parking', type_bien: 'Garage', num_lot_copro: null },
      { id: '27', adresse: '7 avenue de l\'Union', commune: 'ASNIERES SUR SEINE', etage: null, porte: null, categorie: null, nature: 'Appartement', type_bien: 'Type 2', num_lot_copro: null },
      { id: '30', adresse: '7 avenue de l\'Union', commune: 'ASNIERES SUR SEINE', etage: '2', porte: 'B', categorie: 'logement', nature: null, type_bien: null, num_lot_copro: null }], rowCount: 3 }));
    const nouveau = { adresse: '7 Avenue de l’Union', commune: 'ASNIÈRES-SUR-SEINE', etage: '2', porte: 'B', categorie: 'logement' };
    expect(await bienExistantPareil(q as never, [144], nouveau)).toMatchObject({ id: 30, nature: 'certain' });
    expect(await bienExistantPareil(q as never, [144], { ...nouveau, porte: null })).toMatchObject({ id: 27, nature: 'possible' });
    expect(await bienExistantPareil(q as never, [144], { ...nouveau, categorie: 'parking', etage: null, porte: null })).toMatchObject({ id: 20, nature: 'possible' });
  });
});


describe('pastilles d’un bien créé dans la Location (sans nature ni type WIPPIMMO)', () => {
  it('le logement : « Logement · 1 pièce · 4e étage » ; sa cave : « Cave · Étage -2 » — plus jamais deux cartes muettes', () => {
    expect(pastillesBien({ nature: null, typeBien: null, categorie: 'logement', nombrePieces: 1, etageSaisi: '4' })).toEqual(['Logement', '1 pièce', '4e étage']);
    expect(pastillesBien({ nature: null, typeBien: null, categorie: 'cave', nombrePieces: 2, etageSaisi: '-2' })).toEqual(['Cave', 'Étage -2']);
  });
  it('un bien WIPPIMMO : rien ne change (la nature l’emporte, la catégorie n’est pas ajoutée)', () => {
    expect(pastillesBien({ nature: 'Appartement', typeBien: 'Type 2', categorie: 'logement', etageSaisi: '3' })).toEqual(['Appartement', '2 pièces', '3e étage']);
    expect(pastillesBien({ nature: 'Appartement', typeBien: 'Type 2' })).toEqual(['Appartement', '2 pièces']);
  });
  it('etageDeLaSaisie : nombres, RDC ; le reste → null', () => {
    expect([etageDeLaSaisie('4'), etageDeLaSaisie('-2'), etageDeLaSaisie('RDC'), etageDeLaSaisie('rez-de-chaussée'), etageDeLaSaisie('4e'), etageDeLaSaisie(null)])
      .toEqual([4, -2, 0, 0, null, null]);
  });
});

describe('bienExistantPareil (côté serveur, dans la transaction verrouillée)', () => {
  it('cherche parmi les biens EN PORTEFEUILLE des propriétaires (titulaire ou lien en cours) et rend le premier pareil', async () => {
    vi.doMock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
    const { bienExistantPareil } = await import('./creationBienRepo');
    const appels: { sql: string; params: unknown[] }[] = [];
    const q = vi.fn(async (sql: string, params: unknown[]) => {
      appels.push({ sql: sql.replace(/\s+/g, ' '), params });
      return { rows: [{ id: '315', adresse: '27 rue Royer Bendélé', commune: 'GENNEVILLIERS', etage: null, porte: null, categorie: null },
        { id: '436', adresse: '25 Rue Henri Barbusse', commune: 'GENNEVILLIERS', etage: '4', porte: 'C43', categorie: 'logement' }], rowCount: 2 };
    });
    const r = await bienExistantPareil(q as never, [49], { adresse: '25 rue Henri Barbusse', commune: 'Gennevilliers', etage: '4', porte: 'C43', categorie: 'logement' });
    expect(r).toMatchObject({ id: 436 });
    expect(appels[0].params).toEqual([[49]]);
    expect(appels[0].sql).toContain('lp.jusqu_a IS NULL');
    expect(appels[0].sql).toContain('lo.sorti_portefeuille_le IS NULL');
    expect(await bienExistantPareil(q as never, [49], { adresse: '25 rue Henri Barbusse', commune: 'Gennevilliers', etage: '5', porte: 'C51', categorie: 'logement' })).toBeNull();
  });
});

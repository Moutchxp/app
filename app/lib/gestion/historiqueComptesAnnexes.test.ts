import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * 🔴🔴 Arno (16/12/2026) — une annexe ne doit « jamais être présentée ni comptée comme un logement » ; et, au lot du 11h50, « partout où « ses
 * logements » sont comptés ou affichés ». L'écran Historique d'une fiche (propriétaire, locataire) écrivait « 3 logements en gestion », « 3 logements
 * occupés », la cave et le parking comptés en logements. Ce qui est tenu ici :
 *   ① le compte « 1 logement et 2 annexes en gestion / occupés », et chaque lot annexe porte son titre « Annexe · Cave » ;
 *   ② la SÉLECTION des mails ne change pas : un propriétaire couvre toujours TOUS ses lots, annexes comprises ;
 *   ③ une base sans les colonnes (catégorie, nom d'annexe, lien) lit `NULL` et ne tombe pas.
 * Base simulée : rien n'est lu ni écrit pour de vrai. Assertions sur le comportement et des fragments de SQL (AGENTS.md).
 */
const queryMock = vi.fn();
vi.mock('../db/client', () => ({ query: (...a: unknown[]) => queryMock(...a) }));
vi.mock('./schema', () => ({
  deplacementsDeMailsDisponibles: () => Promise.resolve(false),
  horsGestionDisponible: () => Promise.resolve(false),
  rattachementsDisponibles: () => Promise.resolve(true),
  nomUsageDisponible: () => Promise.resolve(false),
  depotsDriveDisponibles: () => Promise.resolve(false),
  pieceIntegreeDisponible: () => Promise.resolve(false),
}));
vi.mock('./coordonneeVivante', () => ({ conditionCoordonneeVivante: () => Promise.resolve('') }));
// « par les échanges » : les personnes de la fiche (couple, indivision) — seule cette lecture est simulée
vi.mock('./annuaireRepo', async (importOriginal) => ({ ...(await importOriginal<typeof import('./annuaireRepo')>()), idsCoproprietaires: async () => [49] }));

import { etendreCible } from './historiqueRepo';
import { FILTRES_VIDES, type FiltresHistorique } from './historique';
import { oublierSchemaLocation } from '../location/sondeLocation';

const lieu = { adresse: '12 Rue De L’Abreuvoir', cp: '92400', commune: 'COURBEVOIE' };
// le cas du 16/12 : un logement, sa cave et son parking (« Nouveau bien »), plus un garage de l'import et un cellier (« Autre » nommée)
const LOTS = [
  { cle: 'L1', ...lieu, nature: null, type_bien: null, categorie: 'logement', nom_annexe: null, annexe_de: null },
  { cle: 'L2', ...lieu, nature: null, type_bien: null, categorie: 'cave', nom_annexe: null, annexe_de: '10' },
  { cle: 'L3', ...lieu, nature: null, type_bien: null, categorie: 'parking', nom_annexe: null, annexe_de: '10' },
  { cle: 'L4', adresse: '3 rue des Garages', cp: '92400', commune: 'COURBEVOIE', nature: 'Garage', type_bien: 'Garage', categorie: null, nom_annexe: null, annexe_de: null },
  { cle: 'L5', ...lieu, nature: null, type_bien: null, categorie: 'autre', nom_annexe: 'Cellier', annexe_de: '10' },
];
const occ = (l: (typeof LOTS)[number], depuis: string | null, jusqua: string | null) => ({ ...l, prop: 'P49', depuis, jusqua });
let colonnes: boolean;
let occupations: unknown[];
let sqls: string[];
beforeEach(() => {
  oublierSchemaLocation();
  colonnes = true; sqls = [];
  occupations = [occ(LOTS[0], '2026-12-15', null), occ(LOTS[1], '2026-12-15', null), occ(LOTS[2], '2026-12-15', null)];
  queryMock.mockReset();
  queryMock.mockImplementation(async (sql: string) => {
    sqls.push(sql);
    if (sql.includes('information_schema.columns')) return { rows: [{ n: colonnes ? 1 : 0 }] };
    if (sql.includes('FROM gestion_annuaire_locataire')) return { rows: [{ id: '549', nom: 'LOCATAIRE Essai', absent: false }] };
    if (sql.includes('FROM gestion_annuaire_occupation')) return { rows: occupations };
    // une base sans les colonnes ne les rend pas
    if (sql.includes('FROM gestion_annuaire_lot')) return { rows: colonnes ? LOTS : LOTS.map(({ categorie: _c, nom_annexe: _n, annexe_de: _a, ...r }) => r) };
    if (sql.includes('FROM gestion_annuaire_proprietaire')) return { rows: [{ id: '49', nom_complet: 'PROPRIETAIRE Essai', absent: false }] };
    return { rows: [] };
  });
});
const filtres = (o: Partial<FiltresHistorique>): FiltresHistorique => ({ ...FILTRES_VIDES, ...o });
const etendre = async (sorte: 'locataire' | 'proprietaire', o: Partial<FiltresHistorique> = {}) => {
  const r = await etendreCible({ sorte, cle: sorte === 'locataire' ? 'T549' : 'P49', id: null }, filtres(o));
  if (r.etat !== 'ok') throw new Error(r.etat);
  return r.data;
};
const plat = (s: string) => s.replace(/\s+/g, ' ');

describe('l’historique d’un LOCATAIRE : ses annexes comptées en annexes', () => {
  it('① le cas du 16/12 (un logement, sa cave, son parking) : « 1 logement et 2 annexes occupés », chaque annexe avec son titre', async () => {
    const c = await etendre('locataire');
    expect(c.sousTitre).toBe('1 logement et 2 annexes occupés');
    expect(c.occupations.map((o) => [o.cle, o.annexe])).toEqual([['L1', null], ['L2', 'Annexe · Cave'], ['L3', 'Annexe · Parking']]);
    // les tranches ne changent pas : chaque lot sur SA période
    expect(c.occupations.map((o) => [o.cle, o.depuis, o.jusqua])).toEqual([['L1', '2026-12-15', null], ['L2', '2026-12-15', null], ['L3', '2026-12-15', null]]);
    const sql = plat(sqls.find((s) => s.includes('FROM gestion_annuaire_occupation')) ?? '');
    expect(sql).toContain('lo.categorie AS categorie');
    expect(sql).toContain('lo.nom_annexe AS nom_annexe');
    expect(sql).toContain('FROM gestion_lot_annexe ax WHERE ax.annexe_id = lo.id');
  });
  it('seulement un garage : « 1 annexe occupée » ; deux : « 2 annexes occupées » ; deux baux du même logement : « 1 logement occupé »', async () => {
    occupations = [occ(LOTS[3], '2024-01-01', null)];
    expect((await etendre('locataire')).sousTitre).toBe('1 annexe occupée');
    occupations = [occ(LOTS[3], '2024-01-01', null), occ(LOTS[1], '2024-01-01', '2025-01-01')];
    expect((await etendre('locataire')).sousTitre).toBe('2 annexes occupées');
    occupations = [occ(LOTS[0], '2025-01-01', null), occ(LOTS[0], '2020-01-01', '2024-12-31')];
    expect((await etendre('locataire')).sousTitre).toBe('1 logement occupé');
  });
  it('aucun lot : la phrase d’avant', async () => {
    occupations = [];
    expect((await etendre('locataire')).sousTitre).toBe('aucun logement connu pour cette personne');
  });
});

describe('l’historique d’un PROPRIÉTAIRE : ses annexes comptées en annexes, ses mails toujours tous', () => {
  it('« 1 logement et 4 annexes en gestion » ; « Annexe · Cave / Parking / Garage / Cellier »', async () => {
    const c = await etendre('proprietaire', { avecLogements: true });
    expect(c.sousTitre).toBe('1 logement et 4 annexes en gestion');
    expect(c.logementsDuProprietaire.map((l) => [l.cle, l.annexe])).toEqual([
      ['L1', null], ['L2', 'Annexe · Cave'], ['L3', 'Annexe · Parking'], ['L4', 'Annexe · Garage'], ['L5', 'Annexe · Cellier'],
    ]);
    // ② la sélection des mails ne change pas : TOUS ses lots, annexes comprises
    expect(c.lots).toEqual(['L1', 'L2', 'L3', 'L4', 'L5']);
  });
  it('par les échanges : le même compte', async () => {
    queryMock.mockImplementation(async (sql: string) => {
      if (sql.includes('information_schema.columns')) return { rows: [{ n: 1 }] };
      if (sql.includes('FROM gestion_annuaire_lot')) return { rows: LOTS.slice(0, 3) };
      if (sql.includes('FROM gestion_annuaire_proprietaire')) return { rows: [{ id: '49', nom_complet: 'PROPRIETAIRE Essai', absent: false }] };
      return { rows: [] };
    });
    const c = await etendre('proprietaire', { echanges: true });
    expect(c.sousTitre).toBe('1 logement et 2 annexes en gestion');
  });
});

describe('③ une base plus ancienne que le code', () => {
  it('sans les colonnes : `NULL` lu, rien ne tombe ; un lot sans type connu reste un logement, un garage de l’import reste une annexe', async () => {
    colonnes = false;
    const c = await etendre('proprietaire', { avecLogements: true });
    const sql = plat(sqls.find((s) => s.includes('FROM gestion_annuaire_lot lo')) ?? '');
    expect(sql).toContain('NULL::text AS categorie');
    expect(sql).not.toContain('gestion_lot_annexe');
    // seule la nature de l'import dit le type : le garage est une annexe, les lots de l'application sans catégorie restent des logements
    expect(c.sousTitre).toBe('4 logements et 1 annexe en gestion');
    expect(c.lots).toEqual(['L1', 'L2', 'L3', 'L4', 'L5']);
  });
});

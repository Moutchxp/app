import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 Arno (13/12/2026) — « Il faut pouvoir le faire pour tous les biens que l'on rentre (chaque bien indépendamment, avec un taux par défaut à
 * 4,5 % HT). » La ligne « Taux de gestion » de la fiche — lecture et enregistrement — sur une base EN MÉMOIRE qui répond aux requêtes émises :
 * les VRAIES fonctions tournent (dont `enregistrerConditions`, la carte « Loyer de départ et taux de gestion »), seules les lignes sont simulées.
 * On vérifie le COMPORTEMENT (lignes ajoutées, journal, taux relu), jamais la forme d'une requête. ══
 */
const { base, repondre, remettre } = vi.hoisted(() => {
  type Occ = { id: number; lot: number; locataire: number; bail: number | null; entree: string | null; sortie: string | null };
  type Cond = { id: number; bail: number | null; occupation: number | null; loyer: string | null; provisions: string | null; taux: string; base: string; saisi: number; par: string };
  type TauxBien = { id: number; lot: number; taux: string; base: string; motif: string | null; saisi: number; par: string };
  type Journal = { entite: string; entiteId: number; action: string; avant: string | null; apres: string | null; commentaire: string; par: string };
  type Statut = { statut: string; suitLot: { id: number; adresse: string | null; commune: string | null } | null };
  const base = { occupations: [] as Occ[], conditions: [] as Cond[], tauxBien: [] as TauxBien[], journal: [] as Journal[], statuts: new Map<number, Statut>(), horloge: 0,
    carte: [] as unknown[] };
  const remettre = (): void => {
    base.occupations = []; base.conditions = []; base.tauxBien = []; base.journal = []; base.statuts = new Map(); base.horloge = 0; base.carte = [];
  };
  const occ = (id: unknown): Occ | undefined => base.occupations.find((o) => o.id === Number(id));
  const derniereCond = (o: Occ): Cond | undefined =>
    [...base.conditions].filter((c) => (o.bail !== null ? c.bail === o.bail : c.occupation === o.id)).sort((a, b) => b.id - a.id)[0];
  const parEntree = (a: Occ, b: Occ): number => (b.entree ?? '').localeCompare(a.entree ?? '') || b.id - a.id;
  const repondre = (brut: string, p: unknown[]): unknown[] => {
    const sql = brut.replace(/\s+/g, ' ');
    if (sql.includes('FROM gestion_honoraires_reglage')) return [{ taux_defaut_ht: '4.5', base_defaut: 'cc' }];
    if (sql.includes("cle = 'tva_honoraires'")) return [];
    if (sql.includes('o.sortie IS NULL') && sql.includes('o.lot_id = $1')) {
      return base.occupations.filter((o) => o.lot === Number(p[0]) && o.sortie === null).sort(parEntree).slice(0, 1).map((o) => ({ id: String(o.id) }));
    }
    // la lecture groupée de la carte « Loyer de départ et taux de gestion » : la ligne préparée par le test
    if (sql.includes('AS taux_precedent')) return base.carte;
    if (sql.includes('AS bien_plus_recent') && sql.includes('AS precedent_le')) {
      const lot = Number(p[0]);
      const sauf = p[1] === undefined ? null : occ(p[1]) ?? null;
      const autres = base.occupations.filter((o) => o.lot === lot && (sauf === null || (o.id !== sauf.id && o.bail !== sauf.bail))).sort(parEntree);
      const pr = autres.map(derniereCond).find((c) => c !== undefined);
      const bien = [...base.tauxBien].filter((t) => t.lot === lot).sort((a, b) => b.id - a.id)[0];
      return [{ precedent: pr?.taux ?? null, precedent_le: pr === undefined ? null : String(pr.saisi), wippimmo: null,
        bien_taux: bien?.taux ?? null, bien_base: bien?.base ?? null, bien_plus_recent: bien !== undefined && (pr === undefined || bien.saisi >= pr.saisi) }];
    }
    // l'entrée du locataire (`ecrireLoyerDans`) : les conditions déjà posées sur cette location, s'il y en a
    if (sql.includes('AS base_actuelle')) {
      const o = occ(p[0]); const c = o === undefined ? undefined : derniereCond(o);
      return [{ actuel: c?.taux ?? null, base_actuelle: c?.base ?? null }];
    }
    if (sql.includes('SELECT c.loyer_hc::text, c.provisions::text, c.taux_gestion_ht::text AS taux, c.base')) {
      const o = occ(p[0]); const c = o === undefined ? undefined : derniereCond(o);
      return c === undefined ? [] : [{ loyer_hc: c.loyer, provisions: c.provisions, taux: c.taux, base: c.base }];
    }
    if (sql.startsWith('SELECT locataire_id::text, lot_id::text')) {
      const o = occ(p[0]);
      return o === undefined ? [] : [{ locataire_id: String(o.locataire), lot_id: String(o.lot), bail_id: o.bail === null ? null : String(o.bail) }];
    }
    if (sql.startsWith('SELECT loyer_hc::text, provisions::text, taux_gestion_ht::text AS taux, base FROM gestion_location_conditions')) {
      const c = [...base.conditions].filter((x) => (sql.includes('WHERE bail_id = $1') ? x.bail === Number(p[0]) : x.occupation === Number(p[0]))).sort((a, b) => b.id - a.id)[0];
      return c === undefined ? [] : [{ loyer_hc: c.loyer, provisions: c.provisions, taux: c.taux, base: c.base }];
    }
    if (sql.startsWith('INSERT INTO gestion_location_conditions')) {
      const parBail = sql.includes('(bail_id,');
      base.conditions.push({ id: base.conditions.length + 1, bail: parBail ? Number(p[0]) : null, occupation: parBail ? null : Number(p[0]),
        loyer: p[1] === null ? null : String(p[1]), provisions: p[2] === null ? null : String(p[2]), taux: String(p[3]), base: String(p[4]), saisi: ++base.horloge, par: String(p[6]) });
      return [];
    }
    if (sql.startsWith('INSERT INTO gestion_lot_taux_gestion')) {
      base.tauxBien.push({ id: base.tauxBien.length + 1, lot: Number(p[0]), taux: String(p[1]), base: String(p[2]), motif: p[3] as string | null, saisi: ++base.horloge, par: String(p[5]) });
      return [];
    }
    if (sql.startsWith('INSERT INTO gestion_journal')) {
      const m = /VALUES \('(\w+)', \$1, '(\w+)'/.exec(sql);
      base.journal.push({ entite: m?.[1] ?? '?', entiteId: Number(p[0]), action: m?.[2] ?? '?', avant: p[1] as string | null, apres: p[2] as string | null,
        commentaire: String(p[3]), par: String(p[5]) });
      return [];
    }
    throw new Error(`requête inattendue : ${sql.slice(0, 160)}`);
  };
  return { base, repondre, remettre };
});

vi.mock('server-only', () => ({}));
vi.mock('../db/client', () => {
  const q = (sql: string, p?: unknown[]) => Promise.resolve({ rows: repondre(sql, p ?? []) });
  return { query: q, withTransaction: (f: (x: typeof q) => unknown) => f(q) };
});
vi.mock('../gestion/schema', () => ({ honorairesGestionDisponible: async () => true, annuaireModifiableDisponible: async () => true }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
vi.mock('./bailRepo', () => ({
  bailDisponible: async () => true,
  sqlConditionsDe: (x: string, o: string) => `(${x}.bail_id = ${o}.bail_id OR (${o}.bail_id IS NULL AND ${x}.occupation_id = ${o}.id))`,
}));
vi.mock('../gestion/statutBienRepo', () => ({ lireStatutBien: async (id: number) => base.statuts.get(id) ?? null }));
vi.mock('../gestion/traceJournal', () => ({ colonnesTrace: async () => ({ colonnes: '', marques: '', valeurs: [] }), traceCourante: () => null }));

import { enregistrerTauxDuBien, lireLigneTauxGestion } from './ligneTauxGestionRepo';
import { ecrireTauxALaCreation, propositionDuBien, tauxGestionParDefaut } from './tauxGestionBienRepo';
import { libelleTauxGestion, mentionOrigineTaux } from './tauxGestionBien';
import { query } from '../db/client';
import { locationsAffichees } from '../gestion/honorairesGestionRepo';
import { ecrireLoyerDans } from './loyerEntreeRepo';

const ARNO = { id: 1, libelle: 'Arno Jorel' };
const enGestion = { statut: 'en_gestion', suitLot: null };

beforeEach(() => {
  remettre();
  // A = le logement ROFFI (bail en cours, 1 215 + 85, 4,5 %) ; B = un autre bien loué ; C = un bien en gestion SANS locataire ;
  // D = un bien en location seule ; E = l'annexe rattachée de A.
  base.statuts.set(10, enGestion); base.statuts.set(20, enGestion); base.statuts.set(30, enGestion);
  base.statuts.set(40, { statut: 'location_seule', suitLot: null });
  base.statuts.set(41, { statut: 'en_gestion', suitLot: { id: 10, adresse: '18 Rue _TEST Sébastopol', commune: 'COURBEVOIE' } });
  base.occupations.push({ id: 100, lot: 10, locataire: 500, bail: 1000, entree: '2026-12-01', sortie: null });
  base.occupations.push({ id: 200, lot: 20, locataire: 600, bail: 2000, entree: '2026-06-01', sortie: null });
  base.conditions.push({ id: 1, bail: 1000, occupation: null, loyer: '1215', provisions: '85', taux: '4.5', base: 'cc', saisi: ++base.horloge, par: 'saisie' });
  base.conditions.push({ id: 2, bail: 2000, occupation: null, loyer: '900', provisions: '50', taux: '4.5', base: 'cc', saisi: ++base.horloge, par: 'saisie' });
});

describe('🔴🔴 la ligne « Taux de gestion » : affichée avec le montant mensuel', () => {
  it('un bien loué : le taux du bail en cours (la source des tableaux) et ses honoraires du mois', async () => {
    const l = await lireLigneTauxGestion(10);
    expect(l).toMatchObject({ gere: true, annexeDe: null, modifiable: true, taux: { tauxHt: 4.5, base: 'cc', origine: 'bail', loue: true, loyerHc: 1215, provisions: 85 } });
    expect(libelleTauxGestion(l!.taux!)).toBe('4,5 % HT — sur charges comprises — soit 58,50 € HT / mois');
  });

  it('un bien non géré : pas de ligne (« gere: false ») ; une annexe rattachée : « sans objet », son logement nommé', async () => {
    expect(await lireLigneTauxGestion(40)).toEqual({ gere: false, annexeDe: null, taux: null, modifiable: false });
    expect(await lireLigneTauxGestion(41)).toEqual({ gere: true, annexeDe: { id: 10, libelle: '18 Rue _TEST Sébastopol, COURBEVOIE' }, taux: null, modifiable: false });
  });
});

describe('🔴🔴 la modification : journalisée, ancienne valeur gardée, par le chemin de la carte', () => {
  it('ROFFI 4,5 → 4,16 % HT : une ligne de conditions AJOUTÉE (loyer et provisions repris), l’ancienne gardée ; relue : 54,08 € HT / mois', async () => {
    const r = await enregistrerTauxDuBien(10, { tauxHt: '4,16', base: 'cc' }, ARNO, 'à « Modifier le bien »');
    expect(r).toEqual({ etat: 'ok', data: { change: true, avant: '4,5 % HT — sur charges comprises', apres: '4,16 % HT — sur charges comprises' } });
    expect(base.conditions.filter((c) => c.bail === 1000).map((c) => [c.loyer, c.provisions, c.taux, c.base, c.par]))
      .toEqual([['1215', '85', '4.5', 'cc', 'saisie'], ['1215', '85', '4.16', 'cc', 'Arno Jorel']]);
    expect(libelleTauxGestion((await lireLigneTauxGestion(10))!.taux!)).toBe('4,16 % HT — sur charges comprises — soit 54,08 € HT / mois');
  });

  it('le journal : celui de la carte (sur le locataire) ET la ligne de l’Historique du bien — qui, avant → après', async () => {
    await enregistrerTauxDuBien(10, { tauxHt: '4,16', base: 'cc' }, ARNO, 'à « Modifier le bien »');
    expect(base.journal).toEqual([
      { entite: 'annuaire', entiteId: 500, action: 'annuaire_conditions_location', avant: 'loyer 1215 HC + provisions 85 · taux 4.5 % HT · base cc',
        apres: 'loyer 1215 HC + provisions 85 · taux 4.16 % HT · base cc', commentaire: 'conditions de la location 100 (lot 10) : loyer de départ et taux de gestion', par: 'Arno Jorel' },
      { entite: 'annuaire_lot', entiteId: 10, action: 'location_encart_modifie', avant: 'Taux de gestion : 4,5 % HT — sur charges comprises',
        apres: 'Taux de gestion : 4,16 % HT — sur charges comprises', commentaire: 'Mandat — Taux de gestion : 4,5 % HT — sur charges comprises → 4,16 % HT — sur charges comprises',
        par: 'Arno Jorel' },
    ]);
  });

  it('un bien ne modifie JAMAIS le taux d’un autre', async () => {
    await enregistrerTauxDuBien(10, { tauxHt: '4,16', base: 'cc' }, ARNO, 'à « Modifier le bien »');
    expect(base.conditions.filter((c) => c.bail === 2000).map((c) => c.taux)).toEqual(['4.5']);
    expect((await lireLigneTauxGestion(20))!.taux).toMatchObject({ tauxHt: 4.5, origine: 'bail' });
    expect(base.journal.every((j) => j.entiteId !== 20 && j.entiteId !== 600)).toBe(true);
  });

  it('même taux, déjà fixé : rien n’est écrit, rien n’est journalisé', async () => {
    expect(await enregistrerTauxDuBien(20, { tauxHt: '4,5', base: 'cc' }, ARNO, 'à « Modifier le bien »'))
      .toEqual({ etat: 'ok', data: { change: false, avant: '4,5 % HT — sur charges comprises', apres: '4,5 % HT — sur charges comprises' } });
    expect(base.conditions).toHaveLength(2);
    expect(base.journal).toEqual([]);
  });

  it('refus AVANT toute écriture : bien non géré, annexe rattachée, saisie illisible', async () => {
    expect(await enregistrerTauxDuBien(40, { tauxHt: '5', base: 'cc' }, ARNO, 'x')).toEqual({ etat: 'refus', motif: 'Ce bien n’est pas en gestion : il n’a pas de taux de gestion. Rien n’est enregistré.' });
    expect(await enregistrerTauxDuBien(41, { tauxHt: '5', base: 'cc' }, ARNO, 'x'))
      .toEqual({ etat: 'refus', motif: 'Une annexe rattachée est comptée avec son logement : son taux de gestion se règle sur le logement. Rien n’est enregistré.' });
    expect(await enregistrerTauxDuBien(10, { tauxHt: 'beaucoup', base: 'cc' }, ARNO, 'x'))
      .toEqual({ etat: 'refus', motif: 'Taux de gestion : Le taux de gestion est obligatoire (ex. 4,5).' });
    expect(base.conditions).toHaveLength(2);
    expect(base.tauxBien).toEqual([]);
    expect(base.journal).toEqual([]);
  });
});

describe('🔴🔴 4,5 % HT par défaut pour un bien qui entre en gestion — et le taux suit le bien jusqu’au bail', () => {
  it('un bien en gestion sans locataire, rien de fixé : 4,5 % HT, « taux par défaut de l’agence », modifiable', async () => {
    const l = await lireLigneTauxGestion(30);
    expect(l).toMatchObject({ gere: true, modifiable: true, taux: { tauxHt: 4.5, base: 'cc', origine: 'reglage', loue: false } });
    expect(libelleTauxGestion(l!.taux!)).toBe('4,5 % HT — sur charges comprises — aucun locataire en place');
    expect(mentionOrigineTaux(l!.taux!.origine)).toBe('taux par défaut de l’agence, jamais fixé pour ce bien');
  });

  it('« Nouveau bien » : le champ est pré-rempli au réglage de l’agence (4,5 % HT, charges comprises)', async () => {
    expect(await tauxGestionParDefaut()).toEqual({ disponible: true, tauxHt: 4.5, base: 'cc' });
  });

  it('à la création : le taux choisi sur la ligne du bien, et sa ligne d’Historique « — → 4,5 % HT — sur charges comprises »', async () => {
    base.statuts.set(31, enGestion);
    expect(await ecrireTauxALaCreation(query, 31, { tauxHt: 4.5, base: 'cc' }, ARNO)).toBe(true);
    expect(base.tauxBien).toEqual([{ id: 1, lot: 31, taux: '4.5', base: 'cc', motif: 'à la création du bien (« Nouveau bien »)', saisi: 3, par: 'Arno Jorel' }]);
    expect(base.journal.map((j) => [j.entiteId, j.avant, j.apres])).toEqual([[31, 'Taux de gestion : —', 'Taux de gestion : 4,5 % HT — sur charges comprises']]);
    expect((await lireLigneTauxGestion(31))!.taux).toMatchObject({ tauxHt: 4.5, origine: 'bien' });
  });

  it('un bien sans locataire modifié : SA ligne (l’ancienne valeur dite au journal), puis proposée au bail suivant — que les tableaux liront', async () => {
    const r = await enregistrerTauxDuBien(30, { tauxHt: '4,16', base: 'cc' }, ARNO, 'à « Modifier le bien »');
    expect(r).toMatchObject({ etat: 'ok', data: { change: true, avant: '4,5 % HT — sur charges comprises (taux par défaut de l’agence, jamais fixé pour ce bien)' } });
    expect(base.tauxBien.map((t) => [t.lot, t.taux, t.base, t.motif])).toEqual([[30, '4.16', 'cc', 'à « Modifier le bien »']]);
    expect(base.conditions).toHaveLength(2);
    expect((await lireLigneTauxGestion(30))!.taux).toMatchObject({ tauxHt: 4.16, origine: 'bien', loue: false });
    // le premier locataire arrive : son bail n'a pas encore de conditions — le taux proposé (écrit à l'entrée du locataire) est celui du bien
    base.occupations.push({ id: 300, lot: 30, locataire: 700, bail: 3000, entree: '2027-01-10', sortie: null });
    expect(await propositionDuBien(query, 30, 300)).toEqual({ tauxHt: 4.16, base: 'cc', origine: 'bien' });
    expect((await lireLigneTauxGestion(30))!.taux).toMatchObject({ tauxHt: 4.16, origine: 'bien', loue: true, loyerHc: null });
  });

  it('la dernière décision l’emporte : une location précédente plus récente que le taux du bien est proposée', async () => {
    base.statuts.set(50, enGestion);
    base.tauxBien.push({ id: 1, lot: 50, taux: '4.16', base: 'cc', motif: null, saisi: ++base.horloge, par: 'x' });
    base.occupations.push({ id: 500, lot: 50, locataire: 800, bail: 5000, entree: '2025-01-01', sortie: '2026-11-30' });
    base.conditions.push({ id: 9, bail: 5000, occupation: null, loyer: '700', provisions: '40', taux: '5', base: 'cc', saisi: ++base.horloge, par: 'x' });
    expect((await lireLigneTauxGestion(50))!.taux).toMatchObject({ tauxHt: 5, origine: 'precedente', loue: false });
  });
});

describe('🔴 la carte « Loyer de départ et taux de gestion » propose la MÊME chose (la règle unique)', () => {
  const ligne = { occupation_id: '300', loyer_hc: null, provisions: null, taux_gestion_ht: null, base: null, origine: null, saisi_le: null, saisi_par_libelle: null,
    versions: 0, partage: null, taux_wippimmo: null, taux_precedent: '5', aujourdhui: '2027-01-10', bien_taux: '4.16', bien_base: 'hc' };
  it('le taux fixé sur la fiche, avec sa base, s’il est plus récent que la location précédente ; sinon la location précédente', async () => {
    base.carte = [{ ...ligne, bien_plus_recent: true }];
    expect((await locationsAffichees([300])).get(300)).toMatchObject({ conditions: null, tauxPropose: { taux: 4.16, source: 'bien' }, baseProposee: 'hc' });
    base.carte = [{ ...ligne, bien_plus_recent: false }];
    expect((await locationsAffichees([300])).get(300)).toMatchObject({ tauxPropose: { taux: 5, source: 'precedente' }, baseProposee: 'cc' });
  });
});

describe('🔴🔴 jusqu’aux tableaux : le taux fixé sur un bien sans locataire est celui du bail de son premier locataire', () => {
  it('l’entrée du locataire (`ecrireLoyerDans`) écrit les conditions du bail AU TAUX DU BIEN — la source que lisent tous les tableaux', async () => {
    await enregistrerTauxDuBien(30, { tauxHt: '4,16', base: 'cc' }, ARNO, 'à « Modifier le bien »');
    base.occupations.push({ id: 300, lot: 30, locataire: 700, bail: 3000, entree: '2027-01-10', sortie: null });
    await ecrireLoyerDans(query, 300, 30, { principal: 100000, provisions: 5000 }, ARNO);
    expect(base.conditions.filter((c) => c.bail === 3000).map((c) => [c.loyer, c.provisions, c.taux, c.base])).toEqual([['1000', '50', '4.16', 'cc']]);
    const l = await lireLigneTauxGestion(30);
    expect(l!.taux).toMatchObject({ tauxHt: 4.16, origine: 'bail', loue: true, loyerHc: 1000, provisions: 50 });
    expect(libelleTauxGestion(l!.taux!)).toBe('4,16 % HT — sur charges comprises — soit 43,68 € HT / mois');
  });

  it('sans taux fixé sur le bien : le bail du premier locataire prend le réglage de l’agence (4,5 % HT), comme avant', async () => {
    base.occupations.push({ id: 300, lot: 30, locataire: 700, bail: 3000, entree: '2027-01-10', sortie: null });
    await ecrireLoyerDans(query, 300, 30, { principal: 100000, provisions: 5000 }, ARNO);
    expect(base.conditions.filter((c) => c.bail === 3000).map((c) => c.taux)).toEqual(['4.5']);
  });
});

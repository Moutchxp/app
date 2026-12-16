import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (16/12/2026, 15h48) — la date saisie dans le cadre d'une ligne du 20 % s'écrit sur la COPROPRIÉTÉ (jamais sur la ligne), journalisée (date,
 * auteur, ancienne valeur) ; une AGO s'AJOUTE à l'historique ou CORRIGE celle qu'elle remplace (jamais d'effacement) ; une date DÉJÀ enregistrée ne se
 * remplace pas sans confirmation. Base simulée : rien n'est lu ni écrit pour de vrai. Assertions sur les paramètres liés et des fragments (AGENTS.md).
 */
const ecrits: { sql: string; params: unknown[] }[] = [];
let entrees: { id: number; statut: string; date: string | null; nature: string; type: string; origine: string; saisieLe: string }[] = [];
let copro: { libelle: string } | null = { libelle: '12 rue _TEST' };
const q = vi.fn(async (sql: string, params: unknown[] = []) => {
  const s = sql.replace(/\s+/g, ' ');
  if (s.includes('FROM gestion_copropriete WHERE id = $1 FOR UPDATE')) return { rows: copro === null ? [] : [copro] };
  if (s.startsWith('INSERT')) { ecrits.push({ sql: s, params }); return { rows: [] }; }
  return { rows: [] };
});
let clesLues: { copro: string; cle: string; rang: number }[] = [];
let lotsLus: { immeuble: string | null; adresse: string | null; categorie: string | null; rangee: boolean }[] = [];
vi.mock('../db/client', () => ({
  query: vi.fn(async (sql: string) => (sql.includes('AS j') ? { rows: [{ j: '2026-12-16' }] }
    : sql.includes('FROM gestion_copropriete WHERE id = ANY') ? { rows: clesLues }
      : sql.includes('FROM gestion_annuaire_lot lo WHERE') ? { rows: lotsLus } : { rows: [] })),
  withTransaction: vi.fn(async (f: (x: typeof q) => Promise<unknown>) => f(q)),
}));
vi.mock('./portefeuilleRepo', () => ({ sqlBienDuPortefeuille: async () => 'TRUE' }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
vi.mock('./agCoproprieteRepo', () => ({
  entreesAg: vi.fn(async () => entrees),
  nomAuteurAg: vi.fn(async () => 'Arnaud JOREL'),
  pvAgDisponible: vi.fn(async () => true),
}));
const arrete = vi.fn();
vi.mock('./arreteComptesRepo', () => ({ enregistrerArrete: (...a: unknown[]) => arrete(...a) }));

import { biensGeresDesCoproprietes, enregistrerDateVingt } from './vingtDatesRepo';

const AUTEUR = { id: 2, libelle: 'a.jorel' } as never;
// une AGO de l'historique, saisie depuis le cadre (origine « fiche copropriété ») ; 🔴 (réponse 4) la règle de la fiche copropriété lit aussi l'origine et
// l'heure de saisie
const E = (id: number, date: string, o: Partial<(typeof entrees)[number]> = {}) => ({ id, statut: 'officielle', date, nature: 'ago', type: date <= '2026-12-16' ? 'derniere' : 'prochaine',
  origine: 'fiche_copropriete', saisieLe: `2026-06-01T10:00:${String(id).padStart(2, '0')}.000Z`, ...o });
beforeEach(() => { ecrits.length = 0; entrees = []; copro = { libelle: '12 rue _TEST' }; arrete.mockReset(); q.mockClear(); });
const inserts = (table: string) => ecrits.filter((e) => e.sql.startsWith(`INSERT INTO ${table}`));

describe('la date de clôture : l’écriture de la fiche Copropriété, telle quelle', () => {
  it('« 31/12 » → `enregistrerArrete` (jour, mois, confirmation) ; sa réponse est rendue', async () => {
    arrete.mockResolvedValueOnce({ etat: 'ok', data: { arrete: { jour: 31, mois: 12 }, par: 'Arnaud JOREL', le: null } });
    expect(await enregistrerDateVingt({ coproprieteId: 10, champ: 'cloture', valeur: '31/12' }, AUTEUR)).toEqual({ etat: 'ok', data: { champ: 'cloture', valeur: '31/12', mode: 'cloture' } });
    expect(arrete).toHaveBeenCalledWith({ coproprieteId: 10, jour: 31, mois: 12, confirmeModification: false }, AUTEUR);
    arrete.mockResolvedValueOnce({ etat: 'a_confirmer', motif: 'Confirmez.', changements: [] });
    expect(await enregistrerDateVingt({ coproprieteId: 10, champ: 'cloture', valeur: '30/06' }, AUTEUR)).toEqual({ etat: 'a_confirmer', motif: 'Confirmez.' });
    arrete.mockResolvedValueOnce({ etat: 'ok', data: { arrete: { jour: 30, mois: 6 }, par: null, le: null } });
    await enregistrerDateVingt({ coproprieteId: 10, champ: 'cloture', valeur: '30/06', confirme: true }, AUTEUR);
    expect(arrete).toHaveBeenLastCalledWith({ coproprieteId: 10, jour: 30, mois: 6, confirmeModification: true }, AUTEUR);
  });
  it('illisible, ou sans copropriété : refusé, rien n’est écrit', async () => {
    expect((await enregistrerDateVingt({ coproprieteId: 10, champ: 'cloture', valeur: '31/13' }, AUTEUR)).etat).toBe('refus');
    expect(await enregistrerDateVingt({ coproprieteId: null, champ: 'cloture', valeur: '31/12' }, AUTEUR)).toEqual({ etat: 'refus', motif: 'Créez d’abord la copropriété : la date s’enregistre sur elle.' });
    expect(arrete).not.toHaveBeenCalled();
  });
});

describe('la dernière et la prochaine AGO : l’historique de la copropriété', () => {
  it('première saisie (rien d’enregistré) : une AGO AJOUTÉE, sans confirmation ; une ligne au journal (avant « non renseignée »)', async () => {
    expect(await enregistrerDateVingt({ coproprieteId: 10, champ: 'prochaine', valeur: '2027-05-11' }, AUTEUR)).toEqual({ etat: 'ok', data: { champ: 'prochaine', valeur: '2027-05-11', mode: 'ajout' } });
    const ag = inserts('gestion_copropriete_ag');
    expect(ag).toHaveLength(1);
    expect(ag[0].sql).toContain("'officielle', $3::date, 'fiche_copropriete'");
    expect(ag[0].params).toEqual([10, 'prochaine', '2027-05-11', 2, 'Arnaud JOREL', null]);
    const j = inserts('gestion_journal');
    expect(j).toHaveLength(1);
    expect(j[0].sql).toContain("VALUES ('copropriete', $1, $2, $3, $4, $5, $6, $7)");
    expect(j[0].params.slice(0, 4)).toEqual([10, 'copropriete_ago_prochaine', null, '11/05/2027']);
    expect(j[0].params[4]).toBe('Prochaine AGO de « 12 rue _TEST » : non renseignée → 11/05/2027 — depuis le suivi des 20 % (AGO ajoutée à l’historique)');
  });
  it('🔴 une date DÉJÀ enregistrée ne se remplace pas sans confirmation : `a_confirmer`, RIEN n’est écrit', async () => {
    entrees = [E(1, '2026-05-12'), E(2, '2027-05-11')];
    const r = await enregistrerDateVingt({ coproprieteId: 10, champ: 'prochaine', valeur: '2027-05-18' }, AUTEUR);
    expect(r).toEqual({ etat: 'a_confirmer', motif: 'La prochaine AGO de « 12 rue _TEST » est déjà enregistrée (11/05/2027) : confirmez pour la remplacer par le 18/05/2027.' });
    expect(ecrits).toEqual([]);
  });
  it('confirmée : CORRECTION de TOUTES les lignes qui portent la date remplacée (saisie depuis plusieurs sorties) ; l’ancienne valeur au journal', async () => {
    entrees = [E(1, '2026-05-12'), E(2, '2027-05-11'), E(3, '2027-05-11', { type: 'prochaine' })];
    expect((await enregistrerDateVingt({ coproprieteId: 10, champ: 'prochaine', valeur: '2027-05-18', confirme: true }, AUTEUR)).etat).toBe('ok');
    expect(inserts('gestion_copropriete_ag').map((e) => [e.params[2], e.params[5]])).toEqual([['2027-05-18', 2], ['2027-05-18', 3]]);
    expect(inserts('gestion_journal')[0].params.slice(1, 4)).toEqual(['copropriete_ago_prochaine', '11/05/2027', '18/05/2027']);
    expect(inserts('gestion_journal')[0].params[4]).toContain('AGO corrigée, l’ancienne reste dans l’historique');
  });
  it('la dernière : une AGO d’une année POSTÉRIEURE s’ajoute (l’ancienne reste) ; de la même année, elle corrige', async () => {
    entrees = [E(1, '2025-05-13')];
    await enregistrerDateVingt({ coproprieteId: 10, champ: 'derniere', valeur: '2026-05-12', confirme: true }, AUTEUR);
    expect(inserts('gestion_copropriete_ag').map((e) => [e.params[1], e.params[2], e.params[5]])).toEqual([['derniere', '2026-05-12', null]]);
    ecrits.length = 0; entrees = [E(1, '2025-05-13'), E(4, '2026-05-12')];
    await enregistrerDateVingt({ coproprieteId: 10, champ: 'derniere', valeur: '2026-05-19', confirme: true }, AUTEUR);
    expect(inserts('gestion_copropriete_ag').map((e) => [e.params[2], e.params[5]])).toEqual([['2026-05-19', 4]]);
  });
  it('refus avant toute écriture : la même date, une date du mauvais côté d’aujourd’hui, une copropriété disparue ; une AGE ou une projetée ne compte pas', async () => {
    entrees = [E(1, '2026-05-12'), E(5, '2026-11-20', { nature: 'age' }), E(6, '2027-01-10', { statut: 'projetee' })];
    expect((await enregistrerDateVingt({ coproprieteId: 10, champ: 'derniere', valeur: '2026-05-12' }, AUTEUR))).toEqual({ etat: 'refus', motif: 'Aucun changement : la dernière AGO du 12/05/2026 est déjà enregistrée.' });
    expect((await enregistrerDateVingt({ coproprieteId: 10, champ: 'derniere', valeur: '2027-01-10' }, AUTEUR)).etat).toBe('refus');
    // la projetée du 10/01/2027 n'est pas une prochaine AGO : la première saisie de la prochaine est un ajout, sans confirmation
    expect((await enregistrerDateVingt({ coproprieteId: 10, champ: 'prochaine', valeur: '2027-05-11' }, AUTEUR)).etat).toBe('ok');
    ecrits.length = 0; copro = null;
    expect(await enregistrerDateVingt({ coproprieteId: 10, champ: 'prochaine', valeur: '2027-05-11' }, AUTEUR)).toEqual({ etat: 'refus', motif: 'Cette copropriété n’existe plus : rechargez la page.' });
    expect(ecrits).toEqual([]);
  });
  it('🔴🔴 réponse 4 (Arno, 16/12/2026, 17h18) — deux AGO à venir saisies dans le désordre : la date remplacée est la plus PROCHE (celle que le cadre affiche) ; le jour même, l’AGO est encore la prochaine', async () => {
    // la lointaine saisie EN DERNIER (l'ancienne règle de la fiche du bien l'aurait prise)
    entrees = [E(1, '2026-05-12'), E(2, '2027-05-11'), E(3, '2028-05-16')];
    expect(await enregistrerDateVingt({ coproprieteId: 10, champ: 'prochaine', valeur: '2027-05-18' }, AUTEUR))
      .toEqual({ etat: 'a_confirmer', motif: 'La prochaine AGO de « 12 rue _TEST » est déjà enregistrée (11/05/2027) : confirmez pour la remplacer par le 18/05/2027.' });
    await enregistrerDateVingt({ coproprieteId: 10, champ: 'prochaine', valeur: '2027-05-18', confirme: true }, AUTEUR);
    expect(inserts('gestion_copropriete_ag').map((e) => [e.params[2], e.params[5]])).toEqual([['2027-05-18', 2]]); // la lointaine reste
    // une AGO annoncée pour AUJOURD'HUI est encore la prochaine (« dépassée » = le lendemain) : la dernière reste celle de mai
    ecrits.length = 0; entrees = [E(1, '2026-05-12'), E(2, '2026-12-16', { type: 'prochaine' })];
    expect((await enregistrerDateVingt({ coproprieteId: 10, champ: 'derniere', valeur: '2026-05-12' }, AUTEUR)).etat).toBe('refus'); // « Aucun changement »
  });
  it('la dernière affichée est une AGO tenue NON officielle (la règle de la fiche copropriété la lit) : c’est elle que la correction remplace', async () => {
    entrees = [E(7, '2026-05-12', { statut: 'projetee', origine: 'sortie' })];
    expect((await enregistrerDateVingt({ coproprieteId: 10, champ: 'derniere', valeur: '2026-05-19', confirme: true }, AUTEUR))).toEqual({ etat: 'ok', data: { champ: 'derniere', valeur: '2026-05-19', mode: 'correction' } });
    expect(inserts('gestion_copropriete_ag').map((e) => [e.params[1], e.params[2], e.params[5]])).toEqual([['derniere', '2026-05-19', 7]]);
    expect(inserts('gestion_journal')[0].params[4]).toContain('AGO corrigée, l’ancienne reste dans l’historique');
  });
});

/** 🔴 (Arno, 16/12/2026, point 4) « ses N biens gérés » : les biens du portefeuille de chaque copropriété, par la règle de l'AG. */
describe('les biens gérés de chaque copropriété', () => {
  it('un bien par lot rattaché à une clé de la copropriété (principale ou adresse en cours, la secondaire l’emporte) ; l’annexe rattachée ne compte pas à part', async () => {
    clesLues = [{ copro: '10', cle: '1 rue a', rang: 0 }, { copro: '20', cle: '2 rue b', rang: 0 }, { copro: '10', cle: '2 bis rue b', rang: 1 }, { copro: '20', cle: '1 rue a', rang: 1 }];
    lotsLus = [
      { immeuble: null, adresse: '1 rue A', categorie: 'logement', rangee: false }, // « 1 rue a » : adresse SECONDAIRE de 20 → 20
      { immeuble: null, adresse: '1 rue A', categorie: 'cave', rangee: true }, // l'annexe rattachée : dans son bien
      { immeuble: '2 bis rue B', adresse: 'ailleurs', categorie: 'logement', rangee: false }, // l'immeuble d'abord : 10
      { immeuble: null, adresse: '2 rue B', categorie: 'parking', rangee: false }, // un parking sans immeuble n'a pas d'immeuble d'AG
      { immeuble: null, adresse: '9 rue Z', categorie: 'logement', rangee: false }, // une autre copropriété : ignoré
    ];
    const m = await biensGeresDesCoproprietes([10, 20]);
    expect([...m.entries()].sort()).toEqual([[10, 1], [20, 1]]);
    expect(await biensGeresDesCoproprietes([])).toEqual(new Map());
  });
});

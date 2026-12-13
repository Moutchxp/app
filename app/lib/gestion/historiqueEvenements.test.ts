import { describe, expect, it } from 'vitest';
import {
  dateDerniereOuverture, dateQuiCompte, heureDe, joursOuverts, motCloture, motDuAu, motOuverture, motPeriode, motReouvertures, nbReouvertures,
  ordreDesEnCours, ordreHistorique, ordreParOuverture, type PeriodeLue,
} from './historiqueEvenements';
import { tableauBordEvenements, tempsOuvertJusqua, type FaitsEvenement } from './tableauBordEvenements';
import { sqlPeriodes } from './etatParLaFrise';
import { readFileSync } from 'node:fs';

/**
 * 🔴 Arno (23/10/2026) — clôture, Historique des événements, réouverture par périodes. PUR : les périodes se lisent sur les cartes
 * de borne (aucune table) ; un événement rouvert compte à la date de sa réouverture ; les durées se calculent période par période.
 */
const P1 = { du: '2026-03-01T09:00:00+01:00', au: '2026-04-02T12:00:00+02:00', ouvertLe: '2026-03-01T09:00:00+01:00', ouvertPar: 'arno@x.test',
  ouvertSource: 'evenement', closLe: '2026-04-02T17:24:00+02:00', closPar: null, closSource: 'monga' };
const P2 = { du: '2026-06-05T12:00:00+02:00', au: null, ouvertLe: '2026-06-05T08:10:00+02:00', ouvertPar: 'lea@x.test', ouvertSource: 'manuelle' };

describe('🔴 les périodes, en mots', () => {
  it('du … au … ; depuis le … pour la période en cours ; qui a clos, et à quelle heure (Paris)', () => {
    expect(motPeriode(P1)).toBe('du 01/03/2026 au 02/04/2026');
    expect(motPeriode(P2)).toBe('depuis le 05/06/2026');
    expect(motCloture(P1)).toBe('clos le 02/04/2026 à 17:24 par Monga');
    expect(motCloture(P2)).toBeNull();
    expect(motOuverture(P1, true)).toBe('ouvert le 01/03/2026 à 09:00 par arno@x.test');
    expect(motOuverture(P2, false)).toBe('rouvert le 05/06/2026 à 08:10 par lea@x.test');
    expect(heureDe('2026-01-15T23:30:00Z')).toBe('00:30');   // l'heure de Paris, jamais celle de la machine
  });
  it('les réouvertures : une période de plus = une réouverture', () => {
    expect(nbReouvertures([P1])).toBe(0);
    expect(nbReouvertures([P1, P2])).toBe(1);
    expect(motReouvertures(0)).toBe('jamais rouvert');
    expect(motReouvertures(3)).toBe('3 réouvertures');
  });
  /* 🔴🔴 (Arno, 13/12/2026) la LIGNE repliée d'un événement clôturé dit « du JJ/MM/AAAA au JJ/MM/AAAA » : de la première ouverture à la
     dernière clôture, toutes périodes comprises ; le détail période par période reste dans le bloc déplié. */
  it('« du … au … » d’un événement clos : de sa première ouverture à sa dernière clôture', () => {
    const fermee = { ...P2, au: '2026-07-01T18:00:00+02:00' };
    expect(motDuAu([P1], '2026-03-01T09:00:00+01:00', '2026-04-02T17:24:00+02:00')).toBe('du 01/03/2026 au 02/04/2026');
    expect(motDuAu([P1, fermee], '2026-03-01T09:00:00+01:00', '2026-07-01T18:00:00+02:00')).toBe('du 01/03/2026 au 01/07/2026');
    /* sans périodes lues (une réponse d'avant) : l'ouverture et la date de la dernière clôture */
    expect(motDuAu([], '2026-10-05T09:00:00+02:00', '2026-10-28T12:00:00+01:00')).toBe('du 05/10/2026 au 28/10/2026');
    /* une fin inconnue ne s'invente pas : « depuis le … » */
    expect(motDuAu([], '2026-10-05T09:00:00+02:00', null)).toBe('depuis le 05/10/2026');
    expect(motDuAu([P1, P2], '2026-03-01T09:00:00+01:00', null)).toBe('depuis le 01/03/2026');
  });
  /* 🔴🔴 (Arno, 10/12/2026) « du plus récent en haut au plus ancien en bas », selon la date d'OUVERTURE, quel que soit l'état :
     l'Historique ne se range plus par date de clôture (lot du 23/10/2026), mais comme les blocs des événements en cours. */
  it('l’Historique : les CLOS seulement, du plus récemment OUVERT au plus ancien', () => {
    const l = ordreHistorique([
      { id: 1, clos: true, ouvertLe: '2026-03-01T09:00:00+01:00', closLe: '2026-04-02T12:00:00+02:00' },
      { id: 2, clos: false, ouvertLe: '2026-08-01T09:00:00+02:00', closLe: null },
      { id: 3, clos: true, ouvertLe: '2026-06-01T09:00:00+02:00', closLe: '2026-07-01T12:00:00+02:00' },
    ]);
    expect(l.map((e) => e.id)).toEqual([3, 1]);
    /* deux événements clos qui se chevauchent : c'est l'OUVERTURE qui range, plus la clôture (4 ouvert après 5, mais clos avant lui) */
    expect(ordreHistorique([
      { id: 5, clos: true, ouvertLe: '2026-01-10T09:00:00+01:00', closLe: '2026-09-30T12:00:00+02:00' },
      { id: 4, clos: true, ouvertLe: '2026-02-15T09:00:00+01:00', closLe: '2026-03-01T12:00:00+01:00' },
    ]).map((e) => e.id)).toEqual([4, 5]);
  });
  it('🔴🔴 (Arno, 10/12/2026) l’ordre des événements d’un bien : du plus récemment ouvert au plus ancien, quel que soit l’état', () => {
    const evenements = [
      { id: 40, ouvertLe: '2026-12-10T17:56:37+01:00', clos: false },
      { id: 12, ouvertLe: '2026-11-02T09:00:00+01:00', clos: true },
      { id: 43, ouvertLe: '2026-12-10T19:17:44+01:00', clos: false },
      { id: 41, ouvertLe: '2026-12-10T18:09:38+01:00', clos: false },
    ];
    expect(ordreParOuverture(evenements).map((e) => e.id)).toEqual([43, 41, 40, 12]);
    /* l'entrée n'est pas réordonnée sur place, et un ordre déjà bon reste tel quel */
    expect(evenements.map((e) => e.id)).toEqual([40, 12, 43, 41]);
    expect(ordreParOuverture(ordreParOuverture(evenements)).map((e) => e.id)).toEqual([43, 41, 40, 12]);
    /* à date d'ouverture égale : le dernier créé d'abord ; une date illisible passe en dernier, sans rien casser */
    expect(ordreParOuverture([
      { id: 1, ouvertLe: '2026-10-10T10:00:00+02:00' }, { id: 2, ouvertLe: '2026-10-10T10:00:00+02:00' }, { id: 9, ouvertLe: 'illisible' },
    ]).map((e) => e.id)).toEqual([2, 1, 9]);
    expect(ordreParOuverture([])).toEqual([]);
  });
});

/* ══ 🔴🔴 (Arno, 13/12/2026) « cette ligne remonte dans la catégorie "Événement(s) en cours" en première position, puisqu'il s'agit
   du nouvel événement le plus récent » — les en cours se rangent par leur DERNIÈRE ouverture OU réouverture. ═══════════════════════ */
describe('🔴🔴 les événements EN COURS : rangés par leur dernière ouverture ou réouverture (Arno, 13/12/2026)', () => {
  /* une période telle que la route la rend : la carte (`du`, datée de midi) et l'instant du geste (`ouvertLe`) */
  const periode = (du: string, au: string | null, ouvertLe: string | null = null): PeriodeLue => ({ du, au, ouvertLe });
  const JAMAIS_1 = { id: 40, ouvertLe: '2026-12-10T17:56:37+01:00', periodes: [periode('2026-12-10T17:56:37+01:00', null, '2026-12-10T17:56:37+01:00')] };
  const JAMAIS_2 = { id: 43, ouvertLe: '2026-12-11T01:17:53+01:00', periodes: [periode('2026-12-11T01:17:53+01:00', null, '2026-12-11T01:17:53+01:00')] };
  /* ouvert en mars, clos en avril, ROUVERT le 13/12 à 15 h 42 : sa carte « Réouverture » est datée du 13/12 à midi */
  const ROUVERT = { id: 12, ouvertLe: '2026-03-01T09:00:00+01:00', periodes: [
    periode('2026-03-01T09:00:00+01:00', '2026-04-02T12:00:00+02:00', '2026-03-01T09:00:00+01:00'),
    periode('2026-12-13T12:00:00+01:00', null, '2026-12-13T15:42:10.5+01:00')] };

  it('jamais rouvert : sa date d’ouverture — exactement l’ordre du 10/12 (`ordreParOuverture`)', () => {
    expect(dateDerniereOuverture(JAMAIS_1)).toBe(JAMAIS_1.ouvertLe);
    expect(dateDerniereOuverture({ ouvertLe: '2026-10-10T10:00:00+02:00' })).toBe('2026-10-10T10:00:00+02:00');   // réponse d'avant, sans périodes
    /* une première période dont la carte porte une autre date que l'ouverture ne change rien : jamais rouvert, c'est `ouvertLe` */
    expect(dateDerniereOuverture({ ouvertLe: '2026-10-10T10:00:00+02:00', periodes: [periode('2026-10-01T12:00:00+02:00', null, '2026-10-12T08:00:00+02:00')] }))
      .toBe('2026-10-10T10:00:00+02:00');
    const sansReouverture = [
      JAMAIS_1, JAMAIS_2,
      { id: 41, ouvertLe: '2026-12-10T18:09:38+01:00' }, { id: 7, ouvertLe: '2026-10-10T10:00:00+02:00' },
      { id: 8, ouvertLe: '2026-10-10T10:00:00+02:00' }, { id: 9, ouvertLe: 'illisible' },
    ];
    expect(ordreDesEnCours(sansReouverture).map((e) => e.id)).toEqual(ordreParOuverture(sansReouverture).map((e) => e.id));
    expect(ordreDesEnCours(sansReouverture).map((e) => e.id)).toEqual([43, 41, 40, 8, 7, 9]);
  });

  it('rouvert : il passe EN TÊTE — la date de sa réouverture, et ce jour-là l’instant du geste', () => {
    expect(dateDerniereOuverture(ROUVERT)).toBe('2026-12-13T15:42:10.5+01:00');
    expect(ordreDesEnCours([JAMAIS_1, JAMAIS_2, ROUVERT]).map((e) => e.id)).toEqual([12, 43, 40]);
    /* l'entrée n'est pas réordonnée sur place */
    expect([JAMAIS_1, JAMAIS_2, ROUVERT].map((e) => e.id)).toEqual([40, 43, 12]);
  });

  it('🔴 le même jour : rouvert à 15 h 42, il passe devant un événement créé à 14 h 05 — et derrière un événement créé à 16 h', () => {
    const CREE_14H05 = { id: 90, ouvertLe: '2026-12-13T14:05:00+01:00' };
    const CREE_16H = { id: 91, ouvertLe: '2026-12-13T16:00:00+01:00' };
    expect(ordreDesEnCours([CREE_14H05, ROUVERT]).map((e) => e.id)).toEqual([12, 90]);
    expect(ordreDesEnCours([CREE_14H05, ROUVERT, CREE_16H]).map((e) => e.id)).toEqual([91, 12, 90]);
    /* (la carte seule, datée de midi, l'aurait mis DERRIÈRE l'événement de 14 h 05 : c'est l'instant du geste qui tranche) */
    expect(Date.parse(ROUVERT.periodes[1].du)).toBeLessThan(Date.parse(CREE_14H05.ouvertLe));
  });

  it('une réouverture dont le geste n’est pas du jour de sa carte (posée après coup) garde le jour de sa carte ; sans instant : sa carte', () => {
    const APRES_COUP = { id: 13, ouvertLe: '2026-02-01T09:00:00+01:00', periodes: [
      periode('2026-02-01T09:00:00+01:00', '2026-02-20T12:00:00+01:00', '2026-02-01T09:00:00+01:00'),
      periode('2026-11-05T12:00:00+01:00', null, '2026-12-13T08:00:00+01:00')] };
    expect(dateDerniereOuverture(APRES_COUP)).toBe('2026-11-05T12:00:00+01:00');
    expect(ordreDesEnCours([APRES_COUP, JAMAIS_1]).map((e) => e.id)).toEqual([40, 13]);   // rouvert le 05/11, ouvert le 10/12 : 40 devant
    const SANS_INSTANT = { id: 14, ouvertLe: '2026-01-01T09:00:00+01:00', periodes: [
      periode('2026-01-01T09:00:00+01:00', '2026-01-02T12:00:00+01:00'), periode('2026-12-12T12:00:00+01:00', null)] };
    expect(dateDerniereOuverture(SANS_INSTANT)).toBe('2026-12-12T12:00:00+01:00');
    /* plusieurs réouvertures : la DERNIÈRE compte, quel que soit l'ordre des périodes reçues */
    const DEUX_FOIS = { id: 15, ouvertLe: '2026-01-01T09:00:00+01:00', periodes: [
      periode('2026-09-01T12:00:00+02:00', null, '2026-09-01T10:00:00+02:00'),
      periode('2026-01-01T09:00:00+01:00', '2026-02-01T12:00:00+01:00', '2026-01-01T09:00:00+01:00'),
      periode('2026-05-01T12:00:00+02:00', '2026-06-01T12:00:00+02:00', '2026-05-01T11:00:00+02:00')] };
    expect(dateDerniereOuverture(DEUX_FOIS)).toBe('2026-09-01T10:00:00+02:00');
  });

  it('à date égale, le plus grand identifiant devant ; une liste vide reste vide', () => {
    const A = { id: 3, ouvertLe: '2026-01-01T09:00:00+01:00', periodes: [periode('2026-01-01T09:00:00+01:00', '2026-01-02T12:00:00+01:00'), periode('2026-12-12T12:00:00+01:00', null)] };
    const B = { id: 4, ouvertLe: '2026-12-12T12:00:00+01:00' };
    expect(ordreDesEnCours([A, B]).map((e) => e.id)).toEqual([4, 3]);
    expect(ordreDesEnCours([])).toEqual([]);
  });
});

describe('🔴 « un événement rouvert compte à la date de sa réouverture » ; les durées, période par période', () => {
  it('la date qui compte : le début de la DERNIÈRE période', () => {
    expect(dateQuiCompte([P1, P2])).toBe(P2.du);
    expect(dateQuiCompte([P1])).toBe(P1.du);
    expect(dateQuiCompte([])).toBeNull();
  });
  it('la durée ouverte ne compte pas l’intervalle fermé', () => {
    const a = { du: '2026-01-01T00:00:00Z', au: '2026-01-11T00:00:00Z' };
    const b = { du: '2026-02-01T00:00:00Z', au: null };
    expect(joursOuverts([a, b], '2026-02-06T00:00:00Z')).toBe(15);   // 10 + 5, pas 36
    expect(tempsOuvertJusqua([{ evenementId: 1, ...a }, { evenementId: 1, ...b }], '2026-02-06T00:00:00Z')).toBe(15);
    expect(tempsOuvertJusqua([{ evenementId: 1, ...a }], '2025-12-31T00:00:00Z')).toBeNull();   // jalon avant l'ouverture : écarté
  });
  it('le tableau de bord : le délai de clôture d’un événement rouvert ne compte que ses périodes ouvertes', () => {
    const fait: FaitsEvenement = { id: 9, type: null, urgence: null, ouvert: false, ouvertureLe: '2026-02-01T00:00:00Z', clotureLe: '2026-02-06T00:00:00Z',
      premierDevisLe: null, acceptationLe: null, interventionLe: null, montantAttenteCents: 0, montantAccepteCents: 0, nbDevisEnAttente: 0,
      nbDevisAcceptes: 0, nbDevisRefuses: 0, nbReouvertures: 1, derniereActiviteLe: null, avecMonga: false, avecBien: true };
    const tb = tableauBordEvenements([fait], [
      { evenementId: 9, du: '2026-01-01T00:00:00Z', au: '2026-01-11T00:00:00Z' }, { evenementId: 9, du: '2026-02-01T00:00:00Z', au: '2026-02-06T00:00:00Z' },
    ], new Date('2026-02-20T12:00:00Z'));
    expect(tb.delais.global.cloture).toEqual({ n: 1, moyenneJours: 15, medianeJours: 15 });
    // Compté UNE fois, au mois de sa réouverture : février, jamais janvier.
    const mois = Object.fromEntries(tb.flux.map((m) => [m.mois, m.ouverts]));
    expect(mois['2026-01']).toBe(0);
    expect(mois['2026-02']).toBe(1);
  });
});

describe('🔴 les données : aucune table, les périodes et leurs auteurs se lisent sur les cartes de borne', () => {
  it('le pli rend la carte qui ouvre et celle qui ferme chaque période (heure et auteur du geste)', () => {
    const sql = sqlPeriodes('SELECT * FROM (VALUES (now(), \'ouvre\', 0, 0)) v(quand, sens, rang, carte)').replace(/\s+/g, ' ');
    expect(sql).toContain("(array_agg(carte ORDER BY quand, rang, carte) FILTER (WHERE sens = 'ouvre'))[1] AS carte_du");
    expect(sql).toContain("(array_agg(carte ORDER BY quand, rang, carte) FILTER (WHERE sens = 'ferme'))[1] AS carte_au");
    expect(sql).not.toMatch(/[À-ÿ]/);
  });
  it('la fiche du bien lit le type et les périodes (qui, quand) ; le tableau de bord compte à la dernière ouverture', () => {
    const repo = readFileSync('app/lib/gestion/mongaEtapeRepo.ts', 'utf8').replace(/\s+/g, ' ');
    expect(repo).toContain("'closLe', svv_fa.cree_le, 'closPar', svv_fa.cree_par_libelle");
    expect(repo).toContain('e.ouvert_par_libelle');
    const tb = readFileSync('app/lib/gestion/tableauBordRepo.ts', 'utf8').replace(/\s+/g, ' ');
    expect(tb).toContain("(SELECT max(svv_p.du) FROM (${sqlPeriodesDeLEvenement('e')}) svv_p) AS ouverture_le");
    // Aucune migration pour ce lot : rien n'est ajouté au schéma.
    expect(readFileSync('app/lib/gestion/historiqueEvenements.ts', 'utf8')).toContain('Aucune table, aucune migration');
  });
});

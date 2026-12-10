import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) PLUSIEURS ÉVÉNEMENTS SUR UN BIEN, DONT CEUX CRÉÉS SANS MAIL — POINT 3, LES LECTURES ══════
 *
 * « un seul et même bien peut avoir plusieurs événements en simultané ». Un événement tient à un bien par ses MAILS ou
 * par sa PARTIE « lot ». Trois lectures ne lisaient que les mails : la bande orange de la fiche, le compteur de la carte
 * d'un bien, et la liste du cadre « Période ». Un événement créé par le bouton (aucun mail) n'y paraissait pas.
 *
 * CE QUI EST TENU ICI, base SIMULÉE (rien n'est écrit) :
 *   · les deux axes sont écrits UNE fois, et les trois lectures appellent cette écriture ;
 *   · l'axe des mails est celui d'avant, mot pour mot : aucun événement compté ne cesse de l'être ;
 *   · sans la migration 268, la table des parties n'est nommée nulle part ;
 *   · la liste du cadre « Période » rend les événements en cours d'abord, le plus récent en haut, puis les clos.
 */
const emis: { sql: string; params: unknown[] }[] = [];
let lignes: Record<string, unknown>[] = [];
let migration268 = true;
vi.mock('../db/client', () => ({
  query: async (sql: string, params: unknown[] = []) => { emis.push({ sql, params }); return { rows: lignes, rowCount: lignes.length }; },
  withTransaction: async (fn: (q: unknown) => unknown) => fn(async () => ({ rows: [], rowCount: 0 })),
}));
vi.mock('./schema', async (orig) => ({
  ...(await orig<typeof import('./schema')>()),
  rattachementsDisponibles: async () => true,
  evenementQualifieDisponible: async () => migration268,
}));

const { sqlEvenementsDuBien, sqlNbMailsDuBienDansLEvenement } = await import('./evenementsDuBienSql');
const { evenementsDuBien, evenementsEnCoursDesBiens } = await import('./historiqueBienRepo');

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
beforeEach(() => { emis.length = 0; lignes = []; migration268 = true; });

describe('🔴🔴 « les événements de ce bien » : les deux axes, écrits une fois', () => {
  it('par ses MAILS — l’axe d’avant, mot pour mot : une conversation rattachée dont un mail est rattaché (confirmé) à ce lot', () => {
    const sql = norm(sqlEvenementsDuBien('$1', { avecParties: false }));
    expect(sql).toBe(norm(`SELECT svv_ea.evenement_id
      FROM gestion_rattachement svv_er
      JOIN gestion_message svv_em ON svv_em.id = svv_er.message_id
      JOIN gestion_affectation svv_ea ON svv_ea.fil_id = svv_em.fil_id AND svv_ea.actif
     WHERE svv_er.cible_sorte = 'lot' AND svv_er.cible_cle = $1 AND svv_er.statut = 'confirme'`));
  });
  it('OU par sa PARTIE « lot » vivante — c’est par elle seule que tient un événement créé sans mail', () => {
    const sql = norm(sqlEvenementsDuBien('$1', { avecParties: true }));
    expect(sql).toContain(norm(sqlEvenementsDuBien('$1', { avecParties: false })));   // l'axe des mails n'a pas bougé
    expect(sql).toContain("UNION SELECT svv_ep.evenement_id FROM gestion_evenement_partie svv_ep WHERE svv_ep.sorte = 'lot' AND svv_ep.retire_le IS NULL AND svv_ep.cle = $1");
  });
  it('⚠️ sans la migration 268, la table des parties n’est nommée nulle part', () => {
    expect(sqlEvenementsDuBien('$1', { avecParties: false })).not.toContain('gestion_evenement_partie');
  });
  it('« sansLesPieces » : la condition que la liste du cadre « Période » portait déjà, et elle seule', () => {
    expect(norm(sqlEvenementsDuBien('$1', { avecParties: false, sansLesPieces: true }))).toContain("svv_er.statut = 'confirme' AND svv_er.piece_id IS NULL");
    expect(sqlEvenementsDuBien('$1', { avecParties: true })).not.toContain('piece_id');
  });
  it('la clé est une EXPRESSION (paramètre ou colonne), reprise telle quelle dans les deux axes', () => {
    const sql = sqlEvenementsDuBien('lo.wippimmo_id', { avecParties: true });
    expect(sql.match(/= lo\.wippimmo_id/g)).toHaveLength(2);
  });
  it('aucun accent ni accent grave dans le SQL émis (il vit dans des littéraux gabarits)', () => {
    for (const sql of [sqlEvenementsDuBien('$1', { avecParties: true, sansLesPieces: true }), sqlNbMailsDuBienDansLEvenement('e', '$1')]) {
      expect(sql).not.toMatch(/[`À-ſ]/);
    }
  });
});

describe('🔴🔴 la liste du cadre « Période » (« Un événement ») propose aussi un événement créé sans mail', () => {
  it('elle lit les deux axes, compte les mails à part, et rend les en cours d’abord — le plus récent en haut — puis les clos', async () => {
    lignes = [
      { id: '41', reference: 'GES-2026-000041', objet: '_TEST B, créé par le bouton', etat: 'a_traiter', ouvert: true, ouvert_le: '2026-12-10T17:00:00Z', clos_le: null, n: '0' },
      { id: '40', reference: 'GES-2026-000040', objet: '_TEST A, créé par le bouton', etat: 'a_traiter', ouvert: true, ouvert_le: '2026-12-10T16:56:37Z', clos_le: null, n: '0' },
      { id: '12', reference: 'GES-2026-000012', objet: '_TEST depuis un mail, clos', etat: 'traite', ouvert: false, ouvert_le: '2026-11-02T09:00:00Z', clos_le: '2026-11-20T11:00:00Z', n: '3' },
    ];
    const { liste, tronque } = await evenementsDuBien('900');
    expect(tronque).toBe(false);
    expect(liste.map((e) => [e.id, e.ouvert, e.nbMails])).toEqual([[41, true, 0], [40, true, 0], [12, false, 3]]);
    const { sql, params } = emis[emis.length - 1];
    expect(params[0]).toBe('900');
    const s = norm(sql);
    expect(s).toContain(`WHERE e.id IN (${norm(sqlEvenementsDuBien('$1', { avecParties: true, sansLesPieces: true }))})`);
    expect(s).toContain(`${norm(sqlNbMailsDuBienDansLEvenement('e', '$1'))}::text AS n`);
    /* l'ordre : les ouverts d'abord, puis du plus récemment ouvert au plus ancien — celui d'avant */
    expect(s).toMatch(/ORDER BY NOT EXISTS \(.*\), e\.ouvert_le DESC, e\.id DESC LIMIT \$2$/);
  });
  it('sans la migration 268 : la lecture d’avant (les mails seuls)', async () => {
    migration268 = false;
    await evenementsDuBien('900');
    expect(emis[emis.length - 1].sql).not.toContain('gestion_evenement_partie');
  });
  it('le nombre de mails est le compte d’avant : les mails des conversations de l’événement rattachés (confirmés) à ce lot', () => {
    expect(norm(sqlNbMailsDuBienDansLEvenement('e', '$1'))).toBe(norm(`(SELECT count(DISTINCT svv_nm.id)
        FROM gestion_affectation svv_na
        JOIN gestion_message svv_nm ON svv_nm.fil_id = svv_na.fil_id
        JOIN gestion_rattachement svv_nr ON svv_nr.message_id = svv_nm.id
       WHERE svv_na.evenement_id = e.id AND svv_na.actif
         AND svv_nr.cible_sorte = 'lot' AND svv_nr.cible_cle = $1 AND svv_nr.statut = 'confirme'
         AND svv_nr.piece_id IS NULL)`));
  });
  it('la fenêtre du composeur (événements en cours des biens cochés) lit la même liste : un événement sans mail y est', async () => {
    lignes = [{ id: '41', reference: 'GES-2026-000041', objet: '_TEST B', etat: 'a_traiter', ouvert: true, ouvert_le: '2026-12-10T17:00:00Z', clos_le: null, n: '0' }];
    const duBien = await evenementsEnCoursDesBiens(['900']);
    expect(duBien.map((e) => e.id)).toEqual([41]);
  });
});

describe('🔴🔴 la bande orange de la fiche et la carte du bien comptent par la même écriture', () => {
  const ANNUAIRE = readFileSync('app/lib/gestion/annuaireRepo.ts', 'utf8');
  const HISTO = readFileSync('app/lib/gestion/historiqueBienRepo.ts', 'utf8');
  it('les deux compteurs de l’annuaire appellent `sqlEvenementsDuBien`, et n’écrivent plus la jointure à la main', () => {
    expect(ANNUAIRE).toContain("import { sqlEvenementsDuBien } from './evenementsDuBienSql';");
    expect(ANNUAIRE).toContain("AND e.id IN (${sqlEvenementsDuBien('lo.wippimmo_id', { avecParties: avecPartiesEvenement })})");
    expect(ANNUAIRE).toContain("AND e.id IN (${sqlEvenementsDuBien('$1', { avecParties: await evenementQualifieDisponible() })})");
    expect(ANNUAIRE).not.toContain('JOIN gestion_affectation a ON a.evenement_id = e.id AND a.actif');
    /* « en cours » reste demandé à la frise, comme avant */
    expect(ANNUAIRE.match(/WHERE \$\{sqlEvenementOuvertParLaFrise\('e'\)\}\s+AND e\.id IN \(\$\{sqlEvenementsDuBien\(/g)).toHaveLength(2);
  });
  it('la liste du cadre « Période » appelle la même fonction : la bande et la liste restent d’accord par construction', () => {
    expect(HISTO).toContain("import { sqlEvenementsDuBien, sqlNbMailsDuBienDansLEvenement } from './evenementsDuBienSql';");
    expect(HISTO).toContain("WHERE e.id IN (${sqlEvenementsDuBien('$1', { avecParties, sansLesPieces: true })})");
    expect(HISTO).toContain('LE PRÉDICAT EST **CELUI DU CARTOUCHE DE LA FICHE**, AU MOT PRÈS');
  });
  it('le bloc « Événements » (les frises) lisait déjà les deux axes, et range les événements du plus récent au plus ancien', () => {
    const repo = readFileSync('app/lib/gestion/mongaEtapeRepo.ts', 'utf8').replace(/\s+/g, ' ');
    expect(repo).toContain("WHERE p.sorte = 'lot' AND p.retire_le IS NULL AND p.cle = $1");
    expect(repo).toContain('WHERE e.id IN (SELECT evenement_id FROM par_partie UNION SELECT evenement_id FROM par_mail) ORDER BY e.ouvert_le DESC');
  });
  it('aucune contrainte de la base ne limite un bien à un seul événement : la partie est unique PAR événement', () => {
    const m268 = readFileSync('db/migrations/268_gestion_evenement_qualifie.sql', 'utf8').replace(/\s+/g, ' ');
    expect(m268).toMatch(/UNIQUE INDEX[^;]*gestion_evenement_partie[^;]*\(evenement_id, sorte, cle\)/i);
    expect(m268).not.toMatch(/UNIQUE INDEX[^;]*gestion_evenement_partie[^;]*\(sorte, cle\)\s*WHERE/i);
  });
});

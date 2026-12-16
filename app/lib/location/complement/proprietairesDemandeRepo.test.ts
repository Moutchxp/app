import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 16/12/2026, 10h21) — LA COLONNE « PROPRIÉTAIRE » DE TOUTES LES DEMANDES DU SUIVI, EN LECTURES GROUPÉES (lecture seule).
 * ① les propriétaires des biens (règle de la fiche), ② les destinataires hors de ces listes, ③ les coordonnées de toutes ces personnes — jamais une
 * lecture par ligne. Annuaire et base SIMULÉS : les appels, leurs paramètres, et ce que chaque demande reçoit.
 */
const emis: { sql: string; params: unknown[] }[] = [];
let rendues: Record<string, unknown>[] = [];
const proprietairesDesBiens = vi.fn();
const contactsDesPersonnes = vi.fn();
vi.mock('../../gestion/annuaireRepo', () => ({ proprietairesDesBiens: (...a: unknown[]) => proprietairesDesBiens(...a), contactsDesPersonnes: (...a: unknown[]) => contactsDesPersonnes(...a) }));
vi.mock('../../gestion/personneVivanteSql', () => ({ sqlPersonneVivante: async (a: string) => `${a}.supprime_le IS NULL` }));
vi.mock('../../db/client', () => ({
  query: vi.fn(async (sql: string, params: unknown[] = []) => { emis.push({ sql: sql.replace(/\s+/g, ' ').trim(), params }); return { rows: rendues, rowCount: rendues.length }; }),
}));

import { proprietairesDesDemandes } from './proprietairesDemandeRepo';

const tel = { id: 1, sorte: 'telephone', valeur: '+33641414141', affichage: '06 41 41 41 41', libelle: 'Mobile', typeAnnotation: null, note: null, absent: false };
const mailA = { id: 2, sorte: 'email', valeur: 'a@exemple.test', affichage: 'a@exemple.test', libelle: 'E-mail', typeAnnotation: null, note: null, absent: false };
const mailB = { id: 3, sorte: 'email', valeur: 'b@exemple.test', affichage: 'b@exemple.test', libelle: 'E-mail', typeAnnotation: null, note: null, absent: false };

beforeEach(() => {
  emis.length = 0; rendues = [];
  proprietairesDesBiens.mockReset(); contactsDesPersonnes.mockReset();
  proprietairesDesBiens.mockResolvedValue(new Map([[5, [{ id: 11, nom: 'M. A' }]], [7, [{ id: 11, nom: 'M. A' }, { id: 12, nom: 'Mme B' }]]]));
  contactsDesPersonnes.mockResolvedValue(new Map([[11, [tel, mailA]], [12, [mailB]]]));
});

describe('proprietairesDesDemandes', () => {
  it('trois lectures au plus pour toute la liste : les biens, puis les coordonnées de TOUTES les personnes en une fois ; rien à lire de plus quand les destinataires sont sur leurs fiches', async () => {
    const m = await proprietairesDesDemandes([{ id: 1, lotId: 5, proprietaireId: 11 }, { id: 2, lotId: 7, proprietaireId: 12 }, { id: 3, lotId: 5, proprietaireId: 11 }]);
    expect(proprietairesDesBiens).toHaveBeenCalledTimes(1);
    expect(proprietairesDesBiens).toHaveBeenCalledWith([5, 7, 5]);
    expect(contactsDesPersonnes).toHaveBeenCalledTimes(1);
    expect(contactsDesPersonnes).toHaveBeenCalledWith('proprietaire', [11, 12]);
    expect(emis).toHaveLength(0);
    // un propriétaire avec téléphone ET e-mail, seul sur son bien
    expect(m.get(1)).toEqual([{ id: 11, nom: 'M. A', destinataire: true, coordonnees: [tel, mailA] }]);
    // deux copropriétaires ; le destinataire (sans téléphone) est marqué
    expect(m.get(2)).toEqual([{ id: 11, nom: 'M. A', destinataire: false, coordonnees: [tel, mailA] }, { id: 12, nom: 'Mme B', destinataire: true, coordonnees: [mailB] }]);
  });

  it('un destinataire hors des fiches lues : son nom lu à part (vivant), en une requête liée ; il est listé et marqué', async () => {
    rendues = [{ id: '20', nom: 'M. ANCIEN ' }];
    const m = await proprietairesDesDemandes([{ id: 4, lotId: 5, proprietaireId: 20 }, { id: 5, lotId: null, proprietaireId: 20 }]);
    expect(emis).toHaveLength(1);
    expect(emis[0]!.sql).toContain('FROM gestion_annuaire_proprietaire pe WHERE pe.id = ANY($1::bigint[]) AND pe.supprime_le IS NULL');
    expect(emis[0]!.sql).toContain('pe.nom_complet AS nom');
    expect(emis[0]!.params).toEqual([[20]]);
    expect(contactsDesPersonnes).toHaveBeenCalledWith('proprietaire', [11, 12, 20]);
    expect(m.get(4)!.map((p) => [p.id, p.nom, p.destinataire])).toEqual([[11, 'M. A', false], [20, 'M. ANCIEN', true]]);
    expect(m.get(5)!.map((p) => p.id)).toEqual([20]);
  });

  it('aucune demande : aucune lecture', async () => {
    expect((await proprietairesDesDemandes([])).size).toBe(0);
    expect(proprietairesDesBiens).not.toHaveBeenCalled();
    expect(contactsDesPersonnes).not.toHaveBeenCalled();
  });

  it('🔒 lecture seule : aucune écriture émise', async () => {
    rendues = [{ id: '20', nom: 'M. ANCIEN' }];
    await proprietairesDesDemandes([{ id: 4, lotId: 5, proprietaireId: 20 }]);
    for (const e of emis) expect(e.sql).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/i);
  });
});

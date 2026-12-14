import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (14/12/2026) — « classement à la validation seulement » : les pièces d'une information se rangent quand un collaborateur la VALIDE (jamais à la
 * réception) ; une valeur REFUSÉE garde ses pièces hors du Drive (marquées refusées). Le rangement lui-même est éprouvé à part (`piecesRangement`) ; ici,
 * qu'il soit appelé au bon moment, pour les bonnes informations. Base doublée.
 */
const base = vi.hoisted(() => ({ aValider: [] as { cle: string; etat: string; v: unknown }[], ecritures: [] as string[] }));
vi.mock('../../db/client', () => {
  const q = async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('SELECT id::text, lot_id::text, proprietaire_id::text, statut, champs FROM location_complement_demande WHERE id = $1')) {
      return { rows: [{ id: '305', lot_id: '781', proprietaire_id: '490', statut: 'retour_partiel', champs: ['pnoDateAnniversaire', 'taxeFonciereMontant', 'taxeFonciereAnnee'] }] };
    }
    if (s.includes('SELECT cle, etat, valeur_proposee AS v FROM location_complement_champ')) {
      return { rows: base.aValider.filter((x) => params[1] === null || params[1] === undefined || x.cle === params[1]) };
    }
    base.ecritures.push(s.slice(0, 60));
    return { rows: [] };
  };
  return { query: vi.fn(q), withTransaction: vi.fn(async (f: (x: typeof q) => Promise<unknown>) => f(q)) };
});
vi.mock('./traitementRepo', () => ({ aDemanderEncore: vi.fn(async () => []), COLONNES_BIEN: {}, reclasserDemandesOuvertes: vi.fn(async () => 0) }));
const pieces = vi.hoisted(() => ({ ranger: [] as unknown[][], refuser: [] as unknown[][] }));
vi.mock('./piecesRepo', () => ({
  rangerPiecesValidees: vi.fn(async (...a: unknown[]) => { pieces.ranger.push(a); return []; }),
  refuserPieces: vi.fn(async (...a: unknown[]) => { pieces.refuser.push(a); }),
  ecrireEntretienValide: vi.fn(async () => null),
}));

import { refuserValeur, validerValeurs } from './validationRepo';

const AUTEUR = { id: 2, libelle: 'a.jorel@sansvisavis.com' };
beforeEach(() => { base.aValider = []; base.ecritures = []; pieces.ranger = []; pieces.refuser = []; });

describe('🔴 les pièces se rangent À LA VALIDATION', () => {
  it('« Valider » une information : ses pièces se rangent, pour CETTE information seulement', async () => {
    base.aValider = [{ cle: 'pnoDateAnniversaire', etat: 'recu', v: '2027-03-15' }];
    expect(await validerValeurs(305, 'pnoDateAnniversaire', AUTEUR)).toEqual({ etat: 'ok', data: { valides: ['pnoDateAnniversaire'], refus: [] } });
    expect(pieces.ranger).toEqual([[305, ['pnoDateAnniversaire'], AUTEUR]]);
  });
  it('rien de validé (rien à valider) : aucun rangement', async () => {
    expect((await validerValeurs(305, 'pnoDateAnniversaire', AUTEUR)).etat).toBe('refus');
    expect(pieces.ranger).toEqual([]);
  });
  it('« Refuser » : les pièces de l’information sont marquées refusées — l’année de la taxe foncière refusée vise l’avis, porté par le montant', async () => {
    base.aValider = [{ cle: 'taxeFonciereAnnee', etat: 'propose', v: 2025 }, { cle: 'pnoDateAnniversaire', etat: 'propose', v: '2027-03-15' }];
    await refuserValeur(305, 'taxeFonciereAnnee', AUTEUR);
    await refuserValeur(305, 'pnoDateAnniversaire', AUTEUR);
    expect(pieces.refuser).toEqual([[305, 'taxeFonciereMontant', AUTEUR], [305, 'pnoDateAnniversaire', AUTEUR]]);
    expect(pieces.ranger).toEqual([]);
  });
});

describe('🔴🔴 (Arno, 14/12/2026) le décompte de charges : validé, il reste DANS LA DEMANDE', () => {
  it('« Valider » l’exercice et la date : rien n’est écrit sur la fiche du bien ; l’historique du bien le dit ; le rangement est appelé (il écarte lui-même le décompte)', async () => {
    // « À valider toujours » : jamais recopiées à la réception (état « proposé ») — c'est le « Valider » qui écrirait… et n'écrit rien sur la fiche
    base.aValider = [{ cle: 'decompteExercice', etat: 'propose', v: 2025 }, { cle: 'decompteAgo', etat: 'propose', v: '2026-06-12' }];
    expect(await validerValeurs(305, null, AUTEUR)).toEqual({ etat: 'ok', data: { valides: ['decompteExercice', 'decompteAgo'], refus: [] } });
    expect(base.ecritures.filter((s) => s.includes('gestion_annuaire_lot'))).toEqual([]);
    expect(base.ecritures.filter((s) => s.startsWith('INSERT INTO gestion_journal')).length).toBe(2);
    expect(pieces.ranger).toEqual([[305, ['decompteExercice', 'decompteAgo'], AUTEUR]]);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (14/12/2026) — « les attestations d'entretien diverses » : choisir l'entretien (le même que le module Entretiens), sa date, l'attestation
 * facultative ; « les dates validées alimentent la fiche ET les modules de suivi existants comme une saisie manuelle (mêmes champs, mêmes pastilles, pas de
 * double saisie) ». CE QUI SE DEMANDE : les entretiens EN COURS du bien dont la date est à renseigner, dépassée ou proche (45 jours) ; CE QUI S'ÉCRIT au
 * « Valider » : avec l'attestation → « Facture reçue » du module ; sans → le dernier entretien déclaré (s'il n'a pas de date). Base et module doublés.
 */
const base = vi.hoisted(() => ({ entretien: { id: '26', sorte: 'chaudiere', nom: null as string | null, d: null as string | null, p: 12 }, pieces: [] as Record<string, unknown>[],
  dus: [] as { id: string; sorte: string; nom: string | null }[], lus: [] as unknown[][] }));
vi.mock('../../db/client', () => ({
  query: vi.fn(async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('information_schema.columns')) return { rows: [{ n: 1 }] };
    if (s.includes('SELECT sorte, nom FROM gestion_lot_entretien WHERE id = $1 AND lot_id = $2')) return { rows: [{ sorte: base.entretien.sorte, nom: base.entretien.nom }] };
    if (s.includes('FROM gestion_lot_entretien WHERE lot_id = $1 AND sorte = $2')) return { rows: [base.entretien] };
    if (s.includes('FROM gestion_lot_entretien WHERE lot_id = $1 AND retire_le IS NULL')) { base.lus.push(params); return { rows: base.dus }; }
    if (s.includes('FROM location_complement_piece p LEFT JOIN LATERAL')) return { rows: base.pieces };
    return { rows: [] };
  }),
  withTransaction: vi.fn(),
}));
const module = vi.hoisted(() => ({ factures: [] as unknown[][], declarations: [] as unknown[][] }));
vi.mock('../suiviEntretienRepo', () => ({ enregistrerFactureRecue: vi.fn(async (...a: unknown[]) => { module.factures.push(a); return { etat: 'ok', data: { realisations: 1, nouvellesDates: [] } }; }) }));
vi.mock('../entretienAnnexeRepo', () => ({ poserDateAnniversaireManquante: vi.fn(async (...a: unknown[]) => { module.declarations.push(a); return { ok: true }; }) }));
vi.mock('../../stockage', () => ({ recuperer: vi.fn(async () => Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d])) }));

import { oublierSchemaLocation } from '../sondeLocation';
import { ecrireEntretienValide } from './piecesRepo';
import { manquesEntretiensEnBase } from './demandeRepo';

const AUTEUR = { id: 2, libelle: 'a.jorel@sansvisavis.com' };
const D = { id: 305, lot_id: 781 };
const piece = (taille: number) => ({ id: '9', demande_id: '305', reponse_id: '240', cle: 'entretien_25_chaudiere', nom: 'attestation chaudière.pdf', type_mime: 'application/pdf', taille,
  cle_stockage: 'location/complements/entrantes/00000000-0000-4000-8000-000000000009.pdf', recu_le: new Date('2026-12-10T10:00:00Z'), etat: null });

beforeEach(() => {
  oublierSchemaLocation();
  base.entretien = { id: '26', sorte: 'chaudiere', nom: null, d: null, p: 12 }; base.pieces = []; base.dus = []; base.lus = [];
  module.factures = []; module.declarations = [];
});

describe('🔴 ce qui se demande : les entretiens en cours du bien, à dater ou à jour bientôt dépassé', () => {
  it('une information par entretien (le seuil du module : 45 jours) ; sa clé le désigne', async () => {
    base.dus = [{ id: '25', sorte: 'chaudiere', nom: null }, { id: '31', sorte: 'autre', nom: 'VMC' }];
    expect(await manquesEntretiensEnBase(781)).toEqual(['entretien_25_chaudiere', 'entretien_31_a_vmc']);
    expect(base.lus).toEqual([[781, 45]]);
  });
});

describe('🔴 la date validée, écrite par le MODULE ENTRETIENS, comme à la main', () => {
  it('avec l’attestation : « Facture reçue » — l’entretien EN COURS (retrouvé par sa lignée), la date, le fichier', async () => {
    base.pieces = [piece(5)];
    expect(await ecrireEntretienValide(D, 'entretien_25_chaudiere', '2026-03-12', AUTEUR)).toBeNull();
    expect(module.factures).toHaveLength(1);
    const [lot, brut, fichier, auteur] = module.factures[0] as [number, unknown, { nom: string; typeMime: string; octets: Buffer }, unknown];
    expect([lot, brut, fichier.nom, fichier.typeMime, fichier.octets.byteLength, auteur]).toEqual([781, { dateRealisation: '2026-03-12', entretienIds: [26] },
      'attestation chaudière.pdf', 'application/pdf', 5, AUTEUR]);
    expect(module.declarations).toEqual([]);
  });
  it('sans attestation, un entretien SANS date : le dernier entretien déclaré (la date anniversaire s’en déduit, sa périodicité)', async () => {
    expect(await ecrireEntretienValide(D, 'entretien_25_chaudiere', '2026-03-12', AUTEUR)).toBeNull();
    expect(module.declarations).toEqual([[781, 26, { sorteDate: 'dernier', dateDernierEntretien: '2026-03-12', periodicite: 12 }, AUTEUR]]);
    expect(module.factures).toEqual([]);
  });
  it('sans attestation, un entretien DÉJÀ daté : refusé, la raison dite (le module exige le justificatif) — rien n’est écrit', async () => {
    base.entretien = { ...base.entretien, d: '2027-03-12' };
    expect(await ecrireEntretienValide(D, 'entretien_25_chaudiere', '2026-03-12', AUTEUR)).toContain('Sans attestation, la date d’un entretien déjà daté ne s’enregistre pas');
    expect([module.factures, module.declarations]).toEqual([[], []]);
  });
  it('une attestation de plus de 10 Mo (la limite du module) : refusée avec la raison ; rien n’est écrit', async () => {
    base.pieces = [piece(10 * 1024 * 1024 + 1)];
    expect(await ecrireEntretienValide(D, 'entretien_25_chaudiere', '2026-03-12', AUTEUR)).toBe(
      'L’attestation dépasse 10 Mo : le module Entretiens ne la prend pas. Enregistrez la réalisation depuis l’écran Entretiens avec une version plus légère.');
    expect(module.factures).toEqual([]);
  });
});

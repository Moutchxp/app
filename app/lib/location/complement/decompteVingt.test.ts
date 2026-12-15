import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 LE DÉCOMPTE DE CHARGES ET LE SUIVI DES 20 % (Arno, 14/12/2026, décision (A)) ════════════════════════════════════════════════════════════════
 * ARNO : « 1. Rattachement automatique par bien (annexes comprises) et exercice, comme tu le proposes ; pas de migration. 2. Sur la ligne du suivi « 20 % à
 * restituer » : capsule « Décompte reçu — prêt à restituer » (pas de catégorie à part), avec le lien du document, repris dans « Faire restitution ». 3. Une
 * AGO projetée dont la date est validée devient l'AGO officielle tenue : OUI. »
 * Épreuves : le rapprochement PUR (même bien ou annexe, même exercice ; sans exercice : même AGO ; le plus récent) ; la lecture des décomptes VALIDÉS (SQL par
 * fragments) et de leur document (le Drive s'il est rangé, sinon la pièce reçue ; jamais une pièce refusée) ; l'AGO du décompte, AG tenue OFFICIELLE,
 * jamais en double. Base doublée.
 */
const base = vi.hoisted(() => ({
  sql: [] as string[], annexes: [] as { parent: string; annexe: string }[], decomptes: [] as Record<string, unknown>[], pieces: [] as Record<string, unknown>[],
  historique: true, entrees: [] as unknown[], ajouts: [] as unknown[], journal: [] as unknown[][],
}));
vi.mock('../../db/client', () => ({
  query: vi.fn(async (sql: string, p: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    base.sql.push(s);
    if (s.includes('FROM gestion_lot_annexe ax')) return { rows: base.annexes };
    if (s.includes('FROM location_complement_demande d JOIN location_complement_champ c')) return { rows: base.decomptes };
    if (s.includes('INSERT INTO gestion_journal')) base.journal.push(p);
    return { rows: [] };
  }),
  withTransaction: vi.fn(),
}));
vi.mock('../sondeLocation', () => ({ colonneExisteMemo: vi.fn(async () => true), oublierSchemaLocation: vi.fn() }));
vi.mock('./piecesRepo', () => ({ piecesEnBase: vi.fn(async () => true), piecesDesDemandes: vi.fn(async () => base.pieces) }));
// 🔴🔴 (Arno, 15/12/2026) la date de clôture des comptes de la copropriété du bien (512) : le bien 10 l'a (30/06), les autres non
vi.mock('./clotureComptesRepo', () => ({ arreteDuLot: vi.fn(async (lotId: number) => (lotId === 10 ? { jour: 30, mois: 6 } : null)) }));
vi.mock('../agCoproprieteRepo', () => ({
  historiqueAgDisponible: vi.fn(async () => base.historique),
  coproprieteDeCle: vi.fn(async () => ({ id: 12, libelle: 'COPRO _TEST' })),
  entreesAg: vi.fn(async () => base.entrees),
  ajouterEntreesAg: vi.fn(async (_q: unknown, cible: unknown, entrees: unknown[], origine: unknown) => { base.ajouts.push({ cible, entrees, origine }); return entrees.length; }),
  contexteAgDuLot: vi.fn(), coproprietesPourLot: vi.fn(),
}));
import { decompteDeLaLigne, LIBELLE_DECOMPTE_RECU, texteDecompte, type DecompteRecu, type SuiviVingt } from '../vingtPourcent';
import { biensLies, decomptesValides, lienPieceRecue } from './decompteRepo';
import { enregistrerAgoDuDecompte } from '../immeubleAgRepo';

beforeEach(() => { Object.assign(base, { sql: [], annexes: [], decomptes: [], pieces: [], historique: true, entrees: [], ajouts: [], journal: [] }); });

const d = (o: Partial<DecompteRecu>): DecompteRecu => ({ demandeId: 305, lotId: 9, exercice: 2025, ago: '2026-06-12', valideLe: '2026-12-14T10:00:00', document: null, ...o });
const suivi = (exercice: string | null, ago: string | null): SuiviVingt => (ago === null ? { etat: 'sans_ago', exercice, mention: '—' }
  : { etat: 'ok', exercice, ago: { date: ago, statut: 'projetee' }, incertaine: exercice === null, limite: '2026-07-12', alerte: 'a_venir', joursRestants: 10 });

describe('🔴🔴 ① le rapprochement : même bien (annexes comprises), même exercice', () => {
  it('le bien de la ligne ou son annexe, l’exercice clos la même année ; un autre bien, un autre exercice : non', () => {
    const l = { suivi: suivi('2025-12-31', '2026-06-12') };
    const biens = new Set([9, 10]);
    expect(decompteDeLaLigne(l, biens, [d({ lotId: 99 }), d({ exercice: 2024 })])).toBeNull();
    expect(decompteDeLaLigne(l, biens, [d({ lotId: 99 }), d({ demandeId: 306, lotId: 10 })])?.demandeId).toBe(306);
  });
  it('plusieurs : le plus récemment validé ; sans exercice connu (arrêté manquant) : celui de l’AGO qui compte ; sans AGO : aucun', () => {
    const biens = new Set([9]);
    expect(decompteDeLaLigne({ suivi: suivi('2025-12-31', '2026-06-12') }, biens, [d({ demandeId: 1, valideLe: '2026-12-01T09:00:00' }), d({ demandeId: 2, valideLe: '2026-12-14T09:00:00' })])?.demandeId).toBe(2);
    expect(decompteDeLaLigne({ suivi: suivi(null, '2026-06-12') }, biens, [d({ exercice: 2019 })])?.exercice).toBe(2019);
    expect(decompteDeLaLigne({ suivi: suivi(null, '2026-06-30') }, biens, [d({})])).toBeNull();
    expect(decompteDeLaLigne({ suivi: suivi(null, null) }, biens, [d({})])).toBeNull();
  });
  it('les mots : la capsule, l’exercice et l’AGO', () => {
    expect(LIBELLE_DECOMPTE_RECU).toBe('Décompte reçu — prêt à restituer');
    expect(texteDecompte(d({}))).toBe('Décompte de charges : exercice 2025, AGO du 12/06/2026');
  });
});

describe('🔴🔴 la lecture : les décomptes VALIDÉS, leur document ; les biens liés', () => {
  it('les biens liés : le bien, ses annexes (non détachées), son bien principal s’il est une annexe', async () => {
    base.annexes = [{ parent: '9', annexe: '10' }, { parent: '20', annexe: '30' }];
    const r = await biensLies([9, 30, 40]);
    expect([...r.entries()].map(([k, v]) => [k, [...v].sort((a, b) => a - b)])).toEqual([[9, [9, 10]], [30, [20, 30]], [40, [40]]]);
    const s = base.sql.find((x) => x.includes('FROM gestion_lot_annexe ax'))!;
    expect(s).toContain('JOIN gestion_annuaire_lot af ON af.id = ax.annexe_id AND af.annexe_detachee_le IS NULL');
    expect(s).toContain('WHERE ax.parent_id = ANY($1::bigint[]) OR ax.annexe_id = ANY($1::bigint[])');
  });
  it('la date VALIDÉE ; l’exercice : celui d’une demande d’avant, sinon DÉDUIT (clôture de la réponse, sinon de la copropriété) ; le document : le Drive s’il y est rangé, sinon la pièce reçue — jamais une pièce refusée', async () => {
    base.decomptes = [{ demande: '305', lot: '9', exercice: '2025', ago: '2026-06-12', cloture: null, valide_le: '2026-12-14T10:00:00' },
      { demande: '306', lot: '10', exercice: '2024', ago: '2025-06-20', cloture: null, valide_le: '2026-12-13T10:00:00' },
      // illisible, sans clôture ni date d'arrêté pour le bien 9 : l'exercice reste inconnu — pas rattaché
      { demande: '307', lot: '9', exercice: 'n’importe', ago: '2026-06-12', cloture: null, valide_le: '2026-12-14T10:00:00' },
      // 🔴🔴 (15/12/2026) sans exercice : la clôture donnée par le propriétaire (31/12) → 2025 ; celle de la copropriété du bien 10 (30/06) → 2026
      { demande: '308', lot: '9', exercice: null, ago: '2026-06-12', cloture: '31/12', valide_le: '2026-12-15T10:00:00' },
      { demande: '309', lot: '10', exercice: null, ago: '2026-11-15', cloture: null, valide_le: '2026-12-15T11:00:00' }];
    base.pieces = [
      { id: 2, demandeId: 305, cle: 'decompteAgo', nom: 'decompte.pdf', etat: 'rangee', lien: 'https://drive.google.com/file/d/_TEST/view', recuLe: '2026-12-14T09:00:00Z' },
      { id: 3, demandeId: 305, cle: 'agoDerniere', nom: 'pv.pdf', etat: 'rangee', lien: 'https://drive/pv', recuLe: '2026-12-14T09:30:00Z' },
      { id: 4, demandeId: 306, cle: 'decompteAgo', nom: 'refuse.pdf', etat: 'refusee', lien: null, recuLe: '2026-12-13T09:30:00Z' },
      { id: 5, demandeId: 306, cle: 'decompteAgo', nom: 'recu.pdf', etat: 'a_ranger', lien: null, recuLe: '2026-12-13T09:00:00Z' }];
    expect(await decomptesValides([9, 10])).toEqual([
      { demandeId: 305, lotId: 9, exercice: 2025, ago: '2026-06-12', valideLe: '2026-12-14T10:00:00', document: { id: 2, nom: 'decompte.pdf', lien: 'https://drive.google.com/file/d/_TEST/view' } },
      { demandeId: 306, lotId: 10, exercice: 2024, ago: '2025-06-20', valideLe: '2026-12-13T10:00:00', document: { id: 5, nom: 'recu.pdf', lien: '/api/admin/location/complement?piece=5' } },
      { demandeId: 308, lotId: 9, exercice: 2025, ago: '2026-06-12', valideLe: '2026-12-15T10:00:00', document: null },
      { demandeId: 309, lotId: 10, exercice: 2026, ago: '2026-11-15', valideLe: '2026-12-15T11:00:00', document: null }]);
    const s = base.sql.find((x) => x.includes('FROM location_complement_demande d JOIN location_complement_champ c'))!;
    for (const f of ["c.cle IN ('decompteExercice', 'decompteAgo', 'decompteCloture')", "c.etat = 'recu' AND c.pris_en_compte_le IS NOT NULL", "HAVING bool_or(c.cle = 'decompteAgo')", 'd.lot_id = ANY($1::bigint[])']) {
      expect(s, f).toContain(f);
    }
    expect(lienPieceRecue(7)).toBe('/api/admin/location/complement?piece=7');
  });
  it('aucun bien : aucune lecture', async () => {
    expect(await decomptesValides([])).toEqual([]);
    expect(base.sql).toEqual([]);
  });
});

describe('🔴🔴 ③ l’AGO du décompte validé : une AG TENUE, OFFICIELLE (la projection n’a plus cours), jamais en double', () => {
  const IMMEUBLE = { cle: '8 rue _test', libelle: '8 rue _TEST' };
  const AUTEUR = { id: 2, libelle: 'Arno' } as never;
  it('ajoutée « Dernière AG », officielle, « fiche du bien » ; journalisée', async () => {
    expect(await enregistrerAgoDuDecompte(IMMEUBLE, '2026-06-12', 781, AUTEUR)).toEqual({ ok: true, ecrit: true });
    expect(base.ajouts).toEqual([{ cible: { coproprieteId: 12, cle: '8 rue _test', lotId: 781, sortieId: null }, entrees: [{ type: 'derniere', statut: 'officielle', date: '2026-06-12' }],
      origine: 'fiche_bien' }]);
    expect(String(base.journal[0]?.[1])).toBe('AGO du 2026-06-12 (décompte de charges validé) : AG tenue, officielle — copropriété « COPRO _TEST »');
  });
  it('une AGO officielle à cette date (dernière ou prochaine) : rien ; sans l’historique des AG : rien ; une date illisible : refusée', async () => {
    base.entrees = [{ type: 'prochaine', statut: 'officielle', date: '2026-06-12' }];
    expect(await enregistrerAgoDuDecompte(IMMEUBLE, '2026-06-12', 781, AUTEUR)).toEqual({ ok: true, ecrit: false });
    base.entrees = [{ type: 'prochaine', statut: 'projetee', date: '2026-06-12' }];
    expect(await enregistrerAgoDuDecompte(IMMEUBLE, '2026-06-12', 781, AUTEUR)).toEqual({ ok: true, ecrit: true });
    base.historique = false; base.ajouts = [];
    expect(await enregistrerAgoDuDecompte(IMMEUBLE, '2025-06-12', 781, AUTEUR)).toEqual({ ok: true, ecrit: false });
    expect(await enregistrerAgoDuDecompte(IMMEUBLE, '12/06/2026', 781, AUTEUR)).toMatchObject({ ok: false });
    expect(base.ajouts).toEqual([]);
  });
});

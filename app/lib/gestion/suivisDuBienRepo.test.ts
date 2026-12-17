import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (17/12/2026) — « Suivis et historiques » : la lecture d'UN bien. Les boîtes des cinq suivis sont lues par LA lecture commune des écrans
 * (`mailsDeLaBoite`, `comptesDesFils`, `echangesDeLaLigne`), le Complément par sa bande (`historiqueComplementsDuLot`) ; RIEN n'est écrit ni recopié.
 * Base doublée : aucune connexion.
 */
const query = vi.fn();
const mailsDeLaBoite = vi.fn();
const comptesDesFils = vi.fn();
const historiqueComplementsDuLot = vi.fn();
vi.mock('../db/client', () => ({ query: (...a: unknown[]) => query(...a) }));
vi.mock('./boitesAnnexesRepo', () => ({ mailsDeLaBoite: (...a: unknown[]) => mailsDeLaBoite(...a) }));
vi.mock('../location/mailVingtPourcentRepo', () => ({ comptesDesFils: (...a: unknown[]) => comptesDesFils(...a) }));
vi.mock('../location/complement/historiqueBienRepo', () => ({ historiqueComplementsDuLot: (...a: unknown[]) => historiqueComplementsDuLot(...a) }));
vi.mock('../location/sondeLocation', () => ({ colonneExisteMemo: async () => true }));

const { suivisDuBien, SQL_SORTIES_DU_BIEN } = await import('./suivisDuBienRepo');

const m = (le: string, filId: number | null) => ({ le, a: ['a.jorel+test@sansvisavis.com'], copies: 0, modele: null, lien: null, messageId: filId === null ? null : filId * 10, filId });
const LIGNE_COMPLEMENT = { cle: 'mail-1', demandeId: 3, quand: '2026-12-10T08:00:00.000Z', sens: 'envoye', sorte: 'demande', ecarts: [{ cle: 'decompteAgo', decision: null }, { cle: 'x', decision: 'confirmer' }] };

/** Les boîtes du bien 77 : Assurance locataire (deux locataires), Taxe foncière ; 20 % : une sortie validée (900) sans aucun mail ; le reste vide. */
function boites(): void {
  mailsDeLaBoite.mockImplementation(async (module: string, ids: number[]) => {
    if (module === 'assurance_locataire') return new Map([['77-5', [m('2026-11-02T09:00', 10)]], ['77-6', [m('2026-12-16T09:00', 11), m('2026-12-16T10:00', null)]]]);
    if (module === 'taxe_fonciere') return new Map([['77', [m('2026-10-01T09:00', 12)]]]);
    if (module === 'vingt_pourcent') { expect(ids).toEqual([900]); return new Map(); }
    return new Map();
  });
  comptesDesFils.mockImplementation(async (fils: number[]) => new Map(fils.map((f) => [f, { nombre: f === 11 ? 3 : 2, dernierLe: f === 11 ? '2026-12-16T09:40' : f === 12 ? '2026-10-03T14:00' : '2026-11-02T09:00' }])));
  query.mockImplementation(async (sql: string) => {
    if (sql.includes('gestion_location_sortie_validee')) return { rows: [{ id: '900', date_sortie: '2026-10-15', locataires: ['Albert _TEST'] }] };
    if (sql.includes('gestion_suivi_mail m')) return { rows: [{ suivi: 'taxe_fonciere', nom: 'Marie _TEST PROPRIÉTAIRE' }] };
    if (sql.includes('FROM gestion_annuaire_locataire')) return { rows: [{ id: '5', nom: 'Zoé _TEST' }, { id: '6', nom: 'Albert _TEST' }] };
    if (sql.includes('FROM gestion_annuaire_proprietaire')) return { rows: [] };
    throw new Error(`requête inattendue : ${sql.slice(0, 80)}`);
  });
}

beforeEach(() => { vi.clearAllMocks(); });

describe('🔴 les suivis d’un bien : la lecture', () => {
  it('une ligne par suivi UTILISÉ, son nombre de mails (chaque fil une fois, + le mail pas encore capturé), du plus récent au plus ancien ; aucune pour un suivi sans mail', async () => {
    boites();
    historiqueComplementsDuLot.mockResolvedValue([LIGNE_COMPLEMENT, { ...LIGNE_COMPLEMENT, cle: 'reponse-4', quand: '2026-12-12T08:00:00.000Z', ecarts: [] }]);
    const s = await suivisDuBien(77);
    expect(s.map((x) => [x.titre, x.mails, x.dernierLe])).toEqual([
      ['Suivi Assurance locataire', 2 + 3 + 1, '2026-12-16T10:00'],
      ['Suivi Complément propriétaire', 2, '2026-12-12T09:00'],
      ['Suivi Taxe foncière', 2, '2026-10-03T14:00'],
    ]);
    // la même lecture que les écrans des suivis, pour CE bien seul ; le 20 % par les sorties validées du bien
    expect(mailsDeLaBoite.mock.calls.map(([mod, ids]) => [mod, ids])).toEqual([['vingt_pourcent', [900]], ['entretiens', [77]], ['assurance_locataire', [77]],
      ['assurance_pno', [77]], ['taxe_fonciere', [77]]]);
    expect(comptesDesFils).toHaveBeenCalledTimes(1);
    expect([...comptesDesFils.mock.calls[0][0]].sort()).toEqual([10, 11, 12]);
  });

  it('plusieurs dossiers d’un même module : UNE ligne, leurs intitulés (locataire, propriétaire), le plus récent d’abord', async () => {
    boites(); historiqueComplementsDuLot.mockResolvedValue([]);
    const s = await suivisDuBien(77);
    const al = s.find((x) => x.module === 'assurance_locataire')!;
    expect(al.dossiers.map((d) => [d.cle, d.intitule, d.echanges.nombre])).toEqual([['77-6', 'Albert _TEST (locataire)', 4], ['77-5', 'Zoé _TEST (locataire)', 2]]);
    expect(s.find((x) => x.module === 'taxe_fonciere')!.dossiers.map((d) => d.intitule)).toEqual(['Propriétaire : Marie _TEST PROPRIÉTAIRE']);
    // le Complément sans ligne : pas de « Suivi Complément propriétaire »
    expect(s.some((x) => x.module === 'complement')).toBe(false);
  });

  it('le Complément : ses lignes (mails et réponses), et les dates d’AGO qui attendent une décision', async () => {
    mailsDeLaBoite.mockResolvedValue(new Map()); comptesDesFils.mockResolvedValue(new Map());
    query.mockResolvedValue({ rows: [] });
    historiqueComplementsDuLot.mockResolvedValue([LIGNE_COMPLEMENT]);
    expect(await suivisDuBien(78)).toEqual([{ module: 'complement', titre: 'Suivi Complément propriétaire', mails: 1, dernierLe: '2026-12-10T09:00', dossiers: [], ecartsEnAttente: 1 }]);
  });

  it('un bien sans aucun suivi : aucune ligne ; le Complément illisible ne cache pas les autres suivis', async () => {
    mailsDeLaBoite.mockResolvedValue(new Map()); comptesDesFils.mockResolvedValue(new Map()); query.mockResolvedValue({ rows: [] });
    historiqueComplementsDuLot.mockResolvedValue([]);
    expect(await suivisDuBien(79)).toEqual([]);
    boites();
    historiqueComplementsDuLot.mockRejectedValue(new Error('base'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await suivisDuBien(77)).map((x) => x.module)).toEqual(['assurance_locataire', 'taxe_fonciere']);
  });

  it('🔴 LECTURE SEULE, AUCUNE COPIE : ni INSERT, ni UPDATE, ni DELETE dans la lecture ni dans sa route ; les sorties lues par le bien', () => {
    for (const f of ['app/lib/gestion/suivisDuBienRepo.ts', 'app/lib/gestion/suivisDuBien.ts', 'app/(admin)/api/admin/gestion/historique/suivis/route.ts']) {
      expect(readFileSync(f, 'utf8')).not.toMatch(/\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|TRUNCATE)\b/i);
    }
    expect(SQL_SORTIES_DU_BIEN.replace(/\s+/g, ' ')).toContain('FROM gestion_location_sortie_validee s WHERE s.lot_id = $1');
  });
});

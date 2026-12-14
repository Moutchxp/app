import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (14/12/2026) — « Complément propriétaire » à tout moment : ce que le sélecteur lit pour UN bien. Les propriétaires actuels (le principal
 * d'abord), chacun avec SES champs d'identité manquants (cloisonnement), ses e-mails (le principal en tête), sa civilité ; ce qui manque au bien, par le
 * MÊME calcul que la création d'une demande ; les demandes encore ouvertes. Base simulée (routage par fragments), aucune écriture.
 */
const base = vi.hoisted(() => ({
  proprietaires: new Map<number, { nom: string; prenom: string | null; civilite: string | null; adresse: string | null; telephones: number; emails: string[] }>(),
  lotProprietaires: [] as number[],
  lot: {} as Record<string, unknown>,
  ouvertes: [] as { id: string; statut: string; cree_le: Date; nom: string }[],
  ecritures: [] as string[],
  demandesLues: [] as unknown[][],
}));
vi.mock('../../db/client', () => {
  const q = async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('FROM gestion_annuaire_proprietaire p')) {
      const ids = (params[0] as number[]).filter((id) => base.proprietaires.has(id));
      return { rows: ids.map((id) => { const p = base.proprietaires.get(id)!; return { id: String(id), nom: p.nom, prenom: p.prenom, civilite: p.civilite, adresse: p.adresse, a_adresse: p.adresse !== null, telephones: p.telephones, emails: p.emails }; }) };
    }
    if (s.includes('SELECT x.id::text FROM')) return { rows: base.lotProprietaires.map((id) => ({ id: String(id) })) };
    if (s.includes('FROM gestion_annuaire_lot WHERE id = $1')) return { rows: Number(params[0]) === 9 ? [base.lot] : [] };
    if (s.includes('FROM gestion_lot_annexe')) return { rows: [] };
    if (/information_schema|to_regclass|gestion_location_taxe_fonciere|gestion_copropriete|gestion_immeuble_ag|SELECT immeuble, adresse, categorie/.test(s)) return { rows: [] };
    if (s.includes('FROM location_complement_demande')) { base.demandesLues.push(params); return { rows: base.ouvertes }; }
    base.ecritures.push(s);
    return { rows: [] };
  };
  return { query: vi.fn(q), withTransaction: vi.fn(async (f: (x: typeof q) => Promise<unknown>) => f(q)) };
});
vi.mock('../mailPortefeuilleRepo', () => ({ emailDeLAuteur: vi.fn(async () => ({ email: 'collegue@exemple.test', nom: 'Collègue' })) }));
const dispo = vi.hoisted(() => ({ ok: true }));
vi.mock('./publicRepo', () => ({ complementDisponible: () => dispo.ok }));

import { biensDuProprietaire, selecteurDuLot, typeDuBien } from './selecteurRepo';
import { MOTIF_INDISPONIBLE } from './demandeRepo';

const AUTEUR = { id: 3, libelle: 'collegue@exemple.test' };

beforeEach(() => {
  dispo.ok = true;
  base.proprietaires = new Map([
    [1, { nom: 'DUPONT', prenom: 'Paul', civilite: 'M.', adresse: '1 rue A', telephones: 0, emails: ['paul@exemple.test', 'paul.pro@exemple.test'] }],
    [2, { nom: 'MARTIN', prenom: null, civilite: null, adresse: null, telephones: 1, emails: [] }],
  ]);
  base.lotProprietaires = [1, 2];
  base.lot = { id: '9', adresse: '3 rue du Port', code_postal: '92400', commune: 'COURBEVOIE', categorie: 'parking', parking_type: null, parking_situation: 'interieur',
    surface_m2: null, copropriete: false, num_lot_copro: null, id_fiscal: null, assurance_pno: null, commentaire: 'NOTE INTERNE' };
  base.ouvertes = [{ id: '41', statut: 'en_attente', cree_le: new Date('2026-12-10T09:00:00Z'), nom: 'Paul DUPONT' }];
  base.ecritures = []; base.demandesLues = [];
});

describe('🔴 la lecture du sélecteur d’un bien', () => {
  it('les propriétaires (le principal d’abord), chacun avec SES manques ; les manques du bien ; les demandes ouvertes ; rien n’est écrit', async () => {
    const s = await selecteurDuLot(9, AUTEUR);
    expect(s).not.toBeNull();
    expect(s!.lot).toEqual({ id: 9, adresse: '3 rue du Port, 92400 COURBEVOIE', famille: 'parking' });
    expect(s!.proprietaires.map((p) => [p.id, p.manques, p.emails, p.civiliteConnue])).toEqual([
      [1, ['telephone'], ['paul@exemple.test', 'paul.pro@exemple.test'], true],
      [2, ['prenom', 'adresseResidence', 'email'], [], false],
    ]);
    // le même calcul que la création : un parking hors copropriété — son type, sa surface, son ID fiscal, l'assurance PNO…
    expect(s!.manquesBien).toEqual(expect.arrayContaining(['parkingType', 'surfaceM2', 'idFiscal', 'assurancePno']));
    expect(s!.manquesBien).not.toContain('parkingSituation');
    expect(s!.manquesBien).not.toContain('numLotCopro');
    expect(s!.demandesOuvertes).toEqual([{ id: 41, statut: 'en_attente', creeLe: '2026-12-10T09:00:00.000Z', destinataire: 'Paul DUPONT' }]);
    expect(base.demandesLues).toEqual([[9]]);
    expect([s!.disponible, s!.motifIndisponible, s!.copieA]).toEqual([true, null, 'collegue@exemple.test']);
    expect(base.ecritures).toEqual([]);
  });
  it('un bien introuvable : null ; la page sécurisée hors service : dit', async () => {
    expect(await selecteurDuLot(8, AUTEUR)).toBeNull();
    dispo.ok = false;
    const s = await selecteurDuLot(9, AUTEUR);
    expect([s!.disponible, s!.motifIndisponible]).toEqual([false, MOTIF_INDISPONIBLE]);
  });
});

/* 🔴 Arno (14/12/2026) — écran Compléments : « s'il a plusieurs biens, on sélectionne le bien ». */
describe('🔴 les biens d’un propriétaire (écran Compléments)', () => {
  it('les biens actuels : adresse et type ; le propriétaire désigné est le paramètre lié ; une annexe rattachée, un bien sorti : écartés par la requête', async () => {
    const { query } = await import('../../db/client');
    vi.mocked(query).mockImplementationOnce((async (sql: string, params: unknown[]) => {
      const s = sql.replace(/\s+/g, ' ');
      expect(params).toEqual([7]);
      for (const f of ['lo.proprietaire_id = $1', 'lp.jusqu_a IS NULL', 'lo.sorti_portefeuille_le IS NULL', 'lo.absent_le IS NULL', 'FROM gestion_lot_annexe a WHERE a.annexe_id = lo.id']) expect(s).toContain(f);
      return { rows: [
        { id: '12', adresse: '7 rue A', code_postal: '92400', commune: 'COURBEVOIE', categorie: 'logement', nature: null, type_bien: null, type_logement: 'appartement', type_local: null, parking_type: null },
        { id: '13', adresse: '9 rue B', code_postal: null, commune: null, categorie: null, nature: 'Appartement', type_bien: 'Type 2', type_logement: null, type_local: null, parking_type: null },
      ] };
    }) as never);
    expect(await biensDuProprietaire(7)).toEqual([
      { id: 12, adresse: '7 rue A, 92400 COURBEVOIE', type: 'Logement — Appartement' },
      { id: 13, adresse: '9 rue B', type: 'Appartement · Type 2' }, // sans type précis : celui de l'import
    ]);
  });
  it('le type : précis s’il est connu, sinon celui de l’import', () => {
    const r = { categorie: null, nature: null, typeBien: null, typeLogement: null, typeLocal: null, parkingType: null };
    expect(typeDuBien({ ...r, categorie: 'parking', parkingType: 'box_simple' })).toMatch(/^Parking — /);
    expect(typeDuBien({ ...r, nature: 'Maison', typeBien: 'T4' })).toBe('Maison · T4');
    expect(typeDuBien(r)).toBe('Bien');
  });
});

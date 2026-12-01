import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 10h50) — LA PÉRIODICITÉ D'UN ENTRETIEN ═══════════════════════════════════════════════════════════════════════════
 * « un nouveau champ "périodicité", qui par défaut est sur 12 mois, mais que l'on peut personnaliser comme on le souhaite par période d'un mois.
 * Donc le faire pour chaudière et ramonage, mais aussi pour l'option "autre entretien". » Contrôlée (entier de 1 à 120), enregistrée pour chaque
 * entretien d'un bien, modifiable ; une valeur déjà enregistrée ne change qu'après la fenêtre « ancienne → nouvelle » ; les entretiens existants
 * reçoivent 12 mois (migration 526) ; rien n'est supprimé. Base simulée : rien n'est écrit.
 */
interface Ligne { id: number; lot: number; sorte: string; nom: string | null; d: string | null; p: number; retire: boolean }
let lignes: Ligne[];
let avec526 = true;
let ecritures: string[];
const plat = (s: string) => s.replace(/\s+/g, ' ').trim();
async function q(sql: string, params: unknown[] = []): Promise<{ rows: unknown[] }> {
  const s = plat(sql);
  if (s.startsWith('SELECT entretien_a_prevoir AS a FROM gestion_annuaire_lot')) return { rows: [{ a: true }] };
  if (s.includes('FROM gestion_lot_entretien WHERE lot_id = $1 AND retire_le IS NULL')) {
    if (!avec526 && s.includes('periodicite_mois')) throw new Error('column "periodicite_mois" does not exist');
    return { rows: lignes.filter((l) => l.lot === params[0] && !l.retire).map((l) => ({ id: String(l.id), sorte: l.sorte, nom: l.nom, d: l.d, p: avec526 ? l.p : null })) };
  }
  if (s.startsWith('UPDATE gestion_lot_entretien SET retire_le')) { const l = lignes.find((x) => x.id === params[0])!; l.retire = true; ecritures.push(`retire ${l.id}`); return { rows: [] }; }
  if (s.startsWith('INSERT INTO gestion_lot_entretien')) {
    const p = s.includes('periodicite_mois') ? Number(params[4]) : 12;
    if (p < 1 || p > 120) throw new Error('violates check constraint "gestion_lot_entretien_periodicite_chk"'); // la contrainte de la 526
    lignes.push({ id: 100 + lignes.length, lot: Number(params[0]), sorte: String(params[1]), nom: (params[2] as string | null) ?? null, d: (params[3] as string | null) ?? null, p, retire: false });
    ecritures.push(`ajout ${params[1]} ${p}`);
    return { rows: [] };
  }
  if (s.startsWith('UPDATE gestion_annuaire_lot SET entretien_a_prevoir') || s.startsWith('INSERT INTO gestion_journal')) return { rows: [] };
  throw new Error(`requête non prévue : ${s.slice(0, 120)}`);
}
vi.mock('../db/client', () => ({ query: (s: string, p?: unknown[]) => q(s, p), withTransaction: async (f: (x: typeof q) => unknown) => f(q) }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async (_t: string, c: string) => (c === 'periodicite_mois' ? avec526 : true) }));

const { verifierEntretiens, libellePeriodicite, lirePeriodicite, periodicitesNonConfirmees, PERIODICITES } = await import('./entretien');
const { enregistrerEntretiens, lireEntretiens } = await import('./entretienAnnexeRepo');
const AUTEUR = { id: 5, libelle: 'jb.pons@sansvisavis.com' };

beforeEach(() => {
  avec526 = true; ecritures = [];
  lignes = [{ id: 1, lot: 7, sorte: 'chaudiere', nom: null, d: '2026-10-01', p: 12, retire: false }, { id: 2, lot: 7, sorte: 'autre', nom: 'VMC', d: null, p: 12, retire: false }];
});

describe('🔴 la règle (PUR) : 12 par défaut, un entier de 1 à 120, « Autre entretien » compris', () => {
  it('sans périodicité dite : 12 mois, pour la chaudière, le ramonage et chaque autre entretien', () => {
    const v = verifierEntretiens(true, [{ sorte: 'chaudiere' }, { sorte: 'ramonage', dateAnniversaire: '2026-05-01' }, { sorte: 'autre', nom: 'Climatisation' }]);
    expect(v.ok && v.entretiens.map((e) => e.periodiciteMois)).toEqual([12, 12, 12]);
  });
  it('une valeur personnalisée est gardée (nombre ou texte), même sans date anniversaire', () => {
    const v = verifierEntretiens(true, [{ sorte: 'chaudiere', periodiciteMois: 24 }, { sorte: 'autre', nom: 'VMC', periodiciteMois: '6' }, { sorte: 'ramonage', periodiciteMois: 1 }]);
    expect(v.ok && v.entretiens.map((e) => [e.sorte, e.dateAnniversaire, e.periodiciteMois])).toEqual([['chaudiere', null, 24], ['autre', null, 6], ['ramonage', null, 1]]);
    expect(lirePeriodicite(120)).toBe(120);
  });
  it('0, 121, 1,5, « abc », −3 : refusés, avec le motif', () => {
    for (const p of [0, 121, 1.5, 'abc', -3, '12 mois']) {
      const v = verifierEntretiens(true, [{ sorte: 'autre', nom: 'VMC', periodiciteMois: p }]);
      expect(v).toEqual({ ok: false, motif: 'Entretien 1 : la périodicité est un nombre entier de mois, de 1 à 120.' });
    }
  });
  it('les libellés : « 1 mois », « 2 mois »… « 12 mois (1 an) »… « 24 mois (2 ans) » ; le sélecteur va de 1 à 120', () => {
    expect([1, 2, 11, 12, 18, 24, 120].map(libellePeriodicite)).toEqual(['1 mois', '2 mois', '11 mois', '12 mois (1 an)', '18 mois', '24 mois (2 ans)', '120 mois (10 ans)']);
    expect([PERIODICITES.length, PERIODICITES[0], PERIODICITES.at(-1)]).toEqual([120, 1, 120]);
  });
  it('une périodicité qui change sur un entretien DÉJÀ enregistré doit être confirmée ; un entretien nouveau, non', () => {
    const avant = [{ sorte: 'chaudiere' as const, nom: null, dateAnniversaire: null, periodiciteMois: 12 }, { sorte: 'autre' as const, nom: 'VMC', dateAnniversaire: null, periodiciteMois: 12 }];
    expect(periodicitesNonConfirmees(avant, [{ sorte: 'chaudiere', nom: null, dateAnniversaire: null, periodiciteMois: 24 }, { sorte: 'autre', nom: 'Adoucisseur', dateAnniversaire: null, periodiciteMois: 6 }]))
      .toEqual([{ libelle: 'Chaudière', ancienne: 12, nouvelle: 24 }]);
    expect(periodicitesNonConfirmees(avant, [{ sorte: 'autre', nom: ' vmc ', dateAnniversaire: null, periodiciteMois: 3, periodiciteConfirmee: true }])).toEqual([]);
  });
});

describe('🔴 enregistrée côté serveur, relue ; les entretiens existants à 12 ; rien n’est supprimé', () => {
  it('les entretiens existants (la migration 526 leur donne 12) se relisent à 12 mois', async () => {
    expect((await lireEntretiens(7))?.entretiens.map((e) => [e.sorte, e.periodiciteMois])).toEqual([['chaudiere', 12], ['autre', 12]]);
    const sql = readFileSync('db/migrations/526_location_entretien_periodicite.sql', 'utf8').replace(/\s+/g, ' ');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS periodicite_mois integer NOT NULL DEFAULT 12');
    expect(sql).toContain('CHECK (periodicite_mois BETWEEN 1 AND 120)');
    expect(sql).not.toMatch(/\b(DELETE|DROP|TRUNCATE)\b/);
  });
  it('un nouvel « Autre entretien » à 6 mois : enregistré, puis relu à 6 ; les autres gardés tels quels', async () => {
    const e = [{ sorte: 'chaudiere', dateAnniversaire: '2026-10-01', periodiciteMois: 12 }, { sorte: 'autre', nom: 'VMC', periodiciteMois: 12 },
      { sorte: 'autre', nom: 'Adoucisseur', periodiciteMois: 6 }];
    expect(await enregistrerEntretiens(7, true, e, AUTEUR)).toEqual({ ok: true });
    expect(ecritures).toEqual(['ajout autre 6']);
    expect((await lireEntretiens(7))?.entretiens.map((x) => [x.nom ?? x.sorte, x.periodiciteMois])).toEqual([['chaudiere', 12], ['VMC', 12], ['Adoucisseur', 6]]);
  });
  it('modifier une périodicité enregistrée SANS la fenêtre « ancienne → nouvelle » : refusé, rien n’est écrit ; confirmée : l’ancienne ligne retirée (gardée), la nouvelle ajoutée', async () => {
    const r = await enregistrerEntretiens(7, true, [{ sorte: 'chaudiere', dateAnniversaire: '2026-10-01', periodiciteMois: 24 }, { sorte: 'autre', nom: 'VMC' }], AUTEUR);
    expect(r).toEqual({ ok: false, motif: 'Périodicité modifiée sans confirmation (Chaudière : 12 mois (1 an) → 24 mois (2 ans)) : confirmez la modification dans la fenêtre « ancienne → nouvelle ». Rien n’est enregistré.' });
    expect(ecritures).toEqual([]);
    expect(await enregistrerEntretiens(7, true, [{ sorte: 'chaudiere', dateAnniversaire: '2026-10-01', periodiciteMois: 24, periodiciteConfirmee: true }, { sorte: 'autre', nom: 'VMC' }], AUTEUR)).toEqual({ ok: true });
    expect(ecritures).toEqual(['retire 1', 'ajout chaudiere 24']);
    expect(lignes.find((l) => l.id === 1)).toMatchObject({ retire: true, p: 12 }); // jamais effacée
    expect((await lireEntretiens(7))?.entretiens.find((x) => x.sorte === 'chaudiere')?.periodiciteMois).toBe(24);
  });
  it('0 et 121 sont refusés AVANT toute écriture', async () => {
    for (const p of [0, 121]) {
      expect((await enregistrerEntretiens(7, true, [{ sorte: 'autre', nom: 'VMC', periodiciteMois: p, periodiciteConfirmee: true }], AUTEUR)).ok).toBe(false);
    }
    expect(ecritures).toEqual([]);
  });
  it('sans la migration 526 : tout se lit à 12 ; 12 s’enregistre comme avant ; une autre valeur est refusée en le disant, rien n’est écrit', async () => {
    avec526 = false;
    expect((await lireEntretiens(7))?.entretiens.map((e) => e.periodiciteMois)).toEqual([12, 12]);
    expect(await enregistrerEntretiens(7, true, [{ sorte: 'chaudiere', dateAnniversaire: '2026-10-01' }, { sorte: 'autre', nom: 'VMC' }, { sorte: 'ramonage' }], AUTEUR)).toEqual({ ok: true });
    expect(ecritures).toEqual(['ajout ramonage 12']);
    ecritures = [];
    const r = await enregistrerEntretiens(7, true, [{ sorte: 'autre', nom: 'Clim', periodiciteMois: 6 }], AUTEUR);
    expect(r.ok === false && r.motif).toContain('migration 526');
    expect(ecritures).toEqual([]);
  });
});

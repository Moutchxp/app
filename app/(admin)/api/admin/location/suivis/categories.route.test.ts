import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configDeDepart, couperCategorie } from '../../../../../lib/suivis/categoriesSuivi';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) LE VERROU DU SERVEUR (2c) : une requête FORGÉE, envoyée directement à la route en contournant l'écran, est refusée en entier —
 * aucune écriture en base. Et la vérification sur les données (2e) : une validation qui ne retrouverait pas toutes les lignes est annulée et journalisée. ══
 */
vi.mock('server-only', () => ({}));
vi.mock('../../../../../lib/location/garde', () => ({ exigerLocation: async () => ({ ok: true }) }));
// 🔴 (06/12/2026) les gestes de Paramètres sont réservés aux administrateurs : ces épreuves jouent un administrateur
vi.mock('../../../../../lib/admin/garde', () => ({ exigerAdministrateur: async () => ({ auteurId: 5 }) }));
vi.mock('../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 5, libelle: '_TEST Arno' }) }));
const ecrits: string[] = []; const journal: unknown[][] = [];
let enBase: { coupures: number[]; temporelles: unknown; etats: unknown; redirections: unknown } | null = null;
vi.mock('../../../../../lib/db/client', () => ({
  query: async (sql: string, p: unknown[] = []) => {
    if (sql.includes('to_regclass')) return { rows: [{ ok: true }] };
    if (sql.includes('INSERT INTO gestion_suivi_reglage_journal')) { journal.push(p); return { rows: [] }; }
    if (sql.includes('FROM gestion_suivi_categories WHERE suivi')) return { rows: [{ ...configDeDepart('assurance_locataire'), version: 1, valide_le: 'x', valide_par: 'migration' }] };
    return { rows: [] };
  },
  withTransaction: async (fn: (q: unknown) => Promise<unknown>) => fn(async (sql: string, p: unknown[] = []) => {
    if (/^\s*(INSERT|UPDATE)/.test(sql)) ecrits.push(sql.replace(/\s+/g, ' ').slice(0, 60));
    if (sql.includes('INSERT INTO gestion_suivi_categories (')) enBase = { coupures: p[1] as number[], temporelles: JSON.parse(p[2] as string), etats: JSON.parse(p[3] as string), redirections: JSON.parse(p[4] as string) };
    if (sql.includes('max(version)')) return { rows: [{ n: 2 }] };
    if (sql.includes('SELECT coupures')) return { rows: [enBase] };
    if (sql.includes('INSERT INTO gestion_suivi_reglage_journal')) journal.push(p);
    return { rows: [] };
  }),
}));
// les vraies lignes du suivi (relues par la route) : trois positions
const lignes = [-3, 0, 20].map((r, i) => ({ cle: `l${i}`, echeances: [{ dateAnniversaire: `2026-12-${String(3 + r).padStart(2, '0')}`, issueDUneRealisation: false }] }));
vi.mock('../../../../../lib/suivis/positionsSuiviRepo', async () => {
  const { positionDeLaLigneSuivi } = await import('../../../../../lib/suivis/positionsSuivi');
  return { positionsDesLignes: async () => ({ aujourdhui: '2026-12-03', positions: lignes.map((l) => positionDeLaLigneSuivi('assurance_locataire', l as never, '2026-12-03')) }) };
});
const { POST } = await import('./route');
const poster = (corps: unknown) => POST(new Request('http://x/api/admin/location/suivis', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }));
beforeEach(() => { ecrits.length = 0; journal.length = 0; enBase = null; });

describe('🔴🔴 requêtes forgées : refus complet, RIEN n’est écrit', () => {
  const base = configDeDepart('assurance_locataire');
  const cas: [string, unknown, RegExp][] = [
    ['coupures égales', { ...base, coupures: [0, 16, 16], temporelles: [...base.temporelles, { id: 'x', nom: 'X', couleur: 'faites', legende: false, pastille: false }] }, /aucun jour/],
    ['coupures décroissantes', { ...base, coupures: [0, 30, 16], temporelles: [...base.temporelles, { id: 'x', nom: 'X', couleur: 'faites', legende: false, pastille: false }] }, /venir après la précédente/],
    ['borne non entière', { ...base, coupures: [0, 15.5] }, /nombre entier/],
    ['mur J retiré', { ...base, coupures: [-5, 16] }, /limite fixe/],
    ['mauvais nombre de catégories', { ...base, coupures: [0, 16, 40] }, /4 catégories de période pour 3 limites/],
    ['catégorie d’état supprimée', { ...base, etats: base.etats.slice(1) }, /obligatoire/],
    ['nom vide', { ...base, temporelles: base.temporelles.map((k, i) => (i === 1 ? { ...k, nom: '  ' } : k)) }, /nom est obligatoire/],
    ['nom en double', { ...base, temporelles: base.temporelles.map((k, i) => (i === 1 ? { ...k, nom: 'à venir' } : k)) }, /Nom déjà utilisé/],
    ['couleur libre', { ...base, temporelles: base.temporelles.map((k, i) => (i === 1 ? { ...k, couleur: '#ff0000' } : k)) }, /palette/],
    ['autre suivi', configDeDepart('entretiens'), /n’est pas celle de ce suivi/],
  ];
  it.each(cas)('%s → 409, le motif, aucune écriture', async (_nom, config, motif) => {
    const r = await poster({ action: 'categories', suivi: 'assurance_locataire', config });
    expect(r.status).toBe(409);
    const d = await r.json() as { etat: string; motif: string };
    expect(d.etat).toBe('refus');
    expect(d.motif).toMatch(motif);
    expect(ecrits).toEqual([]);
  });
  it('un suivi hors périmètre (le 20 %) : refusé', async () => {
    expect((await poster({ action: 'categories', suivi: 'vingt_pourcent', config: base })).status).toBe(400);
  });
});

describe('🔴🔴 une configuration valide : version suivante, en vigueur, journal — et la vérification sur les vraies lignes', () => {
  it('une catégorie ajoutée (« Plus tard » au-delà de 60 jours) : écrite en transaction, journalisée', async () => {
    const c = couperCategorie(configDeDepart('assurance_locataire'), 2, 61, { id: 'categorie_1', nom: 'Plus tard', couleur: 'faites', legende: true, pastille: false });
    const r = await poster({ action: 'categories', suivi: 'assurance_locataire', config: c });
    expect(await r.json()).toEqual({ etat: 'ok', version: 2 });
    expect(ecrits.map((s) => s.split('(')[0].trim())).toEqual(['INSERT INTO gestion_suivi_categories_version', 'INSERT INTO gestion_suivi_categories', 'INSERT INTO gestion_suivi_reglage_journal']);
    expect(enBase?.coupures).toEqual([0, 16, 61]);
    expect(String(journal[0][1])).toBe('Catégories et périodes (version 2 — modification dans l’éditeur)');
  });
  it('🔴 (2e) si la base rendait une configuration qui ne classe pas toutes les lignes : annulé, journalisé « validation ANNULÉE »', async () => {
    const { validerCategories } = await import('../../../../../lib/suivis/categoriesSuiviRepo');
    const r = await validerCategories({ suivi: 'assurance_locataire', config: configDeDepart('assurance_locataire'), motif: 'essai', auteur: { id: 5, libelle: '_TEST' },
      positions: [{ r: 1 }, { r: 2 }].map((x) => x) as never });
    expect(r.etat).toBe('ok');
    // une position fantôme que la base ne connaît pas (total ≠ lignes) : la vérification lève, tout est annulé
    const r2 = await validerCategories({ suivi: 'assurance_locataire', config: configDeDepart('assurance_locataire'), motif: 'essai', auteur: { id: 5, libelle: '_TEST' },
      positions: [{ etat: 'inconnu' as never }] });
    expect(r2.etat).toBe('refus');
    expect((r2 as { motif: string }).motif).toMatch(/^Rien n’est enregistré : la validation a été annulée \(vérification sur les données/);
    expect(journal.at(-1)?.[2]).toMatch(/^vérification sur les données/);
  });
});

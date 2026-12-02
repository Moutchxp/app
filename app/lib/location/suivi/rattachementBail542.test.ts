import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CAS_542, jugerCas542, type EtatCas542 } from './rattachementBail542';

/**
 * ══ 🔴🔴 (Arno, 02/12/2026, 15h10 et 15h19) LE SCRIPT 12 : le seul lien bail 542 ↔ ligne 847 — refusé si la ligne a changé ou si elle est rattachée à un autre
 * bail ; aucun montant, aucune date, aucune ligne créée. Base simulée. ══
 */
const ETAT: EtatCas542 = {
  bail: { existe: true, lotId: 356, entree: '2026-10-10', ligneBail: null },
  ligne: { existe: true, source: 'import', type: 'bail', bailId: null, annulee: false, dateSignature: '2026-10-01', totalHt: 425.66, libelleProprietaire: 'JEULIN', libelleLocataire: 'PIEULHET', lotId: null },
  correspond: true,
};

describe('🔴🔴 le juge', () => {
  it('l’état décrit par Arno : à faire — seul le lien, rien d’autre', () => {
    const v = jugerCas542(ETAT);
    expect(v.etat).toBe('a_faire');
    expect(v.apres[0]).toBe('ligne du Suivi 847 : rattachée au bail 542 — SEUL le lien est posé');
    expect(v.apres[1]).toContain('aucune ligne créée');
  });
  it('déjà rattachée au bail 542 : rien à faire', () => {
    expect(jugerCas542({ ...ETAT, ligne: { ...ETAT.ligne, bailId: 542 } }).etat).toBe('deja');
  });
  it('REFUS : rattachée à un autre bail, total ou date changés, autre locataire ou propriétaire, autre bien, annulée, le bail a déjà sa ligne, la règle ne la reconnaît pas', () => {
    const refus = (e: EtatCas542) => jugerCas542(e).motifs.join(' | ');
    expect(refus({ ...ETAT, ligne: { ...ETAT.ligne, bailId: 600 } })).toContain('déjà rattachée à un AUTRE bail (n° 600)');
    expect(refus({ ...ETAT, ligne: { ...ETAT.ligne, totalHt: 425.67 } })).toContain('le total HT de la ligne 847 a changé');
    expect(refus({ ...ETAT, ligne: { ...ETAT.ligne, dateSignature: '2026-11-06' } })).toContain('n’est plus datée'.replace('’', "'"));
    expect(refus({ ...ETAT, ligne: { ...ETAT.ligne, libelleLocataire: 'RAJAMANI' } })).toContain("n'est plus PIEULHET");
    expect(refus({ ...ETAT, ligne: { ...ETAT.ligne, libelleProprietaire: 'CAUCHY 326' } })).toContain("n'est plus JEULIN");
    expect(refus({ ...ETAT, ligne: { ...ETAT.ligne, lotId: 12 } })).toContain('porte un autre bien');
    expect(refus({ ...ETAT, ligne: { ...ETAT.ligne, annulee: true } })).toContain('est annulée');
    expect(refus({ ...ETAT, bail: { ...ETAT.bail, ligneBail: 854 } })).toContain('a déjà une ligne « Bail » du Suivi (n° 854)');
    expect(refus({ ...ETAT, correspond: false })).toContain('la règle du bloc 4 ne reconnaît pas');
    expect(jugerCas542({ ...ETAT, ligne: { ...ETAT.ligne, libelleProprietaire: '' } }).etat).toBe('a_faire'); // libellé vide : critère ignoré
  });
});

// ── L'ÉCRITURE ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const h = vi.hoisted(() => ({ bail847: null as string | null, sql: [] as { s: string; p: unknown[] }[] }));
async function q(sql: string, p: unknown[] = []): Promise<{ rows: Record<string, unknown>[]; rowCount?: number }> {
  const s = sql.replace(/\s+/g, ' ').trim();
  h.sql.push({ s, p });
  if (s.startsWith('SELECT lot_id::text AS lot, entree::text AS entree FROM gestion_bail')) return { rows: [{ lot: '356', entree: '2026-10-10' }] };
  if (s.startsWith("SELECT id::text FROM gestion_location_activite WHERE bail_id = $1 AND type = 'bail'")) return { rows: h.bail847 === '542' ? [{ id: '847' }] : [] };
  if (s.startsWith('SELECT source, type, bail_id::text AS bail')) return { rows: [{ source: 'import', type: 'bail', bail: h.bail847, annule: false, d: '2026-10-01', ht: '425.66', prop: 'JEULIN', loc: 'PIEULHET', lot: null }] };
  if (s.startsWith('UPDATE gestion_location_activite SET bail_id = $2 WHERE id = $1')) { h.bail847 = String(p[1]); return { rows: [], rowCount: 1 }; }
  if (s.startsWith('INSERT INTO gestion_journal')) return { rows: [] };
  throw new Error(`requête non prévue : ${s.slice(0, 100)}`);
}
vi.mock('../../db/client', () => ({ query: (s: string, p?: unknown[]) => q(s, p), withTransaction: async (f: (x: typeof q) => unknown) => f(q) }));
vi.mock('./ligneCorrespondanteRepo', () => ({ lignesCorrespondantesDuBail: vi.fn(async () => (h.bail847 === null ? [{ id: 847 }] : [])) }));
const { appliquerCas542 } = await import('./rattachementBail542Repo');
const { lireMode } = await import('../../../scripts/rattacher-bail-542');
beforeEach(() => { h.bail847 = null; h.sql = []; });

describe('🔴🔴 l’application', () => {
  it('UN seul UPDATE — bail_id de la ligne 847 — et le journal ; relu : la 847 est la ligne du bail 542, inchangée', async () => {
    const r = await appliquerCas542({ id: null, libelle: 'script _TEST' });
    expect(r.verdict.etat).toBe('a_faire');
    const w = h.sql.filter((x) => /^(INSERT|UPDATE|DELETE)/.test(x.s));
    expect(w.map((x) => x.s.slice(0, 40))).toEqual(['UPDATE gestion_location_activite SET bai', 'INSERT INTO gestion_journal (entite, ent']);
    expect(w[0].s).toBe("UPDATE gestion_location_activite SET bail_id = $2 WHERE id = $1 AND bail_id IS NULL AND source = 'import' AND type = 'bail' AND annule_le IS NULL");
    expect(w[0].p).toEqual([CAS_542.ligneId, CAS_542.bailId]);
    expect(w[1].p[3]).toContain('seul le lien est posé, aucun montant ni aucune date modifiés, aucune ligne créée');
    expect(r.apres?.[0]).toBe('bail 542 : bien 356, entrée le 10/10/2026, ligne « Bail » du Suivi : 847');
    expect(r.apres?.[1]).toBe('ligne du Suivi 847 : import / bail, datée du 01/10/2026, JEULIN / PIEULHET, 425,66 € HT, bien —, rattachée au bail : 542');
    // la lecture de l'application est faite SOUS VERROU
    expect(h.sql.find((x) => x.s.startsWith('SELECT lot_id::text AS lot'))?.s).toContain('FOR UPDATE');
  });
  it('rejoué : « déjà rattaché », rien n’est écrit', async () => {
    h.bail847 = '542';
    expect((await appliquerCas542({ id: null, libelle: 'script _TEST' })).verdict.etat).toBe('deja');
    expect(h.sql.filter((x) => /^(INSERT|UPDATE)/.test(x.s))).toEqual([]);
  });
  it('le mode : --essai ou --appliquer, un seul', () => {
    expect(lireMode(['--essai'])).toBe('essai');
    expect(lireMode(['--appliquer'])).toBe('appliquer');
    expect(lireMode([])).toEqual({ refus: 'préciser --essai (montre l’avant et l’après, n’écrit rien) OU --appliquer (écrit)' });
    expect(lireMode(['--essai', '--appliquer'])).toHaveProperty('refus');
  });
});

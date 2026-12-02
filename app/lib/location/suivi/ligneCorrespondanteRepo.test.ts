import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 02/12/2026, 15h10 et 15h19) « Rattacher à cette ligne » : seul le lien est posé — aucune ligne créée, aucun montant ni aucune date modifiés ;
 * « Ce n'est pas la même location » : une ligne au journal ; et la nouvelle ligne REFUSÉE par le serveur tant qu'une ligne correspondante n'est pas écartée.
 * Base simulée : la ligne 847 (sans bien, « JEULIN / PIEULHET », 425,66 € HT) et le bail 542. ══
 */
type Ligne = Record<string, unknown>;
const h = vi.hoisted(() => ({ ligne847: {} as Record<string, unknown>, ecartees: [] as string[], aSaLigne: false, sql: [] as { s: string; p: unknown[] }[] }));
async function q(sql: string, p: unknown[] = []): Promise<{ rows: Ligne[]; rowCount?: number }> {
  const s = sql.replace(/\s+/g, ' ').trim();
  h.sql.push({ s, p });
  if (s.startsWith('SELECT bail_id::text, source, annule_le::text, date_signature::text AS d')) return { rows: [{ bail_id: h.ligne847.bail_id, source: 'import', annule_le: null, d: '2026-10-01', ht: '425.66' }] };
  if (s.startsWith('SELECT id FROM gestion_bail WHERE id = $1 FOR UPDATE')) return { rows: [{ id: '542' }] };
  if (s.startsWith('SELECT 1 FROM gestion_location_activite WHERE bail_id = $1 AND type = $2')) return { rows: h.aSaLigne ? [{ x: 1 }] : [] };
  if (s.includes('FROM gestion_bail b JOIN gestion_annuaire_lot l ON l.id = b.lot_id LEFT JOIN gestion_annuaire_proprietaire p')) {
    return { rows: [{ lot: '356', entree: '2026-10-10', adresse: '28 Avenue Marceau Courbevoie', pid: '143', pnom: 'Marie JEULIN', pfam: 'JEULIN' }] };
  }
  if (s.startsWith('SELECT DISTINCT lo.id::text')) return { rows: [{ id: '531', nom: 'Stéphanie PIEULHET' }] };
  if (s.startsWith('SELECT hono_total_proprietaire::text AS p')) return { rows: [{ p: '0', a: '51079' }] };
  if (s.includes("WHERE a.source = 'import' AND a.bail_id IS NULL AND a.annule_le IS NULL AND a.type = 'bail'")) {
    return { rows: h.ligne847.bail_id === null ? [{ id: '847', lot: null, adresse: null, pid: null, lid: null, prop: 'JEULIN', loc: 'PIEULHET', d: '2026-10-01', ht: '425.66' }] : [] };
  }
  if (s.startsWith('SELECT DISTINCT entite_id::text AS id FROM gestion_journal')) return { rows: h.ecartees.map((id) => ({ id })) };
  if (s.startsWith('UPDATE gestion_location_activite SET bail_id = $2 WHERE id = $1')) { h.ligne847.bail_id = String(p[1]); return { rows: [], rowCount: 1 }; }
  if (s.startsWith('INSERT INTO gestion_journal')) { if (s.includes("'location_ligne_correspondante_ecartee'") || p[1] === 'location_ligne_correspondante_ecartee') h.ecartees.push(String(p[0])); return { rows: [] }; }
  throw new Error(`requête non prévue : ${s.slice(0, 120)}`);
}
vi.mock('../../db/client', () => ({ query: (s: string, p?: unknown[]) => q(s, p), withTransaction: async (f: (x: typeof q) => unknown) => f(q) }));
vi.mock('../sondeLocation', () => ({ colonneExisteMemo: async () => false }));
vi.mock('../conditionsEntreeRepo', () => ({ conditionsEntreeDisponible: async () => true }));
const { ecarterLigneCorrespondante, lignesCorrespondantesDuBail, rattacherLigneCorrespondante } = await import('./ligneCorrespondanteRepo');

const AUTEUR = { id: 5, libelle: '_TEST jb.pons' };
const ecritures = () => h.sql.filter((x) => /^(INSERT|UPDATE|DELETE)/.test(x.s));
beforeEach(() => { h.ligne847 = { bail_id: null }; h.ecartees = []; h.aSaLigne = false; h.sql = []; });

describe('🔴🔴 la ligne 847 et le bail 542', () => {
  it('lue : la 847 correspond (bien inconnu admis, formulaire 0,00 + 510,79 € TTC = 425,66 € HT)', async () => {
    expect((await lignesCorrespondantesDuBail(542)).map((l) => l.id)).toEqual([847]);
    expect(ecritures()).toEqual([]);
  });
  it('« Rattacher à cette ligne » : UNIQUEMENT bail_id — aucun montant, aucune date, aucune ligne créée ; journalisé', async () => {
    const r = await rattacherLigneCorrespondante(542, 847, AUTEUR);
    expect(r).toEqual({ etat: 'ok', data: { ligneId: 847, bailId: 542 } });
    const w = ecritures();
    expect(w.map((x) => x.s.slice(0, 40))).toEqual(['UPDATE gestion_location_activite SET bai', 'INSERT INTO gestion_journal (entite, ent']);
    const maj = w[0].s;
    expect(maj).toBe("UPDATE gestion_location_activite SET bail_id = $2 WHERE id = $1 AND bail_id IS NULL AND source = 'import' AND annule_le IS NULL");
    expect(maj).not.toMatch(/hono|date_signature|lot_id =|proprietaire_id =|locataire_id =|INSERT INTO gestion_location_activite/);
    expect(w[1].p).toEqual([847, 'location_ligne_correspondante_rattachee', 'bail 542', expect.stringContaining('seul le lien est posé, aucun montant ni aucune date modifiés, aucune ligne créée'), 5, '_TEST jb.pons']);
  });
  it('refusé : la ligne déjà rattachée à un autre bail, ou le bail qui a déjà sa ligne — rien n’est écrit', async () => {
    h.ligne847.bail_id = '600';
    expect(await rattacherLigneCorrespondante(542, 847, AUTEUR)).toEqual({ etat: 'refus', motif: 'Cette ligne du Suivi est déjà rattachée à un autre bail (n° 600) : rien n’a été rattaché.' });
    h.ligne847.bail_id = null; h.aSaLigne = true;
    expect((await rattacherLigneCorrespondante(542, 847, AUTEUR)).etat).toBe('refus');
    expect(ecritures()).toEqual([]);
  });
  it('« Ce n’est pas la même location » : une ligne au journal, rien d’autre ; elle n’est plus proposée', async () => {
    expect(await ecarterLigneCorrespondante(542, 847, AUTEUR)).toEqual({ etat: 'ok', data: { ligneId: 847, bailId: 542 } });
    expect(ecritures().map((x) => x.s.slice(0, 27))).toEqual(['INSERT INTO gestion_journal']);
    expect(ecritures()[0].p.slice(0, 3)).toEqual([847, 'location_ligne_correspondante_ecartee', 'bail 542']);
    expect(await lignesCorrespondantesDuBail(542)).toEqual([]);
  });
});

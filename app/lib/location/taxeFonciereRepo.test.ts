import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (04/12/2026, 552) — L'HISTORIQUE DE LA TAXE FONCIÈRE D'UN BIEN, sur une base SIMULÉE : une ligne par année (unicité, confirmation), la correction
 * d'une ligne (montant, année ; vers une année déjà saisie : fusion, la ligne corrigée marquée « remplacée », jamais effacée), le journal de chaque saisie.
 * Le SQL réel (index unique, verrou anti-effacement) est éprouvé en recette (.captures/taxe-fonciere/).
 */
interface Ligne { id: number; lot_id: number; annee: number; montant: number; remplacee_le: string | null; origine: string; par: string; modifie_par: string | null }
let lignes: Ligne[] = [];
let journal: unknown[][] = [];
let seq = 0;
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
vi.mock('../db/client', () => ({ query: vi.fn(), withTransaction: vi.fn() }));
const vue = (l: Ligne) => ({ id: String(l.id), annee: l.annee, montant: l.montant.toFixed(2), saisi_le: '04/12/2026', saisi_par: l.par, modifie_le: l.modifie_par ? '04/12/2026' : null,
  modifie_par: l.modifie_par, origine: l.origine });
const q = vi.fn(async (sql: string, p: unknown[] = []) => {
  const s = sql.replace(/\s+/g, ' ');
  if (s.includes('FROM gestion_annuaire_lot WHERE id = $1 FOR UPDATE')) return { rows: Number(p[0]) === 7 ? [{ id: '7' }] : [] };
  if (s.includes('FROM gestion_location_taxe_fonciere WHERE lot_id = $1 AND remplacee_le IS NULL')) return { rows: lignes.filter((l) => l.lot_id === Number(p[0]) && l.remplacee_le === null).map(vue) };
  if (s.includes('FROM gestion_location_taxe_fonciere WHERE id = $1')) return { rows: lignes.filter((l) => l.id === Number(p[0])).map(vue) };
  if (s.startsWith('UPDATE gestion_location_taxe_fonciere SET montant = $2')) { const l = lignes.find((x) => x.id === Number(p[0]))!; l.montant = Number(p[1]); l.modifie_par = String(p[2]); return { rows: [] }; }
  if (s.startsWith('UPDATE gestion_location_taxe_fonciere SET remplacee_le')) { const l = lignes.find((x) => x.id === Number(p[0]))!; l.remplacee_le = 'now'; return { rows: [] }; }
  if (s.startsWith('UPDATE gestion_location_taxe_fonciere SET annee = $2')) { const l = lignes.find((x) => x.id === Number(p[0]))!; l.annee = Number(p[1]); l.montant = Number(p[2]); l.modifie_par = String(p[3]); return { rows: [] }; }
  if (s.startsWith('INSERT INTO gestion_location_taxe_fonciere')) {
    if (lignes.some((l) => l.lot_id === Number(p[0]) && l.annee === Number(p[1]) && l.remplacee_le === null)) throw new Error('violation de l’index unique');
    seq += 1; lignes.push({ id: seq, lot_id: Number(p[0]), annee: Number(p[1]), montant: Number(p[2]), remplacee_le: null, origine: String(p[5]), par: String(p[4]), modifie_par: null });
    return { rows: [{ id: String(seq) }] };
  }
  if (s.startsWith('INSERT INTO gestion_journal')) { journal.push(p); return { rows: [] }; }
  if (s.startsWith('DELETE')) throw new Error('jamais d’effacement');
  throw new Error(`requête inattendue : ${s}`);
});
const { enregistrerAnneeTfTx } = await import('./taxeFonciereRepo');
const ALEX = { id: 11, libelle: 'Alexandra _TEST' };
const AUJ = '2026-12-04';
const ecrire = (o: Partial<Parameters<typeof enregistrerAnneeTfTx>[1]>) =>
  enregistrerAnneeTfTx(q as never, { lotId: 7, annee: '2026', montant: '1000', origine: 'fiche', ...o }, ALEX, AUJ);
const vivantes = () => lignes.filter((l) => l.remplacee_le === null).map((l) => `${l.annee}:${l.montant}`).sort();

beforeEach(() => { lignes = []; journal = []; seq = 0; q.mockClear(); });

describe('une ligne par année et par bien', () => {
  it('saisie d’une année nouvelle : créée, journalisée (qui, avant → après, d’où)', async () => {
    expect(await ecrire({})).toMatchObject({ etat: 'ok', changement: 'creee', ligne: { annee: 2026, montant: 1000 } });
    expect(journal).toEqual([[7, 'location_taxe_fonciere_montant', null, '2026 : 1 000,00 €', 'Taxe foncière 2026 saisie : 1 000,00 € (fiche du bien)', 11, 'Alexandra _TEST']]);
  });
  it('🔴 une année qui existe déjà : CONFIRMATION demandée (rien n’est écrit), puis mise à jour de SA ligne — jamais une seconde ligne', async () => {
    await ecrire({});
    journal = [];
    const r = await ecrire({ montant: '1100' });
    expect(r).toMatchObject({ etat: 'a_confirmer', annee: 2026, montantActuel: 1000 });
    expect(vivantes()).toEqual(['2026:1000']);
    expect(journal).toEqual([]);
    expect(await ecrire({ montant: '1100', confirmer: true })).toMatchObject({ etat: 'ok', changement: 'mise_a_jour' });
    expect(vivantes()).toEqual(['2026:1100']);
    expect(journal[0]).toEqual([7, 'location_taxe_fonciere_montant', '2026 : 1 000,00 €', '2026 : 1 100,00 €', 'Taxe foncière 2026 mise à jour : 1 000,00 € → 1 100,00 € (fiche du bien)', 11, 'Alexandra _TEST']);
    // le même montant : rien à confirmer, rien d'écrit
    expect(await ecrire({ montant: '1100' })).toMatchObject({ etat: 'ok', changement: 'inchangee' });
  });
  it('« Justificatif reçu » écrit dans la MÊME table (origine « suivi »), avec la même règle', async () => {
    await ecrire({ annee: '2025', montant: '950' });
    expect(await ecrire({ annee: '2026', montant: '990', origine: 'suivi' })).toMatchObject({ etat: 'ok', changement: 'creee', ligne: { origine: 'suivi' } });
    expect(await ecrire({ annee: '2025', montant: '960', origine: 'suivi' })).toMatchObject({ etat: 'a_confirmer' });
    expect(String(journal.at(-1)?.[4])).toContain('(suivi Taxe foncière (justificatif reçu))');
  });
});

describe('corriger une ligne de l’historique', () => {
  it('son montant et son année (vers une année libre) : la MÊME ligne, journalisée', async () => {
    const c = await ecrire({ annee: '2024', montant: '900' });
    const id = c.etat === 'ok' ? c.ligne.id : 0;
    expect(await ecrire({ ligneId: id, annee: '2023', montant: '905' })).toMatchObject({ etat: 'ok', changement: 'corrigee', ligne: { id, annee: 2023, montant: 905 } });
    expect(vivantes()).toEqual(['2023:905']);
    expect(String(journal.at(-1)?.[4])).toBe('Taxe foncière corrigée : 2024 : 900,00 € → 2023 : 905,00 € (fiche du bien)');
  });
  it('🔴 vers une année DÉJÀ saisie : confirmation ; puis l’autre ligne reçoit le montant, la ligne corrigée est marquée « remplacée » (jamais effacée)', async () => {
    await ecrire({ annee: '2025', montant: '950' });
    const c = await ecrire({ annee: '2024', montant: '900' });
    const id = c.etat === 'ok' ? c.ligne.id : 0;
    expect(await ecrire({ ligneId: id, annee: '2025', montant: '960' })).toMatchObject({ etat: 'a_confirmer', annee: 2025, montantActuel: 950 });
    expect(await ecrire({ ligneId: id, annee: '2025', montant: '960', confirmer: true })).toMatchObject({ etat: 'ok', changement: 'corrigee', ligne: { annee: 2025, montant: 960 } });
    expect(vivantes()).toEqual(['2025:960']);
    expect(lignes).toHaveLength(2); // rien n'est effacé
    expect(lignes.find((l) => l.id === id)?.remplacee_le).not.toBeNull();
    expect(q.mock.calls.some(([sql]) => /^\s*DELETE/i.test(sql))).toBe(false);
  });
});

describe('les refus', () => {
  it('montant illisible, année absente ou impossible, bien inconnu, ligne disparue : rien n’est écrit', async () => {
    expect(await ecrire({ montant: '12,345' })).toMatchObject({ etat: 'refus', champ: 'montant' });
    expect(await ecrire({ annee: '' })).toMatchObject({ etat: 'refus', champ: 'annee' });
    expect(await ecrire({ annee: '1850' })).toMatchObject({ etat: 'refus', champ: 'annee' });
    expect(await ecrire({ montant: '' })).toMatchObject({ etat: 'refus', champ: 'montant' });
    expect(await ecrire({ lotId: 8 })).toMatchObject({ etat: 'refus', motif: expect.stringContaining('introuvable') });
    expect(await ecrire({ ligneId: 99 })).toMatchObject({ etat: 'refus', motif: expect.stringContaining('n’existe plus') });
    expect(lignes).toEqual([]);
    expect(journal).toEqual([]);
  });
});

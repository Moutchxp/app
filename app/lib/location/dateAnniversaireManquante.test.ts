import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 17h29, point 4) — LA DATE ANNIVERSAIRE MANQUANTE, SAISIE DEPUIS L'ÉCRAN « ENTRETIENS » ═════════════════════════════════════
 * « qui viendra nourrir la base de données unique qui concerne le formulaire des biens ». Une table `gestion_lot_entretien` SIMULÉE (ajout seul : retire_le) ;
 * la lecture de la fiche (`lireEntretiens`) relit la même table. Rien n'est écrit en base réelle.
 */
type Ligne = { id: number; lot_id: number; sorte: string; nom: string | null; date: string | null; p: number; retire: boolean };
const h = vi.hoisted(() => ({ table: [] as Ligne[], journal: [] as unknown[][], suivant: 100, declarations: [] as unknown[][] }));
const executer = async (s: string, v: unknown[] = []) => {
  const t = s.replace(/\s+/g, ' ');
  if (t.startsWith('SELECT entretien_a_prevoir AS a FROM gestion_annuaire_lot')) return { rows: [{ a: true }] };
  if (t.startsWith('SELECT (now() AT TIME ZONE')) return { rows: [{ j: '2026-12-01' }] };
  if (t.includes('FROM gestion_lot_entretien WHERE id = $1 AND lot_id = $2 AND retire_le IS NULL FOR UPDATE'))
    return { rows: h.table.filter((l) => l.id === v[0] && l.lot_id === v[1] && !l.retire).map((l) => ({ sorte: l.sorte, nom: l.nom, d: l.date })) };
  if (t.startsWith('UPDATE gestion_lot_entretien SET retire_le = now()')) { h.table.forEach((l) => { if (l.id === v[0]) l.retire = true; }); return { rows: [], rowCount: 1 }; }
  if (t.startsWith('INSERT INTO gestion_lot_entretien (lot_id, sorte, nom, date_anniversaire, periodicite_mois')) {
    const id = h.suivant++; h.table.push({ id, lot_id: v[0] as number, sorte: v[1] as string, nom: v[2] as string | null, date: v[3] as string, p: v[4] as number, retire: false }); return { rows: [{ id: String(id) }] };
  }
  if (t.includes('FROM gestion_lot_entretien WHERE lot_id = $1 AND retire_le IS NULL'))
    return { rows: h.table.filter((l) => l.lot_id === v[0] && !l.retire).map((l) => ({ sorte: l.sorte, nom: l.nom, d: l.date, p: l.p })) };
  if (t.startsWith('INSERT INTO gestion_journal')) { h.journal.push(v); return { rows: [] }; }
  if (t.startsWith('INSERT INTO gestion_lot_entretien_declaration')) { h.declarations.push(v); return { rows: [] }; }
  throw new Error(`requête inattendue : ${t.slice(0, 120)}`);
};
vi.mock('../db/client', () => ({ query: (s: string, v?: unknown[]) => executer(s, v), withTransaction: async (f: (q: typeof executer) => unknown) => f(executer) }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
const { poserDateAnniversaireManquante, lireEntretiens, REFUS_DATE_EXISTANTE } = await import('./entretienAnnexeRepo');
const AUTEUR = { id: 'u1', libelle: 'a.jorel@sansvisavis.com' } as never;

beforeEach(() => {
  h.table = [{ id: 7, lot_id: 548, sorte: 'chaudiere', nom: null, date: null, p: 12, retire: false }, { id: 8, lot_id: 548, sorte: 'ramonage', nom: null, date: '2027-03-01', p: 12, retire: false }];
  h.journal = []; h.suivant = 100; h.declarations = [];
});

describe('🔴🔴 l’écriture : la donnée du formulaire du bien, lue telle quelle par la fiche', () => {
  it('date et périodicité écrites (l’entretien sans date retiré, le même entretien daté ajouté) ; la fiche relit exactement ces valeurs', async () => {
    const r = await poserDateAnniversaireManquante(548, 7, { dateAnniversaire: '2027-01-20', periodicite: 24 }, AUTEUR);
    expect(r).toEqual({ ok: true, libelle: 'Chaudière', dateAnniversaire: '2027-01-20', periodiciteMois: 24, dateDernierEntretien: null });
    expect(h.table.find((l) => l.id === 7)?.retire).toBe(true);
    expect(await lireEntretiens(548)).toEqual({ aPrevoir: true, entretiens: [
      { sorte: 'ramonage', nom: null, dateAnniversaire: '2027-03-01', periodiciteMois: 12 }, { sorte: 'chaudiere', nom: null, dateAnniversaire: '2027-01-20', periodiciteMois: 24 }] });
  });
  it('l’« Historique des modifications » du bien : ancienne valeur vide → nouvelle, l’auteur de la session', async () => {
    await poserDateAnniversaireManquante(548, 7, { dateAnniversaire: '2027-01-20', periodicite: 12 }, AUTEUR);
    expect(h.journal).toEqual([[548, 'Entretien — Chaudière : (vide)', 'Entretien — Chaudière : date anniversaire 20/01/2027 · périodicité 12 mois (1 an)',
      'DPE et entretiens — Entretien — Chaudière : (vide) → date anniversaire 20/01/2027 · périodicité 12 mois (1 an) (saisie depuis l’écran Entretiens)', 'u1', 'a.jorel@sansvisavis.com']]);
    expect(readFileSync('app/lib/location/entretienAnnexeRepo.ts', 'utf8')).toContain("VALUES ('annuaire_lot', $1, 'location_encart_modifie', $2, $3, $4, $5, $6)");
  });
});

describe('🔴🔴 les refus du serveur (rien n’est écrit)', () => {
  const rien = () => { expect(h.table.filter((l) => l.retire)).toEqual([]); expect(h.journal).toEqual([]); };
  it('une date existe déjà : sa modification passe par la fiche du bien', async () => {
    expect(await poserDateAnniversaireManquante(548, 8, { dateAnniversaire: '2027-01-20', periodicite: 12 }, AUTEUR)).toEqual({ ok: false, motif: REFUS_DATE_EXISTANTE });
    rien();
  });
  it('périodicité 0, 121, non entière, absente ; date invalide (31/02, format, année < 1900, vide)', async () => {
    for (const p of [0, 121, 12.5, '12', undefined]) expect((await poserDateAnniversaireManquante(548, 7, { dateAnniversaire: '2027-01-20', periodicite: p }, AUTEUR)).ok, String(p)).toBe(false);
    for (const d of ['2027-02-31', '20/01/2027', '1899-12-31', '', undefined]) expect((await poserDateAnniversaireManquante(548, 7, { dateAnniversaire: d, periodicite: 12 }, AUTEUR)).ok, String(d)).toBe(false);
    expect(await poserDateAnniversaireManquante(548, 7, { dateAnniversaire: '2027-01-20', periodicite: 121 }, AUTEUR)).toEqual({ ok: false, motif: 'La périodicité est un nombre entier de mois, de 1 à 120. Rien n’est enregistré.' });
    rien();
  });
  it('un entretien d’un autre bien ou retiré : refusé', async () => {
    expect((await poserDateAnniversaireManquante(549, 7, { dateAnniversaire: '2027-01-20', periodicite: 12 }, AUTEUR)).ok).toBe(false);
    rien();
  });
  it('la route : l’action « date-anniversaire », derrière le droit Location ; aucun mail', () => {
    const r = readFileSync('app/(admin)/api/admin/location/entretiens/route.ts', 'utf8');
    expect(r).toContain("if (corps?.action === 'date-anniversaire') {");
    expect(r.replace(/\s+/g, ' ')).toContain('poserDateAnniversaireManquante(lot, ent, { dateAnniversaire: corps.dateAnniversaire, periodicite: corps.periodicite, sorteDate: corps.sorteDate, dateDernierEntretien: corps.dateDernierEntretien }, auteur)');
    expect(readFileSync('app/lib/location/entretienAnnexeRepo.ts', 'utf8')).not.toMatch(/mettreEnFile|envoyer|gmail/i);
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 18h04, point 5) « Date du dernier entretien » : la date anniversaire = dernier entretien + périodicité, calculée au serveur', () => {
  it('15/03/2026 + 12 mois → 15/03/2027 ; + 24 mois → 15/03/2028 ; la fiche relit la date calculée ; le journal garde les deux dates', async () => {
    const r = await poserDateAnniversaireManquante(548, 7, { sorteDate: 'dernier', dateDernierEntretien: '2026-03-15', periodicite: 24 }, AUTEUR);
    expect(r).toEqual({ ok: true, libelle: 'Chaudière', dateAnniversaire: '2028-03-15', periodiciteMois: 24, dateDernierEntretien: '2026-03-15' });
    expect((await lireEntretiens(548))?.entretiens.find((e) => e.sorte === 'chaudiere')).toEqual({ sorte: 'chaudiere', nom: null, dateAnniversaire: '2028-03-15', periodiciteMois: 24 });
    expect((h.journal[0] as unknown[])[2]).toBe('Entretien — Chaudière : dernier entretien le 15/03/2026 → date anniversaire 15/03/2028 · périodicité 24 mois (2 ans)');
  });
  it('un dernier entretien dans le futur : refusé, rien n’est écrit ; aujourd’hui : accepté ; un choix inconnu : refusé', async () => {
    expect(await poserDateAnniversaireManquante(548, 7, { sorteDate: 'dernier', dateDernierEntretien: '2026-12-02', periodicite: 12 }, AUTEUR))
      .toEqual({ ok: false, motif: 'La date du dernier entretien est dans le futur : un entretien à venir n’est pas un entretien réalisé. Rien n’est enregistré.' });
    expect(h.table.filter((l) => l.retire)).toEqual([]);
    expect((await poserDateAnniversaireManquante(548, 7, { sorteDate: 'pirate', dateAnniversaire: '2027-01-01', periodicite: 12 }, AUTEUR)).ok).toBe(false);
    expect((await poserDateAnniversaireManquante(548, 7, { sorteDate: 'dernier', dateDernierEntretien: '2026-12-01', periodicite: 12 }, AUTEUR))).toMatchObject({ ok: true, dateAnniversaire: '2027-12-01' });
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 19h09, point 5) les deux cases : le dernier entretien DÉCLARÉ, conservé sur le bien', () => {
  it('les deux cases (« dernier ») : 15/01/2026 + 12 mois → prochain rappel 15/01/2027 ; la déclaration conservée (sert de date anniversaire)', async () => {
    const r = await poserDateAnniversaireManquante(548, 7, { sorteDate: 'dernier', dateDernierEntretien: '2026-01-15', periodicite: 12 }, AUTEUR);
    expect(r).toMatchObject({ ok: true, dateAnniversaire: '2027-01-15', dateDernierEntretien: '2026-01-15' });
    expect(h.declarations).toEqual([[548, 100, 'chaudiere', null, '2026-01-15', '2027-01-15', 12, true, 'u1', 'a.jorel@sansvisavis.com']]);
  });
  it('dissociées (« dernier_et_anniversaire ») : la date anniversaire saisie sert TELLE QUELLE ; le dernier entretien, une information ; le journal garde les deux', async () => {
    const r = await poserDateAnniversaireManquante(548, 7, { sorteDate: 'dernier_et_anniversaire', dateDernierEntretien: '2026-01-15', dateAnniversaire: '2027-03-01', periodicite: 12 }, AUTEUR);
    expect(r).toMatchObject({ ok: true, dateAnniversaire: '2027-03-01', dateDernierEntretien: '2026-01-15' });
    expect((await lireEntretiens(548))?.entretiens.find((e) => e.sorte === 'chaudiere')?.dateAnniversaire).toBe('2027-03-01');
    expect(h.declarations[0]).toEqual([548, 100, 'chaudiere', null, '2026-01-15', '2027-03-01', 12, false, 'u1', 'a.jorel@sansvisavis.com']);
    expect((h.journal[0] as unknown[])[2]).toBe('Entretien — Chaudière : dernier entretien le 15/01/2026 ; date anniversaire 01/03/2027 · périodicité 12 mois (1 an)');
  });
  it('les contrôles : dernier entretien futur refusé, date anniversaire invalide refusée, périodicité 0 / 121 refusée ; rien n’est écrit', async () => {
    for (const b of [{ sorteDate: 'dernier_et_anniversaire', dateDernierEntretien: '2026-12-02', dateAnniversaire: '2027-03-01', periodicite: 12 },
      { sorteDate: 'dernier_et_anniversaire', dateDernierEntretien: '2026-01-15', dateAnniversaire: '2027-02-30', periodicite: 12 },
      { sorteDate: 'dernier', dateDernierEntretien: '2026-01-15', periodicite: 0 }, { sorteDate: 'dernier', dateDernierEntretien: '2026-01-15', periodicite: 121 }])
      expect((await poserDateAnniversaireManquante(548, 7, b, AUTEUR)).ok, JSON.stringify(b)).toBe(false);
    expect([h.table.filter((l) => l.retire), h.declarations]).toEqual([[], []]);
  });
  it('la déclaration ne fait JAMAIS passer la ligne en « À jour » : la règle « À jour » ne lit que les réalisations (justificatif)', () => {
    const r = readFileSync('app/lib/location/suiviEntretienRepo.ts', 'utf8');
    expect(r).toContain('EXISTS (SELECT 1 FROM gestion_lot_entretien_realisation r WHERE r.nouvel_entretien_id = e.id)');
    expect(r.slice(r.indexOf('async function echeancesDesLots'), r.indexOf('async function echeancesDesLots') + 1200)).not.toContain('gestion_lot_entretien_declaration');
    expect(readFileSync('db/migrations/536_location_entretien_dernier_declare.sql', 'utf8')).not.toMatch(/INSERT INTO|UPDATE gestion|DELETE FROM/);
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 20h43) l’échéance retenue : l’occurrence de la date anniversaire la plus proche de « dernier entretien + périodicité »', () => {
  it('les exemples d’Arno, la périodicité de 6 mois, l’égalité (la plus tôt) ; le cas par défaut inchangé', async () => {
    const { echeanceRetenue, nouvelleDateAnniversaire } = await import('./suiviEntretien');
    expect(echeanceRetenue('2026-11-30', '2026-12-02', 12)).toBe('2027-12-02');
    expect(echeanceRetenue('2026-11-30', '2026-10-01', 12)).toBe('2027-10-01');
    expect(echeanceRetenue('2026-11-30', '2027-01-15', 12)).toBe('2028-01-15');
    expect(echeanceRetenue('2026-11-30', '2026-12-02', 6)).toBe('2027-06-02');
    expect(echeanceRetenue('2026-01-15', '2027-03-01', 12)).toBe('2027-03-01');
    expect(echeanceRetenue('2026-01-01', '2026-07-01', 12)).toBe('2027-07-01'); // cible 2027-01-01 : 2027-07-01 à 181 jours, 2026-07-01 à 184 — la plus proche
    expect(echeanceRetenue('2026-02-01', '2026-05-01', 6)).toBe('2026-05-01'); // cible 2026-08-01 : 2026-05-01 et 2026-11-01 à 92 jours chacune — à égalité, la plus tôt
    expect(nouvelleDateAnniversaire('2026-11-30', 12)).toBe('2027-11-30'); // les deux cases : inchangé
  });
  it('le serveur enregistre l’échéance retenue (la même donnée, le même journal)', async () => {
    const r = await poserDateAnniversaireManquante(548, 7, { sorteDate: 'dernier_et_anniversaire', dateDernierEntretien: '2026-11-30', dateAnniversaire: '2026-12-02', periodicite: 12 }, AUTEUR);
    expect(r).toMatchObject({ ok: true, dateAnniversaire: '2027-12-02', dateDernierEntretien: '2026-11-30' });
    expect((await lireEntretiens(548))?.entretiens.find((e) => e.sorte === 'chaudiere')?.dateAnniversaire).toBe('2027-12-02');
    expect((h.journal[0] as unknown[])[2]).toBe('Entretien — Chaudière : dernier entretien le 30/11/2026 ; date anniversaire 02/12/2027 (date anniversaire saisie : 02/12/2026) · périodicité 12 mois (1 an)');
    expect(h.declarations[0]).toEqual([548, 100, 'chaudiere', null, '2026-11-30', '2027-12-02', 12, false, 'u1', 'a.jorel@sansvisavis.com']);
  });
});

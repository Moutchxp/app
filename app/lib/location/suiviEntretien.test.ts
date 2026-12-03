import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 11h34) — SUIVI DES ENTRETIENS, LOT E1 : catégories, compteurs, « Facture reçue » ═══════════════════════════════════════════
 * Base simulée : rien n'est écrit. Les catégories (Entretien dépassé, Alerte ≤ 45 jours, À venir, Date à renseigner, À jour), la pastille (Alerte + Dépassé),
 * une ligne par locataire en place (colocation : une chacun ; bien vacant ou locataire sorti : aucune), « Facture reçue » (date de réalisation et facture
 * obligatoires ; nouvelle date = réalisation + périodicité ; l'ancienne échéance retirée, jamais effacée ; tout refus AVANT la première écriture).
 */
const {
  statutEcheance, categorieLigne, classerEntretiens, compteursEntretiens, nouvelleDateAnniversaire, ajouterMois, verifierFactureRecue, filtrerEntretiens, mentionEcheance,
  ORDRE_CATEGORIES_ENTRETIEN, TITRES_CATEGORIES_ENTRETIEN,
} = await import('./suiviEntretien');
type Ligne = import('./suiviEntretien').LigneEntretien;

const AUJ = '2026-12-01';
const ech = (id: number, d: string | null, o: { sorte?: 'chaudiere' | 'ramonage' | 'autre'; nom?: string | null; p?: number; issue?: boolean } = {}) =>
  ({ entretienId: id, sorte: o.sorte ?? 'chaudiere', nom: o.nom ?? null, dateAnniversaire: d, periodiciteMois: o.p ?? 12, issueDUneRealisation: o.issue ?? false });
const ligne = (cle: string, echeances: ReturnType<typeof ech>[], nom = `Locataire ${cle}`): Ligne => ({
  cle, lotId: Number(cle.split('-')[0]), lotCle: null, logement: `${cle} rue _TEST`, locataire: { locataireId: 1, occupationId: 1, nom, emails: ['x@exemple.test'], entree: null },
  colocataires: [], echeances, realisations: [] });

describe('🔴 les catégories : dépassé, alerte (45 jours ou moins), à venir, date à renseigner, à jour', () => {
  it('chaque échéance, aux bornes', () => {
    expect(statutEcheance(ech(1, '2026-11-30'), AUJ)).toBe('depasse');      // hier : dépassée
    expect(statutEcheance(ech(1, '2026-12-01'), AUJ)).toBe('alerte');       // aujourd'hui : pas encore dépassée
    expect(statutEcheance(ech(1, '2027-01-15'), AUJ)).toBe('alerte');       // dans 45 jours
    expect(statutEcheance(ech(1, '2027-01-16'), AUJ)).toBe('a_venir');      // dans 46 jours
    expect(statutEcheance(ech(1, null), AUJ)).toBe('date_a_renseigner');
    expect(statutEcheance(ech(1, '2027-11-20', { issue: true }), AUJ)).toBe('a_jour'); // posée par une facture reçue
    expect(statutEcheance(ech(1, '2026-12-20', { issue: true }), AUJ)).toBe('alerte'); // une facture reçue ne cache pas l'alerte suivante
  });
  it('une ligne prend la plus urgente de ses échéances ; l’ordre d’affichage et les titres', () => {
    expect(categorieLigne(ligne('1-1', [ech(1, '2027-06-01'), ech(2, '2026-11-01', { sorte: 'ramonage' })]), AUJ)).toBe('depasse');
    expect(categorieLigne(ligne('1-1', [ech(1, '2027-06-01'), ech(2, null, { sorte: 'ramonage' })]), AUJ)).toBe('date_a_renseigner');
    expect(categorieLigne(ligne('1-1', [ech(1, '2027-06-01', { issue: true }), ech(2, '2027-06-01')]), AUJ)).toBe('a_venir');
    expect(ORDRE_CATEGORIES_ENTRETIEN.map((k) => TITRES_CATEGORIES_ENTRETIEN[k])).toEqual(['Date à renseigner', 'Entretien dépassé', 'Alerte / À faire', 'À venir', 'À jour']); // 🔴 Arno (01/12/2026, 13h00) « Date à renseigner » en première position
  });
  it('les compteurs (des locataires) et la pastille du bouton : 🔴 (13h00) Date à renseigner + Dépassé + Alerte ; chaque catégorie triée par date limite', () => {
    const ls = [ligne('1-1', [ech(1, '2026-10-01')]), ligne('2-1', [ech(2, '2026-12-20')]), ligne('3-1', [ech(3, '2026-12-05')]), ligne('4-1', [ech(4, '2027-08-01')]),
      ligne('5-1', [ech(5, null)]), ligne('6-1', [ech(6, '2027-10-01', { issue: true })])];
    expect(compteursEntretiens(ls, AUJ)).toEqual({ depasse: 1, alerte: 2, a_venir: 1, date_a_renseigner: 1, a_jour: 1, pastille: 4 });
    // la somme des trois, chaque locataire une seule fois (une ligne dépassée ET sans date reste « dépassée ») ; À venir et À jour n'y entrent pas
    expect(compteursEntretiens([ligne('9-1', [ech(9, null), ech(10, '2026-10-01', { sorte: 'ramonage' })]), ligne('9-2', [ech(11, null)]), ligne('9-3', [ech(12, '2027-08-01')])], AUJ).pastille).toBe(2);
    expect(compteursEntretiens([ligne('9-3', [ech(12, '2027-08-01')])], AUJ).pastille).toBe(0);
    expect(classerEntretiens(ls, AUJ).alerte.map((l) => l.cle)).toEqual(['3-1', '2-1']);
  });
  it('la colocation : une ligne par locataire, chacune comptée', () => {
    const e = [ech(1, '2026-12-10')];
    expect(compteursEntretiens([ligne('7-1', e, 'A'), ligne('7-2', e, 'B')], AUJ).alerte).toBe(2);
  });
  it('les mentions et la recherche', () => {
    expect(mentionEcheance(ech(1, '2026-11-28'), AUJ)).toBe('dépassée depuis le 28/11/2026 (3 jours)');
    expect(mentionEcheance(ech(1, '2026-12-13'), AUJ)).toBe('avant le 13/12/2026 — dans 12 jours');
    expect(mentionEcheance(ech(1, null), AUJ)).toBe('date anniversaire à renseigner');
    expect(filtrerEntretiens([ligne('1-1', [ech(1, null, { sorte: 'autre', nom: 'VMC' })]), ligne('2-1', [ech(2, null)])], 'vmc').map((l) => l.cle)).toEqual(['1-1']);
  });
});

describe('🔴 « Facture reçue » : la nouvelle date anniversaire = date de réalisation + périodicité ; date et facture obligatoires', () => {
  it('+ 12, + 24, + 6 mois ; le 31 janvier + 1 mois → le dernier jour de février', () => {
    expect(nouvelleDateAnniversaire('2026-11-20', 12)).toBe('2027-11-20');
    expect(nouvelleDateAnniversaire('2026-11-20', 24)).toBe('2028-11-20');
    expect(nouvelleDateAnniversaire('2026-11-20', 6)).toBe('2027-05-20');
    expect(ajouterMois('2027-01-31', 1)).toBe('2027-02-28');
    expect(ajouterMois('2028-01-31', 1)).toBe('2028-02-29');
  });
  it('les refus', () => {
    expect(verifierFactureRecue({ entretienIds: [1], pieceId: 4 }, AUJ)).toEqual({ ok: false, motif: 'La date de réalisation est obligatoire.' });
    expect(verifierFactureRecue({ dateRealisation: '2026-02-30', entretienIds: [1], pieceId: 4 }, AUJ).ok).toBe(false);
    expect(verifierFactureRecue({ dateRealisation: '2026-12-02', entretienIds: [1], pieceId: 4 }, AUJ)).toEqual({ ok: false, motif: 'La date de réalisation ne peut pas être dans le futur.' });
    expect(verifierFactureRecue({ dateRealisation: '2026-11-20', entretienIds: [], pieceId: 4 }, AUJ)).toEqual({ ok: false, motif: 'Choisissez le ou les entretiens réalisés.' });
    expect(verifierFactureRecue({ dateRealisation: '2026-11-20', entretienIds: [1] }, AUJ).ok).toBe(false);
    expect(verifierFactureRecue({ dateRealisation: '2026-11-20', entretienIds: [1], pieceId: 4 }, AUJ)).toEqual({ ok: true, dateRealisation: '2026-11-20', entretienIds: [1], pieceId: 4 });
    expect(verifierFactureRecue({ dateRealisation: '2026-11-20', entretienIds: [1], fichier: true }, AUJ)).toEqual({ ok: true, dateRealisation: '2026-11-20', entretienIds: [1], pieceId: null });
  });
});

// ── le dépôt (base simulée)
interface Ent { id: number; lot: number; sorte: string; nom: string | null; d: string | null; p: number; retire: boolean }
let ents: Ent[]; let reals: Record<string, unknown>[]; let ecrits: string[]; let pieces: { id: number; nom: string }[];
const plat = (s: string) => s.replace(/\s+/g, ' ').trim();
async function q(sql: string, params: unknown[] = []): Promise<{ rows: unknown[] }> {
  const s = plat(sql);
  if (s.includes('::date::text AS j') || s.startsWith('SELECT (now() AT TIME ZONE')) return { rows: [{ j: AUJ }] };
  if (s.includes('AS j')) return { rows: [{ j: AUJ }] };
  if (s.startsWith('SELECT wippimmo_id::text AS cle FROM gestion_annuaire_lot')) return { rows: [{ cle: `W${params[0]}` }] };
  // 🔴 (lot E2) les mails partis de la boîte annexe des lignes du bien 8 (fil 9), et la pièce 41 reçue dans cette conversation
  if (s.includes('FROM gestion_location_mail_entretien l JOIN gestion_envoi e'))
    return { rows: (params[0] as number[]).includes(8) ? [{ cle: '8-3', modele: 'rappel', le: '2026-11-01T09:30', a: ['x@exemple.test'], cc: [], cci: [], message: '50', fil: '9' }] : [] };
  if (s.includes('FROM gestion_piece p JOIN gestion_message m') && Array.isArray(params[0]))
    return { rows: (params[0] as number[]).includes(9) ? [{ piece: '41', nom: 'facture ramonage _TEST.pdf', fil: '9', message: '51', le: '25/11/2026' }] : [] };
  if (s.startsWith('SELECT type_mime AS type FROM gestion_piece')) return { rows: [{ type: 'application/pdf' }] };
  if (s.includes('FROM gestion_piece p JOIN gestion_message m')) return { rows: params[0] === 'W7' ? pieces.map((p) => ({ id: String(p.id), nom: p.nom, type: 'application/pdf', le: '20/11/2026', objet: 'Re: entretien' })) : [] };
  if (s.startsWith('SELECT id::text FROM gestion_lot_entretien WHERE lot_id = $1 AND retire_le IS NULL AND id = ANY'))
    return { rows: ents.filter((e) => e.lot === params[0] && !e.retire && (params[1] as number[]).includes(e.id)).map((e) => ({ id: String(e.id) })) };
  if (s.startsWith('SELECT id::text, sorte, nom, date_anniversaire::text AS d, periodicite_mois AS p FROM gestion_lot_entretien'))
    return { rows: ents.filter((e) => e.lot === params[0] && !e.retire && (params[1] as number[]).includes(e.id)).map((e) => ({ id: String(e.id), sorte: e.sorte, nom: e.nom, d: e.d, p: e.p })) };
  if (s.startsWith('UPDATE gestion_lot_entretien SET retire_le')) { ents.find((e) => e.id === params[0])!.retire = true; ecrits.push(`retire ${params[0]}`); return { rows: [] }; }
  if (s.startsWith('INSERT INTO gestion_lot_entretien (')) {
    const id = 100 + ents.length; ents.push({ id, lot: Number(params[0]), sorte: String(params[1]), nom: params[2] as string | null, d: String(params[3]), p: Number(params[4]), retire: false });
    ecrits.push(`entretien ${params[1]} ${params[3]} ${params[4]}`); return { rows: [{ id: String(id) }] };
  }
  if (s.startsWith('INSERT INTO gestion_lot_entretien_realisation')) { reals.push({ entretien: params[1], nouvel: params[2], realise: params[6], nouvelle: params[8], piece: params[9], cle: params[10], nom: params[11], par: params[15] }); ecrits.push('realisation'); return { rows: [] }; }
  if (s.startsWith('INSERT INTO gestion_journal')) { ecrits.push(`journal ${String(params[1])}`); return { rows: [] }; }
  throw new Error(`requête non prévue : ${s.slice(0, 140)}`);
}
vi.mock('../db/client', () => ({ query: (s: string, p?: unknown[]) => q(s, p), withTransaction: async (f: (x: typeof q) => unknown) => f(q) }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
const { enregistrerFactureRecue } = await import('./suiviEntretienRepo');
const AUTEUR = { id: 5, libelle: 'jb.pons@sansvisavis.com' };

beforeEach(() => {
  ents = [{ id: 1, lot: 7, sorte: 'chaudiere', nom: null, d: '2026-11-15', p: 12, retire: false }, { id: 2, lot: 7, sorte: 'autre', nom: 'VMC', d: '2026-12-10', p: 24, retire: false },
    { id: 3, lot: 8, sorte: 'ramonage', nom: null, d: '2026-10-01', p: 12, retire: false }];
  reals = []; ecrits = []; pieces = [{ id: 40, nom: 'facture chaudière _TEST.pdf' }];
});

describe('🔴 « Facture reçue » côté serveur', () => {
  it('une pièce jointe d’un mail du bien, deux entretiens : chacun à sa date (réalisation + SA périodicité), l’ancienne échéance retirée (gardée), journal', async () => {
    const r = await enregistrerFactureRecue(7, { dateRealisation: '2026-11-20', entretienIds: [1, 2], pieceId: 40 }, null, AUTEUR);
    expect(r).toEqual({ etat: 'ok', data: { realisations: 2, nouvellesDates: [{ libelle: 'Chaudière', date: '2027-11-20' }, { libelle: 'VMC', date: '2028-11-20' }] } });
    expect(ecrits.slice(0, 3)).toEqual(['retire 1', 'entretien chaudiere 2027-11-20 12', 'realisation']);
    expect(ents.find((e) => e.id === 1)).toMatchObject({ retire: true, d: '2026-11-15' }); // jamais effacée
    expect(reals[0]).toMatchObject({ entretien: 1, realise: '2026-11-20', nouvelle: '2027-11-20', piece: 40, nom: 'facture chaudière _TEST.pdf', par: 'jb.pons@sansvisavis.com' });
    expect(ecrits.at(-1)).toContain('journal entretien réalisé le 20/11/2026');
  });
  it('un fichier téléversé : déposé sur le stockage de l’application (jamais le Drive), APRÈS les contrôles', async () => {
    const deposer = vi.fn(async () => ({ depose: true as const, cle: 'location/entretiens/7/u.pdf', taille: 3, empreinte: 'x' }));
    const r = await enregistrerFactureRecue(7, { dateRealisation: '2026-11-20', entretienIds: [1] }, { nom: 'facture.pdf', typeMime: 'application/pdf', octets: Buffer.from('pdf') }, AUTEUR, { deposer });
    expect(r.etat).toBe('ok');
    expect(deposer).toHaveBeenCalledWith(expect.any(Buffer), 'application/pdf', { lotId: 7, tailleMaxOctets: 10 * 1024 * 1024 });
    expect(reals[0]).toMatchObject({ piece: null, cle: 'location/entretiens/7/u.pdf', nom: 'facture.pdf' });
    // un refus : rien n'est déposé
    const deposer2 = vi.fn(async () => ({ depose: true as const, cle: 'k', taille: 1, empreinte: 'x' }));
    expect((await enregistrerFactureRecue(7, { entretienIds: [1] }, { nom: 'f.pdf', typeMime: 'application/pdf', octets: Buffer.from('p') }, AUTEUR, { deposer: deposer2 })).etat).toBe('refus');
    expect(deposer2).not.toHaveBeenCalled();
  });
  it('les refus, AVANT toute écriture : sans date, sans facture, pièce d’un autre bien, entretien d’un autre bien ou plus en cours', async () => {
    expect(await enregistrerFactureRecue(7, { entretienIds: [1], pieceId: 40 }, null, AUTEUR)).toEqual({ etat: 'refus', motif: 'La date de réalisation est obligatoire.' });
    expect((await enregistrerFactureRecue(7, { dateRealisation: '2026-11-20', entretienIds: [1] }, null, AUTEUR)).etat).toBe('refus');
    expect((await enregistrerFactureRecue(8, { dateRealisation: '2026-11-20', entretienIds: [3], pieceId: 40 }, null, AUTEUR))).toEqual({ etat: 'refus', motif: 'Cette pièce jointe n’est pas celle d’un mail de ce bien : rien n’est enregistré.' });
    expect((await enregistrerFactureRecue(7, { dateRealisation: '2026-11-20', entretienIds: [3], pieceId: 40 }, null, AUTEUR)).etat).toBe('refus');
    ents[0].retire = true;
    expect((await enregistrerFactureRecue(7, { dateRealisation: '2026-11-20', entretienIds: [1], pieceId: 40 }, null, AUTEUR)).etat).toBe('refus');
    expect(ecrits).toEqual([]);
  });
  it('🔴 (lot E2) une pièce REÇUE dans la conversation d’une ligne de CE bien est acceptée (« Pièce jointe reçue — facture ? ») ; pas celle d’un autre bien', async () => {
    expect((await enregistrerFactureRecue(7, { dateRealisation: '2026-11-20', entretienIds: [1], pieceId: 41 }, null, AUTEUR)).etat).toBe('refus');
    expect(ecrits).toEqual([]);
    const r = await enregistrerFactureRecue(8, { dateRealisation: '2026-11-20', entretienIds: [3], pieceId: 41 }, null, AUTEUR);
    expect(r.etat).toBe('ok');
    expect(reals[0]).toMatchObject({ entretien: 3, piece: 41, nom: 'facture ramonage _TEST.pdf' });
  });
});

describe('🔴 le périmètre (la requête) et la migration 527', () => {
  it('biens EN GESTION, « Entretien à prévoir » = Oui, locataires EN PLACE (sans sortie) ; jamais une annexe', () => {
    const src = readFileSync('app/lib/location/suiviEntretienRepo.ts', 'utf8').replace(/\s+/g, ' ');
    expect(src).toContain('JOIN gestion_annuaire_occupation o ON o.lot_id = lo.id AND o.sortie IS NULL AND o.absent_le IS NULL');
    expect(src).toContain('WHERE lo.entretien_a_prevoir IS TRUE AND ${await sqlEnGestion(\'lo\')}');
    expect(src).toContain("`${alias}.statut_bien = 'en_gestion'`");
    expect(src).toContain('NOT EXISTS (SELECT 1 FROM gestion_lot_annexe ax WHERE ax.annexe_id = ${alias}.id)');
  });
  it('527 : ajout seul (déclencheur), une réalisation par échéance, la facture obligatoire', () => {
    const m = readFileSync('db/migrations/527_location_entretien_realisation.sql', 'utf8').replace(/\s+/g, ' ');
    expect(m).toContain('BEFORE UPDATE OR DELETE ON gestion_lot_entretien_realisation');
    expect(m).toContain('CREATE UNIQUE INDEX IF NOT EXISTS gestion_lot_entretien_realisation_une_fois ON gestion_lot_entretien_realisation (entretien_id)');
    expect(m).toContain('CHECK (facture_piece_id IS NOT NULL OR facture_cle_stockage IS NOT NULL)');
    expect(m).not.toMatch(/\bDROP TABLE\b|\bDELETE FROM\b|\bTRUNCATE\b/);
  });
});

describe('🔴 (Arno, 01/12/2026, 13h00) la pastille du bouton, calculée par le serveur sur la même source que les compteurs de l’écran', () => {
  it('`lireSuiviEntretiens` la pose avec `compteursEntretiens` sur ses lignes ; `pastilleEntretiens` la relit de cette même lecture', () => {
    const src = readFileSync('app/lib/location/suiviEntretienRepo.ts', 'utf8').replace(/\s+/g, ' ');
    expect(src).toContain('const compteurs = compteursEntretiens(lignes, aujourdhui);'); // 🔴 (17h29) + le nombre de dépassés, des mêmes compteurs
    expect(src).toContain('pastille, depasse: compteurs.depasse, categories, plafond: { plafondMails: rg.plafondMails, plafondJours: rg.plafondJours } };'); // 🔴 (03/12/2026) la pastille : les catégories cochées « Compter dans la pastille »
    expect(src).toContain('const lu = await lireSuiviEntretiens({ nonLus: false });');
    expect(src).toContain('return { pastille: lu.pastille ?? 0, depasse: lu.depasse ?? 0 };');
  });
});

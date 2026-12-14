import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (14/12/2026) — « Ces pièces jointes doivent être classées d'office dans le cloud, à leur place respective et à leur année respective. » LE
 * RANGEMENT, À LA VALIDATION : chaque pièce de l'information validée, dans le Drive du bien, à sa place (① AG, TF, PNO, entretien — loué : le dossier du bail ;
 * ③ vacant : « 1 Propriétaire › Entretien ») et à l'année de la pièce (②), sous un nom clair, un suffixe si le nom est pris ; en recette, le chemin exact dans
 * la boîte de recette ; le justificatif du suivi annuel (PNO, taxe foncière de l'année en cours) ; rien d'une valeur refusée. Base et Drive doublés.
 */
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
const base = vi.hoisted(() => ({
  pieces: [] as Record<string, unknown>[], valeurs: [] as { cle: string; v: unknown }[], occupation: [] as { loc: string }[], n5: true,
  rangements: [] as unknown[][], journal: [] as unknown[][],
}));
vi.mock('../../db/client', () => ({
  query: vi.fn(async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('information_schema.columns')) return { rows: [{ n: 1 }] };
    if (s.includes('FROM location_complement_piece p LEFT JOIN LATERAL')) return { rows: base.pieces };
    if (s.includes('FROM location_complement_demande WHERE id = $1')) return { rows: [{ lot: '781', adresse: '8 rue _TEST COMPLEMENT, 92400 Courbevoie' }] };
    if (s.includes('SELECT cle, valeur_proposee AS v FROM location_complement_champ')) return { rows: base.valeurs };
    if (s.includes('FROM gestion_annuaire_occupation')) return { rows: base.occupation };
    if (s.includes('SELECT sorte, nom FROM gestion_lot_entretien WHERE id = $1')) return { rows: [{ sorte: 'chaudiere', nom: null }] };
    if (s.includes('FROM gestion_lot_entretien WHERE lot_id = $1 AND sorte = $2')) return { rows: [{ id: '25', sorte: 'chaudiere', nom: null, d: null, p: 12 }] };
    if (s.includes('SELECT drive_id FROM gestion_drive_noeud WHERE cle = $1')) return { rows: base.n5 ? [{ drive_id: 'N5-781' }] : [] };
    if (s.includes('INSERT INTO location_complement_piece_rangement')) { base.rangements.push(params); return { rows: [] }; }
    if (s.includes('INSERT INTO location_complement_journal')) { base.journal.push(params); return { rows: [] }; }
    return { rows: [] };
  }),
  withTransaction: vi.fn(),
}));
const drive = vi.hoisted(() => ({ niveaux: [] as { chemin: string; cles: string[] }[], bail: [] as unknown[], deposes: [] as { driveId: string; nom: string }[] }));
vi.mock('../driveEntretienRepo', () => ({
  teteDrive: vi.fn(async () => ({ cle: 'b:781', branche: 'Actifs', proprietaire_id: '490', lot_id: '781', bail_entree: null, arbre: 'locative' })),
  niveauxSousDossier: vi.fn(async (o: { niveaux: { cle: string }[]; chemin: string }) => {
    drive.niveaux.push({ chemin: o.chemin, cles: o.niveaux.map((n) => n.cle) });
    return { ok: true, driveId: `D:${o.niveaux.at(-1)!.cle}`, lien: 'https://drive/d', chemin: o.chemin, crees: [] };
  }),
  dossierEntretien: vi.fn(async (o: unknown) => { drive.bail.push(o); return { ok: true, driveId: 'D:bail', lien: 'https://drive/b', chemin: '6 Entretien › Chaudière › 2026', crees: [] }; }),
  deposerCopieDansDossier: vi.fn(async (o: { driveId: string; chemin: string; fichier: { nom: string } }) => {
    drive.deposes.push({ driveId: o.driveId, nom: o.fichier.nom });
    return { chemin: o.chemin, etat: 'depose', lien: `https://drive/f/${drive.deposes.length}` };
  }),
}));
const suivi = vi.hoisted(() => ({ justificatifs: [] as unknown[][], echeance: '2026-10-15' }));
vi.mock('../../suivis/suiviAnnuelRepo', () => ({
  ligneDuSuivi: vi.fn(async () => ({ l: { echeances: [{ dateAnniversaire: suivi.echeance }] } })),
  enregistrerJustificatifSuivi: vi.fn(async (...a: unknown[]) => { suivi.justificatifs.push(a); return { etat: 'ok' }; }),
}));

import { oublierSchemaLocation } from '../sondeLocation';
import { rangerPiecesValidees, refuserPieces, type DepsRangement } from './piecesRepo';

const AUTEUR = { id: 2, libelle: 'a.jorel@sansvisavis.com' };
const piece = (id: number, cle: string, nom: string, o: Record<string, unknown> = {}) => ({ id: String(id), demande_id: '305', reponse_id: '240', cle, nom, type_mime: 'application/pdf',
  taille: 5, cle_stockage: `location/complements/entrantes/00000000-0000-4000-8000-00000000000${id}.pdf`, recu_le: new Date('2026-12-10T10:00:00Z'), etat: null, ...o });
let notes: { chemin: string; nom: string }[]; let dansLeDossier: Set<string>; let recette: boolean;
const deps = (): DepsRangement => ({ drive: { fetch: vi.fn(), jeton: async () => ({ etat: 'ok', jeton: 'J' }) } as unknown as DepsRangement['drive'], octets: async () => PDF,
  nomsDansDossier: async () => new Set(dansLeDossier), noterRecette: ({ chemin, nom }) => { notes.push({ chemin, nom }); }, recette: () => recette });

beforeEach(() => {
  oublierSchemaLocation();
  Object.assign(base, { pieces: [], valeurs: [], occupation: [], n5: true, rangements: [], journal: [] });
  Object.assign(drive, { niveaux: [], bail: [], deposes: [] });
  suivi.justificatifs = []; suivi.echeance = '2026-10-15';
  notes = []; dansLeDossier = new Set(); recette = false;
});

describe('🔴 ① ② la place et l’année de la pièce, un nom clair', () => {
  it('le PV d’AG : « 4 Syndic › Assemblées générales › 2025 » (l’année de l’AG), « PV AG – adresse – 2025 – 12-06-2025.pdf » ; journalisé « rangée »', async () => {
    base.pieces = [piece(1, 'derniereAg', 'PV AG 2025.pdf')];
    base.valeurs = [{ cle: 'derniereAg', v: '2025-06-12' }];
    const issues = await rangerPiecesValidees(305, ['derniereAg'], AUTEUR, deps());
    expect(drive.niveaux).toEqual([{ chemin: '4 Syndic › Assemblées générales › 2025', cles: ['r:781:4', 'ag:781', 'y:ag:781:2025'] }]);
    expect(drive.deposes).toEqual([{ driveId: 'D:y:ag:781:2025', nom: 'PV AG – 8 rue _TEST COMPLEMENT, 92400 Courbevoie – 2025 – 12-06-2025.pdf' }]);
    expect(issues).toEqual([{ pieceId: 1, cle: 'derniereAg', etat: 'rangee', chemin: '4 Syndic › Assemblées générales › 2025',
      nomDrive: 'PV AG – 8 rue _TEST COMPLEMENT, 92400 Courbevoie – 2025 – 12-06-2025.pdf', lien: 'https://drive/f/1', motif: null }]);
    expect(base.rangements.map((p) => [p[0], p[1], p[2]])).toEqual([[1, 'rangee', '4 Syndic › Assemblées générales › 2025']]);
  });
  it('🔴 jamais d’écrasement : un nom déjà dans le dossier, puis une 2e pièce du même nom → « (2) », « (3) »', async () => {
    base.pieces = [piece(1, 'derniereAg', 'pv.pdf'), piece(2, 'derniereAg', 'pv-bis.pdf')];
    base.valeurs = [{ cle: 'derniereAg', v: '2025-06-12' }];
    dansLeDossier = new Set(['PV AG – 8 rue _TEST COMPLEMENT, 92400 Courbevoie – 2025 – 12-06-2025.pdf']);
    await rangerPiecesValidees(305, ['derniereAg'], AUTEUR, deps());
    expect(drive.deposes.map((d) => d.nom)).toEqual(['PV AG – 8 rue _TEST COMPLEMENT, 92400 Courbevoie – 2025 – 12-06-2025 (2).pdf',
      'PV AG – 8 rue _TEST COMPLEMENT, 92400 Courbevoie – 2025 – 12-06-2025 (3).pdf']);
  });
  it('l’avis de taxe foncière : à l’année de l’AVIS (2024), pas à celle du dépôt ; la PNO : à l’année de son échéance (2027)', async () => {
    base.pieces = [piece(1, 'taxeFonciereMontant', 'avis.pdf'), piece(2, 'pnoDateAnniversaire', 'pno.pdf')];
    base.valeurs = [{ cle: 'taxeFonciereMontant', v: 1234 }, { cle: 'taxeFonciereAnnee', v: 2024 }, { cle: 'pnoDateAnniversaire', v: '2027-03-15' }];
    await rangerPiecesValidees(305, ['taxeFonciereMontant', 'taxeFonciereAnnee', 'pnoDateAnniversaire'], AUTEUR, deps());
    expect(drive.niveaux.map((n) => n.chemin)).toEqual(['1 Propriétaire › Taxe foncière › 2024', '1 Propriétaire › PNO › 2027']);
    expect(drive.deposes.map((d) => d.nom)).toEqual(['Avis de taxe foncière – 8 rue _TEST COMPLEMENT, 92400 Courbevoie – 2024 – 10-12-2026.pdf',
      'Attestation PNO – 8 rue _TEST COMPLEMENT, 92400 Courbevoie – 2027 – 15-03-2027.pdf']);
  });
  it('un entretien d’un bien LOUÉ : le dossier du bail en cours (comme le module Entretiens) ; VACANT : ③ « 1 Propriétaire › Entretien › Chaudière › 2026 »', async () => {
    base.pieces = [piece(1, 'entretien_25_chaudiere', 'attestation.pdf')];
    base.valeurs = [{ cle: 'entretien_25_chaudiere', v: '2026-03-12' }];
    base.occupation = [{ loc: '55' }];
    const [loue] = await rangerPiecesValidees(305, ['entretien_25_chaudiere'], AUTEUR, deps());
    expect(drive.bail).toEqual([{ lotId: 781, locataireId: 55, entretienId: 25, annee: 2026, auteur: AUTEUR.libelle }]);
    expect(loue).toMatchObject({ etat: 'rangee', chemin: '6 Locataires › Bail en cours › 6 Entretien › Chaudière › 2026' });
    base.occupation = []; base.rangements = []; drive.niveaux = [];
    const [vacant] = await rangerPiecesValidees(305, ['entretien_25_chaudiere'], AUTEUR, deps());
    expect(drive.niveaux).toEqual([{ chemin: '1 Propriétaire › Entretien › Chaudière › 2026', cles: ['r:781:1', 'pe:781', 'pe:781:s', 'y:pe:781:s:2026'] }]);
    expect(vacant).toMatchObject({ etat: 'rangee', chemin: '1 Propriétaire › Entretien › Chaudière › 2026' });
  });
});

describe('🔴 la recette, les échecs, les refus', () => {
  it('RECETTE : le chemin EXACT et le nom de chaque pièce dans la boîte de recette (/admin/recette), avant la tentative', async () => {
    recette = true;
    base.pieces = [piece(1, 'derniereAg', 'pv.pdf')];
    base.valeurs = [{ cle: 'derniereAg', v: '2025-06-12' }];
    await rangerPiecesValidees(305, ['derniereAg'], AUTEUR, deps());
    expect(notes).toEqual([{ chemin: '4 Syndic › Assemblées générales › 2025', nom: 'PV AG – 8 rue _TEST COMPLEMENT, 92400 Courbevoie – 2025 – 12-06-2025.pdf' }]);
  });
  it('le dossier du bien hors de l’arborescence : « non rangée », la raison ET le rangement prévu ; rien n’est déposé', async () => {
    base.n5 = false;
    base.pieces = [piece(1, 'derniereAg', 'pv.pdf')];
    base.valeurs = [{ cle: 'derniereAg', v: '2025-06-12' }];
    const [i] = await rangerPiecesValidees(305, ['derniereAg'], AUTEUR, deps());
    expect(i).toMatchObject({ etat: 'echec', chemin: '4 Syndic › Assemblées générales › 2025',
      motif: 'Le dossier Drive de ce bien n’est pas dans l’arborescence : rien n’est créé (rangement prévu : « 4 Syndic › Assemblées générales › 2025 »).' });
    expect(drive.deposes).toEqual([]);
    expect(base.rangements.map((p) => p[1])).toEqual(['echec']);
  });
  it('seules les pièces des informations VALIDÉES se rangent ; une pièce refusée ou déjà rangée ne bouge plus ; « Refuser » la marque refusée', async () => {
    base.pieces = [piece(1, 'derniereAg', 'pv.pdf'), piece(2, 'pnoDateAnniversaire', 'pno.pdf'), piece(3, 'derniereAg', 'deja.pdf', { etat: 'rangee' }),
      piece(4, 'derniereAg', 'refusee.pdf', { etat: 'refusee' })];
    base.valeurs = [{ cle: 'derniereAg', v: '2025-06-12' }, { cle: 'pnoDateAnniversaire', v: '2027-03-15' }];
    const issues = await rangerPiecesValidees(305, ['derniereAg'], AUTEUR, deps());
    expect(issues.map((i) => i.pieceId)).toEqual([1]);
    base.rangements = [];
    await refuserPieces(305, 'pnoDateAnniversaire', AUTEUR);
    expect(base.rangements.map((p) => [p[0], p[1]])).toEqual([[2, 'refusee']]);
  });
});

describe('🔴 pas de double saisie : le justificatif du suivi annuel, comme « Justificatif reçu » à la main', () => {
  it('la PNO : l’échéance en cours couverte par l’attestation (date du justificatif : sa réception) ; la taxe foncière d’une AUTRE année : rien', async () => {
    base.pieces = [piece(1, 'pnoDateAnniversaire', 'pno.pdf'), piece(2, 'taxeFonciereMontant', 'avis-2024.pdf')];
    base.valeurs = [{ cle: 'pnoDateAnniversaire', v: '2027-03-15' }, { cle: 'taxeFonciereMontant', v: 1234 }, { cle: 'taxeFonciereAnnee', v: 2024 }];
    await rangerPiecesValidees(305, ['pnoDateAnniversaire', 'taxeFonciereMontant', 'taxeFonciereAnnee'], AUTEUR, deps());
    expect(suivi.justificatifs.map((a) => [a[0], a[1], a[2]])).toEqual([['assurance_pno', 781, { dateRealisation: '2026-12-10', entretienIds: [781] }]]);
    expect((suivi.justificatifs[0]![3] as { nom: string; typeMime: string }).typeMime).toBe('application/pdf');
    const notesJournal = base.journal.filter((p) => p[2] === 'suivi_justificatif').map((p) => JSON.parse(String(p[6])) as { suivi: string; note: string });
    expect(notesJournal).toEqual([{ suivi: 'assurance_pno', piece: 1, note: 'justificatif reçu enregistré' },
      { suivi: 'taxe_fonciere', piece: 2, note: 'avis d’une autre année que l’échéance en cours (2026)' }]);
  });
  it('la taxe foncière de l’année de l’échéance en cours : son justificatif aussi', async () => {
    base.pieces = [piece(2, 'taxeFonciereMontant', 'avis-2026.pdf')];
    base.valeurs = [{ cle: 'taxeFonciereMontant', v: 1234 }, { cle: 'taxeFonciereAnnee', v: 2026 }];
    await rangerPiecesValidees(305, ['taxeFonciereMontant', 'taxeFonciereAnnee'], AUTEUR, deps());
    expect(suivi.justificatifs.map((a) => a[0])).toEqual(['taxe_fonciere']);
  });
});

describe('🔴🔴 (Arno, 14/12/2026, décision (A) ④) le décompte de charges : rangé À LA VALIDATION dans « 4 Syndic › Décomptes de charges › {exercice} »', () => {
  it('validé avec un PV d’AG : chacun à sa place — le PV avec les AG (année de l’AG), le décompte avec les décomptes (année de l’EXERCICE), nommés clairement', async () => {
    base.pieces = [piece(1, 'agoDerniere', 'pv.pdf'), piece(2, 'decompteAgo', 'decompte 2025.pdf')];
    base.valeurs = [{ cle: 'agoDerniere', v: '2026-06-12' }, { cle: 'decompteExercice', v: 2025 }, { cle: 'decompteAgo', v: '2026-06-12' }];
    const issues = await rangerPiecesValidees(305, ['agoDerniere', 'decompteExercice', 'decompteAgo'], AUTEUR, deps());
    expect(issues.map((i) => [i.cle, i.etat, i.chemin])).toEqual([['agoDerniere', 'rangee', '4 Syndic › Assemblées générales › 2026'],
      ['decompteAgo', 'rangee', '4 Syndic › Décomptes de charges › 2025']]);
    expect(drive.niveaux.map((n) => n.cles)).toEqual([['r:781:4', 'ag:781', 'y:ag:781:2026'], ['r:781:4', 'dc:781', 'y:dc:781:2025']]);
    expect(drive.deposes.map((d) => d.nom)).toEqual(['PV AG – 8 rue _TEST COMPLEMENT, 92400 Courbevoie – 2026 – 12-06-2026.pdf',
      'Décompte de charges – 8 rue _TEST COMPLEMENT, 92400 Courbevoie – 2025 – 12-06-2026.pdf']);
    expect(base.rangements.map((p) => [p[0], p[1]])).toEqual([[1, 'rangee'], [2, 'rangee']]);
  });
  it('🔴 jamais deux fois : une pièce déjà rangée ne se range pas de nouveau à une seconde validation', async () => {
    base.pieces = [piece(2, 'decompteAgo', 'decompte.pdf', { etat: 'rangee' })];
    base.valeurs = [{ cle: 'decompteExercice', v: 2025 }, { cle: 'decompteAgo', v: '2026-06-12' }];
    expect(await rangerPiecesValidees(305, ['decompteExercice', 'decompteAgo'], AUTEUR, deps())).toEqual([]);
    expect([drive.niveaux, drive.deposes, base.rangements]).toEqual([[], [], []]);
  });
});

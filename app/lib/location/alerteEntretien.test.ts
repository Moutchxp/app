import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 14h07) — SUIVI DES ENTRETIENS, LOT F1 : l'alerte interne « entretien dépassé » au service gestion ═══════════════════════════
 * Rangs et cadence de 15 jours, report des week-ends et jours fériés, arrêt à la facture et à la sortie, un mail par bien, colocation (un bouton chacun),
 * une trace par rang, interrupteur coupé, la recette (destinataire remplacé, « [RECETTE] », liens locaux). Base simulée : rien n'est écrit ni envoyé.
 */
const { jourDuRang1, joursDesRangs, rangCourant, planAlertes, mailAlerteEntretien, cleTraceAlerte, lienBoiteEntretien } = await import('./alerteEntretien');
type Ligne = import('./suiviEntretien').LigneEntretien;

const ech = (id: number, d: string | null, sorte: 'chaudiere' | 'ramonage' | 'autre' = 'chaudiere', issue = false) =>
  ({ entretienId: id, sorte, nom: sorte === 'autre' ? 'VMC' : null, dateAnniversaire: d, periodiciteMois: 12, issueDUneRealisation: issue });
const ligne = (lot: number, loc: number, nom: string, echeances: ReturnType<typeof ech>[], o: { emails?: string[]; tel?: string[] } = {}): Ligne => ({
  cle: `${lot}-${loc}`, lotId: lot, lotCle: `W${lot}`, logement: `${lot} rue _TEST`, colocataires: [], echeances, realisations: [],
  locataire: { locataireId: loc, occupationId: loc, nom, emails: o.emails ?? [`${loc}@exemple.test`], entree: null, telephones: o.tel ?? ['06 12 34 56 78'] } });

describe('🔴🔴 les rangs : le 1er jour ouvré après l’échéance, puis tous les 15 jours (jour ouvré suivant)', () => {
  it('rang 1 = le lendemain de la date anniversaire si c’est un jour ouvré', () => {
    expect(jourDuRang1('2026-11-30')).toBe('2026-12-01'); // lundi 30/11 → mardi 01/12
  });
  it('rang 1 reporté : échéance un vendredi → lundi ; veille de Noël → lundi 28', () => {
    expect(jourDuRang1('2026-12-04')).toBe('2026-12-07');
    expect(jourDuRang1('2026-12-24')).toBe('2026-12-28'); // 25/12 férié (vendredi), puis le week-end
  });
  it('la cadence de 15 jours, chaque rang reporté au jour ouvré suivant', () => {
    // échéance 30/11 : rang 1 mardi 01/12 ; +15 = mercredi 16/12 ; +15 = jeudi 31/12 ; +15 = vendredi 15/01
    expect(joursDesRangs('2026-11-30', '2027-01-20')).toEqual(['2026-12-01', '2026-12-16', '2026-12-31', '2027-01-15']);
    // un rang qui tombe un samedi : échéance 18/11 → rang 1 jeudi 19/11, rang 2 = 04/12 (vendredi), rang 3 = 19/12 (samedi) → lundi 21/12
    expect(joursDesRangs('2026-11-18', '2026-12-31')).toEqual(['2026-11-19', '2026-12-04', '2026-12-21']);
  });
  it('le rang courant ; 0 avant le premier jour', () => {
    expect(rangCourant('2026-11-30', '2026-11-30')).toBe(0);
    expect(rangCourant('2026-11-30', '2026-12-01')).toBe(1);
    expect(rangCourant('2026-11-30', '2026-12-15')).toBe(1);
    expect(rangCourant('2026-11-30', '2026-12-16')).toBe(2);
  });
});

describe('🔴🔴 le plan d’un passage', () => {
  const J = '2026-12-01';
  it('UN mail par bien : toutes ses échéances dépassées, tous ses locataires (colocation : un bouton chacun) ; à venir : rien', () => {
    const p = planAlertes([ligne(7, 1, '_TEST A', [ech(1, '2026-11-30'), ech(2, '2027-06-01', 'ramonage')]), ligne(7, 2, '_TEST B', [ech(1, '2026-11-30'), ech(2, '2027-06-01', 'ramonage')])], J, new Set());
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ lotId: 7, rang: 1, echeances: [{ entretienId: 1, libelle: 'Chaudière', joursRetard: 1, rang: 1 }] });
    expect(p[0].locataires.map((l) => l.cle)).toEqual(['7-1', '7-2']);
  });
  it('une trace par rang : le rang du jour tracé ne repart pas ; le rang suivant, si', () => {
    const l = [ligne(7, 1, '_TEST A', [ech(1, '2026-11-30')])];
    expect(planAlertes(l, J, new Set([cleTraceAlerte(7, 1, '2026-11-30', 1)]))).toEqual([]);
    expect(planAlertes(l, '2026-12-16', new Set([cleTraceAlerte(7, 1, '2026-11-30', 1)]))[0].rang).toBe(2);
  });
  it('un passage manqué : seul le rang du jour part (pas les rangs sautés)', () => {
    // échéance jeudi 29/10 : rang 1 vendredi 30/10, rang 2 samedi 14/11 → lundi 16/11, rang 3 mardi 01/12
    expect(planAlertes([ligne(7, 1, '_TEST A', [ech(1, '2026-10-29')])], J, new Set())[0]).toMatchObject({ rang: 3, echeances: [{ joursRetard: 33, rang: 3 }] });
    // 31 jours (samedi 31/10) : le 1er novembre (férié, dimanche) reporte le rang 1 au lundi 02/11 → le 01/12 est encore le rang 2
    expect(planAlertes([ligne(7, 1, '_TEST A', [ech(1, '2026-10-31')])], J, new Set())[0]).toMatchObject({ rang: 2, echeances: [{ joursRetard: 31, rang: 2 }] });
  });
  it('arrêt à la facture : l’échéance remplacée n’est plus dépassée → plus d’alerte', () => {
    expect(planAlertes([ligne(7, 1, '_TEST A', [ech(9, '2027-11-20', 'chaudiere', true)])], J, new Set())).toEqual([]);
  });
  it('arrêt à la sortie (ou bien hors gestion, « Entretien à prévoir » = Non) : plus de ligne → plus d’alerte', () => {
    expect(planAlertes([], J, new Set())).toEqual([]);
  });
  it('le mail : objet, retard, téléphones (ou leur absence), un bouton par locataire, l’historique ; en recette : « [RECETTE] »', () => {
    const a = planAlertes([ligne(7, 1, '_TEST A', [ech(1, '2026-11-30')]), ligne(7, 2, '_TEST B', [ech(1, '2026-11-30')], { tel: [], emails: [] })], J, new Set())[0];
    const m = mailAlerteEntretien(a, { base: 'http://localhost:3000', recette: true, historique: { mails: [{ le: '2026-11-20T09:30', a: ['1@exemple.test'], modele: 'relance' }],
      appels: [{ le: '25/11/2026 10:00', locataire: '_TEST A', resultat: 'A laissé un message', commentaire: null, par: 'a.jorel@sansvisavis.com' }], alertes: [] } });
    expect(m.objet).toBe('[RECETTE] Entretien dépassé — Chaudière — 7 rue _TEST — relance n°1');
    expect(m.texte).toContain('Chaudière : date limite le 30/11/2026, 1 jour de retard (relance n°1)');
    expect(m.texte).toContain('Téléphone : 06 12 34 56 78');
    expect(m.texte).toContain('Téléphone : aucun téléphone renseigné');
    expect(m.texte).toContain('E-mail : adresse e-mail manquante');
    expect(m.texte).toContain('Mail au locataire le 20/11/2026 (Relance — entretien à prévoir)');
    expect(m.texte).toContain('Appel le 25/11/2026 10:00 — _TEST A : A laissé un message');
    expect(m.html).toContain('href="http://localhost:3000/admin/gestion?ecran=entretiens&amp;entretienMail=7-1&amp;entretienRang=1"');
    expect(m.html).toContain('Ouvrir la boîte d’entretien de _TEST B');
    expect(mailAlerteEntretien(a, { base: 'https://x', recette: false, historique: { mails: [], appels: [], alertes: [] } }).objet).toBe('Entretien dépassé — Chaudière — 7 rue _TEST — relance n°1');
  });
  it('le lien ne porte aucun secret : l’écran, la ligne, le rang', () => {
    expect(lienBoiteEntretien('https://app.exemple/', '7-1', 2)).toBe('https://app.exemple/admin/gestion?ecran=entretiens&entretienMail=7-1&entretienRang=2');
  });
});

// ══ LA PASSE (base simulée) ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
const h = vi.hoisted(() => ({ traces: new Set<string>(), passages: [] as { jour: string; sorte: string }[], inter: null as boolean | null, journal: [] as unknown[],
  lignes: [] as unknown[], base: 'sansvisavis', sql: [] as string[] }));
async function q(sql: string, p: unknown[] = []): Promise<{ rows: unknown[] }> {
  const s = sql.replace(/\s+/g, ' ').trim(); h.sql.push(s);
  if (s.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [] };
  if (s.startsWith('SELECT current_database()')) return { rows: [{ b: h.base }] };
  if (s.includes('FROM gestion_location_alerte_entretien_passage WHERE jour = $1')) return { rows: [{ n: String(h.passages.filter((x) => x.jour === p[0] && x.sorte !== 'echec').length) }] };
  if (s.startsWith('SELECT actif FROM gestion_location_alerte_entretien_interrupteur')) return { rows: h.inter === null ? [] : [{ actif: h.inter }] };
  if (s.startsWith('SELECT lot_id::text AS lot, entretien_id::text AS ent')) return { rows: [...h.traces].map((t) => { const [lot, ent, d, rang] = t.split(':'); return { lot, ent, d, rang: Number(rang) }; }) };
  if (s.startsWith('INSERT INTO gestion_location_alerte_entretien (')) { const k = `${p[0]}:${p[1]}:${p[2]}:${p[3]}`; if (h.traces.has(k)) return { rows: [] }; h.traces.add(k); return { rows: [{ id: '1' }] }; }
  if (s.startsWith('INSERT INTO gestion_journal')) { h.journal.push(p); return { rows: [] }; }
  if (s.startsWith('INSERT INTO gestion_location_alerte_entretien_passage')) { h.passages.push({ jour: String(p[0]), sorte: s.includes("'interrupteur_coupe'") ? 'interrupteur_coupe' : s.includes("'echec'") ? 'echec' : 'passage' }); return { rows: [] }; }
  if (s.startsWith('SELECT lot_id::text AS lot, jour::text, max(rang)')) return { rows: [] };
  throw new Error(`requête non prévue : ${s.slice(0, 120)}`);
}
// 🔴 (03/12/2026) les réglages des suivis (541) : aucune ligne en base → les valeurs d'avant ; le journal des envois sans écriture ici
vi.mock('../suivis/reglagesSuivisRepo', async () => { const { reglagesParDefaut } = await import('../suivis/reglagesSuivis');
  return { lireReglagesSuivi: async (c: Parameters<typeof reglagesParDefaut>[0]) => reglagesParDefaut(c), noterEnvoi: async () => true, noterArretJustificatif: async () => undefined,
    journalDesEnvois: async () => [], journalEnvoisDisponible: async () => false, reglagesDisponibles: async () => false }; });
// 🔴 (03/12/2026) la bibliothèque des modèles (542) : aucun modèle modifié ni ajouté — les textes du code
vi.mock('../suivis/modelesMailRepo', () => ({ lireBibliotheque: async (c: string) => ({ suivi: c, modeles: [] }), modelesDisponible: async () => false }));
vi.mock('../db/client', () => ({ query: (s: string, p?: unknown[]) => q(s, p), withTransaction: async (f: (x: typeof q) => unknown) => f(q) }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async (t: string) => t !== 'gestion_location_appel_entretien' }));
// 🔴 (Arno, 02/12/2026, 10h34) le module « Entretiens » actif (réglage par défaut) ; l'interrupteur par module a son épreuve
vi.mock('../suivis/modulesSuivisRepo', () => ({ moduleSuiviActif: async () => true }));
vi.mock('./suiviEntretienRepo', () => ({ lireSuiviEntretiens: async (o: { aujourdhui?: string }) => ({ aujourdhui: o.aujourdhui, disponible: true, realisationDisponible: true, lignes: h.lignes }) }));
vi.mock('./mailEntretienRepo', () => ({ mailsEnvoyesDesLignes: async () => new Map() }));
vi.mock('../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));
const { passeAlertesEntretien } = await import('./alerteEntretienRepo');

const A_10H = new Date('2026-12-01T09:30:00Z');
let enFile: ReturnType<typeof vi.fn>; let lancer: ReturnType<typeof vi.fn>;
const PROD = { NODE_ENV: 'production', DATABASE_URL: 'postgres://h/sansvisavis', GESTION_URL_APPLICATION: 'https://app.exemple' };
const deps = (maintenant = A_10H, env: Record<string, string> = PROD) => ({ maintenant, enFile: enFile as never, lancer: lancer as never, env });
beforeEach(() => {
  h.traces = new Set(); h.passages = []; h.inter = null; h.journal = []; h.sql = []; h.base = 'sansvisavis';
  h.lignes = [ligne(7, 1, '_TEST A', [ech(1, '2026-11-30')]), ligne(7, 2, '_TEST B', [ech(1, '2026-11-30')]), ligne(8, 3, '_TEST C', [ech(3, '2027-06-01')])];
  enFile = vi.fn(async () => 1); lancer = vi.fn();
});

describe('🔴🔴 la passe des alertes', () => {
  it('hors fenêtre : rien, rien n’est écrit', async () => {
    expect((await passeAlertesEntretien(deps(new Date('2026-12-01T13:00:00Z')))).etat).toBe('hors_fenetre');
    expect(h.sql).toEqual([]);
  });
  it('interrupteur coupé (défaut) : aucun mail, aucune trace ; le passage journalisé ; indépendant de celui des rappels', async () => {
    expect(await passeAlertesEntretien(deps())).toEqual({ etat: 'interrupteur_coupe', jour: '2026-12-01', auraientPu: 1 });
    expect(enFile).not.toHaveBeenCalled();
    expect(h.traces.size).toBe(0);
    expect(h.sql.some((s) => s.includes('gestion_location_rappel_entretien_interrupteur'))).toBe(false);
  });
  it('activée : la trace AVANT la mise en file ; UN mail par bien, à l’adresse de la Gestion, INTERNE, rattaché au bien seul (one shot) ; le journal du bien', async () => {
    h.inter = true;
    let traces = -1;
    enFile = vi.fn(async () => { traces = h.traces.size; return 1; });
    const r = await passeAlertesEntretien(deps());
    expect(r).toMatchObject({ etat: 'passe', envoyes: 1, echecs: 0, alertes: [{ objet: 'Entretien dépassé — Chaudière — 7 rue _TEST — relance n°1', rang: 1, a: ['gestion@criterimmo.fr'] }] });
    expect(traces).toBe(1);
    const [d, auteur] = enFile.mock.calls[0] as [Record<string, unknown>, { libelle: string }];
    expect(d).toMatchObject({ cleIdempotence: 'entretien-alerte-interne:7:2026-12-01', a: ['gestion@criterimmo.fr'], interne: true, horsGestion: false,
      cibles: [{ sorte: 'lot', id: 7 }], rattachement: { position: 'one_shot', retires: [] } });
    expect(String(d.corpsHtml)).toContain('https://app.exemple/admin/gestion?ecran=entretiens&amp;entretienMail=7-2&amp;entretienRang=1');
    expect(auteur.libelle).toBe('Alerte automatique des entretiens');
    expect(h.journal).toHaveLength(1);
    expect(String((h.journal[0] as unknown[])[1])).toContain('alerte interne au service gestion n°1');
  });
  it('rejoué le même jour : rien ne repart ; le lendemain non plus ; 15 jours plus tard : le rang 2', async () => {
    h.inter = true;
    await passeAlertesEntretien(deps());
    expect((await passeAlertesEntretien(deps())).etat).toBe('deja_passe');
    expect(await passeAlertesEntretien(deps(new Date('2026-12-02T09:30:00Z')))).toMatchObject({ etat: 'passe', envoyes: 0 });
    expect(await passeAlertesEntretien(deps(new Date('2026-12-16T09:30:00Z')))).toMatchObject({ etat: 'passe', envoyes: 1, alertes: [{ rang: 2 }] });
    expect(enFile).toHaveBeenCalledTimes(2);
  });
  it('🔴 EN RECETTE (base svav_recette, même sans le mode) : destinataire REMPLACÉ par a.jorel@sansvisavis.com, « [RECETTE] », liens http://localhost:3000', async () => {
    h.inter = true; h.base = 'svav_recette';
    const r = await passeAlertesEntretien(deps(A_10H, { DATABASE_URL: 'postgres://h/svav_recette', GESTION_URL_APPLICATION: 'https://x.trycloudflare.com' }));
    expect(r).toMatchObject({ alertes: [{ objet: '[RECETTE] Entretien dépassé — Chaudière — 7 rue _TEST — relance n°1', a: ['a.jorel@sansvisavis.com'] }] });
    const [d] = enFile.mock.calls[0] as [Record<string, unknown>];
    expect(d.a).toEqual(['a.jorel@sansvisavis.com']);
    expect(String(d.corpsHtml)).toContain('href="http://localhost:3000/admin/gestion?ecran=entretiens');
  });
  it('la migration 530 : ajout seul, une trace par (bien, échéance, rang), aucune ligne d’interrupteur posée', () => {
    const m = readFileSync('db/migrations/530_location_alerte_entretien_interne.sql', 'utf8');
    expect(m).not.toMatch(/INSERT INTO/);
    expect(m.replace(/\s+/g, ' ')).toContain('CREATE UNIQUE INDEX IF NOT EXISTS gestion_location_alerte_entretien_une_fois ON gestion_location_alerte_entretien (lot_id, entretien_id, date_anniversaire, rang)');
    for (const t of ['gestion_location_alerte_entretien_interrupteur', 'gestion_location_alerte_entretien', 'gestion_location_alerte_entretien_passage'])
      expect(m).toContain(`BEFORE UPDATE OR DELETE ON ${t}\n`);
  });
});

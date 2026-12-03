import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 11h34) — SUIVI DES ENTRETIENS, LOT E3 : le rappel automatique à J-45 ═════════════════════════════════════════════════════════
 * J-45 un jour ouvré, un week-end, un jour férié ; une seule fois par échéance, même relancé ; regroupement de plusieurs entretiens dans la même fenêtre ;
 * colocation (un mail chacun) ; date passée (jamais) ; adresse manquante (jamais, et dit) ; interrupteur coupé (aucun envoi, passage journalisé) ; la trace
 * AVANT la mise en file ; la fenêtre 9 h-11 h. Base simulée : rien n'est écrit, rien n'est envoyé.
 */
const { paques, joursFeries, estJourOuvre, jourDuRappel, dansLaFenetre, jourDuProchainPassage, planDuPassage, cleTrace, cleEnvoiRappel } = await import('./rappelEntretien');
type Ligne = import('./suiviEntretien').LigneEntretien;

const ech = (id: number, d: string | null, sorte: 'chaudiere' | 'ramonage' | 'autre' = 'chaudiere') =>
  ({ entretienId: id, sorte, nom: sorte === 'autre' ? 'VMC' : null, dateAnniversaire: d, periodiciteMois: 12, issueDUneRealisation: false });
const ligne = (lot: number, loc: number, nom: string, echeances: ReturnType<typeof ech>[], emails = [`${loc}@exemple.test`], colocataires: string[] = []): Ligne => ({
  cle: `${lot}-${loc}`, lotId: lot, lotCle: `W${lot}`, logement: `${lot} rue _TEST`, locataire: { locataireId: loc, occupationId: loc, nom, emails, entree: null },
  colocataires, echeances, realisations: [] });

describe('🔴 les jours ouvrés et fériés', () => {
  it('Pâques et les 11 jours fériés nationaux', () => {
    expect(paques(2026)).toBe('2026-04-05');
    expect(paques(2027)).toBe('2027-03-28');
    expect([...joursFeries(2027)].sort()).toEqual(['2027-01-01', '2027-03-29', '2027-05-01', '2027-05-06', '2027-05-08', '2027-05-17', '2027-07-14', '2027-08-15',
      '2027-11-01', '2027-11-11', '2027-12-25']);
  });
  it('un jour ouvré : du lundi au vendredi, hors jour férié', () => {
    expect(estJourOuvre('2026-12-01')).toBe(true);   // mardi
    expect(estJourOuvre('2026-12-05')).toBe(false);  // samedi
    expect(estJourOuvre('2026-12-06')).toBe(false);  // dimanche
    expect(estJourOuvre('2026-12-25')).toBe(false);  // Noël, un vendredi
    expect(estJourOuvre('2027-05-06')).toBe(false);  // Ascension, un jeudi
  });
});

describe('🔴🔴 J-45, un jour ouvré, entre 9 h et 11 h', () => {
  it('J-45 un jour ouvré : ce jour-là', () => {
    expect(jourDuRappel('2027-01-15')).toBe('2026-12-01'); // mardi
  });
  it('J-45 un samedi ou un dimanche : le lundi', () => {
    expect(jourDuRappel('2027-01-19')).toBe('2026-12-07'); // J-45 = samedi 05/12 → lundi 07/12
    expect(jourDuRappel('2027-01-20')).toBe('2026-12-07'); // J-45 = dimanche 06/12 → lundi 07/12
  });
  it('J-45 un jour férié : le jour ouvré suivant (Noël un vendredi → le lundi)', () => {
    expect(jourDuRappel('2027-02-08')).toBe('2026-12-28'); // J-45 = vendredi 25/12 → lundi 28/12
    expect(jourDuRappel('2027-06-20')).toBe('2027-05-07'); // J-45 = jeudi 06/05 (Ascension) → vendredi 07/05
  });
  it('la fenêtre : un jour ouvré, de 9 h à 11 h ; le prochain passage', () => {
    expect(dansLaFenetre({ jour: '2026-12-01', heure: 9 })).toBe(true);
    expect(dansLaFenetre({ jour: '2026-12-01', heure: 10 })).toBe(true);
    expect(dansLaFenetre({ jour: '2026-12-01', heure: 8 })).toBe(false);
    expect(dansLaFenetre({ jour: '2026-12-01', heure: 11 })).toBe(false);
    expect(dansLaFenetre({ jour: '2026-12-05', heure: 10 })).toBe(false); // samedi
    expect(jourDuProchainPassage({ jour: '2026-12-01', heure: 8 })).toBe('2026-12-01');
    expect(jourDuProchainPassage({ jour: '2026-12-01', heure: 11 })).toBe('2026-12-02');
    expect(jourDuProchainPassage({ jour: '2026-12-04', heure: 14 })).toBe('2026-12-07'); // vendredi après-midi → lundi
  });
});

describe('🔴🔴 le plan d’un passage', () => {
  const JOUR = '2026-12-01';
  it('une échéance due : UN mail au locataire, le modèle « Rappel d’entretien » avec la date ; pas encore due : rien', () => {
    const p = planDuPassage([ligne(7, 1, '_TEST Durand', [ech(1, '2027-01-15')]), ligne(8, 2, '_TEST Petit', [ech(2, '2027-03-01')])], JOUR, new Set());
    expect(p.rappels.map((r) => [r.cle, r.a, r.echeances.map((e) => e.entretienId)])).toEqual([['7-1', ['1@exemple.test'], [1]]]);
    expect(p.rappels[0].objet).toBe('Entretien à prévoir — Chaudière — 7 rue _TEST');
    expect(p.rappels[0].texte).toContain('— Chaudière : avant le 15/01/2027');
    expect(p.ignores).toEqual([]);
  });
  it('une seule fois par échéance et par locataire : tracée, elle ne repart jamais (même relancé)', () => {
    const l = ligne(7, 1, '_TEST Durand', [ech(1, '2027-01-15')]);
    expect(planDuPassage([l], JOUR, new Set([cleTrace(1, 1, '2027-01-15')])).rappels).toEqual([]);
    expect(planDuPassage([l], '2026-12-02', new Set([cleTrace(1, 1, '2027-01-15')])).rappels).toEqual([]);
    // une NOUVELLE échéance (posée par « Facture reçue », autre date) a droit à son rappel
    expect(planDuPassage([ligne(7, 1, '_TEST Durand', [ech(1, '2027-01-15')])], JOUR, new Set([cleTrace(1, 1, '2026-01-15')])).rappels).toHaveLength(1);
  });
  it('regroupement : plusieurs entretiens dus dans la même fenêtre de 45 jours → UN seul mail qui les cite tous', () => {
    const p = planDuPassage([ligne(7, 1, '_TEST Durand', [ech(1, '2027-01-10'), ech(2, '2027-01-14', 'ramonage'), ech(3, '2027-08-01', 'autre')])], JOUR, new Set());
    expect(p.rappels).toHaveLength(1);
    expect(p.rappels[0].echeances.map((e) => e.entretienId)).toEqual([1, 2]);
    expect(p.rappels[0].texte).toContain('— Chaudière : avant le 10/01/2027\n— Ramonage : avant le 14/01/2027');
  });
  it('colocation : un mail par colocataire, jamais un mail commun', () => {
    const p = planDuPassage([ligne(8, 2, '_TEST Martin', [ech(3, '2027-01-10')], ['martin@exemple.test'], ['_TEST Bernard']),
      ligne(8, 3, '_TEST Bernard', [ech(3, '2027-01-10')], ['bernard@exemple.test'], ['_TEST Martin'])], JOUR, new Set());
    expect(p.rappels.map((r) => r.a)).toEqual([['martin@exemple.test'], ['bernard@exemple.test']]);
  });
  it('date passée : JAMAIS de rappel automatique (dit : le modèle « Entretien dépassé » à la main)', () => {
    const p = planDuPassage([ligne(7, 1, '_TEST Durand', [ech(1, '2026-11-15')])], JOUR, new Set());
    expect(p.rappels).toEqual([]);
    expect(p.ignores.map((i) => [i.cle, i.raison])).toEqual([['7-1', 'date_depassee']]);
  });
  it('adresse manquante : jamais de mail, et la raison est dite', () => {
    const p = planDuPassage([ligne(7, 1, '_TEST Durand', [ech(1, '2027-01-15')], [])], JOUR, new Set());
    expect(p.rappels).toEqual([]);
    expect(p.ignores.map((i) => [i.cle, i.raison, i.entretiens])).toEqual([['7-1', 'adresse_manquante', ['Chaudière']]]);
  });
  it('date à renseigner : rien (aucune date, aucun rappel)', () => {
    expect(planDuPassage([ligne(10, 5, '_TEST Roux', [ech(5, null)])], JOUR, new Set())).toEqual({ rappels: [], ignores: [] });
  });
  it('rattrapage : une échéance entrée dans les 45 jours avant l’activation (J-10) part au passage suivant, pas une date passée', () => {
    expect(planDuPassage([ligne(7, 1, '_TEST', [ech(1, '2026-12-11')])], JOUR, new Set()).rappels).toHaveLength(1);
  });
  it('la clé d’envoi : une par ligne et par jour', () => {
    expect(cleEnvoiRappel(7, 1, JOUR)).toBe('entretien-rappel-auto:7:1:2026-12-01');
  });
});

// ══ LA PASSE (base simulée) ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
const h = vi.hoisted(() => ({ sql: [] as string[], traces: new Set<string>(), passages: [] as { jour: string; sorte: string; envoyes: number }[], inter: null as boolean | null,
  mails: [] as unknown[], lignes: [] as unknown[] }));
const plat = (s: string) => s.replace(/\s+/g, ' ').trim();
async function q(sql: string, p: unknown[] = []): Promise<{ rows: unknown[] }> {
  const s = plat(sql); h.sql.push(s);
  if (s.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [] };
  if (s.includes('FROM gestion_location_rappel_entretien_passage WHERE jour = $1')) return { rows: [{ n: String(h.passages.filter((x) => x.jour === p[0] && x.sorte !== 'echec').length) }] };
  if (s.startsWith('SELECT actif FROM gestion_location_rappel_entretien_interrupteur')) return { rows: h.inter === null ? [] : [{ actif: h.inter }] };
  if (s.includes('AS loc, entretien_id::text AS ent, date_anniversaire::text AS d FROM gestion_location_rappel_entretien')) return { rows: [...h.traces].map((t) => { const [loc, ent, d] = t.split(':'); return { loc, ent, d }; }) };
  if (s.startsWith('INSERT INTO gestion_location_rappel_entretien (')) {
    const k = `${p[1]}:${p[2]}:${p[3]}`; if (h.traces.has(k)) return { rows: [] }; h.traces.add(k); return { rows: [{ id: '1' }] };
  }
  if (s.startsWith('INSERT INTO gestion_location_mail_entretien')) { h.mails.push(p); return { rows: [] }; }
  if (s.startsWith('INSERT INTO gestion_location_rappel_entretien_passage')) {
    const sorte = s.includes("'interrupteur_coupe'") ? 'interrupteur_coupe' : s.includes("'echec'") ? 'echec' : 'passage';
    h.passages.push({ jour: String(p[0]), sorte, envoyes: sorte === 'passage' ? Number(p[1]) : 0 }); return { rows: [] };
  }
  throw new Error(`requête non prévue : ${s.slice(0, 120)}`);
}
// 🔴 (03/12/2026) les réglages des suivis (541) : aucune ligne en base → les valeurs d'avant ; le journal des envois sans écriture ici
vi.mock('../suivis/reglagesSuivisRepo', async () => { const { reglagesParDefaut } = await import('../suivis/reglagesSuivis');
  return { lireReglagesSuivi: async (c: Parameters<typeof reglagesParDefaut>[0]) => reglagesParDefaut(c), noterEnvoi: async () => true, noterArretJustificatif: async () => undefined,
    journalDesEnvois: async () => [], journalEnvoisDisponible: async () => false, reglagesDisponibles: async () => false }; });
// 🔴 (03/12/2026) la bibliothèque des modèles (542) : aucun modèle modifié ni ajouté — les textes du code
vi.mock('../suivis/modelesMailRepo', () => ({ lireBibliotheque: async (c: string) => ({ suivi: c, modeles: [] }), modelesDisponible: async () => false }));
vi.mock('../db/client', () => ({ query: (s: string, p?: unknown[]) => q(s, p), withTransaction: async (f: (x: typeof q) => unknown) => f(q) }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
// 🔴 (Arno, 02/12/2026, 10h34) le module « Entretiens » actif (réglage par défaut) ; l'interrupteur par module a son épreuve
vi.mock('../suivis/modulesSuivisRepo', () => ({ moduleSuiviActif: async () => true }));
vi.mock('./suiviEntretienRepo', () => ({ lireSuiviEntretiens: async () => ({ aujourdhui: '2026-12-01', disponible: true, realisationDisponible: true, lignes: h.lignes }) }));
vi.mock('./mailEntretienRepo', () => ({ mailsEntretienDisponible: async () => true }));
const { passeRappelsEntretien } = await import('./rappelEntretienRepo');

const A_10H = new Date('2026-12-01T09:30:00Z'); // mardi, 10 h 30 à Paris
let enFile: ReturnType<typeof vi.fn>; let lancer: ReturnType<typeof vi.fn>;
const deps = (maintenant = A_10H) => ({ maintenant, enFile: enFile as never, lancer: lancer as never, signature: async () => '<p>_TEST signature</p>' });
beforeEach(() => {
  h.sql = []; h.traces = new Set(); h.passages = []; h.inter = null; h.mails = [];
  h.lignes = [ligne(7, 1, '_TEST Durand', [ech(1, '2027-01-10'), ech(2, '2027-01-14', 'ramonage')]), ligne(8, 2, '_TEST Martin', [ech(3, '2027-01-12')], []),
    ligne(9, 3, '_TEST Petit', [ech(4, '2026-11-20')])];
  enFile = vi.fn(async () => 1); lancer = vi.fn();
});

describe('🔴🔴 la passe', () => {
  it('hors de la fenêtre (8 h, 11 h, samedi) : rien, rien n’est écrit', async () => {
    for (const t of ['2026-12-01T07:30:00Z', '2026-12-01T10:00:00Z', '2026-12-05T09:30:00Z']) expect((await passeRappelsEntretien(deps(new Date(t)))).etat).toBe('hors_fenetre');
    expect(h.sql).toEqual([]);
  });
  it('interrupteur coupé (défaut : aucune ligne) : AUCUN envoi, aucune trace ; le passage est journalisé avec ce qui serait parti', async () => {
    const r = await passeRappelsEntretien(deps());
    expect(r).toEqual({ etat: 'interrupteur_coupe', jour: '2026-12-01', auraientPu: 1 });
    expect(enFile).not.toHaveBeenCalled();
    expect(h.traces.size).toBe(0);
    expect(h.passages).toEqual([{ jour: '2026-12-01', sorte: 'interrupteur_coupe', envoyes: 0 }]);
    h.inter = false;
    expect((await passeRappelsEntretien(deps())).etat).toBe('deja_passe'); // un passage par jour
  });
  it('activé : la TRACE est posée AVANT la mise en file ; un mail par ligne due ; le bien pour seule cible, la suite rattachée ; depuis la file de la Gestion', async () => {
    h.inter = true;
    let tracesALaMiseEnFile = -1;
    enFile = vi.fn(async () => { tracesALaMiseEnFile = h.traces.size; return 1; });
    const r = await passeRappelsEntretien(deps());
    expect(r).toEqual({ etat: 'passe', jour: '2026-12-01', envoyes: 1, ignores: 2, echecs: 0 });
    expect(tracesALaMiseEnFile).toBe(2); // les deux échéances du lot 7, tracées avant
    const [demande, auteur] = enFile.mock.calls[0] as [Record<string, unknown>, { libelle: string }];
    expect(demande).toMatchObject({ cleIdempotence: 'entretien-rappel-auto:7:1:2026-12-01', voie: 'nouveau', a: ['1@exemple.test'], cc: [], cci: [], interne: false, horsGestion: false,
      cibles: [{ sorte: 'lot', cle: 'W7', id: 7, libelle: '7 rue _TEST' }], rattachement: { position: 'suite', retires: [] } });
    expect(String(demande.objet)).toBe('Entretien à prévoir — Chaudière et Ramonage — 7 rue _TEST'); // 🔴 (lot G2) les deux entretiens du mail
    expect(String(demande.corpsHtml)).toContain('_TEST signature');
    expect(auteur.libelle).toBe('Rappel automatique des entretiens');
    expect(h.mails).toEqual([[7, 1, 'entretien-rappel-auto:7:1:2026-12-01', 'rappel']]); // la boîte annexe de la ligne (528, origine automatique) ; 🔴 (03/12/2026) le modèle réglé, « Rappel d'entretien » par défaut
    expect(lancer).toHaveBeenCalledTimes(1);
  });
  it('relancé le même jour : rien ne repart ; le lendemain non plus (les échéances sont tracées)', async () => {
    h.inter = true;
    await passeRappelsEntretien(deps());
    expect((await passeRappelsEntretien(deps())).etat).toBe('deja_passe');
    const r = await passeRappelsEntretien(deps(new Date('2026-12-02T09:30:00Z')));
    expect(r).toMatchObject({ etat: 'passe', envoyes: 0 });
    expect(enFile).toHaveBeenCalledTimes(1);
  });
  it('une mise en file en échec : journalisée (« echec »), jamais rejouée (la trace l’interdit), les autres partent', async () => {
    h.inter = true;
    h.lignes = [...h.lignes, ligne(11, 6, '_TEST Leroy', [ech(6, '2027-01-11')])];
    enFile = vi.fn(async (d: { cleIdempotence: string }) => { if (d.cleIdempotence.includes(':7:')) throw new Error('base indisponible'); return 2; });
    const r = await passeRappelsEntretien(deps());
    expect(r).toMatchObject({ etat: 'passe', envoyes: 1, echecs: 1 });
    expect(h.passages.map((p) => p.sorte)).toEqual(['passage', 'echec']);
  });
  it('la minuterie du serveur porte la passe (elle arrive avec la mise en production) ; l’interrupteur n’a AUCUNE ligne posée par la migration', () => {
    expect(readFileSync('app/lib/location/minuteriePrevisite.ts', 'utf8')).toContain("(await import('./rappelEntretienRepo')).passeRappelsEntretien()");
    const m = readFileSync('db/migrations/529_location_rappel_entretien_auto.sql', 'utf8');
    expect(m).not.toMatch(/INSERT INTO/);
    expect(m.replace(/\s+/g, ' ')).toContain('CREATE UNIQUE INDEX IF NOT EXISTS gestion_location_rappel_entretien_une_fois ON gestion_location_rappel_entretien (locataire_id, entretien_id, date_anniversaire)');
    for (const t of ['gestion_location_rappel_entretien_interrupteur', 'gestion_location_rappel_entretien', 'gestion_location_rappel_entretien_passage'])
      expect(m).toContain(`BEFORE UPDATE OR DELETE ON ${t}\n`);
  });
});

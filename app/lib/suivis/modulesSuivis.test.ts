import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 (Arno, 02/12/2026, 10h34) L'INTERRUPTEUR PAR MODULE : ACTIF par défaut ; INACTIF → AUCUN envoi automatique ni alerte, contrôlé au moment de chaque
 * envoi, MÊME si l'interrupteur des Paramètres est activé ; retour à ACTIF : les Paramètres sont ceux d'avant (jamais touchés) ; réservé aux administrateurs. ══
 */
const h = vi.hoisted(() => ({ lignesModule: [] as { module: string; actif: boolean }[], table: true, inserts: [] as unknown[][], inter: true as boolean | null, passages: [] as string[], panne: false }));
async function q(sql: string, p: unknown[] = []): Promise<{ rows: unknown[]; rowCount?: number }> {
  const s = sql.replace(/\s+/g, ' ').trim();
  if (s.startsWith('SELECT actif FROM gestion_suivi_module') && h.panne) throw new Error('base indisponible');
  if (s.startsWith('SELECT actif FROM gestion_suivi_module')) { const r = h.lignesModule.filter((x) => x.module === p[0]).at(-1); return { rows: r === undefined ? [] : [{ actif: r.actif }] }; }
  if (s.startsWith('INSERT INTO gestion_suivi_module')) { h.inserts.push(p); h.lignesModule.push({ module: String(p[0]), actif: Boolean(p[1]) }); return { rows: [] }; }
  if (s.includes('FROM gestion_suivi_passage WHERE suivi = $1 AND envoi = $2 AND jour = $3')) return { rows: [{ n: '0' }] };
  if (s.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [] };
  if (s.startsWith('SELECT actif FROM gestion_suivi_interrupteur')) return { rows: h.inter === null ? [] : [{ actif: h.inter }] };
  if (s.startsWith('SELECT personne AS p, extract(year')) return { rows: [] };
  if (s.startsWith('SELECT lot_id::text AS lot, personne AS p, echeance::text AS e FROM gestion_suivi_rappel') || s.startsWith('SELECT lot_id::text AS lot, personne AS p, echeance::text AS e, rang AS r FROM gestion_suivi_alerte')) return { rows: [] };
  if (s.startsWith('INSERT INTO gestion_suivi_passage')) { h.passages.push(s); return { rows: [] }; }
  throw new Error(`requête non prévue : ${s.slice(0, 100)}`);
}
// 🔴 (03/12/2026) les réglages des suivis (541) : aucune ligne en base → les valeurs d'avant ; le journal des envois sans écriture ici
vi.mock('./reglagesSuivisRepo', async () => { const { reglagesParDefaut } = await import('./reglagesSuivis');
  return { lireReglagesSuivi: async (c: Parameters<typeof reglagesParDefaut>[0]) => reglagesParDefaut(c), noterEnvoi: async () => true, noterArretJustificatif: async () => undefined,
    journalDesEnvois: async () => [], journalEnvoisDisponible: async () => false, reglagesDisponibles: async () => false }; });
// 🔴 (03/12/2026) la bibliothèque des modèles (542) : aucun modèle modifié ni ajouté — les textes du code
vi.mock('./modelesMailRepo', () => ({ lireBibliotheque: async (c: string) => ({ suivi: c, modeles: [] }), modelesDisponible: async () => false }));
vi.mock('../db/client', () => ({ query: (s: string, p?: unknown[]) => q(s, p), withTransaction: async (f: (x: typeof q) => unknown) => f(q) }));
vi.mock('../location/sondeLocation', () => ({ colonneExisteMemo: async (t: string) => (t === 'gestion_suivi_module' ? h.table : true) }));
vi.mock('./suiviAnnuelRepo', () => ({ suivisAnnuelsDisponibles: async () => true, lireSuiviAnnuel: async () => ({ aujourdhui: '2027-09-15', lignes: [], disponible: true }),
  lireMailsDuSuivi: () => async () => new Map(), noterAutresBiensDuMail: async () => undefined }));
const { moduleSuiviActif, poserModuleSuivi } = await import('./modulesSuivisRepo');
const { passeAlertesSuivi, passeMailQuinzeSeptembre, passeRappelsSuivi } = await import('./passagesSuivisRepo');
const { questionModule, texteConfirmationModule, BANDEAU_SUIVI_INACTIF, INFOBULLE_SUIVI_INACTIF, MODULES_SUIVI } = await import('./modulesSuivis');

beforeEach(() => { h.lignesModule = []; h.table = true; h.inserts = []; h.inter = true; h.passages = []; h.panne = false; });
const MARDI_10H = { maintenant: new Date('2027-09-14T08:00:00Z'), enFile: vi.fn(async () => 1) as never, lancer: vi.fn() as never, signature: async () => '' };
const LE_15_10H = { ...MARDI_10H, maintenant: new Date('2027-09-15T08:00:00Z') };

describe('🔴🔴 l’état d’un module', () => {
  it('ACTIF par défaut : aucune ligne, ou sans la 540 ; la dernière ligne fait foi', async () => {
    expect(await moduleSuiviActif('taxe_fonciere')).toBe(true);
    h.table = false; expect(await moduleSuiviActif('taxe_fonciere')).toBe(true); h.table = true;
    await poserModuleSuivi('taxe_fonciere', false, { id: 3, libelle: '_TEST Admin' });
    expect(await moduleSuiviActif('taxe_fonciere')).toBe(false);
    expect(await moduleSuiviActif('entretiens')).toBe(true);
    await poserModuleSuivi('taxe_fonciere', true, { id: 3, libelle: '_TEST Admin' });
    expect(await moduleSuiviActif('taxe_fonciere')).toBe(true);
    // journalisé : l'auteur de la session, une ligne par bascule (rien ne s'efface)
    expect(h.inserts).toEqual([['taxe_fonciere', false, 3, '_TEST Admin'], ['taxe_fonciere', true, 3, '_TEST Admin']]);
  });
  it('les cinq modules ; les textes d’Arno', () => {
    expect(MODULES_SUIVI).toEqual(['vingt_pourcent', 'entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere']);
    expect(questionModule('taxe_fonciere', false)).toBe('Désactiver le suivi « Taxe foncière » ?');
    expect(texteConfirmationModule(false)).toBe('Aucun envoi automatique ni alerte ne partira pour ce module ; les données sont conservées.');
    expect(BANDEAU_SUIVI_INACTIF).toBe('Suivi inactif — aucun envoi automatique');
    expect(INFOBULLE_SUIVI_INACTIF).toBe('Suivi inactif');
  });
});

describe('🔴🔴 INACTIF : aucun envoi automatique ni alerte, même l’interrupteur des Paramètres ACTIVÉ', () => {
  it('le mail du 15/09, les rappels, les alertes internes : « module_inactif », rien n’est écrit ; le module réactivé : ils reprennent', async () => {
    h.inter = true; // l'interrupteur des Paramètres est activé
    h.lignesModule = [{ module: 'taxe_fonciere', actif: false }, { module: 'assurance_pno', actif: false }];
    expect((await passeMailQuinzeSeptembre(LE_15_10H)).etat).toBe('module_inactif');
    expect((await passeRappelsSuivi('assurance_pno', MARDI_10H)).etat).toBe('module_inactif');
    expect((await passeAlertesSuivi('taxe_fonciere', MARDI_10H)).etat).toBe('module_inactif');
    expect(h.passages).toEqual([]);
    h.lignesModule.push({ module: 'taxe_fonciere', actif: true });
    expect((await passeMailQuinzeSeptembre(LE_15_10H)).etat).toBe('passe');
  });
  it('base illisible : dans le doute, RIEN ne part', async () => {
    h.panne = true;
    expect(await moduleSuiviActif('vingt_pourcent')).toBe(false);
    expect((await passeMailQuinzeSeptembre(LE_15_10H)).etat).toBe('module_inactif');
  });
  it('chaque passe automatique des cinq modules porte le contrôle (Entretiens, alerte date, 20 %) ; les Paramètres ne sont jamais modifiés par lui', () => {
    for (const [f, m] of [['app/lib/location/rappelEntretienRepo.ts', 'entretiens'], ['app/lib/location/alerteEntretienRepo.ts', 'entretiens'],
      ['app/lib/location/alerteDateEntretienRepo.ts', 'entretiens'], ['app/lib/location/alerteVingtRepo.ts', 'vingt_pourcent']] as const)
      expect(readFileSync(f, 'utf8'), f).toContain(`moduleSuiviActif('${m}')`);
    const repo = readFileSync('app/lib/suivis/modulesSuivisRepo.ts', 'utf8');
    expect(repo).not.toMatch(/gestion_suivi_interrupteur|gestion_location_rappel_entretien_interrupteur|gestion_location_alerte_entretien_interrupteur/);
    const m = readFileSync('db/migrations/540_suivis_interrupteur_module.sql', 'utf8');
    expect(m).not.toMatch(/INSERT INTO/);
    expect(m).toContain('BEFORE UPDATE OR DELETE ON gestion_suivi_module');
  });
});

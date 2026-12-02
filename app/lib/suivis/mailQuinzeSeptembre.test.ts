import { beforeEach, describe, expect, it, vi } from 'vitest';
import { jourDuMailQuinzeSeptembre, planMailQuinzeSeptembre } from './passagesSuivis';
import type { LigneEntretien } from '../location/suiviEntretien';

/**
 * ══ 🔴🔴 (Arno, 02/12/2026, 10h22 et 10h34) LE MAIL DU 15 SEPTEMBRE (taxe foncière) : « un mail automatique qui part de la boîte gestion le 15 septembre à
 * tous les propriétaires […] de tous les lots en gestion » ; « seul le premier mail est automatique, les suivants sont manuels ». ══
 */
type S = 'alerte' | 'depasse' | 'a_venir' | 'a_jour' | 'date_a_renseigner';
const ligne = (lotId: number, logement: string, proprios: { id: number; emails: string[] }[], statut: S = 'alerte', vacant = false): LigneEntretien => ({
  cle: `${lotId}-p${proprios[0]?.id ?? 0}`, lotId, lotCle: `W${lotId}`, logement, pour: 'proprietaire', colocataires: [], realisations: [],
  locataire: { locataireId: proprios[0]?.id ?? 0, occupationId: 0, nom: '_TEST', emails: [], entree: null, telephones: [] },
  proprietaires: proprios.map((p) => ({ id: p.id, nom: `_TEST P${p.id}`, emails: p.emails })),
  echeances: [{ entretienId: lotId, sorte: 'chaudiere', nom: null, dateAnniversaire: '2027-10-15', periodiciteMois: 12, issueDUneRealisation: statut === 'a_jour', statutImpose: statut }],
  ...(vacant ? { contacts: { locataires: [], proprietaires: [], vacant: true } as never } : {}),
});
const A = { id: 5, emails: ['a.jorel+tf5@sansvisavis.com'] };
const B = { id: 6, emails: ['a.jorel+tf6@sansvisavis.com'] };
const SANS = { id: 7, emails: [] };

describe('🔴🔴 le plan : un mail par propriétaire, tous ses biens non « À jour », le 15/09 seulement', () => {
  const lignes = [ligne(10, '1 rue _TEST A', [A]), ligne(11, '2 rue _TEST B', [A, B], 'a_venir', true), ligne(12, '3 rue _TEST C', [A], 'a_jour'),
    ligne(13, '4 rue _TEST D', [SANS], 'date_a_renseigner'), ligne(14, '5 rue _TEST E', [B], 'depasse')];
  it('le 15/09/2027 : A reçoit SES deux biens en attente (pas celui « À jour ») ; le copropriétaire B reçoit le sien, avec son autre bien', () => {
    const p = planMailQuinzeSeptembre(lignes, '2027-09-15', new Set());
    expect(p.mails.map((m) => [m.personne, m.a, m.lots.map((l) => l.lotId)])).toEqual([
      ['p5', ['a.jorel+tf5@sansvisavis.com'], [10, 11]], ['p6', ['a.jorel+tf6@sansvisavis.com'], [11, 14]]]);
    expect(p.mails[0].objet).toBe('Taxe foncière 2027 — vos biens en gestion');
    expect(p.mails[0].texte).toContain('— 1 rue _TEST A\n— 2 rue _TEST B (actuellement vacant)');
    expect(p.mails[0].texte).toContain('lorsque le bien est loué');
    expect(p.ignores).toEqual([{ cle: '13-p7', logement: '4 rue _TEST D', nom: '_TEST P7', motif: 'adresse e-mail manquante' }]);
  });
  it('un autre jour : rien (ni avant, ni après — aucun envoi rétroactif)', () => {
    for (const j of ['2027-09-14', '2027-09-16', '2027-10-01']) expect(planMailQuinzeSeptembre(lignes, j, new Set()).mails).toEqual([]);
  });
  it('week-end : le jour ouvré suivant (15/09/2029 un samedi → lundi 17/09)', () => {
    expect(jourDuMailQuinzeSeptembre(2029)).toBe('2029-09-17');
    expect(jourDuMailQuinzeSeptembre(2027)).toBe('2027-09-15');
    expect(planMailQuinzeSeptembre(lignes, '2029-09-15', new Set()).mails).toEqual([]);
    expect(planMailQuinzeSeptembre(lignes, '2029-09-17', new Set()).mails.length).toBe(2);
  });
  it('une trace « p{id}:{année} » : ce propriétaire ne reçoit rien de plus cette année', () => {
    expect(planMailQuinzeSeptembre(lignes, '2027-09-15', new Set(['p5:2027'])).mails.map((m) => m.personne)).toEqual(['p6']);
  });
});

// ── LA PASSE, SUR UNE BASE SIMULÉE ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const h = vi.hoisted(() => ({ lignes: [] as unknown[], inter: null as boolean | null, traces: [] as { lot: number; p: string; e: string }[], passages: [] as { jour: string; sorte: string }[],
  mails: [] as unknown[][], autres: [] as unknown[][] }));
async function q(sql: string, p: unknown[] = []): Promise<{ rows: unknown[]; rowCount?: number }> {
  const s = sql.replace(/\s+/g, ' ').trim();
  if (s.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [] };
  if (s.includes('FROM gestion_suivi_passage WHERE suivi = $1 AND envoi = $2 AND jour = $3')) return { rows: [{ n: String(h.passages.filter((x) => x.jour === p[2] && x.sorte !== 'echec').length) }] };
  if (s.startsWith('SELECT actif FROM gestion_suivi_interrupteur')) return { rows: h.inter === null ? [] : [{ actif: h.inter }] };
  if (s.startsWith('SELECT personne AS p, extract(year FROM echeance)')) return { rows: h.traces.filter((t) => t.e.endsWith('-09-15')).map((t) => ({ p: t.p, a: t.e.slice(0, 4) })) };
  if (s.startsWith('SELECT 1 FROM gestion_suivi_rappel')) return { rows: h.traces.filter((t) => t.p === p[1] && t.e === p[2]) };
  if (s.startsWith('INSERT INTO gestion_suivi_rappel')) { h.traces.push({ lot: Number(p[1]), p: String(p[2]), e: String(p[3]) }); return { rows: [{ id: '1' }] }; }
  if (s.startsWith('INSERT INTO gestion_suivi_mail')) { h.mails.push(p); return { rows: [] }; }
  if (s.startsWith('INSERT INTO gestion_suivi_passage')) { h.passages.push({ jour: String(p[1]), sorte: s.includes("'interrupteur_coupe'") ? 'interrupteur_coupe' : s.includes("'echec'") ? 'echec' : 'passage' }); return { rows: [] }; }
  throw new Error(`requête non prévue : ${s.slice(0, 120)}`);
}
vi.mock('../db/client', () => ({ query: (s: string, p?: unknown[]) => q(s, p), withTransaction: async (f: (x: typeof q) => unknown) => f(q) }));
vi.mock('./suiviAnnuelRepo', () => ({ suivisAnnuelsDisponibles: async () => true, lireSuiviAnnuel: async () => ({ aujourdhui: '2027-09-15', lignes: h.lignes, disponible: true }),
  lireMailsDuSuivi: () => async () => new Map(), noterAutresBiensDuMail: async (...a: unknown[]) => { h.autres.push(a.slice(0, 4)); } }));
const { passeMailQuinzeSeptembre, passeRappelsSuivi } = await import('./passagesSuivisRepo');

const LE_15_10H = new Date('2027-09-15T08:00:00Z'); // mercredi, 10 h à Paris
let enFile: ReturnType<typeof vi.fn>; let lancer: ReturnType<typeof vi.fn>;
const deps = (maintenant = LE_15_10H) => ({ maintenant, enFile: enFile as never, lancer: lancer as never, signature: async () => '<p>_TEST signature</p>' });
beforeEach(() => {
  h.lignes = [ligne(10, '1 rue _TEST A', [A]), ligne(11, '2 rue _TEST B', [A, B]), ligne(14, '5 rue _TEST E', [B], 'depasse')];
  h.inter = null; h.traces = []; h.passages = []; h.mails = []; h.autres = [];
  enFile = vi.fn(async () => 1); lancer = vi.fn();
});

describe('🔴🔴 la passe du 15 septembre', () => {
  it('interrupteur désactivé (défaut) : AUCUN mail, aucune trace ; le passage dit ce qui serait parti', async () => {
    expect(await passeMailQuinzeSeptembre(deps())).toEqual({ etat: 'interrupteur_coupe', jour: '2027-09-15', auraientPu: 2 });
    expect(enFile).not.toHaveBeenCalled();
    expect(h.traces).toEqual([]);
  });
  it('un autre jour, ou hors 9 h-11 h : rien n’est écrit', async () => {
    expect((await passeMailQuinzeSeptembre(deps(new Date('2027-09-16T08:00:00Z')))).etat).toBe('pas_le_jour');
    expect((await passeMailQuinzeSeptembre(deps(new Date('2027-09-15T10:30:00Z')))).etat).toBe('hors_fenetre');
    expect(h.passages).toEqual([]);
  });
  it('activé : une TRACE par propriétaire AVANT la mise en file ; un mail par propriétaire, tous ses biens pour cibles, la suite rattachée', async () => {
    h.inter = true;
    let tracesAvant = -1;
    enFile = vi.fn(async () => { if (tracesAvant < 0) tracesAvant = h.traces.length; return 1; });
    expect(await passeMailQuinzeSeptembre(deps())).toEqual({ etat: 'passe', jour: '2027-09-15', envoyes: 2, ignores: 0, echecs: 0 });
    expect(tracesAvant).toBe(2);
    expect(h.traces).toEqual([{ lot: 10, p: 'p5', e: '2027-09-15' }, { lot: 11, p: 'p6', e: '2027-09-15' }]);
    const [d5, auteur] = enFile.mock.calls[0] as [Record<string, unknown>, { libelle: string }];
    expect(d5).toMatchObject({ cleIdempotence: 'taxe_fonciere-15-septembre:p5:2027', a: ['a.jorel+tf5@sansvisavis.com'], cc: [], cci: [], interne: false,
      cibles: [{ sorte: 'lot', id: 10 }, { sorte: 'lot', id: 11 }], rattachement: { position: 'suite', retires: [] }, objet: 'Taxe foncière 2027 — vos biens en gestion' });
    expect(String(d5.corps)).toContain('— 1 rue _TEST A\n— 2 rue _TEST B');
    expect(auteur.libelle).toBe('Mail automatique du 15 septembre — Taxe foncière');
    expect(h.mails.map((m) => [m[0], m[1], m[2], m[4]])).toEqual([['taxe_fonciere', 10, 5, 'p_demande'], ['taxe_fonciere', 11, 6, 'p_demande']]);
    expect(h.autres).toEqual([['taxe_fonciere', 'taxe_fonciere-15-septembre:p5:2027', 10, [10, 11]], ['taxe_fonciere', 'taxe_fonciere-15-septembre:p6:2027', 11, [11, 14]]]);
  });
  it('rejoué : rien ne repart (« déjà passé ») ; une trace d’un propriétaire posée ailleurs l’écarte aussi — aucun doublon', async () => {
    h.inter = true;
    await passeMailQuinzeSeptembre(deps());
    expect((await passeMailQuinzeSeptembre(deps())).etat).toBe('deja_passe');
    expect(enFile).toHaveBeenCalledTimes(2);
    h.passages = []; enFile.mockClear();
    expect(await passeMailQuinzeSeptembre(deps())).toMatchObject({ etat: 'passe', envoyes: 0 });
    expect(enFile).not.toHaveBeenCalled();
  });
  it('AUCUNE relance automatique : le passage des rappels de la taxe foncière EST le mail du 15/09 (hors de ce jour : rien)', async () => {
    h.inter = true;
    for (const j of ['2027-09-30T08:00:00Z', '2027-10-20T08:00:00Z', '2027-11-03T09:00:00Z']) expect((await passeRappelsSuivi('taxe_fonciere', deps(new Date(j)))).etat).toBe('pas_le_jour');
    expect(enFile).not.toHaveBeenCalled();
  });
});

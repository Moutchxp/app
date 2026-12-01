import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 18h04, point 3) — L'ALERTE INTERNE « DATE D'ENTRETIEN À RENSEIGNER » ═════════════════════════════════════════════════════════
 * Base et mise en file SIMULÉES : rien n'est écrit en base réelle, rien n'est envoyé.
 */
type Trace = { entretien: number };
const h = vi.hoisted(() => ({ sansDate: [] as { id: string; sorte: string; nom: string | null }[], traces: [] as Trace[], inter: [] as { actif: boolean }[],
  journal: [] as unknown[], base: 'svav', auteurMail: 'jb.pons@sansvisavis.com' as string | null, schema: true }));
const executer = async (s: string, v: unknown[] = []) => {
  const t = s.replace(/\s+/g, ' ');
  if (t.includes('FROM gestion_lot_entretien e JOIN gestion_annuaire_lot lo')) return { rows: h.sansDate };
  if (t.includes('FROM gestion_location_alerte_date_entretien_interrupteur')) return { rows: [...h.inter].reverse().map((x) => ({ ...x, le: '01/12/2026 18:00', par: 'a' })) };
  if (t.startsWith('SELECT current_database()')) return { rows: [{ b: h.base }] };
  if (t.includes('FROM admin_utilisateur')) return { rows: h.auteurMail === null ? [] : [{ e: h.auteurMail }] };
  if (t.includes('pg_advisory_xact_lock')) return { rows: [] };
  if (t.startsWith('INSERT INTO gestion_location_alerte_date_entretien (')) {
    if (h.traces.some((x) => x.entretien === v[1])) return { rows: [] };
    h.traces.push({ entretien: v[1] as number }); return { rows: [{ id: String(h.traces.length) }] };
  }
  if (t.startsWith('INSERT INTO gestion_journal')) { h.journal.push(v); return { rows: [] }; }
  if (t.includes('AS logement, wippimmo_id::text AS cle FROM gestion_annuaire_lot')) return { rows: [{ logement: '1 rue _TEST Entretiens, 92300 LEVALLOIS-PERRET', cle: 'W1' }] };
  if (t.includes('FROM gestion_annuaire_proprietaire p ON') || t.includes('JOIN gestion_annuaire_proprietaire p ON p.id = x.pid ORDER BY')) return { rows: [{ pid: '40', nom: '_TEST Propriétaire' }] };
  if (t.includes('FROM gestion_annuaire_occupation o JOIN gestion_annuaire_locataire t')) return { rows: [{ loc: '593', nom: '_TEST CAS 01' }] };
  return { rows: [] };
};
vi.mock('../db/client', () => ({ query: (s: string, v?: unknown[]) => executer(s, v), withTransaction: async (f: (q: typeof executer) => unknown) => f(executer) }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async (t: string) => (t === 'gestion_location_alerte_date_entretien' ? h.schema : true) }));
vi.mock('./suiviEntretienRepo', () => ({ sqlEnGestion: async () => "lo.statut_bien = 'en_gestion'" }));
vi.mock('../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));
vi.mock('../gestion/adresseApplication', () => ({ adresseApplication: () => ({ base: 'https://app.exemple.test' }) }));
const R = await import('./alerteDateEntretienRepo');
const P = await import('./alerteDateEntretien');
const AUTEUR = { id: 3, libelle: 'jb.pons@sansvisavis.com' };
let file: { a: string[]; objet: string; interne: boolean; cle: string }[];
const deps = () => ({ env: { DATABASE_URL: 'postgres://x/svav' }, enFile: (async (m: { a: string[]; objet: string; interne: boolean; cleIdempotence: string }) => { file.push({ a: m.a, objet: m.objet, interne: m.interne, cle: m.cleIdempotence }); return 1; }) as never, lancer: () => undefined, maintenant: new Date('2026-12-01T17:10:00Z') });
beforeEach(() => { h.sansDate = [{ id: '3', sorte: 'chaudiere', nom: null }]; h.traces = []; h.inter = []; h.journal = []; h.base = 'svav'; h.auteurMail = 'jb.pons@sansvisavis.com'; h.schema = true; file = []; });

describe('🔴🔴 un mail par destinataire, dédoublonné ; en recette : a.jorel seul', () => {
  it('l’utilisateur qui a validé ET la Gestion ; la même adresse : un seul ; recette : a.jorel@sansvisavis.com, un seul', () => {
    expect(P.destinatairesAlerteDate({ auteur: 'jb.pons@sansvisavis.com', gestion: 'gestion@criterimmo.fr', recette: false, adresseRecette: 'a.jorel@sansvisavis.com' })).toEqual(['jb.pons@sansvisavis.com', 'gestion@criterimmo.fr']);
    expect(P.destinatairesAlerteDate({ auteur: 'Gestion@criterimmo.fr', gestion: 'gestion@criterimmo.fr', recette: false, adresseRecette: 'x' })).toEqual(['Gestion@criterimmo.fr']);
    expect(P.destinatairesAlerteDate({ auteur: null, gestion: 'gestion@criterimmo.fr', recette: false, adresseRecette: 'x' })).toEqual(['gestion@criterimmo.fr']);
    expect(P.destinatairesAlerteDate({ auteur: 'jb.pons@sansvisavis.com', gestion: 'gestion@criterimmo.fr', recette: true, adresseRecette: 'a.jorel@sansvisavis.com' })).toEqual(['a.jorel@sansvisavis.com']);
  });
  it('le passage : deux mails INTERNES de la boîte Gestion (un par destinataire), la trace AVANT, une ligne « alerte interne » au journal du bien', async () => {
    const r = await R.signalerDateARenseigner(548, AUTEUR as never, 'entretien_oui', deps());
    expect(r).toMatchObject({ etat: 'envoye', a: ['jb.pons@sansvisavis.com', 'gestion@criterimmo.fr'], objet: 'Date d’entretien à renseigner — Chaudière — 1 rue _TEST Entretiens, 92300 LEVALLOIS-PERRET' });
    expect(file.map((f) => [f.a, f.interne])).toEqual([[['jb.pons@sansvisavis.com'], true], [['gestion@criterimmo.fr'], true]]);
    expect(h.traces).toEqual([{ entretien: 3 }]);
    expect(String((h.journal[0] as unknown[])[1])).toBe('alerte interne : date d’entretien à renseigner (Chaudière) — à jb.pons@sansvisavis.com, gestion@criterimmo.fr');
  });
  it('en RECETTE (base svav_recette) : UN mail à a.jorel@sansvisavis.com, « [RECETTE] » en tête', async () => {
    h.base = 'svav_recette';
    const r = await R.signalerDateARenseigner(548, AUTEUR as never, 'entretien_oui', deps());
    expect(file.map((f) => [f.a, f.objet])).toEqual([[['a.jorel@sansvisavis.com'], '[RECETTE] Date d’entretien à renseigner — Chaudière — 1 rue _TEST Entretiens, 92300 LEVALLOIS-PERRET']]);
    expect(r.etat).toBe('envoye');
  });
});

describe('🔴🔴 une seule fois ; rien de rétroactif ; interrupteur ; sans date seulement', () => {
  it('rejouer n’envoie rien de plus (une trace par entretien)', async () => {
    await R.signalerDateARenseigner(548, AUTEUR as never, 'entretien_oui', deps());
    expect(await R.signalerDateARenseigner(548, AUTEUR as never, 'mise_en_gestion', deps())).toEqual({ etat: 'deja_signale' });
    expect(file).toHaveLength(2);
  });
  it('interrupteur coupé : rien, aucune trace ; ACTIVÉ par défaut (aucune ligne)', async () => {
    expect((await R.lireInterrupteurDate()).actif).toBe(true);
    h.inter = [{ actif: false }];
    expect(await R.signalerDateARenseigner(548, AUTEUR as never, 'entretien_oui', deps())).toEqual({ etat: 'interrupteur_coupe' });
    expect([file, h.traces]).toEqual([[], []]);
  });
  it('aucun entretien sans date (ou hors gestion, ou « Non ») : rien ; sans la 535 : rien', async () => {
    h.sansDate = [];
    expect(await R.signalerDateARenseigner(548, AUTEUR as never, 'entretien_oui', deps())).toEqual({ etat: 'rien_a_signaler' });
    h.sansDate = [{ id: '3', sorte: 'chaudiere', nom: null }]; h.schema = false;
    expect(await R.signalerDateARenseigner(548, AUTEUR as never, 'entretien_oui', deps())).toEqual({ etat: 'sans_schema' });
    expect(file).toEqual([]);
  });
  it('rien de rétroactif : deux seuls appelants (le passage à Oui, la mise en gestion), aucun balayage ; la migration ne pose aucune trace', () => {
    const appels: string[] = [];
    const lire = (d: string) => { for (const f of readdirSync(d, { withFileTypes: true })) {
      const p = `${d}/${f.name}`;
      if (f.isDirectory()) lire(p); else if (/\.tsx?$/.test(f.name) && !/\.(test|itest)\.tsx?$/.test(f.name) && p !== 'app/lib/location/alerteDateEntretienRepo.ts' && readFileSync(p, 'utf8').includes('signalerDateARenseigner')) appels.push(p);
    } };
    lire('app'); lire('scripts');
    expect(appels.sort()).toEqual(['app/lib/gestion/statutBienSuites.ts', 'app/lib/location/entretienAnnexeRepo.ts']);
    expect(readFileSync('app/lib/location/entretienAnnexeRepo.ts', 'utf8')).toContain("if (changes.avant !== true && v.aPrevoir === true) await (await import('./alerteDateEntretienRepo')).signalerDateARenseigner(lotId, auteur, 'entretien_oui');");
    expect(readFileSync('app/lib/gestion/statutBienSuites.ts', 'utf8')).toContain("if (apres === 'en_gestion' && avant !== 'en_gestion') {");
    expect(readFileSync('db/migrations/535_location_alerte_date_entretien.sql', 'utf8')).not.toMatch(/INSERT INTO|UPDATE gestion|DELETE FROM/);
  });
});

describe('🔴🔴 le mail', () => {
  it('le bien, le propriétaire, le locataire, les entretiens sans date, l’auteur et la date ; le bouton : le lien F2 sur « Demande au propriétaire » ; le modèle rappelé', () => {
    const m = P.mailAlerteDate({ lotId: 548, logement: '1 rue _TEST', cleLigne: '548-593', entretiens: ['Chaudière', 'Ramonage'], proprietaires: ['_TEST Propriétaire'],
      locataires: ['_TEST CAS 01'], auteur: 'jb.pons@sansvisavis.com', valideLe: '01/12/2026 à 18:10', declencheur: 'entretien_oui' }, { base: 'http://localhost:3000', recette: true });
    expect(m.objet).toBe('[RECETTE] Date d’entretien à renseigner — Chaudière et Ramonage — 1 rue _TEST');
    for (const x of ['— Chaudière\n— Ramonage', 'Propriétaire : _TEST Propriétaire', 'Locataire : _TEST CAS 01', 'Validé par : jb.pons@sansvisavis.com, le 01/12/2026 à 18:10',
      'Le modèle « Demande au propriétaire — date du dernier entretien » est prêt', 'http://localhost:3000/admin/gestion?ecran=entretiens&entretienMail=548-593&entretienModele=p_demande'])
      expect(m.texte).toContain(x);
    expect(m.html).toContain('>Ouvrir la ligne dans Entretiens</a>');
    const vacant = P.mailAlerteDate({ lotId: 563, logement: '16 rue _TEST', cleLigne: '563-p0', entretiens: ['Chaudière'], proprietaires: [], locataires: [], auteur: 'a', valideLe: 'x', declencheur: 'mise_en_gestion' }, { base: 'b', recette: false });
    expect(vacant.texte).toContain('Propriétaire : propriétaire à renseigner');
    expect(vacant.texte).not.toContain('Locataire :');
    expect(vacant.texte).toContain('vient d’être mis en gestion');
  });
});

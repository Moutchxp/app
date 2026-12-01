import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 14h07) — SUIVI DES ENTRETIENS, LOT F2 : le lien profond, la relance pré-remplie par rang, « Noter un appel » ══════════════════
 * Le modèle selon le rang (1 : « Entretien dépassé — urgence » ; 2 : « 2e relance » ; 3 et plus : « Relance n°… »), aucun article de loi ; le lien sans
 * session → connexion puis retour exact, sans secret ; « Noter un appel » : contrôles avant toute écriture, journal du bien, auteur de la session.
 * Base simulée : rien n'est écrit ni envoyé.
 */
vi.mock('../admin/etatSession', async () => {
  const vrai = await vi.importActual<typeof import('../admin/etatSession')>('../admin/etatSession');
  return { ...vrai, lireEtatCompte: vi.fn(async () => null) };
});
const h = vi.hoisted(() => ({ ecrits: [] as { sql: string; p: unknown[] }[], enPlace: new Map<number, string[]>([[1, ['a@exemple.test']]]), futur: false }));
async function q(sql: string, p: unknown[] = []): Promise<{ rows: unknown[] }> {
  const s = sql.replace(/\s+/g, ' ').trim();
  if (s.includes('AS futur')) return { rows: [{ futur: h.futur }] };
  if (s.includes('FROM gestion_annuaire_occupation o')) return { rows: [...h.enPlace].flatMap(([loc, ad]) => ad.map((a) => ({ loc: String(loc), adresse: a }))) };
  if (s.startsWith('SELECT coalesce(nullif(btrim(concat_ws')) return { rows: [{ nom: '_TEST CAS 15' }] };
  if (s.startsWith('INSERT')) { h.ecrits.push({ sql: s, p }); return { rows: [] }; }
  throw new Error(`requête non prévue : ${s.slice(0, 100)}`);
}
vi.mock('../db/client', () => ({ query: (s: string, p?: unknown[]) => q(s, p), withTransaction: async (f: (x: typeof q) => unknown) => f(q) }));
vi.mock('../gestion/coordonneeVivante', () => ({ conditionCoordonneeVivante: async () => '' }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));

const { modeleDuRang, texteModeleEntretien, MODELES_ENTRETIEN, marqueEntretien } = await import('./mailEntretien');
const { noterAppelEntretien } = await import('./mailEntretienRepo');
const { lienInitial } = await import('../../(admin)/admin/(protected)/location/Entretiens');
const { rangDeLaLigne, modeleConseille, brouillonDuModeleEntretien } = await import('../../(admin)/admin/(protected)/location/MailEntretien');
const { proxy } = await import('../../../proxy');
process.env.ADMIN_SESSION_SECRET = 'secret-de-test-suffisamment-long-pour-hs256-0123456789';

const ech = (id: number, d: string | null) => ({ entretienId: id, sorte: 'chaudiere' as const, nom: null, dateAnniversaire: d, periodiciteMois: 12, issueDUneRealisation: false });
const LOG = '5 rue _TEST, 92300 LEVALLOIS-PERRET';
const J = '2026-12-01';
beforeEach(() => { h.ecrits = []; h.futur = false; h.enPlace = new Map([[1, ['a@exemple.test']]]); });

describe('🔴🔴 le modèle selon le rang', () => {
  it('rang 1 → « Entretien dépassé — urgence » ; 2 → « 2e relance » ; 3 et plus → « Relance n°… »', () => {
    expect([1, 2, 3, 7].map((r) => modeleDuRang(r))).toEqual(['depasse', 'depasse_2', 'depasse_n', 'depasse_n']);
    expect(MODELES_ENTRETIEN.map((m) => m.libelle)).toEqual(['Rappel d’entretien', 'Relance — entretien à prévoir', 'Entretien dépassé — urgence',
      '2e relance — entretien dépassé', 'Relance n°… — entretien toujours non justifié', 'Suite à appel — échange', 'Suite à appel — message laissé']);
    expect(marqueEntretien({ lotId: 5, locataireId: 1, modele: 'depasse_2' })?.modele).toBe('depasse_2');
  });
  it('2e relance : plus ferme, le retard en jours, l’impératif de la preuve pour que les relances cessent ; aucun article de loi', () => {
    const t = texteModeleEntretien('depasse_2', { logement: LOG, echeances: [ech(1, '2026-11-15')], aujourdhui: J });
    expect(t.objet).toBe(`2e RELANCE — entretien dépassé de 16 jours — Chaudière — ${LOG}`);
    expect(t.texte).toContain('Le délai d’entretien est désormais dépassé de 16 jours. Nous vous demandons impérativement');
    expect(t.texte).toContain('Nos relances ne cesseront qu’à réception de cette preuve.');
    expect(t.texte).not.toMatch(/article|décret|loi n|code civil/i);
  });
  it('rang 3 et plus : « Relance n°{rang} — entretien toujours non justifié »', () => {
    const t = texteModeleEntretien('depasse_n', { logement: LOG, echeances: [ech(1, '2026-10-29')], aujourdhui: J, rang: 4 });
    expect(t.objet).toBe(`Relance n°4 — entretien toujours non justifié — Chaudière — ${LOG}`);
    expect(t.texte).toContain('Le délai est dépassé de 33 jours.');
    expect(t.texte).toContain('nous continuerons à vous relancer, par mail et par téléphone');
    expect(t.texte).not.toMatch(/article|décret|loi n|code civil/i);
  });
  it('la ligne : son rang, le modèle conseillé ; le brouillon : au SEUL locataire de la ligne, le texte du rang', () => {
    const l = { cle: '5-1', lotId: 5, lotCle: 'W5', logement: LOG, colocataires: ['_TEST B'], realisations: [], echeances: [ech(1, '2026-11-15')],
      locataire: { locataireId: 1, occupationId: 1, nom: '_TEST A', emails: ['a@exemple.test'], entree: null } };
    expect(rangDeLaLigne(l, J)).toBe(2); // 15/11 dimanche : rang 1 lundi 16/11, rang 2 mardi 01/12
    expect(modeleConseille(l, J)).toBe('depasse_2');
    const b = brouillonDuModeleEntretien({ id: null, a: [], cc: [], cci: [], objet: '', corps: '', appel: { formule: 'Bonjour', civilites: {} } } as never, l, 'depasse_2', J, {});
    expect(b.a).toEqual(['a@exemple.test']);
    expect(b.objet).toBe(`2e RELANCE — entretien dépassé de 16 jours — Chaudière — ${LOG}`);
    expect(b.entretien).toEqual({ lotId: 5, locataireId: 1, modele: 'depasse_2' });
  });
});

describe('🔴🔴 le lien profond', () => {
  it('lu strictement : la ligne et le rang ; rien d’autre', () => {
    expect(lienInitial('?ecran=entretiens&entretienMail=7-2&entretienRang=3')).toEqual({ cle: '7-2', rang: 3 });
    expect(lienInitial('?entretienMail=7-2')).toEqual({ cle: '7-2', rang: null });
    expect(lienInitial('?entretienMail=abc&entretienRang=2')).toBeNull();
    expect(lienInitial('?entretienMail=7-2&entretienRang=-1')).toEqual({ cle: '7-2', rang: null });
  });
  it('SANS session : la page de connexion, puis retour EXACT sur ce lien ; rien d’ouvert', async () => {
    const lien = '/admin/gestion?ecran=entretiens&entretienMail=7-2&entretienRang=2';
    const res = await proxy(new NextRequest(new URL(`http://local${lien}`)));
    expect(res.status).toBe(307);
    const l = new URL(res.headers.get('location')!);
    expect(l.pathname).toBe('/admin/login');
    expect(l.searchParams.get('retour')).toBe(lien);
    // et les lectures de l'écran restent fermées sans session
    expect((await proxy(new NextRequest(new URL('http://local/api/admin/gestion/preavis?suiviEntretiens=1')))).status).toBe(401);
  });
  it('AVEC session : l’écran Entretiens de la Gestion lit la ligne et le rang (la ligne dépliée, la boîte ouverte sur le modèle du rang)', () => {
    const e = readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8');
    expect(e).toContain('rangInitial={mailInitial === l.cle ? lien?.rang ?? null : null}');
    const m = readFileSync('app/(admin)/admin/(protected)/location/MailEntretien.tsx', 'utf8');
    expect(m).toContain('modeleInitial={reponse === null ? modeleDuLien?.cle ?? null : null}');
  });
});

describe('🔴🔴 « Noter un appel »', () => {
  const ok = { lotId: 5, locataireId: 1, appeleLe: '2026-12-01T10:15', resultat: 'messagerie', commentaire: ' laissé un message ' };
  const A = { id: 3, libelle: 'jb.pons@sansvisavis.com' };
  it('enregistré : l’appel (heure de Paris) et sa ligne au journal du bien, avec l’auteur de la session', async () => {
    expect(await noterAppelEntretien(ok, A, new Date('2026-12-01T10:00:00Z'))).toEqual({ etat: 'ok' });
    expect(h.ecrits[0].sql).toContain("INSERT INTO gestion_location_appel_entretien");
    expect(h.ecrits[0].sql).toContain("$3::timestamp AT TIME ZONE 'Europe/Paris'");
    expect(h.ecrits[0].p).toEqual([5, 1, '2026-12-01T10:15', 'messagerie', 'laissé un message', 3, 'jb.pons@sansvisavis.com']);
    expect(h.ecrits[1].p).toEqual([5, 'appel au locataire _TEST CAS 15 le 01/12/2026 à 10:15 (entretien) : a laissé un message — laissé un message', 3, 'jb.pons@sansvisavis.com']);
  });
  it('🔴 (Arno, 01/12/2026, 14h59) « Messagerie » devient « A laissé un message » : seul le libellé change, la donnée enregistrée reste « messagerie »', async () => {
    const { LIBELLES_RESULTAT_APPEL } = await import('./mailEntretien');
    expect(LIBELLES_RESULTAT_APPEL).toEqual({ joint: 'Joint', messagerie: 'A laissé un message', injoignable: 'Injoignable', promet_facture: 'Promet d’envoyer la facture' });
    expect(await noterAppelEntretien(ok, A, new Date('2026-12-01T10:00:00Z'))).toEqual({ etat: 'ok' });
    expect(h.ecrits[0].p[3]).toBe('messagerie');
    expect(readFileSync('db/migrations/531_location_appel_entretien.sql', 'utf8')).toContain("resultat IN ('joint', 'messagerie', 'injoignable', 'promet_facture')");
    const { LIBELLES_RESULTAT } = await import('./alerteEntretienRepo');
    expect(LIBELLES_RESULTAT).toBe(LIBELLES_RESULTAT_APPEL); // le mail d'alerte dit la même chose que l'écran
  });
  it('les refus, AVANT toute écriture : sans date, sans résultat, résultat inconnu, futur, locataire plus en place', async () => {
    expect((await noterAppelEntretien({ ...ok, appeleLe: '' }, A)).etat).toBe('refus');
    expect((await noterAppelEntretien({ ...ok, resultat: '' }, A)).etat).toBe('refus');
    expect((await noterAppelEntretien({ ...ok, resultat: 'autre' }, A)).etat).toBe('refus');
    h.futur = true;
    expect(await noterAppelEntretien(ok, A)).toEqual({ etat: 'refus', motif: 'La date de l’appel ne peut pas être dans le futur.' });
    h.futur = false;
    expect((await noterAppelEntretien({ ...ok, locataireId: 9 }, A)).etat).toBe('refus');
    expect(h.ecrits).toEqual([]);
  });
  it('la migration 531 : ajout seul ; les deux nouveaux modèles admis ; aucune ligne touchée', () => {
    const m = readFileSync('db/migrations/531_location_appel_entretien.sql', 'utf8');
    expect(m).toContain('BEFORE UPDATE OR DELETE ON gestion_location_appel_entretien');
    expect(m).toContain("modele IN ('rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n')");
    expect(m).not.toMatch(/\bUPDATE gestion|\bDELETE FROM|\bINSERT INTO/);
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 20h23, point 2) — « JUSTIFICATIF REÇU » : PRÉVENIR (FACULTATIF) ════════════════════════════════════════════════════════════════
 * Base et mise en file SIMULÉES : rien n'est écrit en base réelle, rien n'est envoyé.
 */
const h = vi.hoisted(() => ({ occupations: 1, inserts: [] as unknown[][], liens: [] as unknown[] }));
vi.mock('../db/client', () => ({ query: async (s: string, v: unknown[] = []) => {
  const t = s.replace(/\s+/g, ' ');
  if (t.includes('SELECT count(*)::text AS n FROM gestion_annuaire_occupation')) return { rows: [{ n: String(h.occupations) }] };
  if (t.includes('AS pid, nullif(btrim(coalesce(c.valeur_brute, c.valeur))')) return { rows: [{ pid: '40', adresse: 'a.jorel+proprio@sansvisavis.com' }, { pid: '41', adresse: 'a.jorel+indiv@sansvisavis.com' }] };
  if (t.includes('AS loc') && t.includes('gestion_annuaire_occupation')) return { rows: [{ loc: '3', adresse: 'a.jorel+loc@sansvisavis.com' }] };
  if (t.includes('FROM gestion_annuaire_lot lo WHERE lo.id = $1')) return { rows: [{ id: '548', cle: 'W548', libelle: '1 rue _TEST' }] };
  if (t.startsWith('INSERT INTO gestion_brouillon_piece')) { h.inserts.push(v); return { rows: [] }; }
  return { rows: [] };
}, withTransaction: async () => undefined }));
vi.mock('../gestion/coordonneeVivante', () => ({ conditionCoordonneeVivante: async () => '' }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
vi.mock('./mailEntretienRepo', async (orig) => ({ ...(await orig() as object),
  adressesDesLocatairesDuBien: async () => new Map([[3, ['a.jorel+loc@sansvisavis.com']]]),
  noterMailEntretien: async (o: unknown) => { h.liens.push(o); } }));
const P = await import('./prevenirJustificatifRepo');
const M = await import('./mailEntretien');
const AUTEUR = { id: 1, libelle: 'a.jorel@sansvisavis.com' };
const ADR = '1 rue _TEST Entretiens, 92300 LEVALLOIS-PERRET';
let file: { a: string[]; objet: string; brouillonId: number | null }[];
const deps = () => ({ signature: async () => '', lancer: () => undefined, brouillon: async () => 77,
  enFile: (async (m: { a: string[]; objet: string; brouillonId: number | null }) => { file.push({ a: m.a, objet: m.objet, brouillonId: m.brouillonId }); return 1; }) as never });
beforeEach(() => { h.occupations = 1; h.inserts = []; h.liens = []; file = []; });
const realises = [{ sorte: 'chaudiere' as const, nom: null, dateRealisation: '2026-11-28' }, { sorte: 'ramonage' as const, nom: null, dateRealisation: '2026-11-28' }];

describe('🔴🔴 les textes EXACTS', () => {
  it('« Remerciement — justificatif reçu » (locataire)', () => {
    const t = M.texteRemerciementLocataire({ logement: ADR, realises, prochaine: '2027-11-28' });
    expect(t.objet).toBe(`Entretien de votre logement — Chaudière et Ramonage — justificatif bien reçu, ${ADR}`);
    expect(t.texte).toBe(['Nous vous remercions pour l’envoi du justificatif de l’entretien suivant, que nous avons bien reçu :',
      '— Chaudière (entretien réalisé le 28/11/2026)\n— Ramonage (entretien réalisé le 28/11/2026)',
      'Votre dossier est désormais à jour sur ce point. Nous reviendrons vers vous à l’approche de la prochaine échéance, prévue avant le 28/11/2027.',
      'Nous restons à votre disposition pour tout complément d’information.'].join('\n\n'));
  });
  it('« Information — entretien réalisé » (propriétaire) ; bien vacant : « jusqu’à l’entrée du prochain locataire »', () => {
    const t = M.texteInformationProprietaire({ logement: ADR, realises: realises.slice(0, 1), prochaine: '2027-11-28', vacant: false });
    expect(t.objet).toBe(`Entretien de votre bien — Chaudière — entretien réalisé, ${ADR}`);
    expect(t.texte).toBe([`Nous vous informons que l’entretien suivant de votre bien situé ${ADR} a bien été réalisé, et que nous avons reçu le justificatif correspondant :`,
      '— Chaudière (entretien réalisé le 28/11/2026)',
      'Ce justificatif est conservé dans le dossier de votre bien. Le prochain entretien est prévu avant le 28/11/2027 : nous en assurerons le suivi auprès de votre locataire.',
      'Nous restons à votre disposition pour tout complément d’information.'].join('\n\n'));
    expect(M.texteInformationProprietaire({ logement: ADR, realises, prochaine: '2027-11-28', vacant: true }).texte)
      .toContain('nous en assurerons le suivi jusqu’à l’entrée du prochain locataire.');
  });
});

describe('🔴🔴 les mails : rien d’office, un par adresse cochée, après la réussite', () => {
  const loc = { adresses: ['a.jorel+loc@sansvisavis.com'], objet: 'Objet L', texte: 'Bonjour,\n\nMerci.' };
  const pro = { adresses: ['a.jorel+proprio@sansvisavis.com', 'a.jorel+indiv@sansvisavis.com'], objet: 'Objet P', texte: 'Bonjour,\n\nInfo.', joindre: false };
  it('rien de coché : aucun mail ; la demande absente aussi', async () => {
    expect(P.lirePrevenir(undefined)).toEqual({ locataire: null, proprietaire: null });
    expect(P.lirePrevenir({})).toEqual({ locataire: null, proprietaire: null });
    expect(await P.envoyerPrevenir(548, { locataireId: 3 }, { locataire: null, proprietaire: null }, null, AUTEUR as never, deps())).toEqual({ envoyes: 0, echecs: 0 });
    expect(file).toEqual([]);
  });
  it('un mail par adresse cochée, chacun lié à la LIGNE ; sans « Joindre » : aucun brouillon, aucune pièce', async () => {
    const p = P.lirePrevenir(JSON.stringify({ locataire: loc, proprietaire: pro })) as never;
    expect(await P.envoyerPrevenir(548, { locataireId: 3 }, p, { pieceId: 9, nom: 'facture.pdf', typeMime: 'application/pdf', taille: 10 }, AUTEUR as never, deps())).toEqual({ envoyes: 3, echecs: 0 });
    expect(file.map((f) => [f.a, f.brouillonId])).toEqual([[['a.jorel+loc@sansvisavis.com'], null], [['a.jorel+proprio@sansvisavis.com'], null], [['a.jorel+indiv@sansvisavis.com'], null]]);
    expect(h.liens).toHaveLength(3);
    expect(h.liens.every((l) => (l as { locataireId?: number }).locataireId === 3)).toBe(true);
    expect(h.inserts).toEqual([]);
  });
  it('« Joindre le justificatif » coché : la pièce part avec le mail au propriétaire seulement (un brouillon qui la porte)', async () => {
    const p = P.lirePrevenir({ locataire: loc, proprietaire: { ...pro, adresses: ['a.jorel+proprio@sansvisavis.com'], joindre: true } }) as never;
    await P.envoyerPrevenir(548, { locataireId: 3 }, p, { pieceId: 9, nom: 'facture.pdf', typeMime: 'application/pdf', taille: 10 }, AUTEUR as never, deps());
    expect(file.map((f) => [f.a, f.brouillonId])).toEqual([[['a.jorel+loc@sansvisavis.com'], null], [['a.jorel+proprio@sansvisavis.com'], 77]]);
    expect(h.inserts).toEqual([[77, 'facture.pdf', 'application/pdf', 10, 9]]);
  });
  it('AVANT toute écriture : une adresse qui n’est pas celle du locataire de la ligne ou d’un propriétaire du bien est refusée ; bien vacant : pas de remerciement', async () => {
    expect(await P.refusPrevenir(548, { locataireId: 3 }, { locataire: { ...loc, adresses: ['pirate@exemple.test'] }, proprietaire: null })).toMatch(/n’est pas celle du locataire/);
    expect(await P.refusPrevenir(548, { locataireId: 3 }, { locataire: null, proprietaire: { ...pro, adresses: ['pirate@exemple.test'] } })).toMatch(/n’est pas celle d’un propriétaire/);
    expect(await P.refusPrevenir(548, { locataireId: 3 }, { locataire: loc, proprietaire: pro })).toBeNull();
    h.occupations = 0;
    expect(await P.refusPrevenir(548, { proprietaireId: 40 }, { locataire: loc, proprietaire: null })).toMatch(/Bien vacant/);
    expect(P.ligneDeLaCle('548-p40', 548)).toEqual({ proprietaireId: 40 });
    expect(P.ligneDeLaCle('549-3', 548)).toBeNull();
  });
  it('la route : lu et refusé AVANT l’enregistrement ; les mails APRÈS sa réussite seulement ; le Drive, en recette, est bloqué en écriture', () => {
    const r = readFileSync('app/(admin)/api/admin/location/entretiens/route.ts', 'utf8');
    const i = r.lastIndexOf('const refusP = await refusPrevenir(lot, ligneP, prev);');
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(r.lastIndexOf('const r = await enregistrerFactureRecue(lot, { dateRealisation: corps.dateRealisation'));
    expect(r).toContain("const mails = r.etat === 'ok' && ligneP !== null ? await envoyerPrevenir(lot, ligneP, prev, piece !== null ? await justificatifPiece(piece) : null, auteur) : undefined;");
    expect(readFileSync('app/lib/recette/interception.ts', 'utf8')).toContain('RECETTE — écriture dans le Drive non effectuée');
  });
});

import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 LE RÉCAPITULATIF D'UNE RÉPONSE DU PROPRIÉTAIRE À LA BOÎTE GÉNÉRALE (Arno, 14/12/2026, (C)) ════════════════════════════════════════════════
 * ARNO : « lorsque le propriétaire répond et m'envoie des pièces jointes, les pièces jointes qui peuvent s'auto-classer se classent, par contre il faut
 * tout de même que je reçoive le mail avec ses pièces jointes en boîte mail générale et classé dans l'historique du bien concerné. »
 * Épreuves : l'objet ; les pièces jointes dans la limite, au-delà un lien sécurisé ; le texte (propriétaire, bien, informations, commentaire, pièces) ;
 * UN mail, UN destinataire (la boîte générale) ; parti : capturé dans la boîte Gestion puis CLASSÉ sur le bien (automatique, confirmé) ; un refus avec
 * pièces : renvoyé sans pièces (liens) ; simulé : ni capture ni classement ; jamais d'exception ; et le branchement : après CHAQUE réponse.
 */
const base = vi.hoisted(() => ({ pieces: [] as Record<string, string>[], lotCle: 'app-TEST-781' as string | null, journal: [] as unknown[][] }));
vi.mock('../../db/client', () => ({
  query: vi.fn(async (sql: string, p: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('FROM location_complement_piece WHERE reponse_id = $1')) return { rows: base.pieces };
    if (s.includes('SELECT wippimmo_id::text AS cle FROM gestion_annuaire_lot')) return { rows: base.lotCle === null ? [] : [{ cle: base.lotCle }] };
    if (s.includes('INSERT INTO location_complement_journal')) base.journal.push(p);
    return { rows: [] };
  }),
  withTransaction: vi.fn(),
}));
vi.mock('./piecesRepo', () => ({ piecesEnBase: vi.fn(async () => true), octetsPiece: vi.fn() }));
vi.mock('./suiviRepo', () => ({ valeurLisible: (cle: string, v: unknown) => (cle === 'dpeDate' ? '12/06/2025' : String(v)) }));
import { htmlRecap, objetRecap, RECAP_PIECES_MAX_OCTETS, repartirPieces, texteRecap, type DonneesRecap } from './recapitulatif';
import { AUTEUR_RECAP, envoyerRecapitulatif, lienPieceSecurise, MOTIF_CLASSEMENT_RECAP, type DepsRecap } from './recapitulatifRepo';

const MO = 1024 * 1024;
const DEMANDE = { id: 305, lot_id: 781, public_nom: 'Dupont', public_prenom: 'Paul', public_adresse: '8 rue _TEST COMPLEMENT, 92400 Courbevoie', destinataire_email: 'paul@exemple.test' };
beforeEach(() => { base.pieces = []; base.lotCle = 'app-TEST-781'; base.journal = []; });

describe('🔴 la composition (PURE)', () => {
  it('l’objet : « Complément propriétaire reçu — NOM Prénom — adresse du bien »', () => {
    expect(objetRecap({ nom: 'Dupont', prenom: 'Paul', adresse: '8 rue _TEST, 92400 Courbevoie' })).toBe('Complément propriétaire reçu — DUPONT Paul — 8 rue _TEST, 92400 Courbevoie');
    expect(objetRecap({ nom: null, prenom: null, adresse: null })).toBe('Complément propriétaire reçu — le propriétaire — adresse du bien inconnue');
  });
  it('les pièces jointes : dans l’ordre, tant que le total tient (17 Mo) ; au-delà, en lien — aucune n’est perdue', () => {
    expect(RECAP_PIECES_MAX_OCTETS).toBe(17 * MO);
    const p = (id: number, mo: number) => ({ id, nom: `p${id}.pdf`, type: 'application/pdf', taille: mo * MO });
    const r = repartirPieces([p(1, 8), p(2, 20), p(3, 8), p(4, 2)]);
    expect([r.jointes.map((x) => x.id), r.liens.map((x) => x.id)]).toEqual([[1, 3], [2, 4]]);
  });
  it('le texte et le HTML : le propriétaire, le bien, les informations, le commentaire, chaque pièce (jointe ou en lien), le suivi', () => {
    const d: DonneesRecap = { nom: 'Dupont', prenom: 'Paul', email: 'paul@exemple.test', adresse: '8 rue _TEST', reference: '219',
      informations: [{ libelle: 'DPE : date du diagnostic', valeur: '12/06/2025' }], commentaire: 'Le décompte est joint.',
      pieces: [{ id: 1, nom: 'decompte.pdf', type: 'application/pdf', taille: 412 * 1024 }, { id: 2, nom: 'gros.pdf', type: 'application/pdf', taille: 19 * MO }],
      jointes: [1], lienSuivi: 'https://authentification.sansvisavis.com/admin/location/complements?demande=305',
      lienPiece: (id) => lienPieceSecurise('https://authentification.sansvisavis.com', id) };
    const t = texteRecap(d);
    for (const x of ['Propriétaire : DUPONT Paul (paul@exemple.test)', 'Bien : 8 rue _TEST — réf. 219', '  • DPE : date du diagnostic : 12/06/2025',
      'Commentaire du propriétaire : Le décompte est joint.', '  • decompte.pdf (412 Ko) — jointe à ce mail',
      '  • gros.pdf (19 Mo) — trop lourde pour ce mail : https://authentification.sansvisavis.com/api/admin/location/complement?piece=2',
      'aucune n’est rangée deux fois', 'Voir la demande dans le suivi : https://authentification.sansvisavis.com/admin/location/complements?demande=305']) expect(t, x).toContain(x);
    const h = htmlRecap(d);
    expect(h).toContain('<a href="https://authentification.sansvisavis.com/api/admin/location/complement?piece=2">lien sécurisé</a>');
    expect(h).toContain('decompte.pdf (412 Ko) — jointe à ce mail');
  });
});

describe('🔴🔴 l’envoi : un mail, la boîte générale ; puis la boîte Gestion et le bien', () => {
  const fausses = (o: { envoyer?: DepsRecap['envoyer']; gmailId?: string | null } = {}) => {
    const envois: Parameters<DepsRecap['envoyer']>[0][] = [];
    const ranges: [number, string][] = [];
    const deps: DepsRecap = {
      envoyer: o.envoyer ?? (async (m) => { envois.push(m); return { ok: true, a: m.a, redirige: false, gmailId: o.gmailId === undefined ? 'gmail-777' : o.gmailId }; }),
      octets: async (cle) => new TextEncoder().encode(`%PDF ${cle}`),
      capturer: vi.fn(async () => ({ messageId: 9001 })),
      rattacher: vi.fn(async (id: number, cle: string) => { ranges.push([id, cle]); return { ok: true as const }; }),
      adresseGestion: async () => 'gestion@criterimmo.fr',
      base: () => 'https://authentification.sansvisavis.com',
    };
    return { deps, envois, ranges };
  };
  it('UN mail à la seule boîte générale, l’objet, les pièces JOINTES (octets) ; capturé, puis classé sur le bien ; journalisé', async () => {
    base.pieces = [{ id: '11', nom: 'decompte 2025.pdf', type_mime: 'application/pdf', taille: '5000', cle_stockage: 'location/complements/entrantes/a.pdf' }];
    const f = fausses();
    const r = await envoyerRecapitulatif({ reponseId: 240, demande: DEMANDE, valeurs: { decompteExercice: 2025, decompteAgo: '2026-06-12' }, commentaire: 'Voici le décompte.' }, f.deps);
    expect(r).toEqual({ etat: 'envoye', jointes: 1, liens: 0, messageId: 9001, classe: true, motif: null });
    expect(f.envois).toHaveLength(1);
    expect(f.envois[0]!.a).toEqual(['gestion@criterimmo.fr']);
    expect(f.envois[0]!.cc).toBeUndefined();
    expect(f.envois[0]!.objet).toBe('Complément propriétaire reçu — DUPONT Paul — 8 rue _TEST COMPLEMENT, 92400 Courbevoie');
    expect(f.envois[0]!.pieces!.map((p) => [p.nom, p.typeMime, p.octets.toString()])).toEqual([['decompte 2025.pdf', 'application/pdf', '%PDF location/complements/entrantes/a.pdf']]);
    expect(f.envois[0]!.texte).toContain('Commentaire du propriétaire : Voici le décompte.');
    expect(f.deps.capturer).toHaveBeenCalledWith('gmail-777');
    expect(f.ranges).toEqual([[9001, 'app-TEST-781']]);
    expect(base.journal[0]?.[2]).toBe('mail_recapitulatif');
    expect(JSON.parse(String(base.journal[0]?.[6]))).toMatchObject({ reponse: 240, jointes: 1, liens: 0, messageId: 9001, classe: true });
  });
  it('un refus de la messagerie AVEC pièces : renvoyé sans pièces (toutes en lien) — le mail arrive quand même', async () => {
    base.pieces = [{ id: '11', nom: 'a.pdf', type_mime: 'application/pdf', taille: '5000', cle_stockage: 'k' }];
    const envois: Parameters<DepsRecap['envoyer']>[0][] = [];
    const f = fausses({ envoyer: async (m) => { envois.push(m); return (m.pieces ?? []).length > 0 ? { ok: false, motif: 'message trop volumineux' } : { ok: true, a: m.a, redirige: false, gmailId: 'g2' }; } });
    const r = await envoyerRecapitulatif({ reponseId: 241, demande: DEMANDE, valeurs: {}, commentaire: null }, f.deps);
    expect(envois.map((m) => (m.pieces ?? []).length)).toEqual([1, 0]);
    expect(envois[1]!.texte).toContain('a.pdf (5 Ko) — trop lourde pour ce mail : https://authentification.sansvisavis.com/api/admin/location/complement?piece=11');
    expect(r).toMatchObject({ etat: 'envoye', jointes: 0, liens: 1, classe: true });
  });
  it('simulé (aucun identifiant Gmail) : ni capture, ni classement ; un échec : rendu, journalisé, jamais levé', async () => {
    const f = fausses({ gmailId: null });
    expect(await envoyerRecapitulatif({ reponseId: 242, demande: DEMANDE, valeurs: {}, commentaire: null }, f.deps)).toMatchObject({ etat: 'envoye', messageId: null, classe: false });
    expect(f.deps.capturer).not.toHaveBeenCalled();
    const g = fausses({ envoyer: async () => ({ ok: false, motif: 'gestion@ non connecté' }) });
    expect(await envoyerRecapitulatif({ reponseId: 243, demande: DEMANDE, valeurs: {}, commentaire: null }, g.deps)).toEqual({ etat: 'echec', motif: 'gestion@ non connecté' });
    expect(base.journal.at(-1)?.[3]).toBe('echec');
  });
  it('aucun bien (référence introuvable) : capturé, pas classé — et c’est dit', async () => {
    base.lotCle = null;
    const f = fausses();
    expect(await envoyerRecapitulatif({ reponseId: 244, demande: DEMANDE, valeurs: {}, commentaire: null }, f.deps))
      .toMatchObject({ etat: 'envoye', messageId: 9001, classe: false, motif: 'aucun bien : le mail reste à classer' });
    expect(f.ranges).toEqual([]);
  });
  it('le classement : « automatique », par le complément, avec son motif', () => {
    expect(AUTEUR_RECAP).toEqual({ id: null, libelle: 'Complément propriétaire (envoi automatique)' });
    expect(MOTIF_CLASSEMENT_RECAP).toContain('classé d’office sur le bien');
  });
});

describe('🔴 le branchement : après CHAQUE réponse (jamais pour un arrêt ou une réponse refusée), jamais bloquant', () => {
  // 🔴 (Arno, 14/12/2026, soir) la notification et le récapitulatif passent par `notifierLaReponse` (ordre, « jamais bloquant », sans créateur connu :
  //    `notificationSansCopie.test.ts`). CE QU'IL Y AVAIT : les deux appels, ici même, l'un après l'autre.
  it('le traitement d’une réponse passe par `notifierLaReponse`, avec ses valeurs et son commentaire ; les arrêts et les réponses refusées s’arrêtent avant', () => {
    const src = readFileSync('app/lib/location/complement/traitementRepo.ts', 'utf8');
    const appel = src.indexOf("await notifierLaReponse(d, { sorte: complete ? 'complete' : 'partielle'");
    expect(appel).toBeGreaterThan(0);
    // 🔴🔴 (Arno, 15/12/2026) avec les écarts de dates d'AGO de la réponse (le récapitulatif les dit en rouge)
    expect(src.slice(appel, appel + 300)).toContain('{ reponseId, valeurs: issue.valeurs ?? {}, commentaire: issue.texteCommentaire ?? null, ecarts }');
    expect(src.indexOf("if (issue.sorte === 'arret_deja') return true;")).toBeLessThan(appel);
  });
});

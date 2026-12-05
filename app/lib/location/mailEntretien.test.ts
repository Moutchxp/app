import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 11h34) — SUIVI DES ENTRETIENS, LOT E2 : la boîte mail annexe de chaque ligne ═══════════════════════════════════════════════
 * Les trois modèles (dates et entretiens insérés, obligations, professionnel qualifié, facture à envoyer, risques, AUCUN article de loi), la marque lue
 * strictement par le serveur, « un mail = un destinataire » relu en base, le bien de la ligne pour seule cible et « ce mail + futurs échanges », le repère
 * « Pièce jointe reçue — facture ? ». Base simulée : rien n'est écrit ni envoyé.
 */
const h = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../db/client', () => ({ query: h.query }));
vi.mock('../gestion/coordonneeVivante', () => ({ conditionCoordonneeVivante: async () => '' }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));

const { texteModeleEntretien, echeancesDuModele, listeEntretiens, modeleParDefaut, marqueEntretien, MODELES_ENTRETIEN, libelleModeleEntretien, suggestionsDuLocataire, repereFactureRecue } =
  await import('./mailEntretien');
const { refusMailEntretien, adressesDesLocatairesDuBien, mailsEnvoyesDesLignes, noterMailEntretien, piecesRecuesDesFils } = await import('./mailEntretienRepo');
const { MOTIF_DEUX_LOCATAIRES, MOTIF_LOCATAIRE_PAS_SEUL } = await import('./mailVingtPourcent');

const AUJ = '2026-12-01';
const ech = (id: number, d: string | null, sorte: 'chaudiere' | 'ramonage' | 'autre' = 'chaudiere', o: { issue?: boolean } = {}) =>
  ({ entretienId: id, sorte, nom: sorte === 'autre' ? 'VMC' : null, dateAnniversaire: d, periodiciteMois: 12, issueDUneRealisation: o.issue ?? false });
const LOGEMENT = '12 rue _TEST, 92300 LEVALLOIS-PERRET';

beforeEach(() => { h.query.mockReset(); });

describe('🔴🔴 les trois modèles pré-remplis', () => {
  it('trois modèles, dans l’ordre, avec leurs libellés ; un mail libre : « Message libre »', () => {
    expect(MODELES_ENTRETIEN.map((m) => m.libelle)).toEqual(['Rappel d’entretien', 'Relance — entretien à prévoir', 'Entretien dépassé — urgence',
      // 🔴 (01/12/2026, 14h07, lot F2) les relances par rang
      '2e relance — entretien dépassé', 'Relance n°… — entretien toujours non justifié',
      // 🔴 (01/12/2026, 15h54) la réserve « Suite à un appel »
      'Suite à appel — échange', 'Suite à appel — message laissé']);
    expect(libelleModeleEntretien(null)).toBe('Message libre');
    expect(libelleModeleEntretien('relance')).toBe('Relance — entretien à prévoir');
  });
  it('les dates et les entretiens concernés sont insérés d’office', () => {
    const es = [ech(1, '2027-01-10'), ech(2, '2027-01-14', 'ramonage')];
    const r = texteModeleEntretien('rappel', { logement: LOGEMENT, echeances: es, aujourdhui: AUJ });
    expect(r.objet).toBe(`Entretien à prévoir — Chaudière et Ramonage — ${LOGEMENT}`); // 🔴 (lot G2) les entretiens cités
    expect(r.texte).toContain('— Chaudière : avant le 10/01/2027\n— Ramonage : avant le 14/01/2027');
    expect(r.texte).toContain('avant le 10/01/2027 par un professionnel qualifié'); // la plus proche
    const rl = texteModeleEntretien('relance', { logement: LOGEMENT, echeances: es, aujourdhui: AUJ });
    expect(rl.objet).toBe(`Relance — entretien à prévoir avant le 10/01/2027 — Chaudière et Ramonage — ${LOGEMENT}`);
    const d = texteModeleEntretien('depasse', { logement: LOGEMENT, echeances: [ech(1, '2026-11-15')], aujourdhui: AUJ });
    expect(d.objet).toBe(`URGENT — entretien non réalisé depuis le 15/11/2026 — Chaudière — ${LOGEMENT}`);
    expect(d.texte).toContain('— Chaudière : date limite dépassée depuis le 15/11/2026');
  });
  it('chaque modèle : obligation, professionnel qualifié, facture à envoyer, les risques ; AUCUN article de loi ; ton courtois', () => {
    // les mails « Suite à un appel » ont leurs textes exacts (épreuve à part : suiteAppelEntretien.test.ts)
    for (const m of MODELES_ENTRETIEN.filter((x) => !x.cle.startsWith('appel_'))) {
      const { texte } = texteModeleEntretien(m.cle, { logement: LOGEMENT, echeances: [ech(1, '2027-01-10')], aujourdhui: AUJ });
      expect(texte).toContain('professionnel qualifié');
      expect(texte).toMatch(/facture ou (l’)?attestation/);
      expect(texte).toMatch(/à votre charge|obligatoire/);
      for (const risque of ['sécurité', 'occupants', 'responsabilité', 'sinistre', 'assur', 'dépôt de garantie']) expect(texte).toContain(risque);
      expect(texte).not.toMatch(/article|décret|loi n|code civil|\bL\.\s?\d/i);
      expect(texte.trim().endsWith('Bien cordialement,')).toBe(true);
    }
  });
  it('les entretiens concernés : le modèle « dépassé » ne cite que les dépassés ; les autres, ceux qui ont une date ; une date absente ne bloque rien', () => {
    const l = { echeances: [ech(1, '2026-11-15'), ech(2, '2027-06-01', 'ramonage'), ech(3, null, 'autre')] };
    expect(echeancesDuModele('depasse', l, AUJ).map((e) => e.entretienId)).toEqual([1]);
    expect(echeancesDuModele('rappel', l, AUJ).map((e) => e.entretienId)).toEqual([1, 2]);
    expect(listeEntretiens([ech(3, null, 'autre')], AUJ)).toBe('— VMC : date à convenir');
    expect(texteModeleEntretien('rappel', { logement: LOGEMENT, echeances: [], aujourdhui: AUJ }).texte).toContain('avant le [date à compléter]');
  });
  it('le modèle conseillé : dépassé → urgence ; alerte → relance ; sinon le rappel', () => {
    expect(modeleParDefaut({ echeances: [ech(1, '2026-11-15'), ech(2, '2027-01-01')] }, AUJ)).toBe('depasse');
    expect(modeleParDefaut({ echeances: [ech(2, '2027-01-01')] }, AUJ)).toBe('relance');
    expect(modeleParDefaut({ echeances: [ech(2, '2027-08-01')] }, AUJ)).toBe('rappel');
  });
});

describe('🔴🔴 la marque et le contrôle du serveur : un mail = un locataire de la ligne', () => {
  it('la marque est lue strictement (deux entiers positifs ; un modèle inconnu = message libre)', () => {
    expect(marqueEntretien({ lotId: 7, locataireId: 3, modele: 'relance' })).toEqual({ lotId: 7, locataireId: 3, modele: 'relance' });
    expect(marqueEntretien({ lotId: 7, locataireId: 3, modele: 'autre' })).toEqual({ lotId: 7, locataireId: 3, modele: null });
    for (const x of [undefined, null, 5, {}, { lotId: 7 }, { lotId: '7', locataireId: 3 }, { lotId: 0, locataireId: 3 }, { lotId: 7, locataireId: 1.5 }]) expect(marqueEntretien(x)).toBeNull();
  });
  it('relit en base les adresses des locataires EN PLACE du bien (paramètre lié) ; refuse deux locataires, un locataire accompagné, un locataire sorti', async () => {
    h.query.mockResolvedValue({ rows: [{ loc: '1', adresse: 'alice@exemple.test' }, { loc: '1', adresse: 'alice.pro@exemple.test' }, { loc: '2', adresse: 'leo@exemple.test' }, { loc: '3', adresse: null }] });
    expect([...(await adressesDesLocatairesDuBien(7)).entries()]).toEqual([[1, ['alice@exemple.test', 'alice.pro@exemple.test']], [2, ['leo@exemple.test']], [3, []]]);
    expect(h.query.mock.calls[0][1]).toEqual([7]);
    const sql = String(h.query.mock.calls[0][0]).replace(/\s+/g, ' ');
    expect(sql).toContain('o.sortie IS NULL AND o.absent_le IS NULL');
    expect(await refusMailEntretien(7, 1, ['alice@exemple.test'])).toBeNull();
    expect(await refusMailEntretien(7, 1, ['alice@exemple.test', 'leo@exemple.test'])).toBe(MOTIF_DEUX_LOCATAIRES); // colocation : un mail chacun
    expect(await refusMailEntretien(7, 1, ['alice@exemple.test', 'tiers@exemple.test'])).toBe(MOTIF_LOCATAIRE_PAS_SEUL);
    expect(await refusMailEntretien(7, 9, ['alice@exemple.test'])).toMatch(/plus en place/); // locataire sorti : plus de mail
  });
  it('la route d’envoi : contrôle AVANT la mise en file, seul le bien de la ligne pour cible, « ce mail + futurs échanges », le lien noté', () => {
    const r = readFileSync('app/(admin)/api/admin/gestion/envois/route-logique.ts', 'utf8');
    const i = r.indexOf('const entretien = suiviAnnuel !== null ? null : marqueEntretien(corps.entretien);'); // 🔴 (21h28) après la marque d'un suivi annuel
    expect(i).toBeGreaterThan(r.indexOf('const habitantVisible = await refusEnvoiHabitants(demande);'));
    expect(i).toBeLessThan(r.indexOf('if (await fileEnvoiDisponible()) {'));
    const b = r.slice(i, r.indexOf('if (await fileEnvoiDisponible()) {'));
    expect(b).toContain('refusMailEntretien(entretien.lotId, dest, [...demande.a, ...demande.cc, ...demande.cci], { memeLoue: demandeProprio, reponse })'); // 🔴 (16h20) locataire OU propriétaire d'un bien vacant
    expect(b).toContain('demande.cibles = ciblesDemandees([bien]);');
    expect(b).toContain('demande.rattachement = { ...RATTACHEMENT_BOITE_ANNEXE };'); // 🔴 (19h09) « Toute la conversation »
    expect(b.indexOf('noterMailEntretien(')).toBeGreaterThan(b.indexOf('if (motif !== null) return'));
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/Redaction.tsx', 'utf8')).toContain('entretien: b.entretien != null ? { lotId: b.entretien.lotId, locataireId: b.entretien.locataireId');
  });
});

describe('🔴🔴 les mails de la ligne (528) et ses conversations', () => {
  it('le lien envoi ↔ ligne : ajout seul, clé d’idempotence (rejouer ne double rien)', async () => {
    h.query.mockResolvedValue({ rows: [] });
    await noterMailEntretien({ lotId: 7, locataireId: 1, cleIdempotence: 'k1', modele: 'rappel' });
    expect(String(h.query.mock.calls[0][0])).toContain('ON CONFLICT (cle_idempotence) DO NOTHING');
    expect(h.query.mock.calls[0][1]).toEqual([7, 1, 'k1', 'rappel', 'manuel']);
  });
  it('seuls les mails RÉELLEMENT partis comptent (ni simulation de recette, ni file), rangés par ligne « bien-locataire »', async () => {
    h.query.mockResolvedValue({ rows: [{ cle: '7-1', modele: 'relance', le: '2026-12-01T09:30', a: ['alice@exemple.test'], cc: [], cci: [], message: '50', fil: '9' }] });
    const m = await mailsEnvoyesDesLignes([7]);
    expect(m.get('7-1')).toEqual([{ le: '2026-12-01T09:30', a: ['alice@exemple.test'], copies: 0, modele: 'relance', lien: '/admin/gestion?fil=9&message=50', messageId: 50, filId: 9 }]);
    const sql = String(h.query.mock.calls[0][0]).replace(/\s+/g, ' ');
    expect(sql).toContain("e.etat = 'envoye'");
    expect(sql).toContain("NOT LIKE 'recette-%'");
  });
  it('les pièces REÇUES des conversations (ni envoyées, ni exclues, ni déplacées)', async () => {
    h.query.mockResolvedValue({ rows: [{ piece: '40', nom: 'facture.pdf', fil: '9', message: '51', le: '02/12/2026' }] });
    expect(await piecesRecuesDesFils([9])).toEqual([{ pieceId: 40, nom: 'facture.pdf', filId: 9, messageId: 51, recuLe: '02/12/2026' }]);
    const sql = String(h.query.mock.calls[0][0]).replace(/\s+/g, ' ');
    expect(sql).toContain("m.sens = 'recu' AND m.exclu_le IS NULL");
    expect(await piecesRecuesDesFils([])).toEqual([]);
  });
  it('🔴🔴 (Arno, 04/12/2026) SEULEMENT une vraie pièce d’une RÉPONSE : signature seule → rien ; nos envois jamais ; une vraie pièce du client → oui (le filtre de l’enveloppe)', async () => {
    const R = (piece: string, nom: string, type: string, taille: number, integree: boolean | null, message = '51') => ({ piece, nom, usage: null, type, taille, integree, fil: '9', message, le: '28/11/2026' });
    // cas e : la réponse ne porte que l'image de signature (intégrée au corps)
    h.query.mockResolvedValueOnce({ rows: [R('27681', 'signature-1.png', 'image/png', 3120, true)] });
    expect(await piecesRecuesDesFils([9])).toEqual([]);
    // un logo de signature non marqué intégré (règle de nom/taille de la Gestion) et un fichier système macOS : rien non plus
    h.query.mockResolvedValueOnce({ rows: [R('1', 'image001.png', 'image/png', 900, null), R('2', '._attestation.pdf', 'application/pdf', 4096, null)] });
    expect(await piecesRecuesDesFils([9])).toEqual([]);
    // nos envois ne comptent jamais : seuls les mails REÇUS sont lus
    expect(String(h.query.mock.calls[0][0]).replace(/\s+/g, ' ')).toContain("m.sens = 'recu'");
    // cas f : une vraie pièce jointe du client (la signature à côté reste écartée)
    h.query.mockResolvedValueOnce({ rows: [R('27682', 'attestation _TEST ENVELOPPE.pdf', 'application/pdf', 184320, null, '58578'), R('3', 'signature-1.png', 'image/png', 3120, true, '58578')] });
    expect((await piecesRecuesDesFils([9])).map((x) => x.pieceId)).toEqual([27682]);
  });
  it('« Pièce jointe reçue — facture ? » : une pièce reçue et une échéance pas à jour', () => {
    const p = [{ pieceId: 40, nom: 'f.pdf', filId: 9, messageId: 51, recuLe: null }];
    expect(repereFactureRecue({ piecesRecues: p, echeances: [ech(1, '2026-12-20')] }, AUJ)).toBe(true);
    expect(repereFactureRecue({ piecesRecues: [], echeances: [ech(1, '2026-12-20')] }, AUJ)).toBe(false);
    expect(repereFactureRecue({ piecesRecues: p, echeances: [ech(1, '2027-11-20', 'chaudiere', { issue: true })] }, AUJ)).toBe(false); // déjà à jour
  });
  it('les adresses proposées : le seul locataire de la ligne (un colocataire disparaît), les autres groupes intacts', () => {
    const g = [{ cle: 'clients' as const, titre: 'Clients', lignes: [
      { adresse: 'alice@exemple.test', nom: 'Alice', role: 'Locataire', ton: 'locataire' as const, propre: true, civilite: null, nomFamille: null },
      { adresse: 'leo@exemple.test', nom: 'Léo', role: 'Locataire', ton: 'locataire' as const, propre: true, civilite: null, nomFamille: null },
      { adresse: 'proprio@exemple.test', nom: 'P', role: 'Propriétaire', ton: 'proprietaire' as const, propre: true, civilite: null, nomFamille: null }] }];
    expect(suggestionsDuLocataire(g as never, ['Alice@exemple.test'])[0].lignes.map((x) => x.adresse)).toEqual(['alice@exemple.test', 'proprio@exemple.test']);
  });
  it('la migration 528 : ajout seul (UPDATE, DELETE, TRUNCATE refusés), clé unique, modèles et origines bornés', () => {
    const s = readFileSync('db/migrations/528_location_mail_entretien.sql', 'utf8');
    expect(s).toContain('CREATE UNIQUE INDEX IF NOT EXISTS gestion_location_mail_entretien_cle ON gestion_location_mail_entretien (cle_idempotence)');
    expect(s).toContain('BEFORE UPDATE OR DELETE ON gestion_location_mail_entretien');
    expect(s).toContain('BEFORE TRUNCATE ON gestion_location_mail_entretien');
    expect(s).toContain("modele IN ('rappel', 'relance', 'depasse')");
    expect(s).not.toMatch(/\bDROP TABLE\b|\bDELETE FROM\b/);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { exigerBienDuSuivi, MOTIF_SANS_BIEN, refusCiblesSansBien } from './bienDuSuivi';
import { decompte, rattraperMailsDeSuivi, SQL_MAILS_SUIVI_SANS_BIEN, MOTIF_RATTRAPAGE, type MailSansBien } from '../suivis/rattrapageBiensSuivisRepo';
import { RATTACHEMENT_BOITE_ANNEXE } from '../gestion/boitesAnnexes';
import { texteRapport } from '../../scripts/rattacher-mails-suivis';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) « TOUT mail d'un échange de suivi […] est OBLIGATOIREMENT rattaché au bien de la ligne et apparaît dans l'historique de ce
 * bien » : chaque chemin d'envoi porte le bien (avec sa clé), un envoi sans bien est refusé, la réponse reçue hérite du bien du fil, le rattrapage. ══
 */
const lire = (f: string): string => readFileSync(f, 'utf8').replace(/\s+/g, ' ');

describe('🔴🔴 le garde-fou : jamais un mail de suivi sans le bien de sa ligne', () => {
  it('le bien de la ligne, avec sa clé : accepté ; sans clé, sans bien, ou sans cible : refusé avec un message clair', () => {
    expect(refusCiblesSansBien([{ sorte: 'lot', cle: 'test-enveloppe-g' }])).toBeNull();
    for (const c of [[{ sorte: 'lot', cle: null }], [{ sorte: 'lot', cle: '  ' }], [], null, [{ sorte: 'evenement', cle: null }], [{ sorte: 'lot', cle: 'a' }, { sorte: 'lot', cle: null }]])
      expect(refusCiblesSansBien(c as never)).toBe(MOTIF_SANS_BIEN);
    expect(MOTIF_SANS_BIEN).toBe('Le bien de cette ligne est introuvable : le mail n’est pas envoyé (un mail de suivi est toujours rattaché au bien de sa ligne). Votre brouillon est conservé.');
    expect(() => exigerBienDuSuivi([{ sorte: 'lot', cle: null }])).toThrow(MOTIF_SANS_BIEN);
    expect(exigerBienDuSuivi([{ sorte: 'lot', cle: 'k', id: 1 }])).toEqual([{ sorte: 'lot', cle: 'k', id: 1 }]);
  });
  it('🔴 la route des envois (« Envoyer un mail », modèle, réponse, répondre à tous, transfert) : refus 422 AVANT tout écrit, aux trois marques (20 %, suivis annuels, entretiens)', () => {
    const r = lire('app/(admin)/api/admin/gestion/envois/route-logique.ts');
    const garde = "{ const sansBien = refusCiblesSansBien(demande.cibles); if (sansBien !== null) return Response.json({ erreur: sansBien, code: 'invalide' }, { status: 422 }); }";
    expect(r.split(garde).length - 1).toBe(3);
    // chaque garde suit la pose du bien de la ligne, et précède la marque du lien envoi ↔ ligne
    for (const pose of ['demande.cibles = ciblesDemandees([bien]); // 🔴🔴', 'demande.cibles = ciblesDemandees([bienS, ...ciblesAutres]); // 🔴🔴'])
      expect(r).toContain(`${pose} (Arno, 03/12/2026) jamais un mail de suivi orphelin`);
    expect(r.indexOf(garde)).toBeLessThan(r.indexOf('await noterMailVingt('));
  });
  it('🔴 les envois automatiques (premier mail des entretiens, relances, premier mail des suivis annuels, 15 septembre) exigent le bien avant la mise en file', () => {
    expect(lire('app/lib/location/rappelEntretienRepo.ts')).toContain("cibles: exigerBienDuSuivi([{ sorte: 'lot' as const, cle: lu.lignes.find((x) => x.cle === r.cle)?.lotCle ?? null, id: r.lotId, libelle: r.logement }]),");
    expect(lire('app/lib/suivis/relancesSuivisRepo.ts')).toContain("cibles: exigerBienDuSuivi(groupe.map((x) => ({ sorte: 'lot' as const, cle: x.unite.lotCle, id: x.unite.lotId, libelle: x.unite.logement }))),");
    const p = lire('app/lib/suivis/passagesSuivisRepo.ts');
    expect(p).toContain("cibles: exigerBienDuSuivi([{ sorte: 'lot' as const, cle: r.lotCle, id: r.lotId, libelle: r.logement }]),");
    expect(p).toContain("cibles: exigerBienDuSuivi(x.lots.map((l) => ({ sorte: 'lot' as const, cle: l.lotCle, id: l.lotId, libelle: l.logement }))),");
    // l'exigence est DANS le try de chaque mise en file : un bien manquant = un échec journalisé, rien en file
    expect(p.indexOf('try { await enFile({ cleIdempotence: cleEnvoiRappelSuivi(')).toBeGreaterThan(-1);
  });
  it('🔴 la réponse reçue dans le fil hérite du bien : les envois de suivi portent « toute la conversation » / « la suite », jamais « ce mail seul »', () => {
    expect(RATTACHEMENT_BOITE_ANNEXE.position).toBe('conversation');
    const r = lire('app/(admin)/api/admin/gestion/envois/route-logique.ts');
    expect(r.split('demande.rattachement = { ...RATTACHEMENT_BOITE_ANNEXE };').length - 1).toBeGreaterThanOrEqual(3);
    for (const f of ['app/lib/location/rappelEntretienRepo.ts', 'app/lib/suivis/relancesSuivisRepo.ts'])
      expect(lire(f)).toContain("rattachement: { position: 'suite', retires: [] }");
  });
});

const M = (id: number, essai = false, o: Partial<MailSansBien> = {}): MailSansBien => ({ messageId: id, sens: 'recu', suivi: 'entretiens', origine: 'recu_reponse', lotId: 599,
  cle: 'test-enveloppe-g', libelle: '5 rue _TEST Enveloppe G', objet: 'RE: _TEST', le: '2026-11-28 14:05', essai, ...o });

describe('🔴🔴 le rattrapage : la porte existante, idempotent, l’essai n’écrit rien', () => {
  it('ESSAI : la liste, et AUCUN rattachement', async () => {
    const rattacherFn = vi.fn();
    const r = await rattraperMailsDeSuivi({ appliquer: false, lire: async () => [M(1), M(2, true)], rattacherFn: rattacherFn as never });
    expect([r.trouves.length, r.poses, rattacherFn.mock.calls.length]).toEqual([2, 0, 0]);
  });
  it('VRAIE PASSE : `rattacher` (journalisé, réversible) au bien de la ligne ; une seconde passe ne trouve plus rien', async () => {
    let restants = [M(1), M(2, true, { sens: 'envoye', origine: 'automatique' })];
    const rattacherFn = vi.fn(async (o: { messageId: number }) => { restants = restants.filter((x) => x.messageId !== o.messageId); return { ok: true as const, id: o.messageId }; });
    const a = await rattraperMailsDeSuivi({ appliquer: true, lire: async () => restants, rattacherFn: rattacherFn as never });
    expect(a.poses).toBe(2);
    expect(rattacherFn.mock.calls[0][0]).toEqual({ messageId: 1, cible: { sorte: 'lot', cle: 'test-enveloppe-g', id: null }, auteur: { id: null, libelle: 'Rattrapage des mails de suivi (bien de la ligne)' }, motif: MOTIF_RATTRAPAGE });
    const b = await rattraperMailsDeSuivi({ appliquer: true, lire: async () => restants, rattacherFn: rattacherFn as never });
    expect([b.trouves.length, b.poses, rattacherFn.mock.calls.length]).toEqual([0, 0, 2]);
  });
  it('la requête : les Échanges des cinq suivis ; un lien déjà décidé par une personne (confirmé, retiré, rejeté, sorti) n’est jamais défait', () => {
    const q = SQL_MAILS_SUIVI_SANS_BIEN.replace(/\s+/g, ' ');
    for (const t of ['gestion_location_mail_entretien', 'gestion_suivi_mail', 'gestion_location_mail_vingt']) expect(q).toContain(`FROM ${t}`);
    expect(q).toContain("AND (r.statut <> 'propose' OR r.sorti_le IS NOT NULL))");
    expect(q).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/);
  });
  it('le décompte et le rapport : par suivi et par origine, réels et essais séparés ; l’essai le dit', () => {
    const l = [M(1), M(2, true), M(3, false, { suivi: 'assurance_pno', sens: 'envoye', origine: 'envoye_suivi' })];
    expect(decompte(l)).toEqual([{ suivi: 'assurance_pno', origine: 'envoye_suivi', reels: 1, essais: 0 }, { suivi: 'entretiens', origine: 'recu_reponse', reels: 1, essais: 1 }]);
    const t = texteRapport({ appliquer: false, base: 'svav_recette', trouves: l, poses: 0, refus: [] });
    expect(t).toContain('ESSAI (aucune écriture)');
    expect(t).toContain('mails de suivi sans le bien de leur ligne : 3 (réels : 2, essais _TEST : 1)');
    expect(t).toContain('rien n’a été écrit');
  });
});

describe('🔴 (03/12/2026) le trombone rouge : lisible AA en Clair et en Sombre', () => {
  it('le rouge du thème sur la surface des cartes : contraste ≥ 4,5:1 dans les deux thèmes', () => {
    const css = readFileSync('app/globals.css', 'utf8');
    const sombreDebut = css.indexOf(".svv-adm-root[data-theme='dark'] {");
    const blocs = [css.slice(0, sombreDebut), css.slice(sombreDebut, css.indexOf('}', sombreDebut))];
    const val = (b: string, j: string): string => /#[0-9a-fA-F]{6}/.exec(b.slice(b.indexOf(`--color-svv-${j}:`)))![0];
    const lum = (h: string): number => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    for (const b of blocs) { const [x, y] = [lum(val(b, 'red')), lum(val(b, 'surface'))].sort((m, n) => n - m); expect((x + 0.05) / (y + 0.05)).toBeGreaterThanOrEqual(4.5); }
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 15h54 et 16h00) — LES DEUX MAILS « SUITE À UN APPEL », troisième réserve des cinq catégories ════════════════════════════════
 * Textes exacts, {liste} dans ses trois formats, la réserve acceptée partout par le serveur (Rappels / Urgence inchangées), le modèle proposé selon le
 * résultat de l'appel, le lien du mail rattaché à sa ligne même sans la migration 532. Base simulée : rien n'est écrit ni envoyé.
 */
const h = vi.hoisted(() => ({ appels: [] as unknown[][], refuser: false }));
vi.mock('../db/client', () => ({ query: async (s: string, p: unknown[]) => {
  if (/INSERT INTO gestion_location_mail_entretien/.test(s)) {
    h.appels.push(p);
    if (h.refuser && p[3] !== null) throw new Error('new row violates check constraint "gestion_location_mail_entretien_modele_chk"');
  }
  return { rows: [] };
}, withTransaction: async () => undefined }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
vi.mock('../gestion/coordonneeVivante', () => ({ conditionCoordonneeVivante: async () => '' }));
const { texteModeleEntretien, listeEntretiensAppel, RESERVE_APPEL, RESERVES_MODELES, refusModeleHorsReserve, modeleSuiteAppel, MODELES_ENTRETIEN, echeancesDuModele, marqueEntretien } = await import('./mailEntretien');
const { noterMailEntretien } = await import('./mailEntretienRepo');

const ech = (id: number, d: string | null, sorte: 'chaudiere' | 'ramonage' = 'chaudiere') => ({ entretienId: id, sorte, nom: null, dateAnniversaire: d, periodiciteMois: 12, issueDUneRealisation: false });
const J = '2026-12-01';
const ADR = '10 rue _TEST Entretiens, 92300 LEVALLOIS-PERRET';
beforeEach(() => { h.appels = []; h.refuser = false; });

describe('🔴🔴 la réserve « Suite à un appel »', () => {
  it('deux modèles, un groupe à part ; acceptée par le serveur dans les CINQ catégories', () => {
    expect(RESERVE_APPEL).toEqual({ titre: 'Suite à un appel', modeles: ['appel_echange', 'appel_message'] });
    expect(MODELES_ENTRETIEN.filter((m) => RESERVE_APPEL.modeles.includes(m.cle)).map((m) => m.libelle)).toEqual(['Suite à appel — échange', 'Suite à appel — message laissé']);
    for (const reserve of ['rappel', 'urgence', null] as const) for (const m of RESERVE_APPEL.modeles) expect(refusModeleHorsReserve(m, reserve)).toBeNull();
    expect(marqueEntretien({ lotId: 1, locataireId: 2, modele: 'appel_message' })?.modele).toBe('appel_message');
  });
  it('les réserves « Rappels » et « Urgence » ne changent pas (et refusent toujours l’autre)', () => {
    expect(RESERVES_MODELES.rappel.modeles).toEqual(['rappel', 'relance']);
    expect(RESERVES_MODELES.urgence.modeles).toEqual(['depasse', 'depasse_2', 'depasse_n']);
    expect(refusModeleHorsReserve('rappel', 'urgence')).not.toBeNull();
    expect(refusModeleHorsReserve('depasse', 'rappel')).not.toBeNull();
  });
  it('le modèle proposé après « Noter un appel » : joint / promesse → échange ; message laissé → message laissé ; injoignable → rien', () => {
    expect(['joint', 'promet_facture', 'messagerie', 'injoignable'].map((r) => modeleSuiteAppel(r))).toEqual(['appel_echange', 'appel_echange', 'appel_message', null]);
  });
});

describe('🔴🔴 {liste} : chaque entretien du formulaire du bien, dans ses trois formats', () => {
  it('à venir, dépassé, sans date', () => {
    expect(listeEntretiensAppel([ech(1, '2027-05-01', 'ramonage'), ech(2, '2026-11-26'), ech(3, null)], J))
      .toBe('— Ramonage (à réaliser avant le 01/05/2027)\n— Chaudière (date limite dépassée depuis le 26/11/2026)\n— Chaudière');
  });
  it('tous les entretiens de la ligne, même mêlés (dépassé et à venir), même sans date', () => {
    const l = { echeances: [ech(13, '2026-11-26'), ech(14, '2027-05-01', 'ramonage'), ech(15, null)] };
    expect(echeancesDuModele('appel_echange', l, J).map((e) => e.entretienId)).toEqual([13, 14, 15]);
  });
});

describe('🔴🔴 les textes EXACTS d’Arno', () => {
  const es = [ech(13, '2026-11-26'), ech(14, '2027-05-01', 'ramonage')];
  const liste = '— Chaudière (date limite dépassée depuis le 26/11/2026)\n— Ramonage (à réaliser avant le 01/05/2027)';
  it('« Suite à appel — échange »', () => {
    expect(texteModeleEntretien('appel_echange', { logement: ADR, echeances: es, aujourdhui: J })).toEqual({
      objet: `Suite à notre échange téléphonique — entretien de votre logement — Chaudière et Ramonage — ${ADR}`,
      texte: ['Je fais suite à notre échange téléphonique de ce jour et vous remercie pour votre disponibilité.',
        'Comme convenu, je vous adresse ce mail afin que vous puissiez nous transmettre facilement, en simple réponse, le justificatif (facture ou attestation) de l’entretien suivant :',
        liste, 'Dès réception, nous mettrons votre dossier à jour.', 'Nous restons à votre disposition pour tout complément d’information.'].join('\n\n') });
  });
  it('« Suite à appel — message laissé » (l’intérêt du locataire)', () => {
    expect(texteModeleEntretien('appel_message', { logement: ADR, echeances: es, aujourdhui: J })).toEqual({
      objet: `Entretien de votre logement — suite à notre appel — Chaudière et Ramonage — ${ADR}`,
      texte: ['Nous avons tenté de vous joindre ce jour par téléphone, sans succès, et vous avons laissé un message.',
        'Notre appel concernait l’entretien suivant de votre logement, qui est à votre charge et doit être réalisé par un professionnel qualifié :',
        liste,
        'Ce rappel est fait avant tout dans votre intérêt. Un équipement bien entretenu fonctionne en toute sécurité, pour vous et pour votre foyer. En cas de sinistre ou d’incident, pouvoir présenter le justificatif de cet entretien vous protège : vous évitez ainsi que votre responsabilité soit mise en cause, et la prise en charge par votre assurance s’en trouve facilitée.',
        'Si cet entretien a déjà été effectué, il vous suffit de nous transmettre le justificatif (facture ou attestation) en réponse à ce mail : nous le conserverons dans votre dossier. Dans le cas contraire, nous vous invitons à prendre rendez-vous dès que possible, puis à nous l’adresser une fois l’intervention réalisée.',
        'Nous restons à votre disposition pour tout complément d’information, par retour de mail ou par téléphone.'].join('\n\n') });
  });
  it('ni formule d’appel ni signature répétées (ajoutées automatiquement) ; aucun article de loi', () => {
    for (const cle of RESERVE_APPEL.modeles) {
      const t = texteModeleEntretien(cle, { logement: ADR, echeances: es, aujourdhui: J }).texte;
      expect(t).not.toMatch(/^(Madame|Monsieur|Bonjour)|Bien cordialement|article|décret|loi n/i);
    }
  });
});

describe('🔴 le mail parti de la ligne y reste rattaché, même sans la migration 532', () => {
  it('avec la 532 : le modèle noté ; sans elle (contrainte d’avant) : noté « message libre », jamais perdu', async () => {
    await noterMailEntretien({ lotId: 7, locataireId: 1, cleIdempotence: 'k1', modele: 'appel_echange' });
    expect(h.appels.map((p) => p[3])).toEqual(['appel_echange']);
    h.appels = []; h.refuser = true;
    await noterMailEntretien({ lotId: 7, locataireId: 1, cleIdempotence: 'k2', modele: 'appel_message' });
    expect(h.appels.map((p) => p[3])).toEqual(['appel_message', null]);
  });
  it('la migration 532 : la contrainte élargie, aucune ligne touchée', () => {
    const m = readFileSync('db/migrations/532_location_mail_entretien_appel.sql', 'utf8');
    expect(m).toContain("modele IN ('rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n', 'appel_echange', 'appel_message')");
    expect(m).not.toMatch(/\bUPDATE gestion|\bDELETE FROM|\bINSERT INTO/);
  });
});

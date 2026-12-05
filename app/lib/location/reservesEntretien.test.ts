import { cleModeleReglage, REGLAGES_PAR_DEFAUT } from '../suivis/reglagesSuivis';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 15h35) — LES DEUX RÉSERVES DE MODÈLES : « Rappels — date non dépassée » / « Urgence — date dépassée » ═══════════════════════
 * « Ces deux batteries/réservoirs de mails ne peuvent pas cohabiter dans une même catégorie, c'est soit l'un soit l'autre en fonction que la date est
 * dépassée ou non. » La réserve par catégorie, aucun modèle en « Date à renseigner » et « À jour », la bascule le lendemain de la date anniversaire, le cas
 * mixte (cas 10 du jeu _TEST), le refus du serveur à l'envoi, le rappel J-45 et le lien de l'alerte inchangés.
 */
const { RESERVES_MODELES, reserveDeCategorie, reserveDeLigne, modelesDeReserve, refusModeleHorsReserve, echeancesDuModele, texteModeleEntretien, modeleDuRang } = await import('./mailEntretien');

const ech = (id: number, d: string | null, sorte: 'chaudiere' | 'ramonage' = 'chaudiere', issue = false) => ({ entretienId: id, sorte, nom: null, dateAnniversaire: d, periodiciteMois: 12, issueDUneRealisation: issue });
const J = '2026-12-01';

describe('🔴🔴 la réserve par catégorie', () => {
  it('« Alerte » et « À venir » → Rappels ; « Entretien dépassé » → Urgence ; « Date à renseigner » et « À jour » → aucun modèle', () => {
    expect(['alerte', 'a_venir', 'depasse', 'date_a_renseigner', 'a_jour'].map((c) => reserveDeCategorie(c as never))).toEqual(['rappel', 'rappel', 'urgence', null, null]);
    expect(RESERVES_MODELES.rappel).toEqual({ titre: 'Rappels — date non dépassée', modeles: ['rappel', 'relance'] });
    expect(RESERVES_MODELES.urgence).toEqual({ titre: 'Urgence — date dépassée', modeles: ['depasse', 'depasse_2', 'depasse_n'] });
  });
  it('les deux réserves ne se mélangent jamais ; aucune ne contient de modèle de l’autre', () => {
    expect(RESERVES_MODELES.rappel.modeles.filter((m) => RESERVES_MODELES.urgence.modeles.includes(m))).toEqual([]);
    expect(modelesDeReserve('rappel').map((m) => m.libelle)).toEqual(['Rappel d’entretien', 'Relance — entretien à prévoir']);
    expect(modelesDeReserve('urgence').map((m) => m.libelle)).toEqual(['Entretien dépassé — urgence', '2e relance — entretien dépassé', 'Relance n°… — entretien toujours non justifié']);
    expect(modelesDeReserve(null)).toEqual([]);
  });
  it('« Date à renseigner » et « À jour » : aucun modèle, seul le message libre', () => {
    expect(reserveDeLigne({ echeances: [ech(1, null)] }, J)).toBeNull();
    expect(reserveDeLigne({ echeances: [ech(1, '2027-11-20', 'chaudiere', true)] }, J)).toBeNull();
  });
});

describe('🔴🔴 la bascule le jour de l’échéance', () => {
  it('le jour même de la date anniversaire : encore Rappels ; dès le lendemain (minuit) : Urgence', () => {
    expect(reserveDeLigne({ echeances: [ech(1, '2026-12-01')] }, '2026-12-01')).toBe('rappel');
    expect(reserveDeLigne({ echeances: [ech(1, '2026-12-01')] }, '2026-12-02')).toBe('urgence');
  });
});

describe('🔴🔴 le cas mixte (cas 10 : chaudière dépassée ET ramonage à venir)', () => {
  const l = { echeances: [ech(13, '2026-11-26'), ech(14, '2027-05-01', 'ramonage')] };
  it('la ligne est en « Entretien dépassé » : réserve Urgence', () => {
    expect(reserveDeLigne(l, J)).toBe('urgence');
  });
  it('l’Urgence ne cite QUE l’entretien dépassé — jamais le ramonage à venir dans le même mail', () => {
    expect(echeancesDuModele('depasse', l, J).map((e) => e.entretienId)).toEqual([13]);
    const t = texteModeleEntretien('depasse', { logement: '10 rue _TEST', echeances: echeancesDuModele('depasse', l, J), aujourdhui: J });
    expect(t.texte).toContain('— Chaudière : date limite dépassée depuis le 26/11/2026');
    expect(t.texte).not.toContain('Ramonage');
    expect(t.objet).toBe('URGENT — entretien non réalisé depuis le 26/11/2026 — Chaudière — 10 rue _TEST'); // la date dépassée rappelée ; 🔴 (lot G2) seul l'entretien dépassé cité
  });
});

describe('🔴🔴 le contrôle du serveur à l’envoi', () => {
  it('un modèle de l’autre réserve : REFUS, motif clair, brouillon conservé, la bonne réserve proposée ; le message libre passe toujours', () => {
    expect(refusModeleHorsReserve('rappel', 'urgence')).toBe('Le modèle « Rappel d’entretien » ne convient plus : la date anniversaire est maintenant dépassée. Le mail n’est pas envoyé ; votre brouillon est conservé — choisissez un modèle de la réserve « Urgence — date dépassée ».');
    expect(refusModeleHorsReserve('depasse_2', 'rappel')).toContain('« Rappels — date non dépassée »');
    expect(refusModeleHorsReserve('relance', null)).toContain('écrivez un message libre');
    expect(refusModeleHorsReserve('relance', 'rappel')).toBeNull();
    expect(refusModeleHorsReserve(null, null)).toBeNull();
    expect(refusModeleHorsReserve(null, 'urgence')).toBeNull();
  });
  it('la route d’envoi relit la réserve DU MOMENT (le bien, aujourd’hui) et refuse AVANT toute écriture', () => {
    const r = readFileSync('app/(admin)/api/admin/gestion/envois/route-logique.ts', 'utf8');
    const i = r.indexOf('const reserve = await reserveDuBien(entretien.lotId);');
    expect(i).toBeGreaterThan(r.indexOf('const entretien = marqueEntretien(corps.entretien);'));
    expect(i).toBeLessThan(r.indexOf('await noterMailEntretien({ lotId: entretien.lotId'));
    expect(r).toContain("if (horsReserve !== null) return Response.json({ erreur: horsReserve, code: 'invalide', reserve }, { status: 422 });");
    expect(readFileSync('app/lib/location/suiviEntretienRepo.ts', 'utf8')).toContain('for (const l of lignes) l.reserve = reserveDeLigne(l, aujourdhui);');
  });
});

describe('🔴 inchangés : le rappel automatique J-45 (réserve Rappels) et le lien de l’alerte (réserve Urgence, modèle du rang)', () => {
  it('J-45 : le modèle « Rappel d’entretien », de la réserve Rappels', () => {
    // 🔴 (03/12/2026) le modèle du premier mail est un réglage du suivi : « Rappel d'entretien » par défaut (sa version « (propriétaire) » pour un bien vacant)
    const src = readFileSync('app/lib/location/rappelEntretien.ts', 'utf8');
    expect(src).toContain("const cleM = cleModeleReglage('entretiens', r.modelePremier, l.pour === 'proprietaire' ? 'proprietaire' : 'locataire');");
    expect(src).toContain("const m = biblio === null ? texteModeleEntretien(cleM as CleModeleEntretien, { logement, echeances: dues, aujourdhui: jour })");
    expect([REGLAGES_PAR_DEFAUT.entretiens.modelePremier, cleModeleReglage('entretiens', 'rappel', 'proprietaire')]).toEqual(['rappel', 'p_rappel']);
    expect(RESERVES_MODELES.rappel.modeles).toContain('rappel');
  });
  it('le lien de l’alerte : le modèle du rang, toujours dans la réserve Urgence', () => {
    for (const rang of [1, 2, 3, 9]) expect(RESERVES_MODELES.urgence.modeles).toContain(modeleDuRang(rang));
  });
});

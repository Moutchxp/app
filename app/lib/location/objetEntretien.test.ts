import { describe, it, expect } from 'vitest';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 16h20) — LOT G2 : LES ENTRETIENS CONCERNÉS DANS L'OBJET DE CHAQUE MAIL DU SUIVI ═══════════════════════════════════════════════
 * « Entretien à prévoir — Chaudière — 4 rue _TEST Entretiens, 92300 LEVALLOIS-PERRET » ; deux : « Chaudière et Ramonage » ; trois et plus :
 * « Chaudière, Ramonage et Adoucisseur » ; un « Autre » sous le nom saisi ; seuls les entretiens CITÉS par le mail. PUR.
 */
const { texteModeleEntretien, echeancesDuModele, enumererEntretiens, nomsEntretiensObjet, MODELES_ENTRETIEN, MODELES_PROPRIETAIRE } = await import('./mailEntretien');
const { planAlertes, mailAlerteEntretien } = await import('./alerteEntretien');
const { planDuPassage } = await import('./rappelEntretien');

type Sorte = 'chaudiere' | 'ramonage' | 'autre';
const ech = (id: number, d: string, sorte: Sorte = 'chaudiere', nom: string | null = null) => ({ entretienId: id, sorte, nom, dateAnniversaire: d, periodiciteMois: 12, issueDUneRealisation: false });
const ADR = '4 rue _TEST Entretiens, 92300 LEVALLOIS-PERRET';
const J = '2026-12-01';

describe('🔴🔴 l’énumération', () => {
  it('un, deux, trois entretiens ; doublons retirés ; « Autre » sous son nom saisi', () => {
    expect(enumererEntretiens(['Chaudière'])).toBe('Chaudière');
    expect(enumererEntretiens(['Chaudière', 'Ramonage'])).toBe('Chaudière et Ramonage');
    expect(enumererEntretiens(['Chaudière', 'Ramonage', 'Adoucisseur'])).toBe('Chaudière, Ramonage et Adoucisseur');
    expect(enumererEntretiens(['Chaudière', 'Chaudière'])).toBe('Chaudière');
    expect(enumererEntretiens([])).toBe('');
    expect(nomsEntretiensObjet([ech(1, J), ech(2, J, 'ramonage'), ech(3, J, 'autre', 'Adoucisseur')])).toBe('Chaudière, Ramonage et Adoucisseur');
  });
});

describe('🔴🔴 l’objet, juste après le libellé', () => {
  it('l’exemple d’Arno : « Entretien à prévoir — Chaudière — 4 rue _TEST Entretiens, 92300 LEVALLOIS-PERRET »', () => {
    expect(texteModeleEntretien('rappel', { logement: ADR, echeances: [ech(1, '2027-01-10')], aujourdhui: J }).objet).toBe(`Entretien à prévoir — Chaudière — ${ADR}`);
    expect(texteModeleEntretien('rappel', { logement: ADR, echeances: [ech(1, '2027-01-10'), ech(2, '2027-01-12', 'ramonage')], aujourdhui: J }).objet)
      .toBe(`Entretien à prévoir — Chaudière et Ramonage — ${ADR}`);
    expect(texteModeleEntretien('rappel', { logement: ADR, echeances: [ech(1, '2027-01-10'), ech(2, '2027-01-12', 'ramonage'), ech(3, '2027-01-14', 'autre', 'Adoucisseur')], aujourdhui: J }).objet)
      .toBe(`Entretien à prévoir — Chaudière, Ramonage et Adoucisseur — ${ADR}`);
  });
  it('TOUS les modèles — locataire et propriétaire, les trois réserves — portent les entretiens cités, avant l’adresse', () => {
    const es = [ech(1, '2026-11-20'), ech(3, '2026-11-25', 'autre', '_TEST VMC')];
    for (const m of [...MODELES_ENTRETIEN, ...MODELES_PROPRIETAIRE]) {
      const o = texteModeleEntretien(m.cle, { logement: ADR, echeances: es, aujourdhui: J, rang: 3 }).objet;
      expect(o, m.cle).toMatch(/ — Chaudière et _TEST VMC — 4 rue _TEST Entretiens, 92300 LEVALLOIS-PERRET$/);
    }
    expect(texteModeleEntretien('appel_echange', { logement: ADR, echeances: [ech(1, '2026-11-20')], aujourdhui: J }).objet)
      .toBe(`Suite à notre échange téléphonique — entretien de votre logement — Chaudière — ${ADR}`);
    expect(texteModeleEntretien('p_depasse_2', { logement: ADR, echeances: [ech(1, '2026-11-15')], aujourdhui: J }).objet)
      .toBe(`2e RELANCE — entretien dépassé de 16 jours — Chaudière — ${ADR}`);
  });
  it('l’Urgence qui ne cite que la chaudière dépassée : « Chaudière » seule dans l’objet, jamais le ramonage à venir', () => {
    const l = { echeances: [ech(1, '2026-11-26'), ech(2, '2027-05-01', 'ramonage')] };
    const t = texteModeleEntretien('depasse', { logement: ADR, echeances: echeancesDuModele('depasse', l, J), aujourdhui: J });
    expect(t.objet).toBe(`URGENT — entretien non réalisé depuis le 26/11/2026 — Chaudière — ${ADR}`);
    expect(t.objet).not.toContain('Ramonage');
  });
  it('le rappel automatique J-45 : l’objet porte les entretiens du mail', () => {
    const ligne = { cle: '5-1', lotId: 5, lotCle: 'W5', logement: ADR, colocataires: [], realisations: [], echeances: [ech(1, '2027-01-10'), ech(2, '2027-01-12', 'ramonage')],
      locataire: { locataireId: 1, occupationId: 1, nom: '_TEST', emails: ['a@exemple.test'], entree: null, telephones: [] } };
    expect(planDuPassage([ligne], J, new Set()).rappels[0].objet).toBe(`Entretien à prévoir — Chaudière et Ramonage — ${ADR}`);
  });
  it('l’alerte interne : « Entretien dépassé — Chaudière et Ramonage — {adresse} — relance n°… » ; en recette « [RECETTE] » devant', () => {
    const ligne = { cle: '5-1', lotId: 5, lotCle: 'W5', logement: ADR, colocataires: [], realisations: [], echeances: [ech(1, '2026-11-20'), ech(2, '2026-11-24', 'ramonage'), ech(4, '2027-06-01', 'autre', '_TEST VMC')],
      locataire: { locataireId: 1, occupationId: 1, nom: '_TEST', emails: [], entree: null, telephones: [] } };
    const a = planAlertes([ligne], J, new Set())[0];
    const h = { mails: [], appels: [], alertes: [] };
    expect(mailAlerteEntretien(a, { base: 'https://x', recette: false, historique: h }).objet).toBe(`Entretien dépassé — Chaudière et Ramonage — ${ADR} — relance n°1`);
    expect(mailAlerteEntretien(a, { base: 'https://x', recette: true, historique: h }).objet).toBe(`[RECETTE] Entretien dépassé — Chaudière et Ramonage — ${ADR} — relance n°1`);
  });
});

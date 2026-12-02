import { describe, expect, it } from 'vitest';
import { correspond, lignesCorrespondantes, memeProprietaire, motifCorrespondance, phraseCorrespondance, type BailRepere, type LigneHistorique } from './ligneCorrespondante';

/**
 * ══ 🔴🔴 (Arno, 02/12/2026, 15h10 ; 15h19 : « a ») LE BAIL 542 ET LA LIGNE 847 — une ligne du Suivi qui SEMBLE être celle d'un bail : même locataire, mois de
 * l'entrée ± 1, même total HT à 0,01 € près, même propriétaire (son nom dans le libellé, sans casse ni accents ; libellé vide : ignoré) ; une ligne sans bien
 * ni adresse est admise, une ligne qui porte un bien doit porter celui du bail. Jamais automatique. ══
 */
const BAIL_542: BailRepere = { bailId: 542, lotId: 356, adresse: '28 Avenue Marceau 92400 Courbevoie', entree: '2026-10-10', totalHt: 425.66,
  proprietaires: [{ id: 143, nom: 'Marie JEULIN', nomFamille: 'JEULIN' }], locataires: [{ id: 531, nom: 'Stéphanie PIEULHET' }] };
const L847: LigneHistorique = { id: 847, lotId: null, adresse: null, proprietaireId: null, locataireId: null, libelleProprietaire: 'JEULIN', libelleLocataire: 'PIEULHET',
  dateSignature: '2026-10-01', totalHt: 425.66 };

describe('🔴🔴 la correspondance', () => {
  it('le cas réel : la ligne 847 (sans bien, « JEULIN / PIEULHET », octobre 2026, 425,66 € HT) correspond au bail 542 — et la phrase du bloc 4', () => {
    expect(correspond(BAIL_542, L847)).toBe(true);
    const c = lignesCorrespondantes(BAIL_542, [L847], new Set());
    expect(c).toEqual([{ id: 847, mois: 'octobre 2026', proprietaire: 'JEULIN', locataire: 'PIEULHET', totalHt: 425.66, dateSignature: '2026-10-01' }]);
    expect(phraseCorrespondance(c[0])).toBe('Une ligne du Suivi semble correspondre à ce bail : octobre 2026 — JEULIN / PIEULHET — 425,66 € HT');
  });
  it('absente : un autre locataire, un autre propriétaire, deux mois d’écart, 0,02 € de différence, un autre bien, pas de formulaire', () => {
    expect(correspond(BAIL_542, { ...L847, libelleLocataire: 'RAJAMANI' })).toBe(false);
    expect(correspond(BAIL_542, { ...L847, libelleProprietaire: 'CAUCHY 326' })).toBe(false);
    expect(correspond(BAIL_542, { ...L847, dateSignature: '2026-12-01' })).toBe(false);
    expect(correspond(BAIL_542, { ...L847, totalHt: 425.68 })).toBe(false);
    expect(correspond(BAIL_542, { ...L847, lotId: 999 })).toBe(false);
    expect(correspond({ ...BAIL_542, totalHt: null }, L847)).toBe(false);
  });
  it('les tolérances d’Arno : mois ± 1, 0,01 € près, le même bien porté, la casse et les accents, un libellé propriétaire vide ignoré', () => {
    expect(correspond(BAIL_542, { ...L847, dateSignature: '2026-09-01' })).toBe(true);
    expect(correspond(BAIL_542, { ...L847, dateSignature: '2026-11-30' })).toBe(true);
    expect(correspond(BAIL_542, { ...L847, totalHt: 425.67 })).toBe(true);
    expect(correspond(BAIL_542, { ...L847, lotId: 356 })).toBe(true);
    expect(correspond(BAIL_542, { ...L847, libelleProprietaire: 'Mme jéulin (Courbevoie)' })).toBe(true);
    expect(correspond(BAIL_542, { ...L847, libelleProprietaire: '' })).toBe(true);
    expect(memeProprietaire('', null, BAIL_542.proprietaires)).toBe(true);
    expect(memeProprietaire('DUPONT', 143, BAIL_542.proprietaires)).toBe(true);
  });
  it('ambiguë : deux lignes correspondent — TOUTES proposées, aucune choisie d’office ; une ligne écartée ne l’est plus', () => {
    const autre = { ...L847, id: 900, dateSignature: '2026-11-01' };
    const c = lignesCorrespondantes(BAIL_542, [autre, L847], new Set());
    expect(c.map((x) => x.id)).toEqual([847, 900]);
    expect(motifCorrespondance(c)).toContain('2 lignes du Suivi semblent correspondre à ce bail');
    expect(lignesCorrespondantes(BAIL_542, [autre, L847], new Set([847])).map((x) => x.id)).toEqual([900]);
    expect(motifCorrespondance([c[0]])).toContain('aucune nouvelle ligne n’est créée tant qu’elle n’est pas écartée');
  });
});

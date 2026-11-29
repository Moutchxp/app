import { describe, expect, it } from 'vitest';
import { abregerBien, BIEN_A_RENSEIGNER, ligneAdresseProprietairesBien, resumeAbreges, type BienAAbreger } from './abregeBien';

/** 🔴 (Arno, 29/11/2026, 14h16, point 3) « adresse · propriétaires · bien », le bien abrégé — une seule fonction, partagée. */
const B = (o: Partial<BienAAbreger>): BienAAbreger => ({ categorie: null, typeLogement: null, nombrePieces: null, meuble: null, nature: null, typeBien: null, ...o });

describe('le bien en abrégé', () => {
  it('appartement → « Appart » + type ; Type 1 ou studio → « Studio » (import WIPPIMMO comme Location)', () => {
    expect(abregerBien(B({ nature: 'Appartement', typeBien: 'Type 2' }))).toBe('Appart T2');
    expect(abregerBien(B({ nature: 'Appartement', typeBien: 'Type 3' }))).toBe('Appart T3');
    expect(abregerBien(B({ nature: 'Appartement', typeBien: 'Type 4' }))).toBe('Appart T4');
    expect(abregerBien(B({ nature: 'Appartement', typeBien: 'Type 1' }))).toBe('Studio');
    expect(abregerBien(B({ nature: 'Appartement', typeBien: 'Studio' }))).toBe('Studio');
    expect(abregerBien(B({ nature: 'Appartement' }))).toBe('Appart');
    expect(abregerBien(B({ categorie: 'logement', typeLogement: 'appartement', nombrePieces: 3 }))).toBe('Appart T3');
    expect(abregerBien(B({ categorie: 'logement', typeLogement: 'appartement', nombrePieces: 1 }))).toBe('Studio');
    expect(abregerBien(B({ categorie: 'logement', typeLogement: 'studio' }))).toBe('Studio');
    // la Location d'abord : ses pièces l'emportent sur le « Type N » importé
    expect(abregerBien(B({ categorie: 'logement', typeLogement: 'appartement', nombrePieces: 2, nature: 'Appartement', typeBien: 'Type 4' }))).toBe('Appart T2');
  });
  it('parking → « Pk » ; 🔴 (décision d’Arno, 29/11/2026, (2)) garage et box gardent leur nom ; cave, maison, local → « Cave », « Maison », « Local »', () => {
    expect(abregerBien(B({ nature: 'Parking' }))).toBe('Pk');
    expect(abregerBien(B({ categorie: 'parking' }))).toBe('Pk');
    expect(abregerBien(B({ categorie: 'parking', parkingType: 'place_simple' }))).toBe('Pk');
    expect(abregerBien(B({ categorie: 'parking', parkingType: 'place_double' }))).toBe('Pk');
    expect(abregerBien(B({ categorie: 'parking', parkingType: 'box_simple' }))).toBe('Box');
    expect(abregerBien(B({ categorie: 'parking', parkingType: 'box_double' }))).toBe('Box');
    expect(abregerBien(B({ categorie: 'box' }))).toBe('Box');
    expect(abregerBien(B({ nature: 'Box' }))).toBe('Box');
    expect(abregerBien(B({ nature: 'Box', typeBien: 'Garage' }))).toBe('Box');
    expect(abregerBien(B({ nature: 'Garage' }))).toBe('Garage');
    expect(abregerBien(B({ nature: 'Garage', typeBien: 'Garage' }))).toBe('Garage');
    expect(abregerBien(B({ nature: 'Parking', typeBien: 'Garage' }))).toBe('Garage');
    expect(abregerBien(B({ categorie: 'cave' }))).toBe('Cave');
    expect(abregerBien(B({ nature: 'Maison', typeBien: 'Type 6' }))).toBe('Maison');
    expect(abregerBien(B({ categorie: 'logement', typeLogement: 'maison', nombrePieces: 5 }))).toBe('Maison');
    expect(abregerBien(B({ nature: 'Local commercial' }))).toBe('Local');
    expect(abregerBien(B({ categorie: 'local', nombrePieces: 4 }))).toBe('Local');
  });
  it('« meublé » à la fin si meublé', () => {
    expect(abregerBien(B({ nature: 'Appartement meublé', typeBien: 'Studio' }))).toBe('Studio meublé');
    expect(abregerBien(B({ nature: 'Appartement meublé', typeBien: 'Type 1' }))).toBe('Studio meublé');
    expect(abregerBien(B({ nature: 'Appartement meublé', typeBien: 'Type 3' }))).toBe('Appart T3 meublé');
    expect(abregerBien(B({ categorie: 'logement', typeLogement: 'appartement', nombrePieces: 2, meuble: true }))).toBe('Appart T2 meublé');
    // la Location dit « non meublé » : elle l'emporte sur l'import
    expect(abregerBien(B({ categorie: 'logement', typeLogement: 'appartement', nombrePieces: 2, meuble: false, nature: 'Appartement meublé' }))).toBe('Appart T2');
  });
  it('type inconnu → « À renseigner »', () => {
    expect(abregerBien(B({}))).toBe(BIEN_A_RENSEIGNER);
    expect(BIEN_A_RENSEIGNER).toBe('À renseigner');
    expect(abregerBien(B({ nature: 'A renseigner' }))).toBe('À renseigner');
    expect(abregerBien(B({ categorie: 'logement' }))).toBe('À renseigner');
    expect(abregerBien(B({ categorie: 'logement', meuble: true }))).toBe('À renseigner');
    // « A renseigner » importé mais le type est là : on le dit
    expect(abregerBien(B({ nature: 'A renseigner', typeBien: 'Studio' }))).toBe('Studio');
  });
  it('plusieurs lots du même type → « (x) » juste derrière ; un seul : pas de nombre', () => {
    expect(resumeAbreges(['Cave', 'Pk', 'Pk'])).toBe('Cave, Pk (2)');
    expect(resumeAbreges(['Pk', 'Cave', 'Pk'])).toBe('Pk (2), Cave');
    expect(resumeAbreges(['Cave'])).toBe('Cave');
    expect(resumeAbreges([])).toBe('');
  });
  it('la ligne : adresse — propriétaires — bien (17h16 : « — », était « · ») ; ce qui manque ne laisse pas de séparateur vide', () => {
    expect(ligneAdresseProprietairesBien('12 rue des Lilas, Puteaux', 'DUPONT Jean', 'Appart T3')).toBe('12 rue des Lilas, Puteaux — DUPONT Jean — Appart T3');
    expect(ligneAdresseProprietairesBien('12 rue des Lilas, Puteaux', null, 'Pk')).toBe('12 rue des Lilas, Puteaux — Pk');
  });
});

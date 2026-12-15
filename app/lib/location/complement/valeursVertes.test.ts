import { describe, expect, it } from 'vitest';
import { lignesResume } from '../resumeBienLignes';
import type { ResumeBien } from '../resumeBienRepo';
import { DPE_NON_SOUMIS } from '../bienComplet';
import { ligneVerte, lignesVertes, memeValeur, partiesDuBloc, valeursValidees, type ValeurDuProprietaire } from './valeursVertes';

/**
 * 🔴🔴 Arno (15/12/2026, 22h41) — « écrire en vert toutes les informations qui sont arrivées depuis le formulaire propriétaire et enregistrées dans le résumé
 * des caractéristiques ». Une ligne est verte quand ce qu'elle AFFICHE est égal à la valeur VALIDÉE ; modifiée depuis par l'agence, elle redevient normale.
 */
const valide = (cle: string, brute: unknown, decideLe = '2026-12-05 13:49:00+01'): ValeurDuProprietaire => ({ cle, etat: 'recu', prisEnCompte: true, brute, decideLe });

const LOGEMENT: ResumeBien = {
  caracteristiques: { famille: 'Logement', type: 'Appartement', meuble: false, nombrePieces: 3, etage: '4', porte: '3253', batiment: null, escalier: 'B', numLotCopro: '12',
    surfaceHabitableM2: null, surfaceCarrezM2: 45, surfaceExterieureM2: null, surfaceM2: null, idFiscal: '921234567890', annexes: [], familleCle: 'logement',
    typeLogement: 'Appartement', typeLocal: null, parkingSituation: null, parkingType: null, epoqueConstruction: '1949 – 1974', chauffage: 'Collectif', annexesDetail: [] },
  situation: { batiment: null, escalier: 'B', etage: '4', porte: '3253', precisionAcces: null, ascenseur: true, digicode: true, digicodeCode: '52a96' },
  copropriete: { numLotCopro: '12', syndic: { id: 31, nom: 'Cabinet Martin' }, derniereAg: '2026-06-15', agApplicable: true },
  dpe: { classe: 'D', nonSoumis: false, date: '2026-12-02', assurancePno: true, pnoDateAnniversaire: '2027-03-15' },
  gestion: { enGestionBien: true, zone: 'tendue', bareme: null, entretienAPrevoir: null, entretiens: [] },
  location: { statut: 'libre', locataires: [], entree: null, loyer: null, loyerSource: null, depot: null, prelevement: null },
};
const lrDe = (r: ResumeBien, imp: { nature?: string | null; typeBien?: string | null; surfaceM2?: number | null } = {}) => {
  const c = r.caracteristiques;
  return lignesResume({ nature: imp.nature ?? null, typeBien: imp.typeBien ?? null, surfaceM2: imp.surfaceM2 ?? null }, { famille: c.famille, familleCle: c.familleCle ?? null,
    type: c.type, meuble: c.meuble, nombrePieces: c.nombrePieces, surfaceHabitableM2: c.surfaceHabitableM2, surfaceCarrezM2: c.surfaceCarrezM2,
    surfaceExterieureM2: c.surfaceExterieureM2, surfaceM2: c.surfaceM2 });
};
const vertes = (r: ResumeBien, valeurs: ValeurDuProprietaire[], imp = {}) => {
  const v = valeursValidees(valeurs);
  return [...lignesVertes(v, partiesDuBloc(r, lrDe(r, imp), v.keys()))].sort();
};

describe('les valeurs VALIDÉES du formulaire', () => {
  it('seulement celles validées (reçues ET validées) ; à valider, proposées, refusées, sans valeur : aucune', () => {
    const v = valeursValidees([valide('etage', '4'), { cle: 'porte', etat: 'recu', prisEnCompte: false, brute: '12' }, { cle: 'numLotCopro', etat: 'propose', prisEnCompte: false, brute: '8' },
      { cle: 'idFiscal', etat: 'refuse', prisEnCompte: false, brute: 'x' }, valide('chauffage', null), { cle: 'meuble', etat: 'recu', prisEnCompte: true }]);
    expect([...v]).toEqual([['etage', '4']]);
  });
  it('la validation la plus récente d’une rubrique l’emporte (deux demandes successives)', () => {
    const v = valeursValidees([valide('etage', '3', '2026-12-05 10:00:00+01'), valide('etage', '4', '2026-12-14 09:00:00+01'), valide('etage', '2', '2026-12-10 09:00:00+01')]);
    expect(v.get('etage')).toBe('4');
  });
});

describe('la même valeur, selon le type de la rubrique', () => {
  it('nombre, entier, oui / non, date, texte (espaces et casse ignorés), liste (valeur ou libellé)', () => {
    expect(memeValeur('surfaceCarrezM2', 45, 45)).toBe(true);
    expect(memeValeur('surfaceCarrezM2', 45.5, 45)).toBe(false);
    expect(memeValeur('nombrePieces', 3, '3')).toBe(true);
    expect(memeValeur('ascenseur', true, true)).toBe(true);
    expect(memeValeur('ascenseur', false, true)).toBe(false);
    expect(memeValeur('dpeDate', '2026-12-02', '2026-12-02')).toBe(true);
    expect(memeValeur('dpeDate', '2026-12-03', '2026-12-02')).toBe(false);
    expect(memeValeur('porte', ' 12 b ', '12  B')).toBe(true);
    expect(memeValeur('typeLogement', 'Appartement', 'appartement')).toBe(true);
    expect(memeValeur('dpeClasse', DPE_NON_SOUMIS, DPE_NON_SOUMIS)).toBe(true);
    expect(memeValeur('digicode_commun', '52a96', '52A96')).toBe(true);
  });
  it('rien d’affiché, ou rien de donné : jamais la même valeur', () => {
    expect(memeValeur('etage', null, '4')).toBe(false);
    expect(memeValeur('etage', '', '')).toBe(false);
    expect(memeValeur('etage', '4', null)).toBe(false);
  });
  it('le syndic : le nom de notre annuaire « identique » au nom donné (la règle de la validation)', () => {
    expect(memeValeur('syndic', 'Cabinet Martin', 'CABINET MARTIN')).toBe(true);
    expect(memeValeur('syndic', 'Cabinet Martin', 'Foncia')).toBe(false);
  });
  it('une ligne de plusieurs parties : verte seulement si TOUTES ses parties affichées le sont', () => {
    const v = new Map<string, unknown>([['dpeClasse', 'D']]);
    expect(ligneVerte(v, [{ cles: ['dpeClasse'], affichee: 'D' }, { cles: ['dpeDate'], affichee: '2026-12-02' }])).toBe(false);
    expect(ligneVerte(v, [{ cles: ['dpeClasse'], affichee: 'D' }, { cles: ['dpeDate'], affichee: null }])).toBe(true);
    expect(ligneVerte(v, [{ cles: ['dpeDate'], affichee: null }])).toBe(false);
  });
});

describe('les lignes vertes du bloc « Caractéristiques »', () => {
  it('le cas du bien 613 de la recette : la surface Carrez (résumé) et le DPE classe + date (détail) — rien d’autre', () => {
    expect(vertes(LOGEMENT, [valide('surfaceCarrezM2', 45), valide('dpeClasse', 'D'), valide('dpeDate', '2026-12-02'), valide('copropriete', true), valide('prenom', 'Arnaud')]))
      .toEqual(['dpe', 'surface-carrez']);
  });
  it('🔴 modifiée par l’agence depuis la validation : la ligne redevient normale (les autres restent vertes)', () => {
    const modifiee = { ...LOGEMENT, caracteristiques: { ...LOGEMENT.caracteristiques, surfaceCarrezM2: 46 } };
    expect(vertes(modifiee, [valide('surfaceCarrezM2', 45), valide('dpeClasse', 'D'), valide('dpeDate', '2026-12-02')])).toEqual(['dpe']);
    const dateChangee = { ...LOGEMENT, dpe: { ...LOGEMENT.dpe!, date: '2026-12-09' } };
    expect(vertes(dateChangee, [valide('dpeClasse', 'D'), valide('dpeDate', '2026-12-02')])).toEqual([]);
  });
  it('toutes les lignes que le formulaire peut remplir', () => {
    expect(vertes(LOGEMENT, [valide('typeLogement', 'appartement'), valide('meuble', false), valide('nombrePieces', 3), valide('etage', '4'), valide('porte', '3253'),
      valide('escalier', 'B'), valide('ascenseur', true), valide('digicode_commun', '52A96'), valide('numLotCopro', '12'), valide('idFiscal', '921234567890'),
      valide('syndic', 'CABINET MARTIN'), valide('agoDerniere', '2026-06-15'), valide('epoqueConstruction', '1949 – 1974'), valide('chauffage', 'Collectif')]))
      .toEqual(['ascenseur', 'batiment', 'chauffage', 'derniere-ag', 'digicode', 'epoque', 'etage', 'id-fiscal', 'lot-copro', 'meuble', 'pieces', 'porte', 'syndic', 'type']);
  });
  it('les rubriques que le bloc n’affiche pas ne colorent rien (PNO, taxe foncière, coordonnées, copropriété oui / non)', () => {
    expect(vertes(LOGEMENT, [valide('assurancePno', true), valide('pnoDateAnniversaire', '2027-03-15'), valide('taxeFonciereMontant', 1234), valide('prenom', 'Arnaud'),
      valide('copropriete', true)])).toEqual([]);
  });
  it('une ligne lue dans l’import WIPPIMMO (la Location ne dit rien) n’est jamais verte', () => {
    const sansLocation = { ...LOGEMENT, caracteristiques: { ...LOGEMENT.caracteristiques, type: null, typeLogement: null, nombrePieces: null, surfaceHabitableM2: null } };
    // l'import affiche « T3 » → 3 pièces et 64 m² : égaux à ce que le propriétaire a dit, mais ce n'est pas sa valeur qui est affichée
    expect(vertes(sansLocation, [valide('nombrePieces', 3), valide('surfaceHabitableM2', 64), valide('typeLogement', 'appartement')], { nature: 'Appartement', typeBien: 'T3', surfaceM2: 64 }))
      .toEqual([]);
  });
  it('le bâtiment l’emporte sur l’ancien escalier : la ligne suit ce qu’elle affiche', () => {
    const avecBatiment = { ...LOGEMENT, situation: { ...LOGEMENT.situation!, batiment: 'A' } };
    expect(vertes(avecBatiment, [valide('escalier', 'B')])).toEqual([]);
    expect(vertes(avecBatiment, [valide('batiment', 'a')])).toEqual(['batiment']);
  });
  it('un PARKING : le n° de place (résumé), sa surface, son type · situation (les deux parties) ; jamais de DPE', () => {
    const parking: ResumeBien = { ...LOGEMENT, caracteristiques: { ...LOGEMENT.caracteristiques, famille: 'Parking', familleCle: 'parking', type: 'Box fermé · Intérieur',
      typeLogement: null, parkingType: 'Box fermé', parkingSituation: 'Intérieur', meuble: null, nombrePieces: null, surfaceCarrezM2: null, surfaceM2: 19 },
    situation: { ...LOGEMENT.situation!, porte: 'P12' } };
    expect(vertes(parking, [valide('surfaceM2', 19), valide('numeroPlace', 'p12'), valide('dpeClasse', 'D')])).toEqual(['porte', 'surface-parking']);
    expect(vertes(parking, [valide('parkingType', 'box')])).toEqual([]);
  });
  it('« Non soumis » au DPE', () => {
    const ns = { ...LOGEMENT, dpe: { ...LOGEMENT.dpe!, classe: null, nonSoumis: true, date: null } };
    expect(vertes(ns, [valide('dpeClasse', DPE_NON_SOUMIS)])).toEqual(['dpe']);
  });
  it('aucune valeur validée : aucune ligne verte', () => {
    expect(vertes(LOGEMENT, [])).toEqual([]);
  });
});

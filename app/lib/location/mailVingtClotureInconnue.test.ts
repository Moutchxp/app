import { describe, expect, it } from 'vitest';
import {
  demandeDuModele, libelleModele, MODELES_DE_DEMANDE, MODELES_DERNIERE_AGO, MODELES_PROCHAINE_AGO, MODELES_VINGT, modelesProposes, texteModeleVingt,
  type CleModeleVingt, type DonneesModeleVingt, type InfosADemander,
} from './mailVingtPourcent';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026, 15h29) LA DATE DE CLÔTURE DEMANDÉE SEULEMENT SI ELLE EST INCONNUE — ANCIENS ET NOUVEAUX MODÈLES ═══════════════════════════════
 * « … la date anniversaire de clôture des comptes de copropriété (attention, pour cette dernière information ne demander que si cette information n'est pas
 * déjà connue dans notre système ; si on a déjà cette information, ne pas proposer de message pré-rempli qui demande cette information ; faire la même
 * chose pour les messages pré-remplis déjà existants). Ainsi le système manage les messages pré-remplis en fonction des informations réellement manquantes.
 * Cette fonction ne concerne que l'information sur la date anniversaire de clôture des comptes ; pour les demandes de dernière AGO et d'AGO à venir, laisser
 * le choix à l'utilisateur. » — la matrice : clôture connue / inconnue × chaque modèle de demande (× l'AGO officielle connue ou non, qui ne change rien) ;
 * copropriété nommée / sans nom ; 1 et 2 copropriétaires ; bien sans copropriété. Rien d'inventé.
 */
const D: DonneesModeleVingt = {
  logement: '7 avenue de l’Union, 92600 Asnières-sur-Seine', coproNom: 'Les Tilleuls', coproAdresse: '5 rue des Tilleuls, 92600 Asnières-sur-Seine',
  numLots: ['12'], batiment: null, etage: null, exercice: '2026-12-31', ago: null, dateSortie: '2026-04-30', locataires: ['Léa MARTIN'],
  proprietaires: ['M. Paul DUPONT'],
};
const CLOTURE = /clôture|date d’arrêté/;
const DEUX = ['M. Paul DUPONT', 'Mme Anne DUPONT'];
const etats = (cloture: boolean): InfosADemander[] => [{ ago: true, cloture }, { ago: false, cloture }]; // l'AGO manque / l'AGO officielle est connue

describe('🔴🔴 clôture INCONNUE × chaque modèle de demande : demandée dans le titre, l’objet et le texte', () => {
  for (const cle of MODELES_DE_DEMANDE) {
    it(cle, () => {
      for (const i of etats(true)) {
        const t = texteModeleVingt(cle, { ...D, demander: i });
        expect(libelleModele(cle, i)).toBe(`${MODELES_VINGT.find((m) => m.cle === cle)!.libelle} et date de clôture des comptes`);
        expect(t.objet).toMatch(/^Date de la (prochaine|dernière) AGO et date de clôture des comptes — /);
        expect(t.texte).toContain('la date de clôture des comptes (date d’arrêté de l’exercice) de la copropriété');
        expect(demandeDuModele(cle, i)).toContain('cloture');
      }
    });
  }
});

describe('🔴🔴 clôture CONNUE × chaque modèle de demande : nulle part (titre, objet, texte, marque) ; le modèle reste', () => {
  for (const cle of MODELES_DE_DEMANDE) {
    it(cle, () => {
      for (const i of etats(false)) {
        const t = texteModeleVingt(cle, { ...D, demander: i });
        expect(libelleModele(cle, i)).toBe(MODELES_VINGT.find((m) => m.cle === cle)!.libelle);
        expect(t.objet).not.toMatch(CLOTURE);
        expect(t.texte).not.toMatch(CLOTURE);
        expect(demandeDuModele(cle, i)).not.toContain('cloture');
        expect(modelesProposes(i).map((m) => m.cle)).toContain(cle);
      }
    });
  }
});

describe('🔴🔴 l’AGO, dernière ou prochaine : le choix de l’utilisateur (ce qu’on sait d’elle ne change ni la liste, ni le titre, ni le texte)', () => {
  it('les sept modèles, dans tous les cas ; le même texte que l’AGO officielle soit connue ou non', () => {
    for (const i of [...etats(true), ...etats(false)]) expect(modelesProposes(i).map((m) => m.cle)).toEqual(MODELES_VINGT.map((m) => m.cle));
    for (const cle of MODELES_DE_DEMANDE) {
      for (const cloture of [true, false]) {
        expect(texteModeleVingt(cle, { ...D, demander: { ago: false, cloture } })).toEqual(texteModeleVingt(cle, { ...D, demander: { ago: true, cloture } }));
        expect(libelleModele(cle, { ago: false, cloture })).toBe(libelleModele(cle, { ago: true, cloture }));
      }
    }
  });
  it('« prochaine AGO » demande toujours la prochaine AGO ; « dernière AGO » demande la dernière tenue, puis si la prochaine est connue', () => {
    for (const cle of MODELES_PROCHAINE_AGO) {
      for (const i of [...etats(true), ...etats(false)]) {
        const t = texteModeleVingt(cle, { ...D, demander: i });
        expect(t.objet).toMatch(/^Date de la prochaine AGO/);
        expect(t.texte).toContain('la date de la prochaine assemblée générale ordinaire');
        expect(demandeDuModele(cle, i)[0]).toBe('ago');
      }
    }
    for (const cle of MODELES_DERNIERE_AGO) {
      for (const i of [...etats(true), ...etats(false)]) {
        const t = texteModeleVingt(cle, { ...D, demander: i });
        expect(t.objet).toMatch(/^Date de la dernière AGO/);
        expect(t.texte).toContain('la date de la dernière assemblée générale ordinaire qui s’est tenue pour cette copropriété');
        expect(t.texte).toMatch(/connaissance de la date de la prochaine assemblée générale ordinaire/);
        expect(demandeDuModele(cle, i)).not.toContain('ago');
      }
    }
  });
});

describe('🔴🔴 copropriété nommée / sans nom ; 1 et 2 copropriétaires — chaque modèle de demande, clôture connue puis inconnue', () => {
  const nomme = (cle: CleModeleVingt, cloture: boolean, autre: Partial<DonneesModeleVingt> = {}) => texteModeleVingt(cle, { ...D, ...autre, demander: { ago: true, cloture } }).texte;
  it('« prochaine AGO » : le nom de la résidence s’il est saisi, sinon « dans cet immeuble » / « de la copropriété »', () => {
    for (const cloture of [true, false]) {
      for (const cle of ['syndic', 'syndic_copie'] as const) {
        expect(nomme(cle, cloture)).toContain('pour le compte de notre client M. Paul DUPONT, copropriétaire dans la résidence Les Tilleuls, dont vous êtes le syndic.');
        expect(nomme(cle, cloture, { coproNom: null })).toContain('pour le compte de notre client M. Paul DUPONT, copropriétaire dans cet immeuble, dont vous êtes le syndic.');
        expect(nomme(cle, cloture, { proprietaires: DEUX })).toContain('pour le compte de nos clients M. Paul DUPONT et Mme Anne DUPONT, copropriétaires dans la résidence Les Tilleuls');
        expect(nomme(cle, cloture, { proprietaires: DEUX })).toContain('dépôt de garantie de leur ancien locataire');
      }
      expect(nomme('proprietaire', cloture)).toContain('par l’assemblée générale de la copropriété Les Tilleuls.');
      expect(nomme('proprietaire', cloture, { coproNom: null })).toContain('par l’assemblée générale de la copropriété.');
    }
    expect(nomme('syndic_copie', false, { proprietaires: DEUX })).toContain('M. Paul DUPONT et Mme Anne DUPONT, propriétaires, sont en copie de ce mail.');
    expect(nomme('syndic_copie', true)).toContain('M. Paul DUPONT, propriétaire, est en copie de ce mail.');
  });
  it('« dernière AGO » : l’adresse de la copropriété, avec son nom s’il est saisi', () => {
    for (const cloture of [true, false]) {
      for (const cle of ['syndic_derniere', 'syndic_copie_derniere'] as const) {
        expect(nomme(cle, cloture)).toContain('pour le compte de notre client M. Paul DUPONT, copropriétaire de la résidence Les Tilleuls, située 5 rue des Tilleuls, 92600 Asnières-sur-Seine, dont vous êtes le syndic.');
        expect(nomme(cle, cloture, { coproNom: null })).toContain('pour le compte de notre client M. Paul DUPONT, copropriétaire de la copropriété située 5 rue des Tilleuls, 92600 Asnières-sur-Seine, dont vous êtes le syndic.');
        expect(nomme(cle, cloture, { proprietaires: DEUX })).toContain('pour le compte de nos clients M. Paul DUPONT et Mme Anne DUPONT, copropriétaires de la résidence Les Tilleuls');
      }
      expect(nomme('proprietaire_derniere', cloture)).toContain('par l’assemblée générale de la résidence Les Tilleuls, située 5 rue des Tilleuls, 92600 Asnières-sur-Seine.');
      expect(nomme('proprietaire_derniere', cloture, { coproNom: null })).toContain('par l’assemblée générale de la copropriété située 5 rue des Tilleuls, 92600 Asnières-sur-Seine.');
    }
  });
});

describe('🔴🔴 bien sans copropriété : les mêmes règles, avec l’adresse du bien', () => {
  const SANS: Partial<DonneesModeleVingt> = { coproNom: null, coproAdresse: null };
  it('chaque modèle de demande : l’adresse du bien dans l’objet ; la clôture (inconnue sans copropriété) demandée, et seulement si elle manque', () => {
    for (const cle of MODELES_DE_DEMANDE) {
      const inconnue = texteModeleVingt(cle, { ...D, ...SANS, demander: { ago: true, cloture: true } });
      const connue = texteModeleVingt(cle, { ...D, ...SANS, demander: { ago: true, cloture: false } });
      expect(inconnue.objet).toMatch(/ et date de clôture des comptes — 7 avenue de l’Union, 92600 Asnières-sur-Seine$/);
      expect(connue.objet).toMatch(/AGO — 7 avenue de l’Union, 92600 Asnières-sur-Seine$/);
      expect(connue.texte).not.toMatch(CLOTURE);
      for (const t of [inconnue.texte, connue.texte]) {
        expect(t).not.toContain('Les Tilleuls');
        expect(t).not.toMatch(/undefined|null|\[à compléter\]/);
      }
    }
    expect(texteModeleVingt('syndic_derniere', { ...D, ...SANS, demander: { ago: true, cloture: false } }).texte)
      .toContain('copropriétaire de la copropriété située 7 avenue de l’Union, 92600 Asnières-sur-Seine, dont vous êtes le syndic.');
    expect(texteModeleVingt('syndic', { ...D, ...SANS, demander: { ago: true, cloture: false } }).texte)
      .toContain('gestionnaire du lot n° 12 situé 7 avenue de l’Union, 92600 Asnières-sur-Seine, pour le compte de notre client M. Paul DUPONT, copropriétaire dans cet immeuble');
  });
});

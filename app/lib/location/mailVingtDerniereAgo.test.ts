import { describe, expect, it } from 'vitest';
import {
  demandeDuModele, destinatairesModeleVingt, libelleModele, marqueVingtPourcent, MODELES_DE_DEMANDE, MODELES_DERNIERE_AGO, MODELES_VINGT, modelesProposes, texteModeleVingt,
  type DonneesModeleVingt,
} from './mailVingtPourcent';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026, 15h29) LES TROIS MODÈLES « DERNIÈRE AGO » ═════════════════════════════════════════════════════════════════════════════════════════
 * « Je voudrais que tu rajoutes dans la bibliothèque des e-mails pré-remplis 3 nouveaux modèles qui demandent uniquement la date de la dernière AGO
 * (assemblée générale ordinaire) qui s'est tenue pour cette copropriété (reprendre l'adresse de la copropriété et son identité si elle a été saisie, ainsi
 * que le nom du ou des propriétaires au nom duquel on fait cette demande) ; on peut aussi demander s'ils ont connaissance de la prochaine AGO et aussi la
 * date anniversaire de clôture des comptes de copropriété (attention, pour cette dernière information ne demander que si cette information n'est pas déjà
 * connue dans notre système […]). » — clôture connue / inconnue × chaque modèle ; copropriété nommée / sans nom ; 1 et 2 copropriétaires ; bien sans
 * copropriété ; rien d'inventé.
 */
const CONNUE = { ago: true, cloture: false };
const INCONNUE = { ago: true, cloture: true };
const D: DonneesModeleVingt = {
  logement: '7 avenue de l’Union, 92600 Asnières-sur-Seine', coproNom: 'Les Tilleuls', coproAdresse: '5 rue des Tilleuls, 92600 Asnières-sur-Seine',
  numLots: ['12'], batiment: 'A', etage: '3', exercice: null, ago: null, dateSortie: '2026-04-30', locataires: ['Léa MARTIN'],
  proprietaires: ['M. Paul DUPONT'], demander: CONNUE,
};

describe('🔴🔴 les titres : « … — date de la dernière AGO », et « et date de clôture des comptes » seulement si elle est inconnue', () => {
  it('les trois, rangés après les « prochaine AGO » ; clôture connue, puis inconnue', () => {
    expect(MODELES_VINGT.map((m) => m.cle)).toEqual(['syndic', 'proprietaire', 'syndic_copie', 'syndic_derniere', 'proprietaire_derniere', 'syndic_copie_derniere', 'locataire']);
    expect(MODELES_DERNIERE_AGO.map((c) => libelleModele(c, CONNUE))).toEqual(['Syndic — date de la dernière AGO', 'Propriétaire — date de la dernière AGO',
      'Syndic, propriétaire(s) en copie — date de la dernière AGO']);
    expect(MODELES_DERNIERE_AGO.map((c) => libelleModele(c, INCONNUE))).toEqual(['Syndic — date de la dernière AGO et date de clôture des comptes',
      'Propriétaire — date de la dernière AGO et date de clôture des comptes', 'Syndic, propriétaire(s) en copie — date de la dernière AGO et date de clôture des comptes']);
  });
  it('toujours proposés (le choix est à l’utilisateur), même quand rien ne manque ; des modèles de demande (revérifiés à l’envoi)', () => {
    for (const i of [CONNUE, INCONNUE, { ago: false, cloture: false }]) expect(modelesProposes(i).map((m) => m.cle)).toEqual(expect.arrayContaining([...MODELES_DERNIERE_AGO]));
    expect(MODELES_DE_DEMANDE).toEqual(expect.arrayContaining([...MODELES_DERNIERE_AGO]));
    expect(marqueVingtPourcent({ sortieId: 4, modele: 'syndic_copie_derniere', demande: ['cloture'] })).toEqual({ sortieId: 4, modele: 'syndic_copie_derniere', demande: ['cloture'] });
  });
  it('ce que le mail demande (la marque) : la clôture seulement si elle manque', () => {
    expect(MODELES_DERNIERE_AGO.map((c) => demandeDuModele(c, INCONNUE))).toEqual([['cloture'], ['cloture'], ['cloture']]);
    expect(MODELES_DERNIERE_AGO.map((c) => demandeDuModele(c, CONNUE))).toEqual([[], [], []]);
  });
});

describe('🔴🔴 le syndic : l’adresse et le nom de la copropriété, les copropriétaires ; la dernière AGO, la prochaine si connue, la clôture si inconnue', () => {
  it('clôture CONNUE, copropriété NOMMÉE, un copropriétaire : la clôture n’est pas demandée', () => {
    const { objet, texte } = texteModeleVingt('syndic_derniere', D);
    expect(objet).toBe('Date de la dernière AGO — 5 rue des Tilleuls, 92600 Asnières-sur-Seine');
    expect(texte).toBe([
      'Nous sommes le cabinet CRITERIMMO, gestionnaire du lot n° 12 (bâtiment A, 3e étage), pour le compte de notre client M. Paul DUPONT, copropriétaire de la résidence Les Tilleuls, située 5 rue des Tilleuls, 92600 Asnières-sur-Seine, dont vous êtes le syndic.',
      'Afin de finaliser la restitution du solde du dépôt de garantie de son ancien locataire, nous avons besoin de connaître la date de la dernière assemblée générale ordinaire qui s’est tenue pour cette copropriété.',
      'Avez-vous par ailleurs connaissance de la date de la prochaine assemblée générale ordinaire ? Si oui, pourriez-vous nous l’indiquer ?',
      'Nous vous remercions par avance et restons à votre disposition.',
    ].join('\n\n'));
    expect(texte).not.toContain('clôture');
  });
  it('clôture INCONNUE, copropriété SANS NOM, deux copropriétaires : la clôture demandée, « de la copropriété située … »', () => {
    const { objet, texte } = texteModeleVingt('syndic_derniere', { ...D, coproNom: null, proprietaires: ['M. Paul DUPONT', 'Mme Anne DUPONT'], demander: INCONNUE });
    expect(objet).toBe('Date de la dernière AGO et date de clôture des comptes — 5 rue des Tilleuls, 92600 Asnières-sur-Seine');
    expect(texte).toContain('pour le compte de nos clients M. Paul DUPONT et Mme Anne DUPONT, copropriétaires de la copropriété située 5 rue des Tilleuls, 92600 Asnières-sur-Seine, dont vous êtes le syndic.');
    expect(texte).toContain('du dépôt de garantie de leur ancien locataire, nous avons besoin de connaître la date de la dernière assemblée générale ordinaire qui s’est tenue pour cette copropriété, ainsi que la date de clôture des comptes (date d’arrêté de l’exercice) de la copropriété.');
  });
  it('syndic, propriétaire(s) en copie : la phrase de la copie (1, puis 2) ; aucun propriétaire en fiche : aucune phrase de copie', () => {
    expect(texteModeleVingt('syndic_copie_derniere', D).texte).toContain('M. Paul DUPONT, propriétaire, est en copie de ce mail.');
    expect(texteModeleVingt('syndic_copie_derniere', { ...D, proprietaires: ['M. Paul DUPONT', 'Mme Anne DUPONT'] }).texte).toContain('M. Paul DUPONT et Mme Anne DUPONT, propriétaires, sont en copie de ce mail.');
    const sans = texteModeleVingt('syndic_copie_derniere', { ...D, proprietaires: [] }).texte;
    expect(sans).not.toContain('en copie de ce mail');
    expect(sans).toContain('pour le compte de notre client, copropriétaire de la résidence Les Tilleuls');
  });
});

describe('🔴🔴 le propriétaire : la même demande, à lui', () => {
  it('clôture connue, puis inconnue ; un locataire, puis deux', () => {
    const connue = texteModeleVingt('proprietaire_derniere', D);
    expect(connue.objet).toBe('Date de la dernière AGO — 5 rue des Tilleuls, 92600 Asnières-sur-Seine');
    expect(connue.texte).toBe([
      'Suite au départ de votre locataire Léa MARTIN le 30/04/2026, nous avons conservé 20 % de son dépôt de garantie, dans l’attente de l’approbation des comptes par l’assemblée générale de la résidence Les Tilleuls, située 5 rue des Tilleuls, 92600 Asnières-sur-Seine.',
      'Pourriez-vous nous communiquer la date de la dernière assemblée générale ordinaire qui s’est tenue pour cette copropriété ? Si vous avez connaissance de la date de la prochaine assemblée générale ordinaire, merci de nous l’indiquer également.',
      'Cela nous permettra de procéder à la régularisation et à la restitution du solde dans les délais.',
      'Merci par avance.',
    ].join('\n\n'));
    const inconnue = texteModeleVingt('proprietaire_derniere', { ...D, locataires: ['Léa MARTIN', 'Hugo MARTIN'], demander: INCONNUE });
    expect(inconnue.objet).toBe('Date de la dernière AGO et date de clôture des comptes — 5 rue des Tilleuls, 92600 Asnières-sur-Seine');
    expect(inconnue.texte).toContain('Suite au départ de vos locataires Léa MARTIN et Hugo MARTIN le 30/04/2026, nous avons conservé 20 % de leur dépôt de garantie');
    expect(inconnue.texte).toContain('qui s’est tenue pour cette copropriété, ainsi que la date de clôture des comptes (date d’arrêté de l’exercice) de la copropriété ?');
  });
});

describe('🔴🔴 rien d’inventé : bien sans copropriété, nom égal à l’adresse, ni lot ni étage connus', () => {
  it('BIEN SANS COPROPRIÉTÉ : l’adresse du bien, partout ; aucun nom de copropriété', () => {
    const { objet, texte } = texteModeleVingt('syndic_derniere', { ...D, coproAdresse: null, coproNom: null, demander: INCONNUE });
    expect(objet).toBe('Date de la dernière AGO et date de clôture des comptes — 7 avenue de l’Union, 92600 Asnières-sur-Seine');
    expect(texte).toContain('copropriétaire de la copropriété située 7 avenue de l’Union, 92600 Asnières-sur-Seine, dont vous êtes le syndic.');
    expect(texteModeleVingt('proprietaire_derniere', { ...D, coproAdresse: null, coproNom: null }).texte)
      .toContain('par l’assemblée générale de la copropriété située 7 avenue de l’Union, 92600 Asnières-sur-Seine.');
  });
  it('un nom de copropriété qui n’est que son adresse n’est pas cité ; sans lot, bâtiment ni étage : « d’un lot »', () => {
    const t = texteModeleVingt('syndic_derniere', { ...D, coproNom: '5 rue des Tilleuls', numLots: [], batiment: null, etage: null }).texte;
    expect(t).toContain('gestionnaire d’un lot, pour le compte de notre client M. Paul DUPONT, copropriétaire de la copropriété située 5 rue des Tilleuls');
    expect(t).not.toMatch(/undefined|null|\[à compléter\]|bâtiment|étage\)/);
    expect(texteModeleVingt('syndic_derniere', { ...D, numLots: ['12', '45'] }).texte).toContain('gestionnaire des lots n° 12 et 45 (bâtiment A, 3e étage)');
  });
});

describe('🔴🔴 les destinataires : ceux des modèles « prochaine AGO »', () => {
  it('le syndic ; le ou les propriétaires ; le syndic, les propriétaires en copie', () => {
    const s = { syndics: ['syndic@exemple.test'], proprietaires: ['p1@exemple.test', 'p2@exemple.test'], locataires: [] };
    expect(destinatairesModeleVingt('syndic_derniere', s)).toEqual(destinatairesModeleVingt('syndic', s));
    expect(destinatairesModeleVingt('proprietaire_derniere', s)).toEqual(destinatairesModeleVingt('proprietaire', s));
    expect(destinatairesModeleVingt('syndic_copie_derniere', s)).toEqual([{ a: ['syndic@exemple.test'], cc: ['p1@exemple.test', 'p2@exemple.test'], locataire: null }]);
  });
});

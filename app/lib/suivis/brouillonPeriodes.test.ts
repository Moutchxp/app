import { describe, expect, it } from 'vitest';
import {
  ajouterSegment, analyser, brouillonDepuisConfig, configDepuisBrouillon, corrections, idNeuf, lignesDuSegment, majSegment, periodeSegment, placesPlus,
  supprimerSegment, texteProbleme, type Brouillon,
} from './brouillonPeriodes';
import { categorieDeLaPosition, configDeDepart, couperCategorie, vocabulaire, SUIVIS_CATEGORIES, type Position } from './categoriesSuivi';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026, refonte) LE BROUILLON « DÉBUT ET FIN » : départ identique, saisie, « + » à chaque place, trous et chevauchements, « Corriger » qui
 * ne fait que proposer, suppression → trou, enregistrement = les coupures attendues. PUR. ══
 */
const v = vocabulaire('entretiens', { seuilAJour: 45 });
const NOUV = (id: string, nom: string) => ({ id, nom, couleur: 'faites', legende: true, pastille: false });
const depart = () => brouillonDepuisConfig(configDeDepart('entretiens'));
const resume = (b: Brouillon) => b.segments.map((s) => `${s.nom} : ${periodeSegment(s, v)}`);

describe('🔴🔴 la configuration de départ, lue en début / fin, revient identique', () => {
  it.each(SUIVIS_CATEGORIES)('%s : aucune erreur, aucun trou, et les mêmes coupures à l’enregistrement', (s) => {
    const c = configDeDepart(s); const b = brouillonDepuisConfig(c);
    expect(analyser(b)).toEqual({ erreurs: [], problemes: [] });
    expect(configDepuisBrouillon(b, c)).toEqual(c);
  });
  it('les périodes en clair, et les lignes de chaque catégorie sur les vraies positions', () => {
    expect(resume(depart())).toEqual(['Entretien dépassé : dépassée de 1 jour ou plus', 'Alerte / À faire : de 45 à 0 jours avant la date anniversaire', 'À venir : de 46 jours ou plus avant la date anniversaire']);
    const pos: Position[] = [-3, 0, 45, 46, 100].map((r) => ({ r }));
    expect(depart().segments.map((s) => lignesDuSegment(pos, s))).toEqual([1, 2, 2]);
  });
});

describe('🔴🔴 la saisie : début / fin, trous et chevauchements signalés', () => {
  it('« À venir » commence à 50 : trou « de 46 à 49 jours » ; à 40 : chevauchement « de 40 à 45 jours » dans les deux', () => {
    const trou = majSegment(depart(), 'a_venir', { proche: 50 });
    const a = analyser(trou);
    expect(a.problemes.map((p) => texteProbleme(trou, p, v))).toEqual(['Trou : de 49 à 46 jours avant la date anniversaire — aucune catégorie']);
    expect(configDepuisBrouillon(trou, configDeDepart('entretiens'))).toBeNull();
    const chev = majSegment(depart(), 'a_venir', { proche: 40 });
    expect(analyser(chev).problemes.map((p) => texteProbleme(chev, p, v))).toEqual(['Chevauchement : de 45 à 40 jours avant la date anniversaire dans « Alerte / À faire » et « À venir »']);
  });
  it('champ vide, fin avant le début, catégorie qui franchit la date anniversaire, nom vide ou en double : chacun son message', () => {
    const b = majSegment(majSegment(majSegment(depart(), 'alerte', { loin: null }), 'a_venir', { proche: 60, loin: 50 }), 'depasse', { proche: 0, nom: 'À venir' });
    expect(analyser(b).erreurs.map((e) => e.champ)).toEqual(['proche.depasse', 'loin.alerte', 'loin.a_venir', 'nom.a_venir']);
    expect(analyser(b).erreurs[0].message).toMatch(/franchit la date anniversaire/);
  });
  it('« Corriger » propose (avec aperçu) et ne change RIEN tant qu’on ne l’applique pas', () => {
    const trou = majSegment(depart(), 'a_venir', { proche: 50 });
    const p = analyser(trou).problemes[0];
    const cs = corrections(trou, p, v);
    expect(cs.map((c) => [c.libelle, c.apercu])).toEqual([
      ['Étendre « Alerte / À faire » jusqu’à 49 jours', '« Alerte / À faire » : de 49 à 0 jours avant la date anniversaire'],
      ['Faire commencer « À venir » à 46 jours', '« À venir » : de 46 jours ou plus avant la date anniversaire']]);
    expect(trou.segments.find((s) => s.id === 'a_venir')?.proche).toBe(50);
    expect(analyser(cs[0].brouillon).problemes).toEqual([]);
    const chev = majSegment(depart(), 'a_venir', { proche: 40 });
    expect(corrections(chev, analyser(chev).problemes[0], v).map((c) => c.libelle)).toEqual(['Arrêter « Alerte / À faire » à 39 jours', 'Faire commencer « À venir » à 46 jours']);
  });
});

describe('🔴🔴 les « + » : entre deux, au début, à la fin, de part et d’autre de la date anniversaire', () => {
  it('les places', () => {
    expect(placesPlus(depart())).toEqual([{ index: 0, cote: 'apres' }, { index: 1, cote: 'apres' }, { index: 1, cote: 'avant' }, { index: 2, cote: 'avant' }, { index: 3, cote: 'avant' }]);
  });
  it('« + » à la fin : la nouvelle prend « sans limite », l’ancienne extrémité reçoit une fin à renseigner ; une fois remplies, enregistrable', () => {
    let b = ajouterSegment(depart(), 3, 'avant', NOUV(idNeuf(depart()), 'Plus tard'));
    expect(b.segments.map((s) => [s.id, s.proche, s.loin])).toEqual([['depasse', 1, Infinity], ['alerte', 0, 45], ['a_venir', 46, null], ['categorie_1', null, Infinity]]);
    expect(analyser(b).erreurs.map((e) => e.champ)).toEqual(['loin.a_venir', 'proche.categorie_1']);
    b = majSegment(majSegment(b, 'a_venir', { loin: 89 }), 'categorie_1', { proche: 90 });
    expect(analyser(b)).toEqual({ erreurs: [], problemes: [] });
    expect(configDepuisBrouillon(b, configDeDepart('entretiens'))?.coupures).toEqual([0, 46, 90]);
    expect(configDepuisBrouillon(b, configDeDepart('entretiens'))).toEqual(couperCategorie(configDeDepart('entretiens'), 2, 90, NOUV('categorie_1', 'Plus tard')));
  });
  it('« + » au début (après la date anniversaire) : la plus ancienne ; « + » de part et d’autre de la date anniversaire ; « + » au milieu : champs vides, rien d’autre ne bouge', () => {
    let b = ajouterSegment(depart(), 0, 'apres', NOUV('categorie_1', 'Très en retard'));
    expect(b.segments.slice(0, 2).map((s) => [s.id, s.proche, s.loin])).toEqual([['categorie_1', null, Infinity], ['depasse', 1, null]]);
    b = majSegment(majSegment(b, 'depasse', { loin: 29 }), 'categorie_1', { proche: 30 });
    expect(configDepuisBrouillon(b, configDeDepart('entretiens'))?.coupures).toEqual([-29, 0, 46]);
    const mur = ajouterSegment(depart(), 1, 'avant', NOUV('categorie_2', 'Le jour même'));
    expect(mur.segments.map((s) => [s.id, s.cote, s.proche, s.loin])).toEqual([['depasse', 'apres', 1, Infinity], ['categorie_2', 'avant', null, null], ['alerte', 'avant', 0, 45], ['a_venir', 'avant', 46, Infinity]]);
    const fixe = majSegment(majSegment(mur, 'categorie_2', { proche: 0, loin: 0 }), 'alerte', { proche: 1 });
    expect(configDepuisBrouillon(fixe, configDeDepart('entretiens'))?.coupures).toEqual([0, 1, 46]);
  });
});

describe('🔴🔴 la suppression laisse un TROU signalé ; l’attribuer à une voisine (nommée) au clic', () => {
  it('supprimer « Alerte / À faire » : trou du 0 au 45 jours ; deux propositions nommées', () => {
    const b = supprimerSegment(depart(), 'alerte');
    const p = analyser(b).problemes;
    expect(p.map((x) => texteProbleme(b, x, v))).toEqual(['Trou : de 45 à 0 jours avant la date anniversaire — aucune catégorie']);
    expect(corrections(b, p[0], v).map((c) => c.libelle)).toEqual(['Faire commencer « À venir » à 0 jour']);
    const c = corrections(b, p[0], v)[0].brouillon;
    const cfg = configDepuisBrouillon(c, configDeDepart('entretiens'))!;
    expect(cfg.coupures).toEqual([0]);
    expect(cfg.redirections).toEqual({ alerte: 'a_venir' });
    expect(categorieDeLaPosition({ r: 10 }, cfg)).toBe('a_venir');
  });
  it('supprimer « À venir » (l’extrémité) : trou « 46 jours ou plus » ; étendre « Alerte / À faire » sans limite', () => {
    const b = supprimerSegment(depart(), 'a_venir');
    const p = analyser(b).problemes[0];
    expect(texteProbleme(b, p, v)).toBe('Trou : de 46 jours ou plus avant la date anniversaire — aucune catégorie');
    expect(corrections(b, p, v).map((c) => c.libelle)).toEqual(['Étendre « Alerte / À faire » sans limite']);
  });
});

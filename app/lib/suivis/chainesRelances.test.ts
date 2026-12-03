import { describe, expect, it } from 'vitest';
import { avecPremierMail, chaineDeDepart, coteParDefaut, erreursChaine, phraseChaine, phraseSansLimite, type ChaineRelance } from './chainesRelances';

// 🔴🔴 (Arno, 04/12/2026) la chaîne d'escalade : modèle pur
const CH: ChaineRelance = { pour: 'locataire', renvoiJours: 15, etapes: [
  { modele: 'rappel', delaiJours: 45, envois: 1 }, { modele: 'relance', delaiJours: 15, envois: 1 }, { modele: 'depasse', delaiJours: 15, envois: 3 }] };
const LIB: Record<string, string> = { rappel: 'Rappel d’entretien', relance: 'Relance — entretien à prévoir', depasse: 'Entretien dépassé — urgence' };
const P = { plafondMails: 6, plafondJours: 60 };
const PERMIS = { avant: ['rappel', 'relance'], apres: ['depasse', 'depasse_2'] };

describe('chainesRelances', () => {
  it('la chaîne de départ : le premier mail, les « avant » qui le suivent, la première urgence ; 1 envoi chacun ; la dernière 3 fois, tous les 15 jours', () => {
    const r = { modelePremier: 'rappel', joursAvant: 45, relances: [{ modele: 'rappel', delaiJours: 15, maxRelances: 3 }, { modele: 'relance', delaiJours: 20, maxRelances: 3 }, { modele: 'depasse', delaiJours: 12, maxRelances: 4 }] };
    expect(chaineDeDepart('locataire', r, ['rappel', 'relance'], 'depasse')).toEqual({ pour: 'locataire', renvoiJours: 12, etapes: [
      { modele: 'rappel', delaiJours: 45, envois: 1 }, { modele: 'relance', delaiJours: 15, envois: 1 }, { modele: 'depasse', delaiJours: 20, envois: 4 }] });
    // un premier mail hors des « avant » (la demande de la taxe foncière) : en tête
    expect(chaineDeDepart('proprietaire', { ...r, modelePremier: 'demande' }, ['rappel'], 'depasse').etapes.map((e) => e.modele)).toEqual(['demande', 'rappel', 'depasse']);
    // un premier mail plus loin dans l'ordre : les « avant » d'avant lui ne sont pas repris
    expect(chaineDeDepart('locataire', { ...r, modelePremier: 'relance' }, ['rappel', 'relance'], 'depasse').etapes.map((e) => e.modele)).toEqual(['relance', 'depasse']);
  });
  it('la 1re étape EST le premier mail (carte 1)', () => {
    expect(avecPremierMail(CH, { modelePremier: 'relance', joursAvant: 30 }).etapes[0]).toEqual({ modele: 'relance', delaiJours: 30, envois: 1 });
  });
  it('la phrase-résumé : le total, chaque mail, les renvois ; « sans limite » : le plafond', () => {
    expect(phraseChaine(CH, (m) => LIB[m], P)).toBe('Au maximum 5 mails pour ce dossier par cycle : 1 « Rappel d’entretien », 1 « Relance — entretien à prévoir », puis « Entretien dépassé — urgence » et 2 renvois (tous les 15 jours). Tout s’arrête dès que le justificatif est enregistré.');
    const sl = { ...CH, etapes: CH.etapes.map((e, k) => (k === 2 ? { ...e, envois: null } : e)) };
    expect(phraseChaine(sl, (m) => LIB[m], P)).toBe('Pour ce dossier, à chaque cycle : 1 « Rappel d’entretien », 1 « Relance — entretien à prévoir », puis « Entretien dépassé — urgence » renvoyé tous les 15 jours jusqu’au justificatif, dans la limite du plafond de 6 mails sur 60 jours. Tout s’arrête dès que le justificatif est enregistré.');
    expect(phraseChaine({ ...CH, etapes: [CH.etapes[0]] }, (m) => LIB[m], P)).toBe('Au maximum 1 mail pour ce dossier par cycle : « Rappel d’entretien ». Tout s’arrête dès que le justificatif est enregistré.');
    expect(phraseSansLimite(P)).toBe('Le plafond de 6 mails sur 60 jours s’applique toujours ; augmentez-le si vous voulez relancer davantage.');
  });
  it('les contrôles : un modèle une fois, jamais un « avant » après un « après », un modèle permis, des entiers dans les bornes', () => {
    expect(erreursChaine(CH, PERMIS)).toEqual({});
    expect(Object.keys(erreursChaine({ ...CH, etapes: [...CH.etapes, { modele: 'relance', delaiJours: 5, envois: 1 }] }, PERMIS))).toEqual(['chaine.locataire.3.modele']);
    expect(erreursChaine({ ...CH, etapes: [CH.etapes[0], CH.etapes[2], CH.etapes[1]] }, PERMIS)['chaine.locataire.2.modele']).toContain('ne peut pas suivre un mail « après la date »');
    expect(Object.keys(erreursChaine({ ...CH, etapes: [CH.etapes[0], { modele: 'inconnu', delaiJours: 0, envois: 0 }, CH.etapes[2]] }, PERMIS)).sort())
      .toEqual(['chaine.locataire.1.delaiJours', 'chaine.locataire.1.envois', 'chaine.locataire.1.modele']);
    expect(erreursChaine({ ...CH, etapes: CH.etapes.map((e, k) => (k === 2 ? { ...e, envois: null } : e)) }, PERMIS)).toEqual({});
    expect(Object.keys(erreursChaine({ ...CH, renvoiJours: 0 }, PERMIS))).toEqual(['chaine.locataire.renvoiJours']);
  });
});

// ── 🔴🔴 (Arno, 04/12/2026) les mails rangés dans les catégories de la frise ──────────────────────────────────────────────────────────────────────────
import { categoriesDansLOrdre, categorieDuPremier, datesExemple, erreursRangement, rangerChaine } from './chainesRelances';
import { configDeDepart } from './categoriesSuivi';
import { calendrierRelances, jourEnLettres } from './calendrierRelances';

describe('les relances rangées dans les catégories', () => {
  const CFG = configDeDepart('entretiens'); // [0, 46] : « Entretien dépassé » | « Alerte / À faire » (0-45) | « À venir » (46 et plus)
  const R = { joursAvant: 45, reportJourOuvre: false };
  const RANGEE: ChaineRelance = { pour: 'locataire', renvoiJours: 15, etapes: [
    { modele: 'rappel', delaiJours: 45, envois: 1, categorie: 'alerte' }, { modele: 'relance', delaiJours: 15, envois: 1, categorie: 'alerte' },
    { modele: 'depasse', delaiJours: 1, envois: 3, categorie: 'depasse' }] };
  it('l’ordre de lecture : à gauche le plus tôt (« À venir »), à droite « Dépassé »', () => {
    expect(categoriesDansLOrdre(CFG).map((c) => c.id)).toEqual(['a_venir', 'alerte', 'depasse']);
  });
  it('les ancrages : le 1er mail X jours AVANT la date, le 1er après le mur X jours APRÈS LA DATE, les autres après le précédent', () => {
    expect(datesExemple(RANGEE, '2027-03-15', R)).toEqual(['2027-01-29', '2027-02-13', '2027-03-16']);
    expect(datesExemple({ ...RANGEE, etapes: RANGEE.etapes.map((e, k) => (k === 2 ? { ...e, delaiJours: 10 } : e)) }, '2027-03-15', R)[2]).toBe('2027-03-25');
    // un mail à 2 envois : le suivant part après le 2e envoi
    expect(datesExemple({ ...RANGEE, etapes: RANGEE.etapes.map((e, k) => (k === 1 ? { ...e, envois: 2 } : e)) }, '2027-03-15', R)).toEqual(['2027-01-29', '2027-02-13', '2027-03-16']);
    // le dernier envoi déjà après la date : X jours après lui
    expect(datesExemple({ ...RANGEE, etapes: [{ ...RANGEE.etapes[0], delaiJours: 5 }, { ...RANGEE.etapes[1], delaiJours: 10 }, RANGEE.etapes[2]] }, '2027-03-15', { joursAvant: 5, reportJourOuvre: false }))
      .toEqual(['2027-03-10', '2027-03-20', '2027-03-21']);
  });
  it('la date d’exemple = celle du calendrier (le moteur)', () => {
    for (const report of [false, true]) {
      const d = datesExemple(RANGEE, '2027-03-15', { joursAvant: 45, reportJourOuvre: report });
      const cal = calendrierRelances('2027-03-15', { joursAvant: 45, reportJourOuvre: report, modelePremier: 'rappel', plafondMails: 50, plafondJours: 60, heureDebut: 9, heureFin: 11 }, RANGEE);
      expect(cal.evenements.filter((x) => x.envoi === 1).map((x) => x.jour)).toEqual(d);
    }
  });
  it('« hors de sa catégorie » : la phrase dit la date et les deux catégories ; le mauvais côté du mur ; rien sur une chaîne bien rangée', () => {
    expect(erreursRangement(RANGEE, CFG, '2027-03-15', R, coteParDefaut, jourEnLettres)).toEqual({});
    const tard = { ...RANGEE, etapes: RANGEE.etapes.map((e, k) => (k === 1 ? { ...e, delaiJours: 50 } : e)) };
    expect(erreursRangement(tard, CFG, '2027-03-15', R, coteParDefaut, jourEnLettres)).toEqual({
      'chaine.locataire.1.categorie': 'Ce mail partirait le 20 mars, donc dans « Entretien dépassé », pas dans « Alerte / À faire ».' });
    const tot = { ...RANGEE, etapes: RANGEE.etapes.map((e, k) => (k === 1 ? { ...e, categorie: 'a_venir' } : e)) };
    expect(erreursRangement(tot, CFG, '2027-03-15', R, coteParDefaut, jourEnLettres)['chaine.locataire.1.categorie']).toBe('Ce mail partirait le 13 février, donc dans « Alerte / À faire », pas dans « À venir ».');
    const cote = { ...RANGEE, etapes: RANGEE.etapes.map((e, k) => (k === 2 ? { ...e, categorie: 'alerte' } : e)) };
    expect(erreursRangement(cote, CFG, '2027-03-15', R, coteParDefaut, jourEnLettres)['chaine.locataire.2.modele']).toBe('Avant la date anniversaire, seulement un modèle « Avant date anniversaire » (ou la « Demande initiale »).');
    // la frise change (une catégorie disparaît) : le mail reste, signalé
    const sansDepasse = { ...CFG, temporelles: CFG.temporelles.map((c) => (c.id === 'depasse' ? { ...c, id: 'retard' } : c)) };
    expect(erreursRangement(RANGEE, sansDepasse, '2027-03-15', R, coteParDefaut, jourEnLettres)['chaine.locataire.2.categorie']).toContain('n’existe plus');
  });
  it('la conversion d’une chaîne de la 546 : rangée là où tombe chaque mail, le délai du 1er mail après la date converti — les mêmes dates', () => {
    const ancienne: ChaineRelance = { pour: 'locataire', renvoiJours: 15, etapes: [{ modele: 'rappel', delaiJours: 45, envois: 1 }, { modele: 'relance', delaiJours: 15, envois: 1 }, { modele: 'depasse', delaiJours: 15, envois: 3 }] };
    expect(rangerChaine(ancienne, CFG, 45)).toEqual(RANGEE);
    // l'assurance : la relance le jour même de la date, l'urgence 15 jours plus tard → « 15 jours après la date »
    const assurance: ChaineRelance = { ...ancienne, etapes: [{ ...ancienne.etapes[0], delaiJours: 15 }, ancienne.etapes[1], ancienne.etapes[2]] };
    expect(rangerChaine(assurance, configDeDepart('assurance_locataire'), 15).etapes.map((e) => `${e.categorie}:${e.delaiJours}`)).toEqual(['alerte:15', 'alerte:15', 'depasse:15']);
    // déjà rangée : rendue telle quelle
    expect(rangerChaine(RANGEE, CFG, 45)).toBe(RANGEE);
  });
  it('la catégorie du 1er mail suit son délai (la carte 1)', () => {
    expect(categorieDuPremier(CFG, 45)).toBe('alerte');
    expect(categorieDuPremier(CFG, 60)).toBe('a_venir');
  });
});

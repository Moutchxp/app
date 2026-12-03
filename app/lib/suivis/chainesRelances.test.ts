import { describe, expect, it } from 'vitest';
import { avecPremierMail, chaineDeDepart, erreursChaine, phraseChaine, phraseSansLimite, type ChaineRelance } from './chainesRelances';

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

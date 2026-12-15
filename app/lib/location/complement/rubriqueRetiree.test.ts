import { describe, expect, it } from 'vitest';
import { artefactDeRubriqueRetiree, restantsDeLaDemande } from './resteADemander';
import { estEnvoyable, estRetiree } from './catalogue';

/**
 * 🔴🔴 Arno (15/12/2026, 23h52) — demande n° 2 de la production : « la ligne « Décompte : exercice concerné » s'affiche encore avec « Complété par l'agence »
 * et une valeur « — ». Attendu depuis 1811a7c0 : rubrique retirée des nouvelles demandes, valeur déjà reçue lisible, jamais un faux « Complété ». »
 */
describe('une rubrique RETIRÉE (« Décompte : exercice concerné »)', () => {
  it('retirée des nouvelles demandes ; jamais « restante » (la minuterie ne la compte pas)', () => {
    expect([estRetiree('decompteExercice'), estEnvoyable('decompteExercice')]).toEqual([true, false]);
    expect(restantsDeLaDemande(['decompteExercice', 'etage'], new Set(['etage', 'decompteExercice']), { derniere: true, prochaine: true })).toEqual(['etage']);
  });
  it('🔴 « remplie par l’agence » sans aucune saisie (posée par la minuterie) : un artefact — elle ne se montre pas', () => {
    expect(artefactDeRubriqueRetiree({ retiree: true, etat: 'rempli_agence', valeurProprietaire: null, saisieParLAgence: false })).toBe(true);
  });
  it('une vraie saisie de l’agence, une valeur du propriétaire (reçue, ou modifiée ensuite), une rubrique non retirée : rien ne change', () => {
    expect(artefactDeRubriqueRetiree({ retiree: true, etat: 'rempli_agence', valeurProprietaire: null, saisieParLAgence: true })).toBe(false);
    expect(artefactDeRubriqueRetiree({ retiree: true, etat: 'rempli_agence', valeurProprietaire: '2025', saisieParLAgence: false })).toBe(false);
    expect(artefactDeRubriqueRetiree({ retiree: true, etat: 'recu', valeurProprietaire: null, saisieParLAgence: false })).toBe(false);
    expect(artefactDeRubriqueRetiree({ retiree: true, etat: 'propose', valeurProprietaire: null, saisieParLAgence: false })).toBe(false);
    expect(artefactDeRubriqueRetiree({ retiree: false, etat: 'rempli_agence', valeurProprietaire: null, saisieParLAgence: false })).toBe(false);
  });
});

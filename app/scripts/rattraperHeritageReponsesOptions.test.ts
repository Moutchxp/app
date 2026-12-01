import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { lireOptions, ligneReponse } from './rattraperHeritageReponsesOptions';

/** 🔴 (Arno, 30/11/2026, 12h16) le rattrapage des réponses envoyées : rien ne s'écrit sans le demander, et l'essai n'écrit rien. */
describe('🔴 le mode est exigé', () => {
  it('sans --essai ni --appliquer, ou avec les deux : refus', () => {
    expect(lireOptions([])).toEqual({ refus: expect.stringContaining('--essai') });
    expect(lireOptions(['--essai', '--appliquer'])).toHaveProperty('refus');
  });
  it('--essai : 30 jours et 2000 réponses par défaut ; --jours et --plafond bornés', () => {
    expect(lireOptions(['--essai'])).toEqual({ mode: 'essai', jours: 30, plafond: 2000 });
    expect(lireOptions(['--appliquer', '--jours=90', '--plafond=50'])).toEqual({ mode: 'appliquer', jours: 90, plafond: 50 });
    expect(lireOptions(['--essai', '--jours=0'])).toHaveProperty('refus');
    expect(lireOptions(['--essai', '--jours=1; DROP'])).toHaveProperty('refus');
    expect(lireOptions(['--essai', '--plafond=999999'])).toHaveProperty('refus');
  });
});

describe('🔴 l’essai n’écrit rien', () => {
  const src = readFileSync('app/scripts/rattraper-heritage-reponses.ts', 'utf8');
  it('il exige que la base confirme la lecture seule, et s’arrête avant la passe d’écriture', () => {
    expect(src).toContain("o.mode === 'essai' && rows[0].lecture_seule !== 'on'");
    // 🔴 (01/12/2026, option b) l'essai rejoue la passe avec les écritures d'essai (lecture seule) ; la passe qui écrit vient APRÈS son « return »
    expect(src).toContain('heriterLesReponsesEnvoyees({ fenetre, plafond: o.plafond, deps: await depsEssai() })');
    expect(src.indexOf("ESSAI TERMINÉ — rien n’a été écrit")).toBeLessThan(src.indexOf('await heriterLesReponsesEnvoyees({ fenetre, plafond: o.plafond });'));
    expect(src.indexOf('deps: await depsEssai()')).toBeLessThan(src.indexOf("ESSAI TERMINÉ — rien n’a été écrit"));
  });
  it('l’écriture passe par la passe de la relève, avec la fenêtre demandée', () => {
    expect(src).toContain('heriterLesReponsesEnvoyees({ fenetre, plafond: o.plafond })');
  });
});

describe('la ligne de la liste', () => {
  it('dit le message, le fil, d’où il est parti et les biens manquants', () => {
    expect(ligneReponse({ messageId: 63530, filId: 40615, recuLe: '2026-11-30 12:07', objet: 'Re: Date d’Intervention SNC RD PROMOTION', fenetreId: 9,
      voie: 'repondre', manquants: [{ cle: '480', libelle: '19 rue Diderot' }, { cle: '481', libelle: 'x' }] }))
      .toBe('message 63530 · fil 40615 · 2026-11-30 12:07 · application (repondre) · « Re: Date d’Intervention SNC RD PROMOTION » → 2 bien(s) : 480, 481');
    expect(ligneReponse({ messageId: 1, filId: 2, recuLe: 'x', objet: 'y', fenetreId: 3, voie: null, manquants: [] })).toContain('Gmail directement');
  });
});

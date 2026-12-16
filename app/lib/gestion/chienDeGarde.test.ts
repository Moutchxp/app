import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CHIEN_DE_GARDE_GRACE_S, CHIEN_DE_GARDE_MINUTES, CHIEN_DE_GARDE_PAS_S, decisionChienDeGarde } from './chienDeGarde';

/** 🔴🔴 Arno (16/12/2026) : « chien de garde (relance du service si aucune passe réussie depuis 6 min le jour) ». */
describe('🔴🔴 le chien de garde de la relève continue', () => {
  const t = (min: number) => new Date(Date.UTC(2026, 11, 16, 13, min)); // 14h00 à Paris, le jour
  const demarre = t(0);

  it('6 min : la limite d’Arno ; il regarde toutes les 30 s ; 15 s de grâce avant la sortie forcée', () => {
    expect(CHIEN_DE_GARDE_MINUTES).toBe(6);
    expect(CHIEN_DE_GARDE_PAS_S).toBe(30);
    expect(CHIEN_DE_GARDE_GRACE_S).toBe(15);
  });

  it('le jour : rien tant que la dernière passe réussie a moins de 6 min ; à 6 min pile, le service se relance, et le motif dit depuis quand', () => {
    expect(decisionChienDeGarde({ derniereReussiteLe: t(10), demarreLe: demarre, maintenant: t(15), deNuit: false })).toEqual({ relancer: false });
    const d = decisionChienDeGarde({ derniereReussiteLe: t(10), demarreLe: demarre, maintenant: t(16), deNuit: false });
    expect(d).toMatchObject({ relancer: true, depuisMinutes: 6 });
    expect((d as { motif: string }).motif).toContain('aucune passe réussie depuis 6 min');
    expect((d as { motif: string }).motif).toContain('le service se relance');
  });

  it('🔴 la nuit, il dort : une relève toutes les 30 min n’est pas une panne', () => {
    expect(decisionChienDeGarde({ derniereReussiteLe: t(0), demarreLe: demarre, maintenant: t(40), deNuit: true })).toEqual({ relancer: false });
  });

  it('aucune passe réussie depuis le démarrage : le repère est le démarrage — un service qui ne réussit rien depuis 6 min se relance aussi', () => {
    expect(decisionChienDeGarde({ derniereReussiteLe: null, demarreLe: demarre, maintenant: t(5), deNuit: false })).toEqual({ relancer: false });
    const d = decisionChienDeGarde({ derniereReussiteLe: null, demarreLe: demarre, maintenant: t(7), deNuit: false });
    expect(d).toMatchObject({ relancer: true, depuisMinutes: 7 });
    expect((d as { motif: string }).motif).toContain('aucune depuis le démarrage');
  });

  it('une horloge qui recule ou une limite réglée : jamais de relance par erreur ; la limite se règle', () => {
    expect(decisionChienDeGarde({ derniereReussiteLe: t(20), demarreLe: demarre, maintenant: t(10), deNuit: false })).toEqual({ relancer: false });
    expect(decisionChienDeGarde({ derniereReussiteLe: t(0), demarreLe: demarre, maintenant: t(9), deNuit: false, limiteMinutes: 10 })).toEqual({ relancer: false });
  });

  it('garanties STATIQUES : module pur (aucun import) ; le service le câble (regard toutes les 30 s, arrêt propre, sortie forcée code 3 après la grâce, jamais en --un-tour)', () => {
    expect(readFileSync('app/lib/gestion/chienDeGarde.ts', 'utf8')).not.toMatch(/^import /m);
    const code = readFileSync('app/scripts/relever-gestion-continu.ts', 'utf8').replace(/\s+/g, ' ');
    expect(code).toContain('decisionChienDeGarde({ derniereReussiteLe, demarreLe, maintenant: new Date(), deNuit:');
    expect(code).toContain("arreter('chien de garde')");
    expect(code).toContain('process.exit(3)');
    expect(code).toContain('CHIEN_DE_GARDE_PAS_S * 1000');
    expect(code).toContain("if (issue.resultat === 'ok') derniereReussiteLe = new Date();");
    expect(code).toContain('const chien = unTour ? null : setInterval(');
  });
});

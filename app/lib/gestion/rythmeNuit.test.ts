import { describe, expect, it } from 'vitest';
import { estDeNuit, heureLisible, instantParis, NUIT_DEFAUT, nuitEnCours, prochaineReleveDeNuit, reglageValide } from './rythmeNuit';

/**
 * 🔴🔴 (Arno, 15/12/2026) « limiter le soir à partir de 21h30 jusqu'à 7h00 le lendemain matin le nombre de relèves à une toutes les 30 minutes […] et avoir
 * en heures de travail des relèves effectives toutes les minutes » — heure LÉGALE de Paris, changement d'heure compris.
 */
const P = (iso: string) => new Date(iso);

describe('la nuit : de 21h30 à 7h00, heure de Paris', () => {
  it('le soir, la nuit, le matin, la journée', () => {
    expect(estDeNuit(P('2026-12-14T20:29:59Z'), NUIT_DEFAUT)).toBe(false); // 21h29:59 à Paris (hiver, UTC+1)
    expect(estDeNuit(P('2026-12-14T20:30:00Z'), NUIT_DEFAUT)).toBe(true);  // 21h30
    expect(estDeNuit(P('2026-12-15T02:00:00Z'), NUIT_DEFAUT)).toBe(true);  // 03h00
    expect(estDeNuit(P('2026-12-15T05:59:59Z'), NUIT_DEFAUT)).toBe(true);  // 06h59:59
    expect(estDeNuit(P('2026-12-15T06:00:00Z'), NUIT_DEFAUT)).toBe(false); // 07h00 : le jour
    expect(estDeNuit(P('2026-12-15T11:00:00Z'), NUIT_DEFAUT)).toBe(false); // midi
  });
  it('l’été (UTC+2) : 21h30 et 7h00 de Paris restent 21h30 et 7h00', () => {
    expect(estDeNuit(P('2026-07-01T19:30:00Z'), NUIT_DEFAUT)).toBe(true);  // 21h30 à Paris
    expect(estDeNuit(P('2026-07-02T04:59:00Z'), NUIT_DEFAUT)).toBe(true);  // 06h59
    expect(estDeNuit(P('2026-07-02T05:00:00Z'), NUIT_DEFAUT)).toBe(false); // 07h00
  });
  it('la nuit qui contient un instant : ses bornes, dans le bon jour', () => {
    const n = nuitEnCours(P('2026-12-15T01:15:00Z'), NUIT_DEFAUT)!;
    expect([n.debut.toISOString(), n.fin.toISOString()]).toEqual(['2026-12-14T20:30:00.000Z', '2026-12-15T06:00:00.000Z']);
  });
  it('une nuit qui ne passe pas minuit (01:00 → 05:00) ; début = fin : jamais de nuit ; un réglage illisible : le défaut', () => {
    const r = { debut: '01:00', fin: '05:00', minutes: 30 };
    expect(estDeNuit(P('2026-12-15T00:30:00Z'), r)).toBe(true);   // 01h30
    expect(estDeNuit(P('2026-12-14T23:30:00Z'), r)).toBe(false);  // 00h30
    expect(estDeNuit(P('2026-12-15T02:00:00Z'), { debut: '07:00', fin: '07:00', minutes: 30 })).toBe(false);
    expect(reglageValide({ debut: '25:00', fin: '7h', minutes: 2 })).toEqual(NUIT_DEFAUT);
    expect(reglageValide({ debut: '22:00', fin: '06:30', minutes: 45 })).toEqual({ debut: '22:00', fin: '06:30', minutes: 45 });
  });
});

describe('la prochaine relève : un créneau de 30 minutes la nuit, la fin de la nuit en relève complète, rien le jour', () => {
  it('le jour : aucune (la relève garde sa minute)', () => {
    expect(prochaineReleveDeNuit(P('2026-12-15T10:00:00Z'), NUIT_DEFAUT)).toBeNull();
  });
  it('la passe de 21h30 : la suivante à 22h00 ; une passe finie à 22h00:12 : la suivante à 22h30 (aucune dérive)', () => {
    const a = prochaineReleveDeNuit(P('2026-12-14T20:30:08Z'), NUIT_DEFAUT)!;
    expect([heureLisible(a.a), a.attendreS, a.complete]).toEqual(['22h00', 1792, false]);
    const b = prochaineReleveDeNuit(P('2026-12-14T21:00:12Z'), NUIT_DEFAUT)!;
    expect([heureLisible(b.a), b.attendreS]).toEqual(['22h30', 1788]);
  });
  it('minuit franchi : 23h30 → 00h00 → 00h30', () => {
    expect(heureLisible(prochaineReleveDeNuit(P('2026-12-14T22:30:05Z'), NUIT_DEFAUT)!.a)).toBe('00h00');
    expect(heureLisible(prochaineReleveDeNuit(P('2026-12-14T23:00:05Z'), NUIT_DEFAUT)!.a)).toBe('00h30');
  });
  it('la dernière passe de la nuit (6h30) : la suivante à 7h00, COMPLÈTE', () => {
    const r = prochaineReleveDeNuit(P('2026-12-15T05:30:09Z'), NUIT_DEFAUT)!;
    expect([r.a.toISOString(), r.complete]).toEqual(['2026-12-15T06:00:00.000Z', true]);
  });
  it('un intervalle qui ne tombe pas juste (45 min) : la fin de la nuit l’emporte', () => {
    const r = prochaineReleveDeNuit(P('2026-12-15T05:45:00Z'), { ...NUIT_DEFAUT, minutes: 45 })!; // 06h45 ; créneau suivant 07h15 > 07h00
    expect([heureLisible(r.a), r.complete]).toEqual(['07h00', true]);
  });
  it('le changement d’heure (29/03/2026 au printemps, 25/10/2026 à l’automne) : toujours une relève dans l’heure et demie, jamais dans le passé', () => {
    for (const debut of ['2026-03-28T20:30:00Z', '2026-10-24T19:30:00Z']) {
      let t = new Date(debut);
      for (let i = 0; i < 40; i += 1) {
        const r = prochaineReleveDeNuit(t, NUIT_DEFAUT);
        if (r === null) break;
        expect(r.attendreS).toBeGreaterThan(0);
        expect(r.attendreS).toBeLessThanOrEqual(90 * 60);
        t = new Date(r.a.getTime() + 5000);
        if (r.complete) break;
      }
      expect(estDeNuit(t, NUIT_DEFAUT)).toBe(false); // on finit au matin
    }
  });
  it('instantParis : une heure de Paris au jour dit, l’hiver comme l’été', () => {
    expect(instantParis('2026-12-15', 7 * 60).toISOString()).toBe('2026-12-15T06:00:00.000Z');
    expect(instantParis('2026-07-02', 7 * 60).toISOString()).toBe('2026-07-02T05:00:00.000Z');
  });
});

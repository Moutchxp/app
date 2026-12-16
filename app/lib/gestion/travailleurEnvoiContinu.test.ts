import { describe, expect, it } from 'vitest';
import { boucleFileEnvoi, INTERVALLE_FILE_ENVOI_S, serialiser } from './travailleurEnvoiContinu';

/**
 * 🔴🔴 Arno (16/12/2026) — « Un travailleur d'envoi INDÉPENDANT de la relève […] : il traite gestion_envoi_file toutes les 15 s, quel que soit l'état
 * ou le rythme (jour/nuit) de la relève. » Éprouvé sans attendre, sans base, sans réseau.
 */
describe('🔴🔴 la boucle de la file d’envoi, indépendante de la relève', () => {
  it('une passe toutes les 15 s — l’intervalle est celui d’Arno, et il ne vient d’aucun réglage de la relève', async () => {
    expect(INTERVALLE_FILE_ENVOI_S).toBe(15);
    const attentes: number[] = []; let tours = 0;
    const n = await boucleFileEnvoi({
      passe: async () => { tours += 1; return null; },
      attendre: async (s) => { attentes.push(s); },
      journal: () => {},
      continuer: () => tours < 4,
    });
    expect(n).toBe(4);
    expect(attentes).toEqual([15, 15, 15]); // après le 4e tour, `continuer` dit non : plus d'attente
  });

  it('une passe qui n’a rien fait n’écrit RIEN ; une passe qui a fait quelque chose écrit sa ligne telle quelle', async () => {
    const journal: string[] = []; let i = 0;
    const lignes = [null, 'file d’envoi : 1 mail(s) envoyé(s).', null];
    await boucleFileEnvoi({ passe: async () => lignes[i++], attendre: async () => {}, journal: (l) => journal.push(l), continuer: () => i < 3 });
    expect(journal).toEqual(['file d’envoi : 1 mail(s) envoyé(s).']);
  });

  it('🔴 une passe qui JETTE n’arrête pas la boucle : la panne est dite, la suivante réessaie', async () => {
    const journal: string[] = []; let i = 0;
    await boucleFileEnvoi({
      passe: async () => { i += 1; if (i === 1) throw new Error('connect ECONNREFUSED'); return i === 2 ? 'file d’envoi : 1 mail(s) envoyé(s).' : null; },
      attendre: async () => {}, journal: (l) => journal.push(l), continuer: () => i < 3,
    });
    expect(journal).toEqual(['file d’envoi : passe interrompue — connect ECONNREFUSED', 'file d’envoi : 1 mail(s) envoyé(s).']);
  });

  it('🔴 elle ne s’arrête que sur demande — jamais après une passe vide (ne rien trouver est son état normal)', async () => {
    let passes = 0;
    const n = await boucleFileEnvoi({ passe: async () => { passes += 1; return null; }, attendre: async () => {}, journal: () => {}, continuer: () => passes < 50 });
    expect(n).toBe(50);
  });
});

describe('🔴 une seule passe à la fois dans le processus (la boucle, la relève et la route demandent toutes des passes)', () => {
  const differe = <T,>() => { let resoudre!: (v: T) => void; const p = new Promise<T>((r) => { resoudre = r; }); return { p, resoudre }; };

  it('deux demandes pendant une passe en cours = UNE passe de plus juste après, pas deux en parallèle, et aucune perdue', async () => {
    const passes: { p: Promise<number>; resoudre: (v: number) => void }[] = [];
    const passe = serialiser(() => { const d = differe<number>(); passes.push(d); return d.p; });
    const a = passe();                 // la 1re passe démarre
    const b = passe(); const c = passe(); // deux demandes PENDANT la 1re
    expect(passes).toHaveLength(1);    // rien en parallèle
    passes[0].resoudre(1);
    await Promise.resolve(); await Promise.resolve();
    expect(passes).toHaveLength(2);    // une passe de plus, une seule
    passes[1].resoudre(2);
    expect(await Promise.all([a, b, c])).toEqual([2, 2, 2]); // chacun reçoit le résultat de la DERNIÈRE passe
    expect(passes).toHaveLength(2);
  });

  it('sans demande pendant la passe, il n’y a pas de passe de plus ; la suivante repart normalement', async () => {
    let n = 0;
    const passe = serialiser(async () => (n += 1));
    expect(await passe()).toBe(1);
    expect(await passe()).toBe(2);
    expect(n).toBe(2);
  });

  it('une passe qui jette rend la main aux deux demandeurs, et la suivante n’est pas bloquée', async () => {
    let n = 0;
    const passe = serialiser(async () => { n += 1; if (n === 1) throw new Error('panne'); return n; });
    const a = passe(); const b = passe();
    await expect(a).rejects.toThrow('panne');
    await expect(b).rejects.toThrow('panne');
    expect(await passe()).toBe(2);
  });
});

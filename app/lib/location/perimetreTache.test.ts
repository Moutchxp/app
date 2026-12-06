import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (06/12/2026) — une réponse à une invitation s'exécute DANS le périmètre du préavis de test de sa tâche ; le périmètre ne vient que
 * de la tâche passée par la route (jamais du corps d'une requête) ; une tâche ordinaire : telle quelle.
 */
const vus: unknown[] = [];
let reponse: { ok: true; perimetre: { testId: number; createurEmail: string } | null } | { ok: false; motif: string } = { ok: true, perimetre: null };
/** La lecture du périmètre échoue (base injoignable). */
let panne: Error | null = null;
vi.mock('server-only', () => ({}));
vi.mock('./perimetreDuGeste', () => ({ perimetreDuGeste: async (o: unknown) => { vus.push(o); if (panne !== null) throw panne; return reponse; } }));
const { dansLePerimetreDeLaTache } = await import('./perimetreTache');
const { avecPerimetreTest, perimetreCourant } = await import('./perimetreTest');

beforeEach(() => { vus.length = 0; reponse = { ok: true, perimetre: null }; panne = null; });
const refus = (motif: string) => `refus : ${motif}`;

describe('dansLePerimetreDeLaTache', () => {
  it('la tâche d’un préavis de test : le traitement voit le périmètre du test, pendant tout son travail asynchrone', async () => {
    reponse = { ok: true, perimetre: { testId: 22, createurEmail: 'createur@exemple.test' } };
    const vu: unknown[] = [];
    const r = await dansLePerimetreDeLaTache(64, async () => {
      vu.push(perimetreCourant());
      await new Promise((ok) => setTimeout(ok, 5)); // un mail envoyé plus tard dans la même réponse reste dans le périmètre
      vu.push(perimetreCourant());
      return 'fait';
    }, refus);
    expect(r).toBe('fait');
    expect(vu).toEqual([{ testId: 22, createurEmail: 'createur@exemple.test' }, { testId: 22, createurEmail: 'createur@exemple.test' }]);
    expect(vus).toEqual([{ tacheIds: [64] }]); // la tâche, et elle seule : ni occupation, ni bien
    expect(perimetreCourant()).toBeNull();     // rien ne déborde après la réponse
  });

  it('une tâche ordinaire : le traitement tel quel, hors de tout périmètre', async () => {
    let vu: unknown = 'x';
    expect(await dansLePerimetreDeLaTache(7, async () => { vu = perimetreCourant(); return 'fait'; }, refus)).toBe('fait');
    expect(vu).toBeNull();
    expect(vus).toEqual([{ tacheIds: [7] }]);
  });

  it('aucune tâche (lien inconnu) : le traitement tel quel, sans rien chercher', async () => {
    let appele = false;
    expect(await dansLePerimetreDeLaTache(null, async () => { appele = true; return 'fait'; }, refus)).toBe('fait');
    expect(appele).toBe(true);
    expect(vus).toEqual([]);
  });

  it('périmètre impossible à établir : le refus de la route, et le traitement n’est PAS exécuté', async () => {
    reponse = { ok: false, motif: 'Deux préavis de test dans un même geste : refusé.' };
    let appele = false;
    expect(await dansLePerimetreDeLaTache(64, async () => { appele = true; return 'fait'; }, refus)).toBe('refus : Deux préavis de test dans un même geste : refusé.');
    expect(appele).toBe(false);
  });

  it('une lecture du périmètre qui échoue : l’erreur remonte, le traitement n’est PAS exécuté (jamais un envoi « au cas où »)', async () => {
    panne = new Error('base injoignable');
    let appele = false;
    await expect(dansLePerimetreDeLaTache(64, async () => { appele = true; return 'fait'; }, refus)).rejects.toThrow('base injoignable');
    expect(appele).toBe(false);
  });

  it('déjà dans le périmètre du même test : inchangé ; dans celui d’un AUTRE test : refusé net', async () => {
    reponse = { ok: true, perimetre: { testId: 22, createurEmail: 'createur@exemple.test' } };
    const meme = await avecPerimetreTest({ testId: 22, createurEmail: 'createur@exemple.test' }, () => dansLePerimetreDeLaTache(64, async () => perimetreCourant()?.testId ?? null, () => null));
    expect(meme).toBe(22);
    await expect(avecPerimetreTest({ testId: 9, createurEmail: 'autre@exemple.test' }, () => dansLePerimetreDeLaTache(64, async () => 'fait', refus))).rejects.toThrow(/Deux préavis de test/);
  });
});

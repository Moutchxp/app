import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  boucleContinue, etatApres, suiteDuTour, REGLAGES_CONTINU_DEFAUT,
  type DepsContinu, type EtatContinu, type IssuePasse, type ReglagesContinu,
} from './releveContinue';
import { CONFIG_GESTION_DEFAUT, intervalleContinuValide, RELEVE_CONTINUE_MAX_S, RELEVE_CONTINUE_MIN_S } from './config';

/**
 * LOT 5-DIRECT — LA RELÈVE CONTINUE. MESURÉ avant ce lot : un mail mettait 1 500 minutes (25 h) à apparaître, parce que
 * la relève n'avait AUCUN déclencheur automatique. Trois choses peuvent rendre ce lot inutile, et chacune est éprouvée :
 *   ① la boucle s'arrête d'elle-même — le retard revient, et personne ne s'en aperçoit ;
 *   ② elle lance une capture pendant qu'une autre tourne — deux passes sur la même boîte se marchent dessus ;
 *   ③ elle martèle Gmail quand il refuse — le meilleur moyen de se faire fermer la porte plus longtemps.
 */

const reglages: ReglagesContinu = { ...REGLAGES_CONTINU_DEFAUT, intervalleS: 60 };
const neuf: EtatContinu = { echecsConsecutifs: 0 };
const issue = (o: Partial<IssuePasse> = {}): IssuePasse => ({ resultat: 'ok', captures: 0, ...o });

describe('🔴 ① elle ne s’arrête JAMAIS d’elle-même', () => {
  it('ne rien trouver est son état NORMAL, pas une raison de s’arrêter', () => {
    const s = suiteDuTour(issue({ captures: 0 }), neuf, reglages);
    expect(s.attendreS).toBe(60);
    expect(s.motif).toContain('rien de nouveau');
  });

  it('…et elle le DIT à chaque tour : un silence ne doit pas ressembler à un arrêt', () => {
    expect(suiteDuTour(issue({ captures: 0 }), neuf, reglages).motif).toContain('prochaine relève dans 60 s');
    expect(suiteDuTour(issue({ captures: 3 }), neuf, reglages).motif).toContain('3 message(s) capturé(s)');
  });

  it('aucun compte configuré ne l’arrête pas non plus : elle repartira le jour où il y en aura un', () => {
    expect(suiteDuTour(issue({ resultat: 'inactif', captures: null }), neuf, reglages).attendreS).toBe(60);
  });

  it('AUCUNE situation ne rend « arrêter » — la décision n’a même pas ce mot', () => {
    for (const r of ['ok', 'erreur', 'occupe', 'inactif'] as const) {
      const s = suiteDuTour(issue({ resultat: r, captures: null }), neuf, reglages);
      expect(s.attendreS).toBeGreaterThan(0);
      expect(Object.keys(s)).toEqual(['attendreS', 'motif']);
    }
  });
});

describe('🔴 ② le verrou : jamais deux captures en même temps', () => {
  it('verrou pris → on attend peu et on repasse, on ne force RIEN', () => {
    const s = suiteDuTour(issue({ resultat: 'occupe', captures: null }), neuf, reglages);
    expect(s.attendreS).toBe(REGLAGES_CONTINU_DEFAUT.attenteVerrouS);
    expect(s.motif).toContain('verrou');
  });

  it('l’attente sur verrou est COURTE : on veut reprendre dès qu’il se libère', () => {
    expect(REGLAGES_CONTINU_DEFAUT.attenteVerrouS).toBeLessThan(CONFIG_GESTION_DEFAUT.releveContinueSecondes);
  });

  it('la boucle passe par `relever`, donc par le verrou existant — elle n’en pose pas un second', () => {
    const src = readFileSync('app/lib/gestion/releveContinue.ts', 'utf8');
    // Ce module ne connaît ni verrou, ni base, ni IMAP : il rappelle la passe, un point c'est tout.
    expect(src.split('\n').filter((l) => /^\s*import\b/.test(l))).toEqual([]);
    expect(/verrouGestion|pg_try_advisory_lock|ImapFlow/.test(src)).toBe(false);
  });

  it('un tour n’en déclenche qu’UN : la boucle attend la fin avant de redemander', async () => {
    let enCours = 0;
    let maxSimultane = 0;
    let tours = 0;
    const deps: DepsContinu = {
      relever: async () => {
        enCours += 1; maxSimultane = Math.max(maxSimultane, enCours);
        await Promise.resolve();
        enCours -= 1; tours += 1;
        return issue();
      },
      intervalle: async () => 60,
      attendre: async () => {},
      journal: () => {},
      continuer: () => tours < 5,
      maintenant: () => new Date('2026-09-24T12:00:00Z'),
    };
    await boucleContinue(deps);
    expect(maxSimultane).toBe(1);
  });
});

describe('🔴 ③ elle ne martèle pas — mais, le jour, jamais plus de 5 min sans nouvelle tentative (Arno, 16/12/2026)', () => {
  it('un échec fait attendre, et l’attente DOUBLE à chaque échec d’affilée : 1 min, 2 min, 4 min', () => {
    expect(suiteDuTour(issue({ resultat: 'erreur' }), { echecsConsecutifs: 0 }, reglages).attendreS).toBe(60);
    expect(suiteDuTour(issue({ resultat: 'erreur' }), { echecsConsecutifs: 1 }, reglages).attendreS).toBe(120);
    expect(suiteDuTour(issue({ resultat: 'erreur' }), { echecsConsecutifs: 2 }, reglages).attendreS).toBe(240);
  });

  /**
   * 🔴🔴 Arno (16/12/2026) : « Jour (7h00–21h30, Paris) : après un refus/erreur, tentatives à 1, 2, 4 puis toutes les 5 min AU PLUS ; jamais 15, 30 ou
   * 60 min. » Avant : 30 s doublés jusqu'à 15 min — les trous de journée des 05, 06, 11 et 16/12 en étaient faits.
   */
  it('🔴🔴 …et elle est PLAFONNÉE À 5 MIN : 1, 2, 4, puis 5, 5, 5… — jamais 15, 30 ni 60 min', async () => {
    const { attenteApresEchecS } = await import('./releveContinue');
    expect(REGLAGES_CONTINU_DEFAUT).toEqual({ backoffBaseS: 60, backoffMaxS: 300, attenteVerrouS: 10 });
    expect([1, 2, 3, 4, 5, 6, 10, 50].map((n) => attenteApresEchecS(n))).toEqual([60, 120, 240, 300, 300, 300, 300, 300]);
    expect(attenteApresEchecS(0)).toBe(60);
    expect(suiteDuTour(issue({ resultat: 'erreur' }), { echecsConsecutifs: 20 }, reglages).attendreS).toBe(300);
    expect(REGLAGES_CONTINU_DEFAUT.backoffMaxS).toBeLessThanOrEqual(5 * 60);
  });

  it('un SUCCÈS remet le compteur à zéro : seuls les échecs d’AFFILÉE allongent l’attente', () => {
    expect(etatApres(issue({ resultat: 'erreur' }), { echecsConsecutifs: 2 }).echecsConsecutifs).toBe(3);
    expect(etatApres(issue(), { echecsConsecutifs: 5 }).echecsConsecutifs).toBe(0);
    expect(etatApres(issue({ resultat: 'occupe' }), { echecsConsecutifs: 5 }).echecsConsecutifs).toBe(0);
  });

  it('de bout en bout : elle patiente, puis repart quand le serveur revient', async () => {
    const resultats: IssuePasse['resultat'][] = ['erreur', 'erreur', 'ok', 'ok'];
    const dodos: number[] = [];
    let i = 0;
    await boucleContinue({
      relever: async () => issue({ resultat: resultats[i++] }),
      intervalle: async () => 60,
      attendre: async (s) => { dodos.push(s); },
      journal: () => {},
      continuer: () => i < resultats.length,
      maintenant: () => new Date('2026-09-24T12:00:00Z'),
    });
    expect(dodos).toEqual([60, 120, 60]); // deux attentes croissantes, puis l'intervalle ordinaire
  });
});

/**
 * 🔴🔴 Arno (16/12/2026) : « À 7h00 : reprise forcée du rythme de jour + passe immédiate. » Le compteur d'échecs traversait la nuit : après une nuit de
 * refus, la première relève du jour qui échouait attendait d'emblée le plafond — le débordement du matin (« Résolu » à 9h20, 10h15).
 */
describe('🔴🔴 à la fin de la nuit, le jour repart de zéro (Arno, 16/12/2026)', () => {
  it('une nuit d’échecs, puis un échec au premier tour du jour : l’attente est celle d’un PREMIER échec (1 min), et le journal le dit', async () => {
    const attentes: number[] = []; const journal: string[] = []; let n = 0;
    const nuit = { attendreS: 1800, a: '06h30' };
    await boucleContinue({
      relever: async () => { n += 1; return issue({ resultat: n <= 4 ? 'erreur' : 'ok' }); },
      intervalle: async () => 60,
      attendre: async (s) => { attentes.push(s); },
      journal: (l) => journal.push(l),
      continuer: () => n < 5,
      maintenant: () => new Date('2026-12-16T06:00:00Z'),
      // trois passes de nuit (toutes en échec), puis le jour
      rythme: async () => (n <= 3 ? nuit : null),
    });
    expect(attentes).toEqual([1800, 1800, 1800, 60]); // 4e passe : le jour, 1 min — pas 300 s (le plafond qu'aurait valu un 4e échec d'affilée)
    expect(journal.some((l) => l.includes('fin de la nuit — rythme de jour repris, 3 échec(s) de la nuit oublié(s)'))).toBe(true);
    expect(journal.filter((l) => l.includes('fin de la nuit'))).toHaveLength(1);
  });

  it('une nuit SANS échec ne dit rien de plus au matin (pas de ligne inutile) ; le jour, le compteur reste celui d’avant', async () => {
    const journal: string[] = []; const attentes: number[] = []; let n = 0;
    await boucleContinue({
      relever: async () => { n += 1; return issue({ resultat: n === 3 || n === 4 ? 'erreur' : 'ok' }); },
      intervalle: async () => 60, attendre: async (s) => { attentes.push(s); }, journal: (l) => journal.push(l),
      continuer: () => n < 5, maintenant: () => new Date('2026-12-16T06:00:00Z'),
      rythme: async () => (n === 1 ? { attendreS: 1800, a: '06h30' } : null),
    });
    expect(journal.some((l) => l.includes('fin de la nuit'))).toBe(false);
    expect(attentes).toEqual([1800, 60, 60, 120]); // deux échecs d'affilée LE JOUR : 1 min puis 2 min, comme toujours
  });
});

describe('l’intervalle vit en base, et se relit à chaque tour', () => {
  it('le défaut est 60 s — un mail apparaît dans la minute', () => {
    expect(CONFIG_GESTION_DEFAUT.releveContinueSecondes).toBe(60);
  });

  it('une valeur absente, nulle ou aberrante retombe sur le défaut', () => {
    for (const v of [undefined, null, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(intervalleContinuValide(v as number)).toBe(60);
    }
  });

  it('les bornes mordent des DEUX côtés', () => {
    expect(intervalleContinuValide(3)).toBe(RELEVE_CONTINUE_MIN_S);
    expect(intervalleContinuValide(99_999)).toBe(RELEVE_CONTINUE_MAX_S);
    expect(intervalleContinuValide(30)).toBe(30);
  });

  it('🔴 il est RELU à chaque tour : changer le réglage n’exige aucun redémarrage', async () => {
    const intervalles = [60, 30, 15];
    const dodos: number[] = [];
    let i = 0;
    await boucleContinue({
      relever: async () => issue(),
      intervalle: async () => intervalles[i],
      attendre: async (s) => { dodos.push(s); i += 1; },
      journal: () => {},
      continuer: () => i < intervalles.length,
      maintenant: () => new Date('2026-09-24T12:00:00Z'),
    });
    expect(dodos).toEqual([60, 30, 15]);
  });

  it('les bornes du code et celles de la migration 238 disent la MÊME chose', () => {
    const mig = readFileSync('db/migrations/238_gestion_releve_continue.sql', 'utf8');
    expect(mig).toContain(`BETWEEN ${RELEVE_CONTINUE_MIN_S} AND ${RELEVE_CONTINUE_MAX_S}`);
    expect(mig).toContain(`DEFAULT ${CONFIG_GESTION_DEFAUT.releveContinueSecondes}`);
  });
});

describe('garanties STATIQUES — aucune connexion réelle, aucune nouveauté réseau', () => {
  const cli = readFileSync('app/scripts/relever-gestion-continu.ts', 'utf8');

  it('le CLI réutilise la relève EXISTANTE : il n’ouvre aucune connexion par lui-même', () => {
    expect(cli).toContain("await import('../lib/gestion/releveReelle')");
    // Sur les lignes de CODE seulement : le commentaire d'en-tête CITE `imapflow` pour expliquer pourquoi les imports
    //   sont dynamiques — c'est voulu, et une assertion sur la prose rougirait pour une bonne explication.
    const code = cli.split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join('\n');
    expect(/imapflow|ImapFlow|nodemailer|creerClient/.test(code)).toBe(false);
  });

  it('il s’arrête PROPREMENT : le tour en cours se termine, le verrou est rendu', () => {
    expect(cli).toContain("process.on('SIGINT'");
    expect(cli).toContain("process.on('SIGTERM'");
    expect(cli).toContain('arrêt après le tour en cours');
  });

  /**
   * ⚠️ CE TEST EXIGEAIT « NON INSTALLÉ », et cette phrase-là est devenue FAUSSE le 25/09/2026 : le job est activé,
   * par décision d'Arno, après l'incident des dix heures sans relève. On ne garde donc pas l'assertion « pas encore
   * installé » — figer un état transitoire fait rougir un test pour une bonne nouvelle. Ce qui reste, et qui compte,
   * c'est la FORME du job : longue durée, sans relais, sans secret.
   */
  it('le job launchd est de type LONGUE DURÉE, sans shell, sans secret', () => {
    const plist = readFileSync('ops/com.sansvisavis.gestion-continu.plist', 'utf8');
    // Les assertions « ne contient PAS » portent sur le PLIST EFFECTIF, jamais sur l'en-tête documentaire : celui-ci
    //   CITE `/bin/zsh` pour expliquer pourquoi on ne s'en sert plus, et un test qui rougit sur une bonne explication
    //   finit par être contourné (même arbitrage que pour `imapflow`, plus haut).
    const effectif = plist.replace(/<!--[\s\S]*?-->/g, '');
    // `KeepAlive` et NON `StartInterval` : ce dernier lancerait un second processus par-dessus le premier.
    expect(plist).toContain('<key>KeepAlive</key>');
    expect(effectif).not.toContain('<key>StartInterval</key>');
    // Le job vise le MÊME point d'entrée que `npm run gestion:relever-continu` : deux définitions qui divergent, et
    //   l'ordonnanceur lancerait autre chose que ce qu'on éprouve.
    expect(effectif).toContain('app/scripts/relever-gestion-continu.ts');
    // AUCUN SHELL : l'ancienne version passait par `/bin/zsh -lc` et dépendait du shell de login pour trouver `node`.
    //   Une panne d'ordonnanceur est silencieuse — moins il y a de relais, mieux c'est.
    expect(effectif).not.toContain('/bin/zsh');
    // MESURÉ le 25/09/2026 : sans ces deux variables, `pg` n'envoie aucun nom d'utilisateur (le DATABASE_URL n'en
    //   porte pas) et PostgreSQL refuse la connexion — FATAL 28000.
    expect(effectif).toContain('<key>USER</key>');
    expect(effectif).toContain('<key>LOGNAME</key>');
    // 🔒 AUCUN SECRET : ils restent dans `.env`, que le CLI charge lui-même en chemin absolu.
    expect(effectif).not.toContain('DATABASE_URL');
    expect(effectif).not.toContain('postgresql://');
  });

  it('le bouton « Relever maintenant » n’est pas touché : il reste le déclencheur manuel', () => {
    const route = readFileSync('app/(admin)/api/admin/gestion/relever/route.ts', 'utf8');
    expect(route).toContain('DÉCLENCHEUR MANUEL');
  });
});

describe('🔴 (Arno, 04/12/2026 — svav-prod) la ligne « échec N » dit POURQUOI (la réponse du serveur IMAP)', () => {
  it('la raison suit le délai ; sans raison : la ligne d’avant, au caractère près', () => {
    const r = { ...REGLAGES_CONTINU_DEFAUT, intervalleS: 60 };
    expect(suiteDuTour({ resultat: 'erreur', captures: null, raison: 'Command failed (réponse du serveur : NO [THROTTLED] ; commande LOGIN)' }, { echecsConsecutifs: 0 }, r).motif)
      .toBe('échec 1 — nouvelle tentative dans 60 s — Command failed (réponse du serveur : NO [THROTTLED] ; commande LOGIN)');
    // (16/12/2026) le plafond du jour est 5 min — plus jamais « 900 s »
    expect(suiteDuTour({ resultat: 'erreur', captures: null }, { echecsConsecutifs: 6 }, r).motif).toBe('échec 7 — nouvelle tentative dans 300 s');
  });
});

describe('🔴🔴 (Arno, 15/12/2026) le RYTHME DE NUIT : une relève par créneau, la nuit ; le jour, comme avant', () => {
  const nuit = { attendreS: 1792, a: '22h00' };
  it('après un succès : jusqu’au créneau suivant — la ligne dit l’heure, et commence toujours par « rien de nouveau » / « N message(s) capturé(s) »', () => {
    expect(suiteDuTour(issue(), neuf, { ...reglages, nuit })).toEqual({ attendreS: 1792, motif: 'rien de nouveau — prochaine relève à 22h00 (rythme de nuit)' });
    expect(suiteDuTour(issue({ captures: 2 }), neuf, { ...reglages, nuit }).motif).toBe('2 message(s) capturé(s) — prochaine relève à 22h00 (rythme de nuit)');
  });
  it('après un échec : PAS de nouvelle tentative avant le créneau (la boîte est à sa limite) ; la ligne garde son format, raison comprise', () => {
    const s = suiteDuTour(issue({ resultat: 'erreur', raison: 'Command failed (NO Account exceeded…)' }), { echecsConsecutifs: 3 }, { ...reglages, nuit });
    expect(s).toEqual({ attendreS: 1792, motif: 'échec 4 — nouvelle tentative dans 1792 s — Command failed (NO Account exceeded…)' });
    expect(/^.chec \d+ . nouvelle tentative dans \d+ s(?: . (.*))?$/.test(s.motif)).toBe(true); // le relevé de nuit et le suivi la lisent ainsi
  });
  it('une autre passe tient le verrou : on repasse vite, comme avant (c’est « Relever maintenant », à toute heure) ; le jour : rien ne change', () => {
    expect(suiteDuTour(issue({ resultat: 'occupe', captures: null }), neuf, { ...reglages, nuit }).attendreS).toBe(REGLAGES_CONTINU_DEFAUT.attenteVerrouS);
    expect(suiteDuTour(issue(), neuf, { ...reglages, nuit: null })).toEqual(suiteDuTour(issue(), neuf, reglages));
  });
  it('la boucle demande le rythme APRÈS la passe (aucune dérive) et attend jusqu’au créneau ; un rythme en panne : le rythme du jour', async () => {
    const ordre: string[] = [];
    const attentes: number[] = [];
    let n = 0;
    const deps: DepsContinu = {
      relever: async () => { ordre.push('passe'); n += 1; return issue(); },
      intervalle: async () => 60,
      attendre: async (s) => { attentes.push(s); },
      journal: () => {},
      continuer: () => n < 3,
      maintenant: () => new Date('2026-12-14T21:00:00Z'),
      rythme: async () => { ordre.push('rythme'); if (n === 2) throw new Error('base muette'); return n === 1 ? nuit : null; },
    };
    await boucleContinue(deps);
    expect(ordre).toEqual(['passe', 'rythme', 'passe', 'rythme', 'passe', 'rythme']);
    expect(attentes).toEqual([1792, 60]);
  });
});

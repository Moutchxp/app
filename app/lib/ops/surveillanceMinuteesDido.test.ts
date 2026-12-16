import { describe, expect, it } from 'vitest';
import {
  CLE_DIDO, cleUnite, compterEchecUnite, controler, estMinutee, lireEtat, lireMotifDido, noterEnAttente, planifier, planifierEchecUnite,
  REGLAGES_DEFAUT, SEUILS, type Controles, type Etat, type EtatUnite, type HistoriqueDido, type Sondes,
} from './surveillance';
import { MARQUE_SOURCE_INDISPONIBLE } from '../sitadel/sourceExterieure';

/**
 * 🔴🔴 Arno (05/12/2026) — « ⚠ Échec de svav-veille.service » puis « ✅ Résolu » toutes les 15 minutes, pour DiDo en HTTP 504.
 * Unités déclenchées par un minuteur : mail au 3e échec consécutif, UN « Résolu » à la réussite suivante. Services permanents :
 * alerte immédiate inchangée. DiDo injoignable plus de 24 h : UN mail, UN « de nouveau joignable », rien entre les deux.
 */

const T0 = new Date('2026-12-05T08:00:00Z');
const plus = (d: Date, minutes: number) => new Date(d.getTime() + minutes * 60_000);
const H = 60;
const SANS_RECAP = { ...REGLAGES_DEFAUT, recapQuotidien: false };
const machine = 'svav-prod';
const VEILLE = 'svav-veille.service';
const CLE = cleUnite(VEILLE);

const ACTIF: EtatUnite = { charge: 'loaded', actif: 'active', sousEtat: 'running', fichier: 'enabled' };
const ABSENT: EtatUnite = { charge: 'not-found', actif: 'inactive', sousEtat: 'dead', fichier: '' };
const veilleEchouee = (fin: string): EtatUnite => ({ charge: 'loaded', actif: 'failed', sousEtat: 'failed', fichier: 'static', resultat: 'exit-code', finLe: fin, declenchePar: 'svav-veille.timer' });
const veilleReussie = (fin: string): EtatUnite => ({ charge: 'loaded', actif: 'inactive', sousEtat: 'dead', fichier: 'static', resultat: 'success', finLe: fin, declenchePar: 'svav-veille.timer' });
const veilleEnCours: EtatUnite = { charge: 'loaded', actif: 'activating', sousEtat: 'start', fichier: 'static', resultat: 'exit-code', finLe: 'ancien', declenchePar: 'svav-veille.timer' };

function sondes(unites: Record<string, EtatUnite>, enEchec: string[], sur: Partial<Sondes> = {}): Sondes {
  return {
    etatUnite: async (u) => unites[u] ?? (u.startsWith('svav-') && u !== 'svav-next.service' && u !== 'svav-minio.service' ? ABSENT : ACTIF),
    unitesSvavEnEchec: async () => enEchec,
    site: async () => ({ statut: 200, dureeMs: 300 }),
    certificat: async () => ({ expireLe: plus(T0, 60 * 24 * H) }),
    // (les essais avancent de 30 h : des sauvegardes « à venir » restent fraîches tout du long)
    derniereSauvegardeLocale: async () => plus(T0, 40 * H),
    estMonte: async () => true,
    derniereSauvegardeOvh: async () => plus(T0, 40 * H),
    occupation: async () => 0.4,
    base: async () => ({ derniereReleveOk: null }),
    ...sur,
  };
}
const suivies = (e: Etat) => [...new Set([...Object.keys(e.echecsUnites ?? {}), ...Object.entries(e.problemes).filter(([, s]) => s.resolutionConstatee).map(([c]) => c)]
  .filter((c) => c.startsWith('unite:')).map((c) => c.slice(6)))];

/** Une passe périodique complète, comme scripts/surveillance.ts : contrôles → noterEnAttente → planifier → état après envoi. */
async function passe(etat: Etat, s: Sondes, t: Date): Promise<{ etat: Etat; sujets: string[]; controles: Controles }> {
  const controles = await controler(s, REGLAGES_DEFAUT, t, suivies(etat));
  const base = noterEnAttente(etat, controles, t);
  const envois = planifier(base, controles, t, SANS_RECAP, machine);
  return { etat: envois.reduce((acc, x) => x.appliquer(acc), base), sujets: envois.map((x) => x.mail.sujet), controles };
}
/** L'alerte OnFailure, comme scripts/surveillance.ts --unite=… */
function onFailure(etat: Etat, u: EtatUnite, t: Date): { etat: Etat; sujets: string[] } {
  const minutee = estMinutee(u);
  const base = minutee ? compterEchecUnite(etat, cleUnite(VEILLE), u.finLe || t.toISOString(), t) : etat;
  const e = planifierEchecUnite(base, VEILLE, 'journal', t, machine, { minutee });
  return { etat: e ? e.appliquer(base) : base, sujets: e ? [e.mail.sujet] : [] };
}

describe('unités déclenchées par un minuteur : mail au 3e échec consécutif, un seul « Résolu »', () => {
  it('estMinutee : TriggeredBy=…timer', () => {
    expect(estMinutee(veilleEchouee('x'))).toBe(true);
    expect(estMinutee(ACTIF)).toBe(false);
    expect(estMinutee(null)).toBe(false);
  });

  it('1 ou 2 échecs isolés → aucun mail (ni ⚠ ni ✅), mais le contrôle reste affiché en ⚠ dans « ÉTAT DE TOUS LES CONTRÔLES »', async () => {
    let etat = lireEtat(null);
    const sujets: string[] = [];
    // échec n°1 (OnFailure, puis contrôle périodique pendant que l'unité est en échec)
    let r = onFailure(etat, veilleEchouee('f1'), T0); etat = r.etat; sujets.push(...r.sujets);
    let p = await passe(etat, sondes({ [VEILLE]: veilleEchouee('f1') }, [VEILLE]), plus(T0, 5)); etat = p.etat; sujets.push(...p.sujets);
    expect(p.controles.lignes.some((l) => l.ok === false && l.detail.includes(VEILLE))).toBe(true);
    expect(etat.echecsUnites?.[CLE]?.n).toBe(1); // vu deux fois, compté UNE fois
    // relancée par le minuteur : en cours → rien
    p = await passe(etat, sondes({ [VEILLE]: veilleEnCours }, []), plus(T0, 15)); etat = p.etat; sujets.push(...p.sujets);
    // échec n°2
    r = onFailure(etat, veilleEchouee('f2'), plus(T0, 16)); etat = r.etat; sujets.push(...r.sujets);
    expect(etat.echecsUnites?.[CLE]?.n).toBe(2);
    // puis une passe RÉUSSIE → le compte repart à zéro, toujours aucun mail
    p = await passe(etat, sondes({ [VEILLE]: veilleReussie('ok1') }, []), plus(T0, 35)); etat = p.etat; sujets.push(...p.sujets);
    expect(etat.echecsUnites).toBeUndefined();
    expect(sujets).toEqual([]);
  });

  it('3 échecs consécutifs → UN seul mail ; les passes relancées entre deux échecs ne font PAS de « Résolu » ; la réussite → UN « Résolu »', async () => {
    let etat = lireEtat(null);
    const sujets: string[] = [];
    let t = T0;
    for (const fin of ['f1', 'f2', 'f3', 'f4', 'f5']) {
      const r = onFailure(etat, veilleEchouee(fin), t); etat = r.etat; sujets.push(...r.sujets);
      let p = await passe(etat, sondes({ [VEILLE]: veilleEchouee(fin) }, [VEILLE]), plus(t, 5)); etat = p.etat; sujets.push(...p.sujets);
      p = await passe(etat, sondes({ [VEILLE]: veilleEnCours }, []), plus(t, 15)); etat = p.etat; sujets.push(...p.sujets);
      t = plus(t, 15);
    }
    expect(sujets).toEqual([`[SVAV serveur] ⚠ Échec de ${VEILLE}`]);
    const p = await passe(etat, sondes({ [VEILLE]: veilleReussie('ok') }, []), plus(t, 5));
    expect(p.sujets).toEqual([`[SVAV serveur] ✅ Résolu : Échec de ${VEILLE}`]);
    expect(p.etat.problemes).toEqual({});
    expect(p.etat.echecsUnites).toBeUndefined();
    // et plus rien ensuite
    expect((await passe(p.etat, sondes({ [VEILLE]: veilleReussie('ok') }, []), plus(t, 10))).sujets).toEqual([]);
  });

  it('le mail du 3e échec dit combien d\'échecs consécutifs, et depuis quand', () => {
    let etat = lireEtat(null);
    etat = onFailure(etat, veilleEchouee('f1'), T0).etat;
    etat = onFailure(etat, veilleEchouee('f2'), plus(T0, 15)).etat;
    const base = compterEchecUnite(etat, CLE, 'f3', plus(T0, 30));
    const e = planifierEchecUnite(base, VEILLE, 'ligne 30', plus(T0, 30), machine, { minutee: true });
    expect(e?.mail.corps).toMatch(/3 échecs consécutifs depuis le 05\/12\/2026( à)? 09:00/);
    expect(e?.mail.corps).toContain('quand l\'unité aura de nouveau réussi une passe');
    expect(e?.mail.corps).toContain('ligne 30');
  });

  it('sans OnFailure (alerte non installée), le contrôle périodique compte seul et annonce au 3e échec', async () => {
    let etat = lireEtat(null);
    const sujets: string[] = [];
    for (const [i, fin] of ['f1', 'f2', 'f3'].entries()) {
      const p = await passe(etat, sondes({ [VEILLE]: veilleEchouee(fin) }, [VEILLE]), plus(T0, 15 * i)); etat = p.etat; sujets.push(...p.sujets);
    }
    expect(sujets).toEqual([`[SVAV serveur] ⚠ Unité ${VEILLE} en échec`]);
  });
});

describe('services permanents : alerte immédiate inchangée', () => {
  it('svav-gestion-continu en échec → mail dès le 1er échec (OnFailure) et au 1er contrôle périodique', async () => {
    const permanent = 'svav-gestion-continu.service';
    const e = planifierEchecUnite(lireEtat(null), permanent, 'journal', T0, machine, { minutee: false });
    expect(e?.mail.sujet).toBe(`[SVAV serveur] ⚠ Échec de ${permanent}`);
    const p = await passe(lireEtat(null), sondes({ [permanent]: { charge: 'loaded', actif: 'failed', sousEtat: 'failed', fichier: 'enabled', declenchePar: '' } }, [permanent]), T0);
    // (16/12/2026) le service tombé ET la fraîcheur de la relève (« plantage », puisque le service n'est pas actif) partent dans le MÊME mail
    expect(p.sujets).toEqual([`[SVAV serveur] ⚠ 2 problèmes : Relève Gestion arrêtée (${permanent} : failed) ; Relève Gestion : aucune passe réussie — plantage`]);
  });

  it('svav-next arrêté → mail immédiat (contrôle des services essentiels)', async () => {
    const p = await passe(lireEtat(null), sondes({ 'svav-next.service': { charge: 'loaded', actif: 'failed', sousEtat: 'failed', fichier: 'enabled' } }, []), T0);
    expect(p.sujets).toEqual(['[SVAV serveur] ⚠ Service svav-next arrêté (failed)']);
  });
});

describe('DiDo injoignable plus de 24 h : un mail, puis un seul « de nouveau joignable »', () => {
  const VEILLE_ACTIVEE = { 'svav-veille.timer': { charge: 'loaded', actif: 'active', sousEtat: 'waiting', fichier: 'enabled' } };
  const ERREUR = `${MARQUE_SOURCE_INDISPONIBLE} — DiDo métadonnées HTTP 504 pour rid 8b35affb-55fc-4c1f-915b-7750f974446a (3 tentatives)`;
  const indispo = (premier: Date, dernier: Date): HistoriqueDido => ({ premierEchec: premier, dernierEchec: dernier, derniereErreur: ERREUR, dernierJoignable: plus(premier, -15) });
  const joignable = (le: Date): HistoriqueDido => ({ premierEchec: null, dernierEchec: null, derniereErreur: null, dernierJoignable: le });
  const avec = (h: HistoriqueDido) => sondes(VEILLE_ACTIVEE, [], { sourceDido: async () => h });

  it('lireMotifDido : code HTTP et rid', () => {
    expect(lireMotifDido(ERREUR)).toEqual({ code: 'HTTP 504', rid: '8b35affb-55fc-4c1f-915b-7750f974446a' });
    expect(lireMotifDido(null)).toEqual({ code: null, rid: null });
  });

  it('indisponible depuis moins de 24 h → affiché, aucun mail ; au-delà → UN mail (date du 1er échec, dernier code, rid) ; aucun rappel ; retour → UN mail', async () => {
    let etat = lireEtat(null);
    const sujets: string[] = [];
    const corps: string[] = [];
    const debut = T0;
    // de 0 à 30 h, une passe toutes les 5 min
    for (let m = 0; m <= 30 * H; m += 5) {
      const t = plus(debut, m);
      const controles = await controler(avec(indispo(debut, t)), REGLAGES_DEFAUT, t);
      if (m === 60) expect(controles.lignes.find((l) => l.quoi === 'Source DiDo (Sitadel)')?.ok).toBeNull();
      const base = noterEnAttente(etat, controles, t);
      const envois = planifier(base, controles, t, SANS_RECAP, machine);
      sujets.push(...envois.map((x) => x.mail.sujet)); corps.push(...envois.map((x) => x.mail.corps));
      etat = envois.reduce((acc, x) => x.appliquer(acc), base);
    }
    expect(sujets).toEqual([`[SVAV serveur] ⚠ DiDo (Sitadel) injoignable depuis plus de ${SEUILS.didoIndisponibleHeures} h`]);
    expect(corps[0]).toContain('premier échec');
    expect(corps[0]).toMatch(/05\/12\/2026( à)? 09:00/);
    expect(corps[0]).toContain('HTTP 504');
    expect(corps[0]).toContain('8b35affb-55fc-4c1f-915b-7750f974446a');
    // retour
    let t = plus(debut, 30 * H + 5);
    let c = await controler(avec(joignable(t)), REGLAGES_DEFAUT, t);
    let envois = planifier(noterEnAttente(etat, c, t), c, t, SANS_RECAP, machine);
    expect(envois.map((x) => x.mail.sujet)).toEqual(['[SVAV serveur] ✅ Résolu : DiDo de nouveau joignable']);
    etat = envois.reduce((acc, x) => x.appliquer(acc), noterEnAttente(etat, c, t));
    t = plus(t, 5);
    c = await controler(avec(joignable(t)), REGLAGES_DEFAUT, t);
    envois = planifier(noterEnAttente(etat, c, t), c, t, SANS_RECAP, machine);
    expect(envois).toEqual([]);
  });

  it('un contrôle DiDo impossible (base illisible) ou la veille désactivée ne font PAS de « de nouveau joignable »', async () => {
    let etat = lireEtat(null);
    const t = plus(T0, 25 * H);
    const c = await controler(avec(indispo(T0, t)), REGLAGES_DEFAUT, t);
    etat = planifier(noterEnAttente(etat, c, t), c, t, SANS_RECAP, machine).reduce((acc, x) => x.appliquer(acc), etat);
    expect(Object.keys(etat.problemes)).toEqual([CLE_DIDO]);
    const casse = sondes(VEILLE_ACTIVEE, [], { sourceDido: async () => { throw new Error('base injoignable'); } });
    const c2 = await controler(casse, REGLAGES_DEFAUT, plus(t, 5));
    expect(planifier(etat, c2, plus(t, 5), SANS_RECAP, machine).map((x) => x.mail.sujet)).toEqual([]);
    const c3 = await controler(sondes({}, [], { sourceDido: async () => joignable(t) }), REGLAGES_DEFAUT, plus(t, 10));
    expect(planifier(etat, c3, plus(t, 10), SANS_RECAP, machine)).toEqual([]);
  });

  it('veille non activée → le contrôle DiDo n\'est pas fait', async () => {
    let appele = false;
    await controler(sondes({}, [], { sourceDido: async () => { appele = true; return joignable(T0); } }), REGLAGES_DEFAUT, T0);
    expect(appele).toBe(false);
  });
});

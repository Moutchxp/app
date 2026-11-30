import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, readdirSync, readFileSync, symlinkSync, mkdirSync, existsSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { empreinteRetraits, lireArchive, MAX_SUPPRESSIONS, minutesDe, moinsMois, planRotation, semaineIso, type FichierOvh } from './rotationOvh';
import { RELEVE_OVH_2026_11_30 } from './rotationOvhReleve';
import { executerRotation, lireMode, maintenantParis, type DepsRotation } from '../../scripts/rotation-ovh';
import { SEUILS } from './surveillance';

/**
 * ══ 🔴🔴 Arno (30/11/2026, 23h36, « ok pour moi ») — la rotation de l'espace de sauvegarde OVH. La règle, éprouvée sur les 59 VRAIS noms du relevé de
 * 23h30, puis sur des cas limites ; la commande, sur un dossier fictif (aucun disque réel, aucun serveur). ══════════════════════════════════════════
 */
const GO = 1e9;
const RELEVE: FichierOvh[] = RELEVE_OVH_2026_11_30.map(([nom, g]) => ({ nom, taille: g * GO }));
const NUIT_30 = minutesDe(2026, 11, 30, 23, 30);
const nom = (a: number, m: number, j: number, h = 3, mi = 30): string => `svav-${a}-${String(m).padStart(2, '0')}-${String(j).padStart(2, '0')}_${String(h).padStart(2, '0')}${String(mi).padStart(2, '0')}.tar.zst.age`;
/** Une archive par nuit, de `debut` à `fin` (inclus), 7 Go. */
const nuits = (debut: Date, fin: Date): FichierOvh[] => {
  const out: FichierOvh[] = [];
  for (let d = new Date(debut); d <= fin; d = new Date(d.getTime() + 86400000)) out.push({ nom: nom(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()), taille: 7 * GO });
  return out;
};
const garde = (p: ReturnType<typeof planRotation>) => p.archives.filter((a) => a.garde).map((a) => a.nom);
const retire = (p: ReturnType<typeof planRotation>) => p.aRetirer.map((a) => a.nom);

describe('🔴 les 59 archives réelles du 30/11/2026 à 23h30', () => {
  const p = planRotation([...RELEVE, { nom: '.ftpquota', taille: 9500 }, { nom: '.banner', taille: 512 }], NUIT_30);
  it('59 archives : 31 gardées, 28 retirées ; .ftpquota et .banner jamais touchés ; aucun garde-fou', () => {
    expect(RELEVE).toHaveLength(59);
    expect([p.archives.length, garde(p).length, retire(p).length, p.refus]).toEqual([59, 31, 28, null]);
    expect(p.ignores).toEqual(['.ftpquota', '.banner']);
  });
  it('les 14 derniers jours (depuis le 16/11 à 23h30) : TOUTES gardées, les mises en production comprises', () => {
    const recentes = RELEVE.filter((f) => lireArchive(f)!.minutes >= NUIT_30 - 14 * 1440).map((f) => f.nom);
    expect(recentes).toHaveLength(24);
    expect(recentes.every((n) => garde(p).includes(n))).toBe(true);
    expect(recentes).toContain('svav-2026-11-28_1712.tar.zst.age');
  });
  it('de 14 jours à 2 mois : la plus récente de chaque semaine ISO (W42 à W47) ; la toute première (14/10, 20h58) toujours', () => {
    expect(garde(p).filter((n) => n < 'svav-2026-11-17')).toEqual([
      'svav-2026-10-14_2058.tar.zst.age', 'svav-2026-10-18_0330.tar.zst.age', 'svav-2026-10-25_0330.tar.zst.age', 'svav-2026-11-01_0330.tar.zst.age',
      'svav-2026-11-08_0330.tar.zst.age', 'svav-2026-11-15_0330.tar.zst.age', 'svav-2026-11-16_0330.tar.zst.age']);
    expect(retire(p)[0]).toBe('svav-2026-10-15_0330.tar.zst.age');
    expect(retire(p)).toContain('svav-2026-10-15_1116.tar.zst.age');
  });
  it('environ 197 Go libérés ; empreinte stable', () => {
    expect(Math.round(p.aRetirer.reduce((n, a) => n + a.taille, 0) / GO)).toBe(197);
    expect(empreinteRetraits(p)).toBe(empreinteRetraits(planRotation([...RELEVE].reverse(), NUIT_30)));
  });
});

describe('les cas limites', () => {
  it('semaines ISO : lundi / dimanche, 53e semaine, passage d’année', () => {
    expect([semaineIso(minutesDe(2026, 11, 15, 23, 59)), semaineIso(minutesDe(2026, 11, 16, 0, 0))]).toEqual(['2026-W46', '2026-W47']);
    expect([semaineIso(minutesDe(2026, 12, 31)), semaineIso(minutesDe(2027, 1, 1)), semaineIso(minutesDe(2027, 1, 4))]).toEqual(['2026-W53', '2026-W53', '2027-W01']);
    expect([semaineIso(minutesDe(2025, 12, 29)), semaineIso(minutesDe(2026, 1, 1))]).toEqual(['2026-W01', '2026-W01']);
  });
  it('mois civils : « moins 2 mois » le 31 → dernier jour du mois ; « moins 12 mois » change d’année', () => {
    expect(new Date(moinsMois(minutesDe(2026, 12, 31, 3, 30), 2) * 60000).toISOString()).toBe('2026-10-31T03:30:00.000Z');
    expect(new Date(moinsMois(minutesDe(2027, 4, 30), 2) * 60000).toISOString()).toBe('2027-02-28T00:00:00.000Z');
    expect(new Date(moinsMois(minutesDe(2027, 1, 15), 12) * 60000).toISOString()).toBe('2026-01-15T00:00:00.000Z');
  });
  it('une année entière de nuits (14/10/2026 → 14/10/2027) : 14 jours tous, puis une par semaine, puis une par mois, la première toujours', () => {
    const tout = nuits(new Date(Date.UTC(2026, 9, 14)), new Date(Date.UTC(2027, 9, 14)));
    tout[0] = { nom: 'svav-2026-10-14_2058.tar.zst.age', taille: 7 * GO };
    const p = planRotation(tout, minutesDe(2027, 10, 14, 4, 0));
    const g = garde(p);
    expect(g[0]).toBe('svav-2026-10-14_2058.tar.zst.age');
    expect(g.at(-1)).toBe(nom(2027, 10, 14));
    expect(g.filter((n) => n >= 'svav-2027-09-30_0330')).toHaveLength(15);                       // les 14 derniers jours (+ le jour même)
    expect(g.filter((n) => n >= 'svav-2027-08-14' && n < 'svav-2027-09-30')).toHaveLength(8);    // une par semaine ISO (W33 entamée … W40 entamée)
    expect(g).toContain(nom(2027, 7, 31)); expect(g).toContain(nom(2027, 1, 31)); expect(g).not.toContain(nom(2027, 1, 30)); // une par mois (la plus récente)
    expect(g).toContain(nom(2026, 12, 31)); expect(g).toContain(nom(2026, 11, 30));             // décembre et novembre 2026 : dans les 12 mois
    // au-delà de 12 mois : seule la première (le 20/11/2027, octobre 2026 est au-delà ; seule la 14/10 20h58 reste)
    const tard = planRotation(tout, minutesDe(2027, 11, 20, 4, 0));
    expect([...garde(tard), ...tard.reportees.map((a) => a.nom)].filter((n) => n < 'svav-2026-11')).toEqual(['svav-2026-10-14_2058.tar.zst.age', ...tard.reportees.filter((a) => a.nom < 'svav-2026-11').map((a) => a.nom)]);
    expect(tard.archives.filter((a) => a.nom < 'svav-2026-11' && a.garde).map((a) => a.nom)).toEqual(['svav-2026-10-14_2058.tar.zst.age']);
    expect(p.aRetirer).toHaveLength(MAX_SUPPRESSIONS);                                              // au plus 40 par passage, les plus anciennes d'abord
    expect(p.aRetirer[0].nom).toBe(nom(2026, 10, 15));
    expect(p.reportees.length).toBeGreaterThan(0);
  });
  it('plusieurs archives le même jour (nuit + mises en production) : la plus récente de la semaine, à l’heure près ; noms invalides ignorés', () => {
    const f = [...nuits(new Date(Date.UTC(2026, 10, 1)), new Date(Date.UTC(2026, 11, 20))), { nom: nom(2026, 11, 8, 22, 31), taille: 7 * GO },
      { nom: 'svav-2026-02-31_0330.tar.zst.age', taille: GO }, { nom: 'svav-2026-11-08_0330.tar.zst', taille: GO }, { nom: 'Documents clients scannés', taille: GO }];
    const p = planRotation(f, minutesDe(2026, 12, 20, 4, 0));
    expect(garde(p)).toContain(nom(2026, 11, 8, 22, 31));
    expect(retire(p)).toContain(nom(2026, 11, 8));
    expect(p.ignores).toEqual(['svav-2026-02-31_0330.tar.zst.age', 'svav-2026-11-08_0330.tar.zst', 'Documents clients scannés']);
  });
});

describe('🔴 les garde-fous : aucune suppression', () => {
  const base = (): FichierOvh[] => RELEVE.map((f) => ({ ...f }));
  it('la plus récente a plus de 24 h (la copie de la nuit n’est pas arrivée)', () => {
    const p = planRotation(base(), minutesDe(2026, 12, 2, 0, 0));
    expect([p.aRetirer.length, p.refus]).toEqual([0, expect.stringContaining('a plus de 24 h') as unknown as string]);
  });
  it('taille nulle, ou moins de 50 % de la précédente', () => {
    const z = base(); z[58] = { ...z[58], taille: 0 };
    expect(planRotation(z, NUIT_30).refus).toContain('taille nulle');
    const petite = base(); petite[58] = { ...petite[58], taille: 3 * GO };
    expect(planRotation(petite, NUIT_30).refus).toContain('moins de 50 %');
    expect(planRotation(petite, NUIT_30).aRetirer).toEqual([]);
  });
  it('il resterait moins de 14 archives', () => {
    const peu = [{ nom: nom(2026, 1, 1), taille: 7 * GO }, ...nuits(new Date(Date.UTC(2026, 10, 1)), new Date(Date.UTC(2026, 10, 10)))];
    const p = planRotation(peu, minutesDe(2026, 11, 10, 4, 0));
    expect(p.refus).toContain('il ne resterait que');
    expect(p.aRetirer).toEqual([]);
  });
});

describe('🔴 la commande, sur un dossier FICTIF (fichier par fichier, par nom exact, journal)', () => {
  const monter = () => {
    const racine = mkdtempSync(path.join(tmpdir(), 'svav-ovh-'));
    for (const [n] of RELEVE_OVH_2026_11_30) writeFileSync(path.join(racine, n), 'x'.repeat(100));
    writeFileSync(path.join(racine, '.ftpquota'), 'q'); mkdirSync(path.join(racine, 'Documents clients scannés'));
    const lignes: string[] = [];
    const deps: DepsRotation = { racine, journal: path.join(racine, '..', `${path.basename(racine)}.tsv`), maintenant: NUIT_30, monte: () => true,
      espace: () => ({ total: 500 * GO, libre: 70 * GO }), ecrire: (l) => lignes.push(l) };
    return { racine, deps, lignes };
  };
  it('--essai : lecture seule, GARDÉE / RETIRÉE, espace avant / après, empreinte, « ESSAI TERMINÉ — rien n’a été supprimé »', () => {
    const { racine, deps, lignes } = monter();
    expect(executerRotation({ mode: 'essai' }, deps)).toEqual({ code: 0, supprimees: [] });
    expect(readdirSync(racine)).toHaveLength(61);
    expect(lignes.filter((l) => l.includes('  GARDÉE  '))).toHaveLength(31);
    expect(lignes.filter((l) => l.includes('  RETIRÉE '))).toHaveLength(28);
    expect(lignes.some((l) => l.includes('EMPREINTE DES RETRAITS : 28-'))).toBe(true);
    expect(lignes.at(-1)).toContain('ESSAI TERMINÉ — rien n’a été supprimé');
    expect(existsSync(deps.journal)).toBe(false);
  });
  it('--appliquer : refuse une autre empreinte ; avec la bonne, supprime les 28 et elles seules, journalise nom, date, taille', () => {
    const { racine, deps, lignes } = monter();
    expect(executerRotation({ mode: 'appliquer', empreinte: '28-00000000' }, deps).supprimees).toEqual([]);
    expect(readdirSync(racine)).toHaveLength(61);
    const empreinte = lignes.find((l) => l.includes('EMPREINTE DES RETRAITS'))!.split(': ')[1];
    const r = executerRotation({ mode: 'appliquer', empreinte }, deps);
    expect([r.code, r.supprimees.length]).toEqual([0, 28]);
    expect(readdirSync(racine).sort()).toEqual([...readdirSync(racine)].sort());
    expect(readdirSync(racine)).toHaveLength(33); // 31 archives + .ftpquota + le dossier « Documents clients scannés » (jamais touchés)
    expect(existsSync(path.join(racine, 'Documents clients scannés'))).toBe(true);
    expect(existsSync(path.join(racine, 'svav-2026-10-14_2058.tar.zst.age'))).toBe(true);
    const j = readFileSync(deps.journal, 'utf8').trim().split('\n');
    expect(j).toHaveLength(28);
    expect(j[0].split('\t').slice(1)).toEqual(['appliquer', 'supprimee', 'svav-2026-10-15_0330.tar.zst.age', '2026-10-15 03:30', '100']);
  });
  it('un lien à la place d’une archive n’est jamais suivi ni supprimé ; non monté : rien n’est lu', () => {
    const { racine, deps } = monter();
    const cible = path.join(racine, 'svav-2026-10-15_0330.tar.zst.age');
    readFileSync(cible); const autre = mkdtempSync(path.join(tmpdir(), 'svav-cible-')); writeFileSync(path.join(autre, 'precieux'), 'p');
    // remplace l'archive par un lien vers un fichier extérieur
    unlinkSync(cible); symlinkSync(path.join(autre, 'precieux'), cible);
    const r = executerRotation({ mode: 'nuit' }, deps);
    expect(r.supprimees).not.toContain('svav-2026-10-15_0330.tar.zst.age');
    expect(existsSync(path.join(autre, 'precieux'))).toBe(true);
    const lignes: string[] = [];
    expect(executerRotation({ mode: 'essai' }, { ...deps, monte: () => false, ecrire: (l) => lignes.push(l) }).code).toBe(2);
    expect(lignes[0]).toContain('n\'est pas monté');
  });
  it('les modes : un seul ; --appliquer exige l’empreinte ; l’heure de Paris', () => {
    expect(lireMode(['--essai'])).toEqual({ mode: 'essai' });
    expect(lireMode(['--nuit'])).toEqual({ mode: 'nuit' });
    expect(lireMode(['--appliquer'])).toHaveProperty('refus');
    expect(lireMode(['--appliquer', '--empreinte=28-a46a285d'])).toEqual({ mode: 'appliquer', empreinte: '28-a46a285d' });
    expect(lireMode([])).toHaveProperty('refus');
    expect(lireMode(['--essai', '--nuit'])).toHaveProperty('refus');
    expect(new Date(maintenantParis(new Date('2026-11-30T22:30:00Z')) * 60000).toISOString()).toBe('2026-11-30T23:30:00.000Z');
    expect(new Date(maintenantParis(new Date('2026-07-01T01:30:00Z')) * 60000).toISOString()).toBe('2026-07-01T03:30:00.000Z');
  });
});

describe('le branchement et la surveillance', () => {
  it('le fichier systemd : après la copie (ordre des noms), la commande --nuit de la version en service ; jamais rm', () => {
    const conf = readFileSync('deploy/sauvegarde/rotation-ovh.conf', 'utf8');
    expect(conf).toContain('ExecStartPost=+/usr/bin/node /home/ubuntu/sansvisavis/current/node_modules/tsx/dist/cli.mjs /home/ubuntu/sansvisavis/current/app/scripts/rotation-ovh.ts --nuit');
    expect('ovh.conf' < 'rotation-ovh.conf').toBe(true);
    expect(readFileSync('app/scripts/rotation-ovh.ts', 'utf8')).not.toMatch(/\brmSync\(|rmdirSync\(|execSync\(|spawn\(|exec\(/);
  });
  it('la surveillance garde son seuil de 85 %', () => { expect(SEUILS.disqueMax).toBe(0.85); });
});

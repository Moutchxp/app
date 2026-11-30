/**
 * CLI `ops:rotation-ovh` — LA ROTATION DE L'ESPACE DE SAUVEGARDE OVH (/mnt/svav-ovh) — décision d'Arno du 30/11/2026, 23h36 (« ok pour moi »).
 * La règle : `app/lib/ops/rotationOvh.ts` (PURE, éprouvée sur les 59 noms réels du relevé du 30/11/2026). Ici : lire le dossier, appeler la règle,
 * supprimer FICHIER PAR FICHIER, par nom exact (jamais de rm -rf, jamais un dossier, jamais un lien, jamais hors de /mnt/svav-ovh), journaliser.
 *
 *   --essai                      LECTURE SEULE : ce qui serait GARDÉ et RETIRÉ (dates, tailles, motifs), l'espace avant / après (estimé), l'empreinte.
 *   --appliquer --empreinte=X    supprime, seulement si la liste à retirer est EXACTEMENT celle de l'essai (même empreinte) ; puis relit l'espace.
 *   --nuit                       branché après la copie nocturne (ExecStartPost, après svav-sauvegarde-ovh) : applique avec les mêmes garde-fous.
 * Journal des suppressions (nom, date de l'archive, taille) : /home/ubuntu/sansvisavis/maj/rotation-ovh.tsv. Aucun secret, aucune base, aucun mail.
 */
import { appendFileSync, lstatSync, readdirSync, readFileSync, statfsSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { empreinteRetraits, go, MOTIF_ARCHIVE, minutesDe, planRotation, type FichierOvh } from '../lib/ops/rotationOvh';

export const RACINE_OVH = '/mnt/svav-ovh';
export const JOURNAL_ROTATION = '/home/ubuntu/sansvisavis/maj/rotation-ovh.tsv';
const P = '[ops:rotation-ovh]';

export type Mode = { mode: 'essai' } | { mode: 'appliquer'; empreinte: string } | { mode: 'nuit' };
export function lireMode(argv: readonly string[]): Mode | { refus: string } {
  const empreinte = argv.find((a) => a.startsWith('--empreinte='))?.slice('--empreinte='.length);
  const inconnue = argv.find((a) => a !== '--essai' && a !== '--appliquer' && a !== '--nuit' && !a.startsWith('--empreinte='));
  if (inconnue !== undefined) return { refus: `option inconnue : ${inconnue} (--essai, --appliquer --empreinte=…, --nuit)` };
  const modes = ['--essai', '--appliquer', '--nuit'].filter((m) => argv.includes(m));
  if (modes.length !== 1) return { refus: 'un mode, et un seul : --essai (lecture seule), --appliquer --empreinte=… ou --nuit' };
  if (modes[0] === '--essai') return { mode: 'essai' };
  if (modes[0] === '--nuit') return { mode: 'nuit' };
  if (empreinte === undefined || !/^\d+-[0-9a-f]{8}$/.test(empreinte)) return { refus: '--appliquer exige --empreinte=… (celle affichée par l’essai)' };
  return { mode: 'appliquer', empreinte };
}

/** « maintenant » à l'heure de Paris, sur l'échelle naïve des noms d'archives. */
export function maintenantParis(d = new Date()): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return minutesDe(Number(p.year), Number(p.month), Number(p.day), Number(p.hour) % 24, Number(p.minute));
}

export interface DepsRotation {
  racine: string; journal: string; maintenant: number;
  monte(racine: string): boolean;
  espace(racine: string): { total: number; libre: number };
  ecrire(ligne: string): void;
}
export function depsReelles(): DepsRotation {
  return {
    racine: RACINE_OVH, journal: JOURNAL_ROTATION, maintenant: maintenantParis(),
    monte: (r) => readFileSync('/proc/mounts', 'utf8').split('\n').some((l) => l.split(' ')[1] === r),
    espace: (r) => { const s = statfsSync(r); return { total: s.blocks * s.bsize, libre: s.bavail * s.bsize }; },
    ecrire: (l) => console.log(l),
  };
}

/** Les fichiers du PREMIER niveau (jamais un dossier, jamais un lien), avec leur taille. */
function lireDossier(racine: string): FichierOvh[] {
  return readdirSync(racine, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => ({ nom: e.name, taille: lstatSync(path.join(racine, e.name)).size }));
}

export function executerRotation(m: Mode, d: DepsRotation): { code: number; supprimees: string[] } {
  const dire = (x: string): void => d.ecrire(`${P} ${x}`);
  if (path.resolve(d.racine) !== d.racine) { dire(`❌ racine non absolue : ${d.racine}`); return { code: 2, supprimees: [] }; }
  if (!d.monte(d.racine)) { dire(`❌ ${d.racine} n'est pas monté : rien n'est lu, rien n'est supprimé`); return { code: m.mode === 'nuit' ? 0 : 2, supprimees: [] }; }
  const avant = d.espace(d.racine);
  const plan = planRotation(lireDossier(d.racine), d.maintenant);
  const empreinte = empreinteRetraits(plan);
  dire(`mode ${m.mode === 'essai' ? 'ESSAI (lecture seule)' : m.mode === 'nuit' ? 'NUIT (après la copie)' : 'APPLIQUER'} — ${d.racine} — ${plan.archives.length} archive(s), ${plan.ignores.length} autre(s) fichier(s) jamais touché(s)`);
  dire(`espace AVANT : ${go(avant.total - avant.libre)} occupés sur ${go(avant.total)} (${Math.round((1 - avant.libre / avant.total) * 100)} %), ${go(avant.libre)} libres`);
  dire('── GARDÉES');
  for (const a of plan.archives.filter((x) => x.garde)) dire(`  GARDÉE   ${a.quand}  ${go(a.taille).padStart(8)}  ${a.nom} — ${a.motif}`);
  dire(`── RETIRÉES CE PASSAGE : ${plan.aRetirer.length}`);
  for (const a of plan.aRetirer) dire(`  RETIRÉE  ${a.quand}  ${go(a.taille).padStart(8)}  ${a.nom} — ${a.motif}`);
  if (plan.reportees.length > 0) dire(`── ${plan.refus === null ? `REPORTÉES (au-delà de ${40} par passage)` : 'DUES, NON RETIRÉES (garde-fou)'} : ${plan.reportees.map((a) => a.nom).join(', ')}`);
  const libere = plan.aRetirer.reduce((n, a) => n + a.taille, 0);
  dire(`espace APRÈS (estimé) : ${go(avant.total - avant.libre - libere)} occupés (${Math.round((1 - (avant.libre + libere) / avant.total) * 100)} %), ${go(avant.libre + libere)} libres — ${go(libere)} libérés`);
  dire(`EMPREINTE DES RETRAITS : ${empreinte}`);
  if (plan.refus !== null) { dire(`⛔ GARDE-FOU — aucune suppression : ${plan.refus}`); if (m.mode === 'essai') dire('ESSAI TERMINÉ — rien n’a été supprimé'); return { code: m.mode === 'appliquer' ? 1 : 0, supprimees: [] }; }
  if (m.mode === 'essai') { dire('ESSAI TERMINÉ — rien n’a été supprimé'); return { code: 0, supprimees: [] }; }
  if (m.mode === 'appliquer' && m.empreinte !== empreinte) {
    dire(`⛔ la liste à retirer a changé depuis l'essai (essai ${m.empreinte}, maintenant ${empreinte}) : rien n'est supprimé — relancer l'essai`);
    return { code: 1, supprimees: [] };
  }
  const supprimees: string[] = [];
  for (const a of plan.aRetirer) {
    const chemin = path.join(d.racine, a.nom);
    // fichier par fichier, par nom exact, dans la racine même : jamais un lien, jamais un dossier
    const st = lstatSync(chemin, { throwIfNoEntry: false });
    if (path.dirname(chemin) !== d.racine || !MOTIF_ARCHIVE.test(a.nom) || st === undefined || !st.isFile() || st.isSymbolicLink()) { dire(`⚠ ${a.nom} : n'est plus un fichier d'archive, laissé`); continue; }
    unlinkSync(chemin);
    supprimees.push(a.nom);
    appendFileSync(d.journal, `${new Date().toISOString()}\t${m.mode}\tsupprimee\t${a.nom}\t${a.quand}\t${a.taille}\n`);
    dire(`  supprimée : ${a.nom} (${a.quand}, ${go(a.taille)})`);
  }
  const apres = d.espace(d.racine);
  dire(`espace APRÈS (relu) : ${go(apres.total - apres.libre)} occupés (${Math.round((1 - apres.libre / apres.total) * 100)} %), ${go(apres.libre)} libres`);
  dire(`ROTATION TERMINÉE — ${supprimees.length} archive(s) supprimée(s), journal : ${d.journal}`);
  return { code: supprimees.length === plan.aRetirer.length ? 0 : 1, supprimees };
}

if (process.argv[1]?.endsWith('rotation-ovh.ts')) {
  const m = lireMode(process.argv.slice(2));
  if ('refus' in m) { console.error(`${P} ❌ ${m.refus}`); process.exitCode = 2; }
  else {
    try { process.exitCode = executerRotation(m, depsReelles()).code; } catch (e) { console.error(`${P} ❌`, e); process.exitCode = 1; }
  }
}

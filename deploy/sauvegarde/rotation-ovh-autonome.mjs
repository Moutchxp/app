// SOURCES 723ee0f0f0663ec0 — construit depuis app/scripts/rotation-ovh-autonome.ts (ne pas modifier à la main)

// app/scripts/rotation-ovh.ts
import { appendFileSync, lstatSync, readdirSync, readFileSync, statfsSync, unlinkSync } from "node:fs";
import path from "node:path";

// app/lib/ops/rotationOvh.ts
var MOTIF_ARCHIVE = /^svav-(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})\.tar\.zst\.age$/;
var JOURS_TOUT_GARDER = 14;
var MOIS_HEBDO = 2;
var MOIS_MENSUEL = 12;
var MIN_ARCHIVES = 14;
var MAX_SUPPRESSIONS = 40;
var RETARD_MAX_HEURES = 24;
var RATIO_TAILLE_MIN = 0.5;
function minutesDe(a, mo, j, h = 0, mi = 0) {
  return Date.UTC(a, mo - 1, j, h, mi) / 6e4;
}
function lireArchive(f) {
  const m2 = MOTIF_ARCHIVE.exec(f.nom);
  if (m2 === null) return null;
  const [a, mo, j, h, mi] = m2.slice(1).map(Number);
  const minutes = minutesDe(a, mo, j, h, mi);
  const d = new Date(minutes * 6e4);
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== j || h > 23 || mi > 59) return null;
  return { ...f, quand: `${m2[1]}-${m2[2]}-${m2[3]} ${m2[4]}:${m2[5]}`, minutes };
}
function semaineIso(minutes) {
  const d = new Date(minutes * 6e4);
  const jour = (d.getUTCDay() + 6) % 7;
  const jeudi = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - jour + 3));
  const annee = jeudi.getUTCFullYear();
  const premierJeudi = new Date(Date.UTC(annee, 0, 4));
  const n = 1 + Math.round(((jeudi.getTime() - premierJeudi.getTime()) / 864e5 - 3 + (premierJeudi.getUTCDay() + 6) % 7) / 7);
  return `${annee}-W${String(n).padStart(2, "0")}`;
}
var moisCivil = (minutes) => new Date(minutes * 6e4).toISOString().slice(0, 7);
function moinsMois(minutes, n) {
  const d = new Date(minutes * 6e4);
  const cible = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n, 1, d.getUTCHours(), d.getUTCMinutes()));
  const dernier = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate();
  cible.setUTCDate(Math.min(d.getUTCDate(), dernier));
  return cible.getTime() / 6e4;
}
function planRotation(fichiers, maintenant) {
  const ignores = [];
  const archives = [];
  for (const f of fichiers) {
    const a = lireArchive(f);
    if (a === null) ignores.push(f.nom);
    else archives.push(a);
  }
  archives.sort((x, y) => x.minutes - y.minutes || x.nom.localeCompare(y.nom));
  const vide = { archives: [], ignores, aRetirer: [], reportees: [], refus: null };
  if (archives.length === 0) return { ...vide, refus: "aucune archive svav-AAAA-MM-JJ_HHMM.tar.zst.age" };
  const limite14 = maintenant - JOURS_TOUT_GARDER * 1440;
  const limite2m = moinsMois(maintenant, MOIS_HEBDO);
  const limite12m = moinsMois(maintenant, MOIS_MENSUEL);
  const premiere = archives[0];
  const derniere = archives[archives.length - 1];
  const plusRecente = /* @__PURE__ */ new Map();
  for (const a of archives) {
    const cle = a.minutes >= limite14 ? null : a.minutes >= limite2m ? `S ${semaineIso(a.minutes)}` : a.minutes >= limite12m ? `M ${moisCivil(a.minutes)}` : null;
    if (cle !== null) plusRecente.set(cle, a);
  }
  const elues = new Set([...plusRecente.values()].map((a) => a.nom));
  const decisions = archives.map((a) => {
    if (a.nom === premiere.nom) return { ...a, garde: true, motif: "la toute premi\xE8re archive (toujours gard\xE9e)" };
    if (a.nom === derniere.nom) return { ...a, garde: true, motif: "la plus r\xE9cente (toujours gard\xE9e)" };
    if (a.minutes >= limite14) return { ...a, garde: true, motif: "14 derniers jours : toutes gard\xE9es" };
    if (a.minutes >= limite2m) return elues.has(a.nom) ? { ...a, garde: true, motif: `la plus r\xE9cente de la semaine ${semaineIso(a.minutes)}` } : { ...a, garde: false, motif: `semaine ${semaineIso(a.minutes)} : une plus r\xE9cente est gard\xE9e` };
    if (a.minutes >= limite12m) return elues.has(a.nom) ? { ...a, garde: true, motif: `la plus r\xE9cente du mois ${moisCivil(a.minutes)}` } : { ...a, garde: false, motif: `mois ${moisCivil(a.minutes)} : une plus r\xE9cente est gard\xE9e` };
    return { ...a, garde: false, motif: "plus de 12 mois (seule la premi\xE8re est gard\xE9e)" };
  });
  const dues = decisions.filter((d) => !d.garde);
  const plan = { archives: decisions, ignores, aRetirer: dues.slice(0, MAX_SUPPRESSIONS), reportees: dues.slice(MAX_SUPPRESSIONS), refus: null };
  const refus = (motif) => ({ ...plan, aRetirer: [], reportees: dues, refus: motif });
  if (maintenant - derniere.minutes > RETARD_MAX_HEURES * 60) return refus(`la plus r\xE9cente archive (${derniere.nom}) a plus de ${RETARD_MAX_HEURES} h : la copie de la nuit n'est pas arriv\xE9e`);
  if (derniere.taille <= 0) return refus(`la plus r\xE9cente archive (${derniere.nom}) a une taille nulle`);
  const precedente = archives.length >= 2 ? archives[archives.length - 2] : null;
  if (precedente !== null && derniere.taille < RATIO_TAILLE_MIN * precedente.taille) {
    return refus(`la plus r\xE9cente archive (${derniere.nom}, ${derniere.taille} octets) fait moins de 50 % de la pr\xE9c\xE9dente (${precedente.nom}, ${precedente.taille} octets)`);
  }
  if (archives.length - plan.aRetirer.length < MIN_ARCHIVES) return refus(`il ne resterait que ${archives.length - plan.aRetirer.length} archive(s) (au moins ${MIN_ARCHIVES})`);
  return plan;
}
function empreinteRetraits(p) {
  let h = 2166136261;
  for (const c of p.aRetirer.map((a) => `${a.nom}:${a.taille}`).join("\n")) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `${p.aRetirer.length}-${h.toString(16).padStart(8, "0")}`;
}
var go = (octets) => `${(octets / 1e9).toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Go`;

// app/scripts/rotation-ovh.ts
var RACINE_OVH = "/mnt/svav-ovh";
var JOURNAL_ROTATION = "/home/ubuntu/sansvisavis/maj/rotation-ovh.tsv";
var P = "[ops:rotation-ovh]";
function lireMode(argv) {
  const empreinte = argv.find((a) => a.startsWith("--empreinte="))?.slice("--empreinte=".length);
  const inconnue = argv.find((a) => a !== "--essai" && a !== "--appliquer" && a !== "--nuit" && !a.startsWith("--empreinte="));
  if (inconnue !== void 0) return { refus: `option inconnue : ${inconnue} (--essai, --appliquer --empreinte=\u2026, --nuit)` };
  const modes = ["--essai", "--appliquer", "--nuit"].filter((m2) => argv.includes(m2));
  if (modes.length !== 1) return { refus: "un mode, et un seul : --essai (lecture seule), --appliquer --empreinte=\u2026 ou --nuit" };
  if (modes[0] === "--essai") return { mode: "essai" };
  if (modes[0] === "--nuit") return { mode: "nuit" };
  if (empreinte === void 0 || !/^\d+-[0-9a-f]{8}$/.test(empreinte)) return { refus: "--appliquer exige --empreinte=\u2026 (celle affich\xE9e par l\u2019essai)" };
  return { mode: "appliquer", empreinte };
}
function maintenantParis(d = /* @__PURE__ */ new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  return minutesDe(Number(p.year), Number(p.month), Number(p.day), Number(p.hour) % 24, Number(p.minute));
}
function depsReelles() {
  return {
    racine: RACINE_OVH,
    journal: JOURNAL_ROTATION,
    maintenant: maintenantParis(),
    monte: (r) => readFileSync("/proc/mounts", "utf8").split("\n").some((l) => l.split(" ")[1] === r),
    espace: (r) => {
      const s = statfsSync(r);
      return { total: s.blocks * s.bsize, libre: s.bavail * s.bsize };
    },
    ecrire: (l) => console.log(l)
  };
}
function lireDossier(racine) {
  return readdirSync(racine, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => ({ nom: e.name, taille: lstatSync(path.join(racine, e.name)).size }));
}
function executerRotation(m2, d) {
  const dire = (x) => d.ecrire(`${P} ${x}`);
  if (path.resolve(d.racine) !== d.racine) {
    dire(`\u274C racine non absolue : ${d.racine}`);
    return { code: 2, supprimees: [] };
  }
  if (!d.monte(d.racine)) {
    dire(`\u274C ${d.racine} n'est pas mont\xE9 : rien n'est lu, rien n'est supprim\xE9`);
    return { code: m2.mode === "nuit" ? 0 : 2, supprimees: [] };
  }
  const avant = d.espace(d.racine);
  const plan = planRotation(lireDossier(d.racine), d.maintenant);
  const empreinte = empreinteRetraits(plan);
  dire(`mode ${m2.mode === "essai" ? "ESSAI (lecture seule)" : m2.mode === "nuit" ? "NUIT (apr\xE8s la copie)" : "APPLIQUER"} \u2014 ${d.racine} \u2014 ${plan.archives.length} archive(s), ${plan.ignores.length} autre(s) fichier(s) jamais touch\xE9(s)`);
  dire(`espace AVANT : ${go(avant.total - avant.libre)} occup\xE9s sur ${go(avant.total)} (${Math.round((1 - avant.libre / avant.total) * 100)} %), ${go(avant.libre)} libres`);
  dire("\u2500\u2500 GARD\xC9ES");
  for (const a of plan.archives.filter((x) => x.garde)) dire(`  GARD\xC9E   ${a.quand}  ${go(a.taille).padStart(8)}  ${a.nom} \u2014 ${a.motif}`);
  dire(`\u2500\u2500 RETIR\xC9ES CE PASSAGE : ${plan.aRetirer.length}`);
  for (const a of plan.aRetirer) dire(`  RETIR\xC9E  ${a.quand}  ${go(a.taille).padStart(8)}  ${a.nom} \u2014 ${a.motif}`);
  if (plan.reportees.length > 0) dire(`\u2500\u2500 ${plan.refus === null ? `REPORT\xC9ES (au-del\xE0 de ${40} par passage)` : "DUES, NON RETIR\xC9ES (garde-fou)"} : ${plan.reportees.map((a) => a.nom).join(", ")}`);
  const libere = plan.aRetirer.reduce((n, a) => n + a.taille, 0);
  dire(`espace APR\xC8S (estim\xE9) : ${go(avant.total - avant.libre - libere)} occup\xE9s (${Math.round((1 - (avant.libre + libere) / avant.total) * 100)} %), ${go(avant.libre + libere)} libres \u2014 ${go(libere)} lib\xE9r\xE9s`);
  dire(`EMPREINTE DES RETRAITS : ${empreinte}`);
  if (plan.refus !== null) {
    dire(`\u26D4 GARDE-FOU \u2014 aucune suppression : ${plan.refus}`);
    if (m2.mode === "essai") dire("ESSAI TERMIN\xC9 \u2014 rien n\u2019a \xE9t\xE9 supprim\xE9");
    return { code: m2.mode === "appliquer" ? 1 : 0, supprimees: [] };
  }
  if (m2.mode === "essai") {
    dire("ESSAI TERMIN\xC9 \u2014 rien n\u2019a \xE9t\xE9 supprim\xE9");
    return { code: 0, supprimees: [] };
  }
  if (m2.mode === "appliquer" && m2.empreinte !== empreinte) {
    dire(`\u26D4 la liste \xE0 retirer a chang\xE9 depuis l'essai (essai ${m2.empreinte}, maintenant ${empreinte}) : rien n'est supprim\xE9 \u2014 relancer l'essai`);
    return { code: 1, supprimees: [] };
  }
  const supprimees = [];
  for (const a of plan.aRetirer) {
    const chemin = path.join(d.racine, a.nom);
    const st = lstatSync(chemin, { throwIfNoEntry: false });
    if (path.dirname(chemin) !== d.racine || !MOTIF_ARCHIVE.test(a.nom) || st === void 0 || !st.isFile() || st.isSymbolicLink()) {
      dire(`\u26A0 ${a.nom} : n'est plus un fichier d'archive, laiss\xE9`);
      continue;
    }
    unlinkSync(chemin);
    supprimees.push(a.nom);
    appendFileSync(d.journal, `${(/* @__PURE__ */ new Date()).toISOString()}	${m2.mode}	supprimee	${a.nom}	${a.quand}	${a.taille}
`);
    dire(`  supprim\xE9e : ${a.nom} (${a.quand}, ${go(a.taille)})`);
  }
  const apres = d.espace(d.racine);
  dire(`espace APR\xC8S (relu) : ${go(apres.total - apres.libre)} occup\xE9s (${Math.round((1 - apres.libre / apres.total) * 100)} %), ${go(apres.libre)} libres`);
  dire(`ROTATION TERMIN\xC9E \u2014 ${supprimees.length} archive(s) supprim\xE9e(s), journal : ${d.journal}`);
  return { code: supprimees.length === plan.aRetirer.length ? 0 : 1, supprimees };
}
if (process.argv[1]?.endsWith("rotation-ovh.ts")) {
  const m2 = lireMode(process.argv.slice(2));
  if ("refus" in m2) {
    console.error(`${P} \u274C ${m2.refus}`);
    process.exitCode = 2;
  } else {
    try {
      process.exitCode = executerRotation(m2, depsReelles()).code;
    } catch (e) {
      console.error(`${P} \u274C`, e);
      process.exitCode = 1;
    }
  }
}

// app/scripts/rotation-ovh-autonome.ts
var m = lireMode(process.argv.slice(2));
if ("refus" in m) {
  console.error(`[ops:rotation-ovh] \u274C ${m.refus}`);
  process.exitCode = 2;
} else {
  try {
    process.exitCode = executerRotation(m, depsReelles()).code;
  } catch (e) {
    console.error("[ops:rotation-ovh] \u274C", e);
    process.exitCode = 1;
  }
}

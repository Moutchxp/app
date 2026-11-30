/**
 * ══ 🔴🔴 Arno (30/11/2026, 23h36, « ok pour moi ») — LA ROTATION DE L'ESPACE DE SAUVEGARDE OVH (/mnt/svav-ovh, ftpback-rbx2, Roubaix, 500 Go) ══════
 * Relevé du 30/11/2026, 23h30 : 431 Go occupés (87 %), 59 archives `svav-AAAA-MM-JJ_HHMM.tar.zst.age` de 6,6 à 7,8 Go depuis le 14/10/2026, une par nuit
 * (03h30) et une par mise en production ; AUCUNE rotation sur OVH (celle de `svav-sauvegarde` ne vise que /home/ubuntu/sauvegardes) — plein vers le 8-9/12.
 *
 * RÈGLE DE CONSERVATION (décidée par Arno), sur les SEULS fichiers du premier niveau dont le nom est EXACTEMENT `svav-AAAA-MM-JJ_HHMM.tar.zst.age` ;
 * la date est celle du NOM (heure de Paris, telle qu'écrite), jamais celle de modification ; tout autre fichier (.ftpquota, .banner…) n'est jamais touché :
 *   · TOUTES les archives des 14 derniers jours ;
 *   · de 14 jours à 2 mois : la plus récente de chaque semaine ISO ;
 *   · de 2 mois à 12 mois : la plus récente de chaque mois civil ;
 *   · TOUJOURS la toute première archive et la plus récente ;
 *   · au-delà de 12 mois : seulement la première.
 * GARDE-FOUS (aucune suppression du tout si l'un tombe) : la plus récente a plus de 24 h (la copie de la nuit n'est pas arrivée), une taille nulle, ou
 * moins de 50 % de la précédente ; il resterait moins de 14 archives ; et au plus 40 suppressions par passage (les plus anciennes d'abord).
 * PUR : ni disque, ni horloge — la commande `app/scripts/rotation-ovh.ts` lit le dossier, appelle cette fonction, supprime fichier par fichier.
 */
export const MOTIF_ARCHIVE = /^svav-(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})\.tar\.zst\.age$/;
export const JOURS_TOUT_GARDER = 14;
export const MOIS_HEBDO = 2;
export const MOIS_MENSUEL = 12;
export const MIN_ARCHIVES = 14;
export const MAX_SUPPRESSIONS = 40;
export const RETARD_MAX_HEURES = 24;
export const RATIO_TAILLE_MIN = 0.5;

export interface FichierOvh { nom: string; taille: number }
export interface ArchiveOvh extends FichierOvh { quand: string; minutes: number }
export interface DecisionArchive extends ArchiveOvh { garde: boolean; motif: string }
export interface PlanRotation {
  archives: DecisionArchive[];
  /** Les fichiers ignorés (autre nom) : jamais touchés. */
  ignores: string[];
  /** Ce qui sera supprimé CE passage (au plus 40, les plus anciens d'abord). */
  aRetirer: DecisionArchive[];
  /** Les suppressions dues mais reportées au passage suivant (au-delà de 40). */
  reportees: DecisionArchive[];
  /** Un garde-fou tombé : aucune suppression. */
  refus: string | null;
}

/** « AAAA-MM-JJ HH:MM » (naïf, l'heure de Paris telle qu'écrite) → minutes depuis 1970 comme si c'était UTC : une échelle, pas un fuseau. PUR. */
export function minutesDe(a: number, mo: number, j: number, h = 0, mi = 0): number { return Date.UTC(a, mo - 1, j, h, mi) / 60000; }
export function lireArchive(f: FichierOvh): ArchiveOvh | null {
  const m = MOTIF_ARCHIVE.exec(f.nom);
  if (m === null) return null;
  const [a, mo, j, h, mi] = m.slice(1).map(Number);
  const minutes = minutesDe(a, mo, j, h, mi);
  const d = new Date(minutes * 60000);
  // une date impossible (31/02, 25h) n'est pas une archive : on n'y touche pas
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== j || h > 23 || mi > 59) return null;
  return { ...f, quand: `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`, minutes };
}

/** La semaine ISO (« 2026-W47 ») d'une date naïve. PUR. */
export function semaineIso(minutes: number): string {
  const d = new Date(minutes * 60000);
  const jour = (d.getUTCDay() + 6) % 7; // lundi = 0
  const jeudi = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - jour + 3));
  const annee = jeudi.getUTCFullYear();
  const premierJeudi = new Date(Date.UTC(annee, 0, 4));
  const n = 1 + Math.round(((jeudi.getTime() - premierJeudi.getTime()) / 86400000 - 3 + ((premierJeudi.getUTCDay() + 6) % 7)) / 7);
  return `${annee}-W${String(n).padStart(2, '0')}`;
}
const moisCivil = (minutes: number): string => new Date(minutes * 60000).toISOString().slice(0, 7);
/** `maintenant` moins N mois civils (même jour et heure ; le 31 → le dernier jour du mois). PUR. */
export function moinsMois(minutes: number, n: number): number {
  const d = new Date(minutes * 60000);
  const cible = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n, 1, d.getUTCHours(), d.getUTCMinutes()));
  const dernier = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate();
  cible.setUTCDate(Math.min(d.getUTCDate(), dernier));
  return cible.getTime() / 60000;
}

export function planRotation(fichiers: readonly FichierOvh[], maintenant: number): PlanRotation {
  const ignores: string[] = [];
  const archives: ArchiveOvh[] = [];
  for (const f of fichiers) { const a = lireArchive(f); if (a === null) ignores.push(f.nom); else archives.push(a); }
  archives.sort((x, y) => x.minutes - y.minutes || x.nom.localeCompare(y.nom));
  const vide: PlanRotation = { archives: [], ignores, aRetirer: [], reportees: [], refus: null };
  if (archives.length === 0) return { ...vide, refus: 'aucune archive svav-AAAA-MM-JJ_HHMM.tar.zst.age' };

  const limite14 = maintenant - JOURS_TOUT_GARDER * 1440;
  const limite2m = moinsMois(maintenant, MOIS_HEBDO);
  const limite12m = moinsMois(maintenant, MOIS_MENSUEL);
  const premiere = archives[0];
  const derniere = archives[archives.length - 1];
  // la plus récente de chaque groupe (semaine ISO dans la bande 14 j – 2 mois ; mois civil dans la bande 2 – 12 mois)
  const plusRecente = new Map<string, ArchiveOvh>();
  for (const a of archives) {
    const cle = a.minutes >= limite14 ? null : a.minutes >= limite2m ? `S ${semaineIso(a.minutes)}` : a.minutes >= limite12m ? `M ${moisCivil(a.minutes)}` : null;
    if (cle !== null) plusRecente.set(cle, a); // triées : la dernière vue est la plus récente
  }
  const elues = new Set([...plusRecente.values()].map((a) => a.nom));
  const decisions: DecisionArchive[] = archives.map((a) => {
    if (a.nom === premiere.nom) return { ...a, garde: true, motif: 'la toute première archive (toujours gardée)' };
    if (a.nom === derniere.nom) return { ...a, garde: true, motif: 'la plus récente (toujours gardée)' };
    if (a.minutes >= limite14) return { ...a, garde: true, motif: '14 derniers jours : toutes gardées' };
    if (a.minutes >= limite2m) return elues.has(a.nom) ? { ...a, garde: true, motif: `la plus récente de la semaine ${semaineIso(a.minutes)}` }
      : { ...a, garde: false, motif: `semaine ${semaineIso(a.minutes)} : une plus récente est gardée` };
    if (a.minutes >= limite12m) return elues.has(a.nom) ? { ...a, garde: true, motif: `la plus récente du mois ${moisCivil(a.minutes)}` }
      : { ...a, garde: false, motif: `mois ${moisCivil(a.minutes)} : une plus récente est gardée` };
    return { ...a, garde: false, motif: 'plus de 12 mois (seule la première est gardée)' };
  });
  const dues = decisions.filter((d) => !d.garde);
  const plan: PlanRotation = { archives: decisions, ignores, aRetirer: dues.slice(0, MAX_SUPPRESSIONS), reportees: dues.slice(MAX_SUPPRESSIONS), refus: null };

  // ── garde-fous : un seul suffit, et rien n'est supprimé
  const refus = (motif: string): PlanRotation => ({ ...plan, aRetirer: [], reportees: dues, refus: motif });
  if (maintenant - derniere.minutes > RETARD_MAX_HEURES * 60) return refus(`la plus récente archive (${derniere.nom}) a plus de ${RETARD_MAX_HEURES} h : la copie de la nuit n'est pas arrivée`);
  if (derniere.taille <= 0) return refus(`la plus récente archive (${derniere.nom}) a une taille nulle`);
  const precedente = archives.length >= 2 ? archives[archives.length - 2] : null;
  if (precedente !== null && derniere.taille < RATIO_TAILLE_MIN * precedente.taille) {
    return refus(`la plus récente archive (${derniere.nom}, ${derniere.taille} octets) fait moins de 50 % de la précédente (${precedente.nom}, ${precedente.taille} octets)`);
  }
  if (archives.length - plan.aRetirer.length < MIN_ARCHIVES) return refus(`il ne resterait que ${archives.length - plan.aRetirer.length} archive(s) (au moins ${MIN_ARCHIVES})`);
  return plan;
}

/** L'empreinte de la liste à retirer (l'essai la donne ; « --appliquer » refuse si elle a changé). FNV-1a 32 bits, en hexadécimal. PUR. */
export function empreinteRetraits(p: PlanRotation): string {
  let h = 0x811c9dc5;
  for (const c of p.aRetirer.map((a) => `${a.nom}:${a.taille}`).join('\n')) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${p.aRetirer.length}-${h.toString(16).padStart(8, '0')}`;
}

/** « 7,8 Go ». PUR. */
export const go = (octets: number): string => `${(octets / 1e9).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Go`;

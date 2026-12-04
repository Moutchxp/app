/**
 * ══ 🔴🔴 Arno (04/12/2026) — LA TAXE FONCIÈRE DU BIEN : MONTANT, ANNÉE DE L'AVIS, PÉRIODE DE TRANSITION. MODULE PUR (chargeable dans le navigateur). ══════
 *
 *   · L'ANNÉE PROPOSÉE : les avis arrivent autour du 20 septembre — à partir de la date de BASCULE de l'année N (réglable, 20/09 par défaut), l'année
 *     proposée est N ; avant, N − 1. Ce n'est qu'une valeur par défaut : modifiable à la main partout, jamais réécrasée.
 *   · LA PÉRIODE DE TRANSITION (réglable, du 01/09 au 31/10 inclus par défaut) : l'année s'affiche EN ROUGE, avec une bulle d'aide — rien n'est bloqué.
 *   · LE MONTANT : facultatif ; en euros, virgule décimale ; dès qu'il est saisi, l'année de l'avis est obligatoire.
 * Les dates du jour sont celles de PARIS (« AAAA-MM-JJ ») ; les réglages en « MM-JJ » (Paramètres › Suivis › Taxe foncière).
 */

export interface ReglageAnneeTf { bascule: string; debut: string; fin: string }
export const REGLAGE_ANNEE_TF_DEFAUT: Readonly<ReglageAnneeTf> = { bascule: '09-20', debut: '09-01', fin: '10-31' };
export const BULLE_TRANSITION = 'Période de transition : vérifiez l’année de l’avis.';
export const AIDE_BASCULE = 'Les montants saisis à partir de cette date sont rattachés par défaut à l’année en cours, avant cette date à l’année précédente.';
export const AIDE_TRANSITION = 'Pendant cette période, l’année de l’avis s’affiche en rouge pour attirer l’attention.';
export const ANNEE_MIN = 1990;
export const MONTANT_MAX = 10_000_000;

const MMJJ = /^(\d{2})-(\d{2})$/;
const JOURS_DU_MOIS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** « MM-JJ » réel (le 29/02 admis : il existe les années bissextiles). PUR. */
export function moisJourValide(md: unknown): md is string {
  if (typeof md !== 'string') return false;
  const m = MMJJ.exec(md);
  if (m === null) return false;
  const mois = Number(m[1]); const jour = Number(m[2]);
  return mois >= 1 && mois <= 12 && jour >= 1 && jour <= JOURS_DU_MOIS[mois - 1];
}

/** L'ANNÉE DE L'AVIS PROPOSÉE pour une saisie faite le `aujourdhui` (« AAAA-MM-JJ », Paris). PUR. */
export function anneeAvisParDefaut(aujourdhui: string, bascule: string = REGLAGE_ANNEE_TF_DEFAUT.bascule): number {
  const annee = Number(aujourdhui.slice(0, 4));
  return aujourdhui.slice(5, 10) >= (moisJourValide(bascule) ? bascule : REGLAGE_ANNEE_TF_DEFAUT.bascule) ? annee : annee - 1;
}

/** Le jour est-il dans la PÉRIODE DE TRANSITION (bornes incluses) ? Une période qui enjambe le 31/12 est admise. PUR. */
export function enPeriodeTransition(aujourdhui: string, r: Pick<ReglageAnneeTf, 'debut' | 'fin'> = REGLAGE_ANNEE_TF_DEFAUT): boolean {
  const md = aujourdhui.slice(5, 10);
  const debut = moisJourValide(r.debut) ? r.debut : REGLAGE_ANNEE_TF_DEFAUT.debut;
  const fin = moisJourValide(r.fin) ? r.fin : REGLAGE_ANNEE_TF_DEFAUT.fin;
  return debut <= fin ? md >= debut && md <= fin : md >= debut || md <= fin;
}

/** La cohérence des trois réglages : la bascule ENTRE le début et la fin de la période de transition. `null` = cohérent, sinon le motif. PUR. */
export function incoherenceReglageAnneeTf(r: ReglageAnneeTf): string | null {
  const nom: Record<keyof ReglageAnneeTf, string> = { bascule: 'La date de bascule de l’année de l’avis', debut: 'Le début de la période de transition', fin: 'La fin de la période de transition' };
  for (const k of ['bascule', 'debut', 'fin'] as const) if (!moisJourValide(r[k])) return `${nom[k]} est un jour et un mois réels (JJ/MM).`;
  if (!enPeriodeTransition(`2024-${r.bascule}`, r)) {
    return `La date de bascule (${jjmm(r.bascule)}) doit se trouver entre le début (${jjmm(r.debut)}) et la fin (${jjmm(r.fin)}) de la période de transition.`;
  }
  return null;
}

/** « 20/09 » depuis « 09-20 ». PUR. */
export const jjmm = (md: string): string => `${md.slice(3, 5)}/${md.slice(0, 2)}`;
/** « 09-20 » depuis « 20/09 » (ou « 20/9 ») ; `null` si ce n'est pas un jour et un mois réels. PUR. */
export function versMoisJour(saisie: string): string | null {
  const m = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(saisie);
  if (m === null) return null;
  const md = `${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return moisJourValide(md) ? md : null;
}

/** La DATE DU JOUR À PARIS (« AAAA-MM-JJ »). PUR à date donnée. */
export function jourParis(d: Date = new Date()): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${v('year')}-${v('month')}-${v('day')}`;
}

/**
 * La date du jour de l'ÉCRAN : celle de Paris ; pour une vérification à l'écran en recette, une date posée à la main dans la console du navigateur
 * (`window.__svavAujourdhui = '2026-09-15'`) la remplace. Rien d'autre ne la lit : le serveur garde toujours la vraie date.
 */
export function jourDeLEcran(d: Date = new Date()): string {
  const force = (globalThis as { __svavAujourdhui?: unknown }).__svavAujourdhui;
  return typeof force === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(force) ? force : jourParis(d);
}

/** Le MONTANT saisi : `null` (vide), un nombre (≥ 0, deux décimales au plus), ou `'invalide'`. Virgule ou point ; espaces et « € » tolérés. PUR. */
export function lireMontantTf(saisie: unknown): number | null | 'invalide' {
  if (saisie === null || saisie === undefined) return null;
  if (typeof saisie === 'number') return Number.isFinite(saisie) && saisie >= 0 && saisie <= MONTANT_MAX && Math.round(saisie * 100) === saisie * 100 ? saisie : 'invalide';
  if (typeof saisie !== 'string') return 'invalide';
  const t = saisie.replace(/[\s  €]/g, '').replace(',', '.');
  if (t === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return 'invalide';
  const n = Number(t);
  return n <= MONTANT_MAX ? n : 'invalide';
}

/** « 1 234,56 € ». PUR. */
export const montantTfFr = (n: number): string =>
  `${n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[  ]/g, ' ')} €`;

/** L'année saisie : un entier de 1990 à l'an prochain + 1, sinon `null`. PUR. */
export function lireAnneeTf(saisie: unknown, aujourdhui: string): number | null {
  const n = typeof saisie === 'number' ? saisie : typeof saisie === 'string' && /^\s*\d{4}\s*$/.test(saisie) ? Number(saisie) : Number.NaN;
  return Number.isInteger(n) && n >= ANNEE_MIN && n <= Number(aujourdhui.slice(0, 4)) + 1 ? n : null;
}

export type SaisieTf = { ok: true; montant: number; annee: number } | { ok: true; montant: null } | { ok: false; champ: 'montant' | 'annee'; motif: string };

/** LA SAISIE « montant + année » : montant vide → rien à écrire ; montant saisi → année obligatoire. PUR. */
export function verifierSaisieTf(o: { montant: unknown; annee: unknown }, aujourdhui: string): SaisieTf {
  const m = lireMontantTf(o.montant);
  if (m === 'invalide') return { ok: false, champ: 'montant', motif: 'Taxe foncière : le montant est un nombre d’euros (virgule décimale, deux chiffres après la virgule au plus).' };
  if (m === null) return { ok: true, montant: null };
  const vide = o.annee === null || o.annee === undefined || (typeof o.annee === 'string' && o.annee.trim() === '');
  if (vide) return { ok: false, champ: 'annee', motif: 'Taxe foncière : l’année de l’avis est obligatoire dès qu’un montant est saisi.' };
  const a = lireAnneeTf(o.annee, aujourdhui);
  if (a === null) return { ok: false, champ: 'annee', motif: `Taxe foncière : l’année de l’avis est une année de ${ANNEE_MIN} à ${Number(aujourdhui.slice(0, 4)) + 1}.` };
  return { ok: true, montant: m, annee: a };
}

export interface LigneTf { id: number; annee: number; montant: number; saisiLe: string; saisiPar: string; modifieLe: string | null; modifiePar: string | null; origine: 'fiche' | 'suivi' }

/** La DERNIÈRE TAXE CONNUE : la ligne de l'année la plus récente. PUR. */
export const derniereTf = (lignes: readonly LigneTf[]): LigneTf | null =>
  lignes.reduce<LigneTf | null>((m, l) => (m === null || l.annee > m.annee ? l : m), null);

/** La ligne déjà saisie pour cette année (hors la ligne `sauf`, celle qu'on corrige), ou `null`. PUR. */
export const ligneDeLAnnee = (lignes: readonly LigneTf[], annee: number, sauf: number | null = null): LigneTf | null =>
  lignes.find((l) => l.annee === annee && l.id !== sauf) ?? null;

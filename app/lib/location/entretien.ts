/**
 * ══ 🔴🔴 TUILE LOCATION — « ENTRETIEN À PRÉVOIR » D'UN BIEN (Arno, 18/10/2026). PUR. ═════════════════════════════════════
 *
 * « Oui / Non. Si Oui : Chaudière (case) + date anniversaire d'entretien (facultative) ; Ramonage (case) + date (facultative) ;
 * “+ Autre entretien” : nom libre + date (facultative), autant que nécessaire, chacun supprimable. Repasser à Non vide le
 * tout. Dates exploitables pour de futures relances. » (Arno) — Une chaudière / un ramonage au plus ; un « autre » a un nom.
 */

export type SorteEntretien = 'chaudiere' | 'ramonage' | 'autre';
/**
 * 🔴 Arno (01/12/2026, 10h50) — `periodiciteMois` : « un nouveau champ "périodicité", qui par défaut est sur 12 mois, mais que l'on peut personnaliser
 * comme on le souhaite par période d'un mois » — un entier de 1 à 120 ; absent (une lecture d'avant la migration 526) : 12.
 * `periodiciteConfirmee` : la saisie a confirmé (fenêtre « ancienne → nouvelle ») la périodicité d'un entretien déjà enregistré qui change.
 */
export interface Entretien { sorte: SorteEntretien; nom: string | null; dateAnniversaire: string | null; periodiciteMois?: number; periodiciteConfirmee?: boolean }

export const PERIODICITE_DEFAUT = 12;
export const PERIODICITE_MIN = 1;
export const PERIODICITE_MAX = 120;
/** La périodicité d'un entretien (12 quand elle n'est pas dite). PUR. */
export const periodiciteDe = (e: Pick<Entretien, 'periodiciteMois'>): number => e.periodiciteMois ?? PERIODICITE_DEFAUT;
/** « 1 mois », « 2 mois »… « 12 mois (1 an) »… « 24 mois (2 ans) ». PUR. */
export function libellePeriodicite(n: number): string {
  const ans = n % 12 === 0 ? n / 12 : null;
  return `${n} mois${ans === null ? '' : ` (${ans} an${ans > 1 ? 's' : ''})`}`;
}
/** Les choix du sélecteur : 1 à 120 mois. PUR. */
export const PERIODICITES: readonly number[] = Array.from({ length: PERIODICITE_MAX }, (_, i) => i + 1);
/** Une périodicité saisie : un entier de 1 à 120 (un nombre ou son texte) ; absente : 12 ; autre chose : `null` (refusée). PUR. */
export function lirePeriodicite(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return PERIODICITE_DEFAUT;
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d+\s*$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= PERIODICITE_MIN && n <= PERIODICITE_MAX ? n : null;
}

export const LIBELLE_ENTRETIEN: Record<Exclude<SorteEntretien, 'autre'>, string> = { chaudiere: 'Chaudière', ramonage: 'Ramonage' };

/** Une date AAAA-MM-JJ réelle, année ≥ 1900 (la règle du formulaire du bien). PUR. */
export function dateValide(t: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m === null) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) && Number(m[1]) >= 1900;
}

const ouiNon = (v: unknown): boolean | null => (v === true || v === 'oui' ? true : v === false || v === 'non' ? false : null);

/** Vérifie la saisie : « Non » (ou rien) ⇒ aucune ligne ; « Oui » ⇒ les entretiens, chacun valide. PUR. */
export function verifierEntretiens(aPrevoir: unknown, brut: unknown):
  { ok: true; aPrevoir: boolean | null; entretiens: Entretien[] } | { ok: false; motif: string } {
  const oui = ouiNon(aPrevoir);
  if (oui !== true) return { ok: true, aPrevoir: oui, entretiens: [] };
  const liste = Array.isArray(brut) ? brut.slice(0, 30) : [];
  const entretiens: Entretien[] = [];
  for (const [i, e] of liste.entries()) {
    const x = (e ?? {}) as Record<string, unknown>;
    const sorte = x.sorte === 'chaudiere' || x.sorte === 'ramonage' || x.sorte === 'autre' ? x.sorte : null;
    if (sorte === null) return { ok: false, motif: `Entretien ${i + 1} : nature inconnue.` };
    const nom = typeof x.nom === 'string' && x.nom.trim() !== '' ? x.nom.trim().slice(0, 120) : null;
    if (sorte === 'autre' && nom === null) return { ok: false, motif: `Entretien ${i + 1} : donnez-lui un nom (ex. Climatisation, VMC).` };
    const date = typeof x.dateAnniversaire === 'string' && x.dateAnniversaire.trim() !== '' ? x.dateAnniversaire.trim() : null;
    if (date !== null && !dateValide(date)) return { ok: false, motif: `Entretien ${i + 1} : la date anniversaire n’est pas une date valide.` };
    const periodicite = lirePeriodicite(x.periodiciteMois);
    if (periodicite === null) return { ok: false, motif: `Entretien ${i + 1} : la périodicité est un nombre entier de mois, de ${PERIODICITE_MIN} à ${PERIODICITE_MAX}.` };
    if (sorte !== 'autre' && entretiens.some((y) => y.sorte === sorte)) continue;
    entretiens.push({ sorte, nom: sorte === 'autre' ? nom : null, dateAnniversaire: date, periodiciteMois: periodicite, ...(x.periodiciteConfirmee === true ? { periodiciteConfirmee: true } : {}) });
  }
  return { ok: true, aPrevoir: true, entretiens };
}

/** Le libellé d'un entretien : « Chaudière », « Ramonage », ou son nom. PUR. */
export function libelleEntretien(e: Pick<Entretien, 'sorte' | 'nom'>): string {
  return e.sorte === 'autre' ? (e.nom ?? 'Autre entretien') : LIBELLE_ENTRETIEN[e.sorte];
}

/** La clé d'égalité de deux entretiens (pour ne retirer / ajouter que ce qui a changé). PUR. */
export function cleEntretien(e: Entretien): string {
  return `${e.sorte}|${(e.nom ?? '').trim().toLowerCase()}|${e.dateAnniversaire ?? ''}|${periodiciteDe(e)}`;
}

/** Le même entretien d'un bien, quelle que soit sa date ou sa périodicité : sa nature (et son nom, pour un « autre »). PUR. */
export const identiteEntretien = (e: Pick<Entretien, 'sorte' | 'nom'>): string => `${e.sorte}|${(e.nom ?? '').trim().toLowerCase()}`;

/**
 * 🔴 Arno (01/12/2026) — « chaque modification d'une valeur déjà enregistrée passe par la fenêtre « ancienne → nouvelle » » : les périodicités qui
 * changent sur un entretien DÉJÀ enregistré (même nature, même nom) sans avoir été confirmées. Un entretien nouveau n'a rien à confirmer. PUR.
 */
export function periodicitesNonConfirmees(enregistres: readonly Entretien[], voulus: readonly Entretien[]): { libelle: string; ancienne: number; nouvelle: number }[] {
  const avant = new Map(enregistres.map((e) => [identiteEntretien(e), periodiciteDe(e)]));
  return voulus.flatMap((e) => {
    const a = avant.get(identiteEntretien(e));
    return a === undefined || a === periodiciteDe(e) || e.periodiciteConfirmee === true ? [] : [{ libelle: libelleEntretien(e), ancienne: a, nouvelle: periodiciteDe(e) }];
  });
}

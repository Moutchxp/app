/**
 * ══ 🔴🔴 LA DATE DE CLÔTURE DES COMPTES DE LA COPROPRIÉTÉ, ET L'EXERCICE QU'ELLE DONNE AU DÉCOMPTE (Arno, 15/12/2026) — module PUR ══════════════════════
 * « quel est l'intérêt de demander une confirmation de l'année de "l'exercice concerné", cela n'a aucune importance pour nous à partir du moment où on a la
 * date de l'AGO qui concerne le décompte demandé. À la limite on peut remplacer ce champ pour demander la date de clôture annuelle des comptes de la
 * copropriété si on ne l'a pas déjà. »
 * La date de clôture est la DATE D'ARRÊTÉ DES COMPTES de la copropriété (migration 512 : un jour et un mois, le 29/02 refusé). L'exercice d'un décompte
 * validé en AGO est celui clos AVANT cette AGO : l'année du dernier arrêté strictement antérieur à la date de l'AGO.
 */
import { verifierArrete, type ArreteComptes } from '../arreteComptes';

/** « 31/12 » (aussi « 31.12 », « 31-12 », « 31 12 », « 3112 », « 1/7 ») → « 31/12 » ; un jour qui existe chaque année dans ce mois. PUR. */
export function lireJourMois(brut: string): { ok: true; valeur: string; arrete: ArreteComptes } | { ok: false; motif: string } {
  const t = brut.trim();
  const m = /^(\d{1,2})\s*[/.\- ]\s*(\d{1,2})$/.exec(t) ?? /^(\d{2})(\d{2})$/.exec(t);
  if (m === null) return { ok: false, motif: 'Le jour et le mois, par exemple 31/12.' };
  const v = verifierArrete(Number(m[1]), Number(m[2]));
  if (!v.ok) return { ok: false, motif: v.motif };
  if (v.arrete === null) return { ok: false, motif: 'Le jour et le mois, par exemple 31/12.' };
  return { ok: true, valeur: jourMoisFr(v.arrete), arrete: v.arrete };
}

/** { jour: 31, mois: 12 } → « 31/12 ». PUR. */
export const jourMoisFr = (a: ArreteComptes): string => `${String(a.jour).padStart(2, '0')}/${String(a.mois).padStart(2, '0')}`;

/** « 31/12 » (une valeur reçue, normalisée) → { jour, mois } ; illisible : null. PUR. */
export function arreteDeJourMois(v: unknown): ArreteComptes | null {
  if (typeof v !== 'string') return null;
  const l = lireJourMois(v);
  return l.ok ? l.arrete : null;
}

/**
 * L'EXERCICE d'un décompte validé à l'AGO du `ago` (AAAA-MM-JJ) : l'année du dernier arrêté des comptes STRICTEMENT antérieur à l'AGO (une AGO ne valide
 * pas un exercice clos le jour même). Sans arrêté, ou une date illisible : null (l'exercice reste inconnu — rien n'est inventé). PUR.
 */
export function exerciceDuDecompte(ago: unknown, arrete: ArreteComptes | null): number | null {
  if (arrete === null || typeof ago !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ago)) return null;
  const annee = Number(ago.slice(0, 4));
  const cetteAnnee = `${annee}-${String(arrete.mois).padStart(2, '0')}-${String(arrete.jour).padStart(2, '0')}`;
  return cetteAnnee < ago ? annee : annee - 1;
}

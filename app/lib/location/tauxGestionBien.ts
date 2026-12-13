import { formaterEuros, formaterTaux, honorairesMensuels, lireNombre, type BaseHonoraires } from '../gestion/honorairesGestion';

/**
 * ══ 🔴🔴 LE TAUX DE GESTION DU BIEN, SUR SA FICHE (Arno, 13/12/2026). PUR. ═════════════════════════════════════════════════════════
 *
 * « Je ne vois pas où modifier ou saisir le taux de gestion. Il faut pouvoir le faire pour tous les biens que l'on rentre (chaque bien
 * indépendamment, avec un taux par défaut à 4,5 % HT). »
 *
 * La ligne « Taux de gestion » du groupe « Mandat » de la fiche (« 4,16 % HT — sur charges comprises — soit 54,08 € HT / mois ») et sa
 * saisie (« Nouveau bien », « Modifier le bien »). UNE SEULE SOURCE — celle que lisent tous les tableaux (Nouvelles gestions du mois,
 * Portefeuille, tuile, mail « Valorisation ») :
 *   · bien LOUÉ : les conditions du bail en cours (`gestion_location_conditions`, ajout seul) — le taux se modifie là, une ligne de plus ;
 *   · bien SANS LOCATAIRE : le taux du bien (la table de la migration 555, ajout seul), proposé au bail suivant ;
 *   · rien de fixé : ce que la Location propose — le taux du bien s'il est plus récent que la location précédente, puis la location
 *     précédente, WIPPIMMO, le réglage de l'agence (4,5 % HT par défaut, `gestion_honoraires_reglage`). La fiche le dit.
 * Le calcul et le format des montants sont ceux de l'écran « Honoraires de gestion » (`honorairesGestion.ts`) : rien d'arrondi avant
 * l'affichage.
 */

/** D'où vient le taux montré : fixé (bail en cours, bien sans locataire) ou proposé (location précédente, WIPPIMMO, réglage agence). */
export type OrigineTauxBien = 'bail' | 'bien' | 'precedente' | 'wippimmo' | 'reglage';

export interface TauxDuBien {
  tauxHt: number;
  base: BaseHonoraires;
  origine: OrigineTauxBien;
  /** Le bien a-t-il un locataire en place ? */
  loue: boolean;
  /** Le loyer de départ HC et les provisions du bail en cours (`null` : bien sans locataire, ou loyer pas encore saisi). */
  loyerHc: number | null;
  provisions: number | null;
}

/** Ce que la fiche du bien montre sous « Mandat de gestion ». */
export interface LigneTauxGestion {
  /** Le bien est-il « en gestion » ? Non : la ligne n'apparaît pas (rien d'autre ne change). */
  gere: boolean;
  /** Une annexe rattachée : « sans objet » — elle est comptée avec son logement, dont elle partage le bail. */
  annexeDe: { id: number; libelle: string } | null;
  taux: TauxDuBien | null;
  /** Modifiable : un locataire en place (son bail), ou la migration 555 (un bien sans locataire). */
  modifiable: boolean;
}

/** « sur charges comprises » / « sur loyer hors charges ». */
export const MOT_BASE_TAUX: Record<BaseHonoraires, string> = { cc: 'sur charges comprises', hc: 'sur loyer hors charges' };

const MENTION_ORIGINE: Record<'precedente' | 'wippimmo' | 'reglage', string> = {
  precedente: 'taux de la location précédente, jamais fixé pour ce bail',
  wippimmo: 'taux repris de WIPPIMMO, jamais fixé ici',
  reglage: 'taux par défaut de l’agence, jamais fixé pour ce bien',
};

/** « 4,16 % HT — sur charges comprises » : le taux et sa base, sans montant (le journal, le récapitulatif de « Modifier »). */
export function motTauxGestion(t: { tauxHt: number; base: BaseHonoraires }): string {
  return `${formaterTaux(t.tauxHt)} HT — ${MOT_BASE_TAUX[t.base]}`;
}

/** Les honoraires de gestion HT d'un mois plein sur le loyer du bail en cours ; `null` sans locataire ou sans loyer (rien n'est inventé). */
export function honorairesMensuelsDuBien(t: TauxDuBien): number | null {
  if (!t.loue) return null;
  return honorairesMensuels({ loyerHc: t.loyerHc, provisions: t.provisions, base: t.base, tauxHt: t.tauxHt }, null)?.ht ?? null;
}

/** La suite de la ligne : « soit 54,08 € HT / mois », sinon pourquoi il n'y a pas de montant (rien n'est inventé). */
export function suiteTauxGestion(t: TauxDuBien): string {
  const h = honorairesMensuelsDuBien(t);
  return h !== null ? `soit ${formaterEuros(h)} HT / mois` : t.loue ? 'loyer de départ à saisir' : 'aucun locataire en place';
}

/** La ligne de la fiche : « 4,16 % HT — sur charges comprises — soit 54,08 € HT / mois ». */
export function libelleTauxGestion(t: TauxDuBien): string {
  return `${motTauxGestion(t)} — ${suiteTauxGestion(t)}`;
}

/** La mention discrète d'un taux PROPOSÉ (jamais fixé pour ce bien ou ce bail) ; `null` pour un taux fixé. */
export function mentionOrigineTaux(o: OrigineTauxBien): string | null {
  return o === 'bail' || o === 'bien' ? null : MENTION_ORIGINE[o];
}

/** La saisie du taux (l'écran ET le serveur appellent la même fonction) : « 4,16 » ou « 4.16 », base « cc » ou « hc ». */
export function verifierTauxSaisi(brut: unknown): { ok: true; tauxHt: number; base: BaseHonoraires } | { ok: false; motif: string } {
  const b = (brut !== null && typeof brut === 'object' ? brut : {}) as Record<string, unknown>;
  const texte = typeof b.tauxHt === 'string' || typeof b.tauxHt === 'number' ? b.tauxHt : null;
  const taux = texte === null || String(texte).trim() === '' ? null : lireNombre(texte);
  if (taux === null) return { ok: false, motif: 'Le taux de gestion est obligatoire (ex. 4,5).' };
  /* 🔴 (Arno, 13/12/2026, « Nouveau bien » en gestion) « taux > 0 et ≤ 100 » : un bien en gestion a un taux. */
  if (taux <= 0 || taux > 100) return { ok: false, motif: 'Le taux de gestion doit être supérieur à 0 et au plus de 100 %.' };
  const base = b.base === 'hc' ? 'hc' : b.base === 'cc' ? 'cc' : null;
  if (base === null) return { ok: false, motif: 'La base doit être « charges comprises » ou « hors charges ».' };
  return { ok: true, tauxHt: taux, base };
}

/**
 * 🔴🔴 (Arno, 13/12/2026) LA RÈGLE DU TAUX À LA CRÉATION D'UN BIEN — « Lorsque l'on rentre un nouveau bien en gestion, ces 2 informations sont
 * obligatoires ». Un bien en location seule : aucun taux (ignoré). En gestion, depuis l'écran (`exiger`) : obligatoire et lisible — sinon le refus,
 * avec sa raison. L'ancien contrat (`exiger` faux) : facultatif, vérifié s'il est donné. PUR.
 */
export function tauxALaCreation(o: { enGestion: boolean; tauxGestion: unknown; exiger: boolean }):
  { etat: 'aucun' } | { etat: 'ok'; tauxHt: number; base: BaseHonoraires } | { etat: 'refus'; motif: string } {
  if (!o.enGestion) return { etat: 'aucun' };
  if (!o.exiger && (o.tauxGestion === undefined || o.tauxGestion === null)) return { etat: 'aucun' };
  const v = verifierTauxSaisi(o.tauxGestion ?? null);
  return v.ok ? { etat: 'ok', tauxHt: v.tauxHt, base: v.base } : { etat: 'refus', motif: v.motif };
}

/** Même taux et même base : rien à écrire. */
export function tauxChange(avant: { tauxHt: number; base: BaseHonoraires } | null, apres: { tauxHt: number; base: BaseHonoraires }): boolean {
  return avant === null || avant.tauxHt !== apres.tauxHt || avant.base !== apres.base;
}

/**
 * LE TAUX PROPOSÉ quand rien n'est fixé pour le bail : le taux du bien s'il est plus récent que la location précédente (la dernière
 * décision l'emporte — la base la compare, `bienPlusRecent`), puis la location précédente, WIPPIMMO, le réglage de l'agence. La base est
 * celle du bien quand son taux est retenu ; sinon celle du réglage de l'agence (la règle de toujours de la carte « Location »).
 */
export function choisirTauxPropose(o: {
  bien: { tauxHt: number; base: BaseHonoraires } | null;
  bienPlusRecent: boolean;
  precedente: number | null;
  wippimmo: number | null;
  reglage: { tauxHt: number; base: BaseHonoraires };
}): { tauxHt: number; base: BaseHonoraires; origine: 'bien' | 'precedente' | 'wippimmo' | 'reglage' } {
  if (o.bien !== null && (o.precedente === null || o.bienPlusRecent)) return { ...o.bien, origine: 'bien' };
  if (o.precedente !== null) return { tauxHt: o.precedente, base: o.reglage.base, origine: 'precedente' };
  if (o.wippimmo !== null) return { tauxHt: o.wippimmo, base: o.reglage.base, origine: 'wippimmo' };
  return { tauxHt: o.reglage.tauxHt, base: o.reglage.base, origine: 'reglage' };
}

/** Le taux en champ de saisie : « 4,16 ». */
export const tauxPourSaisie = (n: number): string => String(n).replace('.', ',');

/**
 * 🔴🔴 (Arno, 13/12/2026) « Lorsque l'on rentre un nouveau bien en gestion, ces 2 informations sont obligatoires, avec par défaut un taux à 4,5 % HT
 * sur le loyer charges incluses. » Le pré-remplissage vient du réglage de l'agence (`taux_defaut_ht`) ; CE REPLI ne sert que si le réglage n'a pas
 * pu être lu — le champ s'affiche toujours (même valeur que le repli serveur des réglages, `honorairesGestionRepo`).
 */
export const TAUX_GESTION_REPLI: { tauxHt: number; base: BaseHonoraires } = { tauxHt: 4.5, base: 'cc' };

/** Les deux choix de la « Base de calcul », mot pour mot (Arno, 13/12/2026). */
export const LIBELLE_BASE_CALCUL: Record<BaseHonoraires, string> = { cc: 'Loyer charges comprises', hc: 'Loyer hors charges' };

/** L'ancre du champ « Taux de gestion » de la page « Modifier » (le petit « Modifier » de la ligne de la fiche y mène). */
export const ANCRE_TAUX_GESTION = 'taux-gestion';

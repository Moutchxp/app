import type { ArreteComptes } from './arreteComptes';
import { resumeAgCopropriete, type EntreeAg } from './agCopropriete';
import type { SuiviVingt } from './vingtPourcent';

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 15h48) LES TROIS DATES DE LA COPROPRIÉTÉ, SAISIES DANS LE CADRE D'UNE LIGNE DU 20 % ══════════════════════════════════════
 *
 * « il faut créer 2 nouvelles catégories : 1/ "date clôture exercice" […] (donc en dessous on doit pouvoir saisir ou modifier cette date, qui vient
 * directement instruire la fiche copropriété) ; 2/ "prochaine AGO" : en dessous on doit pouvoir saisir et/ou modifier cette date qui, une fois enregistrée,
 * vient automatiquement remonter dans la fiche de copropriété. Pour la catégorie "dernière AGO", il faut aussi faire en dessous un système de saisie ou de
 * modification de cette date […]. ATTENTION : dès que la date de la prochaine AGO saisie est dépassée par la date du jour, cette date passe immédiatement
 * en statut "dernière AGO", et la date qui avait avant le statut "dernière AGO" passe dans l'historique des AGO. »
 *
 * LA RÈGLE (point 2) : la dernière et la prochaine AGO ne sont pas STOCKÉES comme telles, elles se DÉDUISENT de l'historique des AG de la copropriété
 * (`gestion_copropriete_ag`, en ajout seul) — 🔴🔴 (Arno, 16/12/2026, 17h18, réponse 4 : « une seule règle partout ») par LA règle de la fiche copropriété
 * (`datesAgoDuCadre` → `resumeAgCopropriete`) : prochaine = la plus proche AGO officielle à venir ; quand la date du jour l'a DÉPASSÉE (le lendemain), elle
 * DEVIENT la dernière, et l'ancienne dernière reste dans l'historique : sans traitement de nuit.
 * Saisir une date : AJOUTER une AGO à l'historique, ou CORRIGER celle qu'on remplace (une ligne qui désigne la corrigée, 481) — jamais d'effacement.
 * PUR : l'écran et le serveur l'importent.
 */

export type ChampDateVingt = 'cloture' | 'derniere' | 'prochaine';
export const CHAMPS_DATE_VINGT: readonly ChampDateVingt[] = ['cloture', 'derniere', 'prochaine'];
export const LIBELLE_CHAMP_DATE: Record<ChampDateVingt, string> = {
  // 🔴 (Arno, 16/12/2026, 17h18) « date de clôture d'exercice » : le titre de la case ② (avant : « Date de clôture exercice »)
  cloture: 'Date de clôture d’exercice', derniere: 'Dernière AGO', prochaine: 'Prochaine AGO',
};

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 17h18, réponse 4) LA DERNIÈRE ET LA PROCHAINE AGO DU CADRE = CELLES DE LA FICHE COPROPRIÉTÉ ════════════════════════════════
 * « Prochaine AGO : une seule règle partout — la plus proche AGO future de l'historique de la copropriété. » Le cadre (④ dernière, ⑤ prochaine) lit
 * `resumeAgCopropriete` (la règle du 29/11/2026), comme la fiche copropriété, « Valider la sortie » et la fiche du bien :
 *   · prochaine = la plus proche AGO officielle à venir (`prochaineAgoLaPlusProche`), le jour même compris ;
 *   · dernière = la plus récente des AGO tenues et des AGO officielles dont la date est passée (le lendemain de leur date) — jamais la même que la prochaine.
 * CE QU'IL Y AVAIT (15h48) : une règle propre au cadre, sur les seules dates officielles — l'AGO devenait « dernière » LE JOUR MÊME (la fiche copropriété :
 * le lendemain). Ces deux dates ne servent qu'au cadre (affichage et saisie) : le suivi (AGO concernée, catégories, dates limites, compteurs) garde TOUTES
 * les AGO officielles datées (`agosOfficielles`). PUR.
 */
export function datesAgoDuCadre(entrees: readonly EntreeAg[], aujourdhui: string): { derniere: string | null; prochaine: string | null } {
  const r = resumeAgCopropriete(entrees, aujourdhui);
  return { derniere: r.derniere?.date ?? null, prochaine: r.prochaine?.date ?? null };
}

/** « 31/12 » (la date de clôture, jour et mois). PUR. */
export const jourMoisFr = (a: ArreteComptes | null): string => (a === null ? '' : `${String(a.jour).padStart(2, '0')}/${String(a.mois).padStart(2, '0')}`);

/** La saisie « jj/mm » de la clôture (« 31/12 », « 31.12 », « 31-12 », « 3 1 » non) : jour et mois, `null` si illisible. Le contrôle du jour réel est au serveur. PUR. */
export function lireJourMois(brut: unknown): { jour: number; mois: number } | null {
  const m = /^\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*$/.exec(typeof brut === 'string' ? brut : '');
  if (m === null) return null;
  const jour = Number(m[1]); const mois = Number(m[2]);
  return jour >= 1 && jour <= 31 && mois >= 1 && mois <= 12 ? { jour, mois } : null;
}

const dateValide = (d: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(`${d}T12:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
};
const fr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/**
 * Une date d'AGO saisie (champ date, AAAA-MM-JJ) : la DERNIÈRE est tenue (≤ aujourd'hui), la PROCHAINE est à venir (> aujourd'hui) — sinon on dit
 * où la saisir. PUR.
 */
export function verifierDateAgo(champ: 'derniere' | 'prochaine', brut: unknown, aujourdhui: string): { ok: true; date: string } | { ok: false; motif: string } {
  const d = typeof brut === 'string' ? brut.trim() : '';
  if (!dateValide(d)) return { ok: false, motif: 'Date illisible : choisissez le jour, le mois et l’année.' };
  if (d < '1990-01-01' || d > '2100-12-31') return { ok: false, motif: 'Date hors des limites : vérifiez l’année.' };
  if (champ === 'derniere' && d > aujourdhui) return { ok: false, motif: `Le ${fr(d)} n’est pas encore passé : une AGO à venir se saisit en « Prochaine AGO ».` };
  if (champ === 'prochaine' && d <= aujourdhui) return { ok: false, motif: `Le ${fr(d)} est passé (ou aujourd’hui) : une AGO tenue se saisit en « Dernière AGO ».` };
  return { ok: true, date: d };
}

/**
 * AJOUTER ou CORRIGER (Arno : « saisir « prochaine AGO » = ajouter une AGO future à l'historique ; saisir/modifier « dernière AGO » = ajouter/corriger
 * l'AGO passée correspondante ») :
 *   · rien d'enregistré → ajout ;
 *   · la même date → rien à faire ;
 *   · une PROCHAINE AGO déjà connue → correction (elle a été déplacée : il n'y en a jamais deux à venir par erreur) ;
 *   · une DERNIÈRE AGO d'une année POSTÉRIEURE → ajout (une AGO de plus s'est tenue : l'ancienne dernière reste dans l'historique) ; de la même année ou
 *     plus ancienne → correction de la dernière enregistrée. PUR.
 */
export function modeEcritureAgo(champ: 'derniere' | 'prochaine', nouvelle: string, actuelle: string | null): 'ajout' | 'correction' | 'identique' {
  if (actuelle === null) return 'ajout';
  if (nouvelle === actuelle) return 'identique';
  if (champ === 'prochaine') return 'correction';
  return Number(nouvelle.slice(0, 4)) > Number(actuelle.slice(0, 4)) ? 'ajout' : 'correction';
}

/**
 * 🔴🔴 (Arno, 16/12/2026, 15h48, point 4) « Si une date déjà saisie est modifiée, il faut afficher une modale expliquant que modifier une date ici la modifiera
 * aussi pour l'ensemble des biens de la copropriété gérés, demander une nouvelle validation, ou permettre de revenir en arrière. » La phrase de la fenêtre :
 * « Cette date est celle de la copropriété « X » : la modifier ici la modifie aussi pour ses 4 biens gérés. » (un seul : « pour son bien géré » ; le nombre
 * non lu : « pour tous ses biens gérés »). PUR.
 */
export function phraseModificationCopro(nom: string, biens: number | null | undefined): string {
  const pour = biens === null || biens === undefined || biens < 1 ? 'pour tous ses biens gérés' : biens === 1 ? 'pour son bien géré' : `pour ses ${biens} biens gérés`;
  return `Cette date est celle de la copropriété « ${nom} » : la modifier ici la modifie aussi ${pour}.`;
}

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 15h48, point 3) EXERCICE CONCERNÉ — calculé, jamais saisi ═══════════════════════════════════════════════════════════════════
 * « La catégorie "exercice concerné" affiche la date de la future AGO qui concernera la restitution des 20 % […] L'AGO concernée par la restitution des
 * 20 % est la dernière qui inclut le dernier jour de présence du locataire dans son exercice. » Fin d'exercice E = la première date de clôture ≥ la date de
 * sortie (`clotureExercice`) ; AGO concernée = la première AGO de l'historique après E, sinon la date projetée existante (`agoApres`) — celle-là même qui
 * range la ligne dans sa catégorie (`suiviVingtPourcent` → `categorieVingt`). Le cadre l'écrit :
 *   « Exercice clos le 31/12/2026 → AGO du 12/05/2027 » ; projetée : « … (estimée) » ; aucune AGO connue : « … → AGO inconnue » ;
 *   clôture inconnue : « Exercice inconnu (date de clôture manquante) ». PUR.
 */
export function exerciceEtAgo(s: SuiviVingt): string {
  if (s.exercice === null) return 'Exercice inconnu (date de clôture manquante)';
  const e = `Exercice clos le ${fr(s.exercice)}`;
  if (s.etat !== 'ok') return `${e} → AGO inconnue`;
  return `${e} → AGO du ${fr(s.ago.date)}${s.ago.statut === 'projetee' ? ' (estimée)' : ''}`;
}

/**
 * 🔴🔴 (Arno, 16/12/2026, 17h18) la case ③ « Exercice concerné », sur DEUX lignes courtes : « Clos le 31/12/2026 » puis « → AGO du 12/05/2027 » (« estimée » en
 * petit si l'AGO n'est pas connue) ; aucune AGO : « → AGO inconnue » ; la clôture manque : `null` (la case dit « À renseigner » et « date de clôture
 * manquante »). La même AGO que `exerciceEtAgo`. PUR.
 */
export function exerciceEnLignes(s: SuiviVingt): { cloture: string; ago: string; estimee: boolean } | null {
  if (s.exercice === null) return null;
  return { cloture: `Clos le ${fr(s.exercice)}`, ago: s.etat === 'ok' ? `→ AGO du ${fr(s.ago.date)}` : '→ AGO inconnue', estimee: s.etat === 'ok' && s.ago.statut === 'projetee' };
}
/** 🔴 (Arno, 16/12/2026, 17h18) une valeur manquante : ce mot seul, en orange — « jamais un long texte qui casse la case ». */
export const MOT_A_RENSEIGNER = 'À renseigner';
/** 🔴 (Arno, 16/12/2026, 17h18) le bandeau d'un bien sans copropriété, en haut du cadre (avec « Créer la copropriété ») — il remplace la mention « Créez
 *  d'abord la copropriété » que portait chacun des trois champs inactifs (15h48). */
export const BANDEAU_SANS_COPRO = 'Créez d’abord la copropriété pour saisir ces dates';

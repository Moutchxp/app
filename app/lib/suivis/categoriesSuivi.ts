/**
 * ══ 🔴🔴 LES CATÉGORIES ET LEURS PÉRIODES, RÉGLÉES PAR ARNO (03/12/2026, réponses 1a et 2a) — MODULE PUR, LA SEULE SOURCE. ═══════════════════════════════
 * « Dans Paramètres Location › Suivis, pour chaque suivi, il veut lui-même : définir la période couverte par chaque catégorie, AJOUTER et SUPPRIMER des
 * catégories à volonté […] EXIGENCE ABSOLUE : deux périodes ne peuvent JAMAIS se chevaucher, et il ne peut y avoir AUCUN trou. »
 * Le classement des écrans, les compteurs et la pastille, les légendes et l'aperçu de l'éditeur lisent TOUS ce module.
 *
 * ── L'AXE ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 * r = le nombre de jours qui restent jusqu'à la date de référence (date anniversaire ; taxe foncière : l'échéance réglée) : r = joursAvant(date, aujourd'hui).
 * r = 0 : la date est aujourd'hui ; r = 15 : dans 15 jours ; r = −1 : dépassée depuis 1 jour. L'axe se lit de gauche (date bien dépassée) à droite (date
 * lointaine).
 *
 * ── 🔴🔴 LA CONVENTION DE BORNES, UNIQUE, APPLIQUÉE PARTOUT (classement, légendes, aperçu, verrous) ────────────────────────────────────────────────────
 * On ne stocke PAS un début et une fin par catégorie : on stocke, par suivi, UNE liste de COUPURES entières strictement croissantes c[0] < c[1] < … < c[n-1].
 * La catégorie temporelle k (0 ≤ k ≤ n) couvre :   c[k-1] ≤ r < c[k]   — BORNE INCLUSE À GAUCHE, EXCLUE À DROITE ;
 * la première (k = 0) : r < c[0] (ouverte vers le passé) ; la dernière (k = n) : r ≥ c[n-1] (ouverte vers l'avenir). Deux voisines partagent la même borne :
 * un chevauchement ou un trou ne peuvent pas s'écrire.
 *
 * ── 🔴🔴 LE MUR J (réponse 1a) ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 * 0 est TOUJOURS une coupure, fixe, ni déplaçable ni supprimable : chaque catégorie temporelle est entièrement AVANT la date (r ≥ 0, le jour même compris)
 * ou entièrement APRÈS (r ≤ −1). Aucune autre coupure ne peut le franchir ni le toucher. Les modèles de mail suivent ce côté (`coteDeLaCategorie`) :
 * avant → « Avant date anniversaire / rappel », après → « Après date anniversaire / urgence » — c'est exactement la règle d'aujourd'hui (r < 0 ⇔ « dépassé »).
 *
 * ── LES CATÉGORIES D'ÉTAT ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 * « Date à renseigner » (taxe foncière : « Propriétaire à renseigner ») et « À jour » ne dépendent pas d'un délai : renommables, couleur modifiable, JAMAIS
 * supprimables. Elles PRIMENT sur les temporelles EXACTEMENT comme aujourd'hui : c'est le statut métier de la ligne (`StatutSuivi`, inchangé) qui les décide.
 */
import type { StatutSuivi } from './moteurSuivi';
import { URGENCE_SUIVI, joursAvant } from './moteurSuivi';

export type CleSuiviCategories = 'entretiens' | 'assurance_locataire' | 'assurance_pno' | 'taxe_fonciere';
export const SUIVIS_CATEGORIES: readonly CleSuiviCategories[] = ['entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere'];
export type IdEtat = 'date_a_renseigner' | 'a_jour';
export const IDS_ETATS: readonly IdEtat[] = ['date_a_renseigner', 'a_jour'];

/** La palette : les jetons du thème des bandes (lisibles AA en Clair et en Sombre, texte encre sur l'accent) — jamais une couleur libre. */
export const PALETTE: readonly { id: string; libelle: string }[] = [
  { id: 'alerte', libelle: 'Rouge' }, { id: 'urgence', libelle: 'Orange' }, { id: 'agpassee', libelle: 'Abricot' }, { id: 'preparer', libelle: 'Jaune' },
  { id: 'attente', libelle: 'Vert' }, { id: 'faites', libelle: 'Gris' }, { id: 'neutre', libelle: 'Neutre' },
];
export const COULEURS: ReadonlySet<string> = new Set(PALETTE.map((p) => p.id));

export interface Categorie { id: string; nom: string; couleur: string; legende: boolean; pastille: boolean }
export interface CategorieEtat extends Categorie { id: IdEtat }
export interface ConfigCategories {
  suivi: CleSuiviCategories;
  /** les coupures, entières et strictement croissantes ; 0 (le mur J) en fait toujours partie */
  coupures: number[];
  /** les catégories temporelles, dans l'ordre de l'axe : coupures.length + 1 */
  temporelles: Categorie[];
  /** les deux catégories d'état, toujours présentes */
  etats: CategorieEtat[];
  /** une catégorie supprimée → celle qui a reçu ses lignes (les liens `entCats=` existants continuent de marcher) */
  redirections: Record<string, string>;
}

/** Les bornes entières permises (dix ans de chaque côté). */
export const BORNE_MAX = 3650;

// ── LA CONFIGURATION DE DÉPART : EXACTEMENT LE CLASSEMENT D'AUJOURD'HUI ────────────────────────────────────────────────────────────────────────────────
/** Les seuils d'aujourd'hui (`regles.joursAlerte` des configurations, et la fenêtre réglée de la taxe foncière, 30 jours en recette comme par défaut). */
export const SEUILS_DE_DEPART: Readonly<Record<CleSuiviCategories, number>> = { entretiens: 45, assurance_locataire: 15, assurance_pno: 15, taxe_fonciere: 30 };
/**
 * « Dépassé » : r < 0 ; « Alerte / À faire » : 0 ≤ r ≤ N, c'est-à-dire 0 ≤ r < N + 1 ; « À venir » : r ≥ N + 1 — d'où les coupures [0, N + 1]. PUR.
 */
export function configDeDepart(suivi: CleSuiviCategories, seuil: number = SEUILS_DE_DEPART[suivi]): ConfigCategories {
  return {
    suivi,
    coupures: [0, seuil + 1],
    temporelles: [
      { id: 'depasse', nom: suivi === 'entretiens' ? 'Entretien dépassé' : 'Dépassé', couleur: 'alerte', legende: false, pastille: true },
      { id: 'alerte', nom: 'Alerte / À faire', couleur: 'urgence', legende: true, pastille: true },
      { id: 'a_venir', nom: 'À venir', couleur: 'attente', legende: true, pastille: false },
    ],
    etats: [
      { id: 'date_a_renseigner', nom: suivi === 'taxe_fonciere' ? 'Propriétaire à renseigner' : 'Date à renseigner', couleur: 'neutre', legende: false, pastille: true },
      { id: 'a_jour', nom: 'À jour', couleur: 'faites', legende: false, pastille: false },
    ],
    redirections: {},
  };
}

// ── 🔴🔴 LES VERROUS (niveau 2b à l'écran et 2c au serveur : la même fonction) ────────────────────────────────────────────────────────────────────────────
export interface ErreurConfig { champ: string; message: string }
const norme = (s: string): string => s.trim().toLowerCase();
/** Toutes les erreurs d'une configuration (vide : valide). `champ` : « coupure.i », « nom.<id> », « couleur.<id> », « config ». PUR. */
export function erreursConfig(c: unknown): ErreurConfig[] {
  const e: ErreurConfig[] = [];
  const x = c as Partial<ConfigCategories> | null;
  if (x === null || typeof x !== 'object') return [{ champ: 'config', message: 'Configuration illisible.' }];
  if (!SUIVIS_CATEGORIES.includes(x.suivi as CleSuiviCategories)) e.push({ champ: 'config', message: 'Suivi inconnu.' });
  const cs = Array.isArray(x.coupures) ? x.coupures : null;
  if (cs === null || cs.length === 0) return [...e, { champ: 'config', message: 'Aucune limite : la date anniversaire doit en être une.' }];
  cs.forEach((v, i) => {
    if (typeof v !== 'number' || !Number.isInteger(v)) e.push({ champ: `coupure.${i}`, message: 'Une limite est un nombre entier de jours.' });
    else if (Math.abs(v) > BORNE_MAX) e.push({ champ: `coupure.${i}`, message: `Une limite reste à moins de ${BORNE_MAX} jours de la date anniversaire.` });
    else if (i > 0 && typeof cs[i - 1] === 'number' && v <= (cs[i - 1] as number)) {
      e.push({ champ: `coupure.${i}`, message: v === cs[i - 1] ? 'Deux limites identiques : la catégorie entre elles ne couvrirait aucun jour (au moins 1 jour).' : 'Cette limite doit venir après la précédente : deux catégories ne peuvent pas se chevaucher.' });
    }
  });
  if (!cs.includes(0)) e.push({ champ: 'config', message: 'La date anniversaire est une limite fixe : elle ne peut être ni déplacée ni supprimée.' });
  const ts = Array.isArray(x.temporelles) ? x.temporelles : [];
  if (ts.length !== cs.length + 1) e.push({ champ: 'config', message: `Il faut ${cs.length + 1} catégories de période pour ${cs.length} limites (il y en a ${ts.length}).` });
  const ets = Array.isArray(x.etats) ? x.etats : [];
  for (const id of IDS_ETATS) if (ets.filter((k) => k?.id === id).length !== 1) e.push({ champ: 'config', message: `La catégorie d'état « ${id} » est obligatoire (une seule fois) : ses lignes n'auraient plus de place.` });
  if (ets.length !== IDS_ETATS.length) e.push({ champ: 'config', message: 'Les catégories d’état sont exactement « Date à renseigner » et « À jour ».' });
  const toutes = [...ts, ...ets];
  const ids = new Set<string>(); const noms = new Map<string, string>();
  for (const k of toutes) {
    const id = String(k?.id ?? '');
    if (!/^[a-z][a-z0-9_]{0,40}$/.test(id)) e.push({ champ: 'config', message: 'Identifiant de catégorie invalide.' });
    if (ids.has(id)) e.push({ champ: `nom.${id}`, message: 'Identifiant en double.' });
    ids.add(id);
    const nom = typeof k?.nom === 'string' ? k.nom.trim() : '';
    if (nom === '') e.push({ champ: `nom.${id}`, message: 'Le nom est obligatoire.' });
    else if (nom.length > 60) e.push({ champ: `nom.${id}`, message: 'Le nom tient en 60 caractères.' });
    else if (noms.has(norme(nom))) e.push({ champ: `nom.${id}`, message: `Nom déjà utilisé (« ${noms.get(norme(nom))} ») : chaque catégorie a un nom unique.` });
    else noms.set(norme(nom), nom);
    if (!COULEURS.has(String(k?.couleur))) e.push({ champ: `couleur.${id}`, message: 'Couleur hors de la palette du thème.' });
    if (typeof k?.legende !== 'boolean' || typeof k?.pastille !== 'boolean') e.push({ champ: `nom.${id}`, message: 'Cases « légende » / « pastille » illisibles.' });
  }
  for (const id of IDS_ETATS) if (ts.some((k) => k?.id === id)) e.push({ champ: 'config', message: 'Une catégorie d’état ne peut pas être temporelle.' });
  return e;
}

// ── LE CLASSEMENT ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** La position d'une ligne : une catégorie d'état, ou r (jours jusqu'à sa date de référence la plus urgente). */
export type Position = { etat: IdEtat } | { r: number };
/**
 * La position d'une ligne depuis ses échéances. Le STATUT MÉTIER de la ligne (inchangé : `statutDe`, la règle d'aujourd'hui, la plus urgente en tête)
 * décide des catégories d'état ; sinon r = le plus petit nombre de jours parmi ses échéances datées encore ouvertes (ni « à jour », ni sans date). PUR.
 */
export function positionDepuisEcheances<E extends { dateAnniversaire: string | null }>(echeances: readonly E[], aujourdhui: string, statutDe: (e: E) => StatutSuivi): Position {
  const statuts = echeances.map((e) => ({ e, s: statutDe(e) }));
  const ligne = URGENCE_SUIVI.find((x) => statuts.some((y) => y.s === x)) ?? 'date_a_renseigner';
  if (ligne === 'date_a_renseigner' || ligne === 'a_jour') return { etat: ligne };
  const rs = statuts.filter((y) => y.e.dateAnniversaire !== null && (y.s === 'depasse' || y.s === 'alerte' || y.s === 'a_venir')).map((y) => joursAvant(y.e.dateAnniversaire!, aujourdhui));
  return rs.length === 0 ? { etat: 'date_a_renseigner' } : { r: Math.min(...rs) };
}
/** L'indice de la catégorie temporelle de r : c[k-1] ≤ r < c[k]. PUR. */
export function indiceTemporel(coupures: readonly number[], r: number): number {
  let k = 0;
  while (k < coupures.length && r >= coupures[k]) k += 1;
  return k;
}
/** La catégorie (son identifiant) d'une position — TOUJOURS une, et une seule. PUR. */
export function categorieDeLaPosition(p: Position, c: ConfigCategories): string {
  return 'etat' in p ? p.etat : c.temporelles[indiceTemporel(c.coupures, p.r)].id;
}
/** Les catégories dans l'ordre des bandes : « Date à renseigner », les temporelles dans l'ordre de l'axe, « À jour » (leurs places d'aujourd'hui). PUR. */
export function ordreDesBandes(c: ConfigCategories): Categorie[] {
  const e = (id: IdEtat) => c.etats.find((x) => x.id === id)!;
  return [e('date_a_renseigner'), ...c.temporelles, e('a_jour')];
}
/** Les compteurs de chaque catégorie, la somme, et la pastille (la somme des catégories cochées « Compter dans la pastille »). PUR. */
export function compteursCategories(positions: readonly Position[], c: ConfigCategories): { par: Record<string, number>; total: number; pastille: number } {
  const par: Record<string, number> = Object.fromEntries(ordreDesBandes(c).map((k) => [k.id, 0]));
  for (const p of positions) par[categorieDeLaPosition(p, c)] += 1;
  const pastille = ordreDesBandes(c).filter((k) => k.pastille).reduce((s, k) => s + par[k.id], 0);
  return { par, total: Object.values(par).reduce((a, b) => a + b, 0), pastille };
}
/** Le côté de J d'une catégorie (les modèles de mail suivent le côté, réponse 1a) ; `null` : une catégorie d'état. PUR. */
export function coteDeLaCategorie(c: ConfigCategories, id: string): 'avant' | 'apres' | null {
  const k = c.temporelles.findIndex((x) => x.id === id);
  if (k < 0) return null;
  const haut = k < c.coupures.length ? c.coupures[k] : Infinity;
  return haut <= 0 ? 'apres' : 'avant';
}
/** Un lien `entCats=` : l'identifiant d'une catégorie existante, ou celle qui a reçu les lignes d'une catégorie supprimée ; `null` : inconnu. PUR. */
export function categorieDuLien(c: ConfigCategories, id: string): string | null {
  const ids = new Set(ordreDesBandes(c).map((k) => k.id));
  let x: string | undefined = id; const vus = new Set<string>();
  while (x !== undefined && !ids.has(x) && !vus.has(x)) { vus.add(x); x = c.redirections[x]; }
  return x !== undefined && ids.has(x) ? x : null;
}

// ── LES LÉGENDES (format fourchette, bornes exactes du classement) ─────────────────────────────────────────────────────────────────────────────────────
export interface Vocabulaire { reference: string; prochaine: string; etats: Record<IdEtat, string>;
  /** 🔴 (03/12/2026) le langage clair de l'éditeur : le repère central (« Date anniversaire » / « Échéance »), « la date » (« l'échéance du 15 octobre ») */
  repere: string; laDate: string; depassee: string }
const j = (n: number): string => `${n} jour${n > 1 ? 's' : ''}`;
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** « 10-15 » → « 15 octobre » ; « 03-01 » → « 1er mars ». PUR. */
export function jourMoisLisible(moisJour: string): string {
  const [m, d] = moisJour.split('-').map(Number);
  return `${d === 1 ? '1er' : d} ${MOIS[(m ?? 1) - 1] ?? ''}`.trim();
}
/**
 * Le vocabulaire du suivi. `seuilAJour` : la règle (inchangée) de « À jour » — un justificatif reçu et la prochaine date au-delà de ce nombre de jours ;
 * taxe foncière : l'avis de l'année reçu. PUR.
 */
export function vocabulaire(s: CleSuiviCategories, o: { seuilAJour: number; echeanceMoisJour?: string | null }): Vocabulaire {
  if (s === 'taxe_fonciere') {
    const ref = `Échéance du ${jourMoisLisible(o.echeanceMoisJour ?? '10-15')}`;
    return { reference: ref, prochaine: 'prochaine échéance', etats: { date_a_renseigner: 'Aucun propriétaire avec adresse e-mail en fiche', a_jour: 'Avis de taxe foncière de l’année reçu' },
      repere: 'Échéance', laDate: `l’échéance du ${jourMoisLisible(o.echeanceMoisJour ?? '10-15')}`, depassee: 'Échéance dépassée' };
  }
  const recu = s === 'entretiens' ? 'Entretien réalisé' : 'Attestation reçue';
  return { reference: 'Date anniversaire', prochaine: 'prochaine date anniversaire',
    etats: { date_a_renseigner: 'Aucune date anniversaire saisie', a_jour: `${recu} — prochaine date anniversaire dans plus de ${j(o.seuilAJour)}` },
    // 🔴 (Arno, 04/12/2026) « jours avant la date anniversaire » (jamais « la date » seule)
    repere: 'Date anniversaire', laDate: 'la date anniversaire', depassee: 'Date dépassée' };
}
/**
 * La légende d'une catégorie temporelle, bornes exactes (convention : c[k-1] ≤ r < c[k]) :
 *   avant J : « Aujourd'hui ≤ Date anniversaire ≤ 15 jours », « 16 jours ≤ Date anniversaire ≤ 45 jours », la dernière « 46 jours ≤ Date anniversaire ≤ prochaine
 *   date anniversaire » ; après J : « Date anniversaire dépassée de 1 à 30 jours », « Date anniversaire dépassée de plus de 30 jours » (la première, ouverte). PUR.
 */
export function legendeTemporelle(c: ConfigCategories, k: number, v: Vocabulaire): string {
  const bas = k === 0 ? -Infinity : c.coupures[k - 1];
  const haut = k === c.coupures.length ? Infinity : c.coupures[k];
  if (bas >= 0) {
    const de = bas === 0 ? 'Aujourd’hui' : j(bas);
    return haut === Infinity ? `${de} ≤ ${v.reference} ≤ ${v.prochaine}` : `${de} ≤ ${v.reference} ≤ ${j(haut - 1)}`;
  }
  // après J : r < 0 ; dépassée de d = −r jours, d de (−haut + 1) à (−bas)
  const dMin = -haut + 1;
  if (bas === -Infinity) return dMin <= 1 ? `${v.reference} dépassée` : `${v.reference} dépassée de plus de ${j(dMin - 1)}`;
  const dMax = -bas;
  return dMin === dMax ? `${v.reference} dépassée de ${j(dMin)}` : `${v.reference} dépassée de ${dMin} à ${j(dMax)}`;
}
/** La légende d'une bande (n'importe laquelle), qu'elle soit affichée ou non. PUR. */
export function legendeDeLaCategorie(c: ConfigCategories, id: string, v: Vocabulaire): string {
  const k = c.temporelles.findIndex((x) => x.id === id);
  return k >= 0 ? legendeTemporelle(c, k, v) : v.etats[id as IdEtat] ?? '';
}

// ── LES GESTES DE L'ÉDITEUR (chacun rend une NOUVELLE configuration ; la validation dit si elle est permise) ──────────────────────────────────────────
/** Les bornes permises d'une coupure i (déplacement à la souris) : strictement entre ses voisines, jamais sur J ni de l'autre côté. `null` : J (fixe). PUR. */
export function bornesDeLaCoupure(c: ConfigCategories, i: number): { min: number; max: number } | null {
  const v = c.coupures[i];
  if (v === 0) return null;
  const prec = i > 0 ? c.coupures[i - 1] : -BORNE_MAX - 1;
  const suiv = i < c.coupures.length - 1 ? c.coupures[i + 1] : BORNE_MAX + 1;
  return { min: Math.max(prec + 1, v > 0 ? 1 : -BORNE_MAX), max: Math.min(suiv - 1, v > 0 ? BORNE_MAX : -1) };
}
/** Déplacer la coupure i à `valeur` (non bornée : l'écran borne la poignée, le champ numérique laisse passer et la validation le dit en rouge). PUR. */
export function deplacerCoupure(c: ConfigCategories, i: number, valeur: number): ConfigCategories {
  if (c.coupures[i] === 0) return c;
  return { ...c, coupures: c.coupures.map((x, n) => (n === i ? valeur : x)) };
}
/** Le motif qui empêche de couper la catégorie k à `borne` (strictement à l'intérieur, entière, jamais sur J), ou `null`. PUR. */
export function refusCoupe(c: ConfigCategories, k: number, borne: number): string | null {
  if (!Number.isInteger(borne)) return 'Un nombre entier de jours.';
  const bas = k === 0 ? -BORNE_MAX - 1 : c.coupures[k - 1];
  const haut = k === c.coupures.length ? BORNE_MAX + 1 : c.coupures[k];
  if (borne === 0) return 'La date anniversaire est déjà une limite fixe.';
  if (!(borne > bas && borne < haut)) return 'Ce nombre de jours doit être à l’intérieur de la période de la catégorie (chacune garde au moins 1 jour).';
  return null;
}
/**
 * Couper la catégorie k en deux à `borne` : la partie gauche (c[k-1] ≤ r < borne) garde la catégorie, la partie droite (borne ≤ r < c[k]) devient la
 * NOUVELLE catégorie `nouvelle` (identifiant neuf et stable). PUR — la validation dit si la coupe est permise (`refusCoupe`).
 */
export function couperCategorie(c: ConfigCategories, k: number, borne: number, nouvelle: Categorie): ConfigCategories {
  const coupures = [...c.coupures]; coupures.splice(k, 0, borne);
  const temporelles = [...c.temporelles]; temporelles.splice(k + 1, 0, nouvelle);
  return { ...c, coupures, temporelles };
}
/** Le motif qui empêche de supprimer la catégorie k vers sa voisine, ou `null` : jamais une catégorie d'état, jamais la dernière d'un côté de J. PUR. */
export function refusSuppression(c: ConfigCategories, k: number, vers: 'precedente' | 'suivante'): string | null {
  if (k < 0 || k >= c.temporelles.length) return 'Les catégories d’état ne se suppriment pas : leurs lignes n’auraient plus de place.';
  const limite = vers === 'precedente' ? k - 1 : k; // la coupure qui disparaîtrait
  if (vers === 'precedente' && k === 0) return 'Aucune catégorie avant celle-ci.';
  if (vers === 'suivante' && k === c.temporelles.length - 1) return 'Aucune catégorie après celle-ci.';
  if (c.coupures[limite] === 0) return 'Cette voisine est de l’autre côté de la date anniversaire : seule une voisine du même côté peut recevoir les lignes. La dernière catégorie d’un côté de la date ne se supprime pas.';
  return null;
}
/** Supprimer la catégorie k : sa tranche est FUSIONNÉE avec la voisine choisie, qui reçoit ses lignes ; le lien vers elle mène à la voisine. PUR. */
export function supprimerCategorie(c: ConfigCategories, k: number, vers: 'precedente' | 'suivante'): ConfigCategories {
  const voisine = c.temporelles[vers === 'precedente' ? k - 1 : k + 1];
  const coupures = c.coupures.filter((_, i) => i !== (vers === 'precedente' ? k - 1 : k));
  const redirections = { ...Object.fromEntries(Object.entries(c.redirections).map(([a, b]) => [a, b === c.temporelles[k].id ? voisine.id : b])), [c.temporelles[k].id]: voisine.id };
  return { ...c, coupures, temporelles: c.temporelles.filter((_, i) => i !== k), redirections };
}
/** Un identifiant neuf et stable, jamais déjà pris ni redirigé. PUR. */
export function nouvelIdentifiant(c: ConfigCategories): string {
  const pris = new Set([...ordreDesBandes(c).map((k) => k.id), ...Object.keys(c.redirections)]);
  let n = 1; while (pris.has(`categorie_${n}`)) n += 1;
  return `categorie_${n}`;
}

// ── LE BROUILLON : CE QUI CHANGE (aperçu chiffré sur les vraies lignes) ─────────────────────────────────────────────────────────────────────────────────
export interface Deplacement { de: string; vers: string; nombre: number }
/** Les lignes qui changent de catégorie entre deux configurations (« 12 lignes passent de À venir à Plus tard »), et les compteurs avant / après. PUR. */
export function resumeChangements(positions: readonly Position[], avant: ConfigCategories, apres: ConfigCategories): { deplacements: Deplacement[]; avant: Record<string, number>; apres: Record<string, number> } {
  const m = new Map<string, number>();
  for (const p of positions) {
    const a = categorieDeLaPosition(p, avant); const b = categorieDeLaPosition(p, apres);
    if (a !== b) m.set(`${a}\u0000${b}`, (m.get(`${a}\u0000${b}`) ?? 0) + 1);
  }
  return { deplacements: [...m].map(([k, nombre]) => { const [de, vers] = k.split('\u0000'); return { de, vers, nombre }; }).sort((x, y) => y.nombre - x.nombre),
    avant: compteursCategories(positions, avant).par, apres: compteursCategories(positions, apres).par };
}
const nomDe = (c: ConfigCategories, id: string): string => ordreDesBandes(c).find((k) => k.id === id)?.nom ?? id;
/** La phrase d'un déplacement : « 12 lignes passent de « À venir » à « Plus tard » ». PUR. */
export const phraseDeplacement = (d: Deplacement, avant: ConfigCategories, apres: ConfigCategories): string =>
  `${d.nombre} ligne${d.nombre > 1 ? 's passent' : ' passe'} de « ${nomDe(avant, d.de)} » à « ${nomDe(apres, d.vers)} »`;
/** Les deux configurations sont-elles identiques (rien à valider) ? PUR. */
export const memeConfig = (a: ConfigCategories, b: ConfigCategories): boolean =>
  JSON.stringify({ ...a, redirections: {} }) === JSON.stringify({ ...b, redirections: {} });

/**
 * Charger une version (d'origine ou d'avant) dans le brouillon : ses catégories, et les redirections encore UTILES — une catégorie qui n'existe plus mène
 * vers une catégorie qui existe (celles des deux configurations réunies, sans boucle ni cible disparue). PUR.
 */
export function chargerVersion(cible: ConfigCategories, actuelle: ConfigCategories): ConfigCategories {
  const ids = new Set(ordreDesBandes(cible).map((k) => k.id));
  const toutes = { ...actuelle.redirections, ...cible.redirections };
  const base: ConfigCategories = { ...structuredClone(cible), redirections: {} };
  const avec = { ...base, redirections: toutes };
  const redirections: Record<string, string> = {};
  for (const id of new Set([...Object.keys(toutes), ...ordreDesBandes(actuelle).map((k) => k.id)])) {
    if (ids.has(id)) continue;
    let vers = categorieDuLien(avec, id);
    // une catégorie de la configuration actuelle qui disparaît : celle de la version chargée qui reprend le cœur de sa période
    const k = actuelle.temporelles.findIndex((x) => x.id === id);
    if (vers === null && k >= 0) {
      const bas = k === 0 ? null : actuelle.coupures[k - 1]; const haut = k === actuelle.coupures.length ? null : actuelle.coupures[k];
      const r = bas !== null && haut !== null ? Math.floor((bas + haut - 1) / 2) : bas ?? (haut! - 1);
      vers = categorieDeLaPosition({ r }, cible);
    }
    if (vers !== null) redirections[id] = vers;
  }
  return { ...base, redirections };
}

// ── 🔴🔴 LE LANGAGE CLAIR DE L'ÉDITEUR (Arno, 03/12/2026 : « plus aucune notation « J+29 », « J … », « borne », « négatif » ») ─────────────────────────────
/**
 * La période d'une catégorie temporelle, en toutes lettres (convention c[k-1] ≤ r < c[k]) :
 *   avant la date : « De 0 à 29 jours avant la date », « 30 jours ou plus avant la date », « 5 jours avant la date » (un seul jour), « Le jour même » ;
 *   après la date : « Date dépassée » (toute la période après), « Dépassée de 1 à 29 jours », « Dépassée de 30 jours ou plus ».
 * Taxe foncière : « … avant l'échéance du 15 octobre », « Échéance dépassée ». PUR.
 */
export function periodeEnClair(c: ConfigCategories, k: number, v: Vocabulaire): string {
  const bas = k === 0 ? null : c.coupures[k - 1];
  const haut = k === c.coupures.length ? null : c.coupures[k];
  if (bas !== null && bas >= 0) {
    const fin = haut === null ? null : haut - 1;
    if (fin === null) return `${j(bas)} ou plus avant ${v.laDate}`;
    if (fin === bas) return bas === 0 ? `Le jour même (${v.laDate})` : `${j(bas)} avant ${v.laDate}`;
    return `De ${bas} à ${j(fin)} avant ${v.laDate}`;
  }
  // après la date : dépassée de d jours, d de dMin = 1 − haut à dMax = −bas
  const dMin = 1 - (haut ?? 1);
  if (bas === null) return dMin <= 1 ? v.depassee : `Dépassée de ${j(dMin)} ou plus`;
  const dMax = -bas;
  return dMin === dMax ? `Dépassée de ${j(dMin)}` : `Dépassée de ${dMin} à ${j(dMax)}`;
}
/** Le côté d'une limite (sa coupure ne change jamais de côté de la date). PUR. */
export const coteDeLaLimite = (c: ConfigCategories, i: number): 'avant' | 'apres' => (c.coupures[i] > 0 ? 'avant' : 'apres');
/**
 * La valeur que l'éditeur montre pour la limite i, en jours : AVANT la date, la catégorie suivante commence à N jours avant la date (N = la coupure) ;
 * APRÈS la date, la catégorie précédente commence à N jours de dépassement (N = 1 − la coupure). PUR.
 */
export const valeurDeLaLimite = (c: ConfigCategories, i: number): number => (coteDeLaLimite(c, i) === 'avant' ? c.coupures[i] : 1 - c.coupures[i]);
/** La coupure correspondant à une valeur saisie pour la limite i (son côté ne change pas). PUR. */
export const coupureDepuisValeur = (c: ConfigCategories, i: number, valeur: number): number => (coteDeLaLimite(c, i) === 'avant' ? valeur : 1 - valeur);
/** Le refus d'une saisie de limite (texte du champ), en langage clair ; `null` : lisible (l'ordre est vérifié par `erreursConfig`). PUR. */
export function refusValeurLimite(c: ConfigCategories, i: number, texte: string): string | null {
  if (!/^\d+$/.test(texte.trim())) return 'Un nombre entier de jours (sans signe ni virgule).';
  const n = Number(texte.trim());
  if (coteDeLaLimite(c, i) === 'avant' && n < 1) return 'Au moins 1 jour avant la date anniversaire.';
  if (coteDeLaLimite(c, i) === 'apres' && n < 2) return 'Au moins 2 jours de dépassement (la catégorie la plus proche de la date anniversaire garde le premier jour).';
  return null;
}
const minuscule = (t: string): string => t.charAt(0).toLowerCase() + t.slice(1);
/** La phrase de résultat sous le champ d'une limite : « « Alerte / À faire » couvre de 0 à 29 jours avant la date ; « À venir » : 30 jours ou plus avant la date. » PUR. */
export function phraseLimite(c: ConfigCategories, i: number, v: Vocabulaire): string {
  const a = c.temporelles[i]; const b = c.temporelles[i + 1]; const n = valeurDeLaLimite(c, i);
  // avant la date : « A » (la plus proche) couvre …, « B » commence à N jours ; après : « B » (la plus proche) couvre …, « A » commence à N jours de dépassement
  return coteDeLaLimite(c, i) === 'avant'
    ? `« ${a.nom} » couvre ${minuscule(periodeEnClair(c, i, v))} ; « ${b.nom} » commence à ${j(n)} avant ${v.laDate}.`
    : `« ${b.nom} » couvre les dates ${minuscule(periodeEnClair(c, i + 1, v)).replace(/^dépassée/, 'dépassées')} ; « ${a.nom} » commence à ${j(n)} de dépassement.`;
}
/**
 * « Ajouter une catégorie dans cette période » : la nouvelle catégorie COMMENCE à `jours` — avant la date, elle prend la partie la plus éloignée de la date
 * (« Plus tard » : 90 jours ou plus) ; après la date, la plus ancienne (« Dépassée de 30 jours ou plus »). La catégorie d'origine garde la partie la plus
 * proche de la date. PUR — `refusAjout` dit si c'est permis.
 */
export function coupureDAjout(c: ConfigCategories, k: number, jours: number): number {
  return coteDeLaCategorie(c, c.temporelles[k].id) === 'apres' ? 1 - jours : jours;
}
export function refusAjout(c: ConfigCategories, k: number, texte: string): string | null {
  if (!/^\d+$/.test(texte.trim())) return 'Un nombre entier de jours (sans signe ni virgule).';
  const refus = refusCoupe(c, k, coupureDAjout(c, k, Number(texte.trim())));
  return refus === null ? null : 'Ce nombre de jours doit être à l’intérieur de la période de la catégorie (les deux gardent au moins 1 jour).';
}
export function ajouterCategorie(c: ConfigCategories, k: number, jours: number, nouvelle: Categorie): ConfigCategories {
  const borne = coupureDAjout(c, k, jours);
  if (coteDeLaCategorie(c, c.temporelles[k].id) !== 'apres') return couperCategorie(c, k, borne, nouvelle);
  // après la date : la nouvelle à GAUCHE (la plus ancienne), l'origine garde la droite
  const coupures = [...c.coupures]; coupures.splice(k, 0, borne);
  const temporelles = [...c.temporelles]; temporelles.splice(k, 0, nouvelle);
  return { ...c, coupures, temporelles };
}

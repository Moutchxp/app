/**
 * ══ 🔴🔴 LE BROUILLON DE L'ÉDITEUR « CATÉGORIES ET PÉRIODES » : DÉBUT ET FIN DANS CHAQUE CATÉGORIE (Arno, 03/12/2026, refonte) — MODULE PUR. ══════════════════
 * « modifier directement le début et la fin de la période d'une catégorie ; un « + » entre chaque catégorie et au début et à la fin de la frise pour ajouter une
 * catégorie où il veut ; toute incohérence (trou = jours sans catégorie, chevauchement = jours dans deux catégories) est signalée et rend la validation
 * impossible. »
 *
 * LE BROUILLON peut être INCOHÉRENT pendant la saisie (c'est voulu) : chaque catégorie porte, de SON côté de la date anniversaire, un début et une fin en
 * jours (« proche » = le plus près de la date, « loin » = le plus loin) :
 *   · AVANT la date : « du [proche] au [loin] jours avant la date » — le jour de la date compte AVANT (0) ;
 *   · APRÈS la date : « dépassée de [proche] à [loin] jours » — à partir de 1 jour de dépassement ;
 *   · `loin = Infinity` : « sans limite » (une extrémité de la frise) ; `null` : pas encore renseigné.
 * Il est ANALYSÉ en direct (trous, chevauchements, champs vides ou incohérents, noms) et ne devient une configuration enregistrable (la liste de coupures
 * strictement croissantes de `categoriesSuivi`, que le serveur et la base revérifient) QUE s'il est cohérent : `configDepuisBrouillon`.
 * La liste `segments` est dans l'ordre de l'axe de la frise : de gauche (dépassée depuis longtemps) à droite (date encore loin).
 */
import {
  chargerVersion, erreursConfig, type Categorie, type CategorieEtat, type CleSuiviCategories, type ConfigCategories, type Position, type Vocabulaire,
} from './categoriesSuivi';

export type Cote = 'avant' | 'apres';
export interface Segment extends Categorie { cote: Cote; proche: number | null; loin: number | null }
export interface Brouillon { suivi: CleSuiviCategories; segments: Segment[]; etats: CategorieEtat[]; redirections: Record<string, string> }
/** Le premier jour d'un côté : avant la date, le jour même (0) ; après, 1 jour de dépassement. */
export const DEBUT_COTE: Readonly<Record<Cote, number>> = { avant: 0, apres: 1 };

/** Le brouillon d'une configuration enregistrée (toujours cohérent). PUR. */
export function brouillonDepuisConfig(c: ConfigCategories): Brouillon {
  const segments = c.temporelles.map((k, i): Segment => {
    const bas = i === 0 ? -Infinity : c.coupures[i - 1];
    const haut = i === c.coupures.length ? Infinity : c.coupures[i];
    // r ∈ [bas, haut − 1] ; avant : distance = r ; après : distance = −r
    return haut <= 0
      ? { ...k, cote: 'apres', proche: 1 - haut, loin: bas === -Infinity ? Infinity : -bas }
      : { ...k, cote: 'avant', proche: bas, loin: haut === Infinity ? Infinity : haut - 1 };
  });
  return { suivi: c.suivi, segments, etats: structuredClone(c.etats), redirections: { ...c.redirections } };
}

// ── L'ANALYSE ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface Probleme { sorte: 'trou' | 'chevauchement'; cote: Cote; de: number; a: number; /** le segment (trié) avant et après le problème */ avant?: string; apres?: string }
export interface ErreurChamp { champ: string; message: string }
const valide = (s: Segment): s is Segment & { proche: number; loin: number } => s.proche !== null && s.loin !== null && s.loin >= s.proche && s.proche >= DEBUT_COTE[s.cote];

/** Les erreurs de champ (vides, fin < début, catégorie qui franchit la date, noms) et les trous / chevauchements de chaque côté. PUR. */
export function analyser(b: Brouillon): { erreurs: ErreurChamp[]; problemes: Probleme[] } {
  const erreurs: ErreurChamp[] = [];
  for (const s of b.segments) {
    if (s.proche === null) erreurs.push({ champ: `proche.${s.id}`, message: `« ${s.nom || 'Nouvelle catégorie'} » : le début est à renseigner.` });
    else if (!Number.isInteger(s.proche)) erreurs.push({ champ: `proche.${s.id}`, message: `« ${s.nom} » : un nombre entier de jours.` });
    else if (s.proche < DEBUT_COTE[s.cote]) erreurs.push({ champ: `proche.${s.id}`, message: `« ${s.nom} » franchit la date anniversaire : une catégorie « après la date » commence au moins à 1 jour de dépassement (le jour de la date appartient aux catégories « avant »).` });
    if (s.loin === null) erreurs.push({ champ: `loin.${s.id}`, message: `« ${s.nom || 'Nouvelle catégorie'} » : la fin est à renseigner (ou « sans limite »).` });
    else if (s.loin !== Infinity && !Number.isInteger(s.loin)) erreurs.push({ champ: `loin.${s.id}`, message: `« ${s.nom} » : un nombre entier de jours.` });
    else if (s.proche !== null && s.loin < s.proche) erreurs.push({ champ: `loin.${s.id}`, message: `« ${s.nom} » : la fin (${s.loin}) est avant le début (${s.proche}).` });
  }
  const noms = new Map<string, string>();
  for (const k of [...b.segments, ...b.etats]) {
    const n = k.nom.trim();
    if (n === '') erreurs.push({ champ: `nom.${k.id}`, message: 'Une catégorie sans nom : le nom est obligatoire.' });
    else if (noms.has(n.toLowerCase())) erreurs.push({ champ: `nom.${k.id}`, message: `Nom déjà utilisé (« ${n} ») : chaque catégorie a un nom unique.` });
    else noms.set(n.toLowerCase(), n);
  }
  const problemes: Probleme[] = [];
  for (const cote of ['apres', 'avant'] as const) {
    const tries = b.segments.filter((s) => s.cote === cote && valide(s)).map((s) => s as Segment & { proche: number; loin: number })
      .sort((x, y) => x.proche - y.proche || x.loin - y.loin);
    let curseur = DEBUT_COTE[cote]; let couvrant: string | undefined;
    for (const s of tries) {
      if (s.proche > curseur) problemes.push({ sorte: 'trou', cote, de: curseur, a: s.proche - 1, ...(couvrant !== undefined ? { avant: couvrant } : {}), apres: s.id });
      else if (s.proche < curseur) problemes.push({ sorte: 'chevauchement', cote, de: s.proche, a: Math.min(curseur - 1, s.loin), ...(couvrant !== undefined ? { avant: couvrant } : {}), apres: s.id });
      if (s.loin + 1 > curseur) { curseur = s.loin + 1; couvrant = s.id; }
    }
    if (curseur !== Infinity) problemes.push({ sorte: 'trou', cote, de: curseur, a: Infinity, ...(couvrant !== undefined ? { avant: couvrant } : {}) });
  }
  return { erreurs, problemes };
}

// ── LES TEXTES EN CLAIR ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const jours = (n: number): string => `${n} jour${n > 1 ? 's' : ''}`;
/** Une plage de jours d'un côté : « de 46 à 49 jours avant la date », « 50 jours ou plus avant la date », « dépassée de 1 à 29 jours ». PUR. */
export function plageEnClair(cote: Cote, de: number, a: number, v: Vocabulaire): string {
  // 🔴 (Arno, 04/12/2026) dans le sens du temps qui passe : le plus loin d'abord (« de 45 à 0 jours avant la date », « de 46 jours ou plus avant la date »)
  if (cote === 'avant') return a === Infinity ? `de ${jours(de)} ou plus avant ${v.laDate}` : de === a ? `${jours(de)} avant ${v.laDate}` : `de ${a} à ${de} jour${a > 1 ? 's' : ''} avant ${v.laDate}`;
  const dep = v.repere === 'Échéance' ? 'échéance dépassée' : 'dépassée';
  return a === Infinity ? `${dep} de ${jours(de)} ou plus` : de === a ? `${dep} de ${jours(de)}` : `${dep} de ${de} à ${jours(a)}`;
}
/** La période d'un segment, en clair, dans le sens du temps (« de 45 à 0 jours avant la date », « dépassée de 1 à 29 jours »), ou « période à renseigner ». PUR. */
export function periodeSegment(s: Segment, v: Vocabulaire): string {
  if (s.proche === null || s.loin === null) return 'période à renseigner';
  return plageEnClair(s.cote, s.proche, s.loin, v);
}
/** Le texte d'un trou ou d'un chevauchement : « Trou : de 46 à 49 jours avant la date — aucune catégorie ». PUR. */
export function texteProbleme(b: Brouillon, p: Probleme, v: Vocabulaire): string {
  const nom = (id?: string) => b.segments.find((s) => s.id === id)?.nom ?? '?';
  const plage = plageEnClair(p.cote, p.de, p.a, v);
  return p.sorte === 'trou' ? `Trou : ${plage} — aucune catégorie` : `Chevauchement : ${plage} dans « ${nom(p.avant)} » et « ${nom(p.apres)} »`;
}

// ── « CORRIGER » : DES PROPOSITIONS, appliquées SEULEMENT au clic ─────────────────────────────────────────────────────────────────────────────────────────
export interface Correction { libelle: string; apercu: string; brouillon: Brouillon }
const avec = (b: Brouillon, id: string, x: Partial<Segment>): Brouillon => ({ ...b, segments: b.segments.map((s) => (s.id === id ? { ...s, ...x } : s)) });
/** Les corrections proposées pour un trou ou un chevauchement (ajuster la borne d'une voisine), chacune avec son aperçu. PUR. */
export function corrections(b: Brouillon, p: Probleme, v: Vocabulaire): Correction[] {
  const seg = (id?: string) => b.segments.find((s) => s.id === id);
  const A = seg(p.avant); const B = seg(p.apres);
  const out: Correction[] = [];
  const apercu = (x: Brouillon, ids: string[]) => ids.map((id) => { const s = x.segments.find((y) => y.id === id)!; return `« ${s.nom} » : ${periodeSegment(s, v)}`; }).join(' ; ');
  const proposer = (libelle: string, x: Brouillon, ids: string[]) => out.push({ libelle, apercu: apercu(x, ids), brouillon: x });
  if (p.sorte === 'trou') {
    if (A !== undefined) {
      const x = avec(b, A.id, { loin: p.a });
      proposer(p.a === Infinity ? `Étendre « ${A.nom} » sans limite` : `Étendre « ${A.nom} » jusqu’à ${p.cote === 'avant' ? `${p.a} jours` : `${p.a} jours de dépassement`}`, x, [A.id]);
    }
    if (B !== undefined) proposer(`Faire commencer « ${B.nom} » à ${p.cote === 'avant' ? `${p.de} jour${p.de > 1 ? 's' : ''}` : `${p.de} jour${p.de > 1 ? 's' : ''} de dépassement`}`, avec(b, B.id, { proche: p.de }), [B.id]);
  } else if (A !== undefined && B !== undefined) {
    if (B.proche !== null && A.proche !== null && B.proche - 1 >= A.proche) proposer(`Arrêter « ${A.nom} » à ${B.proche - 1} jours`, avec(b, A.id, { loin: B.proche - 1 }), [A.id, B.id]);
    if (A.loin !== null && A.loin !== Infinity && B.loin !== null && A.loin + 1 <= B.loin) proposer(`Faire commencer « ${B.nom} » à ${A.loin + 1} jours`, avec(b, B.id, { proche: A.loin + 1 }), [A.id, B.id]);
  }
  return out;
}

// ── LES GESTES ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Les places des boutons « + » : entre chaque paire, au début, à la fin, et de part et d'autre de la date (le côté de la nouvelle catégorie). PUR. */
export function placesPlus(b: Brouillon): { index: number; cote: Cote }[] {
  const out: { index: number; cote: Cote }[] = [];
  const n = b.segments.length;
  const mur = b.segments.findIndex((s) => s.cote === 'avant'); // la première catégorie « avant » (le mur est juste à sa gauche)
  const iMur = mur < 0 ? n : mur;
  for (let i = 0; i <= n; i += 1) {
    if (i === iMur) { out.push({ index: i, cote: 'apres' }, { index: i, cote: 'avant' }); continue; }
    out.push({ index: i, cote: i < iMur ? 'apres' : 'avant' });
  }
  return out;
}
/**
 * « + » : une NOUVELLE catégorie à cette place, champs début / fin vides (signalés tant qu'ils ne sont pas remplis). Aux extrémités, elle prend le côté
 * « sans limite », et l'ancienne extrémité reçoit une fin à renseigner. Aucune autre catégorie n'est modifiée. PUR.
 */
export function ajouterSegment(b: Brouillon, index: number, cote: Cote, nouvelle: Categorie): Brouillon {
  const segs = [...b.segments];
  const extremite = (cote === 'apres' && index === 0) || (cote === 'avant' && index === segs.length);
  let anciens = segs;
  if (extremite) {
    const i = cote === 'apres' ? 0 : segs.length - 1;
    if (segs[i] !== undefined && segs[i].cote === cote && segs[i].loin === Infinity) anciens = segs.map((s, n) => (n === i ? { ...s, loin: null } : s));
  }
  const neuf: Segment = { ...nouvelle, cote, proche: null, loin: extremite ? Infinity : null };
  return { ...b, segments: [...anciens.slice(0, index), neuf, ...anciens.slice(index)] };
}
/** Supprimer une catégorie : sa période devient un TROU signalé (que « Corriger » propose d'attribuer à une voisine). PUR. */
export function supprimerSegment(b: Brouillon, id: string): Brouillon {
  return { ...b, segments: b.segments.filter((s) => s.id !== id) };
}
export const majSegment = avec;
/** Un identifiant neuf, jamais déjà pris ni redirigé. PUR. */
export function idNeuf(b: Brouillon): string {
  const pris = new Set([...b.segments.map((s) => s.id), ...b.etats.map((s) => s.id), ...Object.keys(b.redirections)]);
  let n = 1; while (pris.has(`categorie_${n}`)) n += 1;
  return `categorie_${n}`;
}

// ── LES LIGNES ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Une position (r = jours restants jusqu'à la date) est-elle dans ce segment ? PUR. */
export function contient(s: Segment, p: Position): boolean {
  if ('etat' in p || s.proche === null || s.loin === null) return false;
  const d = s.cote === 'avant' ? p.r : -p.r;
  if (s.cote === 'avant' ? p.r < 0 : p.r >= 0) return false;
  return d >= s.proche && d <= s.loin;
}
export const lignesDuSegment = (positions: readonly Position[], s: Segment): number => positions.filter((p) => contient(s, p)).length;

// ── L'ENREGISTREMENT : le brouillon cohérent devient la liste de coupures (le dernier filet : erreursConfig, puis le serveur, puis la base) ────────────────
/** La configuration enregistrable, ou `null` s'il reste une erreur ou un trou / chevauchement. Les liens des catégories disparues sont redirigés. PUR. */
export function configDepuisBrouillon(b: Brouillon, actuelle: ConfigCategories): ConfigCategories | null {
  const a = analyser(b);
  if (a.erreurs.length > 0 || a.problemes.length > 0) return null;
  const debut = (s: Segment): number => (s.cote === 'avant' ? s.proche! : s.loin === Infinity ? -Infinity : -s.loin!);
  const tries = [...b.segments].sort((x, y) => debut(x) - debut(y));
  const coupures = tries.slice(1).map(debut);
  const temporelles = tries.map(({ id, nom, couleur, legende, pastille }) => ({ id, nom: nom.trim(), couleur, legende, pastille }));
  const brute: ConfigCategories = { suivi: b.suivi, coupures, temporelles, etats: b.etats.map((e) => ({ ...e, nom: e.nom.trim() })), redirections: {} };
  const c = chargerVersion(brute, actuelle);
  return erreursConfig(c).length === 0 ? c : null;
}

/**
 * ══ 🔴🔴 LE MOTEUR COMMUN DES SUIVIS ANNUELS DE JUSTIFICATIF (Arno, 01/12/2026, 21h28) — LES RÈGLES. PUR. ══════════════════════════════════════════
 * « dupliquer toute la fonctionnalité "Entretien" […] AUCUNE copie. Extrais du suivi des Entretiens un moteur commun de suivi annuel de justificatif […]
 * Chaque suivi est une configuration de ce moteur. » Ce module porte ce qui ne dépend PAS de la nature du suivi : les cinq catégories et leur ordre,
 * le statut d'une échéance (date anniversaire, seuil d'alerte), la catégorie d'une ligne (la plus urgente de ses échéances), le classement, les
 * compteurs et la pastille (Date à renseigner + Dépassé + Alerte), la recherche, le calendrier (jours ouvrés, fériés), le jour du rappel automatique
 * (J-x) et la cadence des alertes internes (rang 1 au lendemain de l'échéance, puis tous les N jours). Les Entretiens en sont la PREMIÈRE configuration
 * (`suiviEntretien.ts`, `rappelEntretien.ts`, `alerteEntretien.ts` : leurs fonctions appellent celles-ci avec leurs réglages — résultats identiques).
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` ni `node:crypto` : l'écran le lit.
 */

export type StatutSuivi = 'depasse' | 'alerte' | 'a_venir' | 'date_a_renseigner' | 'a_jour';
/** L'ordre d'affichage des catégories : 🔴 Arno (01/12/2026, 13h00) « Date à renseigner » en première position. */
export const ORDRE_CATEGORIES_SUIVI: readonly StatutSuivi[] = ['date_a_renseigner', 'depasse', 'alerte', 'a_venir', 'a_jour'];
/** L'ordre d'urgence (la catégorie d'une ligne : la plus urgente de ses échéances). */
export const URGENCE_SUIVI: readonly StatutSuivi[] = ['depasse', 'alerte', 'date_a_renseigner', 'a_venir', 'a_jour'];

/** Les réglages de calendrier d'un suivi : le seuil de la catégorie « Alerte », le jour du rappel automatique, la cadence des alertes internes. */
export interface ReglesSuivi {
  /** « Alerte » : la date anniversaire est dans ce nombre de jours ou moins (Entretiens : 45). */
  joursAlerte: number;
  /** Le rappel automatique part à J-x (Entretiens : 45). */
  joursRappel: number;
  /** Les alertes internes : rang 1 au lendemain de l'échéance, puis tous les N jours (Entretiens : 15). */
  cadenceAlerteJours: number;
}

/** Ce que le moteur lit d'une échéance. */
export interface EcheanceDuMoteur { dateAnniversaire: string | null; issueDUneRealisation: boolean;
  /** 🔴 (Arno, 02/12/2026, 10h22) un calendrier propre au suivi (la taxe foncière : le 15/10 pour tous) : le statut est posé par le serveur, lu tel quel partout */
  statutImpose?: StatutSuivi }

// ── LE CALENDRIER ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const jourUtc = (d: string): Date => new Date(`${d}T12:00:00Z`);
const texte = (d: Date): string => d.toISOString().slice(0, 10);
export const ajouterJours = (d: string, n: number): string => { const x = jourUtc(d); x.setUTCDate(x.getUTCDate() + n); return texte(x); };
const jour = (iso: string): number => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86400000;
/** Le nombre de jours d'aujourd'hui à la date (négatif : passée). PUR. */
export const joursAvant = (date: string, aujourdhui: string): number => jour(date) - jour(aujourdhui);

/** Le dimanche de Pâques (algorithme grégorien anonyme, dit de Meeus/Jones/Butcher). PUR. */
export function paques(annee: number): string {
  const a = annee % 19; const b = Math.floor(annee / 100); const c = annee % 100;
  const d = Math.floor(b / 4); const e = b % 4; const f = Math.floor((b + 8) / 25); const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30; const i = Math.floor(c / 4); const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7; const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31); const j = ((h + l - 7 * m + 114) % 31) + 1;
  return `${annee}-${String(mois).padStart(2, '0')}-${String(j).padStart(2, '0')}`;
}

/** Les 11 jours fériés nationaux (métropole) d'une année. PUR. */
export function joursFeries(annee: number): Set<string> {
  const p = paques(annee);
  const fixes = ['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25'].map((x) => `${annee}-${x}`);
  return new Set([...fixes, ajouterJours(p, 1) /* lundi de Pâques */, ajouterJours(p, 39) /* Ascension */, ajouterJours(p, 50) /* lundi de Pentecôte */]);
}

/** Un jour ouvré : du lundi au vendredi, hors jour férié. PUR. */
export function estJourOuvre(d: string): boolean {
  const s = jourUtc(d).getUTCDay();
  return s !== 0 && s !== 6 && !joursFeries(Number(d.slice(0, 4))).has(d);
}

/** Le premier jour ouvré à partir de `d` (inclus). PUR. */
export function jourOuvreAPartirDe(d: string): string {
  let j = d;
  for (let i = 0; i < 15 && !estJourOuvre(j); i += 1) j = ajouterJours(j, 1);
  return j;
}

/** La date + N mois (le 31 → le dernier jour du mois). PUR. */
export function ajouterMois(iso: string, mois: number): string {
  const a = Number(iso.slice(0, 4)); const m = Number(iso.slice(5, 7)) - 1 + mois; const j = Number(iso.slice(8, 10));
  const dernier = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m, Math.min(j, dernier))).toISOString().slice(0, 10);
}

/**
 * 🔴🔴 (Arno, 01/12/2026, 20h43) deux dates (le dernier justificatif, la date anniversaire) : l'occurrence de la date anniversaire (± k × périodicité) LA
 * PLUS PROCHE de « dernier + périodicité » ; à égalité, la plus tôt. `periodiciteMois` déjà validée (> 0) par l'appelant. PUR.
 */
export function occurrenceLaPlusProche(dernier: string, dateAnniversaire: string, periodiciteMois: number): string {
  const p = periodiciteMois;
  const cible = ajouterMois(dernier, p);
  const jours = (x: string): number => Date.parse(`${x}T12:00:00Z`) / 86_400_000;
  const ecartMois = (Number(cible.slice(0, 4)) - Number(dateAnniversaire.slice(0, 4))) * 12 + (Number(cible.slice(5, 7)) - Number(dateAnniversaire.slice(5, 7)));
  const k0 = Math.round(ecartMois / p);
  const candidats = [k0 - 1, k0, k0 + 1].map((k) => ajouterMois(dateAnniversaire, k * p));
  return candidats.reduce((m, c) => {
    const dc = Math.abs(jours(c) - jours(cible)); const dm = Math.abs(jours(m) - jours(cible));
    return dc < dm || (dc === dm && c < m) ? c : m;
  });
}

// ── LES CATÉGORIES ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Le statut d'une échéance, à la date du jour, pour le seuil d'alerte du suivi. PUR. */
export function statutEcheanceSuivi(e: EcheanceDuMoteur, aujourdhui: string, joursAlerte: number): StatutSuivi {
  if (e.statutImpose !== undefined) return e.statutImpose;
  if (e.dateAnniversaire === null) return 'date_a_renseigner';
  const j = joursAvant(e.dateAnniversaire, aujourdhui);
  if (j < 0) return 'depasse';
  if (j <= joursAlerte) return 'alerte';
  return e.issueDUneRealisation ? 'a_jour' : 'a_venir';
}

/** La catégorie d'une ligne : la plus urgente de ses échéances (aucune échéance : « Date à renseigner »). PUR. */
export function categorieDesEcheances(echeances: readonly EcheanceDuMoteur[], aujourdhui: string, joursAlerte: number): StatutSuivi {
  const s = new Set(echeances.map((e) => statutEcheanceSuivi(e, aujourdhui, joursAlerte)));
  return URGENCE_SUIVI.find((x) => s.has(x)) ?? 'date_a_renseigner';
}

/** Les lignes par catégorie, chacune triée par sa clé (`cle(l)` : date limite, bien, personne). PUR. */
export function classerLignesSuivi<L>(lignes: readonly L[], categorie: (l: L) => StatutSuivi, cle: (l: L) => string): Record<StatutSuivi, L[]> {
  const r: Record<StatutSuivi, L[]> = { depasse: [], alerte: [], a_venir: [], date_a_renseigner: [], a_jour: [] };
  for (const l of lignes) r[categorie(l)].push(l);
  for (const k of ORDRE_CATEGORIES_SUIVI) r[k].sort((a, b) => cle(a).localeCompare(cle(b), 'fr'));
  return r;
}

/** Le compteur de chaque catégorie et la pastille du bouton : 🔴 (Arno, 01/12/2026, 13h00) Date à renseigner + Dépassé + Alerte. PUR. */
export function compteursDesCategories<L>(classees: Record<StatutSuivi, readonly L[]>): Record<StatutSuivi, number> & { pastille: number } {
  const n = Object.fromEntries(ORDRE_CATEGORIES_SUIVI.map((k) => [k, classees[k].length])) as Record<StatutSuivi, number>;
  return { ...n, pastille: n.date_a_renseigner + n.depasse + n.alerte };
}

/** Sans accents ni majuscules : la forme de la recherche. PUR. */
export const plat = (x: string): string => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** La recherche : `texte(l)` réunit ce qui se cherche d'une ligne (bien, personne, nature…). PUR. */
export function filtrerLignesSuivi<L>(lignes: readonly L[], recherche: string, texteDe: (l: L) => string): L[] {
  const q = plat(recherche.trim());
  if (q === '') return [...lignes];
  return lignes.filter((l) => plat(texteDe(l)).includes(q));
}

// ── LE RAPPEL AUTOMATIQUE ET LES ALERTES INTERNES ────────────────────────────────────────────────────────────────────────────────────────────────────
/** Le jour d'envoi du rappel d'une échéance : J-x, reporté au jour ouvré suivant. PUR. */
export const jourDuRappelSuivi = (dateAnniversaire: string, joursRappel: number): string => jourOuvreAPartirDe(ajouterJours(dateAnniversaire, -joursRappel));

/** Le jour du rang 1 d'une alerte interne : le premier jour ouvré où l'échéance est dépassée. PUR. */
export const jourDuRang1Suivi = (dateAnniversaire: string): string => jourOuvreAPartirDe(ajouterJours(dateAnniversaire, 1));

/** Les jours des rangs 1, 2, … arrivés au plus tard le `jour` (vide : pas encore dépassée) ; rang n+1 = rang n + cadence, au jour ouvré. PUR. */
export function joursDesRangsSuivi(dateAnniversaire: string, jourCourant: string, cadenceJours: number): string[] {
  const out: string[] = [];
  let d = jourDuRang1Suivi(dateAnniversaire);
  for (let i = 0; i < 400 && d <= jourCourant; i += 1) { out.push(d); d = jourOuvreAPartirDe(ajouterJours(d, cadenceJours)); }
  return out;
}

// ── L'ÉCHÉANCE D'UN SUIVI ANNUEL DE JUSTIFICATIF ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** La première occurrence de la date de référence (référence + k × périodicité, k ≥ 0 ou négatif) qui tombe le `aPartirDe` ou après. PUR. */
export function premiereOccurrenceAPartirDe(reference: string, periodiciteMois: number, aPartirDe: string): string {
  const p = periodiciteMois > 0 ? periodiciteMois : 12;
  const ecart = (Number(aPartirDe.slice(0, 4)) - Number(reference.slice(0, 4))) * 12 + (Number(aPartirDe.slice(5, 7)) - Number(reference.slice(5, 7)));
  // toujours calculée depuis la référence (jamais d'une occurrence déjà rognée en fin de mois)
  let k = Math.floor(ecart / p) - 1;
  while (ajouterMois(reference, k * p) < aPartirDe) k += 1;
  while (k > Math.floor(ecart / p) - 2 && ajouterMois(reference, (k - 1) * p) >= aPartirDe) k -= 1;
  return ajouterMois(reference, k * p);
}

/**
 * 🔴🔴 (Arno, 01/12/2026, 21h28 et 21h48 — OPTION 2) L'ÉCHÉANCE D'UNE LIGNE D'UN SUIVI ANNUEL : la date de référence (date d'entrée du locataire, date
 * anniversaire de la PNO ou de la taxe foncière), sa périodicité, et la dernière échéance COUVERTE par un justificatif.
 *   · aucun justificatif : la PROCHAINE occurrence à venir (aujourd'hui ou plus tard) — personne n'est en « Dépassé » au départ ;
 *   · un justificatif : l'occurrence qui SUIT l'échéance couverte (elle peut être passée : la ligne passe alors en « Dépassé ») ; `issue` (« À jour »).
 * Sans date de référence : `null` (« Date à renseigner »). PUR.
 */
export function echeanceSuiviAnnuel(o: { reference: string | null; periodiciteMois: number; derniereCouverte: string | null; aujourdhui: string }):
  { dateAnniversaire: string | null; issueDUneRealisation: boolean } {
  if (o.reference === null) return { dateAnniversaire: null, issueDUneRealisation: false };
  if (o.derniereCouverte === null) return { dateAnniversaire: premiereOccurrenceAPartirDe(o.reference, o.periodiciteMois, o.aujourdhui), issueDUneRealisation: false };
  return { dateAnniversaire: premiereOccurrenceAPartirDe(o.reference, o.periodiciteMois, ajouterJours(o.derniereCouverte, 1)), issueDUneRealisation: true };
}

import { auCentime, ttcVersHt } from './suivi';

/**
 * ══ 🔴🔴 Arno (30/11/2026, 14h55) — LES HONORAIRES NE SE SAISISSENT QU'UNE FOIS ═══════════════════════════════════════════════════════════════
 * « On ne doit pas saisir deux fois la même information, donc quand les honoraires sont connues et autres informations financières, il faut
 * qu'elles nourrissent tout le suivi déjà construit. »
 * La SOURCE : le formulaire locataire (conditions d'entrée du bail, en TTC) — honoraires propriétaire = le total calculé au barème ou saisi à la
 * main, honoraires locataire = les « Honoraires d'agence » des sommes dues. La ligne du Suivi du mois (en HT, ce que lit le reporting du chiffre
 * d'affaires) en est la COPIE, tenue par le serveur dans la transaction qui écrit le formulaire. Une case vide (0) se remplit sans question ; une
 * valeur DIFFÉRENTE déjà sur la ligne n'est remplacée qu'après la fenêtre « ancienne → nouvelle ». Le total HT est toujours calculé. PUR.
 */

/** Les honoraires HT que le formulaire donne à la ligne ; `null` : le formulaire ne le dit pas (la case de la ligne n'est pas touchée). */
export interface HonorairesFormulaire { proprietaireHt: number | null; locataireHt: number | null }

/** Le montant d'un TTC du formulaire (texte « 500.00 », nombre) → euros, ou null s'il n'est pas lisible. */
const lireTtc = (v: string | number | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * Du formulaire (TTC) aux HT de la ligne : ÷ 1,2 au centime (`ttcVersHt`, la règle de l'écran). Le total propriétaire n'est connu que calculé
 * ou saisi (`null` : surface inconnue, sans barème) ; les honoraires d'agence sont en centimes.
 */
export function honorairesDuFormulaire(o: { totalProprietaireTtc: string | number | null | undefined; honorairesAgenceCentimes: number | null | undefined }): HonorairesFormulaire {
  const p = lireTtc(o.totalProprietaireTtc);
  const a = o.honorairesAgenceCentimes === null || o.honorairesAgenceCentimes === undefined || !Number.isFinite(o.honorairesAgenceCentimes) ? null : o.honorairesAgenceCentimes / 100;
  return { proprietaireHt: p === null ? null : ttcVersHt(p), locataireHt: a === null ? null : ttcVersHt(a) };
}

export const CHAMP_HONO_PROPRIETAIRE = 'Honoraires propriétaire HT';
export const CHAMP_HONO_LOCATAIRE = 'Honoraires locataire HT';
export type ColonneHonoraire = 'hono_proprietaire_ht' | 'hono_locataire_ht';

/** Une case de la ligne que le formulaire change : son nom (celui de l'écran), sa colonne, l'ancienne et la nouvelle valeur (euros HT). */
export interface EcartHonoraire { champ: typeof CHAMP_HONO_PROPRIETAIRE | typeof CHAMP_HONO_LOCATAIRE; colonne: ColonneHonoraire; avant: number; apres: number }

/**
 * ══ 🔴🔴 Arno (30/11/2026, après l'essai du rattrapage 8 : bail 546 286,58 → 286,59 ; bail 5 518,46 → 518,45) — LA TOLÉRANCE D'ARRONDI ═════════
 * « pour les honoraires HT recalculés (TTC ÷ 1,2), un écart d'au plus 0,01 € avec la valeur du suivi n'est PAS une différence. Pas de fenêtre
 * « ancienne → nouvelle » et pas d'écriture : la valeur saisie est gardée. […] Au-delà de 0,01 €, la règle actuelle s'applique. » En CENTIMES
 * entiers (jamais une comparaison de flottants). Une case VIDE (0) reste une case à remplir, quel que soit le montant.
 */
export const TOLERANCE_ARRONDI_CENTIMES = 1;
const centimes = (x: number): number => Math.round(x * 100);

/**
 * Ce que le formulaire fait à une ligne : `remplir` (la case est vide — 0 — et le formulaire porte un montant : sans question) et `differents`
 * (la case porte déjà un autre montant, à plus de 0,01 € : seulement après confirmation). Un montant identique au centime près (tolérance
 * d'arrondi), ou inconnu du formulaire : rien.
 */
export function planHonorairesLigne(ligne: { proprietaireHt: number; locataireHt: number }, f: HonorairesFormulaire): { remplir: EcartHonoraire[]; differents: EcartHonoraire[] } {
  const remplir: EcartHonoraire[] = [];
  const differents: EcartHonoraire[] = [];
  const cases = [
    { champ: CHAMP_HONO_PROPRIETAIRE, colonne: 'hono_proprietaire_ht', avant: ligne.proprietaireHt, apres: f.proprietaireHt },
    { champ: CHAMP_HONO_LOCATAIRE, colonne: 'hono_locataire_ht', avant: ligne.locataireHt, apres: f.locataireHt },
  ] as const;
  for (const c of cases) {
    if (c.apres === null) continue;
    const avant = auCentime(c.avant);
    const apres = auCentime(c.apres);
    if (avant === apres) continue;
    if (avant !== 0 && Math.abs(centimes(avant) - centimes(apres)) <= TOLERANCE_ARRONDI_CENTIMES) continue; // arrondi : la valeur saisie est gardée
    (avant === 0 ? remplir : differents).push({ champ: c.champ, colonne: c.colonne, avant, apres });
  }
  return { remplir, differents };
}

/** Le total des honoraires HT : toujours la somme des deux, au centime — jamais ressaisi. */
export const totalHonorairesHt = (proprietaireHt: number, locataireHt: number): number => auCentime(proprietaireHt + locataireHt);

const euros = (x: number): string => `${x.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`.replace(/[  ]/g, ' ');
/** « Honoraires propriétaire HT : 300,00 € → 416,67 € » — la ligne de la fenêtre « ancienne → nouvelle » et du journal. */
export const motEcart = (e: EcartHonoraire): string => `${e.champ} : ${euros(e.avant)} → ${euros(e.apres)}`;
export const eurosHonoraire = euros;

/** Le refus quand la ligne porte déjà d'autres montants et que la confirmation n'a pas été donnée (rien n'est écrit). */
export const motifEcartsSuivi = (ecarts: readonly EcartHonoraire[]): string =>
  `La ligne du Suivi du mois de ce bail porte déjà d’autres honoraires : ${ecarts.map(motEcart).join(' ; ')}. Confirmez leur remplacement par ceux du formulaire : rien n’a été enregistré.`;

// ── L'écran : le bloc « Suivi commercial » montre les honoraires du formulaire (sans ressaisie) ─────────────────────────────────────────────

/** Les honoraires du formulaire, en euros TTC (`null` : il ne les dit pas) — tels que les lectures du bail les rendent. */
export interface HonorairesTtcFormulaire { proprietaire: number | null; locataire: number | null }
export type CaseHonoraire = 'proprietaire' | 'locataire';
const CASES: readonly CaseHonoraire[] = ['proprietaire', 'locataire'];

/** Les TTC d'un formulaire lu en base : le total propriétaire (texte « 500.00 ») et les honoraires d'agence (centimes). */
export function ttcDuFormulaireLu(o: { totalProprietaireTtc: string | number | null | undefined; honorairesAgenceCentimes: number | null | undefined }): HonorairesTtcFormulaire {
  return { proprietaire: lireTtc(o.totalProprietaireTtc), locataire: o.honorairesAgenceCentimes === null || o.honorairesAgenceCentimes === undefined ? null : o.honorairesAgenceCentimes / 100 };
}

const texteTtc = (x: number): string => x.toFixed(2).replace('.', ',');
const caseVide = (t: string): boolean => {
  const n = Number(t.replace(/\s/g, '').replace(',', '.'));
  return t.trim() === '' || (Number.isFinite(n) && n === 0);
};

/**
 * Les TTC que le bloc « Suivi commercial » montre, d'après la ligne et le formulaire : une case de la ligne VIDE (ou 0) prend le formulaire ;
 * une case que l'on vient de changer DANS LE FORMULAIRE (`suivies`) le suit aussi ; une case remplie de la ligne reste telle quelle (elle ne
 * change qu'à l'enregistrement, après « ancienne → nouvelle »). Un formulaire qui ne dit rien : la ligne. Textes « 500,00 ». PUR.
 */
export function ttcSuiviAvecFormulaire(ligne: Record<CaseHonoraire, string>, formulaire: HonorairesTtcFormulaire | null,
  suivies: ReadonlySet<CaseHonoraire> = new Set()): Record<CaseHonoraire, string> {
  const r = { ...ligne };
  if (formulaire === null) return r;
  for (const k of CASES) {
    const f = formulaire[k];
    if (f === null) continue;
    if (caseVide(ligne[k]) || suivies.has(k)) r[k] = texteTtc(f);
  }
  return r;
}

/** Les écarts que l'enregistrement du formulaire ferait sur la ligne (pour la fenêtre « ancienne → nouvelle » de l'écran). PUR. */
export function ecartsAvecLaLigne(ligneHt: { proprietaire: string; locataire: string } | null, formulaire: HonorairesTtcFormulaire | null): EcartHonoraire[] {
  if (ligneHt === null || formulaire === null) return [];
  const lu = (t: string): number => { const n = Number(t.replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  return planHonorairesLigne({ proprietaireHt: lu(ligneHt.proprietaire), locataireHt: lu(ligneHt.locataire) },
    { proprietaireHt: formulaire.proprietaire === null ? null : ttcVersHt(formulaire.proprietaire), locataireHt: formulaire.locataire === null ? null : ttcVersHt(formulaire.locataire) }).differents;
}

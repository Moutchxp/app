import { query, type RequeteTx } from '../db/client';
import type { Auteur } from '../gestion/gestes';
import { honorairesGestionDisponible } from '../gestion/schema';
import { enregistrerConditions } from '../gestion/honorairesGestionRepo';
import { enCentimes, eurosExacts, type LoyerMensuel } from './conditionsEntree';
import { bailDisponible, sqlConditionsDe } from './bailRepo';
import { propositionDuBien } from './tauxGestionBienRepo';

/**
 * ══ 🔴🔴 TUILE LOCATION — LE LOYER MENSUEL À L'ENTRÉE (Arno, 20/10/2026). IMPUR (base). ════════════════════════════════════
 *
 * « Loyer principal », « Provision pour charges » : c'est le LOYER DE DÉPART de la location, déjà en base depuis la migration
 * 370 (`gestion_location_conditions.loyer_hc` et `provisions`, ajout seul) — la donnée que montre et modifie la carte
 * « Location » de la fiche. On l'écrit PAR LA MÊME FONCTION (`enregistrerConditions`), jamais dans une seconde colonne.
 *
 * 🔴 UNE SEULE OCCUPATION PORTE LE LOYER (la règle de l'écran « Honoraires de gestion » : « le loyer se saisit sur UNE carte ;
 *    les autres occupations du même lot, à la même date d'entrée, sont COUVERTES ») : celle du logement, au premier locataire.
 *    Le taux de gestion et la base que la table exige sont ceux que la Location PROPOSE (`propositionDuBien` : le taux fixé sur la
 *    fiche du bien s'il est plus récent › location précédente du lot › taux WIPPIMMO › réglage agence) — modifiables ensuite, sur la
 *    carte ou sur la ligne « Taux de gestion » de la fiche (Arno, 13/12/2026).
 * 🔴 Sans la migration 370, rien n'est lu ni écrit : l'écran le dit.
 */

/** Le loyer de départ déjà connu pour ce bien (la location la plus récente du lot qui en a un), pour pré-remplir. */
export async function loyerConnuDuBien(lotId: number): Promise<(LoyerMensuel & { entree: string | null }) | null> {
  if (!(await honorairesGestionDisponible())) return null;
  const avecBail = await bailDisponible();
  const { rows } = await query<{ loyer: string | null; provisions: string | null; entree: string | null }>(
    `SELECT c.loyer_hc::text AS loyer, c.provisions::text AS provisions, o.entree::text AS entree
       FROM gestion_annuaire_occupation o
       JOIN LATERAL (SELECT x.loyer_hc, x.provisions FROM gestion_location_conditions x WHERE ${sqlConditionsDe('x', 'o', avecBail)} ORDER BY x.id DESC LIMIT 1) c ON true
      WHERE o.lot_id = $1 AND c.loyer_hc IS NOT NULL
      ORDER BY o.entree DESC NULLS LAST, o.id DESC LIMIT 1`, [lotId]);
  const r = rows[0];
  if (r === undefined) return null;
  return { principal: enCentimes(r.loyer) ?? null, provisions: enCentimes(r.provisions) ?? null, entree: r.entree };
}

/** Le loyer mensuel d'un bail (ses occupations) : la ligne de conditions la plus récente qui porte un loyer. */
export async function loyerDesOccupations(occupationIds: readonly number[]): Promise<LoyerMensuel | null> {
  if (occupationIds.length === 0 || !(await honorairesGestionDisponible())) return null;
  const avecBail = await bailDisponible();
  const { rows } = await query<{ loyer: string | null; provisions: string | null }>(
    `SELECT x.loyer_hc::text AS loyer, x.provisions::text AS provisions FROM gestion_location_conditions x
      WHERE (x.occupation_id = ANY($1::bigint[])${avecBail
        ? ' OR x.bail_id IN (SELECT o.bail_id FROM gestion_annuaire_occupation o WHERE o.id = ANY($1::bigint[]))' : ''})
        AND (x.loyer_hc IS NOT NULL OR x.provisions IS NOT NULL)
      ORDER BY x.id DESC LIMIT 1`, [[...occupationIds]]);
  const r = rows[0];
  return r === undefined ? null : { principal: enCentimes(r.loyer) ?? null, provisions: enCentimes(r.provisions) ?? null };
}

/**
 * Le taux et la base que la carte « Location » proposerait pour ce lot. 🔴 Arno (13/12/2026) : la règle UNIQUE `propositionDuBien` — le taux
 * fixé sur la fiche du bien quand il n'avait pas de locataire (s'il est plus récent que la location précédente), puis la location précédente
 * du lot, WIPPIMMO, le réglage de l'agence.
 */
async function tauxEtBaseProposes(q: RequeteTx, lotId: number, occupationId: number): Promise<{ taux: number; base: 'cc' | 'hc' }> {
  const avecBail = await bailDisponible();
  const { rows } = await q<{ actuel: string | null; base_actuelle: string | null }>(
    `SELECT (SELECT x.taux_gestion_ht::text FROM gestion_location_conditions x, gestion_annuaire_occupation o WHERE o.id = $1 AND ${sqlConditionsDe('x', 'o', avecBail)} ORDER BY x.id DESC LIMIT 1) AS actuel,
            (SELECT x.base FROM gestion_location_conditions x, gestion_annuaire_occupation o WHERE o.id = $1 AND ${sqlConditionsDe('x', 'o', avecBail)} ORDER BY x.id DESC LIMIT 1) AS base_actuelle`, [occupationId]);
  const r = rows[0];
  // Une location qui a déjà ses conditions garde son taux et sa base ; sinon, ce que la Location propose.
  if (r?.actuel != null) return { taux: Number(r.actuel), base: r.base_actuelle === 'hc' ? 'hc' : 'cc' };
  const p = await propositionDuBien(q, lotId, occupationId);
  return { taux: p.tauxHt, base: p.base };
}

/**
 * ÉCRIT le loyer mensuel sur l'occupation qui le porte (dans la transaction de l'appelant), par `enregistrerConditions`
 * (ajout seul, journalisé). À l'entrée, rien si les deux montants sont vides. `occupationId` : celle du logement, au premier locataire.
 */
export async function ecrireLoyerDans(q: RequeteTx, occupationId: number, lotId: number, l: LoyerMensuel, auteur: Auteur,
  /** « Modifier » : un loyer VIDÉ s'écrit aussi (une ligne de plus, sans montant) — jamais ignoré en silence. */
  videAutorise = false): Promise<void> {
  if (!videAutorise && l.principal === null && l.provisions === null) return;
  const { taux, base } = await tauxEtBaseProposes(q, lotId, occupationId);
  const r = await enregistrerConditions(occupationId, {
    loyerHc: l.principal === null ? '' : eurosExacts(l.principal), provisions: l.provisions === null ? '' : eurosExacts(l.provisions),
    tauxHt: taux, base,
  }, auteur, q);
  if (r.etat !== 'ok') throw new Error(r.etat === 'refus' ? r.motif : `loyer de départ non enregistré (${r.etat})`);
}

/** La saisie → le loyer (centimes) ; `null` si un montant est illisible (la règle `manquesConditions` l'a déjà dit). */
export function loyerDeLaSaisie(brut: unknown): LoyerMensuel | null {
  const b = (brut !== null && typeof brut === 'object' ? brut : {}) as Record<string, unknown>;
  const principal = enCentimes(b.principal);
  const provisions = enCentimes(b.provisions);
  if (principal === undefined || provisions === undefined) return null;
  return { principal, provisions };
}

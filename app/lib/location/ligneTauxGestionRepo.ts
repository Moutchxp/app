import { query, type RequeteTx } from '../db/client';
import type { Auteur } from '../gestion/gestes';
import { honorairesGestionDisponible } from '../gestion/schema';
import { enregistrerConditions } from '../gestion/honorairesGestionRepo';
import { lireStatutBien } from '../gestion/statutBienRepo';
import { bailDisponible, sqlConditionsDe } from './bailRepo';
import { journaliserTauxDuBien, propositionDuBien, tauxBienDisponible } from './tauxGestionBienRepo';
import { mentionOrigineTaux, motTauxGestion, tauxChange, verifierTauxSaisi, type LigneTauxGestion, type TauxDuBien } from './tauxGestionBien';

/**
 * ══ 🔴🔴 LA LIGNE « TAUX DE GESTION » DE LA FICHE DU BIEN — LECTURE ET ENREGISTREMENT (Arno, 13/12/2026). IMPUR. ══════════════════════
 *
 * « Il faut pouvoir le faire pour tous les biens que l'on rentre (chaque bien indépendamment, avec un taux par défaut à 4,5 % HT). »
 *
 * LIRE (`lireLigneTauxGestion`) : un bien « en gestion » seulement (sinon la ligne n'apparaît pas) ; une annexe rattachée : « sans objet »
 * (elle partage le bail de son logement, où son loyer et son taux sont comptés). Le taux : celui des conditions du bail en cours (la source
 * des tableaux), sinon la proposition de la Location (`propositionDuBien`).
 *
 * ENREGISTRER (`enregistrerTauxDuBien`) — par les chemins qui existent, jamais une copie :
 *   · un locataire en place : `enregistrerConditions` (la carte « Loyer de départ et taux de gestion ») — une ligne de conditions AJOUTÉE sur
 *     son bail, le loyer et les provisions repris tels quels, l'ancienne ligne gardée, et son journal ;
 *   · un bien sans locataire : une ligne AJOUTÉE dans `gestion_lot_taux_gestion` (migration 555), l'ancienne gardée ;
 *   · et, dans les deux cas, la ligne de l'Historique du bien (`journaliserTauxDuBien`, le format de `journaliser` : « Mandat — Taux de
 *     gestion : avant → après », qui et quand).
 * Un bien ne touche jamais le taux d'un autre : on n'écrit que sur le bail de SA location en cours, ou sur SA ligne.
 */

/** Une location en place sur le lot (sans date de sortie, la règle de « Locataire en place ») ; la plus récente. */
async function occupationEnPlace(q: RequeteTx, lotId: number): Promise<number | null> {
  const { rows } = await q<{ id: string }>(
    `SELECT o.id::text AS id FROM gestion_annuaire_occupation o WHERE o.lot_id = $1 AND o.sortie IS NULL
      ORDER BY o.entree DESC NULLS LAST, o.id DESC LIMIT 1`, [lotId]);
  return rows[0] === undefined ? null : Number(rows[0].id);
}

const num = (v: string | null | undefined): number | null => (v === null || v === undefined || v === '' ? null : Number(v));

/** Le taux du bien et ce qui le porte (l'occupation en place, quand il est loué). */
export async function tauxDuBien(q: RequeteTx, lotId: number): Promise<TauxDuBien & { occupationId: number | null }> {
  const occupationId = await occupationEnPlace(q, lotId);
  if (occupationId === null) return { ...(await propositionDuBien(q, lotId, null)), loue: false, loyerHc: null, provisions: null, occupationId: null };
  const avecBail = await bailDisponible();
  const { rows } = await q<{ loyer_hc: string | null; provisions: string | null; taux: string | null; base: string | null }>(
    `SELECT c.loyer_hc::text, c.provisions::text, c.taux_gestion_ht::text AS taux, c.base
       FROM gestion_annuaire_occupation o
       JOIN LATERAL (SELECT x.* FROM gestion_location_conditions x WHERE ${sqlConditionsDe('x', 'o', avecBail)} ORDER BY x.id DESC LIMIT 1) c ON true
      WHERE o.id = $1`, [occupationId]);
  const c = rows[0];
  const loyer = { loue: true, loyerHc: num(c?.loyer_hc), provisions: num(c?.provisions), occupationId };
  if (c !== undefined && c.taux !== null) return { tauxHt: Number(c.taux), base: c.base === 'hc' ? 'hc' : 'cc', origine: 'bail', ...loyer };
  return { ...(await propositionDuBien(q, lotId, occupationId)), ...loyer };
}

/** La ligne de la fiche ; `null` : sans la migration 370 (rien n'est lu) ou un bien inconnu. */
export async function lireLigneTauxGestion(lotId: number): Promise<LigneTauxGestion | null> {
  if (!(await honorairesGestionDisponible())) return null;
  const st = await lireStatutBien(lotId);
  if (st === null) return null;
  if (st.statut !== 'en_gestion') return { gere: false, annexeDe: null, taux: null, modifiable: false };
  if (st.suitLot !== null) {
    const libelle = [st.suitLot.adresse, st.suitLot.commune].filter((x) => x !== null && x !== '').join(', ');
    return { gere: true, annexeDe: { id: st.suitLot.id, libelle: libelle === '' ? `bien ${st.suitLot.id}` : libelle }, taux: null, modifiable: false };
  }
  const t = await tauxDuBien(query, lotId);
  const taux: TauxDuBien = { tauxHt: t.tauxHt, base: t.base, origine: t.origine, loue: t.loue, loyerHc: t.loyerHc, provisions: t.provisions };
  return { gere: true, annexeDe: null, taux, modifiable: taux.loue || (await tauxBienDisponible()) };
}

export type IssueTauxBien =
  | { etat: 'ok'; data: { change: boolean; avant: string; apres: string } }
  | { etat: 'refus'; motif: string }
  | { etat: 'sans_schema' }
  | { etat: 'inconnu' };

/** Le refus d'une saisie pour ce bien, AVANT toute écriture (le récapitulatif de « Modifier » l'appelle avant d'écrire quoi que ce soit). */
export async function refusTauxDuBien(lotId: number, brut: unknown): Promise<string | null> {
  const v = verifierTauxSaisi(brut);
  if (!v.ok) return `Taux de gestion : ${v.motif}`;
  const l = await lireLigneTauxGestion(lotId);
  if (l === null) return 'Le taux de gestion ne peut pas être lu sur cette base. Rien n’est enregistré.';
  if (!l.gere) return 'Ce bien n’est pas en gestion : il n’a pas de taux de gestion. Rien n’est enregistré.';
  if (l.annexeDe !== null) return 'Une annexe rattachée est comptée avec son logement : son taux de gestion se règle sur le logement. Rien n’est enregistré.';
  if (!l.modifiable) return 'Le taux d’un bien sans locataire se garde avec la migration 555, pas encore appliquée sur cette base. Rien n’est enregistré.';
  return null;
}

/**
 * ENREGISTRE le taux de gestion du bien (« Modifier le bien »). Même taux et même base qu'un taux déjà FIXÉ : rien n'est écrit. Un taux
 * seulement proposé (jamais fixé) est écrit même identique : il devient celui du bien. `contexte` : d'où vient le geste (journal de la 555).
 */
export async function enregistrerTauxDuBien(lotId: number, brut: unknown, auteur: Auteur, contexte: string): Promise<IssueTauxBien> {
  const refus = await refusTauxDuBien(lotId, brut);
  if (refus !== null) return { etat: 'refus', motif: refus };
  const v = verifierTauxSaisi(brut);
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  const t = await tauxDuBien(query, lotId);
  const apres = { tauxHt: v.tauxHt, base: v.base };
  const fixe = t.origine === 'bail' || t.origine === 'bien';
  const mention = mentionOrigineTaux(t.origine);
  const motAvant = mention === null ? motTauxGestion(t) : `${motTauxGestion(t)} (${mention})`;
  if (fixe && !tauxChange(t, apres)) return { etat: 'ok', data: { change: false, avant: motAvant, apres: motTauxGestion(apres) } };
  if (t.occupationId !== null) {
    // Le bail en cours : la carte « Loyer de départ et taux de gestion », telle quelle (le loyer et les provisions repris de la ligne en vigueur).
    const r = await enregistrerConditions(t.occupationId, {
      loyerHc: t.loyerHc === null ? '' : String(t.loyerHc), provisions: t.provisions === null ? '' : String(t.provisions), tauxHt: v.tauxHt, base: v.base,
    }, auteur);
    if (r.etat !== 'ok') return r.etat === 'refus' ? { etat: 'refus', motif: r.motif } : { etat: r.etat };
  } else {
    await query(
      `INSERT INTO gestion_lot_taux_gestion (lot_id, taux_gestion_ht, base, motif, saisi_par, saisi_par_libelle) VALUES ($1, $2, $3, $4, $5, $6)`,
      [lotId, v.tauxHt, v.base, contexte, auteur.id, auteur.libelle]);
  }
  await journaliserTauxDuBien(query, lotId, motAvant, motTauxGestion(apres), auteur);
  return { etat: 'ok', data: { change: true, avant: motAvant, apres: motTauxGestion(apres) } };
}

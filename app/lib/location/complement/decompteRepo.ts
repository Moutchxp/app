/**
 * ══ 🔴🔴 LES DÉCOMPTES DE CHARGES VALIDÉS, POUR LE SUIVI DES 20 % (Arno, 14/12/2026, décision (A)). LECTURE SEULE. ═════════════════════════════════
 *
 * ARNO : « Rattachement automatique par bien (annexes comprises) et exercice, comme tu le proposes ; pas de migration. Sur la ligne du suivi « 20 % à
 * restituer » : capsule « Décompte reçu — prêt à restituer » (pas de catégorie à part), avec le lien du document, repris dans « Faire restitution ». »
 *
 * Calculé À LA LECTURE, sans table : les demandes de complément de ces biens dont l'exercice ET la date de l'AGO sont VALIDÉS (reçus et pris en compte) ;
 * le document : la dernière pièce non refusée du décompte — le lien du Drive quand elle y est rangée, sinon la pièce reçue (la route du complément,
 * authentifiée). Le rapprochement avec une ligne (même bien, même exercice) est PUR : `decompteDeLaLigne` (vingtPourcent.ts).
 */
import 'server-only';
import { query } from '../../db/client';
import { colonneExisteMemo } from '../sondeLocation';
import type { DecompteRecu } from '../vingtPourcent';
import { CLE_PIECE_DECOMPTE } from './pieces';
import { piecesDesDemandes, piecesEnBase } from './piecesRepo';
import type { ArreteComptes } from '../arreteComptes';
import { arreteDeJourMois, exerciceDuDecompte } from './clotureComptes';
import { arreteDuLot } from './clotureComptesRepo';
import { ecartsEnBase } from './ecartAgoRepo';

/** Le lien d'une pièce reçue, lisible par l'agence (la route du complément, réservée à l'administration). PUR. */
export const lienPieceRecue = (id: number): string => `/api/admin/location/complement?piece=${id}`;

/**
 * Les biens LIÉS à chacun de `lotIds` : lui-même, ses annexes rattachées (non détachées), et son bien principal s'il est lui-même une annexe. Sans la table
 * des annexes : chacun seul.
 */
export async function biensLies(lotIds: readonly number[]): Promise<Map<number, Set<number>>> {
  const r = new Map(lotIds.map((id) => [id, new Set([id])]));
  if (lotIds.length === 0 || !(await colonneExisteMemo('gestion_lot_annexe', 'annexe_id'))) return r;
  const detache = await colonneExisteMemo('gestion_annuaire_lot', 'annexe_detachee_le');
  const { rows } = await query<{ parent: string; annexe: string }>(
    `SELECT ax.parent_id::text AS parent, ax.annexe_id::text AS annexe FROM gestion_lot_annexe ax
      ${detache ? 'JOIN gestion_annuaire_lot af ON af.id = ax.annexe_id AND af.annexe_detachee_le IS NULL' : ''}
      WHERE ax.parent_id = ANY($1::bigint[]) OR ax.annexe_id = ANY($1::bigint[])`, [[...lotIds]]);
  for (const x of rows) {
    const parent = Number(x.parent); const annexe = Number(x.annexe);
    r.get(parent)?.add(annexe);
    r.get(annexe)?.add(parent);
  }
  return r;
}

/**
 * Les décomptes VALIDÉS de ces biens (la date de l'AGO validée), avec leur exercice et leur document. Sans le complément (553) : aucun.
 * 🔴🔴 (Arno, 15/12/2026) l'« exercice concerné » n'est plus demandé : celui d'une demande d'avant reste le sien ; sinon il se DÉDUIT de la date de l'AGO
 * et de la date de clôture des comptes (celle que la réponse a donnée, sinon celle de la copropriété — `exerciceDuDecompte`). Inconnu : pas rattaché.
 */
export async function decomptesValides(lotIds: readonly number[]): Promise<DecompteRecu[]> {
  if (lotIds.length === 0 || !(await colonneExisteMemo('location_complement_champ', 'pris_en_compte_le'))) return [];
  // 🔴🔴 (Arno, 15/12/2026) un écart IGNORÉ (565) : la date de l'AGO du décompte est la date ENREGISTRÉE pour la copropriété (celle du propriétaire est gardée à part)
  const avec565 = await ecartsEnBase();
  const { rows } = await query<{ demande: string; lot: string; exercice: string | null; ago: string | null; cloture: string | null; valide_le: string }>(
    `SELECT d.id::text AS demande, d.lot_id::text AS lot,
            max(c.valeur_proposee #>> '{}') FILTER (WHERE c.cle = 'decompteExercice') AS exercice,
            max(${avec565 ? `CASE WHEN c.ecart_decision = 'ignoree' THEN c.ecart_enregistree::text ELSE c.valeur_proposee #>> '{}' END` : `c.valeur_proposee #>> '{}'`}) FILTER (WHERE c.cle = 'decompteAgo') AS ago,
            max(c.valeur_proposee #>> '{}') FILTER (WHERE c.cle = 'decompteCloture') AS cloture,
            to_char(max(c.pris_en_compte_le) AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD"T"HH24:MI:SS') AS valide_le
       FROM location_complement_demande d JOIN location_complement_champ c ON c.demande_id = d.id
      WHERE d.lot_id = ANY($1::bigint[]) AND c.cle IN ('decompteExercice', 'decompteAgo', 'decompteCloture') AND c.etat = 'recu' AND c.pris_en_compte_le IS NOT NULL
      GROUP BY d.id, d.lot_id
     HAVING bool_or(c.cle = 'decompteAgo')`, [[...lotIds]]);
  const arretes = new Map<number, ArreteComptes | null>();
  const arreteDe = async (lotId: number): Promise<ArreteComptes | null> => {
    if (!arretes.has(lotId)) arretes.set(lotId, await arreteDuLot(lotId).catch(() => null));
    return arretes.get(lotId) ?? null;
  };
  const lus: DecompteRecu[] = [];
  for (const x of rows) {
    if (x.ago === null || !/^\d{4}-\d{2}-\d{2}$/.test(x.ago)) continue;
    const garde = Number(x.exercice);
    const exercice = Number.isInteger(garde) && x.exercice !== null ? garde : exerciceDuDecompte(x.ago, arreteDeJourMois(x.cloture) ?? await arreteDe(Number(x.lot)));
    if (exercice === null) continue;
    lus.push({ demandeId: Number(x.demande), lotId: Number(x.lot), exercice, ago: x.ago, valideLe: x.valide_le, document: null });
  }
  if (lus.length === 0 || !(await piecesEnBase())) return lus;
  const pieces = (await piecesDesDemandes(lus.map((x) => x.demandeId))).filter((p) => p.cle === CLE_PIECE_DECOMPTE && p.etat !== 'refusee');
  return lus.map((x) => {
    const p = pieces.filter((y) => y.demandeId === x.demandeId).sort((a, b) => b.recuLe.localeCompare(a.recuLe) || b.id - a.id)[0];
    return p === undefined ? x : { ...x, document: { id: p.id, nom: p.nom, lien: p.etat === 'rangee' && p.lien !== null ? p.lien : lienPieceRecue(p.id) } };
  });
}

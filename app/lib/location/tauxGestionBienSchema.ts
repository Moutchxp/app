import { colonneExisteMemo } from './sondeLocation';

/**
 * 🔴🔴 Arno (13/12/2026) — LE TAUX D'UN BIEN SANS LOCATAIRE (migration 555, `gestion_lot_taux_gestion`) : la sonde et le fragment de lecture,
 * seuls, pour que la carte « Location » (`honorairesGestionRepo`) et la proposition du taux (`tauxGestionBienRepo`) lisent la même chose sans
 * dépendre l'une de l'autre. IMPUR (une sonde du schéma, mémorisée).
 */

/** La migration 555 est-elle appliquée ? Sans elle : la règle d'avant, sans le taux du bien. */
export function tauxBienDisponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_lot_taux_gestion', 'taux_gestion_ht');
}

/**
 * Les colonnes du taux du bien pour une lecture (`lot` : l'expression de l'identifiant du lot) : `bien_taux`, `bien_base`, `bien_le` (son
 * horodatage, pour le comparer à la location précédente — la dernière décision l'emporte). Sans la 555 : des NULL (rien n'est inventé).
 */
export function sqlTauxPropreDuBien(lot: string, avec555: boolean): string {
  return avec555
    ? `(SELECT t.taux_gestion_ht::text FROM gestion_lot_taux_gestion t WHERE t.lot_id = ${lot} ORDER BY t.id DESC LIMIT 1) AS bien_taux,
            (SELECT t.base FROM gestion_lot_taux_gestion t WHERE t.lot_id = ${lot} ORDER BY t.id DESC LIMIT 1) AS bien_base,
            (SELECT t.saisi_le FROM gestion_lot_taux_gestion t WHERE t.lot_id = ${lot} ORDER BY t.id DESC LIMIT 1) AS bien_le`
    : 'NULL::text AS bien_taux, NULL::text AS bien_base, NULL::timestamptz AS bien_le';
}

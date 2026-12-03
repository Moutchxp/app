import { query } from '../db/client';
import type { LigneEntretien } from '../location/suiviEntretien';
import { departsDepuis, lignesParDestinataire, type Departs, type LigneDestinee } from './destinataireDossier';

/**
 * 🔴🔴 (Arno, 04/12/2026) UN SUJET = UN SEUL DESTINATAIRE — la lecture des DÉPARTS PRÉVUS des locataires : le préavis en cours (ni remplacé ni annulé, sa date
 * de fin), la sortie validée (sa date). LECTURE SEULE. Une table absente (base sans la migration) : aucun départ connu — chaque locataire en place reste le
 * destinataire, comme avant.
 */
export async function departsPrevus(): Promise<Departs> {
  const lire = async (sql: string): Promise<{ occupation: number; depart: string }[]> => {
    try { return (await query<{ occupation: string; depart: string }>(sql)).rows.map((r) => ({ occupation: Number(r.occupation), depart: r.depart })); } catch { return []; }
  };
  const preavis = await lire(`SELECT occupation_id::text AS occupation, date_max::text AS depart FROM gestion_location_preavis
                               WHERE remplace_le IS NULL AND annule_le IS NULL AND date_max IS NOT NULL`);
  const validees = await lire(`SELECT unnest(occupation_ids)::text AS occupation, date_sortie::text AS depart FROM gestion_location_sortie_validee WHERE date_sortie IS NOT NULL`);
  return departsDepuis([...preavis, ...validees]);
}

/** Les lignes des ENVOIS AUTOMATIQUES des Entretiens : chaque échéance à UN SEUL destinataire (`lignesParDestinataire`). LECTURE SEULE. */
export async function lignesDesEnvoisAuto(lignes: readonly LigneEntretien[]): Promise<LigneDestinee[]> {
  return lignesParDestinataire(lignes, await departsPrevus());
}

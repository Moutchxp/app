/**
 * ══ 🔴🔴 « COMPLÉMENT PROPRIÉTAIRE » À TOUT MOMENT — CE QUE LE SÉLECTEUR LIT (Arno, 14/12/2026 ; code INTERNE, LECTURE SEULE) ═══════════════════════
 *
 * Pour UN bien : ses propriétaires actuels (le principal d'abord) avec leurs e-mails (le principal en tête), leur civilité et LEURS champs d'identité
 * manquants — une demande vise un seul propriétaire, qui ne reçoit que les siens ; les manques du bien, annexes comprises, par le MÊME calcul que la
 * création d'une demande (`manquesDuBienEnBase`) ; les demandes encore ouvertes au propriétaire pour ce bien (signalées, jamais bloquantes).
 * La création reste `creerDemande` : un seul mécanisme, trois portes (fin d'une saisie, fiche du bien, écran Compléments).
 */
import { query } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';
import { emailDeLAuteur } from '../mailPortefeuilleRepo';
import { identites, lireLot, manquesDuBienEnBase, manquesIdentite, MOTIF_INDISPONIBLE, proprietairesDuLot } from './demandeRepo';
import { complementDisponible } from './publicRepo';
import type { SelecteurDuLot } from './selecteur';
import { sorteCivilite } from './style';

export type { DemandeOuverte, ProprietaireSelecteur, SelecteurDuLot } from './selecteur';

/** Ce que le sélecteur montre pour le bien `lotId` ; `null` : bien introuvable. LECTURE SEULE. */
export async function selecteurDuLot(lotId: number, auteur: Auteur): Promise<SelecteurDuLot | null> {
  const lot = await lireLot(lotId);
  if (lot === null) return null;
  const ps = await identites(await proprietairesDuLot(lotId));
  // les demandes auxquelles le propriétaire peut encore répondre (en attente, retour partiel), la plus récente d'abord
  const { rows } = await query<{ id: string; statut: string; cree_le: Date | string; nom: string | null }>(
    `SELECT id::text, statut, cree_le, concat_ws(' ', public_prenom, public_nom) AS nom FROM location_complement_demande
      WHERE lot_id = $1 AND statut IN ('en_attente', 'retour_partiel') ORDER BY cree_le DESC, id DESC LIMIT 20`, [lotId]);
  const disponible = complementDisponible();
  return {
    disponible, motifIndisponible: disponible ? null : MOTIF_INDISPONIBLE, copieA: (await emailDeLAuteur(auteur)).email,
    lot: { id: lot.id, adresse: lot.adresse, famille: lot.etat.famille },
    proprietaires: ps.map((p) => ({
      id: p.id, nom: p.nom, prenom: p.prenom, civilite: p.civilite ?? null, civiliteConnue: sorteCivilite(p.civilite ?? null, p.nom) !== 'inconnue',
      emails: p.emails, manques: manquesIdentite(p),
    })),
    manquesBien: await manquesDuBienEnBase(lot),
    demandesOuvertes: rows.map((r) => ({ id: Number(r.id), statut: r.statut, creeLe: r.cree_le instanceof Date ? r.cree_le.toISOString() : String(r.cree_le),
      destinataire: (r.nom ?? '').trim() })),
  };
}

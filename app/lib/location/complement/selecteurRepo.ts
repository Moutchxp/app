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
import { familleDuLot } from '../bienComplet';
import { colonneExisteMemo } from '../sondeLocation';
import { emailDeLAuteur } from '../mailPortefeuilleRepo';
import { descripteur, proposablesDuBien } from './catalogue';
import { identites, lireLot, manquesDuBienEnBase, manquesIdentite, MOTIF_INDISPONIBLE, proprietairesDuLot } from './demandeRepo';
import { complementDisponible } from './publicRepo';
import { agoConnuesDuLot } from './agoConnuesRepo';
import type { BienDuProprietaire, SelecteurDuLot } from './selecteur';
import { sorteCivilite } from './style';

export type { BienDuProprietaire, DemandeOuverte, ProprietaireSelecteur, SelecteurDuLot } from './selecteur';

/** « Logement — Appartement », « Parking — Place simple » ; sans type précis, celui de l'import (« Appartement · Type 2 »). PUR. */
export function typeDuBien(r: { categorie: string | null; nature: string | null; typeBien: string | null; typeLogement: string | null; typeLocal: string | null;
  parkingType: string | null }): string {
  const famille = familleDuLot({ categorie: r.categorie, nature: r.nature, typeBien: r.typeBien });
  const option = (cle: string, v: string | null): string | null => (v === null || v.trim() === '' ? null
    : descripteur(cle)?.options?.find((o) => o.valeur === v)?.libelle ?? v);
  const precis = famille === 'logement' ? option('typeLogement', r.typeLogement) : famille === 'local' ? option('typeLocal', r.typeLocal)
    : famille === 'parking' ? option('parkingType', r.parkingType) : null;
  const mot = famille === 'logement' ? 'Logement' : famille === 'local' ? 'Local' : famille === 'parking' ? 'Parking' : null;
  if (mot !== null && precis !== null) return `${mot} — ${precis}`;
  const importe = [r.nature, r.typeBien].filter((x) => (x ?? '').trim() !== '').join(' · ');
  return importe !== '' ? importe : mot ?? 'Bien';
}

/**
 * 🔴 (Arno, 14/12/2026) écran Compléments : « s'il a plusieurs biens, on sélectionne le bien » — les biens ACTUELS du propriétaire (titulaire ou
 * copropriétaire en cours), dans le portefeuille ; une annexe rattachée n'en est pas un (elle se complète avec son bien). LECTURE SEULE.
 */
export async function biensDuProprietaire(proprietaireId: number): Promise<BienDuProprietaire[]> {
  const { rows } = await query<{ id: string; adresse: string | null; code_postal: string | null; commune: string | null; categorie: string | null; nature: string | null;
    type_bien: string | null; type_logement: string | null; type_local: string | null; parking_type: string | null }>(
    `SELECT lo.id::text, lo.adresse, lo.code_postal, lo.commune, lo.categorie, lo.nature, lo.type_bien, lo.type_logement, lo.type_local, lo.parking_type
       FROM gestion_annuaire_lot lo
      WHERE (lo.proprietaire_id = $1
             OR EXISTS (SELECT 1 FROM gestion_annuaire_lot_proprietaire lp WHERE lp.lot_id = lo.id AND lp.proprietaire_id = $1 AND lp.jusqu_a IS NULL))
        AND lo.absent_le IS NULL AND lo.sorti_portefeuille_le IS NULL AND lo.statut_archive_le IS NULL
        AND NOT (lo.annexe_detachee_le IS NULL AND EXISTS (SELECT 1 FROM gestion_lot_annexe a WHERE a.annexe_id = lo.id))
      ORDER BY lo.adresse NULLS LAST, lo.id LIMIT 200`, [proprietaireId]);
  return rows.map((r) => ({
    id: Number(r.id),
    adresse: [r.adresse, [r.code_postal, r.commune].filter((x) => (x ?? '').trim() !== '').join(' ')].filter((x) => (x ?? '').trim() !== '').join(', ') || null,
    type: typeDuBien({ categorie: r.categorie, nature: r.nature, typeBien: r.type_bien, typeLogement: r.type_logement, typeLocal: r.type_local, parkingType: r.parking_type }),
  }));
}

/** 🔴 (14/12/2026) ce que la fiche dit déjà des AGO (« sur la fiche : 12/06/2025 » ; la prochaine : « annoncée sur la fiche : … »). PUR. */
export function notesAgo(derniere: unknown, prochaine: unknown): Record<string, string> {
  const fr = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : null);
  const d = fr(derniere); const p = fr(prochaine);
  return { ...(d !== null ? { agoDerniere: `sur la fiche : ${d}` } : {}), ...(p !== null ? { agoProchaine: `annoncée sur la fiche : ${p}` } : {}) };
}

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
    // 🔴🔴 (Arno, 14/12/2026) la dernière et la prochaine AGO : proposées même quand la fiche les a ; ce qu'elle en dit, sous la case
    proposees: proposablesDuBien(lot.etat, { decompte: await colonneExisteMemo('location_complement_piece', 'cle_stockage') }),
    notes: notesAgo(lot.etat.derniereAg, lot.etat.agoProchaine),
    // 🔴🔴 (Arno, 14/12/2026) en tête du bloc AGO : les AGO connues de la COPROPRIÉTÉ (saisies sur n'importe lequel de ses biens) ; une lecture en échec : rien
    ago: await agoConnuesDuLot(lotId).catch(() => null),
    demandesOuvertes: rows.map((r) => ({ id: Number(r.id), statut: r.statut, creeLe: r.cree_le instanceof Date ? r.cree_le.toISOString() : String(r.cree_le),
      destinataire: (r.nom ?? '').trim() })),
  };
}

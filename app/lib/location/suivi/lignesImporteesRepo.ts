import type { RequeteTx } from '../../db/client';
import { JOURS_PROXIMITE_LIGNE_IMPORTEE, type LigneImporteeProposee } from './ligneImportee';

const num = (v: unknown): number => Number(v);

/**
 * ══ 🔴🔴 Arno (10/11/2026, lot DOUBLON-RENVOI-ADHOC, B) — LES LIGNES IMPORTÉES SANS BAIL QUI DÉCRIVENT PEUT-ÊTRE CETTE LOCATION ══════════
 * Une ligne du fichier de suivi (source « import »), sans bail, non annulée, de même nature, pour le MÊME BIEN ou le MÊME NOM de locataire
 * (le nom importé contenu dans celui d'un locataire du bail, ou l'inverse), datée à moins d'un trimestre de l'entrée du bail. Lecture seule.
 */
export async function lignesImporteesCandidates(q: RequeteTx, o: { bailId: number; lotId: number; type: string; dateRepere: string }): Promise<LigneImporteeProposee[]> {
  const { rows } = await q<{ id: string; date: string; loc: string | null; prop: string | null; ca: string; meme_bien: boolean }>(
    `WITH noms AS (
       SELECT lower(btrim(lo.nom)) AS nom FROM gestion_annuaire_occupation o JOIN gestion_annuaire_locataire lo ON lo.id = o.locataire_id
        WHERE o.bail_id = $1 AND length(btrim(coalesce(lo.nom, ''))) >= 3),
     repere AS (SELECT coalesce((SELECT g.entree FROM gestion_bail g WHERE g.id = $1), $4::date) AS d)
     SELECT a.id::text, to_char(a.date_signature, 'YYYY-MM-DD') AS date, a.libelle_locataire AS loc, a.libelle_proprietaire AS prop,
            (coalesce(a.hono_proprietaire_ht, 0) + coalesce(a.hono_locataire_ht, 0))::text AS ca, coalesce(a.lot_id = $2, false) AS meme_bien
       FROM gestion_location_activite a, repere
      WHERE a.source = 'import' AND a.bail_id IS NULL AND a.annule_le IS NULL AND a.type = $3
        AND abs(a.date_signature - repere.d) <= ${JOURS_PROXIMITE_LIGNE_IMPORTEE}
        AND (a.lot_id = $2
             OR (length(btrim(coalesce(a.libelle_locataire, ''))) >= 3 AND EXISTS (
                   SELECT 1 FROM noms n WHERE position(lower(btrim(a.libelle_locataire)) IN n.nom) > 0
                                           OR position(n.nom IN lower(a.libelle_locataire)) > 0)))
      ORDER BY coalesce(a.lot_id = $2, false) DESC, abs(a.date_signature - repere.d), a.id`, [o.bailId, o.lotId, o.type, o.dateRepere]);
  return rows.map((r) => ({ id: num(r.id), dateSignature: r.date, libelleLocataire: r.loc ?? '', libelleProprietaire: r.prop ?? '', caHt: Number(r.ca), memeBien: r.meme_bien }));
}


import { query, withTransaction, type RequeteTx } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';
import { honorairesDuFormulaire } from './formulaireVersSuivi';
import { CAS_549, jugerCas549, decrireCas549, type EtatCas549, type VerdictCas549 } from './correctionBail549';

/**
 * ══ 🔴🔴 Arno (30/11/2026) — LA CORRECTION DU SEUL BAIL 549 (voir `correctionBail549.ts`) : lecture, puis écriture dans UNE transaction ═══════
 * L'état est RELU et VERROUILLÉ dans la transaction, et rejugé : un refus sort AVANT toute écriture (withTransaction valide au retour normal).
 * Deux écritures, chacune avec sa ligne au journal (`gestion_journal`, append-only) : la marque du bail, la ligne du Suivi. Rien n'est supprimé.
 */
export async function lireCas549(q: RequeteTx = query as RequeteTx, o: { verrouiller?: boolean } = {}): Promise<EtatCas549> {
  const verrou = o.verrouiller === true ? ' FOR UPDATE OF b' : '';
  const b = (await q<{ lot_id: string; entree: string | null; en_place: boolean | null; adresse: string }>(
    `SELECT b.lot_id::text, b.entree::text, b.en_place_prise_gestion AS en_place,
            coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(l.adresse), ''), nullif(btrim(l.commune), ''))), ''), 'bien ' || l.id) AS adresse
       FROM gestion_bail b JOIN gestion_annuaire_lot l ON l.id = b.lot_id WHERE b.id = $1${verrou}`, [CAS_549.bailId])).rows[0];
  const l = (await q<{ bail_id: string | null; type: string; d: string; hp: string; hl: string; annulee: boolean; convertie: boolean; negociateur: string | null }>(
    `SELECT bail_id::text, type, date_signature::text AS d, hono_proprietaire_ht::text AS hp, hono_locataire_ht::text AS hl,
            annule_le IS NOT NULL AS annulee, converti_le IS NOT NULL AS convertie, negociateur_libelle AS negociateur
       FROM gestion_location_activite WHERE id = $1${o.verrouiller === true ? ' FOR UPDATE' : ''}`, [CAS_549.ligneId])).rows[0];
  const autres = (await q<{ id: string }>(
    `SELECT id::text FROM gestion_location_activite WHERE bail_id = $1 AND type = 'bail' AND annule_le IS NULL AND id <> $2 ORDER BY id`,
    [CAS_549.bailId, CAS_549.ligneId])).rows;
  const f = (await q<{ id: string; p: string | null; a: string | null }>(
    `SELECT id::text, hono_total_proprietaire::text AS p, honoraires_agence_centimes::text AS a FROM gestion_location_conditions_entree
      WHERE bail_id = $1 ORDER BY id DESC LIMIT 1`, [CAS_549.bailId])).rows[0];
  const h = f === undefined ? null : honorairesDuFormulaire({ totalProprietaireTtc: f.p, honorairesAgenceCentimes: f.a === null ? null : Number(f.a) });
  return {
    bail: b === undefined ? null : { lotId: Number(b.lot_id), entree: b.entree, enPlace: b.en_place === true, adresse: b.adresse },
    ligne: l === undefined ? null : { bailId: l.bail_id === null ? null : Number(l.bail_id), type: l.type, dateSignature: l.d, proprietaireHt: Number(l.hp),
      locataireHt: Number(l.hl), annulee: l.annulee, convertie: l.convertie, negociateur: l.negociateur },
    autresBaux: autres.map((r) => Number(r.id)),
    formulaire: f === undefined || h === null ? null : { id: Number(f.id), proprietaireHt: h.proprietaireHt, locataireHt: h.locataireHt },
  };
}

/** --appliquer : rend le verdict jugé DANS la transaction ; `a_faire` → écrit, et rend aussi l'état relu après. */
export async function appliquerCas549(auteur: Auteur): Promise<{ verdict: VerdictCas549; apres: string[] | null }> {
  return withTransaction(async (q) => {
    const e = await lireCas549(q, { verrouiller: true });
    const verdict = jugerCas549(e);
    if (verdict.etat !== 'a_faire') return { verdict, apres: null }; // rien n'a été écrit
    const b = e.bail!; const l = e.ligne!;
    const entree = b.entree!;
    const fr = (iso: string): string => iso.split('-').reverse().join('/');
    await q('UPDATE gestion_bail SET en_place_prise_gestion = false WHERE id = $1 AND en_place_prise_gestion = true', [CAS_549.bailId]);
    await q(`INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle)
             VALUES ('annuaire_lot', $1, 'location_bail_en_place', 'oui', 'non', $2, $3, $4)`,
      [CAS_549.lotId, `bail n° ${CAS_549.bailId} (entrée le ${fr(entree)}) : marque « locataire en place à la prise en gestion » LEVÉE — erreur de saisie, l’agence a loué le bien et facturé les honoraires (décision d’Arno du 30/11/2026)`,
        auteur.id, auteur.libelle]);
    await q(`UPDATE gestion_location_activite
                SET type = 'bail', date_signature = $2::date, hono_proprietaire_ht = $3, hono_locataire_ht = $4, modifie_le = now(), modifie_par_libelle = $5
              WHERE id = $1 AND type = 'gestion_seule' AND annule_le IS NULL`,
      [CAS_549.ligneId, entree, CAS_549.proprietaireHt, CAS_549.locataireHt, auteur.libelle]);
    const resume = `ligne n° ${CAS_549.ligneId} : « Mandat de gestion seul » du ${fr(l.dateSignature)} → « Bail » du ${fr(entree)}, honoraires HT 0,00 € + 0,00 € → 450,37 € + 562,96 € = 1 013,33 € (formulaire n° ${e.formulaire!.id}) ; négociateur, apporteur, origine, prime et cases inchangés`;
    await q(`INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle)
             VALUES ('location_activite', $1, 'location_correction_bail_en_place', $2, $3, $4, $5, $6)`,
      [CAS_549.ligneId, `Mandat de gestion seul du ${fr(l.dateSignature)} — 0,00 € + 0,00 € HT`, `Bail du ${fr(entree)} — 450,37 € + 562,96 € = 1 013,33 € HT`,
        `${resume} — location faite par l’agence, marque « locataire en place » levée (décision d’Arno du 30/11/2026)`, auteur.id, auteur.libelle]);
    return { verdict, apres: decrireCas549(await lireCas549(q)) };
  });
}

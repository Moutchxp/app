/**
 * ══ 🔴🔴 LES DATES D'AGO PRÉ-REMPLIES ET L'ÉCART SIGNALÉ — LE DÉPÔT (Arno, 15/12/2026) ═══════════════════════════════════════════════════════════════════
 *
 * Lit les dates d'AGO ENREGISTRÉES pour la copropriété d'un bien (la même lecture que l'en-tête « AGO connues » du sélecteur : dernière AGO tenue,
 * prochaine AGO officielle), les garde sur la demande quand le lien part (le pré-remplissage de la page du propriétaire, 565), note l'ÉCART d'une réponse
 * sur sa rubrique, et CORRIGE l'AGO de la copropriété quand l'agence confirme la nouvelle date (une ligne de plus dans l'historique des AG, qui désigne
 * celle qu'elle corrige — 481 ; l'ancienne reste en base, intacte). Sans la 565 : rien n'est pré-rempli, aucun écart n'est noté (le comportement d'avant).
 * La règle est dans `ecartAgo.ts` (PUR).
 */
import { query, withTransaction, type RequeteTx } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';
import { jourParis } from '../../temps/paris';
import { natureDe, resumeAgCopropriete } from '../agCopropriete';
import { contexteAgDuLot, entreesAg, historiqueAgDisponible, nomAuteurAg, pvAgDisponible } from '../agCoproprieteRepo';
import { colonneExisteMemo } from '../sondeLocation';
import { ecartsDeLaReponse, estCleDateAgo, identiquesDeLaReponse, valeursPreRemplies, type CleDateAgo, type DatesAgoEnregistrees, type EcartAgo } from './ecartAgo';

type Q = RequeteTx | typeof query;

/** La 565 est-elle appliquée (l'écart sur la rubrique ; le pré-remplissage sur la demande) ? */
export const ecartsEnBase = (): Promise<boolean> => colonneExisteMemo('location_complement_champ', 'ecart_enregistree');
export const preRemplissageEnBase = (): Promise<boolean> => colonneExisteMemo('location_complement_demande', 'public_valeurs');

/** Les dates d'AGO ENREGISTRÉES pour la copropriété d'un bien (son historique des AG ; sans copropriété, celui de l'immeuble). LECTURE SEULE. */
export async function datesAgoEnregistrees(lotId: number, q: Q = query): Promise<DatesAgoEnregistrees> {
  const rien: DatesAgoEnregistrees = { derniere: null, prochaine: null };
  if (!(await historiqueAgDisponible())) return rien;
  const c = await contexteAgDuLot(lotId, q);
  if (c === null || c.immeuble === null) return rien;
  const r = resumeAgCopropriete(await entreesAg({ coproprieteId: c.copropriete?.id ?? null, cle: c.immeuble.cle, lotId: null }, q), jourParis(new Date()));
  return { derniere: r.derniere?.date ?? null, prochaine: r.prochaine?.date ?? null };
}

/** Le pré-remplissage d'une demande (ses rubriques de date d'AGO) ; `null` : rien à pré-remplir. Jamais d'exception (le lien part quand même). */
export async function preRemplissageAgo(lotId: number | null, champs: readonly string[]): Promise<Record<string, string> | null> {
  if (lotId === null || !champs.some(estCleDateAgo)) return null;
  return valeursPreRemplies(champs, await datesAgoEnregistrees(lotId).catch(() => ({ derniere: null, prochaine: null })));
}

/** Garde le pré-remplissage sur la demande (dans la transaction du lien) ; sans la 565 : rien. */
export async function noterPreRemplissage(q: Q, demandeId: number, pre: Readonly<Record<string, string>> | null): Promise<void> {
  if (!(await preRemplissageEnBase())) return;
  await q('UPDATE location_complement_demande SET public_valeurs = $2::jsonb WHERE id = $1', [demandeId, pre === null ? null : JSON.stringify(pre)]);
}

/**
 * À LA RÉCEPTION d'une réponse (dans sa transaction) : chaque date d'AGO reçue est comparée à la date ENREGISTRÉE à ce moment ; l'écart est noté sur sa
 * rubrique (la date enregistrée) — rien n'est écrit sur la copropriété ; identique, ou aucune date enregistrée : aucune trace d'écart. Rend les écarts de
 * cette réponse (le récapitulatif à gestion@ les dit) et 🔴🔴 (Arno, 15/12/2026, après-midi) les rubriques dont la date est IDENTIQUE (validées d'office).
 */
export async function noterEcartsALaReception(q: Q, demandeId: number, lotId: number | null, valeurs: Readonly<Record<string, unknown>>):
  Promise<{ ecarts: { cle: CleDateAgo; enregistree: string; saisie: string }[]; identiques: CleDateAgo[] }> {
  const recues = Object.keys(valeurs).filter(estCleDateAgo);
  if (lotId === null || recues.length === 0) return { ecarts: [], identiques: [] };
  const connues = await datesAgoEnregistrees(lotId, q);
  const identiques = identiquesDeLaReponse(valeurs, connues);
  if (!(await ecartsEnBase())) return { ecarts: [], identiques };
  const ecarts = ecartsDeLaReponse(valeurs, connues);
  for (const cle of recues) {
    await q(`UPDATE location_complement_champ SET ecart_enregistree = $3::date, ecart_decision = NULL, ecart_decide_le = NULL, ecart_decide_par = NULL
      WHERE demande_id = $1 AND cle = $2`, [demandeId, cle, ecarts.find((e) => e.cle === cle)?.enregistree ?? null]);
  }
  return { ecarts, identiques };
}

/** Une demande a-t-elle un écart de date d'AGO qui attend la décision de l'agence ? (Une valeur refusée ne l'est plus.) LECTURE SEULE. */
export async function ecartEnAttente(demandeId: number, q: Q = query): Promise<boolean> {
  if (!(await ecartsEnBase())) return false;
  const { rows } = await q<{ ok: boolean }>(`SELECT EXISTS (SELECT 1 FROM location_complement_champ WHERE demande_id = $1 AND ecart_enregistree IS NOT NULL
      AND ecart_decision IS NULL AND (etat = 'propose' OR (etat = 'recu' AND pris_en_compte_le IS NULL))) AS ok`, [demandeId]);
  return rows[0]?.ok === true;
}

/** Les écarts de dates d'AGO de plusieurs demandes (suivi, historique du bien) ; une valeur refusée n'en a plus. LECTURE SEULE ; [] sans la 565. */
export async function ecartsDesDemandes(ids: readonly number[]): Promise<(EcartAgo & { demandeId: number })[]> {
  if (ids.length === 0 || !(await ecartsEnBase())) return [];
  const { rows } = await query<{ d: string; cle: string; enregistree: string; saisie: string | null; decision: string | null; le: string | null; par: string | null }>(
    `SELECT demande_id::text AS d, cle, ecart_enregistree::text AS enregistree, valeur_proposee #>> '{}' AS saisie, ecart_decision AS decision, ecart_decide_le::text AS le,
        coalesce((SELECT nullif(concat_ws(' ', u.prenom, u.nom), '') FROM admin_utilisateur u WHERE lower(u.identifiant) = lower(ecart_decide_par) LIMIT 1), ecart_decide_par) AS par
      FROM location_complement_champ WHERE demande_id = ANY($1::bigint[]) AND ecart_enregistree IS NOT NULL AND etat <> 'refuse' ORDER BY id`, [[...ids]]);
  return rows.filter((r) => typeof r.saisie === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.saisie)).map((r) => ({
    demandeId: Number(r.d), cle: r.cle, enregistree: r.enregistree, saisie: r.saisie as string,
    decision: r.decision === 'confirmee' || r.decision === 'ignoree' ? r.decision : null, decideLe: r.le, decidePar: r.par }));
}

/**
 * « Confirmer la nouvelle date », LA MÊME ANNÉE : l'AGO enregistrée à cette date est CORRIGÉE — une ligne de plus dans l'historique des AG de la copropriété,
 * qui désigne celle qu'elle corrige (481 : la ligne d'avant reste en base, intacte, lisible dans la trace de la correction) ; jamais une seconde AGO la même
 * année. Chaque entrée officielle (AGO) à la date enregistrée est corrigée (la dernière AGO tenue, et une « prochaine » officielle à la même date). Journalisé
 * dans l'historique du bien. Rend 'corrigee', 'absente' (plus aucune entrée à cette date : la date enregistrée a changé depuis la réponse), 'indisponible'
 * (historique des AG ou corrections absents de cette base) ou un refus.
 */
export async function corrigerDateAgo(lotId: number, cle: CleDateAgo, enregistree: string, saisie: string, auteur: Auteur):
  Promise<{ etat: 'corrigee'; ids: number[] } | { etat: 'absente' } | { etat: 'indisponible' } | { etat: 'refus'; motif: string }> {
  if (!(await historiqueAgDisponible()) || !(await pvAgDisponible())) return { etat: 'indisponible' };
  const c = await contexteAgDuLot(lotId);
  if (c === null || c.immeuble === null) return { etat: 'refus', motif: 'Ce bien n’a pas d’immeuble (parking nu) : la date d’AG ne s’y range pas.' };
  const immeuble = c.immeuble;
  const qui = await nomAuteurAg(auteur);
  return withTransaction(async (q) => {
    const cibles = (await entreesAg({ coproprieteId: c.copropriete?.id ?? null, cle: immeuble.cle, lotId: null }, q))
      .filter((e) => natureDe(e) === 'ago' && e.statut === 'officielle' && e.date === enregistree && (cle !== 'agoProchaine' || e.type === 'prochaine'));
    if (cibles.length === 0) return { etat: 'absente' as const };
    const ids = cibles.map((e) => e.id);
    await q('SELECT id FROM gestion_copropriete_ag WHERE id = ANY($1::bigint[]) FOR UPDATE', [ids]);
    const { rows: deja } = await q<{ n: string }>('SELECT count(*)::text AS n FROM gestion_copropriete_ag WHERE corrige_id = ANY($1::bigint[])', [ids]);
    if (Number(deja[0]?.n ?? 0) > 0) return { etat: 'refus' as const, motif: 'Cette AGO vient d’être corrigée par ailleurs : rechargez la page, puis tranchez.' };
    const nouvelles: number[] = [];
    for (const id of ids) {
      // la correction garde la portée, le type, le statut, la nature et la note de la ligne corrigée ; un PV reste un PV ; le bien est celui de la réponse
      const { rows } = await q<{ id: string }>(`INSERT INTO gestion_copropriete_ag (copropriete_id, cle_immeuble, lot_id, sortie_validee_id, type_ag, statut, date_ag, confirmation,
          origine, saisie_par, saisie_par_libelle, nature_ag, note, corrige_id)
        SELECT h.copropriete_id, h.cle_immeuble, $3::bigint, NULL, h.type_ag, h.statut, $2::date, h.confirmation,
               CASE WHEN h.origine IN ('fiche_copropriete', 'fiche_bien_pv') THEN h.origine ELSE 'fiche_bien' END, $4, $5, h.nature_ag, h.note, h.id
          FROM gestion_copropriete_ag h WHERE h.id = $1 RETURNING id::text`, [id, saisie, lotId, auteur.id, qui]);
      nouvelles.push(Number(rows[0]!.id));
    }
    const portee = c.copropriete === null ? `de l’immeuble « ${immeuble.libelle} » (à rattacher à une copropriété)` : `de la copropriété « ${c.copropriete.libelle} »`;
    await q(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, $2, $3, $4, $5)`,
      [lotId, cle === 'agoProchaine' ? 'location_prochaine_ag' : 'location_derniere_ag',
        `${cle === 'agoProchaine' ? 'prochaine' : 'dernière'} AGO ${portee} corrigée : ${enregistree} → ${saisie} (date donnée par le propriétaire, confirmée ; l’ancienne date reste dans l’historique des AG)`,
        auteur.id, auteur.libelle]);
    return { etat: 'corrigee' as const, ids: nouvelles };
  });
}

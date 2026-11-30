import 'server-only';
import type { RequeteTx } from '../../db/client';
import { colonnesTrace } from '../../gestion/traceJournal';
import { motEcart, motifEcartsSuivi, planHonorairesLigne, type EcartHonoraire, type HonorairesFormulaire } from './formulaireVersSuivi';

/**
 * ══ 🔴🔴 Arno (30/11/2026, 14h55) — LE FORMULAIRE LOCATAIRE NOURRIT LA LIGNE DU SUIVI, DANS LA MÊME TRANSACTION ═══════════════════════════════
 * « quand les honoraires sont connues et autres informations financières, il faut qu'elles nourrissent tout le suivi déjà construit ».
 * Appelé par l'écriture des conditions d'entrée (création et modification, tous les écrans) : la ligne VIVANTE du bail (type « bail », non
 * annulée — au plus une) reçoit les honoraires HT du formulaire. Case vide : remplie ; valeur différente : remplacée SEULEMENT avec
 * `confirmer` (la fenêtre « ancienne → nouvelle » de l'écran) — sinon `RefusHonorairesSuivi` est levée et la transaction de l'appelant est
 * annulée (rien n'est écrit, ni le formulaire ni la ligne). Jamais un « Mandat de gestion seul » (sans honoraire de location, règle 430), jamais
 * un avenant (ses propres honoraires). Une ligne par changement au journal de la ligne. Un bail sans ligne : rien (la ligne se crée par le bloc
 * « Suivi commercial », qui reprend alors ces honoraires).
 */
export class RefusHonorairesSuivi extends Error {
  constructor(readonly ecarts: EcartHonoraire[]) { super(motifEcartsSuivi(ecarts)); }
}

interface Auteur { id: number | null; libelle: string }

export const ACTION_JOURNAL_HONORAIRES = 'location_suivi_honoraires_formulaire';

export async function synchroniserHonorairesSuivi(q: RequeteTx, bailId: number | null, f: HonorairesFormulaire, auteur: Auteur,
  o: { confirmer?: boolean; ecran?: string } = {}): Promise<{ ligneId: number | null; ecrits: EcartHonoraire[] }> {
  if (bailId === null || (f.proprietaireHt === null && f.locataireHt === null)) return { ligneId: null, ecrits: [] };
  const { rows } = await q<{ id: string; p: string; l: string }>(
    `SELECT id::text, hono_proprietaire_ht::text AS p, hono_locataire_ht::text AS l FROM gestion_location_activite
      WHERE bail_id = $1 AND type = 'bail' AND annule_le IS NULL ORDER BY id LIMIT 1 FOR UPDATE`, [bailId]);
  const ligne = rows[0];
  if (ligne === undefined) return { ligneId: null, ecrits: [] };
  const plan = planHonorairesLigne({ proprietaireHt: Number(ligne.p), locataireHt: Number(ligne.l) }, f);
  if (plan.differents.length > 0 && o.confirmer !== true) throw new RefusHonorairesSuivi(plan.differents);
  const ecrits = [...plan.remplir, ...plan.differents];
  if (ecrits.length === 0) return { ligneId: Number(ligne.id), ecrits };
  const id = Number(ligne.id);
  const valeur = (c: EcartHonoraire['colonne']): number | null => ecrits.find((e) => e.colonne === c)?.apres ?? null;
  await q(
    `UPDATE gestion_location_activite SET hono_proprietaire_ht = coalesce($2, hono_proprietaire_ht), hono_locataire_ht = coalesce($3, hono_locataire_ht),
            modifie_le = now(), modifie_par_libelle = $4 WHERE id = $1`,
    [id, valeur('hono_proprietaire_ht'), valeur('hono_locataire_ht'), auteur.libelle]);
  for (const e of ecrits) {
    const t = await colonnesTrace({ sujet: 'activite', champ: e.champ }, 8);
    const comment = `${o.ecran ?? 'Conditions d’entrée'} — repris du formulaire locataire${plan.remplir.includes(e) ? ' (case vide)' : ' (remplacement confirmé)'} — ${motEcart(e)}`;
    await q(
      `INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle${t.colonnes})
       VALUES ('location_activite', $1, $2, $3, $4, $5, $6, $7${t.marques})`,
      [id, ACTION_JOURNAL_HONORAIRES, `${e.champ} : ${e.avant}`, `${e.champ} : ${e.apres}`, comment, auteur.id, auteur.libelle, ...t.valeurs]);
  }
  return { ligneId: id, ecrits };
}

/** Les honoraires du DERNIER formulaire d'un bail (pour la ligne qui se crée ensuite) ; `null` : aucun formulaire. */
export async function honorairesDuBail(q: RequeteTx, bailId: number): Promise<{ totalProprietaireTtc: string | null; honorairesAgenceCentimes: number | null } | null> {
  const { rows } = await q<{ p: string | null; a: string | null }>(
    `SELECT hono_total_proprietaire::text AS p, honoraires_agence_centimes::text AS a FROM gestion_location_conditions_entree
      WHERE bail_id = $1 ORDER BY id DESC LIMIT 1`, [bailId]);
  const r = rows[0];
  return r === undefined ? null : { totalProprietaireTtc: r.p, honorairesAgenceCentimes: r.a === null ? null : Number(r.a) };
}

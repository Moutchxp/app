import { query, withTransaction, type RequeteTx } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';
import { colonneExisteMemo } from '../sondeLocation';
import { honorairesDuBail } from './honorairesSuiviRepo';
import { honorairesDuFormulaire } from './formulaireVersSuivi';
import {
  ACTION_ECARTEE, ACTION_RATTACHEE, euros, lignesCorrespondantes, moisEnClair, type BailRepere, type LigneCorrespondante, type LigneHistorique, type OptionsCorrespondance,
} from './ligneCorrespondante';

/**
 * ══ 🔴🔴 UNE LIGNE DU SUIVI QUI SEMBLE ÊTRE CELLE D'UN BAIL (Arno, 02/12/2026, 15h10) — LA BASE. ═════════════════════════════════════════════════════════════
 * La règle : `ligneCorrespondante.ts`. Ici : le repère du bail (bien, adresse, propriétaires, locataires, entrée, total HT de son formulaire), les lignes
 * importées sans bail des mois voisins, celles déjà ÉCARTÉES pour ce bail (le journal : « Ce n'est pas la même location »), et les deux gestes :
 *   · RATTACHER : pose UNIQUEMENT le lien (`bail_id`) — aucune ligne créée, aucun montant, aucune date, aucun autre champ modifié ; relu SOUS VERROU (la ligne
 *     doit toujours correspondre, être sans bail, et le bail sans ligne) ; journal ;
 *   · ÉCARTER : une ligne au journal, rien d'autre (la ligne et le bail restent tels quels).
 */
const SQL_ADRESSE = (a: string) => `nullif(concat_ws(' ', nullif(btrim(${a}.adresse), ''), nullif(btrim(${a}.code_postal), ''), nullif(btrim(${a}.commune), '')), '')`;

/** Le repère d'un bail (lecture). `null` : bail inconnu. */
export async function repereDuBail(q: RequeteTx, bailId: number): Promise<BailRepere | null> {
  const b = (await q<{ lot: string; entree: string | null; adresse: string | null; pid: string | null; pnom: string | null; pfam: string | null }>(
    `SELECT b.lot_id::text AS lot, b.entree::text AS entree, ${SQL_ADRESSE('l')} AS adresse, l.proprietaire_id::text AS pid, nullif(btrim(p.nom), '') AS pfam,
            coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(p.prenom), ''), p.nom)), ''), nullif(btrim(p.nom_complet), ''), '') AS pnom
       FROM gestion_bail b JOIN gestion_annuaire_lot l ON l.id = b.lot_id LEFT JOIN gestion_annuaire_proprietaire p ON p.id = l.proprietaire_id
      WHERE b.id = $1`, [bailId])).rows[0];
  if (b === undefined) return null;
  const proprietaires: { id: number; nom: string; nomFamille?: string }[] = b.pid === null ? [] : [{ id: Number(b.pid), nom: b.pnom ?? '', ...(b.pfam !== null ? { nomFamille: b.pfam } : {}) }];
  if (await colonneExisteMemo('gestion_annuaire_lot_proprietaire', 'proprietaire_id')) {
    const { rows } = await q<{ id: string; nom: string; fam: string | null }>(
      `SELECT p.id::text, nullif(btrim(p.nom), '') AS fam, coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(p.prenom), ''), p.nom)), ''), nullif(btrim(p.nom_complet), ''), '') AS nom
         FROM gestion_annuaire_lot_proprietaire lp JOIN gestion_annuaire_proprietaire p ON p.id = lp.proprietaire_id
        WHERE lp.lot_id = $1 AND lp.jusqu_a IS NULL`, [Number(b.lot)]);
    for (const r of rows) if (!proprietaires.some((x) => x.id === Number(r.id))) proprietaires.push({ id: Number(r.id), nom: r.nom, ...(r.fam !== null ? { nomFamille: r.fam } : {}) });
  }
  const locataires = (await q<{ id: string; nom: string }>(
    `SELECT DISTINCT lo.id::text, coalesce(nullif(btrim(concat_ws(' ', lo.prenom, lo.nom)), ''), lo.nom, '') AS nom
       FROM gestion_annuaire_occupation o JOIN gestion_annuaire_locataire lo ON lo.id = o.locataire_id WHERE o.bail_id = $1`, [bailId])).rows
    .map((r) => ({ id: Number(r.id), nom: r.nom }));
  // la sonde de `conditionsEntreeDisponible`, lue ici : `conditionsEntreeRepo` est « server-only », et le script 12 (CLI) lit ce module
  const f = (await colonneExisteMemo('gestion_location_conditions_entree', 'hono_total_proprietaire')) ? await honorairesDuBail(q, bailId) : null;
  const h = f === null ? null : honorairesDuFormulaire(f);
  const totalHt = h === null || (h.proprietaireHt === null && h.locataireHt === null) ? null : (h.proprietaireHt ?? 0) + (h.locataireHt ?? 0);
  return { bailId, lotId: Number(b.lot), adresse: b.adresse, entree: b.entree, totalHt, proprietaires, locataires };
}

/** Les lignes importées SANS bail, non annulées, de nature « Bail », datées à moins de deux mois de l'entrée (le filtre fin : la règle pure). */
async function lignesHistoriquesVoisines(q: RequeteTx, entree: string): Promise<LigneHistorique[]> {
  const { rows } = await q<{ id: string; lot: string | null; adresse: string | null; pid: string | null; lid: string | null; prop: string | null; loc: string | null; d: string; ht: string }>(
    `SELECT a.id::text, a.lot_id::text AS lot, ${SQL_ADRESSE('l')} AS adresse, a.proprietaire_id::text AS pid, a.locataire_id::text AS lid,
            a.libelle_proprietaire AS prop, a.libelle_locataire AS loc, a.date_signature::text AS d,
            (coalesce(a.hono_proprietaire_ht, 0) + coalesce(a.hono_locataire_ht, 0))::text AS ht
       FROM gestion_location_activite a LEFT JOIN gestion_annuaire_lot l ON l.id = a.lot_id
      WHERE a.source = 'import' AND a.bail_id IS NULL AND a.annule_le IS NULL AND a.type = 'bail'
        AND a.date_signature BETWEEN $1::date - 62 AND $1::date + 62
      ORDER BY a.date_signature, a.id`, [entree]);
  return rows.map((r) => ({ id: Number(r.id), lotId: r.lot === null ? null : Number(r.lot), adresse: r.adresse, proprietaireId: r.pid === null ? null : Number(r.pid),
    locataireId: r.lid === null ? null : Number(r.lid), libelleProprietaire: r.prop ?? '', libelleLocataire: r.loc ?? '', dateSignature: r.d, totalHt: Number(r.ht) }));
}

/** Les lignes écartées pour ce bail (« Ce n'est pas la même location ») : le journal. */
async function lignesEcartees(q: RequeteTx, bailId: number): Promise<Set<number>> {
  const { rows } = await q<{ id: string }>(`SELECT DISTINCT entite_id::text AS id FROM gestion_journal WHERE entite = 'location_activite' AND action = $1 AND valeur_apres = $2`,
    [ACTION_ECARTEE, `bail ${bailId}`]);
  return new Set(rows.map((r) => Number(r.id)));
}

/** Le bail a-t-il déjà sa ligne « Bail » vivante ? */
const aSaLigne = async (q: RequeteTx, bailId: number): Promise<boolean> =>
  (await q('SELECT 1 FROM gestion_location_activite WHERE bail_id = $1 AND type = $2 AND annule_le IS NULL LIMIT 1', [bailId, 'bail'])).rows.length > 0;

/** Les lignes du Suivi qui semblent correspondre à ce bail (aucune : le bail a sa ligne, ou rien ne correspond). LECTURE SEULE. */
export async function lignesCorrespondantesDuBail(bailId: number, q: RequeteTx = query, o: OptionsCorrespondance = {}): Promise<LigneCorrespondante[]> {
  if (await aSaLigne(q, bailId)) return [];
  const b = await repereDuBail(q, bailId);
  if (b === null || b.entree === null) return [];
  return lignesCorrespondantes(b, await lignesHistoriquesVoisines(q, b.entree), await lignesEcartees(q, bailId), o);
}

type Geste = { etat: 'ok'; data: { ligneId: number; bailId: number } } | { etat: 'refus'; motif: string };
const fr = (d: string): string => d.split('-').reverse().join('/');

/**
 * RATTACHER la ligne au bail : UNIQUEMENT `bail_id` (aucune ligne créée, aucun montant, aucune date). Relu sous verrou : la ligne correspond toujours (même
 * règle), elle est sans bail, et le bail n'a pas de ligne. Journal de la ligne (« sans bail » → « bail N »).
 */
export async function rattacherLigneCorrespondante(bailId: number, ligneId: number, auteur: Auteur, o: { origine?: string } = {}): Promise<Geste> {
  return withTransaction(async (q) => {
    const avant = (await q<{ bail_id: string | null; source: string; annule_le: string | null; d: string; ht: string }>(
      `SELECT bail_id::text, source, annule_le::text, date_signature::text AS d, (coalesce(hono_proprietaire_ht, 0) + coalesce(hono_locataire_ht, 0))::text AS ht
         FROM gestion_location_activite WHERE id = $1 FOR UPDATE`, [ligneId])).rows[0];
    if (avant === undefined) return { etat: 'refus', motif: 'Cette ligne du Suivi n’existe plus : rien n’a été rattaché.' } as const;
    if (avant.bail_id !== null) return { etat: 'refus', motif: `Cette ligne du Suivi est déjà rattachée à ${Number(avant.bail_id) === bailId ? 'ce bail' : `un autre bail (n° ${avant.bail_id})`} : rien n’a été rattaché.` } as const;
    if (avant.source !== 'import' || avant.annule_le !== null) return { etat: 'refus', motif: 'Cette ligne du Suivi n’est plus une ligne importée vivante : rien n’a été rattaché.' } as const;
    await q('SELECT id FROM gestion_bail WHERE id = $1 FOR UPDATE', [bailId]);
    if (await aSaLigne(q, bailId)) return { etat: 'refus', motif: 'Ce bail a déjà sa ligne de suivi : rien n’a été rattaché (rechargez la fiche).' } as const;
    const corr = await lignesCorrespondantesDuBail(bailId, q);
    if (!corr.some((l) => l.id === ligneId)) return { etat: 'refus', motif: 'Cette ligne ne correspond plus à ce bail (bien, propriétaire, locataire, mois ou total HT) : rien n’a été rattaché.' } as const;
    const r = await q(`UPDATE gestion_location_activite SET bail_id = $2 WHERE id = $1 AND bail_id IS NULL AND source = 'import' AND annule_le IS NULL`, [ligneId, bailId]);
    if ((r.rowCount ?? 0) !== 1) return { etat: 'refus', motif: 'Cette ligne du Suivi vient d’être modifiée : rien n’a été rattaché.' } as const;
    await q(`INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle)
             VALUES ('location_activite', $1, $2, 'sans bail', $3, $4, $5, $6)`,
      [ligneId, ACTION_RATTACHEE, `bail ${bailId}`, `${o.origine ?? 'Suivi commercial (fiche du locataire)'} — la ligne du Suivi n° ${ligneId} (${moisEnClair(avant.d)}, ${fr(avant.d)}, ${euros(Number(avant.ht))} HT) est rattachée au bail ${bailId} : seul le lien est posé, aucun montant ni aucune date modifiés, aucune ligne créée`,
        auteur.id, auteur.libelle]);
    return { etat: 'ok', data: { ligneId, bailId } } as const;
  });
}

/** ÉCARTER la ligne pour ce bail (« Ce n'est pas la même location ») : une ligne au journal, rien d'autre. */
export async function ecarterLigneCorrespondante(bailId: number, ligneId: number, auteur: Auteur, q0?: RequeteTx): Promise<Geste> {
  const ecrire = async (q: RequeteTx): Promise<Geste> => {
    const corr = await lignesCorrespondantesDuBail(bailId, q);
    const l = corr.find((x) => x.id === ligneId);
    if (l === undefined) return { etat: 'refus', motif: 'Cette ligne ne semble plus correspondre à ce bail (déjà écartée, rattachée ou modifiée) : rien n’a été enregistré.' };
    await q(`INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle)
             VALUES ('location_activite', $1, $2, NULL, $3, $4, $5, $6)`,
      [ligneId, ACTION_ECARTEE, `bail ${bailId}`, `« Ce n’est pas la même location » — la ligne du Suivi n° ${ligneId} (${l.mois}, ${l.proprietaire} / ${l.locataire}, ${euros(l.totalHt)} HT) est écartée pour le bail ${bailId} : elle reste telle quelle, une nouvelle ligne peut être créée`,
        auteur.id, auteur.libelle]);
    return { etat: 'ok', data: { ligneId, bailId } };
  };
  return q0 !== undefined ? ecrire(q0) : withTransaction(ecrire);
}

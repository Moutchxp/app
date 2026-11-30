import type { RequeteTx } from '../../db/client';
import { colonnesTrace } from '../../gestion/traceJournal';
import { eurosHonoraire, motEcart, motifEcartsSuivi, planHonorairesLigne, totalHonorairesHt, type EcartHonoraire, type HonorairesFormulaire } from './formulaireVersSuivi';
import { lignesImporteesCandidates } from './lignesImporteesRepo';
import { colonneExisteMemo } from '../sondeLocation';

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
export const ACTION_JOURNAL_LIGNE_CREEE = 'location_suivi_ligne_creee_formulaire';
export const COMMENTAIRE_LIGNE_A_QUALIFIER = 'Créée à l’enregistrement des conditions d’entrée — origine à qualifier';

/**
 * ══ 🔴🔴 Arno (30/11/2026, décision après 14h55) — UN BAIL SANS LIGNE DU SUIVI EN REÇOIT UNE « À QUALIFIER » ═══════════════════════════════
 * « on ne doit pas saisir deux fois la même information » : quand le formulaire locataire est enregistré et qu'aucune ligne du Suivi n'existe
 * pour ce bail, la ligne est créée ICI, dans la transaction de l'appelant : nature « Bail », datée de l'ENTRÉE du bail, honoraires HT du
 * formulaire, négociateur = `negociateur` (la personne connectée qui enregistre ; au rattrapage, l'auteur de l'enregistrement du bail), origine
 * VIDE (« À qualifier » dans le Suivi du mois). Elle compte au reporting comme toute ligne. Jamais :
 *   · si le bail a déjà une ligne vivante (« Bail » ou « Mandat de gestion seul ») ;
 *   · pour un locataire en place à la prise en gestion (son suivi est le « Mandat de gestion seul », sans honoraire de location — règle 430) ;
 *   · sans date d'entrée du bail ;
 *   · quand une ligne IMPORTÉE sans bail décrit peut-être déjà cette location (règle du 10/11/2026 « jamais de seconde ligne en silence » : la
 *     question se pose au bloc « Suivi commercial »).
 * Rend la ligne créée, ou le motif pour lequel elle ne l'est pas. Journal de la ligne.
 */
export async function creerLigneAQualifier(q: RequeteTx, bailId: number, f: HonorairesFormulaire, negociateur: Auteur, auteur: Auteur,
  o: { ecran?: string } = {}): Promise<{ ligneId: number | null; motif: string | null }> {
  const avecEnPlace = await colonneExisteMemo('gestion_bail', 'en_place_prise_gestion');
  const { rows: bs } = await q<{ entree: string | null; lot_id: string; en_place: boolean | null; proprietaire_id: string | null; proprio: string | null }>(
    `SELECT b.entree::text AS entree, b.lot_id::text AS lot_id, ${avecEnPlace ? 'b.en_place_prise_gestion' : 'false'} AS en_place, l.proprietaire_id::text AS proprietaire_id,
            p.nom_complet AS proprio
       FROM gestion_bail b JOIN gestion_annuaire_lot l ON l.id = b.lot_id LEFT JOIN gestion_annuaire_proprietaire p ON p.id = l.proprietaire_id
      WHERE b.id = $1`, [bailId]);
  const b = bs[0];
  if (b === undefined) return { ligneId: null, motif: 'bail inconnu' };
  if (b.en_place === true) return { ligneId: null, motif: 'locataire en place à la prise en gestion (mandat de gestion seul)' };
  const deja = await q('SELECT 1 FROM gestion_location_activite WHERE bail_id = $1 AND type IN ($2, $3) AND annule_le IS NULL LIMIT 1', [bailId, 'bail', 'gestion_seule']);
  if (deja.rows.length > 0) return { ligneId: null, motif: 'le bail a déjà sa ligne' };
  if (b.entree === null) return { ligneId: null, motif: 'date d’entrée du bail inconnue' };
  const importees = await lignesImporteesCandidates(q, { bailId, lotId: Number(b.lot_id), type: 'bail', dateRepere: b.entree });
  if (importees.length > 0) return { ligneId: null, motif: `une ligne importée décrit peut-être déjà cette location (n° ${importees.map((l) => l.id).join(', ')}) : à relier au bloc « Suivi commercial »` };
  const { rows: locs } = await q<{ id: string; libelle: string }>(
    `SELECT lo.id::text, coalesce(nullif(btrim(concat_ws(' ', lo.prenom, lo.nom)), ''), lo.nom, '') AS libelle
       FROM gestion_annuaire_occupation o JOIN gestion_annuaire_locataire lo ON lo.id = o.locataire_id WHERE o.bail_id = $1 ORDER BY lo.id`, [bailId]);
  // Le négociateur : son compte s'il existe (son nom tel que le Suivi l'affiche), sinon son seul libellé.
  const compte = negociateur.id === null ? null : (await q<{ libelle: string }>(
    `SELECT coalesce(nullif(btrim(concat_ws(' ', prenom, nom)), ''), identifiant, '') AS libelle FROM admin_utilisateur WHERE id = $1`, [negociateur.id])).rows[0] ?? null;
  const { rows } = await q<{ id: string }>(
    `INSERT INTO gestion_location_activite (type, date_signature, bail_id, lot_id, proprietaire_id, locataire_id, libelle_proprietaire, libelle_locataire,
       hono_proprietaire_ht, hono_locataire_ht, negociateur_id, negociateur_libelle, source, cree_par_libelle, commentaire)
     VALUES ('bail', $1::date, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'saisie', $12, $13) RETURNING id`,
    [b.entree, bailId, Number(b.lot_id), b.proprietaire_id === null ? null : Number(b.proprietaire_id), locs[0] ? Number(locs[0].id) : null, b.proprio ?? '',
      locs.map((r) => r.libelle).join(', '), f.proprietaireHt ?? 0, f.locataireHt ?? 0, compte === null ? null : negociateur.id,
      compte?.libelle ?? negociateur.libelle, auteur.libelle, COMMENTAIRE_LIGNE_A_QUALIFIER]);
  const id = Number(rows[0].id);
  const t = await colonnesTrace({ sujet: 'activite', champ: 'Ligne du Suivi' }, 7);
  const resume = `ligne « À qualifier » créée — bail ${bailId}, datée du ${b.entree.split('-').reverse().join('/')}, honoraires HT ${eurosHonoraire(f.proprietaireHt ?? 0)} + ${eurosHonoraire(f.locataireHt ?? 0)} = ${eurosHonoraire(totalHonorairesHt(f.proprietaireHt ?? 0, f.locataireHt ?? 0))}, négociateur ${compte?.libelle ?? negociateur.libelle}`;
  await q(
    `INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle${t.colonnes})
     VALUES ('location_activite', $1, $2, NULL, $3, $4, $5, $6${t.marques})`,
    [id, ACTION_JOURNAL_LIGNE_CREEE, resume, `${o.ecran ?? 'Conditions d’entrée'} — ${resume}`, auteur.id, auteur.libelle, ...t.valeurs]);
  return { ligneId: id, motif: null };
}

export async function synchroniserHonorairesSuivi(q: RequeteTx, bailId: number | null, f: HonorairesFormulaire, auteur: Auteur,
  o: { confirmer?: boolean; ecran?: string;
    /** 🔴 Arno (30/11/2026) — aucune ligne : la créer « À qualifier » (négociateur = `auteur`). Faux : « Nouveau locataire », qui crée la sienne juste après. */
    creerSiAbsente?: boolean } = {}): Promise<{ ligneId: number | null; ecrits: EcartHonoraire[]; creee?: { ligneId: number | null; motif: string | null } }> {
  if (bailId === null) return { ligneId: null, ecrits: [] };
  if (o.creerSiAbsente === true) {
    const existe = await q('SELECT 1 FROM gestion_location_activite WHERE bail_id = $1 AND type IN ($2, $3) AND annule_le IS NULL LIMIT 1', [bailId, 'bail', 'gestion_seule']);
    if (existe.rows.length === 0) {
      const creee = await creerLigneAQualifier(q, bailId, f, auteur, auteur, { ecran: o.ecran });
      return { ligneId: creee.ligneId, ecrits: [], creee };
    }
  }
  if (f.proprietaireHt === null && f.locataireHt === null) return { ligneId: null, ecrits: [] };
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

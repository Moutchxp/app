import type { RequeteTx } from '../db/client';
import type { Auteur } from '../gestion/gestes';
import { lireReglages } from '../gestion/honorairesGestionRepo';
import type { BaseHonoraires } from '../gestion/honorairesGestion';
import { colonnesTrace, traceCourante } from '../gestion/traceJournal';
import { honorairesGestionDisponible } from '../gestion/schema';
import { bailDisponible, sqlConditionsDe } from './bailRepo';
import { choisirTauxPropose, motTauxGestion } from './tauxGestionBien';
import { sqlTauxPropreDuBien, tauxBienDisponible } from './tauxGestionBienSchema';

export { tauxBienDisponible } from './tauxGestionBienSchema';

/**
 * ══ 🔴🔴 LE TAUX DE GESTION PROPOSÉ POUR UN BIEN (Arno, 13/12/2026). IMPUR (lecture seule). ═══════════════════════════════════════════
 *
 * La règle UNIQUE du taux qu'on propose quand un bail n'a pas encore ses conditions : le taux du bien (`gestion_lot_taux_gestion`, migration
 * 555 — fixé sur sa fiche quand il n'a pas de locataire) s'il est plus récent que la location précédente du lot, puis la location précédente,
 * WIPPIMMO, le réglage de l'agence (`choisirTauxPropose`). Lue par l'entrée du locataire (`loyerEntreeRepo`), le taux du bien du Suivi
 * (`suiviRepo.tauxGestionDuBien`) et la ligne « Taux de gestion » de la fiche ; la carte « Loyer de départ et taux de gestion » applique la
 * même règle dans sa lecture groupée (`honorairesGestionRepo.locationsAffichees`, même fragment `sqlTauxPropreDuBien`, même choix
 * `choisirTauxPropose`). Module léger : il ne lit rien d'autre.
 */

const num = (v: string | null | undefined): number | null => (v === null || v === undefined || v === '' ? null : Number(v));

/**
 * LE TAUX PROPOSÉ pour le lot. `saufOccupationId` : l'occupation dont on cherche le taux — la location précédente est alors celle d'un AUTRE
 * bail du lot (la règle de l'entrée du locataire) ; `null` : la location la plus récente du lot, quelle qu'elle soit.
 */
export async function propositionDuBien(q: RequeteTx, lotId: number, saufOccupationId: number | null):
  Promise<{ tauxHt: number; base: BaseHonoraires; origine: 'bien' | 'precedente' | 'wippimmo' | 'reglage' }> {
  const reglages = await lireReglages(q);
  const avecBail = await bailDisponible();
  const avec555 = await tauxBienDisponible();
  const sauf = saufOccupationId === null ? ''
    : ` AND o2.id <> $2${avecBail ? ' AND o2.bail_id IS DISTINCT FROM (SELECT bail_id FROM gestion_annuaire_occupation WHERE id = $2)' : ''}`;
  const { rows } = await q<{ precedent: string | null; precedent_le: string | null; wippimmo: string | null; bien_taux: string | null; bien_base: string | null;
    bien_plus_recent: boolean | null }>(
    `SELECT pr.taux::text AS precedent, pr.saisi_le::text AS precedent_le, (SELECT taux_honos_wippimmo::text FROM gestion_annuaire_lot WHERE id = $1) AS wippimmo,
            b.bien_taux, b.bien_base, (b.bien_le IS NOT NULL AND (pr.saisi_le IS NULL OR b.bien_le >= pr.saisi_le)) AS bien_plus_recent
       FROM (SELECT ${sqlTauxPropreDuBien('$1', avec555)}) b
       LEFT JOIN LATERAL (
         SELECT y.taux_gestion_ht AS taux, y.saisi_le FROM gestion_annuaire_occupation o2
           JOIN LATERAL (SELECT z.taux_gestion_ht, z.saisi_le FROM gestion_location_conditions z WHERE ${sqlConditionsDe('z', 'o2', avecBail)} ORDER BY z.id DESC LIMIT 1) y ON true
          WHERE o2.lot_id = $1${sauf}
          ORDER BY o2.entree DESC NULLS LAST, o2.id DESC LIMIT 1) pr ON true`,
    saufOccupationId === null ? [lotId] : [lotId, saufOccupationId]);
  const r = rows[0];
  const bienTaux = num(r?.bien_taux);
  return choisirTauxPropose({
    bien: bienTaux === null ? null : { tauxHt: bienTaux, base: r?.bien_base === 'hc' ? 'hc' : 'cc' },
    bienPlusRecent: r?.bien_plus_recent === true,
    precedente: num(r?.precedent), wippimmo: num(r?.wippimmo),
    reglage: { tauxHt: reglages.tauxDefautHt, base: reglages.baseDefaut },
  });
}

/**
 * LA LIGNE DE L'HISTORIQUE DU BIEN : « Mandat — Taux de gestion : avant → après », qui et quand (horodatage de la base). Le format EXACT de
 * `encartBienRepo.journaliser` (le groupe « Mandat », un seul champ ; la trace de l'écran quand il y en a une), écrit ici avec la requête de
 * l'appelant pour pouvoir l'être DANS la transaction de la création du bien. `motif` : ajouté au commentaire quand il est donné.
 */
export async function journaliserTauxDuBien(q: RequeteTx, lotId: number, avant: string, apres: string, auteur: Auteur, motif?: string): Promise<void> {
  const champ = 'Taux de gestion';
  const parChamp = traceCourante() !== null;
  const t = await colonnesTrace({ sujet: 'lot', champ: parChamp ? champ : null }, 7);
  await q(
    `INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle${t.colonnes})
     VALUES ('annuaire_lot', $1, 'location_encart_modifie', $2, $3, $4, $5, $6${t.marques})`,
    [lotId, parChamp ? avant : `${champ} : ${avant}`, parChamp ? apres : `${champ} : ${apres}`,
      `Mandat — ${champ} : ${avant} → ${apres}${motif ? ` — motif : ${motif}` : ''}`, auteur.id, auteur.libelle, ...t.valeurs]);
}

/**
 * À LA CRÉATION d'un bien en gestion (« Nouveau bien »), DANS sa transaction : le taux choisi (pré-rempli au réglage de l'agence) sur la ligne
 * du bien — il n'a pas encore de bail —, et sa ligne d'Historique. Sans la 555 : rien (le bail suivant prendra la proposition de toujours).
 * Rend vrai si le taux a été écrit.
 */
export async function ecrireTauxALaCreation(q: RequeteTx, lotId: number, saisie: { tauxHt: number; base: BaseHonoraires }, auteur: Auteur): Promise<boolean> {
  if (!(await tauxBienDisponible())) return false;
  await q(
    `INSERT INTO gestion_lot_taux_gestion (lot_id, taux_gestion_ht, base, motif, saisi_par, saisi_par_libelle) VALUES ($1, $2, $3, $4, $5, $6)`,
    [lotId, saisie.tauxHt, saisie.base, 'à la création du bien (« Nouveau bien »)', auteur.id, auteur.libelle]);
  await journaliserTauxDuBien(q, lotId, '—', motTauxGestion(saisie), auteur);
  return true;
}

/**
 * LE TAUX PRÉ-REMPLI de « Nouveau bien » : le réglage de l'agence (`gestion_honoraires_reglage` — 4,5 % HT, charges comprises, aujourd'hui).
 * `disponible` : la migration 555 (le taux d'un bien sans locataire) ; sans elle, le champ n'est pas proposé.
 */
export async function tauxGestionParDefaut(): Promise<{ disponible: boolean; tauxHt: number; base: BaseHonoraires }> {
  if (!(await honorairesGestionDisponible()) || !(await tauxBienDisponible())) return { disponible: false, tauxHt: 0, base: 'cc' };
  const r = await lireReglages();
  return { disponible: true, tauxHt: r.tauxDefautHt, base: r.baseDefaut };
}

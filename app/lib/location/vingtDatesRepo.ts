import { query, withTransaction } from '../db/client';
import type { Auteur } from '../gestion/gestes';
import { SQL_AUJOURDHUI_PARIS } from '../temps/paris';
import { enregistrerArrete } from './arreteComptesRepo';
import { entreesAg, nomAuteurAg, pvAgDisponible } from './agCoproprieteRepo';
import { CHAMPS_DATE_VINGT, datesAgoDuCadre, jourMoisFr, LIBELLE_CHAMP_DATE, lireJourMois, modeEcritureAgo, verifierDateAgo, type ChampDateVingt } from './vingtDates';
import { colonneExisteMemo } from './sondeLocation';
import { immeubleDeLAg } from './immeubleAg';
import { familleDeCategorie } from './bienComplet';
import { sqlBienDuPortefeuille } from './portefeuilleRepo';

/**
 * 🔴 (Arno, 16/12/2026, 15h48, point 4) « modifier une date ici la modifiera aussi pour l'ensemble des biens de la copropriété gérés » : pour la fenêtre,
 * le nombre de BIENS du portefeuille (en gestion ou en location seule, présents, non sortis — `sqlBienDuPortefeuille`) de chaque copropriété, rattachés
 * par la règle de l'AG (`immeubleDeLAg` → la clé de la copropriété ou d'une de ses adresses en cours ; une adresse secondaire l'emporte, comme
 * `coproprieteDeCle`). Une annexe RATTACHÉE (non détachée) ne compte pas à part : elle est dans son bien. LECTURE SEULE.
 */
export async function biensGeresDesCoproprietes(ids: readonly number[]): Promise<Map<number, number>> {
  const m = new Map<number, number>();
  if (ids.length === 0) return m;
  const { rows: cles } = await query<{ copro: string; cle: string; rang: number }>(
    `SELECT id::text AS copro, cle_immeuble AS cle, 0 AS rang FROM gestion_copropriete WHERE id = ANY($1::bigint[])
     UNION ALL SELECT copropriete_id::text, cle_immeuble, 1 FROM gestion_copropriete_adresse WHERE copropriete_id = ANY($1::bigint[]) AND retire_le IS NULL
     ORDER BY 3`, [[...ids]]);
  const coproDeCle = new Map<string, number>();
  for (const c of cles) if ((c.cle ?? '') !== '') coproDeCle.set(c.cle, Number(c.copro));
  const avecLien = await colonneExisteMemo('gestion_lot_annexe', 'annexe_id');
  const avecDetache = avecLien && await colonneExisteMemo('gestion_annuaire_lot', 'annexe_detachee_le');
  const rangee = avecLien ? `EXISTS (SELECT 1 FROM gestion_lot_annexe ax WHERE ax.annexe_id = lo.id)${avecDetache ? ' AND lo.annexe_detachee_le IS NULL' : ''}` : 'false';
  const { rows: lots } = await query<{ immeuble: string | null; adresse: string | null; categorie: string | null; rangee: boolean }>(
    `SELECT lo.immeuble, lo.adresse, lo.categorie, (${rangee}) AS rangee FROM gestion_annuaire_lot lo WHERE ${await sqlBienDuPortefeuille('lo')}`);
  for (const l of lots) {
    if (l.rangee) continue;
    const i = immeubleDeLAg({ immeuble: l.immeuble, adresse: l.adresse, parking: familleDeCategorie(l.categorie ?? '') === 'parking' || l.categorie === 'box' });
    const copro = i === null ? undefined : coproDeCle.get(i.cle);
    if (copro !== undefined) m.set(copro, (m.get(copro) ?? 0) + 1);
  }
  return m;
}

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 15h48) ENREGISTRER UNE DES TROIS DATES DEPUIS LE CADRE D'UNE LIGNE DU 20 % — SUR LA COPROPRIÉTÉ, JAMAIS SUR LA LIGNE ═══════
 * « l'ensemble des informations saisies viennent directement enrichir la base de données de la fiche copropriété liée au locataire et donc au bien. »
 *   · la DATE DE CLÔTURE : l'écriture de la fiche Copropriété (`enregistrerArrete`, 512) — la même : verrou, refus d'une saisie identique, confirmation
 *     avant de remplacer une date, une ligne au journal avec l'ancienne valeur ;
 *   · la DERNIÈRE et la PROCHAINE AGO : une AGO OFFICIELLE de l'historique de la copropriété (`gestion_copropriete_ag`, en ajout seul, origine « fiche
 *     copropriété ») — ajoutée, ou CORRIGÉE (une ligne par ligne remplacée, qui la désigne ; la remplacée reste en base) selon `modeEcritureAgo` ; une
 *     ligne au journal de la copropriété (avant / après, l'auteur, « depuis le suivi des 20 % »).
 * Une date DÉJÀ enregistrée ne se remplace jamais sans `confirme` (rien n'est écrit : `a_confirmer`). Ordre : LIRE (verrou) → REFUSER → ÉCRIRE.
 */

export type IssueDateVingt =
  | { etat: 'ok'; data: { champ: ChampDateVingt; valeur: string; mode: 'ajout' | 'correction' | 'cloture' } }
  | { etat: 'refus'; motif: string }
  | { etat: 'a_confirmer'; motif: string };

const fr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const MOTIF_COPRO_ABSENTE = 'Cette copropriété n’existe plus : rechargez la page.';
/** dans une phrase (« la prochaine AGO de … ») : le sigle reste en capitales */
const DANS_LA_PHRASE: Record<'derniere' | 'prochaine', string> = { derniere: 'dernière AGO', prochaine: 'prochaine AGO' };

export async function enregistrerDateVingt(d: Record<string, unknown>, auteur: Auteur): Promise<IssueDateVingt> {
  const coproprieteId = typeof d.coproprieteId === 'number' ? d.coproprieteId : Number.NaN;
  if (!Number.isSafeInteger(coproprieteId) || coproprieteId <= 0) return { etat: 'refus', motif: 'Créez d’abord la copropriété : la date s’enregistre sur elle.' };
  const champ = d.champ as ChampDateVingt;
  if (!CHAMPS_DATE_VINGT.includes(champ)) return { etat: 'refus', motif: 'Demande illisible : quelle date enregistrer ?' };
  const confirme = d.confirme === true;

  if (champ === 'cloture') {
    const jm = lireJourMois(d.valeur);
    if (jm === null) return { etat: 'refus', motif: 'Date de clôture illisible : le jour et le mois, par exemple 31/12.' };
    const r = await enregistrerArrete({ coproprieteId, jour: jm.jour, mois: jm.mois, confirmeModification: confirme }, auteur);
    if (r.etat === 'ok') return { etat: 'ok', data: { champ, valeur: jourMoisFr(r.data.arrete), mode: 'cloture' } };
    if (r.etat === 'a_confirmer' || r.etat === 'refus') return { etat: r.etat, motif: r.motif };
    if (r.etat === 'sans_schema') return { etat: 'refus', motif: 'La date de clôture attend la mise à jour de la base (migration 512) : rien n’est enregistré.' };
    return { etat: 'refus', motif: MOTIF_COPRO_ABSENTE };
  }

  if (!(await pvAgDisponible())) return { etat: 'refus', motif: 'La saisie des AGO attend la mise à jour de la base (migration 481) : rien n’est enregistré.' };
  const { rows: j } = await query<{ j: string }>(`SELECT ${SQL_AUJOURDHUI_PARIS}::text AS j`);
  const aujourdhui = j[0].j;
  const v = verifierDateAgo(champ, d.valeur, aujourdhui);
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  const qui = await nomAuteurAg(auteur);
  return withTransaction(async (q) => {
    // le verrou de la copropriété : deux saisies simultanées de la même date ne se croisent pas
    const { rows: c } = await q<{ libelle: string }>('SELECT libelle FROM gestion_copropriete WHERE id = $1 FOR UPDATE', [coproprieteId]);
    if (c[0] === undefined) return { etat: 'refus' as const, motif: MOTIF_COPRO_ABSENTE };
    const entrees = await entreesAg({ coproprieteId, cle: null, lotId: null }, q);
    const officielles = entrees.filter((e) => e.statut === 'officielle' && e.date !== null && (e.nature ?? 'ago') === 'ago');
    // 🔴 (Arno, 16/12/2026, réponse 4) la date que le cadre AFFICHE (la règle de la fiche copropriété) : c'est elle qu'on remplace, et que la fenêtre cite
    const dp = datesAgoDuCadre(entrees, aujourdhui);
    const actuelle = champ === 'derniere' ? dp.derniere : dp.prochaine;
    const mode = modeEcritureAgo(champ, v.date, actuelle);
    const libelle = LIBELLE_CHAMP_DATE[champ];
    if (mode === 'identique') return { etat: 'refus' as const, motif: `Aucun changement : la ${DANS_LA_PHRASE[champ]} du ${fr(v.date)} est déjà enregistrée.` };
    // 🔴 une date DÉJÀ enregistrée n'est jamais remplacée sans la confirmation de l'écran : rien n'est écrit
    if (actuelle !== null && !confirme) {
      return { etat: 'a_confirmer' as const, motif: `La ${DANS_LA_PHRASE[champ]} de « ${c[0].libelle} » est déjà enregistrée (${fr(actuelle)}) : confirmez pour la remplacer par le ${fr(v.date)}.` };
    }
    // une CORRECTION remplace TOUTES les lignes officielles qui portent la date remplacée (une même AGO peut avoir été saisie depuis plusieurs sorties) ;
    // 🔴 (réponse 4) la dernière affichée peut être une AGO tenue non officielle (la règle de la fiche copropriété la lit) : c'est alors ELLE qu'on corrige
    const memeDate = (e: { date: string | null; nature?: string }): boolean => e.date === actuelle && (e.nature ?? 'ago') === 'ago';
    const aCorriger = mode !== 'correction' ? [] : (officielles.some(memeDate) ? officielles : entrees).filter(memeDate).map((e) => e.id);
    const corrigees: (number | null)[] = aCorriger.length > 0 ? aCorriger : [null];
    const ecrit: 'ajout' | 'correction' = aCorriger.length > 0 ? 'correction' : 'ajout';
    const type = v.date <= aujourdhui ? 'derniere' : 'prochaine';
    for (const corrige of corrigees) {
      await q(`INSERT INTO gestion_copropriete_ag (copropriete_id, type_ag, statut, date_ag, origine, saisie_par, saisie_par_libelle, nature_ag, corrige_id)
               VALUES ($1, $2, 'officielle', $3::date, 'fiche_copropriete', $4, $5, 'ago', $6)`, [coproprieteId, type, v.date, auteur.id, qui, corrige]);
    }
    await q(`INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle)
             VALUES ('copropriete', $1, $2, $3, $4, $5, $6, $7)`,
      [coproprieteId, `copropriete_ago_${champ}`, actuelle === null ? null : fr(actuelle), fr(v.date),
        `${libelle} de « ${c[0].libelle} » : ${actuelle === null ? 'non renseignée' : fr(actuelle)} → ${fr(v.date)} — depuis le suivi des 20 % (${ecrit === 'ajout' ? 'AGO ajoutée à l’historique' : 'AGO corrigée, l’ancienne reste dans l’historique'})`,
        auteur.id, auteur.libelle]);
    return { etat: 'ok' as const, data: { champ, valeur: v.date, mode: ecrit } };
  });
}

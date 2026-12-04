/* Sans `import 'server-only'`, EXPRÈS : « Justificatif reçu » (suiviAnnuelRepo.ts, atteint par des scripts) l'appelle ; aucun de ses imports ne le porte. */
import { query, withTransaction, type RequeteTx } from '../db/client';
import type { Auteur } from '../gestion/gestes';
import { colonneExisteMemo } from './sondeLocation';
import {
  REGLAGE_ANNEE_TF_DEFAUT, jourParis, lireAnneeTf, lireMontantTf, montantTfFr, verifierSaisieTf, type LigneTf, type ReglageAnneeTf,
} from './taxeFonciere';

/**
 * ══ 🔴🔴 Arno (04/12/2026, migration 552) — L'HISTORIQUE DE LA TAXE FONCIÈRE D'UN BIEN : UNE TABLE, DEUX ENTRÉES ══════════════════════════════════════
 * La fiche du bien (montant de la dernière taxe connue, « + Ajouter une année », correction d'une ligne) et « Justificatif reçu » du suivi Taxe foncière
 * écrivent ICI, par `enregistrerAnneeTfTx`. Une même année n'existe qu'une fois par bien (lignes vivantes) : écrire une année qui existe déjà demande une
 * confirmation, puis met à jour SA ligne. Une ligne corrigée vers une année déjà saisie n'est jamais effacée : marquée « remplacée ». Chaque saisie et
 * chaque correction : une ligne au journal du bien (qui, quand, avant → après). Sans la 552 : rien n'est lu ni écrit (le montant n'est pas proposé).
 */

export const taxeFonciereDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_location_taxe_fonciere', 'montant');
export const MOTIF_SANS_552 = 'Mise à jour de la base à appliquer (migration 552) : le montant de la taxe foncière ne s’enregistre pas encore.';
export const ACTION_JOURNAL_TF = 'location_taxe_fonciere_montant';

interface LigneBrute { id: string; annee: number; montant: string; saisi_le: string; saisi_par: string; modifie_le: string | null; modifie_par: string | null; origine: 'fiche' | 'suivi' }
const versLigne = (r: LigneBrute): LigneTf => ({ id: Number(r.id), annee: Number(r.annee), montant: Number(r.montant), saisiLe: r.saisi_le, saisiPar: r.saisi_par,
  modifieLe: r.modifie_le, modifiePar: r.modifie_par, origine: r.origine });
const COLONNES = `id::text, annee, montant::text, to_char(saisi_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY') AS saisi_le, saisi_par_libelle AS saisi_par,
  to_char(modifie_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY') AS modifie_le, modifie_par_libelle AS modifie_par, origine`;

/** L'HISTORIQUE d'un bien : ses lignes vivantes, de la plus récente à la plus ancienne. LECTURE SEULE. */
export async function historiqueTaxeFonciere(lotId: number, q: RequeteTx = query): Promise<LigneTf[]> {
  if (!(await taxeFonciereDisponible())) return [];
  const { rows } = await q<LigneBrute>(
    `SELECT ${COLONNES} FROM gestion_location_taxe_fonciere WHERE lot_id = $1 AND remplacee_le IS NULL ORDER BY annee DESC, id DESC`, [lotId]);
  return rows.map(versLigne);
}

/** Les trois dates réglables (Paramètres › Suivis › Taxe foncière) ; sans la 552 : les valeurs par défaut. LECTURE SEULE. */
export async function reglageAnneeTf(): Promise<ReglageAnneeTf> {
  if (!(await colonneExisteMemo('gestion_suivi_reglage', 'tf_bascule_mois_jour'))) return { ...REGLAGE_ANNEE_TF_DEFAUT };
  const { rows } = await query<{ b: string | null; d: string | null; f: string | null }>(
    `SELECT tf_bascule_mois_jour AS b, tf_transition_debut AS d, tf_transition_fin AS f FROM gestion_suivi_reglage WHERE suivi = 'taxe_fonciere'`);
  const r = rows[0];
  return { bascule: r?.b ?? REGLAGE_ANNEE_TF_DEFAUT.bascule, debut: r?.d ?? REGLAGE_ANNEE_TF_DEFAUT.debut, fin: r?.f ?? REGLAGE_ANNEE_TF_DEFAUT.fin };
}

export type IssueTf =
  | { etat: 'ok'; ligne: LigneTf; changement: 'creee' | 'mise_a_jour' | 'corrigee' | 'inchangee' }
  /** L'année existe déjà (sur une autre ligne) : rien n'est écrit ; relancer avec `confirmer`. */
  | { etat: 'a_confirmer'; annee: number; montantActuel: number; motif: string }
  | { etat: 'refus'; motif: string; champ?: 'montant' | 'annee' };

const libelleTf = (annee: number, montant: number): string => `${annee} : ${montantTfFr(montant)}`;
const MOT_ORIGINE = { fiche: 'fiche du bien', suivi: 'suivi Taxe foncière (justificatif reçu)' } as const;

async function journaliser(q: RequeteTx, lotId: number, avant: string | null, apres: string, commentaire: string, auteur: Auteur): Promise<void> {
  await q(`INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle, champ)
           VALUES ('annuaire_lot', $1, $2, $3, $4, $5, $6, $7, 'taxe_fonciere')`,
    [lotId, ACTION_JOURNAL_TF, avant, apres, commentaire, auteur.id, auteur.libelle.trim() || 'inconnu']);
}

/**
 * ENREGISTRE une année de taxe foncière, DANS la transaction `q` :
 *   · sans `ligneId` (saisie : fiche, « + Ajouter une année », justificatif) — l'année n'existe pas : créée ; elle existe avec le même montant : rien ;
 *     elle existe avec un autre montant : `a_confirmer` sans `confirmer`, puis mise à jour de SA ligne ;
 *   · avec `ligneId` (correction d'une ligne : montant et/ou année) — vers une année déjà saisie sur une autre ligne : `a_confirmer` sans `confirmer`,
 *     puis l'autre ligne reçoit le montant et la ligne corrigée est marquée « remplacée » (jamais effacée).
 * Le montant est obligatoire ici (un montant vide n'appelle pas cette fonction : rien à écrire).
 */
export async function enregistrerAnneeTfTx(q: RequeteTx, o: { lotId: number; ligneId?: number | null; annee: unknown; montant: unknown; confirmer?: boolean; origine: 'fiche' | 'suivi' },
  auteur: Auteur, aujourdhui: string = jourParis()): Promise<IssueTf> {
  const s = verifierSaisieTf({ montant: o.montant, annee: o.annee }, aujourdhui);
  if (!s.ok) return { etat: 'refus', motif: s.motif, champ: s.champ };
  if (s.montant === null) return { etat: 'refus', motif: 'Taxe foncière : saisissez le montant de l’avis.', champ: 'montant' };
  const { annee, montant } = s;
  const lot = await q<{ id: string }>('SELECT id::text FROM gestion_annuaire_lot WHERE id = $1 FOR UPDATE', [o.lotId]);
  if (lot.rows.length === 0) return { etat: 'refus', motif: 'Ce bien est introuvable : rien n’est enregistré.' };
  const lignes = (await q<LigneBrute>(`SELECT ${COLONNES} FROM gestion_location_taxe_fonciere WHERE lot_id = $1 AND remplacee_le IS NULL`, [o.lotId])).rows.map(versLigne);
  const corrigee = o.ligneId === undefined || o.ligneId === null ? null : lignes.find((l) => l.id === Number(o.ligneId)) ?? null;
  if (o.ligneId !== undefined && o.ligneId !== null && corrigee === null) return { etat: 'refus', motif: 'Cette ligne de l’historique n’existe plus : rechargez la fiche.' };
  const existante = lignes.find((l) => l.annee === annee && l.id !== corrigee?.id) ?? null;
  const par = auteur.libelle.trim() || 'inconnu';
  const ou = MOT_ORIGINE[o.origine];
  if (existante !== null && existante.montant !== montant && o.confirmer !== true) {
    return { etat: 'a_confirmer', annee, montantActuel: existante.montant,
      motif: `L’année ${annee} existe déjà dans l’historique (${montantTfFr(existante.montant)}) : confirmez pour la mettre à jour avec ${montantTfFr(montant)}.` };
  }
  if (existante !== null) {
    // l'année existe : SA ligne est mise à jour (même montant : rien) ; une ligne corrigée vers elle est marquée « remplacée »
    if (existante.montant !== montant) {
      await q(`UPDATE gestion_location_taxe_fonciere SET montant = $2, modifie_le = now(), modifie_par_libelle = $3 WHERE id = $1`, [existante.id, montant, par]);
      await journaliser(q, o.lotId, libelleTf(annee, existante.montant), libelleTf(annee, montant),
        `Taxe foncière ${annee} mise à jour : ${montantTfFr(existante.montant)} → ${montantTfFr(montant)} (${ou})`, auteur);
    }
    if (corrigee !== null) {
      await q(`UPDATE gestion_location_taxe_fonciere SET remplacee_le = now(), remplacee_par = $2, modifie_par_libelle = $3 WHERE id = $1`, [corrigee.id, existante.id, par]);
      await journaliser(q, o.lotId, libelleTf(corrigee.annee, corrigee.montant), libelleTf(annee, montant),
        `Taxe foncière : la ligne ${corrigee.annee} corrigée vers l’année ${annee}, qui existait déjà — fusionnée dans la ligne ${annee} (${ou})`, auteur);
    }
    const l = (await q<LigneBrute>(`SELECT ${COLONNES} FROM gestion_location_taxe_fonciere WHERE id = $1`, [existante.id])).rows.map(versLigne)[0];
    return { etat: 'ok', ligne: l, changement: existante.montant === montant && corrigee === null ? 'inchangee' : corrigee !== null ? 'corrigee' : 'mise_a_jour' };
  }
  if (corrigee !== null) {
    if (corrigee.annee === annee && corrigee.montant === montant) return { etat: 'ok', ligne: corrigee, changement: 'inchangee' };
    await q(`UPDATE gestion_location_taxe_fonciere SET annee = $2, montant = $3, modifie_le = now(), modifie_par_libelle = $4 WHERE id = $1`, [corrigee.id, annee, montant, par]);
    await journaliser(q, o.lotId, libelleTf(corrigee.annee, corrigee.montant), libelleTf(annee, montant),
      `Taxe foncière corrigée : ${libelleTf(corrigee.annee, corrigee.montant)} → ${libelleTf(annee, montant)} (${ou})`, auteur);
    const l = (await q<LigneBrute>(`SELECT ${COLONNES} FROM gestion_location_taxe_fonciere WHERE id = $1`, [corrigee.id])).rows.map(versLigne)[0];
    return { etat: 'ok', ligne: l, changement: 'corrigee' };
  }
  const { rows } = await q<{ id: string }>(
    `INSERT INTO gestion_location_taxe_fonciere (lot_id, annee, montant, saisi_par_id, saisi_par_libelle, origine) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id::text`,
    [o.lotId, annee, montant, auteur.id, par, o.origine]);
  await journaliser(q, o.lotId, null, libelleTf(annee, montant), `Taxe foncière ${annee} saisie : ${montantTfFr(montant)} (${ou})`, auteur);
  const l = (await q<LigneBrute>(`SELECT ${COLONNES} FROM gestion_location_taxe_fonciere WHERE id = $1`, [Number(rows[0].id)])).rows.map(versLigne)[0];
  return { etat: 'ok', ligne: l, changement: 'creee' };
}

/** La même chose, dans sa propre transaction (fiche du bien). */
export async function enregistrerAnneeTf(o: Parameters<typeof enregistrerAnneeTfTx>[1], auteur: Auteur): Promise<IssueTf | { etat: 'sans_schema'; motif: string }> {
  if (!(await taxeFonciereDisponible())) return { etat: 'sans_schema', motif: MOTIF_SANS_552 };
  return withTransaction((q) => enregistrerAnneeTfTx(q, o, auteur));
}

/** Contrôle PRÉALABLE (lecture seule) d'une saisie « Justificatif reçu » : refus ou année à confirmer, avant que le justificatif ne s'écrive. */
export async function controlerSaisieTf(lotId: number, o: { annee: unknown; montant: unknown; confirmer?: boolean }): Promise<IssueTf | { etat: 'rien' } | { etat: 'pret' }> {
  const m = lireMontantTf(o.montant);
  if (m === null) return { etat: 'rien' };
  const aujourdhui = jourParis();
  const s = verifierSaisieTf({ montant: o.montant, annee: o.annee }, aujourdhui);
  if (!s.ok) return { etat: 'refus', motif: s.motif, champ: s.champ };
  if (!(await taxeFonciereDisponible())) return { etat: 'refus', motif: MOTIF_SANS_552 };
  const annee = lireAnneeTf(o.annee, aujourdhui) as number;
  const l = (await historiqueTaxeFonciere(lotId)).find((x) => x.annee === annee);
  if (l !== undefined && l.montant !== m && o.confirmer !== true) {
    return { etat: 'a_confirmer', annee, montantActuel: l.montant,
      motif: `L’année ${annee} existe déjà dans l’historique (${montantTfFr(l.montant)}) : confirmez pour la mettre à jour avec ${montantTfFr(m as number)}.` };
  }
  return { etat: 'pret' };
}

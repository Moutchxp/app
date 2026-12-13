import { query, withTransaction } from '../db/client';
import type { Auteur } from './gestes';
import { REPERES } from './mongaEtape';
import { nouveautesColleguesDisponibles } from './schema';
import { nomCollaborateur } from '../location/texteCompteRendu';
import type { ActionTiers, GesteTiers, NouveautesFrise, ResumeNouveautes, VisiteEvenement } from './nouveautesCollegues';

/**
 * ══ 🔴🔴 LES NOUVEAUTÉS DES COLLÈGUES — LECTURES ET ÉCRITURES (Arno, 13/12/2026, migration 556). IMPUR. ══════════════════════════════════
 *
 * « Le collègue à l'initiative de l'ouverture voit les événements modifiés cerclés de rouge, et lorsqu'il rentre dans l'événement, les
 * dernières modifications faites par un autre collègue sont en rouge. » Les règles sont dans `nouveautesCollegues.ts`. Ici :
 *   · LE CRÉATEUR — la règle commune de `ouvreurEvenementRepo` (la colonne de l'événement, sinon le journal de sa création, le compte
 *     retrouvé par son n° ou par son identifiant) : `sqlCreateur` la recopie pour rendre un N° DE COMPTE, comparé à celui de la session ;
 *   · LES ACTIONS DES COLLÈGUES — les ajouts (`gestion_monga_etape.cree_par`, une personne : jamais Monga ni une reprise) et les modifications
 *     notées depuis la 556 (`gestion_etape_modification`), d'un autre compte que le créateur ; les éléments RETIRÉS ne comptent pas ;
 *   · LA VISITE — une ligne par ouverture de la fiche (`gestion_evenement_visite`, ajout seul) ; elle rend la visite PRÉCÉDENTE.
 * Sans la 556 : rien n'est lu (aucune ligne cerclée), rien n'est écrit.
 */

/** Un instant SQL en ISO UTC, lisible par `Date.parse` (millisecondes). */
const iso = (expr: string): string => `to_char((${expr}) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/** Le N° DE COMPTE du créateur de l'événement `alias` (la règle commune de `ouvreurEvenementRepo.ouvreursDesEvenements`) ; NULL : inconnu. */
export function sqlCreateur(alias: string): string {
  return `(SELECT coalesce(o.par, (SELECT a.id FROM admin_utilisateur a
                                    WHERE o.par IS NULL AND position('@' IN coalesce(o.libelle, '')) > 0 AND lower(a.identifiant) = lower(o.libelle) LIMIT 1))
             FROM (SELECT CASE WHEN ${alias}.ouvert_par IS NOT NULL OR nullif(btrim(${alias}.ouvert_par_libelle), '') IS NOT NULL
                               THEN ${alias}.ouvert_par ELSE jo.auteur_id END AS par,
                          coalesce(nullif(btrim(${alias}.ouvert_par_libelle), ''), jo.auteur_libelle) AS libelle
                     FROM (SELECT 1) svv_un
                     LEFT JOIN LATERAL (SELECT j.auteur_id, j.auteur_libelle FROM gestion_journal j
                                         WHERE j.entite = 'evenement' AND j.entite_id = ${alias}.id AND j.action = 'ouverture' AND j.valeur_avant IS NULL
                                         ORDER BY j.survenu_le, j.id LIMIT 1) jo ON true) o)`;
}

const numero = (id: number | string | null | undefined): number | null => {
  const n = Number(id);
  return id === null || id === undefined || !Number.isInteger(n) || n <= 0 ? null : n;
};
const nomDe = (r: { prenom: string | null; nom: string | null; libelle: string | null }): string =>
  nomCollaborateur({ prenom: r.prenom, nom: r.nom }) || (r.libelle ?? '').trim() || 'un collègue';

/**
 * LA VISITE : ouvrir la fiche de l'événement l'enregistre (la personne, l'événement, l'instant) et rend la visite PRÉCÉDENTE — le seuil du
 * « non vu » pendant cette visite. `null` : sans la 556, compte inconnu, ou événement inconnu (rien n'est écrit).
 */
export async function enregistrerVisite(evenementId: number, moi: Auteur): Promise<VisiteEvenement | null> {
  const moiId = numero(moi.id);
  if (moiId === null || !(await nouveautesColleguesDisponibles())) return null;
  return withTransaction(async (q) => {
    const { rows } = await q<{ createur: string | null; precedente: string | null; depuis: string }>(
      `SELECT (${sqlCreateur('e')})::text AS createur,
              (SELECT ${iso('max(v.visite_le)')} FROM gestion_evenement_visite v WHERE v.evenement_id = e.id AND v.utilisateur_id = $2) AS precedente,
              (SELECT ${iso('d.depuis')} FROM gestion_nouveautes_depart d WHERE d.id = 1) AS depuis
         FROM gestion_evenement e WHERE e.id = $1`, [evenementId, moiId]);
    const r = rows[0];
    if (r === undefined) return null;
    await q('INSERT INTO gestion_evenement_visite (evenement_id, utilisateur_id) VALUES ($1, $2)', [evenementId, moiId]);
    return { precedente: r.precedente, estCreateur: r.createur === String(moiId), depuis: r.depuis };
  });
}

/**
 * NOTER UNE MODIFICATION par une personne du contenu d'une note ou d'un carré (texte, date, type, montant, correction d'une étape automatique).
 * Appelée APRÈS la modification réussie ; un compte inconnu ou sans la 556 : rien n'est écrit. Ajout seul.
 */
export async function noterModificationEtape(etapeId: number, auteur: Auteur, geste: 'modification' | 'montant' | 'correction'): Promise<void> {
  const parId = numero(auteur.id);
  if (parId === null || !Number.isInteger(etapeId) || etapeId <= 0 || !(await nouveautesColleguesDisponibles())) return;
  await query('INSERT INTO gestion_etape_modification (etape_id, par, par_libelle, geste) VALUES ($1, $2, $3, $4)',
    [etapeId, parId, auteur.libelle.trim() || 'inconnu', geste]);
}

/**
 * CE QUE LA FRISE MONTRE AU CRÉATEUR : par élément (`etapeIds`, ceux de la frise), les actions des collègues — ajouts et modifications, avec
 * leur auteur et leur instant. `null` : la session n'est pas le créateur (personne d'autre ne voit rien), ou sans la 556.
 */
export async function nouveautesDeLaFrise(evenementId: number, moi: Auteur, etapeIds: readonly number[]): Promise<NouveautesFrise | null> {
  const moiId = numero(moi.id);
  if (moiId === null || !(await nouveautesColleguesDisponibles())) return null;
  const { rows: ev } = await query<{ createur: string | null; depuis: string }>(
    `SELECT (${sqlCreateur('e')})::text AS createur, (SELECT ${iso('d.depuis')} FROM gestion_nouveautes_depart d WHERE d.id = 1) AS depuis
       FROM gestion_evenement e WHERE e.id = $1`, [evenementId]);
  if (ev[0] === undefined || ev[0].createur !== String(moiId)) return null;
  const ids = etapeIds.filter((x) => Number.isInteger(x) && x > 0);
  if (ids.length === 0) return { depuis: ev[0].depuis, actions: {} };
  const { rows } = await query<{ etape: string; geste: GesteTiers; prenom: string | null; nom: string | null; libelle: string | null; le: string }>(
    `SELECT a.etape::text AS etape, a.geste, u.prenom, u.nom, a.libelle, ${iso('a.le')} AS le
       FROM (SELECT m.id AS etape, 'ajout'::text AS geste, m.cree_par AS par, m.cree_par_libelle AS libelle, m.cree_le AS le
               FROM gestion_monga_etape m
              WHERE m.id = ANY($1::bigint[]) AND m.cree_par IS NOT NULL AND m.cree_par <> $2
             UNION ALL
             SELECT g.etape_id, 'modification', g.par, g.par_libelle, g.le
               FROM gestion_etape_modification g
              WHERE g.etape_id = ANY($1::bigint[]) AND g.par <> $2) a
       LEFT JOIN admin_utilisateur u ON u.id = a.par
      ORDER BY a.etape, a.le`, [ids, moiId]);
  const actions: Record<string, ActionTiers[]> = {};
  for (const r of rows) (actions[r.etape] ??= []).push({ geste: r.geste, par: nomDe(r), le: r.le });
  return { depuis: ev[0].depuis, actions };
}

/**
 * LES LIGNES À CERCLER, pour la session : parmi `evenementIds`, ceux dont elle est le CRÉATRICE ou le créateur et qui ont au moins une
 * action d'un collègue NON VUE (après sa dernière visite, jamais avant la mise en service) sur un élément vivant de leur frise.
 * Rend, par événement : les commentaires (points d'information) et les étapes (carrés) concernés, leurs auteurs, ajoutés ou modifiés.
 */
export async function resumesNouveautes(moi: Auteur, evenementIds: readonly number[]): Promise<Map<number, ResumeNouveautes>> {
  const out = new Map<number, ResumeNouveautes>();
  const moiId = numero(moi.id);
  const ids = [...new Set(evenementIds.filter((x) => Number.isInteger(x) && x > 0))];
  if (moiId === null || ids.length === 0 || !(await nouveautesColleguesDisponibles())) return out;
  const { rows } = await query<{ evenement: string; etape: string; type: string; geste: GesteTiers; prenom: string | null; nom: string | null; libelle: string | null }>(
    `WITH ev AS (
       SELECT e.id, greatest((SELECT d.depuis FROM gestion_nouveautes_depart d WHERE d.id = 1),
                             coalesce((SELECT max(v.visite_le) FROM gestion_evenement_visite v WHERE v.evenement_id = e.id AND v.utilisateur_id = $2),
                                      '-infinity'::timestamptz)) AS seuil
         FROM gestion_evenement e
        WHERE e.id = ANY($1::bigint[]) AND (${sqlCreateur('e')}) = $2),
     el AS (
       SELECT ev.id AS evenement, ev.seuil, m.id AS etape, m.type, m.cree_par, m.cree_par_libelle, m.cree_le
         FROM ev JOIN gestion_monga_etape m
           ON (m.evenement_id = ev.id OR m.reference IN (SELECT fl.reference FROM gestion_monga_lien fl WHERE fl.evenement_id = ev.id AND fl.retire_le IS NULL))
        WHERE m.statut = 'vif'),
     ac AS (
       SELECT el.evenement, el.etape, el.type, 'ajout'::text AS geste, el.cree_par AS par, el.cree_par_libelle AS libelle
         FROM el WHERE el.cree_par IS NOT NULL AND el.cree_par <> $2 AND el.cree_le > el.seuil
       UNION ALL
       SELECT el.evenement, el.etape, el.type, 'modification', g.par, g.par_libelle
         FROM el JOIN gestion_etape_modification g ON g.etape_id = el.etape WHERE g.par <> $2 AND g.le > el.seuil)
     SELECT ac.evenement::text AS evenement, ac.etape::text AS etape, ac.type, ac.geste, u.prenom, u.nom, ac.libelle
       FROM ac LEFT JOIN admin_utilisateur u ON u.id = ac.par`, [ids, moiId]);
  const parEvenement = new Map<number, { reperes: Set<string>; carres: Set<string>; auteurs: Set<string>; gestes: Set<GesteTiers> }>();
  for (const r of rows) {
    const e = Number(r.evenement);
    const acc = parEvenement.get(e) ?? { reperes: new Set<string>(), carres: new Set<string>(), auteurs: new Set<string>(), gestes: new Set<GesteTiers>() };
    ((REPERES as readonly string[]).includes(r.type) ? acc.reperes : acc.carres).add(r.etape);
    acc.auteurs.add(nomDe(r));
    acc.gestes.add(r.geste);
    parEvenement.set(e, acc);
  }
  for (const [e, a] of parEvenement) {
    out.set(e, { commentaires: a.reperes.size, etapes: a.carres.size, auteurs: [...a.auteurs].sort((x, y) => x.localeCompare(y, 'fr')), gestes: [...a.gestes].sort() });
  }
  return out;
}

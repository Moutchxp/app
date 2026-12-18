import { query, withTransaction } from '../db/client';
import type { Auteur } from './gestes';
import { REPERES } from './mongaEtape';
import { nouveautesColleguesDisponibles, vusParElementDisponibles } from './schema';
import { nomCollaborateur } from '../location/texteCompteRendu';
import { plusTard, type ActionTiers, type GesteTiers, type NouveautesFrise, type ResumeNouveautes, type VisiteEvenement } from './nouveautesCollegues';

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
 *
 * 🔴🔴 « VU », ÉLÉMENT PAR ÉLÉMENT (Arno, 17/12/2026, migration 576) — l'alerte du créateur ne s'éteint plus à la visite : un élément est vu quand
 * le créateur a dit « Vu » sur sa dernière version (`gestion_etape_vu`, `marquerVu`). Ce que ses visites d'AVANT la mise en service de la 576
 * (`gestion_etape_vu_depart`) avaient montré reste vu (`sqlSeuilVisites`). Sans la 576 : la règle de la visite, au caractère près.
 * 🔴🔴 MODIFIER, C'EST VOIR (Arno, 18/12/2026) : « quand le créateur modifie lui-même un élément changé par un collègue, cela compte comme « Vu »
 * pour cet élément ». Sa modification est déjà notée (`gestion_etape_modification` : qui, quand — `noterModificationEtape`) : l'élément est vu
 * jusqu'à son instant (`sqlVuJusqua`), rien de plus n'est écrit. Une action d'un collègue faite APRÈS le rallume, comme après un « Vu ».
 */

/**
 * (576, Arno 18/12/2026) JUSQU'OÙ LA SESSION `par` A VU L'ÉLÉMENT `etape` : sa dernière version dite « Vu », ou sa propre modification de l'élément —
 * la plus récente des deux. Un instant SQL exact (à la microseconde) ; `-infinity` : rien. Le créateur seul reçoit des nouveautés : `par` est lui.
 */
function sqlVuJusqua(etape: string, par: string): string {
  return `greatest(coalesce((SELECT max(x.version_le) FROM gestion_etape_vu x WHERE x.etape_id = ${etape} AND x.par = ${par}), '-infinity'::timestamptz),
                   coalesce((SELECT max(gm.le) FROM gestion_etape_modification gm WHERE gm.etape_id = ${etape} AND gm.par = ${par}), '-infinity'::timestamptz))`;
}

/**
 * (576) LE SEUIL COMMUN DU « VU » d'un événement `alias`, pour le compte `$par` : la mise en service de la 556, ou la dernière visite de la fiche
 * — avec la 576, seulement les visites faites AVANT sa mise en service (après, seule « Vu » éteint). Un instant SQL.
 */
function sqlSeuilVisites(alias: string, par: string, parVu: boolean): string {
  return `greatest((SELECT d.depuis FROM gestion_nouveautes_depart d WHERE d.id = 1),
                   coalesce((SELECT max(v.visite_le) FROM gestion_evenement_visite v WHERE v.evenement_id = ${alias}.id AND v.utilisateur_id = ${par}${
                     parVu ? ' AND v.visite_le < (SELECT x.depuis FROM gestion_etape_vu_depart x WHERE x.id = 1)' : ''}),
                            '-infinity'::timestamptz))`;
}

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

/** La version d'une action d'un collègue sur un élément : « ajout », ou « m<n° de la modification> » (migration 576). */
export const RE_VERSION_VU = /^(ajout|m[1-9]\d{0,15})$/;
export const ACTION_JOURNAL_VU = 'element_vu';
export type IssueVu = { etat: 'ok'; etapeId: number; version: string; jusqua: string } | { etat: 'refus'; statut: number; motif: string };

/**
 * 🔴🔴 « VU » (Arno, 17/12/2026, migration 576) : le créateur dit qu'il a vu, sur UN élément (note ou carré) de la frise de SON événement, la
 * version ajoutée ou modifiée par un collègue. Enregistré par élément et par version (qui, quand), JOURNALISÉ (`gestion_journal`, `element_vu`),
 * ajout seul ; une version déjà vue ne s'écrit pas deux fois (rien n'est refusé : c'est déjà fait). Refusé, sans rien écrire : un autre que le
 * créateur, un élément hors de la frise ou retiré, une version qui n'est pas celle d'un collègue. Rend l'instant jusqu'où l'élément est vu.
 */
export async function marquerVu(evenementId: number, etapeId: number, version: string, moi: Auteur): Promise<IssueVu> {
  const moiId = numero(moi.id);
  if (moiId === null) return { etat: 'refus', statut: 403, motif: 'Compte inconnu : « Vu » n’est pas enregistré.' };
  if (!Number.isSafeInteger(evenementId) || evenementId <= 0 || !Number.isSafeInteger(etapeId) || etapeId <= 0 || !RE_VERSION_VU.test(version)) {
    return { etat: 'refus', statut: 400, motif: 'Demande incomplète : l’élément ou sa version manque.' };
  }
  if (!(await vusParElementDisponibles())) return { etat: 'refus', statut: 503, motif: 'La mise à jour de la base (576) n’est pas encore faite : « Vu » n’est pas enregistré.' };
  return withTransaction(async (q): Promise<IssueVu> => {
    const { rows: ev } = await q<{ createur: string | null }>(`SELECT (${sqlCreateur('e')})::text AS createur FROM gestion_evenement e WHERE e.id = $1`, [evenementId]);
    if (ev[0] === undefined) return { etat: 'refus', statut: 404, motif: 'Événement introuvable.' };
    if (ev[0].createur !== String(moiId)) return { etat: 'refus', statut: 403, motif: 'Seul le créateur de l’événement dit « Vu ».' };
    // l'élément : vivant, dans la frise de l'événement (la sienne, ou celle d'une référence suivie — la règle des lignes cerclées)
    /* ⚠️ L'INSTANT EXACT (à la microseconde, `::text`) : arrondi à la milliseconde, il laisserait l'action « après » son propre « Vu » */
    const { rows: el } = await q<{ cree_par: string | null; cree_le: string }>(
      `SELECT m.cree_par::text AS cree_par, m.cree_le::text AS cree_le FROM gestion_monga_etape m
        WHERE m.id = $2 AND m.statut = 'vif'
          AND (m.evenement_id = $1 OR m.reference IN (SELECT fl.reference FROM gestion_monga_lien fl WHERE fl.evenement_id = $1 AND fl.retire_le IS NULL))`,
      [evenementId, etapeId]);
    if (el[0] === undefined) return { etat: 'refus', statut: 404, motif: 'Cet élément n’est plus dans la frise de l’événement.' };
    // la version : une action d'un COLLÈGUE (jamais du créateur, jamais de l'automatique)
    let versionLe: string | null = null;
    if (version === 'ajout') versionLe = el[0].cree_par !== null && el[0].cree_par !== String(moiId) ? el[0].cree_le : null;
    else {
      const { rows: g } = await q<{ le: string }>(`SELECT g.le::text AS le FROM gestion_etape_modification g WHERE g.id = $1 AND g.etape_id = $2 AND g.par <> $3`,
        [Number(version.slice(1)), etapeId, moiId]);
      versionLe = g[0]?.le ?? null;
    }
    if (versionLe === null) return { etat: 'refus', statut: 409, motif: 'Cette version n’est pas un ajout ou une modification d’un collègue.' };
    const libelle = moi.libelle.trim() || 'inconnu';
    const { rows: pose } = await q<{ id: string }>(
      `INSERT INTO gestion_etape_vu (evenement_id, etape_id, version, version_le, par, par_libelle) VALUES ($1, $2, $3, $4::timestamptz, $5, $6)
       ON CONFLICT (etape_id, version, par) DO NOTHING RETURNING id::text`, [evenementId, etapeId, version, versionLe, moiId, libelle]);
    if (pose.length > 0) {
      await q(`INSERT INTO gestion_journal (entite, entite_id, action, valeur_apres, commentaire, auteur_id, auteur_libelle) VALUES ('evenement', $1, $2, $3, $4, $5, $6)`,
        [evenementId, ACTION_JOURNAL_VU, `${etapeId}:${version}`, `« Vu » sur l’élément ${etapeId} (version ${version === 'ajout' ? 'de son ajout' : `de la modification ${version.slice(1)}`}, du ${versionLe})`,
          moiId, libelle]);
    }
    const { rows: j } = await q<{ jusqua: string }>(`SELECT ${iso('max(v.version_le)')} AS jusqua FROM gestion_etape_vu v WHERE v.etape_id = $1 AND v.par = $2`, [etapeId, moiId]);
    return { etat: 'ok', etapeId, version, jusqua: j[0]?.jusqua ?? versionLe };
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
 * leur auteur, leur instant et leur version. `null` : la session n'est pas le créateur (personne d'autre ne voit rien), ou sans la 556.
 * (576) `parVu` : le seuil commun (mise en service, visites d'avant la 576) et, par élément, la dernière version dite « Vu » par la session — ou
 * (Arno, 18/12/2026) sa propre modification de l'élément, si elle est plus récente.
 */
export async function nouveautesDeLaFrise(evenementId: number, moi: Auteur, etapeIds: readonly number[]): Promise<NouveautesFrise | null> {
  const moiId = numero(moi.id);
  if (moiId === null || !(await nouveautesColleguesDisponibles())) return null;
  const parVu = await vusParElementDisponibles();
  const { rows: ev } = await query<{ createur: string | null; depuis: string; seuil_vu?: string }>(
    `SELECT (${sqlCreateur('e')})::text AS createur, (SELECT ${iso('d.depuis')} FROM gestion_nouveautes_depart d WHERE d.id = 1) AS depuis${
      parVu ? `, ${iso(sqlSeuilVisites('e', '$2', true))} AS seuil_vu` : ''}
       FROM gestion_evenement e WHERE e.id = $1`, parVu ? [evenementId, moiId] : [evenementId]);
  if (ev[0] === undefined || ev[0].createur !== String(moiId)) return null;
  const ids = etapeIds.filter((x) => Number.isInteger(x) && x > 0);
  const vus: Record<string, string> = {};
  const avecVu = (n: NouveautesFrise): NouveautesFrise => (parVu ? { ...n, parVu: { seuil: ev[0].seuil_vu ?? ev[0].depuis, vus } } : n);
  if (ids.length === 0) return avecVu({ depuis: ev[0].depuis, actions: {} });
  const { rows } = await query<{ etape: string; geste: GesteTiers; prenom: string | null; nom: string | null; libelle: string | null; le: string; version?: string }>(
    `SELECT a.etape::text AS etape, a.geste, u.prenom, u.nom, a.libelle, ${iso('a.le')} AS le, a.version
       FROM (SELECT m.id AS etape, 'ajout'::text AS geste, m.cree_par AS par, m.cree_par_libelle AS libelle, m.cree_le AS le, 'ajout'::text AS version
               FROM gestion_monga_etape m
              WHERE m.id = ANY($1::bigint[]) AND m.cree_par IS NOT NULL AND m.cree_par <> $2
             UNION ALL
             SELECT g.etape_id, 'modification', g.par, g.par_libelle, g.le, 'm' || g.id::text
               FROM gestion_etape_modification g
              WHERE g.etape_id = ANY($1::bigint[]) AND g.par <> $2) a
       LEFT JOIN admin_utilisateur u ON u.id = a.par
      ORDER BY a.etape, a.le`, [ids, moiId]);
  const actions: Record<string, ActionTiers[]> = {};
  for (const r of rows) {
    (actions[r.etape] ??= []).push({ geste: r.geste, par: nomDe(r), le: r.le, ...(typeof r.version === 'string' ? { version: r.version } : {}) });
  }
  if (parVu) {
    /* par élément, jusqu'où il est vu : sa dernière version dite « Vu », ou (Arno, 18/12/2026) la propre modification du créateur — la plus récente */
    const { rows: v } = await query<{ etape: string; jusqua: string }>(
      `SELECT a.etape::text AS etape, ${iso('max(a.le)')} AS jusqua
         FROM (SELECT v.etape_id AS etape, v.version_le AS le FROM gestion_etape_vu v WHERE v.etape_id = ANY($1::bigint[]) AND v.par = $2
               UNION ALL
               SELECT gm.etape_id, gm.le FROM gestion_etape_modification gm WHERE gm.etape_id = ANY($1::bigint[]) AND gm.par = $2) a
        GROUP BY a.etape`, [ids, moiId]);
    for (const r of v) vus[r.etape] = r.jusqua;
  }
  return avecVu({ depuis: ev[0].depuis, actions });
}

/**
 * LES LIGNES À CERCLER, pour la session : parmi `evenementIds`, ceux dont elle est le CRÉATRICE ou le créateur et qui ont au moins une
 * action d'un collègue NON VUE (après sa dernière visite, jamais avant la mise en service) sur un élément vivant de leur frise.
 * Rend, par événement : les commentaires (points d'information) et les étapes (carrés) concernés, leurs auteurs, ajoutés ou modifiés.
 * 🔴🔴 (576) « non vue » = après le « Vu » de la session sur CET élément (sa dernière version vue) — ou (Arno, 18/12/2026) après sa propre
 * modification de l'élément — et après ses visites d'AVANT la 576 ; le résumé dit alors aussi l'instant de la plus récente action non vue
 * (`derniere` : l'ordre de la remontée en tête) et `parVu`.
 */
export async function resumesNouveautes(moi: Auteur, evenementIds: readonly number[]): Promise<Map<number, ResumeNouveautes>> {
  const out = new Map<number, ResumeNouveautes>();
  const moiId = numero(moi.id);
  const ids = [...new Set(evenementIds.filter((x) => Number.isInteger(x) && x > 0))];
  if (moiId === null || ids.length === 0 || !(await nouveautesColleguesDisponibles())) return out;
  const parVu = await vusParElementDisponibles();
  /* (576) le seuil d'un élément : le seuil commun, ou la dernière version de CET élément dite « Vu » par la session, ou (Arno, 18/12/2026) sa propre
     modification de l'élément — la plus récente */
  const seuilElement = parVu ? `greatest(ev.seuil, ${sqlVuJusqua('m.id', '$2')})` : 'ev.seuil';
  const { rows } = await query<{ evenement: string; etape: string; type: string; geste: GesteTiers; prenom: string | null; nom: string | null; libelle: string | null; le?: string }>(
    `WITH ev AS (
       SELECT e.id, ${sqlSeuilVisites('e', '$2', parVu)} AS seuil
         FROM gestion_evenement e
        WHERE e.id = ANY($1::bigint[]) AND (${sqlCreateur('e')}) = $2),
     el AS (
       SELECT ev.id AS evenement, ${seuilElement} AS seuil, m.id AS etape, m.type, m.cree_par, m.cree_par_libelle, m.cree_le
         FROM ev JOIN gestion_monga_etape m
           ON (m.evenement_id = ev.id OR m.reference IN (SELECT fl.reference FROM gestion_monga_lien fl WHERE fl.evenement_id = ev.id AND fl.retire_le IS NULL))
        WHERE m.statut = 'vif'),
     ac AS (
       SELECT el.evenement, el.etape, el.type, 'ajout'::text AS geste, el.cree_par AS par, el.cree_par_libelle AS libelle, el.cree_le AS le
         FROM el WHERE el.cree_par IS NOT NULL AND el.cree_par <> $2 AND el.cree_le > el.seuil
       UNION ALL
       SELECT el.evenement, el.etape, el.type, 'modification', g.par, g.par_libelle, g.le
         FROM el JOIN gestion_etape_modification g ON g.etape_id = el.etape WHERE g.par <> $2 AND g.le > el.seuil)
     SELECT ac.evenement::text AS evenement, ac.etape::text AS etape, ac.type, ac.geste, u.prenom, u.nom, ac.libelle, ${iso('ac.le')} AS le
       FROM ac LEFT JOIN admin_utilisateur u ON u.id = ac.par`, [ids, moiId]);
  const parEvenement = new Map<number, { reperes: Set<string>; carres: Set<string>; auteurs: Set<string>; gestes: Set<GesteTiers>; derniere: string | null }>();
  for (const r of rows) {
    const e = Number(r.evenement);
    const acc = parEvenement.get(e) ?? { reperes: new Set<string>(), carres: new Set<string>(), auteurs: new Set<string>(), gestes: new Set<GesteTiers>(), derniere: null };
    ((REPERES as readonly string[]).includes(r.type) ? acc.reperes : acc.carres).add(r.etape);
    acc.auteurs.add(nomDe(r));
    acc.gestes.add(r.geste);
    acc.derniere = plusTard(acc.derniere, r.le);
    parEvenement.set(e, acc);
  }
  for (const [e, a] of parEvenement) {
    out.set(e, {
      commentaires: a.reperes.size, etapes: a.carres.size, auteurs: [...a.auteurs].sort((x, y) => x.localeCompare(y, 'fr')), gestes: [...a.gestes].sort(),
      ...(parVu && a.derniere !== null ? { derniere: a.derniere, parVu: true } : {}),
    });
  }
  return out;
}

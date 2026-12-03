import { query, withTransaction } from '../db/client';
import { adresseApplication } from '../gestion/adresseApplication';
import { chargerConfigGestion } from '../gestion/config';
import { nomDeBase } from '../recette/garde';
import { etatRecette } from '../recette/modeEtat';
import { momentParis } from './alerteVingt';
import { colonneExisteMemo } from './sondeLocation';
import { lireSuiviEntretiens } from './suiviEntretienRepo';
import { mailsEnvoyesDesLignes } from './mailEntretienRepo';
import { dansLaFenetre, jourDuProchainPassage } from './rappelEntretien';
import { lireReglagesSuivi } from '../suivis/reglagesSuivisRepo';
import { cleEnvoiAlerte, cleTraceAlerte, mailAlerteEntretien, planAlertes, type AlertePrevue, type HistoriqueRelances } from './alerteEntretien';
import type { DepsRappels } from './rappelEntretienRepo';
import { LIBELLES_RESULTAT_APPEL } from './mailEntretien';

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS, LOT F1 — L'ALERTE INTERNE « ENTRETIEN DÉPASSÉ » : LA PASSE (Arno, 01/12/2026, 14h07). IMPUR (base, mise en file). ════════
 * Portée par la même minuterie que les rappels J-45 (`minuteriePrevisite.ts`) : elle arrive par la MISE EN PRODUCTION. Une passe :
 *   · hors de la fenêtre (jour ouvré, 9 h-11 h, Paris) : rien ; déjà un passage journalisé ce jour : rien ;
 *   · « Alertes au service gestion » DÉSACTIVÉ (défaut, aucune ligne) : AUCUN mail, le passage est journalisé (avec les alertes qui seraient parties) ;
 *   · sinon, SOUS VERROU : les échéances dépassées dont le rang du jour n'a pas de trace → la TRACE (bien, échéance, rang) + une ligne au journal du bien
 *     (« alerte interne ») + le passage, VALIDÉS ; PUIS un mail par bien mis en file dans la boîte Gestion : de gestion@ à l'adresse de la Gestion du
 *     réglage (gestion@criterimmo.fr), mail INTERNE rattaché au bien (son historique, la boîte générale) — jamais dans les échanges d'un locataire.
 *   · 🔴 EN RECETTE (mode recette actif, ou base `svav_recette`) : le destinataire est REMPLACÉ par a.jorel@sansvisavis.com, « [RECETTE] » en tête
 *     d'objet, et les liens mènent à http://localhost:3000. Aucun autre destinataire n'est jamais servi.
 * Sans la 530 : jamais d'envoi.
 */
export const ADRESSE_ALERTE_RECETTE = 'a.jorel@sansvisavis.com';
export const BASE_LIENS_RECETTE = 'http://localhost:3000';
export const AUTEUR_ALERTE_AUTO = 'Alerte automatique des entretiens';
export const alerteAutoDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_location_alerte_entretien_passage', 'sorte');

/** La recette : le mode recette du processus, OU la base de recette (une commande lancée hors du serveur). PUR. */
export const enRecette = (env: Record<string, string | undefined>, base: string | null): boolean => etatRecette(env).actif || base === 'svav_recette' || nomDeBase(env.DATABASE_URL) === 'svav_recette';

export interface EtatInterrupteurAlertes { actif: boolean; poseLe: string | null; posePar: string | null }
export async function lireInterrupteurAlertes(): Promise<EtatInterrupteurAlertes> {
  if (!(await alerteAutoDisponible())) return { actif: false, poseLe: null, posePar: null };
  const { rows } = await query<{ actif: boolean; le: string; par: string }>(
    `SELECT actif, to_char(pose_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le, pose_par AS par
       FROM gestion_location_alerte_entretien_interrupteur ORDER BY pose_le DESC, id DESC LIMIT 1`);
  const r = rows[0];
  return r === undefined ? { actif: false, poseLe: null, posePar: null } : { actif: r.actif === true, poseLe: r.le, posePar: r.par };
}
export async function poserInterrupteurAlertes(actif: boolean, auteur: { libelle: string }): Promise<{ etat: 'ok' } | { etat: 'sans_schema' }> {
  if (!(await alerteAutoDisponible())) return { etat: 'sans_schema' };
  await query('INSERT INTO gestion_location_alerte_entretien_interrupteur (actif, pose_par) VALUES ($1, $2)', [actif, auteur.libelle.trim() || 'inconnu']);
  return { etat: 'ok' };
}

async function tracesAlertes(q: typeof query = query): Promise<Set<string>> {
  const { rows } = await q<{ lot: string; ent: string; d: string; rang: number }>(
    'SELECT lot_id::text AS lot, entretien_id::text AS ent, date_anniversaire::text AS d, rang FROM gestion_location_alerte_entretien');
  return new Set(rows.map((r) => cleTraceAlerte(Number(r.lot), Number(r.ent), r.d, Number(r.rang))));
}

/** L'historique résumé de chaque bien : mails partis des boîtes de ses lignes, appels notés, alertes précédentes. LECTURE SEULE. */
async function historiquesDesBiens(lots: readonly number[]): Promise<Map<number, HistoriqueRelances>> {
  const out = new Map<number, HistoriqueRelances>(lots.map((l) => [l, { mails: [], appels: [], alertes: [] }]));
  if (lots.length === 0) return out;
  const mails = await mailsEnvoyesDesLignes(lots).catch(() => new Map());
  for (const [cle, ms] of mails) { const h = out.get(Number(String(cle).split('-')[0])); if (h) h.mails.push(...(ms as HistoriqueRelances['mails'])); }
  if (await colonneExisteMemo('gestion_location_appel_entretien', 'resultat')) {
    const { rows } = await query<{ lot: string; le: string; nom: string; resultat: string; commentaire: string | null; par: string }>(
      `SELECT a.lot_id::text AS lot, to_char(a.appele_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le,
              coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(l.prenom), ''), l.nom)), ''), '—') AS nom, a.resultat, a.commentaire, a.saisi_par_libelle AS par
         FROM gestion_location_appel_entretien a JOIN gestion_annuaire_locataire l ON l.id = a.locataire_id
        WHERE a.lot_id = ANY($1::bigint[]) ORDER BY a.appele_le, a.id`, [[...lots]]);
    for (const r of rows) out.get(Number(r.lot))?.appels.push({ le: r.le, locataire: r.nom, resultat: LIBELLES_RESULTAT[r.resultat] ?? r.resultat, commentaire: r.commentaire, par: r.par });
  }
  const { rows: al } = await query<{ lot: string; jour: string; rang: number }>(
    'SELECT lot_id::text AS lot, jour::text, max(rang) AS rang FROM gestion_location_alerte_entretien WHERE lot_id = ANY($1::bigint[]) GROUP BY lot_id, jour ORDER BY jour', [[...lots]]);
  for (const r of al) out.get(Number(r.lot))?.alertes.push({ jour: r.jour, rang: Number(r.rang) });
  return out;
}
/** Les libellés des résultats d'appel : ceux de l'écran (une seule source). */
export const LIBELLES_RESULTAT = LIBELLES_RESULTAT_APPEL;

const resume = (a: AlertePrevue) => ({ lotId: a.lotId, logement: a.logement, rang: a.rang,
  echeances: a.echeances.map((e) => ({ libelle: e.libelle, date: e.dateAnniversaire, joursRetard: e.joursRetard, rang: e.rang })),
  locataires: a.locataires.map((l) => ({ nom: l.nom, telephones: l.telephones, emails: l.emails })) });

export interface ApercuAlertes { disponible: boolean; interrupteur: EtatInterrupteurAlertes; jour: string; alertes: ReturnType<typeof resume>[]; destinataire: string; cadence: number;
  passages: { jour: string; sorte: string; envoyes: number; le: string }[] }

/** « Alertes qui partiraient au prochain passage » et le journal des passages. LECTURE SEULE. */
export async function apercuAlertes(o: { maintenant?: Date; env?: Record<string, string | undefined> } = {}): Promise<ApercuAlertes> {
  const env = o.env ?? process.env;
  const reglages = await lireReglagesSuivi('entretiens');
  const jour = jourDuProchainPassage(momentParis(o.maintenant ?? new Date()), reglages);
  const disponible = await alerteAutoDisponible();
  const lu = await lireSuiviEntretiens({ nonLus: false, aujourdhui: jour });
  const plan = planAlertes(lu.lignes, jour, disponible ? await tracesAlertes() : new Set(), reglages.cadenceAlerteJours);
  const base = (await query<{ b: string }>('SELECT current_database() AS b')).rows[0]?.b ?? null;
  const destinataire = enRecette(env, base) ? ADRESSE_ALERTE_RECETTE : (await chargerConfigGestion()).adresseGestion;
  const passages = !disponible ? [] : (await query<{ jour: string; sorte: string; envoyes: number; le: string }>(
    `SELECT jour::text, sorte, envoyes, to_char(passe_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le
       FROM gestion_location_alerte_entretien_passage ORDER BY passe_le DESC, id DESC LIMIT 30`)).rows;
  return { disponible, interrupteur: await lireInterrupteurAlertes(), jour, alertes: plan.map(resume), destinataire, passages, cadence: reglages.cadenceAlerteJours };
}

export type IssueAlertes =
  | { etat: 'hors_fenetre' | 'sans_schema' | 'deja_passe' | 'module_inactif'; jour: string }
  | { etat: 'interrupteur_coupe'; jour: string; auraientPu: number }
  | { etat: 'passe'; jour: string; envoyes: number; echecs: number; alertes: { objet: string; rang: number; a: string[] }[] };

export interface DepsAlertes extends Omit<DepsRappels, 'signature'> { env?: Record<string, string | undefined> }

/** UNE PASSE (voir l'en-tête). Ne lève pas pour un mail : un échec de mise en file est journalisé, les autres partent. */
export async function passeAlertesEntretien(d: DepsAlertes = {}): Promise<IssueAlertes> {
  const env = d.env ?? process.env;
  const m = momentParis(d.maintenant ?? new Date());
  // 🔴 (03/12/2026) le créneau et la cadence : les réglages du suivi (valeurs d'avant par défaut)
  const reglages = await lireReglagesSuivi('entretiens');
  if (!dansLaFenetre(m, reglages)) return { etat: 'hors_fenetre', jour: m.jour };
  // 🔴🔴 (Arno, 02/12/2026, 10h34) le MODULE inactif : AUCUN envoi automatique ni alerte, quel que soit l'interrupteur des Paramètres (contrôlé ici, à chaque envoi)
  if (!(await (await import('../suivis/modulesSuivisRepo')).moduleSuiviActif('entretiens'))) return { etat: 'module_inactif', jour: m.jour };
  if (!(await alerteAutoDisponible())) return { etat: 'sans_schema', jour: m.jour };
  const dejaPasse = async (q: typeof query): Promise<boolean> => Number((await q<{ n: string }>(
    `SELECT count(*)::text AS n FROM gestion_location_alerte_entretien_passage WHERE jour = $1 AND sorte IN ('passage', 'interrupteur_coupe')`, [m.jour])).rows[0]?.n ?? 0) > 0;
  if (await dejaPasse(query)) return { etat: 'deja_passe', jour: m.jour };
  const lu = await lireSuiviEntretiens({ nonLus: false, aujourdhui: m.jour });
  const base = (await query<{ b: string }>('SELECT current_database() AS b')).rows[0]?.b ?? null;
  const recette = enRecette(env, base);
  const destinataire = recette ? ADRESSE_ALERTE_RECETTE : (await chargerConfigGestion()).adresseGestion;
  const baseLiens = recette ? BASE_LIENS_RECETTE : adresseApplication(env).base;
  const decision = await withTransaction(async (q) => {
    await q('SELECT pg_advisory_xact_lock(530, 1)');
    if (await dejaPasse(q as typeof query)) return { etat: 'deja_passe' as const };
    const inter = await q<{ actif: boolean }>('SELECT actif FROM gestion_location_alerte_entretien_interrupteur ORDER BY pose_le DESC, id DESC LIMIT 1');
    const plan = planAlertes(lu.lignes, m.jour, await tracesAlertes(q as typeof query), reglages.cadenceAlerteJours);
    if (inter.rows[0]?.actif !== true) {
      await q(`INSERT INTO gestion_location_alerte_entretien_passage (jour, sorte, envoyes, detail) VALUES ($1, 'interrupteur_coupe', 0, $2::jsonb)`,
        [m.jour, JSON.stringify({ alertes: plan.map(resume) })]);
      return { etat: 'interrupteur_coupe' as const, auraientPu: plan.length };
    }
    // 🔴 LA TRACE AVANT L'ENVOI : une ligne par (bien, échéance, rang) ; une échéance déjà tracée n'envoie rien
    const retenues: AlertePrevue[] = [];
    for (const a of plan) {
      const cle = cleEnvoiAlerte(a.lotId, m.jour);
      let posees = 0;
      for (const e of a.echeances) {
        const x = await q(`INSERT INTO gestion_location_alerte_entretien (lot_id, entretien_id, date_anniversaire, rang, jour, cle_idempotence)
          VALUES ($1, $2, $3::date, $4, $5::date, $6) ON CONFLICT (lot_id, entretien_id, date_anniversaire, rang) DO NOTHING RETURNING id`,
          [a.lotId, e.entretienId, e.dateAnniversaire, e.rang, m.jour, cle]);
        posees += x.rows.length;
      }
      if (posees === 0) continue;
      // l'historique du bien : « alerte interne » au journal (avec le mail interne, rattaché au bien, dans sa vie)
      await q(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, 'location_entretien_alerte_interne', $2, NULL, $3)`,
        [a.lotId, `alerte interne au service gestion n°${a.rang} : ${a.echeances.map((e) => `${e.libelle} : ${e.joursRetard} jour${e.joursRetard > 1 ? 's' : ''} de retard`).join(' ; ')}`, AUTEUR_ALERTE_AUTO]);
      retenues.push(a);
    }
    await q(`INSERT INTO gestion_location_alerte_entretien_passage (jour, sorte, envoyes, detail) VALUES ($1, 'passage', $2, $3::jsonb)`,
      [m.jour, retenues.length, JSON.stringify({ alertes: retenues.map(resume), destinataire })]);
    return { etat: 'passe' as const, retenues };
  });
  if (decision.etat === 'deja_passe') return { etat: 'deja_passe', jour: m.jour };
  if (decision.etat === 'interrupteur_coupe') return { etat: 'interrupteur_coupe', jour: m.jour, auraientPu: decision.auraientPu };
  if (decision.retenues.length === 0) return { etat: 'passe', jour: m.jour, envoyes: 0, echecs: 0, alertes: [] };
  const historiques = await historiquesDesBiens(decision.retenues.map((a) => a.lotId));
  const enFile = d.enFile ?? (await import('../gestion/fileEnvoiRepo')).mettreEnFile;
  let echecs = 0;
  const parties: { objet: string; rang: number; a: string[] }[] = [];
  for (const a of decision.retenues) {
    const h = historiques.get(a.lotId) ?? { mails: [], appels: [], alertes: [] };
    // l'alerte du jour n'est pas une « alerte précédente »
    const mail = mailAlerteEntretien(a, { base: baseLiens, historique: { ...h, alertes: h.alertes.filter((x) => x.jour !== m.jour) }, recette, cadence: reglages.cadenceAlerteJours });
    const ligne = lu.lignes.find((x) => x.lotId === a.lotId);
    try {
      await enFile({ cleIdempotence: cleEnvoiAlerte(a.lotId, m.jour), brouillonId: null, filId: null, repondAMessageId: null, voie: 'nouveau',
        a: [destinataire], cc: [], cci: [], objet: mail.objet, corps: mail.texte, corpsHtml: mail.html,
        cibles: [{ sorte: 'lot', cle: ligne?.lotCle ?? null, id: a.lotId, libelle: a.logement }],
        interne: true, horsGestion: false, rattachement: { position: 'one_shot', retires: [] } }, { id: null, libelle: AUTEUR_ALERTE_AUTO });
      parties.push({ objet: mail.objet, rang: a.rang, a: [destinataire] });
    } catch (e) {
      echecs += 1;
      await query(`INSERT INTO gestion_location_alerte_entretien_passage (jour, sorte, envoyes, detail) VALUES ($1, 'echec', 0, $2::jsonb)`,
        [m.jour, JSON.stringify({ alerte: resume(a), motif: (e as Error)?.message ?? 'mise en file impossible' })]).catch(() => undefined);
    }
  }
  (d.lancer ?? (() => { void import('../gestion/travailleurEnvoiReel').then((t) => t.lancerPasseEnFond()); }))();
  return { etat: 'passe', jour: m.jour, envoyes: parties.length, echecs, alertes: parties };
}

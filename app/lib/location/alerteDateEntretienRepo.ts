import { query, withTransaction } from '../db/client';
import { adresseApplication } from '../gestion/adresseApplication';
import { chargerConfigGestion } from '../gestion/config';
import type { Auteur } from '../gestion/gestes';
import { colonneExisteMemo } from './sondeLocation';
import { sqlEnGestion } from './suiviEntretienRepo';
import { libelleEntretien, type SorteEntretien } from './entretien';
import { ADRESSE_ALERTE_RECETTE, BASE_LIENS_RECETTE, enRecette } from './alerteEntretienRepo';
import type { DepsRappels } from './rappelEntretienRepo';
import { cleEnvoiAlerteDate, destinatairesAlerteDate, mailAlerteDate, type AlerteDate, type DeclencheurDate } from './alerteDateEntretien';

/**
 * ══ 🔴🔴 L'ALERTE INTERNE « DATE D'ENTRETIEN À RENSEIGNER » : LE DÉCLENCHEMENT (Arno, 01/12/2026, 18h04). IMPUR (base, mise en file). ════════════════════
 * Appelée APRÈS la fin de la transaction qui a écrit le bien, par les deux seules portes : `enregistrerEntretiens` quand « Entretien à prévoir » PASSE à Oui
 * (création du bien comprise) et `transitionStatutAvecSuites` quand le bien PASSE en gestion. Elle relit la base (ce qui est validé) :
 *   · le bien est en gestion, « Entretien à prévoir » = Oui, au moins un entretien sans date anniversaire → sinon rien ;
 *   · interrupteur « Alertes internes : date d'entretien à renseigner » coupé (une dernière ligne « non ») → rien (aucune trace : rien de rattrapé ensuite) ;
 *   · SOUS VERROU, la TRACE de chaque entretien sans date encore jamais signalé (une seule fois par entretien) et une ligne « alerte interne » au journal du
 *     bien, VALIDÉES ; PUIS un mail INTERNE par destinataire, de la boîte Gestion, rattaché au bien (son historique, la boîte générale). Rien à signaler : rien.
 * Jamais de sweep : rien de rétroactif. Sans la 535 : rien ne part. Ne lève jamais (le geste qui l'appelle n'est pas défait).
 */
export const AUTEUR_ALERTE_DATE = 'Alerte automatique : date d’entretien à renseigner';
export const alerteDateDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_location_alerte_date_entretien', 'entretien_id');

export interface EtatInterrupteurDate { actif: boolean; poseLe: string | null; posePar: string | null }
/** ACTIVÉ par défaut (aucune ligne) ; la dernière ligne fait foi. */
export async function lireInterrupteurDate(): Promise<EtatInterrupteurDate & { disponible: boolean; journal: { le: string; actif: boolean; par: string }[] }> {
  if (!(await alerteDateDisponible())) return { disponible: false, actif: false, poseLe: null, posePar: null, journal: [] };
  const { rows } = await query<{ actif: boolean; le: string; par: string }>(
    `SELECT actif, to_char(pose_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le, pose_par AS par
       FROM gestion_location_alerte_date_entretien_interrupteur ORDER BY pose_le DESC, id DESC LIMIT 20`);
  const r = rows[0];
  return { disponible: true, actif: r === undefined ? true : r.actif === true, poseLe: r?.le ?? null, posePar: r?.par ?? null,
    journal: rows.map((x) => ({ le: x.le, actif: x.actif === true, par: x.par })) };
}
export async function poserInterrupteurDate(actif: boolean, auteur: { libelle: string }): Promise<{ etat: 'ok' } | { etat: 'sans_schema' }> {
  if (!(await alerteDateDisponible())) return { etat: 'sans_schema' };
  await query('INSERT INTO gestion_location_alerte_date_entretien_interrupteur (actif, pose_par) VALUES ($1, $2)', [actif, auteur.libelle.trim() || 'inconnu']);
  return { etat: 'ok' };
}

export type IssueAlerteDate =
  | { etat: 'sans_schema' | 'rien_a_signaler' | 'interrupteur_coupe' | 'deja_signale' | 'module_inactif' }
  | { etat: 'envoye'; a: string[]; objet: string; echecs: number };

/** L'alerte d'UN bien (voir l'en-tête). */
export async function signalerDateARenseigner(lotId: number, auteur: Auteur, declencheur: DeclencheurDate,
  d: Omit<DepsRappels, 'signature'> & { env?: Record<string, string | undefined> } = {}): Promise<IssueAlerteDate> {
  try {
    if (!(await alerteDateDisponible())) return { etat: 'sans_schema' };
    const enGestion = await sqlEnGestion('lo');
    const { rows: ent } = await query<{ id: string; sorte: SorteEntretien; nom: string | null }>(
      `SELECT e.id::text, e.sorte, e.nom FROM gestion_lot_entretien e JOIN gestion_annuaire_lot lo ON lo.id = e.lot_id
        WHERE e.lot_id = $1 AND e.retire_le IS NULL AND e.date_anniversaire IS NULL AND lo.entretien_a_prevoir IS TRUE AND ${enGestion}
        ORDER BY CASE e.sorte WHEN 'chaudiere' THEN 0 WHEN 'ramonage' THEN 1 ELSE 2 END, e.id`, [lotId]);
    if (ent.length === 0) return { etat: 'rien_a_signaler' };
    const inter = await lireInterrupteurDate();
    if (!inter.actif) return { etat: 'interrupteur_coupe' };
  // 🔴🔴 (Arno, 02/12/2026, 10h34) le MODULE inactif : AUCUN envoi automatique ni alerte, quel que soit l'interrupteur des Paramètres (contrôlé ici, à chaque envoi)
    if (!(await (await import('../suivis/modulesSuivisRepo')).moduleSuiviActif('entretiens'))) return { etat: 'module_inactif' };
    const env = d.env ?? process.env;
    const base = (await query<{ b: string }>('SELECT current_database() AS b')).rows[0]?.b ?? null;
    const recette = enRecette(env, base);
    const { rows: c } = await query<{ e: string | null }>("SELECT identifiant AS e FROM admin_utilisateur WHERE id = $1 AND identifiant LIKE '%@%'", [auteur.id ?? -1]);
    const a = destinatairesAlerteDate({ auteur: c[0]?.e ?? null, gestion: (await chargerConfigGestion()).adresseGestion, recette, adresseRecette: ADRESSE_ALERTE_RECETTE });
    if (a.length === 0) return { etat: 'rien_a_signaler' };
    const bien = await lireBien(lotId);
    const traces = await withTransaction(async (q) => {
      await q('SELECT pg_advisory_xact_lock(535, $1::int)', [lotId]);
      const poses: { id: number; libelle: string }[] = [];
      for (const e of ent) {
        const x = await q<{ id: string }>(`INSERT INTO gestion_location_alerte_date_entretien (lot_id, entretien_id, declencheur, auteur_libelle, destinataires, cle_idempotence)
          VALUES ($1, $2, $3, $4, $5::text[], $6) ON CONFLICT (entretien_id) DO NOTHING RETURNING id::text`,
          [lotId, Number(e.id), declencheur, auteur.libelle, a, `entretien-date-a-renseigner:${lotId}:${e.id}`]);
        if (x.rows.length > 0) poses.push({ id: Number(e.id), libelle: libelleEntretien(e) });
      }
      if (poses.length > 0) {
        await q(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, 'location_entretien_alerte_interne', $2, NULL, $3)`,
          [lotId, `alerte interne : date d’entretien à renseigner (${poses.map((p) => p.libelle).join(', ')}) — à ${a.join(', ')}`, AUTEUR_ALERTE_DATE]);
      }
      return poses;
    });
    if (traces.length === 0) return { etat: 'deja_signale' };
    const alerte: AlerteDate = { lotId, logement: bien.logement, cleLigne: bien.cleLigne, entretiens: traces.map((t) => t.libelle), proprietaires: bien.proprietaires,
      locataires: bien.locataires, auteur: auteur.libelle, valideLe: maintenantParis(d.maintenant ?? new Date()), declencheur };
    const mail = mailAlerteDate(alerte, { base: recette ? BASE_LIENS_RECETTE : adresseApplication(env).base, recette });
    const enFile = d.enFile ?? (await import('../gestion/fileEnvoiRepo')).mettreEnFile;
    let echecs = 0;
    for (const dest of a) {
      try {
        await enFile({ cleIdempotence: cleEnvoiAlerteDate(lotId, traces.map((t) => t.id), dest), brouillonId: null, filId: null, repondAMessageId: null, voie: 'nouveau',
          a: [dest], cc: [], cci: [], objet: mail.objet, corps: mail.texte, corpsHtml: mail.html,
          cibles: [{ sorte: 'lot', cle: bien.lotCle, id: lotId, libelle: bien.logement }],
          interne: true, horsGestion: false, rattachement: { position: 'one_shot', retires: [] } }, { id: null, libelle: AUTEUR_ALERTE_DATE });
      } catch (e) { echecs += 1; console.warn('[entretiens] alerte « date à renseigner » non mise en file : %s', (e as Error)?.message ?? 'erreur'); }
    }
    (d.lancer ?? (() => { void import('../gestion/travailleurEnvoiReel').then((t) => t.lancerPasseEnFond()); }))();
    return { etat: 'envoye', a, objet: mail.objet, echecs };
  } catch (e) {
    console.warn('[entretiens] alerte « date à renseigner » : %s', (e as Error)?.message ?? 'erreur');
    return { etat: 'rien_a_signaler' };
  }
}

const maintenantParis = (m: Date): string => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }).format(m).replace(' ', ' à ');

/** Le bien pour le mail : adresse, clé WIPPIMMO, propriétaires, locataires en place, la clé de SA ligne dans Entretiens. LECTURE SEULE. */
async function lireBien(lotId: number): Promise<{ logement: string; lotCle: string | null; proprietaires: string[]; locataires: string[]; cleLigne: string }> {
  const indivision = await colonneExisteMemo('gestion_annuaire_lot_proprietaire', 'proprietaire_id');
  const { rows: l } = await query<{ logement: string | null; cle: string | null }>(
    `SELECT nullif(concat_ws(', ', nullif(btrim(adresse), ''), nullif(concat_ws(' ', nullif(btrim(code_postal), ''), nullif(btrim(commune), '')), '')), '') AS logement,
            wippimmo_id::text AS cle FROM gestion_annuaire_lot WHERE id = $1`, [lotId]);
  const { rows: p } = await query<{ pid: string; nom: string }>(
    `SELECT p.id::text AS pid, coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(p.prenom), ''), p.nom)), ''), nullif(btrim(p.nom_complet), ''), '—') AS nom
       FROM (SELECT proprietaire_id AS pid, 0 AS rang FROM gestion_annuaire_lot WHERE id = $1 AND proprietaire_id IS NOT NULL
             ${indivision ? 'UNION SELECT proprietaire_id, 1 FROM gestion_annuaire_lot_proprietaire WHERE lot_id = $1 AND jusqu_a IS NULL' : ''}) x
       JOIN gestion_annuaire_proprietaire p ON p.id = x.pid ORDER BY x.rang, p.id`, [lotId]);
  const { rows: o } = await query<{ loc: string; nom: string }>(
    `SELECT o.locataire_id::text AS loc, coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(t.prenom), ''), t.nom)), ''), '—') AS nom
       FROM gestion_annuaire_occupation o JOIN gestion_annuaire_locataire t ON t.id = o.locataire_id
      WHERE o.lot_id = $1 AND o.sortie IS NULL AND o.absent_le IS NULL ORDER BY o.id`, [lotId]);
  const cleLigne = o[0] !== undefined ? `${lotId}-${o[0].loc}` : p[0] !== undefined ? `${lotId}-p${p[0].pid}` : `${lotId}-p0`;
  return { logement: l[0]?.logement ?? `Bien ${lotId}`, lotCle: l[0]?.cle ?? null, proprietaires: p.map((x) => x.nom), locataires: o.map((x) => x.nom), cleLigne };
}

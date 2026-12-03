import { query, withTransaction } from '../db/client';
// 🔴🔴 (Arno, 03/12/2026) un mail de suivi part TOUJOURS avec le bien de sa ligne (sa clé) — sinon rien n'est mis en file, l'échec est journalisé
import { exigerBienDuSuivi } from './bienDuSuivi';
import { brouillonMailSyndic, formulePour } from '../gestion/mailSyndic';
import { momentParis } from './alerteVingt';
import { colonneExisteMemo } from './sondeLocation';
import { lireSuiviEntretiens } from './suiviEntretienRepo';
import { mailsEntretienDisponible } from './mailEntretienRepo';
import { libelleEntretien } from './entretien';
import {
  AUTEUR_RAPPEL_AUTO, cleEnvoiRappel, cleTrace, dansLaFenetre, jourDuProchainPassage, LIBELLES_RAISON, planDuPassage, type IgnorePrevu, type RappelPrevu,
} from './rappelEntretien';
import { lireReglagesSuivi, noterEnvoi } from '../suivis/reglagesSuivisRepo';
import { lireBibliotheque } from '../suivis/modelesMailRepo';
import type { ReglagesSuivi } from '../suivis/reglagesSuivis';

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS, LOT E3 — LE RAPPEL AUTOMATIQUE À J-45 : LA PASSE (Arno, 01/12/2026, 11h34). IMPUR (base, mise en file). ════════════════
 * Appelée par la MINUTERIE DU SERVEUR WEB (`minuteriePrevisite.ts`, toutes les 5 minutes — celle qui porte déjà l'alerte du 20 %) ; elle arrive donc avec
 * la MISE EN PRODUCTION du code, sans script d'installation. Une passe :
 *   · hors de la fenêtre (jour ouvré, 9 h-11 h, Paris) : rien, rien n'est écrit ;
 *   · déjà un passage journalisé ce jour : rien (un passage par jour ; un échec de mise en file n'est jamais rejoué : la trace l'interdit, le journal le dit) ;
 *   · « Envoi automatique des rappels d'entretien » DÉSACTIVÉ (défaut, aucune ligne en base) : AUCUN mail ; le passage est journalisé (« interrupteur coupé »,
 *     avec les mails qui seraient partis) ;
 *   · sinon, SOUS VERROU : les échéances dues sans trace → la TRACE est posée (index unique : une fois par échéance et par locataire), le lien mail ↔ ligne
 *     (528, origine « automatique ») et le passage journalisés, le tout VALIDÉ ; PUIS seulement les mails sont mis en file — la file de la boîte Gestion
 *     (`mettreEnFile`, comme un mail écrit à la main) : ils partent de gestion@, le bien de la ligne pour seule cible, rattachement « suite » (les réponses
 *     en héritent), et entrent dans l'historique du bien, la boîte générale et la boîte annexe de la ligne.
 * Sans la 529 : jamais d'envoi (pas de garde contre le double envoi).
 */
export const rappelAutoDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_location_rappel_entretien_passage', 'sorte');

export interface EtatInterrupteur { actif: boolean; poseLe: string | null; posePar: string | null }
/** La dernière ligne fait foi ; aucune ligne (ou sans la 529) : DÉSACTIVÉ. LECTURE SEULE. */
export async function lireInterrupteur(): Promise<EtatInterrupteur> {
  if (!(await rappelAutoDisponible())) return { actif: false, poseLe: null, posePar: null };
  const { rows } = await query<{ actif: boolean; le: string; par: string }>(
    `SELECT actif, to_char(pose_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le, pose_par AS par
       FROM gestion_location_rappel_entretien_interrupteur ORDER BY pose_le DESC, id DESC LIMIT 1`);
  const r = rows[0];
  return r === undefined ? { actif: false, poseLe: null, posePar: null } : { actif: r.actif === true, poseLe: r.le, posePar: r.par };
}

/** Poser l'interrupteur (une ligne de plus ; rien ne s'efface). */
export async function poserInterrupteur(actif: boolean, auteur: { libelle: string }): Promise<{ etat: 'ok' } | { etat: 'sans_schema' }> {
  if (!(await rappelAutoDisponible())) return { etat: 'sans_schema' };
  await query('INSERT INTO gestion_location_rappel_entretien_interrupteur (actif, pose_par) VALUES ($1, $2)', [actif, auteur.libelle.trim() || 'inconnu']);
  return { etat: 'ok' };
}

/** Les traces déjà posées (locataire:entretien:date). LECTURE SEULE. */
async function tracesPosees(q: typeof query = query): Promise<Set<string>> {
  const { rows } = await q<{ loc: string; ent: string; d: string }>(
    `SELECT ${(await colonneExisteMemo('gestion_location_rappel_entretien', 'proprietaire_id')) ? "coalesce(locataire_id::text, 'p' || proprietaire_id::text)" : 'locataire_id::text'} AS loc, entretien_id::text AS ent, date_anniversaire::text AS d FROM gestion_location_rappel_entretien`);
  // 🔴 (16h20) « 12 » : un locataire ; « p12 » : le propriétaire d'un bien vacant
  return new Set(rows.map((r) => cleTrace(r.loc, Number(r.ent), r.d)));
}

const resumeRappel = (r: RappelPrevu) => ({ cle: r.cle, logement: r.logement, locataire: r.locataire, a: r.a,
  entretiens: r.echeances.map((e) => ({ libelle: libelleEntretien(e), date: e.dateAnniversaire })) });
const resumeIgnore = (i: IgnorePrevu) => ({ ...i, motif: LIBELLES_RAISON[i.raison] });

export interface ApercuRappels {
  disponible: boolean; interrupteur: EtatInterrupteur; jour: string;
  /** 🔴 (03/12/2026) les réglages du suivi (Paramètres › Suivis › Entretiens) qui ont servi à l'aperçu */ reglages: ReglagesSuivi;
  rappels: ReturnType<typeof resumeRappel>[]; ignores: ReturnType<typeof resumeIgnore>[];
  passages: { jour: string; sorte: string; envoyes: number; ignores: number; le: string; detail: unknown }[];
}

/** 🔴 « Mails qui partiraient au prochain passage » (locataire, bien, entretiens, date) et le journal des derniers passages. LECTURE SEULE. */
export async function apercuRappels(o: { maintenant?: Date } = {}): Promise<ApercuRappels> {
  const m = momentParis(o.maintenant ?? new Date());
  const reglages = await lireReglagesSuivi('entretiens');
  const jour = jourDuProchainPassage(m, reglages);
  const disponible = await rappelAutoDisponible();
  const interrupteur = await lireInterrupteur();
  const lu = await lireSuiviEntretiens({ nonLus: false, aujourdhui: jour });
  // 🔴🔴 (Arno, 04/12/2026) un sujet = un seul destinataire : locataire en place à la date anniversaire, sinon propriétaire
  const lignes = await (await import('../suivis/destinataireDossierRepo')).lignesDesEnvoisAuto(lu.lignes);
  const plan = planDuPassage(lignes, jour, disponible ? await tracesPosees() : new Set(), reglages, await lireBibliotheque('entretiens'));
  const passages = !disponible ? [] : (await query<{ jour: string; sorte: string; envoyes: number; ignores: number; le: string; detail: unknown }>(
    `SELECT jour::text, sorte, envoyes, ignores, to_char(passe_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le, detail
       FROM gestion_location_rappel_entretien_passage ORDER BY passe_le DESC, id DESC LIMIT 30`)).rows;
  return { disponible, interrupteur, jour, reglages, rappels: plan.rappels.map(resumeRappel), ignores: plan.ignores.map(resumeIgnore), passages };
}

export type IssueRappels =
  | { etat: 'hors_fenetre' | 'sans_schema' | 'deja_passe' | 'module_inactif'; jour: string }
  | { etat: 'interrupteur_coupe'; jour: string; auraientPu: number }
  | { etat: 'passe'; jour: string; envoyes: number; ignores: number; echecs: number };

export interface DepsRappels {
  maintenant?: Date;
  /** la mise en file de la boîte Gestion (absente : la vraie, `mettreEnFile`) ; rend l'identifiant, `null` si la clé existait déjà */
  enFile?: (d: Parameters<typeof import('../gestion/fileEnvoiRepo').mettreEnFile>[0], auteur: { id: number | null; libelle: string }) => Promise<number | null>;
  /** réveiller le travailleur d'envoi (absent : le vrai) */
  lancer?: () => void;
  /** la signature de la boîte Gestion (absente : la vraie, lue chez Gmail ; vide si Gmail ne répond pas) */
  signature?: () => Promise<string>;
}

/** UNE PASSE (voir l'en-tête). Ne lève pas pour un mail : un échec de mise en file est journalisé (« echec »), les autres partent. */
export async function passeRappelsEntretien(d: DepsRappels = {}): Promise<IssueRappels> {
  const m = momentParis(d.maintenant ?? new Date());
  // 🔴🔴 (03/12/2026) le créneau, le jour du rappel et le modèle : les réglages du suivi (valeurs d'avant par défaut)
  const reglages = await lireReglagesSuivi('entretiens');
  if (!dansLaFenetre(m, reglages)) return { etat: 'hors_fenetre', jour: m.jour };
  // 🔴🔴 (Arno, 02/12/2026, 10h34) le MODULE inactif : AUCUN envoi automatique ni alerte, quel que soit l'interrupteur des Paramètres (contrôlé ici, à chaque envoi)
  if (!(await (await import('../suivis/modulesSuivisRepo')).moduleSuiviActif('entretiens'))) return { etat: 'module_inactif', jour: m.jour };
  if (!(await rappelAutoDisponible())) return { etat: 'sans_schema', jour: m.jour };
  const dejaPasse = async (q: typeof query): Promise<boolean> => Number((await q<{ n: string }>(
    `SELECT count(*)::text AS n FROM gestion_location_rappel_entretien_passage WHERE jour = $1 AND sorte IN ('passage', 'interrupteur_coupe')`, [m.jour])).rows[0]?.n ?? 0) > 0;
  if (await dejaPasse(query)) return { etat: 'deja_passe', jour: m.jour };
  const lu = await lireSuiviEntretiens({ nonLus: false, aujourdhui: m.jour });
  // 🔴🔴 (Arno, 04/12/2026) un sujet = un seul destinataire : locataire en place à la date anniversaire, sinon propriétaire
  const lignesAuto = await (await import('../suivis/destinataireDossierRepo')).lignesDesEnvoisAuto(lu.lignes);
  const avec528 = await mailsEntretienDisponible();
  const avec533 = await colonneExisteMemo('gestion_location_rappel_entretien', 'proprietaire_id');
  const biblio = await lireBibliotheque('entretiens');
  const decision = await withTransaction(async (q) => {
    // un seul passage à la fois ; tout est relu SOUS le verrou (deux processus, deux passes)
    await q('SELECT pg_advisory_xact_lock(529, 1)');
    if (await dejaPasse(q as typeof query)) return { etat: 'deja_passe' as const };
    const inter = await q<{ actif: boolean }>('SELECT actif FROM gestion_location_rappel_entretien_interrupteur ORDER BY pose_le DESC, id DESC LIMIT 1');
    const plan = planDuPassage(lignesAuto, m.jour, await tracesPosees(q as typeof query), reglages, biblio);
    const detail = { rappels: plan.rappels.map(resumeRappel), ignores: plan.ignores.map(resumeIgnore) };
    if (inter.rows[0]?.actif !== true) {
      await q(`INSERT INTO gestion_location_rappel_entretien_passage (jour, sorte, envoyes, ignores, detail) VALUES ($1, 'interrupteur_coupe', 0, $2, $3::jsonb)`,
        [m.jour, plan.ignores.length, JSON.stringify(detail)]);
      return { etat: 'interrupteur_coupe' as const, auraientPu: plan.rappels.length };
    }
    // 🔴 LA TRACE AVANT L'ENVOI : une ligne par échéance ; une échéance déjà tracée (passe concurrente, rejeu) n'envoie rien
    const retenus: RappelPrevu[] = [];
    for (const r of plan.rappels) {
      const proprio = r.pour === 'proprietaire';
      // 🔴 (16h20) le propriétaire d'un bien vacant : seulement avec la 533 (sans elle, sa trace ne peut pas être posée — donc rien ne part)
      if (proprio && !avec533) continue;
      const cle = cleEnvoiRappel(r.lotId, proprio ? `p${r.locataireId}` : r.locataireId, m.jour);
      let posees = 0;
      for (const e of r.echeances) {
        const x = proprio
          ? await q(`INSERT INTO gestion_location_rappel_entretien (lot_id, proprietaire_id, entretien_id, date_anniversaire, cle_idempotence)
              VALUES ($1, $2, $3, $4::date, $5) ON CONFLICT DO NOTHING RETURNING id`, [r.lotId, r.locataireId, e.entretienId, e.dateAnniversaire, cle])
          : await q(`INSERT INTO gestion_location_rappel_entretien (lot_id, locataire_id, entretien_id, date_anniversaire, cle_idempotence)
          VALUES ($1, $2, $3, $4::date, $5) ON CONFLICT (locataire_id, entretien_id, date_anniversaire) DO NOTHING RETURNING id`,
          [r.lotId, r.locataireId, e.entretienId, e.dateAnniversaire, cle]);
        posees += x.rows.length;
      }
      if (posees === 0) continue;
      if (avec528 && proprio) await q(`INSERT INTO gestion_location_mail_entretien (lot_id, proprietaire_id, cle_idempotence, modele, origine) VALUES ($1, $2, $3, $4, 'automatique')
        ON CONFLICT (cle_idempotence) DO NOTHING`, [r.lotId, r.locataireId, cle, r.modele]);
      else if (avec528) await q(`INSERT INTO gestion_location_mail_entretien (lot_id, locataire_id, cle_idempotence, modele, origine) VALUES ($1, $2, $3, $4, 'automatique')
        ON CONFLICT (cle_idempotence) DO NOTHING`, [r.lotId, r.locataireId, cle, r.modele]);
      // 🔴🔴 (03/12/2026) le journal des envois par échéance : « premier envoi » (le calcul des relances part de là)
      const premiere = [...r.echeances].sort((a, b) => String(a.dateAnniversaire).localeCompare(String(b.dateAnniversaire)))[0];
      await noterEnvoi(q, 'entretiens', { lotId: r.lotId, personne: proprio ? `p${r.locataireId}` : String(r.locataireId), echeance: `${premiere.entretienId}:${premiere.dateAnniversaire}`,
        sorte: 'premier', modele: r.modele, jour: m.jour, cle, par: AUTEUR_RAPPEL_AUTO, ...(r.motifDestinataire !== undefined ? { motif: r.motifDestinataire } : {}) });
      retenus.push(r);
    }
    await q(`INSERT INTO gestion_location_rappel_entretien_passage (jour, sorte, envoyes, ignores, detail) VALUES ($1, 'passage', $2, $3, $4::jsonb)`,
      [m.jour, retenus.length, plan.ignores.length, JSON.stringify({ ...detail, rappels: retenus.map(resumeRappel) })]);
    return { etat: 'passe' as const, retenus, ignores: plan.ignores.length };
  });
  if (decision.etat === 'deja_passe') return { etat: 'deja_passe', jour: m.jour };
  if (decision.etat === 'interrupteur_coupe') return { etat: 'interrupteur_coupe', jour: m.jour, auraientPu: decision.auraientPu };
  if (decision.retenus.length === 0) return { etat: 'passe', jour: m.jour, envoyes: 0, ignores: decision.ignores, echecs: 0 };
  // PUIS la mise en file (la trace est validée : un rejeu n'enverra jamais deux fois)
  const enFile = d.enFile ?? (await import('../gestion/fileEnvoiRepo')).mettreEnFile;
  const signature = await (d.signature ?? (async () => (await import('../gestion/signatureImagesReel')).signatureHtmlDeGestion().catch(() => '')))();
  let echecs = 0;
  for (const r of decision.retenus) {
    const formule = formulePour(r.a, {});
    const c = brouillonMailSyndic({ objet: r.objet, surlignage: null, corps: `${formule}\n\n${r.texte}\n\n\n` }, { html: signature });
    try {
      await enFile({ cleIdempotence: cleEnvoiRappel(r.lotId, r.pour === 'proprietaire' ? `p${r.locataireId}` : r.locataireId, m.jour), brouillonId: null, filId: null, repondAMessageId: null, voie: 'nouveau',
        a: r.a, cc: [], cci: [], objet: c.objet, corps: c.corps, corpsHtml: c.corpsHtml,
        cibles: exigerBienDuSuivi([{ sorte: 'lot' as const, cle: lu.lignes.find((x) => x.cle === r.cle)?.lotCle ?? null, id: r.lotId, libelle: r.logement }]),
        interne: false, horsGestion: false, rattachement: { position: 'suite', retires: [] } }, { id: null, libelle: AUTEUR_RAPPEL_AUTO });
    } catch (e) {
      echecs += 1;
      await query(`INSERT INTO gestion_location_rappel_entretien_passage (jour, sorte, envoyes, ignores, detail) VALUES ($1, 'echec', 0, 0, $2::jsonb)`,
        [m.jour, JSON.stringify({ rappel: resumeRappel(r), motif: (e as Error)?.message ?? 'mise en file impossible' })]).catch(() => undefined);
    }
  }
  (d.lancer ?? (() => { void import('../gestion/travailleurEnvoiReel').then((t) => t.lancerPasseEnFond()); }))();
  return { etat: 'passe', jour: m.jour, envoyes: decision.retenus.length - echecs, ignores: decision.ignores, echecs };
}

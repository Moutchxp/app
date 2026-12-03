import { query, withTransaction } from '../db/client';
// 🔴🔴 (Arno, 03/12/2026) un mail de suivi part TOUJOURS avec le bien de sa ligne (sa clé) — sinon rien n'est mis en file, l'échec est journalisé
import { exigerBienDuSuivi } from '../location/bienDuSuivi';
import { adresseApplication } from '../gestion/adresseApplication';
import { chargerConfigGestion } from '../gestion/config';
import { brouillonMailSyndic, formulePour } from '../gestion/mailSyndic';
import { momentParis } from '../location/alerteVingt';
import { dansLaFenetre, jourDuProchainPassage } from '../location/rappelEntretien';
import { ADRESSE_ALERTE_RECETTE, BASE_LIENS_RECETTE, enRecette } from '../location/alerteEntretienRepo';
import type { DepsRappels } from '../location/rappelEntretienRepo';
import { LIBELLES_RESULTAT_APPEL } from '../location/mailEntretien';
import { categorieDesEcheances } from './moteurSuivi';
import { CONFIGS_SUIVIS } from './configSuivis';
import { cleModeleSuivi, type CleSuiviAnnuel } from './modelesSuivis';
import { lireMailsDuSuivi, lireSuiviAnnuel, suivisAnnuelsDisponibles } from './suiviAnnuelRepo';
import { mentionAvisNonRecu } from './calendrierTaxeFonciere';
import { moduleSuiviActif } from './modulesSuivisRepo';
import { lireReglagesSuivi, noterEnvoi } from './reglagesSuivisRepo';
import { lireBibliotheque } from './modelesMailRepo';
import type { ReglagesSuivi } from './reglagesSuivis';
import {
  cleEnvoiAlerteSuivi, cleEnvoiQuinzeSeptembre, cleEnvoiRappelSuivi, cleTraceAlerteSuivi, cleTraceQuinzeSeptembre, cleTraceRappelSuivi, jourDuMailQuinzeSeptembre, mailAlerteDateSuivi,
  mailAlerteSuivi, personneAlerte, planAlertesSuivi, planMailQuinzeSeptembre, planRappelsSuivi,
  type AlerteSuiviPrevue, type HistoriqueSuivi, type MailQuinzeSeptembrePrevu, type RappelSuiviPrevu,
} from './passagesSuivis';
import { noterAutresBiensDuMail } from './suiviAnnuelRepo';

/**
 * ══ 🔴🔴 LES PASSAGES AUTOMATIQUES DES SUIVIS ANNUELS (Arno, 01/12/2026, 21h28) — LES PASSES. IMPUR (base, mise en file). ═══════════════════════════════
 * Le schéma des Entretiens (lots E3, F1, 535), pour chaque suivi : appelées par la minuterie du serveur web (toutes les 5 minutes) ; hors de la fenêtre (jour
 * ouvré, 9 h-11 h, Paris) : rien ; un passage par jour et par envoi ; interrupteur DÉSACTIVÉ (défaut : aucune ligne en base) → AUCUN mail, le passage est
 * journalisé avec ce qui serait parti ; sinon, SOUS VERROU, la TRACE est posée (index unique) et le passage journalisé, PUIS les mails sont mis en file.
 * 🔴 EN RECETTE (mode recette, ou base `svav_recette`) : les alertes internes vont à a.jorel@sansvisavis.com, « [RECETTE] » en tête d'objet ; les mails aux
 * locataires et propriétaires passent par la file, interceptée en recette (seule l'adresse a.jorel@ reçoit pour de vrai).
 */
export type SorteInterrupteur = 'rappel' | 'alerte' | 'alerte_date';
export interface EtatInterrupteurSuivi { actif: boolean; poseLe: string | null; posePar: string | null }
const AUTEUR: Record<SorteInterrupteur, string> = { rappel: 'Rappel automatique', alerte: 'Alerte automatique', alerte_date: 'Alerte « date à renseigner »' };
const auteurDe = (c: CleSuiviAnnuel, s: SorteInterrupteur): string => `${AUTEUR[s]} — ${CONFIGS_SUIVIS[c]!.titre}`;
const VERROU: Record<CleSuiviAnnuel, number> = { assurance_locataire: 1, assurance_pno: 2, taxe_fonciere: 3 };
const VERROU_ENVOI: Record<SorteInterrupteur, number> = { rappel: 10, alerte: 20, alerte_date: 30 };

/** La dernière ligne fait foi ; aucune ligne (ou sans la 537) : DÉSACTIVÉ. LECTURE SEULE. */
export async function lireInterrupteurSuivi(c: CleSuiviAnnuel, s: SorteInterrupteur): Promise<EtatInterrupteurSuivi & { journal: { le: string; actif: boolean; par: string }[] }> {
  if (!(await suivisAnnuelsDisponibles())) return { actif: false, poseLe: null, posePar: null, journal: [] };
  const { rows } = await query<{ actif: boolean; le: string; par: string }>(
    `SELECT actif, to_char(pose_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le, pose_par AS par FROM gestion_suivi_interrupteur
      WHERE suivi = $1 AND sorte = $2 ORDER BY pose_le DESC, id DESC LIMIT 20`, [c, s]);
  const r = rows[0];
  return { actif: r?.actif === true, poseLe: r?.le ?? null, posePar: r?.par ?? null, journal: rows.map((x) => ({ le: x.le, actif: x.actif, par: x.par })) };
}
/** Poser un interrupteur (une ligne de plus ; rien ne s'efface). */
export async function poserInterrupteurSuivi(c: CleSuiviAnnuel, s: SorteInterrupteur, actif: boolean, auteur: { libelle: string }): Promise<{ etat: 'ok' } | { etat: 'sans_schema' }> {
  if (!(await suivisAnnuelsDisponibles())) return { etat: 'sans_schema' };
  await query('INSERT INTO gestion_suivi_interrupteur (suivi, sorte, actif, pose_par) VALUES ($1, $2, $3, $4)', [c, s, actif, auteur.libelle.trim() || 'inconnu']);
  return { etat: 'ok' };
}

async function tracesRappels(c: CleSuiviAnnuel, q: typeof query = query): Promise<Set<string>> {
  const { rows } = await q<{ lot: string; p: string; e: string }>('SELECT lot_id::text AS lot, personne AS p, echeance::text AS e FROM gestion_suivi_rappel WHERE suivi = $1', [c]);
  return new Set(rows.map((r) => cleTraceRappelSuivi(c, Number(r.lot), r.p, r.e)));
}
async function tracesAlertes(c: CleSuiviAnnuel, q: typeof query = query): Promise<Set<string>> {
  const { rows } = await q<{ lot: string; p: string; e: string; r: number }>('SELECT lot_id::text AS lot, personne AS p, echeance::text AS e, rang AS r FROM gestion_suivi_alerte WHERE suivi = $1', [c]);
  return new Set(rows.map((r) => cleTraceAlerteSuivi(c, Number(r.lot), r.p, r.e, Number(r.r))));
}
const resumeRappel = (r: RappelSuiviPrevu) => ({ cle: r.cle, logement: r.logement, nom: r.nom, a: r.a, echeance: r.echeance });
/** 🔴 (Arno, 02/12/2026) le mail du 15 septembre, résumé pour l'aperçu et le journal : le propriétaire, ses adresses, ses biens. */
const resumeQuinze = (m: MailQuinzeSeptembrePrevu) => ({ cle: m.personne, logement: m.lots.map((b) => `${b.logement}${b.vacant ? ' (actuellement vacant)' : ''}`).join(' · '),
  nom: m.nom, a: m.a, echeance: `${m.annee}-10-15`, biens: m.lots.length });
/** Les traces du mail du 15 septembre : « p{id}:{année} » (la trace au 15/09 de l'année). */
async function tracesQuinzeSeptembre(q: typeof query = query): Promise<Set<string>> {
  const { rows } = await q<{ p: string; a: string }>(`SELECT personne AS p, extract(year FROM echeance)::int::text AS a FROM gestion_suivi_rappel
    WHERE suivi = 'taxe_fonciere' AND to_char(echeance, 'MM-DD') = '09-15'`);
  return new Set(rows.map((r) => cleTraceQuinzeSeptembre(r.p, Number(r.a))));
}
/** 🔴 Le jour du PROCHAIN mail du 15 septembre (aujourd'hui compris) : celui de l'aperçu. PUR. */
export const prochainQuinzeSeptembre = (jour: string, r?: ReglagesSuivi): string => {
  const a = Number(jour.slice(0, 4));
  return jourDuMailQuinzeSeptembre(a, r) >= jour ? jourDuMailQuinzeSeptembre(a, r) : jourDuMailQuinzeSeptembre(a + 1, r);
};
const resumeAlerte = (a: AlerteSuiviPrevue) => ({ cle: a.cle, logement: a.logement, echeance: a.echeance, rang: a.rang, joursRetard: a.joursRetard });

async function passagesDuJour(c: CleSuiviAnnuel, envoi: SorteInterrupteur, jour: string, q: typeof query = query): Promise<boolean> {
  return Number((await q<{ n: string }>(`SELECT count(*)::text AS n FROM gestion_suivi_passage WHERE suivi = $1 AND envoi = $2 AND jour = $3 AND sorte IN ('passage', 'interrupteur_coupe')`,
    [c, envoi, jour])).rows[0]?.n ?? 0) > 0;
}
async function journalDesPassages(c: CleSuiviAnnuel, envoi: SorteInterrupteur): Promise<{ jour: string; sorte: string; envoyes: number; ignores: number; le: string; detail: unknown }[]> {
  return (await query<{ jour: string; sorte: string; envoyes: number; ignores: number; le: string; detail: unknown }>(
    `SELECT jour::text, sorte, envoyes, ignores, to_char(passe_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le, detail
       FROM gestion_suivi_passage WHERE suivi = $1 AND envoi = $2 ORDER BY passe_le DESC, id DESC LIMIT 30`, [c, envoi])).rows;
}

/** 🔴 Paramètres : les deux interrupteurs du suivi, ce qui partirait au prochain passage, et le journal. LECTURE SEULE. */
export async function apercuSuivi(c: CleSuiviAnnuel, o: { maintenant?: Date } = {}) {
  if (c === 'taxe_fonciere') return apercuTaxeFonciere(o);
  const reglages = await lireReglagesSuivi(c);
  const jour = jourDuProchainPassage(momentParis(o.maintenant ?? new Date()), reglages);
  const disponible = await suivisAnnuelsDisponibles();
  const lu = await lireSuiviAnnuel(c, { nonLus: false, aujourdhui: jour });
  const plan = disponible ? planRappelsSuivi(c, lu.lignes, jour, await tracesRappels(c), reglages, await lireBibliotheque(c)) : { rappels: [], ignores: [] };
  const alertes = disponible ? planAlertesSuivi(c, lu.lignes, jour, await tracesAlertes(c), reglages) : [];
  return {
    disponible, jour, reglages,
    rappel: { interrupteur: await lireInterrupteurSuivi(c, 'rappel'), prevus: plan.rappels.map(resumeRappel), ignores: plan.ignores, passages: disponible ? await journalDesPassages(c, 'rappel') : [] },
    alerte: { interrupteur: await lireInterrupteurSuivi(c, 'alerte'), prevues: alertes.map(resumeAlerte), passages: disponible ? await journalDesPassages(c, 'alerte') : [] },
  };
}

/**
 * 🔴🔴 (Arno, 02/12/2026) Paramètres de la taxe foncière : le mail du 15 septembre — les mails qui partiraient au PROCHAIN 15/09 (le calendrier lu ce jour-là),
 * l'interrupteur et son journal ; les alertes internes comme les autres suivis. LECTURE SEULE.
 */
async function apercuTaxeFonciere(o: { maintenant?: Date }) {
  const c: CleSuiviAnnuel = 'taxe_fonciere';
  const m = momentParis(o.maintenant ?? new Date());
  const reglages = await lireReglagesSuivi(c);
  const jour = prochainQuinzeSeptembre(m.jour, reglages);
  const disponible = await suivisAnnuelsDisponibles();
  const lu = await lireSuiviAnnuel(c, { nonLus: false, aujourdhui: jour });
  const plan = disponible ? planMailQuinzeSeptembre(lu.lignes, jour, await tracesQuinzeSeptembre(), reglages, await lireBibliotheque(c)) : { mails: [], ignores: [], jourEnvoi: jour };
  const jourAlertes = jourDuProchainPassage(m, reglages);
  const luAlertes = jourAlertes === jour ? lu : await lireSuiviAnnuel(c, { nonLus: false, aujourdhui: jourAlertes });
  const alertes = disponible ? planAlertesSuivi(c, luAlertes.lignes, jourAlertes, await tracesAlertes(c), reglages) : [];
  return {
    disponible, jour, quinzeSeptembre: true as const, jourAlertes, reglages,
    rappel: { interrupteur: await lireInterrupteurSuivi(c, 'rappel'), prevus: plan.mails.map(resumeQuinze), ignores: plan.ignores, passages: disponible ? await journalDesPassages(c, 'rappel') : [] },
    alerte: { interrupteur: await lireInterrupteurSuivi(c, 'alerte'), prevues: alertes.map(resumeAlerte), passages: disponible ? await journalDesPassages(c, 'alerte') : [] },
  };
}

export type IssuePasseSuivi =
  | { etat: 'hors_fenetre' | 'sans_schema' | 'deja_passe' | 'pas_le_jour' | 'module_inactif'; jour: string }
  | { etat: 'interrupteur_coupe'; jour: string; auraientPu: number }
  | { etat: 'passe'; jour: string; envoyes: number; ignores: number; echecs: number };

const signature = async (d: DepsRappels): Promise<string> => (d.signature ?? (async () => (await import('../gestion/signatureImagesReel')).signatureHtmlDeGestion().catch(() => '')))();
const lancer = (d: DepsRappels): void => (d.lancer ?? (() => { void import('../gestion/travailleurEnvoiReel').then((t) => t.lancerPasseEnFond()); }))();

/** UNE PASSE DES RAPPELS (J-15) d'un suivi. */
export async function passeRappelsSuivi(c: CleSuiviAnnuel, d: DepsRappels = {}): Promise<IssuePasseSuivi> {
  // 🔴🔴 (Arno, 02/12/2026) la taxe foncière : le mail du 15 septembre REMPLACE le rappel J-15 — AUCUNE relance automatique aux propriétaires
  if (c === 'taxe_fonciere') return passeMailQuinzeSeptembre(d);
  const m = momentParis(d.maintenant ?? new Date());
  const reglages = await lireReglagesSuivi(c);
  if (!dansLaFenetre(m, reglages)) return { etat: 'hors_fenetre', jour: m.jour };
  // 🔴🔴 (Arno, 02/12/2026, 10h34) le MODULE inactif : AUCUN envoi automatique ni alerte, quel que soit l'interrupteur des Paramètres (contrôlé ici, à chaque envoi)
  if (!(await moduleSuiviActif(c))) return { etat: 'module_inactif', jour: m.jour };
  if (!(await suivisAnnuelsDisponibles())) return { etat: 'sans_schema', jour: m.jour };
  if (await passagesDuJour(c, 'rappel', m.jour)) return { etat: 'deja_passe', jour: m.jour };
  const lu = await lireSuiviAnnuel(c, { nonLus: false, aujourdhui: m.jour });
  const biblio = await lireBibliotheque(c);
  const decision = await withTransaction(async (q) => {
    await q('SELECT pg_advisory_xact_lock(537, $1::int)', [VERROU[c] * 100 + VERROU_ENVOI.rappel]);
    if (await passagesDuJour(c, 'rappel', m.jour, q as typeof query)) return { etat: 'deja_passe' as const };
    if (!(await moduleSuiviActif(c))) return { etat: 'module_inactif' as const };
    const inter = await q<{ actif: boolean }>(`SELECT actif FROM gestion_suivi_interrupteur WHERE suivi = $1 AND sorte = 'rappel' ORDER BY pose_le DESC, id DESC LIMIT 1`, [c]);
    const plan = planRappelsSuivi(c, lu.lignes, m.jour, await tracesRappels(c, q as typeof query), reglages, biblio);
    const detail = { rappels: plan.rappels.map(resumeRappel), ignores: plan.ignores };
    if (inter.rows[0]?.actif !== true) {
      await q(`INSERT INTO gestion_suivi_passage (suivi, envoi, jour, sorte, envoyes, ignores, detail) VALUES ($1, 'rappel', $2, 'interrupteur_coupe', 0, $3, $4::jsonb)`,
        [c, m.jour, plan.ignores.length, JSON.stringify(detail)]);
      return { etat: 'interrupteur_coupe' as const, auraientPu: plan.rappels.length };
    }
    const retenus: RappelSuiviPrevu[] = [];
    for (const r of plan.rappels) {
      const cle = cleEnvoiRappelSuivi(c, r.lotId, r.personne, m.jour);
      const x = await q(`INSERT INTO gestion_suivi_rappel (suivi, lot_id, personne, echeance, cle_idempotence) VALUES ($1, $2, $3, $4::date, $5)
        ON CONFLICT (suivi, lot_id, personne, echeance) DO NOTHING RETURNING id`, [c, r.lotId, r.personne, r.echeance, cle]);
      if (x.rows.length === 0) continue;
      await q(`INSERT INTO gestion_suivi_mail (suivi, lot_id, locataire_id, proprietaire_id, cle_idempotence, modele, origine) VALUES ($1, $2, $3, $4, $5, $6, 'automatique')
        ON CONFLICT (cle_idempotence) DO NOTHING`, [c, r.lotId, r.locataireId ?? null, r.proprietaireId ?? null, cle, cleModeleSuivi(c, reglages.modelePremier as Parameters<typeof cleModeleSuivi>[1])]);
      // 🔴🔴 (03/12/2026) le journal des envois par échéance : « premier envoi »
      await noterEnvoi(q, c, { lotId: r.lotId, personne: r.personne, echeance: r.echeance, sorte: 'premier', modele: cleModeleSuivi(c, reglages.modelePremier as Parameters<typeof cleModeleSuivi>[1]), jour: m.jour, cle, par: auteurDe(c, 'rappel') });
      retenus.push(r);
    }
    await q(`INSERT INTO gestion_suivi_passage (suivi, envoi, jour, sorte, envoyes, ignores, detail) VALUES ($1, 'rappel', $2, 'passage', $3, $4, $5::jsonb)`,
      [c, m.jour, retenus.length, plan.ignores.length, JSON.stringify({ ...detail, rappels: retenus.map(resumeRappel) })]);
    return { etat: 'passe' as const, retenus, ignores: plan.ignores.length };
  });
  if (decision.etat === 'deja_passe') return { etat: 'deja_passe', jour: m.jour };
  if (decision.etat === 'module_inactif') return { etat: 'module_inactif', jour: m.jour };
  if (decision.etat === 'interrupteur_coupe') return { etat: 'interrupteur_coupe', jour: m.jour, auraientPu: decision.auraientPu };
  if (decision.retenus.length === 0) return { etat: 'passe', jour: m.jour, envoyes: 0, ignores: decision.ignores, echecs: 0 };
  const enFile = d.enFile ?? (await import('../gestion/fileEnvoiRepo')).mettreEnFile;
  const sig = await signature(d);
  let echecs = 0;
  for (const r of decision.retenus) {
    const b = brouillonMailSyndic({ objet: r.objet, surlignage: null, corps: `${formulePour(r.a, {})}\n\n${r.texte}\n\n\n` }, { html: sig });
    try {
      await enFile({ cleIdempotence: cleEnvoiRappelSuivi(c, r.lotId, r.personne, m.jour), brouillonId: null, filId: null, repondAMessageId: null, voie: 'nouveau',
        a: r.a, cc: [], cci: [], objet: b.objet, corps: b.corps, corpsHtml: b.corpsHtml, cibles: exigerBienDuSuivi([{ sorte: 'lot' as const, cle: r.lotCle, id: r.lotId, libelle: r.logement }]),
        interne: false, horsGestion: false, rattachement: { position: 'suite', retires: [] } }, { id: null, libelle: auteurDe(c, 'rappel') });
    } catch (e) {
      echecs += 1;
      await query(`INSERT INTO gestion_suivi_passage (suivi, envoi, jour, sorte, envoyes, ignores, detail) VALUES ($1, 'rappel', $2, 'echec', 0, 0, $3::jsonb)`,
        [c, m.jour, JSON.stringify({ rappel: resumeRappel(r), motif: (e as Error)?.message ?? 'mise en file impossible' })]).catch(() => undefined);
    }
  }
  lancer(d);
  return { etat: 'passe', jour: m.jour, envoyes: decision.retenus.length - echecs, ignores: decision.ignores, echecs };
}

/**
 * 🔴🔴 LA PASSE DU MAIL DU 15 SEPTEMBRE (taxe foncière). Le jour (15/09, ou le jour ouvré suivant), dans la fenêtre (9 h-11 h, Paris) ; un autre jour : rien,
 * rien n'est écrit. L'interrupteur (« rappel ») désactivé : AUCUN mail, le passage est journalisé avec ce qui serait parti. Activé : SOUS VERROU, pour chaque
 * propriétaire sans trace de l'année, la TRACE (au 15/09 de l'année, sur le premier de ses biens), le lien de chacun de ses biens (537, 539), le passage ;
 * PUIS les mails en file — chacun à un seul propriétaire, depuis la boîte Gestion, tous ses biens pour cibles, la suite rattachée (les réponses en héritent).
 */
export async function passeMailQuinzeSeptembre(d: DepsRappels = {}): Promise<IssuePasseSuivi> {
  const c: CleSuiviAnnuel = 'taxe_fonciere';
  const m = momentParis(d.maintenant ?? new Date());
  const reglages = await lireReglagesSuivi(c);
  if (!dansLaFenetre(m, reglages)) return { etat: 'hors_fenetre', jour: m.jour };
  if (m.jour !== jourDuMailQuinzeSeptembre(Number(m.jour.slice(0, 4)), reglages)) return { etat: 'pas_le_jour', jour: m.jour };
  // 🔴🔴 (Arno, 02/12/2026, 10h34) le MODULE inactif : AUCUN envoi automatique ni alerte, quel que soit l'interrupteur des Paramètres (contrôlé ici, à chaque envoi)
  if (!(await moduleSuiviActif(c))) return { etat: 'module_inactif', jour: m.jour };
  if (!(await suivisAnnuelsDisponibles())) return { etat: 'sans_schema', jour: m.jour };
  if (await passagesDuJour(c, 'rappel', m.jour)) return { etat: 'deja_passe', jour: m.jour };
  const lu = await lireSuiviAnnuel(c, { nonLus: false, aujourdhui: m.jour });
  const annee = Number(m.jour.slice(0, 4));
  const biblio = await lireBibliotheque(c);
  const decision = await withTransaction(async (q) => {
    await q('SELECT pg_advisory_xact_lock(537, $1::int)', [VERROU[c] * 100 + VERROU_ENVOI.rappel]);
    if (await passagesDuJour(c, 'rappel', m.jour, q as typeof query)) return { etat: 'deja_passe' as const };
    if (!(await moduleSuiviActif(c))) return { etat: 'module_inactif' as const };
    const inter = await q<{ actif: boolean }>(`SELECT actif FROM gestion_suivi_interrupteur WHERE suivi = $1 AND sorte = 'rappel' ORDER BY pose_le DESC, id DESC LIMIT 1`, [c]);
    const plan = planMailQuinzeSeptembre(lu.lignes, m.jour, await tracesQuinzeSeptembre(q as typeof query), reglages, biblio);
    const detail = { mails: plan.mails.map(resumeQuinze), ignores: plan.ignores };
    if (inter.rows[0]?.actif !== true) {
      await q(`INSERT INTO gestion_suivi_passage (suivi, envoi, jour, sorte, envoyes, ignores, detail) VALUES ($1, 'rappel', $2, 'interrupteur_coupe', 0, $3, $4::jsonb)`,
        [c, m.jour, plan.ignores.length, JSON.stringify(detail)]);
      return { etat: 'interrupteur_coupe' as const, auraientPu: plan.mails.length };
    }
    const retenus: MailQuinzeSeptembrePrevu[] = [];
    for (const x of plan.mails) {
      const cle = cleEnvoiQuinzeSeptembre(x.personne, annee);
      // une seule trace par propriétaire et par année, quel que soit le bien qui la porte (relue sous le verrou)
      const deja = await q(`SELECT 1 FROM gestion_suivi_rappel WHERE suivi = $1 AND personne = $2 AND echeance = $3::date`, [c, x.personne, `${annee}-09-15`]);
      if (deja.rows.length > 0) continue;
      const t = await q(`INSERT INTO gestion_suivi_rappel (suivi, lot_id, personne, echeance, cle_idempotence) VALUES ($1, $2, $3, $4::date, $5)
        ON CONFLICT (suivi, lot_id, personne, echeance) DO NOTHING RETURNING id`, [c, x.lots[0].lotId, x.personne, `${annee}-09-15`, cle]);
      if (t.rows.length === 0) continue;
      await q(`INSERT INTO gestion_suivi_mail (suivi, lot_id, locataire_id, proprietaire_id, cle_idempotence, modele, origine) VALUES ($1, $2, NULL, $3, $4, $5, 'automatique')
        ON CONFLICT (cle_idempotence) DO NOTHING`, [c, x.lots[0].lotId, x.proprietaireId, cle, cleModeleSuivi(c, reglages.modelePremier as Parameters<typeof cleModeleSuivi>[1])]);
      await noterAutresBiensDuMail(c, cle, x.lots[0].lotId, x.lots.map((b) => b.lotId), (s, v) => q(s, v));
      // 🔴🔴 (03/12/2026) le journal des envois par échéance : « premier envoi » pour chacun de ses biens (l'échéance de l'année)
      for (const b of x.lots) {
        await noterEnvoi(q, c, { lotId: b.lotId, personne: x.personne, echeance: `${annee}-${reglages.echeanceMoisJour}`, sorte: 'premier', modele: cleModeleSuivi(c, reglages.modelePremier as Parameters<typeof cleModeleSuivi>[1]), jour: m.jour, cle, par: 'Mail automatique du 15 septembre — Taxe foncière' });
      }
      retenus.push(x);
    }
    await q(`INSERT INTO gestion_suivi_passage (suivi, envoi, jour, sorte, envoyes, ignores, detail) VALUES ($1, 'rappel', $2, 'passage', $3, $4, $5::jsonb)`,
      [c, m.jour, retenus.length, plan.ignores.length, JSON.stringify({ ...detail, mails: retenus.map(resumeQuinze) })]);
    return { etat: 'passe' as const, retenus, ignores: plan.ignores.length };
  });
  if (decision.etat === 'deja_passe') return { etat: 'deja_passe', jour: m.jour };
  if (decision.etat === 'module_inactif') return { etat: 'module_inactif', jour: m.jour };
  if (decision.etat === 'interrupteur_coupe') return { etat: 'interrupteur_coupe', jour: m.jour, auraientPu: decision.auraientPu };
  if (decision.retenus.length === 0) return { etat: 'passe', jour: m.jour, envoyes: 0, ignores: decision.ignores, echecs: 0 };
  const enFile = d.enFile ?? (await import('../gestion/fileEnvoiRepo')).mettreEnFile;
  const sig = await signature(d);
  let echecs = 0;
  for (const x of decision.retenus) {
    const b = brouillonMailSyndic({ objet: x.objet, surlignage: null, corps: `${formulePour(x.a, {})}\n\n${x.texte}\n\n\n` }, { html: sig });
    try {
      await enFile({ cleIdempotence: cleEnvoiQuinzeSeptembre(x.personne, annee), brouillonId: null, filId: null, repondAMessageId: null, voie: 'nouveau',
        a: x.a, cc: [], cci: [], objet: b.objet, corps: b.corps, corpsHtml: b.corpsHtml, cibles: exigerBienDuSuivi(x.lots.map((l) => ({ sorte: 'lot' as const, cle: l.lotCle, id: l.lotId, libelle: l.logement }))),
        interne: false, horsGestion: false, rattachement: { position: 'suite', retires: [] } }, { id: null, libelle: 'Mail automatique du 15 septembre — Taxe foncière' });
    } catch (e) {
      echecs += 1;
      await query(`INSERT INTO gestion_suivi_passage (suivi, envoi, jour, sorte, envoyes, ignores, detail) VALUES ($1, 'rappel', $2, 'echec', 0, 0, $3::jsonb)`,
        [c, m.jour, JSON.stringify({ mail: resumeQuinze(x), motif: (e as Error)?.message ?? 'mise en file impossible' })]).catch(() => undefined);
    }
  }
  lancer(d);
  return { etat: 'passe', jour: m.jour, envoyes: decision.retenus.length - echecs, ignores: decision.ignores, echecs };
}

/** L'historique d'une ligne pour l'alerte : ses mails, ses appels, ses alertes précédentes. LECTURE SEULE. */
async function historiqueDeLaLigne(c: CleSuiviAnnuel, l: { lotId: number; cle: string; appels?: { le: string; resultat: string; commentaire: string | null; par: string }[]; alertes?: { jour: string; rang: number }[] }): Promise<HistoriqueSuivi> {
  const mails = (await lireMailsDuSuivi(c)([l.lotId]).catch(() => new Map())).get(l.cle) ?? [];
  return { mails: (mails as { le: string; a: string[]; modele: string | null }[]).map((m) => ({ le: m.le, a: m.a, modele: m.modele })),
    appels: (l.appels ?? []).map((a) => ({ ...a, resultat: LIBELLES_RESULTAT_APPEL[a.resultat] ?? a.resultat })), alertes: l.alertes ?? [] };
}

/** UNE PASSE DES ALERTES INTERNES d'un suivi (au passage en « Dépassé », puis tous les 15 jours jusqu'au justificatif). */
export async function passeAlertesSuivi(c: CleSuiviAnnuel, d: DepsRappels & { env?: Record<string, string | undefined> } = {}): Promise<IssuePasseSuivi> {
  const env = d.env ?? process.env;
  const m = momentParis(d.maintenant ?? new Date());
  const reglages = await lireReglagesSuivi(c);
  if (!dansLaFenetre(m, reglages)) return { etat: 'hors_fenetre', jour: m.jour };
  // 🔴🔴 (Arno, 02/12/2026, 10h34) le MODULE inactif : AUCUN envoi automatique ni alerte, quel que soit l'interrupteur des Paramètres (contrôlé ici, à chaque envoi)
  if (!(await moduleSuiviActif(c))) return { etat: 'module_inactif', jour: m.jour };
  if (!(await suivisAnnuelsDisponibles())) return { etat: 'sans_schema', jour: m.jour };
  if (await passagesDuJour(c, 'alerte', m.jour)) return { etat: 'deja_passe', jour: m.jour };
  const lu = await lireSuiviAnnuel(c, { nonLus: false, aujourdhui: m.jour });
  const recette = enRecette(env, (await query<{ b: string }>('SELECT current_database() AS b')).rows[0]?.b ?? null);
  const destinataire = recette ? ADRESSE_ALERTE_RECETTE : (await chargerConfigGestion()).adresseGestion;
  const baseLiens = recette ? BASE_LIENS_RECETTE : adresseApplication(env).base;
  const decision = await withTransaction(async (q) => {
    await q('SELECT pg_advisory_xact_lock(537, $1::int)', [VERROU[c] * 100 + VERROU_ENVOI.alerte]);
    if (await passagesDuJour(c, 'alerte', m.jour, q as typeof query)) return { etat: 'deja_passe' as const };
    if (!(await moduleSuiviActif(c))) return { etat: 'module_inactif' as const };
    const inter = await q<{ actif: boolean }>(`SELECT actif FROM gestion_suivi_interrupteur WHERE suivi = $1 AND sorte = 'alerte' ORDER BY pose_le DESC, id DESC LIMIT 1`, [c]);
    const plan = planAlertesSuivi(c, lu.lignes, m.jour, await tracesAlertes(c, q as typeof query), reglages);
    if (inter.rows[0]?.actif !== true) {
      await q(`INSERT INTO gestion_suivi_passage (suivi, envoi, jour, sorte, envoyes, detail) VALUES ($1, 'alerte', $2, 'interrupteur_coupe', 0, $3::jsonb)`, [c, m.jour, JSON.stringify({ alertes: plan.map(resumeAlerte) })]);
      return { etat: 'interrupteur_coupe' as const, auraientPu: plan.length };
    }
    const retenues: AlerteSuiviPrevue[] = [];
    for (const a of plan) {
      const x = await q(`INSERT INTO gestion_suivi_alerte (suivi, lot_id, personne, echeance, rang, jour, cle_idempotence) VALUES ($1, $2, $3, $4::date, $5, $6::date, $7)
        ON CONFLICT (suivi, lot_id, personne, echeance, rang) DO NOTHING RETURNING id`, [c, a.lotId, a.personne, a.echeance, a.rang, m.jour, cleEnvoiAlerteSuivi(c, a.lotId, a.personne, m.jour)]);
      if (x.rows.length === 0) continue;
      await q(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, $2, $3, NULL, $4)`,
        [a.lotId, `location_${c}_alerte_interne`, `alerte interne au service gestion n°${a.rang} (${CONFIGS_SUIVIS[c]!.titre}) : ${a.joursRetard} jour${a.joursRetard > 1 ? 's' : ''} de retard`, auteurDe(c, 'alerte')]);
      retenues.push(a);
    }
    await q(`INSERT INTO gestion_suivi_passage (suivi, envoi, jour, sorte, envoyes, detail) VALUES ($1, 'alerte', $2, 'passage', $3, $4::jsonb)`,
      [c, m.jour, retenues.length, JSON.stringify({ alertes: retenues.map(resumeAlerte), destinataire })]);
    return { etat: 'passe' as const, retenues };
  });
  if (decision.etat === 'deja_passe') return { etat: 'deja_passe', jour: m.jour };
  if (decision.etat === 'module_inactif') return { etat: 'module_inactif', jour: m.jour };
  if (decision.etat === 'interrupteur_coupe') return { etat: 'interrupteur_coupe', jour: m.jour, auraientPu: decision.auraientPu };
  const enFile = d.enFile ?? (await import('../gestion/fileEnvoiRepo')).mettreEnFile;
  let echecs = 0;
  for (const a of decision.retenues) {
    const l = lu.lignes.find((x) => x.cle === a.cle)!;
    const h = await historiqueDeLaLigne(c, l);
    const mail = mailAlerteSuivi(c, a, { base: baseLiens, historique: { ...h, alertes: h.alertes.filter((x) => x.jour !== m.jour) }, recette, cadence: reglages.cadenceAlerteJours });
    try {
      await enFile({ cleIdempotence: cleEnvoiAlerteSuivi(c, a.lotId, a.personne, m.jour), brouillonId: null, filId: null, repondAMessageId: null, voie: 'nouveau',
        a: [destinataire], cc: [], cci: [], objet: mail.objet, corps: mail.texte, corpsHtml: mail.html, cibles: [{ sorte: 'lot', cle: a.lotCle, id: a.lotId, libelle: a.logement }],
        interne: true, horsGestion: false, rattachement: { position: 'one_shot', retires: [] } }, { id: null, libelle: auteurDe(c, 'alerte') });
    } catch (e) {
      echecs += 1;
      await query(`INSERT INTO gestion_suivi_passage (suivi, envoi, jour, sorte, envoyes, detail) VALUES ($1, 'alerte', $2, 'echec', 0, $3::jsonb)`,
        [c, m.jour, JSON.stringify({ alerte: resumeAlerte(a), motif: (e as Error)?.message ?? 'mise en file impossible' })]).catch(() => undefined);
    }
  }
  if (decision.retenues.length > 0) lancer(d);
  return { etat: 'passe', jour: m.jour, envoyes: decision.retenues.length - echecs, ignores: 0, echecs };
}

/**
 * 🔴 L'ALERTE INTERNE « DATE À RENSEIGNER » POUR UN NOUVEAU BIEN (ou un nouveau locataire) : une ligne en « Date à renseigner » dont le bien a été créé APRÈS
 * l'activation de l'interrupteur — une seule fois par ligne (trace). Les biens existants ne déclenchent rien. Même fenêtre et même verrou que les autres passes.
 */
export async function passeAlertesDateSuivi(c: CleSuiviAnnuel, d: DepsRappels & { env?: Record<string, string | undefined> } = {}): Promise<IssuePasseSuivi> {
  const env = d.env ?? process.env;
  const m = momentParis(d.maintenant ?? new Date());
  if (!dansLaFenetre(m, await lireReglagesSuivi(c))) return { etat: 'hors_fenetre', jour: m.jour };
  // 🔴🔴 (Arno, 02/12/2026, 10h22) « "Date à renseigner" ne s'applique plus à la taxe foncière » (le 15/10 pour tous) : sa tête de liste y est « Propriétaire
  //    à renseigner », que ce mail ne décrit pas — rien ne part
  if (c === 'taxe_fonciere') return { etat: 'passe', jour: m.jour, envoyes: 0, ignores: 0, echecs: 0 };
  // 🔴🔴 (Arno, 02/12/2026, 10h34) le MODULE inactif : AUCUN envoi automatique ni alerte, quel que soit l'interrupteur des Paramètres (contrôlé ici, à chaque envoi)
  if (!(await moduleSuiviActif(c))) return { etat: 'module_inactif', jour: m.jour };
  if (!(await suivisAnnuelsDisponibles())) return { etat: 'sans_schema', jour: m.jour };
  // 🔴 (Arno : « deux interrupteurs par suivi ») l'alerte « date à renseigner » suit l'interrupteur des ALERTES INTERNES ; seuls les biens créés depuis son activation
  const { rows: inter } = await query<{ actif: boolean; depuis: string }>(`SELECT actif, pose_le::text AS depuis FROM gestion_suivi_interrupteur WHERE suivi = $1 AND sorte = 'alerte' ORDER BY pose_le DESC, id DESC LIMIT 1`, [c]);
  if (inter[0]?.actif !== true) return { etat: 'interrupteur_coupe', jour: m.jour, auraientPu: 0 };
  const lu = await lireSuiviAnnuel(c, { nonLus: false, aujourdhui: m.jour });
  const sansDate = lu.lignes.filter((l) => l.sansDestinataire !== true && categorieDesEcheances(l.echeances, m.jour, CONFIGS_SUIVIS[c]!.regles.joursAlerte) === 'date_a_renseigner');
  if (sansDate.length === 0) return { etat: 'passe', jour: m.jour, envoyes: 0, ignores: 0, echecs: 0 };
  const { rows: nouveaux } = await query<{ id: string }>('SELECT id::text FROM gestion_annuaire_lot WHERE id = ANY($1::bigint[]) AND cree_le >= $2::timestamptz', [[...new Set(sansDate.map((l) => l.lotId))], inter[0].depuis]);
  const ids = new Set(nouveaux.map((r) => Number(r.id)));
  const recette = enRecette(env, (await query<{ b: string }>('SELECT current_database() AS b')).rows[0]?.b ?? null);
  const destinataire = recette ? ADRESSE_ALERTE_RECETTE : (await chargerConfigGestion()).adresseGestion;
  const enFile = d.enFile ?? (await import('../gestion/fileEnvoiRepo')).mettreEnFile;
  let envoyes = 0; let echecs = 0;
  for (const l of sansDate.filter((x) => ids.has(x.lotId))) {
    const cle = `${c}-date-a-renseigner:${l.lotId}:${personneAlerte(l)}`;
    const x = await query(`INSERT INTO gestion_suivi_alerte_date (suivi, lot_id, personne, cle_idempotence) VALUES ($1, $2, $3, $4) ON CONFLICT (suivi, lot_id, personne) DO NOTHING RETURNING id`,
      [c, l.lotId, personneAlerte(l), cle]);
    if (x.rows.length === 0) continue;
    const mail = mailAlerteDateSuivi(c, { logement: l.logement ?? `Bien ${l.lotId}`, cle: l.cle, qui: l.locataire.nom }, { base: recette ? BASE_LIENS_RECETTE : adresseApplication(env).base, recette });
    try {
      await enFile({ cleIdempotence: cle, brouillonId: null, filId: null, repondAMessageId: null, voie: 'nouveau', a: [destinataire], cc: [], cci: [], objet: mail.objet, corps: mail.texte,
        corpsHtml: mail.html, cibles: [{ sorte: 'lot', cle: l.lotCle, id: l.lotId, libelle: l.logement ?? `Bien ${l.lotId}` }], interne: true, horsGestion: false,
        rattachement: { position: 'one_shot', retires: [] } }, { id: null, libelle: auteurDe(c, 'alerte_date') });
      envoyes += 1;
    } catch { echecs += 1; }
  }
  if (envoyes > 0) lancer(d);
  return { etat: 'passe', jour: m.jour, envoyes, ignores: 0, echecs };
}

/**
 * 🔴🔴 (Arno, 02/12/2026, 10h42 — 1a) TAXE FONCIÈRE : « l'avis non reçu de l'année passée reste consigné dans l'historique de la ligne et du bien (« avis {année}
 * non reçu ») ». Au passage d'une année à la suivante (l'ouverture de la nouvelle fenêtre), UNE ligne au journal du bien par année non reçue — jamais deux
 * (sous verrou, relue avant d'écrire). Ce n'est ni un envoi ni une alerte : aucun mail. Hors fenêtre horaire : rien (une fois par jour suffit).
 */
export async function consignerAvisNonRecusTf(d: DepsRappels = {}): Promise<{ etat: 'hors_fenetre' | 'sans_schema'; jour: string } | { etat: 'passe'; jour: string; consignes: number }> {
  const m = momentParis(d.maintenant ?? new Date());
  if (!dansLaFenetre(m, await lireReglagesSuivi('taxe_fonciere'))) return { etat: 'hors_fenetre', jour: m.jour };
  if (!(await suivisAnnuelsDisponibles())) return { etat: 'sans_schema', jour: m.jour };
  const lu = await lireSuiviAnnuel('taxe_fonciere', { nonLus: false, aujourdhui: m.jour });
  const aConsigner = lu.lignes.flatMap((l) => (l.avisNonRecus ?? []).map((annee) => ({ lotId: l.lotId, annee })));
  if (aConsigner.length === 0) return { etat: 'passe', jour: m.jour, consignes: 0 };
  const consignes = await withTransaction(async (q) => {
    await q('SELECT pg_advisory_xact_lock(537, $1::int)', [VERROU.taxe_fonciere * 100 + 40]);
    let n = 0;
    for (const x of aConsigner) {
      const texte = `Taxe foncière — ${mentionAvisNonRecu(x.annee)} (échéance passée sans avis reçu ; l’année suivante a démarré)`;
      const r = await q(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle)
        SELECT 'annuaire_lot', $1, 'location_taxe_fonciere_avis_non_recu', $2, NULL, 'Suivi automatique — Taxe foncière'
         WHERE NOT EXISTS (SELECT 1 FROM gestion_journal WHERE entite = 'annuaire_lot' AND entite_id = $1 AND action = 'location_taxe_fonciere_avis_non_recu' AND commentaire = $2)`,
        [x.lotId, texte]);
      n += r.rowCount ?? 0;
    }
    return n;
  });
  return { etat: 'passe', jour: m.jour, consignes };
}

/** Les passes de tous les suivis annuels branchés, pour la minuterie (un suivi en échec n'arrête pas les autres). */
export async function passesDesSuivisAnnuels(d: DepsRappels = {}): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  out.avisNonRecusTf = await consignerAvisNonRecusTf(d).catch((e: unknown) => ({ etat: 'erreur', motif: (e as Error)?.message }));
  for (const c of Object.keys(CONFIGS_SUIVIS).filter((k) => k !== 'entretiens') as CleSuiviAnnuel[]) {
    out[c] = {
      rappels: await passeRappelsSuivi(c, d).catch((e: unknown) => ({ etat: 'erreur', motif: (e as Error)?.message })),
      alertes: await passeAlertesSuivi(c, d).catch((e: unknown) => ({ etat: 'erreur', motif: (e as Error)?.message })),
      date: await passeAlertesDateSuivi(c, d).catch((e: unknown) => ({ etat: 'erreur', motif: (e as Error)?.message })),
    };
  }
  return out;
}

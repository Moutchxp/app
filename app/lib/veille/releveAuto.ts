/**
 * R7 — RELÈVE AUTOMATIQUE des réponses CRPA. Orchestrateur testable PAR INJECTION, branché dans le CORPS d'executerVeille
 * (AUCUN nouveau job, AUCUNE nouvelle clé de verrou, AUCUN nouveau .plist — cf. AGENTS.md / chantier R7). Trois garde-fous
 * AVANT toute connexion, chacun se soldant par « ignore » SANS écrire de ligne releve_run (éviter de noyer le journal) :
 *   - relève DÉSACTIVÉE (config opt-in) ;
 *   - intervalle NON écoulé (dernière relève « ok » plus récente que releve_intervalle_minutes) ;
 *   - profil INACTIF (compte IMAP absent) — rien à quoi se connecter.
 * Sinon TENTATIVE RÉELLE, journalisée en DEUX TEMPS : ligne « en_cours » AVANT la connexion, mise à jour « ok »/« erreur »
 * après (pour qu'un plantage brutal laisse quand même une trace datée).
 *
 * ISOLATION (exigence R7) : une panne de relève ne DOIT JAMAIS faire échouer la veille Sitadel. `executerReleveAuto`
 * n'aggrave jamais — sur échec de `relever`, il journalise « erreur » et RETOURNE (il ne relance pas). L'appelant
 * (executerVeille) l'enveloppe EN PLUS d'un try/catch qui avale : double filet. Boîte en LECTURE STRICTE (voir imap.ts) ;
 * appelle `releverBoite` avec `appliquer=true` ; n'écrit JAMAIS demande.statut ('close' reste sans écrivain, cf. R5).
 */
import type { PoolClient } from 'pg';
import { query, pool } from '../db/client';
import { chargerConfigVeille } from '../sitadel/veilleConfig';
import type { ProfilBoite } from './demandeReponseRepo';
import { releverBoite, type ClientBoite, type RapportReleve } from './releveReponses';
import { autoConfirmerAccusesTeleservice } from './autoConfirmationTeleservice'; // téléservice : bascule auto d'un accusé citant un num_dau en attente (aucun envoi)
import { CLE_VERROU_VEILLE } from './verrouVeille';
import type { PasseImap } from '../email/imap'; // TYPE SEUL : imapflow reste hors du graphe statique (import dynamique plus bas)

/**
 * ══ 🔴🔴 LOT EVENEMENTS-CARTES-PLEINES, POINT 3 — UN MOTIF D'ÉCHEC N'EST JAMAIS VIDE ══════════════════════════════
 *
 * ═══ LE DÉFAUT, DIAGNOSTIQUÉ LE 07/10/2026 ═══════════════════════════════════════════════════════════════════════
 * Ces deux lignes s'écrivaient `e instanceof Error ? e.message : String(e)`. Quand une erreur arrive avec un
 * message VIDE — certaines ruptures de socket construisent l'erreur sans texte —, la chaîne vide partait telle
 * quelle en base, et le bandeau de l'écran affichait « motif non enregistré ». Il ne mentait pas : c'est la
 * CAPTURE qui laissait tomber l'information, pas l'affichage.
 *
 * MESURE AU MOMENT DU CORRECTIF : 2 passes sur 56 échecs depuis le 25/09/2026 (le 26/09 à 10:29 et le 07/10 à
 * 17:33). Rare, et c'est justement pour cela qu'on ne pouvait pas l'expliquer après coup.
 *
 * ═══ CE QU'ON ÉCRIT À LA PLACE ═══════════════════════════════════════════════════════════════════════════════════
 * Le message s'il y en a un ; sinon le CODE et le NOM de l'erreur — « ECONNRESET (Error) » —, qui sont précisément
 * ce qui reste quand le message manque ; sinon la représentation brute de ce qui a été lancé ; et en tout dernier
 * recours une phrase, « erreur sans description », plutôt qu'un vide.
 *
 * 🔴 LE CODE D'ABORD, PARCE QUE C'EST LUI QUI DIT QUOI FAIRE. Les erreurs réseau de Node le portent
 * (`ECONNRESET`, `ENOTFOUND`, `ECONNREFUSED`…) et c'est exactement le mot qu'on cherche six mois plus tard pour
 * savoir si c'était le DNS, la box ou le serveur. Le NOM seul (« Error ») ne dirait rien.
 *
 * ⚠️ RIEN D'AUTRE NE CHANGE. La relève se comporte exactement comme avant : mêmes gardes, même isolation, même
 * journal en deux temps. Seul le TEXTE enregistré en cas d'échec s'améliore.
 */
export const MOTIF_SANS_DESCRIPTION = 'erreur sans description';

export function motifErreur(e: unknown): string {
  const texte = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
  if (e instanceof Error) {
    const message = texte(e.message);
    if (message !== '') return message;
    /* ⚠️ `code` N'EST PAS DANS LE TYPE `Error`, et il est pourtant là sur toutes les erreurs réseau de Node :
       on le lit par indexation plutôt que de l'ignorer, et l'absence se voit — elle ne jette pas. */
    const code = texte((e as { code?: unknown }).code);
    const nom = texte(e.name);
    if (code !== '' && nom !== '') return `${code} (${nom})`;
    if (code !== '') return code;
    if (nom !== '') return nom;
    return MOTIF_SANS_DESCRIPTION;
  }
  /* ⚠️ CE QUI N'EST PAS UNE `Error` SE DIT QUAND MÊME : un `throw 'x'` ou un objet doit laisser une trace, et
     `String(null)` rend « null », qui est une information — tandis qu'une chaîne vide n'en est pas une. */
  const brut = (() => { try { return String(e).trim(); } catch { return ''; } })();
  return brut === '' ? MOTIF_SANS_DESCRIPTION : brut;
}

export type ResultatReleveAuto = 'ok' | 'erreur' | 'ignore';

export interface IssueReleveAuto {
  resultat: ResultatReleveAuto;
  raison: string;
  runId: number | null; // id de la ligne releve_run (null pour les cas « ignore » qui n'en écrivent pas)
}

/** Mise à jour finale d'une ligne releve_run : « ok » (compteurs du rapport) ou « erreur » (motif). */
export interface MajReleveRun {
  resultat: 'ok' | 'erreur';
  termineLe: Date;
  rapport?: RapportReleve; // présent si « ok » → renseigne les compteurs
  erreur?: string;         // présent si « erreur »
}

/** I/O de la relève automatique, injectables pour les tests (sans IMAP ni base). */
export interface DepsReleveAuto {
  maintenant(): Date;
  lireConfig(): Promise<{ active: boolean; intervalleMinutes: number; profil: ProfilBoite }>;
  dernierOkLe(): Promise<Date | null>;                            // termine_le du dernier releve_run « ok » (null si aucun)
  creerClient(profil: ProfilBoite): Promise<ClientBoite | null>;  // null = profil inactif (compte IMAP absent)
  relever(client: ClientBoite, profil: ProfilBoite): Promise<RapportReleve>;
  insererRun(profil: ProfilBoite): Promise<number>;               // ligne « en_cours », renvoie l'id
  finaliserRun(id: number, maj: MajReleveRun): Promise<void>;
}

/**
 * Orchestre UNE relève automatique. Ne relance JAMAIS sur erreur de relève (journalise « erreur » puis retourne) : c'est
 * l'appelant qui décide quoi faire de l'issue. Les cas « ignore » n'écrivent aucune ligne releve_run.
 */
export async function executerReleveAuto(deps: DepsReleveAuto): Promise<IssueReleveAuto> {
  const config = await deps.lireConfig();
  if (!config.active) return { resultat: 'ignore', raison: 'relève automatique désactivée', runId: null };

  const dernierOk = await deps.dernierOkLe();
  if (dernierOk !== null) {
    const ecouleMin = (deps.maintenant().getTime() - dernierOk.getTime()) / 60_000;
    if (ecouleMin < config.intervalleMinutes) {
      return { resultat: 'ignore', raison: `dernière relève il y a ${Math.floor(ecouleMin)} min (< ${config.intervalleMinutes})`, runId: null };
    }
  }

  const client = await deps.creerClient(config.profil);
  if (client === null) {
    return { resultat: 'ignore', raison: `profil « ${config.profil} » inactif (compte IMAP absent)`, runId: null };
  }

  // TENTATIVE RÉELLE → journal en DEUX TEMPS. `insererRun` pose la ligne « en_cours » AVANT d'ouvrir la boîte.
  const runId = await deps.insererRun(config.profil);
  try {
    const rapport = await deps.relever(client, config.profil);
    await deps.finaliserRun(runId, { resultat: 'ok', termineLe: deps.maintenant(), rapport });
    return { resultat: 'ok', raison: `${rapport.retenus} retenu(s), ${rapport.rattaches} rattaché(s), ${rapport.ecrites} enregistré(s)`, runId };
  } catch (e) {
    // On ABSORBE : la ligne « en_cours » passe « erreur » avec le motif, et on retourne SANS relancer (isolation).
    const motif = motifErreur(e);
    await deps.finaliserRun(runId, { resultat: 'erreur', termineLe: deps.maintenant(), erreur: motif });
    return { resultat: 'erreur', raison: motif, runId };
  }
}

/** Issue d'une relève MANUELLE (chantier R1, bouton « Relever la boîte maintenant »). `inactif` = aucun compte IMAP configuré
 *  (rien à relever — ce n'est PAS une erreur, cf. convention CLI). `rapport` présent UNIQUEMENT si `resultat === 'ok'`. */
export interface IssueReleveManuelle {
  resultat: 'ok' | 'erreur' | 'inactif';
  raison: string;
  runId: number | null;
  rapport: RapportReleve | null;
}

/**
 * R1 — relève DÉCLENCHÉE À LA MAIN depuis l'interface. Même CŒUR que `executerReleveAuto` (mêmes deps, même journal releve_run
 * EN DEUX TEMPS, même ISOLATION : sur échec on journalise « erreur » et on RETOURNE sans relancer) MAIS SANS les gardes
 * opt-in/intervalle : un clic explicite du fondateur DOIT relever, que la relève automatique soit activée ou non et quelle que
 * soit l'ancienneté de la dernière passe. `config.active`/`intervalleMinutes` ne sont donc jamais lus ici — seul `profil` sert.
 * GARDE DE SÛRETÉ : n'appelle QUE `deps.relever` (= releverBoite : LECTURE IMAP stricte + enregistrement des réponses +
 * versement GED). AUCUN chemin d'envoi d'e-mail n'est atteignable. Ne relance JAMAIS (l'appelant décide de l'issue).
 */
export async function executerReleveManuelle(deps: DepsReleveAuto): Promise<IssueReleveManuelle> {
  const { profil } = await deps.lireConfig(); // SEUL profil est utilisé : ni active ni intervalle (déclenchement explicite)
  const client = await deps.creerClient(profil);
  if (client === null) {
    return { resultat: 'inactif', raison: `profil « ${profil} » inactif (compte IMAP absent)`, runId: null, rapport: null };
  }
  const runId = await deps.insererRun(profil); // ligne « en_cours » AVANT d'ouvrir la boîte (trace même en cas de plantage brutal)
  try {
    const rapport = await deps.relever(client, profil);
    await deps.finaliserRun(runId, { resultat: 'ok', termineLe: deps.maintenant(), rapport });
    return { resultat: 'ok', raison: `${rapport.retenus} retenu(s), ${rapport.rattaches} rattaché(s), ${rapport.ecrites} enregistré(s)`, runId, rapport };
  } catch (e) {
    const motif = motifErreur(e);
    await deps.finaliserRun(runId, { resultat: 'erreur', termineLe: deps.maintenant(), erreur: motif });
    return { resultat: 'erreur', raison: motif, runId, rapport: null };
  }
}

/**
 * LOT 34 — RELÈVE DÉCLENCHÉE À LA DEMANDE (clic « copier » d'un dépôt téléservice), SOUS LE VERROU CONSULTATIF de la veille
 * (`CLE_VERROU_VEILLE`, le MÊME qu'executerVeille) : elle ne se SUPERPOSE JAMAIS à un run ordinaire ni à une autre relève déclenchée
 * (verrou déjà pris → 'occupe', on ne relève pas — pas de double exécution).
 *
 * 🔴 GARDE DE SÛRETÉ (identique au bouton R1) : le cœur est `deps.relever()` = `executerReleveManuelle` = `releverBoite` (LECTURE
 * IMAP stricte). AUCUN chemin d'envoi n'est atteignable : ni relance, ni cascade, ni saisine (ces étapes vivent dans executerVeille,
 * JAMAIS ici). On n'appelle PAS executerVeille. PUR par injection (le verrou et la relève sont des deps) → testable sans base ni IMAP.
 */
export type IssueReleveDemandee = IssueReleveManuelle | { resultat: 'occupe'; raison: string; runId: null; rapport: null };
export interface DepsReleveDemandee {
  acquerirVerrou(): Promise<boolean>; // pg_try_advisory_lock(CLE_VERROU_VEILLE) — false = un run/relève est déjà en cours
  libererVerrou(): Promise<void>;
  relever(): Promise<IssueReleveManuelle>; // = executerReleveManuelle(depsReellesReleveAuto()) : LECTURE SEULE, aucun envoi
}
export async function executerReleveDemandee(deps: DepsReleveDemandee): Promise<IssueReleveDemandee> {
  if (!(await deps.acquerirVerrou())) {
    return { resultat: 'occupe', raison: 'une relève ou un run de veille est déjà en cours — réessayez dans un instant', runId: null, rapport: null };
  }
  try {
    return await deps.relever(); // JAMAIS d'envoi : deps.relever n'a structurellement aucun émetteur (executerReleveManuelle)
  } finally {
    await deps.libererVerrou(); // le verrou est TOUJOURS relâché, même sur erreur
  }
}

// ── Implémentations RÉELLES (production) ──────────────────────────────────────
/** Infixe des variables d'environnement par profil (même convention que la CLI `demandes:relever` et `demandes:envoyer`). */
const INFIXE: Record<ProfilBoite, string> = { entreprise: '', personne: 'PERSONNE_' };

/** `passe` (Arno, 14/12/2026) : la connexion IMAP de la passe de veille, partagée par ses étapes (cf. `creerPasseImap`). Sans elle — bouton
 *  « Relever la boîte maintenant », CLI —, une connexion à soi, comme avant. */
export function depsReellesReleveAuto(passe?: PasseImap): DepsReleveAuto {
  return {
    maintenant: () => new Date(),
    lireConfig: async () => {
      const c = await chargerConfigVeille();
      const profil: ProfilBoite = c.releveProfil === 'personne' ? 'personne' : 'entreprise'; // garde : liste fermée
      return { active: c.releveActive, intervalleMinutes: c.releveIntervalleMinutes, profil };
    },
    dernierOkLe: async () => {
      const { rows } = await query<{ t: Date | null }>(`SELECT max(termine_le) AS t FROM releve_run WHERE resultat = 'ok'`);
      return rows[0]?.t ?? null;
    },
    creerClient: async (profil) => {
      // Import DYNAMIQUE d'imap.ts (imapflow) et de l'index e-mail (nodemailer) : garde ces dépendances lourdes HORS du
      // graphe statique d'executerVeille et de ses tests node-purs. `lireCompteImap` renvoie null si le profil est inactif.
      const { lireCompteImap } = await import('../email');
      const compte = lireCompteImap(INFIXE[profil]);
      if (compte === null) return null;
      const { creerClientBoite } = await import('../email/imap');
      return creerClientBoite(compte, { passe }); // la connexion de la passe de veille si elle est donnée ; sinon la sienne
    },
    relever: async (client, profil) => { // appliquer=true : écriture réelle (R7). N1-A : branche le versement auto en GED.
      const { brancheDepotManuel } = await import('../sitadel/depotManuel');
      const rapport = await releverBoite({ client, profil, appliquer: true, depot: await brancheDepotManuel(profil) });
      // TÉLÉSERVICE — auto-confirmation des accusés citant le num_dau d'une demande EN ATTENTE (bascule + réf. + rattach + trace),
      //   APRÈS la relève (sur les accusés fraîchement enregistrés, non rattachés). ISOLÉ : une erreur ici ne fait PAS échouer la
      //   relève (le rapport releve_run reste fidèle). AUCUN envoi (marquerDeposee/ajouterReferenceExterne = écritures DB pures) →
      //   la garde de sûreté « aucun émetteur » du foyer de relève est préservée.
      try { await autoConfirmerAccusesTeleservice(true); }
      catch (e) { console.error('[auto-confirm téléservice] échec (relève préservée)', e instanceof Error ? e.message : e); }
      return rapport;
    },
    insererRun: async (profil) => {
      const { rows } = await query<{ id: number }>(
        `INSERT INTO releve_run (profil, declencheur, resultat) VALUES ($1, 'planifie', 'en_cours') RETURNING id`, [profil]);
      return rows[0].id;
    },
    finaliserRun: async (id, m) => {
      const r = m.rapport;
      await query(
        `UPDATE releve_run SET resultat = $2, termine_le = $3,
           vus = $4, deja_connus = $5, hors_perimetre = $6, retenus = $7, rattaches = $8,
           rebonds_detectes = $9, rebonds_rattaches = $10, rebonds_etrangers = $11, rebonds_appliques = $12,
           accuses = $13, enregistrees = $14, plafond_atteint = $15, pieces_deposees = $16, pieces_non_deposees = $17, erreur = $18,
           emis_par_nous = $19
         WHERE id = $1`,
        [id, m.resultat, m.termineLe,
          r?.vus ?? null, r?.dejaConnus ?? null, r?.horsPerimetre ?? null, r?.retenus ?? null, r?.rattaches ?? null,
          r?.rebondsDetectes ?? null, r?.rebondsRattaches ?? null, r?.rebondsEtrangers ?? null, r?.rebondsAppliques ?? null,
          r?.accuses ?? null, r?.ecrites ?? null, r?.plafondAtteint ?? null, r?.piecesDeposees ?? null, r?.piecesNonDeposees ?? null, m.erreur ?? null,
          r?.emisParNous ?? null]);
      // J1 — décompte du hors-périmètre (sonde rebond vs aucune ancre) : UPDATE SÉPARÉ best-effort, pour que la finalisation
      //   ci-dessus (chemin critique) reste INTOUCHÉE et n'échoue JAMAIS si la migration 162 n'est pas encore appliquée
      //   (colonne absente → code 42703 IGNORÉ ; le décompte n'est simplement pas persisté tant que la colonne n'existe pas).
      try {
        await query(
          `UPDATE releve_run SET hors_perimetre_sonde = $2, hors_perimetre_sans_ancre = $3 WHERE id = $1`,
          [id, r?.horsPerimetreSonde ?? null, r?.horsPerimetreSansAncre ?? null]);
      } catch (e) {
        if ((e as { code?: string }).code !== '42703') throw e; // toute AUTRE erreur remonte (jamais de swallow muet, leçon P2)
      }
    },
  };
}

/**
 * LOT 34 — I/O RÉELLES de la relève déclenchée : le verrou consultatif est SESSION-scoped (pris ET rendu sur la MÊME connexion) →
 * client dédié tenu le temps de la relève (même schéma qu'executerVeille). `relever` délègue au foyer unique EN LECTURE SEULE.
 */
export function depsReellesReleveDemandee(): DepsReleveDemandee {
  let clientVerrou: PoolClient | null = null;
  return {
    acquerirVerrou: async () => {
      clientVerrou = await pool.connect();
      const { rows } = await clientVerrou.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1) AS ok', [CLE_VERROU_VEILLE]);
      if (!rows[0]?.ok) { clientVerrou.release(); clientVerrou = null; return false; }
      return true;
    },
    libererVerrou: async () => {
      if (clientVerrou === null) return;
      try { await clientVerrou.query('SELECT pg_advisory_unlock($1)', [CLE_VERROU_VEILLE]); }
      finally { clientVerrou.release(); clientVerrou = null; }
    },
    // LECTURE SEULE : executerReleveManuelle n'appelle que releverBoite (IMAP) + le journal releve_run. Aucun émetteur dans son graphe.
    relever: () => executerReleveManuelle(depsReellesReleveAuto()),
  };
}

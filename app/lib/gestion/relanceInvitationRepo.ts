import 'server-only';
import { randomBytes } from 'node:crypto';
import { query, withTransaction, type RequeteTx } from '../db/client';
import { chargerConfigGestion } from './config';
import type { Auteur } from './gestes';
import { SQL_LIMITE_REFUS, type EtatMail } from './acceptationTache';
import { empreinteJeton, envoyerDemande, lireReglageTaches } from './acceptationRepo';
import { marquerASynchroniser } from './agendaSynchroRepo';
import type { TransportDemande } from './envoiDemandeTache';
import type { LecteurPiecesTache } from './mailTacheRepo';
import { relanceInvitationDisponible } from './schema';
import {
  MOTIF_RELANCE_AUTRE_RDV, MOTIF_RELANCE_MAILS_COUPES, MOTIF_RELANCE_SANS_554, refusMailRelance, refusRelance, type RefusRelance, type RelanceAffichee,
} from './relanceInvitation';

/**
 * ══ 🔴🔴 « RELANCER L'INVITATION » (Arno, 06/12/2026) — LE DÉPÔT (migration 554). Règles et textes : `relanceInvitation.ts`. ══════════════════════
 *
 * LA MÊME INVITATION, RENVOYÉE (règle 3) : la demande de l'invité (`gestion_tache_demande`) reste LA MÊME ligne — ni nouvelle tâche, ni nouvelle
 * demande, ni nouvel invité. La relance n'ajoute qu'une ligne à `gestion_tache_relance` : l'empreinte d'un NOUVEAU lien personnel (le jeton
 * n'existe en clair que dans le mail « Rappel : … »), qui désigne cette demande. Le lien du mail d'origine n'est pas touché : il reste valable.
 * `repondreDemande` et `demandeDuJeton` reconnaissent les deux — accepter ou refuser par l'un ou par l'autre passe par le MÊME code (règle 4).
 * L'expiration reste celle des liens de réponse : le plus tôt entre la durée du réglage — recomptée à partir de la relance — et l'heure de début
 * du rendez-vous (`SQL_EXPIRATION_LIEN`) ; elle vaut pour les deux liens.
 *
 * L'ORDRE, ET POURQUOI :
 *   ① LIRE sous verrou → REFUSER (`refusRelance` : rendez-vous annulé, effectué ou passé, invité qui a accepté, moins de 10 minutes…) → ÉCRIRE
 *      la relance (son lien, son auteur, le statut d'avant) ;
 *   ② ENVOYER le mail, par le canal des invitations (`envoyerDemande` : même gabarit, même verrou des préavis de test, mode recette) ;
 *   ③ le mail est PARTI → alors seulement un « Refusé » repasse « En attente » (règle 5 : « au moment de l'envoi »), et la relance est tracée dans
 *      l'historique du rendez-vous (règle 8). Le mail n'est PAS parti → rien n'a changé (le « Refusé » reste « Refusé »), l'échec est tracé, et il
 *      ne compte pas dans le délai des 10 minutes.
 * Rien n'est jamais effacé. Ne modifie ni la date, ni l'heure, ni les invités du rendez-vous.
 */

export type IssueRelance =
  | { ok: true; tacheId: number; demandeId: number; relanceId: number; destinataire: string; statutAvant: 'en_attente' | 'refusee';
      /** Le « Refusé » est repassé « En attente » (l'agenda des autres invités, qui cite les statuts, est à remettre à jour). */
      rouvert: boolean; relanceLe: string; mail: EtatMail; objet: string | null }
  | ({ ok: false } & RefusRelance);

const iso = (d: Date | string | null | undefined): string | null => {
  if (d === null || d === undefined) return null;
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? null : t.toISOString();
};

async function tracer(q: RequeteTx, tacheId: number, avant: unknown, apres: unknown, auteur: Auteur, nom: string): Promise<void> {
  await q(
    `INSERT INTO gestion_tache_action (tache_id, action, avant, apres, auteur_id, auteur_libelle)
     VALUES ($1, 'modification', $2::jsonb, $3::jsonb, $4, $5)`,
    [tacheId, avant === null ? null : JSON.stringify(avant), JSON.stringify(apres), auteur.id, nom]);
}

/** Le nom de la personne qui relance (son compte, relu en base ; à défaut, son identifiant). */
async function nomAuteur(q: RequeteTx, auteur: Auteur): Promise<string> {
  if (auteur.id !== null) {
    const { rows } = await q<{ l: string }>(`SELECT btrim(prenom || ' ' || nom) AS l FROM admin_utilisateur WHERE id = $1`, [auteur.id]);
    const l = (rows[0]?.l ?? '').trim();
    if (l !== '') return l;
  }
  return auteur.libelle.trim() === '' ? 'inconnu' : auteur.libelle;
}

/** « Le même invité » d'une relance à l'autre : son invitation (migration 365), à défaut son compte. Paramètres : $1 tâche, $2 invité, $3 compte. */
const SQL_MEME_INVITE = `r.tache_id = $1 AND ((r.invite_id IS NOT NULL AND r.invite_id = $2::bigint) OR (r.invite_id IS NULL AND $2::bigint IS NULL AND r.destinataire_id IS NOT DISTINCT FROM $3::bigint))`;
/** Une relance dont le mail n'est pas parti (échec, envoi coupé) ne compte ni dans le délai des 10 minutes, ni dans « Relancé le … ». */
const SQL_RELANCE_PARTIE = `r.mail_etat NOT IN ('echec', 'desactive')`;

interface LigneDemande {
  id: string; tache_id: string; invite_id: string | null; destinataire_id: string | null; libelle: string; email: string | null; statut: string;
  repondu_le: Date | null; repondu_par_libelle: string | null; motif: string | null; tache_etat: string; debut: Date | null; invite_retire: boolean | null;
}

/**
 * RELANCE l'invitation d'UNE demande. `rdv` : le rendez-vous de préavis dont l'écran a montré l'enveloppe — la demande doit être celle de la
 * tâche de CE rendez-vous (pré-visite ou état des lieux de ces occupations), sinon refus : le serveur n'accepte que ce que l'écran permet.
 * 🔒 Le DROIT de relancer (celui de modifier le rendez-vous) est vérifié par la route, avant l'appel.
 */
export async function relancerInvitation(o: {
  demandeId: number; auteur: Auteur; rdv?: { sorte: 'previsite' | 'edl'; occupationIds: readonly number[] };
  maintenant?: Date; transport?: TransportDemande | null; lecteur?: LecteurPiecesTache;
}): Promise<IssueRelance> {
  if (!(await relanceInvitationDisponible())) return { ok: false, cause: 'sans_schema', statut: 503, motif: MOTIF_RELANCE_SANS_554 };
  const maintenant = o.maintenant ?? new Date();
  // HORS transaction : le réglage des mails (coupé, rien ne pourrait partir : on ne touche à rien) et la boîte du service.
  const reglage = await lireReglageTaches();
  if (!reglage.envoiMail) return { ok: false, cause: 'mails_coupes', statut: 409, motif: MOTIF_RELANCE_MAILS_COUPES };
  const adresseGestion = (await chargerConfigGestion()).adresseGestion;

  // ① LIRE (verrouillé) → REFUSER → ÉCRIRE la relance et son lien.
  const pose = await withTransaction(async (q) => {
    const { rows } = await q<LigneDemande>(
      `SELECT d.id::text, d.tache_id::text, d.invite_id::text, d.destinataire_id::text, d.destinataire_libelle AS libelle, d.destinataire_email AS email,
              d.statut, d.repondu_le, d.repondu_par_libelle, d.motif, t.etat AS tache_etat, ${SQL_LIMITE_REFUS} AS debut,
              (i.retire_le IS NOT NULL) AS invite_retire
         FROM gestion_tache_demande d JOIN gestion_tache t ON t.id = d.tache_id LEFT JOIN gestion_tache_invite i ON i.id = d.invite_id
        WHERE d.id = $1 FOR UPDATE OF d`, [o.demandeId]);
    const d = rows[0] ?? null;
    if (d !== null && o.rdv !== undefined) {
      // la demande est-elle celle du rendez-vous de CE préavis (le lien ouvert de la pré-visite ou de l'état des lieux de ces occupations) ?
      const table = o.rdv.sorte === 'previsite' ? 'gestion_location_previsite' : 'gestion_location_edls';
      const lien = await q<{ n: number }>(
        `SELECT 1 AS n FROM ${table} x WHERE x.tache_id = $1 AND x.clos_le IS NULL AND x.occupation_ids && $2::bigint[] LIMIT 1`, [Number(d.tache_id), [...o.rdv.occupationIds]]);
      if (lien.rows.length === 0) return { ok: false as const, refus: { cause: 'autre_rdv', statut: 404, motif: MOTIF_RELANCE_AUTRE_RDV } satisfies RefusRelance };
    }
    const dernier = d === null ? null : (await q<{ le: Date | null }>(
      `SELECT max(r.cree_le) AS le FROM gestion_tache_relance r WHERE ${SQL_MEME_INVITE} AND ${SQL_RELANCE_PARTIE}`,
      [Number(d.tache_id), d.invite_id === null ? null : Number(d.invite_id), d.destinataire_id === null ? null : Number(d.destinataire_id)])).rows[0]?.le ?? null;
    const refus = refusRelance(d === null ? null : {
      statut: d.statut, inviteRetire: d.invite_retire === true, tacheEtat: d.tache_etat, debutLe: iso(d.debut), libelle: d.libelle, email: d.email,
      adresseGestion, dernierLe: iso(dernier),
    }, maintenant);
    if (refus !== null || d === null) return { ok: false as const, refus: refus as RefusRelance };
    const statutAvant = d.statut === 'refusee' ? 'refusee' as const : 'en_attente' as const;
    const jeton = randomBytes(32).toString('base64url');
    const nom = await nomAuteur(q, o.auteur);
    const { rows: cree } = await q<{ id: string }>(
      `INSERT INTO gestion_tache_relance (tache_id, demande_id, invite_id, destinataire_id, destinataire_libelle, statut_avant, refus_le, refus_par_libelle,
         refus_motif, jeton_empreinte, auteur_id, auteur_libelle, cree_le)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id::text`,
      [Number(d.tache_id), Number(d.id), d.invite_id === null ? null : Number(d.invite_id), d.destinataire_id === null ? null : Number(d.destinataire_id), d.libelle,
        statutAvant, statutAvant === 'refusee' ? d.repondu_le : null, statutAvant === 'refusee' ? d.repondu_par_libelle : null, statutAvant === 'refusee' ? d.motif : null,
        empreinteJeton(jeton), o.auteur.id, nom, maintenant]);
    // L'expiration des liens de cette invitation (celui d'origine et celui de la relance) : la durée du réglage, recomptée d'aujourd'hui —
    // jamais raccourcie ; l'heure de début du rendez-vous la borne toujours (`SQL_EXPIRATION_LIEN`, calculée à chaque lecture).
    await q(`UPDATE gestion_tache_demande SET expire_le = GREATEST(coalesce(expire_le, $2::timestamptz), $2::timestamptz + ($3::int * interval '1 day')) WHERE id = $1`,
      [Number(d.id), maintenant, reglage.dureeLienJours]);
    return { ok: true as const, relanceId: Number(cree[0].id), demandeId: Number(d.id), tacheId: Number(d.tache_id), libelle: d.libelle, statutAvant, jeton, nom };
  });
  if (!pose.ok) return { ok: false, ...pose.refus };

  // ② ENVOYER le mail « Rappel : … » (le canal des invitations ; son état est écrit sur la relance par `envoyerDemande`).
  const auteur: Auteur = { id: o.auteur.id, libelle: pose.nom };
  const sortie: { objet?: string; erreur?: string } = {};
  let mail: EtatMail;
  try {
    mail = await envoyerDemande(pose.demandeId, pose.jeton, o.transport ?? null, maintenant, o.lecteur, undefined, sortie, false, { id: pose.relanceId, auteur });
  } catch (e) {
    console.error('[taches/relance] préparation du mail impossible', (e as Error)?.message);
    mail = 'echec';
    sortie.erreur = e instanceof Error ? e.message.slice(0, 300) : 'erreur';
    await query(`UPDATE gestion_tache_relance SET mail_etat = 'echec', mail_le = now(), mail_erreur = $2 WHERE id = $1`, [pose.relanceId, sortie.erreur]).catch(() => {});
  }
  const parti = mail === 'envoye' || mail === 'factice';

  // ③ Le mail est parti : le « Refusé » repasse « En attente », la relance entre dans l'historique. Sinon : l'échec est tracé, rien d'autre.
  const rouvert = await withTransaction(async (q) => {
    if (!parti) {
      await tracer(q, pose.tacheId, null, { invitationRelancee: pose.libelle, etat: 'echec', ...(sortie.erreur ? { erreur: sortie.erreur } : {}) }, auteur, pose.nom);
      return false;
    }
    let change = false;
    if (pose.statutAvant === 'refusee') {
      // la MÊME demande : son refus (date, auteur, motif) est gardé sur la relance et dans l'historique ; elle attend de nouveau une réponse
      const r = await q(
        `UPDATE gestion_tache_demande SET statut = 'en_attente', utilise_le = NULL, repondu_le = NULL, repondu_par_libelle = NULL, motif = NULL, automatique = false
          WHERE id = $1 AND statut = 'refusee'`, [pose.demandeId]);
      change = (r.rowCount ?? 0) > 0;
    }
    await tracer(q, pose.tacheId, { invite: pose.libelle, acceptation: pose.statutAvant },
      { invitationRelancee: pose.libelle, ...(change ? { acceptation: 'en_attente' } : {}) }, auteur, pose.nom);
    if (change) await marquerASynchroniser(q, pose.tacheId);
    return change;
  });
  if (!parti) return { ok: false, ...refusMailRelance(pose.libelle, sortie.erreur ?? null) };
  return { ok: true, tacheId: pose.tacheId, demandeId: pose.demandeId, relanceId: pose.relanceId, destinataire: pose.libelle, statutAvant: pose.statutAvant,
    rouvert, relanceLe: maintenant.toISOString(), mail, objet: sortie.objet ?? null };
}

/**
 * CE QUE LES LIGNES « confié à … » SAVENT DE LA RELANCE (lecture seule) : pour chaque demande COURANTE « en attente » ou « refusée » de ces tâches,
 * la demande à relancer et la dernière relance partie. Clé : « tâche:compte invité ». 🔴 À ne rendre qu'à un compte qui peut relancer.
 * Sans la migration 554 : rien (aucune enveloppe).
 */
export async function relancesDesTaches(tacheIds: readonly number[]): Promise<Map<string, RelanceAffichee>> {
  const m = new Map<string, RelanceAffichee>();
  const ids = [...new Set(tacheIds)];
  if (ids.length === 0 || !(await relanceInvitationDisponible())) return m;
  const { rows } = await query<{ id: string; tache_id: string; destinataire_id: string | null; dernier: Date | null }>(
    `SELECT d.id::text, d.tache_id::text, d.destinataire_id::text,
            (SELECT max(r.cree_le) FROM gestion_tache_relance r
              WHERE r.tache_id = d.tache_id AND ${SQL_RELANCE_PARTIE}
                AND ((r.invite_id IS NOT NULL AND r.invite_id = d.invite_id) OR (r.invite_id IS NULL AND d.invite_id IS NULL AND r.destinataire_id IS NOT DISTINCT FROM d.destinataire_id))) AS dernier
       FROM gestion_tache_demande d LEFT JOIN gestion_tache_invite i ON i.id = d.invite_id
      WHERE d.tache_id = ANY($1::bigint[]) AND d.statut IN ('en_attente', 'refusee') AND d.destinataire_id IS NOT NULL AND (i.id IS NULL OR i.retire_le IS NULL)
      ORDER BY d.id`, [ids]);
  for (const r of rows) m.set(cleRelance(Number(r.tache_id), Number(r.destinataire_id)), { demandeId: Number(r.id), dernierLe: iso(r.dernier) });
  return m;
}
export const cleRelance = (tacheId: number, compteId: number): string => `${tacheId}:${compteId}`;

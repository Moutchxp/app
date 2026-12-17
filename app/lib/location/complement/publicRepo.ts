/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — LA CONNEXION DE LA PAGE PUBLIQUE (rôle PostgreSQL `svav_complement`, migration 553) ═══════════════════════
 *
 * La page publique ne parle à la base QUE par cette connexion, ouverte sous le rôle dédié : il n'a aucun droit sur aucune table, seulement
 * l'exécution de trois fonctions (lire la demande par empreinte de jeton, déposer une réponse en attente, journaliser un refus).
 * JAMAIS de repli sur la connexion normale de l'application : sans `DATABASE_URL_COMPLEMENT` (ou, en RECETTE sur `svav_recette` seulement,
 * le rôle sans mot de passe déduit de `DATABASE_URL`), la page est neutre et aucune demande ne peut être envoyée.
 */
import { Pool } from 'pg';
import { hostname } from 'node:os';
import { etatRecette } from '../../recette/modeEtat';
import { preRemplissageLisible } from './ecartAgo';

/** L'adresse de connexion du rôle public, ou `null` (fonction désactivée). PUR. */
export function urlComplement(env: Record<string, string | undefined>, machine = ''): string | null {
  const explicite = (env.DATABASE_URL_COMPLEMENT ?? '').trim();
  if (explicite !== '') {
    try { return new URL(explicite).username === 'svav_complement' ? explicite : null; } catch { return null; }
  }
  // En recette sur la copie « svav_recette » seulement : le rôle sans mot de passe, sur la même base (aucun réglage à poser).
  if (!etatRecette(env, machine).actif) return null;
  try {
    const u = new URL(env.DATABASE_URL ?? '');
    if (u.pathname !== '/svav_recette') return null;
    u.username = 'svav_complement';
    u.password = '';
    return u.toString();
  } catch {
    return null;
  }
}

let poolPublic: Pool | null | undefined;
function lePool(): Pool | null {
  if (poolPublic !== undefined) return poolPublic;
  const url = urlComplement(process.env, hostname());
  poolPublic = url === null ? null : new Pool({ connectionString: url, max: 4, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000, statement_timeout: 5_000 });
  poolPublic?.on('error', (e) => { console.error('[complement] erreur du pool public', e?.message); });
  return poolPublic;
}

/** La fonction est-elle en service (connexion du rôle public possible) ? */
export const complementDisponible = (): boolean => lePool() !== null;

export interface LecturePublique { adresse: string | null; prenom: string | null; nom: string; champs: string[]; civilite?: string | null; famille?: 'logement' | 'local' | 'parking' | null;
  /** 🔴🔴 (Arno, 15/12/2026) les dates d'AGO connues de la copropriété, pré-remplies dans leurs champs (565) */
  preRemplies?: Readonly<Record<string, string>> | null;
  /** 🔴🔴 (Arno, 15/12/2026, après-midi) le bien identifié (type, étage, lot, porte, annexes, locataire en place), après l'adresse (567) */
  bien?: string | null }
/** 🔴🔴 (Arno, 14/12/2026) une pièce jointe déjà posée sur le stockage : ce que la base en garde (jamais le fichier). */
export interface PieceDeposee { cle: string; nom: string; type: string; taille: number; empreinte: string; cle_stockage: string }
/**
 * 🔴🔴 (Arno, 15/12/2026) L'ÉTAT D'UN LIEN QUI N'OUVRE PLUS LE FORMULAIRE (migration 561) : 'deja_recu' — une réponse l'a fermé (la page de confirmation,
 * avec la date de réception) ; 'limite' — trop de tentatives en peu de temps ; 'invalide' — inconnu (la page neutre).
 */
/**
 * L'état d'un lien qui n'ouvre plus le formulaire (561 ; 🔴🔴 563, Arno 15/12/2026 : un lien fermé AUTREMENT que par la réponse se dit tel) — 'deja_recu' (une
 * réponse l'a fermé), 'close' (la demande close par le service gestion), 'limite', 'invalide' (inconnu). `recuLe` : la date de l'état — réception ou
 * fermeture (le nom vient de la 561).
 * 🔴🔴 (Arno, 17/12/2026) plus d'état « expiré » : un lien n'a plus d'échéance (574) ; plus d'état « remplacé » : les liens des mails précédents restent
 * ouverts jusqu'à la première réponse (575) — une base d'avant qui rendrait encore l'un ou l'autre : 'invalide' (page neutre).
 */
export type EtatLien = 'deja_recu' | 'limite' | 'invalide' | 'close';
export interface StatutLien { etat: EtatLien; recuLe: Date | null }
const ETATS_LIEN: ReadonlySet<string> = new Set<EtatLien>(['deja_recu', 'limite', 'close']);
/** 🔴🔴 (Arno, 15/12/2026) les coordonnées de la gestion montrées au propriétaire en cas d'incident (migration 561 ; Location › Paramètres). */
export interface ContactGestion { telephone: string | null; email: string | null }

/** Une requête sur la connexion du rôle public (le pool, ou — dans une épreuve — un client tenu dans une transaction). `null` : fonction désactivée. */
export type RequetePublique = (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
const parLePool = (): RequetePublique | null => {
  const p = lePool();
  return p === null ? null : (sql, params) => p.query(sql, params as unknown[] | undefined) as Promise<{ rows: Record<string, unknown>[] }>;
};

/**
 * Les fonctions de la page publique, sur UNE connexion du rôle public. La page emploie celles du pool (plus bas) ; l'épreuve de bout en bout les pose sur
 * un client tenu dans une transaction annulée (`SET LOCAL ROLE svav_complement`), pour juger chaque appel avec les seuls droits du rôle.
 */
export function fonctionsPubliques(connexion: () => RequetePublique | null) {
  /** Lire la demande par l'empreinte du jeton. `null` : invalide, inconnu, fermé, demande close, limite atteinte, ou fonction désactivée. */
  const lire = async (empreinte: Buffer, pour: 'ouverture' | 'lecture_envoi' | 'lecture_arret' | 'lecture_adresse', ip: string | null, agent: string | null): Promise<LecturePublique | null> => {
    const q = connexion();
    if (q === null) return null;
    const { rows } = await q('SELECT etat, adresse, prenom, nom, champs, civilite, famille FROM public.complement_public_lire($1, $2, $3, $4)', [empreinte, pour, ip, agent]);
    const r = rows[0] as { etat: string; adresse: string | null; prenom: string | null; nom: string | null; champs: string[] | null; civilite: string | null; famille: string | null } | undefined;
    if (r === undefined || r.etat !== 'ok' || r.nom === null || r.champs === null) return null;
    return { adresse: r.adresse, prenom: r.prenom, nom: r.nom, champs: r.champs, civilite: r.civilite,
      famille: r.famille === 'logement' || r.famille === 'local' || r.famille === 'parking' ? r.famille : null };
  };
  /** Déposer une réponse (ou l'arrêt des rappels). 'ok', 'invalide' (page neutre) ou 'refus' (champ non demandé, forme). */
  const deposer = async (empreinte: Buffer, sorte: 'reponse' | 'arret', valeurs: Record<string, unknown>, commentaire: string | null,
    ip: string | null, agent: string | null): Promise<'ok' | 'invalide' | 'refus'> => {
    const q = connexion();
    if (q === null) return 'invalide';
    const { rows } = await q('SELECT public.complement_public_deposer($1, $2, $3::jsonb, $4, $5, $6) AS r', [empreinte, sorte, JSON.stringify(valeurs), commentaire, ip, agent]);
    const r = rows[0]?.r;
    return r === 'ok' || r === 'refus' ? r : 'invalide';
  };
  /** Déposer une réponse AVEC ses pièces (la 559) : la réponse et ses pièces entrent ensemble, ou rien. 'ok', 'invalide' ou 'refus'. */
  const deposerAvecPieces = async (empreinte: Buffer, valeurs: Record<string, unknown>, commentaire: string | null, pieces: readonly PieceDeposee[],
    ip: string | null, agent: string | null): Promise<'ok' | 'invalide' | 'refus'> => {
    const q = connexion();
    if (q === null) return 'invalide';
    const { rows } = await q('SELECT public.complement_public_deposer_pieces($1, $2::jsonb, $3, $4::jsonb, $5, $6) AS r',
      [empreinte, JSON.stringify(valeurs), commentaire, JSON.stringify(pieces), ip, agent]);
    const r = rows[0]?.r;
    return r === 'ok' || r === 'refus' ? r : 'invalide';
  };
  /** La trace d'un refus ou d'un échec décidé avant la base (CSRF, robot, forme, taille, champ, valeur ; 561 : les échecs). Jamais d'exception. */
  const journaliser = async (empreinte: Buffer | null, evenement: 'ouverture' | 'envoi' | 'arret', resultat: string, ip: string | null, agent: string | null): Promise<void> => {
    const q = connexion();
    if (q === null) return;
    await q('SELECT public.complement_public_journaliser($1, $2, $3, $4, $5)', [empreinte, evenement, resultat, ip, agent]).catch(() => undefined);
  };
  /** 🔴🔴 (Arno, 15/12/2026) l'état d'un lien qui n'ouvre plus le formulaire (561) ; sans la 561 ou en cas de doute : 'invalide' (la page neutre, comme avant). */
  const statut = async (empreinte: Buffer, ip: string | null): Promise<StatutLien> => {
    const q = connexion();
    if (q === null) return { etat: 'invalide', recuLe: null };
    try {
      const { rows } = await q('SELECT etat, recu_le FROM public.complement_public_statut($1, $2)', [empreinte, ip]);
      const r = rows[0] as { etat?: string; recu_le?: Date | string | null } | undefined;
      const etat: EtatLien = typeof r?.etat === 'string' && ETATS_LIEN.has(r.etat) ? r.etat as EtatLien : 'invalide';
      const recuLe = r?.recu_le === null || r?.recu_le === undefined ? null : new Date(r.recu_le);
      return { etat, recuLe: recuLe !== null && !Number.isNaN(recuLe.getTime()) ? recuLe : null };
    } catch {
      return { etat: 'invalide', recuLe: null };
    }
  };
  /** 🔴🔴 (Arno, 15/12/2026) les coordonnées de la gestion (561). Sans elles (561 absente, base muette) : `null` — la page dit « votre gestionnaire ». */
  const contact = async (): Promise<ContactGestion | null> => {
    const q = connexion();
    if (q === null) return null;
    try {
      const { rows } = await q('SELECT telephone, email FROM public.complement_public_contact()');
      const r = rows[0] as { telephone?: string | null; email?: string | null } | undefined;
      const t = typeof r?.telephone === 'string' && r.telephone.trim() !== '' ? r.telephone.trim() : null;
      const e = typeof r?.email === 'string' && r.email.trim() !== '' ? r.email.trim() : null;
      return t === null && e === null ? null : { telephone: t, email: e };
    } catch {
      return null;
    }
  };
  /** 🔴🔴 (Arno, 05/12/2026) la page « Ne plus recevoir ces rappels » : les CLÉS des rubriques encore manquantes (jeton revérifié par la base). `null` : jeton non valable. */
  const manquants = async (empreinte: Buffer): Promise<string[] | null> => {
    const q = connexion();
    if (q === null) return null;
    const { rows } = await q('SELECT public.complement_public_manquants($1) AS r', [empreinte]);
    return (rows[0]?.r as string[] | null | undefined) ?? null;
  };
  /**
   * 🔴🔴 (Arno, 15/12/2026) les dates d'AGO CONNUES de la copropriété, pré-remplies dans les champs de la page (565) — pour un lien VALABLE seulement (la base
   * revérifie le jeton). Sans la 565, ou en cas de doute : rien (les champs restent vides, comme avant). Seules des dates d'AGO bien formées passent.
   */
  const valeurs = async (empreinte: Buffer): Promise<Record<string, string> | null> => {
    const q = connexion();
    if (q === null) return null;
    try {
      const { rows } = await q('SELECT public.complement_public_valeurs($1) AS v', [empreinte]);
      return preRemplissageLisible(rows[0]?.v);
    } catch {
      return null;
    }
  };
  /**
   * 🔴🔴 (Arno, 14/12/2026) Les pièces jointes sont-elles en service (la 559 appliquée : sa fonction existe) ? Sans elle, le formulaire ne propose aucun
   * fichier. Sondé par la connexion du rôle public (le catalogue des fonctions est lisible par tous).
   */
  const pieces = async (): Promise<boolean> => {
    const q = connexion();
    if (q === null) return false;
    const { rows } = await q(`SELECT to_regprocedure('public.complement_public_deposer_pieces(bytea, jsonb, text, jsonb, text, text)') IS NOT NULL AS ok`)
      .catch(() => ({ rows: [] as Record<string, unknown>[] }));
    return rows[0]?.ok === true;
  };
  /**
   * 🔴🔴 (Arno, 15/12/2026, après-midi) le bien identifié, gardé sur la demande quand le lien part (567) — pour un lien VALABLE seulement. Sans la 567, ou en cas
   * de doute : rien (la page dit l'adresse seule, comme avant).
   */
  const bien = async (empreinte: Buffer): Promise<string | null> => {
    const q = connexion();
    if (q === null) return null;
    try {
      const { rows } = await q('SELECT public.complement_public_bien($1) AS b', [empreinte]);
      const b = rows[0]?.b;
      return typeof b === 'string' && b.trim() !== '' ? b.trim().slice(0, 1000) : null;
    } catch {
      return null;
    }
  };
  return { lire, deposer, deposerAvecPieces, journaliser, statut, contact, manquants, pieces, valeurs, bien };
}

const parDefaut = fonctionsPubliques(parLePool);
export const lirePublic = parDefaut.lire;
export const deposerPublic = parDefaut.deposer;
export const deposerPublicAvecPieces = parDefaut.deposerAvecPieces;
export const journaliserPublic = parDefaut.journaliser;
export const statutPublic = parDefaut.statut;
export const contactPublic = parDefaut.contact;
export const manquantsPublic = parDefaut.manquants;
export const valeursPublic = parDefaut.valeurs;
export const bienPublic = parDefaut.bien;
/** Mémorisé quand c'est oui (la 559 ne se retire pas). */
let piecesOui = false;
export async function piecesDisponibles(): Promise<boolean> {
  if (piecesOui) return true;
  piecesOui = await parDefaut.pieces();
  return piecesOui;
}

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

export interface LecturePublique { adresse: string | null; prenom: string | null; nom: string; champs: string[]; civilite?: string | null; famille?: 'logement' | 'local' | 'parking' | null }

/** Lire la demande par l'empreinte du jeton. `null` : invalide, inconnu, expiré, fermé, limite atteinte, ou fonction désactivée. */
export async function lirePublic(empreinte: Buffer, pour: 'ouverture' | 'lecture_envoi' | 'lecture_arret' | 'lecture_adresse', ip: string | null, agent: string | null): Promise<LecturePublique | null> {
  const p = lePool();
  if (p === null) return null;
  const { rows } = await p.query<{ etat: string; adresse: string | null; prenom: string | null; nom: string | null; champs: string[] | null; civilite: string | null; famille: string | null }>(
    'SELECT etat, adresse, prenom, nom, champs, civilite, famille FROM public.complement_public_lire($1, $2, $3, $4)', [empreinte, pour, ip, agent]);
  const r = rows[0];
  if (r === undefined || r.etat !== 'ok' || r.nom === null || r.champs === null) return null;
  return { adresse: r.adresse, prenom: r.prenom, nom: r.nom, champs: r.champs, civilite: r.civilite,
    famille: r.famille === 'logement' || r.famille === 'local' || r.famille === 'parking' ? r.famille : null };
}

/** Déposer une réponse (ou l'arrêt des rappels). 'ok', 'invalide' (page neutre) ou 'refus' (champ non demandé, forme). */
export async function deposerPublic(empreinte: Buffer, sorte: 'reponse' | 'arret', valeurs: Record<string, unknown>, commentaire: string | null,
  ip: string | null, agent: string | null): Promise<'ok' | 'invalide' | 'refus'> {
  const p = lePool();
  if (p === null) return 'invalide';
  const { rows } = await p.query<{ r: string }>('SELECT public.complement_public_deposer($1, $2, $3::jsonb, $4, $5, $6) AS r',
    [empreinte, sorte, JSON.stringify(valeurs), commentaire, ip, agent]);
  const r = rows[0]?.r;
  return r === 'ok' || r === 'refus' ? r : 'invalide';
}

/** 🔴🔴 (Arno, 14/12/2026) une pièce jointe déjà posée sur le stockage : ce que la base en garde (jamais le fichier). */
export interface PieceDeposee { cle: string; nom: string; type: string; taille: number; empreinte: string; cle_stockage: string }
/**
 * 🔴🔴 (Arno, 14/12/2026) Les pièces jointes sont-elles en service (la 559 appliquée : sa fonction existe) ? Sans elle, le formulaire ne propose aucun
 * fichier. Sondé par la connexion du rôle public (le catalogue des fonctions est lisible par tous), mémorisé quand c'est oui.
 */
let piecesOui = false;
export async function piecesDisponibles(): Promise<boolean> {
  if (piecesOui) return true;
  const p = lePool();
  if (p === null) return false;
  const { rows } = await p.query<{ ok: boolean }>(`SELECT to_regprocedure('public.complement_public_deposer_pieces(bytea, jsonb, text, jsonb, text, text)') IS NOT NULL AS ok`)
    .catch(() => ({ rows: [] as { ok: boolean }[] }));
  piecesOui = rows[0]?.ok === true;
  return piecesOui;
}
/** Déposer une réponse AVEC ses pièces (la 559) : la réponse et ses pièces entrent ensemble, ou rien. 'ok', 'invalide' ou 'refus'. */
export async function deposerPublicAvecPieces(empreinte: Buffer, valeurs: Record<string, unknown>, commentaire: string | null, pieces: readonly PieceDeposee[],
  ip: string | null, agent: string | null): Promise<'ok' | 'invalide' | 'refus'> {
  const p = lePool();
  if (p === null) return 'invalide';
  const { rows } = await p.query<{ r: string }>('SELECT public.complement_public_deposer_pieces($1, $2::jsonb, $3, $4::jsonb, $5, $6) AS r',
    [empreinte, JSON.stringify(valeurs), commentaire, JSON.stringify(pieces), ip, agent]);
  const r = rows[0]?.r;
  return r === 'ok' || r === 'refus' ? r : 'invalide';
}

/** La trace d'un refus décidé avant la base (CSRF, robot, forme, taille, champ, valeur). Jamais d'exception. */
export async function journaliserPublic(empreinte: Buffer | null, evenement: 'ouverture' | 'envoi' | 'arret', resultat: string,
  ip: string | null, agent: string | null): Promise<void> {
  const p = lePool();
  if (p === null) return;
  await p.query('SELECT public.complement_public_journaliser($1, $2, $3, $4, $5)', [empreinte, evenement, resultat, ip, agent]).catch(() => undefined);
}

/** 🔴🔴 (Arno, 05/12/2026) la page « Ne plus recevoir ces rappels » : les CLÉS des rubriques encore manquantes (jeton revérifié par la base). `null` : jeton non valable. */
export async function manquantsPublic(empreinte: Buffer): Promise<string[] | null> {
  const p = lePool();
  if (p === null) return null;
  const { rows } = await p.query<{ r: string[] | null }>('SELECT public.complement_public_manquants($1) AS r', [empreinte]);
  return rows[0]?.r ?? null;
}

/**
 * Vérifie que le jeton Drive du module Permis (GOOGLE_DRIVE_REFRESH_TOKEN) fonctionne encore : Google l'échange contre un jeton d'accès,
 * puis Drive accepte une lecture minimale (un fichier demandé, aucun nom lu). PUR par injection du `fetch` (épreuves sans réseau) ; ne rend
 * et n'affiche JAMAIS une valeur de jeton — seulement l'empreinte sha256/8 du jeton de rafraîchissement, la même que calcule
 * scripts/empreinte-variable.sh, pour savoir QUEL jeton a été vérifié (avant / après une rotation). Arno, 17/12/2026.
 */
import { createHash } from 'node:crypto';
import { fetchSortant } from '../recette/garde';
import { ENDPOINT_FICHIERS, rafraichirJeton, type ConfigDrive, type DepsDrive } from './drive';

export type VerdictJetonDrive =
  | { ok: true; empreinte: string; fichiersVus: number }
  | { ok: false; etape: 'config' | 'jeton' | 'drive'; motif: string; empreinte: string | null };

/** sha256 hexadécimal tronqué à 8 caractères — identique à `printf '%s' "$v" | shasum -a 256 | cut -c1-8`. */
export function empreinte8(valeur: string): string {
  return createHash('sha256').update(valeur, 'utf8').digest('hex').slice(0, 8);
}

export async function verifierJetonDrive(config: ConfigDrive | null, deps: DepsDrive): Promise<VerdictJetonDrive> {
  if (config === null) {
    return { ok: false, etape: 'config', motif: 'GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET ou GOOGLE_DRIVE_REFRESH_TOKEN absent du .env', empreinte: null };
  }
  const empreinte = empreinte8(config.refreshToken);
  let token: string;
  try { token = await rafraichirJeton(config, deps); }
  catch (e) { return { ok: false, etape: 'jeton', motif: e instanceof Error ? e.message : String(e), empreinte }; }
  try {
    const res = await fetchSortant(deps.fetch)(`${ENDPOINT_FICHIERS}?pageSize=1&fields=files(id)`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return { ok: false, etape: 'drive', motif: `Drive refuse la lecture (HTTP ${res.status})`, empreinte };
    const j = (await res.json()) as { files?: unknown };
    return { ok: true, empreinte, fichiersVus: Array.isArray(j.files) ? j.files.length : 0 };
  } catch (e) {
    return { ok: false, etape: 'drive', motif: `lecture Drive impossible : ${e instanceof Error ? e.message : String(e)}`, empreinte };
  }
}

/** Le texte pour le terminal — jamais une valeur. */
export function texteVerdict(v: VerdictJetonDrive): string {
  if (v.ok) return `OK — Google accepte le jeton de rafraîchissement (empreinte sha256/8 = ${v.empreinte}) et Drive est lisible (${v.fichiersVus} fichier vu sur 1 demandé).`;
  const quoi = v.etape === 'config' ? 'configuration incomplète' : v.etape === 'jeton' ? 'jeton REFUSÉ par Google' : 'Drive illisible';
  return `KO — ${quoi} : ${v.motif}${v.empreinte === null ? '' : ` (empreinte sha256/8 du jeton vérifié = ${v.empreinte})`}.`;
}

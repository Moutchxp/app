/**
 * ══ UNE SOURCE EXTÉRIEURE INDISPONIBLE NE FAIT PLUS ÉCHOUER LA VEILLE (Arno, 05/12/2026) ═════════════════════════════════
 *
 * CONSTATÉ (04-05/12/2026, journal de svav-prod) : toutes les 15 minutes, l'appel aux métadonnées DiDo répondait HTTP 504 au bout
 * de ~50 s ; l'exception remontait, la passe sortait en erreur, et la surveillance envoyait « ⚠ Échec » puis « ✅ Résolu » à chaque
 * quart d'heure — pour une panne d'un site de l'État qui ne dépend pas de nous.
 *
 * DÉSORMAIS : chaque appel à DiDo fait jusqu'à 3 tentatives (attente croissante entre elles, délai maximal par appel). S'il reste en
 * erreur de SON côté (5xx, 429, délai dépassé, réseau), on lève `SourceIndisponibleError` : la veille l'écrit dans son journal et dans
 * `veille_run`, et la passe se termine sans erreur. Une réponse 4xx (identifiant disparu, requête refusée) n'est PAS une indisponibilité :
 * elle reste une vraie erreur, comme avant — c'est elle qui signale un changement de rid.
 *
 * ⚠️ AUCUN IMPORT ICI : la surveillance du serveur (`app/lib/ops/surveillance.ts`, pure) lit `MARQUE_SOURCE_INDISPONIBLE`.
 */

/** Début du motif écrit dans `veille_run.erreur` pour une source indisponible. La surveillance s'y fie : ne pas le reformuler. */
export const MARQUE_SOURCE_INDISPONIBLE = 'source extérieure indisponible';

/** Tentatives, délai maximal par appel (jusqu'aux en-têtes de la réponse) et attentes entre deux tentatives. */
export const REPRISES_SOURCE = { tentatives: 3, delaiAppelMs: 30_000, attentesMs: [5_000, 15_000] } as const;

export class SourceIndisponibleError extends Error {
  constructor(
    public readonly quoi: string,
    public readonly rid: string,
    public readonly codeHttp: number | null,
    public readonly motif: string,
    public readonly tentatives: number,
  ) {
    super(`${MARQUE_SOURCE_INDISPONIBLE} — ${quoi} ${motif} pour rid ${rid} (${tentatives} tentative${tentatives > 1 ? 's' : ''})`);
    this.name = 'SourceIndisponibleError';
  }
}

export interface OptionsReprises {
  tentatives?: number;
  delaiAppelMs?: number;
  attentesMs?: readonly number[];
  /** Injectables pour les épreuves (aucun réseau, aucune attente réelle). */
  fetch?: typeof fetch;
  attendre?: (ms: number) => Promise<void>;
  journal?: (ligne: string) => void;
}

const attendreVraiment = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Une réponse HTTP qui dit « le serveur d'en face ne peut pas répondre maintenant » (réessayable). PUR. */
export function codeIndisponible(statut: number): boolean {
  return statut >= 500 || statut === 429 || statut === 408;
}

/**
 * Appelle `url` avec reprises. Rend la `Response` dès qu'elle n'est pas une indisponibilité (2xx, ou 4xx laissé au CALLER qui décide
 * comme avant). Le délai maximal couvre l'attente des EN-TÊTES : le corps (jusqu'à ~880 Mo pour un CSV) se lit ensuite sans limite.
 */
export async function appelerSource(quoi: string, rid: string, url: string, init: RequestInit, opts: OptionsReprises = {}): Promise<Response> {
  const tentatives = Math.max(1, opts.tentatives ?? REPRISES_SOURCE.tentatives);
  const delai = opts.delaiAppelMs ?? REPRISES_SOURCE.delaiAppelMs;
  const attentes = opts.attentesMs ?? REPRISES_SOURCE.attentesMs;
  const appeler = opts.fetch ?? fetch;
  const attendre = opts.attendre ?? attendreVraiment;
  const journal = opts.journal ?? ((l: string) => console.log(l));

  let dernierCode: number | null = null;
  let derniereCause = '';
  for (let essai = 1; essai <= tentatives; essai++) {
    const controleur = new AbortController();
    const minuterie = setTimeout(() => controleur.abort(), delai);
    try {
      const res = await appeler(url, { ...init, signal: controleur.signal });
      if (!codeIndisponible(res.status)) return res;
      dernierCode = res.status;
      derniereCause = `HTTP ${res.status}`;
      await res.body?.cancel().catch(() => undefined);
    } catch (e) {
      dernierCode = null;
      derniereCause = controleur.signal.aborted
        ? `: pas de réponse en ${delai / 1000} s`
        : `: erreur réseau (${e instanceof Error ? (e.cause instanceof Error ? `${e.message} — ${e.cause.message}` : e.message) : String(e)})`;
    } finally {
      clearTimeout(minuterie);
    }
    if (essai < tentatives) {
      const ms = attentes[Math.min(essai - 1, attentes.length - 1)] ?? 0;
      journal(`[veille] ${quoi} ${derniereCause.replace(/^: /, '')} (tentative ${essai}/${tentatives}) — nouvel essai dans ${ms / 1000} s`);
      await attendre(ms);
    }
  }
  throw new SourceIndisponibleError(quoi, rid, dernierCode, derniereCause, tentatives);
}

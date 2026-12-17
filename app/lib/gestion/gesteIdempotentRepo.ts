import 'server-only';
import { query } from '../db/client';
import {
  ATTENTE_GESTE_EN_VOL_MS, decisionGesteExistant, PAS_ATTENTE_GESTE_MS, reponseGesteAbandonne, reponseGesteEnCours, reponseGesteInterrompu, reponseRejouee,
  type ReponseGeste,
} from './gesteIdempotent';
import { gesteIdempotentDisponible } from './schema';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) LA GARDE D'IDEMPOTENCE D'UN GESTE DE MAIL DE SERVICE — LA MÊME QUE LE COMPOSEUR. IMPUR (base, migration 573) ══════════
 *
 * « Les écrans qui déclenchent un mail de service (complément propriétaire, relance d'invitation, décompte, …) reçoivent une clé unique PAR CLIC,
 * transmise au serveur et gardée par la même garde d'idempotence que le composeur. » Le composeur : `ON CONFLICT (cle_idempotence) DO NOTHING`, et
 * c'est la BASE qui tranche — deux requêtes avec la même clé ne mettent jamais deux mails en file. Ici, même principe, pour des gestes qui ENVOIENT
 * eux-mêmes leur mail (la relance d'invitation, le complément, le décompte) :
 *   ① la clé est POSÉE AVANT le geste (`INSERT … ON CONFLICT DO NOTHING RETURNING`) : la première requête qui la pose fait le geste ;
 *   ② à la fin, la réponse rendue à l'écran est ÉCRITE sur la ligne (`fini_le`, `statut`, `reponse`) ;
 *   ③ toute autre requête portant la même clé (la reprise de l'écran 5 s, 15 s, 30 s après une coupure qui n'a coupé que la réponse) ne refait
 *      RIEN : le geste fini → sa réponse est rejouée telle quelle (`deja: true`) ; encore en cours → on attend sa fin (jusqu'à 12 s) ; jamais fini
 *      (serveur arrêté au milieu, plus de 5 min) → on le dit (409), on ne rejoue pas à l'aveugle.
 * Un geste qui JETTE : la ligne est finie avec une réponse « interrompu » (503) avant de relancer l'erreur — la clé ne reste pas « en cours » pour
 * toujours, et une reprise de l'écran ne refait pas un geste dont on ne sait pas s'il a envoyé.
 *
 * SANS CLÉ (un écran d'avant, ou un geste qui n'en a pas besoin) ou SANS LA TABLE (migration 573 absente) : le geste s'exécute comme avant, rien
 * n'est écrit — `deja` vaut alors `false`. ⚠️ PIÈGE DU DÉPÔT : `pg` rend les `bigint` en chaîne et les `timestamptz` en `Date` ; la décision ne
 * dépend d'aucun des deux (`decisionGesteExistant` lit l'une ou l'autre forme).
 */
export interface IssueGesteIdempotent extends ReponseGeste {
  /** `true` : la clé avait déjà été reçue — rien n'a été refait, la réponse est celle de la première fois (ou un refus « en cours » / « abandonné »). */
  deja: boolean;
}

export interface DepsGesteIdempotent {
  attendre?: (ms: number) => Promise<void>;
  maintenant?: () => Date;
  disponible?: () => Promise<boolean>;
  /**
   * 🔴🔴 (Arno, 17/12/2026, 2e lot) CE QUI EST ÉCRIT SUR LA LIGNE — ET DONC REJOUÉ — PEUT ÊTRE RÉDIGÉ : la création d'un compte rend le mot de passe
   * temporaire EN CLAIR, une seule fois (« jamais journalisé, jamais réaffichable ») ; il ne doit pas dormir dans `gestion_geste_idempotent`. `rediger`
   * transforme le corps AVANT son écriture ; la première réponse, rendue à l'écran, n'est pas touchée ; une clé déjà reçue rejoue le corps rédigé
   * (l'écran le voit à `deja: true` et au champ absent). Absent : le corps est écrit tel quel.
   */
  rediger?: (corps: unknown) => unknown;
}

const attendreReel = (ms: number): Promise<void> => new Promise((res) => setTimeout(res, ms));
let avertiSansTable = false;

export async function avecGesteIdempotent(
  o: { cle: string | null; action: string; auteur: { id: number | null; libelle: string } },
  faire: () => Promise<ReponseGeste>,
  deps: DepsGesteIdempotent = {},
): Promise<IssueGesteIdempotent> {
  if (o.cle === null) return { ...(await faire()), deja: false };
  if (!(await (deps.disponible ?? gesteIdempotentDisponible)())) {
    if (!avertiSansTable) { avertiSansTable = true; console.warn('[gestion/geste-idempotent] migration 573 absente : les gestes de mail s’exécutent sans garde de clé'); }
    return { ...(await faire()), deja: false };
  }
  // ① la clé est posée AVANT le geste : la base tranche qui fait le geste
  const { rows } = await query<{ cle: string }>(
    `INSERT INTO gestion_geste_idempotent (cle_idempotence, action, auteur_id, auteur_libelle)
     VALUES ($1, $2, $3, $4) ON CONFLICT (cle_idempotence) DO NOTHING RETURNING cle_idempotence AS cle`,
    [o.cle, o.action.slice(0, 100), o.auteur.id, o.auteur.libelle.slice(0, 200)]);
  if (rows[0]) {
    let r: ReponseGeste;
    try {
      r = await faire();
    } catch (e) {
      const interrompu = reponseGesteInterrompu();
      await finir(o.cle, interrompu).catch((e2) => console.error('[gestion/geste-idempotent] ligne non finie après une erreur (clé %s)', o.cle, e2));
      throw e;
    }
    // ② la réponse de la première fois, écrite sur la ligne (rédigée si le geste le demande) : c'est elle qui sera rejouée
    await finir(o.cle, deps.rediger === undefined ? r : { statut: r.statut, corps: deps.rediger(r.corps) });
    return { ...r, deja: false };
  }
  // ③ la clé a déjà été reçue : on ne refait rien — on rejoue, on attend, ou on le dit
  const attendre = deps.attendre ?? attendreReel;
  const maintenant = deps.maintenant ?? (() => new Date());
  const debut = maintenant().getTime();
  for (;;) {
    const { rows: ex } = await query<{ fini_le: string | Date | null; cree_le: string | Date; statut: number | null; reponse: unknown }>(
      `SELECT fini_le, cree_le, statut, reponse FROM gestion_geste_idempotent WHERE cle_idempotence = $1`, [o.cle]);
    const x = ex[0];
    // la ligne a disparu entre les deux requêtes (jamais en pratique) : on refuse plutôt que de rejouer un geste à l'aveugle
    if (x === undefined) return { ...reponseGesteEnCours(), deja: true };
    const decision = decisionGesteExistant({ finiLe: x.fini_le, creeLe: x.cree_le }, maintenant());
    if (decision === 'rejouer') return { statut: statutValide(x.statut), corps: reponseRejouee(x.reponse), deja: true };
    if (decision === 'abandonne') return { ...reponseGesteAbandonne(), deja: true };
    if (maintenant().getTime() - debut >= ATTENTE_GESTE_EN_VOL_MS) return { ...reponseGesteEnCours(), deja: true };
    await attendre(PAS_ATTENTE_GESTE_MS);
  }
}

const statutValide = (s: number | null): number => (typeof s === 'number' && Number.isInteger(s) && s >= 100 && s <= 599 ? s : 200);

async function finir(cle: string, r: ReponseGeste): Promise<void> {
  await query(
    `UPDATE gestion_geste_idempotent SET fini_le = now(), statut = $2, reponse = $3::jsonb WHERE cle_idempotence = $1`,
    [cle, statutValide(r.statut), JSON.stringify(r.corps ?? null)]);
}

const ENTETES_GESTE = { 'Cache-Control': 'private, no-store' } as const;

/**
 * LA MÊME GARDE, POUR UNE ROUTE : `faire` rend la `Response` de la route, telle qu'elle la construit. La première exécution rend cette réponse
 * telle quelle (son corps est seulement RELU, par une copie, pour être écrit sur la ligne — rédigé par `deps.rediger` s'il est donné) ; une clé déjà
 * reçue rend la réponse rejouée (même statut, même corps, `deja: true`) ou un refus « en cours » / « abandonné ».
 */
export async function routeAvecGesteIdempotent(
  o: { cle: string | null; action: string; auteur: { id: number | null; libelle: string } },
  faire: () => Promise<Response>,
  deps: DepsGesteIdempotent = {},
): Promise<Response> {
  let originale: Response | null = null;
  const issue = await avecGesteIdempotent(o, async () => {
    originale = await faire();
    return { statut: originale.status, corps: await originale.clone().json().catch(() => null) };
  }, deps);
  if (!issue.deja && originale !== null) return originale;
  return Response.json(issue.corps, { status: issue.statut, headers: ENTETES_GESTE });
}

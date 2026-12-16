import { signalNonAboutiRecu, type MotifNonAbouti } from '../../../../../../lib/gestion/envoiNonAbouti';
import type { AlerteNonAbouti } from '../../../../../../lib/gestion/alerteEnvoiNonAbouti';
import type { ResultatMarqueNonAbouti } from '../../../../../../lib/gestion/redactionRepo';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) /api/admin/gestion/envois/non-abouti — L'ÉCRAN DIT QU'UN ENVOI N'A PAS ABOUTI ══════════════════════════════════════
 *
 * Appelée par le composeur (à la limite des 10 minutes, à la fermeture de la fenêtre ou de l'onglet par `sendBeacon`, ou au chargement suivant
 * de la boîte si rien n'était parti), et par la fenêtre « Faire restitution » du 20 % (sans brouillon). Elle MARQUE le brouillon « envoi non
 * abouti » (572) — une fois — et PRÉVIENT l'administrateur — une fois aussi : pas d'alerte si la marque était déjà posée (`deja`), ni si le
 * brouillon est en fait PARTI (`envoye` : une tentative avait atteint le serveur, il n'y a rien à signaler), ni s'il n'existe plus (`absent`).
 *
 * ⚠️ RIEN ICI N'ENVOIE LE MAIL NI NE LE REMET EN FILE : c'est l'écran qui réessaie, avec sa clé. Cette route ne fait que dire ce qui s'est passé.
 * La logique est ici, sans import de base : la route (`route.ts`) la branche sur la garde, le dépôt et l'alerte réels.
 */
export interface DepsNonAbouti {
  marquer(brouillonId: number, motif: MotifNonAbouti): Promise<ResultatMarqueNonAbouti>;
  alerter(a: AlerteNonAbouti): Promise<boolean>;
  auteur(request: Request): Promise<{ id: number | null; libelle: string }>;
}

export type ResultatSignal = ResultatMarqueNonAbouti | 'sans_brouillon';

function json(corps: unknown, status = 200): Response {
  return Response.json(corps, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function traiterSignalNonAbouti(request: Request, deps: DepsNonAbouti): Promise<Response> {
  const brut = await request.json().catch(() => null);
  const signal = signalNonAboutiRecu(brut);
  if (signal === null) return json({ erreur: 'Signal illisible : clé (8 caractères au moins) et motif (limite ou onglet_ferme) attendus.' }, 422);

  let resultat: ResultatSignal = 'sans_brouillon';
  if (signal.brouillonId !== null) {
    try { resultat = await deps.marquer(signal.brouillonId, signal.motif); }
    catch (e) {
      console.error('[gestion/envois/non-abouti] marque impossible (brouillon %d)', signal.brouillonId, e);
      return json({ erreur: 'La marque n’a pas pu être posée : la base n’a pas répondu.' }, 503);
    }
  }
  // parti, déjà marqué, disparu : rien à signaler (l'alerte ne part qu'une fois, et jamais pour un mail qui est en fait parti)
  const alerter = resultat === 'marque' || resultat === 'sans_brouillon' || resultat === 'sans_schema';
  let alerte = false;
  if (alerter) {
    try {
      const auteur = await deps.auteur(request);
      alerte = await deps.alerter({ ...signal, auteur: auteur.libelle, resultat });
    } catch (e) {
      // l'alerte est un filet, pas le geste : la marque est posée, la réponse le dit, et le journal garde la cause
      console.error('[gestion/envois/non-abouti] alerte non envoyée', e);
    }
  }
  console.warn('[gestion/envois/non-abouti] envoi non abouti signalé : brouillon=%s motif=%s essais=%d résultat=%s alerte=%s',
    signal.brouillonId ?? '-', signal.motif, signal.essais, resultat, alerte ? 'oui' : 'non');
  return json({ etat: 'ok', resultat, alerte });
}

import 'server-only';
import { exigerCompteActif } from '../../../../../../lib/admin/garde';
import { auteurDeLaRequete } from '../../../../../../lib/gestion/auteur';
import { alerterEnvoiNonAbouti } from '../../../../../../lib/gestion/alerteEnvoiNonAbouti';
import { marquerEnvoiNonAbouti } from '../../../../../../lib/gestion/redactionRepo';
import { traiterSignalNonAbouti } from './route-logique';

/**
 * /api/admin/gestion/envois/non-abouti (Arno, 17/12/2026) — l'écran signale un envoi qui n'a pas atteint le serveur (10 minutes sans réponse, ou
 * fenêtre fermée pendant l'attente). Marque le brouillon « envoi non abouti » (572), prévient l'administrateur. Voir `route-logique.ts`.
 * Acceptée aussi par `navigator.sendBeacon` (corps JSON, même cookie de session) : la garde est celle de toute la Gestion.
 */
export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  return traiterSignalNonAbouti(request, { marquer: marquerEnvoiNonAbouti, alerter: alerterEnvoiNonAbouti, auteur: auteurDeLaRequete });
}

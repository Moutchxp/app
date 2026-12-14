import 'server-only';
import { exigerCompteActif } from '../../../../../../lib/admin/garde';
import { historiqueComplementsDuLot } from '../../../../../../lib/location/complement/historiqueBienRepo';

/**
 * ══ 🔴🔴 LE « COMPLÉMENT PROPRIÉTAIRE » D'UN BIEN, POUR SON HISTORIQUE (Arno, 14/12/2026) ═══════════════════════════════════════════════════
 *
 * ARNO : « l'ensemble des mails envoyés et reçus depuis cette fonction doivent être stockés aussi dans l'historique mail du bien concerné. »
 *
 *   · GET ?lot=<id> → { etat: 'ok', lignes: LigneComplement[] } — les mails du complément (demande, copie, relance, redemande, accusé,
 *     notification) et les réponses du formulaire sécurisé de CE bien, lus par le bien (jamais par une adresse), du plus récent au plus ancien.
 * Au droit « Gestion », comme l'historique du bien ; LECTURE SEULE.
 */
export const runtime = 'nodejs';

const ENTETES = { 'Cache-Control': 'private, no-store' } as const;

export async function GET(request: Request): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  const brut = new URL(request.url).searchParams.get('lot') ?? '';
  if (!/^[1-9]\d{0,15}$/.test(brut) || !Number.isSafeInteger(Number(brut))) {
    return Response.json({ etat: 'refus', motif: 'Demande incomplète : le bien manque.' }, { status: 400, headers: ENTETES });
  }
  try {
    return Response.json({ etat: 'ok', lignes: await historiqueComplementsDuLot(Number(brut)) }, { headers: ENTETES });
  } catch (e) {
    console.error('[gestion/historique/complements] lecture impossible', e);
    return Response.json({ etat: 'erreur' }, { status: 503, headers: ENTETES });
  }
}

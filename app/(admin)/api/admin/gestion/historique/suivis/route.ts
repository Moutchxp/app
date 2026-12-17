import 'server-only';
import { exigerCompteActif } from '../../../../../../lib/admin/garde';
import { suivisDuBien } from '../../../../../../lib/gestion/suivisDuBienRepo';

/**
 * ══ 🔴🔴 « SUIVIS ET HISTORIQUES » D'UN BIEN, POUR SA FICHE (Arno, 17/12/2026) ═══════════════════════════════════════════════════════════════════
 *
 * ARNO : « les catégories s'accumulent… ça devient un bloc énorme qui commence à devenir illisible ».
 *
 *   · GET ?lot=<id> → { etat: 'ok', suivis: SuiviDuBien[] } — les modules de suivi réellement utilisés sur CE bien (au moins une conversation), leur
 *     nombre de mails, leur dernier mail et leurs dossiers, du plus récemment actif au plus ancien (`suivisDuBien`).
 * Au droit « Gestion », comme l'historique du bien ; LECTURE SEULE (aucune écriture atteignable d'ici, rien n'est recopié).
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
    return Response.json({ etat: 'ok', suivis: await suivisDuBien(Number(brut)) }, { headers: ENTETES });
  } catch (e) {
    console.error('[gestion/historique/suivis] lecture impossible', e);
    return Response.json({ etat: 'erreur' }, { status: 503, headers: ENTETES });
  }
}

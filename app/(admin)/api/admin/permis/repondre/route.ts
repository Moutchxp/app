import 'server-only';
import { exigerAdministrateur } from '../../../../../lib/admin/garde';
import { executerReponseLibre, depsReellesReponse } from '../../../../../lib/permis/demanderPiecesRepo';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic : « Envoyer la réponse » à une mairie — la garde d'idempotence du composeur, étendue (573)
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import { cleGesteRecue } from '../../../../../lib/gestion/gesteIdempotent';
import { routeAvecGesteIdempotent } from '../../../../../lib/gestion/gesteIdempotentRepo';

/**
 * FIL-B — /api/admin/permis/repondre : RÉPONSE LIBRE à UN message reçu choisi, DANS SON FIL. POST {reponseId, objet, corps} → envoi
 * MANUEL verbatim (validation vide/HTML/no-reply/multi-dossiers dans l'orchestrateur). RÉSERVÉ ADMINISTRATEUR. Aucun envoi auto. Node.
 * 🔴🔴 (Arno, 17/12/2026) `cleIdempotence` facultatif : UNE CLÉ PAR CLIC, posée AVANT l'envoi (`gestion_geste_idempotent`, 573) — une clé déjà reçue
 * (la reprise de l'écran après une coupure) n'envoie RIEN à la mairie et rend la réponse de la première fois (`deja: true`). Sans clé : le geste d'avant.
 */
export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  const garde = await exigerAdministrateur(request);
  if ('refus' in garde) return garde.refus;
  const body = (await request.json().catch(() => ({}))) as { reponseId?: unknown; objet?: unknown; corps?: unknown; cleIdempotence?: unknown };
  const reponseId = Number(body.reponseId);
  if (!Number.isInteger(reponseId) || reponseId <= 0) return Response.json({ erreur: 'reponseId invalide' }, { status: 400 });
  const objet = typeof body.objet === 'string' ? body.objet : '';
  const corps = typeof body.corps === 'string' ? body.corps : '';
  return routeAvecGesteIdempotent({ cle: cleGesteRecue(body.cleIdempotence), action: 'permis:repondre', auteur: await auteurDeLaRequete(request) }, async () => {
    try {
      const r = await executerReponseLibre(depsReellesReponse(), { reponseId, objet, corps, auteur: 'admin:decision' });
      return r.ok ? Response.json(r) : Response.json({ erreur: r.motif ?? 'réponse impossible' }, { status: 422 });
    } catch (e) {
      console.error('[permis/repondre] POST échec', e);
      return Response.json({ erreur: 'réponse impossible' }, { status: 503 });
    }
  });
}

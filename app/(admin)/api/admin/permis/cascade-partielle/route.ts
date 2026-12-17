import 'server-only';
import { exigerAdministrateur } from '../../../../../lib/admin/garde';
import { executerRelancePartielle, depsReellesRelancePartielle } from '../../../../../lib/veille/cascadePartielleRepo';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic : « Envoyer » la relance ou l'annonce à la mairie — la garde d'idempotence du composeur, étendue (573)
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import { cleGesteRecue } from '../../../../../lib/gestion/gesteIdempotent';
import { routeAvecGesteIdempotent } from '../../../../../lib/gestion/gesteIdempotentRepo';

/**
 * CASC-3 — POST /api/admin/permis/cascade-partielle : ENVOI MANUEL d'une relance/annonce de cascade partielle, DANS LE FIL, VERBATIM
 * (objet + corps relus/modifiés par Arno). Aucun envoi automatique, aucun branchement ordonnanceur — geste explicite comme PART-3c.
 * Corps { demandeId, etape:'relance'|'annonce', rang?, objet, corps }. RÉSERVÉ ADMINISTRATEUR. Node.
 * 🔴🔴 (Arno, 17/12/2026) `cleIdempotence` facultatif : UNE CLÉ PAR CLIC, posée AVANT l'envoi (`gestion_geste_idempotent`, 573) — la reprise de l'écran
 * après une coupure rejoue la réponse de la première fois (`deja: true`) au lieu de buter sur le créneau déjà réservé. Sans clé : le geste d'avant.
 */
export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  const garde = await exigerAdministrateur(request);
  if ('refus' in garde) return garde.refus;
  const b = (await request.json().catch(() => ({}))) as { demandeId?: unknown; etape?: unknown; rang?: unknown; objet?: unknown; corps?: unknown; cleIdempotence?: unknown };
  const demandeId = Number(b.demandeId);
  if (!Number.isInteger(demandeId) || demandeId <= 0) return Response.json({ erreur: 'demandeId invalide' }, { status: 400 });
  if (b.etape !== 'relance' && b.etape !== 'annonce') return Response.json({ erreur: 'etape invalide' }, { status: 400 });
  const etape = b.etape;
  const rang = b.etape === 'relance' && Number.isInteger(b.rang) ? (b.rang as number) : null;
  const objet = typeof b.objet === 'string' ? b.objet : '';
  const corps = typeof b.corps === 'string' ? b.corps : '';
  return routeAvecGesteIdempotent({ cle: cleGesteRecue(b.cleIdempotence), action: 'permis:cascade-partielle', auteur: await auteurDeLaRequete(request) }, async () => {
    try {
      const auteur = garde.auteurId === null ? 'admin' : `admin:${garde.auteurId}`;
      const r = await executerRelancePartielle(depsReellesRelancePartielle(), { demandeId, etape, rang, objet, corps, auteur });
      return r.ok ? Response.json(r) : Response.json({ erreur: r.motif ?? 'envoi impossible' }, { status: 422 });
    } catch (e) {
      console.error('[permis/cascade-partielle] POST impossible', e);
      return Response.json({ erreur: 'envoi impossible' }, { status: 503 });
    }
  });
}

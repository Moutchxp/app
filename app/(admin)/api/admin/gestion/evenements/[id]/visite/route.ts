import 'server-only';
import { exigerCompteActif } from '../../../../../../../lib/admin/garde';
import { auteurDeLaRequete } from '../../../../../../../lib/gestion/auteur';
import { enregistrerVisite } from '../../../../../../../lib/gestion/nouveautesColleguesRepo';

/**
 * POST /api/admin/gestion/evenements/[id]/visite — 🔴🔴 LES NOUVEAUTÉS DES COLLÈGUES (Arno, 13/12/2026, migration 556).
 *
 * « Non vue = modification tiers faite APRÈS la dernière ouverture de la fiche de cet événement par le créateur. Ouvrir la fiche de l'événement
 * enregistre la visite (personne, événement, date) : c'est cela qui vaut « vu ». Pendant la visite en cours, on utilise la date de la visite
 * PRÉCÉDENTE, pour que les nouveautés restent en rouge tant qu'il est sur la page. Rien n'est jamais effacé. »
 *
 * Appelée UNE fois par page et par événement, quand la frise de l'événement s'affiche dans la fiche du bien. La personne vient de la SESSION ;
 * la réponse donne la visite précédente, si la session est le créateur, et la mise en service. Sans la migration 556 : `etat: 'sans_schema'`,
 * rien n'est écrit.
 */
export const runtime = 'nodejs';

type Contexte = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Contexte): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ erreur: 'Événement inconnu.' }, { status: 400 });
  try {
    const visite = await enregistrerVisite(id, await auteurDeLaRequete(request));
    return visite === null
      ? Response.json({ etat: 'sans_schema' }, { headers: { 'Cache-Control': 'private, no-store' } })
      : Response.json({ etat: 'ok', ...visite }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    console.error('[gestion/evenements/visite] visite non enregistrée', e);
    return Response.json({ erreur: 'Visite non enregistrée : erreur interne du serveur.' }, { status: 503 });
  }
}

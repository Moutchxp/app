import 'server-only';
import { afficher, envoyer } from '../../lib/location/complement/pagePublique';

/**
 * 🔴🔴 PAGE PUBLIQUE DE LA DEMANDE DE COMPLÉMENTS AU PROPRIÉTAIRE (Arno, 05/12/2026 ; docs/COMPLEMENT_PROPRIETAIRE.md). HORS /admin, sans session :
 * le jeton est la seule autorisation, la base n'est atteinte que par le rôle dédié `svav_complement`. Toute la logique : `pagePublique.ts`.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, ctx: { params: Promise<{ jeton: string }> }): Promise<Response> {
  return afficher(request, (await ctx.params).jeton);
}

export async function POST(request: Request, ctx: { params: Promise<{ jeton: string }> }): Promise<Response> {
  return envoyer(request, (await ctx.params).jeton);
}

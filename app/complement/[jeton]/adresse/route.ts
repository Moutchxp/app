import 'server-only';
import { suggererAdresses } from '../../../lib/location/complement/pagePublique';

/** 🔴🔴 Le relais d'adresse de la page du propriétaire (Arno, 05/12/2026) : la Base Adresse Nationale par NOTRE serveur, jeton valide exigé. */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, ctx: { params: Promise<{ jeton: string }> }): Promise<Response> {
  return suggererAdresses(request, (await ctx.params).jeton);
}

import 'server-only';
import { afficherArret, arreter } from '../../../lib/location/complement/pagePublique';

/** 🔴🔴 « Ne plus recevoir ces rappels » (Arno, 05/12/2026) : GET = la question, POST = l'arrêt (jamais un geste sur un simple GET). */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, ctx: { params: Promise<{ jeton: string }> }): Promise<Response> {
  return afficherArret(request, (await ctx.params).jeton);
}

export async function POST(request: Request, ctx: { params: Promise<{ jeton: string }> }): Promise<Response> {
  return arreter(request, (await ctx.params).jeton);
}

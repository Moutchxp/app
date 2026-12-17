import 'server-only';
import { exigerCompteActif } from '../../../../../../../lib/admin/garde';
import { auteurDeLaRequete } from '../../../../../../../lib/gestion/auteur';
import { marquerVu } from '../../../../../../../lib/gestion/nouveautesColleguesRepo';

/**
 * POST /api/admin/gestion/evenements/[id]/vu — 🔴🔴 « VU », ÉLÉMENT PAR ÉLÉMENT (Arno, 17/12/2026, migration 576).
 *
 * Arno : « lorsqu'un collègue apporte des informations ou des modifications dans un événement qui n'a pas été créé par lui, alors le créateur de
 * l'événement reçoit une alerte » ; dans la fiche, « un bouton « Vu » sur chacun de ces éléments ; un clic retire le cercle de cet élément ».
 *
 * Corps : `{ etapeId, version }` — la version que le créateur a vue (« ajout », ou « m<n° de la modification> »). La personne vient de la SESSION ;
 * seul le créateur de l'événement est entendu. Enregistré par élément et par version (qui, quand), journalisé, ajout seul (`marquerVu`).
 * Réponse : `{ etat: 'ok', etapeId, version, jusqua }` ; un refus dit pourquoi, rien n'est écrit.
 */
export const runtime = 'nodejs';

type Contexte = { params: Promise<{ id: string }> };
const ENTETES = { 'Cache-Control': 'private, no-store' } as const;

export async function POST(request: Request, ctx: Contexte): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  const id = Number((await ctx.params).id);
  let corps: { etapeId?: unknown; version?: unknown };
  try { corps = (await request.json()) as typeof corps; } catch { corps = {}; }
  const etapeId = Number(corps.etapeId);
  const version = typeof corps.version === 'string' ? corps.version : '';
  try {
    const r = await marquerVu(id, etapeId, version, await auteurDeLaRequete(request));
    return r.etat === 'ok' ? Response.json(r, { headers: ENTETES }) : Response.json({ etat: 'refus', motif: r.motif }, { status: r.statut, headers: ENTETES });
  } catch (e) {
    console.error('[gestion/evenements/vu] « Vu » non enregistré', e);
    return Response.json({ etat: 'erreur', motif: '« Vu » non enregistré : erreur interne du serveur.' }, { status: 503, headers: ENTETES });
  }
}

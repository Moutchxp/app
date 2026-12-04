import 'server-only';
import { exigerAdministrateur, exigerCompteActif } from '../../../../../lib/admin/garde';
import { exigerLocation } from '../../../../../lib/location/garde';
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import { estModuleSuivi } from '../../../../../lib/suivis/modulesSuivis';
import { lireModulesSuivis, poserModuleSuivi } from '../../../../../lib/suivis/modulesSuivisRepo';
import { ENTETE_CONFIRMATION } from '../../../../../lib/location/confirmationEnregistrement';
import { lireEtatAutomatisation } from '../../../../../lib/suivis/modeAutomatisationRepo';
import { SUIVIS_REGLABLES } from '../../../../../lib/suivis/reglagesSuivis';

/**
 * ══ 🔴🔴 L'INTERRUPTEUR PAR MODULE DES SUIVIS (Arno, 02/12/2026, 10h34) — LA ROUTE, commune à la Gestion et à la Location (UNE source) ════════════════════════
 * GET : l'état de chaque module et son journal, et si la session peut le modifier (droit Location ou Gestion). POST : poser l'état d'un module — RÉSERVÉ AUX
 * ADMINISTRATEURS (relu EN BASE à chaque appel), l'auteur pris de la session ; aucun interrupteur des Paramètres n'est touché.
 */
export const runtime = 'nodejs';
const ENTETES = { 'Cache-Control': 'private, no-store' } as const;
const json = (x: unknown, status = 200): Response => Response.json(x, { status, headers: ENTETES });
const estAdmin = async (request: Request): Promise<boolean> => !('refus' in (await exigerAdministrateur(request)));

/** 🔴🔴 (04/12/2026) les deux interrupteurs de chaque suivi, pour le cartouche du mode (tuile Location, écran du suivi) ; un suivi illisible : absent. */
async function lireAutomatisations(): Promise<Record<string, { premier: boolean; relances: boolean }>> {
  const lus = await Promise.all(SUIVIS_REGLABLES.map(async (c) => [c, await lireEtatAutomatisation(c).catch(() => null)] as const));
  return Object.fromEntries(lus.flatMap(([c, e]) => (e === null ? [] : [[c, e] as const])));
}

export async function GET(request: Request): Promise<Response> {
  const location = await exigerLocation(request);
  if ('refus' in location && (await exigerCompteActif(request, 'gestion')) !== null) return location.refus;
  try {
    const data = await lireModulesSuivis(await estAdmin(request));
    return json({ etat: 'ok', data: { ...data, automatisation: await lireAutomatisations() } });
  } catch (e) {
    console.error('[suivis/modules] lecture impossible', e);
    return json({ etat: 'erreur', message: 'Lecture impossible : la base n’a pas répondu.' }, 503);
  }
}

export async function POST(request: Request): Promise<Response> {
  const g = await exigerAdministrateur(request);
  if ('refus' in g) return json({ etat: 'refus', motif: 'Réservé aux administrateurs : rien n’est modifié.' }, 403);
  if (request.headers.get(ENTETE_CONFIRMATION) !== 'propre') return json({ etat: 'refus', motif: 'Confirmation manquante : rien n’est modifié.' }, 400);
  const corps = await request.json().catch(() => null) as { module?: unknown; actif?: unknown } | null;
  if (!estModuleSuivi(corps?.module) || typeof corps?.actif !== 'boolean') return json({ etat: 'refus', motif: 'Module ou état illisible : rien n’est modifié.' }, 400);
  try {
    const auteur = await auteurDeLaRequete(request);
    const r = await poserModuleSuivi(corps.module, corps.actif, { id: g.auteurId, libelle: auteur.libelle });
    return r.etat === 'ok' ? json({ etat: 'ok', data: await lireModulesSuivis(true) })
      : json({ etat: 'sans_schema', motif: 'Mise à jour de la base à appliquer (migration 540) : rien n’est enregistré.' }, 409);
  } catch (e) {
    console.error('[suivis/modules] écriture impossible', e);
    return json({ etat: 'erreur', message: 'Enregistrement impossible : la base n’a pas répondu. Rien n’est modifié.' }, 503);
  }
}

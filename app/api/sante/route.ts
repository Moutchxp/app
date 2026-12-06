import { NextResponse } from "next/server";
import { query } from "../../lib/db/client";
import { exigerAdministrateur } from "../../lib/admin/garde";

/**
 * ══ 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat E4 de l'audit du 13/11/2026) — LA SONDE PUBLIQUE NE DIT PLUS RIEN DE LA BASE ══
 *
 * Cette route est PUBLIQUE (hors `/api/admin` : le proxy ne s'y applique pas). Elle renvoyait à n'importe quel visiteur la version exacte
 * de PostgreSQL et de PostGIS, les colonnes d'une table, le nombre de bâtiments et, en cas de panne, le message brut de la base — de quoi
 * choisir une attaque sur mesure ; et chaque appel anonyme lançait un comptage de toute la table des bâtiments.
 *
 *  · VISITEUR (sans session d'administrateur) : `{ ok: true }` si la base répond (un `SELECT 1`), `{ ok: false }` sinon. Rien d'autre.
 *  · ADMINISTRATEUR CONNECTÉ (rôle relu en base, `exigerAdministrateur`) : le détail d'avant, inchangé (versions, colonnes, comptage,
 *    message d'erreur) — le diagnostic reste disponible à qui a le droit de le voir.
 */
const SANS_CACHE = { 'Cache-Control': 'private, no-store' } as const;

export async function GET(request: Request) {
  let administrateur = false;
  try {
    administrateur = !('refus' in (await exigerAdministrateur(request)));
  } catch {
    administrateur = false; // base injoignable : on ne sait pas qui parle, donc personne
  }

  if (!administrateur) {
    try {
      await query("SELECT 1");
      return NextResponse.json({ ok: true }, { headers: SANS_CACHE });
    } catch {
      return NextResponse.json({ ok: false }, { status: 500, headers: SANS_CACHE });
    }
  }

  try {
    const version = await query<{ v: string }>("SELECT version() AS v");
    const postgis = await query<{ v: string }>("SELECT PostGIS_Version() AS v");
    const batiments = await query<{ n: number }>(
      "SELECT count(*)::int AS n FROM bdtopo_batiment",
    );
    const colonnes = await query<{ column_name: string; data_type: string }>(
      `SELECT column_name, data_type
       FROM information_schema.columns
       WHERE table_name = 'bdtopo_batiment'
       ORDER BY ordinal_position`,
    );

    return NextResponse.json({
      ok: true,
      postgres: version.rows[0].v,
      postgis: postgis.rows[0].v,
      nbBatiments: batiments.rows[0].n,
      colonnes: colonnes.rows,
    }, { headers: SANS_CACHE });
  } catch (e) {
    return NextResponse.json(
      { ok: false, erreur: e instanceof Error ? e.message : String(e) },
      { status: 500, headers: SANS_CACHE },
    );
  }
}

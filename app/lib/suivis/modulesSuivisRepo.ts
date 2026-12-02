import { query } from '../db/client';
import { colonneExisteMemo } from '../location/sondeLocation';
import { MODULES_SUIVI, type ModuleSuivi, type ModulesSuivisLus } from './modulesSuivis';

/**
 * ══ 🔴🔴 L'INTERRUPTEUR PAR MODULE DES SUIVIS (Arno, 02/12/2026, 10h34) — LA BASE (540). ═════════════════════════════════════════════════════════════════════
 * La dernière ligne d'un module fait foi ; AUCUNE ligne (ou sans la 540) : ACTIF. LA SEULE SOURCE : l'écran, les pastilles ET chaque envoi automatique la lisent.
 */
export const modulesDisponibles = (): Promise<boolean> => colonneExisteMemo('gestion_suivi_module', 'module');

/** L'état de chaque module et son journal (les 20 dernières bascules). LECTURE SEULE. */
export async function lireModulesSuivis(peutModifier: boolean): Promise<ModulesSuivisLus> {
  const modules = Object.fromEntries(MODULES_SUIVI.map((m) => [m, { actif: true, poseLe: null, posePar: null, journal: [] }])) as unknown as ModulesSuivisLus['modules'];
  if (!(await modulesDisponibles())) return { disponible: false, peutModifier, modules };
  const { rows } = await query<{ module: ModuleSuivi; actif: boolean; le: string; par: string }>(
    `SELECT module, actif, to_char(pose_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le, pose_par AS par
       FROM (SELECT *, row_number() OVER (PARTITION BY module ORDER BY pose_le DESC, id DESC) AS rg FROM gestion_suivi_module) x
      WHERE rg <= 20 ORDER BY module, pose_le DESC, id DESC`);
  for (const m of MODULES_SUIVI) {
    const siens = rows.filter((r) => r.module === m);
    if (siens.length === 0) continue;
    modules[m] = { actif: siens[0].actif, poseLe: siens[0].le, posePar: siens[0].par, journal: siens.map((r) => ({ le: r.le, actif: r.actif, par: r.par })) };
  }
  return { disponible: true, peutModifier, modules };
}

/**
 * 🔴🔴 LE CONTRÔLE AU MOMENT DE CHAQUE ENVOI AUTOMATIQUE : le module est-il actif ? Sans la 540, ou sans ligne : oui (aucun changement). Une base qui ne répond
 * pas : NON (dans le doute, rien ne part). LECTURE SEULE.
 */
export async function moduleSuiviActif(m: ModuleSuivi): Promise<boolean> {
  try {
    if (!(await modulesDisponibles())) return true;
    const { rows } = await query<{ actif: boolean }>('SELECT actif FROM gestion_suivi_module WHERE module = $1 ORDER BY pose_le DESC, id DESC LIMIT 1', [m]);
    return rows[0]?.actif !== false;
  } catch { return false; }
}

/** Poser l'état d'un module (une ligne de plus ; rien ne s'efface) — la route l'a réservé aux administrateurs. */
export async function poserModuleSuivi(m: ModuleSuivi, actif: boolean, auteur: { id: number | null; libelle: string }): Promise<{ etat: 'ok' } | { etat: 'sans_schema' }> {
  if (!(await modulesDisponibles())) return { etat: 'sans_schema' };
  await query('INSERT INTO gestion_suivi_module (module, actif, pose_par_id, pose_par) VALUES ($1, $2, $3, $4)', [m, actif, auteur.id, auteur.libelle.trim() || 'inconnu']);
  return { etat: 'ok' };
}

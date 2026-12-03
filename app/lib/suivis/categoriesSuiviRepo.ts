import { query, withTransaction } from '../db/client';
import {
  compteursCategories, configDeDepart, erreursConfig, ordreDesBandes, type CleSuiviCategories, type ConfigCategories, type Position,
} from './categoriesSuivi';

/**
 * ══ 🔴🔴 LES CATÉGORIES D'UN SUIVI : LECTURE, VALIDATION AU SERVEUR, CONTRÔLE SUR LES VRAIES LIGNES, HISTORIQUE (Arno, 03/12/2026). IMPUR (base). ═════════
 *   · LIRE : la configuration en vigueur (migration 544) ; sans la migration, la configuration de départ (identique au classement d'avant).
 *   · VALIDER (niveau 2c) : la configuration complète est REVALIDÉE ici (`erreursConfig`, la fonction même de l'écran) — le serveur ne fait jamais confiance
 *     au navigateur ; refus complet, rien n'est écrit. Puis, dans UNE transaction : la version suivante (en ajout seul), la configuration en vigueur (le
 *     déclencheur de la base revérifie, niveau 2d), le journal des réglages ; et la VÉRIFICATION SUR LES DONNÉES (niveau 2e) : chaque vraie ligne du suivi a
 *     UNE et UNE SEULE catégorie, et la somme des compteurs est celle d'avant — sinon tout est annulé et l'erreur est journalisée.
 */
export interface LectureCategories { config: ConfigCategories; version: number; valideLe: string | null; validePar: string | null; disponible: boolean }
export interface VersionCategories { version: number; motif: string; valideLe: string; validePar: string; config: ConfigCategories }
type Ligne = { coupures: number[]; temporelles: ConfigCategories['temporelles']; etats: ConfigCategories['etats']; redirections: Record<string, string> };
const versConfig = (suivi: CleSuiviCategories, r: Ligne): ConfigCategories => ({ suivi, coupures: r.coupures.map(Number), temporelles: r.temporelles, etats: r.etats, redirections: r.redirections ?? {} });

let dispo: boolean | null = null;
export async function categoriesDisponibles(): Promise<boolean> {
  if (dispo !== null) return dispo;
  const { rows } = await query<{ ok: boolean }>(`SELECT to_regclass('public.gestion_suivi_categories') IS NOT NULL AS ok`);
  dispo = rows[0]?.ok === true;
  return dispo;
}

/** La configuration en vigueur. LECTURE SEULE. */
export async function lireCategories(suivi: CleSuiviCategories, defautTf?: number): Promise<LectureCategories> {
  if (!(await categoriesDisponibles())) return { config: configDeDepart(suivi, defautTf), version: 0, valideLe: null, validePar: null, disponible: false };
  const { rows } = await query<Ligne & { version: number; valide_le: string; valide_par: string }>(
    'SELECT coupures, temporelles, etats, redirections, version, valide_le::text, valide_par FROM gestion_suivi_categories WHERE suivi = $1', [suivi]);
  const r = rows[0];
  if (r === undefined) return { config: configDeDepart(suivi, defautTf), version: 0, valideLe: null, validePar: null, disponible: true };
  return { config: versConfig(suivi, r), version: r.version, valideLe: r.valide_le, validePar: r.valide_par, disponible: true };
}

/** L'historique (la plus récente en tête). LECTURE SEULE. */
export async function versionsCategories(suivi: CleSuiviCategories): Promise<VersionCategories[]> {
  if (!(await categoriesDisponibles())) return [];
  const { rows } = await query<Ligne & { version: number; motif: string; valide_le: string; valide_par: string }>(
    `SELECT version, motif, to_char(valide_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS valide_le, valide_par, coupures, temporelles, etats, redirections
       FROM gestion_suivi_categories_version WHERE suivi = $1 ORDER BY version DESC LIMIT 50`, [suivi]);
  return rows.map((r) => ({ version: r.version, motif: r.motif, valideLe: r.valide_le, validePar: r.valide_par, config: versConfig(suivi, r) }));
}

const resume = (c: ConfigCategories): string => ordreDesBandes(c).map((k) => {
  const i = c.temporelles.findIndex((x) => x.id === k.id);
  return i < 0 ? k.nom : `${k.nom} [${i === 0 ? '−∞' : c.coupures[i - 1]} ; ${i === c.coupures.length ? '+∞' : c.coupures[i]}[`;
}).join(' · ');

export type IssueCategories = { etat: 'ok'; version: number } | { etat: 'refus'; motif: string; erreurs?: { champ: string; message: string }[] };
/**
 * VALIDER une configuration (le brouillon de l'éditeur, ou une version d'avant / celle d'origine). `positions` : les VRAIES lignes du suivi au moment de la
 * validation (relues par la route, jamais venues du navigateur). `verifier` : injectable pour les tests (la vérification sur les données).
 */
export async function validerCategories(o: { suivi: CleSuiviCategories; config: unknown; motif: string; auteur: { id: number | null; libelle: string };
  positions: readonly Position[] }): Promise<IssueCategories> {
  const erreurs = erreursConfig(o.config);
  const c = o.config as ConfigCategories;
  if (erreurs.length === 0 && c.suivi !== o.suivi) erreurs.push({ champ: 'config', message: 'Cette configuration n’est pas celle de ce suivi.' });
  if (erreurs.length > 0) return { etat: 'refus', motif: `Rien n’est enregistré : ${erreurs.map((e) => e.message).join(' ; ')}`, erreurs };
  if (!(await categoriesDisponibles())) return { etat: 'refus', motif: 'Mise à jour de la base à appliquer (migration 544) : rien n’est enregistré.' };
  const avant = await lireCategories(o.suivi);
  const totalAvant = compteursCategories(o.positions, avant.config).total;
  const propre: ConfigCategories = { suivi: o.suivi, coupures: c.coupures, temporelles: c.temporelles.map((k) => ({ ...k, nom: k.nom.trim() })),
    etats: c.etats.map((k) => ({ ...k, nom: k.nom.trim() })), redirections: c.redirections ?? {} };
  try {
    const version = await withTransaction(async (q) => {
      const { rows: [v] } = await q<{ n: number }>('SELECT coalesce(max(version), 0) + 1 AS n FROM gestion_suivi_categories_version WHERE suivi = $1', [o.suivi]);
      const args = [o.suivi, propre.coupures, JSON.stringify(propre.temporelles), JSON.stringify(propre.etats), JSON.stringify(propre.redirections), v.n];
      await q(`INSERT INTO gestion_suivi_categories_version (suivi, version, coupures, temporelles, etats, redirections, motif, valide_par)
               VALUES ($1, $6, $2, $3::jsonb, $4::jsonb, $5::jsonb, $7, $8)`, [...args, o.motif, o.auteur.libelle]);
      await q(`INSERT INTO gestion_suivi_categories (suivi, coupures, temporelles, etats, redirections, version, valide_le, valide_par)
               VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6, now(), $7)
               ON CONFLICT (suivi) DO UPDATE SET coupures = EXCLUDED.coupures, temporelles = EXCLUDED.temporelles, etats = EXCLUDED.etats,
                 redirections = EXCLUDED.redirections, version = EXCLUDED.version, valide_le = now(), valide_par = EXCLUDED.valide_par`, [...args, o.auteur.libelle]);
      // 🔴 (2e) LA VÉRIFICATION SUR LES DONNÉES, sur ce que la base vient d'écrire (relu dans la transaction)
      const { rows: [relu] } = await q<Ligne>('SELECT coupures, temporelles, etats, redirections FROM gestion_suivi_categories WHERE suivi = $1', [o.suivi]);
      const ecrite = versConfig(o.suivi, relu);
      const encore = erreursConfig(ecrite);
      const apres = compteursCategories(o.positions, ecrite);
      if (encore.length > 0 || apres.total !== totalAvant || apres.total !== o.positions.length) {
        throw new Error(`vérification sur les données : ${apres.total} ligne(s) classée(s) pour ${o.positions.length} (avant : ${totalAvant})${encore.length > 0 ? ` ; ${encore[0].message}` : ''}`);
      }
      await q(`INSERT INTO gestion_suivi_reglage_journal (suivi, champ, libelle, ancienne, nouvelle, pose_par_id, pose_par) VALUES ($1, 'categories', $2, $3, $4, $5, $6)`,
        [o.suivi, `Catégories et périodes (version ${v.n} — ${o.motif})`, resume(avant.config), resume(ecrite), o.auteur.id, o.auteur.libelle]);
      return v.n;
    });
    return { etat: 'ok', version };
  } catch (e) {
    const m = (e as Error)?.message ?? 'erreur';
    console.error('[suivis/categories] validation annulée (%s) : %s', o.suivi, m);
    await query(`INSERT INTO gestion_suivi_reglage_journal (suivi, champ, libelle, ancienne, nouvelle, pose_par_id, pose_par) VALUES ($1, 'categories_refus', 'Catégories et périodes — validation ANNULÉE', $2, $3, $4, $5)`,
      [o.suivi, resume(avant.config), m.slice(0, 500), o.auteur.id, o.auteur.libelle]).catch(() => undefined);
    return { etat: 'refus', motif: `Rien n’est enregistré : la validation a été annulée (${m.includes('categories ') ? m.replace(/^.*categories [a-z_]+: /, '') : m}).` };
  }
}

/** Les positions des VRAIES lignes du suivi aujourd'hui (la lecture de l'écran, sans Gmail), et le jour. LECTURE SEULE. */
export async function positionsDesLignes(suivi: CleSuiviCategories): Promise<{ aujourdhui: string; positions: Position[] }> {
  const { positionDeLaLigneSuivi } = await import('./positionsSuivi');
  const lu = suivi === 'entretiens'
    ? await (await import('../location/suiviEntretienRepo')).lireSuiviEntretiens({ nonLus: false })
    : await (await import('./suiviAnnuelRepo')).lireSuiviAnnuel(suivi, { nonLus: false });
  return { aujourdhui: lu.aujourdhui, positions: lu.lignes.map((l) => positionDeLaLigneSuivi(suivi, l, lu.aujourdhui)) };
}

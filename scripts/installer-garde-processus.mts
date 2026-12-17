#!/usr/bin/env node
/**
 * ══ Installe le garde « processus » dans `.claude/settings.local.json` — lancé par Arno (décision du 17/12/2026, finitions du lot « jeton
 * Drive affiché par pgrep -fl ») ═══════════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * L'agent n'a pas le droit d'écrire ce fichier (protection de Claude Code) : c'est Arno qui lance, dans le Terminal de macOS,
 * `.captures/drive-jeton/4-installer-garde.sh`, qui appelle ce script. Ce qu'il fait, dans l'ordre :
 *   1. SAUVEGARDE horodatée du fichier (copie octet pour octet, par défaut dans `.captures/drive-jeton/`, ignoré par git) ;
 *   2. AJOUTE, sans rien retirer ni réordonner de l'existant : les 4 règles `permissions.deny` qui manquent (`Bash(pgrep -fl*)`,
 *      `Bash(pgrep -lf*)`, `Bash(ps aux*)`, `Bash(ps -ef*)`) et, s'il n'y est pas déjà, le hook `PreToolUse` (matcher `Bash`) qui lance
 *      `scripts/garde-processus.mts` — celui qui refuse les autres formes (`ps -o command`, `ps -E`, `ps` nu…) ;
 *   3. RELIT le fichier écrit et le VÉRIFIE (JSON valide ; chaque règle allow/ask/deny d'avant toujours là ; les autres clés inchangées ;
 *      les 4 règles et le hook présents) ; si une vérification échoue, la sauvegarde est REMISE et le script le dit (code 1) ;
 *   4. affiche « GARDE INSTALLÉE ».
 * Rien à faire (tout déjà en place) : le fichier n'est pas réécrit, « GARDE INSTALLÉE (déjà en place : rien n'a changé) ».
 *
 *   node scripts/installer-garde-processus.mts [--fichier=<settings.local.json>] [--racine=<dépôt>] [--sauvegardes=<dossier>]
 *
 * Aucune dépendance (Node ≥ 22.18 exécute ce TypeScript tel quel). Épreuves : app/lib/ops/installerGardeProcessus.test.ts — sur des
 * COPIES, jamais sur le vrai fichier. `--simuler-echec` (épreuves seulement) écrit un fichier invalide pour exercer la remise de la sauvegarde.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REGLES_DENY: readonly string[] = ['Bash(pgrep -fl*)', 'Bash(pgrep -lf*)', 'Bash(ps aux*)', 'Bash(ps -ef*)'];
/** Ce qui identifie le hook du garde, quelle que soit l'écriture exacte de sa commande. */
export const MARQUE_GARDE = 'scripts/garde-processus.mts';
export const MESSAGE_INSTALLE = 'GARDE INSTALLÉE';

type Json = Record<string, unknown>;

export function commandeHook(racine: string): string {
  return `node "\${CLAUDE_PROJECT_DIR:-${racine}}/${MARQUE_GARDE}"`;
}

export function blocHook(racine: string): Json {
  return { matcher: 'Bash', hooks: [{ type: 'command', command: commandeHook(racine), timeout: 10, statusMessage: 'garde processus (pgrep -fl, ps aux…)' }] };
}

const estObjet = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

export interface Fusion { reglages: Json; ajouts: string[] }

/** Les réglages avec le garde : l'existant est rendu tel quel (ordre des clés compris), seuls les manques sont ajoutés. PUR (copie profonde). */
export function fusionner(reglages: Json, racine: string): Fusion {
  const copie = JSON.parse(JSON.stringify(reglages)) as Json;
  const ajouts: string[] = [];
  if (copie.permissions === undefined) copie.permissions = {};
  if (!estObjet(copie.permissions)) throw new Error('« permissions » n’est pas un objet : rien n’est fait');
  const permissions = copie.permissions;
  if (permissions.deny === undefined) permissions.deny = [];
  if (!Array.isArray(permissions.deny)) throw new Error('« permissions.deny » n’est pas une liste : rien n’est fait');
  const deny = permissions.deny as unknown[];
  for (const regle of REGLES_DENY) if (!deny.includes(regle)) { deny.push(regle); ajouts.push(`deny ${regle}`); }
  if (copie.hooks === undefined) copie.hooks = {};
  if (!estObjet(copie.hooks)) throw new Error('« hooks » n’est pas un objet : rien n’est fait');
  const hooks = copie.hooks;
  if (hooks.PreToolUse === undefined) hooks.PreToolUse = [];
  if (!Array.isArray(hooks.PreToolUse)) throw new Error('« hooks.PreToolUse » n’est pas une liste : rien n’est fait');
  const pre = hooks.PreToolUse as unknown[];
  if (!pre.some((e) => JSON.stringify(e).includes(MARQUE_GARDE))) { pre.push(blocHook(racine)); ajouts.push(`hook PreToolUse (Bash) → ${MARQUE_GARDE}`); }
  return { reglages: copie, ajouts };
}

/** Les problèmes du fichier écrit, relu : vide si tout est conforme. */
export function verifier(avant: Json, apres: unknown): string[] {
  const problemes: string[] = [];
  if (!estObjet(apres)) return ['le fichier relu n’est pas un objet JSON'];
  for (const cle of Object.keys(avant)) {
    if (!(cle in apres)) { problemes.push(`clé « ${cle} » disparue`); continue; }
    if (cle !== 'permissions' && cle !== 'hooks' && JSON.stringify(avant[cle]) !== JSON.stringify(apres[cle])) problemes.push(`clé « ${cle} » modifiée`);
  }
  const permAvant = estObjet(avant.permissions) ? avant.permissions : {};
  const permApres = estObjet(apres.permissions) ? apres.permissions : {};
  for (const liste of ['allow', 'ask', 'deny']) {
    const a = Array.isArray(permAvant[liste]) ? (permAvant[liste] as unknown[]) : [];
    const b = Array.isArray(permApres[liste]) ? (permApres[liste] as unknown[]) : [];
    for (const regle of a) if (!b.some((x) => JSON.stringify(x) === JSON.stringify(regle))) problemes.push(`règle ${liste} disparue : ${JSON.stringify(regle)}`);
  }
  for (const cle of Object.keys(permAvant)) {
    if (!(cle in permApres)) problemes.push(`permissions.${cle} disparu`);
    else if (!['allow', 'ask', 'deny'].includes(cle) && JSON.stringify(permAvant[cle]) !== JSON.stringify(permApres[cle])) problemes.push(`permissions.${cle} modifié`);
  }
  const deny = Array.isArray(permApres.deny) ? (permApres.deny as unknown[]) : [];
  for (const regle of REGLES_DENY) if (!deny.includes(regle)) problemes.push(`règle deny absente : ${regle}`);
  const hooksApres = estObjet(apres.hooks) ? apres.hooks : {};
  const pre = Array.isArray(hooksApres.PreToolUse) ? (hooksApres.PreToolUse as unknown[]) : [];
  if (!pre.some((e) => JSON.stringify(e).includes(MARQUE_GARDE))) problemes.push('hook du garde absent de hooks.PreToolUse');
  const hooksAvant = estObjet(avant.hooks) ? avant.hooks : {};
  for (const cle of Object.keys(hooksAvant)) {
    const a = Array.isArray(hooksAvant[cle]) ? (hooksAvant[cle] as unknown[]) : [hooksAvant[cle]];
    const b = Array.isArray(hooksApres[cle]) ? (hooksApres[cle] as unknown[]) : [hooksApres[cle]];
    for (const e of a) if (!b.some((x) => JSON.stringify(x) === JSON.stringify(e))) problemes.push(`hooks.${cle} : une entrée d’avant a disparu`);
  }
  return problemes;
}

export function horodatage(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export interface Options { fichier: string; racine: string; sauvegardes: string; maintenant?: Date; simulerEchec?: boolean }
export interface Resultat { code: 0 | 1 | 2; lignes: string[]; sauvegarde: string | null; ajouts: string[] }

/** Installe dans le fichier donné. Ne jette jamais : le résultat porte le code de sortie et le texte à afficher. */
export function installerDansFichier(o: Options): Resultat {
  const lignes: string[] = [];
  if (!existsSync(o.fichier)) return { code: 2, lignes: [`⛔ ${o.fichier} n’existe pas : rien n’est fait.`], sauvegarde: null, ajouts: [] };
  const texteAvant = readFileSync(o.fichier, 'utf8');
  let avant: unknown;
  try { avant = JSON.parse(texteAvant); } catch (e) { return { code: 2, lignes: [`⛔ ${o.fichier} n’est pas un JSON lisible (${e instanceof Error ? e.message : String(e)}) : rien n’est fait.`], sauvegarde: null, ajouts: [] }; }
  if (!estObjet(avant)) return { code: 2, lignes: [`⛔ ${o.fichier} n’est pas un objet JSON : rien n’est fait.`], sauvegarde: null, ajouts: [] };

  let fusion: Fusion;
  try { fusion = fusionner(avant, o.racine); } catch (e) { return { code: 2, lignes: [`⛔ ${e instanceof Error ? e.message : String(e)}`], sauvegarde: null, ajouts: [] }; }
  if (fusion.ajouts.length === 0) {
    return { code: 0, lignes: [`${MESSAGE_INSTALLE} (déjà en place : rien n’a changé dans ${o.fichier})`], sauvegarde: null, ajouts: [] };
  }

  mkdirSync(o.sauvegardes, { recursive: true });
  const sauvegarde = path.join(o.sauvegardes, `${path.basename(o.fichier)}.avant-garde-${horodatage(o.maintenant ?? new Date())}`);
  copyFileSync(o.fichier, sauvegarde);
  if (readFileSync(sauvegarde, 'utf8') !== texteAvant) return { code: 2, lignes: [`⛔ la sauvegarde ${sauvegarde} diffère de l’original : rien n’est écrit.`], sauvegarde, ajouts: [] };
  lignes.push(`sauvegarde : ${sauvegarde}`);

  writeFileSync(o.fichier, o.simulerEchec ? '{' : JSON.stringify(fusion.reglages, null, 2) + '\n');
  let relu: unknown = null;
  let problemes: string[];
  try { relu = JSON.parse(readFileSync(o.fichier, 'utf8')); problemes = verifier(avant, relu); } catch (e) { problemes = [`JSON invalide après écriture (${e instanceof Error ? e.message : String(e)})`]; }
  if (problemes.length > 0) {
    copyFileSync(sauvegarde, o.fichier);
    const remis = readFileSync(o.fichier, 'utf8') === texteAvant;
    lignes.push(`⛔ vérification ratée : ${problemes.join(' ; ')}.`);
    lignes.push(remis ? `La sauvegarde a été REMISE : ${o.fichier} est redevenu exactement ce qu’il était.` : `⛔⛔ La remise de la sauvegarde a échoué : remets ${sauvegarde} à la main sur ${o.fichier}.`);
    return { code: 1, lignes, sauvegarde, ajouts: [] };
  }
  for (const a of fusion.ajouts) lignes.push(`ajouté : ${a}`);
  lignes.push(`${MESSAGE_INSTALLE} — ${o.fichier} (rien retiré ; ${fusion.ajouts.length} ajout${fusion.ajouts.length > 1 ? 's' : ''}).`);
  lignes.push('Pour que Claude Code relise la configuration : ouvrir /hooks une fois dans la session, ou ouvrir une nouvelle session.');
  return { code: 0, lignes, sauvegarde, ajouts: fusion.ajouts };
}

export function lireArguments(argv: string[], racineParDefaut: string): Options {
  const lire = (nom: string): string | undefined => { const a = argv.find((x) => x.startsWith(`--${nom}=`)); return a === undefined ? undefined : a.slice(nom.length + 3); };
  const racine = lire('racine') ?? racineParDefaut;
  return {
    fichier: lire('fichier') ?? path.join(racine, '.claude', 'settings.local.json'),
    racine,
    sauvegardes: lire('sauvegardes') ?? path.join(racine, '.captures', 'drive-jeton'),
    simulerEchec: argv.includes('--simuler-echec'),
  };
}

function estLanceDirectement(): boolean {
  try { return realpathSync(process.argv[1] ?? '') === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (estLanceDirectement()) {
  const racineParDefaut = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const r = installerDansFichier(lireArguments(process.argv.slice(2), racineParDefaut));
  for (const l of r.lignes) console.log(l);
  process.exitCode = r.code;
}

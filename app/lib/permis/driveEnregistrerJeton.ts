/**
 * Enregistre un nouveau jeton de rafraîchissement Drive (GOOGLE_DRIVE_REFRESH_TOKEN) SANS jamais l'afficher — décision d'Arno du
 * 17/12/2026 (lot « jeton Drive affiché par pgrep -fl », finitions). Trois écritures, toutes à droits 600 :
 *   1. une SAUVEGARDE horodatée du `.env` tel qu'il était (copie octet pour octet) ;
 *   2. le `.env` de la recette, où la SEULE ligne `GOOGLE_DRIVE_REFRESH_TOKEN=` est remplacée (les autres lignes sont rendues telles quelles ;
 *      s'il y en avait plusieurs, une seule reste ; s'il n'y en avait aucune, elle est ajoutée à la fin) ;
 *   3. pour la PRODUCTION, un fichier d'une ligne `GOOGLE_DRIVE_REFRESH_TOKEN=…` dans `.captures/drive-jeton/` (ignoré par git), que le script de
 *      remplacement en production lit puis efface.
 * Le texte rendu au terminal ne porte que l'empreinte sha256/8 du jeton (la même que `scripts/empreinte-variable.sh` et `npm run drive:verifier`)
 * et les chemins écrits. PUR dans sa partie texte (`remplacerVariableEnv`, `ligneEnv`) ; les écritures passent par `node:fs` sur des chemins
 * donnés, ce qui permet de les éprouver dans un dossier temporaire. Épreuves : driveEnregistrerJeton.test.ts.
 */
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { empreinte8 } from './driveVerifierJeton';

export const NOM_VARIABLE_JETON = 'GOOGLE_DRIVE_REFRESH_TOKEN';
/** Droits des trois fichiers écrits : lisibles par le seul propriétaire. */
export const DROITS_SECRET = 0o600;

export interface Remplacement { contenu: string; lignesTrouvees: number }

/** `NOM=valeur` — la valeur telle quelle (un jeton Google ne porte ni espace, ni dièse, ni guillemet). */
export function ligneEnv(nom: string, valeur: string): string {
  return `${nom}=${valeur}`;
}

/**
 * Remplace, dans le texte d'un .env, la ou les lignes qui affectent `nom` (forme `NOM=…` ou `export NOM=…`, espaces tolérés) par UNE ligne
 * `NOM=valeur` (le préfixe `export ` est conservé s'il y était), à la place de la DERNIÈRE trouvée — celle que dotenv retient ; les autres
 * disparaissent. Une ligne commentée n'est pas une affectation. Sans affectation : la ligne est ajoutée à la fin (après un saut de ligne si
 * le fichier n'en finissait pas par un). Le style de fin de ligne (LF ou CRLF) de la ligne remplacée est conservé.
 */
export function remplacerVariableEnv(contenu: string, nom: string, valeur: string): Remplacement {
  const motif = new RegExp(`^[ \\t]*(export[ \\t]+)?${nom}[ \\t]*=`);
  const lignes = contenu.split('\n');
  const indices: number[] = [];
  lignes.forEach((l, i) => { if (motif.test(l.replace(/\r$/, ''))) indices.push(i); });
  if (indices.length === 0) {
    const finDeLigne = contenu.includes('\r\n') ? '\r\n' : '\n';
    const base = contenu === '' || contenu.endsWith('\n') ? contenu : contenu + finDeLigne;
    return { contenu: `${base}${ligneEnv(nom, valeur)}${finDeLigne}`, lignesTrouvees: 0 };
  }
  const derniere = indices[indices.length - 1];
  const ancienne = lignes[derniere];
  const crlf = ancienne.endsWith('\r');
  const prefixe = /^[ \t]*export[ \t]+/.test(ancienne) ? 'export ' : '';
  const nouvelle = `${prefixe}${ligneEnv(nom, valeur)}${crlf ? '\r' : ''}`;
  const resultat: string[] = [];
  lignes.forEach((l, i) => {
    if (i === derniere) resultat.push(nouvelle);          // la dernière affectation prend la nouvelle ligne
    else if (!indices.includes(i)) resultat.push(l);      // les autres affectations disparaissent ; tout le reste est rendu tel quel
  });
  return { contenu: resultat.join('\n'), lignesTrouvees: indices.length };
}

export interface ParametresEnregistrement {
  /** Le `.env` de la recette (chemin absolu). */
  cheminEnv: string;
  /** Le dossier où déposer la sauvegarde du `.env` et le fichier pour la production (créé s'il manque). */
  dossierDepot: string;
  /** La nouvelle valeur — jamais rendue. */
  valeur: string;
  /** L'instant, pour l'horodatage des fichiers (injectable). */
  maintenant?: Date;
}

export interface Enregistrement {
  empreinte: string;
  lignesTrouvees: number;
  cheminEnv: string;
  cheminSauvegarde: string;
  cheminProduction: string;
}

/** `AAAA-MM-JJ-HHMM`, heure locale — le même horodatage que les autres fichiers de `.captures/`. */
export function horodatage(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

/**
 * Sauvegarde le `.env`, y remplace le jeton, écrit le fichier pour la production. Refuse (exception, rien d'écrit) si la valeur est vide ou si
 * le `.env` n'existe pas : on ne crée pas un `.env` à partir de rien. Ordre : sauvegarde d'abord (et vérifiée octet pour octet), puis `.env`,
 * puis le fichier production — un échec entre les deux laisse au moins la sauvegarde.
 */
export function enregistrerJetonDrive(p: ParametresEnregistrement): Enregistrement {
  const valeur = p.valeur.trim();
  if (valeur === '') throw new Error('valeur de jeton vide : rien n’est écrit');
  if (/[\r\n]/.test(valeur)) throw new Error('valeur de jeton sur plusieurs lignes : rien n’est écrit');
  if (!existsSync(p.cheminEnv)) throw new Error(`${p.cheminEnv} n’existe pas : rien n’est écrit (le .env doit déjà exister)`);
  const quand = horodatage(p.maintenant ?? new Date());
  mkdirSync(p.dossierDepot, { recursive: true });

  const cheminSauvegarde = path.join(p.dossierDepot, `env-recette-avant-${quand}.env`);
  copyFileSync(p.cheminEnv, cheminSauvegarde);
  chmodSync(cheminSauvegarde, DROITS_SECRET);
  const avant = readFileSync(p.cheminEnv);
  if (!avant.equals(readFileSync(cheminSauvegarde))) throw new Error('la sauvegarde du .env diffère de l’original : rien d’autre n’est écrit');

  const r = remplacerVariableEnv(avant.toString('utf8'), NOM_VARIABLE_JETON, valeur);
  writeFileSync(p.cheminEnv, r.contenu, { mode: DROITS_SECRET });
  chmodSync(p.cheminEnv, DROITS_SECRET);

  const cheminProduction = path.join(p.dossierDepot, `jeton-production-${quand}.env`);
  writeFileSync(cheminProduction, `${ligneEnv(NOM_VARIABLE_JETON, valeur)}\n`, { mode: DROITS_SECRET });
  chmodSync(cheminProduction, DROITS_SECRET);

  return { empreinte: empreinte8(valeur), lignesTrouvees: r.lignesTrouvees, cheminEnv: p.cheminEnv, cheminSauvegarde, cheminProduction };
}

/** Les droits effectifs d'un fichier (les 9 bits), pour le texte rendu et les épreuves. */
export function droits(chemin: string): number {
  return statSync(chemin).mode & 0o777;
}

/** Le texte pour le terminal — l'empreinte et les chemins, jamais la valeur. */
export function texteEnregistrement(e: Enregistrement): string {
  const combien = e.lignesTrouvees === 0 ? 'ligne ajoutée (aucune n’existait)' : e.lignesTrouvees === 1 ? 'ligne remplacée' : `${e.lignesTrouvees} lignes réduites à une`;
  return [
    `jeton enregistré, empreinte sha256/8 = ${e.empreinte}`,
    `  recette    : ${e.cheminEnv} — ${combien}, droits 600 (sauvegarde d’avant : ${e.cheminSauvegarde}, droits 600)`,
    `  production : ${e.cheminProduction} (une ligne, droits 600) — à passer au script de remplacement en production, qui l’efface`,
  ].join('\n');
}

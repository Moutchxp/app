import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DROITS_SECRET, droits, enregistrerJetonDrive, horodatage, ligneEnv, NOM_VARIABLE_JETON, remplacerVariableEnv, texteEnregistrement,
} from './driveEnregistrerJeton';
import { empreinte8 } from './driveVerifierJeton';

/**
 * 🔴 Arno (17/12/2026) — `npm run drive:autoriser` n'affiche plus jamais le jeton : il l'écrit dans le `.env` de la recette (sauvegarde
 * horodatée avant, droits 600) et dans un fichier d'une ligne pour la production (droits 600, dossier ignoré par git). Éprouvé sur des `.env`
 * FICTIFS dans un dossier temporaire ; aucune valeur réelle, aucun appel à Google. L'empreinte rendue est recoupée avec celle que calcule
 * `scripts/empreinte-variable.sh` sur le fichier écrit — le même chiffre que verra Arno aux étapes suivantes de la procédure.
 */
const RACINE = process.cwd();
const EMPREINTE_SH = path.join(RACINE, 'scripts', 'empreinte-variable.sh');
const ANCIEN = '1//0ancien-jeton-fictif-' + 'a'.repeat(79);
const NOUVEAU = '1//0nouveau-jeton-fictif-' + 'b'.repeat(78);
const ENV_FICTIF = `# .env fictif de l'épreuve\nDATABASE_URL=postgresql://localhost:5432/fictive\nGOOGLE_DRIVE_CLIENT_ID=cid-fictif\nGOOGLE_DRIVE_REFRESH_TOKEN=${ANCIEN}\nGOOGLE_DRIVE_CLIENT_SECRET=secret-fictif\n`;

describe('remplacerVariableEnv', () => {
  it('remplace la seule ligne de la variable à sa place ; toutes les autres lignes sont rendues octet pour octet', () => {
    const r = remplacerVariableEnv(ENV_FICTIF, NOM_VARIABLE_JETON, NOUVEAU);
    expect(r.lignesTrouvees).toBe(1);
    expect(r.contenu).toBe(ENV_FICTIF.replace(ANCIEN, NOUVEAU));
    expect(r.contenu).not.toContain(ANCIEN);
    expect(r.contenu.split('\n')).toHaveLength(ENV_FICTIF.split('\n').length);
  });
  it('tolère les écritures de dotenv : export, espaces autour du « = », CRLF ; une ligne commentée n’est pas une affectation', () => {
    expect(remplacerVariableEnv(`export ${NOM_VARIABLE_JETON} = ${ANCIEN}\nX=1\n`, NOM_VARIABLE_JETON, NOUVEAU)).toEqual({ contenu: `export ${NOM_VARIABLE_JETON}=${NOUVEAU}\nX=1\n`, lignesTrouvees: 1 });
    expect(remplacerVariableEnv(`A=1\r\n${NOM_VARIABLE_JETON}=${ANCIEN}\r\nB=2\r\n`, NOM_VARIABLE_JETON, NOUVEAU)).toEqual({ contenu: `A=1\r\n${NOM_VARIABLE_JETON}=${NOUVEAU}\r\nB=2\r\n`, lignesTrouvees: 1 });
    const commentee = `# ${NOM_VARIABLE_JETON}=${ANCIEN}\n${NOM_VARIABLE_JETON}=${ANCIEN}\n`;
    expect(remplacerVariableEnv(commentee, NOM_VARIABLE_JETON, NOUVEAU)).toEqual({ contenu: `# ${NOM_VARIABLE_JETON}=${ANCIEN}\n${NOM_VARIABLE_JETON}=${NOUVEAU}\n`, lignesTrouvees: 1 });
  });
  it('ne touche pas un nom qui contient le nom cherché', () => {
    const autres = `X${NOM_VARIABLE_JETON}=garde\n${NOM_VARIABLE_JETON}_2=garde\n${NOM_VARIABLE_JETON}=${ANCIEN}\n`;
    expect(remplacerVariableEnv(autres, NOM_VARIABLE_JETON, NOUVEAU).contenu).toBe(`X${NOM_VARIABLE_JETON}=garde\n${NOM_VARIABLE_JETON}_2=garde\n${NOM_VARIABLE_JETON}=${NOUVEAU}\n`);
  });
  it('plusieurs affectations : une seule reste, à la place de la dernière (celle que dotenv retenait)', () => {
    const r = remplacerVariableEnv(`${NOM_VARIABLE_JETON}=vieux1\nA=1\n${NOM_VARIABLE_JETON}=vieux2\nB=2\n`, NOM_VARIABLE_JETON, NOUVEAU);
    expect(r).toEqual({ contenu: `A=1\n${NOM_VARIABLE_JETON}=${NOUVEAU}\nB=2\n`, lignesTrouvees: 2 });
  });
  it('aucune affectation : la ligne est ajoutée à la fin, avec un saut de ligne si le fichier n’en finissait pas par un', () => {
    expect(remplacerVariableEnv('A=1\n', NOM_VARIABLE_JETON, NOUVEAU)).toEqual({ contenu: `A=1\n${NOM_VARIABLE_JETON}=${NOUVEAU}\n`, lignesTrouvees: 0 });
    expect(remplacerVariableEnv('A=1', NOM_VARIABLE_JETON, NOUVEAU)).toEqual({ contenu: `A=1\n${NOM_VARIABLE_JETON}=${NOUVEAU}\n`, lignesTrouvees: 0 });
    expect(remplacerVariableEnv('', NOM_VARIABLE_JETON, NOUVEAU)).toEqual({ contenu: `${NOM_VARIABLE_JETON}=${NOUVEAU}\n`, lignesTrouvees: 0 });
    expect(remplacerVariableEnv('A=1\r\n', NOM_VARIABLE_JETON, NOUVEAU).contenu).toBe(`A=1\r\n${NOM_VARIABLE_JETON}=${NOUVEAU}\r\n`);
  });
  it('ligneEnv et horodatage', () => {
    expect(ligneEnv('X', 'y')).toBe('X=y');
    expect(horodatage(new Date(2026, 11, 17, 9, 5))).toBe('2026-12-17-0905');
  });
});

describe('enregistrerJetonDrive — dans un dossier temporaire, sur un .env fictif', () => {
  let dossier: string;
  let cheminEnv: string;
  let depot: string;
  const QUAND = new Date(2026, 11, 17, 21, 30);
  beforeEach(() => {
    dossier = mkdtempSync(path.join(tmpdir(), 'drive-jeton-'));
    cheminEnv = path.join(dossier, '.env');
    depot = path.join(dossier, 'captures', 'drive-jeton');          // n'existe pas encore : le module doit le créer
    writeFileSync(cheminEnv, ENV_FICTIF, { mode: 0o644 });
  });
  afterEach(() => { rmSync(dossier, { recursive: true, force: true }); });

  it('écrit la sauvegarde, le .env et le fichier production, tous à 600 ; rend l’empreinte et les chemins, jamais la valeur', () => {
    expect(droits(cheminEnv)).toBe(0o644);
    const e = enregistrerJetonDrive({ cheminEnv, dossierDepot: depot, valeur: NOUVEAU, maintenant: QUAND });
    expect(e).toEqual({
      empreinte: empreinte8(NOUVEAU), lignesTrouvees: 1, cheminEnv,
      cheminSauvegarde: path.join(depot, 'env-recette-avant-2026-12-17-2130.env'),
      cheminProduction: path.join(depot, 'jeton-production-2026-12-17-2130.env'),
    });
    // la sauvegarde : l'original, octet pour octet
    expect(readFileSync(e.cheminSauvegarde, 'utf8')).toBe(ENV_FICTIF);
    expect(droits(e.cheminSauvegarde)).toBe(DROITS_SECRET);
    // le .env : la seule ligne remplacée, le reste intact, droits 600
    expect(readFileSync(cheminEnv, 'utf8')).toBe(ENV_FICTIF.replace(ANCIEN, NOUVEAU));
    expect(droits(cheminEnv)).toBe(DROITS_SECRET);
    // le fichier production : une ligne, droits 600
    expect(readFileSync(e.cheminProduction, 'utf8')).toBe(`${NOM_VARIABLE_JETON}=${NOUVEAU}\n`);
    expect(droits(e.cheminProduction)).toBe(DROITS_SECRET);
    // le texte rendu : empreinte + chemins, aucune valeur (ni la nouvelle ni l'ancienne)
    const t = texteEnregistrement(e);
    expect(t.startsWith(`jeton enregistré, empreinte sha256/8 = ${empreinte8(NOUVEAU)}`)).toBe(true);
    expect(t).toContain('ligne remplacée');
    for (const secret of [NOUVEAU, ANCIEN, 'secret-fictif', 'b'.repeat(20), 'a'.repeat(20)]) expect(t).not.toContain(secret);
    expect(JSON.stringify(e)).not.toContain(NOUVEAU);
  });
  it('l’empreinte rendue est celle que scripts/empreinte-variable.sh calcule sur le .env écrit (et sur le fichier production)', () => {
    const e = enregistrerJetonDrive({ cheminEnv, dossierDepot: depot, valeur: NOUVEAU, maintenant: QUAND });
    for (const fichier of [cheminEnv, e.cheminProduction]) {
      const r = spawnSync('sh', [EMPREINTE_SH, NOM_VARIABLE_JETON, fichier], { encoding: 'utf8', timeout: 20_000 });
      expect(r.status, fichier).toBe(0);
      expect(r.stdout, fichier).toBe(`${NOM_VARIABLE_JETON} : sha256/8 = ${e.empreinte} (${NOUVEAU.length} caractères)\n`);
    }
    const ancienne = spawnSync('sh', [EMPREINTE_SH, NOM_VARIABLE_JETON, e.cheminSauvegarde], { encoding: 'utf8', timeout: 20_000 });
    expect(ancienne.stdout).toBe(`${NOM_VARIABLE_JETON} : sha256/8 = ${empreinte8(ANCIEN)} (${ANCIEN.length} caractères)\n`);
  });
  it('un .env sans la variable : ligne ajoutée ; deux horodatages différents : deux sauvegardes, rien d’écrasé', () => {
    writeFileSync(cheminEnv, 'A=1\n');
    const e1 = enregistrerJetonDrive({ cheminEnv, dossierDepot: depot, valeur: NOUVEAU, maintenant: new Date(2026, 11, 17, 21, 30) });
    expect(e1.lignesTrouvees).toBe(0);
    expect(readFileSync(cheminEnv, 'utf8')).toBe(`A=1\n${NOM_VARIABLE_JETON}=${NOUVEAU}\n`);
    expect(texteEnregistrement(e1)).toContain('ligne ajoutée');
    const e2 = enregistrerJetonDrive({ cheminEnv, dossierDepot: depot, valeur: ANCIEN, maintenant: new Date(2026, 11, 17, 21, 31) });
    expect(e2.cheminSauvegarde).not.toBe(e1.cheminSauvegarde);
    expect(readFileSync(e1.cheminSauvegarde, 'utf8')).toBe('A=1\n');
    expect(readFileSync(e2.cheminSauvegarde, 'utf8')).toBe(`A=1\n${NOM_VARIABLE_JETON}=${NOUVEAU}\n`);
    expect(readFileSync(cheminEnv, 'utf8')).toBe(`A=1\n${NOM_VARIABLE_JETON}=${ANCIEN}\n`);
  });
  it('refuse une valeur vide, une valeur sur deux lignes, ou un .env absent — sans rien écrire', () => {
    expect(() => enregistrerJetonDrive({ cheminEnv, dossierDepot: depot, valeur: '  ', maintenant: QUAND })).toThrow(/vide/);
    expect(() => enregistrerJetonDrive({ cheminEnv, dossierDepot: depot, valeur: 'a\nb', maintenant: QUAND })).toThrow(/plusieurs lignes/);
    expect(() => enregistrerJetonDrive({ cheminEnv: path.join(dossier, 'absent.env'), dossierDepot: depot, valeur: NOUVEAU, maintenant: QUAND })).toThrow(/n’existe pas/);
    expect(readFileSync(cheminEnv, 'utf8')).toBe(ENV_FICTIF);
    expect(existsSync(depot)).toBe(false);
  });
});

describe('app/scripts/drive-autoriser.ts — le CLI n’imprime jamais le jeton', () => {
  const source = readFileSync(path.join(RACINE, 'app', 'scripts', 'drive-autoriser.ts'), 'utf8');
  it('aucun console.log / console.error ne porte refresh_token ; le CLI passe par enregistrerJetonDrive et texteEnregistrement', () => {
    const lignes = source.split('\n').filter((l) => /console\.(log|error|warn|info)\(/.test(l));
    expect(lignes.length).toBeGreaterThan(3);
    for (const l of lignes) expect(l, l).not.toMatch(/refresh_token|GOOGLE_DRIVE_REFRESH_TOKEN=\$\{/);
    expect(source).toContain('enregistrerJetonDrive(');
    expect(source).toContain('texteEnregistrement(');
    expect(source).not.toMatch(/Colle cette ligne/);
  });
});

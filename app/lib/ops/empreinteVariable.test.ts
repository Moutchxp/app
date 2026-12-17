import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * 🔴 Arno (17/12/2026) — scripts/empreinte-variable.sh : l'empreinte sha256/8 d'une variable d'un .env, pour comparer la recette et la
 * production sans jamais afficher une valeur. Éprouvé sur des .env FICTIFS écrits dans un dossier temporaire. sha256("abc") commence par
 * ba7816bf.
 */
const SCRIPT = path.join(process.cwd(), 'scripts', 'empreinte-variable.sh');
const ABC = 'ba7816bf';

let dossier: string;
beforeEach(() => { dossier = mkdtempSync(path.join(tmpdir(), 'empreinte-')); });
afterEach(() => { rmSync(dossier, { recursive: true, force: true }); });

function lancer(nom: string, contenu: string | null, fichier = 'essai.env') {
  const chemin = path.join(dossier, fichier);
  if (contenu !== null) writeFileSync(chemin, contenu);
  return spawnSync('sh', [SCRIPT, nom, chemin], { encoding: 'utf8', timeout: 20_000 });
}

describe('empreinte-variable.sh', () => {
  it('lit la valeur comme dotenv : dernière affectation, export, retour chariot, espaces, guillemets, commentaire', () => {
    const cas: Array<[string, string]> = [
      ['X=abc\n', 'nu'],
      ['X=zzz\nX=abc\n', 'la dernière affectation l’emporte'],
      ['export X=abc\r\n', 'export + retour chariot'],
      ['X =  abc  \n', 'espaces autour'],
      ['X="abc"\n', 'guillemets doubles'],
      ["X='abc'\n", 'guillemets simples'],
      ['X=abc # commentaire\n', 'commentaire après une valeur non citée'],
      ['X="abc" # commentaire\n', 'commentaire après une valeur citée'],
      ['XY=nope\nX=abc\nAX=nope\n', 'un nom qui en contient un autre'],
    ];
    for (const [contenu, libelle] of cas) {
      const r = lancer('X', contenu);
      expect(r.status, libelle).toBe(0);
      expect(r.stdout, libelle).toBe(`X : sha256/8 = ${ABC} (3 caractères)\n`);
      expect(r.stdout, libelle).not.toContain('abc');
    }
  });
  it('une valeur citée garde son dièse ; une valeur longue est comptée en caractères', () => {
    const r = lancer('X', 'X="a#b"\n');
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/^X : sha256\/8 = [0-9a-f]{8} \(3 caractères\)\n$/);
    expect(r.stdout).not.toBe(`X : sha256/8 = ${ABC} (3 caractères)\n`);
    const long = lancer('JETON', `JETON=${'1//0' + 'f'.repeat(99)}\n`);
    expect(long.stdout).toMatch(/^JETON : sha256\/8 = [0-9a-f]{8} \(103 caractères\)\n$/);
    expect(long.stdout).not.toContain('ffff');
  });
  it('absent, vide, ou commenté : « absent », code 3', () => {
    for (const contenu of ['Y=abc\n', 'X=\n', 'X=   \n', '# X=abc\n', '']) {
      const r = lancer('X', contenu);
      expect(r.status, JSON.stringify(contenu)).toBe(3);
      expect(r.stdout, JSON.stringify(contenu)).toBe('X : absent\n');
    }
  });
  it('appel invalide : code 2, rien sur la sortie standard', () => {
    expect(lancer('X', null, 'inexistant.env').status).toBe(2);
    const mauvaisNom = lancer('X;rm', 'X=abc\n');
    expect(mauvaisNom.status).toBe(2);
    expect(mauvaisNom.stdout).toBe('');
    expect(spawnSync('sh', [SCRIPT], { encoding: 'utf8' }).status).toBe(2);
  });
  it('la même empreinte des deux côtés : shasum (Mac) et sha256sum (serveur) donnent le même résultat', () => {
    const r = spawnSync('sh', ['-c', `printf '%s' abc | shasum -a 256 | cut -c1-8; printf '%s' abc | sha256sum | cut -c1-8`], { encoding: 'utf8' });
    expect(r.stdout).toBe(`${ABC}\n${ABC}\n`);
  });
});

import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * 🔴 Arno (17/12/2026) — « aucun secret ne passe en argument de ligne de commande ». scripts/psql-sans-secret.sh : le mot de passe de l'URL de
 * base passe par PGPASSWORD, psql ne reçoit que l'URL sans lui. Éprouvé (1) fonction par fonction, (2) sur le VRAI scripts/recette.sh lancé dans
 * un faux dépôt (faux .env FICTIF, faux psql qui note ses arguments et son environnement, faux tsx et faux next) — rien ne touche la base ni le
 * serveur de recette.
 */
const RACINE = process.cwd();
const AIDE = path.join(RACINE, 'scripts', 'psql-sans-secret.sh');
const RECETTE = path.join(RACINE, 'scripts', 'recette.sh');
const MDP_FICTIF = 'mot de passe@fictif';            // décodé
const MDP_ENCODE = 'mot%20de%20passe%40fictif';      // tel qu'écrit dans une URL

function analyser(url: string): { sans: string; aMdp: string; mdp: string } {
  const r = spawnSync('/bin/bash', ['-c', `. "$1"; pg_analyser_url "$2"; printf '%s\\n%s\\n%s' "$_PG_URL_SANS_MDP" "$_PG_A_MDP" "$_PG_MDP"`, '_', AIDE, url], { encoding: 'utf8' });
  const [sans, aMdp, ...mdp] = r.stdout.split('\n');
  return { sans, aMdp, mdp: mdp.join('\n') };
}

describe('psql-sans-secret.sh — pg_analyser_url', () => {
  it('retire le mot de passe de l’URL et le décode pour PGPASSWORD', () => {
    expect(analyser(`postgresql://arno:${MDP_ENCODE}@127.0.0.1:5432/svav_recette`)).toEqual({ sans: 'postgresql://arno@127.0.0.1:5432/svav_recette', aMdp: '1', mdp: MDP_FICTIF });
    expect(analyser('postgres://u:simple@h/db?sslmode=require')).toEqual({ sans: 'postgres://u@h/db?sslmode=require', aMdp: '1', mdp: 'simple' });
  });
  it('laisse intacte une URL sans mot de passe, sans utilisateur, ou qui n’est pas une URL postgres', () => {
    for (const url of ['postgresql://127.0.0.1:5432/sansvisavis', 'postgresql://arno@127.0.0.1:5432/sansvisavis', 'postgresql:///sansvisavis?host=/var/run/postgresql', 'host=x dbname=y', '']) {
      expect(analyser(url), url).toEqual({ sans: url, aMdp: '0', mdp: '' });
    }
  });
  it('psql_sans_secret : psql reçoit l’URL SANS mot de passe en argument, et PGPASSWORD dans son environnement seulement s’il y en a un', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'psql-sans-secret-'));
    try {
      const journal = path.join(dir, 'journal');
      writeFileSync(path.join(dir, 'psql'), `#!/bin/bash\nprintf 'ARGS=%s\\n' "$*" >> "${journal}"; printf 'PGPASSWORD=%s\\n' "\${PGPASSWORD-<absent>}" >> "${journal}"\n`);
      chmodSync(path.join(dir, 'psql'), 0o755);
      const env = { PATH: `${dir}:/usr/bin:/bin` } as unknown as NodeJS.ProcessEnv;
      spawnSync('/bin/bash', ['-c', `. "$1"; psql_sans_secret "$2" -X -At -c 'select 1'`, '_', AIDE, `postgresql://arno:${MDP_ENCODE}@127.0.0.1:5432/db`], { env, encoding: 'utf8' });
      spawnSync('/bin/bash', ['-c', `. "$1"; psql_sans_secret "$2" -c 'select 2'`, '_', AIDE, 'postgresql://127.0.0.1:5432/db'], { env, encoding: 'utf8' });
      const lu = readFileSync(journal, 'utf8');
      expect(lu).toBe(`ARGS=postgresql://arno@127.0.0.1:5432/db -X -At -c select 1\nPGPASSWORD=${MDP_FICTIF}\nARGS=postgresql://127.0.0.1:5432/db -c select 2\nPGPASSWORD=<absent>\n`);
      expect(lu).not.toContain(MDP_ENCODE);
      const sansUrl = spawnSync('/bin/bash', ['-c', `. "$1"; psql_sans_secret`, '_', AIDE], { env, encoding: 'utf8' });
      expect(sansUrl.status).toBe(2);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('scripts/recette.sh dans un faux dépôt — la vraie suite d’appels', () => {
  let dir: string;
  let journal: string;
  let marqueNext: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'recette-essai-'));
    journal = path.join(dir, 'journal-psql');
    marqueNext = path.join(dir, 'next-lance');
    mkdirSync(path.join(dir, 'scripts'));
    mkdirSync(path.join(dir, 'node_modules', '.bin'), { recursive: true });
    mkdirSync(path.join(dir, 'bin'));
    copyFileSync(RECETTE, path.join(dir, 'scripts', 'recette.sh'));
    copyFileSync(AIDE, path.join(dir, 'scripts', 'psql-sans-secret.sh'));
    const faux = (chemin: string, corps: string) => { writeFileSync(chemin, `#!/bin/bash\n${corps}\n`); chmodSync(chemin, 0o755); };
    faux(path.join(dir, 'node_modules', '.bin', 'tsx'), 'exit 0');
    faux(path.join(dir, 'node_modules', '.bin', 'next'), `printf '%s\\n' "$*" > "${marqueNext}"`);
    faux(path.join(dir, 'bin', 'psql'), `printf 'ARGS=%s\\n' "$*" >> "${journal}"; printf 'PGPASSWORD=%s\\n' "\${PGPASSWORD-<absent>}" >> "${journal}"
case "$*" in
  *"select 1"*) [ "\${FAUX_PSQL_ECHEC:-0}" = 1 ] && exit 1; echo 1 ;;
  *current_database*) echo svav_recette ;;
esac`);
  });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  function lancer(urlDotEnv: string, o: { echec?: boolean; args?: string[] } = {}) {
    writeFileSync(path.join(dir, '.env'), `# .env FICTIF de l'épreuve\nDATABASE_URL=${urlDotEnv}\nAUTRE=1\n`);
    const r = spawnSync('/bin/bash', [path.join(dir, 'scripts', 'recette.sh'), ...(o.args ?? [])], {
      cwd: dir, encoding: 'utf8', timeout: 20_000,
      env: { PATH: `${path.join(dir, 'bin')}:${path.dirname(process.execPath)}:/usr/bin:/bin`, HOME: dir, ...(o.echec ? { FAUX_PSQL_ECHEC: '1' } : {}) } as unknown as NodeJS.ProcessEnv,
    });
    return { code: r.status, sortie: r.stdout + r.stderr, journal: existsSync(journal) ? readFileSync(journal, 'utf8') : '', next: existsSync(marqueNext) ? readFileSync(marqueNext, 'utf8') : null };
  }

  it('URL avec mot de passe : psql voit l’URL de la base de recette SANS lui ; PGPASSWORD le porte décodé ; next est lancé', () => {
    const r = lancer(`postgresql://arno:${MDP_ENCODE}@127.0.0.1:5432/sansvisavis`);
    expect(r.code, r.sortie).toBe(0);
    expect(r.journal).toBe(`ARGS=postgresql://arno@127.0.0.1:5432/svav_recette -X -At -c select 1\nPGPASSWORD=${MDP_FICTIF}\nARGS=postgresql://arno@127.0.0.1:5432/svav_recette -X -At -c select current_database()\nPGPASSWORD=${MDP_FICTIF}\n`);
    expect(r.journal).not.toContain(MDP_ENCODE);
    expect(r.sortie).toContain('▶ RECETTE — base : svav_recette — aucun envoi réel.');
    expect(r.sortie).not.toContain(MDP_ENCODE);
    expect(r.sortie).not.toContain(MDP_FICTIF);
    expect(r.next).toBe('dev\n');
  });
  it('URL sans mot de passe (le Mac) : rien ne change, PGPASSWORD absent', () => {
    const r = lancer('postgresql://localhost:5432/sansvisavis');
    expect(r.code, r.sortie).toBe(0);
    expect(r.journal).toBe('ARGS=postgresql://localhost:5432/svav_recette -X -At -c select 1\nPGPASSWORD=<absent>\nARGS=postgresql://localhost:5432/svav_recette -X -At -c select current_database()\nPGPASSWORD=<absent>\n');
    expect(r.next).toBe('dev\n');
  });
  it('base introuvable : refus explicite, code 1, next n’est pas lancé', () => {
    const r = lancer(`postgresql://arno:${MDP_ENCODE}@127.0.0.1:5432/sansvisavis`, { echec: true });
    expect(r.code).toBe(1);
    expect(r.sortie).toContain('introuvable');
    expect(r.sortie).not.toContain(MDP_ENCODE);
    expect(r.next).toBeNull();
  });
  it('--base-mac : la base de la configuration, toujours sans mot de passe en argument', () => {
    const r = lancer(`postgresql://arno:${MDP_ENCODE}@127.0.0.1:5432/sansvisavis`, { args: ['--base-mac'] });
    expect(r.code, r.sortie).toBe(0);
    expect(r.journal.split('\n')[0]).toBe('ARGS=postgresql://arno@127.0.0.1:5432/sansvisavis -X -At -c select 1');
    expect(r.journal).not.toContain(MDP_ENCODE);
  });
});

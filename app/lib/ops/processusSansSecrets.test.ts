import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { jetons, MASQUE_SANCTIONNE, MOTIF_PGREP, MOTIF_PS, reponseHook, segments, verdictCommande } from '../../../scripts/garde-processus.mjs';

/**
 * 🔴 Arno (17/12/2026) — lot « jeton Drive affiché par pgrep -fl ». Le 17/12 à 5 h 34, un `pgrep -fl` lancé pour retrouver le serveur de
 * recette a affiché la valeur de GOOGLE_DRIVE_REFRESH_TOKEN : sur macOS, `pgrep -f` avec `-l` affiche l'environnement d'un processus Node qui
 * a changé son titre (`next-server`). Deux outils, éprouvés ici sans toucher au moindre vrai processus :
 *   - scripts/garde-processus.mts : le hook PreToolUse qui refuse à l'agent les listages sans masquage ;
 *   - scripts/processus-sans-secrets.sh : le listeur sûr, dont le masque est éprouvé sur des valeurs FICTIVES.
 */
const RACINE = process.cwd();
const GARDE = path.join(RACINE, 'scripts', 'garde-processus.mts');
const LISTEUR = path.join(RACINE, 'scripts', 'processus-sans-secrets.sh');

const refuse = (c: string) => expect(verdictCommande(c), c).toEqual({ refuse: true, motif: expect.any(String) });
const permis = (c: string) => expect(verdictCommande(c), c).toEqual({ refuse: false });

describe('garde-processus — pgrep', () => {
  it('refuse `pgrep -f` combiné à `-l`, sous toutes ses écritures et enveloppes', () => {
    for (const c of ['pgrep -fl next', 'pgrep -lf next', 'pgrep -f -l next', 'pgrep -l -f next', 'pgrep -ifl "next dev"', 'pgrep -fli next',
      'sudo pgrep -fl next', 'sudo -n -u ubuntu pgrep -fl next', 'env LC_ALL=C pgrep -fl next', '/usr/bin/pgrep -fl next',
      'cd /tmp && pgrep -fl next', 'echo "$(pgrep -fl next)"', 'pgrep -fl next | head -3', 'ls; pgrep -lf next', 'time pgrep -fl x', 'timeout 10 pgrep -fl x']) {
      refuse(c);
      expect(verdictCommande(c)).toMatchObject({ motif: MOTIF_PGREP });
    }
  });
  it('permet `pgrep -f <motif>` (pids), `pgrep -l <motif>` (nom), et les options à argument qui contiennent f ou l', () => {
    for (const c of ['pgrep -f next', 'pgrep -l next', 'pgrep next', 'pgrep -f "relever-gestion-continu"', 'pgrep -u fl -f next', 'pgrep -d l -f next',
      'pgrep -fx node', 'pgrep -lx node', 'pkill -f next', 'pgrep -f next -- -l']) permis(c);
  });
});

describe('garde-processus — ps', () => {
  it('refuse les formes qui affichent la ligne de commande ou l’environnement', () => {
    for (const c of ['ps aux', 'ps -aux', 'ps axu', 'ps -ef', 'ps -eF', 'ps', 'ps -p 123', 'ps -axo pid,command', 'ps -o args= -p 1', 'ps -E -o comm= -p 1',
      'ps -ax -O etime', 'ps -axl', 'ps -axj', 'ps -axv', 'ps -eo pid,cmd', 'ps aux | grep next', 'cd x && ps -ef | grep -v grep', 'sudo ps aux',
      '/bin/ps -ef', 'echo $(ps aux)', 'ps -o pid,comm,command -p 1', 'ps -axo pid,environ']) {
      refuse(c);
      expect(verdictCommande(c)).toMatchObject({ motif: MOTIF_PS });
    }
  });
  it('permet `ps -o` avec des colonnes sûres et `ps -c`', () => {
    for (const c of ['ps -o pid,comm -p 123', 'ps -axo pid=,ppid=,etime=,comm=', 'ps -o pid,ppid,etime,ucomm', 'ps -axc', 'ps -p 123 -o etime=', 'ps -o pid= -p 1 -o comm=',
      'ps -axo pid,%cpu,%mem,comm', 'ps -axo "pid,comm"', 'ps -axo pid,lstart,comm | grep next', 'ps -o pid=,state= -p 1 2>/dev/null']) permis(c);
  });
});

describe('garde-processus — le reste passe', () => {
  it('ne regarde que le programme de chaque segment : grep, echo, psql, lsof, pstree… ne sont pas des listages', () => {
    for (const c of ['grep -n "ps aux" AGENTS.md', 'echo pgrep -fl', 'git commit -m "fix: ps aux interdit"', 'psql -c "select 1"', 'lsof -nP -iTCP:3000',
      'pstree -p 1', 'npm test', 'cat scripts/processus-sans-secrets.sh', 'ls -la', '', '   ', 'A=1 B=2 node x.js']) permis(c);
  });
  it('permet toute commande qui passe par le masque sanctionné', () => {
    permis(`ps -axo pid,command | scripts/${MASQUE_SANCTIONNE}.sh --masquer`);
    permis(`bash scripts/${MASQUE_SANCTIONNE}.sh --args next`);
  });
  it('découpe et dépouille les segments comme attendu', () => {
    expect(segments('a | b && c; d || e & f\n$(g) `h` (i) {j}')).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']);
    expect(jetons('sudo -n -u ubuntu env FOO=1 nice -n 10 ps aux')).toEqual(['ps', 'aux']);
    expect(jetons('timeout 30 /usr/bin/pgrep -fl x')).toEqual(['/usr/bin/pgrep', '-fl', 'x']);
    expect(jetons('')).toEqual([]);
  });
});

describe('garde-processus — le contrat du hook (stdin JSON → sortie)', () => {
  const hook = (entree: string) => spawnSync(process.execPath, [GARDE], { input: entree, encoding: 'utf8', timeout: 20_000 });
  it('une commande refusée : le JSON de refus de Claude Code, code 0', () => {
    const r = hook(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'pgrep -fl next' } }));
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout) as { hookSpecificOutput: { hookEventName: string; permissionDecision: string; permissionDecisionReason: string } };
    expect(j.hookSpecificOutput.hookEventName).toBe('PreToolUse');
    expect(j.hookSpecificOutput.permissionDecision).toBe('deny');
    expect(j.hookSpecificOutput.permissionDecisionReason).toBe(MOTIF_PGREP);
    expect(reponseHook('pgrep -fl next')).toBe(r.stdout.trim());
  });
  it('une commande permise, ou une entrée illisible : rien sur la sortie, code 0 (le hook ne bloque jamais par accident)', () => {
    for (const entree of [JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'pgrep -f next' } }), 'pas du json', '', JSON.stringify({ tool_input: {} })]) {
      const r = hook(entree);
      expect(r.status, entree).toBe(0);
      expect(r.stdout, entree).toBe('');
    }
    expect(reponseHook('ps -o pid,comm')).toBeNull();
  });
});

describe('processus-sans-secrets.sh — le masque (valeurs FICTIVES)', () => {
  const masquer = (texte: string) => spawnSync('bash', [LISTEUR, '--masquer'], { input: texte, encoding: 'utf8', timeout: 20_000 });
  it('masque variables, identifiants d’URL, jetons Google, options secrètes, en-têtes et longues chaînes ; garde le reste', () => {
    const faux = {
      jeton: '1//0fictifABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
      acces: 'ya29.fictifABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnop',
      mdp: 'motdepassefictif',
      opaque: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v2W3x4',
    };
    const ligne = `29973 97546 08:26:50 next-server (v16.4.6) GOOGLE_DRIVE_REFRESH_TOKEN=${faux.jeton} psql postgresql://arno:${faux.mdp}@localhost:5432/svav_recette`
      + ` --token ${faux.acces} --mot-de-passe=${faux.mdp} Authorization: Bearer ${faux.acces} ${faux.opaque} node_modules/.bin/next dev -p 3000\n`;
    const r = masquer(ligne);
    expect(r.status).toBe(0);
    for (const v of Object.values(faux)) expect(r.stdout).not.toContain(v);
    expect(r.stdout).toContain('GOOGLE_DRIVE_REFRESH_TOKEN=***');
    expect(r.stdout).toContain('postgresql://***@localhost:5432/svav_recette');
    expect(r.stdout).toContain('--token ***');
    expect(r.stdout).toContain('--mot-de-passe=***');
    expect(r.stdout).toContain('Authorization: Bearer ***');
    expect(r.stdout).toContain('29973 97546 08:26:50 next-server (v16.4.6)');
    expect(r.stdout).toContain('node_modules/.bin/next dev -p 3000');
  });
  it('n’altère pas une ligne sans secret', () => {
    const r = masquer('12 1 01:00 /usr/local/bin/node\n');
    expect(r.stdout).toBe('12 1 01:00 /usr/local/bin/node\n');
  });
  it('n’emploie jamais pgrep -fl ni ps -E, et ne lit l’environnement d’aucun processus', () => {
    const code = spawnSync('cat', [LISTEUR], { encoding: 'utf8' }).stdout;
    const commandes = code.split('\n').filter((l) => !/^\s*#/.test(l));
    expect(commandes.some((l) => /pgrep/.test(l))).toBe(false);
    expect(commandes.some((l) => /\bps\b[^|]*-[A-Za-z]*E/.test(l))).toBe(false);
    expect(code).toContain("ps -axo \"$colonnes\"");
  });
});

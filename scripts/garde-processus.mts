#!/usr/bin/env node
/**
 * ══ Garde « processus » — hook PreToolUse (Bash) de Claude Code (Arno, 17/12/2026) ═══════════════════════════════════════════════════════
 *
 * Refuse à l'agent tout listage de processus qui afficherait les ARGUMENTS ou L'ENVIRONNEMENT des processus sans masquage :
 *   - `pgrep -f` combiné à `-l` (`pgrep -fl`, `-lf`, `-f -l`…) : sur macOS, après le titre d'un processus Node qui a changé son `process.title`
 *     (`next-server`, `npm`), il affiche les premières variables de l'ENVIRONNEMENT comme des arguments — le 17/12/2026 à 5 h 34, la valeur de
 *     GOOGLE_DRIVE_REFRESH_TOKEN ;
 *   - `ps` sans colonnes choisies (`ps`, `ps aux`, `ps -ef`, `ps -p N`, `ps -l`…), `ps -o command`/`args`, `ps -O …`, `ps -E` : la ligne de
 *     commande de tous les processus, où un secret passé en argument se lit.
 * Reste permis : `pgrep -f <motif>` (pids seuls), `pgrep -l <motif>` (nom seul), `ps -o` avec des colonnes sûres (pid, ppid, etime, comm…),
 * `ps -c`, et toute commande qui passe par `scripts/processus-sans-secrets.sh` (le masque sanctionné).
 *
 * Entrée : le JSON du hook sur stdin ({ tool_input: { command } }). Sortie : rien si la commande est permise ; sinon le JSON de refus de
 * Claude Code. Aucune dépendance : `node scripts/garde-processus.mts` (Node ≥ 22.18 exécute ce TypeScript tel quel). Épreuves :
 * app/lib/ops/processusSansSecrets.test.ts.
 */
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type Verdict = { refuse: false } | { refuse: true; motif: string };

/** Le masque sanctionné : une commande qui passe par lui est permise telle quelle. */
export const MASQUE_SANCTIONNE = 'processus-sans-secrets';

/** Colonnes de `ps -o` qui n'affichent ni argument ni environnement. */
const COLONNES_SURES = new Set([
  'pid', 'ppid', 'pgid', 'sess', 'uid', 'ruid', 'svuid', 'user', 'ruser', 'gid', 'rgid', 'group', 'rgroup',
  'etime', 'etimes', 'lstart', 'start', 'started', 'time', 'cputime', 'utime', 'stime', 'pcpu', '%cpu', 'pmem', '%mem',
  'rss', 'vsz', 'vsize', 'stat', 'state', 'tty', 'tt', 'comm', 'ucomm', 'nice', 'ni', 'pri', 'wchan', 'flags', 'f', 'cpu',
  'nlwp', 'thcount', 'wq', 'wqb', 'wqr', 'wql', 'majflt', 'minflt', 'msgrcv', 'msgsnd', 'nsigs', 'nswap', 'inblk', 'oublk',
  'paddr', 'pagein', 'prsna', 'rgroup', 'sl', 'tdev', 'tpgid', 'tsess', 'tsiz', 'xstat', 'acflag', 'ktrace', 'lim', 'logname',
  'jobc', 'mwchan', 'nivcsw', 'nvcsw', 'p_ru', 're', 'rsz', 'sigmask', 'sigignore', 'sigcatch', 'sig', 'sigcaught',
]);

const PREFIXES_IGNORES = new Set(['sudo', 'doas', 'env', 'command', 'exec', 'time', 'nice', 'nohup', 'caffeinate', 'xargs', 'watch', 'timeout', 'ionice', 'runuser', 'builtin']);
/** Enveloppes dont le premier argument sans tiret est un paramètre (durée, utilisateur…), pas la commande. */
const PREFIXES_A_ARGUMENT = new Set(['watch', 'timeout', 'runuser']);

export const MOTIF_PGREP = 'Listage de processus refusé : `pgrep -f` avec `-l` affiche l’environnement des processus Node (jeton Drive exposé le 17/12/2026). Utiliser scripts/processus-sans-secrets.sh, ou `pgrep -f <motif>` seul (pids).';
export const MOTIF_PS = 'Listage de processus refusé : cette forme de `ps` affiche la ligne de commande (ou l’environnement) de tous les processus, où un secret peut passer. Utiliser scripts/processus-sans-secrets.sh [--args|--port N] [motif], ou `ps -o pid,ppid,etime,comm`.';

const nettoyer = (tok: string): string => tok.replace(/^["']+|["']+$/g, '');
const nomDeBase = (tok: string): string => { const t = nettoyer(tok); return t.slice(t.lastIndexOf('/') + 1); };

/** Les segments de commande : un par tube, par `;`, `&&`, `||`, `&`, saut de ligne, sous-shell `$( )`, accolades ou apostrophes inverses. */
export function segments(commande: string): string[] {
  return commande.split(/\|\||&&|[|;&\n`(){}]|\$\(/).map((s) => s.trim()).filter((s) => s !== '');
}

/** Les jetons d'un segment, débarrassés des enveloppes (sudo, env, VAR=val, time, nice…) : le premier est le programme. */
export function jetons(segment: string): string[] {
  const toks = segment.split(/\s+/).filter((t) => t !== '');
  let i = 0;
  while (i < toks.length) {
    const t = nettoyer(toks[i]);
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(t)) { i += 1; continue; }            // VAR=valeur
    const base = nomDeBase(t);
    if (PREFIXES_IGNORES.has(base)) {
      i += 1;
      while (i < toks.length && toks[i].startsWith('-')) {                   // options de l'enveloppe (sudo -n, nice -n 10, sudo -u ubuntu…)
        const opt = toks[i]; i += 1;
        if ((base === 'sudo' || base === 'doas') && /^-[ugCDhpRtT]$/.test(opt)) i += 1; // option qui prend un argument
        else if (base === 'nice' && opt === '-n') i += 1;
        else if (base === 'timeout' && /^-[sk]$/.test(opt)) i += 1;
        else if (base === 'watch' && /^-[nd]$/.test(opt)) i += 1;
        else if (base === 'runuser' && /^-[ug]$/.test(opt)) i += 1;
      }
      if (PREFIXES_A_ARGUMENT.has(base) && i < toks.length) i += 1;         // la durée de timeout, l'utilisateur de runuser…
      continue;
    }
    break;
  }
  return toks.slice(i);
}

/** `pgrep` : refusé si ses options courtes portent à la fois `f` (ligne de commande) et `l` (affichage). */
function verdictPgrep(toks: string[]): Verdict {
  let lettres = '';
  for (const t of toks.slice(1)) {
    if (t === '--') break;
    if (/^-[A-Za-z]+$/.test(t)) lettres += t.slice(1);
  }
  return lettres.includes('f') && lettres.includes('l') ? { refuse: true, motif: MOTIF_PGREP } : { refuse: false };
}

/** `ps` : permis seulement avec `-c`, ou avec `-o` et des colonnes sûres ; refusé avec `-E`, `-O`, ou sans colonnes choisies. */
function verdictPs(toks: string[]): Verdict {
  let lettres = '';
  const formats: string[] = [];
  let grandO = false;
  const rest = toks.slice(1);
  for (let i = 0; i < rest.length; i += 1) {
    const t = nettoyer(rest[i]);
    if (t === '--') break;
    if (t.startsWith('--')) { formats.push(t.includes('=') ? t.slice(t.indexOf('=') + 1) : ''); continue; } // --format… (GNU) : traité comme un format inconnu
    const corps = t.startsWith('-') ? t.slice(1) : t;                      // `ps -axo …` et `ps axo …` se lisent pareil (BSD)
    if (corps === '' || /^[0-9]/.test(corps)) continue;                    // un pid nu (`ps 123`), ou `-`
    for (let j = 0; j < corps.length; j += 1) {
      const c = corps[j];
      if (c === 'o') { const reste = corps.slice(j + 1); formats.push(reste !== '' ? reste : nettoyer(rest[i + 1] ?? '')); if (reste === '') i += 1; break; }
      if (c === 'O') { grandO = true; break; }
      if ('ptuUgGMNW'.includes(c)) { if (corps.slice(j + 1) === '') i += 1; break; } // option à argument : le reste du jeton ou le suivant
      lettres += c;
    }
  }
  if (lettres.includes('E')) return { refuse: true, motif: MOTIF_PS };
  if (grandO) return { refuse: true, motif: MOTIF_PS };
  if (lettres.includes('c')) return { refuse: false };
  if (formats.length === 0) return { refuse: true, motif: MOTIF_PS };
  for (const f of formats) {
    for (const champ of f.split(',')) {
      const nom = champ.replace(/=.*$/, '').trim().toLowerCase();
      if (nom === '') continue;
      if (!COLONNES_SURES.has(nom)) return { refuse: true, motif: MOTIF_PS };
    }
  }
  return { refuse: false };
}

/** Le verdict d'une commande Bash entière. */
export function verdictCommande(commande: string): Verdict {
  if (commande.includes(MASQUE_SANCTIONNE)) return { refuse: false };
  for (const seg of segments(commande)) {
    const toks = jetons(seg);
    if (toks.length === 0) continue;
    const prog = nomDeBase(toks[0]);
    if (prog === 'pgrep') { const v = verdictPgrep(toks); if (v.refuse) return v; }
    if (prog === 'ps') { const v = verdictPs(toks); if (v.refuse) return v; }
  }
  return { refuse: false };
}

/** La réponse du hook pour une commande : `null` (permise) ou le JSON de refus attendu par Claude Code. */
export function reponseHook(commande: string): string | null {
  const v = verdictCommande(commande);
  if (!v.refuse) return null;
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: v.motif } });
}

function estLanceDirectement(): boolean {
  try { return realpathSync(process.argv[1] ?? '') === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (estLanceDirectement()) {
  let entree = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => { entree += d; });
  process.stdin.on('end', () => {
    let commande = '';
    try {
      const j = JSON.parse(entree) as { tool_input?: { command?: unknown } };
      commande = typeof j.tool_input?.command === 'string' ? j.tool_input.command : '';
    } catch { commande = ''; }                                              // entrée illisible : on laisse passer, sans rien dire
    const r = reponseHook(commande);
    if (r !== null) process.stdout.write(r + '\n');
  });
}

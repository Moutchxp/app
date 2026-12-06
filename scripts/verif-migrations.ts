/**
 * ══ 🔴🔴 VÉRIFICATION DES MIGRATIONS SUR UNE BASE VIDE JETABLE — contrôle de fin de lot (Arno, 06/12/2026) ═══════════════════════════════════════
 *
 * CE QUI LA JUSTIFIE : le 06/12/2026, la migration 553 a échoué EN PRODUCTION (annulée entière, aucune bascule) : un UPDATE y lisait une table que
 * la même migration ne créait que plus loin. En recette la table existait déjà (migration posée puis rejouée pendant le développement), et l'essai
 * à blanc n'applique aucune migration : rien ne pouvait le voir avant la production.
 *
 * CE QU'ELLE FAIT :
 *   1. crée une base JETABLE `svav_test_migrations_<horodatage>` (jamais un autre nom ; jamais la production ni la recette), et y pose le SOCLE DES
 *      IMPORTS (`db/socle-imports/avant-001.sql` : la structure, sans donnée, des tables que les outils d'import créent — BD TOPO, BAN, cadastre, LiDAR…) ;
 *   2. y applique TOUTES les migrations `db/migrations/NNN_*.sql`, dans l'ordre, chacune DANS LE MODE DE LA PRODUCTION (`analyserMigration` :
 *      enveloppée = `psql -1`, sinon telle quelle) — sauf les 5 NON rejouables sur une base vide (`db/socle-imports/ecartees.txt`, chacune avec sa
 *      raison) et celles de `--ecarter=212,262` (écartées à l'amorçage du registre de la production) ; après la migration NNN, l'amorce
 *      `db/socle-imports/apres-NNN.sql` si elle existe (la donnée minimale qu'un import posait : le référentiel public des communes après 049) ;
 *   3. rejoue une DEUXIÈME fois les dernières (`--rejouer=N`, défaut 3) : elles doivent être IDEMPOTENTES ;
 *   4. efface la base qu'elle a créée (et seulement elle), même en cas d'échec.
 *   `--jusqua=NNN` : s'arrête après NNN (puis rejoue les suivantes une à une : l'état réel d'une production en retard).
 * Sortie non nulle au premier échec, avec le fichier et l'erreur. Usage : `npm run verif:migrations [-- --ecarter=… --rejouer=N]`.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { analyserMigration, numeroMigration } from '../app/lib/ops/migrationsNouvelles';

// `--dossier=` : un autre dossier de migrations (ÉPREUVE seulement : prouver que le contrôle attrape un défaut connu, sans toucher db/migrations)
const DOSSIER = process.argv.find((a) => a.startsWith('--dossier='))?.slice('--dossier='.length) || join(__dirname, '..', 'db', 'migrations');
const SOCLE = join(__dirname, '..', 'db', 'socle-imports');
const arg = (nom: string): string | null => process.argv.find((a) => a.startsWith(`--${nom}=`))?.split('=')[1] ?? null;
// les migrations NON rejouables sur une base vide (garde explicite : données importées, lignes mesurées, base nommée), avec leur raison :
// db/socle-imports/ecartees.txt ; `--ecarter=` en ajoute (ex. 212,262 : écartées à l'amorçage du registre de la production)
const ECARTEES_FICHIER = readFileSync(join(__dirname, '..', 'db', 'socle-imports', 'ecartees.txt'), 'utf8').split('\n')
  .map((l) => /^(\d+)\s/.exec(l)?.[1]).filter((x): x is string => x !== undefined).map(Number);
const ecartees = new Set([...ECARTEES_FICHIER, ...(arg('ecarter') ?? '').split(',').map((x) => Number(x)).filter((n) => Number.isSafeInteger(n) && n > 0)]);
const rejouer = Math.max(0, Number(arg('rejouer') ?? 3) || 0);
const jusqua = arg('jusqua') === null ? null : Number(arg('jusqua'));

const BASE = `svav_test_migrations_${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}_${process.pid}`;
if (!/^svav_test_migrations_\d+_\d+$/.test(BASE)) throw new Error(`nom de base refusé : ${BASE}`);
// La connexion locale par défaut (socket, utilisateur courant) : DATABASE_URL n'est JAMAIS lue ici, pour ne jamais viser une vraie base.
const env = { ...process.env };
for (const k of ['DATABASE_URL', 'PGDATABASE', 'PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD']) delete env[k];

const fichiers = readdirSync(DOSSIER).filter((f) => /^\d+_.+\.sql$/.test(f))
  .map((f) => ({ fichier: f, numero: numeroMigration(f)! }))
  .sort((a, b) => a.numero - b.numero || a.fichier.localeCompare(b.fichier));

/** Le socle des imports (`db/socle-imports/<moment>.sql`), s'il existe : structure des tables d'import (`avant-001`), ou la ligne minimale qu'un
 *  import posait entre deux migrations (`apres-NNN`, appliqué juste après la migration NNN, à la 1re passe seulement). */
function amorcer(moment: string): void {
  const f = join(SOCLE, `${moment}.sql`);
  if (!existsSync(f)) return;
  const r = spawnSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-1', '-d', BASE, '-f', f], { env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`socle ${moment}.sql en ÉCHEC\n${r.stderr}`);
}

function appliquer(fichier: string, passe: string): void {
  const contenu = readFileSync(join(DOSSIER, fichier), 'utf8');
  const { mode } = analyserMigration({ fichier, contenu });
  const r = spawnSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', ...(mode === 'enveloppee' ? ['-1'] : []), '-d', BASE, '-f', join(DOSSIER, fichier)],
    { env, encoding: 'utf8', cwd: join(__dirname, '..'), maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) {
    const erreurs = `${r.stderr}`.split('\n').filter((l) => /ERROR|FATAL|LINE \d|^\s+\^/.test(l)).slice(0, 8).join('\n');
    throw new Error(`${passe} : ${fichier} (mode ${mode}) en ÉCHEC\n${erreurs || r.stderr}`);
  }
}

let creee = false;
const debut = Date.now();
let code = 0;
try {
  execFileSync('createdb', [BASE], { env, stdio: 'pipe' });
  creee = true;
  // le socle des imports (structure seule des tables créées par les outils d'import, jamais par une migration) : cf. db/socle-imports.sql
  amorcer('avant-001');
  const premiere = fichiers.filter((f) => !ecartees.has(f.numero) && (jusqua === null || f.numero <= jusqua));
  for (const f of premiere) { appliquer(f.fichier, '1re passe'); amorcer(`apres-${String(f.numero).padStart(3, '0')}`); }
  console.log(`✅ ${premiere.length} migrations appliquées sur une base vide (${BASE})${ecartees.size ? `, écartées : ${[...ecartees].join(', ')}` : ''}${jusqua !== null ? `, jusqu'à ${jusqua}` : ''}`);
  if (jusqua !== null) {
    const suite = fichiers.filter((f) => !ecartees.has(f.numero) && f.numero > jusqua);
    for (const f of suite) { appliquer(f.fichier, `après ${jusqua}`); amorcer(`apres-${String(f.numero).padStart(3, '0')}`); console.log(`✅ ${f.fichier} appliquée sur une base arrêtée à ${jusqua}`); }
  }
  const dernieres = rejouer === 0 ? [] : fichiers.filter((f) => !ecartees.has(f.numero)).slice(-rejouer);
  for (const f of dernieres) appliquer(f.fichier, '2e passe (idempotence)');
  if (dernieres.length > 0) console.log(`✅ rejouées une 2e fois sans erreur (idempotentes) : ${dernieres.map((f) => f.fichier).join(', ')}`);
} catch (e) {
  console.error(`⛔ ${(e as Error).message}`);
  code = 1;
} finally {
  if (creee) {
    try { execFileSync('dropdb', ['--if-exists', BASE], { env, stdio: 'pipe' }); } catch (e) { console.error(`⚠ base jetable non effacée : ${BASE} (${(e as Error).message.split('\n')[0]})`); code = code || 1; }
  }
  console.log(`${code === 0 ? '✅' : '⛔'} vérification des migrations : ${code === 0 ? 'OK' : 'ÉCHEC'} en ${Math.round((Date.now() - debut) / 1000)} s`);
}
process.exit(code);

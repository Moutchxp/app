import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * 🔴 GARDE — AUCUN SECRET EN ARGUMENT DE LIGNE DE COMMANDE (Arno, 17/12/2026, lot « jeton Drive affiché par pgrep -fl »).
 *
 * Un argument de ligne de commande se lit dans la liste des processus (`ps`), par tout utilisateur de la machine, pendant toute la vie du
 * processus ; un secret s'y lit donc aussi. Les secrets se lisent dans l'environnement ou un fichier `.env`. Ce garde relit, dans les fichiers
 * SUIVIS par git où une commande s'exécute (scripts du dépôt, déploiement, services, scripts npm, scripts d'outillage), les formes connues
 * qui mettent un secret en argument :
 *   - une URL de base (qui peut porter un mot de passe) donnée à psql / pg_dump… → `. scripts/psql-sans-secret.sh` + `psql_sans_secret` ;
 *   - une option `--password`, `--token`, `--mot-de-passe`… ;
 *   - `env` / `cross-env` avec une variable secrète ; `curl -u` ou un en-tête d'autorisation ; `sshpass` ; un secret local développé
 *     dans une commande ssh/scp.
 * Les textes d'AIDE imprimés (console.error « psql … "$DATABASE_URL" -f … ») ne sont pas des commandes exécutées : ignorés.
 *
 * EXCEPTIONS (nommées, comptées exactement — une exception périmée fait échouer le garde pour être retirée) :
 *   - deploy/maj/serveur.sh : `psql "$DATABASE_URL"` ×3 (le script de mise en production, exécuté sur le serveur) — correction à décider par
 *     Arno, parce qu'elle doit être éprouvée par un essai sur le serveur avant d'être adoptée.
 */
const RACINE = process.cwd();

const CIBLES: ReadonlyArray<RegExp> = [
  /^scripts\/[^/]+\.(sh|ts|mts|mjs)$/, /^deploy\/.*\.(sh|in|service|timer)$/, /^db\/import\/.*\.sh$/, /^app\/scripts\/[^/]+\.ts$/,
  /^\.claude\/skills\/.*\.(mjs|sh|ts)$/, /^package\.json$/,
];
const HORS: ReadonlyArray<RegExp> = [/\.test\.tsx?$/, /\.itest\.ts$/];
const COMMENTAIRE = /^\s*(#|\/\/|\*|\/\*)/;
const TEXTE_AFFICHE = /console\.(error|log|warn|info)\(/;

type Motif = { nom: string; re: RegExp; ignorerSi?: RegExp };
const MOTIFS: ReadonlyArray<Motif> = [
  { nom: 'URL de base (mot de passe possible) en argument de psql, pg_dump, pg_restore, createdb, dropdb',
    re: /\b(psql|pg_dump|pg_restore|pg_dumpall|createdb|dropdb|vacuumdb)\b[^|&;#\n]*("?\$\{?DATABASE_URL|postgres(ql)?:\/\/[^\s"'`]*@)/, ignorerSi: TEXTE_AFFICHE },
  { nom: 'secret en option de ligne de commande (--password, --token, --mot-de-passe…)',
    re: /--(password|passwd|mot-de-passe|token|jeton|secret|api-key|apikey|access-key|private-key|client-secret)(=|\s|$)/i, ignorerSi: TEXTE_AFFICHE },
  { nom: 'env / cross-env avec une variable secrète en argument',
    re: /\b(env|cross-env)\s+[^|&;\n]*\b[A-Z_]*(PASS|PASSWORD|SECRET|TOKEN|JETON|CLE|KEY|DATABASE_URL)[A-Z_]*=/ },
  { nom: 'identifiant HTTP en argument de curl (-u / Authorization)', re: /\bcurl\b[^|&;\n]*(\s(-u|--user)\s|Authorization:)/, ignorerSi: TEXTE_AFFICHE },
  { nom: 'sshpass', re: /\bsshpass\b/ },
  { nom: 'secret local développé dans une commande ssh/scp', re: /\b(ssh|scp)\b[^|;\n]*\b[A-Z_]*(PASS|PASSWORD|SECRET|TOKEN|JETON|KEY)[A-Z_]*=\$/ },
];

type Exception = { fichier: string; motif: string; nombre: number; raison: string };
const EXCEPTIONS: ReadonlyArray<Exception> = [
  { fichier: 'deploy/maj/serveur.sh', motif: MOTIFS[0].nom, nombre: 3,
    raison: 'script de mise en production exécuté sur le serveur : à corriger avec l’accord d’Arno, après un essai sur le serveur' },
];

type Trouvaille = { fichier: string; ligne: number; motif: string };

function fichiersSuivis(): string[] {
  return execSync('git ls-files -z', { cwd: RACINE, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter((f) => f !== '');
}

/** Les lignes à relire d'un fichier : pour package.json, les scripts npm ; sinon le fichier entier. */
function lignes(fichier: string): string[] {
  const contenu = readFileSync(path.join(RACINE, fichier), 'utf8');
  if (fichier === 'package.json') {
    const scripts = (JSON.parse(contenu) as { scripts?: Record<string, string> }).scripts ?? {};
    return Object.entries(scripts).map(([nom, cmd]) => `${nom}: ${cmd}`);
  }
  return contenu.split('\n');
}

function relire(): Trouvaille[] {
  const trouvailles: Trouvaille[] = [];
  for (const fichier of fichiersSuivis()) {
    if (!CIBLES.some((c) => c.test(fichier)) || HORS.some((h) => h.test(fichier))) continue;
    lignes(fichier).forEach((l, i) => {
      if (COMMENTAIRE.test(l)) return;
      for (const m of MOTIFS) {
        if (m.ignorerSi?.test(l)) continue;
        if (m.re.test(l)) trouvailles.push({ fichier, ligne: i + 1, motif: m.nom });
      }
    });
  }
  return trouvailles;
}

describe('🔴 garde — aucun secret en argument de ligne de commande', () => {
  const trouvailles = relire();
  it('relit bien des fichiers (sanité : le garde ne passe pas à vide)', () => {
    const suivis = fichiersSuivis();
    expect(suivis.filter((f) => CIBLES.some((c) => c.test(f))).length).toBeGreaterThan(100);
    expect(suivis).toContain('scripts/recette.sh');
    expect(suivis).toContain('deploy/maj/serveur.sh');
  });
  it('aucune forme connue hors des exceptions nommées', () => {
    const horsExceptions = trouvailles.filter((t) => !EXCEPTIONS.some((e) => e.fichier === t.fichier && e.motif === t.motif));
    expect(horsExceptions.map((t) => `${t.fichier}:${t.ligne} — ${t.motif}`)).toEqual([]);
  });
  it('chaque exception est encore exactement ce qu’elle dit (une exception périmée se retire)', () => {
    for (const e of EXCEPTIONS) {
      const n = trouvailles.filter((t) => t.fichier === e.fichier && t.motif === e.motif).length;
      expect(n, `${e.fichier} — ${e.motif} (${e.raison})`).toBe(e.nombre);
    }
  });
  it('les motifs reconnaissent bien les formes visées (épreuve des motifs eux-mêmes)', () => {
    const attrape = (texte: string) => MOTIFS.filter((m) => !m.ignorerSi?.test(texte) && m.re.test(texte)).map((m) => m.nom);
    expect(attrape('psql "$DATABASE_URL" -X -At -c \'select 1\'')).toEqual([MOTIFS[0].nom]);
    expect(attrape('pg_dump postgresql://svav:motdepasse@127.0.0.1/sansvisavis -Fc')).toEqual([MOTIFS[0].nom]);
    expect(attrape('node x.js --token "$TOKEN"')).toEqual([MOTIFS[1].nom]);
    expect(attrape('env GOOGLE_DRIVE_REFRESH_TOKEN=$T node x.js')).toEqual([MOTIFS[2].nom]);
    expect(attrape('curl -s -u "$USER:$PASS" https://x')).toEqual([MOTIFS[3].nom]);
    expect(attrape('curl -H "Authorization: Bearer $T" https://x')).toEqual([MOTIFS[3].nom]);
    expect(attrape('sshpass -p x ssh h')).toEqual([MOTIFS[4].nom]);
    expect(attrape('ssh svav-prod "SMTP_PASS=$SMTP_PASS bash -s"')).toEqual([MOTIFS[5].nom]);
    // les formes sûres ne sont pas attrapées
    expect(attrape('psql_sans_secret "$DATABASE_URL" -X -At -c \'select 1\'')).toEqual([]);
    expect(attrape('psql postgresql://localhost:5432/sansvisavis -c "select 1"')).toEqual([]);
    expect(attrape('console.error(\'   psql -v ON_ERROR_STOP=1 "$DATABASE_URL" -f db/migrations/x.sql\')')).toEqual([]);
    expect(attrape('env NO_COLOR=1 node_modules/.bin/vitest run')).toEqual([]);
    expect(attrape('curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/')).toEqual([]);
    expect(attrape('ssh svav-prod "V=$V && sudo ln -sfn $V current"')).toEqual([]);
  });
});

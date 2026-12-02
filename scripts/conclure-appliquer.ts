/**
 * conclure-appliquer.ts — LECTURE SEULE : la conclusion de l'étape D (« appliquer ») d'une mise en production, lue dans son journal (et, si le serveur
 * répond « DÉJÀ EN SERVICE — rien à faire », dans la lecture seule du registre de la production). Appelé par `.captures/maj/4-appliquer.sh`. N'écrit rien.
 *
 *   npx tsx scripts/conclure-appliquer.ts --journal <appliquer-….txt> --attendu <commit court> --migrations "539_….sql 540_….sql" [--registre <lecture-prod-….txt>]
 *
 * La règle : `app/lib/ops/conclusionAppliquer.ts` (Arno, 02/12/2026). Imprime ses lignes, puis la dernière : « ÉTAPE D RÉUSSIE », « DÉJÀ EN SERVICE — rien à
 * faire, mise à jour déjà faite », ou « ÉCHEC » ; code 0, 0, 1.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { conclusionAppliquer } from '../app/lib/ops/conclusionAppliquer';

const arg = (nom: string): string | null => { const i = process.argv.indexOf(`--${nom}`); return i > 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null; };
const journal = arg('journal'); const attendu = arg('attendu'); const liste = (arg('migrations') ?? '').split(/\s+/).filter((x) => x !== '');
const registre = arg('registre');
if (journal === null || attendu === null || !existsSync(journal)) { console.log('ÉCHEC — usage : --journal <fichier> --attendu <commit> --migrations "…" [--registre <fichier>]'); process.exit(1); }
const migrations = liste.map((fichier) => {
  const p = path.join(process.cwd(), 'db/migrations', fichier);
  return { fichier, sha256: existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : 'absente-du-depot' };
});
const c = conclusionAppliquer({ journal: readFileSync(journal, 'utf8'), attendu, migrations, registre: registre !== null && existsSync(registre) ? readFileSync(registre, 'utf8') : null });
for (const l of c.lignes) console.log(l);
if (c.etat === 'reussie') console.log('ÉTAPE D RÉUSSIE');
if (c.etat === 'echec') console.log('ÉCHEC');
process.exit(c.etat === 'echec' ? 1 : 0);

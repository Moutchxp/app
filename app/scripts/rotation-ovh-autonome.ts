/**
 * ══ 🔴🔴 LA ROTATION OVH, AUTONOME (Arno, 01/12/2026, 23h48 : « une installation de la rotation SEULE ») ════════════════════════════════════════════════════
 * Le MÊME code que `rotation-ovh.ts` (même règle `rotationOvh.ts`, mêmes garde-fous, mêmes modes --essai | --appliquer --empreinte=… | --nuit), construit en UN
 * fichier sans dépendance (`deploy/sauvegarde/rotation-ovh-autonome.mjs`, modules intégrés de Node seulement) pour vivre HORS de l'application
 * (/home/ubuntu/sansvisavis/outils/rotation-ovh/), en attendant la mise en production complète — sans toucher à l'application, à la base ni à current.
 * Reconstruire après toute modification de la règle (une épreuve refuse un fichier construit périmé) :
 *   node_modules/.bin/esbuild app/scripts/rotation-ovh-autonome.ts --bundle --platform=node --format=esm --target=node18 --outfile=deploy/sauvegarde/rotation-ovh-autonome.mjs --banner:js="// SOURCES <empreinte>"
 * (la commande exacte, empreinte comprise : `app/lib/ops/rotationOvhAutonome.test.ts`).
 */
import { depsReelles, executerRotation, lireMode } from './rotation-ovh';

const m = lireMode(process.argv.slice(2));
if ('refus' in m) { console.error(`[ops:rotation-ovh] ❌ ${m.refus}`); process.exitCode = 2; }
else {
  try { process.exitCode = executerRotation(m, depsReelles()).code; } catch (e) { console.error('[ops:rotation-ovh] ❌', e); process.exitCode = 1; }
}

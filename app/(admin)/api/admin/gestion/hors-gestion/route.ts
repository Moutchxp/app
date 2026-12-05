/**
 * 🔴 (05/12/2026) Next n'admet dans un fichier de route que ses points d'entrée et sa configuration (contrôle de types de `next build --webpack`) : la
 * logique de la route et ses aides exportées (testées à part) vivent dans `route-logique.ts`, inchangées.
 */
export { GET, POST, DELETE } from './route-logique';
export const runtime = 'nodejs';

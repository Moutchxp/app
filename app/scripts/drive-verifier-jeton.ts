/**
 * Vérifie que le jeton Drive du module Permis fonctionne encore (GOOGLE_DRIVE_REFRESH_TOKEN du .env) — à lancer après une rotation, en recette
 * (`npm run drive:verifier`) comme en production (depuis le dossier de la version en service). N'affiche JAMAIS une valeur : « OK » ou « KO »,
 * le motif, et l'empreinte sha256/8 du jeton vérifié (la même que `scripts/empreinte-variable.sh GOOGLE_DRIVE_REFRESH_TOKEN`). Lecture seule :
 * un échange de jeton et UNE lecture de métadonnées (un fichier demandé, aucun nom affiché). Code de sortie 0 si OK, 1 sinon. Arno, 17/12/2026.
 */
import '../lib/chargerEnv';
import { lireConfigDrive } from '../lib/permis/drive';
import { texteVerdict, verifierJetonDrive } from '../lib/permis/driveVerifierJeton';

async function main(): Promise<void> {
  const verdict = await verifierJetonDrive(lireConfigDrive(), { fetch });
  console.log(`[drive:verifier] ${texteVerdict(verdict)}`);
  process.exitCode = verdict.ok ? 0 : 1;
}

void main();

/**
 * N6-B — CLI D'AUTORISATION Google Drive (lecture seule). Obtient un refresh_token et l'ENREGISTRE SANS JAMAIS L'AFFICHER
 * (décision d'Arno du 17/12/2026, après le jeton affiché par `pgrep -fl`) : la seule ligne GOOGLE_DRIVE_REFRESH_TOKEN du `.env` de la
 * recette est remplacée (sauvegarde horodatée du `.env` avant, droits 600), et un fichier d'une ligne à droits 600 est déposé dans
 * `.captures/drive-jeton/` (ignoré par git) pour le script de remplacement en production, qui le lit puis l'efface. À l'écran :
 * « jeton enregistré, empreinte xxxxxxxx » et les chemins écrits. Lancer, dans le Terminal de macOS : npm run drive:autoriser
 *
 * ⚠️ La redirection `urn:ietf:wg:oauth:2.0:oob` est SUPPRIMÉE par Google depuis 2022 → on utilise une redirection LOOPBACK :
 * un mini-serveur HTTP local sur http://127.0.0.1:<port libre> capte le paramètre `code`. Pour un client « application de
 * bureau », le loopback est accepté SANS déclaration préalable de l'URI ; si Google le refuse, le script affiche l'URI exacte
 * à déclarer côté Google au lieu de contourner. Paramètres d'autorisation : access_type=offline + prompt=consent (sinon Google
 * ne renvoie pas de refresh_token à la 2ᵉ autorisation).
 */
import '../lib/chargerEnv';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ENDPOINT_TOKEN, SCOPE_DRIVE_READONLY } from '../lib/permis/drive';
import { enregistrerJetonDrive, texteEnregistrement } from '../lib/permis/driveEnregistrerJeton';

/** La racine du dépôt (ce fichier est dans <racine>/app/scripts) : le `.env` que charge `chargerEnv`, et `.captures/drive-jeton/`. */
const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CHEMIN_ENV = path.join(RACINE, '.env');
const DOSSIER_DEPOT = path.join(RACINE, '.captures', 'drive-jeton');

function main(): void {
  const clientId = (process.env.GOOGLE_DRIVE_CLIENT_ID ?? '').trim();
  const clientSecret = (process.env.GOOGLE_DRIVE_CLIENT_SECRET ?? '').trim();
  if (clientId === '' || clientSecret === '') {
    console.error('[drive:autoriser] GOOGLE_DRIVE_CLIENT_ID et GOOGLE_DRIVE_CLIENT_SECRET doivent être dans .env (les deux sont déjà censés y être).');
    process.exitCode = 2;
    return;
  }
  const state = randomUUID();
  console.log(`[drive:autoriser] Le jeton obtenu sera écrit dans ${CHEMIN_ENV} (sauvegarde d'avant et fichier pour la production dans ${DOSSIER_DEPOT}) — il ne sera pas affiché.`);

  const serveur = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (!url.searchParams.has('code') && !url.searchParams.has('error')) { res.statusCode = 204; res.end(); return; } // favicon, etc.
    const erreur = url.searchParams.get('error');
    const code = url.searchParams.get('code');
    const etatRecu = url.searchParams.get('state');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<p>Autorisation reçue. Vous pouvez fermer cet onglet et revenir au terminal.</p>');

    void (async () => {
      try {
        if (erreur) throw new Error(`Google a refusé : ${erreur}`);
        if (etatRecu !== state) throw new Error('state invalide (anti-CSRF) — relance le script.');
        if (!code) throw new Error('aucun paramètre « code » reçu.');
        const redirectUri = `http://127.0.0.1:${port}`;
        const body = new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' });
        const rep = await fetch(ENDPOINT_TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
        const j = (await rep.json()) as { refresh_token?: string; access_token?: string; error?: string; error_description?: string };
        if (!rep.ok || j.error) throw new Error(`échange du code refusé : ${j.error ?? rep.status} ${j.error_description ?? ''}`.trim());
        if (!j.refresh_token) throw new Error('réponse sans refresh_token (ré-autorise avec un compte neuf, ou révoque l’accès de l’app puis recommence — access_type=offline + prompt=consent sont pourtant demandés).');
        // La valeur n'est JAMAIS imprimée : elle va dans le .env de la recette et dans le fichier pour la production (droits 600).
        const enregistrement = enregistrerJetonDrive({ cheminEnv: CHEMIN_ENV, dossierDepot: DOSSIER_DEPOT, valeur: j.refresh_token });
        console.log('\n[drive:autoriser] ✅ ' + texteEnregistrement(enregistrement) + '\n');
        console.log('[drive:autoriser] Suite : relance la recette (npm run recette), puis npm run drive:verifier doit afficher cette même empreinte.');
      } catch (e) {
        console.error('\n[drive:autoriser] ÉCHEC :', e instanceof Error ? e.message : String(e));
        process.exitCode = 1;
      } finally {
        serveur.close();
      }
    })();
  });

  let port = 0;
  serveur.listen(0, '127.0.0.1', () => {
    const adr = serveur.address();
    port = typeof adr === 'object' && adr !== null ? adr.port : 0;
    const redirectUri = `http://127.0.0.1:${port}`;
    const consent = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    consent.searchParams.set('client_id', clientId);
    consent.searchParams.set('redirect_uri', redirectUri);
    consent.searchParams.set('response_type', 'code');
    consent.searchParams.set('scope', SCOPE_DRIVE_READONLY);
    consent.searchParams.set('access_type', 'offline');
    consent.searchParams.set('prompt', 'consent');
    consent.searchParams.set('state', state);
    console.log('[drive:autoriser] 1) Ouvre CETTE URL dans ton navigateur (connecté au compte de la boîte pro) :\n');
    console.log('   ' + consent.toString() + '\n');
    console.log('[drive:autoriser] 2) Accepte la portée « Voir tes fichiers Google Drive » (lecture seule).');
    console.log(`[drive:autoriser]    En attente de la redirection sur ${redirectUri} …`);
    console.log(`[drive:autoriser]    Si Google refuse le loopback : déclare EXACTEMENT cette URI de redirection côté Google Cloud\n[drive:autoriser]    (Identifiants → ton client OAuth « application de bureau ») : ${redirectUri}`);
  });
}

main();

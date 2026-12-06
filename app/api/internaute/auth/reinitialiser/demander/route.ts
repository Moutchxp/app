import 'server-only';
import { after } from 'next/server';
import { resoudreCredentialParEmail } from '../../../../../lib/internaute/authCredential';
import { cleThrottleReset, verifierThrottleReset, noterDemandeReset } from '../../../../../lib/internaute/resetThrottle';
import { creerJetonReset } from '../../../../../lib/internaute/resetMotDePasse';
import { lireConfigEmail, obtenirTransporteur, envoyerReinitialisation } from '../../../../../lib/email';
import { MESSAGE_REINITIALISATION } from './presentation';
import { refusDeRythme } from '../../../../../lib/cadence/memoire';

// Runtime Node explicite (driver pg + transport SMTP). Route PUBLIQUE : hors matcher admin (`/admin`, `/api/admin/*`).
export const runtime = 'nodejs';

/** Base absolue du site (serveur only), pour le lien de reset. `null` si absente/mal formée. Même règle que le publisher certificat. */
function siteUrl(): string | null {
  const u = (process.env.SITE_URL ?? '').trim();
  return /^https?:\/\/.+/.test(u) ? u.replace(/\/+$/, '') : null;
}

/**
 * RÉPONSE GÉNÉRIQUE UNIQUE — même corps, même statut (200), dans TOUS les cas : corps invalide, throttle bloqué, e-mail
 * inconnu / effacé / sans compte, OU compte trouvé + e-mail envoyé. Aucune branche n'est distinguable par le contenu ni
 * le code. C'est la seule Response de cette route.
 */
function reponseGenerique(): Response {
  return Response.json({ message: MESSAGE_REINITIALISATION }, { status: 200 });
}

/**
 * POST /api/internaute/auth/reinitialiser/demander — DEMANDE de « mot de passe oublié ». Body `{ email }`.
 *
 * ORDRE (exigence de sécurité) :
 *  1. Parse + normalise l'e-mail (trim + minuscules). Corps invalide/vide → réponse générique (aucune erreur distinctive).
 *  2. THROTTLE D'ABORD, AVANT toute résolution de compte (sinon oracle de timing sur l'existence) : `verifierThrottleReset`
 *     puis `noterDemandeReset` (compte les demandes ADMISES ; depuis le 06/12/2026 une demande bloquée n'est plus comptée). Si bloqué → réponse générique (le throttle n'est PAS révélé).
 *  3. Résout l'e-mail → internaute AVEC compte. Aucun compte → ni jeton, ni e-mail. Compte → `creerJetonReset` (secret en
 *     clair une seule fois) → lien absolu `${SITE_URL}/espace/reinitialiser?j=<secret>` → e-mail via le transport générique.
 *  4. Réponse GÉNÉRIQUE identique dans tous les cas.
 *
 * SÉCURITÉ : fail-safe du throttle conservé (panne DB → ne bloque pas). Aucun e-mail, secret ni jeton loggé
 * (aucun `console.*`, et l'échec d'envoi est avalé sans journaliser son message — qui pourrait contenir l'adresse).
 *
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 2) — PLUS AUCUN DÉLAI NE DIT SI L'ADRESSE A UN COMPTE. L'envoi du mail n'était déjà pas
 * attendu, mais la recherche du compte et l'écriture du jeton (une transaction en base) l'étaient : une adresse cliente répondait un peu plus
 * tard qu'une inconnue. L'étape 3 entière (recherche du compte, jeton, mail) se fait désormais APRÈS la réponse (`after`, comme le mail du
 * certificat) : le temps de réponse est le même dans les deux cas. Le mail part comme avant, quelques millisecondes plus tard.
 */
export async function POST(request: Request): Promise<Response> {
  // 🔴 AUDIT DE SÉCURITÉ (06/12/2026) — limite PAR ADRESSE, en plus de la limite par e-mail (`cadence/memoire.ts`) : elle ne dit rien de
  //    l'existence d'un compte (elle ne dépend que de la machine qui demande).
  const tropVite = refusDeRythme('connexion_internaute', request);
  if (tropVite) return tropVite;
  // 1. Corps + normalisation. Toute anomalie → réponse générique (jamais distinctive).
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reponseGenerique();
  }
  const b = (body ?? {}) as Record<string, unknown>;
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  if (email === '') return reponseGenerique();

  // 2. THROTTLE d'abord (avant de savoir si un compte existe).
  const cle = cleThrottleReset(email);
  const verdict = await verifierThrottleReset(cle);
  // 🔴 AUDIT DE SÉCURITÉ (06/12/2026) — une demande BLOQUÉE n'est plus comptée : sinon un tiers qui répète la demande pour l'adresse d'un
  //    client prolongeait le blocage sans fin, et le client ne recevait plus jamais son lien (en silence, la réponse étant générique).
  if (verdict.bloque) return reponseGenerique(); // ne révèle pas le throttle : même réponse que le nominal
  await noterDemandeReset(cle);

  // 3. APRÈS la réponse (06/12/2026) : la résolution du compte, le jeton et le mail. Rien de ce qui dépend de l'existence du compte ne retarde
  //    plus la réponse. `.catch` → traité comme « aucun compte » (fail-safe, aucune fuite).
  after(async () => {
    const cred = await resoudreCredentialParEmail(email).catch(() => null);
    if (!cred) return;
    // Compte trouvé : jeton + e-mail. Enveloppé : toute défaillance reste silencieuse.
    try {
      const secret = await creerJetonReset(cred.internauteId); // secret en clair, une seule fois
      const base = siteUrl();
      const config = lireConfigEmail();
      if (base && config) {
        const lien = `${base}/espace/reinitialiser?j=${secret}`;
        // Échec avalé SANS log (le message d'erreur pourrait contenir l'adresse).
        await envoyerReinitialisation(obtenirTransporteur(config), config.from, { to: email, lien }).catch(() => {});
      }
    } catch {
      /* jeton/config indisponible → pas d'e-mail (aucune fuite) */
    }
  });

  // 4. Réponse GÉNÉRIQUE — identique, que le compte existe ou non, et rendue AVANT de le savoir.
  return reponseGenerique();
}

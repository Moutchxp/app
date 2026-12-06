import { refusDeRythme } from './memoire';

/**
 * ══ 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat M3 de l'audit du 13/11/2026) — `/api/analyse-photo` N'AVAIT AUCUNE LIMITE ═══════════════
 *
 * La route est publique. Chaque appel envoie la photo à une IA PAYANTE et lance deux calculs géométriques complets ; rien ne bornait ni le
 * nombre d'appels, ni la taille de la « photo ». Une seule machine pouvait gonfler la facture d'IA et occuper toutes les connexions de la
 * base (donc arrêter le site, administration comprise).
 *
 * Le fichier de la route est tenu HORS staging (règle du projet) : le garde est donc posé par `proxy.ts`, AVANT la route.
 *   · rythme : `cadence/memoire.ts`, action `analyse_photo` (par adresse et plafond global) → 429 ;
 *   · taille : un corps annoncé de plus de 10 Mo → 413 (une photo du parcours pèse 1 à 3 Mo ; au-delà de 10 Mo, Next ne transmet de
 *     toute façon que le début du corps à une route placée derrière le proxy).
 * L'écran traite déjà toute réponse d'échec de cette route : il garde le score géométrique (« sans photo »). Aucun import de Next ici.
 */
export const CHEMIN_ANALYSE_PHOTO = '/api/analyse-photo';
export const TAILLE_MAX_CORPS_ANALYSE_PHOTO = 10 * 1024 * 1024;

/** `null` : la requête continue vers la route ; sinon la réponse de refus. */
export function gardeAnalysePhoto(requete: Request): Response | null {
  if (requete.method.toUpperCase() !== 'POST') return null; // la route n'a qu'un POST : elle répondra elle-même au reste
  const annonce = Number(requete.headers.get('content-length') ?? '0');
  if (Number.isFinite(annonce) && annonce > TAILLE_MAX_CORPS_ANALYSE_PHOTO) {
    return Response.json({ ok: false, erreur: 'Photo trop volumineuse.' }, { status: 413, headers: { 'Cache-Control': 'no-store' } });
  }
  return refusDeRythme('analyse_photo', requete);
}

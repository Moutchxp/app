/**
 * ══ AUDIT POINT 7 (15/10/2026) — EN-TÊTES DE SÉCURITÉ POSÉS PAR L'APPLICATION ══════════════════════════════════════════
 *
 * L'ADMIN (`/admin`, `/admin/*`, `/api/admin/*`) — ils valent aussi sans Caddy :
 *  · `X-Frame-Options: SAMEORIGIN` — l'admin ne peut être encadrée QUE par elle-même (elle encadre ses propres aperçus :
 *    Drive, mails) ; un site tiers ne peut plus l'afficher en dessous d'un faux bouton.
 *  · `X-Content-Type-Options: nosniff` — le navigateur s'en tient au type annoncé (les routes de fichiers le posaient déjà).
 *  · `Referrer-Policy: same-origin` — une adresse de l'admin ne fuit pas vers les liens externes (Drive, Gmail…).
 *  · `Strict-Transport-Security` (production seulement) — https obligatoire pour ce nom d'hôte, un an, SANS les
 *    sous-domaines (aucun engagement pris pour eux).
 *
 * ══ 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat M5 du 13/11/2026) — LE RESTE DU SITE N'AVAIT AUCUN EN-TÊTE ═════════════════════════════════
 * Un visiteur qui n'ouvre jamais l'admin ne recevait jamais `Strict-Transport-Security` (sa première visite pouvait être rabattue en http
 * sur un réseau hostile), aucun `nosniff` sur les documents servis par les routes publiques, et les pages dont l'adresse porte un jeton
 * (`/tache/reponse?j=…`, `/rdv/reponse?j=…`, `/desabonner?j=…`, `/cada/confirmer?…`, `/espace/reinitialiser?j=…`, `/verifier?n=…&j=…`) n'avaient
 * aucune consigne de `Referer`. TOUT LE SITE reçoit désormais :
 *  · `X-Content-Type-Options: nosniff` ;
 *  · `Referrer-Policy: strict-origin-when-cross-origin` (vers un autre site : le nom du site seulement, jamais l'adresse complète) —
 *    et `no-referrer` sur les pages à jeton ;
 *  · `Strict-Transport-Security` en production.
 * Ces trois en-têtes ne changent RIEN à l'affichage. 🔴 AUCUN anti-cadre n'est posé hors de l'admin (décision du 15/10/2026 conservée :
 * « ne rien changer à un éventuel encadrement par le site vitrine ») — à décider par Arno.
 *
 * ⚠️ UN EN-TÊTE POSÉ ICI REMPLACE CELUI QU'UNE ROUTE POSE ELLE-MÊME SOUS LE MÊME NOM (Next n'ajoute l'en-tête d'une route que s'il est absent
 * de la réponse : `next/dist/server/send-response.js`). D'où deux règles :
 *  · `/complement/*` est EXCLU de la règle du site : cette page publique pose les siens, plus stricts (`no-referrer`, `DENY`, sa CSP) ;
 *  · PAS DE CSP GLOBALE : les routes de pièces et de mails posent la leur (`sandbox`, `default-src 'none'`), qu'une politique générale
 *    remplacerait. Une CSP des pages exige des nonces pour les scripts de Next : lot dédié.
 * PUR : aucun import.
 */

export interface RegleEntetes {
  source: string;
  headers: { key: string; value: string }[];
}

export const CHEMINS_ADMIN = ['/admin', '/admin/:chemin*', '/api/admin/:chemin*'] as const;

/** Tout le site SAUF `/complement` et ce qui est dessous (cette page pose ses propres en-têtes, plus stricts). */
export const SOURCE_SITE = '/((?!complement(?:/|$)).*)';

/** Les pages publiques dont l'ADRESSE porte un jeton : aucun `Referer` n'en part. */
export const CHEMINS_A_JETON = ['/tache/:chemin*', '/rdv/:chemin*', '/desabonner', '/cada/:chemin*', '/espace/reinitialiser', '/verifier'] as const;

const HSTS = { key: 'Strict-Transport-Security', value: 'max-age=31536000' };

/** Les règles du site hors admin (audit du 06/12/2026). L'ordre compte : pour un même en-tête, la DERNIÈRE règle qui attrape le chemin gagne. */
export function entetesSecuriteSite(prod: boolean): RegleEntetes[] {
  return [
    { source: SOURCE_SITE, headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ...(prod ? [HSTS] : []),
    ] },
    ...CHEMINS_A_JETON.map((source) => ({ source, headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] })),
  ];
}

/** Les règles de l'admin seule (inchangées depuis le 15/10/2026). */
export function reglesAdmin(prod: boolean): RegleEntetes[] {
  const headers = [
    { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'same-origin' },
    ...(prod ? [HSTS] : []),
  ];
  return CHEMINS_ADMIN.map((source) => ({ source, headers }));
}

/**
 * TOUTES les règles lues par `next.config.ts` : le site d'abord, l'admin ENSUITE (ses valeurs, plus strictes, l'emportent sur ses chemins).
 * Le nom date du 15/10/2026 (l'admin seule) ; il est gardé pour ne pas modifier `next.config.ts` pendant que la recette tourne (toute
 * modification de ce fichier-là redémarre le serveur de développement).
 */
export function entetesSecuriteAdmin(prod: boolean): RegleEntetes[] {
  return [...entetesSecuriteSite(prod), ...reglesAdmin(prod)];
}

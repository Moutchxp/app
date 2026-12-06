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
 * Ces trois en-têtes ne changent RIEN à l'affichage.
 *
 * ══ 🔴 ANTI-ENCADREMENT DU SITE PUBLIC (décision d'Arno du 06/12/2026, qui remplace celle du 15/10/2026 « ne rien poser ») ═══════════════════════
 * Hors de l'admin, n'importe quel site pouvait afficher nos pages dans un cadre, sous un faux bouton (détournement de clic). Désormais seuls
 * peuvent encadrer le site public : lui-même, le site vitrine (`sansvisavis.com`, `www.sansvisavis.com`) et l'application
 * (`authentification.sansvisavis.com`) — `Content-Security-Policy: frame-ancestors …`, cette SEULE directive : aucune autre n'est posée, donc
 * ni les scripts, ni les styles, ni les images ne sont restreints, et l'affichage ne change pas.
 *  · PAS de `X-Frame-Options` sur le site public : cet en-tête ne sait dire que « personne » ou « moi seul », jamais une liste ; il
 *    contredirait la liste (les navigateurs qui lisent `frame-ancestors` l'ignorent, les très anciens bloqueraient le site vitrine).
 *  · L'ADMIN GARDE SA RÈGLE, PLUS STRICTE (`X-Frame-Options: SAMEORIGIN` : elle-même seulement) : y admettre le site vitrine aurait AFFAIBLI
 *    une protection existante. `/complement/*` garde la sienne, plus stricte encore (`DENY`, `frame-ancestors 'none'`).
 *
 * ⚠️ UN EN-TÊTE POSÉ ICI REMPLACE CELUI QU'UNE ROUTE POSE ELLE-MÊME SOUS LE MÊME NOM (Next n'ajoute l'en-tête d'une route que s'il est absent
 * de la réponse : `next/dist/server/send-response.js`). D'où trois règles :
 *  · `/complement/*` est EXCLU de la règle du site : cette page publique pose les siens, plus stricts (`no-referrer`, `DENY`, sa CSP) ;
 *  · AUCUNE CSP SUR L'ADMIN, ni sur ses pages (`/admin/*` : la route des pièces de permis y pose `sandbox`), ni sur ses routes
 *    (`/api/admin/*` : pièces et mails posent `sandbox`, `default-src 'none'`) : une politique générale remplacerait la leur. Une CSP des
 *    pages exige des nonces pour les scripts de Next : lot dédié ;
 *  · la CSP du site public ne vaut que là où AUCUNE route ne pose la sienne (`SOURCE_HORS_ADMIN`) — verrouillé par
 *    `entetesSecurite.test.ts`, qui relit toutes les routes hors de l'admin.
 * PUR : aucun import.
 */

export interface RegleEntetes {
  source: string;
  headers: { key: string; value: string }[];
}

export const CHEMINS_ADMIN = ['/admin', '/admin/:chemin*', '/api/admin/:chemin*'] as const;

/** Tout le site SAUF `/complement` et ce qui est dessous (cette page pose ses propres en-têtes, plus stricts). */
export const SOURCE_SITE = '/((?!complement(?:/|$)).*)';

/**
 * Le site PUBLIC seul : tout sauf `/complement`, `/admin` et `/api/admin` (et ce qui est dessous). C'est le périmètre de l'anti-encadrement :
 * là, aucune route ne pose de `Content-Security-Policy`, donc la nôtre ne remplace rien.
 */
export const SOURCE_HORS_ADMIN = '/((?!(?:complement|admin|api/admin)(?:/|$)).*)';

/** Qui peut afficher le site public dans un cadre (décision d'Arno du 06/12/2026) : lui-même, le site vitrine, l'application. */
export const ORIGINES_CADRE_SITE = ["'self'", 'https://sansvisavis.com', 'https://www.sansvisavis.com', 'https://authentification.sansvisavis.com'] as const;

/** La SEULE directive posée : elle ne restreint ni script, ni style, ni image — rien de ce qui s'affiche. */
export const CSP_CADRE_SITE = `frame-ancestors ${ORIGINES_CADRE_SITE.join(' ')}`;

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
    { source: SOURCE_HORS_ADMIN, headers: [{ key: 'Content-Security-Policy', value: CSP_CADRE_SITE }] },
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

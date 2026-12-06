import 'server-only';
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';

/** Modules de la barre latérale = les permissions granulaires (M3). Ordre = ordre du menu.
 *  RATT-EDIT (lot A2) : 'permis' rejoint les 6 modules historiques → « Permis de construire » devient un module GARDÉ par
 *  collaborateur (colonne perm_permis, migration 225), au lieu d'être réservé au rôle administrateur.
 *  GESTION (lot 2) : 'gestion' rejoint la liste sur le MÊME patron (colonne perm_gestion, migration 228). Le module porte des
 *  données personnelles de locataires — un accès « tout compte authentifié » n'est pas tenable. AJOUT PUR : aucun module
 *  existant n'est retiré, renommé ni réordonné.
 *  LOCATION (17/10/2026) : 'location' rejoint la liste, AJOUTÉ EN FIN, même patron (colonne perm_location, migration 371).
 *  TRANSACTION (27/10/2026) : 'transaction' rejoint la liste, AJOUTÉ EN FIN, même patron (colonne perm_transaction, migration 433).
 *  MON ESPACE (02/11/2026) : 'mon_espace' rejoint la liste, AJOUTÉ EN FIN, même patron (colonne perm_mon_espace, migration 448).
 *  🔴 D37 (Arno, 04/11/2026) : 'audit' et 'sources' — les tuiles « Audit » et « Sources de données », réservées jusqu'ici au RÔLE administrateur,
 *  ont leur case (colonnes perm_audit, perm_sources, migration 454), « non » pour tous les collaborateurs. « Administratif » reste au rôle. */
export const MODULES = ['pilotage', 'cartes_annee', 'statistiques', 'internautes', 'curation', 'banc_test', 'permis', 'gestion', 'location', 'transaction', 'mon_espace', 'audit', 'sources'] as const;
export type Module = (typeof MODULES)[number];
export type Perms = Record<Module, boolean>;
export type RoleAdmin = 'administrateur' | 'collaborateur';

/** Session admin résolue (permissions EFFECTIVES). Un administrateur a toutes les permissions, implicitement. */
export interface SessionAdmin {
  sub: number | null; // id du compte admin_utilisateur ; null pour la VOIE DE SECOURS (mot de passe partagé)
  identifiant: string | null;
  role: RoleAdmin;
  perms: Perms;
  // Drapeau de première connexion (M3-4 Lot B). true ⇒ l'utilisateur DOIT changer son mot de passe avant tout accès
  // (redirection appliquée dans proxy.ts). VOIE DE SECOURS (sub=null) ⇒ TOUJOURS false (jamais piégée, règle d'or).
  doitChanger: boolean;
  // RATT-EDIT (lot A3) — CAPACITÉ « modifier un permis après validation » (perm_permis_modif && perm_permis, ou administrateur).
  //   HORS MODULES : ce n'est pas une zone gardée mais un GESTE. Portée dans le JWT pour l'UI (bouton « Modifier » du lot B2). La
  //   GARDE serveur relit la base à chaque geste (retrait immédiat) — le JWT ne fait pas foi seul. Administrateur → true.
  peutModifierPermis: boolean;
  // AUDIT POINTS 4-5 (15/10/2026) — révocation côté serveur, portées dans le jeton (claims `emp` / `ver`) et comparées à la
  // base par le proxy (cf. `etatSession.ts`). Facultatives : un jeton qui ne les porte pas subit les autres contrôles en base.
  empreinteMdp?: string; // empreinte du HASH du mot de passe à l'émission (change si le mot de passe change)
  versionSession?: number; // version de session du compte à l'émission (incrémentée à la déconnexion / désactivation)
}

/** Toutes permissions à true (administrateur, ou voie de secours). */
export function permsToutes(): Perms {
  return { pilotage: true, cartes_annee: true, statistiques: true, internautes: true, curation: true, banc_test: true, permis: true, gestion: true, location: true, transaction: true, mon_espace: true, audit: true, sources: true };
}

/** Toutes permissions à false (collaborateur par défaut ; complétées au Lot 4). */
export function permsAucune(): Perms {
  return { pilotage: false, cartes_annee: false, statistiques: false, internautes: false, curation: false, banc_test: false, permis: false, gestion: false, location: false, transaction: false, mon_espace: false, audit: false, sources: false };
}

/** Nom HISTORIQUE du cookie de session admin : le seul nom en développement et en recette ; en production, le nom d'avant le 06/12/2026. */
export const NOM_COOKIE_HISTORIQUE = 'svv_admin_session';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat F8) — EN PRODUCTION, LE COOKIE PORTE LE PRÉFIXE `__Host-`.
 * Sans préfixe, un autre site du même domaine (le site vitrine `sansvisavis.com`, s'il était un jour compromis) pouvait poser dans le
 * navigateur d'un collaborateur un cookie du MÊME nom, valable pour `.sansvisavis.com` : le navigateur l'aurait envoyé à l'application, qui
 * aurait ouvert la session d'un autre compte que le sien. Un cookie `__Host-` n'est accepté par le navigateur que s'il est `Secure`, de
 * chemin `/` et SANS domaine : seul NOTRE nom d'hôte, en https, peut le poser — et l'application ne lit plus que celui-là.
 * Développement et recette : nom inchangé (un cookie `__Host-` posé en http local, sans `Secure`, serait refusé par le navigateur).
 * Seule conséquence, acceptée par Arno : à la mise en production, chacun se reconnecte UNE fois. PUR.
 */
export function nomCookieSession(env: Record<string, string | undefined> = process.env): string {
  return env.NODE_ENV === 'production' ? `__Host-${NOM_COOKIE_HISTORIQUE}` : NOM_COOKIE_HISTORIQUE;
}

/** Nom du cookie de session admin (lu au chargement du module : `NODE_ENV` ne change pas pendant la vie du serveur). */
export const NOM_COOKIE = nomCookieSession();

/** Durée de vie de la session : 8 heures (D2 / EX-18). */
export const TTL_SECONDES = 8 * 3600;

/**
 * Options du cookie de session admin.
 * `secure` dépend de l'environnement (HTTPS en prod uniquement).
 * `path:'/'` OBLIGATOIRE pour que le cookie soit envoyé sur tout le périmètre admin/api.
 */
/**
 * 🔴 Arno (15/11/2026) — le cookie est `Secure` en production, ET dès que la requête arrive en https (recette publiée par un tunnel
 * https : `x-forwarded-proto: https`). PUR.
 */
export function cookieSecurise(entetes: Headers | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  if (env.NODE_ENV === 'production') return true;
  const proto = (entetes?.get('x-forwarded-proto') ?? '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

export function optionsCookie(prod: boolean) {
  return {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: prod,
    path: '/',
    maxAge: TTL_SECONDES,
  };
}

/**
 * Options d'EFFACEMENT du cookie de session (déconnexion, refus du garde central).
 * 🔴 Un cookie `__Host-` ne s'efface que par un `Set-Cookie` qui porte LUI AUSSI `Secure` et `Path=/` : sans cela le navigateur ignore
 * l'effacement, et la déconnexion ne déconnecterait plus. Hors production : inchangé (`path` seul). PUR.
 */
export function optionsEffacementCookie(env: Record<string, string | undefined> = process.env): { path: '/'; secure?: true } {
  return env.NODE_ENV === 'production' ? { path: '/', secure: true } : { path: '/' };
}

/**
 * Clé de signature dérivée de `ADMIN_SESSION_SECRET`.
 * STATELESS : lue à CHAQUE appel (aucun cache mutable au niveau module). Throw si absente.
 */
function cleSignature(): Uint8Array {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret) {
    throw new Error('ADMIN_SESSION_SECRET manquant : impossible de signer/vérifier la session admin.');
  }
  return new TextEncoder().encode(secret);
}

/**
 * Signe un jeton de session admin (JWS `jose`, HS256, exp 8 h). Porte le compte (`sub`/`identifiant`), le `role`
 * et les `perms` EFFECTIVES, plus un `jti` (UUID opaque de session, tracé dans le journal — jamais une personne).
 * `sub === null` = VOIE DE SECOURS (mot de passe partagé) ; on ne pose alors pas la claim standard `sub`.
 */
export async function signerJeton(session: SessionAdmin): Promise<string> {
  // RÈGLE D'OR : sub=null (voie de secours) ⇒ doitChanger FORCÉ à false, jamais lu depuis l'appelant → jamais piégé.
  const doitChanger = session.sub === null ? false : session.doitChanger;
  // RATT-EDIT (lot A3) — la capacité de modif entre dans le JWS (valeur EFFECTIVE calculée à la connexion : administrateur/secours → true).
  const jwt = new SignJWT({
    identifiant: session.identifiant, role: session.role, perms: session.perms, doitChanger, peutModifierPermis: session.peutModifierPermis,
    ...(session.empreinteMdp !== undefined ? { emp: session.empreinteMdp } : {}),
    ...(session.versionSession !== undefined ? { ver: session.versionSession } : {}),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime('8h');
  if (session.sub !== null) jwt.setSubject(String(session.sub));
  return jwt.sign(cleSignature());
}

/**
 * 🔴 Arno (21/10/2026) — « une permission ajoutée ou retirée s'applique IMMÉDIATEMENT, sans reconnexion ». Réémet le jeton
 * d'une session DÉJÀ vérifiée avec le rôle et les droits ACTUELS (relus en base par le proxy) ; tout le reste est conservé à
 * l'identique : compte (`sub`), `jti` (même session au journal), `iat` et SURTOUT `exp` — la session ne vit jamais plus
 * longtemps qu'à sa connexion. La capacité « modifier un permis » suit le rôle (administrateur → vraie). Le menu, les tuiles
 * et les pages qui lisent le cookie voient ainsi les mêmes droits que les gardes.
 */
export async function reemettreJeton(payload: JWTPayload, role: RoleAdmin, perms: Perms): Promise<string> {
  const { iat, exp, jti, sub } = payload;
  // Les claims « métier » du jeton (identifiant, doitChanger, emp, ver, peutModifierPermis…) passent telles quelles ; les claims
  // standard sont reposées ci-dessous (jti, iat, exp, sub), les autres (nbf, iss, aud — jamais posées par `signerJeton`) écartées.
  const claims = Object.fromEntries(Object.entries(payload).filter(([k]) => !['iat', 'exp', 'jti', 'sub', 'nbf', 'iss', 'aud'].includes(k)));
  const jwt = new SignJWT({ ...claims, role, perms, ...(role === 'administrateur' ? { peutModifierPermis: true } : {}) })
    .setProtectedHeader({ alg: 'HS256' });
  if (typeof jti === 'string') jwt.setJti(jti);
  if (typeof iat === 'number') jwt.setIssuedAt(iat); else jwt.setIssuedAt();
  if (typeof exp === 'number') jwt.setExpirationTime(exp); else jwt.setExpirationTime('8h');
  if (typeof sub === 'string' && sub !== '') jwt.setSubject(sub);
  return jwt.sign(cleSignature());
}

/** Le rôle et les droits d'un jeton diffèrent-ils de ceux-ci ? (Seul cas où le proxy réémet le jeton.) PUR. */
export function droitsDifferents(payload: JWTPayload, role: RoleAdmin, perms: Perms): boolean {
  const s = sessionDepuisPayload(payload);
  return s.role !== role || MODULES.some((m) => s.perms[m] !== perms[m]) || (role === 'collaborateur' && payload.role !== 'collaborateur');
}

/**
 * Vérifie un jeton de session admin.
 * Retourne le payload si valide, `null` en cas d'erreur (signature invalide, expiration, etc.).
 */
export async function verifierJeton(token: string): Promise<JWTPayload | null> {
  try {
    const { payload } = await jwtVerify(token, cleSignature(), { algorithms: ['HS256'] });
    return payload;
  } catch {
    return null;
  }
}

/** Reconstruit les permissions d'un jeton (objet `perms` brut) — chaque module absent/non-`true` → false. */
function permsDepuis(brut: unknown): Perms {
  const o = brut && typeof brut === 'object' ? (brut as Record<string, unknown>) : {};
  const p = permsAucune();
  for (const m of MODULES) p[m] = o[m] === true;
  return p;
}

/**
 * Résout la session EFFECTIVE d'un payload vérifié — FAIL-CLOSED (item M1, audit 21/09) :
 *  - `role === 'administrateur'` → administrateur, TOUTES permissions ;
 *  - `role === 'collaborateur'`  → collaborateur, permissions EXPLICITES du jeton ;
 *  - TOUT LE RESTE (rôle absent, valeur inconnue, ancien `role:'admin'`, payload forgé/vide) → collaborateur SANS
 *    AUCUNE PERMISSION → les gardes refusent. Un jeton signé mais MAL FORMÉ n'est donc JAMAIS administrateur « par
 *    défaut » : le rôle administrateur doit être une claim POSITIVE explicite (défense en profondeur : borne le rayon
 *    d'une fuite du secret de signature). Tous les jetons légitimes portent role 'administrateur'/'collaborateur'
 *    explicite (signerJeton, y compris la voie de secours — session/route.ts:107) ; les jetons pré-M3 sans rôle sont
 *    expirés depuis longtemps (TTL 8 h) → le seul effet possible d'un jeton non conforme est une reconnexion.
 */
export function sessionDepuisPayload(payload: JWTPayload): SessionAdmin {
  const role: RoleAdmin = payload.role === 'administrateur' ? 'administrateur' : 'collaborateur';
  const perms: Perms = payload.role === 'administrateur' ? permsToutes()
    : payload.role === 'collaborateur' ? permsDepuis(payload.perms)
    : permsAucune(); // rôle inconnu/absent → collaborateur SANS permission (fail-closed) : les gardes refuseront
  const subNum = typeof payload.sub === 'string' && payload.sub !== '' ? Number(payload.sub) : null;
  const sub = subNum !== null && Number.isFinite(subNum) ? subNum : null;
  const identifiant = typeof payload.identifiant === 'string' ? payload.identifiant : null;
  // doitChanger : voie de secours (sub=null) → false FORCÉ ; jeton LEGACY sans le champ → false (tolérant, fail-open
  // ASSUMÉ sur ce seul champ : un jeton antérieur appartient à un compte déjà établi qui n'a pas à être piégé).
  // Sinon la valeur signée. Conséquence acceptée (Q1=MVP) : remettre doit_changer=true en base n'affecte pas une
  // session déjà ouverte (le drapeau vit dans le JWS pour ≤ 8 h) ; l'enforcement s'applique dès la prochaine connexion.
  const doitChanger = sub === null ? false : payload.doitChanger === true;
  // RATT-EDIT (lot A3) — capacité de modif : administrateur (rôle) ⇒ true ; sinon la valeur signée (jeton legacy sans le champ ⇒ false, sûr).
  //   La GARDE serveur (exigerCapaciteModif) relit la base à chaque geste — cette valeur JWT sert l'UI, jamais seule à autoriser un geste.
  const peutModifierPermis = role === 'administrateur' ? true : payload.peutModifierPermis === true;
  return { sub, identifiant, role, perms, doitChanger, peutModifierPermis };
}

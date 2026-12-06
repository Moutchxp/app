import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { cookieSecurise, droitsDifferents, NOM_COOKIE, optionsCookie, optionsEffacementCookie, reemettreJeton, verifierJeton, sessionDepuisPayload, type Module } from './app/lib/admin/session';
import { lireEtatCompte, verdictSession, type EtatCompte } from './app/lib/admin/etatSession';
import { origineAutorisee } from './app/lib/admin/controleOrigine';
import { ligneJournalEchec } from './app/lib/location/issueEnregistrement';
import { ecritureRefuseeObservateur } from './app/lib/admin/observateur';
import { MOTIF_LECTURE_SEULE } from './app/lib/admin/statut';
// 🔴 Arno (13/11/2026) — la connexion ramène à la page demandée (lien ouvert depuis une autre application : le cookie Strict n'arrive pas)
import { urlConnexion } from './app/lib/admin/retourConnexion';
// 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — le rythme de la route publique d'analyse de la photo par l'IA (cf. `gardeAnalysePhoto`)
import { CHEMIN_ANALYSE_PHOTO, gardeAnalysePhoto } from './app/lib/cadence/gardeAnalysePhoto';

/**
 * Garde d'accès de l'interface admin (EX-11..EX-15) + contrôle des PERMISSIONS côté serveur (M3 Lot 2e).
 * Node.js runtime (défaut Proxy en Next 16) — `jose` et la lecture du cookie y fonctionnent.
 *
 * ⚠️ Masquer un lien dans le menu n'est PAS une sécurité : un collaborateur qui tape /admin/curation
 * dans la barre d'adresse (ou appelle /api/admin/curation) DOIT être refusé ici, côté serveur.
 */
export const config = {
  // `/api/analyse-photo` (publique) : seulement pour y borner le rythme et la taille (premier geste de `proxy`, avant tout contrôle de
  // session — la route reste publique). Le fichier de la route est tenu HORS staging : son garde vit donc ici.
  matcher: ['/admin', '/admin/:path*', '/api/admin/:path*', '/api/analyse-photo'],
};

/**
 * Table de correspondance PRÉFIXE de chemin → permission requise (Module). Le premier préfixe qui correspond
 * décide. ⚠️ DÉFAUT FAIL-CLOSED (durcissement) : un chemin sous le matcher qui n'est NI ici, NI dans la whitelist
 * publique, NI réservé au rôle administrateur (`estAdministratif`/`estAudit`), NI dans `CHEMINS_AUTHENTIFIE_SEUL`,
 * est REFUSÉ par défaut (cf. fin de `proxy()`). Toute NOUVELLE route de module DOIT donc être déclarée ici, sinon
 * elle sera bloquée. Les administrateurs ont toutes les permissions (`permsToutes`) → ils passent partout.
 */
const PERMISSIONS: ReadonlyArray<readonly [string, Module]> = [
  // Pages de modules
  ['/admin/pilotage', 'pilotage'],
  ['/admin/cartes-annee', 'cartes_annee'],
  ['/admin/statistiques', 'statistiques'],
  ['/admin/internautes', 'internautes'],
  ['/admin/curation', 'curation'],
  ['/admin/banc-test', 'banc_test'],
  ['/admin/permis', 'permis'], // RATT-EDIT (lot A2) — « Permis de construire » devient un module gardé (perm_permis) au lieu du défaut fail-closed administrateur-only
  ['/admin/gestion', 'gestion'], // GESTION (lot 2) — module gardé (perm_gestion, migration 228)
  ['/admin/location', 'location'], // LOCATION (17/10/2026) — module gardé (perm_location, migration 371)
  ['/admin/transaction', 'transaction'], // TRANSACTION (27/10/2026) — module gardé (perm_transaction, migration 433)
  ['/admin/mon-espace', 'mon_espace'], // MON ESPACE (02/11/2026) — tuile gardée (perm_mon_espace, migration 448)
  // 🔴 D37 (Arno, 04/11/2026) — « Audit » et « Sources de données » : leur case (perm_audit, perm_sources, migration 454), au lieu du rôle
  ['/admin/audit', 'audit'],
  ['/admin/sources', 'sources'],
  // Routes d'API correspondantes (defense in depth : vérifiées au proxy ET dans chaque handler via garde.ts).
  ['/api/admin/config', 'pilotage'],
  ['/api/admin/cartes-annee', 'cartes_annee'],
  ['/api/admin/statistiques', 'statistiques'],
  ['/api/admin/geo/communes', 'statistiques'], // sert la carte du module Statistiques
  ['/api/admin/curation', 'curation'],
  ['/api/admin/banc-comparer', 'banc_test'],
  ['/api/admin/banc-profil-actif', 'banc_test'],
  // RATT-EDIT (lot A2) — le préfixe couvre TOUTES les routes /api/admin/permis/* : au proxy, il faut le module 'permis'. Les routes
  //   MAINTENUES administrateur-only (dépôt, envoi mairie, réglages globaux, comptes…) restent gardées EN PROFONDEUR par leur handler
  //   (exigerAdministrateur) → un collaborateur avec 'permis' passe le proxy mais reçoit 403 sur ces routes-là. Sans 'permis' : bloqué ici.
  ['/api/admin/permis', 'permis'],
  // GESTION (lot 2) — le préfixe couvre TOUTES les routes /api/admin/gestion/* : sans le droit, refus ici même. Les handlers
  //   se re-gardent en aval (exigerModule) : deux barrières indépendantes, comme partout ailleurs.
  ['/api/admin/gestion', 'gestion'],
  // LOCATION (17/10/2026) — même patron : tout /api/admin/location/* exige le droit, refus ici même sinon.
  ['/api/admin/location', 'location'],
  // TRANSACTION (27/10/2026) — même patron : tout /api/admin/transaction/* exige le droit, refus ici même sinon.
  ['/api/admin/transaction', 'transaction'],
  // MON ESPACE (02/11/2026) — même patron : tout /api/admin/mon-espace/* exige le droit, refus ici même sinon.
  ['/api/admin/mon-espace', 'mon_espace'],
  // 🔴 D37 — tout /api/admin/audit/* et /api/admin/sources/* exige la case ; les routes la relisent en base (`exigerModuleD37`)
  ['/api/admin/audit', 'audit'],
  ['/api/admin/sources', 'sources'],
];

/** Permission requise pour un chemin, ou `null` si aucune (chemin authentifié suffit). */
function permissionRequise(pathname: string): Module | null {
  for (const [prefixe, module] of PERMISSIONS) {
    if (pathname === prefixe || pathname.startsWith(`${prefixe}/`)) return module;
  }
  return null;
}

/**
 * Chemins ATTEIGNABLES tant que `doitChanger` est vrai (M3-4 Lot B) : la page ET la route de changement de mot de
 * passe self-service. NAMESPACE SINGULIER `/compte/` — disjoint du futur `/comptes` (pluriel, Lot C) : match EXACT,
 * aucun `startsWith`, donc aucune collision de préfixe. La déconnexion (`/api/admin/session`) est déjà en whitelist
 * publique plus haut (elle n'atteint jamais ce bloc). Les assets du rendu (`/_next/...`) ne sont pas dans le matcher.
 */
const CHEMINS_CHANGEMENT_MDP = new Set(['/admin/compte/mot-de-passe', '/api/admin/compte/mot-de-passe']);

/**
 * ══ 🔴 LOT P (Arno, 28/10/2026) — OBSERVATEUR : LECTURE SEULE ABSOLUE, GARDE CENTRALE UNIQUE ══════════════════════════════════
 * Un compte au statut « observateur » (migration 439, relu EN BASE à chaque requête) voit les tuiles qu'on lui a ouvertes, mais TOUTE
 * requête d'écriture de l'API admin (autre que GET / HEAD / OPTIONS) est refusée ICI — 403 `LECTURE_SEULE` — dans tous les modules, sans
 * dépendre d'aucune route. Seules exceptions : la déconnexion (`/api/admin/session`, publique plus haut) et SON mot de passe (sans quoi un
 * mot de passe à changer l'enfermerait dehors). Liste fermée, éprouvée par `proxyObservateur.test.ts` sur TOUTES les routes d'écriture.
 */


/**
 * Tuile « Administratif » (M3-4 Lot C) — namespace PLURIEL `/comptes`, réservé au RÔLE administrateur EN DUR
 * (pas une permission de module, pas de perm_administratif : la surface qui distribue les droits n'est pas
 * elle-même distribuable). Match par FRONTIÈRE DE SEGMENT → disjoint du self-service SINGULIER `/compte/…` :
 * `/admin/compte/mot-de-passe` ne matche PAS `/admin/comptes` (14ᵉ caractère `e/` vs `es`). PREMIÈRE des deux
 * barrières (l'autre : revérification du rôle EN BASE dans chaque handler, cf. garde.ts `exigerAdministrateur`).
 */
function estAdministratif(pathname: string): boolean {
  for (const p of ['/admin/comptes', '/api/admin/comptes']) {
    if (pathname === p || pathname.startsWith(`${p}/`)) return true;
  }
  return false;
}

/**
 * 🔴 D37 (Arno, 04/11/2026) — la surface AUDIT (`/admin/audit` + `/api/admin/audit`) n'est plus réservée au RÔLE : elle a sa case
 * (« Audit », `perm_audit`, migration 454), dans la table chemin→permission ci-dessus, comme « Sources de données ». Seule la tuile
 * « Administratif » reste au rôle administrateur EN DUR (décision d'Arno : elle distribue les droits).
 */

/**
 * Chemins AUTHENTIFIÉ-SEUL : accessibles à TOUT compte connecté (collaborateur inclus) SANS permission de module,
 * mais refusés si non authentifié (l'auth est déjà exigée plus haut). Ils n'entrent pas dans la table
 * chemin→permission ; sous le défaut FAIL-CLOSED, ils DOIVENT être autorisés EXPLICITEMENT ici :
 *  - `/admin` : accueil / grille des tuiles (c'est aussi la cible des redirections de refus → pas de boucle) ;
 *  - `/api/admin/ping` : sonde d'authentification (defense in depth, EX-13/EX-15), aucune donnée sensible ;
 *  - `/admin/compte/mot-de-passe` + `/api/admin/compte/mot-de-passe` : self-service mot de passe (aucune perm de
 *    module ; la route se re-garde en aval). Match EXACT (Set) : aucun sous-chemin implicitement ouvert.
 */
const CHEMINS_AUTHENTIFIE_SEUL: ReadonlySet<string> = new Set([
  '/admin',
  '/api/admin/ping',
  '/admin/compte/mot-de-passe',
  '/api/admin/compte/mot-de-passe',
  '/api/admin/compte/ordre-modules', // self-service ordre des modules ; aucune perm de module ; la route se re-garde
  // 🔴 LOT TACHES-ACCEPTATION — « Mes tâches » et la réponse Accepter / Refuser : ouvertes à tout compte qui remplit la
  //   règle « Confiée à » (actif, adresse de notre Workspace), MÊME SANS la tuile Gestion. Chemins EXACTS ; la page et la
  //   route revérifient la règle en base, et ne montrent que les tâches de la personne connectée.
  '/admin/taches',
  '/api/admin/taches/reponse',
]);

/**
 * ══ 🔴 PLUS AUCUN ÉCHEC SILENCIEUX (Arno, 21/10/2026) — LES REFUS DU PROXY SUR UNE ÉCRITURE DE LA LOCATION SONT JOURNALISÉS ═══
 * Une écriture (POST…) vers `/api/admin/location` refusée ICI (origine, session absente ou révoquée, droit du module, mot de
 * passe à changer, base injoignable) n'atteignait jamais la route : rien n'était écrit, rien n'était journalisé, et l'écran
 * ne recevait qu'un code sans texte. La décision est INCHANGÉE (même réponse, même cookie) : on l'écrit seulement au journal du
 * serveur (`journalctl -u svav-next`), avec le compte s'il est lisible.
 */
export async function proxy(request: NextRequest) {
  // ═══ ROUTE PUBLIQUE D'ANALYSE DE LA PHOTO PAR L'IA (audit de sécurité du 06/12/2026) ═══
  // Aucune session exigée (inchangé) : seulement un rythme maximum et une taille maximale, puis la route. Rien d'autre de ce garde ne
  // s'applique à ce chemin.
  if (request.nextUrl.pathname === CHEMIN_ANALYSE_PHOTO) return gardeAnalysePhoto(request) ?? NextResponse.next();
  const res = await decider(request);
  const chemin = request.nextUrl.pathname;
  if (request.method !== 'GET' && request.method !== 'HEAD' && (chemin === '/api/admin/location' || chemin.startsWith('/api/admin/location/'))
    && (res.status === 401 || res.status === 403 || res.status === 503)) {
    let compte = 'inconnu';
    try {
      const jeton = request.cookies.get(NOM_COOKIE)?.value;
      const payload = jeton ? await verifierJeton(jeton) : null;
      if (payload) compte = sessionDepuisPayload(payload).identifiant ?? `compte ${String(payload.sub ?? '?')}`;
    } catch { /* le journal n'empêche jamais rien */ }
    let code = '';
    try { code = ((await res.clone().json()) as { erreur?: string })?.erreur ?? ''; } catch { code = ''; }
    console.warn(ligneJournalEchec({ compte, ecran: 'proxy', action: `${request.method} ${chemin}`,
      cause: res.status === 503 ? 'technique' : 'droit', raison: `refus du proxy (HTTP ${res.status}${code ? ` ${code}` : ''})` }));
  }
  return res;
}

async function decider(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ═══ LIEN DE RÉPONSE À UNE TÂCHE (lot GESTION-ACCEPTATION, 16/10/2026) ═══
  // Les mails envoyés avant ce lot pointent sur `/admin/taches?j=…&d=…`, qui ouvrait la page de connexion et perdait le
  // lien (la réponse n'était jamais enregistrée). On les envoie sur la page PUBLIQUE de réponse, où le jeton suffit —
  // AVANT tout contrôle de session (plus de page de connexion). Sans `j`, « Mes tâches » reste la page protégée d'avant.
  if (pathname === '/admin/taches' && request.nextUrl.searchParams.has('j')) {
    const cible = new URL('/tache/reponse', request.url);
    for (const cle of ['j', 'd']) {
      const v = request.nextUrl.searchParams.get(cle);
      if (v !== null) cible.searchParams.set(cle, v);
    }
    return NextResponse.redirect(cible, 302);
  }

  // ═══ CONTRÔLE D'ORIGINE (audit point 6, 15/10/2026) ═══
  // Toute requête d'API qui MODIFIE (connexion et déconnexion comprises) doit venir de l'admin elle-même : un autre
  // sous-domaine de sansvisavis.com est « même site » pour le navigateur, SameSite seul ne suffit pas. Cf. controleOrigine.ts.
  if (pathname.startsWith('/api/admin/') && !origineAutorisee(request.method, request.headers)) {
    return NextResponse.json({ erreur: 'ORIGINE_REFUSEE' }, { status: 403 });
  }

  // Whitelist : la page de login et l'endpoint de session restent publics.
  if (pathname === '/admin/login') {
    return NextResponse.next();
  }
  if (pathname === '/api/admin/session') {
    return NextResponse.next();
  }
  // 🔴 LOT GESTION-INVITATION-ADMIN (16/10/2026) — l'activation d'un compte par le lien de son mail d'invitation : la
  // personne n'a pas encore de mot de passe, donc pas de session. Le JETON du lien est la seule autorisation (usage
  // unique, expiration, remplacé par un renvoi — règles dans `invitationRepo.ts`). Rien d'autre n'est ouvert.
  if (pathname === '/admin/activation' || pathname === '/api/admin/activation') {
    return NextResponse.next();
  }
  // 🔴 Arno (24/10/2026, migration 416) — « MOT DE PASSE OUBLIÉ » : la personne ne peut plus se connecter, donc pas de session. La
  // demande répond toujours le même message ; le JETON du lien est la seule autorisation (usage unique, une heure, remplacé par une
  // nouvelle demande — règles dans `reinitialisationRepo.ts`). Rien d'autre n'est ouvert ; le contrôle d'origine ci-dessus s'applique.
  if (pathname === '/admin/mot-de-passe-oublie' || pathname === '/admin/reinitialiser'
    || pathname === '/api/admin/reinitialiser' || pathname === '/api/admin/reinitialiser/demander') {
    return NextResponse.next();
  }

  const jeton = request.cookies.get(NOM_COOKIE)?.value;
  const payload = jeton ? await verifierJeton(jeton) : null;
  const estApi = pathname.startsWith('/api/admin/');

  if (!payload) {
    // Cookie absent ou invalide (signature/exp) → traité comme non authentifié (EX-15).
    if (estApi) {
      return new NextResponse(null, { status: 401 });
    }
    return NextResponse.redirect(new URL(urlConnexion(request.nextUrl.pathname + request.nextUrl.search), request.url));
  }

  // Session EFFECTIVE (fail-closed sur le rôle, cf. sessionDepuisPayload).
  let session = sessionDepuisPayload(payload);

  // ═══ VOIE DE SECOURS WEB RETIRÉE (décision d'Arno du 15/10/2026, audit point A) ═══
  // Une session ANONYME (sub=null : l'ancienne voie de secours) ne peut plus être émise ; un jeton de ce type encore en
  // circulation (≤ 8 h) est traité comme une ABSENCE de session. Le secours passe par `npm run admin:secours` sur le serveur.
  if (session.sub === null) {
    if (estApi) {
      return new NextResponse(null, { status: 401 });
    }
    return NextResponse.redirect(new URL(urlConnexion(request.nextUrl.pathname + request.nextUrl.search), request.url));
  }

  // ═══ RELECTURE DU COMPTE EN BASE (audit points 4 et 5, 15/10/2026) ═══
  // Le jeton n'est plus seul juge : compte absent/désactivé, mot de passe changé (empreinte), session révoquée (version)
  // → session refusée et cookie effacé ; droits EFFECTIFS = jeton ∩ base (un retrait vaut à la requête suivante). Base
  // injoignable → 503 : on ne laisse pas entrer « faute de mieux ». Une requête indexée par clé primaire. Cf. etatSession.ts.
  let etat: EtatCompte | null;
  try {
    etat = await lireEtatCompte(session.sub);
  } catch {
    return new NextResponse(null, { status: 503 });
  }
  const verdict = verdictSession(payload, session, etat);
  if (!verdict.valide) {
    const refus = estApi
      ? new NextResponse(null, { status: 401 })
      : NextResponse.redirect(new URL(urlConnexion(request.nextUrl.pathname + request.nextUrl.search), request.url));
    refus.cookies.set(NOM_COOKIE, '', { ...optionsEffacementCookie(), maxAge: 0 }); // production : `Secure` exigé pour effacer un cookie `__Host-`
    return refus;
  }
  session = { ...session, role: verdict.role, perms: verdict.perms };

  // ═══ DROITS ACTUELS, SANS RECONNEXION (Arno, 21/10/2026) ═══
  // Le rôle et les droits viennent de la BASE (verdictSession). S'ils diffèrent de ceux du jeton (permission ajoutée ou retirée,
  // promotion), le jeton est RÉÉMIS avec les droits actuels — même compte, même session (jti), même expiration : il est
  // transmis à la page de CETTE requête (menu, tuiles et pages qui lisent le cookie) et renvoyé au navigateur.
  let jetonFrais: string | null = null;
  if (droitsDifferents(payload, verdict.role, verdict.perms)) {
    try {
      jetonFrais = await reemettreJeton(payload, verdict.role, verdict.perms);
    } catch {
      jetonFrais = null; // jamais bloquant : les gardes ci-dessous décident déjà avec les droits de la base
    }
  }
  const avecJeton = <T extends NextResponse>(res: T): T => {
    if (jetonFrais !== null) {
      const reste = typeof payload.exp === 'number' ? Math.max(0, payload.exp - Math.floor(Date.now() / 1000)) : undefined;
      res.cookies.set(NOM_COOKIE, jetonFrais, { ...optionsCookie(cookieSecurise(request.headers)), ...(reste === undefined ? {} : { maxAge: reste }) });
    }
    return res;
  };
  const suivre = (): NextResponse => {
    if (jetonFrais === null) return NextResponse.next();
    const entetes = new Headers(request.headers);
    const autres = (request.headers.get('cookie') ?? '').split(';').map((x) => x.trim()).filter((x) => x !== '' && !x.startsWith(`${NOM_COOKIE}=`));
    entetes.set('cookie', [...autres, `${NOM_COOKIE}=${jetonFrais}`].join('; '));
    return avecJeton(NextResponse.next({ request: { headers: entetes } }));
  };

  // ═══ ENFORCEMENT PREMIÈRE CONNEXION (M3-4 Lot B) ═══
  // TANT QUE doitChanger : tout l'admin est bloqué SAUF la page/route de changement (whitelist EXACTE ci-dessus ;
  // la déconnexion est déjà passée en whitelist publique). Placé EN AMONT de la table chemin→permission ET du défaut
  // fail-closed → l'enforcement ne dépend d'AUCUN des deux : même un chemin par ailleurs autorisé (déclaré,
  // authentifié-seul ou rôle admin) est d'abord intercepté ici par le drapeau. sub=null (voie de secours) a
  // `doitChanger=false` forcé (session.ts) → jamais concerné.
  if (session.doitChanger && !CHEMINS_CHANGEMENT_MDP.has(pathname)) {
    if (estApi) {
      return avecJeton(NextResponse.json({ erreur: 'CHANGEMENT_REQUIS' }, { status: 403 }));
    }
    return avecJeton(NextResponse.redirect(new URL('/admin/compte/mot-de-passe', request.url), 302));
  }

  // ═══ 🔴 LOT P — OBSERVATEUR : toute écriture de l'admin refusée, quel que soit le module (statut relu en base ci-dessus) ═══
  if (estApi && ecritureRefuseeObservateur(etat?.statut ?? null, request.method, pathname)) {
    return avecJeton(NextResponse.json({ erreur: 'LECTURE_SEULE', etat: 'refus', motif: MOTIF_LECTURE_SEULE }, { status: 403 }));
  }

  // ═══ SURFACE RÉSERVÉE AU RÔLE administrateur EN DUR ═══
  // Tuile « Administratif » (/comptes, M3-4 Lot C) : réservée au RÔLE, pas à une permission de module (🔴 D37 : l'audit a désormais
  // sa case, dans la table chemin→permission). En amont de cette table. Collaborateur → 403 (API) / redirection accueil (page).
  if (estAdministratif(pathname) && session.role !== 'administrateur') {
    if (estApi) {
      return avecJeton(new NextResponse(null, { status: 403 }));
    }
    return avecJeton(NextResponse.redirect(new URL('/admin', request.url)));
  }

  const requise = permissionRequise(pathname);

  // Route de module DÉCLARÉE : la permission est exigée. Administrateur → `permsToutes` → passe. Collaborateur
  // sans la permission → 403 (API) / redirection accueil (page, l'utilisateur EST authentifié — pas le login).
  if (requise !== null) {
    if (!session.perms[requise]) {
      if (estApi) {
        return avecJeton(new NextResponse(null, { status: 403 }));
      }
      return avecJeton(NextResponse.redirect(new URL('/admin', request.url)));
    }
    return suivre();
  }

  // ═══ DÉFAUT FAIL-CLOSED (durcissement — remplace l'ancien fail-open `return null`) ═══
  // Chemin sous le matcher mais NON déclaré dans PERMISSIONS. Autorisé UNIQUEMENT si :
  //  - rôle administrateur (accès total, inchangé — inclut la voie de secours sub=null) ; OU
  //  - chemin explicitement AUTHENTIFIÉ-SEUL (accueil, sonde, self-service mot de passe).
  // Tout le reste (route/page inconnue — typiquement un futur endpoint ajouté SANS déclaration) → REFUSÉ. Ferme
  // le foot-gun : une route non listée n'est plus accessible à un collaborateur du seul fait qu'il est authentifié.
  // Les gardes internes (garde.ts) restent en place en aval : défense en profondeur, deux barrières indépendantes.
  if (session.role === 'administrateur') return suivre();
  if (CHEMINS_AUTHENTIFIE_SEUL.has(pathname)) return suivre();
  if (estApi) {
    return avecJeton(new NextResponse(null, { status: 403 }));
  }
  return avecJeton(NextResponse.redirect(new URL('/admin', request.url)));
}

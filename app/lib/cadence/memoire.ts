import { sujetVisiteur, SUJET_PARTAGE } from './ip';

/**
 * ══ 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — UN RYTHME MAXIMUM SUR LES ROUTES PUBLIQUES QUI N'EN AVAIENT AUCUN ═══════════════════════════════
 *
 * Seules l'analyse (`/api/analyse`) et la création de compte étaient limitées (`limiteur.ts`, compteurs en base). Tout le reste du parcours
 * public répondait sans compter : enregistrement d'un internaute, émission d'un certificat (calcul complet, PDF, mail), dépôt d'une photo,
 * lectures de carte, analyse de la photo par l'IA (payante). Une seule machine pouvait ainsi faire partir des mails en série depuis la boîte
 * de l'agence, épuiser la série des certificats, remplir la base ou gonfler la facture d'IA.
 *
 * ICI : des fenêtres glissantes EN MÉMOIRE du processus (rien n'est écrit en base, aucune migration ; le serveur de production est un seul
 * processus). Deux compteurs par action :
 *   · PAR ADRESSE — seulement quand l'adresse du visiteur est établie de façon sûre (`CADENCE_ENTETE_IP`, cf. `ip.ts`) : sans elle, tous les
 *     visiteurs partageraient un seul compteur et se bloqueraient les uns les autres ;
 *   · GLOBAL — un plafond large pour l'ensemble des visiteurs, qui borne l'abus venu de nombreuses adresses (et le cas « adresse inconnue »).
 * Les seuils sont très au-dessus d'un usage humain (une analyse demande une à deux minutes). Au-delà : 429 et `Retry-After`.
 * Sous les épreuves, la limite est inerte (les suites appellent les routes en rafale) sauf `SVAV_CADENCE_EPREUVE=1`.
 */

export interface Fenetre { maximum: number; secondes: number }
export interface RegleCadence { parAdresse: Fenetre; global: Fenetre }

export const REGLES_CADENCE = {
  /** Enregistrement d'un internaute et complétion de son dossier (`/api/internaute`, `/api/internaute/completion`). */
  ingestion: { parAdresse: { maximum: 12, secondes: 600 }, global: { maximum: 300, secondes: 3600 } },
  /** Émission d'un certificat (`/api/certificat`) : calcul complet, PDF, numéro de série, mail. */
  emission: { parAdresse: { maximum: 8, secondes: 600 }, global: { maximum: 120, secondes: 3600 } },
  /** Dépôt de la photo d'un projet (`/api/internaute/photo`). */
  photo: { parAdresse: { maximum: 20, secondes: 600 }, global: { maximum: 600, secondes: 3600 } },
  /** Analyse de la photo par l'IA (`/api/analyse-photo`) : payante, deux calculs complets. */
  analyse_photo: { parAdresse: { maximum: 8, secondes: 600 }, global: { maximum: 240, secondes: 3600 } },
  /** Lectures de carte du parcours (`/api/origine` à chaque déplacement du repère, `/api/adresses-proches`). */
  carte: { parAdresse: { maximum: 240, secondes: 60 }, global: { maximum: 6000, secondes: 60 } },
  /** Connexion et « mot de passe oublié » d'un internaute : par ADRESSE, en plus de la limite par e-mail qui existait. */
  connexion_internaute: { parAdresse: { maximum: 30, secondes: 900 }, global: { maximum: 3000, secondes: 900 } },
  /** Liens publics de l'admin sans session : activation d'un compte, « mot de passe oublié », nouveau mot de passe. */
  lien_admin: { parAdresse: { maximum: 20, secondes: 900 }, global: { maximum: 600, secondes: 900 } },
} as const satisfies Record<string, RegleCadence>;
export type ActionMemoire = keyof typeof REGLES_CADENCE;

/** Au-delà, la mémoire des compteurs est vidée d'un coup (la limite se rouvre un instant : jamais une fuite de mémoire). */
export const CLES_MAX = 20_000;
const fenetres = new Map<string, number[]>();

/** Combien de secondes avant que la plus ancienne action de la fenêtre en sorte ; 0 si la fenêtre n'est pas pleine. Ne compte rien. */
function attente(cle: string, f: Fenetre, maintenant: number): number {
  const vivantes = fenetres.get(cle);
  if (vivantes === undefined) return 0;
  // Les instants sont rangés dans l'ordre : on retire du début ceux qui sont sortis de la fenêtre.
  const limite = maintenant - f.secondes * 1000;
  let sortis = 0;
  while (sortis < vivantes.length && vivantes[sortis] <= limite) sortis++;
  if (sortis > 0) vivantes.splice(0, sortis);
  if (vivantes.length === 0) { fenetres.delete(cle); return 0; }
  if (vivantes.length < f.maximum) return 0;
  return Math.max(1, Math.ceil((vivantes[0] + f.secondes * 1000 - maintenant) / 1000));
}

function noter(cle: string, maintenant: number): void {
  if (fenetres.size > CLES_MAX) fenetres.clear();
  const l = fenetres.get(cle) ?? [];
  l.push(maintenant);
  fenetres.set(cle, l);
}

export type VerdictMemoire = { autorise: true } | { autorise: false; retryApresS: number };

/**
 * Vérifie le rythme pour une action et un visiteur, et COMPTE l'action si elle est autorisée. `sujet` : l'adresse du visiteur, ou
 * `SUJET_PARTAGE` quand elle n'est pas établie (seul le plafond global s'applique alors). Une action refusée n'est comptée nulle part :
 * un visiteur bloqué ne consomme pas le plafond de tous.
 */
export function verifierRythme(action: ActionMemoire, sujet: string, maintenant: number = Date.now()): VerdictMemoire {
  const regle: RegleCadence = REGLES_CADENCE[action];
  const cleGlobale = `${action}|*`;
  const cleAdresse = sujet === SUJET_PARTAGE ? null : `${action}|${sujet}`;
  const parAdresse = cleAdresse === null ? 0 : attente(cleAdresse, regle.parAdresse, maintenant);
  if (parAdresse > 0) return { autorise: false, retryApresS: parAdresse };
  const global = attente(cleGlobale, regle.global, maintenant);
  if (global > 0) return { autorise: false, retryApresS: global };
  if (cleAdresse !== null) noter(cleAdresse, maintenant);
  noter(cleGlobale, maintenant);
  return { autorise: true };
}

/** Sous les épreuves, la limite des ROUTES est inerte, sauf demande explicite (`SVAV_CADENCE_EPREUVE=1`). */
const inerte = (env: Record<string, string | undefined> = process.env): boolean =>
  (env.VITEST !== undefined || env.NODE_ENV === 'test') && env.SVAV_CADENCE_EPREUVE !== '1';

/**
 * Pour une route : `null` si la requête peut continuer, sinon la réponse 429 à rendre telle quelle (même forme que le 429 de
 * `/api/analyse` : `code: 'cadence_depassee'`, `Retry-After`).
 */
export function refusDeRythme(action: ActionMemoire, requete: Request, maintenant: number = Date.now()): Response | null {
  if (inerte()) return null;
  const v = verifierRythme(action, sujetVisiteur(requete), maintenant);
  if (v.autorise) return null;
  return Response.json(
    { ok: false, code: 'cadence_depassee', erreur: 'Trop de demandes en peu de temps. Réessayez dans un instant.' },
    { status: 429, headers: { 'Retry-After': String(v.retryApresS), 'Cache-Control': 'no-store' } },
  );
}

/** Pour les épreuves : oublier tous les compteurs. */
export function oublierRythmes(): void {
  fenetres.clear();
}

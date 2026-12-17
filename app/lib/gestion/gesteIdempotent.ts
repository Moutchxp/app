/**
 * ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR GESTE POUR LES MAILS DE SERVICE — MODULE PUR, sans aucun import ══════════════════════════════════════
 *
 * « Je préfère avoir des petits trous sur les relèves que sur les envois mails. » Puis : « les écrans qui déclenchent un mail de service
 * (complément propriétaire, relance d'invitation, décompte, …) reçoivent une clé unique PAR CLIC, transmise au serveur et gardée par la même garde
 * d'idempotence que le composeur. Ils reprennent alors automatiquement comme le composeur (5 s, 15 s, 30 s, puis toutes les 30 s pendant 10 min,
 * « Envoi en attente — il partira automatiquement », « Réessayer maintenant »). Un nouveau clic volontaire = une nouvelle clé. »
 *
 * CE QUE CE MODULE DÉCIDE, et rien d'autre :
 *   · la FORME d'une clé (8 à 100 caractères, comme la route d'envoi du composeur), et comment l'écran en fabrique une neuve à chaque clic ;
 *   · ce que le serveur fait d'une clé DÉJÀ reçue : rejouer la réponse de la première fois si le geste est fini, attendre un peu s'il est encore
 *     en cours (la première requête n'a pas fini — la reprise de l'écran est partie 5 s après une coupure qui n'a coupé que la réponse), ou le dire
 *     s'il n'a jamais fini (serveur arrêté au milieu : on ne rejoue PAS à l'aveugle, on demande de vérifier) ;
 *   · les réponses et les motifs de ces trois cas.
 * La garde elle-même (la ligne posée AVANT le geste, `ON CONFLICT DO NOTHING`, la réponse posée à la fin) est dans `gesteIdempotentRepo.ts`,
 * sur la table de la migration 573. ⚠️ CE MODULE EST CHARGÉ PAR LE NAVIGATEUR ET PAR LE SERVEUR : il n'importe rien.
 */

/** La clé fait 8 caractères au moins, 100 au plus : exactement la règle de la route d'envoi du composeur (`envois/route-logique.ts`). */
export const CLE_GESTE_MIN = 8;
export const CLE_GESTE_MAX = 100;
/** Une clé déjà reçue dont le geste est encore en cours : on attend sa fin jusqu'à 12 s, par pas de 250 ms, avant de dire « déjà en cours ». */
export const ATTENTE_GESTE_EN_VOL_MS = 12_000;
export const PAS_ATTENTE_GESTE_MS = 250;
/** Un geste commencé il y a plus de 5 minutes et jamais fini : le serveur s'est arrêté au milieu. On ne rejoue pas, on le dit. */
export const GESTE_ABANDONNE_APRES_MS = 5 * 60_000;

/** La clé reçue dans un corps de requête, relue STRICTEMENT : une chaîne de 8 à 100 caractères (hors blancs des bords), sinon `null`. PUR. */
export function cleGesteRecue(brut: unknown): string | null {
  if (typeof brut !== 'string') return null;
  const cle = brut.trim();
  if (cle.length < CLE_GESTE_MIN || cle.length > CLE_GESTE_MAX) return null;
  return cle;
}

function aleaParDefaut(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c !== undefined && typeof c.randomUUID === 'function') return c.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * UNE CLÉ NEUVE, pour UN clic : « <préfixe>-<instant en base 36>-<aléa> ». Le préfixe dit le geste (lettres, chiffres, tirets ; 40 caractères au
 * plus) ; l'instant et l'aléa rendent deux clics distincts, même au même instant. Toujours entre 8 et 100 caractères. PUR hormis l'aléa et l'horloge,
 * injectables pour les épreuves.
 */
export function nouvelleCleGeste(prefixe: string, alea: () => string = aleaParDefaut, maintenant: () => number = Date.now): string {
  const p = prefixe.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'geste';
  const a = alea().replace(/[^a-z0-9]/gi, '').slice(0, 32) || 'x';
  const cle = `${p}-${Math.max(0, Math.floor(maintenant())).toString(36)}-${a}`;
  return cle.length < CLE_GESTE_MIN ? cle.padEnd(CLE_GESTE_MIN, '0') : cle.slice(0, CLE_GESTE_MAX);
}

/** Ce qu'un geste rend : le statut HTTP et le corps JSON que l'écran lira. */
export interface ReponseGeste { statut: number; corps: unknown }

export type DecisionGesteExistant = 'rejouer' | 'attendre' | 'abandonne';

const instant = (x: string | Date): number => (x instanceof Date ? x.getTime() : Date.parse(x));

/**
 * UNE CLÉ DÉJÀ REÇUE : le geste est fini → `rejouer` sa réponse ; en cours depuis moins de `GESTE_ABANDONNE_APRES_MS` → `attendre` qu'il finisse ;
 * commencé plus tôt et jamais fini → `abandonne` (serveur arrêté au milieu). Une date de création illisible compte comme abandonnée : on ne rejoue
 * jamais à l'aveugle. PUR.
 */
export function decisionGesteExistant(x: { finiLe: string | Date | null; creeLe: string | Date }, maintenant: Date): DecisionGesteExistant {
  if (x.finiLe !== null) return 'rejouer';
  const cree = instant(x.creeLe);
  if (Number.isNaN(cree)) return 'abandonne';
  return maintenant.getTime() - cree >= GESTE_ABANDONNE_APRES_MS ? 'abandonne' : 'attendre';
}

/** La réponse de la première fois, rejouée : un objet reçoit `deja: true` (l'écran peut le dire) ; tout autre corps est rendu tel quel. PUR. */
export function reponseRejouee(corps: unknown): unknown {
  if (typeof corps !== 'object' || corps === null || Array.isArray(corps)) return corps;
  return { ...(corps as Record<string, unknown>), deja: true };
}

export const MOTIF_GESTE_EN_COURS = 'Ce geste est déjà en cours de traitement : la première demande n’a pas encore répondu. Attendez quelques secondes, puis relisez la page avant de recommencer.';
export const MOTIF_GESTE_ABANDONNE = 'Une tentative précédente de ce geste a été interrompue (serveur redémarré ?) : vérifiez dans l’historique si le mail est parti avant de recommencer.';
export const MOTIF_GESTE_INTERROMPU = 'Ce geste a rencontré une erreur la première fois : vérifiez dans l’historique si le mail est parti avant de recommencer.';

/** Les réponses des trois cas où l'on ne rejoue pas : un refus (409) qui porte son code, dans la forme `{ etat, motif }` des routes de la Location. PUR. */
export const reponseGesteEnCours = (): ReponseGeste => ({ statut: 409, corps: { etat: 'refus', motif: MOTIF_GESTE_EN_COURS, code: 'geste_en_cours' } });
export const reponseGesteAbandonne = (): ReponseGeste => ({ statut: 409, corps: { etat: 'refus', motif: MOTIF_GESTE_ABANDONNE, code: 'geste_abandonne' } });
/** Posée sur la ligne quand le geste a JETÉ : la clé n'est pas laissée « en cours » pour toujours, et une reprise ne rejoue pas l'erreur à l'aveugle. */
export const reponseGesteInterrompu = (): ReponseGeste => ({ statut: 503, corps: { etat: 'erreur', message: MOTIF_GESTE_INTERROMPU, code: 'geste_interrompu' } });

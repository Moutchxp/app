/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — LE JETON ET LE CONTRE-CSRF (Arno, 05/12/2026 ; docs/COMPLEMENT_PROPRIETAIRE.md § 5) ════════════════════
 *
 * Le jeton : 32 octets aléatoires (256 bits, `crypto.randomBytes`), écrits en base64url (43 caractères). Il n'existe en clair que dans le
 * mail ; la base n'en garde que l'EMPREINTE SHA-256. Un jeton dont la FORME est fausse n'atteint jamais la base.
 *
 * Le contre-CSRF : un champ caché signé (HMAC-SHA-256 de l'empreinte et de l'heure d'affichage), valable 2 heures, vérifié en temps
 * constant. La clé est dérivée de `GESTION_JETON_CLE` avec une étiquette propre (jamais la clé elle-même).
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { lireCle } from '../../gestion/coffre';

/** La forme exacte d'un jeton : 43 caractères base64url (32 octets). */
export const FORME_JETON = /^[A-Za-z0-9_-]{43}$/;
/**
 * 🔴🔴 (Arno, 17/12/2026) « il ne faudrait pas de durée limite de vie du lien » : un lien n'a PLUS d'échéance. Il sert tant que le propriétaire n'a pas cliqué
 * « Envoyer » (sa réponse ferme tous les liens de la demande : usage unique) et que la demande est en cours. La colonne `expire_le` (NOT NULL, plus lue depuis
 * la migration 574) reçoit « infinity » : même les fonctions publiques d'avant la 574 ne refusent jamais un lien créé ainsi. CE QU'IL Y AVAIT : 30 jours après
 * le mail (`VALIDITE_JOURS`).
 */
export const SQL_SANS_ECHEANCE = `'infinity'::timestamptz`;
/** La validité d'une page affichée : au-delà, l'envoi est refusé (la page se recharge). */
export const CSRF_DUREE_MS = 2 * 60 * 60 * 1000;

export function genererJeton(alea: (n: number) => Buffer = randomBytes): { jeton: string; empreinte: Buffer } {
  const brut = alea(32);
  if (brut.length !== 32) throw new Error('jeton : aléa de 32 octets exigé');
  const jeton = brut.toString('base64url');
  return { jeton, empreinte: createHash('sha256').update(jeton, 'utf8').digest() };
}

/** L'empreinte d'un jeton reçu, ou `null` si sa forme est fausse (il n'atteint alors pas la base). */
export function empreinteDe(jeton: unknown): Buffer | null {
  if (typeof jeton !== 'string' || !FORME_JETON.test(jeton)) return null;
  return createHash('sha256').update(jeton, 'utf8').digest();
}

/** Égalité de deux tampons en temps constant (longueurs différentes : faux, sans comparaison partielle). */
export function egaux(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function cleCsrf(env: Record<string, string | undefined>): Buffer {
  return createHmac('sha256', lireCle(env)).update('svav-complement-csrf-v1').digest();
}

/** Le champ caché d'une page affichée : « <heure en ms>.<hmac hex> ». */
export function signerCsrf(empreinte: Buffer, maintenant: number, env: Record<string, string | undefined> = process.env): string {
  const t = String(Math.floor(maintenant));
  const h = createHmac('sha256', cleCsrf(env)).update(empreinte).update('|').update(t).digest('hex');
  return `${t}.${h}`;
}

/** Vrai : le champ caché a été signé par nous, pour CE jeton, il y a moins de 2 heures. Jamais d'exception. */
export function verifierCsrf(empreinte: Buffer, valeur: unknown, maintenant: number, env: Record<string, string | undefined> = process.env): boolean {
  if (typeof valeur !== 'string' || !/^\d{10,16}\.[0-9a-f]{64}$/.test(valeur)) return false;
  const [t, h] = valeur.split('.') as [string, string];
  const age = maintenant - Number(t);
  if (!(age >= 0 && age <= CSRF_DUREE_MS)) return false;
  try {
    const attendu = createHmac('sha256', cleCsrf(env)).update(empreinte).update('|').update(t).digest();
    return egaux(attendu, Buffer.from(h, 'hex'));
  } catch {
    return false;
  }
}

/* ══ 🔴🔴 L'ADRESSE CHOISIE DANS LES SUGGESTIONS (Arno, 05/12/2026) ══════════════════════════════════════════════════════════════════════════════
   Chaque suggestion du relais d'adresse porte une SIGNATURE (HMAC-SHA-256 de l'empreinte du jeton et des trois parties de l'adresse, telles que la
   Base Adresse Nationale les rend). Le serveur n'accepte une adresse que si sa signature est la sienne : une saisie libre (ou retouchée après le choix)
   est refusée côté serveur, pas seulement à l'écran. */
function cleAdresse(env: Record<string, string | undefined>): Buffer {
  return createHmac('sha256', lireCle(env)).update('svav-complement-adresse-v1').digest();
}
const corpsAdresse = (a: { voie: string; codePostal: string; commune: string }): string => [a.voie, a.codePostal, a.commune].map((x) => x.trim()).join('\u0001');

export function signerAdresse(empreinte: Buffer, a: { voie: string; codePostal: string; commune: string }, env: Record<string, string | undefined> = process.env): string {
  return createHmac('sha256', cleAdresse(env)).update(empreinte).update('|').update(corpsAdresse(a), 'utf8').digest('hex');
}

export function verifierAdresse(empreinte: Buffer, a: { voie: string; codePostal: string; commune: string }, signature: unknown, env: Record<string, string | undefined> = process.env): boolean {
  if (typeof signature !== 'string' || !/^[0-9a-f]{64}$/.test(signature)) return false;
  try {
    return egaux(Buffer.from(signerAdresse(empreinte, a, env), 'hex'), Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}

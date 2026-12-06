import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import type { LookupFunction } from 'node:net';
import { DELAI_MS, REDIRECTIONS_MAX, TAILLE_MAX_IMAGE, estIpPrivee, formeDAdresseIp, refusDeLAdresse, typeImageAcceptable } from './relaisImage';

/**
 * LOT ETOILE-ET-SIGNATURE — ALLER CHERCHER UNE IMAGE, AVEC LES VERROUS. Le seul endroit du module qui appelle une
 * adresse venue d'ailleurs.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 CE CODE ÉTAIT DANS LA ROUTE `/messages/[id]/image` (lot LECTURE-HTML-FIL-TROMBONE). Il est SORTI ici parce
 * qu'un second appelant en a besoin — les images de la signature Gmail — et qu'une seconde copie des verrous est
 * une seconde chance de n'en corriger qu'une. Rien n'a changé dans les règles : elles sont recopiées mot pour mot,
 * avec leurs raisons.
 *
 * ① L'ADRESSE EST VÉRIFIÉE AVANT CHAQUE APPEL (`refusDeLAdresse`) : pas de boucle locale, pas de réseau privé, pas
 *    de service de métadonnées d'hébergeur, pas de protocole exotique. C'est la faille SSRF, et elle ne s'ouvre pas
 *    « juste pour des images ».
 *
 * ①bis 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat E3 du 13/11/2026) — LE NOM EST RÉSOLU, ET C'EST L'ADRESSE
 *    OBTENUE QUI EST VÉRIFIÉE PUIS APPELÉE. Vérifier le seul TEXTE de l'adresse ne suffisait pas : il suffit à un
 *    expéditeur de posséder un nom de domaine qui désigne `127.0.0.1` (ou le réseau privé) pour que notre serveur
 *    interroge ses propres services en ouvrant son mail. Désormais :
 *      · le nom est résolu ICI (`resoudre`) ; si UNE SEULE des adresses obtenues est interne, tout est refusé ;
 *      · la connexion part vers les adresses VÉRIFIÉES et elles seules (`lookup` imposé à la requête) : le nom n'est
 *        jamais résolu une seconde fois — un DNS qui répondrait « public » puis « 127.0.0.1 » n'y gagne rien ;
 *      · le nom garde sa place dans l'en-tête `Host` et dans le certificat TLS vérifié (rien n'est affaibli).
 *
 * ② LES REDIRECTIONS SONT SUIVIES UNE PAR UNE, EN REVÉRIFIANT CHACUNE (texte ET résolution). Une adresse publique
 *    qui redirige vers `127.0.0.1` est le contournement classique : la requête ne suit jamais une redirection seule.
 *
 * ③ SEULES DES IMAGES, ET JAMAIS UN SVG (`typeImageAcceptable`) : un SVG est un DOCUMENT, avec script et feuille
 *    de style. Le servir depuis notre domaine reviendrait à laisser quelqu'un poser du code dans notre page.
 *
 * ④ LA TAILLE EST RELUE SUR LES OCTETS REÇUS, jamais crue sur parole : un serveur peut mentir sur son
 *    `Content-Length`, ou n'en donner aucun. La lecture s'ARRÊTE dès que la limite est dépassée.
 *
 * 🔒 AUCUNE IDENTITÉ N'EST ENVOYÉE (aucun cookie, aucun en-tête d'autorisation). Mesuré le 29/09/2026 sur
 * les images de la signature de gestion@ : NUES elles répondent 200 (image/png, 1 933 / 835 / 1 600 octets) ;
 * avec un jeton Google, elles répondent 403. Envoyer notre jeton serait donc à la fois inutile, cassant, et une
 * fuite d'identifiant vers un hôte qui n'a aucune raison de le voir.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

export interface ImageRapportee {
  corps: ArrayBuffer;
  /** Le type MIME, sans paramètre (`image/png`, jamais `image/png; charset=binary`). */
  type: string;
}

/** Une adresse IP obtenue pour un nom (ou l'adresse littérale elle-même). */
export interface AdresseResolue { address: string; family: number }

/** Ce que le serveur d'en face a répondu. `corps` est `null` quand il dépasse la taille permise (lecture interrompue). */
export interface ReponseDistante { statut: number; entetes: Record<string, string | undefined>; corps: Buffer | null }

/** Les deux gestes qui touchent le réseau, injectables pour les épreuves. */
export interface DepsRelais {
  /** TOUTES les adresses qu'un nom désigne. Lève si le nom ne se résout pas. */
  resoudre: (hote: string) => Promise<AdresseResolue[]>;
  /** UNE requête GET, sans suivre de redirection, connectée aux SEULES adresses données. Lève en cas d'échec réseau. */
  demander: (url: URL, adresses: readonly AdresseResolue[], delaiMs: number, tailleMax: number) => Promise<ReponseDistante>;
}

const sansCrochets = (hote: string): string => hote.replace(/^\[|\]$/g, '');

async function resoudreReel(hote: string): Promise<AdresseResolue[]> {
  return (await lookup(hote, { all: true, verbatim: true })).map((a) => ({ address: a.address, family: a.family }));
}

/**
 * Une requête GET dont la CONNEXION est imposée : quel que soit le nom, le socket s'ouvre vers une des adresses vérifiées.
 * Aucune connexion n'est gardée (`agent: false`) : une connexion réutilisée pourrait viser une adresse vérifiée pour un
 * autre nom.
 */
function demanderReel(url: URL, adresses: readonly AdresseResolue[], delaiMs: number, tailleMax: number): Promise<ReponseDistante> {
  return new Promise<ReponseDistante>((resolve, reject) => {
    const imposer = ((_hote: string, options: unknown, rappel?: unknown) => {
      const cb = (typeof options === 'function' ? options : rappel) as (e: Error | null, a?: unknown, f?: number) => void;
      const tout = typeof options === 'object' && options !== null && (options as { all?: boolean }).all === true;
      // IPv4 d'abord : un serveur sans route IPv6 ne doit pas échouer sur une image qui a les deux
      const triees = [...adresses].sort((x, y) => x.family - y.family);
      if (tout) cb(null, triees.map((a) => ({ address: a.address, family: a.family })));
      else cb(null, triees[0].address, triees[0].family);
    }) as unknown as LookupFunction;
    let fini = false;
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const rendre = (f: () => void): void => { if (!fini) { fini = true; clearTimeout(minuteur); f(); } };
    const client = url.protocol === 'https:' ? https : http;
    const req = client.request({
      protocol: url.protocol,
      hostname: sansCrochets(url.hostname),
      ...(url.port !== '' ? { port: Number(url.port) } : {}),
      path: `${url.pathname}${url.search}`,
      method: 'GET',
      headers: { Accept: 'image/*', 'Accept-Encoding': 'identity', 'User-Agent': 'node' },
      lookup: imposer,
      agent: false,
    }, (res) => {
      const entetes: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(res.headers)) entetes[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
      const statut = res.statusCode ?? 0;
      // Une redirection, un refus : le corps ne nous intéresse pas — on ne le lit pas.
      if (statut < 200 || statut >= 300) {
        res.destroy();
        rendre(() => resolve({ statut, entetes, corps: Buffer.alloc(0) }));
        return;
      }
      const morceaux: Buffer[] = [];
      let total = 0;
      res.on('data', (m: Buffer) => {
        total += m.length;
        if (total > tailleMax) {
          res.destroy();
          rendre(() => resolve({ statut, entetes, corps: null }));
          return;
        }
        morceaux.push(m);
      });
      res.on('end', () => rendre(() => resolve({ statut, entetes, corps: Buffer.concat(morceaux) })));
      res.on('error', (e) => rendre(() => reject(e)));
      res.on('close', () => rendre(() => reject(new Error('réponse interrompue')))); // après « end », `rendre` ne fait plus rien
    });
    // Le temps accordé vaut pour TOUT l'échange (connexion, en-têtes, corps) : un serveur qui égrène ses octets n'occupe pas le nôtre.
    minuteur = setTimeout(() => { rendre(() => reject(new Error('délai dépassé'))); req.destroy(new Error('délai dépassé')); }, delaiMs);
    req.on('error', (e) => rendre(() => reject(e)));
    req.end();
  });
}

export const DEPS_RELAIS: DepsRelais = { resoudre: resoudreReel, demander: demanderReel };

/** `null` = refusée ou illisible, sans distinction — l'appelant ne doit rien pouvoir déduire de l'échec. */
export async function allerChercherImage(depart: string, deps: DepsRelais = DEPS_RELAIS): Promise<ImageRapportee | null> {
  let url = depart;
  for (let saut = 0; saut <= REDIRECTIONS_MAX; saut++) {
    const motif = refusDeLAdresse(url);
    if (motif !== null) {
      console.warn('[gestion/image] adresse refusée', { url: url.slice(0, 120), motif });
      return null;
    }
    const cible = new URL(url);
    const hote = sansCrochets(cible.hostname).replace(/\.$/, '');
    // 🔴 ①bis — le nom est résolu ICI ; une adresse littérale se désigne elle-même (déjà vérifiée par `refusDeLAdresse`).
    let adresses: AdresseResolue[];
    try {
      adresses = formeDAdresseIp(hote) ? [{ address: hote, family: hote.includes(':') ? 6 : 4 }] : await deps.resoudre(hote);
    } catch {
      return null; // un nom qui ne se résout pas : l'image ne s'affichera pas, et c'est tout
    }
    if (adresses.length === 0) return null;
    const interne = adresses.find((a) => estIpPrivee(a.address));
    if (interne !== undefined) {
      console.warn('[gestion/image] adresse refusée', { url: url.slice(0, 120), motif: `le nom désigne une adresse interne (${interne.address})` });
      return null;
    }
    const res = await deps.demander(cible, adresses, DELAI_MS, TAILLE_MAX_IMAGE);
    if (res.statut >= 300 && res.statut < 400) {
      const suite = res.entetes.location;
      if (suite === undefined || suite === '') return null;
      try { url = new URL(suite, url).toString(); } catch { return null; }
      continue;
    }
    if (res.statut < 200 || res.statut >= 300) return null;
    const type = res.entetes['content-type'] ?? null;
    if (!typeImageAcceptable(type)) return null;
    // Un contenu compressé ne serait pas une image lisible telle quelle (nous demandons « identity ») : on s'abstient.
    const encodage = (res.entetes['content-encoding'] ?? '').trim().toLowerCase();
    if (encodage !== '' && encodage !== 'identity') return null;
    const annoncee = Number(res.entetes['content-length'] ?? '0');
    if (annoncee > TAILLE_MAX_IMAGE) return null;
    if (res.corps === null || res.corps.byteLength > TAILLE_MAX_IMAGE) return null;
    const corps = new Uint8Array(res.corps.byteLength);
    corps.set(res.corps);
    return { corps: corps.buffer, type: (type ?? 'image/png').split(';')[0].trim() };
  }
  return null; // trop de redirections : on s'arrête plutôt que de tourner
}

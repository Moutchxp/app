/**
 * MODULE « GESTION » — LOT LECTURE-HTML-FIL-TROMBONE : CE QU'ON S'AUTORISE À ALLER CHERCHER. Module PUR.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴🔴 UN SERVEUR QUI VA CHERCHER UNE ADRESSE POUR VOUS EST UNE ARME, ET IL FAUT LA TENIR PAR LES DEUX BOUTS.
 *
 * La faille s'appelle SSRF : faire appeler par NOTRE serveur une adresse que lui seul peut joindre — la base de
 * données sur `localhost`, le stockage S3 sur `localhost:9000`, un service du réseau privé, le service de
 * métadonnées d'un hébergeur sur `169.254.169.254` — et lire la réponse. Un relais d'images qui accepterait une URL
 * en paramètre ouvrirait exactement cette porte.
 *
 * ═══ LES DEUX VERROUS, ET AUCUN NE SUFFIT SEUL ═══════════════════════════════════════════════════════════════════
 *
 * ① LA ROUTE NE PREND PAS D'ADRESSE. Elle prend un MESSAGE et un RANG (« la 3ᵉ image du mail 57185 ») et relit
 *    l'adresse dans le HTML que NOUS avons stocké. Rien de ce qu'un client envoie ne devient une adresse.
 *
 * ② ET L'ADRESSE AINSI OBTENUE EST QUAND MÊME VÉRIFIÉE (ce fichier). Parce que le HTML vient d'un mail, donc de
 *    quelqu'un d'extérieur : un expéditeur qui glisse `<img src="http://127.0.0.1:9000/…">` dans sa signature
 *    ferait, sans le second verrou, exactement ce que le premier interdit. Deux verrous, deux raisons.
 *
 * ⚠️ LA VÉRIFICATION SE REFAIT À CHAQUE REDIRECTION. Une adresse publique qui redirige vers `127.0.0.1` est le
 * contournement classique du premier contrôle : on ne suit donc pas les redirections en aveugle, on les suit UNE
 * PAR UNE en revérifiant chaque étape.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

/** Au-delà, ce n'est plus un logo de signature : on refuse plutôt que de faire transiter un fichier lourd. */
export const TAILLE_MAX_IMAGE = 5 * 1024 * 1024;
/** Le temps qu'on accorde au serveur d'en face. Passé ce délai, l'image ne s'affichera pas — et c'est tout. */
export const DELAI_MS = 6_000;
/** Combien de redirections on accepte de suivre, en revérifiant chacune. */
export const REDIRECTIONS_MAX = 3;

/**
 * ══ 🔴 CETTE ADRESSE EST-ELLE ALLABLE ? PUR. ═══════════════════════════════════════════════════════════════════
 *
 * Rend le motif du REFUS, ou `null` quand l'adresse est acceptable. Le motif est rendu plutôt qu'un booléen parce
 * qu'il finit dans le journal du serveur : « refusé » sans raison ne s'instruit pas six mois après.
 *
 * ⚠️ ON NE RÉSOUT PAS LE NOM DE DOMAINE ICI, et c'est délibéré : ce module est PUR. Le contrôle des adresses IP
 * littérales est fait ici (c'est la voie directe).
 *
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat E3 du 13/11/2026) — UN NOM DE DOMAINE EST DÉSORMAIS RÉSOLU PAR
 * L'APPELANT (`relaisImageReel.ts`) : chaque adresse que le nom désigne repasse par `estIpPrivee`, et la connexion se
 * fait vers l'adresse VÉRIFIÉE, jamais vers une seconde résolution du nom. Avant, « un nom public qui pointe vers
 * 127.0.0.1 » passait (il suffit d'un enregistrement DNS), et `http://[::ffff:127.0.0.1]:9000/` aussi (le navigateur
 * comme Node réécrivent cette adresse en `::ffff:7f00:1`, que l'ancien filtre ne lisait pas).
 */
export function refusDeLAdresse(brut: string): string | null {
  let u: URL;
  try {
    u = new URL(brut);
  } catch {
    return 'adresse illisible';
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return `protocole refusé (${u.protocol})`;
  // Une adresse d'image n'a aucune raison de porter un identifiant : il partirait vers l'hôte d'en face.
  if (u.username !== '' || u.password !== '') return 'identifiants dans l’adresse';
  const hote = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (hote === '') return 'hôte vide';
  if (hote === 'localhost' || hote.endsWith('.localhost') || hote.endsWith('.local') || hote.endsWith('.internal')) return 'hôte local';
  if (estIpPrivee(hote)) return `adresse privée (${hote})`;
  return null;
}

/** Les quatre octets d'une IPv4 pointée (« a.b.c.d », chacun ≤ 255), ou `null`. PUR. */
function octetsIpv4(h: string): [number, number, number, number] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (m === null) return null;
  const o = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])] as [number, number, number, number];
  return o.every((x) => x <= 255) ? o : null;
}

/** Une IPv4 qui ne désigne pas une machine publique d'internet. PUR. */
function ipv4Interne([a, b, c]: readonly number[]): boolean {
  if (a === 0 || a === 10 || a === 127) return true;          // « ce réseau », privé 10/8, boucle locale
  if (a === 100 && b >= 64 && b <= 127) return true;           // 100.64/10 — réseau partagé d'opérateur
  if (a === 169 && b === 254) return true;                     // lien local, dont les métadonnées d'hébergeur
  if (a === 172 && b >= 16 && b <= 31) return true;            // privé 172.16/12
  if (a === 192 && b === 168) return true;                     // privé 192.168/16
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // 192.0.0/24 (protocoles), 192.0.2/24 (documentation)
  if (a === 198 && (b === 18 || b === 19)) return true;        // 198.18/15 — bancs d'essai
  if (a === 198 && b === 51 && c === 100) return true;         // documentation
  if (a === 203 && b === 0 && c === 113) return true;          // documentation
  if (a >= 224) return true;                                   // multidiffusion, réservé, diffusion
  return false;
}

/**
 * Les 8 mots de 16 bits d'une IPv6 écrite en texte (« :: » et suffixe IPv4 pointé compris), ou `null` si le texte n'en
 * est pas une. Un identifiant de zone (« %eth0 ») n'est pas lu ici : `estIpPrivee` le refuse avant. PUR.
 */
export function motsIpv6(texte: string): number[] | null {
  const h = texte.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h.includes(':') || !/^[0-9a-f:.]+$/.test(h)) return null;
  const parties = h.split('::');
  if (parties.length > 2) return null;
  const lire = (s: string, suffixeV4: boolean): number[] | null => {
    if (s === '') return [];
    const mots: number[] = [];
    const groupes = s.split(':');
    for (let i = 0; i < groupes.length; i++) {
      const g = groupes[i];
      if (g.includes('.')) {
        if (!suffixeV4 || i !== groupes.length - 1) return null; // l'IPv4 pointée ne peut être que le tout dernier groupe
        const o = octetsIpv4(g);
        if (o === null) return null;
        mots.push((o[0] << 8) | o[1], (o[2] << 8) | o[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
        mots.push(parseInt(g, 16));
      }
    }
    return mots;
  };
  if (parties.length === 1) {
    const tout = lire(parties[0], true);
    return tout !== null && tout.length === 8 ? tout : null;
  }
  const tete = lire(parties[0], false);
  const queue = lire(parties[1], true);
  if (tete === null || queue === null) return null;
  const manquants = 8 - tete.length - queue.length;
  if (manquants < 1) return null; // « :: » tient lieu d'au moins un mot nul
  return [...tete, ...new Array<number>(manquants).fill(0), ...queue];
}

/** Une IPv6 qui ne désigne pas une machine publique d'internet — y compris quand elle PORTE une IPv4 interne. PUR. */
function ipv6Interne(m: readonly number[]): boolean {
  const v4 = (haut: number, bas: number): number[] => [haut >> 8, haut & 0xff, bas >> 8, bas & 0xff];
  const nuls = (de: number, a: number): boolean => m.slice(de, a).every((x) => x === 0);
  if (nuls(0, 5)) {
    if (m[5] === 0) return true;                                // ::/96 — « :: », « ::1 », IPv4 « compatible » (périmée, jamais publique)
    if (m[5] === 0xffff) return ipv4Interne(v4(m[6], m[7]));    // ::ffff:a.b.c.d — une IPv4 écrite en IPv6
  }
  if (nuls(0, 4) && m[4] === 0xffff && m[5] === 0) return ipv4Interne(v4(m[6], m[7])); // ::ffff:0:a.b.c.d (traduction sans état)
  if (m[0] === 0x64 && m[1] === 0xff9b) {
    if (nuls(2, 6)) return ipv4Interne(v4(m[6], m[7]));         // 64:ff9b::/96 — NAT64 : l'IPv4 est dans l'adresse
    return true;                                                // 64:ff9b:1::/48 et voisins — traduction locale
  }
  if (m[0] === 0x2002) return ipv4Interne(v4(m[1], m[2]));      // 2002::/16 — 6to4 : l'IPv4 est dans l'adresse
  if (m[0] === 0x2001 && m[1] === 0) return true;               // 2001::/32 — Teredo : une IPv4 masquée dedans
  if (m[0] === 0x2001 && m[1] === 0xdb8) return true;           // documentation
  if (m[0] === 0x100 && nuls(1, 4)) return true;                // 100::/64 — trou noir
  if ((m[0] & 0xfe00) === 0xfc00) return true;                  // fc00::/7 — local unique
  if ((m[0] & 0xffc0) === 0xfe80) return true;                  // fe80::/10 — lien local
  if ((m[0] & 0xffc0) === 0xfec0) return true;                  // fec0::/10 — local de site (périmé)
  if ((m[0] & 0xff00) === 0xff00) return true;                  // ff00::/8 — multidiffusion
  return false;
}

/** Le texte a-t-il la FORME d'une adresse IP (lisible ou non) plutôt que celle d'un nom de domaine ? PUR. */
export function formeDAdresseIp(hote: string): boolean {
  const h = hote.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (h.includes(':') || h.includes('%')) return true;                 // IPv6 (un nom de domaine n'a jamais de « : »)
  return /^(0x[0-9a-f]+|\d+)(\.(0x[0-9a-f]+|\d+))*$/.test(h);          // uniquement des nombres : jamais un nom de domaine
}

/**
 * 🔴 UNE ADRESSE IP QU'UN MAIL N'A AUCUNE RAISON DE DÉSIGNER. PUR.
 *
 * `true` pour une adresse IP littérale INTERNE ou ILLISIBLE ; `false` pour une adresse IP publique, et pour un NOM de
 * domaine (que l'appelant résout : chaque adresse obtenue repasse ici). On refuse par défaut ce qu'on ne sait pas lire :
 *   · la boucle locale (127.0.0.0/8, ::1) — la base, le stockage, tout ce qui tourne sur la machine ;
 *   · les réseaux privés (10/8, 172.16/12, 192.168/16, 100.64/10, fc00::/7) — le reste de l'infrastructure ;
 *   · le lien-local (169.254/16, fe80::/10) — dont `169.254.169.254`, le service de métadonnées des hébergeurs,
 *     qui rend des IDENTIFIANTS ; c'est la cible classique d'une SSRF, et elle mérite d'être nommée ;
 *   · `0.0.0.0`, les plages réservées, de documentation et de multidiffusion ;
 *   · 🔴 une IPv4 interne PORTÉE par une IPv6 : `::ffff:7f00:1` (la forme que prend `::ffff:127.0.0.1` une fois lue par
 *     `new URL`), NAT64 (`64:ff9b::7f00:1`), 6to4 (`2002:7f00:1::`), Teredo ;
 *   · une forme numérique qui n'est pas « a.b.c.d » (`2130706433`, `0x7f.1`, `127.1`) ou une IPv6 illisible ou zonée.
 */
export function estIpPrivee(hote: string): boolean {
  const h = hote.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (h.includes('%')) return true;                 // IPv6 avec identifiant de zone : lien local par nature
  const v4 = octetsIpv4(h);
  if (v4 !== null) return ipv4Interne(v4);
  const v6 = motsIpv6(h);
  if (v6 !== null) return ipv6Interne(v6);
  return formeDAdresseIp(h);                        // a la forme d'une adresse mais ne se lit pas : refusée ; sinon c'est un nom
}

/** Les types qu'on accepte de renvoyer au navigateur. Tout le reste est refusé — y compris `text/html`. */
export function typeImageAcceptable(brut: string | null | undefined): boolean {
  const t = (brut ?? '').split(';')[0].trim().toLowerCase();
  return t.startsWith('image/') && !t.includes('svg');
}

/**
 * ⚠️ `image/svg+xml` EST REFUSÉ, et ce n'est pas un oubli. Un SVG est un DOCUMENT : il peut porter du script, des
 * références externes et sa propre feuille de style. Le servir depuis notre domaine reviendrait à laisser un
 * expéditeur poser du code dans notre page — exactement ce que l'assainissement du HTML interdit par ailleurs.
 */
export const MENTION_SVG_REFUSE = 'image vectorielle non affichée';

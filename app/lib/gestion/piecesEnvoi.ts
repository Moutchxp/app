/**
 * MODULE « GESTION » — LOT 5-PJ-ENVOI : CE QU'ON ACCEPTE DE JOINDRE. Module PUR : aucune base, aucun réseau.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 DEUX REFUS, ET DEUX SEULEMENT — mais chacun DIT pourquoi, avec le chiffre ou le nom en cause. Un refus muet
 * (« fichier invalide ») oblige à deviner, et on réessaie trois fois avant de comprendre.
 *   ① LA TAILLE TOTALE : 25 Mo, la limite de Gmail. On la vérifie sur le TOTAL, pièces déjà jointes comprises —
 *      vérifier fichier par fichier laisserait passer cinq fois 6 Mo, et c'est Gmail qui refuserait, à l'envoi,
 *      quand le message est déjà écrit ;
 *   ② LES TYPES DANGEREUX : les exécutables. Gmail les refuse de toute façon (et le dit mal) ; les refuser ICI
 *      épargne d'écrire un message entier pour rien. La liste est celle de Gmail, par EXTENSION — c'est elle que le
 *      système du destinataire regardera, pas le type MIME que l'expéditeur annonce.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

/** La limite de Gmail, en octets. Écrite une fois : deux valeurs dispersées finiraient par se contredire. */
export const TAILLE_MAX_TOTALE = 25 * 1024 * 1024;

/**
 * LES EXTENSIONS REFUSÉES — celles que Gmail bloque. On raisonne par EXTENSION et non par type MIME : c'est
 * l'extension que le système du destinataire regardera pour décider quoi exécuter, et c'est elle qu'un expéditeur
 * malveillant ne peut pas maquiller sans que ce soit visible.
 */
export const EXTENSIONS_REFUSEES: readonly string[] = [
  'ade', 'adp', 'apk', 'appx', 'appxbundle', 'bat', 'cab', 'chm', 'cmd', 'com', 'cpl', 'dll', 'dmg', 'ex', 'ex_',
  'exe', 'hta', 'ins', 'isp', 'iso', 'jar', 'js', 'jse', 'lib', 'lnk', 'mde', 'msc', 'msi', 'msix', 'msixbundle',
  'msp', 'mst', 'nsh', 'pif', 'ps1', 'scr', 'sct', 'shb', 'sys', 'vb', 'vbe', 'vbs', 'vxd', 'wsc', 'wsf', 'wsh',
];

/** L'extension d'un nom de fichier, en minuscules, sans le point. `''` si le nom n'en porte pas. PUR. */
export function extensionDe(nom: string): string {
  const m = /\.([A-Za-z0-9_]+)\s*$/.exec((nom ?? '').trim());
  return (m?.[1] ?? '').toLowerCase();
}

/** Une taille, écrite comme on la lit. « 26,4 Mo » plutôt que « 27682355 octets ». PUR. */
export function taillePourHumain(octets: number): string {
  if (octets < 1024) return `${octets} o`;
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} Ko`;
  return `${(octets / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

export type VerdictPiece = { ok: true } | { ok: false; motif: string };

/**
 * PEUT-ON JOINDRE CE FICHIER ? `dejaJoint` est le total des pièces déjà attachées au brouillon — c'est ce qui rend
 * la vérification juste quand on ajoute le cinquième fichier de 6 Mo. PUR.
 */
export function verifierPiece(
  o: { nom: string; taille: number; dejaJoint?: number },
): VerdictPiece {
  const nom = (o.nom ?? '').trim();
  if (nom === '') return { ok: false, motif: 'Ce fichier n’a pas de nom : impossible de le joindre.' };

  const ext = extensionDe(nom);
  if (EXTENSIONS_REFUSEES.includes(ext)) {
    return {
      ok: false,
      motif: `« ${nom} » ne peut pas être joint : les fichiers .${ext} sont refusés par Gmail (programmes exécutables). `
        + 'Pour l’envoyer quand même, placez-le dans le Drive et joignez son lien.',
    };
  }
  if (o.taille <= 0) return { ok: false, motif: `« ${nom} » est vide : il n’y a rien à joindre.` };

  const total = (o.dejaJoint ?? 0) + o.taille;
  if (total > TAILLE_MAX_TOTALE) {
    return {
      ok: false,
      motif: `« ${nom} » ferait ${taillePourHumain(total)} au total, au-delà de la limite de `
        + `${taillePourHumain(TAILLE_MAX_TOTALE)} de Gmail. Retirez une pièce, ou passez par le Drive.`,
    };
  }
  return { ok: true };
}

/** Ce que l'écran affiche pour une pièce jointe d'un brouillon. Jamais d'URL de stockage : nom, type, taille. */
export interface PieceBrouillonAffichee {
  id: number;
  nom: string;
  typeMime: string | null;
  taille: number;
  /** `reprise` = elle vient du message d'origine (transfert) ; `ajoutee` = un fichier pris sur l'ordinateur. */
  origine: 'ajoutee' | 'reprise';
  /**
   * ══ 🔴🔴 LOT TRANSFERT-AVEC-PIECES — LA CASE DE CETTE PIÈCE ════════════════════════════════════════════════
   *
   * RÈGLE D'ARNO (03/10/2026) : « chaque pièce reprise a une case : on la décoche pour ne pas l'envoyer, on la
   * recoche. Seules les pièces cochées partent. »
   *
   * 🔴 DÉCOCHER, C'EST `retire_le` ; RECOCHER, C'EST LE REMETTRE À `NULL`. Aucune colonne de plus, donc aucune
   * migration : l'envoi ne lit déjà que les lignes non retirées, et la règle « une pièce retirée ne revient pas
   * toute seule » tient toujours — c'est la REPRISE automatique qui ne la ressuscite pas, pas la personne qui
   * reclique sur sa case.
   *
   * ⚠️ ABSENTE ⇒ COCHÉE. Les appelants d'avant ce lot ne connaissent que des pièces jointes, et c'est ce que
   * `true` veut dire.
   */
  cochee?: boolean;
  /**
   * 🔴 SES OCTETS SONT-ILS ATTEIGNABLES ? `false` ⇒ la ligne est GRISÉE et jamais cochée : Arno veut la voir —
   * « jamais un envoi qui échoue en silence » — mais elle ne doit pas partir.
   *
   * ⚠️ ABSENTE ⇒ DISPONIBLE : c'est le cas de toutes les pièces d'avant ce lot, qui n'étaient reprises QUE si
   * leurs octets étaient là.
   */
  disponible?: boolean;
  /**
   * ══ 🔴🔴 LOT EDITEUR-SIGNATURE-SOMBRE-ET-MINIATURES — LA PIÈCE REÇUE D'ORIGINE, QUAND C'EN EST UNE ══════════
   *
   * Arno veut l'ŒIL sur chaque vignette de l'éditeur, « même visionneuse » que la lecture. Or cette visionneuse
   * (`ApercuFichierDrive`, `source: 'piece'`) sait ouvrir une pièce REÇUE, désignée par son identifiant.
   *
   * ⚠️ `null` POUR UN FICHIER AJOUTÉ (Mac, Drive, « Récents ») : il n'existe dans aucun message, donc la
   * visionneuse n'a rien à ouvrir, et l'œil ne s'affiche pas. La règle du module depuis le lot 5-PJ-A — « un
   * bouton qui n'ouvrirait rien est pire que pas de bouton » — vaut ici aussi. Sa VIGNETTE, elle, s'affiche
   * comme les autres : elle vient de la route des pièces de brouillon, qui ne dépend d'aucune origine.
   */
  pieceId?: number | null;
}

/** Le total joint, pour l'écran comme pour la vérification. PUR. */
export function totalJoint(pieces: readonly { taille: number }[]): number {
  return pieces.reduce((n, p) => n + p.taille, 0);
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   🔴🔴 (Arno, 17/12/2026) LA LIMITE DE 25 Mo, EXPLICITE SUR LA ROUTE — « fini le corps tronqué en silence »
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   CE QUI SE PASSAIT EN PRODUCTION (journal de svav-next, 6 fois du 02 au 10/12/2026) : « Request body exceeded 10 MB for
   /api/admin/gestion/brouillons/N/pieces. Only the first 10 MB will be available unless configured ». Le proxy fait recopier chaque
   corps de requête par Next, qui le COUPE à 10 Mo par défaut SANS refuser la requête : une pièce de 10 à 25 Mo — admise par notre règle
   — arrivait tronquée, le formulaire ne se lisait plus, et la personne voyait « La pièce n'a pas pu être jointe », sans la cause. De son
   côté : « parfois les mails ne partent pas ».
   DÉSORMAIS : la limite de Next est portée à 26 Mo (`next.config.ts`, `proxyClientMaxBodySize`) — Gmail (25 Mo) plus la marge du
   multipart — et la route tranche ELLE-MÊME, sur la taille annoncée (`Content-Length`), AVANT de lire un octet : au-delà, un refus
   propre qui dit la taille et la limite. Un corps qui n'arrive pas en entier est dit aussi, au lieu d'un « erreur » muet. */

/** La marge du `multipart/form-data` (frontières, en-têtes de partie) au-dessus des octets de la pièce : 64 Ko suffisent largement. */
export const MARGE_MULTIPART_OCTETS = 64 * 1024;
/** Le corps de requête le plus lourd que la route des pièces accepte de LIRE : la limite de Gmail plus la marge du multipart. */
export const CORPS_MAX_ROUTE_PIECES = TAILLE_MAX_TOTALE + MARGE_MULTIPART_OCTETS;
/** Ce que Next doit accepter de recopier pour que la route voie ce corps entier (la valeur de `proxyClientMaxBodySize`). */
export const CORPS_MAX_NEXT = '26mb';
/** Un corps coupé en route (connexion rompue, recopie tronquée) : on le dit, on ne devine pas. */
export const MOTIF_CORPS_INCOMPLET = 'Le fichier n’est pas arrivé en entier : réessayez, ou partagez-le par lien Drive.';

/** Le refus d'une pièce trop lourde, avec la taille en cause — les mots d'Arno (« 31 Mo : au-delà de 25 Mo, Gmail refuse — partagez par lien Drive »). PUR. */
export function motifTropLourd(octets: number): string {
  return `${taillePourHumain(octets)} : au-delà de ${taillePourHumain(TAILLE_MAX_TOTALE)}, Gmail refuse — partagez par lien Drive.`;
}

export type VerdictTailleAnnoncee = { ok: true; annoncee: number | null } | { ok: false; annoncee: number; message: string };

/**
 * LA TAILLE ANNONCÉE PAR LE NAVIGATEUR (`Content-Length`), tranchée avant de lire le corps. Absente ou illisible : on ne refuse pas sur
 * une absence — c'est le formulaire, puis `verifierPiece`, qui trancheront. PUR.
 */
export function verifierTailleAnnoncee(contentLength: string | null | undefined): VerdictTailleAnnoncee {
  const brut = (contentLength ?? '').trim();
  if (!/^\d{1,18}$/.test(brut)) return { ok: true, annoncee: null };
  const n = Number(brut);
  if (n > CORPS_MAX_ROUTE_PIECES) return { ok: false, annoncee: n, message: motifTropLourd(n) };
  return { ok: true, annoncee: n };
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   🔴🔴 LOT TRANSFERT-AVEC-PIECES — LES MOTS DES CASES
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * LE COMPTEUR DEMANDÉ PAR ARNO, mot pour mot : « un compteur “N pièce(s) jointe(s) sur M” ». PUR.
 *
 * ⚠️ IL DIT TOUJOURS LES DEUX NOMBRES, même quand ils sont égaux : « 3 sur 3 » apprend qu'il n'y a rien d'autre,
 * là où « 3 pièces jointes » laisse se demander s'il en manque une.
 */
export function motCasesPieces(cochees: number, total: number): string {
  const s = cochees > 1 ? 's' : '';
  return `${cochees} pièce${s} jointe${s} sur ${total}`;
}

/** Le lien qui bascule tout. PUR — il dit ce qu'il VA faire, jamais l'état courant. */
export function motToutCocher(toutesCochees: boolean): string {
  return toutesCochees ? 'Tout décocher' : 'Tout cocher';
}

/**
 * CE QU'ON ÉCRIT SUR UNE PIÈCE DONT LES OCTETS SONT INTROUVABLES. PUR.
 *
 * 🔴 ARNO : « ligne grisée “Pièce indisponible”, non cochée, avec un message clair. Jamais un envoi qui échoue en
 * silence. » Les trois comptent : on la MONTRE (elle a existé dans le courrier), on la grise (elle ne partira
 * pas), et on DIT pourquoi — sans quoi on chercherait longtemps une case qui refuse de se cocher.
 */
export const MENTION_PIECE_INDISPONIBLE = 'Pièce indisponible';
export const AIDE_PIECE_INDISPONIBLE =
  'Ses octets sont introuvables (ni chez nous, ni dans le Drive, ni dans Gmail) : elle ne peut pas être jointe.';

/**
 * ══ 🔴🔴 LOT EDITEUR-SIGNATURE-SOMBRE-ET-MINIATURES — CE QU'UNE VIGNETTE DÉCOCHÉE ANNONCE ════════════════════════
 *
 * Arno : « une pièce décochée reste visible mais estompée, avec la mention “non envoyée”. »
 *
 * 🔴 EN MOTS, PAS SEULEMENT EN GRIS. Une vignette simplement estompée se lit « en cours de chargement » autant que
 * « ne partira pas » ; et estompée seule, elle ne dit rien du tout à qui regarde en niveaux de gris.
 */
export const MENTION_NON_ENVOYEE = 'Non envoyée';

/**
 * ⚠️ LA HAUTEUR DE VIGNETTE, ÉCRITE UNE SEULE FOIS POUR LES DEUX GRILLES. Arno : « mêmes dimensions et même style
 * que les miniatures de lecture ». Deux constantes auraient dérivé au premier réglage — et c'est exactement le
 * genre d'écart qu'on ne voit qu'en mettant les deux écrans côte à côte.
 */
export const HAUTEUR_VIGNETTE = 108;

/** Celles qui partiront vraiment. PUR — l'écran et le compteur lisent la MÊME liste. */
export function piecesCochees<T extends { cochee?: boolean }>(pieces: readonly T[]): T[] {
  return pieces.filter((p) => p.cochee !== false);
}

/**
 * ⚠️ UNE PIÈCE INDISPONIBLE N'ENTRE PAS DANS LE TOTAL DE TAILLE : elle ne partira pas, et la compter ferait
 * refuser un envoi parfaitement acceptable pour un fichier qu'on n'envoie même pas.
 */
export function tailleQuiPartira(
  pieces: readonly { taille: number; cochee?: boolean }[],
): number {
  return totalJoint(piecesCochees(pieces));
}

/**
 * Module de STOCKAGE OBJET S3-compatible (photos + PDF). Livré SANS câblage base (les colonnes URL/métadonnées
 * viendront au lot suivant). Invariant projet : « photos/PDF jamais en base ; la base ne garde que les URL +
 * métadonnées ». Bucket PRIVÉ ; accès uniquement par URL SIGNÉE à expiration ; clés NON ÉNUMÉRABLES (UUID v4).
 *
 * REPLI SÛR : le client S3 est créé en LAZY (jamais au boot). Si le stockage n'est pas configuré (variables S3_*
 * absentes), l'app démarre et fonctionne normalement — seul un APPEL au stockage échoue proprement (StockageIndisponible),
 * jamais le démarrage. Même principe que `lireOrdreModules`.
 *
 * Arborescence des clés : `internautes/<internaute_uuid>/<categorie>/<uuid_v4>.<ext>`.
 *  - <internaute_uuid> = sujet RGPD (id stable de l'internaute) → effacement CIBLÉ par PRÉFIXE (`supprimerPrefixe`)
 *    supprime TOUS ses objets d'un coup (bloc C). L'UUID est lui-même non-devinable → préfixe non énumérable.
 *  - <categorie> = 'photos' | 'certificats' | 'cartes' (dérivée du type MIME) → lisibilité + futur cycle de vie par catégorie.
 *  - <uuid_v4>.<ext> = nom non séquentiel, non énumérable (jamais « certificat-000123.pdf »).
 *  - Objet SANS internaute (certificat livré hors profil, non-couplage) → `<categorie>/<uuid_v4>.<ext>` (pas de
 *    sujet RGPD associé ; la décision de scope revient au lot de câblage).
 */
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  DeleteObjectsCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHash, randomUUID } from 'node:crypto';
import { lireConfigStockage, type ConfigStockage } from './config';
/**
 * 🔴🔴 LOT PIECES-RECUPEREES-ET-INTERNE-SYMETRIQUE, POINT 1 — LE REFUS DE SÉCURITÉ, NON CONFIGURABLE.
 *
 * ⚠️ MODULE PUR, DONC IMPORTABLE ICI SANS RIEN CASSER : `pieceSecurite` n'a aucune I/O, aucune base, aucun réseau.
 * Le garde de graphe (`clientBoundary.guard.test.ts`) tient la frontière dans l'autre sens.
 */
import { verdictPiece } from '../gestion/pieceSecurite';

/** Erreur de base du module (permet un `catch` typé côté appelant). */
export class ErreurStockage extends Error {}
/** Stockage non configuré (variables S3_* absentes/incomplètes) — repli sûr, pas un crash au boot. */
export class StockageIndisponible extends ErreurStockage {
  constructor() {
    super('Stockage objet non configuré (variables S3_* absentes) — dépôt/lecture/suppression indisponibles.');
    this.name = 'StockageIndisponible';
  }
}
/** Type MIME non autorisé (seuls image/jpeg et application/pdf sont acceptés). */
export class TypeNonAutorise extends ErreurStockage {
  constructor(type: string) {
    super(`Type non autorisé pour le stockage : « ${type} » (attendus : image/jpeg, application/pdf).`);
    this.name = 'TypeNonAutorise';
  }
}
/** Objet trop volumineux (au-delà de S3_TAILLE_MAX_MO). */
export class TailleDepassee extends ErreurStockage {
  constructor(taille: number, max: number) {
    super(`Objet trop volumineux : ${taille} octets (maximum ${max}).`);
    this.name = 'TailleDepassee';
  }
}

/** Types MIME acceptés → (catégorie d'arborescence, extension de fichier). Whitelist stricte. */
const TYPES_ACCEPTES: Record<string, { categorie: string; ext: string }> = {
  'image/jpeg': { categorie: 'photos', ext: 'jpg' },
  'application/pdf': { categorie: 'certificats', ext: 'pdf' },
  'image/png': { categorie: 'cartes', ext: 'png' }, // carte d'orientation régénérée serveur (rendu PNG, lignes/texte nets)
};

/** Client + config, mis en cache au 1er usage CONFIGURÉ (jamais construit au boot). `null` si non configuré. */
let cache: { client: S3Client; config: ConfigStockage } | null = null;

function obtenir(): { client: S3Client; config: ConfigStockage } | null {
  if (cache) return cache;
  const config = lireConfigStockage();
  if (!config) return null; // LAZY + repli sûr : pas de config → pas de client, aucune exception
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle, // requis pour MinIO ; sans effet néfaste chez les fournisseurs vhost
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
  cache = { client, config };
  return cache;
}

/** Le stockage est-il configuré ? (permet à un appelant de dégrader proprement sans provoquer d'exception.) */
export function stockageConfigure(): boolean {
  return lireConfigStockage() !== null;
}

/** Clé NON ÉNUMÉRABLE (UUID v4) sous l'arborescence RGPD-compatible (cf. en-tête). */
function construireCle(internauteId: string | null, categorie: string, ext: string): string {
  const nom = `${randomUUID()}.${ext}`;
  return internauteId ? `internautes/${internauteId}/${categorie}/${nom}` : `${categorie}/${nom}`;
}

export interface MetaDepot {
  /** Id stable de l'internaute (sujet RGPD) → préfixe d'effacement ciblé. Absent = objet hors profil (non-couplage). */
  internauteId?: string | null;
}
export interface ResultatDepot {
  cle: string;
  bucket: string;
  taille: number;
  type: string;
}

/**
 * Dépose un objet (photo image/jpeg, certificat application/pdf, carte image/png). Renvoie sa CLÉ (à persister côté base au lot
 * suivant ; JAMAIS le contenu). Rejette : type non autorisé, taille > borne, stockage non configuré.
 */
export async function deposer(contenu: Buffer | Uint8Array, typeMime: string, meta: MetaDepot = {}): Promise<ResultatDepot> {
  const infra = obtenir();
  if (!infra) throw new StockageIndisponible();
  const t = TYPES_ACCEPTES[typeMime];
  if (!t) throw new TypeNonAutorise(typeMime);
  if (contenu.byteLength > infra.config.tailleMaxOctets) throw new TailleDepassee(contenu.byteLength, infra.config.tailleMaxOctets);

  const cle = construireCle(meta.internauteId ?? null, t.categorie, t.ext);
  await infra.client.send(
    new PutObjectCommand({ Bucket: infra.config.bucket, Key: cle, Body: contenu, ContentType: typeMime }),
  );
  return { cle, bucket: infra.config.bucket, taille: contenu.byteLength, type: typeMime };
}

/**
 * N6-E — valeur du header `Content-Disposition` pour un TÉLÉCHARGEMENT FORCÉ (jamais un rendu inline). PUR (exporté pour test).
 * Sécurité : on retire `"` `\` et les retours de ligne du nom (anti-injection d'en-tête). Nom vide → `attachment` seul.
 */
export function dispositionTelechargement(nomFichier?: string | null): string {
  const nom = (nomFichier ?? '').replace(/[\r\n"\\]/g, '_').trim();
  return nom === '' ? 'attachment' : `attachment; filename="${nom}"`;
}

/** Options de `urlSignee`. `forcerTelechargement` pose `Content-Disposition: attachment` (le fichier est téléchargé, pas rendu). */
export interface OptionsUrlSignee { forcerTelechargement?: boolean; nomFichier?: string | null }

/**
 * Renvoie une URL SIGNÉE temporaire (GET) vers l'objet. Durée = `dureeS` si fournie et > 0, sinon la valeur d'env
 * `S3_URL_EXPIRATION_S`. Le bucket restant PRIVÉ, c'est le SEUL moyen de lecture — l'URL est refusée passé le délai.
 *
 * N6-E — SÉCURITÉ : `opts.forcerTelechargement` ajoute `ResponseContentDisposition: attachment` à l'URL signée → le navigateur
 * TÉLÉCHARGE le fichier au lieu de l'afficher. Indispensable pour les pièces GED HTML/CSV (un HTML piégé, servi inline, exécuterait
 * du script). Sans cette option, comportement STRICTEMENT inchangé (ex. certificat interne servi tel quel).
 */
export async function urlSignee(cle: string, dureeS?: number, opts?: OptionsUrlSignee): Promise<string> {
  const infra = obtenir();
  if (!infra) throw new StockageIndisponible();
  const expiresIn = dureeS && dureeS > 0 ? dureeS : infra.config.dureeUrlSigneeS;
  const command = new GetObjectCommand({
    Bucket: infra.config.bucket,
    Key: cle,
    ...(opts?.forcerTelechargement ? { ResponseContentDisposition: dispositionTelechargement(opts.nomFichier) } : {}),
  });
  return getSignedUrl(infra.client, command, { expiresIn });
}

/**
 * LECTURE : récupère le CONTENU d'un objet déjà déposé, par sa clé (pendant en lecture de `deposer`). Sert au
 * ré-emploi serveur (ex. embarquer la photo/carte dans le PDF) sans passer par une URL signée. Rejette si le
 * stockage n'est pas configuré ou l'objet est absent.
 */
export async function recuperer(cle: string): Promise<Buffer> {
  const infra = obtenir();
  if (!infra) throw new StockageIndisponible();
  const r = await infra.client.send(new GetObjectCommand({ Bucket: infra.config.bucket, Key: cle }));
  if (!r.Body) throw new ErreurStockage(`objet introuvable ou vide : ${cle}`);
  return Buffer.from(await r.Body.transformToByteArray());
}

/** Supprime UN objet par sa clé (idempotent côté S3). Nécessaire à l'effacement RGPD unitaire. */
export async function supprimer(cle: string): Promise<void> {
  const infra = obtenir();
  if (!infra) throw new StockageIndisponible();
  await infra.client.send(new DeleteObjectCommand({ Bucket: infra.config.bucket, Key: cle }));
}

/**
 * EFFACEMENT RGPD CIBLÉ : supprime TOUS les objets sous un préfixe (ex. `internautes/<uuid>/`) — bloc C d'un
 * internaute d'un seul geste. Pagine (list) et supprime par lots de 1000. Renvoie le nombre d'objets supprimés.
 * Garde-fou : refuse un préfixe vide (ne jamais balayer tout le bucket par erreur).
 */
export async function supprimerPrefixe(prefixe: string): Promise<number> {
  const infra = obtenir();
  if (!infra) throw new StockageIndisponible();
  const p = prefixe.trim();
  if (p === '') throw new ErreurStockage('Préfixe vide refusé (protection : ne jamais balayer tout le bucket).');

  let total = 0;
  let token: string | undefined;
  do {
    const liste = await infra.client.send(
      new ListObjectsV2Command({ Bucket: infra.config.bucket, Prefix: p, ContinuationToken: token }),
    );
    const cles = (liste.Contents ?? []).map((o) => ({ Key: o.Key! })).filter((o) => o.Key);
    if (cles.length > 0) {
      await infra.client.send(
        new DeleteObjectsCommand({ Bucket: infra.config.bucket, Delete: { Objects: cles, Quiet: true } }),
      );
      total += cles.length;
    }
    token = liste.IsTruncated ? liste.NextContinuationToken : undefined;
  } while (token);
  return total;
}

// ── Chemin ENTRANT (R4) : pièces jointes des réponses des mairies (tiers non fiable) ────────────────────────────────────
/**
 * ⚠️ DISTINCT du chemin internaute ci-dessus (types/catégorie/borne/arborescence propres) — ne PAS le confondre. Les pièces
 * entrantes viennent d'un TIERS NON FIABLE : on les stocke telles quelles, on ne les ouvre pas, on ne les parse pas
 * (extraction = chantier R9). Whitelist LARGE mais explicite des types d'urbanisme ; borne pilotée par config_veille.
 */
const TYPES_ENTRANTS: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/tiff': 'tiff',
  'application/zip': 'zip',
  'image/vnd.dwg': 'dwg',
  'application/acad': 'dwg',
  'application/x-dwg': 'dwg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.oasis.opendocument.text': 'odt',
  // N6-E — deux types rencontrés en conditions réelles comme pièces de dossier légitimes : accusé de réception d'un téléservice
  //   (HTML) et récapitulatif de consultation (CSV). RIEN d'autre. ⚠️ Le HTML est stocké tel quel mais SERVI en téléchargement
  //   forcé (Content-Disposition: attachment, cf. urlSignee) : jamais rendu inline, donc aucun script exécuté.
  'text/csv': 'csv',
  'text/html': 'html',
};

/** Extension du chemin entrant pour un type MIME accepté, ou `null` si le type n'est pas dans la whitelist entrante. */
export function extensionEntrante(typeMime: string | null): string | null {
  return TYPES_ENTRANTS[(typeMime ?? '').trim().toLowerCase()] ?? null;
}

/**
 * Clé NON ÉNUMÉRABLE d'une pièce entrante : `demandes/<demande_id>/reponses/<reponse_id>/<uuid>.<ext>`, ou
 * `demandes/non-rattachees/<reponse_id>/<uuid>.<ext>` si la réponse n'est pas rattachée. ⚠️ Le nom d'origine du fichier
 * (fourni par un tiers, potentiellement piégé — caractères exotiques, chemin) n'entre JAMAIS dans la clé : seul un UUID
 * v4 + l'extension déduite du type MIME. Le nom d'origine reste en base (colonne nom_fichier) pour l'affichage.
 */
export function construireCleEntrante(demandeId: number | null, reponseId: number, ext: string): string {
  const nom = `${randomUUID()}.${ext}`;
  return demandeId !== null
    ? `demandes/${demandeId}/reponses/${reponseId}/${nom}`
    : `demandes/non-rattachees/${reponseId}/${nom}`;
}

/** Empreinte SHA-256 (hex) du contenu — traçabilité/intégrité de la pièce déposée. Pur. */
export function empreinteSha256(contenu: Buffer | Uint8Array): string {
  return createHash('sha256').update(contenu).digest('hex');
}

export type ResultatDepotEntrant =
  | { depose: true; cle: string; taille: number; empreinte: string }
  | { depose: false; motif: string };

export interface OptionsDepotEntrant { demandeId: number | null; reponseId: number; tailleMaxOctets: number }

/**
 * Dépose UNE pièce entrante. Ne JETTE jamais pour un cas prévisible : renvoie `{ depose:false, motif }` (type hors
 * whitelist, taille au-dessus de la borne, stockage non configuré) pour que l'appelant conserve la ligne avec son motif.
 * Un dépôt réussi renvoie la clé, la taille et l'empreinte SHA-256 (à persister). Aucun parsing du contenu.
 */
export async function deposerPieceEntrante(contenu: Buffer | Uint8Array, typeMime: string | null, opts: OptionsDepotEntrant): Promise<ResultatDepotEntrant> {
  const ext = extensionEntrante(typeMime);
  if (!ext) return { depose: false, motif: `type non autorisé pour le dépôt : « ${typeMime ?? '(inconnu)'} »` };
  if (contenu.byteLength > opts.tailleMaxOctets) {
    const mo = (n: number) => (n / (1024 * 1024)).toFixed(1);
    return { depose: false, motif: `pièce trop volumineuse : ${mo(contenu.byteLength)} Mo (maximum ${mo(opts.tailleMaxOctets)} Mo)` };
  }
  const infra = obtenir();
  if (!infra) return { depose: false, motif: 'stockage non configuré' };
  const cle = construireCleEntrante(opts.demandeId, opts.reponseId, ext);
  const empreinte = empreinteSha256(contenu);
  await infra.client.send(
    new PutObjectCommand({ Bucket: infra.config.bucket, Key: cle, Body: contenu, ContentType: typeMime ?? 'application/octet-stream' }),
  );
  return { depose: true, cle, taille: contenu.byteLength, empreinte };
}

// ── Chemin GESTION LOCATIVE (lot 3) : pièces jointes du courrier de gestion ─────────────────────────────────────────────
/**
 * ⚠️ CHEMIN SŒUR, DISTINCT des deux ci-dessus — et c'est VOLONTAIRE. La liste de types du chemin entrant est celle de
 * l'URBANISME (DWG, ODT, TIFF…) et ne connaît ni HEIC, ni GIF, ni MP4 ; l'élargir aurait changé le comportement du module
 * Permis pour servir un autre métier. Ici, la liste des types acceptés et la taille maximale viennent de `gestion_config`
 * (pilotage sans code) : c'est l'APPELANT qui les fournit, ce module n'en code aucune.
 *
 * Extensions connues du chemin gestion. Sert UNIQUEMENT à nommer le fichier déposé ; l'autorisation, elle, vient de la
 * liste de config. Un type autorisé mais absent d'ici est déposé avec l'extension `bin` (jamais refusé pour si peu).
 */
const EXTENSIONS_GESTION: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/heic': 'heic',
  /* 🔴 LOT PHOTOS-ET-INTERNE-INVERSE, POINT 1 — `image/webp` est autorisé (accord d'Arno du 04/10/2026). Sans cette
     ligne il serait déposé en `.bin` : accepté, mais sous un nom qui ne dit plus ce qu'il est. ⚠️ `image/jpg` et
     `image/x-png` ne figurent PAS ici, et c'est normal : ils sont normalisés vers `image/jpeg` et `image/png`
     AVANT d'arriver à cette table (voir `pieceSecurite.typeCanonique`). */
  'image/webp': 'webp',
  'image/heif': 'heif',
  'image/tiff': 'tiff',
  'video/mp4': 'mp4',
  // 🔴🔴 LOT COMPTEURS-CORBEILLE-RECEPTION — `.mov` autorisé le 03/10/2026 (accord d'Arno). Sans cette ligne il
  //   serait déposé en `.bin` : accepté, mais sous un nom qui ne dit plus ce qu'il est.
  'video/quicktime': 'mov',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/msword': 'doc',
  'application/vnd.ms-excel': 'xls',
  'application/zip': 'zip',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'text/calendar': 'ics',   // LOT 3-quinquies — invitation de rendez-vous
  'application/ics': 'ics',
};

/** Type MIME NORMALISÉ (minuscules, sans paramètre `; charset=…`) — les deux côtés de la comparaison passent par ici. PUR. */
export function typeMimeNormalise(typeMime: string | null): string {
  return (typeMime ?? '').split(';')[0].trim().toLowerCase();
}

/** Extension de fichier du chemin gestion pour un type MIME ; `bin` si le type est accepté mais inconnu de la table. PUR. */
export function extensionGestion(typeMime: string | null): string {
  return EXTENSIONS_GESTION[typeMimeNormalise(typeMime)] ?? 'bin';
}

/**
 * Clé NON ÉNUMÉRABLE d'une pièce de gestion : `gestion/messages/<message_id>/<uuid>.<ext>`. ⚠️ Le nom d'origine du
 * fichier (fourni par un tiers, potentiellement piégé) n'entre JAMAIS dans la clé — il reste en base pour l'affichage.
 * Le préfixe par message rend aussi possible un effacement CIBLÉ par `supprimerPrefixe` le jour où il faudra purger.
 */
export function construireCleGestion(messageId: number, ext: string): string {
  return `gestion/messages/${messageId}/${randomUUID()}.${ext}`;
}

export interface OptionsDepotGestion {
  messageId: number;
  typesAcceptes: readonly string[]; // lue dans gestion_config — JAMAIS codée ici
  tailleMaxOctets: number;          // idem
  /**
   * ══ 🔴🔴 LOT PIECES-RECUPEREES-ET-INTERNE-SYMETRIQUE, POINT 1 — LE NOM DU FICHIER ═══════════════════════════
   *
   * DÉCISION D'ARNO (04/10/2026) : « tout exécutable ou script […] quel que soit le type annoncé. Décide sur
   * l'EXTENSION **et** sur le contenu réel (signature du fichier), pas sur le type annoncé. »
   *
   * 🔴 SANS LE NOM, LA MOITIÉ DE LA RÈGLE EST IMPOSSIBLE. Un `.msi` et un `.doc` partagent la même signature OLE
   * (`D0CF11E0`) : seule l'extension les distingue. Refuser sur la signature aurait refusé tous les documents
   * Word pour attraper zéro installeur.
   *
   * ⚠️ LE NOM NE SERT QU'À REFUSER, JAMAIS À NOMMER LA CLÉ. Celle-ci reste un UUID : un nom venu d'un tiers
   * n'entre jamais dans un chemin de stockage (règle du module depuis le premier jour).
   *
   * ⚠️ ABSENT ⇒ seule la signature joue. Le dépôt reste donc possible pour un appelant qui ne connaît pas le nom,
   * et il est simplement un peu moins sévère — jamais plus permissif qu'avant ce lot.
   */
  nomFichier?: string | null;
}

/**
 * Dépose UNE pièce jointe de gestion. Ne JETTE jamais pour un cas prévisible : renvoie `{ depose:false, motif }` (type
 * hors liste, trop volumineuse, stockage non configuré) pour que l'appelant conserve la ligne AVEC sa raison — une pièce
 * refusée est tracée, jamais perdue en silence, et elle redeviendra déposable si la configuration change.
 * Aucun parsing du contenu : la pièce vient d'un tiers, on la stocke telle quelle et on ne l'ouvre pas.
 */
export async function deposerPieceGestion(
  contenu: Buffer | Uint8Array, typeMime: string | null, opts: OptionsDepotGestion,
): Promise<ResultatDepotEntrant> {
  /**
   * ══ 🔴🔴 LOT PIECES-RECUPEREES-ET-INTERNE-SYMETRIQUE, POINT 1 — LE REFUS DE SÉCURITÉ, AVANT TOUT LE RESTE ═══
   *
   * DEUX COUCHES, DANS CET ORDRE, ET L'ORDRE EST LA RÈGLE :
   *
   *   ① `verdictPiece` — un programme, un script, la signature électronique du mail. **NON CONFIGURABLE**, écrit
   *      dans `pieceSecurite.ts`. Posé en PREMIER : un exécutable renommé « photo.jpg » ne doit pas être sauvé
   *      par le fait que `image/jpeg` soit dans la liste blanche.
   *   ② LA LISTE BLANCHE (`opts.typesAcceptes`, lue dans `gestion_config`) — ce qu'on accepte de garder. Elle se
   *      RÈGLE, et c'est bien ainsi : élargir ou restreindre les types est une décision d'exploitation.
   *
   * 🔴 LES MÉLANGER AURAIT PERMIS DE DÉBRANCHER UNE RÈGLE DE SÉCURITÉ PAR UN `UPDATE` SUR UNE TABLE. C'est tout
   * l'objet de la séparation.
   *
   * 🔴 ET LE VERDICT PEUT REDRESSER LE TYPE, quand celui annoncé est vague (`application/octet-stream`, ou
   * absent) et que les octets disent clairement autre chose — 8 photos `.heic` de cette base étaient annoncées
   * ainsi. C'est le type RETENU qui passe ensuite devant la liste blanche, et c'est lui qui est stocké : sans
   * cela, une photo aurait été rangée parmi les « fichiers à ouvrir avec précaution ».
   *
   * ⚠️ CETTE PORTE EST LA SEULE, pour la relève comme pour le rattrapage des pièces refusées. Il n'y a donc pas
   * un chemin « normal » et un chemin « de reprise » qui pourraient diverger — condition d'Arno.
   */
  const octets = contenu instanceof Uint8Array ? contenu : new Uint8Array(contenu);
  const verdict = verdictPiece({ nom: opts.nomFichier, typeMime, octets });
  if (!verdict.garder) return { depose: false, motif: verdict.motif };

  const type = verdict.typeRetenu;
  const acceptes = opts.typesAcceptes.map((t) => t.trim().toLowerCase());
  if (type === '' || !acceptes.includes(type)) {
    return { depose: false, motif: `type non autorisé pour la gestion : « ${typeMime ?? '(inconnu)'} »` };
  }
  if (contenu.byteLength > opts.tailleMaxOctets) {
    const mo = (n: number) => (n / (1024 * 1024)).toFixed(1);
    return { depose: false, motif: `pièce trop volumineuse : ${mo(contenu.byteLength)} Mo (maximum ${mo(opts.tailleMaxOctets)} Mo)` };
  }
  const infra = obtenir();
  if (!infra) return { depose: false, motif: 'stockage non configuré' };
  const cle = construireCleGestion(opts.messageId, extensionGestion(type));
  const empreinte = empreinteSha256(contenu);
  await infra.client.send(
    new PutObjectCommand({ Bucket: infra.config.bucket, Key: cle, Body: contenu, ContentType: type }),
  );
  return { depose: true, cle, taille: contenu.byteLength, empreinte };
}

/**
 * LOT 5-PJ-ENVOI — clé d'une pièce jointe de BROUILLON : `gestion/brouillons/<brouillon_id>/<uuid>.<ext>`.
 *
 * 🔴 UN PRÉFIXE À PART, ET CE N'EST PAS DÉCORATIF. Les pièces REÇUES vivent sous `gestion/messages/` et seront un
 * jour effacées par préfixe (lot D du Drive). Ce que NOUS envoyons n'a rien à voir avec ce que nous recevons : le
 * ranger ailleurs est ce qui l'empêche de disparaître dans une purge qui ne le visait pas.
 *
 * ⚠️ Le nom d'origine du fichier n'entre JAMAIS dans la clé — il reste en base pour l'affichage et pour l'en-tête du
 * message. Un nom fourni de l'extérieur n'a rien à faire dans un chemin de stockage.
 */
export function construireCleBrouillon(brouillonId: number, ext: string): string {
  return `gestion/brouillons/${brouillonId}/${randomUUID()}.${ext}`;
}

/**
 * LOT 5-PJ-ENVOI — DÉPOSE une pièce jointe que NOUS allons envoyer.
 *
 * 🔴 PAS DE LISTE BLANCHE DE TYPES, contrairement à `deposerPieceGestion`, et c'est voulu : celle-ci filtre ce qui
 * ARRIVE (pour ne pas stocker n'importe quoi venu de l'extérieur). Ici, c'est un collaborateur qui choisit un
 * fichier sur SON ordinateur pour l'envoyer : lui refuser un `.docx` parce qu'il n'est pas dans la liste des types
 * reçus n'aurait aucun sens. Le refus se fait sur l'EXTENSION dangereuse (`piecesEnvoi.ts`) et sur la taille —
 * exactement les deux règles de Gmail.
 *
 * Aucun parsing du contenu : on stocke tel quel, on n'ouvre pas.
 */
export async function deposerPieceBrouillon(
  contenu: Buffer | Uint8Array, typeMime: string | null, opts: { brouillonId: number; tailleMaxOctets: number },
): Promise<ResultatDepotEntrant> {
  if (contenu.byteLength > opts.tailleMaxOctets) {
    const mo = (n: number) => (n / (1024 * 1024)).toFixed(1);
    return { depose: false, motif: `pièce trop volumineuse : ${mo(contenu.byteLength)} Mo (maximum ${mo(opts.tailleMaxOctets)} Mo)` };
  }
  const infra = obtenir();
  if (!infra) return { depose: false, motif: 'stockage non configuré' };
  const type = typeMimeNormalise(typeMime) || 'application/octet-stream';
  const cle = construireCleBrouillon(opts.brouillonId, extensionGestion(type));
  await infra.client.send(
    new PutObjectCommand({ Bucket: infra.config.bucket, Key: cle, Body: contenu, ContentType: type }),
  );
  return { depose: true, cle, taille: contenu.byteLength, empreinte: empreinteSha256(contenu) };
}

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 23h20) LES PIÈCES D'UN MAIL DE SERVICE MIS EN FILE ═══════════════════════════════════════════════════════════════════
 * « Les mails de service avec pièces ou images (préavis de sortie, etc.) passent AUSSI par la file d'envoi — fichiers stockés dans le stockage de fichiers
 * existant (MinIO), référencés par la file, jamais en base ». Le préfixe est l'EMPREINTE du Message-ID du mail (le service le fabrique une fois pour toutes) :
 * tout ce qui appartient au même mail est sous le même préfixe ; le nom d'origine n'entre jamais dans la clé (il reste dans la file, pour l'en-tête).
 */
export function construireCleFileEnvoi(empreinteMessage: string, ext: string): string {
  return `gestion/file-envoi/${empreinteMessage}/${randomUUID()}.${ext}`;
}

/**
 * DÉPOSE une pièce (ou une image incorporée) d'un mail de service que la file renverra : même règle que `deposerPieceBrouillon` — pas de liste blanche de
 * types (c'est NOTRE mail, déjà construit par le service), la taille seule est bornée, aucun parsing du contenu.
 */
export async function deposerPieceFileEnvoi(
  contenu: Buffer | Uint8Array, typeMime: string | null, opts: { empreinteMessage: string; tailleMaxOctets: number },
): Promise<ResultatDepotEntrant> {
  if (contenu.byteLength > opts.tailleMaxOctets) {
    const mo = (n: number) => (n / (1024 * 1024)).toFixed(1);
    return { depose: false, motif: `pièce trop volumineuse : ${mo(contenu.byteLength)} Mo (maximum ${mo(opts.tailleMaxOctets)} Mo)` };
  }
  const infra = obtenir();
  if (!infra) return { depose: false, motif: 'stockage non configuré' };
  const type = typeMimeNormalise(typeMime) || 'application/octet-stream';
  const cle = construireCleFileEnvoi(opts.empreinteMessage, extensionGestion(type));
  await infra.client.send(
    new PutObjectCommand({ Bucket: infra.config.bucket, Key: cle, Body: contenu, ContentType: type }),
  );
  return { depose: true, cle, taille: contenu.byteLength, empreinte: empreinteSha256(contenu) };
}

/**
 * 🔴 Arno (11/11/2026, 468) — DÉPOSE une pièce jointe au compte rendu de l'état des lieux de sortie (Location) : `location/sorties/<occupation>/<uuid>.<ext>`.
 * Le nom d'origine n'entre jamais dans la clé (il reste en base pour l'affichage). Le type est contrôlé en amont (`refusPiece`).
 */
export async function deposerPieceSortie(
  contenu: Buffer | Uint8Array, typeMime: string, opts: { occupationId: number; tailleMaxOctets: number },
): Promise<ResultatDepotEntrant> {
  return deposerSousPrefixe(contenu, typeMime, `location/sorties/${opts.occupationId}`, opts.tailleMaxOctets);
}

/**
 * 🔴 Arno (01/12/2026) — DÉPOSE la facture d'un entretien (« Facture reçue », suivi des entretiens) : `location/entretiens/<bien>/<uuid>.<ext>` — la même
 * écriture que les pièces de sortie (jamais dans le Drive, jamais dans « Documents clients scannés »).
 */
export async function deposerFactureEntretien(
  contenu: Buffer | Uint8Array, typeMime: string, opts: { lotId: number; tailleMaxOctets: number },
): Promise<ResultatDepotEntrant> {
  return deposerSousPrefixe(contenu, typeMime, `location/entretiens/${opts.lotId}`, opts.tailleMaxOctets);
}

/**
 * 🔴🔴 Arno (01/12/2026, 21h28) — DÉPOSE le justificatif d'un suivi annuel (assurance locataire, assurance PNO, taxe foncière) téléversé dans « Justificatif
 * reçu » : `location/suivis/<suivi>/<bien>/<uuid>.<ext>` — la même écriture que la facture d'un entretien.
 */
export async function deposerJustificatifSuivi(
  contenu: Buffer | Uint8Array, typeMime: string, opts: { suivi: 'assurance_locataire' | 'assurance_pno' | 'taxe_fonciere'; lotId: number; tailleMaxOctets: number },
): Promise<ResultatDepotEntrant> {
  return deposerSousPrefixe(contenu, typeMime, `location/suivis/${opts.suivi}/${opts.lotId}`, opts.tailleMaxOctets);
}

/**
 * 🔴🔴 Arno (14/12/2026) — DÉPOSE une pièce jointe du COMPLÉMENT PROPRIÉTAIRE (page publique, AVANT le dépôt de la réponse) :
 * `location/complements/entrantes/<uuid>.<ext>` — une clé NON ÉNUMÉRABLE, sans le numéro de la demande (la page publique ne le connaît pas). Le type est celui
 * reconnu au CONTENU (PDF, JPG ou PNG) ; le nom d'origine n'entre jamais dans la clé. Jamais dans le Drive à la réception : le rangement se fait à la validation.
 */
export async function deposerPieceComplement(
  contenu: Buffer | Uint8Array, typeMime: 'application/pdf' | 'image/jpeg' | 'image/png', opts: { tailleMaxOctets: number },
): Promise<ResultatDepotEntrant> {
  return deposerSousPrefixe(contenu, typeMime, 'location/complements/entrantes', opts.tailleMaxOctets);
}

/** Le dépôt d'une pièce de la Location sous un préfixe : contrôle de taille, type normalisé, clé `<préfixe>/<uuid>.<ext>` (le nom d'origine reste en base). */
async function deposerSousPrefixe(contenu: Buffer | Uint8Array, typeMime: string, prefixe: string, tailleMaxOctets: number): Promise<ResultatDepotEntrant> {
  const opts = { tailleMaxOctets };
  if (contenu.byteLength > opts.tailleMaxOctets) {
    const mo = (n: number) => (n / (1024 * 1024)).toFixed(1);
    return { depose: false, motif: `pièce trop volumineuse : ${mo(contenu.byteLength)} Mo (maximum ${mo(opts.tailleMaxOctets)} Mo)` };
  }
  const infra = obtenir();
  if (!infra) return { depose: false, motif: 'stockage non configuré' };
  const type = typeMimeNormalise(typeMime) || 'application/octet-stream';
  const ext = EXTENSIONS_GESTION[type] ?? ({ 'image/heic': 'heic', 'image/heif': 'heif' } as Record<string, string>)[type] ?? 'bin';
  const cle = `${prefixe}/${randomUUID()}.${ext}`;
  await infra.client.send(new PutObjectCommand({ Bucket: infra.config.bucket, Key: cle, Body: contenu, ContentType: type }));
  return { depose: true, cle, taille: contenu.byteLength, empreinte: empreinteSha256(contenu) };
}

/**
 * LOT 5-PJ-A — clé de la MINIATURE d'une pièce de gestion : `gestion/miniatures/<piece_id>/<uuid>.jpg`.
 *
 * 🔴 UN PRÉFIXE DISTINCT DE CELUI DES PIÈCES, ET C'EST TOUT L'ENJEU. Les originaux vivent sous
 * `gestion/messages/<message_id>/` ; au lot D, ils seront effacés une fois copiés dans le Drive — probablement par un
 * effacement de préfixe, qui est le geste naturel. Ranger la vignette AILLEURS est ce qui lui permet de survivre :
 * sinon les cartes se videraient d'elles-mêmes, des mois plus tard, sans que personne fasse le lien.
 *
 * ⚠️ L'UUID reste, malgré un identifiant de pièce déjà unique : une clé devinable transformerait une fuite d'identifiant
 * en fuite de contenu, et rien n'oblige à rendre une vignette énumérable.
 */
export function construireCleMiniature(pieceId: number): string {
  return `gestion/miniatures/${pieceId}/${randomUUID()}.jpg`;
}

/**
 * LOT 5-PJ-A — dépose la MINIATURE d'une pièce (toujours du JPEG, fabriqué par nous, jamais un fichier reçu). Ne jette
 * pas quand le stockage n'est pas configuré : la vignette est un confort, jamais une raison de faire échouer un écran.
 */
export async function deposerMiniatureGestion(
  contenu: Buffer | Uint8Array, pieceId: number,
): Promise<{ depose: true; cle: string } | { depose: false; motif: string }> {
  const infra = obtenir();
  if (!infra) return { depose: false, motif: 'stockage non configuré' };
  const cle = construireCleMiniature(pieceId);
  await infra.client.send(
    new PutObjectCommand({ Bucket: infra.config.bucket, Key: cle, Body: contenu, ContentType: 'image/jpeg' }),
  );
  return { depose: true, cle };
}

/**
 * A1b — clé NON ÉNUMÉRABLE d'un document AJOUTÉ À LA MAIN sur un permis : `dossiers/<dossier_id>/<uuid>.<ext>`. ⚠️ Le nom
 * d'origine du fichier (fourni par l'internaute) n'entre JAMAIS dans la clé (UUID v4 + extension du type MIME) ; il reste en
 * base (`nom_fichier`) pour l'affichage.
 */
export function construireCleDocument(dossierId: number, ext: string): string {
  return `dossiers/${dossierId}/${randomUUID()}.${ext}`;
}

/**
 * A1b — dépose UN document ajouté à la main sur un permis. RÉUTILISE la whitelist MIME du chemin entrant (`extensionEntrante`)
 * et la borne de taille pilotée par config (passée en `tailleMaxOctets`) — aucune redéfinition. Clé `dossiers/<id>/<uuid>`.
 * Ne JETTE pas pour un cas prévisible : renvoie `{ depose:false, motif }` (type hors whitelist, trop volumineux, stockage non
 * configuré) → l'appelant N'INSÈRE PAS. Un succès renvoie clé + taille + empreinte SHA-256 (à persister APRÈS le dépôt).
 */
export async function deposerDocumentDossier(contenu: Buffer | Uint8Array, typeMime: string | null, opts: { dossierId: number; tailleMaxOctets: number }): Promise<ResultatDepotEntrant> {
  const ext = extensionEntrante(typeMime);
  if (!ext) return { depose: false, motif: `type non autorisé pour le dépôt : « ${typeMime ?? '(inconnu)'} »` };
  if (contenu.byteLength > opts.tailleMaxOctets) {
    const mo = (n: number) => (n / (1024 * 1024)).toFixed(1);
    return { depose: false, motif: `document trop volumineux : ${mo(contenu.byteLength)} Mo (maximum ${mo(opts.tailleMaxOctets)} Mo)` };
  }
  const infra = obtenir();
  if (!infra) return { depose: false, motif: 'stockage non configuré' };
  const cle = construireCleDocument(opts.dossierId, ext);
  const empreinte = empreinteSha256(contenu);
  await infra.client.send(
    new PutObjectCommand({ Bucket: infra.config.bucket, Key: cle, Body: contenu, ContentType: typeMime ?? 'application/octet-stream' }),
  );
  return { depose: true, cle, taille: contenu.byteLength, empreinte };
}

import { query, withTransaction } from '../db/client';
import { attenteAvantReprise, BAIL_SECONDES, ESSAIS_MAX } from './fileEnvoi';
import {
  envoiFileAttenteDisponible, envoiFileRattachementDisponible, envoiFileTransportDisponible, envoiHorsGestionFileDisponible, envoiIgnoreDisponible,
  envoiInterneFileDisponible, fileEnvoiDisponible,
} from './schema';
import type { LigneFile, PieceAFond } from './travailleurEnvoi';
import { rattachementRecu, type RattachementBrouillon } from './rattachementBrouillon';
import { transportRecu, type EtatPiece, type ImageEnStockage, type MentionNonEnvoye, type PieceEnStockage, type TransportEnFile } from './fileEnvoi';
import type { MessageAEnvoyer } from './envoiGmail';
import { createHash } from 'node:crypto';
import { deposerPieceFileEnvoi, type ResultatDepotEntrant } from '../stockage';

/**
 * MODULE « GESTION » — LOT ENVOI-ARRIERE-PLAN : LA FILE D'ENVOI EN BASE. Accès base, lecture et écriture.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 `FOR UPDATE SKIP LOCKED` EST LE CŒUR DE CE FICHIER, et ce n'est pas une optimisation.
 *
 * Deux travailleurs peuvent tourner en même temps : la route qui vient de recevoir un envoi, et la relève continue
 * (une passe par minute). Sans ce verrou, tous deux liraient la même ligne, et le même mail partirait DEUX FOIS chez
 * le correspondant. `SKIP LOCKED` fait que le second passe à la ligne suivante au lieu d'attendre — et l'attente
 * serait ici le second défaut : une file qui se sérialise n'a plus de parallélisme.
 *
 * 🔴 ET UN BAIL PAR-DESSUS, parce que le verrou meurt avec la transaction. Un processus tué au milieu d'un envoi
 * relâcherait son verrou en laissant la ligne « en_cours » pour toujours. `pris_le` permet au suivant de la
 * reprendre — mais seulement après un délai généreux, pour ne pas doubler un envoi encore en vol.
 *
 * 🔴 RIEN N'EST JAMAIS SUPPRIMÉ. Une ligne échouée reste, avec sa cause ; c'est elle qui porte la capsule rouge
 * « Non envoyé » à l'écran, et c'est elle qui empêche une seconde alerte.
 *
 * ⚠️ PAS DE `import 'server-only'` : les CLI du module importent ce fichier par `tsx`. La frontière navigateur est
 * tenue par `app/lib/garde/clientBoundary.guard.test.ts`.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

/**
 * ══ 🔴🔴 QUAND UN ÉCHEC CESSE-T-IL DE SE VOIR ? ═════════════════════════════════════════════════════════════════
 *
 * Demande d'Arno : « quand il est renvoyé avec succès, la capsule disparaît et la ligne redevient normale ».
 *
 * 🔴 ON NE RÉÉCRIT PAS L'HISTOIRE POUR AUTANT. La ligne échouée garde `etat = 'echec'` : cette tentative-là A
 * échoué, et une table qui dirait le contraire mentirait sur ce qui s'est passé. Ce qu'on demande n'est pas
 * « efface l'échec », c'est « cesse de le montrer quand il est réparé ».
 *
 * ⇒ On EXCLUT donc les échecs dont le MÊME BROUILLON a, depuis, un envoi réussi. Aucune colonne de plus, aucune
 * écriture au moment du renvoi : la question se pose au moment de l'affichage, et elle se lit dans les faits.
 *
 * ⚠️ `brouillon_id IS NOT NULL` DANS LA SOUS-REQUÊTE : sans cette condition, deux échecs SANS brouillon (deux
 * alertes, par exemple) se répondraient l'un l'autre — `NULL = NULL` ne vaut rien en SQL, mais la jointure sur
 * `IS NOT DISTINCT FROM` en ferait des jumeaux. On ne compare donc que des brouillons réels.
 */
/**
 * ══ 🔴🔴 LOT BANDEAU-ET-BROUILLONS — TROIS FAÇONS DE NE PLUS AVOIR RIEN À FAIRE ════════════════════════════════
 *
 * Un échec appelle à l'écran tant qu'il reste quelque chose à faire. Il y a maintenant TROIS façons de n'avoir
 * plus rien à faire, et il fallait les trois :
 *
 *   ① L'ENVOI A FINI PAR RÉUSSIR — la règle d'origine (lot LIGNE-NON-ENVOYE). « Plus tard », et pas « à un
 *      moment » : un envoi réussi AVANT l'échec ne répare rien, c'est l'échec qui est venu après lui.
 *
 *   ② LE BROUILLON EST À LA CORBEILLE, ABANDONNÉ, OU SUPPRIMÉ — constat d'Arno, cas réel du brouillon 64 (« Fwd:
 *      Taxes Foncières »), devenu obsolète parce que les pièces sont parties depuis Gmail. Le bandeau réclamait
 *      un geste sur un travail que plus personne ne voulait faire.
 *      🔴 ET IL REVIENT SI LE BROUILLON REVIENT : `abandonne_le` est REMIS À NULL par la restauration depuis la
 *      corbeille (`restaurerBrouillon`), donc cette seule condition tient les deux sens. Une seconde colonne
 *      « bandeau masqué » aurait fallu la remettre à jour à la main, et se serait désynchronisée.
 *      ⚠️ UN ÉCHEC SANS BROUILLON (`brouillon_id IS NULL`) N'EST JAMAIS MASQUÉ par cette règle : il n'y a pas de
 *      travail à jeter, donc rien qui dise que la question est réglée.
 *
 *   ③ QUELQU'UN L'A IGNORÉ — le lien « Ignorer » du bandeau. On DATE la ligne, on n'efface rien : la cause et
 *      l'heure restent lisibles en base. ⚠️ SANS LA MIGRATION 284, la colonne n'est PAS nommée et le prédicat est
 *      mot pour mot celui d'avant — nommer une colonne absente ferait échouer la lecture de toute la file, donc
 *      le bandeau lui-même.
 *
 * ⚠️ UNE FONCTION, ET NON PLUS UNE CONSTANTE : le texte dépend maintenant d'une sonde. Les quatre endroits qui
 * s'en servent l'appellent, et il n'y a toujours qu'une seule écriture de la règle.
 */
function sqlEchecNonResolu(avecIgnore: boolean): string {
  return `
  f.etat = 'echec'
  AND NOT EXISTS (
    SELECT 1 FROM gestion_envoi_file f2
     WHERE f2.brouillon_id IS NOT NULL
       AND f2.brouillon_id = f.brouillon_id
       AND f2.etat = 'envoye'
       AND f2.demande_le > f.demande_le
  )
  AND NOT EXISTS (
    SELECT 1 FROM gestion_brouillon b
     WHERE b.id = f.brouillon_id
       AND b.abandonne_le IS NOT NULL
  )${avecIgnore ? `
  AND f.ignore_le IS NULL` : ''}`;
}

/** Ce qu'on met en file : exactement ce que l'envoi synchrone recevait. */
export interface DemandeEnFile {
  cleIdempotence: string;
  brouillonId: number | null;
  filId: number | null;
  repondAMessageId: number | null;
  voie: string | null;
  a: string[];
  cc: string[];
  cci: string[];
  objet: string;
  corps: string;
  corpsHtml: string | null;
  cibles: readonly unknown[];
  /**
   * 🔴 LOT RATTACHER-EN-ECRIVANT — « Interne » coché dans la modale, pour un message NEUF. Il voyage AVEC la
   * demande : sans lui, l'intention serait perdue en silence pour tout envoi mis en file — c'est-à-dire
   * précisément quand la base sait la tenir.
   */
  interne?: boolean;
  /**
   * 🔴 LOT CLASSER-AVANT-ENVOI — « Hors gestion » HÉRITÉ d'une conversation déjà marquée ainsi. Il voyage avec
   * la demande pour la même raison que « Interne » : une intention qui disparaît selon le chemin emprunté est
   * le genre de défaut qu'on ne reproduit jamais.
   */
  horsGestion?: boolean;
  /** 🔴 LOT COMPOSEUR-FENETRE-COMPLETE — la portée et les biens du suivi de fond décochés (migration 351). */
  rattachement?: RattachementBrouillon | null;
  /** 🔴🔴 (Arno, 16/12/2026) un mail de SERVICE mis en file après un échec : son expéditeur et son Message-ID (migration 571). Absent : un envoi de la boîte. */
  transport?: TransportEnFile | null;
}

/** L'état d'une ligne tel que l'écran le montre. */
export interface LigneFileAffichee {
  id: number;
  filId: number | null;
  objet: string;
  destinataires: string[];
  /** 🔴 (16/12/2026) `envoye` : parti il y a quelques minutes (« Envoyé à 14h32 »), le temps que la relève le range dans « Envoyés ». */
  etat: 'attente' | 'en_cours' | 'echec' | 'envoye';
  demandeLe: string;
  cause: string | null;
  brouillonId: number | null;
  /** 🔴 (16/12/2026) les tentatives faites, la prochaine (570 ; `null` sans elle), et l'heure du départ. */
  essais: number;
  prochaineTentativeLe: string | null;
  termineLe: string | null;
}

/** Combien de temps un envoi parti reste dit « Envoyé à … » en tête de la boîte. */
export const MINUTES_ENVOYE_VISIBLE = 15;

/**
 * 🔴 LE MARQUEUR D'UNE ALERTE. Une alerte est un mail comme un autre : elle passe par la même file. Ce préfixe
 * d'objet est ce qui permet à la file de la reconnaître et de ne JAMAIS alerter sur elle — voir `doitAlerter`.
 *
 * ⚠️ RECONNU SUR L'OBJET, et c'est assumé : l'alternative (une colonne « est_une_alerte ») serait plus propre mais
 * ajouterait une colonne à une table déjà large pour une information que l'objet porte déjà sans ambiguïté — aucun
 * mail ordinaire ne commence par ce libellé.
 */
export const PREFIXE_ALERTE = '⚠️ Mail non envoyé :';

interface LigneBrute {
  id: string;
  cle_idempotence: string;
  brouillon_id: string | null;
  fil_id: string | null;
  objet: string;
  dest_a: unknown;
  dest_cc: unknown;
  dest_cci: unknown;
  demande_le: string;
  essais: number;
  alerte_le: string | null;
  etat: string;
  derniere_erreur: string | null;
}

/** Une colonne `jsonb` de chaînes, rendue sûre. PUR. */
function listeDe(brut: unknown): string[] {
  return Array.isArray(brut) ? brut.filter((x): x is string => typeof x === 'string') : [];
}

function versLigne(r: LigneBrute): LigneFile {
  return {
    id: Number(r.id),
    cleIdempotence: r.cle_idempotence,
    // ⚠️ `bigint` arrive en CHAÎNE avec le pilote `pg` : sans `Number`, l'identifiant serait comparé comme du texte.
    brouillonId: r.brouillon_id === null ? null : Number(r.brouillon_id),
    objet: r.objet,
    destinataires: [...listeDe(r.dest_a), ...listeDe(r.dest_cc), ...listeDe(r.dest_cci)],
    demandeLe: new Date(r.demande_le),
    essais: r.essais,
    alerteLe: r.alerte_le === null ? null : new Date(r.alerte_le),
    estUneAlerte: r.objet.startsWith(PREFIXE_ALERTE),
  };
}

/**
 * MET UN ENVOI EN FILE. Rend `null` si la file n'existe pas (migration absente) — l'appelant retombe alors sur
 * l'envoi synchrone, c'est-à-dire le comportement d'avant ce lot.
 *
 * 🔴 `ON CONFLICT DO NOTHING` SUR LA CLÉ D'IDEMPOTENCE : un double-clic, un navigateur qui rejoue la requête ou un
 * rechargement pendant le compte à rebours ne mettent pas deux mails dans la file. C'est la BASE qui tranche, pas
 * un bouton désactivé — un bouton ne protège pas d'une requête rejouée.
 */
export async function mettreEnFile(
  d: DemandeEnFile, auteur: { id: number | null; libelle: string },
): Promise<number | null> {
  if (!(await fileEnvoiDisponible())) return null;
  const avecInterne = await envoiInterneFileDisponible();
  /**
   * 🔴 LOT CLASSER-AVANT-ENVOI — UNE SONDE DE PLUS (migration 289), et donc une colonne facultative de plus.
   * Deux colonnes optionnelles numérotées à la main ($15, $16…) se décalent au premier ajout, et un décalage de
   * paramètre n'échoue pas : il écrit la mauvaise valeur dans la mauvaise colonne. On les POUSSE donc.
   */
  const avecHorsGestion = await envoiHorsGestionFileDisponible();
  /* 🔴 LOT COMPOSEUR-FENETRE-COMPLETE — une colonne facultative de plus (migration 351), poussée comme les autres. */
  const avecRattachement = await envoiFileRattachementDisponible();
  /* 🔴🔴 (Arno, 16/12/2026) le transport d'un mail de service (571) : SANS la colonne, un tel mail n'est PAS mis en file (il perdrait son Message-ID
     et son expéditeur) — l'appelant retombe sur l'échec d'origine, comme avant. */
  const avecTransport = await envoiFileTransportDisponible();
  if (d.transport && !avecTransport) return null;
  const optionnelles: { nom: string; valeur: unknown }[] = [
    ...(avecInterne ? [{ nom: 'interne_demande', valeur: d.interne === true }] : []),
    ...(avecHorsGestion ? [{ nom: 'hors_gestion_demande', valeur: d.horsGestion === true }] : []),
    ...(avecRattachement ? [{ nom: 'rattachement', valeur: d.rattachement == null ? null : JSON.stringify(d.rattachement) }] : []),
    ...(avecTransport ? [{ nom: 'transport', valeur: d.transport == null ? null : JSON.stringify(d.transport) }] : []),
  ];
  // ⚠️ $1..$14 SONT LES COLONNES OBLIGATOIRES : les facultatives commencent donc à $15.
  const nomsOptionnels = optionnelles.map((o) => `, ${o.nom}`).join('');
  const placeholders = optionnelles.map((_, i) => `, $${15 + i}`).join('');
  const { rows } = await query<{ id: string }>(
    /**
     * 🔴 LOT RATTACHER-EN-ECRIVANT — LA COLONNE « interne_demande » N'EST NOMMÉE QUE SI ELLE EXISTE (migration
     * 283). Sans elle, la requête est mot pour mot celle d'avant ce lot : nommer une colonne absente ferait
     * échouer TOUT envoi mis en file, pas seulement ceux qu'on marque. Règle du module depuis le lot 4a.
     */
    `INSERT INTO gestion_envoi_file
       (cle_idempotence, brouillon_id, fil_id, repond_a_message_id, voie,
        dest_a, dest_cc, dest_cci, objet, corps, corps_html, cibles, auteur_id, auteur_libelle${nomsOptionnels})
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10, $11, $12::jsonb, $13, $14${
  placeholders})
     ON CONFLICT (cle_idempotence) DO NOTHING
     RETURNING id::text`,
    [d.cleIdempotence, d.brouillonId, d.filId, d.repondAMessageId, d.voie,
      JSON.stringify(d.a), JSON.stringify(d.cc), JSON.stringify(d.cci),
      d.objet, d.corps, d.corpsHtml, JSON.stringify(d.cibles ?? []), auteur.id, auteur.libelle,
      ...optionnelles.map((o) => o.valeur)],
  );
  // Aucune ligne rendue = la clé existait déjà : c'est un doublon, et c'est le bon résultat.
  return rows[0] ? Number(rows[0].id) : null;
}

/** Ce qu'il faut à la mise en file d'un mail de service pour ranger ses pièces : le dépôt dans le stockage de fichiers (injecté : les épreuves n'y touchent pas). */
export interface DepsMiseEnFileTransport {
  deposer(contenu: Buffer, typeMime: string | null, opts: { empreinteMessage: string; tailleMaxOctets: number }): Promise<ResultatDepotEntrant>;
}

/** 25 Mo : la limite de Gmail pour un message entier ; une pièce d'un mail de service ne la dépasse jamais. */
const TAILLE_MAX_PIECE_FILE_ENVOI = 25 * 1024 * 1024;

/** L'empreinte (sans caractère de chemin) d'un Message-ID : le préfixe de stockage des pièces d'un mail de service. PUR. */
export function empreinteMessageId(messageId: string): string {
  return createHash('sha256').update(messageId).digest('hex').slice(0, 32);
}

/**
 * ══ 🔴🔴 (Arno, 16/12/2026) UN MAIL DE SERVICE ENTRE EN FILE après un envoi direct refusé ════════════════════════════════════════════════════════════
 * « Le complément propriétaire et les mails [de la nouvelle location] passent aussi par cette file (mêmes garanties), sans changer leur contenu. » Le message est celui
 * que le service a construit (destinataires, objet, corps, HTML) ; son expéditeur et son Message-ID voyagent dans `transport` (571) pour repartir tels
 * quels. Clé d'idempotence = le Message-ID : un service qui réessaie le même message n'en met pas deux en file (il reçoit la ligne déjà en file).
 *
 * 🔴🔴 (Arno, 23h20) LES PIÈCES ET LES IMAGES INCORPORÉES ENTRENT AUSSI : leurs octets sont DÉPOSÉS dans le stockage de fichiers (MinIO,
 * `gestion/file-envoi/<empreinte du Message-ID>/…`), jamais en base ; la file garde la référence (clé), le nom et le type. Un dépôt qui échoue (stockage
 * non configuré, pièce trop lourde) rend `null` : rien n'est mis en file, l'appelant garde le comportement d'avant (l'échec est rendu au service, qui le
 * dit). `null` aussi sans la file (271) ou sans la colonne (571).
 */
export async function mettreEnFileTransport(
  m: MessageAEnvoyer, origine: string | null = null, deps: DepsMiseEnFileTransport = { deposer: deposerPieceFileEnvoi },
): Promise<number | null> {
  if (!(await fileEnvoiDisponible()) || !(await envoiFileTransportDisponible())) return null;
  const cleIdempotence = `transport:${m.messageId}`;
  // déjà en file (le service a réessayé le même message) : on rend la ligne existante, et l'on ne dépose rien deux fois
  const { rows: deja } = await query<{ id: string }>(`SELECT id::text FROM gestion_envoi_file WHERE cle_idempotence = $1`, [cleIdempotence]);
  if (deja[0]) return Number(deja[0].id);

  const empreinte = empreinteMessageId(m.messageId);
  const pieces: PieceEnStockage[] = [];
  for (const p of m.pieces ?? []) {
    const r = await deps.deposer(p.octets, p.typeMime, { empreinteMessage: empreinte, tailleMaxOctets: TAILLE_MAX_PIECE_FILE_ENVOI });
    if (!r.depose) return null;
    pieces.push({ nom: p.nom, typeMime: p.typeMime, cle: r.cle, taille: r.taille });
  }
  const images: ImageEnStockage[] = [];
  for (const i of m.imagesIntegrees ?? []) {
    const r = await deps.deposer(i.octets, i.typeMime, { empreinteMessage: empreinte, tailleMaxOctets: TAILLE_MAX_PIECE_FILE_ENVOI });
    if (!r.depose) return null;
    images.push({ cid: i.cid, nom: i.nom, typeMime: i.typeMime, cle: r.cle });
  }
  return mettreEnFile({
    cleIdempotence, brouillonId: null, filId: null, repondAMessageId: null, voie: 'service',
    a: [...m.a], cc: [...m.cc], cci: [...m.cci], objet: m.objet, corps: m.corps, corpsHtml: m.corpsHtml ?? null, cibles: [],
    transport: { de: m.de, deNom: m.deNom, messageId: m.messageId, origine, ...(pieces.length > 0 ? { pieces } : {}), ...(images.length > 0 ? { images } : {}) },
  }, { id: null, libelle: origine === null ? 'service' : `service (${origine})` });
}

/**
 * ══ 🔴 PRENDRE DES LIGNES, SANS QUE DEUX TRAVAILLEURS PRENNENT LA MÊME ═══════════════════════════════════════════
 *
 * La sélection et la prise sont dans UNE transaction : entre les deux, aucune autre passe ne peut s'intercaler.
 * `SKIP LOCKED` fait passer le second travailleur à la ligne suivante plutôt que d'attendre celle-ci.
 */
export async function lignesAPrendre(max = 5): Promise<LigneFile[]> {
  if (!(await fileEnvoiDisponible())) return [];
  // 🔴🔴 (Arno, 16/12/2026, migration 570) une ligne dont la tentative a échoué attend sa PROCHAINE TENTATIVE (5 s, 20 s, 60 s, puis 2 min) ; sans la
  //    colonne, elle est reprise à la passe suivante. `NULL` = tout de suite (lignes neuves, lignes d'avant la 570).
  const avecAttente = await envoiFileAttenteDisponible();
  return withTransaction(async (q) => {
    const { rows } = await q<LigneBrute>(
      `SELECT id::text, cle_idempotence, brouillon_id::text, fil_id::text, objet,
              dest_a, dest_cc, dest_cci, demande_le::text, essais, alerte_le::text, etat, derniere_erreur
         FROM gestion_envoi_file
        WHERE (etat = 'attente'${avecAttente ? ' AND (prochaine_tentative_le IS NULL OR prochaine_tentative_le <= now())' : ''})
           OR (etat = 'en_cours' AND (pris_le IS NULL OR pris_le < now() - ($2 || ' seconds')::interval))
        ORDER BY demande_le
        LIMIT $1
          FOR UPDATE SKIP LOCKED`,
      [max, String(BAIL_SECONDES)]);
    if (rows.length === 0) return [];
    await q(
      `UPDATE gestion_envoi_file SET etat = 'en_cours', pris_le = now(), essais = essais + 1
        WHERE id = ANY ($1::bigint[])`,
      [rows.map((r) => r.id)]);
    return rows.map(versLigne);
  });
}

/** Rend la ligne à la file : ses pièces ne sont pas prêtes. Le bail est relâché — un autre pourra la reprendre. */
export async function remettreEnAttente(id: number): Promise<void> {
  await query(
    `UPDATE gestion_envoi_file SET etat = 'attente', pris_le = NULL, essais = greatest(0, essais - 1)
      WHERE id = $1 AND etat = 'en_cours'`, [id]);
}

export async function marquerEnvoye(id: number, envoiId: number): Promise<void> {
  await query(
    `UPDATE gestion_envoi_file SET etat = 'envoye', envoi_id = $2, termine_le = now(), pris_le = NULL,
            derniere_erreur = NULL
      WHERE id = $1`, [id, envoiId]);
}

/**
 * ⚠️ (Arno, 16/12/2026) PLUS APPELÉE PAR LE TRAVAILLEUR — « plus JAMAIS de retour en brouillon automatique » : une tentative échouée est REPORTÉE
 * (`reporterTentative`), jamais marquée « Non envoyé ». Gardée telle quelle : l'état `echec` reste lisible (lignes d'avant, « Ignorer »), et un script
 * peut toujours y recourir à la main.
 */
export async function marquerEchec(id: number, cause: string): Promise<void> {
  await query(
    `UPDATE gestion_envoi_file SET etat = 'echec', termine_le = now(), pris_le = NULL, derniere_erreur = $2
      WHERE id = $1`, [id, cause.slice(0, 2000)]);
}

/**
 * ══ 🔴🔴 (Arno, 16/12/2026) LA TENTATIVE A ÉCHOUÉ : LA LIGNE RESTE EN FILE ═════════════════════════════════════════════════════════════════════════
 * « Nouvelles tentatives : 5 s, 20 s, 60 s, puis toutes les 2 min, sans limite de nombre ; plus JAMAIS de retour en brouillon automatique. »
 * La ligne rend son bail, garde sa CAUSE (en français, pour l'écran et l'alerte) et attend sa prochaine tentative (570). `termine_le` n'est pas touché :
 * rien n'est terminé. Le brouillon reste marqué envoyé : il n'y a plus de retour en brouillon, le mail est « En attente d'envoi ».
 * Sans la 570 : la cause est gardée, la ligne est reprise à la passe suivante.
 */
export async function reporterTentative(id: number, cause: string, attendreS: number): Promise<void> {
  const avecAttente = await envoiFileAttenteDisponible();
  const attente = String(Math.max(0, Math.floor(Number.isFinite(attendreS) ? attendreS : 0)));
  await query(
    `UPDATE gestion_envoi_file SET etat = 'attente', pris_le = NULL, derniere_erreur = $2${
      avecAttente ? `, prochaine_tentative_le = now() + ($3 || ' seconds')::interval` : ''}
      WHERE id = $1 AND etat = 'en_cours'`,
    avecAttente ? [id, cause.slice(0, 2000), attente] : [id, cause.slice(0, 2000)]);
}

/** 🔴 Une seule alerte, pour toujours : cette date est le second verrou, celui qui survit à un redémarrage. */
/**
 * ══ 🔴🔴 LOT PJ-APRES-VIDAGE — LA MÊME PANNE A-T-ELLE DÉJÀ ÉTÉ SIGNALÉE, IL Y A PEU ? ═══════════════════════════
 *
 * Demande d'Arno : « un échec = UN bandeau et UNE alerte ». Mesuré le 30/09/2026 : deux clics sur « transférer »
 * (14:55:31 et 14:56:53) ont produit DEUX lignes de file portant le MÊME brouillon et la MÊME cause au mot près,
 * donc DEUX alertes identiques dans la boîte — pour une seule chose à réparer.
 *
 * ⚠️ « IDENTIQUE » = MÊME BROUILLON ET MÊME CAUSE. Le brouillon est ce qui fait qu'il s'agit du MÊME message
 * (deux clics sur le même transfert le réemploient) ; la cause est ce qui fait qu'il s'agit de la MÊME panne. Un
 * autre message, ou la même reprise qui échoue AUTREMENT, mérite son alerte.
 *
 * ⚠️ UNE FENÊTRE, ET PAS « JAMAIS » : une panne réparée peut revenir, et la seconde fois doit être dite. Six
 * heures couvrent largement la rafale de clics d'une même personne sur un même message, sans jamais étouffer le
 * signal du lendemain.
 *
 * 🔴 UN BROUILLON NUL NE REGROUPE RIEN : sans lui on ne peut pas affirmer qu'il s'agit du même message, et se
 * taire sur un doute reviendrait à perdre une alerte. On préfère la dire deux fois.
 */
const FENETRE_ALERTE_IDENTIQUE = '6 hours';

export async function dejaAlerteIdentique(
  l: { id: number; brouillonId: number | null }, cause: string,
): Promise<boolean> {
  if (l.brouillonId === null) return false;
  if (!(await fileEnvoiDisponible())) return false;
  const { rows } = await query<{ n: string }>(
    `SELECT count(*)::text AS n
       FROM gestion_envoi_file f
      WHERE f.id <> $1
        AND f.brouillon_id = $2
        AND f.derniere_erreur = $3
        AND f.alerte_le IS NOT NULL
        AND f.alerte_le > now() - interval '${FENETRE_ALERTE_IDENTIQUE}'`,
    [l.id, l.brouillonId, cause]);
  return Number(rows[0]?.n ?? '0') > 0;
}

export async function marquerAlerte(id: number): Promise<void> {
  await query(`UPDATE gestion_envoi_file SET alerte_le = now() WHERE id = $1 AND alerte_le IS NULL`, [id]);
}

/**
 * REMET LE BROUILLON DANS LES BROUILLONS, avec tout son contenu et ses pièces déjà récupérées.
 *
 * ⚠️ (Arno, 16/12/2026) PLUS APPELÉE PAR LE TRAVAILLEUR : « plus JAMAIS de retour en brouillon automatique ». Gardée pour un geste à la main.
 *
 * 🔴 ON ANNULE LE MARQUAGE, ON NE RECRÉE RIEN. Le brouillon n'a jamais été supprimé — il portait seulement
 * `envoye_le`, qui le faisait quitter la liste. L'effacer le fait réapparaître tel qu'il était, pièces comprises.
 * Recréer une ligne perdrait l'identifiant, donc le lien de l'alerte, donc les pièces.
 */
export async function remettreEnBrouillon(brouillonId: number | null): Promise<void> {
  if (brouillonId === null) return;
  await query(
    `UPDATE gestion_brouillon SET envoye_le = NULL, abandonne_le = NULL, maj_le = now() WHERE id = $1`,
    [brouillonId]);
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   LES PIÈCES À RÉCUPÉRER EN TÂCHE DE FOND
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * LES PIÈCES À PRENDRE. Même mécanique de verrou que les lignes de file, et pour la même raison.
 *
 * ⚠️ L'ATTENTE AVANT REPRISE EST RESPECTÉE ICI : une pièce qui vient d'échouer n'est pas reprise dans la seconde.
 * Réessayer tout de suite sur un service qui vient de dire « trop de requêtes » est la meilleure façon de se faire
 * refuser plus longtemps.
 */
export async function piecesAPrendre(max = 4): Promise<PieceAFond[]> {
  if (!(await fileEnvoiDisponible())) return [];
  return withTransaction(async (q) => {
    const { rows } = await q<{ id: string; nom_fichier: string; source_drive_id: string; essais: number }>(
      `SELECT id::text, nom_fichier, source_drive_id, essais
         FROM gestion_brouillon_piece
        WHERE etat = 'attente' AND retire_le IS NULL AND source_drive_id IS NOT NULL
          AND (pris_le IS NULL OR pris_le < now() - (($2 * greatest(essais, 1)) || ' seconds')::interval)
        ORDER BY cree_le
        LIMIT $1
          FOR UPDATE SKIP LOCKED`,
      [max, String(attenteAvantReprise(0))]);
    if (rows.length === 0) return [];
    await q(`UPDATE gestion_brouillon_piece SET pris_le = now(), essais = essais + 1
              WHERE id = ANY ($1::bigint[])`, [rows.map((r) => r.id)]);
    return rows.map((r) => ({
      id: Number(r.id), nom: r.nom_fichier, driveId: r.source_drive_id, essais: r.essais,
    }));
  });
}

/**
 * MARQUE UNE PIÈCE. `prete` pose aussi la clé de stockage et la taille RÉELLE des octets.
 *
 * 🔴 LA TAILLE RÉELLE REMPLACE CELLE DU DRIVE, et c'est le second contrôle de taille annoncé dans `fileEnvoi.ts` :
 * on a accepté la pièce sur la foi de ses métadonnées, on la mesure vraiment quand elle arrive.
 */
export async function marquerPiece(
  id: number, m: { etat: EtatPiece; erreur?: string | null; cleStockage?: string; taille?: number },
): Promise<void> {
  if (m.etat === 'prete') {
    await query(
      `UPDATE gestion_brouillon_piece
          SET etat = 'prete', pris_le = NULL, derniere_erreur = NULL,
              cle_stockage = coalesce($2, cle_stockage),
              taille_octets = coalesce($3::bigint, taille_octets)
        WHERE id = $1`, [id, m.cleStockage ?? null, m.taille ?? null]);
    return;
  }
  await query(
    `UPDATE gestion_brouillon_piece SET etat = $2, pris_le = NULL, derniere_erreur = $3 WHERE id = $1`,
    [id, m.etat, (m.erreur ?? '').slice(0, 2000) || null]);
}

/**
 * L'ÉTAT DES PIÈCES D'UN BROUILLON, et le NOM de la première qui a échoué.
 *
 * ⚠️ LES PIÈCES RETIRÉES SONT IGNORÉES : entre le clic et l'envoi, une pièce a pu être retirée. Une pièce échouée
 * puis retirée ne doit pas empêcher le mail de partir — c'est ce que la personne a demandé en la retirant.
 */
export async function etatDesPieces(
  brouillonId: number | null,
): Promise<{ etats: EtatPiece[]; premiereEchouee: string | null }> {
  if (brouillonId === null || !(await fileEnvoiDisponible())) return { etats: [], premiereEchouee: null };
  const { rows } = await query<{ etat: string; nom_fichier: string }>(
    `SELECT etat, nom_fichier FROM gestion_brouillon_piece
      WHERE brouillon_id = $1 AND retire_le IS NULL
      ORDER BY cree_le`, [brouillonId]);
  const etats = rows.map((r) => (r.etat === 'attente' || r.etat === 'echec' ? r.etat : 'prete') as EtatPiece);
  const echouee = rows.find((r) => r.etat === 'echec');
  return { etats, premiereEchouee: echouee?.nom_fichier ?? null };
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   CE QUE L'ÉCRAN MONTRE
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * LES ENVOIS QUI NE SONT PAS (ENCORE) PARTIS, pour les montrer dans « Envoyés » et dans le fil.
 *
 * 🔴 POURQUOI ILS S'AFFICHENT. Demande d'Arno : « le mail apparaît dans Envoyés exactement comme un mail parti ».
 * Un mail qui disparaît de Brouillons sans apparaître ailleurs pendant une minute est un mail qu'on croit perdu —
 * et qu'on réécrit. Ces lignes comblent l'intervalle entre la remise à Gmail et la capture par la relève.
 *
 * ⚠️ LES LIGNES `envoye` NE SONT PAS RENDUES : le vrai message, capturé par la relève, prendra leur place. Les
 * afficher toutes les deux donnerait le mail en double dans la liste.
 */
export async function envoisEnCours(filId?: number | null): Promise<LigneFileAffichee[]> {
  if (!(await fileEnvoiDisponible())) return [];
  const avecIgnore = await envoiIgnoreDisponible();
  // 🔴 (16/12/2026, 570) la prochaine tentative ; sans la colonne : `null` (l'écran dit « nouvelle tentative dans quelques secondes »)
  const avecAttente = await envoiFileAttenteDisponible();
  /**
   * 🔴 LOT LIGNE-NON-ENVOYE — UN ÉCHEC RÉPARÉ NE S'AFFICHE PLUS ICI NON PLUS.
   *
   * Trouvé en essayant : après un renvoi réussi, la LISTE avait bien retiré la capsule et le BANDEAU la montrait
   * encore. Deux écrans, deux vérités sur le même fait — et c'est le bandeau qu'on croit, puisqu'il est en tête.
   * La règle d'exclusion est donc la MÊME que celle de la liste (`sqlEchecNonResolu`), et elle vit à un seul
   * endroit : une seconde copie divergerait le jour où l'une des deux changerait.
   *
   * ⚠️ ELLE NE S'APPLIQUE QU'AUX ÉCHECS : un envoi encore en route (`attente`, `en_cours`) n'a rien à réparer, et
   * doit se montrer tel quel — c'est lui qui comble l'intervalle entre le clic et la capture par la relève.
   */
  // 🔴🔴 (Arno, 16/12/2026) « Envoi en cours » → « Envoyé à 14h32 » : un envoi PARTI reste dit quelques minutes en tête de la boîte (le temps que la
  //    relève le range dans « Envoyés ») — ce que la personne qui a cliqué attend de lire. Il n'entre pas dans les listes (il y serait en double).
  const { rows } = await query<LigneBrute & { prochaine_tentative_le: string | null; termine_le: string | null }>(
    `SELECT f.id::text, f.cle_idempotence, f.brouillon_id::text, f.fil_id::text, f.objet,
            f.dest_a, f.dest_cc, f.dest_cci, f.demande_le::text AS demande_le, f.essais,
            f.alerte_le::text AS alerte_le, f.etat, f.derniere_erreur, f.termine_le::text AS termine_le,
            ${avecAttente ? 'f.prochaine_tentative_le::text' : 'NULL::text'} AS prochaine_tentative_le
       FROM gestion_envoi_file f
      WHERE (f.etat IN ('attente', 'en_cours') OR (${sqlEchecNonResolu(avecIgnore)})
             OR (f.etat = 'envoye' AND f.termine_le > now() - ($2 || ' minutes')::interval))
        AND ($1::bigint IS NULL OR f.fil_id = $1)
      ORDER BY f.demande_le DESC
      LIMIT 50`,
    [filId ?? null, String(MINUTES_ENVOYE_VISIBLE)]);
  return rows.map((r) => ({
    id: Number(r.id),
    filId: r.fil_id === null ? null : Number(r.fil_id),
    objet: r.objet,
    destinataires: [...listeDe(r.dest_a), ...listeDe(r.dest_cc)],
    etat: (r.etat === 'echec' ? 'echec' : r.etat === 'en_cours' ? 'en_cours' : r.etat === 'envoye' ? 'envoye' : 'attente'),
    demandeLe: r.demande_le,
    cause: r.derniere_erreur,
    brouillonId: r.brouillon_id === null ? null : Number(r.brouillon_id),
    essais: r.essais,
    prochaineTentativeLe: r.prochaine_tentative_le,
    termineLe: r.termine_le,
  }));
}

/** 🔴 (Arno, 16/12/2026) LE COMPTEUR de la boîte : les mails pas encore partis (en attente ou en cours d'envoi). LECTURE SEULE. */
export async function compterEnAttente(): Promise<number> {
  if (!(await fileEnvoiDisponible())) return 0;
  const { rows } = await query<{ n: string }>(`SELECT count(*)::text AS n FROM gestion_envoi_file WHERE etat IN ('attente', 'en_cours')`);
  return Number(rows[0]?.n ?? '0');
}

/**
 * ══ 🔴🔴 (Arno, 16/12/2026) « RÉESSAYER MAINTENANT » ══════════════════════════════════════════════════════════════════════════════════════════════
 * La ligne en attente est rendue prenable TOUT DE SUITE (sa prochaine tentative : maintenant), et les pièces de son brouillon déclarées perdues
 * (trois essais) reçoivent une nouvelle chance (remises « en attente », compteur à zéro). Rien d'autre ne change : ni la cause (le travailleur
 * l'écrasera à la prochaine tentative), ni le compte des tentatives, ni le brouillon. Une ligne partie, en cours de prise ou en échec d'avant ce lot
 * n'est pas touchée. Rend `true` si la ligne a été relancée. Sans la 570 : la ligne est déjà prenable à chaque passe — seules les pièces sont remises.
 */
export async function reessayerMaintenant(id: number): Promise<boolean> {
  if (!Number.isSafeInteger(id) || id <= 0 || !(await fileEnvoiDisponible())) return false;
  const avecAttente = await envoiFileAttenteDisponible();
  const { rowCount } = await query(
    `UPDATE gestion_envoi_file SET ${avecAttente ? 'prochaine_tentative_le = now()' : 'pris_le = pris_le'} WHERE id = $1 AND etat = 'attente'`, [id]);
  if ((rowCount ?? 0) === 0) return false;
  await query(
    `UPDATE gestion_brouillon_piece SET etat = 'attente', essais = 0, pris_le = NULL, derniere_erreur = NULL
      WHERE etat = 'echec' AND retire_le IS NULL
        AND brouillon_id = (SELECT brouillon_id FROM gestion_envoi_file WHERE id = $1 AND brouillon_id IS NOT NULL)`, [id]);
  return true;
}

/** Le contenu complet d'une ligne, pour l'envoi réel. Lu au dernier moment, comme les pièces. */
export async function lireDemande(id: number): Promise<(DemandeEnFile & {
  auteurId: number | null; auteurLibelle: string;
}) | null> {
  const { rows } = await query<{
    cle_idempotence: string; brouillon_id: string | null; fil_id: string | null;
    repond_a_message_id: string | null; voie: string | null; dest_a: unknown; dest_cc: unknown; dest_cci: unknown;
    objet: string; corps: string; corps_html: string | null; cibles: unknown;
    interne_demande: boolean | null;
    hors_gestion_demande: boolean | null;
    rattachement: unknown;
    transport: unknown;
    auteur_id: string | null; auteur_libelle: string;
  }>(
    `SELECT cle_idempotence, brouillon_id::text, fil_id::text, repond_a_message_id::text, voie,
            dest_a, dest_cc, dest_cci, objet, corps, corps_html, cibles, auteur_id::text, auteur_libelle${
    await envoiInterneFileDisponible() ? ', interne_demande' : ', NULL::boolean AS interne_demande'}${
    await envoiHorsGestionFileDisponible()
      ? ', hors_gestion_demande' : ', NULL::boolean AS hors_gestion_demande'}${
    await envoiFileRattachementDisponible() ? ', rattachement' : ', NULL::jsonb AS rattachement'}${
    await envoiFileTransportDisponible() ? ', transport' : ', NULL::jsonb AS transport'}
       FROM gestion_envoi_file WHERE id = $1`, [id]);
  const r = rows[0];
  if (!r) return null;
  return {
    cleIdempotence: r.cle_idempotence,
    brouillonId: r.brouillon_id === null ? null : Number(r.brouillon_id),
    filId: r.fil_id === null ? null : Number(r.fil_id),
    repondAMessageId: r.repond_a_message_id === null ? null : Number(r.repond_a_message_id),
    voie: r.voie,
    a: listeDe(r.dest_a), cc: listeDe(r.dest_cc), cci: listeDe(r.dest_cci),
    objet: r.objet, corps: r.corps, corpsHtml: r.corps_html,
    cibles: Array.isArray(r.cibles) ? r.cibles : [],
    interne: r.interne_demande === true,
    horsGestion: r.hors_gestion_demande === true,
    rattachement: rattachementRecu(r.rattachement),
    transport: transportRecu(r.transport),
    auteurId: r.auteur_id === null ? null : Number(r.auteur_id),
    auteurLibelle: r.auteur_libelle,
  };
}

/** Le nombre d'essais au-delà duquel on renonce — exposé pour que l'écran puisse l'expliquer. */
export { ESSAIS_MAX };

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   🔴 LOT LIGNE-NON-ENVOYE — LA CAPSULE ROUGE DANS « ENVOYÉS » ET DANS LE FIL
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

interface LigneEchec {
  id: string;
  fil_id: string | null;
  objet: string;
  dest_a: unknown;
  dest_cc: unknown;
  derniere_erreur: string | null;
  demande_le: string;
  brouillon_id: string | null;
}

function versMention(r: LigneEchec): MentionNonEnvoye {
  return {
    fileId: Number(r.id),
    filId: r.fil_id === null ? null : Number(r.fil_id),
    objet: r.objet,
    destinataires: [...listeDe(r.dest_a), ...listeDe(r.dest_cc)],
    cause: r.derniere_erreur,
    demandeLe: r.demande_le,
    brouillonId: r.brouillon_id === null ? null : Number(r.brouillon_id),
  };
}

const CHAMPS_ECHEC = `f.id::text, f.fil_id::text, f.objet, f.dest_a, f.dest_cc, f.derniere_erreur,
  f.demande_le::text AS demande_le, f.brouillon_id::text`;

/**
 * LES MAILS NON ENVOYÉS À MONTRER DANS « ENVOYÉS ».
 *
 * ⚠️ BORNÉ, ET C'EST VOLONTAIRE. Une file saine n'a aucun échec ; une file malade en a quelques-uns. Si elle en
 * avait deux cents, les afficher tous ferait une page illisible — et le bandeau en tête, lui, les porte déjà.
 *
 * ⚠️ SANS LA MIGRATION 271, aucune requête n'est émise et la liste est vide : les écrans sont alors EXACTEMENT
 * ceux d'avant, sans capsule et sans ligne de plus.
 */
export async function nonEnvoyesAMontrer(limite = 30): Promise<MentionNonEnvoye[]> {
  if (!(await fileEnvoiDisponible())) return [];
  const { rows } = await query<LigneEchec>(
    `SELECT ${CHAMPS_ECHEC}
       FROM gestion_envoi_file f
      WHERE ${sqlEchecNonResolu(await envoiIgnoreDisponible())}
      ORDER BY f.demande_le DESC
      LIMIT $1`, [Math.min(Math.max(1, limite), 100)]);
  return rows.map(versMention);
}

/**
 * LES MAILS NON ENVOYÉS D'UN ÉCHANGE — pour la capsule POSÉE SUR LE MESSAGE, dans le fil.
 *
 * ⚠️ UNE SEULE REQUÊTE POUR TOUTE LA PAGE, comme les avis de non-remise juste à côté : une requête par ligne se
 * verrait à l'écran, pour découvrir presque toujours qu'il n'y a rien à dire.
 */
export async function nonEnvoyesDesFils(filIds: readonly number[]): Promise<Map<number, MentionNonEnvoye>> {
  const ids = [...new Set(filIds.filter((n) => Number.isSafeInteger(n) && n > 0))];
  if (ids.length === 0 || !(await fileEnvoiDisponible())) return new Map();
  const { rows } = await query<LigneEchec>(
    `SELECT ${CHAMPS_ECHEC}
       FROM gestion_envoi_file f
      WHERE ${sqlEchecNonResolu(await envoiIgnoreDisponible())} AND f.fil_id = ANY ($1::bigint[])
      ORDER BY f.demande_le`, [ids]);
  // Le PLUS RÉCENT gagne (l'ordre croissant fait que le dernier écrit écrase) : une ligne ne porte qu'une capsule,
  //   et c'est le dernier état qui intéresse.
  const parFil = new Map<number, MentionNonEnvoye>();
  for (const r of rows) {
    const m = versMention(r);
    if (m.filId !== null) parFil.set(m.filId, m);
  }
  return parFil;
}

/**
 * ══ 🔴🔴 LOT BANDEAU-ET-BROUILLONS — IGNORER UN ÉCHEC, ET REVENIR DESSUS ══════════════════════════════════════
 *
 * Arno : « un lien “Ignorer” qui masque le bandeau durablement pour cet échec, SANS RIEN SUPPRIMER ».
 *
 * 🔴 ON DATE, ON N'EFFACE PAS — la règle du module, la même que « abandonner » un brouillon. La ligne garde sa
 * cause, son heure et ses destinataires ; elle cesse seulement d'appeler à l'écran. Un échec effacé, c'est un
 * incident dont plus rien ne garde la trace le jour où l'on cherche pourquoi un mail n'est pas parti.
 *
 * ⚠️ RÉVERSIBLE PAR CONSTRUCTION (`ignorer = false` remet la colonne à NULL) : tout geste du module qui masque
 * quelque chose doit pouvoir se défaire, sinon c'est une suppression qui n'ose pas dire son nom.
 *
 * ⚠️ SANS LA MIGRATION 284, LA FONCTION REND `false` SANS RIEN ÉCRIRE, et l'écran n'offre pas le lien.
 */
export async function ignorerEchecEnvoi(
  id: number, ignorer: boolean, par: { id: number | null; libelle: string },
): Promise<boolean> {
  if (!Number.isSafeInteger(id) || id <= 0) return false;
  if (!(await fileEnvoiDisponible()) || !(await envoiIgnoreDisponible())) return false;
  const { rowCount } = await query(
    ignorer
      ? `UPDATE gestion_envoi_file
            SET ignore_le = now(), ignore_par = $2, ignore_par_libelle = $3
          WHERE id = $1 AND etat = 'echec' AND ignore_le IS NULL`
      : `UPDATE gestion_envoi_file
            SET ignore_le = NULL, ignore_par = NULL, ignore_par_libelle = NULL
          WHERE id = $1 AND ignore_le IS NOT NULL`,
    ignorer ? [id, par.id, par.libelle] : [id]);
  return (rowCount ?? 0) > 0;
}

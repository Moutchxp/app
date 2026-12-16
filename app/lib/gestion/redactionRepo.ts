/**
 * LOT 5e — BROUILLONS ET REGISTRE DES ENVOIS. IMPUR (base).
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 UN BROUILLON N'EST JAMAIS SUPPRIMÉ. Abandonné, il est DATÉ. Trois paragraphes écrits puis une fenêtre fermée par
 * mégarde, c'est du travail humain : un DELETE ici le perdrait sans bruit, et personne ne saurait jamais qu'il a existé.
 *
 * 🔴 LA LIGNE D'ENVOI EST ÉCRITE AVANT L'APPEL RÉSEAU. Si l'application tombe entre l'appel et la réponse de Gmail, la
 * ligne reste `en_cours` : on SAIT qu'un mail est peut-être parti, au lieu de ne rien savoir. C'est le patron du
 * journal de passes (migration 228), et pour la même raison.
 *
 * 🔴 L'IDEMPOTENCE EST TRANCHÉE PAR LA BASE, jamais par le code : `cle_idempotence` est UNIQUE, et un second envoi
 * avec la même clé retombe sur la ligne existante. Un verrou applicatif ne survivrait pas à deux processus, et deux
 * mails partis au même correspondant ne se rattrapent pas.
 *
 * ⚠️ PIÈGE DU DÉPÔT — `withTransaction` COMMITE au retour normal : on LIT, on REFUSE, puis seulement on ÉCRIT. Jamais
 * l'inverse (cf. `piege-withtransaction-refus-apres-update`).
 * ⚠️ PIÈGE DU DÉPÔT — `pg` rend les `bigint` en CHAÎNE : tout identifiant est converti explicitement.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
import { query, withTransaction } from '../db/client';
import type { CibleBrouillon, VoieRedaction } from './redaction';
import { rattachementRecu, type RattachementBrouillon } from './rattachementBrouillon';
// LOT EDITEUR-PJ — le brouillon garde enfin sa mise en forme. Sondé, et réassaini côté serveur.
import {
  brouillonClassementDisponible, brouillonEnvoiNonAboutiDisponible, brouillonHorsGestionDisponible, brouillonHtmlDisponible,
  brouillonRattachementDisponible, corbeilleBrouillonDisponible,
} from './schema';
import type { MotifNonAbouti } from './envoiNonAbouti';
import { assainirHtml } from './htmlMail';

export interface Auteur { id: number | null; libelle: string }

export interface BrouillonEnBase {
  id: number;
  filId: number | null;
  repondAMessageId: number | null;
  voie: VoieRedaction;
  a: string[];
  cc: string[];
  cci: string[];
  objet: string;
  corps: string;
  /**
   * 🔴 LOT EDITEUR-PJ — LE CORPS EN TEXTE MIS EN FORME, ENFIN GARDÉ.
   *
   * La colonne existait depuis la migration 265, et RIEN NE L'ÉCRIVAIT : on enregistrait la version texte seule.
   * Un brouillon rouvert revenait donc en texte brut — gras, couleurs, listes et retraits perdus, sans le moindre
   * message. La mise en forme était juste à l'écran, juste dans le mail envoyé, et perdue entre les deux.
   *
   * `null` = brouillon d'avant ce lot, ou migration 265 absente : l'éditeur retombe sur `corps`, exactement comme
   * il le faisait déjà (`texteVersHtml`).
   */
  corpsHtml: string | null;
  citation: string | null;
  auteurLibelle: string;
  majLe: string;
  /**
   * ══ 🔴🔴 LOT CLASSER-DEUX-BOUTONS — LE CLASSEMENT SURVIT À LA FERMETURE DE LA FENÊTRE ══════════════════════
   *
   * Les biens cochés et « Interne » ne vivaient que dans l'état React de la fenêtre de rédaction. Fermer la
   * fenêtre, ou recharger la page, et le travail de classement était perdu EN SILENCE : on pouvait cocher six
   * biens, rouvrir le brouillon le lendemain, et ne plus rien trouver.
   *
   * ⚠️ `[]` ET `false` SANS LA MIGRATION 285 : le classement se comporte alors comme avant ce lot — il vit le
   * temps de la fenêtre, et l'écran le dit plutôt que de laisser croire qu'il est gardé.
   */
  cibles: CibleBrouillon[];
  interne: boolean;
  /**
   * 🔴 LOT CLASSER-AVANT-ENVOI — « HORS GESTION » HÉRITÉ d'une conversation déjà marquée ainsi. Jamais choisi
   * dans la fenêtre : il n'y a pas de bouton pour lui. `false` sans la migration 289, comme `[]`/`false`
   * ci-dessus sans la 285 — l'héritage vit alors le temps de la fenêtre, et l'écran le dit.
   */
  horsGestion: boolean;
  /**
   * 🔴 LOT COMPOSEUR-FENETRE-COMPLETE — la portée du suivi et les biens du suivi de fond décochés, choisis dans la
   * fenêtre « Bien(s) rattaché(s) à ce mail ». `null` sans la migration 351, ou tant que rien n'a été choisi.
   */
  rattachement: RattachementBrouillon | null;
  /**
   * 🔴🔴 (Arno, 17/12/2026) « ENVOI NON ABOUTI » : l'écran n'a pas pu joindre le serveur pendant 10 minutes, ou la fenêtre a été fermée pendant
   * l'attente (migration 572). `null` = brouillon ordinaire, ou colonne absente. La liste met ces brouillons EN TÊTE ; l'envoi réussi efface la marque.
   */
  envoiNonAboutiLe: string | null;
  envoiNonAboutiMotif: string | null;
}

const INSTANT = (c: string) => `to_char(${c} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;

const CHAMPS_BROUILLON = `id::int AS id, fil_id::int AS fil_id, repond_a_message_id::int AS repond_a_message_id,
  voie, dest_a, dest_cc, dest_cci, objet, corps, citation, auteur_libelle, ${INSTANT('maj_le')} AS maj_le`;

/**
 * 🔴 LOT CLASSER-DEUX-BOUTONS — LES DEUX COLONNES DU CLASSEMENT, nommées SEULEMENT si elles existent. Sans la
 * migration 285, on rend les valeurs neutres (`[]`, `false`) : la lecture des brouillons reste intacte.
 */
function champsClassement(avec: boolean): string {
  return avec
    ? ', cibles, interne'
    : ", '[]'::jsonb AS cibles, false AS interne";
}

/**
 * 🔴 LOT CLASSER-AVANT-ENVOI — LA MÊME RÈGLE POUR « HORS GESTION », mais une sonde À PART (migration 289) : les
 * colonnes peuvent diverger si une migration est appliquée à moitié, et ce qui compte ici est de ne JAMAIS nommer
 * une colonne absente — ce serait la lecture des brouillons entière qui tomberait.
 */
function champHorsGestion(avec: boolean): string {
  return avec ? ', hors_gestion' : ', false AS hors_gestion';
}

/**
 * 🔴 LOT EDITEUR-PJ — LES CHAMPS, AVEC OU SANS LA COLONNE `corps_html` (migration 265).
 *
 * ⚠️ LA COLONNE N'EST NOMMÉE QUE SI ELLE EXISTE. La sonder puis choisir le SQL est la règle de tout le module :
 * nommer une colonne absente ferait échouer la lecture des brouillons ENTIÈRE, pas seulement la mise en forme.
 */
/** 🔴🔴 (17/12/2026) la marque « envoi non abouti » (572) : nommée SEULEMENT si la colonne existe, comme toutes les autres. */
function champsNonAbouti(avec: boolean): string {
  return avec
    ? `, ${INSTANT('envoi_non_abouti_le')} AS envoi_non_abouti_le, envoi_non_abouti_motif`
    : ', NULL::text AS envoi_non_abouti_le, NULL::text AS envoi_non_abouti_motif';
}

function champs(avecHtml: boolean, avecClassement = false, avecHorsGestion = false, avecRattachement = false, avecNonAbouti = false): string {
  /* 🔴 LOT COMPOSEUR-FENETRE-COMPLETE — la colonne de la 351 vient EN TÊTE : les colonnes d'avant gardent leur forme. */
  return (avecRattachement ? 'rattachement, ' : 'NULL::jsonb AS rattachement, ')
    + (avecHtml ? `${CHAMPS_BROUILLON}, corps_html` : `${CHAMPS_BROUILLON}, NULL::text AS corps_html`)
    /* (17/12/2026) la marque de la 572 AVANT « hors gestion » : `hors_gestion` reste la dernière colonne nommée, comme les épreuves le lisent. */
    + champsClassement(avecClassement) + champsNonAbouti(avecNonAbouti) + champHorsGestion(avecHorsGestion);
}

interface LigneBrouillon {
  id: number; fil_id: number | null; repond_a_message_id: number | null; voie: string;
  dest_a: unknown; dest_cc: unknown; dest_cci: unknown; objet: string; corps: string;
  citation: string | null; auteur_libelle: string; maj_le: string; corps_html: string | null;
  cibles: unknown; interne: boolean | null; hors_gestion: boolean | null; rattachement?: unknown;
  envoi_non_abouti_le?: string | null; envoi_non_abouti_motif?: string | null;
}

/**
 * 🔴 UNE COLONNE `jsonb` DE CIBLES, RENDUE SÛRE. Tout ce qui n'a pas la forme attendue est écarté SILENCIEUSEMENT
 * plutôt que de faire échouer la lecture du brouillon : une cible abîmée ne doit pas emporter le texte écrit.
 *
 * ⚠️ `sorte` EST VÉRIFIÉE contre la liste fermée : une valeur inconnue en base ne doit pas entrer dans le type.
 */
function ciblesDe(brut: unknown): CibleBrouillon[] {
  if (!Array.isArray(brut)) return [];
  const out: CibleBrouillon[] = [];
  for (const x of brut) {
    if (typeof x !== 'object' || x === null) continue;
    const c = x as Record<string, unknown>;
    if (c.sorte !== 'lot' && c.sorte !== 'evenement') continue;
    if (typeof c.libelle !== 'string') continue;
    out.push({
      sorte: c.sorte,
      cle: typeof c.cle === 'string' ? c.cle : null,
      id: typeof c.id === 'number' ? c.id : null,
      libelle: c.libelle,
      /**
       * 🔴 LOT CLASSER-SUR-CHAQUE-MAIL — LA CATÉGORIE, relue dans la colonne `jsonb` (aucune migration). Elle est
       * vérifiée contre la liste fermée comme `sorte` : une valeur inconnue en base ne doit pas entrer dans le
       * type. Absente ⇒ absente, et le résumé la compte comme « logement » (règle de `categorieBien`).
       */
      ...(c.categorie === 'logement' || c.categorie === 'parking' || c.categorie === 'cave'
        ? { categorie: c.categorie } : {}),
    });
  }
  return out;
}

/** Une colonne `jsonb` de chaînes, rendue sûre : tout ce qui n'est pas un tableau de textes devient une liste vide. PUR. */
function listeDe(brut: unknown): string[] {
  return Array.isArray(brut) ? brut.filter((x): x is string => typeof x === 'string') : [];
}

function versBrouillon(r: LigneBrouillon): BrouillonEnBase {
  const voies: VoieRedaction[] = ['repondre', 'repondre_tous', 'transferer', 'nouveau'];
  return {
    id: r.id, filId: r.fil_id, repondAMessageId: r.repond_a_message_id,
    voie: (voies as string[]).includes(r.voie) ? (r.voie as VoieRedaction) : 'nouveau',
    a: listeDe(r.dest_a), cc: listeDe(r.dest_cc), cci: listeDe(r.dest_cci),
    objet: r.objet, corps: r.corps, corpsHtml: r.corps_html, citation: r.citation,
    auteurLibelle: r.auteur_libelle, majLe: r.maj_le,
    cibles: ciblesDe(r.cibles), interne: r.interne === true, horsGestion: r.hors_gestion === true,
    rattachement: rattachementRecu(r.rattachement ?? null),
    envoiNonAboutiLe: typeof r.envoi_non_abouti_le === 'string' ? r.envoi_non_abouti_le : null,
    envoiNonAboutiMotif: typeof r.envoi_non_abouti_motif === 'string' ? r.envoi_non_abouti_motif : null,
  };
}

/**
 * ENREGISTRE un brouillon : une ligne par échange et par auteur, mise à jour à chaque frappe calmée. On ne crée pas
 * une ligne de plus à chaque sauvegarde — sans quoi une demi-heure d'écriture laisserait cent brouillons identiques.
 *
 * 🔒 L'AUTEUR VIENT DE LA SESSION, jamais du navigateur : invariant du lot 5-DROITS, et la seule façon qu'un journal
 * d'envoi veuille dire quelque chose.
 */
export async function enregistrerBrouillon(
  b: { id?: number | null; filId: number | null; repondAMessageId: number | null; voie: VoieRedaction;
       a: string[]; cc: string[]; cci: string[]; objet: string; corps: string; corpsHtml?: string | null;
       citation: string | null;
       /** 🔴 LOT CLASSER-DEUX-BOUTONS — le classement décidé dans la fenêtre. Absent ⇒ inchangé en base. */
       cibles?: readonly CibleBrouillon[]; interne?: boolean;
       /** 🔴 LOT CLASSER-AVANT-ENVOI — « Hors gestion » hérité de la conversation. Absent ⇒ faux. */
       horsGestion?: boolean;
       /** 🔴 LOT COMPOSEUR-FENETRE-COMPLETE — la portée et les biens du fond décochés. Absent ⇒ inchangé en base. */
       rattachement?: RattachementBrouillon | null },
  auteur: Auteur,
): Promise<BrouillonEnBase> {
  /**
   * 🔴 LOT EDITEUR-PJ — LE HTML EST ENREGISTRÉ, s'il y a une colonne pour l'accueillir (migration 265).
   *
   * ⚠️ SONDÉ HORS TRANSACTION, comme partout dans ce module : une requête qui nommerait une colonne absente ferait
   * échouer TOUT l'enregistrement du brouillon, pas seulement la mise en forme. Sans la colonne, on enregistre ce
   * qu'on enregistrait avant — la version texte — et rien ne casse.
   *
   * ⚠️ RÉASSAINI ICI AUSSI. L'écran assainit déjà, mais c'est le serveur qui ne peut pas être contourné : la même
   * règle qu'à l'envoi, au même endroit du raisonnement.
   */
  const avecHtml = await brouillonHtmlDisponible();
  /**
   * 🔴 LOT CLASSER-DEUX-BOUTONS — SONDÉ HORS TRANSACTION, comme le HTML juste au-dessus, et pour la même raison :
   * nommer une colonne absente ferait échouer TOUT l'enregistrement du brouillon, donc perdre le texte écrit.
   */
  const avecClassement = await brouillonClassementDisponible();
  /**
   * 🔴 LOT CLASSER-AVANT-ENVOI — UNE TROISIÈME SONDE, séparée des deux autres (migration 289). Même raison
   * qu'au-dessus, et une de plus : trois colonnes facultatives écrites à la main avec des `$11`/`$12`/`$13`
   * calculés en tête finissent par se décaler d'un cran — et un décalage de paramètre n'échoue pas, il écrit la
   * mauvaise valeur dans la mauvaise colonne. On NUMÉROTE DONC LES PARAMÈTRES EN LES POUSSANT (voir `ajouter`).
   */
  const avecHorsGestion = await brouillonHorsGestionDisponible();
  /* 🔴 LOT COMPOSEUR-FENETRE-COMPLETE — une quatrième sonde (migration 351). Absent de la demande ⇒ colonne non touchée. */
  const avecRattachement = b.rattachement !== undefined && await brouillonRattachementDisponible();
  const lireRattachement = await brouillonRattachementDisponible();
  const cibles = JSON.stringify(b.cibles ?? []);
  const interne = b.interne === true;
  const horsGestion = b.horsGestion === true;
  const html = avecHtml
    ? (typeof b.corpsHtml === 'string' && b.corpsHtml.trim() !== '' ? assainirHtml(b.corpsHtml) : null)
    : null;
  const valeurs = [
    b.filId, b.repondAMessageId, b.voie,
    JSON.stringify(b.a), JSON.stringify(b.cc), JSON.stringify(b.cci),
    b.objet, b.corps, b.citation, auteur.id, auteur.libelle,
  ];

  /**
   * 🔴 LES COLONNES FACULTATIVES, DÉCRITES UNE SEULE FOIS. Chaque entrée dit son nom, sa transtypage éventuel et
   * sa valeur ; la numérotation est DÉRIVÉE de l'ordre où on les pousse, jamais écrite à la main. Les deux
   * requêtes (mise à jour et insertion) lisent la même liste : elles ne peuvent donc plus diverger.
   */
  const optionnelles: { nom: string; cast: string; valeur: unknown }[] = [
    ...(avecHtml ? [{ nom: 'corps_html', cast: '', valeur: html }] : []),
    ...(avecClassement ? [
      { nom: 'cibles', cast: '::jsonb', valeur: cibles },
      { nom: 'interne', cast: '', valeur: interne },
    ] : []),
    ...(avecHorsGestion ? [{ nom: 'hors_gestion', cast: '', valeur: horsGestion }] : []),
    ...(avecRattachement ? [{
      nom: 'rattachement', cast: '::jsonb', valeur: b.rattachement == null ? null : JSON.stringify(b.rattachement),
    }] : []),
  ];
  const valeursOptionnelles = optionnelles.map((o) => o.valeur);
  /** Les `nom = $n::cast` d'un UPDATE, numérotés à partir du premier paramètre libre. */
  const affectations = (depuis: number): string =>
    optionnelles.map((o, i) => `, ${o.nom} = $${depuis + i}${o.cast}`).join('');
  /** Les `$n::cast` d'un INSERT, dans le même ordre que `optionnelles`. */
  const placeholders = (depuis: number): string =>
    optionnelles.map((o, i) => `, $${depuis + i}${o.cast}`).join('');
  const nomsOptionnels = optionnelles.map((o) => `, ${o.nom}`).join('');
  const champsRendus = champs(avecHtml, avecClassement, avecHorsGestion, lireRattachement);

  if (b.id) {
    // Mise à jour CIBLÉE : on ne touche qu'un brouillon encore vivant, et qui appartient à l'auteur. Un brouillon déjà
    //   envoyé ou abandonné ne se réécrit pas — sinon un onglet resté ouvert le ressusciterait après coup.
    // ⚠️ $1 = l'identifiant, $2..$10 = les neuf premières valeurs : les colonnes facultatives commencent donc à $11.
    const { rows } = await query<LigneBrouillon>(
      `UPDATE gestion_brouillon
          SET fil_id = $2, repond_a_message_id = $3, voie = $4, dest_a = $5::jsonb, dest_cc = $6::jsonb,
              dest_cci = $7::jsonb, objet = $8, corps = $9, citation = $10${affectations(11)},
              maj_le = now()
        WHERE id = $1 AND abandonne_le IS NULL AND envoye_le IS NULL
        RETURNING ${champsRendus}`,
      [b.id, ...valeurs.slice(0, 9), ...valeursOptionnelles]);
    if (rows[0]) return versBrouillon(rows[0]);
    // Le brouillon visé n'existe plus (envoyé, abandonné) : on en ouvre un neuf plutôt que de perdre ce qui est écrit.
  }
  // ⚠️ $1..$11 = les onze valeurs obligatoires : les colonnes facultatives commencent à $12.
  const { rows } = await query<LigneBrouillon>(
    `INSERT INTO gestion_brouillon
       (fil_id, repond_a_message_id, voie, dest_a, dest_cc, dest_cci, objet, corps, citation, auteur_id,
        auteur_libelle${nomsOptionnels})
     VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $7, $8, $9, $10, $11${placeholders(12)})
     RETURNING ${champsRendus}`,
    [...valeurs, ...valeursOptionnelles]);
  return versBrouillon(rows[0]);
}

/** Le brouillon VIVANT d'un échange, s'il y en a un. Le plus récemment touché fait foi. */
export async function lireBrouillonDuFil(filId: number): Promise<BrouillonEnBase | null> {
  const { rows } = await query<LigneBrouillon>(
    `SELECT ${champs(await brouillonHtmlDisponible(), await brouillonClassementDisponible(),
      await brouillonHorsGestionDisponible(), await brouillonRattachementDisponible(), await brouillonEnvoiNonAboutiDisponible())}
       FROM gestion_brouillon
      WHERE fil_id = $1 AND abandonne_le IS NULL AND envoye_le IS NULL
      ORDER BY maj_le DESC, id DESC LIMIT 1`, [filId]);
  return rows[0] ? versBrouillon(rows[0]) : null;
}

/**
 * 🔴 LOT BROUILLONS-GMAIL — UN BROUILLON PRÉCIS, par son identifiant. Vivant seulement.
 *
 * La conversation en a besoin pour rouvrir l'éditeur sous le bon message : `lireBrouillonDuFil` ne suffisait pas,
 * un échange pouvant porter plusieurs brouillons (une réponse ici, un transfert là) — et c'est CELUI QU'ON A
 * CLIQUÉ qu'il faut rouvrir, pas le plus récent.
 *
 * ⚠️ `abandonne_le IS NULL AND envoye_le IS NULL` : on ne rouvre jamais un brouillon abandonné ou déjà parti. Une
 * adresse copiée hier ne doit pas ressusciter un message envoyé depuis.
 */
export async function lireBrouillon(id: number): Promise<BrouillonEnBase | null> {
  const { rows } = await query<LigneBrouillon>(
    `SELECT ${champs(await brouillonHtmlDisponible(), await brouillonClassementDisponible(),
      await brouillonHorsGestionDisponible(), await brouillonRattachementDisponible(), await brouillonEnvoiNonAboutiDisponible())}
       FROM gestion_brouillon
      WHERE id = $1 AND abandonne_le IS NULL AND envoye_le IS NULL`, [id]);
  return rows[0] ? versBrouillon(rows[0]) : null;
}

/**
 * 🔴 TOUS LES BROUILLONS VIVANTS D'UN ÉCHANGE. C'est ce qui permet à la conversation de poser la mention rouge
 * « Brouillon » sur le message concerné, comme dans Gmail — y compris quand on arrive par la Réception, sans être
 * passé par la liste des brouillons.
 */
export async function listerBrouillonsDuFil(filId: number): Promise<BrouillonEnBase[]> {
  const { rows } = await query<LigneBrouillon>(
    `SELECT ${champs(await brouillonHtmlDisponible(), await brouillonClassementDisponible(),
      await brouillonHorsGestionDisponible(), await brouillonRattachementDisponible(), await brouillonEnvoiNonAboutiDisponible())}
       FROM gestion_brouillon
      WHERE fil_id = $1 AND abandonne_le IS NULL AND envoye_le IS NULL
      ORDER BY maj_le DESC, id DESC LIMIT 20`, [filId]);
  return rows.map(versBrouillon);
}

/**
 * Tous les brouillons vivants — ce que montre le libellé « Brouillons ». Borné : une liste se lit, elle ne défile pas.
 * 🔴🔴 (Arno, 17/12/2026) les brouillons dont l'envoi N'A PAS ABOUTI viennent EN TÊTE (572) : « le brouillon reste marqué « envoi non abouti » en
 * tête de la boîte ». Sans la colonne : l'ordre d'avant, du plus récemment modifié au plus ancien.
 */
export async function listerBrouillons(limite = 50): Promise<BrouillonEnBase[]> {
  const avecNonAbouti = await brouillonEnvoiNonAboutiDisponible();
  const { rows } = await query<LigneBrouillon>(
    `SELECT ${champs(await brouillonHtmlDisponible(), await brouillonClassementDisponible(),
      await brouillonHorsGestionDisponible(), await brouillonRattachementDisponible(), avecNonAbouti)}
       FROM gestion_brouillon
      WHERE abandonne_le IS NULL AND envoye_le IS NULL
      ORDER BY ${avecNonAbouti ? '(envoi_non_abouti_le IS NOT NULL) DESC, ' : ''}maj_le DESC, id DESC LIMIT $1`, [Math.min(Math.max(1, limite), 200)]);
  return rows.map(versBrouillon);
}

export type ResultatMarqueNonAbouti = 'marque' | 'deja' | 'envoye' | 'absent' | 'sans_schema';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) MARQUER UN BROUILLON « ENVOI NON ABOUTI » ═══════════════════════════════════════════════════════════════════════════
 * L'écran l'appelle quand le serveur n'a pas répondu pendant 10 minutes, quand la fenêtre se ferme pendant l'attente, ou au chargement suivant
 * de la boîte s'il n'a pas pu le dire plus tôt. La marque ne se pose qu'UNE fois (`deja` ensuite : pas de seconde alerte), jamais sur un brouillon
 * déjà PARTI (une tentative avait atteint le serveur : `envoye`, rien à signaler) ni abandonné (`absent`). Sans la 572 : `sans_schema`, rien n'est écrit.
 */
export async function marquerEnvoiNonAbouti(brouillonId: number, motif: MotifNonAbouti): Promise<ResultatMarqueNonAbouti> {
  if (!await brouillonEnvoiNonAboutiDisponible()) return 'sans_schema';
  const { rows } = await query<{ id: number }>(
    `UPDATE gestion_brouillon SET envoi_non_abouti_le = now(), envoi_non_abouti_motif = $2
      WHERE id = $1 AND envoye_le IS NULL AND abandonne_le IS NULL AND envoi_non_abouti_le IS NULL
      RETURNING id::int AS id`, [brouillonId, motif]);
  if (rows[0]) return 'marque';
  const { rows: etat } = await query<{ envoye: boolean; abandonne: boolean; marque: boolean }>(
    `SELECT envoye_le IS NOT NULL AS envoye, abandonne_le IS NOT NULL AS abandonne, envoi_non_abouti_le IS NOT NULL AS marque
       FROM gestion_brouillon WHERE id = $1`, [brouillonId]);
  const e = etat[0];
  if (!e) return 'absent';
  if (e.envoye) return 'envoye';
  if (e.abandonne) return 'absent';
  return e.marque ? 'deja' : 'absent';
}

/** Combien de brouillons vivants — le nombre porté par le libellé. */
export async function compterBrouillons(): Promise<number> {
  const { rows } = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM gestion_brouillon WHERE abandonne_le IS NULL AND envoye_le IS NULL`);
  return rows[0]?.n ?? 0;
}

/**
 * ══ 🔴🔴 MET UN BROUILLON À LA CORBEILLE — LOT LECTURE-HTML-FIL-TROMBONE, 29/09/2026 ═══════════════════════════
 *
 * LE GESTE N'A PAS CHANGÉ D'UNE LIGNE : il DATE la ligne, il ne supprime rien. Ce qui a changé, c'est qu'on peut
 * désormais REVENIR (`restaurerBrouillon`), et que l'écran le dit — « Mettre à la corbeille » au lieu de
 * « Supprimer le brouillon ».
 *
 * ═══ POURQUOI CETTE CORBEILLE EST LA NÔTRE, ET NON CELLE DE GMAIL ═══════════════════════════════════════════════
 *
 * Arno demandait l'état GMAIL, comme pour un mail. Vérifié le 29/09/2026 : Gmail l'accepte parfaitement
 * (`messages.trash` sur un brouillon rend `DRAFT TRASH`, le brouillon quitte la liste, `untrash` le ramène). Mais
 * NOS brouillons ne sont pas des brouillons Gmail : `gestion_brouillon` est notre table, elle ne porte aucun
 * identifiant Gmail, et rien n'est jamais poussé chez Google. Il n'y a donc RIEN à mettre dans la corbeille de
 * Gmail. Décision d'Arno, prise en connaissance de cause : une corbeille locale, montrée dans la MÊME liste que
 * les mails, avec une capsule qui dit qu'elle est à nous.
 *
 * 🔭 LOT ULTÉRIEUR — la vraie synchronisation (`drafts.create` / `update` / `delete` à chaque enregistrement)
 * mettrait les brouillons dans Gmail, donc sur le téléphone. Elle demande un lot pour elle seule : conflits
 * d'édition, pièces jointes, un aller-retour réseau à chaque frappe enregistrée.
 */
export async function abandonnerBrouillon(id: number): Promise<void> {
  /**
   * 🔴 LES DEUX COLONNES SONT ÉCRITES ENSEMBLE, et il faut dire pourquoi il y en a deux.
   *
   * `abandonne_le` existe depuis l'origine et veut dire « jeté pour de bon » — c'est elle que « Brouillons », son
   * compteur et tout le reste du module lisent. On continue de l'écrire : rien ne change de ce côté.
   *
   * `corbeille_le` (migration 276) est NOUVELLE et veut dire « jeté AVEC la promesse de revenir ». C'est elle,
   * et elle seule, qui met le brouillon dans la Corbeille. Réutiliser `abandonne_le` aurait changé son sens
   * rétroactivement : mesuré le 29/09/2026, 25 brouillons jetés les jours précédents seraient réapparus d'un
   * coup. Ce que quelqu'un a jeté sous une règle reste jeté sous cette règle.
   *
   * ⚠️ SANS LA MIGRATION, LA COLONNE N'EST PAS NOMMÉE : le geste reste l'abandon d'avant, et l'écran le DIT
   * (l'éditeur retrouve « Supprimer le brouillon », sans bandeau « Annuler »).
   */
  const avecCorbeille = await corbeilleBrouillonDisponible();
  await query(
    `UPDATE gestion_brouillon SET abandonne_le = now()${avecCorbeille ? ', corbeille_le = now()' : ''}
      WHERE id = $1 AND abandonne_le IS NULL AND envoye_le IS NULL`, [id]);
}

/**
 * ══ 🔴🔴 SUPPRIME UN BROUILLON POUR DE BON — LOT BROUILLON-ACCES-SUPPRESSION, 07/10/2026 ════════════════════════
 *
 * RÈGLE D'ARNO : « après confirmation, le brouillon est supprimé en base […]. Le message reçu, ses pièces jointes,
 * son statut et son classement ne sont jamais touchés. »
 *
 * 🔴 CELUI-CI EFFACE VRAIMENT, et c'est pour cela qu'il est une fonction DISTINCTE d'`abandonnerBrouillon`. Le
 * geste de la corbeille DATE la ligne et promet un retour ; celui-ci la retire. Réunir les deux sous un même nom
 * aurait fait du « définitivement » de la confirmation une approximation — et c'est le genre de mot qui doit être
 * exact, parce qu'on clique dessus en s'y fiant.
 *
 * 🔴 CE QUI PART AVEC LUI, ET CE QUI NE PART PAS. `gestion_brouillon_cible` et `gestion_brouillon_piece` sont en
 * `ON DELETE CASCADE` : les cibles cochées et les pièces ATTACHÉES AU BROUILLON s'en vont avec lui, ce qui est
 * juste — elles n'existaient que pour ce brouillon. `gestion_envoi` et `gestion_envoi_file` sont en
 * `ON DELETE SET NULL` : un envoi déjà parti garde sa trace, il perd seulement le lien vers un brouillon qui
 * n'existe plus. ⚠️ ET RIEN NE TOUCHE `gestion_message` : le mail reçu, ses pièces, son statut et son classement
 * vivent dans d'autres tables, qu'aucune clé ne relie à celle-ci dans ce sens.
 *
 * ⚠️ `envoye_le IS NULL` : un brouillon PARTI n'est plus un brouillon, c'est un message — on ne l'efface pas.
 * Rend `false` quand il n'y avait rien à supprimer (déjà parti, ou déjà supprimé) : l'écran le dit au lieu de
 * prétendre avoir fait quelque chose.
 */
export async function supprimerBrouillonDefinitivement(id: number): Promise<boolean> {
  const { rowCount } = await query(
    `DELETE FROM gestion_brouillon WHERE id = $1 AND envoye_le IS NULL`, [id]);
  return (rowCount ?? 0) > 0;
}

/**
 * 🔴 LE SORT DE LA CORBEILLE. Le même verbe pris par l'autre bout : on remet `abandonne_le` à NULL, et le
 * brouillon reprend sa place dans « Brouillons », réouvrable avec son contenu et ses pièces — qui n'ont jamais
 * bougé, puisque rien n'a jamais été supprimé.
 *
 * ⚠️ `envoye_le IS NULL` : un brouillon PARTI ne revient pas. Il n'est plus un brouillon, c'est un message.
 */
export async function restaurerBrouillon(id: number): Promise<boolean> {
  // ⚠️ SANS LA MIGRATION, RIEN N'EST RÉINTÉGRABLE : aucun brouillon n'est dans la Corbeille, et l'écran ne
  //    propose pas le geste. On ne nomme donc pas la colonne, et l'on rend « rien fait » — ce qui est vrai.
  if (!await corbeilleBrouillonDisponible()) return false;
  const { rowCount } = await query(
    `UPDATE gestion_brouillon SET abandonne_le = NULL, corbeille_le = NULL, maj_le = now()
      WHERE id = $1 AND corbeille_le IS NOT NULL AND envoye_le IS NULL`, [id]);
  return (rowCount ?? 0) > 0;
}

/** Les brouillons À LA CORBEILLE, du plus récemment jeté au plus ancien. Bornés, comme la liste des vivants. */
export async function brouillonsALaCorbeille(limite = 50): Promise<BrouillonEnBase[]> {
  if (!await corbeilleBrouillonDisponible()) return [];
  const { rows } = await query<LigneBrouillon>(
    `SELECT ${champs(await brouillonHtmlDisponible(), await brouillonClassementDisponible(),
      await brouillonHorsGestionDisponible(), await brouillonRattachementDisponible(), await brouillonEnvoiNonAboutiDisponible())}
       FROM gestion_brouillon
      WHERE corbeille_le IS NOT NULL AND envoye_le IS NULL
      ORDER BY corbeille_le DESC, id DESC LIMIT $1`, [Math.min(Math.max(1, limite), 200)]);
  return rows.map(versBrouillon);
}

/**
 * Combien de brouillons sont à la corbeille.
 *
 * ⚠️ IL S'AJOUTE AU COMPTEUR DE LA CORBEILLE, et il le faut : la liste les montre, donc le nombre de la colonne
 * de gauche doit les compter. Un compteur qui ne compte pas ce que sa liste montre finit par faire chercher
 * ailleurs ce qui est sous les yeux — c'est la règle du module, et elle vaut ici comme partout.
 */
export async function compterBrouillonsALaCorbeille(): Promise<number> {
  if (!await corbeilleBrouillonDisponible()) return 0;
  const { rows } = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM gestion_brouillon
      WHERE corbeille_le IS NOT NULL AND envoye_le IS NULL`);
  return rows[0]?.n ?? 0;
}

// ── Le registre des envois ────────────────────────────────────────────────────────────────────────────────────────

export interface EnvoiEnBase {
  id: number;
  etat: 'en_cours' | 'envoye' | 'echec' | 'annule';
  messageIdRfc: string;
  objet: string;
  a: string[];
  cc: string[];
  cci: string[];
  auteurLibelle: string;
  erreur: string | null;
  demandeLe: string;
  /** `true` quand la ligne existait DÉJÀ pour cette clé : un double-clic retombe dessus, il n'en crée pas une seconde. */
  deja: boolean;
}

interface LigneEnvoi {
  id: number; etat: string; message_id_rfc: string; objet: string;
  dest_a: unknown; dest_cc: unknown; dest_cci: unknown;
  auteur_libelle: string; erreur: string | null; demande_le: string;
}

const CHAMPS_ENVOI = `id::int AS id, etat, message_id_rfc, objet, dest_a, dest_cc, dest_cci,
  auteur_libelle, erreur, ${INSTANT('demande_le')} AS demande_le`;

function versEnvoi(r: LigneEnvoi, deja: boolean): EnvoiEnBase {
  const etats = ['en_cours', 'envoye', 'echec', 'annule'];
  return {
    id: r.id, etat: (etats.includes(r.etat) ? r.etat : 'en_cours') as EnvoiEnBase['etat'],
    messageIdRfc: r.message_id_rfc, objet: r.objet,
    a: listeDe(r.dest_a), cc: listeDe(r.dest_cc), cci: listeDe(r.dest_cci),
    auteurLibelle: r.auteur_libelle, erreur: r.erreur, demandeLe: r.demande_le, deja,
  };
}

/**
 * OUVRE la ligne d'envoi, AVANT tout appel réseau — et LA BASE tranche l'idempotence.
 *
 * 🔴 `ON CONFLICT DO NOTHING` puis relecture : deux clics simultanés produisent une seule ligne, et le second
 * appelant reçoit celle du premier avec `deja: true`. Il ne doit alors RIEN envoyer. Un `SELECT` préalable suivi d'un
 * `INSERT` ne donnerait pas cette garantie — entre les deux, l'autre requête a le temps de passer.
 */
export async function ouvrirEnvoi(
  e: { cleIdempotence: string; brouillonId: number | null; filId: number | null; repondAMessageId: number | null;
       messageIdRfc: string; inReplyTo: string | null; references: string | null;
       a: string[]; cc: string[]; cci: string[]; objet: string },
  auteur: Auteur,
): Promise<EnvoiEnBase> {
  const { rows } = await query<LigneEnvoi>(
    `INSERT INTO gestion_envoi
       (cle_idempotence, brouillon_id, fil_id, repond_a_message_id, message_id_rfc, in_reply_to, references_rfc,
        dest_a, dest_cc, dest_cci, objet, auteur_id, auteur_libelle)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11, $12, $13)
     ON CONFLICT (cle_idempotence) DO NOTHING
     RETURNING ${CHAMPS_ENVOI}`,
    [e.cleIdempotence, e.brouillonId, e.filId, e.repondAMessageId, e.messageIdRfc, e.inReplyTo, e.references,
     JSON.stringify(e.a), JSON.stringify(e.cc), JSON.stringify(e.cci), e.objet, auteur.id, auteur.libelle]);
  if (rows[0]) return versEnvoi(rows[0], false);
  // Conflit : la ligne existait déjà. C'est un DOUBLE-CLIC, pas une erreur — on rend l'existante, telle quelle.
  const { rows: deja } = await query<LigneEnvoi>(
    `SELECT ${CHAMPS_ENVOI} FROM gestion_envoi WHERE cle_idempotence = $1`, [e.cleIdempotence]);
  return versEnvoi(deja[0], true);
}

/** FINALISE la ligne : parti, refusé, ou annulé. Jamais laissée `en_cours` en silence. */
export async function finaliserEnvoi(
  id: number, maj: { etat: 'envoye' | 'echec' | 'annule'; gmailMessageId?: string | null; erreur?: string | null },
): Promise<void> {
  await query(
    `UPDATE gestion_envoi
        SET etat = $2, gmail_message_id = $3, erreur = $4,
            parti_le = CASE WHEN $2 = 'envoye' THEN now() ELSE parti_le END
      WHERE id = $1 AND etat = 'en_cours'`,
    [id, maj.etat, maj.gmailMessageId ?? null, maj.erreur ?? null]);
}

/**
 * ══ 🔴🔴 (Arno, 16/12/2026) ROUVRE une ligne d'envoi pour la REJOUER AVEC LE MÊME MESSAGE-ID ══════════════════════════════════════════════════════════
 * « Jamais de double envoi : identifiant unique par mail (Message-ID fixé une fois pour toutes) ; une nouvelle tentative ne renvoie jamais un mail déjà
 * accepté par le serveur d'envoi. » Une ligne refusée par Gmail (`echec`), ou laissée « en cours » par un processus mort — après que Gmail a dit ne pas
 * avoir le message (`envoi.ts`, `decisionRejeu`) —, repart sous le MÊME identifiant, la MÊME clé, le MÊME Message-ID : seuls l'état, l'erreur et
 * l'identifiant Gmail (vide) changent. Une ligne PARTIE n'est jamais rouverte (`etat IN ('echec', 'en_cours')`).
 */
export async function rouvrirEnvoi(id: number): Promise<void> {
  await query(
    `UPDATE gestion_envoi SET etat = 'en_cours', erreur = NULL, gmail_message_id = NULL
      WHERE id = $1 AND etat IN ('echec', 'en_cours')`, [id]);
}

/** Les envois d'un échange, du plus récent au plus ancien — ce que la conversation montre sous les messages. */
export async function lireEnvoisDuFil(filId: number, limite = 20): Promise<EnvoiEnBase[]> {
  const { rows } = await query<LigneEnvoi>(
    `SELECT ${CHAMPS_ENVOI} FROM gestion_envoi WHERE fil_id = $1
      ORDER BY demande_le DESC, id DESC LIMIT $2`, [filId, Math.min(Math.max(1, limite), 100)]);
  return rows.map((r) => versEnvoi(r, false));
}

/**
 * MARQUE le brouillon comme envoyé, dans la MÊME transaction que rien d'autre — c'est un geste à part, fait après
 * l'envoi confirmé. ⚠️ On LIT d'abord, on refuse ensuite : `withTransaction` COMMITE au retour normal, donc un refus
 * rendu après un UPDATE aurait quand même écrit (piège connu du dépôt).
 */
export async function marquerBrouillonEnvoye(brouillonId: number): Promise<void> {
  // 🔴 (17/12/2026) un envoi qui aboutit EFFACE la marque « envoi non abouti » (572) : le brouillon part, la marque n'a plus d'objet.
  const avecNonAbouti = await brouillonEnvoiNonAboutiDisponible();
  await withTransaction(async (q) => {
    const { rows } = await q<{ id: number }>(
      `SELECT id::int AS id FROM gestion_brouillon
        WHERE id = $1 AND envoye_le IS NULL FOR UPDATE`, [brouillonId]);
    if (!rows[0]) return; // déjà marqué : rien à faire, et surtout rien à écrire
    await q(`UPDATE gestion_brouillon SET envoye_le = now()${avecNonAbouti ? ', envoi_non_abouti_le = NULL, envoi_non_abouti_motif = NULL' : ''} WHERE id = $1`,
      [brouillonId]);
  });
}

/**
 * LES CORRESPONDANTS DÉJÀ VUS, pour les suggestions du champ destinataire. Adresse et nom le plus récemment porté.
 *
 * ⚠️ BORNÉ à 10 résultats et filtré sur au moins deux caractères : un champ de saisie ne déclenche pas un balayage de
 * 56 000 messages à la première lettre. La recherche est insensible à la casse, sur l'adresse ET sur le nom — on se
 * souvient du nom du plombier avant de se souvenir de son adresse.
 */
export async function suggererCorrespondants(saisie: string, limite = 10): Promise<{ adresse: string; nom: string | null }[]> {
  const q = (saisie ?? '').trim().toLowerCase();
  if (q.length < 2) return [];
  const { rows } = await query<{ adresse: string; nom: string | null }>(
    `SELECT de_adresse AS adresse, max(de_nom) AS nom
       FROM gestion_message
      WHERE de_adresse <> '' AND (lower(de_adresse) LIKE '%' || $1 || '%' OR lower(coalesce(de_nom, '')) LIKE '%' || $1 || '%')
      GROUP BY de_adresse
      ORDER BY max(recu_le) DESC
      LIMIT $2`, [q, Math.min(Math.max(1, limite), 25)]);
  return rows.map((r) => ({ adresse: r.adresse, nom: (r.nom ?? '').trim() || null }));
}


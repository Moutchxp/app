/**
 * MODULE « GESTION » — CE QUE LA BASE SAIT DÉJÀ FAIRE. IMPUR (base), en LECTURE SEULE.
 *
 * Les migrations de ce module sont LIVRÉES NON APPLIQUÉES : Arno les passe à la main, parfois plusieurs jours après la
 * livraison du code. Entre les deux, le code tourne sur un schéma plus ancien que lui. Une requête qui nommerait une
 * colonne pas encore créée ferait échouer TOUT l'écran — pas seulement la fonctionnalité nouvelle.
 *
 * On DEMANDE donc à la base ce qu'elle sait faire, une fois par processus, et on choisit le SQL AVANT de l'émettre.
 *
 * ⚠️ LA SONDE SE FAIT HORS TRANSACTION, et ce n'est pas un détail de style. PostgreSQL ABANDONNE toute la transaction
 * à la première erreur : un repli placé dans un `withTransaction` après une requête qui vient d'échouer ne peut JAMAIS
 * s'exécuter — il rendrait « current transaction is aborted ». Ce défaut a été livré une fois (lot 4a) avant d'être
 * mesuré puis corrigé ; la règle qui en découle est ici, en toutes lettres.
 */
import { query } from '../db/client';
import { creerMemoireSonde } from '../db/sondeSchema';

/**
 * 🔴 CORRECTIF DU 24/09/2026 — LA MÉMOIRE NE RETIENT QUE LE « OUI ». Elle retenait AUSSI le « non », pour la vie du
 * processus : Arno a appliqué ses migrations, rechargé la page, et l'écran a continué d'annoncer « mise à jour à
 * appliquer » — parce que la première sonde, posée deux jours plus tôt, avait répondu « absent » une fois pour
 * toutes. Voir `app/lib/db/sondeSchema.ts` pour la mesure et la règle.
 */

async function colonneExiste(table: string, colonne: string): Promise<boolean> {
  try {
    const { rows } = await query<{ n: number }>(
      `SELECT count(*)::int AS n FROM information_schema.columns
        WHERE table_name = $1 AND column_name = $2`, [table, colonne]);
    return (rows[0]?.n ?? 0) > 0;
  } catch {
    // Base injoignable : on répond « non », donc on émet le SQL le plus ancien — celui qui marche partout. L'erreur
    //   réelle sera rapportée par la requête suivante, avec son vrai motif, au lieu d'être déguisée ici.
    return false;
  }
}

const memoire = creerMemoireSonde();
const memoiser = memoire.memoiser;

/**
 * La migration 234 est-elle appliquée ? Elle seule permet de rattacher UN MAIL à une autre carte que son échange.
 * Tant qu'elle ne l'est pas, tout le module se comporte exactement comme avant : les mails suivent leur échange.
 */
export function deplacementsDeMailsDisponibles(): Promise<boolean> {
  return memoiser('affectation.message_id', () => colonneExiste('gestion_affectation', 'message_id'));
}

/**
 * La migration 235 est-elle appliquée ? Elle seule permet d'écrire les destinataires SÉPARÉS (À / Cc / Cci / Reply-To).
 * Tant qu'elle ne l'est pas, la capture se comporte exactement comme avant : elle remplit `destinataires` (To et Cc
 * fondus) et `nb_destinataires`, et n'écrit aucune des quatre colonnes nouvelles.
 *
 * On sonde `dest_a`, jamais les quatre : la migration les crée dans UNE transaction, elles arrivent donc ensemble.
 */
export function destinatairesSeparesDisponibles(): Promise<boolean> {
  return memoiser('message.dest_a', () => colonneExiste('gestion_message', 'dest_a'));
}

/**
 * LOT 5c — la migration 237 est-elle appliquée ? Elle seule pose l'index plein texte du courrier.
 *
 * Tant qu'elle ne l'est pas, la recherche bascule en MODE RÉDUIT (`LIKE`, qui balaie) : plus lente, sans radicaux, mais
 * elle TROUVE — et l'écran dit qu'elle est réduite. On ne sonde pas la colonne mais l'INDEX : c'est lui, et lui seul,
 * qui fait la différence entre une recherche instantanée et un balayage de 41 Mo.
 */
export function rechercheTexteDisponible(): Promise<boolean> {
  return memoiser('index.recherche', async () => {
    try {
      const { rows } = await query<{ n: number }>(
        `SELECT count(*)::int AS n FROM pg_indexes
          WHERE tablename = 'gestion_message' AND indexname = 'gestion_message_recherche_idx'`);
      return (rows[0]?.n ?? 0) > 0;
    } catch {
      return false; // base injoignable : on répond « non », donc le chemin qui marche partout
    }
  });
}

/**
 * LOT 5-PJ-A — la migration 244 est-elle appliquée ? Elle seule permet de MÉMORISER la miniature d'une pièce jointe
 * (sa clé sur le stockage, ou la raison pour laquelle il n'y en aura pas).
 *
 * ⚠️ Elle ne conditionne AUCUNE fonctionnalité visible : sans elle, les cartes de pièces jointes s'affichent avec
 * leur icône de type, et tout le reste — nom, taille, téléchargement, archive — fonctionne à l'identique. On ne sonde
 * qu'`miniature_cle` : la migration crée les quatre colonnes dans UNE transaction, elles arrivent donc ensemble.
 */
export function miniaturesDisponibles(): Promise<boolean> {
  return memoiser('piece.miniature_cle', () => colonneExiste('gestion_piece', 'miniature_cle'));
}

/**
 * LOT 5-PJ-B — la migration 245 est-elle appliquée ? Elle seule porte la table des dépôts dans le Google Drive.
 *
 * 🔴 CELLE-CI, CONTRAIREMENT À LA 244, CONDITIONNE UNE FONCTIONNALITÉ. Sans elle, on ne peut pas se souvenir d'un
 * dépôt — donc pas empêcher un doublon, ni afficher « Dans le Drive · ouvrir ». Déposer quand même serait promettre
 * une mémoire qu'on n'a pas, et le deuxième clic enverrait une seconde copie sans le dire. Les boutons Drive
 * annoncent donc « bientôt disponible — une mise à jour de la base est nécessaire », ce qui est la vérité.
 */
export function depotsDriveDisponibles(): Promise<boolean> {
  return memoiser('table.gestion_piece_drive', () => tableExiste('gestion_piece_drive'));
}

/**
 * LOT 5-PJ-B — le journal accepte-t-il l'entité « piece_drive » ? Élargie par la MÊME migration 245, mais sondée à
 * part : on sonde la RÈGLE, pas une colonne, parce que c'est elle, et elle seule, qui refuserait l'écriture. Même
 * précaution que pour `journalEnvoiDisponible` — un journal qui échoue ne doit jamais faire échouer le geste.
 */
export function journalPieceDriveDisponible(): Promise<boolean> {
  return memoiser('journal.entite_piece_drive', async () => {
    try {
      const { rows } = await query<{ n: number }>(
        `SELECT count(*)::int AS n
           FROM pg_constraint
          WHERE conrelid = to_regclass('public.gestion_journal')
            AND conname = 'gestion_journal_entite_chk'
            AND pg_get_constraintdef(oid) LIKE '%''piece_drive''%'`);
      return (rows[0]?.n ?? 0) > 0;
    } catch {
      return false; // base injoignable : on se range sur l'entité qui marche partout
    }
  });
}

/**
 * LOT 5-PJ-C — la migration 246 est-elle appliquée ? Elle seule porte les comptes Google PERSONNELS.
 *
 * 🔴 TANT QU'ELLE MANQUE, LE COMPORTEMENT D'AVANT EST CONSERVÉ : le sélecteur continue d'utiliser le jeton de
 * `gestion@`, exactement comme aujourd'hui. On ne retire rien, on n'affiche pas un bouton qui échouerait — on ajoute
 * seulement, une fois la table là, la possibilité pour chacun de relier son propre compte.
 */
export function comptesGoogleDisponibles(): Promise<boolean> {
  return memoiser('table.gestion_google_compte', () => tableExiste('gestion_google_compte'));
}

/** LOT 5-PJ-C — le journal accepte-t-il « compte_google » ? On sonde la RÈGLE, pas une colonne (cf. lot 5e). */
export function journalCompteGoogleDisponible(): Promise<boolean> {
  return memoiser('journal.entite_compte_google', async () => {
    try {
      const { rows } = await query<{ n: number }>(
        `SELECT count(*)::int AS n
           FROM pg_constraint
          WHERE conrelid = to_regclass('public.gestion_journal')
            AND conname = 'gestion_journal_entite_chk'
            AND pg_get_constraintdef(oid) LIKE '%''compte_google''%'`);
      return (rows[0]?.n ?? 0) > 0;
    } catch {
      return false;
    }
  });
}

/**
 * LOT 5-PJ-D — la migration 248 est-elle appliquée ? Elle porte le RÉGLAGE du nombre de dossiers récents proposés à
 * l'ouverture du sélecteur.
 *
 * ⚠️ Elle ne conditionne AUCUNE fonctionnalité : sans elle, la vue d'ouverture propose six dossiers, ce qui est
 * exactement la valeur par défaut de la colonne. Elle est sondée À PART plutôt qu'ajoutée à `chargerConfigGestion` —
 * dont le repli est tout-ou-rien et ferait perdre, en attendant, les réglages des migrations 230 à 241.
 */
export function reglageRecentsDisponible(): Promise<boolean> {
  return memoiser('config.drive_dossiers_recents_max', () => colonneExiste('gestion_config', 'drive_dossiers_recents_max'));
}

/**
 * LOT 5-PJ-ENVOI — la migration 252 est-elle appliquée ? Elle seule porte les PIÈCES JOINTES d'un brouillon.
 *
 * 🔴 TANT QU'ELLE MANQUE, L'ÉDITEUR EST EXACTEMENT CELUI D'AVANT : aucun bouton « joindre », aucun glisser-déposer,
 * aucune entrée « Transférer en tant que pièce jointe », et l'envoi TEXTE fonctionne à l'identique. Proposer de
 * joindre un fichier qu'on ne saurait pas mémoriser ferait perdre le fichier ET le message.
 */
export function piecesEnvoiDisponibles(): Promise<boolean> {
  return memoiser('table.gestion_brouillon_piece', () => tableExiste('gestion_brouillon_piece'));
}

/**
 * LOT 5-BOITE-3 — la migration 251 est-elle appliquée ? Elle seule porte la CORBEILLE interne.
 *
 * 🔴 TANT QU'ELLE MANQUE, LE COMPORTEMENT D'AVANT EST EXACTEMENT CONSERVÉ : l'entrée « Supprimer » n'apparaît pas
 * dans le menu, l'étiquette « Corbeille » non plus, et aucune requête ne nomme la colonne absente — ce qui ferait
 * échouer TOUTE la boîte, pas seulement le geste nouveau. Proposer « Supprimer » sans pouvoir s'en souvenir serait
 * pire : le clic suivant rendrait l'échange comme si de rien n'était.
 */
export function corbeilleDisponible(): Promise<boolean> {
  return memoiser('fil.corbeille_le', () => colonneExiste('gestion_fil', 'corbeille_le'));
}

/**
 * LOT 5-BOITE — la migration 250 est-elle appliquée ? Elle seule porte le LU / NON LU par collaborateur.
 *
 * 🔴 TANT QU'ELLE MANQUE, LE COMPORTEMENT D'AVANT EST EXACTEMENT CONSERVÉ : aucune ligne n'est en gras, aucun
 * compteur de non-lus n'apparaît, et le menu « ⋯ » ne propose pas « Marquer comme non lu ». Rien n'échoue, rien ne
 * s'affiche à moitié — proposer un geste qui ne pourrait pas être mémorisé serait pire que de ne rien montrer.
 *
 * On sonde la TABLE : c'est elle qui porte l'état. Le repère d'historique (`gestion_config.lecture_service_le`)
 * arrive par la même migration, donc au même moment.
 */
export function lectureDisponible(): Promise<boolean> {
  return memoiser('table.gestion_message_lu', () => tableExiste('gestion_message_lu'));
}

/**
 * LOT 5-VEILLE — la migration 249 est-elle appliquée ? Elle porte la TOLÉRANCE de la veille : combien d'intervalles
 * de retard avant que l'écran n'annonce que la relève automatique est arrêtée.
 *
 * ⚠️ Elle ne conditionne AUCUNE fonctionnalité : sans elle, la tolérance vaut 10 intervalles, exactement le défaut de
 * la colonne. Sondée À PART plutôt qu'ajoutée à `chargerConfigGestion`, dont le repli est tout-ou-rien et ferait
 * perdre, en attendant, les réglages des migrations 230 à 241.
 */
export function reglageVeilleDisponible(): Promise<boolean> {
  return memoiser('config.veille_releve_intervalles', () => colonneExiste('gestion_config', 'veille_releve_intervalles'));
}

/** LOT 5-PJ-C — le registre des dépôts sait-il dire AVEC QUEL COMPTE Google le dépôt a été fait (migration 246) ? */
export function compteGoogleDuDepotDisponible(): Promise<boolean> {
  return memoiser('piece_drive.compte_google', () => colonneExiste('gestion_piece_drive', 'compte_google'));
}

/**
 * 🔴 LOT RENOMMER-AVANT-RANGER — le registre des dépôts sait-il dire SOUS QUEL NOM la copie est partie
 * (migration 280) ?
 *
 * ⚠️ ELLE NE CONDITIONNE PAS LE RENOMMAGE LUI-MÊME : sans la migration, la pièce part quand même sous le nom
 * choisi — c'est le Drive qui le porte. Ce qui manque alors est la TRACE : le journal ne garde que le nom
 * d'origine, par la jointure sur `gestion_piece`. On ne NOMME donc la colonne que si elle existe, sinon la
 * requête entière échouerait — et le dépôt, lui, a bien eu lieu.
 */
/**
 * ══ 🔴🔴 LOT NOM-UNIQUE-DES-PIECES — la migration 286 est-elle appliquée ? ═════════════════════════════════════
 *
 * Elle porte le NOM D'USAGE d'une pièce (`gestion_piece.nom_usage`) et son journal de renommages
 * (`gestion_piece_renommage`). Arno : « une pièce jointe ne doit avoir qu'un seul nom, qu'elle soit dans un mail
 * ou dans le Drive ».
 *
 * 🔴 TANT QU'ELLE MANQUE, le stylo garde EXACTEMENT son comportement d'avant ce lot : il nomme la COPIE au moment
 * de la ranger (`gestion_piece_drive.nom_depose`, migration 280), et ne touche à rien d'autre. Aucun renommage
 * Drive n'est émis, et aucune colonne absente n'est nommée — ce qui ferait échouer la lecture des pièces ENTIÈRE,
 * donc l'affichage de tout le courrier.
 *
 * ⚠️ UNE SEULE SONDE POUR LA COLONNE ET POUR LA TABLE : la migration crée les deux ensemble, et sonder deux fois
 * ferait deux requêtes pour une seule question — avec le risque qu'un jour l'une réponde oui et l'autre non.
 */
/**
 * ══ 🔴🔴 LOT SUPPRIMER-CARTE — la migration 287 est-elle appliquée ? ══════════════════════════════════════════
 *
 * Elle porte la SUPPRESSION LOGIQUE d'une fiche de personne (`supprime_le`, `supprime_par`,
 * `supprime_par_libelle`, sur les propriétaires comme sur les locataires).
 *
 * 🔴 TANT QU'ELLE MANQUE, l'entrée « Supprimer » n'est pas offerte et aucune colonne n'est nommée : les écrans se
 * comportent exactement comme avant ce lot. Nommer une colonne absente ferait échouer la lecture de l'annuaire
 * ENTIÈRE — donc les fiches, les propositions et la recherche de biens, pas seulement la suppression.
 *
 * ⚠️ UNE SEULE SONDE POUR LES DEUX TABLES : la migration les traite ensemble, et sonder deux fois ferait deux
 * requêtes pour une seule question — avec le risque qu'un jour l'une réponde oui et l'autre non.
 */
export function suppressionPersonneDisponible(): Promise<boolean> {
  return memoiser('proprietaire.supprime_le', () => colonneExiste('gestion_annuaire_proprietaire', 'supprime_le'));
}

export function nomUsageDisponible(): Promise<boolean> {
  return memoiser('piece.nom_usage', () => colonneExiste('gestion_piece', 'nom_usage'));
}

/**
 * 🔴 MIGRATION 288 — la copie Drive marquée « disparue ». Sans elle, la colonne n'est nommée nulle part et le
 * module se comporte exactement comme avant : un 404 reste silencieux, simplement il n'est pas mémorisé.
 */
export function copieDisparueDisponible(): Promise<boolean> {
  return memoiser('piece_drive.disparu_le', () => colonneExiste('gestion_piece_drive', 'disparu_le'));
}

export function nomDeposeDisponible(): Promise<boolean> {
  return memoiser('piece_drive.nom_depose', () => colonneExiste('gestion_piece_drive', 'nom_depose'));
}

/**
 * ══ 🔴🔴 MIGRATION 301 — L'UNICITÉ DU REGISTRE NE PORTE PLUS QUE SUR LES COPIES VIVANTES ═══════════════════════
 *
 * CE QUE LA 301 A FAIT : `gestion_piece_drive_unique_idx` (sur `piece_id, drive_dossier_id`, TOUTES les lignes) a
 * été remplacé par `gestion_piece_drive_unique_vivantes_idx`, le MÊME couple de colonnes mais PARTIEL
 * (`WHERE disparu_le IS NULL`). C'était le correctif du point 0 de ce lot : une ligne MORTE bloquait la
 * réécriture d'un emplacement corrigé.
 *
 * ═══ 🔴🔴 CE QU'ELLE A CASSÉ, ET QUE CE LOT RÉPARE ═══════════════════════════════════════════════════════════════
 *
 * DÉFAUT MESURÉ À L'ÉCRAN LE 04/10/2026, en déposant une pièce dans « Test » : le fichier est bien arrivé chez
 * Google, et l'écran a affiché l'erreur SQL BRUTE « there is no unique or exclusion constraint matching the ON
 * CONFLICT specification ». Le registre, lui, n'a rien enregistré.
 *
 * 🔴 LA RAISON EST UNE RÈGLE DE POSTGRESQL, PAS UN BOGUE : pour viser un index PARTIEL, un `ON CONFLICT` doit
 * répéter SON PRÉDICAT. `ON CONFLICT (piece_id, drive_dossier_id)` ne désigne plus aucun index depuis la 301 — et
 * PostgreSQL le dit sèchement, sans nommer la table ni l'index.
 *
 * 🔴 D'OÙ CETTE SONDE, ET POURQUOI ELLE NE PEUT PAS ÊTRE UNE CONSTANTE. Le prédicat doit suivre l'index
 * RÉELLEMENT présent : avec la 301 il est obligatoire, sans elle il est INTERDIT (il ne correspondrait pas à
 * l'ancien index total, et l'on aurait la même erreur en miroir). Une base où la 301 n'est pas appliquée doit
 * continuer d'écrire le SQL d'avant, mot pour mot.
 *
 * ⚠️ ELLE LIT LE CATALOGUE `pg_indexes`, PAS LA TABLE : aucun risque de nommer une colonne absente, et la réponse
 * est vraie même si la table est vide.
 */
export function uniciteCopiesVivantesDisponible(): Promise<boolean> {
  return memoiser('piece_drive.unique_vivantes', () => indexExiste('gestion_piece_drive_unique_vivantes_idx'));
}

/** Un index existe-t-il, par son NOM ? Catalogue seulement. Base injoignable ⇒ « non », donc le SQL le plus ancien. */
async function indexExiste(nom: string): Promise<boolean> {
  try {
    const { rows } = await query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_indexes WHERE schemaname = 'public' AND indexname = $1`, [nom]);
    return (rows[0]?.n ?? 0) > 0;
  } catch {
    return false;
  }
}

/** Pour les tests : oublie ce qu'on croyait savoir du schéma. N'a aucun effet en production, où rien ne l'appelle. */
export function oublierSchema(): void {
  memoire.oublier();
}

/**
 * LOT 5e — les migrations 239 et 240 sont-elles appliquées ? Elles seules portent les BROUILLONS et le REGISTRE DES
 * ENVOIS. Tant qu'elles ne le sont pas : aucun bouton de rédaction ne s'affiche, et l'écran DIT « mise à jour de la
 * base à appliquer » plutôt que de proposer un geste qui échouerait au clic.
 *
 * 🔴 LES DEUX ENSEMBLE, jamais l'une sans l'autre : écrire un brouillon qu'on ne pourrait pas envoyer, ou envoyer sans
 * pouvoir enregistrer, sont deux demi-fonctions — et une demi-fonction qui s'affiche est une promesse qu'on ne tient pas.
 */
export function redactionDisponible(): Promise<boolean> {
  return memoiser('redaction.tables', async () => {
    const [b, e] = await Promise.all([tableExiste('gestion_brouillon'), tableExiste('gestion_envoi')]);
    return b && e;
  });
}

/**
 * 🔴 LOT MARGES-MODALE-ET-LOCATAIRES-DE-L-EVENEMENT — la migration 343 est-elle appliquée ? Elle tient les personnes
 * CONCERNÉES par un événement quand le choix par défaut (les locataires en place) a été modifié. Sans elle, le choix
 * n'est pas proposé et tout se comporte comme avant.
 */
export function evenementConcerneDisponible(): Promise<boolean> {
  return memoiser('table.gestion_evenement_concerne', () => tableExiste('gestion_evenement_concerne'));
}

/**
 * 🔴 LOT TACHES-1 — la migration 346 est-elle appliquée ? Elle seule porte les tâches rattachées à un bien. Sans
 * elle, ni le bouton « + Tâche » ni les récapitulatifs ne s'affichent, et tout est exactement comme avant ce lot.
 */
export function tachesDisponibles(): Promise<boolean> {
  return memoiser('table.gestion_tache', async () =>
    (await tableExiste('gestion_tache')) && (await tableExiste('gestion_tache_action')));
}

/**
 * 🔴 LOT TACHES-1-BIS — la migration 347 est-elle appliquée ? Elle porte les contacts copiés dans une tâche. Sans
 * elle, la section « Contacts de la tâche » ne s'affiche pas et les tâches se comportent exactement comme au lot 1.
 */
/** 🔴 Arno (10/11/2026) — la migration 465 (inviter les contacts d'une tâche, journal de leurs mails, tiers d'un bien) est-elle appliquée ? */
export function invitationContactsDisponible(): Promise<boolean> {
  return memoiser('colonne.gestion_tache_contact.inviter', () => colonneExiste('gestion_tache_contact', 'inviter'));
}

export function contactsTacheDisponible(): Promise<boolean> {
  return memoiser('table.gestion_tache_contact', () => tableExiste('gestion_tache_contact'));
}

/**
 * 🔴 LOT TACHES-PIECES-DRIVE — la migration 348 est-elle appliquée ? Elle porte les RÉFÉRENCES Drive des pièces d'une
 * tâche. Sans elle, le bouton « + Pièce jointe (Drive) » ne s'affiche pas et les tâches sont celles d'avant.
 */
export function piecesTacheDisponible(): Promise<boolean> {
  return memoiser('table.gestion_tache_piece', () => tableExiste('gestion_tache_piece'));
}

/**
 * 🔴 LOT TACHES-ACCEPTATION — la migration 349 est-elle appliquée ? Elle porte les demandes d'acceptation et le
 * réglage d'envoi. Sans elle, aucune demande n'est posée et les tâches sont exactement celles d'avant ce lot.
 */
export function acceptationTacheDisponible(): Promise<boolean> {
  return memoiser('table.gestion_tache_demande', async () =>
    (await tableExiste('gestion_tache_demande')) && (await tableExiste('gestion_tache_reglage')));
}

/**
 * 🔴 LOT GESTION-INVITATIONS-TACHES — la migration 365 est-elle appliquée ? Elle porte les INVITÉS d'une tâche (plusieurs
 * collaborateurs, chacun sa demande, son lien et son événement d'agenda). Sans elle, une tâche a une seule personne,
 * exactement comme avant ce lot.
 */
export function invitesTacheDisponible(): Promise<boolean> {
  return memoiser('table.gestion_tache_invite', async () =>
    (await tableExiste('gestion_tache_invite')) && (await colonneExiste('gestion_tache_demande', 'invite_id')));
}

/**
 * 🔴🔴 Arno (06/12/2026) — « Relancer l'invitation » : la migration 554 est-elle appliquée ? Elle porte les RELANCES d'une invitation (un lien
 * par relance, qui désigne la même demande ; l'auteur, la date). Sans elle (ou sans les invités de la 365), aucune enveloppe ne s'affiche, aucun
 * lien de relance n'existe, et tout se comporte exactement comme avant.
 */
export function relanceInvitationDisponible(): Promise<boolean> {
  return memoiser('table.gestion_tache_relance', async () =>
    (await tableExiste('gestion_tache_relance')) && (await tableExiste('gestion_tache_invite')) && (await colonneExiste('gestion_tache_demande', 'invite_id')));
}

/**
 * 🔴 LOT GESTION-TACHES-EVENEMENTS — la migration 366 est-elle appliquée ? Elle porte les rattachements d'une tâche à des
 * événements EN COURS (plusieurs), et le point rouge dans leur frise. Sans elle, rien de cela ne s'affiche.
 */
export function evenementsTacheDisponible(): Promise<boolean> {
  return memoiser('table.gestion_tache_evenement', () => tableExiste('gestion_tache_evenement'));
}

/**
 * 🔴 LOT TACHES-AGENDA — la migration 350 est-elle appliquée ? Elle porte le réglage « Envoyer les tâches dans
 * l'agenda Google », la durée d'un rendez-vous et le journal des appels à l'agenda. Sans elle, aucune tâche ne part
 * vers l'agenda et les tâches sont exactement celles d'avant ce lot.
 */
/** 🔴 Arno (11/11/2026, lot C, migration 469) — le type « RDV » / « Tâche » d'une entrée du module. */
/** 🔴 Arno (11/11/2026, migration 470) — le créneau d'agenda d'une tâche sans heure. */
export function creneauTacheDisponible(): Promise<boolean> {
  return memoiser('colonne.gestion_tache.creneau_sans_heure', () => colonneExiste('gestion_tache', 'creneau_sans_heure'));
}
export function sorteTacheDisponible(): Promise<boolean> {
  return memoiser('colonne.gestion_tache.sorte', () => colonneExiste('gestion_tache', 'sorte'));
}

export function agendaTacheDisponible(): Promise<boolean> {
  return memoiser('table.gestion_tache_agenda_appel', async () =>
    (await tableExiste('gestion_tache_agenda_appel')) && (await colonneExiste('gestion_tache', 'duree_minutes'))
    && (await colonneExiste('gestion_tache_reglage', 'envoi_agenda')));
}

async function tableExiste(table: string): Promise<boolean> {
  try {
    const { rows } = await query<{ n: number }>(
      `SELECT count(*)::int AS n FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = $1`, [table]);
    return (rows[0]?.n ?? 0) > 0;
  } catch {
    return false; // base injoignable : on répond « non », donc l'écran se tait au lieu de proposer l'impossible
  }
}

/**
 * LOT ANNUAIRE-1 — la migration 253 est-elle appliquée ? Elle seule porte l'annuaire WIPPIMMO.
 *
 * 🔴 ELLE CONDITIONNE TOUT L'ÉCRAN « ANNUAIRE », et c'est assumé : sans elle il n'y a RIEN à montrer — ni
 * propriétaire, ni lot, ni locataire. L'entrée du menu reste donc visible mais DIT « annuaire pas encore installé »,
 * ce qui est la vérité, plutôt que de disparaître (une entrée qui s'évapore donne à croire qu'on l'a rêvée) ou
 * d'ouvrir un écran vide (qui ferait croire à un annuaire sans personne dedans).
 *
 * On sonde la table des propriétaires : les six tables de l'annuaire naissent dans UNE transaction, elles arrivent
 * donc ensemble.
 */
export function annuaireDisponible(): Promise<boolean> {
  return memoiser('table.gestion_annuaire_proprietaire', () => tableExiste('gestion_annuaire_proprietaire'));
}

/**
 * ══ 🔴🔴 LOT FICHES-ANNUAIRE (étape C) — LA MIGRATION 278 EST-ELLE APPLIQUÉE ? ═════════════════════════════════
 *
 * Elle est ce qui rend l'annuaire MODIFIABLE : les champs que WIPPIMMO ne porte pas (qualité, note, civilité d'un
 * locataire), l'ordre des cartes, l'ARCHIVAGE (jamais l'effacement), les VERROUS qui donnent la priorité à ce
 * qu'on a saisi, et le lien BIEN ↔ PROPRIÉTAIRE qui permet d'en avoir plusieurs.
 *
 * 🔴 CE QU'ELLE COMMANDE. Tant qu'elle répond « non » : aucune de ses colonnes n'est NOMMÉE, les fiches restent
 * en LECTURE SEULE — exactement ce qu'elles étaient avant ce lot — et « Modifier » est rendu DÉSACTIVÉ AVEC SON
 * MOTIF ÉCRIT. Ni absent (ce qui enverrait chercher un bug), ni actif (ce qui promettrait un geste impossible).
 *
 * ⚠️ ON SONDE LA TABLE DES VERROUS, et non une colonne : c'est la pièce SANS LAQUELLE la promesse centrale du lot
 * — « une valeur modifiée n'est plus jamais écrasée par un réimport » — ne peut pas être tenue. Permettre la
 * saisie sans elle reviendrait à laisser quelqu'un corriger un numéro que l'import effacerait le lendemain.
 */
export function annuaireModifiableDisponible(): Promise<boolean> {
  return memoiser('table.gestion_annuaire_verrou', () => tableExiste('gestion_annuaire_verrou'));
}

/**
 * 🔴 MIGRATION 369 (lot L0) — le RAPPROCHEMENT d'une fiche « app-… » retrouvée dans l'export WIPPIMMO. Sans elle,
 * l'import ne nomme pas `cle_import` et se comporte comme avant — sauf qu'il ne marque déjà plus absente une fiche
 * créée dans l'application (ce correctif-là ne demande aucune colonne).
 */
export function rapprochementAnnuaireDisponible(): Promise<boolean> {
  return memoiser('proprietaire.cle_import', () => colonneExiste('gestion_annuaire_proprietaire', 'cle_import'));
}

/**
 * 🔴 MIGRATION 370 (lot L1) — loyer de départ, taux et honoraires de gestion. Sans elle : l'import ne lit pas
 * « Tx honos » (il ne nomme aucune colonne neuve), les cartes n'affichent pas de ligne « Location », et l'écran des
 * honoraires dit qu'il n'est pas installé.
 */
export function honorairesGestionDisponible(): Promise<boolean> {
  return memoiser('table.gestion_location_conditions', () => tableExiste('gestion_location_conditions'));
}

/**
 * LOT DRIVE-1 — la migration 254 est-elle appliquée ? Elle seule porte la MÉMOIRE de l'arborescence Drive, qui est
 * aussi la LISTE BLANCHE du garde-fou.
 *
 * 🔴 SANS ELLE, AUCUNE ÉCRITURE DRIVE N'EST POSSIBLE, et c'est voulu : le garde-fou ② exige que le dossier parent
 * figure dans une table qui n'existe pas encore. La commande de construction le DIT et s'arrête — elle ne « fait pas
 * au mieux ». Une arborescence bâtie sans mémoire serait impossible à reprendre et se dédoublerait au second essai.
 */
export function arbreDriveDisponible(): Promise<boolean> {
  return memoiser('table.gestion_drive_arbre', () => tableExiste('gestion_drive_arbre'));
}

/**
 * LOT DRIVE-2 — la migration 255 est-elle appliquée ? Elle seule porte la VÉRIFICATION des copies (`verifie_le`) et
 * le journal des passes, qui sert aussi de verrou.
 *
 * 🔴 SANS ELLE, LA COPIE DE MASSE NE DÉMARRE PAS, et c'est voulu : sans `verifie_le`, « copié » ne voudrait rien
 * dire — on ne saurait pas distinguer une copie contrôlée d'un envoi accepté par Drive mais corrompu, ni quoi
 * refaire au passage suivant. Le geste MANUEL du lot 5-PJ-B, lui, continue de fonctionner exactement comme avant :
 * il n'écrit aucune des colonnes nouvelles.
 *
 * On sonde `verifie_le` : la migration ajoute les six colonnes dans UNE transaction, elles arrivent ensemble.
 */
export function copiePiecesDisponible(): Promise<boolean> {
  return memoiser('piece_drive.verifie_le', () => colonneExiste('gestion_piece_drive', 'verifie_le'));
}

/**
 * LOT DRIVE-2-bis — la migration 256 est-elle appliquée ? Elle porte la TRACE MAIL EXHAUSTIVE, les propositions de
 * tri et l'inventaire de production.
 *
 * 🔴 SANS ELLE, LA COPIE NE DÉMARRE PAS — non par prudence excessive, mais parce que la décision d'Arno du 26/09
 * est que la copie DÉPOSE dans un dossier d'arrivée en mémorisant une PROPOSITION. Sans table où l'écrire, la
 * copie perdrait le seul travail que ce lot lui demande de faire, et il faudrait tout recommencer.
 *
 * On sonde la table des adresses : la migration crée les trois tables dans UNE transaction, elles arrivent ensemble.
 */
export function adressesMessagesDisponibles(): Promise<boolean> {
  return memoiser('table.gestion_message_adresse', () => tableExiste('gestion_message_adresse'));
}

/**
 * LOT RATTACHEMENT-1 — la migration 257 est-elle appliquée ? Elle seule porte les RATTACHEMENTS d'un mail (lots,
 * propriétaires, événements) et le mémo d'examen qui alimente la file de tri.
 *
 * 🔴 TANT QU'ELLE MANQUE, LE MODULE EST EXACTEMENT CELUI D'AVANT. Le bandeau « Rattaché à » ne s'affiche pas, la
 * file « À trier » dit « pas encore installée », et AUCUNE requête ne nomme les tables absentes — ce qui ferait
 * échouer toute la conversation, pas seulement le bandeau nouveau (incident du 24/09/2026). Rien n'est retiré :
 * l'affectation aux cartes, le classement, les pièces jointes, l'annuaire fonctionnent à l'identique.
 *
 * On sonde la table des rattachements : la migration crée les deux tables dans UNE transaction, elles arrivent
 * donc ensemble.
 */
export function rattachementsDisponibles(): Promise<boolean> {
  return memoiser('table.gestion_rattachement', () => tableExiste('gestion_rattachement'));
}

/**
 * LOT DRIVE-3 — la migration 260 est-elle appliquée ? Elle porte le REGISTRE du vidage : quelles pièces n'ont plus
 * leur contenu dans MinIO, et vers quel fichier Drive l'application doit lire à leur place.
 *
 * 🔴 SANS ELLE, L'APPLICATION SERT LES PIÈCES DEPUIS MinIO EXACTEMENT COMME AVANT, et la commande de vidage refuse
 * de s'exécuter — elle n'aurait nulle part où inscrire la preuve de ce qu'elle efface, et un effacement sans preuve
 * est un effacement qu'on ne peut pas défendre.
 *
 * ⚠️ LA SONDE EST CONSULTÉE AVANT CHAQUE LECTURE DE PIÈCE. Elle ne mémorise que le « oui » (cf. `sondeSchema`) : la
 * migration peut être appliquée pendant que l'écran est ouvert, et le téléchargement suivant en tiendra compte.
 */
export function vidageDisponible(): Promise<boolean> {
  return memoiser('table.gestion_piece_vidage', () => tableExiste('gestion_piece_vidage'));
}

/**
 * LOT ENVOI-DIAG — la migration 261 est-elle appliquée ? Elle porte les AVIS DE NON-REMISE lus et rattachés.
 *
 * 🔴 TANT QU'ELLE MANQUE, LE COMPORTEMENT D'AVANT EST EXACTEMENT CONSERVÉ : aucune mention « non distribué »
 * n'apparaît, aucune requête ne nomme la table, et la relève ne tente aucune lecture d'avis. Les avis restent ce
 * qu'ils étaient — des messages ordinaires dans la boîte, visibles comme tels.
 */
export function nonRemiseDisponible(): Promise<boolean> {
  return memoiser('table.gestion_non_remise', () => tableExiste('gestion_non_remise'));
}

/**
 * LOT COPIE-SURV — la migration 259 est-elle appliquée ? Elle porte les MOTIFS d'échec de la copie, un par ligne.
 *
 * 🔴 ELLE NE CONDITIONNE RIEN, ET C'EST ESSENTIEL. Une passe de copie tourne peut-être en ce moment, avec le code
 * d'avant ce lot : elle ne doit être gênée d'aucune façon. Sans la migration, les motifs continuent d'aller au
 * terminal, exactement comme avant, et la copie se comporte à l'identique. La sonde est consultée AVANT chaque
 * écriture — jamais au milieu d'une transaction, où un repli ne pourrait plus s'exécuter.
 */
export function copieEchecsDisponibles(): Promise<boolean> {
  return memoiser('table.gestion_drive_copie_echec', () => tableExiste('gestion_drive_copie_echec'));
}

/**
 * LOT RATTACHEMENT-2 — la migration 258 est-elle appliquée ? Elle porte le VERDICT de l'enchaînement qui suit une
 * passe de relève (relevé des adresses, puis rattachement), dans trois colonnes distinctes de celles de la relève.
 *
 * ⚠️ ELLE NE CONDITIONNE PAS L'ENCHAÎNEMENT LUI-MÊME : celui-ci tourne sans elle, et son issue est alors consignée
 * dans `gestion_journal` (entité « rattachement », action « suite »). Ce qui manque en son absence, et seulement
 * cela : la ligne de bandeau qui signale un échec. On sonde `suite_resultat` — les trois colonnes naissent dans UNE
 * transaction, elles arrivent donc ensemble.
 */
export function suiteReleveDisponible(): Promise<boolean> {
  return memoiser('releve_run.suite_resultat', () => colonneExiste('gestion_releve_run', 'suite_resultat'));
}

/** LOT 5e — la migration 241 (délai d'annulation réglable) est-elle appliquée ? Sinon le délai vaut son défaut. */
export function delaiAnnulationDisponible(): Promise<boolean> {
  return memoiser('config.annulation_envoi_secondes', () => colonneExiste('gestion_config', 'annulation_envoi_secondes'));
}

/**
 * LOT 5-FIDÈLE — la migration 242 est-elle appliquée ? Elle seule permet de MÉMORISER la correspondance avec Gmail.
 *
 * ⚠️ Elle ne conditionne AUCUNE fonctionnalité : sans elle, chaque action Gmail retrouve le message par une recherche
 * `rfc822msgid:`, ce qui marche — au prix d'une requête de plus. La sonde ne sert donc qu'à éviter d'écrire dans des
 * colonnes qui n'existent pas encore.
 */
export function identifiantsGmailDisponibles(): Promise<boolean> {
  return memoiser('message.gmail_message_id', () => colonneExiste('gestion_message', 'gmail_message_id'));
}

/**
 * CORRECTIF DU 24/09/2026 — la migration 243 est-elle appliquée ? Elle ajoute « envoi » aux entités que
 * `gestion_journal` accepte. Tant qu'elle ne l'est pas, un envoi RATTACHÉ À UN ÉCHANGE se journalise quand même (sur
 * l'échange) ; seul un message tout neuf, sans échange, reste sans ligne de journal. Voir `journalEnvoi.ts`.
 *
 * On sonde la RÈGLE elle-même, pas une colonne : c'est elle, et elle seule, qui refusait l'écriture.
 */
export function journalEnvoiDisponible(): Promise<boolean> {
  return memoiser('journal.entite_envoi', async () => {
    try {
      const { rows } = await query<{ n: number }>(
        `SELECT count(*)::int AS n
           FROM pg_constraint
          WHERE conrelid = to_regclass('public.gestion_journal')
            AND conname = 'gestion_journal_entite_chk'
            AND pg_get_constraintdef(oid) LIKE '%''envoi''%'`);
      return (rows[0]?.n ?? 0) > 0;
    } catch {
      return false; // base injoignable : on répond « non », donc le rangement qui marche partout
    }
  });
}

/**
 * LOT CLASSEMENT-1 — la migration 262 est-elle appliquée ? Elle porte le REGISTRE DES DÉPLACEMENTS de pièces.
 *
 * 🔴 ELLE NE CONDITIONNE PAS LE PLAN. La simulation (`gestion:classement:plan`) ne lit que l'existant et n'écrit
 * rien : elle tourne sans cette table, et le rapport de nuit du 27/09/2026 a été produit sans elle. La sonde ne sert
 * qu'au jour où les déplacements réels seront autorisés — sans la table, aucune écriture n'est tentée.
 */
export function classementDisponible(): Promise<boolean> {
  return memoiser('table.gestion_piece_classement', () => tableExiste('gestion_piece_classement'));
}

/**
 * LOT ERGO-BOITE-3 — la migration 263 est-elle appliquée ? Elle porte `gestion_message.spam_le`, le seul endroit où
 * l'on note qu'un message était du spam chez Gmail.
 *
 * 🔴 CE QU'ELLE COMMANDE, ET C'EST BEAUCOUP. Tant qu'elle répond « non » :
 *   · la relève N'OUVRE PAS le dossier de spam — écrire la constatation serait impossible, la lire n'aurait pas de
 *     sens, et ouvrir un dossier pour rien coûterait une connexion à chaque passe ;
 *   · la colonne n'est NOMMÉE NULLE PART, ni en lecture ni en écriture. C'est la leçon de la migration 251 : nommer
 *     une colonne absente ne casse pas la fonction nouvelle, il casse TOUTE la boîte, y compris pour qui arrive par
 *     une vieille adresse ;
 *   · l'entrée « Spam » reste visible mais sans compteur, et sa liste est vide plutôt que fausse.
 */
export function spamDisponible(): Promise<boolean> {
  return memoiser('message.spam_le', () => colonneExiste('gestion_message', 'spam_le'));
}

/**
 * ══ LOT BOITE-INTERNE-CORBEILLE — la migration 275 est-elle appliquée ? ═════════════════════════════════════════
 *
 * Elle porte `gestion_message.corbeille_le` : l'état de la corbeille de GMAIL, un seul état synchronisé, comme le
 * spam et comme le lu/non lu (décision d'Arno du 29/09/2026).
 *
 * 🔴 CE QU'ELLE COMMANDE, ET C'EST TOUT LE LOT. Tant qu'elle répond « non » :
 *   · la relève N'OUVRE PAS « [Gmail]/Corbeille » — rien à écrire, rien à lire, et une connexion de moins ;
 *   · la colonne n'est NOMMÉE NULLE PART, ni en lecture ni en écriture (leçon de la 251, deux fois payée) ;
 *   · l'entrée « Corbeille » n'apparaît pas dans la colonne de gauche, et sa liste rend un prédicat impossible ;
 *   · le menu « ⋯ » d'une ligne ne propose ni « Supprimer » ni « Réintégrer » — proposer un geste qu'on ne saurait
 *     pas mémoriser serait pire que de ne rien montrer.
 *
 * ⚠️ NE PAS CONFONDRE AVEC `corbeilleDisponible()` juste au-dessus, qui sonde `gestion_fil.corbeille_le`
 * (migration 251) : c'était la corbeille INTERNE, qui ne touchait pas Gmail. Elle est DÉPASSÉE et n'a jamais servi
 * (0 échange sur 36 531) ; sa sonde n'est plus lue nulle part, et elle reste ici pour que la 251 se relise.
 */
export function corbeilleGmailDisponible(): Promise<boolean> {
  return memoiser('message.corbeille_le', () => colonneExiste('gestion_message', 'corbeille_le'));
}

/**
 * ══ LOT LECTURE-HTML-FIL-TROMBONE — la migration 276 est-elle appliquée ? ══════════════════════════════════════
 *
 * Elle porte `gestion_brouillon.corbeille_le` : un brouillon jeté AVEC la promesse de pouvoir revenir.
 *
 * 🔴 POURQUOI ELLE NE SE CONFOND PAS AVEC `abandonne_le`. Cette dernière existe depuis l'origine et veut dire
 * « jeté pour de bon ». La réutiliser aurait changé son sens rétroactivement : mesuré le 29/09/2026, 25 brouillons
 * jetés les jours précédents seraient réapparus d'un coup dans la Corbeille. Ce que quelqu'un a jeté sous une
 * règle reste jeté sous cette règle.
 *
 * 🔴 CE QU'ELLE COMMANDE. Tant qu'elle répond « non » : la colonne n'est nommée nulle part, aucun brouillon
 * n'apparaît dans la Corbeille, et l'éditeur revient à ce qu'il faisait avant ce lot — « Supprimer le brouillon »,
 * sans bandeau « Annuler ». Une promesse de retour qu'on ne peut pas tenir est pire qu'une absence de promesse.
 */
export function corbeilleBrouillonDisponible(): Promise<boolean> {
  return memoiser('brouillon.corbeille_le', () => colonneExiste('gestion_brouillon', 'corbeille_le'));
}


/**
 * LOT LISTE-GMAIL — la migration 264 est-elle appliquée ? Elle porte `gestion_fil_etoile`, l'étoile de l'ÉQUIPE
 * sur un échange.
 *
 * 🔴 CE N'EST PAS L'ÉTOILE DE GMAIL. Celle-là (libellé STARRED sur un MESSAGE) existe déjà et n'a pas besoin de
 * migration. Celle-ci est un état de NOTRE application, posé sur un ÉCHANGE, partagé et daté.
 *
 * Tant que la sonde répond « non » : la table n'est nommée nulle part, aucun échange n'est rendu étoilé, et le
 * bouton de la barre d'actions est rendu DÉSACTIVÉ avec une info-bulle qui dit pourquoi — plutôt qu'absent, ce qui
 * enverrait chercher un bug, ou actif, ce qui promettrait un geste impossible.
 */
export function etoileDisponible(): Promise<boolean> {
  return memoiser('table.gestion_fil_etoile', () => tableExiste('gestion_fil_etoile'));
}

/**
 * ══ 🔴🔴 LOT ETOILE-ET-SIGNATURE — LA MIGRATION 277 EST-ELLE APPLIQUÉE ? ═══════════════════════════════════════
 *
 * Elle porte `gestion_message.etoile_le` : l'étoile de GMAIL, gardée chez nous pour que le filtre et le compteur
 * puissent la lire sans appeler Google trente fois par page.
 *
 * 🔴 ELLE REMPLACE `etoileDisponible` COMME SOURCE DU FILTRE, et c'est tout le lot. Il y avait DEUX étoiles :
 * celle de Gmail (posée depuis la conversation, invisible de notre base) et celle de l'équipe
 * (`gestion_fil_etoile`, la seule que le filtre lisait). Mesuré le 29/09/2026 : 611 messages étoilés dans Gmail,
 * ZÉRO échange trouvé par le filtre. Décision d'Arno : une seule étoile, celle de Gmail.
 *
 * Tant que cette sonde répond « non » : la colonne n'est nommée nulle part, la réconciliation ne tourne pas, et le
 * filtre retombe mot pour mot sur ce qu'il lisait avant ce lot. Rien ne casse, et rien ne ment.
 */
export function etoileGmailDisponible(): Promise<boolean> {
  return memoiser('message.etoile_le', () => colonneExiste('gestion_message', 'etoile_le'));
}

/**
 * ══ 🔴🔴 LOT ETOILE-SIGNATURES-PIECES — LA MIGRATION 296 EST-ELLE APPLIQUÉE ? ═══════════════════════════════════
 *
 * Elle porte `gestion_piece.integree` : « les octets de cette image sont déjà posés dans le corps du message »,
 * c'est-à-dire « ce n'est pas une pièce jointe » (règle d'Arno du 03/10/2026).
 *
 * 🔴 LE CRITÈRE NE SE CALCULE PAS DANS UN `WHERE` — il faut décoder du base64 et hacher. On le range donc une
 * fois pour toutes, au dépôt et par une passe de rattrapage.
 *
 * Tant que cette sonde répond « non » : la colonne n'est nommée nulle part, et le tri des pièces retombe mot pour
 * mot sur la règle de nom/taille qui existait avant ce lot. Rien ne casse, et rien ne ment — simplement, les
 * 2 345 images intégrées que cette règle ne reconnaît pas restent comptées.
 */
export function pieceIntegreeDisponible(): Promise<boolean> {
  return memoiser('piece.integree', () => colonneExiste('gestion_piece', 'integree'));
}

/**
 * ══ 🔴🔴 LOT EMPREINTE-PIECES-DEJA-DANS-LE-DRIVE — LA MIGRATION 298 EST-ELLE APPLIQUÉE ? ════════════════════════
 *
 * Elle porte `gestion_piece.md5` : l'empreinte des octets d'une pièce, dans le MÊME alphabet que celle de Google
 * (`md5Checksum`). C'est elle, et elle seule, qui permet de reconnaître une pièce dont le contenu est déjà rangé
 * dans le Drive quand son NOM a changé en route — le cas d'Arno du 03/10/2026.
 *
 * 🔴 NOTRE sha256 NE PEUT PAS SERVIR À ÇA : Google ne rend que le md5, et calculer le sha256 des fichiers du Drive
 * supposerait de télécharger leur contenu. Les deux empreintes coexistent, chacune pour ce qu'elle sait faire.
 *
 * Tant que cette sonde répond « non » : la colonne n'est NOMMÉE NULLE PART, la reconnaissance par contenu ne joue
 * pas, et la loupe comme la pastille retombent mot pour mot sur le lien `piece_id` qu'elles suivaient avant ce lot.
 * Rien ne casse, et rien ne ment — simplement, une pièce revenue renommée reste invisible, comme aujourd'hui.
 */
export function pieceMd5Disponible(): Promise<boolean> {
  return memoiser('piece.md5', () => colonneExiste('gestion_piece', 'md5'));
}

/**
 * ══ 🔴🔴 LOT EMPREINTE-PIECES-DEJA-DANS-LE-DRIVE, NIVEAU 2 — LA MIGRATION 299 EST-ELLE APPLIQUÉE ? ══════════════
 *
 * Elle porte `gestion_drive_empreinte` : le reflet, en LECTURE SEULE, des empreintes du Drive — y compris celles
 * des fichiers que l'application n'a JAMAIS touchés (181 001 fichiers recensés, contre 26 552 copies au registre).
 *
 * 🔴 ELLE EXISTE PARCE QUE GOOGLE NE SAIT PAS CHERCHER PAR EMPREINTE : `files.list` avec `q=md5Checksum='…'`
 * répond HTTP 400. Sans index, un fichier posé à la main dans le Drive est introuvable par son contenu.
 *
 * Tant que cette sonde répond « non » : la table n'est NOMMÉE NULLE PART, l'index ne s'alimente pas, et la loupe
 * comme la pastille s'en tiennent au niveau 1 (ce que l'application a rangé). La phrase de la fenêtre dit alors,
 * exactement comme avant, que le Drive n'est pas balayé.
 */
export function indexEmpreintesDriveDisponible(): Promise<boolean> {
  return memoiser('table.drive_empreinte', () => tableExiste('gestion_drive_empreinte'));
}

/**
 * ══ LOT REDACTION-GMAIL — LA MIGRATION 265 EST-ELLE APPLIQUÉE ? ════════════════════════════════════════════════
 * Elle porte DEUX choses indépendantes, et elles se sondent SÉPARÉMENT : l'une peut exister sans l'autre si
 * quelqu'un applique la migration à moitié, et une sonde unique mentirait alors dans un sens ou dans l'autre.
 *
 * ① `gestion_brouillon.corps_html` — le corps en texte mis en forme.
 * Tant que la sonde répond « non » : l'éditeur riche fonctionne À L'ÉCRAN et l'envoi part bien en HTML (il lit ce
 * qui est à l'écran, pas la base), mais le brouillon ENREGISTRÉ ne garde que sa version texte. L'éditeur le DIT,
 * plutôt que de laisser croire que la mise en forme survivra au rechargement.
 */
export function brouillonHtmlDisponible(): Promise<boolean> {
  return memoiser('brouillon.corps_html', () => colonneExiste('gestion_brouillon', 'corps_html'));
}

/**
 * ② `gestion_brouillon_cible` — les cibles de « Classer ce mail », gardées avec le brouillon.
 *
 * Tant que la sonde répond « non » : le champ n'est PAS affiché du tout. Proposer un classement qu'on ne saurait
 * pas garder serait promettre un geste qui se perdrait au premier rechargement — pire qu'une fonction absente.
 */
export function brouillonCibleDisponible(): Promise<boolean> {
  return memoiser('table.gestion_brouillon_cible', () => tableExiste('gestion_brouillon_cible'));
}

/**
 * 🔴 LOT STATUT-HORS-GESTION — la migration 266 est-elle appliquée ? Elle seule porte le marquage « Hors gestion » :
 * ce mail ne concerne AUCUN bien (prospection, collègue, divers), décidé À LA MAIN par un collaborateur.
 *
 * 🔴 TANT QU'ELLE MANQUE, LE MODULE EST EXACTEMENT CELUI D'AVANT : aucune capsule grise nulle part, le filtre
 * « Hors gestion » de l'écran partagé ne s'affiche pas, l'option de la fenêtre de classement est GRISÉE avec une
 * info-bulle qui dit pourquoi — et AUCUNE requête ne nomme la table absente, ce qui ferait échouer tout l'écran et
 * pas seulement la nouveauté (incident du 24/09/2026).
 */
export function horsGestionDisponible(): Promise<boolean> {
  return memoiser('table.gestion_hors_gestion', () => tableExiste('gestion_hors_gestion'));
}

/**
 * 🔴 LOT RATTACHER-EN-ECRIVANT — la migration 281 est-elle appliquée ? Elle porte « INTERNE » : un échange entre
 * collègues, sans bien à rattacher.
 *
 * 🔴 TANT QU'ELLE MANQUE, la table n'est NOMMÉE NULLE PART — ni dans une jointure de liste, ni dans une lecture de
 * conversation — et le bouton « Interne » est GRISÉ avec son motif. Nommer une table absente ferait échouer TOUTE
 * la boîte, pas seulement la fonction nouvelle : c'est la règle du module depuis l'incident du lot 4a.
 */
export function interneDisponible(): Promise<boolean> {
  return memoiser('table.gestion_fil_interne', () => tableExiste('gestion_fil_interne'));
}

/**
 * ══ 🔴🔴 LOT RENOMMER-PARTOUT-ET-FINITIONS, POINT 7 — LA MIGRATION 297 EST-ELLE CÂBLÉE ? ════════════════════════
 *
 * Elle porte « INTERNE PAR MAIL » (`gestion_message_interne`, jumeau exact de `gestion_hors_gestion`).
 *
 * 🔴 ELLE A ÉTÉ LIVRÉE LE 03/10/2026 PAR LE COMMIT 559d394a, QUI S'EST ARRÊTÉ VOLONTAIREMENT. Son message le dit
 * mot pour mot : « Le modèle complet demande une marque PAR MAIL, donc la MIGRATION 297 […], LIVRÉE ET NON
 * APPLIQUÉE. Je m'arrête là et je demande l'accord d'Arno. » Le code n'a donc jamais été écrit — rien n'a été
 * perdu. Vérifié : `git log -S"gestion_message_interne"` ne rend que deux commits, celui de la migration et un
 * commentaire du 04/10.
 *
 * 🔴 TANT QUE LA TABLE MANQUE, elle n'est NOMMÉE NULLE PART, et « interne » se comporte exactement comme avant ce
 * lot : la marque d'ÉCHANGE (`gestion_fil_interne`) répond seule. C'est la règle du module depuis l'incident du
 * lot 4a — nommer une table absente ferait échouer TOUTE la boîte, pas seulement la fonction nouvelle.
 */
export function interneDuMessageDisponible(): Promise<boolean> {
  return memoiser('table.gestion_message_interne', () => tableExiste('gestion_message_interne'));
}

/**
 * 🔴 LOT RATTACHER-EN-ECRIVANT — la migration 282 est-elle appliquée ? Elle porte les BIENS COCHÉS PENDANT
 * L'ÉCRITURE, en attente que la relève capture le message envoyé.
 *
 * 🔴 TANT QU'ELLE MANQUE, la table n'est NOMMÉE NULLE PART, et la modale le DIT : les biens cochés ne seront pas
 * posés. Le mail part quand même, à classer — exactement le comportement d'avant ce lot, mais annoncé.
 */
export function envoiCiblesDisponibles(): Promise<boolean> {
  return memoiser('table.gestion_envoi_cible', () => tableExiste('gestion_envoi_cible'));
}

/**
 * 🔴 LOT MAIL-DEPUIS-BIEN-RATTACHEMENT-ET-SUGGESTIONS — la migration 338 est-elle appliquée ? Elle porte les PARTIES
 * des destinataires d'un envoi (À, Cc, Cci) : `gestion_envoi.parties_demandees` et les colonnes `partie_externe`,
 * `syndic_id`, `syndic_contact_id`, `copropriete_contact_id` de `gestion_message_adresse`, arrivées ensemble.
 */
export function envoiPartiesDisponibles(): Promise<boolean> {
  return memoiser('envoi.parties_demandees', () => colonneExiste('gestion_envoi', 'parties_demandees'));
}

/**
 * 🔴 LOT RATTACHER-EN-ECRIVANT — la migration 283 est-elle appliquée ? Elle porte « INTERNE » choisi pendant
 * l'écriture d'un message NEUF, dont l'échange n'existe pas encore.
 *
 * 🔴 TANT QU'ELLE MANQUE, la colonne n'est NOMMÉE NULLE PART : « Interne » reste posable sur une RÉPONSE (dont
 * l'échange existe déjà), et sur un message neuf l'écran dit de le faire depuis « Classer » une fois le message
 * parti. Une moitié de fonction ANNONCÉE, jamais une moitié de fonction silencieuse.
 */
export function envoiInterneDisponible(): Promise<boolean> {
  return memoiser('envoi.interne_demande', () => colonneExiste('gestion_envoi', 'interne_demande'));
}

/**
 * ⚠️ LA MÊME COLONNE, MAIS SUR LA FILE. Deux sondes SÉPARÉES, parce que les deux colonnes peuvent diverger si la
 * migration 283 est appliquée à moitié — et parce que nommer une colonne absente ferait échouer TOUT envoi mis en
 * file, pas seulement ceux qu'on marque.
 */
export function envoiInterneFileDisponible(): Promise<boolean> {
  return memoiser('envoi_file.interne_demande', () => colonneExiste('gestion_envoi_file', 'interne_demande'));
}

/**
 * 🔴🔴 LOT CLASSER-DEUX-BOUTONS — la migration 285 est-elle appliquée ? Elle porte le CLASSEMENT DU BROUILLON :
 * les biens cochés (`cibles`) et « Interne » (`interne`).
 *
 * 🔴 TANT QU'ELLE MANQUE, les deux gros boutons fonctionnent exactement pareil à l'écran, mais le choix ne
 * survit pas à la fermeture de la fenêtre — il n'a nulle part où s'écrire. L'écran le DIT, plutôt que de laisser
 * croire qu'un travail de classement est gardé alors qu'il est perdu.
 *
 * ⚠️ Nommer une colonne absente ferait échouer la lecture des brouillons ENTIÈRE, pas seulement le classement.
 * Règle du module depuis le lot 4a.
 */
export function brouillonClassementDisponible(): Promise<boolean> {
  return memoiser('brouillon.cibles', () => colonneExiste('gestion_brouillon', 'cibles'));
}

/* ══ 🔴🔴 LOT CLASSER-AVANT-ENVOI — LA MIGRATION 289, SONDÉE COLONNE PAR COLONNE ═══════════════════════════════
   Elle porte « HORS GESTION » HÉRITÉ en répondant dans un fil déjà marqué ainsi. Des trois états classants, c'est
   le seul qui ne voyageait pas tout seul : « rattaché » passe par les `cibles` du brouillon, « interne » porte sur
   l'ÉCHANGE (migration 281) — « hors gestion », lui, porte sur UN message (migration 266).

   🔴 TROIS SONDES SÉPARÉES, et jamais une seule : les trois colonnes peuvent diverger si la migration est
   appliquée à moitié, et nommer une colonne absente ferait échouer TOUTE la lecture concernée (brouillons, file
   d'envoi), pas seulement la nouveauté. Règle du module depuis l'incident du lot 4a.

   ⚠️ TANT QU'ELLES MANQUENT, la case verte « Hors gestion » s'affiche et débloque l'envoi — ce qui est bien le
   geste demandé — mais le choix n'est pas retrouvé à la réouverture du brouillon, et la marque n'est pas reportée
   sur le message envoyé. L'écran le DIT : une moitié de fonction ANNONCÉE, jamais silencieuse. */

/** La colonne qui garde l'héritage AVEC LE BROUILLON (migration 289). */
export function brouillonHorsGestionDisponible(): Promise<boolean> {
  return memoiser('brouillon.hors_gestion', () => colonneExiste('gestion_brouillon', 'hors_gestion'));
}

/** La colonne qui retient l'intention SUR L'ENVOI, le temps que la relève capture le message (migration 289). */
export function envoiHorsGestionDisponible(): Promise<boolean> {
  return memoiser('envoi.hors_gestion_demande', () => colonneExiste('gestion_envoi', 'hors_gestion_demande'));
}

/** ⚠️ LA MÊME, MAIS SUR LA FILE : un envoi différé ne doit pas perdre son classement en chemin (migration 289). */
export function envoiHorsGestionFileDisponible(): Promise<boolean> {
  return memoiser('envoi_file.hors_gestion_demande',
    () => colonneExiste('gestion_envoi_file', 'hors_gestion_demande'));
}

/**
 * ══ 🔴🔴 LOT SUIVI-CONVERSATION — la migration 290 est-elle appliquée ? ═══════════════════════════════════════
 *
 * Elle porte les PÉRIODES de classement d'une conversation, et les EXCEPTIONS mail par mail.
 *
 * 🔴 TANT QU'ELLE MANQUE, LE COMPORTEMENT EST EXACTEMENT CELUI D'AVANT : le bloc « Suivi dans la conversation »
 * n'est pas rendu, un classement vaut pour le mail qu'on classe (ou pour toute la conversation si on le demande
 * par l'ancien chemin), et aucune requête ne nomme les tables absentes. Nommer une table absente ferait échouer
 * la lecture ENTIÈRE d'une conversation, pas seulement la nouveauté — règle du module depuis l'incident du
 * lot 4a.
 *
 * ⚠️ ON SONDE LA TABLE DES PÉRIODES : les quatre tables naissent dans UNE transaction, elles arrivent ensemble.
 */
export function periodesDisponibles(): Promise<boolean> {
  return memoiser('table.gestion_fil_periode', () => tableExiste('gestion_fil_periode'));
}

/**
 * ══ 🔴🔴 LOT DOCUMENTS-AUTO-PAR-FICHE — LA MIGRATION 291 EST-ELLE APPLIQUÉE ? ═══════════════════════════════════
 *
 * Elle seule permet de ranger un document automatique chez une FICHE (propriétaire ou locataire) sans passer par
 * un bien. Tant qu'elle ne l'est pas, la section « Documents automatiques » ne s'affiche nulle part et le
 * classement ne range rien : tout se comporte exactement comme avant ce lot.
 *
 * ⚠️ ON SONDE LA CONTRAINTE, PAS UNE TABLE NI UNE COLONNE. Cette migration ne crée rien : elle DESSERRE une règle
 * existante. Le seul fait observable est donc la nouvelle forme de `gestion_rattachement_cible_bien_chk` — et on
 * la reconnaît au mot `document_auto`, qui n'apparaît nulle part ailleurs.
 */
export function documentsAutoDisponible(): Promise<boolean> {
  return memoiser('contrainte.document_auto', async () => {
    try {
      const { rows } = await query<{ n: number }>(
        `SELECT count(*)::int AS n FROM pg_constraint
          WHERE conrelid = 'gestion_rattachement'::regclass
            AND conname = 'gestion_rattachement_cible_bien_chk'
            AND pg_get_constraintdef(oid) LIKE '%document_auto%'`);
      return (rows[0]?.n ?? 0) > 0;
    } catch {
      return false; // base injoignable, ou table absente : on répond « non », donc l'écran se tait
    }
  });
}

/**
 * 🔴 LOT BANDEAU-ET-BROUILLONS — la migration 284 est-elle appliquée ? Elle porte « IGNORER » un échec d'envoi.
 */
export function envoiIgnoreDisponible(): Promise<boolean> {
  return memoiser('envoi_file.ignore_le', () => colonneExiste('gestion_envoi_file', 'ignore_le'));
}

/**
 * 🔴🔴 (Arno, 16/12/2026) la migration 570 est-elle appliquée ? Elle porte la PROCHAINE TENTATIVE d'un envoi de la file (5 s, 20 s, 60 s, puis 2 min).
 * Sans elle, une ligne dont la tentative a échoué est reprise à la passe suivante (15 s), sans palier — et jamais remise en brouillon pour autant.
 */
export function envoiFileAttenteDisponible(): Promise<boolean> {
  return memoiser('envoi_file.prochaine_tentative_le', () => colonneExiste('gestion_envoi_file', 'prochaine_tentative_le'));
}

/**
 * 🔴🔴 (Arno, 16/12/2026) la migration 571 est-elle appliquée ? Elle porte le TRANSPORT d'un mail de service mis en file après un échec (expéditeur,
 * Message-ID du service). Sans elle, un mail de service qui échoue n'est pas mis en file : il garde le comportement d'avant (l'échec est rendu).
 */
export function envoiFileTransportDisponible(): Promise<boolean> {
  return memoiser('envoi_file.transport', () => colonneExiste('gestion_envoi_file', 'transport'));
}

/**
 * 🔴 LOT CONTACTS-ET-EVENEMENT — la migration 267 est-elle appliquée ? Elle porte le LIBELLÉ DE LA COLONNE
 * WIPPIMMO d'où vient chaque coordonnée (« Mobile 1 », « Email 2 »).
 *
 * 🔴 TANT QU'ELLE MANQUE, la fiche retombe sur un libellé générique dérivé de la sorte et du rang
 * (« E-mail », « E-mail 2 ») : jamais une coordonnée orpheline, et jamais une attribution inventée — la
 * reconnaissance du 28/09/2026 a établi que l'export ne permet PAS de relier une coordonnée à une personne.
 */
export function libelleSourceContactDisponible(): Promise<boolean> {
  return memoiser('contact.libelle_source', () => colonneExiste('gestion_annuaire_contact', 'libelle_source'));
}

/**
 * 🔴 LOT CONTACTS-ET-EVENEMENT — la migration 268 est-elle appliquée ? Elle qualifie un événement (catégorie,
 * urgence) et dit SUR QUOI il porte (le bien, son propriétaire, son locataire — `gestion_evenement_partie`).
 *
 * 🔴 TANT QU'ELLE MANQUE, LE MODULE EST EXACTEMENT CELUI D'AVANT : l'écran ne propose ni catégorie ni urgence,
 * la recherche d'événements ne peut pas mettre en tête ceux du bien (elle reste la recherche d'avant, qui marche),
 * et AUCUNE requête ne nomme les colonnes ni la table absentes — ce qui ferait échouer tout l'écran.
 *
 * On sonde la TABLE : la migration crée les colonnes et la table dans UNE transaction, elles arrivent ensemble.
 */
export function evenementQualifieDisponible(): Promise<boolean> {
  return memoiser('table.gestion_evenement_partie', () => tableExiste('gestion_evenement_partie'));
}

/**
 * 🔴 LOT EDITEUR-PJ — la migration 269 est-elle appliquée ? Elle tient l'historique des pièces et des dossiers
 * qu'une personne a réellement joints à un mail (`gestion_piece_recente`).
 *
 * 🔴 TANT QU'ELLE MANQUE, LES DEUX ÉCRANS SONT EXACTEMENT CEUX D'AVANT : la section « Récents » ne s'affiche pas —
 * ni dans le sélecteur Drive, ni sous « Joindre un fichier » — et AUCUNE requête ne nomme la table absente. On
 * navigue dossier par dossier et l'on passe par le sélecteur du Mac, comme aujourd'hui.
 */
export function piecesRecentesDisponibles(): Promise<boolean> {
  return memoiser('table.gestion_piece_recente', () => tableExiste('gestion_piece_recente'));
}

/**
 * ══ 🔴🔴 LOT VIGNETTE-EVENEMENT, POINT 3 — la migration 316 est-elle appliquée ? ════════════════════════════════
 *
 * Elle tient `gestion_evenement_vu` : quand chaque collaborateur a vu chaque événement.
 *
 * 🔴 TANT QU'ELLE MANQUE, L'ÉCRAN EST EXACTEMENT CELUI D'AVANT : aucune vignette n'est mise en avant, aucune
 * requête ne nomme la table absente, et le geste « marquer vu » répond poliment qu'il n'y a rien à marquer. Un
 * effet qui ne pourrait jamais s'éteindre serait pire que pas d'effet du tout.
 */
export function evenementVuDisponible(): Promise<boolean> {
  return memoiser('table.gestion_evenement_vu', () => tableExiste('gestion_evenement_vu'));
}

/**
 * 🔴🔴 Arno (13/12/2026) — la migration 556 (les nouveautés des collègues : visites, modifications des éléments de la frise, mise en service)
 * est-elle appliquée ? Sans elle : aucune ligne n'est cerclée, la frise est celle d'avant, aucune visite ni modification n'est écrite.
 */
export function nouveautesColleguesDisponibles(): Promise<boolean> {
  return memoiser('table.gestion_nouveautes_collegues', async () =>
    (await tableExiste('gestion_evenement_visite')) && (await tableExiste('gestion_etape_modification')) && (await tableExiste('gestion_nouveautes_depart')));
}

/**
 * 🔴🔴 (Arno, 17/12/2026) la migration 576 est-elle appliquée ? Elle tient `gestion_etape_vu` (un « Vu » du créateur par élément et par version) et
 * `gestion_etape_vu_depart` (sa mise en service). Sans elle : le « vu » reste celui de la 556 (la visite de la fiche), et « Vu » n'est pas proposé.
 */
export function vusParElementDisponibles(): Promise<boolean> {
  return memoiser('table.gestion_etape_vu', async () => (await tableExiste('gestion_etape_vu')) && (await tableExiste('gestion_etape_vu_depart')));
}

/**
 * 🔴 LOT NEW-EVENEMENT-PROPRE — la migration 456 est-elle appliquée ? Elle tient `gestion_evenement_nouveaute` :
 * jusqu'à quel mail reçu chaque événement a été VU (le « New » propre à l'événement). Tant qu'elle manque, le
 * « New » est celui d'avant (le non-lu Gmail), et aucune requête ne nomme la table absente.
 */
export function evenementNouveauteDisponible(): Promise<boolean> {
  return memoiser('table.gestion_evenement_nouveaute', () => tableExiste('gestion_evenement_nouveaute'));
}

/**
 * 🔴 LOT ENVOI-ARRIERE-PLAN — la migration 271 est-elle appliquée ? Elle porte la FILE D'ENVOI persistante
 * (`gestion_envoi_file`) et l'ÉTAT des pièces d'un brouillon (`gestion_brouillon_piece.etat`).
 *
 * 🔴 TANT QU'ELLE MANQUE, LE MODULE EST EXACTEMENT CELUI D'AVANT :
 *   · l'envoi reste SYNCHRONE — la requête du navigateur attend la remise à Gmail, attente visible comprise ;
 *   · une pièce du Drive se joint en un seul temps : le navigateur attend les octets, comme aujourd'hui ;
 *   · et AUCUNE requête ne nomme la table ni les colonnes absentes, ce qui ferait échouer tout l'écran.
 *
 * ⚠️ UNE SEULE SONDE POUR LES DEUX, parce que la migration les crée dans UNE transaction : elles arrivent
 * ensemble ou pas du tout. On sonde la TABLE, qui est le morceau le plus visible.
 */
export function fileEnvoiDisponible(): Promise<boolean> {
  return memoiser('table.gestion_envoi_file', () => tableExiste('gestion_envoi_file'));
}

/**
 * 🔴🔴 LOT DRIVE-VISUALISER-ET-DOSSIERS — la migration 272 est-elle appliquée ? Elle porte le JOURNAL des dossiers
 * créés dans le Drive (`gestion_drive_dossier_cree`) : qui, quand, quel nom, quel identifiant, dans quel parent.
 *
 * 🔴 CETTE SONDE EST DIFFÉRENTE DE TOUTES LES AUTRES DU MODULE, et il faut le dire : ailleurs, une migration
 * manquante ne fait que rendre l'écran à ce qu'il était. Ici elle conditionne une ÉCRITURE DANS LE DRIVE DU CABINET.
 * Tant qu'elle manque, le bouton « + Nouveau dossier » est DÉSACTIVÉ avec son motif, et la route refuse même si on
 * l'appelle directement — on ne crée pas dans le Drive ce qu'on ne saurait pas consigner. Un dossier apparu sans
 * ligne de journal serait un dossier que personne ne pourrait expliquer.
 *
 * ⚠️ TOUT LE RESTE EST INCHANGÉ : « Visualiser », « Joindre », « Insérer un lien », la navigation, la recherche et
 * les lignes prioritaires ne dépendent pas d'elle — elle ne concerne que la création.
 */
export function journalDossierDriveDisponible(): Promise<boolean> {
  return memoiser('table.gestion_drive_dossier_cree', () => tableExiste('gestion_drive_dossier_cree'));
}

/**
 * 🔴🔴 LOT DRIVE-DEPLACER — la migration 274 est-elle appliquée ? Elle porte le JOURNAL des DÉPLACEMENTS et des
 * COPIES faits dans le Drive (`gestion_drive_mouvement`) : qui, quand, quel élément, d'où, vers où.
 *
 * 🔴 ELLE CONDITIONNE UNE ÉCRITURE DANS LE DRIVE DU CABINET, comme la 272 avant elle — et pour une raison de plus :
 * c'est dans cette table que « Annuler » relit le PARENT D'ORIGINE. Sans journal, « Annuler » devrait croire ce que
 * l'écran se rappelle, c'est-à-dire la partie qu'on vérifie. Tant qu'elle manque :
 *   · le glisser-déposer vers la zone « Pièces jointes » du mail FONCTIONNE (il n'écrit rien dans le Drive) ;
 *   · le déplacement et la copie sont DÉSACTIVÉS, avec leur motif écrit en toutes lettres ;
 *   · la route les refuse aussi, même appelée directement.
 */
export function journalMouvementDriveDisponible(): Promise<boolean> {
  return memoiser('table.gestion_drive_mouvement', () => tableExiste('gestion_drive_mouvement'));
}

/**
 * ══ 🔴🔴 LOT CONTACTS-EXTERNES — LA MIGRATION 293 EST-ELLE APPLIQUÉE ? ══════════════════════════════════════════
 *
 * Elle seule permet qu'un mail rattaché à un bien porte, EN PLUS, une relation vers une personne nommée du dossier
 * — la règle `intervention`. Tant qu'elle ne l'est pas :
 *   · la 2ᵉ étape « Classer ce nouveau contact » ne s'affiche NULLE PART ;
 *   · la section « Échanges par un contact extérieur » n'apparaît sur aucune fiche ;
 *   · aucune requête ne nomme `gestion_contact_externe`, `role_instantane` ni les deux tables de personnes ;
 *   · le classement d'un mail se comporte EXACTEMENT comme avant ce lot, au geste près.
 *
 * ⚠️ ON SONDE LA TABLE `gestion_contact_externe`, et une seule sonde suffit pour les six morceaux : la migration
 * les crée dans UNE transaction, donc ils arrivent ensemble ou pas du tout. C'est la règle déjà écrite pour
 * `fileEnvoiDisponible`, et on prend le morceau le plus VISIBLE.
 *
 * ⚠️ POURQUOI PAS LA CONTRAINTE, comme `documentsAutoDisponible`. La 291 ne CRÉAIT rien — elle desserrait une
 * règle, et la contrainte était son seul fait observable. Ici il y a des tables : les sonder coûte une requête
 * `information_schema` au lieu d'une lecture de `pg_constraint`, et se lit sans connaître le nom de la contrainte.
 */
export function interventionsDisponibles(): Promise<boolean> {
  return memoiser('table.gestion_contact_externe', () => tableExiste('gestion_contact_externe'));
}

/**
 * ══ 🔴🔴 LOT URGENT-VERIF-SUIVI-ET-76-BIENS — LA MIGRATION 294 EST-ELLE APPLIQUÉE ? ═══════════════════════════
 *
 * Elle seule permet qu'un type de contact externe soit ÉCRIT À LA MAIN (« Personnaliser… »). La 293 avait gravé
 * la liste des huit types dans une contrainte ; la 294 la remplace par une vérification de FORME.
 *
 * Tant qu'elle n'est pas appliquée :
 *   · le choix « Personnaliser… » ne s'affiche NULLE PART ;
 *   · « Diagnostiqueur » n'est pas proposé non plus — la base le refuserait, et un choix qui échoue en silence
 *     est pire qu'un choix absent (les trois champs du contact ne bloquent jamais le classement) ;
 *   · les huit types d'origine fonctionnent exactement comme aujourd'hui.
 *
 * ⚠️ ON SONDE LA CONTRAINTE, PAS UNE TABLE : cette migration ne crée rien, elle DESSERRE. Son seul fait
 * observable est la forme de `gestion_contact_externe_type_chk` — et on la reconnaît au mot `lower`, qui
 * n'apparaît que dans la nouvelle écriture. C'est exactement la méthode de `documentsAutoDisponible`.
 */
export function typesLibresDisponibles(): Promise<boolean> {
  return memoiser('contrainte.type_libre', async () => {
    try {
      const { rows } = await query<{ n: number }>(
        `SELECT count(*)::int AS n FROM pg_constraint
          WHERE conrelid = 'gestion_contact_externe'::regclass
            AND conname = 'gestion_contact_externe_type_chk'
            AND pg_get_constraintdef(oid) LIKE '%lower%'`);
      return (rows[0]?.n ?? 0) > 0;
    } catch {
      // base injoignable, ou table absente (293 non appliquée) : on répond « non », donc l'écran se tait
      return false;
    }
  });
}

/**
 * ══ 🔴🔴 LOT DRIVE-MENU-SUPPRIMER-DUPLIQUER-LOUPE — LA MIGRATION 295 EST-ELLE APPLIQUÉE ? ════════════════════════
 *
 * Elle seule permet au journal des gestes Drive de consigner une MISE À LA CORBEILLE (et son retour). Tant qu'elle
 * n'est pas appliquée :
 *   · l'entrée « Supprimer » ne s'affiche NULLE PART dans le menu contextuel ;
 *   · la route `/drive/corbeille` REFUSE, même appelée directement ;
 *   · tout le reste de la fenêtre Drive se comporte exactement comme avant ce lot.
 *
 * 🔴 ET C'EST LA RÈGLE DU LOT DRIVE-DEPLACER, APPLIQUÉE À UN GESTE PLUS LOURD : on n'écrit pas dans le Drive du
 * cabinet ce qu'on ne saurait pas consigner. Un document disparu d'un dossier où quelqu'un le cherche, sans une
 * ligne pour dire qui l'a mis à la corbeille et quand, est pire qu'un document qu'on n'a pas touché.
 *
 * ⚠️ ON SONDE LA CONTRAINTE, PAS UNE TABLE : cette migration ne crée rien, elle ÉLARGIT. Son seul fait observable
 * est la forme de `gestion_drive_mouvement_action_chk` — et on la reconnaît au mot `corbeille`, qui n'apparaît que
 * dans la nouvelle écriture. C'est la méthode de `documentsAutoDisponible` et de `typesLibresDisponibles`.
 */
export function corbeilleDriveDisponible(): Promise<boolean> {
  return memoiser('contrainte.drive_corbeille', async () => {
    try {
      const { rows } = await query<{ n: number }>(
        `SELECT count(*)::int AS n FROM pg_constraint
          WHERE conrelid = 'gestion_drive_mouvement'::regclass
            AND conname = 'gestion_drive_mouvement_action_chk'
            AND pg_get_constraintdef(oid) LIKE '%corbeille%'`);
      return (rows[0]?.n ?? 0) > 0;
    } catch {
      // base injoignable, ou table absente (274 non appliquée) : on répond « non », donc l'écran se tait
      return false;
    }
  });
}

/**
 * ══ 🔴🔴 LOT HISTORIQUE-BIEN-1 — LA MIGRATION 304 EST-ELLE APPLIQUÉE ? ═══════════════════════════════════════════
 *
 * Elle porte `gestion_partie_categorie` : DE QUI une adresse est le contact — du propriétaire de ce bien, de son
 * locataire, de personne (`independant`, catégorie GLOBALE jamais rattachée à un bien), ou pas encore tranché
 * (`a_repartir`).
 *
 * 🔴 TANT QU'ELLE RÉPOND « NON », LA TABLE N'EST NOMMÉE NULLE PART : aucune catégorie n'est lue, aucun rangement
 * n'est posé, la reprise s'arrête en le DISANT, et tout le module se comporte exactement comme avant ce lot. C'est
 * la règle du module depuis l'incident du lot 4a — nommer une table absente ne casse pas la fonction nouvelle, il
 * casse TOUT l'écran, y compris pour qui arrive par une vieille adresse.
 *
 * ⚠️ DEUX SONDES SÉPARÉES POUR UNE SEULE MIGRATION, contrairement à l'habitude du module. La raison n'est pas la
 * crainte d'une migration appliquée à moitié (elle crée les deux tables dans UNE transaction) : c'est que les deux
 * tables servent à des choses INDÉPENDANTES. La catégorie est un jugement, lisible sans aucune carte ; la carte est
 * un contenu d'écran. Une sonde unique aurait lié le sort de l'une au sort de l'autre sans nécessité.
 */
export function partieCategorieDisponible(): Promise<boolean> {
  return memoiser('table.gestion_partie_categorie', () => tableExiste('gestion_partie_categorie'));
}

/**
 * ══ 🔴🔴 LOT HISTORIQUE-BIEN-1 — LA MIGRATION 304, VERSANT CARTES ════════════════════════════════════════════════
 *
 * Elle porte `gestion_contact_carte` : la carte de contact affichée du côté propriétaire ou locataire d'UN bien,
 * avec le nom deviné et le téléphone quand on les a.
 *
 * 🔴 TANT QU'ELLE RÉPOND « NON », la table n'est nommée nulle part, aucune carte n'est lue ni créée, et les fiches
 * de bien sont exactement celles d'avant ce lot. Les cartes CLIENTS (propriétaires, locataires de l'annuaire) ne
 * dépendent pas d'elle et ne changent pas d'un pixel — elles ne passent par aucune de ces deux tables.
 */
export function contactCarteDisponible(): Promise<boolean> {
  return memoiser('table.gestion_contact_carte', () => tableExiste('gestion_contact_carte'));
}

/**
 * ══ 🔴🔴 LOT HISTORIQUE-BIEN-7 — LA MIGRATION 305 : LA NOTE D'UNE CARTE DE CONTACT ═══════════════════════════════
 *
 * Demande d'Arno : le gabarit d'une carte de contact porte une NOTE, comme une carte client. C'est la seule chose
 * qui manquait au schéma de la 304.
 *
 * 🔴 TANT QU'ELLE RÉPOND « NON », LA COLONNE N'EST NOMMÉE NULLE PART : la note vaut `null` partout, et la ligne
 * s'affiche « non renseignée » — exactement comme une carte dont personne n'a écrit la note. Nommer une colonne
 * absente ferait tomber la lecture ENTIÈRE, et avec elle les deux carrousels et le bloc du bas (leçon de la
 * migration 251, repayée au lot 4a).
 */
export function noteContactCarteDisponible(): Promise<boolean> {
  return memoiser('colonne.gestion_contact_carte.note', () => colonneExiste('gestion_contact_carte', 'note'));
}

/**
 * ══ 🔴🔴 LOT HISTORIQUE-BIEN-8, POINT 3 — LA MIGRATION 306 : LES CHAMPS D'UNE « NOUVELLE FICHE » ═════════════════
 *
 * Demande d'Arno : « Le formulaire du “+” doit être le MÊME que celui des clients » — civilité, prénom, qualité,
 * adresse postale, code postal, commune, et la liste ordonnée des téléphones et e-mails.
 *
 * 🔴 UNE SEULE SONDE POUR LES SEPT COLONNES, parce qu'une seule migration les apporte toutes. Sept sondes
 * auraient autorisé six états intermédiaires qui n'existent pas, et c'est six branches d'écran à tenir pour
 * rien. On interroge `coordonnees`, la dernière de la liste du fichier : si elle est là, les six autres le sont.
 *
 * 🔴 TANT QU'ELLE RÉPOND « NON », AUCUNE DES SEPT N'EST NOMMÉE : la carte se lit et s'écrit exactement comme au
 * lot 7 (nom, téléphone, note), et le formulaire garde ses champs — ils ne sont simplement pas gardés en base.
 * Nommer une colonne absente ferait tomber la lecture ENTIÈRE, et avec elle les deux carrousels ET le bloc du bas
 * (leçon de la migration 251, repayée au lot 4a).
 */
export function ficheContactCarteDisponible(): Promise<boolean> {
  return memoiser('colonne.gestion_contact_carte.coordonnees',
    () => colonneExiste('gestion_contact_carte', 'coordonnees'));
}

/**
 * ══ 🔴🔴 LOT RATTACHEMENT-AUTOMATIQUE-REGLES-R1-R4-ET-LECTURE-DE-L-OBJET — LA MIGRATION 345 ══════════════════════════
 * La table du réglage des nouvelles règles (mise en service, durée « ancien locataire »). Tant qu'elle n'existe pas, le
 * moteur de rattachement se comporte EXACTEMENT comme avant ce lot (décision C : rien sur l'existant).
 */
export function reglageRattachementDisponible(): Promise<boolean> {
  return memoiser('table.gestion_rattachement_reglage', () => tableExiste('gestion_rattachement_reglage'));
}

/**
 * ══ 🔴🔴 LOT GLISSER-DEPOSER-ENTRE-TOUTES-LES-FAMILLES-DES-PARTIES — LA MIGRATION 344 : « SYNDIC & IMMEUBLE » RANGÉ À LA MAIN ══
 * La 344 élargit `gestion_partie_categorie_categorie_chk` à `syndic_immeuble` (classement LOCAL, sur un bien). On lit la
 * contrainte elle-même. Tant qu'elle répond « non », la zone « Syndic & immeuble » n'accepte aucun dépôt et le serveur
 * refuse le geste avec son motif : exactement le comportement d'avant ce lot.
 */
export function syndicLocalDisponible(): Promise<boolean> {
  return memoiser('contrainte.gestion_partie_categorie.syndic_immeuble', async () => {
    try {
      const { rows } = await query<{ n: number }>(
        `SELECT count(*)::int AS n
           FROM pg_constraint
          WHERE conrelid = to_regclass('public.gestion_partie_categorie')
            AND conname = 'gestion_partie_categorie_categorie_chk'
            AND pg_get_constraintdef(oid) LIKE '%''syndic_immeuble''%'`);
      return (rows[0]?.n ?? 0) > 0;
    } catch {
      return false; // base injoignable : le geste reste fermé, comme avant ce lot
    }
  });
}

/**
 * ══ 🔴🔴 LOT ANCIENS-LOCATAIRES-VIOLET — LA MIGRATION 318 : UN CONTACT RATTACHÉ À UN ANCIEN LOCATAIRE ════════════
 *
 * Demande d'Arno (07/10/2026) : « Le contact ajouté est rattaché à l'ancien locataire, pas au locataire actuel ni
 * au bien en général. » La 318 apporte la colonne `locataire_id` sur les DEUX tables du rangement
 * (`gestion_partie_categorie` et `gestion_contact_carte`) et ouvre la valeur `ancien_locataire`.
 *
 * 🔴 UNE SEULE SONDE POUR LES DEUX TABLES, parce qu'une seule migration les apporte toutes les deux. On
 * interroge `gestion_contact_carte`, la seconde du fichier : si elle est là, l'autre l'est aussi.
 *
 * 🔴 TANT QU'ELLE RÉPOND « NON », LA COLONNE N'EST NOMMÉE NULLE PART et le geste est REFUSÉ AVEC SON MOTIF plutôt
 * qu'enregistré de travers : un contact d'ancien locataire qui serait rangé « côté locataire » faute de colonne
 * apparaîtrait sur la carte du locataire EN PLACE — c'est-à-dire exactement ce qu'Arno écarte. Le reste de la
 * fiche (les cartes, les capsules, les couleurs) se lit et s'écrit comme avant ce lot.
 */
export function contactAncienLocataireDisponible(): Promise<boolean> {
  return memoiser('colonne.gestion_contact_carte.locataire_id',
    () => colonneExiste('gestion_contact_carte', 'locataire_id'));
}

/**
 * ══ 🔴🔴 LOT MONGA-1, POINT 1 — LA MIGRATION 311 : LES INTERVENTIONS MONGA ════════════════════════════════════
 *
 * Elle apporte les deux tables du lot : `gestion_monga_mail` (ce que DIT chaque mail Monga) et
 * `gestion_monga_lien` (le lien référence ↔ événement, décidé par un clic d'Arno).
 *
 * 🔴 UNE SEULE SONDE POUR LES DEUX, parce qu'une seule migration les apporte toutes les deux, dans la même
 * transaction. Deux sondes auraient autorisé un état intermédiaire qui n'existe pas — et c'est une branche
 * d'écran à tenir pour rien.
 *
 * 🔴 TANT QU'ELLE RÉPOND « NON », MONGA N'EXISTE PAS POUR L'APPLICATION : les mails Monga restent du courrier
 * ordinaire, ils passent par « À classer » et « À rattacher » comme avant, et aucun encart ne s'affiche. C'est
 * exactement le comportement d'aujourd'hui — pas un écran dégradé, l'écran d'avant. Nommer une table absente
 * ferait tomber la file ENTIÈRE (leçon de la migration 251, repayée au lot 4a).
 */
export function mongaDisponible(): Promise<boolean> {
  return memoiser('table.gestion_monga_lien', () => tableExiste('gestion_monga_lien'));
}

/**
 * ══ 🔴🔴 LOT COMPOSEUR-FENETRE-COMPLETE — la migration 351 est-elle appliquée ? ═══════════════════════════════════════
 * Elle porte le rattachement COMPLET choisi dans le composeur (portée du suivi, biens du suivi de fond décochés) : avec
 * le brouillon, dans la file d'envoi, puis attaché à l'envoi parti jusqu'à la capture du mail. Sans elle, le composeur
 * se comporte comme avant (les biens choisis deviennent des rattachements manuels du mail envoyé).
 */
export function brouillonRattachementDisponible(): Promise<boolean> {
  return memoiser('brouillon.rattachement', () => colonneExiste('gestion_brouillon', 'rattachement'));
}
export function envoiFileRattachementDisponible(): Promise<boolean> {
  return memoiser('envoi_file.rattachement', () => colonneExiste('gestion_envoi_file', 'rattachement'));
}
/**
 * 🔴🔴 (Arno, 17/12/2026) LA MARQUE « ENVOI NON ABOUTI » D'UN BROUILLON (migration 572) : l'écran n'a pas pu joindre le serveur pendant 10 minutes, ou
 * la fenêtre a été fermée pendant l'attente. Sans la colonne : aucune marque n'est écrite ni lue, la liste garde son ordre d'avant.
 */
export function brouillonEnvoiNonAboutiDisponible(): Promise<boolean> {
  return memoiser('brouillon.envoi_non_abouti_le', () => colonneExiste('gestion_brouillon', 'envoi_non_abouti_le'));
}
/**
 * 🔴🔴 (Arno, 17/12/2026) LA GARDE D'IDEMPOTENCE DES GESTES DE MAIL DE SERVICE (migration 573) : la table `gestion_geste_idempotent`, une ligne par clé
 * reçue d'un écran (relance d'invitation, complément propriétaire, décompte). Sans la table : le geste s'exécute comme avant, sans garde ni clé.
 */
export function gesteIdempotentDisponible(): Promise<boolean> {
  return memoiser('table.gestion_geste_idempotent', () => tableExiste('gestion_geste_idempotent'));
}
export function envoiClassementDisponible(): Promise<boolean> {
  return memoiser('table.gestion_envoi_classement', () => tableExiste('gestion_envoi_classement'));
}

/**
 * 🔴 Arno (23/10/2026) — la migration 410 (`gestion_evenement.rattache_depuis`, la date de début de rattachement des mails) est-elle
 * appliquée ? Sans elle, la création n'écrit pas la colonne, et la règle des périodes la lit par `to_jsonb` (NULL ⇒ règle d'avant).
 */
export function rattacheDepuisDisponible(): Promise<boolean> {
  return memoiser('evenement.rattache_depuis', () => colonneExiste('gestion_evenement', 'rattache_depuis'));
}

/**
 * 🔴 LOT FRISE-CORRECTION-MANUELLE (26/10/2026) — la migration 429 (colonnes `auto_*` et `corrige_*` de `gestion_monga_etape`) est-elle
 * appliquée ? Sans elle, le panneau de correction s'affiche en lecture (« disponible après la mise à jour »), aucune colonne de
 * correction n'est nommée, et la relève insère ses étapes comme avant. Sondée HORS transaction, comme toutes les sondes du module.
 */
export function correctionEtapeDisponible(): Promise<boolean> {
  return memoiser('etape.corrige_le', () => colonneExiste('gestion_monga_etape', 'corrige_le'));
}

/**
 * 🔴 LOT GESTION-TRADUCTION (10/11/2026) — la migration 463 (`gestion_monga_traduction`) est-elle appliquée ? Sans elle, aucun
 * commentaire n'est traduit, et la frise lit ses étapes sans jointure, comme avant. Sondée HORS transaction.
 */
export function traductionDisponible(): Promise<boolean> {
  return memoiser('table.gestion_monga_traduction', () => tableExiste('gestion_monga_traduction'));
}

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) « LES ÉVÉNEMENTS D'UN BIEN » — LES DEUX AXES, POUR LES LECTURES QUI N'EN LISAIENT QU'UN. PUR. ══
 *
 * DEMANDE D'ARNO : « un seul et même bien peut avoir plusieurs événements en simultané », et un événement peut
 * désormais naître SANS MAIL (bouton « Créer un événement » de la fiche du bien).
 *
 * ═══ CE QUI ÉTAIT VRAI, ET QUI NE SUFFIT PLUS ══════════════════════════════════════════════════════════════════════
 *
 * Un événement tient à un bien par DEUX axes, et la moitié du module les lit déjà tous les deux — le bloc
 * « Événements » de la fiche (`mongaEtapeRepo.evenementsDuBien`), la pastille des lignes de mail
 * (`sqlEvenementsDesMessages`), les événements proposés à Monga (`mongaRepo`), le bien d'une carte (`fileRepo`) :
 *   ① ses MAILS — une conversation rattachée à l'événement, dont un mail porte un rattachement confirmé vers ce lot ;
 *   ② ses PARTIES — la ligne « lot » de `gestion_evenement_partie` (migration 268), ce sur quoi la carte porte.
 *
 * Trois lectures ne connaissaient que le premier : la bande orange de la fiche du bien, le compteur de la carte d'un
 * bien sur la fiche du propriétaire (`annuaireRepo`), et la liste du cadre « Période » de l'historique
 * (`historiqueBienRepo`). Tant qu'un événement naissait toujours d'un mail, c'était sans conséquence. Un événement créé
 * par le bouton n'a AUCUN mail : sans le second axe, sa frise paraîtrait dans le bloc « Événements » pendant que la
 * bande orange resterait éteinte et que « Un événement » ne le proposerait pas.
 *
 * 🔴 UNE SEULE ÉCRITURE, PARTAGÉE PAR LES TROIS : la bande et la liste doivent répondre « au mot près » la même chose
 * (règle du lot MARQUES-EVENEMENT-EN-COURS) — elles appellent donc la même fonction, au lieu de deux textes à tenir
 * d'accord.
 *
 * 🔴 L'AXE DES MAILS EST CELUI D'AVANT, MOT POUR MOT : la jointure par l'ÉCHANGE (`fil_id`), le rattachement
 * confirmé vers le lot. Aucun événement qui était compté ne cesse de l'être ; l'axe des parties ne fait qu'en ajouter.
 *
 * ⚠️ SANS LA MIGRATION 268, la table des parties n'existe pas : elle n'est alors nommée nulle part (`avecParties`
 * vient de la sonde `evenementQualifieDisponible`), et la lecture est exactement celle d'avant.
 * ⚠️ AUCUN ACCENT NI ACCENT GRAVE DANS LE SQL ÉMIS : il est glissé dans des littéraux gabarits.
 */
export interface OptionsEvenementsDuBien {
  /** La migration 268 est-elle là (table des parties) ? */
  avecParties: boolean;
  /**
   * Ne compter que les rattachements du MAIL lui-même (`piece_id IS NULL`), pas ceux d'une de ses pièces. C'est la
   * condition que la liste du cadre « Période » portait déjà ; la bande orange ne la portait pas. Chacune garde la sienne.
   */
  sansLesPieces?: boolean;
}

/**
 * LES IDENTIFIANTS DES ÉVÉNEMENTS QUI PORTENT SUR CE BIEN — une sous-requête à glisser dans `e.id IN (…)`.
 *
 * `cle` est une EXPRESSION SQL qui vaut la clé WIPPIMMO du lot : un paramètre (`$1`) ou une colonne de la requête
 * appelante (`lo.wippimmo_id`). Elle n'est jamais une valeur : rien de ce qu'un écran envoie n'entre dans ce texte.
 */
export function sqlEvenementsDuBien(cle: string, o: OptionsEvenementsDuBien): string {
  const parSesMails = `SELECT svv_ea.evenement_id
            FROM gestion_rattachement svv_er
            JOIN gestion_message svv_em ON svv_em.id = svv_er.message_id
            JOIN gestion_affectation svv_ea ON svv_ea.fil_id = svv_em.fil_id AND svv_ea.actif
           WHERE svv_er.cible_sorte = 'lot' AND svv_er.cible_cle = ${cle} AND svv_er.statut = 'confirme'${
  o.sansLesPieces === true ? ' AND svv_er.piece_id IS NULL' : ''}`;
  if (!o.avecParties) return parSesMails;
  return `${parSesMails}
          UNION
          SELECT svv_ep.evenement_id
            FROM gestion_evenement_partie svv_ep
           WHERE svv_ep.sorte = 'lot' AND svv_ep.retire_le IS NULL AND svv_ep.cle = ${cle}`;
}

/**
 * COMBIEN DE MAILS DE CE BIEN PORTENT CET ÉVÉNEMENT — le nombre écrit à côté de chaque choix du cadre « Période »
 * (« … · en cours · 3 mails »). Le même compte qu'avant : les mails des conversations rattachées à l'événement qui
 * portent un rattachement confirmé vers ce lot. Un événement créé sans mail rend 0, et c'est juste.
 */
export function sqlNbMailsDuBienDansLEvenement(aliasEvenement: string, cle: string): string {
  return `(SELECT count(DISTINCT svv_nm.id)
             FROM gestion_affectation svv_na
             JOIN gestion_message svv_nm ON svv_nm.fil_id = svv_na.fil_id
             JOIN gestion_rattachement svv_nr ON svv_nr.message_id = svv_nm.id
            WHERE svv_na.evenement_id = ${aliasEvenement}.id AND svv_na.actif
              AND svv_nr.cible_sorte = 'lot' AND svv_nr.cible_cle = ${cle} AND svv_nr.statut = 'confirme'
              AND svv_nr.piece_id IS NULL)`;
}

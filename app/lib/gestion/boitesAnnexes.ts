/**
 * ══ 🔴🔴 LES BOÎTES MAIL ANNEXES — LA RÈGLE GÉNÉRALE ET LE REGISTRE (Arno, 01/12/2026, 19h09). PUR. ════════════════════════════════════════════════════
 * « lorsque l'on ouvre une conversation depuis l'une de ces boîtes mails annexes (20 % ou Entretiens), alors toute la conversation est historisée dans la
 * boîte annexe respective, y compris les messages qui auraient été répondus directement depuis la boîte générale […] et cela devra être le cas aussi pour
 * les prochains modules : assurance PNO (propriétaires), assurance habitation (locataires), suivi des réceptions de taxe foncière (propriétaires). »
 *
 * LA RÈGLE : un FIL est « ouvert depuis une boîte annexe » dès qu'un mail parti de cette boîte y est capturé (ou y répond). Alors TOUS ses messages, passés et
 * futurs, d'où que l'on réponde (boîte annexe, boîte générale, transfert — qui reste dans le fil par ses en-têtes), apparaissent dans la boîte annexe de la
 * ligne ; ils sont aussi dans la boîte générale (le fil y est), et dans l'historique du bien : le mail parti de la boîte annexe rattache « Toute la
 * conversation » (anciens mails compris), et les transferts de ces fils héritent du bien comme les réponses. Rien n'est jamais retiré.
 *
 * UN SEUL MÉCANISME : chaque module DÉCLARE ici sa table de liens (en ajout seul : `cle_idempotence` de l'envoi ↔ la ligne) et la clé de sa ligne ; la
 * lecture (`boitesAnnexesRepo.mailsDeLaBoite`), le « fil ouvert depuis une boîte annexe » (`sqlFilDeBoiteAnnexe`) et le rattachement à l'envoi
 * (`RATTACHEMENT_BOITE_ANNEXE`) sont COMMUNS. Brancher un module : PASSATION.md, « Comment brancher un nouveau module de boîte annexe ».
 */
export interface BoiteAnnexe {
  /** le nom du module (repère, journaux) */
  module: string;
  /** la table des liens envoi ↔ ligne (colonnes `cle_idempotence`, et celles de la ligne) */
  table: string;
  /** l'expression SQL (alias `l`) de la clé TEXTE de la ligne ; `etendue` : les colonnes ajoutées par une migration plus récente sont là */
  cleLigne: (etendue: boolean) => string;
  /** le filtre SQL (alias `l`) des lignes demandées, sur `$1` (tableau d'identifiants) */
  filtre: string;
  /** une colonne de la table dont la présence dit que la table existe (sonde) */
  sonde: string;
  /** une colonne ajoutée plus tard (sonde de `etendue`), ou rien */
  sondeEtendue?: string;
  /**
   * 🔴 (Arno, 02/12/2026, 10h22 et 10h42 — 3a) la source des liens quand un envoi vaut pour PLUSIEURS lignes (taxe foncière : un mail par propriétaire, tous
   * ses biens) : une sous-requête aux mêmes colonnes que `table`, lue si sa table est là (sonde) ; sinon `table`
   */
  depuis?: { sql: string; table: string; sonde: string };
}

export const BOITES_ANNEXES = {
  /** « 20 % à restituer » (migration 515) : la ligne = la sortie validée */
  vingt_pourcent: { module: '20 % à restituer', table: 'gestion_location_mail_vingt', cleLigne: () => 'l.sortie_validee_id::text',
    filtre: 'l.sortie_validee_id = ANY($1::bigint[])', sonde: 'sortie_validee_id' },
  /** « Entretiens » (migrations 528, 533) : la ligne = « bien-locataire », ou « bien-p{propriétaire} » d'un bien vacant */
  entretiens: { module: 'Entretiens', table: 'gestion_location_mail_entretien',
    cleLigne: (etendue: boolean) => `l.lot_id::text || '-' || ${etendue ? "coalesce(l.locataire_id::text, 'p' || l.proprietaire_id::text)" : 'l.locataire_id::text'}`,
    filtre: 'l.lot_id = ANY($1::bigint[])', sonde: 'lot_id', sondeEtendue: 'proprietaire_id' },
  // 🔴🔴 (Arno, 01/12/2026, 21h28) les suivis annuels de justificatif (migration 537) : UNE table, filtrée par suivi
  /** « Assurance locataire » : la ligne = « bien-locataire » */
  assurance_locataire: { module: 'Assurance locataire', table: 'gestion_suivi_mail', cleLigne: () => "l.lot_id::text || '-' || l.locataire_id::text",
    filtre: "l.suivi = 'assurance_locataire' AND l.lot_id = ANY($1::bigint[])", sonde: 'suivi' },
  /** « Assurance PNO » : la ligne = le bien (un mail par propriétaire, tous sur la ligne du bien) */
  assurance_pno: { module: 'Assurance PNO', table: 'gestion_suivi_mail', cleLigne: () => 'l.lot_id::text',
    filtre: "l.suivi = 'assurance_pno' AND l.lot_id = ANY($1::bigint[])", sonde: 'suivi' },
  /** « Taxe foncière » : la ligne = le bien ; 🔴 (539) un mail listé sur la ligne de CHACUN des biens qu'il liste */
  taxe_fonciere: { module: 'Taxe foncière', table: 'gestion_suivi_mail', cleLigne: () => 'l.lot_id::text',
    filtre: "l.suivi = 'taxe_fonciere' AND l.lot_id = ANY($1::bigint[])", sonde: 'suivi',
    depuis: { table: 'gestion_suivi_mail_bien', sonde: 'lot_id', sql: `SELECT suivi, lot_id, cle_idempotence, modele FROM gestion_suivi_mail
      UNION ALL SELECT m.suivi, b.lot_id, m.cle_idempotence, m.modele FROM gestion_suivi_mail_bien b JOIN gestion_suivi_mail m ON m.cle_idempotence = b.cle_idempotence AND m.lot_id <> b.lot_id` } },
} as const satisfies Record<string, BoiteAnnexe>;
export type ModuleAnnexe = keyof typeof BOITES_ANNEXES;

/** Le rattachement d'un mail parti d'une boîte annexe : son bien, « Toute la conversation » (anciens mails compris, et la suite). PUR. */
export const RATTACHEMENT_BOITE_ANNEXE = { position: 'conversation' as const, retires: [] as never[] };

/** Le fil de l'envoi (alias `e`) une fois son mail capturé (`m`), sinon le fil auquel il répond (l'envoi le connaît). PUR. */
export const SQL_FIL_DE_L_ENVOI = 'coalesce(m.fil_id, e.fil_id)';

import { query } from '../db/client';

/**
 * ══ 🔴🔴 RATTRAPAGE — LES MAILS DE SUIVI SANS LE BIEN DE LEUR LIGNE (Arno, 03/12/2026). IMPUR (base). ════════════════════════════════════════════════
 * « Rattrapage : rattache au bien de la ligne les mails de suivi qui n'en ont pas (réels et fictifs), par l'opération de rattachement existante — réversible,
 * journalisée, rien supprimé, aucun autre champ modifié. »
 *   · LES MAILS VISÉS : ceux des Échanges d'une ligne de suivi (cinq suivis) — tous les messages des fils où est parti un mail du suivi (envoyés, relances,
 *     réponses reçues) — qui n'ont PAS de lien confirmé et vivant vers le bien de la ligne (la règle de l'historique : `sqlLiensDuBien`).
 *   · L'ÉCRITURE : `rattacher` (rattachementRepo), LA porte des sept écrans — journal, index unique partiel, confirmation d'un candidat déjà posé, aucun
 *     doublon. Un lien déjà décidé par une personne vers CE bien — confirmé, retiré, rejeté ou « sorti du suivi » — exclut le mail : on ne défait jamais un
 *     geste (seul un lien « proposé » est confirmé, par la même porte).
 *   · IDEMPOTENT : une seconde passe ne trouve plus rien.
 */
export interface MailSansBien {
  messageId: number; sens: 'recu' | 'envoye'; suivi: string; origine: 'envoye_suivi' | 'automatique' | 'recu_reponse';
  lotId: number; cle: string; libelle: string; objet: string | null; le: string | null; essai: boolean;
}

/** La requête (exposée pour les tests : ses fragments). LECTURE SEULE. */
export const SQL_MAILS_SUIVI_SANS_BIEN = `
WITH lignes AS (
  SELECT 'entretiens'::text AS suivi, e.lot_id, e.cle_idempotence, e.origine FROM gestion_location_mail_entretien e
  UNION ALL SELECT s.suivi, s.lot_id, s.cle_idempotence, s.origine FROM gestion_suivi_mail s
  UNION ALL SELECT 'vingt_pourcent', sv.lot_id, v.cle_idempotence, 'manuel' FROM gestion_location_mail_vingt v
    JOIN gestion_location_sortie_validee sv ON sv.id = v.sortie_validee_id
), fils AS (
  SELECT l.suivi, l.lot_id, en.fil_id, bool_or(l.origine = 'auto') AS auto
    FROM lignes l JOIN gestion_envoi en ON en.cle_idempotence = l.cle_idempotence
   WHERE en.fil_id IS NOT NULL AND l.lot_id IS NOT NULL
   GROUP BY l.suivi, l.lot_id, en.fil_id
)
SELECT DISTINCT ON (m.id, lo.wippimmo_id) m.id::text AS message_id, m.sens, f.suivi, f.auto, lo.id::text AS lot_id, lo.wippimmo_id AS cle,
       nullif(concat_ws(', ', lo.adresse, nullif(concat_ws(' ', lo.code_postal, lo.commune), '')), '') AS libelle, m.objet, m.recu_le::text AS le,
       (fl.cle LIKE 'test-enveloppe-%' OR coalesce(m.objet, '') ILIKE '%\\_TEST%') AS essai
  FROM fils f
  JOIN gestion_message m ON m.fil_id = f.fil_id
  JOIN gestion_fil fl ON fl.id = f.fil_id
  JOIN gestion_annuaire_lot lo ON lo.id = f.lot_id
 WHERE NOT EXISTS (SELECT 1 FROM gestion_rattachement r
                    WHERE r.message_id = m.id AND r.cible_sorte = 'lot' AND r.cible_cle = lo.wippimmo_id AND r.piece_id IS NULL
                      AND (r.statut <> 'propose' OR r.sorti_le IS NOT NULL))
 ORDER BY m.id, lo.wippimmo_id`;

/** Les mails de suivi sans le bien de leur ligne. LECTURE SEULE. */
export async function mailsDeSuiviSansBien(): Promise<MailSansBien[]> {
  const { rows } = await query<{ message_id: string; sens: string; suivi: string; auto: boolean; lot_id: string; cle: string; libelle: string | null; objet: string | null; le: string | null; essai: boolean }>(SQL_MAILS_SUIVI_SANS_BIEN);
  return rows.map((r) => ({ messageId: Number(r.message_id), sens: r.sens === 'recu' ? 'recu' : 'envoye', suivi: r.suivi,
    origine: r.sens === 'recu' ? 'recu_reponse' : r.auto ? 'automatique' : 'envoye_suivi', lotId: Number(r.lot_id), cle: r.cle,
    libelle: r.libelle ?? `Bien ${r.lot_id}`, objet: r.objet, le: r.le, essai: r.essai }));
}

/** Le décompte par suivi et par origine (réels / essais). PUR. */
export function decompte(l: readonly MailSansBien[]): { suivi: string; origine: string; reels: number; essais: number }[] {
  const m = new Map<string, { suivi: string; origine: string; reels: number; essais: number }>();
  for (const x of l) {
    const k = `${x.suivi}|${x.origine}`;
    const v = m.get(k) ?? { suivi: x.suivi, origine: x.origine, reels: 0, essais: 0 };
    if (x.essai) v.essais += 1; else v.reels += 1;
    m.set(k, v);
  }
  return [...m.values()].sort((a, b) => `${a.suivi}|${a.origine}`.localeCompare(`${b.suivi}|${b.origine}`));
}

export const MOTIF_RATTRAPAGE = 'mail de suivi : rattaché au bien de sa ligne (rattrapage du 03/12/2026)';
export const AUTEUR_RATTRAPAGE = { id: null, libelle: 'Rattrapage des mails de suivi (bien de la ligne)' } as const;

/**
 * La passe : simulation (rien n'est écrit) ou application par `rattacher` (la porte existante). `rattacherFn` : injectable pour les tests.
 */
export async function rattraperMailsDeSuivi(o: { appliquer: boolean; rattacherFn?: typeof import('../gestion/rattachementRepo').rattacher; lire?: () => Promise<MailSansBien[]> }):
  Promise<{ trouves: MailSansBien[]; poses: number; refus: { messageId: number; motif: string }[] }> {
  const trouves = await (o.lire ?? mailsDeSuiviSansBien)();
  if (!o.appliquer) return { trouves, poses: 0, refus: [] };
  const rattacher = o.rattacherFn ?? (await import('../gestion/rattachementRepo')).rattacher;
  let poses = 0; const refus: { messageId: number; motif: string }[] = [];
  for (const x of trouves) {
    const r = await rattacher({ messageId: x.messageId, cible: { sorte: 'lot', cle: x.cle, id: null }, auteur: { ...AUTEUR_RATTRAPAGE }, motif: MOTIF_RATTRAPAGE });
    if (r.ok) poses += 1; else refus.push({ messageId: x.messageId, motif: (r as { motif?: string }).motif ?? 'refusé' });
  }
  return { trouves, poses, refus };
}

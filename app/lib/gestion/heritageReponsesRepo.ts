import { query } from '../db/client';
import { sqlFilDeBoiteAnnexe } from './boitesAnnexesRepo';
import { envoiClassementDisponible, periodesDisponibles } from './schema';
import { MARQUEUR_DOCUMENT, REGLE_EXCLUSION_DOCUMENT } from './documentsAuto';
import type { Auteur } from './gestes';

/**
 * ══ 🔴🔴 (Arno, 30/11/2026, 12h16) UNE RÉPONSE ENVOYÉE HÉRITE DU SUIVI DE FOND DE SA CONVERSATION ═══════════════════════════════════════
 *
 * BUG EN PRODUCTION : fil 40615, mail reçu 63523 classé sur 5 biens « ce mail + futurs échanges » ; la réponse envoyée depuis
 * l'application à 12h07 est restée « À classer · aucun bien rattaché ». Règle d'Arno (01/10, 13/10, 16/10) : une conversation
 * rattachée alimente l'historique de tous ses biens dans les DEUX sens, reçus ET envoyés, sauf « Ce mail uniquement ».
 *
 * CAUSE, REPRODUITE EN RECETTE : l'héritage de la relève (`heriterLesNouveauxMails`) ne regarde que les messages SANS ADRESSES
 * (`messagesSansAdresses`, c'est ainsi qu'elle reconnaît un message neuf). Or un envoi parti de l'application reçoit ses adresses
 * AVANT (`appliquerPartiesEnAttente`, migration 338 : les destinataires, Cci compris) — à la capture immédiate comme à la relève. La
 * réponse n'était donc jamais vue comme neuve, et n'héritait qu'au hasard d'un mail suivant du même fil (la projection reprend tout
 * le fil). Une réponse partie de Gmail directement, elle, héritait.
 *
 * 🔴 LA CORRECTION NE CRÉE AUCUNE RÈGLE NI AUCUNE ÉCRITURE NEUVE : elle CHERCHE les réponses envoyées à qui il manque un bien de
 * leur suivi de fond, puis appelle `heriterLesNouveauxMails` sur leur fil — la passe de la relève, qui projette les fenêtres
 * (`projeterLeFil`) et pose les liens par `rattacher` (journalisé). D'où, sans une ligne de plus :
 *   · « ce mail uniquement » n'est pas une fenêtre : une réponse qu'elle seule « couvrirait » ne se trouve pas ici ;
 *   · « Sortir du suivi » est respecté : un bien sorti n'est pas « manquant », et la projection sans auteur ne repose jamais un
 *     bien sorti (`projeterLeFil`, garde « sortis ») ;
 *   · l'événement : déjà tenu par la capture (`suivreLeMailDeplace`, la réponse suit le mail déplacé auquel elle répond ;
 *     l'événement de toute la conversation la couvre d'office) — rien à écrire ici.
 *
 * 🔴 CE QUI N'EST PAS CHERCHÉ (la projection du fil reste ce qu'elle était) :
 *   · une réponse portant une exception « ce mail uniquement » (posée à l'envoi par le composeur) : c'est sa propre décision ;
 *   · un « Transférer » parti de l'application : décision d'Arno réservée (30/11/2026) — SAUF dans un fil ouvert depuis une boîte annexe (19h09, 01/12/2026) ;
 *   · un envoi dont le rattachement choisi dans le composeur n'est pas encore appliqué (dans ce fil) : il passe d'abord ;
 *   · nos documents automatiques (Document CRITERIMMO), que la projection ne rattache jamais.
 *
 * ⚠️ RIEN NE PEUT FAIRE ÉCHOUER UN ENVOI NI UNE RELÈVE : la passe attrape ses erreurs. Sans la migration 290 : rien, sans requête.
 */

/** La fenêtre de la passe ordinaire (capture immédiate, relève) : les réponses récentes. Le rattrapage en donne une plus large. */
export const FENETRE_PASSE = '3 days';
export const PLAFOND_PASSE = 200;
export const AUTEUR_HERITAGE: Auteur = { id: null, libelle: 'suivi de la conversation' };

export interface ReponseNonHeritee {
  messageId: number;
  filId: number;
  recuLe: string;
  objet: string;
  /** La fenêtre vivante qui couvre la réponse. */
  fenetreId: number;
  /** Les biens du suivi de fond qui manquent à la réponse (ni rattachés, ni sortis du suivi). */
  manquants: { cle: string; libelle: string }[];
  /** `null` : partie de Gmail directement (aucune ligne d'envoi) ; sinon la voie du composeur. */
  voie: string | null;
}

/**
 * LA REQUÊTE : $1 fenêtre (intervalle), $2 plafond, $3 règle « document », $4 marqueur « document » (minuscules), $5 `true` si la
 * migration 351 est là (intentions du composeur). La fenêtre qui couvre la réponse se lit comme la projection : la dernière fenêtre
 * vivante dont le mail de départ précède la réponse dans l'ordre (date, n°) ; à égalité, la plus récente.
 */
export function sqlReponsesNonHeritees(avecIntentions: boolean, filDeBoiteAnnexe: string = 'false'): string {
  return `
    WITH reponses AS (
      SELECT m.id, m.fil_id, m.recu_le, m.objet, m.gmail_message_id FROM gestion_message m
       WHERE m.sens = 'envoye' AND m.recu_le >= now() - $1::interval
         AND m.exclu_par_regle_id IS DISTINCT FROM $3::bigint
         AND position($4::text in lower(coalesce(m.objet, ''))) = 0
         AND NOT EXISTS (SELECT 1 FROM gestion_message_exception e WHERE e.message_id = m.id AND e.retiree_le IS NULL)
         ${avecIntentions ? `AND NOT EXISTS (SELECT 1 FROM gestion_envoi_classement ec JOIN gestion_envoi e ON e.id = ec.envoi_id
                          WHERE ec.applique_le IS NULL AND e.etat = 'envoye' AND e.fil_id = m.fil_id)` : ''}
    ), envois AS (
      SELECT r.*, (SELECT coalesce(b.voie, '') FROM gestion_envoi e LEFT JOIN gestion_brouillon b ON b.id = e.brouillon_id
                    WHERE e.etat = 'envoye' AND (e.parties_message_id = r.id OR (e.gmail_message_id IS NOT NULL AND e.gmail_message_id = r.gmail_message_id))
                    ORDER BY e.id DESC LIMIT 1) AS voie
        FROM reponses r
    )
    SELECT r.id::text AS message_id, r.fil_id::text AS fil_id, r.recu_le::text AS recu_le, coalesce(r.objet, '') AS objet,
           f.id::text AS fenetre_id, r.voie, x.manquants
      FROM envois r
     CROSS JOIN LATERAL (
       SELECT p.id, p.sorte FROM gestion_fil_periode p JOIN gestion_message d ON d.id = p.depuis_message_id
        WHERE p.fil_id = r.fil_id AND p.remplacee_le IS NULL AND d.fil_id = r.fil_id AND (d.recu_le, d.id) <= (r.recu_le, r.id)
        ORDER BY d.recu_le DESC, d.id DESC, p.id DESC LIMIT 1) f
     CROSS JOIN LATERAL (
       SELECT json_agg(json_build_object('cle', b.cible_cle, 'libelle', coalesce(b.cible_libelle, b.cible_cle)) ORDER BY b.cible_cle) AS manquants
         FROM gestion_fil_periode_bien b
        WHERE b.periode_id = f.id
          AND NOT EXISTS (SELECT 1 FROM gestion_rattachement x WHERE x.message_id = r.id AND x.cible_sorte = 'lot' AND x.piece_id IS NULL
                            AND x.cible_cle = b.cible_cle AND x.statut IN ('confirme', 'sorti'))) x
     -- 🔴🔴 (Arno, 01/12/2026, 19h09) un « Transférer » : réservé (30/11/2026) partout, SAUF dans un fil ouvert depuis une boîte annexe, où TOUT suit le bien
     WHERE f.sorte = 'biens' AND x.manquants IS NOT NULL AND (coalesce(r.voie, '') <> 'transferer' OR ${filDeBoiteAnnexe})
     ORDER BY r.recu_le, r.id
     LIMIT $2`;
}

/** LES RÉPONSES ENVOYÉES À QUI IL MANQUE UN BIEN DE LEUR SUIVI DE FOND. LECTURE SEULE. */
export async function reponsesNonHeritees(o: { fenetre: string; plafond: number }): Promise<ReponseNonHeritee[]> {
  if (!(await periodesDisponibles())) return [];
  const { rows } = await query<{
    message_id: string; fil_id: string; recu_le: string; objet: string; fenetre_id: string; voie: string | null;
    manquants: { cle: string; libelle: string }[] | null;
  }>(sqlReponsesNonHeritees(await envoiClassementDisponible(), await sqlFilDeBoiteAnnexe('r.fil_id')),
    [o.fenetre, o.plafond, REGLE_EXCLUSION_DOCUMENT, MARQUEUR_DOCUMENT.toLowerCase()]);
  return rows.map((r) => ({
    messageId: Number(r.message_id), filId: Number(r.fil_id), recuLe: r.recu_le, objet: r.objet, fenetreId: Number(r.fenetre_id),
    manquants: r.manquants ?? [], voie: r.voie === null ? null : r.voie || 'sans brouillon',
  }));
}

export interface DepsHeritage {
  reponses(o: { fenetre: string; plafond: number }): Promise<ReponseNonHeritee[]>;
  heriter(filId: number, auteur: Auteur): Promise<number>;
}
const depsReelles = async (): Promise<DepsHeritage> => ({
  reponses: reponsesNonHeritees,
  heriter: (await import('./periodeRepo')).heriterLesNouveauxMails,
});
/**
 * 🔴 (Arno, 01/12/2026, option b du compteur 128 / 136) L'ESSAI : la MÊME passe, la MÊME projection (`projeterLeFil`), avec les écritures d'essai
 * (`ecrituresDEssai`, en mémoire, lecture seule) — elle compte exactement les gestes que l'application compterait.
 */
export const depsEssai = async (): Promise<DepsHeritage> => {
  const { heriterLesNouveauxMails, ecrituresDEssai } = await import('./periodeRepo');
  return { reponses: reponsesNonHeritees, heriter: (filId, auteur) => heriterLesNouveauxMails(filId, auteur, { ecritures: ecrituresDEssai }) };
};

export interface IssueHeritage { reponses: number; fils: number; gestes: number; enEchec: number[] }

/**
 * LA PASSE : chaque fil où une réponse envoyée attend un bien de son suivi de fond est projeté UNE fois par la passe de la relève.
 * Appelée après la capture immédiate d'un envoi et à chaque relève ; le rattrapage l'appelle avec une fenêtre plus large.
 */
export async function heriterLesReponsesEnvoyees(o?: { fenetre?: string; plafond?: number; deps?: DepsHeritage }): Promise<IssueHeritage> {
  const issue: IssueHeritage = { reponses: 0, fils: 0, gestes: 0, enEchec: [] };
  try {
    const d = o?.deps ?? await depsReelles();
    const trouvees = await d.reponses({ fenetre: o?.fenetre ?? FENETRE_PASSE, plafond: o?.plafond ?? PLAFOND_PASSE });
    issue.reponses = trouvees.length;
    for (const fil of [...new Set(trouvees.map((r) => r.filId))]) {
      try {
        issue.gestes += await d.heriter(fil, AUTEUR_HERITAGE);
        issue.fils += 1;
      } catch (e) {
        issue.enEchec.push(fil);
        console.error('[gestion/heritageReponses] héritage impossible (fil=%d)', fil, e);
      }
    }
    if (issue.gestes > 0) {
      console.info('[gestion/heritageReponses] %d réponse(s) envoyée(s), %d fil(s) : %d geste(s) du suivi de fond',
        issue.reponses, issue.fils, issue.gestes);
    }
  } catch (e) {
    console.error('[gestion/heritageReponses] passe impossible', e);
  }
  return issue;
}

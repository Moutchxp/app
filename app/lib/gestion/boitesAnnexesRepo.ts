import { query } from '../db/client';
import { colonneExisteMemo } from '../location/sondeLocation';
import { SQL_MESSAGE_DE_L_ENVOI } from './envoiCiblesRepo';
import { BOITES_ANNEXES, SQL_FIL_DE_L_ENVOI, type ModuleAnnexe } from './boitesAnnexes';
import type { MailVingtEnvoye } from '../location/vingtPourcent';

/**
 * ══ 🔴🔴 LES BOÎTES MAIL ANNEXES — LA LECTURE COMMUNE (Arno, 01/12/2026, 19h09). LECTURE SEULE. ════════════════════════════════════════════════════════
 * La règle et le registre : `boitesAnnexes.ts`. UNE requête pour tous les modules : les mails RÉELLEMENT PARTIS de la boîte de chaque ligne (l'envoi de
 * même clé est « envoye », hors simulation de la recette « recette-… ») et LEUR FIL — celui du mail capturé, sinon celui auquel l'envoi répond. La ligne
 * montre ensuite tout le fil (`comptesDesFils`, `/fils/{id}/messages`).
 */
const tableLa = (m: ModuleAnnexe): Promise<boolean> => colonneExisteMemo(BOITES_ANNEXES[m].table, BOITES_ANNEXES[m].sonde);
const etendue = async (m: ModuleAnnexe): Promise<boolean> => {
  const s = (BOITES_ANNEXES[m] as { sondeEtendue?: string }).sondeEtendue;
  return s === undefined ? false : colonneExisteMemo(BOITES_ANNEXES[m].table, s);
};

/** Les mails partis de la boîte de chaque ligne du module (clé TEXTE de la ligne), dans l'ordre d'envoi. Sans la table : rien. */
export async function mailsDeLaBoite(module: ModuleAnnexe, ids: readonly number[]): Promise<Map<string, MailVingtEnvoye[]>> {
  const out = new Map<string, MailVingtEnvoye[]>();
  if (ids.length === 0 || !(await tableLa(module))) return out;
  const b = BOITES_ANNEXES[module];
  const d = (b as { depuis?: { sql: string; table: string; sonde: string } }).depuis;
  const source = d !== undefined && (await colonneExisteMemo(d.table, d.sonde)) ? `(${d.sql})` : b.table;
  const { rows } = await query<{ cle: string; modele: string | null; le: string; a: unknown; cc: unknown; cci: unknown; message: string | null; fil: string | null }>(
    // 🔴 (05/12/2026, audit de réactivité) le message et son fil lus par la CLÉ PRIMAIRE (sous-requêtes scalaires) : la jointure d'avant, sur une expression,
    // relisait toute la table des messages (≈ 100 ms → 8 ms) ; MÊMES lignes (`message_id` sort de `gestion_message`, dont rien n'est jamais supprimé)
    `SELECT x.cle, x.modele, x.le, x.a, x.cc, x.cci, (SELECT mm.id FROM gestion_message mm WHERE mm.id = x.message_id)::text AS message,
            ${SQL_FIL_DE_L_ENVOI.replace('m.fil_id', '(SELECT mm.fil_id FROM gestion_message mm WHERE mm.id = x.message_id)').replace('e.fil_id', 'x.fil_envoi')}::text AS fil
       FROM (SELECT ${b.cleLigne(await etendue(module))} AS cle, l.modele, to_char(e.parti_le AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD"T"HH24:MI') AS le,
                    e.dest_a AS a, e.dest_cc AS cc, e.dest_cci AS cci, ${SQL_MESSAGE_DE_L_ENVOI} AS message_id, e.fil_id AS fil_envoi, e.parti_le
               FROM ${source} l JOIN gestion_envoi e ON e.cle_idempotence = l.cle_idempotence
              WHERE ${b.filtre} AND e.etat = 'envoye' AND e.parti_le IS NOT NULL
                AND coalesce(e.gmail_message_id, '') NOT LIKE 'recette-%') x
      ORDER BY x.parti_le, x.cle`, [[...ids]]);
  const liste = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
  for (const r of rows) {
    const l = out.get(r.cle) ?? [];
    l.push({ le: r.le, a: liste(r.a), copies: liste(r.cc).length + liste(r.cci).length, modele: r.modele,
      lien: r.message !== null && r.fil !== null ? `/admin/gestion?fil=${r.fil}&message=${r.message}` : null,
      messageId: r.message !== null ? Number(r.message) : null, filId: r.fil !== null ? Number(r.fil) : null });
    out.set(r.cle, l);
  }
  return out;
}

/**
 * « Ce fil est-il ouvert depuis une boîte annexe ? » — le prédicat SQL sur une expression de fil (`filSql`), pour TOUS les modules du registre dont la
 * table existe (aucun : `false`). Sert à l'héritage des transferts (ils suivent le bien dans ces fils). LECTURE SEULE.
 */
export async function sqlFilDeBoiteAnnexe(filSql: string): Promise<string> {
  const parts: string[] = [];
  for (const m of Object.keys(BOITES_ANNEXES) as ModuleAnnexe[]) {
    if (!(await tableLa(m))) continue;
    parts.push(`EXISTS (SELECT 1 FROM ${BOITES_ANNEXES[m].table} l JOIN gestion_envoi e ON e.cle_idempotence = l.cle_idempotence
       LEFT JOIN gestion_message m ON m.id = (${SQL_MESSAGE_DE_L_ENVOI})
      WHERE e.etat = 'envoye' AND ${SQL_FIL_DE_L_ENVOI} = ${filSql})`);
  }
  return parts.length === 0 ? 'false' : `(${parts.join(' OR ')})`;
}

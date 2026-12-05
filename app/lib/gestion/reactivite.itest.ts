import { describe, expect, it } from 'vitest';
import { query } from '../db/client';
import { colonneExisteMemo } from '../location/sondeLocation';
import { mailsDeLaBoite } from './boitesAnnexesRepo';
import { BOITES_ANNEXES, type ModuleAnnexe } from './boitesAnnexes';
import { SQL_MESSAGE_DE_L_ENVOI } from './envoiCiblesRepo';

/**
 * ══ 🔴 (05/12/2026) AUDIT DE RÉACTIVITÉ — LES OPTIMISATIONS NE CHANGENT RIEN AU RÉSULTAT (base de recette, LECTURE SEULE) ═════════════════════════════
 * Lancer : `DATABASE_URL=postgresql://localhost:5432/svav_recette npx vitest run --config vitest.integration.config.ts app/lib/gestion/reactivite.itest.ts`.
 * Aucune écriture : seulement des lectures et des plans d'exécution.
 */
describe('réactivité — mêmes résultats, plans plus légers', () => {
  it('les mails des boîtes annexes : la lecture par clé primaire rend EXACTEMENT les lignes de la jointure d’avant (tous les modules, tous les biens)', async () => {
    let compares = 0;
    for (const module of Object.keys(BOITES_ANNEXES) as ModuleAnnexe[]) {
      const b = BOITES_ANNEXES[module];
      const { rows: existe } = await query<{ ok: boolean }>('SELECT to_regclass($1) IS NOT NULL AS ok', [b.table]);
      if (!existe[0]?.ok) continue;
      // la MÊME source et la MÊME clé que `mailsDeLaBoite` (forme étendue, table « depuis »)
      const s = (b as { sondeEtendue?: string }).sondeEtendue;
      const etendue = s === undefined ? false : await colonneExisteMemo(b.table, s);
      const d = (b as { depuis?: { sql: string; table: string; sonde: string } }).depuis;
      const source = d !== undefined && (await colonneExisteMemo(d.table, d.sonde)) ? `(${d.sql})` : b.table;
      // les identifiants de TOUTES les lignes du module (le filtre du module dit lesquels : la sortie validée, ou le bien)
      const col = /sortie_validee_id = ANY/.test(b.filtre) ? 'sortie_validee_id' : 'lot_id';
      const { rows: ids } = await query<{ id: string }>(`SELECT DISTINCT l.${col}::text AS id FROM ${source} l WHERE l.${col} IS NOT NULL`);
      const lots = ids.map((x) => Number(x.id));
      if (lots.length === 0) continue;
      // la forme d'AVANT : le message rejoint par une jointure ; le fil = celui du message reconnu, sinon celui de l'envoi
      const { rows: avant } = await query<{ cle: string; le: string; message: string | null; fil: string | null }>(`
        SELECT x.cle, x.le, m.id::text AS message, coalesce(m.fil_id, x.fil_envoi)::text AS fil
          FROM (SELECT ${b.cleLigne(etendue)} AS cle, to_char(e.parti_le AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD"T"HH24:MI') AS le,
                       ${SQL_MESSAGE_DE_L_ENVOI} AS message_id, e.fil_id AS fil_envoi, e.parti_le
                  FROM ${source} l JOIN gestion_envoi e ON e.cle_idempotence = l.cle_idempotence
                 WHERE ${b.filtre} AND e.etat = 'envoye' AND e.parti_le IS NOT NULL AND coalesce(e.gmail_message_id, '') NOT LIKE 'recette-%') x
          LEFT JOIN gestion_message m ON m.id = x.message_id
         ORDER BY x.parti_le, x.cle`, [lots]);
      const maintenant = await mailsDeLaBoite(module, lots);
      const lu = [...maintenant.entries()].flatMap(([cle, l]) => l.map((x) => `${cle}|${x.le}|${x.messageId ?? ''}|${x.filId ?? ''}`)).sort();
      expect(lu).toEqual(avant.map((r) => `${r.cle}|${r.le}|${r.message ?? ''}|${r.fil ?? ''}`).sort());
      compares += avant.length;
    }
    expect(compares).toBeGreaterThan(0); // la recette a des envois : l'équivalence porte sur de vraies lignes
  });

  it('la fraîcheur des sources : le compte et la date de `adresse_ban` se lisent dans l’index seul (scripts/recette-index-reactivite.sql), même résultat', async () => {
    const { rows: idx } = await query<{ ok: boolean }>(`SELECT to_regclass('public.adresse_ban_fraicheur') IS NOT NULL AS ok`);
    expect(idx[0]?.ok).toBe(true);
    const sql = `SELECT count(*)::int AS n, to_char(((max(date_modification)) AT TIME ZONE 'Europe/Paris'), 'YYYY-MM-DD') AS d FROM adresse_ban`;
    const plan = (await query<{ 'QUERY PLAN': string }>(`EXPLAIN ${sql}`)).rows.map((r) => r['QUERY PLAN']).join('\n');
    expect(plan).toMatch(/Index Only Scan using adresse_ban_fraicheur/);
    // le même calcul sans l'index (une condition qui l'écarte) : même nombre, même date
    const avecIndex = (await query<{ n: number; d: string | null }>(sql)).rows[0];
    const sansIndex = (await query<{ n: number; d: string | null }>(`${sql} WHERE fid IS NOT NULL OR fid IS NULL`)).rows[0];
    expect(avecIndex).toEqual(sansIndex);
  });
});

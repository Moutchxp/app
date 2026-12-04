-- 548_suivis_mode_semi_relances_supprime.sql — 🔴🔴 MODE « SEMI-AUTO — RELANCES AUTO » SUPPRIMÉ (décision d'Arno, 04/12/2026 : « il ne sert à rien »).
-- Trois modes seulement (Manuel ; Semi-auto — premier mail auto ; Automatique) : ② « Relances automatiques » activé avec ① « Envoi automatique du premier
-- mail » désactivé ne doit plus exister. LA CONVERSION : chaque suivi dans cette combinaison passe en « Manuel » — ② désactivé (gestion_suivi_reglage),
-- journalisé (gestion_suivi_reglage_journal, motif « mode Semi-auto — relances auto supprimé »). L'interrupteur Actif / Inactif du suivi et ① ne bougent pas.
--   ① = la dernière ligne de gestion_location_rappel_entretien_interrupteur (Entretiens, 529) ou de gestion_suivi_interrupteur sorte « rappel » (suivis
--   annuels, 537) ; aucune ligne : désactivé (la règle du code).
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE (rejouée : plus aucun suivi dans la combinaison, rien n'est écrit). Aucune donnée n'est effacée.
-- ⚠️ PRODUCTION : à appliquer APRÈS 541-547 (même procédure) ; la requête de contrôle en fin de fichier liste les suivis convertis.
WITH premier AS (
  SELECT 'entretiens'::text AS suivi,
         coalesce((SELECT i.actif FROM gestion_location_rappel_entretien_interrupteur i ORDER BY i.pose_le DESC, i.id DESC LIMIT 1), false) AS actif
  UNION ALL
  SELECT s, coalesce((SELECT i.actif FROM gestion_suivi_interrupteur i WHERE i.suivi = s AND i.sorte = 'rappel' ORDER BY i.pose_le DESC, i.id DESC LIMIT 1), false)
    FROM unnest(ARRAY['assurance_locataire', 'assurance_pno', 'taxe_fonciere']) AS s
), convertis AS (
  UPDATE gestion_suivi_reglage r
     SET relances_actives = false, modifie_le = now(), modifie_par = 'migration 548 (mode Semi-auto — relances auto supprimé)'
    FROM premier p
   WHERE p.suivi = r.suivi AND r.relances_actives AND NOT p.actif
  RETURNING r.suivi
)
INSERT INTO gestion_suivi_reglage_journal (suivi, champ, libelle, ancienne, nouvelle, pose_par)
SELECT suivi, 'relancesActives', 'Relances automatiques (mode Semi-auto — relances auto supprimé)', 'activées', 'désactivées', 'migration 548'
  FROM convertis;

-- ── CONTRÔLE (lecture) : les suivis convertis par cette migration
SELECT suivi AS "suivi converti en Manuel", pose_le AS "le" FROM gestion_suivi_reglage_journal WHERE pose_par = 'migration 548' ORDER BY suivi;

-- ── ANNULATION (à la main, psql -1) : remettre ② sur les suivis listés ci-dessus — ce qui recrée la combinaison interdite, que le code refuse désormais
--    (le moteur ne lance aucune relance sans ①). Le journal garde la trace (ajout seul).
--    UPDATE gestion_suivi_reglage SET relances_actives = true, modifie_le = now(), modifie_par = 'annulation 548' WHERE suivi IN (…);

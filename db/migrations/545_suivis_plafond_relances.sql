-- 545_suivis_plafond_relances.sql — 🔴🔴 LE PLAFOND ANTI-HARCÈLEMENT DES SUIVIS (Arno, 03/12/2026) : « Au maximum [6] mails par destinataire sur [60] jours,
-- automatiques et manuels confondus. Plafond atteint → aucun envoi automatique (journalisé : « relance non envoyée : plafond atteint »). Envoi manuel jamais
-- bloqué, mais la fenêtre d'écriture affiche un avertissement. Valeurs par défaut 6 / 60, réglables (entiers ≥ 1). »
--   · gestion_suivi_reglage.plafond_mails / plafond_jours : par suivi (carte « Relances automatiques » de Paramètres Location › Suivis), défaut 6 et 60.
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE. ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, il applique 6 mails / 60 jours.
ALTER TABLE gestion_suivi_reglage ADD COLUMN IF NOT EXISTS plafond_mails integer NOT NULL DEFAULT 6;
ALTER TABLE gestion_suivi_reglage ADD COLUMN IF NOT EXISTS plafond_jours integer NOT NULL DEFAULT 60;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gestion_suivi_reglage_plafond_chk') THEN
    ALTER TABLE gestion_suivi_reglage ADD CONSTRAINT gestion_suivi_reglage_plafond_chk CHECK (plafond_mails BETWEEN 1 AND 50 AND plafond_jours BETWEEN 1 AND 365);
  END IF;
END $$;
-- le journal des envois : « relance non envoyée : plafond atteint » (une relance RETENUE, pas un arrêt définitif)
ALTER TABLE gestion_suivi_envoi DROP CONSTRAINT IF EXISTS gestion_suivi_envoi_raison_chk;
ALTER TABLE gestion_suivi_envoi ADD CONSTRAINT gestion_suivi_envoi_raison_chk
  CHECK (raison IS NULL OR raison = ANY (ARRAY['justificatif', 'relances_epuisees', 'adresse_manquante', 'plafond']));
COMMENT ON COLUMN gestion_suivi_reglage.plafond_mails IS 'Plafond anti-harcèlement : au maximum N mails par destinataire (automatiques et manuels) — migration 545.';
COMMENT ON COLUMN gestion_suivi_reglage.plafond_jours IS 'Plafond anti-harcèlement : sur ces N derniers jours — migration 545.';
-- ── ANNULATION (à la main, psql -1) : ALTER TABLE gestion_suivi_reglage DROP CONSTRAINT IF EXISTS gestion_suivi_reglage_plafond_chk,
--    DROP COLUMN IF EXISTS plafond_mails, DROP COLUMN IF EXISTS plafond_jours;  (le code reprend alors 6 / 60)
--    et (si aucune ligne « plafond » au journal) : la contrainte gestion_suivi_envoi_raison_chk sans 'plafond'.

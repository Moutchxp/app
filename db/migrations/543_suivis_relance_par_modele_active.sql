-- 543_suivis_relance_par_modele_active.sql — 🔴🔴 LA RELANCE D'UN MODÈLE AJOUTÉ — demande d'Arno du 03/12/2026 : « tout modèle ajouté (ou dupliqué) doit avoir
-- automatiquement sa propre ligne dans la carte 2 « Relances automatiques » de son suivi, comme les modèles d'origine : délai de relance en jours depuis le mail
-- précédent, nombre maximum de relances (3 par défaut), modèle de relance (lui-même par défaut). Sa relance est désactivée par défaut. Quand le modèle est
-- supprimé, sa ligne de relance disparaît aussi, mais son historique reste lisible. »
--
--   · gestion_suivi_reglage_relance.actif : la relance de CE modèle. Les lignes existantes (les modèles d'origine) : true — exactement leur comportement d'avant
--     (seul l'interrupteur « Relances automatiques » du suivi décide) ; la ligne d'un modèle ajouté naît à false.
-- La ligne d'un modèle supprimé n'est jamais effacée (déclencheur de la 541) : le code ne la montre plus, le journal des réglages la nomme toujours.
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE. ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, un modèle ajouté n'a pas de ligne de relance.
ALTER TABLE gestion_suivi_reglage_relance ADD COLUMN IF NOT EXISTS actif boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN gestion_suivi_reglage_relance.actif IS 'La relance de ce modèle (les modèles d''origine : true ; un modèle ajouté : false à sa création) — migration 543.';

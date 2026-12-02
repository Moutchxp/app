-- 540_suivis_interrupteur_module.sql — 🔴🔴 L'INTERRUPTEUR PAR MODULE DES SUIVIS (« 20 % à restituer », « Entretiens », « Assurance locataire », « Assurance PNO »,
-- « Taxe foncière ») — demande d'Arno du 02/12/2026, 10h34 : « pouvoir désactiver module par module le service : une fois la page ouverte, un bouton coulissant
-- en haut à droite avec 2 positions, inactif en rouge et actif en vert […] inactif : on remplace les pastilles par une pastille grise avec une croix ».
--
-- UNE ligne par bascule (l'auteur pris de la session, la date) : la dernière fait foi, et la table EST le journal. AUCUNE ligne = ACTIF (décision d'Arno :
-- « ACTIF par défaut pour tous : aucun changement aujourd'hui ») — cette migration n'en pose aucune. Inactif : AUCUN envoi automatique ni alerte interne du
-- module (contrôlé par le serveur à chaque envoi, quel que soit l'interrupteur des Paramètres, qui n'est jamais modifié) ; rien n'est supprimé ni masqué.
-- EN AJOUT SEUL (déclencheurs contre UPDATE, DELETE et TRUNCATE : `gestion_ajout_seul_refuser`). AUCUNE ligne existante n'est touchée.
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE. ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, chaque module est actif (comme aujourd'hui) et le bouton
-- coulissant dit « Mise à jour de la base à appliquer (migration 540) ».

CREATE TABLE IF NOT EXISTS gestion_suivi_module (
  id bigserial PRIMARY KEY,
  module text NOT NULL CONSTRAINT gestion_suivi_module_module_chk CHECK (module IN ('vingt_pourcent', 'entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  actif boolean NOT NULL,
  pose_le timestamptz NOT NULL DEFAULT now(),
  pose_par_id bigint NULL,
  pose_par text NOT NULL CHECK (btrim(pose_par) <> '')
);
CREATE INDEX IF NOT EXISTS gestion_suivi_module_der ON gestion_suivi_module (module, pose_le DESC, id DESC);

DROP TRIGGER IF EXISTS gestion_suivi_module_ajout_seul ON gestion_suivi_module;
CREATE TRIGGER gestion_suivi_module_ajout_seul BEFORE UPDATE OR DELETE ON gestion_suivi_module FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_suivi_module_no_truncate ON gestion_suivi_module;
CREATE TRIGGER gestion_suivi_module_no_truncate BEFORE TRUNCATE ON gestion_suivi_module FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

COMMENT ON TABLE gestion_suivi_module IS 'Interrupteur par module des suivis (actif / inactif), une ligne par bascule, la dernière fait foi ; aucune ligne = actif ; ajout seul — migration 540.';

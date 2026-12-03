-- 542_suivis_modeles_mail.sql — 🔴🔴 LES MODÈLES DE MAIL, SUIVI PAR SUIVI — demande d'Arno du 03/12/2026 : « une carte « Modèles de mail du suivi » […] Lire,
-- Modifier, Dupliquer, Supprimer ; + Ajouter un modèle […] Traçabilité : chaque création, modification ou suppression enregistre qui, quand, et l'ancienne
-- version […] Les modèles existants sont repris tels quels, sans aucune modification de leur texte. » ; choix 1a (la catégorie se choisit à la création) et 2a
-- (un modèle d'origine non modifié garde exactement son comportement ; modifié, il devient un texte à champs de fusion).
--
--   · gestion_suivi_modele : un modèle d'ORIGINE qu'on a modifié ou supprimé (une ligne, posée au premier geste), ou un modèle AJOUTÉ (clé « perso_<id> »,
--     « p_perso_<id> » pour un propriétaire). Cette migration n'en pose AUCUNE : tous les modèles restent ceux du code, mot pour mot. La suppression est
--     LOGIQUE (supprime_le) : jamais de DELETE (déclencheur), l'historique des mails et le journal des passages les nomment toujours ;
--   · gestion_suivi_modele_version : chaque création, modification, suppression, retour au texte d'origine — qui, quand, l'ANCIENNE et la nouvelle version
--     (nom, catégorie, objet, corps) — EN AJOUT SEUL ;
--   · les contrôles des tables de mails (528-534, 537) acceptent en plus les clés des modèles ajoutés — les valeurs déjà admises restent admises.
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE. ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, les modèles sont ceux du code et la carte dit
-- « migration 542 à appliquer ».

CREATE TABLE IF NOT EXISTS gestion_suivi_modele (
  id bigserial PRIMARY KEY,
  suivi text NOT NULL CONSTRAINT gestion_suivi_modele_suivi_chk CHECK (suivi IN ('entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  cle text NULL CONSTRAINT gestion_suivi_modele_cle_chk CHECK (cle IS NULL OR cle ~ '^[a-z][a-z_0-9]{0,40}$'),
  origine text NOT NULL CONSTRAINT gestion_suivi_modele_origine_chk CHECK (origine IN ('systeme', 'perso')),
  pour text NOT NULL DEFAULT 'locataire' CONSTRAINT gestion_suivi_modele_pour_chk CHECK (pour IN ('locataire', 'proprietaire')),
  nom text NOT NULL CHECK (btrim(nom) <> '' AND length(nom) <= 160),
  reserve text NOT NULL CONSTRAINT gestion_suivi_modele_reserve_chk CHECK (reserve IN ('demande', 'rappel', 'urgence', 'appel')),
  objet text NULL CHECK (objet IS NULL OR length(objet) <= 400),
  corps text NULL CHECK (corps IS NULL OR length(corps) <= 20000),
  supprime_le timestamptz NULL,
  supprime_par text NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  cree_par text NOT NULL CHECK (btrim(cree_par) <> ''),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  modifie_par text NOT NULL CHECK (btrim(modifie_par) <> ''),
  CONSTRAINT gestion_suivi_modele_texte_chk CHECK ((objet IS NULL) = (corps IS NULL)),
  -- un modèle AJOUTÉ a toujours son texte (un modèle d'origine : NULL = le texte du code)
  CONSTRAINT gestion_suivi_modele_perso_chk CHECK (origine = 'systeme' OR objet IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS gestion_suivi_modele_cle ON gestion_suivi_modele (suivi, cle) WHERE cle IS NOT NULL;

CREATE TABLE IF NOT EXISTS gestion_suivi_modele_version (
  id bigserial PRIMARY KEY,
  modele_id bigint NOT NULL REFERENCES gestion_suivi_modele(id),
  suivi text NOT NULL,
  cle text NOT NULL,
  action text NOT NULL CONSTRAINT gestion_suivi_modele_version_action_chk CHECK (action IN ('creation', 'modification', 'suppression', 'retour_origine', 'duplication')),
  ancien_nom text NULL, ancienne_reserve text NULL, ancien_objet text NULL, ancien_corps text NULL,
  nouveau_nom text NULL, nouvelle_reserve text NULL, nouvel_objet text NULL, nouveau_corps text NULL,
  commentaire text NULL,
  pose_le timestamptz NOT NULL DEFAULT now(),
  pose_par_id bigint NULL,
  pose_par text NOT NULL CHECK (btrim(pose_par) <> '')
);
CREATE INDEX IF NOT EXISTS gestion_suivi_modele_version_der ON gestion_suivi_modele_version (modele_id, pose_le DESC, id DESC);

DROP TRIGGER IF EXISTS gestion_suivi_modele_version_ajout_seul ON gestion_suivi_modele_version;
CREATE TRIGGER gestion_suivi_modele_version_ajout_seul BEFORE UPDATE OR DELETE ON gestion_suivi_modele_version FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_suivi_modele_version_no_truncate ON gestion_suivi_modele_version;
CREATE TRIGGER gestion_suivi_modele_version_no_truncate BEFORE TRUNCATE ON gestion_suivi_modele_version FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();
-- la suppression d'un modèle est LOGIQUE : jamais de DELETE
DROP TRIGGER IF EXISTS gestion_suivi_modele_no_delete ON gestion_suivi_modele;
CREATE TRIGGER gestion_suivi_modele_no_delete BEFORE DELETE ON gestion_suivi_modele FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_suivi_modele_no_truncate ON gestion_suivi_modele;
CREATE TRIGGER gestion_suivi_modele_no_truncate BEFORE TRUNCATE ON gestion_suivi_modele FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

-- ── LES TABLES DE MAILS ACCEPTENT LES MODÈLES AJOUTÉS (les valeurs déjà admises restent admises, mot pour mot) ───────────────────────────────────────────
ALTER TABLE gestion_location_mail_entretien DROP CONSTRAINT IF EXISTS gestion_location_mail_entretien_modele_chk;
ALTER TABLE gestion_location_mail_entretien ADD CONSTRAINT gestion_location_mail_entretien_modele_chk
  CHECK (modele IS NULL OR modele IN ('rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n', 'appel_echange', 'appel_message',
                                      'p_rappel', 'p_relance', 'p_depasse', 'p_depasse_2', 'p_depasse_n', 'p_appel_echange', 'p_appel_message',
                                      'p_demande')
         OR modele ~ '^(p_)?perso_[1-9][0-9]{0,9}$');
ALTER TABLE gestion_suivi_mail DROP CONSTRAINT IF EXISTS gestion_suivi_mail_modele_chk;
ALTER TABLE gestion_suivi_mail ADD CONSTRAINT gestion_suivi_mail_modele_chk
  CHECK (modele IS NULL OR modele ~ '^(p_)?(demande|rappel|relance|depasse|depasse_2|depasse_n|appel_echange|appel_message)$' OR modele ~ '^(p_)?perso_[1-9][0-9]{0,9}$');

COMMENT ON TABLE gestion_suivi_modele IS 'Modèles de mail des suivis : un modèle d''origine modifié ou supprimé, ou un modèle ajouté ; suppression logique — migration 542.';
COMMENT ON TABLE gestion_suivi_modele_version IS 'Versions des modèles de mail des suivis (qui, quand, ancienne → nouvelle) ; ajout seul — migration 542.';

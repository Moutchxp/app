-- 528_location_mail_entretien.sql — 🔴🔴 SUIVI DES ENTRETIENS : LA BOÎTE MAIL ANNEXE DE CHAQUE LIGNE (bien × locataire)
-- (demande d'Arno du 01/12/2026, 11h34 : « ce mail vient bien sûr dans l'historique du bien, mais aussi nourrit la boîte mail annexe rattachée au locataire dans l'outil de suivi des entretiens (exactement
-- comme pour le suivi des 20 %) […] Tous les nouveaux mails envoyés depuis cette boîte mail annexe d'entretien rattachée au locataire ouvrent une nouvelle
-- conversation »).
--
-- CE QUE FAIT LA MIGRATION : une table neuve, gestion_location_mail_entretien — le lien entre un envoi (sa clé d'idempotence, celle de gestion_envoi) et la
-- ligne du suivi qui l'a fait partir (le bien et le locataire), le modèle choisi (rappel, relance, entretien dépassé ; NULL : message libre) et son origine
-- (« manuel » : la boîte de la ligne ; « automatique » : le rappel J-45). Le modèle de la 515 (« 20 % à restituer »).
-- 🔴 RIEN N'EST SUPPRIMÉ NI MODIFIÉ : ajout seul (déclencheurs contre UPDATE, DELETE et TRUNCATE).
-- Pas de BEGIN/COMMIT : l'appel l'enveloppe dans UNE transaction (psql -1). IDEMPOTENTE : rejouable sans casse. Aucune garde « recette seulement ».
-- ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans la table, l'envoi part comme avant (le bien de la ligne, la suite rattachée) et la ligne ne compte pas
-- ses mails.

CREATE TABLE IF NOT EXISTS gestion_location_mail_entretien (
  id bigserial PRIMARY KEY,
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  locataire_id bigint NOT NULL REFERENCES gestion_annuaire_locataire(id),
  cle_idempotence text NOT NULL,
  modele text NULL CONSTRAINT gestion_location_mail_entretien_modele_chk CHECK (modele IS NULL OR modele IN ('rappel', 'relance', 'depasse')),
  origine text NOT NULL DEFAULT 'manuel' CONSTRAINT gestion_location_mail_entretien_origine_chk CHECK (origine IN ('manuel', 'automatique')),
  demande_le timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS gestion_location_mail_entretien_cle ON gestion_location_mail_entretien (cle_idempotence);
CREATE INDEX IF NOT EXISTS gestion_location_mail_entretien_ligne ON gestion_location_mail_entretien (lot_id, locataire_id, demande_le);

CREATE OR REPLACE FUNCTION gestion_location_mail_entretien_ajout_seul() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% : table en ajout seul (migration 528) — rien ne se modifie ni ne s''efface', TG_TABLE_NAME;
END $$;
DROP TRIGGER IF EXISTS gestion_location_mail_entretien_ajout_seul ON gestion_location_mail_entretien;
CREATE TRIGGER gestion_location_mail_entretien_ajout_seul BEFORE UPDATE OR DELETE ON gestion_location_mail_entretien
  FOR EACH ROW EXECUTE FUNCTION gestion_location_mail_entretien_ajout_seul();
DROP TRIGGER IF EXISTS gestion_location_mail_entretien_no_truncate ON gestion_location_mail_entretien;
CREATE TRIGGER gestion_location_mail_entretien_no_truncate BEFORE TRUNCATE ON gestion_location_mail_entretien
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_location_mail_entretien_ajout_seul();

COMMENT ON TABLE gestion_location_mail_entretien IS
  'Mails partis de la boîte annexe d''une ligne du suivi des entretiens (bien × locataire) : clé d''idempotence de l''envoi, modèle, origine ; ajout seul — migration 528.';

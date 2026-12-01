-- 531_location_appel_entretien.sql — 🔴🔴 SUIVI DES ENTRETIENS, LOT F2 : « NOTER UN APPEL » ET LES RELANCES PAR RANG
-- (demande d'Arno du 01/12/2026, 14h07 : « prévenir notre service gestion de contacter directement les locataires afin de les relancer par mail mais aussi
-- téléphoniquement […] Il faut faire la même chose 15 jours plus tard si cette relance est toujours infructueuse, avec un nouveau message de rappel
-- pré-rempli à destination des locataires »).
--
-- CE QUE FAIT LA MIGRATION :
--   · une table neuve, gestion_location_appel_entretien — un appel noté sur une ligne du suivi (bien × locataire) : quand, le résultat (Joint, Messagerie,
--     Injoignable, Promet d'envoyer la facture), le commentaire, l'auteur de la session. AJOUT SEUL (déclencheurs contre UPDATE, DELETE et TRUNCATE) ;
--   · la contrainte des modèles de gestion_location_mail_entretien (528) accepte les deux nouveaux modèles par rang (« 2e relance — entretien dépassé »,
--     « Relance n°… — entretien toujours non justifié ») : la contrainte est remplacée par une plus large ; AUCUNE ligne n'est touchée.
-- Pas de BEGIN/COMMIT : l'appel l'enveloppe dans UNE transaction (psql -1). IDEMPOTENTE : rejouable sans casse. Aucune garde « recette seulement ».
-- ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, « Noter un appel » le dit et n'écrit rien ; un mail des nouveaux modèles est noté sans modèle.

CREATE TABLE IF NOT EXISTS gestion_location_appel_entretien (
  id bigserial PRIMARY KEY,
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  locataire_id bigint NOT NULL REFERENCES gestion_annuaire_locataire(id),
  appele_le timestamptz NOT NULL,
  resultat text NOT NULL CONSTRAINT gestion_location_appel_entretien_resultat_chk CHECK (resultat IN ('joint', 'messagerie', 'injoignable', 'promet_facture')),
  commentaire text NULL CHECK (commentaire IS NULL OR length(commentaire) <= 2000),
  saisi_le timestamptz NOT NULL DEFAULT now(),
  saisi_par bigint NULL,
  saisi_par_libelle text NOT NULL CHECK (btrim(saisi_par_libelle) <> '')
);
CREATE INDEX IF NOT EXISTS gestion_location_appel_entretien_ligne ON gestion_location_appel_entretien (lot_id, locataire_id, appele_le DESC);

DROP TRIGGER IF EXISTS gestion_location_appel_entretien_ajout_seul ON gestion_location_appel_entretien;
CREATE TRIGGER gestion_location_appel_entretien_ajout_seul BEFORE UPDATE OR DELETE ON gestion_location_appel_entretien
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_location_appel_entretien_no_truncate ON gestion_location_appel_entretien;
CREATE TRIGGER gestion_location_appel_entretien_no_truncate BEFORE TRUNCATE ON gestion_location_appel_entretien
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

ALTER TABLE gestion_location_mail_entretien DROP CONSTRAINT IF EXISTS gestion_location_mail_entretien_modele_chk;
ALTER TABLE gestion_location_mail_entretien ADD CONSTRAINT gestion_location_mail_entretien_modele_chk
  CHECK (modele IS NULL OR modele IN ('rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n'));

COMMENT ON TABLE gestion_location_appel_entretien IS
  'Appels notés sur une ligne du suivi des entretiens (bien × locataire) : quand, résultat, commentaire, auteur ; ajout seul — migration 531.';

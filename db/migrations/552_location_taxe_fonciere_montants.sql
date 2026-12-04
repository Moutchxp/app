-- 552_location_taxe_fonciere_montants.sql — 🔴🔴 LA TAXE FONCIÈRE DU BIEN : MONTANT ET HISTORIQUE ANNUEL ; L'ANNÉE DE L'AVIS PROPOSÉE (décision d'Arno, 04/12/2026).
-- 1. L'HISTORIQUE : une ligne par année et par bien (année de l'avis, montant en euros, date de saisie, auteur), alimentée par la fiche du bien (montant de la
--    dernière taxe connue, « + Ajouter une année », correction d'une ligne) et par « Justificatif reçu » du suivi Taxe foncière — les deux écrivent ICI.
--    Une même année n'existe qu'une fois par bien parmi les lignes VIVANTES (index unique partiel). Une ligne corrigée vers une année qui existait déjà
--    n'est jamais effacée : elle est marquée « remplacée » (`remplacee_le`, `remplacee_par`) et n'est plus montrée. Chaque saisie et chaque correction
--    sont journalisées (gestion_journal, entité annuaire_lot, action location_taxe_fonciere_montant).
-- 2. LES TROIS DATES RÉGLABLES du suivi Taxe foncière (Paramètres › Suivis), « MM-JJ » : la bascule de l'année de l'avis (20/09), le début (01/09) et la fin
--    (31/10) de la période de transition. NULL = la valeur par défaut du code (les mêmes).
-- ADDITIVE : aucun DROP, aucun DELETE ; aucune colonne retirée, aucune ligne effacée. Les colonnes tf_date_anniversaire et tf_periodicite_mois (538) restent en base, simplement plus
-- lues par le suivi ni modifiables depuis la fiche du bien (0 bien concerné en production, vérifié par Arno le 04/12/2026).
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE.
CREATE TABLE IF NOT EXISTS gestion_location_taxe_fonciere (
  id bigserial PRIMARY KEY,
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  annee integer NOT NULL CHECK (annee BETWEEN 1990 AND 2200),
  montant numeric(12, 2) NOT NULL CHECK (montant >= 0),
  saisi_le timestamptz NOT NULL DEFAULT now(),
  saisi_par_id bigint,
  saisi_par_libelle text NOT NULL CHECK (btrim(saisi_par_libelle) <> ''),
  origine text NOT NULL CHECK (origine IN ('fiche', 'suivi')),
  modifie_le timestamptz,
  modifie_par_libelle text,
  remplacee_le timestamptz,
  remplacee_par bigint REFERENCES gestion_location_taxe_fonciere(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS gestion_location_taxe_fonciere_annee_unique
  ON gestion_location_taxe_fonciere (lot_id, annee) WHERE remplacee_le IS NULL;
COMMENT ON TABLE gestion_location_taxe_fonciere IS 'Taxe foncière du bien : une ligne vivante par année (montant de l''avis) — fiche du bien et « Justificatif reçu » — migration 552.';

-- Jamais effacée : une ligne se corrige ou se marque « remplacée ».
CREATE OR REPLACE FUNCTION gestion_location_taxe_fonciere_sans_effacement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'gestion_location_taxe_fonciere : une ligne ne s''efface jamais (elle se corrige ou se marque remplacée)';
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'gestion_location_taxe_fonciere_no_delete') THEN
    CREATE TRIGGER gestion_location_taxe_fonciere_no_delete BEFORE DELETE ON gestion_location_taxe_fonciere
      FOR EACH ROW EXECUTE FUNCTION gestion_location_taxe_fonciere_sans_effacement();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'gestion_location_taxe_fonciere_no_truncate') THEN
    CREATE TRIGGER gestion_location_taxe_fonciere_no_truncate BEFORE TRUNCATE ON gestion_location_taxe_fonciere
      FOR EACH STATEMENT EXECUTE FUNCTION gestion_location_taxe_fonciere_sans_effacement();
  END IF;
END $$;

ALTER TABLE gestion_suivi_reglage ADD COLUMN IF NOT EXISTS tf_bascule_mois_jour text;
ALTER TABLE gestion_suivi_reglage ADD COLUMN IF NOT EXISTS tf_transition_debut text;
ALTER TABLE gestion_suivi_reglage ADD COLUMN IF NOT EXISTS tf_transition_fin text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gestion_suivi_reglage_tf_dates_chk') THEN
    ALTER TABLE gestion_suivi_reglage ADD CONSTRAINT gestion_suivi_reglage_tf_dates_chk CHECK (
      (tf_bascule_mois_jour IS NULL OR tf_bascule_mois_jour ~ '^\d{2}-\d{2}$')
      AND (tf_transition_debut IS NULL OR tf_transition_debut ~ '^\d{2}-\d{2}$')
      AND (tf_transition_fin IS NULL OR tf_transition_fin ~ '^\d{2}-\d{2}$'));
  END IF;
END $$;
-- les valeurs initiales (la ligne de la taxe foncière, si elle existe déjà ; sinon le code applique les mêmes par défaut)
UPDATE gestion_suivi_reglage SET tf_bascule_mois_jour = '09-20', tf_transition_debut = '09-01', tf_transition_fin = '10-31'
 WHERE suivi = 'taxe_fonciere' AND tf_bascule_mois_jour IS NULL AND tf_transition_debut IS NULL AND tf_transition_fin IS NULL;

-- 527_location_entretien_realisation.sql — 🔴🔴 SUIVI DES ENTRETIENS : LES RÉALISATIONS (« Facture reçue »)
-- (demande d'Arno du 01/12/2026, 11h34 : « un bouton dans le suivi qui valide la réception de la facture et sa date de réalisation, qui devient la nouvelle
-- date anniversaire pour le prochain suivi »).
--
-- CE QUE FAIT LA MIGRATION : une table neuve, gestion_lot_entretien_realisation — une ligne par entretien réalisé : l'échéance réalisée (la ligne
-- gestion_lot_entretien d'avant, sa date anniversaire), la date de réalisation, la périodicité, la NOUVELLE date anniversaire (réalisation + périodicité)
-- et la ligne gestion_lot_entretien qui la porte, la facture (une pièce jointe d'un mail, gestion_piece, OU un fichier téléversé sur le stockage de
-- l'application — jamais le Drive, jamais « Documents clients scannés »), qui l'a saisie et quand.
-- 🔴 RIEN N'EST SUPPRIMÉ NI MODIFIÉ : la table est en ajout seul (un déclencheur refuse UPDATE et DELETE) ; l'ancienne échéance n'est jamais effacée (elle
-- reçoit retire_le, comme une date anniversaire changée — migration 379).
-- Pas de BEGIN/COMMIT : l'appel l'enveloppe dans UNE transaction (psql -1). IDEMPOTENTE : rejouable sans casse (IF NOT EXISTS, déclencheur remplacé).
-- Aucune garde « recette seulement ». Elle suppose la 526 (périodicité) : le code ne s'en sert qu'avec les deux.
-- ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans la table, le suivi se lit (aucune échéance « À jour ») et « Facture reçue » refuse en le disant.

CREATE TABLE IF NOT EXISTS gestion_lot_entretien_realisation (
  id bigserial PRIMARY KEY,
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  entretien_id bigint NOT NULL REFERENCES gestion_lot_entretien(id),
  nouvel_entretien_id bigint NOT NULL REFERENCES gestion_lot_entretien(id),
  sorte text NOT NULL CONSTRAINT gestion_lot_entretien_realisation_sorte_chk CHECK (sorte IN ('chaudiere', 'ramonage', 'autre')),
  nom text,
  date_anniversaire date,
  date_realisation date NOT NULL,
  periodicite_mois integer NOT NULL CONSTRAINT gestion_lot_entretien_realisation_periodicite_chk CHECK (periodicite_mois BETWEEN 1 AND 120),
  nouvelle_date date NOT NULL,
  facture_piece_id bigint REFERENCES gestion_piece(id),
  facture_cle_stockage text,
  facture_nom text NOT NULL CONSTRAINT gestion_lot_entretien_realisation_nom_chk CHECK (btrim(facture_nom) <> ''),
  facture_type text,
  facture_taille bigint,
  saisi_le timestamptz NOT NULL DEFAULT now(),
  saisi_par bigint,
  saisi_par_libelle text NOT NULL,
  CONSTRAINT gestion_lot_entretien_realisation_facture_chk CHECK (facture_piece_id IS NOT NULL OR facture_cle_stockage IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS gestion_lot_entretien_realisation_par_lot ON gestion_lot_entretien_realisation (lot_id, saisi_le DESC);
CREATE UNIQUE INDEX IF NOT EXISTS gestion_lot_entretien_realisation_une_fois ON gestion_lot_entretien_realisation (entretien_id);
CREATE INDEX IF NOT EXISTS gestion_lot_entretien_realisation_nouvel ON gestion_lot_entretien_realisation (nouvel_entretien_id);

CREATE OR REPLACE FUNCTION gestion_lot_entretien_realisation_ajout_seul() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'gestion_lot_entretien_realisation est en ajout seul : % refusé (rien n''est supprimé ni modifié)', TG_OP USING ERRCODE = 'check_violation';
END;
$$;
DROP TRIGGER IF EXISTS gestion_lot_entretien_realisation_ajout_seul_trg ON gestion_lot_entretien_realisation;
CREATE TRIGGER gestion_lot_entretien_realisation_ajout_seul_trg BEFORE UPDATE OR DELETE ON gestion_lot_entretien_realisation
  FOR EACH ROW EXECUTE FUNCTION gestion_lot_entretien_realisation_ajout_seul();

COMMENT ON TABLE gestion_lot_entretien_realisation IS 'Entretiens réalisés (« Facture reçue ») : échéance réalisée, date de réalisation, nouvelle date anniversaire, facture ; ajout seul — migration 527.';

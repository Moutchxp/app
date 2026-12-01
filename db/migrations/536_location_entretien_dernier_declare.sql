-- 536_location_entretien_dernier_declare.sql — 🔴🔴 SUIVI DES ENTRETIENS : LA DATE DU DERNIER ENTRETIEN DÉCLARÉE (SANS JUSTIFICATIF), CONSERVÉE SUR LE BIEN
-- (demande d'Arno du 01/12/2026, 19h09 : « par défaut la date du dernier entretien devient la nouvelle date anniversaire du prochain entretien, donc par
-- défaut on coche les deux cases ; on peut dissocier si on le souhaite, et dans ce cas on a 2 dates à enregistrer »).
--
-- POURQUOI UNE TABLE : la réalisation (527) exige une facture (contrôle) et c'est elle qui fait passer une ligne en « À jour » ; une date DÉCLARÉE n'a pas de
-- justificatif et NE DOIT PAS faire passer la ligne en « À jour ». Elle est donc à part : affichée dans « Entretiens réalisés » comme « déclaré le … (sans
-- justificatif) », jamais lue par la règle « À jour ».
-- CE QUE FAIT LA MIGRATION : une table neuve, en AJOUT SEUL (déclencheurs contre UPDATE, DELETE et TRUNCATE). AUCUNE ligne existante n'est touchée.
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE. ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, la date anniversaire s'enregistre et le journal du
-- bien garde la date du dernier entretien, mais elle n'apparaît pas dans « Entretiens réalisés ».

CREATE TABLE IF NOT EXISTS gestion_lot_entretien_declaration (
  id bigserial PRIMARY KEY,
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  entretien_id bigint NOT NULL REFERENCES gestion_lot_entretien(id),
  sorte text NOT NULL CONSTRAINT gestion_lot_entretien_declaration_sorte_chk CHECK (sorte IN ('chaudiere', 'ramonage', 'autre')),
  nom text,
  date_dernier_entretien date NOT NULL,
  date_anniversaire date NOT NULL,
  periodicite_mois integer NOT NULL CHECK (periodicite_mois BETWEEN 1 AND 120),
  sert_de_date_anniversaire boolean NOT NULL,
  saisi_le timestamptz NOT NULL DEFAULT now(),
  saisi_par bigint,
  saisi_par_libelle text NOT NULL CHECK (btrim(saisi_par_libelle) <> '')
);
CREATE INDEX IF NOT EXISTS gestion_lot_entretien_declaration_lot ON gestion_lot_entretien_declaration (lot_id, date_dernier_entretien DESC);

DROP TRIGGER IF EXISTS gestion_lot_entretien_declaration_ajout_seul ON gestion_lot_entretien_declaration;
CREATE TRIGGER gestion_lot_entretien_declaration_ajout_seul BEFORE UPDATE OR DELETE ON gestion_lot_entretien_declaration
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_lot_entretien_declaration_no_truncate ON gestion_lot_entretien_declaration;
CREATE TRIGGER gestion_lot_entretien_declaration_no_truncate BEFORE TRUNCATE ON gestion_lot_entretien_declaration
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

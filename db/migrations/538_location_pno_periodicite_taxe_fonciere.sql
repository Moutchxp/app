-- 538_location_pno_periodicite_taxe_fonciere.sql — 🔴🔴 LE FORMULAIRE DU BIEN : PÉRIODICITÉ DE L'ASSURANCE PNO, DATE ANNIVERSAIRE ET PÉRIODICITÉ DE LA TAXE FONCIÈRE
-- (demandes d'Arno du 01/12/2026, 21h28 et 22h52 : « enrichis le bloc existant « Assurance PNO » (assurance_pno, pno_date_anniversaire) à sa place. Ajoute-lui
-- « Périodicité » (12 mois par défaut, 1 à 120) » ; « Taxe foncière — date anniversaire […] périodicité 12 mois »).
--
-- CE QUE FAIT LA MIGRATION : trois colonnes NEUVES et FACULTATIVES sur le bien ; NULL = la périodicité par défaut (12 mois) / la date non renseignée.
-- AUCUNE ligne existante n'est modifiée (pas de valeur posée d'office : le 15/10 de la taxe foncière n'est qu'une PROPOSITION de l'écran, jamais écrite sans
-- enregistrement). Les suivis « Assurance PNO » et « Taxe foncière » lisent ces colonnes (et `pno_date_anniversaire`, migration 378).
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE. ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, les champs ne s'affichent pas et ne s'écrivent pas.

ALTER TABLE gestion_annuaire_lot ADD COLUMN IF NOT EXISTS pno_periodicite_mois integer;
ALTER TABLE gestion_annuaire_lot ADD COLUMN IF NOT EXISTS tf_date_anniversaire date;
ALTER TABLE gestion_annuaire_lot ADD COLUMN IF NOT EXISTS tf_periodicite_mois integer;
ALTER TABLE gestion_annuaire_lot DROP CONSTRAINT IF EXISTS gestion_annuaire_lot_pno_periodicite_chk;
ALTER TABLE gestion_annuaire_lot ADD CONSTRAINT gestion_annuaire_lot_pno_periodicite_chk CHECK (pno_periodicite_mois IS NULL OR pno_periodicite_mois BETWEEN 1 AND 120);
ALTER TABLE gestion_annuaire_lot DROP CONSTRAINT IF EXISTS gestion_annuaire_lot_tf_periodicite_chk;
ALTER TABLE gestion_annuaire_lot ADD CONSTRAINT gestion_annuaire_lot_tf_periodicite_chk CHECK (tf_periodicite_mois IS NULL OR tf_periodicite_mois BETWEEN 1 AND 120);
COMMENT ON COLUMN gestion_annuaire_lot.pno_periodicite_mois IS 'Assurance PNO : périodicité du justificatif (mois, 1 à 120) ; NULL = 12 — migration 538.';
COMMENT ON COLUMN gestion_annuaire_lot.tf_date_anniversaire IS 'Taxe foncière : date anniversaire de la demande de l''avis ; NULL = à renseigner — migration 538.';
COMMENT ON COLUMN gestion_annuaire_lot.tf_periodicite_mois IS 'Taxe foncière : périodicité (mois, 1 à 120) ; NULL = 12 — migration 538.';

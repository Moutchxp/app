-- 526_location_entretien_periodicite.sql — 🔴🔴 LA PÉRIODICITÉ DE CHAQUE ENTRETIEN D'UN BIEN (chaudière, ramonage, chaque « Autre entretien »)
-- (demande d'Arno du 01/12/2026, 10h50 : « réduire la largeur du champ "date anniversaire", pour mettre dans le prolongement un nouveau champ
-- "périodicité", qui par défaut est sur 12 mois, mais que l'on peut personnaliser comme on le souhaite par période d'un mois »).
--
-- CE QUE FAIT LA MIGRATION : une colonne neuve, gestion_lot_entretien.periodicite_mois — un nombre entier de mois, de 1 à 120 (contrôle en base), 12 par
-- défaut. Les entretiens existants (en cours ou retirés) reçoivent 12 mois par le défaut de la colonne. RIEN n'est effacé, aucune ligne n'est modifiée
-- autrement (une modification de périodicité, ensuite, RETIRE l'ancienne ligne et en ajoute une, comme une date anniversaire changée — migration 379).
-- Pas de BEGIN/COMMIT : l'appel l'enveloppe dans UNE transaction (psql -1). IDEMPOTENTE : rejouable sans casse (IF NOT EXISTS ; contrainte posée une fois).
-- Aucune garde « recette seulement ».
-- ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans la colonne, la périodicité se lit 12 mois partout, et une autre valeur est refusée en le disant
-- (rien n'est écrit).

ALTER TABLE gestion_lot_entretien
  ADD COLUMN IF NOT EXISTS periodicite_mois integer NOT NULL DEFAULT 12;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gestion_lot_entretien_periodicite_chk') THEN
    ALTER TABLE gestion_lot_entretien
      ADD CONSTRAINT gestion_lot_entretien_periodicite_chk CHECK (periodicite_mois BETWEEN 1 AND 120);
  END IF;
END $$;

COMMENT ON COLUMN gestion_lot_entretien.periodicite_mois IS 'Périodicité de l''entretien, en mois (1 à 120), 12 par défaut ; les entretiens d''avant reçoivent 12 — migration 526.';

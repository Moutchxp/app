-- 562_releve_rythme_nuit.sql — 🔴🔴 LE RYTHME DE NUIT DE LA BOÎTE PROFESSIONNELLE (Arno, 15/12/2026).
-- « limiter le soir à partir de 21h30 jusqu'à 7h00 le lendemain matin le nombre de relèves à une toutes les 30 minutes, pour ne pas dépasser le quota et
-- avoir en heures de travail des relèves effectives toutes les minutes. » La nuit, Gmail refuse d'ouvrir les sessions de la boîte (limite de la BOÎTE
-- entière) ; la relève Gestion et la veille des permis lisent cette même boîte.
--
-- CE QUE FAIT CETTE MIGRATION (additive ; aucune ligne existante modifiée hors la valeur par défaut des trois colonnes neuves) :
--   1. config_veille : releve_nuit_debut ('21:30'), releve_nuit_fin ('07:00'), releve_nuit_minutes (30, de 5 à 120) — réglés dans Permis › Réglages ›
--      Transverse (relève de la boîte), lus à chaque tour par la relève Gestion, par la veille et par la surveillance ; début = fin : aucune nuit.
--   2. releve_rythme_journal (table NEUVE, en ajout seul) : chaque changement de ces trois réglages — les valeurs avant et après, qui, quand.
--   3. veille_boite_lecture (table NEUVE, une ligne) : l'heure de la dernière session IMAP ouverte par la veille — la nuit, la veille ne relit la boîte
--      qu'une fois par intervalle (sa minuterie passe toutes les 15 min).
-- Rien ne change à ce qui est relevé, classé ou rattaché : seulement QUAND la boîte est lue. IDEMPOTENTE. Pas de BEGIN/COMMIT (l'outil l'enveloppe).

ALTER TABLE config_veille ADD COLUMN IF NOT EXISTS releve_nuit_debut text NOT NULL DEFAULT '21:30';
ALTER TABLE config_veille ADD COLUMN IF NOT EXISTS releve_nuit_fin text NOT NULL DEFAULT '07:00';
ALTER TABLE config_veille ADD COLUMN IF NOT EXISTS releve_nuit_minutes integer NOT NULL DEFAULT 30;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'config_veille_releve_nuit_debut_check') THEN
    ALTER TABLE config_veille ADD CONSTRAINT config_veille_releve_nuit_debut_check CHECK (releve_nuit_debut ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'config_veille_releve_nuit_fin_check') THEN
    ALTER TABLE config_veille ADD CONSTRAINT config_veille_releve_nuit_fin_check CHECK (releve_nuit_fin ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'config_veille_releve_nuit_minutes_check') THEN
    ALTER TABLE config_veille ADD CONSTRAINT config_veille_releve_nuit_minutes_check CHECK (releve_nuit_minutes BETWEEN 5 AND 120);
  END IF;
END $$;
COMMENT ON COLUMN config_veille.releve_nuit_debut IS 'Début de la nuit (HH:MM, heure de Paris) : la boîte n''est plus relevée qu''une fois par releve_nuit_minutes (relève Gestion, veille) — migration 562.';
COMMENT ON COLUMN config_veille.releve_nuit_fin IS 'Fin de la nuit (HH:MM, heure de Paris) : une relève complète aussitôt, puis chaque minute — migration 562.';
COMMENT ON COLUMN config_veille.releve_nuit_minutes IS 'Intervalle des relèves de nuit (minutes), connexion IMAP fermée entre deux — migration 562.';

CREATE TABLE IF NOT EXISTS releve_rythme_journal (
  id              bigserial   PRIMARY KEY,
  le              timestamptz NOT NULL DEFAULT now(),
  avant           jsonb       NOT NULL,
  apres           jsonb       NOT NULL,
  auteur_id       bigint,
  auteur_libelle  text        NOT NULL CHECK (btrim(auteur_libelle) <> '' AND length(auteur_libelle) <= 200)
);
COMMENT ON TABLE releve_rythme_journal IS 'Changements du rythme de nuit de la boîte (début, fin, intervalle) : avant, après, qui, quand — ajout seul (migration 562).';
CREATE OR REPLACE FUNCTION releve_rythme_journal_immuable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% : table en ajout seul (migration 562) — rien ne se modifie ni ne s''efface', TG_TABLE_NAME;
END $$;
DROP TRIGGER IF EXISTS releve_rythme_journal_ajout_seul ON releve_rythme_journal;
CREATE TRIGGER releve_rythme_journal_ajout_seul BEFORE UPDATE OR DELETE ON releve_rythme_journal FOR EACH ROW EXECUTE FUNCTION releve_rythme_journal_immuable();
DROP TRIGGER IF EXISTS releve_rythme_journal_no_truncate ON releve_rythme_journal;
CREATE TRIGGER releve_rythme_journal_no_truncate BEFORE TRUNCATE ON releve_rythme_journal FOR EACH STATEMENT EXECUTE FUNCTION releve_rythme_journal_immuable();
REVOKE ALL ON FUNCTION releve_rythme_journal_immuable() FROM PUBLIC;

CREATE TABLE IF NOT EXISTS veille_boite_lecture (
  id                   smallint    PRIMARY KEY CHECK (id = 1),
  derniere_session_le  timestamptz NOT NULL
);
COMMENT ON TABLE veille_boite_lecture IS 'Heure de la dernière session IMAP ouverte par la veille (une ligne) : la nuit, une lecture de la boîte par intervalle — migration 562.';

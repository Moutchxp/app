-- 529_location_rappel_entretien_auto.sql — 🔴🔴 SUIVI DES ENTRETIENS, LOT E3 : LE RAPPEL AUTOMATIQUE À J-45
-- (demande d'Arno du 01/12/2026, 11h34 : « Il faut un envoi automatique à tous les locataires qui habitent le bien qui a besoin d'un entretien, avec un mail
-- envoyé 1 mois et demi avant la date anniversaire saisie dans le formulaire du bien »).
--
-- CE QUE FAIT LA MIGRATION : trois tables neuves, en AJOUT SEUL (déclencheurs contre UPDATE, DELETE et TRUNCATE — rien ne se modifie ni ne s'efface) :
--   · gestion_location_rappel_entretien_interrupteur — « Envoi automatique des rappels d'entretien » : la DERNIÈRE ligne fait foi ; AUCUNE ligne = DÉSACTIVÉ
--     (la migration n'en pose aucune : l'envoi automatique reste coupé, en recette comme en production, tant qu'Arno ne l'active pas) ;
--   · gestion_location_rappel_entretien — LA TRACE, posée AVANT l'envoi : un rappel par échéance (entretien + date anniversaire) et par locataire, JAMAIS
--     deux (index unique) — même si le traitement est relancé ; la clé d'idempotence est celle de l'envoi (gestion_envoi, gestion_location_mail_entretien) ;
--   · gestion_location_rappel_entretien_passage — le journal des passages : interrupteur, mails envoyés, ignorés et pourquoi.
-- Pas de BEGIN/COMMIT : l'appel l'enveloppe dans UNE transaction (psql -1). IDEMPOTENTE : rejouable sans casse. Aucune garde « recette seulement ».
-- ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, aucun rappel automatique ne part (pas de garde contre le double envoi) et l'écran le dit.

CREATE TABLE IF NOT EXISTS gestion_location_rappel_entretien_interrupteur (
  id bigserial PRIMARY KEY,
  actif boolean NOT NULL,
  pose_le timestamptz NOT NULL DEFAULT now(),
  pose_par text NOT NULL CHECK (btrim(pose_par) <> '')
);
CREATE INDEX IF NOT EXISTS gestion_location_rappel_entretien_interrupteur_der ON gestion_location_rappel_entretien_interrupteur (pose_le DESC, id DESC);

CREATE TABLE IF NOT EXISTS gestion_location_rappel_entretien (
  id bigserial PRIMARY KEY,
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  locataire_id bigint NOT NULL REFERENCES gestion_annuaire_locataire(id),
  entretien_id bigint NOT NULL REFERENCES gestion_lot_entretien(id),
  date_anniversaire date NOT NULL,
  cle_idempotence text NOT NULL,
  trace_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS gestion_location_rappel_entretien_une_fois
  ON gestion_location_rappel_entretien (locataire_id, entretien_id, date_anniversaire);
CREATE INDEX IF NOT EXISTS gestion_location_rappel_entretien_cle ON gestion_location_rappel_entretien (cle_idempotence);

CREATE TABLE IF NOT EXISTS gestion_location_rappel_entretien_passage (
  id bigserial PRIMARY KEY,
  jour date NOT NULL,
  sorte text NOT NULL CONSTRAINT gestion_location_rappel_entretien_passage_sorte_chk CHECK (sorte IN ('passage', 'interrupteur_coupe', 'echec')),
  envoyes integer NOT NULL DEFAULT 0 CHECK (envoyes >= 0),
  ignores integer NOT NULL DEFAULT 0 CHECK (ignores >= 0),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  passe_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gestion_location_rappel_entretien_passage_jour ON gestion_location_rappel_entretien_passage (jour DESC, id DESC);

DROP TRIGGER IF EXISTS gestion_location_rappel_entretien_interrupteur_ajout_seul ON gestion_location_rappel_entretien_interrupteur;
CREATE TRIGGER gestion_location_rappel_entretien_interrupteur_ajout_seul BEFORE UPDATE OR DELETE ON gestion_location_rappel_entretien_interrupteur
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_location_rappel_entretien_interrupteur_no_truncate ON gestion_location_rappel_entretien_interrupteur;
CREATE TRIGGER gestion_location_rappel_entretien_interrupteur_no_truncate BEFORE TRUNCATE ON gestion_location_rappel_entretien_interrupteur
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

DROP TRIGGER IF EXISTS gestion_location_rappel_entretien_ajout_seul ON gestion_location_rappel_entretien;
CREATE TRIGGER gestion_location_rappel_entretien_ajout_seul BEFORE UPDATE OR DELETE ON gestion_location_rappel_entretien
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_location_rappel_entretien_no_truncate ON gestion_location_rappel_entretien;
CREATE TRIGGER gestion_location_rappel_entretien_no_truncate BEFORE TRUNCATE ON gestion_location_rappel_entretien
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

DROP TRIGGER IF EXISTS gestion_location_rappel_entretien_passage_ajout_seul ON gestion_location_rappel_entretien_passage;
CREATE TRIGGER gestion_location_rappel_entretien_passage_ajout_seul BEFORE UPDATE OR DELETE ON gestion_location_rappel_entretien_passage
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_location_rappel_entretien_passage_no_truncate ON gestion_location_rappel_entretien_passage;
CREATE TRIGGER gestion_location_rappel_entretien_passage_no_truncate BEFORE TRUNCATE ON gestion_location_rappel_entretien_passage
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

COMMENT ON TABLE gestion_location_rappel_entretien_interrupteur IS
  'Envoi automatique des rappels d''entretien : la dernière ligne fait foi ; aucune ligne = désactivé ; ajout seul — migration 529.';
COMMENT ON TABLE gestion_location_rappel_entretien IS
  'Trace d''un rappel automatique d''entretien, posée AVANT l''envoi : une fois par échéance (entretien + date) et par locataire ; ajout seul — migration 529.';
COMMENT ON TABLE gestion_location_rappel_entretien_passage IS
  'Journal des passages du rappel automatique d''entretien (envoyés, ignorés et pourquoi) ; ajout seul — migration 529.';

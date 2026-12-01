-- 530_location_alerte_entretien_interne.sql — 🔴🔴 SUIVI DES ENTRETIENS, LOT F1 : L'ALERTE INTERNE AU SERVICE GESTION (entretien dépassé)
-- (demande d'Arno du 01/12/2026, 14h07 : « Lorsqu'un locataire passe en catégorie alerte "entretien dépassé" il faut envoyer automatiquement un mail à
-- gestion@criterimmo.fr pour prévenir notre service gestion de contacter directement les locataires […] Un mail d'alerte tous les 15 jours doit être envoyé
-- jusqu'à obtention de la preuve d'entretien. »).
--
-- CE QUE FAIT LA MIGRATION : trois tables neuves, en AJOUT SEUL (déclencheurs contre UPDATE, DELETE et TRUNCATE — rien ne se modifie ni ne s'efface) :
--   · gestion_location_alerte_entretien_interrupteur — « Alertes au service gestion » : la DERNIÈRE ligne fait foi ; AUCUNE ligne = DÉSACTIVÉ (la migration
--     n'en pose aucune), indépendant de l'interrupteur des rappels aux locataires (529) ;
--   · gestion_location_alerte_entretien — LA TRACE, posée AVANT l'envoi : une fois par (bien, échéance = entretien + date anniversaire, rang), JAMAIS deux
--     (index unique), même si le traitement est relancé ;
--   · gestion_location_alerte_entretien_passage — le journal des passages (alertes envoyées, interrupteur coupé, échecs).
-- Pas de BEGIN/COMMIT : l'appel l'enveloppe dans UNE transaction (psql -1). IDEMPOTENTE : rejouable sans casse. Aucune garde « recette seulement ».
-- ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, aucune alerte ne part (pas de garde contre le double envoi) et l'écran le dit.

CREATE TABLE IF NOT EXISTS gestion_location_alerte_entretien_interrupteur (
  id bigserial PRIMARY KEY,
  actif boolean NOT NULL,
  pose_le timestamptz NOT NULL DEFAULT now(),
  pose_par text NOT NULL CHECK (btrim(pose_par) <> '')
);
CREATE INDEX IF NOT EXISTS gestion_location_alerte_entretien_interrupteur_der ON gestion_location_alerte_entretien_interrupteur (pose_le DESC, id DESC);

CREATE TABLE IF NOT EXISTS gestion_location_alerte_entretien (
  id bigserial PRIMARY KEY,
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  entretien_id bigint NOT NULL REFERENCES gestion_lot_entretien(id),
  date_anniversaire date NOT NULL,
  rang integer NOT NULL CHECK (rang >= 1),
  jour date NOT NULL,
  cle_idempotence text NOT NULL,
  trace_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS gestion_location_alerte_entretien_une_fois
  ON gestion_location_alerte_entretien (lot_id, entretien_id, date_anniversaire, rang);
CREATE INDEX IF NOT EXISTS gestion_location_alerte_entretien_lot ON gestion_location_alerte_entretien (lot_id, jour);

CREATE TABLE IF NOT EXISTS gestion_location_alerte_entretien_passage (
  id bigserial PRIMARY KEY,
  jour date NOT NULL,
  sorte text NOT NULL CONSTRAINT gestion_location_alerte_entretien_passage_sorte_chk CHECK (sorte IN ('passage', 'interrupteur_coupe', 'echec')),
  envoyes integer NOT NULL DEFAULT 0 CHECK (envoyes >= 0),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  passe_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gestion_location_alerte_entretien_passage_jour ON gestion_location_alerte_entretien_passage (jour DESC, id DESC);

DROP TRIGGER IF EXISTS gestion_location_alerte_entretien_interrupteur_ajout_seul ON gestion_location_alerte_entretien_interrupteur;
CREATE TRIGGER gestion_location_alerte_entretien_interrupteur_ajout_seul BEFORE UPDATE OR DELETE ON gestion_location_alerte_entretien_interrupteur
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_location_alerte_entretien_interrupteur_no_truncate ON gestion_location_alerte_entretien_interrupteur;
CREATE TRIGGER gestion_location_alerte_entretien_interrupteur_no_truncate BEFORE TRUNCATE ON gestion_location_alerte_entretien_interrupteur
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

DROP TRIGGER IF EXISTS gestion_location_alerte_entretien_ajout_seul ON gestion_location_alerte_entretien;
CREATE TRIGGER gestion_location_alerte_entretien_ajout_seul BEFORE UPDATE OR DELETE ON gestion_location_alerte_entretien
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_location_alerte_entretien_no_truncate ON gestion_location_alerte_entretien;
CREATE TRIGGER gestion_location_alerte_entretien_no_truncate BEFORE TRUNCATE ON gestion_location_alerte_entretien
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

DROP TRIGGER IF EXISTS gestion_location_alerte_entretien_passage_ajout_seul ON gestion_location_alerte_entretien_passage;
CREATE TRIGGER gestion_location_alerte_entretien_passage_ajout_seul BEFORE UPDATE OR DELETE ON gestion_location_alerte_entretien_passage
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_location_alerte_entretien_passage_no_truncate ON gestion_location_alerte_entretien_passage;
CREATE TRIGGER gestion_location_alerte_entretien_passage_no_truncate BEFORE TRUNCATE ON gestion_location_alerte_entretien_passage
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

COMMENT ON TABLE gestion_location_alerte_entretien_interrupteur IS
  'Alertes au service gestion (entretien dépassé) : la dernière ligne fait foi ; aucune ligne = désactivé ; ajout seul — migration 530.';
COMMENT ON TABLE gestion_location_alerte_entretien IS
  'Trace d''une alerte interne « entretien dépassé », posée AVANT l''envoi : une fois par (bien, entretien, date anniversaire, rang) ; ajout seul — migration 530.';
COMMENT ON TABLE gestion_location_alerte_entretien_passage IS
  'Journal des passages de l''alerte interne « entretien dépassé » ; ajout seul — migration 530.';

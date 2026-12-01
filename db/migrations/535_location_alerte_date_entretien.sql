-- 535_location_alerte_date_entretien.sql — 🔴🔴 SUIVI DES ENTRETIENS : L'ALERTE INTERNE « DATE D'ENTRETIEN À RENSEIGNER »
-- (demande d'Arno du 01/12/2026, 18h04 : « les nouveaux biens entrés en portefeuille de gestion dont la case entretien Oui a été cochée et dont la date et la
-- périodicité n'ont pas été saisies arrivent directement dans la catégorie Date à renseigner ; un mail doit être envoyé directement à l'utilisateur qui a
-- validé ce nouveau bien et à la gestion (gestion@criterimmo.fr). »).
--
-- CE QUE FAIT LA MIGRATION : deux tables neuves, en AJOUT SEUL (déclencheurs contre UPDATE, DELETE et TRUNCATE) :
--   · gestion_location_alerte_date_entretien_interrupteur — « Alertes internes : date d'entretien à renseigner » : la DERNIÈRE ligne fait foi ; AUCUNE
--     ligne = ACTIVÉ (décision d'Arno : envoi interne à l'équipe uniquement) ; chaque bascule y laisse sa ligne (le journal : qui, quand) ;
--   · gestion_location_alerte_date_entretien — LA TRACE, posée AVANT l'envoi : UNE fois par entretien sans date (index unique sur l'entretien), jamais deux,
--     même si l'on rejoue ; le bien, le déclencheur, l'auteur et les destinataires.
-- AUCUNE ligne existante n'est touchée ; rien de rétroactif (aucune trace n'est posée par la migration). Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE.
-- ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, aucun mail ne part (pas de garde contre le double envoi) et l'écran le dit.

CREATE TABLE IF NOT EXISTS gestion_location_alerte_date_entretien_interrupteur (
  id bigserial PRIMARY KEY,
  actif boolean NOT NULL,
  pose_le timestamptz NOT NULL DEFAULT now(),
  pose_par text NOT NULL CHECK (btrim(pose_par) <> '')
);
CREATE INDEX IF NOT EXISTS gestion_location_alerte_date_entretien_interrupteur_der ON gestion_location_alerte_date_entretien_interrupteur (pose_le DESC, id DESC);

CREATE TABLE IF NOT EXISTS gestion_location_alerte_date_entretien (
  id bigserial PRIMARY KEY,
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  entretien_id bigint NOT NULL REFERENCES gestion_lot_entretien(id),
  declencheur text NOT NULL CONSTRAINT gestion_location_alerte_date_entretien_declencheur_chk CHECK (declencheur IN ('entretien_oui', 'mise_en_gestion')),
  auteur_libelle text NOT NULL,
  destinataires text[] NOT NULL DEFAULT '{}',
  cle_idempotence text NOT NULL,
  trace_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS gestion_location_alerte_date_entretien_une_fois ON gestion_location_alerte_date_entretien (entretien_id);
CREATE INDEX IF NOT EXISTS gestion_location_alerte_date_entretien_lot ON gestion_location_alerte_date_entretien (lot_id, trace_le DESC);

DROP TRIGGER IF EXISTS gestion_location_alerte_date_entretien_interrupteur_ajout_seul ON gestion_location_alerte_date_entretien_interrupteur;
CREATE TRIGGER gestion_location_alerte_date_entretien_interrupteur_ajout_seul BEFORE UPDATE OR DELETE ON gestion_location_alerte_date_entretien_interrupteur
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_location_alerte_date_entretien_interrupteur_no_truncate ON gestion_location_alerte_date_entretien_interrupteur;
CREATE TRIGGER gestion_location_alerte_date_entretien_interrupteur_no_truncate BEFORE TRUNCATE ON gestion_location_alerte_date_entretien_interrupteur
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

DROP TRIGGER IF EXISTS gestion_location_alerte_date_entretien_ajout_seul ON gestion_location_alerte_date_entretien;
CREATE TRIGGER gestion_location_alerte_date_entretien_ajout_seul BEFORE UPDATE OR DELETE ON gestion_location_alerte_date_entretien
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_location_alerte_date_entretien_no_truncate ON gestion_location_alerte_date_entretien;
CREATE TRIGGER gestion_location_alerte_date_entretien_no_truncate BEFORE TRUNCATE ON gestion_location_alerte_date_entretien
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

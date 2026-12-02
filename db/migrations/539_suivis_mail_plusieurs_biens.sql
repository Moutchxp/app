-- 539_suivis_mail_plusieurs_biens.sql — 🔴🔴 UN MAIL DE SUIVI, PLUSIEURS BIENS : la conversation rattachée à la ligne de CHAQUE bien listé (taxe foncière)
-- (demandes d'Arno du 02/12/2026, 10h22 : « un mail automatique […] à tous les propriétaires pour leur demander leurs taxes foncières de tous les lots en
-- gestion » ; 10h42, 3a : « un mail taxe foncière envoyé à la main depuis une ligne liste tous les biens en attente de ce propriétaire, avec la conversation
-- rattachée à chacun »).
--
-- POURQUOI UNE TABLE À CÔTÉ : `gestion_suivi_mail` (537) lie UN envoi à UNE ligne (index unique sur `cle_idempotence`, sur lequel l'ancien code s'appuie :
-- `ON CONFLICT (cle_idempotence)`). Le changer casserait un retour arrière. Cette table ajoute les AUTRES biens d'un même envoi : la boîte annexe de la taxe
-- foncière les lit en plus (un mail listé sur la ligne de chacun de ses biens), l'ancien code l'ignore.
-- EN AJOUT SEUL (déclencheurs contre UPDATE, DELETE et TRUNCATE : `gestion_ajout_seul_refuser`). AUCUNE ligne existante n'est touchée.
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE. ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, le mail ne s'affiche que sur la ligne d'où il part
-- (son rattachement aux autres biens, lui, passe par l'envoi : il ne dépend pas de cette table).

CREATE TABLE IF NOT EXISTS gestion_suivi_mail_bien (
  id bigserial PRIMARY KEY,
  suivi text NOT NULL CONSTRAINT gestion_suivi_mail_bien_suivi_chk CHECK (suivi IN ('assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  cle_idempotence text NOT NULL,
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  note_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS gestion_suivi_mail_bien_une_fois ON gestion_suivi_mail_bien (cle_idempotence, lot_id);
CREATE INDEX IF NOT EXISTS gestion_suivi_mail_bien_lot ON gestion_suivi_mail_bien (suivi, lot_id);

DROP TRIGGER IF EXISTS gestion_suivi_mail_bien_ajout_seul ON gestion_suivi_mail_bien;
CREATE TRIGGER gestion_suivi_mail_bien_ajout_seul BEFORE UPDATE OR DELETE ON gestion_suivi_mail_bien FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_suivi_mail_bien_no_truncate ON gestion_suivi_mail_bien;
CREATE TRIGGER gestion_suivi_mail_bien_no_truncate BEFORE TRUNCATE ON gestion_suivi_mail_bien FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

COMMENT ON TABLE gestion_suivi_mail_bien IS 'Les autres biens d''un mail de suivi (taxe foncière : un mail par propriétaire, tous ses biens) : la conversation sur la ligne de chacun ; ajout seul — migration 539.';

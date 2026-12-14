-- 558_location_complement_mail.sql — 🔴🔴 LES MAILS DU « COMPLÉMENT PROPRIÉTAIRE » GARDÉS POUR L'HISTORIQUE DU BIEN (Arno, 14/12/2026).
-- « tous les mails envoyés via la fonction "Complément propriétaire" sont forcément rattachés à un bien, et l'ensemble des mails envoyés et reçus depuis
-- cette fonction doivent être stockés aussi dans l'historique mail du bien concerné. »
--
-- CE QUE FAIT CETTE MIGRATION, ET RIEN DE PLUS : elle CRÉE une table en AJOUT SEUL (sur le modèle de la 457, mails de préavis et de sortie) où chaque
-- mail du complément (demande, copie de contrôle, relance, redemande, accusé de réception, notification interne) est gardé TEL QU'IL EST PARTI : son
-- expéditeur, ses destinataires (prévus et effectifs — la recette redirige), son objet, son texte, son issue, son auteur, sa demande et son bien.
-- Le journal de la 553 renvoie à la ligne (`detail.mail`). Aucune ligne existante n'est lue, écrite ni déplacée.
--
-- ⚠️ SANS ELLE, tout fonctionne comme avant : les mails partent et se journalisent ; l'historique du bien les montre depuis le journal (date,
--    destinataire, auteur), sans leur objet ni leur texte. Ordre de mise en production : la migration, puis le code.
-- ⚠️ LES MAILS PARTIS AVANT ELLE ne sont PAS reconstitués (leur texte n'a pas été gardé) : l'historique les montre depuis le journal, sans rien inventer.
-- IDEMPOTENTE (IF NOT EXISTS, CREATE OR REPLACE, DROP TRIGGER IF EXISTS). Pas de BEGIN/COMMIT (l'outil l'enveloppe).
CREATE TABLE IF NOT EXISTS location_complement_mail (
  id                       bigserial   PRIMARY KEY,
  demande_id               bigint      NOT NULL REFERENCES location_complement_demande(id),
  lot_id                   bigint      REFERENCES gestion_annuaire_lot(id),
  sorte                    text        NOT NULL CHECK (sorte IN ('demande', 'copie', 'relance', 'redemande', 'accuse', 'notification')),
  expediteur               text        CHECK (expediteur IS NULL OR length(expediteur) <= 320),
  destinataires            text[]      NOT NULL,
  copies                   text[]      NOT NULL DEFAULT '{}',
  destinataires_effectifs  text[]      NOT NULL DEFAULT '{}',
  redirige                 boolean     NOT NULL DEFAULT false,
  simule                   boolean     NOT NULL DEFAULT false,
  objet                    text        NOT NULL CHECK (length(objet) <= 1000),
  texte                    text        NOT NULL CHECK (length(texte) <= 100000),
  statut                   text        NOT NULL CHECK (statut IN ('envoye', 'echec')),
  erreur                   text        CHECK (erreur IS NULL OR length(erreur) <= 300),
  envoye_le                timestamptz NOT NULL DEFAULT now(),
  auteur_id                bigint,
  auteur_libelle           text        NOT NULL CHECK (btrim(auteur_libelle) <> '')
);

CREATE INDEX IF NOT EXISTS location_complement_mail_lot ON location_complement_mail (lot_id, envoye_le DESC);
CREATE INDEX IF NOT EXISTS location_complement_mail_demande ON location_complement_mail (demande_id, envoye_le);

COMMENT ON TABLE location_complement_mail IS
  'Mails du complément propriétaire tels qu''ils sont partis (objet, texte, destinataires prévus et effectifs), lus par l''historique du bien — ajout seul (migration 558).';

CREATE OR REPLACE FUNCTION location_complement_mail_ajout_seul() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% : table en ajout seul (migration 558) — rien ne se modifie ni ne s''efface', TG_TABLE_NAME;
END $$;
DROP TRIGGER IF EXISTS location_complement_mail_ajout_seul ON location_complement_mail;
CREATE TRIGGER location_complement_mail_ajout_seul BEFORE UPDATE OR DELETE ON location_complement_mail
  FOR EACH ROW EXECUTE FUNCTION location_complement_mail_ajout_seul();
DROP TRIGGER IF EXISTS location_complement_mail_no_truncate ON location_complement_mail;
CREATE TRIGGER location_complement_mail_no_truncate BEFORE TRUNCATE ON location_complement_mail
  FOR EACH STATEMENT EXECUTE FUNCTION location_complement_mail_ajout_seul();

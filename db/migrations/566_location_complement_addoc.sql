-- 566_location_complement_addoc.sql — LOCATION (Arno, 15/12/2026, après-midi) : LE DÉCOMPTE DE CHARGES REÇU D'UN PROPRIÉTAIRE PART AUSSITÔT À ADDOC.
--
-- LE BESOIN (Arno) : « Concernant la réception d'un document pour la catégorie "demande de décompte de charges annuelle", il faut envoyer immédiatement ce
-- document à Addoc gestion […] car notre comptable attend ce document pour clôturer le remboursement ou non des 20 % en attente de restitution à l'ancien
-- locataire » — adresse réglable dans Location › Paramètres « Complément propriétaire » ; journalisé ; en cas d'échec, une alerte et « Renvoyer à Addoc » ;
-- « Jamais deux envois automatiques pour le même fichier ».
--
-- CE QU'ELLE FAIT, EN AJOUT SEUL (aucune ligne existante n'est lue ni modifiée, rien n'est supprimé) :
--   ① `location_complement_addoc` (table NEUVE, en ajout seul : la dernière ligne vaut) : l'adresse d'Addoc réglée dans les paramètres, qui, quand ; sans
--      ligne, l'application prend l'adresse par défaut ;
--   ② `location_complement_piece_addoc` (table NEUVE, en ajout seul) : chaque envoi d'un fichier du décompte à Addoc — envoyé ou en échec, automatique ou
--      « Renvoyer à Addoc », à qui, le motif d'un échec, la ligne de la boîte Gestion, qui, quand. UN SEUL envoi AUTOMATIQUE par fichier : l'index unique
--      partiel le garantit en base (un second est refusé).
-- Rien n'est donné au rôle public. IDEMPOTENTE. Pas de BEGIN/COMMIT : la mise à jour l'enveloppe dans UNE transaction avec son inscription.

CREATE TABLE IF NOT EXISTS location_complement_addoc (
  id        bigserial   PRIMARY KEY,
  adresse   text        NOT NULL CHECK (length(adresse) <= 254 AND adresse ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  pose_le   timestamptz NOT NULL DEFAULT now(),
  pose_par  text        NOT NULL CHECK (btrim(pose_par) <> '' AND length(pose_par) <= 200)
);
COMMENT ON TABLE location_complement_addoc IS
  'Adresse d''Addoc (comptabilité) qui reçoit le décompte de charges annuel d''un propriétaire — ajout seul, la dernière ligne vaut (migration 566).';

CREATE TABLE IF NOT EXISTS location_complement_piece_addoc (
  id              bigserial   PRIMARY KEY,
  piece_id        bigint      NOT NULL REFERENCES location_complement_piece(id),
  demande_id      bigint      NOT NULL REFERENCES location_complement_demande(id),
  le              timestamptz NOT NULL DEFAULT now(),
  etat            text        NOT NULL CHECK (etat IN ('envoye', 'echec')),
  automatique     boolean     NOT NULL,
  destinataire    text        CHECK (destinataire IS NULL OR length(destinataire) <= 320),
  motif           text        CHECK (motif IS NULL OR length(motif) <= 300),
  message_id      bigint,
  auteur_id       bigint,
  auteur_libelle  text        NOT NULL CHECK (btrim(auteur_libelle) <> '' AND length(auteur_libelle) <= 200)
);
CREATE INDEX IF NOT EXISTS location_complement_piece_addoc_piece_idx ON location_complement_piece_addoc (piece_id, le DESC);
CREATE UNIQUE INDEX IF NOT EXISTS location_complement_piece_addoc_auto_unique ON location_complement_piece_addoc (piece_id) WHERE automatique;
COMMENT ON TABLE location_complement_piece_addoc IS
  'Envois à Addoc des fichiers du décompte de charges reçus d''un propriétaire (envoyé / échec, automatique ou « Renvoyer à Addoc ») — ajout seul ; '
  'un seul envoi automatique par fichier (index unique partiel) — migration 566.';

CREATE OR REPLACE FUNCTION location_complement_addoc_immuable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% : table en ajout seul (migration 566) — rien ne se modifie ni ne s''efface', TG_TABLE_NAME;
END $$;
REVOKE ALL ON FUNCTION location_complement_addoc_immuable() FROM PUBLIC;
DROP TRIGGER IF EXISTS location_complement_addoc_ajout_seul ON location_complement_addoc;
CREATE TRIGGER location_complement_addoc_ajout_seul BEFORE UPDATE OR DELETE ON location_complement_addoc
  FOR EACH ROW EXECUTE FUNCTION location_complement_addoc_immuable();
DROP TRIGGER IF EXISTS location_complement_addoc_no_truncate ON location_complement_addoc;
CREATE TRIGGER location_complement_addoc_no_truncate BEFORE TRUNCATE ON location_complement_addoc
  FOR EACH STATEMENT EXECUTE FUNCTION location_complement_addoc_immuable();
DROP TRIGGER IF EXISTS location_complement_piece_addoc_ajout_seul ON location_complement_piece_addoc;
CREATE TRIGGER location_complement_piece_addoc_ajout_seul BEFORE UPDATE OR DELETE ON location_complement_piece_addoc
  FOR EACH ROW EXECUTE FUNCTION location_complement_addoc_immuable();
DROP TRIGGER IF EXISTS location_complement_piece_addoc_no_truncate ON location_complement_piece_addoc;
CREATE TRIGGER location_complement_piece_addoc_no_truncate BEFORE TRUNCATE ON location_complement_piece_addoc
  FOR EACH STATEMENT EXECUTE FUNCTION location_complement_addoc_immuable();

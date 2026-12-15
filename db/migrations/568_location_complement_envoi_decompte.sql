-- 568_location_complement_envoi_decompte.sql — LOCATION (Arno, 15/12/2026, 14h10) : L'ENVOI DU DÉCOMPTE DE CHARGES ANNUEL À DES DESTINATAIRES RÉGLABLES.
--
-- LE BESOIN (Arno) : « le bloc […] doit être destiné spécifiquement à la gestion de l'envoi automatique ou non (mettre une option automatique ou non pour
-- l'envoi automatique aux destinataires notifiés, saisis en dessous). […] Pour chaque destinataire mettre 2 champs de saisie l'un à côté de l'autre, le
-- premier pour le nom du destinataire et le second pour l'adresse mail. On peut mettre autant de contacts que l'on veut. »
--
-- CE QU'ELLE FAIT, EN AJOUT SEUL (aucune ligne existante n'est modifiée ni effacée ; les tables de la 566 restent, intactes, et ne servent plus) :
--   ① `location_complement_envoi_reglage` : le réglage — `automatique` (vrai : à la réception ; faux : par le bouton « Envoyer le décompte aux
--      destinataires ») et `destinataires` (liste [{nom, email}], autant qu'on veut) ; chaque enregistrement est une LIGNE de plus (date, auteur), la
--      dernière vaut, les anciennes restent (le journal du réglage) ;
--   ② `location_complement_envoi_decompte` : chaque envoi d'un fichier du décompte à UN destinataire (envoyé / échec, automatique ou à la main, motif,
--      mail classé) ; JAMAIS deux envois automatiques du même fichier au même destinataire (index unique partiel, l'adresse en minuscules) ;
--   ③ LA REPRISE (seule écriture, décidée par Arno) : sans réglage encore, le réglage de la 566 devient le premier destinataire — l'adresse
--      enregistrée par la 566 si elle existe, sinon l'adresse qu'elle prenait par défaut —, en mode automatique. Rien ne change donc à l'envoi.
-- Rien n'est donné au rôle public. IDEMPOTENTE. Pas de BEGIN/COMMIT : la mise à jour l'enveloppe dans UNE transaction avec son inscription.

CREATE TABLE IF NOT EXISTS location_complement_envoi_reglage (
  id             bigserial   PRIMARY KEY,
  automatique    boolean     NOT NULL,
  destinataires  jsonb       NOT NULL CHECK (jsonb_typeof(destinataires) = 'array'),
  pose_le        timestamptz NOT NULL DEFAULT now(),
  pose_par       text        NOT NULL CHECK (btrim(pose_par) <> '' AND length(pose_par) <= 200),
  pose_par_id    bigint
);
COMMENT ON TABLE location_complement_envoi_reglage IS
  'Envoi du décompte de charges annuel reçu d''un propriétaire : automatique ou manuel, et ses destinataires [{nom, email}] — ajout seul, la dernière ligne vaut (migration 568).';

CREATE TABLE IF NOT EXISTS location_complement_envoi_decompte (
  id                  bigserial   PRIMARY KEY,
  piece_id            bigint      NOT NULL REFERENCES location_complement_piece(id),
  demande_id          bigint      NOT NULL REFERENCES location_complement_demande(id),
  destinataire_nom    text        NOT NULL CHECK (btrim(destinataire_nom) <> '' AND length(destinataire_nom) <= 200),
  destinataire_email  text        NOT NULL CHECK (length(destinataire_email) <= 254 AND destinataire_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  le                  timestamptz NOT NULL DEFAULT now(),
  etat                text        NOT NULL CHECK (etat IN ('envoye', 'echec')),
  automatique         boolean     NOT NULL,
  motif               text        CHECK (motif IS NULL OR length(motif) <= 300),
  message_id          bigint,
  auteur_id           bigint,
  auteur_libelle      text        NOT NULL CHECK (btrim(auteur_libelle) <> '' AND length(auteur_libelle) <= 200)
);
CREATE INDEX IF NOT EXISTS location_complement_envoi_decompte_piece_idx ON location_complement_envoi_decompte (piece_id, le DESC);
CREATE UNIQUE INDEX IF NOT EXISTS location_complement_envoi_decompte_auto_unique
  ON location_complement_envoi_decompte (piece_id, lower(destinataire_email)) WHERE automatique;
COMMENT ON TABLE location_complement_envoi_decompte IS
  'Envois des fichiers du décompte de charges reçus d''un propriétaire, un destinataire par ligne (envoyé / échec, automatique ou à la main) — ajout seul ; '
  'un seul envoi automatique par fichier et par destinataire (index unique partiel) — migration 568.';

CREATE OR REPLACE FUNCTION location_complement_envoi_decompte_immuable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% : table en ajout seul (migration 568) — rien ne se modifie ni ne s''efface', TG_TABLE_NAME;
END $$;
REVOKE ALL ON FUNCTION location_complement_envoi_decompte_immuable() FROM PUBLIC;
DROP TRIGGER IF EXISTS location_complement_envoi_reglage_ajout_seul ON location_complement_envoi_reglage;
CREATE TRIGGER location_complement_envoi_reglage_ajout_seul BEFORE UPDATE OR DELETE ON location_complement_envoi_reglage
  FOR EACH ROW EXECUTE FUNCTION location_complement_envoi_decompte_immuable();
DROP TRIGGER IF EXISTS location_complement_envoi_reglage_no_truncate ON location_complement_envoi_reglage;
CREATE TRIGGER location_complement_envoi_reglage_no_truncate BEFORE TRUNCATE ON location_complement_envoi_reglage
  FOR EACH STATEMENT EXECUTE FUNCTION location_complement_envoi_decompte_immuable();
DROP TRIGGER IF EXISTS location_complement_envoi_decompte_ajout_seul ON location_complement_envoi_decompte;
CREATE TRIGGER location_complement_envoi_decompte_ajout_seul BEFORE UPDATE OR DELETE ON location_complement_envoi_decompte
  FOR EACH ROW EXECUTE FUNCTION location_complement_envoi_decompte_immuable();
DROP TRIGGER IF EXISTS location_complement_envoi_decompte_no_truncate ON location_complement_envoi_decompte;
CREATE TRIGGER location_complement_envoi_decompte_no_truncate BEFORE TRUNCATE ON location_complement_envoi_decompte
  FOR EACH STATEMENT EXECUTE FUNCTION location_complement_envoi_decompte_immuable();

-- ③ LA REPRISE (une seule fois : sans aucun réglage encore). Le nom « Addoc » et l'adresse par défaut sont ceux de la 566 (décision d'Arno du 15/12/2026) ;
--    ce sont des DONNÉES, modifiables et retirables ensuite dans Location › Paramètres « Complément propriétaire ».
DO $$
DECLARE
  v_enregistree text;
BEGIN
  IF EXISTS (SELECT 1 FROM public.location_complement_envoi_reglage) THEN RETURN; END IF;
  IF to_regclass('public.location_complement_addoc') IS NOT NULL THEN
    EXECUTE 'SELECT adresse FROM public.location_complement_addoc ORDER BY id DESC LIMIT 1' INTO v_enregistree;
  END IF;
  INSERT INTO public.location_complement_envoi_reglage (automatique, destinataires, pose_par)
  VALUES (true, jsonb_build_array(jsonb_build_object('nom', 'Addoc', 'email', lower(coalesce(nullif(btrim(v_enregistree), ''), 'gestion.criterimmo@gmail.com')))),
          'Reprise du réglage précédent (migration 568)');
END $$;

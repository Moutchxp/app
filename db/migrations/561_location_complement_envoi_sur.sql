-- 561_location_complement_envoi_sur.sql — 🔴🔴 LA RÉPONSE DU PROPRIÉTAIRE N'EST PLUS PERDUE EN SILENCE (Arno, 15/12/2026).
-- Constat (production, demande n° 1, 14/12 22h09, bloc « Demande de décompte de charges annuelle » et une pièce) : « le propriétaire voit l'écran "Ce lien
-- n'est plus valide. Contactez votre gestionnaire." une fois l'envoi validé […] aucun mail reçu, la ligne est restée En attente ». La page publique répondait
-- par la page neutre à TOUT incident (lecture de l'envoi, contrôle, dépôt) — et la fonction de journal ci-dessous refusait, en silence, tout résultat hors de
-- sa liste fermée : un échec ne pouvait même pas être écrit.
--
-- CE QUE FAIT CETTE MIGRATION (additive ; aucune ligne existante lue pour être modifiée, déplacée ni effacée) :
--   1. complement_public_journaliser : la MÊME fonction (signature, droits, garde de limite), sa liste fermée de résultats ÉLARGIE aux échecs de l'envoi
--      (echec_forme, echec_origine, echec_champ, echec_piece, echec_stockage, echec_depot, echec_inattendu). Le code d'avant n'en écrit aucun : sans effet sur lui.
--   2. complement_public_statut(p_empreinte, p_ip) : l'état d'un lien qui n'ouvre plus le formulaire — 'deja_recu' (une réponse l'a fermé : la page de
--      confirmation, avec la date de réception), 'limite' (trop de tentatives en peu de temps : réessayer plus tard), 'invalide' (inconnu, expiré, fermé
--      autrement). Ne lit que le jeton ; n'écrit rien. Exécutable par svav_complement seul.
--   3. location_complement_contact (table NEUVE, en ajout seul : la dernière ligne vaut) : le téléphone et l'e-mail de la gestion affichés au propriétaire en
--      cas d'incident, réglés dans Location › Paramètres ; complement_public_contact() les rend au rôle public (sans ligne, ou sans e-mail : l'adresse de la
--      gestion, gestion_config). Aucune ligne n'est posée ici.
-- Le jeton n'est toujours consommé QU'AVEC la réponse et ses pièces, dans la même transaction (553 et 560, inchangées).
-- IDEMPOTENTE (CREATE OR REPLACE, IF NOT EXISTS, droits reposés à l'identique). Pas de BEGIN/COMMIT (l'outil l'enveloppe).

CREATE OR REPLACE FUNCTION complement_public_journaliser(p_empreinte bytea, p_evenement text, p_resultat text, p_ip text, p_agent text)
  RETURNS void
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
BEGIN
  IF p_evenement NOT IN ('ouverture', 'envoi', 'arret') OR p_resultat NOT IN ('refus_csrf', 'refus_robot', 'refus_forme', 'refus_taille', 'refus_champ', 'refus_valeur', 'invalide',
       'echec_forme', 'echec_origine', 'echec_champ', 'echec_piece', 'echec_stockage', 'echec_depot', 'echec_inattendu') THEN
    RETURN;
  END IF;
  IF p_empreinte IS NOT NULL AND length(p_empreinte) = 32 THEN
    SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  END IF;
  IF public.complement_public_trop(left(p_ip, 64), j.id) THEN RETURN; END IF;
  INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent)
    VALUES (CASE WHEN j.id IS NULL THEN NULL ELSE j.demande_id END, j.id, p_evenement, p_resultat, left(p_ip, 64), left(p_agent, 300));
END $$;
REVOKE ALL ON FUNCTION complement_public_journaliser(bytea, text, text, text, text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION complement_public_statut(p_empreinte bytea, p_ip text)
  RETURNS TABLE (etat text, recu_le timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
BEGIN
  IF p_empreinte IS NULL OR length(p_empreinte) <> 32 THEN
    RETURN QUERY SELECT 'invalide'::text, NULL::timestamptz; RETURN;
  END IF;
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  IF public.complement_public_trop(left(p_ip, 64), j.id) THEN
    RETURN QUERY SELECT 'limite'::text, NULL::timestamptz; RETURN;
  END IF;
  -- fermé PAR UNE RÉPONSE (553, 560 : le jeton se ferme dans la transaction qui l'enregistre) : la réponse est bien là, à cette date
  IF j.id IS NOT NULL AND j.ferme_le IS NOT NULL AND j.ferme_motif = 'reponse' THEN
    RETURN QUERY SELECT 'deja_recu'::text, j.ferme_le; RETURN;
  END IF;
  RETURN QUERY SELECT 'invalide'::text, NULL::timestamptz;
END $$;
REVOKE ALL ON FUNCTION complement_public_statut(bytea, text) FROM PUBLIC;

CREATE TABLE IF NOT EXISTS location_complement_contact (
  id         bigserial   PRIMARY KEY,
  telephone  text        CHECK (telephone IS NULL OR (length(telephone) BETWEEN 4 AND 40 AND telephone ~ '^[0-9 +().-]+$')),
  email      text        CHECK (email IS NULL OR (length(email) <= 254 AND email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  pose_le    timestamptz NOT NULL DEFAULT now(),
  pose_par   text        NOT NULL CHECK (btrim(pose_par) <> '' AND length(pose_par) <= 200)
);
COMMENT ON TABLE location_complement_contact IS
  'Coordonnées de la gestion affichées au propriétaire (page du complément, en cas d''incident) — ajout seul, la dernière ligne vaut (migration 561).';
CREATE OR REPLACE FUNCTION location_complement_contact_immuable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% : table en ajout seul (migration 561) — rien ne se modifie ni ne s''efface', TG_TABLE_NAME;
END $$;
DROP TRIGGER IF EXISTS location_complement_contact_ajout_seul ON location_complement_contact;
CREATE TRIGGER location_complement_contact_ajout_seul BEFORE UPDATE OR DELETE ON location_complement_contact
  FOR EACH ROW EXECUTE FUNCTION location_complement_contact_immuable();
DROP TRIGGER IF EXISTS location_complement_contact_no_truncate ON location_complement_contact;
CREATE TRIGGER location_complement_contact_no_truncate BEFORE TRUNCATE ON location_complement_contact
  FOR EACH STATEMENT EXECUTE FUNCTION location_complement_contact_immuable();
REVOKE ALL ON FUNCTION location_complement_contact_immuable() FROM PUBLIC;

CREATE OR REPLACE FUNCTION complement_public_contact()
  RETURNS TABLE (telephone text, email text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.telephone,
         coalesce(c.email, (SELECT nullif(btrim(g.adresse_gestion), '') FROM public.gestion_config g WHERE g.id = 1))
    FROM (SELECT 1) AS x
    LEFT JOIN LATERAL (SELECT k.telephone, k.email FROM public.location_complement_contact k ORDER BY k.id DESC LIMIT 1) AS c ON true
$$;
REVOKE ALL ON FUNCTION complement_public_contact() FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_journaliser(bytea, text, text, text, text) TO svav_complement';
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_statut(bytea, text) TO svav_complement';
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_contact() TO svav_complement';
  END IF;
END $$;

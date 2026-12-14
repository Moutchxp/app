-- 559_location_complement_pieces.sql — 🔴🔴 LES PIÈCES JOINTES DU « COMPLÉMENT PROPRIÉTAIRE » (Arno, 14/12/2026 — « migration 559 acceptée »).
-- « Il faut aussi pouvoir demander depuis ce service la date de la dernière AGO et pouvoir, s'il le souhaite, joindre le fichier AGO via le formulaire ; il
-- faut faire la même chose pour les taxes foncières, la PNO et les attestations d'entretien diverses. Ces pièces jointes doivent être classées d'office dans le
-- cloud, à leur place respective et à leur année respective. »
--
-- CE QUE FAIT CETTE MIGRATION, ET RIEN DE PLUS — trois AJOUTS, aucune ligne existante lue, écrite ni déplacée :
--   ① `location_complement_piece` : une ligne par fichier reçu du propriétaire (l'information qu'il accompagne, son nom, son type, sa taille, son empreinte,
--      sa CLÉ DE STOCKAGE). 🔴 LE FICHIER N'EST JAMAIS EN BASE : il est sur le stockage objet (S3), la base ne garde que sa clé. Table IMMUABLE (ni
--      modification ni effacement) ;
--   ② `location_complement_piece_rangement` : le journal, EN AJOUT SEUL, de son rangement dans le Drive à la VALIDATION par un collaborateur (jamais à la
--      réception) — rangée (dossier, nom, lien), en échec (motif), refusée avec sa valeur. L'état d'une pièce = sa dernière ligne ;
--   ③ `complement_public_deposer_pieces` : le dépôt d'une réponse AVEC ses pièces par le rôle public (`svav_complement`), SECURITY DEFINER comme la 553 —
--      le jeton revérifié, chaque valeur et chaque pièce pour une information DEMANDÉE qui accepte une pièce, 10 pièces au plus, PDF / JPG / PNG, 20 Mo au
--      plus, une clé de stockage de la forme attendue ; la réponse et ses pièces entrent ENSEMBLE, ou rien.
--
-- ⚠️ SANS ELLE, tout fonctionne comme avant : le formulaire du propriétaire ne propose aucun fichier (le code sonde la table), la réponse part comme
--    aujourd'hui. Ordre de mise en production : la migration, puis le code. Le rôle public n'a AUCUN droit sur les tables (seulement EXECUTE sur la fonction).
-- IDEMPOTENTE (IF NOT EXISTS, CREATE OR REPLACE, DROP TRIGGER IF EXISTS). Pas de BEGIN/COMMIT (l'outil l'enveloppe).

CREATE TABLE IF NOT EXISTS location_complement_piece (
  id            bigserial   PRIMARY KEY,
  demande_id    bigint      NOT NULL REFERENCES location_complement_demande(id),
  reponse_id    bigint      NOT NULL REFERENCES location_complement_reponse(id),
  cle           text        NOT NULL CHECK (cle ~ '^[a-zA-Z0-9_]{1,64}$'),
  nom           text        NOT NULL CHECK (btrim(nom) <> '' AND length(nom) <= 200),
  type_mime     text        NOT NULL CHECK (type_mime IN ('application/pdf', 'image/jpeg', 'image/png')),
  taille        integer     NOT NULL CHECK (taille BETWEEN 1 AND 20971520),
  empreinte     text        NOT NULL CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  cle_stockage  text        NOT NULL CHECK (cle_stockage ~ '^location/complements/entrantes/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png)$'),
  recu_le       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS location_complement_piece_demande ON location_complement_piece (demande_id, cle);
CREATE INDEX IF NOT EXISTS location_complement_piece_reponse ON location_complement_piece (reponse_id);
COMMENT ON TABLE location_complement_piece IS
  'Fichiers joints par le propriétaire au complément (le fichier est sur le stockage objet, jamais en base) — immuable (migration 559).';

CREATE TABLE IF NOT EXISTS location_complement_piece_rangement (
  id              bigserial   PRIMARY KEY,
  piece_id        bigint      NOT NULL REFERENCES location_complement_piece(id),
  le              timestamptz NOT NULL DEFAULT now(),
  etat            text        NOT NULL CHECK (etat IN ('rangee', 'echec', 'refusee')),
  chemin          text        CHECK (chemin IS NULL OR length(chemin) <= 500),
  nom_drive       text        CHECK (nom_drive IS NULL OR length(nom_drive) <= 250),
  lien            text        CHECK (lien IS NULL OR length(lien) <= 500),
  motif           text        CHECK (motif IS NULL OR length(motif) <= 500),
  auteur_id       bigint,
  auteur_libelle  text        NOT NULL CHECK (btrim(auteur_libelle) <> '')
);
CREATE INDEX IF NOT EXISTS location_complement_piece_rangement_piece ON location_complement_piece_rangement (piece_id, le DESC);
COMMENT ON TABLE location_complement_piece_rangement IS
  'Rangement dans le Drive des pièces du complément, à la validation (rangée, échec, refusée) — ajout seul (migration 559).';

CREATE OR REPLACE FUNCTION location_complement_piece_immuable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% : table en ajout seul (migration 559) — rien ne se modifie ni ne s''efface', TG_TABLE_NAME;
END $$;
DROP TRIGGER IF EXISTS location_complement_piece_immuable ON location_complement_piece;
CREATE TRIGGER location_complement_piece_immuable BEFORE UPDATE OR DELETE ON location_complement_piece
  FOR EACH ROW EXECUTE FUNCTION location_complement_piece_immuable();
DROP TRIGGER IF EXISTS location_complement_piece_no_truncate ON location_complement_piece;
CREATE TRIGGER location_complement_piece_no_truncate BEFORE TRUNCATE ON location_complement_piece
  FOR EACH STATEMENT EXECUTE FUNCTION location_complement_piece_immuable();
DROP TRIGGER IF EXISTS location_complement_piece_rangement_immuable ON location_complement_piece_rangement;
CREATE TRIGGER location_complement_piece_rangement_immuable BEFORE UPDATE OR DELETE ON location_complement_piece_rangement
  FOR EACH ROW EXECUTE FUNCTION location_complement_piece_immuable();
DROP TRIGGER IF EXISTS location_complement_piece_rangement_no_truncate ON location_complement_piece_rangement;
CREATE TRIGGER location_complement_piece_rangement_no_truncate BEFORE TRUNCATE ON location_complement_piece_rangement
  FOR EACH STATEMENT EXECUTE FUNCTION location_complement_piece_immuable();
REVOKE ALL ON FUNCTION location_complement_piece_immuable() FROM PUBLIC;

-- ══ LE DÉPÔT D'UNE RÉPONSE AVEC SES PIÈCES (rôle public ; SECURITY DEFINER, search_path figé, tout nom qualifié — la règle de la 553) ═════════════════
-- Rend 'ok', 'invalide' (jeton) ou 'refus' (forme, clé, pièce). Les fichiers sont DÉJÀ sur le stockage (clé non énumérable) ; ici, leurs seules métadonnées.
CREATE OR REPLACE FUNCTION complement_public_deposer_pieces(p_empreinte bytea, p_valeurs jsonb, p_commentaire text, p_pieces jsonb, p_ip text, p_agent text)
  RETURNS text
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
  d public.location_complement_demande%ROWTYPE;
  v_ip text := left(p_ip, 64);
  v_agent text := left(p_agent, 300);
  v_intrus text[];
  v_rep bigint;
  p jsonb;
BEGIN
  IF p_empreinte IS NULL OR length(p_empreinte) <> 32 THEN
    IF NOT public.complement_public_trop(v_ip, NULL) THEN
      INSERT INTO public.location_complement_journal (evenement, resultat, ip, agent) VALUES ('envoi', 'invalide', v_ip, v_agent);
    END IF;
    RETURN 'invalide';
  END IF;
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte FOR UPDATE;
  IF public.complement_public_trop(v_ip, j.id) THEN
    RETURN 'invalide';
  END IF;
  IF j.id IS NOT NULL THEN SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id; END IF;
  IF j.id IS NULL OR j.ferme_le IS NOT NULL OR j.expire_le <= now() OR NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN
    INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent)
      VALUES (CASE WHEN j.id IS NULL THEN NULL ELSE j.demande_id END, j.id, 'envoi', 'invalide', v_ip, v_agent);
    RETURN 'invalide';
  END IF;
  IF p_valeurs IS NULL OR jsonb_typeof(p_valeurs) <> 'object' OR length(p_valeurs::text) > 32000
     OR (p_commentaire IS NOT NULL AND length(p_commentaire) > 4000)
     OR p_pieces IS NULL OR jsonb_typeof(p_pieces) <> 'array' OR jsonb_array_length(p_pieces) < 1 OR jsonb_array_length(p_pieces) > 10 THEN
    INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent) VALUES (j.demande_id, j.id, 'envoi', 'refus_forme', v_ip, v_agent);
    RETURN 'refus';
  END IF;
  SELECT array_agg(k) INTO v_intrus FROM jsonb_object_keys(p_valeurs) AS k WHERE NOT (k = ANY (d.champs));
  IF v_intrus IS NOT NULL THEN
    INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent, detail)
      VALUES (j.demande_id, j.id, 'envoi', 'refus_champ', v_ip, v_agent, jsonb_build_object('cles', (SELECT jsonb_agg(left(x, 40)) FROM unnest(v_intrus[1:20]) AS x)));
    RETURN 'refus';
  END IF;
  -- chaque pièce : pour une information DEMANDÉE qui accepte une pièce ; PDF, JPG ou PNG ; 20 Mo au plus ; une clé de stockage de la forme attendue
  FOR p IN SELECT x FROM jsonb_array_elements(p_pieces) AS x LOOP
    IF jsonb_typeof(p) <> 'object'
       OR NOT coalesce((p->>'cle') = ANY (d.champs), false)
       OR NOT ((p->>'cle') IN ('derniereAg', 'taxeFonciereMontant', 'pnoDateAnniversaire')
               OR (p->>'cle') ~ '^entretien_[0-9]{1,15}_(chaudiere|ramonage|a_[a-z0-9_]{1,30})$')
       OR btrim(coalesce(p->>'nom', '')) = '' OR length(p->>'nom') > 200
       OR coalesce(p->>'type', '') NOT IN ('application/pdf', 'image/jpeg', 'image/png')
       OR coalesce(p->>'taille', '') !~ '^[0-9]{1,9}$' OR (p->>'taille')::bigint < 1 OR (p->>'taille')::bigint > 20971520
       OR coalesce(p->>'empreinte', '') !~ '^[0-9a-f]{64}$'
       OR coalesce(p->>'cle_stockage', '') !~ '^location/complements/entrantes/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png)$' THEN
      INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent) VALUES (j.demande_id, j.id, 'envoi', 'refus_piece', v_ip, v_agent);
      RETURN 'refus';
    END IF;
  END LOOP;
  INSERT INTO public.location_complement_reponse (demande_id, jeton_id, sorte, valeurs, commentaire, ip, agent)
    VALUES (j.demande_id, j.id, 'reponse', p_valeurs, NULLIF(btrim(p_commentaire), ''), v_ip, v_agent) RETURNING id INTO v_rep;
  INSERT INTO public.location_complement_piece (demande_id, reponse_id, cle, nom, type_mime, taille, empreinte, cle_stockage)
    SELECT j.demande_id, v_rep, x->>'cle', btrim(x->>'nom'), x->>'type', (x->>'taille')::integer, x->>'empreinte', x->>'cle_stockage'
      FROM jsonb_array_elements(p_pieces) AS x;
  -- comme la 553 : une seule réponse, jamais un rejeu par un ancien mail
  UPDATE public.location_complement_jeton SET ferme_le = now(), ferme_motif = 'reponse' WHERE demande_id = j.demande_id AND ferme_le IS NULL;
  INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent, detail)
    VALUES (j.demande_id, j.id, 'envoi', 'ok', v_ip, v_agent, jsonb_build_object('pieces', jsonb_array_length(p_pieces)));
  RETURN 'ok';
END $$;
REVOKE ALL ON FUNCTION complement_public_deposer_pieces(bytea, jsonb, text, jsonb, text, text) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_deposer_pieces(bytea, jsonb, text, jsonb, text, text) TO svav_complement';
  END IF;
END $$;

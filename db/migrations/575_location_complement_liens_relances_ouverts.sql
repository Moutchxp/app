-- 575_location_complement_liens_relances_ouverts.sql — 🔴🔴 LES LIENS DES MAILS PRÉCÉDENTS RESTENT OUVERTS ; LA PREMIÈRE RÉPONSE LES FERME TOUS (Arno, 17/12/2026).
-- Arno : « il faudrait le rendre inopérant à partir du moment où il a été utilisé » ; décision du soir : à une relance (ou « Redemander »), les liens des mails
-- précédents RESTENT OUVERTS — plus de page « lien remplacé » ; la première réponse du propriétaire, par n'importe lequel de ses liens, les ferme tous.
-- Le code ne ferme plus le lien précédent à la relance. Jusqu'ici, il le fermait (`ferme_motif = 'remplace'`) : ces liens-là, déjà envoyés, redeviennent
-- valables ICI — SANS qu'aucune ligne soit réécrite (on ne réécrit jamais l'historique) : un lien « remplacé » est tenu pour OUVERT tant qu'aucune réponse
-- du propriétaire n'est arrivée depuis son remplacement ; une réponse arrivée depuis (par un autre lien) l'a fermé — sa page est alors celle du lien qui a
-- servi, à la date de cette réponse.
--
-- CE QUE FAIT CETTE MIGRATION (aucune table ni colonne créée ou modifiée ; aucune ligne lue pour être modifiée, déplacée ni effacée) :
--   1. complement_public_lien_ouvert(ferme_le, ferme_motif, demande) : la règle, en un seul endroit (fonction interne : PUBLIC n'y a pas accès, les fonctions de
--      la page l'appellent sous leur propre identité) ;
--   2. les MÊMES sept fonctions de la page publique (signatures, retours, contrôles, limite de débit, journal, droits — telles que la 574 les a laissées), qui
--      appellent cette règle au lieu de « ferme_le IS NULL » ; complement_public_statut ne rend plus « remplace » (un lien remplacé est ouvert, « déjà reçu »
--      ou « close », selon la suite) ;
--   3. UNE SEULE RÉPONSE PAR DEMANDE, quel que soit le lien : les deux fonctions de dépôt verrouillent la demande D'ABORD (le même ordre que les gestes de
--      l'agence : la demande, puis ses liens), puis relisent le lien à jour — deux envois simultanés par deux liens différents ne passent jamais tous les deux.
-- La réponse ferme toujours tous les liens encore ouverts de la demande (« reponse »), dans la transaction qui l'enregistre (553, 560, 574 : inchangé).
-- Sans elle, le code tourne : les nouvelles relances ne ferment plus rien (plusieurs liens ouverts, la première réponse les ferme tous) ; seuls les liens
-- déjà « remplacés » restent fermés. Ordre de mise en production : 574, 575, puis le code.
-- IDEMPOTENTE (CREATE OR REPLACE ; droits reposés à l'identique). Pas de BEGIN/COMMIT (l'outil l'enveloppe).

-- ══ 1. La règle : un lien est-il encore OUVERT ? ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION complement_public_lien_ouvert(p_ferme_le timestamptz, p_ferme_motif text, p_demande bigint) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_ferme_le IS NULL
      OR (p_ferme_motif = 'remplace' AND NOT EXISTS (SELECT 1 FROM public.location_complement_reponse r
            WHERE r.demande_id = p_demande AND r.sorte = 'reponse' AND r.recu_le > p_ferme_le))
$$;
REVOKE ALL ON FUNCTION complement_public_lien_ouvert(timestamptz, text, bigint) FROM PUBLIC;

-- ══ 2. Lire la demande par l'empreinte du jeton (553, 574) ═══════════════════════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION complement_public_lire(p_empreinte bytea, p_pour text, p_ip text, p_agent text)
  RETURNS TABLE (etat text, adresse text, prenom text, nom text, champs text[], civilite text, famille text)
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
  d public.location_complement_demande%ROWTYPE;
  v_ip text := left(p_ip, 64);
  v_agent text := left(p_agent, 300);
  v_etat text;
  v_evt text := CASE WHEN p_pour IN ('lecture_envoi', 'lecture_arret', 'lecture_adresse') THEN p_pour ELSE 'ouverture' END;
BEGIN
  IF p_empreinte IS NULL OR length(p_empreinte) <> 32 THEN
    IF NOT public.complement_public_trop(v_ip, NULL) THEN
      INSERT INTO public.location_complement_journal (evenement, resultat, ip, agent) VALUES (v_evt, 'invalide', v_ip, v_agent);
    END IF;
    RETURN QUERY SELECT 'invalide'::text, NULL::text, NULL::text, NULL::text, NULL::text[], NULL::text, NULL::text; RETURN;
  END IF;
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  IF public.complement_public_trop(v_ip, j.id) THEN
    v_etat := 'limite';
  ELSIF j.id IS NULL THEN
    v_etat := 'invalide';
  ELSE
    SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id;
    -- (574) aucune échéance ; (575) un lien « remplacé » par une relance reste ouvert tant qu'aucune réponse n'est arrivée depuis
    IF public.complement_public_lien_ouvert(j.ferme_le, j.ferme_motif, j.demande_id)
       AND (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN v_etat := 'ok'; ELSE v_etat := 'invalide'; END IF;
  END IF;
  IF v_etat <> 'limite' THEN
    INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent)
      VALUES (CASE WHEN j.id IS NULL THEN NULL ELSE j.demande_id END, j.id, v_evt, v_etat, v_ip, v_agent);
  END IF;
  IF v_etat = 'ok' THEN
    RETURN QUERY SELECT 'ok'::text, d.public_adresse, d.public_prenom, d.public_nom, d.champs, d.public_civilite, d.public_famille;
  ELSE
    RETURN QUERY SELECT 'invalide'::text, NULL::text, NULL::text, NULL::text, NULL::text[], NULL::text, NULL::text;
  END IF;
END $$;

-- ══ 3. Déposer la réponse (ou l'arrêt des rappels) (553, 574) : la demande verrouillée d'abord, le lien relu à jour ═══════════════════════════════════════
CREATE OR REPLACE FUNCTION complement_public_deposer(p_empreinte bytea, p_sorte text, p_valeurs jsonb, p_commentaire text, p_ip text, p_agent text)
  RETURNS text
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
  d public.location_complement_demande%ROWTYPE;
  v_ip text := left(p_ip, 64);
  v_agent text := left(p_agent, 300);
  v_intrus text[];
  v_evt text := CASE WHEN p_sorte = 'arret' THEN 'arret' ELSE 'envoi' END;
BEGIN
  IF p_empreinte IS NULL OR length(p_empreinte) <> 32 OR p_sorte IS NULL OR p_sorte NOT IN ('reponse', 'arret') THEN
    IF NOT public.complement_public_trop(v_ip, NULL) THEN
      INSERT INTO public.location_complement_journal (evenement, resultat, ip, agent) VALUES (v_evt, 'invalide', v_ip, v_agent);
    END IF;
    RETURN 'invalide';
  END IF;
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  IF public.complement_public_trop(v_ip, j.id) THEN
    RETURN 'invalide';
  END IF;
  IF j.id IS NOT NULL THEN
    -- (575) une seule réponse par demande, quel que soit le lien : la demande D'ABORD (l'ordre des gestes de l'agence), puis le lien, relu à jour
    SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id FOR UPDATE;
    SELECT * INTO j FROM public.location_complement_jeton WHERE id = j.id FOR UPDATE;
  END IF;
  IF j.id IS NULL OR NOT public.complement_public_lien_ouvert(j.ferme_le, j.ferme_motif, j.demande_id)
     OR NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN
    INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent)
      VALUES (CASE WHEN j.id IS NULL THEN NULL ELSE j.demande_id END, j.id, v_evt, 'invalide', v_ip, v_agent);
    RETURN 'invalide';
  END IF;
  IF p_sorte = 'reponse' THEN
    IF p_valeurs IS NULL OR jsonb_typeof(p_valeurs) <> 'object' OR length(p_valeurs::text) > 32000
       OR (p_commentaire IS NOT NULL AND length(p_commentaire) > 4000) THEN
      INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent)
        VALUES (j.demande_id, j.id, 'envoi', 'refus_forme', v_ip, v_agent);
      RETURN 'refus';
    END IF;
    SELECT array_agg(k) INTO v_intrus FROM jsonb_object_keys(p_valeurs) AS k WHERE NOT (k = ANY (d.champs));
    IF v_intrus IS NOT NULL THEN
      INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent, detail)
        VALUES (j.demande_id, j.id, 'envoi', 'refus_champ', v_ip, v_agent,
                jsonb_build_object('cles', (SELECT jsonb_agg(left(x, 40)) FROM unnest(v_intrus[1:20]) AS x)));
      RETURN 'refus';
    END IF;
  END IF;
  INSERT INTO public.location_complement_reponse (demande_id, jeton_id, sorte, valeurs, commentaire, ip, agent)
    VALUES (j.demande_id, j.id, p_sorte, CASE WHEN p_sorte = 'reponse' THEN p_valeurs ELSE '{}'::jsonb END,
            CASE WHEN p_sorte = 'reponse' THEN NULLIF(btrim(p_commentaire), '') END, v_ip, v_agent);
  -- TOUS les liens encore ouverts de la demande se ferment (chaque relance porte le sien) : une seule réponse, jamais un rejeu par un ancien mail ; un lien
  -- « remplacé » d'avant la 575 n'est pas réécrit : la réponse, arrivée après son remplacement, le ferme (complement_public_lien_ouvert).
  -- L'ARRÊT DES RAPPELS ne ferme rien : le lien de saisie reste valable.
  IF p_sorte = 'reponse' THEN
    UPDATE public.location_complement_jeton SET ferme_le = now(), ferme_motif = 'reponse'
      WHERE demande_id = j.demande_id AND ferme_le IS NULL;
  END IF;
  INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent)
    VALUES (j.demande_id, j.id, v_evt, 'ok', v_ip, v_agent);
  RETURN 'ok';
END $$;

-- ══ 4. « Ne plus recevoir ces rappels » : les rubriques ENCORE MANQUANTES (553, 574) ═════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION complement_public_manquants(p_empreinte bytea)
  RETURNS text[]
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
  d public.location_complement_demande%ROWTYPE;
  r text[];
BEGIN
  IF p_empreinte IS NULL OR length(p_empreinte) <> 32 THEN RETURN NULL; END IF;
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  IF j.id IS NULL OR NOT public.complement_public_lien_ouvert(j.ferme_le, j.ferme_motif, j.demande_id) THEN RETURN NULL; END IF;
  SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id;
  IF NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN RETURN NULL; END IF;
  SELECT coalesce(array_agg(k ORDER BY o), ARRAY[]::text[]) INTO r FROM unnest(d.champs) WITH ORDINALITY AS u(k, o)
   WHERE NOT EXISTS (SELECT 1 FROM public.location_complement_champ c WHERE c.demande_id = d.id AND c.cle = u.k AND c.etat IN ('recu', 'propose', 'rempli_agence', 'retire'));
  RETURN r;
END $$;

-- ══ 5. Déposer la réponse AVEC ses pièces (560, 574) : la même liste des pièces admises ; la demande verrouillée d'abord, le lien relu à jour ═══════════════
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
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  IF public.complement_public_trop(v_ip, j.id) THEN
    RETURN 'invalide';
  END IF;
  IF j.id IS NOT NULL THEN
    -- (575) une seule réponse par demande, quel que soit le lien : la demande D'ABORD (l'ordre des gestes de l'agence), puis le lien, relu à jour
    SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id FOR UPDATE;
    SELECT * INTO j FROM public.location_complement_jeton WHERE id = j.id FOR UPDATE;
  END IF;
  IF j.id IS NULL OR NOT public.complement_public_lien_ouvert(j.ferme_le, j.ferme_motif, j.demande_id)
     OR NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN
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
       OR NOT ((p->>'cle') IN ('derniereAg', 'agoDerniere', 'agoProchaine', 'taxeFonciereMontant', 'pnoDateAnniversaire', 'decompteAgo')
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

-- ══ 6. L'état d'un lien qui n'ouvre plus le formulaire (563, 574) : 'deja_recu', 'close', 'limite', 'invalide' — plus jamais 'remplace' (ni 'expire') ══════
CREATE OR REPLACE FUNCTION complement_public_statut(p_empreinte bytea, p_ip text)
  RETURNS TABLE (etat text, recu_le timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
  d public.location_complement_demande%ROWTYPE;
  v_recu timestamptz;
BEGIN
  IF p_empreinte IS NULL OR length(p_empreinte) <> 32 THEN
    RETURN QUERY SELECT 'invalide'::text, NULL::timestamptz; RETURN;
  END IF;
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  IF public.complement_public_trop(left(p_ip, 64), j.id) THEN
    RETURN QUERY SELECT 'limite'::text, NULL::timestamptz; RETURN;
  END IF;
  IF j.id IS NULL THEN
    RETURN QUERY SELECT 'invalide'::text, NULL::timestamptz; RETURN;
  END IF;
  -- fermé par une RÉPONSE (553, 560, 574 : dans la transaction qui l'enregistre), ou par la clôture de la demande
  IF j.ferme_le IS NOT NULL AND j.ferme_motif IS DISTINCT FROM 'remplace' THEN
    RETURN QUERY SELECT (CASE j.ferme_motif WHEN 'reponse' THEN 'deja_recu' ELSE 'close' END)::text, j.ferme_le; RETURN;
  END IF;
  -- (575) un lien « remplacé » d'avant : une réponse arrivée depuis, par un autre lien, l'a fermé — la page du lien qui a servi, à la date de cette réponse
  IF j.ferme_motif = 'remplace' THEN
    SELECT min(r.recu_le) INTO v_recu FROM public.location_complement_reponse r
      WHERE r.demande_id = j.demande_id AND r.sorte = 'reponse' AND r.recu_le > j.ferme_le;
    IF v_recu IS NOT NULL THEN
      RETURN QUERY SELECT 'deja_recu'::text, v_recu; RETURN;
    END IF;
  END IF;
  -- ouvert, mais sa demande ne reçoit plus de réponse (la même règle que complement_public_lire)
  SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id;
  IF d.id IS NOT NULL AND NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN
    RETURN QUERY SELECT 'close'::text, coalesce(d.clos_le, now()); RETURN;
  END IF;
  RETURN QUERY SELECT 'invalide'::text, NULL::timestamptz;
END $$;

-- ══ 7. Les dates d'AGO connues, pré-remplies (565, 574) ══════════════════════════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION complement_public_valeurs(p_empreinte bytea)
  RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
  d public.location_complement_demande%ROWTYPE;
BEGIN
  IF p_empreinte IS NULL OR length(p_empreinte) <> 32 THEN RETURN NULL; END IF;
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  IF j.id IS NULL OR NOT public.complement_public_lien_ouvert(j.ferme_le, j.ferme_motif, j.demande_id) THEN RETURN NULL; END IF;
  SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id;
  IF NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN RETURN NULL; END IF;
  RETURN d.public_valeurs;
END $$;

-- ══ 8. Le bien identifié (567, 574) ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION complement_public_bien(p_empreinte bytea)
  RETURNS text
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
  d public.location_complement_demande%ROWTYPE;
BEGIN
  IF p_empreinte IS NULL OR length(p_empreinte) <> 32 THEN RETURN NULL; END IF;
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  IF j.id IS NULL OR NOT public.complement_public_lien_ouvert(j.ferme_le, j.ferme_motif, j.demande_id) THEN RETURN NULL; END IF;
  SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id;
  IF NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN RETURN NULL; END IF;
  RETURN d.public_bien;
END $$;

-- ══ Les droits, reposés à l'identique (553, 560, 563, 565, 567, 574) ; la règle (1) reste interne ════════════════════════════════════════════════════════
REVOKE ALL ON FUNCTION complement_public_lire(bytea, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION complement_public_deposer(bytea, text, jsonb, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION complement_public_manquants(bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION complement_public_deposer_pieces(bytea, jsonb, text, jsonb, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION complement_public_statut(bytea, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION complement_public_valeurs(bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION complement_public_bien(bytea) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_lire(bytea, text, text, text) TO svav_complement';
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_deposer(bytea, text, jsonb, text, text, text) TO svav_complement';
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_manquants(bytea) TO svav_complement';
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_deposer_pieces(bytea, jsonb, text, jsonb, text, text) TO svav_complement';
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_statut(bytea, text) TO svav_complement';
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_valeurs(bytea) TO svav_complement';
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_bien(bytea) TO svav_complement';
  END IF;
END $$;

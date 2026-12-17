-- 574_location_complement_lien_sans_duree.sql — 🔴🔴 LE LIEN DU COMPLÉMENT PROPRIÉTAIRE N'A PLUS DE DURÉE DE VIE (Arno, 17/12/2026).
-- Arno : « il ne faudrait pas de durée limite de vie du lien ». Le lien reste valable tant que le propriétaire n'a pas cliqué « Envoyer » ; dès l'envoi, il ne
-- permet plus aucune modification. Le jeton reste fort (256 bits ; la base n'en garde que l'empreinte SHA-256) et à usage unique : la réponse ferme TOUS les
-- liens de la demande, dans la transaction qui l'enregistre (553, 560 : inchangé ici). Jusqu'ici, chaque lien expirait 30 jours après son mail (`expire_le`,
-- posé par le code) et les fonctions de la page publique le refusaient ensuite (« Ce lien n'est plus valide »).
--
-- CE QUE FAIT CETTE MIGRATION (aucune table ni colonne créée ou modifiée ; aucune ligne lue pour être modifiée, déplacée ni effacée) :
--   les MÊMES sept fonctions de la page publique (signatures, retours, contrôles, limite de débit, journal, droits) — complement_public_lire,
--   complement_public_deposer, complement_public_manquants (553), complement_public_deposer_pieces (560), complement_public_statut (563),
--   complement_public_valeurs (565), complement_public_bien (567) — SANS la condition d'échéance : un lien n'est plus jamais refusé pour sa date, et
--   complement_public_statut ne rend plus 'expire'. Les liens DÉJÀ envoyés (posés à 30 jours) en profitent aussitôt, sans qu'aucune ligne soit réécrite.
--   Un commentaire sur la colonne `expire_le` (gardée telle quelle, NOT NULL) : elle n'est plus lue ; le code y pose 'infinity'.
-- Ce qui ferme toujours un lien : la réponse du propriétaire (« reponse »), une relance qui en envoie un plus récent (« remplace »), la clôture de la demande par
-- l'agence ou par ses règles automatiques (« classee », « completee », « arretee ») — docs/COMPLEMENT_PROPRIETAIRE.md § 3.2.
-- Sans elle, le code tourne : les liens qu'il crée portent 'infinity' (jamais échus, même pour les fonctions d'avant) ; seuls les liens d'avant gardent leur
-- échéance de 30 jours. Ordre de mise en production : la migration, puis le code.
-- IDEMPOTENTE (CREATE OR REPLACE ; droits reposés à l'identique). Pas de BEGIN/COMMIT (l'outil l'enveloppe).

-- ══ 1. Lire la demande par l'empreinte du jeton (553) : l'instantané public et les clés demandées, si le jeton est ouvert et sa demande en cours ═════════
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
    -- (574) plus aucune échéance : un lien ouvert sert tant que sa demande est en cours ; les rappels arrêtés PAR LE PROPRIÉTAIRE ne le ferment pas
    IF j.ferme_le IS NULL AND (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN v_etat := 'ok'; ELSE v_etat := 'invalide'; END IF;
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

-- ══ 2. Déposer la réponse (ou l'arrêt des rappels) (553) : jeton revérifié (verrouillé), liste blanche des clés, réponse INSÉRÉE en attente, liens fermés ═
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
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte FOR UPDATE;
  IF public.complement_public_trop(v_ip, j.id) THEN
    RETURN 'invalide';
  END IF;
  IF j.id IS NOT NULL THEN SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id; END IF;
  -- (574) plus aucune échéance : seuls un lien fermé ou une demande qui n'est plus en cours refusent le dépôt
  IF j.id IS NULL OR j.ferme_le IS NOT NULL OR NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN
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
  -- TOUS les liens encore ouverts de la demande se ferment (chaque relance porte le sien) : une seule réponse, jamais un rejeu par un ancien mail.
  -- L'ARRÊT DES RAPPELS ne ferme rien : le lien de saisie reste valable.
  IF p_sorte = 'reponse' THEN
    UPDATE public.location_complement_jeton SET ferme_le = now(), ferme_motif = 'reponse'
      WHERE demande_id = j.demande_id AND ferme_le IS NULL;
  END IF;
  INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent)
    VALUES (j.demande_id, j.id, v_evt, 'ok', v_ip, v_agent);
  RETURN 'ok';
END $$;

-- ══ 3. « Ne plus recevoir ces rappels » : les rubriques ENCORE MANQUANTES (553) — les clés seulement, pour un lien ouvert dont la demande est en cours ═════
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
  IF j.id IS NULL OR j.ferme_le IS NOT NULL THEN RETURN NULL; END IF;
  SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id;
  IF NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN RETURN NULL; END IF;
  SELECT coalesce(array_agg(k ORDER BY o), ARRAY[]::text[]) INTO r FROM unnest(d.champs) WITH ORDINALITY AS u(k, o)
   WHERE NOT EXISTS (SELECT 1 FROM public.location_complement_champ c WHERE c.demande_id = d.id AND c.cle = u.k AND c.etat IN ('recu', 'propose', 'rempli_agence', 'retire'));
  RETURN r;
END $$;

-- ══ 4. Déposer la réponse AVEC ses pièces (560) : la même liste des pièces admises ; la réponse et ses pièces entrent ensemble, ou rien ══════════════════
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
  -- (574) plus aucune échéance : seuls un lien fermé ou une demande qui n'est plus en cours refusent le dépôt
  IF j.id IS NULL OR j.ferme_le IS NOT NULL OR NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN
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

-- ══ 5. L'état d'un lien qui n'ouvre plus le formulaire (563) : 'deja_recu', 'remplace', 'close', 'limite', 'invalide' — plus jamais 'expire' ══════════════
CREATE OR REPLACE FUNCTION complement_public_statut(p_empreinte bytea, p_ip text)
  RETURNS TABLE (etat text, recu_le timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
  d public.location_complement_demande%ROWTYPE;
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
  -- fermé : par une RÉPONSE (553, 560 : dans la transaction qui l'enregistre), par une RELANCE (un lien plus récent), ou par la clôture de la demande
  IF j.ferme_le IS NOT NULL THEN
    RETURN QUERY SELECT (CASE j.ferme_motif WHEN 'reponse' THEN 'deja_recu' WHEN 'remplace' THEN 'remplace' ELSE 'close' END)::text, j.ferme_le; RETURN;
  END IF;
  -- (574) plus aucune échéance : un lien ouvert dont la demande ne reçoit plus de réponse (la même règle que complement_public_lire)
  SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id;
  IF d.id IS NOT NULL AND NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN
    RETURN QUERY SELECT 'close'::text, coalesce(d.clos_le, now()); RETURN;
  END IF;
  RETURN QUERY SELECT 'invalide'::text, NULL::timestamptz;
END $$;

-- ══ 6. Les dates d'AGO connues, pré-remplies (565) — pour un lien ouvert dont la demande est en cours ═══════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION complement_public_valeurs(p_empreinte bytea)
  RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
  d public.location_complement_demande%ROWTYPE;
BEGIN
  IF p_empreinte IS NULL OR length(p_empreinte) <> 32 THEN RETURN NULL; END IF;
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  IF j.id IS NULL OR j.ferme_le IS NOT NULL THEN RETURN NULL; END IF;
  SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id;
  IF NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN RETURN NULL; END IF;
  RETURN d.public_valeurs;
END $$;

-- ══ 7. Le bien identifié (567) — pour un lien ouvert dont la demande est en cours ═════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION complement_public_bien(p_empreinte bytea)
  RETURNS text
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
  d public.location_complement_demande%ROWTYPE;
BEGIN
  IF p_empreinte IS NULL OR length(p_empreinte) <> 32 THEN RETURN NULL; END IF;
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  IF j.id IS NULL OR j.ferme_le IS NOT NULL THEN RETURN NULL; END IF;
  SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id;
  IF NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN RETURN NULL; END IF;
  RETURN d.public_bien;
END $$;

COMMENT ON COLUMN location_complement_jeton.expire_le IS
  'Plus lue depuis la migration 574 (Arno, 17/12/2026 : aucune durée de vie du lien) ; « infinity » pour les liens créés depuis, 30 jours après leur mail avant.';

-- ══ Les droits, reposés à l'identique (553, 560, 563, 565, 567) ═══════════════════════════════════════════════════════════════════════════════════════════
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

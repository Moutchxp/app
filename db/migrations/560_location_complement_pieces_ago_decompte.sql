-- 560_location_complement_pieces_ago_decompte.sql — 🔴🔴 LES PIÈCES DE L'AGO ET DU DÉCOMPTE DE CHARGES, ACCEPTÉES AU DÉPÔT (Arno, 14/12/2026).
-- Trouvé au parcours de bout en bout du lot du soir : la fonction de dépôt de la 559 garde une liste FERMÉE des informations qui acceptent une pièce
-- (« derniereAg », « taxeFonciereMontant », « pnoDateAnniversaire », les entretiens). Les rubriques nées le 14/12 — le bloc « Assemblée générale (AGO) »
-- (« agoDerniere » : le PV ; « agoProchaine » : la convocation) et le bloc « Demande de décompte de charges annuelle » (« decompteAgo » : le décompte,
-- OBLIGATOIRE quand le bloc est rempli, décision d'Arno) — étaient donc REFUSÉES par la base (« refus_piece ») : la réponse du propriétaire ne passait pas.
--
-- CE QUE FAIT CETTE MIGRATION, ET RIEN DE PLUS : la même fonction (signature, contrôles, droits inchangés), sa liste ÉLARGIE de ces trois clés. Aucune
-- table, aucune ligne lue, écrite ni déplacée. Le code s'en passe (sans elle : ces pièces restent refusées, comme avant). Ordre de mise en production : 558,
-- 559, puis 560, puis le code. IDEMPOTENTE (CREATE OR REPLACE ; droits reposés à l'identique). Pas de BEGIN/COMMIT (l'outil l'enveloppe).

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
REVOKE ALL ON FUNCTION complement_public_deposer_pieces(bytea, jsonb, text, jsonb, text, text) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_deposer_pieces(bytea, jsonb, text, jsonb, text, text) TO svav_complement';
  END IF;
END $$;

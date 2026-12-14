-- 563_location_complement_lien_ferme.sql — 🔴🔴 LE PROPRIÉTAIRE SAIT POURQUOI SON LIEN NE S'OUVRE PLUS (Arno, 15/12/2026).
-- La règle d'Arno : « Ce lien n'est plus valide » UNIQUEMENT pour un lien réellement expiré ou déjà utilisé avec succès ; une vraie erreur se dit clairement
-- (« Vos informations n'ont pas pu être transmises au service gestion », nous contacter ou demander un nouveau lien). Le 14/12 à 22h11:20 (production,
-- demande n° 1), le propriétaire a envoyé sa réponse sur un lien que la minuterie venait de fermer (« completee », à 22h11:07) : il a vu « Ce lien n'est
-- plus valide », et personne n'a été prévenu. La cause de cette fermeture est corrigée à part (le décompte n'est plus tenu pour obtenu) ; ici, ce que voit
-- le propriétaire quand un lien a été fermé AUTREMENT que par sa réponse — et le signalement d'un envoi perdu.
--
-- CE QUE FAIT CETTE MIGRATION (additive ; aucune ligne lue pour être modifiée, déplacée ni effacée) :
--   1. complement_public_statut(p_empreinte, p_ip) : la MÊME fonction (signature, droits), qui distingue désormais — 'deja_recu' (fermé par une réponse :
--      inchangé), 'remplace' (un lien plus récent a été envoyé : une relance), 'close' (la demande a été close : arrêtée, classée ou complétée par le service
--      gestion), 'expire' (son échéance est passée), 'limite' (inchangé), 'invalide' (inconnu ou illisible). La seconde colonne garde son nom (`recu_le`,
--      561) et donne la date de l'état : réception, fermeture ou échéance. Ne lit que le jeton et sa demande ; n'écrit rien.
--   2. complement_public_journaliser : la MÊME fonction (signature, droits, garde de limite), sa liste fermée élargie aux envois sur un lien fermé autrement
--      que par une réponse : echec_close, echec_remplace, echec_expire (la réponse n'est pas enregistrée : signalée à gestion@ comme les autres échecs).
-- Le jeton n'est toujours consommé QU'AVEC la réponse et ses pièces (553, 560 : inchangées).
-- IDEMPOTENTE (CREATE OR REPLACE, droits reposés à l'identique). Pas de BEGIN/COMMIT (l'outil l'enveloppe).

CREATE OR REPLACE FUNCTION complement_public_journaliser(p_empreinte bytea, p_evenement text, p_resultat text, p_ip text, p_agent text)
  RETURNS void
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
BEGIN
  IF p_evenement NOT IN ('ouverture', 'envoi', 'arret') OR p_resultat NOT IN ('refus_csrf', 'refus_robot', 'refus_forme', 'refus_taille', 'refus_champ', 'refus_valeur', 'invalide',
       'echec_forme', 'echec_origine', 'echec_champ', 'echec_piece', 'echec_stockage', 'echec_depot', 'echec_inattendu',
       'echec_close', 'echec_remplace', 'echec_expire') THEN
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
  IF j.expire_le <= now() THEN
    RETURN QUERY SELECT 'expire'::text, j.expire_le; RETURN;
  END IF;
  -- ouvert et à échéance, mais sa demande ne reçoit plus de réponse (la même règle que complement_public_lire, 553)
  SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id;
  IF d.id IS NOT NULL AND NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN
    RETURN QUERY SELECT 'close'::text, coalesce(d.clos_le, now()); RETURN;
  END IF;
  RETURN QUERY SELECT 'invalide'::text, NULL::timestamptz;
END $$;
REVOKE ALL ON FUNCTION complement_public_statut(bytea, text) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_journaliser(bytea, text, text, text, text) TO svav_complement';
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_statut(bytea, text) TO svav_complement';
  END IF;
END $$;

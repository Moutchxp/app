-- 565_location_complement_ago_ecart.sql — LOCATION (Arno, 15/12/2026) : COMPLÉMENT PROPRIÉTAIRE — LES DATES D'AGO PRÉ-REMPLIES, L'ÉCART SIGNALÉ.
--
-- LE BESOIN (Arno) : « si on a déjà la date de la dernière AGO, on peut la laisser afficher pour rappeler au propriétaire de quelle AGO on parle (par
-- contre si on n'a pas cette date, il faut laisser le champ sans date saisie pour l'inviter à saisir la date). Par contre si le propriétaire modifie la
-- date déjà enregistrée, il faut l'indiquer dans le compte rendu/mail retourné par le propriétaire et cela doit aussi être indiqué dans l'écran de suivi
-- […] ; on peut donc de notre côté ignorer cette date si besoin, ou la confirmer et écraser la date de l'AGO de l'année déjà enregistrée dans le système. »
--
-- CE QU'ELLE FAIT, EN AJOUT SEUL (aucune ligne existante n'est lue ni modifiée, rien n'est supprimé) :
--   ① `location_complement_demande.public_valeurs` (jsonb, facultatif) : les dates d'AGO CONNUES de la copropriété au moment où le lien part (dernière,
--      prochaine), relevées par le code de l'agence — la page du propriétaire les montre dans ses champs (pré-remplissage) ;
--   ② `complement_public_valeurs(empreinte)` (SECURITY DEFINER, rôle `svav_complement`) : ces valeurs, pour un lien VALABLE seulement (les mêmes
--      contrôles que `complement_public_manquants`) ; rien d'autre n'est rendu ;
--   ③ sur `location_complement_champ`, l'ÉCART d'une date d'AGO : la date enregistrée au moment de la réponse (`ecart_enregistree`, quand le propriétaire
--      en a donné une autre), puis la DÉCISION de l'agence (`ecart_decision` : « confirmee » — la nouvelle date remplace celle de la copropriété, l'ancienne
--      reste dans son historique des AG, en ajout seul — ou « ignoree » — la date enregistrée est gardée), qui et quand. Chaque décision est aussi au
--      journal de la demande (écrit par l'application).
-- IDEMPOTENTE. Pas de BEGIN/COMMIT : la mise à jour l'enveloppe dans UNE transaction avec son inscription.

ALTER TABLE location_complement_demande ADD COLUMN IF NOT EXISTS public_valeurs jsonb;
COMMENT ON COLUMN location_complement_demande.public_valeurs IS
  'Dates d''AGO connues de la copropriété quand le lien part (agoDerniere, agoProchaine, decompteAgo) : pré-remplissage de la page du propriétaire — migration 565.';

ALTER TABLE location_complement_champ ADD COLUMN IF NOT EXISTS ecart_enregistree date;
ALTER TABLE location_complement_champ ADD COLUMN IF NOT EXISTS ecart_decision text;
ALTER TABLE location_complement_champ ADD COLUMN IF NOT EXISTS ecart_decide_le timestamptz;
ALTER TABLE location_complement_champ ADD COLUMN IF NOT EXISTS ecart_decide_par text;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'location_complement_champ_ecart_decision_chk') THEN
    ALTER TABLE location_complement_champ ADD CONSTRAINT location_complement_champ_ecart_decision_chk
      CHECK (ecart_decision IS NULL OR (ecart_decision IN ('confirmee', 'ignoree') AND ecart_enregistree IS NOT NULL AND ecart_decide_le IS NOT NULL));
  END IF;
END $$;
COMMENT ON COLUMN location_complement_champ.ecart_enregistree IS
  'Date d''AGO enregistrée pour la copropriété quand le propriétaire en a donné une AUTRE (l''écart à trancher) — migration 565.';
COMMENT ON COLUMN location_complement_champ.ecart_decision IS
  'Décision de l''agence sur l''écart : confirmee (la date du propriétaire remplace celle de la copropriété) ou ignoree (la date enregistrée est gardée) — migration 565.';

CREATE OR REPLACE FUNCTION complement_public_valeurs(p_empreinte bytea)
  RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
  d public.location_complement_demande%ROWTYPE;
BEGIN
  IF p_empreinte IS NULL OR length(p_empreinte) <> 32 THEN RETURN NULL; END IF;
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  IF j.id IS NULL OR j.ferme_le IS NOT NULL OR j.expire_le <= now() THEN RETURN NULL; END IF;
  SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id;
  IF NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN RETURN NULL; END IF;
  RETURN d.public_valeurs;
END $$;
REVOKE ALL ON FUNCTION complement_public_valeurs(bytea) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_valeurs(bytea) TO svav_complement';
  END IF;
END $$;

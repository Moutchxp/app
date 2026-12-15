-- 567_location_complement_bien_identifie.sql — LOCATION (Arno, 15/12/2026, après-midi) : COMPLÉMENT PROPRIÉTAIRE — LE BIEN IDENTIFIÉ SUR SA PAGE.
--
-- LE BESOIN (Arno) : « Lorsque l'on indique l'adresse du bien, ajouter le type de bien, l'étage, le numéro de lot et de porte (du logement principal), les
-- annexes, le nom du locataire actuellement en place s'il y en a un (uniquement les informations dont nous disposons, ne pas inventer). »
--
-- Les mails se composent par le code de l'agence, qui lit la fiche du bien. La PAGE du propriétaire, elle, n'a que ce que la demande lui garde (son rôle ne lit
-- aucune fiche) : comme l'adresse et les dates d'AGO connues (565), le détail du bien est relevé quand le lien part et rendu pour un lien valable seulement.
--
-- CE QU'ELLE FAIT, EN AJOUT SEUL (aucune ligne existante n'est lue ni modifiée, rien n'est supprimé) :
--   ① `location_complement_demande.public_bien` (texte, facultatif) : « appartement, 3e étage, lot n° 12, porte 31 ; annexe : cave (lot n° 45) ; locataire en
--      place : … » — seulement ce que la fiche porte ; `NULL` : rien de connu (la page dit l'adresse seule, comme avant) ;
--   ② `complement_public_bien(empreinte)` (SECURITY DEFINER, rôle `svav_complement`) : ce texte, pour un lien VALABLE seulement (les contrôles de
--      `complement_public_valeurs`) ; rien d'autre n'est rendu.
-- IDEMPOTENTE. Pas de BEGIN/COMMIT : la mise à jour l'enveloppe dans UNE transaction avec son inscription.

ALTER TABLE location_complement_demande ADD COLUMN IF NOT EXISTS public_bien text;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'location_complement_demande_public_bien_chk') THEN
    ALTER TABLE location_complement_demande ADD CONSTRAINT location_complement_demande_public_bien_chk CHECK (public_bien IS NULL OR length(public_bien) <= 1000);
  END IF;
END $$;
COMMENT ON COLUMN location_complement_demande.public_bien IS
  'Le bien identifié pour la page du propriétaire (type, étage, lot, porte, annexes, locataire en place : seulement ce que la fiche porte), relevé quand le lien part — migration 567.';

CREATE OR REPLACE FUNCTION complement_public_bien(p_empreinte bytea)
  RETURNS text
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
  RETURN d.public_bien;
END $$;
REVOKE ALL ON FUNCTION complement_public_bien(bytea) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_bien(bytea) TO svav_complement';
  END IF;
END $$;

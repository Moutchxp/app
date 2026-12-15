-- 564_location_comptes_honoraires_ligne.sql — LOCATION (Arno, 15/12/2026) : LES DEUX COMPTES DES HONORAIRES D'UN DOSSIER SANS CONDITIONS D'ENTRÉE.
--
-- LE BESOIN (Arno) : « dans l'écran [Nouveau locataire › Conditions d'entrée › Honoraires d'agence], on détermine par quel compte les honoraires
-- de location arrivent dans notre société. J'aimerais que tu vérifies que la sélection soit obligatoire pour les 2 questions » ; « les dossiers
-- existants sans choix ne sont pas modifiés ni bloqués à l'affichage ; ils doivent le renseigner seulement quand on les modifie ».
--
-- LA SOURCE RESTE LES CONDITIONS D'ENTRÉE (391 : `honoraires_locataire`, `honoraires_proprietaire`, NOT NULL) : un dossier qui en a ne lit
-- JAMAIS ces colonnes, et elles ne lui sont jamais écrites. Elles ne servent qu'au dossier SANS conditions d'entrée (bail repris de WIPPIMMO,
-- ligne d'avant la 391 : 835 lignes sur 843 en recette au 15/12/2026) : ses deux choix se renseignent à l'enregistrement de son « Dossier de
-- location », sans exiger le reste des conditions.
--
-- CE QU'ELLE FAIT, EN AJOUT SEUL : deux colonnes FACULTATIVES sur `gestion_location_activite` (NULL = non renseigné), chacune limitée à
-- 'agence' (« Compte bancaire transaction ») ou 'gestion' (« Compte bancaire gestion ») — les valeurs de la 391. Aucune ligne existante n'est
-- lue ni modifiée ; aucune donnée n'est supprimée.
-- IDEMPOTENTE. Pas de BEGIN/COMMIT : la mise à jour l'enveloppe dans UNE transaction avec son inscription.

ALTER TABLE gestion_location_activite ADD COLUMN IF NOT EXISTS compte_honoraires_locataire text;
ALTER TABLE gestion_location_activite ADD COLUMN IF NOT EXISTS compte_honoraires_proprietaire text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gestion_location_activite_compte_hono_locataire_chk') THEN
    ALTER TABLE gestion_location_activite ADD CONSTRAINT gestion_location_activite_compte_hono_locataire_chk
      CHECK (compte_honoraires_locataire IS NULL OR compte_honoraires_locataire IN ('agence', 'gestion'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gestion_location_activite_compte_hono_proprietaire_chk') THEN
    ALTER TABLE gestion_location_activite ADD CONSTRAINT gestion_location_activite_compte_hono_proprietaire_chk
      CHECK (compte_honoraires_proprietaire IS NULL OR compte_honoraires_proprietaire IN ('agence', 'gestion'));
  END IF;
END $$;

COMMENT ON COLUMN gestion_location_activite.compte_honoraires_locataire IS
  'Compte sur lequel arrivent les honoraires du locataire (agence = Compte bancaire transaction, gestion = Compte bancaire gestion) — SEULEMENT pour un dossier sans conditions d''entrée (sinon : gestion_location_conditions_entree.honoraires_locataire) ; NULL = non renseigné — migration 564.';
COMMENT ON COLUMN gestion_location_activite.compte_honoraires_proprietaire IS
  'Compte sur lequel arrivent les honoraires du propriétaire (agence = Compte bancaire transaction, gestion = Compte bancaire gestion) — SEULEMENT pour un dossier sans conditions d''entrée (sinon : gestion_location_conditions_entree.honoraires_proprietaire) ; NULL = non renseigné — migration 564.';

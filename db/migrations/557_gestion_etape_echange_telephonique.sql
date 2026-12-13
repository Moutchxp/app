-- 557_gestion_etape_echange_telephonique.sql — 🔴🔴 LE POINT D'INFORMATION « ÉCHANGE TÉLÉPHONIQUE » (Arno, 13/12/2026).
-- « ajouter dans les choix affectables au point d'information que l'on peut ajouter à une frise d'événement le choix "Échange téléphonique".
-- Ajouter aussi la case correspondante dans la ligne de choix. »
--
-- CE QUE FAIT CETTE MIGRATION, ET RIEN DE PLUS : elle REJOUE la contrainte de type de `gestion_monga_etape` (dernière écriture : la 320) en y
-- ajoutant `echange_telephonique`. La liste est celle de la 320, MOT POUR MOT, plus une valeur : aucune n'est retirée, tout ce qu'elle acceptait
-- elle l'accepte encore. Aucune ligne n'est lue, écrite ni déplacée : on élargit une contrainte.
--
-- ⚠️ SANS ELLE, le type est proposé par l'écran mais la base refuse de l'enregistrer (« Enregistrement impossible ») ; tout le reste fonctionne.
--    Ordre de mise en production : la migration, puis le code.
-- ⚠️ SANS EFFET SI LA TABLE N'EXISTE PAS (313) : le bloc ne fait rien plutôt que d'échouer. Pas de BEGIN/COMMIT (l'outil l'enveloppe).
-- IDEMPOTENTE : la contrainte est retirée (IF EXISTS) puis reposée.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gestion_monga_etape') THEN
    ALTER TABLE gestion_monga_etape DROP CONSTRAINT IF EXISTS gestion_monga_etape_type_chk;
    -- ⚠️ CETTE LISTE EST CELLE DE `TypeEtape` (app/lib/gestion/mongaEtape.ts), et une épreuve compare les deux.
    ALTER TABLE gestion_monga_etape ADD CONSTRAINT gestion_monga_etape_type_chk
      CHECK (type = ANY (ARRAY[
        'ouverture','prise_rdv','rdv_eu_lieu','devis_recu','devis_refuse','devis_accepte',
        'rdv_intervention','intervention','rapport','cloture','facture','rappel_devis',
        'contact_injoignable','echange_telephonique','commentaire','assurance','expertise','relance','reouverture','autre','note'
      ]));

    COMMENT ON COLUMN gestion_monga_etape.type IS
      'Type de la carte de frise. Liste tenue par TypeEtape (app/lib/gestion/mongaEtape.ts) et rejouée ici par la '
      'migration 557 (« echange_telephonique », un point d''information posé à la main). « cloture » ferme l''événement, '
      '« reouverture » le rouvre — ce sont les deux seuls chemins. « relance » n''est plus proposé par la grille, mais reste valide.';
  END IF;
END $$;

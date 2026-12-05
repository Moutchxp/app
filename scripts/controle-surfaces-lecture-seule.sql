-- 🔴 CONTRÔLE DES SURFACES — LECTURE SEULE (Arno, 05/12/2026). Lancer : psql -d <base> -X -c 'SET default_transaction_read_only = on' -f scripts/controle-surfaces-lecture-seule.sql
-- Rien n'est modifié. Recette, 05/12/2026 : 0 surface suspecte. Production : à lancer par Arno à la prochaine mise en production (PASSATION.md §5.6).

-- 🔴 Contrôle en LECTURE SEULE des surfaces (Arno, 05/12/2026) : rien n'est modifié. Les colonnes sont NUMERIC (aucun texte possible).
-- Suspect = plus de 2 décimales (saisie mal lue) ; négatif ou nul ; > 1 000 m² pour un logement / > 200 m² pour une annexe (×10 ?) ;
-- Carrez > habitable × 1,2 (l'une des deux multipliée par 10 ?) ; Carrez < habitable / 5 (l'une divisée par 10 ?) ; surface d'honoraires ≠ Carrez ×10 / ÷10.
WITH l AS (SELECT id, categorie, surface_carrez_m2 c, surface_habitable_m2 h, surface_exterieure_m2 e, surface_m2 s FROM gestion_annuaire_lot)
SELECT 'lot ' || id || ' (' || coalesce(categorie, '?') || ')' AS bien, motif, c AS carrez, h AS habitable, e AS exterieure, s AS surface FROM (
  SELECT l.*, unnest(array_remove(ARRAY[
    CASE WHEN scale(c) > 2 OR scale(h) > 2 OR scale(e) > 2 OR scale(s) > 2 THEN 'plus de 2 décimales' END,
    CASE WHEN c <= 0 OR h <= 0 OR e < 0 OR s <= 0 THEN 'négative ou nulle' END,
    CASE WHEN (c > 1000 OR h > 1000) THEN 'plus de 1 000 m² (×10 ?)' END,
    CASE WHEN categorie IN ('parking','cave','box','autre') AND (s > 200 OR c > 200) THEN 'annexe de plus de 200 m² (×10 ?)' END,
    CASE WHEN c IS NOT NULL AND h IS NOT NULL AND c > h * 1.2 THEN 'Carrez > habitable × 1,2' END,
    CASE WHEN c IS NOT NULL AND h IS NOT NULL AND c * 5 < h THEN 'Carrez < habitable / 5' END,
    CASE WHEN e > 2000 THEN 'extérieure de plus de 2 000 m² (×10 ?)' END
  ], NULL)) AS motif FROM l) x
UNION ALL
SELECT 'conditions ' || ce.id, 'surface d''honoraires = Carrez ×10 ou ÷10', lo.surface_carrez_m2, NULL, NULL, ce.hono_surface_m2
  FROM gestion_location_conditions_entree ce JOIN gestion_annuaire_occupation o ON o.id = ce.occupation_ids[1] JOIN gestion_annuaire_lot lo ON lo.id = o.lot_id
 WHERE ce.hono_surface_m2 IS NOT NULL AND lo.surface_carrez_m2 IS NOT NULL AND (ce.hono_surface_m2 = lo.surface_carrez_m2 * 10 OR ce.hono_surface_m2 * 10 = lo.surface_carrez_m2)
ORDER BY 1;

-- 🔴 LECTURE SEULE : les surfaces proposées par les propriétaires (compléments) — un nombre JSON attendu ; un texte, ou plus de 2 décimales = suspect
SELECT id, cle, valeur_proposee, valeur_proprietaire, jsonb_typeof(valeur_proposee) AS type_propose, jsonb_typeof(valeur_proprietaire) AS type_proprio
  FROM location_complement_champ
 WHERE cle ~* 'surface'
   AND ((valeur_proposee IS NOT NULL AND (jsonb_typeof(valeur_proposee) <> 'number' OR scale((valeur_proposee #>> '{}')::numeric) > 2))
     OR (valeur_proprietaire IS NOT NULL AND (jsonb_typeof(valeur_proprietaire) <> 'number' OR scale((valeur_proprietaire #>> '{}')::numeric) > 2)));
SELECT count(*) AS surfaces_proposees FROM location_complement_champ WHERE cle ~* 'surface' AND (valeur_proposee IS NOT NULL OR valeur_proprietaire IS NOT NULL);

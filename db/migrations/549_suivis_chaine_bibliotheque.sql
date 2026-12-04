-- 549_suivis_chaine_bibliotheque.sql — 🔴🔴 LA CHAÎNE = LA BIBLIOTHÈQUE (décision d'Arno, 04/12/2026).
-- « Tout modèle prérempli qui suit la demande initiale est une RELANCE (catégories « Avant date anniversaire », hors premier mail, et « Après date
-- anniversaire ») ; les relances s'enchaînent dans l'ordre de la bibliothèque, chacune envoyée UNE fois ; seule la DERNIÈRE se renvoie. »
-- LA CHAÎNE DE DÉPART de chaque suivi, calculée par le code (`chainesDeDepart`) sur la bibliothèque actuelle (aucun modèle ajouté en recette au 04/12) :
-- le premier mail, chaque relance avant le mur (15 j après le précédent), puis après le mur (la 1re 1 j après la date, les suivantes 15 j après), la dernière
-- renvoyée tous les 15 jours, 3 envois au total ; rangées dans les catégories de la frise de départ. Un modèle ajouté plus tard entre tout seul (le code aligne
-- la chaîne sur la bibliothèque à chaque lecture).
-- RÉVERSIBLE : l'ancienne chaîne est gardée dans etapes_avant_549 / renvoi_avant_549 (une seule fois : un rejeu ne l'écrase pas).
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE. ⚠️ PRODUCTION : après 541-548. Aucune relance n'est activée (les interrupteurs ne sont pas touchés).
ALTER TABLE gestion_suivi_chaine ADD COLUMN IF NOT EXISTS etapes_avant_549 jsonb;
ALTER TABLE gestion_suivi_chaine ADD COLUMN IF NOT EXISTS renvoi_avant_549 integer;
UPDATE gestion_suivi_chaine SET etapes_avant_549 = etapes, renvoi_avant_549 = renvoi_jours WHERE etapes_avant_549 IS NULL;

-- entretiens (commun) : 1. Rappel d’entretien → 2. Relance — entretien à prévoir → 3. Entretien dépassé — urgence → 4. 2e relance — entretien dépassé → 5. Relance n°… — entretien toujours non justifié
INSERT INTO gestion_suivi_chaine (suivi, pour, etapes, renvoi_jours, modifie_par)
VALUES ('entretiens', 'commun', '[{"modele": "rappel", "delai_jours": 45, "envois": 1, "categorie": "alerte", "modele_proprietaire": "rappel"}, {"modele": "relance", "delai_jours": 15, "envois": 1, "categorie": "alerte", "modele_proprietaire": "relance"}, {"modele": "depasse", "delai_jours": 1, "envois": 1, "categorie": "depasse", "modele_proprietaire": "depasse"}, {"modele": "depasse_2", "delai_jours": 15, "envois": 1, "categorie": "depasse", "modele_proprietaire": "depasse_2"}, {"modele": "depasse_n", "delai_jours": 15, "envois": 3, "categorie": "depasse", "modele_proprietaire": "depasse_n"}]'::jsonb, 15, 'migration 549 (la chaîne = la bibliothèque)')
ON CONFLICT (suivi, pour) DO UPDATE SET etapes = EXCLUDED.etapes, renvoi_jours = EXCLUDED.renvoi_jours, modifie_le = now(), modifie_par = EXCLUDED.modifie_par;

-- assurance_locataire (locataire) : 1. Rappel — attestation d’assurance habitation → 2. Relance — attestation à transmettre → 3. Attestation non reçue — urgence → 4. 2e relance — attestation non reçue → 5. Relance n°… — attestation toujours non reçue
INSERT INTO gestion_suivi_chaine (suivi, pour, etapes, renvoi_jours, modifie_par)
VALUES ('assurance_locataire', 'locataire', '[{"modele": "rappel", "delai_jours": 15, "envois": 1, "categorie": "alerte"}, {"modele": "relance", "delai_jours": 15, "envois": 1, "categorie": "alerte"}, {"modele": "depasse", "delai_jours": 1, "envois": 1, "categorie": "depasse"}, {"modele": "depasse_2", "delai_jours": 15, "envois": 1, "categorie": "depasse"}, {"modele": "depasse_n", "delai_jours": 15, "envois": 3, "categorie": "depasse"}]'::jsonb, 15, 'migration 549 (la chaîne = la bibliothèque)')
ON CONFLICT (suivi, pour) DO UPDATE SET etapes = EXCLUDED.etapes, renvoi_jours = EXCLUDED.renvoi_jours, modifie_le = now(), modifie_par = EXCLUDED.modifie_par;

-- assurance_pno (proprietaire) : 1. Rappel — attestation d’assurance PNO → 2. Relance — attestation PNO à transmettre → 3. Attestation PNO non reçue — urgence → 4. 2e relance — attestation PNO non reçue → 5. Relance n°… — attestation PNO toujours non reçue
INSERT INTO gestion_suivi_chaine (suivi, pour, etapes, renvoi_jours, modifie_par)
VALUES ('assurance_pno', 'proprietaire', '[{"modele": "rappel", "delai_jours": 15, "envois": 1, "categorie": "alerte"}, {"modele": "relance", "delai_jours": 15, "envois": 1, "categorie": "alerte"}, {"modele": "depasse", "delai_jours": 1, "envois": 1, "categorie": "depasse"}, {"modele": "depasse_2", "delai_jours": 15, "envois": 1, "categorie": "depasse"}, {"modele": "depasse_n", "delai_jours": 15, "envois": 3, "categorie": "depasse"}]'::jsonb, 15, 'migration 549 (la chaîne = la bibliothèque)')
ON CONFLICT (suivi, pour) DO UPDATE SET etapes = EXCLUDED.etapes, renvoi_jours = EXCLUDED.renvoi_jours, modifie_le = now(), modifie_par = EXCLUDED.modifie_par;

-- taxe_fonciere (proprietaire) : 1. Mail du 15 septembre → 2. Relance — taxe foncière → 3. Relance — avis toujours attendu
INSERT INTO gestion_suivi_chaine (suivi, pour, etapes, renvoi_jours, modifie_par)
VALUES ('taxe_fonciere', 'proprietaire', '[{"modele": "demande", "delai_jours": 30, "envois": 1, "categorie": "alerte"}, {"modele": "rappel", "delai_jours": 15, "envois": 1, "categorie": "alerte"}, {"modele": "depasse", "delai_jours": 1, "envois": 3, "categorie": "depasse"}]'::jsonb, 15, 'migration 549 (la chaîne = la bibliothèque)')
ON CONFLICT (suivi, pour) DO UPDATE SET etapes = EXCLUDED.etapes, renvoi_jours = EXCLUDED.renvoi_jours, modifie_le = now(), modifie_par = EXCLUDED.modifie_par;

-- ── ANNULATION (à la main, psql -1) :
--    UPDATE gestion_suivi_chaine SET etapes = etapes_avant_549, renvoi_jours = renvoi_avant_549, modifie_le = now(), modifie_par = 'annulation 549'
--     WHERE etapes_avant_549 IS NOT NULL;
--    DELETE FROM gestion_suivi_chaine WHERE etapes_avant_549 IS NULL AND modifie_par = 'migration 549 (la chaîne = la bibliothèque)';  -- une ligne créée par la 549
--    ALTER TABLE gestion_suivi_chaine DROP COLUMN etapes_avant_549, DROP COLUMN renvoi_avant_549;

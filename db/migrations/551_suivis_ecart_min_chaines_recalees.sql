-- 551_suivis_ecart_min_chaines_recalees.sql — 🔴🔴 LE CALENDRIER DES RELANCES (décision d'Arno, 04/12/2026).
-- 1. L'ÉCART MINIMUM entre deux mails AUTOMATIQUES au même destinataire (renvois et passage de la date compris), par suivi : 7 jours par défaut, entier de 1
--    à 365. Contrôlé à l'écran et au serveur ; le moteur DÉCALE l'envoi plutôt que de l'envoyer trop tôt. Les mails à la main n'en dépendent jamais.
-- 2. LES CHAÎNES RECALÉES : un mail « avant » part au plus tard la VEILLE de la date (le jour même était admis, la frise le comptant encore en « Alerte »),
--    et à 7 jours au moins du mail suivant. Avec les réglages actuels, deux chaînes étaient incohérentes (le 2e mail partait le jour de la date, le 3e le
--    lendemain) : Assurance locataire et Assurance PNO. Recalées par le code (`chainesDeDepart`) : 1er mail J-15 → 2e J-8 → 3e J+1 (9 jours après) → 4e J+16
--    → 5e J+31, puis tous les 15 jours (3 envois). Entretiens (J-45, J-30, J+1, J+16, J+31) et Taxe foncière (J-30, J-15, J+1) étaient cohérentes :
--    inchangées.
-- RÉVERSIBLE : l'ancienne chaîne est gardée dans etapes_avant_551 / renvoi_avant_551 (une seule fois : un rejeu ne l'écrase pas).
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE. ⚠️ PRODUCTION : après 541-550 ; NON exécutée en production. Aucune relance n'est activée.
ALTER TABLE gestion_suivi_reglage ADD COLUMN IF NOT EXISTS ecart_min_jours integer NOT NULL DEFAULT 7;
ALTER TABLE gestion_suivi_reglage DROP CONSTRAINT IF EXISTS gestion_suivi_reglage_ecart_min_chk;
ALTER TABLE gestion_suivi_reglage ADD CONSTRAINT gestion_suivi_reglage_ecart_min_chk CHECK (ecart_min_jours BETWEEN 1 AND 365);

ALTER TABLE gestion_suivi_chaine ADD COLUMN IF NOT EXISTS etapes_avant_551 jsonb;
ALTER TABLE gestion_suivi_chaine ADD COLUMN IF NOT EXISTS renvoi_avant_551 integer;
UPDATE gestion_suivi_chaine SET etapes_avant_551 = etapes, renvoi_avant_551 = renvoi_jours
 WHERE etapes_avant_551 IS NULL AND (suivi, pour) IN (('assurance_locataire', 'locataire'), ('assurance_pno', 'proprietaire'));

INSERT INTO gestion_suivi_chaine (suivi, pour, etapes, renvoi_jours, modifie_par)
VALUES ('assurance_locataire', 'locataire', '[{"modele":"rappel","delai_jours":15,"envois":1,"categorie":"alerte"},{"modele":"relance","delai_jours":7,"envois":1,"categorie":"alerte"},{"modele":"depasse","delai_jours":1,"envois":1,"categorie":"depasse"},{"modele":"depasse_2","delai_jours":15,"envois":1,"categorie":"depasse"},{"modele":"depasse_n","delai_jours":15,"envois":3,"categorie":"depasse"}]'::jsonb, 15, 'migration 551 (chaînes recalées)')
ON CONFLICT (suivi, pour) DO UPDATE SET etapes = EXCLUDED.etapes, renvoi_jours = EXCLUDED.renvoi_jours, modifie_le = now(), modifie_par = EXCLUDED.modifie_par;

INSERT INTO gestion_suivi_chaine (suivi, pour, etapes, renvoi_jours, modifie_par)
VALUES ('assurance_pno', 'proprietaire', '[{"modele":"rappel","delai_jours":15,"envois":1,"categorie":"alerte"},{"modele":"relance","delai_jours":7,"envois":1,"categorie":"alerte"},{"modele":"depasse","delai_jours":1,"envois":1,"categorie":"depasse"},{"modele":"depasse_2","delai_jours":15,"envois":1,"categorie":"depasse"},{"modele":"depasse_n","delai_jours":15,"envois":3,"categorie":"depasse"}]'::jsonb, 15, 'migration 551 (chaînes recalées)')
ON CONFLICT (suivi, pour) DO UPDATE SET etapes = EXCLUDED.etapes, renvoi_jours = EXCLUDED.renvoi_jours, modifie_le = now(), modifie_par = EXCLUDED.modifie_par;

-- ── ANNULATION (à la main, psql -1) :
--    UPDATE gestion_suivi_chaine SET etapes = etapes_avant_551, renvoi_jours = renvoi_avant_551, modifie_le = now(), modifie_par = 'annulation 551'
--     WHERE etapes_avant_551 IS NOT NULL;
--    ALTER TABLE gestion_suivi_chaine DROP COLUMN etapes_avant_551, DROP COLUMN renvoi_avant_551;
--    ALTER TABLE gestion_suivi_reglage DROP COLUMN ecart_min_jours;

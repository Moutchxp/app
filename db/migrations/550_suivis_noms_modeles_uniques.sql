-- 550_suivis_noms_modeles_uniques.sql — 🔴🔴 UN NOM PAR MODÈLE (décision d'Arno, 04/12/2026).
-- Constat : aux Entretiens, deux paires de modèles au propriétaire portaient le même nom (« Suite à appel — échange (propriétaire) », « … message laissé
-- (propriétaire) ») pour deux usages différents. Aucun doublon en base : quatre modèles distincts du CODE, renommés dans le code :
--   · p_appel_echange / p_appel_message (bien vacant, demande du justificatif) → « … (propriétaire, bien vacant) » ;
--   · p_info_echange / p_info_message (locataire en « Date à renseigner », date du dernier entretien et périodicité) → « … (propriétaire, date d’entretien) ».
-- Cette migration :
--   1. remet le NOM des lignes de ces modèles d'origine (une ligne n'existe qu'après un premier geste) au nom du code ;
--   2. admet p_info_echange / p_info_message dans le lien envoi ↔ ligne : un mail « date d'entretien » garde SA clé, donc son nom, dans l'historique (avant :
--      enregistré sous la clé « bien vacant ») ; les mails déjà enregistrés ne sont PAS touchés (on ne peut pas les distinguer sûrement) ;
--   3. pose la CONTRAINTE D'UNICITÉ : deux modèles VIVANTS d'un même suivi ne portent pas le même nom (casse et espaces de bord ignorés) pour le même
--      destinataire et la même catégorie. Un modèle supprimé (logiquement) n'en compte plus.
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE (rejouable). ⚠️ PRODUCTION : après 541-549 ; NON exécutée en production.
UPDATE gestion_suivi_modele SET nom = 'Suite à appel — échange (propriétaire, bien vacant)' WHERE suivi = 'entretiens' AND origine = 'systeme' AND cle = 'p_appel_echange';
UPDATE gestion_suivi_modele SET nom = 'Suite à appel — message laissé (propriétaire, bien vacant)' WHERE suivi = 'entretiens' AND origine = 'systeme' AND cle = 'p_appel_message';
UPDATE gestion_suivi_modele SET nom = 'Suite à appel — échange (propriétaire, date d’entretien)' WHERE suivi = 'entretiens' AND origine = 'systeme' AND cle = 'p_info_echange';
UPDATE gestion_suivi_modele SET nom = 'Suite à appel — message laissé (propriétaire, date d’entretien)' WHERE suivi = 'entretiens' AND origine = 'systeme' AND cle = 'p_info_message';

ALTER TABLE gestion_location_mail_entretien DROP CONSTRAINT IF EXISTS gestion_location_mail_entretien_modele_chk;
ALTER TABLE gestion_location_mail_entretien ADD CONSTRAINT gestion_location_mail_entretien_modele_chk
  CHECK (modele IS NULL OR modele IN ('rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n', 'appel_echange', 'appel_message',
                                      'p_rappel', 'p_relance', 'p_depasse', 'p_depasse_2', 'p_depasse_n', 'p_appel_echange', 'p_appel_message',
                                      'p_demande', 'p_info_echange', 'p_info_message')
         OR modele ~ '^(p_)?perso_[1-9][0-9]{0,9}$');

CREATE UNIQUE INDEX IF NOT EXISTS gestion_suivi_modele_nom_unique
  ON gestion_suivi_modele (suivi, lower(btrim(nom)), pour, reserve) WHERE supprime_le IS NULL;

-- ── CONTRÔLE AVANT LA PRODUCTION (lecture seule) : doit rendre 0 ligne, sinon l'index ne se crée pas et la migration échoue (rien n'est appliqué) :
--    SELECT suivi, lower(btrim(nom)), pour, reserve, count(*) FROM gestion_suivi_modele WHERE supprime_le IS NULL GROUP BY 1, 2, 3, 4 HAVING count(*) > 1;
-- ── ANNULATION (à la main, psql -1) :
--    DROP INDEX IF EXISTS gestion_suivi_modele_nom_unique;
--    (la contrainte du lien : rejouer la 534 ; les noms : sans effet sur le comportement, le code affiche les siens)

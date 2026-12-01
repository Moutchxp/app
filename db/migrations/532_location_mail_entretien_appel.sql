-- 532_location_mail_entretien_appel.sql — 🔴 SUIVI DES ENTRETIENS : LES DEUX MAILS « SUITE À UN APPEL »
-- (demande d'Arno du 01/12/2026, 15h54 : « faire 2 mails différents suite à un appel téléphonique »).
--
-- CE QUE FAIT LA MIGRATION : la contrainte des modèles de gestion_location_mail_entretien (528, élargie par la 531) accepte les deux nouveaux modèles
-- (« Suite à appel — échange », « Suite à appel — message laissé ») : la contrainte est remplacée par une plus large ; AUCUNE ligne n'est touchée.
-- Pas de BEGIN/COMMIT : l'appel l'enveloppe dans UNE transaction (psql -1). IDEMPOTENTE : rejouable sans casse. Aucune garde « recette seulement ».
-- ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, un mail de ces modèles est rattaché à sa ligne comme un message libre (le libellé manque).

ALTER TABLE gestion_location_mail_entretien DROP CONSTRAINT IF EXISTS gestion_location_mail_entretien_modele_chk;
ALTER TABLE gestion_location_mail_entretien ADD CONSTRAINT gestion_location_mail_entretien_modele_chk
  CHECK (modele IS NULL OR modele IN ('rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n', 'appel_echange', 'appel_message'));

-- 534_location_mail_entretien_demande_proprietaire.sql — 🔴🔴 SUIVI DES ENTRETIENS : LE MODÈLE « DEMANDE AU PROPRIÉTAIRE »
-- (demande d'Arno du 01/12/2026, 18h04 : « Modèle « Demande au propriétaire », nouvelle réserve proposée UNIQUEMENT dans « Date à renseigner » »).
--
-- CE QUE FAIT LA MIGRATION : le lien mail ↔ ligne (528) admet le modèle `p_demande`. Rien d'autre. AUCUNE ligne n'est modifiée ni effacée.
-- Pas de BEGIN/COMMIT : l'appel l'enveloppe dans UNE transaction (psql -1). IDEMPOTENTE. Aucune garde « recette seulement ».
-- ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, le mail part et reste rattaché à SA ligne, noté « message libre » (repli de noterMailEntretien).

ALTER TABLE gestion_location_mail_entretien DROP CONSTRAINT IF EXISTS gestion_location_mail_entretien_modele_chk;
ALTER TABLE gestion_location_mail_entretien ADD CONSTRAINT gestion_location_mail_entretien_modele_chk
  CHECK (modele IS NULL OR modele IN ('rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n', 'appel_echange', 'appel_message',
                                      'p_rappel', 'p_relance', 'p_depasse', 'p_depasse_2', 'p_depasse_n', 'p_appel_echange', 'p_appel_message',
                                      'p_demande'));

-- 533_location_entretien_proprietaire.sql — 🔴🔴 SUIVI DES ENTRETIENS, LOT G1 : LE BIEN VACANT, LE PROPRIÉTAIRE POUR DESTINATAIRE
-- (demande d'Arno du 01/12/2026, 16h20 : « toutes les dates anniversaires des entretiens appartiennent au bien […] cette date servira à relancer les
-- prochains locataires ou le propriétaire si le bien est vacant »).
--
-- DIAGNOSTIC (rien à déplacer) : la date anniversaire, la périodicité (gestion_lot_entretien) et les réalisations (gestion_lot_entretien_realisation) sont
-- DÉJÀ attachées au bien (lot_id) ; aucune sortie, fin de bail ni relocation ne les modifie. Ce qui manque : un destinataire PROPRIÉTAIRE.
--
-- CE QUE FAIT LA MIGRATION, sur trois tables du suivi (lien mail ↔ ligne 528, traces des rappels J-45 529, appels notés 531) :
--   · une colonne proprietaire_id (le propriétaire destinataire d'un bien vacant) ; locataire_id devient facultatif ; EXACTEMENT un des deux (contrôle) ;
--   · les traces des rappels : une fois par échéance et par PROPRIÉTAIRE aussi (index unique partiel) ;
--   · les modèles « propriétaire » (préfixe p_) admis dans le lien mail ↔ ligne.
-- AUCUNE ligne n'est modifiée ni effacée (toutes portent déjà un locataire : le contrôle est satisfait) ; les tables restent en ajout seul.
-- Pas de BEGIN/COMMIT : l'appel l'enveloppe dans UNE transaction (psql -1). IDEMPOTENTE : rejouable sans casse. Aucune garde « recette seulement ».
-- ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, un bien vacant s'affiche (propriétaire), mais rien ne s'écrit pour lui (mail lié, rappel, appel).

ALTER TABLE gestion_location_mail_entretien ADD COLUMN IF NOT EXISTS proprietaire_id bigint NULL REFERENCES gestion_annuaire_proprietaire(id);
ALTER TABLE gestion_location_mail_entretien ALTER COLUMN locataire_id DROP NOT NULL;
ALTER TABLE gestion_location_mail_entretien DROP CONSTRAINT IF EXISTS gestion_location_mail_entretien_destinataire_chk;
ALTER TABLE gestion_location_mail_entretien ADD CONSTRAINT gestion_location_mail_entretien_destinataire_chk CHECK (num_nonnulls(locataire_id, proprietaire_id) = 1);
ALTER TABLE gestion_location_mail_entretien DROP CONSTRAINT IF EXISTS gestion_location_mail_entretien_modele_chk;
ALTER TABLE gestion_location_mail_entretien ADD CONSTRAINT gestion_location_mail_entretien_modele_chk
  CHECK (modele IS NULL OR modele IN ('rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n', 'appel_echange', 'appel_message',
                                      'p_rappel', 'p_relance', 'p_depasse', 'p_depasse_2', 'p_depasse_n', 'p_appel_echange', 'p_appel_message'));

ALTER TABLE gestion_location_rappel_entretien ADD COLUMN IF NOT EXISTS proprietaire_id bigint NULL REFERENCES gestion_annuaire_proprietaire(id);
ALTER TABLE gestion_location_rappel_entretien ALTER COLUMN locataire_id DROP NOT NULL;
ALTER TABLE gestion_location_rappel_entretien DROP CONSTRAINT IF EXISTS gestion_location_rappel_entretien_destinataire_chk;
ALTER TABLE gestion_location_rappel_entretien ADD CONSTRAINT gestion_location_rappel_entretien_destinataire_chk CHECK (num_nonnulls(locataire_id, proprietaire_id) = 1);
CREATE UNIQUE INDEX IF NOT EXISTS gestion_location_rappel_entretien_une_fois_proprietaire
  ON gestion_location_rappel_entretien (proprietaire_id, entretien_id, date_anniversaire) WHERE proprietaire_id IS NOT NULL;

ALTER TABLE gestion_location_appel_entretien ADD COLUMN IF NOT EXISTS proprietaire_id bigint NULL REFERENCES gestion_annuaire_proprietaire(id);
ALTER TABLE gestion_location_appel_entretien ALTER COLUMN locataire_id DROP NOT NULL;
ALTER TABLE gestion_location_appel_entretien DROP CONSTRAINT IF EXISTS gestion_location_appel_entretien_destinataire_chk;
ALTER TABLE gestion_location_appel_entretien ADD CONSTRAINT gestion_location_appel_entretien_destinataire_chk CHECK (num_nonnulls(locataire_id, proprietaire_id) = 1);

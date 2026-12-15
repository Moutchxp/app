-- 569_location_mail_vingt_derniere_ago.sql — GESTION › 20 % À RESTITUER (Arno, 15/12/2026, 15h29) : TROIS NOUVEAUX MODÈLES « DERNIÈRE AGO ».
--
-- LE BESOIN (Arno) : « Je voudrais que tu rajoutes dans la bibliothèque des e-mails pré-remplis 3 nouveaux modèles qui demandent uniquement la date de la
-- dernière AGO (assemblée générale ordinaire) qui s'est tenue pour cette copropriété […] »
--
-- CE QU'ELLE FAIT, ET RIEN D'AUTRE : la liste des modèles qu'accepte la marque d'un mail parti de l'écran (`gestion_location_mail_vingt.modele`, 515 puis
-- 518) s'ÉLARGIT aux trois nouveaux — « syndic_derniere », « proprietaire_derniere », « syndic_copie_derniere ». Aucune ligne n'est lue ni modifiée ; les
-- valeurs déjà admises le restent. IDEMPOTENTE. Pas de BEGIN/COMMIT : la mise à jour l'enveloppe dans UNE transaction avec son inscription.

ALTER TABLE gestion_location_mail_vingt DROP CONSTRAINT IF EXISTS gestion_location_mail_vingt_modele_check;
ALTER TABLE gestion_location_mail_vingt ADD CONSTRAINT gestion_location_mail_vingt_modele_check
  CHECK (modele IS NULL OR modele IN ('syndic', 'proprietaire', 'syndic_copie', 'locataire', 'restitution_locataire', 'restitution_partenaire',
    'syndic_derniere', 'proprietaire_derniere', 'syndic_copie_derniere'));

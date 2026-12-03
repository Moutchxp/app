-- 547_suivis_destinataire_unique.sql — 🔴🔴 UN SUJET = UN SEUL DESTINATAIRE (règle d'Arno, 04/12/2026).
-- « Il ne doit plus y avoir deux pistes parallèles (Locataire / Propriétaire) qui relancent le même sujet. » Pour les Entretiens (deux destinataires) :
-- UNE suite de mails par catégorie, chaque mail avec un délai commun et DEUX versions de modèle (locataire / propriétaire) ; au moment de chaque envoi
-- automatique, le locataire s'il occupe le logement à la date anniversaire, sinon le propriétaire — et le journal note pourquoi.
--   · gestion_suivi_chaine : la valeur « commun » (une suite à deux versions : `modele` = locataire, `modele_proprietaire` = propriétaire, dans les étapes) ;
--   · LA CONVERSION : les deux pistes de la 546 (« locataire », « proprietaire ») des Entretiens FUSIONNÉES en une ligne « commun » — la piste du locataire
--     (ses délais, ses catégories), chaque mail avec la version « propriétaire » de la même place (sa base) ; les deux lignes d'avant RESTENT (annulation) ;
--   · gestion_suivi_envoi.motif_destinataire : pourquoi ce destinataire (« locataire en place à la date anniversaire (15/03/2027) », « bien vacant à la date
--     anniversaire », « préavis : départ du locataire le …, avant la date anniversaire (…) »).
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE. ⚠️ À RECALER POUR LA PRODUCTION AVEC 541-546. Sans elle, le code fusionne les deux pistes à la lecture.
ALTER TABLE gestion_suivi_chaine DROP CONSTRAINT IF EXISTS gestion_suivi_chaine_pour_chk;
ALTER TABLE gestion_suivi_chaine ADD CONSTRAINT gestion_suivi_chaine_pour_chk CHECK (pour IN ('locataire', 'proprietaire', 'commun'));

INSERT INTO gestion_suivi_chaine (suivi, pour, etapes, renvoi_jours, modifie_par)
SELECT l.suivi, 'commun',
       (SELECT jsonb_agg(e.v || jsonb_build_object('modele_proprietaire', coalesce(p.etapes -> (e.i::int - 1) ->> 'modele', e.v ->> 'modele')) ORDER BY e.i)
          FROM jsonb_array_elements(l.etapes) WITH ORDINALITY AS e(v, i)),
       l.renvoi_jours, 'migration 547 (les deux pistes fusionnées)'
  FROM gestion_suivi_chaine l
  LEFT JOIN gestion_suivi_chaine p ON p.suivi = l.suivi AND p.pour = 'proprietaire'
 WHERE l.suivi = 'entretiens' AND l.pour = 'locataire'
ON CONFLICT (suivi, pour) DO NOTHING;

ALTER TABLE gestion_suivi_envoi ADD COLUMN IF NOT EXISTS motif_destinataire text;
COMMENT ON COLUMN gestion_suivi_envoi.motif_destinataire IS 'Pourquoi ce destinataire (locataire en place, bien vacant, préavis) — migration 547.';

-- ── ANNULATION (réversible ; à la main, psql -1) :
--    DELETE FROM gestion_suivi_chaine WHERE pour = 'commun';
--    ALTER TABLE gestion_suivi_chaine DROP CONSTRAINT gestion_suivi_chaine_pour_chk; ALTER TABLE gestion_suivi_chaine ADD CONSTRAINT gestion_suivi_chaine_pour_chk CHECK (pour IN ('locataire', 'proprietaire'));
--    ALTER TABLE gestion_suivi_envoi DROP COLUMN IF EXISTS motif_destinataire;
--    (le code relit alors les deux pistes de la 546 et les fusionne à la lecture)

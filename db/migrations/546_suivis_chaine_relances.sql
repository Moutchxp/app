-- 546_suivis_chaine_relances.sql — 🔴🔴 LA CHAÎNE D'ESCALADE DES RELANCES (Arno, 04/12/2026) — remplace les « séries par modèle » (541/543, logique du 03/12).
-- « Par défaut, chaque mail prérempli ne part qu'UNE fois ; seul le DERNIER mail de la chaîne peut être renvoyé plusieurs fois (nombre réglable, ou sans
-- limite) avec un délai réglable entre deux envois. » Une chaîne par suivi ET par type de destinataire (locataire / propriétaire).
--   · gestion_suivi_chaine : etapes = [{ modele, delai_jours, envois }] dans l'ordre (la 1re = le premier mail : son modèle et son délai sont ceux de
--     gestion_suivi_reglage.modele_premier / jours_avant, relus par le code ; `envois` de la dernière : NULL = sans limite) ; renvoi_jours = le délai entre deux
--     envois de la dernière étape. Les modèles d'origine par leur clé de BASE (« rappel » vaut « p_rappel » pour un propriétaire), un modèle ajouté par sa clé.
--   · LA CONVERSION : la chaîne de départ tirée des réglages actuels — le premier mail, puis les modèles « Avant date anniversaire » qui le suivent dans
--     l'ordre du suivi, puis le premier modèle « Après date anniversaire / urgence » ; 1 envoi chacun ; le délai d'une étape = l'ancien délai de relance du
--     modèle précédent ; la dernière renvoyée selon son ancien réglage (délai, maximum). Le code calcule la même (`chainesDeDepart`) quand une ligne manque.
--   · gestion_suivi_reglage_relance (541/543) N'EST PAS TOUCHÉE : elle reste, pour le journal et l'annulation ; le moteur ne la lit plus.
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE. ⚠️ À RECALER POUR LA PRODUCTION AVEC 541-545. Sans elle, le code applique les chaînes de départ.
CREATE TABLE IF NOT EXISTS gestion_suivi_chaine (
  suivi text NOT NULL CONSTRAINT gestion_suivi_chaine_suivi_chk CHECK (suivi IN ('entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  pour text NOT NULL CONSTRAINT gestion_suivi_chaine_pour_chk CHECK (pour IN ('locataire', 'proprietaire')),
  etapes jsonb NOT NULL CONSTRAINT gestion_suivi_chaine_etapes_chk CHECK (jsonb_typeof(etapes) = 'array' AND jsonb_array_length(etapes) >= 1),
  renvoi_jours integer NOT NULL DEFAULT 15 CONSTRAINT gestion_suivi_chaine_renvoi_chk CHECK (renvoi_jours BETWEEN 1 AND 365),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  modifie_par text NOT NULL CHECK (btrim(modifie_par) <> ''),
  PRIMARY KEY (suivi, pour)
);

-- LA CONVERSION (une seule fois : une chaîne déjà écrite n'est jamais remplacée)
WITH sources(suivi, pour, avant, urgence) AS (VALUES
    ('entretiens', 'locataire', ARRAY['rappel', 'relance'], 'depasse'),
    ('entretiens', 'proprietaire', ARRAY['rappel', 'relance'], 'depasse'),
    ('assurance_locataire', 'locataire', ARRAY['rappel', 'relance'], 'depasse'),
    ('assurance_pno', 'proprietaire', ARRAY['rappel', 'relance'], 'depasse'),
    ('taxe_fonciere', 'proprietaire', ARRAY['rappel'], 'depasse')),
bases AS (
  SELECT s.suivi, s.pour,
         (CASE WHEN array_position(s.avant, r.modele_premier) IS NULL THEN ARRAY[r.modele_premier] || s.avant
               ELSE s.avant[array_position(s.avant, r.modele_premier):] END) || ARRAY[s.urgence] AS liste,
         r.jours_avant
    FROM sources s JOIN gestion_suivi_reglage r ON r.suivi = s.suivi),
etapes AS (
  SELECT b.suivi, b.pour, e.ord, e.modele, b.jours_avant, array_length(b.liste, 1) AS n,
         lag(e.modele) OVER (PARTITION BY b.suivi, b.pour ORDER BY e.ord) AS precedent
    FROM bases b, unnest(b.liste) WITH ORDINALITY AS e(modele, ord))
INSERT INTO gestion_suivi_chaine (suivi, pour, etapes, renvoi_jours, modifie_par)
SELECT e.suivi, e.pour,
       jsonb_agg(jsonb_build_object(
         'modele', e.modele,
         'delai_jours', CASE WHEN e.ord = 1 THEN e.jours_avant ELSE coalesce(rp.delai_jours, 15) END,
         'envois', CASE WHEN e.ord = e.n THEN coalesce(NULLIF(rd.max_relances, 0), 3) ELSE 1 END) ORDER BY e.ord),
       coalesce(max(CASE WHEN e.ord = e.n THEN rd.delai_jours END), 15),
       'migration 546 (chaîne de départ = réglages d''avant)'
  FROM etapes e
  LEFT JOIN gestion_suivi_reglage_relance rp ON rp.suivi = e.suivi AND rp.modele = e.precedent
  LEFT JOIN gestion_suivi_reglage_relance rd ON rd.suivi = e.suivi AND rd.modele = e.modele
 GROUP BY e.suivi, e.pour
ON CONFLICT (suivi, pour) DO NOTHING;

COMMENT ON TABLE gestion_suivi_chaine IS 'La chaîne d''escalade des relances, par suivi et par destinataire (1re étape = le premier mail) — migration 546.';

-- ── ANNULATION (réversible ; à la main, psql -1) : DROP TABLE IF EXISTS gestion_suivi_chaine;
--    (le code applique alors les chaînes de départ, calculées des réglages : rien d'autre ne change)

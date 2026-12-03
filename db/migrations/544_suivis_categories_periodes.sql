-- 544_suivis_categories_periodes.sql — 🔴🔴 LES CATÉGORIES ET LEURS PÉRIODES, RÉGLÉES PAR ARNO (03/12/2026, réponses 1a et 2a).
-- « définir la période couverte par chaque catégorie, AJOUTER et SUPPRIMER des catégories à volonté […] EXIGENCE ABSOLUE : deux périodes ne peuvent JAMAIS
-- se chevaucher, et il ne peut y avoir AUCUN trou. » Quatre suivis : entretiens, assurance_locataire, assurance_pno, taxe_fonciere (le 20 % reste hors).
--
--   · gestion_suivi_categories : LA configuration en vigueur, une ligne par suivi — coupures (jours relatifs à la date de référence, entiers, STRICTEMENT
--     croissants, 0 = le mur J toujours présent), catégories temporelles (coupures + 1, dans l'ordre de l'axe), catégories d'état (« date_a_renseigner »,
--     « a_jour », toujours présentes), redirections (une catégorie supprimée → celle qui a reçu ses lignes).
--     Convention de bornes (app/lib/suivis/categoriesSuivi.ts) : la catégorie k couvre c[k-1] ≤ r < c[k] (incluse à gauche, exclue à droite).
--   · gestion_suivi_categories_version : chaque version validée, EN AJOUT SEUL (qui, quand, motif) — l'historique et « revenir à une version ».
--   · 🔴 LE VERROU EN BASE (niveau 2d) : un déclencheur refuse TOUTE configuration dont les coupures ne sont pas des entiers strictement croissants contenant 0,
--     dont le nombre de catégories temporelles n'est pas coupures + 1, dont une catégorie n'a pas de nom ou dont les deux catégories d'état ne sont pas
--     exactement présentes — même écrite par un script ou une autre migration.
--   · LA CONFIGURATION DE DÉPART = LE CLASSEMENT D'AUJOURD'HUI : coupures [0, N + 1] (« Dépassé » r < 0, « Alerte / À faire » 0 ≤ r ≤ N, « À venir » r > N) avec
--     N = 45 (entretiens), 15 (assurance locataire), 15 (assurance PNO), la fenêtre réglée de la taxe foncière (30 par défaut).
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE. ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, il lit la configuration de départ (identique).

CREATE OR REPLACE FUNCTION gestion_suivi_categories_verifier() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE i int; n int; k jsonb;
BEGIN
  n := coalesce(array_length(NEW.coupures, 1), 0);
  IF n = 0 THEN RAISE EXCEPTION 'categories %: aucune coupure (le mur J, 0, est obligatoire)', NEW.suivi; END IF;
  IF NOT (0 = ANY (NEW.coupures)) THEN RAISE EXCEPTION 'categories %: la coupure 0 (le mur J) est obligatoire', NEW.suivi; END IF;
  FOR i IN 2..n LOOP
    IF NEW.coupures[i] <= NEW.coupures[i - 1] THEN
      RAISE EXCEPTION 'categories %: coupures non strictement croissantes (% puis %) — chevauchement ou tranche de 0 jour', NEW.suivi, NEW.coupures[i - 1], NEW.coupures[i];
    END IF;
  END LOOP;
  IF jsonb_typeof(NEW.temporelles) <> 'array' OR jsonb_array_length(NEW.temporelles) <> n + 1 THEN
    RAISE EXCEPTION 'categories %: % coupure(s) exigent % catégorie(s) temporelle(s)', NEW.suivi, n, n + 1;
  END IF;
  IF jsonb_typeof(NEW.etats) <> 'array' OR jsonb_array_length(NEW.etats) <> 2
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.etats) e WHERE e->>'id' = 'date_a_renseigner')
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.etats) e WHERE e->>'id' = 'a_jour') THEN
    RAISE EXCEPTION 'categories %: les catégories d''état « date_a_renseigner » et « a_jour » sont obligatoires', NEW.suivi;
  END IF;
  FOR k IN SELECT * FROM jsonb_array_elements(NEW.temporelles || NEW.etats) LOOP
    IF coalesce(btrim(k->>'nom'), '') = '' OR coalesce(btrim(k->>'id'), '') = '' THEN
      RAISE EXCEPTION 'categories %: une catégorie sans nom ou sans identifiant', NEW.suivi;
    END IF;
  END LOOP;
  IF (SELECT count(DISTINCT e->>'id') FROM jsonb_array_elements(NEW.temporelles || NEW.etats) e) <> n + 3 THEN
    RAISE EXCEPTION 'categories %: identifiants de catégorie en double', NEW.suivi;
  END IF;
  RETURN NEW;
END $$;

CREATE TABLE IF NOT EXISTS gestion_suivi_categories (
  suivi text PRIMARY KEY CONSTRAINT gestion_suivi_categories_suivi_chk CHECK (suivi IN ('entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  coupures integer[] NOT NULL,
  temporelles jsonb NOT NULL,
  etats jsonb NOT NULL,
  redirections jsonb NOT NULL DEFAULT '{}'::jsonb,
  version integer NOT NULL DEFAULT 1,
  valide_le timestamptz NOT NULL DEFAULT now(),
  valide_par text NOT NULL CHECK (btrim(valide_par) <> '')
);
CREATE TABLE IF NOT EXISTS gestion_suivi_categories_version (
  id bigserial PRIMARY KEY,
  suivi text NOT NULL CONSTRAINT gestion_suivi_categories_version_suivi_chk CHECK (suivi IN ('entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  version integer NOT NULL,
  coupures integer[] NOT NULL,
  temporelles jsonb NOT NULL,
  etats jsonb NOT NULL,
  redirections jsonb NOT NULL DEFAULT '{}'::jsonb,
  motif text NOT NULL,
  valide_le timestamptz NOT NULL DEFAULT now(),
  valide_par text NOT NULL CHECK (btrim(valide_par) <> ''),
  UNIQUE (suivi, version)
);

DROP TRIGGER IF EXISTS gestion_suivi_categories_verifier ON gestion_suivi_categories;
CREATE TRIGGER gestion_suivi_categories_verifier BEFORE INSERT OR UPDATE ON gestion_suivi_categories
  FOR EACH ROW EXECUTE FUNCTION gestion_suivi_categories_verifier();
DROP TRIGGER IF EXISTS gestion_suivi_categories_version_verifier ON gestion_suivi_categories_version;
CREATE TRIGGER gestion_suivi_categories_version_verifier BEFORE INSERT OR UPDATE ON gestion_suivi_categories_version
  FOR EACH ROW EXECUTE FUNCTION gestion_suivi_categories_verifier();

-- l'historique : en ajout seul
CREATE OR REPLACE FUNCTION gestion_suivi_categories_version_ajout_seul() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'gestion_suivi_categories_version : historique en ajout seul (ni modification ni suppression)'; END $$;
DROP TRIGGER IF EXISTS gestion_suivi_categories_version_ajout_seul ON gestion_suivi_categories_version;
CREATE TRIGGER gestion_suivi_categories_version_ajout_seul BEFORE UPDATE OR DELETE ON gestion_suivi_categories_version
  FOR EACH ROW EXECUTE FUNCTION gestion_suivi_categories_version_ajout_seul();

-- LA CONFIGURATION DE DÉPART (identique au classement d'aujourd'hui), version 1, une seule fois
INSERT INTO gestion_suivi_categories (suivi, coupures, temporelles, etats, valide_par)
SELECT s.suivi, ARRAY[0, s.n + 1],
  jsonb_build_array(
    jsonb_build_object('id', 'depasse', 'nom', CASE WHEN s.suivi = 'entretiens' THEN 'Entretien dépassé' ELSE 'Dépassé' END, 'couleur', 'alerte', 'legende', false, 'pastille', true),
    jsonb_build_object('id', 'alerte', 'nom', 'Alerte / À faire', 'couleur', 'urgence', 'legende', true, 'pastille', true),
    jsonb_build_object('id', 'a_venir', 'nom', 'À venir', 'couleur', 'attente', 'legende', true, 'pastille', false)),
  jsonb_build_array(
    jsonb_build_object('id', 'date_a_renseigner', 'nom', CASE WHEN s.suivi = 'taxe_fonciere' THEN 'Propriétaire à renseigner' ELSE 'Date à renseigner' END, 'couleur', 'neutre', 'legende', false, 'pastille', true),
    jsonb_build_object('id', 'a_jour', 'nom', 'À jour', 'couleur', 'faites', 'legende', false, 'pastille', false)),
  'migration 544 (configuration de départ = classement d''avant)'
FROM (VALUES ('entretiens', 45), ('assurance_locataire', 15), ('assurance_pno', 15),
             ('taxe_fonciere', coalesce((SELECT r.jours_fenetre FROM gestion_suivi_reglage r WHERE r.suivi = 'taxe_fonciere'), 30))) AS s(suivi, n)
ON CONFLICT (suivi) DO NOTHING;
INSERT INTO gestion_suivi_categories_version (suivi, version, coupures, temporelles, etats, redirections, motif, valide_par)
SELECT c.suivi, 1, c.coupures, c.temporelles, c.etats, c.redirections, 'configuration d''origine', c.valide_par
  FROM gestion_suivi_categories c
 WHERE NOT EXISTS (SELECT 1 FROM gestion_suivi_categories_version v WHERE v.suivi = c.suivi);

COMMENT ON TABLE gestion_suivi_categories IS 'Les catégories et périodes de chaque suivi (coupures strictement croissantes, 0 = J) — migration 544.';
COMMENT ON TABLE gestion_suivi_categories_version IS 'Chaque version validée des catégories d''un suivi, en ajout seul — migration 544.';

-- ── ANNULATION (réversible ; à lancer à la main, psql -1) ─────────────────────────────────────────────────────────────────────────────────────────────
-- DROP TABLE IF EXISTS gestion_suivi_categories_version;
-- DROP TABLE IF EXISTS gestion_suivi_categories;
-- DROP FUNCTION IF EXISTS gestion_suivi_categories_version_ajout_seul();
-- DROP FUNCTION IF EXISTS gestion_suivi_categories_verifier();
-- (le code relit alors la configuration de départ, identique : rien d'autre ne change)

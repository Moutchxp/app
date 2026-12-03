-- 541_suivis_reglages_relances.sql — 🔴🔴 LES RÉGLAGES DES SUIVIS ET LES RELANCES AUTOMATIQUES — demande d'Arno du 03/12/2026 : « Plus AUCUN délai ni date en
-- dur : tout se règle dans la page du suivi, avec en valeur par défaut les valeurs actuelles, pour que le comportement ne change pas tant qu'Arno ne touche à
-- rien. » « Relances automatiques configurables, suivi par suivi et modèle de mail par modèle de mail, arrêtées dès que le justificatif est validé. »
--
--   · gestion_suivi_reglage : UN enregistrement par suivi (entretiens, assurance_locataire, assurance_pno, taxe_fonciere) — le premier mail (J-x, créneau,
--     jour ouvré suivant, modèle), l'interrupteur des relances (DÉSACTIVÉ), la périodicité par défaut, l'échéance de la taxe foncière, la cadence des alertes ;
--   · gestion_suivi_reglage_relance : UN enregistrement par modèle prérempli de chaque suivi (délai depuis le mail précédent, maximum, modèle de relance) ;
--   · gestion_suivi_reglage_journal : chaque modification (qui, quand, ancienne → nouvelle valeur) — EN AJOUT SEUL ;
--   · gestion_suivi_envoi : le journal des envois par échéance (premier envoi, relance n°k, arrêt et sa raison) — EN AJOUT SEUL ; il sert au calcul des
--     relances et à l'aperçu.
-- Les valeurs insérées sont celles du code d'avant (Entretiens : J-45, 9 h-11 h, jour ouvré suivant, « Rappel d'entretien », 12 mois ; Assurance locataire et
-- PNO : J-15 ; taxe foncière : 30 jours avant le 15/10 = le mail du 15 septembre, « Alerte » 30 jours, lancement le 02/12/2026 ; alertes internes tous les
-- 15 jours ; relances : 15 jours, 3 au plus, le même modèle). AUCUN interrupteur d'envoi n'est touché (ils restent dans leurs tables, 529 et 537).
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE (ON CONFLICT DO NOTHING : une valeur déjà réglée n'est jamais écrasée). ⚠️ LE CODE NE DÉPEND PAS DE CETTE
-- MIGRATION : sans elle, les valeurs par défaut du code (les mêmes) s'appliquent, aucune relance ne part, et la page dit « migration 541 à appliquer ».

CREATE TABLE IF NOT EXISTS gestion_suivi_reglage (
  suivi text PRIMARY KEY CONSTRAINT gestion_suivi_reglage_suivi_chk CHECK (suivi IN ('entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  jours_avant integer NOT NULL CHECK (jours_avant BETWEEN 0 AND 365),
  heure_debut integer NOT NULL CHECK (heure_debut BETWEEN 0 AND 23),
  heure_fin integer NOT NULL CHECK (heure_fin BETWEEN 1 AND 24),
  report_jour_ouvre boolean NOT NULL,
  modele_premier text NOT NULL CHECK (modele_premier ~ '^[a-z_0-9]+$'),
  relances_actives boolean NOT NULL DEFAULT false,
  periodicites jsonb NOT NULL DEFAULT '{}'::jsonb,
  echeance_mois_jour text NULL CHECK (echeance_mois_jour IS NULL OR echeance_mois_jour ~ '^[0-9]{2}-[0-9]{2}$'),
  jours_fenetre integer NULL CHECK (jours_fenetre IS NULL OR jours_fenetre BETWEEN 1 AND 180),
  lancement date NULL,
  cadence_alerte_jours integer NOT NULL CHECK (cadence_alerte_jours BETWEEN 1 AND 365),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  modifie_par text NOT NULL CHECK (btrim(modifie_par) <> ''),
  CONSTRAINT gestion_suivi_reglage_creneau_chk CHECK (heure_fin > heure_debut)
);

CREATE TABLE IF NOT EXISTS gestion_suivi_reglage_relance (
  suivi text NOT NULL REFERENCES gestion_suivi_reglage(suivi),
  modele text NOT NULL CHECK (modele ~ '^[a-z_0-9]+$'),
  delai_jours integer NOT NULL CHECK (delai_jours BETWEEN 1 AND 365),
  max_relances integer NOT NULL CHECK (max_relances BETWEEN 0 AND 20),
  modele_relance text NOT NULL CHECK (modele_relance ~ '^[a-z_0-9]+$'),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  modifie_par text NOT NULL CHECK (btrim(modifie_par) <> ''),
  PRIMARY KEY (suivi, modele)
);

CREATE TABLE IF NOT EXISTS gestion_suivi_reglage_journal (
  id bigserial PRIMARY KEY,
  suivi text NOT NULL CONSTRAINT gestion_suivi_reglage_journal_suivi_chk CHECK (suivi IN ('entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  champ text NOT NULL,
  libelle text NOT NULL,
  ancienne text NOT NULL,
  nouvelle text NOT NULL,
  pose_le timestamptz NOT NULL DEFAULT now(),
  pose_par_id bigint NULL,
  pose_par text NOT NULL CHECK (btrim(pose_par) <> '')
);
CREATE INDEX IF NOT EXISTS gestion_suivi_reglage_journal_der ON gestion_suivi_reglage_journal (suivi, pose_le DESC, id DESC);

CREATE TABLE IF NOT EXISTS gestion_suivi_envoi (
  id bigserial PRIMARY KEY,
  suivi text NOT NULL CONSTRAINT gestion_suivi_envoi_suivi_chk CHECK (suivi IN ('entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  personne text NOT NULL CHECK (personne ~ '^p?[0-9]+$'),
  echeance text NOT NULL,
  sorte text NOT NULL CONSTRAINT gestion_suivi_envoi_sorte_chk CHECK (sorte IN ('premier', 'relance', 'arret')),
  rang integer NULL CHECK (rang IS NULL OR rang >= 1),
  modele text NULL,
  raison text NULL CONSTRAINT gestion_suivi_envoi_raison_chk CHECK (raison IS NULL OR raison IN ('justificatif', 'relances_epuisees', 'adresse_manquante')),
  jour date NOT NULL,
  cle_idempotence text NULL,
  pose_le timestamptz NOT NULL DEFAULT now(),
  pose_par text NOT NULL CHECK (btrim(pose_par) <> ''),
  CONSTRAINT gestion_suivi_envoi_forme_chk CHECK ((sorte = 'arret') = (raison IS NOT NULL) AND (sorte = 'relance') = (rang IS NOT NULL))
);
-- 🔴 jamais deux mails automatiques au même destinataire le même jour (premier envoi ou relance)
CREATE UNIQUE INDEX IF NOT EXISTS gestion_suivi_envoi_un_par_jour ON gestion_suivi_envoi (suivi, lot_id, personne, jour) WHERE sorte IN ('premier', 'relance');
CREATE INDEX IF NOT EXISTS gestion_suivi_envoi_ligne ON gestion_suivi_envoi (suivi, lot_id, personne, jour);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['gestion_suivi_reglage_journal', 'gestion_suivi_envoi'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_ajout_seul', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser()', t || '_ajout_seul', t);
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_no_truncate', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser()', t || '_no_truncate', t);
  END LOOP;
END $$;
-- les réglages se modifient (la page), jamais ne s'effacent
DROP TRIGGER IF EXISTS gestion_suivi_reglage_no_delete ON gestion_suivi_reglage;
CREATE TRIGGER gestion_suivi_reglage_no_delete BEFORE DELETE ON gestion_suivi_reglage FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_suivi_reglage_relance_no_delete ON gestion_suivi_reglage_relance;
CREATE TRIGGER gestion_suivi_reglage_relance_no_delete BEFORE DELETE ON gestion_suivi_reglage_relance FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();

-- ── LES VALEURS ACTUELLES DU CODE, COMME VALEURS PAR DÉFAUT ──────────────────────────────────────────────────────────────────────────────────────────────
INSERT INTO gestion_suivi_reglage (suivi, jours_avant, heure_debut, heure_fin, report_jour_ouvre, modele_premier, relances_actives, periodicites,
                                   echeance_mois_jour, jours_fenetre, lancement, cadence_alerte_jours, modifie_par) VALUES
  ('entretiens',          45, 9, 11, true, 'rappel',  false, '{"chaudiere": 12, "ramonage": 12, "autre": 12}'::jsonb, NULL, NULL, NULL, 15, 'migration 541 (valeurs d''avant)'),
  ('assurance_locataire', 15, 9, 11, true, 'rappel',  false, '{"defaut": 12}'::jsonb,                                 NULL, NULL, NULL, 15, 'migration 541 (valeurs d''avant)'),
  ('assurance_pno',       15, 9, 11, true, 'rappel',  false, '{"defaut": 12}'::jsonb,                                 NULL, NULL, NULL, 15, 'migration 541 (valeurs d''avant)'),
  ('taxe_fonciere',       30, 9, 11, true, 'demande', false, '{}'::jsonb,                                             '10-15', 30, DATE '2026-12-02', 15, 'migration 541 (valeurs d''avant)')
ON CONFLICT (suivi) DO NOTHING;

INSERT INTO gestion_suivi_reglage_relance (suivi, modele, delai_jours, max_relances, modele_relance, modifie_par)
SELECT s, m, 15, 3, m, 'migration 541 (valeurs d''avant)'
  FROM (VALUES ('entretiens', 'rappel'), ('entretiens', 'relance'), ('entretiens', 'depasse'), ('entretiens', 'depasse_2'), ('entretiens', 'depasse_n'),
               ('assurance_locataire', 'rappel'), ('assurance_locataire', 'relance'), ('assurance_locataire', 'depasse'), ('assurance_locataire', 'depasse_2'), ('assurance_locataire', 'depasse_n'),
               ('assurance_pno', 'rappel'), ('assurance_pno', 'relance'), ('assurance_pno', 'depasse'), ('assurance_pno', 'depasse_2'), ('assurance_pno', 'depasse_n'),
               ('taxe_fonciere', 'demande'), ('taxe_fonciere', 'rappel'), ('taxe_fonciere', 'depasse')) AS v(s, m)
ON CONFLICT (suivi, modele) DO NOTHING;

COMMENT ON TABLE gestion_suivi_reglage IS 'Réglages de chaque suivi (premier mail, relances, périodicité, échéance TF, cadence des alertes) ; valeurs d''avant insérées — migration 541.';
COMMENT ON TABLE gestion_suivi_reglage_relance IS 'Réglage des relances automatiques par modèle prérempli de chaque suivi — migration 541.';
COMMENT ON TABLE gestion_suivi_reglage_journal IS 'Journal des modifications des réglages des suivis (qui, quand, ancienne → nouvelle) ; ajout seul — migration 541.';
COMMENT ON TABLE gestion_suivi_envoi IS 'Journal des envois automatiques par échéance (premier, relance n°k, arrêt et sa raison) ; ajout seul — migration 541.';

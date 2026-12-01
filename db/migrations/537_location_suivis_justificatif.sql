-- 537_location_suivis_justificatif.sql — 🔴🔴 LE MOTEUR COMMUN DES SUIVIS ANNUELS DE JUSTIFICATIF : SES TABLES (Assurance locataire, Assurance PNO, Taxe foncière)
-- (demande d'Arno du 01/12/2026, 21h28 : « dupliquer toute la fonctionnalité "Entretien" […] AUCUNE copie […] Chaque suivi est une configuration de ce
-- moteur »).
--
-- POURQUOI DES TABLES COMMUNES : les Entretiens gardent leurs tables (526 à 536 — aucune donnée ne bouge, comportement strictement identique) ; les trois
-- nouveaux suivis partagent UN jeu de tables, chaque ligne portant son suivi (`suivi`). Une table par usage, comme pour les Entretiens :
--   · gestion_suivi_interrupteur : les interrupteurs de Paramètres (rappels, alertes internes, alerte « date à renseigner »), une ligne par bascule ;
--     AUCUNE ligne = DÉSACTIVÉ (décision d'Arno : désactivés par défaut) ;
--   · gestion_suivi_mail : le lien envoi ↔ ligne de la boîte annexe (la règle des boîtes annexes, d7135da6) ;
--   · gestion_suivi_justificatif : « Justificatif reçu » (l'échéance couverte, la date du justificatif, la pièce) — c'est lui qui rend une ligne « À jour » ;
--   · gestion_suivi_appel : « Noter un appel » ;
--   · gestion_suivi_rappel, gestion_suivi_alerte, gestion_suivi_alerte_date : les traces des envois automatiques (une fois par échéance, par rang) ;
--   · gestion_suivi_passage : le journal de chaque passage automatique.
-- TOUTES EN AJOUT SEUL (déclencheurs contre UPDATE, DELETE et TRUNCATE : `gestion_ajout_seul_refuser`). AUCUNE ligne existante n'est touchée.
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE. ⚠️ LE CODE NE DÉPEND PAS DE CETTE MIGRATION : sans elle, les trois écrans disent « Mise à jour de la base à
-- appliquer (migration 537) » et rien ne s'écrit.

CREATE TABLE IF NOT EXISTS gestion_suivi_interrupteur (
  id bigserial PRIMARY KEY,
  suivi text NOT NULL CONSTRAINT gestion_suivi_interrupteur_suivi_chk CHECK (suivi IN ('assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  sorte text NOT NULL CONSTRAINT gestion_suivi_interrupteur_sorte_chk CHECK (sorte IN ('rappel', 'alerte', 'alerte_date')),
  actif boolean NOT NULL,
  pose_le timestamptz NOT NULL DEFAULT now(),
  pose_par text NOT NULL CHECK (btrim(pose_par) <> '')
);
CREATE INDEX IF NOT EXISTS gestion_suivi_interrupteur_der ON gestion_suivi_interrupteur (suivi, sorte, pose_le DESC, id DESC);

CREATE TABLE IF NOT EXISTS gestion_suivi_mail (
  id bigserial PRIMARY KEY,
  suivi text NOT NULL CONSTRAINT gestion_suivi_mail_suivi_chk CHECK (suivi IN ('assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  locataire_id bigint NULL REFERENCES gestion_annuaire_locataire(id),
  proprietaire_id bigint NULL REFERENCES gestion_annuaire_proprietaire(id),
  cle_idempotence text NOT NULL,
  modele text NULL CONSTRAINT gestion_suivi_mail_modele_chk CHECK (modele IS NULL OR modele ~ '^(p_)?(demande|rappel|relance|depasse|depasse_2|depasse_n|appel_echange|appel_message)$'),
  origine text NOT NULL DEFAULT 'manuel' CONSTRAINT gestion_suivi_mail_origine_chk CHECK (origine IN ('manuel', 'automatique')),
  demande_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gestion_suivi_mail_personne_chk CHECK (locataire_id IS NOT NULL OR proprietaire_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS gestion_suivi_mail_cle ON gestion_suivi_mail (cle_idempotence);
CREATE INDEX IF NOT EXISTS gestion_suivi_mail_ligne ON gestion_suivi_mail (suivi, lot_id, demande_le);

CREATE TABLE IF NOT EXISTS gestion_suivi_justificatif (
  id bigserial PRIMARY KEY,
  suivi text NOT NULL CONSTRAINT gestion_suivi_justificatif_suivi_chk CHECK (suivi IN ('assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  -- Assurance locataire : le locataire (et son occupation) ; Assurance PNO, Taxe foncière : NULL (le bien)
  locataire_id bigint NULL REFERENCES gestion_annuaire_locataire(id),
  occupation_id bigint NULL REFERENCES gestion_annuaire_occupation(id),
  -- l'échéance couverte par le justificatif (la date anniversaire de l'année concernée)
  echeance date NOT NULL,
  date_justificatif date NOT NULL,
  periodicite_mois integer NOT NULL CHECK (periodicite_mois BETWEEN 1 AND 120),
  piece_id bigint REFERENCES gestion_piece(id),
  cle_stockage text,
  nom text NOT NULL CHECK (btrim(nom) <> ''),
  type_mime text,
  taille bigint,
  saisi_le timestamptz NOT NULL DEFAULT now(),
  saisi_par bigint,
  saisi_par_libelle text NOT NULL CHECK (btrim(saisi_par_libelle) <> ''),
  CONSTRAINT gestion_suivi_justificatif_piece_chk CHECK (piece_id IS NOT NULL OR cle_stockage IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS gestion_suivi_justificatif_lot ON gestion_suivi_justificatif (suivi, lot_id, echeance DESC);
-- une échéance n'est couverte qu'une fois (par personne pour l'assurance locataire, par bien sinon)
CREATE UNIQUE INDEX IF NOT EXISTS gestion_suivi_justificatif_une_fois ON gestion_suivi_justificatif (suivi, lot_id, coalesce(locataire_id, 0), echeance);

CREATE TABLE IF NOT EXISTS gestion_suivi_appel (
  id bigserial PRIMARY KEY,
  suivi text NOT NULL CONSTRAINT gestion_suivi_appel_suivi_chk CHECK (suivi IN ('assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  locataire_id bigint NULL REFERENCES gestion_annuaire_locataire(id),
  proprietaire_id bigint NULL REFERENCES gestion_annuaire_proprietaire(id),
  appele_le timestamptz NOT NULL,
  resultat text NOT NULL CONSTRAINT gestion_suivi_appel_resultat_chk CHECK (resultat IN ('joint', 'messagerie', 'injoignable', 'promet_facture')),
  commentaire text NULL CHECK (commentaire IS NULL OR length(commentaire) <= 2000),
  saisi_le timestamptz NOT NULL DEFAULT now(),
  saisi_par bigint NULL,
  saisi_par_libelle text NOT NULL CHECK (btrim(saisi_par_libelle) <> ''),
  CONSTRAINT gestion_suivi_appel_personne_chk CHECK (locataire_id IS NOT NULL OR proprietaire_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS gestion_suivi_appel_ligne ON gestion_suivi_appel (suivi, lot_id, appele_le DESC);

-- la personne d'une trace : « 12 » (locataire) ou « p12 » (propriétaire)
CREATE TABLE IF NOT EXISTS gestion_suivi_rappel (
  id bigserial PRIMARY KEY,
  suivi text NOT NULL CONSTRAINT gestion_suivi_rappel_suivi_chk CHECK (suivi IN ('assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  personne text NOT NULL CHECK (personne ~ '^p?[0-9]+$'),
  echeance date NOT NULL,
  cle_idempotence text NOT NULL,
  trace_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS gestion_suivi_rappel_une_fois ON gestion_suivi_rappel (suivi, lot_id, personne, echeance);

CREATE TABLE IF NOT EXISTS gestion_suivi_alerte (
  id bigserial PRIMARY KEY,
  suivi text NOT NULL CONSTRAINT gestion_suivi_alerte_suivi_chk CHECK (suivi IN ('assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  personne text NOT NULL CHECK (personne ~ '^p?[0-9]+$'),
  echeance date NOT NULL,
  rang integer NOT NULL CHECK (rang >= 1),
  jour date NOT NULL,
  cle_idempotence text NOT NULL,
  trace_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS gestion_suivi_alerte_une_fois ON gestion_suivi_alerte (suivi, lot_id, personne, echeance, rang);
CREATE INDEX IF NOT EXISTS gestion_suivi_alerte_lot ON gestion_suivi_alerte (suivi, lot_id, jour);

CREATE TABLE IF NOT EXISTS gestion_suivi_alerte_date (
  id bigserial PRIMARY KEY,
  suivi text NOT NULL CONSTRAINT gestion_suivi_alerte_date_suivi_chk CHECK (suivi IN ('assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id),
  personne text NOT NULL CHECK (personne ~ '^p?[0-9]+$'),
  cle_idempotence text NOT NULL,
  trace_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS gestion_suivi_alerte_date_une_fois ON gestion_suivi_alerte_date (suivi, lot_id, personne);

CREATE TABLE IF NOT EXISTS gestion_suivi_passage (
  id bigserial PRIMARY KEY,
  suivi text NOT NULL CONSTRAINT gestion_suivi_passage_suivi_chk CHECK (suivi IN ('assurance_locataire', 'assurance_pno', 'taxe_fonciere')),
  envoi text NOT NULL CONSTRAINT gestion_suivi_passage_envoi_chk CHECK (envoi IN ('rappel', 'alerte', 'alerte_date')),
  jour date NOT NULL,
  sorte text NOT NULL CONSTRAINT gestion_suivi_passage_sorte_chk CHECK (sorte IN ('passage', 'interrupteur_coupe', 'echec')),
  envoyes integer NOT NULL DEFAULT 0 CHECK (envoyes >= 0),
  ignores integer NOT NULL DEFAULT 0 CHECK (ignores >= 0),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  passe_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gestion_suivi_passage_jour ON gestion_suivi_passage (suivi, envoi, jour DESC, id DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['gestion_suivi_interrupteur', 'gestion_suivi_mail', 'gestion_suivi_justificatif', 'gestion_suivi_appel', 'gestion_suivi_rappel',
                           'gestion_suivi_alerte', 'gestion_suivi_alerte_date', 'gestion_suivi_passage'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_ajout_seul', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser()', t || '_ajout_seul', t);
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_no_truncate', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser()', t || '_no_truncate', t);
  END LOOP;
END $$;

COMMENT ON TABLE gestion_suivi_mail IS 'Mails partis de la boîte annexe d''une ligne d''un suivi annuel de justificatif (assurance locataire, PNO, taxe foncière) ; ajout seul — migration 537.';
COMMENT ON TABLE gestion_suivi_justificatif IS 'Justificatifs reçus des suivis annuels (échéance couverte, date, pièce) : ce qui rend une ligne « À jour » ; ajout seul — migration 537.';
COMMENT ON TABLE gestion_suivi_interrupteur IS 'Interrupteurs des suivis annuels (rappels, alertes internes, date à renseigner) ; aucune ligne = désactivé ; ajout seul — migration 537.';

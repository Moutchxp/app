-- 556_gestion_nouveautes_collegues.sql — 🔴🔴 LES ÉVÉNEMENTS GÉRÉS À PLUSIEURS : CE QUE LES COLLÈGUES ONT AJOUTÉ OU MODIFIÉ (Arno, 13/12/2026).
-- « Lorsqu'un événement ouvert par un collègue est enrichi d'un commentaire ou d'un carré d'étape par un autre collègue, la ligne d'événement est
-- cerclée de rouge […]. Le collègue à l'initiative de l'ouverture voit les événements modifiés cerclés de rouge, et lorsqu'il rentre dans
-- l'événement, les dernières modifications faites par un autre collègue sont en rouge. »
--
-- CE QUI EXISTE DÉJÀ ET SERT TEL QUEL : qui a AJOUTÉ une note ou un carré (`gestion_monga_etape.cree_par`, `cree_le` — une personne ; NULL pour
-- Monga et les reprises) et qui a ouvert l'événement (`gestion_evenement.ouvert_par`, la règle commune de `ouvreurEvenementRepo`).
-- CE QUI MANQUAIT, et rien d'autre :
--   ① `gestion_evenement_visite` — UNE LIGNE PAR OUVERTURE de la fiche d'un événement (la personne, l'événement, l'instant) : c'est elle qui vaut
--     « vu ». Rien n'est jamais effacé (l'historique des visites est gardé). Le « vu » d'avant (`gestion_evenement_vu`, 316, le badge « Mis à
--     jour par Monga ») n'est pas touché : il écrase sa date et marque vus tous les événements d'un bien, ce n'est pas la même règle ;
--   ② `gestion_etape_modification` — UNE LIGNE PAR MODIFICATION, PAR UNE PERSONNE, du contenu d'une note ou d'un carré (le texte, la date, le
--     type, le montant, la correction d'une étape automatique). `maj_le` / `maj_par_libelle` ne le disaient pas : un libellé sans compte, et le
--     réordonnancement de la frise les touche sur toutes les cartes. Aucun remplissage rétroactif : une modification d'avant n'est jamais signalée ;
--   ③ `gestion_nouveautes_depart` — l'instant de mise en service (une ligne) : les ajouts d'avant ne sont jamais « non vus » (aucune visite
--     n'était enregistrée — rien n'est deviné) ; « Toutes les modifications tiers » les montre, puisque leur auteur est connu.
--
-- ADDITIVE : trois tables neuves, leurs index, leurs déclencheurs (la fonction de refus de la 370). Aucune table existante n'est modifiée ;
-- aucune ligne existante n'est touchée. Sans elle, rien ne s'affiche et tout se comporte exactement comme avant. Pas de BEGIN/COMMIT (psql -1).
-- IDEMPOTENTE.
CREATE TABLE IF NOT EXISTS gestion_evenement_visite (
  id              bigserial   PRIMARY KEY,
  evenement_id    bigint      NOT NULL REFERENCES gestion_evenement(id),
  utilisateur_id  bigint      NOT NULL REFERENCES admin_utilisateur(id),
  visite_le       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gestion_evenement_visite_idx ON gestion_evenement_visite (evenement_id, utilisateur_id, visite_le DESC);

CREATE TABLE IF NOT EXISTS gestion_etape_modification (
  id           bigserial   PRIMARY KEY,
  etape_id     bigint      NOT NULL REFERENCES gestion_monga_etape(id),
  par          bigint      NOT NULL REFERENCES admin_utilisateur(id),
  par_libelle  text        NOT NULL CHECK (btrim(par_libelle) <> ''),
  geste        text        NOT NULL CHECK (geste IN ('modification', 'montant', 'correction')),
  le           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gestion_etape_modification_etape_idx ON gestion_etape_modification (etape_id, le DESC);

CREATE TABLE IF NOT EXISTS gestion_nouveautes_depart (
  id      smallint    PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  depuis  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO gestion_nouveautes_depart (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS gestion_evenement_visite_ajout_seul ON gestion_evenement_visite;
CREATE TRIGGER gestion_evenement_visite_ajout_seul BEFORE UPDATE OR DELETE ON gestion_evenement_visite
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_evenement_visite_no_truncate ON gestion_evenement_visite;
CREATE TRIGGER gestion_evenement_visite_no_truncate BEFORE TRUNCATE ON gestion_evenement_visite
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_etape_modification_ajout_seul ON gestion_etape_modification;
CREATE TRIGGER gestion_etape_modification_ajout_seul BEFORE UPDATE OR DELETE ON gestion_etape_modification
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_etape_modification_no_truncate ON gestion_etape_modification;
CREATE TRIGGER gestion_etape_modification_no_truncate BEFORE TRUNCATE ON gestion_etape_modification
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_nouveautes_depart_ajout_seul ON gestion_nouveautes_depart;
CREATE TRIGGER gestion_nouveautes_depart_ajout_seul BEFORE UPDATE OR DELETE ON gestion_nouveautes_depart
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_nouveautes_depart_no_truncate ON gestion_nouveautes_depart;
CREATE TRIGGER gestion_nouveautes_depart_no_truncate BEFORE TRUNCATE ON gestion_nouveautes_depart
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

COMMENT ON TABLE gestion_evenement_visite IS 'Une ligne par ouverture de la fiche d''un événement (personne, événement, instant) — vaut « vu » pour les nouveautés des collègues (migration 556, ajout seul).';
COMMENT ON TABLE gestion_etape_modification IS 'Une ligne par modification, par une personne, du contenu d''une note ou d''un carré de la frise (migration 556, ajout seul).';
COMMENT ON TABLE gestion_nouveautes_depart IS 'Mise en service du suivi des nouveautés des collègues : ce qui précède n''est jamais « non vu » (migration 556).';

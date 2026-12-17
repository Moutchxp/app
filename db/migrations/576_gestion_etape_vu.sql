-- 576_gestion_etape_vu.sql — 🔴🔴 « VU », ÉLÉMENT PAR ÉLÉMENT, VERSION PAR VERSION (Arno, 17/12/2026).
-- « lorsqu'un collègue apporte des informations ou des modifications dans un événement qui n'a pas été créé par lui, alors le créateur de
-- l'événement reçoit une alerte » : l'alerte du créateur ne s'éteint plus à l'ouverture de la fiche, mais quand il a dit « Vu » sur CHAQUE élément
-- (note ou carré) qu'un collègue a ajouté ou modifié ; un élément vu, de nouveau ajouté / modifié par un collègue, redevient non vu.
--
-- CE QUI EXISTE DÉJÀ ET SERT TEL QUEL (556) : les ajouts (`gestion_monga_etape.cree_par`), les modifications par une personne
-- (`gestion_etape_modification`), les visites de la fiche (`gestion_evenement_visite`), la mise en service (`gestion_nouveautes_depart`).
-- Le « vu » de la 316 (`gestion_evenement_vu`, le badge « Mis à jour par Monga ») n'est pas touché : ce n'est pas la même règle.
-- CE QUI MANQUAIT, et rien d'autre :
--   ① `gestion_etape_vu` — UNE LIGNE PAR « VU » : l'élément, l'événement, la VERSION vue (« ajout », ou « m<n° de la modification> »), l'instant de
--     cette version, qui a vu, quand. Ajout seul : rien n'est jamais effacé. Une version vue l'est une fois par personne (index unique) ;
--   ② `gestion_etape_vu_depart` — l'instant de mise en service (une ligne) : les visites faites AVANT valent encore « vu » pour ce qu'elles avaient
--     vu (la règle de la 556) ; après, seul « Vu » éteint — personne ne retrouve d'alerte sur ce qu'il avait déjà vu.
--
-- ADDITIVE : deux tables neuves, leurs index, leurs déclencheurs (la fonction de refus de la 370). Aucune table existante n'est modifiée ; aucune
-- ligne existante n'est touchée. Sans elle, tout se comporte exactement comme avant (le « vu » par la visite). Pas de BEGIN/COMMIT (psql -1).
-- IDEMPOTENTE.
CREATE TABLE IF NOT EXISTS gestion_etape_vu (
  id            bigserial   PRIMARY KEY,
  evenement_id  bigint      NOT NULL REFERENCES gestion_evenement(id),
  etape_id      bigint      NOT NULL REFERENCES gestion_monga_etape(id),
  version       text        NOT NULL CHECK (version ~ '^(ajout|m[1-9][0-9]*)$'),
  version_le    timestamptz NOT NULL,
  par           bigint      NOT NULL REFERENCES admin_utilisateur(id),
  par_libelle   text        NOT NULL CHECK (btrim(par_libelle) <> ''),
  vu_le         timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS gestion_etape_vu_une_fois ON gestion_etape_vu (etape_id, version, par);
CREATE INDEX IF NOT EXISTS gestion_etape_vu_evenement_idx ON gestion_etape_vu (evenement_id, par);

CREATE TABLE IF NOT EXISTS gestion_etape_vu_depart (
  id      smallint    PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  depuis  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO gestion_etape_vu_depart (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS gestion_etape_vu_ajout_seul ON gestion_etape_vu;
CREATE TRIGGER gestion_etape_vu_ajout_seul BEFORE UPDATE OR DELETE ON gestion_etape_vu
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_etape_vu_no_truncate ON gestion_etape_vu;
CREATE TRIGGER gestion_etape_vu_no_truncate BEFORE TRUNCATE ON gestion_etape_vu
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_etape_vu_depart_ajout_seul ON gestion_etape_vu_depart;
CREATE TRIGGER gestion_etape_vu_depart_ajout_seul BEFORE UPDATE OR DELETE ON gestion_etape_vu_depart
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_etape_vu_depart_no_truncate ON gestion_etape_vu_depart;
CREATE TRIGGER gestion_etape_vu_depart_no_truncate BEFORE TRUNCATE ON gestion_etape_vu_depart
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

COMMENT ON TABLE gestion_etape_vu IS 'Un « Vu » du créateur sur un élément de la frise (note ou carré) ajouté ou modifié par un collègue : la version vue, qui, quand (migration 576, ajout seul).';
COMMENT ON TABLE gestion_etape_vu_depart IS 'Mise en service du « Vu » par élément : les visites d''avant valent encore « vu » pour ce qu''elles avaient vu (migration 576).';

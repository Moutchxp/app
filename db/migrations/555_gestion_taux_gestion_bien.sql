-- 555_gestion_taux_gestion_bien.sql — 🔴🔴 LE TAUX DE GESTION D'UN BIEN SANS LOCATAIRE (décision d'Arno du 13/12/2026).
-- « Je ne vois pas où modifier ou saisir le taux de gestion. Il faut pouvoir le faire pour tous les biens que l'on rentre (chaque bien
-- indépendamment, avec un taux par défaut à 4,5 % HT). »
--
-- LA SOURCE RESTE UNIQUE : le taux que lisent tous les tableaux (Nouvelles gestions du mois, Portefeuille, tuile, mail « Valorisation ») est
-- celui des CONDITIONS DU BAIL (`gestion_location_conditions`, migration 370, ajout seul). Un bien loué se règle là, et seulement là.
-- Un bien EN GESTION SANS LOCATAIRE n'a pas de bail, donc nulle part où ranger son taux : c'est le seul cas que couvre cette table. Le taux
-- qu'elle garde est celui que la Location PROPOSE au bail suivant (avant la location précédente, WIPPIMMO et le réglage agence, s'il est plus
-- récent qu'eux) ; à l'entrée du locataire, il est écrit dans les conditions du bail, qui redeviennent la source.
--
-- UNE LIGNE PAR DÉCISION — jamais modifiée ni effacée (déclencheurs : la fonction de refus de la 370, comme les conditions) : la plus récente
-- fait foi, les précédentes restent (« ancienne valeur gardée »). Le journal du bien (« Mandat — Taux de gestion : avant → après ») dit qui et quand.
--   · `taux_gestion_ht`   le taux HT en % (ex. 4,5) ; `base` : « cc » (charges comprises) ou « hc » (hors charges) ;
--   · `motif`             d'où vient la ligne (« à la création du bien (« Nouveau bien ») », « à « Modifier le bien » ») ;
--   · `saisi_par*`        le compte et son libellé.
--
-- ADDITIVE : une table neuve, son index, ses déclencheurs. Aucune table existante n'est modifiée ; aucune ligne existante n'est touchée.
-- Sans elle, un bien loué se règle comme avant (sur les conditions de son bail) et le champ n'est pas proposé pour un bien sans locataire.
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE.
CREATE TABLE IF NOT EXISTS gestion_lot_taux_gestion (
  id                  bigserial   PRIMARY KEY,
  lot_id              bigint      NOT NULL REFERENCES gestion_annuaire_lot(id),
  taux_gestion_ht     numeric     NOT NULL CHECK (taux_gestion_ht >= 0 AND taux_gestion_ht <= 100),
  base                text        NOT NULL CHECK (base IN ('cc', 'hc')),
  motif               text,
  saisi_le            timestamptz NOT NULL DEFAULT now(),
  saisi_par           bigint      REFERENCES admin_utilisateur(id),
  saisi_par_libelle   text        NOT NULL CHECK (btrim(saisi_par_libelle) <> '')
);
CREATE INDEX IF NOT EXISTS gestion_lot_taux_gestion_lot_idx ON gestion_lot_taux_gestion (lot_id, id DESC);

DROP TRIGGER IF EXISTS gestion_lot_taux_gestion_ajout_seul ON gestion_lot_taux_gestion;
CREATE TRIGGER gestion_lot_taux_gestion_ajout_seul BEFORE UPDATE OR DELETE ON gestion_lot_taux_gestion
  FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser();
DROP TRIGGER IF EXISTS gestion_lot_taux_gestion_no_truncate ON gestion_lot_taux_gestion;
CREATE TRIGGER gestion_lot_taux_gestion_no_truncate BEFORE TRUNCATE ON gestion_lot_taux_gestion
  FOR EACH STATEMENT EXECUTE FUNCTION gestion_ajout_seul_refuser();

COMMENT ON TABLE gestion_lot_taux_gestion IS 'Taux de gestion HT d''un bien EN GESTION SANS LOCATAIRE (migration 555, ajout seul) : proposé au bail suivant ; un bien loué se règle sur les conditions de son bail (370), la source des tableaux.';
COMMENT ON COLUMN gestion_lot_taux_gestion.taux_gestion_ht IS 'Taux de gestion HT en % (ex. 4,5) — la ligne la plus récente fait foi.';
COMMENT ON COLUMN gestion_lot_taux_gestion.base IS 'Base des honoraires : cc (charges comprises) ou hc (hors charges).';

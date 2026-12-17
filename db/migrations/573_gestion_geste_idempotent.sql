-- 573_gestion_geste_idempotent.sql — UNE CLÉ PAR GESTE POUR LES MAILS DE SERVICE (décision d'Arno, 17/12/2026).
--
-- LE BESOIN (Arno) : « je préfère avoir des petits trous sur les relèves que sur les envois mails ». Puis : les écrans qui déclenchent un mail de
-- service (complément propriétaire, relance d'invitation, décompte) « reçoivent une clé unique PAR CLIC, transmise au serveur et gardée par la même
-- garde d'idempotence que le composeur. Ils reprennent alors automatiquement comme le composeur […]. Un nouveau clic volontaire = une nouvelle clé. »
--
-- CE QU'ELLE FAIT, ET RIEN D'AUTRE : une table neuve, `gestion_geste_idempotent` — UNE ligne par clé reçue (la clé est la clé primaire : la base
-- tranche, jamais le code, exactement comme `gestion_envoi.cle_idempotence` et `gestion_envoi_file.cle_idempotence` pour le composeur). La ligne est
-- posée AVANT le geste (`INSERT … ON CONFLICT DO NOTHING`) ; une clé déjà reçue ne refait rien et rend la réponse de la première fois (`statut`,
-- `reponse`), posée à la fin du geste (`fini_le`). Un geste jamais fini (serveur arrêté au milieu) se reconnaît à `fini_le` NULL et à son âge.
-- Ni mail, ni brouillon ici : c'est un registre technique. Aucune table existante modifiée, aucune ligne lue ni touchée. IDEMPOTENTE.
-- Pas de BEGIN/COMMIT : la mise à jour l'enveloppe dans UNE transaction avec son inscription. Sans elle, le code tourne comme avant (sonde
-- `gesteIdempotentDisponible`) : un geste s'exécute sans garde, et l'écran le sait par l'absence de `deja`.
--
-- RÉVERSIBLE : DROP TABLE IF EXISTS gestion_geste_idempotent;

CREATE TABLE IF NOT EXISTS gestion_geste_idempotent (
  cle_idempotence text        PRIMARY KEY CHECK (length(cle_idempotence) BETWEEN 8 AND 100),
  action          text        NOT NULL CHECK (btrim(action) <> ''),
  auteur_id       bigint,
  auteur_libelle  text        NOT NULL DEFAULT '',
  cree_le         timestamptz NOT NULL DEFAULT now(),
  fini_le         timestamptz,
  statut          integer     CHECK (statut IS NULL OR statut BETWEEN 100 AND 599),
  reponse         jsonb
);

CREATE INDEX IF NOT EXISTS gestion_geste_idempotent_cree_idx ON gestion_geste_idempotent (cree_le);

COMMENT ON TABLE gestion_geste_idempotent IS 'Une clé par geste de mail de service (relance d''invitation, complément propriétaire, décompte — Arno, 17/12/2026) : la ligne est posée avant le geste, la réponse à la fin ; une clé déjà reçue ne refait rien et rend la réponse de la première fois. Registre technique — migration 573.';
COMMENT ON COLUMN gestion_geste_idempotent.cle_idempotence IS 'La clé fabriquée par l''écran à CHAQUE clic (8 à 100 caractères) ; la même à chaque tentative de la reprise automatique.';
COMMENT ON COLUMN gestion_geste_idempotent.action IS 'Le geste gardé (ex. location:relancer-invitation, complement:creer, complement:envoi_decompte).';
COMMENT ON COLUMN gestion_geste_idempotent.fini_le IS 'L''instant où le geste a rendu sa réponse ; NULL = encore en cours (ou interrompu par un arrêt du serveur).';
COMMENT ON COLUMN gestion_geste_idempotent.reponse IS 'La réponse rendue à l''écran la première fois (JSON) : rejouée telle quelle, avec deja = true, à toute tentative suivante de la même clé.';

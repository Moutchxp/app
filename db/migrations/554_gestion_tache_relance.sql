-- 554_gestion_tache_relance.sql — 🔴🔴 « RELANCER L'INVITATION » D'UN COLLÈGUE INVITÉ À UN RENDEZ-VOUS (décision d'Arno, 06/12/2026).
-- Sur les lignes « confié à <collègue> » d'un rendez-vous (pré-visite, état des lieux de sortie), une enveloppe renvoie au collègue LA MÊME
-- invitation : même rendez-vous, même invité, MÊME demande (`gestion_tache_demande`, jamais une nouvelle), un NOUVEAU lien personnel dans le mail
-- « Rappel : … » — et le lien du mail d'origine reste valable. La demande ne garde qu'UNE empreinte de jeton (`jeton_empreinte`) : les liens
-- émis par les relances vivent donc ICI, un par relance, et désignent la demande d'origine.
--
-- UNE LIGNE PAR RELANCE — c'est aussi son JOURNAL (qui a relancé, quel invité, quand, le statut d'avant, le refus qu'elle a rouvert) et la mesure
-- de l'anti-inondation (au plus une relance par invité toutes les 10 minutes) :
--   · `demande_id`        la demande relancée (la même qu'avant la relance : son statut repasse « en attente » si elle était « refusée ») ;
--   · `jeton_empreinte`   l'empreinte SHA-256 du lien de CETTE relance (le jeton n'existe en clair que dans le mail) ;
--   · `statut_avant`      « en_attente » ou « refusee » ; pour un refus : sa date, son auteur et son motif (`refus_*`), gardés ici parce que la
--                         demande, repassée « en attente », ne les porte plus (ils restent aussi dans l'historique de la tâche) ;
--   · `mail_etat`         ce qu'est devenu le mail « Rappel : … » (aucun, envoyé, échec…), `mail_erreur` : pourquoi il n'est pas parti.
-- Jamais effacée (déclencheurs : la fonction de refus de la 346, comme les demandes et les invités).
--
-- ADDITIVE : une table neuve, ses index, ses déclencheurs. Aucune table existante n'est modifiée ; aucune ligne existante n'est touchée.
-- Sans elle, l'enveloppe n'apparaît pas et tout se comporte exactement comme avant. Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE.
CREATE TABLE IF NOT EXISTS gestion_tache_relance (
  id                   bigserial   PRIMARY KEY,
  tache_id             bigint      NOT NULL REFERENCES gestion_tache(id),
  demande_id           bigint      NOT NULL REFERENCES gestion_tache_demande(id),
  invite_id            bigint      REFERENCES gestion_tache_invite(id),
  destinataire_id      bigint      REFERENCES admin_utilisateur(id),
  destinataire_libelle text        NOT NULL CHECK (btrim(destinataire_libelle) <> ''),
  statut_avant         text        NOT NULL CHECK (statut_avant IN ('en_attente', 'refusee')),
  refus_le             timestamptz,
  refus_par_libelle    text,
  refus_motif          text,
  jeton_empreinte      text        NOT NULL UNIQUE,
  auteur_id            bigint      REFERENCES admin_utilisateur(id),
  auteur_libelle       text        NOT NULL CHECK (btrim(auteur_libelle) <> ''),
  cree_le              timestamptz NOT NULL DEFAULT now(),
  mail_etat            text        NOT NULL DEFAULT 'aucun' CHECK (mail_etat IN ('aucun', 'desactive', 'envoye', 'echec', 'factice')),
  mail_le              timestamptz,
  mail_erreur          text,
  gmail_message_id     text
);
CREATE INDEX IF NOT EXISTS gestion_tache_relance_demande_idx ON gestion_tache_relance (demande_id);
CREATE INDEX IF NOT EXISTS gestion_tache_relance_tache_idx ON gestion_tache_relance (tache_id, cree_le);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'gestion_tache_relance_no_delete') THEN
    CREATE TRIGGER gestion_tache_relance_no_delete BEFORE DELETE ON gestion_tache_relance
      FOR EACH ROW EXECUTE FUNCTION gestion_tache_refuser_suppression();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'gestion_tache_relance_no_truncate') THEN
    CREATE TRIGGER gestion_tache_relance_no_truncate BEFORE TRUNCATE ON gestion_tache_relance
      FOR EACH STATEMENT EXECUTE FUNCTION gestion_tache_refuser_suppression();
  END IF;
END $$;

COMMENT ON TABLE gestion_tache_relance IS 'Relances d''une invitation à un rendez-vous (enveloppe « Relancer l''invitation », 06/12/2026) : une ligne par relance — le lien émis (empreinte), l''invité, l''auteur, la date, le statut d''avant. La demande relancée reste la même. Jamais effacée — migration 554.';
COMMENT ON COLUMN gestion_tache_relance.jeton_empreinte IS 'Empreinte SHA-256 du lien personnel de cette relance ; il désigne la demande d''origine (demande_id), dont le lien reste valable.';
COMMENT ON COLUMN gestion_tache_relance.statut_avant IS 'Le statut de la demande au moment de la relance : en_attente, ou refusee (elle repasse alors en attente à l''envoi).';

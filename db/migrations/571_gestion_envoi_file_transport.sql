-- 571_gestion_envoi_file_transport.sql — GESTION › FILE D'ENVOI (Arno, 16/12/2026, 21h36) : LES MAILS DE SERVICE PASSENT AUSSI PAR LA FILE.
--
-- LE BESOIN (Arno) : « Le complément propriétaire et les mails Addoc/Monga passent aussi par cette file (mêmes garanties), sans changer leur contenu. »
--
-- CE QU'ELLE FAIT, ET RIEN D'AUTRE : une colonne `transport jsonb` sur la file d'envoi (271). Un mail de SERVICE (complément propriétaire, Addoc/Monga,
-- tâches, portefeuille, invitations… — tout ce qui part par `transportParDefaut`) est tenté tout de suite comme avant ; s'il échoue, il est mis en file et
-- cette colonne garde ce que le travailleur doit reprendre tel quel : l'expéditeur (adresse, nom) et le Message-ID fabriqué par le service (celui qu'il a
-- journalisé : c'est par lui qu'il reconnaît les réponses). NULL = un envoi de la boîte (composeur), comme avant. Aucune ligne lue ni modifiée.
-- IDEMPOTENTE. Pas de BEGIN/COMMIT : la mise à jour l'enveloppe dans UNE transaction avec son inscription.
--
-- RÉVERSIBLE : ALTER TABLE gestion_envoi_file DROP COLUMN IF EXISTS transport;

ALTER TABLE gestion_envoi_file ADD COLUMN IF NOT EXISTS transport jsonb;

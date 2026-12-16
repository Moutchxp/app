-- 570_gestion_envoi_file_attente.sql — GESTION › FILE D'ENVOI (Arno, 16/12/2026, 21h36) : LA PROCHAINE TENTATIVE D'UN ENVOI.
--
-- LE BESOIN (Arno) : « Ma collègue […] me dit que parfois les mails qu'elle écrit ne partent pas. […] Je préfère avoir des petits trous sur les relèves que
-- sur les envois mails si je dois choisir. » Puis : « Nouvelles tentatives : 5 s, 20 s, 60 s, puis toutes les 2 min, sans limite de nombre ; plus JAMAIS de
-- retour en brouillon automatique. »
--
-- CE QU'ELLE FAIT, ET RIEN D'AUTRE : une colonne `prochaine_tentative_le` sur la file d'envoi (271) — l'instant avant lequel le travailleur ne reprend pas
-- une ligne dont la dernière tentative a échoué (5 s, 20 s, 60 s, puis 2 min). NULL = tout de suite (toutes les lignes d'avant, et toute ligne neuve). Un
-- index partiel sur ce qui attend encore : la file saine est vide, l'index aussi. Aucune ligne lue ni modifiée. IDEMPOTENTE. Pas de BEGIN/COMMIT : la mise
-- à jour l'enveloppe dans UNE transaction avec son inscription.
--
-- RÉVERSIBLE : DROP INDEX IF EXISTS gestion_envoi_file_attente_idx; ALTER TABLE gestion_envoi_file DROP COLUMN IF EXISTS prochaine_tentative_le;

ALTER TABLE gestion_envoi_file ADD COLUMN IF NOT EXISTS prochaine_tentative_le timestamptz;

CREATE INDEX IF NOT EXISTS gestion_envoi_file_attente_idx
  ON gestion_envoi_file (prochaine_tentative_le)
  WHERE etat IN ('attente', 'en_cours');

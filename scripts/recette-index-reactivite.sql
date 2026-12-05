-- ══ RECETTE SEULEMENT — INDEX DE LECTURE DE LA FRAÎCHEUR DES SOURCES (audit de réactivité, 05/12/2026) ═══════════════════════════════════════════════════════
-- La pastille « Sources de données » de l'accueil admin compte `adresse_ban` et lit sa date de dernière modification à CHAQUE affichage :
--   SELECT count(*), max(date_modification) FROM adresse_ban
-- Sans index, PostgreSQL relisait la table entière sur le disque (≈ 350 Mo, 0,3 à 0,56 s mesurés en recette). Avec cet index, le MÊME résultat exact est lu
-- dans l'index seul (≈ 12 Mo, 32 ms mesurés). Aucune donnée n'est touchée ; rien ne change à l'écran.
-- Idempotente (IF NOT EXISTS). RECETTE SEULEMENT (demande d’Arno) : hors de db/migrations, elle n’entre dans aucune mise à jour de la production.
-- Appliquer : psql -d svav_recette -f scripts/recette-index-reactivite.sql (appliquée le 05/12/2026).
-- (Pas de CONCURRENTLY : les migrations de ce dépôt tournent dans une transaction ; la création prend quelques secondes sur 1,8 million de lignes.)
CREATE INDEX IF NOT EXISTS adresse_ban_fraicheur ON adresse_ban (left(insee_commune, 2), date_modification);

-- 572_gestion_brouillon_envoi_non_abouti.sql — GESTION › BROUILLONS (Arno, 17/12/2026) : UN ENVOI QUI N'A PAS ATTEINT LE SERVEUR.
--
-- LE BESOIN (Arno) : « je préfère avoir des petits trous sur les relèves que sur les envois mails ». Puis : « si la requête d'envoi n'atteint pas le
-- serveur (pas de réponse, réseau coupé, serveur en redémarrage) […] réessayer automatiquement côté écran […] pendant 10 min. Après 10 min sans
-- succès : message clair, brouillon conservé, alerte à l'administrateur. Si l'onglet est fermé pendant l'attente, le brouillon reste marqué
-- « envoi non abouti » en tête de la boîte. »
--
-- CE QU'ELLE FAIT, ET RIEN D'AUTRE : deux colonnes sur gestion_brouillon (239) — `envoi_non_abouti_le`, l'instant où l'écran a constaté que l'envoi
-- n'aboutirait pas (serveur sans réponse pendant 10 minutes, ou fenêtre fermée pendant l'attente), et `envoi_non_abouti_motif` ('limite' ou
-- 'onglet_ferme'). NULL sur toutes les lignes d'avant et sur tout brouillon ordinaire. La liste des brouillons met ces lignes EN TÊTE ; un envoi qui
-- aboutit efface la marque. Aucune ligne lue ni modifiée. IDEMPOTENTE. Pas de BEGIN/COMMIT : la mise à jour l'enveloppe dans UNE transaction avec son
-- inscription.
--
-- RÉVERSIBLE : ALTER TABLE gestion_brouillon DROP COLUMN IF EXISTS envoi_non_abouti_motif, DROP COLUMN IF EXISTS envoi_non_abouti_le;

ALTER TABLE gestion_brouillon ADD COLUMN IF NOT EXISTS envoi_non_abouti_le timestamptz;

ALTER TABLE gestion_brouillon ADD COLUMN IF NOT EXISTS envoi_non_abouti_motif text;

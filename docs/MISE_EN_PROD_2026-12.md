# Mise en production du 06/12/2026 — de `0e5f49a7` à `2ed1ee66`

Mise en production demandée et autorisée par Arno le 06/12/2026, pour ce lot seulement. Arno a lancé lui-même chaque commande
du serveur (préfixe `!` dans Claude Code), une par une ; Claude a lu chaque sortie avant de donner la suivante. Règle du 30/11/2026
inchangée pour la suite : les commandes `ssh svav-prod` sont écrites par Claude et lancées par Arno.

Aucun secret n'apparaît dans ce document : les mots de passe sont générés sur le serveur et ne sont jamais affichés.

---

## 1. Inventaire (lecture seule)

### 1.1 État avant

| Point | Constat |
|---|---|
| Dépôt | `main` à jour avec `origin/main`, `origin/main` = `2ed1ee66` |
| Version en service | `0e5f49a7` (`/home/ubuntu/sansvisavis/releases/0e5f49a7…`), mise en service le 04/12/2026 à 21 h 21 |
| Dernière migration appliquée | `551_suivis_ecart_min_chaines_recalees.sql` |
| Base | `sansvisavis` sur `127.0.0.1:5432`, utilisateur de l'application `ubuntu` (ni superutilisateur, ni `CREATEROLE`) |
| PostgreSQL | 17.11, `password_encryption = scram-sha-256` |
| Caddy | v2.11.7, `authentification.sansvisavis.com { encode zstd gzip ; reverse_proxy 127.0.0.1:3000 }`, **aucune directive `log`** |
| Adresse publique des liens | `GESTION_URL_APPLICATION` = `SVAV_URL_PUBLIQUE` = `https://authentification.sansvisavis.com` (aucun tunnel) |
| `CADENCE_ENTETE_IP` | **déjà posée** : `x-forwarded-for` |
| `DATABASE_URL_COMPLEMENT` | absente |
| Rôle `svav_complement` | absent |
| Mode recette | aucune trace (`SVAV_RECETTE`, `RECETTE_*`) dans `/etc/svav`, les unités `svav*` et `shared/.env` |
| Minuteries | surveillance, veille, sauvegarde (03 h 30), analytics, archivage des fins, empreintes Drive : toutes présentes et passées récemment |

### 1.2 Les 42 commits depuis `0e5f49a7`

Location — fiche du bien
- Taxe foncière : montant de la dernière taxe et historique par année ; année de l'avis proposée, à confirmer d'un clic ; mise en page du bloc (4 commits).
- « Entretien à prévoir » : chaque entretien sur deux rangées lisibles.
- Formulaire du bien : flèches ▼ ▲ remises dans le bon sens, surface Carrez/Boutin et copropriété obligatoires.
- Claviers chiffrés sur téléphone pour les surfaces et montants.
- « Situation et accès dans l'immeuble » : champs alignés.
- Libellé « Dernière assemblée générale ordinaire ».
- Bloc 4 « Copropriété & ID fiscal » : trame grise sur les deux boutons.
- Surfaces : virgule ou point décimal, saisie ambiguë refusée.

Location — compléments propriétaire (nouveau module)
- Spécification, puis socle sécurisé : jeton en empreinte, rôle PostgreSQL dédié, page publique `/complement/…`.
- Modale « Il manque des informations », réponse recopiée dans la fiche, suivi « Compléments propriétaires » avec compteurs et historique.
- Correctifs de l'audit de sécurité, raccourcis, liste blanche de recette en dur, suivi jamais bloqué sur « Chargement… ».
- Salutation avec civilité, un seul geste « Valider » / « Refuser », texte de la page, classement automatique, une case « À demander » par bloc.
- Gabarit de bouton commun des mails, « Tout valider », étage en chiffres, « Retour complet », arrêt des rappels confirmé.
- Outils de suivi : tuile « Compléments propriétaires » retirée (demande d'Arno) ; cartouche « Relance Off » dans le suivi.

Location — préavis et rendez-vous
- Liste des préavis : cartouches empilés en une colonne, un seul format (le grand).
- Invités d'un rendez-vous : une ligne par invité (Confirmé, Accepté, En attente, Refusé).
- Un seul état du suivi des préavis (Location = Gestion), préavis de test compris.
- Refuser après avoir accepté, jusqu'à l'heure du rendez-vous ; déplacement : participation maintenue pour ceux qui avaient accepté.
- Pastille « Préavis » du menu = filtre « Alerte préavis ».
- Mails d'invitation : boutons en pleine largeur, note exacte, liens jamais valables après le rendez-vous.
- Modèles de mail du suivi : minuteur de défilement annulé au démontage.

Transverse
- Veille : une panne de DiDo ne fait plus échouer la veille ; la surveillance ne mitraille plus pour un échec isolé (`437ddfcc`, gabarit `svav-alerte@.service.in` modifié : les unités seront régénérées par la mise à jour).
- `next build --webpack` de nouveau complet (19 pages et routes) ; recette sous Turbopack (sans effet en production).

### 1.3 Migrations à appliquer (dans cet ordre)

| Migration | Contenu | Idempotente | Données existantes |
|---|---|---|---|
| `552_location_taxe_fonciere_montants.sql` | table `gestion_location_taxe_fonciere` (sans effacement), 3 colonnes de dates sur `gestion_suivi_reglage`, valeurs initiales sur la ligne `taxe_fonciere` si elles sont vides | oui (`IF NOT EXISTS`, gardes `DO`) | une seule ligne de réglage complétée, rien d'effacé |
| `553_location_complement_proprietaire.sql` | 6 tables `location_complement_*`, 4 fonctions publiques `SECURITY DEFINER`, droits d'exécution pour `svav_complement` | oui | aucune table existante touchée |

- Les `DROP CONSTRAINT / FUNCTION / TRIGGER IF EXISTS` de la 553 ne visent que ses propres objets, recréés aussitôt.
- La 553 crée le rôle seulement si l'utilisateur de la base a `CREATEROLE`. **Ce n'est pas le cas en production** : le rôle est
  donc créé en administrateur à l'étape 3, AVANT la migration, qui pose ensuite les droits d'exécution.
- `scripts/recette-index-reactivite.sql` n'est **pas** une migration et ne s'applique pas en production.

### 1.4 Réglages serveur exigés par le code

| Réglage | Décision |
|---|---|
| `DATABASE_URL_COMPLEMENT` | à poser (étape 3) : rôle `svav_complement`, mot de passe de 64 caractères hexadécimaux généré sur le serveur, jamais affiché |
| `CADENCE_ENTETE_IP` | déjà `x-forwarded-for` : **conservée**. Caddy 2.11 sans `trusted_proxies` ignore l'en-tête envoyé par un visiteur et le remplace par l'adresse réelle : il ne peut pas être usurpé |
| Adresse publique des liens | déjà le vrai domaine ; le code refuse un tunnel temporaire hors recette |
| Journaux Caddy | aucun journal d'accès (pas de directive `log`) : aucun jeton `/complement/` ni `/tache/reponse` ne peut y être écrit. **Rien n'est ajouté** : poser un journal pour le masquer créerait un relevé d'adresses qui n'existe pas aujourd'hui |
| `pg_hba.conf` | 4 lignes en tête : `svav_complement` admis sur la seule base `sansvisavis` (127.0.0.1 et ::1, scram-sha-256), refusé partout ailleurs |
| Liste blanche de recette | absente en production (aucune variable de recette) : envois réels |
| Exception d'agenda de recette | inactive : elle n'existe que si le mode recette est actif (`SVAV_RECETTE=1` et base `svav_recette`) |
| Unités de la veille (`437ddfcc`) | régénérées par la mise à jour (étape 8 du script serveur) |

### 1.5 Si une variable du module manque

Vérifié dans le code (`app/lib/location/complement/publicRepo.ts`) : sans `DATABASE_URL_COMPLEMENT`, ou avec une adresse qui ne
nomme pas `svav_complement`, la connexion publique n'est pas ouverte. La page `/complement/<jeton>` reste neutre, l'envoi d'une
demande est refusé avec un message clair, et il n'y a jamais de repli sur la connexion normale. Le reste du site n'en dépend pas.

---

## 2. Sauvegarde (procédure du projet : `scripts/bascule-sans-lidar.sh exporter`)

```
ssh -o BatchMode=yes svav-prod 'set -e; df -h /home | tail -1; D=/home/ubuntu/sauvegardes-maj/20261206-manuel-avant-2ed1ee66; mkdir -p $D; cd /home/ubuntu/sansvisavis/current; bash scripts/bascule-sans-lidar.sh exporter sansvisavis $D/base-sans-lidar.dump; ls -l $D/base-sans-lidar.dump; N=$(pg_restore --list $D/base-sans-lidar.dump | grep -vc "^;"); echo "$N entrees relues"; echo "$N entrees" > $D/LISTE_VERIFIEE'
```

| Point | Résultat |
|---|---|
| Emplacement | `/home/ubuntu/sauvegardes-maj/20261206-manuel-avant-2ed1ee66/base-sans-lidar.dump` |
| Taille | 5,1 Go (5 402 152 611 octets), données LiDAR exclues (réimportables) |
| Relecture | `pg_restore --list` : 4 441 entrées (`LISTE_VERIFIEE`) |
| Place libre | 467 Go sur 878 Go |

⚠️ Le ménage du script de mise à jour garde les 10 dernières sauvegardes de `sauvegardes-maj` : celle-ci partira avec les suivantes.
La copier ailleurs si elle doit être gardée plus longtemps.

Retour arrière de la base (décision d'Arno seulement, efface tout ce qui a été écrit depuis) : `deploy/maj/README.md`, « Revenir en
arrière à la main », avec cette sauvegarde.

---

## 3. Réglages serveur

Les scripts exacts sont dans `.captures/mise-en-prod/` (non versionnés) ; chacun est une seule commande `ssh svav-prod`, non
interactive, lancée par Arno.

### 3a. Rôle `svav_complement` et `DATABASE_URL_COMPLEMENT` (`etape3a-role-svav-complement.sh`)

- Arrêt si la variable ou le rôle existent déjà ; copie `shared/.env.avant-2026-12-06`.
- Mot de passe : `openssl rand -hex 32`, généré sur le serveur à l'exécution ; jamais affiché, jamais dans le script, jamais
  journalisé (`psql -v VERBOSITY=terse -v SHOW_CONTEXT=never` ; en tête du SQL : `SET log_min_error_statement = panic`,
  `SET log_min_duration_statement = -1`, `SET log_statement = 'none'`).
- `CREATE ROLE svav_complement LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 20`,
  `ALTER ROLE svav_complement SET statement_timeout = '5s'` (en administrateur `postgres`).
- Résultat : `svav_complement|t|f|f|20|{statement_timeout=5s}` ; une ligne `DATABASE_URL_COMPLEMENT` dans `.env` (droits 600).
- Retour arrière : remettre `shared/.env.avant-2026-12-06` ; `DROP ROLE svav_complement` (après la migration 553 : `REVOKE` des
  fonctions d'abord, ou laisser le rôle : sans l'URL, il ne sert à rien).

### 3b. `pg_hba.conf` (`etape3b-pg-hba.sh`)

- Fichier `/etc/postgresql/17/main/pg_hba.conf`, copie `.avant-2026-12-06`.
- 4 lignes en tête : `host sansvisavis svav_complement 127.0.0.1/32 scram-sha-256`, idem `::1/128`,
  `host all svav_complement all reject`, `local all svav_complement reject`.
- Contrôle `pg_hba_file_rules` : 0 erreur, puis `pg_reload_conf()`.
- Essais : `svav_complement` → `sansvisavis` accepté ; → base `postgres` refusé par pg_hba ; `ubuntu` inchangé.
- Retour arrière : `sudo cp -p /etc/postgresql/17/main/pg_hba.conf.avant-2026-12-06 /etc/postgresql/17/main/pg_hba.conf && sudo -u postgres psql -c "select pg_reload_conf()"`.

### 3c. Caddy

Aucune modification (cf. 1.4 : pas de journal d'accès ; `X-Forwarded-For` réécrit par Caddy 2.11). Aucun rechargement.

### 3d. Essai à blanc (`etape3d-essai.sh` : `npm run prod:mettre-a-jour -- --essai`)

- 1er essai (`2ed1ee66`, 12:45) : **réussi** — sauvegarde vérifiée (4 441 entrées), version construite, nouvelles : 552 et 553, golden 11/11,
  unité `svav-alerte@.service` à régénérer. Avertissements connus et sans lien avec ce lot : 212 et 262 écartées à l'amorçage du registre.
- ⚠️ L'essai n'applique AUCUNE migration : il ne pouvait pas voir le défaut de la 553 (cf. 4).

---

## 4. Mise en production (`etape4-appliquer.sh` : `npm run prod:mettre-a-jour -- --appliquer`)

### 4.1 Premier passage (`2ed1ee66`, 12:52) — ÉCHEC À LA MIGRATION 553, aucune bascule

- 552 appliquée et inscrite (40 ms).
- 553 en échec, **annulée entière** (une transaction) : `relation "location_complement_journal" does not exist` (ligne 124). Un `UPDATE`
  lisait le journal, que la même migration ne créait que plus loin. En recette la table existait déjà (migration posée puis rejouée pendant
  le développement) ; l'essai à blanc n'applique aucune migration.
- Site inchangé : `0e5f49a7` en service, services actifs, `/admin/login` en 200 (vérifié aussitôt) ; minuteries relancées.

### 4.2 Correction (accord d'Arno)

- `e1eae366` : la création du journal (table, index, protections) passe AVANT l'`UPDATE` ; seul l'ordre change.
- `ba136e93` : `npm run verif:migrations` — rejeu de TOUTES les migrations sur une base vide jetable, lancé aussi par `npm run verif:build`
  (étape ③) ; il attrape l'ancienne 553 (même erreur, même ligne). Éprouvé : rejeu complet + 553 rejouée (idempotente) ; état réel de la
  production (arrêtée à 552, 212 et 262 écartées) + 553 deux fois.

### 4.3 Second passage (`ba136e93`)

- Essai (13:30) : réussi — sauvegarde 4 455 entrées (les objets de la 552 en plus), seule nouvelle : 553, golden 11/11.
- Application (13:44) : **`═══ MISE À JOUR RÉUSSIE — ba136e933d16 en service ═══`** (278 s) :
  - sauvegarde `/home/ubuntu/sauvegardes-maj/20261206-134416_ba136e93/` vérifiée (4 455 entrées) ;
  - 553 appliquée et inscrite (54 ms ; 4 NOTICE « does not exist, skipping » des `DROP … IF EXISTS` d'objets neufs) ; ses droits
    d'exécution posés pour `svav_complement` (le rôle existait déjà, étape 3a) ;
  - golden 11/11 ; `svav-alerte@.service` régénérée (copie : `maj/20261206-134416_ba136e93.unites-avant`) ; bascule 13:48:24 ;
  - `svav-next` et `svav-gestion-continu` stables (NRestarts=0) ; `/` et `/admin/login` en 200 (local et public) ;
    surveillance : 19 contrôles OK ; minuteries relancées.

Retour arrière du code : `deploy/maj/README.md`, « Revenir en arrière à la main », avec `<VERSION>` =
`/home/ubuntu/sansvisavis/releases/0e5f49a7728896ae4c75e83b93b5a577eafd3ed8`. Les migrations 552 et 553 restent en base (additives :
l'ancien code les ignore).

---

## 5. Contrôles après mise en production (lecture seule ; aucune donnée de test, aucun mail)

Scripts : `etape5a-controles.sh`, `etape5b-droits-veille.sh`, `etape5c-surfaces.sh`.

| Contrôle | Résultat |
|---|---|
| Version en ligne | `ba136e933d16364d1b1744b534c05d362944ac39` (= `2ed1ee66` + la correction de la 553 + le contrôle des migrations) |
| `/`, `/admin/login` | 200 |
| `/admin/location`, `/admin/gestion?ecran=preavis`, `/admin/location/complements`, `/admin/location/outils` | 307 vers `/admin/login?retour=…` (attendu sans session) |
| `/complement/<jeton bidon>` | 404 avec la page neutre « Ce lien n'est plus valide. Contactez votre gestionnaire. », aucune donnée — voulu : `pagePublique.ts` rend la même page et le même 404 pour tout jeton refusé |
| `/tache/reponse?j=<bidon>` | 200 ; l'API rend `tache: null`, cause `inconnu` |
| Journaux `svav-next` / `svav-gestion-continu` depuis la bascule | aucune erreur |
| Caddy | aucune directive `log` ; 0 ligne `/complement/` ou `/tache/reponse` dans son journal |
| `svav_complement` | `SELECT` refusé (`gestion_annuaire_proprietaire`, `location_complement_demande`) ; droits SELECT / INSERT / UPDATE / DELETE sur les tables : 0 / 0 / 0 / 0 ; exécution : `complement_public_deposer`, `_journaliser`, `_lire`, `_manquants` seulement ; ni superutilisateur, ni héritage, ni appartenance à un autre rôle ; 20 connexions au plus |
| Veille | 2 passes réussies depuis la bascule (dernière 13:56:29, `Result=success`) ; aucune erreur ; aucune alerte `svav-alerte@` ; 0 unité en échec |
| Migrations inscrites | 551, 552, 553 |
| Surfaces (`scripts/controle-surfaces-lecture-seule.sql`, session en lecture seule) | **0 surface suspecte** ; 0 surface proposée par un propriétaire |

Seule écriture de ces contrôles : l'ouverture de `/complement/<jeton bidon>` laisse, comme pour tout visiteur, une trace anonyme
« ouverture / invalide » dans `location_complement_journal` (purgée après 90 jours).

---

## 6. Reste à faire ou à surveiller

- **Sauvegardes** : celle d'avant toute modification (`/home/ubuntu/sauvegardes-maj/20261206-manuel-avant-2ed1ee66/`) et celle de la mise
  à jour réussie (`20261206-134416_ba136e93`) partiront avec la rotation (10 gardées). Les copier ailleurs si elles doivent durer.
- **Sauvegarde nocturne du 07/12 à 03 h 30** : vérifier qu'elle passe (première depuis la mise en production).
- **Compléments propriétaire** : le module est en service (rôle et URL posés). La première vraie demande sera la première épreuve réelle
  en production ; regarder `/admin/location/complements` et le journal `location_complement_journal` après envoi.
- **Si un journal d'accès Caddy est un jour activé** : masquer `/complement/*` et `/tache/reponse` avant (le jeton est dans l'adresse).
- **Copies de configuration** gardées sur le serveur : `shared/.env.avant-2026-12-06`, `/etc/postgresql/17/main/pg_hba.conf.avant-2026-12-06`.
- **Avertissements 212 et 262** (écartées à l'amorçage) : connus, inchangés.
- **Règle du 30/11/2026** : de nouveau en vigueur — les commandes `ssh svav-prod` sont écrites par Claude et lancées par Arno.

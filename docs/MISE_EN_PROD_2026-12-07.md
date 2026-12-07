# Mise en production du 07/12/2026 — de `ba136e93` à `53e1db9d`

Mise en production demandée par Arno le 07/12/2026. Règle du 30/11/2026 appliquée à toutes les étapes : chaque commande du serveur est
écrite par Claude dans un fichier `.captures/mise-en-prod-2026-12-07/etapeN-….sh` (une commande `ssh -o BatchMode=yes svav-prod`, non
interactive, aucun secret affiché), montrée à Arno, lancée par Arno ; Claude lit la sortie avant de donner la suivante.

Aucun secret n'apparaît dans ce document : les secrets neufs sont générés sur le serveur et ne sont jamais affichés.

---

## 0. Avant de commencer (lecture seule)

| Point | Constat |
|---|---|
| Dépôt | `main` à jour avec `origin/main`, `origin/main` = `53e1db9d` |
| Version en service | `ba136e933d16…` (mise en service le 06/12/2026 à 13 h 48) ; `svav-next` et `svav-gestion-continu` actifs |
| Sauvegarde de la nuit | `svav-sauvegarde` réussie (03 h 30 → 03 h 33), témoin `TERMINEE`, `/home/ubuntu/sauvegardes/2026-12-07_0330/` (8,4 Go, comme les nuits précédentes) |
| Relecture de la base de la nuit | `base/` (format répertoire de `pg_dump`) : `pg_restore --list` LISIBLE, 4 542 entrées dont 369 données de table (4 441 la nuit d'avant : + 14 par la 552, + 87 par la 553, appliquées le 06/12) |
| Copie chiffrée hors serveur | `svav-2026-12-07_0330.tar.zst.age` (8,6 Go) sur l'espace OVH `/mnt/svav-ovh` ; rotation : 0 archive retirée, 34 gardées |

## 1. Les sept relevés de l'audit (lecture seule stricte)

Scripts de l'audit du 06/12/2026, recopiés à l'identique dans `.captures/mise-en-prod-2026-12-07/etape1-releveN-….sh`. Analyse détaillée
reportée dans `docs/AUDIT_SECURITE_2026-12.md` § 6.

| N° | Résultat | Bloque la mise en production ? |
|---|---|---|
| 1 | Ubuntu 24.04.5, **redémarrage demandé** (libc6, noyaux), 53 jours sans redémarrage ; Node 24.22 (≥ 20 exigé par nodemailer 10 : OK), Next 16.4.6 ; 58 paquets en attente, 0 de sécurité, mises à jour de sécurité automatiques actives sans redémarrage automatique ; comptes : root, ubuntu, postgres ; aucun mot de passe utilisable ; `ubuntu` sudo sans mot de passe ; une seule clé ssh (Arno) ; la connexion du 27/11 depuis 80.215.39.16 (mobile) est bien celle d'Arno | non |
| 2 | ssh par clé seule, root interdit, 0 connexion par mot de passe ; ufw : 22, 80, 443 ; fail2ban actif ; services internes sur la boucle locale ; `rpcbind`/`rpc.statd` = partage NFS de l'espace OVH (bloqués par le pare-feu, **nécessaires**) | non |
| 3 | Caddy 2.11.7 (3 lignes, sans journal), certificat Let's Encrypt jusqu'au 12/01/2027, TLS 1.2 et 1.3 seulement, http → https ; **état d'avant** des en-têtes : pages publiques sans `nosniff`, HSTS ni anti-encadrement, `x-powered-by: Next.js` partout (corrigé par ce lot) | non |
| 4 | aucune unité en échec, minuteries passées, aucun tunnel ; tous les services sous `ubuntu`, isolement systemd faible (8,5 ; MinIO 9,2) | non |
| 5 | droits des fichiers corrects ; **4 secrets identiques à ceux du Mac** (sessions admin et internautes, jeton des liens, clé des liens internautes) ; **MinIO aux identifiants d'origine** ; `ADMIN_PASSWORD` en clair, orphelin ; 1 export xlsx lisible par tous ; 8 lignes suspectes dans `~/.bash_history` ; journal sans jeton | non (décisions d'Arno ci-dessous) |
| 6 | **`login_echec` et `internaute_login_echec` présentes et accessibles (`t | t`) : condition remplie** ; PostgreSQL 17.11 local, scram ; `svav_complement` 0 table, 4 fonctions ; 8 comptes admin argon2id, 1 actif sans connexion depuis 90 jours | non |
| 7 | sauvegardes et copie OVH conformes ; MinIO fermé à l'anonyme (403) ; **la clé privée age de déchiffrement est sur le serveur** (`/etc/svav/sauvegarde-ovh.cle`) | non — copie hors serveur faite (§ 1.1) |

### 1.1 Clé de déchiffrement des sauvegardes (décision d'Arno)

Copie hors serveur faite AVANT l'étape 2 : `etape1b-copie-cle-sauvegarde.sh` a lu la ligne `AGE-SECRET-KEY-…` (74 caractères) par ssh et l'a
enregistrée dans le trousseau macOS d'Arno (trousseau « session », service `svav-sauvegarde-ovh-cle`, compte `svav`), par l'entrée standard
de `security -i` : jamais affichée, jamais dans un fichier, jamais en argument. Vérification : la clé relue du trousseau, envoyée au serveur
par l'entrée standard de ssh, redonne par `age-keygen -y` la clé publique de `/etc/svav/sauvegarde-ovh.pub` → **COPIE CONFORME**.
La clé reste sur le serveur ; son retrait éventuel est un lot séparé (plan, étape 7).

### 1.2 Décisions d'Arno sur le relevé 5

1. `ADMIN_SESSION_SECRET` et `INTERNAUTE_SESSION_SECRET` : valeurs neuves générées sur le serveur à l'étape 4 (jamais affichées, copie
   `.avant-2026-12-07`), puisque chacun doit se reconnecter de toute façon.
2. `GESTION_JETON_CLE` et `INTERNAUTE_TOKEN_SECRET` : **pas changés aujourd'hui** ; lot de code séparé (vérification acceptant l'ancienne
   ET la nouvelle clé pendant la durée de vie maximale des liens envoyés, puis retrait de l'ancienne) ; aucun lien envoyé ne doit casser.
3. Recette du Mac : ses propres secrets neufs (les cinq identiques), après la mise en production, sans toucher au tunnel ni à la tâche 57.
4. `ADMIN_PASSWORD` et `ADMIN_PASSWORD_ARGON2_B64` retirés du `.env` de production à l'étape 4.
5. `chmod 600` sur `shared/import-location/CA_JBP_2026_octobre.xlsx` à l'étape 4.
6. MinIO (identifiants d'origine) et les 8 lignes de `~/.bash_history` : lot séparé ultérieur.

---

## 2. Inventaire de la mise en production

### 2.1 Les 37 commits depuis `ba136e93`

Documentation
- `63f0a567` Compte rendu de la mise en production du 06/12/2026.
- `7e37bcb4` Audit de sécurité du 06/12/2026 et plan pour la production.
- `bf1cc40b` Audit : second lot, décisions d'Arno, plan mis à jour.

Sécurité — tout le site
- `486578b6` `/api/sante` ne dit plus rien de la base à un visiteur.
- `8936bd8c` Rythme maximum sur les routes publiques qui n'en avaient pas.
- `13de8ae5` En-têtes de sécurité sur tout le site, plus seulement l'administration.
- `6678a485` Anti-encadrement du site public (le site, le site vitrine et l'application seulement).
- `cb0b3717` Plus d'en-tête `X-Powered-By` ; le serveur de développement n'admet que le tunnel de la recette.
- `abdb97e1` Dépendances : nodemailer 9.0.5 → 10.6.4, et corrections sans saut de version.

Sécurité — administration
- `08a7fa2b` Activation de compte et « mot de passe oublié » : le lien est lu avant tout calcul.
- `6922a027` Session admin : le secret de signature ne suffit plus à fabriquer une session.
- `d6337ea0` Changement de mot de passe : même limite d'essais que la connexion.
- `8809a49d` Le lien d'invitation en attente cesse d'agir quand le mot de passe est choisi autrement.
- `43622ec3` Cookie de session `__Host-` en production (**chacun se reconnecte une fois**).
- `a7094cc5` Limite d'essais de connexion fermée si ses compteurs sont en panne.
- `7e7083c7` … mais une table de compteurs absente n'est pas une panne.

Sécurité — parcours public et espace client
- `835ae10b` Relais des images des mails : plus d'appel du serveur vers ses propres services.
- `c903ce1b` Un prénom ne peut plus porter un message, un lien ni une formule.
- `7646bd20` `/api/analyse` : le message brut d'une erreur ne sort plus.
- `0e8540b9` Les routes qui ouvrent une session n'acceptent que notre site.
- `5a7abe5e` Un lien « mot de passe oublié » n'agit plus sur un dossier effacé.
- `01b99809` Plus de réponse ni de délai qui dise qu'une adresse est déjà cliente.
- `1e2d4f8e` Certificat : le serveur applique exactement les bornes du formulaire.

Sécurité — Gestion, Location, Mon espace, Suivi CA
- `9918d7fd` Suivi CA : confidentialité des salaires aussi dans l'historique et « Annuler ».
- `cb664101` Paramètres Location › Suivis réservés aux administrateurs côté serveur.
- `ba420f4f` Gestion : quatre choses qu'un mail reçu ne peut plus faire.
- `b74ed6b3` Gestion : le menu Gmail reste un module sans import.
- `2d07a595` Drive : « Documents clients scannés » désignable aussi par son identifiant.
- `826d488c` Mon espace : ce que l'écran n'affiche pas n'est plus envoyé.
- `f8633bd0` Mon espace : « Rejoindre une vente » exige ce que l'écran suppose.
- `13a06801` Location : droits exigés par le serveur, pièces de mails réduites à l'affiché.
- `e57c97d1` Mon espace : le taux d'un collègue est demandé au moment du choix.

Recette (sans effet en production)
- `edf321b2` Recette par tunnel : la limite par adresse s'applique (`cf-connecting-ip`).

Location et Gestion — rendez-vous
- `bdb6435f` « Relancer l'invitation » d'un collègue invité à un rendez-vous (migration 554).
- `4b6699eb` Épreuves « 20 % » stables (tests seulement).
- `c45fa19f` Date des rendez-vous calculée dans les épreuves (tests seulement).
- `53e1db9d` La réponse à une invitation d'un préavis TEST n'envoie aucun mail réel.

### 2.2 Migration nouvelle : une seule, `554_gestion_tache_relance.sql`

| Contrôle | Résultat |
|---|---|
| Nature | ADDITIVE : une table neuve `gestion_tache_relance`, 2 index, 2 déclencheurs anti-effacement (fonction existante de la 346), 3 commentaires ; aucune table existante modifiée, aucune ligne touchée |
| Idempotente | oui : `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, déclencheurs posés seulement s'ils manquent |
| Ordre | dépend de tables présentes en production (`gestion_tache`, `gestion_tache_demande`, `gestion_tache_invite`, `admin_utilisateur`) et de la fonction `gestion_tache_refuser_suppression` (346) ; production à la 553 → la 554 est la seule à appliquer |
| Mode | sans `BEGIN`/`COMMIT` → appliquée en mode « enveloppée » (`psql -1`) : tout ou rien |
| Mention IRRÉVERSIBLE | aucune |
| Rejeu sur base vide | `npm run verif:migrations` — voir § 2.5 |
| Sans elle | `relanceInvitationDisponible()` (`app/lib/gestion/schema.ts`) répond non : l'enveloppe « Relancer l'invitation » n'apparaît pas, le reste est inchangé |
| Retour arrière | rien à défaire : une table de plus, ignorée par l'ancien code |

### 2.3 Réglages serveur

| Réglage | Nécessaire ? | Si absent | Décision |
|---|---|---|---|
| Variable nouvelle obligatoire | aucune (`git diff ba136e93..53e1db9d` : aucune nouvelle lecture de `process.env` hors tests) | — | — |
| `GESTION_DRIVE_IDS_INTERDITS` | recommandé (plan, étape 2) | `idsInterditsDeclares()` rend un ensemble vide : seul le NOM protège le dossier, comme avant (`app/lib/gestion/driveLectureFichier.ts:53`) | posé à l'étape 4 |
| `ADMIN_SESSION_SECRET` (neuf) | décision d'Arno | — | signe la session admin (`app/lib/admin/session.ts:110`) et la clé HMAC de la limite par adresse (`app/lib/auth/antiBruteforce.ts:122`) ; **ne signe aucun lien envoyé par mail** |
| `INTERNAUTE_SESSION_SECRET` (neuf) | décision d'Arno | — | signe seulement la session de l'espace client (`app/lib/internaute/authSession.ts:39`) ; les liens par mail (CADA, rectification) sont signés par `INTERNAUTE_TOKEN_SECRET`, **non changé** |
| `ADMIN_PASSWORD`, `ADMIN_PASSWORD_ARGON2_B64` (retirés) | non | aucun code de production ne les lit : `app/lib/admin/password.ts` n'est importé nulle part ; `ADMIN_PASSWORD_ARGON2_B64` n'apparaît que dans un commentaire de `session/route.ts` (voie retirée) et dans les tests | retirés à l'étape 4 |
| `CADENCE_ENTETE_IP` | déjà posée (`x-forwarded-for`) | — | inchangée |
| `NODE_ENV=production` | posée par l'unité `svav-next` | le cookie `__Host-` n'est posé qu'en production | inchangé |
| Caddy | non | — | inchangé (en-têtes posés par l'application) |

**Identifiant de « Documents clients scannés »** : `1Urt6vEZSBaZXu1VJV5rq6ylEwmgtWqRI` (Drive partagé `0AMcTtmCenCqoUk9PVA`), lu dans l'index
des empreintes Drive de l'application (`gestion_drive_empreinte`, lecture seule, base du Mac) : une seule ligne porte ce nom. Aucune
lecture chez Google, aucune action sur le dossier. Il sera revérifié dans la base de production, en lecture seule, avant d'être posé (étape 4).

Effets du rafraîchissement des deux secrets de session (décision d'Arno), en plus de la reconnexion déjà due au cookie `__Host-` :
- les sessions de l'espace client (internautes) sont fermées : chacun se reconnecte ;
- les compteurs de la limite d'essais PAR ADRESSE repartent de zéro (leurs clés sont dérivées du secret) ; les compteurs par COMPTE ne
  changent pas.

### 2.4 Ce que la mise en production change pour l'équipe

Voir `docs/PLAN_SECURITE_PROD_2026-12.md`, étape 1 : une reconnexion de chacun ; en-têtes de sécurité et anti-encadrement sur le site public ;
`/api/sante` réduit à `{"ok":true}` ; plus de `X-Powered-By` ; enveloppe « Relancer l'invitation » ; taux d'un collègue demandé au choix.

### 2.5 Rejeu des migrations sur une base vide

`npm run verif:migrations` (07/12/2026, journal `.captures/mise-en-prod-2026-12-07/verif-migrations.log`) : 543 migrations appliquées sur
`svav_test_migrations_20261207073021_24542` dans le mode de la production (écartées : 121, 200, 279, 509, 510, cf. `db/socle-imports/ecartees.txt`) ;
552, 553 et **554 rejouées une 2e fois sans erreur** ; base jetable effacée ensuite (vérifié : aucune base `svav_test_migrations%` restante).

---

## 3. Sauvegarde vérifiée avant toute modification

`etape3-sauvegarde.sh` (procédure du projet : `scripts/bascule-sans-lidar.sh exporter`, `pg_dump -Fc --no-owner --no-privileges`, données LiDAR exclues),
07/12/2026 08 h 48 → 08 h 51, version en service `ba136e93`, dernière migration 553.

| Point | Résultat |
|---|---|
| Emplacement | `/home/ubuntu/sauvegardes-maj/20261207-manuel-avant-53e1db9d/base-sans-lidar.dump` |
| Taille | 5,1 Go (5 402 599 811 octets), mode 600 |
| Relecture | `pg_restore --list` : 4 535 entrées, dont 369 données de table ; registre `svav_migration` présent ; témoin `LISTE_VERIFIEE` |

Écart avec la sauvegarde de la nuit (4 542 entrées) : **7 entrées de droits**. `--no-privileges` n'emporte pas les droits ; la 553 en a posé sur
exactement 7 fonctions (`REVOKE ALL … FROM PUBLIC`, puis l'exécution par `svav_complement`). ⚠️ Une restauration depuis CETTE sauvegarde devra
donc être suivie d'un nouveau passage de la 553 (idempotente) pour rétablir ces droits ; la sauvegarde de la nuit (format répertoire) les contient.

Autres sauvegardes du jour : celle de l'essai (`20261207-085725_53e1db9d`, 4 535 entrées) et celle de la mise à jour (`20261207-090343_53e1db9d`,
4 535 entrées). Le ménage de l'outil garde les 10 dernières de `sauvegardes-maj` : il a retiré les trois du 02/12.

## 4. Réglages serveur

`etape4-reglages.sh` (une commande ssh, aucun redémarrage : les réglages ont pris effet à la bascule de l'étape 6).

| Réglage | Résultat |
|---|---|
| Identifiant de « Documents clients scannés » | revérifié EN PRODUCTION, en lecture seule (`gestion_drive_empreinte`) : un seul dossier de ce nom, `1Urt6vEZSBaZXu1VJV5rq6ylEwmgtWqRI` (Drive partagé `0AMcTtmCenCqoUk9PVA`), égal à l'inventaire |
| Copie datée | `/home/ubuntu/sansvisavis/shared/.env.avant-2026-12-07` (600, identique au `.env` d'avant) |
| `ADMIN_SESSION_SECRET`, `INTERNAUTE_SESSION_SECRET` | neufs (`openssl rand -hex 32` sur le serveur, passés à `awk` par l'environnement), 64 caractères, différents des anciens et l'un de l'autre ; jamais affichés |
| `ADMIN_PASSWORD`, `ADMIN_PASSWORD_ARGON2_B64` | retirés |
| `GESTION_DRIVE_IDS_INTERDITS` | `1Urt6vEZSBaZXu1VJV5rq6ylEwmgtWqRI` |
| Autres variables | toutes identiques à l'ancien `.env` (empreinte comparée) ; 31 variables, **aucun doublon** (`etape4b-doublon.sh`, lecture seule : 31 lignes, 31 noms, dans le `.env` comme dans la copie) |
| `shared/import-location/CA_JBP_2026_octobre.xlsx` | 644 → 600 |
| Caddy, unités, pg_hba | inchangés |

**Retour arrière** : `cp -p /home/ubuntu/sansvisavis/shared/.env.avant-2026-12-07 /home/ubuntu/sansvisavis/shared/.env`, puis
`sudo systemctl restart svav-next svav-gestion-continu` (chacun se reconnecte de nouveau) ; `chmod 644` sur le fichier xlsx.

## 5. Essai à blanc

`etape5-essai.sh` → `.captures/mise-en-prod-2026-12-07/essai.txt` (08 h 57 → 09 h 02, 319 s). Le rapport et le plan, modifiés pendant le lot,
ont été mis de côté (`.captures/mise-en-prod-2026-12-07/brouillons/`) puis remis après l'étape 6 : l'outil exige un dépôt propre.

| Contrôle | Résultat |
|---|---|
| Version | `53e1db9d` (dépôt propre, HEAD poussé), préparée : `npm ci` 5 s, `next build` 64 s |
| Migrations | `554_gestion_tache_relance.sql` seule nouvelle (mode enveloppée) ; 212 et 262 écartées à l'amorçage (connu) |
| Garde | aucun refus ; surveillance avant bascule : 19 contrôles OK |
| Golden | 11/11 depuis la nouvelle version |
| Fin | « ═══ ESSAI RÉUSSI — rien n'a changé en service (sauvegarde et version préparée gardées) ═══ » |

## 6. Mise en production

`etape6-appliquer.sh` → `.captures/mise-en-prod-2026-12-07/appliquer.txt` (09 h 03 → 09 h 08, 280 s).

| Étape de l'outil | Résultat |
|---|---|
| Sauvegarde | `/home/ubuntu/sauvegardes-maj/20261207-090343_53e1db9d/base-sans-lidar.dump` (5,1 Go, 4 535 entrées, vérifiée) |
| Préparation | version de l'essai réutilisée (témoin `PRETE`) |
| Minuteries | arrêtées, aucune passe en cours, relancées à la fin |
| Migration | 554 appliquée et inscrite (39 ms, mode enveloppée) |
| Golden | 11/11 |
| Bascule | **09 h 07 min 53 s** : `current` → `releases/53e1db9d7be85749298363e73c46fad276475b0e` ; unités inchangées |
| Services | `svav-next` et `svav-gestion-continu` stables (NRestarts=0) ; `/` et `/admin/login` → 200 en local et en public ; surveillance : 19 contrôles OK |
| Fin | « ═══ MISE À JOUR RÉUSSIE — 53e1db9d7be8 en service ═══ », sans retour arrière automatique |

**Retour arrière** (`deploy/maj/README.md`, « Revenir en arrière à la main ») : vers `ba136e933d16…` ; rien à défaire en base (la table de la 554,
vide, est ignorée par l'ancien code) ; remettre aussi `.env.avant-2026-12-07` si l'on veut les anciens secrets. Chacun se reconnecte.

## 7. Contrôles après mise en production (lecture seule)

`etape7-controles.sh` (09 h 10). Aucune donnée de test, aucun mail, aucune connexion. Seule trace : une ouverture « invalide » anonyme dans le
journal de `/complement/` (un seul appel, comme pour tout visiteur, purgée à 90 jours).

| Contrôle | Attendu | Résultat |
|---|---|---|
| Version | `53e1db9d` | `53e1db9d7be85749298363e73c46fad276475b0e`, services actifs ✅ |
| Pages | 200 ou redirection de connexion | `/`, `/admin/login`, `/verifier`, `/espace/connexion` → 200 ; `/admin`, `/admin/location`, `/admin/gestion`, `/admin/mon-espace` → 307 vers la connexion ✅ |
| `/api/sante` | `{"ok":true}` | `{"ok":true}` ✅ |
| Liens bidon | page neutre | `/tache/reponse`, `/rdv/reponse` → 200 (page qui interroge l'API) ; `/api/tache/reponse` → `cause: inconnu`, aucune donnée ; `/complement/<bidon>` → 404, message neutre ✅ |
| En-têtes, site public (`/`, `/verifier`, `/tache/reponse`, `/api/sante`) | `nosniff`, HSTS, `frame-ancestors`, pas de `x-frame-options` | conformes ; `no-referrer` sur `/verifier` et `/tache/reponse`, `strict-origin-when-cross-origin` ailleurs ✅ |
| En-têtes, administration (`/admin/login`) | `SAMEORIGIN`, `same-origin`, HSTS, pas de CSP | conformes ✅ |
| `/complement/<bidon>` | ses propres en-têtes | `DENY`, `no-referrer`, `nosniff`, CSP `default-src 'none'`, `no-store` ✅ ; ⚠️ **pas de HSTS** (voir § 8) |
| Cookie de session | `__Host-` | `set-cookie: __Host-svv_admin_session=…; Path=/; Secure` (déconnexion appelée sans session : rien révoqué ni écrit) ✅ |
| `X-Powered-By` | 0 | 0 sur six pages ✅ |
| Journaux depuis la bascule | aucune erreur | 0 erreur, 0 ligne « error/erreur », 0 panne de la limite d'essais, 0 lien à jeton ; Caddy sans directive `log` ✅ |
| `svav_complement` | inchangé | 0 table lisible / 0 modifiable, les 4 fonctions `complement_public_*`, limite 20, `statement_timeout=5s` ✅ |
| Veille après la bascule | sans erreur ni alerte | passe de 09 h 08 terminée (`success`), 0 erreur, 0 alerte, 0 unité en échec ✅ |
| Migrations | 554, 553, 552 | `554_gestion_tache_relance.sql`, 553, 552 ; `gestion_tache_relance` : 0 ligne ✅ |

## 8. Ce qui reste à faire ou à surveiller

À surveiller
- **Chacun se reconnecte une fois** (cookie `__Host-` et secret de session neuf) — équipe ET espace client. Une page « Mon espace » ouverte
  avant 09 h 07 garde l'ancien programme jusqu'au rechargement (taux d'un collègue vide) : la reconnexion la recharge.
- La sauvegarde de cette nuit (08/12, 03 h 30) : la première avec la 554.
- Le journal de `svav-next` pour « limite-essais » (une panne des compteurs ferme la connexion).
- Le premier usage réel de « Relancer l'invitation ».
- Les sauvegardes de ce lot partent avec la rotation (10 gardées dans `sauvegardes-maj`) : copier ailleurs celle de l'étape 3 si elle doit durer.

À faire (lots séparés, décisions d'Arno du 07/12/2026 — `docs/PLAN_SECURITE_PROD_2026-12.md`, encadré du haut)
- Recette du Mac : ses propres secrets neufs (les cinq identiques à la production), sans toucher au tunnel ni à la tâche 57.
- `GESTION_JETON_CLE` et `INTERNAUTE_TOKEN_SECRET` : lot de code acceptant l'ancienne ET la nouvelle clé pendant la vie des liens envoyés, puis
  changement et retrait de l'ancienne.
- MinIO (identifiants d'origine, `NoNewPrivileges`) ; les 8 lignes de `~/.bash_history` du serveur.
- Clé privée age : retrait du serveur (la copie du trousseau est faite et vérifiée) ; essai de déchiffrement et de restauration sur le Mac.
- Mises à jour du système et **redémarrage demandé** (étape 3 du plan), à une heure creuse.
- Propositions : durcissement ssh, `log_connections`, le compte actif sans connexion depuis 90 jours, HSTS sur `/complement/*`.

# Plan de sécurité pour la production — 06/12/2026

Suite de `docs/AUDIT_SECURITE_2026-12.md`. **Rien de ce document n'a été fait sur le serveur.** Chaque étape est à lancer par Arno, dans le
Terminal du Mac (`whoami` = `macbookprom4arnaud`), quand il le décide. Aucune commande n'affiche un secret.

Règles communes à toutes les étapes :
- une étape à la fois ; lire sa sortie avant de passer à la suivante ;
- chaque étape qui modifie un fichier en garde d'abord une copie datée, et dit comment revenir en arrière ;
- les commandes complètes de chaque étape seront écrites en fichiers `.captures/securite-prod/etape-N-….sh` au moment de la faire (comme
  pour la mise en production du 06/12/2026) ; le texte ci-dessous en est le contenu.

Ordre conseillé : 0 → 1 → 2, puis 3 à 8 selon les relevés. Les étapes 9 à 11 sont des lots de code ou des gestes hors serveur.

**Mis à jour après le second lot du 06/12/2026 et son complément du soir** (29 corrections de code, non poussées) : l'étape 1 dit ce que la mise en production changera
(une reconnexion de chacun), l'étape 6 suit la décision d'Arno sur le journal d'accès, l'étape 10 est faite.

> 🔴 **Mis à jour le 07/12/2026, après les sept relevés** (lancés par Arno, résultats dans `docs/AUDIT_SECURITE_2026-12.md` § 6, déroulé dans
> `docs/MISE_EN_PROD_2026-12-07.md`). État de chaque étape et décisions d'Arno du 07/12/2026 :
>
> | Étape | État au 07/12/2026 |
> |---|---|
> | 0 — relevés | **FAIT** (07/12, 08 h 05 – 08 h 30) |
> | 1 — mise en production du code | **FAIT le 07/12/2026** : `53e1db9d` en service depuis 09 h 07 (migration 554) ; condition remplie : `login_echec` et `internaute_login_echec` présentes (relevé 6) ; contrôles conformes (en-têtes, cookie `__Host-`, `/api/sante`, plus de `X-Powered-By`) |
> | 2 — « Documents clients scannés » par identifiant | **FAIT le 07/12/2026** (`GESTION_DRIVE_IDS_INTERDITS`, posée avant la bascule) ; identifiant lu dans l'index de l'application, revérifié en production, jamais chez Google |
> | 3 — mises à jour du système | **à faire, lot séparé** : 58 paquets, 0 de sécurité, **redémarrage demandé** (libc6, noyaux) ; jamais pendant une mise en production |
> | 4 — ports | **rien à retirer** : `rpcbind` et `rpc.statd` servent le montage NFS de l'espace OVH (`/mnt/svav-ovh`) |
> | 5 — secrets | décisions d'Arno ci-dessous |
> | 6 — Caddy | inchangé (facultatif) |
> | 7 — sauvegardes | 🔴 la clé privée age **était sur le serveur seulement** : **copiée le 07/12 dans le trousseau macOS d'Arno** (service `svav-sauvegarde-ovh-cle`, compte `svav`, « COPIE CONFORME » : sa clé publique est celle du serveur). Restent : son retrait du serveur (lot séparé, sur accord d'Arno ; la rotation n'en a pas besoin), l'essai de déchiffrement et de restauration sur le Mac |
> | 8 — compte de l'application | `NoNewPrivileges=yes` sur les unités de l'application, **pas sur MinIO** ni la sauvegarde : à corriger avec le lot MinIO ; isolement systemd faible partout (8,5 à 9,2 / 10) |
> | 9 à 11 | inchangées |
>
> Décisions d'Arno du 07/12/2026 sur le relevé 5 (étape 5) :
> 1. **FAIT** — `ADMIN_SESSION_SECRET` et `INTERNAUTE_SESSION_SECRET` : valeurs neuves générées sur le serveur pendant la mise en production du 07/12
>    (jamais affichées, copie `.env.avant-2026-12-07`), puisque chacun doit se reconnecter de toute façon. Vérifié dans le code : ils ne signent
>    que les sessions (et la clé HMAC de la limite par adresse) — aucun lien envoyé par mail.
> 2. `GESTION_JETON_CLE` et `INTERNAUTE_TOKEN_SECRET` : **pas changés le 07/12**. Lot de code séparé, juste après : vérification acceptant
>    l'ancienne ET la nouvelle clé pendant la durée de vie maximale des liens déjà envoyés, puis retrait de l'ancienne ; aucun lien envoyé ne doit
>    casser (et, pour `GESTION_JETON_CLE`, voir la précaution du tableau de l'étape 5 sur les connexions Google Drive).
> 3. Recette du Mac : ses propres secrets neufs (les cinq identiques à la production), après la mise en production, sans toucher au tunnel ni
>    à la tâche 57.
> 4. **FAIT** — `ADMIN_PASSWORD` et `ADMIN_PASSWORD_ARGON2_B64` : retirés du `.env` de production pendant la mise en production du 07/12.
> 5. **FAIT** — `chmod 600` sur `shared/import-location/CA_JBP_2026_octobre.xlsx` (644 → 600) pendant la mise en production du 07/12.
> 6. **Lot séparé ultérieur** : identifiants d'origine de MinIO (ceux d'usine ; console en local), et les 8 lignes de `~/.bash_history` du
>    serveur qui ressemblent à des secrets.
>
> Ajoutés au plan par les relevés (non décidés, à proposer) : durcir ssh (`X11Forwarding no`, `AllowTcpForwarding no`,
> `AllowAgentForwarding no`, `MaxAuthTries 3`) ; `log_connections = on` dans PostgreSQL ; un compte d'administration actif sans connexion
> depuis plus de 90 jours, à revoir ; la règle sudo redondante de `ubuntu` (sauvegardes) avec `NOPASSWD:ALL` ; HSTS sur `/complement/*`
> (exclue des en-têtes du site parce qu'elle pose les siens, plus stricts — mais HSTS n'en fait pas partie : constaté le 07/12 ; lot de code).

---

## Étape 0 — Les sept relevés (lecture seule) — À FAIRE EN PREMIER

```
! bash /Users/macbookprom4arnaud/sansvisavis/app/.captures/audit-securite/serveur-1-systeme-comptes.sh
! bash /Users/macbookprom4arnaud/sansvisavis/app/.captures/audit-securite/serveur-2-ssh-parefeu-ports.sh
! bash /Users/macbookprom4arnaud/sansvisavis/app/.captures/audit-securite/serveur-3-caddy-tls-entetes.sh
! bash /Users/macbookprom4arnaud/sansvisavis/app/.captures/audit-securite/serveur-4-services-systemd.sh
! bash /Users/macbookprom4arnaud/sansvisavis/app/.captures/audit-securite/serveur-5-fichiers-secrets.sh
! bash /Users/macbookprom4arnaud/sansvisavis/app/.captures/audit-securite/serveur-6-postgresql.sh
! bash /Users/macbookprom4arnaud/sansvisavis/app/.captures/audit-securite/serveur-7-sauvegardes-stockage.sh
```

Aucun n'écrit, ne redémarre ni n'installe quoi que ce soit. Les étapes 3 à 8 dépendent de ce qu'ils montrent : elles seront précisées
après lecture.

---

## Étape 1 — Mettre en production les 29 corrections du code

Aucune migration. Aucune variable nouvelle obligatoire. À faire **après** le relevé n° 1 (étape 0), qui dit la version de Node du serveur : la
bibliothèque d'envoi de mails mise à jour exige Node 20 au minimum (Next 16, déjà en service, l'exige aussi). Procédure habituelle
(`deploy/maj/README.md`) :

> 🔴 **Ajout du 06/12/2026 au soir** — le lot « Relancer l'invitation », commité après ce plan, part dans la même mise à jour et porte **une
> migration** : `554_gestion_tache_relance.sql`. Elle n'ajoute qu'une table neuve (les liens émis par les relances d'une invitation) et ne modifie
> rien d'existant ; la procédure habituelle l'applique avant de relancer le service, et `npm run verif:build` la rejoue sur une base vide. Sans
> elle, l'enveloppe « Relancer l'invitation » n'apparaît pas et rien d'autre ne change. Les « aucune migration » de cette étape ne valent donc
> que pour les 29 corrections de l'audit ; pour le retour arrière, rien à défaire non plus (une table de plus, inutilisée par l'ancien code).

```
cd /Users/macbookprom4arnaud/sansvisavis/app
mkdir -p .captures/maj
git push
npm run prod:mettre-a-jour -- --essai      2>&1 | tee .captures/maj/essai-securite.txt
npm run prod:mettre-a-jour -- --appliquer  2>&1 | tee .captures/maj/appliquer-securite.txt
```

Ce que ce lot change en production :
- 🔴 **Chacun se reconnecte UNE fois.** Le cookie de session de l'administration prend le préfixe `__Host-` : les sessions ouvertes avant la
  mise à jour ne sont plus lues. **Prévenir l'équipe**, et choisir une heure creuse. Rien d'autre ne change à la connexion.
- Tout le site public reçoit `nosniff`, une consigne de `Referer`, HSTS (un an, sans les sous-domaines) et un **anti-encadrement** : seuls le
  site lui-même, `sansvisavis.com`, `www.sansvisavis.com` et `authentification.sansvisavis.com` peuvent l'afficher dans un cadre.
  ⚠️ Si une autre adresse encadre aujourd'hui une page publique de l'application, elle cessera de l'afficher : le dire avant.
- Les routes publiques ont un rythme maximum par adresse (`CADENCE_ENTETE_IP=x-forwarded-for` est déjà posé : la limite s'applique).
- `/api/sante` ne rend plus que `{"ok":true}` à un visiteur ; l'en-tête `X-Powered-By` n'est plus envoyé.
- Le parcours public refuse ce que le formulaire ne peut pas envoyer (hauteur sous plafond hors de 2,40 – 4,50 m, étage négatif, type de bien
  hors liste) et imprime une adresse de la liste du point.
- La limite d'essais de connexion se **ferme** si ses compteurs tombent en panne : pendant une telle panne, personne ne peut se connecter (les
  sessions ouvertes continuent). En cas de doute : `ssh svav-prod 'journalctl -u svav-next --since "10 min ago" | grep "limite-essais"'`
  (une ligne par minute au plus, sans aucun identifiant). Une table de compteurs **absente** n'est pas une panne : dans ce cas la connexion
  marche comme avant et le journal dit « table des compteurs ABSENTE » (migration à appliquer).
  **À vérifier avant de mettre à jour** (le relevé n° 6 le fait) : les deux tables de compteurs existent —
  `ssh -o BatchMode=yes svav-prod 'sudo -n -u postgres psql -X -d sansvisavis -c "\dt *login_echec"'` doit lister deux tables
  (`login_echec` et `internaute_login_echec`).
- Les mails partent par la version 10 de la bibliothèque d'envoi (contenu identique à l'octet près, vérifié).
- Paramètres Location › Suivis : lectures réservées aux administrateurs (comme la page) ; alertes et aperçu de sortie réservés comme à l'écran.
- « Mon espace » › « + Nouveau compromis » : le taux de commission d'un collègue n'est plus dans la page ; il est demandé au serveur au moment
  où on le choisit (un aller-retour de plus : le champ se remplit comme avant). ⚠️ Une page « Mon espace » restée ouverte depuis AVANT la mise à
  jour garde l'ancien programme : le taux d'un collègue n'y arrive plus, son champ s'ouvre vide. La reconnexion ci-dessus recharge la page :
  rien à faire de plus. Un compte « observateur » (lecture seule) ne reçoit plus ce taux.

Contrôles après la mise à jour (lecture seule) :

```
ssh -o BatchMode=yes svav-prod 'B=https://authentification.sansvisavis.com; cat /home/ubuntu/sansvisavis/current/REVISION; curl -s $B/api/sante; echo; for u in / /admin/login /verifier /tache/reponse; do echo "--- $u"; curl -s -D - -o /dev/null $B$u | tr -d "\r" | grep -i -E "^(HTTP/|strict-transport-security|x-content-type-options|referrer-policy|x-frame-options|content-security-policy|x-powered-by):"; done'
```

Attendu : `{"ok":true}` ; sur `/`, `/verifier` et `/tache/reponse` : `nosniff`, HSTS, `content-security-policy: frame-ancestors 'self'
https://sansvisavis.com https://www.sansvisavis.com https://authentification.sansvisavis.com`, aucun `x-frame-options` ; sur `/tache/reponse` :
`no-referrer` ; sur `/admin/login` : `SAMEORIGIN`, `same-origin`, HSTS, aucune `content-security-policy` ; nulle part `x-powered-by`.
Puis se connecter à l'administration (le navigateur doit porter un cookie nommé `__Host-svv_admin_session`), ouvrir Location, Gestion, Mon
espace, un mail en HTML, et envoyer un mail d'essai « _TEST » à a.jorel@sansvisavis.com depuis la Gestion.

**Retour arrière** : `deploy/maj/README.md`, « Revenir en arrière à la main », vers la version `ba136e933d16…` (aucune migration à défaire ;
chacun se reconnecte de nouveau une fois).

---

## Étape 2 — Désigner « Documents clients scannés » par son identifiant

But : que le garde-fou tienne même si le dossier est renommé dans Drive.

1. Dans Drive, ouvrir le dossier « Documents clients scannés » ; son identifiant est la suite de lettres et de chiffres de l'adresse, après
   `/folders/`. Ce n'est pas un secret.
2. Le poser dans le `.env` du serveur (remplacer `IDENTIFIANT_DU_DOSSIER`) :

```
ssh -o BatchMode=yes svav-prod 'set -e; ID=IDENTIFIANT_DU_DOSSIER; E=/home/ubuntu/sansvisavis/shared/.env; echo "$ID" | grep -qE "^[A-Za-z0-9_-]{10,}$" || { echo "identifiant illisible : rien de fait"; exit 1; }; grep -q "^GESTION_DRIVE_IDS_INTERDITS=" $E && { echo "déjà posé : rien de fait"; exit 1; }; cp -p $E $E.avant-ids-interdits; printf "\nGESTION_DRIVE_IDS_INTERDITS=%s\n" "$ID" >> $E; chmod 600 $E; grep -c "^GESTION_DRIVE_IDS_INTERDITS=" $E'
```

3. Faire relire la variable par l'application (quelques secondes de coupure) :

```
ssh -o BatchMode=yes svav-prod 'sudo systemctl restart svav-next svav-gestion-continu && sleep 20 && systemctl is-active svav-next svav-gestion-continu && curl -s -o /dev/null -w "%{http_code}\n" https://authentification.sansvisavis.com/admin/login'
```

Attendu : `active`, `active`, `200`.

**Retour arrière** : `ssh svav-prod 'cp -p /home/ubuntu/sansvisavis/shared/.env.avant-ids-interdits /home/ubuntu/sansvisavis/shared/.env && sudo systemctl restart svav-next svav-gestion-continu'`.

---

## Étape 3 — Mises à jour du système (selon le relevé n° 1)

Au 13/11/2026 : 49 paquets en attente. À une heure creuse, hors de la sauvegarde de 03 h 30 :

```
ssh -t svav-prod 'sudo apt update && apt list --upgradable 2>/dev/null | head -80'
ssh -t svav-prod 'sudo apt upgrade'
ssh -o BatchMode=yes svav-prod '[ -f /var/run/reboot-required ] && echo "redémarrage demandé" || echo "pas de redémarrage demandé"; systemctl is-active svav-next svav-gestion-continu caddy postgresql svav-minio'
```

- Si un redémarrage est demandé : `ssh -t svav-prod 'sudo reboot'`, puis vérifier que les cinq services sont `active` et que `/admin/login` répond `200`.
- Mises à jour de sécurité automatiques, si le relevé n° 1 montre qu'elles ne sont pas actives : `ssh -t svav-prod 'sudo apt install unattended-upgrades && sudo dpkg-reconfigure -plow unattended-upgrades'` (répondre « Oui »). Sans redémarrage automatique : le serveur de l'application ne doit jamais redémarrer seul.

**Retour arrière** : un instantané du serveur pris dans l'espace client OVH juste avant (recommandé), ou `apt install <paquet>=<ancienne version>` pour un paquet précis.

---

## Étape 4 — Fermer ce qui écoute sans raison (selon les relevés n° 2 et n° 7)

Au 13/11 : `rpcbind` (port 111) et quatre ports élevés écoutent, bloqués par le pare-feu. **Ne rien retirer si l'espace de sauvegarde OVH est
monté par NFS** (le relevé n° 7 le dit : ligne « montages réseau ») : `rpcbind` lui sert.

Si aucun montage NFS n'existe :

```
ssh -t svav-prod 'sudo systemctl disable --now rpcbind.socket rpcbind.service && sudo ss -tlnp | grep -c ":111 " || true'
```

**Retour arrière** : `ssh -t svav-prod 'sudo systemctl enable --now rpcbind.socket rpcbind.service'`.

---

## Étape 5 — Secrets (selon le relevé n° 5)

À faire si le relevé montre un secret **identique à celui du Mac**, **trop court** (moins de 32 caractères), **absent**, ou des identifiants
MinIO par défaut. Un secret est toujours généré sur le serveur (`openssl rand -hex 32`), jamais affiché, jamais écrit dans un script.

| Secret | Effet de son changement | Précaution |
|---|---|---|
| `ADMIN_SESSION_SECRET` | tous les comptes de l'administration doivent se reconnecter | prévenir l'équipe ; à une heure creuse |
| `INTERNAUTE_SESSION_SECRET` | les internautes connectés doivent se reconnecter | aucune |
| `INTERNAUTE_TOKEN_SECRET` | les liens de parcours en cours (30 minutes) et les liens CADA déjà envoyés cessent d'agir | vérifier qu'aucune saisine CADA n'attend une confirmation par lien |
| `GESTION_JETON_CLE` | 🔴 chaque collaborateur doit recliquer sur « Connecter mon Google Drive » ; les pages de compléments ouvertes doivent être rechargées | **ne le changer que s'il est identique à celui du Mac ou compromis** |
| mot de passe de la base (rôle `ubuntu`) | aucun, si `.env` et PostgreSQL changent ensemble | script en une transaction, comme l'étape 3a du 06/12 |
| clés MinIO | aucun, si MinIO et `.env` changent ensemble | arrêt de quelques secondes |

Modèle (pour `ADMIN_SESSION_SECRET` ; les autres sont identiques, au nom de la variable près) :

```
ssh -o BatchMode=yes svav-prod 'set -e; E=/home/ubuntu/sansvisavis/shared/.env; V=ADMIN_SESSION_SECRET; cp -p $E $E.avant-$V-$(date +%Y%m%d); N=$(openssl rand -hex 32); grep -q "^$V=" $E && sed -i "s|^$V=.*|$V=$N|" $E || printf "\n%s=%s\n" "$V" "$N" >> $E; unset N; chmod 600 $E; echo "$V : $(sed -n "s/^$V=//p" $E | tr -d "\n" | wc -c) caractères"; sudo systemctl restart svav-next svav-gestion-continu; sleep 20; systemctl is-active svav-next svav-gestion-continu'
```

**Retour arrière** : remettre la copie `.env.avant-<variable>-<date>` et redémarrer les deux services.

Dans tous les cas : retirer du `.env` du serveur les lignes `ADMIN_PASSWORD` et `ADMIN_PASSWORD_ARGON2_B64` si le relevé les montre (elles ne
sont plus lues par aucun code) :

```
ssh -o BatchMode=yes svav-prod 'set -e; E=/home/ubuntu/sansvisavis/shared/.env; cp -p $E $E.avant-retrait-secours; sed -i "/^ADMIN_PASSWORD=/d; /^ADMIN_PASSWORD_ARGON2_B64=/d" $E; grep -cE "^ADMIN_PASSWORD" $E || true'
```

---

## Étape 6 — Caddy : en-têtes au frontal (facultatif)

But : que les en-têtes essentiels soient posés même si l'application ne répond pas (page d'erreur de Caddy). Depuis le second lot,
l'application n'envoie plus `X-Powered-By` : cette étape n'est plus qu'un filet.

Fichier `/etc/caddy/Caddyfile` (aujourd'hui : `encode zstd gzip` et `reverse_proxy 127.0.0.1:3000`). Proposition :

```
authentification.sansvisavis.com {
	encode zstd gzip
	header {
		-X-Powered-By
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options "nosniff"
	}
	reverse_proxy 127.0.0.1:3000
}
```

⚠️ Ne pas y poser `Referrer-Policy`, `X-Frame-Options` ni `Content-Security-Policy` : Caddy remplacerait ceux, plus stricts, que
l'application pose sur ses routes (pièces jointes, page des compléments, anti-encadrement).

```
ssh -t svav-prod 'sudo cp -p /etc/caddy/Caddyfile /etc/caddy/Caddyfile.avant-entetes && sudoedit /etc/caddy/Caddyfile'
ssh -o BatchMode=yes svav-prod 'sudo -u caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | tail -n 2'
ssh -t svav-prod 'sudo systemctl reload caddy && sleep 3 && curl -s -D - -o /dev/null https://authentification.sansvisavis.com/admin/login | tr -d "\r" | grep -i -E "^(HTTP/|strict-transport|x-content-type|x-powered-by)"'
```

Ne recharger que si `caddy validate` répond « Valid configuration ». **Retour arrière** :
`ssh -t svav-prod 'sudo cp -p /etc/caddy/Caddyfile.avant-entetes /etc/caddy/Caddyfile && sudo systemctl reload caddy'`.

**Journal d'accès : on reste SANS (décision d'Arno du 06/12/2026).** Aucune directive `log` n'est ajoutée au Caddyfile : ni les adresses à
jeton (`/complement/<jeton>`, `?j=…`) ni les adresses des visiteurs ne sont écrites sur le disque du serveur. Ne pas en ajouter une « pour
voir » lors d'un dépannage. Pour constater une attaque, on lit ce que l'application garde déjà : le journal nominatif des connexions (tuile
Audit, « Dernières connexions »), les compteurs de tentatives, et `journalctl -u svav-next`. Le relevé n° 3 vérifie qu'aucune directive `log`
n'existe et qu'aucune adresse à jeton n'est dans le journal de Caddy.

---

## Étape 7 — Sauvegardes : prouver qu'on sait restaurer (selon le relevé n° 7)

Trois choses à établir une fois, puis une fois par trimestre :

1. **La clé privée de déchiffrement n'est pas sur le serveur** (le relevé n° 7 la cherche). Si elle y est : la déplacer hors du serveur
   (gestionnaire de mots de passe d'Arno + une copie papier ou une clé USB rangée ailleurs), puis la retirer du serveur.
2. **Arno sait déchiffrer une archive sur le Mac** : récupérer la dernière archive `svav-AAAA-MM-JJ_HHMM.tar.zst.age` de l'espace OVH,
   `age -d -i <clé privée> -o essai.tar.zst <archive>` puis `zstd -d essai.tar.zst && tar -tf essai.tar | head`. Travailler dans
   `.captures/sauvegardes/` et effacer l'essai ensuite.
3. **Une restauration complète fonctionne** : sur le Mac, dans une base jetable (`createdb svav_essai_restauration`,
   `pg_restore -d svav_essai_restauration <dump>`, quelques comptages, `dropdb svav_essai_restauration`). Jamais sur la base de production.

Aucune commande n'est à lancer sur le serveur pour cette étape, sauf le déplacement de la clé s'il est nécessaire.

---

## Étape 8 — Le compte qui fait tourner l'application (selon les relevés n° 1 et n° 4)

Si le relevé montre que le compte `ubuntu` fait tourner l'application **et** peut devenir administrateur sans mot de passe (`NOPASSWD`),
une faille de l'application donnerait la main sur tout le serveur, sauf là où `NoNewPrivileges=true` l'interdit (les gabarits du dépôt le
posent ; le relevé n° 4 le confirme unité par unité, MinIO compris).

- Si `NoNewPrivileges=yes` est confirmé partout : situation acceptable ; rien à faire dans l'immédiat.
- Sinon, pour chaque unité qui ne l'a pas : `sudo systemctl edit <unité>` et ajouter `[Service]` / `NoNewPrivileges=true`, puis
  `sudo systemctl restart <unité>`. **Retour arrière** : `sudo systemctl revert <unité>` puis redémarrage.
- À terme (lot à part, à préparer et répéter) : un compte de service dédié, sans droit sudo, propriétaire des seuls dossiers de l'application.

---

## Étape 9 — Double authentification de l'administration (lot de code séparé, plus tard, sur accord d'Arno)

Décision d'Arno du 06/12/2026 : **pas maintenant** (elle change l'écran de connexion). C'est le premier risque qui reste : un mot de passe volé
suffit pour entrer. Proposition, à valider avant tout code :
- application d'authentification (code à 6 chiffres, norme TOTP) ; aucun SMS ; secret chiffré en base avec la clé existante ;
- activation **par chaque compte**, depuis « Changer mon mot de passe », avec 10 codes de secours à usage unique ; d'abord facultative, puis
  rendue obligatoire compte par compte par un administrateur, quand chacun l'a activée ;
- limite d'essais sur le code ; journal des activations et des désactivations ;
- téléphone perdu : un code de secours, ou la désactivation par un administrateur ; pour Arno, `npm run admin:secours` sur le serveur reste la
  voie ultime (elle désactivera aussi la double authentification du compte) ;
- migration additive ; aucune connexion existante coupée à la mise en production.

En attendant : mots de passe uniques et longs (gestionnaire de mots de passe), et surveillance de la tuile Audit (« Dernières connexions »).

---

## Étape 10 — Dépendances : FAIT le 06/12/2026 (commit `abdb97e1`), sauf l'outil d'essai

Fait, recette arrêtée 1 min 22 s puis relancée : `nodemailer` 10.6.4 (mails identiques à l'octet près, essai réel réussi) et `npm audit fix`
sans `--force` (18 avis → 9). La mise en production (étape 1) installe ces versions d'elle-même, à partir du fichier de verrou.

Reste, à part, quand tu veux (outil d'essai seulement, rien en production) :

```
cd /Users/macbookprom4arnaud/sansvisavis/app
npm install --save-dev --save-exact @playwright/test@1.65.2
npx playwright install webkit
npm test
```

La chaîne d'`exceljs` (lecture des fichiers Excel importés) n'a pas de version corrigée compatible : rien à faire tant qu'il n'en sort pas.

---

## Étape 11 — Hors serveur (Arno)

- Google Workspace et DNS : rapport, § 10.
- GitHub : dépôt `Moutchxp/app` privé, double authentification du compte, clés de déploiement en lecture seule.
- OVH : double authentification de l'espace client ; un instantané avant l'étape 3.
- Mac : `chmod 600 .env`, FileVault actif, tunnel arrêté hors des essais, retirer `ADMIN_PASSWORD` et `ADMIN_PASSWORD_ARGON2_B64` du `.env`.
- Recette publiée : la lancer avec `RECETTE_URL_PUBLIQUE=https://<nom>.trycloudflare.com npm run recette` (le serveur de développement n'admet
  plus que ce tunnel-là, par son nom exact).

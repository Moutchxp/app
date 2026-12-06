# Plan de sécurité pour la production — 06/12/2026

Suite de `docs/AUDIT_SECURITE_2026-12.md`. **Rien de ce document n'a été fait sur le serveur.** Chaque étape est à lancer par Arno, dans le
Terminal du Mac (`whoami` = `macbookprom4arnaud`), quand il le décide. Aucune commande n'affiche un secret.

Règles communes à toutes les étapes :
- une étape à la fois ; lire sa sortie avant de passer à la suivante ;
- chaque étape qui modifie un fichier en garde d'abord une copie datée, et dit comment revenir en arrière ;
- les commandes complètes de chaque étape seront écrites en fichiers `.captures/securite-prod/etape-N-….sh` au moment de la faire (comme
  pour la mise en production du 06/12/2026) ; le texte ci-dessous en est le contenu.

Ordre conseillé : 0 → 1 → 2, puis 3 à 8 selon les relevés. Les étapes 9 à 11 sont des lots de code ou des gestes hors serveur.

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

## Étape 1 — Mettre en production les 18 corrections du code

Aucune migration. Aucune variable nouvelle obligatoire. Procédure habituelle (`deploy/maj/README.md`) :

```
cd /Users/macbookprom4arnaud/sansvisavis/app
mkdir -p .captures/maj
git push
npm run prod:mettre-a-jour -- --essai      2>&1 | tee .captures/maj/essai-securite.txt
npm run prod:mettre-a-jour -- --appliquer  2>&1 | tee .captures/maj/appliquer-securite.txt
```

Ce que ce lot change en production :
- **Personne n'est déconnecté** : toutes les sessions ouvertes par l'application portent déjà l'empreinte du mot de passe.
- Les routes publiques ont un rythme maximum par adresse (`CADENCE_ENTETE_IP=x-forwarded-for` est déjà posé : la limite par adresse s'applique).
- Tout le site reçoit `nosniff`, une consigne de `Referer` et HSTS (un an, sans les sous-domaines — la même valeur que l'administration envoie déjà).
- `/api/sante` ne rend plus que `{"ok":true}` à un visiteur.

Contrôles après la mise à jour (lecture seule) :

```
ssh -o BatchMode=yes svav-prod 'B=https://authentification.sansvisavis.com; cat /home/ubuntu/sansvisavis/current/REVISION; curl -s $B/api/sante; echo; for u in / /admin/login /verifier /tache/reponse; do echo "--- $u"; curl -s -D - -o /dev/null $B$u | tr -d "\r" | grep -i -E "^(HTTP/|strict-transport-security|x-content-type-options|referrer-policy|x-frame-options):"; done'
```

Attendu : `{"ok":true}` ; sur `/` : `nosniff`, `strict-origin-when-cross-origin`, HSTS ; sur `/tache/reponse` : `no-referrer` ; sur
`/admin/login` : `SAMEORIGIN`, `same-origin`, HSTS. Puis se connecter à l'administration et ouvrir Location, Gestion et un mail en HTML.

**Retour arrière** : `deploy/maj/README.md`, « Revenir en arrière à la main », vers la version `ba136e933d16…` (aucune migration à défaire).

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

## Étape 6 — Caddy : en-têtes au frontal, et décision sur le journal d'accès

But : que les en-têtes essentiels soient posés même si l'application ne répond pas (page d'erreur de Caddy), et retirer `X-Powered-By`.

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
l'application pose sur ses routes (pièces jointes, page des compléments).

```
ssh -t svav-prod 'sudo cp -p /etc/caddy/Caddyfile /etc/caddy/Caddyfile.avant-entetes && sudoedit /etc/caddy/Caddyfile'
ssh -o BatchMode=yes svav-prod 'sudo -u caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | tail -n 2'
ssh -t svav-prod 'sudo systemctl reload caddy && sleep 3 && curl -s -D - -o /dev/null https://authentification.sansvisavis.com/admin/login | tr -d "\r" | grep -i -E "^(HTTP/|strict-transport|x-content-type|x-powered-by)"'
```

Ne recharger que si `caddy validate` répond « Valid configuration ». **Retour arrière** :
`ssh -t svav-prod 'sudo cp -p /etc/caddy/Caddyfile.avant-entetes /etc/caddy/Caddyfile && sudo systemctl reload caddy'`.

**Journal d'accès (décision D11 du rapport).** Sans lui, une attaque ne laisse aucune trace exploitable au frontal ; avec lui, les adresses
à jeton (`/complement/<jeton>`, `?j=…`) et les adresses IP des visiteurs seraient écrites sur le disque. S'il est activé : le faire avec un
masquage des jetons, des cookies et des adresses, une durée de conservation courte (90 jours), et **valider le bloc par `caddy validate` avant
tout rechargement**. Le bloc exact sera écrit et éprouvé (sur un Caddy local) si Arno choisit de l'activer.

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

## Étape 9 — Double authentification de l'administration (lot de code, décision D1)

Proposition, à valider avant tout code :
- application d'authentification (code à 6 chiffres, norme TOTP) ; aucun SMS ; secret chiffré en base avec la clé existante ;
- activation **par chaque compte**, depuis « Changer mon mot de passe », avec 10 codes de secours à usage unique ; d'abord facultative, puis
  rendue obligatoire compte par compte par un administrateur, quand chacun l'a activée ;
- limite d'essais sur le code ; journal des activations et des désactivations ;
- téléphone perdu : un code de secours, ou la désactivation par un administrateur ; pour Arno, `npm run admin:secours` sur le serveur reste la
  voie ultime (elle désactivera aussi la double authentification du compte) ;
- migration additive ; aucune connexion existante coupée à la mise en production.

En attendant : mots de passe uniques et longs (gestionnaire de mots de passe), et surveillance de la tuile Audit (« Dernières connexions »).

---

## Étape 10 — Dépendances (lot de code, recette arrêtée — décision D14)

```
cd /Users/macbookprom4arnaud/sansvisavis/app     # recette et tunnel arrêtés
npm install nodemailer@10.6.3
npm audit fix
npm test && npm run verif:build
```

Puis lire les changements de `nodemailer` 10, envoyer en recette un mail d'essai vers a.jorel@sansvisavis.com par chaque voie (SMTP des
permis, Gmail de gestion@), et seulement alors committer `package.json` et `package-lock.json`. `@playwright/test` 1.65.2 : à part
(il faut retélécharger ses navigateurs).

---

## Étape 11 — Hors serveur (Arno)

- Google Workspace et DNS : rapport, § 10.
- GitHub : dépôt `Moutchxp/app` privé, double authentification du compte, clés de déploiement en lecture seule.
- OVH : double authentification de l'espace client ; un instantané avant l'étape 3.
- Mac : `chmod 600 .env`, FileVault actif, tunnel arrêté hors des essais, retirer `ADMIN_PASSWORD` et `ADMIN_PASSWORD_ARGON2_B64` du `.env`.

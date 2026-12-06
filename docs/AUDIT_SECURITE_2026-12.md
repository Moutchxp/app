# Audit de sécurité — Sans Vis-à-Vis / CRITERIMMO — 06/12/2026

Audit défensif demandé par Arno (propriétaire et administrateur du système). Version auditée : `ba136e93` (en production depuis le 06/12/2026).
Aucun secret n'apparaît dans ce document. Aucune attaque n'a été lancée contre la production ni contre un service tiers : les épreuves ont
été faites en recette, sur le Mac.

## 1. Résumé

1. **Aucune faille critique ouverte n'a été trouvée dans le code.** La faille critique du 13/11/2026 (Next.js) est corrigée dans le code ; sa présence en production reste à confirmer par le relevé n° 1 du serveur.
2. **Un visiteur sans compte n'atteint aucune donnée de l'agence** : les 247 routes de l'administration sont derrière le garde central (refus par défaut, compte relu en base à chaque requête), et 337 points d'entrée sur 337 ont été vérifiés.
3. **Dix-huit corrections sont faites et éprouvées en recette** (18 commits, 30 545 tests verts). Les plus importantes : le parcours public ne permet plus d'envoyer un mail d'hameçonnage signé de l'agence ; un mail piégé ne peut plus faire interroger par le serveur ses propres services ; le secret de signature ne suffit plus, seul, à se fabriquer une session d'administrateur.
4. **Le risque principal qui reste est la connexion elle-même : il n'y a pas de double authentification.** Un mot de passe volé suffit pour entrer. C'est la première décision à prendre (§ 11).
5. **Les mails de l'agence peuvent toujours être usurpés** (DMARC en mode « ne rien faire » sur sansvisavis.com et criterimmo.fr) : à corriger par Arno dans le DNS (§ 10).
6. **Les accès Google de l'application sont plus larges que nécessaire** (tout le Drive, boîte gestion@ en écriture, délégation sur tout le domaine) : inchangé depuis le 13/11 (§ 10).
7. **Le parcours public de certification a deux faiblesses de conception** qui demandent un choix d'Arno : un compte peut être créé sur l'adresse mail d'autrui, et le serveur ne revérifie ni l'étage ni la hauteur sous plafond (§ 11).
8. **Entre collaborateurs**, trois fuites de confidentialité sont corrigées (salaires dans l'historique du Suivi CA, « Annuler » sur des coûts, Paramètres Location ouverts à tous) ; cinq autres attendent une décision (§ 11).
9. **Le dossier Drive « Documents clients scannés »** : aucun geste d'écriture ne contourne le garde-fou. Il reconnaissait le dossier à son nom seulement ; il peut maintenant être désigné aussi par son identifiant (un réglage à poser en production).
10. **Aucun secret dans git** (48 391 objets de l'historique relus). Une seule valeur à regarder : l'ancien mot de passe de secours du `.env` du Mac figure dans des fichiers de test (§ 8).
11. **La recette publiée par un tunnel** expose une copie des données réelles sur une adresse publique, derrière la seule connexion, par un serveur de développement : à n'ouvrir que le temps d'un essai (§ 7).
12. **Serveur de production** : sept relevés en lecture seule sont écrits et attendent d'être lancés par Arno (§ 6). Les corrections à y faire sont dans `docs/PLAN_SECURITE_PROD_2026-12.md`.
13. Contrôles de fin : `npm test` vert (2 075 fichiers, 30 545 tests), `npm run verif:build` vert (deux constructions et rejeu des migrations), recette vérifiée à l'écran (14 captures).

## 2. Méthode

- **Lu en entier** : le garde central (`proxy.ts`), l'authentification et les sessions de l'administration, les 33 routes publiques, les pages à jeton, le module Compléments propriétaire, le mode recette, les fichiers de déploiement.
- **Balayé par programme** : les 247 routes de l'administration (garde appelée dans chacun des 337 points d'entrée), tout l'historique git (recherche de secrets), les dépendances (`npm audit`), le DNS public des deux domaines.
- **Trois relectures indépendantes** (parcours public ; Gestion — mails, pièces, Drive ; Location, Transaction, Mon espace, Permis, comptes). Chaque constat retenu a été relu dans le code avant d'être corrigé ou écrit ici.
- **Points de départ** : l'audit des comptes du 14-15/10/2026 (`docs/AUDIT_COMPTES_COLLABORATEURS.md`), l'audit du 13/11/2026 (`.captures/audit-securite/RAPPORT_AUDIT_SECURITE.md`) et l'audit du module Compléments (commit `4d7cf3a5`). Leur état d'aujourd'hui est au § 4.

Statuts employés : **corrigé en recette** (dans le code, commité, éprouvé ; en production à la prochaine mise à jour) · **à faire en production** (voir le plan) · **à faire par Arno** · **à décider par Arno** (rien n'est fait sans son accord).

## 3. Constats

### 3.1 Critique

Aucun constat critique ouvert dans le code. À confirmer sur le serveur : relevés du § 6.

### 3.2 Élevée

| N° | Ce qui pourrait arriver | Preuve | Correction | Statut |
|---|---|---|---|---|
| E1 | **Pas de double authentification.** Un mot de passe volé (hameçonnage, mot de passe réutilisé ailleurs) ouvre toute l'administration : locataires, propriétaires, mails, Drive. | Aucune trace de code à usage unique dans le dépôt ; `app/(admin)/api/admin/session/route.ts`. Reportée le 15/10/2026 « avant l'ouverture de comptes collaborateurs » : il y en a aujourd'hui. | Code à 6 chiffres d'une application d'authentification, codes de secours, retour possible par `npm run admin:secours`. | **à décider par Arno** (touche la connexion) |
| E2 | **Mail d'hameçonnage signé de l'agence.** Sans compte, en deux requêtes, n'importe qui faisait partir de la boîte de l'agence un mail « Votre certificat… » vers l'adresse de son choix, précédé d'un texte de plusieurs lignes avec un lien (le « prénom » n'avait aucune règle). | `app/lib/internaute/ingestion.ts` (avant : « non vide » seulement), `app/lib/email/index.ts` (« Bonjour <prénom>, »). | Prénom et nom sur une ligne, 80 caractères, sans lien, sans balise ; adresse mail unique ; téléphone, adresse et données bornés. | **corrigé en recette** `c903ce1b` |
| E3 | **Émissions et analyses sans limite.** Une seule machine pouvait enchaîner les certificats (PDF, numéro de série, mail), et surtout l'analyse de photo par l'IA payante : facture gonflée, connexions de la base occupées, site arrêté (administration comprise). | `app/api/analyse-photo/route.ts` (aucune limite, photo de taille quelconque), `app/api/certificat/route.ts`, `app/api/internaute/route.ts`. | Rythme maximum par adresse et plafond global (`app/lib/cadence/memoire.ts`) ; pour l'analyse photo, garde posé par `proxy.ts` (le fichier de la route est hors staging). | **corrigé en recette** `8936bd8c` |
| E4 | **Un mail piégé faisait interroger par le serveur ses propres services** (MinIO, administration de Caddy, réseau privé) à son ouverture par un collaborateur. | `app/lib/gestion/relaisImage.ts` : `http://[::ffff:127.0.0.1]:9000/` passait ; un nom de domaine n'était jamais résolu. Essai réel : `127.0.0.1.nip.io` passait. | Nom résolu, chaque adresse vérifiée, connexion imposée vers l'adresse vérifiée, chaque redirection revérifiée. | **corrigé en recette** `835ae10b` |
| E5 | **Une page publique décrivait la base** (version exacte de PostgreSQL et PostGIS, colonnes d'une table, message d'erreur brut) et lançait un comptage coûteux à chaque visite. | `app/api/sante/route.ts`. | Un visiteur reçoit `{ ok: true }` ; le détail reste lisible par un administrateur connecté. | **corrigé en recette** `486578b6` |
| E6 | **Le secret de signature suffisait à se fabriquer une session d'administrateur**, sans connaître aucun mot de passe (un jeton sans empreinte du mot de passe restait accepté). Les outils d'essai du dépôt le faisaient déjà. | `app/lib/admin/etatSession.ts` (`verdictSession`). Essai en recette : jeton signé sans empreinte → 401 ; session normale → 200. | L'empreinte du mot de passe haché est exigée dans tout jeton. | **corrigé en recette** `6922a027` |
| E7 | **Compte ouvert sur l'adresse mail d'autrui** (parcours public). Un tiers crée le compte de `victime@…` avant elle ; quand elle fait ensuite son analyse avec cette adresse, il lit dans « son » espace l'adresse du logement, l'étage, la photo et le certificat. | `app/api/internaute/auth/creer/route.ts`, `app/lib/internaute/authCompte.ts` (aucune preuve de possession de l'adresse), `app/lib/internaute/socle.ts` (l'analyse rejoint le dossier de l'adresse). | Créer le compte par un lien envoyé à l'adresse (comme le « mot de passe oublié »), ou ne rattacher une analyse à un compte existant que si la session le désigne. Les deux changent le parcours. | **à décider par Arno** |
| E8 | **Accès Google trop larges.** Si l'application ou son serveur était compromis : tout le Drive et la boîte gestion@ seraient lisibles et modifiables, et le compte de service peut agir au nom de n'importe quel utilisateur du domaine. | `app/lib/gestion/google.ts:44-46` (`gmail.modify`, `gmail.settings.basic`, `drive`), `compteService.ts:27` (`drive`), `agendaDelegue.ts:18`. | Limiter la délégation aux seules portées utiles dans la console d'administration Google ; Drive partagé dédié ; voir § 10. | **à faire par Arno** (Google Workspace) puis lot de code |
| E9 | **Salaires lisibles par un compte sans « Les coûts »** : l'historique d'un mois de gestion (affiché sous son formulaire) rendait le salaire et le « reste » ; celui des salaires de la Location aussi. | `app/(admin)/api/admin/transaction/route.ts` (vue `journal`). | Même règle que les vues (13/11) : un mois masqué est rendu sans ses clés de salaire. | **corrigé en recette** `9918d7fd` |
| E10 | **« Mon espace » livre le taux de commission de tous les collègues.** Tout compte « Mon espace » reçoit le taux, le statut et « commissionné » de chaque compte actif. | `app/lib/mon-espace/creationRepo.ts:44`, `app/lib/transaction/repo.ts` (`lireNegociateurs` : `tauxCommission`). Sert au pré-remplissage du 07/11/2026. | Ne rendre que le nom et la société, et le taux pour son seul compte ; poser le taux du collègue côté serveur. | **à décider par Arno** (modifie le pré-remplissage) |
| E11 | **Les mails de l'agence peuvent être usurpés** (faux « nouveau RIB » envoyé à un locataire au nom de l'agence). | DNS du 06/12/2026 : `_dmarc.sansvisavis.com` → `p=none` sans adresse de rapport ; `_dmarc.criterimmo.fr` → `p=none` ; SPF en `~all` ; clé DKIM de 1 024 bits. Inchangé depuis le 13/11. | DMARC `quarantine` puis `reject`, DKIM 2 048 bits, SPF `-all` : § 10. | **à faire par Arno** (DNS, Google Workspace) |
| E12 | **Certificat obtenu hors bornes.** Le serveur accepte n'importe quel étage et n'importe quelle hauteur sous plafond (la fourchette 2,40–4,50 m n'existe que dans l'écran), et l'adresse imprimée est un texte libre : on obtient un vrai certificat pour un logement avec vis-à-vis, ou portant une autre adresse. | `app/api/analyse/route.ts` (hauteur : « nombre > 0 »), `app/lib/internaute/ingestion.ts` (étage : tout entier), `app/lib/db/certificatEmission.ts`. | Refuser côté serveur hors de la fourchette, borner l'étage, recalculer l'adresse à partir du point. | **à décider par Arno** (règle métier § 4 de CLAUDE.md) |

### 3.3 Moyenne

| N° | Ce qui pourrait arriver | Preuve | Correction | Statut |
|---|---|---|---|---|
| M1 | **Connexion forcée (espace client).** Une page tierce connectait le navigateur d'un visiteur au compte d'un attaquant, qui recevait ensuite ses analyses. | `app/api/internaute/auth/{login,creer,reinitialiser/confirmer}/route.ts` : aucune vérification de la provenance. | Même contrôle d'origine que l'administration. | **corrigé en recette** `0e8540b9` |
| M2 | **Serveur occupé sans aucun droit.** L'activation d'un compte et le « mot de passe oublié » de l'administration hachaient le mot de passe reçu (64 Mo par calcul) avant de regarder si le lien existait. | `app/lib/admin/invitationRepo.ts`, `reinitialisationRepo.ts`. | Lien lu d'abord ; longueur maximale de 256 caractères ; rythme par adresse. | **corrigé en recette** `08a7fa2b`, `8936bd8c` |
| M3 | **Aucun en-tête de sécurité hors de l'administration** (pas de HSTS pour un simple visiteur, pas de `nosniff`, pas de consigne de `Referer` sur les pages à jeton). | `app/lib/admin/entetesSecurite.ts`. | `nosniff`, `Referrer-Policy`, HSTS sur tout le site ; `no-referrer` sur les pages à jeton. | **corrigé en recette** `13de8ae5` (actif en production à la prochaine mise à jour) |
| M4 | **Feuille de style d'un mail : HTML arbitraire dans le cadre du mail** (images pointées sur nos routes avec la session du lecteur, faux contenu). Aucun script : le bac à sable tient. | `app/lib/gestion/cadreMail.ts` : `<</x/style>` redevenait `</style>`. | Plus aucun « < » ne sort du filtre. | **corrigé en recette** `ba420f4f` |
| M5 | **Ouvrir un mail piégé retirait « non lu » à un autre échange** (étoile et spam de même) : son `Message-ID` entrait tel quel dans la recherche Gmail. | `app/lib/gestion/google.ts` (`chercherParMessageId`), `lectureGmail.ts`. | Un identifiant qui porte un blanc, un guillemet, une parenthèse ou une accolade n'est plus cherché. | **corrigé en recette** `ba420f4f`, `b74ed6b3` |
| M6 | **Un mail mal formé rendait un échange inouvrable** (erreur 503) et faisait échouer un lot de propositions de rattachement. | `app/lib/gestion/htmlMail.ts` (`&#1114112;`), `imagesMail.ts` (`cid:%`). | Plus aucune levée ; un message illisible n'empêche plus d'ouvrir l'échange. | **corrigé en recette** `ba420f4f` |
| M7 | **Paramètres Location › Suivis modifiables par un collaborateur** : modèles des mails automatiques aux locataires et propriétaires, réglages, catégories. La page était réservée aux administrateurs, pas la route. | `app/(admin)/api/admin/location/suivis/route.ts`. | Rôle administrateur exigé par le serveur pour ces six gestes. | **corrigé en recette** `cb664101` |
| M8 | **« Annuler » défaisait n'importe quel geste du Suivi CA**, coûts et salaires compris, pour un compte qui ne peut pas les voir. | `app/(admin)/api/admin/transaction/route.ts` (action `annuler`). | Le geste est lu d'abord ; un geste de coût ou de salaire est réservé aux comptes « Les coûts ». | **corrigé en recette** `9918d7fd` |
| M9 | **Essais sans fin du mot de passe actuel** par qui tient une session ouverte. | `app/(admin)/api/admin/compte/mot-de-passe/route.ts`. | Même limite d'essais que la connexion. | **corrigé en recette** `d6337ea0` |
| M10 | **Message d'erreur brut de la base affiché au visiteur** sur un échec d'analyse. | `app/api/analyse/route.ts`. | Message fixe ; le détail reste au journal du serveur. | **corrigé en recette** `7646bd20` |
| M11 | **Formule de tableur dans l'export des internautes** (un prénom saisi « =… » calculé à l'ouverture du fichier). | `app/lib/internaute/extraction.ts` (`champCsv`). | Valeur précédée d'une apostrophe. | **corrigé en recette** `c903ce1b` |
| M12 | **« Rejoindre une vente » par un numéro de mandat qui se devine** : un collaborateur lit les vendeurs, acquéreurs, prix et honoraires de ventes qui ne sont pas les siennes, puis s'y rattache. | `app/(admin)/api/admin/mon-espace/mandat/route.ts:30`, `app/lib/mon-espace/modificationRepo.ts`. Constat M1-M2 du 13/11, inchangé. | Ne rendre que « pris / libre » et le collègue à contacter ; rattachement validé. | **à décider par Arno** |
| M13 | **La rémunération du collègue de rattachement d'un apporteur** est rendue à tout compte Location (et, par « utiliser », à tout compte Mon espace). | `app/(admin)/api/admin/location/suivi/route.ts:108`, `app/lib/location/suivi/suiviRepo.ts:301`. | La retirer pour un non-administrateur, sauf le collègue concerné. | **à décider par Arno** |
| M14 | **Corriger ou annuler une sortie officielle sans le droit Gestion** (l'enregistrer l'exige). | `app/(admin)/api/admin/location/route.ts:781` (garde) et `:829-833` (aucune). | Même garde, ou accord explicite d'Arno. | **à décider par Arno** |
| M15 | **Pas de politique de contenu (CSP) sur les pages de l'administration** : si un nettoyage était un jour contourné, rien n'arrêterait un script. | `app/lib/admin/entetesSecurite.ts` (choix assumé : une CSP globale remplacerait celle, plus stricte, des routes de pièces). | CSP à nonces posée par `proxy.ts` sur les seules pages, en mode observation d'abord. | **lot dédié à décider** |
| M16 | **Session de l'espace client : 30 jours, non coupée à la déconnexion.** | `app/lib/internaute/authSession.ts`, `app/api/internaute/auth/logout/route.ts`. Constat M10 du 13/11. | Date de révocation comparée à l'émission du jeton ; durée réduite. | **à décider par Arno** |
| M17 | **Bibliothèque d'envoi de mails en retard** (`nodemailer` 9.0.5 : failles connues de lecture d'adresses, côté envoi). La lecture des mails reçus n'est pas concernée (elle embarque une version corrigée). | `npm audit` du 06/12/2026 : 18 avis (1 critique propre à Windows, 3 élevés dont `nodemailer`, 14 moyens). | `nodemailer` 10.6, `npm audit fix` : § 9. | **lot dédié, recette arrêtée** |
| M18 | **Connaître une adresse mail suffit pour écrire dans le dossier d'autrui** : consentements « accordés », analyses, mail non sollicité ; et la réponse dit si l'adresse est déjà cliente. | `app/lib/internaute/socle.ts` (consentements insérés sur un dossier réutilisé), `app/api/internaute/route.ts`. | Aucun consentement sur un dossier réutilisé sans session ; réponse identique dans les deux cas. | **à décider par Arno** (lié à E7) |
| M19 | **La limite d'essais de connexion laisse passer si sa propre base tombe.** | `app/lib/auth/antiBruteforce.ts` (choix assumé : ne jamais bloquer une connexion légitime). | Refuser plutôt que laisser passer. | **à décider par Arno** (pourrait empêcher de se connecter pendant une panne) |
| M20 | **« Documents clients scannés » reconnu à son nom seulement** pour les gestes à l'écran : renommé dans Drive, le dossier ne serait plus protégé contre créer, déposer et joindre. | `app/lib/gestion/driveLectureFichier.ts` (`remonterJusquEnHaut`). | Réglage `GESTION_DRIVE_IDS_INTERDITS` : le dossier désigné aussi par son identifiant. | **corrigé en recette** `2d07a595` ; **réglage à poser en production** (plan, étape 2) |
| M21 | **Recette publiée par un tunnel** : copie des données réelles sur une adresse publique, serveur de développement. Voir § 7. | `scripts/recette.sh`, `next.config.ts:15`. | Limite par adresse activée (`edf321b2`) ; le reste est une règle d'usage. | **partiel** ; **à faire par Arno** |

### 3.4 Faible

| N° | Constat | Preuve | Statut |
|---|---|---|---|
| F1 | Le lien d'invitation restait valable sept jours après une activation par mot de passe temporaire. | `app/lib/admin/invitationRepo.ts` | **corrigé en recette** `8809a49d` |
| F2 | Un lien « mot de passe oublié » recréait un accès sur un dossier d'internaute effacé. | `app/lib/internaute/resetMotDePasse.ts` | **corrigé en recette** `5a7abe5e` |
| F3 | L'image d'un mail pouvait viser n'importe quelle route de l'administration (`…/signature/image/../../…`). | `app/lib/gestion/htmlMail.ts` | **corrigé en recette** `ba420f4f` |
| F4 | « Lu / non lu » et les pièces d'un brouillon se modifient sans le droit d'envoi au nom de gestion@. | `gestion/fils/[id]/lecture/route.ts:39`, `gestion/brouillons/[id]/pieces/route.ts:67,272,308` | **à décider par Arno** |
| F5 | La route Location sert l'objet, l'expéditeur et les noms de pièces de mails de Gestion à un compte « Location seule ». | `app/(admin)/api/admin/location/route.ts:259-262` | **à décider par Arno** |
| F6 | Une pièce jointe est servie sous son type enregistré, sans politique de contenu ; sans danger tant que la liste des types acceptés n'inclut ni HTML ni SVG. | `app/(admin)/api/admin/gestion/pieces/[id]/route.ts:219` | à durcir (lot) |
| F7 | Un administrateur peut régénérer le mot de passe temporaire d'un autre administrateur et le lire. | `app/lib/admin/comptes.ts` | **à décider par Arno** |
| F8 | Cookie de session sans préfixe `__Host-`. Le changer déconnecte tout le monde une fois. | `app/lib/admin/session.ts` | **à décider par Arno** |
| F9 | `X-Powered-By: Next.js` envoyé ; anciennes adresses de tunnel dans `allowedDevOrigins`. Les corriger modifie `next.config.ts`, ce qui redémarre la recette. | `next.config.ts` | prêt, **à faire recette arrêtée** |
| F10 | Une copie technique de tables de permis est versionnée dans git (aucune donnée personnelle : 0 adresse mail, 0 nom). | `sauvegardes/permis_avant_test.sql` | **à décider par Arno** |
| F11 | Messages d'erreur détaillés et dossier du dépôt rendus à des comptes connectés. | `app/(admin)/api/admin/sources/route.ts` | lot |
| F12 | Les interrupteurs des suivis (« Actif / Inactif », mode d'automatisation) se posent avec le seul droit Location. | `app/(admin)/api/admin/location/suivis/route.ts` | **à décider par Arno** |
| F13 | L'historique d'une affaire de « Mon espace » peut porter, dans son entrée de création, des lignes de paye d'autres personnes. | `app/lib/mon-espace/modification.ts` | à confirmer par un essai, puis décider |
| F14 | La commande `admin` n'applique pas la règle des 12 caractères ; le script d'autorisation Drive affiche le jeton dans le terminal. | `app/scripts/admin.ts`, `app/scripts/drive-autoriser.ts` | lot |
| F15 | DNS : pas d'enregistrement CAA, pas de DNSSEC, pas de MTA-STS. | relevé du 06/12/2026 | **à faire par Arno** |
| F16 | Le `.env` du Mac est lisible par tous les comptes du Mac (droits 644). | `ls -la .env` | **à faire par Arno** (`chmod 600`) |

## 4. Les conclusions des audits précédents, revérifiées

| Audit | Constat | État au 06/12/2026 |
|---|---|---|
| 15/10 | Voie de secours retirée du web, limite par compte et par adresse, sessions révocables, contrôle d'origine, en-têtes, journal des connexions | **toujours vrai dans le code** ; l'application des migrations 355 à 357 en production est demandée au relevé n° 6 |
| 15/10 | B — double authentification | **toujours absente** → E1 |
| 13/11 | C1 Next.js 16.2.9 (prise de contrôle à distance) | corrigé dans le code (16.4.6 installé ; `npm audit` ne signale plus rien sur Next) ; en service : relevé n° 1 |
| 13/11 | E2 limite par adresse | confirmé le 06/12 : `CADENCE_ENTETE_IP=x-forwarded-for`, Caddy 2.11.7 sans `trusted_proxies` (il écrase l'en-tête du visiteur) |
| 13/11 | E3 relais d'images | **était resté ouvert** → corrigé `835ae10b` |
| 13/11 | E4 `/api/sante` | **était resté ouvert** → corrigé `486578b6` |
| 13/11 | E5 accès Google | inchangé → E8 |
| 13/11 | M1-M2 mandats de Mon espace | inchangé → M12 |
| 13/11 | M3 routes publiques sans limite | **était resté ouvert** → corrigé `8936bd8c` |
| 13/11 | M4 CSP de l'administration | inchangé → M15 ; le nettoyage des mails a été renforcé (`ba420f4f`) |
| 13/11 | M5 en-têtes hors administration | **était resté ouvert** → corrigé `13de8ae5` (sauf `X-Powered-By` : F9) |
| 13/11 | M7 changement de mot de passe sans limite | **était resté ouvert** → corrigé `d6337ea0` ; « laisser passer » : M19 |
| 13/11 | M8 copie de base dans git | inchangé → F10 |
| 13/11 | M9 DMARC | inchangé → E11 |
| 13/11 | M10 session de l'espace client | inchangé → M16 |
| 13/11 | F1 anciens mots de passe de secours dans le `.env` | inchangé → § 8 |
| 13/11 | B2 pas de journal d'accès Caddy | inchangé (confirmé le 06/12) ; voir le plan, étape 6 |
| 13/11 | B8 49 paquets système en attente | à relire : relevé n° 1 |
| 05/12 | Compléments propriétaire : jeton de 256 bits en empreinte seule, rôle PostgreSQL sans aucun droit sur les tables, page neutre unique, contre-CSRF, limite de débit | **toujours vrai** : code relu ; droits du rôle vérifiés en production le 06/12 (0 table lisible, 4 fonctions) ; en-têtes de la page relus en recette le 06/12 (CSP, `DENY`, `no-referrer`, `no-store`) |

## 5. Ce qui est déjà bien fait

- Garde central fermé par défaut ; compte, droits, empreinte du mot de passe et version de session relus en base à chaque requête ; comptes « observateur » en lecture seule.
- Mots de passe en argon2id, 12 caractères au moins, réponse et durée identiques que le compte existe ou non.
- Tous les jetons envoyés par mail (invitation, mot de passe oublié, réponse à une tâche, réponse à un rendez-vous, compléments) : 256 bits, gardés en empreinte seule, durée limitée, usage unique.
- Aucune injection SQL trouvée (requêtes à paramètres ; noms de colonnes pris dans des listes fermées).
- Mails reçus affichés dans un cadre isolé sans script ; pièces servies avec `nosniff` ; SVG et HTML refusés ; photos ré-encodées.
- Drive : ni partage ni suppression définitive dans le code ; chaque écriture passe par un garde.
- Mode recette : trois couches indépendantes, liste blanche de deux adresses écrite en dur ; hors production et hors recette, aucun envoi réel.
- Déploiement : application en écoute locale seulement, `NoNewPrivileges`, sauvegarde avant chaque mise à jour, rejeu des migrations sur base vide.

## 6. Serveur de production (lecture seule)

Sept relevés sont écrits dans `.captures/audit-securite/serveur-N-….sh`. Chacun est une seule commande `ssh -o BatchMode=yes svav-prod`, sans
aucune écriture, sans secret affiché. **Ils attendent d'être lancés par Arno ; cette section sera complétée avec leurs résultats.**

| N° | Relevé | Ce qu'il établit |
|---|---|---|
| 1 | système et comptes | version en service (Next 16.4.6 ?), mises à jour en attente, mises à jour automatiques, comptes, règles sudo, clés ssh |
| 2 | ssh, pare-feu, ports | clé seule, root interdit, ports ouverts, ufw, fail2ban |
| 3 | Caddy, TLS, en-têtes | configuration, certificat, versions de TLS, en-têtes rendus par page |
| 4 | services | compte et isolement de chaque service, tunnel absent du serveur |
| 5 | fichiers et secrets | droits des `.env`, copies qui traînent, longueur des secrets, secrets identiques à ceux du Mac (oui / non), jetons dans les journaux (comptes) |
| 6 | PostgreSQL | écoute, pg_hba, rôles et types de mots de passe, droits de PUBLIC, migrations de sécurité appliquées |
| 7 | sauvegardes et stockage | dernière sauvegarde, chiffrement, copie hors serveur, clé privée absente du serveur, MinIO fermé à l'anonyme |

Déjà établi (relevés des 13/11 et 06/12/2026) : pare-feu actif (22, 80, 443 seulement) ; ssh par clé, root interdit, fail2ban actif ;
PostgreSQL et MinIO en écoute locale seulement ; Caddy 2.11.7 sans journal d'accès ; sauvegarde nocturne à 03 h 30 avec copie chiffrée
vers l'espace OVH et rotation ; 49 paquets en attente au 13/11 ; `rpcbind` en écoute (bloqué par le pare-feu).

## 7. Recette et tunnel

- **Qui peut atteindre la recette par le tunnel** : toute personne qui connaît l'adresse `https://<quatre mots>.trycloudflare.com`. Elle n'est pas devinable, mais elle figure dans les mails de recette et dans l'historique des navigateurs. Aucune barrière devant elle.
- **Ce qui est derrière** : une copie des données réelles (58 000 mails, annuaire, comptes de l'administration avec leurs vrais mots de passe), protégée par la seule connexion, sans double authentification.
- **Le serveur est celui de développement** : il répond sans session aux points d'accès de son outillage (essai local : `200` pour une requête présentée avec une origine `trycloudflare.com`, `403` pour un site tiers). Ils servent le code source de l'application (jamais le `.env` : `/.env`, `/.git/config`, `/package.json` → `404`).
- **Fait** : `npm run recette` pose désormais la limite par adresse quand la recette est publiée (`edf321b2`).
- **Règles d'usage proposées** : n'ouvrir le tunnel que le temps d'un essai et l'arrêter ensuite ; pour un usage durable, un tunnel nommé derrière Cloudflare Access (code à usage unique envoyé à a.jorel@sansvisavis.com) ; retirer `*.trycloudflare.com` de `next.config.ts` (F9), le nom exact du tunnel étant déjà fourni par `RECETTE_ORIGINES_DEV`.

## 8. Secrets

- **Historique git entier** (48 391 objets, toutes les branches) : aucune clé privée, aucune clé Google, aucun jeton, aucun `.env`, aucune adresse de base avec mot de passe.
- **Une valeur à regarder** : la valeur de `ADMIN_PASSWORD` du `.env` du Mac est écrite dans trois fichiers du dépôt (`app/lib/admin/password.test.ts`, `app/lib/admin/breakglassB64.test.ts`, `docs/RAPPORT_BUILD_fix_env_expansion_breakglass_b64.md`), depuis juillet. Cette variable n'est plus lue par aucun code (`ADMIN_PASSWORD_ARGON2_B64` non plus). Marche à suivre : § 12.
- **`.env` du Mac** : hors de git, droits 644 (F16). Il porte les clés de l'IA, du stockage, de l'envoi de mails, le jeton Google du Drive des permis et les secrets de session.
- **Production** : le relevé n° 5 dira si les secrets du serveur sont les mêmes que ceux du Mac (oui / non, sans rien afficher). S'ils le sont, ils sont à changer : plan, étape 5.
- **Jetons Google des collaborateurs** : chiffrés en base (AES-256-GCM) ; jeton de gestion@ dans un fichier hors dépôt en accès restreint.

## 9. Dépendances

- Next.js 16.4.6 et React 19.2.4 : aucun avis dans `npm audit` au 06/12/2026 (Next 16.5.0 existe, sans avis contre 16.4.6). Version de Node du serveur : relevé n° 1.
- `npm audit` : 18 avis. `cross-spawn` (critique, propre à Windows : sans objet sur le serveur) ; `nodemailer` 9.0.5 (élevé : lecture d'adresses, côté envoi) ; `@playwright/test` 1.55.0 (élevé : outil d'essai seulement) ; `exceljs` et ses dépendances (moyens, sans version corrigée compatible).
- Proposition (lot dédié, recette arrêtée, car `npm install` modifie les modules sous le serveur en marche) : `nodemailer` 10.6 avec relecture de ses changements et un envoi d'essai ; `npm audit fix` ; `@playwright/test` 1.65.2.

## 10. Google Workspace et DNS — préconisations pour Arno

Google Workspace (console d'administration) :
1. **Validation en deux étapes obligatoire** pour tous les comptes, avec une clé de sécurité ou une application d'authentification (pas le SMS) ; 2 clés pour le compte administrateur.
2. **Un compte super-administrateur séparé**, qui ne sert qu'à administrer (pas à lire ses mails).
3. **Contrôle des accès des applications** (Sécurité › Contrôle des accès aux API) : n'autoriser que le client OAuth de l'application ; bloquer les autres applications tierces.
4. **Délégation à l'échelle du domaine** du compte de service : vérifier qu'elle ne porte que `drive` et `calendar.events`, et rien d'autre ; noter qui peut la modifier.
5. **Alertes** (Règles › Alertes) : connexion suspecte, mot de passe divulgué, transfert automatique de mails créé, application autorisée, téléchargement massif dans Drive.
6. **Transfert automatique** vers l'extérieur désactivé ; POP et IMAP limités à ce dont la relève a besoin.
7. **Drive** : partage externe limité (liste blanche de domaines, ou avertissement) ; le dossier « Documents clients scannés » en lecture seule pour tous sauf son propriétaire.
8. **Journal d'audit** : le consulter une fois par mois (connexions, jetons OAuth, Drive).

DNS :
1. DMARC : ajouter une adresse de rapport (`rua=`) sur sansvisavis.com, lire les rapports deux à trois semaines, puis `p=quarantine`, puis `p=reject`.
2. DKIM : générer une clé de 2 048 bits dans la console Google et remplacer l'enregistrement.
3. SPF : `-all` une fois DMARC en `quarantine` ; vérifier que `spf.mailpro.com` sert encore.
4. CAA : `0 issue "letsencrypt.org"` sur sansvisavis.com.

Autres comptes : double authentification sur OVH, GitHub (et vérifier que le dépôt `Moutchxp/app` est **privé**), le registraire du domaine, Cloudflare.

## 11. Ce qui attend la décision d'Arno

| N° | Décision | Pourquoi je ne l'ai pas faite |
|---|---|---|
| D1 | Double authentification de l'administration (E1) | touche la connexion |
| D2 | Espace client : compte confirmé par mail, ou analyse rattachée à un compte seulement avec sa session (E7, M18) | change le parcours public |
| D3 | Certificat : fourchette de hauteur, borne d'étage et adresse contrôlées par le serveur (E12) | règle métier § 4 |
| D4 | Mon espace : taux de commission des collègues (E10) ; « Rejoindre » par numéro de mandat (M12) | modifie des fonctions existantes |
| D5 | Rémunération du collègue de rattachement d'un apporteur (M13) | masquerait une information affichée |
| D6 | Corriger et annuler une sortie sans le droit Gestion (M14) ; métadonnées de mails servies à « Location seule » (F5) | bloquerait des gestes existants |
| D7 | « Lu / non lu » et pièces d'un brouillon sans le droit d'envoi (F4) ; interrupteurs des suivis (F12) | bloquerait des gestes existants |
| D8 | Anti-cadre sur le site public : le site vitrine encadre-t-il l'application ? | décision du 15/10/2026 à confirmer |
| D9 | Limite d'essais « fermée » pendant une panne de ses compteurs (M19) | pourrait empêcher de se connecter |
| D10 | Cookie `__Host-` (F8) ; mot de passe temporaire d'un administrateur par un autre (F7) | déconnexion générale ; choix d'organisation |
| D11 | Journal d'accès de Caddy : l'activer (pour pouvoir constater une attaque) avec les adresses à jeton masquées, ou rester sans | choix du 06/12/2026 contraire à la préconisation du 13/11 |
| D12 | Session de l'espace client : durée et révocation (M16) | choix de confort |
| D13 | Retirer de git `sauvegardes/permis_avant_test.sql` (F10) | suppression |
| D14 | Lot « dépendances » (M17) et lot « `next.config.ts` » (F9), recette arrêtée | redémarre la recette |
| D15 | CSP de l'administration (M15) | lot dédié, risque d'affichage |

## 12. Ce qu'Arno doit faire lui-même

1. Lancer les sept relevés du serveur (§ 6), un par un.
2. Google Workspace et DNS : § 10.
3. Ancien mot de passe de secours (§ 8) : s'il sert encore quelque part comme vrai mot de passe (compte de l'administration, autre service), le changer là ; puis retirer les lignes `ADMIN_PASSWORD` et `ADMIN_PASSWORD_ARGON2_B64` du `.env` du Mac et du serveur (elles ne sont plus lues).
4. Poser `GESTION_DRIVE_IDS_INTERDITS` en production (plan, étape 2).
5. Sur le Mac : `chmod 600 /Users/macbookprom4arnaud/sansvisavis/app/.env` ; vérifier que FileVault est actif ; arrêter le tunnel hors des essais.
6. Pousser les commits et lancer la mise en production quand il le décide (plan, étape 1).

## 13. Contrôles de fin

- `npm test` (types puis suite entière) : **2 075 fichiers, 30 545 tests verts, 21 ignorés**.
- `npm run verif:build` : construction de production (Turbopack) OK, construction webpack OK, migrations rejouées sur une base vide OK. Aucune migration nouvelle.
- Recette (`.captures/audit-securite/verif-recette-sortie.txt`, captures `recette-01` à `recette-14`) : connexion (ordinateur et téléphone), accueil de l'administration, Location, Compléments propriétaires, Gestion, pages publiques ; aucune erreur de construction, aucune erreur de console sur les écrans connectés ; 60 mails en HTML relus par la route (60 en 200, aucune feuille de style avec un « < ») ; relais d'images : 3 images réelles rapportées ; page publique du propriétaire : page neutre et en-têtes inchangés.
- Trois attaques rejouées sur la recette, toutes refusées : connexion à l'espace client depuis un autre site (403), prénom de plusieurs lignes avec un lien (422), connexion à l'administration depuis un autre site (403).
- Écritures faites en recette par la vérification : les traces anonymes « ouverture / lien invalide » de la page publique (trois visites), comme pour tout visiteur. La liste des tâches de la Gestion n'a pas été appelée (sa lecture relance la reprise d'agenda) : la tâche d'essai 57 n'a pas été touchée.

## 14. Commits (non poussés)

| Commit | Objet |
|---|---|
| `486578b6` | `/api/sante` ne dit plus rien de la base à un visiteur |
| `835ae10b` | relais des images des mails (requêtes vers les services internes) |
| `c903ce1b` | parcours public : saisies bornées, export sans formule |
| `8936bd8c` | rythme maximum sur les routes publiques |
| `08a7fa2b` | activation et mot de passe oublié : lien lu avant tout calcul |
| `7646bd20` | `/api/analyse` : message d'erreur fixe |
| `0e8540b9` | espace client : contrôle d'origine des routes qui ouvrent une session |
| `6922a027` | session de l'administration : empreinte du mot de passe exigée |
| `d6337ea0` | changement de mot de passe : limite d'essais |
| `13de8ae5` | en-têtes de sécurité sur tout le site |
| `9918d7fd` | Suivi CA : salaires absents de l'historique, « Annuler » réservé |
| `cb664101` | Paramètres Location › Suivis réservés aux administrateurs côté serveur |
| `ba420f4f` | Gestion : quatre corrections sur les mails reçus |
| `2d07a595` | Drive : dossier interdit désigné aussi par son identifiant |
| `8809a49d` | invitation en attente fermée après un changement de mot de passe |
| `5a7abe5e` | espace client : pas de réinitialisation sur un dossier effacé |
| `b74ed6b3` | menu Gmail sans import (suite de `ba420f4f`) |
| `edf321b2` | recette publiée : limite par adresse |

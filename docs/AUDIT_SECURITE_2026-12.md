# Audit de sécurité — Sans Vis-à-Vis / CRITERIMMO — 06/12/2026

Audit défensif demandé par Arno (propriétaire et administrateur du système). Version auditée : `ba136e93` (en production depuis le 06/12/2026).
Aucun secret n'apparaît dans ce document. Aucune attaque n'a été lancée contre la production ni contre un service tiers : les épreuves ont
été faites en recette, sur le Mac.

**Second lot du 06/12/2026** : après les décisions d'Arno sur les points « à décider », dix corrections de plus ont été faites (onze commits). La règle
d'Arno : *aucune fonction ni aucun comportement de l'interface n'est modifié ; le serveur n'envoie, n'accepte et n'exécute que ce que
l'écran montre ou permet à la personne connectée*. Ce qu'un écran montre ou permet aujourd'hui n'a pas été retiré : c'est noté en
proposition (§ 11).

**Complément du 06/12/2026 au soir** : Arno a tranché le point laissé ouvert sur la décision 4 (le taux de commission des collègues). Le
pré-remplissage est gardé à l'identique ; le taux d'un collègue n'est plus dans la page, il est demandé au serveur au moment où on le choisit
(§ 11.1). Ce document est à jour de ce complément.

## 1. Résumé

1. **Aucune faille critique ouverte n'a été trouvée dans le code.** La faille critique du 13/11/2026 (Next.js) est corrigée dans le code ; sa présence en production reste à confirmer par le relevé n° 1 du serveur.
2. **Un visiteur sans compte n'atteint aucune donnée de l'agence** : les 247 routes de l'administration sont derrière le garde central (refus par défaut, compte relu en base à chaque requête), et 337 points d'entrée sur 337 ont été vérifiés.
3. **Vingt-neuf corrections sont faites et éprouvées en recette**, en deux lots et un complément (18, 11 puis 1 commit de code ; 30 841 tests verts). Rien de visible ne change pour qui utilise l'application.
4. **Le risque principal qui reste est la connexion elle-même : il n'y a pas de double authentification.** Décision d'Arno : un lot séparé, plus tard (elle change l'écran de connexion).
5. **Les mails de l'agence peuvent toujours être usurpés** (DMARC en mode « ne rien faire » sur sansvisavis.com et criterimmo.fr) : à corriger par Arno dans le DNS (§ 10).
6. **Les accès Google de l'application sont plus larges que nécessaire** (tout le Drive, boîte gestion@ en écriture, délégation sur tout le domaine) : inchangé depuis le 13/11 (§ 10).
7. **Certificat** : le serveur applique désormais exactement les bornes du formulaire (étage, hauteur sous plafond, adresse de la liste, type de bien, époque). Une hauteur de 60 m ne donne plus un faux certificat. Reste en proposition : l'étage n'a aucun maximum, parce que l'écran n'en a pas.
8. **Entre collaborateurs**, le serveur n'envoie plus ce que l'écran n'affiche pas (historique des structures, lignes de paye, fiche d'apporteur d'un collègue, pièces de mails) et exige les droits que l'écran réserve (Paramètres Location en lecture, alertes, aperçu d'une sortie, « Rejoindre une vente »). Ce que l'écran montre ou permet aujourd'hui à tout compte n'a pas été retiré (§ 11). **Le taux de commission d'un collègue** n'est plus dans la page de « Mon espace » : le serveur rend celui du seul collègue choisi, au moment du choix, à qui a le droit de créer ce compromis ; l'écran est le même, au pixel près.
9. **Le dossier Drive « Documents clients scannés »** : aucun geste d'écriture ne contourne le garde-fou ; il peut être désigné aussi par son identifiant (un réglage à poser en production).
10. **Aucun secret dans git** (48 391 objets de l'historique relus). Une seule valeur à regarder : l'ancien mot de passe de secours du `.env` du Mac figure dans des fichiers de test (§ 8).
11. **Site public** : seuls le site lui-même, le site vitrine et l'application peuvent l'afficher dans un cadre ; en production le cookie de session porte le préfixe `__Host-` (**une reconnexion de chacun à la mise en production**) ; la limite d'essais de connexion se ferme si ses compteurs tombent en panne.
12. **Dépendances** : la bibliothèque d'envoi de mails est à jour (les mails fabriqués sont identiques à l'octet près) ; 18 avis de sécurité → 9, tous dans des outils ou sans correction compatible.
13. **La recette publiée par un tunnel** expose une copie des données réelles derrière la seule connexion, par un serveur de développement : à n'ouvrir que le temps d'un essai (§ 7). Le joker qui admettait n'importe quel tunnel est retiré.
14. **Serveur de production** : sept relevés en lecture seule attendent d'être lancés par Arno (§ 6). Ce qu'il faudra y faire est dans `docs/PLAN_SECURITE_PROD_2026-12.md`.
15. Contrôles de fin : `npm test` vert (2 088 fichiers, 30 841 tests), `npm run verif:build` vert, recette vérifiée à l'écran (19 captures après son redémarrage, puis 11 captures comparées avant / après pour le taux de commission : identiques au pixel près).

## 2. Méthode

- **Lu en entier** : le garde central (`proxy.ts`), l'authentification et les sessions de l'administration, les 33 routes publiques, les pages à jeton, le module Compléments propriétaire, le mode recette, les fichiers de déploiement.
- **Balayé par programme** : les 247 routes de l'administration (garde appelée dans chacun des 337 points d'entrée), tout l'historique git (recherche de secrets), les dépendances (`npm audit`), le DNS public des deux domaines.
- **Trois relectures indépendantes** (parcours public ; Gestion — mails, pièces, Drive ; Location, Transaction, Mon espace, Permis, comptes). Chaque constat retenu a été relu dans le code avant d'être corrigé ou écrit ici.
- **Points de départ** : l'audit des comptes du 14-15/10/2026 (`docs/AUDIT_COMPTES_COLLABORATEURS.md`), l'audit du 13/11/2026 (`.captures/audit-securite/RAPPORT_AUDIT_SECURITE.md`) et l'audit du module Compléments (commit `4d7cf3a5`). Leur état d'aujourd'hui est au § 4.

Statuts employés : **corrigé en recette** (dans le code, commité, éprouvé ; en production à la prochaine mise à jour) · **à faire en production** (voir le plan) · **à faire par Arno** · **proposition** (rien n'est fait : cela changerait quelque chose de visible ou retirerait une possibilité existante ; détail au § 11.2).

## 3. Constats

### 3.1 Critique

Aucun constat critique ouvert dans le code. À confirmer sur le serveur : relevés du § 6.

### 3.2 Élevée

| N° | Ce qui pourrait arriver | Preuve | Correction | Statut |
|---|---|---|---|---|
| E1 | **Pas de double authentification.** Un mot de passe volé (hameçonnage, mot de passe réutilisé ailleurs) ouvre toute l'administration : locataires, propriétaires, mails, Drive. | Aucune trace de code à usage unique dans le dépôt ; `app/(admin)/api/admin/session/route.ts`. Reportée le 15/10/2026 « avant l'ouverture de comptes collaborateurs » : il y en a aujourd'hui. | Code à 6 chiffres d'une application d'authentification, codes de secours, retour possible par `npm run admin:secours`. | **décidé par Arno : lot séparé, plus tard, sur son accord** (elle change l'écran de connexion) — plan, étape 9 |
| E2 | **Mail d'hameçonnage signé de l'agence.** Sans compte, en deux requêtes, n'importe qui faisait partir de la boîte de l'agence un mail « Votre certificat… » vers l'adresse de son choix, précédé d'un texte de plusieurs lignes avec un lien (le « prénom » n'avait aucune règle). | `app/lib/internaute/ingestion.ts` (avant : « non vide » seulement), `app/lib/email/index.ts` (« Bonjour <prénom>, »). | Prénom et nom sur une ligne, 80 caractères, sans lien, sans balise ; adresse mail unique ; téléphone, adresse et données bornés. | **corrigé en recette** `c903ce1b` |
| E3 | **Émissions et analyses sans limite.** Une seule machine pouvait enchaîner les certificats (PDF, numéro de série, mail), et surtout l'analyse de photo par l'IA payante : facture gonflée, connexions de la base occupées, site arrêté (administration comprise). | `app/api/analyse-photo/route.ts` (aucune limite, photo de taille quelconque), `app/api/certificat/route.ts`, `app/api/internaute/route.ts`. | Rythme maximum par adresse et plafond global (`app/lib/cadence/memoire.ts`) ; pour l'analyse photo, garde posé par `proxy.ts` (le fichier de la route est hors staging). | **corrigé en recette** `8936bd8c` |
| E4 | **Un mail piégé faisait interroger par le serveur ses propres services** (MinIO, administration de Caddy, réseau privé) à son ouverture par un collaborateur. | `app/lib/gestion/relaisImage.ts` : `http://[::ffff:127.0.0.1]:9000/` passait ; un nom de domaine n'était jamais résolu. Essai réel : `127.0.0.1.nip.io` passait. | Nom résolu, chaque adresse vérifiée, connexion imposée vers l'adresse vérifiée, chaque redirection revérifiée. | **corrigé en recette** `835ae10b` |
| E5 | **Une page publique décrivait la base** (version exacte de PostgreSQL et PostGIS, colonnes d'une table, message d'erreur brut) et lançait un comptage coûteux à chaque visite. | `app/api/sante/route.ts`. | Un visiteur reçoit `{ ok: true }` ; le détail reste lisible par un administrateur connecté. | **corrigé en recette** `486578b6` |
| E6 | **Le secret de signature suffisait à se fabriquer une session d'administrateur**, sans connaître aucun mot de passe (un jeton sans empreinte du mot de passe restait accepté). Les outils d'essai du dépôt le faisaient déjà. | `app/lib/admin/etatSession.ts` (`verdictSession`). Essai en recette : jeton signé sans empreinte → 401 ; session normale → 200. | L'empreinte du mot de passe haché est exigée dans tout jeton. | **corrigé en recette** `6922a027` |
| E7 | **Compte ouvert sur l'adresse mail d'autrui** (parcours public). Un tiers crée le compte de `victime@…` avant elle ; quand elle fait ensuite son analyse avec cette adresse, il lit dans « son » espace l'adresse du logement, l'étage, la photo et le certificat. | `app/api/internaute/auth/creer/route.ts`, `app/lib/internaute/authCompte.ts` (aucune preuve de possession de l'adresse), `app/lib/internaute/socle.ts` (l'analyse rejoint le dossier de l'adresse). | Créer le compte par un lien envoyé à l'adresse (comme le « mot de passe oublié »), ou ne rattacher une analyse à un compte existant que si la session le désigne. Les deux changent le parcours. | **en partie corrigé en recette** `01b99809` : ce que l'écran ne montre pas (identifiant du dossier, réponses de la complétion et de la rectification, délai du « mot de passe oublié ») ; le reste change le parcours → **proposition** (§ 11) |
| E8 | **Accès Google trop larges.** Si l'application ou son serveur était compromis : tout le Drive et la boîte gestion@ seraient lisibles et modifiables, et le compte de service peut agir au nom de n'importe quel utilisateur du domaine. | `app/lib/gestion/google.ts:44-46` (`gmail.modify`, `gmail.settings.basic`, `drive`), `compteService.ts:27` (`drive`), `agendaDelegue.ts:18`. | Limiter la délégation aux seules portées utiles dans la console d'administration Google ; Drive partagé dédié ; voir § 10. | **à faire par Arno** (Google Workspace) puis lot de code |
| E9 | **Salaires lisibles par un compte sans « Les coûts »** : l'historique d'un mois de gestion (affiché sous son formulaire) rendait le salaire et le « reste » ; celui des salaires de la Location aussi. | `app/(admin)/api/admin/transaction/route.ts` (vue `journal`). | Même règle que les vues (13/11) : un mois masqué est rendu sans ses clés de salaire. | **corrigé en recette** `9918d7fd` |
| E10 | **« Mon espace » livre le taux de commission de tous les collègues.** Tout compte « Mon espace » reçoit le taux, le statut et « commissionné » de chaque compte actif. | `app/lib/mon-espace/creationRepo.ts:44`, `app/lib/transaction/repo.ts` (`lireNegociateurs` : `tauxCommission`). Sert au pré-remplissage du 07/11/2026. | Ne rendre que le nom et la société, et le taux pour son seul compte ; poser le taux du collègue côté serveur. | **corrigé en recette** : `826d488c` (l'historique des structures et le statut de chaque collègue ne sortent plus), puis le complément du 06/12 au soir (décision d'Arno) : la page ne porte plus que le taux du compte connecté ; celui d'un collègue est rendu **au moment où on le choisit**, à qui a le droit de créer ce compromis (`GET /api/admin/mon-espace/taux`). Écran identique (§ 11.1) |
| E11 | **Les mails de l'agence peuvent être usurpés** (faux « nouveau RIB » envoyé à un locataire au nom de l'agence). | DNS du 06/12/2026 : `_dmarc.sansvisavis.com` → `p=none` sans adresse de rapport ; `_dmarc.criterimmo.fr` → `p=none` ; SPF en `~all` ; clé DKIM de 1 024 bits. Inchangé depuis le 13/11. | DMARC `quarantine` puis `reject`, DKIM 2 048 bits, SPF `-all` : § 10. | **à faire par Arno** (DNS, Google Workspace) |
| E12 | **Certificat obtenu hors bornes.** Le serveur accepte n'importe quel étage et n'importe quelle hauteur sous plafond (la fourchette 2,40–4,50 m n'existe que dans l'écran), et l'adresse imprimée est un texte libre : on obtient un vrai certificat pour un logement avec vis-à-vis, ou portant une autre adresse. | `app/api/analyse/route.ts` (hauteur : « nombre > 0 »), `app/lib/internaute/ingestion.ts` (étage : tout entier), `app/lib/db/certificatEmission.ts`. | Refuser côté serveur hors de la fourchette, borner l'étage, recalculer l'adresse à partir du point. | **corrigé en recette** `1e2d4f8e` : exactement les bornes du formulaire (étage entier ≥ 0, 22 hauteurs de 2,40 à 4,50 m, adresse de la liste du point, type de bien, époque) ; **propositions** (§ 11) : maximum d'étage, adresse quand la liste est vide |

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
| M12 | **« Rejoindre une vente » par un numéro de mandat qui se devine** : un collaborateur lit les vendeurs, acquéreurs, prix et honoraires de ventes qui ne sont pas les siennes, puis s'y rattache. | `app/(admin)/api/admin/mon-espace/mandat/route.ts:30`, `app/lib/mon-espace/modificationRepo.ts`. Constat M1-M2 du 13/11, inchangé. | Ne rendre que « pris / libre » et le collègue à contacter ; rattachement validé. | **corrigé en recette** `f8633bd0` : structure permise, vente vivante, côté libre — ce que l'écran suppose ; le résumé de l'étape « ce mandat existe déjà » est **affiché** → **proposition** |
| M13 | **La rémunération du collègue de rattachement d'un apporteur** est rendue à tout compte Location (et, par « utiliser », à tout compte Mon espace). | `app/(admin)/api/admin/location/suivi/route.ts:108`, `app/lib/location/suivi/suiviRepo.ts:301`. | La retirer pour un non-administrateur, sauf le collègue concerné. | **en partie corrigé en recette** `826d488c` (Mon espace : la fiche d'un apporteur qu'on ne peut pas modifier est réduite à son nom et son statut TVA) ; côté Location le montant est **affiché** à tout compte (Suivi du mois, annuaire ouvert depuis « Nouveau locataire ») → **proposition** |
| M14 | **Corriger ou annuler une sortie officielle sans le droit Gestion** (l'enregistrer l'exige). | `app/(admin)/api/admin/location/route.ts:781` (garde) et `:829-833` (aucune). | Même garde, ou accord explicite d'Arno. | **proposition** : l'écran le **permet** aujourd'hui à tout compte Location (choix du 20/11/2026) ; rien n'est retiré |
| M15 | **Pas de politique de contenu (CSP) sur les pages de l'administration** : si un nettoyage était un jour contourné, rien n'arrêterait un script. | `app/lib/admin/entetesSecurite.ts` (choix assumé : une CSP globale remplacerait celle, plus stricte, des routes de pièces). | CSP à nonces posée par `proxy.ts` sur les seules pages, en mode observation d'abord. | **proposition** (lot dédié : risque d'affichage) |
| M16 | **Session de l'espace client : 30 jours, non coupée à la déconnexion.** | `app/lib/internaute/authSession.ts`, `app/api/internaute/auth/logout/route.ts`. Constat M10 du 13/11. | Date de révocation comparée à l'émission du jeton ; durée réduite. | **décidé par Arno : 30 jours, inchangé** ; couper la session à la déconnexion reste une **proposition** |
| M17 | **Bibliothèque d'envoi de mails en retard** (`nodemailer` 9.0.5 : failles connues de lecture d'adresses, côté envoi). La lecture des mails reçus n'est pas concernée (elle embarque une version corrigée). | `npm audit` du 06/12/2026 : 18 avis (1 critique propre à Windows, 3 élevés dont `nodemailer`, 14 moyens). | `nodemailer` 10.6, `npm audit fix` : § 9. | **corrigé en recette** `abdb97e1` : `nodemailer` 10.6.4 (mails identiques à l'octet près, essai réel réussi), 18 avis → 9 ; restent `@playwright/test` et la chaîne d'`exceljs` (§ 9) |
| M18 | **Connaître une adresse mail suffit pour écrire dans le dossier d'autrui** : consentements « accordés », analyses, mail non sollicité ; et la réponse dit si l'adresse est déjà cliente. | `app/lib/internaute/socle.ts` (consentements insérés sur un dossier réutilisé), `app/api/internaute/route.ts`. | Aucun consentement sur un dossier réutilisé sans session ; réponse identique dans les deux cas. | **en partie corrigé en recette** `01b99809` : la réponse ne dit plus si l'adresse est cliente, là où l'écran ne le montre pas ; les consentements sur un dossier réutilisé → **proposition** (lié à E7) |
| M19 | **La limite d'essais de connexion laisse passer si sa propre base tombe.** | `app/lib/auth/antiBruteforce.ts` (choix assumé : ne jamais bloquer une connexion légitime). | Refuser plutôt que laisser passer. | **corrigé en recette** `a7094cc5`, `7e7083c7` (décision d'Arno : fermée pendant une panne ; une table de compteurs absente n'est pas une panne et n'enferme personne dehors) |
| M20 | **« Documents clients scannés » reconnu à son nom seulement** pour les gestes à l'écran : renommé dans Drive, le dossier ne serait plus protégé contre créer, déposer et joindre. | `app/lib/gestion/driveLectureFichier.ts` (`remonterJusquEnHaut`). | Réglage `GESTION_DRIVE_IDS_INTERDITS` : le dossier désigné aussi par son identifiant. | **corrigé en recette** `2d07a595` ; **réglage à poser en production** (plan, étape 2) |
| M21 | **Recette publiée par un tunnel** : copie des données réelles sur une adresse publique, serveur de développement. Voir § 7. | `scripts/recette.sh`, `next.config.ts:15`. | Limite par adresse activée (`edf321b2`) ; le reste est une règle d'usage. | **corrigé pour ce qui dépend du code** `edf321b2`, `cb0b3717` (limite par adresse active depuis le redémarrage du 06/12 ; joker de tunnel retiré) ; le reste est une règle d'usage : **à faire par Arno** |
| M22 | **Les lectures de « Paramètres Location › Suivis » étaient servies à tout compte Location** : réglages complets d'un suivi, mails qui partiraient au prochain passage (destinataires, textes), journaux, modèles et leurs versions. La page n'existe que pour un administrateur. | `app/(admin)/api/admin/location/route.ts` (sept lectures) ; `gestion/preavis/route.ts` (`apercuSuivi`). Trouvé en appliquant la règle d'Arno. | Rôle administrateur exigé, relu en base ; les trois lectures des écrans de travail restent au droit Location. | **corrigé en recette** `13a06801` |
| M23 | **L'aperçu des mails d'une sortie** (destinataires, objets, textes) se lisait avec le seul droit Location, alors que l'écran ne le demande que derrière « Faire sortir », réservé à la Gestion. | `app/(admin)/api/admin/location/route.ts` (`apercu-sortie`). | Même droit que la sortie elle-même. | **corrigé en recette** `13a06801` |
| M24 | **N'importe quel site pouvait afficher nos pages publiques dans un cadre**, sous un faux bouton (détournement de clic). | `app/lib/admin/entetesSecurite.ts` (aucun anti-cadre hors de l'administration : décision du 15/10/2026). | Décision d'Arno du 06/12 : seuls le site lui-même, le site vitrine et l'application ; l'administration et la page du propriétaire gardent leur règle, plus stricte. | **corrigé en recette** `6678a485` |

### 3.4 Faible

| N° | Constat | Preuve | Statut |
|---|---|---|---|
| F1 | Le lien d'invitation restait valable sept jours après une activation par mot de passe temporaire. | `app/lib/admin/invitationRepo.ts` | **corrigé en recette** `8809a49d` |
| F2 | Un lien « mot de passe oublié » recréait un accès sur un dossier d'internaute effacé. | `app/lib/internaute/resetMotDePasse.ts` | **corrigé en recette** `5a7abe5e` |
| F3 | L'image d'un mail pouvait viser n'importe quelle route de l'administration (`…/signature/image/../../…`). | `app/lib/gestion/htmlMail.ts` | **corrigé en recette** `ba420f4f` |
| F4 | « Lu / non lu » et les pièces d'un brouillon se modifient sans le droit d'envoi au nom de gestion@. | `gestion/fils/[id]/lecture/route.ts:39`, `gestion/brouillons/[id]/pieces/route.ts:67,272,308` | **proposition** : l'écran le **permet** aujourd'hui à tout compte Gestion (« lu » se pose de lui-même à l'ouverture d'un mail ; pièces d'un brouillon : choix du 27/11/2026) |
| F5 | La route Location sert l'objet, l'expéditeur et les noms de pièces de mails de Gestion à un compte « Location seule ». | `app/(admin)/api/admin/location/route.ts:259-262` | **en partie corrigé en recette** `13a06801` (les champs que la fenêtre n'affiche pas ne sortent plus) ; noms, dates, expéditeurs et objets sont **affichés** à tout compte Location → **proposition** |
| F6 | Une pièce jointe est servie sous son type enregistré, sans politique de contenu ; sans danger tant que la liste des types acceptés n'inclut ni HTML ni SVG. | `app/(admin)/api/admin/gestion/pieces/[id]/route.ts:219` | vérifié le 06/12 : en recette, 27 pièces portent un type HTML ou XML et **aucune n'a de contenu stocké** (refusées à l'entrée), donc aucune ne peut être servie ; durcissement en **proposition** |
| F7 | Un administrateur peut régénérer le mot de passe temporaire d'un autre administrateur et le lire. | `app/lib/admin/comptes.ts` | **proposition** (choix d'organisation) |
| F8 | Cookie de session sans préfixe `__Host-`. Le changer déconnecte tout le monde une fois. | `app/lib/admin/session.ts` | **corrigé en recette** `43622ec3` : préfixe `__Host-` en production (**une reconnexion de chacun à la mise en production**) |
| F9 | `X-Powered-By: Next.js` envoyé ; anciennes adresses de tunnel dans `allowedDevOrigins`. Les corriger modifie `next.config.ts`, ce qui redémarre la recette. | `next.config.ts` | **corrigé en recette** `cb0b3717` |
| F10 | Une copie technique de tables de permis est versionnée dans git (aucune donnée personnelle : 0 adresse mail, 0 nom). | `sauvegardes/permis_avant_test.sql` | vérifié le 06/12 : la structure de cinq tables, **0 ligne**, aucune donnée → **laissée** (décision d'Arno) |
| F11 | Messages d'erreur détaillés et dossier du dépôt rendus à des comptes connectés. | `app/(admin)/api/admin/sources/route.ts` | laissé : le chemin est **affiché** par l'écran (bloc de commande à coller), réservé à la tuile Sources |
| F12 | Les interrupteurs des suivis (« Actif / Inactif », mode d'automatisation) se posent avec le seul droit Location. | `app/(admin)/api/admin/location/suivis/route.ts` | **corrigé en recette** `13a06801` pour les interrupteurs d'**alertes** ; « Actif / Inactif » était déjà réservé aux administrateurs (le rapport du matin se trompait) ; le **mode d'automatisation** est permis par l'écran à tout compte Location → **proposition** |
| F13 | L'historique d'une affaire de « Mon espace » peut porter, dans son entrée de création, des lignes de paye d'autres personnes. | `app/lib/mon-espace/modification.ts` | **corrigé en recette** `826d488c` |
| F14 | La commande `admin` n'applique pas la règle des 12 caractères ; le script d'autorisation Drive affiche le jeton dans le terminal. | `app/scripts/admin.ts`, `app/scripts/drive-autoriser.ts` | Drive : **corrigé en recette** `2f423e39` (17/12/2026 : le jeton est écrit dans le `.env` et dans un fichier à 600 pour la production, jamais affiché ; seule son empreinte sha256/8 l'est) ; règle des 12 caractères de `admin` : **proposition** (outil en ligne de commande : hors de portée d'un acteur extérieur) |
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
| 13/11 | M1-M2 mandats de Mon espace | corrigé pour ce que l'écran suppose `f8633bd0` → M12 |
| 13/11 | M3 routes publiques sans limite | **était resté ouvert** → corrigé `8936bd8c` |
| 13/11 | M4 CSP de l'administration | inchangé → M15 ; le nettoyage des mails a été renforcé (`ba420f4f`) |
| 13/11 | M5 en-têtes hors administration | **était resté ouvert** → corrigé `13de8ae5`, `6678a485` (anti-cadre), `cb0b3717` (`X-Powered-By`) |
| 13/11 | M7 changement de mot de passe sans limite | **était resté ouvert** → corrigé `d6337ea0` ; « laisser passer » : corrigé `a7094cc5` |
| 13/11 | M8 copie de base dans git | vérifiée : structure seule, 0 ligne → laissée (F10) |
| 13/11 | M9 DMARC | inchangé → E11 |
| 13/11 | M10 session de l'espace client | inchangé → M16 |
| 13/11 | F1 anciens mots de passe de secours dans le `.env` | inchangé → § 8 |
| 13/11 | B2 pas de journal d'accès Caddy | **décision d'Arno du 06/12/2026 : on reste SANS journal d'accès** — aucune adresse à jeton ni adresse de visiteur n'est écrite sur le disque du serveur. La préconisation du 13/11 (« l'activer ») est close ; les traces d'une attaque se lisent dans le journal nominatif des connexions et les compteurs de l'application |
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
aucune écriture, sans secret affiché. **Lancés par Arno le 07/12/2026 entre 08 h 05 et 08 h 30**, avant la mise en production du second lot
(copies identiques dans `.captures/mise-en-prod-2026-12-07/etape1-releveN-….sh`). Résultats ci-dessous, après le tableau.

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

### 6.1 Résultats des relevés du 07/12/2026

**N° 1 — système et comptes.** Ubuntu 24.04.5 LTS, noyau 6.8.0-147, 53 jours sans redémarrage ; 🟠 **redémarrage demandé** par une mise à jour
(libc6, linux-base, deux noyaux). Node 24.22.0, PostgreSQL 17.11 (client 18.6), Caddy 2.11.7, OpenSSL 3.0.13, OpenSSH 9.6 ; application en
service `ba136e93`, Next.js 16.4.6, nodemailer 9.0.5 (10.6.4 arrive avec le second lot : Node ≥ 20 exigé, rempli). 58 paquets à mettre à jour,
**0 de sécurité** ; mises à jour de sécurité automatiques **actives** (origines `-security` seulement, sans redémarrage automatique ; passage
de 06 h 20 : rien à installer). Comptes à interpréteur : `root`, `ubuntu`, `postgres` ; seul `root` a l'uid 0 ; aucun compte avec un mot de passe
utilisable. `ubuntu` : `sudo` sans mot de passe (`NOPASSWD:ALL`, plus une règle étroite pour les sauvegardes, redondante). Une seule clé ssh
autorisée (`arno-ovh-svav`, ED25519), pour `ubuntu` et pour `root`. Connexions interactives : adresse habituelle d'Arno jusqu'au 02/12 ; celle
du 27/11 à 20 h 37 depuis 80.215.39.16 (Bouygues Telecom mobile) **confirmée par Arno**. 2 638 échecs enregistrés (robots).

**N° 2 — ssh, pare-feu, ports.** `PermitRootLogin no`, `PasswordAuthentication no`, `KbdInteractiveAuthentication no`, clé seule ; 0 connexion
par mot de passe en 24 h, 29 par clé (les commandes d'Arno). À durcir (proposition) : `X11Forwarding yes`, `AllowTcpForwarding yes`,
`AllowAgentForwarding yes`, `MaxAuthTries 6`. ufw actif : entrant refusé par défaut, 22, 80, 443 seulement. Boucle locale seulement : Next
(3000), PostgreSQL (5432), MinIO (9000, 9001), administration de Caddy (2019). Ouverts mais bloqués par le pare-feu : `rpcbind` (111),
`rpc.statd` et quatre ports du noyau — **ils servent le montage NFS de l'espace de sauvegarde OVH** (relevé 7) : à garder. fail2ban actif
(prison sshd : 80 bannissements au total, 1 en cours).

**N° 3 — Caddy, TLS, en-têtes.** Caddyfile de 3 lignes (`encode`, `reverse_proxy 127.0.0.1:3000`), valide, **aucune directive `log`**, 0 lien
à jeton dans son journal sur 7 jours. Certificat Let's Encrypt (YE1) jusqu'au 12/01/2027 ; TLS 1.0 et 1.1 refusés, 1.2 et 1.3 acceptés ;
http → https (308). **État d'avant le second lot** : les pages publiques (`/`, `/verifier`, `/espace/connexion`, `/tache/reponse`, `/rdv/reponse`,
`/desabonner`) n'ont ni `nosniff`, ni HSTS, ni anti-encadrement ; `x-powered-by: Next.js` partout ; l'administration a déjà HSTS, `nosniff`,
`SAMEORIGIN`, `same-origin`. (Le filtre `^HTTP/…:` du relevé n'affiche pas la ligne d'état : sans conséquence.)

**N° 4 — services.** Aucune unité en échec ; minuteries passées à l'heure ; **aucun tunnel** sur le serveur. Tous les services de l'application
sous `ubuntu` ; `NoNewPrivileges=yes` sur Next, la relève, la veille, les empreintes Drive, la surveillance, l'analytics et l'archivage —
**pas sur MinIO ni sur la sauvegarde**. Note d'exposition systemd : 8,5 (Next, relève, veille), 8,8 (Caddy), 9,2 (MinIO). Secrets de MinIO dans
`/etc/svav/minio.env` (root seul).

**N° 5 — fichiers et secrets.** Droits corrects : `/home/ubuntu` en 750, `shared/` et `.env` en 600, `~/.config/sansvisavis` en 700, sauvegardes
en 700 ; aucun `.pgpass`. Deux fichiers lisibles par tous, protégés par `/home/ubuntu` en 750 : un export `CA_JBP_2026_octobre.xlsx` (passé en
600 le 07/12, décision d'Arno) et un réglage de Next. Copies : seulement celles prévues (`.env.avant-2026-12-06`). 🔴 **Quatre secrets
IDENTIQUES à ceux du Mac** : `ADMIN_SESSION_SECRET`, `INTERNAUTE_SESSION_SECRET`, `INTERNAUTE_TOKEN_SECRET`, `GESTION_JETON_CLE` (et la clé
MinIO). 🔴 **MinIO aux identifiants d'origine** (ceux d'usine, publics), joignable en local seulement. `ADMIN_PASSWORD` en clair, lu par aucun code.
Aucune variable de recette. Dépôt git du serveur sans identifiant dans l'adresse (clé de déploiement). 8 lignes de `~/.bash_history` qui
ressemblent à des secrets (fichier en 600). Journal de l'application, 7 jours : 0 lien à jeton, 0 mot de passe, 0 jeton Google, 1 ligne avec
une adresse e-mail. Décisions d'Arno du 07/12/2026 : `docs/PLAN_SECURITE_PROD_2026-12.md`, encadré du haut.

**N° 6 — PostgreSQL.** 17.11, `listen_addresses = localhost`, `scram-sha-256`, `ssl = on` ; `log_connections` désactivé (proposition : l'activer).
`pg_hba` : `svav_complement` limité à `sansvisavis` en local (règles 1 à 4), puis `peer` en local et `scram` sur la boucle locale. Rôles :
`postgres` (aucun mot de passe, `peer`), `ubuntu` et `svav_complement` en scram, aucun super-utilisateur hors `postgres`, aucune appartenance.
`PUBLIC` ne peut ni créer dans le schéma `public` ni lire une table. 5 fonctions `SECURITY DEFINER`, toutes des compléments, `search_path`
figé, non exécutables par `PUBLIC` ; `svav_complement` : 0 table lisible, 0 modifiable, 4 fonctions. Administration : 2 administrateurs et 4
collaborateurs actifs (2 désactivés), tous en argon2id, aucun mot de passe temporaire en attente, **1 compte actif sans connexion depuis plus
de 90 jours** (à revoir). Migrations de sécurité de l'audit du 15/10 toutes présentes (356, 357, 355, 227). ✅ **`login_echec` et
`internaute_login_echec` présentes et accessibles par l'application (`t | t`) : condition de la mise en production du second lot remplie.**
Internautes : 35 dossiers, 16 comptes avec mot de passe, 58 projets.

**N° 7 — sauvegardes et stockage.** Sauvegarde de nuit réussie (03 h 30 → 03 h 33, `TERMINEE`, 8,4 Go ; base au format répertoire relue :
4 542 entrées), copie chiffrée `age` sur l'espace OVH monté en NFS (`/mnt/svav-ovh`, 34 archives, 14 jours gardés en entier), aucune archive
chiffrée ailleurs sur le serveur. 🔴 **La clé PRIVÉE de déchiffrement était sur le serveur** (`/etc/svav/sauvegarde-ovh.cle`, root seul) **et
nulle part ailleurs** : une perte du serveur rendait les 34 archives illisibles. **Copiée le 07/12/2026 dans le trousseau macOS d'Arno**
(service `svav-sauvegarde-ovh-cle`, compte `svav`), vérifiée « COPIE CONFORME » sans être affichée ; son retrait du serveur est un lot séparé.
MinIO : écoute locale seulement, lecture anonyme refusée (403 et 403), console en local (200). 34 fichiers « lisibles par tous » sous les
sauvegardes (dont les témoins `TERMINEE`, en 644), tous sous des dossiers en 700 : inaccessibles aux autres comptes. Disque : 343 Go occupés sur 878 (42 %).

## 7. Recette et tunnel

- **Qui peut atteindre la recette par le tunnel** : toute personne qui connaît l'adresse `https://<quatre mots>.trycloudflare.com`. Elle n'est pas devinable, mais elle figure dans les mails de recette et dans l'historique des navigateurs. Aucune barrière devant elle.
- **Ce qui est derrière** : une copie des données réelles (58 000 mails, annuaire, comptes de l'administration avec leurs vrais mots de passe), protégée par la seule connexion, sans double authentification.
- **Le serveur est celui de développement** : il répond sans session aux points d'accès de son outillage (essai local : `200` pour une requête présentée avec une origine `trycloudflare.com`, `403` pour un site tiers). Ils servent le code source de l'application (jamais le `.env` : `/.env`, `/.git/config`, `/package.json` → `404`).
- **Fait** : `npm run recette` pose la limite par adresse quand la recette est publiée (`edf321b2`) — **active depuis le redémarrage du 06/12/2026 à 16 h 40**. Le joker `*.trycloudflare.com` et l'ancien nom de tunnel sont retirés (`cb0b3717`) : le serveur de développement n'admet plus que le tunnel de la recette en cours, par son nom exact. Essai du 06/12 : un tunnel inconnu → `403` ; celui de la recette → admis.
- **Conséquence pratique** : une recette publiée se lance avec `RECETTE_URL_PUBLIQUE=https://<nom>.trycloudflare.com npm run recette` (la façon de faire depuis le 15/11). Lancée sans cette variable, la page ouverte par le tunnel ne se chargerait pas entièrement.
- **Le redémarrage du 06/12** : le serveur a été arrêté 1 min 22 s (installation des dépendances), puis relancé avec les mêmes réglages. Le tunnel n'a pas été touché (même processus depuis le 05/12) et répond. La tâche d'essai 57 n'a pas bougé (dernière modification à 00 h 34, lien utilisé à 11 h 49, valable jusqu'au 13/12).
- **Règles d'usage proposées** : n'ouvrir le tunnel que le temps d'un essai et l'arrêter ensuite ; pour un usage durable, un tunnel nommé derrière Cloudflare Access (code à usage unique envoyé à a.jorel@sansvisavis.com).

## 8. Secrets

- **Historique git entier** (48 391 objets, toutes les branches) : aucune clé privée, aucune clé Google, aucun jeton, aucun `.env`, aucune adresse de base avec mot de passe.
- **Une valeur à regarder** : la valeur de `ADMIN_PASSWORD` du `.env` du Mac est écrite dans trois fichiers du dépôt (`app/lib/admin/password.test.ts`, `app/lib/admin/breakglassB64.test.ts`, `docs/RAPPORT_BUILD_fix_env_expansion_breakglass_b64.md`), depuis juillet. Cette variable n'est plus lue par aucun code (`ADMIN_PASSWORD_ARGON2_B64` non plus). Marche à suivre : § 12.
- **`.env` du Mac** : hors de git, droits 644 (F16). Il porte les clés de l'IA, du stockage, de l'envoi de mails, le jeton Google du Drive des permis et les secrets de session.
- **Production** : le relevé n° 5 dira si les secrets du serveur sont les mêmes que ceux du Mac (oui / non, sans rien afficher). S'ils le sont, ils sont à changer : plan, étape 5.
- **Jetons Google des collaborateurs** : chiffrés en base (AES-256-GCM) ; jeton de gestion@ dans un fichier hors dépôt en accès restreint.

## 9. Dépendances

- Next.js 16.4.6 et React 19.2.4 : aucun avis dans `npm audit` au 06/12/2026 (Next 16.5.0 existe, sans avis contre 16.4.6). Version de Node du serveur : relevé n° 1.
- **Fait le 06/12** (`abdb97e1`) : `nodemailer` 9.0.5 → 10.6.4. Son seul changement cassant est d'exiger Node 20 (Next 16 l'exige déjà). Preuve que les mails ne changent pas : les neuf messages réels de l'application, fabriqués par les deux versions, sont identiques à l'octet près (hors identifiant, date et séparateurs). Essai réel en recette : connexion, TLS et authentification SMTP réussies ; un mail « _TEST » envoyé à a.jorel@sansvisavis.com, accepté par le serveur.
- **Fait le 06/12** : `npm audit fix` sans `--force` — `cross-spawn` 7.1.2 (l'avis critique, propre à Windows) et la famille `typescript-eslint` 8.74.0 (outil de contrôle du code, développement seulement). 18 avis → 9.
- **Restent (9 avis)** : `@playwright/test` 1.55.0 (élevé ; outil d'essai seulement ; sa correction sort de la version déclarée et demande de retélécharger ses navigateurs) ; `exceljs` et ses dépendances (moyens ; la seule « correction » proposée est un retour à une version majeure antérieure). Proposition : `@playwright/test` 1.65.2 avec `npx playwright install webkit`, à part.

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

## 11. Les décisions d'Arno du 06/12/2026, et ce qui reste en proposition

### 11.1 Ce qui a été décidé et fait

| N° | Décision d'Arno | Ce qui a été fait |
|---|---|---|
| 1 | Double authentification : pas dans ce lot | rien ; plan, étape 9 |
| 2 | Espace client : seulement ce qui est invisible | `01b99809` |
| 3 | Certificat : exactement les bornes du formulaire | `1e2d4f8e` |
| 4 | Mon espace : ce qui n'est pas affiché n'est plus envoyé ; « Rejoindre » vérifie ce que l'écran suppose | `826d488c`, `f8633bd0` ; le taux des collègues : **tranché et fait** le 06/12 au soir, ci-dessous |
| 5 | Location : le serveur exige les droits que l'écran réserve | `13a06801` |
| 6 | Gestion (« lu / non lu », pièces d'un brouillon) : même principe, même limite | rien à corriger : l'écran le permet (propositions) |
| 7 | Anti-encadrement, sur tout le site | `6678a485` |
| 8 | Journal d'accès de Caddy : on reste sans | documents accordés (§ 4, plan étape 6) |
| 9 | Dépendances, `X-Powered-By`, anciens tunnels | `abdb97e1`, `cb0b3717` |
| 10 | Cookie `__Host-`, limite fermée en panne, session de 30 jours inchangée, copie de tables de permis | `43622ec3`, `a7094cc5` ; copie : 0 ligne, laissée |

**Décision 4, le taux de commission des collègues — tranché par Arno le 06/12/2026 au soir, et fait.** « On garde le pré-remplissage, à
l'identique à l'écran. Mais le serveur n'envoie plus la liste des taux de tous les collègues à l'ouverture de la page : il renvoie seulement
le taux du collègue choisi, au moment du choix, et uniquement si l'utilisateur connecté a le droit de créer ce compromis. »

- **La page** (`/api/admin/mon-espace/references`) ne porte plus que le taux du compte connecté : il pré-remplit son côté dès l'ouverture.
- **Au moment du choix** d'un collègue, l'écran demande son taux (`GET /api/admin/mon-espace/taux` : la structure, le n° de mandat vérifié, le
  collègue). Le serveur le rend si le compte a le droit de créer CE compromis, par les contrôles de la création : la tuile « Mon espace »
  (relue en base), un compte qui peut écrire (pas un observateur), sa structure, un n° de mandat libre, un collègue que le formulaire propose.
  Sinon : refus, sans aucun taux. Une lecture ne rend jamais plus d'un compte.
- **Le taux d'un compte non commissionné** ne sort jamais : l'écran affiche « Non commissionné » à sa place. (Avant, il partait dans la page
  et repartait dans le dossier enregistré, sans s'afficher ; le serveur ne l'écrivait pas.)
- **La tuile Suivi CA** envoyait la même liste de taux dans ses références, sans qu'aucun de ses écrans la lise : elle n'en sort plus non plus.
- **L'écran** : le choix et son taux se posent ensemble, comme avant. Le même parcours joué par le chemin d'avant et par celui d'après donne le
  même HTML à chaque étape (14 étapes : collègue avec taux, sans taux, non commissionné, retiré, soi-même) et le même dossier envoyé ; en
  recette, 11 captures prises avant puis après la correction sont identiques au pixel près (§ 13).
- **Le délai** : un aller-retour avec le serveur de plus, entre le clic sur le nom et l'affichage de sa commission. Mesuré en recette : de 9 à
  23 ms avant, de 24 à 40 ms après (la lecture elle-même : 9 ms). Sur une connexion lente, pendant l'attente, seule la liste montre déjà le nom
  choisi ; rien d'autre ne bouge (capture `taux-apres-12`). « Enregistrer » appuyé pendant cette attente part quand le taux est là.

Trois choses à savoir, qui découlent de la règle :
1. **Un compte « observateur » (lecture seule)** ne crée pas de compromis : le serveur lui refuse le taux. S'il ouvre quand même le
   formulaire et choisit un collègue, le champ du taux reste vide.
2. **Si le serveur ne répond pas au moment du choix** (deux essais), le champ s'ouvre vide avec « Saisissez le taux de commission de …
   (entre 0 et 100 %) : son profil n'a pas pu être lu. » — une phrase nouvelle, pour ne pas dire à tort que le profil n'a pas de taux.
   Rechoisir le collègue relance la lecture.
3. **Un compte « Mon espace » peut toujours lire le taux d'un collègue en le choisissant** : c'est le pré-remplissage gardé. Ce qui est fermé,
   c'est la liste entière reçue d'un coup, par tout compte, à l'ouverture de la page.

**Un point à te signaler sur la décision 7.** La liste que tu as donnée (le site, le site vitrine, l'application) est posée sur tout le site
public. Sur l'administration et sur la page du propriétaire, j'ai gardé la règle déjà en place, **plus stricte** (l'administration : elle-même
seulement ; la page du propriétaire : aucun cadre). Y admettre le site vitrine aurait affaibli une protection existante. Si le site vitrine
doit un jour encadrer l'administration, dis-le-moi.

**Un point à te signaler sur la décision 3.** Le champ « Adresse du bien » de l'écran est en lecture seule : il prend la première adresse de la
liste du point dès qu'elle arrive. Le serveur fait maintenant la même chose : une adresse reçue qui n'est pas dans la liste du point devient la
première de la liste (jamais un refus). Conséquence dans un seul cas, rare : si la liste n'était pas arrivée à l'écran (réseau coupé à cet
instant), le certificat porte l'adresse que l'écran aurait affichée, et non le texte de repli resté à l'écran.

### 11.2 Ce qui reste en proposition (rien n'est fait), et pourquoi

Chaque ligne changerait quelque chose de visible ou retirerait une possibilité existante : ta règle l'interdit sans ton accord.

| N° | Proposition | Pourquoi elle n'est pas faite |
|---|---|---|
| P1 | Double authentification de l'administration (E1) | change l'écran de connexion (ta décision 1) |
| P2 | Certificat : un maximum d'étage, lié à la hauteur réelle de l'immeuble (E12) | l'écran n'a aucun maximum : 25 appuis sur « + » donnent aujourd'hui un œil à 71 m et un certificat. C'est une règle métier nouvelle |
| P3 | Certificat : l'adresse quand la liste du point est vide (commune hors de notre extraction) | l'écran y accepte un texte libre |
| P4 | Compte de l'espace client confirmé par un lien envoyé à l'adresse (E7) | change le parcours |
| P5 | Ne rattacher une analyse à un compte que si sa session le désigne ; aucun consentement sur un dossier réutilisé sans session (E7, M18) | un client de retour, non connecté, ne retrouverait plus son analyse dans son espace |
| P6 | Écran « Validez vos coordonnées » identique que l'adresse soit connue ou non | aujourd'hui l'écran passe en lecture seule pour une adresse connue : qui remplit le formulaire avec une adresse sait donc si elle est cliente |
| P7 | Fermer la rectification publique et la complétion sans jeton (aucun écran ne les appelle plus) | suppression d'une route existante |
| P8 | ~~Mon espace : ne plus envoyer le **taux de commission** d'un collègue (E10)~~ | **fait le 06/12 au soir, sur décision d'Arno** : le pré-remplissage est gardé, le taux est demandé au moment du choix (§ 11.1) |
| P9 | Mon espace : l'étape « ce mandat existe déjà » ne dirait plus que « pris » et le collègue à contacter (M12) | elle affiche aujourd'hui le bien, les vendeurs, les acquéreurs et les négociateurs |
| P10 | Location : commission du collègue de rattachement d'un apporteur réservée (M13) | affichée à tout compte Location dans le Suivi du mois et dans l'annuaire ouvert depuis « Nouveau locataire » |
| P11 | Location : corriger ou annuler une sortie réservé à la Gestion (M14) | l'écran le permet à tout compte Location (choix du 20/11/2026) |
| P12 | Location : mode d'automatisation d'un suivi réservé aux administrateurs (F12) | le bouton de mode est dans l'en-tête de chaque écran de suivi, pour tous |
| P13 | Location : la fenêtre « Justificatif reçu » limitée aux biens du suivi (F5) | elle affiche aujourd'hui les pièces des mails du bien à tout compte Location |
| P14 | Gestion : « lu / non lu » et pièces d'un brouillon réservés au droit d'envoi (F4) | l'écran le fait pour tout compte Gestion (« lu » se pose à l'ouverture d'un mail) |
| P15 | Politique de contenu (CSP) des pages de l'administration (M15) | risque d'affichage : lot dédié, en mode observation d'abord |
| P16 | Session de l'espace client coupée à la déconnexion (M16) | migration et comportement nouveaux |
| P17 | Cookie `__Host-` aussi pour l'espace client | déconnecterait les internautes une fois (ta décision ne visait que l'administration) |
| P18 | Un administrateur ne lit plus le mot de passe temporaire d'un autre (F7) | choix d'organisation |
| P19 | `@playwright/test` 1.65.2 ; pièces jointes servies sous une politique de contenu (F6) ; règle des 12 caractères dans la commande `admin` (F14) | outils et durcissements sans risque extérieur ; à faire à part |
| P20 | Analyse photo : mêmes bornes que l'analyse (le fichier de la route est hors de mes modifications) | la route ne nourrit pas le certificat ; elle ne rend qu'un score d'affichage |

## 12. Ce qu'Arno doit faire lui-même

1. Lancer les sept relevés du serveur (§ 6), un par un.
2. Google Workspace et DNS : § 10.
3. Ancien mot de passe de secours (§ 8) : s'il sert encore quelque part comme vrai mot de passe (compte de l'administration, autre service), le changer là ; puis retirer les lignes `ADMIN_PASSWORD` et `ADMIN_PASSWORD_ARGON2_B64` du `.env` du Mac et du serveur (elles ne sont plus lues).
4. Poser `GESTION_DRIVE_IDS_INTERDITS` en production (plan, étape 2).
5. Sur le Mac : `chmod 600 /Users/macbookprom4arnaud/sansvisavis/app/.env` ; vérifier que FileVault est actif ; arrêter le tunnel hors des essais.
6. Pousser les commits et lancer la mise en production quand il le décide (plan, étape 1). **Prévenir l'équipe : chacun devra se reconnecter une fois** (le cookie de session change de nom en production).

## 13. Contrôles de fin

Complément du 06/12 au soir (décision 4, le taux de commission d'un collègue) :
- `npm test` (types puis suite entière) : **2 088 fichiers, 30 841 tests verts, 21 ignorés**. Le golden du moteur : 11 sur 11, inchangé.
- `npm run verif:build` : construction de production (Turbopack) **OK**, construction webpack **OK**, migrations rejouées **OK**. Aucune migration nouvelle.
- Épreuves automatiques : la vraie route du taux (17 cas : accordé au compte qui peut créer ce compromis ; refusé sans la tuile, en lecture
  seule, hors de sa structure, sur un n° déjà pris, sans n°, pour un compte hors de la liste) ; les références (aucun taux d'un autre compte) ;
  le vrai écran (26 cas : HTML identique étape par étape, aucune lecture avant le choix, une seule par choix, attente, « Enregistrer »,
  serveur muet) ; les références de la tuile Suivi CA.
- Recette (`.captures/audit-securite/verif-taux-collegue-sortie.txt`) : **47 contrôles, 0 écart**. Onze écrans capturés avant la correction
  (code du commit `bf1cc40b`) puis après : **identiques au pixel près** (`taux-avant-NN` et `taux-apres-NN` : le formulaire ouvert avec mon
  taux, un collègue choisi, un collègue sans taux, un non commissionné, les parts saisies, le négociateur retiré, « Les deux côtés », le
  téléphone, un administrateur « pour un collègue », la tuile Suivi CA et son « + Nouveau compromis »). Deux captures de plus après :
  l'attente sur une connexion très lente (`taux-apres-12`), puis l'arrivée du taux (`taux-apres-13`, identique à la capture 02).
- Accès rejoués sur la recette : le taux rendu au collaborateur pour son compromis (`200`) ; refusé sans session, à un compte sans la tuile
  dont la session prétend l'avoir (`403`), pour une autre structure (`403`), sur un n° de mandat déjà pris (`422`), sans n° ou sans structure
  (`422`), pour un compte désactivé ou inconnu (`404`).
- Écritures faites en recette par la vérification : aucun compte de la recette n'a de taux dans son profil ; le script en a posé deux, d'essai
  (comptes n° 5 et n° 8), et la tuile « Mon espace » au n° 5, le temps de chaque passage, puis a remis les valeurs d'origine (vérifié : aucun
  compte avec un taux, aucune tuile cochée). Aucun compromis n'a été enregistré. La tâche d'essai 57 n'a pas été touchée.
- Ce qui n'a pas pu être éprouvé : le refus fait à un compte « observateur » sur la recette (aucun compte de ce statut n'y existe : éprouvé
  par les tests) ; le délai réel en production (un aller-retour vers le serveur).

Second lot (état `7e7083c7`) :
- `npm test` (types puis suite entière) : **2 085 fichiers, 30 790 tests verts, 21 ignorés**. Le golden du moteur (`pipeline.itest.ts`, seul fichier d'intégration lancé) : 11 sur 11, inchangé.
- `npm run verif:build` : construction de production (Turbopack) **OK**, construction webpack **OK**, migrations rejouées sur une base vide **OK**. Aucune migration nouvelle.
- Recette, après son redémarrage (`.captures/audit-securite/verif-recette-2-sortie.txt`, captures `recette2-01` à `recette2-19`) : **0 écart**. Connexion (ordinateur et téléphone), accueil public, espace client, vérification, page du propriétaire, accueil de l'administration, Location, Compléments, Suivi du mois, Paramètres Location › Suivis, Gestion, Mon espace, Suivi CA ; puis la Location et les Paramètres vus par un collaborateur. Aucune erreur de construction, aucune erreur de console, aucune réponse refusée sur un écran de travail.
- Accès rejoués sur la recette, tous refusés : sept lectures de Paramètres par un collaborateur (`403`), l'aperçu de Paramètres côté Gestion (`403`), une analyse à 60 m de hauteur, à 2,45 m, à un étage négatif (`400`), un enregistrement à 60 m, à un étage négatif, avec un type de bien libre (`422`, rien n'est écrit). Et, pour les mêmes comptes, ce qui doit rester ouvert l'est (`200`).
- Tunnel après le redémarrage : `https://publicly-respectively-atlanta-anticipated.trycloudflare.com/admin/login` → `200`.
- Ce qui n'a pas pu être éprouvé : la connexion avec un vrai mot de passe (les écrans ont été ouverts avec une session fabriquée pour le compte de recette, en lecture) ; le formulaire du propriétaire avec un lien valide.
- Écritures faites en recette par la vérification : une trace anonyme « lien invalide » de la page publique ; un mail « _TEST » vers a.jorel@sansvisavis.com et sa ligne dans la boîte de test ; une ligne de compteur pour la demande de mot de passe oublié d'une adresse inexistante. La liste des tâches de la Gestion n'a pas été appelée : la tâche d'essai 57 n'a pas été touchée.

Premier lot (état `7e37bcb4`) : `npm test` 2 075 fichiers, 30 545 tests ; `npm run verif:build` vert ; 14 captures `recette-01` à `recette-14`.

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
| `7e37bcb4` | rapport d'audit et plan pour la production (premier lot) |
| `6678a485` | anti-encadrement du site public |
| `43622ec3` | cookie de session `__Host-` en production |
| `a7094cc5` | limite d'essais de connexion fermée quand ses compteurs sont en panne |
| `826d488c` | Mon espace : ce que l'écran n'affiche pas n'est plus envoyé |
| `f8633bd0` | Mon espace : « Rejoindre une vente » vérifie ce que l'écran suppose |
| `13a06801` | Location : droits réservés par l'écran exigés par le serveur ; pièces de mails réduites |
| `1e2d4f8e` | certificat : exactement les bornes du formulaire |
| `01b99809` | espace client : plus de réponse ni de délai qui dise qu'une adresse est cliente |
| `abdb97e1` | dépendances : `nodemailer` 10.6.4, `npm audit fix` |
| `cb0b3717` | configuration : `X-Powered-By` retiré, tunnels |
| `7e7083c7` | limite d'essais : une table de compteurs absente n'est pas une panne (suite de `a7094cc5`) |
| `bf1cc40b` | rapport d'audit et plan pour la production (second lot) |
| (le commit qui suit `bf1cc40b`) | Mon espace : le taux de commission d'un collègue, demandé au moment du choix ; rapport et plan mis à jour |

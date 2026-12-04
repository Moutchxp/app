> Passation générée le 18/11/2026 à 11h13 — § 6 mis à jour le 30/11/2026 (rotation de l'espace OVH a9c2502e, non en production ; mise en production de 9c5c6b13 à 23h23 et correction du bail 549 à 23h25 ; mise en production 1f6d8cea de 22h24, rattrapages 7 et 8 ; 4611deed et 9c2bd547 ; bail 549 : correction de3fb726 et garde-fou 87f8ed3d ; mise en production de de33b9cf revenue en arrière à 21h58 sur l'alerte OVH déjà présente ; correctif 46375515 ; « 20 % à restituer » : enveloppe sans plafond, non-lus des seules conversations affichées, 5adeb5e0 ; « 20 % à restituer » : enveloppe rouge des mails reçus non lus, lu / non lu unique de Gmail, 5a820ac3 ; « 20 % à restituer » : « Dates / copropriétés manquantes » sur le modèle des autres catégories, saisie des 20 %, 6fa20ae4 ; « 20 % à restituer » : « Envoyer un mail » dans « Dates / copropriétés manquantes », 1378f88a, et mails qui ne demandent que ce qui manque, 7a71b444 ; ligne « À qualifier » créée à l'enregistrement des conditions d'entrée, 97694dde, et par le rattrapage, f2ea7055 ; mail « Nouveau mandat de gestion » à zéro : corrigé selon la décision (b) complétée, 824d2b74 ; honoraires du formulaire locataire repris sur la ligne du Suivi et dans le reporting du CA, f5def5cf, rattrapage 24e015a9, contrôle PASGRIMAUD et rattrapage à lancer par Arno, création automatique d'une ligne « À qualifier » à décider ; fenêtre « Ouvert par » : nombres de l'état choisi et des autres filtres, 1438937e ; réponse envoyée qui n'héritait pas du suivi de fond : correction 1e1a160a, rattrapage 3a714bce, contrôle et rattrapage à lancer par Arno ; e-mail en doublon dans l'annuaire d'un syndic : fenêtre à trois choix ; blocs de la fiche copropriété numérotés ; fiche copropriété : recherche de l'annuaire du syndic surlignée, aucun contact affecté en rouge, « Sera rattaché à la copropriété … » ; dates d'arrêté et de dernière AGO en rouge, habitants en lignes, bouton de note « + / − note » ; « Adresse principale » en rouge, « Annuaire des contacts de cette copropriété » en lignes, « Créer un nouveau contact dans l'annuaire syndic » avec le formulaire de la fenêtre syndic ; fiche syndic : « Modifier », coordonnées du cabinet en liste — migration 524 —, « Ce qui change », « Retirer ce contact » journalisé ; groupes toujours, repères empilés par date, tuiles centrées, « Locataires » sur la ligne du nom, une seule mention du collaborateur ; avant : deux groupes « Sans » puis « Avec rendez-vous fixé », locataires au-dessus de la mission, alertes dans la pastille du menu ; avant : alertes sous leur rendez-vous, paire collaborateur + locataires ; avant : titre, cases de rendez-vous, mentions sans doublon ; production = 5fd602ee, migrations jusqu'à 524, la 361 prendra la 525)

# PASSATION — Sans Vis-à-Vis® / CRITERIMMO

*(Colle ce bloc entier au début de ta nouvelle conversation Claude.)*

> Établie à partir de l'état RÉEL du dépôt le 18/11/2026 (`git log`, `git status`, lecture seule) et de la conversation de
> travail des 17-18/11/2026 (digicodes, syndic, adresses multiples d'une copropriété, mandat par bien, quatre corrections).
> Reprend la passation du 01/11/2026 pour tout ce qui n'a pas changé.

---

## 1. Rôles & workflow

**Arno** — fondateur **non-développeur** de **Sans Vis-à-Vis** (sansvisavis.com), agence et plateforme de
**certification immobilière** : transformer « sans vis-à-vis » en une **norme mesurable, certifiable et auditable**
(Paris + petite couronne). Il porte aussi **CRITERIMMO**, l'activité de **gestion locative** (boîte
`gestion@criterimmo.fr`), d'où les modules **Gestion** et **Location**, et le module **Transaction / Mon espace**
(ventes et CA de CRITERIMMO et MACJ). Depuis début novembre, l'essentiel du travail porte sur **Location** et
**Gestion** (copropriétés, digicodes, syndics, mandats, préavis, pré-visites), plus **Mon espace**.

**Toi (Claude, conversation web/desktop)** — architecte et relecteur : tu produis des **cartouches d'instructions en
français** que l'agent exécute.

**Workflow relais EN VIGUEUR :** tu donnes un prompt (une demande d'Arno, souvent découpée en « lots » ou en
« points ») → Arno le colle à l'**agent Claude Code dans VS Code** → l'agent fait le travail **en RECETTE
seulement**, vérifie (tests, Chrome, captures dans `.captures/<dossier-nommé-dans-le-prompt>/`), puis **committe
LUI-MÊME** et rend messages + hashs :
- `git add` **des seuls fichiers du lot** (jamais `git add -A` / `.`) ;
- message en français citant la demande / décision d'Arno, **SANS ligne `Co-Authored-By`** ni autre attribution ;
- **jamais de `git push`** : **Arno pousse à la main**, puis met la prod à jour lui-même ;
- **un commit par lot / par point** quand le prompt le dit (c'est la règle dans tous les prompts récents).

- Repo : **github.com/Moutchxp/app**, branche **`main`**. Répertoire : `/Users/macbookprom4arnaud/sansvisavis/app`.
- Stack : **Next.js 16.2.9** (Turbopack en dev), **React 19.2.4**, **TypeScript 5** strict, **Tailwind 4**,
  **PostgreSQL 17 + PostGIS** **local**, driver **`pg`** sur `DATABASE_URL`. Fichiers : **MinIO/S3** (jamais
  d'image ni de PDF en base). IMAP via **imapflow** ; Google Workspace (Gmail, Drive, Agenda) pour la Gestion.
- ⚠️ **Next.js 16 n'est pas celui que tu connais** : lire `AGENTS.md` et `node_modules/next/dist/docs/` avant
  d'écrire du code Next.

**Hébergement :**
- **PRODUCTION = serveur OVH `svav-prod`** (bascule Mac → OVH le 15/10/2026). Mise à jour en une commande depuis le
  Mac, après `git push` : `npm run prod:mettre-a-jour -- --essai` puis `-- --appliquer` (`deploy/maj/README.md`) ;
  sauvegarde avant chaque mise à jour ; migrations nouvelles passées par l'outil (registre `svav_migration`).
- **RECETTE = le Mac d'Arno** : `npm run recette` (next dev, port 3000) sur la base **`svav_recette`** ; bandeau
  rouge « RECETTE — envois réels autorisés vers a.jorel@sansvisavis.com » ; tout autre mail, l'agenda et le
  Drive sont interceptés. La base « principale » du Mac s'appelle `sansvisavis` (atelier, pas la prod).

**Langue** : français, tutoiement, direct. Termes métier en français.

---

## 2. Règles de collaboration (impératives)

- **Un chantier = une modif logique = un commit.** Un prompt à la fois ; après chaque lot, on vérifie, puis commit.
- **Recon LECTURE SEULE avant tout write** sur un fichier sensible (liste au §14 de `CLAUDE.md`) — et, pour un
  chantier qui touche un modèle de données, une **étape 1 en lecture seule** (état des lieux, rapport à blanc,
  découpage en lots, questions métier) avant d'écrire quoi que ce soit (pratique des chantiers récents).
- **TOUJOURS des blocs copiables**, clairement labellisés (format au §7). Un prompt par bloc.
- **Ne jamais conseiller de faire une pause ou d'arrêter.** Arno décide seul de son rythme.
- Sur un choix de **design ou de ressenti** : proposer **plusieurs options AVANT** d'implémenter.
- **Question de choix métier** : l'agent l'écrit et s'arrête (formule présente dans les prompts d'Arno).
- **Jamais retirer, masquer, conditionner ou déplacer un élément d'interface** sans l'accord d'Arno pour CET
  élément ; un composant partagé n'est pas un écran (`grep` qui d'autre le rend) ; avant chaque commit, lister ce
  qui a disparu. Formule d'Arno : « Rien d'autre n'est retiré, masqué ni conditionné. »
- **Hors staging, toujours** : `app/lib/svv/adaptateurIaPhoto.ts`, `app/api/analyse-photo/route.ts` (Gemini) et
  **`PASSATION.md`**.
- **Migrations** : seulement si **indispensables** ; **numéro libre suivant** ; **ajout seul, idempotentes**
  (`IF NOT EXISTS`), **enveloppées** (`psql -X -q -v ON_ERROR_STOP=1 -1 -f …`, jouées deux fois sans erreur),
  **appliquées à la RECETTE seulement** ; le code doit tourner SANS elles (sondes de schéma `colonneExisteMemo`,
  hors transaction). Garde à jour : `app/lib/ops/migrationsEnAttente.test.ts` (la 361 en attente se décale à
  chaque nouvelle migration : **elle prendra la 525** — la 524 est en production depuis le 28/11/2026 ; 519, 521 et 523 non utilisés).
- **CONTRÔLE DE FIN OBLIGATOIRE = `npm test` COMPLET vert** (= `vitest run`). **Mesuré le 18/11/2026 :
  1 790 fichiers, 27 096 tests verts + 21 ignorés.** (Le « 173 fichiers » d'`AGENTS.md` est très périmé, le principe
  reste : les suites filtrées par chemin sont des contrôles RAPIDES, **jamais** le contrôle de fin — précédent :
  `curation.test.ts` rouge du 14/07 au 03/08/2026, invisible aux filtres. Pas d'alias `test:tout`.) `tsc --noEmit`
  est dans le gate. Une suite qui dépasse ~2 min = test figé : le borner.
- **Composant client touché → preuve curl** : `curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/admin/login`
  = 200, et la page sans « Module not found » ni « Build Error » (un 500 n'en contient aucun : **lire le statut**).
  `curl` est refusé dans les sessions de l'agent : Arno la lance lui-même (`! curl …`) ; dernière preuve le
  18/11/2026 : 0 erreur, statut 200.
- **Vérification au Chrome du Mac** (Playwright, canal `chrome`, jeton de session signé) : **téléphone 390 px ET
  ordinateur, clair ET sombre**, sur la recette ; en **lecture seule** par défaut (toute écriture bloquée par
  interception), une écriture réelle seulement sur des **données d'essai nommées d'après ce qu'on teste**
  (« _TEST MANDAT », « _TEST DEUX ADRESSES », « _TEST NON SAUVEGARDE PROPRIETAIRE »…). Captures « avant / après » dans
  le seul dossier nommé par le prompt. Les scripts de vérification vivent dans ce dossier (`.tmp-*`), pas dans le
  scratchpad (playwright ne s'y résout pas), et sont **effacés en fin de lot** avec le jeton.
- **JAMAIS `npm run test:integration` en entier** (des itests écrivent dans la vraie base) : seulement les fichiers
  nommés, dont `pipeline.itest.ts`.
- **Tests — ne jamais figer la FORME d'un SQL émis** : asserter le comportement + paramètres liés, et au besoin des
  fragments sur `sql.replace(/\s+/g, ' ')` + `toContain` (modèle : `curation.test.ts`, « entité supprimée »).
- **Flakes connus** : jamais une hypothèse présentée comme une cause ; registre **`docs/FLAKES_CONNUS.md`** (niveau de
  preuve par entrée). `certificatPdf.test.ts` : cause **NON ÉTABLIE** ; l'ancien diagnostic « comparaison d'octets non
  déterministe / timestamp » est **RÉFUTÉ** (générateur prouvé déterministe octet à octet) — ne pas le réimprimer.
- **Diagnostic → mesure → correctif**, dans cet ordre ; le rapport dit lequel des trois est établi.
- **Dossier `location/`** : un test de garde refuse toute couleur hexadécimale et tout `var(--x, repli)` (jetons
  `--color-svv-*` seulement). Un garde CSS exige que les éléments de 1 px absolus soient épinglés (`top:0;left:0`).

### Garde-fous permanents (absolus — répétés dans chaque prompt d'Arno)

- **Git** : **aucun** `git stash` (**y compris `git stash list`**), `git checkout -- …`, `git restore`, `git reset`,
  `git clean`. État du dépôt : `git status --short`, `git log`, `git diff` uniquement. Pour comparer : écrire la
  référence ailleurs, jamais par-dessus un fichier suivi. Un fichier se retire par `git rm`.
- **Aucune action sur la production.** **Envois réels uniquement vers `a.jorel@sansvisavis.com`** ; **aucun mail à
  un client** ; ne toucher à **aucun brouillon réel** ; **« Documents clients scannés » jamais touché** ; **aucun
  secret affiché**. Une adresse de l'agence est refusée comme coordonnée d'un propriétaire : les fiches d'essai
  prennent une adresse fictive en `@exemple.invalid`.
- **Drive** : l'app ne s'autorise que déplacer / copier / renommer / corbeille ; jamais de suppression définitive,
  jamais un DOSSIER à la corbeille ; un essai n'utilise QUE des pièces de mails « _TEST… ».
- **Rien sur le Bureau** (ni Documents, ni Téléchargements) : tout dans **`.captures/<dossier>/`** (ignoré par git) ;
  sauvegardes de base dans `.captures/sauvegardes/` (jamais effacées sans Arno). **`rm` seulement dans `.captures/`
  ou le scratchpad** (pour régénérer des types Next : `npx next typegen`, jamais `rm -rf .next/types`).
- **Fichiers de travail effacés en fin de lot** : copies de serveur, dumps, profils Chrome, scripts `.tmp-*`, jetons.
- **Historique inaltérable** (Gestion) : un mail entré dans l'historique d'un bien n'en sort que par « Sortir du
  suivi » ; verrou EN BASE (339-340). On marque, on n'efface pas.

---

## 3. Objectif à atteindre

**Objectif global.** Une application mobile qui **certifie automatiquement** si un logement est « Sans Vis-à-Vis® »
(verdict géométrique binaire), produit un **certificat PDF** et une **estimation de plus-value liée à la vue** ; plus
une **interface d'administration interne**, mobile-first, qui permette à Arno — qui ne code pas — de **piloter toutes
les variables des moteurs sans toucher au code ni à la base**. S'y ajoutent les outils métier internes de l'agence :
**Permis**, **Gestion** (courrier et suivi des biens CRITERIMMO, copropriétés, digicodes, syndics), **Location**
(dossiers, biens, propriétaires, préavis, pré-visites, Outils de suivi), **Transaction / Mon espace** (ventes, CA,
coûts des deux sociétés CRITERIMMO et MACJ).

**Chantier le plus récent (17-18/11/2026), tous les lots livrés et validés par Arno, puis 4 corrections :**
1. **Adresses multiples d'une copropriété** (lots 1-5) : les bâtiments rattachés à LEUR adresse, la proposition de
   rattachement par parcelle.
2. **Mandat par bien** (lots 1-4 + retrait de l'ancienne page) : le n° de mandat (gestion ET transaction locative)
   porté par chaque bien, le propriétaire sans statut « en gestion », la nouvelle page « Créer un nouveau
   propriétaire ».
3. **Quatre corrections du 18/11** (un commit chacune) : « Digicode » comme texte d'exemple partout ; le message
   « Bâtiment et digicodes enregistrés. » seulement s'il y a eu écriture ; « Non (Sauvegarde du propriétaire) » ;
   l'alignement de la rangée « Bâtiment / cage d'escalier — Étage — N° de porte ».
Aucun lot n'est en cours d'écriture : **Arno valide en recette et choisit la suite.**

---

## 4. Invariants verrouillés (garde-fous permanents)

Prouvés `fichier:ligne` dans **`docs/INVARIANTS_SVAV.md`** — **le code fait foi**.

- **Golden de non-régression = `40.77232776704026`** (note Couche 1 /80), scellé `app/lib/db/pipeline.itest.ts:88` et
  `app/lib/svv/golden.test.ts` (sans base), hand-verified, BITIDENT=true. Rejoue **Asnières** (lat
  `48.90693182287072`, lon `2.269431435588249`, azimut 90, étage 2). Rescellé le 22/10/2026 (29.12915579059343 →
  40.77232776704026, pivot face à la façade, décision d'Arno ; verdict inchangé) ; avant : 14/10/2026 (« un frôlement
  n'est pas un contact »). Toute modif touchant le score change le golden → recalcul + **validation manuelle** +
  **rescellage en commit SÉPARÉ**. Asnières est un oracle faible pour le patrimoine.
- **Verdict binaire 100 % GÉOMÉTRIQUE** : 1ᵉʳ obstacle réel **≥ 40 m** sur l'axe → `SANS_VIS_A_VIS`, sinon
  `VIS_A_VIS` (`THRESHOLD_M`, `config.ts:82` ; `verdict.ts:103`). **Jamais couplé au score ni à la photo**
  (`scoreTotal.ts:44`). L'IA photo n'intervient QUE dans le score de qualité de vue (/100, 50/50).
- **Œil vs toit** : A_œil = MNT LiDAR au point exact + hauteur de vision ; A_toit = **MNS LiDAR lu DIRECTEMENT**,
  jamais sol + hauteur. BD TOPO = emprise + `cleabs` (hauteur BD TOPO = fallback NON certifiant). Hors bâtiment / hors
  LiDAR → INDÉTERMINÉ. Végétation jamais obstacle.
- **Hauteur de vision = FORMULE À PARAMÈTRE VARIABLE** : `étage × (hauteur_sous_plafond + 0,30 dalle) + 1,65 yeux`
  (`config.ts:56-61`). Sous-plafond **choisi par l'internaute**, défaut **2,50 m**, fourchette **[2,40 ; 4,50] m** par
  pas de 0,10. ⚠️ « 2,80 » = coefficient du seul cas par défaut (2,50 + 0,30), **pas une constante** ; l'ancienne
  formule « × 2,90 » est **PÉRIMÉE** ; ⚠️ « 2,90 » = `FLOOR_HEIGHT_OBSTACLE_M`, constante DISTINCTE (immeuble voisin
  sans hauteur BD TOPO).
- **AUCUN ARRONDI nulle part** ; distances autoritatives en **Lambert-93 (EPSG:2154)**. **`ST_Force2D` jamais retiré.**
- **Tolérances** : rattachement patrimoine **15 m** ; point d'origine hors emprise **0,30 m**.
- **Certificat `SAVV-AAAA-NNNNNN`** (cible, compteur atomique ; la Gestion utilise `GES-AAAA-NNNNNN`).
- **Requêtes spatiales** : un KNN `<->` ne lit jamais son point d'un CTE multi-référencé (inliner) ; tout nouvel
  index vérifié par `EXPLAIN (ANALYZE, BUFFERS)` sur la requête réelle.
- **`prefers-reduced-motion`** respecté ; **mobile-first** (iPhone portrait, cibles ≥ 44 px, rien au survol seul, aucun
  débordement horizontal) ; **couleurs = jetons `--color-svv-*`**, une information jamais portée par la seule couleur.
- **EXIGENCE ARCHITECTURE — PILOTAGE SANS CODE.** Toute variable de tout moteur de score est externalisée et éditable
  au runtime : `config_scoring` (**39 colonnes**, singleton `id=1`, lu par `profilConfig.ts:57`, repli sûr
  `PROFIL_DEGAGEMENT_DEFAUT`). Dans CHAQUE chantier : aucune constante de score en dur (exception actée :
  `SCORE_LABEL` 75/60) ; toute nouvelle variable naît **en table de config** (type, défaut, plage / liste fermée) ;
  statut **VIVE / VESTIGIALE / GARDE** documenté ; schéma et nommage pensés pour une interface lisible par un
  non-développeur. Même esprit côté Location : paramètres versionnés en base, jamais en dur.
- **Gestion / Location — règles d'Arno à ne pas réinterpréter :**
  * **Un bâtiment de copropriété est identifié par (adresse, nom)** ; unicité (copropriété, adresse, nom)
    (migrations 489-490) ; le menu d'un bien ne propose QUE les bâtiments de son adresse ; la règle lettres / chiffres
    vaut pour toute la copropriété ; un bâtiment sans adresse = « adresse à préciser », jamais deviné.
  * **Le n° de mandat (gestion ET transaction locative) et sa date sont portés par CHAQUE BIEN** (migration 492) ; un
    même n° ne couvre que des biens d'**EXACTEMENT le même ensemble de propriétaires** (M. Martin seul ≠ M. et
    Mme Martin) ; même propriétaire → fenêtre « Le mandat n° X est déjà utilisé pour <adresse> de ce propriétaire.
    L'utiliser aussi pour ce bien ? » (Confirmer / Corriger) ; autre propriétaire → refus absolu, même pour un bien
    sorti de gestion ; gestion et transaction contrôlées séparément ; une annexe rattachée lit le n° de son logement ;
    propriétaires changés après coup → signalement orange, jamais bloquant. Tant qu'un bien n'a pas de n°, les
    lecteurs replient sur l'ancien n° de la fiche propriétaire.
  * **Un propriétaire n'a plus de statut « en gestion »** : seul le bien porte « Bien en gestion ? ».
  * **« Créer un nouveau propriétaire » + bien = tout ou rien** : les fiches et le bien sont écrits dans la MÊME
    transaction (`creerProprietairesEtBien`).
  * **Historique inaltérable** (voir §2).
- **Suivi CA (Transaction)** : la fin d'année de tout graphique = le total des tuiles / du Bilan, au centime ; contrôle
  permanent `grapheGlobal.itest.ts` (à lancer seul, par son nom).

**Hors périmètre permanent** sans demande explicite : moteur de score, verdict, golden, comportement du module Permis,
`app/lib/email/imap.ts`, fichiers Gemini, `PASSATION.md`.

---

## 5. Résumé de l'historique

### 5.1 Corpus figé à lire AVANT tout chantier données / verdict / certificat / permis
**`docs/FRAICHEUR_CONTROLE_MIXTE_ET_PERMIS.md`** (session des 25-26/07/2026). Ne pas redécouvrir :
- **§1-2 Fraîcheur et contrôle mixte LiDAR/BD TOPO, deux régimes.** Régime 1 (polygones *modifiés*) : altitude de
  toit remplie à 86 % (≥ 2023) → 95,2 % (≥ 2025), la règle marche. Régime 2 (bâtiments *réellement neufs*,
  `date_creation ≥ 2024`) : altitude de toit **7,8 %**, `nombre_d_etages` **0,1 %** — cas le plus dangereux (immeuble
  postérieur au vol LiDAR). Remplissage **non monotone** → brancher sur la **présence du champ**, jamais un seuil de
  date. Décision : en Régime 2, ne pas substituer une valeur plus faible au LiDAR → **certificat « à revérifier »**.
- **§3 Sources externes de hauteur** : PLU = borne réglementaire ; BDNB = pivot, pas mesure ; DPE neufs, RNB, OSM.
- **§4 Permis = recours d'ARBITRAGE.** Sitadel ne donne pas la hauteur. Dossier communicable par e-mail et sans frais
  (CRPA L311-9 3°) si **délivré** ; délai 1 mois, silence = refus → CADA. **Interdit** : demande systématique ; 1-2
  demandes/commune/an ; à visage découvert. **Automatiser le workflow, jamais la donnée** (extraction validée par un
  humain).
- **§5 Sitadel** : ≈ 28,6 constructions neuves/an sur 5 communes → ~10 alertes/an pour 1 000 certificats.
- **§6 Conformité** : fond de carte du certificat conforme ; **trou** : attribution OSM/Esri désactivée à l'écran
  (`MapContent.tsx`, `FaisceauMap.tsx`, `FaisceauMini.tsx`) ; pas de `LICENSE`/`NOTICE`.
- **§7 Prochain gros chantier énoncé** : mise à jour continue des maps par les nouveaux permis (prérequis : index
  `batiment.cleabs`, 2ᵉ édition BD TOPO historisée, `cleabs` de l'obstacle dans le snapshot).

### 5.2 Chantiers antérieurs (terminés)
Moteur de scoring externalisé (`config_scoring`) · barème des familles patrimoine · couches LiDAR HD (MNT/MNS), BD
TOPO, cadastre · module **Internaute** · **Banc de test** · **Curation** · **Analytics** · module **Permis** (veille,
demandes CADA, relances, GED, liseuse, extraction assistée, rattachement, registre d'altitudes, parcelles) · audit de
dette `docs/AUDIT_2026-09-21_diagnostic_code_et_dette.md` · mise à jour de la prod en une commande · golden rescellé
deux fois.

### 5.3 Module GESTION (CRITERIMMO) — socle livré (sept.-oct.)
Boîte mail façon Gmail (relève IMAP continue, ~56 000 mails, lu/non lu = Gmail seul, éditeur), **rattachement mail →
bien** (la cible est toujours un BIEN), **historique inaltérable**, **événements** `GES-…` (frise, état calculé),
**annuaire** (propriétaires, lots, locataires, syndics, copropriétés), mises à jour WIPPIMMO, **statut du bien** (403 :
en gestion / ancienne gestion / location seule), **Drive** (sélecteur unique, arbre, rangement, « Base de données
location seule » 404), **tâches**, journal append-only en base.

### 5.4 Module LOCATION — socle livré (oct.)
Nouveau locataire / dossier de location (honoraires au barème 392, GLI), **Outils de suivi** (Suivi du mois, Suivi
annuel, variable des négociateurs, Résultat net, annuaire des apporteurs, paramètres versionnés), historique importé
des fichiers « CA JBP » 2020-2026.

### 5.5 Module TRANSACTION — livré du 26/10 au 01/11 (≈ 190 commits, lots C → DZ, LS, LO, LG, GE, UI, CG1-12)
Ventes / compromis de CRITERIMMO et MACJ, répartitions, inter-cabinet, écrans « Le mois » / « L'année », Gestion,
Suivi CA › Location, FUSION Location & Gestion, **CA global** (tuiles, Bilan, graphique filtrable, contrôle permanent
`grapheGlobal.itest.ts`, zéros masqués, zone +15 %).

### 5.6 Du 02/11 au 18/11/2026 — ≈ 276 commits (feat/fix location ≈ 95, gestion ≈ 83, mon-espace ≈ 48, transaction ≈ 21)
Migrations **448 → 492** (toutes en recette ; l'état de la prod se lit par `prod:mettre-a-jour -- --essai`) :
- **Mon espace** (448-459, 462, 471-472) : droit d'accès, n° de mandat de vente obligatoire et unique (449),
  apporteurs, **coûts saisis et validation** (451-452), fonctions datées, permissions des tuiles (454), particulier /
  professionnel, compromis commun, négociateur ↔ compte, taux de commission obligatoire, CA Gestion saisi,
  rémunérations des associés ; onglets et graphiques repris du Suivi CA.
- **Location** : mails de préavis et de sortie (457, 460, destinataires configurables), copropriété du lot (461),
  **pré-visite** (464, 474 : compte rendu en page, vocaux, dictée, envois automatiques par minuterie), textes de mail
  modifiables (466), validation de sortie et EDL (467-468), **préavis de TEST** réservé aux administrateurs (473), AG de
  copropriété et ses PV (475, 481, 483), nature d'adresse (480, 485, 486 : « Adresses uniformisées »).
- **Gestion** : nouveautés d'événement (456), traduction Monga (463), tâches (invitations de contacts 465, RDV 469-470),
  **fiche Copropriété** séparée du syndic (476 : registre des bâtiments ; 477), **digicodes unifiés** (478-479, 482,
  484, 487-488 : un composant unique fiche Copropriété / « Nouveau bien » / « Modifier le bien » / fiche du bien Gestion,
  « Modifier » daté avec mails aux locataires et à la Gestion — A « Prévenir la Gestion seulement » = ALERTE, B
  « Prévenir la Gestion et les locataires » = INFORMATION ou ALERTE avec la raison —, « Corriger une erreur »,
  « Enregistré le … par … », « − » qui retire un bâtiment sans code), **syndic** (un seul bouton « Choisir / créer le
  syndic », recherche d'abord partout, « Retirer le syndic » avec confirmation).
- **Adresses multiples d'une copropriété (17/11, lots 1-5)** : `1553eae4` preuves (détacher / remplacer un syndic garde
  toutes les adresses) · `0e988896` migration **489** (`adresse_cle` sur chaque bâtiment) + rapport à blanc ·
  `ab4230a4` migration **490** (unicité (copropriété, adresse, nom)), écritures par adresse, reprise réelle en recette
  (rien effacé ; script `batiments-par-adresse-reprise.ts`) · `4c1fd005` écrans (bâtiments sous leur adresse, menu
  limité, « Bâtiments de l'adresse … », « Retirer le bâtiment A du … ? », bloc « ADRESSE À PRÉCISER ») · `fa99fa48`
  migration **491** (refus mémorisés) : « Rattacher à la copropriété <nom> — <adresses> ? » à la saisie de l'adresse
  d'un bien, « Non, c'est une autre copropriété » mémorisé, le rattachement crée le bloc digicode vide. Rapport à blanc
  sur une copie de la prod (à lancer par Arno) :
  `DATABASE_URL='<copie>' NODE_OPTIONS=--conditions=react-server npx tsx app/scripts/batiments-par-adresse.ts --rapport=.captures/copropriete/`
- **Mandat par bien (18/11, lots 1-4)** : `4c3fae5b` migration **492** (n°, forme normalisée, date ×2 sur
  `gestion_annuaire_lot`) + règle pure `mandatParBien.ts` / `mandatParBienRepo.ts` (verrou par n°) · `c4f23d55`
  écritures (« Nouveau bien », geste de statut, « Modifier le bien ») + fenêtre Confirmer / Corriger + n° modifiable
  sur le bien + signalement · `4436dd2f` lecteurs (résumé du bien, fiche propriétaire en LECTURE SEULE « N° de mandat de
  ses biens », liste, mails ADHOC & MONGA et portefeuille, suivi des annexes) + **script de reprise À BLANC**
  `app/scripts/mandats-par-bien-reprise.ts` (`--reel` jamais lancé ; servira sur une copie de la prod) · `c22b71f7`
  page « Créer un nouveau propriétaire » (question « Propriétaire(s) en gestion ? » retirée, « Souhaitez-vous créer un
  bien immédiatement ? », formulaire « Nouveau bien » complet dessous, `creer-proprietaires-et-bien` tout ou rien) ·
  `e751d50f` retrait de l'ancienne page `/admin/location/nouveau` (404). Rapport à blanc : la base du Mac et la recette
  n'avaient AUCUN n° de mandat (rien à reprendre ici). Commande sur une copie de la prod (lecture seule) :
  `PGOPTIONS='-c default_transaction_read_only=on' psql "<copie>" -X -f .captures/mandats/rapport-a-blanc-mandats.sql`
- **Quatre corrections (18/11)** : `51a89809` « Digicode » (au lieu de « facultatif » / « code » / « nouveau code »)
  dans les quatre champs du composant unique, intitulé « Nouveau digicode » dans « Modifier » · `b23e33dc`
  « Bâtiment et digicodes enregistrés. » seulement si un bâtiment ou un digicode a RÉELLEMENT été écrit (compteur dans
  `ecrireDigicodesDuBien`), sinon aucun message · `779a0f63` « Non (Sauvegarde du propriétaire) » : la légende dans le
  bouton, le clic enregistre (mêmes contrôles ; manque → rouge, pas de modale ; refus du serveur → modale rouge comme
  avant), modale « Propriétaire enregistré » + « Le nouveau propriétaire Prénom NOM est bien enregistré. » + « Ouvrir la
  fiche du propriétaire » (les gestes d'avant gardés en second), aucun doublon (double clic, second « Non », « Oui »
  après « Non ») · `1f3a7e7b` rangée « Bâtiment / cage d'escalier — Étage — N° de porte » alignée en haut, ses légendes
  dans une ligne pleine largeur sous la rangée (au téléphone, juste sous le champ Bâtiment) ; les autres rangées
  vérifiées, aucune à corriger.

### 5.7 Pièges payés (à ne pas repayer)
1. **`withTransaction` COMMITE au retour normal** : LIRE (`FOR UPDATE`) → refuser → écrire ; un refus après une écriture
   doit être LEVÉ.
2. **Un repli DANS une transaction ne s'exécute jamais** : sondes de schéma hors transaction.
3. **`pg` rend les `bigint` en chaîne** : `::int` ou `Number()`.
4. **Un backtick dans un commentaire SQL ou CSS en gabarit** casse le littéral (500).
5. **Classe Tailwind collée à `${}`** n'est plus générée : une espace avant.
6. **Tester le SQL sur une base jetable** ou en transaction annulée ; les tests unitaires simulent `query`.
7. **Migration avant le code** quand le serveur de dev tourne et qu'Arno est dans l'app.
8. **Supprimer / renommer une route Next** casse `tsc` par le cache `.next/types` → `npx next typegen` (sans rien supprimer).
9. **Un test d'écran qui re-rend le même composant garde son état** : démonter avant de changer les props.
10. **Playwright** : les pages Gestion ne sont jamais « networkidle » (attendre `load` + l'élément) ; un bouton dans la
    barre collante du bas se déclenche par `dispatchEvent('click')` au téléphone ; filtrer la sortie d'un script peut
    cacher qu'une écriture a bien eu lieu (relire la base).
11. **Une fenêtre (ModaleIssue) qui se ferme rend le focus** à ce qui l'avait ouverte : reposer le focus après un délai.
12. **`.loc-ample .loc-grille{align-items:end}`** : une légende sous un champ décale ses voisins ; une rangée concernée
    s'aligne en haut et reçoit ses légendes dans une ligne pleine largeur.

---

## 6. État courant & prochaine action

**Dépôt (mesuré le 25/11/2026, après `b50ea980`) :**
- ✅ **ÉTAT AU 26/11/2026, ~09h20 (fait foi sur le paragraphe historique qui suit)** : `origin/main` = **`1d4d8e87`** (tout est poussé, y compris les
  « 93 commits non poussés » listés ci-dessous) ; **PRODUCTION = `1d4d8e87`**, migrations jusqu'à **518** ; HEAD = le commit de cette passation
  (non poussé). Détail : « MISE EN PRODUCTION DU 26/11/2026 — RÉUSSIE » plus bas.
- Branche **`main`**, **HEAD = le commit de cette passation** (précédent : `c7ed7867`). `origin/main` = **`38f9fc60`** (poussé par Arno le 25/11/2026 :
  tous les commits jusqu'à la passation `38f9fc60` comprise ; avant, `b1d4d866` le 24/11 à 00:10). **93 commits d'avance, NON POUSSÉS** :
  les quatre demandes d'Arno du 25/11 (`91f06df3`, `6939633b`, `f8069b29`, `13cf958f`), la passation `e806eac9`, les quatre suivantes du 25/11
  (`53d7852b`, `6a9e14ca`, `85d244b2`, `4b7b8bba`), la passation `399463dd`, la pastille unique `bf206a3f`, la passation `74a6601a`, les titres « AGO » `4a92d1be`, la passation `15a99d35`, l'alerte du lundi seulement avec une urgence `0d1a809a`, la passation `45a8e982`, la correction du test instable `59000b2a`, la passation `c88b0caf`,
  puis « Alerte restitution en retard » : `a3376e28` (catégorie), `a0877bca` (mail tous les 2 jours), `f54002df` (couleur des boutons), la passation `2fc22378`,
  le titre « AGO passée — restitution à faire » `8f9e7243`, la passation `d47f3592`, le filtre par capsule AGO `5969e3dd`, la passation `98efb28c`,
  la confirmation avant restitution `fb8b6885`, la passation `971e2a2c`,
  puis `d5507919` (pastilles vertes), `0cc3ef99` (pastille verte des boutons), `88764960` (en-tête de la Gestion retiré sur « 20 % à restituer »),
  la passation `af2d7f76`, puis « Envoyer un mail » : `a1ca94a7` (rubrique « Arrêté des comptes » retirée), `8dfb127d` (bouton + module existant
  + un mail par locataire), `08268902` (quatre modèles), `f1e5f678` (historique), `cfdf2faf` (correctif : liste verte, commentaire), la passation `36e581bd`,
  les modèles revus `a20a86f6`, la passation `40facb47`, les modèles revus (adresse une fois) `4d255049`, la passation `abc1c736`,
  l'introduction syndic réécrite `98cef2c6`, la passation `c186d986`, le classement « À préparer » corrigé `4be4b89e`, « x mails envoyés depuis cette
  page » `905e0e0a` (MIGRATION 515), la passation `46e6c6e8`, les boutons du pied de la fiche Copropriété `a649427f`, « J-N » en rouge `daad8340`,
  « Classer ce mail » verrouillé sur le bien de la sortie `5c3a9d50`, la passation `3c038828`, la restitution au journal du bien `e3de40e7`, les
  locataires proposés limités aux sortis `5ab06e63`, la conversation de la ligne `c0312cc7`, « Répondre » et module fermé `5a8c43c1`, « N mails
  échangés » sous la capsule AGO `9f31e125`, la passation `fbcbd36f`, la nouvelle règle Urgence / Alerte `2c97de46`, les échanges dans
  « Restitutions faites » `46526614`, « Aucun échange pour l'instant » `c44bc880`, les passations `e6c0c7b7` et `1bde3793`, les échanges dans
  « Dates / copropriétés manquantes » `e7817637`, la passation `108e8f84`, l'ordre du plus récent au plus ancien `3251b835`, l'œil des pièces
  jointes `129d9e81`, les mails fermés par défaut `c1cf0891`, les passations `67f9e8b2` et `4e04681d`, le montant des 20 % `887aec04` (MIGRATION 516), la ligne
  de détail encadrée `898e8043`, l'onglet « Restitution des 20 % » `7fdc82f4` (MIGRATION 517), les modèles de mail de restitution `0fcd88d3`, la fenêtre
  « Faire restitution » retravaillée `b50ea980` (MIGRATION 518), la passation `4dde948b`, puis la demande de 22h51 : champ du montant pleine largeur `22ffbff6`, mails de
  restitution dans les échanges `c4fb2def`, « Restitutions faites » sans doublon `335c8e47`, « Restitutions faites » en blocs de trois lignes `adcdc858`, la passation `4086744f`, puis les demandes de 23h12-23h15 : PANNE du montant des 20 % `a3c73098`,
  arrêté des comptes en toutes lettres `3ba3ad33`, date de sortie à valider `2a702d3b`, la passation `1073673f`, puis « Note interne » et « Date de validation de la restitution » `ba382337` (23h42), la passation
  `37999738`, puis 23h52 : panne de la recherche `aee3c35b`, garde « virement » + notes d'essai retirées `d5de05b4`, la passation `b0db0756`, « Enregistrée par » en Prénom NOM
  `d1d501cd` (26/11), la passation `da4ef7d6`, les restitutions dans l'historique de la fiche du locataire `c7ed7867`, et cette passation (détail plus bas). Déjà poussés le 25/11 : `4f3c1e3f` (fenêtre « Valider la sortie », bloc 20 % : le bien sans copropriété aligné sur le cas rattaché, doublons retirés
  avec l'accord d'Arno), `47925902` (passation), `761222a0` (récapitulatif : « Date d'arrêté des comptes » ajoutée, « Texte ajouté au mail
  du (des) propriétaire(s) » retirée — détail plus bas), `c4791cc8` (passation), `4bde8fc2` (champ de recherche d'adresse : un vrai champ,
  pleine largeur — détail plus bas), `c89c786e` (passation), `6f79c98a` (« Valider la sortie » : partenaires sélectionnables un par un, un
  mail chacun), `cf7ecb2f` (mail aux partenaires : retenue de 20 % et date de restitution — détail plus bas), `56d6b7a7` (passation), `4d09d602` (ce
  paragraphe remplacé par le bloc « Retenue de 20 % … : OUI / NON » — détail plus bas), `e79abe93` (passation), `75f3488f` (fiche Copropriété :
  « Adresses » avant « Identité »), `59759271` (passation), puis le lot « 20 % à restituer » : `18f248d5` (cinq catégories), `5b046e8e`
  (« Restitution faite », migration 513), `81f08a64` (alerte du lundi, migration 514), `b9c726d8` (pastille « Urgence »), `cd52f0c2` (passation), puis les décisions de 23h20 : `3cfdef15`
  (date provisoire classée), `418e54e6` (513/514 au registre de la recette), `ed1b0b45` (fiche vide : données d'essai), `d5cb90f4` (lignes
  sur deux lignes), `03a81b9d` (passation), puis 23h40 : `b68d51de` (trois lignes, étiquette d'AG, compte à rebours), `07dd2bf4`
  (« Dates manquantes » en blocs de trois lignes), `09a51b86` (390 px), `16aa0153` (passation), puis 23h53 : `8c3776c0` (« Faire restitution »),
  `75067861` (sans doublon), `03a514f5` (coordonnées), `5ac1e617` (recherche), `d9ac7940` (passation), `8031f942` (coordonnées : un seul locataire sans
  son nom), `1775615f` et `38f9fc60` (passation), puis les quatre demandes d'Arno du 25/11 : `91f06df3` (tout replié à l'ouverture), `6939633b`
  (« Alerte du lundi » en 2e position), `f8069b29` (une trame par catégorie), `13cf958f` (capsules AGO, compteur en locataires) — détail plus bas — et cette passation. Rien n'est poussé par l'agent : c'est Arno qui pousse. Rien n'est parti en
  production avec ce push (production mise à jour le 26/11/2026 : `1d4d8e87`, voir plus bas).
- **Working tree** propre hormis les non suivis, laissés tels quels : `RAPPORT_NUIT_GESTION.md`, `rapatriement-gestion.log`,
  `public/images/sceau-certifie copie.svg`, `scripts/diagTel.ts`, `test-results/`. Ne pas les committer ni les supprimer sans Arno.
- **Contrôles** (26/11, `c7ed7867`) : `npm test` VERT (1 877 fichiers, 28 165 tests, 21 ignorés ; `.captures/historique-locataire/npm-test-complet-26-11.txt`) ; `tsc` = 0 ;
  Chrome (banc du vrai bloc d'historique, données réelles de LACROIX). ✅ **Preuve curl FAITE par Arno le 26/11/2026 sur HEAD `0eeb5583` (code `c7ed7867`)** : `/admin/login` statut **200**, **0** « Build Error » / « Module not found » — vaut pour tous les commits non poussés. Avant (`d1d501cd`) : `npm test` VERT (1 876 fichiers, 28 160 tests, 21 ignorés ; `.captures/enregistree-par/npm-test-complet-26-11.txt`) ; `tsc` = 0 ;
  Chrome (ordinateur et 390 px, clair et sombre). ⚠️ **Preuve curl À FAIRE par Arno sur `d1d501cd`**. Lot de 23h52 (`d5de05b4`) : `npm test` VERT (1 876 fichiers, 28 157 tests, 21 ignorés ; `.captures/recherche-vingt/npm-test-complet-26-11.txt`) ;
  `tsc` = 0 ; Chrome (rechargement complet, ordinateur et 390 px, clair et sombre). ⚠️ **Preuve curl À FAIRE par Arno sur `d5de05b4`**. Lot de 23h42 (`ba382337`) : `npm test` VERT (1 875 fichiers, 28 148 tests, 21 ignorés ; `.captures/restitution-note/npm-test-complet-25-11.txt`) ;
  `tsc` = 0 ; Chrome (fenêtre « Faire restitution » de DUMONT Claire, puis « Annuler » ; ordinateur et 390 px, clair et sombre ; écritures bloquées). ⚠️ **Preuve curl
  À FAIRE par Arno sur `ba382337`**. Lot de 23h12-23h15 (`2a702d3b`) : `npm test` VERT du premier coup (1 875 fichiers, 28 145 tests, 21 ignorés, 95 s ;
  `.captures/sortie-montant/npm-test-complet-25-11.txt`) ; `tsc --noEmit` = 0 ; Chrome recette (préavis de test « Locataire fictif TESTTEST »), ordinateur et 390 px,
  clair et sombre, écritures BLOQUÉES (aucune requête bloquée ; seul l'aperçu, en lecture) ; base relue : 40 sorties, dernier envoi 83, aucun montant 516 écrit.
  ⚠️ **Preuve curl À FAIRE par Arno sur `2a702d3b`**. Lot de 22h51 (`adcdc858`) : `npm test` VERT du premier coup (1 875 fichiers, 28 106 tests, 21 ignorés, 95 s ;
  `.captures/vingt-pourcent/npm-test-complet-25-11-Y.txt`) ; `tsc --noEmit` = 0. Chrome recette, ordinateur et 390 px, clair et sombre, écritures BLOQUÉES par la vérification
  (aucune requête bloquée : rien n'a tenté d'écrire) ; base relue ensuite : restitutions, mails du module et envois inchangés. ⚠️ **Preuve curl À FAIRE par Arno sur
  `adcdc858`** (couvre tous les commits non poussés). Lot d'avant (`b50ea980`) : `npm test` VERT du premier coup (1 875 fichiers, 28 088 tests, 21 ignorés, 95 s ;
  `.captures/vingt-pourcent/npm-test-complet-25-11-X.txt`) ; Chrome recette, aperçu seulement. Lot d'avant (`cfdf2faf`) : 28 009 tests
  (`npm-test-complet-25-11-L2.txt`) — la passe précédente (`npm-test-complet-25-11-L.txt`) avait rougi sur deux GARDES de
  la Location (`<select>` natif, mot « HistoriqueDuBien » dans un commentaire), corrigées par `cfdf2faf` ; le flake connu `PreavisAccueil.test.tsx`
  (3 061 ms) est revenu une fois en suite filtrée, fichier seul vert deux fois. Chrome recette, ordinateur et 390 px, clair et sombre, APERÇU SEULEMENT :
  aucun mail envoyé, aucun POST d'écriture (seul l'appel de LECTURE `POST /api/admin/gestion/classement` du module, bloqué par le garde de
  vérification). ⚠️ **Preuve curl À FAIRE par Arno sur `b50ea980`** (couvre tous les commits non poussés). Lot `fb8b6885` : confirmation ouverte puis « Revenir » SEULEMENT ; aucun POST ;
  table des restitutions de la recette inchangée (2 lignes du 24/11). Commit `59000b2a` : `npm test` complet VERT DEUX FOIS DE SUITE (27 937 tests ;
  `npm-test-complet-25-11-F-passe1.txt` et `-passe2.txt`). Lot d'avant (`0d1a809a`) : `npm test` VERT à la 2e passe
  (`npm-test-complet-25-11-E-relance.txt`). La 1re a échoué sur `dateSortieUnique.test.ts` (« aucune écriture hors
  de la seule porte ») : `ENOENT … app/lib/svv/__garde_eslint_tmp__.ts` — fichier temporaire que `app/lib/analytics/gardeImports.test.ts`
  crée puis efface pendant que la garde liste et lit tous les fichiers : COURSE ENTRE DEUX FICHIERS DE TEST (sortie
  `npm-test-complet-25-11-E.txt`), fichier seul vert, aucun code de ce lot en cause. ✅ CORRIGÉE par `59000b2a` (décision d'Arno du 25/11) et
  inscrite dans `docs/FLAKES_CONNUS.md`. Chrome recette, ordinateur et 390 px, clair et
  sombre. ⚠️ **Preuve curl À FAIRE par Arno sur `0d1a809a`** (couvre aussi `4a92d1be`, `bf206a3f`, `4b7b8bba`, `13cf958f` et les précédents non prouvés). Lot d'avant (`13cf958f`) : `npm test` VERT à la 2e passe — la 1re a
  rencontré le flake connu `PreavisAccueil.test.tsx` « photo … REVIENT dans le formulaire et repart » (`docs/FLAKES_CONNUS.md`, 2e occurrence,
  3 080 ms ; fichier seul 3 fois vert ; sorties `.captures/vingt-pourcent/npm-test-complet-25-11-*.txt`) ; pages vérifiées dans Chrome sur la
  recette. ⚠️ **Preuve curl À REFAIRE par Arno** sur `13cf958f` (composant client touché ; l'agent n'a pas pu lancer `curl`). Précédente : Preuve curl faite par l'utilisateur le 25/11/2026 sur HEAD `8031f942` (+ passation `1775615f`) : `/admin/login` statut
  **200** et **0** « Build Error » / « Module not found » — elle vaut pour tous les commits non poussés qui touchent des composants client, de
  `4f3c1e3f` à `8031f942` (`761222a0`, `4bde8fc2`, `6f79c98a`, `75f3488f`, `18f248d5`, `5b046e8e`, `81f08a64`, `b9c726d8`, `3cfdef15`,
  `d5cb90f4`, `b68d51de`, `07dd2bf4`, `09a51b86`, `8c3776c0`, `75067861`, `03a514f5`, `5ac1e617`, `8031f942`).
- ⚠️ **Serveur de recette REDÉMARRÉ le 23/11 vers 13h50** (même commande : `npm run recette` avec `RECETTE_URL_PUBLIQUE` et
  `RECETTE_ENVOI_REEL_VERS=a.jorel@…`, base `svav_recette` ; journal `.captures/recette-interception/serveur-2026-11-23.log`) : après une
  erreur passagère de l'agent (import en double), le rechargement à chaud avait gardé un graphe de modules périmé et TOUTE la route
  `/api/admin/location` répondait 500 (« module factory is not available »). Le tunnel `cloudflared` n'a pas été touché.

### ✅ MISE EN PRODUCTION DU 20/11/2026 — RÉUSSIE (lancée par Arno, scripts `.captures/maj/1-…6-*.sh`)
- **A. Sauvegarde complète avant tout** : `/home/ubuntu/sauvegardes/2026-11-20_2231` (témoin TERMINEE, base lisible
  3 928 objets, `minio.tar` 2,9 Go, `reglages.tgz` 169 Mo ; 544 Go libres) — journal `.captures/maj/1-sauvegarde-2026-11-20-2230.txt`.
- **B. Push** de `351f04de` (44 commits) ; **C. essai** réussi (`essai-2026-11-20.txt`) ; **D. `--appliquer`** :
  **MISE À JOUR RÉUSSIE — `351f04de` en service** (22:46, 277 s ; `appliquer-2026-11-20.txt`). Sauvegarde de l'outil sans
  LiDAR : `/home/ubuntu/sauvegardes-maj/20261120-224144_351f04de/`. **Migrations 504 → 510 appliquées et inscrites**
  (34-52 ms chacune) ; golden 11/11 ; services redémarrés ; vérifications et minuteries OK.
- ⚠️ Le script **E (`5-verifier.sh`) n'a laissé aucune trace** dans `.captures/maj/` : à lancer par Arno pour relire le registre
  de production (attendu : 509 lignes dont 4 écartées, 510 inscrite par `351f04de`).
- Conséquence : la mise en garde « ne pas lancer l'import WIPPIMMO avant la mise en production de `609b7aa2` et `f93bf189` »
  (plus bas) est levée — ces deux commits sont en production.
- **Migrations** : dernière = **`510_gestion_adresse_ban_transaction_syndic.sql`** — **appliquées en RECETTE jusqu'à 510**
  (510 appliquée le 20/11/2026 au soir : `psql svav_recette -v ON_ERROR_STOP=1 -1 -f …`, garde de base comprise ;
  la contrainte `gestion_personne_adresse_ban_sujet_check` admet désormais `transaction_vente`, `transaction_personne`,
  `syndic`). Vérifiée à l'écran : adresse officielle enregistrée pour un syndic (« _TEST ADRESSE 510 », syndic 53),
  l'adresse du bien d'un compromis (vente 342) et un vendeur (personne 3) ; `.captures/migration-510/`.
  ⏩ **Depuis le 23/11 : la 512** (`512_gestion_copropriete_arrete_comptes.sql`, arrêté des comptes) — appliquée en RECETTE seulement
  (deux passes) et inscrite au registre de la recette (commit `1819b9f5`) ; la prochaine mise en production devra l'appliquer.
  ⏩ **Depuis le 24/11 : la 513** (`513_location_restitution_vingt_pourcent.sql`, « Restitution faite », table de gestes en ajout seul) **et la
  514** (`514_location_alerte_vingt_pourcent.sql`, journal de l'alerte du lundi, un seul « envoye » par lundi) — appliquées en RECETTE
  seulement (deux passes chacune) et, depuis le 24/11 à 23h30 (décision d'Arno), INSCRITES au registre `svav_migration` de la recette au
  format de la 512 (« mise_a_jour », sha256 du fichier, commits `5b046e8e` / `81f08a64`, duree_ms 0 ; empreintes figées dans
  `migrationsEnAttente.test.ts`, commit `418e54e6`). **La prochaine mise en production appliquera 512 à 518** (🔴 515 : `gestion_location_mail_vingt`, « x mails envoyés depuis cette page »,
  commit `905e0e0a` ; 🔴 516 : `gestion_location_montant_vingt`, montant des 20 %, `887aec04` ; 🔴 517 : sorte « restitution_vingt » des destinataires
  mails, `7fdc82f4` ; 🔴 518 : montant_vingt / motif_difference de la restitution + modèles de mail de restitution, `b50ea980` — chacune testée sur une copie
  de structure supprimée ensuite, appliquée deux fois et inscrite au registre de la RECETTE le 25/11/2026).
  🔴 **La 361 en attente (`db/migrations-en-attente/`) prendra la 519 (516 à 518 prises le 25/11/2026 au soir), le jour où Arno la sortira** (→ **521**
  depuis la décision d'Arno du 26/11/2026 : 519 non utilisé) (décision
  d'Arno du 23/11/2026, « garde le premier libre suivant » redit le 24/11) — la 511 reste vide (refusée une fois 512-514 inscrites ;
  épreuve dans `migrationsEnAttente.test.ts`, mise à jour). Non touchée.
- **Registre des migrations (`svav_migration`) — état au 20/11/2026 au soir** (rapport : `.captures/registre-migrations/RAPPORT.txt`) :
  - **Comment la mise en production choisit** : `npm run prod:mettre-a-jour` → sur le serveur, `scripts/migrations-plan.ts` +
    `planifier()` (`app/lib/ops/migrationsNouvelles.ts`) : est NOUVELLE toute migration `db/migrations/NNN_nom.sql` dont le **nom
    n'est pas au registre de la base visée** ; refus si une nouvelle est numérotée **sous la dernière inscrite**. Un fichier déjà
    inscrit n'est jamais rejoué. `db/migrations-en-attente/` n'est pas lu.
  - **PRODUCTION** — ⏩ **depuis le 20/11 au soir : registre jusqu'à 510** (mise en production ci-dessus). Avant : (lecture seule, `.captures/registre-migrations/lecture-prod.sh`) registre jusqu'à **503** (19/11, commit
    `5f40f193`) ; 502 lignes dont 4 écartées (148, 212, 216, 262) ; aucune empreinte modifiée. **À appliquer : 504 → 510** (plan
    hors ligne : 7 « enveloppées », aucun refus).
    ✅ **Garde de 509 et 510 corrigée** (`d1718d5e`, décision d'Arno du 20/11/2026) : elle accepte `sansvisavis` (production) et
    `svav_recette`, refuse toute autre base (⚠️ la base de DÉVELOPPEMENT du Mac s'appelle aussi `sansvisavis` : elle est acceptée).
    Les deux migrations ne font que du schéma (aucune donnée de recette à séparer). **Éprouvé sur une copie locale de la production**
    (serveur jetable port 5433, base `sansvisavis`, registre à 503, données LiDAR non copiées ; copie SUPPRIMÉE ensuite) par
    `scripts/migrations-plan.ts` + la boucle d'application de `prod:mettre-a-jour` : **504 → 510 passent toutes** (36-53 ms chacune),
    plan vide ensuite, tables / colonnes / contraintes **identiques à la recette**, une autre base refusée par la garde.
    Rapport : `.captures/registre-migrations/epreuve-copie-prod.txt` (scripts `copie-prod/copier-prod.sh`, `copie-prod/epreuve-copie.sh`).
    **La mise en production devra appliquer : 504, 505, 506, 507, 508, 509, 510** (puis la 361 en 511 quand elle sera décidée).
  - **RECETTE** : 128 migrations 383 → 510 vérifiées dans le schéma réel ; 114 en place, inscrites au registre (une transaction,
    garde de base, origine `mise_a_jour`, hash du commit d'ajout, durée 0 — rien réappliqué). Empreintes de 509 / 510 mises à jour
    après leur correction (schéma identique prouvé). Sur les 14 absentes de la recette (la production les a) :
    **appliquées le 20/11 au soir, une par une, effet constaté puis inscrites : 410, 429, 430, 431, 432** (la 431 a ajouté
    `bascule_annexes_gestion = 2026-10-01` à côté du `2026-10-25` déjà en recette, et `bascule_entree_locataire = 2026-10-01`, comme en prod).
    **Puis les 9 autres (accord d'Arno, 20/11 au soir) : 439, 441, 448, 450, 451, 453, 455, 458, 459 appliquées, une par une, effet
    constaté, inscrites** — par le script de recette `.captures/registre-migrations/recette-9-migrations.py` (aucun fichier de
    `db/migrations/` modifié ; SQL réellement appliqué dans `.captures/registre-migrations/appliquees/` ; journal `application-9.txt`).
    **SAUTÉ, et seulement cela** (la version actuelle contenait déjà chaque valeur, vérifié valeur par valeur ; la rejouer aurait retiré
    des valeurs plus récentes) : la recréation de `admin_utilisateur_log_action_check` (439, 441, 451), de
    `transaction_journal_entite_check` (451) et de `transaction_cout_ligne_famille_check` + son VALIDATE (453 ; l'actuelle garde la
    branche `remunerations` de la 472). Effets de données, comme en prod : administrateurs `statut = associe` et
    `commissionne = false` (+ journal), fonctions déduites (451), activité principale (453), statut TVA des apporteurs (455) — les
    chiffres de « Mon espace » en recette ont changé en conséquence. **Registre de la recette complet** (509 lignes) : plan de
    l'outil VIDE, aucun refus. « Mon espace », la Transaction et la Gestion s'ouvrent sans erreur (captures `apres-9-*.jpg`).
- **Serveurs lancés en arrière-plan sur le Mac** : la recette (`npm run recette` avec `RECETTE_ENVOI_REEL_VERS`) et un
  tunnel `cloudflared` (logs dans `.captures/recette-interception/`).

**Commits du 18 au 20/11 — état :**
- **Déjà POUSSÉS** (dans `origin/main`) : mandats par bien et « Créer un nouveau propriétaire » (`4c3fae5b` → `e751d50f`),
  « Non (Sauvegarde du propriétaire) » (`779a0f63`), placeholders « Digicode » (`51a89809`), alignement des légendes
  de la rangée Bâtiment (`1f3a7e7b`), frise (`c16dbb2a`).
- **POUSSÉS ET EN PRODUCTION depuis le 20/11 au soir** (jusqu'à `351f04de`) — ils étaient « en recette, non poussés » :
  - copropriétés en double, « Regrouper » (`3ed33415`, 19/11) ; correctif 504 (`92efafce`) ; journal des syndics (`79d81dfb`) ;
  - **adresses officielles BAN, lots 2 → 7d** (`88c2d787`, `ab621949`, `ce3cd64c`, `0db7b801`, `b9238882`, `f716ed04`,
    `102ce075`, `285844bd`, `d88ee231`, `5c979735`, `2c514e40`, `6cac5ad6`, `59f657d1`, `1bde59bc`, `6d5275c4`,
    `655d6a61`, `fa49b8a3` = lot 7d) ; test figé à l'heure (`0f888fdd`) ; registre des flakes (`ff4ac405`) ;
  - **statut du locataire et préavis** : `8ecd8369` (annulé par `60570ec7`, seul le déplacement neutre d'`annulerSortie`
    reste), `60570ec7` (retour à la règle d'avant), `f93bf189` (préavis validé sans sortie validée = « en préavis ») ;
  - **protection de l'import** : `609b7aa2` (une sortie annulée dans l'application n'est plus remise par l'import) ;
  - passation des corrections de prod (`376d7629`) ;
  - **page « Supprimer un/des locataire(s) »** qui retrouve aussi les sorties enregistrées (`c9fcdf2a`), repliées sur une
    ligne « Sorties enregistrées (N) » (`440c776c`) ; **retrait du bloc « Sortie du logement »** de la fiche locataire
    (`7d80e266`, accord d'Arno, option B) ;
  - **blocs 3 « Conditions d'entrée » et 4 « Suivi commercial » sur la fiche locataire** (`8327f3e6`), sous l'en-tête
    du locataire, au-dessus de « LE BAIL » (`c3a1969f`) ;
  - **contacts du syndic depuis la copropriété** : rattacher / détacher (`be389191`), créer (`5738be43`), changement ou
    retrait de syndic = contacts détachés et journalisés, jamais supprimés (`3583668e`) ;
  - **fenêtre syndic partagée** : la modale Copropriété rattache ou crée le syndic par LA fenêtre de la carte du bien (`36686a7f`) ;
  - **« Retirer le syndic »** dans la modale Copropriété, retrait seul ou suivi du choix / de la création d'un autre
    syndic, préparé jusqu'à « Valider » (`ed6c79f3`) ;
  - **en-tête de la Gestion retiré de l'écran Copropriétés seul** (`f4e736fc`).
- **21/11/2026 — préavis (EN RECETTE, NON POUSSÉS)** :
  - `b3819054` — **« Corriger / Annuler le préavis des N locataires »** sur l'écran de sortie : colocataires d'un même logement
    au préavis reçu le même jour, un geste pour tous (actions `corriger-preavis-groupe` / `annuler-preavis-groupe`, mêmes
    contrôles, tout vérifié avant la première écriture, une ligne de journal par locataire, aucun mail). Les gestes de chaque
    carte restent.
  - `ec3aff05` — le formulaire présélectionne la **durée proposée** dès qu'elle est connue (avant : « 1 mois » figé au premier
    rendu) ; sans proposition, rien n'est présélectionné et la durée est obligatoire. + registre des flakes (photo du compte
    rendu de pré-visite).
  - `72af1d4b` — 🔴 **RÈGLE D'ARNO (21/11/2026) : préavis par défaut = 1 MOIS pour tous nos logements (zone tendue), vides comme
    meublés** (« non le mois de préavis par défaut doit être 1 mois et pas 3 mois car nos logements sont en zone tendue, donc
    1 mois »). Avant : 3 mois pour un logement vide hors de `gestion_zone_tendue` (75, 92, 93, 94 seulement) — en recette, 6
    logements occupés (95 ×4, 77, 78). « 3 mois » reste choisissable ; aucun préavis enregistré n'a été modifié.
  - Captures : `.captures/preavis-groupe/` (01-24).
- **23/11/2026 — suivi des 20 % retenus (EN RECETTE, NON POUSSÉS ; demandes d'Arno du 23/11/2026)** :
  - `1819b9f5` — **« Date d'arrêté des comptes »** par copropriété (jour + mois annuels, FACULTATIVE ; 29/02 refusé), migration 512 ;
    composant unique `ArreteComptes` dans la fiche Copropriété (bloc « AG ») et dans la fenêtre « Valider la sortie » ; journalisée
    (entité « copropriete »).
  - `b0453dc2` — **le calcul** (`app/lib/location/vingtPourcent.ts`) : exercice = premier arrêté ≥ sortie ; AGO qui compte = première AGO
    après l'arrêté ; projection = jour/mois de la dernière AGO officielle, jamais avant la validation de la sortie ; une AGO officielle
    remplace la projection de son année et recale les suivantes ; restitution ≤ AGO + 1 mois ; alerte à 30 jours et une fois dépassée ;
    arrêté manquant → première AGO après la validation, « Projection incertaine » ; aucune AGO → « Dernière AGO inconnue ».
    🔴 RÈGLES D'ARNO : les dates projetées sont CALCULÉES à l'affichage, jamais stockées par locataire ; seules les AGO officielles et la
    dernière AGO connue servent (la date projetée enregistrée par la fenêtre de sortie reste en base, NON lue) ; « date de validation » =
    jour de validation de la sortie dans l'application.
  - `34c49f0e` — **écran « 20 % à restituer »** (rubrique « Dates manquantes » en tête : copropriété, ce qui manque, locataires,
    « Compléter la fiche Copropriété » = la fenêtre de la fiche ; puis les locataires) ; pleine page `/admin/location/vingt-pourcent` ;
    lecture `?vingtPourcent=1` (routes Location et Gestion, lecture seule).
  - `cf05a27a` — **accès** : entrée « 20 % à restituer » dans la colonne de gauche de la Gestion, juste sous « Préavis »
    (`?ecran=vingt_pourcent`) ; petit bouton à droite sur la ligne de titre « Location » avec pastille rouge (copropriétés à compléter ;
    aucune à 0).
  - Captures : `.captures/vingt-pourcent/` (01-15).
- **23/11/2026 (suite) — « Valider la sortie » et la copropriété (EN RECETTE, NON POUSSÉS ; demandes d'Arno du 23/11/2026)** :
  - `068bb9dd` — **« Créer une copropriété »** ouvre LA fiche Copropriété (même composant que la Gestion : adresse officielle, parcelle,
    adresses prises, anti-doublon, « Rattacher à … ? », « Non » mémorisé) ; à sa fermeture la fenêtre se relit. CONSTAT : l'ancienne création
    de la sortie identifiait la copropriété par le NOM tapé (sans adresse officielle ni parcelle : doublon possible). La sortie ne crée plus
    rien par un nom ; `creerCoproprietePourLot` (qui ne servait qu'à la sortie) n'est plus appelé, GARDÉ dans `agCoproprieteRepo.ts`.
  - `d56c0315` + `03a4db8a` — bandeaux « Date d'arrêté des comptes manquante » (avec ArreteComptes, la date écrite UNE fois sur la
    copropriété) et « Dernière AGO manquante » (disparaît dès qu'elle est saisie).
  - `f6274d92` — **« Prochaine AGO » préremplie par le calcul des 20 %** (après l'arrêté, jamais avant la validation) ; 🔴 OPTION A d'Arno :
    dernière AGO de plus d'un an, ni confirmée ni corrigée → la décision du 17/11 (champ vide, alerte, sortie bloquée) ; confirmée ou
    corrigée → le calcul.
  - `8e949180` — 🔴 RÈGLE D'ARNO : une prochaine AGO **projetée** n'est jamais présentée au locataire comme planifiée — « attendue vers
    [mois année] (date approximative, estimée d'après les dates des précédentes assemblées de la copropriété) » ; **officielle** : « prévue le
    JJ/MM/AAAA ». Paragraphe du locataire (donc récapitulatif et mail) et case. La phrase des propriétaires et la copie interne : inchangées.
  - `4e8353e2` — le bouton « Créer une copropriété » sur toute la largeur de la colonne.
  - `fc736919` — l'arrêté se saisit dans la fenêtre dès qu'une copropriété est rattachée, y compris juste après sa création (bloc rendu par
    copropriété) ; sans copropriété : « Rattachez ou créez la copropriété pour saisir sa date d'arrêté des comptes. »
  - `803dc30a` — 🔴 RÈGLE D'ARNO : **plus aucune date d'AG écrite sur la sortie** — officielle : sur la copropriété ; projetée : jamais
    enregistrée ; sans copropriété : rien (les champs restent obligatoires, pour la phrase du mail). « Ne pas rattacher maintenant » gardé
    (« Sans copropriété, le suivi des 20 % restera incomplet… ») ; le bien figure dans « Dates manquantes » sous « Bien sans copropriété »
    (compté dans la pastille). Recette : AUCUNE date stockée avec une sortie. Production : script de LECTURE SEULE prêt, NON LANCÉ —
    `bash .captures/vingt-pourcent/dates-sur-sorties-prod.sh` (READ ONLY + ROLLBACK ; dit pour chaque ligne la copropriété trouvée par
    l'immeuble, de quoi décider d'un rattachement ; rien supprimé).
  - Captures : `.captures/vingt-pourcent/` (16-28).
- **23/11/2026 (soir) — retours d'Arno sur la fenêtre « Valider la sortie » (EN RECETTE, NON POUSSÉS)** :
  - `2cb281cc` — plus de cerclage rouge autour de « Date projetée / Date officielle » (le statut reste obligatoire, message gardé).
  - `8a845ae0` — prochaine AGO calculée : « Date projetée » sélectionné d'office ; « Date officielle » d'un clic (la date ne suit plus le
    calcul) ; saisie manuelle possible ; sans calcul, rien de présélectionné.
  - `f35f53a2` — 🔴 RÈGLE D'ARNO : **le locataire est prévenu de l'AGO QUI COMPTE** (exercice clos au premier arrêté ≥ sortie, puis première AGO
    après), PAS de la simple « Prochaine AGO » (désormais = la prochaine AGO de la COPROPRIÉTÉ, première après la validation — elle reprenait
    jusqu'ici l'AGO qui compte, f6274d92). Case : « Indiquer au locataire l'AGO qui permettra de restituer ses 20 % : attendue vers mars 2028
    (date approximative) — exercice clôturé le 30/06/2027. » (arrêté inconnu : « (estimation incertaine : … ) ») ; encadré « Texte ajouté au
    mail du locataire : » en direct ; aide sous « Prochaine AGO » ; récapitulatif « AGO indiquée au(x) locataire(s) » ; même phrase pour tous.
  - `c4405330` — « Paragraphe ajouté aux mails des locataires » sur toute la largeur (le bloc l'alignait à gauche : 445 → 508 px).
  - `4699df09` — DÉFAUT trouvé au Chrome et corrigé : après « Voir le récapitulatif » puis « Revenir », l'AGO indiquée (et le paragraphe du
    mail) repartait de l'arrêté lu à l'OUVERTURE ; une saisie d'arrêté fait désormais relire la copropriété.
  - Captures : `.captures/vingt-pourcent/` (29-33). Aucune sortie validée, aucun mail (récapitulatif ouvert en lecture, jamais « Confirmer »).
  - `e3249124` — **textes « 20 % » plus « ronds »** (demande d'Arno du 23/11) : paragraphe des locataires et phrase des propriétaires
    réécrits, l'article 22 cité EN ENTIER une fois (loi n° 89-462 du 6 juillet 1989 …, rédaction issue de la loi ALUR n° 2014-366 du
    24 mars 2014) ; la date devient une phrase à part après « … dans le mois qui suit l'approbation des comptes. » (« Pour votre logement,
    il s'agit de l'exercice clos le …, dont les comptes seront approuvés lors de l'assemblée générale ordinaire attendue vers … (date
    approximative, estimée d'après les précédentes assemblées de la copropriété). ») ; 🔴 le PROPRIÉTAIRE reçoit la MÊME date (l'AGO qui
    compte, calculée au serveur avec `agoQuiCompte`, désormais dans `app/lib/location/vingtPourcent.ts`). Point ouvert d'avant RÉSOLU.
  - `82037e4c` — encadré et récapitulatif en direct ; ligne « Date indiquée au(x) propriétaire(s) » au récapitulatif.
  - Captures : `.captures/vingt-pourcent/` (34-39). Arrêté d'essai de la copropriété 313 passé à 30/06 pour l'essai puis REMIS à 31/12
    (journal 46825-46828). Aucune sortie validée, aucun mail.
  - `79ff9020` — **fiche Copropriété : « AG et arrêté des comptes »** (demande d'Arno du 23/11 : « je ne vois pas où saisir la date d'arrêté
    des comptes […] ni où ajouter une ou des dates d'AG ») : le bloc existe AUSSI pour une fiche NOUVELLE (avant : « aucune encore (fiche à
    créer) ») ; arrêté et AG y sont GARDÉS puis écrits avec la copropriété au premier « Valider », dans la même transaction (« Fermer » : rien
    d'écrit) ; « + Ajouter un PV d'AG » devient « + Ajouter une AG » avec la mention verte « Date officielle uniquement : l'assemblée a eu lieu
    ou sa date est fixée par convocation. ». 🔴 INTERPRÉTATION à faire confirmer par Arno : une date À VENIR est acceptée (« fixée par
    convocation ») et rangée en « prochaine AG », OFFICIELLE ; une date passée reste un PV. Les PV de « Nouveau bien » / « Modifier le bien »
    restent passés seulement. Action « ag » de la route des AG.
  - `f06248d9` — par défaut « Dernière AGO » et « Prochaine AG » (officielle la plus proche, à défaut projetée) ; « Afficher l'historique des
    AG (N) » déplie la liste d'avant (PV avec « Corriger », autres dates), « Masquer … » la replie — fiche Copropriété SEULE (fiche du bien et
    fiche syndic inchangées). Sans aucune AG, le lien n'apparaît pas.
  - `d1b57b8f` — « Valider la sortie », « Ne pas rattacher maintenant » : bandeau « Pour saisir la date d'arrêté des comptes et les AG, créez
    ou rattachez la copropriété (bouton « Créer une copropriété » ci-dessus). ».
  - `86f8829e` — **mail « Compte rendu de l'état des lieux de sortie (locataire) »** (demande d'Arno du 23/11) : juste après « … Votre sortie
    du logement est enregistrée à cette date. », « Vous trouverez en pièce jointe de ce mail l'état des lieux de sortie réalisé ce jour-là. Nous
    vous invitons à le conserver. » (plusieurs pièces : « … en pièces jointes … les documents … les conserver. ») — SEULEMENT si une pièce est
    jointe ; sinon le récapitulatif dit « Aucun état des lieux joint : le mail ne l'annoncera pas. » (envoi non bloqué). Chaque locataire, jamais
    le propriétaire ni la copie interne. Vu au Chrome SANS pièce (préavis « TESTTEST » 1 rue du Préavis de Test, le locataire de « _TEST SORTIE
    CREATION COPRO » n'ayant pas d'e-mail) ; le cas AVEC pièce n'est éprouvé que par les tests (joindre une pièce = un dépôt, non fait).
    Captures 50-52.
  - `c146e4fe` — fiche Copropriété : « Renseigner la date d'arrêté des comptes » pleine largeur (date absente ; « Modifier » garde sa taille).
    ⚠ Constat : sur une fiche ENREGISTRÉE, « + Ajouter une AG » n'est PAS pleine largeur (145 px ; il l'est sur une fiche nouvelle) — non
    demandé, non touché ; à aligner si Arno le souhaite.
  - `cb744be3` — « Valider la sortie », bloc 20 % : la ligne « Date d'arrêté des comptes » DESCEND juste au-dessus de « Dernière AGO connue » ;
    le bandeau « Date d'arrêté des comptes manquante » est FUSIONNÉ dans la ligne (« ⚠ Date d'arrêté des comptes : non renseignée — sans elle,
    le suivi des 20 % ne peut pas être fiable. ») ; sans copropriété : « Date d'arrêté des comptes : aucune copropriété rattachée » +
    « Créer une copropriété pour la renseigner » (la même fiche). Le cas « copropriété rattachée SANS arrêté » n'existe pas en recette sur un
    préavis : éprouvé par les tests seulement. Captures 53-60.
  - ⚠ Constat en recette (23/11, 21:49) : une copropriété 315 « 1 rue du Préavis de Test (FICTIF) » a été créée (auteur a.jorel@…) sans
    requête d'écriture dans le journal du serveur de recette ni geste de l'agent (seules des lectures « parcelle ») — origine à éclaircir
    avec Arno (autre session, script ?). Non touchée.
  - `520ce23d` — « + Ajouter une AG » → « + Ajouter une date d'AG » (fiche nouvelle et enregistrée), pleine largeur partout ; formulaire « Nouvelle
    date d'AG ». (Constat de `3188bac6` sur la largeur : RÉSOLU.)
  - `77c9ce31` — bloc « Date d'arrêté des comptes » (fiche et sortie) : Jour / Mois et Annuler / Enregistrer en grille 50 / 50, même hauteur,
    empilés s'ils ne tiennent pas (à 390 px ils tiennent : 148 px chacun) ; « Renseigner » ET « Modifier » pleine largeur.
  - `fc7830e2` — « Valider la sortie » : « Texte ajouté au mail du (des) locataire(s) — modifiable » et « Texte ajouté au mail du (des)
    propriétaire(s) — modifiable » ; le texte propriétaire devient une zone modifiable (calculé et en direct tant qu'on n'y touche pas, puis
    gardé et envoyé tel quel : `phraseProprietaire` côté serveur) ; grisée « Aucun mail au propriétaire pour cette sortie » sans propriétaire
    coché ; récapitulatif : ligne « Texte ajouté au mail du (des) propriétaire(s) ». Aucun propriétaire des biens d'essai n'a d'e-mail : la
    zone ACTIVE n'est éprouvée que par les tests.
  - `1883f206` — en tête du bloc 20 % : « Créer une copropriété pour cette adresse » / « Accéder à la copropriété » (pleine largeur, LA fiche
    Copropriété du bien, relecture à la fermeture) ; « Créer une copropriété pour la renseigner » (cb744be3) remplacé. ✅ (24/11) Question
    réglée : le bouton « Créer une copropriété » de « Ce bien n'est relié à aucune copropriété » est retiré avec son bloc, accord d'Arno (`4f3c1e3f`).
  - `36b1a2ea` — copropriété rattachée au bien : « Immeuble en copropriété » coché d'office, plus de « Copropriété non renseignée sur la fiche
    du bien ». ÉCART = DONNÉE DU BIEN : biens 442-448 (1 rue du Préavis de Test (FICTIF)) au champ « Copropriété » vide, alors que la
    copropriété 315 (créée par la fiche le 23/11 à 21:49) porte la clé de leur adresse ; la fiche Copropriété ne renseigne pas ce champ.
    Rien corrigé en base. Copropriété 315 non touchée (AG du 23/04/2026 et du 04/11/2026 saisies à 22:14 par Arno).
  - Captures 61-71.
  - `976079cc` — « Date projetée » / « Date officielle » : boutons de la fenêtre (plein = choisi, contour = l'autre), grille 50 / 50, 44 px
    (aussi dans la fenêtre d'alerte « projection périmée »).
  - `c787dd4c` — le MOIS DE RESTITUTION (mois suivant l'AGO, délai d'un mois) : « … attendue vers novembre 2027 (date approximative, …) ; le solde
    vous sera donc restitué ou ajusté vers décembre 2027. » / « … prévue le 15/03/2028 ; le solde vous sera donc restitué ou ajusté au plus tard le
    15/04/2028. » (propriétaire : « lui ») ; case, encadré, récapitulatif, mails. Décembre → janvier. « 20 % à restituer » : colonne déjà en DATE
    (AGO + 1 mois) → inchangée.
  - `fda0c461` — fiche Copropriété : bandeau VERT dans le pied (toujours visible) : « Date d'AG du 04/11/2026 enregistrée. », « Date d'arrêté des
    comptes enregistrée : 31/12. », « Fiche copropriété enregistrée. » ou, rien de changé, « Aucune modification à enregistrer — les dates d'AG sont
    enregistrées dès leur ajout. » (la requête de « Valider » part COMME AVANT : elle peut compléter la fiche côté serveur). Vérifié au Chrome par
    l'arrêté de la copropriété 313 (30/06 puis remis à 31/12, journal 46829-46830) ; AUCUNE date d'AG d'essai ajoutée : la table des AG refuse
    toute suppression (trigger « ajout seul »), une date d'essai resterait à jamais — l'ajout d'AG n'est éprouvé que par les tests.
  - `90e05b93` — « Accéder à la copropriété » → « Accéder à la fiche de copropriété ».
  - Captures 72-77.
  - `74061ea5` — TEXTE DES PROPRIÉTAIRES refait (trois paragraphes, `texteProprietaire`) : la retenue (base légale, exercice clos le … / « couvrant
    sa période d'occupation »), la date (AGO qui compte + restitution le mois suivant, projetée / officielle), la demande de transmettre la date de
    l'AGO et son PV (officielle : le seul PV) ; « vos locataires » / « leur » s'ils sont plusieurs ; sans date (case non cochée) : restitution « dans
    le mois qui suit l'approbation des comptes » + demande de la date (repli du mail). Modifiable, en direct tant que non modifié. La ligne
    « Date indiquée au(x) propriétaire(s) » du récapitulatif reprend le 2e paragraphe. Texte du locataire inchangé. Aucun propriétaire des biens
    d'essai n'a d'e-mail : zone vue grisée ; récapitulatif et mail éprouvés par les tests. Captures 78-81.
  - Constat : arrêté de la copropriété 315 saisi par Arno à 22:44 (01/03, journal 46831).
  - Cas « case non cochée » du texte propriétaire (sans date) : VERSION RETENUE par Arno (23/11).
  - `e642bbe0` — date d'arrêté des comptes en gros sur une ligne, « saisie par Prénom NOM le … » dessous (petit gris) ; le prénom NOM est écrit
    désormais (comme les AG) ; une saisie d'avant (adresse e-mail) est traduite à la lecture par admin_utilisateur ; le journal garde l'identifiant.
  - `1cc1ea2d` — paragraphe pièce jointe : locataire « Vous trouverez en pièce jointe de ce mail le rapport de l'état des lieux de sortie de votre
    logement. Nous vous invitons à le conserver. » (pluriel « le rapport et les documents ») ; PROPRIÉTAIRE (nouveau) juste après sa phrase
    d'ouverture « … de votre logement situé [adresse]. » ; avertissement du récapitulatif étendu au propriétaire. Cas AVEC pièce vu par les
    tests seulement (joindre = un dépôt).
  - `14e01401` — « Confirmer et envoyer » SANS pièce jointe (mail locataire ou propriétaire) : fenêtre plein écran « Aucun état des lieux joint »
    (« Revenir ajouter l'état des lieux » → saisie, défilement aux pièces ; « Valider sans pièce jointe » → l'envoi d'avant, même corps). Vérifié au
    Chrome sur le préavis « TESTTEST » avec un VERROU dans la page (toute demande « valider-sortie-edls » bloquée, éprouvé avant le clic) :
    seul « Revenir … » cliqué, aucune demande de validation partie. Captures 82-89.
  - `8c86daff` — « Confirmer cette date comme référence » RETIRÉ (accord d'Arno) : il servait, quand la dernière AGO avait plus d'un an (règle du
    17/11), à confirmer cette date pour que la prochaine AGO suive le calcul (sinon champ vide, sortie bloquée). Désormais une date SAISIE ou
    corrigée dans « Dernière AGO connue » vaut confirmation (prochaine AGO calculée, jamais passée) ; la fenêtre d'alerte du 17/11 s'ouvre toujours
    (son bouton dit « Fermer ») et un rappel reste affiché tant que la dernière AGO a plus d'un an. Une dernière AGO ancienne PRÉREMPLIE reste
    bloquée jusqu'à une saisie (de la dernière ou de la prochaine AGO). Petit écart : la fenêtre d'alerte garde son titre « Prochaine AGO à saisir »
    alors que le champ peut être déjà rempli.
  - `04e448fa` — pièces jointes de « Valider la sortie » : plus de « Modification enregistrée » (en-tête « propre ») ; ligne verte « ✓ Pièce jointe
    ajoutée : … » / « retirée : … » dans la fenêtre, saisie conservée. CAUSE de la sortie du parcours (reproduite) : Échap fermait la modale ET la
    fenêtre de sortie (deux écouteurs Échap) ; ModaleIssue garde désormais Échap pour elle seule (partout). « Voir la fiche » de la modale générale
    recharge toujours la page (inchangé). Recette : 4 pièces fictives « _TEST etat des lieux.pdf » (gestion_location_sortie_piece 139-142, occupation
    554, + leurs fichiers au stockage de recette) restent, rattachées à aucune sortie — DÉCISION d'Arno (23/11) : on n'y touche pas. Captures 90-98.
  - `46958f1b` — mails de sortie : le paragraphe « pièce jointe » passe SOUS le compte rendu (ouverture → compte rendu → pièce jointe → 20 % → fin ;
    sans compte rendu, juste sous l'ouverture) ; même ordre chez le propriétaire. Vu par les tests seulement (aucune nouvelle pièce ajoutée).
  - `8f58b039` — récapitulatif : « AGO indiquée au(x) locataire(s) » (avec « Texte ajouté au mail ») et « Date indiquée au(x) propriétaire(s) »
    RETIRÉS (accord d'Arno), remplacés par « Restitution des 20 % annoncée » : « vers mai 2027 (AGO attendue vers avril 2027, date approximative) » /
    « au plus tard le 15/04/2028 (AGO prévue le 15/03/2028) » / « sans date ». 🔴 QUESTION OUVERTE : la ligne « Texte ajouté au mail du (des)
    propriétaire(s) » (texte complet, seulement si un mail au propriétaire part), non citée, est GARDÉE — la retirer aussi ? Captures 99-103.
  - Constat (recette) : pièces 136-138 et 143 (occupation 555) déposées par le compte d'Arno le 23/11 entre 23:19 et 23:37 (une capture d'écran et un
    « Contrat d'agent commercial immobilier » au nom d'un tiers) — ni d'un essai de l'agent, ni touchées.
  - `ec528f8e` — paragraphe pièce jointe : « le rapport complet de l'état des lieux de sortie » (locataire et propriétaire, singulier « … le rapport
    complet de … », pluriel « … le rapport complet et les documents … »). Vu en lecture seule par l'APERÇU serveur (aucune écriture) avec la pièce
    _TEST 139 existante sur le préavis TESTTEST (occupation 554) : ouverture → compte rendu → « … le rapport complet … » → fin. Capture 104.
  - Constat (recette, 23-24/11) : le compte d'Arno a validé deux sorties d'essai (gestion_location_sortie_validee 5 et 6 : lots 445 / 446,
    occupations 557 / 558, 23:59 et 00:01) et déposé la pièce 144 (occupation 557) — essais d'Arno, rien de l'agent.
  - `4f3c1e3f` (24/11) — « pourquoi il y a 2 modales différentes pour la même fonction ? » : le bien SANS copropriété prend l'agencement du bien
    rattaché (bouton de tête « Créer une copropriété pour cette adresse » → « Copropriété : aucune copropriété rattachée — sans elle, le suivi des
    20 % restera incomplet. » → case « Immeuble en copropriété » → « Date d'arrêté des comptes : aucune copropriété rattachée » → AGO…). RETIRÉS
    (accord d'Arno, doublons) : bloc « Ce bien n'est relié à aucune copropriété » (bouton « Créer une copropriété » + aide), encadré « Pour saisir
    la date d'arrêté des comptes et les AG… », ligne « Sans copropriété, le suivi des 20 % restera incomplet… » (fusionnée), message orange
    « Copropriété non renseignée sur la fiche du bien … » quand la case 20 % est cochée. « Ne pas rattacher maintenant » seul choix : implicite
    (plus de radio) ; copropriétés proposées (même parcelle) : liste gardée sous la ligne « Copropriété : … ». Aucun contrôle assoupli.
    🔴 POINT À CONFIRMER : case 20 % DÉCOCHÉE, le bloc 20 % n'est pas affiché et le message orange (avec son lien « Renseigner la copropriété sur
    la fiche du bien ») reste la seule trace de la copropriété non renseignée : il est GARDÉ dans ce cas — le retirer aussi ? Vérifié au Chrome
    (ESSAIPREAVIS Paul sans copropriété, _TEST SORTIE CREATION COPRO rattaché ; ordinateur et 390 px, clair et sombre ; aucune requête
    d'écriture, fenêtres abandonnées par « Annuler »). Captures 105 (avant, copie de 69) et 106-111 (après).
  - ✅ Question réglée (24/11) : la rubrique « Texte ajouté au mail du (des) propriétaire(s) » du récapitulatif est retirée (`761222a0`).
  - `761222a0` (24/11) — récapitulatif de « Valider la sortie » : « ajouter la date de clôture des comptes en plus de la dernière AGO connue et de
    l'AGO projetée » → rubrique « Date d'arrêté des comptes » juste avant « Dernière AGO » (« 31/12 » lu sur la copropriété, « non renseignée »,
    « aucune copropriété rattachée ») — récapitulatif seulement (résultat et mails inchangés). RETIRÉE (accord d'Arno) : la rubrique « Texte
    ajouté au mail du (des) propriétaire(s) » (le texte reste dans « Afficher le texte du mail » ; la zone modifiable de la saisie reste). Vu au
    Chrome en lecture seule (aperçu seul, puis « Revenir » / « Annuler ») : _TEST SORTIE CREATION COPRO → « 31/12 », ESSAIPREAVIS Paul →
    « aucune copropriété rattachée » ; « non renseignée » et « mail au propriétaire » par les tests seulement (aucun des deux biens n'a de
    propriétaire avec e-mail, aucune copropriété d'essai sans arrêté ouverte). Captures 112-115.
  - `4bde8fc2` (24/11) — fiche Copropriété, « ADRESSES » > « Une autre adresse » : « il faut faire un vrai champ de saisie visible […] qui prend
    toute la largeur de la colonne ». Le champ du composant partagé (classe `cp-saisie`) n'avait pas de style propre ; la fiche Copropriété ne
    l'habillait pas → champ nu (0 bordure, 24 px, 196 px). Corrigé dans le style partagé `CSS_CHAMP_ADRESSE` (`ChampAdresseBan.tsx`) : règle
    `:where(.cab-enveloppe > input.cp-saisie)` à spécificité NULLE — pleine largeur, 1 px, 44 px, 8 px 10 px, rayon 10 px, .88rem (= « Nom de la
    copropriété ») ; contour au focus = celui du navigateur, comme les autres champs. Les écrans qui habillent déjà `cp-saisie` gardent leur rendu
    (mesuré au Chrome avec et sans la règle : identique sur « Nouveau bien » et « Nouveau compromis »). Champ monté par : fiche Copropriété,
    « Adresses à vérifier » (Gestion), adresses du bien (`AdresseBien` : Nouveau bien, fiche du bien Location/Gestion, apporteur), cartes de
    personnes (`FormulaireCarte` : Nouveau propriétaire, Nouveau locataire, annuaire, dossier location), Transaction (`ChampAdresseTexte`). Non
    concernés (leur propre classe) : fiche syndic, carte vive, Caractéristiques et planche des permis, site public. Fonctionnement inchangé ;
    rien retiré. Vu au Chrome (ordinateur et 390 px, clair et sombre ; « Valider » / « Ajouter » jamais cliqués ; seul POST = la recherche par
    parcelle `action: 'parcelle'`, lecture seule, bloquée par le garde). Captures `.captures/adresse-champ/` 01 (avant) à 10.
  - `6f79c98a` (24/11) — « lorsque l'on coche "Informer nos partenaires", il faut afficher en dessous les différents partenaires possibles à
    informer et pouvoir les sélectionner individuellement ». CONSTAT D'AVANT : la liste vient du réglage « Paramètres Location › Destinataires
    mails », liste « Sorties » (table `gestion_location_mail_destinataires`, `sorte = 'sortie'`, dernière version ; aucune adresse dans le code) —
    en recette : ADHOC seul (`gestion.criterimmo@gmail.com`, posé par la migration 460) ; MONGA n'est que dans « Nouvelles locations ». Un SEUL
    mail partait, tous les partenaires en « À », en copie gestion@ et la personne qui valide (`copiesAvis`). APRÈS : sous la case, une case par
    partenaire (nom + adresse), toutes cochées par défaut ; case principale décochée = liste décochée et masquée (recochée : tous recochés) ;
    aucun coché = aucun mail partenaire ; UN mail par partenaire coché, un seul « À » ; seule la liste « Sorties » décide (adresse inconnue
    ignorée ; sans sélection transmise : tous, comme avant) ; récapitulatif « Mail à nos partenaires — ADHOC » par bloc. Copies gestion@ + valideur
    GARDÉES sur chaque mail partenaire. 🔴 POINT À CONFIRMER : les mails locataire/propriétaire partent sans copie visible (la copie interne est un
    mail à part) — faut-il aussi retirer gestion@ et le valideur de la copie des mails partenaires ? (retrait non fait sans accord).
  - `cf7ecb2f` (24/11) — « indiquer s'il y a une retenue ou pas des 20 % de l'article 22, et la date approximative ou non » : paragraphe après
    « Le logement est désormais vacant. » (`paragrapheRetenuePartenaires`, `validationSortie.ts`) — 4 variantes (projetée « est attendue vers …
    (date approximative) », officielle « est prévue au plus tard le … », sans date « interviendra dans le mois qui suit l'approbation des comptes
    de l'immeuble », pas de retenue « Aucune retenue … n'a été appliquée. ») ; « aux locataires » s'ils sont plusieurs. Même AGO qui compte que
    le locataire et le propriétaire ; calculé par le serveur, identique aperçu / envoi. L'écran de sortie plus ancien (`envoyerMailsSortie`) inchangé.
    Vu au Chrome sur ESSAIPREAVIS Paul (aperçu seul, « Revenir » / « Annuler » ; aucun envoi, seuls POST = `apercu-validation-sortie`) : sans
    retenue et retenue sans date (Paul n'a pas de copropriété → arrêté inconnu) ; variantes projetée / officielle par les tests seulement.
    Captures `.captures/vingt-pourcent/` 116-119 (partenaires), 120-123 (paragraphe).
  - Diagnostic (24/11, 22h, lecture seule) « pourquoi pas de case partenaires sur le préavis TEST — 1 rue du Préavis de Test (FICTIF) » : la case
    n'existe que pour un bien `en_gestion` (`logementDe`, `mailsPreavisSortieRepo.ts:92`) ; `creerPreavisTest` crée le bien en `location_seule`
    (`preavisTestRepo.ts:49-50`) — biens 442-448. Et un préavis de test ne laisse partir un mail qu'au créateur (`filtrerPourTest`). DÉCISION
    D'ARNO (24/11) : règles inchangées. Liste « Sorties » en recette depuis le 24/11 21:58 (versions 7 et 8, identiques) : ADHOC
    (gestion.criterimmo@gmail.com) + MONGA (laura@monga.io).
  - `4d09d602` (24/11) — REMPLACE le paragraphe de `cf7ecb2f` : « ajouter si ce locataire est assujetti à la retenue de l'article 22 (20 %), avec
    les dates de dernière AGO, de la projection de la future AGO ou de sa date officielle, de la date anniversaire de clôture des comptes de la
    copropriété, et enfin le mois auquel la restitution des 20 % au locataire est projetée/probable » → bloc (`blocRetenuePartenaires`,
    `validationSortie.ts`) « Retenue de 20 % du dépôt de garantie (article 22 de la loi n° 89-462 du 6 juillet 1989) : OUI » + 4 lignes « – »
    (arrêté « 31/12 » / « non renseignée » / « aucune copropriété rattachée » ; dernière AGO ; AGO qui permettra la restitution « vers mars 2027
    (date projetée, approximative) » ou « le 15/03/2027 (date officielle) » ; restitution « vers avril 2027 » / « au plus tard le 15/04/2027 » /
    « dans le mois qui suit l'approbation des comptes de l'immeuble » si case « Indiquer l'AGO » non cochée ou calcul impossible). Sans retenue :
    « … (article 22) : NON », seul. ⚠️ L'AGO de la ligne « AGO qui permettra la restitution » est l'AGO qui compte calculée MÊME case non cochée
    (seule la restitution perd sa date). Vu au Chrome sur _TEST PREAVIS VALIDE SORTIE NON VALIDEE (aperçu seul, « Revenir » / « Annuler », seuls
    POST = aperçu) : OUI projetée, bien sans copropriété, même bloc pour ADHOC et MONGA. Captures 124-126.
  - `75f3488f` (24/11) — fiche Copropriété, « inverser l'ordre entre le bloc Adresses et le bloc Identité » : Adresses, Identité, puis Digicodes,
    AG et arrêté des comptes, Habitants et gardiens, Syndic (fiche nouvelle et existante ; composant unique `FicheCopropriete`, donc partout).
    Blocs déplacés tels quels. L'épreuve d'ordre du 16/11 (`FicheCopropriete.test.tsx`) mise à jour + épreuve « fiche nouvelle ». Vu au Chrome
    (ordinateur et 390 px, clair et sombre ; « Fermer », jamais « Valider » ; seul POST = recherche par parcelle, lecture seule, bloquée) sur
    « _TEST ARRETE COMPTES 20 POURCENT 2 » ouverte depuis « 20 % à restituer » (« Compléter la fiche Copropriété ») et sur la fiche à créer
    « _TEST PREAVIS VALIDE SORTIE NON VALIDEE ». ⚠️ CONSTAT (antérieur, non traité) : depuis Gestion › Copropriétés, la ligne « _TEST ARRETE COMPTES
    20 POURCENT 2 » ouvre « Ce bien n'a ni immeuble ni adresse : aucune fiche copropriété possible. » (cause non instruite ; même affichage quel que soit l'ordre des blocs : ce message précède les blocs).
    Captures 127-130.
  - 🔴🔴 LOT « 20 % À RESTITUER » (24/11, demande d'Arno, un commit par point) — AG qui compte = calcul b0453dc2 ; date limite = AG + 1 mois ;
    une ligne = une sortie validée (colocataires ensemble).
    · `18f248d5` — cinq catégories exclusives (`classerVingtPourcent`, `vingtPourcent.ts`) : « Dates manquantes » (pas de dernière AGO, pas
      d'arrêté, ou pas de copropriété ; par copropriété, sortie la plus ancienne d'abord ; la ligne complète de chaque locataire sous sa
      copropriété), « Urgence » (> AG + 20 j), « AG passée — restitution à faire » (AG ≤ j ≤ AG + 20), « À préparer » (AG dans 30 j OU
      officielle), « En attente » ; b-e par date limite ; repliables, compteurs ; « Jours restants » (rouge si dépassée).
      ✅ TRANCHÉ par Arno (24/11, 23h20) → `3cfdef15` : une date PROVISOIRE calculable (dernière AGO connue, arrêté manquant) classe le
      locataire dans sa catégorie réelle, mention orange « date provisoire — arrêté des comptes manquant », alerte du lundi comprise ; sa
      copropriété reste dans « Dates manquantes » (compteur = copropriétés à compléter = la pastille). Seuls les locataires SANS aucune date
      restent uniquement dans « Dates manquantes ». « _TEST ARRETE COMPTES 20 POURCENT Locataire 3 » → Urgence.
    · `5b046e8e` — « Restitution faite » (migration 513, `restitutionVingtRepo.ts`) : fenêtre (date, montant restitué, retenu au titre des
      charges facultatif, commentaire ; montants par `ChampNombre`) ; gestes en ajout seul « faite » / « annulee » ; journal du dossier de
      CHAQUE locataire (`gestion_journal`, entité « annuaire », `location_restitution_20_faite` / `_annulee`) ; actions POST
      `restitution-20-faite` / `restitution-20-annuler` sur /api/admin/location (droit Location ; la route Gestion reste en lecture seule) ;
      la sortie quitte la liste et toute alerte ; « Restitutions faites (N) » repliée, « Annuler » avec confirmation. Essai recette : sortie 8
      restituée puis annulée (restitution 1 / annulation 2, journal 551).
    · `81f08a64` — alerte du lundi (migration 514, `alerteVingt.ts`, `alerteVingtRepo.ts`) : sur la minuterie du serveur web existante
      (`minuteriePrevisite.ts`) ; le lundi à partir de 8 h (Paris), si ≥ 1 locataire en « Urgence », UN mail à l'adresse de la Gestion (réglage =
      gestion@criterimmo.fr), objet « [Urgent] 20 % à restituer — 1 locataire / N locataires » (accord singulier/pluriel au lieu de
      « locataire(s) »), une ligne par locataire, lien vers l'écran ; journal 514 (« envoye » / « echec ») ; un seul « envoye » par lundi
      (index unique + verrou) ; échec réessayé le même lundi. Transport `transportParDefaut` (en recette : intercepté). Mode essai : GET
      `?alerteVingtEssai=1` + section « Alerte du lundi » en bas de l'écran (« Voir le mail tel qu'il partirait »). Aucun envoi fait (table 514
      vide en recette).
    · `b9c726d8` — pastilles : accueil Location, pastille des copropriétés gardée + pastille « Urgence » rouge vif (jeton
      `--color-svv-rouge-vif`, #d70000 / #ff4d40). L'entrée « 20 % à restituer » de la colonne de gauche de la Gestion n'avait AUCUNE
      pastille ; elle reçoit les DEUX — ✅ validé par Arno (24/11, 23h20).
    · Données d'essai RECETTE « _TEST 20 POURCENT CATEGORIES 1-6 » (script `.captures/vingt-pourcent/donnees-test-20-pourcent-categories.sql`) :
      copropriétés « _TEST 20 POURCENT CATEGORIES n — … », biens 470-475, sorties validées 7-12 (une par catégorie + une officielle lointaine).
    · Captures `.captures/vingt-pourcent/` 131-146.
    · `d5cb90f4` — « chaque bloc de locataire est trop important : le limiter à deux lignes qui se déploient à la demande. Jamais
      d'information en doublon » : une ligne par sortie, repliée (adresse, puis nom(s) ; à droite « AGO du … » / « AGO vers … (projetée) »
      ou, en orange, ce qui manque ; « Fiche copropriété » / « Créer la copropriété » ; « Restitution faite ») ; clic = détail (copropriété,
      sortie, exercice, arrêté, dernière AGO, limite, jours, alerte) ; 390 px : boutons pleine largeur. Fiche fermée : tout se relit.
      ✅ Question des CARTES « Dates manquantes » tranchée par Arno (24/11, 23h40, « option A adaptée ») → `07dd2bf4`.
    · `b68d51de` (23h40) — ligne repliée (catégories b-e) sur TROIS lignes de même hauteur (92 px à l'ordinateur) : adresse ; nom(s) ;
      « Restitution au plus tard le … » + compte à rebours (`compteAReboursVingt` : « AG dans N jours » gris avant l'AG, « J-N » de l'AG à la
      limite, « Dépassé de N jours » rouge après). À droite : étiquette `etiquetteAgo` ROUGE « AGO vers mars 2027 (projetée) » / VERTE « AGO
      15/03/2027 (officielle) » (encre --color-svv-green-ink), dessous la mention orange « date provisoire — arrêté manquant » (texte raccourci
      sur décision d'Arno ; place réservée sinon), puis les deux boutons. Le détail perd date limite, jours restants et la phrase d'alerte.
      ⚠️ Choix fait : une AGO projetée s'affiche « vers mois année » (jamais le jour, règle d'Arno du 23/11), pas « AGO 15/03/2027 (projetée) ».
    · `07dd2bf4` (23h40) — « Dates manquantes » : la grande carte par copropriété REMPLACÉE par un bloc de trois lignes (immeuble ; locataires
      concernés ; « Manque : dernière AGO et arrêté des comptes » orange, ou « Bien sans copropriété » + « Aucune copropriété ») et UN bouton
      « Fiche copropriété » / « Créer la copropriété » ; déplié : chaque locataire concerné (nom, logement, sortie, « sans date : figure
      seulement ici » ou « date provisoire : apparaît dans « Urgence » »), avec « Restitution faite ». TOUTES les copropriétés de la pastille
      visibles ; tri par le locataire concerné sorti le plus anciennement. Aide et « N copropriétés à compléter » gardées.
    · `09a51b86` (23h40) — 390 px : tête en colonne (3 lignes, étiquette, boutons pleine largeur) ; hauteurs réservées (adresse et noms sur 2
      lignes coupées, 3e ligne sur 2 lignes sans troncature) ; mesuré : 289 px pour les lignes datées, 178 px pour « Dates manquantes ».
    · Captures 152-156.
    · 23h53 — `8c3776c0` : le bouton « Restitution faite » devient « Faire restitution » partout (lignes, « Dates manquantes ») ; la modale
      (titre « Restitution faite — … ») et la section « Restitutions faites (N) » inchangées.
    · `75067861` : plus de doublon — détail « Dates manquantes » : « Sortie le … — Sans date » / « Date provisoire → Urgence », le nom seulement
      s'il y a plusieurs locataires concernés, l'adresse seulement si ce n'est pas celle du bloc (`dejaDit`, comparaison normalisée) ;
      « N copropriétés à compléter » retiré ; détail des lignes datées : la rubrique « Copropriété » n'est plus dite quand son libellé est
      l'adresse de la ligne (cas courant ; un vrai nom reste).
    · `03a514f5` : coordonnées au strict minimum dans le détail (ligne datée, et sous chaque locataire concerné de « Dates manquantes ») :
      rubriques « Locataire(s) » / « Propriétaire(s) », « Prénom NOM · e-mail · téléphone » (premier de chaque sorte, téléphone formaté par
      le formateur de la Gestion, « — » si absent, mailto / tel). Lecture `contactsDesSorties` (titulaire + indivision en cours). Interne.
      Les biens d'essai « CATEGORIES » n'ont ni coordonnées ni propriétaire (« — ») ; vu avec les sorties des préavis de test.
    · `5ac1e617` : recherche sous le titre (« Rechercher un locataire, une adresse ou un propriétaire », croix) ; `filtrerVingtPourcent` sans
      accents ni majuscules, mots partiels (chaque mot doit se trouver : « 2 » trouve aussi « 20 POURCENT ») ; toutes les catégories,
      « Dates manquantes » et « Restitutions faites » comprises ; compteurs filtrés ; catégories vides masquées ; « Aucun résultat ». Pastilles
      inchangées. Captures 157-161.
    · `8031f942` (décision d'Arno du 25/11) : coordonnées sans doublon — un bloc qui ne concerne qu'UN locataire (ligne datée à un locataire ;
      bloc « Dates manquantes » à un seul locataire en tout) → « e-mail · téléphone » ; plusieurs → « Prénom NOM · e-mail · téléphone » ;
      propriétaires inchangés. Captures 162-164.
    · Demandes d'Arno du 25/11/2026 (un commit par point, NON poussés) :
      - `91f06df3` « par défaut toutes les lignes de chaque catégorie sont fermées » : à l'ouverture, Dates manquantes, les quatre catégories et
        Restitutions faites repliées (titre et compteur visibles), lignes repliées ; une recherche ouvre les blocs qui ont des résultats
        (`blocsOuvertsPourRecherche`), effacée tout se replie, lignes dépliées comprises. « Alerte du lundi » reste repliée hors recherche.
      - `6939633b` « Alerte du lundi » en 2e position : Dates manquantes, Alerte du lundi, Urgence, AG passée, À préparer, En attente,
        Restitutions faites. Contenu inchangé.
      - `f8069b29` une trame par catégorie : jetons `--color-svv-vgp-<teinte>-fond / -accent` (globals.css, clair / sombre / système) ;
        -accent = liseré ET fond du titre. Alerte rouge, Urgence rouge orangé, AG passée orange, À préparer orange clair, En attente vert,
        Restitutions faites gris. Encre ≥ 7:1 sur chaque fond et titre (épreuve qui calcule sur les vraies valeurs). « Dates manquantes »
        INCHANGÉE (fond gris, liseré rouge) : elle n'avait PAS de trame ambre, question posée à Arno. Le liseré rouge d'« Urgence » non vide
        devient le rouge orangé de la catégorie.
      - `13cf958f` capsules empilées dans l'en-tête des quatre catégories : verte « AGO officielle · N », rouge « AGO projetée · N », grisée
        à 0 ; date provisoire = projetée (`capsulesAgo`). ⚠️ Le COMPTEUR de ces catégories comptait des SORTIES : il compte désormais des
        LOCATAIRES (colocataires un par un) ; somme des capsules = compteur. Pas de capsules sur Dates manquantes, Alerte, Restitutions faites.
        NON alignés (question posée à Arno) : la pastille « Urgence » (accueil Location, Gestion) et l'objet du mail du lundi comptent
        encore des sorties. Recette : une seule personne par sortie d'essai, les chiffres ne bougent pas.
      Captures `.captures/vingt-pourcent/25-11-*.jpg` (ordinateur clair / sombre, recherche, 390 px clair + sombre).
    · Réponses d'Arno du 25/11 (« Dates / copropriétés manquantes » garde son fond gris ; « Restitutions faites » ouverte par la recherche et
      liseré rouge orangé d'Urgence : validés) et demandes de 10h14 (un commit par point, NON poussés) :
      - `53d7852b` « compter en locataires partout » : pastille « Urgence » (accueil Location ET colonne de gauche de la Gestion, même hook
        `usePastillesVingt` → `nombreUrgences` = locataires) et objet + intro du mail du lundi (`nombreLocatairesAlerte`) ; la colonne
        `nombre` du journal 514 suit. La liste du mail reste une ligne par sortie.
      - `6a9e14ca` écart DOUBLÉ (28 px contre 14) autour des deux blocs gris d'extrémité (Dates / copropriétés manquantes ↔ Alerte du lundi,
        En attente ↔ Restitutions faites), mesuré dans Chrome à l'ordinateur et à 390 px.
      - `85d244b2` le bloc « Dates / copropriétés manquantes » n'apparaît que s'il contient des locataires (`datesManquantesVisibles`), ni quand
        la recherche n'y trouve rien ; son écart part avec lui. Disparaît avec lui la phrase « Toutes les copropriétés concernées ont… »
        (seul cas où elle s'affichait). Pastille de l'accueil inchangée.
      - `4b7b8bba` « Dates manquantes » → « Dates / copropriétés manquantes » partout (titre, nom accessible, infobulle de la Gestion,
        commentaires, tests ; `TITRES_CATEGORIES.manquantes` seule source). À 390 px, le compteur passe sous le titre.
      Captures `.captures/vingt-pourcent/25-11-B-*.jpg`.
    · `bf206a3f` (demande d'Arno du 25/11, « faire une seule capsule rouge qui cumule le nombre d'alertes ») : sur le bouton « 20 % à restituer »
      de l'accueil Location ET sur l'entrée de la colonne de gauche de la Gestion, UNE pastille rouge vif (en haut à droite du bouton) au lieu de
      deux : total = locataires en urgence + copropriétés à compléter (recette : 2 + 4 = 6), masquée à 0 ; détail au survol (title) et pour
      les lecteurs d'écran : « 2 locataires en urgence · 4 copropriétés à compléter » (`pastilleVingt`, les deux parties toujours dites).
      Compteurs de l'écran inchangés. Captures `.captures/vingt-pourcent/25-11-C-*`.
    · `4a92d1be` (demande d'Arno du 25/11) : « En attente » → « AGO > 1 mois – En attente », « À préparer » → « AGO < 1 mois – À préparer »
      (tiret demi-cadratin, choix d'Arno pour le second titre). Titres seulement (`TITRES_CATEGORIES`) : classement inchangé, une AGO officielle
      lointaine reste dans « AGO < 1 mois – À préparer ». Le mail du lundi et l'aide ne citaient pas ces titres. Captures `25-11-D-*`.
    · `0d1a809a` (demande d'Arno du 25/11, « n'afficher la ligne "Alerte du lundi" que si elle contient un locataire, sinon elle n'est pas
      présente ») : bloc présent seulement s'il y a au moins un locataire en « Urgence » (sur les résultats filtrés en recherche), sinon absent
      avec son espace. Envoi du lundi et journal inchangés ; mode essai dans le bloc quand il est affiché ; pas de compteur au titre.
      Captures `25-11-E-*`.
    · `59000b2a` (décision d'Arno du 25/11) : `dateSortieUnique.test.ts` ignore un fichier listé puis disparu avant sa lecture (ENOENT seul,
      `lireSiPresent` ; même chose pour le `stat` de la liste) — cause : le fichier temporaire `app/lib/svv/__garde_eslint_tmp__.ts` que
      `gardeImports.test.ts` crée puis efface en parallèle. Contrôle gardé : chaque fichier sauté est vérifié ABSENT, et ils restent < 5 ;
      toute autre erreur fait échouer. `gardeImports.test.ts` inchangé. Cas inscrit (cause, correction, conduite) dans `docs/FLAKES_CONNUS.md`.
    · « Alerte restitution en retard » (demandes d'Arno du 25/11, un commit par point, NON poussés) :
      - `a3376e28` catégorie `retard` « Alerte restitution en retard », 2e place, fond rouge, À LA PLACE du bloc « Alerte du lundi » (retiré, comme
        demandé) : AGO OFFICIELLE (date provisoire exclue, même règle que les capsules) ET date limite dépassée (le lendemain de la limite).
        Absente si vide. « Urgence » = AGO + 21 j → date limite incluse ; une AGO PROJETÉE dont la limite est passée y reste, avec la mention
        orange « AGO à confirmer — saisir la date officielle » (`agoAConfirmer`) ; une date provisoire dépassée y reste avec sa mention. Recette :
        « CATEGORIES 1 » passe en retard (41 j) ; « Locataire 3 » (projetée, 34 j) reste en Urgence avec la mention.
      - `a0877bca` le mail d'alerte REMPLACE celui du lundi : dès 8 h (Paris), si le dernier envoi réussi de cette alerte date d'au moins 2 jours
        (`alerteDue(m, dernierEnvoi)`), et s'il y a au moins un locataire en retard : objet « [Alerte] 20 % à restituer en retard — N locataire(s) »,
        liste (locataire, logement, AGO officielle, date limite, jours de retard), lien ; à l'adresse Gestion du réglage. Serveur arrêté le jour
        prévu : envoi le jour suivant. SANS MIGRATION : journal = table de la 514 (colonne `lundi` = jour de l'envoi ; ces envois reconnus à leur
        objet « [Alerte] … » ; les lignes « [Urgent] … » du lundi restent et ne comptent pas dans le rythme ; un envoi par jour, index unique).
        Mode essai dans la catégorie (rubrique « Alerte par mail »). Recette : journal de la 514 VIDE à la fin du lot (aucun envoi automatique).
      - `f54002df` boutons de raccourci (accueil Location, colonne de gauche de la Gestion) : ROUGE si un locataire en retard, ORANGE si une
        urgence, sinon d'origine (`niveauBoutonVingt`) ; pastille unique = retard + urgence + copropriétés (recette 1 + 1 + 4 = 6), détail à trois
        nombres. Orange vérifié dans Chrome par permutation de la classe à l'écran (la recette n'a pas de cas « urgence sans retard »).
      Captures `.captures/vingt-pourcent/25-11-G*-*`.
    · `8f9e7243` (demande d'Arno du 25/11) : la catégorie s'appelle « AGO passée — restitution à faire » (avant : « AG passée … »), partout
      (`TITRES_CATEGORIES`, commentaires, tests) ; le mail et l'aide ne citaient pas ce titre. Règles inchangées. Captures `25-11-H-*`.
    · `5969e3dd` (demande d'Arno du 25/11) : un clic sur la capsule « AGO officielle · N » / « AGO projetée · N » d'une catégorie l'ouvre et n'en
      montre que les lignes de ce type (provisoire = projetée) ; capsule pressée (contour marqué, aria-pressed), ligne « Filtre actif : … »
      (role="status") ; compteur inchangé. Même capsule ou ailleurs sur l'en-tête : filtre retiré (l'en-tête garde son ouvrir / fermer) ; l'autre
      capsule bascule. Capsule à 0 : grisée, non cliquable (span). Filtre local à la catégorie : il suit la recherche, il est retiré quand on l'efface
      ou qu'on recharge. Clavier (Entrée / Espace) vérifié dans Chrome. Captures `25-11-I-*`.
    · `fb8b6885` (demande d'Arno du 25/11) : « Enregistrer la restitution » (après les contrôles du formulaire) ouvre la fenêtre « Confirmer la
      restitution » par-dessus : « En confirmant, vous attestez que la restitution de […] € à [Prénom NOM] a bien été effectuée le [date]. Ce locataire
      sortira du suivi des 20 % et passera dans l'historique « Restitutions faites ». » (+ « Montant retenu au titre des charges : … € » s'il est
      saisi ; pluriel pour des colocataires ; `texteConfirmationRestitution`). « Revenir » (et Échap) : saisie gardée, rien écrit ; « Confirmer la
      restitution » (rouge) enregistre comme avant, une seule fois même sur double clic (useRef). Annulation inchangée. Captures `25-11-J-*`.
    · Demandes d'Arno du 25/11 (un commit par point, NON poussés) :
      - `d5507919` le compteur de « AGO passée — restitution à faire » et de « AGO < 1 mois – À préparer » : pastille à fond VERT
        (`--color-svv-green-ink`, chiffre en surface : 5,4:1 clair, 10:1 sombre), grise à 0.
      - `0cc3ef99` boutons de raccourci (accueil Location, colonne de la Gestion) : pastille VERTE = « AGO passée » + « AGO < 1 mois »
        (`nombreAPreparer`, en locataires ; recette 1 + 2 = 3), en haut à gauche du bouton Location, à gauche de la rouge dans l'entrée de la
        Gestion ; masquée à 0 ; détail « N restitution(s) à préparer ou à faire » (title, aria-label). Pastille rouge et couleur du bouton inchangées.
      - `88764960` (retrait ACCORDÉ par Arno pour cet écran seul) : Gestion › « 20 % à restituer » (`?ecran=vingt_pourcent`) n'affiche plus le bloc
        d'en-tête de la Gestion (titre, introduction, « Rapprochement des dossiers clients », relève et boutons, alerte « relève arrêtée », copie
        Drive à reprendre) — `sansBlocVingt`, même traitement que Copropriétés (f4e736fc) ; page commençant par « ← Retour à la Gestion ». Boîte et
        autres écrans inchangés (constaté : sur la boîte en plein écran, l'en-tête était DÉJÀ masqué par `:root[data-gst-plein="1"]`, lot 5-GMAIL
        8d25f2e5 du 24/09 — rien à voir avec ce lot ; l'alerte de relève y reste). Épreuve `GestionVue.vingtPourcent.test.ts`.
      Captures `.captures/vingt-pourcent/25-11-K*-*`.
    · « Envoyer un mail » (demandes d'Arno du 25/11 ; décisions 1A, 2A, 3A ; quatre modèles validés), un commit par point, NON poussés :
      - `a1ca94a7` (retrait accordé) : plus de rubrique « Arrêté des comptes » dans le détail déplié (doublon de « Exercice clos le … »).
      - `8dfb127d` bouton « Envoyer un mail » à droite de la ligne « Locataire / Propriétaire » du détail. CÔTÉ GESTION : le module EXISTANT
        `Redaction` monté dans la ligne (`MailVingtPourcent.tsx`, comme « Nouveau message » de la fiche d'un bien : bien pré-coché, propositions
        du bien en couleurs — ancien locataire violet, propriétaire rouge, syndic rose —, saisie libre) ; « Fermer » / nouveau clic = la porte de
        l'éditeur (`fermetureDemandee`). CÔTÉ LOCATION : un lien vers `/admin/gestion?ecran=vingt_pourcent&vingtMail=<sortie>` (catégorie, ligne et
        module ouverts) — garde-fou Location (`requeteDepuisLaLocation`) INCHANGÉ. UN MAIL PAR LOCATAIRE (`refusUnLocataireParMail`) : écran (motif
        au-dessus du module) + serveur (marque `vingtPourcent: { sortieId }`, seul ajout à Redaction ; la route `envois` relit en base les adresses
        des locataires de la sortie, `mailVingtPourcentRepo.ts`, refus 422 avant file et envoi direct ; mails non marqués : inchangés).
      - `08268902` les quatre modèles (`texteModeleVingt`, `destinatairesModeleVingt`) : a syndic ; b propriétaire(s) ; c syndic + propriétaire(s)
        EN COPIE ; d un module PAR LOCATAIRE. Seule adaptation aux textes validés : l'estimation de l'AGO n'est dite que si elle est PROJETÉE.
        Sur les lignes des catégories, aucune restitution n'est enregistrée (elle ferait quitter la liste) : le modèle d y est toujours « [à compléter] ».
      - `f1e5f678` historique : le bien de la ligne part en cible EXPLICITE (`ciblesAvecLeBien`, jamais écartée par `ciblesCoherentes`) → cible
        d'envoi → rattachement confirmé à la capture → historique du bien ; personnes par leurs adresses ; copropriété par ses biens (3A) ; journal
        par la route.
      - `cfdf2faf` correctif des gardes de la Location : liste verte `ListeChoix` au lieu d'un `<select>` ; commentaire reformulé.
      Captures `.captures/vingt-pourcent/25-11-L*-*`. À noter : choisir un modèle REMPLACE le message en cours (si l'on avait déjà tapé, l'ancien
      brouillon enregistré par le module reste dans les Brouillons).
    · `a20a86f6` (demandes d'Arno du 25/11) modèles revus : plus AUCUNE phrase d'estimation de l'AGO (a, b, c) ; a et c commencent par « Nous
      sommes le cabinet CRITERIMMO, gestionnaire du lot n° [num_lot_copro, s'il est sur la fiche] situé [adresse], pour le compte de notre client
      [civilité Prénom NOM] (nos clients … , copropriétaires), copropriétaire de la résidence [copropriété] dont vous assurez le syndic de
      copropriété. » puis « Pour finaliser la restitution du solde du dépôt de garantie de son (leur) ancien locataire, nous avons besoin de la date
      de la prochaine assemblée générale ordinaire, qui approuvera les comptes de l'exercice clos le [JJ/MM/AAAA]. » (locataire jamais nommé) ; c :
      « [noms], propriétaire(s), est/sont en copie de ce mail. » avant les remerciements ; b : inchangé hors l'estimation. Civilité mise seulement
      pour une personne (M., Mme, Mlle, M. et Mme). Captures `25-11-M-*`.
    · `4d255049` (demandes d'Arno du 25/11) modèles revus encore : « nous avons besoin de CONNAÎTRE la date » ; a et c : « Nous sommes le cabinet
      CRITERIMMO, gestionnaire, pour le compte de notre client [civilité Prénom NOM], du lot n° [n°] ([bâtiment], [étage]), situé [adresse]. Notre
      client est copropriétaire dans cette résidence (dans la résidence [nom], si le NOM de la copropriété — colonne `nom`, pas le libellé — diffère
      de l'adresse, sans « Résidence » en tête), dont vous assurez le syndic de copropriété. » — l'ADRESSE UNE FOIS ; lots = num_lot_copro du bien puis
      de ses annexes rattachées non détachées (`gestion_lot_annexe`) ; bâtiment et étage de la fiche (libelleEtage, « 3e étage »), chacun s'il est
      renseigné ; sans numéro « du lot situé … ». b : plus d'adresse dans le texte (elle est dans l'objet), copropriété nommée si nom distinct.
      Objet de a, b, c : « Date de la prochaine AGO — [adresse du bien] ». Captures `25-11-N-*`.
    · `98cef2c6` (demandes d'Arno du 25/11) : a et c commencent désormais par « Nous sommes le cabinet CRITERIMMO, gestionnaire du lot n° [n°]
      ([bâtiment], [étage]) situé [adresse], pour le compte de notre client [civilité Prénom NOM], copropriétaire dans la résidence [nom] (sinon « dans
      cet immeuble »), dont vous êtes le syndic. » puis « Afin de finaliser […] au cours de laquelle seront approuvés les comptes de l'exercice clos
      le … » ; b, 2e paragraphe : « Si vous avez reçu la convocation, ou si vous connaissez la date de la prochaine assemblée générale ordinaire, … ».
      DONNÉES D'ESSAI (recette, hors dépôt) : noms des copropriétés 335-340 → « _TEST Les Tilleuls N », la 339 SANS nom (valeurs d'avant :
      `.captures/vingt-pourcent/noms-coproprietes-essai-avant-25-11.txt`, script `noms-coproprietes-essai-lisibles.sql`, script de création aligné).
      Captures `25-11-O-*`.
    · `4be4b89e` (demande d'Arno du 25/11) : « AGO < 1 mois – À préparer » = l'AGO qui compte dans les 30 prochains jours SEULEMENT (officielle ou
      projetée) ; la règle du 24/11 « officielle, même lointaine » est abandonnée : au-delà de 30 jours, « AGO > 1 mois – En attente », officielle
      comprise. Recette : « CATEGORIES 4 » (officielle à 202 j) passe en En attente ; pastille verte 3 → 2.
    · `905e0e0a` (demande d'Arno du 25/11) « x mail(s) envoyé(s) depuis cette page » : MIGRATION 515 `gestion_location_mail_vingt` (sortie, clé
      d'idempotence, modèle ; ajout seul), notée par la route `envois` après le contrôle « un mail par locataire » ; la marque `vingtPourcent` porte
      le modèle. Compte = envois `gestion_envoi.etat = 'envoye'` et partis, JAMAIS une simulation de la recette (identifiant Gmail « recette-… » :
      intercepté, pas parti, pas compté). Ligne repliée : mention discrète sous les boutons ; détail : liste (date et heure, destinataires, copies,
      modèle, « Voir dans l'historique » dès la relève). Aucun mail envoyé en recette : affichage vérifié dans Chrome par une réponse modifiée dans
      le navigateur seulement. Captures `25-11-P*-*`.
    · `a649427f` (demande d'Arno du 25/11) fiche Copropriété, composant PARTAGÉ (vaut partout) : « Fermer » et « Valider » 50 % chacun, même hauteur ;
      sous 600 px empilés pleine largeur, Valider au-dessus (colonne inversée, ordre du code inchangé). Fiche ouverte puis fermée, jamais validée.
    · `daad8340` (demande d'Arno du 25/11) le compte à rebours « J-N » de la ligne repliée en rouge du thème (#a30402 / #ff6b6b) ; « Dépassé » rouge,
      « AG dans N jours » gris, inchangés.
    · `5c3a9d50` (demande d'Arno du 25/11) « Classer ce mail » VERROUILLÉ depuis une ligne du 20 % : Redaction `classementVerrouille` (case verte inerte
      « Rattaché — adresse, lot n° … », aucune proposition, aucun bien d'après les destinataires ; absente ailleurs = inchangé) ; la route `envois`
      REPOSE le bien de la sortie (`cibleDeLaSortie`, s.lot_id) pour tout mail marqué. Traçabilité vérifiée de bout en bout (préavis → occupation →
      sortie validée lot_id figé → ligne / mails / restitution / restitutions faites par s.lot_id et s.occupation_ids) : aucune étape ne passe par
      l'adresse, le nom ou le bail en cours ; relocation sans effet. Pas de migration.
      ⚠️ À SAVOIR (vérification Chrome) : bloquer `fetch` ne suffit pas pour Redaction — l'enregistrement automatique retombe sur `navigator.sendBeacon`.
      Brouillon d'essai n° 170 (recette) écrit ainsi ; MIS À LA CORBEILLE le 25/11 sur décision d'Arno (geste normal « Supprimer le brouillon »,
      DELETE sans `definitif` : réintégrable). Désormais, à chaque vérification : `fetch` ET `navigator.sendBeacon` doublés. Captures `25-11-Q*-*`.
    · `e3de40e7` (décision d'Arno du 25/11) « Faire restitution » et son annulation écrivent AUSSI au journal du BIEN (entité `annuaire_lot`,
      bien lu sur `s.lot_id`, même transaction) ; visibles dans l'historique de la fiche du bien. Pas de migration.
    · `5ab06e63` (décision d'Arno du 25/11) le module ne propose comme locataire que le(s) locataire(s) SORTI(S) de la ligne (`suggestionsDeLaSortie`,
      Redaction `filtreSuggestions` facultatif, absent ailleurs = inchangé) : le locataire actuel du lot et les autres anciens disparaissent de tous
      les groupes ; les sortis absents sont ajoutés (« Locataire sorti »). Le serveur, lui, ne refuse pas un nouveau locataire saisi à la main.
    · `c0312cc7` (demande d'Arno du 25/11, point 1) CONVERSATION DE LA LIGNE : les fils ouverts par les mails partis du module (515 → mail capturé →
      fil), réponses comprises, tous fils mêlés, du plus ancien au plus récent ; chaque mail rendu par `MessageConversation` (la carte de la boîte
      Gestion, pas de copie), lu par la route du fil. Les réponses SUIVENT LE BIEN : la route pose la portée « Ce mail + futurs échanges »
      (`demande.rattachement = { position: 'suite' }`, appliquée après capture par `poserClassement`) ; avant, seule la réponse rattachée par adresse
      arrivait au bien. Une réponse appartient à la ligne parce qu'elle entre dans le fil par ses en-têtes (In-Reply-To/References), comme dans la
      boîte. ⚠️ Une réponse écrite comme NOUVEAU mail (sans répondre) n'entre pas dans le fil : elle n'apparaît pas dans la ligne.
    · `5a8c43c1` (point 2) ligne dépliée : « Échanges (N) » visible, module d'écriture fermé ; « Répondre / Répondre à tous / Transférer » sur
      chaque mail ouvrent le module EN RÉPONSE (même fil, classement verrouillé, « un mail par locataire » maintenu, pas de modèle). Le lien
      « Envoyer un mail » de la Location ouvre toujours le module (demande explicite).
    · `9f31e125` (point 3) ligne repliée : « N mails échangés — dernier le … » SOUS la capsule AGO (envoyés + reçus) ; remplace « x mails envoyés
      depuis cette page » (905e0e0a). Hauteur de la ligne inchangée (92 px). Captures `25-11-R*-*` (vrai fil « _TEST » 37134 + réponse simulée
      dans le navigateur seulement).
    · `2c97de46` (demande d'Arno du 25/11, second lot, point 1) RÈGLE DES CATÉGORIES : AGO le 01/09 → AGO passée du 01/09 au 19/09, Urgence du
      20/09 (AGO + 19 j, JOURS_APRES_AG_URGENCE = 19, « à partir de ») au 01/10 inclus (limite = AGO + 1 mois, `ajouterMois` : 31/01 → 28/02,
      29/02 en bissextile), Alerte dès le 02/10. CHOIX D'ARNO : AGO PROJETÉE (ou provisoire) dépassée → Alerte aussi (avant : Urgence), mention
      « AGO à confirmer » gardée ; le mail d'alerte dit « AGO projetée (à confirmer) ». Recette : « _TEST ARRETE COMPTES … Locataire 3 » passe en Alerte.
    · `46526614` (point 2) les échanges suivent la SORTIE dans toutes les catégories et jusque dans « Restitutions faites » (mention + conversation
      en lecture, sans « Répondre »).
    · `c44bc880` (point 3) niveau 2 : « Échanges (0) — Aucun échange pour l'instant ». Les 3 niveaux : 1 ligne repliée, 2 détail + échanges
      (module fermé), 3 module (« Envoyer un mail » / « Répondre »). Objet d'une réponse : « Re: » comme la boîte Gestion (Arno a écrit « RE : »).
    · Point 4 (mention sous la capsule AGO) : déjà livré en `9f31e125`, rien de plus.
    · POINT 5 — CHOIX D'ARNO (a) (25/11) : DEUX LOCATAIRES D'ESSAI CRÉÉS EN RECETTE (svav_recette seulement), sans commande de suppression, sans
      lever aucun verrou, AUCUN mail envoyé. Script (non commité) `.captures/vingt-pourcent/creer-locataires-conversation-test.ts` (refuse une autre
      base, refuse une 2e passe) ; compte rendu `.captures/vingt-pourcent/creation-locataires-conversation-25-11.txt`. Aucun code changé.
      🔴 DONNÉES _TEST CRÉÉES (recette, le 25/11/2026, signées « essai _TEST (25/11/2026) ») :
        - syndic n° 54 « _TEST Syndic Conversation » <a.jorel+syndic@sansvisavis.com>, rattaché aux deux copropriétés ;
        - A : copropriété 341 « _TEST Résidence Conversation A » (41 rue _TEST CONVERSATION 20 POURCENT, arrêté 30/06, AGO officielle 15/11/2026),
          propriétaire 329 « _TEST Propriétaire » <a.jorel+proprio@…>, lot 476 (`app-test-conv-20-lot-A`), locataire 556 « _TEST CONVERSATION
          20 POURCENT A » <a.jorel+locataire@…>, occupation 583 (sortie 15/03/2026), sortie validée 13 (retenue 20 %) → « AGO passée » ;
        - B : copropriété 342 « _TEST Résidence Conversation B » (42 rue …, AGO officielle 31/10/2026), propriétaire 330, lot 477
          (`app-test-conv-20-lot-B`), locataire 557, occupation 584, sortie validée 14 → « Urgence » ;
        - par locataire, 3 fils (A : 37195-37197 ; B : 37198-37200), 7 mails (4 envoyés, 3 reçus ; Message-ID `<essai-test-conv-20-…@criterimmo.fr>`,
          In-Reply-To / References chaînés), chacun rattaché CONFIRMÉ au lot, période « Ce mail + futurs échanges » par fil ; 4 envois par locataire
          (`gestion_envoi`, cle `essai-test-conv-20-…`, état envoye, jamais en file) notés au module (515, modèles syndic / proprietaire / locataire /
          libre) ; une pièce PDF factice (709 octets, stockage LOCAL MinIO) sur la réponse du syndic (mails 58434 et 58441).
      🔴 LES RETIRER, PAR LES GESTES NORMAUX (jamais une suppression) : ① sur chaque ligne « _TEST CONVERSATION 20 POURCENT A/B » de « 20 % à
      restituer » : « Faire restitution » (elle passe dans « Restitutions faites ») ; ② dans la fiche de chaque bien (lots 476, 477) : « Sortir du
      suivi » sur chacun des 7 mails (restaurable) ; ③ dans la boîte Gestion, les 6 conversations (objets « Date de la prochaine AGO — 41/42 rue
      _TEST CONVERSATION… », « Restitution du solde de votre dépôt de garantie — … ») : mise à la corbeille. Les fiches (copropriétés, syndic,
      propriétaires, lots, locataires) restent, marquées « _TEST ».
      Vérifié dans Chrome (ordinateur et 390 px, clair et sombre) : niveau 1 « 7 mails échangés — dernier le 23/11/2026 » sous la capsule AGO (A en
      AGO passée, B en Urgence, hauteur 92 px) ; niveau 2 « Échanges (7) », PDF visible, module fermé ; niveau 3 « Répondre » : même fil, destinataire
      prérempli (syndic, locataire), « Re: … », classement verrouillé — « Envoyer » jamais cliqué ; aucun brouillon. Captures `25-11-T-*`.
    · 21h14 (Arno : « Il n'y a toujours aucun locataire avec des échanges de mails ») — PREUVE : le serveur de localhost:3000 (next-server, pid 89178,
      lancé par `npm run recette`) a ses DEUX connexions PostgreSQL sur `svav_recette` (pg_stat_activity, ports clients du processus) ; les scripts
      écrivent dans `svav_recette` (garde current_database). Après rechargement complet, A et B s'affichaient bien (A en AGO passée, B en Urgence,
      « 7 mails échangés »). Si Arno ne les voit pas, il regarde une autre adresse (tunnel, autre poste, production) ou une page non rechargée.
    · `e7817637` (rappel d'Arno : « tout bloc locataire qui inclut des échanges mails doit apparaître dans le bloc original […] ») « Dates /
      copropriétés manquantes » : « N mails échangés » sur le bloc (colonne de droite), conversation du locataire déplié avec « Répondre » (même
      module, même fil). Sans mail : bloc inchangé.
    · JEU D'ESSAI COMPLET « _TEST JEU 20 POURCENT » (recette, 25/11/2026 vers 21h30, signé « essai _TEST JEU (25/11/2026) » ; choix (a) : aucune
      suppression, aucun verrou levé, AUCUN mail envoyé). Script (non commité) `.captures/vingt-pourcent/creer-jeu-essai-20-pourcent.ts`, compte
      rendu `creation-jeu-essai-25-11.txt`. Sortie de tous : 01/03/2026, arrêté 30/06 (exercice clos le 30/06/2026), syndic n° 54 commun,
      un « _TEST Propriétaire » <a.jorel+proprio@…> par bien, locataire <a.jorel+locataire@…>, adresses « 51 à 63 rue _TEST JEU 20 POURCENT » :
        - sortie 15 « Dates manquantes sans copropriété » (lot 478, aucune copropriété) — 4 mails (modèles b, d) ;
        - sortie 16 « Dates manquantes copropriété sans date » (lot 479, copropriété 343 sans AGO ni arrêté) — 0 mail ;
        - sortie 17 « Alerte officielle » (lot 480, copro 344, AGO 20/09/2025 et 20/09/2026) — 8 mails (a avec PDF, c, d) ⚠️ un de plus que
          le maximum demandé (7) ; ne se supprime pas ;
        - sortie 18 « Alerte projetée » (lot 481, copro 345, AGO 20/09/2025 → projetée 20/09/2026) — 0 mail ;
        - sortie 19 « Urgence officielle » (lot 482, copro 346, AGO 01/11/2025 et 01/11/2026) — 0 mail ;
        - sortie 20 « Urgence projetée » (lot 483, copro 347, AGO 01/11/2025 → 01/11/2026) — 2 mails (a) ;
        - sortie 21 « AGO passée officielle » (lot 484, copro 348, AGO 15/11/2025 et 15/11/2026) — 4 mails (b, d) ;
        - sortie 22 « AGO passée projetée » (lot 485, copro 349, AGO 15/11/2025 → 15/11/2026) — 0 mail ;
        - sortie 23 « À préparer officielle » (lot 486, copro 350, AGO 10/12/2025 et 10/12/2026) — 0 mail ;
        - sortie 24 « À préparer projetée » (lot 487, copro 351, AGO 10/12/2025 → 10/12/2026) — 3 mails (c) ;
        - sortie 25 « En attente officielle » (lot 488, copro 352, AGO 20/03/2026 et 20/03/2027) — 6 mails (a, b, d) ;
        - sortie 26 « En attente projetée » (lot 489, copro 353, AGO 20/03/2026 → 20/03/2027) — 0 mail ;
        - sortie 27 « Restitution faite » (lot 490, copro 354, AGO 05/10/2025 et 05/10/2026) — 4 mails (a avec PDF, d) ; restitution n° 3
          enregistrée par `enregistrerRestitution` (le chemin de « Faire restitution » : 284,00 € restitués, 36,00 € retenus, journal locataire + bien).
      Les catégories suivent les DATES : le jeu glissera avec les jours (ex. « AGO passée » devient « Urgence » le 04/12/2026).
      🔴 RETRAIT, PAR LES GESTES NORMAUX (jamais une suppression) : « Faire restitution » sur chaque ligne « _TEST JEU 20 POURCENT … » (la ligne
      passe dans « Restitutions faites ») ; « Sortir du suivi » sur chaque mail dans la fiche du bien (lots 478-490) ; mise à la corbeille des
      conversations dans la boîte Gestion (objets « Date de la prochaine AGO — 5x rue _TEST JEU 20 POURCENT … », « Restitution du solde de votre
      dépôt de garantie — … »). Les fiches restent, marquées « _TEST ».
      Contrôle à l'écran (localhost:3000, rechargement complet, ordinateur et 390 px, clair et sombre) : chaque catégorie contient les locataires
      attendus ; capsules = compteurs (Alerte 2+2, Urgence 2+1, AGO passée 3+1, À préparer 1+2, En attente 2+5) ; pastilles de l'accueil Location :
      rouge 13 (4 + 3 + 6), verte 7 (4 + 3) ; niveau 1 « N mails échangés » sous la capsule sur chaque ligne à mails ; niveau 2 conversation visible
      (dont « Dates manquantes » et « Restitutions faites ») ; niveau 3 « Répondre » prérempli — « Envoyer » jamais cliqué, aucun brouillon.
      Captures `25-11-U-*`.
    · Demande d'Arno du 25/11, 21h24 (trois commits, tout dans `EchangesVingt.tsx`, PROPRE à l'écran ; la boîte Gestion ne change pas) :
      `3251b835` « Échanges (N) » du plus RÉCENT au plus ancien (plusRecentDabord à l'affichage ; fusion chronologique gardée ; mails pas encore
      capturés en tête ; bandeau « Envoyé depuis cette page » au-dessus de son mail) — lignes, « Dates manquantes », « Restitutions faites » ;
      `129d9e81` l'ŒIL des pièces jointes : la carte PiecesJointes (partagée) l'affiche dès qu'on lui passe onVisualiser — la boîte Gestion le
      passait déjà (œil déjà présent, RIEN ajouté là-bas), les échanges non ; il ouvre la liseuse habituelle ApercuFichierDrive (source « piece »,
      Précédent / Suivant entre les pièces de la conversation, sans « Ranger dans le Drive ») ; `c1cf0891` mails FERMÉS par défaut (plus
      d'ouverture auto du dernier sur cet écran), l'en-tête de la carte (bouton pleine largeur, inchangé) ouvre / referme d'un clic, « Répondre »
      et « ⋮ » à côté n'ouvrent rien, plusieurs ouverts possibles. Vérifié dans Chrome sur « _TEST JEU 20 POURCENT Alerte officielle » (8 mails,
      PDF factice affiché dans la liseuse), ordinateur et 390 px, clair et sombre. Captures `25-11-V-*`.
      ⚠️ Brouillons 171 (21:29) et 172 (21:30) en recette, « nouveau », auteur Arnaud Jorel (le compte de la session), destinataires
      a.jorel+syndic / +proprio, objet « Date de la prochaine AGO — 58 rue _TEST JEU … » : PAS écrits par les vérifications (aucune action Chrome
      entre 21:23 et 21:33) — très probablement les essais d'Arno ; laissés tels quels.
    · 21h34 — JEU D'ESSAI RÉALISTE (dérogation voulue par Arno à « _TEST » dans les noms AFFICHÉS ; recette seulement ; aucune suppression, aucun
      verrou levé, AUCUN mail envoyé ; aucun code changé). Script (non commité) `.captures/vingt-pourcent/creer-jeu-realiste-20-pourcent.ts`, compte
      rendu `creation-jeu-realiste-25-11.txt`. 🔴 MARQUE INTERNE (jamais affichée) : identifiants `app-exemple-20-…` (lots 491-503, locataires,
      propriétaires, occupations), clés `…#exemple-20`, Message-ID `<exemple-20-…@criterimmo.fr>`, envois `exemple-20-…` (15). Aucune note interne
      non affichée n'existe (les champs « note » des fiches s'affichent) : la marque n'est donc que dans ces clés et ici. Signé « Gestion locative ».
      Syndics inventés (4) : Cabinet Martel Gestion (Mme Laurence Petit, a.jorel+syndic-martel@), Syndic Duval & Associés (M. Olivier Fabre,
      +syndic-duval@), Agence Rivière Copropriétés (Mme Nathalie Roussel, +syndic-riviere@), Lemoine Immobilier Syndic (M. Bertrand Caron,
      +syndic-lemoine@). Propriétaires a.jorel+proprio-<nom>@, locataires a.jorel+locataire-<nom>@sansvisavis.com.
        - sortie 28 Camille DURAND, 14 rue Jean Jaurès 92800 Puteaux (bien sans copropriété) → Dates manquantes — 4 mails
        - sortie 29 Thomas BERNARD, 7 allée des Glycines 92400 Courbevoie (copropriété sans dates, Duval) → Dates manquantes — 0
        - sortie 30 Julie MOREAU, 22 rue Charles Lorilleux 92800 Puteaux, Résidence Les Marronniers (Martel), AGO 20/09/2026 → Alerte — 7 (PDF)
        - sortie 31 Nicolas LEFORT, 48 rue de Villiers 92200 Neuilly-sur-Seine (Duval), AGO projetée sept. 2026 → Alerte — 0
        - sortie 32 Émilie ROUSSEAU, 15 rue Cartault 92800 Puteaux (Martel), AGO 01/11/2026 → Urgence — 0
        - sortie 33 Antoine MERCIER, 9 rue Lauriston 75016 Paris, Résidence du Parc Lauriston (Rivière), projetée nov. 2026 → Urgence — 2
        - sortie 34 Claire DUMONT, 31 boulevard Richard Wallace 92800 Puteaux, Résidence Les Jardins de Wallace (Lemoine), AGO 15/11/2026 → AGO passée — 4
        - sortie 35 Julien FAURE, 5 rue Madeleine Michelis 92200 Neuilly-sur-Seine (Duval), projetée nov. 2026 → AGO passée — 0
        - sortie 36 Sarah BENOÎT, 63 rue de la Convention 75015 Paris, Résidence Convention (Rivière), AGO 10/12/2026 → À préparer — 0
        - sortie 37 Maxime GAUTHIER, 18 rue de Bezons 92400 Courbevoie (Lemoine), projetée déc. 2026 → À préparer — 3
        - sortie 38 Léa FONTAINE, 3 rue Voltaire 92800 Puteaux, Résidence Voltaire (Martel), AGO 20/03/2027 → En attente — 6 (PDF)
        - sortie 39 Hugo BARBIER, 40 avenue Charles de Gaulle 92200 Neuilly-sur-Seine (Duval), projetée mars 2027 → En attente — 0
        - sortie 40 Manon LACROIX, 11 rue de l’Abreuvoir 92400 Courbevoie, Résidence Les Acacias (Rivière) → Restitutions faites (restitution n° 4,
          263,90 € restitués / 36,10 € retenus, par enregistrerRestitution) — 4 (PDF)
      Défauts connus (les mails ne se modifient pas) : « l’assemblée générale ordinaire de Résidence Les Marronniers » (article manquant dans les
      réponses de syndic que j'ai rédigées) ; certaines AGO tombent un dimanche ; les annexes (lots 45, 112, 61) sont citées dans les mails
      mais ne sont pas créées comme biens annexes (l'aperçu des modèles ne cite que le lot principal).
      Retrait plus tard : mêmes gestes normaux que les jeux précédents (« Faire restitution », « Sortir du suivi », corbeille de la boîte Gestion).
    · SORT DE L'ANCIEN JEU (« _TEST JEU 20 POURCENT … », « _TEST CONVERSATION 20 POURCENT A/B ») : RIEN FAIT, question de choix pour Arno. Une
      ligne ne quitte l'écran que si ① une restitution est enregistrée (« Faire restitution » → elle reste visible dans « Restitutions faites ») ou
      ② une occupation de la sortie n'est plus « sortie » (« Annuler la sortie » : ne supprime rien, mais remet le faux locataire OCCUPANT du lot,
      visible ailleurs dans la Location). Aucun autre geste sans suppression. Brouillons 171-172 non touchés.
      Vérifié dans Chrome (localhost:3000, rechargement complet, ordinateur et 390 px, clair et sombre) : les 13 aux bonnes catégories, capsules =
      compteurs ; 3 mails relus en entier (syndic Moreau, propriétaire Girard, locataire Durand), aperçu du modèle « Syndic » sur Benoît, convocation
      PDF lisible dans la liseuse ; aucun « _TEST / JEU / essai / exemple » dans ces textes. Aucun brouillon. Captures `25-11-W-*`.
    · Demande d'Arno du 25/11, 22h06 (UN COMMIT PAR POINT ; le point 5 est commité AVANT le point 4, qui s'en sert) :
      `887aec04` (1) MONTANT DES 20 % : migration 516 (ajout seul, dernière ligne fait foi, origine calcule / saisi) ; calcul = 20 % du dépôt de garantie
      des conditions d'entrée (centimes, `gestion_location_conditions_entree`), arrondi au centime ; « Valider la sortie » : champ prérempli modifiable,
      obligatoire si case cochée, écrit après la sortie, dit au récapitulatif / résultat / journal du bien ; suit : détail de la ligne, fenêtre de
      restitution, « Restitutions faites », journal de la restitution ; sorties existantes : calcul à la lecture, sinon « Montant des 20 % à saisir » +
      saisie sur la ligne (action « montant-20-saisi »).
      `898e8043` (2) le détail encadré : Date de sortie / Exercice / Dernière AGO / Montant retenu (20 %), fond teinté (color-mix de l'encre du thème).
      `7fdc82f4` (3) onglet « Restitution des 20 % » des Paramètres Location (migration 517) : liste VIDE en recette (rien repris d'ADHOC / MONGA).
      `0fcd88d3` (5) modèles de mail (locataire, partenaire) : texte d'Arno ; NOM de famille tiré de « NOM Prénom » (mots en majuscules) ; civilité
      inconnue → « Madame, Monsieur » (les vraies fiches locataires n'ont presque jamais de civilité ni de prénom : 517 / 521 en « NOM Prénom » en recette).
      `b50ea980` (4) fenêtre « Faire restitution » (migration 518) : 20 % / restitué préremplis, différence, MOTIF obligatoire, cases locataires (cochées)
      et partenaires (décochées), un mail par destinataire via `/api/admin/gestion/envois` (marque `vingtPourcent`, modèles restitution_*), récapitulatif,
      l'attestation d'avant gardée, « Renvoyer » ; titre « Restitution faite — … » gardé ; l'ancien champ « Montant retenu au titre des charges » est
      remplacé par la différence + son motif. Vérifié sur BENOÎT Sarah (400 / 370 / « régularisation de charges »), RIEN confirmé ni envoyé.
      Données d'essai : civilité posée sur les 13 locataires « exemple-20 » (UPDATE de mes fiches d'essai) pour « Bonjour Madame BENOÎT ».
      ⚠️ Brouillon 173 (21:45, « nouveau », sans objet, a.jorel+syndic-duval@) : pas de mes vérifications (le seul module ouvert était sur BENOÎT,
      cabinet Rivière) — très probablement un essai d'Arno ; laissé tel quel. ⚠️ Écart de règle signalé : une commande `git stash list` a été lancée
      par erreur dans ce lot (lecture seule, sortie ignorée) — interdite par la consigne, à ne pas refaire. Captures `25-11-X*-*`.
    · Demande d'Arno du 25/11, 22h51 (UN COMMIT PAR POINT ; ordre des commits : 4, 2, 3, 1 — le point 3 sur l'ancienne carte, puis le point 1 la remplace) :
      `22ffbff6` (4) « Valider la sortie » : le champ « Montant des 20 % retenus (€) » sur toute la largeur de la colonne (le bloc s'étire, le champ perd la borne de
      22rem de `.pvs-champ input`) ; mesuré sur « _TEST PREAVIS VALIDE SORTIE NON VALIDEE » : 508 px = colonne à l'ordinateur, 354 px = colonne à 390 px. Rien validé.
      `c4fb2def` (2) mails de la fenêtre « Faire restitution » dans les échanges. CONSTAT : le chemin existait déjà (b50ea980 : marque vingtPourcent de la sortie,
      modèles restitution_locataire / restitution_partenaire admis par la 518 — contrainte vérifiée en recette —, noté par la route, classé sur le bien, « Ce mail +
      futurs échanges » : les réponses suivent le fil, comptées). CHANGÉ : le bandeau « Envoyé depuis cette page — Locataire — restitution du solde validée » /
      « … — Partenaire — restitution du solde validée » (avant « Restitution des 20 % — mail au locataire / au partenaire »). ⚠️ En recette, AUCUN mail n'est encore
      parti de cette fenêtre (aucune restitution validée par elle ; celle de LACROIX vient du jeu d'essai, son mail du 21/11 porte le modèle « locataire » du module,
      bandeau « Locataire — restitution du solde effectuée ») : vu par les TESTS seulement.
      `335c8e47` (3) « Restitutions faites » : « Restituée le » retirée (doublon, accord d'Arno), remplacée par « 20 % retenus à la sortie » (toujours dite, « non
      renseigné » sans montant) ; la date sous « Restitution validée le » ; « Retenu au titre des charges » → « Montant retenu », suivi de « Motif » (avant « Motif de la
      différence »). 🔴 COMMENTAIRE DU JEU D'ESSAI LAISSÉ : « Virement effectué le 21/11/2026 » (restitution 4, LACROIX) — la table des restitutions est en ajout seul
      (513, tout UPDATE refusé par déclencheur) ; seule voie sans lever le verrou : « Annuler » puis refaire la restitution sans commentaire (non fait, à décider).
      `adcdc858` (1) « Restitutions faites » au format des catégories : bloc de trois lignes repliable (adresse / NOM Prénom / « Restitution validée le … — … restitués » ;
      capsule AGO, « N mails échangés », « Fiche copropriété » — ajouté sur ces lignes) ; déplié : encadré habituel (Copropriété si utile, Date de sortie, Exercice,
      Dernière AGO, 20 % retenus à la sortie), coordonnées, encadré « Restitution » (validée le, restitué, retenu, motif, enregistrée par, commentaire s'il existe),
      « Échanges (N) » en lecture, « Annuler » (même confirmation, même geste). Lecture : la sortie de chaque restitution relue comme une ligne (`RestitutionFaite.ligne`),
      hors catégories, hors « Dates manquantes », hors pastilles.
      ⚠️ CONSTAT : « 20 % retenus à la sortie » = « non renseigné » pour LACROIX et « _TEST JEU 20 POURCENT Restitution faite » (ni dépôt dans les conditions d'entrée,
      ni montant 516) ; rien n'est déduit des autres montants. Captures `25-11-Y4-*` (sortie), `25-11-Y3-*` (point 3), `25-11-Y1-*` (point 1, replié / déplié).
    · Demandes d'Arno du 25/11, 23h12 / 23h13 / 23h15 (UN COMMIT PAR POINT) :
      `a3c73098` (1) 🔴 PANNE BLOQUANTE « je n'arrive pas à valider une sortie de locataire ; j'ai bien instruit le champ des 20 % mais […] il n'en tient pas compte ».
      Reproduite au Chrome (préavis de test, dépôt inconnu, « 1200 » tapé → « Saisissez le montant des 20 % retenus… »). CAUSE : la route /api/admin/location recopiait
      le corps champ par champ dans la demande de validation et 887aec04 n'y avait jamais ajouté `montantVingt` (le serveur le recevait vide) ; MÊME PANNE pour
      `phraseProprietaire` (fc7830e2 : le texte modifié des propriétaires était perdu, le calculé partait). 22ffbff6 hors de cause (style seul). Correctif : la demande
      est construite par `demandeValidationDuCorps` (validationSortieRepo.ts) + GARDE (chaque champ du type DemandeValidation doit en sortir) ; règle pure partagée
      fenêtre / serveur `verifierMontantVingt` (« 1200 », « 1200,00 », « 1 200,50 », « 1200.5 », « 1 200 € » ; vide / nul / négatif / illisible : motif dédié) ; refus SOUS
      le champ, champ centré à l'écran et focalisé. Les tests de la fenêtre (PreavisAccueil.test.tsx) ont désormais un dépôt connu par défaut (`DEPOT_CONNU`).
      `3ba3ad33` (2) date d'arrêté en toutes lettres À L'ÉCRAN (`arreteEnLettres` : « 1er MARS », « 30 JUIN », « 31 DÉCEMBRE », accents) : composant ArreteComptes (fenêtre
      de sortie, fiche Copropriété), récapitulatif, message vert de la fiche ; insécable entre jour et mois. GARDÉS en chiffres : journal, data-arrete-valeur, dates avec
      année, et les MAILS (restitution partenaire « 1er mars » ; bloc « Retenue de 20 % » du mail partenaires de la sortie « 31/12 »).
      `2a702d3b` (3) « Date de sortie effective » PROPOSÉE (bord orange, « Date proposée — à valider ») ; « Valider cette date » à droite → « ✓ Date validée » (vert) ;
      modifier la date fait tomber la validation ; récapitulatif et confirmation refusés sans validation (« Validez la date de sortie (bouton à droite) avant de
      continuer. » sous le champ) ; 390 px : bouton sous le champ, pleine largeur. Seule la fenêtre « Valider la sortie » préremplit cette date (sortie unique ou groupée) ;
      « Déclarer la sortie » et « Enregistrer un départ » partent vides, inchangés. Refus sous les champs en rouge.
      Captures `.captures/sortie-montant/` (01 avant, 02-03 montant, 04-06 arrêté, 07-10 date).
    · Demande d'Arno du 25/11, 23h42 (UN commit) — `ba382337` : fenêtre « Faire restitution » : « Commentaire (facultatif) » → « Note interne (facultatif) — non envoyée
      aux tiers » + aide « Visible uniquement dans le détail de la restitution (catégorie « Restitutions faites ») et dans l'historique du bien. » ; « Date de restitution * »
      → « Date de validation de la restitution * » (et ses refus) ; « Restitutions faites » : « COMMENTAIRE » → « NOTE INTERNE ». CONSTAT : la note est enregistrée avec la
      restitution, lue dans « Restitutions faites » et au journal (locataires + bien, historique de la fiche du bien) ; AUCUN mail ne la reçoit. ÉCART CORRIGÉ : « Date de
      validation : … » du mail au partenaire prenait la date du JOUR, elle prend la date SAISIE (✅ accepté par Arno). Captures `.captures/restitution-note/`.
    · Demandes d'Arno du 25/11, 23h52 (un commit par point) :
      `aee3c35b` (1) PANNE DE LA RECHERCHE — reproduite (adresse …&vingtMail=35, FAURE Julien) : à « l », la ligne 35 réapparaissait, rouvrait son module d'écriture et
      prenait le curseur. CAUSE : le n° vingtMail (posé par « Envoyer un mail » depuis la Location) restait en mémoire et dans l'adresse ; chaque réapparition de la
      ligne le relisait. CORRECTIF : le n° sert UNE fois (`consommerMailInitial`), puis il est oublié et retiré de l'adresse (replaceState) ; ligne introuvable : oublié
      aussi. Frappe, effacement, croix, rechargement n'ouvrent plus rien ; champ vide = catégories fermées. Un brouillon commencé dans le module est enregistré par
      Redaction (Brouillons de la Gestion) mais n'est pas rouvert sur la ligne.
      `d5de05b4` (2) GARDE `restitutionVirementTexte.test.ts` (aucun texte du code n'affirme un virement effectué ; seule « la demande de virement a été transmise à notre
      service comptabilité ») + RECETTE : restitutions d'essai 4 (LACROIX, « Virement effectué le 21/11/2026 ») et 3 (_TEST JEU, « Virement _TEST (jeu d'essai) »)
      ANNULÉES (5, 7) puis REFAITES par la fenêtre (6, 8) : date 21/11/2026, mêmes montants, motif « Retenue au titre de la régularisation des charges » (exigé par la
      fenêtre), SANS note, toutes cases décochées ; montants 20 % enregistrés (280 / 320, « saisi ») ; AUCUN envoi (83 / file 33 / mails module 38 inchangés). Les
      lignes de journal du 25/11 « Virement … » restent (journal en ajout seul). Scripts de jeu d'essai (.captures) corrigés.
      SIGNALÉS, non modifiés : modèle « Locataire — restitution du solde effectuée » (« nous vous confirmons la restitution du solde le … ») ; mails d'essai déjà
      envoyés avec ce modèle et réponse d'essai « j'ai bien reçu le virement » (historique inaltérable) ; « Enregistrée par » de « Restitutions faites » affiche
      l'adresse e-mail du compte (pas « Prénom NOM ») → ✅ corrigé le 26/11 (`d1d501cd`). Captures `.captures/recherche-vingt/`.
    · Correction validée par Arno le 26/11 — `d1d501cd` : « Enregistrée par » de « Restitutions faites » = « Arnaud JOREL, le 26/11/2026 à 00h02 » (compte lu par
      saisie_par, sinon par l'identifiant écrit en libellé ; introuvable : le libellé, adresse mail en dernier recours ; rien réécrit en base). Historique de la fiche
      du bien : déjà « Arnaud Jorel » (par auteur_id), rien changé. CONSTAT : la trace de la fiche du LOCATAIRE ne liste pas les restitutions (journal du dossier,
      non lu par `historiqueFiche('locataire')`) — signalé → ✅ décidé et fait le 26/11 (`c7ed7867`). Captures `.captures/enregistree-par/`.
    · Décision d'Arno du 26/11 — `c7ed7867` : les restitutions dans l'historique de la fiche du LOCATAIRE (ModaleFicheLocataire › BlocTraceFiche). CAUSE : lignes
      du dossier (entité « annuaire ») écrites sans « sujet » et sans verrou de champ → écartées par le filtre. `historiqueFiche('locataire')` ajoute les actions
      location_restitution_20_faite / _annulee (même journal que le bien, rien copié) ; montants lus sur la restitution nommée (`restitutionHistorique.ts`, pur).
      Rendu : « Restitution des 20 % validée le … — X restitués sur Y retenus (différence Z : motif) » + « par Prénom NOM, le … à HHhMM » + « Annulée le … par … »
      dessous ; ligne d'annulation à sa place (texte du bien). INCHANGÉS : autres lignes, historique du bien, filtreFiche (conflit), « Dernière modification ».
      Vu par un banc (vrai composant monté dans une page de la recette, données réelles) : LACROIX n'est dans aucune ligne de « Suivi du mois ». Captures
      `.captures/historique-locataire/`.
    · `418e54e6` — 513 et 514 inscrites au registre de la recette (voir « Migrations »).
    · `ed1b0b45` — « depuis Gestion › Copropriétés, « _TEST ARRETE COMPTES 20 POURCENT 2 » ouvre une fiche vide » : CAUSE = données d'essai
      mal formées (le NOM écrit dans `libelle`, qui porte l'immeuble dont `cle_immeuble` est la forme normalisée ; la liste ouvre la fiche par
      ce texte). Corrigé en RECETTE pour les 9 copropriétés d'essai (310-312, 335-340 : `nom` ← nom, `libelle` ← immeuble ;
      `.captures/vingt-pourcent/correction-libelle-coproprietes-essai.sql`) et dans le script de création des données « _TEST 20 POURCENT
      CATEGORIES ». Aucun code modifié ; épreuve de forme dans `coproprieteRepo.test.ts`. Conséquence : l'écran « 20 % » affiche pour elles
      l'adresse de l'immeuble comme nom de copropriété (il lit `libelle`, comme pour les vraies copropriétés).
    · Captures 147-151.
  - Captures : `.captures/vingt-pourcent/` (40-49). Fiches ouvertes et saisies faites puis abandonnées (« Fermer » / « Annuler ») : aucune AG,
    aucune copropriété, aucune sortie, aucun mail écrits (vérifié en base).
- **Données d'essai en recette** (23/11, suite) : « _TEST SORTIE CREATION COPRO » — bien 467 (64 avenue des Bergères, Puteaux — VRAIE
  adresse officielle, choisie libre de tout bien et de toute copropriété en recette), locataire, occupation 574, préavis 23 en cours ;
  copropriété **313** créée par la fiche depuis la sortie (nom « _TEST SORTIE CREATION COPRO », alerte de parcelle vue, arrêté 31/12 saisi
  depuis la sortie, journal 46823) ; biens 468 (préavis 24 en cours, sans copropriété) et 469 (sortie validée avec 20 % le 05/11/2026, sans
  copropriété). Aucune sortie validée pendant les essais, aucun mail.
- **Données d'essai en recette** (23/11) : « _TEST ARRETE COMPTES 20 POURCENT 1 / 2 / 3 » — copropriétés 310 / 311 / 312, biens 464-466,
  locataires 1-3, occupations 571-573 (sorties validées avec 20 %) ; 310 : AGO 25/03/2026 + arrêté 31/12 saisi à l'écran (journal 46821) ;
  311 : ni AGO ni arrêté ; 312 : AGO 22/09/2020, sans arrêté (restitution en retard). Pastille de l'accueil Location : 2.
- **Données d'essai en recette** (21/11) : « _TEST PREAVIS GROUPE » (bien 463, code postal 00000, colocataires A / B =
  locataires 542 / 543, occupations 569 / 570, bail 552) ; préavis d'essai 17 → 22 tous annulés ou remplacés (journal
  46811-46820), aucun ouvert. Compte d'essai de recette `essai.preavis@exemple.test` (id 10) : DÉSACTIVÉ.
- **Données d'essai en recette** (20/11) : syndics 49 « _TEST SYNDIC CONTACTS » (contacts 81-86), 50 « … BIS », 51
  « _TEST SYNDIC CREE DEPUIS COPRO », 52 « _TEST SYNDIC APRES RETRAIT » ; copropriété 297 « 12 rue _TEST Syndic Contacts »
  (rattachée au 49, sans contact) ; syndic 53 et compromis 342 « _TEST ADRESSE 510 » (vendeur 3, acquéreur 4) ;
  « _TEST PREAVIS VALIDE SORTIE NON VALIDEE » (locataire 539, bien 460, occupation 566,
  préavis 16). Antérieures : « _TEST DEUX ADRESSES », « _TEST MANDAT » 323-325, 327, « _TEST NON SAUVEGARDE PROPRIETAIRE » 328,
  biens 453-456.
- **Captures livrées** (20/11) : `.captures/syndic-copro/`, `.captures/gestion-coproprietes/`, `.captures/regle-preavis/`,
  `.captures/locataire-ineo/`, `.captures/locataire-fathi/` (et les dossiers des lots adresse).

### 🔴 Corrections de PRODUCTION du 20/11/2026 (accord écrit d'Arno, script validé, données seulement, aucune règle changée)
Deux sorties recopiées de WIPPIMMO (import du 20/10/2026) annulées en production, locataires toujours dans les lieux.
Méthode : SQL en UNE transaction par `ssh svav-prod` + psql (essai en lecture seule d'abord, puis gardes, écriture,
vérification, COMMIT seulement si tout est conforme), lancé par Arno ; jamais le code de la recette contre la prod.
- **INEO RAIL chez GBS Services** (fiche 250, occupation 262, bail 211, bien 133, 18 rue Pierre Curie, Puteaux) :
  sortie du 02/11/2026 → vide, bail en cours ; journal **n° 52958** « location_sortie_annulee ». Fichiers :
  `.captures/locataire-ineo/`.
- **EMMAIMA Fathi** (fiche 191, occupation 202, bail 490, bien 321, 4 Square Léon Blum, Puteaux) : remise occupante
  « de force », sortie du 30/11/2026 → vide, bail en cours ; journal **n° 52959**. Fichiers : `.captures/locataire-fathi/`.
- 🔴 **NE PAS lancer `npm run gestion:annuaire:importer` sur la production avant la mise en production de `609b7aa2` et
  `f93bf189`** : l'import actuel réécrit la sortie d'un bail importé et défairait les deux corrections.
  ⏩ **Levé le 20/11 au soir** : les deux commits sont en production (`351f04de`).
- 🔴 **Arno doit retirer ces deux dates de sortie dans WIPPIMMO** (INEO RAIL 02/11/2026, EMMAIMA Fathi 30/11/2026).
- Les 6 locataires réellement partis (ROUSSEL, FAUGERE, POYET, JONQUEUR, POUPOT, PLACE et MUNEKATA) : laissés « anciens ».

**Points ouverts / à valider par Arno :**
- ✅ Restitution 4 (LACROIX, jeu d'essai) : commentaire « Virement effectué le 21/11/2026 » LAISSÉ tel quel (décision d'Arno du 25/11, 23h12 : ni annulation, ni nouvelle restitution).
- « 20 % retenus à la sortie » = « non renseigné » pour les restitutions d'essai (aucun dépôt ni montant saisi) ; aucune saisie proposée dans « Restitutions faites ».
- 🔴 **AG « à venir » dans la fiche Copropriété** : interprétation de « sa date est fixée par convocation » (voir `79ff9020`) — à confirmer.
- Écran Copropriétés de la Gestion : la ligne « _TEST ARRETE COMPTES 20 POURCENT 1 » (copropriété 310, libellé ≠ clé d'immeuble des données
  d'essai) ouvre « Ce bien n'a ni immeuble ni adresse : aucune fiche copropriété possible. » ; la même fiche s'ouvre bien depuis le bien 464.
  Non touché (lecture de la fiche inchangée) : données d'essai ou défaut d'ouverture par libellé, à regarder si Arno le souhaite.
- Fiche Copropriété nouvelle : un « regroupement » proposé (« Même syndic ») avec un arrêté ou des AG en attente est REFUSÉ (message clair) :
  le regroupement ne les reprend pas.
- Fenêtre de sortie : la copropriété rattachée s'affiche par son LIBELLÉ (« 64 Avenue des Bergères ») et non par son NOM saisi dans la fiche
  (« _TEST SORTIE CREATION COPRO ») — la lecture commune `coproprieteDeCle` ne lit que le libellé ; à aligner si Arno le souhaite (touche
  aussi les blocs AG des fiches).
- Un « Rattacher » choisi par case dans la fenêtre de sortie ne s'applique qu'à la confirmation : l'arrêté de cette copropriété ne peut donc
  se saisir qu'après (ou par « Créer une copropriété » / la fiche).
- 🔴 **20 % — restitution jamais marquée « faite »** : aucun geste ne dit qu'une restitution des 20 % a été faite ; toutes les sorties avec
  retenue restent dans « 20 % à restituer » (et leurs copropriétés dans « Dates manquantes »). Proposition : un geste « Restitution faite »
  (date, montant restitué / ajusté, journalisé) qui sort le locataire de la liste — à décider.
- 20 % — l'arrêté des comptes dans la fenêtre « Valider la sortie » est vérifié par les tests seulement (aucune sortie à valider dans la
  recette) ; à regarder à l'écran à la prochaine sortie validée avec 20 %.
- 🔴 **Préavis groupé — colocataire arrivé plus tard (QUESTION OUVERTE)** : un « bail » = occupants d'un même logement entrés le
  même jour (`bail_id`). Un colocataire entré à une autre date (avenant) est sur un AUTRE bail : il n'a pas de carte sur l'écran
  de sortie et ne peut pas être joint au préavis groupé (il n'apparaît que dans « le logement reste loué à … »). En recette :
  aucun logement dans ce cas (un seul logement à 2 occupants séparés). Proposition à décider : un groupe « Autres occupants du
  logement (autre bail) », sélectionnables.
- « Supprimer un/des locataire(s) » : le compteur « Sorties enregistrées (N) » n'apparaît qu'après une recherche.
- La ligne « Conditions d'entrée et suivi commercial » est absente de la fiche locataire de la **Gestion** (seule la
  fiche de la Location la porte).
- Contact du syndic : un doublon au **nom identique** est refusé ; un simple avertissement serait à envisager.
- Téléphones de syndic affichés **sans espaces**.
- Écran Copropriétés : deux **alertes de panne** laissées (rattachement en échec, copie Drive ARRÊTÉE) ; à retirer aussi
  sur demande d'Arno (une ligne chacune).
- Fiche locataire : le bouton **« Dossier Drive du bail » affiché deux fois**.
- Modale « Propriétaire enregistré » : gestes d'avant gardés en second ; bouton « Enregistrer le propriétaire (sans
  bien) » resté (même enregistrement que « Non ») — à confirmer.
- Anciens points non revérifiés : attribution OSM/Esri à l'écran, gros chantier « permis → mise à jour continue des maps ».

### ✅ MISE EN PRODUCTION DU 26/11/2026 — RÉUSSIE (Arno, 08h09 : « on va pousser toutes les évolutions en production »)
- **PRODUCTION = `1d4d8e87`** (« MISE À JOUR RÉUSSIE — 1d4d8e87 en service », 09:15:21 ; `.captures/maj/appliquer-2026-11-26.txt`). Avant :
  `351f04de` (20/11). **Migrations 512 → 518 appliquées et inscrites 7/7** : registre de production à **518** (516 lignes dont 4 écartées).
  Pas de 511 (trou sans effet : le garde ne refuse qu'une migration numérotée SOUS la dernière appliquée). **La 361 en attente prendra la 519** (→ **521**, décision d'Arno du 26/11/2026)
  (elle reste dans `db/migrations-en-attente/`, elle n'est PAS partie). Aucune variable d'environnement ni unité systemd nouvelle.
- **5-verifier.sh : « ÉTAPE E RÉUSSIE »** — pages 200, aucune erreur au journal, services actifs, liste « Restitution des 20 % » (517) **vide**,
  **aucune ligne d'alerte encore** dans `gestion_location_alerte_vingt` au moment de la vérification.
- **Sauvegardes** : sauvegarde du jour `/home/ubuntu/sauvegardes/2026-11-26_0823` (TERMINEE, base lisible 4 002 objets, minio.tar, reglages.tgz) ;
  plus les sauvegardes propres à l'outil dans `/home/ubuntu/sauvegardes-maj/` (une par essai / application). Retour arrière possible vers
  `351f04de` par `.captures/maj/6-retour-arriere.sh` (code seulement ; la base ne se restaure que sur décision d'Arno).
- **À surveiller** : l'alerte « [Alerte] 20 % à restituer en retard — N locataires » part de la minuterie du serveur web (toutes les 5 min, à partir
  de 8 h, tous les 2 jours) vers **gestion@criterimmo.fr** dès qu'au moins un locataire est en « Alerte restitution en retard » (sur la copie
  d'essai : 10 locataires). Relire le journal : `bash .captures/maj/5-verifier.sh` (partie 4, lecture seule). Montant des 20 % : calculé à la
  lecture si le dépôt de garantie du bail est connu, sinon « Montant des 20 % à saisir » (40/40 en recette).
- **Épreuve préalable sur copie (26/11, ~08h15)** : recette restaurée sur un PostgreSQL JETABLE (port 5433), ramenée à l'état 510, puis
  `migrations-plan.ts` + boucle d'application de `serveur.sh` : 7 NOUVELLE, aucun REFUS, 2e passe sans erreur, plan vide, schéma identique à la
  recette ; `/admin/login` et « 20 % à restituer » en 200. Tout supprimé ensuite. Journaux : `.captures/maj/essai-copie-2026-11-26/`.
- 🔴 **1er essai REFUSÉ (08h50, étape 3 « next build en échec »), production restée sur `351f04de`.** Vraie erreur : **« JavaScript heap out of
  memory » pendant « Running TypeScript »**, puis « Failed to type check » — Node 24 plafonne le tas à ~4 Go par défaut, et la vérification des types
  de `next build` en demande désormais davantage (4,5 Go mesurés au plus haut). L'avertissement turbopack sur `dilaIngest.ts:225` (« Dynamic
  filesystem access ») n'est QU'UN avertissement. **Correctif `1d4d8e87`** : `package.json` → `"build": "NODE_OPTIONS=--max-old-space-size=8192 next
  build"` (le serveur a 62 Go et lance `npm run build`) ; la vérification des types est GARDÉE (pas de `typescript.ignoreBuildErrors`). Échec
  reproduit sur un clone propre de `fbf1d5f3` (npm ci + npm run build), build réussi sur un clone neuf de `1d4d8e87` ; `npm test` complet vert
  (1 877 fichiers, 28 165 tests, 21 ignorés ; `.captures/maj-build-26-11/`). Journal refusé : `.captures/maj/essai-2026-11-26-refuse-fbf1d5f3.txt`.
- 🔴 **FAUTE DE L'AGENT (à ne pas refaire)** : le 26/11 au matin, le build de l'épreuve sur copie avait D'ABORD échoué exactement de la même façon
  (manque de mémoire à « Running TypeScript ») ; l'agent l'avait relancé avec `NODE_OPTIONS=--max-old-space-size=8192` et avait annoncé « build
  réussi » **sans signaler** que le serveur, lui, construirait avec le plafond par défaut. D'où l'essai refusé et une boucle de correction évitable.
  **Règle** : une épreuve « comme en prod » se fait SANS aucun réglage que la prod n'a pas (pas de NODE_OPTIONS, clone propre, `npm ci`,
  `npm run build`) ; tout contournement nécessaire est un DÉFAUT à corriger dans le dépôt et à signaler, jamais un détail d'exécution.
- **Scripts `.captures/maj/`** (ignorés par git ; versions du 20/11 dans `.captures/maj/avant-2026-11-26/`) : 1 → 4 visent `1d4d8e87` ; 5-verifier.sh
  n'exige plus de HEAD (registre 516 / 4, 518 inscrite par `1d4d8e87`, ni 519 ni 361, version en service, alerte et liste 517 en lecture seule via
  `lecture-alerte-vingt.sql`) ; 6-retour-arriere.sh affiche la sauvegarde du jour et propose `351f04de`. Pour la PROCHAINE mise en production :
  remettre le hash cible et les numéros de migrations dans 1 → 5.

### 26/11/2026 — « Dates / copropriétés manquantes » = le classement (`fc4f3098`, décision d'Arno du 26/11/2026) — NON POUSSÉ
- **La règle** : le bloc ne montre plus que les locataires classés « manquantes » (`categorieVingt` : AUCUNE AGO officielle connue — bien sans
  copropriété, ou copropriété sans AGO officielle). L'arrêté des comptes ne joue PAS sur le classement. Construit sur les groupes de
  `classerVingtPourcent` ; `datesManquantesVisibles` suit la même règle. **Compteur du bloc = locataires** (`nombreSansDate`, colocataires un par un).
- **Aucun doublon** : une copropriété à qui ne manque que l'arrêté n'a plus de bloc ; ses locataires restent dans leur catégorie avec « date
  provisoire — arrêté manquant » et « Fiche copropriété » (déjà présents partout, SAUF quand « AGO à confirmer » occupait la ligne : la mention
  s'ajoute désormais dessous — cas de « _TEST ARRETE COMPTES 20 POURCENT Locataire 3 », en « Alerte restitution en retard » seulement).
- **Pastille des boutons de raccourci** (accueil Location + colonne de gauche de la Gestion, même hook) : 3e terme = locataires sans date (et non
  plus les copropriétés à compléter) → total = Alerte + Urgence + Dates / copropriétés manquantes, en locataires. Détail : « N locataires sans date
  d'AGO (copropriété à compléter) ». `nombreCoproprietesACompleter` existe toujours (plus lu par les boutons).
- Recette : bloc 7 (avant 8 copropriétés), bouton 18 = 6 + 5 + 7. Chrome ordinateur et 390 px, clair et sombre, 0 écriture ; `npm test` vert
  (1 877 / 28 168) ; captures `.captures/vingt-manquantes-bloc/`. ⚠️ Preuve curl à faire par Arno (vérifiée par l'agent via node : 200, 0 erreur).
- ⚠️ **Défaut PRÉEXISTANT constaté, non corrigé** (hors lot) : à l'ordinateur, sur 18 lignes sur 31, l'étiquette « AGO … (projetée/officielle) » et
  les mentions orange débordent sur le bouton « Fiche copropriété » (colonne de l'AGO ~240 px, étiquette jusqu'à 263 px, `max-width:60%` de
  `.vgp-ligne-droite`). Au téléphone, rien ne déborde. À corriger dans un lot dédié si Arno le souhaite.

### 26/11/2026, 11h36 — deux points d'Arno (NON POUSSÉS)
- **`51c69a00` — Gestion › Syndics sans le bloc d'en-tête** (retrait accordé pour CET écran) : `sansBlocSyndics`, même mécanisme que Copropriétés
  et « 20 % à restituer » (aux quatre mêmes endroits de `GestionVue.tsx`). La page commence par « ← Boîte · Syndics (N) · + Ajouter un syndic ».
  Les tests qui prenaient Syndics comme exemple d'écran AVEC bloc prennent « Adresses à vérifier ». **État relevé dans Chrome (recette, 26/11)** :
  titre « Gestion » + cadre de relève et ses boutons ENCORE affichés sur **À rattacher** (`a_trier` : Relever maintenant, Rafraîchir, Annuaire),
  **Historique** (hors fiche personne) et **Adresses à vérifier** (les quatre boutons) ; titre « Gestion » seul sur l'**écran partagé** ; rien sur
  Événements, Annuaire, Tâches, Préavis, Copropriétés, 20 %, Syndics. La boîte (accueil et `?ecran=boite`) n'a plus ce bandeau depuis les lots
  ERGO-BOITE / ACCUEIL-GESTION (fonctions dans la colonne et le bouton rond « Relever et actualiser » de la liste) — inchangée par ce lot. ⚠️ Constaté
  sans le corriger : en navigateur automatisé, la liste de la boîte reste parfois sur « Chargement de la boîte… » (requêtes `/boite/comptes`,
  `/empreinte` sans réponse) ; l'entrée « À rattacher » n'apparaît pas dans la colonne de la boîte (à faire regarder par Arno dans son navigateur).
- **`1c6f1c06` — « 20 % à restituer » : plus de chevauchement à l'ordinateur** : droite plafonnée à `calc(100% - 8.5rem - 52px)` (plus de 60 %),
  gauche cède d'abord (min 8,5 rem), colonne AGO min 9,5 rem, étiquette et mentions passent à la ligne (sans points de suspension), boutons fixes,
  tête de ligne `min-height:92px`. Mesuré sur 31 lignes : 0 chevauchement ; 1 280 px toutes à 92 px ; 1 024 px l'étiquette passe à la ligne ;
  390 px inchangé. Captures `.captures/syndics-sans-en-tete/` et `.captures/vingt-chevauchement/` ; `npm test` vert (1 878 / 28 176).
  ⚠️ Preuve curl à faire par Arno (vérifiée par l'agent via node : 200, 0 erreur).

### 26/11/2026, 11h58 — fenêtre « Copropriété » : trois points d'Arno (NON POUSSÉS, aucune migration)
- **« À vérifier »** = l'adresse rattachée n'est pas (encore) reconnue AVEC CERTITUDE comme adresse de la Base Adresse Nationale (rattachée à
  l'instant : le rapprochement `officielleDeLaCopropriete` ne se calcule qu'à l'ouverture, sur les adresses ENREGISTRÉES ; ou rapprochement hésitant).
  Affichage seulement : ne bloque ni digicodes ni enregistrement.
- **`20022366` (point 1)** : « à vérifier » = bouton → examen en lecture seule (action `adresse-examiner` : adresse écrite, officielle + motif, parcelle,
  position, « Voir sur la carte » OpenStreetMap) ; « Confirmer cette adresse » (part avec « Valider », journal `adresse_confirmee`, relue par
  `adressesConfirmees` tant que l'adresse reste rattachée) ; « Retirer de la copropriété » = le « × » (qui reste) ; tout retrait d'adresse journalisé
  (`adresse_retiree`) ; « Historique des adresses (N) » fermé dans le bloc Adresses. Modules `adresseCoproExamen.ts` (base) et
  `adresseCoproExamenModele.ts` (pur, importé par l'écran).
- **`dd2aa115` (point 2)** : cause — les blocs DIGICODES venaient de la seule fiche ENREGISTRÉE, et le serveur refusait le digicode d'une adresse ajoutée
  dans le même « Valider ». Correctif : `digicodesDesAdresses` (un bloc par adresse de la saisie, ordre ADRESSES, dès le rattachement) ; serveur :
  digicode d'une adresse rattachée dans ce « Valider » accepté et écrit à son adresse, règle « chaque adresse se numérote pour elle » sur les adresses
  de la saisie.
- **`9bac0ec1` (point 3)** : « Adresses proposées sur la même parcelle (N) ▸ / ▾ » repliable (ouvert sans adresse rattachée, replié dès une ; « Une autre
  adresse » toujours visible).
- **Reproduction en recette (données d'essai LAISSÉES)** : bien `app-test-copro-digicodes` (id 504, 137 rue Gérhard, Puteaux, inséré en recette) →
  copropriété « _TEST Copro Digicodes » avec 17 rue Voltaire, 19 passage Voltaire, 35 rue Gérhard (proposées, aucune portée par un vrai bien) et
  129 rue Gérhard (manuelle) ; digicodes 1371 / 1701 (+ cages A17, B17) / 1901 / 3501 / 1291. Après « Valider », fermeture, réouverture : tout
  conservé, plus aucun « à vérifier », historique des adresses (5). Note : la parcelle des propositions est celle de l'application (12 adresses), pas
  seulement celle de la BAN. Captures `.captures/copro-digicodes/` ; `npm test` vert (1 879 / 28 192). ⚠️ Preuve curl à faire par Arno (agent via
  node : 200, 0 erreur).

### 26/11/2026, 12h23 — fenêtre « Copropriété » : deux points d'Arno (NON POUSSÉS, aucune migration)
- **`1fe5c7c7` — rattachement en deux temps** : une adresse ajoutée est « en attente de validation » (retirable par « × », PAS de bloc digicode —
  dd2aa115 adapté : le bloc vient à la validation) ; « Valider le rattachement des adresses à cette copropriété (N) » (pleine largeur) enregistre
  IMMÉDIATEMENT les seules adresses (fiche créée si besoin avec ce que sa création emporte ; nom enregistré, ni contacts ni digicodes ni syndic) ;
  ensuite un bloc DIGICODES par adresse validée, propositions repliées. Filet : le « Valider » du bas enregistre aussi les adresses en attente ;
  fermer (bouton, « × », Échap) avec des adresses en attente pose la question « N adresses rattachées non validées seront perdues. ».
  « à vérifier » reste distinct.
- **`9907f0b4` — MAJUSCULES** : `majusculesBatiment` (fr-FR, accents gardés) dans `libelleBatiment` (Gestion/Location ; le Permis a sa propre
  fonction, non touchée), le champ commun (saisie + encadré), le menu, les lectures (digicodes, registre), la saisie serveur (fiche Copropriété,
  `verifierComplements` du bien). Clé inchangée (« a » = « A »). Aucune réécriture en masse.
- ⚠️ **QUESTION OUVERTE pour Arno** : la règle existante « Bât. B » = « bâtiment b » = « B » est GARDÉE — « bat a » s'écrit « BAT A » pendant la
  saisie mais s'enregistre « A » (la lettre A) ; « cage b » → « CAGE B ». Arno attendait « BAT A » : changer l'équivalence (garder le mot « BAT »)
  serait une décision métier (A et « BAT A » deviendraient deux bâtiments différents).
- Recette : « _TEST Copro Digicodes » — 4 adresses de plus (19 rue Voltaire, 39 et 43 bis rue Gérhard, 1 rue Léon et Robert Morane, aucune portée par
  un vrai bien), 9 blocs ; « A » (A19) et « CAGE B » (B19) sur le 19 rue Voltaire. Captures `.captures/copro-rattachement/` ; `npm test` vert
  (1 879 / 28 200). ⚠️ Preuve curl à faire par Arno (agent via node : 200, 0 erreur).

- ✅ **Décision d'Arno (26/11/2026)** : on GARDE « bat a » = « Bât. A » = « A » (enregistré « A »), pour éviter les doublons de bâtiments.

### 26/11/2026, 12h50 — fenêtre « Copropriété » : deux points d'Arno (NON POUSSÉS, aucune migration)
- **`aeb97ec7` — « Retirer cette adresse »** sur chaque bloc DIGICODES (prop `onRetirerAdresse` du composant partagé, fiche Copropriété seulement) :
  fenêtre (adresse, digicodes / bâtiments qui partent avec elle, biens et conséquence), « Oui, retirer cette adresse » / « Annuler » ; immédiat
  (`retirerAdresseCopro`, une transaction : retire_le, regroupement prévenu, syndic retiré des biens, journal « adresse_retiree » complet). Le « × »
  d'une adresse enregistrée ouvre la même fenêtre. Principale non retirable (« Choisissez d'abord une autre adresse principale »). **Nouveau :
  « Définir comme adresse principale »** (`definirAdressePrincipale` : la secondaire devient la principale — clé, libellé, CP, commune, ban_id de
  `gestion_copropriete` —, l'ancienne principale devient une adresse ; AG et contacts lus par l'id de la copropriété ; refus écriture d'origine /
  regroupement ; journal « adresse_principale_changee »). Bâtiments du registre d'une adresse retirée : plus proposés (rien d'effacé).
- **`32761a3a` — exclusivité d'une adresse** : `cleComparable` (bis/ter/quater, casse, accents) + CP compatible + ban_id ; contrôle au rattachement
  (action `adresse-conflit`, y compris « Rattacher » sur une adresse « déjà rattachée à une autre copropriété ») et à l'enregistrement (avant + DANS
  la transaction, `deplacementsConfirmes`) ; fenêtre Oui / Non ; Oui = `deplacerAdresse` (retire_le chez l'autre, regroupement, syndic retiré des biens,
  bâtiments copiés au registre, journaux « adresse_cedee » / « adresse_reprise ») ; principale de l'autre : refus.
- ⚠️ **Doublons** : AUCUN en recette. Requête LECTURE SEULE pour la production : `.captures/copro-exclusivite/doublons-lecture-seule.sql`
  (`PGOPTIONS='-c default_transaction_read_only=on' psql "$DATABASE_URL" -X -f …`). **Contrainte en base NON posée** (état de la prod inconnu) : contrôle
  serveur seulement ; l'index unique `gestion_copropriete_adresse_en_cours` (adresses secondaires) existe déjà ; manque le croisement principale ↔
  secondaire (déclencheur, migration 520) — à décider après la vérification de la prod. Limite connue : la clé d'unicité en base (`cle_immeuble`)
  ignore le code postal.
- Recette : « _TEST Copro Digicodes » (137 rue Gérhard, bien 504) et « _TEST Copro Rattachement » (5 rue Gérhard, bien 505, créée) — le 129 rue Gérhard
  est passé à Rattachement (code 1291 suivi) ; « 1 rue Léon et Robert Morane » retirée. Captures `.captures/copro-retrait/`, `.captures/copro-exclusivite/` ;
  `npm test` vert (1 882 / 28 222). ⚠️ Preuve curl à faire par Arno (agent via node : 200, 0 erreur).

### 26/11/2026, 13h27 et 13h30 — fenêtre « Copropriété » : sélection multiple et tri (NON POUSSÉS, aucune migration)
- **`114c86e4` — sélection multiple** : « Adresses proposées sur la même parcelle (N) » OUVERT par défaut, plus de repli automatique (repli d'un clic
  conservé) ; une case à cocher par proposition (toute la ligne, `data-fcp-proposition`), à la place de « Rattacher » : cocher = « en attente de
  validation » dans ADRESSES (conflit d'exclusivité dès la coche ; sans numéro : la confirmation d'avant) ; décocher = elle en sort ; une validée
  n'est plus proposée. Le « × » d'une adresse en attente décoche sa case. Le bouton « Valider le rattachement… (N) » est DANS la liste ADRESSES
  (`data-fcp-valider-rattachement-ligne`), juste sous les adresses en attente ; validation de 1fe5c7c7 inchangée.
- **`3583a9f4` — tri** : `app/lib/gestion/ordreAdresses.ts` (`trierAdresses`, fonction UNIQUE) : rue (alphabétique, casse et accents ignorés), numéro
  en nombre, indice après son numéro, « 12-28 » à 12, sans numéro en fin de rue ; principale en tête. Appliqué à l'affichage (ADRESSES : validées
  puis en attente ; blocs DIGICODES ; propositions) — l'ordre de la saisie ne change pas.
- Vérifié en LECTURE SEULE sur la copropriété du 34 rue Baudin (aucune écriture) ; captures `.captures/copro-selection/` ; `npm test` vert
  (1 883 / 28 230 ; flake connu `PreavisAccueil.test.tsx` vu une fois, vert au 2e passage complet).

### 26/11/2026, 14h06 — ADRESSES : une seule présentation de ligne (NON POUSSÉ, aucune migration)
- **`29b26f1b`** : chaque adresse (principale, validées, en attente, adresses de biens) = `li.fcp-adr` > `.fcp-adr-ligne` [texte] [état] [actions]
  [`.fcp-adr-retrait`], colonnes alignées par `subgrid` ; 390 px (requête de conteneur ≤ 620 px) : adresse + « × » en haut, état et actions dessous.
  États `ETAT_ADRESSE` (principale / ✓ Vérifiée vert / À vérifier orange / Nouvelle bleu `--color-svv-blue`). « Vérifier » partout (`data-fcp-verifier`) ;
  la principale se confirme aussi (journal « Adresse principale confirmée ») ; une re-confirmation est journalisée (« confirmée de nouveau »).
  ⚠️ Changement de geste à connaître : le « × » d'une adresse EN ATTENTE retire tout de suite (avant : petite question « Oui / Non » au milieu de la
  ligne) ; celui d'une adresse validée ouvre toujours la fenêtre de aeb97ec7.
- Vérifié en lecture seule sur le 30 rue Baudin (n° 373 ; Arno en a fait l'adresse principale à 13h59 et y a ajouté 32, 36, 38). Ses six adresses
  sont vérifiées : « À vérifier » montré en modifiant la seule réponse de lecture dans le navigateur. Captures `.captures/copro-lignes/`.

- ✅ **Décision d'Arno (26/11/2026, 14h35)** : on garde le « × » SANS question pour une adresse en attente (retrait immédiat).

### 26/11/2026, 14h35 — boutons pleine largeur, digicodes en MAJUSCULES (NON POUSSÉS, aucune migration)
- **`9af33a9a` — boutons d'action de section en pleine largeur** (classe `fcp-bouton-plein`, rendu des boutons du bloc AG) : « + Ajouter un habitant
  ou un gardien », « Choisir / créer le syndic » / « Changer de syndic », et aussi « Retirer le syndic », « + Rattacher un contact du syndic »
  (`ContactsSyndicCopropriete`, rendu seulement par la fiche), « Ajouter » (« Une autre adresse »). Petits boutons de ligne inchangés.
  Inventaire mesuré dans Chrome (30 rue Baudin sans syndic, 25 rue Edith Cavell avec syndic).
- **`3c17655f` — digicodes en MAJUSCULES** : `majusculesDigicode` (digicodeImmeuble.ts) ; frappe (6 champs : commun, bâtiment, correction, « Nouveau
  digicode » planifié, ancien champ CreationBien et fiche du bien) ; serveur (`valeurSaisie`, `verifierDigicode`, `bienComplet`) ; affichage
  (motValeur, libelleValeur, motChangementAVenir, motCode ×2, résumé/fiche du bien, mail Nouvelle location, fiche d'intervention, sortie). Aucune
  réécriture en masse ; `memeCode` ignore toujours la casse → réenregistrer un code identique n'écrit rien. En recette : 2 codes en minuscules
  seulement (« 7 rue test digicode », restes d'essai « …undefined »), laissés tels quels.
- ~~Dette relevée~~ → **réglée par `d3076e1d`** (décision d'Arno du 26/11/2026) : une seule limite, `MAX_CODE_DIGICODE = 15`
  (digicodeImmeuble.ts) ; `MAX_CODE_DIGICODE_UNIFIE`, la limite 8 et la sonde de la 482 supprimées ; champ commun `ChampCodeDigicode` (6 saisies,
  compteur « n/15 », « 15 caractères au maximum » sous le champ, pas de maxLength) ; serveur : refus « Digicode trop long : 15 caractères au
  maximum. », plus aucune coupe (20 / 8). Aucun code > 15 en recette ; requête prod LECTURE SEULE :
  `.captures/digicode-longueur/digicodes-plus-de-15-lecture-seule.sql`. `syndicBien.itest.ts` mis à jour (16 caractères), non lancé.

### 26/11/2026, 16h — MIGRATION 520 : une adresse, une seule copropriété, EN BASE (`30e05d78`, NON POUSSÉ)
- Décision d'Arno après le contrôle de production de 15h53 (0 / 0 / 0). Registre `gestion_copropriete_adresse_exclusive` (clés « a:<clé
  comparable>|<code postal> » et « ban:<BAN> », jamais effacé : `fermee_le`) + index unique partiel `…_ouverte` + déclencheurs sur
  `gestion_copropriete` et `gestion_copropriete_adresse` ; clé calculée par `gestion_cle_adresse_comparable` = `cleComparable` (parité 365 / 0 écart).
  Refus : 23505, contrainte `gestion_copropriete_adresse_exclusive`, message « Cette adresse appartient déjà à la copropriété … : « adresse ». Rien
  n'est enregistré. » ; verrou par clé (`pg_advisory_xact_lock`) pour deux écritures simultanées. Le code : `motifExclusiviteAdresse`
  (enregistrerCopropriete, définir la principale, 10 routes d'écriture → 409 dans la forme de chaque route).
- Épreuve : copie jetable de la recette à 518 (port 5433, `.captures/maj/essai-copie-520/`, pgdata effacé) — journal `epreuve.log`. **Appliquée en
  RECETTE seulement** (115 clés, 58 copropriétés). Production : NON.
- ✅ **Décision d'Arno (26/11/2026) : 519 non utilisé, 361 → 521.** La 361 n'est pas prête et ne part pas avec la 520 ; au réveil, elle sera renommée
  521 (en-tête de `db/migrations-en-attente/361_permis_emprise_numero_reveil.sql` ; `migrationsEnAttente.test.ts` le fige : 519 refusée après
  la 520, 521 acceptée). `scripts/migrations-plan.ts` inchangé (il ne nomme aucun numéro).
- Limite connue : une adresse sans code postal et la même avec code postal ne sont pas vues comme la même clé EN BASE (le serveur, lui, les
  rapproche : codes postaux compatibles) ; la clé `cle_immeuble` des adresses secondaires (index d'avant) ignore toujours le code postal.
- Scripts `.captures/maj/` préparés pour la prochaine mise en production, SANS rien lancer (anciens rangés dans `.captures/maj/avant-520/`) :
  1-sauvegarde, 2-push calés sur le commit ; **3-essai lance d'abord `0-controles-lecture-seule.sh`** (nouveau contrôle n° 4 : doublons selon la
  clé EXACTE de la 520, éprouvé sur un doublon « 77b / 77 bis ») et exige 0, puis l'essai avec exactement 1 nouvelle (520) ; 4-appliquer exige
  l'essai du jour ; 5-verifier : registre 517 / 4 écartées, 520 inscrite par le commit, verrou en place (`lecture-exclusivite-520.sql`).

### ✅ 26/11/2026, 16h25-16h41 — MISE EN PRODUCTION TERMINÉE (lancée par Arno)
- Sauvegarde : `/home/ubuntu/sauvegardes/2026-11-26_1625`. `3-essai.sh` : ESSAI RÉUSSI. `4-appliquer.sh` : « MISE À JOUR RÉUSSIE — 1c40ed6c en
  service », migration 520 appliquée et inscrite 1/1. `5-verifier.sh` : « ÉTAPE E RÉUSSIE » — déclencheurs = 2, index unique = 1, copropriétés sans
  clé = 0, clés ouvertes = 29, copropriétés 16 / 16.
- Partis avec elle : tous les lots du 26/11/2026 (`fc4f3098` → `1c40ed6c` : 20 %, Syndics, fenêtre Copropriété, adresses, exclusivité, digicodes
  en MAJUSCULES et limite de 15, migration 520).
- **Migrations : 519 inutilisé ; la 361 (en attente) prendra la 521.**

### 27/11/2026, 09h48 — Événements : « ouvert par » (NON POUSSÉS, aucune migration)
- **Point 0 (lecture seule, rien modifié)** : « Ajouter une carte RDV intervention » (sous la carte Ouverture, `FriseAvancement.tsx`, depuis 508cbab0
  du 23/10/2026, option A) n'écrit rien : il ouvre la fenêtre d'ajout d'une carte avec le type « RDV intervention » déjà choisi — la même carte
  que le « + » de la frise ; elle ne déclenche ni tâche, ni rappel, ni mail, ni tableau de bord. Recette : 0 carte RDV intervention posée à la main
  depuis le 23/10 (1 avant, retirée ; 16 venues de Monga). La base ne distingue pas le lien du « + ». Requête prod LECTURE SEULE :
  `.captures/evenement-ouvert-par/cartes-rdv-intervention-lecture-seule.sql`. ✅ **Décision d'Arno (27/11/2026) : lien et phrase RETIRÉS** — `2adbc759`.
- **`4cddd862` — point 1** : la création écrivait DÉJÀ l'utilisateur de la session (`ouvert_par`, depuis la 228) et la journalisait ; désormais
  éprouvé (une valeur de la requête est ignorée). Règle unique `ouvreurDe` (`app/lib/gestion/ouvreurEvenement.ts`) + lecture
  `ouvreursDesEvenements` : colonne, sinon journal de création, sinon « non renseigné » ; automate sans compte : « automatique ». Aucune
  réécriture, aucune migration (522+ non utilisée). Recette : 6 / 6 par un compte. Requête prod : `ouvreurs-lecture-seule.sql`.
- **`0fa48347` — point 2** : « Ouvert par Prénom NOM le JJ/MM/AAAA » sous la carte Ouverture (lien RDV gardé), « · ouvert par … » dans l'en-tête
  (en cours et clos) et sur chaque ligne de la liste.
- **`5687808e` — point 3** : famille de filtres « OUVERT PAR » (Tous, utilisateurs avec nombre, Automatique, Non renseigné), `&evf=ouvert:…`,
  combinée aux autres. Captures `.captures/evenement-ouvert-par/`.

- **`2adbc759` — retrait du lien « Ajouter une carte RDV intervention » et de sa phrase** sous la carte Ouverture (accord explicite d'Arno du
  27/11/2026) ; avec eux `onRdvIntervention`, `AIDE_DATE_A_VENIR`, `MOT_LIEN_RDV`, `.fav-aide-ouverture` (aucun autre usage). La carte RDV
  intervention reste au « + » (vérifié dans Chrome) ; cartes RDV existantes intactes (16 Monga) ; `MOT_OUVERTURE_NON_MODIFIABLE` (refus serveur)
  inchangé. Sous la carte : « créée le … » et « Ouvert par … le … ». Captures `.captures/retrait-lien-rdv/`.

### 27/11/2026, 11h01 — « OUVERT PAR » : plus d'anonymat, fenêtre des collègues (NON POUSSÉS, aucune migration)
- **Point 0 (lecture seule)** : un événement ne se crée QUE par `creerEvenementDansTransaction` (gestes.ts, seule insertion dans
  `gestion_evenement`), via trois routes humaines (fils/[id]/affectation, messages/[id]/affectation, monga → `creerEvenementEtRelier`), toutes
  derrière `exigerCompteActif`, qui refuse toute session sans compte depuis le 15/10/2026. Aucune création par la relève, le démon, un script ou
  une tâche planifiée : ni automatique, ni anonyme.
- **`44c08532` — point 1** : auteur OBLIGATOIRE côté serveur (`MOTIF_OUVERTURE_SANS_AUTEUR`, avant toute écriture ; rattacher à un événement
  existant non concerné) ; « Automatique » et « Non renseigné » retirés du filtre. Les 6 événements gardent leur auteur.
- **`93cef884` — point 2** : bouton « Ouvert par : Tous ▾ » + `FenetreOuvertPar` (comptes actifs avec accès Gestion OU Location —
  `colleguesGestionLocation` —, par NOM, cases multiples, Tout / Aucun, recherche > 8, Appliquer / Annuler, plein écran ≤ 600 px) ; état
  `ouvreurs: string[]` en union ; `&evf=ouvert:u…`. Correctif : `cleFiltreBrute` (ecranUrl) admet les chiffres (plafond 400) — le filtre se
  perdait au rechargement depuis 5687808e. Captures `.captures/ouvert-par-collegues/`.
- Limite connue : un événement ouvert par un compte aujourd'hui désactivé ou sans accès n'a pas de case dans la fenêtre (règle « collègues ayant
  accès ») ; il reste visible avec « Tous ».

### 27/11/2026, 12h37 — panne « pas de bouton d'envoi depuis l'historique » (Location) — `7b5715a6` (NON POUSSÉ, aucune migration)
- **Cause** : règle VOULUE du 17/10/2026 — fiche commune ouverte depuis la tuile Location = mails en lecture (écran `redaction={null}` + bandeau ;
  serveur : `peutEnvoyerAuNomDeGestion` et les routes envois / brouillons / pièces refusaient toute requête « contexte Location », même admin).
  ✅ **Levée par Arno le 27/11/2026.**
- **Correctif** : `useContexteRedaction` (la lecture du contexte, DÉPLACÉE de GestionVue dans `contexteRedactionLu`) pour `FicheCommuneLocation` et
  l'écran de sortie (`HistoriqueEchangesLecture`, classé sur le logement du bail) ; dans `HistoriqueDuBien`, « Écrire un mail » pleine largeur en tête
  (`MOT_ECRIRE_UN_MAIL`) et, sans droit, « Envoi de mails non autorisé pour votre compte » (`MENTION_ENVOI_NON_AUTORISE`) ; serveur : plus de refus
  « Location », le droit d'envoi décide (`capaciteEnvoiGestion` : administrateur, ou perm_gestion + perm_gestion_envoi). `requeteDepuisLaLocation`
  reste pour l'annuaire (libellé / affichage). Captures `.captures/ecrire-depuis-historique/` (aucun mail envoyé).
- Écrans d'historique de bien : Gestion › Annuaire (fiche bien, propriétaire, locataire) — avait déjà l'écriture ; Location › bien / propriétaire /
  locataire (même composant) — ne l'avait PAS, l'a ; Location › sortie des locataires (historique du logement) — ne l'avait PAS, l'a.

### ✅ 27/11/2026, 20h37-20h53 — MISE EN PRODUCTION TERMINÉE (lancée par Arno)
- Sauvegarde : `/home/ubuntu/sauvegardes/2026-11-27_2037`. `3-essai.sh` : ESSAI RÉUSSI. `4-appliquer.sh` : « MISE À JOUR RÉUSSIE — 568344f0 en
  service », 0 migration (attendu 0). `5-verifier.sh` : « ÉTAPE E RÉUSSIE » — services actifs, aucune erreur, verrou 520 en place, « Écrire un
  mail » et « Ouvert par » dans les fichiers servis.
- Partis avec elle : les lots du 27/11/2026 (`4cddd862` → `568344f0` : « ouvert par » des événements, retrait du lien RDV intervention, plus
  d'événement sans auteur, fenêtre des collègues, « Écrire un mail » depuis chaque historique de bien en Gestion et en Location).
- Scripts `.captures/maj/1` à `6` calés sur `568344f0` (anciens dans `.captures/maj/avant-568344f0/`) : à recaler avant la prochaine mise en production.

### 27/11/2026 — contrôle Monga en production (lecture seule, `0-controles-monga-lecture-seule.sh`)
- **32 événements, dont 5 seulement reliés à une référence Monga** ; **42 références MNG- reçues sans aucun événement**, leurs mails restés
  « À classer » (ni lien Monga, ni rattachement à un événement). Monga EST utilisé (constat Gmail : ~17 références sur 60 jours) : ce qui manque,
  c'est le classement des mails Monga dans un événement. Requêtes : `.captures/controles-monga/monga-lecture-seule.sql`. Rien de corrigé : à
  décider par Arno.

### 27/11/2026, 21h10 et 21h19 — bloc 3 « État des lieux de sortie » : la fenêtre de la pré-visite, trois états (`ced02fed`, `d53856e9`)
- **Point 1 (`ced02fed`)** — « appliquer la même fenêtre que celle du RDV pré-visite sur le bloc 3, et ne pas allonger le bloc ».
  - Le cadre de la fenêtre « RDV pré-visite » est sorti en `CadreFenetreRdv` + `EnteteFenetreRdv` (`PrevisiteAccueil.tsx`). Il est réutilisé, sans copie, par
    « RDV état des lieux de sortie » et par « Confier à quelqu'un d'autre ».
  - La fenêtre de l'état des lieux reprend la pré-visite : Date et Durée sur une ligne, puis Début et Fin ; Oui / Non obligatoire ; « Annuler » et « Voir le récapitulatif ».
  - Elle garde « Confier à » (un seul collègue) et le commentaire. Le récapitulatif est celui des tâches, confirmé par « Planifier » (`libelleConfirmer` de `useRecapEnvois`).
    Plein écran à 390 px. Ce que fait la planification ne change pas.
- **Point 2 (`d53856e9`)** — trois états, la présentation du bloc 2 (`data-etat-edls`).
  - **À programmer** : « Planifier l'état des lieux de sortie », pleine largeur.
  - **RDV fixé** : cartouche « RDV fixé — le … de … à … · confié à Prénom NOM », et « Modifier le RDV » pleine largeur.
  - **Effectué dès la FIN prévue + 1 h** (`edlsEffectue`, `frisePreavis.ts`) : étape 3 « faite » (case verte, ✓), cartouche « ✓ État des lieux effectué — … · par Prénom NOM ».
    « Valider la sortie » inchangé ; « Modifier le RDV » reste proposé (le serveur juge).
  - « Modifier le RDV » met à jour la MÊME tâche (jamais une seconde). Il est prérempli, commentaire compris (nouveau : modifiable, journalisé
    `location_edls_commentaire`, note de la tâche réécrite). Si seul le commentaire change, la tâche n'est pas touchée et aucun mail ne part au collègue.
- **Décision d'Arno (27/11/2026)** : la règle fin + 1 h vaut pour le SEUL bloc 3. La pré-visite reste effectuée par le geste du compte rendu (13/11/2026),
  inchangée. Vérifié : elle n'avait aucune règle horaire d'effectuation (seul le DÉBUT du rendez-vous ouvre le compte rendu).
- **« Modifier / déplacer la pré-visite » vérifié de bout en bout** dans Chrome (recette), ouvrir → heure changée → récapitulatif : il fonctionne, rien n'a été corrigé.
  Même parcours pour « Modifier le RDV » de l'état des lieux. Rien n'a été planifié ni envoyé : seuls les aperçus passaient, toute autre requête était bloquée (0 bloquée).
- Contrôles : `npm test` VERT (1 890 fichiers, 28 310 tests, 21 ignorés) ; `tsc` = 0 ; lint sans erreur nouvelle ; pages construites (`/admin/login` 200).
  Chrome : ordinateur et 390 px, clair et sombre. Captures dans `.captures/edls-trois-etats/`. Aucune migration.
- Libellés remplacés à la demande : « État des lieux programmé — … » → « RDV fixé — … · confié à … » ; « Modifier / déplacer l'état des lieux » → « Modifier le RDV » ;
  dans la saisie, « Date de l'EDLS / Heure de début / Heure de fin » → « Date / Début / Fin ». Le bouton de saisie « Planifier » / « Déplacer le rendez-vous » →
  « Voir le récapitulatif » ; « Planifier » passe au récapitulatif. Rien n'est retiré.

### 27/11/2026, 22h17 — « 20 % à restituer » : envoi depuis la Location, adresse libre, coordonnées (`87c58d69`, `691d4b02`, `e7334caf`)
- **Décisions d'Arno sur le bloc 3** (EDLS) : validés tels quels — « Modifier le RDV » visible à l'état effectué, commentaire modifiable, boutons visibles sous la fenêtre.
- **Point 1 (`87c58d69`) — le droit d'envoi décide, pas la tuile** (règle de 7b5715a6).
  - Cause : la page /admin/location/vingt-pourcent ne recevait aucun module d'envoi (décision 1A du 25/11, levée).
  - Désormais, `mailVingtDuContexte` est partagé par la Gestion et la Location. Mails de la restitution, « Envoyer un mail » de la ligne, « Répondre ».
  - Sans droit : « Envoi de mails non autorisé pour votre compte : la restitution s'enregistrera sans mail. », cases désactivées. Le serveur relit le droit à chaque envoi.
  - **Autres écrans de Location vérifiés.** Les « Écrire » des contacts des fiches (bien, propriétaire, locataire, archivage) étaient en mailto : ils ouvrent le
    « Nouveau message » de gestion@ en fenêtre flottante (`EcrireFlottant.tsx`, brouillon partagé avec PleinEcranBoite).
  - La fiche syndic de la Location reçoit « Écrire depuis gestion@ ». Les autres écrans (historiques, écran de sortie, préavis, pré-visite, EDLS) étaient déjà sous le droit d'envoi.
- **Point 2 (`691d4b02`) — « + Ajouter une adresse »** sous PARTENAIRES.
  - Format vérifié, doublon refusé, nom facultatif, case cochée, « × ».
  - Un mail par adresse : modèle « Partenaire » par défaut ou « Locataire », texte modifiable, récapitulatif.
  - Le mail part par la porte d'envoi de la Gestion : journal, « Échanges », historique du bien. Jamais ajoutée aux Paramètres.
- **Point 3 (`e7334caf`) — un bloc par contact** : « NOM Prénom » (sinon le nom tel qu'il est enregistré), tous les téléphones, tous les mails.
  - Locataires à gauche, propriétaires à droite, empilés à 390 px ; toutes les catégories.
  - Le nom est maintenant toujours dit (fin de la règle du 25/11 qui l'omettait pour un locataire seul).
- Contrôles : `npm test` VERT (1 891 fichiers, 28 326 tests) ; `tsc` = 0 ; pages construites (`/admin/login` 200).
  - Chrome (recette, Location ET Gestion, ordinateur et 390 px, clair et sombre) : fenêtre ouverte, adresse libre ajoutée (refus de format et de doublon vus), récapitulatif lu.
  - Restitution NON validée, rien envoyé : toute requête non GET était bloquée. Une seule a été tentée et bloquée : l'aperçu de classement de la fenêtre d'écriture, sur la fiche syndic.
  - Captures : `.captures/vingt-envoi-adresse-coordonnees/`. Aucune migration.

### 27/11/2026, 23h30 — copropriété, libellés, lots vacants (`0e0c62a4`, `d1d6c2d3`, `a2e7f196`, `994eed68`, `24df9b60`, `e0af8a0d`)
- Décisions d'Arno du 27/11 : les trois choix du lot « 20 % » validés ; les 19 dossiers Playwright du 15/11 restent dans le dossier temporaire.
- **Point 1 (`0e0c62a4`)** — « Retirer cette adresse » devient une croix « × » discrète, à droite sur la ligne de l'adresse de chaque bloc (fiche copropriété,
  le même composant en Gestion, en Location et depuis un bien ; le formulaire de création n'a pas ce bouton).
  - La fenêtre dit ce qui part (digicodes, bâtiments / cages d'escalier), met à part le bien d'où l'on vient, liste les AUTRES biens (« aucun autre bien concerné »).
  - Elle se valide par « Valider le retrait » ou « Annuler ». Même geste que aeb97ec7.
- **Point 2 (`d1d6c2d3`)** — « Bâtiment / cage d'escalier » partout à l'écran ; une garde refuse tout « bâtiment / cage » sans « d'escalier ».
- **Point 3 (`a2e7f196`)** — « pas de digicode » / « plus de digicode » au niveau du champ.
  - Le compteur « 0/15 » est sorti du flux, et la ligne réserve sa place par une marge commune (CSS_CHAMP_CODE_DIGICODE).
  - Mesuré au Chrome : bas du champ = bas de la case.
- **Point 4 (`994eed68`)** — une seule base de copropriété.
  - Recensement des 8 parcours dans le message de commit. Création, Modifier et compléments inscrivaient déjà bâtiments, cages et digicodes dans la copropriété (prouvé).
  - Corrigé (`rattacherBienALaCoproprieteDeSonAdresse`) : un bien de l'application dont l'adresse est celle d'une copropriété pour la 520 (« 12bis » = « 12 bis »)
    la rejoint (« Immeuble » aligné, journalisé) au lieu d'en créer une autre.
  - Un changement d'adresse fait suivre l'« Immeuble », et les digicodes de « Modifier » s'écrivent après l'adresse.
  - Preuve en recette par les vraies fonctions, en transaction ANNULÉE (comptes identiques, journal compris) : bâtiment C et cage C2 au 7 rue _TEST Deux Adresses,
    visibles dans la fiche de la copropriété 271 et proposés au second bien.
  - Pas de vraie création à l'écran : elle aurait laissé un bien et des lignes de journal indélébiles en recette. À faire par Arno s'il le souhaite.
  - **Limite** : « 7 r. » ≠ « 7 rue » pour la 520 (clé de comparaison), comme avant.
- **Point 5 (`24df9b60`)** — « Prélèvement du loyer », « Honoraires d'agence », « Paiement des charges de copropriété » : écrans, récapitulatif, résumé du bail, mail, messages.
  - Le tri des changements du dossier lit la constante. Journaux d'avant inchangés.
- **Point 6 (`e0af8a0d`)** — « Location (Nombre de lots vacants : N) », calcul serveur à chaque affichage.
  - Règle : biens actifs (en gestion / location seule) sans locataire en place ; une annexe rattachée n'est pas comptée, une annexe seule l'est ; vacant le jour de la sortie.
  - Recette : 88, égal au comptage direct. Le bouton « 20 % » ne bouge pas.
- Contrôles : `npm test` VERT (1 895 fichiers, 28 349 tests) ; `tsc` = 0 ; pages construites (`/admin/login` 200).
  - Chrome (recette, ordinateur et 390 px, clair et sombre), toute écriture bloquée ; captures `.captures/copro-bien-libelles-vacants/`. Aucune migration.
- Un flake connu est réapparu une fois (PreavisAccueil, photo « page rechargée pendant la coupure », docs/FLAKES_CONNUS.md) ; vert en relance.

### 28/11/2026 — annexes dans la copropriété, abréviations d'adresse (`7779d9bd`, `e4c6c944`, MIGRATION 522)
- Décisions d'Arno du 28/11 : la règle des lots vacants est acceptée (vacant le jour de la sortie ; un préavis ne libère rien) ; pas de vraie création de bien à l'écran en recette.
- **Point 1 (`7779d9bd`)** — `rattacherAnnexeALaCopropriete` (digicodesBienRepo.ts), appelé par sa carte (ajouterAnnexe — jusqu'ici rien), dans « Modifier » et à la création :
  - une annexe à la MÊME adresse que son logement prend l'« Immeuble » du logement (journalisé) ;
  - à une AUTRE adresse, elle rejoint la copropriété qui porte cette adresse (règle 520).
  - Une annexe n'a pas de champ « Bâtiment / cage d'escalier » : rien d'autre à inscrire. Aucune copropriété à son adresse : rien ne change. Annexe importée : inchangée.
  - Prouvé en recette, en transaction annulée (copro 271).
- **Point 2 (`e4c6c944`, migration 522)** — `cleComparable` (serveur) et `gestion_cle_adresse_comparable` (base) écrivent en entier le type de voie abrégé juste
  après le numéro : r., av./ave, bd/bld/bvd/boul., pl., all., imp., ch./chem., sq., qu. ; bis / ter / quater collés ou non.
  - La 522 recalcule le registre de la 520 (rejouable, sans garde recette, arrêt clair si un doublon naissait). Aucune adresse enregistrée réécrite.
  - Contrôle en LECTURE SEULE : `db/controles/522_doublons_lecture_seule.sql` (recette : 0 doublon, 0 clé qui change ; détection d'un doublon prouvée en transaction annulée).
  - Épreuve sur copie jetable de la RECETTE à 520 (fichier final, empreinte `2da58edd…`) : appliquée, rejouée deux fois, parité 316 + 27 / 0 écart,
    refus du « 7 r. » dans une autre copropriété — `.captures/abreviations-adresse/epreuve-copie-recette-final.log`.
  - **Appliquée et inscrite en RECETTE** (518 lignes, commit `e4c6c944`). Production : NON.
- ⚠️ **À FAIRE PAR ARNO (production, lecture seule)** : `bash .captures/abreviations-adresse/0-controle-522-lecture-seule.sh` (le contrôle des doublons). Puis, pour l'épreuve
  demandée sur une copie de la PRODUCTION à l'état 520 : `bash .captures/abreviations-adresse/copier-prod.sh` (lecture de la prod par ssh, copie jetable port 5433),
  puis `bash .captures/abreviations-adresse/epreuve.sh > .captures/abreviations-adresse/epreuve-copie-prod.log`. Claude ne lance rien sur la production.
- ⚠️ **361 / 521** : une fois la 522 inscrite, une 521 est REFUSÉE par l'outil (numérotée sous la dernière appliquée). La 361 devra partir AVEC la 522 ou prendre
  un numéro après elle (garde `migrationsEnAttente.test.ts`). L'en-tête de la 361 dit toujours « 521 » : à décider par Arno.
- Contrôles : `npm test` VERT (1 895 fichiers, 28 355 tests) ; `tsc` = 0. Chrome (recette, ordinateur et 390 px, clair et sombre) : fiche de la copro 271
  inchangée, conflit « 7 r. » reconnu par le contrôle (lecture seule), toute écriture bloquée.
  - Une adresse abrégée ne peut pas venir de l'écran (suggestions BAN seulement) : elle vient des biens « hors liste » et de l'import.

### 28/11/2026, 00h45 — titre, cases de rendez-vous, mentions sans doublon (`48007afa`, `ad02d810`, `f2cbaae9`)
- **Décisions d'Arno (28/11/2026)** :
  - la 361 prendra la **523** (elle ne part pas avec la 522) : en-tête de `db/migrations-en-attente/361_…`, garde `migrationsEnAttente.test.ts` et règle en tête de ce document mis à jour dans ce commit ;
  - les deux scripts `.captures/abreviations-adresse/` (`0-controle-522-lecture-seule.sh`, `copier-prod.sh` + `epreuve.sh`) seront lancés par Arno avant la
    prochaine mise en production, pas maintenant.
- **Point 1 (`48007afa`)** — « (Nombre de lots vacants : N) » en 0,8 rem, poids normal, couleur secondaire, sur la ligne de « Location » (d'un bloc au téléphone).
- **Point 2 (`ad02d810`)** — cartouche vert de l'état des lieux : « RDV fixé — le … de … à … » (et « État des lieux effectué — … ») sans le nom, gardé sur la ligne
  « Prénom NOM : … ».
  - Les cases « Pré-visite » et « État des lieux » passent par le même composant `PresentationRdv` (PrevisiteAccueil.tsx) : même ordre, mêmes classes,
    boutons pleine largeur juste après les informations, les deux cases alignées en haut (avant : centrées, l'une plus bas que l'autre). Rien retiré.
- **Point 3 (`f2cbaae9`)** — liste : même personne et même statut sur les deux rendez-vous → une seule mention « confié à … · Confirmé » sur les deux rangées
  (`mentionsCommunes`, triRdvPreavis.ts) ; même règle pour « Locataires : … ». Sinon une mention par rendez-vous. Au téléphone : les dates, puis la mention.
- Contrôles : `npm test` VERT (1 895 fichiers, 28 361 tests) ; `tsc` = 0. Chrome sur le préavis de test (bail 544), recette, ordinateur et 390 px, clair et sombre,
  toute écriture bloquée, rien planifié ni envoyé ; captures `.captures/location-titre-tuiles-confie/`. Aucune migration.

### 28/11/2026, 01h04 et 01h07 — alertes sous leur rendez-vous, paire collaborateur + locataires (`b01b8d3a`, `22606467`)
- **Décision d'Arno (28/11/2026)** : accepté, « · par Prénom NOM » retiré aussi du cartouche « État des lieux effectué ». C'était déjà le cas depuis `ad02d810`
  (`cartoucheEdls`, frisePreavis.ts : « État des lieux effectué — le … », sans nom) : rien à changer.
- **Point 1 (`b01b8d3a`)** — sur la ligne repliée, une pile alignée à droite, dans l'ordre fixe : « RDV pré-visite fixé », « Compte rendu pré-visite à faire »
  (orange), « RDV état des lieux fixé », « Sortie à valider » (orange). Au plus 4 cartouches.
  - Une seule source : `alertesRdv` (triRdvPreavis.ts) = `rdvsDeLigne` + `rdvDepasse`, la règle de la mention « date dépassée — … ». Une épreuve le vérifie.
  - L'alerte disparaît au compte rendu (la pré-visite est effectuée) et à la sortie validée (la ligne quitte la liste).
  - Même composant `CartoucheAlerte` (PrevisiteAccueil.tsx) que « Aucune pré-visite fixée », qui passe désormais par lui à l'identique.
  - Plus serrée à 3 ou 4 cartouches ; seule une ligne qui en porte s'allonge (`pva-ligne--pile`). Les autres gardent leur hauteur constante.
  - **« Alerte préavis »** (filtre et compteur, `ligneEnAlerte`) compte aussi ces deux alertes, une fois par ligne. **Non changés** : la pastille du menu de
    la Gestion et le repère rouge du bloc replié (`compterPreavisEnAlerte` : 11e jour + « Personne n'a accepté »). **À décider par Arno** : y ajouter les
    deux alertes, ou non.
  - Deux jeux d'essai avaient une pré-visite « à venir » au 20/11/2026, désormais passée : repoussée en 2099 (PrevisiteAccueil.test.tsx, PreavisGestion.test.tsx).
- **Point 2 (`22606467`)** — la paire `pva-paire` : « confié à Prénom NOM · Confirmé », puis « Locataires : … » juste après, sur la même ligne, même hauteur
  (mesuré : 548-570 px pour les deux).
  - Deux rendez-vous : une paire par rangée. Une seule, centrée, si tout est identique (`paireCommune`, qui s'appuie sur `mentionsCommunes` de f2cbaae9).
    Même collaborateur mais locataires différents : la mission se lit sur chaque rangée, chacune avec ses locataires (c'était la cause du décalage vers le bas).
  - À 390 px : « Locataires : … » passe à la ligne proprement, sans chevaucher « Ouvrir ».
- Contrôles : `npm test` VERT (1 895 fichiers, 28 379 tests, 21 ignorés ; `.captures/alertes-rdv-paire/npm-test-complet-p2.txt`) ; `tsc` = 0.
  - Chrome sur localhost:3000 (préavis de test), ordinateur et 390 px, clair et sombre. Toute requête non GET était bloquée, et aucune n'a été tentée.
  - Le cas à 4 cartouches est vu en modifiant DANS LE NAVIGATEUR la réponse lue (état des lieux du bail 544 mis au 20/11). Rien n'a été écrit.
  - Captures `.captures/alertes-rdv-paire/` (avant, p1, p1-quatre, p2, p2-quatre). Aucune migration.
  - ⚠️ Preuve curl À FAIRE par Arno (composant client touché).
- Constat, NON corrigé (existait avant, visible sur les captures « avant ») : au téléphone, sur les lignes « Sans rendez-vous fixé » à trois repères
  (« En préavis », « Préavis échu — sortie à saisir », « Aucune pré-visite fixée »), le troisième est coupé par la hauteur maximale des repères
  (`.psl-cartouches{max-height:2.9rem;overflow:hidden}`). À décider par Arno.

### 28/11/2026, 01h28 — décisions, locataires au-dessus de la mission, deux groupes (`15d6c01d`, `c48d160d`, `432e5f61`)
- **Décisions d'Arno (28/11/2026), `15d6c01d`** :
  - OUI : la pastille du menu de la Gestion et le repère « ● N en alerte » du bloc replié comptent aussi « Compte rendu pré-visite à faire » et « Sortie à
    valider ». `compterPreavisEnAlerte(lignes, maintenant)` passe par `ligneEnAlerte` → `alertesRdv`, avec une ligne comptée une fois.
    Au Chrome en recette : pastille 4 = repère 4.
  - OUI : au téléphone, plus aucun repère coupé. La hauteur maximale de `.psl-cartouches` est retirée ; la ligne garde 10,5 / 14 rem comme MINIMUM.
- **Point 1 (`c48d160d`)** — `pva-paire` devient une petite grille : « Locataires : … » en haut, « confié à Prénom NOM » + son état dessous.
  - Les deux cartouches sont dans la même colonne, étirés à la même largeur (mesuré : mêmes bords, 896 → 1044 px). Cette disposition remplace celle de
    22606467 ; la règle `paireCommune` est inchangée.
  - À l'ordinateur aussi, 4,75 / 6,25 rem deviennent des MINIMUMS : les lignes ordinaires gardent 76 px, une ligne avec « Locataires » s'allonge (89 / 126 px).
- **Point 2 (`432e5f61`)** — `grouperParRdv` : « Sans rendez-vous fixé (N) » d'abord, puis « Avec rendez-vous fixé (N) », où s'applique le tri RDV.
  - Un groupe vide n'a pas de titre ; filtres et recherche portent sur les deux. Même composant : même ordre sur l'accueil Location, en pleine page et en Gestion.
  - **Choix fait, à confirmer par Arno** : avec « Tri RDV désactivé », la liste reste comme avant, d'un seul tenant, dans l'ordre des tris du panneau et sans
    groupes. Les groupes viennent avec le tri RDV, qui est le réglage par défaut.
- Contrôles : `npm test` VERT (1 895 fichiers, 28 387 tests, 21 ignorés ; `.captures/preavis-groupes-paire/npm-test-complet-p2.txt`) ; `tsc` = 0.
  - Chrome sur localhost:3000 (préavis de test), accueil Location + pleine page + Gestion, ordinateur et 390 px, clair et sombre. Aucune requête non GET :
    rien validé, rien envoyé.
  - Captures `.captures/preavis-groupes-paire/`. Aucune migration.
  - ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 01h52 — décision et quatre points (`9490cc9c`, `db50f85e`, `88a29b2a`, `91171816`, `7fbd64d3`)
- **Décision d'Arno (`9490cc9c`)** : les deux groupes « Sans » puis « Avec rendez-vous fixé » TOUJOURS, même avec « Tri RDV désactivé ».
  Les tris du panneau s'appliquent dans chaque groupe (`grouperParRdv(…, 'off')`). Vérifié au Chrome, tri désactivé, 1440 et 390 px.
- **Point 1 (`db50f85e`)** — ligne « Sans rendez-vous fixé » : tous ses repères dans une pile à droite, du plus ancien au plus récent (`reperesLigne.ts`).
  - Dates : réception ; refus ; compte rendu ; 11e jour (`jourAlerte`) ; lendemain de la fin du préavis.
  - Recette : En préavis → Aucune pré-visite fixée → Préavis échu, rien de coupé, 76 px.
- **Point 2 (`88a29b2a`)** — une case du suivi de sortie qui n'a que ses boutons les centre dans la hauteur commune
  (`.pva-bloc--rdv:has(> .frp-infos:empty)`) : les boutons des cases 3 et 4 ont le même milieu (544 px).
  - La case 4 passe par `PresentationRdv` comme les cases 2 et 3. Rien n'y est retiré.
- **Point 3 (`91171816`)** — à l'ordinateur, le bloc replié (`pva-textes`) est une grille et la colonne « confié à » (`pva-colconf`) en couvre toutes
  les rangées.
  - « Locataires : … » est sur la ligne du nom (mesuré 754-776 px contre 753-777 px), la mission sur la rangée de son rendez-vous.
  - Les cartouches ont les mêmes bords (896 → 1044 px). À 390 px : date, « Locataires », mission, l'autre date, sa mission.
- **Point 4 (`7fbd64d3`)** — même collaborateur au même statut sur les deux rendez-vous : UNE mention, en bas, même si les locataires diffèrent.
  - « Locataires » : un par état différent. `paireCommune` est retirée (plus d'appelant).
- Contrôles : `npm test` VERT après chaque point (dernier : 1 896 fichiers, 28 394 tests, 21 ignorés ;
  `.captures/preavis-empilement-tuiles/npm-test-complet-p4.txt`) ; `tsc` = 0.
  - Le flake connu PreavisAccueil (photo « REVIENT ») est apparu une fois en suite filtrée ; le fichier seul est vert.
  - Chrome localhost:3000 (préavis de test), 1440 et 390 px, clair et sombre. Aucune requête non GET : rien validé, rien envoyé.
  - Captures `.captures/preavis-empilement-tuiles/`. Aucune migration.
  - ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 09h56 — ligne repliée en trois lignes (`45b9cf5a`)
- **Décision d'Arno** : au téléphone, l'ordre date → « Locataires » → mission est accepté.
- **`45b9cf5a`** — liste « Locataires en préavis », ligne repliée :
  1. l'adresse, sur toute la largeur ; la pastille TEST passe devant l'adresse ;
  2. les noms des locataires, « NOM Prénom » séparés par « / », avec « Locataires : … » au bout ;
  3. la ligne du préavis, inchangée.
  - Les noms (`nomsPreavis.ts`, `nomContactAffiche` de e7334caf) viennent des seules occupations du préavis : jamais un garant ni un contact.
    Une société ou un nom non séparé s'écrit tel qu'il est enregistré. Le dépôt lit en plus `l.prenom` (lecture seule, aucune migration).
  - Les noms et l'adresse ne sont plus jamais tronqués : un texte trop long passe à la ligne. À l'ordinateur, les noms s'arrêtent avant la colonne
    « confié à » (colonnes 1-2 de la grille), donc quatre noms tiennent sur deux lignes.
  - Mesuré à 1440 px (4 locataires injectés dans la réponse du bail 544, au navigateur seulement) : « Locataires » 896 → 1044 px au milieu des
    noms (1116-1164 px), « Confirmé » 896 → 1044 px dessous. À 390 px : adresse, noms, puis le reste, aucun débordement.
- Contrôles : `npm test` VERT (1 897 fichiers, 28 401 tests, 21 ignorés ; `.captures/preavis-ligne-noms/npm-test.txt`) ; `tsc` = 0.
  - Chrome localhost:3000, accueil et pleine page, 1440 et 390 px, clair et sombre. Aucune requête non GET : rien validé, rien envoyé.
  - Captures `.captures/preavis-ligne-noms/`. ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 10h13 — une mention par rendez-vous non effectué (`8c76ec11`)
- **`8c76ec11`** — deux rendez-vous non effectués : en face de CHACUN, « confié à Prénom NOM » et le cartouche de son statut, même personne et même
  statut compris. **Remplace la fusion de f2cbaae9 et 7fbd64d3**. `mentionsCommunes` et `pva-col-commune` sont retirées (plus d'usage).
  - « Locataires : … » reste sur la ligne des noms (45b9cf5a), un par état différent.
  - Pré-visite effectuée (compte rendu envoyé) : sa rangée et « Compte rendu pré-visite à faire » disparaissent, ainsi que « RDV pré-visite fixé »
    (règle d'état actuelle) : il reste « RDV état des lieux fixé ». Sans état des lieux planifié : « Pré-visite effectuée », groupe « Sans ».
    Ce comportement existait déjà (`rdvsDeLigne`) ; il est maintenant prouvé par un essai.
  - État des lieux : sa rangée reste jusqu'à la sortie validée ; ensuite la ligne quitte la liste (`o.sortie IS NULL`), comme avant.
  - Mesuré à 1440 px, bail 544 : deux « confié à Arnaud JOREL · Confirmé », chacun en face de sa date. À 390 px, chaque paire reste sous sa date.
    La pré-visite effectuée a été simulée au navigateur seulement : une seule rangée (État des lieux) et un seul statut.
- Contrôles : `npm test` VERT (1 897 fichiers, 28 400 tests, 21 ignorés ; `.captures/preavis-missions-par-rdv/npm-test.txt`) ; `tsc` = 0.
  - Chrome localhost:3000, 1440 et 390 px, clair et sombre. Aucune requête non GET : rien validé, rien envoyé.
  - Captures `.captures/preavis-missions-par-rdv/`. ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 10h26 — préparation de la mise en production (scripts hors git), suspendue à 10h35 par Arno
- Migrations nouvelles depuis `568344f0` : la **522 seule**. La 361, future 523, reste dans `db/migrations-en-attente/`.
- `.captures/abreviations-adresse/epreuve.sh` : les essais de refus créent leurs PROPRES copropriétés d'essai dans chaque transaction annulée.
  La copie de la production n'a pas les `_TEST` de la recette ; sans ce changement, l'épreuve y aurait échoué. Essayé sur une copie de la recette
  (port 5433, effacée ensuite) : 3 refus, 2 acceptations, rien ne reste.
- `.captures/maj/lecture-cle-adresse-522.sql`, lecture seule, appelé par 5-verifier : `fonction_522=ok`, `adresses_sans_cle=0`, `cles_perimees=0`,
  `doublons=0`, `doublons_registre=0`. Essayé sur la copie : tout à 0.
- `4-appliquer.sh` refuse de partir sans un essai réussi ET une épreuve de la 522 réussie le jour même
  (`.captures/abreviations-adresse/epreuve-copie-prod.log`, aucun ✗ ni ⛔).

### 28/11/2026, 10h35 — la pile de cartouches à sa taille normale si la ligne le permet (`708e9bd4`)
- **`708e9bd4`** — taille normale par défaut. Le format réduit d'aujourd'hui (`psl-pile--serree`) n'est pris que si la pile, en taille normale :
  - allongerait la ligne ;
  - sortirait de sa colonne (« Ouvrir ») ;
  - ferait tronquer un texte qui ne l'est pas en réduit.
  - La mesure (`formatPile.ts`, appelée par un `useLayoutEffect` de `BlocPreavisAccueil`) est refaite après chaque rendu et à chaque changement de
    largeur, avant l'affichage.
  - Ordinateur : une ligne à deux rendez-vous dont la pile est normale perd le minimum de 52 rem du texte (`:has`), la mesure garantit qu'aucun
    texte n'est tronqué. Téléphone : la réduction ne vaut que pour une pile réduite.
  - Mesuré : à 1440 px, le bail 544 (3 cartouches) est en taille normale, 13,6 px, hauteur et « Ouvrir » intacts ; les lignes à 2 cartouches aussi.
    Les lignes « Sans » à 3 repères restent réduites ; tout est réduit à 390 px (la taille normale y allongerait la ligne). Passage 1440 ↔ 390 px
    recalculé.
- Contrôles : `npm test` VERT (1 898 fichiers, 28 406 tests, 21 ignorés ; `.captures/preavis-format-pile/npm-test.txt`) ; `tsc` = 0.
  - Chrome, préavis de test, 1440 et 390 px, clair et sombre. Aucune requête non GET.
  - Captures `.captures/preavis-format-pile/`. ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 10h48-11h14 — MISE EN PRODUCTION de `a69fb55b` (migration 522), lancée par Arno
- Contrôle 522 en lecture seule : 0 doublon, 0 clé changée.
- Copie de la production et épreuve de la 522 : 0 erreur, 3 refus, 2 acceptées ; copie effacée.
- Sauvegarde `/home/ubuntu/sauvegardes/2026-11-28_1059` ; `3-essai.sh` : ESSAI RÉUSSI.
- `4-appliquer.sh` : « MISE À JOUR RÉUSSIE — a69fb55b en service », 522 appliquée 1/1.
- `5-verifier.sh` : « ÉTAPE E RÉUSSIE » (`fonction_522=ok`, 0 adresse sans clé, 0 doublon, copropriétés 16/16, alertes servies).
- Version d'avant (retour arrière du code) : `568344f0`. La 522 reste compatible avec elle (aucune table ni colonne changée).

### 28/11/2026, 11h43-11h47 — lots vacants : des BIENS, et le détail par type (`ad11dca5`, `a5107e9c`)
- **Constat** : `e0af8a0d` comptait des LOTS en écartant les annexes rattachées. Seul « Détacher » (`annexe_detachee_le`) rendait une annexe
  indépendante. Une annexe sortie de sa fiche par un bail (fiche autonome `gestion_bien_regroupement` : orphelin, autre locataire, scission) restait vue
  comme rattachée et n'était jamais comptée. Les cas (a) à (d) d'Arno étaient déjà justes ; le trou était les fiches autonomes.
- **`ad11dca5`** — on compte des BIENS, découpés comme `lireFiche` : fiche autonome ouverte, sinon annexe détachée seule, sinon fiche du lot principal.
  Un bien est vacant si aucun de ses lots n'a de locataire en place. Une fonction pure (`biensVacants`), une lecture (`lireLotsPourVacance`).
- **`a5107e9c`** — « Location (Lots vacants : 15 dont 10 logements et 5 parkings) ».
  - Type = lot de tête : catégorie, sinon la nature WIPPIMMO (box ; parking, garage → parking ; cave ; appartement, maison, studio… → logement ;
    sinon la nature telle qu'enregistrée ; rien ou « A renseigner » → « lot à renseigner »).
  - Pluriel : + s sauf s, x, z ; en plus -al → -aux, -au, -eau, -eu → x (« locaux commerciaux »).
- Recette : « Lots vacants : 88 dont 70 logements, 10 parkings, 1 local, 3 locaux commerciaux et 4 lots à renseigner ». Le total est inchangé, la recette
  n'ayant qu'une annexe rattachée, une détachée et aucune fiche autonome.
- **`.captures/maj/0-controles-vacants-lecture-seule.sh`** (+ `lecture-vacants.sql`, hors git) : la même règle en SQL, en lecture seule. Essai sur la
  recette : 88, même décompte, et la même liste de biens que l'application, bien par bien.
  Production : `bash .captures/maj/0-controles-vacants-lecture-seule.sh` (À LANCER PAR ARNO).
- Contrôles : `npm test` VERT après chaque commit (dernier : 1 898 fichiers, 28 417 tests, 21 ignorés) ; `tsc` = 0.
  - Chrome, `/admin/location`, 1440 et 390 px, clair et sombre. Captures `.captures/lots-vacants-biens/`. ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 11h59 — page Location : sous-titre vide (`97ca2f40`) ; « local » = « locaux commerciaux » (`cb2c6c35`)
- **`97ca2f40`** — le texte « L'espace de l'équipe location : … » est retiré (accord explicite d'Arno pour CE texte). La ligne reste, vide, à la hauteur
  exacte du texte d'avant (`CSS_INTRO_VIDE`, page.tsx), mesurée au pixel près : 3 lignes ≤ 412 px ; 2 lignes de 413 à 759 px et de 768 à 999 px ;
  1 ligne de 760 à 767 px et ≥ 1000 px. Balayage 320 → 1920 px : aucun écart ; recherche et tuiles aux mêmes coordonnées. EnTetePage n'est pas touché.
  - Piège évité : deux enfants texte dans `<style>` faisaient échouer l'hydratation (alerte de Next) ; une seule chaîne.
- **`cb2c6c35`** — décision d'Arno : la catégorie « local » et la nature « Local commercial » sont un seul type, « locaux commerciaux ». Le script
  `.captures/maj/0-controles-vacants-lecture-seule.sh` (via `lecture-vacants.sql`) fait le même regroupement. Recette : 88 dont 70 logements,
  10 parkings, 4 locaux commerciaux et 4 lots à renseigner. Le seul « local » de recette est le lot 439 (« 20 rue ESSAI ENCART local », essai, jamais occupé).
- Contrôles : `npm test` VERT après chaque point (dernier : 1 899 fichiers, 28 421 tests, 21 ignorés) ; `tsc` = 0.
  - Chrome 1440 et 390 px, clair et sombre. Captures `.captures/location-intro-vide/`. ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 12h17 — téléphones, fiche syndic (`9ec784e8`, `92bbaaec`, `a7fbbb03`, `8268523d`)
- **Point 4 (`8268523d`, commité en premier)** — « 43 Avenue Marceau · 43 avenue Marceau · … » : PAS des doublons en base. La copropriété 157 a une principale et
  3 secondaires distinctes ; la fiche syndic de la Location écrivait l'adresse de CHAQUE BIEN. Affichage corrigé (une adresse une fois, clé de la 522).
  - Vrais doublons dans une même copropriété, en recette : 277 « 12 ter / 12ter rue des Pavillons », 279 « 70 ter / 70ter rue de la République ». NON corrigés.
  - Production : `bash .captures/maj/0-controles-doublons-adresses-copro-lecture-seule.sh` (lecture seule, À LANCER PAR ARNO ; essai recette : 2).
- **Point 1 (`9ec784e8`)** — `telephoneLisible` (telephoneAffichage.ts) : « 01 41 99 12 00 », « +33 1 41 99 12 00 », étranger tel quel ; note ou type gardés
  entre parenthèses. AFFICHAGE seulement ; `tel:` sur les chiffres.
  - 39 fichiers repris (Gestion, Location, Transaction, Internautes, Permis, parcours public, « Mon compte », PDF, mails générés) ; un garde les liste.
  - Les champs de saisie et le texte des mails reçus restent tels quels.
- **Point 2 (`92bbaaec`)** — fiche syndic Location ET Gestion : une ligne par téléphone et par e-mail, « Copier » au bout de chacune.
  - Chaque e-mail porte une case à cocher et « Écrire depuis gestion@ ». « Écrire aux adresses sélectionnées (N) » ouvre UN mail, toutes les adresses en « À ».
  - Mécanique : `ContexteEcriture.autres` ; `SelectionMails.tsx` est partagé par les deux fiches. Droit d'envoi : comme 7b5715a6.
- **Point 3 (`a7fbbb03`)** — « Copropriétés suivies : N · 14 lots en gestion dont … » (comptage par biens, biens EN GESTION seulement — choix de Claude).
  - Un encadré par copropriété : résidence, adresses (principale puis triées) avec « N lots », total. Un clic ouvre la fiche copropriété.
  - Les liens des biens restent en bas de l'encadré. `biensParAdresse` (point 4) est retirée, remplacée.
  - Serveur : `resumerCoprosSyndic` ; la fiche syndic lit en plus le nom de la résidence et la clé d'immeuble des lots.
  - ⚠️ L'ancien fichier d'essai du point 4 a été supprimé par `rm` (au lieu de `git rm`) puis réécrit : suivi par git, rien de perdu.
- Contrôles : `npm test` VERT après chaque point (dernier : 1 902 fichiers, 28 478 tests, 21 ignorés) ; `tsc` = 0. Aucune migration.
  - Chrome, Location › syndic 2 et 54, Gestion › Syndics › TEST ARNAUD, 1440 et 390 px, clair et sombre. Aucun mail envoyé, aucune requête d'écriture.
  - Captures `.captures/fiche-syndic-coordonnees/`. ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 12h54 — fiche syndic : bloc Coordonnées (`ba30896b`) et actions à droite (`377ac55e`)
- Décision d'Arno : la ligne « Fiches des biens : bien n° … » reste en bas de chaque encadré de copropriété.
- **`ba30896b`** — Location › fiche syndic, bloc « Coordonnées » en deux colonnes serrées : adresse complète puis note ; téléphones puis e-mails. À 390 px, empilé.
  - Rue, code postal ou ville manquant : « Adresse incomplète — à compléter » en orange, avec un lien `/admin/gestion?ecran=syndics&syndic=N`
    (EcranSyndics ouvre désormais le syndic désigné par l'adresse). Rien n'est inventé.
  - La fiche Gestion est un formulaire : sa disposition est inchangée.
  - Recette, 7 syndics sans rue : 49, 50, 54, 55, 56, 57, 58.
  - Production : `bash .captures/maj/0-controles-syndics-sans-rue-lecture-seule.sh` (lecture seule, À LANCER PAR ARNO ; essai recette : 7).
- **`377ac55e`** — « Copier », case, « Écrire depuis gestion@ » regroupés au bord DROIT, même position d'une ligne à l'autre (Location ; la Gestion l'était déjà, gardé par essai).
- Contrôles : `npm test` VERT après chaque point (dernier : 1 902 fichiers, 28 485 tests, 21 ignorés) ; `tsc` = 0.
  - Chrome, syndics 56, 49 et 2, Location et Gestion, 1440 et 390 px, clair et sombre. Aucun mail, aucune requête d'écriture.
  - Captures `.captures/fiche-syndic-coordonnees-2/` (fichiers temporaires dans `.captures/`, effacés). ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 13h06 — « Copropriétés suivies » : le décompte à droite (`955821f5`)
- **`955821f5`** — en-tête : « Copropriétés suivies : N » à gauche, le décompte à droite, sans « · ».
  - Même bord droit que les « N lots » des encadrés (`padding-right:15px` = bordure 1 px + 14 px) et même police (classe `loc-copro-n`).
  - À 390 px, le décompte passe sous le titre, à droite, coupé entre les mots.
  - Mesuré : 1388 px à 1440 px, 338 px à 390 px ; 16 px, graisse 700. Cas à plusieurs types injecté au navigateur seulement (aucun en recette).
- Contrôles : `npm test` VERT (1 902 fichiers, 28 485 tests, 21 ignorés) ; `tsc` = 0. Chrome, syndics 56 et 54, 1440 et 390 px, clair et sombre.
  - Captures `.captures/fiche-syndic-compte/`. ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 13h18 — fiche syndic : « Copier » aligné (`c4065cbb`), collaborateurs (`96262b6e`), retour à l'origine (`eac573f7`)
- **`c4065cbb`** — sur une ligne de téléphone, « Copier » est suivi de la place INVISIBLE (aria-hidden) de la case et d'« Écrire » : il tombe dans la
  colonne de celui des e-mails (Location et Gestion). Sans droit d'envoi, rien n'est réservé. Gestion à 390 px : la ligne du téléphone standard passe à la ligne.
- **`96262b6e`** — sous « Total », les contacts du syndic affectés à la copropriété (gestion_syndic_contact_copropriete, déjà lue) :
  « Fonction : Civ Prénom NOM », téléphone, e-mail. Aucun : « Aucun collaborateur du syndic affecté à cette copropriété ».
- **`eac573f7`** — trois endroits corrigés :
  - la fiche syndic (Location) ouvre la fiche copropriété EN FENÊTRE sur place ; fermer : même défilement, relue ;
  - `EcranCoproprietes` (`?ouvrir=`, depuis la recherche de l'accueil) : `retourVersOrigine()` à la fermeture ;
  - `EcranSyndics` (`?syndic=N`, lien « à compléter ») : idem.
  - Les autres fiches copropriété s'ouvraient déjà en fenêtre sur place.
- Flake vu une fois : `serverOnly.guard.test.ts` ENOENT `__garde_eslint_tmp__.ts`. Même cause que celle documentée pour `dateSortieUnique` (FLAKES_CONNUS),
  pas encore corrigée pour ce garde ; vert seul et à la passe suivante. Non traité (hors lot).
- Contrôles : `npm test` VERT après chaque point (dernier : 1 903 fichiers, 28 494 tests, 21 ignorés) ; `tsc` = 0.
  - Chrome, syndics 56, 49 et 2, 1440 et 390 px, clair et sombre. Rien enregistré (« Fermer » et « × » seulement), aucun mail.
  - Captures `.captures/fiche-syndic-13h18/`. ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 13h36 — le total à droite, qui déplie les biens en gestion (`f4a02286`)
- **`f4a02286`** — « Total : … en gestion » à droite, au bord des « N lots », même police. C'est un bouton ▸ / ▾, replié par défaut, qui n'ouvre pas la fiche copropriété.
  - Déplié, une ligne par bien en gestion, en trois colonnes : propriétaires « NOM Prénom / … » (et lot, bâtiment, étage) | locataires en place ou « Vacant » | « Historique ».
    `adresseHistoriqueDuBien`, même style que les boutons existants.
  - Liens discrets vers `/admin/location/proprietaire/N` et `/admin/location/locataire/N`. « ← Retour » ramène à la fiche syndic au même défilement :
    l'état déplié est inscrit par `useEtatRetour` ; mesuré 780 → 780 px.
  - Serveur : `detaillerBiensCopro` (adressesCoproSyndicRepo.ts, lecture seule) ; `ResumeCopro.biens`.
- Contrôles : `npm test` VERT (1 904 fichiers, 28 498 tests, 21 ignorés), après une passe où le flake connu PreavisAccueil « photo … REVIENT » est apparu
  (vert seul) ; `tsc` = 0.
  - Chrome, syndics 2 et 56, 1440 et 390 px, clair et sombre. Rien enregistré.
  - Captures `.captures/fiche-syndic-13h36/`. ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 13h50 — intitulés des colonnes de la liste dépliée (`92254c84`)
- Fiche syndic (Location), liste dépliée sous le total : une ligne d'intitulés `svv-label` « PROPRIÉTAIRES » | « LOCATAIRES » | (rien) sur la grille.
  À 390 px, plus d'en-tête : « Propriétaires : » / « Locataires : » devant chaque groupe. Deux propriétaires sont désormais sur une ligne.
- Contrôles : `npm test` VERT (1 904 fichiers, 28 499 tests, 21 ignorés) ; `tsc` = 0. Chrome, syndics 2 et 56, 1440 et 390 px, clair et sombre.
  - Captures `.captures/fiche-syndic-13h50/`. ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 14h00 — fiche syndic : libellés (`8fd08db0`) ; points 2 à 4 EN ATTENTE de deux décisions d'Arno
- **`8fd08db0`** — Location : « Coordonnées du syndic », « Téléphone standard », « E-mail contact », « Contacts du syndic ».
  Gestion : « Coordonnées et contacts du syndic », « E-mail contact », « Contacts du syndic ».
- **Points 2 à 4 (boutons « Modifier », une seule base) NON FAITS, en attente.**
  - Constat : la seule voie d'écriture est la fenêtre de la fiche syndic de la Gestion (PUT `/api/admin/gestion/syndics/[id]`, module Gestion exigé,
    `enregistrerSyndic`). Elle modifie déjà adresse, téléphones, e-mail, note et contacts. Retrait d'un contact : `parti_le` / `retire_le`, affectations retirées, journal.
  - Manques : (a) le cabinet n'a que 2 téléphones + 1 e-mail, sans libellé — des listes avec libellé exigeraient une migration 524 ;
    (b) cette fenêtre n'a pas de récapitulatif « Ce qui change ».
  - Questions posées à Arno :
    ① migration 524 (coordonnées du cabinet en liste, libellées) ou garder 2 téléphones + 1 e-mail ;
    ② ouvrir LA fenêtre de la Gestion depuis les deux « Modifier », récapitulatif ajouté pour la Gestion aussi, ou pour la Location seulement.
- Contrôles : `npm test` VERT (1 904 fichiers, 28 500 tests, 21 ignorés) ; `tsc` = 0. Chrome, syndic 56, Location et Gestion, 1440 et 390 px.
  - ⚠️ Ne pas lancer `npm test` dans un shell où `.env` est chargé : les essais du stockage (pieceEntrante) échouent alors (constaté, puis vert en shell propre).
  - ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 14h00 (suite) — fiche syndic : « Modifier » (points 2 à 4) après les décisions « 1A » et « 2A » ; migration 524
- Décisions d'Arno (28/11/2026) : les deux « Modifier » de la fiche syndic Location ouvrent LA fenêtre de la Gestion (aucune copie), celui des contacts
  directement sur les contacts ; sans droit Gestion, ni bouton, mais une mention. **1A** : migration **524** (la 523 reste à la 361), coordonnées du
  cabinet en liste libellée (« Standard », « Contact » par défaut). **2A** : récapitulatif « Ce qui change » avant « Enregistrer », dans cette fenêtre,
  quelle que soit la page.
- **`e6f4e81a`** (point 2) — migration `524_gestion_syndic_coordonnees_cabinet.sql` (table `gestion_syndic_coordonnee_cabinet`, recopie des 2 téléphones
  et de l'e-mail, rien d'effacé, retrait = `retire_le`, rejouable) ; les colonnes `telephone`, `telephone_2`, `email` restent tenues à jour (premières
  valeurs). Fenêtre : « + téléphone », « + e-mail », « × », libellés en menus ; « Ce qui change » ; « Modifier » sur « Coordonnées du syndic » (Location).
  Sans la table : comme avant, et refus avant écriture au-delà de 2 téléphones / 1 e-mail.
- **`3e392de7`** (point 3) — « Modifier » sur « Contacts du syndic » (fenêtre ouverte sur les contacts). « Supprimer ce contact » renommé « Retirer ce
  contact » (mot d'Arno, même geste) : la confirmation liste ses copropriétés et dit « Ses mails et son historique restent. ». Journal : une ligne
  `syndic_contact_retire` par copropriété, une ligne `syndic_contact_retrait_fiche` au contact (entité « annuaire ») qui les nomme.
- **`d973f447`** (point 4) — une table dérivée commune `sqlCoordonneesCabinet` (`app/lib/gestion/coordonneesCabinetRepo.ts`), lue par tous les
  lecteurs : anti-doublon, Gestion › Syndics, recherche Location, parties syndicales, destinataires d'envoi (20 %, « Écrire depuis gestion@ »),
  suggestions de destinataires, « ancien contact », biens des clients, contacts d'un bien (tâches), tuile « syndic connu ». Droit : la route PUT de
  la Gestion exige le droit Gestion (épreuve `syndicDroitGestion.test.ts`).
- **524 en recette** : épreuve sur une copie jetable de la recette (`.captures/migration-524/epreuve-copie-recette.log` : 11 valeurs recopiées à
  l'identique, colonnes intactes, 2e et 3e passes sans effet, plan vide après, refus de la table) ; appliquée deux fois sur `svav_recette` ; inscrite
  au registre (origine `mise_a_jour`, commit `e6f4e81a`).
- 🔴 **Épreuve sur une copie de la PRODUCTION (état 522) : À LANCER PAR ARNO** (je ne touche pas la production) :
  `bash .captures/migration-524/copier-prod.sh`, puis `bash .captures/migration-524/epreuve.sh > .captures/migration-524/epreuve-copie-prod.log`,
  puis me dire « copie faite » (je lis le journal et j'efface la copie).
- Chrome (recette, syndic _TEST 54, ordinateur et 390 px, clair et sombre) : adresse remplie par les suggestions, 3 téléphones et 2 e-mails enregistrés ;
  contact « Essai _TEST CONTACT » ajouté, affecté à deux copropriétés _TEST, puis retiré (3 lignes au journal) ; Gestion › Syndics le retrouve par son
  3e téléphone et son 2e e-mail. Aucun mail envoyé. Captures `.captures/syndic-modifier/`.
- Contrôles : `npm test` VERT (1 908 fichiers, 28 533 tests, 21 ignorés), shell sans `.env` ; `tsc` = 0. ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 15h03 — fenêtre de modification du syndic épurée (`29b828c8`)
- Demande d'Arno : « supprimer dans la fenêtre les options qui permettent d'envoyer un mail et de copier, pour faire un formulaire épuré, clean,
  structuré et symétrique ; pareil pour les contacts » — accord explicite pour la FENÊTRE uniquement.
- Ouverte depuis la fiche syndic Location (propriété `epuree`) : ni « Copier », ni case, ni « Écrire depuis gestion@ » dans la fenêtre ; grille
  [Libellé | Valeur | ×], « + téléphone / + e-mail / + note » alignés, rue puis code postal + ville, contacts sur la même grille ; 390 px : libellé
  au-dessus, × à droite. La fiche Location garde ses propres « Copier », cases et « Écrire ».
- 🔴 **Gestion : RIEN retiré.** L'écran Gestion › Syndics n'a aucun endroit hors fenêtre pour copier et écrire : la fenêtre ouverte depuis la Gestion est
  inchangée (actions et mise en page). Si Arno veut la même fenêtre épurée côté Gestion, il faudra d'abord donner un endroit hors fenêtre à ces actions.
- Contrôles : `npm test` VERT (1 908 fichiers, 28 536 tests, 21 ignorés), shell sans `.env` ; `tsc` = 0. Chrome, syndic _TEST 54, fenêtres coordonnées et
  contacts, ordinateur et 390 px, clair et sombre, rien d'enregistré. Captures `.captures/syndic-fenetre-epuree/`. ⚠️ Preuve curl À FAIRE par Arno.

### 28/11/2026, 15h56 — « Nouveau locataire » : la liste « Libre » suit la règle du titre « Lots vacants » (`0780f0e2`)
- Question d'Arno : pourquoi le nombre de biens « Libre » du bloc 2 « Bien loué » n'est pas celui du titre « Location (Lots vacants : N …) ».
- Cause : le titre compte des BIENS (lot principal + annexes rattachées ; libre le jour de la sortie ; un préavis ne libère rien) ; la liste montrait des
  LOTS (annexe rattachée sur sa propre ligne), « Libre » dès qu'aucune occupation n'était sans date de sortie (préavis daté = « Libre »), 20 lignes au plus.
  Recette : titre 88, liste 20 (90 sans la limite = 88 + 1 annexe rattachée + 1 préavis).
- Correction : même source (`lireLotsPourVacance` + `biensVacants`) ; un bien = une ligne, ses annexes rattachées dessous (sélectionnables à part) ;
  annexe détachée = sa ligne ; tous les biens libres listés, puis 20 loués au plus ; « N biens libres » = total du titre. Recette : 88 = 88.
- Requête de comparaison en LECTURE SEULE pour la production : `bash .captures/vacants-libre/comparaison-prod.sh` (SQL :
  `.captures/vacants-libre/comparaison-libre-titre.sql`), non lancée.
- Contrôles : `npm test` VERT (1 908 fichiers, 28 543 tests, 21 ignorés), shell sans `.env` ; `tsc` = 0. Chrome, ordinateur et 390 px, clair et sombre,
  rien d'enregistré. Captures `.captures/biens-libres-titre/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 10h53 — fiche Copropriété, bloc syndic (5 points, un commit chacun ; aucune migration)
- **Point 1 (`86964121`)** — « Adresse principale » en ROUGE (`--color-svv-red` : #a30402 clair, #ff6b6b sombre) ; « biens » reste gris.
- **Point 2 (`e8387500`)** — titre « Annuaire des contacts de cette copropriété » (c'était « Contact(s) syndic de cette copropriété » ; la fenêtre syndic
  garde son propre intertitre, autre écran). Un contact en lignes (`ContactEnLignes`) : civilité Prénom NOM · fonction, le « − » à droite sur la ligne 1 ;
  un téléphone par ligne (par paires), puis un e-mail par ligne. Même présentation dans les résultats de recherche.
- **Point 3 (`a114c669`)** — « + Créer/Rattacher un contact syndic » (c'était « + Rattacher un contact du syndic »), même comportement.
- **Point 4 (`b1a37e3d`)** — le lien « Créer ce contact dans l'annuaire de … » devient un BOUTON pleine largeur blanc « Créer un nouveau contact dans
  l'annuaire syndic » ; ROUGE quand la recherche saisie ne trouve rien (`creerEnAlerte`), éteint dès qu'un résultat revient ou que le champ est vidé ;
  rouge, il reprend le texte cherché dans « Nom » (un e-mail ou un numéro cherché garde sa ligne, comme avant). Animations RÉUTILISÉES sans copie :
  `ccl-rebond` (cases Interne/Externe) puis `pvv-pulsation` (boutons micro du compte rendu), DÉPLACÉES dans `app/globals.css` (une seule définition ;
  `ChampClassement.test.ts` lit désormais le rebond là).
- **Point 5 (`2da88c0f`)** — le formulaire = `ContactEnModification` de la fenêtre syndic (exporté de `FicheSyndic.tsx`, avec `EpureeContexte`), épuré.
  Serveur : une seule écriture, `app/lib/gestion/contactSyndicEcriture.ts` (`insererContactSyndic`, `ecrireCoordonneesContact`), appelée par
  `enregistrerContacts` (fenêtre syndic) ET `creerEtRattacherContactSyndic` (fiche copropriété) ; une seule lecture, `lireContactSaisi` (sortie de
  `validerSyndic`) ; `contactVersSaisie` (sortie de `versSaisie`). Rattachement + journal « cree » inchangés ; l'ancienne forme à plat reste lue.
  Pas d'anti-doublon EN DIRECT dans ce formulaire (celui de la fenêtre syndic dépend de sa fiche entière) : le garde serveur refuse un même nom,
  téléphone ou e-mail, et le motif s'affiche.
- Contrôles : `npm test` VERT (1 908 fichiers, 28 552 tests, 21 ignorés) dans un shell propre ; `tsc` = 0. ⚠️ Shell propre = `env -i HOME PATH USER` :
  sans `USER`, 15 tests de 3 fichiers (`evenements/[id]/route`, `historique/parties/route`, `ficheBienEntiereRepo`) échouent DÉJÀ à `3611926d`
  (prouvé sur un arbre temporaire) — une requête non simulée part vers la base locale ; dette à instruire, non causée par ce lot.
- Chrome (recette, copropriété _TEST 297, syndic _TEST 49), ordinateur et 390 px, clair et sombre : captures et `journal-chrome.txt` dans
  `.captures/copro-contacts-syndic/`. Contact d'essai n° 92 « M. Essai _TEST CREATION COPRO » créé (2 téléphones, 2 e-mails libellés), puis DÉTACHÉ
  de la copropriété par « − » ; il reste dans l'annuaire du syndic _TEST 49 (comme Zoé n° 86) : « Retirer ce contact » passe par la fenêtre syndic,
  qui refuse tant que l'adresse de ce syndic _TEST est incomplète. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 11h24 — vérification du bouton rouge, dates en rouge, habitants en lignes, bouton de note (aucune migration)
- **Point 0 (vérification, aucun commit)** — fiche copropriété 43 avenue Marceau (157, syndic 56) : « jo » → 1 résultat, bouton blanc ; « zzz » →
  « Aucun contact… », bouton rouge (`ccl-rebond, pvv-pulsation` mesurés, échelle puis halo) ; texte effacé → blanc ; clic rouge → Nom = « zzz ». Les 4
  combinaisons. La recherche porte sur civilité, prénom, nom, fonction, téléphones (chiffres, +33 → 0) et e-mails (`contactRepond`). Captures `0-*`.
- **Point 1 (`0d4fb9fe`)** — date d'arrêté des comptes et date de la dernière AGO en rouge (`--color-svv-red`), la date seule, DANS LA FICHE SEULE (règle
  portée par `[data-fcp-ag]` dans `CSS_FICHE_COPROPRIETE` ; la fenêtre de la sortie, qui rend les mêmes composants, ne change pas). Prouvé sur 157 (arrêté)
  et sur la copropriété _TEST 348 (AGO 15/11/2026).
- **Point 2 (`47fd0632` + garde `76a3c00a`)** — « Habitants et gardiens » rendus par `ContactEnLignes` (exporté de `ContactsSyndicCopropriete.tsx`,
  généralisé : badge `avant`, identifiant facultatif ; sa feuille `CSS_CONTACT_EN_LIGNES` partagée) ; « Modifier » à droite sur la ligne 1. Le garde
  `telephoneLisible.test.ts` suit le composant partagé (la fiche ne formate plus de numéro elle-même).
- **Point 3 (`48a81de5`)** — fenêtre syndic (Gestion et épurée) : `BoutonNote` / `etatBoutonNote` — « + note » (fermée) → « − note » (ouverte et vide,
  la referme en vidant les espaces) ; remplie → bouton désactivé + « note remplie » ; une note remplie s'ouvre affichée. Même bouton pour la note d'un
  contact de l'immeuble (seule note de contact de cette fenêtre). Hors fenêtre épurée, le bouton est sous la note (`.fsy-ligne-note`).
- Contrôles : `npm test` VERT (1 908 fichiers, 28 559 tests, 21 ignorés), shell propre `env -i HOME PATH USER` ; `tsc` = 0 ; ESLint sans nouveau
  problème. Chrome, ordinateur et 390 px, clair et sombre, RIEN d'enregistré (toute requête non-GET bloquée ; la note tapée « _TEST » jamais validée).
  Captures et journaux dans `.captures/copro-11h24/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 11h50 — recherche surlignée, « dans cette copropriété », aucun contact en rouge, « Sera rattaché à la copropriété » (aucune migration)
- **Point 0 (`b9cbeaac` + garde `c14204f4`)** — en recette, tous les e-mails d'essai sont « a.jorel+…@sansvisavis.com » : « jo » trouve toujours un contact
  par son e-mail (bouton blanc, correct). Chaque résultat SURLIGNE ce qui répond (`<mark data-csc-trouve>`), avec les règles de la recherche sorties dans
  `app/lib/gestion/rechercheContactSyndic.ts` (`motsRecherche`, `chiffresRecherche`, `morceauxSurlignes`), utilisées par `contactRepond` (serveur,
  comportement inchangé) ET par l'écran. Champs cherchés inchangés. Chrome sur 157 : « jo » → 1 (Olivier FABRE, « jo » surligné dans l'e-mail) ;
  « dupont », « zzz » → rouge (ccl-rebond, pvv-pulsation) ; effacé → blanc ; clic rouge → Nom « zzz ».
- **Point 1 (`fe04a035`)** — « N bien(s) du portefeuille dans cette copropriété » (seule occurrence ; c'était « dans cet immeuble »).
- **Point 2 (`7cbe96d0`)** — aucun contact du syndic : « Aucun contact du syndic affecté à cette copropriété. » en rouge, 1,5 em d'espace, et « + Créer/
  Rattacher un contact syndic » rouge qui pulse — la MÊME règle CSS que le bouton du point 0 (sélecteurs ajoutés à la règle, une seule animation).
  Un contact rattaché : mention retirée, bouton blanc.
- **Point 3 (`773d1d44`)** — VÉRIFIÉ AVANT : le rattachement réel est à la copropriété (`gestion_syndic_contact_copropriete.copropriete_id`, toutes
  adresses), jamais à une adresse ; seul le texte était faux. « Sera rattaché à la copropriété <Nom saisi dans Identité> », sinon « … à cette
  copropriété » (`phraseRattachement`), suivi à chaque frappe ; `ContactEnModification` reçoit la phrase par `rattacheTexte` (la fenêtre syndic garde
  `rattacheA`).
- Contrôles : `npm test` VERT (1 909 fichiers, 28 570 tests, 21 ignorés), shell propre `env -i HOME PATH USER` ; `tsc` = 0. Chrome, ordinateur et 390 px,
  clair et sombre, RIEN d'enregistré (toute requête non-GET bloquée ; le nom de copropriété tapé jamais validé). Captures et `journal-chrome.txt` dans
  `.captures/copro-11h50/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 12h04 — e-mail en doublon dans l'annuaire d'un syndic ; blocs numérotés (aucune migration)
- **Point 1 (`13322138` + correctif `19a93f78`)** — règle PURE `app/lib/gestion/doublonEmailSyndic.ts` (`doublonsEmail` : contacts ACTIFS du MÊME syndic,
  sans casse ni espaces autour, chaque e-mail, seulement les NOUVEAUX ; `doublonsEmailAcceptes` = confirmation par e-mail). Fenêtre partagée
  `DoublonEmailSyndic.tsx` (`FenetreDoublonEmail`) : titre « Cette adresse e-mail est déjà utilisée par un contact de … », le contact existant
  (`ContactEnLignes`, l'adresse en rouge `emailsEnRouge`), ses copropriétés, « Utiliser ce contact existant » / « Créer quand même ce nouveau contact » /
  « Annuler ».
  - Fiche copropriété : le SERVEUR décide au « Valider » (`creerEtRattacherContactSyndic` rend `etat: 'doublon_email'`, rien d'écrit) ; « Utiliser » =
    `rattacher-contacts-syndic` ; « Créer quand même » journalisé (motif « doublon d'e-mail accepté : … »). Le même e-mail ne fait plus partie du refus sec
    `doublonDansLAnnuaire` (nom et téléphone : inchangés). Le refus « e-mail d'un AUTRE syndic » reste, mais exclut désormais CE syndic (`19a93f78`,
    constaté au Chrome : il refusait « Créer quand même »).
  - Fenêtre syndic : contrôle à l'écran au « Valider » du contact (`ContactEnModification` : `autresDuSyndic`, `onUtiliserExistant` → « revient sur ce
    contact ») AVANT l'avertissement orange ; serveur : `doublonsEmailDeLaSaisie` (syndicRepo) refuse sans confirmation (`doublonsEmail` rendu par les
    routes, la même fenêtre s'ouvre ; « Utiliser » retire un contact nouveau de la saisie), journal `syndic_contact_doublon_email_accepte`. Un e-mail
    confirmé n'est plus redemandé par l'avertissement orange pour les contacts du même syndic.
  - Doublons existants en RECETTE : **0** (lecture seule). Production : `bash .captures/maj/0-controles-doublons-email-syndic-lecture-seule.sh`
    (SQL `.captures/doublons-email-syndic/doublons-lecture-seule.sql`, même modèle et mêmes verrous que 0-controles-lecture-seule.sh), NON lancé. Aucun
    doublon corrigé, aucune contrainte en base (la 334 a retiré l'index unique ; un doublon confirmé reste possible).
- **Point 2 (`37324188`)** — pastilles numérotées (`numerosDesBlocs`, `PastilleBloc`) : 1 Adresses, 2 Identité, 3 Digicodes, 4 AG et arrêté des comptes,
  5 Habitants et gardiens, 6 Syndic ; hors copropriété : 1 à 4 (ni AG ni Syndic). Fond `--color-svv-ink`, chiffre `--color-svv-surface` (inversés en sombre).
- Contrôles : `npm test` VERT (1 910 fichiers, 28 591 tests, 21 ignorés), shell propre `env -i HOME PATH USER` ; `tsc` = 0 ; ESLint sans nouveau
  problème. Chrome (4 combinaisons) : fiche 157 (serveur → fenêtre, RIEN écrit ; Annuler garde la saisie), fenêtre du syndic 56 (fenêtre, Annuler,
  Utiliser → Olivier FABRE ouvert ; jamais « Valider » au pied), copropriété _TEST 297 : contact _TEST n° 93 « _TEST DOUBLON ACCEPTE » créé malgré le
  doublon puis DÉTACHÉ (il reste dans l'annuaire du syndic _TEST 49), Claire _TEST n° 81 rattachée par « Utiliser » puis détachée. Captures et journal
  `.captures/copro-12h04/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 12h31 — la date d'arrêté des comptes centrée sur sa ligne (`44f0a7b9`, aucune migration)
- Fiche copropriété seule (règle portée par `[data-fcp-ag]` dans `CSS_FICHE_COPROPRIETE`, `:has(> strong[data-arrete-valeur])`) : la ligne en flex, le
  libellé à gauche, la date (rouge) centrée dans le reste de la ligne, alignée sur la ligne de base du libellé ; trop étroit, elle passe dessous, centrée.
  « non renseignée » et la fenêtre de la sortie : inchangées. La ligne « Dernière AGO » n'a PAS cette forme (libellé, date, « — saisie par … ») : inchangée.
- Contrôles : `npm test` VERT (1 910 fichiers, 28 592 tests), shell propre ; Chrome fiche 157 en lecture seule : écart au centre 0 px sur ordinateur
  (clair et sombre) ; à 390 et 320 px la date passe dessous, centrée. Captures `.captures/copro-12h31/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 12h36 — la prochaine AG avant la dernière AGO (`bd5a6458`, aucune migration)
- `PvCopropriete` (AgCopropriete.tsx, mode édition) : le résumé rend « Prochaine AG : … » (cadre vert) PUIS « Dernière AGO : … » ; contenu, styles,
  « + Ajouter une date d'AG » inchangés. C'est le seul endroit où ces deux lignes s'affichent ensemble : fiche copropriété (Location ET Gestion, même
  composant). Non touchés, autre forme : la fiche d'un bien (`AgCopropriete` sans édition : la liste des AG, une par ligne) et « Valider la sortie »
  (`AgSortie` : deux CHAMPS de saisie, « Dernière AGO connue * » puis « Prochaine AGO * », avec leur logique — à dire à Arno).
- Contrôles : `npm test` VERT (1 910 fichiers, 28 593 tests), shell propre ; Chrome fiche 157 (ordinateur, 390 px, clair, sombre), lecture seule.
  Captures `.captures/copro-12h36/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 12h44 — « Prochaine AGO » / « Dernière AGO » calculées à l'affichage (`dc81e107`, aucune migration)
- Règle PURE `resumeAgCopropriete(entrees, aujourdhui)` (agCopropriete.ts) : ligne 1 = la plus proche AGO OFFICIELLE à venir (date ≥ aujourd'hui ; une
  projetée n'y entre plus) sinon « à saisir » (cadre pointillé, sans vert) ; ligne 2 = la plus récente de `derniereAgTenue` (règle inchangée) et des AGO
  officielles PASSÉES (le lendemain de leur date), date et contenu en ROUGE ; historique = toutes les autres, compteur = leur nombre. AGE jamais en
  lignes 1-2. Rien n'est réécrit. « Prochaine AG » → « Prochaine AGO ». « Corriger » (qui n'existait que dans l'historique) suit les deux lignes,
  compact au bout de la ligne. `prochaineAgConnue` reste exportée, plus utilisée par l'écran.
- NON modifiés, à dire à Arno :
  - 20 % (`agosOfficielles` + `agoQuiCompte`) : toutes les dates d'AGO officielles, tenues ou annoncées → cohérent (une AGO annoncée passée compte) ;
  - catégories « à compléter » : « dernière AGO manquante » si AUCUNE AGO officielle → une copropriété qui n'a qu'une AGO à venir n'y figure pas,
    alors que la fiche dit « Dernière AGO : aucune connue » ;
  - « Valider la sortie » (`propositionAg`) et « Date de la dernière AG » d'un bien (`lireAg`) : `derniereAgTenue` seule (une AGO annoncée passée
    n'est pas proposée comme dernière) ; la prochaine proposée = la plus récemment SAISIE à venir (`prochaineAgOfficielle`), pas la plus proche.
- Essai : copropriété _TEST 297, deux AGO d'essai créées par « + Ajouter une date d'AG » (10/06/2025 et 15/12/2026, note « _TEST AGO d'essai (12h44) ») ;
  Chrome avec l'horloge du NAVIGATEUR au 15/12 puis 16/12/2026 (ordinateur, 390 px, clair, sombre). `npm test` VERT (1 911 fichiers, 28 600 tests),
  shell propre. Captures et journaux `.captures/copro-12h44/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 12h57 — arrêté vert, fenêtres numérotées, « Alerte préavis » rouge, calculs AGO alignés (aucune migration)
- **Point 1 (`28060ecf`)** — `ArreteComptes` (fiche copropriété ET « Valider la sortie ») : la date en VERT (`--color-svv-green-ink`), sinon « Saisir
  une date » (`MOT_ARRETE_A_SAISIR`) en ROUGE, centrées dans le reste de la ligne (règle passée de la fiche au composant ; le bandeau d'alerte de la sortie
  garde sa phrase d'un tenant). Le rouge de 0d4fb9fe ne vaut plus que pour la dernière AGO.
- **Point 2 (`36466701`)** — `_composants/PastilleBloc.tsx` (`PastilleBloc`, `numeroter`) + `.pastille-bloc` dans `globals.css` (sortie de la fiche
  copropriété). Fenêtres numérotées : fiche copropriété (1-6, 1-4 hors copro), syndic (1 coordonnées, [2 ajout pendant un ajout], 2|3 portefeuille),
  valider la sortie (1 date, 2 locataires, 3 compte rendu, 4 retenue 20 %, 5 pièces jointes, 6 destinataires), restitution 20 % (montants, locataires,
  partenaires, [mails]), compte rendu de pré-visite consultation (sections présentes) et saisie EN FENÊTRE (1-4 ; la page reste sans numéro), envoi
  ADHOC & MONGA (2), classer ce mail (1 que faire, 2 portée, 3 bien concerné, [4 pièces jointes]), événement de ce mail (onglet Lier, 2), contact externe
  (intervient, [suivi], contact), rattacher ce mail à… (propositions, moteur ; intégrée dans une autre fenêtre : sans numéro), compromis / vente (9),
  fiche apporteur (selon les sections affichées). NON numérotées, à dire : fiche locataire, dossier de location, caractéristiques du bien (déjà
  numérotées par le rond gris `loc-num`, partagé avec les pages Nouveau bien / Nouveau locataire) ; rattachements du fil (6 blocs imbriqués selon l'état
  du menu) ; avant / après (deux colonnes comparées) ; fenêtres aux groupes produits par les données (commissions, coûts, liste détail, conséquences,
  pièces de la conversation, Drive).
- **Point 3 (`24955f9a` + `c564bb7b`)** — filtre « Alerte préavis » : `--color-svv-red` (fond doux, bord, texte, pastille de comptage rouge / blanche
  si choisi) ; cartouches orange des lignes inchangés ; le repère du menu (`cm-pastille-jour`) était déjà dans ce rouge.
- **Point 4 (`c5477ec0`)** — `propositionAg` (« Valider la sortie »), `lireAg` et `AgDuBien` (fiche d'un bien) passent par `resumeAgCopropriete`.
  Preuve : relevé en lecture seule de la recette avant / après (`.captures/ago-alignement/` : `releve-avant.json`, `releve-apres.json`,
  `comparaison.txt`) — module 20 % IDENTIQUE sur 58 copropriétés ; aucune proposition de sortie ni date de fiche bien ne change aujourd'hui en recette.
  `enregistrerAg` (déduplication à l'écriture) garde `derniereAgTenue` ; « copropriété à compléter » inchangée.
- Contrôles : `npm test` VERT (1 912 fichiers, 28 608 tests), shell propre ; `tsc` = 0 ; ESLint sans nouveau problème (ESLint plante en mémoire sur
  `ClasserMail.tsx`, déjà avant ce lot). Chrome (ordinateur, 390 px, clair, sombre), lecture seule. Captures `.captures/demandes-12h57/`.
  ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 13h46 — présentation des contacts (ContactEnLignes) ; ronds gris → pastille partagée (aucune migration)
- **Point 1 (`f169636a`)** — `ContactEnLignes` en GRILLE : badge | nom puis coordonnées (même bord) | action (« − », « Modifier », sur toute la hauteur).
  `ul.csc-grille` partage ses colonnes (subgrid) : un seul bord pour tous les contacts du bloc (badge le plus long). Écran ≤ 600 px : badge au-dessus,
  tout au bord gauche. Sert aux habitants et gardiens, à l'annuaire des contacts du syndic, aux résultats de recherche, à la fenêtre « déjà utilisée ».
- **Point 2 (`da74baa1`)** — interligne 1,3 dans un contact, 14 px entre deux contacts (`ul.csc-grille{row-gap:14px}`).
- **Point 3 (`b73fc018`)** — « Téléphone : » / « E-mail : » (`LIBELLE_TELEPHONE`, `LIBELLE_EMAIL`, discrets) dans une colonne fixe de 5,6 em, la valeur
  ensuite (`.csc-valeur`, qui garde `data-csc-tel` / `data-csc-mail`) ; écran étroit : l'action ne couvre que badge et nom, les coordonnées prennent
  toute la largeur (pas de coupure).
- **Point 4 (`17ac87db`, décision (a))** — `loc-num` (rond gris) remplacé partout par `PastilleBloc` (27 emplois, 10 fichiers ; règle `.loc-num` retirée
  de commun.tsx). Décisions (b) et (c) : rattachements du fil, « avant / après » et groupes produits par les données restent sans numéro.
- Contrôles : `npm test` VERT (1 912 fichiers, 28 611 tests), shell propre ; `tsc` = 0. Chrome (ordinateur, 390 px, clair, sombre) : fiche 157 avec des
  contacts _TEST AJOUTÉS À LA RÉPONSE DE LECTURE dans le navigateur (rien d'écrit en base), pages Nouveau bien / Nouveau locataire. Captures et journaux
  `.captures/contacts-13h46/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 14h16 — fenêtre du syndic (confirmations, note) ; « Nouveau locataire », liste des biens abrégée (aucune migration)
- **Point 1 (`d36fdb06`)** — fenêtre épurée du syndic (ouverte depuis la Location) : toutes les `.fsy-confirmer` (« Retirer ? Le lien passe en
  historique. », Oui / Non d'un contact, « Abandonner les modifications ? »…) → question sur sa ligne, boutons qui se partagent toute la largeur
  (hauteur `--fsy-h`). ⚠️ Constaté : « + Affecter un contact » / « Créer un nouveau contact » ne prenaient PAS toute la largeur (grille à 3 colonnes,
  la 3e vide) → passés sur 2 colonnes pleines sous une copropriété, pour que la confirmation et eux s'alignent. L'encadré « Détacher … de cette
  copropriété ? » (bloc, pas une ligne) n'est pas touché.
- **Point 2 (`7bb05aaf`)** — « + note / − note » puis le champ EN DESSOUS (avant : champ puis bouton), syndic hors ligne des ajouts (fenêtre de la
  Gestion ; l'épurée l'avait déjà au-dessus) et note d'un contact (`ContactEnModification` avec `immeuble` — ⚠️ aucun appelant ne passe `immeuble`
  aujourd'hui : branche corrigée mais pas affichée). La fiche copropriété a son propre champ « Note (interne) », sans bouton : non concernée.
- **Point 3 (`008984b5`)** — `app/lib/location/abregeBien.ts` (`abregerBien`, `resumeAbreges`, `ligneAdresseProprietairesBien`, une seule fonction,
  Location d'abord, import WIPPIMMO à défaut via `categorieDuBien` / `piecesDeType`). `biensPourLocataire` rend en plus `adresse`, `proprietaires`,
  `bien` (ligne et annexes) ; `titre` / `detail` gardés (sélection « Bien : … » inchangée). Choix faits SANS pouvoir demander (à confirmer par Arno) :
  (i) annexes = la ligne « + Cave, Pk (2) » ET une rangée de petits boutons, un par annexe (« Cave Libre »), pour garder « louer une annexe seule »
  (0780f0e2) ; (ii) Garage et Box → « Pk » (famille parking). Recette : un seul bien à annexes (10 rue ESSAI ENCART).
- Contrôles : `npm test` VERT (1 913 fichiers, 28 622 tests), shell propre ; `tsc` = 0 ; ESLint inchangé. Chrome (ordinateur, 390 px, clair, sombre),
  écritures bloquées : syndic 56 (Location, épurée) + même syndic côté Gestion ; Nouveau locataire (108 lignes : 0 « Cave n° … » en tête,
  0 « propriétaire : »). Captures `.captures/syndic-14h16/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 14h48 — numérotation entre adresses, résumé des AGO dans Nouveau bien, contact syndic unique (aucune migration)
- **Décisions sur le lot 14h16** : (1) les petits boutons par annexe restent (rien à changer) ; (2) **`c02e04b4`** — Garage et Box gardent leur nom, seul
  Parking devient « Pk » (Location : `parking_type` box_* = « Box » ; import : « Garage » / « Box » dans la nature ou le type).
- **Point 1 (`28f18072`)** — `avertissementsDeLAdresse` / `avertissementApresSaisieDeLAdresse` / `refusDeLAdresse` (batimentsCopropriete.ts, PUR) : le 1er
  bâtiment d'une adresse comparé aux AUTRES adresses (`nomenclatureEnPlace(connusAutresAdresses(…))`), les suivants au 1er de l'adresse (même confirmé
  contre les autres) ; libres inchangés. Adresse déjà numérotée mais mélangée : nature MAJORITAIRE (le registre n'a pas d'ordre fiable pour les bâtiments
  venus des biens). S'applique quand les bâtiments sont rangés par adresse et que la copropriété a plusieurs adresses ; sinon la règle d'avant. Écran :
  fiche copropriété (`avertissementsSaisie`), champ du bien (`autresAdresses` rendu par `digicodesPourBien`, CreationBien + SectionsLocationFiche). Serveur :
  `digicodesBienRepo` et `coproprieteEcritureRepo` ; chaque confirmation journalisée `batiment_numerotation_confirmee` (batimentsConfirmationRepo.ts),
  APRÈS le dernier refus rendu (piège withTransaction). Fenêtre : « Les autres adresses de cette copropriété utilisent des chiffres (1, 2…). Confirmer
  « A » ou modifier ? » / « Le premier bâtiment de cette adresse utilise des lettres (A, B…). Confirmer « 1 » ou modifier ? » ; boutons inchangés
  (« Corriger » / « Confirmer cet intitulé »). ⚠️ RECETTE : copropriété **_TEST n° 502** « 1 rue _TEST NUMEROTATION » (4 adresses en chiffres 1 à 8, 5e
  adresse « 9 rue _TEST NUMEROTATION » sans bâtiment), écrite en SQL (le rattachement par la parcelle ne vise pas une adresse fictive) — GARDÉE pour
  qu'Arno rejoue le cas ; rien d'autre n'a été enregistré (Nouveau bien jamais enregistré).
- **Point 2 (`a6b5f664`)** — `LignesResumeAgo` (AgCopropriete.tsx) : les deux lignes « Prochaine AGO » (vert) / « Dernière AGO » (rouge) de la fiche,
  un seul composant ; affiché dans `AgDuBien` (Nouveau bien ET Modifier le bien, même composant) dès qu'une copropriété est reliée, relu quand elle
  change. « Dernier PV », « Dernière AGO, pour information » et « + Ajouter un PV d'AG » restent (aucun retrait — doublon visuel possible avec la ligne
  « Dernière AGO » : à trancher par Arno).
- **Point 3 (`d59f9e22`)** — formulaires de contact syndic propres remplacés (les DEUX trouvés) : `BlocSyndicBien` (Nouveau bien / Modifier le bien) et
  `SyndicConnuLocation` (détail du syndic « déjà connu », fenêtre syndic de la Location). Les autres écrans utilisaient déjà le composant (fiche syndic,
  fiche copropriété). Serveur : `creerContactSyndic` (contactsSyndicCoproRepo.ts) = LA création (verrou, doublon d'e-mail 13322138, e-mail d'un autre
  syndic, nom / téléphone déjà là, `insererContactSyndic` + `ecrireCoordonneesContact`) ; appelée par la fiche copropriété, `ajouterContactSyndic` et
  `rattacherSyndicAuBien` (saisie entière dans `NouveauContactSyndic.saisie`, résumé à plat gardé). Sans copropriété : journal du syndic
  (`syndic_contact_cree`). L'ancienne forme à plat reste lue (enregistrerSyndic) si un écran l'envoyait encore. Contrôle de doublon à l'écran par
  `autresDuSyndic` (`contactsPourDoublonDeLaFiche`) : « Utiliser ce contact existant » le DÉSIGNE pour le bien (Nouveau bien).
- ⚠️ ESLint : le formateur `-f unix` n'existe plus (comparaisons des lots 13h46 et 14h16 sans valeur) ; refaites au format json sur tous les fichiers
  touchés depuis `f169636a^` : aucun écart.
- Contrôles : `npm test` VERT (1 915 fichiers, 28 644 tests), shell propre ; `tsc` = 0. Chrome (ordinateur, 390 px, clair, sombre), écritures bloquées :
  Nouveau bien (A / 1 / B à la 5e adresse ; résumé AGO copropriété _TEST 297 puis 502 ; contact syndic), fiche copropriété 502 (Location). Captures
  `.captures/numerotation-14h48/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 15h31 — arrêté des comptes dans Nouveau bien, fenêtre « Modifier … ? », historique des AG, trame rose du syndic (aucune migration)
- **Décisions (`72bf022f`)** — bloc AG du bien : « Dernière AGO, pour information » RETIRÉE (accord d'Arno, ce doublon seulement) ; « Dernier PV » gardé
  seulement s'il dit autre chose que le résumé (`dernierPvDitAutreChose` : un PV d'AGE, ou un PV d'AGO d'une autre date que la « Dernière AGO ») — donc
  retiré quand c'est la même AGO à la même date. Copropriété _TEST 502 GARDÉE en recette. ⚠️ Ce commit laissait rouge `resumeAgCopropriete.test.ts`
  (texte source) : réparé dans le commit suivant.
- **Point 1 (`ee506cc4`)** — `ArreteComptes` (le composant de la fiche) en tête du bloc AG de Nouveau bien / Modifier le bien, dès que la copropriété est
  en base (`AgDuBienLu.copropriete.id`) ; même route `arrete-comptes`, journalisée ; lue par la fiche, Valider la sortie, les 20 %. Recette : 502 à 30/06.
- **Point 2 (`4fbd153d`)** — `confirmerModification.ts` (PUR : `changement`, première saisie = rien) + `FenetreConfirmerModification` (_composants, sur
  `FenetreCarte`) + `modificationsSyndic.ts` (PUR). Déclenchent la fenêtre : date d'arrêté ; « Corriger » une AG (date, type, note — `changementsAg`) ;
  FENÊTRE DU SYNDIC : nom, adresse, code postal, ville, note du cabinet, chacun de ses téléphones / e-mails enregistrés (modifié ou retiré), et pour
  chaque contact enregistré titre, civilité, prénom, nom, téléphones / e-mails ; FICHE COPROPRIÉTÉ : nom, « hors copropriété » décoché, et pour chaque
  habitant enregistré statut, civilité, prénom, nom, note, téléphones / e-mails. Serveur : `enregistrerArrete`, `enregistrerDateAg`, PUT
  `/syndics/[id]`, `enregistrerCopropriete` refusent sans `confirmeModification` (`a_confirmer` / `aConfirmer`, rien d'écrit). Fiche syndic partagée :
  « Ce qui change » (décision 2A) PUIS la fenêtre — deux étapes, à trancher par Arno. Liste de la fenêtre en rouge (style de `FenetreCarte`).
  Épreuves de FicheSyndic : `passerConfirmationModif` (confirme d'elle-même, comme `passerRecap`).
- **Point 3 (`54bbe5f2`)** — `HistoriqueAg` (sorti de la fiche) ; bloc AG du bien : « Aucune AG enregistrée pour cette copropriété. » (`MOT_AUCUNE_AG`)
  seulement si AUCUNE entrée ; sinon le lien « Afficher l'historique des AG (x) » (lecture, sans « Corriger »). « Aucun PV d'AG enregistré. » DANS
  l'historique déplié de la fiche (sous-liste des PV) : phrase différente, non touchée. Recette : 502 a désormais 3 AG _TEST (2024-03-10, 2025-03-12,
  2027-06-15).
- **Point 4 (`2fe77963`)** — `.trame-syndic` (globals.css, une règle, jetons clair / sombre) : `.fsy` (fenêtre du syndic : consultation, modification,
  choix, création, détail « déjà connu », formulaires de contact), `.loc-syndic-choisi` (encadré du bien + son formulaire de contact), les 3 blocs de
  la fiche syndic Location (`EcransLocation`), le bloc 6 « Syndic » de la fiche copropriété (avec l'annuaire des contacts et « Créer un nouveau
  contact »). « Retirer le syndic » à droite de la ligne du nom (≤ 600 px : dessous, pleine largeur).
- Contrôles : `npm test` VERT (1 918 fichiers, 28 664 tests), shell propre ; `tsc` = 0 ; ESLint (json) sans écart depuis `72bf022f^`. Chrome (ordinateur,
  390 px, clair, sombre). Écritures faites, toutes _TEST : copropriété 502 (arrêté 30/06 → 31/12 → 30/06, trois AG), rien d'autre. Captures
  `.captures/arrete-15h31/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 16h16 — contacts du syndic dans Nouveau bien, trame rose vérifiée, espace avant « + Créer/Rattacher », décisions sur la confirmation (aucune migration)
- **Point 1 (`a4047122`)** — LECTURE : la case devant chaque contact (BlocSyndicBien) appelait `affecterContact` → affectation à la COPROPRIÉTÉ
  (`gestion_syndic_contact_copropriete`) ; aucun lien contact ↔ bien n'existe ni n'est lu (seules tables syndic : copropriété, contact, affectation,
  coordonnées, note du bien ; `syndicContacts` de Modifier le bien n'est jamais relu). Remplacée par `ContactsSyndicCopropriete` (même composant), avec un
  accès aux données remplaçable (`acces` : `chercher` / `poster`). La copropriété a déjà CE syndic → mode « immediat » (gestes de la fiche, sa route) ;
  sinon → « differe » (`contactsSyndicDiffere.ts`, PUR : recherche par `contactRepond` déplacée dans rechercheContactSyndic.ts, rattacher / « − » / créer
  avec doublon d'e-mail) : choix gardés dans `contactsIds` / `nouveauxContacts`, appliqués à la copropriété à l'enregistrement (`rattacherSyndicAuBien`).
  L'ancien « + Ajouter un contact » séparé (14h48) est remplacé par la création du bloc (même composant d'édition). Le bloc porte `CSS_FICHE_COPROPRIETE`.
- **Point 2 (`6398e07d`)** — bloc 6 du 43 avenue Marceau ROSE après rechargement complet, dans les deux tuiles (fond `rgb(252, 231, 243)`, mesuré). Cause
  la plus probable du blanc vu par Arno : la règle vit dans la feuille GLOBALE ; un onglet ouvert avant 2fe77963, ou pendant une compilation ratée de mes
  états intermédiaires (journal du serveur de recette : « changementsSyndic is defined multiple times », etc.), garde l'ancienne feuille jusqu'au
  rechargement complet. Ajout : la recherche / création dans l'annuaire du syndic (`[data-csc-recherche]`, restée grise) prend `.trame-syndic`
  (`.fcp-ajout.trame-syndic`). Vérifiés en clair, sombre, ordinateur, 390 px : fiche syndic Location + sa fenêtre de modification, fenêtre du syndic
  Gestion, bloc 6 (Location et Gestion), recherche de l'annuaire, choix et création de syndic, encadré Nouveau bien et Modifier le bien (bien 436).
- **Point 3 (`47a5d588`)** — `[data-fcp-gestionnaires] > ul.csc-grille ~ [data-csc-ouvrir]{margin-top:1.5em}` : 24 px mesurés, partout où le bloc apparaît.
- **Point 4, décisions (`aa017912`)** — (1) récapitulatif « Ce qui change » = la fenêtre « Modifier ces informations déjà saisies ? » quand une valeur
  déjà saisie change (`recapModif`, « Annuler » / « Confirmer », `confirmeModification` envoyé) ; la fenêtre commune n'y sert plus qu'au refus serveur ;
  (2) `ListeModifications` / `LigneModification` (_composants/FenetreConfirmerModification.tsx, `CSS_MODIFICATION`) : ancienne en `<del>` gris barré,
  nouvelle normale, aucun rouge ; `FenetreCarte` reçoit `contenu` ; (3) alerte lettres / chiffres : « Annuler » / « Confirmer » (repères `data-dcp-corriger`
  / `data-dcp-confirmer` inchangés). La fenêtre « Adresse sans numéro » (« Corriger » / « Confirmer ») n'est PAS touchée — à trancher par Arno.
- Contrôles : `npm test` VERT (1 919 fichiers, 28 670 tests), shell propre ; `tsc` = 0 ; ESLint sans écart. Aucune écriture en base (Nouveau bien jamais
  enregistré, tout s'est fini par « Annuler »). Captures `.captures/contacts-16h16/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 16h49 — libellés des coordonnées, « Annuaire / contacts du syndic », nom du syndic cliquable, « Adresse sans numéro » (aucune migration)
- **Point 1 (`06f2d09c`)** — `ContactEnLignes` : 3e colonne `.csc-etiquette` (le libellé de la coordonnée, à droite ; sans libellé : rien) ; à ≤ 600 px le
  numéro reste d'un seul tenant et le libellé passe sur deux lignes (ce réglage est parti dans le commit du point 2, même fichier). Vaut pour le bloc 6,
  Nouveau bien / Modifier le bien, la recherche, la fenêtre « déjà utilisée », Habitants et gardiens. ⚠️ NON appliqué à la fiche syndic de la Location ni
  au contact ouvert de la fenêtre du syndic : leurs lignes portent l'appel, « Copier » et « Écrire » (les y passer les retirerait) ; elles affichent déjà
  le libellé en tête (« Standard : … »). À trancher par Arno.
- **Point 2 (`2b4bea6c`)** — `ContactsSyndicCopropriete` : bouton « Annuaire / contacts du syndic » (pleine largeur, `.trame-syndic`, ajouté au sélecteur
  partagé `.svv-btn.trame-syndic`) ; liste complète (`tous=1`, `rechercherContactsDuSyndic(…, { tous })`, `rechercheDifferee(…, tous)`), cases cochées
  pour les affectés ; `selectionContactsSyndic.ts` (PUR : différence, phrase avec TOUTES les adresses, prop `adresses`) ; fenêtre `FenetreCarte`
  (Ajoutés / Retirés neutres) ; Confirmer = `rattacher-contacts-syndic` puis `detacher-contact-syndic` (gestes existants, journalisés ; en différé : les
  choix gardés). Recherche : la case grisée « déjà rattaché » retirée (place vide `.csc-case-vide`, mention gardée). Chrome : 43 avenue Marceau en
  lecture (« Annuler ») ; « Confirmer » éprouvé par les tests (la 502 n'a pas de syndic).
- **Point 3 (`89b0bd68`)** — `FenetreFicheSyndic` (location/FenetreFicheSyndic.tsx) : `FicheSyndicLocationVue` (`enFenetre` : sans « ← Location ») au
  centre ; ×, Échap, voile ; défilement rendu ; nom cliquable dans l'encadré du bien (`data-syndic-nom-lien`) ; `peutModifierSyndic` (Nouveau bien : droit
  Gestion ou administrateur ; Modifier le bien : toujours, la page l'exige). Mesuré : centre exact, défilement 1756 → 1756 (ordinateur), 2890 → 2890 (390),
  adresse et contact gardé intacts. Le bloc 6 de la fiche copropriété avait DÉJÀ son nom en lien (ouvre la fenêtre du syndic sur place) : non changé.
- **Point 4 (`e784558f`)** — « Adresse sans numéro » : « Annuler » / « Confirmer » partout (AdresseBien, CreationBien, SectionsLocationFiche,
  CartesPersonnes, FicheCopropriete) ; garde `boutonsSansNumero.test.ts`.
- Contrôles : `npm test` VERT (1 921 fichiers, 28 681 tests), shell propre ; `tsc` = 0 ; ESLint sans écart. Aucune écriture en base. Captures
  `.captures/annuaire-16h49/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 17h16 — biens libres, contacts en lignes dans la fiche syndic, titre « Contact(s) syndic rattaché(s) » (aucune migration)
- **Point 1 (`03d76f4a`)** — Nouveau locataire, bloc 2 : `SEPARATEUR_BIEN` = « — » (abregeBien.ts, était « · ») entouré de `.loc-bien-sep{padding:0 .45em}`,
  propriétaires en `<strong data-bien-proprietaires>` ; à ≤ 600 px seul le séparateur après l'adresse s'efface (adresse / « propriétaires — bien »).
- **Point 2 (`4ad8289a`)** — fiche syndic (Location), chaque encadré « Copropriétés suivies » : les contacts affectés par `ContactEnLignes` (options
  nouvelles : `valeur` habille la valeur — lien d'appel, « Écrire depuis gestion@ » ; `actions` ; `ligne`). Lecture seule ; un clic dans
  `[data-collaborateurs-copro]` n'ouvre pas la fiche copropriété. La fiche syndic de la Gestion n'a pas ces encadrés (sa « Copropriétés suivies » est la
  liste des copros d'UN contact) : rien à y changer.
- **Point 3 (`fc92513d`)** — décision d'Arno : bloc « Contacts du syndic » (Location) ET contact ouvert de la fenêtre du syndic (`ContactOuvert`,
  FicheSyndic.tsx, ses deux variantes) en lignes `CoordonneesEnLignes` : libellé | valeur | libellé de la coordonnée à droite | gestes (`.csc-coord--actions`,
  colonnes fixes ; dans la fenêtre, `.fsy-coords-en-lignes` en subgrid pour aligner « Copier » malgré « Écrire » en plus). Aucun geste retiré ; fenêtre
  épurée : sans gestes, comme avant. `ContactEnLignes`, `CoordonneesEnLignes`, `CSS_CONTACT_EN_LIGNES`, `Surligne`… passent dans `gestion/ContactEnLignes.tsx`
  (ContactsSyndicCopropriete importe FicheSyndic : évite un cycle), ré-exportés à l'identique.
- **Point 4 (`f6c2eb8a`)** — « Contact(s) syndic rattaché(s) à cette copropriété » (`data-csc-titre`, seul porteur) ; garde `titreContactsSyndic.test.ts`.
- ✅ Le long e-mail coupé en fin de mot à 390 px : TRANCHÉ par Arno et traité dans `7727db24` (ci-dessous).
- Contrôles : `npm test` VERT (1 922 fichiers, 28 683 tests), shell propre ; `tsc` = 0 ; ESLint sans écart. Aucune écriture en base (seul POST tenté :
  lecture « parcelle » de la fiche copropriété, bloquée). Captures `.captures/presentation-17h16/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, après 17h16 — décision d'Arno : le libellé SOUS la valeur à 390 px (aucune migration)
- **`7727db24`** — `ContactEnLignes.tsx` : à ≤ 600 px `.csc-etiquette` passe en colonne 2 (sous la valeur, à gauche, .78em) ; `.csc-valeur` en
  `overflow-wrap:normal` (plus jamais coupée au milieu) ; `Surligne coupure` insère un `<wbr>` après « @ » des e-mails (texte lu/copié inchangé, le surlignage
  garde son morceau). Ordinateur inchangé. Vaut pour tous les rendus du composant (fiche copropriété, Nouveau bien / Modifier, fiche syndic Location —
  bloc des contacts et encadrés —, contact ouvert de la fenêtre du syndic). Test `ContactEnLignes.test.tsx`. Chrome : 43 avenue Marceau et syndic 56, ordi
  et 390, clair/sombre (« a.jorel+syndic-duval@ / sansvisavis.com »). `npm test` VERT (1 923 fichiers, 28 686 tests), shell propre ; `tsc` = 0.
  Captures `.captures/libelle-sous-valeur/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 17h52 — une ligne d'espace sous le titre des contacts du syndic (aucune migration)
- **`87183840`** — `ContactsSyndicCopropriete.tsx` : le titre porte `csc-titre` ; `.fcp-sous-titre.csc-titre{margin-bottom:1lh}` (exactement une ligne du
  titre ; `.fcp-sous-titre` partagé par d'autres titres, non touché). Avant le premier contact comme avant la mention rouge (même titre). Chrome : 43 avenue
  Marceau, ordi et 390, clair/sombre — écart titre → premier contact 22 px = hauteur de ligne du titre. `npm test` VERT (1 923 fichiers, 28 686 tests),
  shell propre. Captures `.captures/marge-titre-contacts/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 18h01 — coordonnées collées sous le nom dans la recherche et l'annuaire du syndic (aucune migration)
- **`ad79b73e`** — `ContactsSyndicCopropriete.tsx` (CSS_CSC) : `.csc-choix .csc-l1{min-height:44px}` RETIRÉ (il créait 24 px de vide entre le nom et la
  1re coordonnée) ; case `margin:calc((1.3em - 22px) / 2) 0 0` (centrée sur la 1re ligne du nom ; était `margin-top:11px`, 12 px trop bas). Le libellé
  `.csc-choix` garde `min-height:44px` (cible tactile). Mesuré (43 avenue Marceau, ordi/390, clair/sombre) : nom → coordonnée 1 px, case à ±2 px du centre
  du nom, 16 px entre contacts ; contacts affectés, fiche syndic 56 et ses encadrés : déjà 0-3 px, non touchés. `npm test` VERT (1 923 fichiers,
  28 686 tests), shell propre. Captures et mesures avant/après `.captures/coordonnees-collees/`. ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 18h20 — un seul bouton, un seul formulaire « Annuaire / créer / rattacher contact syndic » (aucune migration)
- **`fe504456`** — `ContactsSyndicCopropriete.tsx` : les deux boutons (« + Créer/Rattacher un contact syndic », « Annuaire / contacts du syndic ») et leurs
  deux formulaires FUSIONNÉS (accord d'Arno) : bouton `[data-csc-ouvrir]` (trame syndic ; `csc-ouvrir--alerte` l'emporte sur la trame,
  `.svv-btn.trame-syndic.csc-ouvrir--alerte`) ; `[data-csc-formulaire]` : recherche CÔTÉ ÉCRAN sur la liste complète (`contactRepond`, une seule lecture
  `tous=1`), cases `[data-csc-contact-choix]`, pile `.csc-boutons-pile` : `[data-csc-creer]`, `[data-csc-valider]`, `[data-csc-fermer]`. Plus de
  « Rattacher à cette copropriété (N) » ni de « déjà rattaché » : la case cochée le dit.
- Création : `creer-contact-syndic` + `rattacher: false` → `creerEtRattacherContactSyndic(…, { rattacher: false })` (coproId null : journal du SYNDIC),
  rend `cree` ; l'écran relit l'annuaire et COCHE le créé ; l'affectation passe par « Valider la sélection » → `rattacher-contacts-syndic` (journal de la
  copropriété). « Utiliser ce contact existant » (doublon) : coché, plus de rattachement immédiat. Différé (Nouveau bien) : `ChoixContacts.enAttente` /
  `SyndicChoisi.enAttente` (ids d'écran `idEnAttente(i)` = -(1000+i)), passés dans `nouveauxContacts` au rattachement ; JAMAIS envoyés au serveur
  (CreationBien ne sérialise que contactsIds / nouveauxContacts) ; `BlocSyndicBien` lit le dernier choix par un ref (la liste relue juste après la
  création le voit). ⚠️ Un contact en attente n'entre pas dans le contrôle de doublon du différé (fiche du syndic seulement).
- Essai RÉEL sur la 502 (seule autorisée) : le syndic d'essai 51 « _TEST SYNDIC CREE DEPUIS COPRO » lui est RATTACHÉ (elle n'en avait pas ; laissé en
  place) ; contact n° 96 « Essai _TEST FORMULAIRE UNIQUE » (formulaire.unique@test-svav.invalid) créé (affecté=0, coché), affecté par Valider/Confirmer
  (affecté=1), doublon d'e-mail → fenêtre (rien écrit), puis « − » (affecté=0 ; il reste dans l'annuaire du syndic 51). 43 avenue Marceau et Modifier le
  bien 436 : lecture, écritures bloquées. `npm test` VERT (1 923 fichiers, 28 689 tests), shell propre. Captures `.captures/formulaire-unique-18h20/`.
  ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 18h41 — décisions sur 18h20, tri des contacts, phrase de création, modification d'un contact déjà créé (aucune migration)
- **Décision (1) `b0e896b6`** — « Valider la sélection » garde sa couleur, GRISÉ tant que la sélection n'a pas changé (`selectionChangee`) ; `.csc-valider{margin-top:.75em}`.
- **Décision (2)** — le syndic d'essai 51 reste rattaché à la 502 (rien à coder).
- **Décision (3) `fa4bf13b`** — `contactsPourDoublonDeLaSaisie` (contactsSyndicDiffere.ts) : le doublon d'e-mail du différé compte les créés EN ATTENTE et les nouveaux
  déjà choisis ; la liste du formulaire (différé) montre ces nouveaux choisis, cochés (elle ne les montrait pas — défaut de fe504456).
- **Point 1 `cef20139`** — `trierContacts` / `ordreApresCreation` (selectionContactsSyndic.ts) : rattachés d'abord puis les autres, NOM puis prénom (fr, sans accents) ;
  calculé à l'ouverture, ne saute pas quand on coche ; un créé se range à la fin des rattachés ; les affectés au-dessus du bouton, même tri.
- **Point 2 `19288ea7`** — `phraseRattachement` : « … et ajouté à l'annuaire du syndic ».
- **Point 3 `45891488`** — LECTURE D'ABORD (Chrome, contact _TEST 96 du syndic 51) : le « Modifier » du bas permettait DÉJÀ tout (titre, civilité, prénom, nom,
  coordonnées et libellés), mais en 4 gestes — « Valider » du contact (qui ne fait que reporter dans la fiche, sans rien dire), l'avertissement « aucun téléphone »,
  « Valider » du pied, « Confirmer » — et « Ce qui change » ne disait que « Contact modifié : <nom> ». ⚠️ Et un syndic à l'adresse INCOMPLÈTE (Duval, rue vide)
  refuse TOUT enregistrement (« Complétez code postal et ville, et la rue ») : cause probable du « on ne peut pas modifier ». Correctif : `.fsy-contact-tete` +
  `[data-fsy-modifier-contact]` (fusion avec le bas) ; `enregistrerContact` (fenêtre) ouvre « Ce qui change » dès le « Valider » d'un contact enregistré ;
  `changementsSyndic` détaille (`lignesContactModifie`, syndics.ts) ; serveur : `journaliserContactModifie` (syndicRepo.ts, `syndic_contact_modifie`, entité
  annuaire, ajout seul) ; Location : `[data-modifier-contact]` par contact → `FicheSyndic departContact` (reposé si les clés d'écran changent après la lecture).
  Essais réels : contact 96 « M. Essai B _TEST FORMULAIRE UNIQUE », titre Comptable, e-mail « Email direct » ; journal n° 47045.
- Contrôles : `npm test` VERT (1 924 fichiers, 28 700 tests), shell propre ; `tsc` = 0 ; ESLint sans écart. Captures `.captures/contacts-18h41/`.
  ⚠️ Preuve curl À FAIRE par Arno.

### 29/11/2026, 19h14 — adresse incomplète du cabinet ; « panne » des bâtiments à l'adresse 53 rue Gaultier (aucune migration)
- **Décision `02051f6b`** — `cabinetModifie` (syndics.ts) : l'adresse complète du cabinet n'est exigée que si le CABINET change (nom, adresse, note, téléphones
  / e-mails) ou à la création ; `validerSyndic(…, { adresseIncompleteAdmise })` ; route PUT `syndics/[id]` relit la fiche ; FicheSyndic idem. Chrome : Duval (rue
  vide), contact modifié → l'envoi part (bloqué par le banc), sans refus d'adresse. Test `syndicAdresseIncomplete.test.ts`.
- **Lecture (signalement de 19h14)** — base : Résidence Marceau Normandie (157) = A, B au 43 avenue Marceau et au 80 rue de Normandie (LETTRES, pas des
  chiffres) ; aucun bâtiment au 53 rue Gaultier, 74 et 76 rue de Normandie. Chrome (Nouveau bien, 53 rue Gaultier, sans enregistrer) : « A » → pas de fenêtre,
  « 1 » → « Les autres adresses de cette copropriété utilisent des lettres (A, B…) », par le « + » du bloc digicodes (qui mène au champ) comme par le champ.
  CAUSE : aucune panne — « A » a la même nature que les autres adresses.
- **`ce56ee13`** — `regleBatimentsEntrees.test.ts` : chaque règle d'Arno cas par cas + garde que chaque entrée passe par la règle (CreationBien,
  SectionsLocationFiche, ChampBatiment, fiche copropriété, serveur bien et copropriété, confirmations journalisées). « Modifier un digicode » ne nomme aucun
  bâtiment ; une annexe n'a pas de champ bâtiment. Nuance : pour les SUIVANTS d'une adresse, la référence est la numérotation MAJORITAIRE de l'adresse (le
  registre ne garde pas l'ordre de création des bâtiments venus des biens), pas strictement « le 1er ».
- Tableau Chrome (`.captures/batiments-19h14/journal-3-tableau.txt`) : Modifier le bien 12 (« 1 » oui, « C » non, ordinateur ; champ replié à 390 px, non
  mesuré) ; fiche copropriété 502 (9 rue : « A » oui, « 10 » non ; 1 rue : « A » oui, « 9 » non ; ordinateur et 390 px). Fiche du bien (Gestion) : non
  atteinte par le script (même composant, garde de test). `npm test` VERT (1 926 fichiers) au 2e passage (1er : flake connu certificatPdf, FLAKES_CONNUS.md).

### 29/11/2026, 20h59 — lignes de téléphone en grille ; accord selon la civilité (aucune migration)
- **Point 1 `9871f1d0`** — FicheSyndic (Location et Gestion) : `.fsy-coord-edit` / `.fsy-coord-cabinet` en GRILLE [Libellé | Valeur + gestes | ×] (était un flex calé en bas : sur
  un téléphone, « Copier » et la place d'« Écrire » passaient sous le numéro et le libellé descendait de 42 px) ; gestes dans une colonne de largeur FIXE
  (`--fsy-actions-w`, 18,5rem avec « Écrire depuis gestion@ » via `.fsy-coord--ecrire`, sinon 8,5rem) ; ≤ 640 px : libellé au-dessus, × face au champ
  (margin-top 21px = l'étiquette). La fenêtre épurée (Location, création) était déjà alignée : ses règles `.fsy-epuree` priment, inchangées.
- **Point 2 `195e3b71`** — `accordContact` / `accorde` (app/lib/gestion/accordContact.ts). Messages repris : Détacher (« Elle/Il/Ce contact reste… »,
  ContactsSyndicCopropriete), « n'est affecté(e) à aucune copropriété » (Retirer ce contact), départ (`departEnLignes`, `boutonDepart` — déjà accordés, repris
  sur la fonction), « Rattaché(e) à » (DoublonEmailSyndic), « Déjà rattaché(e) à » (catalogue), « Sera rattaché(e) à » / « Rattaché(e) à » (ContactEnModification,
  syndic ET immeuble : habitants et gardiens), `phraseRattachement(nom, civilite)` (création). Non touchés : le journal (« Contact X … — il reste » : « il »
  reprend « contact »), « Réintégrer cette personne ? » (neutre). Corrigé au passage : « Son affectation sera retirée » (était « Ses affectation sera retirée »).
- Chrome : 43 avenue Marceau, « − » Mme Mira BERCIER → « Elle reste… », M. Thomas PINCHON → « Il reste… » (Annuler, rien détaché), ordi et 390.
  `npm test` VERT (1 927 fichiers, 28 719 tests), shell propre ; `tsc` = 0 ; ESLint sans écart. Captures `.captures/contacts-20h59/`. ⚠️ Preuve curl À FAIRE.

### 29/11/2026, après 20h59 — décision d'Arno : le 1er bâtiment d'une adresse, par son ordre de création réel (aucune migration)
- **`65529c43`** — `referenceDeLAdresse` (batimentsCopropriete.ts) remplace la majorité dans `avertissementsDeLAdresse` (écran ET serveur : bien, copropriété,
  champ). `BatimentConnu.creeLe` : la date la plus ancienne connue, posée par `coproprieteRepo` — registre `gestion_copropriete_batiment.cree_le`, digicodes
  `min(gestion_digicode.cree_le)` par (adresse, bâtiment), biens : journal `annuaire_lot / batiment_copropriete`, sinon `importe_le`, sinon `cree_le`. Ordre
  introuvable (un numéroté sans date, ou les premiers à égalité de date entre natures) : `nomenclatureEnPlace` pour CETTE adresse. Aucune réécriture, aucune
  migration (526+ non utilisée ; 525 reste réservée à la 361).
- Inventaire recette (lecture) : 35 adresses à bâtiments numérotés ; ordre introuvable : 0 ; référence changée par la règle stricte : 0.
- Chrome (502, 9 rue) : formulaire A (fenêtre, confirmé), 1 (fenêtre, confirmé), B (non), 2 (fenêtre), ordinateur et 390 ; ÉCRIT sur la 502 : A puis 1 (registre,
  21:32:22 puis 21:32:27), puis B (non) et 2 (fenêtre) d'après les dates en base. `npm test` VERT (1 927 fichiers, 28 723 tests). Captures
  `.captures/premier-batiment/`. ⚠️ Preuve curl À FAIRE par Arno.

### 30/11/2026, 12h16 — BUG EN PRODUCTION : la réponse envoyée depuis l'application n'héritait pas du suivi de fond (aucune migration)
- **Constat d'Arno** : fil 40615 « Date d'Intervention SNC RD PROMOTION », mail reçu 63523 (TCPE MAINTENANCE, 30/11 11h54) classé sur 5 biens (dont bien 480,
  19 rue Diderot) ; sa réponse de 12h07, envoyée depuis l'application, restée « À classer · aucun bien rattaché ». Règle (01/10, 13/10, 16/10) : une
  conversation rattachée alimente l'historique de tous ses biens, reçus ET envoyés, sauf « Ce mail uniquement ».
- **Cause (reproduite en recette, transaction annulée, `.captures/suivi-reponses/reproduction-recette-2026-11-30.txt`)** : l'héritage de la relève
  (`heriterLesNouveauxMails`) ne regarde que les messages SANS adresses (`messagesSansAdresses`) ; un envoi de l'application reçoit ses adresses avant
  (`appliquerPartiesEnAttente`, migration 338), à la capture immédiate comme à la relève → jamais vu comme neuf ; il n'héritait qu'au hasard d'un mail
  suivant du même fil. Depuis Gmail directement : héritait.
- **`1e1a160a`** — `heritageReponsesRepo.ts` : `reponsesNonHeritees` (réponses envoyées à qui il manque un bien de la fenêtre vivante qui les couvre, lue comme
  `projeter`) puis `heriterLesNouveauxMails` sur leur fil (liens par `rattacher`, journalisés). Lancée après les intentions du composeur
  (`captureImmediateReelle.appliquerIntentions`) et à chaque relève avant ses retours anticipés (`suiteReleveReel`), fenêtre 3 jours. Exclus : exception
  « ce mail uniquement » sur la réponse, intention du composeur en attente dans le fil, documents CRITERIMMO, **« Transférer » (décision d'Arno réservée)** ;
  un bien « sorti du suivi » n'est pas manquant et la projection sans auteur ne le repose jamais. Événement : déjà tenu (`suivreLeMailDeplace` à l'écriture
  du message ; l'événement de toute la conversation la couvre). Tests `heritageReponses.test.ts`.
- **`3a714bce`** — rattrapage `npm run gestion:heritage-reponses:rattraper -- --essai | --appliquer [--jours=30] [--plafond=2000]` (mode exigé ; l'essai refuse
  de lire sans lecture seule confirmée par la base) ; tests `rattraperHeritageReponsesOptions.test.ts`. Recette (90 jours, essai) : 2 réponses Gmail du fil 690.
- **Scripts (`.captures/maj/`, hors git)** : `0-controles-suivi-reponses-lecture-seule.sh` (fil 40615 par défaut, `FIL=…` ; messages, fenêtres et option,
  exceptions, événements ; sur 30 jours la liste et le NOMBRE de réponses sans tous les biens de leur fond — essai local recette : OK, 0 sur 38 couvertes) ;
  `7-rattrapage-suivi-reponses.sh --essai` puis `--appliquer` (exige un essai réussi du jour, mêmes options, et la sauvegarde du jour de `1-sauvegarde.sh` ;
  le script n'existe sur le serveur qu'après la mise en production de 1e1a160a + 3a714bce). Aucun des deux n'a été lancé sur la production.
- `npm test` VERT (1 929 fichiers, 28 745 tests), shell propre ; `tsc` = 0 ; ESLint sans écart. Aucun écran touché (pas de vérification Chrome).
- **À décider par Arno** : « Transférer » — aujourd'hui un transfert resté dans le fil reçoit le suivi de fond à la prochaine projection du fil (comme tout mail
  du fil) ; la nouvelle passe ne le déclenche pas. Proposition rendue : le traiter comme une réponse (même fil = même conversation), le composeur permettant de
  décocher les biens (« ce mail uniquement »).

### 30/11/2026, 12h46 — fenêtre « Ouvert par » : les nombres comptent l'état choisi (aucune migration)
- **Demande d'Arno** : « le filtre affiche 32 événements sélectionnables alors qu'il n'y a que 20 événements en cours […] on ne doit pouvoir sélectionner
  que 20. » Le nombre d'un collègue était la taille de son ensemble tous états confondus (Alexandra DA SILVA 31 + Arnaud JOREL 1).
- **`1438937e`** — `comptesOuvreurs` (ligneFiltresEvenements.ts) : pour chaque collègue, la longueur de `appliquerFiltres` (la fonction de la liste) sur les
  ensembles du serveur (`tableauBordEvenements` → `idsParFiltre`), avec l'état (En cours défaut / Clôturés / Tous) et les autres filtres actifs ; liste des
  collègues complète, 0 compris ; aucun nombre tant que les ensembles ne sont pas lus. Le `n` rendu par le serveur (`tb.ouvreurs`) reste le total, non affiché.
  « Ouvert par » appliqué en « En cours » ne montre jamais un clôturé (vérifié). Tests `comptesOuvertPar.test.ts` (20 / 12 / 32, Type, Monga).
- Chrome (recette, lecture seule, non-GET bloqués : aucun) ordinateur, 390 px, sombre : En cours 5 / Clôturés 1 / Tous 6 = la liste ; captures
  `.captures/ouvert-par-12h46/`. `npm test` VERT (1 930 fichiers, 28 757 tests), shell propre ; `tsc` = 0 ; ESLint : 3 erreurs anciennes, hors lignes touchées
  (`FenetreOuvertPar.tsx:28`, `GestionVue.tsx:320`, `:1513`). ⚠️ Preuve curl À FAIRE par Arno.

### ⏭️ PROCHAINE ACTION IMMÉDIATE
**Production = `5fd602ee`, migrations jusqu'à 524** (mise en production du 28/11/2026, 15h22-17h02, TERMINÉE — détail ci-dessous).
**519, 521 et 523 inutilisés ; la 361 (`db/migrations-en-attente/`) prendra la 525** (l'outil refuse une migration numérotée SOUS la dernière inscrite,
et la 524 est inscrite en production ; épreuve `migrationsEnAttente.test.ts`).
### 30/11/2026, 14h55-14h56 — honoraires du formulaire locataire : saisis une fois, repris sur la ligne du Suivi et dans le reporting (aucune migration)
- **Demande d'Arno** : « On ne doit pas saisir deux fois la même information, donc quand les honoraires sont connues et autres informations financières, il
  faut qu'elles nourrissent tout le suivi déjà construit. Vérifie et corrige. » puis « vérifie en production, je te parle du client PASGRIMAUD (propriétaire) ».
- **Cause** : le bloc 4 « Suivi commercial » (fiche du locataire Location, fiche du Suivi du mois, Dossier de location) ne lisait que la ligne
  `gestion_location_activite` ; les honoraires du bloc 3 (`gestion_location_conditions_entree` : `hono_total_proprietaire` TTC, `honoraires_agence_centimes`
  TTC) n'y étaient jamais repris (le serveur ne recopiait que loyer et charges). Le reporting (Suivi CA › Location, CRITERIMMO, mois de `date_signature`) lit la
  ligne : formulaire rempli + ligne absente ou vide = rien au CA. Rien ne dépend du propriétaire. Seul « Nouveau locataire » reliait déjà les deux blocs.
- **`f5def5cf`** — règle unique `suivi/formulaireVersSuivi.ts` (HT = TTC ÷ 1,2 au centime, total calculé) ; `suivi/honorairesSuiviRepo.ts`
  (`synchroniserHonorairesSuivi`) appelé par l'écriture unique du formulaire (`conditionsEntreeRepo.ecrire`, création ET modification) dans sa transaction :
  case vide (0) remplie, valeur différente → `RefusHonorairesSuivi` (rien n'est écrit, réponse `ecartsSuivi`) sauf `confirmerHonorairesSuivi` ; journal
  `location_activite` / `location_suivi_honoraires_formulaire` ; jamais `gestion_seule` ni avenant. Ligne NOUVELLE (`enregistrerActiviteBailTx`) aux cases
  vides : prend le dernier formulaire. Écrans : le bloc 4 reprend les honoraires du bloc 3 (`useSuivreBloc3`, `ttcSuiviAvecFormulaire`) sans que la reprise
  compte comme modification d'un bloc vide ; récapitulatif « ancienne → nouvelle » (`RecapEcartsSuivi`) dans les trois fenêtres ; fiche Gestion « Modifier »
  les conditions : la question sur place (« Remplacer et enregistrer ») ; la fenêtre générale d'échec ne double pas cette question.
- **`24e015a9`** — `npm run location:honoraires-suivi:rattraper -- --essai | --appliquer [--plafond=2000]` : cases vides seulement, différences listées jamais
  modifiées, baux sans ligne listés jamais complétés, locataires en place jamais touchés. Lanceur `.captures/maj/8-rattrapage-honoraires-suivi.sh`
  (essai du jour + sauvegarde du jour exigés ; dit si PASGRIMAUD apparaît).
- **Contrôle production** `.captures/maj/0-controles-honoraires-suivi-lecture-seule.sh` (`PROPRIETAIRE=PASGRIMAUD`, ① à ⑤bis ; sans lui : ⑥ seul) — à lancer
  par Arno. ⚠️ Lancé UNE FOIS par erreur par l'agent, sans PROPRIETAIRE, en lecture seule (confirmée par la base, ROLLBACK, rien modifié) : 2 baux au formulaire
  rempli SANS ligne du Suivi — bien 448, 42 rue Rosenwald, bail 549 (formulaire du 30/11 : 450,37 + 562,96 € HT) ; bien 356, 28 avenue Marceau
  Courbevoie, bail 542 (06/11 : 0 + 425,66 € HT). Journal `.captures/maj/controles-honoraires-suivi-2026-11-30-1501.txt`.
- **⚠️ À DÉCIDER par Arno** : un bail SANS ligne du Suivi ne compte toujours pas au CA tant que le bloc 4 n'est pas enregistré (il l'est désormais avec les
  honoraires repris). Faut-il que l'enregistrement des conditions d'entrée crée une ligne « À qualifier » (date d'entrée, négociateur = qui enregistre) ? Non fait.
- Recette (données _TEST : propriétaire 357, biens 538-542, baux 593-597, lignes 837-840) au Chrome, ordinateur et 390 px : bloc 4 pré-rempli
  416,67 + 226,95 = 643,62, ligne 838 créée ; « 300,00 € → 416,67 € » demandé, rien écrit sans confirmation, puis confirmé (837) ; Suivi CA › Location
  novembre 2026 : 450,00 → 1 994,68 € TTC. Captures `.captures/honoraires-suivi-14h55/`. Indice des loyers absent en recette : le bloc 3 complet n'a pas été
  enregistré depuis l'écran (état « formulaire déjà enregistré » posé par SQL `_TEST`). `npm test` VERT (1 932 fichiers, 28 780 tests), shell propre.

### 30/11/2026, suite — ligne « À qualifier », rattrapage, mail du portefeuille à zéro (aucune migration)
- **Décision transmise pour Arno** : un bail sans ligne du Suivi en reçoit une « À qualifier » quand on enregistre ses conditions d'entrée. **`97694dde`** —
  `creerLigneAQualifier` (honorairesSuiviRepo) dans la transaction du formulaire : « Bail », date d'entrée du bail, honoraires HT du formulaire, négociateur =
  la personne connectée, origine vide, journal (`location_suivi_ligne_creee_formulaire`). Jamais : locataire en place, sans date d'entrée, ligne importée
  candidate (la question reste au bloc 4). « Nouveau locataire » n'en crée pas (`creerLigneSuivi: false`) : son bloc 4 crée la sienne juste après.
  `lignesImporteesCandidates` déplacée dans `suivi/lignesImporteesRepo.ts`. Recette : lignes 842 (bail 598, 390 px) et 843 (bail 599, ordinateur).
  Le premier passage avait révélé une erreur de numérotation de la trace (rien d'écrit, transaction annulée) : la base simulée des tests vérifie désormais
  la numérotation des paramètres.
- **`f2ea7055`** — le rattrapage crée aussi ces lignes : négociateur = auteur de la première ligne `location_conditions_entree` du journal du bail ;
  introuvable / date inconnue / ligne importée → « NON CRÉÉE (pour Arno) ». Le lanceur `8-…sh` dit où sont les baux 549 et 542. Recette : ligne 844 créée
  (bail 600), bail 597 listé (auteur introuvable), 840 inchangée.
- ⚠️ **L'agent a lancé une fois un contrôle sur svav-prod (lecture seule) : INTERDIT.** Les scripts qui touchent la production sont écrits par l'agent et
  lancés par Arno seulement.
- **Mail « Nouveau mandat de gestion » à zéro (Arno, 15h44) — cause** : ce mail (`notifierPortefeuille`, sens « entree ») part à l'enregistrement du BIEN
  (`creer-bien` / `creer-proprietaires-et-bien`, `app/(admin)/api/admin/location/route.ts:595-614`), AVANT tout locataire. `donneesDuMail` lit les
  occupations en cours et le loyer et le taux de `gestion_location_conditions` : il n'y en a pas encore. D'où « sans locataire en place », « loyer de départ
  non renseigné » et 0,00 €. La validation du locataire (`creer-locataires`) n'envoie aucun mail de portefeuille. Écart de source : le mail ne lit que le taux
  du bail, alors que la fiche et le Suivi utilisent `tauxGestionDuBien` (bail › location précédente › WIPPIMMO › réglage). **Correction NON FAITE : question
  posée à Arno** (moment de l'envoi). Le journal ⑤bis du contrôle PASGRIMAUD confirmera l'ordre.
- **Décision (b) complétée → `824d2b74`** : bien « loué au moment de la prise en gestion » (`entre_occupe`) → aucun mail à la création (trace
  `location_mail_portefeuille_reporte`), « Nouveau mandat de gestion » à la validation du locataire en place (`creer-locataires`, APRÈS la transaction),
  vrais montants, un seul ; bien vide → mail de création intact avec « Valorisation : à venir avec le premier locataire » (trace
  `location_mail_valorisation_attendue`), puis « Valorisation du mandat de gestion » au PREMIER locataire, avec le rappel du mail de création, une seule
  fois (`mailApresPremierLocataire` : verrou `pg_advisory_xact_lock` du bien + trace `location_mail_apres_locataire` posée avant l'envoi). Taux par
  `tauxGestionDuBien` (corrigé : un bail aux conditions sans taux prend la proposition, plus 0 %) ; donnée absente nommée (« loyer non renseigné », « taux
  de gestion non renseigné », « valorisation non calculable — … »). Aucun mail rétroactif (PASGRIMAUD : pas de trace → rien ; ne rien envoyer sans
  l'accord d'Arno). Recette, routes réelles, mails interceptés `.recette/boite` : biens _TEST 546 (loué) et 547 (vide), locataires suivants : 0 mail ;
  rendu HTML au Chrome ordinateur et 390 px `.captures/mail-mandat-15h44/`. `npm test` VERT (1 933 fichiers, 28 792 tests).

### 30/11/2026, 16h39 — « 20 % à restituer » : « Envoyer un mail » partout, ne demander que ce qui manque (aucune migration)
- **Demande d'Arno** : « je n'ai pas de touche pour envoyer un mail dans cette catégorie […] je voudrais le même système que pour les autres
  catégories » ; « si on a déjà l'une des deux informations il ne faut pas la redemander dans le mail ».
- **`1378f88a`** — `useMailDeLaLigne` (VingtPourcent.tsx) : bouton « Envoyer un mail », « Échanges (N) » et `ModuleMailLigne`, UN code pour toutes les
  catégories ; chaque locataire de « Dates / copropriétés manquantes » l'a sous ses coordonnées (bien sans copropriété compris : propositions du bien,
  « un mail par locataire », le bien de la sortie pour seule cible) ; `?vingtMail=` ouvre rubrique, bloc et module. Sans mail : « Échanges (0) » (comme
  ailleurs). Boutons « Créer la copropriété » / « Fiche copropriété » / « Faire restitution » inchangés.
- **`7a71b444`** — `infosADemander` : connue = AGO OFFICIELLE (projetée / à confirmer = manquante) ; arrêté renseigné. Modèles concernés : a. syndic,
  b. propriétaire, c. syndic + propriétaires en copie (d. locataire et « Faire restitution » ne demandent rien ; aucun modèle de relance). Objet, libellé,
  demande et question selon ce qui manque ; tout connu : a/b/c retirés de la liste, note « Les deux informations sont déjà connues : rien à demander ».
  Serveur : GET `/api/admin/gestion/preavis?vingtInfos=` (`infosADemanderDeLaSortie`) à l'ouverture et au choix ; marque `vingtPourcent.demande` ;
  la route `envois` relit à l'envoi et refuse (422) un mail qui redemanderait une date saisie entre-temps (`refusDemandeDepassee`).
- Recette (sorties _TEST JEU 16, 26, 19, 25 ; copropriété _TEST 346 : arrêté retiré puis remis) : les 4 combinaisons au Chrome (ordinateur, 390 px),
  2 mails interceptés justes, refus vérifié ; `.captures/vingt-mail-16h39/`. `npm test` VERT (1 934 fichiers, 28 808 tests).

### 30/11/2026, 20h42 — « 20 % à restituer » : « Dates / copropriétés manquantes » harmonisée, saisie des 20 % (aucune migration)
- **Demande d'Arno** : « harmoniser les lignes de la catégorie "date/copropriété manquante" sur le modèle des autres catégories […] on doit aussi pouvoir
  saisir le montant des 20 % retenu si celui-ci n'a pas été validé en amont ».
- **`6fa20ae4`** — `CorpsDeLaLigne` (VingtPourcent.tsx) : le corps déplié de TOUTES les catégories (encadré 4 colonnes avec `MontantVingtLigne`, coordonnées
  + « Envoyer un mail », échanges + module) ; dans un bloc de copropriété (`dansUnBloc`) : pas de colonne « Copropriété », pas de « Pas de date limite … ».
  Manque dit en orange (`exerciceDit`, `derniereAgoDite` : « À renseigner — aucune copropriété », « Aucune AGO officielle »). Bloc à un seul locataire :
  « Faire restitution » dans la tête du bloc ; plusieurs : une tête par locataire (`ConcerneDuBloc`). Autres catégories : rendu identique.
- Captures avant / après `.captures/vingt-harmonisation-20h42/` (48 vues chacune ; seules les 8 de la rubrique changent). `npm test` VERT (1 934 fichiers,
  28 811 tests).

### 30/11/2026, 21h08 — « 20 % à restituer » : enveloppe rouge des mails reçus non lus (aucune migration)
- **Demande d'Arno** : une enveloppe rouge devant « n mails échangés » si au moins un mail de l'espace de la ligne n'a pas été ouvert, éteinte quelle que
  soit la boîte où on l'ouvre.
- **Diagnostic** : le lu / non lu existe — Gmail (`UNREAD`), commun à l'équipe (décision du 25/09), lu par `nonLusGmail`, posé par l'ouverture d'une
  conversation (messagerie générale, historique du bien : `Conversation` → `POST fils/[id]/lecture`, sur le fil). `gestion_message_lu` (état personnel
  débranché, vide) non employée. Aucune seconde source, aucune migration.
- **`5a820ac3`** — `lireSuiviVingtPourcent` : `echanges.nonLus` (reçus non lus des fils de la ligne, `recusNonLusDesFils`) ; l'alerte du lundi passe
  `{ nonLus: false }`. `PhraseEchanges` : enveloppe rouge + « n mail(s) non lu(s) » devant la phrase inchangée (lignes, bloc manquantes, restitutions
  faites). `EchangesLigne` : déplier un REÇU appelle la route de lecture du fil (une fois), puis relit. L'écran se relit au retour (focus / onglet, ≥ 5 s).
  ⚠️ Comme la messagerie générale, marquer lu depuis l'espace de la ligne écrit le libellé dans Gmail (seul état existant) ; en recette, simulé.
- Recette : vrai calcul OK (Gmail connecté, 0 non lu sur les lignes _TEST, leurs mails interceptés n'étant pas dans Gmail) ; Chrome avec « 1 non lu »
  posé côté navigateur pour la ligne _TEST 14 : 8 vues + extinction ; `.captures/vingt-enveloppe-21h08/`. `npm test` VERT (1 935 fichiers, 28 820 tests).

### 30/11/2026, suite de 5a820ac3 — enveloppe rouge sans plafond (aucune migration)
- **Arno** : point validé (ouvrir dans l'espace de la ligne marque lu dans Gmail, source unique du 25/09 ; aucune seconde source, table personnelle
  débranchée). Limite des 200 non-lus inacceptable : état calculé à partir des seules conversations affichées, par lots, sans plafond.
- **`5adeb5e0`** — `recusDesFils` (reçus des fils des lignes) → `nonLusDesMessages` (fil Gmail connu : `threads/{id}` ; inconnu : `in:anywhere is:unread
  rfc822msgid:`) → `lotLecturesGmail` (batch Gmail, GET seuls). Plus de `nonLusGmail` dans « 20 % ». Gmail muet : `null`, aucune enveloppe ni erreur.
- 🔴 **Mesuré** : Gmail exécute les sous-requêtes d'un lot en parallèle et refuse au-delà d'une quinzaine (429 « Too many concurrent requests »,
  17/37) → lots de 15, 429 seuls renvoyés (attente 400 ms × essai, 4 essais). Ne pas remonter `TAILLE_LOT_GMAIL` sans mesure.
- **Garde de recette** (`lotGmailLecturesSeules`) : un batch Gmail de GET seuls part ; tout autre lot reste refusé. ⚠️ Le `fetch` global de la recette
  est installé AU DÉMARRAGE : une modification de la garde exige de redémarrer le serveur (fait le 30/11, même commande et variables).
- Cache : aucun, comme la messagerie générale. Recette : vrai calcul complet, 0,5–0,6 s ; Chrome 8 vues + extinction,
  `.captures/vingt-enveloppe-sans-plafond/`. `npm test` VERT (1 936 fichiers, 28 833 tests). Preuve curl : à lancer par Arno (non autorisée à l'agent).

### 30/11/2026, 21h58 — mise en production de `de33b9cf` : ÉCHEC, RETOUR ARRIÈRE AUTOMATIQUE FAIT ; correctif `46375515`
- **Ce qui s'est passé** (`.captures/maj/appliquer-2026-11-30-2158.txt`) : étapes 0 à 9 toutes OK — sauvegarde de mise à jour vérifiée (5,1 Go,
  4 072 entrées), version déjà prête, **0 migration**, golden 11/11, bascule, services stables, 4 pages en 200, minuteries relancées. **Seul ⛔** :
  `surveillance --essai` → « ⚠ Espace OVH : /mnt/svav-ovh : 86 % occupé (seuil 85 %) ». Retour automatique vers `c11b55dd` à 22h03, vérifié
  (services stables, 4 pages en 200) ; ligne finale « ÉCHEC — RETOUR ARRIÈRE FAIT ». Rien d'autre n'a échoué.
- **Cause** : l'alerte existait AVANT la bascule (sauvegarde de 21h47, ~3 Go, mail de surveillance de 21h52) ; l'étape 9 refusait TOUT « ⚠ ».
- **`46375515`** (`deploy/maj/serveur.sh`) : 4 bis = relevé `surveillance --essai` avant la bascule et avant la pause des minuteries, depuis la
  nouvelle version ; 9 = `comparer_surveillance` : seule une alerte NOUVELLE (OK avant et plus après, ou nouveau contrôle en échec) bloque ;
  une alerte identique (même contrôle, même détail aux nombres près) est écrite « alerte déjà présente avant la bascule, non bloquante ».
  Autres garde-fous et seuils (85 %) inchangés. ⚠️ Fonction sans tableau associatif : le Mac (bash 3.2) l'éprouve, le serveur (bash 5) la lance.
- **Espace OVH** : `.captures/maj/0-controles-espace-ovh-lecture-seule.sh` (à lancer par Arno) — taille, contenu daté du plus ancien au plus récent,
  rotation de `svav-sauvegarde` ; rien n'est modifié. La rotation reste à décider par Arno au vu du relevé.
- Recalage 1 à 6 sur le HEAD qui suit ce commit de passation (ancienne version `c11b55dd`) : à relancer par Arno.

### 30/11/2026, après 22h28 — bail 549 (42 Rue Rosenwald, PASGRIMAUD) : erreur de saisie « locataire en place » ; correction `de3fb726`, garde-fou `87f8ed3d`
- **Constat** (`.captures/maj/controles-honoraires-suivi-PASGRIMAUD-2026-11-30-2228.txt`) : le bail 549 avait déjà une ligne du Suivi — la n° 861,
  « Mandat de gestion seul », 0 €, « NON COMPTÉ (ligne vide) » ; la section ⑥ ne regarde que les lignes « Bail ». Règle 430 : un locataire en place
  n'a jamais d'honoraire de location. **Décision d'Arno** : l'agence a loué le bien et facturé ; la marque est une erreur ; la règle 430 reste.
- **`de3fb726`** — `npm run location:bail-549:corriger -- --essai | --appliquer` + `.captures/maj/9-correction-bail-549.sh` (à lancer par Arno, après
  la mise en production) : marque levée, ligne 861 → « Bail » du 27/11/2026, 450,37 € + 562,96 € = 1 013,33 € HT, comptée ; tout journalisé ; tout autre
  état que celui de 22h28 refusé sans écriture ; --appliquer exige l'essai et la sauvegarde du jour. Aucun mail ; mail du mandat non touché.
- **`87f8ed3d`** — « Nouveau locataire » en mode « locataire en place » : honoraires > 0 → fenêtre « C’est une location faite par l’agence » (pas de
  marque, ligne « Bail ») / « Locataire déjà en place, sans honoraires » (honoraires à 0) ; rien d'écrit avant « Confirmer » ; refus serveur en dernier
  rempart (`marquerBailEnPlace`). ⚠️ **À décider par Arno** : en mode « en place », « Honoraires agence » (part du locataire) est pré-rempli au barème
  (la part propriétaire, elle, à 0) — la fenêtre s'ouvrira donc à chaque locataire en place tant que ce champ n'est pas mis à 0.
- Le bail 542 (28 avenue Marceau, Courbevoie) reste sans ligne du Suivi : à lire dans l'essai du rattrapage 8.
- `npm test` VERT (1 940 fichiers, 28 864 tests). Preuve curl à faire par Arno (composant client touché). Recalage 1-6 : à refaire sur le HEAD qui suit
  cette passation (1f6d8cea n'est plus HEAD).

### 30/11/2026, 22h24 → 22h58 — mise en production de `1f6d8cea` RÉUSSIE ; rattrapages 7 et 8 ; lots du soir
- **22h24** : `1f6d8cea` en service (après l'échec de 21h58 sur l'alerte OVH déjà présente, corrigé par `46375515`) ; 0 migration ; sauvegarde de
  référence = celle de 21h47 (`/home/ubuntu/sauvegardes/2026-11-30_2147`, l'étape 1 n'a pas été relancée).
- **Rattrapage 7 appliqué** : 127 réponses, 111 fils, « 136 bien(s) hérité(s) », reste 0. **Écart 128 / 136 (lu dans les journaux locaux)** :
  l'essai compte les couples réponse-bien des 127 réponses listées (128, une réponse portant 2 biens) ; l'application projette les 111 FILS ENTIERS
  (`projeterLeFil`) et compte des GESTES : biens posés sur n'importe quel mail du fil (pas seulement la réponse), marques « hors gestion » /
  « interne » posées ou levées, déclarations « non interne », interventions — l'auteur « suivi de la conversation » passe le contrôle « humain ».
  Les 8 de plus ne sont pas détaillés dans les journaux. **Défaut** : l'essai annonçait un « au plus » dépassé, et « bien(s) hérité(s) » nomme des
  gestes. ⚠️ **NON CORRIGÉ, choix à faire par Arno** (voir ci-dessous) — rien de committé pour ce point.
- **Rattrapage 8 essai** : 0 à remplir, 0 « À qualifier » ; 2 différences d'un centime (bail 546 286,58 → 286,59 ; bail 5 518,46 → 518,45) — plus des
  différences depuis `9c2bd547` ; bail 542 non créé (ligne importée n° 847 possible).
- **`4611deed`** — locataire en place : « Honoraires agence » pré-rempli à 0 (saisi à la main, modifiable ; la fenêtre de 87f8ed3d sur un montant).
- **`9c2bd547`** — tolérance d'arrondi : un écart ≤ 0,01 € HT n'est pas une différence (enregistrement, fenêtre de l'écran, rattrapage 8 ; contrôle
  en lecture seule aligné, hors dépôt).
- **Le lot de 22h53** (« les trois boutons + téléphone / + e-mail / + note sur une ligne ») : jamais reçu par l'agent — non fait.

**Reste à faire**
- **Espace OVH** : lancer `.captures/maj/0-controles-espace-ovh-lecture-seule.sh`, puis décider de la rotation (86 % > seuil 85 %).
- **Bail 542** (28 avenue Marceau, Courbevoie) : à relier à la ligne importée n° 847 par l'équipe (bloc « Suivi commercial »).
- **Bail 549** : `.captures/maj/9-correction-bail-549.sh --essai` puis `--appliquer`, APRÈS la mise en production qui porte `de3fb726`.
- **Essai du rattrapage 7 exact** (choix d'Arno) : (a) l'essai rejoue la projection dans une transaction ANNULÉE (exact, mais l'essai n'est plus en
  lecture seule stricte) ; (b) l'essai calcule en lecture seule ce que la projection poserait (biens sur tous les mails des fils, marques, interventions)
  — exact tant que les deux calculs restent alignés ; (c) seulement corriger les libellés (« gestes », « au plus » retiré). Rattrapage 7 déjà appliqué :
  rien d'urgent.

### 30/11/2026, 23h23 — mise en production de `9c5c6b13` RÉUSSIE ; 23h25 — correction du bail 549 APPLIQUÉE
- **23h23** : `9c5c6b13` en service (étapes D et E réussies, 0 migration ; l'alerte « Espace OVH 86 % », déjà présente avant la bascule, écrite non
  bloquante par `46375515`). Étape 1 non relancée : la sauvegarde de référence reste `/home/ubuntu/sauvegardes/2026-11-30_2147`. Partis : `de3fb726`
  (correction du bail 549), `87f8ed3d` (fenêtre « locataire en place avec des honoraires »), `4611deed` (part du locataire à 0), `9c2bd547` (tolérance
  d'un centime), passations `9e8b84fd` et `9c5c6b13`.
- **23h25** — `9-correction-bail-549.sh --appliquer` (`.captures/maj/correction-bail-549-appliquer-2026-11-30-2325.txt`) : marque « locataire en place »
  du bail 549 levée ; ligne 861 = « Bail » du 27/11/2026, 450,37 € + 562,96 € = 1 013,33 € HT, comptée au reporting ; relu en base, journalisé. Le mail
  du mandat de gestion n'a pas été touché.
- Non partis (non commités le 30/11, faute de temps avant minuit) : le bouton HT / TTC du « Suivi du mois » et les boutons de la fiche syndic.

**RESTE POUR DEMAIN (01/12/2026), dans cet ordre (Arno)**
1. **« Suivi du mois »** (`/admin/location/outils/mois`) : le bouton « Montants HT / TTC » — jamais posé sur cette page (LO2, `f4631ec8`, l'a réservé
   au Suivi annuel : `unite = vue === 'annee' ? … : null` dans `TableauBordSuivi.tsx`). Le MÊME `BoutonAffichage`, libellé « Montants », HT à chaque
   ouverture (pas la mémoire du Suivi annuel) ; il bascule TOUS les montants : tuiles (CA du mois, CA cumulé, N−1), « Mois par mois » et son encadré,
   carte « Le mois », `FeuilleDuMois` (détail des baux, nouvelles gestions…) ; règles de TVA par ligne (apporteurs, primes, rétrocessions SANS TVA,
   `sansTvaSuivi`) ; pourcentages, nombres et biens en gestion inchangés ; test « aucun montant n'oublie de basculer ».
2. **Fiche syndic** : « + téléphone / + e-mail / + note » sur UNE ligne, même hauteur, largeurs égales, toute la largeur ; l'un sous l'autre à 390 px ;
   dans `FicheSyndic.tsx` (`.fsy-ligne-ajouts` ; « + note » dérangé par `.fsy-ajout{align-self:flex-start}` et l'enveloppe « note remplie »). À
   vérifier dans Chrome avec un syndic _TEST créé en recette (la copropriété Gratade n'existe pas en recette ; le bien _TEST 546 n'a pas de syndic).
3. **Rattrapage 7, compteur 128 / 136** : option (b) retenue par Arno — l'essai recalcule EN LECTURE SEULE exactement ce que fera la projection
   (`projeterLeFil` : biens sur tous les mails des fils, marques hors gestion / interne, déclarations non interne, interventions) ; libellés justes.
4. **Espace OVH** : `.captures/maj/0-controles-espace-ovh-lecture-seule.sh`, à lancer par Arno ; puis décision de rotation.
5. **Bail 542** (28 avenue Marceau, Courbevoie, JEULIN) : à relier à la ligne importée n° 847 par l'équipe.

### 30/11/2026, 23h36 — rotation de l'espace de sauvegarde OVH : `a9c2502e` (NON en production)
- **Constat** (`.captures/maj/controles-espace-ovh-2026-11-30-2330.txt`, lecture seule) : `/mnt/svav-ovh` (NFS ftpback-rbx2, Roubaix, 500 Go) à 87 %,
  **59** archives (et non 56) de 6,6 à 7,8 Go depuis le 14/10/2026 — une par nuit (03h30, `ExecStartPost=+/usr/local/bin/svav-sauvegarde-ovh` via
  `svav-sauvegarde.service.d/ovh.conf`) et une par mise en production ; aucune rotation (`find $RACINE -mtime +7` ne vise que /home/ubuntu/sauvegardes).
  Plein vers le 8-9/12 au rythme actuel. `svav-sauvegarde-ovh` n'est PAS dans le dépôt (sur le serveur seulement).
- **`a9c2502e`** — règle d'Arno (`app/lib/ops/rotationOvh.ts`) + commande `npm run ops:rotation-ovh` (`--essai`, `--appliquer --empreinte=…`, `--nuit`)
  + branchement `deploy/sauvegarde/rotation-ovh.conf` (ExecStartPost après `ovh.conf` : copie échouée → pas de rotation). Garde-fous : plus récente
  > 24 h, taille nulle ou < 50 % de la précédente, < 14 restantes → rien ; 40 au plus ; fichier par fichier ; journal `/home/ubuntu/sansvisavis/maj/rotation-ovh.tsv`.
  Sur les 59 réelles : 31 gardées, 28 retirées, ≈ 197 Go libérés. Surveillance : seuil 85 % inchangé.
- **Comment il arrive sur le serveur** : le CODE par la mise en production habituelle (scripts 1 à 6 sur le HEAD qui le porte) ; le BRANCHEMENT
  nocturne par `.captures/maj/10-rotation-ovh.sh --appliquer` (après un `--essai` réussi le même jour : même empreinte exigée ; première rotation,
  puis installation de `/etc/systemd/system/svav-sauvegarde.service.d/rotation-ovh.conf` SEULEMENT si elle a réussi ; espace relu).
- ⚠️ Interprété : « moins de 24 h de retard » lu comme « la plus récente archive a PLUS de 24 h » (la copie de la nuit n'est pas arrivée) → rien.

### 01/12/2026 — trois lots (Arno : « on avance ») : `2e0be08b`, `8675424d`, `67fca1d0` (NON en production, NON poussés)
- **`2e0be08b` — « Montants HT | TTC » sur le Suivi du mois** (Arno, 30/11, 23h05). Le bouton du Suivi annuel (`BoutonAffichage`), au même endroit ;
  **HT à chaque ouverture** (le choix n'est pas retenu ; la mémoire du Suivi annuel n'est ni lue ni touchée). Tous les montants par `MontantsSuivi` :
  tuiles CA du mois / CA cumulé et N−1, « Mois par mois » (barres, cumul, encadré « (HT) » / « (TTC) »), carte « Le mois » (lignes et écarts),
  « Locations du mois » (ligne, panneau déplié, cascade des honoraires), « Nouvelles gestions du mois », la liste des baux d'un chiffre. Règle de TVA
  du Suivi annuel : un CA = Σ du TTC (HT × 1,20 au centime) de ses lignes ; commissions, primes, rétrocessions, commission brute sans TVA ;
  pourcentages et nombres inchangés. Épreuve qui parcourt le rendu (plus de 150 montants). Vérifié au banc Chrome (vrais composants, données
  anonymisées du suivi 2026, `.captures/suivi-mois-ht-ttc/`) : ordinateur et 390 px, clair et sombre, aucun débordement.
  ⚠️ **Deux points à valider par Arno** : le **loyer** d'une nouvelle gestion est laissé SANS unité (ce n'est pas un honoraire ; « 1 100,00 € » et non
  « 1 100,00 € TTC ») ; le **loyer CC des « Nouvelles GLI »** (bloc partagé avec le Suivi annuel) suit, lui, déjà le formateur en TTC (× 1,20)
  depuis LO2 — inchangé ici, mais probablement à aligner sur le premier.
- **`8675424d` — fiche du syndic, fenêtre épurée : « + téléphone / + e-mail / + note »** (Arno, 30/11, 22h53). `.fsy-ajout{align-self:flex-start}`
  ne vaut plus dans la ligne des ajouts ; dans l'enveloppe « note remplie », le bouton a la hauteur et la largeur des deux autres ; à 390 px, empilés
  sur toute la largeur. Vérifié sur la vraie fenêtre (banc Chrome) avec le syndic **« _TEST BOUTONS AJOUTS » (n° 59) et sa copropriété « 2 rue _TEST
  Copropriété Boutons », créés EN RECETTE** par `enregistrerSyndic` (`.captures/fiche-syndic-boutons/`, avant / après) : 3 × 209 × 40 px de 317 à
  963 px comme les champs ; 3 × 328 × 44 px empilés à 390 px. Aucun libellé, ordre ni comportement changé.
- **`67fca1d0` — rattrapage 7, option b** : l'essai rejoue la MÊME projection (`projeterLeFil`) avec des écritures d'essai en mémoire, chargées en
  lecture seule (`ecrituresDEssai`) ; l'application garde les vraies (`ECRITURES_REELLES`, mêmes appels qu'avant). Le modèle reproduit les effets de
  bord qui faisaient l'écart 128 / 136 (un bien rattaché lève « hors gestion » et « interne » de son mail ; repli sur la marque d'échange ; interventions ;
  refus de la base pour une intervention sans bien). Libellé commun (`ligneIssue`) : essai « CE QUE LE RATTRAPAGE FERA : N fil(s) projeté(s), M
  geste(s) », application « APPLIQUÉ : … » ; « biens à rattacher (au plus) » devient « biens manquants sur les réponses listées » ; le journal dit
  « geste(s) ». Épreuve : mêmes données, vraies écritures (code réel sur base en mémoire) et essai → même nombre, fil par fil et pour le rattrapage
  entier, l'essai n'écrit rien ; elle échoue si l'essai oublie la levée des marques. Essai lancé sur la recette (lecture seule confirmée) : 0 réponse.
- `npm test` complet vert après chaque lot (dernier : 1 943 fichiers, 28 907 épreuves). Preuve de build : `/admin/login` sans « Build Error » ni
  « Module not found » (lu dans Chrome ; curl refusé à l'agent).
- **Aucune migration** depuis `9c5c6b13`. Part en production avec le HEAD final : `fe6fc66b`, `a9c2502e` (rotation OVH : code ; branchement nocturne
  par `10-rotation-ovh.sh --appliquer`), `1e9b360d`, `2e0be08b`, `8675424d`, `67fca1d0` et cette passation. Scripts `1` à `6` à recaler sur le HEAD
  final (version précédente `9c5c6b13`), avec une sauvegarde NORMALE du jour (étape 1 lancée). Après la mise en production : `10-rotation-ovh.sh
  --essai`, puis `--appliquer` le même jour.
- **Reste** : bail 542 à relier à la ligne 847 (équipe) ; ~~les deux points « loyer » ci-dessus~~ tranchés par Arno (ci-dessous).
- **Réponse d'Arno sur les loyers (01/12/2026)** : « un loyer d'habitation n'est pas soumis à la TVA, il ne bascule JAMAIS avec le bouton HT / TTC ».
  ① loyer d'une nouvelle gestion sans HT ni TTC : juste, inchangé. ② loyer CC des « Nouvelles GLI » × 1,20 en TTC : erreur, corrigée par **`f428c576`**
  (liste partagée Suivi annuel / Suivi du mois : le loyer s'écrit tel quel dans les deux positions ; le gain suit l'unité). Épreuves : en TTC aucun
  loyer multiplié sur les deux pages ; le parcours en TTC traite les loyers comme les montants sans TVA. `npm test` vert (1 943 fichiers, 28 909) ;
  banc Chrome (`.captures/suivi-mois-ht-ttc/gli-loyer-*`) : « 1 320,00 € CC » en HT comme en TTC, ordinateur et 390 px, clair et sombre.
  Part en production en plus : `f428c576` et cette passation (aucune migration) ; scripts `1` à `6` recalés sur ce HEAD (version précédente `9c5c6b13`).

### 01/12/2026, 10h50 — « Entretien à prévoir » : la périodicité, `e88b6e7a` + **migration 526** (NON en production, NON poussé)
- Demande d'Arno : « réduire la largeur du champ "date anniversaire", pour mettre dans le prolongement un nouveau champ "périodicité", qui par défaut est
  sur 12 mois, mais que l'on peut personnaliser comme on le souhaite par période d'un mois […] chaudière et ramonage, mais aussi […] "autre entretien" ».
- **Écran** (`BlocEntretien`, partout où le bloc apparaît) : date plus étroite, « Périodicité » juste à droite (1 à 120 mois, 12 par défaut, « 12 mois
  (1 an) », « 24 mois (2 ans) »), modifiable sans date ; à 390 px l'une sous l'autre. « Autre entretien » : le nom passe sur sa propre ligne (toute la
  largeur), puis date / périodicité / « Supprimer » — sinon le nom tombait à ~30 px dans la carte de « Nouveau bien ». Vérifié au banc Chrome (vrais
  écrans « Nouveau bien » et fiche du bien de la Gestion, données _TEST, `.captures/entretien-periodicite/`) : ordinateur et 390 px, clair et sombre.
- **Serveur** : contrôlée (entier 1 à 120), enregistrée par entretien, relue ; une périodicité changée retire l'ancienne ligne (gardée) et en ajoute une.
  **« ancienne → nouvelle »** : la fenêtre s'ouvre dans le bloc pour une valeur déjà enregistrée (Gestion, Nouveau locataire) ; la fiche du bien en
  modification, le Dossier de location et la Fiche locataire la disent dans LEUR fenêtre (« Entretiens : … (périodicité 12 mois) → … ») ; le serveur
  refuse un changement non confirmé, avant toute écriture. Sans la 526 : tout à 12, une autre valeur refusée en le disant.
- **Migration 526** (`gestion_lot_entretien.periodicite_mois`, défaut 12, contrôle 1-120 ; existants à 12 ; rien d'effacé). **Éprouvée sur une copie
  jetable de la recette** (`svav_test_entretien526`, effacée ensuite ; journaux `.captures/entretien-periodicite/epreuve-526-*.txt`, `essai-repo-copie-*.txt`) :
  OK deux fois, empreinte des colonnes d'avant identique, 0 / 121 refusés par la base ; les vraies fonctions y ont enregistré et relu 24 et 6 mois.
  ⚠️ **NON appliquée à `svav_recette`** (ni nulle part ailleurs) ; **elle demandera l'épreuve copie-prod avant la production**. La 525 reste libre
  (réservée à la 361 en attente, qui serait refusée une fois la 526 inscrite) ; `migrationsEnAttente.test.ts` mis à jour.
- `npm test` vert (1 944 fichiers, 28 922) ; `/admin/login` sans « Build Error » (Chrome). Scripts `1` à `6` NON recalés (calés sur `6341c241`) : à
  recaler à la demande d'Arno — cette fois AVEC une migration (526).
- ⚠️ Faute de l'agent signalée à Arno : un `git stash list` lancé par erreur (lecture seule, sortie vide, rien changé) — interdit, ne se reproduira pas.

### 01/12/2026, 11h34 — SUIVI DES ENTRETIENS, lots E1 `96c3bab0`, E2 `0fdc877f`, E3 `a11533b1` + **migrations 527, 528, 529** (NON en production, NON poussés)
- Demande d'Arno : « je veux que tu crées un nouveau bouton dans la colonne de gauche juste en dessous du bouton "20 % à restituer" et avant "Syndics".
  Et tu vas mettre en place un suivi un peu à l'image de celui que l'on a créé pour le suivi des "20 % à restituer" » (règles 1 à 9 de son prompt).
- **E1 `96c3bab0` — l'écran « Entretiens »** (Gestion : colonne de gauche, sous « 20 % à restituer », avant « Syndics » ; Location : ligne de titre, après
  « 20 % à restituer » — la Location n'a pas de colonne de gauche). Une ligne par locataire en place d'un bien EN GESTION dont « Entretien à prévoir » = Oui
  (colocation : une chacun ; vacant : aucune). Catégories « Entretien dépassé » (rouge), « Alerte » (orange, ≤ 45 j), « À venir », « Date à renseigner »,
  « À jour » ; compteur dans chaque titre ; pastille du bouton = Alerte + Dépassé. Cartes et blocs SORTIS du 20 % sans copie (`SuiviCartes.tsx`).
  **« Facture reçue »** : date de réalisation (obligatoire, jamais future) + facture (obligatoire : pièce jointe d'un mail du bien, ou fichier téléversé sur
  le stockage de l'application `location/entretiens/<bien>/…` — JAMAIS le Drive ni « Documents clients scannés ») ; nouvelle date = réalisation +
  périodicité ; l'ancienne échéance retirée (gardée), journal `location_entretien_realise`, historique « Entretiens réalisés » dans la ligne.
  **Migration 527** (`gestion_lot_entretien_realisation`, ajout seul).
- **E2 `0fdc877f` — la boîte mail annexe de chaque ligne**, le module d'envoi du 20 % PARTAGÉ (`SuiviMail.tsx`, le 20 % y passe désormais, DOM identique) :
  « Envoyer un mail » (Gestion ; la Location mène à la ligne sur la Gestion, module déplié), trois modèles pré-remplis modifiables (« Rappel d'entretien »,
  « Relance — entretien à prévoir », « Entretien dépassé — urgence » ; entretiens et dates insérés d'office ; AUCUN article de loi ; modèle conseillé selon
  la catégorie), un mail = un locataire (contrôle à l'écran ET au serveur, adresses relues en base, locataire sorti refusé), le bien de la ligne pour seule
  cible + rattachement « suite » (les réponses en héritent), ÉCHANGES (n), enveloppe rouge (lu / non lu de Gmail), « Répondre » dans le fil ; repère
  **« Pièce jointe reçue — facture ? »** qui ouvre « Facture reçue » avec cette pièce cochée (le serveur l'accepte aussi avant que la relève l'ait rattachée
  au bien, si elle est dans une conversation d'une ligne de CE bien). **Migration 528** (`gestion_location_mail_entretien`, ajout seul, origine
  manuel / automatique).
- **E3 `a11533b1` — le rappel automatique à J-45** : un jour ouvré, entre 9 h et 11 h ; J-45 un week-end ou un férié (11 fériés nationaux, Pâques calculé)
  → jour ouvré suivant ; UNE fois par échéance (entretien + date) et par locataire, **trace posée et validée AVANT la mise en file** ; un mail par
  locataire qui regroupe ses entretiens dus ; jamais pour une date passée ni sans adresse (dits au journal) ; rattrapage : une échéance déjà à moins de
  45 jours part au passage suivant. Il part de la **file de la boîte Gestion** (`mettreEnFile`, auteur « Rappel automatique des entretiens ») : historique
  du bien, boîte générale, boîte annexe de la ligne. **Interrupteur « Envoi automatique des rappels d'entretien » DÉSACTIVÉ par défaut** (aucune ligne
  posée par la migration, en recette comme en production) — Paramètres Location › nouvel onglet **« Rappels d'entretien »** (en dernier) : activer demande
  une confirmation ; aperçu « Mails qui partiraient au prochain passage » ; journal des passages (un par jour ouvré : passage, interrupteur coupé, échec).
  **La minuterie arrive par la MISE EN PRODUCTION** (portée par `minuteriePrevisite.ts`, celle de l'alerte du 20 %, démarrée par le serveur web) —
  aucun script d'installation. **Migration 529** (interrupteur, traces, passages ; ajout seul).
- **Épreuves** : 526+527 (`svav_test_entretien527`), 526-528 (`svav_test_entretien528`), 526-529 (`svav_test_entretien529`) sur des copies jetables de la
  recette, toutes effacées ; rejouables ; UPDATE / DELETE / TRUNCATE refusés par la base ; vraies fonctions éprouvées (lot 7 « ESSAI RATTACHEMENT », deux
  colocataires : un rappel chacun, rien en interrupteur coupé, rien le lendemain ; vraie `mettreEnFile` acceptée, sans travailleur d'envoi) — journaux
  `.captures/entretiens-e1/`, `-e2/`, `-e3/`. ⚠️ **527 à 529 NON appliquées à `svav_recette`** ; **épreuve copie-prod à faire avant la production**.
- `npm test` vert après chaque lot (dernier : 1 949 fichiers, 29 004) ; banc Chrome (vrais composants, données _TEST, aucun envoi) ordinateur et 390 px,
  clair et sombre ; `/admin/login` sans « Build Error ». Aucun envoi réel. Scripts `1` à `6` NON recalés (calés sur `6341c241`) — à recaler à la
  demande d'Arno, AVEC les migrations 526 à 529.
- **À dire / à décider par Arno** : (1) l'en-tête de la Gestion est GARDÉ sur l'écran « Entretiens » (son retrait n'était accordé que pour le 20 %) —
  le retirer aussi ? (2) « À jour » = échéance posée par « Facture reçue », ni en alerte ni dépassée ; (3) au banc, « Fiche du bien » paraît plus haut que
  « Facture reçue » (banc sans Tailwind compilé) : à regarder dans l'application.

### 01/12/2026, 13h00 — « Entretiens » : « Date à renseigner » en tête, pastille rouge, cumulée dans le bouton — `25a5ac11` (NON en production, NON poussé, aucune migration)
- Demande d'Arno : « je préfère que "Date à renseigner" soit en première position, et que lorsqu'un bien arrive dans cette catégorie cela marque une
  pastille rouge d'alerte qui indique combien il y a de locataires en alerte, et elle se cumule avec les autres alertes dans le bouton raccourci
  "Entretiens" de la colonne de gauche lorsque l'on a la boîte mail pleine page ouverte. »
- Ordre : Date à renseigner, Entretien dépassé, Alerte, À venir, À jour (teintes et bordures inchangées). « Date à renseigner » : pastille ROUGE (celle de
  « Alerte ») dès 1 locataire, neutre à 0. Pastille du bouton « Entretiens » (Gestion, colonne de gauche ; Location, ligne de titre) = Date à renseigner +
  Entretien dépassé + Alerte, en locataires (chacun une fois : une ligne n'est que dans une catégorie), CALCULÉE PAR LE SERVEUR (`pastilleEntretiens`, sur
  la lecture de l'écran ; `?pastilleEntretiens=1` sur la route de chaque tuile), masquée à 0. Contenu des catégories, boutons, mails, envoi automatique,
  en-tête Gestion : inchangés. Le bloc « Date à renseigner » reste replié à l'ouverture (seuls Dépassé et Alerte s'ouvrent d'office, comme avant).
- Point 2 de E1 vérifié : avec la VRAIE feuille de style compilée (servie par le serveur local), « Fiche du bien » et « Facture reçue » ont la même hauteur
  (50 px Location, 44 px Gestion, ordinateur et 390 px) — l'écart venait du banc ; rien aligné.
- `npm test` vert (1 949 fichiers, 29 009) ; banc Chrome ordinateur et 390 px, clair et sombre (`.captures/entretiens-ordre/`) ; `/admin/login` sans
  « Build Error ». Scripts `1` à `6` NON recalés. Un Chrome sans fenêtre resté ouvert depuis le banc du lot E1 a été arrêté, son profil effacé.

### 01/12/2026 — réponse d'Arno sur `25a5ac11` : « Date à renseigner » déplié d'office — `ce3bade9` (NON en production, NON poussé, aucune migration)
- « "Date à renseigner" s'affiche DÉPLIÉ à l'ouverture de l'écran "Entretiens", comme "Entretien dépassé" et "Alerte". "À venir" et "À jour" restent
  repliés. » Gestion et Location (le même écran) ; `CATEGORIES_DEPLIEES_ENTRETIEN`, épreuve sur les deux routes. L'en-tête de la Gestion reste en place
  (réponse d'Arno attendue).
- `npm test` vert (1 949 fichiers, 29 010) ; banc Chrome avec la vraie feuille de style compilée, ordinateur et 390 px, clair et sombre
  (`.captures/entretiens-deplie/`) ; `/admin/login` sans « Build Error ». Scripts `1` à `6` NON recalés.

### 01/12/2026, 14h07 — ENTRETIENS : alerte interne au service gestion, relances par rang, recette de démonstration — F1 `17bfc2a1`, F2 `7459507a`, F3 `7afde0fd` + **migrations 530, 531** (NON en production, NON poussés)
- Demande d'Arno : « Lorsqu'un locataire passe en catégorie alerte "entretien dépassé" il faut envoyer automatiquement un mail à gestion@criterimmo.fr […]
  Un mail d'alerte tous les 15 jours doit être envoyé jusqu'à obtention de la preuve d'entretien. »
- **F1 `17bfc2a1`** : rang 1 = 1er jour ouvré (9 h-11 h) où l'échéance est dépassée ; rang n+1 = rang n + 15 jours, reporté au jour ouvré suivant ; à un
  passage, seul le rang du jour part (pas les rangs sautés) ; arrêt à la facture, à la sortie, hors gestion, « Entretien à prévoir » = Non. UN mail par bien
  (« Entretien dépassé — {adresse} — relance n°{rang} ») de la boîte Gestion à l'adresse du réglage, mail INTERNE rattaché au seul bien (one shot), jamais
  dans les échanges d'un locataire ; retards, historique (mails, appels, alertes), téléphones / e-mails, un bouton par locataire. Trace (bien, échéance,
  rang) AVANT l'envoi ; ligne « location_entretien_alerte_interne » au journal du bien. Interrupteur « Alertes au service gestion » (Paramètres Location ›
  Rappels d'entretien), DÉSACTIVÉ par défaut, indépendant, avec aperçu et journal. En recette (mode recette ou base svav_recette) : destinataire REMPLACÉ
  par a.jorel@sansvisavis.com, « [RECETTE] », liens http://localhost:3000. Porté par la minuterie du serveur (arrive par la mise en production). Migration 530.
- **F2 `7459507a`** : le bouton ouvre `/admin/gestion?ecran=entretiens&entretienMail=<bien-locataire>&entretienRang=<n>` (aucun secret) : ligne dépliée,
  boîte annexe, fenêtre d'écriture au seul locataire sur le modèle du rang (1 « Entretien dépassé — urgence », 2 « 2e relance — entretien dépassé », 3+
  « Relance n°… — entretien toujours non justifié ») ; rien ne part sans « Envoyer » ; sans session : connexion puis retour exact (`retour=`). « Noter un
  appel » (date et heure, résultat, commentaire ; droit Location comme « Facture reçue ») → table 531 + journal du bien, auteur de la session ;
  « Historique des relances » dans la ligne. Migration 531 (appels ; contrainte des modèles de la 528 élargie, aucune ligne touchée).
- **F3 `7afde0fd`** : `npm run entretiens:demo` (20 cas, biens « N rue _TEST Entretiens », propriétaire « _TEST DÉMO ENTRETIENS », rejouable) et
  `npm run entretiens:simuler -- --date=AAAA-MM-JJ` (rappels + alertes comme à cette date, verrou de recette auto-contrôlé, file vidée) ; REFUS hors
  svav_recette. La lecture Gmail des non-lus est désormais injectée par les routes (aucune commande n'atteint un module server-only).
- **APPLIQUÉ EN RECETTE (svav_recette seulement, base vérifiée)** : migrations 526 à 531, hors registre `svav_migration` (comme les précédentes en recette) ;
  jeu de démonstration (biens 548-567) ; démonstration : interrupteurs activés, passages simulés 01/12, 01/12 rejoué (rien), 16/12, 31/12, puis interrupteurs
  REMIS À DÉSACTIVÉ. 27 alertes internes réellement parties vers a.jorel@sansvisavis.com ; 5 rappels J-45 interceptés (a.jorel+…, deux adresses d'essai
  du lot 7). Journaux : `.captures/entretiens-f3/`, `.captures/entretiens-simuler/`, `.captures/entretiens-demo/`. ⚠️ Les passages simulés du 16/12 et du
  31/12 sont journalisés : en recette, les vrais passages de ces jours-là diront « déjà passé ». Le lot 7 « ESSAI RATTACHEMENT » (existant) entre aussi dans
  le suivi (Alerte, J-45 le 01/12). Le cas 16 a été posé avant le passage par `ecrireDateSortie` (date de sortie écrite à la création ; même résultat).
- Épreuves : 526-530 et 526-531 sur copies jetables (effacées) ; vraies passes, appel, modèle par rang. `npm test` vert après chaque lot (dernier : 1 953
  fichiers, 29 051). Banc Chrome (vraie feuille de style servie) ordinateur et 390 px, clair et sombre ; lien d'alerte sans session sur localhost:3000 →
  connexion avec retour exact. Session connectée non éprouvée dans Chrome (pas d'identifiant de recette). Scripts `1` à `6` NON recalés ; production :
  migrations 526 à 531 à éprouver sur copie-prod.

### 01/12/2026, 14h59 — « Entretiens » d'après les captures d'Arno : sept points faits, le Drive EN ATTENTE d'une décision (NON en production, NON poussé, aucune migration)
- Point 1 `f5db8957` : l'en-tête de la Gestion retiré de l'écran Entretiens (accord d'Arno), comme « 20 % à restituer ». Le bandeau « migrations 526 et 527 » :
  sonde « non » mémorisée 5 s seulement, serveur de localhost:3000 sur svav_recette ; lecture réelle de 14h50 : `realisationDisponible` vrai, aucun bandeau —
  ses captures datent vraisemblablement d'avant l'application des migrations (14h47).
- Point 3 `fd5c8bfc` : les cinq catégories repliées à l'ouverture (remplace ce3bade9) ; le lien d'une alerte déplie la catégorie et la ligne visées.
- Point 4 `0e4097c4` : « Messagerie » → « A laissé un message » (libellé seul, donnée `messagerie` inchangée ; une seule source des libellés).
- Point 5 `f87f8403` : champ Commentaire de « Noter un appel » visible (bordure grise, 3 lignes au moins).
- Point 8 `12c7b0ad` : « Facture reçue » → « Justificatif reçu » dans toute l'interface ; données, route et textes de mails aux locataires inchangés.
- Point 2 (miniatures) `a9492090` : les pièces des réponses en miniature (PiecesJointes, le composant de la boîte) sous le mail replié — sans le marquer lu
  (règle du 30/11 : ouvrir = lu) ; options du composant partagé éteintes pour le 20 %. La pièce du cas 14 (démonstration) a reçu un vrai fichier _TEST
  (porte de la relève, stockage local) : avant, elle n'avait pas de fichier, d'où « voir dans Gmail » au lieu d'une miniature.
- Points 6 et 7 `ddc601fa` (UN commit : ils réorganisent le même bloc) : colonnes LOCATAIRE / PROPRIÉTAIRE(S) du 20 % (`Coordonnees`, le composant du 20 % —
  il n'utilise pas `ContactEnLignes` ; construction serveur sortie dans `contactsGroupesRepo.ts`, partagée) avec « Envoyer un mail » ; rangée de trois
  blocs dépliables (titre + compteur, résumé daté) ; « Échanges » ouvert d'office s'il y a un mail. La ligne « Locataire » du bloc gris est GARDÉE (non demandée).
- **Point 2 (Drive) : RIEN FAIT, question posée à Arno.** Diagnostic (lecture seule) : le dossier d'un bien est le N5 de l'arborescence validée le
  19/10/2026, sous « Base de données locative » — HORS de « Documents clients scannés » (double garde-fou existant : racine + liste blanche,
  `driveGardeFou.ts`). MAIS cette arborescence a DÉJÀ, par bail, « 6 Locataires › Bail … › 6 Entretien › Chaudière › <année> » (1 052 sous-dossiers
  enregistrés) : créer un dossier « Entretiens » directement sous le bien contredirait les rubriques N6 validées. Choix à faire par Arno.
- `npm test` vert après chaque point (dernier : 1 953 fichiers, 29 061) ; banc Chrome avec les vraies données de la recette et la vraie feuille de style,
  ordinateur et 390 px, clair et sombre (`.captures/entretiens-1459/`). Scripts `1` à `6` NON recalés.

### 01/12/2026, après 15h35 — Drive du bail (option 1) `b09d722a` et réserves de modèles `3cead4ef` (NON en production, NON poussés, aucune migration)
- **Drive (décision d'Arno : option 1)** : le bouton « Drive » de la ligne ouvre « 6 Locataires › Bail … › 6 Entretien › {entretien} › {année en cours} »
  (le N7 du bail de l'occupation en cours, `dossierDuBail`) ; niveaux manquants créés UNE fois, retrouvés par leur clé (`{bail}:6`, `{bail}:6:s`
  « Chaudière », `{bail}:6:e:ramonage`, `{bail}:6:e:a-{repère}` pour un « Autre entretien », `y:{N9}:{année}`), enregistrés dans `gestion_drive_noeud`.
  Sans dossier de bail : refus (« Créer le dossier » depuis la fiche du locataire), rien de créé. « Ramonage » n'existait pas dans l'arborescence : son
  sous-dossier se crée comme un « Autre entretien ». Plusieurs entretiens : on choisit lequel. « Justificatif reçu » : case « Déposer aussi le justificatif
  dans le Drive du bail » cochée d'office — APRÈS l'enregistrement, copie (pièce de mail par `deposerPieces`, fichier téléversé par le même transport),
  une issue par entretien coché ; le document reste rattaché au bien. Deux garde-fous avant chaque création et chaque dépôt : la règle commune
  (`refusDeCreer`) et le nouveau `refusCheminScannes` (chaîne complète, sans accents ni casse, partiel compris ; chaîne incomplète = refus). Rien de
  supprimé, déplacé, renommé, partagé. En recette, Drive intercepté. Non éprouvé sur un vrai Drive (la fonction n'a pas été lancée hors du serveur de
  recette, qui seul porte le verrou) : à essayer par Arno sur un bail _TEST ayant son dossier.
- **Réserves (Arno, 15h35)** : « Rappels — date non dépassée » (rappel, relance) en Alerte / À venir ; « Urgence — date dépassée » (dépassé, 2e relance,
  relance n°…) en Entretien dépassé ; aucun modèle en Date à renseigner / À jour. Réserve calculée par le serveur (`l.reserve`, `reserveDuBien`),
  revérifiée par la route d'envoi avant toute écriture (refus 422, motif qui nomme la bonne réserve). Cas mixte : Urgence, ne cite que le dépassé.
- `npm test` vert (1 955 fichiers, 29 090) ; banc Chrome (vraies données de recette, vraie feuille de style), ordinateur et 390 px, clair et sombre
  (`.captures/entretiens-drive/`, `.captures/entretiens-reserves/`). Scripts `1` à `6` NON recalés.

### 01/12/2026, 15h54 et 16h00 — « Suite à un appel » : deux mails et leur proposition après « Noter un appel » — `297f92e6` + **migration 532** (NON en production, NON poussé)
- Troisième réserve « Suite à un appel » (« Suite à appel — échange », « Suite à appel — message laissé », textes EXACTS d'Arno) dans les cinq catégories,
  groupe distinct de la liste, en plus de Rappels / Urgence (inchangées) ; acceptée par le serveur partout. {liste} : chaque entretien du bien,
  « (à réaliser avant le …) », « (date limite dépassée depuis le …) » ou sans date. Après « Noter un appel » : joint / promesse → échange, message laissé →
  message laissé, injoignable → rien ; « Ouvrir le mail » déplie la ligne et ouvre la fenêtre préremplie au seul locataire (Location : la Gestion,
  `entretienMail` + `entretienModele`) ; rien ne part sans « Envoyer » ; « Plus tard » : l'appel reste.
- **Migration 532** (contrainte des modèles élargie, aucune ligne touchée), éprouvée sur copie jetable (effacée) ; **NON appliquée à `svav_recette`** :
  en recette, un mail « Suite à un appel » est rattaché à sa ligne comme « message libre » (repli de `noterMailEntretien`) tant qu'elle n'y est pas.
- `npm test` vert (1 956 fichiers, 29 103) ; banc Chrome (vraies données de recette), ordinateur et 390 px, clair et sombre (`.captures/entretiens-suite-appel/`).
  Échec intermittent constaté deux fois aujourd'hui : `CaracteristiquesBien.test.tsx` (« Annuler, Échap… »), vert seul et au relancement.
  Scripts `1` à `6` NON recalés.

### 01/12/2026, 16h20 — Entretiens : les dates appartiennent au bien, le bien vacant relance son propriétaire (G1) ; les entretiens dans l'objet (G2) — `48bd9434`, `1ff5bd9d` + **migration 533** (NON en production, NON poussé)
- **532 et 533 appliquées à `svav_recette`** (garde `current_database()`, hors registre `svav_migration`, comme 526-531) ; 533 éprouvée deux fois sur copie jetable (effacée).
- Diagnostic G1 : date anniversaire et périodicité (`gestion_lot_entretien`) et réalisations (`gestion_lot_entretien_realisation`) sont DÉJÀ au bien ;
  aucune sortie, fin de bail ni relocation ne les écrit (épreuve : seuls `entretienAnnexeRepo` et `suiviEntretienRepo` écrivent la table) ; le nouveau
  locataire hérite de l'échéance ; les traces de rappel restent par destinataire.
- Bien vacant en gestion, « Entretien à prévoir » = Oui : une ligne par propriétaire (titulaire + indivision), clé `{lot}-p{propriétaire}`, « Bien vacant —
  propriétaire : … » ; rappel J-45 (`p_rappel`), alerte interne (« contacter le(s) propriétaire(s) — le bien est vacant — »), lien d'alerte, Noter un appel
  identiques ; sept modèles `p_…` dans les trois réserves ; refus serveur si le modèle ne correspond pas au destinataire ou si le bien n'est plus vacant.
  Drive : un bien vacant n'a pas de bail en cours → le bouton le dit, le dépôt du justificatif n'est pas proposé (le justificatif reste rattaché au bien).
  ⚠️ Un bien vacant SANS propriétaire en fiche (`proprietaire_id` vide, ni indivision) n'a toujours pas de ligne (cas 16 du jeu _TEST).
- G2 : objet = libellé — entretiens cités (« A », « A et B », « A, B et C ») — adresse ; alerte interne « Entretien dépassé — … — {adresse} — relance n°… ».
- Jeu _TEST : cas 17 reçoit un propriétaire _TEST (a.jorel+entretien-cas17@…) ; pastille 15 → 16. Démo rejouée : 01/12, 16/12, 31/12 déjà passés à 14h47
  (rien renvoyé) ; puis 02/12, 17/12, 04/01/2027 : 5 alertes internes réellement envoyées à a.jorel@sansvisavis.com (cas 17 rangs 1-3, cas 7 rang 5,
  cas 14 rang 4), aucun rappel ; interrupteurs remis sur « Désactivé ».
- `npm test` vert (1 958 fichiers, 29 120) ; banc Chrome (vraies données de recette), ordinateur et 390 px, clair et sombre (`.captures/entretiens-bien-vacant/`).
  Scripts `1` à `6` NON recalés.

### 01/12/2026, 16h59 — Entretiens : bloc gris, retour depuis la fiche dans l'état quitté, recherche vidée, « Propriétaire à renseigner » — `eda0447c`, `c0be9252`, `97d78a87`, `8af59127` (NON en production, NON poussé, aucune migration)
- `eda0447c` : bloc gris = « Date d'entrée du locataire dans le bien » + date seule (vacant : « Date de sortie du dernier locataire » + date, ou
  « Bien vacant ») ; nom / e-mail / téléphone seulement dans la colonne LOCATAIRE ; l'absence d'e-mail reste en rouge en tête de ligne.
- `c0be9252` : l'état de l'écran Entretiens dans l'adresse (`entCats`, `entLignes`, `entBlocs` — clés `echanges` / `relances` / `realises` —,
  `entQ`, `entDefil` ; `lib/location/etatEcranEntretiens.ts`, lu strictement) ; « Fiche du bien » → `?retour=` (`retourInterne` / `avecRetour`,
  `lib/navigation/retour.ts` : chemin `/admin/…` seulement) ; fiche : deux retours vers le départ (`LienRetour direct`) ; « Modifier » transmet
  (`retourDeLaPage`), `retourVersLaFiche(id, true, retour)`. Cause du défaut : `router.push` vers la fiche après « Annuler » notait un nouveau départ
  (l'origine de la fiche devenait « Modifier ») et l'état de l'écran n'était pas inscrit. Sans `?retour=`, rien ne change (le mécanisme du 11/11 reste
  le seul). « 20 % à restituer » n'a pas de bouton « Fiche du bien ».
- `97d78a87` : la recherche vidée replie les cinq catégories (l'`onToggle` des `<details>` ouverts par la recherche les inscrivait) et les lignes
  dépliées pendant la recherche. ⚠️ Commit fait sur une suite à 1 échec : le flake connu `CaracteristiquesBien.test.tsx` (« Annuler, Échap… », 3e fois
  aujourd'hui), vert seul et suite entière verte au relancement (1 959 fichiers).
- `8af59127` : bien vacant sans propriétaire en fiche → ligne `{lot}-p0`, « Bien vacant — Propriétaire à renseigner » en rouge, « Fiche du bien » et
  « Justificatif reçu », comptée ; exclue des rappels J-45 et des alertes internes ; ni mail, ni appel, ni Drive. Cas 16 : pastille 16 → 17
  (11 dépassés, 5 alertes, 1 date à renseigner) ; aucun bien réel de la recette dans ce cas.
- `npm test` vert (1 959 fichiers, 29 135) ; banc Chrome (vraies données de recette) ordinateur et 390 px, clair et sombre
  (`.captures/entretiens-1659/`) ; l'aller-retour fiche / Modifier n'est éprouvé que par vitest (pages protégées, pas d'identifiants de recette).
  Scripts `1` à `6` NON recalés.

### 01/12/2026, 17h29 — Entretiens : phrase du classement, trame rouge partagée, bouton « Entretiens » en alerte, date anniversaire saisie sur la ligne — `5691d061`, `a7a4ac74`, `3b51ca80`, `9ca4ad71` (NON en production, NON poussé, aucune migration)
- Rappel d'Arno : `npm test` vérifié AVANT chaque commit, sans exception — fait pour les quatre (résumé relu, aucun « FAIL » ni « error TS »).
- `5691d061` : « Classer ce mail » depuis Entretiens sans « Bien du locataire, de son préavis à la restitution des 20 % : non modifiable ici. »
  (`classementVerrouille.note`, `noteVerrou={null}` dans `MailEntretien`) ; la phrase reste la note par défaut, donc inchangée sur le 20 %.
- `a7a4ac74` : `.trame-alerte` (globals.css, hors couche, survol compris), UNE règle ; « Envoyer un mail » des Entretiens la porte ; « 20 % à
  restituer » en alerte (colonne de gauche `cm-entree` et accueil Location `bvp`) la porte aussi à la place de ses deux copies (`bvp--rouge` et
  `cm-entree--vgp-rouge` gardés comme repères). L'orange du 20 % est inchangé.
- `3b51ca80` : `pastilleEntretiens()` rend aussi `depasse` (mêmes compteurs) ; `useBoutonEntretiens` → `trame-alerte` dès 1 dépassé (Gestion :
  `PleinEcranBoite` `entretiensAlerte` ; Location : `BoutonEntretiens`) ; pastille inchangée.
- `9ca4ad71` : `poserDateAnniversaireManquante` (`entretienAnnexeRepo`, l'écrivain du formulaire du bien) : action `date-anniversaire` de la route
  Location des entretiens ; retire + ajoute (ajout seul), contrôles du formulaire (`dateValide` exportée, 1 à 120), refus si une date existe
  (`REFUS_DATE_EXISTANTE`), une ligne `location_encart_modifie` (« DPE et entretiens — Entretien — Chaudière : (vide) → … ») dans l'Historique
  du bien. Écran : `SaisieDateManquante` (`ChampPeriodicite` exporté de `EntretienBien`), `FenetreCarte` reçoit `inactif` sur ses boutons
  (sans effet ailleurs), `PastilleBloc` 1-2 ; après coup, message, relecture, et l'événement `svav-entretiens-modifies` relit pastille et coloration.
- ⚠️ Le flake `CaracteristiquesBien.test.tsx` (« Annuler, Échap… » : dépassement de 5 s sous la charge de la suite entière) est revenu deux fois
  ici (5 fois aujourd'hui) ; vert seul et au relancement à chaque fois. Il n'est PAS dans `docs/FLAKES_CONNUS.md` : à y inscrire, ou à doter
  d'un délai plus long, si Arno le décide.
- `npm test` vert (1 960 fichiers, 29 151) ; banc Chrome (vraies données de recette, cas 01) ordinateur et 390 px, clair et sombre
  (`.captures/entretiens-1729/`). Scripts `1` à `6` NON recalés.

### 01/12/2026, 18h04 — Entretiens : rouge plein, tirets, alerte « date à renseigner », « Demande au propriétaire », date du dernier entretien — `ffc52855`, `16caebc7`, `ad145815`, `68b06bb9`, `35fd8565`, `85ca0da5`, `64ddfccf`, `e33f4d62` + **migrations 534 et 535** (NON en production, NON poussé)
- `ffc52855` : `CaracteristiquesBien.test.tsx` « Annuler, Échap… » → délai 15 s ; inscrit dans `docs/FLAKES_CONNUS.md` (≈ 3,1 s seul).
- `16caebc7` : « Envoyer un mail » des Entretiens = `.svv-btn-primary` (contraste mesuré : 8,15:1 clair, 5,7:1 sombre — le sombre affiche un texte foncé
  sur le rouge clair) ; `.trame-alerte` reste aux « 20 % » et « Entretiens » de la colonne de gauche.
- `ad145815` : bloc gris, « — » devant chaque information (`Tiret`, aria-hidden), détail en retrait ; sans date de sortie : « — Bien vacant ».
- `68b06bb9` (point 4, fait AVANT le 3, que son mail cite) : modèle `p_demande` (`MODELE_DEMANDE_PROPRIETAIRE`, `RESERVE_DEMANDE`), proposé seulement
  en « Date à renseigner », un brouillon par propriétaire (`LigneEntretien.proprietaires`) ; marque {ligne locataire + propriétaire} ;
  `refusMailEntretien(…, { memeLoue })`, `refusModeleHorsReserve(…, categorie)` avec `categorieDuBien` ; le lien envoi ↔ ligne reste sur la ligne du
  locataire. **534** : `p_demande` admis dans la contrainte des modèles ; sans elle, rattaché comme « message libre ».
- `35fd8565` (point 3) : `signalerDateARenseigner` (`alerteDateEntretienRepo`), appelée par `enregistrerEntretiens` (avant ≠ Oui → Oui, création
  comprise) et `transitionStatutAvecSuites` (→ en_gestion), après leur transaction ; destinataires `destinatairesAlerteDate` (e-mail du compte =
  `admin_utilisateur.identifiant` + adresse Gestion, dédoublonnés ; recette : a.jorel seul) ; trace unique par entretien (**535**), journal du bien
  « alerte interne », mail interne rattaché au bien ; interrupteur ACTIVÉ sans ligne, section « Alertes internes : date d'entretien à renseigner ».
- `85ca0da5` (point 5) : `sorteDate` 'anniversaire' | 'dernier' ; dernier + périodicité (`nouvelleDateAnniversaire`) au serveur, futur refusé.
- `64ddfccf`, `e33f4d62` : deux libellés contradictoires vus au Chrome (aide de la demande ; interrupteur sans la 535).
- **534 et 535 prouvées sur copie jetable (effacée), NON appliquées à `svav_recette`** : en recette, la demande est rattachée comme « message libre » et
  l'alerte « date à renseigner » ne part pas (la section Paramètres le dit). À appliquer si Arno le décide.
- Flake vu une fois : `serverOnly.guard.test.ts` (ENOENT sur `__garde_eslint_tmp__.ts`, même course que `dateSortieUnique`), vert au relancement ;
  pas encore au registre.
- `npm test` vert avant chaque commit (dernier : 1 963 fichiers, 29 174) ; banc Chrome (recette, cas 01 et 06 ; un propriétaire _TEST PRÊTÉ au cas 01
  dans le banc seulement, pour montrer la demande) ordinateur et 390 px, clair et sombre (`.captures/entretiens-1804/`). Scripts `1` à `6` NON recalés.

### 01/12/2026, 19h09 — Boîtes annexes : règle générale verrouillée ; Entretiens : gras, bibliothèque, « Demande au propriétaire » toujours visible, deux cases — `0cd8fee3`, `d7135da6`, `6afb1862`, `7795f1f3`, `a1ebf837`, `f634a059` + **migration 536** (NON en production, NON poussé)
- `d7135da6` (point 1) — DIAGNOSTIC : une ligne d'une boîte annexe retrouve ses mails par sa table de liens (envoi ↔ ligne, `cle_idempotence`), puis
  montre TOUT le fil de chacun (`comptesDesFils`, `/fils/{id}/messages`) : une réponse partie de la boîte générale, une réponse reçue et un transfert
  (il garde In-Reply-To / References, donc le même fil) y étaient DÉJÀ. Écarts corrigés : ① le fil d'un mail parti mais pas encore reconnu sans
  ambiguïté = celui auquel l'envoi répond (`coalesce(m.fil_id, e.fil_id)`) ; ② l'historique du bien : le mail parti d'une boîte annexe rattache
  « Toute la conversation » (`RATTACHEMENT_BOITE_ANNEXE`, position `conversation`, anciens mails compris) au lieu de « Ce mail + futurs échanges » ;
  ③ les transferts de ces fils héritent du bien (`heriterLesReponsesEnvoyees` : exception `sqlFilDeBoiteAnnexe`) — ailleurs la décision RÉSERVÉE du
  30/11 ne change pas. Absent, par définition : un fil où aucun mail n'est parti de la ligne (un « nouveau » de la boîte générale au même locataire).
- `0cd8fee3` (point 2) : bloc gris, le texte après le tiret en gras (le tiret et la ligne de détail en graisse normale).
- `6afb1862` + `f634a059` (point 3) : « Bibliothèque de mails pré-remplis » (`TITRE_BIBLIOTHEQUE`, Entretiens seulement — le 20 % garde son libellé) ;
  la page se cale sur le haut du bloc, deux fois (à l'ouverture, puis quand la fenêtre d'écriture a placé son curseur).
- `7795f1f3` (point 4) : « Demande au propriétaire » toujours visible en « Date à renseigner », grisée (`bloque` + `mention` de `ListeChoix`) sans
  propriétaire en fiche ; cas 01 : propriétaire _TEST 359 (a.jorel+entretien-cas01-proprio@…), par `entretiens-demo.ts`, en recette.
- `a1ebf837` (point 5) : deux cases ; `sorteDate` `dernier` | `dernier_et_anniversaire` | `anniversaire` ; **536** (`gestion_lot_entretien_declaration`,
  ajout seul) éprouvée sur copie puis APPLIQUÉE à `svav_recette` (garde `current_database()`, hors registre) ; jamais lue par la règle « À jour ».
  534 et 535 (18h04) restent NON appliquées à `svav_recette`.
- `npm test` vert avant chaque commit (dernier : 1 964 fichiers, 29 191) ; banc Chrome (recette, cas 01 et 06) ordinateur et 390 px, clair et sombre
  (`.captures/entretiens-1909/`). Scripts `1` à `6` NON recalés.

#### 🔴🔴 Comment brancher un nouveau module de boîte annexe (assurance PNO, assurance habitation, taxe foncière…) — décision d'Arno du 01/12/2026, 19h09
1. **Une migration** : une table de liens en AJOUT SEUL (déclencheurs `gestion_ajout_seul_refuser` contre UPDATE, DELETE, TRUNCATE), avec
   `cle_idempotence text NOT NULL UNIQUE` (la clé de l'envoi), les colonnes qui désignent la LIGNE du module (ex. `lot_id`, `proprietaire_id`),
   `modele text` (le modèle choisi, ou NULL = message libre) et `demande_le timestamptz DEFAULT now()`. Modèle : 515 (20 %) ou 528 + 533 (Entretiens).
2. **Le registre** : une entrée dans `BOITES_ANNEXES` (`app/lib/gestion/boitesAnnexes.ts`) — `table`, `cleLigne` (la clé TEXTE de la ligne, alias `l`),
   `filtre` (alias `l`, sur `$1`), `sonde` (une colonne de la table). Rien d'autre : la lecture (`mailsDeLaBoite`), le « fil ouvert depuis une boîte
   annexe » (`sqlFilDeBoiteAnnexe` : l'héritage des transferts) et le rattachement s'appliquent d'office.
3. **La route d'envoi** (`app/(admin)/api/admin/gestion/envois/route.ts`) : une marque du module dans le corps (comme `vingtPourcent` / `entretien`),
   le contrôle du destinataire (un mail = un destinataire), `demande.cibles` = le bien de la ligne, `demande.rattachement = { ...RATTACHEMENT_BOITE_ANNEXE }`,
   puis l'insertion du lien (`cle_idempotence` de la demande) — AVANT la mise en file, rien d'écrit en cas de refus.
4. **L'écran** : `ModuleMailSuivi` (fenêtre d'écriture, bibliothèque), `EchangesLigne` (la conversation de la ligne, tout le fil) et
   `echangesDeLaLigne` / `comptesDesFils` (le compte) — les mêmes composants que le 20 % et les Entretiens ; aucune copie.
5. **L'épreuve** : ajouter le module à `app/lib/gestion/boitesAnnexes.test.ts` (réponse de la boîte générale, réponse reçue, transfert : présents ;
   fil non ouvert depuis la boîte : absent).

### 01/12/2026, 19h48 — Entretiens : « Suite à appel » au propriétaire, interlocuteur de l'appel, couleurs par destinataire ; 534 et 535 appliquées — `f9ce6a94`, `c13d031f`, `f35f52f5`, `98f1eeb2`, `c4a073b1` (NON en production, NON poussé, aucune migration nouvelle)
- **534 et 535 APPLIQUÉES à `svav_recette`** (garde `current_database()`, hors registre). ⚠️ En recette, l'alerte « date d'entretien à renseigner » est
  donc ACTIVE (interrupteur activé par défaut) : au prochain bien mis en gestion ou passé à « Entretien à prévoir » = Oui sans date, un mail part à
  a.jorel@sansvisavis.com (remplacement de la recette).
- `f9ce6a94` : `serverOnly.guard.test.ts` — le flake ENOENT (`__garde_eslint_tmp__.ts`) n'était PAS un délai : remède de la course (fichier listé puis
  disparu ignoré, ENOENT seul, vérifié absent, < 5) ; inscrit dans `docs/FLAKES_CONNUS.md`.
- `c13d031f` : le 20 % prend aussi « Bibliothèque de mails pré-remplis » (`TITRE_BIBLIOTHEQUE` déplacé dans `SuiviMail`, défaut du composant commun).
- `f35f52f5` (point 1) : `p_info_echange` / `p_info_message` (`MODELES_INFO_PROPRIETAIRE`, textes exacts), en « Date à renseigner » sur la ligne d'un
  locataire, à la place des versions locataire ; `MODELES_VERS_PROPRIETAIRES` (avec `p_demande`) : marque ligne + propriétaire, refus hors catégorie /
  vers un locataire ; `modeleEnregistre` les enregistre sous `p_appel_*` (même libellé, aucune migration). Bien vacant : versions propriétaire inchangées.
- `98f1eeb2` (point 2) : « Noter un appel » — `InterlocuteurAppel`, choix « Locataire » / « Propriétaire — {nom} » (défaut : le 1er propriétaire) ;
  `noterAppelEntretien` accepte le propriétaire d'un bien loué en « Date à renseigner » seulement (`categorieDuBien`) ; l'appel s'affiche sur la ligne
  (« au propriétaire … ») ; la proposition suit l'interlocuteur (`modeleSuiteAppel(…, rechercheInfo)`), au seul propriétaire appelé (`proprietaireCible`).
- `c4a073b1` (point 3) : `OptionChoix.destinataire` → classes partagées `destinataire-proprietaire` / `destinataire-locataire` (globals.css), le champ
  fermé aussi ; `lch--destinataires` garde le message libre neutre ; légende `legende` de `ModuleMailSuivi`.
- `npm test` vert avant chaque commit (dernier : 1 965 fichiers, 29 209) ; banc Chrome (recette, cas 01 avec son propriétaire _TEST, 06, 17) ordinateur
  et 390 px, clair et sombre (`.captures/entretiens-1948/`). Scripts `1` à `6` NON recalés.

### 01/12/2026, 20h23 — Entretiens : fenêtre de la date (deux lignes, Oui/Non, « Date enregistrée ») ; « Justificatif reçu » (miniatures, « Prévenir ») — `aa5fa155`, `ba9bddd5` (NON en production, NON poussé, aucune migration)
- `aa5fa155` (point 1) : dates sur deux lignes ; les deux cases : confirmation cochée d'office ; dates différentes : question d'Arno + « Oui » / « Non »
  (`reponse`), « Non » ferme sans écrire ; après coup, `DateEnregistree` → fenêtre « Date enregistrée » au niveau de l'ÉCRAN (la ligne change de
  catégorie et la saisie disparaît), qui porte `MESSAGE_DATE_ENREGISTREE` à la place du bandeau. Le cas « date anniversaire seule » garde sa case.
- `ba9bddd5` (point 2) : `piecesDeLaConversation(lot, clé de ligne)` (fils de la ligne, `sqlEstVraiePiece`, la plus récente d'abord) servie par
  `?piecesConversation=&ligne=` sur les deux routes ; miniatures `/api/admin/gestion/pieces/{id}/miniature` + `ApercuFichierDrive` (source `piece`) ;
  l'ancienne liste (pièces des mails du bien) reste dessous, sans doublon. « Prévenir » : `prevenirJustificatifRepo` — `lirePrevenir`, `ligneDeLaCle`,
  `refusPrevenir` (AVANT l'enregistrement), `envoyerPrevenir` (APRÈS sa réussite, un mail par adresse, lien envoi ↔ ligne « message libre »,
  « Toute la conversation ») ; « Joindre le justificatif » : un brouillon serveur (`enregistrerBrouillon`) + une `gestion_brouillon_piece` (`piece_id`
  ou `cle_stockage` de la réalisation) ; textes `texteRemerciementLocataire` / `texteInformationProprietaire` (variante bien vacant).
- Recette : les mails a.jorel+… sont interceptés (simulés) ; le dépôt Drive est refusé en écriture (`interception.ts`) et la réponse le dit.
- `npm test` vert avant chaque commit (dernier : 1 966 fichiers, 29 221) ; banc Chrome (recette, cas 01, 14 avec sa pièce jointe, 17) ordinateur et
  390 px, clair et sombre (`.captures/entretiens-2023/`) — les vignettes restent vides au banc (elles viennent de la route protégée). Scripts `1` à `6` NON recalés.

### 01/12/2026, 20h43 — Entretiens : l'échéance retenue quand les deux dates diffèrent — `bdf55ea1` (NON en production, NON poussé, aucune migration)
- `echeanceRetenue(dernier, dateAnniversaire, périodicité)` (`suiviEntretien.ts`, PUR, la seule règle) : l'occurrence de la date anniversaire
  (± k × périodicité) la plus proche de « dernier entretien + périodicité », à égalité la plus tôt ; `poserDateAnniversaireManquante` l'enregistre
  (`dernier_et_anniversaire`), le journal dit aussi la date saisie si elle diffère ; la fenêtre l'affiche (trois lignes, phrase, catégorie).
- Libellé de la case (« … cette date anniversaire … ») ; « Oui » / « Non » en grille 1fr 1fr (1fr à 390 px).
- `npm test` vert avant le commit (1 966 fichiers, 29 226) ; banc Chrome cas 01 (`.captures/entretiens-2043/`). Scripts `1` à `6` NON recalés.

### 01/12/2026, 20h56 — Entretiens : équipements et demande séparés dans les mails au propriétaire — `d23f6f57` (NON en production, NON poussé, aucune migration)
- Modifiés : `p_demande`, `p_info_echange`, `p_info_message` (les seuls à enchaîner la liste d'équipements et les deux tirets) — `ligneEquipementsConcernes`,
  `MODELES_AVEC_EQUIPEMENTS`, `DEUX_INFORMATIONS` (`mailEntretien.ts`). La ligne « Équipement(s) concerné(s) » est en gras dans la version HTML :
  `brouillonMailSyndic` / `lignesVersHtml` reçoivent une liste facultative de lignes en gras (vide partout ailleurs : rien ne change).
- « Demande au propriétaire » à deux équipements : « nous indiquer, pour chacun : » (sans la virgule devant le deux-points que le gabarit donnait).
- `npm test` vert avant le commit (1 966 fichiers, 29 231) ; banc Chrome cas 01 (`.captures/entretiens-2056/`). Scripts `1` à `6` NON recalés.

### 01/12/2026, 21h04 — Entretiens : lien direct des « Suite à appel » au propriétaire ; lot de 20h53 (fenêtre qui défile, deux miniatures) — `0981168b`, `10fde7d0`, `46367331` (NON en production, NON poussé, aucune migration)
- **Vérification demandée par Arno** : le lot de 20h53 n'était PAS fait (rien dans `git log` ni ici). Fait à partir des deux points tels qu'Arno les rappelle à 21h04
  (le prompt de 20h53 lui-même n'est jamais parvenu à l'agent) :
  - `0981168b` (a) **`FenetreCarte`** (`gestion/CartesPersonnes.tsx`, PARTAGÉE : 8 fichiers la rendent — « Justificatif reçu », « Enregistrer la date
    anniversaire ? », « Date enregistrée », « Écrire au propriétaire ? », fenêtres des contacts…) : hauteur bornée à l'écran (`max-height:calc(100dvh - 32px)`),
    titre en tête, `.cpf-corps` qui défile à l'intérieur (ses blocs ne rétrécissent pas), `.cpf-boutons` fixés en bas sur une barre opaque ;
    `useVerrouDefilement()` bloque la page derrière (compteur commun, libéré à la fermeture). Rien de retiré : texte, lignes, contenu et boutons à l'identique.
    Épreuve `gestion/FenetreCarteDefilement.test.tsx`. Banc : molette réelle hors et dans la fenêtre → page immobile, contenu qui défile, boutons en bas.
  - `10fde7d0` (b) « Justificatif reçu » : `.ent-miniatures` en `repeat(2,minmax(0,1fr))` — deux miniatures par ligne à l'ordinateur ET à 390 px.
- `46367331` (point 2) **lien direct** : `lienInitial` (`Entretiens.tsx`) accepte `p_info_echange` / `p_info_message` (en plus des modèles locataire et de
  `p_demande`) et `entretienProprietaire=<id>` (lu seulement avec un modèle de `MODELES_VERS_PROPRIETAIRES`, retiré de l'adresse) ;
  `lienMailEntretienGestion(cle, modele, proprietaireId)` l'écrit ; `useMailEntretien(…, proprietaireInitialLien)` en fait le `proprietaireCible` initial.
  Effet : depuis la Location, « Noter un appel » (interlocuteur Propriétaire, « Date à renseigner ») → « Ouvrir le mail » → la Gestion s'ouvre sur le bon modèle,
  prérempli pour CE propriétaire seul.
- Ponctuation de d23f6f57 VALIDÉE par Arno (21h04) : « nous indiquer, pour chacun : » et « , pour chacun, en réponse à ce mail : » restent.
- `npm test` vert avant CHAQUE commit (1 967 fichiers, 29 233 → 29 237) ; banc Chrome cas 01 et cas 14, 1280 × 700 et 390 × 844, clair et sombre
  (`.captures/fenetre-defilement-2053/`) ; pièces de cas 14 lues en recette (une seule) et répétées ×3 AU BANC SEULEMENT pour éprouver la grille.
  Scripts `1` à `6` NON recalés.

#### 🧭 ÉTAT COMPLET DU SUIVI DES ENTRETIENS au 01/12/2026, 21h04 (pour reprendre sans contexte)
- **Écrans** : Location › « Entretiens » (lecture, « Noter un appel », « Justificatif reçu », saisie de date ; la Location n'ÉCRIT pas de mail : « Envoyer un mail »
  et « Ouvrir le mail » mènent à la Gestion par `lienMailEntretienGestion`) et Gestion › `?ecran=entretiens` (même composant `EcranEntretiens`, avec le module
  d'envoi). Bouton « Entretiens » avec pastille (rouge en alerte). Code : `app/(admin)/admin/(protected)/location/{Entretiens,MailEntretien}.tsx` ;
  moteur PUR `app/lib/location/{suiviEntretien,mailEntretien}.ts` ; accès données `suiviEntretienRepo.ts`, `entretienAnnexeRepo.ts`, `prevenirJustificatifRepo.ts`,
  `rappelEntretien.ts`, `alerteDateEntretien.ts` ; boîtes annexes communes `app/lib/gestion/boitesAnnexes{,Repo}.ts` (règle verrouillée, voir 19h09).
- **Catégories d'une ligne (bien × locataire, ou bien vacant × propriétaire `…-p<id>`)** : « Date à renseigner » (en tête), « Entretien dépassé », « Alerte »,
  « À venir », « À jour » (seule une RÉALISATION avec justificatif rend « À jour » ; une date déclarée ne le fait jamais).
- **Dates** : périodicité par entretien (526, défaut 12 mois) ; réalisation + facture (527) ; date du dernier entretien DÉCLARÉE sans justificatif (536,
  `gestion_lot_entretien_declaration`) ; saisie sur la ligne en « Date à renseigner » par deux cases (`sorteDate` dernier / dernier_et_anniversaire /
  anniversaire), fenêtre « Enregistrer la date anniversaire ? » ; deux dates différentes → `echeanceRetenue` (20h43). `gestion_lot_entretien` est append-only.
- **Mails** : bibliothèque « Bibliothèque de mails pré-remplis » par réserve — Rappels (date non dépassée), Urgence (dépassée), Suite à un appel, Demande au
  propriétaire ; « Date à renseigner » : `p_demande`, `p_info_echange`, `p_info_message` (au propriétaire d'un bien loué, un brouillon par propriétaire,
  équipements en gras, d23f6f57) ; bien vacant : `p_<modèle>` ; couleurs rouge = propriétaire, vert = locataire ; le serveur refuse un modèle hors réserve
  (`refusModeleHorsReserve`). Envoi ↔ ligne : 528/532/533/534. Rappel automatique J-45 (529) ; alerte interne « entretien dépassé » par rang (530) ;
  « Noter un appel » et relances par rang (531) ; alerte interne « date à renseigner » (535, active en recette, envoie à a.jorel seulement).
- **« Justificatif reçu »** : pièces de toute la conversation en miniatures (deux par ligne), autres pièces du bien, téléversement, dépôt Drive du bail
  (refusé en recette), « Prévenir (facultatif) » : remerciement locataire / information propriétaire envoyés par le serveur après l'enregistrement.
- **Base** : 526 à 536 appliquées à `svav_recette` HORS registre (`svav_migration` n'y porte que 520, 522, 524) ; RIEN en production ; tout est NON poussé.
- **Reste ouvert** : aucune demande d'Arno en attente sur les Entretiens à 21h04.

### 01/12/2026, 21h28 → 23h40 — LE MOTEUR COMMUN DES SUIVIS ANNUELS : Assurance locataire, Assurance PNO, Taxe foncière — `8ef5138e`, `24592b81`, `0fb9b0be`, `f4eead1b`, `05f92522`, `d34d6446`, `5245d1a0`, `32ff6001` + **migrations 537 et 538** (NON en production, NON poussé)
- `8ef5138e` (point 0) « Justificatif reçu » › « Prévenir » : « Informer le propriétaire » toujours affiché (grisé « Aucun propriétaire en fiche — à renseigner
  dans la fiche du bien ») ; propriétaire _TEST 360 du cas 14 (entretiens-demo, recette).
- `24592b81` L1 — `app/lib/suivis/moteurSuivi.ts` (PUR : catégories, statut pour un seuil, classement, compteurs/pastille, recherche, calendrier ouvré,
  rappel J-x, cadence des alertes, `echeanceSuiviAnnuel`) et `configSuivis.ts` (une `ConfigSuivi` par suivi) ; les Entretiens = `CONFIG_ENTRETIENS`
  (`REGLES_ENTRETIENS` 45/45/15) ; leurs fonctions appellent le moteur — comportement identique.
- `0fb9b0be` L2 « Assurance locataire » — décisions d'Arno (21h48) : OPTION 2 (sans justificatif, la prochaine occurrence à venir : personne en « Dépassé » au
  départ) ; date d'entrée saisie sur la ligne → occupation ET bail seulement s'ils sont vides, journal. **537** (tables communes, ajout seul, colonne `suivi`) :
  copie jetable puis `svav_recette`. Factorisés pour éviter toute copie : Drive (`niveauxSousDossier`, `deposerCopieDansDossier`), boîte de la ligne
  (`boiteDesLignes`/`piecesDeLaConversation` reçoivent la lecture du module), « Prévenir » (`noter`/`prefixe` injectés), minuterie (`passesDesSuivisAnnuels`).
- `f4eead1b` L3 — formulaire du bien (le MÊME en création/modification, Gestion/Location) : bloc EXISTANT « Assurance PNO » enrichi à sa place de « Périodicité »
  (décision 22h52, option 1) ; bloc « Taxe foncière » à côté d'« Entretien à prévoir » (rangée à trois `loc-charges--trio`, 15/10 proposé au focus, jamais
  écrit sans enregistrement) ; ancienne → nouvelle + journal par l'encart (`avecSuivisBien`) ; **538** (pno_periodicite_mois, tf_date_anniversaire,
  tf_periodicite_mois, aucune valeur posée) : copie jetable puis `svav_recette`.
- `05f92522` L4 « Assurance PNO » — une ligne par bien en gestion (vacant compris), au(x) propriétaire(s), un mail chacun ; « Non » ou non renseignée →
  « Date à renseigner », sans rappel, « PNO déclarée absente » si « Non » (décision 22h52) ; date saisie sur la ligne → « Assurance PNO » passe à « Oui ».
- `d34d6446` L5 « Taxe foncière » — textes sans risque ni urgence, réserve « Relance » ; `5245d1a0` L6 — entrées de la colonne de gauche (sous « Entretiens »,
  avant « Syndics ») et boutons de la Location ; `32ff6001` L7 — `app/scripts/suivis-demo.ts` (27 biens _TEST en recette), Drive sorti dans
  `suiviAnnuelDriveRepo.ts` (garde serverOnly), « Propriétaire à renseigner » sans « Bien vacant » pour PNO/TF.
- Le bloc d'état de la Gestion reste affiché sur les trois écrans (décision 22h52 : pas de retrait sans « oui pour l'en-tête des 3 suivis »).
- ⚠️ À SURVEILLER : le typage SANS cache (`.tsbuildinfo` absent, ex. nouvelle copie du dépôt) demande ~5,1 Go, au-delà des 4,3 Go par défaut de Node (`npm
  test` meurt alors dans `tsc --noEmit`) ; avec le cache : ~2 Go. Rien n'a été changé dans package.json (décision à prendre par Arno).
- ⚠️ La preuve de L7 sur copie jetable a déposé 3 petits PDF _TEST dans le stockage (`location/suivis/<suivi>/<bien>/`), sans base derrière.
- `npm test` vert avant CHAQUE commit (dernier : 1 975 fichiers, 29 298) ; banc Chrome (recette en lecture) ordinateur et 390 px, clair et sombre :
  `.captures/{prevenir-proprietaire-2128,assurance-locataire-l2,bien-suivis-l3,assurance-pno-l4,taxe-fonciere-l5,boutons-l6,demo-suivis-l7}/` ; textes complets
  des modèles : `modeles-assurance-locataire.md`, `modeles-assurance-pno.md`, `modeles-taxe-fonciere.md`. Scripts `1` à `6` NON recalés.

#### 🧭 ÉTAT COMPLET DES SUIVIS ANNUELS au 01/12/2026, 23h40 (pour reprendre sans contexte)
- **Un seul écran** : `EcranEntretiens` + `config` (Location : `/admin/location/{assurance-locataire,assurance-pno,taxe-fonciere}` via `PageSuivi` ; Gestion :
  `?ecran={assurance_locataire,assurance_pno,taxe_fonciere}`). La config arrive par contexte (`SuiviCtx`) jusqu'à la ligne, la saisie de date, « Justificatif
  reçu », « Noter un appel » et le module d'écriture (`useMailEntretien(…, cfg)`, branche « bibliothèque des suivis »).
- **Lectures** : `lectureSuivis.ts` (même porte dans `/api/admin/location` et `/api/admin/gestion/preavis`) ; **écritures** : `/api/admin/location/suivis`
  (justificatif JSON/multipart, Drive, appel, date-entree, date-anniversaire, interrupteur) ; **envoi** : marque `entretien` + `suivi` (`marqueSuivi`) dans
  `envois/route.ts` — destinataire relu, modèle revérifié sur la catégorie du moment (`refusModeleSuivi`), lien `gestion_suivi_mail`.
- **Règles** : J-15 (alerte et rappel), alertes internes tous les 15 jours (rang 1 au lendemain ouvré), « date à renseigner » d'un NOUVEAU bien (créé après
  l'activation) sous l'interrupteur des alertes ; deux interrupteurs par suivi (Paramètres › « Suivis annuels »), DÉSACTIVÉS par défaut (aucune ligne).
- **Base** : 537 et 538 appliquées à `svav_recette` HORS registre ; RIEN en production.
- **Tableau du jeu de démonstration** : `.captures/demo-suivis-l7/rapport-*.txt`.

#### 🔴🔴 Comment brancher un 5ᵉ suivi annuel (ex. « Contrat d'entretien de l'ascenseur »)
1. **Migration** : ajouter la clé aux CHECK `suivi IN (…)` des tables 537 (une migration de plus, ajout seul) ; si sa date vit sur le bien, la colonne
   (comme la 538), et le champ dans `bienComplet.ts` / `encartBien.ts` / `creationBienRepo.ts` / `CreationBien.tsx` (ancienne → nouvelle, journal).
2. **`modelesSuivis.ts`** : `CleSuiviAnnuel`, `DESTINATAIRE_SUIVI`, un objet `TextesSuivi` (libellés, 8 textes, remerciement, information facultative,
   `titreUrgence`) dans `TEXTES_SUIVIS`.
3. **`configSuivis.ts`** : une `ConfigSuivi` (titre, textes d'écran, paramètres de lecture et de pastille, `ecranGestion`, `pagePleine`, `regles`,
   `destinataire`, `saisieDate`, `cheminDrive`, `prochaineEcheance`) dans `CONFIGS_SUIVIS`.
4. **`suiviAnnuelRepo.ts`** : sa source dans `SOURCES` (`sourceDuBien` si une ligne par bien) ; **`suiviAnnuelDriveRepo.ts`** : ses clés Drive (arborescence du 19/10).
5. **Registre** `BOITES_ANNEXES` (`app/lib/gestion/boitesAnnexes.ts`) : une entrée sur `gestion_suivi_mail` filtrée par `l.suivi`.
6. **Écrans** : `ecranUrl.ts` (le type `Ecran` et `ECRANS`), `GestionVue.tsx` (le test d'écran et `suivisAnnuels` de la colonne), la page Location
   (copie de `assurance-pno/page.tsx`) et `retourSousPages.test.ts`, le bouton de `location/page.tsx`. Paramètres et minuterie le prennent d'office.
7. **Épreuves** : un fichier `app/lib/suivis/<suivi>.test.ts` (config, textes, refus, passages) et l'écran (`Suivi….test.tsx`) ; `npm test` complet.

### 01/12/2026, 23h48 → 02/12/2026 — recette en panne (cause : le serveur, pas le code), mémoire du typage, rotation OVH installable seule — `3d8d5b33`, `e9a7ed5c`, `394fe7f1` (NON en production, NON poussé, aucune migration)
- **Panne** « Lecture impossible » sur « 20 % à restituer » et « Assurance PNO » : le `next dev` de recette (lancé 26 h plus tôt) avait perdu, au rechargement à chaud
  de Turbopack pendant L2, un module de `/api/admin/gestion/preavis` (« module factory is not available » sur `vingtPourcentRepo`, 318 réponses 500, aucun cycle
  d'imports ; journal gardé : `.captures/panne-recette-2348/serveur-avant-relance.log`). **Serveur RELANCÉ** avec la même commande
  (`RECETTE_URL_PUBLIQUE=… RECETTE_ENVOI_REEL_VERS=a.jorel@sansvisavis.com npm run recette > .captures/recette-interception/serveur-2026-11-23.log 2>&1`, tunnel
  cloudflared inchangé). `3d8d5b33` : la sonde `app/lib/suivis/sondeEcrans.itest.ts` (à lancer À LA DEMANDE après une série de modifications pendant que le
  serveur tourne) interroge le VRAI serveur, Gestion et Location : tout répond (20 % 0,54 s ; Entretiens 0,17 s ; suivis 0,07–0,09 s ; Gestion 0,78 s ; boîte 0,89 s).
  Commande : `DATABASE_URL=…/svav_recette SONDE_COMPTE=a.jorel@sansvisavis.com npx vitest run --config vitest.integration.config.ts app/lib/suivis/sondeEcrans.itest.ts`.
- `e9a7ed5c` : `npm test` et `npm run typecheck` donnent 8 Go à tsc (sans cache : ~5,4 Go) — éprouvé, cache mis de côté : vert.
- Date PNO saisie sur la ligne → « Assurance PNO » passe à « Oui » : VALIDÉ par Arno (23h48).
- `394fe7f1` ROTATION OVH SEULE (production à 87 %) : `deploy/sauvegarde/rotation-ovh-autonome.mjs` (même code, sans dépendance, empreinte des sources en tête)
  et `rotation-ovh-autonome.conf` (même fichier systemd que celui de l'application : un seul branchement). Hors dépôt : `.captures/maj/11-installer-rotation-ovh.sh`
  (nouveau) ; `.captures/maj/10-rotation-ovh.sh` choisit sur le serveur le code de current s'il y est (inchangé), sinon `outils/rotation-ovh`. À LANCER PAR ARNO,
  dans l'ordre : `bash .captures/maj/11-installer-rotation-ovh.sh` → `bash .captures/maj/10-rotation-ovh.sh --essai` → (le même jour)
  `bash .captures/maj/10-rotation-ovh.sh --appliquer`. La mise en production complète (526 à 538) n'a rien à faire de plus : le branchement autonome reste valide
  (hors de current) ; un `10 --appliquer` ultérieur le remplace par celui de l'application, au même fichier. Scripts `1` à `6` NON recalés ; rien lancé sur svav-prod.
- Le bloc d'état de la Gestion reste sur les trois nouveaux écrans (réponse d'Arno attendue).

### ✅ 02/12/2026, 00h10-00h13 — ROTATION OVH INSTALLÉE SEULE EN PRODUCTION (scripts lancés par Arno) — code `394fe7f1`, aucune mise en production de l'application
- `11-installer-rotation-ovh.sh` RÉUSSI : seuls `rotation-ovh-autonome.mjs` et `rotation-ovh-autonome.conf` déposés dans `/home/ubuntu/sansvisavis/outils/rotation-ovh`,
  empreintes conformes à `394fe7f1` ; application, base et current non touchés.
- `10-rotation-ovh.sh --essai` RÉUSSI : 60 archives, 29 retraits, empreinte des retraits `29-87e92a81`, occupation estimée après rotation 47 %.
- `10-rotation-ovh.sh --appliquer` RÉUSSI : 29 archives supprimées (du 15/10 au 16/11), 31 gardées (celle du 14/10, une par semaine de W42 à W47, toutes celles
  des 14 derniers jours, la plus récente du 01/12). Branchement nocturne installé : `/etc/systemd/system/svav-sauvegarde.service.d/rotation-ovh.conf`
  (ExecStartPost après svav-sauvegarde-ovh, code AUTONOME d'`outils/rotation-ovh`). Prochaine sauvegarde à 03h30, suivie de la rotation.
- **Écart constaté** : l'espace relu après la rotation donnait 361,7 Go occupés (67 %) et `df` 337 G sur 500 G (68 %), au lieu des 251,9 Go estimés.
  **Cause** (contrôle en lecture seule à 00h13, `.captures/maj/controles-espace-ovh-2026-12-02-0013.txt`) : il ne reste que les 31 archives gardées (7,7 à 7,8 G
  chacune, ~240 G au total), plus `.banner` et `.ftpquota` ; l'espace de sauvegarde OVH (NFS ftpback, compteur `.ftpquota`) prend les suppressions en compte
  AVEC RETARD. Rien à corriger de notre côté. Sous le seuil d'alerte de 85 %.
- **RESTE À FAIRE** :
  1. dans le mail de surveillance du matin (02/12/2026) : vérifier que l'espace OVH est revenu vers 50 % et que le passage nocturne de la rotation
     (« mode NUIT », après la copie de 03h30) est journalisé ;
  2. lors de la prochaine mise en production complète (migrations 526 à 538) : vérifier que la rotation de l'application reprend le MÊME fichier
     `rotation-ovh.conf` (un `10-rotation-ovh.sh --appliquer` installe alors la version de current au même nom), sans doublon de branchement.

### ✅ 02/12/2026, 00h43 → 01h01 — MISE EN PRODUCTION DE `926526ed` RÉUSSIE (lancée par Arno ; 96 commits depuis 9c5c6b13 ; migrations 526 à 538)
- **Épreuve copie-prod** (`.captures/migrations-526-538/` : copier-prod.sh, epreuve.sh, effacer-copie-prod.sh, lire-ecrans.ts) RÉUSSIE à 00h43 : plan exactement
  526→538, 332 tables d'avant identiques (lignes et empreinte du contenu), ajouts conformes, 2e passe sans casse, écrans de suivi lisibles, envois automatiques
  désactivés ; copie effacée.
- **Sauvegarde** `2026-12-02_0044` (1-sauvegarde.sh) : la rotation OVH s'est déclenchée derrière la copie (0 suppression, espace OVH 49 %). **Push** OK.
  **Essai** RÉUSSI (00h54). **Appliquer** RÉUSSI (01h01) : `926526ed` en service, 13 migrations 526→538 inscrites, golden 11/11, 18 contrôles OK.
  **Vérifier** (ÉTAPE E) RÉUSSI : aucun envoi automatique actif sauf l'alerte interne « date d'entretien à renseigner » (à l'équipe, non rétroactive), aucune
  trace d'envoi, aucune donnée « _TEST », rotation OVH inchangée et sans doublon (son branchement appelle toujours `outils/rotation-ovh`, hors de current :
  le point 2 du « reste à faire » précédent est vérifié ; `10-rotation-ovh.sh --appliquer` n'est pas à relancer).
- **RESTE À FAIRE** :
  1. Arno relit les modèles de mails des quatre suivis (Entretiens, Assurance locataire, Assurance PNO, Taxe foncière) AVANT d'allumer le moindre
     interrupteur en production ;
  2. Arno répond : retirer ou non le bloc d'état de la Gestion des trois nouveaux écrans (il reste tant que la première ligne d'un message d'Arno ne dit
     pas « oui pour l'en-tête des 3 suivis ») ;
  3. l'équipe saisit les dates PNO et Taxe foncière des biens — pastilles de départ en production : PNO 335, Taxe foncière 346, Assurance locataire 10,
     Entretiens 3 ;
  4. bail 542 (28 avenue Marceau, JEULIN) à relier à la ligne 847 par l'équipe.

### 02/12/2026, 01h11 et 01h16 — bloc d'état retiré des trois suivis, colonne de la boîte gardée, coordonnées des locataires — `cecd1ee1`, `b9fb31ca`, `04d9ae5c` (NON en production, NON poussé, aucune migration)
- `cecd1ee1` : « Assurance locataire », « Assurance PNO », « Taxe foncière » de la Gestion SANS le bloc d'état (accord d'Arno pour ces trois écrans) —
  même mécanisme qu'« Entretiens » (`sansBlocVingt`) ; « ← Retour à la Gestion » et l'écran Gestion inchangés. Les pages pleines de la Location n'ont jamais eu ce bloc.
- `b9fb31ca` : la colonne de la boîte mail en plein écran RESTE à gauche. CAUSE : elle n'existait que dans `PleinEcranBoite` (portail `ColonneMode` +
  `data-gst-plein`), rendu sur l'écran « boîte » seulement ; un raccourci changeait d'écran, la boîte se démontait, la barre rendait ses tuiles. REMÈDE :
  chaque entrée pose `col=boite` (`ecranUrl` : lu, écrit, comparé ; `colonneSuivante`, pure) et GestionVue garde la même `PleinEcranBoite` (`boiteAvec`)
  qui rend l'écran à droite, entrée active en évidence ; une étiquette ramène à la boîte ; « Précédent », rechargement et `?retour=` de la fiche du bien
  la gardent ; Événements : une seule colonne, titre et compteur en tête de l'écran. Hors plein écran : rien ne change. Il n'existe pas de boîte en plein
  écran dans la Location : la règle vaut pour la Gestion, où vivent tous ces raccourcis (Préavis, 20 %, Entretiens et les trois suivis compris).
- `04d9ae5c` : coordonnées dans la ligne dépliée des QUATRE suivis. CAUSE : une ligne adressée au PROPRIÉTAIRE (PNO, taxe foncière, bien vacant des
  Entretiens) chargeait ses coordonnées avec une liste de locataires VIDE — « — » même quand le bien était loué (recette : 11bis rue Bourgeois,
  Deuil-la-Barre, NOEL Rachel en place ; la production n'a pas été lue). REMÈDE : `locatairesEnPlaceDesLots`, tous les colocataires, « Bien vacant »
  (`ContactsSortie.vacant`), même composant `Coordonnees`, agencement inchangé ; champ « À » : locataires en place ET propriétaires avec leur rôle
  (`suggestionsDeLaLigne`), « un mail = un destinataire » sur chaque personne (`groupesUnDestinataire`). Recette : PNO et TF 384 lignes avec locataire, 91 vacantes.
- Vérifié au banc Chrome (vrais composants, données de la recette anonymisées) : les 12 raccourcis, Réception, Précédent, hors plein écran ; une ligne de
  chaque suivi ; ordinateur et 390 px, clair et sombre — captures `.captures/verif-colonne-coordonnees/`. Les suggestions du champ « À » sont éprouvées
  par vitest (le banc n'a pas de contexte d'envoi). Scripts `1` à `6` NON recalés.

### ✅ 02/12/2026, 08h47 → 09h20 — MISE EN PRODUCTION DE `7841682f` RÉUSSIE (lancée par Arno ; `cecd1ee1`, `b9fb31ca`, `04d9ae5c` et la passation ; AUCUNE migration)
- Scripts `.captures/maj/1` à `6` recalés sur `7841682f` à 08h41 (version précédente `926526ed`, 0 migration attendue ; `5-verifier.sh` lit en plus, dans la
  version en service, la condition qui retire le bloc d'état des trois suivis, le marqueur `col=boite` et « Bien vacant »).
- **Sauvegarde** `2026-12-02_0847` (1-sauvegarde.sh) : rotation OVH déclenchée derrière la copie (0 suppression, espace OVH 51 %). **Push** OK.
  **Essai** RÉUSSI (09h15, 0 migration). **Appliquer** RÉUSSI (09h20) : `7841682f` en service, golden 11/11, 17 contrôles OK ; 1 alerte déjà présente
  avant la bascule, non bloquante : « Relève Gestion » (dernière passe 08h54).
- **Vérifier** (ÉTAPE E) RÉUSSI : bloc d'état de la Gestion absent d'« Assurance locataire », « Assurance PNO », « Taxe foncière » ; `col=boite` servi ;
  « Bien vacant » servi ; aucun envoi automatique actif sauf l'alerte interne « date d'entretien à renseigner » ; aucune trace d'envoi ; rotation OVH inchangée.
- Le point 2 du « reste à faire » de 01h01 (bloc d'état des trois suivis) est soldé : retiré sur accord d'Arno (01h11), en production depuis 09h20.
- **RESTE À FAIRE** :
  1. Arno relit les modèles de mails des quatre suivis (Entretiens, Assurance locataire, Assurance PNO, Taxe foncière) AVANT d'allumer le moindre
     interrupteur en production ;
  2. l'équipe saisit les dates PNO et Taxe foncière des biens ;
  3. bail 542 (28 avenue Marceau, JEULIN) à relier à la ligne 847 par l'équipe ;
  4. surveiller que l'alerte « Relève Gestion » disparaît ; si elle persiste : diagnostic de la relève en production (scripts écrits par Claude, lancés par Arno).

### 02/12/2026, 10h22 → 10h42 (et « a ») — TAXE FONCIÈRE : calendrier, mail du 15 septembre, modèles, avis multi-biens ; INTERRUPTEUR PAR MODULE — `55c23b2c`, `4e2353f4`, `49c4422e`, `59ea2e1e`, `2c95ec15`, `f174d05a`, `9ea628e9` (NON en production, NON poussé ; migrations 539 et 540)
- Réponses d'Arno (10h42) : **1a** « Dépassé » jusqu'à réception de l'avis, au plus tard jusqu'au 15/09 suivant (l'année nouvelle démarre en « Alerte »), l'avis
  non reçu consigné « avis {année} non reçu » ; **2a** la date du bien remplace le 15/10 (jour et mois, « Alerte » 30 jours avant), le bien reste dans le mail
  du 15/09 ; **3a** un mail envoyé à la main liste tous les biens en attente du propriétaire, conversation rattachée à chacun ; **« a »** le suivi démarre
  avec 2027 (échéances passées au lancement ignorées ; une dérogation dont la fenêtre est ouverte compte) ; choix validés : rappel J-15 remplacé par le
  15/09 (même interrupteur), pastille = Alerte + Dépassé + Propriétaire à renseigner, alerte des 20 % bloquée par le module inactif, bascule réservée aux admins.
- `55c23b2c` A1 calendrier (`calendrierTaxeFonciere`, PUR ; `statutImpose` du moteur commun). « Propriétaire à renseigner » à la place de « Date à
  renseigner » (bien sans propriétaire avec e-mail) ; l'alerte interne « date à renseigner » ne vise plus la taxe foncière. Lancement fixé au 02/12/2026
  (`LANCEMENT_TF`). **Pastille recette : 53** (51 propriétaires à renseigner + 2 dérogations `_TEST` en alerte ; 346 avant). « avis {année} non reçu » :
  dans l'historique des relances de la ligne et UNE ligne au journal du bien (`location_taxe_fonciere_avis_non_recu`) — ⚠️ la fiche du bien n'affiche de
  son journal que les modifications de l'encart : cette ligne est une trace d'audit, visible sur la ligne du suivi.
- `4e2353f4` A3 modèles : textes EXACTS d'Arno (apostrophes typographiques comme le reste de la bibliothèque) ; variante « bien vacant » de la phrase TEOM
  construite pour les deux relances sur le modèle du mail du 15/09 (« … la part qui revient à votre locataire lorsque le bien est loué ») ; « Suite à un
  appel » adapté à {liste} (un bien : « pour le bien situé … » ; plusieurs : la liste) ; une seule relance en « Dépassé ». 3a : marque `lotIds` + `annee`,
  relus par le serveur (`biensDuMailTaxeFonciere`), cibles de l'envoi ; **migration 539** `gestion_suivi_mail_bien` (ajout seul) — l'index unique de la 537
  n'est PAS touché (l'ancien code s'appuie sur `ON CONFLICT (cle_idempotence)` : un retour arrière reste sûr).
- `49c4422e` A2 le mail du 15/09 (`planMailQuinzeSeptembre`, `passeMailQuinzeSeptembre`) : le jour même seulement, 9 h-11 h ; trace « p{id} » au 15/09 de
  l'année dans `gestion_suivi_rappel`, relue sous verrou ; Paramètres « Mail automatique du 15 septembre », aperçu du prochain 15/09. **Simulation du
  15/09/2027 sur la recette (LECTURE SEULE, rien écrit ni envoyé) : 331 mails, 441 biens listés, 64 propriétaires à plusieurs biens, 72 mails avec un bien
  vacant, 18 propriétaires sans adresse écartés.**
- `59ea2e1e` A4 « Justificatif reçu » multi-biens (autres biens proposés, rien de coché ; relus par le serveur ; même pièce, journal de chacun).
- `2c95ec15` B interrupteur par module (route `/api/admin/suivis/modules`, `InterrupteurModule.tsx`, **migration 540** `gestion_suivi_module`, aucune ligne =
  actif) ; contrôle `moduleSuiviActif` dans CHAQUE passe automatique (suivis, Entretiens, alerte date, 20 %), sous verrou pour les suivis ; base illisible :
  rien ne part. Aucune somme de pastilles n'existait dans le code : « exclu de toute somme » est vrai par construction.
- `f174d05a` et `9ea628e9` : trouvés au Chrome — la ligne « Année de l'avis » ; et l'en-tête des écrans de suivi MASQUÉ dans la colonne de la boîte en plein
  écran depuis `b9fb31ca` (la règle `:root[data-gst-plein="1"] .svv-page-head` visait toute la page) : rétabli pour ces cinq écrans seulement.
- **Migrations 539 et 540** : éprouvées chacune sur une base jetable (schéma de la recette, deux passes, déclencheurs d'ajout seul vérifiés, base effacée),
  puis appliquées à `svav_recette` UNIQUEMENT, HORS registre (comme 537 et 538). Le contrôleur des migrations les accepte (enveloppées, réversibles).
- **Serveur de recette REDÉMARRÉ** (même commande ; nouveau journal `.captures/recette-interception/serveur-2026-12-02.log`, l'ancien gardé) : sa route
  Gestion gardait une ancienne version de `contactsGroupesRepo` (« locatairesEnPlaceDesLots is not a function », 121 fois depuis le lot de 01h16) — les
  écrans PNO, Taxe foncière et Assurance locataire de la GESTION étaient en « Lecture impossible » en recette ; la Location et la production (construite à
  neuf) n'étaient pas concernées.
- Vérifié au Chrome sur localhost:3000 (session d'Arno, RIEN enregistré : aucun brouillon, aucun envoi, aucune ligne de module, relu en base) : ordinateur et
  390 px, clair et sombre ; l'état « inactif » SIMULÉ dans la page (réponses de la route interceptées, le serveur n'a rien reçu) — captures
  `.captures/verif-taxe-fonciere-modules/` (01 à 12). Scripts `1` à `6` NON recalés.
- **RESTE À FAIRE** (remplace la liste de 09h20) :
  1. Arno relit les modèles de mails des quatre suivis — dont les TROIS nouveaux de la taxe foncière — AVANT d'allumer le moindre interrupteur en production ;
  2. l'équipe saisit les dates **PNO** des biens ; **plus aucune date de taxe foncière à saisir** (le 15/10 pour tous ; une date saisie devient une dérogation) ;
  3. bail 542 (28 avenue Marceau, JEULIN) à relier à la ligne 847 par l'équipe ;
  4. surveiller que l'alerte « Relève Gestion » disparaît ; si elle persiste : diagnostic de la relève en production (scripts écrits par Claude, lancés par Arno) ;
  5. à la prochaine mise en production : migrations 539 et 540 à faire partir (épreuve copie-prod, scripts 1 à 6 à recaler).

### ✅ 02/12/2026, 14h17 → 14h36 — MISE EN PRODUCTION DE `bfd12083` RÉUSSIE (lancée par Arno ; taxe foncière, interrupteur par module ; migrations 539 et 540)
- **Épreuve copie-prod** (`.captures/migrations-539-540/` : copier-prod.sh, epreuve.sh, lire-ecrans.ts, effacer-copie-prod.sh) RÉUSSIE à 14h17 : plan exactement
  539 puis 540, tables d'avant identiques, 2e passe sans casse, écrans des cinq suivis lisibles ; copie effacée.
- **Sauvegarde** `2026-12-02_1418` (1-sauvegarde.sh ; espace OVH 52 %). **Push** OK. **Essai** RÉUSSI (14h28). **Appliquer** RÉUSSI (14h33) : `bfd12083` en
  service, 539 et 540 inscrites, golden 11/11, 18 contrôles OK.
- **FAUX ÉCHEC du 2e lancement** : `4-appliquer.sh` relancé à 14h36 — le serveur a répondu « DÉJÀ EN SERVICE — rien à faire » (rien n'a changé), mais le contrôle
  local attendait 2 migrations « appliquées et inscrites » dans CE journal et a affiché « ÉTAPE D EN ÉCHEC ». Corrigé par `a81a222a` : la règle
  `app/lib/ops/conclusionAppliquer.ts` et la commande `scripts/conclure-appliquer.ts`, que `4-appliquer.sh` appelle désormais (« DÉJÀ EN SERVICE — rien à
  faire, mise à jour déjà faite », sans KO, après la seule vérification que les migrations attendues sont inscrites au registre, en lecture seule) ; rejouée
  sur les journaux réels de 14h28 et 14h36.
- **Vérifier** (ÉTAPE E) RÉUSSI : les cinq interrupteurs de module ACTIFS (aucune ligne) ; le mail du 15/09 désactivé, aucune trace ; aucun envoi automatique
  actif sauf l'alerte interne « date d'entretien à renseigner » ; rotation OVH inchangée ; taxe foncière en production : 346 biens en gestion, 2
  « Propriétaire à renseigner », 0 dérogation (la pastille de départ est donc 2 ; tous les autres biens « À venir » jusqu'au 15/09/2027).
- **RESTE À FAIRE** (remplace la liste de 10h42) :
  1. Arno relit les modèles de mails des quatre suivis — dont les trois de la taxe foncière — AVANT d'allumer le moindre interrupteur en production ;
  2. l'équipe saisit les dates **PNO** des biens (plus aucune date de taxe foncière : le 15/10 pour tous) ;
  3. bail 542 (28 avenue Marceau, JEULIN) à relier à la ligne 847 par l'équipe ;
  4. à décider : `8-rattrapage-honoraires-suivi.sh --appliquer` (seul l'essai a été lancé, le 30/11) et le classement des mails Monga « À classer »
     (42 références sans événement).

### 02/12/2026, 15h10 → 15h19 — BAIL 542 / LIGNE 847 : une ligne du Suivi qui SEMBLE être celle d'un bail — `29743331`, `4b22032e` (NON en production, NON poussé, aucune migration)
- **Diagnostic** : une ligne de suivi n'est reconnue comme celle d'un bail QUE par son lien `bail_id` ; le bloc 4 de la fiche locataire la cherche par ce lien
  seul. La ligne 847 (importée avec le fichier d'octobre le 27/10) n'a ni bail, ni bien, ni propriétaire, ni locataire rattachés — seulement ses libellés
  (lecture de production du 10/11, `.captures/doublon-renvoi-adhoc/resultat-prod.txt`) — et le bail 542 n'a été créé que le 06/11 : rien à rattacher à
  l'import. La recherche des lignes importées existait côté serveur, mais seul « Nouveau locataire » proposait de les relier ; le bloc 4 renvoyait le refus.
  Les AUTRES baux concernés en production : la liste sort de l'ESSAI du script 12 (la recette, plus ancienne, n'a ni ce cas ni aucun autre : 0 sur 218).
- **Choix d'Arno (15h19, « a »)** : une ligne sans bien ni adresse (l'import n'en pose jamais sur une ligne non rattachée) est admise si : même locataire, mois
  de l'entrée ± 1, même total HT à 0,01 € près, et son libellé propriétaire contient le nom du propriétaire du bail (sans casse ni accents ; libellé vide :
  critère ignoré) ; une ligne qui porte un bien doit porter celui du bail. JAMAIS automatique : le bloc 4 PROPOSE ; plusieurs lignes : toutes proposées.
- `29743331` : le bloc 4 dit « Une ligne du Suivi semble correspondre à ce bail : {mois} — {propriétaire} / {locataire} — {total} HT », « Rattacher à cette
  ligne » (seul `bail_id`, confirmé, journalisé `location_ligne_correspondante_rattachee`) ou « Ce n'est pas la même location » (journal
  `location_ligne_correspondante_ecartee`, lu pour ne plus la proposer) ; une NOUVELLE ligne est refusée par le serveur tant qu'une ligne correspondante n'est
  pas écartée (le choix « nouvelle » de « Nouveau locataire » vaut écart, journalisé). Droits : ceux du bloc 4 (`exigerCompteActif(…, 'gestion')`).
- `4b22032e` : script `npm run location:bail-542:rattacher`, lanceur `.captures/maj/12-rattacher-bail-542.sh` (hors dépôt, sur le modèle du 9) — --essai :
  avant / après et la liste des autres baux concernés, lecture seule ; --appliquer : essai réussi du jour + sauvegarde du jour, le seul lien 847 → 542, refus
  si la ligne a changé ou est rattachée ailleurs. ⚠️ Le garde `serverOnly.guard` des scripts CLI a refusé un premier jet (chaîne vers `indicesRepo`) : la sonde
  du formulaire est lue directement, sans `conditionsEntreeRepo`.
- **RESTE À FAIRE** (remplace la liste de 14h36) :
  1. Arno relit les modèles de mails des quatre suivis — dont les trois de la taxe foncière — AVANT d'allumer le moindre interrupteur en production ;
  2. l'équipe saisit les dates **PNO** des biens ;
  3. bail 542 ↔ ligne 847 : à la prochaine mise en production (`29743331`, `4b22032e`, aucune migration ; scripts 1 à 6 à recaler), lancer
     `bash .captures/maj/12-rattacher-bail-542.sh --essai`, puis, le même jour après la sauvegarde, `--appliquer` — et décider des autres baux que l'essai
     liste (chacun se rattache à la main depuis son bloc 4) ; ce point sort de la liste une fois le script lancé ;
  4. à décider : `8-rattrapage-honoraires-suivi.sh --appliquer` et le classement des mails Monga « À classer ».

**ÉTAT COURANT (02/12/2026, 15h19) : PRODUCTION = `bfd12083`** depuis le 02/12/2026, 14h33, migrations jusqu'à 540 ; GitHub = `bfd12083` ; NON poussés : `a81a222a` (conclusion de l'étape D), `2590c27e` (passation), `29743331` (bloc 4 : ligne du Suivi qui semble correspondre), `4b22032e` (script 12 du bail 542) et cette passation — aucune migration. Restent à décider : `8-rattrapage-honoraires-suivi.sh --appliquer` (seul l'essai a été lancé, le 30/11 à 22h28 ; le rattrapage 7 a été appliqué le 30/11 à 22h26) ; le classement des mails Monga « À classer » (42 références sans événement).

### 04/12/2026 — RDV d'agenda pré-visite / état des lieux de sortie : contenu complet, invitations entre collègues toujours envoyées, RATTRAPAGE à la mise en production — `70a89876` + ce lot (NON en production, NON poussé, aucune migration)
- **Constat d'Arno (dossier SIDERIS SAINTILAN, lot 309)** : RDV « Occupé » sans titre chez Alexandra DA SILVA ; Jean-Baptiste PONS jamais invité ; Alexandra
  retirée mais encore « en attente ». Diagnostic de production : `.captures/previsite-agenda/prod-lecture-seule-sideris.sql` (lecture seule, NON lancé) —
  ses vérifications sont reprises dans la simulation du rattrapage ci-dessous : Arno n'a aucune requête à lancer lui-même.
- `70a89876` : titre « Pré-visite — NOMS — adresse » / « État des lieux de sortie — NOMS — adresse » ; description (lien du compte rendu en tête pour la
  pré-visite, bien, accès, locataires, propriétaires, collaborateurs, « non renseigné ») ; empreinte du contenu au journal des appels d'agenda ; la
  minuterie (5 min) réécrit l'événement d'un RDV à venir dont le contenu a changé ; un collègue gardé jamais invité est réinvité à la modification.
- Ce lot : **accord d'Arno (04/12/2026)** — les invitations ENTRE COLLÈGUES d'un RDV de préavis partent TOUJOURS, sans le droit d'envoi au nom de gestion@
  de la personne qui valide (`envoyerInvitationsCollegues`, expéditeur système gestion@, réglage « envoyer les demandes par mail » et verrous recette /
  préavis de test inchangés) ; locataires, propriétaires, partenaires : règles inchangées. Mail de l'heure de début : inchangé (tous ceux qui n'ont pas refusé).
- **RATTRAPAGE — `npm run location:rdv:rattraper`** (`scripts/rattraper-rdv-preavis.ts`, règle `app/lib/location/rattrapageRdvPreavis.ts`) : RDV de
  pré-visite et d'état des lieux de sortie À VENIR ; a = invitation jamais partie → envoyée ; b = confirmé sans RDV complet → créé / réécrit (jamais un
  second) ; c = créateur participant non confirmé → confirmé d'office + RDV ; d = retiré encore affiché ou encore dans un agenda → nettoyé. Jamais :
  réinviter qui a répondu, écrire aux locataires / propriétaires, toucher un RDV passé. Simulation par défaut (session PostgreSQL en LECTURE SEULE, vérifiée
  par le script) ; `--appliquer` refusé si l'envoi des invitations ou l'envoi vers l'agenda est coupé. Rapport : `.captures/rattraper-rdv-preavis/`.
- **SÉQUENCE PRÉVUE EN PRODUCTION (Arno décide du moment ; l'agent ne lance rien)** :
  1. déploiement habituel (`deploy/maj/`), AUCUNE migration dans ces deux lots ;
  2. SIMULATION : `cd /home/ubuntu/sansvisavis/current && npm run location:rdv:rattraper` ;
  3. Arno LIT le rapport (`.captures/rattraper-rdv-preavis/simulation-<date>.txt`) : RDV par RDV, dossier, date, collègue, action (a/b/c/d), cause,
     et l'état lu de chaque RDV (attendu pour SIDERIS : d pour Alexandra, a pour Jean-Baptiste sur ses deux pré-visites) ;
  4. sur sa décision : `npm run location:rdv:rattraper -- --appliquer` (rapport `application-<date>.txt`), puis une nouvelle simulation de contrôle.
  ⚠️ Dès le déploiement, la minuterie réécrit une fois au nouveau format les événements des RDV à venir déjà posés dans les agendas (accord d'Arno, décision 3).
- Recette (préavis de test, aucun effet réel) : `.captures/previsite-agenda/lot2-*.txt` — simulation 8 actions (a ×5, b, c, d) ; application : b, c, d
  résolus ; restent les « a » des collègues autres que le créateur du test, bloqués EXPRÈS par le verrou des préavis de test.

### 🟠 MISE EN PRODUCTION PRÉPARÉE (04/12/2026, NON LANCÉE) — `70a89876` + `7c76a320` (RDV de préavis + rattrapage) — À FAIRE AVANT LE 11/12/2026, 15h00
**Arno lance tout ; l'agent ne pousse pas, ne déploie pas et ne lance rien sur le serveur.** Pré-visite SIDERIS SAINTILAN le **11/12/2026 à 15h00** : la
séquence doit être terminée AVANT, et de préférence la veille au plus tard, pour que Jean-Baptiste PONS ait le temps d'accepter.

- **État du dépôt (vérifié le 04/12/2026)** : `git log origin/main..HEAD` = `70a89876`, `7c76a320`, puis le commit de cette passation (3 commits à pousser) ;
  aucun fichier suivi modifié ; non suivis, jamais committés : `RAPPORT_NUIT_GESTION.md`, `public/images/sceau-certifie copie.svg`,
  `rapatriement-gestion.log`, `scripts/diagTel.ts`, `test-results/`.
- ⚠️ **CE QUE LA MISE À JOUR EMPORTE AUSSI** : la dernière mise en production consignée ici est `bfd12083` (02/12/2026, 14h33, migrations jusqu'à 540).
  Si la production y est toujours, la mise à jour emporte AUSSI les 46 commits poussés depuis (Paramètres › Suivis, relances, modèles…) et les
  **migrations 541 à 551** (toutes « enveloppées », aucune irréversible, aucune refusée par le garde : vérifié en local avec le même module que le serveur).
  Leurs interrupteurs restent désactivés par défaut. L'étape 0 dit ce qui est en service ; l'essai (étape b) liste les migrations nouvelles.
- Aucune migration dans `70a89876` / `7c76a320`.

**Étape 0 — ce qui est en service (lecture seule). Où : Terminal de macOS** (Cmd+Espace → « Terminal », Cmd+N pour une fenêtre neuve, `whoami` doit
afficher `macbookprom4arnaud`).
```
cd /Users/macbookprom4arnaud/sansvisavis/app
ssh svav-prod "cat /home/ubuntu/sansvisavis/current/REVISION; column -t -s \$'\t' /home/ubuntu/sansvisavis/maj/historique.tsv | tail -3"
```
Attendu : un commit (40 caractères) — `bfd12083…` ou plus récent — et les trois dernières lignes d'historique. Si la REVISION est `0c50ecbd…`, seuls les
3 commits de ce lot partiront, sans migration.

**Étape a — push (le geste d'Arno). Où : VS Code, bouton « Sync Changes » / « Push » du panneau Source Control** (ou le Terminal ci-dessous).
```
cd /Users/macbookprom4arnaud/sansvisavis/app
git push
git log --oneline -1 origin/main
```
Attendu : `origin/main` = le commit de cette passation (le dernier des trois).

**Étape b — mise à jour de la production (procédure habituelle, `deploy/maj/README.md`). Où : Terminal de macOS.**
```
cd /Users/macbookprom4arnaud/sansvisavis/app
mkdir -p .captures/maj
npm run prod:mettre-a-jour -- --essai 2>&1 | tee .captures/maj/essai-$(date +%Y-%m-%d-%H%M).txt
```
Attendu : la dernière ligne `═══ ESSAI RÉUSSI — rien n'a changé en service ═══`, et à l'étape 4 la liste des migrations nouvelles (aucune si la production
était déjà à `0c50ecbd`, sinon `541_…` à `551_…`). Puis, seulement si l'essai est réussi :
```
cd /Users/macbookprom4arnaud/sansvisavis/app
npm run prod:mettre-a-jour -- --appliquer 2>&1 | tee .captures/maj/appliquer-$(date +%Y-%m-%d-%H%M).txt
```
Attendu : `═══ MISE À JOUR RÉUSSIE — <commit de la passation> en service ═══`. Tout autre fin : ne rien lancer d'autre, envoyer le fichier à Claude
(le tableau « Si un ⛔ apparaît » de `deploy/maj/README.md` dit dans quel cas on est). ⚠️ Dès la bascule, la minuterie du serveur web (toutes les 5 min)
réécrit au nouveau format les rendez-vous à venir DÉJÀ posés dans les agendas (accord d'Arno, décision 3) : c'est attendu.

**Étape c — contrôles AVANT le rattrapage, en production, en LECTURE SEULE. Où : Terminal de macOS.** Aucune écriture : la base est ouverte en lecture
seule ; vers Google, seulement l'obtention des autorisations et la lecture des SEULS événements de l'application (filtre imposé par le verrou de l'agenda).
```
cd /Users/macbookprom4arnaud/sansvisavis/app
mkdir -p .captures/maj
ssh svav-prod 'bash -s' <<'DISTANT' 2>&1 | grep -v 'injected env' | tee .captures/maj/rdv-preavis-c-controles-$(date +%Y-%m-%d-%H%M).txt
cd /home/ubuntu/sansvisavis/current || { echo "KO   dossier de production introuvable"; exit 1; }
echo "== 0. Version en service : $(cat REVISION)"
export $(grep -E '^DATABASE_URL=' .env | xargs)
PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=60000" psql "$DATABASE_URL" -X -P pager=off <<'SQL'
\pset footer off
\echo '== 1. Lecture seule ? (attendu : on)'
SELECT current_setting('default_transaction_read_only') AS lecture_seule;
\echo '== 2. Réglages des tâches (attendu : t et t)'
SELECT envoi_mail_acceptation AS envoi_invitations_par_mail, envoi_agenda AS envoi_vers_agenda FROM gestion_tache_reglage WHERE id = 1;
\echo '== 3. Comptes de Jean-Baptiste PONS et Alexandra DA SILVA (attendu : actifs ; identifiants jb.pons@ et a.dasilva@)'
SELECT id, prenom, nom, identifiant, actif FROM admin_utilisateur WHERE nom ILIKE '%pons%' OR nom ILIKE '%da silva%' ORDER BY id;
\echo '== 4. Envois de gestion@ sur 7 jours (attendu : des « envoye »)'
SELECT 'invitations de tâches' AS quoi, mail_etat AS etat, count(*) FROM gestion_tache_demande WHERE mail_le > now() - interval '7 days' GROUP BY 2
UNION ALL SELECT 'mails Location', statut, count(*) FROM gestion_location_mail_avis WHERE envoye_le > now() - interval '7 days' GROUP BY 2 ORDER BY 1, 2;
\echo '== 7. Pré-visites SIDERIS SAINTILAN : date, mail de l heure de début (cr_invitation_le vide = pas encore parti), qui le recevra'
SELECT p.id AS previsite, p.tache_id, to_char(t.jour, 'DD/MM/YYYY') AS jour, to_char(t.heure, 'HH24:MI') AS heure, t.etat, p.cr_invitation_le, p.effectuee_le, p.refus_le,
       (SELECT string_agg(d.destinataire_libelle || ' <' || coalesce(d.destinataire_email, '?') || '> ' || d.statut, ' ; ' ORDER BY d.id)
          FROM gestion_tache_demande d LEFT JOIN gestion_tache_invite i ON i.id = d.invite_id
         WHERE d.tache_id = p.tache_id AND d.statut NOT IN ('remplacee', 'refusee') AND (i.id IS NULL OR i.retire_le IS NULL)) AS mail_heure_de_debut_a
  FROM gestion_location_previsite p JOIN gestion_tache t ON t.id = p.tache_id JOIN gestion_annuaire_lot l ON l.id = p.lot_id
 WHERE l.adresse ILIKE '%anatole france%' AND l.commune ILIKE '%courbevoie%' AND p.clos_le IS NULL ORDER BY p.id;
\echo '== 8. Toutes les pré-visites à venir de Jean-Baptiste PONS'
SELECT t.id AS tache, to_char(t.jour, 'DD/MM/YYYY') AS jour, to_char(t.heure, 'HH24:MI') AS heure, l.adresse, d.statut, d.mail_etat
  FROM gestion_tache_invite i JOIN gestion_tache t ON t.id = i.tache_id JOIN gestion_location_previsite p ON p.tache_id = t.id
  JOIN gestion_annuaire_lot l ON l.id = p.lot_id
  LEFT JOIN gestion_tache_demande d ON d.invite_id = i.id AND d.statut <> 'remplacee'
 WHERE i.retire_le IS NULL AND i.libelle ILIKE '%pons%' AND t.etat = 'a_faire' AND t.jour >= (now() AT TIME ZONE 'Europe/Paris')::date ORDER BY t.jour;
SQL
node --env-file=.env --import tsx --input-type=module -e '
const { jetonAgendaPour } = await import("./app/lib/gestion/agendaDelegue.ts");
const { creerPorteAgenda } = await import("./app/lib/gestion/agendaGoogle.ts");
const { lireIdentifiants, rafraichirJeton } = await import("./app/lib/gestion/google.ts");
const { lireJeton } = await import("./app/lib/gestion/googleJeton.ts");
const porte = creerPorteAgenda({ jeton: (a) => jetonAgendaPour(a, { fetch }), fetch });
console.log("== 5. Accès aux agendas des collègues (attendu : OK pour les deux ; seuls les événements de l’application sont lus)");
for (const a of ["jb.pons@sansvisavis.com", "a.dasilva@sansvisavis.com"]) {
  const j = await jetonAgendaPour(a, { fetch });
  if (!j.ok) { console.log(`KO   ${a} : ${j.motif}`); continue; }
  const l = await porte.listerNotres(a);
  console.log(l.ok ? `OK   ${a} : délégation agenda valide (${l.evenements.length} événement(s) de l’application dans son agenda)` : `KO   ${a} : ${l.motif ?? l.sorte}`);
}
console.log("== 6. Expéditeur système gestion@ (attendu : OK, droit d’envoi Gmail présent)");
const id = lireIdentifiants(); const jt = lireJeton();
if (id === null || jt === null) console.log("KO   gestion@ : connexion Google non configurée");
else {
  const r = await rafraichirJeton({ identifiants: id, refreshToken: jt.refreshToken }, { fetch });
  if (!r.ok) console.log(`KO   gestion@ : jeton refusé par Google (${r.motif})`);
  else {
    const t = await (await fetch("https://oauth2.googleapis.com/tokeninfo", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ access_token: r.valeur }) })).json();
    const s = String(t.scope ?? "");
    console.log(/gmail\.send|gmail\.modify|mail\.google\.com/.test(s) ? "OK   gestion@ : jeton valide, droit d’envoi Gmail présent" : `KO   gestion@ : jeton valide mais sans droit d’envoi (portées : ${s})`);
  }
}
'
DISTANT
```
Attendu :
- `== 0` : le commit de la passation (la mise à jour est en service) ;
- `== 1` : `on` ;
- `== 2` : `t` et `t` (envoi des invitations par mail ALLUMÉ, envoi vers l'agenda ALLUMÉ) — sinon le rattrapage `--appliquer` refusera, et rien ne
  partirait : NE PAS allumer sans décision d'Arno, envoyer le fichier à Claude ;
- `== 3` : deux comptes actifs, identifiants `jb.pons@sansvisavis.com` et `a.dasilva@sansvisavis.com` ;
- `== 4` : des lignes `envoye` (gestion@ envoie bien en ce moment) ;
- `== 5` : `OK` pour les deux adresses (délégation de l'agenda valide en production) ;
- `== 6` : `OK   gestion@ : jeton valide, droit d'envoi Gmail présent` ;
- `== 7` : la pré-visite SIDERIS du 11/12/2026 à 15:00, `etat` = `a_faire`, `cr_invitation_le` vide (le mail de l'heure de début n'est pas encore
  parti), et dans `mail_heure_de_debut_a` : Jean-Baptiste PONS (`en_attente` ou `acceptee`) ; Alexandra DA SILVA ne doit pas y figurer après le
  rattrapage (si elle y figure ici, c'est l'anomalie que l'action « d » nettoie) ;
- `== 8` : les pré-visites à venir de Jean-Baptiste PONS (Arno en attend deux).
Un `KO` ou un résultat différent : NE PAS lancer le rattrapage, envoyer le fichier à Claude.

**Étape d — rattrapage en SIMULATION (lecture seule stricte, rien n'est écrit, rien ne part). Où : Terminal de macOS.**
```
cd /Users/macbookprom4arnaud/sansvisavis/app
ssh svav-prod 'cd /home/ubuntu/sansvisavis/current && npm run --silent location:rdv:rattraper' 2>&1 | grep -v 'injected env' | tee .captures/maj/rdv-preavis-d-simulation-$(date +%Y-%m-%d-%H%M).txt
grep -E 'SIDERIS|PONS|DA SILVA' .captures/maj/rdv-preavis-d-simulation-*.txt | tail -40
```
À lire : l'en-tête `SIMULATION (rien n'est écrit, rien ne part)`, `Réglages : … ALLUMÉ ; … ALLUMÉ`, puis dans `ACTIONS` :
- sur la ligne SIDERIS SAINTILAN : `Alexandra DA SILVA | d — nettoyer son statut et retirer son rendez-vous` ;
- `Jean-Baptiste PONS | a — envoyer son invitation`, **une fois sur CHACUNE de ses deux pré-visites** (cause : `invitation jamais partie (mail : aucun)`
  ou `echec`/`desactive`) ;
- d'autres lignes peuvent apparaître (autres dossiers) : chacune dit son action et sa cause ; aucune ne doit viser un RDV passé ni un collègue qui a
  déjà répondu (le script ne le fait jamais).
**Si ce n'est pas ce qui est attendu (pas de « d » pour Alexandra, pas deux « a » pour Jean-Baptiste, une action inattendue, un message ⛔, une
erreur) : NE PAS appliquer, envoyer le fichier `.captures/maj/rdv-preavis-d-simulation-….txt` à Claude.**

**Étape e — rattrapage `--appliquer`, SEULEMENT après la lecture de l'étape d par Arno. Où : Terminal de macOS.**
```
cd /Users/macbookprom4arnaud/sansvisavis/app
ssh svav-prod 'cd /home/ubuntu/sansvisavis/current && npm run --silent location:rdv:rattraper -- --appliquer' 2>&1 | grep -v 'injected env' | tee .captures/maj/rdv-preavis-e-application-$(date +%Y-%m-%d-%H%M).txt
```
Attendu : l'en-tête `APPLICATION`, les MÊMES actions qu'en simulation, chacune avec son résultat : `invitation envoyée — agenda à jour` (a),
`statut nettoyé — agenda à jour` (d), `rendez-vous à (ré)écrire — agenda à jour` (b), `confirmé d'office — agenda à jour` (c). Un `échec`, `agenda à
resynchroniser` ou `⛔ Application refusée` : ne rien relancer, envoyer le fichier à Claude. Aucun mail ne part aux locataires ni aux propriétaires.

**Étape f — simulation de CONTRÔLE. Où : Terminal de macOS.**
```
cd /Users/macbookprom4arnaud/sansvisavis/app
ssh svav-prod 'cd /home/ubuntu/sansvisavis/current && npm run --silent location:rdv:rattraper' 2>&1 | grep -v 'injected env' | tee .captures/maj/rdv-preavis-f-controle-$(date +%Y-%m-%d-%H%M).txt
grep -E 'action\(s\) prévue|SIDERIS|PONS|DA SILVA' .captures/maj/rdv-preavis-f-controle-*.txt | tail -30
```
Attendu : `0 action(s) prévue(s)`. Dans « ÉTAT LU », Jean-Baptiste PONS `en_attente, mail envoye` (il a reçu son invitation, on attend sa réponse) ;
Alexandra DA SILVA n'apparaît plus qu'en `(retiré) — aucune demande`. Il ne doit rester que des collègues « en attente » de réponse, mail `envoye`.
Une action restante : envoyer le fichier à Claude (ne pas relancer `--appliquer` sans lecture).

**Étape g — vérification à l'écran (Arno, navigateur, connecté à la production) :**
- `/admin/location` → Préavis → la ligne **SIDERIS SAINTILAN Maria et Enzo** (2 rue Anatole France, Courbevoie), dépliée : sous la pré-visite du
  11/12/2026 15h00-15h30, **« Jean-Baptiste PONS : en attente »** seul ; **Alexandra DA SILVA a disparu**.
- Boîte de Jean-Baptiste (`jb.pons@sansvisavis.com`) : un mail de **gestion@**, objet `Pré-visite EDL de sortie — <adresse> — <date et créneau>`
  (un par pré-visite rattrapée), nominatif, avec les boutons **Accepter / Refuser** et l'invitation d'agenda `.ics` jointe.
- À son **« Accepter »** : la ligne passe **« Confirmé »** (vert) ; dans SON agenda Google, le RDV **« Pré-visite — <noms des locataires> — 2 rue Anatole
  France, 92400 Courbevoie »**, avec en tête de la description **« ▶ OUVRIR LE COMPTE RENDU DE PRÉ-VISITE »**, puis bien, accès, locataires,
  propriétaires, collaborateurs. À un « Refuser » : rien dans son agenda, la ligne passe « Refusé » (rouge).
- **Le 11/12/2026 à 15h00** : le mail « Compte rendu de pré-visite à faire — <adresse> — 11/12/2026 à 15h00 » part à tous les collaborateurs du
  rendez-vous qui n'ont pas refusé — donc à Jean-Baptiste PONS, qu'il ait déjà accepté ou qu'il soit encore en attente (règle inchangée, décision 2
  d'Arno) — avec le lien de la page du compte rendu. Conditions, vérifiées à l'étape c (`== 7`) : pré-visite `a_faire`, `cr_invitation_le` vide,
  Jean-Baptiste non « refusé » ; le serveur web (`svav-next`) en service porte la minuterie qui l'envoie.

### ✅ MISE EN PRODUCTION DU 28/11/2026 (15h22-17h02) — TERMINÉE, `5fd602ee` en service, 524 appliquée (compte rendu d'Arno)
- Copie de la production + épreuve de la 524 : OK (0 erreur, 8/8 recopiées) ; copie effacée (journaux gardés).
- Sauvegarde : `/home/ubuntu/sauvegardes/2026-11-28_1535`.
- `3-essai.sh` : ESSAI RÉUSSI. `4-appliquer.sh` : « 5fd602ee en service », migration 524 appliquée 1/1.
- `5-verifier.sh` : « ÉTAPE E RÉUSSIE » — recopiees=8, syndics_sans_liste=0, valeurs absentes de la liste=0, anciennes colonnes identiques au relevé
  d'avant, 522 et 520 OK, libellés « Coordonnées du syndic » / « Téléphone standard » servis.
- Version précédente pour un retour arrière : `a69fb55b` (`6-retour-arriere.sh`) — ne pas modifier de coordonnées de syndic sur l'ancienne version.

### 26/11/2026, 15h50 — `.captures/maj/0-controles-lecture-seule.sh` (préparé, NON lancé sur la production ; hors git)
- Sur le modèle de 1-sauvegarde.sh / 5-verifier.sh : `ssh svav-prod`, `.env` chargé SUR le serveur (aucun secret affiché), envoi des deux fichiers
  sur l'entrée de psql. Trois verrous : `PGOPTIONS default_transaction_read_only=on`, chaque fichier en `BEGIN READ ONLY … ROLLBACK`, garde local qui
  refuse tout fichier contenant un mot d'écriture. Digicodes MASQUÉS (« ••• », longueur et adresse seulement). Journal `.captures/maj/controles-AAAA-MM-JJ.txt`.
- Essai sans production : `CONTROLES_BASE_LOCALE=svav_recette bash …` (refusé sur toute base qui n'est pas svav_recette… / svav_test…) — 0 / 0 / 0 ligne,
  « CONTRÔLES TERMINÉS — rien n'a été modifié » ; compteurs d'écriture (pg_stat_user_tables) et empreinte md5 des 6 tables lues IDENTIQUES avant / après ;
  un UPDATE envoyé sous le même réglage est refusé par la base (« cannot execute UPDATE in a read-only transaction »). Arno : lancer la requête des doublons en production, puis décider de la migration 520. Arno : surveiller le premier mail d'alerte des 20 % (gestion@criterimmo.fr) et, en
production, la page « 20 % à restituer » (montants « à saisir »). Puis retour en recette sur 22h51 (« Restitutions faites » en blocs de trois lignes,
bandeaux des mails de restitution, champ du montant pleine largeur) et sur 23h12-23h15 (montant des 20 % transmis, arrêté « 1er MARS », date de
sortie à valider) ; décision sur les points ouverts ci-dessus ; retour sur le préavis (`b3819054`, `ec3aff05`, `72af1d4b`) et la question du
colocataire d'un autre bail. 🔴 **Prochaine mise en production UNIQUEMENT quand Arno dit « on met en production »** (scripts à remettre à jour,
HEAD poussé). Les reprises de données (bâtiments par adresse, mandats par bien) restent soumises à leurs rapports d'essai sur une copie de la
production. Rien à pousser ni à appliquer côté agent.

---

## 7. Format des livrables (à respecter systématiquement)

Pour **chaque** instruction technique, un **bloc copiable** précédé d'un titre sans équivoque, avec sa pastille :

- 🔵 **PROMPT** — prompt de travail en relais manuel pour l'agent Claude Code dans VS Code (« vibe coding ») : l'agent
  produit le lot, vérifie, puis — **pratique actuelle** — committe lui-même les seuls fichiers du lot, SANS
  `Co-Authored-By`, SANS push ; Arno relit et **pousse à la main**. **TOUJOURS préciser DANS QUEL TERMINAL** l'envoyer.
- 🔴 **PROMPT AUTO** — prompt qui **déclenche l'automatisation** (`/svav-build` ou tout run autonome multi-subagents).
  Vigilance accrue, contrôle a posteriori via le rapport final (Phase 7) ; commit toujours manuel / jamais poussé par
  l'agent.
- 🟢 **COMMIT** — message de commit à coller dans la boîte de commit de VS Code (Source Control), **seulement** quand
  Arno committe lui-même (si un prompt dit à l'agent de ne pas committer).
- ⚪ Les **commandes Terminal pour Arno** (preuve curl, migration à appliquer, mise à jour de la prod) vont dans leur
  propre bloc titré.

Règles : tout prompt lançant un run autonome porte 🔴 PROMPT AUTO, jamais 🔵. **Ne JAMAIS mélanger un prompt et un
commit dans le même bloc.** Un prompt par bloc. Dans chaque prompt, reprendre les **règles permanentes** d'Arno (git
interdit, aucune action sur la production, envois réels vers a.jorel@ seulement, aucun brouillon réel, « Documents
clients scannés » jamais touché, aucun secret affiché, captures dans le seul dossier nommé, un commit par lot / point).

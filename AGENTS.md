<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Documents de référence à lire AVANT certains chantiers

- **Avant tout chantier touchant aux données, au verdict, au certificat ou aux permis** : lire
  `docs/FRAICHEUR_CONTROLE_MIXTE_ET_PERMIS.md` (fraîcheur LiDAR/BD TOPO, règle de contrôle mixte et
  ses deux régimes, sources externes de hauteur, cadre juridique des permis, chiffrage Sitadel,
  conformité/licences, prochain gros chantier). Corpus figé lors de la session des 25-26/07/2026 —
  ne pas redécouvrir ce qui y est déjà établi.

# Contrôle de fin de chantier (OBLIGATOIRE)

- **Le contrôle FINAL de tout chantier est la suite ENTIÈRE : `npm test` (= `vitest run`, 173 fichiers)
  doit être VERT.** Les suites filtrées par chemin (`vitest run app/lib/internaute`, `…/sitadel`,
  `…/permis`) sont des contrôles RAPIDES en cours de travail — **jamais** le contrôle de fin.
- **Pourquoi la règle** : **114 des 173 fichiers de test** vivent HORS de ces 3 sous-ensembles (curation,
  certificat, analytics, auth, comptes, email, pdf…). Précédent qui la justifie : `curation.test.ts` est
  resté **ROUGE du 14/07 au 03/08/2026** — invisible aux contrôles filtrés, chaque chantier le classant
  « pré-existant » sans jamais le voir dans un jeu de contrôle.
- Ne PAS créer d'alias `test:tout` : `npm test` fait déjà exactement ça ; un alias serait une 2e vérité à
  maintenir.
- 🔴 **`npm test` NE PROUVE PAS QUE LES PAGES SE CONSTRUISENT.** Tout lot qui touche un composant client
  (`'use client'`) se termine par la preuve curl : `curl -s http://localhost:3000/admin/login` ne doit contenir
  **ni « Module not found » ni « Build Error »**. Précédent qui la justifie : le 24/09/2026, un composant client
  importait un module qui tire `pg` → `dns` ; webpack a refusé de construire, **toute** l'application est tombée
  (page de connexion comprise) — avec 8 800 tests au vert. Le garde de graphe
  `app/lib/garde/clientBoundary.guard.test.ts` attrape désormais ce cas dans la suite ; la preuve curl reste le
  contrôle de dernier recours, parce qu'elle seule exerce le vrai bundler.

- 🔴 **`npm run verif:build` À LA FIN DE CHAQUE LOT** (Arno, 05/12/2026) : `next build` (Turbopack, la construction de la production) puis
  `next build --webpack` (qui contrôle les exports de chaque page et route), à part dans `.captures/verif-build/`, `tsconfig.json` remis à
  l'identique. Précédent : 19 pages/routes exportaient des aides refusées par Next depuis le 11/07/2026 — invisible à `npm test`. Une page ou
  une route n'exporte que ses points d'entrée et sa configuration : la logique et ses aides vont dans `route-logique.ts` / `page-contenu.tsx`.

- 🔴 **LE REJEU DES MIGRATIONS SUR UNE BASE VIDE JETABLE** (Arno, 06/12/2026) : `npm run verif:migrations` — lancé aussi par `npm run verif:build`
  (étape ③). Il crée `svav_test_migrations_<horodatage>`, y pose le socle des imports (`db/socle-imports/` : structure des tables d'import, référentiel
  public des communes), applique TOUTES les migrations dans le mode de la production, rejoue les 3 dernières (idempotence), puis efface la base.
  Précédent : le 06/12/2026, la migration 553 a ÉCHOUÉ EN PRODUCTION (un UPDATE lisait une table créée plus loin dans la même migration) — invisible
  en recette (table déjà là) et à l'essai à blanc (aucune migration appliquée). Les 5 migrations non rejouables sur une base vide (garde explicite)
  sont listées avec leur raison dans `db/socle-imports/ecartees.txt` : n'y ajouter JAMAIS une migration qui échoue pour une autre raison.
  Cas d'une production en retard : `npm run verif:migrations -- --ecarter=212,262 --jusqua=<dernière en prod> --rejouer=1`.

- **Suite rouge par intermittence ?** Consulter `docs/FLAKES_CONNUS.md` (registre des flakes connus avec
  leur niveau de preuve) AVANT de diagnostiquer : un échec déjà instruit — et ses pistes déjà réfutées — y
  figure, avec la conduite à tenir (p. ex. le flake `certificatPdf.test.ts` dumpe ses buffers dans tmpdir).

# Écriture des tests — ne jamais figer la FORME d'un SQL émis au runtime

- Un test de route/repo ne doit PAS asserter la forme EXACTE d'une requête SQL émise (regex sur le WHERE
  complet, etc.) : une assertion regex sur du SQL casse au premier reformatage ou ajout de branche.
- Asserter plutôt : **(1) le COMPORTEMENT** (réponse produite, paramètres LIÉS passés à la requête) ; **(2)
  au besoin, le SQL par FRAGMENTS sémantiques** sur une chaîne whitespace-normalisée
  (`sql.replace(/\s+/g, ' ')` puis `toContain(...)`).
- Exemple de la bonne forme : `app/(admin)/api/admin/curation/curation.test.ts` (cas « entité supprimée »).
- Règle pour les **NOUVEAUX** tests. Les ~24 tests existants qui figent encore la forme d'un SQL émis seront
  migrés au fil de l'eau, quand un chantier les touche (pas de chantier de masse).

# Écriture des requêtes spatiales — un KNN ne lit JAMAIS son point d'un CTE multi-référencé

- **Le piège** : un CTE (`WITH …`) produisant un point/une géométrie ET **référencé plusieurs fois** est
  MATÉRIALISÉ par PostgreSQL. Tout opérateur exigeant un opérande scalaire — au premier rang le **KNN `<->`**
  — perd alors son index **EN SILENCE** : ni erreur, ni warning, juste un seq scan de toute la table.
- **La règle** : pour un `<->`, **INLINER** l'expression du point dans le `ORDER BY`
  (`ORDER BY b.geom <-> ST_Transform(ST_SetSRID(ST_MakePoint($1,$2),4326),2154)`), jamais la lire d'un CTE
  multi-référencé (`pt.g`).
- **Nuance (évite le faux positif)** : les JOIN `ST_Intersects` / `ST_DWithin` ne sont **PAS** concernés — la
  géométrie du CTE pilote une nested loop paramétrée et l'index tient (cas `calageFacade`). N'inline pas par réflexe.
- **Vérification** : tout nouveau `<->` se contrôle par un `EXPLAIN (ANALYZE, BUFFERS)` sur la requête **RÉELLE
  telle qu'émise**, jamais une version simplifiée — une mesure sur un `SELECT id` réduit a fait conclure à tort.
- **Précédents** : `validerOrigine` 1919 ms → 310 ms ; `adressesProches` 629 ms → 125 ms.
- **Un index n'aide que si le planificateur le PREND.** PostGIS estime très mal la sélectivité des jointures
  `ST_DWithin` à petit rayon (0,1–1 m) sur données urbaines denses, et `ANALYZE` ne corrige PAS ce type d'erreur
  → sur une cardinalité surestimée, le planificateur peut écarter un index parfaitement utilisable au profit d'un
  hash sur TOUTE la table. Précédent : un btree sur `adresse_ban.cle_d_interoperabilite` (créé puis retiré le
  18/08/2026) était bon (2,4 ms avec `enable_hashjoin=off` contre 183 ms) mais systématiquement évité en pratique.
  **Règle** : avant d'ajouter un index pour tuer un seq scan, vérifier par `EXPLAIN` que le plan le PREND
  réellement — pas seulement qu'il existe. (Et `enable_hashjoin=off` est un outil de DIAGNOSTIC, jamais un correctif de prod.)

# Lister les processus — JAMAIS `pgrep -fl`, `ps aux` ni `ps -ef` sans masquage (Arno, 17/12/2026)

- **Le piège, prouvé le 17/12/2026 avec un environnement vidé** : sur macOS, `pgrep -f` combiné à `-l` affiche, après le titre d'un processus
  Node qui a changé son `process.title` (`next-server (v16.4.6)` — `node_modules/next/dist/server/lib/start-server.js` —, `npm run …`), les
  PREMIÈRES variables de son ENVIRONNEMENT comme si c'étaient des arguments (autant que d'arguments d'origine moins un). Pour `next-server`,
  c'est `GOOGLE_DRIVE_REFRESH_TOKEN`. Le 17/12/2026 à 5 h 34, un `pgrep -fl` lancé pour retrouver le serveur de recette en a affiché la valeur
  (déjà le 13/11/2026, passé inaperçu). `ps aux`, `ps -ef`, `ps -o command` n'affichent pas l'environnement, mais la ligne de commande de TOUS
  les processus — où un secret passé en argument (URL de base avec mot de passe, `--token …`) se lit.
- **La règle** : `scripts/processus-sans-secrets.sh [--args] [--port N] [motif]` pour toute recherche de processus (nom, port, ligne de
  commande MASQUÉE). Restent permis `pgrep -f <motif>` (pids seuls), `pgrep -l <motif>` (nom seul), et `ps -o` avec des colonnes sûres (`pid`,
  `ppid`, `etime`, `comm`…) ou `ps -c`. Tout le reste — `pgrep -fl`/`-lf`, `ps aux`, `ps -ef`, `ps -E`, `ps -O`, `ps -o command`, `ps` nu — est
  refusé à l'agent par le garde `scripts/garde-processus.mts` (hook `PreToolUse` de `.claude/settings.local.json`, plus les règles `deny`
  nommées par Arno). Épreuves : `app/lib/ops/processusSansSecrets.test.ts`.
- **Aucun secret en argument de ligne de commande, nulle part** (scripts, `package.json`, services) : un secret se lit dans l'environnement ou
  un fichier `.env`. Pour `psql`, `. scripts/psql-sans-secret.sh` puis `psql_sans_secret "$DATABASE_URL" …` (le mot de passe passe par
  `PGPASSWORD`). Garde : `app/lib/garde/secretsEnArgument.guard.test.ts`.
- **Un secret vu à l'écran est un secret à changer**, même « rien n'a été copié » : la sortie d'un outil de l'agent est conservée dans les
  journaux de session. Le dire tout de suite à Arno, lui qui décide de la rotation.

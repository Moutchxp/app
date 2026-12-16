# Relève Gestion par l'API Gmail (au lieu d'IMAP) — étude, sans installation

> Demandé par Arno le 16/12/2026 (21h32 : « étude seule, aucune installation ») et le 16/12 à 23h20 (« plan API Gmail pour la relève (étude seule,
> aucune connexion à Google Cloud) »). **Rien n'est fait ici : aucune API activée, aucune autorisation donnée, aucun fichier de réglages touché.**
> Ce document dit ce que ça apporterait, ce qu'Arno aurait à faire dans la console Google (en mots simples), ce que l'agent ferait dans le code, les
> risques, et la durée.

## 1. Le problème que ça règle

- Aujourd'hui la relève lit la boîte **en IMAP** (connexion gardée depuis le 07/12 ; une passe par minute le jour, une par 30 min la nuit). Les trous de
  relève mesurés (07/12 : 204 refus sur 205) venaient d'un refus de Gmail à l'ouverture de session : « **Account exceeded command or bandwidth
  limits** ». Cette limite IMAP est **commune à tout ce qui lit la boîte** — la relève, la veille des permis, et Mail sur le Mac d'Arno (mesuré :
  jusqu'à 2 453 commandes STATUS par minute).
- **L'API Gmail a d'autres limites, bien plus larges, et par appel plutôt que par connexion** : un quota par projet et par utilisateur
  (de l'ordre de 250 unités de quota par seconde et par utilisateur ; `history.list` coûte 2 unités, `messages.get` 5, `messages.send` 100).
  Une relève incrémentale fait **un seul appel** quand rien n'a changé. Les envois passent **déjà** par cette API (gestion@) : c'est la voie qui n'a
  jamais fait de trou.

## 2. Ce que ça donnerait

| | IMAP (aujourd'hui) | API Gmail |
|---|---|---|
| « Y a-t-il du nouveau ? » | EXAMINE + UID SEARCH + FETCH des enveloppes, sur une connexion qu'il faut garder vivante | `users.history.list(startHistoryId)` : **1 appel**, rend seulement ce qui a changé depuis la dernière fois (messages ajoutés, libellés, suppressions) |
| Lire un message | UID FETCH (source brute) | `messages.get(format=raw)` : la même source brute (le code de capture, qui lit un `.eml`, ne change pas) |
| Spam / corbeille | deux dossiers à relire (une passe sur dix) | des **libellés** (`SPAM`, `TRASH`) dans la même liste : plus de passes à part |
| Limites | par connexion et par boîte, partagées avec Mail du Mac | par appel, propres à l'application |
| Temps réel | IDLE (non exploité) | `users.watch` + Pub/Sub : Gmail **prévient** l'application quand un message arrive (facultatif ; sans lui, une passe par minute suffit) |
| Identité d'un message | UID + UIDVALIDITY (change si le dossier est recréé) | `id` Gmail, stable pour toujours, + le Message-ID RFC déjà utilisé |

Gain attendu : **plus de refus d'ouverture de session** (il n'y a plus de session), **dix fois moins d'appels** quand rien ne bouge, et la fin du partage
de quota avec le Mac d'Arno.

## 3. Ce qu'Arno aurait à faire dans la console Google (en mots simples)

La boîte relevée est **a.jorel@sansvisavis.com** (Google Workspace, domaine `sansvisavis.com`) ; la boîte d'envoi est `gestion@criterimmo.fr` (domaine
`criterimmo.fr`, déjà autorisée par `docs/GUIDE_CONNEXION_GOOGLE_GESTION.md`). Deux chemins possibles ; **le premier est le plus simple**.

### Chemin A — la même autorisation que pour gestion@ (recommandé)

C'est exactement la procédure déjà faite pour gestion@, refaite une fois pour a.jorel@ :

1. **console.cloud.google.com** → le projet déjà utilisé (celui du Drive et de gestion@) → **API et services → Bibliothèque** → « Gmail API » :
   vérifier qu'elle est **activée** (elle l'est, puisque les envois marchent).
2. **Écran de consentement OAuth** : si le type est « Externe », vérifier que le statut est **« En production »** (jamais « Test » : l'autorisation
   expirerait au bout de 7 jours). Comme a.jorel@ n'est pas du domaine `criterimmo.fr`, « Interne » ne suffit pas : il faut **« Externe » + « En
   production »**, ou bien ajouter a.jorel@ comme **utilisateur de test** (déconseillé : 7 jours).
3. **Champs d'application** : ajouter **`https://www.googleapis.com/auth/gmail.readonly`** (lecture seule : la relève ne modifie jamais la boîte —
   c'est la règle d'aujourd'hui, « lecture stricte »).
4. Sur le Mac, **une commande** (l'agent la prépare, sur le modèle de l'étape 2.1 du guide) ouvre le navigateur : Arno se connecte avec
   **a.jorel@sansvisavis.com** et accepte. Le jeton est rangé par l'application, jamais affiché.

Durée pour Arno : **10 minutes**.

### Chemin B — un compte de service avec délégation (pour un jour où la relève ne dépendrait plus d'une autorisation donnée par une personne)

1. Console Google → **IAM et administration → Comptes de service** → créer un compte de service (nom libre), **créer une clé JSON** (fichier à
   ranger dans la configuration du serveur, jamais dans le dépôt).
2. **admin.google.com** (administration Workspace de `sansvisavis.com`) → **Sécurité → Contrôle des accès aux API → Délégation au niveau du
   domaine** → ajouter l'identifiant client du compte de service avec le champ `https://www.googleapis.com/auth/gmail.readonly`.
3. L'application se présente alors « au nom de a.jorel@ » sans qu'Arno ait à cliquer.

Plus robuste à long terme (aucune autorisation personnelle à renouveler), mais plus de pièces à manipuler (une clé privée) : **à faire plus tard**,
si le chemin A montre ses limites.

## 4. Ce que l'agent ferait dans le code (en lots, chacun testé)

1. **Lot 1 — lire** : `app/lib/gestion/google.ts` sait déjà parler à l'API (recherche par Message-ID, envoi) ; ajouter `history.list`,
   `messages.list` (première synchronisation) et `messages.get(raw)`. Module pur pour la décision (quoi lire, à partir de quel `historyId`), transport
   injecté (tests sans réseau, comme `envoiGmail.ts`).
2. **Lot 2 — une source de relève de plus** : la capture (`capture.ts`, `captureRepo.ts`) lit aujourd'hui « un dossier, des UID » ; lui donner une
   seconde source « des identifiants Gmail », avec la **même idempotence** (Message-ID RFC + l'identifiant Gmail mémorisé). La table `gestion_message`
   a déjà une colonne `gmail_id` par endroits (capture immédiate des envois) : à vérifier et à généraliser (migration additive).
3. **Lot 3 — le point de reprise** : mémoriser le dernier `historyId` (une colonne de `gestion_config` ou une table d'une ligne) ; si Gmail répond
   « historyId trop ancien » (l'historique n'est gardé qu'environ une semaine), refaire une synchronisation complète bornée par date — le cas d'un
   serveur arrêté longtemps.
4. **Lot 4 — spam et corbeille** par libellés, et retrait des passes IMAP annexes.
5. **Lot 5 — bascule** : un réglage (`gestion_config`) choisit IMAP ou API ; la relève continue (`relever-gestion-continu.ts`) ne change pas de
   rythme ni de journal ; la surveillance lit toujours `gestion_releve_run`. Retour arrière = remettre le réglage sur IMAP.
6. **Facultatif, plus tard — `users.watch`** (Pub/Sub) pour être prévenu à l'arrivée d'un message : un sujet Pub/Sub à créer dans la console, et un
   renouvellement tous les 7 jours à automatiser. Sans lui, une passe par minute le jour reste la règle.

Durée estimée : **3 à 4 jours de travail** (lots 1 à 5), tests compris ; une semaine en double (IMAP et API côte à côte, comparés chaque jour) avant
de couper l'IMAP.

## 5. Les risques, et ce qui les tient

| Risque | Ce qui le tient |
|---|---|
| Double capture pendant la période en double | l'idempotence par Message-ID RFC, déjà en place (la capture immédiate des envois s'en sert) |
| `historyId` périmé après un long arrêt | synchronisation complète bornée par date (`messages.list` + `after:`), journalisée |
| Autorisation qui expire (« Externe » + « Test ») | le point 2 du chemin A ; la surveillance alerte déjà sur une relève sans passe réussie |
| Un message dans Spam ou Corbeille raté | les libellés `SPAM` / `TRASH` sont dans `history.list` comme les autres ; test dédié |
| Quota de l'API dépassé | 250 unités/s/utilisateur : une passe par minute en consomme ~2 ; même 100 messages par passe restent sous 10 % |
| Perte de l'UIDVALIDITY (plus de dossiers) | les UID ne servent plus ; les messages déjà capturés gardent leurs colonnes, rien n'est réécrit |
| La veille des permis (IMAP, même boîte) | inchangée dans un premier temps ; elle profiterait du même chemin ensuite (lot séparé) |

## 6. Ce qui ne change pas

- La boîte relevée, ce qui est capturé, classé, rattaché ; l'écran ; les règles d'Arno (historique inaltérable, lecture stricte).
- Les envois : déjà par l'API Gmail de gestion@ (`users.messages.send`), désormais avec la file d'envoi derrière (lot du 16/12).

## 7. Décision attendue

Chemin A ou B, et le feu vert pour le lot 1. **Tant qu'Arno ne l'a pas donné, rien n'est touché.**

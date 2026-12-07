# Relève Gestion — alertes « aucune passe réussie depuis N min » : cause, correction, mise en production

Rédigé le 07/12/2026. **Rien de ce document n'a été fait sur le serveur** : la correction est dans le dépôt, la mise en production se fera
sur demande d'Arno, par la procédure habituelle (`deploy/maj/README.md`). Règle du 30/11/2026 : chaque commande du serveur est écrite par
Claude dans un fichier, montrée à Arno et lancée par Arno.

Relevés de production (lecture seule, lancés par Arno le 07/12/2026 à 10 h 34) : `.captures/diagnostic-releve-2026-12-07/`
(`1-passes-en-base`, `2-journal-releve`, `3-voisins-verrous-charge` — scripts et sorties).

---

## 1. Ce qui a été mesuré

| Mesure | Résultat |
|---|---|
| Passes en échec depuis que la raison est écrite au journal (04/12, 21 h 21) | 205, dont **204 : « NO Account exceeded command or bandwidth limits. (Failure) », code ALERT, commande AUTHENTICATE** ; 1 délai de socket |
| Avant le 04/12 | 232 « Command failed » en 1 s, même cycle (la raison n'était pas encore écrite) |
| Première fois | 30/11/2026 à 10 h 27 (aucun échec les 28 et 29/11) |
| Trous de plus de 10 min entre deux passes réussies, depuis le 02/12 | 52 : 7 de 17 min, 11 de 32 min, 27 de 47 min, 5 de 62 min, 2 autres (57 et 122 min) |
| Durée d'une passe réussie | médiane 10 à 16 s ; 99 % sous 62 s (104 s avant le 04/12) ; maximum 375 s ; aucune passe longue dans un trou |
| Attente entre la fin d'une passe réussie et la suivante | médiane 62 s, maximum 70 s : la boucle ne s'arrête jamais |
| Verrou de la relève | jamais occupé (0 ligne « une autre passe tient le verrou ») ; aucun verrou PostgreSQL en attente, 0 interblocage |
| Serveur pendant les trous | inoccupé à 99,6 – 99,96 %, charge 0,00 à 0,18, mémoire utilisée 2 % |
| Veille, empreintes Drive, sauvegarde | passent pendant les trous comme le reste du temps ; le début des refus ne suit aucune d'elles |
| Connexions IMAP restées ouvertes | aucune (0 connexion vers le port 993 entre deux passes) |
| Mails relevés avec plus de 30 min de retard | 8 le 01/12, 3 le 02/12, 3 le 07/12 (retard maximum : 96 min) |

Par jour (passes réussies / en échec / trous de plus de 20 min) : 28/11 : 1 120 / 0 / 0 · 29/11 : 1 144 / 0 / 0 · 30/11 : 1 090 / 7 / 0 ·
01/12 : 873 / 46 / 5 · 02/12 : 708 / 74 / 9 · 03/12 : 972 / 15 / 1 · 04/12 : 681 / 90 / 11 · 05/12 : 1 037 / 33 / 4 · 06/12 : 710 / 107 / 11 ·
07/12 jusqu'à 10 h 34 : 158 / 65 / 9.

## 2. La cause

1. **Gmail refuse à la relève d'ouvrir sa session.** La raison qu'il donne : la boîte a dépassé sa limite de commandes ou de volume. Cette
   limite est celle de la boîte entière — la boîte professionnelle d'Arno, celle qui porte le libellé « _GESTION BOITE MAIL » (d'après le
   réglage du Mac, d'où vient celui du serveur ; non relu sur le serveur) —, tous logiciels confondus.
2. **La relève ouvrait une session neuve à chaque passe** : une par minute, environ 1 400 par jour (3 400 avant le 04/12, à trois sessions
   par passe), et une dizaine de commandes à chaque fois. La veille en ouvre jusqu'à trois de plus tous les quarts d'heure, sur la même boîte.
   L'usage normal d'IMAP est l'inverse : un logiciel de messagerie garde sa connexion ouverte.
3. **Une fois refusée, la relève attend de plus en plus longtemps** avant de réessayer : 30 s, 1, 2, 4, 8 puis 15 min. Selon sa durée, un
   refus de Gmail donne donc un trou de 17, 32, 47 ou 62 min : 50 trous sur 52 ont exactement ces durées.
4. La correction du 04/12 (le spam et la corbeille une passe sur dix : ~55 sessions par heure au lieu de ~138) n'a pas suffi : les nuits du
   06 et du 07/12 sont aussi mauvaises que celle du 04/12.

**Ce qui n'est pas établi** : pourquoi la limite est atteinte depuis le 30/11 alors que la relève tournait ainsi depuis octobre. Une piste,
non prouvée : sur le Mac d'Arno, l'application Mail tourne sans interruption depuis le 29/11 vers 17 h et tient des connexions IMAP vers
Google ; tous les refus relevés sont tombés pendant que le Mac était éveillé, aucun pendant ses nuits de veille (du 02 au 03/12, par
exemple). Si Mail lit cette même boîte, il pèse sur la même limite. macOS ne laisse pas lire quel compte Mail utilise : voir § 6.

## 3. La correction (dans le dépôt, pas encore en production)

La relève continue **garde une seule connexion IMAP**, d'une passe à l'autre.

- Chaque passe reprend la connexion : elle rouvre le dossier (EXAMINE) et refait sa recherche, exactement comme avant. Le spam et la
  corbeille passent par la même connexion.
- Une session n'est ouverte qu'au démarrage, ou quand la connexion est tombée. Chaque ouverture écrit une ligne au journal du service :
  « connexion IMAP ouverte (n° N depuis le démarrage — raison) ».
- Si la connexion tombe pendant l'attente (fermée par Gmail, lien figé), la passe en ouvre une autre et réussit : aucune passe perdue.
- Une passe en échec ne garde pas sa connexion. À l'arrêt du service, la connexion est fermée proprement (au plus 10 s).
- Rien ne change pour le bouton « Relever maintenant » ni pour la commande manuelle : une connexion par passe, comme avant.
- Rien ne change à l'écran, au rythme (une passe par minute), au journal des passes, ni à la surveillance (mêmes seuils).

Attendu en production : au lieu d'environ 1 400 ouvertures de session par jour, quelques-unes ; environ 5 000 commandes IMAP par jour au
lieu d'environ 15 000.

Code : `app/lib/gestion/sessionImap.ts` (la connexion gardée), `releveReelle.ts` (branchement), `app/scripts/relever-gestion-continu.ts`
(le service), `app/lib/email/imap.ts` (deux lectures de l'état de la connexion). Épreuves : `sessionImap.test.ts` (dont la nuit rejouée :
5 trous de 47 min avant, aucun après), `sessionImapReelle.test.ts` (la vraie bibliothèque IMAP sur un faux serveur local, qui refuse les
sessions avec la phrase de Gmail), `releveReelle.test.ts`.

**Limite connue** : Gmail refuse les ouvertures de session ; rien ne dit qu'il laisse toujours vivre une connexion déjà ouverte quand la
boîte est au-dessus de sa limite. Si la connexion gardée tombe pendant un refus, la relève attendra comme aujourd'hui. La vérification du
§ 5 le dira.

## 4. Mise en production (à lancer par Arno, quand il le décide)

Aucune migration, aucun réglage serveur, aucune unité systemd modifiée. Durée habituelle : 5 minutes d'essai, 5 minutes de mise à jour.
L'outil redémarre lui-même `svav-next` et `svav-gestion-continu` : la nouvelle relève ouvre sa connexion à ce moment-là.

Dans le Terminal du Mac, dans `/Users/macbookprom4arnaud/sansvisavis/app`, dépôt propre. Trois gestes, un à la fois, en lisant la
sortie avant le suivant (les deux scripts ne contiennent que la commande indiquée, et gardent sa sortie dans le même dossier) :

```
git push
bash .captures/mise-en-prod-releve/etape1-essai.sh        # npm run prod:mettre-a-jour -- --essai
bash .captures/mise-en-prod-releve/etape2-appliquer.sh    # npm run prod:mettre-a-jour -- --appliquer
```

Attendu :

- essai : « ═══ ESSAI RÉUSSI — rien n'a changé en service ═══ », aucune migration nouvelle ;
- mise à jour : « ═══ MISE À JOUR RÉUSSIE — <version> en service ═══ », sans retour arrière automatique.

Si Gmail refuse les sessions au moment de la bascule, la relève réessaie comme aujourd'hui (30 s, 1, 2, 4, 8, 15 min) : mieux vaut lancer
la mise à jour en journée, quand la relève passe (de 10 h à 18 h ces derniers jours).

## 5. Vérification après (lecture seule)

Quelques heures après, puis le lendemain matin (les refus tombaient surtout de minuit à 9 h 45 et de 18 h à 22 h) :

```
bash /Users/macbookprom4arnaud/sansvisavis/app/.captures/diagnostic-releve-2026-12-07/4-apres-mise-en-production.sh
```

| Point | Attendu |
|---|---|
| Nouveau programme en service | une ligne « connexion IMAP : UNE seule… » au démarrage ; 1 démarrage |
| Tours réussis | environ 48 à 50 par heure, comme avant |
| Ouvertures de session IMAP | 1 au démarrage, puis quelques-unes par jour au plus (chaque ligne dit pourquoi) |
| Passes en échec | aucune, ou des échecs isolés |
| Trous de plus de 10 min | aucun |
| Connexions vers le port 993 | une, tenue par la relève |
| Mails de la surveillance | plus de « Relève Gestion : aucune passe réussie » (un « Résolu » peut encore partir pour l'incident en cours) |

Si des refus « Account exceeded command or bandwidth limits » reviennent malgré la connexion gardée : la sortie dit à quelle heure la
connexion est tombée et pourquoi. Voir § 6.

## 6. Ce qui reste, hors de ce lot

| Sujet | Constat | Proposition |
|---|---|---|
| Mail sur le Mac d'Arno | tourne depuis le 29/11 vers 17 h, connecté à Google en IMAP ; les refus ont commencé le 30/11 à 10 h 27 et n'ont eu lieu que Mac éveillé (piste, pas une preuve) | Arno vérifie dans Mail › Réglages › Comptes si sa boîte professionnelle y est relevée ; si oui, comparer une nuit Mail fermé |
| Veille (permis) | ouvre jusqu'à 3 sessions IMAP tous les quarts d'heure sur la même boîte (288 par jour au plus) ; 46 passes en échec depuis le 01/12 (causes non relevées ici) | lot séparé : une seule connexion par passe de veille |
| Attente après un refus | la reprise est vue jusqu'à 15 min après la fin du refus (palier de 15 min) | laissé tel quel : avec la connexion gardée, la relève ne se reconnecte plus qu'exceptionnellement ; à revoir si la vérification montre encore des trous |
| Redémarrage de PostgreSQL | le 03/12 à 07 h 00, une mise à jour automatique du système a redémarré PostgreSQL pendant une passe : la relève est sortie en erreur, relancée 60 s plus tard par systemd ; PostgreSQL a redémarré ainsi 3 fois en une semaine (01, 03 et 04/12) | lot séparé : la relève survit à un redémarrage de la base (un redémarrage du service oblige désormais à rouvrir une session IMAP) |
| Boîte relevée | la relève lit la boîte professionnelle d'Arno ; sa limite est partagée avec ses propres logiciels de messagerie | choix d'Arno, plus tard : relever directement la boîte de gestion (l'application y a déjà accès par l'API Gmail) |

## 7. Retour arrière

Procédure habituelle (`deploy/maj/README.md`, « Revenir en arrière à la main ») vers la version d'avant. Rien à défaire en base ni dans
les réglages : la relève rouvre alors une session par passe, comme aujourd'hui.

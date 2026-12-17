# Demande de compléments au propriétaire — spécification

> Demandé par Arno le 05/12/2026 (tuile Location). Cinq lots, un commit chacun : 0 spécification, 1 socle sécurisé,
> 2 modale à l'enregistrement, 3 réponse / relances / notifications, 4 outil de suivi.
>
> **Exigence n° 1 d'Arno** : « strictement impossible de donner accès à nos données à des personnes extérieures ; ne
> prendre aucun risque, sinon on ne fait pas ». Tout ce qui suit en découle : en cas de doute, un champ n'est pas
> envoyable, une requête est refusée, une page reste neutre.

---

## 1. Le besoin

Les collaborateurs de la tuile Location créent des biens et des propriétaires incomplets, et personne ne revient compléter.

1. À l'enregistrement d'un bien ou d'un propriétaire incomplet, une **modale** reprend tout ce qui manque. Le collaborateur
   peut le remplir sur place, ou le **demander au propriétaire**.
2. Le propriétaire reçoit un **mail** avec un lien vers une **page sécurisée** où il remplit lui-même les rubriques demandées.
   Des **relances automatiques** partent au rythme choisi.
3. Un **outil de suivi** (« Compléments propriétaires ») liste les demandes, leur état et leur historique, et permet d'agir.

---

## 2. Le tableau des champs

### 2.1 La règle

- **Jamais envoyable** : tout ce qui décrit notre organisation interne. C'est le cas du statut du bien (En gestion / Location
  seule), du mandat, des commentaires internes, du choix des propriétaires, du paiement des charges (agence / propriétaire),
  des réglages et de tout champ d'administration.
- **Jamais envoyable en v1** : tout champ qui attend un fichier. Le propriétaire ne peut envoyer aucun fichier.
- **Non envoyable en v1 (prudence)** : un champ dont la valeur ne peut pas être recopiée sans risque. C'est le cas d'un registre
  partagé entre plusieurs biens (digicode, bâtiment et cage d'escalier de la copropriété, syndic, dernière AG), d'une liste
  structurée (entretiens) ou d'un historique à confirmer (taxe foncière).
- **🔴 (Arno, 05/12/2026) « S'il manque des informations, quelles qu'elles soient, on doit pouvoir les demander au propriétaire,
  annexes comprises. »** Les ANNEXES sont désormais envoyables, chacune en bloc à part (§ 2.2 bis), ainsi que le n° de porte du
  logement. Ce qui reste non envoyable est listé au § 2.5, avec la raison.
- **Envoyable** : une information que le propriétaire connaît mieux que nous et qui se range dans une seule case de la fiche,
  avec une validation stricte (liste fermée, nombre, date, texte court).
- **Socle bloquant** (jamais manquant à l'enregistrement, donc jamais demandé) : au moins un propriétaire, la famille du bien et
  l'adresse du bien, plus le statut du bien (voir § 2.4).

### 2.2 Le bien (formulaire « Nouveau bien » / « Modifier le bien »)

« Compte » signifie que le champ entre dans la complétude du bien : s'il est vide, la modale le signale. La colonne
« Familles » dit pour quel type de bien le champ existe.

| Bloc | Champ (clé) | Familles | Compte | Envoyable | Raison |
|---|---|---|---|---|---|
| Propriétaire(s) | propriétaires rattachés | toutes | socle | **non** | Organisation interne (choix des propriétaires). Bloquant. |
| Adresse et situation du bien loué | adresse, code postal, commune | toutes | socle | **non** | Bloquant ; toujours connue au moment de la demande. |
| Adresse et situation du bien loué | bâtiment (`batiment`) | si copropriété = oui | oui | **oui — À valider** | 🔴 (05/12/2026) Commun à l'immeuble : jamais recopié ; écrit au « Valider » (relié au bâtiment de la copropriété). |
| Adresse et situation du bien loué | cage d'escalier (`escalier`) | si copropriété = oui | oui | **oui — À valider** | 🔴 (05/12/2026) Commun à l'immeuble : jamais recopié ; écrit au « Valider ». |
| Adresse et situation du bien loué | étage (`etage`) | logement, local | oui | **oui** | Texte court (10 car.) : « RDC », « 3 », « 3e ». |
| Adresse et situation du bien loué | n° de porte (`porte`) | logement, local | oui | **oui** | 🔴 (05/12/2026) Texte de 20 car. au plus. |
| Adresse et situation du bien loué | précision d'accès (`precisionAcces`) | toutes | oui | **oui** | 🔴 (05/12/2026) Texte de 200 car. ; « (si concerné) » sur la page du propriétaire ; demandée avec son bloc (une seule case par bloc). |
| Adresse et situation du bien loué | ascenseur (`ascenseur`) | logement, local | oui | **oui** | Oui / Non. |
| Adresse et situation du bien loué | digicode (`digicode`) | toutes | oui | **oui — À valider** | 🔴 (05/12/2026) Registre des digicodes de l'immeuble : jamais recopié ; au « Valider », écrit en « saisie » (jamais à la place d'un code connu : refus dit, la valeur reste à valider). |
| Le bien | famille | toutes | socle | **non** | Bloquant. |
| Le bien | type de logement (`typeLogement`) | logement | oui | **oui** | Liste fermée : appartement, chambre, studio, duplex, loft, maison, autre. |
| Le bien | type de local (`typeLocal`) | local | oui | **oui** | Liste fermée : commercial, bureaux. |
| Le bien | type de parking (`parkingType`) | parking | oui | **oui** | Liste fermée : place simple, place double, box simple, box double. |
| Le bien | situation du parking (`parkingSituation`) | parking | oui | **oui** | Liste fermée : intérieur, extérieur. |
| Le bien | meublé (`meuble`) | logement | oui | **oui** | Oui / Non. |
| Le bien | nombre de pièces (`nombrePieces`) | logement, local | oui | **oui** | Entier de 1 à 50. |
| Le bien | surface habitable (`surfaceHabitableM2`) | logement, local | oui | **oui** | Nombre > 0, au plus 100 000 m². |
| Le bien | surface Carrez/Boutin (`surfaceCarrezM2`) | logement, local | oui | **oui** | Nombre > 0, au plus 100 000 m². |
| Le bien | surface extérieure (`surfaceExterieureM2`) | logement, local | oui | **oui** | 🔴 (05/12/2026) Nombre positif ; « (si concerné) » sur la page du propriétaire ; demandée avec son bloc. |
| Le bien | surface (`surfaceM2`) | parking | oui | **oui** | Nombre > 0, au plus 100 000 m². |
| Copropriété | copropriété (`copropriete`) | toutes | oui | **oui** | Oui / Non. |
| Copropriété | n° de lot de copropriété (`numLotCopro`) | toutes, si copropriété = oui | oui | **oui** | Texte court (40 car.). |
| Copropriété | syndic (`syndic`) | si copropriété = oui | oui | **oui — À valider** | 🔴 (05/12/2026) Le nom du cabinet ; jamais recopié ; au « Valider », rattaché au syndic de notre annuaire qui porte CE nom (un seul) ; sinon le motif est dit (le rattacher depuis la fiche, puis valider). |
| Copropriété | paiement des charges (`chargesCopro`) | si copropriété = oui | oui | **non** | Organisation interne (agence / propriétaire). |
| Copropriété | ID fiscal du bien (`idFiscal`) | logement, local, parking | oui | **oui** | Texte de 40 car. au plus, espaces retirés. |
| Copropriété | date de la dernière AG (`derniereAg`) | si copropriété = oui | oui | **oui — À valider** | 🔴 (05/12/2026) Commune à l'immeuble : jamais recopiée ; écrite au « Valider » dans l'historique des AG. Le PV d'AG (fichier) reste non envoyable. |
| Annexes | créer ou supprimer une annexe, sa catégorie, son nom (« Autre ») | logement, local | — | **non** | La liste des annexes est tenue par l'agence ; le propriétaire complète celles qui existent (§ 2.2 bis). |
| Caractéristiques | époque de construction (`epoqueConstruction`) | logement, local | oui | **oui** | Liste fermée (Avant 1949 … Depuis 2012). |
| Caractéristiques | chauffage (`chauffage`) | logement, local | oui | **oui** | Liste fermée (Individuel gaz … Autre). |
| Caractéristiques | DPE : classe (`dpeClasse`) | logement, local | oui | **oui** | A à G, ou « Non soumis ». |
| Caractéristiques | DPE : date (`dpeDate`) | logement, local, sauf « Non soumis » | oui | **oui** | Date valide, jamais dans le futur. |
| Caractéristiques | DPE : document | — | — | **non** | Fichier. |
| Caractéristiques | assurance PNO (`assurancePno`) | toutes | oui | **oui** | Oui / Non. |
| Caractéristiques | PNO : date anniversaire (`pnoDateAnniversaire`) | si PNO = oui | oui | **oui** | Date valide. |
| Caractéristiques | PNO : périodicité | si PNO = oui | non | **non** | Réglage (12 mois par défaut). |
| Caractéristiques | entretien à prévoir et entretiens | logement, local | oui | **non — PLUS TARD** | 🔴 (Arno, 05/12/2026) Liste structurée (chaudière, ramonage, autres, dates, périodicités) : non demandable pour l'instant, prévu plus tard. |
| Caractéristiques | taxe foncière (`taxeFonciereMontant`, `taxeFonciereAnnee`) | bien | oui | **oui — À valider** | 🔴 (05/12/2026) Le montant du dernier avis connu et son année, en paire : jamais recopiés ; écrits ensemble au « Valider » (historique des avis). |
| Commentaires | commentaire interne (`commentaire`) | toutes | non | **non** | Jamais envoyé. Le propriétaire a son propre champ « Commentaires », toujours vide, dont le texte est **ajouté à la suite** (§ 6.3). |
| Statut | bien en gestion ? / location seule, mandat, loué à la prise en gestion | toutes | socle | **non** | Organisation interne. Bloquant (§ 2.4). |
| Origine du contact | origine | — | — | **non** | Organisation interne. |

### 2.2 bis Les annexes (🔴 Arno, 05/12/2026)

Chaque annexe incomplète du bien (cave, parking, box, autre) est un **bloc à part**, titré par son intitulé rouge
(« Annexe — Parking », « Annexe — Cave », « Annexe — Box », « Annexe — Autre » ; numéroté s'il y en a deux de même sorte), dans la
modale (« À demander au propriétaire » cochée par défaut), sur la page du propriétaire, dans le suivi et dans le mail. Une rubrique
d'annexe désigne la fiche de l'annexe (`annexe_<id>_<catégorie>_<champ>`) ; dans la modale d'un bien pas encore enregistré, son rang
dans le formulaire (`annexe_x<rang>_…`), traduit à la création de la demande. Toute écriture vérifie que l'annexe est bien celle du
bien de la demande (`annexesRepo.ts`).

| Champ (clé) | Catégories | Compte | Envoyable | Raison |
|---|---|---|---|---|
| autre adresse (`adresse`) | toutes, si « à une autre adresse » | oui | **oui** | Choisie dans la Base Adresse Nationale (relais signé, § 6.2). |
| intérieur / extérieur (`parkingSituation`) | parking, box | oui | **oui** | Liste fermée. |
| type de parking (`parkingType`) | parking, box | oui | **oui** | Liste fermée. |
| étage (`etage`) | toutes | oui | **oui** | Texte de 10 car. |
| n° de place / de porte (`porte`) | toutes | oui | **oui** | Texte de 20 car. |
| n° de lot de copropriété (`numLotCopro`) | toutes, sauf bien hors copropriété | oui | **oui** | Texte de 40 car. |
| annotation (`annotation`) | toutes | non | **non** | Note interne de l'agence (accès, clé chez le gardien…). |

### 2.3 Le propriétaire (fiche de l'annuaire)

**Une fiche propriétaire est complète** quand elle a un nom, un prénom, une adresse de résidence principale, au moins un
téléphone et au moins un e-mail.

| Champ (clé) | Compte | Envoyable | Raison |
|---|---|---|---|
| nom (`nom`) | oui | **non** | Toujours présent (la base l'exige). |
| prénom (`prenom`) | oui | **oui** | Texte de 100 car. au plus. |
| adresse de résidence principale (`adresseResidence`) | oui | **oui** | Trois champs : voie (200 car.), code postal (5 chiffres) et commune (100 car.). Recopiée seulement si la Base Adresse Nationale la retrouve, sinon proposée (§ 6.2). |
| téléphone (`telephone`) | oui | **oui** | 8 à 20 chiffres, avec + ( ) . - et espaces. |
| e-mail (`email`) | oui | **oui** | Format d'adresse strict, 254 car. au plus. S'il manque, le collaborateur doit le saisir dans la modale pour envoyer la demande : la demande part à cette adresse. |
| civilité (`civilite`) | — | **non** | 🔴 (05/12/2026) Jamais demandée au propriétaire : le mail en a besoin (« Bonjour Monsieur Bercier, »). Si la fiche n'en a pas, le collaborateur la choisit dans la modale (Monsieur, Madame ou Société) avant d'envoyer ; elle est enregistrée sur la fiche. |
| qualité | non | **non** (v1) | Facultative. |
| note interne, origine du contact, mandat, statut | — | **non** | Organisation interne. |

**Cloisonnement entre copropriétaires** : une demande vise **un** propriétaire. Elle ne peut contenir que les champs
d'identité de ce propriétaire et les champs du bien. Elle ne contient jamais ceux d'un autre propriétaire du même bien.

### 2.4 Ce qui reste bloquant à l'enregistrement

Arno a fixé le socle : au moins un propriétaire, la famille du bien et l'adresse du bien. Tout le reste peut manquer. Cela vaut
aussi pour les obligations ajoutées le 04/12/2026 (surface Carrez/Boutin, copropriété, paiement des charges), le type de bien,
le DPE et l'entretien : ils passent dans la modale.

Ce qui reste bloquant, outre le socle : une saisie **incohérente**. C'est le cas d'une date de DPE dans le futur, d'une annexe « Autre »
sans nom, d'un entretien « Oui » sans entretien nommé, ou d'un montant de taxe foncière sans année (`manqueBloquant`, `bienComplet.ts`).

🔴 **Décision d'Arno du 05/12/2026** : le socle est « au moins un propriétaire, la famille du bien, l'adresse du logement principal
(CHOISIE dans l'auto-complétion) ». Une adresse tapée sans être choisie le dit dès la modale (« Choisissez l'adresse du logement dans
la liste proposée »), champ mis en évidence. Deux verrous ont été examinés :

- **« Annexe : l'autre adresse »** — LEVÉ pour une annexe rattachée : rien ne la lit à l'enregistrement (copropriété ignorée sans
  adresse, aucun appel Drive, mails et suivis sans adresse d'annexe). Elle devient une rubrique à compléter ou à demander
  (auto-complétion BAN, intitulé rouge). **GARDÉ** pour une annexe **détachée** : elle devient un bien à part, et son adresse range son
  dossier Drive (sans elle, toutes celles du même propriétaire tomberaient dans un même dossier « Adresse non renseignée »). La fiche
  du bien (« Modifier ») suit la même règle.
- **« Le bien est-il loué au moment de la prise en gestion ? »** — **GARDÉ** : le mail « Nouveau mandat de gestion » se décide à
  l'enregistrement (`mailPortefeuilleRepo.ts`, `creation: true`) — un bien loué ne le reçoit pas (il part à la validation du locataire
  en place, avec les vrais montants), un bien vide le reçoit aussitôt. Sans la réponse, le mail partirait comme pour un bien vide, et
  l'enchaînement vers « locataire en place » et la date d'entrée dans les suivis (date du mandat) manqueraient. Le statut est interne :
  il ne serait de toute façon jamais demandé au propriétaire.

Quand un verrou subsiste, la modale garde visibles la liste des manques, le choix du destinataire et le rythme ; les boutons d'envoi
restent affichés mais grisés, la raison écrite à côté (« Renseignez d'abord l'adresse du logement »).

La règle vaut pour la tuile **Location** (« Nouveau bien », « Créer un nouveau propriétaire », « Modifier le bien » ouvert depuis la
Location). Dans la tuile **Gestion**, « Modifier le bien » (composant partagé) garde son comportement d'avant : les obligations du
04/12/2026 y refusent toujours l'enregistrement. Les astérisques « * » et la barre « Reste à renseigner » restent affichés : ils
disent ce qui manque, sans plus bloquer.

Deux contrôles existants sont **gardés en attendant la décision d'Arno** (un contrôle ne se retire pas sans son accord, et
ces deux-là ont des effets) :

- **« Bien en gestion ? »** (et « Loué au moment de la prise en gestion ? »). Sans réponse, le serveur rangerait le bien
  « en gestion » par défaut, avec son dossier Drive, le mail de portefeuille, le mandat et l'entrée dans les suivis. Le
  statut est interne : il ne serait de toute façon jamais demandé au propriétaire.
- **La règle de la carte complète du 18/10/2026** : la première carte client d'une création a un téléphone ET un e-mail.
  Elle est commune à la Gestion et à la Location, et vérifiée par le serveur. La modale sert alors pour les propriétaires
  existants incomplets (imports WIPPIMMO) et pour les cartes suivantes.

### 2.5 Ce qui reste NON envoyable, et pourquoi (🔴 05/12/2026, mis à jour avec les réponses d'Arno)

| Champ | Pourquoi |
|---|---|
| statut du bien (en gestion / location seule), loué à la prise en gestion, mandat, origine du contact | Organisation interne. |
| commentaire interne, note interne, annotation d'une annexe | Interne : jamais envoyés (le propriétaire a son propre champ « Commentaires »). |
| paiement des charges de copropriété | Organisation interne (agence / propriétaire). |
| réglages : périodicité PNO, dates des suivis | Réglages de l'agence. |
| choix des propriétaires, création / suppression d'une annexe, catégorie, nom d'une annexe « Autre » | La liste est tenue par l'agence. |
| DPE (document), PV d'AG, toute pièce | Fichiers : aucun fichier n'est reçu en v1. |
| nom et civilité du propriétaire | Le nom existe toujours ; la civilité est choisie par l'agence (le mail en a besoin). |
| entretien à prévoir et entretiens | **PLUS TARD** (Arno, 05/12/2026) : liste structurée (sorte, nom, date, périodicité) ; à compléter par l'agence. |

---

## 2.6 🔴🔴 UN SEUL GESTE : « VALIDER » (Arno, 05/12/2026)

Toute valeur reçue du propriétaire a un seul état : **« À valider »** (rouge), avec « Valider » et « Refuser » — sur le suivi comme sur la fiche du bien.
- Une valeur recopiée à la réception (le champ était vide) reste dans la fiche, rouge tant qu'elle n'est pas validée. **Refuser** la retire de la fiche (le
  champ retrouve sa valeur d'avant : vide), seulement si la fiche porte encore cette valeur ; journalisé, la valeur refusée reste lisible dans le suivi.
- Une valeur jamais recopiée (coordonnées du propriétaire, données de l'immeuble, taxe foncière, champ déjà rempli) n'est **écrite dans la fiche qu'au
  « Valider »**, par l'écriture existante de sa donnée (`validationRepo.ts`). Si la fiche la refuse (digicode déjà connu, syndic introuvable…), elle reste
  « À valider » avec le motif.
- Validée : **vert** (pastille « Validé », valeur cochée, « Validé le … par … »). Refusée : barrée, grise (« Refusé le … par … »).
- **« Tout valider »** (confirmation « Valider les N informations reçues ? ») valide TOUTES les valeurs à valider de la demande. Le bug d'avant (« Tout
  prendre en compte » ne faisait rien) : il ne traitait que les valeurs recopiées, jamais les valeurs « proposées » (coordonnées, champ déjà rempli),
  qui restaient « à valider » ; le bouton disparaissait sans rien dire.
- Un seul badge **« À valider · N »** (bande de catégorie, ligne) ; la pastille du raccourci compte les demandes « En attente », « Retour partiel » et
  celles qui ont au moins une valeur à valider.

## 2.7 🔴 La suite de la demande et la règle des relances (Arno, 05/12/2026)

- **Étape 1 — « Valider les informations reçues »** ; **étape 2 — « Suite de la demande »** : « Retour partiel » (ou complète devenue incomplète par un
  refus) → « Classer définitivement » (motif de la liste) ou « Continuer à demander les informations manquantes » (rubriques pré-cochées = ce qui manque
  encore ; rythme ; plafond ; message) → nouveau lien (l'ancien fermé), mail « Rappel — … » qui ne demande que ce qui manque, relances au rythme choisi,
  retour en « En attente ». « En attente » → relancer, rythme, rubriques, arrêter (la ligne RESTE en attente, « Relances arrêtées », « Reprendre les
  relances »), classer définitivement. « Historique » : lien discret en bas.
- **Toute relance se recalcule à l'envoi** (`aDemanderEncore`) : seulement les rubriques demandées encore vides — jamais celles reçues du propriétaire
  (même pas encore validées) ni complétées par l'agence. Rien à demander → aucune relance, « Retour complet ». Chaque relance ferme l'ancien lien.
- **Motifs de « Classer définitivement »** : Informations déjà saisies dans la fiche du bien ; reçues par téléphone ; par texto ; par e-mail ; Le
  propriétaire ne souhaite pas répondre ; Le bien n'est plus en gestion ; Autre motif (texte obligatoire). Contrôlés aussi par le serveur.

## 2.8 🔴 Texte de la page, rappel après réponse, nouvelle réponse, raccourcis (Arno, 05/12/2026)

- **La page du propriétaire** est incitative : « Un dossier complet nous permet de gérer votre bien plus vite et plus sereinement : moins d'échanges, et
  des démarches traitées sans délai (assurances, copropriété, diagnostics, mise en location). Merci de renseigner chacune des rubriques ci-dessous. Si une
  information vous manque, précisez-le simplement dans le champ « Commentaires ». Nous restons à votre disposition pour toute question. » Plus aucune
  phrase « une rubrique vide n'est pas un problème » ; les champs restent facultatifs (rien ne bloque l'envoi).
- **Le rappel d'une demande qui a déjà reçu une réponse** (manuel, automatique, ou « Continuer à demander ») : « Merci pour les informations que vous nous
  avez déjà transmises. Pour finaliser votre dossier, il nous manque encore les éléments suivants : » puis la seule liste de ce qui manque. « Resté sans
  réponse » est réservé aux demandes sans aucune réponse. Objet « Rappel — … » dans les deux cas.
- **Nouvelle réponse** = une réponse du propriétaire que personne n'a encore ouverte (ligne dépliée dans le suivi, ou lien de la notification). Ouverte :
  plus nouvelle pour personne (`vue_le`, `vue_par` ; journal « reponse_ouverte »). Raccourci : pastille ROUGE avec le nombre de nouvelles réponses (le clic
  ouvre la première, catégorie et ligne dépliées) ; sinon pastille GRISE avec le nombre à traiter ; rien à traiter : pas de raccourci. Dans le suivi : en
  tête de sa catégorie, badge rouge « Nouvelle réponse — reçue le jj/mm à hh:mm », liseré rouge ; la bande : « Nouvelle réponse · N » (rouge),
  « À valider · N » (gris) ; plusieurs : un bandeau avec un lien vers chacune.
- **Raccourcis de l'accueil Location** : seulement un suivi « Actif » (interrupteur) ET avec au moins une ligne à traiter. Un suivi « Inactif » n'y apparaît
  jamais (il reste dans « Outils de suivi », pastille grise à croix) ; « Compléments propriétaires » (sans interrupteur) est actif.

## 2.9 🔴 Classement automatique et finitions (Arno, 05/12/2026)

- Une demande COMPLÈTE qui n'a plus aucune information manquante ET plus aucune valeur « À valider » passe d'elle-même dans « Classées définitivement »,
  motif « Toutes les informations reçues ont été validées », journalisé au nom de l'auteur de la dernière décision ; liens fermés, plus de relance
  (`classerDemandesTerminees`, après chaque validation, refus, saisie de l'agence, à la passe de la minuterie, et à la lecture du suivi pour les demandes
  déjà dans cet état). « Retour complet » ne garde que les demandes complètes qui ont encore des valeurs à valider. Un refus qui rend une rubrique vide :
  « Retour partiel ».
- « Tout valider » : à droite de sa ligne ; contour vert au repos, plein au survol et au clic ; une fois fait, « ✓ Tout validé » plein et désactivé.
  « Relancer le propriétaire » : à droite, après une marge nette sous le message.

## 2.10 🔴 Alignements, une case par bloc, encart unique du bien, bouton du mail (Arno, 05/12/2026)

- **Une seule case « À demander au propriétaire » par bloc**, cochée par défaut ; plus de case propre à un champ (« décochées par défaut » ne s'applique
  plus). Précision d'accès et surface extérieure portent « (si concerné) » sur la page du propriétaire.
- **L'encart unique du bien principal** (page, modale, suivi, mail) : « Logement loué », « Local loué » ou « Parking loué » selon la famille
  (`public_famille`, colonne ajoutée ; « Le bien loué » si inconnue), avec trois sous-groupes discrets (Situation ; Description et surfaces ;
  Copropriété). « Caractéristiques complémentaires » et les annexes restent à part. Le formulaire du bien garde ses encarts ; seul l'intitulé
  « Adresse et situation du bien loué » devient « Logement loué » / « Local loué » / « Parking loué » une fois la famille choisie.
- **Intitulés** : « Date de la dernière assemblée générale ordinaire » (« ordinaire » en rouge ; « ORDINAIRE » dans le mail en texte) ; « N° de porte
  (si numéro affiché sur la porte) ».
- **Alignements** : des champs côte à côte ont leurs intitulés sur la même rangée (alignés en bas) et leurs contrôles sur la même rangée (sous-grille
  CSS) ; DPE et PNO du formulaire : « Classe énergie » face à « Date du DPE », « Assurance souscrite » face à « Date anniversaire ».
- **iPhone** : les champs de date tiennent dans leur encart (largeur 100 %, largeur minimale nulle, apparence neutre).
- **Le bouton du mail** : un tableau HTML pleine largeur (480 px au plus), fond en attribut et en style (Gmail sombre), pour le premier envoi, les
  rappels et la copie.

## 3. Le circuit

```
Collaborateur ── « Enregistrer » ──► modale « Compléter le dossier »
   │   ├─ remplit sur place                         → enregistré dans la fiche (origine : agence)
   │   ├─ « Valider sans envoyer »                  → enregistré, aucun mail
   │   └─ « Enregistrer et envoyer la demande »     → enregistré, puis demande créée :
   │          jeton (256 bits) ── empreinte SHA-256 en base ── mail au propriétaire (lien)
   │          copie au collaborateur (lien désactivé, bandeau « Copie pour contrôle »)
   ▼
Propriétaire ── lien ──► /complement/<jeton>     (page publique, rôle PostgreSQL dédié)
   │   affiche : adresse du bien, prénom et nom du destinataire, blocs demandés VIDES, « Commentaires » vide
   │   « Envoyer mes informations » ─► réponse en attente (INSERT seul) ─► jeton fermé ─► page de remerciement
   │                                                                  ─► accusé de réception (mail)
   ▼
Code interne (connexion normale, jamais le rôle public) :
   recopie les champs demandés ENCORE VIDES (origine : propriétaire, date) ;
   un champ rempli entre-temps par l'agence → « valeur proposée par le propriétaire » (accepter / refuser) ;
   commentaire du propriétaire AJOUTÉ à la suite ;
   classement : tout rempli → « Retour complet » ; sinon → « Retour partiel » (relances arrêtées par défaut) ;
   mail au collaborateur (copie gestion@criterimmo.fr) avec ce qui manque encore et le lien vers le suivi.

Relances : la minuterie du serveur (celle des suivis de la Location, toutes les 5 min), envoi seulement de 9 h à 19 h (heure
de Paris), jamais le dimanche, au rythme choisi, dans la limite du nombre maximum. Chaque relance porte un NOUVEAU jeton ; les liens des
mails précédents RESTENT OUVERTS, et la première réponse, par l'un d'eux, les ferme tous (Arno, 17/12/2026, migration 575 : jusque-là,
l'ancien se fermait, « remplacé »). Un lien n'a AUCUNE durée de vie (Arno, 17/12/2026, migration 574 : jusque-là, 30 jours après son mail) : il sert
jusqu'à l'envoi du propriétaire ou la clôture de la demande. Une adresse rejetée arrête les relances et prévient le collaborateur.
```

### 3.1 Les états d'une demande

| État | Sens | Lien |
|---|---|---|
| `en_attente` | Envoyée, aucune réponse. Relances selon le rythme. | ouvert |
| `retour_partiel` | Le propriétaire a répondu, mais il manque encore des informations. Relances arrêtées par défaut ; le collaborateur décide. | fermé (une relance en ouvre un nouveau) |
| `completee` | Tout ce qui était demandé est rempli, par le propriétaire ou par l'agence. | fermé |
| `arretee` | Relances arrêtées. Motif : arrêtées par le collaborateur, refus du propriétaire (« Ne plus recevoir ces rappels ») ou mail en erreur. | fermé |
| `classee` | Classée à la main avec un motif obligatoire (« reçu par téléphone », « reçu par texto »…). | fermé |

Une demande ne s'efface jamais : elle se classe.

### 3.2 Ce qui ferme une demande et son lien (constat du 17/12/2026)

Arno, 17/12/2026 : il a ouvert en production un lien de complément et a lu « Cette demande est close : il n'y a plus d'informations à
transmettre avec ce lien. Elle a été close le 17/12/2026 à 12h10. » ; il craignait une durée de vie limitée (« il ne faudrait pas de
durée limite de vie du lien »). Relevé du code à cette date, geste par geste — ce que chacun écrit, et la page que le propriétaire voit
ensuite en ouvrant son lien. Un lien (jeton) se ferme par `ferme_le` + `ferme_motif` ; une demande se clôt par son `statut` et `clos_le` ;
chaque geste est au journal (`location_complement_journal`).

| Geste | Code | Demande | Lien(s) | Journal | Page du propriétaire |
|---|---|---|---|---|---|
| Le propriétaire envoie ses informations | `complement_public_deposer` (553), `complement_public_deposer_pieces` (560) ; puis `traiterUneReponse` | `completee` (`clos_le`) si plus rien ne manque, sinon `retour_partiel` | TOUS les liens ouverts : `reponse` | `envoi`/`ok`, `reponse` | la confirmation, datée |
| Le propriétaire confirme « Ne plus recevoir ces rappels » | `complement_public_deposer` (sorte `arret`) ; `traiterUneReponse` | `arretee` / `refus_relances`, `clos_le`, `rappels_refuses_le` | aucun : le lien RESTE valable | `arret_proprietaire` | le formulaire (le lien sert encore) |
| « Classer définitivement » (un collaborateur, un motif) | `classerDemande` | `classee` + motif, `clos_le` | `classee` | `classer` (son compte, son motif) | « close » |
| « Compléter », « Modifier », « Valider » / « Tout valider », « Confirmer la nouvelle date » / « Ignorer » (écart d'AGO) — quand plus rien ne reste à demander | `completerChamp`, `modifierChamp`, `validerValeurs`, `confirmerEcartAgo`, `ignorerEcartAgo` → `reclasserDemandesOuvertes` puis `classerDemandesTerminees` | `completee` (`clos_le`), puis `classee` (« Toutes les informations reçues ont été validées ») | `completee` | `completee_agence` (le compte du collaborateur), puis `classer` automatique | « close » |
| « Refuser » une valeur | `refuserValeur` → `classerDemandesTerminees` | une demande `completee` qui retrouve un manque repasse `retour_partiel` (`clos_le` vidé) ; sinon `classee` | (déjà fermés) | `refuser` | — |
| « Relancer maintenant », « Redemander », relance automatique | `envoyerRelance` (« Redemander » : `continuerDemande`) | plus rien à redemander : `completee` (comme ci-dessus) ; mail rejeté : `arretee` / `mail_en_erreur`, `clos_le` | l'ancien : `remplace` (un nouveau lien part) — **plus depuis la 575 : les liens d'avant restent ouverts** ; mail rejeté : `arretee` | `relance`, `continuer`, `completee_agence` | « lien remplacé » — **plus depuis la 575** (ou « close ») |
| Ouvrir l'écran Compléments | `lireSuivi` → `classerDemandesTerminees()` (toutes les demandes) | `completee` sans plus rien à valider → `classee` | ceux encore ouverts : `classee` | `classer` automatique | « close » |
| La minuterie de la Location (toutes les 5 minutes) | `passeRelancesComplement` → `reclasserDemandesOuvertes()` puis `classerDemandesTerminees()` | plus rien à demander (la fiche a tout) : `completee`, puis `classee` | `completee` | `completee_agence` au nom de « Relances automatiques », puis `classer` automatique | « close » |
| La création, quand le mail au propriétaire est rejeté | `creerDemande` | `arretee` / `mail_en_erreur`, `clos_le` | `arretee` | `mail_proprietaire`/`echec` | « close » |
| La durée : 30 jours après la création ou la relance — **RETIRÉE le 17/12/2026 (migration 574, ci-dessous)** | `VALIDITE_JOURS` (`demandeRepo.ts`), `expire_le` lu par les fonctions publiques (553, 560, 563, 565, 567) | rien n'est écrit | rien n'est écrit : le lien est refusé après la date | les ouvertures suivantes, `invalide` | « Ce lien n'est plus valide » (jamais « close ») |

Ne ferment rien : « Arrêter les relances » (les relances s'arrêtent, le lien reste valable), « Reprendre les relances », « Modifier les
informations demandées ». La page « close » vient donc d'un lien fermé `classee`, `completee`, `arretee` (ou `arret`, avant le
05/12/2026), ou d'un lien ouvert dont la demande n'est plus en cours ; sa date est la fermeture du lien, à défaut la clôture de la demande.
Le 17/12/2026 à 12h10, aucun lien de la production n'avait 30 jours (la première demande date du 14/12) : la durée n'y est pour rien. Le
relevé en lecture seule `.captures/complements-fenetres/0-demande-close-lecture-seule.sh` (à lancer par Arno) dit lequel de ces gestes a
fermé la demande.

**Décision d'Arno du 17/12/2026 : AUCUNE durée de vie.** Le lien reste valable tant que le propriétaire n'a pas cliqué « Envoyer » ; dès
l'envoi, il ne permet plus aucune modification (le jeton reste fort et à usage unique). Migration 574 : les sept fonctions publiques ne lisent
plus `expire_le` (les liens déjà envoyés en profitent, sans qu'aucune ligne soit réécrite) ; le code pose `expire_le = 'infinity'`
(`SQL_SANS_ECHEANCE`, `jeton.ts`) ; le mail au propriétaire ne mentionne plus aucune durée.

**Les deux pages, mot pour mot (Arno, 17/12/2026)** — plus jamais le mot « close », aucune donnée du bien (`rendu.ts`) :
- le lien qui a servi (`pageDejaRecu`) : « Merci, vos informations nous ont bien été transmises le JJ/MM/AAAA. Pour toute modification,
  écrivez à gestion@criterimmo.fr. » (la date de l'envoi, heure de Paris) ;
- la demande fermée par l'agence sans envoi du propriétaire (`pageDemandeInactive`, la page « close » du tableau ci-dessus) : « Cette
  demande n'est plus active. Pour nous transmettre des informations, écrivez à gestion@criterimmo.fr. » ; un ENVOI sur un tel lien :
  « Vos informations n'ont pas pu être transmises au service gestion : cette demande n'est plus active. » suivi de la même phrase.
L'adresse est celle des coordonnées de la gestion (Location › Paramètres « Complément propriétaire », migration 561), à défaut celle de la
gestion (`gestion@criterimmo.fr`). **Le téléphone de la gestion (Arno, 17/12/2026, soir)** : s'il est renseigné dans ces mêmes Paramètres, il
est remis sur ces pages — « … écrivez à gestion@criterimmo.fr ou appelez le 01 23 45 67 89. » (`coordonneesGestion`, cliquable) ; vide, l'adresse
seule. (L'après-midi du 17/12, ces pages ne montraient que l'adresse.)

**Décision d'Arno du 17/12/2026 (soir) : les liens des relances restent ouverts** (« il faudrait le rendre inopérant à partir du moment
où il a été utilisé »). À une relance ou à « Redemander », les liens des mails précédents RESTENT OUVERTS — plus de page « lien remplacé » ;
la première réponse du propriétaire, par n'importe lequel d'entre eux, les ferme tous. Migration 575 : la règle d'un lien ouvert en un
seul endroit (`complement_public_lien_ouvert`) — un lien non fermé, ou « remplacé » (ancien code) sans réponse arrivée depuis son
remplacement : les liens déjà « remplacés » redeviennent valables sans qu'aucune ligne soit réécrite ; une réponse arrivée depuis, par un
autre lien, les ferme (leur page : « … nous ont bien été transmises le … », à la date de cette réponse). Une seule réponse par demande,
quel que soit le lien : le dépôt verrouille la demande, puis relit le lien.

---

## 4. Le schéma de données (migration 553, additive)

Toutes les tables sont nouvelles ; aucune table existante n'est modifiée.

- **`location_complement_demande`** : la demande.
  - Cible : `lot_id` (bien, NULL pour une demande sur le propriétaire seul) et `proprietaire_id`.
  - Destinataire : `destinataire_email`.
  - **Instantané public** : `public_adresse`, `public_prenom`, `public_nom`. C'est la seule chose que la page publique
    peut lire.
  - Champs : `champs text[]` (les clés demandées, prises dans le catalogue du § 2).
  - Message : `message_perso`.
  - Relances : `rythme_jours` (1 à 7), `relances_max` (NULL = sans limite), `relances_faites`, `relances_actives`,
    `prochaine_relance_le`, `dernier_mail_le`.
  - État : `statut`, `motif_arret`, `classement_motif`.
  - Auteur : `cree_le`, `cree_par`, `cree_par_libelle`, `cree_par_email`, `clos_le`.
- **`location_complement_jeton`** :
  - `demande_id`, `empreinte bytea` (SHA-256, UNIQUE, jamais le jeton en clair) ;
  - `cree_le`, `expire_le` (plus lue depuis la migration 574 : aucune durée de vie ; « infinity » pour les liens créés depuis le 17/12/2026,
    30 jours après leur mail avant) ;
  - `ferme_le`, `ferme_motif`.
- **`location_complement_reponse`** : les réponses EN ATTENTE, déposées par le rôle public.
  - Contenu : `demande_id`, `jeton_id`, `recu_le`, `valeurs jsonb`, `commentaire`, `ip`, `agent`.
  - Traitement : `traite_le` et `traite_resultat`, remplis par le code interne.
- **`location_complement_champ`** : l'état de chaque champ demandé.
  - Clé : `demande_id`, `cle`.
  - État : `etat`, qui vaut `demande`, `recu`, `rempli_agence`, `propose` ou `refuse`.
  - Origine : `origine` (`proprietaire` | `agence`), `rempli_le`, `rempli_par_libelle`.
  - Valeur proposée : `valeur_proposee` (une valeur du propriétaire en attente de décision).
- **`location_complement_journal`** : le journal, en ajout seul.
  - Quoi : `demande_id`, `jeton_id`, `le`, `evenement`, `resultat`, `detail jsonb`.
  - Qui : `ip`, `agent`, `auteur_id`, `auteur_libelle`.
  - Contenu : chaque ouverture, chaque envoi, chaque refus, chaque mail et chaque geste d'un collaborateur.

Le journal est protégé par un déclencheur : ni UPDATE ni DELETE.

### 4.1 Le rôle PostgreSQL dédié `svav_complement`

- **Aucun droit sur aucune table.** Il n'a que l'EXÉCUTION de trois fonctions `SECURITY DEFINER`, avec un `search_path`
  figé (`pg_catalog, pg_temp`), des noms tous qualifiés et `REVOKE ALL … FROM PUBLIC` :
  - `complement_public_lire(empreinte, pour, ip, agent)` : rate-limit, journal de la lecture (`ouverture`, `lecture_envoi`,
    `lecture_arret`), puis rend SEULEMENT l'instantané public (adresse, prénom, nom) et la liste des clés demandées, si le
    jeton est valide. Sinon il rend « invalide », sans cause.
  - `complement_public_deposer(empreinte, sorte, valeurs, commentaire, ip, agent)` : revérifie le jeton (verrouillé) et que
    chaque clé reçue figure dans la demande. Il INSÈRE ensuite la réponse en attente (`sorte` = `reponse`, ou `arret` pour
    « Ne plus recevoir ces rappels »), ferme le jeton et journalise.
  - `complement_public_journaliser(empreinte, evenement, resultat, ip, agent)` : trace d'un refus décidé avant la base (CSRF,
    robot, forme, taille, champ, valeur), avec des mots d'une liste fermée.
- La limite de débit (`complement_public_trop`, interne) autorise 60 requêtes par IP en 10 minutes et 100 par jeton en une
  heure. Au-delà, la page est neutre et **plus rien n'est écrit au journal**.
  - Sans IP de confiance (le « seau commun »), seule la limite par jeton s'applique.
  - Les traces anonymes (lien inconnu ou mal formé) sont purgées après 90 jours.
- PostgreSQL accorde par défaut à PUBLIC le droit de créer des tables TEMPORAIRES : elles sont propres à la session et ne
  donnent accès à aucune donnée. Les fonctions placent `pg_temp` en dernier et qualifient chaque nom : aucune table temporaire
  ne peut s'y substituer.
- Le rôle ne peut donc ni lister les demandes, ni lire une autre table, ni écrire ailleurs. Il ne peut même pas lire
  `location_complement_demande` directement.
- Il se connecte par sa propre URL (`DATABASE_URL_COMPLEMENT`), sur une connexion séparée du reste de l'application. **Sans
  cette URL, ou si le rôle n'existe pas, la page publique est neutre et l'envoi d'une demande est refusé** : jamais de repli
  sur la connexion normale.
- En production, la migration crée le rôle si l'utilisateur de l'application en a le droit (`CREATEROLE`). Sinon, elle le dit
  et l'administrateur le crée une fois (§ 9).
- Les seules choses lisibles par tous les rôles (PUBLIC) dans la base sont les vues de métadonnées de PostGIS
  (`geometry_columns`, `geography_columns`, `raster_columns`, `raster_overviews`, `spatial_ref_sys`). Elles ne contiennent
  aucune donnée métier, et l'épreuve du lot 1 les liste nommément.

---

## 5. Modèle de menaces et parades

| # | Menace | Parade |
|---|---|---|
| M1 | Deviner un jeton | 256 bits aléatoires (`crypto.randomBytes(32)`, base64url, 43 caractères). Format vérifié avant tout accès. Limite de débit par IP et par jeton. Journal. |
| M2 | Vol de la base → jetons | Seule l'empreinte SHA-256 est stockée ; le jeton en clair n'existe que dans le mail. |
| M3 | Fuite du jeton par le Referer, le cache ou un moteur de recherche | `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, et aucune ressource externe (CSP). |
| M4 | Lecture de nos données par la page | La page n'affiche que l'instantané (adresse, prénom, nom) et des champs VIDES. Le rôle public ne peut rien lire d'autre (droits en base). Une épreuve vérifie qu'aucune autre valeur de la base n'apparaît dans le HTML. |
| M5 | Écriture dans nos tables par la page | Le rôle public ne peut qu'INSÉRER une réponse en attente, par une fonction. Le recopiage dans la fiche est fait par le code interne, et seulement pour les champs demandés encore vides. |
| M6 | Champ non demandé, ou appartenant à un autre bien ou à un autre propriétaire | Liste blanche : seules les clés de la demande sont acceptées. Toute autre clé fait rejeter la réponse ENTIÈRE et la journalise. Les identifiants (bien, propriétaire) ne viennent jamais du formulaire : ils sont lus de la demande. |
| M7 | Injection (script, SQL) | Requêtes paramétrées. Valeurs validées par type (liste fermée, nombre, date, e-mail, téléphone) et par taille (refus au-delà, jamais tronquées en silence). HTML échappé à l'affichage. CSP sans script. |
| M8 | Rejeu après réponse | Le jeton est fermé à la première réponse, dans la même transaction que le dépôt. Un rejeu reçoit la page neutre. |
| M9 | CSRF | Champ caché signé (HMAC-SHA-256 du jeton et de l'heure, valable 2 h), contrôle de l'en-tête `Origin` et de `Sec-Fetch-Site`. Aucun cookie de session sur la page publique. |
| M10 | Robots | Champ piège invisible : rempli, la réponse est ignorée et journalisée. Limite de débit. |
| M11 | Distinguer « inconnu » et « fermé » | Un lien inconnu ou modifié : une page unique et neutre (« Ce lien n'est plus valide. Contactez votre gestionnaire. »), avec le même code HTTP (404) et une durée minimale identique. Un lien qui a servi et une demande close ont leur page (561, 563), sans aucune donnée de la demande. Aucun lien n'expire (574) ; les liens des relances restent ouverts jusqu'à la première réponse (575). |
| M12 | Accès à l'admin depuis la page | Aucun lien vers /admin. Route hors de /admin, sans session. |
| M13 | Le mail contient des données | Le mail ne liste que les RUBRIQUES à compléter, sans aucune valeur connue. Aucun commentaire interne. La copie au collaborateur porte un lien désactivé. |
| M14 | Mails réels en recette | En recette, tous les mails partent vers a.jorel@sansvisavis.com (garde de recette existante). L'épreuve vérifie qu'aucune autre adresse n'est servie. |
| M15 | Envoi de fichier | Aucun champ fichier. Les requêtes `multipart/form-data` sont refusées, et la taille du corps est bornée (32 Ko). |
| M16 | Clickjacking | `frame-ancestors 'none'` et `X-Frame-Options: DENY`. |

---

## 6. Les règles de traitement

### 6.1 Le jeton

- Il est valide si toutes ces conditions sont vraies :
  - il n'est pas fermé (un lien « remplacé » d'avant la 575 compte comme ouvert tant qu'aucune réponse n'est arrivée depuis) ;
  - la demande est `en_attente` ou `retour_partiel` (ou arrêtée par le propriétaire lui-même : « Ne plus recevoir ces rappels »).
- **Il n'a aucune durée de vie** (Arno, 17/12/2026 : « il ne faudrait pas de durée limite de vie du lien » ; migration 574). Jusque-là, il
  expirait 30 jours après son mail (`expire_le`, plus lue).
- Il se ferme (détail, geste par geste : § 3.2) :
  - à la première réponse, par lui ou par un autre lien de la même demande ;
  - si la demande est arrêtée (mail rejeté), classée ou complétée (y compris quand l'agence a tout rempli elle-même).
- Le jeton en clair n'étant jamais gardé, **chaque relance porte un NOUVEAU lien** ; les liens des mails précédents **restent ouverts**
  (Arno, 17/12/2026, migration 575 ; jusque-là, l'ancien se fermait, « remplacé »). La première réponse ferme **tous** les liens encore
  ouverts dans la même transaction, la demande verrouillée : un ancien mail ne permet jamais un second envoi.
- Une relance ne demande que ce qui manque encore : la liste des clés de la demande est réduite à ce qui est vide en base.

### 6.2 Le recopiage d'une réponse

- **Champs du bien** (surface, copropriété, DPE…) : seuls les champs **demandés** et **encore vides** dans la fiche sont recopiés.
  L'écriture est conditionnelle : `UPDATE … WHERE col IS NULL`.
- Un champ du bien rempli par l'agence entre-temps garde la valeur de l'agence. Celle du propriétaire devient « valeur proposée par le
  propriétaire », à accepter ou à refuser.
- **Coordonnées du propriétaire** (prénom, adresse de résidence, téléphone, e-mail) : **jamais recopiées directement** (décision
  d'Arno du 05/12/2026). Elles arrivent toujours en « valeur proposée par le propriétaire ».
  - Elles s'acceptent ou se refusent en un clic, dans le suivi et sur la fiche du bien.
  - Accepter un téléphone ou un e-mail l'**ajoute** à la fiche, jamais à la place.
- Chaque valeur garde son origine (agence / propriétaire, date) dans `location_complement_champ`. Le journal de la fiche du bien
  reçoit une ligne par recopiage.
- **Classement** :
  - le propriétaire a répondu à tout ce qui était demandé (recopié, ou proposé à valider) → « Retour complet » ;
  - sinon → « Retour partiel ».
  - Les valeurs proposées restent « à valider » jusqu'à la décision.

### 6.3 Les commentaires

- Ce que l'agence a écrit n'est JAMAIS envoyé : ni dans le mail, ni dans la page.
- Ce que le propriétaire écrit est rangé **à part** (`location_complement_commentaire`), avec l'auteur `proprietaire` **posé par le
  code** et sa date. Il n'est jamais mêlé au commentaire interne du bien. La table est en ajout seul.
- L'écran l'affiche avec un badge « Propriétaire » produit par le code, **jamais déduit du texte**. Un texte qui imite
  « — Ajouté par l'agence — » reste affiché comme écrit par le propriétaire, tel quel.

### 6.4 Les relances

- Elles sont envoyées par la minuterie du serveur (`minuteriePrevisite.ts`, la même que les relances des suivis : une passe toutes
  les 5 minutes, jamais deux à la fois, jamais sous les tests), uniquement :
  - entre 9 h et 19 h, heure de Paris ;
  - jamais le dimanche ;
  - quand `prochaine_relance_le` est passée ;
  - tant que le nombre maximum n'est pas atteint.
- Elles s'arrêtent dès que le propriétaire a renvoyé au moins une information.
- Une erreur d'envoi (adresse rejetée) arrête les relances (état `arretee`, motif `mail_en_erreur`) et prévient le
  collaborateur.
- ⚠️ « Adresse rejetée » = refus AU MOMENT de l'envoi (l'API Gmail refuse le message). Un rejet différé (le serveur du
  destinataire renvoie un avis de non-remise quelques minutes plus tard) n'est pas détecté en v1.
- La passe pose un verrou consultatif dans sa transaction : deux passes ne relancent jamais la même demande.

---

## 7. Les mails

- **🔴 La salutation (Arno, 05/12/2026)** — premier envoi, rappels, accusé de réception et page sécurisée : la civilité et le nom tel qu'il est
  enregistré sur la fiche. « Bonjour Monsieur Bercier, » / « Bonjour Madame Bercier, » ; société ou personne morale (Sté, SCI, SARL…) :
  « Bonjour Madame, Monsieur, » ; couple (« Mme et M. ») : « Bonjour Madame, Monsieur Bercier, ». Plus jamais « Bonjour, » seul vers un
  particulier : une nouvelle demande exige la civilité (modale et serveur, `MOTIF_CIVILITE_MANQUANTE`).
- **🔴🔴 La copie gardée dans l'historique du bien (Arno, 17/12/2026)** : le lien personnel (le formulaire et l'arrêt des rappels : le jeton en
  clair) y est remplacé par « [lien personnel masqué] » (`masquerLiensPersonnels`, `garderMailComplement`) ; le mail réellement envoyé garde le
  vrai lien. Les copies enregistrées avant le 17/12/2026 ne sont pas réécrites (on ne réécrit jamais l'historique).
- **Expéditeur** : gestion@criterimmo.fr, nom affiché « Gestion », avec la même signature que les mails existants du service gestion
  (`signatureHtmlDeGestion`). L'envoi passe par l'API Gmail (`transportParDefaut`, `avecVerrouTest`), et chaque mail est
  journalisé dans `location_complement_journal`.
- **Recette, essai réel (05/12/2026)** : `RECETTE_CLIENT_ESSAI` (arnaud.jorel@gmail.com) est la seconde et dernière adresse autorisée. La liste blanche (a.jorel@sansvisavis.com, arnaud.jorel@gmail.com) est écrite **en dur** dans `garde.ts`, comparée exactement : une adresse presque identique est interceptée.
  - Un mail adressé à elle seule part tel quel, sans aucun préfixe, avec une ligne discrète « Envoi de recette » en bas.
  - Tout autre mail (copies, notifications, gestion@) va à a.jorel@sansvisavis.com, préfixé.
- **Recette** : tout mail de ce module est redirigé vers l'adresse de `RECETTE_ENVOI_REEL_VERS` (a.jorel@sansvisavis.com). Les
  destinataires d'origine sont rappelés dans l'objet (« [RECETTE → …] »). Sans cette variable, le mail est simulé. Le garde de
  recette existant (`fetchSortant`) refuse de toute façon tout envoi réel vers une autre adresse.
- **Au propriétaire** :
  - il rappelle l'adresse du bien et liste les rubriques à compléter, sans aucune valeur ;
  - il porte le bouton vers la page sécurisée et le message personnel facultatif ;
  - il contient le lien « Ne plus recevoir ces rappels ».
- **Copie au collaborateur** : un rendu identique, mais le lien est désactivé, sous un bandeau « Copie pour contrôle — lien
  désactivé ».
- **Accusé de réception** au propriétaire après sa réponse, sans les valeurs.
- **Notification** au collaborateur, avec copie à gestion@criterimmo.fr : réponse complète ou partielle, informations encore
  manquantes, lien vers la ligne du suivi.

---

## 8. L'outil de suivi

Le suivi « Compléments propriétaires » se trouve dans la tuile Location.

- **Compteurs** :
  - sollicités au total ;
  - en attente ;
  - retour partiel ;
  - retour complet ;
  - arrêtée ;
  - classée manuellement.
- **Recherche** par propriétaire, bien, adresse ou e-mail.
- **Ligne dépliée** : les informations demandées et leur état, puis l'historique (envoi, relances, ouvertures, réponses).
- **Actions** :
  - compléter un champ ;
  - accepter ou refuser une valeur proposée ;
  - modifier les informations demandées ou le rythme ;
  - arrêter les relances ;
  - relancer maintenant ;
  - classer avec un motif.

Chaque action est journalisée avec son auteur.

**Présentation (05/12/2026).** La ligne dépliée commence par l'en-tête de la demande et une **barre d'actions** : relancer, tout prendre
en compte, rubriques demandées, rythme, historique, arrêter, classer.

Vient ensuite un **tableau de synthèse** en quatre cartes teintées : « Coordonnées du propriétaire », « Le bien », « Copropriété »,
« Caractéristiques ». Chaque ligne donne la rubrique, son état et sa valeur. Les états :
- Demandé : gris ;
- Reçu du propriétaire : rouge, icône ✉ ;
- Proposé — à valider : rouge, avec Accepter / Refuser ;
- Complété par l'agence : vert ;
- Refusé : barré.

« Compléter » ouvre la saisie sur place, avec Enregistrer / Annuler. Le commentaire du propriétaire a son encadré, avec le badge
« Propriétaire ».

**Valeur du propriétaire en rouge.** Une valeur reçue s'affiche en ROUGE, avec l'icône ✉ et « Fourni par le propriétaire le
jj/mm/aaaa », jusqu'au « Pris en compte » d'un collaborateur.
- Le « Pris en compte » se fait sur la valeur, ou pour toute la demande. Il est possible dans le suivi, sur la fiche du bien (bloc du
  haut et champ concerné) ; il est journalisé avec son auteur.
- Ensuite, la valeur reprend sa couleur normale, avec une mention discrète « Propriétaire ».
- La pastille du raccourci compte aussi ces demandes.

Il y a aussi un **raccourci** sur l'accueil de la Location (ligne de raccourcis, à droite).
- Il apparaît seulement s'il y a au moins une demande à traiter : en attente, retour partiel, ou avec une valeur proposée à valider.
- Sa pastille porte ce nombre.
- Les autres raccourcis de cette ligne suivent la même règle : chacun ne s'affiche qu'avec au moins une ligne à traiter.

---

## 9. Mise en service (pour Arno)

1. La migration 553 crée les tables et les fonctions. Elle crée aussi le rôle `svav_complement` si l'utilisateur de la base en
   a le droit.
2. Si elle annonce « rôle absent », créer le rôle une fois en administrateur, puis relancer les droits de la migration :
   `sudo -u postgres psql -d <base> -c "CREATE ROLE svav_complement LOGIN PASSWORD '<mot de passe>'"`
3. Poser `DATABASE_URL_COMPLEMENT=postgresql://svav_complement:<mot de passe>@localhost:5432/<base>` dans le `.env` du serveur.
4. Sans les étapes 2 et 3, rien ne casse : la page publique reste neutre et l'envoi est refusé, avec un message clair.
5. Recommandations de l'audit de sécurité (05/12/2026) :
   - poser `CADENCE_ENTETE_IP`, pour que la limite par IP s'applique ;
   - masquer `/complement/*` dans les journaux d'accès de Caddy ;
   - limiter `svav_complement` à la base de production dans `pg_hba.conf`, avec mot de passe.

## Mise à jour du 05/12/2026 (Arno) — « Retour complet », arrêt des rappels confirmé, « Relances annulées par le propriétaire »

- **« Demande complétée » devient « Retour complet »** (bande, pastilles d'état, notification « Compléments reçus (retour complet) », historique). Le motif
  du classement automatique ne change pas.
- **« Ne plus recevoir ces rappels » se CONFIRME** : le lien du mail ouvre une page (même charte, même sécurité : jeton, CSP, aucune donnée de la base sauf
  la salutation et l'adresse du bien) ; rien n'est arrêté par le lien (les antivirus de messagerie ouvrent les liens). S'il manque encore des informations :
  leurs intitulés (fonction `complement_public_manquants`, rôle dédié), la phrase « Un dossier complet nous permet de gérer votre bien plus vite et plus
  sereinement. », « Compléter mon dossier maintenant » (la page de saisie) et « Confirmer l'arrêt des rappels » ; sinon ce seul bouton. L'arrêt : un POST
  avec CSRF, journalisé (date, IP). Le lien de saisie reste valable (sans échéance depuis le 17/12/2026, migration 574).
- **Côté agence** : la demande passe « Arrêtée » (motif `refus_relances`) avec la date `rappels_refuses_le` (migration 553, colonne ajoutée ; posée aussi sur les
  arrêts déjà enregistrés). Plus AUCUNE relance ne peut partir vers ce propriétaire pour cette demande (automatique, « Relancer maintenant », « Reprendre »,
  rythme rallumé, « Continuer à demander » : refusés par le serveur, la raison dite) ; les boutons sont grisés, la raison écrite. Compléter, Modifier,
  Valider, Classer définitivement restent. La notification « Rappels refusés par le propriétaire » part une fois.
- **5ᵉ catégorie « Relances annulées par le propriétaire »**, sous « Classées définitivement », séparée : les demandes arrêtées par le propriétaire, ni
  complètes ni classées ; pastille rouge « Relances arrêtées » (« Annulées par le propriétaire le … »). Une réponse ensuite → « Retour partiel » / « Retour
  complet », avec la mention « Le propriétaire avait annulé les rappels le … » ; classée → « Classées définitivement ». Elles comptent « à traiter » (pastille
  du raccourci) ; la pastille rouge « nouvelle réponse » s'y applique aussi.

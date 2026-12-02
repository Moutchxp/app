/**
 * LOT 5-FUSION — L'ÉTAT DE L'ÉCRAN, ÉCRIT DANS L'ADRESSE. Module PUR : aucun import, aucune base, aucun React.
 *
 * 🔴 POURQUOI CE FICHIER EXISTE. Avant ce lot, l'écran de gestion n'avait aucune mémoire : recharger la page ramenait
 * au poste de tri, le bouton « Précédent » du navigateur quittait le module, et un écran ne pouvait pas s'envoyer par
 * message. Trois défauts qui n'en font qu'un : ce qu'on REGARDE n'était écrit nulle part. Il l'est maintenant dans
 * l'adresse — le seul endroit qu'un navigateur sait relire, garder dans son historique et copier.
 *
 * CE QU'ELLE PORTE : quel écran (partagé, boîte en plein écran, événements en plein écran), quelle étiquette est
 * choisie dans la boîte, et quel échange est ouvert. Rien d'autre : ni le texte d'une recherche en cours, ni le
 * dépliage d'un message — l'adresse dit OÙ l'on est, pas ce qu'on est en train de taper.
 *
 * 🔴 LECTURE TOLÉRANTE, ÉCRITURE STRICTE. Une adresse arrive d'un copier-coller, d'un signet vieux de six mois ou d'une
 * faute de frappe : une valeur inconnue ne doit JAMAIS faire écran blanc, elle retombe sur le défaut. À l'inverse, ce
 * qu'on écrit est toujours la forme canonique — sans quoi deux adresses différentes désigneraient le même écran et
 * l'historique du navigateur se remplirait de doublons.
 */

/**
 * LES ÉCRANS DU MODULE. `partage` = l'écran à deux colonnes, qui reste le point d'entrée. Chaque lot en a AJOUTÉ un ;
 * aucun n'en a jamais remplacé ni modifié un autre, et chacun se referme sur l'écran partagé.
 *
 *   · `partage`, `boite`, `evenements` — lot 5-FUSION ;
 *   · `annuaire`   — lot ANNUAIRE-1, atteint par son propre bouton ;
 *   · `a_trier`    — lot RATTACHEMENT-1 : les mails sans rattachement certain ;
 *   · `historique` — lot RATTACHEMENT-2 : tout ce qui s'est dit à propos d'une cible.
 *
 * ⚠️ NE PAS CONFONDRE `a_trier` AVEC L'ÉTIQUETTE `a_classer` DE LA BOÎTE. « À classer » = quels ÉCHANGES restent à
 * poser sur une carte (flux de travail). « À trier » = quels MAILS n'ont pas de rattachement certain à un logement
 * (archivage). Deux questions différentes, deux écrans — c'est pour cela qu'on n'a pas ajouté une étiquette de plus.
 *
 * ⚠️ `historique` PORTE UNE CIBLE (`&cible=lot-282`), sans laquelle il ne désigne rien : une adresse
 * `?ecran=historique` nue rend un écran sans cible, que la vue traite comme toute valeur illisible.
 */
// LOT ANNUAIRE-SYNDICS — `syndics` : l'écran « Syndics », sous « Événements » dans la colonne de gauche.
/** 🔴 LOT GESTION-TACHES-PAGE — `taches` : la page pleine du module Tâches (même composant que l'écran partagé). */
/** 🔴 Arno (10/11/2026) — `preavis` : le module Préavis en pleine page (même composant que le bloc de la Location). */
export type Ecran = 'partage' | 'boite' | 'evenements' | 'annuaire' | 'a_trier' | 'historique' | 'syndics' | 'taches' | 'preavis' | 'coproprietes' | 'adresses_a_verifier'
  /** 🔴 Arno (23/11/2026) — « 20 % à restituer » */
  | 'vingt_pourcent'
  /** 🔴 Arno (01/12/2026, 11h34) — le suivi des entretiens, sous « 20 % à restituer ». */
  | 'entretiens'
  /** 🔴🔴 Arno (01/12/2026, 21h28) — les suivis annuels de justificatif (le moteur commun des Entretiens), sous « Entretiens ». */
  | 'assurance_locataire' | 'assurance_pno' | 'taxe_fonciere';

/**
 * Les étiquettes de la boîte. `carte` est la seule à porter un identifiant : les autres sont des vues fixes.
 *
 * ⚠️ PAS D'ÉTIQUETTE « À TRAITER » : l'état par échange n'existe pas encore en base, et une étiquette qui ne
 * s'appuierait sur rien mentirait. Elle viendra avec le lot qui crée cet état.
 */
export type SorteEtiquette =
  | 'reception' | 'a_classer' | 'envoyes' | 'sans_suite' | 'automatique' | 'corbeille'
  /** LOT 5e — les messages commencés et pas envoyés. Ils ne vivent pas dans `gestion_message` : voir `PleinEcranBoite`. */
  | 'brouillons'
  /**
   * LOT ERGO-BOITE-3 — le courrier que GMAIL a classé en spam. Ce n'est pas notre jugement : on le constate, on le
   * garde (Gmail, lui, le supprime au bout de 30 jours), et on ne le laisse entrer nulle part ailleurs. Sans la
   * migration 263, l'étiquette existe et sa liste est vide — jamais fausse.
   */
  | 'spam'
  /**
   * ══ 🔴🔴 LOT DOSSIER-A-CLASSER — LES MAILS QUI PORTENT LA PASTILLE ROUGE « À classer » ══════════════════════
   *
   * DÉCISION D'ARNO (02/10/2026) : « Le dossier “Sans événement” ne me sert à rien. Il est remplacé, à la même
   * place, par un dossier “À classer” qui affiche tous les mails portant le statut “À classer”. »
   *
   * 🔴🔴 POURQUOI UN NOM DIFFÉRENT DE `a_classer`, ET C'EST TOUT LE PIÈGE DE CE LOT. La sorte `a_classer` existe
   * depuis le lot 5-FUSION et ne désigne PAS ce que son nom dit : c'est l'étiquette du POSTE DE TRI (les échanges
   * sans événement, `gestion_fil.etat = 'a_classer'`), rebaptisée « Sans événement » à l'écran au lot
   * STATUT-PAR-MAIL précisément parce que son mot trompait. La réutiliser aurait fait pointer la même adresse vers
   * deux listes différentes, et cassé toutes les adresses déjà copiées ou mises en favori.
   *
   * ⚠️ LE MOT AFFICHÉ EST « À classer » ; la sorte, elle, dit SUR QUOI elle porte — le STATUT d'un mail, et non
   * l'état d'un échange. Mesuré le 02/10/2026 : 38 013 mails portent le statut, contre 36 690 échanges sans
   * événement. Deux questions, deux nombres, deux listes.
   */
  | 'a_classer_statut'
  | 'carte';

export interface Etiquette {
  sorte: SorteEtiquette;
  /** Renseigné UNIQUEMENT pour `carte`. Ailleurs `null` — une carte sans identifiant n'est pas une étiquette. */
  evenementId: number | null;
}

/**
 * LOT ANNUAIRE-1 — la fiche ouverte dans l'annuaire. Elle vit dans l'ADRESSE, comme l'échange ouvert et pour les
 * mêmes raisons : recharger doit ramener la fiche qu'on lisait, « Précédent » doit revenir à la précédente, et une
 * fiche doit pouvoir s'envoyer par message à un collègue.
 *
 * ⚠️ LE TEXTE TAPÉ DANS LA RECHERCHE, LUI, N'Y EST PAS — c'est la règle du fichier : l'adresse dit OÙ l'on est, pas
 * ce qu'on est en train de taper.
 */
/**
 * ══ 🔴🔴 LOT HISTORIQUES-UNE-SEULE-REGLE, POINT 6 — DEUX NUMÉROS POUR UN MÊME BIEN ════════════════════════════════
 *
 * CONSTAT D'ARNO (04/10/2026) : « DEUX NUMÉROS POUR UN MÊME BIEN (fiche=lot-336 vs cible=lot-478) : les deux
 * adresses doivent mener au même bien. Correction INVISIBLE : aucun libellé ni affichage ne change, aucun lien
 * existant ne casse. »
 *
 * ═══ 🔴🔴 CE QUE J'AI MESURÉ AVANT DE TOUCHER QUOI QUE CE SOIT ════════════════════════════════════════════════════
 *
 * Les deux adresses de son exemple mènent DÉJÀ au même bien : `fiche=lot-336` est l'identifiant INTERNE de
 * l'annuaire, `cible=lot-478` est la clé WIPPIMMO — et ce bien-là porte les deux (id 336, clé 478). Le défaut n'est
 * donc pas qu'elles divergent : c'est qu'un même bien se désigne par DEUX nombres selon l'écran, et que le nombre
 * qu'on LIT à l'écran (« lot 478 ») ne marche que dans l'une des deux.
 *
 * 🔴 ET CE NOMBRE NU EST IRRÉMÉDIABLEMENT AMBIGU. Mesuré sur les 365 lots du 04/10/2026 :
 *   · identifiants internes : 1 à 365 · clés WIPPIMMO : 2 à 516 ;
 *   · **AUCUN** lot n'a `id = clé` ;
 *   · **228** nombres sont valides dans LES DEUX espaces — et dans les **228** cas ils désignent des biens
 *     DIFFÉRENTS.
 *
 * ⚠️ UN REPLI AURAIT DONC ÉTÉ UN PIÈGE, et c'est la solution que j'ai écartée : « si l'identifiant n'existe pas,
 * essayer la clé » marche pour les clés 366 à 516 et se trompe SILENCIEUSEMENT pour les 228 autres. Un raccourci
 * qui marche la moitié du temps est pire que pas de raccourci : on finit par s'y fier.
 *
 * 🔴 D'OÙ UNE FORME QUI DIT CE QU'ELLE PORTE : `bien-478` désigne le bien par le NUMÉRO DE LOT, celui qu'on lit à
 * l'écran et celui de `cible=lot-478`. Un seul nombre marche désormais dans les deux adresses :
 *   · `?ecran=annuaire&fiche=bien-478`   → la fiche de ce bien ;
 *   · `?ecran=historique&cible=lot-478`  → son historique.
 *
 * ⚠️ `lot-<n>` NE CHANGE PAS D'UN CRAN, et c'est la condition d'Arno : tous les liens déjà posés — ceux de
 * `adresseHistoriqueDuBien`, des cartes de biens, des signets — continuent de désigner exactement le même bien.
 * On AJOUTE une porte, on n'en déplace aucune.
 */
export type SorteFiche = 'proprietaire' | 'lot' | 'locataire' | 'bien';
export interface FicheUrl { sorte: SorteFiche; id: number }

export interface EtatEcranUrl {
  ecran: Ecran;
  etiquette: Etiquette;
  /** Identifiant de l'échange ouvert, ou `null`. Vaut dans les trois écrans : on ouvre un échange de partout. */
  filOuvert: number | null;
  /**
   * ══ 🔴 LOT MESSAGE-CLIQUÉ — QUEL MESSAGE DE CET ÉCHANGE ON VENAIT LIRE ════════════════════════════════════════
   * Le message que la LIGNE cliquée représentait : le dernier reçu sous « Réception », le dernier envoyé sous
   * « Envoyés », le message trouvé dans une recherche, celui de la ligne dans l'historique. La conversation le
   * déplie et l'amène à l'écran ; les autres restent au-dessus et en dessous, repliés et cliquables.
   *
   * 🔴 POURQUOI DANS L'ADRESSE, et pas dans un état de composant. C'est la règle du fichier depuis le lot 5-FUSION :
   * ce qu'on REGARDE s'écrit dans l'adresse, seul endroit qu'un navigateur sait relire, garder dans son historique et
   * copier. Sans cela, recharger la page — ou revenir par « Précédent » — rouvrirait le fil sur son dernier message
   * et non sur celui qu'on lisait ; et un échange ne pourrait pas s'envoyer à un collègue ouvert au bon endroit.
   *
   * ⚠️ IL NE VAUT RIEN SANS `filOuvert`, et c'est vérifié aux deux bouts : ni lu ni écrit quand aucun échange n'est
   * ouvert. Un `?message=` orphelin ne désigne rien — le traîner mettrait dans l'historique deux adresses pour un
   * seul écran, exactement ce que `fiche`, `cible` et `filtre` évitent déjà.
   *
   * ⚠️ FACULTATIF À L'ÉCRITURE, comme ses voisins : une trentaine d'appels construisent déjà un état à la main, et
   * les obliger tous à écrire `messageOuvert: null` serait du bruit. `null` = « le défaut », c'est-à-dire le dernier
   * message lisible de l'échange — le comportement d'avant ce lot, mot pour mot.
   */
  messageOuvert?: number | null;
  /**
   * ══ 🔴 LOT BROUILLONS-GMAIL — LE BROUILLON QU'ON VIENT ROUVRIR ════════════════════════════════════════════════
   *
   * Un clic sur un brouillon de RÉPONSE ouvrait la conversation… sans l'éditeur, et le brouillon était introuvable
   * (constat d'Arno). Il voyage désormais dans l'adresse, comme le message visé : la conversation sait alors quel
   * brouillon rouvrir, et sous quel message le poser.
   *
   * ⚠️ IL NE VAUT RIEN SANS `filOuvert`, exactement comme `messageOuvert` : un `?brouillon=` orphelin ne désigne
   * aucune conversation, et le traîner mettrait deux adresses dans l'historique pour un seul écran.
   *
   * ⚠️ FACULTATIF À L'ÉCRITURE : la trentaine d'appels qui construisent déjà un état à la main n'ont pas à écrire
   * `brouillonOuvert: null`. `null` = « aucun brouillon à rouvrir », c'est-à-dire le comportement d'avant ce lot.
   */
  brouillonOuvert?: number | null;
  /**
   * LOT ANNUAIRE-1 — la fiche ouverte. `null` ailleurs que dans l'annuaire, et dans l'annuaire sans fiche ouverte.
   *
   * ⚠️ FACULTATIVE À L'ÉCRITURE, TOUJOURS RENSEIGNÉE À LA LECTURE. Une trentaine d'appels construisent déjà un état
   * à la main (`{ ecran: 'boite', etiquette, filOuvert: null }`) : les obliger tous à écrire `fiche: null` pour un
   * écran qui n'a pas de fiche serait du bruit, et chaque oubli deviendrait une erreur de compilation dans du code
   * qui n'a rien à voir avec l'annuaire.
   */
  fiche?: FicheUrl | null;
  /**
   * ══ 🔴🔴 LOT PICTO-PIECE-DANS-LE-DRIVE, POINT 0 — SUR QUEL BLOC DE LA FICHE ON ARRIVE ══════════════════════════
   *
   * DÉCISION D'ARNO (03/10/2026) : « oui, “Historique du bien” pose la page directement sur le bloc “Vie du bien”
   * de la fiche (paramètre d'adresse + défilement). La flèche retour reste inchangée. »
   *
   * 🔴 CE QUE CELA CHANGE, ET POURQUOI C'EST BIEN UNE DÉCISION. `Annuaire` portait jusqu'ici l'arbitrage inverse,
   * écrit noir sur blanc : « un état, et non un morceau d'adresse […] cette intention ne survit PAS à un
   * rechargement, et c'est voulu ». Il valait tant que la demande venait d'un CLIC DANS la fiche — on y était
   * déjà. Elle vient désormais d'un bouton qui s'appelle « Historique du bien » et qui est AILLEURS : la fiche
   * doit alors s'ouvrir sur ce qu'il promet, y compris après un rechargement ou un lien envoyé à un collègue.
   *
   * ⚠️ UNE VALEUR, PAS UN BOOLÉEN : `bloc=vie` nomme l'endroit. Un `?vie=1` aurait fermé la porte au prochain
   * bloc qu'on voudra viser, et obligé à un second paramètre qui dirait la même chose autrement.
   *
   * ⚠️ IL NE VAUT RIEN SANS `fiche`, comme `message` sans `fil` : un `?bloc=vie` orphelin ne désigne aucun endroit.
   * Et toute autre valeur vaut `null` — une adresse abîmée ouvre la fiche par le haut, jamais une erreur.
   */
  bloc?: 'vie' | null;
  /**
   * ══ 🔴🔴 LOT VIGNETTE-EVENEMENT, POINT 1 — SUR QUEL ÉVÉNEMENT DE LA FICHE ON ARRIVE ══════════════════════════
   *
   * DEMANDE D'ARNO (06/10/2026) : « un GROS bouton pleine largeur “Ouvrir la fiche du bien sur cet événement →”,
   * qui ouvre la fiche du bien, défile jusqu'au bloc Événements, déplie cet événement et centre sa frise sur la
   * dernière étape. »
   *
   * 🔴 DANS L'ADRESSE, ET NON DANS UN ÉTAT DE COMPOSANT — même arbitrage que `bloc`, et pour la même raison : le
   * bouton est AILLEURS que la fiche. Ce qu'il promet doit survivre à un rechargement et à un lien envoyé à un
   * collègue, sans quoi « Précédent » rouvrirait la fiche par le haut, sur rien.
   *
   * ⚠️ IL N'EST PAS EXCLUSIF DE `bloc` : l'un vise le bloc « Vie du bien », l'autre un événement du bloc
   * « Événements ». Deux endroits différents de la même fiche, et rien n'oblige à choisir entre eux ici — c'est
   * la fiche qui décide où elle se pose quand les deux sont écrits (l'événement l'emporte : il est plus précis).
   *
   * ══ 🔴🔴 LOT URGENCE-EVENEMENT, POINT 4 (CORRECTION D'ARNO DU 08/10/2026) — UN SECOND ÉCRAN ═══════════════════
   *
   * ARNO : « Double-clic sur une carte d'événement [dans l'écran partagé] → ouvre l'écran Événements en plein
   * écran, la liste défilée et CENTRÉE sur l'événement double-cliqué, cet événement mis en évidence (liseré de
   * sélection) et déplié. Le lien doit marcher aussi en le copiant dans un nouvel onglet : un paramètre dans
   * l'adresse, par exemple `&evenement=<id>`, que l'écran lit à l'ouverture. »
   *
   * 🔴 LE MÊME PARAMÈTRE, ET NON UN SECOND. `evenement=<id>` répond déjà exactement à « sur quel événement on
   * arrive » ; en inventer un deuxième (`&vise=`, `&carte=`) aurait fait deux noms pour une question, et c'est
   * toujours celui qu'on regarde le moins qui finit par mentir. La question change d'ÉCRAN, pas de nature.
   *
   * ⚠️ LA CONDITION N'EST DONC PLUS « SANS `fiche`, IL NE VAUT RIEN » : cette phrase, qui vivait ici depuis le lot
   * VIGNETTE-EVENEMENT, ne valait que pour l'annuaire, où un `?evenement=` seul ne désignait aucun endroit. Sur
   * `ecran=evenements`, il désigne une carte de LA liste, et il se suffit à lui-même. La règle d'origine tient
   * toujours là où elle a été écrite : dans l'annuaire, il reste lu et écrit UNIQUEMENT avec sa fiche.
   */
  evenementVise?: number | null;
  /**
   * ══ 🔴🔴 LOT HISTORIQUE-BIEN-3, POINT 4 — LE JETON DE RETOUR À « L'HISTORIQUE DU BIEN » ══════════════════════
   *
   * DEMANDE D'ARNO (05/10/2026) : « Le bouton RETOUR du navigateur, et un bouton “← Retour à l'historique du
   * bien” dans la conversation, ramènent EXACTEMENT au même état : même fiche, même période, mêmes parties
   * cochées, mêmes options, même texte de recherche, même position de défilement, et le mail d'où l'on est parti
   * surligné brièvement. L'état vit dans l'adresse de la page (paramètres d'URL) pour survivre au retour. »
   *
   * 🔴🔴 CE QUI VOYAGE ICI EST UN **JETON**, ET NON L'ÉTAT LUI-MÊME. C'est un écart assumé à la lettre de la
   * demande, et il a une raison que je ne peux pas taire : l'état contient les ADRESSES DES PERSONNES cochées et
   * le texte de recherche (souvent un nom). Les écrire dans une adresse les met dans l'historique du navigateur,
   * dans les journaux du serveur, et dans tout lien copié-collé — ce que ce dépôt refuse partout ailleurs. Le
   * jeton est une clé courte et anonyme ; l'état complet vit dans le `sessionStorage` de l'onglet, sous cette
   * clé. L'EXIGENCE, elle, est tenue : le retour du navigateur et le bouton de la conversation retrouvent
   * exactement le même écran, parce que l'adresse porte de quoi le retrouver.
   *
   * ⚠️ IL VAUT SUR DEUX ÉCRANS, et c'est ce qui fait le va-et-vient : sur `annuaire` il dit au bloc quel état
   * reprendre ; sur `boite` il dit à la conversation qu'elle a un historique de bien où revenir, et lequel.
   *
   * ⚠️ BORNÉ ET NETTOYÉ À LA LECTURE : seuls des caractères de clé sont retenus (lettres, chiffres, tiret), et
   * 64 au plus. Une adresse abîmée vaut `null` — l'écran s'ouvre alors tel quel, jamais en erreur.
   */
  hdb?: string | null;
  /**
   * LOT RATTACHEMENT-2 — la cible de l'historique, écrite `lot-282` / `proprio-339` / `carte-12`. `null` ailleurs que
   * dans l'écran `historique`.
   *
   * ⚠️ FACULTATIVE À L'ÉCRITURE, comme `fiche`, et pour la même raison : une trentaine d'appels construisent déjà un
   * état à la main, et les obliger tous à écrire `cible: null` pour un écran qui n'en a pas serait du bruit — chaque
   * oubli devenant une erreur de compilation dans du code sans rapport.
   *
   * ⚠️ TYPÉE `string | null` ET NON `Cible` : `ecranUrl` est un module PUR sans aucun import, c'est sa garantie depuis
   * le lot 5-FUSION. La lecture de la cible vit dans `historique.ts` (`cibleDepuisTexte`), qui en est le seul juge.
   */
  cible?: string | null;
  /**
   * ══ LOT ERGO-BOITE-3 — LE SÉLECTEUR DE « RÉCEPTION » : tous les échanges reçus, ou seulement les non lus ══════
   * `null` = tous (le défaut, et la valeur qui ne s'écrit jamais dans l'adresse). `'non-lus'` = seulement les
   * échanges portant un message reçu que JE n'ai pas ouvert.
   *
   * 🔴 POURQUOI DANS L'ADRESSE. Sans cela, un rechargement — ou le rafraîchissement automatique de 30 s, qui relit
   * la page — ramènerait la liste entière sans prévenir, alors qu'on venait de demander les non lus. Un filtre qui
   * saute tout seul est pire qu'un filtre absent : on croit voir le tout, on ne voit qu'une partie, ou l'inverse.
   *
   * ⚠️ FACULTATIF À L'ÉCRITURE, comme `fiche` et `cible`, et pour la même raison : une trentaine d'appels
   * construisent déjà un état à la main, et les obliger tous à écrire `filtre: null` serait du bruit.
   */
  filtre?: 'non-lus' | null;
  /**
   * ══ 🔴🔴 LOT FILTRES-EVENEMENTS-NEW — DANS QUEL ORDRE LES CARTES D'ÉVÉNEMENT SE RANGENT ═══════════════════════
   *
   * ARNO (08/10/2026) : « Le choix du bouton est conservé entre l'écran partagé et le plein écran (paramètre
   * d'adresse &tri=new|urgent). »
   *
   * 🔴 IL VAUT SUR LES DEUX ÉCRANS QUI PORTENT DES CARTES, et sur eux seuls : `partage` et `evenements`. C'est ce
   * qui tient la promesse « conservé entre les deux » — l'adresse change d'écran, le tri la suit.
   *
   * ⚠️ `'new'` EST LE DÉFAUT ET NE S'ÉCRIT JAMAIS (`TRI_DEFAUT`) : un défaut écrit dans l'adresse n'est plus un
   * défaut, et l'adresse nue du module doit rester l'adresse nue du module. Même règle que `filtre` et `etoile`.
   *
   * ⚠️ TYPÉ `string | null` ET NON `TriEvenement` : `ecranUrl` est un module PUR SANS AUCUN IMPORT, c'est sa
   * garantie depuis le lot 5-FUSION. C'est `triValide` (`triEvenements.ts`) qui juge, et lui seul — même partage
   * que `cible`, que ce fichier rend en texte brut.
   */
  tri?: string | null;
  /**
   * LOT FILTRE-ETOILE — ne montrer que les échanges étoilés. `false` (le défaut) ne s'écrit jamais dans l'adresse.
   *
   * 🔴 IL SE COMBINE, il ne remplace pas. Étoilés ET non lus, étoilés sous « Envoyés », étoilés dans une
   * recherche : ce sont des restrictions qui s'additionnent, comme les cases du panneau avancé.
   */
  etoile?: boolean;
  /**
   * ══ 🔴🔴 LOT EVENEMENTS-TABLEAU-DE-BORD — LE TABLEAU DE BORD EST-IL DÉPLIÉ ? ════════════════════════════════
   *
   * ARNO : « Clic sur la ligne ou ▾ → déplié ; ▴ → replié. État mémorisé dans l'URL. »
   *
   * ⚠️ REPLIÉ EST LE DÉFAUT ET NE S'ÉCRIT JAMAIS : l'adresse nue du module doit rester l'adresse nue du module.
   * Même règle que `tri`, `filtre` et `etoile`.
   */
  tb?: boolean;
  /**
   * ══ 🔴🔴 LOT EVENEMENTS-TABLEAU-DE-BORD — LE FILTRE OUVERT PAR UN CHIFFRE DU TABLEAU DE BORD ═══════════════
   *
   * ARNO : « Chaque chiffre du point a), d), e) est CLIQUABLE et applique le filtre correspondant. »
   *
   * 🔴 C'EST UNE CLÉ, PAS UN PRÉDICAT : `encours`, `urgence:urgent`, `devis-attente`… Le tableau de bord rend,
   * pour chaque clé, LA LISTE des événements qu'il a comptés (voir `IdsParFiltre`) — de sorte que le chiffre
   * et la liste qu'il ouvre ne peuvent pas diverger.
   *
   * ⚠️ TYPÉ `string | null`, ET BORNÉ À UNE FORME, pas à une liste de valeurs : `ecranUrl` est un module PUR
   * SANS AUCUN IMPORT (garantie du lot 5-FUSION). Une clé inconnue ne filtre rien et ne casse rien.
   */
  evf?: string | null;
  /**
   * ══ 🔴🔴 LOT RACCOURCI-EVENEMENTS…-ET-LIGNE-DE-FILTRES — LE TRI DE LA LIGNE, ET SON SENS ═══════════════════
   *
   * `tric` : `ouverture`, `echange` ou `urgence` — les trois tris de la ligne de filtres. `null` (le défaut) =
   * aucun, c'est-à-dire l'ordre que « New » / « Urgent » (`tri`) donnent déjà.
   *
   * ⚠️ DEUX CLÉS DISTINCTES, ET C'EST VOULU : `tri` est le couple New/Urgent, qu'Arno garde « comportement
   * actuel » ; `tric` est le tri EXPLICITE de la ligne. Les fondre aurait obligé à réécrire le premier, que la
   * demande dit expressément de ne pas toucher.
   */
  tric?: string | null;
  /** `asc` ou `desc` (défaut). Recliquer le tri actif inverse le sens. */
  sens?: string | null;
  /**
   * ══ 🔴🔴 (Arno, 02/12/2026, 01h16) LA COLONNE DE LA BOÎTE MAIL EN PLEIN ÉCRAN RESTE À GAUCHE ═══════════════════════════════════════════════════════
   *
   * ARNO : « Je veux rester sur la colonne qui s'affiche quand on ouvre la boîte mail en plein écran. Ne pas changer le menu de la colonne de gauche quand je
   * clique sur l'un des boutons, idem pour tous les boutons de la colonne. » `boite` : l'écran a été ouvert DEPUIS cette colonne, et la garde (`?col=boite`).
   * Dans l'ADRESSE, pour que le rechargement, « Précédent » et le retour depuis la fiche du bien (`?retour=`) la gardent aussi.
   *
   * ⚠️ JAMAIS SUR LA BOÎTE NI SUR L'ÉCRAN PARTAGÉ : la boîte EST cette colonne, et l'écran partagé est le mode hors plein écran — « hors mode plein écran,
   * rien ne change ». Absent (le défaut) : l'écran est exactement celui d'avant. Voir `colonneSuivante`.
   */
  col?: 'boite' | null;
}

const SORTES_FICHE: readonly SorteFiche[] = ['proprietaire', 'lot', 'locataire', 'bien'];

/**
 * 🔴🔴 POINT 6 — LES SORTES QUI S'ADRESSENT PAR LA CLÉ WIPPIMMO, et non par l'identifiant interne. Écrit ici
 * plutôt que deviné à l'écran : c'est la même liste qui choisit le paramètre de la route et le rendu de la fiche,
 * et deux listes auraient fini par ne plus dire la même chose.
 */
export const SORTES_FICHE_PAR_CLE: readonly SorteFiche[] = ['bien'];

/** 🔴 CETTE FICHE S'ADRESSE-T-ELLE PAR LA CLÉ WIPPIMMO ? PUR. */
export function ficheParCle(sorte: SorteFiche): boolean {
  return (SORTES_FICHE_PAR_CLE as readonly string[]).includes(sorte);
}

/** La fiche portée par une adresse (« lot-12 »). Valeur inconnue ⇒ aucune fiche, jamais une erreur. */
export function ficheDepuisTexte(brut: string | null): FicheUrl | null {
  if (brut === null) return null;
  const m = /^([a-z]+)-(\d+)$/.exec(brut);
  if (m === null || !(SORTES_FICHE as readonly string[]).includes(m[1])) return null;
  const id = identifiant(m[2]);
  return id === null ? null : { sorte: m[1] as SorteFiche, id };
}

/** Comment une fiche s'écrit dans l'adresse. Forme canonique, unique pour une fiche donnée. */
export function texteFiche(f: FicheUrl): string {
  return `${f.sorte}-${f.id}`;
}

/** L'étiquette d'arrivée quand on entre en plein écran depuis l'écran partagé : ce qu'il y a à faire aujourd'hui. */
export const ETIQUETTE_ARRIVEE: Etiquette = { sorte: 'a_classer', evenementId: null };
export const ETIQUETTE_RECEPTION: Etiquette = { sorte: 'reception', evenementId: null };

/** L'écran par défaut, celui d'une adresse nue : l'écran partagé, sans rien d'ouvert. */
/**
 * ══ 🔴 LOT ERGO-BOITE — CE QU'ON VOIT EN OUVRANT LE MODULE ══════════════════════════════════════════════════════
 * LA BOÎTE, SUR « RÉCEPTION ». Demande d'Arno du 27/09/2026 : c'est le courrier reçu qu'il ouvre en arrivant, pas la
 * file de tri. Jusqu'ici le module s'ouvrait sur l'écran partagé, à l'étiquette « À classer » — deux gestes avant
 * d'atteindre ce qu'on venait lire.
 *
 * ⚠️ RIEN N'EST RETIRÉ : l'écran partagé reste à un clic (« ← Écran partagé », premier élément de la colonne), avec
 * ses événements et sa file de tri. Et une adresse qui DÉSIGNE quelque chose l'emporte toujours sur ce défaut —
 * `?ecran=partage`, `?etiquette=envoyes`, `?fil=123` ouvrent exactement ce qu'ils visent (voir `lireEtatUrl`).
 */
export const ETAT_DEFAUT: EtatEcranUrl = {
  ecran: 'boite', etiquette: ETIQUETTE_RECEPTION, filOuvert: null, messageOuvert: null, brouillonOuvert: null,
  fiche: null, bloc: null, evenementVise: null, cible: null,
  filtre: null, etoile: false,
  /* 🔴 LOT FILTRES-EVENEMENTS-NEW — `null` = le défaut, c'est-à-dire « New » (`TRI_DEFAUT`). Il fait partie du
     défaut pour que `lireEtatUrl` et `ETAT_DEFAUT` restent comparables champ pour champ. */
  tri: null,
  /* 🔴 LOT HISTORIQUE-BIEN-3 — le jeton de retour fait partie du défaut, à `null` : sans cela, `lireEtatUrl`
     rendait un champ que `ETAT_DEFAUT` n'avait pas, et les deux cessaient d'être comparables. */
  hdb: null,
  /* 🔴 LOT EVENEMENTS-TABLEAU-DE-BORD — même raison, pour les deux champs du tableau de bord : replié, sans
     filtre. `lireEtatUrl` les rend toujours, donc le défaut doit les porter, sinon les deux cessent d'être
     comparables champ pour champ — et c'est cette comparaison qui décide d'empiler une entrée d'historique. */
  tb: false,
  evf: null,
  /* 🔴 LOT LIGNE-DE-FILTRES — mêmes raisons : `lireEtatUrl` les rend toujours, donc le défaut doit les porter. */
  tric: null,
  sens: null,
  /* 🔴 (Arno, 02/12/2026, 01h16) `null` : l'écran sans la colonne de la boîte — `lireEtatUrl` rend toujours ce champ, le défaut le porte aussi. */
  col: null,
};

/**
 * ══ 🔴🔴 LOT ACCUEIL-GESTION, POINT 1 — LA PREMIÈRE PAGE DU MODULE, CELLE QUE LA TUILE OUVRE ════════════════════
 *
 * DEMANDE D'ARNO (06/10/2026) : « Un clic sur “Gestion” ouvre TOUJOURS la première page du module : l'ÉCRAN
 * PARTAGÉ (boîte mail à gauche, événements à droite), quelle que soit la page du module où l'on se trouve. […]
 * Les autres chemins (Retour, liens internes, adresses directes) ne changent pas. »
 *
 * ═══ 🔴🔴 POURQUOI CE N'EST **PAS** `ETAT_DEFAUT` QU'ON CHANGE ═══════════════════════════════════════════════════
 *
 * `ETAT_DEFAUT` est ce que rend une adresse NUE, et il vaut « la boîte, sur Réception » depuis une décision
 * d'Arno du **27/09/2026** — écrite juste au-dessus, mot pour mot : « c'est le courrier reçu qu'il ouvre en
 * arrivant, pas la file de tri ». Le changer ferait basculer, du même coup, toutes les ADRESSES DIRECTES vers
 * l'écran partagé — exactement ce que la demande du 06/10 exclut en toutes lettres.
 *
 * 🔴 D'OÙ UNE DESTINATION PROPRE À LA TUILE, et elle seule. `/admin/gestion` tapé à la main ouvre toujours la
 * boîte ; la tuile « Gestion », elle, vise explicitement l'écran partagé. Les deux décisions d'Arno tiennent
 * ensemble, sans que l'une annule l'autre.
 *
 * ⚠️ L'ÉTIQUETTE EST CELLE DE L'ARRIVÉE (« À classer »), la MÊME que le bouton « ← Écran partagé » pose depuis
 * toujours : la tuile et le bouton mènent au même endroit, et non à deux variantes du même écran.
 */
export const ETAT_ACCUEIL_GESTION: EtatEcranUrl = {
  ...ETAT_DEFAUT, ecran: 'partage', etiquette: ETIQUETTE_ARRIVEE,
};

/** L'adresse complète de cette première page. Écrite ICI pour que la tuile ne la recompose pas à la main. */
export const URL_ACCUEIL_GESTION = `/admin/gestion${ecrireEtatUrl(ETAT_ACCUEIL_GESTION)}`;


const ECRANS: readonly Ecran[] = ['partage', 'boite', 'evenements', 'annuaire', 'a_trier', 'historique', 'syndics', 'taches', 'preavis', 'coproprietes', 'adresses_a_verifier', 'vingt_pourcent', 'entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere'];
const SORTES_FIXES: readonly SorteEtiquette[] = [
  'reception', 'a_classer', 'envoyes', 'sans_suite', 'automatique', 'brouillons', 'spam',
  // 🔴🔴 LOT DOSSIER-A-CLASSER — le dossier des mails qui portent la pastille rouge. Voir l'encadré de la sorte :
  //   ce n'est PAS `a_classer`, qui est le poste de tri (« Sans événement »).
  'a_classer_statut',
  // LOT 5-BOITE-3 — la corbeille est une étiquette comme les autres : elle vit dans l'adresse, donc elle se
  //   recharge, se copie et se retrouve par « Précédent ».
  'corbeille',
];

/** Deux étiquettes désignent-elles la MÊME chose ? Une carte ne se compare pas sans son identifiant. */
export function memeEtiquette(a: Etiquette, b: Etiquette): boolean {
  return a.sorte === b.sorte && a.evenementId === b.evenementId;
}

/**
 * Un identifiant lu dans une adresse. N'accepte QUE des chiffres, et refuse `0` : les identifiants de la base
 * commencent à 1, et accepter `0` ferait partir une requête dont on sait déjà qu'elle ne rendra rien.
 * `Number.MAX_SAFE_INTEGER` borne le haut — au-delà, un nombre JavaScript ne représente plus l'entier qu'on a lu.
 */
function identifiant(brut: string | null): number | null {
  if (brut === null || !/^[1-9]\d{0,15}$/.test(brut)) return null;
  const n = Number(brut);
  return Number.isSafeInteger(n) ? n : null;
}

/** L'étiquette portée par une adresse. Valeur inconnue ⇒ l'étiquette d'arrivée, jamais une erreur. */
export function etiquetteDepuisTexte(brut: string | null): Etiquette {
  if (brut === null) return ETIQUETTE_ARRIVEE;
  if ((SORTES_FIXES as readonly string[]).includes(brut)) return { sorte: brut as SorteEtiquette, evenementId: null };
  const m = /^carte-(\d+)$/.exec(brut);
  const id = m ? identifiant(m[1]) : null;
  return id === null ? ETIQUETTE_ARRIVEE : { sorte: 'carte', evenementId: id };
}

/**
 * L'ADRESSE DÉSIGNE-T-ELLE UNE ÉTIQUETTE QUI EXISTE ? PUR.
 *
 * ⚠️ `etiquetteDepuisTexte` ne peut pas répondre : elle rend « À classer » aussi bien pour `a_classer` que pour une
 * valeur absurde. Distinguer les deux est nécessaire pour savoir s'il faut appliquer un repli — voir `lireEtatUrl`.
 */
export function etiquetteReconnue(brut: string | null): boolean {
  const t = (brut ?? '').trim();
  if (t === '') return false;
  return (SORTES_FIXES as readonly string[]).includes(t) || (/^carte-(\d+)$/.test(t) && identifiant(t.slice(6)) !== null);
}

/** Comment une étiquette s'écrit dans l'adresse. Forme canonique, unique pour une étiquette donnée. */
export function texteEtiquette(e: Etiquette): string {
  return e.sorte === 'carte' ? `carte-${e.evenementId ?? 0}` : e.sorte;
}

/**
 * LIT l'état depuis la partie « ?… » d'une adresse. Accepte la chaîne avec ou sans son `?`, vide, ou absurde.
 * Ne jette JAMAIS : une adresse abîmée rend l'écran par défaut, elle ne casse pas la page.
 */
export function lireEtatUrl(recherche: string): EtatEcranUrl {
  let p: URLSearchParams;
  try {
    p = new URLSearchParams(recherche.startsWith('?') ? recherche.slice(1) : recherche);
  } catch {
    return ETAT_DEFAUT;
  }
  const brutEcran = p.get('ecran');
  // LOT MESSAGE-CLIQUÉ — le message visé n'existe QUE s'il y a un échange ouvert : un `?message=` orphelin ne
  //   désigne rien, et le garder mettrait deux adresses dans l'historique pour un seul écran.
  const filOuvert = identifiant(p.get('fil'));
  // LOT ERGO-BOITE — sans paramètre, c'est la boîte (voir `ETAT_DEFAUT`). Un `ecran=` écrit, lui, fait toujours foi.
  const ecran: Ecran = (ECRANS as readonly string[]).includes(brutEcran ?? '')
    ? (brutEcran as Ecran) : ETAT_DEFAUT.ecran;
  return {
    ecran,
    /**
     * ⚠️ L'ÉTIQUETTE PAR DÉFAUT DÉPEND DE L'ÉCRAN, et c'est le point délicat de ce lot. Dans la boîte, c'est
     * « Réception » ; sur l'écran partagé, c'est « À classer », qui est la liste qu'il montre depuis toujours.
     * Donner « Réception » à l'écran partagé changerait la liste de gauche sans que personne l'ait demandé.
     */
    /**
     * ⚠️ ABSENTE, VIDE OU ABÎMÉE : LE MÊME REPLI. `URLSearchParams.get` rend `''` et non `null` pour `?etiquette=`,
     * et `etiquetteDepuisTexte` rend « À classer » pour une valeur qu'elle ne reconnaît pas. Sans ce traitement
     * unifié, `?etiquette=` ouvrait « Réception » et `?etiquette=nimportequoi` ouvrait « À classer » — deux replis
     * différents pour la même situation : une adresse qui ne désigne rien.
     *
     * Hors de la boîte, on garde `etiquetteDepuisTexte` : l'écran partagé arrive sur sa file de tri, comme toujours.
     */
    etiquette: ecran !== 'partage' && !etiquetteReconnue(p.get('etiquette'))
      ? ETAT_DEFAUT.etiquette
      : etiquetteDepuisTexte(p.get('etiquette')),
    filOuvert,
    messageOuvert: filOuvert === null ? null : identifiant(p.get('message')),
    // LOT BROUILLONS-GMAIL — comme le message visé : lu SEULEMENT avec son échange (voir `brouillonOuvert`).
    brouillonOuvert: filOuvert === null ? null : identifiant(p.get('brouillon')),
    // La fiche ne désigne quelque chose QUE dans l'annuaire : la lire ailleurs traînerait un paramètre mort.
    fiche: ecran === 'annuaire' ? ficheDepuisTexte(p.get('fiche')) : null,
    /* 🔴🔴 LOT PICTO-PIECE-DANS-LE-DRIVE, POINT 0 — le bloc visé n'existe QUE sur une fiche de l'annuaire, et
       seule la valeur connue est retenue : voir `bloc`. */
    bloc: ecran === 'annuaire' && ficheDepuisTexte(p.get('fiche')) !== null && p.get('bloc') === 'vie'
      ? 'vie' : null,
    /* 🔴🔴 LOT VIGNETTE-EVENEMENT, POINT 1 — dans l'annuaire, l'événement visé n'existe QUE sur une fiche, et il
       est lu par `identifiant` : une adresse abîmée ouvre la fiche par le haut, jamais une erreur.
       🔴🔴 LOT URGENCE-EVENEMENT, POINT 4 — et sur `ecran=evenements` il se suffit à lui-même : il désigne une
       carte de LA liste, que l'écran centre, met en évidence et déplie. Voir l'encadré de `evenementVise`. */
    evenementVise: ecran === 'evenements'
      || (ecran === 'annuaire' && ficheDepuisTexte(p.get('fiche')) !== null)
      ? identifiant(p.get('evenement')) : null,
    /* 🔴🔴 LOT HISTORIQUE-BIEN-3 — le jeton de retour : voir l'encadré de `hdb`. Lu sur les DEUX écrans du
       va-et-vient, et nettoyé (une clé, rien d'autre) — un paramètre abîmé n'ouvre jamais une erreur. */
    hdb: (ecran === 'annuaire' || ecran === 'boite') ? jetonPropre(p.get('hdb')) : null,
    // LOT RATTACHEMENT-2 — idem pour la cible de l'historique. Elle est rendue TELLE QUELLE (bornée) : c'est
    //   `cibleDepuisTexte` dans `historique.ts` qui juge si elle désigne quelque chose, et lui seul.
    cible: ecran === 'historique' ? cibleBrute(p.get('cible')) : null,
    /**
     * Le filtre ne désigne quelque chose QUE dans la boîte, sous « Réception » : ailleurs il n'y a pas de non-lus à
     * distinguer, et le traîner mettrait dans l'historique deux adresses pour un seul écran. Toute valeur autre que
     * `non-lus` vaut « tous » — une adresse abîmée doit montrer TOUT, jamais moins.
     */
    filtre: ecran === 'boite' && p.get('filtre') === 'non-lus' ? 'non-lus' : null,
    /* 🔴🔴 LOT FILTRES-EVENEMENTS-NEW — le tri des cartes, sur les deux écrans qui en portent. Rendu TEL QUEL
       (borné à `urgent`, la seule valeur qui s'écarte du défaut) : c'est `triValide` qui juge. Une valeur
       inconnue retombe donc sur « New », jamais sur une erreur. */
    tri: (ecran === 'partage' || ecran === 'evenements') && p.get('tri') === 'urgent' ? 'urgent' : null,
    // Comme le filtre des non-lus : il ne désigne quelque chose que dans la boîte, et toute autre valeur vaut
    //   « non » — une adresse abîmée doit montrer TOUT, jamais moins.
    etoile: ecran === 'boite' && p.get('etoile') === '1',
    /* 🔴🔴 LOT EVENEMENTS-TABLEAU-DE-BORD — le tableau de bord déplié, et le filtre qu'un de ses chiffres a
       ouvert. Les deux ne désignent quelque chose QUE sur l'écran des événements ; ailleurs, ils valent « non »
       et « aucun » — une adresse abîmée doit montrer TOUT, jamais moins. */
    tb: ecran === 'evenements' && p.get('tb') === '1',
    evf: ecran === 'evenements' ? cleFiltreBrute(p.get('evf')) : null,
    /* 🔴 LOT LIGNE-DE-FILTRES — le tri explicite de la ligne et son sens, bornés à leur FORME ici ; c'est
       `lireLigne` (module pur de la ligne) qui juge des valeurs, comme `triValide` le fait pour `tri`. */
    tric: ecran === 'evenements' ? cleFiltreBrute(p.get('tric')) : null,
    sens: ecran === 'evenements' && p.get('sens') === 'asc' ? 'asc' : null,
    /* 🔴 (Arno, 02/12/2026, 01h16) la colonne de la boîte : seulement hors de la boîte et de l'écran partagé ; toute autre valeur vaut « non » */
    col: ecran !== 'boite' && ecran !== 'partage' && p.get('col') === 'boite' ? 'boite' : null,
  };
}

/**
 * La clé de filtre portée par une adresse, BORNÉE À SA FORME et sans plus d'interprétation : lettres, chiffres,
 * tiret, souligné, et un seul deux-points (`urgence:urgent`). Toute autre chose vaut `null`.
 *
 * ⚠️ ON BORNE LA FORME, PAS LA LISTE DES VALEURS : ce fichier doit rester SANS AUCUN IMPORT (lot 5-FUSION), et
 * la liste des filtres vit dans le tableau de bord. Une clé inconnue traversera donc — et ne filtrera rien,
 * parce que l'écran ne trouvera aucun ensemble à ce nom. C'est exactement le traitement de `cible`.
 */
function cleFiltreBrute(brut: string | null): string | null {
  const s = (brut ?? '').trim();
  /* ⚠️ LA VIRGULE EST ADMISE DEPUIS LE LOT LIGNE-DE-FILTRES : `evf` porte désormais une LISTE de clés
     (« clos,type:travaux,devis-attente »), parce que les filtres de la ligne se combinent. Le plafond passe
     de 40 à 160 caractères — assez pour tous les boutons allumés à la fois, et borné quand même. */
  /* 🔴🔴 (Arno, 27/11/2026, 11h01, point 2) « Le filtre est mémorisé dans l'adresse de la page comme les autres filtres » : les clés « OUVERT PAR »
     portent le n° du compte (« ouvert:u5 ») — les CHIFFRES sont admis, et le plafond passe à 400 (plusieurs collègues à la fois). Avant, la clé
     était refusée à la relecture et le filtre se perdait au rechargement. */
  return s !== '' && s.length <= 400 && /^[a-z0-9_:,-]+$/.test(s) ? s : null;
}

/**
 * La cible portée par une adresse, BORNÉE et sans plus d'interprétation. Une valeur absurde rend `null`, jamais une
 * erreur. On refuse ce qui ne peut pas être une cible — mais on ne cherche pas à savoir laquelle : ce n'est pas le
 * rôle de ce fichier, qui doit rester sans aucun import.
 */
function cibleBrute(brut: string | null): string | null {
  const s = (brut ?? '').trim();
  return s !== '' && s.length <= 70 && /^[A-Za-z0-9_.:+-]+$/.test(s) ? s : null;
}

/**
 * ÉCRIT l'état sous forme de « ?… ». Rend la chaîne VIDE pour l'écran par défaut : l'adresse nue du module doit
 * rester l'adresse nue du module, pas `?ecran=partage&etiquette=a_classer`.
 *
 * L'étiquette n'est écrite que dans l'écran de la boîte : ailleurs elle ne désigne rien, et la traîner mettrait dans
 * l'historique deux adresses distinctes pour un seul et même écran.
 */
export function ecrireEtatUrl(e: EtatEcranUrl): string {
  const p = new URLSearchParams();
  // LOT ERGO-BOITE — ON N'ÉCRIT QUE CE QUI S'ÉCARTE DU DÉFAUT, et le défaut a changé : c'est désormais la boîte sur
  //   « Réception ». L'adresse nue du module désigne donc cela, et `?ecran=partage` s'écrit maintenant en toutes
  //   lettres. Les deux tests se lisent sur `ETAT_DEFAUT` et non sur des valeurs recopiées : une seule vérité.
  if (e.ecran !== ETAT_DEFAUT.ecran) p.set('ecran', e.ecran);
  if (e.ecran === 'boite' && !memeEtiquette(e.etiquette, ETAT_DEFAUT.etiquette)) p.set('etiquette', texteEtiquette(e.etiquette));
  if (e.filOuvert !== null) p.set('fil', String(e.filOuvert));
  // LOT MESSAGE-CLIQUÉ — écrit UNIQUEMENT avec son échange, et jamais seul : voir `messageOuvert`. Ainsi le
  //   rechargement et le bouton « Précédent » rouvrent le message qu'on lisait, pas le dernier du fil.
  if (e.filOuvert !== null && e.messageOuvert != null) p.set('message', String(e.messageOuvert));
  // LOT BROUILLONS-GMAIL — le brouillon rouvert, écrit avec son échange et jamais seul.
  if (e.filOuvert !== null && e.brouillonOuvert != null) p.set('brouillon', String(e.brouillonOuvert));
  if (e.ecran === 'annuaire' && e.fiche != null) p.set('fiche', texteFiche(e.fiche));
  // 🔴 LOT PICTO-PIECE-DANS-LE-DRIVE, POINT 0 — écrit UNIQUEMENT avec sa fiche, et jamais seul : voir `bloc`.
  if (e.ecran === 'annuaire' && e.fiche != null && e.bloc === 'vie') p.set('bloc', 'vie');
  /* 🔴 LOT VIGNETTE-EVENEMENT, POINT 1 — dans l'annuaire, écrit UNIQUEMENT avec sa fiche, et jamais seul.
     🔴 LOT URGENCE-EVENEMENT, POINT 4 — sur `ecran=evenements`, écrit seul : il désigne une carte de la liste.
     Voir l'encadré de `evenementVise`. */
  if (e.evenementVise != null
    && (e.ecran === 'evenements' || (e.ecran === 'annuaire' && e.fiche != null))) {
    p.set('evenement', String(e.evenementVise));
  }
  /* 🔴 LE JETON DE RETOUR, sur les deux écrans du va-et-vient, et jamais ailleurs : voir l'encadré de `hdb`. */
  if ((e.ecran === 'annuaire' || e.ecran === 'boite') && jetonPropre(e.hdb) !== null) {
    p.set('hdb', jetonPropre(e.hdb) as string);
  }
  if (e.ecran === 'historique' && e.cible != null && e.cible !== '') p.set('cible', e.cible);
  // Seul `non-lus` s'écrit : « tous » est le défaut, et un défaut écrit dans l'adresse n'est plus un défaut.
  if (e.ecran === 'boite' && e.filtre === 'non-lus') p.set('filtre', 'non-lus');
  /* 🔴 LOT FILTRES-EVENEMENTS-NEW — seul `urgent` s'écrit : « New » est le défaut, et un défaut écrit dans
     l'adresse n'est plus un défaut. C'est la même règle que le filtre des non-lus juste au-dessus. */
  if ((e.ecran === 'partage' || e.ecran === 'evenements') && e.tri === 'urgent') p.set('tri', 'urgent');
  if (e.ecran === 'boite' && e.etoile === true) p.set('etoile', '1');
  /* 🔴🔴 LOT EVENEMENTS-TABLEAU-DE-BORD — même règle que les trois ci-dessus : seul ce qui s'écarte du défaut
     s'écrit. Replié et sans filtre, l'adresse de l'écran des événements est celle d'avant ce lot. */
  if (e.ecran === 'evenements' && e.tb === true) p.set('tb', '1');
  if (e.ecran === 'evenements' && e.evf != null && e.evf !== '') p.set('evf', e.evf);
  /* 🔴 LOT LIGNE-DE-FILTRES — même règle : seul ce qui s'écarte du défaut s'écrit. Aucun tri de ligne et sens
     décroissant, l'adresse de l'écran des événements est celle d'avant ce lot. */
  if (e.ecran === 'evenements' && e.tric != null && e.tric !== '') p.set('tric', e.tric);
  if (e.ecran === 'evenements' && e.tric != null && e.sens === 'asc') p.set('sens', 'asc');
  /* 🔴 (Arno, 02/12/2026, 01h16) la colonne de la boîte : écrite seulement là où elle désigne quelque chose (ni la boîte, ni l'écran partagé) */
  if (e.ecran !== 'boite' && e.ecran !== 'partage' && e.col === 'boite') p.set('col', 'boite');
  const s = p.toString();
  return s === '' ? '' : `?${s}`;
}

/**
 * Le courrier automatique est-il IMPOSÉ par l'étiquette, et dans quel sens ? `null` = l'interrupteur décide.
 *
 * Deux étiquettes ne laissent pas le choix, et ce n'est pas un caprice d'écran : « À classer » EST le poste de tri,
 * qui n'a jamais montré de courrier automatique — l'y laisser entrer romprait la promesse « même règle, même
 * compteur » ; « Courrier automatique » ne montre QUE ça, et l'exclure la laisserait vide par construction.
 *
 * ⚠️ Cette fonction est PURE et vit ici, pas dans `boiteRepo` : l'écran doit pouvoir décider quoi afficher sans
 * atteindre le dépôt, qui tire `pg` — et donc `dns`, que le navigateur n'a pas (incident du 24/09/2026).
 */
export function autoImposeParEtiquette(e: Etiquette): boolean | null {
  if (e.sorte === 'a_classer' || e.sorte === 'brouillons') return false;
  if (e.sorte === 'automatique') return true;
  // LOT 5-BOITE-3 — la CORBEILLE montre TOUT ce qu'elle contient, courrier automatique compris. Sans cela, un
  //   échange entièrement automatique mis à la corbeille ne serait visible NULLE PART — ni dans ses boîtes, qui
  //   l'écartent, ni ici. Une corbeille où l'on ne retrouve pas ce qu'on y a mis n'est pas une corbeille.
  if (e.sorte === 'corbeille') return true;
  return null;
}

/**
 * Deux états désignent-ils le même écran ? Sert à ne PAS empiler une entrée d'historique pour rien.
 *
 * ⚠️ LOT MESSAGE-CLIQUÉ — LE MESSAGE VISÉ ENTRE DANS LA COMPARAISON. Deux messages différents du même échange sont
 * deux endroits différents : sans cela, passer de l'un à l'autre écraserait l'entrée d'historique, et « Précédent »
 * ne ramènerait pas au message d'où l'on vient. Il n'est comparé que dans la boîte, où il existe.
 */
/**
 * ══ 🔴 UN JETON DE RETOUR, NETTOYÉ ══════════════════════════════════════════════════════════════════════════════
 *
 * Une clé opaque : lettres, chiffres et tiret, 64 caractères au plus. Tout le reste vaut `null`.
 *
 * ⚠️ POURQUOI UNE LISTE BLANCHE ET NON UNE LISTE NOIRE. Ce jeton sert de clé dans le `sessionStorage` ; une
 * valeur venue de l'adresse ne doit pas pouvoir y désigner autre chose que ce qu'on y a rangé. Filtrer ce qui
 * est PERMIS ferme la question une fois pour toutes ; filtrer ce qui est interdit la rouvre à chaque idée neuve.
 */
export function jetonPropre(v: string | null | undefined): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (t === '' || t.length > 64) return null;
  return /^[A-Za-z0-9-]+$/.test(t) ? t : null;
}

/**
 * ⚠️ `hdb` N'ENTRE PAS DANS CETTE COMPARAISON, ET C'EST VOULU (lot HISTORIQUE-BIEN-3) : le jeton ne dit pas quel
 * ÉCRAN on regarde, il dit seulement où revenir. Le compter ici aurait empilé une entrée d'historique au moment
 * où le bloc pose son jeton — et le bouton « Précédent » aurait alors ramené à la même fiche sans son état,
 * c'est-à-dire exactement ce que ce jeton existe pour éviter.
 */
/**
 * ══ 🔴🔴 (Arno, 02/12/2026, 01h16) LA COLONNE DE LA BOÎTE SUIT LE PARCOURS ═══════════════════════════════════════════════════════════════════════════
 *
 * Un écran ouvert par une entrée de la colonne la DEMANDE (`col: 'boite'`). Ensuite, d'un écran à l'autre (une fiche de l'annuaire, l'historique, un autre
 * raccourci), elle RESTE tant qu'on n'est pas revenu à la boîte ou à l'écran partagé : c'est « la même colonne à gauche ». Revenir à la boîte (une
 * étiquette, « ← Retour à la Gestion ») ou passer à l'écran partagé la retire — la boîte EST la colonne. Hors plein écran (on ne venait pas d'elle) : rien.
 * PUR.
 */
export function colonneSuivante(avant: EtatEcranUrl | null, suivant: EtatEcranUrl): 'boite' | null {
  if (suivant.ecran === 'boite' || suivant.ecran === 'partage') return null;
  if (suivant.col === 'boite') return 'boite';
  return avant !== null && avant.col === 'boite' && avant.ecran !== 'boite' && avant.ecran !== 'partage' ? 'boite' : null;
}

export function memeEtat(a: EtatEcranUrl, b: EtatEcranUrl): boolean {
  return a.ecran === b.ecran && a.filOuvert === b.filOuvert
    /* 🔴 (02/12/2026) la colonne compte : l'écran avec ou sans elle n'est pas le même endroit */
    && (a.col ?? null) === (b.col ?? null)
    && (a.filOuvert === null || (a.messageOuvert ?? null) === (b.messageOuvert ?? null))
    && (a.filOuvert === null || (a.brouillonOuvert ?? null) === (b.brouillonOuvert ?? null))
    && (a.ecran !== 'boite' || memeEtiquette(a.etiquette, b.etiquette))
    && (a.ecran !== 'annuaire' || (a.fiche?.sorte ?? null) === (b.fiche?.sorte ?? null)
      && (a.fiche?.id ?? null) === (b.fiche?.id ?? null))
    && (a.ecran !== 'historique' || (a.cible ?? null) === (b.cible ?? null))
    /**
     * 🔴🔴 LOT FILTRES-EVENEMENTS-NEW — LE TRI COMPTE, et c'est délibéré. Changer de bouton change l'ORDRE de ce
     * qu'on regarde : empiler une entrée d'historique fait que « Précédent » revient au tri d'avant, ce qu'on
     * attend d'un bouton qui réorganise la page. C'est l'inverse de `hdb`, qui ne désigne aucun écran.
     */
    && ((a.ecran !== 'partage' && a.ecran !== 'evenements') || (a.tri ?? null) === (b.tri ?? null))
    /**
     * ══ 🔴🔴 LOT FILTRE-NON-LUS-BLOQUANT — LE SÉLECTEUR « non lus » ET L'ÉTOILE COMPTENT AUSSI ═════════════════
     *
     * ARNO (09/10/2026) : « Le bouton Précédent du navigateur fonctionne (retour de non-lus vers liste
     * complète). » Il ne le pouvait pas : `filtre` et `etoile` ne figuraient pas dans cette comparaison, donc
     * passer en « non lus » était tenu pour LE MÊME état et s'écrivait en `replaceState`. Aucune entrée
     * d'historique n'était empilée — « Précédent » sautait par-dessus, jusqu'à l'écran d'avant.
     *
     * 🔴 C'EST EXACTEMENT LE RAISONNEMENT DU TRI, deux lignes plus haut, et il vaut à plus forte raison ici : le
     * tri change l'ORDRE de ce qu'on regarde, le filtre change CE QU'ON REGARDE. Si reculer doit rendre le tri
     * d'avant, il doit rendre la liste d'avant.
     *
     * ⚠️ `=== true` DES DEUX CÔTÉS : `etoile` est facultatif, et `undefined` doit valoir `false` — sans quoi un
     * état venu de l'adresse (où l'absence est la règle) et un état construit en mémoire ne se compareraient
     * jamais égaux, et chaque rendu empilerait une entrée.
     */
    && (a.ecran !== 'boite'
      || ((a.filtre ?? null) === (b.filtre ?? null) && (a.etoile === true) === (b.etoile === true)))
    /**
     * ══ 🔴🔴 LOT EVENEMENTS-TABLEAU-DE-BORD — LE FILTRE COMPTE, LE REPLI NON ════════════════════════════════
     *
     * 🔴 `evf` CHANGE CE QU'ON REGARDE — la liste passe de tous les événements à quatre. C'est le même
     * raisonnement que le tri et que le filtre des non-lus : reculer doit rendre la liste d'avant.
     *
     * ⚠️ `tb` NE COMPTE PAS, ET C'EST DÉLIBÉRÉ : déplier un panneau ne change pas l'écran qu'on regarde. Lui
     * donner une entrée d'historique ferait que « Précédent » replie le tableau de bord au lieu de ramener là
     * d'où l'on vient — exactement le défaut que `hdb` évite, et pour la même raison. Il reste dans l'adresse
     * (il s'écrit en `replaceState`), donc un rechargement le conserve : c'est ce qu'Arno demande.
     */
    && (a.ecran !== 'evenements'
      || ((a.evf ?? null) === (b.evf ?? null)
        && (a.tric ?? null) === (b.tric ?? null) && (a.sens ?? null) === (b.sens ?? null)));
}

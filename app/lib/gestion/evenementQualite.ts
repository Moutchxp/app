/**
 * MODULE « GESTION » — LOT CONTACTS-ET-EVENEMENT : DE QUOI S'AGIT-IL, ET EST-CE URGENT ? Module PUR.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 POURQUOI CE FICHIER EXISTE À PART. Ces listes et ces mots sont lus des DEUX côtés de la frontière : par le geste
 * serveur qui écrit la carte (`gestes.ts`, qui tire `pg`) ET par le bloc « Événement rattaché », qui est un
 * composant de NAVIGATEUR. Les laisser dans `gestes.ts` obligeait le navigateur à importer un module qui remonte
 * jusqu'à `pg`, donc jusqu'à `dns` — et webpack refuse alors de construire TOUTE l'application, page de connexion
 * comprise. C'est l'incident du 24/09/2026, et le garde `clientBoundary.guard.test.ts` l'a rattrapé ici même
 * pendant l'écriture de ce lot.
 *
 * ⚠️ AUCUN IMPORT, AUCUNE BASE, AUCUN React. Des constantes et quatre fonctions pures.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   ══ 🔴🔴 LOT CAPSULE-TYPE-EVENEMENT, POINT 2 — LA LISTE DES TYPES, ÉCRITE UNE SEULE FOIS ═══════════════════════

   ARNO (07/10/2026) : « Il faut UNE seule source de vérité pour la liste des types, lue par TOUS ces endroits.
   Ainsi, un type créé plus tard apparaît automatiquement partout (listes de choix, filtres, capsule) sans toucher
   au code de chaque écran. »

   ═══ CE QUI ÉTAIT RECOPIÉ, ET QUI NE L'EST PLUS ═════════════════════════════════════════════════════════════════
   La liste vivait à TROIS endroits :
     ① `CATEGORIES_EVENEMENT`, un tableau de CLÉS — juste en dessous, et il reste, mais DÉRIVÉ ;
     ② `motCategorie()`, une chaîne de `if` qui réécrivait les mêmes quatre clés pour leur donner un LIBELLÉ. Une
        clé ajoutée en ① sans ligne en ② rendait « Non précisée » — un type invisible, et personne pour le dire ;
     ③ la contrainte `gestion_evenement_categorie_chk`, en base (migration 268).

   ⇒ UNE SEULE DÉCLARATION, `TYPES_EVENEMENT`. ① et ② en SORTENT ; ③ est régénérée depuis elle par la migration
   317, et une épreuve compare le SQL de cette migration à ce tableau — c'est ce qui rend l'accord vérifiable au
   lieu d'être promis.

   ═══ AJOUTER UN TYPE PLUS TARD ══════════════════════════════════════════════════════════════════════════════════
   Une ligne ici, et une migration qui rejoue la contrainte. AUCUN écran à toucher : le formulaire de création, le
   formulaire de modification et la capsule de la carte lisent tous ce tableau. La couleur, elle, n'est même pas à
   choisir — voir `tonDuType`.
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/** Un type d'événement : sa clé (celle qui s'écrit en base) et le mot qui s'affiche. Rien d'autre à déclarer. */
export interface TypeEvenement {
  cle: string;
  mot: string;
}

/**
 * LA LISTE, ET LA SEULE. Les quatre types d'Arno, mot pour mot.
 *
 * ⚠️ UNE CLÉ NE SE RENOMME PAS : elle est écrite dans `gestion_evenement.categorie` sur les cartes existantes, et
 * dans la contrainte de la base. Changer un MOT est sans danger ; changer une CLÉ demande une migration de données.
 */
export const TYPES_EVENEMENT: readonly TypeEvenement[] = [
  { cle: 'travaux', mot: 'Travaux' },
  { cle: 'fuite_eau', mot: 'Fuite d’eau' },
  { cle: 'administratif', mot: 'Administratif' },
  { cle: 'litige', mot: 'Litige' },
];

/**
 * Les clés seules — DÉRIVÉES, et plus écrites à la main. Le nom ne change pas : une quinzaine d'appels le lisent,
 * et le renommer aurait fait un lot de renommage là où il n'y avait qu'une source à unifier.
 */
export const CATEGORIES_EVENEMENT: readonly string[] = TYPES_EVENEMENT.map((t) => t.cle);

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   ══ 🔴🔴 LOT CAPSULE-TYPE-EVENEMENT, POINT 2 — LA COULEUR D'UN TYPE, SANS LA CHOISIR ═══════════════════════════

   ARNO : « La couleur d'un nouveau type est attribuée automatiquement et de façon stable (le même type garde
   toujours la même couleur), prise dans une palette tamisée du thème. Les 4 types actuels ont chacun une couleur
   fixe et distincte. »

   🔴 ELLE NE DÉPEND QUE DE LA CLÉ, et jamais du RANG dans la liste. C'est ce qui la rend stable pour de bon :
   insérer un type au milieu ne décale la couleur de personne, et le même type gardera la sienne même si la liste
   est réordonnée, dédoublée ou vidée autour de lui. Un index de tableau aurait fait l'inverse — tout le monde
   changerait de couleur au premier ajout, et l'œil aurait dû tout réapprendre.

   🔴 SEPT TONS, ET CE NOMBRE N'EST PAS ARBITRAIRE : c'est le PLUS PETIT qui donne quatre tons DISTINCTS aux quatre
   types d'aujourd'hui (mesuré : à cinq et à six, deux types tombent sur le même). L'épreuve le vérifie, pour que
   la propriété ne tienne pas à un souvenir.

   ⚠️ UN HUITIÈME TYPE POURRAIT PARTAGER UN TON AVEC UN AUTRE, et c'est assumé : avec une palette finie, l'unicité
   ne se promet pas. Elle n'est pas nécessaire non plus — LE MOT EST TOUJOURS ÉCRIT DANS LA CAPSULE, la couleur
   n'est qu'un appui. C'est la règle de tout le module : jamais une couleur seule pour porter une information.

   ⚠️ AUCUN CODE COULEUR ICI : on rend un NOM DE TON, et la feuille de style le traduit en jetons `--color-svv-*`,
   qui portent chacun leur variante Sombre. Écrire un `#rrggbb` dans ce module l'aurait rendu faux en thème sombre.
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * ══ 🔴🔴 LOT URGENCE-EVENEMENT, POINT 1 — CE TON N'EST PLUS APPLIQUÉ À LA CAPSULE ══════════════════════════════
 *
 * ARNO (08/10/2026) : « La couleur de fond de la capsule de type ne dépend plus du type : elle traduit le degré
 * d'urgence de l'événement. » La capsule lit donc `tonUrgence`, et plus `tonDuType`.
 *
 * 🔴 LE MÉCANISME EST GARDÉ, PAS RECÂBLÉ : les sept tons, leur calcul et leurs sept règles de feuille restent en
 * place, SANS porteur. Les retirer aurait été un retrait, et Arno ne l'a pas demandé — mais il faut le dire :
 * `TONS_TYPE_EVENEMENT` et `tonDuType` ne sont plus lus par aucun écran depuis ce lot. Ils sont à supprimer d'un
 * mot d'Arno, et il a été prévenu.
 * ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

/** Les tons disponibles, dans l'ordre. Chacun a sa paire de jetons (fond pâle + texte foncé) dans `globals.css`. */
export const TONS_TYPE_EVENEMENT = [
  'vert', 'rouge', 'ambre', 'bleu', 'violet', 'sarcelle', 'rose',
] as const;

export type TonType = (typeof TONS_TYPE_EVENEMENT)[number];

/**
 * Le ton d'une clé. PUR, et totalement déterminé par la clé.
 *
 * ⚠️ LE CALCUL EST VOLONTAIREMENT BANAL (polynomial en base 31, le hachage des chaînes le plus courant) : il doit
 * être lisible et reproductible à la main, pas cryptographique. Le `>>> 0` garde l'entier NON SIGNÉ — sans lui,
 * un débordement rendrait un négatif et le modulo un index hors palette.
 */
export function tonDuType(cle: string): TonType {
  let n = 0;
  for (const c of cle) n = (Math.imul(n, 31) + (c.codePointAt(0) ?? 0)) >>> 0;
  return TONS_TYPE_EVENEMENT[n % TONS_TYPE_EVENEMENT.length];
}

/**
 * Ce que la capsule écrit quand l'événement n'a pas de type. ARNO : « Événement SANS type : la capsule est quand
 * même là, en gris neutre, avec “Type à définir”. »
 *
 * 🔴 CETTE RÈGLE EN REMPLACE UNE AUTRE, et il faut le dire : le lot CARTE-EVENEMENT-EPUREE avait tranché « pas de
 * type → rien du tout ». Arno revient dessus le 07/10/2026 : « Arno veut toujours voir l'information. » Un vide ne
 * se distingue pas d'un oubli d'affichage ; un « Type à définir » se clique.
 */
export const MOT_TYPE_A_DEFINIR = 'Type à définir';

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   ══ 🔴🔴 LOT URGENCE-EVENEMENT, POINTS 1 ET 2 — LES TROIS NIVEAUX, ÉCRITS UNE SEULE FOIS ═══════════════════════

   ARNO (08/10/2026) : « Le niveau le plus haut s'appelle “Urgent” partout (création, modification, carte, fiche,
   filtres, bulles). Une seule source pour la liste des niveaux et leurs libellés, lue par tous les écrans (même
   principe que la liste des types). »

   ═══ CE QUI ÉTAIT ÉCRIT TROIS FOIS, ET NE L'EST PLUS ════════════════════════════════════════════════════════════
     ① `URGENCES_EVENEMENT`, un tableau de CLÉS — il reste, mais DÉRIVÉ ;
     ② `motUrgence()`, une chaîne de trois `if` qui réécrivait les mêmes clés pour leur donner un libellé — le
        même défaut silencieux que `motCategorie` avant le lot CAPSULE-TYPE-EVENEMENT : un niveau ajouté en ①
        sans sa ligne en ② tombait sur « Non précisée » ;
     ③ la contrainte `gestion_evenement_urgence_chk`, en base (migration 268), régénérée depuis ce tableau par la
        migration 319 — et une épreuve compare le SQL de cette migration à ce tableau.

   ═══ 🔴 LE TON VIT ICI, À CÔTÉ DU MOT, ET C'EST LE POINT 1 ══════════════════════════════════════════════════════
   ARNO : « La couleur de fond de la capsule de type ne dépend plus du type : elle traduit le degré d'urgence de
   l'événement. Le texte affiché reste le type. » Le ton est donc une propriété du NIVEAU, déclarée avec lui — et
   non calculée comme celui d'un type (`tonDuType`), qui devait tenir pour des clés inconnues d'avance. Ici les
   niveaux sont trois, nommés, et leurs couleurs sont celles d'un feu : rien à hacher.

   ⚠️ `'critique'` N'EST PLUS UNE CLÉ : elle est devenue `'urgent'`, et la migration 319 renomme les lignes qui la
   portaient. Une page restée ouverte qui enverrait encore `'critique'` reçoit un refus qui le DIT, plutôt qu'une
   erreur de contrainte — `urgenceValide` tranche avant la base.
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/** Les trois tons d'un niveau d'urgence. Chacun a sa paire de jetons (fond pâle + texte foncé) dans la feuille. */
export const TONS_URGENCE = ['vert', 'orange', 'rouge'] as const;

export type TonUrgence = (typeof TONS_URGENCE)[number];

/** Un degré d'urgence : sa clé (celle qui s'écrit en base), le mot qui s'affiche, et son ton. */
export interface NiveauUrgence {
  cle: string;
  mot: string;
  ton: TonUrgence;
}

/**
 * LA LISTE, ET LA SEULE. Les trois niveaux d'Arno, mot pour mot.
 *
 * ⚠️ UNE CLÉ NE SE RENOMME PAS SANS MIGRATION : elle est écrite dans `gestion_evenement.urgence` sur les cartes
 * existantes, et dans la contrainte de la base. C'est exactement ce qu'a demandé le point 2 pour `critique` →
 * `urgent`, et c'est ce que fait la migration 319. Changer un MOT, lui, est sans danger.
 */
export const NIVEAUX_URGENCE: readonly NiveauUrgence[] = [
  { cle: 'normale', mot: 'Normal', ton: 'vert' },
  { cle: 'haute', mot: 'Intermédiaire', ton: 'orange' },
  { cle: 'urgent', mot: 'Urgent', ton: 'rouge' },
];

/**
 * Les clés seules — DÉRIVÉES, et plus écrites à la main. Le nom ne change pas, pour la même raison que
 * `CATEGORIES_EVENEMENT` : des appels le lisent déjà, et le renommer aurait fait un lot de renommage là où il
 * n'y avait qu'une source à unifier.
 */
export const URGENCES_EVENEMENT: readonly string[] = NIVEAUX_URGENCE.map((n) => n.cle);

/**
 * La catégorie retenue, ou `null`. PUR.
 *
 * ⚠️ ON N'INVENTE JAMAIS UNE CATÉGORIE QU'ON N'A PAS COMPRISE. Une valeur hors liste vaut « non précisé » — et la
 * contrainte de la base la refuserait de toute façon : deux gardes pour la même règle, parce qu'un garde applicatif
 * se contourne au prochain script et une contrainte non.
 */
export function categorieValide(brut: unknown): string | null {
  /* ⚠️ ON CONSULTE `TYPES_EVENEMENT`, ET NON `CATEGORIES_EVENEMENT` : cette dernière est une PHOTO prise au
     chargement du module. La différence ne se voit jamais en production, où la source est figée — elle se voit à
     l'épreuve, qui ajoute un type pour vérifier qu'il paraît partout, et c'est exactement le cas qu'on veut
     servir. Lire la source plutôt que sa copie, c'est une indirection de moins et une vérité de plus. */
  return typeof brut === 'string' && TYPES_EVENEMENT.some((t) => t.cle === brut) ? brut : null;
}

/**
 * L'urgence retenue, ou `null`. PUR.
 *
 * ⚠️ ON CONSULTE `NIVEAUX_URGENCE`, ET NON `URGENCES_EVENEMENT` : cette dernière est une PHOTO prise au
 * chargement du module. Même raison qu'à `categorieValide` — lire la source plutôt que sa copie, c'est une
 * indirection de moins et une vérité de plus, et c'est l'épreuve qui ajoute un niveau qui s'en aperçoit.
 */
export function urgenceValide(brut: unknown): string | null {
  return typeof brut === 'string' && NIVEAUX_URGENCE.some((n) => n.cle === brut) ? brut : null;
}

/**
 * Le mot d'une catégorie, tel qu'il s'affiche. PUR.
 *
 * ══ 🔴🔴 RÉÉCRIT LE 07/10/2026 — LOT CAPSULE-TYPE-EVENEMENT, POINT 2 ═══════════════════════════════════════════
 * C'ÉTAIT UNE CHAÎNE DE QUATRE `if`, c'est-à-dire la liste des types écrite une SECONDE fois. Un type ajouté au
 * tableau sans sa ligne ici tombait sur « Non précisée » : il existait en base, il passait la contrainte, le
 * `<select>` le proposait — et la carte affichait « Non précisée ». Le défaut le plus silencieux qui soit.
 *
 * ⚠️ « Non précisée » RESTE LE REPLI, et il le faut : une valeur hors liste (une vieille carte, un script) doit se
 * lire pour ce qu'elle est plutôt que de rendre une chaîne vide.
 */
export function motCategorie(c: string | null | undefined): string {
  return TYPES_EVENEMENT.find((t) => t.cle === c)?.mot ?? 'Non précisée';
}

/**
 * Le mot d'une urgence, tel qu'il s'affiche. PUR.
 *
 * ══ 🔴🔴 RÉÉCRIT LE 08/10/2026 — LOT URGENCE-EVENEMENT, POINT 2 ════════════════════════════════════════════════
 * C'ÉTAIT UNE CHAÎNE DE TROIS `if`, c'est-à-dire la liste des niveaux écrite une SECONDE fois — le défaut qu'on
 * venait de refermer sur les types. Les mots eux-mêmes changent : « Normale / Haute / Critique » devient
 * « Normal / Intermédiaire / Urgent », ce qu'Arno demande en toutes lettres.
 *
 * ⚠️ « Non précisée » RESTE LE REPLI : une valeur hors liste (une vieille carte, une base où la 319 n'est pas
 * appliquée et qui porte encore `critique`) doit se lire pour ce qu'elle est plutôt que de rendre une chaîne vide.
 */
export function motUrgence(u: string | null | undefined): string {
  return NIVEAUX_URGENCE.find((n) => n.cle === u)?.mot ?? 'Non précisée';
}

/**
 * Le TON d'une urgence, ou `null` quand l'événement n'en porte aucune. PUR.
 *
 * 🔴 `null` EST UNE RÉPONSE, ET LA PLUS FRÉQUENTE (2 événements sur 2 en base le 08/10/2026 n'ont aucun niveau) :
 * la capsule est alors GRISE NEUTRE, comme elle l'était pour « Type à définir » avant ce lot. Arno : « Événement
 * sans niveau d'urgence enregistré : capsule grise neutre. »
 *
 * ⚠️ AUCUN CODE COULEUR ICI, exactement comme pour `tonDuType` : on rend un NOM de ton, et la feuille de style le
 * traduit en jetons `--color-svv-*`, qui portent chacun leur variante Sombre.
 */
export function tonUrgence(u: string | null | undefined): TonUrgence | null {
  return NIVEAUX_URGENCE.find((n) => n.cle === u)?.ton ?? null;
}

/**
 * L'ÉVÉNEMENT EFFECTIF D'UN MAIL, tel que l'écran le reçoit. Le type vit ici, du côté PUR, pour que le composant
 * de navigateur n'ait aucune raison d'importer le dépôt qui le produit.
 */
export interface EvenementDuMail {
  evenementId: number;
  reference: string;
  objet: string;
  etat: string;
  /** `mail` = posé sur ce message seul ; `conversation` = hérité de son échange. */
  portee: 'mail' | 'conversation';
  categorie: string | null;
  urgence: string | null;
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   🔴🔴 LOT RATTACHEMENT-PONCTUEL, POINT 0 — LES DATES ET LA NOTE D'UNE CARTE NEUVE
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════

   ACCORD D'ARNO (06/10/2026), mot pour mot : « ajoute au formulaire PARTAGÉ de création d'événement les trois
   champs “date d'ouverture” (préremplie à la date du mail quand on vient d'un mail, sinon aujourd'hui), “date de
   clôture” (facultative) et “note” (facultative), dans son unique chemin d'écriture ».

   🔴 AUCUNE MIGRATION N'A ÉTÉ NÉCESSAIRE, et c'est vérifié en base avant d'écrire une ligne : `gestion_evenement`
   porte DÉJÀ `ouvert_le` (NOT NULL, défaut `now()`), `traite_le` et `note`. Ce qui manquait n'était pas la place,
   c'était le chemin : la création ne nommait aucune de ces trois colonnes.

   🔴🔴 LA CONTRAINTE DE LA BASE DICTE LA RÈGLE, ET PAS L'INVERSE :
   `gestion_evenement_traite_chk :: CHECK ((etat = 'traite') = (traite_le IS NOT NULL))`. Donner une date de
   clôture à la création veut donc dire, en base comme en français, que la carte naît CLOSE — et son état doit
   être `traite`. Écrire l'une sans l'autre serait refusé par la base ; on l'écrit donc d'un seul geste.

   ⚠️ UNE CLÔTURE AVANT L'OUVERTURE EST REFUSÉE, et ce n'est pas un détail d'ergonomie : une carte close avant
   d'être ouverte fausse tous les comptes de durée, et personne ne la retrouverait pour la corriger.
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/** Un jour civil `AAAA-MM-JJ`, ou `null` si ce n'en est pas un. PUR. */
export function jourCivil(brut: unknown): string | null {
  if (typeof brut !== 'string') return null;
  const j = brut.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(j)) return null;
  /* ⚠️ ON VÉRIFIE QUE LA DATE EXISTE, pas seulement sa forme : « 2026-02-31 » a la bonne forme et n'existe pas. */
  const d = new Date(`${j}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10) === j ? j : null;
}

/** Ce que le refus dit, quand il y en a un. Une phrase, pas un code. */
export const MOT_CLOTURE_AVANT_OUVERTURE =
  'La date de clôture ne peut pas précéder la date d’ouverture.';

export interface BornesEvenement {
  /** Le jour d'ouverture retenu, ou `null` = « laisse la base poser aujourd'hui ». */
  ouvertLe: string | null;
  /** Le jour de clôture retenu, ou `null` = la carte reste à traiter. */
  closLe: string | null;
  /** `null` = rien à redire. Sinon, la phrase à afficher, et RIEN n'est écrit. */
  refus: string | null;
}

/**
 * LES DEUX BORNES D'UNE CARTE NEUVE, VALIDÉES. PUR.
 *
 * ⚠️ UNE SAISIE ILLISIBLE VAUT « NON RENSEIGNÉE », jamais une erreur : un champ de date vidé rend `''`, et
 * refuser le geste pour cela aurait bloqué la création sur un champ facultatif.
 */
export function bornesEvenement(ouvertLeBrut: unknown, closLeBrut: unknown): BornesEvenement {
  const ouvertLe = jourCivil(ouvertLeBrut);
  const closLe = jourCivil(closLeBrut);
  if (ouvertLe !== null && closLe !== null && closLe < ouvertLe) {
    return { ouvertLe, closLe, refus: MOT_CLOTURE_AVANT_OUVERTURE };
  }
  return { ouvertLe, closLe, refus: null };
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   🔴🔴 (Arno, 10/12/2026) « CRÉER UN ÉVÉNEMENT » SANS MAIL — LA DATE DE DÉBUT. PUR.
   ════════════════════════════════════════════════════════════════════════════════════════════════════════════════

   DEMANDE : « Date de début : aujourd'hui par défaut, modifiable, refusée si dans le futur (contrôle serveur aussi). »

   🔴 CE N'EST PAS LA DATE D'OUVERTURE. Depuis la décision d'Arno du 23/10/2026 (option A), l'ouverture d'un événement
   est l'instant de sa CRÉATION et ne se saisit plus (`ouvertureEvenement.ts`). La date de début est la SECONDE date
   du même jour de décision : la « date de début de rattachement » (`gestion_evenement.rattache_depuis`, migration
   410). Pour un événement créé depuis un mail, c'est la date du mail ; « sans mail : la date de création » — et
   c'est ce défaut que le bouton laisse corriger vers le passé. Elle dit à partir de quel jour les mails du bien
   portent « Événement en cours » ; ni la carte Ouverture ni les statistiques ne la lisent.

   🔴🔴 (Arno, 10/12/2026, le soir) UN CHAMP VIDÉ EST REFUSÉ. « Concernant la date, celle qui est déjà instruite par
   défaut dans son champ est considérée comme validée par défaut, par contre ce champ peut être modifié, mais il ne doit
   jamais être vide. » CE QU'IL VALAIT AVANT (le matin du même jour) : « un champ vidé vaut aujourd'hui (le défaut) » —
   le serveur datait alors le début à la création, sans le dire. Le défaut n'a pas disparu : c'est l'ÉCRAN qui le pose,
   dans le champ, où il se lit et se corrige ; effacé, il manque, et rien n'est créé.
   ⚠️ Une valeur présente mais illisible est REFUSÉE elle aussi : la remplacer en silence par aujourd'hui daterait le
   début ailleurs que là où la personne l'a écrit. */

/** Les trois refus, en toutes lettres. */
export const MOT_DEBUT_OBLIGATOIRE = 'Indiquez la date de début.';
export const MOT_DEBUT_DANS_LE_FUTUR = 'La date de début ne peut pas être dans le futur.';
export const MOT_DEBUT_ILLISIBLE = 'La date de début n’est pas une date lisible.';

export interface DebutEvenement {
  /** Le jour de début retenu (`AAAA-MM-JJ`) ; `null` quand il n'y en a pas (champ vide ou illisible : `refus` le dit). */
  debutLe: string | null;
  /** Le même jour, SEULEMENT s'il précède la création : c'est lui qui s'écrit ; `null` = rien à écrire (la création). */
  avantLaCreation: string | null;
  /** `null` = rien à redire. Sinon, la phrase à afficher, et RIEN n'est écrit. */
  refus: string | null;
}

/** La date de début d'un événement créé sans mail, jugée contre le jour de la création (`AAAA-MM-JJ`, heure de Paris). PUR. */
export function debutEvenement(jourCreation: string, brut: unknown): DebutEvenement {
  const vide = brut === null || brut === undefined || (typeof brut === 'string' && brut.trim() === '');
  if (vide) return { debutLe: null, avantLaCreation: null, refus: MOT_DEBUT_OBLIGATOIRE };
  const jour = jourCivil(brut);
  if (jour === null) return { debutLe: null, avantLaCreation: null, refus: MOT_DEBUT_ILLISIBLE };
  if (jour > jourCreation) return { debutLe: jour, avantLaCreation: null, refus: MOT_DEBUT_DANS_LE_FUTUR };
  return { debutLe: jour, avantLaCreation: jour < jourCreation ? jour : null, refus: null };
}

/**
 * La note retenue : tronquée au plafond, ou `null`. PUR.
 *
 * ⚠️ LE PLAFOND EST NOMMÉ ET NON DEVINÉ. La colonne est un `text` sans borne ; c'est donc l'écran qui doit en
 * poser une, sans quoi un copier-coller de dix pages entrerait dans une carte et la rendrait illisible partout
 * où elle s'affiche.
 */
export const NOTE_EVENEMENT_MAX = 2000;

export function noteEvenement(brut: unknown): string | null {
  if (typeof brut !== 'string') return null;
  const n = brut.trim();
  return n === '' ? null : n.slice(0, NOTE_EVENEMENT_MAX);
}

/**
 * ══ 🔴🔴 LOT MARQUES-EVENEMENT-EN-COURS — LE MOT DE LA CAPSULE « ÉVÉNEMENT EN COURS ». PUR ══════════════════════
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * DEMANDE D'ARNO (08/10/2026) : « une capsule orange "Événement en cours" sur la première ligne de chaque mail de
 * l'événement, juste après la capsule verte "Auto" / "Classé", PARTOUT où ces lignes apparaissent : historique du
 * bien, boîte de réception et plein écran, recherche, conversation. »
 *
 * 🔴 QUATRE ÉCRANS, UN SEUL MOT, ET C'EST TOUT L'OBJET DE CETTE FONCTION. La capsule existait déjà dans
 * l'historique du bien, avec SON mot — « Événement ouvert » —, écrit en clair dans le composant. Les trois
 * nouveaux endroits l'auraient recopié, et le jour où Arno change le mot il faudrait les retrouver tous les
 * quatre. Il n'est désormais écrit qu'ici.
 *
 * ⚠️ LE MOT CHANGE, ET C'EST DEMANDÉ : « Événement ouvert » devient « Événement en cours ». C'est exactement
 * celui de la bande orange de la fiche du bien (`CartoucheEvenement`), et c'était le défaut à réparer — une même
 * chose dite de deux façons sur un même écran se lit comme deux choses.
 *
 * ⚠️ LE NOMBRE N'EST ÉCRIT QU'AU-DELÀ DE UN, exactement comme la bande : « Événement en cours 1 » se lit comme un
 * compteur qu'on devrait surveiller, « Événement en cours » comme un fait. Zéro rend `null` — aucune capsule.
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
export function motEvenementEnCours(nb: number): string | null {
  if (!Number.isFinite(nb) || nb <= 0) return null;
  return nb > 1 ? `${nb} événements en cours` : 'Événement en cours';
}

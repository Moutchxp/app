/**
 * ══ 🔴🔴 (Arno, 10/12/2026) « CRÉER UN ÉVÉNEMENT » SANS PASSER PAR UN MAIL — LES MOTS ET LE CORPS. MODULE PUR. ══════
 *
 * DEMANDE D'ARNO, mot pour mot : « que l'on puisse créer un événement via un bouton “créer un événement” et que l'on
 * ne soit pas obligé de passer par un mail pour le faire (… il faut conserver aussi cette technique actuelle) ».
 *
 * Le bouton vit sur la fiche du bien, sur la ligne de titre du bloc « Événements », à droite (Arno, 10/12/2026 : « il
 * faut placer le bouton "créer un événement" justifié à droite de la ligne [ÉVÉNEMENTS 1] » — il était au-dessus du cadre
 * « Période » de l'historique) ; il ouvre le MÊME formulaire que
 * la création depuis un mail (`ChampsEvenement`), sans mail source. Ce module ne fait que des mots et le corps de la
 * requête : l'écran place, le serveur écrit (`evenementSurLeBien.ts`, puis `gestes.ts`).
 *
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` : l'écran importe ce fichier (garde `clientBoundary.guard.test.ts`).
 */
import { corpsCreation, type EvenementACreer } from './evenementDuMail';
import { categorieValide, MOT_DEBUT_OBLIGATOIRE, urgenceValide } from './evenementQualite';

/** Le mot du bouton, et le titre de la fenêtre qu'il ouvre. */
export const MOT_CREER_UN_EVENEMENT = 'Créer un événement';

/** L'info-bulle du bouton : ce qu'il fait, et que le chemin par un mail reste. */
export const AIDE_CREER_UN_EVENEMENT =
  'Créer un événement sur ce bien sans passer par un mail. La création depuis un mail reste possible, comme avant.';

/** Sous le titre de la fenêtre : ce qui distingue cette création de celle d'un mail. */
export const MOT_EVENEMENT_SANS_MAIL = 'Événement créé directement sur ce bien, sans mail. Un mail pourra y être lié ensuite.';

/** Le libellé du champ, et sa ligne d'aide : ce que la date de début change, et ce qu'elle ne change pas. */
export const MOT_DATE_DE_DEBUT = 'Date de début';
export const AIDE_DATE_DE_DEBUT =
  'Aujourd’hui par défaut. Les mails du bien datés à partir de ce jour portent « Événement en cours ». '
  + 'La date d’ouverture reste celle de la création.';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) L'INTITULÉ : VIERGE À L'OUVERTURE, ET OBLIGATOIRE ════════════════════════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « il faut que le champ de l'intitulé soit vierge avec l'obligation de le compléter
 * pour qualifier l'événement ».
 *
 * 🔴 CES MOTS NE VALENT QUE POUR LA FENÊTRE DU BOUTON « Créer un événement » DE LA FICHE DU BIEN (création sans mail).
 * La création depuis un mail garde son titre prérempli, son texte d'aide (« Ce dont il s’agit, en une ligne ») et son
 * aperçu (« (sans titre) ») : aucun de ses trois écrans ne lit ce qui suit.
 */
/** Le texte d'aide grisé du champ « Titre », tant que rien n'y est saisi. */
export const EXEMPLE_INTITULE = 'Ex. : Fuite salle de bains, Remplacement chaudière…';
/** Le refus : sous le champ à l'écran, et dans la réponse du serveur — la MÊME phrase des deux côtés. */
export const MOT_INTITULE_OBLIGATOIRE = 'Donnez un intitulé à l’événement pour le qualifier.';
/** Dans l'aperçu, à la place du titre tant qu'il n'est pas saisi — jamais l'adresse du bien en guise de titre. */
export const MOT_INTITULE_A_SAISIR = '(intitulé à saisir)';

/**
 * L'INTITULÉ MANQUE-T-IL ? Absent, vide, ou fait d'espaces. PUR.
 *
 * C'est la règle de l'ÉCRAN (bouton inactif, phrase sous le champ). Le serveur rejuge de son côté, par la garde de la
 * création partagée (`creerEvenementSansMail`) : un navigateur qui passerait outre est refusé avec la même phrase.
 */
export function intituleManquant(titre: unknown): boolean {
  return typeof titre !== 'string' || titre.trim() === '';
}

/**
 * ══ 🔴🔴 (Arno, 10/12/2026, le soir) QUATRE CHAMPS OBLIGATOIRES : TITRE, DATE DE DÉBUT, CATÉGORIE, URGENCE ════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « Les 4 champs [Titre, Date de début, Catégorie, Urgence] doivent obligatoirement être
 * renseignés pour pouvoir valider l'événement. Concernant la date, celle qui est déjà instruite par défaut dans son champ
 * est considérée comme validée par défaut, par contre ce champ peut être modifié, mais il ne doit jamais être vide. »
 *
 * 🔴 « NON PRÉCISÉE » N'EST PAS UNE RÉPONSE : pour la catégorie et l'urgence, il faut une VRAIE valeur de la liste
 * (`categorieValide`, `urgenceValide`) — une valeur absente, vide ou inconnue manque.
 *
 * 🔴 UNE SEULE RÈGLE, LUE DES DEUX CÔTÉS : l'écran s'en sert pour tenir « Créer l'événement » inactif et écrire sous
 * chaque champ ce qui manque ; le serveur (`creerEvenementSansMail`) refuse avec les MÊMES phrases. Un navigateur qui
 * passerait outre n'obtient rien.
 *
 * 🔴 CELA NE VAUT QUE POUR LA CRÉATION SANS MAIL (le bouton de la fiche du bien). La création depuis un mail garde ses
 * champs facultatifs et son « non précisée » : aucun de ses écrans, ni sa porte d'écriture, ne lit ce qui suit.
 */
export const MOT_CATEGORIE_OBLIGATOIRE = 'Choisissez une catégorie.';
export const MOT_URGENCE_OBLIGATOIRE = 'Choisissez un niveau d’urgence.';
export { MOT_DEBUT_OBLIGATOIRE };

/** Ce qui manque, champ par champ : la phrase à écrire sous le champ, ou `null` s'il est renseigné. */
export interface ManquesEvenementSansMail {
  intitule: string | null;
  debut: string | null;
  categorie: string | null;
  urgence: string | null;
}

/** Les quatre champs, dans l'ordre où la fenêtre les montre : c'est l'ordre dans lequel on signale, et où va le curseur. */
export const CHAMPS_OBLIGATOIRES = ['intitule', 'debut', 'categorie', 'urgence'] as const;
export type ChampObligatoire = (typeof CHAMPS_OBLIGATOIRES)[number];

/** Un champ de texte laissé vide : absent, vide, ou fait d'espaces. PUR. */
function vide(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
}

/**
 * CE QUI MANQUE à une création sans mail. PUR.
 *
 * ⚠️ « MANQUER » N'EST PAS « ÊTRE REFUSÉ » : une date de début dans le futur, ou illisible, ne MANQUE pas — elle est
 * là, et c'est `debutEvenement` qui la refuse, avec sa propre phrase. Ici, seule une date VIDE manque.
 */
export function manquesEvenementSansMail(v: { objet: unknown; debutLe: unknown; categorie: unknown; urgence: unknown }): ManquesEvenementSansMail {
  return {
    intitule: intituleManquant(v.objet) ? MOT_INTITULE_OBLIGATOIRE : null,
    debut: vide(v.debutLe) ? MOT_DEBUT_OBLIGATOIRE : null,
    categorie: categorieValide(v.categorie) === null ? MOT_CATEGORIE_OBLIGATOIRE : null,
    urgence: urgenceValide(v.urgence) === null ? MOT_URGENCE_OBLIGATOIRE : null,
  };
}

/** Le premier champ qui manque, dans l'ordre de la fenêtre — c'est là que va le curseur ; `null` : rien ne manque. PUR. */
export function premierManque(m: ManquesEvenementSansMail): ChampObligatoire | null {
  return CHAMPS_OBLIGATOIRES.find((c) => m[c] !== null) ?? null;
}

/** L'adresse d'écriture et de lecture de la fenêtre. */
export const ROUTE_EVENEMENTS_DU_BIEN = '/api/admin/gestion/biens/evenements';

/**
 * LE CORPS DE `POST /biens/evenements`. PUR.
 *
 * 🔴 `nouveau` EST CELUI DE LA CRÉATION DEPUIS UN MAIL (`corpsCreation`), AUQUEL S'AJOUTE LA DATE DE DÉBUT : mêmes
 * champs, même règle pour le type et l'urgence sans la migration 268, même règle pour un choix modifié des personnes
 * concernées. Les parties ne sont PAS envoyées : le serveur les lit sur la clé du bien — une liste écrite ici n'aurait
 * aucun effet, et laisserait croire que le navigateur décide de ce à quoi l'événement est rattaché.
 */
export function corpsCreationSansMail(
  lotCle: string, v: EvenementACreer, qualifie: boolean, debutLe: string | null,
): { bien: string; nouveau: Record<string, unknown> } {
  const nouveau: Record<string, unknown> = { ...corpsCreation(v, qualifie, []).nouveau, debutLe };
  delete nouveau.parties;
  return { bien: lotCle, nouveau };
}

/** Le compte rendu, sous le bouton, après la création. PUR. */
export function motEvenementCree(reference: string | null | undefined): string {
  const r = (reference ?? '').trim();
  return `${r === '' ? 'Événement créé' : `Événement ${r} créé`} : sa frise est dans le bloc « Événements » de cette fiche.`;
}

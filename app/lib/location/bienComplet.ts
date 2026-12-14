/**
 * ══ 🔴🔴 TUILE LOCATION — LE FORMULAIRE COMPLET DU BIEN, « EN ENTONNOIR » (Arno, 17/10/2026) ═════════════════════════
 *
 * MODULE PUR (aucune base) : l'écran ET le serveur appellent les mêmes fonctions — un champ refusé ici l'est partout.
 *
 * « Obligatoires : au moins un propriétaire, l'adresse, le type de logement. Tout le reste facultatif, complétable plus
 * tard. » (Arno) — `manquesDuBien` dit ce qui manque, champ par champ ; `verifierBienComplet` refuse le reste (une
 * surface qui n'est pas un nombre, une classe DPE hors A–G…).
 * Arno, 18/10/2026 : DPE et « Entretien à prévoir » obligatoires à la création d'un logement / local (`manquesDpeEntretien`).
 * Les champs déjà connus (étage, porte, n° de lot, Carrez, extérieure, adresse) passent par `verifierChampsBien`, la
 * même vérification que la fiche du bien : une seule règle par champ.
 *
 * ══ FAMILLE DE BIEN (Arno, 17/10/2026) ══════════════════════════════════════════════════════════════════════════════════
 * « Logement » · « Local » (Local commercial / Bureaux) · « Parking nu » (Intérieur / Extérieur ; Place simple · Place
 * double · Box simple · Box double). Obligatoires PAR FAMILLE : le type de logement, le type de local, le type de parking.
 * Un parking nu n'a ni pièces, ni meublé, ni Carrez, ni annexes, ni caractéristiques complémentaires (époque, chauffage,
 * DPE). La famille n'a pas de colonne : elle EST la catégorie (logement / local / parking) — migration 376.
 */
import { codeDigicodeTropLong, majusculesBatimentOuNul, majusculesDigicodeOuNul, MAX_CODE_DIGICODE, MOTIF_CODE_DIGICODE_TROP_LONG } from './digicodeImmeuble';
import { verifierChampsBien, type ChampsBien } from './locationBien';
import { aujourdhuiParis, dateDpeFuture } from './reglagesDpe';
import { lireSurface } from '../nombres/decimal';

export const TYPES_LOGEMENT = ['appartement', 'chambre', 'studio', 'duplex', 'loft', 'maison', 'autre'] as const; // ordre d'Arno (17/10/2026)
export type TypeLogement = (typeof TYPES_LOGEMENT)[number];
export const LIBELLE_TYPE_LOGEMENT: Record<TypeLogement, string> = {
  appartement: 'Appartement', studio: 'Studio', maison: 'Maison', duplex: 'Duplex', loft: 'Loft', chambre: 'Chambre', autre: 'Autre',
};

/** Les époques de construction proposées (repères des diagnostics : 1949, 1975, 1997, 2012). Texte libre en base. */
export const EPOQUES_CONSTRUCTION = ['Avant 1949', '1949 – 1974', '1975 – 1996', '1997 – 2011', 'Depuis 2012'] as const;
export const CHAUFFAGES = ['Individuel gaz', 'Individuel électrique', 'Collectif', 'Pompe à chaleur', 'Réseau urbain', 'Autre'] as const;
export const CLASSES_DPE = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;
/** Arno, 18/10/2026 — « Non soumis » : bien dispensé de DPE (migration 382, colonne `dpe_non_soumis`). Valeur du choix envoyé. */
export const DPE_NON_SOUMIS = 'non_soumis';
export const LIBELLE_DPE_NON_SOUMIS = 'Non soumis';

/** « ID fiscal du bien » (Arno, 21/10/2026, migration 401) : les espaces sont retirés ; vide → `null`. PUR. */
export function normaliserIdFiscal(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, '');
  return t === '' ? null : t;
}
/** Un identifiant fiscal compte habituellement 12 chiffres : sinon, un avertissement NON bloquant à l'écran. PUR. */
export const AVERTISSEMENT_ID_FISCAL = 'Un identifiant fiscal compte habituellement 12 chiffres';
export function idFiscalInhabituel(v: unknown): boolean {
  const t = normaliserIdFiscal(v);
  return t !== null && !/^\d{12}$/.test(t);
}

/** « Paiement des charges » de copropriété (Arno, 21/10/2026, migration 400) : qui les règle au syndic. FACULTATIF. */
export const CHARGES_COPRO = ['proprietaire', 'agence'] as const;
export type ChargesCopro = typeof CHARGES_COPRO[number];
export const LIBELLE_CHARGES_COPRO: Record<ChargesCopro, string> = { proprietaire: 'Propriétaire', agence: 'Agence' };
/** « payées par le propriétaire » / « payées par l'agence » (encart du bien, mail). PUR. */
export const PAYEES_PAR: Record<ChargesCopro, string> = { proprietaire: 'payées par le propriétaire', agence: 'payées par l’agence' };

export const FAMILLES = ['logement', 'local', 'parking'] as const;
export type Famille = (typeof FAMILLES)[number];
/** Le mot du gros bouton. */
export const LIBELLE_FAMILLE: Record<Famille, string> = { logement: 'Logement', local: 'Local', parking: 'Parking nu' };
/** Le nom de la chose, pour adapter les titres et les phrases (« Le local », « à l'adresse du parking »…). */
export const NOM_FAMILLE: Record<Famille, string> = { logement: 'logement', local: 'local', parking: 'parking' };

export const TYPES_LOCAL = ['commercial', 'bureaux'] as const;
export type TypeLocal = (typeof TYPES_LOCAL)[number];
export const LIBELLE_TYPE_LOCAL: Record<TypeLocal, string> = { commercial: 'Local commercial', bureaux: 'Bureaux' };

export const SITUATIONS_PARKING = ['interieur', 'exterieur'] as const;
export type SituationParking = (typeof SITUATIONS_PARKING)[number];
export const LIBELLE_SITUATION_PARKING: Record<SituationParking, string> = { interieur: 'Intérieur', exterieur: 'Extérieur' };

export const TYPES_PARKING = ['place_simple', 'place_double', 'box_simple', 'box_double'] as const;
export type TypeParking = (typeof TYPES_PARKING)[number];
export const LIBELLE_TYPE_PARKING: Record<TypeParking, string> = {
  place_simple: 'Place simple', place_double: 'Place double', box_simple: 'Box simple', box_double: 'Box double',
};

/** La famille d'un bien existant, DÉDUITE de sa catégorie (rien n'est écrit) ; `null` pour une annexe (cave, autre). PUR. */
export function familleDeCategorie(categorie: string | null | undefined): Famille | null {
  if (categorie === 'logement') return 'logement';
  if (categorie === 'local') return 'local';
  if (categorie === 'parking' || categorie === 'box') return 'parking';
  return null;
}

/**
 * 🔴 Arno (24/10/2026) — UN LOT EST UN PARKING si sa catégorie est « parking » ou « box » ; OU, quand la catégorie est VIDE (lots
 * importés de WIPPIMMO), si son type, sa nature ou son libellé contient « parking », « garage », « box » ou « stationnement » —
 * majuscules et accents ignorés. Une autre catégorie (logement, local, cave…) n'est jamais un parking. LA règle du suivi commercial
 * (prime, « Type de bien », contrôle du serveur — voir `sqlLotParking`). PUR.
 */
export const MOTS_LOT_PARKING = /parking|garage|box|stationnement/;
const sansAccents = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function estLotParking(l: { categorie?: string | null; type?: string | null; libelle?: string | null; nature?: string | null; typeBien?: string | null }): boolean {
  if (l.categorie === 'parking' || l.categorie === 'box') return true;
  if (l.categorie !== null && l.categorie !== undefined && l.categorie.trim() !== '') return false;
  return MOTS_LOT_PARKING.test(sansAccents([l.type, l.libelle, l.nature, l.typeBien].filter((x) => x).join(' ')));
}
/** La famille d'un lot : celle de sa catégorie ; catégorie vide → « parking » si `estLotParking`, sinon inconnue. PUR. */
export function familleDuLot(l: { categorie?: string | null; nature?: string | null; typeBien?: string | null }): Famille | null {
  return familleDeCategorie(l.categorie) ?? (estLotParking(l) ? 'parking' : null);
}

/**
 * 🔴🔴 (Arno, 14/12/2026) « il me dit systématiquement que les informations sont complètes alors qu'il s'agit d'anciens dossiers » — LA FAMILLE D'UN BIEN
 * POUR LE COMPLÉMENT PROPRIÉTAIRE, quel que soit son mode de création : celle de `familleDuLot` (catégorie, ou parking reconnu), sinon celle que dit
 * l'IMPORT WIPPIMMO (catégorie vide) par sa nature et son type : « Local commercial », « Bureaux »… → local ; « Appartement », « Appartement meublé »,
 * « Maison », « Studio », « Type 3 »… → logement. Une autre catégorie posée (cave…) n'a pas de famille. PUR.
 * ⚠️ RÉSERVÉE AU COMPLÉMENT : `familleDuLot` reste la règle du suivi commercial (prime, « Type de bien »), inchangée.
 */
export const MOTS_LOT_LOCAL = /local|commerc|bureau|boutique|atelier|entrepot/;
export const MOTS_LOT_LOGEMENT = /appartement|maison|studio|duplex|loft|chambre|pavillon|\btype \d|\b[tf]\d\b/;
export function familleDuLotOuImport(l: { categorie?: string | null; nature?: string | null; typeBien?: string | null }): Famille | null {
  const f = familleDuLot(l);
  if (f !== null) return f;
  if ((l.categorie ?? '').trim() !== '') return null;
  const t = sansAccents([l.nature, l.typeBien].filter((x) => (x ?? '').trim() !== '').join(' '));
  return MOTS_LOT_LOCAL.test(t) ? 'local' : MOTS_LOT_LOGEMENT.test(t) ? 'logement' : null;
}
/**
 * La même règle en SQL (alias du lot `l`) : catégorie parking/box, ou catégorie vide et nature/type qui contient l'un des mots —
 * minuscules, accents retirés par `translate` (les mots cherchés n'en ont pas).
 */
export const sqlLotParking = (l: string): string =>
  `(${l}.categorie IN ('parking', 'box') OR (coalesce(btrim(${l}.categorie), '') = '' AND translate(lower(concat_ws(' ', ${l}.nature, ${l}.type_bien)), 'àâäáãéèêëíîïóôöõúùûüçñ', 'aaaaaeeeeiiiioooouuuucn') ~ '(parking|garage|box|stationnement)'))`;

const dans = <T extends string>(liste: readonly T[], v: unknown): T | null =>
  (typeof v === 'string' && (liste as readonly string[]).includes(v) ? v as T : null);
const ouiNon = (v: unknown): boolean | null => (v === true || v === 'oui' ? true : v === false || v === 'non' ? false : null);

export interface ChampsBienComplet extends ChampsBien, ComplementsBien {}

/** Les champs ajoutés par la migration 374 : tous facultatifs (le type n'est exigé qu'à la création). */
export interface ComplementsBien {
  batiment: string | null;
  escalier: string | null;
  typeLogement: TypeLogement | null;
  nombrePieces: number | null;
  meuble: boolean | null;
  surfaceHabitableM2: number | null;
  syndicId: number | null;
  epoqueConstruction: string | null;
  chauffage: string | null;
  dpeClasse: string | null;
  dpeDate: string | null;
  /** Arno, 18/10/2026 (migration 382) — bien dispensé de DPE : ni classe ni date. */
  dpeNonSoumis?: boolean | null;
  commentaire: string | null;
  // ── migration 376 ──
  typeLocal: TypeLocal | null;
  parkingSituation: SituationParking | null;
  parkingType: TypeParking | null;
  /** Surface d'un parking nu (facultative). */
  surfaceM2: number | null;
  ascenseur: boolean | null;
  digicode: boolean | null;
  digicodeCode: string | null;
  /** « À droite en sortant de l'ascenseur, deuxième porte à gauche ». */
  precisionAcces: string | null;
  // ── migration 378 (Arno, 18/10/2026) ──
  /** Assurance PNO (propriétaire non occupant) : oui / non / non renseigné. */
  assurancePno?: boolean | null;
  /** Sa date anniversaire (« AAAA-MM-JJ »), seulement si assurance PNO = oui ; lue par la future relance. */
  pnoDateAnniversaire?: string | null;
  // ── migration 538 (Arno, 01/12/2026, 22h52) — le suivi « Assurance PNO » et le suivi « Taxe foncière » ──
  /** La périodicité de l'attestation PNO (mois, 1 à 120) ; `null` = 12 ; seulement si assurance PNO = oui. */
  pnoPeriodiciteMois?: number | null;
  /** La date anniversaire de la demande de l'avis de taxe foncière (« AAAA-MM-JJ ») ; `null` = à renseigner. */
  tfDateAnniversaire?: string | null;
  /** Sa périodicité (mois, 1 à 120) ; `null` = 12. */
  tfPeriodiciteMois?: number | null;
  // ── migration 400 (Arno, 21/10/2026) ──
  /** Qui règle les charges de copropriété au syndic : propriétaire / agence ; `null` = non renseigné (facultatif). */
  chargesCopro?: ChargesCopro | null;
  // ── migration 401 (Arno, 21/10/2026) ──
  /** Identifiant fiscal du local (avis de taxe foncière), espaces retirés ; `null` = non renseigné (facultatif). Bien principal seulement. */
  idFiscal?: string | null;
  // ── migration 461 (Arno, 06/11/2026) ──
  /** Le bien est-il dans un immeuble en copropriété : oui / non / `null` = non renseigné. SAISI, jamais déduit (type, adresse). */
  copropriete?: boolean | null;
}

/** Une annexe saisie : ses champs, ses options de parking, et « même adresse » / « autre adresse ». */
export interface AnnexeSaisie extends ChampsBien {
  parkingSituation: SituationParking | null;
  parkingType: TypeParking | null;
  /** Vrai : l'annexe est à une AUTRE adresse (la sienne) ; faux : elle hérite de celle du logement / local. */
  autreAdresse: boolean;
  /** Le nom d'une annexe « Autre » (Cellier, Grenier, Local vélo) — obligatoire pour elle, son titre (migration 378). */
  nomAnnexe: string | null;
  /** Arno, 18/10/2026 (migration 379) — l'annotation libre de l'annexe, et « Détachée » (louable séparément). */
  annotation?: string | null;
  detachee?: boolean;
}

/** Le titre d'une annexe : son nom pour une annexe « Autre » qui en a un, sinon le libellé de sa catégorie. PUR. */
export function titreAnnexe(a: { categorie: string; nomAnnexe?: string | null }, libelleCategorie: string): string {
  const nom = (a.nomAnnexe ?? '').trim();
  return a.categorie === 'autre' && nom !== '' ? nom : libelleCategorie;
}

/** Le nom d'une annexe « Autre » est obligatoire (Arno, 18/10/2026). `null` = valide. PUR. */
export function refusNomAnnexe(categorie: unknown, nom: unknown): string | null {
  return categorie === 'autre' && (typeof nom !== 'string' || nom.trim() === '') ? 'le nom de l’annexe « Autre » est obligatoire (ex. Cellier, Grenier, Local vélo).' : null;
}

/** Les compléments tels que la fiche du bien les affiche (avec le nom du syndic). */
export interface ComplementsFiche extends ComplementsBien {
  syndicNom: string | null;
  /** Arno, 18/10/2026 — la date de la dernière AG de l'IMMEUBLE du bien (partagée par ses lots, migration 377). */
  derniereAg?: string | null;
  /** Faux : pas d'immeuble pour l'AG (parking nu sans immeuble) ou migration 377 absente — le champ est masqué. */
  agApplicable?: boolean;
  /** Arno, 18/10/2026 — « Entretien à prévoir » et ses entretiens en cours (migration 379) ; absents sans elle. */
  entretienAPrevoir?: boolean | null;
  entretiens?: { sorte: 'chaudiere' | 'ramonage' | 'autre'; nom: string | null; dateAnniversaire: string | null; periodiciteMois?: number }[];
  /**
   * Arno (21/10/2026, migration 396) — le digicode affiché est celui de l'IMMEUBLE de l'adresse : la mention « Commun à tous
   * les biens du … (N biens) » et sa source (`bien` : l'ancienne valeur du bien, l'immeuble n'en a pas encore). Absent sans la 396.
   */
  digicodeImmeuble?: { mention: string | null; source: 'immeuble' | 'bien' | null; portee?: 'batiment' | 'general'; batiment?: string | null };
}

export interface SaisieBien {
  proprietaireIds: number[];
  logement: Record<string, unknown>;
  annexes: Record<string, unknown>[];
  /**
   * « Bien en gestion ? » (Arno, 20/10/2026) : Oui / Non, OBLIGATOIRE dès qu'il est envoyé (l'écran l'envoie toujours,
   * `null` tant qu'on n'a pas répondu). Absent (appel d'avant ce lot) : le bien est « en gestion », la valeur par défaut.
   */
  enGestion?: unknown;
}

const texte = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t === '' ? null : t.slice(0, max);
};
const vide = (v: unknown): boolean => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/**
 * Ce qui manque pour enregistrer, champ par champ (les obligatoires, PAR FAMILLE). Vide = enregistrable.
 * 🔴 Arno (18/10/2026) : pour un LOGEMENT ou un LOCAL, le DPE (classe A–G ou « Non soumis » ; date obligatoire sauf
 * « Non soumis », jamais dans le futur) et « Entretien à prévoir » (Oui ou Non, rien de présélectionné ; Oui ⇒ au moins un
 * entretien : Chaudière, Ramonage ou un autre entretien NOMMÉ) sont obligatoires À LA CRÉATION. Un parking nu n'a pas ces
 * champs. La fiche d'un bien existant n'appelle jamais cette fonction : elle n'est jamais bloquée.
 */
export function manquesDuBien(s: {
  proprietaireIds: readonly number[]; adresse: unknown; famille?: unknown; typeLogement?: unknown; typeLocal?: unknown; parkingType?: unknown;
  annexes?: readonly { autreAdresse?: unknown; adresse?: unknown; categorie?: unknown; nomAnnexe?: unknown; detachee?: unknown }[];
  dpeClasse?: unknown; dpeDate?: unknown; entretienAPrevoir?: unknown; entretiens?: unknown;
  /** La date civile du jour (« AAAA-MM-JJ ») — la date du DPE ne peut pas la dépasser. Par défaut : aujourd'hui à Paris. */
  aujourdhui?: string;
  /** « Bien en gestion ? » — absent : la question n'est pas posée ; posé, Oui ou Non est exigé (Arno, 20/10/2026). */
  enGestion?: unknown;
}): Record<string, string> {
  const m: Record<string, string> = {};
  const famille = dans(FAMILLES, s.famille);
  // L'ORDRE est celui du formulaire (Arno, 17/10/2026) : propriétaire(s), le bien (famille, type), puis l'adresse.
  if (s.proprietaireIds.length === 0) m.proprietaires = 'Choisissez au moins un propriétaire.';
  if (famille === null) m.famille = 'Choisissez la famille du bien : Logement, Local ou Parking nu.';
  else if (famille === 'logement' && vide(s.typeLogement)) m.typeLogement = 'Le type de logement est obligatoire.';
  else if (famille === 'local' && vide(s.typeLocal)) m.typeLocal = 'Choisissez : Local commercial ou Bureaux.';
  else if (famille === 'parking' && vide(s.parkingType)) m.parkingType = 'Choisissez : Place simple, Place double, Box simple ou Box double.';
  if (vide(s.adresse)) m.adresse = `L’adresse du ${famille === null ? 'bien' : NOM_FAMILLE[famille]} est obligatoire.`;
  (s.annexes ?? []).forEach((a, i) => {
    const nom = refusNomAnnexe(a.categorie, a.nomAnnexe);
    if (nom !== null) m[`annexe-nom-${i}`] = `Annexe ${i + 1} : ${nom}`;
    // 🔴🔴 (Arno, 05/12/2026, point 6b) l'autre adresse d'une annexe RATTACHÉE n'est plus bloquante : elle se complète dans la modale, ou se demande au
    // propriétaire (rien ne la lit à l'enregistrement). Une annexe DÉTACHÉE devient un bien à part : son adresse range son dossier Drive (sans elle, toutes
    // celles du même propriétaire tomberaient dans un même dossier « Adresse non renseignée ») — elle reste exigée.
    if (ouiNon(a.autreAdresse) === true && vide(a.adresse)) {
      if (a.detachee === true) m[`annexe-detachee-${i}`] = `Annexe ${i + 1} (détachée : un bien à part) : l’autre adresse est à renseigner.`;
      else m[`annexe-${i}`] = `Annexe ${i + 1} : l’autre adresse est à renseigner.`;
    }
  });
  if (famille === 'logement' || famille === 'local') Object.assign(m, manquesDpeEntretien(s, s.aujourdhui ?? aujourdhuiParis()));
  // Le dernier bloc du formulaire (Arno, 20/10/2026), donc le dernier manque.
  if ('enGestion' in s && typeof s.enGestion !== 'boolean') m.enGestion = 'Statut du bien : choisissez « En gestion » ou « Location seule ».';
  return m;
}

/**
 * 🔴🔴 (Arno, 04/12/2026) LES OBLIGATIONS DU FORMULAIRE DE BIEN, en création ET en modification (un bien existant incomplet se complète à sa prochaine
 * modification) : la surface Carrez/Boutin d'un logement ou d'un local (un nombre strictement positif, virgule acceptée ; un parking nu n'en a pas),
 * « Copropriété » (Oui / Non) pour tout bien où la question est posée, et « Paiement des charges de copropriété » quand la copropriété est « Oui ».
 * Rien n'est jamais réécrit en base : la règle ne fait que demander. PUR.
 */
export const MANQUE_SURFACE_CARREZ = 'Indiquez la surface Carrez/Boutin.';
export const MANQUE_COPROPRIETE = 'Indiquez si le bien est en copropriété.';
export const MANQUE_CHARGES_COPRO = 'Indiquez qui paie les charges de copropriété.';
/** Les clés de ces obligations (celles qui bloquent aussi la modification). */
export const CLES_OBLIGATIONS_FORMULAIRE = ['surfaceCarrez', 'copropriete', 'chargesCopro'] as const;

/** Une surface saisie à l'écran (« 45,5 », « 45.5 », « 1 045 ») : strictement positive ? PUR. */
export function surfaceStrictementPositive(v: unknown): boolean {
  // 🔴🔴 Arno (05/12/2026) — la lecture unique des surfaces
  const r = lireSurface(v);
  return r.ok && r.valeur !== null && r.valeur > 0;
}

export function manquesFormulaireBien(s: {
  famille: unknown; surfaceCarrez: unknown;
  /** la question « Copropriété » est-elle posée (bloc affiché) ? */ avecCopropriete: boolean; copropriete: boolean | null;
  /** le bloc « Paiement des charges de copropriété » est-il affiché ? */ avecCharges: boolean; chargesCopro: unknown;
}): { surfaceCarrez?: string; copropriete?: string; chargesCopro?: string } {
  const m: { surfaceCarrez?: string; copropriete?: string; chargesCopro?: string } = {};
  const famille = dans(FAMILLES, s.famille);
  if ((famille === 'logement' || famille === 'local') && !surfaceStrictementPositive(s.surfaceCarrez)) m.surfaceCarrez = MANQUE_SURFACE_CARREZ;
  if (s.avecCopropriete && s.copropriete === null) m.copropriete = MANQUE_COPROPRIETE;
  if (s.avecCharges && s.copropriete === true && vide(s.chargesCopro)) m.chargesCopro = MANQUE_CHARGES_COPRO;
  return m;
}

export const MANQUE_DPE_DATE = 'La date du DPE est obligatoire (sauf « Non soumis »).';

/**
 * ══ 🔴🔴 LE SOCLE BLOQUANT (Arno, 05/12/2026, « Demande de compléments au propriétaire ») ══════════════════════════════════════════════════════
 * « Socle minimal bloquant (le seul) : au moins un propriétaire, la famille du bien, l'adresse du bien. Tout le reste peut manquer à
 * l'enregistrement » — et passe dans la modale « Il manque des informations » (à remplir sur place ou à demander au propriétaire).
 * NE BLOQUENT PLUS : le type (logement, local, parking), le DPE absent, « Entretien à prévoir » sans réponse, la surface Carrez/Boutin,
 * « Copropriété », « Paiement des charges ». BLOQUENT TOUJOURS : le socle ; une saisie INCOHÉRENTE (date du DPE dans le futur, annexe sans
 * nom ou sans son autre adresse, entretien « Oui » sans entretien nommé, montant de taxe foncière sans année) ; et, gardés en attendant la
 * décision d'Arno (docs/COMPLEMENT_PROPRIETAIRE.md § 2.4), « Bien en gestion ? » et « Loué au moment de la prise en gestion ? ».
 */
export const CLES_MANQUES_NON_BLOQUANTS: ReadonlySet<string> = new Set(['typeLogement', 'typeLocal', 'parkingType', 'dpe', 'entretien',
  'surfaceCarrez', 'copropriete', 'chargesCopro']);
/** Ce manque bloque-t-il l'enregistrement ? (la date du DPE : seulement si elle est dans le futur, pas si elle est absente) PUR. */
export function manqueBloquant(cle: string, message: string): boolean {
  if (CLES_MANQUES_NON_BLOQUANTS.has(cle)) return false;
  // 🔴 (Arno, 05/12/2026, point 6b) l'autre adresse d'une annexe rattachée : une information manquante, jamais un verrou
  if (/^annexe-\d+$/.test(cle)) return false;
  if (cle === 'dpeDate') return message !== MANQUE_DPE_DATE;
  return true;
}
/** Les seuls manques qui bloquent l'enregistrement. PUR. */
export function manquesBloquants(m: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(m).filter(([k, v]) => manqueBloquant(k, v)));
}

/** Le DPE et l'entretien à prévoir d'un logement / local à créer : ce qui manque (même ordre que l'écran). PUR. */
export function manquesDpeEntretien(s: { dpeClasse?: unknown; dpeDate?: unknown; entretienAPrevoir?: unknown; entretiens?: unknown }, aujourdhui: string): Record<string, string> {
  const m: Record<string, string> = {};
  const nonSoumis = s.dpeClasse === DPE_NON_SOUMIS;
  if (!nonSoumis && dans(CLASSES_DPE, typeof s.dpeClasse === 'string' ? s.dpeClasse.toUpperCase() : s.dpeClasse) === null) {
    m.dpe = 'Choisissez la classe DPE (A à G) ou « Non soumis ».';
  }
  if (!nonSoumis && vide(s.dpeDate)) m.dpeDate = MANQUE_DPE_DATE;
  else if (!nonSoumis && dateDpeFuture(String(s.dpeDate).trim(), aujourdhui)) m.dpeDate = 'La date du DPE ne peut pas être dans le futur.';
  return Object.assign(m, manquesEntretien(s));
}

/**
 * « Entretien à prévoir » d'un logement / local : ce qui manque (Oui / Non, puis au moins un entretien nommé). PUR.
 * La même règle pour « Nouveau bien » et pour le bloc « Conditions d'entrée » de « Nouveau locataire » (Arno, 20/10/2026).
 */
export function manquesEntretien(s: { entretienAPrevoir?: unknown; entretiens?: unknown }): Record<string, string> {
  const m: Record<string, string> = {};
  const oui = ouiNon(s.entretienAPrevoir);
  if (oui === null) m.entretien = 'Entretien à prévoir : répondez Oui ou Non.';
  else if (oui) {
    const liste = (Array.isArray(s.entretiens) ? s.entretiens : []) as { sorte?: unknown; nom?: unknown }[];
    const autres = liste.filter((e) => e?.sorte === 'autre');
    autres.forEach((e, k) => { if (vide(e.nom)) m[`entretien-autre-${k}`] = `Autre entretien ${k + 1} : donnez-lui un nom (ex. Climatisation, VMC).`; });
    const valables = liste.filter((e) => e?.sorte === 'chaudiere' || e?.sorte === 'ramonage' || (e?.sorte === 'autre' && !vide(e.nom)));
    if (valables.length === 0 && autres.length === 0) {
      m.entretienListe = 'Entretien à prévoir : cochez ou ajoutez au moins un entretien (Chaudière, Ramonage ou un autre entretien nommé).';
    }
  }
  return m;
}

/** « DPE à renseigner » / « Entretien à renseigner » d'un bien EXISTANT (fiche commune) : affichés, jamais bloquants. PUR. */
export function aRenseignerDuBien(c: Pick<ComplementsFiche, 'dpeClasse' | 'dpeDate' | 'dpeNonSoumis' | 'entretienAPrevoir' | 'entretiens'>,
  famille: Famille | null): string[] {
  if (famille !== 'logement' && famille !== 'local') return [];
  const r: string[] = [];
  if (c.dpeNonSoumis !== true && (c.dpeClasse === null || c.dpeDate === null)) r.push('DPE à renseigner');
  // Sans la migration 379, l'entretien n'existe pas (rien à demander).
  if (c.entretiens !== undefined && (c.entretienAPrevoir === null || c.entretienAPrevoir === undefined)) r.push('Entretien à renseigner');
  return r;
}

/** Vérifie les champs complémentaires (création ET fiche du bien) : chacun facultatif, refusé s'il est mal formé. */
/** Une périodicité saisie : vide → `null` (12 par défaut) ; un entier de 1 à 120 ; sinon refus. PUR. */
function periodiciteSaisie(v: unknown): number | null | 'refus' {
  if (v === undefined || v === null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  return Number.isInteger(n) && n >= 1 && n <= 120 ? n : 'refus';
}

export function verifierComplements(l: Record<string, unknown>): { ok: true; valeurs: ComplementsBien } | { ok: false; motif: string } {
  const type = texte(l.typeLogement, 20);
  if (type !== null && !(TYPES_LOGEMENT as readonly string[]).includes(type)) return { ok: false, motif: 'Type de logement inconnu.' };
  let pieces: number | null = null;
  if (!vide(l.nombrePieces)) {
    const n = Number(String(l.nombrePieces).trim());
    if (!Number.isInteger(n) || n < 1 || n > 50) return { ok: false, motif: 'Le nombre de pièces doit être un entier entre 1 et 50.' };
    pieces = n;
  }
  let habitable: number | null = null;
  if (!vide(l.surfaceHabitableM2)) {
    const r = lireSurface(l.surfaceHabitableM2);
    if (!r.ok) return { ok: false, motif: `Surface habitable : ${r.motif.charAt(0).toLowerCase()}${r.motif.slice(1)}.` };
    habitable = r.valeur;
  }
  const meuble = l.meuble === true || l.meuble === 'oui' ? true : l.meuble === false || l.meuble === 'non' ? false : null;
  let syndicId: number | null = null;
  if (!vide(l.syndicId)) {
    const n = Number(l.syndicId);
    if (!Number.isInteger(n) || n <= 0) return { ok: false, motif: 'Syndic inconnu.' };
    syndicId = n;
  }
  // « Non soumis » (Arno, 18/10/2026) : ni classe ni date.
  const dpeNonSoumis = l.dpeClasse === DPE_NON_SOUMIS || l.dpeNonSoumis === true;
  const dpe = dpeNonSoumis ? null : texte(l.dpeClasse, 1);
  if (dpe !== null && !(CLASSES_DPE as readonly string[]).includes(dpe.toUpperCase())) return { ok: false, motif: 'La classe DPE va de A à G.' };
  const dpeDate = dpeNonSoumis ? null : texte(l.dpeDate, 10);
  if (dpeDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(dpeDate)) return { ok: false, motif: 'La date du DPE n’est pas une date valide.' };
  if (!vide(l.typeLocal) && dans(TYPES_LOCAL, l.typeLocal) === null) return { ok: false, motif: 'Type de local inconnu.' };
  if (!vide(l.parkingSituation) && dans(SITUATIONS_PARKING, l.parkingSituation) === null) return { ok: false, motif: 'Situation du parking inconnue.' };
  if (!vide(l.parkingType) && dans(TYPES_PARKING, l.parkingType) === null) return { ok: false, motif: 'Type de parking inconnu.' };
  let surface: number | null = null;
  if (!vide(l.surfaceM2)) {
    const r = lireSurface(l.surfaceM2);
    if (!r.ok) return { ok: false, motif: `Surface : ${r.motif.charAt(0).toLowerCase()}${r.motif.slice(1)}.` };
    surface = r.valeur;
  }
  const digicode = ouiNon(l.digicode);
  // Le code du digicode : seulement si digicode = oui ; 🔴🔴 (décision d'Arno, 26/11/2026) MAX_CODE_DIGICODE (15) caractères au plus, la limite
  // unique (avant : 8 ici) ; au-delà, REFUSÉ (jamais coupé)
  if (digicode === true && typeof l.digicodeCode === 'string' && codeDigicodeTropLong(l.digicodeCode)) {
    return { ok: false, motif: MOTIF_CODE_DIGICODE_TROP_LONG };
  }
  // L'ASSURANCE PNO (Arno, 18/10/2026) : la date anniversaire seulement si Oui — repasser à Non la vide.
  // « Paiement des charges » (Arno, 21/10/2026) : Propriétaire / Agence / vide ; toute autre valeur est refusée.
  if (!vide(l.chargesCopro) && dans(CHARGES_COPRO, l.chargesCopro) === null) return { ok: false, motif: 'Paiement des charges : Propriétaire ou Agence.' };
  // « ID fiscal du bien » (Arno, 21/10/2026) : facultatif, espaces retirés ; 40 caractères au plus (le format n'est qu'un avertissement).
  const idFiscal = normaliserIdFiscal(l.idFiscal);
  if (idFiscal !== null && idFiscal.length > 40) return { ok: false, motif: 'L’ID fiscal du bien fait 40 caractères au plus.' };
  const pno = ouiNon(l.assurancePno);
  const datePno = texte(l.pnoDateAnniversaire, 10);
  if (pno === true && datePno !== null && !dateValide(datePno)) return { ok: false, motif: 'La date anniversaire de l’assurance PNO n’est pas une date valide.' };
  // 🔴 (Arno, 01/12/2026, 22h52) la périodicité de la PNO (1 à 120 mois, 12 par défaut) ; la taxe foncière : sa date anniversaire et sa périodicité
  const perPno = periodiciteSaisie(l.pnoPeriodiciteMois);
  if (perPno === 'refus') return { ok: false, motif: 'Assurance PNO : la périodicité va de 1 à 120 mois.' };
  const dateTf = texte(l.tfDateAnniversaire, 10);
  if (dateTf !== null && !dateValide(dateTf)) return { ok: false, motif: 'La date anniversaire de la taxe foncière n’est pas une date valide.' };
  const perTf = periodiciteSaisie(l.tfPeriodiciteMois);
  if (perTf === 'refus') return { ok: false, motif: 'Taxe foncière : la périodicité va de 1 à 120 mois.' };
  return {
    ok: true,
    valeurs: {
      // 🔴 (Arno, 26/11/2026, 12h23) le bâtiment et la cage d'escalier en MAJUSCULES (accents gardés), à l'enregistrement
      batiment: majusculesBatimentOuNul(texte(l.batiment, 40)), escalier: majusculesBatimentOuNul(texte(l.escalier, 40)), typeLogement: type as TypeLogement | null,
      nombrePieces: pieces, meuble, surfaceHabitableM2: habitable, syndicId,
      epoqueConstruction: texte(l.epoqueConstruction, 40), chauffage: texte(l.chauffage, 60),
      dpeClasse: dpe === null ? null : dpe.toUpperCase(), dpeDate, dpeNonSoumis: dpeNonSoumis ? true : null, commentaire: texte(l.commentaire, 4000),
      typeLocal: dans(TYPES_LOCAL, l.typeLocal), parkingSituation: dans(SITUATIONS_PARKING, l.parkingSituation),
      parkingType: dans(TYPES_PARKING, l.parkingType), surfaceM2: surface,
      ascenseur: ouiNon(l.ascenseur), digicode, digicodeCode: digicode === true ? majusculesDigicodeOuNul(texte(l.digicodeCode, MAX_CODE_DIGICODE)) : null, // 🔴 (Arno, 26/11/2026, 14h35) en MAJUSCULES
      precisionAcces: texte(l.precisionAcces, 500),
      assurancePno: pno, pnoDateAnniversaire: pno === true ? datePno : null,
      ...(Object.hasOwn(l, 'pnoPeriodiciteMois') ? { pnoPeriodiciteMois: pno === true ? perPno : null } : {}),
      ...(Object.hasOwn(l, 'tfDateAnniversaire') ? { tfDateAnniversaire: dateTf } : {}),
      ...(Object.hasOwn(l, 'tfPeriodiciteMois') ? { tfPeriodiciteMois: dateTf !== null || !Object.hasOwn(l, 'tfDateAnniversaire') ? perTf : null } : {}),
      chargesCopro: dans(CHARGES_COPRO, l.chargesCopro),
      idFiscal,
      copropriete: ouiNon(l.copropriete),
    },
  };
}

/** « AAAA-MM-JJ » et une vraie date du calendrier. PUR. */
function dateValide(t: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m === null) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) && Number(m[1]) >= 1900;
}

/** Vérifie la saisie complète : les obligatoires (par famille), puis chaque champ facultatif renseigné. */
export function verifierBienComplet(s: SaisieBien):
  { ok: true; proprietaireIds: number[]; famille: Famille; logement: ChampsBienComplet; annexes: AnnexeSaisie[]; enGestion: boolean } | { ok: false; motif: string } {
  const ids = [...new Set((Array.isArray(s.proprietaireIds) ? s.proprietaireIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const l = s.logement ?? {};
  const brutes = Array.isArray(s.annexes) ? s.annexes : [];
  // 🔴 (Arno, 05/12/2026) seul le SOCLE bloque (et une saisie incohérente) : le reste se complète ensuite (modale, demande au propriétaire).
  const manque = Object.values(manquesBloquants(manquesDuBien({
    proprietaireIds: ids, adresse: l.adresse, famille: l.famille, typeLogement: l.typeLogement, typeLocal: l.typeLocal, parkingType: l.parkingType,
    dpeClasse: l.dpeClasse, dpeDate: l.dpeDate, entretienAPrevoir: l.entretienAPrevoir, entretiens: l.entretiens,
    annexes: brutes.map((a) => ({ autreAdresse: a.autreAdresse, adresse: a.adresse, categorie: a.categorie, nomAnnexe: a.nomAnnexe, detachee: a.detachee })),
    ...(s.enGestion !== undefined ? { enGestion: s.enGestion } : {}),
  })));
  if (manque.length > 0) return { ok: false, motif: manque.join(' ') };
  const famille = dans(FAMILLES, l.famille) as Famille;
  const base = verifierChampsBien({ ...l, categorie: famille });
  if (!base.ok) return base;
  const comp = verifierComplements(l);
  if (!comp.ok) return comp;
  const c = comp.valeurs;
  if (famille === 'logement' && c.typeLogement === null && !vide(l.typeLogement)) return { ok: false, motif: 'Type de logement inconnu.' };
  if (famille === 'parking' && brutes.length > 0) return { ok: false, motif: 'Un parking nu n’a pas d’annexe.' };

  // Ce qui n'a pas de sens pour la famille n'est jamais enregistré (une saisie restée d'une autre famille est ignorée).
  const logement: ChampsBienComplet = {
    ...base.valeurs, ...c, categorie: famille,
    typeLogement: famille === 'logement' ? c.typeLogement : null,
    meuble: famille === 'logement' ? c.meuble : null,
    nombrePieces: famille === 'parking' ? null : c.nombrePieces,
    surfaceCarrezM2: famille === 'parking' ? null : base.valeurs.surfaceCarrezM2,
    surfaceHabitableM2: famille === 'parking' ? null : c.surfaceHabitableM2,
    surfaceExterieureM2: famille === 'parking' ? null : base.valeurs.surfaceExterieureM2,
    surfaceM2: famille === 'parking' ? c.surfaceM2 : null,
    typeLocal: famille === 'local' ? c.typeLocal : null,
    parkingSituation: famille === 'parking' ? c.parkingSituation : null,
    parkingType: famille === 'parking' ? c.parkingType : null,
    epoqueConstruction: famille === 'parking' ? null : c.epoqueConstruction,
    chauffage: famille === 'parking' ? null : c.chauffage,
    dpeClasse: famille === 'parking' ? null : c.dpeClasse,
    dpeDate: famille === 'parking' ? null : c.dpeDate,
    dpeNonSoumis: famille === 'parking' ? null : c.dpeNonSoumis,
  };

  const annexes = verifierAnnexesSaisies(brutes);
  if (!annexes.ok) return annexes;
  return { ok: true, proprietaireIds: ids, famille, annexes: annexes.annexes, logement, enGestion: s.enGestion !== false };
}

/**
 * Les ANNEXES saisies (« Nouveau bien », et les annexes ajoutées dans « Modifier » de la fiche — Arno, 23/10/2026) : chacune
 * vérifiée comme à la création. PUR.
 */
export function verifierAnnexesSaisies(brutes: readonly Record<string, unknown>[]): { ok: true; annexes: AnnexeSaisie[] } | { ok: false; motif: string } {
  const annexes: AnnexeSaisie[] = [];
  for (const a of brutes) {
    const autre = ouiNon(a.autreAdresse) === true;
    const v = verifierChampsBien(autre ? a : { ...a, adresse: null, codePostal: null, commune: null });
    if (!v.ok) return v;
    if (v.valeurs.categorie === null || v.valeurs.categorie === 'logement' || v.valeurs.categorie === 'local') {
      return { ok: false, motif: 'Une annexe est une cave, un parking ou une autre annexe.' };
    }
    const parking = v.valeurs.categorie === 'parking' || v.valeurs.categorie === 'box';
    if (parking && !vide(a.parkingType) && dans(TYPES_PARKING, a.parkingType) === null) return { ok: false, motif: 'Type de parking inconnu.' };
    if (parking && !vide(a.parkingSituation) && dans(SITUATIONS_PARKING, a.parkingSituation) === null) return { ok: false, motif: 'Situation du parking inconnue.' };
    annexes.push({
      ...v.valeurs, autreAdresse: autre,
      nomAnnexe: v.valeurs.categorie === 'autre' ? texte(a.nomAnnexe, 80) : null,
      annotation: texte(a.annotation, 2000), detachee: a.detachee === true,
      parkingSituation: parking ? dans(SITUATIONS_PARKING, a.parkingSituation) : null,
      parkingType: parking ? dans(TYPES_PARKING, a.parkingType) : null,
    });
  }
  return { ok: true, annexes };
}

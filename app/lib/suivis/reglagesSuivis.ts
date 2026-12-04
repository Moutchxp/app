import { REGLAGE_ANNEE_TF_DEFAUT, incoherenceReglageAnneeTf, moisJourValide } from '../location/taxeFonciere';
import { ajouterJours, estJourOuvre, jourOuvreAPartirDe } from './moteurSuivi';
import { BASES_PAR_RESERVE, cleModeleSuivi, libelleModeleSuivi, type BaseModeleSuivi, type CleSuiviAnnuel } from './modelesSuivis';
import { libelleModeleEntretien } from '../location/mailEntretien';
import { catalogueDuSuivi, estClePerso, estSupprime, libelleDuModele, profilDuModele, type Bibliotheque } from './modelesMail';
import { alignerChaine, avecPremierMail, BORNES_ECART, chaineDeBibliotheque, coteParDefaut, destinatairesDuSuivi, ECART_MIN_DEFAUT, erreursCalendrier, erreursChaine, rangerManquantes, type ChaineRelance, type CoteEtape, type PourChaine, type RelanceBibliotheque } from './chainesRelances';
import { configDeDepart, type ConfigCategories } from './categoriesSuivi';

/**
 * ══ 🔴🔴 LES RÉGLAGES DES SUIVIS (Arno, 03/12/2026) — « Plus AUCUN délai ni date en dur : tout se règle dans la page du suivi, avec en valeur par défaut les
 * valeurs actuelles, pour que le comportement ne change pas tant qu'Arno ne touche à rien. » PUR, lisible par l'écran (aucun import qui tire `pg`).
 * Un enregistrement par suivi (migration 541, `gestion_suivi_reglage`) + un par modèle pour les relances (`gestion_suivi_reglage_relance`). Sans la 541, ou
 * sans ligne : les valeurs par défaut ci-dessous — celles du code d'avant, mot pour mot (une épreuve le tient).
 *   · Carte 1 « Envoi automatique du premier mail » : J-x avant l'échéance, le créneau (heure de début, heure de fin, Paris), le report au jour ouvré suivant,
 *     le modèle du premier mail ;
 *   · Carte 2 « Relances automatiques » : DÉSACTIVÉES par défaut ; par modèle prérempli : le délai depuis le mail précédent, le maximum, le modèle de relance ;
 *   · Carte 3 « Échéances et périodicité » : la périodicité par défaut (par type d'entretien) ; la taxe foncière : son échéance (15/10), sa fenêtre « Alerte »
 *     (30 jours), le lancement de son calendrier ;
 *   · la cadence des alertes internes au service gestion (15 jours).
 */
export type CleSuiviReglable = 'entretiens' | CleSuiviAnnuel;
export const SUIVIS_REGLABLES: readonly CleSuiviReglable[] = ['entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere'];
export const estSuiviReglable = (x: unknown): x is CleSuiviReglable => typeof x === 'string' && (SUIVIS_REGLABLES as readonly string[]).includes(x);

/** Le réglage des relances d'UN modèle prérempli (sa clé de base : « rappel », « depasse »… ; la version « (propriétaire) » suit le même réglage). */
export interface ReglageRelance { modele: string; delaiJours: number; maxRelances: number; modeleRelance: string;
  /** 🔴 (Arno, 03/12/2026, 543) la relance de CE modèle : absente ou vraie pour un modèle d'origine (l'interrupteur du suivi décide) ; FAUSSE à la création
   *  d'un modèle ajouté (« Sa relance est désactivée par défaut ») */ actif?: boolean }

export interface ReglagesSuivi {
  suivi: CleSuiviReglable;
  /** Carte 1 */
  joursAvant: number; heureDebut: number; heureFin: number; reportJourOuvre: boolean; modelePremier: string;
  /** Carte 2 */
  relancesActives: boolean; relances: ReglageRelance[];
  /** Carte 3 — la périodicité par défaut, en mois (Entretiens : par type « chaudiere », « ramonage », « autre » ; Assurance locataire, PNO : « defaut ») */
  periodicites: Record<string, number>;
  /** Carte 3 — taxe foncière seulement : l'échéance (« MM-JJ »), la fenêtre « Alerte » (jours), le lancement du calendrier (AAAA-MM-JJ) ; `null` ailleurs */
  echeanceMoisJour: string | null; joursFenetre: number | null; lancement: string | null;
  /** 🔴🔴 (Arno, 04/12/2026, 552) taxe foncière seulement, « MM-JJ » : la BASCULE de l'année de l'avis proposée, le début et la fin de la PÉRIODE DE TRANSITION
   *  (l'année de l'avis en rouge) ; `null` ailleurs */
  tfBascule: string | null; tfTransitionDebut: string | null; tfTransitionFin: string | null;
  /** Les alertes internes au service gestion : tous les N jours après le passage en « Dépassé » */
  cadenceAlerteJours: number;
  /** 🔴🔴 (Arno, 03/12/2026) le PLAFOND ANTI-HARCÈLEMENT : au maximum `plafondMails` mails par destinataire sur `plafondJours` jours, automatiques et manuels confondus (545) */
  plafondMails: number; plafondJours: number;
  /**
   * 🔴🔴 (Arno, 04/12/2026, 551) L'ÉCART MINIMUM entre deux mails AUTOMATIQUES au même destinataire (renvois et passage du mur compris), en jours : contrôlé à
   * l'écran et au serveur (`erreursCalendrier`), le moteur DÉCALE l'envoi plutôt que de l'envoyer trop tôt. Les mails à la main n'en dépendent jamais.
   */
  ecartMinJours: number;
  /** 🔴🔴 (Arno, 04/12/2026, 546) LA CHAÎNE D'ESCALADE de chaque destinataire du suivi (sa 1re étape = le premier mail : `modelePremier`, `joursAvant`) */
  chaines: ChaineRelance[];
}

// ── LES VALEURS PAR DÉFAUT : CELLES DU CODE D'AVANT (Entretiens : J-45, 9 h-11 h, jour ouvré suivant, « Rappel d'entretien », 12 mois, alertes tous les 15 jours ;
//    Assurance locataire et PNO : J-15 ; taxe foncière : le mail du 15 septembre = 30 jours avant le 15/10, « Alerte » 30 jours, lancement le 02/12/2026) ────
export const DELAI_RELANCE_DEFAUT = 15;
export const MAX_RELANCES_DEFAUT = 3;
const relancesDe = (bases: readonly string[]): ReglageRelance[] =>
  bases.map((b) => ({ modele: b, delaiJours: DELAI_RELANCE_DEFAUT, maxRelances: MAX_RELANCES_DEFAUT, modeleRelance: b }));

/** Les modèles préremplis de chaque suivi (les réserves « Rappels » et « Urgence » ; la taxe foncière : la demande aussi) — un réglage de relance chacun. */
export const MODELES_RELANCABLES: Readonly<Record<CleSuiviReglable, readonly string[]>> = {
  entretiens: ['rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n'],
  assurance_locataire: [...BASES_PAR_RESERVE.rappel, ...BASES_PAR_RESERVE.urgence],
  assurance_pno: [...BASES_PAR_RESERVE.rappel, ...BASES_PAR_RESERVE.urgence],
  // 🔴 (Arno, 02/12/2026, 10h22) la taxe foncière a ses propres réserves : « Demande », « Rappel », une seule relance en « Dépassé »
  taxe_fonciere: ['demande', 'rappel', 'depasse'],
};
/** Les modèles du menu (premier mail, modèle de relance) : les modèles préremplis du suivi (et la demande initiale des suivis annuels). */
export const MODELES_DU_MENU: Readonly<Record<CleSuiviReglable, readonly string[]>> = {
  entretiens: MODELES_RELANCABLES.entretiens,
  assurance_locataire: [...BASES_PAR_RESERVE.demande, ...MODELES_RELANCABLES.assurance_locataire],
  assurance_pno: [...BASES_PAR_RESERVE.demande, ...MODELES_RELANCABLES.assurance_pno],
  taxe_fonciere: MODELES_RELANCABLES.taxe_fonciere,
};

export const PLAFOND_MAILS_DEFAUT = 6;
export const PLAFOND_JOURS_DEFAUT = 60;
const commun = { heureDebut: 9, heureFin: 11, reportJourOuvre: true, relancesActives: false, cadenceAlerteJours: 15, plafondMails: PLAFOND_MAILS_DEFAUT, plafondJours: PLAFOND_JOURS_DEFAUT,
  ecartMinJours: ECART_MIN_DEFAUT, echeanceMoisJour: null, joursFenetre: null, lancement: null, tfBascule: null, tfTransitionDebut: null, tfTransitionFin: null } as const;
const SANS_CHAINES: Readonly<Record<CleSuiviReglable, Omit<ReglagesSuivi, 'chaines'>>> = {
  entretiens: { ...commun, suivi: 'entretiens', joursAvant: 45, modelePremier: 'rappel', relances: relancesDe(MODELES_RELANCABLES.entretiens),
    periodicites: { chaudiere: 12, ramonage: 12, autre: 12 } },
  assurance_locataire: { ...commun, suivi: 'assurance_locataire', joursAvant: 15, modelePremier: 'rappel', relances: relancesDe(MODELES_RELANCABLES.assurance_locataire),
    periodicites: { defaut: 12 } },
  assurance_pno: { ...commun, suivi: 'assurance_pno', joursAvant: 15, modelePremier: 'rappel', relances: relancesDe(MODELES_RELANCABLES.assurance_pno),
    periodicites: { defaut: 12 } },
  taxe_fonciere: { ...commun, suivi: 'taxe_fonciere', joursAvant: 30, modelePremier: 'demande', relances: relancesDe(MODELES_RELANCABLES.taxe_fonciere),
    periodicites: {}, echeanceMoisJour: '10-15', joursFenetre: 30, lancement: '2026-12-02',
    tfBascule: REGLAGE_ANNEE_TF_DEFAUT.bascule, tfTransitionDebut: REGLAGE_ANNEE_TF_DEFAUT.debut, tfTransitionFin: REGLAGE_ANNEE_TF_DEFAUT.fin },
};
/** 🔴🔴 (04/12/2026) avec leurs chaînes de départ (tirées des valeurs ci-dessus : le comportement par défaut ne dépend que d'elles) */
export const REGLAGES_PAR_DEFAUT: Readonly<Record<CleSuiviReglable, ReglagesSuivi>> = Object.fromEntries(
  SUIVIS_REGLABLES.map((c) => [c, { ...SANS_CHAINES[c], chaines: chainesDeDepart(c, SANS_CHAINES[c]) }])) as Record<CleSuiviReglable, ReglagesSuivi>;
export const reglagesParDefaut = (c: CleSuiviReglable): ReglagesSuivi => structuredClone(REGLAGES_PAR_DEFAUT[c]) as ReglagesSuivi;

/** 🔴 (04/12/2026) le libellé d'une étape de chaîne pour son destinataire (Entretiens au propriétaire : la version « (propriétaire) »). PUR. */
export const libelleEtape = (c: CleSuiviReglable, m: string, pour: PourChaine, biblio?: Bibliotheque | null): string =>
  libelleModeleReglage(c, c === 'entretiens' ? cleModeleReglage(c, m, reel(pour)) : m, biblio);
/** Le destinataire réel d'une suite (« commun » : la version locataire). PUR. */
export function reel(pour: PourChaine): 'locataire' | 'proprietaire' { return pour === 'proprietaire' ? 'proprietaire' : 'locataire'; }

// ── 🔴🔴 (Arno, 04/12/2026) LES CHAÎNES D'ESCALADE ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** Le côté d'un modèle du suivi (« Après date anniversaire / urgence » → après ; sinon avant), d'après sa catégorie (un modèle ajouté : la base). PUR. */
export function coteDuModeleSuivi(c: CleSuiviReglable, m: string, pour: PourChaine, biblio?: Bibliotheque | null): CoteEtape {
  const p = profilDuModele(c, cleModeleReglage(c, m, reel(pour)), biblio);
  return p === undefined ? coteParDefaut(m) : p.reserve === 'urgence' ? 'apres' : 'avant';
}
/**
 * 🔴🔴 (Arno, 04/12/2026) LES MODÈLES DE RELANCE DE LA BIBLIOTHÈQUE d'un destinataire, dans l'ordre de la bibliothèque (les modèles d'origine, puis les modèles
 * ajoutés) : les catégories « Avant date anniversaire » et « Après date anniversaire », hors premier mail ; « Suite à un appel » et « Demande initiale » n'en
 * sont pas. Les modèles supprimés non plus. Clés rangées comme la chaîne (base d'un modèle d'origine, clé d'un modèle ajouté). PUR.
 */
export function relancesDuSuivi(c: CleSuiviReglable, pourChaine: PourChaine, modelePremier: string, biblio?: Bibliotheque | null): RelanceBibliotheque[] {
  const pour = reel(pourChaine);
  const reserveDe = (cle: string, origine: string): string | undefined => (biblio?.modeles.find((m) => m.cle === cle && !m.supprime)?.reserve ?? origine);
  const origine = catalogueDuSuivi(c).filter((m) => m.pour === pour && !estSupprime(biblio, m.cle)).map((m) => ({ cle: baseDeModele(m.cle), reserve: reserveDe(m.cle, m.reserve) }));
  const ajoutes = (biblio?.modeles ?? []).filter((m) => m.origine === 'perso' && !m.supprime && biblio?.suivi === c && (m.cle.startsWith('p_') ? 'proprietaire' : 'locataire') === pour)
    .map((m) => ({ cle: m.cle, reserve: m.reserve as string }));
  const tous = [...origine, ...ajoutes].filter((m) => (m.reserve === 'rappel' || m.reserve === 'urgence') && baseDeModele(m.cle) !== baseDeModele(modelePremier));
  return [...tous.filter((m) => m.reserve === 'rappel'), ...tous.filter((m) => m.reserve === 'urgence')]
    .map((m) => ({ cle: m.cle, cote: m.reserve === 'urgence' ? 'apres' as const : 'avant' as const }));
}
/** La version « propriétaire » d'une relance d'une suite commune : la même base si le modèle propriétaire existe, sinon `undefined` (manquante). PUR. */
export function versionProprietaireDe(c: CleSuiviReglable, cle: string, biblio?: Bibliotheque | null): string | undefined {
  const p = modelesPermisChaine(c, 'proprietaire', biblio);
  const base = baseDeModele(cle);
  return [...p.avant, ...p.apres].includes(base) ? base : undefined;
}
/**
 * LES CHAÎNES DE DÉPART d'un suivi — 🔴🔴 (Arno, 04/12/2026) TOUTE LA BIBLIOTHÈQUE (`chaineDeBibliotheque`) : le premier mail, puis chaque modèle de relance dans
 * l'ordre, le dernier répété ; RANGÉES dans les catégories de la frise (`config` ; absente : la configuration de départ). Une suite commune : chaque mail avec
 * sa version « propriétaire » (la même base, quand elle existe). PUR.
 */
export function chainesDeDepart(c: CleSuiviReglable, r: Pick<ReglagesSuivi, 'modelePremier' | 'joursAvant'> & Partial<Pick<ReglagesSuivi, 'ecartMinJours'>>, config: ConfigCategories = configDeDepart(c), biblio?: Bibliotheque | null): ChaineRelance[] {
  return destinatairesDuSuivi(c).map((pour) => {
    const brute = chaineDeBibliotheque(pour, { modele: r.modelePremier, joursAvant: r.joursAvant }, relancesDuSuivi(c, pour, r.modelePremier, biblio), r.ecartMinJours ?? ECART_MIN_DEFAUT);
    const ch = pour === 'commun'
      ? { ...brute, etapes: brute.etapes.map((e, k) => { const v = k === 0 ? e.modele : versionProprietaireDe(c, e.modele, biblio); return v === undefined ? e : { ...e, modeleProprietaire: v }; }) }
      : brute;
    return rangerManquantes(ch, config, r, (m) => coteDuModeleSuivi(c, m, pour, biblio));
  });
}
/**
 * 🔴🔴 (Arno, 04/12/2026) LA CHAÎNE = LA BIBLIOTHÈQUE : chaque chaîne alignée sur les modèles de relance du suivi (`alignerChaine` : une relance ajoutée entre à
 * sa place, une relance supprimée — ou passée en « Suite à un appel » — sort, la répétition reste sur le dernier), ses étapes neuves rangées. PUR.
 */
export function alignerChainesDuSuivi(c: CleSuiviReglable, chaines: readonly ChaineRelance[], r: Pick<ReglagesSuivi, 'modelePremier' | 'joursAvant'>, config: ConfigCategories,
  biblio?: Bibliotheque | null): ChaineRelance[] {
  return chaines.map((ch) => {
    const alignee = alignerChaine(ch, relancesDuSuivi(c, ch.pour, r.modelePremier, biblio), (cle) => versionProprietaireDe(c, cle, biblio));
    return alignee === ch ? ch : rangerManquantes(alignee, config, r, (m) => coteDuModeleSuivi(c, m, ch.pour, biblio));
  });
}
/**
 * Les modèles PERMIS dans une chaîne (clés rangées comme la chaîne : base d'un modèle d'origine, clé d'un modèle ajouté) : « avant » = « Avant date
 * anniversaire » et « Demande initiale » ; « après » = « Après date anniversaire / urgence ». Les modèles supprimés n'y sont plus. PUR.
 */
export function modelesPermisChaine(c: CleSuiviReglable, pourChaine: PourChaine, biblio?: Bibliotheque | null): { avant: string[]; apres: string[] } {
  const pour = reel(pourChaine);
  // 🔴 (04/12/2026) la catégorie ACTUELLE d'un modèle d'origine (changée dans la bibliothèque : « Suite à un appel » le sort de la chaîne)
  const vivants = catalogueDuSuivi(c).filter((m) => m.pour === pour && !estSupprime(biblio, m.cle))
    .map((m) => ({ cle: baseDeModele(m.cle), reserve: biblio?.modeles.find((x) => x.cle === m.cle && !x.supprime)?.reserve ?? m.reserve }));
  const ajoutes = (biblio?.modeles ?? []).filter((m) => m.origine === 'perso' && !m.supprime && biblio?.suivi === c && (m.cle.startsWith('p_') ? 'proprietaire' : 'locataire') === pour)
    .map((m) => ({ cle: m.cle, reserve: m.reserve }));
  const tous = [...vivants, ...ajoutes];
  return { avant: tous.filter((m) => m.reserve === 'demande' || m.reserve === 'rappel').map((m) => m.cle), apres: tous.filter((m) => m.reserve === 'urgence').map((m) => m.cle) };
}

/** Les libellés des types d'entretien et de la périodicité commune (la carte 3). */
export const LIBELLES_PERIODICITE: Readonly<Record<string, string>> = { chaudiere: 'Chaudière', ramonage: 'Ramonage', autre: 'Autre entretien', defaut: 'Périodicité' };

/** Le libellé d'un modèle de base du suivi : « Rappel d’entretien », « Entretien dépassé — urgence », « Demande initiale »… PUR. */
export function libelleModeleReglage(c: CleSuiviReglable, base: string, biblio?: Bibliotheque | null): string {
  if (estClePerso(base)) return libelleDuModele(c, base, biblio);
  return c === 'entretiens' ? libelleModeleEntretien(base) : libelleModeleSuivi(c, cleModeleSuivi(c, base as BaseModeleSuivi));
}
/** La clé réelle du modèle pour une ligne : la version « (propriétaire) » (`p_…`) pour un propriétaire. PUR. */
export function cleModeleReglage(c: CleSuiviReglable, base: string, pour: 'locataire' | 'proprietaire'): string {
  // 🔴 (03/12/2026) un modèle AJOUTÉ (« perso_<n> », « p_perso_<n> ») garde sa clé
  if (/^(p_)?perso_\d+$/.test(base)) return base;
  if (c !== 'entretiens') return cleModeleSuivi(c, base as BaseModeleSuivi);
  return pour === 'proprietaire' && !base.startsWith('p_') ? `p_${base}` : base;
}
/** Le destinataire par défaut des modèles du suivi (Entretiens, Assurance locataire : le locataire ; PNO, taxe foncière : le propriétaire). PUR. */
export const pourDuSuivi = (c: CleSuiviReglable): 'locataire' | 'proprietaire' => (c === 'entretiens' || c === 'assurance_locataire' ? 'locataire' : 'proprietaire');
/**
 * 🔴🔴 (Arno, 03/12/2026) LE MENU VIVANT d'un suivi (« Modèle de mail utilisé », « Modèle de relance ») : le menu d'origine sans les modèles supprimés, plus les
 * modèles AJOUTÉS au suivi (et à lui seul). PUR.
 */
export function menuDuSuivi(c: CleSuiviReglable, biblio?: Bibliotheque | null): string[] {
  const origine = MODELES_DU_MENU[c].filter((m) => !estSupprime(biblio, cleModeleReglage(c, m, pourDuSuivi(c))));
  const ajoutes = (biblio?.modeles ?? []).filter((m) => m.origine === 'perso' && !m.supprime && biblio?.suivi === c).map((m) => m.cle);
  return [...origine, ...ajoutes];
}
/** La base d'une clé de modèle (« p_rappel » → « rappel »). PUR. */
export function baseDeModele(m: string): string { return m.startsWith('p_') ? m.slice(2) : m; }

// ── LE CALENDRIER RÉGLÉ ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type ReglagesCalendrier = Pick<ReglagesSuivi, 'joursAvant' | 'heureDebut' | 'heureFin' | 'reportJourOuvre'>;
/** Le jour du PREMIER mail d'une échéance : J-x, reporté au jour ouvré suivant si la case est cochée. PUR. */
export const jourDuPremierEnvoi = (dateAnniversaire: string, r: ReglagesCalendrier): string => {
  const j = ajouterJours(dateAnniversaire, -r.joursAvant);
  return r.reportJourOuvre ? jourOuvreAPartirDe(j) : j;
};
/** Un jour d'envoi : tout jour, ou un jour ouvré seulement si la case « jour ouvré suivant » est cochée. PUR. */
export const jourDEnvoiPossible = (jour: string, r: Pick<ReglagesSuivi, 'reportJourOuvre'>): boolean => !r.reportJourOuvre || estJourOuvre(jour);
/** Le créneau d'envoi : un jour d'envoi, de l'heure de début (incluse) à l'heure de fin (exclue), heure de Paris. PUR. */
export const dansLeCreneau = (m: { jour: string; heure: number }, r: ReglagesCalendrier): boolean =>
  jourDEnvoiPossible(m.jour, r) && m.heure >= r.heureDebut && m.heure < r.heureFin;
/** Le jour du prochain passage qui enverra : aujourd'hui si le créneau n'est pas passé, sinon le prochain jour d'envoi. PUR. */
export function jourDuProchainPassageRegle(m: { jour: string; heure: number }, r: ReglagesCalendrier): string {
  if (jourDEnvoiPossible(m.jour, r) && m.heure < r.heureFin) return m.jour;
  const lendemain = ajouterJours(m.jour, 1);
  return r.reportJourOuvre ? jourOuvreAPartirDe(lendemain) : lendemain;
}
/** Le texte du créneau : « entre 9 h et 11 h ». PUR. */
export const texteCreneau = (r: Pick<ReglagesSuivi, 'heureDebut' | 'heureFin'>): string => `entre ${r.heureDebut} h et ${r.heureFin} h`;
/** La phrase d'explication des relances, sous les champs. PUR. */
/**
 * 🔴🔴 (Arno, 03/12/2026) « Après l'envoi de « Rappel d'entretien », 3 relances au maximum partent automatiquement, une tous les 15 jours, avec le modèle
 * « Rappel d'entretien — Locataire ». Pour cette étape : 1 mail + 3 relances = 4 mails au maximum. Tout s'arrête dès que le justificatif est enregistré. »
 * N = 0 : « Aucune relance automatique après ce mail. » Le maximum est PAR SÉRIE (chaque mail de départ a la sienne). PUR.
 */
export const phraseRelance = (x: Pick<ReglageRelance, 'delaiJours' | 'maxRelances'>, noms?: { depart: string; relance: string }): string => {
  if (x.maxRelances <= 0) return 'Aucune relance automatique après ce mail.';
  const j = `${x.delaiJours === 1 ? 'chaque jour' : `une tous les ${x.delaiJours} jours`}`;
  const r = (n: number) => `${n} relance${n > 1 ? 's' : ''}`;
  const part = x.maxRelances > 1 ? 'partent' : 'part';
  if (noms === undefined) return `Après ce mail, ${r(x.maxRelances)} au maximum ${part} automatiquement, ${j}. Pour cette étape : 1 mail + ${r(x.maxRelances)} = ${x.maxRelances + 1} mails au maximum. Tout s’arrête dès que le justificatif est enregistré.`;
  return `Après l’envoi de « ${noms.depart} », ${r(x.maxRelances)} au maximum ${part} automatiquement, ${j}, avec le modèle « ${noms.relance} ». Pour cette étape : 1 mail + ${r(x.maxRelances)} = ${x.maxRelances + 1} mails au maximum. Tout s’arrête dès que le justificatif est enregistré.`;
};

/**
 * 🔴🔴 (Arno, 03/12/2026) LE PLAFOND ANTI-HARCÈLEMENT : le nombre de mails reçus par ce destinataire sur les `plafondJours` derniers jours (le jour compris),
 * automatiques et manuels confondus ; `atteint` : plus aucun envoi AUTOMATIQUE (un envoi manuel n'est jamais bloqué, il est averti). PUR.
 */
export function plafondDuDestinataire(mails: readonly { le: string }[], jour: string, r: Pick<ReglagesSuivi, 'plafondMails' | 'plafondJours'>): { nombre: number; atteint: boolean } {
  const debut = ajouterJoursPlafond(jour, -(r.plafondJours - 1));
  const nombre = mails.filter((m) => { const d = m.le.slice(0, 10); return d >= debut && d <= jour; }).length;
  return { nombre, atteint: nombre >= r.plafondMails };
}
const ajouterJoursPlafond = (d: string, n: number): string => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const motifPlafond = (r: Pick<ReglagesSuivi, 'plafondMails' | 'plafondJours'>): string => `relance non envoyée : plafond atteint (${r.plafondMails} mails en ${r.plafondJours} jours pour ce destinataire)`;
export const avertissementPlafond = (n: number, r: Pick<ReglagesSuivi, 'plafondJours'>): string => `Ce destinataire a déjà reçu ${n} mail${n > 1 ? 's' : ''} en ${r.plafondJours} jours.`;

/**
 * 🔴 (Arno, 03/12/2026) LA SAISIE D'UN CHAMP NUMÉRIQUE, REFUSÉE CLAIREMENT sous le champ : vide, négative, non entière, hors bornes. `null` : acceptée. PUR.
 * `bornes` : celles du champ (`BORNES`).
 */
export function erreurNombre(texte: string, bornes: readonly [number, number], unite = ''): string | null {
  const t = texte.trim();
  if (t === '') return 'Valeur obligatoire.';
  if (/^-/.test(t)) return 'Un nombre négatif n’est pas accepté.';
  if (!/^\d+$/.test(t)) return 'Un nombre entier est attendu (sans virgule).';
  const n = Number(t);
  return n < bornes[0] || n > bornes[1] ? `Entre ${bornes[0]} et ${bornes[1]}${unite !== '' ? ` ${unite}` : ''}.` : null;
}

// ── LA SAISIE ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const entier = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*-?\d+\s*$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) ? n : null;
};
const dans = (v: unknown, min: number, max: number): number | null => { const n = entier(v); return n !== null && n >= min && n <= max ? n : null; };
const dateReelle = (t: string): boolean => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m === null) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) && Number(m[1]) >= 2000;
};
export const BORNES = { joursAvant: [0, 365], heure: [0, 24], delai: [1, 365], max: [0, 20], periodicite: [1, 120], fenetre: [1, 180], cadence: [1, 365], plafondMails: [1, 50], plafondJours: [1, 365], ecart: BORNES_ECART } as const;

/**
 * Vérifie une saisie complète des réglages d'un suivi (la page envoie tout). Ce qui n'est pas dit garde la valeur `actuels`. Un modèle hors du menu du suivi, une
 * heure de fin avant celle de début, un nombre hors bornes : refusé, avec la raison en français. PUR.
 */
export function verifierReglages(c: CleSuiviReglable, brut: unknown, actuels: ReglagesSuivi,
  /** 🔴 (03/12/2026) le menu du suivi : ses modèles vivants (supprimés retirés, ajoutés compris) ; absent : le menu d'origine */ menuVivant?: readonly string[],
  biblioSaisie?: Bibliotheque | null): { ok: true; reglages: ReglagesSuivi } | { ok: false; motif: string } {
  const b = (brut ?? {}) as Record<string, unknown>;
  const menu = menuVivant ?? MODELES_DU_MENU[c];
  const val = <T>(k: string, lire: (v: unknown) => T | null, actuel: T, motif: string): T | { motif: string } => {
    if (!(k in b) || b[k] === undefined) return actuel;
    const x = lire(b[k]);
    return x === null ? { motif } : x;
  };
  const out: ReglagesSuivi = structuredClone(actuels);
  const champs: [keyof ReglagesSuivi, unknown][] = [
    ['joursAvant', val('joursAvant', (v) => dans(v, BORNES.joursAvant[0], BORNES.joursAvant[1]), actuels.joursAvant, `Le nombre de jours avant l’échéance est un nombre entier de ${BORNES.joursAvant[0]} à ${BORNES.joursAvant[1]}.`)],
    ['heureDebut', val('heureDebut', (v) => dans(v, 0, 23), actuels.heureDebut, 'L’heure de début est une heure entière de 0 à 23.')],
    ['heureFin', val('heureFin', (v) => dans(v, 1, 24), actuels.heureFin, 'L’heure de fin est une heure entière de 1 à 24.')],
    ['reportJourOuvre', val('reportJourOuvre', (v) => (typeof v === 'boolean' ? v : null), actuels.reportJourOuvre, 'La case « jour ouvré suivant » est cochée ou non.')],
    ['modelePremier', val('modelePremier', (v) => (typeof v === 'string' && menu.includes(v) ? v : null), actuels.modelePremier, 'Choisissez le modèle du premier mail dans la liste.')],
    ['plafondMails', val('plafondMails', (v) => dans(v, BORNES.plafondMails[0], BORNES.plafondMails[1]), actuels.plafondMails, `Le plafond est un nombre entier de mails, de ${BORNES.plafondMails[0]} à ${BORNES.plafondMails[1]}.`)],
    ['plafondJours', val('plafondJours', (v) => dans(v, BORNES.plafondJours[0], BORNES.plafondJours[1]), actuels.plafondJours, `La période du plafond est un nombre entier de jours, de ${BORNES.plafondJours[0]} à ${BORNES.plafondJours[1]}.`)],
    ['ecartMinJours', val('ecartMinJours', (v) => dans(v, BORNES.ecart[0], BORNES.ecart[1]), actuels.ecartMinJours, `L’écart minimum entre deux mails automatiques est un nombre entier de jours, de ${BORNES.ecart[0]} à ${BORNES.ecart[1]}.`)],
    ['cadenceAlerteJours', val('cadenceAlerteJours', (v) => dans(v, BORNES.cadence[0], BORNES.cadence[1]), actuels.cadenceAlerteJours, `La cadence des alertes est un nombre entier de jours, de ${BORNES.cadence[0]} à ${BORNES.cadence[1]}.`)],
  ];
  for (const [k, v] of champs) {
    if (v !== null && typeof v === 'object' && 'motif' in (v as object)) return { ok: false, motif: (v as { motif: string }).motif };
    (out as unknown as Record<string, unknown>)[k] = v;
  }
  if (out.heureFin <= out.heureDebut) return { ok: false, motif: 'L’heure de fin du créneau doit être après l’heure de début.' };
  // l'interrupteur des relances ne passe pas par l'enregistrement des réglages (il a sa confirmation) : la valeur actuelle est gardée
  out.relancesActives = actuels.relancesActives;
  if ('relances' in b && b.relances !== undefined) {
    if (!Array.isArray(b.relances)) return { ok: false, motif: 'Les réglages des relances sont illisibles.' };
    const parModele = new Map(b.relances.map((x) => [String((x as Record<string, unknown>)?.modele ?? ''), (x ?? {}) as Record<string, unknown>]));
    out.relances = [];
    for (const r of actuels.relances) {
      const x = parModele.get(r.modele);
      if (x === undefined) { out.relances.push({ ...r }); continue; }
      const libelle = libelleModeleReglage(c, r.modele, biblioSaisie);
      const delai = 'delaiJours' in x ? dans(x.delaiJours, BORNES.delai[0], BORNES.delai[1]) : r.delaiJours;
      if (delai === null) return { ok: false, motif: `« ${libelle} » : le délai de relance est un nombre entier de jours, de ${BORNES.delai[0]} à ${BORNES.delai[1]}.` };
      const max = 'maxRelances' in x ? dans(x.maxRelances, BORNES.max[0], BORNES.max[1]) : r.maxRelances;
      if (max === null) return { ok: false, motif: `« ${libelle} » : le nombre maximum de relances est un nombre entier de ${BORNES.max[0]} à ${BORNES.max[1]}.` };
      const modeleRelance = 'modeleRelance' in x ? (typeof x.modeleRelance === 'string' && menu.includes(x.modeleRelance) ? x.modeleRelance : null) : r.modeleRelance;
      if (modeleRelance === null) return { ok: false, motif: `« ${libelle} » : choisissez le modèle de relance dans la liste.` };
      const actif = 'actif' in x ? (typeof x.actif === 'boolean' ? x.actif : null) : r.actif;
      if (actif === null) return { ok: false, motif: `« ${libelle} » : la case « relance activée » est cochée ou non.` };
      out.relances.push({ modele: r.modele, delaiJours: delai, maxRelances: max, modeleRelance, ...(actif !== undefined ? { actif } : {}) });
    }
  }
  // 🔴🔴 (Arno, 04/12/2026) les chaînes d'escalade : une par destinataire du suivi ; la 1re étape reprend le premier mail (modèle, jours avant)
  if ('chaines' in b && b.chaines !== undefined) {
    if (!Array.isArray(b.chaines)) return { ok: false, motif: 'Les chaînes de relance sont illisibles.' };
    const lues: ChaineRelance[] = [];
    for (const pour of destinatairesDuSuivi(c)) {
      const x = (b.chaines as Record<string, unknown>[]).find((y) => y?.pour === pour);
      const actuelle = actuels.chaines.find((y) => y.pour === pour)!;
      if (x === undefined) { lues.push(avecPremierMail(actuelle, out)); continue; }
      const etapes = Array.isArray(x.etapes) ? (x.etapes as Record<string, unknown>[]).map((e) => ({ modele: typeof e?.modele === 'string' ? e.modele : '',
        delaiJours: typeof e?.delaiJours === 'number' ? e.delaiJours : Number.NaN, envois: e?.envois === null ? null : typeof e?.envois === 'number' ? e.envois : Number.NaN,
        // 🔴 (04/12/2026) la catégorie de la frise où le mail est rangé (contrôlée à l'écran contre la frise enregistrée)
        ...(typeof e?.categorie === 'string' && /^[a-z0-9_]{1,40}$/.test(e.categorie) ? { categorie: e.categorie } : {}),
        // 🔴🔴 (04/12/2026) la version « propriétaire » d'une suite commune
        ...(pour === 'commun' && typeof e?.modeleProprietaire === 'string' ? { modeleProprietaire: e.modeleProprietaire } : {}) })) : [];
      // 🔴🔴 (04/12/2026) alignée sur la bibliothèque AVANT le contrôle : une relance devenue premier mail en sort, l'ancien premier y rentre, une étape qui
      //    n'est pas une relance du suivi est écartée (la chaîne = la bibliothèque)
      const ch = alignerChainesDuSuivi(c, [avecPremierMail({ pour, etapes, renvoiJours: typeof x.renvoiJours === 'number' ? x.renvoiJours : Number.NaN }, out)], out, configDeDepart(c), biblioSaisie)[0];
      const err = erreursChaine(ch, modelesPermisChaine(c, pour, biblioSaisie), (m) => coteDuModeleSuivi(c, m, pour, biblioSaisie),
        pour === 'commun' ? { permis: modelesPermisChaine(c, 'proprietaire', biblioSaisie), cote: (m) => coteDuModeleSuivi(c, m, 'proprietaire', biblioSaisie) } : undefined);
      // 🔴🔴 (Arno, 04/12/2026) le calendrier : un mail « avant » au plus tard la veille, l'écart minimum entre deux mails automatiques (la même règle que l'écran)
      Object.assign(err, Object.fromEntries(Object.entries(erreursCalendrier(ch, out, (m) => coteDuModeleSuivi(c, m, pour, biblioSaisie), c === 'taxe_fonciere' ? 'l’échéance' : 'la date anniversaire'))
        .filter(([k]) => err[k] === undefined)));
      const premiere = Object.values(err)[0];
      if (premiere !== undefined) return { ok: false, motif: `Relances (${pour === 'commun' ? 'locataire ou propriétaire' : pour === 'locataire' ? 'locataire' : 'propriétaire'}) : ${premiere}` };
      lues.push(ch);
    }
    out.chaines = lues;
  } else out.chaines = alignerChainesDuSuivi(c, actuels.chaines.map((ch) => avecPremierMail(ch, out)), out, configDeDepart(c), biblioSaisie);
  if ('periodicites' in b && b.periodicites !== undefined) {
    const p = (b.periodicites ?? {}) as Record<string, unknown>;
    for (const k of Object.keys(actuels.periodicites)) {
      if (!(k in p)) continue;
      const n = dans(p[k], BORNES.periodicite[0], BORNES.periodicite[1]);
      if (n === null) return { ok: false, motif: `${LIBELLES_PERIODICITE[k] ?? k} : la périodicité est un nombre entier de mois, de ${BORNES.periodicite[0]} à ${BORNES.periodicite[1]}.` };
      out.periodicites[k] = n;
    }
  }
  if (c === 'taxe_fonciere') {
    if ('echeanceMoisJour' in b && b.echeanceMoisJour !== undefined) {
      const t = typeof b.echeanceMoisJour === 'string' ? b.echeanceMoisJour.trim() : '';
      if (!/^\d{2}-\d{2}$/.test(t) || !dateReelle(`2024-${t}`)) return { ok: false, motif: 'L’échéance de la taxe foncière est un jour et un mois réels (JJ/MM).' };
      out.echeanceMoisJour = t;
    }
    if ('joursFenetre' in b && b.joursFenetre !== undefined) {
      const n = dans(b.joursFenetre, BORNES.fenetre[0], BORNES.fenetre[1]);
      if (n === null) return { ok: false, motif: `L’ouverture de l’avis de l’année est un nombre entier de jours, de ${BORNES.fenetre[0]} à ${BORNES.fenetre[1]}.` };
      out.joursFenetre = n;
    }
    if ('lancement' in b && b.lancement !== undefined) {
      const t = typeof b.lancement === 'string' ? b.lancement.trim() : '';
      if (!dateReelle(t)) return { ok: false, motif: 'La date de lancement du calendrier est une date réelle.' };
      out.lancement = t;
    }
    // 🔴🔴 (Arno, 04/12/2026, 552) la bascule de l'année de l'avis et la période de transition : jours et mois réels, la bascule ENTRE le début et la fin
    for (const [k, nom] of [['tfBascule', 'La date de bascule de l’année de l’avis'], ['tfTransitionDebut', 'Le début de la période de transition'], ['tfTransitionFin', 'La fin de la période de transition']] as const) {
      if (!(k in b) || b[k] === undefined) continue;
      const t = typeof b[k] === 'string' ? (b[k] as string).trim() : '';
      if (!moisJourValide(t)) return { ok: false, motif: `${nom} est un jour et un mois réels (JJ/MM).` };
      out[k] = t;
    }
    const incoherence = incoherenceReglageAnneeTf({ bascule: out.tfBascule ?? REGLAGE_ANNEE_TF_DEFAUT.bascule, debut: out.tfTransitionDebut ?? REGLAGE_ANNEE_TF_DEFAUT.debut,
      fin: out.tfTransitionFin ?? REGLAGE_ANNEE_TF_DEFAUT.fin });
    if (incoherence !== null) return { ok: false, motif: incoherence };
  }
  return { ok: true, reglages: out };
}

// ── LA TRAÇABILITÉ : « qui, quand, ancienne → nouvelle valeur » ───────────────────────────────────────────────────────────────────────────────────────
const ouiNon = (v: boolean): string => (v ? 'oui' : 'non');
const jjmm = (md: string | null): string => (md === null ? '—' : `${md.slice(3, 5)}/${md.slice(0, 2)}`);
const dateFr = (d: string | null): string => (d === null ? '—' : d.split('-').reverse().join('/'));

/** Les changements d'une saisie, un par champ : { champ (clé stable), libellé, ancienne, nouvelle } (rien : aucune ligne au journal). PUR. */
export function differencesReglages(c: CleSuiviReglable, avant: ReglagesSuivi, apres: ReglagesSuivi, biblio?: Bibliotheque | null): { champ: string; libelle: string; ancienne: string; nouvelle: string }[] {
  const out: { champ: string; libelle: string; ancienne: string; nouvelle: string }[] = [];
  const pousse = (champ: string, libelle: string, a: string, n: string): void => { if (a !== n) out.push({ champ, libelle, ancienne: a, nouvelle: n }); };
  pousse('joursAvant', 'Premier mail : jours avant l’échéance', String(avant.joursAvant), String(apres.joursAvant));
  pousse('heureDebut', 'Premier mail : heure de début', `${avant.heureDebut} h`, `${apres.heureDebut} h`);
  pousse('heureFin', 'Premier mail : heure de fin', `${avant.heureFin} h`, `${apres.heureFin} h`);
  pousse('reportJourOuvre', 'Premier mail : jour ouvré suivant', ouiNon(avant.reportJourOuvre), ouiNon(apres.reportJourOuvre));
  pousse('modelePremier', 'Premier mail : modèle', libelleModeleReglage(c, avant.modelePremier, biblio), libelleModeleReglage(c, apres.modelePremier, biblio));
  pousse('relancesActives', 'Relances automatiques', avant.relancesActives ? 'activées' : 'désactivées', apres.relancesActives ? 'activées' : 'désactivées');
  for (const r of apres.relances) {
    const a = avant.relances.find((x) => x.modele === r.modele);
    if (a === undefined) continue;
    const l = libelleModeleReglage(c, r.modele, biblio);
    pousse(`relance.${r.modele}.delaiJours`, `Relance « ${l} » : délai (jours)`, String(a.delaiJours), String(r.delaiJours));
    pousse(`relance.${r.modele}.maxRelances`, `Relance « ${l} » : maximum`, String(a.maxRelances), String(r.maxRelances));
    pousse(`relance.${r.modele}.modeleRelance`, `Relance « ${l} » : modèle de relance`, libelleModeleReglage(c, a.modeleRelance, biblio), libelleModeleReglage(c, r.modeleRelance, biblio));
    pousse(`relance.${r.modele}.actif`, `Relance « ${l} » : relance du modèle`, a.actif === false ? 'désactivée' : 'activée', r.actif === false ? 'désactivée' : 'activée');
  }
  for (const k of Object.keys(apres.periodicites)) {
    pousse(`periodicite.${k}`, `Périodicité par défaut : ${LIBELLES_PERIODICITE[k] ?? k} (mois)`, String(avant.periodicites[k] ?? '—'), String(apres.periodicites[k]));
  }
  pousse('echeanceMoisJour', 'Échéance de la taxe foncière', jjmm(avant.echeanceMoisJour), jjmm(apres.echeanceMoisJour));
  pousse('joursFenetre', 'Ouverture de l’avis de l’année (jours avant l’échéance)', String(avant.joursFenetre ?? '—'), String(apres.joursFenetre ?? '—'));
  pousse('lancement', 'Lancement du calendrier', dateFr(avant.lancement), dateFr(apres.lancement));
  pousse('tfBascule', 'Date de bascule de l’année de l’avis', jjmm(avant.tfBascule ?? null), jjmm(apres.tfBascule ?? null));
  pousse('tfTransitionDebut', 'Début de la période de transition', jjmm(avant.tfTransitionDebut ?? null), jjmm(apres.tfTransitionDebut ?? null));
  pousse('tfTransitionFin', 'Fin de la période de transition', jjmm(avant.tfTransitionFin ?? null), jjmm(apres.tfTransitionFin ?? null));
  pousse('cadenceAlerteJours', 'Alertes au service gestion : tous les (jours)', String(avant.cadenceAlerteJours), String(apres.cadenceAlerteJours));
  pousse('plafondMails', 'Plafond : mails au maximum par destinataire', String(avant.plafondMails), String(apres.plafondMails));
  pousse('plafondJours', 'Plafond : sur (jours)', String(avant.plafondJours), String(apres.plafondJours));
  pousse('ecartMinJours', 'Écart minimum entre deux mails automatiques (jours)', String(avant.ecartMinJours), String(apres.ecartMinJours));
  // 🔴🔴 (04/12/2026) une ligne par chaîne modifiée, en clair : « ① Rappel d’entretien (45 j avant) → ② … »
  for (const ch of apres.chaines) {
    const a = avant.chaines.find((x) => x.pour === ch.pour);
    // la 1re étape (le premier mail) a déjà ses lignes (« Premier mail : modèle », « … jours avant ») : comparée sur les mêmes valeurs, elle n'en ajoute pas
    const dit = (x: ChaineRelance | undefined): string => (x === undefined ? '—' : texteChaine(c, avecPremierMail(x, apres), biblio));
    pousse(`chaine.${ch.pour}`, `Relances automatiques (${ch.pour === 'commun' ? 'locataire ou propriétaire' : ch.pour === 'locataire' ? 'locataire' : 'propriétaire'})`, dit(a), dit(ch));
  }
  return out;
}

/** La périodicité par défaut d'une échéance : celle du type (Entretiens), ou la périodicité commune du suivi ; 12 en dernier recours. PUR. */
export const periodiciteParDefaut = (r: Pick<ReglagesSuivi, 'periodicites'>, sorte?: string): number =>
  (sorte !== undefined ? r.periodicites[sorte] : undefined) ?? r.periodicites.defaut ?? 12;

/** Une chaîne en une ligne (le journal, l'écran) : « ① Rappel d’entretien (1 envoi, 45 j avant la date) → ② … (puis tous les 15 j, 3 fois) ». PUR. */
export function texteChaine(c: CleSuiviReglable, ch: ChaineRelance, biblio?: Bibliotheque | null): string {
  const n = ch.etapes.length;
  const iApres = ch.etapes.findIndex((e, k) => k > 0 && coteDuModeleSuivi(c, e.modele, ch.pour, biblio) === 'apres');
  return ch.etapes.map((e, k) => {
    const nom = libelleEtape(c, e.modele, ch.pour, biblio);
    // 🔴 (04/12/2026) l'ancrage : avant la date (le 1er), après la date (le 1er après le mur), après le précédent (les autres)
    // 🔴 (Arno, 04/12/2026) « avant la date anniversaire » ; la taxe foncière : « avant l’échéance »
    const laDate = c === 'taxe_fonciere' ? 'l’échéance' : 'la date anniversaire';
    const quand = k === 0 ? `${e.delaiJours} j avant ${laDate}` : k === iApres ? `${e.delaiJours} j après ${laDate}` : `${e.delaiJours} j après`;
    // 🔴 (04/12/2026) une suite commune : « Rappel d’entretien / propriétaire : Rappel d’entretien (propriétaire) »
    const nomP = ch.pour === 'commun' ? ` / propriétaire : ${libelleEtape(c, e.modeleProprietaire ?? e.modele, 'proprietaire', biblio)}` : '';
    if (k < n - 1) return `${'①②③④⑤⑥⑦⑧⑨⑩'[k] ?? `${k + 1}.`} ${nom}${nomP} (${e.envois ?? 1} envoi${(e.envois ?? 1) > 1 ? 's' : ''}, ${quand})`;
    return `${'①②③④⑤⑥⑦⑧⑨⑩'[k] ?? `${k + 1}.`} ${nom}${nomP} (${quand} ; puis tous les ${ch.renvoiJours} j, ${e.envois === null ? 'sans limite' : `${e.envois} fois`})`;
  }).join(' → ');
}

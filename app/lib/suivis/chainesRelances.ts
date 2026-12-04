/**
 * ══ 🔴🔴 LA CHAÎNE D'ESCALADE DES RELANCES (Arno, 04/12/2026) — remplace les « séries par modèle » du 03/12. PUR (lisible par l'écran). ══════════════════
 * Constat d'Arno : « avec une série de N relances après CHAQUE modèle, les relances s'empilent — un truc de fou pour le destinataire ». Décision : par défaut,
 * chaque mail prérempli ne part qu'UNE fois ; seul le DERNIER mail de la chaîne peut être renvoyé (N fois, ou sans limite), à un délai réglable.
 *   · UNE chaîne par suivi ET par type de destinataire (locataire / propriétaire) : une liste ordonnée d'étapes, chacune un modèle prérempli de ce suivi et de ce
 *     destinataire, son délai (la 1re : jours AVANT la date anniversaire ; les suivantes : jours APRÈS l'envoi précédent), son nombre d'envois (1 par défaut) ;
 *   · la DERNIÈRE étape : « Renvoyer ce mail tous les [D] jours », « [N] fois » (N envois en tout) ou « sans limite » ;
 *   · LA 1RE ÉTAPE EST LE PREMIER MAIL de la carte 1 (« Envoi automatique du premier mail ») : son modèle et son délai SONT `modelePremier` et `joursAvant`
 *     (une seule source ; l'écran les édite au même endroit) ;
 *   · les étapes « avant la date » n'utilisent que des modèles « Avant date anniversaire » (et la « Demande initiale », proposée partout — le mail du 15 septembre
 *     de la taxe foncière) ; les étapes « après la date », que des modèles « Après date anniversaire / urgence » ; la date passée, les étapes « avant » qui restent
 *     sont SAUTÉES ;
 *   · les modèles d'origine sont rangés par leur clé de BASE (« rappel » vaut « p_rappel » pour le propriétaire) ; un modèle ajouté par sa clé (« p_perso_3 »).
 */
import { indiceTemporel, type ConfigCategories } from './categoriesSuivi';
import { ajouterJours, joursAvant, jourOuvreAPartirDe } from './moteurSuivi';

/** La base d'une clé de modèle (« p_rappel » → « rappel ») — la même règle que `reglagesSuivis.baseDeModele` (ce module ne l'importe pas : pas de cycle). PUR. */
const baseDeModele = (m: string): string => (m.startsWith('p_') ? m.slice(2) : m);

/** 🔴🔴 (04/12/2026) « commun » : UNE suite pour un suivi à deux destinataires (Entretiens) — chaque mail a sa version locataire ET sa version propriétaire */
export type PourChaine = 'locataire' | 'proprietaire' | 'commun';
export type CoteEtape = 'avant' | 'apres';
export interface EtapeChaine {
  modele: string;
  /** 1re étape : jours AVANT la date anniversaire (= `joursAvant`) ; suivantes : jours APRÈS l'envoi précédent */ delaiJours: number;
  /** le nombre d'envois de ce mail ; la DERNIÈRE étape : `null` = sans limite */ envois: number | null;
  /**
   * 🔴🔴 (Arno, 04/12/2026) la CATÉGORIE de la frise (enregistrée) où ce mail est rangé ; absente : une chaîne d'avant (546), rangée à la lecture
   * (`rangerChaine`). L'ANCRAGE du délai suit le rangement : le 1er mail de la chaîne, X jours AVANT la date ; le 1er mail après la date, X jours APRÈS la
   * date ; les autres, X jours après le mail précédent.
   */
  categorie?: string;
  /** 🔴🔴 (Arno, 04/12/2026) une suite COMMUNE (`pour: 'commun'`) : la version « propriétaire » du mail (absente : la même base que `modele`) */
  modeleProprietaire?: string;
}
export interface ChaineRelance { pour: PourChaine; etapes: EtapeChaine[]; /** la dernière étape : renvoyée tous les N jours */ renvoiJours: number }

export const DELAI_ETAPE_DEFAUT = 15;
export const RENVOI_JOURS_DEFAUT = 15;
export const ENVOIS_DERNIERE_DEFAUT = 3;
export const BORNES_CHAINE = { delai: [1, 365], envois: [1, 20], renvoiJours: [1, 365], renvoiMax: [1, 50] } as const;

/** Le côté d'un modèle par défaut (sans bibliothèque) : « après la date » pour les urgences (`depasse…`), sinon « avant ». PUR. */
export const coteParDefaut = (m: string): CoteEtape => (/^depasse/.test(baseDeModele(m)) ? 'apres' : 'avant');

/** Un mail (sa clé réelle, « p_rappel ») est-il celui de l'étape (sa base, « rappel », ou une clé de modèle ajouté) ? PUR. */
export const memeModele = (cleMail: string | null, etape: string): boolean => cleMail !== null && (cleMail === etape || baseDeModele(cleMail) === baseDeModele(etape));

/** Les destinataires d'un suivi qui ont une chaîne : Entretiens, les deux ; Assurance locataire, le locataire ; PNO et taxe foncière, le propriétaire. PUR. */
export function destinatairesDuSuivi(c: string): PourChaine[] {
  // 🔴🔴 (Arno, 04/12/2026) un sujet = un seul destinataire : les Entretiens n'ont plus qu'UNE suite, à deux versions
  return c === 'entretiens' ? ['commun'] : c === 'assurance_locataire' ? ['locataire'] : ['proprietaire'];
}
/** Les destinataires RÉELS d'un suivi (les modèles, les envois) : Entretiens, le locataire et le propriétaire. PUR. */
export function destinatairesReelsDuSuivi(c: string): ('locataire' | 'proprietaire')[] {
  return c === 'entretiens' ? ['locataire', 'proprietaire'] : c === 'assurance_locataire' ? ['locataire'] : ['proprietaire'];
}
/** Le modèle d'un mail pour un destinataire : la version « propriétaire » d'une suite commune, sinon le modèle. PUR. */
export const modelePour = (e: EtapeChaine, pour: 'locataire' | 'proprietaire'): string => (pour === 'proprietaire' && e.modeleProprietaire !== undefined ? e.modeleProprietaire : e.modele);

/**
 * LA CHAÎNE DE DÉPART, tirée des réglages d'avant : le premier mail (son modèle, `joursAvant`), puis les modèles « Avant date anniversaire » qui le suivent dans
 * l'ordre du suivi, puis le premier modèle « Après date anniversaire / urgence » ; 1 envoi chacun ; le délai d'une étape = l'ancien délai de relance du modèle
 * PRÉCÉDENT ; la dernière renvoyée selon son ancien réglage (délai, maximum). PUR.
 */
export function chaineDeDepart(pour: PourChaine, r: { modelePremier: string; joursAvant: number; relances: readonly { modele: string; delaiJours: number; maxRelances: number }[] },
  ordreAvant: readonly string[], premiereUrgence: string | null): ChaineRelance {
  const i = ordreAvant.indexOf(r.modelePremier);
  const avant = i >= 0 ? ordreAvant.slice(i) : [r.modelePremier, ...ordreAvant.filter((x) => x !== r.modelePremier)];
  const bases = [...avant, ...(premiereUrgence !== null ? [premiereUrgence] : [])];
  const reglage = (m: string) => r.relances.find((x) => x.modele === m);
  const etapes: EtapeChaine[] = bases.map((m, k) => ({ modele: m, delaiJours: k === 0 ? r.joursAvant : (reglage(bases[k - 1])?.delaiJours ?? DELAI_ETAPE_DEFAUT), envois: 1 }));
  const der = reglage(bases[bases.length - 1]);
  etapes[etapes.length - 1].envois = der?.maxRelances !== undefined && der.maxRelances > 0 ? der.maxRelances : ENVOIS_DERNIERE_DEFAUT;
  return { pour, etapes, renvoiJours: der?.delaiJours ?? RENVOI_JOURS_DEFAUT };
}

// ── 🔴🔴 (Arno, 04/12/2026) LA CHAÎNE = LA BIBLIOTHÈQUE ─────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * « Tout modèle prérempli qui suit la demande initiale est une RELANCE : catégories « Avant date anniversaire » (hors premier mail) et « Après date
 * anniversaire ». Les modèles « Suite à un appel » ne sont pas des relances. » Un modèle de relance de la bibliothèque, rangé comme la chaîne (clé de base, ou clé
 * d'un modèle ajouté), et son côté du mur.
 */
export interface RelanceBibliotheque { cle: string; cote: CoteEtape }
/** Le délai par défaut d'un mail ajouté : 15 jours après le précédent ; le premier après le mur, 1 jour après la date. */
export const DELAI_PREMIER_APRES_DEFAUT = 1;

/** 🔴🔴 (Arno, 04/12/2026) l'ÉCART MINIMUM par défaut entre deux mails AUTOMATIQUES au même destinataire (renvois et passage du mur compris), en jours. */
export const ECART_MIN_DEFAUT = 7;
export const BORNES_ECART = [1, 365] as const;

/**
 * 🔴🔴 LA CHAÎNE DE DÉPART D'UNE BIBLIOTHÈQUE : le premier mail (`joursAvant` avant la date), puis CHAQUE modèle de relance dans l'ordre de la bibliothèque —
 * ceux d'avant le mur (15 jours après le précédent), puis ceux d'après (le premier 1 jour après la date, les suivants 15 jours après le précédent) — chacun
 * envoyé UNE fois ; le DERNIER renvoyé tous les 15 jours, 3 envois au total. 🔴🔴 (Arno, 04/12/2026) RECALÉE pour respecter le calendrier
 * (`erreursCalendrier`) : si les mails « avant » à 15 jours d'écart finiraient trop près de la date (le dernier doit partir au plus tard la veille, et au moins
 * `ecartMinJours` avant le premier mail « après », 1 jour après la date), ils sont espacés de `ecartMinJours` (Assurance locataire : J-15, puis J-8). PUR.
 */
export function chaineDeBibliotheque(pour: PourChaine, premier: { modele: string; joursAvant: number }, relances: readonly RelanceBibliotheque[],
  ecartMinJours: number = ECART_MIN_DEFAUT): ChaineRelance {
  const avant = relances.filter((x) => x.cote === 'avant' && baseDeModele(x.cle) !== baseDeModele(premier.modele));
  const apres = relances.filter((x) => x.cote === 'apres');
  // le dernier mail « avant » : au plus tard `ecartMinJours` jours avant le premier « après » (J+1), et la veille de la date
  const limite = Math.min(-1, (apres.length > 0 ? DELAI_PREMIER_APRES_DEFAUT : 0) - ecartMinJours);
  const tient = (d: number): boolean => avant.length === 0 || -premier.joursAvant + avant.length * d <= limite;
  const delaiAvant = tient(DELAI_ETAPE_DEFAUT) ? DELAI_ETAPE_DEFAUT : ecartMinJours;
  const etapes: EtapeChaine[] = [{ modele: premier.modele, delaiJours: premier.joursAvant, envois: 1 },
    ...avant.map((x) => ({ modele: x.cle, delaiJours: delaiAvant, envois: 1 })),
    ...apres.map((x, i) => ({ modele: x.cle, delaiJours: i === 0 ? DELAI_PREMIER_APRES_DEFAUT : DELAI_ETAPE_DEFAUT, envois: 1 }))];
  if (etapes.length > 1) etapes[etapes.length - 1].envois = ENVOIS_DERNIERE_DEFAUT;
  return { pour, etapes, renvoiJours: RENVOI_JOURS_DEFAUT };
}

/**
 * 🔴🔴 ALIGNER UNE CHAÎNE SUR LA BIBLIOTHÈQUE : le premier mail reste en tête ; les étapes dont le modèle n'est plus une relance (supprimé, passé en « Suite à
 * un appel » ou « Demande initiale ») sont RETIRÉES ; chaque relance absente ENTRE à sa place — à la fin de son côté du mur — avec le délai par défaut (15
 * jours, ou 1 jour après la date pour le premier après le mur) ; l'ordre des étapes présentes est gardé (UN seul ordre : celui de la chaîne). La RÉPÉTITION
 * (« tous les D jours », « N envois » / « sans limite ») est TOUJOURS sur le dernier : un nouveau dernier la reprend, l'ancien repasse à 1 envoi. Les étapes
 * neuves n'ont pas de catégorie (`rangerManquantes` la calcule). `versionProprietaire` : la version « propriétaire » d'une étape neuve d'une suite commune
 * (`undefined` : manquante). Rend la chaîne d'entrée telle quelle si rien ne change. PUR.
 */
export function alignerChaine(ch: ChaineRelance, relances: readonly RelanceBibliotheque[], versionProprietaire: (cle: string) => string | undefined = (x) => x): ChaineRelance {
  if (ch.etapes.length === 0) return ch;
  const [premier, ...reste] = ch.etapes;
  const estRelance = new Map(relances.filter((x) => baseDeModele(x.cle) !== baseDeModele(premier.modele)).map((x) => [baseDeModele(x.cle), x]));
  const gardees = reste.filter((e) => { const r = estRelance.get(baseDeModele(e.modele)); return r !== undefined; });
  const presentes = new Set(gardees.map((e) => baseDeModele(e.modele)));
  const coteDe = (m: string): CoteEtape => estRelance.get(baseDeModele(m))?.cote ?? 'avant';
  const avant = gardees.filter((e) => coteDe(e.modele) === 'avant');
  const apres = gardees.filter((e) => coteDe(e.modele) === 'apres');
  const neuve = (x: RelanceBibliotheque, premiereApres: boolean): EtapeChaine => ({ modele: x.cle, delaiJours: premiereApres ? DELAI_PREMIER_APRES_DEFAUT : DELAI_ETAPE_DEFAUT, envois: 1,
    ...(ch.pour === 'commun' ? (() => { const v = versionProprietaire(x.cle); return v === undefined ? {} : { modeleProprietaire: v }; })() : {}) });
  for (const x of relances) {
    if (presentes.has(baseDeModele(x.cle)) || baseDeModele(x.cle) === baseDeModele(premier.modele)) continue;
    if (x.cote === 'avant') avant.push(neuve(x, false)); else apres.push(neuve(x, apres.length === 0));
    presentes.add(baseDeModele(x.cle));
  }
  const etapes = [premier, ...avant, ...apres];
  const memes = etapes.length === ch.etapes.length && etapes.every((e, k) => e === ch.etapes[k]);
  if (memes) return ch;
  // la répétition reste sur le DERNIER : l'ancien dernier (s'il est encore là) repasse à 1 envoi, le nouveau dernier reprend ses envois
  const ancienDernier = ch.etapes[ch.etapes.length - 1];
  const nouveauDernier = etapes[etapes.length - 1];
  if (etapes.length > 1 && nouveauDernier !== ancienDernier) {
    const repetition = ch.etapes.length > 1 ? ancienDernier.envois : ENVOIS_DERNIERE_DEFAUT;
    return { ...ch, etapes: etapes.map((e, k) => (k === etapes.length - 1 ? { ...e, envois: repetition } : e === ancienDernier ? { ...e, envois: 1 } : e)) };
  }
  return { ...ch, etapes };
}

/**
 * 🔴🔴 (Arno, 04/12/2026) UN MODÈLE QUI CHANGE DE CÔTÉ DU MUR (« Avant » ↔ « Après date anniversaire ») : retiré de sa place (s'il était le dernier, le
 * précédent reprend sa répétition), l'alignement le rajoute comme un mail neuf à la fin de son nouveau côté (délai et catégorie de la frise par défaut). PUR.
 */
export function retirerAvantChangementDeCote(ch: ChaineRelance, modele: string): ChaineRelance {
  // (une suite commune : « p_relance » et « relance » sont la même étape — les deux versions changent de catégorie ensemble, `jumelleDe`)
  const b = baseDeModele(modele);
  const k = ch.etapes.findIndex((e, j) => j > 0 && baseDeModele(e.modele) === b);
  if (k < 0) return ch;
  const etapes = ch.etapes.filter((_, j) => j !== k);
  if (k === ch.etapes.length - 1 && etapes.length > 1) etapes[etapes.length - 1] = { ...etapes[etapes.length - 1], envois: ch.etapes[k].envois };
  return { ...ch, etapes };
}
/** Le changement de catégorie fait-il changer le modèle de CÔTÉ du mur (il reste une relance, mais passe de l'autre côté de la date) ? PUR. */
export const changeDeCote = (de: string, vers: string): boolean => de !== vers && ['rappel', 'urgence'].includes(de) && ['rappel', 'urgence'].includes(vers);

/** Les étapes SANS catégorie (neuves) rangées dans celle où tombe leur date (calcul en jours, du bon côté du mur) ; les autres inchangées. PUR. */
export function rangerManquantes(ch: ChaineRelance, config: ConfigCategories, r: { joursAvant: number }, cote: (m: string) => CoteEtape = coteParDefaut): ChaineRelance {
  if (ch.etapes.every((e) => e.categorie !== undefined)) return ch;
  const ref = '2000-07-01'; // une date sans importance : seuls les écarts en jours comptent
  const dates = datesExemple(ch, ref, { joursAvant: r.joursAvant, reportJourOuvre: false }, cote);
  return { ...ch, etapes: ch.etapes.map((e, k) => {
    if (e.categorie !== undefined) return e;
    const ecart = joursAvant(ref, dates[k]); // jours AVANT la date (négatif : après)
    const jour = ajouterJours(ref, cote(e.modele) === 'avant' ? Math.min(-ecart, 0) : Math.max(-ecart, 1));
    return { ...e, categorie: categorieDuJour(config, ref, jour) };
  }) };
}

/** 🔴🔴 (04/12/2026) Les étapes d'une suite commune dont la version « propriétaire » MANQUE (aucun modèle propriétaire de cette relance) : leurs indices. PUR. */
export function versionsProprietaireManquantes(ch: ChaineRelance, permisProprietaire: readonly string[]): number[] {
  if (ch.pour !== 'commun') return [];
  return ch.etapes.flatMap((e, k) => (k > 0 && e.modeleProprietaire === undefined && !permisProprietaire.includes(e.modele) ? [k] : []));
}

/** La 1re étape EST le premier mail (carte 1) : son modèle et son délai repris des réglages. PUR. */
export function avecPremierMail(ch: ChaineRelance, r: { modelePremier: string; joursAvant: number }): ChaineRelance {
  if (ch.etapes.length === 0) return { ...ch, etapes: [{ modele: r.modelePremier, delaiJours: r.joursAvant, envois: 1 }] };
  return { ...ch, etapes: ch.etapes.map((e, k) => (k === 0 ? { ...e, modele: r.modelePremier, delaiJours: r.joursAvant } : e)) };
}

/** Le nombre d'envois PERMIS d'une étape (la dernière sans limite : l'infini). PUR. */
export const envoisPermis = (ch: ChaineRelance, k: number): number => {
  const e = ch.etapes[k];
  if (e.envois === null) return k === ch.etapes.length - 1 ? Number.POSITIVE_INFINITY : 1;
  return e.envois;
};

/**
 * LES ERREURS D'UNE CHAÎNE (clé du champ → phrase), ou rien. Les modèles permis de chaque côté (`permis`) ; la 1re étape (le premier mail) se contrôle dans
 * la carte 1 (son délai). PUR.
 */
export function erreursChaine(ch: ChaineRelance, permis: { avant: readonly string[]; apres: readonly string[] }, cote: (m: string) => CoteEtape = coteParDefaut,
  /** 🔴 (04/12/2026) une suite commune : les modèles permis de la version « propriétaire », et leur côté */
  proprietaire?: { permis: { avant: readonly string[]; apres: readonly string[] }; cote: (m: string) => CoteEtape }): Record<string, string> {
  const e: Record<string, string> = {};
  const p = `chaine.${ch.pour}`;
  const entier = (v: number | null, [a, b]: readonly [number, number]): boolean => v !== null && Number.isInteger(v) && v >= a && v <= b;
  if (ch.etapes.length === 0) e[p] = 'La chaîne a au moins une étape : le premier mail.';
  const vus = new Set<string>();
  let apres = false;
  ch.etapes.forEach((x, k) => {
    const dernier = k === ch.etapes.length - 1;
    const c = cote(x.modele);
    if (![...permis.avant, ...permis.apres].includes(x.modele)) e[`${p}.${k}.modele`] = 'Choisissez un modèle de ce suivi pour ce destinataire.';
    else if (vus.has(baseDeModele(x.modele))) e[`${p}.${k}.modele`] = 'Ce modèle est déjà dans la chaîne : chaque mail prérempli n’y figure qu’une fois.';
    else if (c === 'avant' && apres) e[`${p}.${k}.modele`] = 'Un mail « avant la date » ne peut pas suivre un mail « après la date » : déplacez-le avant la date anniversaire.';
    vus.add(baseDeModele(x.modele));
    if (c === 'apres') apres = true;
    if (k > 0 && !entier(x.delaiJours, BORNES_CHAINE.delai)) e[`${p}.${k}.delaiJours`] = `Un nombre entier de jours, de ${BORNES_CHAINE.delai[0]} à ${BORNES_CHAINE.delai[1]}.`;
    if (dernier) { if (x.envois !== null && !entier(x.envois, BORNES_CHAINE.renvoiMax)) e[`${p}.${k}.envois`] = `Un nombre entier de fois, de ${BORNES_CHAINE.renvoiMax[0]} à ${BORNES_CHAINE.renvoiMax[1]}, ou « sans limite ».`; }
    else if (!entier(x.envois, BORNES_CHAINE.envois)) e[`${p}.${k}.envois`] = `Un nombre entier d’envois, de ${BORNES_CHAINE.envois[0]} à ${BORNES_CHAINE.envois[1]}.`;
  });
  // 🔴🔴 (04/12/2026) la version « propriétaire » d'une suite commune : un modèle propriétaire permis, du même côté de la date que la version locataire, une fois
  if (ch.pour === 'commun' && proprietaire !== undefined) {
    const vusP = new Set<string>();
    ch.etapes.forEach((x, k) => {
      if (k === 0) return; // le premier mail : la carte 1 (la même base pour les deux)
      const m = x.modeleProprietaire ?? x.modele;
      const cle = `${p}.${k}.modeleProprietaire`;
      // 🔴🔴 (04/12/2026) une version « propriétaire » MANQUANTE (aucun modèle propriétaire pour cette relance) : signalée en orange, elle ne bloque pas
      if (x.modeleProprietaire === undefined && ![...proprietaire.permis.avant, ...proprietaire.permis.apres].includes(m)) return;
      if (![...proprietaire.permis.avant, ...proprietaire.permis.apres].includes(m)) e[cle] = 'Choisissez un modèle « propriétaire » de ce suivi.';
      else if (vusP.has(baseDeModele(m))) e[cle] = 'Ce modèle « propriétaire » est déjà dans la suite : chaque mail prérempli n’y figure qu’une fois.';
      else if (proprietaire.cote(m) !== cote(x.modele)) e[cle] = 'Les deux versions d’un même mail sont du même côté de la date anniversaire.';
      vusP.add(baseDeModele(m));
    });
  }
  if (!entier(ch.renvoiJours, BORNES_CHAINE.renvoiJours)) e[`${p}.renvoiJours`] = `Un nombre entier de jours, de ${BORNES_CHAINE.renvoiJours[0]} à ${BORNES_CHAINE.renvoiJours[1]}.`;
  return e;
}

/**
 * LA PHRASE-RÉSUMÉ d'une chaîne : « Au maximum 5 mails pour ce dossier par cycle : 1 « Rappel d’entretien », 1 « Relance — entretien à prévoir », puis
 * « Entretien dépassé — urgence » et 2 renvois. Tout s’arrête dès que le justificatif est enregistré. » ; sans limite : « … puis « … » renvoyé tous les 15 jours
 * jusqu’au justificatif, dans la limite du plafond de 6 mails sur 60 jours. » PUR.
 */
export function phraseChaine(ch: ChaineRelance, libelle: (m: string) => string, plafond: { plafondMails: number; plafondJours: number }): string {
  const n = ch.etapes.length;
  if (n === 0) return '';
  const avant = ch.etapes.slice(0, -1).map((e) => `${e.envois ?? 1} « ${libelle(e.modele)} »`);
  const der = ch.etapes[n - 1];
  const nom = `« ${libelle(der.modele)} »`;
  const intro = (t: string) => (avant.length > 0 ? `${avant.join(', ')}, puis ${t}` : t);
  if (der.envois === null) {
    return `Pour ce dossier, à chaque cycle : ${intro(`${nom} renvoyé tous les ${ch.renvoiJours} jours jusqu’au justificatif, dans la limite du plafond de ${plafond.plafondMails} mails sur ${plafond.plafondJours} jours`)}. Tout s’arrête dès que le justificatif est enregistré.`;
  }
  const total = ch.etapes.slice(0, -1).reduce((s, e) => s + (e.envois ?? 1), 0) + der.envois;
  const renvois = der.envois - 1;
  const fin = renvois <= 0 ? nom : `${nom} et ${renvois} renvoi${renvois > 1 ? 's' : ''} (tous les ${ch.renvoiJours} jours)`;
  return `Au maximum ${total} mail${total > 1 ? 's' : ''} pour ce dossier par cycle : ${intro(fin)}. Tout s’arrête dès que le justificatif est enregistré.`;
}
/** La phrase sous la case « sans limite ». PUR. */
export const phraseSansLimite = (p: { plafondMails: number; plafondJours: number }): string =>
  `Le plafond de ${p.plafondMails} mails sur ${p.plafondJours} jours s’applique toujours ; augmentez-le si vous voulez relancer davantage.`;

// ── 🔴🔴 (Arno, 04/12/2026) LES MAILS RANGÉS DANS LES CATÉGORIES DE LA FRISE ─────────────────────────────────────────────────────────────────────────────
/** L'indice du premier mail « après la date » de la chaîne (son délai se compte depuis la date), ou -1. PUR. */
export const premierApresLaDate = (ch: ChaineRelance, cote: (m: string) => CoteEtape = coteParDefaut): number => ch.etapes.findIndex((e, k) => k > 0 && cote(e.modele) === 'apres');
/** Le jour d'un envoi : reporté au jour ouvré suivant si la case est cochée. PUR. */
const ouvre = (j: string, report: boolean): string => (report ? jourOuvreAPartirDe(j) : j);
/**
 * LES DATES D'EXEMPLE de chaque mail (son PREMIER envoi) pour une date anniversaire `date`, sans mail à la main ni justificatif : le 1er mail `joursAvant`
 * avant la date ; le 1er mail après la date, X jours après la date (ou après le dernier envoi s'il est plus tard) ; les autres, X jours après le dernier envoi
 * (un mail à plusieurs envois : chaque envoi à son délai). Le même calcul que le moteur (`planRelances`) : une épreuve le tient. PUR.
 */
export function datesExemple(ch: ChaineRelance, date: string, r: { joursAvant: number; reportJourOuvre: boolean }, cote: (m: string) => CoteEtape = coteParDefaut): string[] {
  const iApres = premierApresLaDate(ch, cote);
  const out: string[] = [];
  let dernier = ouvre(ajouterJours(date, -r.joursAvant), r.reportJourOuvre);
  ch.etapes.forEach((e, k) => {
    if (k === 0) { out.push(dernier); dernier = repete(dernier, e, k, ch, r.reportJourOuvre); return; }
    const premier = k === iApres ? ouvre(ajouterJours(dernier > date ? dernier : date, e.delaiJours), r.reportJourOuvre) : ouvre(ajouterJours(dernier, e.delaiJours), r.reportJourOuvre);
    out.push(premier);
    dernier = repete(premier, e, k, ch, r.reportJourOuvre);
  });
  return out;
}
/** Le dernier envoi d'un mail à plusieurs envois (la dernière étape : ses renvois ne comptent pas pour la suite — il n'y a pas de suite). PUR. */
function repete(premier: string, e: EtapeChaine, k: number, ch: ChaineRelance, report: boolean): string {
  if (k === ch.etapes.length - 1 || e.envois === null || e.envois <= 1) return premier;
  let d = premier;
  for (let i = 1; i < e.envois; i += 1) d = ouvre(ajouterJours(d, e.delaiJours), report);
  return d;
}
/**
 * 🔴🔴 (Arno, 04/12/2026) LE CALENDRIER D'UNE CHAÎNE, EN JOURS — UNE SEULE SOURCE (l'écran, le serveur ; le moteur applique les mêmes bornes) :
 *   · un mail « avant » (premier mail compris) part AU PLUS TARD LA VEILLE de la date : le jour même, il serait déjà « en retard » (dans la frise, le jour J
 *     est encore « Alerte / À faire » — c'est pourquoi le contrôle des catégories ne le voyait pas) ;
 *   · deux mails AUTOMATIQUES consécutifs au même destinataire sont espacés d'au moins `ecartMinJours` jours : d'un mail au suivant, entre les envois d'un mail
 *     à plusieurs envois, au passage du mur (dernier « avant » → premier « après »), et entre les renvois du dernier mail.
 * Sans report au jour ouvré (les écarts se règlent en jours). Clés : `joursAvant` (le premier mail), `chaine.<pour>.<k>.delaiJours`, `chaine.<pour>.renvoiJours`.
 * Un nombre illisible : rien (son propre contrôle le signale). PUR.
 */
export function erreursCalendrier(ch: ChaineRelance, r: { joursAvant: number; ecartMinJours: number }, cote: (m: string) => CoteEtape = coteParDefaut,
  laDate = 'la date anniversaire'): Record<string, string> {
  const e: Record<string, string> = {};
  const ecart = r.ecartMinJours;
  if (!Number.isInteger(ecart) || ecart < 1 || !Number.isInteger(r.joursAvant) || ch.etapes.length === 0) return e;
  if (ch.etapes.some((x, k) => (k > 0 && !Number.isInteger(x.delaiJours)) || (x.envois !== null && !Number.isInteger(x.envois)))) return e;
  const ref = '2000-07-01';
  const dates = datesExemple(ch, ref, { joursAvant: r.joursAvant, reportJourOuvre: false }, cote);
  const decalage = (d: string): number => -joursAvant(ref, d); // en jours par rapport à la date (négatif : avant)
  const p = `chaine.${ch.pour}`;
  const jours = (n: number): string => `${n} jour${Math.abs(n) > 1 ? 's' : ''}`;
  let precedent: number | null = null;
  ch.etapes.forEach((x, k) => {
    const o = decalage(dates[k]);
    const champ = k === 0 ? 'joursAvant' : `${p}.${k}.delaiJours`;
    if (cote(x.modele) === 'avant' && o >= 0) {
      e[champ] = `Un mail « avant » part au plus tard la veille de ${laDate} : celui-ci partirait ${o === 0 ? 'le jour même' : `${jours(o)} après`}.`;
    } else if (precedent !== null && o - precedent < ecart) {
      e[champ] = `Au moins ${jours(ecart)} entre deux mails automatiques : celui-ci partirait ${jours(o - precedent)} après le précédent.`;
    }
    const dernier = k === ch.etapes.length - 1;
    const plusieurs = x.envois === null || x.envois > 1;
    if (!dernier && plusieurs && x.delaiJours < ecart && e[champ] === undefined) e[champ] = `Au moins ${jours(ecart)} entre deux mails automatiques : ses envois sont espacés de ${jours(x.delaiJours)}.`;
    if (dernier && plusieurs && k > 0 && Number.isInteger(ch.renvoiJours) && ch.renvoiJours < ecart) e[`${p}.renvoiJours`] = `Au moins ${jours(ecart)} entre deux mails automatiques : renvoyé tous les ${jours(ch.renvoiJours)}.`;
    precedent = !dernier && plusieurs && x.envois !== null ? o + (x.envois - 1) * x.delaiJours : o;
  });
  return e;
}

/** La catégorie temporelle d'un jour d'envoi pour la date `date` (son identifiant). PUR. */
export const categorieDuJour = (config: ConfigCategories, date: string, jour: string): string => config.temporelles[indiceTemporel(config.coupures, joursAvant(date, jour))].id;
/** Le côté de la date d'une catégorie temporelle (`null` : inconnue). PUR. */
export function coteCategorie(config: ConfigCategories, id: string): CoteEtape | null {
  const k = config.temporelles.findIndex((x) => x.id === id);
  if (k < 0) return null;
  return (k < config.coupures.length ? config.coupures[k] : Infinity) <= 0 ? 'apres' : 'avant';
}
/** Les catégories temporelles dans l'ordre de LECTURE (le sens du temps : la plus lointaine avant la date à gauche, la plus dépassée à droite). PUR. */
export const categoriesDansLOrdre = (config: ConfigCategories): ConfigCategories['temporelles'] => [...config.temporelles].reverse();

/**
 * LA CONVERSION d'une chaîne d'avant (546, sans catégories) : chaque mail rangé dans la catégorie où il tombe (calcul en jours, sans report au jour ouvré),
 * et le délai du 1er mail après la date converti à l'ancrage « X jours après la date » pour garder les MÊMES dates (l'ancienne règle : délai après le mail
 * précédent, jamais avant le lendemain de la date). Une chaîne déjà rangée est rendue telle quelle. PUR.
 */
export function rangerChaine(ch: ChaineRelance, config: ConfigCategories, joursAvantDate: number, cote: (m: string) => CoteEtape = coteParDefaut): ChaineRelance {
  if (ch.etapes.every((e) => e.categorie !== undefined)) return ch;
  const iApres = premierApresLaDate(ch, cote);
  const ref = '2000-07-01'; // une date sans importance : seuls les écarts en jours comptent
  let decalage = -joursAvantDate; // le jour du dernier envoi, en jours par rapport à la date (négatif : avant)
  const etapes = ch.etapes.map((e, k) => {
    let delai = e.delaiJours;
    if (k > 0) {
      // l'ancienne règle : max(dernier + délai, lendemain de la date) ; la nouvelle : max(date, dernier) + X — X = l'écart à la date (dernier envoi encore
      //    avant la date), sinon le même délai (dernier envoi déjà après la date)
      if (k === iApres) { if (decalage > 0) { decalage += e.delaiJours; } else { delai = Math.max(decalage + e.delaiJours, 1); decalage = delai; } }
      else decalage += e.delaiJours;
    }
    const premier = decalage;
    if (k < ch.etapes.length - 1 && e.envois !== null && e.envois > 1) decalage += (e.envois - 1) * e.delaiJours;
    const c = cote(e.modele);
    // un mail « avant » que le calcul placerait après la date : dans la dernière catégorie avant la date (le moteur le sautera — signalé à l'écran)
    const jour = ajouterJours(ref, c === 'avant' ? Math.min(premier, 0) : Math.max(premier, 1));
    return { ...e, delaiJours: delai, categorie: e.categorie ?? categorieDuJour(config, ref, jour) };
  });
  return { ...ch, etapes };
}

/**
 * LES ERREURS DE RANGEMENT (clé du champ → phrase) : un mail dont la date d'exemple ne tombe PAS dans sa catégorie (« ce mail partirait le 20 février, donc
 * dans « Alerte / À faire », pas dans « À venir » ») ; un modèle du mauvais côté du mur ; une catégorie inconnue. PUR.
 */
export function erreursRangement(ch: ChaineRelance, config: ConfigCategories, date: string, r: { joursAvant: number; reportJourOuvre: boolean },
  cote: (m: string) => CoteEtape, enLettres: (d: string) => string,
  /** 🔴 (04/12/2026) « la date anniversaire » ; la taxe foncière : « l’échéance » */ laDate = 'la date anniversaire'): Record<string, string> {
  const e: Record<string, string> = {};
  const nom = (id: string): string => config.temporelles.find((x) => x.id === id)?.nom ?? id;
  const dates = datesExemple(ch, date, r, cote);
  // la catégorie se juge en JOURS (les périodes de la frise sont des nombres de jours) : sans le report au jour ouvré, qui décale d'un week-end un mail
  //    réglé au bord d'une période (le mail du jour même de la date) — la date montrée, elle, est celle du calendrier
  const enJours = datesExemple(ch, date, { ...r, reportJourOuvre: false }, cote);
  ch.etapes.forEach((x, k) => {
    const cle = `chaine.${ch.pour}.${k}.categorie`;
    if (x.categorie === undefined) return;
    const cc = coteCategorie(config, x.categorie);
    if (cc === null) { e[cle] = 'Cette catégorie n’existe plus dans la frise enregistrée : rangez ce mail dans une autre.'; return; }
    if (cote(x.modele) !== cc) {
      e[`chaine.${ch.pour}.${k}.modele`] = cc === 'avant' ? `Avant ${laDate}, seulement un modèle « Avant date anniversaire » (ou la « Demande initiale »).`
        : `Après ${laDate}, seulement un modèle « Après date anniversaire / urgence ».`;
      return;
    }
    const ou = categorieDuJour(config, date, enJours[k]);
    if (ou !== x.categorie) e[cle] = `Ce mail partirait le ${enLettres(dates[k])}, donc dans « ${nom(ou)} », pas dans « ${nom(x.categorie)} ».`;
  });
  return e;
}
/** 🔴 (04/12/2026) la catégorie du 1er mail SUIT son délai (la carte 1, « jours avant la date ») : celle où tombe J − joursAvant. PUR. */
export const categorieDuPremier = (config: ConfigCategories, joursAvantDate: number): string => config.temporelles[indiceTemporel(config.coupures, joursAvantDate)].id;

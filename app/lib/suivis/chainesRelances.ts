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
/** La base d'une clé de modèle (« p_rappel » → « rappel ») — la même règle que `reglagesSuivis.baseDeModele` (ce module ne l'importe pas : pas de cycle). PUR. */
const baseDeModele = (m: string): string => (m.startsWith('p_') ? m.slice(2) : m);

export type PourChaine = 'locataire' | 'proprietaire';
export type CoteEtape = 'avant' | 'apres';
export interface EtapeChaine {
  modele: string;
  /** 1re étape : jours AVANT la date anniversaire (= `joursAvant`) ; suivantes : jours APRÈS l'envoi précédent */ delaiJours: number;
  /** le nombre d'envois de ce mail ; la DERNIÈRE étape : `null` = sans limite */ envois: number | null;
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
  return c === 'entretiens' ? ['locataire', 'proprietaire'] : c === 'assurance_locataire' ? ['locataire'] : ['proprietaire'];
}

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
export function erreursChaine(ch: ChaineRelance, permis: { avant: readonly string[]; apres: readonly string[] }, cote: (m: string) => CoteEtape = coteParDefaut): Record<string, string> {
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

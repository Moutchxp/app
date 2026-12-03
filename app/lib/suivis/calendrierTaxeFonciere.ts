import { ajouterJours, joursAvant, type StatutSuivi } from './moteurSuivi';
import { REGLAGES_PAR_DEFAUT, type ReglagesSuivi } from './reglagesSuivis';

/**
 * ══ 🔴🔴 LE CALENDRIER DE LA TAXE FONCIÈRE (Arno, 02/12/2026, 10h22 ; réponses de 10h42 et « a » du suivi qui démarre avec 2027). PUR. ═══════════════════════
 * « la date butoir est au 15 octobre de chaque année […] des mails pré-remplis de relance entre le 15 septembre et le 15 octobre (catégorie Alerte), et passé
 * le 15 octobre on passe en Dépassé ». Une échéance par an, la MÊME pour tous les biens en gestion : le 15/10. Une date taxe foncière saisie sur le bien (538)
 * est une DÉROGATION : son jour et son mois, chaque année ; « Alerte » les 30 jours avant.
 *   · « À venir » : avant l'ouverture de la fenêtre (le 15/09, ou 30 jours avant la date dérogatoire) ;
 *   · « Alerte » : de l'ouverture à l'échéance, incluse ;
 *   · « Dépassé » : après l'échéance, tant que l'avis de l'année n'est pas reçu — au plus tard jusqu'à l'ouverture suivante, où l'année nouvelle démarre en
 *     « Alerte » (1a) : jamais d'années cumulées ; l'avis non reçu reste consigné (« avis {année} non reçu ») ;
 *   · « À jour » : l'avis de l'année est reçu, jusqu'à l'ouverture suivante.
 * 🔴 (« a ») LE SUIVI DÉMARRE AVEC 2027 : une échéance antérieure au LANCEMENT ne compte pas (l'année suivante, « À venir ») ; une date dérogatoire dont la
 * fenêtre est déjà ouverte compte.
 */
/**
 * 🔴🔴 (Arno, 03/12/2026) « Plus AUCUN délai ni date en dur » : l'échéance (15/10), la fenêtre « Alerte » (30 jours) et le lancement du calendrier (02/12/2026,
 * « a ») sont les RÉGLAGES du suivi (Paramètres › Suivis › Taxe foncière, carte « Échéances et périodicité ») ; leurs valeurs par défaut, celles d'avant.
 */
export interface ReglageTf { moisJour: string; joursFenetre: number; lancement: string }
const D = REGLAGES_PAR_DEFAUT.taxe_fonciere;
export const REGLAGE_TF_DEFAUT: ReglageTf = { moisJour: D.echeanceMoisJour!, joursFenetre: D.joursFenetre!, lancement: D.lancement! };
/** Le réglage du calendrier, depuis les réglages du suivi (absents : les valeurs par défaut). PUR. */
export const reglageTf = (r?: Pick<ReglagesSuivi, 'echeanceMoisJour' | 'joursFenetre' | 'lancement'>): ReglageTf =>
  ({ moisJour: r?.echeanceMoisJour ?? REGLAGE_TF_DEFAUT.moisJour, joursFenetre: r?.joursFenetre ?? REGLAGE_TF_DEFAUT.joursFenetre, lancement: r?.lancement ?? REGLAGE_TF_DEFAUT.lancement });

const bissextile = (a: number): boolean => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;

/** L'échéance d'une année : le 15/10, ou le jour et le mois de la date dérogatoire (un 29/02 : le 28/02 des années non bissextiles). PUR. */
export function echeanceTfDeLAnnee(annee: number, derogation: string | null, r: ReglageTf = REGLAGE_TF_DEFAUT): string {
  const md = derogation !== null && /^\d{4}-\d{2}-\d{2}$/.test(derogation) ? derogation.slice(5) : r.moisJour;
  return `${annee}-${md === '02-29' && !bissextile(annee) ? '02-28' : md}`;
}

/** L'ouverture de la fenêtre « Alerte » d'une échéance : 30 jours avant (le 15/09 pour le 15/10). PUR. */
export const ouvertureTf = (echeance: string, r: ReglageTf = REGLAGE_TF_DEFAUT): string => ajouterJours(echeance, -r.joursFenetre);

export interface CycleTf {
  /** l'année du cycle en cours (celle de son échéance) */ annee: number;
  /** son échéance */ echeance: string;
  /** l'ouverture de sa fenêtre « Alerte » */ ouverture: string;
  /** l'avis de cette année est reçu */ recu: boolean;
  statut: Extract<StatutSuivi, 'a_venir' | 'alerte' | 'depasse' | 'a_jour'>;
  /** l'échéance que la ligne montre et que « Justificatif reçu » couvre : celle du cycle, ou, l'avis reçu, celle de l'année suivante (un avis reçu en avance) */
  echeanceOuverte: string;
  /** l'avis de l'année suivante est déjà reçu (en avance) */ suivantRecu: boolean;
}

/**
 * LE CYCLE DU JOUR d'un bien : l'année dont la fenêtre est la dernière ouverte (au plus tard aujourd'hui) ; une échéance antérieure au lancement ne compte pas
 * (l'année suivante, « À venir »). `anneesRecues` : les années dont l'avis est reçu (l'année de l'échéance couverte par un justificatif). PUR.
 */
export function cycleTf(o: { derogation: string | null; aujourdhui: string; anneesRecues: ReadonlySet<number>; lancement?: string; reglage?: ReglageTf }): CycleTf {
  const r = o.reglage ?? REGLAGE_TF_DEFAUT;
  const lancement = o.lancement ?? r.lancement;
  const a0 = Number(o.aujourdhui.slice(0, 4));
  let annee = [a0 + 1, a0, a0 - 1].find((a) => ouvertureTf(echeanceTfDeLAnnee(a, o.derogation, r), r) <= o.aujourdhui) ?? a0 - 1;
  if (echeanceTfDeLAnnee(annee, o.derogation, r) < lancement) annee += 1;
  const echeance = echeanceTfDeLAnnee(annee, o.derogation, r);
  const ouverture = ouvertureTf(echeance, r);
  const recu = o.anneesRecues.has(annee);
  const suivantRecu = o.anneesRecues.has(annee + 1);
  const statut = recu ? 'a_jour' : ouverture > o.aujourdhui ? 'a_venir' : joursAvant(echeance, o.aujourdhui) >= 0 ? 'alerte' : 'depasse';
  return { annee, echeance, ouverture, recu, statut, echeanceOuverte: recu ? echeanceTfDeLAnnee(annee + 1, o.derogation, r) : echeance, suivantRecu };
}

/**
 * 🔴 (1a) LES AVIS NON REÇUS : les années passées (depuis le lancement) dont l'échéance est dépassée, la fenêtre suivante ouverte, et l'avis jamais reçu — ce
 * que l'historique de la ligne et du bien consigne (« avis {année} non reçu »). PUR.
 */
export function avisNonRecusTf(o: { derogation: string | null; aujourdhui: string; anneesRecues: ReadonlySet<number>; lancement?: string; reglage?: ReglageTf }): number[] {
  const r = o.reglage ?? REGLAGE_TF_DEFAUT;
  const lancement = o.lancement ?? r.lancement;
  const c = cycleTf(o);
  const out: number[] = [];
  for (let a = Number(lancement.slice(0, 4)) - 1; a < c.annee; a += 1) {
    if (echeanceTfDeLAnnee(a, o.derogation, r) >= lancement && !o.anneesRecues.has(a)) out.push(a);
  }
  return out;
}

/** La mention de la ligne : « avis 2027 non reçu ». PUR. */
export const mentionAvisNonRecu = (annee: number): string => `avis ${annee} non reçu`;

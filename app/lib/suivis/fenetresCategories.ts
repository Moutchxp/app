import type { StatutSuivi } from './moteurSuivi';
import { CONFIGS_SUIVIS } from './configSuivis';
import { reglageTf } from './calendrierTaxeFonciere';
import type { ReglagesSuivi } from './reglagesSuivis';
import { JOURS_APRES_AG_URGENCE, JOURS_AVANT_AG_A_PREPARER, type CategorieVingt } from '../location/vingtPourcent';

/**
 * ══ 🔴🔴 « L'ESPACE TEMPS » DE CHAQUE CATÉGORIE, DANS L'EN-TÊTE DE SA BANDE (Arno, 03/12/2026). PUR. ═════════════════════════════════════════════════
 * « chaque bande de catégorie doit dire dans quel « espace temps » elle range les lignes […] La mention décrit EXACTEMENT la règle de calcul qui range les
 * lignes (mêmes bornes […]) ; une seule source pour le calcul et pour le texte. »
 *   · LE SEUIL est celui-là même que lit le classement (`seuilAlerteDuSuivi`) : la fenêtre RÉGLÉE de la taxe foncière (Paramètres › Suivis, `joursFenetre`,
 *     lue par `cycleTf`) ; pour les trois autres suivis, `regles.joursAlerte` de leur configuration (lu par `statutEcheanceSuivi`).
 *   · LES BORNES sont celles de `statutEcheanceSuivi` : j = jours jusqu'à la date ; j < 0 → « Dépassé » ; 0 ≤ j ≤ seuil → « Alerte / À faire » (le jour même
 *     compris) ; j > seuil → « À venir », ou « À jour » si l'échéance vient d'un justificatif reçu ; aucune date → « Date à renseigner ». La taxe foncière :
 *     `cycleTf` (fenêtre ouverte seuil jours avant l'échéance, échéance comprise ; avis de l'année reçu → « À jour ») ; « Propriétaire à renseigner » : aucun
 *     propriétaire avec une adresse e-mail en fiche (`lireSuiviAnnuel`).
 *   · Les 20 % : les constantes de `categorieVingt`.
 */
export type CleSuiviFenetre = 'entretiens' | 'assurance_locataire' | 'assurance_pno' | 'taxe_fonciere';

/** Le seuil (jours) de la catégorie « Alerte / À faire » — celui du classement. PUR. */
export function seuilAlerteDuSuivi(c: CleSuiviFenetre, reglages?: Pick<ReglagesSuivi, 'echeanceMoisJour' | 'joursFenetre' | 'lancement'>): number {
  return c === 'taxe_fonciere' ? reglageTf(reglages).joursFenetre : CONFIGS_SUIVIS[c]!.regles.joursAlerte;
}

const jours = (n: number): string => `${n} jour${n > 1 ? 's' : ''}`;
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** « 10-15 » → « 15 octobre » ; « 1 » → « 1er ». PUR. */
export function jourMoisLisible(moisJour: string): string {
  const [m, j] = moisJour.split('-').map(Number);
  return `${j === 1 ? '1er' : j} ${MOIS[(m ?? 1) - 1] ?? ''}`.trim();
}

const RECU: Readonly<Record<Exclude<CleSuiviFenetre, 'taxe_fonciere'>, string>> = { entretiens: 'Entretien réalisé', assurance_locataire: 'Attestation reçue', assurance_pno: 'Attestation reçue' };

/** Le texte de chaque bande d'un suivi, pour son seuil (et, la taxe foncière, son échéance réglée). PUR. */
export function fenetresDesCategories(c: CleSuiviFenetre, o: { seuilJours: number; echeanceMoisJour?: string | null }): Record<StatutSuivi, string> {
  const n = jours(o.seuilJours);
  if (c === 'taxe_fonciere') {
    const ech = `Échéance du ${jourMoisLisible(o.echeanceMoisJour ?? reglageTf().moisJour)}`;
    return { date_a_renseigner: 'Aucun propriétaire avec adresse e-mail en fiche', depasse: `${ech} dépassée, avis non reçu`,
      alerte: `${ech} dans ${n} ou moins`, a_venir: `${ech} dans plus de ${n}`, a_jour: 'Avis de taxe foncière de l’année reçu' };
  }
  return { date_a_renseigner: 'Aucune date anniversaire saisie', depasse: 'Date anniversaire dépassée', alerte: `Date anniversaire dans ${n} ou moins`,
    a_venir: `Date anniversaire dans plus de ${n}`, a_jour: `${RECU[c]} — prochaine date anniversaire dans plus de ${n}` };
}

/** Les 20 % : la règle de `categorieVingt`, ses constantes. PUR. */
export function fenetresVingt(): Record<CategorieVingt, string> {
  return { manquantes: 'Aucune date d’AGO calculable', retard: 'Date limite de restitution dépassée',
    urgence: `AGO passée depuis ${jours(JOURS_APRES_AG_URGENCE)} ou plus, date limite non dépassée`,
    ag_passee: `AGO aujourd’hui ou passée depuis ${jours(JOURS_APRES_AG_URGENCE - 1)} ou moins`,
    a_preparer: `AGO dans ${jours(JOURS_AVANT_AG_A_PREPARER)} ou moins`, en_attente: `AGO dans plus de ${jours(JOURS_AVANT_AG_A_PREPARER)}` };
}

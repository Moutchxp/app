import type { CoutLigne, FamilleCout } from './coutsSaisis';

/**
 * ══ 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — LA CONFIDENTIALITÉ DES SALAIRES VAUT AUSSI DANS LE JOURNAL — PUR ═══════════════════════════════════
 *
 * Depuis le 13/11/2026 (option 1, `confidentialiteSalaires.ts`), un compte « Transaction » SANS la case « Les coûts » ne reçoit plus un salaire
 * individuel dans les vues du Suivi CA. Deux chemins l'avaient gardé :
 *   · l'HISTORIQUE d'un mois de gestion (`?vue=journal&entite=gestion_mois`) rendait `salarie_ht` et `reste_ht` dans chaque geste — affichés par
 *     l'écran ; et `entite=location_salaires_mois` rendait les salaires de la Location ;
 *   · « ANNULER » acceptait le numéro de n'importe quel geste, y compris d'une ligne de coût ou de salaire que ce compte ne peut pas voir.
 *
 * LA MÊME RÈGLE QUE LES VUES : un mois est MASQUÉ quand ses salaires ne comptent pas au moins DEUX salariés (ou qu'on ne sait pas combien :
 * aucun détail saisi pour ce mois). Pour un mois masqué, le journal est rendu SANS les clés de salaire ; pour un mois non masqué, tel quel.
 * Un compte « Les coûts » reçoit tout, comme avant.
 */

/** Les clés d'un geste qui portent un salaire (ou le « reste », qui permet de le retrouver par soustraction), par entité du journal. */
export const CLES_SALAIRE: Readonly<Record<string, readonly string[]>> = {
  gestion_mois: ['salarie_ht', 'salarieHt', 'reste_ht', 'resteHt'],
  location_salaires_mois: ['salaires_ht', 'salairesHt'],
};
/** La famille de coûts de chaque entité à salaires (structure : CRITERIMMO, comme dans `masquerSalaires`). */
export const FAMILLE_DE_L_ENTITE: Readonly<Record<string, FamilleCout>> = { gestion_mois: 'gestion', location_salaires_mois: 'location' };
/** Les entités dont TOUT geste est un geste de coût : jamais annulable sans « Les coûts ». */
export const ENTITES_DE_COUT: readonly string[] = ['cout_ligne', 'cout_validation', 'location_salaires_mois'];
export const MOTIF_ANNULATION_COUTS = 'Ce geste porte sur des coûts ou des salaires : il se défait depuis « Coûts et CA », par un compte qui y a accès.';

/** Le mois (CRITERIMMO, cette famille) est-il masqué pour un compte sans « Les coûts » ? Même règle que `masquerSalaires`. PUR. */
export function moisDeSalairesMasque(lignes: readonly CoutLigne[], famille: FamilleCout, annee: number, mois: number): boolean {
  const duMois = lignes.filter((l) => l.poste === 'salaires' && l.societe === 'criterimmo' && l.famille === famille && l.annee === annee && l.mois === mois);
  if (duMois.length === 0) return true; // un ancien montant mensuel : on ne sait pas combien de salariés il compte
  return new Set(duMois.map((l) => l.compteId).filter((x): x is number => x !== null)).size < 2;
}

const sansCles = (x: unknown, cles: readonly string[]): unknown => {
  if (x === null || typeof x !== 'object' || Array.isArray(x)) return x;
  return Object.fromEntries(Object.entries(x as Record<string, unknown>).filter(([k]) => !cles.includes(k)));
};

/** Les gestes d'une entité à salaires, sans les clés de salaire (`avant` et `apres`). Les autres entités : tels quels. PUR. */
export function journalSansSalaires<G extends { avant: unknown; apres: unknown }>(entite: string, gestes: readonly G[]): G[] {
  const cles = CLES_SALAIRE[entite];
  if (cles === undefined) return [...gestes];
  return gestes.map((g) => ({ ...g, avant: sansCles(g.avant, cles), apres: sansCles(g.apres, cles) }));
}

/** Ce geste a-t-il changé un salaire (une clé de salaire dont la valeur diffère entre `avant` et `apres`) ? PUR. */
export function gesteToucheUnSalaire(entite: string, avant: unknown, apres: unknown): boolean {
  const cles = CLES_SALAIRE[entite];
  if (cles === undefined) return false;
  const lire = (x: unknown, k: string): unknown => (x !== null && typeof x === 'object' ? (x as Record<string, unknown>)[k] ?? null : null);
  return cles.some((k) => JSON.stringify(lire(avant, k)) !== JSON.stringify(lire(apres, k)));
}

/** Un compte SANS « Les coûts » peut-il annuler ce geste ? `null` : oui ; sinon le motif du refus. PUR. */
export function refusAnnulationSansCouts(geste: { entite: string; avant: unknown; apres: unknown }): string | null {
  if (ENTITES_DE_COUT.includes(geste.entite)) return MOTIF_ANNULATION_COUTS;
  return gesteToucheUnSalaire(geste.entite, geste.avant, geste.apres) ? MOTIF_ANNULATION_COUTS : null;
}

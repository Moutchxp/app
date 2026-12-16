/**
 * ══ 🔴🔴 LE TRAVAILLEUR D'ENVOI INDÉPENDANT DE LA RELÈVE (Arno, 16/12/2026) — module PUR : aucune base, aucun réseau, tout est injecté ══════════════
 *
 * Arno (21h36) : « Ma collègue qui travaille toute la journée sur la boîte mail custom me dit que parfois les mails qu'elle écrit ne partent pas. C'est
 * encore plus grave que l'absence de relève […]. Je préfère avoir des petits trous sur les relèves que sur les envois mails si je dois choisir. »
 * Puis (soir) : « Un travailleur d'envoi INDÉPENDANT de la relève (son propre minuteur dans svav-gestion-continu ou équivalent) : il traite
 * gestion_envoi_file toutes les 15 s, quel que soit l'état ou le rythme (jour/nuit) de la relève. »
 *
 * CE QU'IL Y AVAIT : la file d'envoi ne tournait qu'AU TOUR SUIVANT DE LA RELÈVE (`relever()` la passait avant chaque relève, cf.
 * `relever-gestion-continu.ts`). Quand la relève attendait jusqu'à 15 min après des refus de Gmail, ou 30 min la nuit (rythme de nuit, 562), les
 * nouvelles tentatives d'un envoi s'espaçaient d'autant : un mail pouvait rester 30 à 45 min « nulle part », puis revenir en brouillon.
 *
 * ICI : une boucle À PART, son propre minuteur, une passe toutes les 15 s — elle ne lit ni le rythme de nuit, ni le compteur d'échecs de la relève,
 * ni son verrou. Comme la relève, elle ne s'arrête JAMAIS d'elle-même (ne rien trouver est son état normal) ; seul l'arrêt du service (SIGTERM) la
 * termine, proprement, après la passe en cours. La relève garde son appel de la file avant chaque passe (le filet d'avant) : les deux passent par
 * `serialiser`, qui garantit UNE passe à la fois dans le processus — jamais deux travailleurs sur les mêmes lignes au même instant, jamais une
 * demande perdue.
 */

/** L'intervalle entre deux passes de la file, en secondes. Arno : « toutes les 15 s ». */
export const INTERVALLE_FILE_ENVOI_S = 15;

export interface DepsBoucleEnvoi {
  /** UNE passe de la file (pièces puis mails). Rend la ligne de journal à écrire (`resumePasse`), ou `null` si la passe n'a rien fait. */
  passe(): Promise<string | null>;
  attendre(secondes: number): Promise<void>;
  journal(ligne: string): void;
  /** Rend `false` pour arrêter la boucle (SIGTERM, tests). */
  continuer(): boolean;
}

/**
 * LA BOUCLE. Une passe, puis l'attente, tant qu'on ne lui demande pas de s'arrêter. Une passe qui JETTE ne l'arrête pas non plus : la panne est
 * dite au journal, et la passe suivante réessaie — une file qui cesse de tourner est un mail qui ne part jamais, sans que personne le sache.
 * Rend le nombre de tours (pour les épreuves).
 */
export async function boucleFileEnvoi(deps: DepsBoucleEnvoi, intervalleS = INTERVALLE_FILE_ENVOI_S): Promise<number> {
  let tours = 0;
  while (deps.continuer()) {
    tours += 1;
    let ligne: string | null = null;
    try {
      ligne = await deps.passe();
    } catch (e) {
      ligne = `file d’envoi : passe interrompue — ${e instanceof Error ? e.message : String(e)}`;
    }
    // Rien à dire quand rien n'a été fait : « un journal bavard ne se lit plus » (règle de la relève continue).
    if (ligne !== null) deps.journal(ligne);
    if (!deps.continuer()) break;
    await deps.attendre(intervalleS);
  }
  return tours;
}

/**
 * UNE PASSE À LA FOIS DANS LE PROCESSUS. Trois appelants demandent des passes (la boucle ci-dessus, la relève avant chaque relève, la route d'envoi
 * juste après un clic) : une demande qui arrive PENDANT une passe n'en lance pas une seconde en parallèle, elle en obtient UNE de plus juste après
 * (les lignes mises en file pendant la passe en cours ne restent pas 15 s de plus). Plusieurs demandes pendant la même passe = UNE seule passe de
 * plus, jamais une par demande. Celui qui attend reçoit le résultat de la DERNIÈRE passe. PUR.
 */
export function serialiser<T>(passe: () => Promise<T>): () => Promise<T> {
  let enCours: Promise<T> | null = null;
  let redemandee = false;
  const tourner = async (): Promise<T> => {
    // une passe qui DÉMARRE voit tout ce qui a été mis en file avant elle : une redemande d'avant est satisfaite par elle
    redemandee = false;
    try {
      let r = await passe();
      while (redemandee) { redemandee = false; r = await passe(); }
      return r;
    } finally {
      // une passe en erreur ne laisse pas une redemande en suspens derrière elle (elle ferait une passe de trop à l'appel suivant) :
      // la ligne attendue est en base, la passe suivante la prendra
      redemandee = false;
    }
  };
  return () => {
    if (enCours !== null) { redemandee = true; return enCours; }
    enCours = tourner().finally(() => { enCours = null; });
    return enCours;
  };
}

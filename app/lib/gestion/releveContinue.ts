/**
 * MODULE « GESTION » — LOT 5-DIRECT : LA RELÈVE CONTINUE. Décision PURE (aucune I/O ici), orchestration par injection.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * POURQUOI — LE COURRIER METTAIT 25 HEURES À APPARAÎTRE.
 *
 * MESURÉ sur la vraie base : entre l'heure d'un message et celle où nous l'avions capturé, la médiane était de
 * **1 500 minutes**. La cause n'était pas une lenteur mais une ABSENCE : la relève Gestion n'avait aucun déclencheur
 * automatique. Elle ne tournait qu'au clic sur « Relever maintenant » ou en lançant le CLI à la main.
 *
 * Ce module ne réinvente donc RIEN de la relève : il rappelle la MÊME passe (`relever`), avec le même verrou, le même
 * journal, la même idempotence UID + UIDVALIDITY, la même reprise après coupure. Il ajoute une seule chose : un tour
 * de boucle toutes les N secondes.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 CE QUI LA DISTINGUE DE LA BOUCLE DU RATTRAPAGE (`relever-gestion.ts`, option `--boucler`) : celle-là cherche à
 * ÉPUISER un retard et s'arrête quand il n'y a plus rien ou qu'elle fait du surplace. Celle-ci ne s'arrête JAMAIS : ne
 * rien trouver est son état NORMAL — c'est même ce qu'on espère. Confondre les deux ferait s'éteindre la relève au
 * premier tour à vide, et Arno retrouverait son retard de 25 heures sans que rien ne le signale.
 */

/** Issue d'une passe, réduite à ce dont la boucle a besoin pour décider. */
export interface IssuePasse {
  resultat: 'ok' | 'erreur' | 'occupe' | 'inactif';
  /** Messages capturés à cette passe. `null` quand la passe n'a pas eu lieu. */
  captures: number | null;
  /** 🔴 (04/12/2026) la raison d'un échec (la réponse du serveur IMAP comprise), écrite sur la ligne « échec N » du journal ; absente : comme avant */
  raison?: string;
}

export interface ReglagesContinu {
  /** Intervalle ordinaire entre deux passes, en secondes (lu dans `gestion_config`). */
  intervalleS: number;
  /** Première attente après un échec, en secondes. Elle DOUBLE ensuite. */
  backoffBaseS: number;
  /** Plafond de l'attente après échecs répétés, en secondes. */
  backoffMaxS: number;
  /** Attente quand une autre passe tient le verrou : courte, on veut reprendre dès qu'il se libère. */
  attenteVerrouS: number;
  /**
   * 🔴🔴 (Arno, 15/12/2026) LE RYTHME DE NUIT : la prochaine relève de nuit (créneau suivant, ou la fin de la nuit), calculée APRÈS la passe. Présent :
   * l'attente va jusqu'à elle — après un succès comme après un échec (la nuit, on ne réessaie pas avant le créneau : la boîte est à sa limite) ;
   * absent (le jour) : comme avant. Une autre passe qui tient le verrou : comme avant (on repasse vite).
   */
  nuit?: { attendreS: number; a: string } | null;
}

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 21h32) LE JOUR, JAMAIS PLUS DE 5 MINUTES SANS NOUVELLE TENTATIVE ═══════════════════════════════════════════════════════
 * « Il faut absolument qu'il n'y ait aucun problème de relève en pleine journée ; on peut se le permettre uniquement en pleine nuit. Je ne veux aucun trou
 * de relève pendant les heures de travail jusqu'à 21h30 ». Puis : « Jour (7h00–21h30, Paris) : après un refus/erreur, tentatives à 1, 2, 4 puis toutes
 * les 5 min AU PLUS ; jamais 15, 30 ou 60 min. »
 *
 * CE QU'IL Y AVAIT : 30 s, doublés à chaque échec, jusqu'à 15 min (30, 60, 120, 240, 480, 900, 900…). Après six refus d'affilée, la relève attendait un
 * quart d'heure entre deux tentatives — et les trous de journée lus dans les mails de surveillance (05, 06, 11 et 16/12) en étaient faits.
 *
 * ICI : 60 s, doublés, PLAFONNÉS À 5 MIN (60, 120, 240, 300, 300…). Jamais d'arrêt (`suiteDuTour` ne rend pas ce mot). La nuit (rythme de nuit, 562) :
 * inchangé, on attend le créneau suivant. Un succès remet le compteur à zéro ; la fin de la nuit aussi (`boucleContinue`).
 */
export const REGLAGES_CONTINU_DEFAUT: Omit<ReglagesContinu, 'intervalleS'> = {
  backoffBaseS: 60,
  backoffMaxS: 300,
  attenteVerrouS: 10,
};

/** L'attente, en secondes, après le `echecs`-ième échec d'affilée, LE JOUR : base × 2^(n−1), plafonnée. PUR. (La surveillance s'en sert pour dire l'heure de la prochaine tentative.) */
export function attenteApresEchecS(echecs: number, r: Pick<ReglagesContinu, 'backoffBaseS' | 'backoffMaxS'> = REGLAGES_CONTINU_DEFAUT): number {
  return Math.min(r.backoffBaseS * 2 ** Math.max(0, echecs - 1), r.backoffMaxS);
}

/** Ce que la boucle retient d'un tour à l'autre. */
export interface EtatContinu {
  echecsConsecutifs: number;
}

export interface Suite {
  /** Combien de secondes attendre avant le tour suivant. */
  attendreS: number;
  /** Ce qu'on écrit au journal — une ligne par tour, pour qu'un silence se distingue d'un arrêt. */
  motif: string;
}

/**
 * DÉCIDE de l'attente avant le tour suivant. **Elle ne rend jamais « arrêter »** — c'est le cœur du module : une relève
 * continue qui s'arrête toute seule est pire qu'une relève absente, parce que personne ne s'en aperçoit.
 *
 * Quatre situations, et chacune a sa raison :
 *   · `ok`      → intervalle ordinaire. Zéro message capturé est un SUCCÈS, pas un problème ;
 *   · `occupe`  → une autre passe (ou le rapatriement) tient le verrou : on attend peu et on repasse. On ne force
 *                 JAMAIS une seconde capture en parallèle — deux passes sur la même boîte se marcheraient dessus ;
 *   · `erreur`  → attente CROISSANTE. Un serveur qui refuse ne rendra pas la main plus vite parce qu'on insiste, et
 *                 marteler une boîte qui refuse est le meilleur moyen de se faire fermer la porte plus longtemps ;
 *   · `inactif` → aucun compte configuré. On repasse à l'intervalle ordinaire : le jour où un compte est réglé, la
 *                 relève repart sans qu'on ait rien à redémarrer.
 * PUR.
 */
export function suiteDuTour(issue: IssuePasse, etat: EtatContinu, r: ReglagesContinu): Suite {
  const nuit = r.nuit ?? null;
  if (issue.resultat === 'erreur') {
    const echecs = etat.echecsConsecutifs + 1;
    // (15/12/2026) la nuit : jusqu'au créneau suivant — le format de la ligne ne change pas (« échec N — nouvelle tentative dans S s — raison »)
    const attendreS = nuit !== null ? nuit.attendreS : attenteApresEchecS(echecs, r);
    const raison = (issue.raison ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    return { attendreS, motif: `échec ${echecs} — nouvelle tentative dans ${attendreS} s${raison !== '' ? ` — ${raison}` : ''}` };
  }
  if (issue.resultat === 'occupe') {
    return { attendreS: r.attenteVerrouS, motif: `une autre passe tient le verrou — on repasse dans ${r.attenteVerrouS} s` };
  }
  const attendreS = nuit !== null ? nuit.attendreS : r.intervalleS;
  if (issue.resultat === 'inactif') {
    return { attendreS, motif: `aucun compte IMAP configuré — on repasse dans ${attendreS} s` };
  }
  const n = issue.captures ?? 0;
  const quand = nuit !== null ? `prochaine relève à ${nuit.a} (rythme de nuit)` : `prochaine relève dans ${r.intervalleS} s`;
  return {
    attendreS,
    motif: n === 0 ? `rien de nouveau — ${quand}` : `${n} message(s) capturé(s) — ${quand}`,
  };
}

/** État après un tour. Un succès REMET À ZÉRO le compteur d'échecs : seuls les échecs d'affilée allongent l'attente. PUR. */
export function etatApres(issue: IssuePasse, etat: EtatContinu): EtatContinu {
  return { echecsConsecutifs: issue.resultat === 'erreur' ? etat.echecsConsecutifs + 1 : 0 };
}

/** Dépendances de la boucle, injectées → elle se teste sans réseau, sans base et sans attendre. */
export interface DepsContinu {
  /** UNE passe de relève — la vraie, celle du bouton et du CLI. */
  relever(): Promise<IssuePasse>;
  /** Intervalle lu dans `gestion_config`, RELU à chaque tour : changer le réglage n'exige aucun redémarrage. */
  intervalle(): Promise<number>;
  attendre(secondes: number): Promise<void>;
  journal(ligne: string): void;
  /** Rend `false` pour arrêter la boucle. Sert à l'arrêt propre (SIGTERM) et aux tests. */
  continuer(): boolean;
  maintenant(): Date;
  /** 🔴🔴 (Arno, 15/12/2026) la prochaine relève de nuit, demandée APRÈS chaque passe ; `null` (le jour) ou absent : le rythme d'avant. Ne bloque jamais. */
  rythme?(): Promise<{ attendreS: number; a: string } | null>;
}

/**
 * LA BOUCLE. Elle tourne jusqu'à ce qu'on lui demande de s'arrêter — jamais de sa propre initiative.
 *
 * L'intervalle est RELU à chaque tour : `UPDATE gestion_config SET releve_continue_secondes = 30` est pris en compte au
 * tour suivant, sans rien redémarrer. Et si la base ne répond pas, `chargerConfigGestion` se replie sur son défaut :
 * une base momentanément absente ne doit pas arrêter la relève.
 */
export async function boucleContinue(deps: DepsContinu, reglages = REGLAGES_CONTINU_DEFAUT): Promise<number> {
  let etat: EtatContinu = { echecsConsecutifs: 0 };
  let tours = 0;
  let etaitNuit = false;

  while (deps.continuer()) {
    const intervalleS = await deps.intervalle();
    const issue = await deps.relever();
    tours += 1;

    const nuit = deps.rythme === undefined ? null : await deps.rythme().catch(() => null);
    /**
     * ══ 🔴🔴 (Arno, 16/12/2026) À 7H00, LE JOUR REPREND DE FORCE ═══════════════════════════════════════════════════════════════════════════════════
     * « À 7h00 : reprise forcée du rythme de jour + passe immédiate. » La passe immédiate, c'est le rythme de nuit qui la donne (la dernière attente de la
     * nuit va jusqu'à sa fin, puis une relève complète). Mais le COMPTEUR D'ÉCHECS, lui, traversait la nuit : après une nuit de refus de Gmail, la première
     * relève du jour qui échouait attendait d'emblée le plafond — c'est le débordement du matin (06/12, 07/12, 11/12 : « Résolu » à 9h20, 10h15). Ici, au
     * premier tour du jour, les échecs de la nuit sont oubliés : le jour repart de sa première attente (1 min), comme s'il n'y avait pas eu de nuit.
     */
    if (etaitNuit && nuit === null && etat.echecsConsecutifs > 0) {
      deps.journal(`[${deps.maintenant().toISOString()}] fin de la nuit — rythme de jour repris, ${etat.echecsConsecutifs} échec(s) de la nuit oublié(s)`);
      etat = { echecsConsecutifs: 0 };
    }
    etaitNuit = nuit !== null;
    const suite = suiteDuTour(issue, etat, { ...reglages, intervalleS, nuit });
    etat = etatApres(issue, etat);
    // Une ligne par tour, horodatée : c'est ce qui permet de dire « elle tourne et ne trouve rien » plutôt que de
    //   devoir deviner entre « elle tourne » et « elle est morte ».
    deps.journal(`[${deps.maintenant().toISOString()}] ${suite.motif}`);

    if (!deps.continuer()) break;
    await deps.attendre(suite.attendreS);
  }
  return tours;
}

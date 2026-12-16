/**
 * CLI `gestion:relever-continu` — LOT 5-DIRECT : LA RELÈVE QUI NE S'ARRÊTE PAS.
 *
 * Elle rappelle la MÊME passe que le bouton « Relever maintenant » et que `gestion:relever --appliquer` : mêmes chemins
 * de capture, même verrou, même journal de passes, même idempotence UID + UIDVALIDITY, même reprise après coupure. Elle
 * n'ajoute qu'une chose : un tour toutes les N secondes (réglage `gestion_config.releve_continue_secondes`, 60 par
 * défaut, relu à CHAQUE tour).
 *
 * 🔒 LECTURE STRICTE DE LA BOÎTE, comme toute la relève : ouverture en `readOnly` (EXAMINE), aucun drapeau posé, rien
 * de déplacé ni supprimé, aucun envoi. Ce fichier n'importe RIEN de neuf côté réseau — il réutilise `relever`.
 *
 * 🔴 ELLE NE S'ARRÊTE JAMAIS D'ELLE-MÊME. Ne rien trouver est son état normal. Elle s'arrête sur SIGINT/SIGTERM
 * (Ctrl-C, `launchctl unload`), proprement : le tour en cours se termine, le verrou est rendu, rien n'est laissé à
 * moitié fait.
 *
 * Usage :
 *   npm run gestion:relever-continu            # tourne jusqu'à Ctrl-C
 *   npm run gestion:relever-continu -- --un-tour   # un seul tour (vérification), puis sortie
 */
import '../lib/chargerEnv';
import { estPointEntree } from '../lib/scripts/pointEntree';
import { INTERVALLE_FILE_ENVOI_S } from '../lib/gestion/travailleurEnvoiContinu';
import { CHIEN_DE_GARDE_GRACE_S, CHIEN_DE_GARDE_MINUTES, CHIEN_DE_GARDE_PAS_S, decisionChienDeGarde } from '../lib/gestion/chienDeGarde';

/** Un seul tour puis sortie — pour vérifier que tout est branché sans lancer un processus de longue durée. PUR. */
export function lireUnTour(argv: readonly string[]): boolean {
  return argv.includes('--un-tour');
}

/** En-tête imprimé AVANT la moindre connexion : devant un terminal muet, « ça tourne » et « c'est bloqué » se ressemblent. */
/**
 * 🔴 LE PRÉFIXE DES LIGNES DE LA SUITE DE RELÈVE. Il vit ici parce que c'est ici qu'on s'en sert pour TRIER, et
 * une épreuve vérifie que `suiteReleveReel` n'émet aucune ligne sans lui. Deux endroits, une seule vérité.
 */
export const PREFIXE_SUITE = 'suite : ';
/**
 * 🔴 (04/12/2026) la ligne du journal quand le spam et la corbeille ont été relus (une passe réussie sur dix).
 * (07/12/2026) Ils passent désormais par la connexion GARDÉE de la boîte de gestion : aucune ouverture de session de plus.
 */
export const LIGNE_ANNEXES = 'spam et corbeille relus (sur la connexion IMAP gardée : aucune ouverture de session de plus)';

export function enTete(unTour: boolean): string[] {
  return [
    '',
    '[gestion:relever-continu] RELÈVE CONTINUE — la boîte est relue en boucle, en LECTURE STRICTE.',
    '  + file d’envoi : les mails en attente partent, et les pièces du Drive sont récupérées (lot ENVOI-ARRIERE-PLAN).',
    unTour ? '  mode : UN SEUL TOUR (--un-tour), puis sortie.' : '  mode : en continu. Ctrl-C pour arrêter proprement.',
    '  intervalle : lu dans gestion_config.releve_continue_secondes (60 s par défaut), relu à chaque tour.',
    // 🔴🔴 (Arno, 16/12/2026) le jour, jamais plus de 5 min sans nouvelle tentative ; à 7h00, le jour repart de zéro
    '  après un échec, le jour : nouvelle tentative dans 1, 2, 4 puis 5 min au plus (jamais 15, 30 ou 60) ; la nuit : au créneau suivant ; à la fin de la nuit : rythme de jour repris, compteur d’échecs remis à zéro.',
    '  connexion IMAP : UNE seule, gardée d’une passe à l’autre ; rouverte seulement si elle tombe (une ligne « connexion IMAP ouverte » à chaque fois).',
    // 🔴🔴 (Arno, 16/12/2026) la file d'envoi ne dépend plus du tour de la relève : son travailleur a son propre minuteur
    `  file d’envoi : travailleur INDÉPENDANT de la relève — une passe toutes les ${INTERVALLE_FILE_ENVOI_S} s, quel que soit le rythme (jour / nuit) ou l’état de la relève ; et la file passe AVANT chaque relève (les envois d’abord).`,
    // 🔴🔴 (Arno, 16/12/2026) le chien de garde : le jour, 6 min sans passe réussie → le service se relance (systemd le redémarre)
    `  chien de garde : le jour, ${CHIEN_DE_GARDE_MINUTES} min sans passe réussie → arrêt journalisé et relance par systemd (la nuit, il dort).`,
    '',
  ];
}

/**
 * L'ATTENTE ENTRE DEUX TOURS, et le moyen de l'interrompre.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 LA MINUTERIE EST RÉFÉRENCÉE, ET C'EST L'INVERSE DE CE QUI ÉTAIT ÉCRIT ICI. Elle portait un `unref()`, censé
 * « laisser Node sortir quand on a demandé l'arrêt ». Effet RÉEL, mesuré le 25/09/2026 dans le journal du job
 * launchd : une minuterie déréférencée ne retient plus rien, et comme la connexion IMAP est refermée entre deux
 * tours, Node ne voyait plus aucune raison de vivre — il SORTAIT pendant l'attente, proprement (code 0), après UN
 * SEUL tour. Trois en-têtes et trois PID différents dans le journal l'ont montré en trois minutes.
 *
 * CE QUI RENDAIT LE DÉFAUT INVISIBLE : `KeepAlive` relançait le job. Une passe avait bien lieu chaque minute et le
 * résultat semblait juste — mais le processus de longue durée n'existait plus. Chaque tour repayait le démarrage de
 * Node, de tsx et de la connexion ; le réglage « relu à chaud » ne servait plus à rien ; et un redémarrage en boucle
 * ressemblait trait pour trait à un fonctionnement normal.
 *
 * L'ARRÊT PROPRE EST OBTENU PAR UN RÉVEIL EXPLICITE, jamais en laissant Node s'échapper : `reveiller()` annule la
 * minuterie et résout l'attente tout de suite, si bien que SIGTERM rend la main en quelques millisecondes au lieu
 * d'attendre la fin du délai.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * `programmer` / `annuler` sont injectables : c'est ce qui permet d'éprouver l'attente sans attendre.
 */
export function creerMinuterie(o: {
  programmer?: (rappel: () => void, ms: number) => unknown;
  annuler?: (jeton: unknown) => void;
} = {}): { attendre: (secondes: number) => Promise<void>; reveiller: () => void } {
  const programmer = o.programmer ?? ((rappel, ms) => setTimeout(rappel, ms));
  const annuler = o.annuler ?? ((jeton) => clearTimeout(jeton as ReturnType<typeof setTimeout>));
  let reveil: (() => void) | null = null;
  return {
    attendre: (secondes) => new Promise<void>((resolve) => {
      let sonne = false;
      const jeton = programmer(() => { sonne = true; reveil = null; resolve(); }, secondes * 1000);
      // Si l'horloge a déjà sonné (cas d'une horloge synchrone, en test), il n'y a plus rien à réveiller : poser le
      //   réveil ici ressusciterait une attente terminée, et un `reveiller()` tardif annulerait une minuterie morte.
      if (sonne) return;
      reveil = () => { annuler(jeton); reveil = null; resolve(); };
    }),
    reveiller: () => { reveil?.(); },
  };
}

/** Câblage RÉEL (imports dynamiques : gardent imapflow et pg hors du graphe importé par les tests). */
async function main(): Promise<void> {
  const unTour = lireUnTour(process.argv);
  for (const l of enTete(unTour)) console.log(l);
  for (const m of (await import('../lib/config/verifierUrlsPubliques')).verifierUrlsPubliques(process.env)) console.warn(m);

  const { boucleContinue } = await import('../lib/gestion/releveContinue');
  const { relever, ouvrirSessionReleve } = await import('../lib/gestion/releveReelle');
  const { chargerConfigGestion } = await import('../lib/gestion/config');

  /**
   * ══ 🔴🔴 LOT ACCUEIL-GESTION, POINT 0 — CE DÉMON TOURNE-T-IL AVEC LE CODE DU JOUR ? ═════════════════════════
   *
   * DEMANDE D'ARNO : « redémarre com.sansvisavis.gestion-continu, VÉRIFIE QU'IL TOURNE AVEC LE NOUVEAU CODE
   * (journal : lecture Monga active) ».
   *
   * 🔴 LA QUESTION EST RÉELLE, ET ELLE A DÉJÀ COÛTÉ. Ce job garde son code EN MÉMOIRE : il a été lancé une fois,
   * et un `git commit` ne le change pas. Au lot MONGA-1, la lecture Monga a été câblée dans la suite de relève
   * sans que ce démon ne la connaisse — et rien, dans son journal, ne permettait de le savoir. Une ligne au
   * démarrage répond en une seconde à « est-il à jour ? », sans attendre qu'un mail Monga veuille bien arriver.
   *
   * ⚠️ UNE SEULE LIGNE, AU DÉMARRAGE, et jamais dans la boucle : « un journal bavard ne se lit plus » est la
   * règle de ce fichier, et elle vaut aussi pour les bonnes nouvelles.
   *
   * ⚠️ ELLE NE PEUT PAS EMPÊCHER LA RELÈVE DE PARTIR : la sonde avale ses erreurs et le courrier passe avant
   * tout. Une base muette ne dit donc pas « inactive », elle dit qu'on n'a pas pu savoir.
   */
  const { mongaDisponible } = await import('../lib/gestion/schema');
  let motMonga = 'lecture Monga : indéterminée (la base n’a pas répondu)';
  try {
    motMonga = (await mongaDisponible())
      ? 'lecture Monga : ACTIVE (migration 311 appliquée) — les mails Monga sont lus à chaque relève'
      : 'lecture Monga : inactive (migration 311 non appliquée) — les mails Monga restent du courrier ordinaire';
  } catch { /* la sonde ne doit jamais retarder le courrier */ }
  console.log(`  ${motMonga}`);
  console.log('');

  // Arrêt PROPRE : on ne coupe pas au milieu d'une passe. Le drapeau est lu entre deux tours, jamais pendant.
  let vivant = true;
  let toursRestants = unTour ? 1 : Number.POSITIVE_INFINITY;
  const minuterie = creerMinuterie();
  // 🔴🔴 (Arno, 16/12/2026) le minuteur PROPRE du travailleur d'envoi : il n'attend jamais celui de la relève
  const minuterieFile = creerMinuterie();
  /**
   * ══ 🔴🔴 (Arno, 07/12/2026) UNE SEULE CONNEXION IMAP, GARDÉE D'UNE PASSE À L'AUTRE ═════════════════════════════════════════════════
   *
   * MESURÉ sur svav-prod (`.captures/diagnostic-releve-2026-12-07/`) : à chaque trou de la relève, Gmail refusait l'OUVERTURE DE SESSION —
   * « NO [ALERT] Account exceeded command or bandwidth limits » (204 échecs sur 205). La relève en ouvrait une NEUVE à chaque passe : une par
   * minute, ~1 400 par jour, sur une boîte dont la limite est commune à tous les logiciels qui la lisent.
   *
   * Elle n'en ouvre plus qu'UNE, que chaque passe reprend (`sessionImap.ts`) ; une nouvelle n'est ouverte que si celle-ci est tombée, et la
   * session l'écrit alors ici : « connexion IMAP ouverte (n° N …) ». Compter ces lignes sur le serveur dit si la relève se reconnecte.
   *
   * ⚠️ RIEN N'EST OUVERT ICI : la première passe ouvre la connexion. À l'arrêt (SIGTERM), elle est fermée proprement, après le dernier tour.
   */
  const session = ouvrirSessionReleve((l) => console.log(`  ${l}`));
  // 🔴🔴 (Arno, 04/12/2026) le spam et la corbeille : une passe réussie sur dix (`rythmeDossiersAnnexes`) ; la boîte de gestion : à chaque passe
  const { annexesDues, compteurApres } = await import('../lib/gestion/rythmeDossiersAnnexes');
  let compteurAnnexes: number | null = null;
  /**
   * ══ 🔴🔴 (Arno, 15/12/2026) LE RYTHME DE NUIT ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
   * « limiter le soir à partir de 21h30 jusqu'à 7h00 le lendemain matin le nombre de relèves à une toutes les 30 minutes, pour ne pas dépasser le quota et avoir
   * en heures de travail des relèves effectives toutes les minutes. » Réglages relus à CHAQUE tour (Permis › Réglages, migration 562 ; sans elle : 21:30, 07:00,
   * 30 min). La nuit : une relève par créneau, connexion fermée entre deux, chacune COMPLÈTE (spam et corbeille : elles sont rares) ; à la fin de la nuit, une
   * relève complète aussitôt, puis chaque minute. Ce qui est relevé, classé, rattaché ne change pas — seulement quand. « Relever maintenant » : à toute heure.
   */
  const { estDeNuit, heureLisible, prochaineReleveDeNuit, reglageValide } = await import('../lib/gestion/rythmeNuit');
  const { lireRythmeNuit } = await import('../lib/sitadel/veilleConfig');
  const reglageNuit = async () => {
    const r = await lireRythmeNuit().catch(() => null);
    return reglageValide(r === null ? null : { debut: r.releveNuitDebut, fin: r.releveNuitFin, minutes: r.releveNuitMinutes });
  };
  let etaitNuit = false;
  const arreter = (signal: string) => {
    if (!vivant) return;
    vivant = false;
    console.log(`\n[gestion:relever-continu] ${signal} reçu — arrêt après le tour en cours.`);
    // Sans ce réveil, l'arrêt attendrait la fin du délai — jusqu'à une minute avant de rendre la main.
    minuterie.reveiller();
    minuterieFile.reveiller();
  };
  process.on('SIGINT', () => arreter('SIGINT'));
  process.on('SIGTERM', () => arreter('SIGTERM'));

  /**
   * ══ 🔴🔴 (Arno, 16/12/2026) LE CHIEN DE GARDE ═════════════════════════════════════════════════════════════════════════════════════════════════════════
   * « si aucune passe réussie depuis 6 min le jour, le service se relance de lui-même (journalisé) ; si ça échoue encore, alerte ». Un regard toutes les
   * 30 s (`chienDeGarde.ts`, pur) ; la nuit il dort. Quand il aboie : arrêt PROPRE (la passe en cours a 15 s pour finir, la file d'envoi aussi), puis
   * sortie forcée (code 3 : l'alerte « échec de l'unité » part en plus) si rien n'a fini ; systemd redémarre le service (Restart=always) avec une
   * connexion neuve. La surveillance (10 min le jour) dit la cause si ça ne suffit pas.
   */
  let derniereReussiteLe: Date | null = null;
  const demarreLe = new Date();
  const chien = unTour ? null : setInterval(async () => {
    let deNuit = false;
    try { deNuit = estDeNuit(new Date(), await reglageNuit()); } catch { /* réglage illisible : le jour, c'est le cas le plus strict */ }
    const d = decisionChienDeGarde({ derniereReussiteLe, demarreLe, maintenant: new Date(), deNuit: deNuit });
    if (!d.relancer || !vivant) return;
    console.error(`[gestion:relever-continu] ${d.motif}`);
    arreter('chien de garde');
    setTimeout(() => { console.error('[gestion:relever-continu] chien de garde : la passe en cours ne finit pas — sortie forcée'); process.exit(3); }, CHIEN_DE_GARDE_GRACE_S * 1000).unref();
  }, CHIEN_DE_GARDE_PAS_S * 1000);

  /**
   * ══ 🔴🔴 (Arno, 16/12/2026, 21h36) LE TRAVAILLEUR D'ENVOI, INDÉPENDANT DE LA RELÈVE ═════════════════════════════════════════════════════════════
   * « Je préfère avoir des petits trous sur les relèves que sur les envois mails si je dois choisir. » La file d'envoi ne tournait qu'au tour suivant
   * de la relève : une relève en attente (refus de Gmail : jusqu'à 15 min ; nuit : 30 min) retardait d'autant les nouvelles tentatives d'un envoi.
   * Elle tourne désormais À PART, toutes les 15 s, quel que soit l'état ou le rythme de la relève (`travailleurEnvoiContinu.ts`) ; la relève garde
   * son appel avant chaque passe (le filet), les deux étant sérialisés (une passe à la fois dans ce processus). Lancée ICI, avant la boucle de la
   * relève : un refus de Gmail à la première relève ne retarde pas le premier mail. En mode --un-tour, pas de boucle de file : le tour unique de la
   * relève la passe déjà.
   */
  const { boucleFileEnvoi } = await import('../lib/gestion/travailleurEnvoiContinu');
  const { passeFileEnvoi: passeFile } = await import('../lib/gestion/travailleurEnvoiReel');
  const { resumePasse: resumeFile } = await import('../lib/gestion/travailleurEnvoi');
  const boucleFile = unTour ? Promise.resolve(0) : boucleFileEnvoi({
    passe: async () => { const r = await passeFile(); return r === null ? null : resumeFile(r); },
    attendre: (s) => (vivant ? minuterieFile.attendre(s) : Promise.resolve()),
    journal: (l) => console.log(`  ${l}`),
    continuer: () => vivant,
  });

  /**
   * 🔴 LA CONNEXION GARDÉE EST FERMÉE QUOI QU'IL ARRIVE (`finally`). Un socket ouvert RETIENT Node : sans cette fermeture, une erreur dans
   * la boucle laisserait un processus vivant qui ne relève plus rien — « actif » pour systemd, donc jamais relancé. Fermée, le processus
   * sort, et systemd le relance (Restart=always). C'est le défaut du 25/09/2026 à l'envers : là, rien ne retenait Node ; ici, il ne faut
   * pas que la connexion le retienne à tort.
   */
  let tours = 0;
  try {
  tours = await boucleContinue({
    relever: async () => {
      /**
       * ══ 🔴 LOT ENVOI-ARRIERE-PLAN — LA FILE D'ENVOI, AVANT LA RELÈVE ═══════════════════════════════════════
       *
       * C'est le FILET DE SÉCURITÉ demandé par Arno, et il couvre trois cas que rien d'autre ne couvre :
       *   · le processus Next.js est mort entre le clic et l'envoi (redémarrage, déploiement, plantage) ;
       *   · une pièce du Drive n'était pas encore prête à la passe précédente ;
       *   · une erreur passagère a fait reporter l'envoi, et il faut réessayer.
       *
       * 🔴 AVANT LA RELÈVE, ET PAS APRÈS. La relève IMAP prend plusieurs secondes ; faire attendre un mail déjà
       * écrit derrière elle ajouterait ce délai à chaque envoi. La file passe d'abord — elle est presque toujours
       * vide, donc elle ne coûte rien.
       *
       * ⚠️ ELLE NE PEUT PAS FAIRE ÉCHOUER LA RELÈVE : `passeFileEnvoi` ne jette jamais (elle rend `null` en cas de
       * problème). Un courrier non relevé parce qu'un mail n'a pas pu partir serait un second défaut pour le prix
       * d'un.
       */
      const { passeFileEnvoi } = await import('../lib/gestion/travailleurEnvoiReel');
      const { resumePasse } = await import('../lib/gestion/travailleurEnvoi');
      const file = await passeFileEnvoi();
      if (file !== null) {
        const ligne = resumePasse(file);
        // Une passe qui n'a rien fait ne DIT rien : un journal bavard ne se lit plus.
        if (ligne !== null) console.log(`  ${ligne}`);
      }

      // `appliquer = true` : c'est une VRAIE passe. Le journal de la passe est écrit par `executerReleveGestion`.
      // LOT 5-VEILLE — `automatique` la fait journaliser « planifie ». C'est ce mot, et lui seul, qui permet à
      //   l'écran de distinguer « l'ordonnanceur tourne » de « quelqu'un a cliqué » — la question qu'on ne pouvait
      //   pas poser le 25/09, pendant les dix heures sans courrier.
      /**
       * ══ 🔴🔴 LOT ACCUEIL-GESTION, POINT 0 — LE JOURNAL DE LA **SUITE**, ET LUI SEUL ═══════════════════════════
       *
       * Il valait `undefined`, si bien que TOUT ce que la suite raconte — avis de non-remise rattachés, biens
       * cochés avant l'envoi, échanges réexaminés, et depuis le lot MONGA-1 les mails Monga lus et classés —
       * restait invisible ici. C'est précisément ce qu'Arno demande de pouvoir lire.
       *
       * 🔴🔴 MAIS `relever` DONNE LE MÊME JOURNAL À DEUX CHOSES : la relève IMAP elle-même ET la suite. Le lui
       * passer en entier a été essayé, et MESURÉ dans ce journal : cinq lignes de plus À CHAQUE TOUR (« recherche
       * des messages de la fenêtre… », « passe terminée… », « corbeille… », « étoiles… »), soit environ sept
       * mille lignes par jour pour un journal qu'on lit quand quelque chose ne va pas. C'est exactement le
       * « journal bavard » que ce fichier s'interdit.
       *
       * 🔴 D'OÙ LE FILTRE SUR `PREFIXE_SUITE`. Les dix lignes de `suiteReleveReel` commencent toutes par ce
       * préfixe — ce n'est pas une coïncidence qu'on exploite, c'est la convention du fichier, et une épreuve la
       * tient (`relever-gestion-continu.test.ts`) pour qu'une onzième ligne ne puisse pas naître sans lui.
       *
       * ⚠️ ZÉRO LIGNE DE PLUS SUR UN TOUR CALME : la suite sort tout de suite (« rien de nouveau à rattacher »)
       * et chacune de ses étapes ne parle que lorsqu'elle a fait quelque chose.
       */
      // (15/12/2026) la nuit, et la première relève du matin : COMPLÈTES (spam et corbeille) ; le jour : une passe réussie sur dix, comme avant
      const nuit = estDeNuit(new Date(), await reglageNuit());
      const avecAnnexes = annexesDues(compteurAnnexes) || nuit || etaitNuit;
      const issue = await relever(
        true, (l) => { if (l.startsWith(PREFIXE_SUITE)) console.log(`  ${l}`); }, { automatique: true, session, ...(avecAnnexes ? {} : { sansDossiersAnnexes: true }) });
      compteurAnnexes = compteurApres(compteurAnnexes, issue.resultat, avecAnnexes);
      // 🔴 (16/12/2026) le repère du chien de garde : la dernière passe RÉUSSIE
      if (issue.resultat === 'ok') derniereReussiteLe = new Date();
      // la nuit : la connexion n'attend pas le créneau suivant (Gmail la couperait, et la rouvrir au matin coûte une session de toute façon)
      if (nuit) await session.reposer?.().catch(() => undefined);
      etaitNuit = nuit;
      // une ligne toutes les ~10 min (jamais à chaque tour) : elle dit que le spam et la corbeille ont bien été relus
      if (avecAnnexes && issue.resultat === 'ok') console.log(`  ${LIGNE_ANNEXES}`);

      /**
       * ══ 🔴🔴 LOT DOCUMENTS-AUTO-SUITE — LES DOCUMENTS SE RANGENT AU FIL DE L'EAU ═════════════════════════════
       *
       * DÉCISION D'ARNO (01/10/2026) : « Les nouveaux documents relevés suivent la même règle au fil de l'eau » et
       * « une fiche complétée plus tard range automatiquement les documents devenus certains, qui quittent alors
       * la Réception pour leur fiche ».
       *
       * 🔴 APRÈS LA RELÈVE, ET NON AVANT — à l'inverse de la file d'envoi juste au-dessus. Ce qu'on range, ce sont
       * les documents que la relève vient d'écrire : passer avant reviendrait à toujours ranger avec un tour de
       * retard.
       *
       * ⚠️ `seulementNonRanges` EST CE QUI REND LA PASSE GRATUITE EN RÉGIME NORMAL. Elle ne relit que les
       * documents sans fiche (environ 3 500 aujourd'hui, en mémoire), n'écrit que ce qui change, et ne touche pas
       * aux 24 000 déjà rangés. C'est aussi elle qui réalise la seconde phrase d'Arno : un document sans fiche est
       * reproposé à CHAQUE passe, donc il se range tout seul le jour où l'annuaire le permet.
       *
       * 🔴 ELLE NE PEUT PAS FAIRE ÉCHOUER LA RELÈVE. Même contrat que la file d'envoi : le courrier relevé est
       * acquis, et un rangement qui échoue ne doit pas le remettre en cause. L'erreur est dite, puis oubliée.
       */
      try {
        const { rangerLesDocuments } = await import('../lib/gestion/documentsAutoRepo');
        const c = await rangerLesDocuments({
          appliquer: true, seulementNonRanges: true, auteurLibelle: 'relève continue',
        });
        if (c.ecrits > 0 || c.rendusVisibles > 0 || c.remisEnAutomatique > 0) {
          console.log(`  documents automatiques : ${c.ecrits} rangé(s), `
            + `${c.rendusVisibles} vers la Réception, ${c.remisEnAutomatique} vers leur fiche`);
        }
      } catch (e) {
        console.log(`  ⚠ rangement des documents automatiques impossible ce tour-ci : ${(e as Error).message}`);
      }

      toursRestants -= 1;
      // 🔴 (04/12/2026) la raison d'un échec (réponse du serveur IMAP comprise) sur la ligne « échec N » du journal
      return { resultat: issue.resultat, captures: issue.rapport?.captures ?? null, ...(issue.resultat === 'erreur' && issue.raison ? { raison: issue.raison } : {}) };
    },
    // RELU à chaque tour : `UPDATE gestion_config SET releve_continue_secondes = 30` prend effet au tour suivant,
    //   sans rien redémarrer. Base injoignable ⇒ `chargerConfigGestion` se replie sur 60 s (elle ne jette jamais).
    intervalle: async () => (await chargerConfigGestion()).releveContinueSecondes,
    // L'attente RETIENT le processus (voir `creerMinuterie`) ; l'arrêt la réveille au lieu de laisser Node s'échapper.
    attendre: (s) => (vivant ? minuterie.attendre(s) : Promise.resolve()),
    journal: (l) => console.log(`  ${l}`),
    continuer: () => vivant && toursRestants > 0,
    maintenant: () => new Date(),
    // (15/12/2026) après chaque passe : la prochaine relève de nuit (créneau suivant, ou la fin de la nuit), ou `null` le jour
    rythme: async () => {
      const p = prochaineReleveDeNuit(new Date(), await reglageNuit());
      return p === null ? null : { attendreS: p.attendreS, a: `${heureLisible(p.a)}${p.complete ? ', relève complète' : ''}` };
    },
  });

  } finally {
    // La relève a fini (SIGTERM, le chien de garde, ou le tour unique) : le chien se tait, le travailleur d'envoi s'arrête aussi, après sa passe en cours.
    if (chien !== null) clearInterval(chien);
    vivant = false;
    minuterieFile.reveiller();
    const toursFile = await boucleFile.catch(() => 0);
    if (!unTour) console.log(`  file d’envoi : travailleur arrêté après ${toursFile} passe(s).`);
    // Rendue à Gmail proprement (LOGOUT, borné à quelques secondes), après le dernier tour — jamais au milieu d'une passe.
    await session.fermer();
  }
  console.log(`\n[gestion:relever-continu] arrêt après ${tours} tour(s).`);
}

// Point d'entrée : n'exécute `main()` que si le fichier est lancé DIRECTEMENT, jamais à l'import par un test.
const lanceDirect = estPointEntree(import.meta.url);
if (lanceDirect) {
  void main()
    .catch((e) => { console.error('[gestion:relever-continu] échec', e); process.exitCode = 1; })
    .finally(async () => { const { closePool } = await import('../lib/db/client'); await closePool(); });
}

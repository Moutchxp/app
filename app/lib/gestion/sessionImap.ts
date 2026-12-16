/**
 * MODULE « GESTION » — LA CONNEXION IMAP GARDÉE D'UNE PASSE À L'AUTRE (Arno, 07/12/2026). Module PUR : aucun imapflow, aucune base — la
 * fabrique des connexions est INJECTÉE (la vraie est dans `releveReelle.ts`).
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * POURQUOI — MESURÉ SUR svav-prod (relevés en lecture seule du 07/12/2026, `.captures/diagnostic-releve-2026-12-07/`).
 *
 * Alertes « Relève Gestion : aucune passe réussie depuis N min » depuis le 30/11. Aucune passe lente (médiane 10 à 16 s, 99 % sous 104 s), aucun
 * verrou, serveur inoccupé à 99,8 % : à chaque trou, Gmail REFUSE L'OUVERTURE DE SESSION —
 *     NO [ALERT] Account exceeded command or bandwidth limits. (Failure)        (204 échecs sur 205 depuis que la raison est écrite)
 * — puis l'attente croissante de la boucle (30 s … 15 min) étire le refus en trous de 17, 32, 47 ou 62 minutes (50 des 52 trous).
 *
 * La limite est celle de la BOÎTE ENTIÈRE, tous logiciels confondus. Or la relève ouvrait une session NEUVE à chaque passe : une ouverture par
 * minute (trois avant le 04/12), ~1 400 par jour, et une dizaine de commandes à chaque fois (CAPABILITY, ID, AUTHENTICATE, NAMESPACE, ENABLE,
 * LIST, EXAMINE, SEARCH, LOGOUT…). L'usage normal d'IMAP est l'inverse : un logiciel de messagerie garde sa connexion ouverte et y repose
 * ses questions.
 *
 * D'OÙ : la relève CONTINUE garde UNE connexion. Chaque passe la reprend (EXAMINE du dossier, puis la recherche, exactement comme avant) ; le
 * spam et la corbeille passent par la même. Une ouverture de session n'a plus lieu qu'au démarrage, ou quand la connexion est tombée.
 *
 * CE QUI NE CHANGE PAS : ce que fait une passe (mêmes commandes de lecture, boîte en EXAMINE, aucun drapeau posé), son rythme (une par minute),
 * le journal des passes, le bouton « Relever maintenant » et le CLI (une connexion par passe, comme avant : ils ne passent pas de session).
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
import { ErreurConnexion, type ClientDossier } from './clientSurveille';

/** Une connexion réelle à la boîte, et de quoi juger si elle peut encore servir. */
export interface ConnexionReleve {
  /** Le client de la boîte, DÉJÀ enveloppé par `surveiller` (une coupure y devient une `ErreurConnexion`). */
  client: ClientDossier;
  /** Faux dès qu'une erreur de connexion a été notée, ou que le socket est fermé (par nous, par le serveur). Lecture locale, sans réseau. */
  saine(): boolean;
  /** Coupe le socket sans attendre le serveur (idempotent). Sert à borner la fermeture : un LOGOUT sur un lien figé ne retient personne. */
  couper?(): void;
}

/** Au-delà, on n'attend plus la réponse du serveur au LOGOUT : le socket est coupé. Un LOGOUT normal répond en moins d'une seconde. */
export const DELAI_FERMETURE_MS = 10_000;

export interface SessionImap {
  /**
   * Le client à donner à UNE passe : toujours la même façade, posée sur la connexion gardée. `null` : aucun compte IMAP configuré (comme avant).
   * Rien n'est ouvert ici : c'est `ouvrir()`, appelé par la capture, qui reprend la connexion gardée ou en ouvre une.
   */
  client(): Promise<ClientDossier | null>;
  /** La connexion ne doit PAS servir à la passe suivante (passe en erreur) : LOGOUT tenté, socket fermé. La suivante en ouvrira une neuve. */
  abandonner(): Promise<void>;
  /**
   * ══ 🔴🔴 (Arno, 16/12/2026) IMAP PERSISTANT — après une passe en erreur, la connexion n'est fermée QUE si elle est tombée ════════════════════════
   * Depuis le 07/12, une passe en erreur jetait sa connexion « quelle que soit la cause » : la tentative suivante rouvrait une session (AUTHENTICATE) —
   * précisément la commande que Gmail refuse quand la boîte est à sa limite (« Account exceeded command or bandwidth limits »). Un refus du serveur
   * sur une commande, une boîte introuvable, un message illisible : la connexion est SAINE, on la garde ; la tentative suivante la reprend sans ouvrir de
   * session. Tombée (socket fermé, erreur de connexion notée) : fermée, comme avant. Rend ce qui a été fait, pour le journal et les épreuves.
   */
  abandonnerSiTombee?(): Promise<'gardee' | 'fermee' | 'aucune'>;
  /** Arrêt du service : même geste. */
  fermer(): Promise<void>;
  /**
   * 🔴🔴 (Arno, 15/12/2026) LE RYTHME DE NUIT : la connexion est fermée entre deux relèves de nuit (LOGOUT, socket fermé) ; la relève suivante en ouvrira
   * une, et le journal dira pourquoi (« rythme de nuit : fermée entre deux relèves »).
   */
  reposer?(): Promise<void>;
  /** Pour le journal et les épreuves : sessions ouvertes depuis le démarrage, dossiers ouverts sur la connexion en cours. */
  compteurs(): { connexions: number; dossiersSurLaConnexion: number };
}

/**
 * OUVRE UNE SESSION — au sens « ce qui dure » : aucune connexion n'est faite ici.
 *
 * `fabriquer` rend une connexion NEUVE, pas encore ouverte (`null` : aucun compte configuré). `journal` reçoit UNE ligne par ouverture de
 * session réelle : c'est elle qu'on compte sur le serveur pour vérifier que la relève ne se reconnecte plus à chaque passe.
 */
export function ouvrirSessionImap(
  fabriquer: () => Promise<ConnexionReleve | null>, journal?: (ligne: string) => void, delaiFermetureMs = DELAI_FERMETURE_MS,
): SessionImap {
  /** La connexion OUVERTE et gardée. `null` : aucune (démarrage, ou la précédente a été fermée). */
  let courante: ConnexionReleve | null = null;
  /** Une connexion fabriquée par `client()` et pas encore ouverte : `ouvrir()` la prend, au lieu d'en fabriquer une seconde. */
  let preparee: ConnexionReleve | null = null;
  let connexions = 0;
  let dossiers = 0;
  /**
   * La connexion vient d'être REPRISE d'une passe précédente et n'a encore rien répondu depuis. Tant que c'est vrai, un échec de connexion à
   * l'ouverture du dossier n'est pas une passe ratée : la connexion est tombée pendant l'attente, on en ouvre une et on rejoue UNE fois.
   */
  let reprise = false;
  /** Pourquoi la prochaine ouverture de session aura lieu — écrit au journal avec elle (c'est ce qu'on lira sur le serveur). */
  let motifOuverture = 'démarrage';

  /** LOGOUT tenté, puis socket coupé quoi qu'il arrive — et sans attendre plus de `delaiFermetureMs` un serveur qui ne répond plus. */
  const fermerConnexion = async (c: ConnexionReleve): Promise<void> => {
    let minuterie: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        c.client.fermer().catch(() => undefined), // best-effort : refermer une connexion morte ne doit jamais faire échouer la passe
        new Promise<void>((resoudre) => { minuterie = setTimeout(resoudre, delaiFermetureMs); }),
      ]);
    } finally {
      if (minuterie !== undefined) clearTimeout(minuterie);
      try { c.couper?.(); } catch { /* idem */ }
    }
  };

  const fermerVraiment = async (pourquoi: string): Promise<void> => {
    const c = courante;
    courante = null;
    reprise = false;
    if (c === null) return;
    motifOuverture = pourquoi;
    await fermerConnexion(c);
  };

  const connecter = async (): Promise<ConnexionReleve> => {
    const neuve = preparee ?? await fabriquer();
    preparee = null;
    if (neuve === null) throw new Error('connexion impossible : aucun compte IMAP configuré');
    try {
      await neuve.client.ouvrir(); // l'ouverture de session : un refus de Gmail sort ICI, tel quel (avec sa raison)
    } catch (e) {
      await fermerConnexion(neuve); // aucun socket orphelin derrière une ouverture refusée
      throw e;
    }
    courante = neuve;
    connexions += 1;
    dossiers = 0;
    reprise = false;
    journal?.(`connexion IMAP ouverte (n° ${connexions} depuis le démarrage — ${motifOuverture})`);
    return neuve;
  };

  const exiger = (): ClientDossier => {
    if (courante === null) throw new ErreurConnexion('la connexion à la boîte n’est pas ouverte');
    return courante.client;
  };

  const facade: ClientDossier = {
    ouvrir: async () => {
      if (courante !== null && courante.saine()) { reprise = true; return; } // la connexion gardée : aucune ouverture de session
      await fermerVraiment('la précédente est tombée');
      await connecter();
    },
    ouvrirBoite: async (chemin) => {
      try {
        await exiger().ouvrirBoite(chemin);
      } catch (e) {
        // Rejoué UNE fois, et seulement si c'est la CONNEXION reprise qui a lâché. Un refus du serveur sur une connexion saine (dossier
        //   introuvable…) est rendu tel quel : en ouvrir une autre n'y changerait rien, et coûterait une ouverture de session.
        const connexionEnCause = e instanceof ErreurConnexion || courante === null || !courante.saine();
        if (!reprise || !connexionEnCause) throw e;
        await fermerVraiment('la précédente ne répondait plus à la reprise');
        await (await connecter()).client.ouvrirBoite(chemin);
      }
      reprise = false;
      dossiers += 1;
    },
    // `async` partout : une connexion absente donne une promesse REJETÉE, jamais une exception lancée hors de la promesse.
    chercher: async (criteres) => exiger().chercher(criteres),
    telechargerMessage: async (uid) => exiger().telechargerMessage(uid),
    telechargerEntetes: async (uid) => {
      const c = exiger();
      if (!c.telechargerEntetes) throw new Error('lecture légère indisponible sur cette connexion');
      return c.telechargerEntetes(uid);
    },
    messageIdsDesUids: async (uids) => {
      const c = exiger();
      // Absente du client réel : aucun identifiant connu → la capture retombe sur le dédoublonnage par Message-ID, comme sans cette méthode.
      return c.messageIdsDesUids ? c.messageIdsDesUids(uids) : new Map<number, string>();
    },
    uidValidite: () => courante?.client.uidValidite?.() ?? null,
    /**
     * 🔴 LA CAPTURE « REFERME TOUJOURS LA BOÎTE » (son `finally`) : ici, refermer = RENDRE la connexion à la session. Elle n'est vraiment
     * fermée que si elle n'est plus saine — une connexion douteuse ne doit jamais servir à la passe suivante.
     */
    fermer: async () => {
      if (courante !== null && !courante.saine()) await fermerVraiment('la précédente est tombée pendant une passe');
    },
  };

  return {
    client: async () => {
      if (courante !== null && courante.saine()) return facade;
      await fermerVraiment('la précédente est tombée pendant l’attente'); // fermée tout de suite, pas au milieu de la passe
      if (preparee === null) preparee = await fabriquer();
      return preparee === null ? null : facade;
    },
    abandonner: () => fermerVraiment('la passe précédente a échoué'),
    abandonnerSiTombee: async () => {
      if (courante === null) return 'aucune';
      if (!courante.saine()) { await fermerVraiment('la passe précédente a échoué, et la connexion est tombée'); return 'fermee'; }
      journal?.('connexion IMAP gardée malgré l’échec de la passe (elle est saine : la cause n’est pas la connexion, et la rouvrir coûterait une session)');
      return 'gardee';
    },
    fermer: () => fermerVraiment('la session avait été fermée'),
    reposer: () => fermerVraiment('rythme de nuit : fermée entre deux relèves'),
    compteurs: () => ({ connexions, dossiersSurLaConnexion: dossiers }),
  };
}

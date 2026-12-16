/**
 * ══ 🔴🔴 (Arno, 17/12/2026) LA REPRISE D'UN ENVOI QUI N'ATTEINT PAS LE SERVEUR — CÔTÉ ÉCRAN, MODULE PUR ═════════════════════════════════════
 *
 * « Je préfère avoir des petits trous sur les relèves que sur les envois mails. » Puis : « Composeur (Nouveau message, Répondre, Transférer,
 * Envoyer un mail du 20 %, et tout écran qui envoie) : si la requête d'envoi n'atteint pas le serveur (pas de réponse, réseau coupé, serveur en
 * redémarrage), ne plus afficher « Envoi impossible » : réessayer automatiquement côté écran (5 s, 15 s, 30 s, puis toutes les 30 s pendant
 * 10 min) en affichant « Envoi en attente — il partira automatiquement » avec un bouton « Réessayer maintenant ». La MÊME clé unique est
 * renvoyée à chaque tentative (garde d'idempotence côté serveur, jamais de double envoi). »
 *
 * CE QUE LES 14 JOURS DE JOURNAUX ONT MONTRÉ : la file d'envoi n'a perdu AUCUN mail (722 demandés, 722 partis). Ce qui pouvait encore faire
 * dire « le mail n'est pas parti », c'est une requête qui n'arrive pas : svav-next a redémarré 11 fois en 14 jours, dont en heures de travail
 * (02/12 09h20 et 14h32, 13/12 10h50), et l'écran rendait alors « Envoi impossible : le serveur n'a pas répondu. Le brouillon est conservé. »
 *
 * LE PARTAGE : ce module ne connaît ni `fetch`, ni React, ni le temps réel — il reçoit la requête, l'horloge, l'attente et un compte rendu, et
 * décide quand reprendre et quand s'arrêter. Les écrans (le composeur, la fenêtre « Faire restitution » du 20 %) l'appellent avec le vrai réseau.
 *
 * ⚠️ UNE RÉPONSE DU SERVEUR, MÊME UN REFUS, N'EST PAS UN ÉCHEC DE RÉSEAU : elle est rendue telle quelle à l'écran, qui la dit comme avant. Seul ce
 * qui n'a PAS atteint notre route est repris : `fetch` qui jette (réseau, serveur arrêté), ou un 502 / 503 / 504 SANS le JSON de nos routes — la
 * réponse d'un serveur frontal pendant le redémarrage (`reponseVientDuServeur`).
 *
 * 🔴 LA MÊME CLÉ À CHAQUE TENTATIVE : ce module ne fabrique rien ; l'appelant construit le corps de la requête UNE fois, avec sa clé, et le renvoie
 * tel quel. Côté serveur, `ON CONFLICT (cle_idempotence) DO NOTHING` rend `{ ok: true, deja: true }` à une clé déjà reçue : une tentative dont la
 * réponse s'est perdue ne met pas deux mails en file.
 */

/** Les trois premières attentes (secondes), puis `PAS_REPRISE_S` sans changer, jusqu'à la limite. */
export const ATTENTES_REPRISE_S: readonly number[] = [5, 15, 30];
export const PAS_REPRISE_S = 30;
/** Au bout de 10 minutes sans succès : on s'arrête, on le dit, le brouillon reste, l'administrateur est prévenu. */
export const LIMITE_REPRISE_MS = 10 * 60 * 1000;
/** Les statuts qu'un serveur frontal rend À LA PLACE de l'application quand elle ne répond pas. */
export const STATUTS_SERVEUR_ABSENT: readonly number[] = [502, 503, 504];

/** L'attente avant la reprise n° `essaisRates + 1` : 5 s après le 1er échec, 15 s après le 2e, 30 s ensuite. PUR. */
export function attenteAvantReprise(essaisRates: number): number {
  if (!Number.isFinite(essaisRates) || essaisRates < 1) return ATTENTES_REPRISE_S[0];
  return ATTENTES_REPRISE_S[Math.floor(essaisRates) - 1] ?? PAS_REPRISE_S;
}

/**
 * La réponse vient-elle de NOTRE serveur ? Tout statut hors 502 / 503 / 504 : oui. Un 502 / 503 / 504 : seulement s'il porte le JSON de nos
 * routes (`ok`, `erreur` ou `etat`) — nos propres 503 (« mise en file impossible ») en ont un ; la page d'un serveur frontal, non. PUR.
 */
export function reponseVientDuServeur(status: number, corps: unknown): boolean {
  if (!STATUTS_SERVEUR_ABSENT.includes(status)) return true;
  if (typeof corps !== 'object' || corps === null) return false;
  const c = corps as Record<string, unknown>;
  return 'ok' in c || 'erreur' in c || 'etat' in c;
}

/** Pourquoi la reprise s'arrête avant l'heure : « Garder en brouillon » (la personne), ou la fermeture de la fenêtre / de l'onglet. */
export type MotifArret = 'garder' | 'fermeture';
export type IssueAttente = 'echue' | 'reessayer' | { arret: MotifArret };

/** Ce que l'écran tient pendant une reprise : attendre, « Réessayer maintenant », arrêter. */
export interface CommandeReprise {
  /** Attend `ms`, ou moins si l'on demande de réessayer ou d'arrêter entre-temps. */
  attendre(ms: number): Promise<IssueAttente>;
  reessayer(): void;
  arreter(motif: MotifArret): void;
}

type Minuteries = { poser: (f: () => void, ms: number) => unknown; lever: (t: unknown) => void };
const MINUTERIES_REELLES: Minuteries = {
  poser: (f, ms) => setTimeout(f, ms),
  lever: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
};

/**
 * La commande d'une reprise. Un geste donné PENDANT une requête (pas d'attente en cours) est gardé pour l'attente suivante : « Arrêter » cliqué
 * pendant que la tentative est en vol arrête bien la reprise si cette tentative échoue — et si elle réussit, le message est parti, ce qui est dit.
 */
export function creerCommandeReprise(minuteries: Minuteries = MINUTERIES_REELLES): CommandeReprise {
  let enAttente: ((i: IssueAttente) => void) | null = null;
  let minuterie: unknown = null;
  let gardee: IssueAttente | null = null;
  const finir = (i: IssueAttente): void => {
    if (minuterie !== null) { minuteries.lever(minuterie); minuterie = null; }
    const f = enAttente; enAttente = null;
    if (f) f(i); else gardee = i;
  };
  return {
    attendre: (ms) => new Promise<IssueAttente>((res) => {
      if (gardee !== null) { const g = gardee; gardee = null; res(g); return; }
      enAttente = res;
      minuterie = minuteries.poser(() => { minuterie = null; enAttente = null; res('echue'); }, ms);
    }),
    reessayer: () => finir('reessayer'),
    arreter: (motif) => finir({ arret: motif }),
  };
}

export interface EtatAttenteReprise { essais: number; prochaineDansS: number; depuisMs: number }
export type IssueReprise<R> =
  | { issue: 'reponse'; reponse: R; essais: number }
  | { issue: 'limite'; essais: number; depuisMs: number }
  | { issue: 'arret'; motif: MotifArret; essais: number };

export interface DepsReprise<R> {
  /** UNE tentative : rend la réponse du serveur ; JETTE quand le serveur n'a pas été atteint. */
  requete: () => Promise<R>;
  attendre: (ms: number) => Promise<IssueAttente>;
  maintenant: () => number;
  /** Appelé à chaque échec de réseau, avant l'attente : de quoi afficher « Envoi en attente — il partira automatiquement ». */
  surAttente: (e: EtatAttenteReprise) => void;
  limiteMs?: number;
}

/**
 * ENVOYER, ET REPRENDRE TANT QUE LE SERVEUR N'EST PAS ATTEINT : 5 s, 15 s, 30 s, puis toutes les 30 s, jusqu'à `limiteMs` (10 min). La dernière
 * attente est raccourcie pour que la limite tombe juste. Rend la réponse dès qu'il y en a une, `limite` au bout des 10 minutes, `arret` si l'on a
 * demandé d'arrêter. PUR : rien d'autre que ce qu'on lui donne.
 */
export async function envoyerAvecReprise<R>(deps: DepsReprise<R>): Promise<IssueReprise<R>> {
  const limite = deps.limiteMs ?? LIMITE_REPRISE_MS;
  const debut = deps.maintenant();
  let essais = 0;
  for (;;) {
    essais += 1;
    try {
      const reponse = await deps.requete();
      return { issue: 'reponse', reponse, essais };
    } catch {
      /* le serveur n'a pas été atteint : on reprend — c'est tout l'objet de ce module */
    }
    const ecoule = deps.maintenant() - debut;
    if (ecoule >= limite) return { issue: 'limite', essais, depuisMs: ecoule };
    const attenteS = Math.min(attenteAvantReprise(essais), Math.max(1, Math.ceil((limite - ecoule) / 1000)));
    deps.surAttente({ essais, prochaineDansS: attenteS, depuisMs: ecoule });
    const i = await deps.attendre(attenteS * 1000);
    if (typeof i === 'object') return { issue: 'arret', motif: i.arret, essais };
  }
}

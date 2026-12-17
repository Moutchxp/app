/**
 * ══ 🔴🔴 (Arno, 17/12/2026) LA REPRISE D'UN GESTE DE MAIL DE SERVICE — CÔTÉ ÉCRAN, PARTAGÉE PAR LES ÉCRANS QUI ENVOIENT ═══════════════════════════
 *
 * « Les écrans qui déclenchent un mail de service (complément propriétaire, relance d'invitation, décompte, …) reçoivent une clé unique PAR CLIC,
 * transmise au serveur […]. Ils reprennent alors automatiquement comme le composeur (5 s, 15 s, 30 s, puis toutes les 30 s pendant 10 min,
 * « Envoi en attente — il partira automatiquement », « Réessayer maintenant »). Un nouveau clic volontaire = une nouvelle clé. »
 *
 * CE MODULE : la requête d'UN geste, répétée tant que le serveur n'est pas atteint (`repriseEnvoi.ts`, le même module que le composeur), avec le MÊME
 * corps — la clé est dedans, fabriquée par l'écran avant le premier départ (`nouvelleCleGeste`) ; une réponse du serveur, même un refus, sort de la
 * boucle et est rendue telle quelle. Et le signal à l'administrateur quand le geste n'aboutit pas (la limite des 10 minutes, la fenêtre fermée pendant
 * l'attente) : la même route que le composeur (`envois/non-abouti`), sans brouillon — le libellé dit de quoi il s'agissait.
 *
 * ⚠️ CHARGÉ PAR LE NAVIGATEUR : n'importe que des modules purs (`repriseEnvoi`, `envoiNonAbouti`) — rien qui touche à la base.
 */
import { envoyerAvecReprise, reponseVientDuServeur, type CommandeReprise, type EtatAttenteReprise, type MotifArret } from './repriseEnvoi';
import { CHEMIN_SIGNALER_NON_ABOUTI, type MotifNonAbouti } from './envoiNonAbouti';

/** Ce que l'écran donne à une requête reprise : la commande (« Réessayer maintenant », arrêter) et où dire l'attente. */
export interface RepriseGeste {
  commande: CommandeReprise;
  surAttente: (e: EtatAttenteReprise) => void;
  limiteMs?: number;
}

export type IssueRequeteReprise =
  /** le serveur a répondu (succès ou refus) : `d` est son JSON, déjà lu (`null` s'il n'en a pas) */
  | { issue: 'reponse'; res: Response; d: unknown; essais: number }
  | { issue: 'limite'; essais: number; depuisMs: number }
  | { issue: 'arret'; motif: MotifArret; essais: number };

/**
 * LA REQUÊTE, ET SA REPRISE TANT QUE LE SERVEUR N'EST PAS ATTEINT. `requete` est appelée à chaque tentative et doit renvoyer LE MÊME corps (construit
 * une fois, avec sa clé, par l'appelant). Ce qui n'atteint pas notre route — `fetch` qui jette, ou un 502 / 503 / 504 sans le JSON de nos routes —
 * fait attendre puis repartir ; tout le reste est une réponse.
 */
export async function requeteAvecReprise(requete: () => Promise<Response>, reprise: RepriseGeste, maintenant: () => number = Date.now): Promise<IssueRequeteReprise> {
  const issue = await envoyerAvecReprise<{ res: Response; d: unknown }>({
    requete: async () => {
      const res = await requete();
      // le corps est LU ICI (une fois) : les appelants lisent `d`, jamais `res.json()` — et un corps illisible (page HTML d'un frontal) vaut `null`
      const d: unknown = await Promise.resolve().then(() => res.json()).catch(() => null);
      if (!reponseVientDuServeur(res.status, d)) throw new Error(`serveur non atteint (${res.status})`);
      return { res, d };
    },
    attendre: reprise.commande.attendre,
    maintenant,
    surAttente: reprise.surAttente,
    ...(reprise.limiteMs !== undefined ? { limiteMs: reprise.limiteMs } : {}),
  });
  if (issue.issue === 'reponse') return { issue: 'reponse', res: issue.reponse.res, d: issue.reponse.d, essais: issue.essais };
  return issue;
}

/** Dix minutes sans atteindre le serveur : ce que l'écran dit. PUR. */
export const motifLimiteReprise = (essais: number): string =>
  `Le serveur n’a pas répondu pendant 10 minutes (${essais} essai${essais > 1 ? 's' : ''}) : l’envoi n’a pas abouti. L’administrateur est prévenu. `
  + 'Si une tentative avait atteint le serveur, le mail est parti — la même clé l’empêche de partir deux fois.';
/** « Arrêter » pendant l'attente : rien ne repart d'ici, mais une tentative déjà reçue par le serveur a fait son geste. PUR. */
export const MOTIF_ARRET_REPRISE = 'Envoi arrêté. Si le serveur avait déjà reçu une tentative, le mail est parti quand même (même clé, jamais deux fois).';

export interface SignalGesteNonAbouti {
  cle: string;
  motif: MotifNonAbouti;
  essais: number;
  /** l'instant du premier échec, ISO */
  depuis: string;
  /** de quoi il s'agissait, en mots (jamais une adresse) : « Relance de l’invitation à Jean-Baptiste PONS » */
  libelle: string;
  objet?: string | null;
}

/**
 * SIGNALER AU SERVEUR QU'UN GESTE N'A PAS ABOUTI — la route du composeur, sans brouillon (`brouillonId: null`, le `libelle` porte le geste) : elle
 * prévient l'administrateur une fois. `beacon` quand on part (il survit à la page), `fetch` (keepalive) sinon. Rend `true` si le signal est parti.
 */
export async function signalerGesteNonAbouti(s: SignalGesteNonAbouti, voie: 'fetch' | 'beacon'): Promise<boolean> {
  const corps = JSON.stringify({ cle: s.cle, brouillonId: null, motif: s.motif, essais: s.essais, depuis: s.depuis, objet: s.objet ?? null, libelle: s.libelle.slice(0, 200) });
  if (voie === 'beacon') {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function'
        && navigator.sendBeacon(CHEMIN_SIGNALER_NON_ABOUTI, new Blob([corps], { type: 'application/json' }))) return true;
    } catch { /* on retombe sur fetch keepalive */ }
  }
  try {
    const res = await fetch(CHEMIN_SIGNALER_NON_ABOUTI, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: corps });
    return res.ok;
  } catch { return false; }
}

import {
  attenteAvantNouvelEnvoi, causeEnFrancais, corpsAlerteAttente, doitAlerterAttente, ESSAIS_MAX, objetAlerte, verdictPieces,
  type EtatPiece,
} from './fileEnvoi';

/**
 * MODULE « GESTION » — LOT ENVOI-ARRIERE-PLAN : LE TRAVAILLEUR QUI VIDE LA FILE.
 *
 * IMPUR, mais TOUT est injecté : base, Drive, Gmail, horloge. Aucune connexion n'est ouverte par ce fichier — c'est
 * ce qui permet d'éprouver « le mail ne part pas si une pièce manque » sans qu'un seul mail parte.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 L'ORDRE DES GESTES EST LA FONCTIONNALITÉ, comme dans `envoi.ts`, et chaque inversion a une conséquence connue :
 *   ① on récupère d'abord les PIÈCES en attente — c'est ce qui prend du temps, et plusieurs à la fois ;
 *   ② on ne prend une ligne de la file que si son bail est libre → un travailleur mort ne bloque rien, et deux
 *      travailleurs vivants ne font pas partir le même mail deux fois ;
 *   ③ on regarde l'état des pièces AVANT d'appeler Gmail → jamais d'envoi partiel ;
 *   ④ on envoie, par le MÊME chemin que l'envoi synchrone (`envoyerMessage`) → une seule façon d'envoyer un mail
 *      dans toute l'application, donc une seule à surveiller ;
 *   ⑤ 🔴🔴 (Arno, 16/12/2026, 21h36) en cas d'échec : la ligne est REPORTÉE — elle reste en file, avec sa cause, et sa prochaine tentative est
 *      programmée (5 s, 20 s, 60 s, puis toutes les 2 min, sans limite). « Plus JAMAIS de retour en brouillon automatique » : le mail est « En attente
 *      d'envoi », il partira dès que l'obstacle sera levé, avec le même Message-ID. CE QU'IL Y AVAIT : au premier refus de Gmail, la ligne passait en
 *      « Non envoyé », le brouillon était remis et une alerte partait — c'est ce que la collègue d'Arno voyait (« parfois les mails qu'elle écrit ne
 *      partent pas […] ils sont stockés en brouillon »).
 *
 * 🔴🔴 CE TRAVAILLEUR NE SUPPRIME JAMAIS RIEN. Une ligne reportée reste en base avec sa cause et son compte de tentatives. Le pire résultat possible de
 * ce module est « ce mail n'est pas encore parti, et voici pourquoi » — jamais « ce mail a disparu ».
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

/** Une ligne de la file, telle que le travailleur la voit. */
export interface LigneFile {
  id: number;
  cleIdempotence: string;
  brouillonId: number | null;
  objet: string;
  destinataires: string[];
  demandeLe: Date;
  essais: number;
  alerteLe: Date | null;
  /** 🔴 Une alerte ne déclenche jamais une alerte : cette ligne EST-elle un mail d'alerte ? */
  estUneAlerte: boolean;
}

/** Une pièce en attente de ses octets. */
export interface PieceAFond {
  id: number;
  nom: string;
  driveId: string;
  essais: number;
}

export interface DepsTravailleur {
  /** ① Les pièces à récupérer, bail pris. Vide = rien à faire. */
  piecesAPrendre(max: number): Promise<PieceAFond[]>;
  /** Tire les octets du Drive et les dépose chez nous. Lève en cas d'échec — c'est le travailleur qui décide. */
  recupererPiece(p: PieceAFond): Promise<void>;
  /** Marque une pièce prête, ou en échec définitif (avec la cause). */
  marquerPiece(id: number, m: { etat: EtatPiece; erreur?: string | null }): Promise<void>;
  /** ② Les lignes de file à traiter, bail pris. */
  lignesAPrendre(max: number): Promise<LigneFile[]>;
  /** ③ L'état des pièces d'une ligne, et le NOM de la première qui a échoué (pour la cause en français). */
  etatDesPieces(l: LigneFile): Promise<{ etats: EtatPiece[]; premiereEchouee: string | null }>;
  /** Rend la ligne à la file (bail relâché) : ses pièces ne sont pas encore prêtes. */
  remettreEnAttente(id: number): Promise<void>;
  /** ④ L'envoi réel, par le MÊME chemin que l'envoi synchrone. */
  envoyer(l: LigneFile): Promise<{ ok: true; envoiId: number } | { ok: false; motif: string }>;
  /** Marque la ligne partie. */
  marquerEnvoye(id: number, envoiId: number): Promise<void>;
  /**
   * ⑤ 🔴🔴 (Arno, 16/12/2026) REPORTE la ligne : elle reste en file avec sa cause (en français) et sa prochaine tentative dans `attendreS` secondes.
   * Jamais « Non envoyé », jamais remise en brouillon.
   */
  reporterTentative(id: number, cause: string, attendreS: number): Promise<void>;
  /** Envoie l'alerte. Ne doit JAMAIS lever : une alerte qui échoue ne doit pas bloquer la file. */
  alerter(a: { ligne: LigneFile; objet: string; corps: string }): Promise<void>;
  /** Note que l'alerte est partie — pour qu'elle ne reparte jamais. */
  marquerAlerte(id: number): Promise<void>;
  /**
   * 🔴 LOT PJ-APRES-VIDAGE — « cette MÊME panne, sur ce MÊME message, a-t-elle déjà été signalée il y a peu ? »
   * C'est le troisième verrou de `doitAlerter` : sans lui, deux clics font deux alertes identiques.
   */
  dejaSignale(l: LigneFile, cause: string): Promise<boolean>;
  /** Le lien vers le brouillon, pour le corps de l'alerte. */
  lienBrouillon(brouillonId: number | null): string;
  /** Signale un incident au journal DU SERVEUR. Ne doit RIEN lever : c'est le dernier filet. */
  incident(etape: string, e: unknown): void;
  maintenant(): Date;
}

/** Ce qu'une passe a fait. Sert au journal de la relève, et aux tests. */
export interface RapportPasse {
  piecesRecuperees: number;
  piecesEchouees: number;
  envoyes: number;
  /** 🔴 (16/12/2026) les tentatives ÉCHOUÉES de cette passe — reportées, jamais abandonnées. */
  echecs: number;
  alertes: number;
  /** Les lignes rendues à la file parce que leurs pièces ne sont pas encore prêtes. */
  reportes: number;
}

const VIDE: RapportPasse = {
  piecesRecuperees: 0, piecesEchouees: 0, envoyes: 0, echecs: 0, alertes: 0, reportes: 0,
};

/**
 * ══ ① LES PIÈCES, PLUSIEURS À LA FOIS ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 PARALLÉLISME RAISONNABLE, ET « RAISONNABLE » A UN SENS PRÉCIS ICI : assez pour que six pièces n'attendent pas
 * l'une après l'autre, assez peu pour ne pas se faire limiter par Google (`429`) — auquel cas on irait PLUS
 * lentement qu'en série, avec des reprises en plus. Quatre est le compromis retenu.
 *
 * ⚠️ `allSettled`, JAMAIS `all` : avec `all`, une seule pièce en échec abandonnerait les trois autres en vol, et
 * elles repartiraient de zéro à la passe suivante. Chaque pièce vit et meurt pour son propre compte.
 */
export const PIECES_EN_PARALLELE = 4;

export async function recupererLesPieces(deps: DepsTravailleur, max = PIECES_EN_PARALLELE): Promise<RapportPasse> {
  const r = { ...VIDE };
  const pieces = await deps.piecesAPrendre(max);
  if (pieces.length === 0) return r;

  const issues = await Promise.allSettled(pieces.map(async (p) => {
    await deps.recupererPiece(p);
    return p;
  }));

  for (let i = 0; i < issues.length; i += 1) {
    const p = pieces[i];
    const issue = issues[i];
    if (issue.status === 'fulfilled') {
      await deps.marquerPiece(p.id, { etat: 'prete' });
      r.piecesRecuperees += 1;
      continue;
    }
    const motif = issue.reason instanceof Error ? issue.reason.message : String(issue.reason);
    /**
     * 🔴 LA REPRISE EST COMPTÉE SUR LA PIÈCE, PAS SUR LA PASSE. Une erreur passagère (réseau coupé, jeton qui vient
     * d'expirer, `429`) mérite un nouvel essai ; le même échec trois fois de suite est un fichier qu'on ne peut pas
     * lire, et s'acharner ne fait que retarder le moment où on le DIT.
     */
    if (p.essais + 1 >= ESSAIS_MAX) {
      await deps.marquerPiece(p.id, { etat: 'echec', erreur: motif });
      r.piecesEchouees += 1;
    } else {
      await deps.marquerPiece(p.id, { etat: 'attente', erreur: motif });
    }
  }
  return r;
}

/**
 * ══ ②③④⑤ LES MAILS ══════════════════════════════════════════════════════════════════════════════════════════════
 */
export async function envoyerCeQuiEstPret(deps: DepsTravailleur, max = 5): Promise<RapportPasse> {
  const r = { ...VIDE };
  const lignes = await deps.lignesAPrendre(max);

  for (const l of lignes) {
    try {
      // ③ L'ÉTAT DES PIÈCES, AVANT TOUT APPEL À GMAIL. C'est ici que se joue « jamais d'envoi partiel ».
      const { etats, premiereEchouee } = await deps.etatDesPieces(l);
      const verdict = verdictPieces(etats);

      if (verdict.v === 'attendre') {
        // On rend la ligne à la file : rien n'a été tenté, rien n'est perdu, on repassera.
        await deps.remettreEnAttente(l.id);
        r.reportes += 1;
        continue;
      }

      if (verdict.v === 'echec') {
        // une pièce déclarée perdue (3 essais) : le mail attend, avec sa cause ; « Réessayer maintenant » redonne sa chance à la pièce
        await reporter(deps, l, causeEnFrancais({ sorte: 'piece', nom: premiereEchouee ?? 'une pièce jointe' }), r);
        continue;
      }

      // ④ L'ENVOI RÉEL, par le MÊME chemin que l'envoi synchrone.
      const issue = await deps.envoyer(l);
      if (issue.ok) {
        await deps.marquerEnvoye(l.id, issue.envoiId);
        r.envoyes += 1;
        continue;
      }
      await reporter(deps, l, causeEnFrancais({ sorte: 'gmail', detail: issue.motif }), r);
    } catch (e) {
      /**
       * ⚠️ UNE LIGNE QUI JETTE NE DOIT PAS EMPORTER LA PASSE. Les autres mails de la file n'y sont pour rien, et
       * les abandonner ferait d'une erreur isolée une panne générale.
       */
      deps.incident('file', e);
      const motif = e instanceof Error ? e.message : String(e);
      try {
        await reporter(deps, l, causeEnFrancais({ sorte: 'inconnue', detail: motif }), r);
      } catch (e2) {
        deps.incident('file-echec', e2);
      }
    }
  }
  return r;
}

/**
 * ⑤ 🔴🔴 (Arno, 16/12/2026) L'ÉCHEC D'UNE TENTATIVE : LA LIGNE EST REPORTÉE, AVEC SA CAUSE ET SA PROCHAINE TENTATIVE.
 *
 * « Nouvelles tentatives : 5 s, 20 s, 60 s, puis toutes les 2 min, sans limite de nombre ; plus JAMAIS de retour en brouillon automatique. »
 * `l.essais` compte les tentatives faites AVANT celle-ci (la prise de la ligne l'incrémente après la lecture) : celle qui vient d'échouer est donc la
 * `l.essais + 1`-ième. Rien d'autre ici : l'alerte des 30 min d'attente est un geste à part (`alerterSiAttenteLongue`), posé sur la durée d'attente
 * et non sur l'échec — un échec passager à 14h00 réparé à 14h01 ne mérite pas de mail.
 */
async function reporter(deps: DepsTravailleur, l: LigneFile, cause: string, r: RapportPasse): Promise<void> {
  await deps.reporterTentative(l.id, cause, attenteAvantNouvelEnvoi(l.essais + 1));
  r.echecs += 1;
  await alerterSiAttenteLongue(deps, l, cause, r);
}

/**
 * ══ 🔴🔴 (Arno, 16/12/2026) L'ALERTE DES 30 MINUTES D'ATTENTE ══════════════════════════════════════════════════════════════════════════════════════
 * « si un mail est en attente depuis plus de 30 min, mail d'alerte […] avec la cause ». Posée APRÈS le report (la ligne porte déjà sa cause quand on
 * demande « déjà signalé ? », et elle s'exclut elle-même). Les trois verrous d'avant tiennent : jamais sur un mail d'alerte, jamais deux fois pour la
 * même ligne (`alerteLe`, marquée APRÈS l'envoi), jamais la même panne deux fois en peu de temps (`dejaSignale` — et si cette lecture échoue, on
 * alerte : une alerte en double est une gêne, une alerte perdue est un mail qu'on croit parti). Elle ne peut rien faire échouer.
 */
async function alerterSiAttenteLongue(deps: DepsTravailleur, l: LigneFile, cause: string, r: RapportPasse): Promise<void> {
  if (!doitAlerterAttente({ demandeLe: l.demandeLe, alerteLe: l.alerteLe, estUneAlerte: l.estUneAlerte, maintenant: deps.maintenant() })) return;
  let dejaSignaleRecemment = false;
  try {
    dejaSignaleRecemment = await deps.dejaSignale(l, cause);
  } catch (e) {
    deps.incident('alerte-doublon', e);
  }
  if (dejaSignaleRecemment) return;
  try {
    await deps.alerter({
      ligne: l,
      objet: objetAlerte(l.objet),
      corps: corpsAlerteAttente({
        objet: l.objet, destinataires: l.destinataires, cliqueLe: l.demandeLe, cause, tentatives: l.essais + 1,
        lienBoite: deps.lienBrouillon(null),
      }),
    });
    // 🔴 MARQUÉE APRÈS L'ENVOI, jamais avant : marquer d'abord ferait perdre l'alerte si l'envoi échouait.
    await deps.marquerAlerte(l.id);
    r.alertes += 1;
  } catch (e) {
    deps.incident('alerte', e);
  }
}

/**
 * UNE PASSE COMPLÈTE : les pièces, puis les mails.
 *
 * 🔴 LES PIÈCES D'ABORD, ET CE N'EST PAS INDIFFÉRENT. Récupérer avant d'examiner la file, c'est donner une chance
 * aux mails de partir DANS LA MÊME PASSE. L'ordre inverse les reporterait systématiquement d'un tour — soit une
 * minute de retard sur chaque envoi, pour rien.
 */
export async function passeEnvoi(deps: DepsTravailleur): Promise<RapportPasse> {
  const a = await recupererLesPieces(deps);
  const b = await envoyerCeQuiEstPret(deps);
  return {
    piecesRecuperees: a.piecesRecuperees + b.piecesRecuperees,
    piecesEchouees: a.piecesEchouees + b.piecesEchouees,
    envoyes: a.envoyes + b.envoyes,
    echecs: a.echecs + b.echecs,
    alertes: a.alertes + b.alertes,
    reportes: a.reportes + b.reportes,
  };
}

/** La ligne de journal d'une passe. Vide = rien à dire, et on ne dit rien. PUR. */
export function resumePasse(r: RapportPasse): string | null {
  const bouts: string[] = [];
  if (r.piecesRecuperees > 0) bouts.push(`${r.piecesRecuperees} pièce(s) récupérée(s)`);
  if (r.piecesEchouees > 0) bouts.push(`${r.piecesEchouees} pièce(s) en échec`);
  if (r.envoyes > 0) bouts.push(`${r.envoyes} mail(s) envoyé(s)`);
  // 🔴 (16/12/2026) « NON envoyé » reste le mot (le relevé des journaux le cherche), mais la suite dit ce qui change : la tentative est programmée
  if (r.echecs > 0) bouts.push(`${r.echecs} mail(s) NON envoyé(s) — nouvelle tentative programmée`);
  if (r.alertes > 0) bouts.push(`${r.alertes} alerte(s)`);
  if (r.reportes > 0) bouts.push(`${r.reportes} en attente de pièces`);
  return bouts.length === 0 ? null : `file d’envoi : ${bouts.join(', ')}.`;
}

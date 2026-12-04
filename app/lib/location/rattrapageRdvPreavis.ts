/**
 * ══ 🔴🔴 Arno (04/12/2026) — LE RATTRAPAGE DES RENDEZ-VOUS DE PRÉAVIS À VENIR, À LA MISE EN PRODUCTION : LA RÈGLE. MODULE PUR. ══════════════
 *
 * Pour chaque rendez-vous de pré-visite ou d'état des lieux de sortie À VENIR, et pour chaque collègue :
 *   a. invité « en attente » dont l'invitation n'est jamais partie (journal « aucun », « desactive », « echec », ou aucune demande) — c'est aussi
 *      le cas du collègue gardé lors d'une modification sans être réinvité : SON invitation part (statut « En attente ») ;
 *   b. « Confirmé » sans rendez-vous dans son agenda, ou avec un rendez-vous ancien / incomplet (contenu différent du format complet) : son
 *      rendez-vous complet est créé ou réécrit (jamais un second) ;
 *   c. le CRÉATEUR, participant, pas encore confirmé (ni réponse ni refus) : confirmé d'office, et son rendez-vous complet créé ;
 *   d. collègue RETIRÉ mais encore affiché (demande non remplacée), ou dont le rendez-vous est encore dans son agenda : statut nettoyé, rendez-vous
 *      supprimé ;
 *   e. JAMAIS : réinviter qui a répondu (Confirmé ou Refusé), écrire aux locataires ou aux propriétaires, toucher un rendez-vous passé.
 * Le dépôt (`rattrapageRdvPreavisRepo.ts`) lit les faits et applique ; la règle est ici, seule. ⚠️ AUCUN IMPORT.
 */

export type CodeAction = 'a' | 'b' | 'c' | 'd';
export type StatutDemande = 'en_attente' | 'acceptee' | 'refusee';
export type EtatMailDemande = 'aucun' | 'desactive' | 'envoye' | 'echec' | 'factice';

export interface InviteRattrapage {
  inviteId: number | null;
  collaborateurId: number | null;
  libelle: string;
  retire: boolean;
  /** La demande COURANTE (non remplacée) ; `null` : aucune. */
  demande: { id: number; statut: StatutDemande; mailEtat: EtatMailDemande; automatique: boolean } | null;
  /** Son événement d'agenda (référence en base), ou `null`. */
  evenement: string | null;
  /** Le dernier contenu posé dans son agenda est-il le contenu complet ACTUEL ? (`false` sans événement.) */
  agendaAJour: boolean;
}

export interface RdvRattrapage {
  tacheId: number;
  sorte: 'previsite' | 'edl';
  dossier: string;
  jour: string;
  heure: string | null;
  createurId: number | null;
  invites: readonly InviteRattrapage[];
}

export interface ActionRattrapage { code: CodeAction; tacheId: number; collegue: string; inviteId: number | null; demandeId: number | null; cause: string }

export const LIBELLE_ACTION: Record<CodeAction, string> = {
  a: 'envoyer son invitation',
  b: 'créer / réécrire son rendez-vous complet',
  c: 'confirmer d’office (créateur) et créer son rendez-vous complet',
  d: 'nettoyer son statut et retirer son rendez-vous',
};

const JAMAIS_PARTI: readonly EtatMailDemande[] = ['aucun', 'desactive', 'echec'];
const MOT_STATUT: Record<StatutDemande, string> = { en_attente: 'en attente', acceptee: 'confirmé', refusee: 'refusé' };

/** LES ACTIONS d'un rendez-vous, collègue par collègue (dans l'ordre des invités). PUR. */
export function planRattrapage(r: RdvRattrapage): ActionRattrapage[] {
  const out: ActionRattrapage[] = [];
  const action = (code: CodeAction, i: InviteRattrapage, cause: string) =>
    out.push({ code, tacheId: r.tacheId, collegue: i.libelle, inviteId: i.inviteId, demandeId: i.demande?.id ?? null, cause });
  for (const i of r.invites) {
    const d = i.demande;
    if (i.retire) {
      if (d !== null) action('d', i, `retiré du rendez-vous mais encore affiché « ${MOT_STATUT[d.statut]} »`);
      else if (i.evenement !== null) action('d', i, 'retiré du rendez-vous, mais son rendez-vous est encore dans son agenda');
      continue;
    }
    const createur = r.createurId !== null && i.collaborateurId !== null && Number(i.collaborateurId) === Number(r.createurId);
    if (d?.statut === 'refusee') continue; // e : il a répondu
    if (createur && (d === null || d.statut === 'en_attente')) {
      action('c', i, d === null ? 'créateur participant, sans demande' : 'créateur participant, encore « en attente »');
      continue;
    }
    if (d === null) { action('a', i, 'aucune invitation posée'); continue; }
    if (d.statut === 'en_attente') {
      if (JAMAIS_PARTI.includes(d.mailEtat)) action('a', i, `invitation jamais partie (mail : ${d.mailEtat})`);
      continue; // invitation partie : on attend sa réponse
    }
    // confirmé
    if (i.evenement === null) action('b', i, 'confirmé, sans rendez-vous dans son agenda');
    else if (!i.agendaAJour) action('b', i, 'confirmé, rendez-vous ancien ou incomplet dans son agenda');
  }
  return out;
}

/** « 11/12/2026 15h00 | dossier | tâche 46 » — le rendez-vous, en tête de ligne. PUR. */
export function enTeteRdv(r: Pick<RdvRattrapage, 'dossier' | 'jour' | 'heure' | 'tacheId'>): string {
  const [y, m, j] = r.jour.split('-');
  return `${j}/${m}/${y}${r.heure ? ` ${r.heure.slice(0, 5).replace(':', 'h')}` : ''} | ${r.dossier} | tâche ${r.tacheId}`;
}

/** La ligne de la simulation : date, dossier, collègue, action et cause. PUR. */
export function ligneSimulation(r: Pick<RdvRattrapage, 'dossier' | 'jour' | 'heure' | 'tacheId'>, a: ActionRattrapage): string {
  return `${enTeteRdv(r)} | ${a.collegue} | ${a.code} — ${LIBELLE_ACTION[a.code]} | ${a.cause}`;
}

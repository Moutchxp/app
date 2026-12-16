import type { MessageAEnvoyer } from './envoiGmail';

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 21h36) LE TRANSPORT DES MAILS DE SERVICE, AVEC LA FILE DERRIÈRE — module PUR (types seuls en import) ═══════════════════
 *
 * « Le complément propriétaire et les mails [de la nouvelle location] passent aussi par cette file (mêmes garanties), sans changer leur contenu. » Les mails de service
 * (complément propriétaire, [de la nouvelle location], tâches, portefeuille, préavis, invitations, compromis… — tout ce qui part par `transportParDefaut`) partaient en
 * DIRECT par l'API Gmail de gestion@ : un refus, un jeton en panne ou une coupure, et le mail était perdu, le service se contentant de le dire.
 *
 * ICI : l'envoi est tenté TOUT DE SUITE, comme avant — le service garde l'identifiant Gmail et ses mots « envoyé » quand tout va bien. S'il ÉCHOUE, le
 * message est MIS EN FILE (`gestion_envoi_file`, 571) : il repartira tout seul (5 s, 20 s, 60 s, puis 2 min), avec SON expéditeur et SON Message-ID ;
 * l'écran le montre « En attente d'envoi », la surveillance alerte au-delà de 30 min. Le service reçoit `{ ok: true, id: null, differe: true }` : rien
 * n'est perdu, rien à refaire.
 *
 * 🔴🔴 (Arno, 23h20) LES PIÈCES ET LES IMAGES ENTRENT AUSSI : `enFile` dépose leurs octets dans le stockage de fichiers (MinIO) et la file n'en garde
 * que la référence — jamais en base (§ 7). Quand `enFile` rend `null` (file absente, colonne 571 absente, dépôt impossible), le message garde le
 * comportement d'avant : l'échec est rendu au service, qui le dit. De même si la mise en file elle-même échoue.
 */
export type IssueTransport = { ok: true; id: string | null; factice: boolean; differe?: true } | { ok: false; motif: string };
export interface TransportDemande { envoyer(m: MessageAEnvoyer): Promise<IssueTransport> }

export function transportAvecFile(
  direct: TransportDemande,
  enFile: (m: MessageAEnvoyer) => Promise<number | null>,
  journal: (ligne: string) => void = (l) => console.warn(l),
): TransportDemande {
  return {
    async envoyer(m) {
      let r: IssueTransport;
      try {
        r = await direct.envoyer(m);
      } catch (e) {
        r = { ok: false, motif: e instanceof Error ? e.message : String(e) };
      }
      if (r.ok) return r;
      let id: number | null = null;
      try {
        id = await enFile(m);
      } catch (e) {
        journal(`[gestion/transport] mise en file impossible : ${e instanceof Error ? e.message : String(e)}`);
        id = null;
      }
      if (id === null) return r;
      // ⚠️ ni destinataire ni objet dans le journal du serveur : le motif du refus et le numéro de la ligne suffisent
      journal(`[gestion/transport] envoi direct refusé (${r.motif}) : mis en file n° ${id} — il repartira automatiquement`);
      return { ok: true, id: null, factice: false, differe: true };
    },
  };
}

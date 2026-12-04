import 'server-only';
import { peutEnvoyerAuNomDeGestion } from './gardeEnvoi';
import { envoyerSiBesoin, lireReglageTaches, type DemandePosee } from './acceptationRepo';
import { query } from '../db/client';
import type { Auteur } from './gestes';
import { renvoyerInvitation } from './invitesRepo';
import { invitesTacheDisponible } from './schema';
import type { EtatMail } from './acceptationTache';

/**
 * ══ AUDIT POINT 9 (15/10/2026) — LE MAIL D'ACCEPTATION D'UNE TÂCHE EXIGE LE DROIT D'ENVOI AU NOM DE gestion@ ══════════════
 *
 * Le mail de demande d'acceptation part AU NOM DE gestion@. Il passe donc par la MÊME garde que tout envoi au nom de
 * l'agence (`peutEnvoyerAuNomDeGestion`, relue en base à chaque fois) : sans le droit, AUCUN mail — la tâche est créée, la
 * demande reste « en attente » et la personne la voit dans « Mes tâches », où elle peut accepter ou refuser. Une demande
 * acceptée d'office (tâche confiée à soi-même : pas de jeton) n'envoie rien et ne pose pas la question.
 * `'sans_droit'` n'est jamais écrit en base (la colonne `mail_etat` garde « aucun ») : c'est seulement ce que dit la route.
 */
export type EtatMailRoute = EtatMail | 'sans_droit';

export async function envoyerSiAutorise(request: Request, demande: DemandePosee | null | undefined, sortie?: { objet?: string }): Promise<EtatMailRoute | null> {
  if (!demande || demande.jeton === null) return null;
  if (!(await peutEnvoyerAuNomDeGestion(request))) return 'sans_droit';
  return envoyerSiBesoin(demande, sortie);
}

/**
 * 🔴 LOT GESTION-INVITATIONS-TACHES — PLUSIEURS INVITÉS : un mail par demande en attente (chacune son lien). Rend, pour
 * chacune, le nom du destinataire et l'état de son mail ; le droit d'envoi n'est relu qu'une fois.
 */
export async function envoyerAuxInvites(request: Request, demandes: readonly DemandePosee[] | null | undefined):
  Promise<{ destinataire: string; etat: EtatMailRoute; objet?: string }[]> {
  const enAttente = (demandes ?? []).filter((d) => d.jeton !== null);
  if (enAttente.length === 0) return [];
  if (!(await peutEnvoyerAuNomDeGestion(request))) return enAttente.map((d) => ({ destinataire: d.destinataireLibelle ?? '', etat: 'sans_droit' as const }));
  const out: { destinataire: string; etat: EtatMailRoute; objet?: string }[] = [];
  for (const d of enAttente) {
    // 🔴 Arno (10/11/2026) — l'objet du mail tel qu'il part, pour la fenêtre de résultat.
    const sortie: { objet?: string } = {};
    const etat = (await envoyerSiBesoin(d, sortie)) ?? 'aucun';
    out.push({ destinataire: d.destinataireLibelle ?? '', etat, ...(sortie.objet ? { objet: sortie.objet } : {}) });
  }
  return out;
}

/**
 * 🔴🔴 Arno (04/12/2026, accord explicite) — LES INVITATIONS ENTRE COLLÈGUES D'UN RENDEZ-VOUS DE PRÉAVIS (pré-visite, état des lieux de sortie)
 * PARTENT TOUJOURS, quels que soient les droits de la personne qui valide (`perm_gestion` / `perm_gestion_envoi`) : le contrôle du droit
 * d'envoi au nom de gestion@ est levé pour CES invitations internes seulement. Elles partent par l'expéditeur système (gestion@, le transport
 * des mails internes automatiques, `envoyerDemande`), sous le réglage « envoyer les demandes par mail » et le verrou de la recette / des
 * préavis de test, inchangés. Les mails aux locataires, aux propriétaires et aux partenaires gardent leurs règles et leurs contrôles.
 */
export async function envoyerInvitationsCollegues(demandes: readonly DemandePosee[] | null | undefined):
  Promise<{ destinataire: string; etat: EtatMailRoute; objet?: string }[]> {
  const out: { destinataire: string; etat: EtatMailRoute; objet?: string }[] = [];
  for (const d of (demandes ?? []).filter((x) => x.jeton !== null)) {
    const sortie: { objet?: string } = {};
    const etat = (await envoyerSiBesoin(d, sortie)) ?? 'aucun';
    out.push({ destinataire: d.destinataireLibelle ?? '', etat, ...(sortie.objet ? { objet: sortie.objet } : {}) });
  }
  return out;
}

/**
 * 🔴🔴 Arno (04/12/2026) — « L'INVITATION À UN COLLABORATEUR PART RÉELLEMENT DANS TOUS LES CAS ». Constaté : un collaborateur GARDÉ lors d'une
 * modification du rendez-vous (pré-visite, état des lieux de sortie) n'était pas réinvité — normal quand son invitation était partie, mais
 * s'il ne l'avait jamais reçue (mail en échec, ou jamais envoyé), il ne pouvait ni accepter ni voir le rendez-vous entrer dans son agenda.
 * Après le geste : chaque invité ACTIF « en attente » dont le mail n'est jamais parti (`aucun`, `echec`) — hors des demandes que le geste vient
 * de poser — reçoit une invitation renvoyée (nouveau lien ; l'ancien cesse d'agir), par le même canal que les autres.
 * Réglage des mails coupé : rien (rien ne pourrait partir). Invitation interne : sans contrôle du droit d'envoi (accord d'Arno, 04/12/2026). Ne lève jamais.
 */
export async function renvoyerInvitationsNonParties(tacheId: number, auteur: Auteur, dejaPosees: readonly DemandePosee[] | null | undefined):
  Promise<{ destinataire: string; etat: EtatMailRoute; objet?: string }[]> {
  try {
    if (!(await invitesTacheDisponible())) return [];
    if (!(await lireReglageTaches()).envoiMail) return [];
    const { rows } = await query<{ invite_id: string }>(
      `SELECT i.id::text AS invite_id FROM gestion_tache_invite i
         JOIN gestion_tache_demande d ON d.invite_id = i.id AND d.statut = 'en_attente'
        WHERE i.tache_id = $1 AND i.retire_le IS NULL AND d.mail_etat IN ('aucun', 'echec') AND NOT (d.id = ANY($2::bigint[]))
        ORDER BY i.rang, i.id`, [tacheId, (dejaPosees ?? []).map((d) => d.demandeId)]);
    const out: { destinataire: string; etat: EtatMailRoute; objet?: string }[] = [];
    for (const r of rows) {
      const n = await renvoyerInvitation(tacheId, Number(r.invite_id), auteur);
      if (n.ok) out.push(...(await envoyerInvitationsCollegues(n.demandes)));
    }
    return out;
  } catch (e) {
    console.error('[rdv] renvoi des invitations jamais parties', (e as Error)?.message);
    return [];
  }
}

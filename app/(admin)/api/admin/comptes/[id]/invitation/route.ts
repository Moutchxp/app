import 'server-only';
import { exigerAdministrateur } from '../../../../../../lib/admin/garde';
import { envoyerInvitation } from '../../../../../../lib/admin/invitationRepo';
import { phraseEnvoi } from '../../../../../../lib/admin/invitation';
import { auteurDeLaRequete } from '../../../../../../lib/gestion/auteur';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic : « Renvoyer le mail d'invitation » — la garde d'idempotence du composeur, étendue (573)
import { cleGesteRecue } from '../../../../../../lib/gestion/gesteIdempotent';
import { routeAvecGesteIdempotent } from '../../../../../../lib/gestion/gesteIdempotentRepo';

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/admin/comptes/[id]/invitation — « Renvoyer le mail d'invitation » (lot GESTION-INVITATION-ADMIN, 16/10/2026).
 * Administrateur uniquement (proxy : surface Administratif ; ET rôle revérifié en base). Génère un NOUVEAU lien et rend
 * l'ancien inutilisable. Refusé pour un compte déjà activé ou désactivé, et à moins de 2 minutes du dernier envoi.
 * Réponse : la phrase VRAIE (« Mail renvoyé à … » ou l'erreur réelle).
 * 🔴🔴 (Arno, 17/12/2026) corps facultatif `{ cleIdempotence }` : UNE CLÉ PAR CLIC, posée AVANT le renvoi (`gestion_geste_idempotent`, 573) — une clé
 * déjà reçue (la reprise de l'écran après une coupure) ne renvoie RIEN et rend la réponse de la première fois (`deja: true`) ; sans elle, l'anti-rafale
 * des 2 minutes aurait répondu « refusé » à une reprise dont la première tentative avait réussi. Sans clé, sans corps : le geste d'avant.
 */
export async function POST(request: Request, ctx: Ctx) {
  const garde = await exigerAdministrateur(request);
  if ('refus' in garde) return garde.refus;
  const { id } = await ctx.params;
  if (!/^[1-9]\d*$/.test(id)) return Response.json({ erreur: 'Identifiant de compte invalide.' }, { status: 422 });
  const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const auteur = await auteurDeLaRequete(request);

  return routeAvecGesteIdempotent({ cle: cleGesteRecue(corps?.cleIdempotence), action: 'compte:renvoyer-invitation', auteur }, async () => {
    const r = await envoyerInvitation(Number(id), garde.auteurId);
    if (r.ok) {
      const message = r.etat === 'envoye' ? `Mail renvoyé à ${r.destinataire}.` : phraseEnvoi({ etat: r.etat, destinataire: r.destinataire });
      return Response.json({ ok: true, etat: r.etat, message });
    }
    if (r.etat === 'refuse') return Response.json({ erreur: r.motif }, { status: r.motif === 'Compte introuvable.' ? 404 : 409 });
    return Response.json({ erreur: phraseEnvoi({ etat: r.etat, destinataire: r.destinataire, motif: r.motif }), etat: r.etat }, { status: 502 });
  });
}

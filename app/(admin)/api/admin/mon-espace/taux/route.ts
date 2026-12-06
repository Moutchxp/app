import { exigerMonEspace } from '../../../../../lib/mon-espace/garde';
import { MOTIF_TAUX_COLLEGUE_INCONNU, MOTIF_TAUX_MANDAT_OBLIGATOIRE, tauxDuNegociateurChoisi } from '../../../../../lib/mon-espace/creationRepo';
import { aujourdhuiParis } from '../../../../../lib/location/suivi/suivi';
import { lireNumeroMandat } from '../../../../../lib/transaction/mandat';
import { estSociete } from '../../../../../lib/transaction/modele';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 4) — GET /api/admin/mon-espace/taux?societe=criterimmo&numero=M-42&negociateur=7 :
 * le taux de commission du collègue que je viens de CHOISIR dans « + Nouveau compromis », pour pré-remplir son champ « Taux de commission (%) »
 * comme avant. La liste des taux de tous les collègues ne sort plus à l'ouverture de la page (`/references`) : ce taux-ci, un seul, sort au
 * moment du choix, et seulement si le compte connecté a le droit de créer CE compromis (`tauxDuNegociateurChoisi` : sa structure, un n° de
 * mandat libre, un collègue que le formulaire propose). Rend `{ id, tauxCommission }` — null : non renseigné, ou compte non commissionné.
 * LECTURE SEULE ; droit « Mon espace » (proxy, puis relu en base). Jamais mise en cache.
 */
export const runtime = 'nodejs';
const ENTETES = { 'Cache-Control': 'private, no-store' } as const;
const json = (corps: unknown, status = 200): Response => Response.json(corps, { status, headers: ENTETES });

export async function GET(request: Request): Promise<Response> {
  const garde = await exigerMonEspace(request);
  if ('refus' in garde) return garde.refus;
  if (garde.auteurId === null) return json({ erreur: 'ACCES_REVOQUE' }, 403);
  const url = new URL(request.url);
  const societe = url.searchParams.get('societe');
  if (!estSociete(societe)) return json({ etat: 'refus', motif: 'Choisissez d’abord la structure (CRITERIMMO ou MACJ).' }, 422);
  const n = lireNumeroMandat(url.searchParams.get('numero'));
  if (!n.ok) return json({ etat: 'refus', motif: n.motif }, 422);
  if (n.valeur === null) return json({ etat: 'refus', motif: MOTIF_TAUX_MANDAT_OBLIGATOIRE }, 422);
  // l'identifiant d'un compte : des chiffres seulement (jamais un nombre « lu au mieux » dans un texte)
  const brut = url.searchParams.get('negociateur') ?? '';
  if (!/^[1-9]\d{0,8}$/.test(brut)) return json({ etat: 'refus', motif: MOTIF_TAUX_COLLEGUE_INCONNU }, 422);
  const negociateurId = Number(brut);
  try {
    const r = await tauxDuNegociateurChoisi(garde.auteurId, { societe, numero: n.valeur.saisi, negociateurId }, aujourdhuiParis());
    return r.ok ? json({ etat: 'ok', data: { id: negociateurId, tauxCommission: r.taux } }) : json({ etat: 'refus', motif: r.motif }, r.statut);
  } catch (e) {
    console.error('[mon-espace] taux du négociateur choisi', e);
    return json({ etat: 'erreur', message: 'Lecture impossible.' }, 500);
  }
}

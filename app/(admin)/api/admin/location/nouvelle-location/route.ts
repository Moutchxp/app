import 'server-only';
import { exigerLocation } from '../../../../../lib/location/garde';
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import { apercuNouvelleLocation, bauxEnCoursDesLots, bauxEnCoursDuLocataire, envoyerNouvelleLocation } from '../../../../../lib/location/mailNouvelleLocationRepo';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic : « Envoyer » à ADHOC & MONGA — la garde d'idempotence du composeur, étendue (573)
import { cleGesteRecue } from '../../../../../lib/gestion/gesteIdempotent';
import { routeAvecGesteIdempotent } from '../../../../../lib/gestion/gesteIdempotentRepo';

/**
 * /api/admin/location/nouvelle-location — LE MAIL « NOUVELLE LOCATION » (ENVOI ADHOC & MONGA) (Arno, 21/10/2026).
 * Au droit « Location » (`exigerLocation`, droit relu en base).
 *   GET `?bail=N`      : l'APERÇU de la fenêtre de confirmation (objet, HTML, texte, destinataires proposés — la copie de la
 *                        personne connectée en tête, puis la liste configurée — et le dernier envoi). Lecture seule.
 *   GET `?locataire=N` : les baux EN COURS du locataire, avec leur dernier envoi (le bouton de sa fiche).
 *   GET `?lots=1,2,3`  : le bail EN COURS de chaque bien (absent : pas de bail en cours), avec son dernier envoi — le bouton
 *                        discret des cartes de bien et de la fiche du bien (Arno, 21/10/2026).
 *   POST `{ bailId, destinataires, message? }` : ENVOIE (avec le message d'accompagnement facultatif) à la liste confirmée (modifiée pour cet envoi seulement : la configuration n'est
 *                        pas touchée), journalise. 🔴 C'est le SEUL chemin qui envoie : rien ne part sans « Envoyer ».
 */
export const runtime = 'nodejs';

const ENTETES = { 'Cache-Control': 'private, no-store' } as const;

function identifiant(brut: unknown): number | null {
  const s = typeof brut === 'number' ? String(brut) : typeof brut === 'string' ? brut : '';
  if (!/^[1-9]\d{0,15}$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

export async function GET(request: Request): Promise<Response> {
  const garde = await exigerLocation(request);
  if ('refus' in garde) return garde.refus;
  const url = new URL(request.url);
  try {
    const lots = url.searchParams.get('lots');
    if (lots !== null) {
      const ids = lots.split(',').map(identifiant).filter((x): x is number => x !== null);
      return Response.json({ etat: 'ok', data: await bauxEnCoursDesLots(ids) }, { headers: ENTETES });
    }
    const locataire = identifiant(url.searchParams.get('locataire'));
    if (locataire !== null) return Response.json({ etat: 'ok', data: await bauxEnCoursDuLocataire(locataire) }, { headers: ENTETES });
    const bail = identifiant(url.searchParams.get('bail'));
    if (bail === null) return Response.json({ etat: 'refus', motif: 'Demande incomplète : le bail manque.' }, { status: 400, headers: ENTETES });
    const apercu = await apercuNouvelleLocation(bail, await auteurDeLaRequete(request));
    return Response.json(apercu === null ? { etat: 'inconnu' } : { etat: 'ok', data: apercu }, { headers: ENTETES });
  } catch (e) {
    console.error('[api/admin/location/nouvelle-location] lecture impossible', e);
    return Response.json({ etat: 'erreur', message: 'Lecture impossible : la base n’a pas répondu.' }, { status: 503, headers: ENTETES });
  }
}

export async function POST(request: Request): Promise<Response> {
  const garde = await exigerLocation(request);
  if ('refus' in garde) return garde.refus;
  let corps: Record<string, unknown>;
  try {
    corps = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ etat: 'refus', motif: 'Demande illisible.' }, { status: 400, headers: ENTETES });
  }
  const bail = identifiant(corps.bailId);
  if (bail === null) return Response.json({ etat: 'refus', motif: 'Demande incomplète : le bail manque.' }, { status: 400, headers: ENTETES });
  const auteur = await auteurDeLaRequete(request);
  /* ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR CLIC : « Envoyer » (le mail « Nouvelle location » à ADHOC & MONGA) — « gardée par la même garde d'idempotence
     que le composeur ». L'écran fabrique la clé à chaque clic et la renvoie telle quelle à chaque tentative de sa reprise (le serveur n'a pas répondu) ;
     ici elle est posée AVANT l'envoi (`gestion_geste_idempotent`, 573) : une clé déjà reçue n'envoie RIEN et rend la réponse de la première fois
     (`deja: true`). Sans clé (un écran d'avant) : exactement le geste d'avant. */
  return routeAvecGesteIdempotent({ cle: cleGesteRecue(corps.cleIdempotence), action: 'location:nouvelle-location', auteur }, async () => {
    try {
      return Response.json(await envoyerNouvelleLocation(bail, corps.destinataires, auteur, {}, corps.message ?? null, corps.retouches), { headers: ENTETES });
    } catch (e) {
      console.error('[api/admin/location/nouvelle-location] envoi impossible', e);
      return Response.json({ etat: 'echec', motif: 'la base n’a pas répondu.' }, { status: 503, headers: ENTETES });
    }
  });
}

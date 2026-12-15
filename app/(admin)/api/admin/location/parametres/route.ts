import 'server-only';
import { enregistrerDelaiArchivage } from '../../../../../lib/gestion/finGestionRepo';
import { exigerAdministrateur } from '../../../../../lib/admin/garde';
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import {
  ajouterVersionBareme, corrigerVersionBareme, enregistrerDestinataires, lireParametresLocation,
} from '../../../../../lib/location/parametresLocationRepo';
import { enregistrerContactGestion } from '../../../../../lib/location/complement/contactGestionRepo';
import { enregistrerReglageEnvoiDecompte } from '../../../../../lib/location/complement/envoiDecompteRepo';

/**
 * /api/admin/location/parametres — L'ESPACE « PARAMÈTRES LOCATION » (roue crantée de l'accueil) (Arno, 21/10/2026).
 * 🔒 ADMINISTRATEURS SEULEMENT (`exigerAdministrateur` relit le rôle en base à chaque appel).
 *   GET : la liste des destinataires par défaut du mail « Nouvelle location », les versions des barèmes (avec le nombre de
 *         baux qui les utilisent), la date du jour à Paris, ce qui manque en base.
 *   POST `{ action: 'destinataires', liste }` : une NOUVELLE version de la liste (la précédente reste en base) ;
 *        `{ action: 'bareme', depuis, tresTendue, tendue, autre, etatDesLieux, source? }` : une NOUVELLE version du barème ;
 *        `{ action: 'corriger-bareme', id, … }` : corrige une version FUTURE jamais utilisée (sinon refus — aussi en base) ;
 *        `{ action: 'complement-contact', telephone, email }` : 🔴🔴 (Arno, 15/12/2026) les coordonnées de la gestion montrées au propriétaire (561, ajout seul).
 */
export const runtime = 'nodejs';

const ENTETES = { 'Cache-Control': 'private, no-store' } as const;

export async function GET(request: Request): Promise<Response> {
  const garde = await exigerAdministrateur(request);
  if ('refus' in garde) return garde.refus;
  try {
    return Response.json({ etat: 'ok', data: await lireParametresLocation() }, { headers: ENTETES });
  } catch (e) {
    console.error('[api/admin/location/parametres] lecture impossible', e);
    return Response.json({ etat: 'erreur', message: 'Lecture impossible : la base n’a pas répondu.' }, { status: 503, headers: ENTETES });
  }
}

export async function POST(request: Request): Promise<Response> {
  const garde = await exigerAdministrateur(request);
  if ('refus' in garde) return garde.refus;
  const auteur = await auteurDeLaRequete(request);
  let corps: Record<string, unknown>;
  try {
    corps = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ etat: 'refus', motif: 'Demande illisible.' }, { status: 400, headers: ENTETES });
  }
  try {
    // Arno (21/10/2026, 405) — « Archivage des fins de gestion » : le délai en mois (vaut pour les biens pas encore archivés).
    if (corps.action === 'archivage-delai') return Response.json(await enregistrerDelaiArchivage(corps.mois, auteur), { headers: ENTETES });
    // 🔴 Arno (05/11/2026, 460) — `sorte` : « nouvelle_location » (défaut, inchangé), « preavis » ou « sortie ».
    if (corps.action === 'destinataires') {
      // 🔴 (Arno, 25/11/2026, 22h06, 517) + « restitution_vingt » (« Restitution des 20 % »)
      const sorte = corps.sorte === 'preavis' || corps.sorte === 'sortie' || corps.sorte === 'restitution_vingt' ? corps.sorte : 'nouvelle_location';
      return Response.json(await enregistrerDestinataires(corps.liste, auteur, sorte), { headers: ENTETES });
    }
    if (corps.action === 'bareme') return Response.json(await ajouterVersionBareme(corps, auteur), { headers: ENTETES });
    if (corps.action === 'complement-contact') {
      const r = await enregistrerContactGestion(corps, auteur);
      // 🔴🔴 (Arno, 15/12/2026) « Envoi automatique du décompte de charges annuel », dans le même onglet (« Complément propriétaire ») : automatique ou
      //    manuel, et les destinataires — enregistré seulement s'il a changé ; chaque enregistrement est une ligne de plus (date, auteur, l'ancien gardé)
      if (r.etat === 'ok' && Object.hasOwn(corps, 'envoiDecompte')) {
        const a = await enregistrerReglageEnvoiDecompte(corps.envoiDecompte, auteur);
        if (a.etat !== 'ok') return Response.json(a.etat === 'sans_schema' ? { etat: 'refus', motif: 'Coordonnées enregistrées ; l’envoi du décompte attend la mise à jour de la base (migration 568).' } : { etat: 'refus', motif: `Coordonnées enregistrées ; l’envoi du décompte n’est pas enregistré : ${a.motif}` }, { headers: ENTETES });
      }
      return Response.json(r, { headers: ENTETES });
    }
    if (corps.action === 'corriger-bareme') {
      const id = typeof corps.id === 'number' && Number.isSafeInteger(corps.id) && corps.id > 0 ? corps.id : null;
      if (id === null) return Response.json({ etat: 'refus', motif: 'Demande incomplète : la version manque.' }, { status: 400, headers: ENTETES });
      return Response.json(await corrigerVersionBareme(id, corps, auteur), { headers: ENTETES });
    }
    return Response.json({ etat: 'refus', motif: 'Demande incomplète.' }, { status: 400, headers: ENTETES });
  } catch (e) {
    console.error('[api/admin/location/parametres] écriture impossible', e);
    return Response.json({ etat: 'erreur', message: 'Enregistrement impossible : la base n’a pas répondu. Rien n’a été modifié.' }, { status: 503, headers: ENTETES });
  }
}

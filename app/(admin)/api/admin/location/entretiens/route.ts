import 'server-only';
import { exigerLocation } from '../../../../../lib/location/garde';
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import { enregistrerFactureRecue } from '../../../../../lib/location/suiviEntretienRepo';
import { poserInterrupteur } from '../../../../../lib/location/rappelEntretienRepo';
import { poserInterrupteurAlertes } from '../../../../../lib/location/alerteEntretienRepo';
import { noterAppelEntretien } from '../../../../../lib/location/mailEntretienRepo';
import { PIECE_MAX_OCTETS } from '../../../../../lib/location/validationSortie';

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS (Arno, 01/12/2026, 11h34) ═══════════════════════════════════════════════════════════════════════════════════════════
 *   · LES LECTURES passent par la route de chaque tuile, comme le 20 % : `/api/admin/location?suiviEntretiens=1` (et `?piecesEntretien=<bien>`), et côté
 *     Gestion `/api/admin/gestion/preavis?suiviEntretiens=1` (lecture seule, droit Gestion) ;
 *   · POST JSON { action: 'facture-recue', lotId, entretienIds, dateRealisation, pieceId } → « Facture reçue » avec une pièce jointe d'un mail ;
 *   · POST multipart (lotId, entretienIds, dateRealisation, fichier) → « Facture reçue » avec un fichier téléversé (stockage de l'application) ;
 *   · 🔴 (lot E3) POST JSON { action: 'interrupteur', actif } → « Envoi automatique des rappels d'entretien » (une ligne de plus, jamais effacée).
 * Les écritures, comme celles du 20 % : droit Location (relu en base) ; l'auteur est celui de la session.
 */
export const runtime = 'nodejs';
const ENTETES = { 'Cache-Control': 'private, no-store' } as const;
const json = (x: unknown, status = 200): Response => Response.json(x, { status, headers: ENTETES });
const id = (brut: unknown): number | null => { const s = String(brut ?? ''); return /^[1-9]\d{0,15}$/.test(s) && Number.isSafeInteger(Number(s)) ? Number(s) : null; };

export async function POST(request: Request): Promise<Response> {
  const g = await exigerLocation(request);
  if ('refus' in g) return g.refus;
  const auteur = await auteurDeLaRequete(request);
  try {
    if ((request.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
      const f = await request.formData().catch(() => null);
      if (f === null) return json({ etat: 'refus', motif: 'Envoi illisible.' }, 400);
      const lot = id(f.get('lotId'));
      const x = f.get('fichier');
      if (lot === null) return json({ etat: 'refus', motif: 'Bien non désigné.' }, 400);
      if (!(x instanceof File)) return json({ etat: 'refus', motif: 'La facture est obligatoire.' }, 400);
      // la taille, AVANT de charger les octets en mémoire
      if (x.size > PIECE_MAX_OCTETS) return json({ etat: 'refus', motif: `« ${x.name} » : au-delà de ${PIECE_MAX_OCTETS / (1024 * 1024)} Mo.` }, 409);
      const r = await enregistrerFactureRecue(lot, { dateRealisation: f.get('dateRealisation'), entretienIds: JSON.parse(String(f.get('entretienIds') ?? '[]')) },
        { nom: x.name, typeMime: x.type || null, octets: Buffer.from(await x.arrayBuffer()) }, auteur);
      return json(r, r.etat === 'ok' ? 200 : 409);
    }
    const corps = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (corps?.action === 'appel') {
      // 🔴 (lot F2) « Noter un appel » : journalisé avec l'auteur de la session
      const r = await noterAppelEntretien(corps, auteur);
      return json(r, r.etat === 'ok' ? 200 : r.etat === 'sans_schema' ? 409 : 409);
    }
    if (corps?.action === 'interrupteur-alertes') {
      // 🔴 (lot F1) « Alertes au service gestion » : indépendant de l'interrupteur des rappels aux locataires
      if (typeof corps.actif !== 'boolean') return json({ etat: 'refus', motif: 'État de l’interrupteur illisible.' }, 400);
      const r = await poserInterrupteurAlertes(corps.actif, auteur);
      return r.etat === 'ok' ? json({ etat: 'ok' }) : json({ etat: 'sans_schema', motif: 'Mise à jour de la base à appliquer (migration 530) : rien n’est enregistré.' }, 409);
    }
    if (corps?.action === 'interrupteur') {
      if (typeof corps.actif !== 'boolean') return json({ etat: 'refus', motif: 'État de l’interrupteur illisible.' }, 400);
      const r = await poserInterrupteur(corps.actif, auteur);
      return r.etat === 'ok' ? json({ etat: 'ok' }) : json({ etat: 'sans_schema', motif: 'Mise à jour de la base à appliquer (migration 529) : rien n’est enregistré.' }, 409);
    }
    if (corps?.action !== 'facture-recue') return json({ etat: 'refus', motif: 'Action inconnue.' }, 400);
    const lot = id(corps.lotId);
    if (lot === null) return json({ etat: 'refus', motif: 'Bien non désigné.' }, 400);
    const r = await enregistrerFactureRecue(lot, { dateRealisation: corps.dateRealisation, entretienIds: corps.entretienIds, pieceId: corps.pieceId }, null, auteur);
    return json(r, r.etat === 'ok' ? 200 : 409);
  } catch (e) {
    console.error('[location/entretiens] écriture impossible', e);
    return json({ etat: 'erreur', message: 'Enregistrement impossible : la base n’a pas répondu. Rien n’est enregistré.' }, 503);
  }
}

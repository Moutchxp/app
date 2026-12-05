import 'server-only';
import { exigerLocation } from '../../../../../lib/location/garde';
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import { validerReponse, type ValeurNormalisee } from '../../../../../lib/location/complement/catalogue';
import { completerIdentite, creerDemande, identites, MOTIF_INDISPONIBLE, proprietairesDuLot } from '../../../../../lib/location/complement/demandeRepo';
import { complementDisponible } from '../../../../../lib/location/complement/publicRepo';
import { emailDeLAuteur } from '../../../../../lib/location/mailPortefeuilleRepo';

/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS AU PROPRIÉTAIRE — LA ROUTE INTERNE (Arno, 05/12/2026 ; docs/COMPLEMENT_PROPRIETAIRE.md) ═══════════════════════
 * Droit Location (relu en base) ; l'auteur est celui de la session.
 *   · GET  ?proprietaires=1,2 | ?lot=ID → l'identité des propriétaires (ce qui manque), si la page sécurisée est en service, l'adresse de la copie ;
 *   · POST { action: 'creer', … }       → la demande (un seul destinataire, parmi les propriétaires du bien), le mail et sa copie ;
 *   · POST { action: 'identite', … }    → ce que le collaborateur a rempli dans la modale pour un propriétaire (seulement ce qui est vide).
 */
export const runtime = 'nodejs';
const ENTETES = { 'Cache-Control': 'private, no-store' } as const;
const json = (x: unknown, status = 200): Response => Response.json(x, { status, headers: ENTETES });
const id = (brut: unknown): number | null => { const s = String(brut ?? ''); return /^[1-9]\d{0,15}$/.test(s) && Number.isSafeInteger(Number(s)) ? Number(s) : null; };
const aujourdhui = (): string => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

export async function GET(request: Request): Promise<Response> {
  const g = await exigerLocation(request);
  if ('refus' in g) return g.refus;
  try {
    const u = new URL(request.url);
    const lot = id(u.searchParams.get('lot'));
    const ids = lot !== null ? await proprietairesDuLot(lot)
      : (u.searchParams.get('proprietaires') ?? '').split(',').map(id).filter((x): x is number => x !== null).slice(0, 12);
    const auteur = await auteurDeLaRequete(request);
    return json({ etat: 'ok', data: { disponible: complementDisponible(), motifIndisponible: complementDisponible() ? null : MOTIF_INDISPONIBLE,
      proprietaires: await identites(ids), copieA: (await emailDeLAuteur(auteur)).email } });
  } catch (e) {
    console.error('[complement] lecture', (e as Error)?.message);
    return json({ etat: 'erreur', message: 'Lecture impossible.' }, 503);
  }
}

export async function POST(request: Request): Promise<Response> {
  const g = await exigerLocation(request);
  if ('refus' in g) return g.refus;
  const auteur = await auteurDeLaRequete(request);
  try {
    const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (corps === null) return json({ etat: 'refus', motif: 'Envoi illisible.' }, 400);
    if (corps.action === 'creer') {
      const d = (corps.destinataire ?? {}) as Record<string, unknown>;
      const r = await creerDemande({
        lotId: corps.lotId === null || corps.lotId === undefined ? null : id(corps.lotId),
        destinataire: { id: id(d.id), nom: typeof d.nom === 'string' ? d.nom.slice(0, 200) : null },
        email: typeof corps.email === 'string' ? corps.email.slice(0, 254) : null,
        champs: Array.isArray(corps.champs) ? corps.champs.slice(0, 60) : [],
        rythmeJours: corps.rythmeJours, relancesMax: corps.relancesMax, message: corps.message,
      }, auteur);
      return json(r, r.etat === 'ok' ? 200 : r.etat === 'echec_mail' ? 502 : 409);
    }
    if (corps.action === 'identite') {
      // Par l'identifiant, ou (propriétaires créés dans la même page que le bien) par le nom parmi ceux du bien.
      let proprietaireId = id(corps.proprietaireId);
      const lot = id(corps.lotId);
      if (proprietaireId === null && lot !== null && typeof corps.nom === 'string') {
        const n = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
        const candidats = (await identites(await proprietairesDuLot(lot))).filter((p) => n(p.nom) === n(corps.nom as string));
        if (candidats.length === 1) proprietaireId = candidats[0]!.id;
      }
      if (proprietaireId === null) return json({ etat: 'refus', motif: 'Propriétaire non désigné.' }, 400);
      const brut = (corps.valeurs ?? {}) as Record<string, unknown>;
      const champs = Object.fromEntries(Object.entries(brut).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, v as string]));
      const v = validerReponse(['prenom', 'adresseResidence', 'telephone', 'email'], champs, aujourdhui());
      if (!v.ok) return json({ etat: 'refus', motif: v.raison === 'champ' ? 'Champ inconnu.' : Object.values(v.erreurs).join(' ') || 'Valeur refusée.' }, 400);
      const val = v.valeurs as Record<string, ValeurNormalisee>;
      const r = await completerIdentite(proprietaireId, {
        ...(typeof val.prenom === 'string' ? { prenom: val.prenom } : {}),
        ...(typeof val.adresseResidence === 'object' ? { adresseResidence: val.adresseResidence } : {}),
        ...(typeof val.telephone === 'string' ? { telephone: val.telephone } : {}),
        ...(typeof val.email === 'string' ? { email: val.email } : {}),
      }, auteur);
      return json({ etat: 'ok', data: r });
    }
    return json({ etat: 'refus', motif: 'Action inconnue.' }, 400);
  } catch (e) {
    console.error('[complement] écriture', (e as Error)?.message);
    return json({ etat: 'erreur', message: 'Le serveur a rencontré une erreur : rien n’est envoyé.' }, 503);
  }
}

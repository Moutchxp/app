import { exigerMonEspace } from '../../../../../lib/mon-espace/garde';
import { creerCompromisMonEspace } from '../../../../../lib/mon-espace/creationRepo';
import { modifierDepuisMonEspace } from '../../../../../lib/mon-espace/modificationRepo';
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import { aujourdhuiParis } from '../../../../../lib/location/suivi/suivi';
import { lireDossier } from '../../../../../lib/transaction/saisie';
import { estDoublonMandat } from '../../../../../lib/transaction/mandatRepo';
import { MOTIF_DOUBLON_MANDAT } from '../../../../../lib/transaction/mandat';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic : la création d'un compromis commun envoie un mail aux collègues — la garde du composeur, étendue (573)
import { cleGesteRecue } from '../../../../../lib/gestion/gesteIdempotent';
import { routeAvecGesteIdempotent } from '../../../../../lib/gestion/gesteIdempotentRepo';

/**
 * 🔴 MON ESPACE, LOT 5 — POST /api/admin/mon-espace/compromis { dossier } : CRÉER un compromis depuis « Mon espace ». La saisie est lue par
 * `lireDossier` et enregistrée par `enregistrerDossier` — les fonctions de la tuile Suivi CA, telles quelles ; « Mon espace » exige en plus une
 * création de compromis, le n° de mandat, et (collaborateur) d'être soi-même sur un côté (`refusCreation`). Un n° déjà pris dans la structure :
 * 422 avec le résumé de la vente. Droit « Mon espace » (proxy, puis relu en base) ; un observateur est refusé par le proxy.
 * 🔴 LOT 6 — `id` présent : MODIFIER l'affaire (négociateur présent, ou administrateur ; 403 sinon), ou la REJOINDRE (`rejoindre: { numero }`,
 * un côté libre) ; `version` : la garde de version (409 si un collègue a enregistré entre-temps). Même fonction d'écriture que la tuile.
 */
export const runtime = 'nodejs';
const ENTETES = { 'Cache-Control': 'private, no-store' } as const;
const json = (corps: unknown, status = 200): Response => Response.json(corps, { status, headers: ENTETES });

export async function POST(request: Request): Promise<Response> {
  const garde = await exigerMonEspace(request);
  if ('refus' in garde) return garde.refus;
  if (garde.auteurId === null) return json({ erreur: 'ACCES_REVOQUE' }, 403);
  let corps: Record<string, unknown>;
  try { corps = (await request.json()) as Record<string, unknown>; } catch { return json({ etat: 'refus', motif: 'Requête illisible.' }, 400); }
  const id = corps.id == null ? null : Number(corps.id);
  if (id !== null && (!Number.isInteger(id) || id <= 0)) return json({ etat: 'refus', motif: 'Affaire inconnue.' }, 400);
  const d = lireDossier(corps.dossier);
  if (!d.ok) return json({ etat: 'refus', motif: d.motif }, 422);
  const version = typeof corps.version === 'number' && Number.isInteger(corps.version) && corps.version >= 0 ? corps.version : null;
  const brut = corps.rejoindre as { numero?: unknown } | null | undefined;
  const rejoindre = brut != null && typeof brut.numero === 'string' ? { numero: brut.numero } : null;
  const auteurId = garde.auteurId;
  let auteur: Awaited<ReturnType<typeof auteurDeLaRequete>>;
  try { auteur = await auteurDeLaRequete(request); } catch (e) { console.error('[mon-espace] création', e); return json({ etat: 'erreur', message: 'Enregistrement impossible.' }, 500); }
  /* ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR CLIC : la CRÉATION d'un compromis commun prévient les collègues par mail — « gardée par la même garde
     d'idempotence que le composeur ». L'écran fabrique la clé à chaque clic et la renvoie telle quelle à chaque tentative de sa reprise (le serveur n'a
     pas répondu) ; ici elle est posée AVANT l'enregistrement (`gestion_geste_idempotent`, 573) : une clé déjà reçue ne crée RIEN, n'envoie RIEN, et rend
     la réponse de la première fois (`deja: true`). Sans clé (un écran d'avant, une modification) : exactement le geste d'avant. */
  return routeAvecGesteIdempotent({ cle: cleGesteRecue(corps.cleIdempotence), action: id === null ? 'mon-espace:creer-compromis' : 'mon-espace:modifier-compromis', auteur }, async () => {
    try {
      const r = id === null
        ? await creerCompromisMonEspace(auteurId, d.valeur, aujourdhuiParis(), auteur)
        : await modifierDepuisMonEspace(auteurId, id, d.valeur, { version, rejoindre }, aujourdhuiParis(), auteur);
      // 🔴 Arno (05/11/2026) — une création rend aussi le récapitulatif du compromis commun (côtés, partage, mails envoyés) pour la confirmation.
      return r.ok ? json({ etat: 'ok', data: r.id, ...('commun' in r ? { commun: r.commun } : {}) })
        : json({ etat: 'refus', motif: r.motif, ...(r.statut === 409 ? { conflit: true } : {}) }, r.statut);
    } catch (e) {
      if (estDoublonMandat(e)) return json({ etat: 'refus', motif: MOTIF_DOUBLON_MANDAT }, 422);
      console.error('[mon-espace] création', e);
      return json({ etat: 'erreur', message: 'Enregistrement impossible.' }, 500);
    }
  });
}

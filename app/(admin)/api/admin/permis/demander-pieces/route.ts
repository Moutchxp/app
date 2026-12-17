import 'server-only';
import { exigerAdministrateur } from '../../../../../lib/admin/garde';
import { lireEtatDemandePieces, executerDemandePieces, depsReellesDemandePieces, declarerRelanceComplement, depsReellesDeclaration, annulerDeclaration } from '../../../../../lib/permis/demanderPiecesRepo';
import { retirerTestAnalyse } from '../../../../../lib/permis/testAnalyseRepo'; // LOT 51-B : une relance (envoyée OU déclarée) depuis Analyse ramène le dossier dans « En cours »
import { chargerFamillesRef } from '../../../../../lib/permis/famillesRefRepo'; // PART-2 (élargissement) — codes de familles VALIDES = référentiel vif (repli 4 historiques)
// 🔴🔴 (Arno, 17/12/2026) une clé par clic : « Envoyer à la mairie » — la garde d'idempotence du composeur, étendue (573)
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import { cleGesteRecue } from '../../../../../lib/gestion/gesteIdempotent';
import { routeAvecGesteIdempotent } from '../../../../../lib/gestion/gesteIdempotentRepo';

/**
 * PART-3a/3c/3e — /api/admin/permis/demander-pieces : demander à la mairie les pièces manquantes, DANS LE FIL de son dernier message.
 * GET ?dossierId=… → état + historique. POST : action 'envoyer' (défaut, ENVOI MANUEL verbatim) · 'declarer' (constat d'une relance
 * faite hors outil, AUCUN envoi) · 'annuler' (retirer une déclaration). RÉSERVÉ ADMINISTRATEUR. Aucun envoi automatique. Node.
 */
export const runtime = 'nodejs';

/** Familles VALIDES = les codes du référentiel VIF (`permis_famille_ref`), repli sur les 4 historiques si la table est absente. Filtre
 *  le corps reçu → on n'écrit jamais un code inconnu au journal / marqueur partiel. */
async function famillesValides(v: unknown): Promise<string[]> {
  const codes = new Set((await chargerFamillesRef()).map((f) => f.code));
  return (Array.isArray(v) ? v : []).filter((f): f is string => typeof f === 'string' && codes.has(f));
}

export async function GET(request: Request): Promise<Response> {
  const garde = await exigerAdministrateur(request);
  if ('refus' in garde) return garde.refus;
  const dossierId = Number(new URL(request.url).searchParams.get('dossierId'));
  if (!Number.isInteger(dossierId) || dossierId <= 0) return Response.json({ erreur: 'dossierId invalide' }, { status: 400 });
  try {
    return Response.json(await lireEtatDemandePieces(dossierId));
  } catch (e) {
    console.error('[permis/demander-pieces] GET indisponible', e);
    return Response.json({ erreur: 'état indisponible' }, { status: 503 });
  }
}

export async function POST(request: Request): Promise<Response> {
  const garde = await exigerAdministrateur(request);
  if ('refus' in garde) return garde.refus;
  const body = (await request.json().catch(() => ({}))) as { action?: unknown; dossierId?: unknown; familles?: unknown; objet?: unknown; corps?: unknown; dateRelance?: unknown; journalId?: unknown; compteCommeRelance?: unknown; destinataires?: unknown; destinatairesAjoutes?: unknown; cleIdempotence?: unknown };
  const compteCommeRelance = body.compteCommeRelance === true; // LOT 30 (②) — défaut « ne compte pas » (statu quo)
  // LOT 32 — LISTE de destinataires CHOISIS (facultative) + sous-liste « saisis à la main » (→ enregistrement au carnet commune).
  //   Validés/normalisés dans l'orchestrateur (dédup casse, tous servables, au moins un). Absente → comportement historique.
  const chaines = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);
  const destinataires = chaines(body.destinataires);
  const destinatairesAjoutes = chaines(body.destinatairesAjoutes) ?? [];
  const action = typeof body.action === 'string' ? body.action : 'envoyer';

  // PART-3e — ANNULER une relance déclarée (réversibilité). Garde repo : ne supprime que des déclarations.
  if (action === 'annuler') {
    const journalId = Number(body.journalId);
    if (!Number.isInteger(journalId) || journalId <= 0) return Response.json({ erreur: 'journalId invalide' }, { status: 400 });
    try {
      const ok = await annulerDeclaration(journalId);
      return ok ? Response.json({ ok: true }) : Response.json({ erreur: 'déclaration introuvable (déjà annulée ?) ou non annulable' }, { status: 422 });
    } catch (e) { console.error('[permis/demander-pieces] annuler échec', e); return Response.json({ erreur: 'annulation impossible' }, { status: 503 }); }
  }

  const dossierId = Number(body.dossierId);
  if (!Number.isInteger(dossierId) || dossierId <= 0) return Response.json({ erreur: 'dossierId invalide' }, { status: 400 });
  const fams = await famillesValides(body.familles);
  if (fams.length === 0) return Response.json({ erreur: 'aucune famille sélectionnée' }, { status: 400 });

  // PART-3e — DÉCLARER une relance faite hors outil : AUCUN envoi (deps sans `envoyer`), on POSE date + familles.
  if (action === 'declarer') {
    const dateRelance = typeof body.dateRelance === 'string' ? body.dateRelance : '';
    try {
      const r = await declarerRelanceComplement(depsReellesDeclaration(), { dossierId, familles: fams, dateRelance, auteur: 'admin:decision', compteCommeRelance, destinataires, destinatairesAjoutes });
      if (r.ok) await retirerTestAnalyse(dossierId); // LOT 51-B : une relance déclarée depuis Analyse ramène le dossier en « En cours » (no-op si non testé)
      return r.ok ? Response.json(r) : Response.json({ erreur: r.motif ?? 'déclaration impossible' }, { status: 422 });
    } catch (e) { console.error('[permis/demander-pieces] declarer échec', e); return Response.json({ erreur: 'déclaration impossible' }, { status: 503 }); }
  }

  // ENVOI (défaut) — PART-3c : objet + corps ÉDITÉS envoyés VERBATIM (validation vide/HTML dans l'orchestrateur).
  const objet = typeof body.objet === 'string' ? body.objet : '';
  const corps = typeof body.corps === 'string' ? body.corps : '';
  /* ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR CLIC : « Envoyer à la mairie » écrit à une mairie (SMTP) sans aucune garde contre un second envoi — « gardée
     par la même garde d'idempotence que le composeur ». La clé est posée AVANT l'envoi (`gestion_geste_idempotent`, 573) : une clé déjà reçue n'envoie
     RIEN et rend la réponse de la première fois (`deja: true`). Sans clé (un écran d'avant) : exactement le geste d'avant. */
  return routeAvecGesteIdempotent({ cle: cleGesteRecue(body.cleIdempotence), action: 'permis:demander-pieces', auteur: await auteurDeLaRequete(request) }, async () => {
    try {
      const r = await executerDemandePieces(depsReellesDemandePieces(), { dossierId, familles: fams, objet, corps, auteur: 'admin:decision', compteCommeRelance, destinataires, destinatairesAjoutes });
      if (r.ok) await retirerTestAnalyse(dossierId); // LOT 51-B : relance ENVOYÉE depuis Analyse → le dossier revient dans « En cours » (échéances intactes ; no-op si non testé)
      return r.ok ? Response.json(r) : Response.json({ erreur: r.motif ?? 'envoi impossible' }, { status: 422 });
    } catch (e) {
      console.error('[permis/demander-pieces] POST échec', e);
      return Response.json({ erreur: 'envoi impossible' }, { status: 503 });
    }
  });
}

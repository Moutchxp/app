import 'server-only';
import { exigerCompteActif } from '../../../../../lib/admin/garde';
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import { enregistrerSyndic, listerSyndics, syndicsDisponibles } from '../../../../../lib/gestion/syndicRepo';
import { syndicsQuiRepondent, validerSyndic } from '../../../../../lib/gestion/syndics';
import { motifExclusiviteAdresse } from '../../../../../lib/gestion/adresseCoproExclusivite';

/**
 * ══ /api/admin/gestion/syndics — LOT ANNUAIRE-SYNDICS-ET-ENTETE-BIEN : LA LISTE, ET LA CRÉATION ══════════════════
 *
 *   · GET  ?q=…   la liste des syndics (nom, nb de copropriétés, nb de biens), filtrée par nom / e-mail / domaine.
 *                 🔒 LECTURE SEULE. `disponible: false` tant que la migration 324 n'est pas appliquée.
 *   · POST {…}    crée un syndic, ses contacts et ses copropriétés — par la SEULE porte d'écriture du module
 *                 (`enregistrerSyndic`). La saisie est re-validée ici (`validerSyndic`), jamais crue sur parole.
 *
 * 🔒 Droit `gestion` aux deux verbes ; l'auteur vient de la SESSION. `private, no-store`. Runtime Node (driver pg).
 */
export const runtime = 'nodejs';

const ENTETES = { 'Cache-Control': 'private, no-store' } as const;

export async function GET(request: Request): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  try {
    if (!(await syndicsDisponibles())) {
      return Response.json({ etat: 'ok', disponible: false, syndics: [] }, { headers: ENTETES });
    }
    const q = new URL(request.url).searchParams.get('q') ?? '';
    const syndics = syndicsQuiRepondent(q, await listerSyndics());
    return Response.json({ etat: 'ok', disponible: true, syndics }, { headers: ENTETES });
  } catch (e) {
    console.error('[gestion/syndics] lecture impossible', e);
    return Response.json({ etat: 'erreur', message: 'Lecture impossible : la base n’a pas répondu.' },
      { status: 503, headers: ENTETES });
  }
}

export async function POST(request: Request): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  let corps: unknown;
  try { corps = await request.json(); }
  catch { return Response.json({ erreur: 'Requête invalide.' }, { status: 422, headers: ENTETES }); }
  const v = validerSyndic(corps);
  if (!v.ok) return Response.json({ erreur: v.motif }, { status: 422, headers: ENTETES });
  try {
    if (!(await syndicsDisponibles())) {
      return Response.json({ erreur: 'L’annuaire des syndics n’est pas encore installé (migration 324).' },
        { status: 409, headers: ENTETES });
    }
    const issue = await enregistrerSyndic(null, v.syndic, await auteurDeLaRequete(request));
    // LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — des coordonnées déjà utilisées, non confirmées : les lignes suivent.
    if (!issue.ok) return Response.json({ erreur: issue.motif, ...(issue.avertissement ? { avertissement: issue.avertissement } : {}),
      /* 🔴 LOT SYNDIC-ANTI-DOUBLON — les syndics existants qui ressemblent à celui qu'on crée, et pourquoi. */
      ...(issue.doublonsSyndic ? { doublonsSyndic: issue.doublonsSyndic } : {}),
      ...(issue.doublonsEmail ? { doublonsEmail: issue.doublonsEmail } : {}), // 🔴 (29/11/2026, 12h04, point 1)
      /* 🔴 (16/11/2026) un conflit de parcelle non confirmé : la question à poser, rien n'est écrit. */
      ...(issue.conflitsParcelle ? { conflitsParcelle: issue.conflitsParcelle } : {}) }, { status: 409, headers: ENTETES });
    return Response.json({ ok: true, id: issue.id }, { headers: ENTETES });
  } catch (e) {
    // 🔴🔴 (décision d'Arno du 26/11/2026, 520) la base refuse une adresse déjà à une autre copropriété : le message clair, jamais une panne
    const exclusivite = motifExclusiviteAdresse(e);
    if (exclusivite !== null) return Response.json({ erreur: exclusivite }, { status: 409, headers: ENTETES });
    console.error('[gestion/syndics] création impossible', e);
    return Response.json({ erreur: 'Enregistrement impossible : la base n’a pas répondu.' },
      { status: 503, headers: ENTETES });
  }
}

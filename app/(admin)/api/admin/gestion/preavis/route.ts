import 'server-only';
import { depsNonLusCibles } from '../../../../../lib/gestion/lectureGmailReel';
import { exigerCompteActif } from '../../../../../lib/admin/garde';
import { lireSuiviPreavis, poserRelances } from '../../../../../lib/location/suiviPreavisRepo';
import { peutModifierRdvPreavis } from '../../../../../lib/location/droitRdvPreavis';
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import { exigerAdministrateur } from '../../../../../lib/admin/garde';
import { versionRdv } from '../../../../../lib/location/reponsesRdvRepo';
import { encartDuBail } from '../../../../../lib/location/sortieLocatairesRepo';
import { infosADemanderDeLaSortie, lireSuiviVingtPourcent, pastillesVingt } from '../../../../../lib/location/vingtPourcentRepo';
import { lectureSuiviAnnuel, pieceDeConversationVue, pieceProposeeVue } from '../../../../../lib/suivis/lectureSuivis';
import { lireSuiviEntretiens, piecesDeLaConversation, piecesProposeesFacture, pastilleEntretiens } from '../../../../../lib/location/suiviEntretienRepo';
import { passeAlerteVingt } from '../../../../../lib/location/alerteVingtRepo';

/**
 * ══ 🔴🔴 LES PRÉAVIS, LUS CÔTÉ GESTION (Arno, 10/11/2026, option A) ═══════════════════════════════════════════════════════════════
 *
 * Arno : « Les préavis (bloc, bouton « Préavis » avec sa pastille, pleine page) sont visibles par tout compte ayant accès à la Gestion, par
 * une lecture côté Gestion. Les boutons qui écrivent restent réservés au droit « Location ». »
 *
 *   · GET ?preavisEnCours=1 → la MÊME donnée que `/api/admin/location?preavisEnCours=1` (mêmes fonctions : `preavisEnCours`, `avecPrevisites`) ;
 *   · GET ?encartBail=<occupation> → l'encart « Le logement » de la ligne dépliée (même fonction : `encartDuBail`).
 *   · 🔴 (Arno, 23/11/2026) GET ?vingtPourcent=1 → « 20 % à restituer », la MÊME donnée que `/api/admin/location?vingtPourcent=1` (`lireSuiviVingtPourcent`).
 * 🔒 LECTURE SEULE, au droit « Gestion » (relu en base). AUCUNE écriture n'est atteignable d'ici : ni POST, ni PUT, ni DELETE. Les gestes
 * (pré-visite, état des lieux, sortie) passent par `/api/admin/location`, qui exige le droit « Location » (relu en base).
 */
export const runtime = 'nodejs';

const ENTETES = { 'Cache-Control': 'private, no-store' } as const;

export async function GET(request: Request): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  const p = new URL(request.url).searchParams;
  try {
    // 🔴 Arno (18/11/2026, 2e lot) — l'empreinte des rendez-vous : l'écran ouvert ne relit les lignes que si elle change (LECTURE).
    if (p.get('rdvVersion') !== null) return Response.json({ etat: 'ok', data: { version: await versionRdv() } }, { headers: ENTETES });
    // 🔴 Arno (18/11/2026, 495) — + la réponse des locataires à chaque rendez-vous (le même cartouche qu'en Location ; sans la 495 : rien de plus)
    if (p.get('preavisEnCours') !== null) {
      // 🔴🔴 Arno (05/12/2026) — UN SEUL état du suivi des préavis : la MÊME lecture que la Location (`lireSuiviPreavis`). Avant, cette route lisait
      // `preavisEnCours` sans argument, donc SANS les préavis de TEST de la personne connectée (Gestion « Tous (4) » contre Location « Tous (9) » en recette).
      const moi = await auteurDeLaRequete(request);
      const suivi = { etat: 'ok', data: await lireSuiviPreavis({ visiteurId: moi.id, administrateur: !('refus' in (await exigerAdministrateur(request))) }) };
      // 🔴🔴 Arno (06/12/2026) — « Relancer l'invitation » : de quoi relancer n'est rendu qu'à qui peut MODIFIER ces rendez-vous (le droit « Location »,
      // relu en base ; jamais un compte en lecture seule). Un compte qui n'a que la Gestion reçoit les lignes exactement comme avant.
      if (await peutModifierRdvPreavis(request)) await poserRelances(suivi.data.lignes);
      return Response.json(suivi, { headers: ENTETES });
    }
    // 🔴 Arno (24/11/2026) — le MODE ESSAI de l'alerte du lundi (lecture seule : rien n'est envoyé ni écrit)
    if (p.get('alerteVingtEssai') !== null) return Response.json({ etat: 'ok', data: await passeAlerteVingt({ essai: true }) }, { headers: ENTETES });
    // 🔴 (Arno, 05/12/2026, audit de la lenteur) les pastilles du raccourci : les mêmes compteurs, sans la lecture Gmail des non-lus (0,5 à 0,9 s)
    if (p.get('pastillesVingt') !== null) return Response.json({ etat: 'ok', data: await pastillesVingt() }, { headers: ENTETES });
    if (p.get('vingtPourcent') !== null) return Response.json({ etat: 'ok', data: await lireSuiviVingtPourcent() }, { headers: ENTETES });
    // 🔴 Arno (01/12/2026, 11h34) — « Entretiens », lus côté Gestion (LECTURE SEULE ; les écritures passent par la Location)
    // 🔴 (01/12/2026, 13h00) la pastille du bouton « Entretiens » : le même calcul serveur que la Location
    // 🔴🔴 (Arno, 01/12/2026, 21h28) les suivis annuels de justificatif : la porte commune des deux routes (LECTURE SEULE côté Gestion)
    // 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 5) — `apercuSuivi` est la lecture de Paramètres Location (réservé aux administrateurs) : la porte
    //    commune la servait aussi ici au seul droit Gestion, sans qu'aucun écran ne la demande. Même règle que la route Location.
    if (p.get('apercuSuivi') !== null && 'refus' in (await exigerAdministrateur(request))) {
      return Response.json({ etat: 'refus', motif: 'Paramètres Location : réservé aux administrateurs.' }, { status: 403, headers: ENTETES });
    }
    { const sa = await lectureSuiviAnnuel((k) => p.get(k), depsNonLusCibles); if (sa !== undefined) return Response.json({ etat: 'ok', data: sa.data }, { headers: ENTETES }); }
    if (p.get('pastilleEntretiens') !== null) return Response.json({ etat: 'ok', data: await pastilleEntretiens() }, { headers: ENTETES });
    if (p.get('suiviEntretiens') !== null) return Response.json({ etat: 'ok', data: await lireSuiviEntretiens({ depsNonLus: depsNonLusCibles() }) }, { headers: ENTETES });
    // 🔴 (Arno, 01/12/2026, 20h23) « Justificatif reçu » : les pièces de TOUTE la conversation de la ligne (?piecesConversation=<bien>&ligne=<clé>)
    const lotConv = p.get('piecesConversation') ?? ''; const ligneConv = p.get('ligne') ?? '';
    // 🔴 (06/12/2026, F5) seulement ce que la fenêtre affiche de chaque pièce — la même réduction que la route Location (même écran)
    if (/^[1-9]\d{0,15}$/.test(lotConv) && /^\d+-p?\d+$/.test(ligneConv)) return Response.json({ etat: 'ok', data: (await piecesDeLaConversation(Number(lotConv), ligneConv)).map(pieceDeConversationVue) }, { headers: ENTETES });
    const lotPieces = p.get('piecesEntretien') ?? '';
    if (/^[1-9]\d{0,15}$/.test(lotPieces)) return Response.json({ etat: 'ok', data: (await piecesProposeesFacture(Number(lotPieces))).map(pieceProposeeVue) }, { headers: ENTETES });
    // 🔴 Arno (30/11/2026, 16h39) — l'aperçu d'un modèle : ce qui manque à la sortie, lu à l'instant (la même fonction qu'à l'envoi)
    const infos = p.get('vingtInfos') ?? '';
    if (/^[1-9]\d{0,15}$/.test(infos) && Number.isSafeInteger(Number(infos))) {
      const i = await infosADemanderDeLaSortie(Number(infos));
      return Response.json(i === null ? { etat: 'inconnu' } : { etat: 'ok', data: i }, { headers: ENTETES });
    }
    const brut = p.get('encartBail') ?? '';
    if (/^[1-9]\d{0,15}$/.test(brut) && Number.isSafeInteger(Number(brut))) {
      const e = await encartDuBail(Number(brut));
      return Response.json(e === null ? { etat: 'inconnu' } : { etat: 'ok', data: e }, { headers: ENTETES });
    }
    return Response.json({ etat: 'refus', motif: 'Demande incomplète.' }, { status: 400, headers: ENTETES });
  } catch (e) {
    console.error('[gestion/preavis] lecture impossible', e);
    return Response.json({ etat: 'erreur', message: 'Lecture impossible : la base n’a pas répondu.' }, { status: 503, headers: ENTETES });
  }
}

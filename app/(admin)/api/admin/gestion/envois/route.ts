import 'server-only';
import { RATTACHEMENT_BOITE_ANNEXE } from '../../../../../lib/gestion/boitesAnnexes';
// LOT REDACTION-GMAIL — module PUR, le MÊME que celui de l'écran : une seule liste blanche pour tout le module.
import { assainirHtml } from '../../../../../lib/gestion/htmlMail';
import { exigerCompteActif } from '../../../../../lib/admin/garde';
import { query } from '../../../../../lib/db/client';
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import { chargerConfigGestion } from '../../../../../lib/gestion/config';
import { envoyerMessage, type DepsEnvoiComplet } from '../../../../../lib/gestion/envoi';
// LOT ENVOI-ARRIERE-PLAN — l'ancrage dans le fil est PARTAGÉ avec le travailleur de fond : une seule lecture.
import { ancrageDuMessage } from '../../../../../lib/gestion/envoiReel';
import { envoyerViaGmail } from '../../../../../lib/gestion/envoiGmail';
import { depsPiecesEnvoi, piecesDeLEnvoi } from '../../../../../lib/gestion/piecesEnvoiReel';
import { peutEnvoyerAuNomDeGestion, refusEnvoi } from '../../../../../lib/gestion/gardeEnvoi';
import { COMPTE_GESTION, lireIdentifiants, rafraichirJeton } from '../../../../../lib/gestion/google';
import { lireJeton } from '../../../../../lib/gestion/googleJeton';
import {
  actionJournalEnvoi, cibleJournalEnvoi, commentaireJournalEnvoi,
} from '../../../../../lib/gestion/journalEnvoi';
import { motifLisible, phraseEchecEnvoi } from '../../../../../lib/gestion/motifEchec';
// LOT FICHE-RATTACHEMENT — la liste blanche des cibles vit à UN seul endroit, et c'est un module pur.
import { SORTES_RATTACHEMENT_PERMISES } from '../../../../../lib/gestion/rattachement';
import { decouperAdresses } from '../../../../../lib/gestion/redaction';
import {
  finaliserEnvoi, lireEnvoisDuFil, marquerBrouillonEnvoye, ouvrirEnvoi, type Auteur,
} from '../../../../../lib/gestion/redactionRepo';
import { fileEnvoiDisponible, journalEnvoiDisponible, redactionDisponible } from '../../../../../lib/gestion/schema';
// LOT ENVOI-ARRIERE-PLAN — la file d'envoi persistante, et le travailleur qui la vide.
import { mettreEnFile } from '../../../../../lib/gestion/fileEnvoiRepo';
import { lancerPasseEnFond } from '../../../../../lib/gestion/travailleurEnvoiReel';
import { pretAEnvoyer } from '../../../../../lib/gestion/redaction';
// 🔴 LOT CLASSER-AVANT-ENVOI — le garde « ce mail est-il classé ? », module PUR partagé avec l'écran.
import { refusSiNonClasse } from '../../../../../lib/gestion/classementAvantEnvoi';
import { refusEnvoiHabitants } from '../../../../../lib/gestion/confidentialiteHabitants';
import { biensDesClients } from '../../../../../lib/gestion/biensDesClientsRepo';
import { ciblesAPoserALEnvoi, type OrigineCible } from '../../../../../lib/gestion/contexteClients';
import { rattachementRecu } from '../../../../../lib/gestion/rattachementBrouillon';
import { marqueVingtPourcent, MODELES_DE_DEMANDE, refusDemandeDepassee } from '../../../../../lib/location/mailVingtPourcent';
import { infosADemanderDeLaSortie } from '../../../../../lib/location/vingtPourcentRepo';
import { cibleDeLaSortie, noterMailVingt, refusMailVingtPourcent, reponseRelue } from '../../../../../lib/location/mailVingtPourcentRepo';
import { refusCiblesSansBien } from '../../../../../lib/location/bienDuSuivi';
import { marqueEntretien, MODELES_VERS_PROPRIETAIRES } from '../../../../../lib/location/mailEntretien';
import { marqueSuivi } from '../../../../../lib/suivis/modelesSuivis';
import { biensDuMailTaxeFonciere, categorieDuSuiviPourMarque, noterMailSuivi } from '../../../../../lib/suivis/suiviAnnuelRepo';
import { categorieDuBien, reserveDuBien } from '../../../../../lib/location/suiviEntretienRepo';
import { cibleDuBien, noterMailEntretien, refusMailEntretien } from '../../../../../lib/location/mailEntretienRepo';

/**
 * /api/admin/gestion/envois (lot 5e) — ENVOYER un message au nom de gestion@criterimmo.fr.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 LE SEUL CHEMIN D'ENVOI DE TOUTE L'APPLICATION. L'ordre des gestes (droit relu en base → validation → jeton →
 * ligne écrite AVANT l'appel → Gmail → finalisation) vit dans `envoi.ts`, en un seul endroit et entièrement éprouvé :
 * cette route ne fait que lui fournir le monde réel.
 *
 * 🔴 LA FENÊTRE « ANNULER » N'EST PAS ICI. Elle court DANS L'ÉCRAN, avant l'appel : tant qu'elle n'est pas écoulée,
 * aucune requête n'est partie. Un envoi différé côté serveur demanderait une file d'attente, un processus qui la
 * dépile et un moyen de l'annuler — trois choses de plus à surveiller pour un besoin que dix secondes d'attente à
 * l'écran résolvent exactement.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * 🔒 Deux gardes, dans cet ordre : `exigerCompteActif(request,'gestion')` puis `peutEnvoyerAuNomDeGestion` — relue EN
 * BASE, jamais dans le jeton. L'auteur vient de la SESSION. Runtime Node.
 */
export const runtime = 'nodejs';

/** Le nom affiché par défaut, quand Gmail ne nous en donne pas — décision d'Arno. */
const NOM_PAR_DEFAUT = 'CRITERIMMO';

export async function GET(request: Request): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  if (!await redactionDisponible()) return Response.json({ envois: [] });
  const filId = Number(new URL(request.url).searchParams.get('fil'));
  if (!Number.isInteger(filId) || filId <= 0) return Response.json({ erreur: 'Échange inconnu.' }, { status: 400 });
  try {
    return Response.json({ envois: await lireEnvoisDuFil(filId) },
      { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    console.error('[gestion/envois] lecture impossible', e);
    return Response.json({ erreur: 'Lecture impossible : la base n’a pas répondu.' }, { status: 503 });
  }
}

/**
 * LES CIBLES DE CLASSEMENT DEMANDÉES, bornées et normalisées. PUR.
 *
 * ⚠️ ON REFUSE CE QU'ON NE RECONNAÎT PAS plutôt que de le transmettre : une sorte inconnue produirait une ligne de
 * rattachement que rien ne saurait lire ensuite. Et on BORNE le nombre — un écran modifié ne doit pas pouvoir
 * demander cinq cents rattachements en un envoi.
 */
/**
 * 🔴🔴 LOT FICHE-RATTACHEMENT — `proprietaire` ET `locataire` SONT SORTIES DE CETTE LISTE.
 *
 * Elles y figuraient depuis le lot REDACTION-GMAIL : une cible choisie dans « Classer ce mail » pendant l'écriture
 * devient, à l'envoi, un rattachement du message parti. C'était donc une voie de création de liens « personne » —
 * muette, parce qu'elle ne s'ouvre qu'au moment de l'envoi, et qu'on n'y pense pas en relisant le moteur.
 *
 * La liste vient du module PUR : une seconde copie ici dirait un jour autre chose que la première.
 */
const SORTES_CLASSEMENT: readonly string[] = SORTES_RATTACHEMENT_PERMISES;
const CIBLES_MAX = 20;

export function ciblesDemandees(brut: unknown): {
  sorte: string; cle: string | null; id: number | null; libelle: string;
  origine?: OrigineCible; manuelConfirme?: boolean;
}[] {
  if (!Array.isArray(brut)) return [];
  return brut
    .filter((c): c is Record<string, unknown> => typeof c === 'object' && c !== null)
    .map((c) => ({
      sorte: typeof c.sorte === 'string' ? c.sorte : '',
      cle: typeof c.cle === 'string' && c.cle.trim() !== '' ? c.cle.trim().slice(0, 200) : null,
      id: Number.isSafeInteger(c.id) && (c.id as number) > 0 ? (c.id as number) : null,
      libelle: typeof c.libelle === 'string' ? c.libelle.slice(0, 300) : '',
      // 🔴 LOT RATTACHEMENT-BIENS-SUIT-LES-ADRESSES — l'origine du bien, lue STRICTEMENT (liste fermée) ; absente =
      //   bien de base. Elle ne sert qu'au filet ci-dessous, jamais à écrire.
      ...(c.origine === 'client' || c.origine === 'manuel' || c.origine === 'a_determiner' ? { origine: c.origine as OrigineCible } : {}),
      ...(c.manuelConfirme === true ? { manuelConfirme: true } : {}),
    }))
    .filter((c) => SORTES_CLASSEMENT.includes(c.sorte) && (c.cle !== null || c.id !== null))
    .slice(0, CIBLES_MAX);
}

/**
 * ══ 🔴🔴 LOT RATTACHEMENT-BIENS-SUIT-LES-ADRESSES — LE FILET DE L'ENVOI, CÔTÉ SERVEUR ══════════════════════════════════
 * Juste avant l'envoi, la cohérence est RECALCULÉE ici, où l'écran ne peut pas être contourné : un bien amené par une
 * adresse cliente (`client`, `a_determiner`) n'est gardé que si un propriétaire ou un locataire de CE bien est parmi
 * À, Cc et Cci (biens des destinataires relus par `biensDesClients`, lecture seule) ; un bien ajouté à la main
 * (`manuel`) ne part que confirmé (ou avec un client destinataire). Les biens de base (sans origine) passent. Le mail
 * n'est jamais rattaché à un bien sans adresse correspondante, sauf ajout manuel confirmé.
 */
export async function ciblesCoherentes<T extends ReturnType<typeof ciblesDemandees>[number]>(
  cibles: readonly T[], destinataires: readonly string[],
): Promise<{ gardees: T[]; ecartees: T[] }> {
  if (!cibles.some((c) => c.sorte === 'lot' && c.origine !== undefined)) return { gardees: [...cibles], ecartees: [] };
  return ciblesAPoserALEnvoi(cibles, destinataires, await biensDesClients(destinataires));
}

export async function POST(request: Request): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  // 🔴🔴 (Arno, 27/11/2026, 12h37) plus de refus « depuis la Location » : la garde du droit d'envoi décide, comme dans la Gestion
  if (!await peutEnvoyerAuNomDeGestion(request)) return refusEnvoi();
  if (!await redactionDisponible()) {
    return Response.json({ erreur: 'Mise à jour de la base à appliquer avant d’envoyer.' }, { status: 503 });
  }

  let corps: Record<string, unknown>;
  try { corps = (await request.json()) as Record<string, unknown>; }
  catch { return Response.json({ erreur: 'Requête invalide.' }, { status: 422 }); }

  // 🔴 LA CLÉ D'IDEMPOTENCE VIENT DE L'ÉCRAN, mais c'est la BASE qui tranche (contrainte UNIQUE). Sans clé, on refuse :
  //   accepter un envoi non identifié, c'est accepter de l'envoyer deux fois.
  const cle = typeof corps.cleIdempotence === 'string' ? corps.cleIdempotence.trim().slice(0, 100) : '';
  if (cle.length < 8) return Response.json({ erreur: 'Demande d’envoi sans clé : refusée.' }, { status: 422 });

  const entier = (x: unknown): number | null => (typeof x === 'number' && Number.isInteger(x) && x > 0 ? x : null);
  const liste = (x: unknown): string[] =>
    Array.isArray(x) ? decouperAdresses(x.filter((v): v is string => typeof v === 'string').join(',')) : [];

  const auteur: Auteur = await auteurDeLaRequete(request);

  const demande = {
    cleIdempotence: cle,
    brouillonId: entier(corps.brouillonId),
    filId: entier(corps.filId),
    repondAMessageId: entier(corps.repondAMessageId),
    a: liste(corps.a), cc: liste(corps.cc), cci: liste(corps.cci),
    objet: typeof corps.objet === 'string' ? corps.objet.slice(0, 500) : '',
    corpsTexte: typeof corps.corps === 'string' ? corps.corps.slice(0, 200_000) : '',
    voie: typeof corps.voie === 'string' ? corps.voie : null,
    /**
     * ══ 🔴 LOT REDACTION-GMAIL — LE HTML EST ASSAINI ICI, ET C'EST L'ASSAINISSEMENT QUI COMPTE ══════════════════
     * L'écran nettoie déjà au collage, pour que la personne VOIE ce qu'elle envoie. Mais un écran se modifie :
     * cette ligne-ci est la seule qu'un navigateur ne puisse pas contourner, et c'est elle qui décide de ce qui
     * part réellement chez le destinataire. Le MÊME module pur (`htmlMail`) dans les deux cas.
     */
    corpsHtml: typeof corps.corpsHtml === 'string' && corps.corpsHtml.trim() !== ''
      ? assainirHtml(corps.corpsHtml.slice(0, 500_000))
      : null,
    cibles: ciblesDemandees(corps.cibles),
    /**
     * 🔴 LOT RATTACHER-EN-ECRIVANT — « Interne » coché dans la modale, pour un message NEUF. Le booléen est LU
     * STRICTEMENT (`=== true`) : une valeur floue venue du navigateur ne doit jamais marquer un échange.
     */
    interne: corps.interne === true,
    /**
     * 🔴 LOT CLASSER-AVANT-ENVOI — « HORS GESTION » HÉRITÉ d'une conversation déjà marquée ainsi. Lu
     * STRICTEMENT (`=== true`) comme « Interne », et pour la même raison.
     */
    horsGestion: corps.horsGestion === true,
    /**
     * 🔴🔴 LOT COMPOSEUR-FENETRE-COMPLETE — LA PORTÉE DU SUIVI ET LES BIENS DU SUIVI DE FOND DÉCOCHÉS, choisis dans la
     * fenêtre « Bien(s) rattaché(s) à ce mail ». Relus strictement (`rattachementRecu`) ; appliqués après l'envoi.
     */
    rattachement: rattachementRecu(corps.rattachement),
  };
  {
    const { gardees, ecartees } = await ciblesCoherentes(demande.cibles, [...demande.a, ...demande.cc, ...demande.cci]);
    if (ecartees.length > 0) {
      console.warn('[gestion/envois] %d bien(s) écarté(s) du rattachement : aucune adresse correspondante (%s)',
        ecartees.length, ecartees.map((c) => c.cle).join(', '));
    }
    demande.cibles = gardees;
  }

  /**
   * ══ 🔴🔴 LOT ENVOI-ARRIERE-PLAN — LA FILE, QUAND LA BASE SAIT LA TENIR ═══════════════════════════════════════
   *
   * On MET EN FILE et l'on rend la main tout de suite. Le mail quitte les Brouillons, la fenêtre se ferme, et le
   * serveur fait le reste : récupérer les pièces encore en route, puis remettre le message à Gmail.
   *
   * 🔴 CE QUI EST DIFFÉRÉ, C'EST L'ATTENTE — PAS LA DÉCISION. Le droit vient d'être relu en base, et la validité du
   * brouillon est tranchée ICI, pendant que la personne est là pour l'entendre. On ne met jamais en file un envoi
   * qu'on sait déjà impossible : ce serait transformer un refus immédiat en alerte différée.
   *
   * 🔴 LE BROUILLON EST MARQUÉ ENVOYÉ AVANT LA RÉPONSE. Sans cela, il resterait dans les Brouillons quelques
   * secondes de plus, et l'on croirait que le clic n'a rien fait. En cas d'échec, le travailleur l'y remet —
   * c'est la seule façon de rendre l'attente invisible sans mentir sur le résultat.
   *
   * ⚠️ SANS LA MIGRATION 271, RIEN DE TOUT CELA : on tombe dans l'envoi synchrone ci-dessous, c'est-à-dire
   * exactement le comportement d'avant ce lot, attente visible comprise.
   */
  // 🔴🔴 Arno (16/11/2026, fiche Copropriété) — UN HABITANT NE VOIT JAMAIS LES AUTRES DESTINATAIRES : avant la mise en file comme avant l'envoi
  // direct (les deux chemins passent ici), même refus, même motif ; rien n'est écrit ni envoyé.
  const habitantVisible = await refusEnvoiHabitants(demande);
  if (habitantVisible !== null) return Response.json({ erreur: habitantVisible, code: 'invalide' }, { status: 422 });
  // 🔴🔴 Arno (25/11/2026, décision 2A) — un mail parti de l'écran « 20 % à restituer » : UN MAIL PAR LOCATAIRE, contrôlé ici aussi (adresses des
  // locataires de la sortie relues en base), avant la mise en file comme avant l'envoi direct ; rien n'est écrit ni envoyé en cas de refus.
  // 🔴🔴 (Arno, 03/12/2026, choix a) une RÉPONSE entre personnes qui se voyaient déjà échappe à « un mail par locataire » : la voie et le mail d'origine,
  //    relus en base ici (une fois), pour les trois contrôles ci-dessous — la règle elle-même reste UNE (`refusUnLocataireParMail`)
  const reponse = await reponseRelue(demande.voie, demande.repondAMessageId);
  const vingt = marqueVingtPourcent(corps.vingtPourcent);
  if (vingt !== null) {
    const motif = await refusMailVingtPourcent(vingt.sortieId, [...demande.a, ...demande.cc, ...demande.cci], reponse);
    if (motif !== null) return Response.json({ erreur: motif, code: 'invalide' }, { status: 422 });
    // 🔴🔴 Arno (30/11/2026, 16h39) — « demander uniquement les informations qui nous manquent » : un modèle de demande ne redemande JAMAIS une date
    // enregistrée depuis l'aperçu (relu ICI, à l'instant de l'envoi) ; rien n'est écrit ni envoyé en cas de refus.
    if (vingt.modele !== null && (MODELES_DE_DEMANDE as readonly string[]).includes(vingt.modele)) {
      const maintenant = await infosADemanderDeLaSortie(vingt.sortieId);
      const depasse = maintenant === null ? null : refusDemandeDepassee(vingt.demande, maintenant);
      if (depasse !== null) return Response.json({ erreur: depasse, code: 'invalide' }, { status: 422 });
    }
    // 🔴🔴 (Arno, 25/11/2026) « il ne peut pas y avoir d'autre choix que […] le bien auquel était rattaché le locataire avant sa sortie » : le classement
    // est celui de la SORTIE VALIDÉE (relu ici, jamais celui que l'écran envoie) — ce seul bien, ni « interne » ni « hors gestion »
    const bien = await cibleDeLaSortie(vingt.sortieId);
    if (bien === null) return Response.json({ erreur: 'Sortie introuvable : le mail n’est pas envoyé.', code: 'invalide' }, { status: 422 });
    demande.cibles = ciblesDemandees([bien]);
    // 🔴🔴 (Arno, 03/12/2026) jamais un mail de suivi orphelin : le bien de la ligne, avec sa clé, sinon refus (rien n'est écrit ni envoyé)
    { const sansBien = refusCiblesSansBien(demande.cibles); if (sansBien !== null) return Response.json({ erreur: sansBien, code: 'invalide' }, { status: 422 }); }
    demande.interne = false;
    demande.horsGestion = false;
    // 🔴🔴 (Arno, 25/11/2026) « les réponses reçues sont rattachées au même bien » : la portée « Ce mail + futurs échanges » — la position de la fenêtre
    // « Bien(s) rattaché(s) à ce mail », appliquée après capture par `poserClassement` (LE chemin de « Modifier le rattachement ») : le fil suit ce
    // bien, et chaque réponse qui y arrive en hérite à la relève (`heriterLesNouveauxMails`)
    demande.rattachement = { ...RATTACHEMENT_BOITE_ANNEXE }; // 🔴🔴 (Arno, 01/12/2026, 19h09) boîte annexe : « Toute la conversation » (gestion/boitesAnnexes)
    // 🔴 (Arno, 25/11/2026) le lien envoi ↔ ligne (515) ; le compte de l'écran ne retient que les envois réellement partis
    await noterMailVingt({ sortieId: vingt.sortieId, cleIdempotence: demande.cleIdempotence, modele: vingt.modele });
  }
  // 🔴🔴 Arno (01/12/2026, 11h34) — un mail parti de la boîte annexe d'une ligne du suivi des ENTRETIENS : exactement la règle du 20 % — UN MAIL PAR LOCATAIRE
  // (adresses des locataires en place relues en base), le seul bien de la ligne pour cible (ni interne, ni hors gestion), « ce mail + futurs échanges » (les
  // réponses en héritent à la relève), le lien envoi ↔ ligne (528) ; rien n'est écrit ni envoyé en cas de refus.
  // 🔴🔴 Arno (01/12/2026, 21h28) — un mail parti de la boîte annexe d'une ligne d'un SUIVI ANNUEL (assurance locataire, PNO, taxe foncière) : la règle des
  // Entretiens — UN destinataire (relu en base), le bien de la ligne pour seule cible, « Toute la conversation », le modèle revérifié sur la catégorie DU
  // MOMENT, le lien envoi ↔ ligne (537) ; rien n'est écrit ni envoyé en cas de refus.
  const suiviAnnuel = marqueSuivi(corps.entretien);
  if (suiviAnnuel !== null) {
    const dest = suiviAnnuel.proprietaireId !== undefined ? { sorte: 'proprietaire' as const, id: suiviAnnuel.proprietaireId } : { sorte: 'locataire' as const, id: suiviAnnuel.locataireId! };
    const motifS = await refusMailEntretien(suiviAnnuel.lotId, dest, [...demande.a, ...demande.cc, ...demande.cci], { memeLoue: dest.sorte === 'proprietaire', reponse });
    if (motifS !== null) return Response.json({ erreur: motifS, code: 'invalide' }, { status: 422 });
    const categorie = await categorieDuSuiviPourMarque(suiviAnnuel.suivi, suiviAnnuel.lotId, suiviAnnuel.locataireId ?? null);
    if (categorie === null) return Response.json({ erreur: 'Cette ligne n’est plus suivie : le mail n’est pas envoyé ; votre brouillon est conservé.', code: 'invalide' }, { status: 422 });
    // 🔴 (03/12/2026) la bibliothèque du suivi : un modèle supprimé, ou ajouté hors de sa catégorie, est refusé
    const { refusModeleBiblio } = await import('../../../../../lib/suivis/modelesMail');
    const horsS = refusModeleBiblio(suiviAnnuel.suivi, suiviAnnuel.modele, { categorieSuivi: categorie },
      await (await import('../../../../../lib/suivis/modelesMailRepo')).lireBibliotheque(suiviAnnuel.suivi));
    if (horsS !== null) return Response.json({ erreur: horsS, code: 'invalide' }, { status: 422 });
    const bienS = await cibleDuBien(suiviAnnuel.lotId);
    if (bienS === null) return Response.json({ erreur: 'Bien introuvable : le mail n’est pas envoyé.', code: 'invalide' }, { status: 422 });
    // 🔴🔴 (Arno, 02/12/2026, 10h42 — 3a) taxe foncière : le mail liste TOUS les biens en attente du propriétaire — la conversation rattachée à CHACUN. Les
    //    autres biens demandés sont RELUS (ce propriétaire, des biens en gestion du suivi) ; un bien qui n'est pas le sien est écarté, jamais rattaché
    const autresS = suiviAnnuel.suivi === 'taxe_fonciere' && suiviAnnuel.proprietaireId !== undefined && (suiviAnnuel.lotIds ?? []).length > 0
      ? ((await biensDuMailTaxeFonciere(suiviAnnuel.proprietaireId, suiviAnnuel.lotId, suiviAnnuel.lotIds ?? [])) ?? []).filter((b) => b.lotId !== suiviAnnuel.lotId) : [];
    const ciblesAutres: typeof bienS[] = [];
    for (const b of autresS) { const c = await cibleDuBien(b.lotId); if (c !== null) ciblesAutres.push(c); }
    demande.cibles = ciblesDemandees([bienS, ...ciblesAutres]);
    // 🔴🔴 (Arno, 03/12/2026) jamais un mail de suivi orphelin : le bien de la ligne, avec sa clé, sinon refus (rien n'est écrit ni envoyé)
    { const sansBien = refusCiblesSansBien(demande.cibles); if (sansBien !== null) return Response.json({ erreur: sansBien, code: 'invalide' }, { status: 422 }); }
    demande.interne = false;
    demande.horsGestion = false;
    demande.rattachement = { ...RATTACHEMENT_BOITE_ANNEXE };
    await noterMailSuivi({ suivi: suiviAnnuel.suivi, lotId: suiviAnnuel.lotId, locataireId: suiviAnnuel.locataireId ?? null, proprietaireId: suiviAnnuel.proprietaireId ?? null,
      cleIdempotence: demande.cleIdempotence, modele: suiviAnnuel.modele, autresLots: autresS.map((b) => b.lotId) });
  }
  const entretien = suiviAnnuel !== null ? null : marqueEntretien(corps.entretien);
  if (entretien !== null) {
    // 🔴 (Arno, 01/12/2026, 16h20) le destinataire de la ligne : un locataire en place, ou le propriétaire d'un bien VACANT (un mail = un destinataire)
    const dest = entretien.proprietaireId !== undefined ? { sorte: 'proprietaire' as const, id: entretien.proprietaireId } : { sorte: 'locataire' as const, id: entretien.locataireId! };
    // 🔴 (Arno, 01/12/2026, 18h04) « Demande au propriétaire » : au propriétaire du bien même loué (un mail par propriétaire) ; la ligne d'où il part reste la sienne
    // 🔴 (19h48) + les « Suite à appel » au propriétaire (recherche d'information) : la même règle
    const biblioE = await (await import('../../../../../lib/suivis/modelesMailRepo')).lireBibliotheque('entretiens');
    const persoE = entretien.modele !== null && /perso_/.test(entretien.modele) ? biblioE.modeles.find((m) => m.cle === entretien.modele) : undefined;
    const demandeProprio = entretien.modele !== null && (MODELES_VERS_PROPRIETAIRES.includes(entretien.modele) || (persoE !== undefined && persoE.cle.startsWith('p_') && entretien.locataireId !== undefined));
    const motif = await refusMailEntretien(entretien.lotId, dest, [...demande.a, ...demande.cc, ...demande.cci], { memeLoue: demandeProprio, reponse });
    if (motif !== null) return Response.json({ erreur: motif, code: 'invalide' }, { status: 422 });
    // 🔴🔴 (Arno, 01/12/2026, 15h35) la réserve de l'échéance DU MOMENT (la date a pu passer entre l'aperçu et l'envoi) : un modèle d'une autre réserve est
    //    refusé, rien n'est écrit ni envoyé, le brouillon reste ouvert et le motif dit la bonne réserve
    if (entretien.modele !== null) {
      const reserve = await reserveDuBien(entretien.lotId);
      // et le modèle doit être celui du destinataire (locataire / propriétaire)
      // 🔴 (03/12/2026) la bibliothèque du suivi : un modèle supprimé, ou ajouté hors de sa catégorie, est refusé
      const { refusModeleBiblio } = await import('../../../../../lib/suivis/modelesMail');
      const horsReserve = refusModeleBiblio('entretiens', entretien.modele, { reserveEntretien: reserve, pour: dest.sorte, categorieEntretien: demandeProprio || (persoE ?? biblioE.modeles.find((m) => m.cle === entretien.modele && !m.supprime))?.reserve === 'demande' ? await categorieDuBien(entretien.lotId) : null }, biblioE);
      if (horsReserve !== null) return Response.json({ erreur: horsReserve, code: 'invalide', reserve }, { status: 422 });
    }
    const bien = await cibleDuBien(entretien.lotId);
    if (bien === null) return Response.json({ erreur: 'Bien introuvable : le mail n’est pas envoyé.', code: 'invalide' }, { status: 422 });
    demande.cibles = ciblesDemandees([bien]);
    // 🔴🔴 (Arno, 03/12/2026) jamais un mail de suivi orphelin : le bien de la ligne, avec sa clé, sinon refus (rien n'est écrit ni envoyé)
    { const sansBien = refusCiblesSansBien(demande.cibles); if (sansBien !== null) return Response.json({ erreur: sansBien, code: 'invalide' }, { status: 422 }); }
    demande.interne = false;
    demande.horsGestion = false;
    demande.rattachement = { ...RATTACHEMENT_BOITE_ANNEXE }; // 🔴🔴 (Arno, 01/12/2026, 19h09) boîte annexe : « Toute la conversation » (gestion/boitesAnnexes)
    // le lien envoi ↔ LIGNE : la ligne du locataire d'où part la demande (sinon le destinataire, comme avant)
    const ligne = entretien.locataireId !== undefined ? { locataireId: entretien.locataireId } : { proprietaireId: dest.id };
    await noterMailEntretien({ lotId: entretien.lotId, ...ligne, cleIdempotence: demande.cleIdempotence, modele: entretien.modele });
  }
  if (await fileEnvoiDisponible()) {
    const pret = pretAEnvoyer({
      a: demande.a, cc: demande.cc, cci: demande.cci, objet: demande.objet, corps: demande.corpsTexte,
    } as never);
    if (!pret.pret) return Response.json({ erreur: pret.motif, code: 'invalide' }, { status: 422 });
    /**
     * 🔴🔴 LOT CLASSER-AVANT-ENVOI — LE MÊME GARDE QUE L'ENVOI DIRECT, ET IL FAUT L'ÉCRIRE ICI AUSSI.
     *
     * Demande d'Arno : « l'envoi programmé respecte la même règle, et le serveur la vérifie aussi (refus avec
     * motif) ». Ce chemin-ci NE PASSE PAS par `envoyerMessage` : il met en file et rend la main. Sans cette
     * ligne, un mail non classé serait accepté dès que la base sait tenir une file — c'est-à-dire en
     * production — et refusé seulement en secours. Le garde doit être là où la décision est prise.
     *
     * ⚠️ MÊME MODULE PUR, MÊME MOTIF : `refusSiNonClasse`. Deux formulations du même refus feraient douter
     * qu'il s'agisse du même.
     */
    const nonClasse = refusSiNonClasse(demande);
    if (nonClasse !== null) return Response.json({ erreur: nonClasse, code: 'invalide' }, { status: 422 });
    try {
      const id = await mettreEnFile({
        cleIdempotence: demande.cleIdempotence,
        brouillonId: demande.brouillonId, filId: demande.filId,
        repondAMessageId: demande.repondAMessageId, voie: demande.voie,
        a: demande.a, cc: demande.cc, cci: demande.cci,
        objet: demande.objet, corps: demande.corpsTexte, corpsHtml: demande.corpsHtml,
        cibles: demande.cibles, interne: demande.interne, horsGestion: demande.horsGestion,
        rattachement: demande.rattachement,
      }, auteur);
      // `null` = la clé existait déjà : c'est un doublon (double-clic, requête rejouée), et c'est le bon résultat.
      if (demande.brouillonId !== null) {
        try { await marquerBrouillonEnvoye(demande.brouillonId); }
        catch (e) { console.error('[gestion/envois] brouillon non marqué', e); }
      }
      // 🔴 SANS ATTENDRE : la réponse part maintenant, la passe tourne derrière. Si le processus meurt avant la
      //   fin, la ligne reste en base et la relève la reprendra — c'est ce contre quoi la file existe.
      lancerPasseEnFond();
      return Response.json({ ok: true, enFile: true, fileId: id, deja: id === null },
        { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (e) {
      // La mise en file a échoué : on NE tombe PAS dans l'envoi synchrone, qui pourrait doubler un envoi déjà mis
      //   en file par une requête concurrente. On le DIT, et le brouillon reste où il est.
      const m = phraseEchecEnvoi(e);
      console.error('[gestion/envois] mise en file impossible (%s)', m.etiquette, e);
      return Response.json({ erreur: m.phrase, code: 'interne' }, { status: 503 });
    }
  }

  const config = await chargerConfigGestion();
  const identifiants = lireIdentifiants();

  const deps: DepsEnvoiComplet = {
    // Le droit est DÉJÀ vérifié ci-dessus ; on le redemande ici parce que `envoi.ts` en fait sa première étape, et
    //   qu'un jour cette fonction pourra être appelée d'ailleurs. Deux lectures valent mieux qu'un trou.
    peutEnvoyer: () => peutEnvoyerAuNomDeGestion(request),
    jetonAcces: async () => {
      const jeton = lireJeton();
      if (identifiants === null || jeton === null) return null;
      try {
        const acces = await rafraichirJeton({ identifiants, refreshToken: jeton.refreshToken }, { fetch });
        return acces.ok ? acces.valeur : null;
      } catch {
        return null; // Google injoignable : on ne prétend pas envoyer, et le brouillon reste où il est
      }
    },
    expediteur: async () => ({ adresse: config.adresseGestion || COMPTE_GESTION, nom: NOM_PAR_DEFAUT }),
    // LOT 5-PJ-ENVOI — LES PIÈCES, lues au dernier moment (voir `envoi.ts`). `deps.jetonAcces` est réemployé tel
    //   quel : un seul endroit sait rafraîchir le jeton de gestion@, et il n'y en aura jamais deux.
    pieces: (d) => piecesDeLEnvoi(d, depsPiecesEnvoi(() => deps.jetonAcces())),
    ancrage: ancrageDuMessage,
    ouvrirEnvoi,
    envoyer: (o) => envoyerViaGmail(o, { fetch }),
    finaliser: finaliserEnvoi,
    marquerBrouillonEnvoye,
    // LE JOURNAL MÉTIER, celui qu'Arno a demandé : qui, à qui, quand, quel objet. Rien du corps du message.
    // 🔴 L'ENTITÉ EST DÉCIDÉE, PAS DEVINÉE. Écrire `'envoi'` en dur a fait rendre un échec pour un message parti le
    //   23/09 : la règle de la table ne connaissait pas ce mot. Voir `journalEnvoi.ts` pour la mesure et le choix.
    journaliser: async (l) => {
      const cible = cibleJournalEnvoi({
        envoiId: l.envoiId, filId: entier(corps.filId), repondAMessageId: entier(corps.repondAMessageId),
        envoiPermis: await journalEnvoiDisponible(),
      });
      if (cible === null) {
        // Aucun rangement à la fois VRAI et permis : on ne fabrique pas une ligne fausse, on le DIT au serveur.
        console.warn('[gestion/envois] journal métier non écrit : aucune entité permise '
          + '(applique la migration 243 pour journaliser les messages neufs). envoi=%d', l.envoiId);
        return;
      }
      await query(
        `INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [cible.entite, cible.entiteId, actionJournalEnvoi(l.issue),
         commentaireJournalEnvoi(l), l.auteur.id, l.auteur.libelle]);
    },
    // 🔴 LE JOURNAL DU SERVEUR, jamais l'écran. Un geste d'après-envoi manqué est une comptabilité en retard, pas un
    //   mail perdu : Arno n'a rien à refaire, et c'est nous qui devons le voir.
    incident: (etape, e) => {
      const m = motifLisible(e);
      console.error('[gestion/envois] LE MESSAGE EST PARTI mais « %s » a échoué (%s) — à rattraper à la main : %s',
        etape, m.etiquette, e instanceof Error ? e.message : String(e));
    },
    /* 🔴 Arno (23/10/2026) — le message envoyé entre tout de suite dans « Envoyés » (voir `captureImmediate.ts`). */
    capturerEnvoi: async (o) => {
      const { capturerApresEnvoi } = await import('../../../../../lib/gestion/captureImmediateReelle');
      await capturerApresEnvoi(o, () => deps.jetonAcces(), 'envois');
    },
    maintenant: () => new Date(),
    alea: () => crypto.randomUUID().replace(/-/g, ''),
  };

  try {
    // ⚠️ LA MÊME `demande` QUE LA FILE : une seule normalisation des entrées, donc un seul comportement. La voie
    //   ne sert qu'à savoir s'il faut joindre l'original complet ; une voie inconnue ne fait pas échouer l'envoi.
    const issue = await envoyerMessage({
      cleIdempotence: demande.cleIdempotence,
      brouillonId: demande.brouillonId,
      filId: demande.filId,
      repondAMessageId: demande.repondAMessageId,
      a: demande.a, cc: demande.cc, cci: demande.cci,
      objet: demande.objet,
      corps: demande.corpsTexte,
      voie: demande.voie,
      corpsHtml: demande.corpsHtml,
      cibles: demande.cibles,
      interne: demande.interne,
      // 🔴 LOT CLASSER-AVANT-ENVOI — « Hors gestion » hérité : il compte pour le garde de `envoyerMessage`.
      horsGestion: demande.horsGestion,
      rattachement: demande.rattachement,
    }, auteur, deps);

    if (!issue.ok) {
      const statut = issue.code === 'droit' ? 403 : issue.code === 'invalide' ? 422 : 503;
      return Response.json({ erreur: issue.motif, code: issue.code }, { status: statut });
    }
    return Response.json({ ok: true, envoi: issue.envoi, deja: issue.deja },
      { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    // Pas de catch muet : un envoi dont on ne sait rien est pire qu'un envoi refusé. La ligne, elle, est déjà en base.
    // 🔴 ET PAS DE « ERREUR INTERNE » NON PLUS quand la cause est connue : c'est la phrase qu'Arno a lue le 23/09 pour
    //   un message qui était parti, et elle ne lui a rien appris. Le détail technique va au journal du serveur ; ce
    //   qui va à l'écran est une raison en français, sur laquelle on peut agir. Voir `motifEchec.ts`.
    const m = phraseEchecEnvoi(e);
    console.error('[gestion/envois] envoi impossible (%s)', m.etiquette, e);
    return Response.json({ erreur: m.phrase, code: 'interne' }, { status: 503 });
  }
}

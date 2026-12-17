import { dansLePerimetreDuTest } from '../../../../../../lib/location/perimetreRequete';
import 'server-only';
import { lireAvantAnnulation, prevenirAnnulation } from '../../../../../../lib/gestion/annulationTacheRepo';
import { phraseApresAnnulation } from '../../../../../../lib/gestion/annulationTache';
import { prevenirLocatairesAnnulation } from '../../../../../../lib/location/annulationRdvLocataires';
import { refusMinutesTachePreavis, tachesRdvPreavis } from '../../../../../../lib/location/rdvPreavisTache';
import { etatDuRdv, prevenirCollaborateurInitial } from '../../../../../../lib/gestion/modificationRdvRepo';
import { MOTIF_RDV_NON_MODIFIABLE, rdvModifiable } from '../../../../../../lib/gestion/modificationRdv';
import { exigerCompteActif } from '../../../../../../lib/admin/garde';
import { auteurDeLaRequete } from '../../../../../../lib/gestion/auteur';
import { tachesDisponibles } from '../../../../../../lib/gestion/schema';
import {
  dureeValide, lireIdsDrive, verifierSaisie, estHeureValide, estJourValide, lireSaisie, RACCOURCIS_DECALAGE, type RaccourciDecalage,
} from '../../../../../../lib/gestion/taches';
import {
  actualiserContact, ajouterPieces, annulerTache, renvoyerDemande, retirerPiece, decalerTache, lireTache, marquerFaite, modifierTache, rouvrirTache, type IssueTache,
} from '../../../../../../lib/gestion/tachesRepo';
import { jetonPourRequete } from '../../../../../../lib/gestion/jetonCollaborateur';
import { relirePieces } from '../../../../../../lib/gestion/tachesDrive';
// AUDIT POINT 9 : le mail de demande part au nom de gestion@ → seulement avec le droit d'envoi (cf. acceptationAutorisee.ts).
import { envoyerAuxInvites, envoyerSiAutorise } from '../../../../../../lib/gestion/acceptationAutorisee';
import { mentionMail, phraseInvitations } from '../../../../../../lib/gestion/acceptationTache';
/* 🔴 LOT GESTION-INVITATIONS-TACHES — « Changer le destinataire » d'un invité (migration 365). */
import { changerDestinataire, erreurMailDemande, renvoyerInvitation } from '../../../../../../lib/gestion/invitesRepo';
/* 🔴 LOT TACHES-AGENDA — après chaque geste : l'agenda (réglage actif seulement) ; « Réessayer » le relance. */
import { reessayerSynchro, phraseSynchro, synchroniserApresGeste } from '../../../../../../lib/gestion/agendaSynchroRepo';
import { momentDeLaTache } from '../../../../../../lib/gestion/invitationsContactsRepo';
import { envoisAuxContacts, lireRetouchesExterieurs } from '../../../../../../lib/gestion/invitationsContactsAutorisees';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic pour les gestes qui envoient un mail : la garde d'idempotence du composeur, étendue (573)
import { cleGesteRecue } from '../../../../../../lib/gestion/gesteIdempotent';
import { routeAvecGesteIdempotent } from '../../../../../../lib/gestion/gesteIdempotentRepo';

/**
 * ══ 🔴🔴 LOT TACHES-1 — UNE TÂCHE : SON DÉTAIL, SES GESTES ═══════════════════════════════════════════════════════
 *
 * `GET`   → la tâche et sa TRACE complète (créée, modifiée, faite, décalée, annulée, rouverte : qui, quand).
 * `PATCH { geste }` :
 *    · `faite`                                          → faite par la personne connectée, maintenant ;
 *    · `decaler` + `raccourci` (+1j, +2j, +1s)          → l'heure ne bouge pas ;
 *    · `decaler` + `jour` (+ `heure`, vide = journée)   → vers une date choisie ;
 *    · `modifier` + la saisie complète ;
 *    · `annuler` ; `rouvrir` ;
 *    · `renvoyerDemande` (LOT TACHES-ACCEPTATION) → nouvelle demande, nouveau mail ; l'ancien lien cesse d'agir ;
 *    · `ajouterPieces` + `pieces` (identifiants Drive) / `retirerPiece` + `driveId` (LOT TACHES-PIECES-DRIVE) :
 *      des RÉFÉRENCES seulement ; le fichier du Drive n'est jamais touché ;
 *    · `actualiserContact` + `cle` (LOT TACHES-1-BIS) → recopie les coordonnées d'un contact depuis la fiche
 *      d'aujourd'hui (« Mettre à jour »), datées et tracées.
 * 🔴 IL N'Y A PAS DE `DELETE`, ET C'EST LA RÈGLE D'ARNO : une tâche s'annule, elle ne se supprime jamais (la base
 * le refuse de toute façon — migration 346).
 *
 *    · `reessayerAgenda` (LOT TACHES-AGENDA) → « Réessayer » l'envoi vers l'agenda Google, tout de suite.
 *    · `changerDestinataire` + `inviteId` + `collaborateurId` (LOT GESTION-INVITATIONS-TACHES) → l'invité en attente
 *      laisse sa place : son lien cesse d'agir (« Cette invitation ne vous est plus destinée »), le nouveau reçoit la sienne.
 *    · `renvoyerInvitation` + `inviteId` (LOT 2) → un nouveau lien pour cet invité en attente, l'ancien cesse d'agir ;
 *      « Invitation renvoyée à … » ou l'erreur RÉELLE du mail ; au moins 2 minutes entre deux renvois au même invité.
 * 🔴 LOT TACHES-AGENDA — après chaque geste réussi, l'agenda est synchronisé (réglage actif seulement) ; un échec de
 * Google n'annule jamais le geste, il se dit (« Agenda : à resynchroniser »).
 * 🔒 `exigerCompteActif(…, 'gestion')`. Runtime Node (driver pg).
 */
export const runtime = 'nodejs';

const lireId = async (params: Promise<{ id: string }>): Promise<number | null> => {
  const n = Number((await params).id);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  if (!await tachesDisponibles()) return Response.json({ etat: 'sans_schema' });
  const id = await lireId(params);
  if (id === null) return Response.json({ erreur: 'Tâche inconnue.' }, { status: 400 });
  const d = await lireTache(id);
  // 🔴 Arno (19/11/2026, choix A) — une tâche annulée a DISPARU de l'interface : son détail non plus ne se montre (elle reste en base et au journal)
  if (d === null || d.tache.etat === 'annulee') return Response.json({ erreur: 'Tâche introuvable.' }, { status: 404 });
  return Response.json({ etat: 'ok', ...d }, { headers: { 'Cache-Control': 'private, no-store' } });
}

const MESSAGES: Record<string, string> = {
  faite: 'Tâche faite.', decaler: 'Tâche décalée.', modifier: 'Tâche modifiée.', annuler: 'Tâche annulée.',
  rouvrir: 'Tâche rouverte.', actualiserContact: 'Coordonnées mises à jour.', renvoyerDemande: 'Demande renvoyée.',
  ajouterPieces: 'Pièce(s) jointe(s) ajoutée(s).', retirerPiece: 'Pièce jointe retirée de la tâche (le fichier du Drive n’est pas touché).',
};

async function patchTache(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  if (!await tachesDisponibles()) {
    return Response.json({ erreur: 'Les tâches ne sont pas encore installées (migration 346).' }, { status: 503 });
  }
  const id = await lireId(params);
  if (id === null) return Response.json({ erreur: 'Tâche inconnue.' }, { status: 400 });
  const corps = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const geste = String(corps.geste ?? '');
  const auteur = await auteurDeLaRequete(request);
  // 🔴 Arno (10/11/2026) — le texte modifié des mails aux extérieurs : contrôlé AVANT le geste (refusé : rien n'est écrit, rien ne part).
  const rt = lireRetouchesExterieurs(corps);
  if (!rt.ok) return Response.json({ erreur: rt.motif }, { status: 400 });
  /* ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR CLIC pour les gestes qui ENVOIENT un mail (modifier, décaler, annuler, renvoyer la demande, renvoyer une
     invitation, changer le destinataire) : « gardée par la même garde d'idempotence que le composeur ». L'écran fabrique la clé à chaque clic et la
     renvoie telle quelle à chaque tentative de sa reprise (le serveur n'a pas répondu) ; ici elle est posée AVANT le geste (`gestion_geste_idempotent`,
     573) : une clé déjà reçue ne refait RIEN — ni écriture, ni mail — et rend la réponse de la première fois (`deja: true`). Sans clé (un écran d'avant,
     un geste sans mail : faite, rouvrir, pièces, coordonnées, agenda) : exactement le geste d'avant. */
  return routeAvecGesteIdempotent({ cle: cleGesteRecue(corps.cleIdempotence), action: `tache:${geste.slice(0, 40) || 'inconnu'}`, auteur },
    () => executerGeste(request, id, corps, geste, auteur, rt));
}

/** Le geste lui-même (écriture, puis mails et agenda), tel qu'il était avant la garde : appelé UNE fois par clé. */
async function executerGeste(request: Request, id: number, corps: Record<string, unknown>, geste: string, auteur: Awaited<ReturnType<typeof auteurDeLaRequete>>,
  rt: Extract<ReturnType<typeof lireRetouchesExterieurs>, { ok: true }>): Promise<Response> {
  const entier = (x: unknown): number | null => { const n = Number(x); return Number.isInteger(n) && n > 0 ? n : null; };
  if (geste === 'changerDestinataire') {
    const inviteId = entier(corps.inviteId);
    const collaborateurId = entier(corps.collaborateurId);
    if (inviteId === null) return Response.json({ erreur: 'Invité inconnu.' }, { status: 400 });
    if (collaborateurId === null) return Response.json({ erreur: 'Choisissez le nouveau destinataire.' }, { status: 400 });
    const r = await changerDestinataire(id, inviteId, collaborateurId, auteur);
    if (!r.ok) return Response.json({ erreur: r.motif }, { status: r.statut });
    const envois = await envoyerAuxInvites(request, r.demandes);
    const agenda = await synchroniserApresGeste(r.id);
    return Response.json({ etat: 'ok', id: r.id, collaborateurs: envois, exterieurs: [], message: `${r.message}${phraseInvitations(envois)}${agenda}` });
  }

  if (geste === 'renvoyerInvitation') {
    const inviteId = entier(corps.inviteId);
    if (inviteId === null) return Response.json({ erreur: 'Invité inconnu.' }, { status: 400 });
    const r = await renvoyerInvitation(id, inviteId, auteur);
    if (!r.ok) return Response.json({ erreur: r.motif }, { status: r.statut });
    const [envoi] = await envoyerAuxInvites(request, r.demandes);
    const agenda = await synchroniserApresGeste(r.id);
    const nouveauLien = ' Un nouveau lien a été créé ; l’ancien ne fonctionne plus.';
    const qui = envoi?.destinataire ?? '';
    if (envoi === undefined || envoi.etat === 'envoye') return Response.json({ etat: 'ok', id: r.id, collaborateurs: envoi ? [envoi] : [], exterieurs: [], message: `${r.message}${agenda}` });
    if (envoi.etat === 'factice') return Response.json({ etat: 'ok', id: r.id, collaborateurs: [envoi], exterieurs: [], message: `${r.message} (essai : rien n’est parti).${agenda}` });
    // 🔴 L'ERREUR RÉELLE : le lien est renouvelé, mais le mail n'est pas parti — on le dit, avec sa cause.
    const cause = envoi.etat === 'echec'
      ? (await erreurMailDemande(r.demandes[0].demandeId)) ?? 'échec de l’envoi'
      : mentionMail(envoi.etat) ?? envoi.etat;
    return Response.json({ erreur: `L’invitation à ${qui} n’est pas partie : ${cause.trim().replace(/\.$/, '')}.${nouveauLien}` }, { status: 502 });
  }

  let issue: IssueTache;
  // 🔴 Arno (19/11/2026, règles D et J) — décaler ou modifier : l'état AVANT (pour prévenir le collaborateur initial retiré par quelqu'un d'autre) ;
  //    un rendez-vous de préavis effectué ou annulé ne se modifie plus (une date passée reste modifiable ; les autres tâches restent libres)
  const modifieLeRdv = geste === 'decaler' || geste === 'modifier';
  const etatAvant = modifieLeRdv ? await etatDuRdv(id) : null;
  if (etatAvant !== null && (await tachesRdvPreavis([id])).has(id) && !rdvModifiable(etatAvant)) {
    return Response.json({ erreur: MOTIF_RDV_NON_MODIFIABLE, champ: 'jour' }, { status: 400 });
  }
  /* 🔴 Arno (10/11/2026) — la date d'AVANT le geste : un contact déjà invité ne reçoit un mail de modification que si elle change. */
  const ancien = geste === 'modifier' || geste === 'decaler' ? await momentDeLaTache(id).catch(() => null) : null;
  // 🔴 Arno (19/11/2026, choix A) — l'annulation : ce qu'était la tâche AVANT (qui avait accepté, le créneau), pour prévenir après
  const avantAnnulation = geste === 'annuler' ? await lireAvantAnnulation(id) : null;
  if (geste === 'faite') issue = await marquerFaite(id, auteur);
  else if (geste === 'annuler') issue = await annulerTache(id, auteur);
  else if (geste === 'rouvrir') issue = await rouvrirTache(id, auteur);
  else if (geste === 'renvoyerDemande') issue = await renvoyerDemande(id, auteur);
  else if (geste === 'reessayerAgenda') {
    const s = await reessayerSynchro(id);
    if (s.etat === 'desactive') return Response.json({ erreur: 'L’envoi vers l’agenda Google est désactivé dans les réglages.' }, { status: 409 });
    if (s.etat === 'introuvable') return Response.json({ erreur: 'Tâche introuvable.' }, { status: 404 });
    if (s.etat === 'sans_schema') return Response.json({ erreur: 'Agenda non installé (migration 350).' }, { status: 503 });
    if (s.etat === 'echec') return Response.json({ erreur: `Agenda : toujours à resynchroniser (${s.motif}). Nouvel essai automatique plus tard.` }, { status: 502 });
    return Response.json({ etat: 'ok', id, message: `Agenda resynchronisé.${phraseSynchro(s)}` });
  }
  else if (geste === 'ajouterPieces') {
    /* 🔴 LOT TACHES-PIECES-DRIVE — relues dans le Drive en LECTURE SEULE, puis seule la RÉFÉRENCE est gardée. */
    const ids = lireIdsDrive(corps.pieces) ?? [];
    if (ids.length === 0) return Response.json({ erreur: 'Aucune pièce choisie.', champ: 'pieces' }, { status: 400 });
    const jeton = await jetonPourRequete(request);
    if (jeton.etat !== 'ok') return Response.json({ erreur: jeton.motif, champ: 'pieces' }, { status: 400 });
    const r = await relirePieces(jeton.jeton, ids);
    if (!r.ok) return Response.json({ erreur: r.motif, champ: 'pieces' }, { status: 400 });
    issue = await ajouterPieces(id, r.valeur, auteur);
  } else if (geste === 'retirerPiece') {
    const driveId = typeof corps.driveId === 'string' ? corps.driveId.trim() : '';
    if (driveId === '') return Response.json({ erreur: 'Pièce inconnue.', champ: 'pieces' }, { status: 400 });
    issue = await retirerPiece(id, driveId, auteur);
  } else if (geste === 'actualiserContact') {
    const cle = typeof corps.cle === 'string' ? corps.cle.trim() : '';
    if (cle === '') return Response.json({ erreur: 'Contact inconnu.' }, { status: 400 });
    issue = await actualiserContact(id, cle, auteur);
  }
  else if (geste === 'decaler') {
    const raccourci = String(corps.raccourci ?? '');
    if (raccourci !== '') {
      if (!RACCOURCIS_DECALAGE.some((r) => r.cle === raccourci)) {
        return Response.json({ erreur: 'Décalage inconnu.' }, { status: 400 });
      }
      issue = await decalerTache(id, { raccourci: raccourci as RaccourciDecalage }, auteur);
    } else {
      const jour = String(corps.jour ?? '').trim();
      const heureBrute = typeof corps.heure === 'string' ? corps.heure.trim() : '';
      const heure = heureBrute === '' ? null : heureBrute;
      if (!estJourValide(jour)) return Response.json({ erreur: 'Indiquez une date valide.', champ: 'jour' }, { status: 400 });
      if (heure !== null && !estHeureValide(heure)) {
        return Response.json({ erreur: 'L’heure doit s’écrire HH:MM.', champ: 'heure' }, { status: 400 });
      }
      // 🔴 Arno (18/11/2026) — un rendez-vous de préavis : l'heure choisie tombe sur les minutes du réglage (les autres tâches restent libres)
      const refusMin = await refusMinutesTachePreavis(id, heure, 'dureeMinutes' in corps ? dureeValide(corps.dureeMinutes) : null);
      if (refusMin !== null) return Response.json({ erreur: refusMin, champ: 'heure' }, { status: 400 });
      /* 🔴 LOT DECALER-DUREE — la durée du rendez-vous, quand le panneau l'envoie (même règle que la fenêtre). */
      issue = await decalerTache(id, { jour, heure, ...('dureeMinutes' in corps ? { dureeMinutes: heure === null ? null : dureeValide(corps.dureeMinutes) } : {}) }, auteur);
    }
  } else if (geste === 'modifier') {
    const saisie = lireSaisie(corps);
    const refusSaisie = verifierSaisie(saisie);
    if (refusSaisie !== null) return Response.json({ erreur: refusSaisie.message, champ: refusSaisie.champ }, { status: 400 });
    // 🔴 Arno (18/11/2026) — un rendez-vous de préavis : l'heure modifiée tombe sur les minutes du réglage (les autres tâches restent libres)
    const refusMin = await refusMinutesTachePreavis(id, saisie.heure ?? null, saisie.dureeMinutes ?? null);
    if (refusMin !== null) return Response.json({ erreur: refusMin, champ: 'heure' }, { status: 400 });
    issue = await modifierTache(id, saisie, auteur);
  } else {
    return Response.json({ erreur: 'Geste inconnu.' }, { status: 400 });
  }
  if (!issue.ok) return Response.json({ erreur: issue.motif, champ: issue.champ ?? null }, { status: issue.statut });
  if (modifieLeRdv) await prevenirCollaborateurInitial(id, etatAvant, auteur);
  if (geste === 'annuler') {
    // les collaborateurs qui avaient accepté, puis les locataires qui avaient confirmé (rendez-vous de préavis) ; les contacts extérieurs invités
    // reçoivent l'annulation comme avant (leur .ics la retire de leur agenda) ; l'agenda Google des collaborateurs : la synchronisation la retire
    const collaborateurs = await prevenirAnnulation(id, avantAnnulation, auteur);
    const locataires = avantAnnulation === null ? [] : await prevenirLocatairesAnnulation(id, avantAnnulation, auteur);
    const exterieursA = await envoisAuxContacts(request, issue.id, null, auteur, { annulation: true, retouches: rt.retouches });
    const agendaA = await synchroniserApresGeste(issue.id);
    const echecs = collaborateurs.filter((c) => c.etat !== 'envoye').length + locataires.filter((l) => !l.envoye).length + exterieursA.filter((e) => !e.envoye).length;
    const prevenus = collaborateurs.filter((c) => c.etat === 'envoye').length + locataires.filter((l) => l.envoye).length + exterieursA.filter((e) => e.envoye).length;
    return Response.json({ etat: 'ok', id: issue.id, collaborateurs, exterieurs: exterieursA, locataires: locataires.map((l) => ({ ...l, cc: l.cc ?? [] })),
      message: `${phraseApresAnnulation({ titre: avantAnnulation?.titre ?? 'Tâche', prevenus, echecs })}${agendaA}` });
  }
  /* 🔴 LOT TACHES-ACCEPTATION — un geste qui a posé une demande en attente (renvoi, date/heure/personne changée) :
     son mail, préparé (et envoyé seulement si le réglage l'autorise). */
  /* 🔴 LOT GESTION-INVITATIONS-TACHES — plusieurs invités (migration 365) : un mail par invité en attente. */
  /* 🔴 Arno (10/11/2026) — création d'invités, modification, décalage : les contacts cochés reçoivent leur mail (contenu restreint). */
  /* 🔴 Arno (10/11/2026) — l'annulation : le mail et le .ics d'annulation aux SEULS contacts extérieurs déjà invités (plus haut, avec les autres
     mails d'annulation, 19/11/2026). */
  const exterieurs = geste === 'modifier' || geste === 'decaler' ? await envoisAuxContacts(request, issue.id, ancien, auteur, { retouches: rt.retouches }) : [];
  if (issue.demandes !== undefined) {
    const envois = await envoyerAuxInvites(request, issue.demandes);
    const agenda = await synchroniserApresGeste(issue.id);
    return Response.json({ etat: 'ok', id: issue.id, collaborateurs: envois, exterieurs, message: `${MESSAGES[geste]}${phraseInvitations(envois)}${agenda}` });
  }
  const sortie: { objet?: string } = {};
  const mail = await envoyerSiAutorise(request, issue.demande, sortie);
  const suite = issue.demande?.statut === 'en_attente'
    ? ` Nouvelle demande d’acceptation${mail && mentionMail(mail) ? ` — ${mentionMail(mail)}` : mail === 'envoye' ? ' envoyée par mail' : ''}.` : '';
  const agenda = await synchroniserApresGeste(issue.id);
  return Response.json({ etat: 'ok', id: issue.id, exterieurs,
    collaborateurs: mail === null ? [] : [{ destinataire: issue.demande?.destinataireLibelle ?? '', etat: mail, ...(sortie.objet ? { objet: sortie.objet } : {}) }], message: `${MESSAGES[geste]}${suite}${agenda}` });
}

/** 🔴🔴 Arno (14/11/2026, 473) — un geste sur la tâche d'un préavis de test : dans son PÉRIMÈTRE (mails et agenda du seul créateur du test). */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  const brut = (await ctx.params).id;
  const tacheId = /^\d{1,15}$/.test(brut) ? Number(brut) : null;
  return dansLePerimetreDuTest(request, () => patchTache(request, ctx), { tacheId });
}

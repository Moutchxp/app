import { dansLePerimetreDuTest } from '../../../../../../lib/location/perimetreRequete';
import 'server-only';
import { digicodesPourBien } from '../../../../../../lib/gestion/digicodesBienRepo';
import { gesteDeLAction, gesteDigicodeCopro, reponseGesteDigicode } from '../../../../../../lib/gestion/coproprieteEcritureRepo';
import { apercuChangement, planifierEtPrevenir } from '../../../../../../lib/gestion/digicodesEnvoiRepo';
import { lireRetouches, SORTES_MODIFIABLES_PREAVIS } from '../../../../../../lib/location/texteModifiable';
import { estGroupeEncart, lireEncartBien, modificationsEncart, modifierEncartBien } from '../../../../../../lib/location/encartBienRepo';
import { creerDossierDuBien, deplacerDossierDuBien, etatDriveDuBien } from '../../../../../../lib/gestion/arbreStatutDriveRepo';
import { exigerCompteActif } from '../../../../../../lib/admin/garde';
import { auteurDeLaRequete } from '../../../../../../lib/gestion/auteur';
import { enregistrerConditions } from '../../../../../../lib/gestion/honorairesGestionRepo';
import {
  ajouterAnnexe, enregistrerMandat, ficheBienLocation, ficheLocataireLocation, ficheProprietaireLocation, modifierBien, rattacherAnnexe,
} from '../../../../../../lib/location/locationRepo';
import { apercuArchivage, reactiverDansPortefeuille, sortirDuPortefeuille, type SujetPortefeuille } from '../../../../../../lib/location/portefeuilleRepo';
import { enregistrerEnGestion, modifierComplementsBien, syndicsConnus } from '../../../../../../lib/location/creationBienRepo';
import { detacherAnnexe } from '../../../../../../lib/location/entretienAnnexeRepo';
import { modifierConditionsEntree } from '../../../../../../lib/location/conditionsEntreeRepo';
import { resumeDuBien } from '../../../../../../lib/location/resumeBienRepo';
import { dossierDuBailDuLocataire, resumeBailDuLocataire } from '../../../../../../lib/location/resumeBailRepo';
import { creerBrancheBail } from '../../../../../../lib/location/brancheBailDriveRepo';
import { avecMail } from '../../../../../../lib/location/mailPortefeuilleRepo';
import { verifierOrigine } from '../../../../../../lib/location/archivage';
import { annulerPreavis, corrigerPreavis, lireChoix } from '../../../../../../lib/location/preavisRepo';
import { apercuMailsPreavis, enregistrerPreavisAvecMails } from '../../../../../../lib/location/mailsPreavisSortieRepo';
import { lireStatutBien, transitionsDuBien } from '../../../../../../lib/gestion/statutBienRepo';
import { transitionStatutAvecSuites } from '../../../../../../lib/gestion/statutBienSuites';
import { lireFicheEntiere, modifierFicheEntiere, versionDuBien } from '../../../../../../lib/location/ficheBienEntiereRepo';
import { requeteDepuisLaLocation } from '../../../../../../lib/gestion/contexteLocation';
import { avecTrace, ecranDemande, historiqueFiche, repereJournal } from '../../../../../../lib/gestion/traceJournal';
import { lireSessionCuration } from '../../../../../../lib/admin/sessionServeur';
import { lireDossierLocation, modifierDossierLocation } from '../../../../../../lib/location/dossierLocationRepo';
import { ECRAN_DOSSIER } from '../../../../../../lib/location/dossierLocation';
import { enregistrerFicheLocataire, lireFicheLocataireCartes } from '../../../../../../lib/location/ficheLocataireCartesRepo';
import { ECRAN_FICHE_LOCATAIRE } from '../../../../../../lib/location/ficheLocataireCartes';
import { enregistrerSuiviLocataire, gesteLigneCorrespondante, lireSuiviLocataire } from '../../../../../../lib/location/suiviLocataireRepo';
import { enregistrerConditionsFicheLocataire, lireConditionsFicheLocataire } from '../../../../../../lib/location/conditionsFicheLocataireRepo';
import { ECRAN_FICHE_LOCATAIRE_LOCATION } from '../../../../../../lib/location/suiviLocataire';
import { motifExclusiviteAdresse } from '../../../../../../lib/gestion/adresseCoproExclusivite';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic pour les gestes de cette route qui envoient un mail : la garde d'idempotence du composeur, étendue (573)
import { cleGesteRecue } from '../../../../../../lib/gestion/gesteIdempotent';
import { routeAvecGesteIdempotent } from '../../../../../../lib/gestion/gesteIdempotentRepo';

/**
 * /api/admin/gestion/annuaire/location — CE QUE LA TUILE LOCATION AVAIT AJOUTÉ AUX FICHES, SUR LA FICHE COMMUNE.
 *
 * 🔴 RÈGLE D'ARNO (17/10/2026) : « il ne doit exister QU'UN SEUL type de fiche propriétaire, locataire et bien : celles
 * du module Gestion, PARTAGÉES entre les tuiles Location et Gestion ». Les sections repliables de la fiche commune (N° de
 * mandat, « en gestion », informations complémentaires, annexes en arbre, loyer de départ et taux, sortie du
 * portefeuille) lisent et écrivent ICI — une route de la GESTION, gardée par `perm_gestion` comme toute la fiche, pour
 * qu'un compte « Gestion seule » ne tombe pas sur un refus. Mêmes fonctions du dépôt que la tuile Location.
 *
 * GET `?proprietaire=N` · `?lot=N` · `?locataire=N` · `?syndics=1` (syndics connus, pour le choix du syndic du bien) ·
 *   `?apercuArchivage=N&sujet=proprietaire|bien|locataire` (ce que la sortie fera : biens, locations en cours à clore…).
 * POST `{ action }` : numero-mandat · en-gestion · modifier-bien · complements-bien · ajouter-annexe · rattacher-annexe ·
 *   conditions-location · sortir (+ `confirmeOccupation` ; + `origine`, obligatoire pour un propriétaire) | reactiver (SORTIE DU PORTEFEUILLE : jamais un effacement) · detacher-annexe (Arno, 18/10/2026 :
 *   une marque « louable séparément » ; le lien parent n'est jamais touché). `numero-mandat` prend `sorte: 'transaction'`.
 * 🔴 AUCUNE SUPPRESSION n'est atteignable d'ici. ⚠️ (constaté le 17/12/2026) DES MAILS, si : la sortie / le retour d'un propriétaire ou d'un bien
 * (mail de portefeuille), le changement de digicode (`digicode-planifier-envoyer`), une transition de statut (`statut-bien`), « Modifier » la fiche
 * entière (statut ou annexe sortie), le préavis depuis la fiche commune — chacun gardé par une clé par clic depuis cette date (`gardeMail`).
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
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  const url = new URL(request.url);
  try {
    const p = identifiant(url.searchParams.get('proprietaire'));
    if (p !== null) return Response.json(await ficheProprietaireLocation(p), { headers: ENTETES });
    // Arno (21/10/2026, 403) — LE STATUT DU BIEN (en gestion / ancienne gestion / location seule), ses gestes, son journal.
    const st = identifiant(url.searchParams.get('statut'));
    if (st !== null) {
      const d = await lireStatutBien(st);
      return Response.json(d === null ? { etat: 'inconnu' } : { etat: 'ok', data: d }, { headers: ENTETES });
    }
    // Arno (21/10/2026) — L'ENCART DU BIEN MODIFIABLE : ses valeurs fraîches (une seule source), et ses modifications (Historique).
    // 🔴🔴 (« Digicodes unifiés », lot 4) les digicodes d'un bien : le composant unique de la fiche du bien ; `null` sans la 478. LECTURE SEULE.
    const dg = identifiant(url.searchParams.get('digicodesBien'));
    if (dg !== null) return Response.json({ etat: 'ok', data: await digicodesPourBien({ lotId: dg }) }, { headers: ENTETES });
    const enc = identifiant(url.searchParams.get('encart'));
    if (enc !== null) return Response.json(await lireEncartBien(enc), { headers: ENTETES });
    // Arno (23/10/2026) — LA FICHE ENTIÈRE pour le formulaire « Modifier » (valeurs, annexes, statut, empreinte), et sa seule
    // empreinte (la mise à jour automatique de la fiche ouverte, toutes les quelques secondes).
    // 🔴 Arno (24/10/2026, 417) — LA TRACE D'UNE FICHE (« Suivi du mois ») : son historique (qui, quand, champ, avant, après), la
    // dernière modification, et le REPÈRE du journal à l'ouverture (une modification postérieure fera refuser l'enregistrement).
    const tf = /^(lot|locataire):(\d{1,12})$/.exec(url.searchParams.get('traceFiche') ?? '');
    if (tf !== null) {
      const [repere, historique] = await Promise.all([repereJournal(), historiqueFiche(tf[1] as 'lot' | 'locataire', Number(tf[2]))]);
      // 🔴 (Arno, 26/11/2026) une restitution des 20 % figure dans l'historique du locataire, mais n'est pas une modification de sa fiche
      return Response.json({ etat: 'ok', data: { repere, historique, derniere: historique.find((h) => h.restitution === undefined) ?? null } }, { headers: ENTETES });
    }
    // 🔴 Arno (24/10/2026) — « DOSSIER DE LOCATION » : les 4 blocs de « Nouveau locataire », lus pour une ligne de suivi rattachée.
    const dl = identifiant(url.searchParams.get('dossierLocation'));
    if (dl !== null) return Response.json(await lireDossierLocation(dl), { headers: ENTETES });
    // 🔴 Arno (25/10/2026) — « Fiche locataire » du Suivi du mois : les cartes du bloc 1, en modification (le bail de la ligne).
    const flc = identifiant(url.searchParams.get('ficheLocataireCartes'));
    if (flc !== null) return Response.json(await lireFicheLocataireCartes(flc, identifiant(url.searchParams.get('bail'))), { headers: ENTETES });
    // 🔴 Arno (26/10/2026) — le bloc 4 « Suivi commercial » de la fiche locataire : la ligne du bail (ou son absence), les autres baux.
    // 🔴 Arno (20/11/2026) — les blocs 3 et 4 sur la fiche du locataire : le bail EN COURS, lu comme le Dossier de location.
    const cfl = identifiant(url.searchParams.get('conditionsFicheLocataire'));
    if (cfl !== null) return Response.json(await lireConditionsFicheLocataire(cfl), { headers: ENTETES });
    const sl = identifiant(url.searchParams.get('suiviLocataire'));
    if (sl !== null) {
      return Response.json(await lireSuiviLocataire(sl, { bailId: identifiant(url.searchParams.get('bail')), activiteId: identifiant(url.searchParams.get('activite')),
        nonRattache: url.searchParams.get('nonRattache') === '1' }), { headers: ENTETES });
    }
    const fe = identifiant(url.searchParams.get('ficheEntiere'));
    if (fe !== null) return Response.json(await lireFicheEntiere(fe), { headers: ENTETES });
    const vb = identifiant(url.searchParams.get('versionBien'));
    if (vb !== null) return Response.json(await versionDuBien(vb), { headers: ENTETES });
    const me = identifiant(url.searchParams.get('modifsEncart'));
    if (me !== null) return Response.json({ etat: 'ok', data: await modificationsEncart(me) }, { headers: ENTETES });
    // Arno (21/10/2026, 404) — l'état du dossier Drive du bien (à sa place, à créer, à déplacer) ; `null` sans la 404.
    const db5 = identifiant(url.searchParams.get('driveBien'));
    if (db5 !== null) return Response.json({ etat: 'ok', data: await etatDriveDuBien(db5) }, { headers: ENTETES });
    const tr = identifiant(url.searchParams.get('transitions'));
    if (tr !== null) return Response.json({ etat: 'ok', data: await transitionsDuBien(tr) }, { headers: ENTETES });
    // Arno (20/10/2026) — le RÉSUMÉ COMPLET de la fiche bien : les informations de la Location, lues à leur source (lecture seule).
    const r = identifiant(url.searchParams.get('resume'));
    if (r !== null) {
      const d = await resumeDuBien(r);
      return Response.json(d === null ? { etat: 'inconnu' } : { etat: 'ok', data: d }, { headers: ENTETES });
    }
    // Arno (20/10/2026) — le RÉSUMÉ DU BAIL de la fiche locataire (lecture seule, à la source par bail_id).
    // Arno (20/10/2026, 394) — le dossier Drive du bail d'un locataire, pour le bouton de l'en-tête de sa fiche.
    const db = identifiant(url.searchParams.get('dossierBail'));
    if (db !== null) return Response.json({ etat: 'ok', data: await dossierDuBailDuLocataire(db) }, { headers: ENTETES });
    const rb = identifiant(url.searchParams.get('resumeBail'));
    if (rb !== null) return Response.json({ etat: 'ok', data: await resumeBailDuLocataire(rb) }, { headers: ENTETES });
    const l = identifiant(url.searchParams.get('lot'));
    if (l !== null) return Response.json(await ficheBienLocation(l), { headers: ENTETES });
    const t = identifiant(url.searchParams.get('locataire'));
    if (t !== null) return Response.json(await ficheLocataireLocation(t), { headers: ENTETES });
    const a = identifiant(url.searchParams.get('apercuArchivage'));
    if (a !== null) {
      const s = url.searchParams.get('sujet');
      const ap = await apercuArchivage(s === 'locataire' || s === 'bien' ? s : 'proprietaire', a);
      return Response.json(ap === null ? { etat: 'inconnu' } : { etat: 'ok', data: ap }, { headers: ENTETES });
    }
    if (url.searchParams.get('syndics') !== null) return Response.json({ etat: 'ok', data: await syndicsConnus() }, { headers: ENTETES });
    return Response.json({ etat: 'refus', motif: 'Demande incomplète.' }, { status: 400, headers: ENTETES });
  } catch (e) {
    console.error('[api/admin/gestion/annuaire/location] lecture impossible', e);
    return Response.json({ etat: 'erreur', message: 'Lecture impossible : la base n’a pas répondu.' }, { status: 503 });
  }
}

async function postAnnuaireLocation(request: Request): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  const auteur = await auteurDeLaRequete(request);
  let corps: Record<string, unknown>;
  try {
    corps = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ etat: 'refus', motif: 'Demande illisible.' }, { status: 400, headers: ENTETES });
  }
  const id = identifiant(corps.id);
  const repondre = (x: unknown): Response => Response.json(x, { headers: ENTETES });
  const incomplet = (): Response => Response.json({ etat: 'refus', motif: 'Demande incomplète.' }, { status: 400, headers: ENTETES });
  /* ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR CLIC pour les gestes de cette route qui ENVOIENT un mail (sortie / retour du portefeuille, digicode, statut du
     bien, fiche entière, préavis) — « gardée par la même garde d'idempotence que le composeur ». Posée APRÈS les contrôles de la saisie, autour de
     l'écriture ET de ses mails (`gestion_geste_idempotent`, 573) : une clé déjà reçue ne refait RIEN et rend la réponse de la première fois
     (`deja: true`). Sans clé (un écran d'avant, un geste sans mail) : exactement le geste d'avant. */
  const actionNom = typeof corps.action === 'string' ? corps.action : 'inconnue';
  const gardeMail = (faire: () => Promise<Response>): Promise<Response> => routeAvecGesteIdempotent({ cle: cleGesteRecue(corps.cleIdempotence), action: `fiche:${actionNom}`, auteur }, faire);
  try {
    // 🔴 (« Digicodes unifiés », lot 4) « Corriger une erreur » / « Garder ce code » depuis la fiche du bien : la même fonction serveur que la fiche Copropriété
    if (corps.action === 'digicode-apercu-envoi') {
      const r = await apercuChangement(corps);
      return repondre(r.ok ? { etat: 'ok', data: r.data } : { etat: 'refus', motif: r.motif });
    }
    // 🔴🔴 (17/12/2026) le changement de digicode PRÉVIENT les locataires et les propriétaires : une clé par clic
    if (corps.action === 'digicode-planifier-envoyer') {
      return await gardeMail(async () => {
        const r = await planifierEtPrevenir(corps, auteur);
        return repondre(r.ok ? { etat: 'ok', data: r.data } : { etat: 'refus', motif: r.motif });
      });
    }
    const geste = gesteDeLAction(corps.action);
    if (geste !== null) return repondre(reponseGesteDigicode(await gesteDigicodeCopro(corps, geste, auteur, 'fiche_bien')));
    switch (corps.action) {
      case 'numero-mandat':
        if (id === null) return incomplet();
        return repondre(await enregistrerMandat(id, corps.numeroMandat, auteur, corps.sorte === 'transaction' ? 'transaction' : 'gestion'));
      case 'detacher-annexe':
        if (id === null) return incomplet();
        return repondre(await detacherAnnexe(id, corps.detacher === true, auteur));
      case 'en-gestion':
        if (id === null) return incomplet();
        return repondre(await enregistrerEnGestion(id, corps.enGestion, auteur));
      case 'modifier-bien':
        if (id === null) return incomplet();
        return repondre(await modifierBien(id, (corps.champs ?? {}) as Record<string, unknown>, auteur));
      case 'complements-bien':
        if (id === null) return incomplet();
        return repondre(await modifierComplementsBien(id, (corps.champs ?? {}) as Record<string, unknown>, auteur));
      case 'ajouter-annexe':
        if (id === null) return incomplet();
        return repondre(await ajouterAnnexe(id, (corps.champs ?? {}) as Record<string, unknown>, auteur));
      case 'rattacher-annexe': {
        const annexe = identifiant(corps.annexeId);
        if (id === null || annexe === null) return incomplet();
        return repondre(await rattacherAnnexe(id, annexe, auteur));
      }
      // Arno (21/10/2026, 403) — UNE TRANSITION DE STATUT du bien (date d'effet, motif et mandat facultatifs). Le mail de portefeuille
      // suit le statut : sortie de gestion → mail de sortie ; passage / retour en gestion → mail d'entrée (jamais bloquant).
      case 'statut-bien': {
        if (id === null) return incomplet();
        // Arno (21/10/2026, 404) — le dossier Drive du bien DÉPLACÉ entier vers l'arbre du nouveau statut ; un échec n'annule rien
        // (le statut reste enregistré) : la fiche dit « Dossier Drive à déplacer » et « Déplacer maintenant » rejoue. Le mécanisme
        // est commun au formulaire « Modifier » de la fiche entière (`statutBienSuites.ts`).
        const lotStatut = id;
        return await gardeMail(async () => repondre(await transitionStatutAvecSuites(lotStatut, { vers: corps.vers, effetLe: corps.effetLe, motif: corps.motif, mandat: corps.mandat, confirmeMandat: corps.confirmeMandat }, auteur,
          requeteDepuisLaLocation(request) ? 'Location' : 'Gestion')));
      }
      // Arno (23/10/2026) — « MODIFIER » LA FICHE ENTIÈRE (le formulaire « Nouveau bien » pré-rempli) : version contrôlée, puis les
      // MÊMES écritures que les gestes de la fiche (encart, annexes, statut et ses suites Drive / mail).
      // 🔴 Arno (24/10/2026) — « DOSSIER DE LOCATION » : la mise à jour (jamais une création), tracée (session, écran).
      case 'modifier-dossier-location': {
        if (id === null || corps.saisie === null || typeof corps.saisie !== 'object') return incomplet();
        const trace = { sessionId: (await lireSessionCuration(request)).jti, ecran: ECRAN_DOSSIER };
        const issue = await avecTrace(trace, () => modifierDossierLocation(id, corps.saisie as Record<string, unknown>, auteur));
        return Response.json(issue, { status: issue.etat === 'conflit' ? 409 : 200, headers: ENTETES });
      }
      case 'modifier-fiche-locataire': {
        if (id === null || corps.saisie === null || typeof corps.saisie !== 'object') return incomplet();
        const bail = typeof corps.bailId === 'number' && Number.isSafeInteger(corps.bailId) && corps.bailId > 0 ? corps.bailId : null;
        const trace = { sessionId: (await lireSessionCuration(request)).jti, ecran: ECRAN_FICHE_LOCATAIRE };
        // 🔴 Arno (25/10/2026) — le bloc 3 « Conditions d'entrée » (le Dossier de location de la ligne) dans le MÊME enregistrement.
        const d = corps.dossier !== null && typeof corps.dossier === 'object' ? corps.dossier as Record<string, unknown> : null;
        const activiteId = d !== null && typeof d.activiteId === 'number' && Number.isSafeInteger(d.activiteId) && d.activiteId > 0 ? d.activiteId : null;
        const dossier = activiteId !== null && d !== null && d.saisie !== null && typeof d.saisie === 'object' ? { activiteId, saisie: d.saisie as Record<string, unknown> } : null;
        const issue = await avecTrace(trace, () => enregistrerFicheLocataire(id, bail, corps.saisie, dossier, auteur));
        return Response.json(issue, { status: issue.etat === 'conflit' ? 409 : 200, headers: ENTETES });
      }
      // 🔴 Arno (20/11/2026) — les blocs 3 et 4 de la fiche du locataire (Location), un seul « Enregistrer » ; journal, AUCUN mail.
      case 'enregistrer-conditions-fiche-locataire': {
        if (id === null) return incomplet();
        const trace = { sessionId: (await lireSessionCuration(request)).jti, ecran: ECRAN_FICHE_LOCATAIRE_LOCATION };
        const issue = await avecTrace(trace, () => enregistrerConditionsFicheLocataire(id, corps, auteur));
        return Response.json(issue, { status: issue.etat === 'conflit' ? 409 : 200, headers: ENTETES });
      }
      // 🔴🔴 Arno (02/12/2026, 15h10) — le bloc 4 de la fiche locataire : « Rattacher à cette ligne » (seul le lien est posé) / « Ce n'est pas la même location »
      case 'rattacher-ligne-correspondante':
      case 'ecarter-ligne-correspondante': {
        if (id === null) return incomplet();
        const issue = await gesteLigneCorrespondante(id, corps, corps.action === 'rattacher-ligne-correspondante' ? 'rattacher' : 'ecarter', auteur);
        return Response.json(issue, { status: 200, headers: ENTETES });
      }
      // 🔴 Arno (26/10/2026) — le bloc 4 de la fiche locataire (Location) : la MÊME ligne de suivi mise à jour, ou créée rattachée au bail.
      case 'enregistrer-suivi-locataire': {
        if (id === null || corps.suivi === null || typeof corps.suivi !== 'object') return incomplet();
        const ecran = corps.ecran === ECRAN_FICHE_LOCATAIRE ? ECRAN_FICHE_LOCATAIRE : ECRAN_FICHE_LOCATAIRE_LOCATION;
        const trace = { sessionId: (await lireSessionCuration(request)).jti, ecran };
        const issue = await avecTrace(trace, () => enregistrerSuiviLocataire(id, corps, auteur));
        return Response.json(issue, { status: issue.etat === 'conflit' ? 409 : 200, headers: ENTETES });
      }
      case 'modifier-fiche-bien': {
        if (id === null || corps.saisie === null || typeof corps.saisie !== 'object') return incomplet();
        // 🔴 Arno (24/10/2026, 417) — depuis un écran tracé (« Suivi du mois ») : la session et l'écran au journal (une ligne par champ).
        const ecran = ecranDemande(corps.ecran);
        const trace = ecran === null ? null : { sessionId: (await lireSessionCuration(request)).jti, ecran };
        const lotFiche = id;
        // 🔴🔴 (17/12/2026) la fiche entière peut envoyer (statut changé, annexe sortie) : une clé par clic
        return await gardeMail(async () => repondre(await avecTrace(trace, () => modifierFicheEntiere(lotFiche, corps.saisie as Record<string, unknown>, auteur, requeteDepuisLaLocation(request) ? 'Location' : 'Gestion'))));
      }
      // Arno (21/10/2026) — UN GROUPE DE L'ENCART modifié sur place (après contre-validation), par les écritures de « Nouveau bien ».
      case 'modifier-encart': {
        if (id === null || !estGroupeEncart(corps.groupe) || corps.valeurs === null || typeof corps.valeurs !== 'object') return incomplet();
        return repondre(await modifierEncartBien(id, corps.groupe, corps.valeurs as Record<string, unknown>, auteur));
      }
      // Arno (21/10/2026, 404) — « Créer le dossier » / « Déplacer maintenant » : rejoue la création ou le déplacement (idempotents).
      case 'dossier-drive-bien': {
        if (id === null) return incomplet();
        const d = corps.geste === 'deplacer' ? await deplacerDossierDuBien(id, auteur.libelle) : await creerDossierDuBien(id, auteur.libelle);
        return repondre(d.ok ? { etat: 'ok', data: { driveId: d.driveId, geste: d.geste } } : { etat: 'refus', motif: d.motif });
      }
      // LE PRÉAVIS depuis la fiche commune (Arno, 18/10/2026) : les MÊMES fonctions que la tuile Location.
      // 🔴 Arno (05/11/2026) — les mails du préavis depuis la fiche commune aussi : LA porte commune (`enregistrerPreavisAvecMails`),
      //    après le MÊME aperçu (`apercu-preavis`) et le MÊME « Valider et envoyer » (`envoyerMails`) que la tuile Location.
      case 'enregistrer-preavis': {
        const occs = Array.isArray(corps.occupationIds) ? (corps.occupationIds as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 20) : [];
        // 🔴 Arno (10/11/2026) — le texte modifié dans le récapitulatif : parties modifiables seulement, sinon REFUS (rien n'est enregistré).
        const rt = lireRetouches(corps.retouches, SORTES_MODIFIABLES_PREAVIS);
        if (!rt.ok) return Response.json({ etat: 'refus', motif: rt.motif }, { status: 400, headers: ENTETES });
        return await gardeMail(async () => repondre(await enregistrerPreavisAvecMails({ occupationIds: occs, recuLe: corps.recuLe, choix: lireChoix(corps.choix), motif: corps.motif, retouches: rt.retouches },
          auteur, corps.envoyerMails === true, {}, corps.informerPartenaires !== false)));
      }
      case 'apercu-preavis': {
        const occs = Array.isArray(corps.occupationIds) ? (corps.occupationIds as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 20) : [];
        const rt = lireRetouches(corps.retouches, SORTES_MODIFIABLES_PREAVIS);
        if (!rt.ok) return Response.json({ etat: 'refus', motif: rt.motif }, { status: 400, headers: ENTETES });
        return repondre(await apercuMailsPreavis({ occupationIds: occs, recuLe: corps.recuLe, choix: lireChoix(corps.choix), retouches: rt.retouches }, auteur));
      }
      case 'corriger-preavis': {
        const pid = identifiant(corps.preavisId);
        if (pid === null) return incomplet();
        return repondre(await corrigerPreavis({ preavisId: pid, recuLe: corps.recuLe, choix: lireChoix(corps.choix), motif: corps.motif }, auteur));
      }
      case 'annuler-preavis': {
        const pid = identifiant(corps.preavisId);
        if (pid === null) return incomplet();
        return repondre(await annulerPreavis({ preavisId: pid }, auteur));
      }
      // Arno (20/10/2026) — « Conditions d'entrée » : « Modifier » ajoute une ligne au bail (migration 391, ajout seul).
      // Arno (20/10/2026, 394) — « Créer le dossier » : la branche « BAIL » du Drive, rejouée (idempotente).
      case 'creer-dossier-bail': {
        const bailId = identifiant(corps.bailId);
        if (bailId === null) return incomplet();
        const r = await creerBrancheBail(bailId, auteur.libelle);
        return repondre(r.ok ? { etat: 'ok', data: { driveId: r.driveId, nom: r.nom } } : { etat: 'refus', motif: r.motif });
      }
      case 'conditions-entree': {
        const occ = identifiant(corps.occupationId);
        if (occ === null) return incomplet();
        // Arno (20/10/2026, faille 8) : « Calculer les honoraires avec la surface actuelle » — refait au barème de la date d'entrée,
        // écrit seulement par cet « Enregistrer ».
        // 🔴 Arno (30/11/2026) — et « ancienne → nouvelle » confirmé pour les honoraires de la ligne du Suivi du bail.
        return repondre(await modifierConditionsEntree(occ, corps.conditions, auteur, corps.recalculerHonoraires === true, corps.remplacerSaisie === true,
          { confirmerHonorairesSuivi: corps.confirmerHonorairesSuivi === true }));
      }
      case 'conditions-location': {
        const occ = identifiant(corps.occupationId);
        if (occ === null) return incomplet();
        return repondre(await enregistrerConditions(occ, (corps.conditions ?? {}) as Record<string, unknown>, auteur));
      }
      case 'sortir':
      case 'reactiver': {
        const quoi = corps.sujet === 'proprietaire' || corps.sujet === 'locataire' || corps.sujet === 'bien' ? corps.sujet as SujetPortefeuille : null;
        if (quoi === null || id === null) return incomplet();
        // Arno (18/10/2026) : un mail de confirmation à chaque sortie / retour d'un propriétaire ou d'un bien (jamais bloquant).
        const ctx = { auteur, tuile: 'Gestion' as const };
        const idQuoi = id;
        return await gardeMail(async () => {
          if (corps.action === 'sortir') {
            const r = await sortirDuPortefeuille(quoi, idQuoi, auteur, { confirmeOccupation: corps.confirmeOccupation === true, origine: corps.origine });
            return repondre(await avecMail(r, quoi === 'locataire' || r.etat !== 'ok' ? null : {
              sens: 'sortie', proprietaireId: quoi === 'proprietaire' ? idQuoi : null, lotIds: r.data.lots ?? [],
              origine: quoi === 'proprietaire' ? verifierOrigine(corps.origine) : null }, ctx));
          }
          const r = await reactiverDansPortefeuille(quoi, idQuoi, auteur);
          return repondre(await avecMail(r, quoi === 'locataire' || r.etat !== 'ok' ? null : {
            sens: 'entree', reactivation: true, proprietaireId: quoi === 'proprietaire' ? idQuoi : null, lotIds: r.data.lots ?? [], origine: null }, ctx));
        });
      }
      default:
        return incomplet();
    }
  } catch (e) {
    // 🔴🔴 (décision d'Arno du 26/11/2026, 520) la base refuse une adresse déjà à une autre copropriété : le message clair, jamais une panne
    const exclusivite = motifExclusiviteAdresse(e);
    if (exclusivite !== null) return Response.json({ etat: 'refus', motif: exclusivite }, { status: 409, headers: ENTETES });
    console.error('[api/admin/gestion/annuaire/location] écriture impossible', e);
    return Response.json({ etat: 'erreur', message: 'Enregistrement impossible : la base n’a pas répondu. Rien n’a été modifié.' }, { status: 503 });
  }
}

/** 🔴🔴 Arno (14/11/2026, 473) — dans le PÉRIMÈTRE du préavis de test touché (mails au seul créateur) ; un test mêlé à de vrais biens : refus. */
export async function POST(request: Request): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  return dansLePerimetreDuTest(request, () => postAnnuaireLocation(request));
}

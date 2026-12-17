import { depsNonLusCibles } from '../../../../lib/gestion/lectureGmailReel';
import { lireDestinatairesDefaut } from '../../../../lib/location/mailNouvelleLocationRepo';
import { depotsDesOccupations, saisirMontantVingt } from '../../../../lib/location/montantVingtRepo';
import { enregistrerDateVingt } from '../../../../lib/location/vingtDatesRepo';
import { dansLePerimetreDuTest } from '../../../../lib/location/perimetreRequete';
import { propositionsRattachement, rattacherAdresse, refuserRattachement } from '../../../../lib/gestion/rattachementParcelleRepo';
import { messageEcritureImpossible } from '../../../../lib/location/erreurEcriture';
import 'server-only';
import { deposerVocal, dicterCompteRendu, transcrirePieceVocale } from '../../../../lib/location/vocauxCompteRenduRepo';
import { deposerPhotoCompteRendu, photosDuCorps } from '../../../../lib/location/photosCompteRenduRepo';
import { lireCompteRenduPrevisite } from '../../../../lib/location/compteRenduPrevisiteRepo';
import { ecrireBrouillon, effacerBrouillon, lireBrouillon } from '../../../../lib/location/brouillonCompteRenduRepo';
import { lireRetouches, SORTES_MODIFIABLES_PREAVIS, SORTES_MODIFIABLES_PREVISITE, SORTES_MODIFIABLES_SORTIE } from '../../../../lib/location/texteModifiable';
import { CLE_EDITION_CR_PROPRIETAIRE } from '../../../../lib/location/previsite';
import { arbreDisponible, creerDossierDuBien } from '../../../../lib/gestion/arbreStatutDriveRepo';
import { clientsEtBiens, lireFiltreStatut } from '../../../../lib/location/clientsBiensRepo';
import { exigerLocation } from '../../../../lib/location/garde';
import { exigerCompteActif } from '../../../../lib/admin/garde';
import { lireSuiviVingtPourcent, pastillesVingt } from '../../../../lib/location/vingtPourcentRepo';
import { lectureSuiviAnnuel, pieceDeConversationVue, pieceProposeeVue } from '../../../../lib/suivis/lectureSuivis';
import { lireSuiviEntretiens, pastilleEntretiens, piecesDeLaConversation, piecesProposeesFacture } from '../../../../lib/location/suiviEntretienRepo';
import { apercuRappels } from '../../../../lib/location/rappelEntretienRepo';
import { apercuAlertes } from '../../../../lib/location/alerteEntretienRepo';
import { lireInterrupteurDate } from '../../../../lib/location/alerteDateEntretienRepo';
import { passeAlerteVingt } from '../../../../lib/location/alerteVingtRepo';
import { annulerRestitution, enregistrerRestitution } from '../../../../lib/location/restitutionVingtRepo';
import { annulerPreavis, annulerPreavisGroupe, corrigerPreavis, corrigerPreavisGroupe, enregistrerEtatDesLieux, PREAVIS_GROUPE_MAX, lireChoix, preavisDuBail } from '../../../../lib/location/preavisRepo';
import { auteurDeLaRequete } from '../../../../lib/gestion/auteur';
import type { RepartitionCoordonnee } from '../../../../lib/gestion/annuaireEdition';
import { archiverPersonne, modifierPersonne, separerPersonne } from '../../../../lib/gestion/annuaireEditionRepo';
import { enregistrerConditions } from '../../../../lib/gestion/honorairesGestionRepo';
import {
  ajouterAnnexe, chercherDoublons, enregistrerMandat, ficheBienLocation,
  ficheLocataireLocation, ficheProprietaireLocation, listeBiens, listeLocataires, listeProprietaires, modifierBien,
  rattacherAnnexe,
} from '../../../../lib/location/locationRepo';
import {
  apercuArchivage, apercuSortieBiens, biensPourLocataire, biensPourSortie, sortirBiensDuPortefeuille, creerLocataireSurBien, creerLocatairesSurBien, ficheSyndicLocation, reactiverDansPortefeuille, rechercherPortefeuille,
  sortirDuPortefeuille, type CreationLocataire, type SujetPortefeuille,
} from '../../../../lib/location/portefeuilleRepo';
import {
  creerBienVerifie, creerProprietaires, creerProprietairesEtBien, enregistrerEnGestion, modifierComplementsBien, proprietairesParIds, rechercherProprietaires, syndicsConnus, type CartesProprietaires,
} from '../../../../lib/location/creationBienRepo';
import type { ContactSaisi } from '../../../../lib/location/contactsLocationRepo';
import { ajouterContactSyndic, syndicsPourAdresse, type NouveauContactSyndic, type SyndicDuBien } from '../../../../lib/location/syndicLocationRepo';
import { cartesDeProprietaires, personnesARattacher } from '../../../../lib/location/rattachementProprietairesRepo';
// 🔴🔴 (Arno, 13/12/2026) le comparatif « Ce propriétaire existe peut-être déjà » (copropriétaire non client de « Nouveau bien »)
import { fichesComparees } from '../../../../lib/location/doublonProprietaireRepo';
import { lireAgPourAdresse } from '../../../../lib/location/immeubleAgRepo';
import { nomAuteurAg, agDuBien, enregistrerPv } from '../../../../lib/location/agCoproprieteRepo';
import { lireDigicodeAdresse } from '../../../../lib/location/digicodeImmeubleRepo';
import { digicodesPourBien } from '../../../../lib/gestion/digicodesBienRepo';
import { gesteDeLAction, gesteDigicodeCopro, reponseGesteDigicode } from '../../../../lib/gestion/coproprieteEcritureRepo';
import { apercuChangement, planifierEtPrevenir } from '../../../../lib/gestion/digicodesEnvoiRepo';
import { mandatsDesProprietaires } from '../../../../lib/location/mandatBienRepo';
import { mandatParBienDisponible, mandatsDuMemeEnsemble } from '../../../../lib/location/mandatParBienRepo';
import { detacherAnnexe } from '../../../../lib/location/entretienAnnexeRepo';
import { avecMail, mailApresPremierLocataire } from '../../../../lib/location/mailPortefeuilleRepo';
import { verifierOrigine } from '../../../../lib/location/archivage';
import {
  annulerSortie, bauxDuLocataire, corrigerSortie, encartDuBail, enregistrerSortie, lireBail, notifierSortie, rechercherOccupants, rechercherSortiesEnregistrees,
} from '../../../../lib/location/sortieLocatairesRepo';
import { apercuEdls, confiablesEdls, deplacerEdls, planifierEdls, reattribuerEdls } from '../../../../lib/location/edlsRepo';
import { apercuLocatairesEdls, confirmerSansDemande, envoyerMailLocatairesEdls, validerRdvALaMain, versionRdv } from '../../../../lib/location/reponsesRdvRepo';
import { lireChoixLocataires, MOTIF_CHOIX_LOCATAIRES } from '../../../../lib/location/reponsesRdv';
import { refusMinutesRdv, refusPlageRdv } from '../../../../lib/location/minutesRdv';
import { etatDuRdv, prevenirCollaborateurInitial, tacheDuRdvPreavis } from '../../../../lib/gestion/modificationRdvRepo';
import { MOTIF_RDV_NON_MODIFIABLE, rdvModifiable } from '../../../../lib/gestion/modificationRdv';
import { envoyerLienCompteRenduMaintenant } from '../../../../lib/location/previsiteAuto';
import { minutesRdvAutorisees, plageRdvAutorisee } from '../../../../lib/location/minutesRdvRepo';
import { apercuValidationSortie, demandeValidationDuCorps, validerSortieEdls, agPourSortie } from '../../../../lib/location/validationSortieRepo';
import {
  apercuCompteRendu, apercuRdvPrevisite, apercuRefus, collegesPrevisite, deplacerPrevisite, destinatairesCompteRendu, envoyerCompteRendu, envoyerMailLocatairesPrevisite,
  envoyerRefus, programmerPrevisite, reaffecterPrevisite, texteRefusPropose,
} from '../../../../lib/location/previsiteRepo';
import { apercuMailsPreavis, apercuMailsSortie, destinatairesPourInfo, envoyerMailsSortie, enregistrerPreavisAvecMails, envoyerMailSortieAdhoc, logementDe, partenairesDeSortie } from '../../../../lib/location/mailsPreavisSortieRepo';
import { envoyerInvitationsCollegues, renvoyerInvitationsNonParties } from '../../../../lib/gestion/acceptationAutorisee';
import { relancerInvitation } from '../../../../lib/gestion/relanceInvitationRepo';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic pour les gestes qui envoient un mail de service : la garde d'idempotence du composeur, étendue (573)
import { cleGesteRecue } from '../../../../lib/gestion/gesteIdempotent';
import { routeAvecGesteIdempotent } from '../../../../lib/gestion/gesteIdempotentRepo';
import { MOTIF_RELANCE_SANS_DROIT, peutModifierRdvPreavis } from '../../../../lib/location/droitRdvPreavis';
import { enregistrerAnneeTf, historiqueTaxeFonciere, reglageAnneeTf, taxeFonciereDisponible } from '../../../../lib/location/taxeFonciereRepo';
import { synchroniserApresGeste } from '../../../../lib/gestion/agendaSynchroRepo';
import { avecPerimetreTest, perimetreCourant } from '../../../../lib/location/perimetreTest';
import { creerPreavisTest, perimetreDuGeste, supprimerPreavisTest } from '../../../../lib/location/preavisTestRepo';
import { planifierInvitationTest } from '../../../../lib/location/preavisTestInvitation';
import { exigerAdministrateur } from '../../../../lib/admin/garde';
import { lireSuiviPreavis, poserRelances } from '../../../../lib/location/suiviPreavisRepo';
import { ficheDuBienPourBail, refusSansRegroupement } from '../../../../lib/location/regroupementRepo';
import { planifierBail } from '../../../../lib/location/regroupement';
import { conditionsEntreeDisponible, schemaConditionsEntree } from '../../../../lib/location/conditionsEntreeRepo';
import { loyerConnuDuBien } from '../../../../lib/location/loyerEntreeRepo';
import { calculHonorairesDuBien } from '../../../../lib/location/honorairesProprietaireRepo';
import { ligneJournalEchec } from '../../../../lib/location/issueEnregistrement';
// 🔴 Arno (26/10/2026, 430) — le bien « rentré occupé » et le bail du locataire en place.
import { bauxEnPlace, marquerBailEnPlace, rentreOccupeDisponible, rentreOccupeDuBien } from '../../../../lib/location/rentreOccupeRepo';
import { tauxGestionParDefaut } from '../../../../lib/location/tauxGestionBienRepo';
import { motifExclusiviteAdresse } from '../../../../lib/gestion/adresseCoproExclusivite';

/**
 * /api/admin/location — LA PORTE DE LA TUILE LOCATION (correction d'Arno du 17/10/2026).
 *
 * 🔒 DROIT « Location » : `proxy.ts` refuse déjà sans lui ; `exigerLocation` le RELIT en base à chaque appel. Un
 * collaborateur qui n'a que la Location n'a pas besoin du droit Gestion : les écrans de la Location lisent et écrivent
 * les DONNÉES communes (personnes, biens, annexes, locations) par cette route-ci, avec les MÊMES fonctions du dépôt que
 * la Gestion — une modification d'un côté se voit de l'autre. Le courrier de la Gestion, lui, n'est jamais servi ici.
 *
 * GET : `?q=` recherche de l'accueil (personnes et syndics par nom / téléphone / e-mail ; biens du portefeuille par leur
 *       adresse) · `?liste=proprietaires|locataires|biens&page=&filtre=&anciens=1` · `?proprietaire=N` · `?locataire=N` ·
 *       `?clients=1&q=&statut=&page=` (« Clients et biens », 403) ·
 *       `?lot=N` · `?syndic=N` · `?biensPourLocataire=texte` · `?telephone=&email=` (dédoublonnage à la saisie ; plusieurs
 *       valeurs possibles) · `?proprietairesRecherche=texte` · `?proprietairesIds=1,2` · `?syndics=1` · `?personnesLiees=N` (« Qui
 *       rattacher à ce bien ? ») · `?cartesProprietaires=1,2` · `?comparatifProprietaires=1,2` (le comparatif d'un doublon, « Nouveau bien ») · `?agPourAdresse=texte` (dernière AG connue de l'immeuble) ·
 *       `?apercuArchivage=N&sujet=proprietaire|bien|locataire` (ce que l'archivage fera) · `?proprietairesArchivage=texte` (recherche
 *       limitée aux propriétaires, adresse de leurs biens comprise) · `?biensPourSortie=N` · `?apercuSortieBiens=N&lots=1,2`.
 * POST `{ action }` : modifier | archiver | restaurer | separer (une personne) · numero-mandat · modifier-bien ·
 *       ajouter-annexe · rattacher-annexe · creer (propriétaire + bien + annexes) · creer-locataire · conditions-location ·
 *       sortir (+ `confirmeOccupation` si une location est en cours ; + `origine` pour un propriétaire, obligatoire) | reactiver (SORTIE DU PORTEFEUILLE : jamais un effacement) · creer-proprietaires (cartes) · creer-bien (avec les contacts du propriétaire) · creer-locataires
 *       (cartes clients + contacts du locataire) · complements-bien
 *       (formulaire complet) · ajouter-contact-syndic (annuaire du syndic de la Gestion) · detacher-annexe (marque, lien gardé) ·
 *       sortir-biens (`proprietaireId`, `lotIds`, `origine` obligatoire, `confirmeOccupation` — tous ses biens ⇒ archivage du propriétaire).
 * SORTIE D'UN OU PLUSIEURS LOCATAIRES (Arno, 19/10/2026) — GET `?occupants=texte` (les seuls occupants en place) · `?sortiesEnregistrees=texte` (Arno, 20/11/2026) · `?bail=N`
 *       (le bail d'une occupation) · `?encartBail=N` (l'encart « Le logement » de l'écran de sortie) · `?bauxLocataire=N` ; POST `sortie-locataires` (`occupationId`, `sortants`, `date` ; + mail de
 *       confirmation, jamais bloquant) · `corriger-sortie-locataires` (`occupationIds`, `date`) · `annuler-sortie-locataires` (`occupationIds`).
 * MAILS AUTOMATIQUES DU PRÉAVIS ET DE LA SORTIE (Arno, 05/11/2026) — POST `apercu-preavis` (`occupationIds`, `recuLe`, `choix` : les
 *       mails, en lecture, rien ne part) · `enregistrer-preavis` + `envoyerMails: true` (le préavis, PUIS l'accusé aux locataires et
 *       l'information ADHOC) · `sortie-locataires` (après le compte rendu, l'information ADHOC — bien en gestion seulement).
 * 🔴 AUCUNE SUPPRESSION n'est atteignable d'ici.
 */
export const runtime = 'nodejs';

/** Le refus d'une validation de sortie par un compte sans la tuile Gestion (décision d'Arno du 18/10/2026). */
const MOTIF_SORTIE_GESTION = 'La sortie est validée par un utilisateur de la Gestion.';
/**
 * ══ 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 5) — LES LECTURES DE « PARAMÈTRES LOCATION › SUIVIS » SONT RÉSERVÉES AUX ADMINISTRATEURS ═══
 * Le pendant, en LECTURE, du commit `cb664101` (qui a réservé les gestes d'écriture) : la page Paramètres et sa roue n'existent que pour un
 * administrateur, mais ces lectures étaient servies au seul droit Location. Un collaborateur pouvait donc, en appelant la route, lire ce que
 * son écran ne lui montre jamais : les réglages complets d'un suivi, les mails qui partiraient au prochain passage (destinataires, textes),
 * les journaux des envois et des réglages, les modèles et leurs versions, la configuration des catégories.
 * Sept lectures : `reglagesSuivi` (SANS `leger`), `rappelsEntretien`, `alertesEntretien`, `alertesDateEntretien`, `modelesSuivi`,
 * `categoriesSuivi`, `apercuSuivi`. RESTENT au droit Location, parce que des écrans de travail les lisent : `bibliothequeSuivi` (la fenêtre
 * d'écriture d'un mail), `reglagesSuivi…&leger=1` (la périodicité proposée par le formulaire du bien), `alerteVingtEssai`. Rôle relu en base.
 */
const MOTIF_PARAMETRES = 'Paramètres Location : réservé aux administrateurs.';
const refusParametres = async (request: Request): Promise<Response | null> =>
  ('refus' in (await exigerAdministrateur(request)) ? Response.json({ etat: 'refus', motif: MOTIF_PARAMETRES }, { status: 403, headers: ENTETES }) : null);

const ENTETES = { 'Cache-Control': 'private, no-store' } as const;

/** Une liste d'identifiants reçue de l'écran (au plus 20). */
const idsOccupations = (brut: unknown): number[] =>
  (Array.isArray(brut) ? brut : []).map(identifiant).filter((x): x is number => x !== null).slice(0, 20);
const texte = (x: unknown): string => (typeof x === 'string' ? x.trim() : '');
/** 🔴 Arno (15/11/2026) — la présence à la pré-visite : TOUJOURS transmise au compte rendu (vide : refusé — au moins une personne). */
const presencesDuCorps = (brut: unknown): { occupations: number[]; personnes: unknown[]; absence: boolean } => {
  const o = (brut ?? {}) as { occupations?: unknown; personnes?: unknown; absence?: unknown };
  return { occupations: idsOccupations(o.occupations), personnes: Array.isArray(o.personnes) ? o.personnes.slice(0, 11) : [], absence: o.absence === true };
};
/** 🔴 (16/11/2026) les adresses de propriétaires cochées (`null` : envoi aux propriétaires désactivé) — relues sur la fiche par le serveur. */
const proprietairesDuCorps = (brut: unknown): { adresses: { proprietaireId: number; email: string }[] } | null => {
  if (brut === null || brut === undefined || typeof brut !== 'object') return null;
  const a = (brut as { adresses?: unknown }).adresses;
  return { adresses: (Array.isArray(a) ? a : []).slice(0, 40).flatMap((x) => {
    const o = (x ?? {}) as { proprietaireId?: unknown; email?: unknown };
    const id = identifiant(o.proprietaireId);
    return id !== null && typeof o.email === 'string' && o.email.trim() !== '' ? [{ proprietaireId: id, email: o.email.trim().slice(0, 320) }] : [];
  }) };
};
/** 🔴 Arno (15/11/2026) — les prises vocales d'un compte rendu (40 au plus, `VOCAUX_MAX`). */
const idsPrises = (brut: unknown): number[] =>
  (Array.isArray(brut) ? brut : []).map(identifiant).filter((x): x is number => x !== null).slice(0, 40);

function identifiant(brut: unknown): number | null {
  const s = typeof brut === 'number' ? String(brut) : typeof brut === 'string' ? brut : '';
  if (!/^[1-9]\d{0,15}$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * Arno (21/10/2026, 404) — APRÈS un « Nouveau bien » réussi : son dossier Drive, dans l'arbre de son statut. Jamais bloquant : un
 * échec est rendu dans `drive` (la fiche dit alors « Dossier Drive à créer ») ; sans la 404, rien n'est tenté ni dit.
 */
async function avecDossierDrive<T extends { etat: string }>(issue: T, lotId: number | null, auteur: string): Promise<T & { drive?: { ok: boolean; motif: string | null } }> {
  if (issue.etat !== 'ok' || lotId === null || !(await arbreDisponible().catch(() => false))) return issue;
  try {
    const d = await creerDossierDuBien(lotId, auteur);
    return { ...issue, drive: d.ok ? { ok: true, motif: null } : { ok: false, motif: d.motif } };
  } catch (e) {
    console.error('[location] dossier Drive du bien non créé', (e as Error)?.message);
    return { ...issue, drive: { ok: false, motif: 'Le Drive n’a pas répondu.' } };
  }
}

export async function GET(request: Request): Promise<Response> {
  const garde = await exigerLocation(request);
  if ('refus' in garde) return garde.refus;
  const url = new URL(request.url);
  const p = (k: string): string | null => url.searchParams.get(k);
  try {
    const idProp = identifiant(p('proprietaire'));
    if (idProp !== null) return Response.json(await ficheProprietaireLocation(idProp), { headers: ENTETES });
    // 🔴 Arno (23/11/2026) — « 20 % à restituer » : les locataires sortis avec 20 % retenus, l'AGO qui compte, la limite, les dates manquantes (LECTURE SEULE).
    // 🔴 Arno (24/11/2026) — le MODE ESSAI de l'alerte du lundi : le mail tel qu'il partirait, RIEN n'est envoyé ni écrit
    if (p('alerteVingtEssai') !== null) return Response.json({ etat: 'ok', data: await passeAlerteVingt({ essai: true }) }, { headers: ENTETES });
    // 🔴 (Arno, 05/12/2026, audit de la lenteur) les pastilles du raccourci : les mêmes compteurs, sans la lecture Gmail des non-lus (0,5 à 0,9 s)
    if (p('pastillesVingt') !== null) return Response.json({ etat: 'ok', data: await pastillesVingt() }, { headers: ENTETES });
    if (p('vingtPourcent') !== null) return Response.json({ etat: 'ok', data: await lireSuiviVingtPourcent() }, { headers: ENTETES });
    // 🔴 Arno (01/12/2026, 11h34) — « Entretiens » : le suivi, et les pièces jointes proposables comme facture (LECTURE SEULE)
    // 🔴 (01/12/2026, 13h00) la pastille du bouton « Entretiens », calculée par le serveur (Date à renseigner + Dépassé + Alerte)
    // 🔴🔴 (Arno, 01/12/2026, 21h28) les suivis annuels de justificatif (assurance locataire, PNO, taxe foncière) : la porte commune des deux routes
    // 🔴 (06/12/2026) l'aperçu de Paramètres (`apercuSuivi`) : administrateurs — les autres lectures de la porte commune restent au droit Location
    if (p('apercuSuivi') !== null) { const r = await refusParametres(request); if (r !== null) return r; }
    { const sa = await lectureSuiviAnnuel(p, depsNonLusCibles); if (sa !== undefined) return Response.json({ etat: 'ok', data: sa.data }, { headers: ENTETES }); }
    if (p('pastilleEntretiens') !== null) return Response.json({ etat: 'ok', data: await pastilleEntretiens() }, { headers: ENTETES });
    if (p('suiviEntretiens') !== null) return Response.json({ etat: 'ok', data: await lireSuiviEntretiens({ depsNonLus: depsNonLusCibles() }) }, { headers: ENTETES });
    // 🔴 (lot E3) « Rappels d'entretien » (réglages) : l'interrupteur, les mails qui partiraient au prochain passage, le journal des passages (LECTURE SEULE)
    // 🔴 (06/12/2026) les trois lectures de Paramètres qui suivent : administrateurs (cf. `refusParametres`)
    if (p('rappelsEntretien') !== null || p('alertesEntretien') !== null || p('alertesDateEntretien') !== null) { const r = await refusParametres(request); if (r !== null) return r; }
    if (p('rappelsEntretien') !== null) return Response.json({ etat: 'ok', data: await apercuRappels() }, { headers: ENTETES });
    // 🔴 (lot F1) « Alertes au service gestion » : l'interrupteur, les alertes qui partiraient au prochain passage, le journal (LECTURE SEULE)
    if (p('alertesEntretien') !== null) return Response.json({ etat: 'ok', data: await apercuAlertes() }, { headers: ENTETES });
    // 🔴 (Arno, 01/12/2026, 18h04) « Alertes internes : date d'entretien à renseigner » : l'interrupteur et son journal
    if (p('alertesDateEntretien') !== null) return Response.json({ etat: 'ok', data: await lireInterrupteurDate() }, { headers: ENTETES });
    // 🔴🔴 (Arno, 03/12/2026) les modèles de mail d'un suivi : la carte (badges, gabarits, aperçu sur un cas réel, versions) ; la bibliothèque seule (la fenêtre
    //    d'écriture des lignes : modèles modifiés, ajoutés, supprimés) — LECTURE SEULE
    if (p('modelesSuivi') !== null || p('bibliothequeSuivi') !== null) {
      // 🔴 (06/12/2026) la CARTE des modèles (Paramètres) : administrateurs ; la bibliothèque seule (fenêtre d'écriture d'un mail) reste au droit Location
      if (p('modelesSuivi') !== null) { const r = await refusParametres(request); if (r !== null) return r; }
      const { estSuiviReglable } = await import('../../../../lib/suivis/reglagesSuivis');
      const { lireBibliotheque, modelesDeLaCarte } = await import('../../../../lib/suivis/modelesMailRepo');
      const c = p('modelesSuivi') ?? p('bibliothequeSuivi');
      if (!estSuiviReglable(c)) return Response.json({ etat: 'refus', motif: 'Suivi inconnu.' }, { status: 400, headers: ENTETES });
      return Response.json({ etat: 'ok', data: p('modelesSuivi') !== null ? await modelesDeLaCarte(c) : await lireBibliotheque(c) }, { headers: ENTETES });
    }
    // 🔴🔴 (Arno, 03/12/2026) Paramètres Location › Suivis › « Catégories et périodes » : la configuration en vigueur, celle d'origine, l'historique, et les
    //    positions des VRAIES lignes (l'aperçu chiffré du brouillon se calcule dessus, par la même fonction que le classement) — LECTURE SEULE
    if (p('categoriesSuivi') !== null) {
      { const r = await refusParametres(request); if (r !== null) return r; } // 🔴 (06/12/2026) Paramètres : administrateurs
      const { SUIVIS_CATEGORIES, configDeDepart } = await import('../../../../lib/suivis/categoriesSuivi');
      const { lireCategories, versionsCategories } = await import('../../../../lib/suivis/categoriesSuiviRepo');
      const { positionsDesLignes } = await import('../../../../lib/suivis/positionsSuiviRepo');
      const { seuilAJour } = await import('../../../../lib/suivis/positionsSuivi');
      const c = p('categoriesSuivi') as never;
      if (!SUIVIS_CATEGORIES.includes(c)) return Response.json({ etat: 'refus', motif: 'Suivi inconnu.' }, { status: 400, headers: ENTETES });
      const tf = c === 'taxe_fonciere' ? await (await import('../../../../lib/suivis/reglagesSuivisRepo')).lireReglagesSuivi('taxe_fonciere') : null;
      const fenetre = tf?.joursFenetre ?? undefined;
      const [lu, versions, pos] = await Promise.all([lireCategories(c, fenetre), versionsCategories(c), positionsDesLignes(c)]);
      return Response.json({ etat: 'ok', data: { ...lu, origine: configDeDepart(c, fenetre), versions, positions: pos.positions, aujourdhui: pos.aujourdhui,
        seuilAJour: seuilAJour(c), echeanceMoisJour: tf?.echeanceMoisJour ?? null } }, { headers: ENTETES });
    }
    // 🔴🔴 (Arno, 03/12/2026) Paramètres Location › Suivis : les réglages d'un suivi, les relances qui partiraient, le journal des envois et des réglages (LECTURE SEULE)
    if (p('reglagesSuivi') !== null) {
      const { lireReglagesSuivi, journalDesReglages, derniersEnvois, reglagesDisponibles } = await import('../../../../lib/suivis/reglagesSuivisRepo');
      const { estSuiviReglable, reglagesParDefaut, MODELES_RELANCABLES, libelleModeleReglage } = await import('../../../../lib/suivis/reglagesSuivis');
      const { apercuRelances } = await import('../../../../lib/suivis/relancesSuivisRepo');
      const c = p('reglagesSuivi');
      if (!estSuiviReglable(c)) return Response.json({ etat: 'refus', motif: 'Suivi inconnu.' }, { status: 400, headers: ENTETES });
      // la lecture LÉGÈRE (la périodicité proposée par le formulaire du bien) : les réglages seuls
      if (p('leger') !== null) return Response.json({ etat: 'ok', data: { reglages: await lireReglagesSuivi(c) } }, { headers: ENTETES });
      // 🔴 (06/12/2026) la lecture COMPLÈTE (réglages, relances qui partiraient, derniers envois, journal) est celle de Paramètres : administrateurs
      { const r = await refusParametres(request); if (r !== null) return r; }
      // 🔴 (03/12/2026) le menu VIVANT du suivi : ses modèles supprimés retirés, ses modèles ajoutés compris
      const biblio = await (await import('../../../../lib/suivis/modelesMailRepo')).lireBibliotheque(c);
      const { menuDuSuivi } = await import('../../../../lib/suivis/reglagesSuivis');
      // 🔴 (03/12/2026) + le destinataire et la catégorie de chaque modèle (le code couleur des menus)
      const { profilDuModele } = await import('../../../../lib/suivis/modelesMail');
      const { cleModeleReglage, pourDuSuivi } = await import('../../../../lib/suivis/reglagesSuivis');
      const modeles = (l: readonly string[]) => l.map((m) => ({ cle: m, libelle: libelleModeleReglage(c, m, biblio), ...(profilDuModele(c, cleModeleReglage(c, m, pourDuSuivi(c)), biblio) ?? {}) }));
      return Response.json({ etat: 'ok', data: {
        disponible: await reglagesDisponibles(), reglages: await lireReglagesSuivi(c), defauts: reglagesParDefaut(c),
        menu: modeles(menuDuSuivi(c, biblio)), relancables: modeles(MODELES_RELANCABLES[c]),
        relances: await apercuRelances(c), envois: await derniersEnvois(c), journal: await journalDesReglages(c),
        // 🔴🔴 (Arno, 04/12/2026) la frise ENREGISTRÉE : les relances sont rangées dans ses catégories
        categories: await (async () => { const rg = await lireReglagesSuivi(c);
          return (await (await import('../../../../lib/suivis/categoriesSuiviRepo')).lireCategories(c, rg.joursFenetre ?? undefined)).config; })(),
        // 🔴🔴 (Arno, 04/12/2026) les chaînes d'escalade : par destinataire, les modèles permis de chaque côté de la date (libellés du destinataire)
        permisChaines: await (async () => {
          const { destinatairesReelsDuSuivi } = await import('../../../../lib/suivis/chainesRelances');
          const { modelesPermisChaine, libelleEtape, relancesDuSuivi } = await import('../../../../lib/suivis/reglagesSuivis');
          const lib = (m: string, pour: 'locataire' | 'proprietaire') => ({ cle: m, libelle: libelleEtape(c, m, pour, biblio) });
          // 🔴🔴 (04/12/2026) + les modèles de RELANCE de la bibliothèque, dans l'ordre (la chaîne = la bibliothèque, réalignée à l'écran si le premier mail change)
          return destinatairesReelsDuSuivi(c).map((pour) => { const x = modelesPermisChaine(c, pour, biblio);
            return { pour, avant: x.avant.map((m) => lib(m, pour)), apres: x.apres.map((m) => lib(m, pour)), relances: relancesDuSuivi(c, pour, '', biblio) }; });
        })(),
      } }, { headers: ENTETES });
    }
    // 🔴 (Arno, 01/12/2026, 20h23) « Justificatif reçu » : les pièces de TOUTE la conversation de la ligne
    const lotConv = identifiant(p('piecesConversation')); const ligneConv = p('ligne') ?? '';
    // 🔴 (06/12/2026, F5) seulement ce que la fenêtre affiche de chaque pièce (`pieceDeConversationVue`, `pieceProposeeVue`)
    if (lotConv !== null && /^\d+-p?\d+$/.test(ligneConv)) return Response.json({ etat: 'ok', data: (await piecesDeLaConversation(lotConv, ligneConv)).map(pieceDeConversationVue) }, { headers: ENTETES });
    const lotPieces = identifiant(p('piecesEntretien'));
    if (lotPieces !== null) return Response.json({ etat: 'ok', data: (await piecesProposeesFacture(lotPieces)).map(pieceProposeeVue) }, { headers: ENTETES });
    // Sortie d'un ou plusieurs locataires (Arno, 19/10/2026) — LECTURE SEULE.
    // 🔴 Arno (20/11/2026, option B) — la page « Supprimer un/des locataire(s) » retrouve aussi les sorties déjà enregistrées.
    if (p('sortiesEnregistrees') !== null) {
      return Response.json({ etat: 'ok', data: await rechercherSortiesEnregistrees((p('sortiesEnregistrees') ?? '').slice(0, 200)) }, { headers: ENTETES });
    }
    if (p('occupants') !== null) {
      return Response.json({ etat: 'ok', data: await rechercherOccupants((p('occupants') ?? '').slice(0, 200)) }, { headers: ENTETES });
    }
    const idBail = identifiant(p('bail'));
    if (idBail !== null) {
      const b = await lireBail(idBail);
      return Response.json(b === null ? { etat: 'inconnu' } : { etat: 'ok', data: b }, { headers: ENTETES });
    }
    // Le bloc « Locataires en préavis » de l'accueil (Arno, 18/10/2026) — LECTURE SEULE.
    // 🔴 Arno (10/11/2026, 464) — avec le statut de pré-visite de chaque ligne (sans la 464 : les lignes telles quelles).
    // 🔴 Arno (14/11/2026, 473) — + les préavis de TEST de la personne connectée (badge « TEST »), jamais ceux des autres.
    // 🔴 Arno (18/11/2026, 2e lot) — l'empreinte des rendez-vous (réponses des locataires et des collègues) : l'écran ne relit que si elle change.
    if (p('rdvVersion') !== null) return Response.json({ etat: 'ok', data: { version: await versionRdv() } }, { headers: ENTETES });
    if (p('preavisEnCours') !== null) {
      // 🔴🔴 Arno (05/12/2026) — UN SEUL état du suivi des préavis : la MÊME lecture que la Gestion (`lireSuiviPreavis`) ; préavis de TEST de la personne
      // connectée compris, réponses des locataires (495), minutes / plage / durées des rendez-vous, le droit de créer un préavis de test.
      const moi = await auteurDeLaRequete(request);
      const suivi = { etat: 'ok', data: await lireSuiviPreavis({ visiteurId: moi.id, administrateur: !('refus' in (await exigerAdministrateur(request))) }) };
      // 🔴🔴 Arno (06/12/2026) — « Relancer l'invitation » : de quoi relancer n'est rendu qu'à qui peut MODIFIER ces rendez-vous (droit relu en base)
      if (await peutModifierRdvPreavis(request)) await poserRelances(suivi.data.lignes);
      return Response.json(suivi, { headers: ENTETES });
    }
    // 🔴🔴 Arno (04/12/2026, 552) — la taxe foncière d'un bien : son historique (une ligne par année) et les trois dates réglables — LECTURE SEULE.
    if (p('taxeFonciere') !== null) {
      const lotTf = identifiant(p('taxeFonciere'));
      return Response.json({ etat: 'ok', data: { disponible: await taxeFonciereDisponible(), historique: lotTf === null ? [] : await historiqueTaxeFonciere(lotTf), reglage: await reglageAnneeTf() } }, { headers: ENTETES });
    }
    // 🔴 Arno (10/11/2026) — les collègues destinataires d'une pré-visite (accès Gestion et/ou Location, Workspace ; moi en tête) — LECTURE SEULE.
    if (p('previsiteCollegues') !== null) {
      // 🔴 Arno (19/11/2026) — + « moi » : le récapitulatif d'un changement de collaborateur dit « Vous prenez en charge ce rendez-vous. »
      const moiP = (await auteurDeLaRequete(request)).id;
      return Response.json({ etat: 'ok', data: (await collegesPrevisite(moiP)).map((c) => ({ ...c, moi: moiP !== null && Number(c.id) === Number(moiP) })) }, { headers: ENTETES });
    }
    // 🔴 Arno (10/11/2026) — le texte prérempli du refus / de l'absence de pré-visite — LECTURE SEULE.
    if (p('previsiteRefus') !== null) {
      const ids = (p('previsiteRefus') ?? '').split(',').map(identifiant).filter((x): x is number => x !== null).slice(0, 20);
      return Response.json(ids.length === 0 ? { etat: 'inconnu' } : await texteRefusPropose(ids, await auteurDeLaRequete(request)), { headers: ENTETES });
    }
    // 🔴 Arno (13/11/2026) — « Voir le compte rendu » de la pré-visite : texte, pièces, envois par destinataire (noms, jamais d'adresse de client) — LECTURE SEULE.
    if (p('previsiteCompteRendu') !== null) {
      const ids = (p('previsiteCompteRendu') ?? '').split(',').map(identifiant).filter((x): x is number => x !== null).slice(0, 20);
      return Response.json(ids.length === 0 ? { etat: 'inconnu' } : await lireCompteRenduPrevisite(ids), { headers: ENTETES });
    }
    // 🔴 Arno (15/11/2026, 6e retour) — les DESTINATAIRES du compte rendu (noms des locataires, adresses internes, mention de recette), DANS le
    // périmètre du préavis de test (la mention dit l'adresse réellement servie) — LECTURE SEULE.
    if (p('previsiteDestinataires') !== null) {
      const ids = (p('previsiteDestinataires') ?? '').split(',').map(identifiant).filter((x): x is number => x !== null).slice(0, 20);
      if (ids.length === 0) return Response.json({ etat: 'inconnu' }, { headers: ENTETES });
      const per = await perimetreDuGeste({ occupationIds: ids });
      if (!per.ok) return Response.json({ etat: 'refus', motif: per.motif }, { status: 403, headers: ENTETES });
      const auteurLu = await auteurDeLaRequete(request);
      return Response.json(await avecPerimetreTest(per.perimetre, () => destinatairesCompteRendu(ids, auteurLu)), { headers: ENTETES });
    }
    // 🔴 Arno (15/11/2026) — le BROUILLON du compte rendu de pré-visite (474) : texte, présences, photos et légendes, vocaux, envoi aux locataires — LECTURE SEULE.
    if (p('previsiteBrouillon') !== null) {
      const ids = (p('previsiteBrouillon') ?? '').split(',').map(identifiant).filter((x): x is number => x !== null).slice(0, 20);
      return Response.json(ids.length === 0 ? { etat: 'inconnu' } : await lireBrouillon(ids), { headers: ENTETES });
    }
    // Arno (20/10/2026) — le bloc « Conditions d'entrée » : la migration 391 est-elle là ? (sinon l'écran le dit, et crée comme avant)
    if (p('conditionsEntreeDisponible') !== null) return Response.json({ etat: 'ok', data: await conditionsEntreeDisponible() }, { headers: ENTETES });
    // Arno (20/10/2026) — partie par partie, ce que la base permet d'enregistrer (bandeau « migration NNN » de l'écran).
    if (p('schemaConditionsEntree') !== null) return Response.json({ etat: 'ok', data: await schemaConditionsEntree() }, { headers: ENTETES });
    // 🔴 Arno (26/10/2026, 430) — la question « loué à la prise en gestion ? » est-elle enregistrable ; la réponse d'un bien ; les baux
    // des locataires en place d'un locataire ou d'un bien (mention de la fiche) — LECTURE SEULE.
    if (p('rentreOccupeDisponible') !== null) return Response.json({ etat: 'ok', data: await rentreOccupeDisponible() }, { headers: ENTETES });
    // 🔴🔴 Arno (13/12/2026) — le taux de gestion pré-rempli de « Nouveau bien » (réglage de l'agence) ; `disponible` : la migration 555.
    if (p('tauxGestionDefaut') !== null) return Response.json({ etat: 'ok', data: await tauxGestionParDefaut() }, { headers: ENTETES });
    const idOccupe = identifiant(p('rentreOccupe'));
    if (idOccupe !== null) return Response.json({ etat: 'ok', data: await rentreOccupeDuBien(idOccupe) }, { headers: ENTETES });
    const enPlaceLoc = identifiant(p('bauxEnPlaceLocataire'));
    const enPlaceLot = identifiant(p('bauxEnPlaceBien'));
    if (enPlaceLoc !== null || enPlaceLot !== null) {
      return Response.json({ etat: 'ok', data: await bauxEnPlace(enPlaceLoc !== null ? { locataireId: enPlaceLoc } : { lotId: enPlaceLot ?? 0 }) }, { headers: ENTETES });
    }
    // Le loyer de départ déjà connu pour ce bien (migration 370), pour pré-remplir le « Loyer mensuel » — LECTURE SEULE.
    const idLoyer = identifiant(p('loyerDuBien'));
    if (idLoyer !== null) return Response.json({ etat: 'ok', data: await loyerConnuDuBien(idLoyer) }, { headers: ENTETES });
    // Arno (20/10/2026) — les HONORAIRES PROPRIÉTAIRE du bien loué à la date d'entrée (barème daté, zone, surface) — LECTURE SEULE.
    const idHono = identifiant(p('honorairesProprietaire'));
    if (idHono !== null) {
      const h = await calculHonorairesDuBien(idHono, p('entree'));
      return Response.json(h === null ? { etat: 'inconnu' } : { etat: 'ok', data: h }, { headers: ENTETES });
    }
    // Les lots d'un bien pour le bail d'un nouveau locataire (Arno, 19/10/2026) — LECTURE SEULE : type, étage, n°, état.
    const idLotsBail = identifiant(p('lotsBail'));
    if (idLotsBail !== null) {
      const f = await ficheDuBienPourBail(idLotsBail);
      return Response.json(f === null ? { etat: 'inconnu' } : { etat: 'ok', data: f }, { headers: ENTETES });
    }
    // « Confier à » l'état des lieux de sortie (Arno, 19/10/2026) — LECTURE SEULE : Location ET Gestion ET Workspace.
    if (p('edlsConfiables') !== null) {
      const moiE = (await auteurDeLaRequete(request)).id;
      return Response.json({ etat: 'ok', data: (await confiablesEdls(moiE)).map((c) => ({ ...c, moi: moiE !== null && Number(c.id) === Number(moiE) })) }, { headers: ENTETES });
    }
    // Le préavis d'un bail (Arno, 18/10/2026) — LECTURE SEULE : durée proposée, locataires, préavis ouverts.
    const idPreavis = identifiant(p('preavisBail'));
    if (idPreavis !== null) {
      const d = await preavisDuBail(idPreavis);
      return Response.json(d === null ? { etat: 'inconnu' } : { etat: 'ok', data: d }, { headers: ENTETES });
    }
    // 🔴 Arno (05/11/2026, 460) — les partenaires à informer à la sortie (la case de l'écran de sortie) — LECTURE SEULE.
    const idPartenaires = identifiant(p('partenairesSortie'));
    if (idPartenaires !== null) {
      const x = await partenairesDeSortie(idPartenaires);
      return Response.json(x === null ? { etat: 'inconnu' } : { etat: 'ok', data: x }, { headers: ENTETES });
    }
    // 🔴 Arno (05/11/2026) — le picto « i » : les destinataires et copies configurés pour ce type d'action — LECTURE SEULE.
    const sorteInfo = p('destinatairesMails');
    if (sorteInfo === 'nouvelle_location' || sorteInfo === 'preavis' || sorteInfo === 'sortie') {
      return Response.json({ etat: 'ok', data: await destinatairesPourInfo(sorteInfo, await auteurDeLaRequete(request)) }, { headers: ENTETES });
    }
    // 🔴 (Arno, 25/11/2026, 22h06, 517) les partenaires de la liste « Restitution des 20 % » (proposés, décochés, dans « Faire restitution ») — LECTURE SEULE.
    if (p('partenairesRestitution') === '1') {
      return Response.json({ etat: 'ok', data: { liste: await lireDestinatairesDefaut('restitution_vingt') } }, { headers: ENTETES });
    }
    // 🔴 Arno (11/11/2026) — la copropriété SAISIE sur le bien (la case « Retenue de 20 % ») — LECTURE SEULE.
    const idRetenue = identifiant(p('retenueSortie'));
    if (idRetenue !== null) {
      const x = await logementDe(idRetenue);
      // 🔴 (Arno, 25/11/2026, 22h06) + le dépôt de garantie (centimes) des conditions d'entrée, pour calculer les 20 % ; `null` : inconnu
      const depot = x === null ? null : (await depotsDesOccupations([idRetenue])).get(idRetenue) ?? null;
      return Response.json(x === null ? { etat: 'inconnu' } : { etat: 'ok', data: { lotId: x.lotId, copropriete: x.copropriete, depotCentimes: depot } }, { headers: ENTETES });
    }
    // 🔴 Arno (16/11/2026, 475) — les AG de la copropriété pour « Valider la sortie » (case 20 % cochée) — LECTURE SEULE.
    const idAgSortie = identifiant(p('agSortie'));
    if (idAgSortie !== null) {
      const x = await agPourSortie(idAgSortie);
      return Response.json(x === null ? { etat: 'inconnu' } : { etat: 'ok', data: { ...x, moi: await nomAuteurAg(await auteurDeLaRequete(request)) } }, { headers: ENTETES });
    }
    const idEncart = identifiant(p('encartBail'));
    if (idEncart !== null) {
      const e = await encartDuBail(idEncart);
      return Response.json(e === null ? { etat: 'inconnu' } : { etat: 'ok', data: e }, { headers: ENTETES });
    }
    const idBaux = identifiant(p('bauxLocataire'));
    if (idBaux !== null) return Response.json({ etat: 'ok', data: await bauxDuLocataire(idBaux) }, { headers: ENTETES });
    const idLoc = identifiant(p('locataire'));
    if (idLoc !== null) return Response.json(await ficheLocataireLocation(idLoc), { headers: ENTETES });
    const idLot = identifiant(p('lot'));
    if (idLot !== null) return Response.json(await ficheBienLocation(idLot), { headers: ENTETES });
    const idSyndic = identifiant(p('syndic'));
    if (idSyndic !== null) {
      const f = await ficheSyndicLocation(idSyndic);
      return Response.json(f === null ? { etat: 'inconnu' } : { etat: 'ok', data: f }, { headers: ENTETES });
    }
    // « Archiver un propriétaire » (Arno, 18/10/2026) — LECTURE SEULE : ce que l'archivage fera (biens, locations en cours…).
    const idArch = identifiant(p('apercuArchivage'));
    if (idArch !== null) {
      const sujet = p('sujet') === 'locataire' || p('sujet') === 'bien' ? p('sujet') as SujetPortefeuille : 'proprietaire';
      const a = await apercuArchivage(sujet, idArch);
      return Response.json(a === null ? { etat: 'inconnu' } : { etat: 'ok', data: a }, { headers: ENTETES });
    }
    // « Supprimer un des biens d'un propriétaire » (Arno, 18/10/2026) — LECTURE SEULE : ses biens actifs, puis l'aperçu d'une sélection.
    const idBiens = identifiant(p('biensPourSortie'));
    if (idBiens !== null) {
      const b = await biensPourSortie(idBiens);
      return Response.json(b === null ? { etat: 'inconnu' } : { etat: 'ok', data: b }, { headers: ENTETES });
    }
    const idSortie = identifiant(p('apercuSortieBiens'));
    if (idSortie !== null) {
      const lots = (p('lots') ?? '').split(',').map((x) => identifiant(x.trim())).filter((x): x is number => x !== null).slice(0, 200);
      return Response.json(await apercuSortieBiens(idSortie, lots), { headers: ENTETES });
    }
    if (p('proprietairesArchivage') !== null) {
      return Response.json({ etat: 'ok', data: await rechercherPortefeuille((p('proprietairesArchivage') ?? '').slice(0, 200), { proprietairesSeuls: true }) }, { headers: ENTETES });
    }
    // Arno (21/10/2026, 403) — « Clients et biens » : propriétaires et leurs biens, tous statuts, filtre par statut, par pages.
    if (p('clients') !== null) {
      return Response.json({ etat: 'ok', data: await clientsEtBiens((p('q') ?? '').slice(0, 120), lireFiltreStatut(p('statut')), Number(p('page') ?? 0)) },
        { headers: ENTETES });
    }
    if (p('biensPourLocataire') !== null) {
      return Response.json({ etat: 'ok', data: await biensPourLocataire((p('biensPourLocataire') ?? '').slice(0, 100)) }, { headers: ENTETES });
    }
    if (p('proprietairesRecherche') !== null) {
      return Response.json({ etat: 'ok', data: await rechercherProprietaires((p('proprietairesRecherche') ?? '').slice(0, 200)) }, { headers: ENTETES });
    }
    if (p('proprietairesIds') !== null) {
      const ids = (p('proprietairesIds') ?? '').split(',').map((x) => identifiant(x.trim())).filter((x): x is number => x !== null);
      return Response.json({ etat: 'ok', data: await proprietairesParIds(ids) }, { headers: ENTETES });
    }
    // « Qui rattacher à ce bien ? » (Arno, 18/10/2026) — LECTURE SEULE.
    const idLiees = identifiant(p('personnesLiees'));
    if (idLiees !== null) {
      const d = await personnesARattacher(idLiees);
      return Response.json(d === null ? { etat: 'inconnu' } : { etat: 'ok', data: d }, { headers: ENTETES });
    }
    // 🔴🔴 (Arno, 13/12/2026) « Ce propriétaire existe peut-être déjà » : le comparatif des fiches trouvées (lecture seule, rien n'est fusionné).
    if (p('comparatifProprietaires') !== null) {
      const ids = (p('comparatifProprietaires') ?? '').split(',').map((x) => identifiant(x.trim())).filter((x): x is number => x !== null).slice(0, 10);
      return Response.json({ etat: 'ok', data: await fichesComparees(ids) }, { headers: ENTETES });
    }
    if (p('cartesProprietaires') !== null) {
      const ids = (p('cartesProprietaires') ?? '').split(',').map((x) => identifiant(x.trim())).filter((x): x is number => x !== null);
      return Response.json({ etat: 'ok', data: await cartesDeProprietaires(ids) }, { headers: ENTETES });
    }
    // Arno (21/10/2026, 396) — le digicode de l'IMMEUBLE d'une adresse (« Nouveau bien ») : valeur, mention ; `null` sans la 396.
    // Arno (21/10/2026, 397) — les mandats (n°, date de signature) des propriétaires choisis : le pré-remplissage de « Nouveau bien ».
    if (p('mandatsProprietaires') !== null) {
      const ids = (p('mandatsProprietaires') ?? '').split(',').map(identifiant).filter((x): x is number => x !== null).slice(0, 12);
      // 🔴🔴 (Arno, 18/11/2026, « Mandat par bien », 492) le n° est porté par le bien : celui d'un bien du MÊME ensemble exact de propriétaires
      return Response.json({ etat: 'ok', data: (await mandatParBienDisponible()) ? await mandatsDuMemeEnsemble(ids) : await mandatsDesProprietaires(ids) }, { headers: ENTETES });
    }
    // 🔴🔴 (« Digicodes unifiés », lot 4) les digicodes d'un bien (`digicodesBien=<id>`) ou de la place d'un bien à créer (son adresse) : le composant
    // unique de la fiche du bien ; `null` sans la 478. LECTURE SEULE.
    if (p('digicodesBien') !== null || p('digicodesBienAdresse') !== null) {
      const lot = identifiant(p('digicodesBien'));
      return Response.json({ etat: 'ok', data: lot !== null ? await digicodesPourBien({ lotId: lot })
        : await digicodesPourBien({ adresse: (p('digicodesBienAdresse') ?? '').slice(0, 300), codePostal: (p('cp') ?? '').slice(0, 10) || null, commune: (p('commune') ?? '').slice(0, 120) || null }) }, { headers: ENTETES });
    }
    if (p('digicodePourAdresse') !== null) {
      // Arno (21/10/2026, 399) : pour le BÂTIMENT saisi (le code général sans bâtiment).
      const lu = await lireDigicodeAdresse({ voie: (p('digicodePourAdresse') ?? '').slice(0, 300), codePostal: (p('cp') ?? '').slice(0, 10) || null, commune: (p('commune') ?? '').slice(0, 120) || null },
        (p('batiment') ?? '').slice(0, 60) || null);
      return Response.json({ etat: 'ok', data: lu }, { headers: ENTETES });
    }
    // 🔴 (Arno, 17/11/2026 : « un PV saisi avant l'enregistrement du bien est rattaché à la copropriété à l'enregistrement ») — le bloc AG de « Nouveau bien » / « Modifier le bien » : `agBien=<id>` ou `agImmeuble=<clé de la copropriété>`. LECTURE SEULE.
    if (p('agBien') !== null || p('agImmeuble') !== null) {
      const lot = identifiant(p('agBien'));
      const x = lot !== null ? await agDuBien({ lotId: lot }) : await agDuBien({ immeuble: (p('agImmeuble') ?? '').slice(0, 300) });
      return Response.json(x === null ? { etat: 'inconnu' } : { etat: 'ok', data: x }, { headers: ENTETES });
    }
    if (p('agPourAdresse') !== null) {
      return Response.json({ etat: 'ok', data: await lireAgPourAdresse((p('agPourAdresse') ?? '').slice(0, 300)) }, { headers: ENTETES });
    }
    if (p('syndics') !== null) return Response.json({ etat: 'ok', data: await syndicsConnus() }, { headers: ENTETES });
    // 🔴🔴 (Arno, 17/11/2026, « Adresses multiples d'une copropriété », lot 5) « Rattacher à la copropriété <nom> — <adresses> ? » — LECTURE SEULE
    if (p('rattachementAdresse') !== null) {
      return Response.json({ etat: 'ok', data: await propositionsRattachement({
        libelle: (p('rattachementAdresse') ?? '').slice(0, 300), codePostal: (p('cp') ?? '').slice(0, 10), commune: (p('commune') ?? '').slice(0, 120),
      }) }, { headers: ENTETES });
    }
    // « Syndic déjà connu pour cette adresse » (fonction de la Gestion) — LECTURE SEULE, jamais de rattachement sans clic.
    if (p('syndicPourAdresse') !== null) {
      return Response.json({ etat: 'ok', data: await syndicsPourAdresse({
        libelle: (p('syndicPourAdresse') ?? '').slice(0, 300), codePostal: (p('cp') ?? '').slice(0, 10), commune: (p('commune') ?? '').slice(0, 120),
      }) }, { headers: ENTETES });
    }
    if (p('telephone') !== null || p('email') !== null) {
      // Plusieurs valeurs possibles (une carte peut porter deux téléphones) ; bornées.
      const doublons = await chercherDoublons([
        ...url.searchParams.getAll('telephone').slice(0, 10).map((v) => ({ sorte: 'telephone' as const, valeur: v.slice(0, 60) })),
        ...url.searchParams.getAll('email').slice(0, 10).map((v) => ({ sorte: 'email' as const, valeur: v.slice(0, 200) })),
      ]);
      return Response.json({ etat: 'ok', data: doublons }, { headers: ENTETES });
    }
    const liste = p('liste');
    if (liste === 'proprietaires' || liste === 'locataires' || liste === 'biens') {
      const page = Math.max(0, Math.min(1000, Number(p('page') ?? '0') || 0));
      const filtre = (p('filtre') ?? '').slice(0, 100);
      const anciens = p('anciens') === '1';
      const data = liste === 'proprietaires' ? await listeProprietaires(page, filtre, anciens)
        : liste === 'locataires' ? await listeLocataires(page, filtre, anciens) : await listeBiens(page, filtre, anciens);
      return Response.json({ etat: 'ok', data }, { headers: ENTETES });
    }
    return Response.json({ etat: 'ok', data: await rechercherPortefeuille((p('q') ?? '').slice(0, 200)) }, { headers: ENTETES });
  } catch (e) {
    console.error('[api/admin/location] lecture impossible', e);
    return Response.json({ etat: 'erreur', message: 'Lecture impossible : la base n’a pas répondu.' }, { status: 503 });
  }
}

/**
 * ══ 🔴 PLUS AUCUN ÉCHEC SILENCIEUX (Arno, 21/10/2026) — LE JOURNAL DES ÉCHECS DE CRÉATION ═══════════════════════════════════
 * Chaque échec d'une création (« Nouveau bien », « Nouveau locataire », « Nouveau propriétaire ») laisse UNE ligne dans le
 * journal du serveur (`journalctl -u svav-next`) : compte, écran, action, cause, raison. Refus de la garde (droit, session),
 * refus métier, base incomplète, erreur technique — et, via `journal-echec`, les contrôles de la page qui ont bloqué l'envoi.
 * Une ligne de journal du SERVEUR (console), jamais une écriture en base.
 */
const ECRAN_DE: Record<string, string> = {
  'creer-bien': 'nouveau-bien', 'creer-locataires': 'nouveau-locataire', 'apercu-lots': 'nouveau-locataire', 'creer-proprietaires': 'nouveau-proprietaire',
  'creer-proprietaires-et-bien': 'nouveau-proprietaire',
};
const estCreation = (a: string): boolean => Object.prototype.hasOwnProperty.call(ECRAN_DE, a);
function journaliserEchec(compte: string, action: string, ecranDemande: unknown, cause: string, raison: string | null): void {
  const ecran = typeof ecranDemande === 'string' && /^[a-z-]{1,40}$/.test(ecranDemande) ? ecranDemande : (ECRAN_DE[action] ?? 'location');
  console.warn(ligneJournalEchec({ compte, ecran, action: action || '—', cause, raison }));
}

async function postLocation(request: Request): Promise<Response> {
  const garde = await exigerLocation(request);
  if ('refus' in garde) {
    // Le refus de la garde (droit « Location » absent, compte inactif, session expirée) : journalisé pour les créations.
    const lu = await request.clone().json().catch(() => null) as Record<string, unknown> | null;
    const a = typeof lu?.action === 'string' ? lu.action : '';
    if (estCreation(a) || a === 'journal-echec') {
      journaliserEchec((await auteurDeLaRequete(request)).libelle, a, lu?.ecran, 'droit', `refus de la garde (HTTP ${garde.refus.status})`);
    }
    return garde.refus;
  }
  const auteur = await auteurDeLaRequete(request);
  let corps: Record<string, unknown>;
  try {
    corps = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ etat: 'refus', motif: 'Demande illisible.' }, { status: 400, headers: ENTETES });
  }
  const action = typeof corps.action === 'string' ? corps.action : '';
  // Un contrôle de la PAGE a bloqué l'envoi (champ manquant, format) : il est dit au journal du serveur, rien d'autre.
  if (action === 'journal-echec') {
    const raison = typeof corps.raison === 'string' ? corps.raison : null;
    const cause = typeof corps.cause === 'string' && /^[a-z]{1,20}$/.test(corps.cause) ? corps.cause : 'champs';
    journaliserEchec(auteur.libelle, typeof corps.pour === 'string' ? corps.pour.slice(0, 40) : '—', corps.ecran, cause, raison);
    return Response.json({ etat: 'ok', data: null }, { headers: ENTETES });
  }
  const sujet = corps.sujet === 'proprietaire' || corps.sujet === 'locataire' ? corps.sujet : null;
  const id = identifiant(corps.id);
  const repondre = (x: unknown): Response => {
    // Une création refusée (métier, base, inconnue) : une ligne au journal du serveur.
    const etat = x !== null && typeof x === 'object' ? (x as { etat?: unknown }).etat : undefined;
    if (estCreation(action) && etat !== 'ok' && etat !== 'mandat_a_confirmer') { // « à confirmer » n'est pas un échec : la fenêtre s'ouvre
      journaliserEchec(auteur.libelle, action, corps.ecran, etat === 'sans_schema' ? 'base' : etat === 'doublon' || etat === 'doublon_proprietaire' ? 'doublon' : 'saisie', String((x as { motif?: unknown }).motif ?? etat ?? '—'));
    }
    return Response.json(x, { headers: ENTETES });
  };
  const incomplet = (): Response => Response.json({ etat: 'refus', motif: 'Demande incomplète.' }, { status: 400, headers: ENTETES });
  /* ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR CLIC pour TOUS les gestes de cette route qui ENVOIENT un mail — « gardée par la même garde d'idempotence que
     le composeur ». L'écran fabrique la clé à chaque clic et la renvoie telle quelle à chaque tentative de sa reprise (5 s, 15 s, 30 s… quand le serveur
     n'a pas répondu) ; `gardeMail` la pose AVANT le geste (`gestion_geste_idempotent`, 573) : une clé déjà reçue ne refait RIEN — ni écriture, ni mail — et
     rend la réponse de la première fois (`deja: true`). Posée APRÈS les contrôles de la saisie (un refus 400 ne pose pas de clé), autour de l'écriture ET
     de ses mails. Sans clé (un écran d'avant, un geste sans mail) : exactement le geste d'avant. Gestes gardés : la relance d'invitation, la pré-visite
     (programmer, déplacer, réaffecter, compte rendu, refus, lien du compte rendu), l'état des lieux de sortie (planifier, déplacer, confier, valider),
     le préavis, la sortie des locataires, les sorties et retours du portefeuille, la création d'un bien et des locataires (mail du mandat), le digicode. */
  const cleGeste = cleGesteRecue(corps.cleIdempotence);
  const gardeMail = (faire: () => Promise<Response>): Promise<Response> => routeAvecGesteIdempotent({ cle: cleGeste, action: `location:${action}`, auteur }, faire);
  /** 🔴 Arno (18/11/2026) — l'heure de début ou de fin d'un rendez-vous hors des minutes du réglage : refus (400), rien n'est écrit. */
  const refusMinutes = async (c: Record<string, unknown>): Promise<Response | null> => {
    // préavis de TEST : le bouton existant « Dans 2 minutes » pose une minute quelconque — accepté pour un test, et pour lui seul
    if (test !== null) return null;
    const heures = { debut: typeof c.debut === 'string' ? c.debut : '', fin: typeof c.fin === 'string' ? c.fin : '' };
    // 🔴 Arno (19/11/2026) — + la plage horaire (8h00 à 20h00 pour commencer, 21h00 au plus tard pour finir ; réglage 499)
    const motif = refusMinutesRdv(heures, await minutesRdvAutorisees()) ?? refusPlageRdv(heures, await plageRdvAutorisee());
    return motif === null ? null : Response.json({ etat: 'refus', motif, champ: 'heure' }, { status: 400, headers: ENTETES });
  };
  // 🔴 Arno (19/11/2026) — un préavis de TEST (périmètre de la requête) : il se confie à tous les collaborateurs, ses envois restent au créateur
  // (règle du 14/11 « ne se confie qu'à vous » remplacée, accord d'Arno)
  const test = perimetreCourant();
  try {
    // 🔴 (« Digicodes unifiés », lot 4) « Corriger une erreur » / « Garder ce code » depuis la fiche du bien : la même fonction serveur que la fiche
    // Copropriété (le chemin unique), avec le droit de la Location
    // 🔴 (Arno, 17/11/2026) « + Ajouter un PV d'AG » d'un bien DÉJÀ enregistré et relié à sa copropriété : la même écriture que la fiche Copropriété
    // 🔴🔴 (Arno, 24/11/2026) « 20 % à restituer » — « Restitution faite » et son « Annuler » : gestes en ajout seul (513), journalisés au dossier du locataire
    if (action === 'restitution-20-faite') return repondre(await enregistrerRestitution(corps, auteur));
    if (action === 'restitution-20-annuler') return repondre(await annulerRestitution(corps, auteur));
    // 🔴 (Arno, 25/11/2026, 22h06) le montant des 20 % d'une sortie existante, saisi depuis sa ligne (ajout seul, 516)
    if (action === 'montant-20-saisi') return repondre(await saisirMontantVingt(corps, auteur));
    // 🔴🔴 (Arno, 16/12/2026, 15h48) la clôture, la dernière ou la prochaine AGO saisie dans le cadre d'une ligne : écrite sur la COPROPRIÉTÉ, journalisée
    if (action === 'vingt-date') return repondre(await enregistrerDateVingt(corps, auteur));
    if (action === 'pv-ag') {
      const r = await enregistrerPv(corps, auteur);
      return Response.json(r.ok ? { etat: 'ok', data: { entrees: r.entrees } } : r.aConfirmer !== undefined ? { etat: 'a_confirmer', motif: r.motif, changements: r.aConfirmer } /* 🔴 (15h31, point 2) */ : { etat: 'refus', motif: r.motif }, { headers: ENTETES });
    }
    // 🔴🔴 (Arno, 17/11/2026, lot 5) le rattachement de l'adresse du bien à la copropriété de sa parcelle — APRÈS confirmation ; « Non » mémorisé
    if (action === 'copro-rattacher-adresse') {
      const r = await rattacherAdresse(corps, auteur);
      return Response.json(r.ok ? { etat: 'ok', data: { message: r.message } } : { etat: 'refus', motif: r.motif }, { headers: ENTETES });
    }
    if (action === 'copro-refuser-rattachement') {
      const r = await refuserRattachement(corps, auteur);
      return Response.json(r.ok ? { etat: 'ok', data: { memorise: r.memorise } } : { etat: 'refus', motif: r.motif }, { headers: ENTETES });
    }
    if (action === 'digicode-apercu-envoi') {
      const r = await apercuChangement(corps);
      return Response.json(r.ok ? { etat: 'ok', data: r.data } : { etat: 'refus', motif: r.motif }, { headers: ENTETES });
    }
    // 🔴🔴 (17/12/2026) le changement de digicode PRÉVIENT les locataires et les propriétaires : une clé par clic
    if (action === 'digicode-planifier-envoyer') {
      return await gardeMail(async () => {
        const r = await planifierEtPrevenir(corps, auteur);
        return Response.json(r.ok ? { etat: 'ok', data: r.data } : { etat: 'refus', motif: r.motif }, { headers: ENTETES });
      });
    }
    const geste = gesteDeLAction(action);
    if (geste !== null) return Response.json(reponseGesteDigicode(await gesteDigicodeCopro(corps, geste, auteur, 'fiche_bien')), { headers: ENTETES });
    switch (action) {
      // ══ 🔴🔴 LE PRÉAVIS DE TEST (Arno, 14/11/2026, 473) — RÉSERVÉ AUX ADMINISTRATEURS (rôle relu en base). Bien et locataire fictifs, mails au
      //    seul créateur ; « Supprimer » annule et MASQUE (rien n'est effacé).
      case 'creer-preavis-test': {
        const admin = await exigerAdministrateur(request);
        if ('refus' in admin) return admin.refus;
        // 🔴🔴 (17/12/2026) le préavis de test envoie ses mails (au créateur) : une clé par clic — un clic n'en crée jamais deux
        return await gardeMail(async () => repondre(await creerPreavisTest(auteur)));
      }
      case 'supprimer-preavis-test': {
        const admin = await exigerAdministrateur(request);
        if ('refus' in admin) return admin.refus;
        const testId = identifiant(corps.testId);
        if (testId === null) return incomplet();
        return repondre(await supprimerPreavisTest(testId, auteur));
      }
      case 'modifier':
        if (sujet === null || id === null) return incomplet();
        return repondre(await modifierPersonne(sujet, id, (corps.champs ?? {}) as Parameters<typeof modifierPersonne>[2], auteur));
      case 'archiver':
      case 'restaurer':
        if (sujet === null || id === null) return incomplet();
        return repondre(await archiverPersonne(sujet, id, action === 'archiver', auteur));
      case 'separer': {
        if (sujet === null || id === null) return incomplet();
        const repartition = Array.isArray(corps.repartition) ? corps.repartition as RepartitionCoordonnee[] : [];
        return repondre(await separerPersonne(sujet, id, {
          premier: typeof corps.premier === 'string' ? corps.premier : '',
          second: typeof corps.second === 'string' ? corps.second : '', repartition,
        }, auteur));
      }
      case 'numero-mandat':
        if (id === null) return incomplet();
        return repondre(await enregistrerMandat(id, corps.numeroMandat, auteur, corps.sorte === 'transaction' ? 'transaction' : 'gestion'));
      case 'modifier-bien':
        if (id === null) return incomplet();
        return repondre(await modifierBien(id, (corps.champs ?? {}) as Record<string, unknown>, auteur));
      case 'en-gestion':
        if (id === null) return incomplet();
        return repondre(await enregistrerEnGestion(id, corps.enGestion, auteur));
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
      case 'creer-locataire':
        return repondre(await creerLocataireSurBien({
          locataireId: identifiant(corps.locataireId), lotId: identifiant(corps.lotId),
          locataire: (corps.locataire ?? {}) as CreationLocataire['locataire'],
          entree: typeof corps.entree === 'string' ? corps.entree : null,
        }, auteur));
      case 'creer-proprietaires':
        return repondre(await creerProprietaires({
          cartes: Array.isArray(corps.cartes) ? (corps.cartes as CartesProprietaires['cartes']).slice(0, 12) : [],
          existants: Array.isArray(corps.existants) ? (corps.existants as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 12) : [],
          numeroMandat: typeof corps.numeroMandat === 'string' ? corps.numeroMandat : null,
          enGestion: typeof corps.enGestion === 'boolean' ? corps.enGestion : null,
          numeroMandatTransaction: typeof corps.numeroMandatTransaction === 'string' ? corps.numeroMandatTransaction : null,
          origine: corps.origine,
        }, auteur));
      case 'detacher-annexe':
        // « Détacher » / « Rattacher » une annexe (Arno, 18/10/2026) : une marque ; le lien parent n'est jamais touché.
        if (id === null) return incomplet();
        return repondre(await detacherAnnexe(id, corps.detacher === true, auteur));
      case 'creer-bien': return await gardeMail(async () => {
        const r = await creerBienVerifie(saisieBienDuCorps(corps), auteur);
        // Nouveau mandat de gestion : un mail SEULEMENT si un des propriétaires est « en gestion = Oui » (Arno, 18/10/2026).
        // Arno (21/10/2026, 404) : le dossier Drive du bien, créé dans l'arbre de son statut, APRÈS l'enregistrement.
        return repondre(await avecDossierDrive(await avecMail(r, r.etat !== 'ok' ? null : {
          sens: 'entree', proprietaireId: null, lotIds: [r.data.logementId, ...r.data.annexes], origine: null, exigerEnGestion: true, creation: true }, { auteur, tuile: 'Location' }),
          r.etat === 'ok' ? r.data.logementId : null, auteur.libelle));
      });
      // 🔴🔴 Arno (18/11/2026, « Mandat par bien », 3) — « Souhaitez-vous créer un bien immédiatement ? » Oui : les fiches des cartes ET le bien, UN seul
      // enregistrement, tout ou rien ; les mêmes suites que « Nouveau bien » (le mail « nouveau mandat », le dossier Drive), après.
      case 'creer-proprietaires-et-bien': return await gardeMail(async () => {
        const pr = (corps.proprietaires ?? {}) as Record<string, unknown>;
        const r = await creerProprietairesEtBien({
          cartes: Array.isArray(pr.cartes) ? (pr.cartes as ContactSaisi[]).slice(0, 12) : [],
          existants: Array.isArray(pr.existants) ? (pr.existants as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 12) : [],
          origine: pr.origine,
        }, saisieBienDuCorps(corps), auteur);
        return repondre(await avecDossierDrive(await avecMail(r, r.etat !== 'ok' ? null : {
          sens: 'entree', proprietaireId: null, lotIds: [r.data.logementId, ...r.data.annexes], origine: null, exigerEnGestion: true, creation: true }, { auteur, tuile: 'Location' }),
          r.etat === 'ok' ? r.data.logementId : null, auteur.libelle));
      });
      case 'ajouter-contact-syndic': {
        const syndicId = identifiant(corps.syndicId);
        if (syndicId === null || corps.contact === null || typeof corps.contact !== 'object') return incomplet();
        return repondre(await ajouterContactSyndic(syndicId, corps.contact as NouveauContactSyndic, auteur));
      }
      case 'creer-locataires': return await gardeMail(async () => {
        const r = await creerLocatairesSurBien({
          cartes: Array.isArray(corps.cartes) ? (corps.cartes as ContactSaisi[]).slice(0, 12) : [],
          existants: Array.isArray(corps.existants) ? (corps.existants as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 12) : [],
          contacts: Array.isArray(corps.contacts) ? (corps.contacts as ContactSaisi[]).slice(0, 20) : [],
          lotId: identifiant(corps.lotId), entree: typeof corps.entree === 'string' ? corps.entree : null,
          // Arno (19/10/2026) — les lots loués cochés (logement et/ou annexes).
          ...(Array.isArray(corps.lotIds) ? { lotIds: (corps.lotIds as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 30) } : {}),
          // Arno (20/10/2026) — bloc 3 « Conditions d'entrée » et l'entretien à prévoir du bien (envoyés seulement s'ils sont posés).
          ...(corps.conditions !== undefined && corps.conditions !== null ? { conditions: corps.conditions } : {}),
          // Arno (20/10/2026) — le loyer mensuel à l'entrée (loyer de départ, migration 370).
          ...(corps.loyer !== undefined && corps.loyer !== null ? { loyer: corps.loyer } : {}),
          // Arno (21/10/2026, 402) — le montant des honoraires propriétaire SAISI À LA MAIN (absent : le calcul, comme avant).
          ...(corps.honorairesSaisis !== undefined && corps.honorairesSaisis !== null ? { honorairesSaisis: corps.honorairesSaisis } : {}),
          // Arno (20/10/2026, 393) — à qui se rattache chaque contact (« Garantit : », « Contact de : »).
          ...(Array.isArray(corps.rattachements) ? { rattachements: (corps.rattachements as unknown[]).slice(0, 20) } : {}),
          ...(corps.entretien !== null && typeof corps.entretien === 'object'
            ? { entretien: { aPrevoir: (corps.entretien as Record<string, unknown>).aPrevoir, entretiens: (corps.entretien as Record<string, unknown>).entretiens } } : {}),
        }, auteur);
        /* 🔴 Arno (30/11/2026, après 15h44) — APRÈS la transaction : le mail du mandat du PREMIER locataire (reporté d'un bien loué à la prise en gestion,
           ou « Valorisation du mandat de gestion » d'un bien créé vide), une seule fois ; rien sinon. Il est dit dans la fenêtre de succès. */
        if (r.etat !== 'ok') return repondre(r);
        const lot = identifiant(corps.lotId);
        const m = await mailApresPremierLocataire([...(lot === null ? [] : [lot]), ...(Array.isArray(corps.lotIds) ? (corps.lotIds as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 30) : [])],
          { auteur, tuile: 'Location' });
        return repondre(m.ignore === true ? r : { ...r, mail: { envoye: m.envoye, ignore: false, motif: m.motif, destinataires: m.destinataires, objet: m.objet } });
      });
      case 'marquer-bail-en-place': {
        // 🔴 Arno (26/10/2026, 430) — le bail créé est celui du LOCATAIRE EN PLACE à la prise en gestion (jamais un bail signé par l'agence).
        const bail = identifiant(corps.bailId);
        if (bail === null) return incomplet();
        return repondre(await marquerBailEnPlace(bail, auteur));
      }
      case 'apercu-lots': {
        // Arno (19/10/2026) — LE RÉCAPITULATIF avant validation : ce que le bail fera des lots (LECTURE SEULE, rien n'est écrit).
        const lot = identifiant(corps.lotId);
        if (lot === null) return incomplet();
        const fiche = await ficheDuBienPourBail(lot);
        if (fiche === null) return repondre({ etat: 'inconnu' });
        const lots = Array.isArray(corps.lotIds) ? (corps.lotIds as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 30) : [];
        const plan = planifierBail(fiche, lots);
        if (!plan.ok) return repondre({ etat: 'refus', motif: plan.motif });
        const sans = await refusSansRegroupement(plan.plan);
        return repondre(sans !== null ? { etat: 'refus', motif: sans } : { etat: 'ok', data: { recap: plan.plan.recap } });
      }
      case 'sortir':
      case 'reactiver': {
        const quoi = corps.sujet === 'proprietaire' || corps.sujet === 'locataire' || corps.sujet === 'bien' ? corps.sujet as SujetPortefeuille : null;
        if (quoi === null || id === null) return incomplet();
        // Arno (18/10/2026) : un mail de confirmation à chaque sortie / retour d'un propriétaire ou d'un bien (jamais bloquant).
        const ctx = { auteur, tuile: 'Location' as const };
        const idQuoi = id;
        return await gardeMail(async () => {
          if (action === 'sortir') {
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
      case 'sortir-biens': {
        const proprietaire = identifiant(corps.proprietaireId);
        if (proprietaire === null) return incomplet();
        const lots = Array.isArray(corps.lotIds) ? (corps.lotIds as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 200) : [];
        return await gardeMail(async () => {
          const r = await sortirBiensDuPortefeuille(proprietaire, lots, auteur, { confirmeOccupation: corps.confirmeOccupation === true, origine: corps.origine });
          return repondre(await avecMail(r, r.etat !== 'ok' ? null : {
            sens: 'sortie', proprietaireId: proprietaire, lotIds: r.data.lots ?? [], origine: verifierOrigine(corps.origine) }, { auteur, tuile: 'Location' }));
        });
      }
      case 'sortie-locataires': {
        // 🔴 DÉCISION D'ARNO DU 18/10/2026 : la sortie OFFICIELLE est validée par un utilisateur de la GESTION — droit RELU EN BASE
        //    ici (pas seulement masqué à l'écran). Un compte « Location seule » enregistre, corrige ou annule un PRÉAVIS, pas une sortie.
        if (await exigerCompteActif(request, 'gestion') !== null) {
          return Response.json({ etat: 'refus', motif: MOTIF_SORTIE_GESTION }, { status: 403, headers: ENTETES });
        }
        // Arno (19/10/2026) : la sortie d'abord ; le mail ENSUITE, jamais bloquant — un échec est rendu, jamais un faux « envoyé ».
        const occ = identifiant(corps.occupationId);
        if (occ === null) return incomplet();
        const sortants = Array.isArray(corps.sortants) ? (corps.sortants as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 20) : [];
        // 🔴 Arno (10/11/2026) — le texte modifié dans le récapitulatif : lu, puis CONTRÔLÉ (même code que l'aperçu) AVANT d'écrire la sortie ;
        //    refusé (partie protégée, repère retiré, 466 absente) : rien n'est enregistré, la personne corrige.
        const rtS = lireRetouches(corps.retouches, SORTES_MODIFIABLES_SORTIE);
        if (!rtS.ok) return Response.json({ etat: 'refus', motif: rtS.motif }, { status: 400, headers: ENTETES });
        if (corps.envoyerMails === true && Object.keys(rtS.retouches).length > 0) {
          const a = await apercuMailsSortie(occ, auteur, { sortants, date: corps.date, retouches: rtS.retouches });
          if (a.etat === 'refus') return Response.json(a, { status: 400, headers: ENTETES });
        }
        return await gardeMail(async () => {
          const r = await enregistrerSortie({ occupationId: occ, sortants, date: corps.date }, auteur);
          if (r.etat !== 'ok') return repondre(r);
          // 🔴 Arno (06/11/2026) — « Enregistrer » seul (`envoyerMails: false`) : la sortie, et AUCUN mail (ni compte rendu interne, ni partenaires).
          //    Absent : comme avant (les mails partent).
          if (corps.envoyerMails === false) {
            return repondre({ etat: 'ok', data: { date: r.data.date, vacant: r.data.vacant, restants: r.data.restants,
              ...((r.data.reintegrations ?? []).length > 0 ? { reintegrations: r.data.reintegrations } : {}) }, sansMail: true });
          }
          const m = await notifierSortie(r.data, auteur);
          // Arno (05/11/2026) — PUIS le mail d'information à ADHOC (bien en gestion seulement) ; le compte rendu ci-dessus reste tel quel.
          // 🔴 Arno (05/11/2026, 460) — la liste « Sorties » ; la case « Informer nos partenaires » décochée : aucun mail partenaire.
          // 🔴 Arno (06/11/2026) — « Enregistrer et envoyer les mails » (`envoyerMails: true`) : le mail de départ aux locataires, PUIS le mail aux
          //    partenaires qui en porte la copie complète. Sans `envoyerMails` (comme avant) : le mail aux partenaires seul.
          const adhoc = corps.envoyerMails === true ? await envoyerMailsSortie(r.data, auteur, {}, corps.informerPartenaires !== false, rtS.retouches)
            : await envoyerMailSortieAdhoc(r.data, auteur, {}, corps.informerPartenaires !== false);
          return repondre({ etat: 'ok', data: { date: r.data.date, vacant: r.data.vacant, restants: r.data.restants,
            ...((r.data.reintegrations ?? []).length > 0 ? { reintegrations: r.data.reintegrations } : {}) }, mail: { envoye: m.envoye, ignore: false, motif: m.motif, destinataires: m.destinataires, objet: m.objet, ...(m.texte !== undefined ? { texte: m.texte } : {}) },
            adhoc: adhoc.etat === 'ok' ? { etat: 'ok', envois: adhoc.envois } : { etat: adhoc.etat, motif: adhoc.motif } });
        });
      }
      // 🔴 Arno (11/11/2026, lot 4) — « Valider l'état des lieux de sortie » (ligne de préavis) : l'aperçu (LECTURE : rien n'est écrit, rien ne
      //    part) puis la validation. Comme `sortie-locataires` : réservée à un utilisateur de la GESTION, droit RELU EN BASE.
      case 'apercu-validation-sortie':
      case 'valider-sortie-edls': {
        if (await exigerCompteActif(request, 'gestion') !== null) {
          return Response.json({ etat: 'refus', motif: MOTIF_SORTIE_GESTION }, { status: 403, headers: ENTETES });
        }
        const occ = identifiant(corps.occupationId);
        if (occ === null) return incomplet();
        // 🔴🔴 (Arno, 25/11/2026, 23h12) la demande est construite par le dépôt (chaque champ de la fenêtre transmis, épreuve à l'appui) : avant, le
        //    montant des 20 % et le texte modifié des propriétaires étaient perdus ici
        const demande = demandeValidationDuCorps(corps as Record<string, unknown>, occ, idsOccupations);
        if (action === 'apercu-validation-sortie') return repondre(await apercuValidationSortie(demande, auteur));
        // 🔴🔴 (17/12/2026) la validation ÉCRIT et ENVOIE (locataires, propriétaires, partenaires) : une clé par clic
        return await gardeMail(async () => repondre(await validerSortieEdls(demande, auteur)));
      }
      case 'corriger-sortie-locataires':
      case 'annuler-sortie-locataires': {
        const ids = Array.isArray(corps.occupationIds) ? (corps.occupationIds as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 40) : [];
        if (ids.length === 0) return incomplet();
        return repondre(action === 'corriger-sortie-locataires' ? await corrigerSortie({ occupationIds: ids, date: corps.date }, auteur)
          : await annulerSortie({ occupationIds: ids }, auteur));
      }
      // LE PRÉAVIS (Arno, 18/10/2026) : ouvert aux comptes Location — enregistrer, corriger, annuler (journalisés, rien d'effacé).
      case 'enregistrer-preavis': {
        const occs = Array.isArray(corps.occupationIds) ? (corps.occupationIds as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 20) : [];
        // Arno (05/11/2026) — « Valider et envoyer » (après l'aperçu) : le préavis d'abord, les mails ENSUITE, jamais bloquants —
        // LA porte commune à toutes les entrées (fiche de la Gestion comprise).
        // 🔴 Arno (05/11/2026, 460) — `informerPartenaires` : la case « Informer nos partenaires » (absente : cochée).
        // 🔴 Arno (10/11/2026) — le texte modifié dans le récapitulatif : parties modifiables seulement, sinon REFUS (rien n'est enregistré).
        const rt = lireRetouches(corps.retouches, SORTES_MODIFIABLES_PREAVIS);
        if (!rt.ok) return Response.json({ etat: 'refus', motif: rt.motif }, { status: 400, headers: ENTETES });
        return await gardeMail(async () => repondre(await enregistrerPreavisAvecMails({ occupationIds: occs, recuLe: corps.recuLe, choix: lireChoix(corps.choix), motif: corps.motif, retouches: rt.retouches },
          auteur, corps.envoyerMails === true, {}, corps.informerPartenaires !== false)));
      }
      // 🔴 Arno (06/11/2026) — l'aperçu des mails d'une sortie (LECTURE : rien n'est écrit, rien ne part), pour le récapitulatif avant « Confirmer ».
      case 'apercu-sortie': {
        // 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 5) — l'aperçu rend les mails de sortie tels qu'ils partiraient (destinataires, objets,
        //    textes). L'écran ne le demande que derrière « Faire sortir », réservé aux comptes de la Gestion : même droit, relu en base, que la
        //    sortie elle-même (`sortie-locataires`). Avant, le seul droit Location suffisait à le lire en appelant la route.
        if (await exigerCompteActif(request, 'gestion') !== null) {
          return Response.json({ etat: 'refus', motif: MOTIF_SORTIE_GESTION }, { status: 403, headers: ENTETES });
        }
        const occ = identifiant(corps.occupationId);
        if (occ === null) return incomplet();
        const sortants = Array.isArray(corps.sortants) ? (corps.sortants as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 20) : [];
        const rt = lireRetouches(corps.retouches, SORTES_MODIFIABLES_SORTIE);
        if (!rt.ok) return Response.json({ etat: 'refus', motif: rt.motif }, { status: 400, headers: ENTETES });
        return repondre(await apercuMailsSortie(occ, auteur, { sortants, date: corps.date, retouches: rt.retouches }));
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
      // 🔴 Arno (21/11/2026) — le préavis des N colocataires reçu le même jour : corriger / annuler en UN geste (mêmes contrôles, un journal par locataire, aucun mail).
      case 'corriger-preavis-groupe':
      case 'annuler-preavis-groupe': {
        const pids = Array.isArray(corps.preavisIds) ? (corps.preavisIds as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, PREAVIS_GROUPE_MAX + 1) : [];
        if (pids.length === 0) return incomplet();
        return repondre(action === 'annuler-preavis-groupe' ? await annulerPreavisGroupe({ preavisIds: pids }, auteur)
          : await corrigerPreavisGroupe({ preavisIds: pids, recuLe: corps.recuLe, choix: lireChoix(corps.choix), motif: corps.motif }, auteur));
      }
      // 🔴 Arno (10/11/2026) — le récapitulatif avant envoi de l'état des lieux de sortie (LECTURE : rien n'est écrit, rien ne part).
      case 'apercu-edls': {
        const occs = idsOccupations(corps.occupationIds);
        const geste = corps.geste === 'deplacer' || corps.geste === 'reattribuer' ? corps.geste : 'planifier';
        // 🔴 Arno (18/11/2026) — les minutes du réglage seulement (00, 15, 30, 45 par défaut) ; « Confier » ne change pas l'heure
        if (geste !== 'reattribuer') { const m = await refusMinutes(corps); if (m !== null) return m; }
        const r = await apercuEdls({ occupationIds: occs, jour: texte(corps.jour), debut: texte(corps.debut), fin: texte(corps.fin), confieA: identifiant(corps.confieA),
          commentaire: typeof corps.commentaire === 'string' ? corps.commentaire : null, geste }, auteur);
        if (r.etat !== 'ok') return repondre(r);
        // 🔴 Arno (18/11/2026, 2e lot) — le récapitulatif dit si les LOCATAIRES seront invités (choix « Oui / Non ») ; leurs invitations comptent
        const choixE = geste === 'reattribuer' ? null : lireChoixLocataires(corps.locataires);
        if (choixE === null) return repondre({ etat: 'ok', data: r.data });
        const loc = await apercuLocatairesEdls({ occupationIds: occs, jour: texte(corps.jour), debut: texte(corps.debut), fin: texte(corps.fin), deplacer: geste === 'deplacer', choix: choixE }, auteur);
        return repondre({ etat: 'ok', data: { ...r.data, total: r.data.total + (loc.impossible === null ? loc.invites.length : 0), locataires: loc } });
      }
      case 'planifier-edls':
      case 'deplacer-edls':
      case 'reattribuer-edls': {
        /* 🔴 Arno (19/10/2026) — l'état des lieux de sortie PLANIFIÉ : une tâche du module de tâches de la Gestion. Après
           l'écriture, EXACTEMENT ce que font les routes des tâches : le mail de demande (canal existant, droit d'envoi au nom
           de gestion@ relu, mode RECETTE respecté), puis l'agenda Google — un échec de l'un n'annule jamais le geste. */
        const occs = Array.isArray(corps.occupationIds) ? (corps.occupationIds as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 20) : [];
        const texte = (x: unknown): string => (typeof x === 'string' ? x.trim() : '');
        const confieA = identifiant(corps.confieA);
        // 🔴 Arno (19/11/2026) — un préavis de TEST se confie à TOUS les collaborateurs (remplace la règle du 14/11) : ses mails et son agenda restent
        // dans le périmètre du test (au créateur, à lui seul), jamais chez le vrai collègue
        // 🔴 Arno (18/11/2026) — les minutes du réglage seulement, refusées AVANT toute écriture
        if (action !== 'reattribuer-edls') { const m = await refusMinutes(corps); if (m !== null) return m; }
        // 🔴 Arno (19/11/2026, règles D et J) — l'état AVANT (pour prévenir le collaborateur initial) ; un rendez-vous effectué ou annulé ne se modifie plus
        const tacheAvantE = action === 'planifier-edls' ? null : await tacheDuRdvPreavis('edl', occs);
        const etatAvantE = tacheAvantE === null ? null : await etatDuRdv(tacheAvantE);
        if (etatAvantE !== null && !rdvModifiable(etatAvantE)) {
          return Response.json({ etat: 'refus', motif: MOTIF_RDV_NON_MODIFIABLE }, { status: 400, headers: ENTETES });
        }
        // 🔴 Arno (18/11/2026, 2e lot) — « Envoyer l'invitation aux locataires : Oui / Non » : obligatoire pour fixer ou déplacer (aucun défaut).
        const choixEdls = lireChoixLocataires(corps.locataires);
        if (action !== 'reattribuer-edls' && choixEdls === null) return Response.json({ etat: 'refus', motif: MOTIF_CHOIX_LOCATAIRES, champ: 'locataires' }, { status: 400, headers: ENTETES });
        return await gardeMail(async () => {
          const r = action === 'planifier-edls'
            ? await planifierEdls({ occupationIds: occs, jour: texte(corps.jour), debut: texte(corps.debut), fin: texte(corps.fin), confieA, commentaire: typeof corps.commentaire === 'string' ? corps.commentaire : null }, auteur)
            : action === 'deplacer-edls'
              ? await deplacerEdls({ occupationIds: occs, jour: texte(corps.jour), debut: texte(corps.debut), fin: texte(corps.fin), confieA,
                // 🔴 Arno (27/11/2026, 21h19) — « Modifier le RDV » : le commentaire (absent : inchangé)
                ...(typeof corps.commentaire === 'string' ? { commentaire: corps.commentaire } : {}) }, auteur)
              : await reattribuerEdls({ occupationIds: occs, confieA }, auteur);
          if (r.etat !== 'ok') return repondre(r);
          // 🔴 Arno (04/12/2026) — les invitations entre collègues partent TOUJOURS (droit d'envoi de la personne qui valide non exigé)
          const mails: { destinataire: string; etat: string; objet?: string }[] = await envoyerInvitationsCollegues(r.demandes ?? (r.demande ? [r.demande] : []));
          // 🔴 Arno (04/12/2026) — un collaborateur gardé dont l'invitation n'est jamais partie la reçoit maintenant (planifier : déjà envoyée ci-dessus)
          if (action !== 'planifier-edls') mails.push(...await renvoyerInvitationsNonParties(r.tacheId, auteur, r.demandes ?? (r.demande ? [r.demande] : [])));
          const agenda = await synchroniserApresGeste(r.tacheId);
          // 🔴 Arno (19/11/2026, règle D) — le collaborateur initial retiré par quelqu'un d'autre : prévenu (ancien / nouveau créneau et collaborateur)
          if (tacheAvantE !== null) await prevenirCollaborateurInitial(tacheAvantE, etatAvantE, auteur);
          // Le statut de la demande posée (« en attente », ou « acceptée » d'office quand on se la confie) : la ligne change aussitôt.
          const statut = r.demandes?.[0]?.statut ?? r.demande?.statut ?? null;
          // 🔴 Arno (18/11/2026, 495) — l'invitation des LOCATAIRES (ou sa modification), avec leurs boutons, si le réglage est allumé ; un échec
          //    n'annule jamais le geste. « Confier à quelqu'un d'autre » ne change pas la date : aucun nouvel envoi.
          //    🔴 Arno (18/11/2026) « Non » : aucun mail aux locataires — le rendez-vous est CONFIRMÉ côté locataires (validation à la main, auteur journalisé).
          if (choixEdls === 'non') await confirmerSansDemande('edl', r.tacheId, occs, auteur);
          const locataires = action === 'reattribuer-edls' || choixEdls === 'non' ? { envois: [], sansEmail: [] } : await envoyerMailLocatairesEdls(r.tacheId, occs, auteur);
          return repondre({ etat: 'ok', data: { ...r.data, statut, mails, agenda: agenda.trim(), locataires: locataires.envois, sansEmail: locataires.sansEmail, choixLocataires: choixEdls } });
        });
      }
      // 🔴🔴 Arno (04/12/2026, 552) — la taxe foncière d'un bien : une année saisie, ajoutée ou corrigée (fiche du bien) ; une année existante : confirmation.
      case 'taxe-fonciere-enregistrer': {
        const lotTf = identifiant(corps.lotId);
        if (lotTf === null) return incomplet();
        return repondre(await enregistrerAnneeTf({ lotId: lotTf, ligneId: identifiant(corps.ligneId), annee: corps.annee, montant: corps.montant,
          confirmer: corps.confirmer === true, origine: 'fiche' }, auteur));
      }
      // 🔴 Arno (18/11/2026, 495) — « Valider le rendez-vous sans prévenir les locataires » (et l'annuler) : journalisé, aucun mail aux locataires.
      case 'valider-rdv-main':
      case 'annuler-validation-rdv-main': {
        const sorteRdv = corps.sorte === 'edl' ? 'edl' : corps.sorte === 'previsite' ? 'previsite' : null;
        const tacheRdv = identifiant(corps.tacheId);
        const occs = idsOccupations(corps.occupationIds);
        if (sorteRdv === null || tacheRdv === null || occs.length === 0) return incomplet();
        // 🔴🔴 (17/12/2026) aucun mail aux locataires, mais le mail INTERNE (rendez-vous confirmé / refusé) part : une clé par clic
        return await gardeMail(async () => repondre(await validerRdvALaMain({ sorte: sorteRdv, tacheId: tacheRdv, occupationIds: occs, annuler: action === 'annuler-validation-rdv-main' }, auteur)));
      }
      /* ══ 🔴🔴 Arno (06/12/2026) — « RELANCER L'INVITATION » d'un collègue « En attente » ou « Refusé » (l'enveloppe des lignes « confié à … ») :
         LA MÊME invitation renvoyée (même rendez-vous, même invité, même demande), mail « Rappel : … », nouveau lien — l'ancien reste valable.
         🔒 Seul qui peut MODIFIER ce rendez-vous peut relancer : le droit « Location » (déjà exigé par cette route, relu en base) et jamais un compte
         en lecture seule — la MÊME fonction que celle qui décide de rendre l'enveloppe à la liste. La demande doit être celle du rendez-vous de CE
         préavis (`rdv`) ; rendez-vous annulé, effectué ou passé, invité qui a accepté, moins de 10 minutes depuis la dernière relance : refus, rien
         n'est envoyé. Un préavis de TEST : dans son périmètre, comme tout geste de cette route (le mail ne part qu'à son créateur). */
      case 'relancer-invitation': {
        const sorteR = corps.sorte === 'edl' ? 'edl' as const : corps.sorte === 'previsite' ? 'previsite' as const : null;
        const demandeR = identifiant(corps.demandeId);
        const occsR = idsOccupations(corps.occupationIds);
        if (sorteR === null || demandeR === null || occsR.length === 0) return incomplet();
        if (!(await peutModifierRdvPreavis(request))) return Response.json({ etat: 'refus', motif: MOTIF_RELANCE_SANS_DROIT }, { status: 403, headers: ENTETES });
        const rdvR = { sorte: sorteR, occupationIds: occsR };
        const demandeIdR = demandeR;
        /* ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR CLIC : « gardée par la même garde d'idempotence que le composeur » ═══════════════════════════════
           L'écran fabrique une clé à CHAQUE clic « Renvoyer » et la renvoie telle quelle à chaque tentative de sa reprise (5 s, 15 s, 30 s… quand le
           serveur n'a pas répondu). Ici la clé est posée AVANT la relance (`gestion_geste_idempotent`, 573) : une clé déjà reçue ne relance RIEN et
           rend la réponse de la première fois (`deja: true`). Sans clé (un écran d'avant) : exactement le geste d'avant. (La même `garde` que les
           autres gestes de mail de cette route depuis le 2e lot du 17/12/2026 : action `location:relancer-invitation`, inchangée.) */
        return await gardeMail(async () => {
          const r = await relancerInvitation({ demandeId: demandeIdR, auteur, rdv: rdvR });
          if (!r.ok) {
            return Response.json({ etat: 'refus', motif: r.motif, data: { cause: r.cause, ...(r.possibleLe !== undefined ? { possibleLe: r.possibleLe } : {}) } }, { status: r.statut, headers: ENTETES });
          }
          // Un « Refusé » repassé « En attente » : l'événement d'agenda des autres invités, qui cite le statut de chacun, suit — comme après une réponse.
          const agenda = r.rouvert ? await synchroniserApresGeste(r.tacheId) : '';
          return repondre({ etat: 'ok', data: { relanceLe: r.relanceLe, statutAvant: r.statutAvant, mail: r.mail, objet: r.objet, agenda: agenda.trim() } });
        });
      }
      // ══ 🔴🔴 LA PRÉ-VISITE (Arno, 10/11/2026) — ouverte aux comptes Location. Aperçu (lecture : rien n'est écrit, rien ne part), puis le
      //    geste ; après l'écriture, les mails des collègues (module de tâches, droit d'envoi relu, mode RECETTE) et ceux des locataires.
      case 'apercu-previsite': {
        const occs = idsOccupations(corps.occupationIds);
        // 🔴 Arno (18/11/2026) — les minutes du réglage seulement, pour fixer ou déplacer (ces deux gestes portent le choix « Oui / Non » des
        //    locataires) ; l'aperçu de « Réaffecter » reprend l'heure du rendez-vous tel qu'il est (peut-être 09h53) : jamais refusé pour ça
        if (corps.locataires !== undefined) { const m = await refusMinutes(corps); if (m !== null) return m; }
        const rt = lireRetouches(corps.retouches, SORTES_MODIFIABLES_PREVISITE);
        if (!rt.ok) return Response.json({ etat: 'refus', motif: rt.motif }, { status: 400, headers: ENTETES });
        return repondre(await apercuRdvPrevisite({ occupationIds: occs, jour: texte(corps.jour), debut: texte(corps.debut), fin: texte(corps.fin),
          destinataires: idsOccupations(corps.destinataires), deplacer: corps.deplacer === true, retouches: rt.retouches, locataires: lireChoixLocataires(corps.locataires) }, auteur));
      }
      case 'envoyer-lien-compte-rendu': return await gardeMail(async () => {
        // 🔴 Arno (19/11/2026) — « Envoyer maintenant le lien du compte rendu » : le mail de l'heure de début, tout de suite (préavis de test : au
        // créateur seul ; vrai préavis : aux collègues destinataires — l'écran a posé la question)
        const r = await envoyerLienCompteRenduMaintenant(idsOccupations(corps.occupationIds), auteur);
        return r.etat === 'ok' ? repondre({ etat: 'ok', data: { envois: r.envois } }) : Response.json(r, { status: 400, headers: ENTETES });
      });
      case 'programmer-previsite':
      case 'deplacer-previsite':
      case 'reaffecter-previsite': {
        const occs = idsOccupations(corps.occupationIds);
        // 🔴 Arno (19/11/2026) — un préavis de TEST se confie à TOUS les collaborateurs (remplace la règle du 14/11) : ses invitations partent
        // dans le périmètre du test (au créateur, à lui seul), jamais au vrai collègue
        // 🔴 Arno (18/11/2026) — les minutes du réglage seulement, refusées AVANT toute écriture (« Réaffecter » ne change pas l'heure)
        if (action !== 'reaffecter-previsite') { const m = await refusMinutes(corps); if (m !== null) return m; }
        // 🔴 Arno (18/11/2026, 2e lot) — « Envoyer l'invitation aux locataires : Oui / Non » : obligatoire pour fixer ou déplacer (aucun défaut).
        const choixP = lireChoixLocataires(corps.locataires);
        if (action !== 'reaffecter-previsite' && choixP === null) return Response.json({ etat: 'refus', motif: MOTIF_CHOIX_LOCATAIRES, champ: 'locataires' }, { status: 400, headers: ENTETES });
        // 🔴 Arno (10/11/2026) — le texte modifié du mail aux locataires : lu, puis CONTRÔLÉ (même code que l'aperçu) AVANT d'écrire le rendez-vous.
        const rtP = lireRetouches(corps.retouches, SORTES_MODIFIABLES_PREVISITE);
        if (!rtP.ok) return Response.json({ etat: 'refus', motif: rtP.motif }, { status: 400, headers: ENTETES });
        if (action !== 'reaffecter-previsite' && choixP === 'oui' && Object.keys(rtP.retouches).length > 0) {
          const a = await apercuRdvPrevisite({ occupationIds: occs, jour: texte(corps.jour), debut: texte(corps.debut), fin: texte(corps.fin),
            destinataires: idsOccupations(corps.destinataires), deplacer: action === 'deplacer-previsite', retouches: rtP.retouches }, auteur);
          if (a.etat === 'refus') return Response.json(a, { status: 400, headers: ENTETES });
        }
        // 🔴 Arno (19/11/2026, règle D) — l'état AVANT (pour prévenir le collaborateur initial qu'on lui retire le rendez-vous)
        const tacheAvantP = action === 'programmer-previsite' ? null : await tacheDuRdvPreavis('previsite', occs);
        const etatAvantP = tacheAvantP === null ? null : await etatDuRdv(tacheAvantP);
        return await gardeMail(async () => {
          const r = action === 'programmer-previsite'
            ? await programmerPrevisite({ occupationIds: occs, jour: texte(corps.jour), debut: texte(corps.debut), fin: texte(corps.fin), destinataires: idsOccupations(corps.destinataires) }, auteur)
            : action === 'deplacer-previsite'
              ? await deplacerPrevisite({ occupationIds: occs, jour: texte(corps.jour), debut: texte(corps.debut), fin: texte(corps.fin),
                ...(corps.destinataires !== undefined ? { destinataires: idsOccupations(corps.destinataires) } : {}) }, auteur)
              : await reaffecterPrevisite({ occupationIds: occs, destinataires: idsOccupations(corps.destinataires) }, auteur);
          if (r.etat !== 'ok') return repondre(r);
          // 🔴 Arno (04/12/2026) — les invitations entre collègues partent TOUJOURS (droit d'envoi de la personne qui valide non exigé)
          const collegues = await envoyerInvitationsCollegues(r.demandes);
          // 🔴 Arno (04/12/2026) — un collaborateur gardé dont l'invitation n'est jamais partie la reçoit maintenant (création : déjà envoyée ci-dessus)
          if (action !== 'programmer-previsite') collegues.push(...await renvoyerInvitationsNonParties(r.data.tacheId, auteur, r.demandes));
          if (tacheAvantP !== null) await prevenirCollaborateurInitial(tacheAvantP, etatAvantP, auteur);
          const agenda = await synchroniserApresGeste(r.data.tacheId);
          // 🔴 Arno (18/11/2026) « Non » : aucun mail aux locataires — le rendez-vous est CONFIRMÉ côté locataires (validation à la main, auteur journalisé).
          if (choixP === 'non') await confirmerSansDemande('previsite', r.data.tacheId, occs, auteur);
          const locataires = action === 'reaffecter-previsite' || choixP === 'non' ? { envois: [], sansEmail: [] } : await envoyerMailLocatairesPrevisite(r.data, auteur, {}, rtP.retouches);
          // 🔴 Arno (14/11/2026, 473) — préavis de TEST : l'invitation de début de pré-visite part À L'HEURE DE DÉBUT (sans attendre la minuterie).
          if (test !== null && action !== 'reaffecter-previsite' && r.data.rdv) planifierInvitationTest(r.data.rdv);
          return repondre({ etat: 'ok', data: { rdv: r.data.rdv, ancien: r.data.ancien, collegues, locataires: locataires.envois, sansEmail: locataires.sansEmail, agenda: agenda.trim(), choixLocataires: choixP } });
        });
      }
      case 'apercu-compte-rendu-previsite': {
        // 🔴 (16/11/2026) le texte modifié du mail aux propriétaires (seule sorte modifiable de ce récapitulatif)
        const rtA = lireRetouches(corps.retouches, [CLE_EDITION_CR_PROPRIETAIRE]);
        if (!rtA.ok) return Response.json({ etat: 'refus', motif: rtA.motif }, { status: 400, headers: ENTETES });
        return repondre(await apercuCompteRendu({ occupationIds: idsOccupations(corps.occupationIds), corps: texte(corps.corps), aussiLocataires: corps.aussiLocataires === true, photos: photosDuCorps(corps.photos),
          vocaux: idsPrises(corps.vocaux), fichiersVocaux: Array.isArray(corps.fichiersVocaux) ? (corps.fichiersVocaux as unknown[]).slice(0, 40) : undefined, presences: presencesDuCorps(corps.presences),
          proprietaires: proprietairesDuCorps(corps.proprietaires), retouches: rtA.retouches }, auteur));
      }
      // 🔴 Arno (15/11/2026) — le BROUILLON du compte rendu (474) : enregistré tout seul par le formulaire ; « Effacer le brouillon » le marque
      // effacé (rien n'est supprimé, aucune pièce n'est touchée). Rien n'est envoyé à qui que ce soit.
      case 'brouillon-previsite':
        return repondre(await ecrireBrouillon(idsOccupations(corps.occupationIds), corps.contenu, auteur));
      case 'effacer-brouillon-previsite':
        return repondre(await effacerBrouillon(idsOccupations(corps.occupationIds), auteur));
      case 'compte-rendu-previsite': {
        const rtE = lireRetouches(corps.retouches, [CLE_EDITION_CR_PROPRIETAIRE]);
        if (!rtE.ok) return Response.json({ etat: 'refus', motif: rtE.motif }, { status: 400, headers: ENTETES });
        return await gardeMail(async () => repondre(await envoyerCompteRendu({ occupationIds: idsOccupations(corps.occupationIds), corps: texte(corps.corps), aussiLocataires: corps.aussiLocataires === true, photos: photosDuCorps(corps.photos), vocaux: idsPrises(corps.vocaux),
          fichiersVocaux: Array.isArray(corps.fichiersVocaux) ? (corps.fichiersVocaux as unknown[]).slice(0, 40) : undefined, presences: presencesDuCorps(corps.presences),
          proprietaires: proprietairesDuCorps(corps.proprietaires), retouches: rtE.retouches }, auteur)));
      }
      // 🔴 Arno (13/11/2026, lot B) — UNE photo du compte rendu : préparée au serveur (format lu dans les octets, réduite, métadonnées et GPS retirés),
      // puis déposée comme les pièces de « Valider la sortie » (stockage objet, jamais le Drive). Rien n'est envoyé.
      case 'photo-compte-rendu':
        return repondre(await deposerPhotoCompteRendu({ occupationIds: idsOccupations(corps.occupationIds), donnees: texte(corps.donnees), dejaIds: idsOccupations(corps.dejaIds) }, auteur));
      // 🔴 Arno (13/11/2026, lot C) — UN vocal du compte rendu (déposé comme les photos, INTERNE), puis sa transcription par Mistral. Rien n'est envoyé.
      case 'vocal-compte-rendu':
        return repondre(await deposerVocal({ occupationIds: idsOccupations(corps.occupationIds), donnees: texte(corps.donnees), typeMime: texte(corps.typeMime),
          dureeS: typeof corps.dureeS === 'number' && Number.isFinite(corps.dureeS) ? corps.dureeS : null, dejaIds: idsPrises(corps.dejaIds), empreinte: texte(corps.empreinte) }, auteur));
      // 🔴 Arno (15/11/2026) — LA DICTÉE (« Maintenir pour dicter ») : transcrite par Mistral, RIEN n'est gardé (ni fichier, ni pièce).
      case 'dicter-compte-rendu':
        return repondre(await dicterCompteRendu({ occupationIds: idsOccupations(corps.occupationIds), donnees: texte(corps.donnees), typeMime: texte(corps.typeMime) }));
      case 'transcrire-vocal': {
        const piece = identifiant(corps.pieceId);
        return repondre(piece === null ? { etat: 'refus', motif: 'Demande incomplète.' } : await transcrirePieceVocale({ occupationIds: idsOccupations(corps.occupationIds), pieceId: piece }));
      }
      case 'apercu-refus-previsite':
        return repondre(await apercuRefus({ occupationIds: idsOccupations(corps.occupationIds), texte: texte(corps.texte) }, auteur));
      case 'refus-previsite': return await gardeMail(async () => {
        // 🔴 Arno (10/11/2026) — un rendez-vous programmé : sa tâche est annulée ; l'agenda Google suit, comme après tout geste sur une tâche.
        const r = await envoyerRefus({ occupationIds: idsOccupations(corps.occupationIds), texte: texte(corps.texte) }, auteur);
        if (r.etat === 'ok' && r.data.tacheAnnulee !== null) await synchroniserApresGeste(r.data.tacheAnnulee);
        return repondre(r);
      });
      case 'etat-des-lieux': {
        // La date d'état des lieux de sortie prévu (accueil, 18/10/2026) : saisie, modifiée ou effacée, journalisée.
        const occs = Array.isArray(corps.occupationIds) ? (corps.occupationIds as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 20) : [];
        return repondre(await enregistrerEtatDesLieux({ occupationIds: occs, date: corps.date }, auteur));
      }
      case 'conditions-location': {
        const occ = identifiant(corps.occupationId);
        if (occ === null) return incomplet();
        return repondre(await enregistrerConditions(occ, (corps.conditions ?? {}) as Record<string, unknown>, auteur));
      }
      default:
        return incomplet();
    }
  } catch (e) {
    // 🔴🔴 (décision d'Arno du 26/11/2026, 520) la base refuse une adresse déjà à une autre copropriété : le message clair, jamais une panne
    const exclusivite = motifExclusiviteAdresse(e);
    if (exclusivite !== null) return Response.json({ etat: 'refus', motif: exclusivite }, { status: 409, headers: ENTETES });
    console.error('[api/admin/location] écriture impossible', e);
    if (estCreation(action)) journaliserEchec(auteur.libelle, action, corps.ecran, 'technique', (e as Error)?.message ?? 'erreur inattendue');
    // 🔴 (15/11/2026) le message dit la VRAIE panne : « la base n'a pas répondu » seulement si c'est la base
    // (le statut reste 503 : la page le lit comme une panne technique, comme avant)
    return Response.json({ etat: 'erreur', message: messageEcritureImpossible(e) }, { status: 503 });
  }
}

/**
 * 🔴🔴 Arno (14/11/2026, 473) — toute écriture de la Location s'exécute dans le PÉRIMÈTRE du préavis de test qu'elle touche (mails au seul
 * créateur du test, agenda du seul créateur) ; un test mêlé à de vrais biens : refus. Les droits sont vérifiés avant (garde), puis dans la route.
 */
/** La saisie d'un bien envoyée par « Nouveau bien » (et par « Créer un nouveau propriétaire », Oui) : la MÊME lecture pour les deux. */
function saisieBienDuCorps(corps: Record<string, unknown>): Parameters<typeof creerBienVerifie>[0] {
  return {
    proprietaireIds: Array.isArray(corps.proprietaireIds) ? (corps.proprietaireIds as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 12) : [],
    logement: (corps.logement ?? {}) as Record<string, unknown>,
    annexes: Array.isArray(corps.annexes) ? (corps.annexes as Record<string, unknown>[]).slice(0, 20) : [],
    contacts: Array.isArray(corps.contacts) ? (corps.contacts as ContactSaisi[]).slice(0, 20) : [],
    syndic: corps.syndic !== null && typeof corps.syndic === 'object' ? corps.syndic as SyndicDuBien : null,
    contactsExistants: Array.isArray(corps.contactsExistants) ? (corps.contactsExistants as unknown[]).map(identifiant).filter((x): x is number => x !== null).slice(0, 40) : [],
    // « Bien en gestion ? » (Arno, 20/10/2026) : envoyé par l'écran, Oui / Non exigé ; absent = « en gestion ».
    enGestion: corps.enGestion,
    // Arno (21/10/2026, 397) — le mandat du choix final (gestion ou transaction locative), facultatif.
    ...(corps.mandat !== undefined ? { mandat: corps.mandat } : {}),
    // Arno (21/10/2026) — « Créer quand même » après l'avertissement « Ce bien semble déjà exister ».
    ...(corps.confirmeDoublon === true ? { confirmeDoublon: true } : {}),
    // 🔴🔴 Arno (18/11/2026, « Mandat par bien ») — « Confirmer » : le n° déjà utilisé pour un autre bien du même propriétaire, aussi pour celui-ci.
    ...(corps.confirmeMandat === true ? { confirmeMandat: true } : {}),
    // 🔴 Arno (26/10/2026, 430) — « Le bien est-il loué au moment de la prise en gestion ? » et la date du mandat (Oui).
    ...(corps.entreOccupe !== undefined ? { entreOccupe: corps.entreOccupe, dateMandat: corps.dateMandat } : {}),
    // 🔴🔴 Arno (13/12/2026) — le taux de gestion d'un bien en gestion (pré-rempli au réglage de l'agence, 4,5 % HT par défaut).
    ...(corps.tauxGestion !== undefined ? { tauxGestion: corps.tauxGestion } : {}),
    // 🔴🔴 Arno (13/12/2026) — « Nouveau bien » : les copropriétaires non clients ajoutés sur place (« + Ajouter »), créés avec le bien.
    ...(Array.isArray(corps.nouveauxCoproprietaires) ? { nouveauxCoproprietaires: (corps.nouveauxCoproprietaires as unknown[]).slice(0, 12) } : {}),
  };
}

export async function POST(request: Request): Promise<Response> {
  const garde = await exigerLocation(request);
  if ('refus' in garde) return postLocation(request);
  return dansLePerimetreDuTest(request, () => postLocation(request));
}

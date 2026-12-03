import { premiereOccurrenceAPartirDe, ajouterJours, type ReglesSuivi, type StatutSuivi } from './moteurSuivi';
import { LIBELLE_CATEGORIE_ALERTE, MOT_CATEGORIE_ALERTE } from './libelleAlerte';
import type { CleSuiviAnnuel, DestinataireSuivi } from './modelesSuivis';
import { REGLES_ENTRETIENS, TITRES_CATEGORIES_ENTRETIEN, PLACEHOLDER_RECHERCHE_ENTRETIENS, nouvelleDateAnniversaire } from '../location/suiviEntretien';
import { libelleEntretien } from '../location/entretien';
import { cheminDossierEntretien } from '../location/driveEntretien';

/**
 * ══ 🔴🔴 LES CONFIGURATIONS DU MOTEUR COMMUN DES SUIVIS (Arno, 01/12/2026, 21h28) — « Chaque suivi est une configuration de ce moteur : nom,
 * destinataire, source de la date anniversaire, délai d'alerte et de rappel, modèles, dossier Drive, textes. » PUR, lisible par l'écran.
 * Les Entretiens sont la PREMIÈRE configuration ; leurs textes sont ceux d'avant, mot pour mot (une épreuve le tient).
 */
export type CleSuivi = 'entretiens' | CleSuiviAnnuel;

/** Une échéance telle que l'écran la lit (les Entretiens : chaudière, ramonage… ; les suivis annuels : une seule, de la sorte du suivi). */
export interface EcheanceVue { sorte: string; nom: string | null; dateAnniversaire: string | null; periodiciteMois: number }

/** Les textes de la ligne et des fenêtres qui dépendent de la nature du suivi. */
export interface TextesSuivi {
  /** « Justificatif reçu » : la case des échéances, la date, la nouvelle date, les refus */
  legendeEcheances: string; dateJustificatif: string; nouvelleDate: string; legendeJustificatif: string;
  choisirEcheance: string; dateObligatoire: string; dateFuture: string;
  /** le bloc des justificatifs de la ligne */
  blocRealises: string; realiseLe: string; aucunJustificatif: string;
  /** la ligne sans échéance */
  aucuneEcheance: string;
  /** « Date enregistrée » : l'intitulé de l'échéance */
  intituleEcheance: string;
  /** « Noter un appel » : le résultat « promesse » */
  promet: string;
  /** le bouton « Drive » et le dépôt */
  driveInfobulle: string; driveDepot: string; driveVacant: string; driveChoixTitre: string; driveChoixTexte: string;
}

export interface ConfigSuivi {
  cle: CleSuivi;
  /** Le nom du suivi : titre de l'écran et du bouton raccourci. */
  titre: string;
  /** La phrase sous le titre de l'écran. */
  sousTitre: string;
  /** L'infobulle du bouton raccourci. */
  infobulle: string;
  /** La légende de la pastille : « 3 locataires : … ». */
  detailPastille: (n: number) => string;
  placeholderRecherche: string;
  titresCategories: Record<StatutSuivi, string>;
  /** L'écran sans aucune ligne. */
  aucuneLigne: string;
  /** Une catégorie vide. */
  aucuneDansCategorie: string;
  /** Les paramètres de lecture de la route de la tuile (le suivi, la pastille). */
  parametreLecture: string;
  parametrePastille: string;
  /** L'évènement qui fait relire la pastille et la coloration des boutons du suivi. */
  evenementModifie: string;
  /** La page pleine de la Location. */
  pagePleine: string;
  /** L'écran de la Gestion (`?ecran=…`). */
  ecranGestion: string;
  regles: ReglesSuivi;
  /** Le destinataire des modèles (la couleur : rouge = propriétaire, vert = locataire). */
  destinataire: DestinataireSuivi;
  /** La route des écritures et ce qu'elle reçoit en plus du geste (le suivi). */
  apiEcriture: string;
  corpsEcriture: Readonly<Record<string, string>>;
  /** Ce que les lectures de pièces reçoivent en plus (`&suivi=…`). */
  requetePieces: string;
  /** La saisie de la date manquante sur la ligne : Entretiens (deux cases), date d'entrée du bail, date anniversaire et périodicité. */
  saisieDate: 'entretien' | 'entree' | 'anniversaire';
  libelleEcheance: (e: Pick<EcheanceVue, 'sorte' | 'nom'>) => string;
  /** Le dossier Drive de l'échéance, pour l'année. */
  cheminDrive: (e: Pick<EcheanceVue, 'sorte' | 'nom'>, annee: number) => string;
  /** La prochaine échéance après un justificatif reçu à la date `dateJustificatif`. */
  prochaineEcheance: (e: EcheanceVue, dateJustificatif: string) => string;
  textes: TextesSuivi;
}

export const CONFIG_ENTRETIENS: ConfigSuivi = {
  cle: 'entretiens',
  titre: 'Entretiens',
  sousTitre: 'Les entretiens à prévoir des biens en gestion (chaudière, ramonage, autres) : une ligne par locataire en place, la date anniversaire avant laquelle l’entretien doit être fait, les justificatifs reçus.',
  infobulle: `Les entretiens à prévoir des biens en gestion : date anniversaire, ${MOT_CATEGORIE_ALERTE} à 45 jours, entretiens dépassés, justificatifs reçus`,
  detailPastille: (n) => `${n} locataire${n > 1 ? 's' : ''} : date à renseigner, entretien dépassé ou en ${MOT_CATEGORIE_ALERTE}`,
  placeholderRecherche: PLACEHOLDER_RECHERCHE_ENTRETIENS,
  titresCategories: TITRES_CATEGORIES_ENTRETIEN,
  aucuneLigne: 'Aucun locataire en place dans un bien en gestion avec un entretien à prévoir.',
  aucuneDansCategorie: 'Aucun locataire.',
  parametreLecture: 'suiviEntretiens',
  parametrePastille: 'pastilleEntretiens',
  evenementModifie: 'svav-entretiens-modifies',
  pagePleine: '/admin/location/entretiens',
  ecranGestion: 'entretiens',
  regles: REGLES_ENTRETIENS,
  destinataire: 'locataire',
  apiEcriture: '/api/admin/location/entretiens',
  corpsEcriture: {},
  requetePieces: '',
  saisieDate: 'entretien',
  libelleEcheance: (e) => libelleEntretien(e as Parameters<typeof libelleEntretien>[0]),
  cheminDrive: (e, annee) => cheminDossierEntretien(e as Parameters<typeof cheminDossierEntretien>[0], annee),
  prochaineEcheance: (e, date) => nouvelleDateAnniversaire(date, e.periodiciteMois),
  textes: {
    legendeEcheances: 'Entretiens réalisés *', dateJustificatif: 'Date de réalisation *', nouvelleDate: 'Nouvelle date anniversaire',
    legendeJustificatif: 'Justificatif (facture ou attestation) *',
    choisirEcheance: 'Choisissez le ou les entretiens réalisés.', dateObligatoire: 'La date de réalisation est obligatoire.',
    dateFuture: 'La date de réalisation ne peut pas être dans le futur.',
    blocRealises: 'Entretiens réalisés', realiseLe: 'réalisé le', aucunJustificatif: 'Aucun justificatif reçu pour ce bien',
    aucuneEcheance: 'aucun entretien coché sur la fiche du bien', intituleEcheance: 'Entretien', promet: 'Promet d’envoyer la facture',
    driveInfobulle: 'Ouvre le dossier de l’entretien dans le Drive du bail (6 Locataires › Bail › 6 Entretien › … › année en cours)',
    driveDepot: 'Déposer aussi le justificatif dans le Drive du bail',
    driveVacant: 'Bien vacant : le dossier Drive de l’entretien est celui du bail ; il sera disponible avec le prochain locataire.',
    driveChoixTitre: 'Drive — quel entretien ?', driveChoixTexte: 'Le dossier de l’entretien dans le Drive du bail, année en cours :',
  },
};

/** La prochaine échéance d'un suivi annuel après un justificatif : l'occurrence qui suit l'échéance couverte (la date anniversaire ne bouge pas). PUR. */
const occurrenceSuivante = (e: EcheanceVue): string =>
  e.dateAnniversaire === null ? '' : premiereOccurrenceAPartirDe(e.dateAnniversaire, e.periodiciteMois, ajouterJours(e.dateAnniversaire, 1));

/** Le seuil « Alerte » des trois suivis annuels (Arno, 21h28) : 15 jours. Le premier mail et les alertes internes : Paramètres › Suivis (`reglagesSuivis.ts`). */
export const REGLES_SUIVIS_ANNUELS: ReglesSuivi = { joursAlerte: 15 };
export const TITRES_CATEGORIES_SUIVI: Record<StatutSuivi, string> = { depasse: 'Dépassé', alerte: LIBELLE_CATEGORIE_ALERTE, a_venir: 'À venir', date_a_renseigner: 'Date à renseigner', a_jour: 'À jour' };

export const CONFIG_ASSURANCE_LOCATAIRE: ConfigSuivi = {
  cle: 'assurance_locataire',
  titre: 'Assurance locataire',
  sousTitre: 'L’attestation annuelle d’assurance habitation des locataires des biens en gestion : une ligne par locataire en place, la date anniversaire de son entrée dans le logement, les attestations reçues.',
  infobulle: `Les attestations d’assurance habitation des locataires : date anniversaire d’entrée, ${MOT_CATEGORIE_ALERTE} à 15 jours, attestations dépassées, attestations reçues`,
  detailPastille: (n) => `${n} locataire${n > 1 ? 's' : ''} : date à renseigner, attestation dépassée ou en ${MOT_CATEGORIE_ALERTE}`,
  placeholderRecherche: 'Rechercher un bien, un locataire',
  titresCategories: TITRES_CATEGORIES_SUIVI,
  aucuneLigne: 'Aucun locataire en place dans un bien en gestion.',
  aucuneDansCategorie: 'Aucun locataire.',
  parametreLecture: 'suiviAssuranceLocataire',
  parametrePastille: 'pastilleAssuranceLocataire',
  evenementModifie: 'svav-assurance-locataire-modifiee',
  pagePleine: '/admin/location/assurance-locataire',
  ecranGestion: 'assurance_locataire',
  regles: REGLES_SUIVIS_ANNUELS,
  destinataire: 'locataire',
  apiEcriture: '/api/admin/location/suivis',
  corpsEcriture: { suivi: 'assurance_locataire' },
  requetePieces: '&suivi=assurance_locataire',
  saisieDate: 'entree',
  libelleEcheance: () => 'Assurance habitation',
  cheminDrive: (_e, annee) => `5 Assurances › Assurance habitation › ${annee}`,
  prochaineEcheance: (e) => occurrenceSuivante(e),
  textes: {
    legendeEcheances: 'Attestation reçue *', dateJustificatif: 'Date de l’attestation *', nouvelleDate: 'Prochaine date anniversaire',
    legendeJustificatif: 'Justificatif (attestation d’assurance habitation) *',
    choisirEcheance: 'Cochez l’attestation reçue.', dateObligatoire: 'La date de l’attestation est obligatoire.',
    dateFuture: 'La date de l’attestation ne peut pas être dans le futur.',
    blocRealises: 'Attestations reçues', realiseLe: 'attestation du', aucunJustificatif: 'Aucune attestation reçue pour ce locataire',
    aucuneEcheance: 'date d’entrée à renseigner', intituleEcheance: 'Assurance', promet: 'Promet d’envoyer l’attestation',
    driveInfobulle: 'Ouvre le dossier de l’assurance dans le Drive du bail (6 Locataires › Bail › 5 Assurances › Assurance habitation › année en cours)',
    driveDepot: 'Déposer aussi l’attestation dans le Drive du bail',
    driveVacant: 'Bien vacant : le dossier Drive de l’assurance est celui du bail.',
    driveChoixTitre: 'Drive — assurance habitation', driveChoixTexte: 'Le dossier de l’assurance dans le Drive du bail, année en cours :',
  },
};

/** 🔴🔴 (Arno, 01/12/2026, 21h28 et 22h52) « Assurance PNO » : une ligne par bien en gestion (vacant compris), au(x) propriétaire(s) ; la date du bloc existant du bien. */
export const CONFIG_ASSURANCE_PNO: ConfigSuivi = {
  cle: 'assurance_pno',
  titre: 'Assurance PNO',
  sousTitre: 'L’attestation annuelle d’assurance propriétaire non occupant des biens en gestion, loués ou vacants : une ligne par bien, la date anniversaire et la périodicité du formulaire du bien, les attestations reçues.',
  infobulle: `Les attestations d’assurance PNO des propriétaires : date anniversaire, ${MOT_CATEGORIE_ALERTE} à 15 jours, attestations dépassées, attestations reçues`,
  detailPastille: (n) => `${n} bien${n > 1 ? 's' : ''} : date à renseigner, attestation dépassée ou en ${MOT_CATEGORIE_ALERTE}`,
  placeholderRecherche: 'Rechercher un bien, un propriétaire',
  titresCategories: TITRES_CATEGORIES_SUIVI,
  aucuneLigne: 'Aucun bien en gestion.',
  aucuneDansCategorie: 'Aucun bien.',
  parametreLecture: 'suiviAssurancePno',
  parametrePastille: 'pastilleAssurancePno',
  evenementModifie: 'svav-assurance-pno-modifiee',
  pagePleine: '/admin/location/assurance-pno',
  ecranGestion: 'assurance_pno',
  regles: REGLES_SUIVIS_ANNUELS,
  destinataire: 'proprietaire',
  apiEcriture: '/api/admin/location/suivis',
  corpsEcriture: { suivi: 'assurance_pno' },
  requetePieces: '&suivi=assurance_pno',
  saisieDate: 'anniversaire',
  libelleEcheance: () => 'Assurance PNO',
  cheminDrive: (_e, annee) => `1 Propriétaire › PNO › ${annee}`,
  prochaineEcheance: (e) => occurrenceSuivante(e),
  textes: {
    legendeEcheances: 'Attestation reçue *', dateJustificatif: 'Date de l’attestation *', nouvelleDate: 'Prochaine date anniversaire',
    legendeJustificatif: 'Justificatif (attestation d’assurance PNO) *',
    choisirEcheance: 'Cochez l’attestation reçue.', dateObligatoire: 'La date de l’attestation est obligatoire.',
    dateFuture: 'La date de l’attestation ne peut pas être dans le futur.',
    blocRealises: 'Attestations reçues', realiseLe: 'attestation du', aucunJustificatif: 'Aucune attestation reçue pour ce bien',
    aucuneEcheance: 'date anniversaire à renseigner', intituleEcheance: 'Assurance PNO', promet: 'Promet d’envoyer l’attestation',
    driveInfobulle: 'Ouvre le dossier de la PNO dans le Drive du bien (1 Propriétaire › PNO › année en cours)',
    driveDepot: 'Déposer aussi l’attestation dans le Drive du bien',
    driveVacant: '', driveChoixTitre: 'Drive — assurance PNO', driveChoixTexte: 'Le dossier de la PNO dans le Drive du bien, année en cours :',
  },
};

/**
 * 🔴🔴 (Arno, 01/12/2026, 21h28) « Taxe foncière » : une ligne par bien en gestion, au(x) propriétaire(s) ; la copie de l'avis.
 * 🔴🔴 (Arno, 02/12/2026, 10h22) son calendrier PROPRE (`calendrierTaxeFonciere`) : le 15/10 de chaque année pour tous, « Alerte » du 15/09 au 15/10, la date du
 * bien en dérogation ; « Propriétaire à renseigner » à la place de « Date à renseigner ».
 */
export const CONFIG_TAXE_FONCIERE: ConfigSuivi = {
  ...CONFIG_ASSURANCE_PNO,
  cle: 'taxe_fonciere',
  titre: 'Taxe foncière',
  sousTitre: 'La copie annuelle de l’avis de taxe foncière des propriétaires des biens en gestion : une ligne par bien, l’échéance du 15 octobre de chaque année (ou la date dérogatoire du bien), les avis reçus.',
  infobulle: `Les avis de taxe foncière des propriétaires : échéance au 15 octobre, ${MOT_CATEGORIE_ALERTE} à partir du 15 septembre, avis en attente, avis reçus`,
  detailPastille: (n) => `${n} bien${n > 1 ? 's' : ''} : propriétaire à renseigner, avis en retard ou en ${MOT_CATEGORIE_ALERTE}`,
  titresCategories: { ...TITRES_CATEGORIES_SUIVI, date_a_renseigner: 'Propriétaire à renseigner' },
  // « Alerte » les 30 jours avant l'échéance (le 15/09 pour le 15/10) : le statut est posé par le calendrier propre, ce seuil le redit
  regles: { ...REGLES_SUIVIS_ANNUELS, joursAlerte: 30 },
  parametreLecture: 'suiviTaxeFonciere',
  parametrePastille: 'pastilleTaxeFonciere',
  evenementModifie: 'svav-taxe-fonciere-modifiee',
  pagePleine: '/admin/location/taxe-fonciere',
  ecranGestion: 'taxe_fonciere',
  corpsEcriture: { suivi: 'taxe_fonciere' },
  requetePieces: '&suivi=taxe_fonciere',
  libelleEcheance: () => 'Taxe foncière',
  cheminDrive: (_e, annee) => `1 Propriétaire › Taxe foncière › ${annee}`,
  textes: {
    ...CONFIG_ASSURANCE_PNO.textes,
    legendeEcheances: 'Avis reçu *', dateJustificatif: 'Date de l’avis *', legendeJustificatif: 'Justificatif (copie de l’avis de taxe foncière) *',
    choisirEcheance: 'Cochez l’avis reçu.', dateObligatoire: 'La date de l’avis est obligatoire.', dateFuture: 'La date de l’avis ne peut pas être dans le futur.',
    blocRealises: 'Avis reçus', realiseLe: 'avis du', aucunJustificatif: 'Aucun avis reçu pour ce bien', intituleEcheance: 'Taxe foncière', promet: 'Promet d’envoyer l’avis',
    nouvelleDate: 'Prochaine échéance', aucuneEcheance: 'propriétaire à renseigner',
    driveInfobulle: 'Ouvre le dossier de la taxe foncière dans le Drive du bien (1 Propriétaire › Taxe foncière › année en cours)',
    driveDepot: 'Déposer aussi l’avis dans le Drive du bien', driveChoixTitre: 'Drive — taxe foncière', driveChoixTexte: 'Le dossier de la taxe foncière dans le Drive du bien, année en cours :',
  },
};

export const CONFIGS_SUIVIS: Readonly<Partial<Record<CleSuivi, ConfigSuivi>>> = { entretiens: CONFIG_ENTRETIENS, assurance_locataire: CONFIG_ASSURANCE_LOCATAIRE,
  assurance_pno: CONFIG_ASSURANCE_PNO, taxe_fonciere: CONFIG_TAXE_FONCIERE };
export const configDuSuivi = (c: unknown): ConfigSuivi | null => (typeof c === 'string' && Object.hasOwn(CONFIGS_SUIVIS, c) ? CONFIGS_SUIVIS[c as CleSuivi] ?? null : null);


/** 🔴 (Arno, 01/12/2026, 21h28) « Taxe foncière — date anniversaire, 15/10 PROPOSÉ par défaut à la saisie » : le prochain 15 octobre (aujourd'hui compris, Paris). */
export function quinzeOctobreProchain(maintenant: Date = new Date()): string {
  const j = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(maintenant);
  const annee = Number(j.slice(0, 4));
  return j <= `${annee}-10-15` ? `${annee}-10-15` : `${annee + 1}-10-15`;
}
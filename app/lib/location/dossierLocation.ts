import { changementsCarte, type CarteApres } from '../gestion/traceFiche';
import type { HonorairesTtcFormulaire } from './suivi/formulaireVersSuivi';
import {
  COMPTES, enCentimes, LIBELLE_COMPTE, LIBELLE_HONORAIRES_BLOC, lignesConditions, MANQUE_HONORAIRES_LOCATAIRE, MANQUE_HONORAIRES_PROPRIETAIRE, MOT_HONORAIRES_LOCATAIRE,
  MOT_HONORAIRES_PROPRIETAIRE, verifierConditions, versEnvoiConditions, type Compte, type ConditionsEntree, type LoyerMensuel, type SaisieConditions,
} from './conditionsEntree';
import { entretiensEnTexte } from './encartBien';
import {
  LIBELLE_CATEGORIE_PRIME, LIBELLE_MODE_APPORTEUR, LIBELLE_ORIGINE_CONTACT, LIBELLE_TYPE_ACTIVITE, verifierActivite,
  type CategoriePrime, type ModePrime, type SaisieActivite,
} from './suivi/suivi';

/**
 * ══ 🔴🔴 « DOSSIER DE LOCATION » — LE FORMULAIRE « NOUVEAU LOCATAIRE » ROUVERT EN MODIFICATION (Arno, 24/10/2026) ════════════════
 * Depuis une ligne de « Locations du mois » rattachée à un bail : les 4 blocs du formulaire « Nouveau locataire », pré-remplis avec
 * les données réelles, et modifiables là où l'outil sait MODIFIER (jamais créer en double) :
 *   ① les locataires du bail (leurs cartes : la fiche de l'annuaire) — les contacts du locataire sont montrés ;
 *   ② le bien loué et ses lots, la date d'entrée — montrés (un bail ne change ni de bien ni de date ici) ; « Caractéristiques du
 *     bien loué » ouvre la fiche du bien ;
 *   ③ les conditions d'entrée, le loyer et les sommes dues (une NOUVELLE version des conditions du bail, l'historique reste), et
 *     l'entretien à prévoir du bien ;
 *   ④ le suivi commercial : la MÊME ligne de suivi, mise à jour (jamais une seconde).
 * « Enregistrer les modifications » montre d'abord les SEULS champs modifiés, par bloc. Ce module est PUR : la lecture, la saisie,
 * et le calcul des changements (le même à l'écran pour le récapitulatif et au serveur pour le journal).
 */
export const ECRAN_DOSSIER = 'Dossier de location (Suivi du mois)' as const;

export interface CarteLocataireDossier {
  id: number; civilite: string | null; prenom: string | null; nom: string; qualite: string | null; adresse: string | null;
  codePostal: string | null; commune: string | null; note: string | null;
  contacts: { id: number; sorte: 'telephone' | 'email'; affichage: string; libelle: string | null }[];
}

/** La saisie du bloc 4, au format de l'écran (`SaisieSuivi` : les montants en texte, les taux en %). */
export type SuiviDossier = SaisieActivite & { categoriePrime: CategoriePrime | null };

/**
 * 🔴🔴 (Arno, 15/12/2026, migration 564) — LES DEUX COMPTES DES HONORAIRES D'UN DOSSIER SANS CONDITIONS D'ENTRÉE : « les dossiers existants sans
 * choix ne sont pas modifiés ni bloqués à l'affichage ; ils doivent le renseigner seulement quand on les modifie ». Les conditions d'entrée restent
 * la source (un dossier qui en a ne lit jamais ceux-ci) ; `null` : non renseigné.
 */
export interface ComptesHonoraires { locataire: Compte | null; proprietaire: Compte | null }
const COTES_COMPTES = [[MOT_HONORAIRES_LOCATAIRE, 'locataire'], [MOT_HONORAIRES_PROPRIETAIRE, 'proprietaire']] as const;
/** Les intitulés des deux comptes, dans le récapitulatif et le journal (les mêmes que ceux de l'encart des conditions d'entrée). */
export const CHAMPS_COMPTES: ReadonlySet<string> = new Set([MOT_HONORAIRES_LOCATAIRE, MOT_HONORAIRES_PROPRIETAIRE]);
const compteValide = (v: unknown): v is Compte => (COMPTES as readonly unknown[]).includes(v);

export interface LectureDossier {
  /** La ligne de suivi lue ; 🔴 (20/11/2026) `null` : le bail en cours lu depuis la fiche du locataire n'a pas encore de ligne (bloc 4 vide). */
  activiteId: number | null; bailId: number; lotId: number;
  /** L'empreinte de tout ce qui est lu : une version différente à l'enregistrement = modifié par ailleurs (conflit). */
  version: string;
  titre: string;
  bien: { id: number; titre: string; famille: string | null };
  /** `chargesCopro` : « Paiement des charges » de chaque lot (migration 400 ; absent sans elle) — la présélection, Arno 25/10/2026. */
  lots: { id: number; libelle: string; chargesCopro?: 'agence' | 'proprietaire' | null }[];
  entree: string | null;
  locataires: CarteLocataireDossier[];
  /** Les contacts du locataire (garants, conjoint…) rattachés au bail : montrés, modifiables depuis leur fiche. */
  contacts: { id: number; libelle: string; qualite: string | null }[];
  /** Les conditions d'entrée du bail (la dernière version) ; `null` : aucune n'a été enregistrée (rien n'est inventé). */
  conditions: { occupationId: number; valeurs: ConditionsEntree; loyer: LoyerMensuel | null; lignesHonoraires: { mot: string; valeur: string }[];
    /** 🔴 Arno (30/11/2026) — les honoraires du formulaire en euros TTC (propriétaire calculé ou saisi, agence) : le bloc 4 les montre. */
    honorairesTtc?: HonorairesTtcFormulaire } | null;
  /**
   * 🔴 Arno (27/10/2026) — sans conditions d'entrée (`conditions` null) : le loyer de départ déjà connu du bail (migration 370), pour
   * PRÉ-REMPLIR le formulaire vide de la « Fiche locataire » ; absent ou `null` : aucun.
   */
  loyerSansConditions?: LoyerMensuel | null;
  /**
   * 🔴🔴 (Arno, 15/12/2026, migration 564) — un dossier SANS conditions d'entrée (`conditions` null) qui a sa ligne de suivi : les deux comptes des
   * honoraires enregistrés sur cette ligne (`null` : non renseigné). Absent : le dossier a ses conditions (elles font foi), n'a pas de ligne, ou la
   * base n'a pas la 564.
   */
  comptesLigne?: ComptesHonoraires;
  /** L'entretien à prévoir du BIEN (logement, local) ; `null` : sans objet (parking, cave) ou base d'avant la 379. */
  entretien: { aPrevoir: boolean | null; entretiens: { sorte: string; nom?: string | null; dateAnniversaire?: string | null; periodiciteMois?: number }[] } | null;
  suivi: SuiviDossier;
}

export interface SaisieDossier {
  version: string;
  /** Les seuls champs modifiés de chaque carte de locataire modifiée. */
  locataires: { id: number; champs: CarteApres }[];
  conditions: SaisieConditions | null;
  /**
   * 🔴 Arno (27/10/2026) — CRÉATION des conditions d'un bail qui n'en a pas (« Fiche locataire ») : le montant des honoraires
   * propriétaire SAISI À LA MAIN (€ TTC), comme « Nouveau locataire » ; absent : le calcul au barème.
   */
  honorairesSaisis?: string;
  entretien: { aPrevoir: boolean | null; entretiens: { sorte: string; nom?: string; dateAnniversaire: string; periodiciteMois?: number }[] } | null;
  suivi: SuiviDossier;
  /** 🔴🔴 (Arno, 15/12/2026, 564) — les deux comptes d'un dossier SANS conditions d'entrée (`LectureDossier.comptesLigne`) ; absent : inchangés. */
  comptes?: ComptesHonoraires;
}

export interface ChangementDossier { bloc: 1 | 3 | 4; champ: string; avant: string; apres: string }
export const TITRE_BLOC: Record<ChangementDossier['bloc'], string> = { 1: 'Le ou les locataires', 3: 'Conditions d’entrée et sommes dues', 4: 'Suivi commercial' };

/** Les noms à montrer pour un identifiant (négociateur, collègue, apporteur). */
export interface NomsDossier { negociateur: (id: number) => string; collegue: (id: number) => string; apporteur: (id: number) => string }

const vide = (x: string): string => (x === '' ? '(vide)' : x);
const euros = (x: number | null): string => (x === null ? '' : `${x.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`.replace(/[  ]/g, ' '));
const pct = (x: number | null): string => (x === null ? '' : `${Number((x * 100).toPrecision(12)).toLocaleString('fr-FR', { maximumFractionDigits: 6 })} %`);
const ouiNon = (b: boolean): string => (b ? 'Oui' : 'Non');
const dateFr = (iso: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso);
const MOT_PRIME: Record<ModePrime, string> = { regle: 'Règle de l’agence', personnalise: 'Personnalisé', aucune: 'Aucune' };

/** Le loyer saisi (texte) → centimes ; illisible → `undefined` (la vérification le refusera). PUR. */
export function loyerDeLaSaisieDossier(l: { principal: string; provisions: string }): LoyerMensuel | undefined {
  const p = enCentimes(l.principal);
  const c = enCentimes(l.provisions);
  if (p === undefined || c === undefined) return undefined;
  return { principal: p, provisions: c };
}

/** Les lignes par intitulé ; un intitulé répété (« Dépôt de garantie » : le choix, puis le montant dû) garde les deux. PUR. */
function parIntitule(l: readonly { mot: string; valeur: string }[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const x of l) m.set(m.has(x.mot) ? `${x.mot} — montant` : x.mot, x.valeur);
  return m;
}

/**
 * Les SEULS champs modifiés, par bloc, « Champ : ancienne → nouvelle ». Les deux côtés passent par les MÊMES vérifications (les
 * mêmes normalisations) : une valeur identique écrite autrement n'est pas un changement. PUR.
 */
export function changementsDossier(lu: LectureDossier, s: SaisieDossier, noms: NomsDossier): ChangementDossier[] {
  const sortie: ChangementDossier[] = [];
  // ① Les locataires.
  for (const l of s.locataires) {
    const carte = lu.locataires.find((x) => x.id === l.id);
    if (carte === undefined) continue;
    const qui = [carte.nom, carte.prenom].filter((x) => x).join(' ');
    for (const c of changementsCarte(carte, l.champs)) sortie.push({ bloc: 1, champ: `${qui} — ${c.champ}`, avant: c.avant, apres: c.apres });
  }
  // ③ Les conditions d'entrée (lues comme sur la fiche : une ligne par information) et l'entretien du bien.
  // 🔴 Arno (27/10/2026) — un bail SANS conditions (création, « Fiche locataire ») : chaque information renseignée part de « (vide) ».
  if (lu.conditions === null && s.conditions !== null) {
    const v = verifierConditions(versEnvoiConditions(s.conditions), { complet: true });
    const loyer = loyerDeLaSaisieDossier(s.conditions.loyer);
    if (v.ok && loyer !== undefined) {
      for (const [mot, b] of parIntitule(lignesConditions(v.valeurs, null, loyer))) if (b !== '') sortie.push({ bloc: 3, champ: mot, avant: '(vide)', apres: b });
    }
  }
  if (lu.conditions !== null && s.conditions !== null) {
    const v = verifierConditions(versEnvoiConditions(s.conditions));
    const loyer = loyerDeLaSaisieDossier(s.conditions.loyer);
    if (v.ok && loyer !== undefined) {
      const avant = parIntitule(lignesConditions(lu.conditions.valeurs, null, lu.conditions.loyer));
      const apres = parIntitule(lignesConditions(v.valeurs, null, loyer));
      for (const mot of new Set([...avant.keys(), ...apres.keys()])) {
        const a = avant.get(mot) ?? '';
        const b = apres.get(mot) ?? '';
        if (a !== b) sortie.push({ bloc: 3, champ: mot, avant: vide(a), apres: vide(b) });
      }
    }
  }
  // 🔴🔴 (Arno, 15/12/2026, 564) un dossier SANS conditions d'entrée : ses deux comptes d'honoraires (sur sa ligne du Suivi), « (vide) » s'il n'en a pas.
  if (lu.conditions === null && s.conditions === null && lu.comptesLigne !== undefined && s.comptes !== undefined) {
    for (const [champ, cote] of COTES_COMPTES) {
      const a = lu.comptesLigne[cote];
      const b = compteValide(s.comptes[cote]) ? s.comptes[cote] : null;
      if (a !== b) sortie.push({ bloc: 3, champ, avant: a === null ? '(vide)' : LIBELLE_COMPTE[a], apres: b === null ? '(vide)' : LIBELLE_COMPTE[b] });
    }
  }
  if (lu.entretien !== null && s.entretien !== null) {
    const a = lu.entretien.aPrevoir;
    const b = s.entretien.aPrevoir;
    if (a !== b) sortie.push({ bloc: 3, champ: 'Entretien à prévoir', avant: a === null ? '(vide)' : ouiNon(a), apres: b === null ? '(vide)' : ouiNon(b) });
    const ta = entretiensEnTexte(a === true ? lu.entretien.entretiens : []);
    const tb = entretiensEnTexte(b === true ? s.entretien.entretiens : []);
    if (ta !== tb) sortie.push({ bloc: 3, champ: 'Entretiens', avant: vide(ta), apres: vide(tb) });
  }
  // ④ Le suivi commercial : les deux côtés vérifiés de la même façon, puis comparés champ par champ.
  sortie.push(...changementsSuivi(lu.suivi, s.suivi, noms));
  return sortie;
}

/**
 * Les champs du bloc 4, lus comme au récapitulatif (une entrée par champ, dans l'ordre de l'écran), après la MÊME vérification que
 * l'enregistrement ; `null` : une saisie illisible (date absente, montant illisible…). PUR.
 */
export function champsSuivi(s: SuiviDossier, noms: NomsDossier): [string, string][] | null {
  const v = verifierActivite(s, { origineObligatoire: false });
  if (!v.ok) return null;
  const a = v.valeurs;
  const nom = (f: (id: number) => string, id: number | null): string => (id === null ? '' : f(id));
  return [
    ['Date de signature du bail', dateFr(a.dateSignature)],
    ['Nature', LIBELLE_TYPE_ACTIVITE[a.type]],
    ['Négociateur', nom(noms.negociateur, a.negociateurId)],
    ['Relocation (portefeuille de gestion)', ouiNon(a.avecGestion)],
    ['Nouveau mandat de gestion signé (prime)', ouiNon(a.mandatGestion)],
    ['Prime de gestion', a.primeMode === null ? '' : MOT_PRIME[a.primeMode]],
    ['Prime de gestion — montant', euros(a.primeMontant)],
    ['Type de bien', s.categoriePrime === null ? '' : LIBELLE_CATEGORIE_PRIME[s.categoriePrime]],
    ['Honoraires propriétaire HT', euros(a.honoProprietaireHt)],
    ['Honoraires locataire HT', euros(a.honoLocataireHt)],
    ['Origine du contact', a.origineContact === null ? '' : LIBELLE_ORIGINE_CONTACT[a.origineContact]],
    ['Origine personnalisée', a.origineContactPrecision ?? ''],
    ['Collègue', nom(noms.collegue, a.collegueId)],
    ['Apporteur', nom(noms.apporteur, a.apporteurId)],
    ['Taux de l’apporteur', pct(a.apporteurTaux)],
    ['Honoraires d’apporteur', euros(a.commissionApporteur)],
    ['Commission d’apporteur', a.apporteurMode === null ? '' : LIBELLE_MODE_APPORTEUR[a.apporteurMode]],
    ['Taux de l’apporteur sur la gestion', pct(a.apporteurTauxGestion)],
  ];
}

/**
 * Les SEULS champs modifiés du bloc 4 (« Champ : ancienne → nouvelle »), le même calcul pour le Dossier de location et la « Fiche
 * locataire ». `avant` null : aucune ligne de suivi n'existe encore (création) — chaque champ renseigné part de « (vide) ». Une saisie
 * illisible d'un côté : aucun changement (l'enregistrement la refuse de toute façon). PUR.
 */
export function changementsSuivi(avant: SuiviDossier | null, apres: SuiviDossier, noms: NomsDossier): ChangementDossier[] {
  const a = avant === null ? [] : champsSuivi(avant, noms);
  const b = champsSuivi(apres, noms);
  if (a === null || b === null) return [];
  const lus = new Map(a);
  return b.flatMap(([mot, y]) => { const x = lus.get(mot) ?? ''; return x !== y ? [{ bloc: 4 as const, champ: mot, avant: vide(x), apres: vide(y) }] : []; });
}

/** Le motif d'une saisie que le serveur refuserait (vérifiée AVANT tout envoi, et au serveur avant toute écriture). PUR. */
/**
 * 🔴🔴 (Arno, 15/12/2026) « Les dossiers existants sans choix ne sont pas modifiés ni bloqués à l'affichage ; ils doivent le renseigner seulement
 * quand on les modifie » : ce qui manque des deux comptes d'honoraires d'un dossier SANS conditions d'entrée, au moment d'enregistrer son Dossier de
 * location (la saisie, sinon la valeur lue). Rien pour un dossier qui a ses conditions (elles portent les deux choix, obligatoires), ni pour un
 * « Mandat de gestion seul » (aucun honoraire de location, règle 430), ni sans la 564. Vide : rien ne manque. PUR.
 */
export function manquesComptesDossier(lu: LectureDossier, s: SaisieDossier): string[] {
  if (lu.conditions !== null || s.conditions !== null || lu.comptesLigne === undefined || s.suivi.type === 'gestion_seule') return [];
  const c = s.comptes ?? lu.comptesLigne;
  return [...(compteValide(c.locataire) ? [] : [MANQUE_HONORAIRES_LOCATAIRE]), ...(compteValide(c.proprietaire) ? [] : [MANQUE_HONORAIRES_PROPRIETAIRE])];
}

export function refusDossier(lu: LectureDossier, s: SaisieDossier,
  /**
   * Le serveur : l'indice (423) et le paiement des charges (400) exigés quand la base les a, même si la saisie ne les porte pas. 🔴🔴 (Arno,
   * 15/12/2026) `comptes` : le DOSSIER DE LOCATION exige les deux comptes d'honoraires d'un dossier sans conditions d'entrée (`manquesComptesDossier`).
   */
  exiger: { indice?: boolean; charges?: boolean; suivi?: boolean; comptes?: boolean } = {}): string | null {
  // 🔴 Arno (27/10/2026) — et à la CRÉATION des conditions d'un bail qui n'en a pas (« Fiche locataire ») : les mêmes exigences.
  if (s.conditions !== null) {
    // 🔴 Arno (25/10/2026) — à l'ENREGISTREMENT, le dossier complet (loyer, dépôt, honoraires agence, indice, paiement des charges) ; un
    // dossier ancien incomplet s'ouvre et se lit toujours : seule cette vérification, au moment d'enregistrer, l'exige.
    const v = verifierConditions(versEnvoiConditions(s.conditions), { complet: true, indice: exiger.indice, charges: exiger.charges });
    if (!v.ok) return v.motif;
    if (loyerDeLaSaisieDossier(s.conditions.loyer) === undefined) return 'Loyer mensuel : un montant en euros, au centime (ex. 1 180,50).';
  }
  if (exiger.comptes === true) {
    const m = manquesComptesDossier(lu, s);
    if (m.length > 0) return `${LIBELLE_HONORAIRES_BLOC} — reste à renseigner : ${m.join(' · ')}`;
  }
  // 🔴 Arno (25/10/2026) — « Fiche locataire » : le bloc 4 n'y est pas (`suivi: false`) — il n'est ni écrit ni exigé depuis cet écran.
  if (exiger.suivi === false) return null;
  const v = verifierActivite(s.suivi, { origineObligatoire: true });
  return v.ok ? null : v.motif;
}

/** Le titre de la modale : « Dossier de location — <locataires> — <adresse du bien> ». PUR. */
export function titreDossier(locataires: readonly { nom: string; prenom: string | null }[], adresse: string): string {
  const noms = locataires.map((l) => [l.nom, l.prenom].filter((x) => x).join(' ')).join(', ');
  return `Dossier de location — ${noms || 'locataire inconnu'} — ${adresse || 'bien'}`;
}

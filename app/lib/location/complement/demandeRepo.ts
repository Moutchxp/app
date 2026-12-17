/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — CRÉER UNE DEMANDE, LIRE CE QUI MANQUE (code INTERNE, connexion normale ; Arno, 05/12/2026) ══════════════════
 *
 * La demande vise UN propriétaire du bien (jamais plusieurs) : ses propres champs d'identité et ceux du bien, jamais ceux d'un autre
 * copropriétaire. Le serveur recalcule ce qui manque EN BASE et ne garde, parmi les clés cochées, que celles qui sont envoyables ET
 * encore vides. Le jeton (256 bits) n'est gardé qu'en empreinte ; le lien n'existe que dans le mail. La copie au collaborateur a son lien
 * désactivé. Sans le rôle public en service, aucune demande n'est créée.
 */
import { query, withTransaction } from '../../db/client';
import { clotureConnueDuLot } from './clotureComptesRepo';
import type { Auteur } from '../../gestion/gestes';
import { adresseApplication } from '../../gestion/adresseApplication';
import { modifierPersonne } from '../../gestion/annuaireEditionRepo';
import { DPE_NON_SOUMIS, familleDuLotOuImport } from '../bienComplet';
import { emailDeLAuteur } from '../mailPortefeuilleRepo';
import { clesDemandables, clesDigicodesManquants, descripteur, manquesBien, manquesProprietaire, proposablesDuBien, validerValeur, type AdresseSaisie, type EtatBien } from './catalogue';
import { digicodesPourBien } from '../../gestion/digicodesBienRepo';
import { envoyerMailComplement, signatureGestion, type IssueMail, type MailComplement } from './envoi';
import { genererJeton, SQL_SANS_ECHEANCE } from './jeton';
import { noterPreRemplissage, preRemplissageAgo } from './ecartAgoRepo';
import type { IssueClassement, SorteClassement } from './boiteGestionRepo';
import { identificationDuBien, noterBienPublic } from './identificationBienRepo';
import { htmlDemande, objetDemande, texteDemande, type DonneesMailDemande } from './mails';
import { complementDisponible } from './publicRepo';
import { CIVILITES_CHOIX, sorteCivilite } from './style';
import { manquesAnnexesEnBase, traduireClesAnnexes } from './annexesRepo';
import { garderMailComplement, refMail } from './historiqueBienRepo';
import { cleEntretien } from './pieces';
import { colonneExisteMemo } from '../sondeLocation';
import { JOURS_ALERTE_ENTRETIEN } from '../suiviEntretien';
import type { SorteEntretien } from '../entretien';
import { immeubleAgDuLot, lireAg, lireProchaineAg } from '../immeubleAgRepo';
import { historiqueTaxeFonciere } from '../taxeFonciereRepo';
import { derniereTf } from '../taxeFonciere';

export const MOTIF_INDISPONIBLE = 'La page sécurisée des compléments n’est pas en service sur ce serveur (rôle PostgreSQL « svav_complement » à poser, docs/COMPLEMENT_PROPRIETAIRE.md § 9) : aucune demande ne peut être envoyée.';

export interface IdentiteProprietaire { id: number; nom: string; prenom: string | null; civilite?: string | null; adresse: string | null; telephones: number; emails: string[] }

const SQL_IDENTITE = `SELECT p.id::text AS id, coalesce(nullif(btrim(p.nom), ''), p.nom_complet, '') AS nom, nullif(btrim(p.prenom), '') AS prenom, nullif(btrim(p.civilite), '') AS civilite,
    nullif(concat_ws(', ', nullif(btrim(p.adresse), ''), nullif(btrim(concat_ws(' ', p.code_postal, p.commune)), '')), '') AS adresse,
    nullif(btrim(p.adresse), '') IS NOT NULL AS a_adresse,
    (SELECT count(*)::int FROM gestion_annuaire_contact c WHERE c.sujet = 'proprietaire' AND c.sujet_id = p.id AND c.sorte = 'telephone'
       AND c.absent_le IS NULL AND c.archive_le IS NULL AND btrim(c.valeur) <> '') AS telephones,
    coalesce((SELECT array_agg(c.valeur ORDER BY c.rang, c.id) FROM gestion_annuaire_contact c WHERE c.sujet = 'proprietaire' AND c.sujet_id = p.id
       AND c.sorte = 'email' AND c.absent_le IS NULL AND c.archive_le IS NULL AND btrim(c.valeur) <> ''), '{}') AS emails
  FROM gestion_annuaire_proprietaire p`;

type LigneIdentite = { id: string; nom: string; prenom: string | null; civilite: string | null; adresse: string | null; a_adresse: boolean; telephones: number; emails: string[] };
const versIdentite = (r: LigneIdentite): IdentiteProprietaire => ({ id: Number(r.id), nom: r.nom, prenom: r.prenom, civilite: r.civilite, adresse: r.a_adresse ? r.adresse : null,
  telephones: r.telephones, emails: r.emails });

/** L'identité (pour la complétude) des propriétaires demandés, dans l'ordre demandé. */
export async function identites(ids: readonly number[]): Promise<IdentiteProprietaire[]> {
  if (ids.length === 0) return [];
  const { rows } = await query<LigneIdentite>(`${SQL_IDENTITE} WHERE p.id = ANY($1::bigint[]) AND p.supprime_le IS NULL`, [ids]);
  return ids.map((id) => rows.find((r) => Number(r.id) === id)).filter((r): r is LigneIdentite => r !== undefined).map(versIdentite);
}

/** Les propriétaires ACTUELS d'un bien (le principal d'abord, puis les co-propriétaires dans leur ordre). */
export async function proprietairesDuLot(lotId: number): Promise<number[]> {
  const { rows } = await query<{ id: string }>(`
    SELECT x.id::text FROM (
      SELECT lo.proprietaire_id AS id, -1 AS rang FROM gestion_annuaire_lot lo WHERE lo.id = $1 AND lo.proprietaire_id IS NOT NULL
      UNION ALL
      SELECT lp.proprietaire_id, coalesce(lp.rang, 0) FROM gestion_annuaire_lot_proprietaire lp WHERE lp.lot_id = $1 AND lp.jusqu_a IS NULL
    ) x GROUP BY x.id ORDER BY min(x.rang), x.id`, [lotId]);
  return rows.map((r) => Number(r.id));
}

export interface LotLu { id: number; adresse: string | null; etat: EtatBien; commentaire: string | null }

/** Ce que la fiche du bien porte, pour la complétude (et l'adresse publique de la demande). */
export async function lireLot(lotId: number): Promise<LotLu | null> {
  const { rows } = await query<Record<string, unknown>>(`SELECT id::text, adresse, code_postal, commune, categorie, nature, type_bien, etage, porte, ascenseur, type_logement,
      type_local, parking_type, parking_situation, meuble, nombre_pieces, surface_habitable_m2::text, surface_carrez_m2::text, surface_m2::text, copropriete,
      num_lot_copro, id_fiscal, syndic_id::text, charges_copro, epoque_construction, chauffage, dpe_classe, dpe_date::text, dpe_non_soumis, assurance_pno,
      pno_date_anniversaire::text, entretien_a_prevoir, commentaire, batiment, escalier, precision_acces, surface_exterieure_m2::text, immeuble,
      ${(await colonneExisteMemo('gestion_annuaire_lot', 'tf_date_anniversaire')) ? 'tf_date_anniversaire::text' : 'NULL::text'} AS tf_date_anniversaire,
      -- 🔴 (05/12/2026) le digicode est CONNU s'il est au registre de l'immeuble (478) ou sur l'ancienne colonne du bien
      (digicode_code IS NOT NULL AND btrim(digicode_code) <> '') OR digicode IS FALSE
        OR (to_regclass('public.gestion_digicode') IS NOT NULL AND EXISTS (SELECT 1 FROM gestion_digicode g WHERE g.annule_le IS NULL AND (g.lot_id = gestion_annuaire_lot.id OR g.adresse_cle = gestion_annuaire_lot.immeuble))) AS digicode_connu
    FROM gestion_annuaire_lot WHERE id = $1`, [lotId]);
  const r = rows[0];
  if (r === undefined) return null;
  const t = (k: string): string | null => (typeof r[k] === 'string' && (r[k] as string).trim() !== '' ? (r[k] as string) : null);
  const b = (k: string): boolean | null => (typeof r[k] === 'boolean' ? (r[k] as boolean) : null);
  const ligne2 = [t('code_postal'), t('commune')].filter((x) => x !== null).join(' ');
  return {
    id: lotId,
    adresse: t('adresse') === null ? null : [t('adresse'), ligne2].filter((x) => x !== null && x !== '').join(', '),
    commentaire: t('commentaire'),
    etat: {
      // 🔴 (Arno, 14/12/2026) un bien importé (catégorie vide) a la famille que dit sa nature : sans elle, rien ne lui était demandé (« complète » à tort)
      famille: familleDuLotOuImport({ categorie: t('categorie'), nature: t('nature'), typeBien: t('type_bien') }),
      etage: t('etage'), porte: t('porte'), ascenseur: b('ascenseur'), typeLogement: t('type_logement'), typeLocal: t('type_local'), parkingType: t('parking_type'),
      parkingSituation: t('parking_situation'), meuble: b('meuble'), nombrePieces: r.nombre_pieces ?? null, surfaceHabitableM2: t('surface_habitable_m2'),
      surfaceCarrezM2: t('surface_carrez_m2'), surfaceM2: t('surface_m2'), copropriete: b('copropriete'), numLotCopro: t('num_lot_copro'), idFiscal: t('id_fiscal'),
      syndic: t('syndic_id'), chargesCopro: t('charges_copro'), epoqueConstruction: t('epoque_construction'), chauffage: t('chauffage'),
      dpeClasse: r.dpe_non_soumis === true ? DPE_NON_SOUMIS : t('dpe_classe'), dpeDate: t('dpe_date'), assurancePno: b('assurance_pno'),
      pnoDateAnniversaire: t('pno_date_anniversaire'), entretien: b('entretien_a_prevoir'),
      batiment: t('batiment'), escalier: t('escalier'), precisionAcces: t('precision_acces'), surfaceExterieureM2: t('surface_exterieure_m2'),
      // 🔴 (Arno, 14/12/2026 : « AUCUN champ vide ne doit être ignoré ») le n° de place d'un parking (sa « porte ») ; l'échéance du suivi de la taxe foncière
      numeroPlace: t('porte'), tfEcheance: t('tf_date_anniversaire'),
      digicode: r.digicode_connu === true ? 'connu' : null,
      derniereAg: await (async () => { const i = await immeubleAgDuLot(lotId).catch(() => null); return i === null ? null : await lireAg(i.cle).catch(() => null); })(),
      // 🔴 (Arno, 14/12/2026, bloc « Assemblée générale (AGO) ») la prochaine AGO officielle à venir ; sans l'historique des AG : non lue (`undefined`)
      ...(await (async () => {
        const i = await immeubleAgDuLot(lotId).catch(() => null);
        const p = i === null ? null : await lireProchaineAg(i.cle).catch(() => undefined);
        return p === undefined ? {} : { agoProchaine: p };
      })()),
      ...(await (async () => { const tf = derniereTf(await historiqueTaxeFonciere(lotId).catch(() => []));
        return tf === null ? { taxeFonciereMontant: null, taxeFonciereAnnee: null } : { taxeFonciereMontant: tf.montant, taxeFonciereAnnee: tf.annee }; })()),
    },
  };
}

/** Les clés qui manquent EN BASE pour ce propriétaire et ce bien. */
export async function manquesEnBase(lot: LotLu | null, proprietaireId: number): Promise<Set<string>> {
  const [p] = await identites([proprietaireId]);
  return new Set([
    ...(p === undefined ? [] : manquesIdentite(p)),
    ...(lot === null ? [] : await manquesDuBienEnBase(lot)),
  ]);
}

/**
 * 🔴🔴 (Arno, 14/12/2026) LES PROPOSABLES du bien : la dernière et la prochaine AGO (même quand la fiche les a, « pour pouvoir le redemander chaque année »),
 * le décompte de charges (seulement avec les pièces jointes en service : son document est obligatoire). Aucun sans bien.
 */
export async function proposablesEnBase(lot: LotLu | null): Promise<Set<string>> {
  if (lot === null) return new Set();
  const decompte = await colonneExisteMemo('location_complement_piece', 'cle_stockage');
  // 🔴🔴 (Arno, 15/12/2026) la date de clôture des comptes : demandée SEULEMENT si la copropriété ne l'a pas
  return new Set(proposablesDuBien(lot.etat, { decompte, clotureConnue: decompte ? await clotureConnueDuLot(lot.id) : true }));
}

/**
 * 🔴🔴 (15/12/2026) LES RUBRIQUES QUI SE DEMANDENT : les manques de la fiche ET les proposables — le MÊME calcul à la création (étape 3), à « Redemander » et
 * à « Modifier les informations demandées ». CE QU'IL Y AVAIT : ces deux gestes ne gardaient que les manques — le décompte et les AGO d'une demande en étaient
 * retirés sans un mot (« Modifier »), ou ne pouvaient pas être redemandés (« Plus rien à demander »).
 */
export async function demandablesEnBase(lot: LotLu | null, proprietaireId: number): Promise<Set<string>> {
  return new Set([...await manquesEnBase(lot, proprietaireId), ...await proposablesEnBase(lot)]);
}

/** Les champs d'identité qui manquent à un propriétaire (prénom, adresse de résidence, téléphone, e-mail). PUR. */
export const manquesIdentite = (p: IdentiteProprietaire): string[] =>
  manquesProprietaire({ prenom: p.prenom, adresse: p.adresse, telephones: p.telephones, emails: p.emails.length });

/**
 * Les clés du BIEN qui manquent en base, annexes comprises (envoyables ou non). 🔴 (Arno, 14/12/2026) le MÊME calcul pour la création d'une demande et
 * pour le sélecteur « Complément propriétaire » de la fiche du bien et de l'écran Compléments : un seul mécanisme.
 */
export async function manquesDuBienEnBase(lot: LotLu): Promise<string[]> {
  // 🔴🔴 (Arno, 14/12/2026) le digicode : une rubrique par ENTRÉE sans code de la fiche (la base unique des digicodes) ; sans elle, le champ d'avant
  const entrees = await manquesDigicodesEnBase(lot.id);
  return [
    ...manquesBien(lot.etat).filter((c) => entrees === null || c !== 'digicode'),
    ...(entrees ?? []),
    // 🔴 (Arno, 05/12/2026) les annexes du bien : tout ce qui leur manque se demande aussi
    ...await manquesAnnexesEnBase(lot.id, typeof lot.etat.copropriete === 'boolean' ? lot.etat.copropriete : null),
    // 🔴 (Arno, 14/12/2026) les entretiens du bien dont la date manque ou arrive (le même seuil que le module Entretiens) : leur attestation se demande
    ...await manquesEntretiensEnBase(lot.id),
  ];
}

/**
 * 🔴🔴 (Arno, 14/12/2026 : « le digicode devient demandable (un code par entrée affichée sur la fiche, ou « pas de digicode ») ») — les entrées SANS CODE
 * de la fiche (`digicodesPourBien`, ce que montre la fiche du bien) ; `null` sans la base unique des digicodes (478) : le champ « digicode » d'avant.
 * LECTURE SEULE.
 */
export async function manquesDigicodesEnBase(lotId: number): Promise<string[] | null> {
  const d = await digicodesPourBien({ lotId }).catch(() => null);
  if (d === null) return null;
  return clesDigicodesManquants({ commun: d.adresse.commun, batiments: d.adresse.batiments, connus: d.connus });
}

/**
 * 🔴🔴 (Arno, 14/12/2026) « les attestations d'entretien diverses » : les entretiens EN COURS du bien (le module Entretiens) dont la date anniversaire est à
 * renseigner, dépassée ou dans la fenêtre d'alerte (45 jours) — une information chacun (`pieces.cleEntretien`) : la date du dernier entretien et son
 * attestation. Sans le module en base : rien. LECTURE SEULE.
 */
export async function manquesEntretiensEnBase(lotId: number): Promise<string[]> {
  if (!(await colonneExisteMemo('gestion_lot_entretien', 'retire_le'))) return [];
  const { rows } = await query<{ id: string; sorte: SorteEntretien; nom: string | null }>(
    `SELECT id::text, sorte, nom FROM gestion_lot_entretien WHERE lot_id = $1 AND retire_le IS NULL
        AND (date_anniversaire IS NULL OR date_anniversaire <= (now() AT TIME ZONE 'Europe/Paris')::date + $2::int) ORDER BY id`, [lotId, JOURS_ALERTE_ENTRETIEN])
    .catch(() => ({ rows: [] as { id: string; sorte: SorteEntretien; nom: string | null }[] }));
  return rows.filter((r) => r.sorte === 'chaudiere' || r.sorte === 'ramonage' || r.sorte === 'autre').map((r) => cleEntretien({ id: Number(r.id), sorte: r.sorte, nom: r.nom }));
}

/* ══ COMPLÉTER L'IDENTITÉ D'UN PROPRIÉTAIRE (seulement ce qui est VIDE ; une coordonnée s'AJOUTE) ══════════════════════════════════════════ */

export interface ValeursIdentite { prenom?: string; adresseResidence?: AdresseSaisie; telephone?: string; email?: string }
export interface IssueIdentite { ecrits: string[]; proposes: string[]; motifs: string[] }

export async function completerIdentite(proprietaireId: number, v: ValeursIdentite, auteur: Auteur): Promise<IssueIdentite> {
  const issue: IssueIdentite = { ecrits: [], proposes: [], motifs: [] };
  const [p] = await identites([proprietaireId]);
  if (p === undefined) return { ...issue, proposes: Object.keys(v), motifs: ['Fiche du propriétaire introuvable.'] };
  const { rows: coord } = await query<{ sorte: 'telephone' | 'email'; valeur: string; libelle: string | null }>(
    `SELECT sorte, coalesce(nullif(valeur_brute, ''), valeur) AS valeur, libelle FROM gestion_annuaire_contact
      WHERE sujet = 'proprietaire' AND sujet_id = $1 AND absent_le IS NULL AND archive_le IS NULL AND sorte IN ('telephone', 'email') ORDER BY rang, id`, [proprietaireId]);
  // 1. Les champs simples, un par un (un refus n'empêche pas les autres) : seulement s'ils sont VIDES en base.
  const essayer = async (cle: string, champs: Parameters<typeof modifierPersonne>[2]): Promise<void> => {
    const r = await modifierPersonne('proprietaire', proprietaireId, champs, auteur).catch((e: unknown) => ({ etat: 'refus' as const, motif: (e as Error).message }));
    if (r.etat === 'ok') issue.ecrits.push(cle);
    else { issue.proposes.push(cle); issue.motifs.push('motif' in r ? r.motif : `${cle} : non enregistré.`); }
  };
  if (v.prenom !== undefined) { if (p.prenom === null) await essayer('prenom', { prenom: v.prenom }); else issue.proposes.push('prenom'); }
  if (v.adresseResidence !== undefined) {
    if (p.adresse === null) await essayer('adresseResidence', { adresse: v.adresseResidence.voie, codePostal: v.adresseResidence.codePostal, commune: v.adresseResidence.commune });
    else issue.proposes.push('adresseResidence');
  }
  // 2. Les coordonnées : AJOUTÉES à la liste existante (jamais à la place d'une autre).
  const ajouts: { sorte: 'telephone' | 'email'; valeur: string; libelle: string }[] = [];
  if (v.telephone !== undefined) ajouts.push({ sorte: 'telephone', valeur: v.telephone, libelle: '' });
  if (v.email !== undefined && !coord.some((c) => c.sorte === 'email' && c.valeur.trim().toLowerCase() === v.email!.trim().toLowerCase())) {
    ajouts.push({ sorte: 'email', valeur: v.email, libelle: '' });
  }
  if (ajouts.length > 0) {
    const liste = [...coord.map((c) => ({ sorte: c.sorte, valeur: c.valeur, libelle: c.libelle ?? '' })), ...ajouts];
    const r = await modifierPersonne('proprietaire', proprietaireId, { coordonnees: liste }, auteur).catch((e: unknown) => ({ etat: 'refus' as const, motif: (e as Error).message }));
    const cles = ajouts.map((a) => a.sorte);
    if (r.etat === 'ok') issue.ecrits.push(...cles);
    else { issue.proposes.push(...cles); issue.motifs.push('motif' in r ? r.motif : 'Coordonnées non enregistrées.'); }
  }
  return issue;
}

/* ══ CRÉER LA DEMANDE ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

export interface SaisieDemande {
  lotId: number | null;
  /** le destinataire : son identifiant, ou (bien créé avec ses propriétaires dans la même page) son nom parmi ceux du bien */
  destinataire: { id?: number | null; nom?: string | null };
  /** l'adresse saisie dans la modale quand la fiche n'en a aucune (elle est alors ajoutée à la fiche) ; sinon l'une des siennes */
  email: string | null;
  champs: readonly unknown[];
  rythmeJours: unknown;
  relancesMax: unknown;
  message: unknown;
  /** 🔴 (Arno, 05/12/2026) la civilité choisie dans la modale quand la fiche n'en a pas (« M. », « Mme », « Sté ») : enregistrée sur la fiche */
  civilite?: unknown;
  /** 🔴 (Arno, 14/12/2026) d'où part la demande (absente : la fin d'une saisie — « Nouveau bien », « Nouveau propriétaire », « Modifier le bien ») ; notée au journal */
  origine?: unknown;
}

/** 🔴 (Arno, 14/12/2026) « déclenchable à n'importe quel moment » : les trois portes d'un même mécanisme. */
export const ORIGINES_DEMANDE = ['fin_de_saisie', 'fiche_bien', 'ecran_complements'] as const;
export type OrigineDemande = (typeof ORIGINES_DEMANDE)[number];
/** La provenance d'une demande (inconnue ou absente : la fin d'une saisie, comme avant). PUR. */
export const origineDemande = (brut: unknown): OrigineDemande =>
  (ORIGINES_DEMANDE as readonly unknown[]).includes(brut) ? brut as OrigineDemande : 'fin_de_saisie';

/** 🔴 (Arno, 05/12/2026) la salutation exige la civilité : sans elle, la demande ne part pas (jamais « Bonjour, » seul vers un particulier). */
export const MOTIF_CIVILITE_MANQUANTE = 'Choisissez la civilité du propriétaire (Monsieur, Madame ou Société) : le mail le salue par son nom.';

export type IssueDemande =
  | { etat: 'ok'; data: { demandeId: number; prenom: string | null; nom: string; email: string; champs: string[]; copie: boolean; copieA: string | null; redirige: boolean } }
  | { etat: 'refus'; motif: string }
  | { etat: 'echec_mail'; motif: string; demandeId: number };

const normaliserNom = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export const RYTHMES = [1, 2, 3, 4, 5, 6, 7] as const;
/** Le rythme et le plafond saisis : 1 à 7 jours ; 1 à 100 relances, ou `null` (sans limite). PUR. */
export function lireRythme(rythme: unknown, max: unknown): { ok: true; rythme: number; max: number | null } | { ok: false; motif: string } {
  const r = Number(rythme);
  if (!Number.isInteger(r) || r < 1 || r > 7) return { ok: false, motif: 'Le rythme des relances va de 1 à 7 jours.' };
  if (max === null || max === 'sans_limite') return { ok: true, rythme: r, max: null };
  const m = Number(max);
  if (!Number.isInteger(m) || m < 1 || m > 100) return { ok: false, motif: 'Le nombre de relances va de 1 à 100, ou « sans limite ».' };
  return { ok: true, rythme: r, max: m };
}

export interface DepsDemande { envoyer?: (m: MailComplement) => Promise<IssueMail>; signature?: () => Promise<string>; disponible?: () => boolean;
  /** 🔴🔴 (Arno, 15/12/2026, après-midi) le mail parti, capturé dans la boîte Gestion et classé sur le bien (épreuves : un espion) ; absent : le vrai */
  classer?: (o: { gmailId: string | null | undefined; lotId: number | null; sorte: SorteClassement }) => Promise<IssueClassement> }
/** Le classement réel (chargé à l'appel : la boîte Gestion et Google ne se chargent qu'au premier mail parti). */
export const classerParDefaut = async (o: { gmailId: string | null | undefined; lotId: number | null; sorte: SorteClassement }): Promise<IssueClassement> =>
  (await import('./boiteGestionRepo')).classerSurLeBien(o);

/** Le lien public d'un jeton (et celui de l'arrêt des rappels). */
export function liensPublics(jeton: string, env: Record<string, string | undefined> = process.env): { lien: string; lienArret: string } {
  const base = adresseApplication(env).base;
  return { lien: `${base}/complement/${jeton}`, lienArret: `${base}/complement/${jeton}/arret` };
}

export async function journaliser(q: (sql: string, p: unknown[]) => Promise<unknown>, o: { demandeId: number | null; jetonId?: number | null; evenement: string;
  resultat?: string | null; auteur?: Auteur | null; detail?: Record<string, unknown> | null }): Promise<void> {
  await q(`INSERT INTO location_complement_journal (demande_id, jeton_id, evenement, resultat, auteur_id, auteur_libelle, detail) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [o.demandeId, o.jetonId ?? null, o.evenement, o.resultat ?? null, o.auteur?.id ?? null, o.auteur?.libelle ?? null, o.detail === undefined || o.detail === null ? null : JSON.stringify(o.detail)]);
}

export async function creerDemande(s: SaisieDemande, auteur: Auteur, deps: DepsDemande = {}): Promise<IssueDemande> {
  if (!(deps.disponible ?? complementDisponible)()) return { etat: 'refus', motif: MOTIF_INDISPONIBLE };
  const rythme = lireRythme(s.rythmeJours, s.relancesMax);
  if (!rythme.ok) return { etat: 'refus', motif: rythme.motif };
  const message = typeof s.message === 'string' && s.message.trim() !== '' ? s.message.replace(/\r\n?/g, '\n').trim() : null;
  if (message !== null && message.length > 2000) return { etat: 'refus', motif: 'Le message personnel fait 2 000 caractères au plus.' };

  // 1. Le bien et SES propriétaires ; le destinataire est l'un d'eux (jamais un autre).
  const lot = s.lotId === null ? null : await lireLot(s.lotId);
  if (s.lotId !== null && lot === null) return { etat: 'refus', motif: 'Bien introuvable.' };
  let proprietaireId: number | null = null;
  if (lot !== null) {
    const ids = await proprietairesDuLot(lot.id);
    if (typeof s.destinataire.id === 'number' && ids.includes(s.destinataire.id)) proprietaireId = s.destinataire.id;
    else if (typeof s.destinataire.nom === 'string' && s.destinataire.nom.trim() !== '') {
      const parNom = (await identites(ids)).filter((p) => normaliserNom(p.nom) === normaliserNom(s.destinataire.nom!) || normaliserNom(`${p.prenom ?? ''} ${p.nom}`) === normaliserNom(s.destinataire.nom!));
      if (parNom.length === 1) proprietaireId = parNom[0]!.id;
    }
    if (proprietaireId === null) return { etat: 'refus', motif: 'Le destinataire doit être l’un des propriétaires du bien.' };
  } else {
    if (typeof s.destinataire.id !== 'number') return { etat: 'refus', motif: 'Choisissez le propriétaire destinataire.' };
    proprietaireId = s.destinataire.id;
  }
  let [p] = await identites([proprietaireId]);
  if (p === undefined) return { etat: 'refus', motif: 'Fiche du propriétaire introuvable.' };

  // 1 bis. 🔴 LA CIVILITÉ (Arno, 05/12/2026) : celle de la fiche ; sans elle, celle choisie dans la modale, enregistrée sur la fiche (seulement si vide).
  if (sorteCivilite(p.civilite ?? null, p.nom) === 'inconnue') {
    const choisie = CIVILITES_CHOIX.find((c) => c.valeur === s.civilite)?.valeur ?? null;
    if (choisie === null) return { etat: 'refus', motif: MOTIF_CIVILITE_MANQUANTE };
    if ((p.civilite ?? '').trim() === '') {
      const r = await modifierPersonne('proprietaire', proprietaireId, { civilite: choisie }, auteur).catch((e: unknown) => ({ etat: 'refus' as const, motif: (e as Error).message }));
      if (r.etat !== 'ok') return { etat: 'refus', motif: `La civilité n’a pas pu être enregistrée sur la fiche : ${'motif' in r ? r.motif : 'refus'}` };
    }
    p = { ...p, civilite: choisie };
  }

  // 2. L'adresse du destinataire : l'une des siennes ; sans aucune, celle saisie dans la modale (ajoutée à sa fiche, valeur de l'agence).
  let email: string;
  const saisie = typeof s.email === 'string' ? s.email.trim().toLowerCase() : '';
  if (p.emails.length > 0) {
    email = saisie !== '' && p.emails.some((e) => e.toLowerCase() === saisie) ? saisie : p.emails[0]!.toLowerCase();
  } else {
    const d = descripteur('email');
    const v = d === undefined || saisie === '' ? null : validerValeur(d, saisie, '9999-12-31');
    if (v === null || !v.ok) return { etat: 'refus', motif: 'Ce propriétaire n’a pas d’adresse e-mail : saisissez-en une valide pour envoyer la demande.' };
    const r = await completerIdentite(proprietaireId, { email: String(v.valeur) }, auteur);
    if (!r.ecrits.includes('email')) return { etat: 'refus', motif: `L’adresse e-mail n’a pas pu être ajoutée à la fiche : ${r.motifs.join(' ') || 'refus'}` };
    email = String(v.valeur);
    [p] = await identites([proprietaireId]);
    if (p === undefined) return { etat: 'refus', motif: 'Fiche du propriétaire introuvable.' };
  }

  // 3. Seulement les clés envoyables ET encore vides en base (le collaborateur a pu remplir entre-temps).
  const manquent = await manquesEnBase(lot, proprietaireId);
  // les annexes d'un bien qu'on vient de créer sont désignées par leur rang dans le formulaire : elles prennent ici l'identifiant de leur fiche
  const demandees = lot === null ? s.champs : await traduireClesAnnexes(lot.id, s.champs.filter((c): c is string => typeof c === 'string'));
  // 🔴🔴 (Arno, 14/12/2026) la dernière et la prochaine AGO se demandent même quand la fiche les a (« pour pouvoir le redemander chaque année »)
  // 🔴 (Arno, 14/12/2026, (A)) le décompte : seulement avec les pièces jointes en service (son document est obligatoire)
  const proposables = await proposablesEnBase(lot);
  const champs = clesDemandables(demandees).filter((c) => (manquent.has(c) || proposables.has(c)) && (lot !== null || descripteur(c)?.cible === 'proprietaire'));
  if (champs.length === 0) return { etat: 'refus', motif: 'Plus rien à demander : les informations cochées sont déjà remplies (ou ne peuvent pas être demandées au propriétaire).' };

  // 4. La demande, ses champs, son jeton (empreinte seule) — dans une transaction.
  // 🔴🔴 (Arno, 15/12/2026) les dates d'AGO CONNUES de la copropriété, pré-remplies sur la page du propriétaire (aucune connue : champs vides)
  const preRempli = await preRemplissageAgo(lot?.id ?? null, champs).catch(() => null);
  // 🔴🔴 (Arno, 15/12/2026, après-midi) le bien identifié (type, étage, lot, porte, annexes, locataire en place) : au mail, et gardé pour la page
  const bien = lot === null ? null : await identificationDuBien(lot.id).catch(() => null);
  const { jeton, empreinte } = genererJeton();
  const { demandeId, jetonId } = await withTransaction(async (q) => {
    const { rows } = await q<{ id: string }>(`INSERT INTO location_complement_demande (lot_id, proprietaire_id, destinataire_email, public_adresse, public_prenom, public_nom,
        champs, message_perso, rythme_jours, relances_max, prochaine_relance_le, dernier_mail_le, cree_par, cree_par_libelle, cree_par_email, public_civilite, public_famille)
      VALUES ($1, $2, $3, $4, $5, $6, $7::text[], $8, $9, $10, now() + make_interval(days => $9), now(), $11, $12, $13, $14, $15) RETURNING id::text`,
      [lot?.id ?? null, proprietaireId, email, lot?.adresse?.slice(0, 300) ?? null, p!.prenom?.slice(0, 100) ?? null, p!.nom.slice(0, 200) || 'Propriétaire', champs, message,
        rythme.rythme, rythme.max, auteur.id, auteur.libelle, (await emailDeLAuteur(auteur)).email, p!.civilite?.slice(0, 40) ?? null, lot?.etat.famille ?? null]);
    const id = Number(rows[0]!.id);
    for (const c of champs) await q('INSERT INTO location_complement_champ (demande_id, cle) VALUES ($1, $2)', [id, c]);
    await noterPreRemplissage(q, id, preRempli);
    await noterBienPublic(q, id, bien);
    // 🔴🔴 (Arno, 17/12/2026) aucune durée de vie : le lien sert jusqu'à l'envoi du propriétaire (ou la clôture de la demande)
    const { rows: j } = await q<{ id: string }>(`INSERT INTO location_complement_jeton (demande_id, empreinte, expire_le) VALUES ($1, $2, ${SQL_SANS_ECHEANCE}) RETURNING id::text`,
      [id, empreinte]);
    // 🔴 (Arno, 14/12/2026) la provenance : notée seulement pour les deux nouvelles portes (la fin d'une saisie garde son journal d'avant)
    const origine = origineDemande(s.origine);
    await journaliser(q, { demandeId: id, jetonId: Number(j[0]!.id), evenement: 'creation', resultat: 'ok', auteur,
      detail: { champs, rythme: rythme.rythme, max: rythme.max, message: message !== null, ...(origine !== 'fin_de_saisie' ? { origine } : {}) } });
    return { demandeId: id, jetonId: Number(j[0]!.id) };
  });

  // 5. Le mail au propriétaire ; puis la copie (lien désactivé) au collaborateur.
  const sig = await (deps.signature ?? signatureGestion)();
  const envoyer = deps.envoyer ?? ((m: MailComplement) => envoyerMailComplement(m));
  const { lien, lienArret } = liensPublics(jeton);
  const donnees: DonneesMailDemande = { prenom: p!.prenom, nom: p!.nom, civilite: p!.civilite ?? null, adresse: lot?.adresse ?? null, cles: champs, lien, lienArret, messagePerso: message, relance: 0,
    famille: lot?.etat.famille ?? null, bien };
  const mailDemande: MailComplement = { a: [email], objet: objetDemande(donnees), texte: texteDemande(donnees), html: htmlDemande(donnees, sig) };
  const r = await envoyer(mailDemande);
  // 🔴 (Arno, 14/12/2026) le mail est gardé TEL QU'IL EST PARTI pour l'historique du bien ; le journal cite la ligne (`detail.mail`)
  const garde = await garderMailComplement({ demandeId, lotId: lot?.id ?? null, sorte: 'demande', auteur }, mailDemande, r);
  if (!r.ok) {
    await withTransaction(async (q) => {
      await q(`UPDATE location_complement_demande SET statut = 'arretee', motif_arret = 'mail_en_erreur', relances_actives = false, prochaine_relance_le = NULL, clos_le = now() WHERE id = $1`, [demandeId]);
      await q(`UPDATE location_complement_jeton SET ferme_le = now(), ferme_motif = 'arretee' WHERE id = $1 AND ferme_le IS NULL`, [jetonId]);
      await journaliser(q, { demandeId, jetonId, evenement: 'mail_proprietaire', resultat: 'echec', auteur, detail: { motif: r.motif.slice(0, 300), ...refMail(garde) } });
    });
    return { etat: 'echec_mail', motif: r.motif, demandeId };
  }
  // 🔴🔴 (Arno, 15/12/2026, après-midi) « L'ensemble des échanges/relances doivent se retrouver dans les historiques mails du bien concerné »
  const boite = r.gmailId ? await (deps.classer ?? classerParDefaut)({ gmailId: r.gmailId, lotId: lot?.id ?? null, sorte: 'demande' }).catch(() => null) : null;
  await journaliser((sql, prm) => query(sql, prm), { demandeId, jetonId, evenement: 'mail_proprietaire', resultat: 'envoye', auteur,
    detail: { a: r.a, redirige: r.redirige, ...refMail(garde), ...(boite !== null ? { boite } : {}) } });
  const copieA = (await emailDeLAuteur(auteur)).email;
  let copie = false;
  if (copieA !== null) {
    const c = { ...donnees, lien: null, lienArret: null, copieControle: true };
    const mailCopie: MailComplement = { a: [copieA], objet: objetDemande(c), texte: texteDemande(c), html: htmlDemande(c, sig) };
    const rc = await envoyer(mailCopie);
    copie = rc.ok;
    const gardeCopie = await garderMailComplement({ demandeId, lotId: lot?.id ?? null, sorte: 'copie', auteur }, mailCopie, rc);
    await journaliser((sql, prm) => query(sql, prm), { demandeId, evenement: 'mail_copie', resultat: rc.ok ? 'envoye' : 'echec', auteur,
      detail: rc.ok ? { a: rc.a, ...refMail(gardeCopie) } : { motif: rc.motif.slice(0, 300), ...refMail(gardeCopie) } });
  }
  return { etat: 'ok', data: { demandeId, prenom: p!.prenom, nom: p!.nom, email, champs, copie, copieA, redirige: r.redirige } };
}

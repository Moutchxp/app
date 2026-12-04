import { query, withTransaction, type RequeteTx } from '../db/client';
import { lireCategories } from './categoriesSuiviRepo';
import { compteursCategories } from './categoriesSuivi';
import { positionDeLaLigneSuivi } from './positionsSuivi';
import { SQL_AUJOURDHUI_PARIS } from '../temps/paris';
import { formaterTelephone } from '../gestion/telephoneAffichage';
import { conditionCoordonneeVivante } from '../gestion/coordonneeVivante';
import { mailsDeLaBoite } from '../gestion/boitesAnnexesRepo';
import { colonneExisteMemo } from '../location/sondeLocation';
import { contactsDesGroupes, locatairesEnPlaceDesLots } from '../location/contactsGroupesRepo';
import { boiteDesLignes, piecesDeLaConversation, piecesProposeesFacture, sqlEnGestion, type LireMailsDesLignes, type PieceDeConversation } from '../location/suiviEntretienRepo';
import { PROPRIETAIRE_A_RENSEIGNER, verifierFactureRecue, type LigneEntretien, type RealisationEntretien, type SuiviEntretiensLu } from '../location/suiviEntretien';
import { PIECE_MAX_OCTETS, refusPiece, typePiece } from '../location/validationSortie';
import { RESULTATS_APPEL } from '../location/mailEntretienRepo';
import { deposerJustificatifSuivi } from '../stockage';
import type { nonLusDesMessages } from '../gestion/lectureGmail';
import type { Auteur } from '../gestion/gestes';
import { categorieDesEcheances, compteursDesCategories, classerLignesSuivi, echeanceSuiviAnnuel, type StatutSuivi } from './moteurSuivi';
import { avisNonRecusTf, cycleTf, echeanceTfDeLAnnee, reglageTf } from './calendrierTaxeFonciere';
import { controlerSaisieTf, enregistrerAnneeTfTx } from '../location/taxeFonciereRepo';
import { lireReglagesSuivi, noterArretJustificatif } from './reglagesSuivisRepo';
import { periodiciteParDefaut, type ReglagesSuivi } from './reglagesSuivis';
import { CONFIGS_SUIVIS, type ConfigSuivi } from './configSuivis';
import type { CleSuiviAnnuel } from './modelesSuivis';

/**
 * ══ 🔴🔴 LE MOTEUR COMMUN DES SUIVIS ANNUELS DE JUSTIFICATIF — LA BASE (Arno, 01/12/2026, 21h28). IMPUR (base, stockage, Drive). ═════════════════════════
 * Les lignes ont la forme de celles des Entretiens (`LigneEntretien`) : l'écran, la boîte annexe, « Noter un appel », « Justificatif reçu » et les compteurs
 * les lisent sans le savoir. Une échéance par ligne, de la sorte du suivi ; son identifiant : l'occupation (Assurance locataire) ou le bien (PNO, taxe
 * foncière). La date de RÉFÉRENCE vient de la source du suivi (la date d'entrée du bail ; la date anniversaire du formulaire du bien) ; l'échéance est
 * calculée par le moteur (`echeanceSuiviAnnuel` : sans justificatif, la prochaine occurrence à venir — 🔴 option 2 d'Arno, 21h48).
 * Les tables : la 537 (une colonne `suivi`). Sans elle : « Mise à jour de la base à appliquer (migration 537) », et rien ne s'écrit.
 */
export const suivisAnnuelsDisponibles = (): Promise<boolean> => colonneExisteMemo('gestion_suivi_justificatif', 'echeance');
const SANS_537 = 'Mise à jour de la base à appliquer (migration 537) : rien n’est enregistré.';
export const config = (c: CleSuiviAnnuel): ConfigSuivi => CONFIGS_SUIVIS[c]!;
const aujourdhuiParis = async (): Promise<string> => (await query<{ j: string }>(`SELECT ${SQL_AUJOURDHUI_PARIS}::text AS j`)).rows[0].j;
const fr = (d: string): string => d.split('-').reverse().join('/');

/** Les mails de la boîte de chaque ligne du suivi, rangés sous la clé de la ligne. */
export const lireMailsDuSuivi = (c: CleSuiviAnnuel): LireMailsDesLignes => async (lots) => {
  if (!(await suivisAnnuelsDisponibles())) return new Map();
  const m = await mailsDeLaBoite(c, lots);
  if (c === 'assurance_locataire') return m;
  // PNO, taxe foncière : la ligne = le bien (`<bien>-p<premier propriétaire>`) ; la boîte les range sous le bien — rangés sous la clé de SA ligne
  const lignes = new Map((await sourceDe(c)()).filter((x) => m.has(String(x.lotId))).map((x) => [String(x.lotId), cleDeLaSource(x)]));
  return new Map([...m].map(([k, v]) => [lignes.get(k) ?? k, v]));
};

// ── LA SOURCE DES LIGNES ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
interface LigneSource { lotId: number; lotCle: string | null; logement: string | null; personne: { sorte: 'locataire' | 'proprietaire'; id: number; occupationId: number; nom: string; entree: string | null };
  echeanceId: number; reference: string | null; periodiciteMois: number; colocataires: string[]; bailId: number | null;
  /** « Propriétaire à renseigner » : aucun propriétaire en fiche (ni rappel, ni alerte, ni envoi) */ sansDestinataire?: true;
  /** 🔴 (22h52) « PNO déclarée absente » */ mention?: string }

const SQL_LOGEMENT = `nullif(concat_ws(', ', nullif(btrim(lo.adresse), ''), nullif(concat_ws(' ', nullif(btrim(lo.code_postal), ''), nullif(btrim(lo.commune), '')), '')), '')`;

/** Assurance locataire : une ligne par locataire en place d'un bien en gestion ; la référence = sa date d'entrée (12 mois). */
async function sourceAssuranceLocataire(reglages: ReglagesSuivi): Promise<LigneSource[]> {
  const { rows } = await query<{ lot: string; cle: string | null; logement: string | null; occ: string; loc: string; nom: string; entree: string | null; bail: string | null }>(
    `SELECT lo.id::text AS lot, lo.wippimmo_id::text AS cle, ${SQL_LOGEMENT} AS logement, o.id::text AS occ, l.id::text AS loc,
            coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(l.prenom), ''), l.nom)), ''), '—') AS nom, o.entree::text AS entree, o.bail_id::text AS bail
       FROM gestion_annuaire_lot lo
       JOIN gestion_annuaire_occupation o ON o.lot_id = lo.id AND o.sortie IS NULL AND o.absent_le IS NULL
       JOIN gestion_annuaire_locataire l ON l.id = o.locataire_id
      WHERE ${await sqlEnGestion('lo')}
      ORDER BY lo.id, l.nom_normalise, l.id`);
  return rows.map((r) => ({ lotId: Number(r.lot), lotCle: r.cle, logement: r.logement,
    personne: { sorte: 'locataire' as const, id: Number(r.loc), occupationId: Number(r.occ), nom: r.nom, entree: r.entree },
    echeanceId: Number(r.occ), reference: r.entree, periodiciteMois: periodiciteParDefaut(reglages), bailId: r.bail === null ? null : Number(r.bail),
    colocataires: rows.filter((x) => x.lot === r.lot && x.loc !== r.loc).map((x) => x.nom) }));
}

/**
 * 🔴🔴 (Arno, 01/12/2026, 21h28 et 22h52) Assurance PNO, Taxe foncière : UNE ligne par bien en gestion (vacant compris — « Bien vacant : suivi maintenu »),
 * adressée au(x) propriétaire(s) (titulaire, puis indivision en cours ; « Propriétaire à renseigner » sans aucun) ; la référence : la date du formulaire du bien.
 * PNO = « Non » ou non renseignée : la ligne reste suivie, en « Date à renseigner » tant qu'aucune date n'est saisie (sans rappel) ; « Non » : « PNO déclarée absente ».
 */
async function sourceDuBien(c: 'assurance_pno' | 'taxe_fonciere', reglages: ReglagesSuivi): Promise<LigneSource[]> {
  const avec538 = await colonneExisteMemo('gestion_annuaire_lot', 'tf_periodicite_mois');
  const indivision = await colonneExisteMemo('gestion_annuaire_lot_proprietaire', 'proprietaire_id');
  const champs = c === 'assurance_pno'
    ? `CASE WHEN lo.assurance_pno IS TRUE THEN lo.pno_date_anniversaire::text END AS ref, ${avec538 ? 'lo.pno_periodicite_mois' : 'NULL::integer'} AS per, lo.assurance_pno AS pno`
    // 🔴🔴 (Arno, 04/12/2026, option 1) la taxe foncière : TOUS les biens suivent l'échéance de Paramètres › Suivis — la date et la périodicité propres au
    //    bien (538) restent en base, plus lues (0 bien concerné en production, vérifié par Arno le 04/12/2026)
    : 'NULL::text AS ref, NULL::integer AS per, NULL::boolean AS pno';
  const { rows } = await query<{ lot: string; cle: string | null; logement: string | null; ref: string | null; per: number | null; pno: boolean | null; pids: string[] | null; noms: string[] | null }>(
    `SELECT lo.id::text AS lot, lo.wippimmo_id::text AS cle, ${SQL_LOGEMENT} AS logement, ${champs},
            (SELECT array_agg(x.pid::text ORDER BY x.rang, x.pid) FROM (SELECT lo.proprietaire_id AS pid, 0 AS rang WHERE lo.proprietaire_id IS NOT NULL
               ${indivision ? 'UNION SELECT lp.proprietaire_id, 1 FROM gestion_annuaire_lot_proprietaire lp WHERE lp.lot_id = lo.id AND lp.jusqu_a IS NULL' : ''}) x) AS pids,
            (SELECT array_agg(coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(p.prenom), ''), p.nom)), ''), nullif(btrim(p.nom_complet), ''), '—') ORDER BY x.rang, x.pid)
               FROM (SELECT lo.proprietaire_id AS pid, 0 AS rang WHERE lo.proprietaire_id IS NOT NULL
               ${indivision ? 'UNION SELECT lp.proprietaire_id, 1 FROM gestion_annuaire_lot_proprietaire lp WHERE lp.lot_id = lo.id AND lp.jusqu_a IS NULL' : ''}) x
               JOIN gestion_annuaire_proprietaire p ON p.id = x.pid) AS noms
       FROM gestion_annuaire_lot lo
      WHERE ${await sqlEnGestion('lo')}
      ORDER BY lo.id`);
  return rows.map((r) => {
    const pids = r.pids ?? []; const noms = r.noms ?? [];
    const sans = pids.length === 0;
    return { lotId: Number(r.lot), lotCle: r.cle, logement: r.logement,
      personne: { sorte: 'proprietaire' as const, id: sans ? 0 : Number(pids[0]), occupationId: 0, nom: sans ? PROPRIETAIRE_A_RENSEIGNER : noms[0] ?? '—', entree: null },
      echeanceId: Number(r.lot), reference: r.ref, periodiciteMois: r.per ?? periodiciteParDefaut(reglages), bailId: null, colocataires: noms.slice(1),
      ...(sans ? { sansDestinataire: true as const } : {}), ...(c === 'assurance_pno' && r.pno === false ? { mention: 'PNO déclarée absente' } : {}) };
  });
}

// 🔴 (03/12/2026) la périodicité par défaut (12 mois) : le réglage du suivi (Paramètres › Suivis, carte « Échéances et périodicité »)
const SOURCES: Partial<Record<CleSuiviAnnuel, (r: ReglagesSuivi) => Promise<LigneSource[]>>> = {
  assurance_locataire: sourceAssuranceLocataire, assurance_pno: (r) => sourceDuBien('assurance_pno', r), taxe_fonciere: (r) => sourceDuBien('taxe_fonciere', r),
};
const sourceDe = (c: CleSuiviAnnuel): (() => Promise<LigneSource[]>) => {
  const s = SOURCES[c];
  if (s === undefined) throw new Error(`Suivi sans source : ${c}`);
  return async () => s(await lireReglagesSuivi(c));
};

/** La clé TEXTE d'une ligne : « bien-locataire » ; « bien-p{propriétaire} » (PNO, taxe foncière). */
const cleDeLaSource = (s: LigneSource): string => `${s.lotId}-${s.personne.sorte === 'proprietaire' ? 'p' : ''}${s.personne.id}`;
/** La personne d'une trace : « 12 » (locataire) ou « p12 » (propriétaire), « p0 » pour un bien sans propriétaire. */
export const personneDeLaLigne = (l: Pick<LigneEntretien, 'pour' | 'locataire'>): string => `${l.pour === 'proprietaire' ? 'p' : ''}${l.locataire.locataireId}`;

/** Les justificatifs du suivi par ligne (le plus récent d'abord). */
async function justificatifsDesLots(c: CleSuiviAnnuel, lots: readonly number[]): Promise<{ lot: number; loc: number | null; id: number; echeance: string; date: string; p: number; nom: string; piece: number | null; le: string; par: string }[]> {
  const { rows } = await query<{ id: string; lot: string; loc: string | null; e: string; d: string; p: number; nom: string; piece: string | null; le: string; par: string }>(
    `SELECT id::text, lot_id::text AS lot, locataire_id::text AS loc, echeance::text AS e, date_justificatif::text AS d, periodicite_mois AS p, nom, piece_id::text AS piece,
            to_char(saisi_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le, saisi_par_libelle AS par
       FROM gestion_suivi_justificatif WHERE suivi = $1 AND lot_id = ANY($2::bigint[]) ORDER BY echeance DESC, id DESC`, [c, [...lots]]);
  return rows.map((r) => ({ lot: Number(r.lot), loc: r.loc === null ? null : Number(r.loc), id: Number(r.id), echeance: r.e, date: r.d, p: r.p, nom: r.nom,
    piece: r.piece === null ? null : Number(r.piece), le: r.le, par: r.par }));
}

/** La ligne de l'écran, depuis sa source, ses justificatifs et le jour. PUR. */
function ligneDe(c: CleSuiviAnnuel, s: LigneSource, justifs: Awaited<ReturnType<typeof justificatifsDesLots>>, aujourdhui: string, reglages?: ReglagesSuivi): LigneEntretien {
  const cfg = config(c);
  const siens = justifs.filter((j) => j.lot === s.lotId && (s.personne.sorte === 'proprietaire' || j.loc === s.personne.id));
  // 🔴🔴 (Arno, 02/12/2026, 10h22) la taxe foncière : son calendrier propre (le 15/10 pour tous, la date du bien en dérogation) ; l'avis d'une année = un
  //    justificatif dont l'échéance couverte est de cette année
  const tf = c === 'taxe_fonciere' ? (() => {
    const anneesRecues = new Set(siens.map((j) => Number(j.echeance.slice(0, 4))));
    const r = reglageTf(reglages);
    return { cycle: cycleTf({ derogation: s.reference, aujourdhui, anneesRecues, reglage: r }), nonRecus: avisNonRecusTf({ derogation: s.reference, aujourdhui, anneesRecues, reglage: r }) };
  })() : null;
  const e = tf !== null ? { dateAnniversaire: tf.cycle.echeanceOuverte, issueDUneRealisation: tf.cycle.recu }
    : echeanceSuiviAnnuel({ reference: s.reference, periodiciteMois: s.periodiciteMois, derniereCouverte: siens[0]?.echeance ?? null, aujourdhui });
  const sorte = c as never;
  const realisations: RealisationEntretien[] = siens.map((j) => ({ id: j.id, sorte, nom: null, dateAnniversaire: j.echeance, dateRealisation: j.date, periodiciteMois: j.p,
    nouvelleDate: cfg.prochaineEcheance({ sorte: c, nom: null, dateAnniversaire: j.echeance, periodiciteMois: j.p }, j.date), factureNom: j.nom, facturePieceId: j.piece, saisiLe: j.le, saisiPar: j.par }));
  return {
    cle: cleDeLaSource(s), lotId: s.lotId, lotCle: s.lotCle, logement: s.logement,
    ...(s.personne.sorte === 'proprietaire' ? { pour: 'proprietaire' as const } : {}),
    ...(s.sansDestinataire === true ? { sansDestinataire: true as const } : {}), ...(s.mention !== undefined ? { mentionSuivi: s.mention } : {}),
    locataire: { locataireId: s.personne.id, occupationId: s.personne.occupationId, nom: s.personne.nom, emails: [], entree: s.personne.entree, telephones: [] },
    colocataires: s.colocataires,
    echeances: [{ entretienId: s.echeanceId, sorte, nom: null, dateAnniversaire: e.dateAnniversaire, periodiciteMois: tf !== null ? 12 : s.periodiciteMois,
      issueDUneRealisation: e.issueDUneRealisation, ...(tf !== null ? { statutImpose: tf.cycle.statut } : {}) }],
    realisations,
    ...(tf !== null && tf.nonRecus.length > 0 ? { avisNonRecus: tf.nonRecus } : {}),
    ...(tf !== null && s.reference !== null ? { derogationSuivi: s.reference } : {}),
  };
}

/**
 * LA LECTURE D'UN SUIVI : ses lignes (source + justificatifs + échéance du moteur), les coordonnées, les propriétaires du bien, la boîte annexe (mails,
 * conversation, pièces reçues), l'historique des relances (appels, alertes internes), les contacts du bloc gris ; puis les compteurs et la pastille.
 */
export async function lireSuiviAnnuel(c: CleSuiviAnnuel, o: { nonLus?: boolean; aujourdhui?: string; depsNonLus?: Parameters<typeof nonLusDesMessages>[0] } = {}): Promise<SuiviEntretiensLu> {
  const j = await aujourdhuiParis();
  const aujourdhui = o.aujourdhui !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(o.aujourdhui) ? o.aujourdhui : j;
  if (!(await suivisAnnuelsDisponibles())) return { aujourdhui, lignes: [], disponible: false, realisationDisponible: false, pastille: 0, depasse: 0 };
  const sources = await sourceDe(c)();
  const reglagesTous = await lireReglagesSuivi(c);
  const reglages = c === 'taxe_fonciere' ? reglagesTous : undefined;
  const lots = [...new Set(sources.map((s) => s.lotId))];
  const justifs = lots.length === 0 ? [] : await justificatifsDesLots(c, lots);
  const lignes = sources.map((s) => ligneDe(c, s, justifs, aujourdhui, reglages));
  if (lignes.length > 0) {
    await coordonneesDesLignes(lignes);
    await proprietairesDesLignes(lignes, lots);
    // 🔴🔴 (Arno, 02/12/2026, 10h22) taxe foncière : « Date à renseigner » ne s'applique plus, SAUF un bien sans propriétaire avec e-mail : « Propriétaire à
    //    renseigner » (la catégorie de tête, comptée dans la pastille)
    if (c === 'taxe_fonciere') for (const l of lignes) if (!(l.proprietaires ?? []).some((p) => p.emails.length > 0)) l.echeances[0].statutImpose = 'date_a_renseigner';
    await boiteDesLignes(lignes, o.nonLus !== false && o.depsNonLus !== undefined ? o.depsNonLus : null, lireMailsDuSuivi(c)).catch(() => undefined);
    await relancesDesLignes(c, lignes).catch(() => undefined);
    // 🔴🔴 (Arno, 02/12/2026, 01h16) la ligne d'un PROPRIÉTAIRE (PNO, taxe foncière) : les locataires EN PLACE du bien dans la colonne LOCATAIRE (avant : « — »
    //    même quand le bien était loué) ; aucun : « Bien vacant »
    const enPlace = await locatairesEnPlaceDesLots(lots).catch(() => new Map<number, number[]>());
    const contacts = await contactsDesGroupes(lignes.map((l) => {
      const ids = l.pour === 'proprietaire' ? enPlace.get(l.lotId) ?? [] : sources.filter((s) => s.lotId === l.lotId && s.personne.sorte === 'locataire').map((s) => s.personne.id);
      return { cle: l.cle, lotId: l.lotId, locataireIds: ids, vacant: (enPlace.get(l.lotId) ?? []).length === 0 && ids.length === 0 };
    })).catch(() => new Map());
    for (const l of lignes) { const x = contacts.get(l.cle); if (x !== undefined) l.contacts = x; }
  }
  const compteurs = compteursDesCategories(classerLignesSuivi(lignes, (l) => categorieDesEcheances(l.echeances, aujourdhui, config(c).regles.joursAlerte), (l) => l.cle));
  // 🔴🔴 (Arno, 03/12/2026) les catégories réglées : la pastille = la somme des catégories cochées « Compter dans la pastille » (la même fonction que l'écran)
  const categories = (await lireCategories(c, reglages?.joursFenetre ?? undefined)).config;
  const pastille = compteursCategories(lignes.map((l) => positionDeLaLigneSuivi(c, l, aujourdhui)), categories).pastille;
  return { aujourdhui, lignes, disponible: true, realisationDisponible: true, pastille, depasse: compteurs.depasse, categories,
    // 🔴 (Arno, 03/12/2026) le seuil même du classement (la taxe foncière : la fenêtre réglée, celle de `cycleTf`), pour l'en-tête des bandes
    ...(c === 'taxe_fonciere' ? { echeanceMoisJour: reglageTf(reglages).moisJour } : {}), plafond: { plafondMails: reglagesTous.plafondMails, plafondJours: reglagesTous.plafondJours } };
}

/** La pastille du bouton raccourci (Date à renseigner + Dépassé + Alerte) et le nombre de « Dépassé » (la coloration). LECTURE SEULE. */
export async function pastilleSuiviAnnuel(c: CleSuiviAnnuel): Promise<{ pastille: number; depasse: number }> {
  const lu = await lireSuiviAnnuel(c, { nonLus: false });
  return { pastille: lu.pastille ?? 0, depasse: lu.depasse ?? 0 };
}

/** La catégorie DU MOMENT d'une ligne (l'envoi la revérifie), `null` : la ligne n'existe plus. LECTURE SEULE. */
export async function categorieDeLaLigneSuivi(c: CleSuiviAnnuel, cleLigne: string): Promise<StatutSuivi | null> {
  const lu = await lireSuiviAnnuel(c, { nonLus: false });
  const l = lu.lignes.find((x) => x.cle === cleLigne);
  return l === undefined ? null : categorieDesEcheances(l.echeances, lu.aujourdhui, config(c).regles.joursAlerte);
}

/** La catégorie DU MOMENT pour une marque d'envoi : la ligne du locataire (assurance locataire), la ligne du bien (PNO, taxe foncière). LECTURE SEULE. */
export async function categorieDuSuiviPourMarque(c: CleSuiviAnnuel, lotId: number, locataireId: number | null): Promise<StatutSuivi | null> {
  const lu = await lireSuiviAnnuel(c, { nonLus: false });
  const l = lu.lignes.find((x) => x.lotId === lotId && (locataireId === null ? x.pour === 'proprietaire' : x.pour !== 'proprietaire' && x.locataire.locataireId === locataireId));
  return l === undefined ? null : categorieDesEcheances(l.echeances, lu.aujourdhui, config(c).regles.joursAlerte);
}

async function coordonneesDesLignes(lignes: LigneEntretien[]): Promise<void> {
  const vivante = await conditionCoordonneeVivante('c');
  for (const sujet of ['locataire', 'proprietaire'] as const) {
    const ids = [...new Set(lignes.filter((l) => (l.pour === 'proprietaire') === (sujet === 'proprietaire') && l.locataire.locataireId > 0).map((l) => l.locataire.locataireId))];
    if (ids.length === 0) continue;
    const { rows } = await query<{ id: string; sorte: string; adresse: string; valeur: string | null; brute: string | null }>(
      `SELECT c.sujet_id::text AS id, c.sorte, btrim(coalesce(c.valeur_brute, c.valeur)) AS adresse, c.valeur, c.valeur_brute AS brute FROM gestion_annuaire_contact c
        WHERE c.sujet = $1 AND c.sujet_id = ANY($2::bigint[]) AND c.sorte IN ('email', 'telephone') AND c.absent_le IS NULL${vivante}
          AND btrim(coalesce(c.valeur_brute, c.valeur, '')) <> '' ORDER BY c.rang, c.id`, [sujet, ids]);
    for (const l of lignes.filter((x) => (x.pour === 'proprietaire') === (sujet === 'proprietaire'))) {
      const siens = rows.filter((r) => Number(r.id) === l.locataire.locataireId);
      l.locataire.emails = [...new Set(siens.filter((r) => r.sorte === 'email').map((r) => r.adresse))];
      l.locataire.telephones = [...new Set(siens.filter((r) => r.sorte === 'telephone').map((r) => formaterTelephone(r.valeur, r.brute)).filter((x) => x !== ''))];
    }
  }
}

/** Les propriétaires de chaque bien (titulaire, puis indivision en cours) et leurs adresses. LECTURE SEULE. */
export async function proprietairesDesLignes(lignes: LigneEntretien[], lots: readonly number[]): Promise<void> {
  const indivision = await colonneExisteMemo('gestion_annuaire_lot_proprietaire', 'proprietaire_id');
  const vivante = await conditionCoordonneeVivante('c');
  const { rows } = await query<{ lot: string; pid: string; nom: string; email: string | null }>(
    `SELECT x.lot::text AS lot, p.id::text AS pid,
            coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(p.prenom), ''), p.nom)), ''), nullif(btrim(p.nom_complet), ''), '—') AS nom,
            nullif(btrim(coalesce(c.valeur_brute, c.valeur)), '') AS email
       FROM (SELECT id AS lot, proprietaire_id AS pid, 0 AS rang FROM gestion_annuaire_lot WHERE id = ANY($1::bigint[]) AND proprietaire_id IS NOT NULL
             ${indivision ? 'UNION SELECT lot_id, proprietaire_id, 1 FROM gestion_annuaire_lot_proprietaire WHERE lot_id = ANY($1::bigint[]) AND jusqu_a IS NULL' : ''}) x
       JOIN gestion_annuaire_proprietaire p ON p.id = x.pid
       LEFT JOIN gestion_annuaire_contact c ON c.sujet = 'proprietaire' AND c.sujet_id = p.id AND c.sorte = 'email' AND c.absent_le IS NULL${vivante}
      ORDER BY x.lot, x.rang, p.id, c.rang, c.id`, [[...lots]]);
  const par = new Map<number, { id: number; nom: string; emails: string[] }[]>();
  for (const r of rows) {
    const l = par.get(Number(r.lot)) ?? []; let p = l.find((x) => x.id === Number(r.pid));
    if (p === undefined) { p = { id: Number(r.pid), nom: r.nom, emails: [] }; l.push(p); }
    if (r.email !== null && !p.emails.includes(r.email)) p.emails.push(r.email);
    par.set(Number(r.lot), l);
  }
  for (const l of lignes) l.proprietaires = par.get(l.lotId) ?? [];
}

/** L'historique des relances de chaque ligne : ses appels notés et les alertes internes de sa personne. LECTURE SEULE. */
async function relancesDesLignes(c: CleSuiviAnnuel, lignes: LigneEntretien[]): Promise<void> {
  const lots = [...new Set(lignes.map((l) => l.lotId))];
  const { rows: ap } = await query<{ id: string; lot: string; qui: string; le: string; resultat: string; commentaire: string | null; par: string }>(
    `SELECT id::text, lot_id::text AS lot, coalesce(locataire_id::text, 'p' || proprietaire_id::text) AS qui,
            to_char(appele_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le, resultat, commentaire, saisi_par_libelle AS par
       FROM gestion_suivi_appel WHERE suivi = $1 AND lot_id = ANY($2::bigint[]) ORDER BY appele_le DESC, id DESC`, [c, lots]);
  const { rows: al } = await query<{ lot: string; qui: string; jour: string; rang: number }>(
    `SELECT lot_id::text AS lot, personne AS qui, jour::text, max(rang) AS rang FROM gestion_suivi_alerte WHERE suivi = $1 AND lot_id = ANY($2::bigint[])
      GROUP BY lot_id, personne, jour ORDER BY jour DESC`, [c, lots]);
  for (const l of lignes) {
    const moi = personneDeLaLigne(l);
    // PNO, taxe foncière : la ligne est celle du BIEN — les appels et alertes de tous ses propriétaires
    const mien = (q: string): boolean => (l.pour === 'proprietaire' ? q.startsWith('p') : q === moi);
    const proprios = new Map((l.proprietaires ?? []).map((p) => [`p${p.id}`, p.nom]));
    const a = ap.filter((r) => Number(r.lot) === l.lotId && mien(r.qui)).map((r) => ({ id: Number(r.id), le: r.le, resultat: r.resultat, commentaire: r.commentaire, par: r.par,
      ...(l.pour === 'proprietaire' && proprios.has(r.qui) && r.qui !== moi ? { proprietaire: proprios.get(r.qui)! } : {}) }));
    if (a.length > 0) l.appels = a;
    const x = al.filter((r) => Number(r.lot) === l.lotId && mien(r.qui)).map((r) => ({ jour: r.jour, rang: Number(r.rang) }));
    if (x.length > 0) l.alertes = x;
  }
}

/** Les pièces de la conversation d'une ligne (« Justificatif reçu ») : la règle des boîtes annexes, sur la table du suivi. LECTURE SEULE. */
export const piecesConversationSuivi = (c: CleSuiviAnnuel, lotId: number, cleLigne: string): Promise<PieceDeConversation[]> =>
  piecesDeLaConversation(lotId, cleLigne, lireMailsDuSuivi(c));

/** La ligne d'un suivi à l'instant (relue pour chaque écriture), ou `undefined`. LECTURE SEULE. */
export async function ligneDuSuivi(c: CleSuiviAnnuel, lotId: number, echeanceId: number): Promise<{ l: LigneEntretien; source: LigneSource; aujourdhui: string } | undefined> {
  const aujourdhui = await aujourdhuiParis();
  const s = (await sourceDe(c)()).find((x) => x.lotId === lotId && x.echeanceId === echeanceId);
  if (s === undefined) return undefined;
  return { l: ligneDe(c, s, await justificatifsDesLots(c, [lotId]), aujourdhui, c === 'taxe_fonciere' ? await lireReglagesSuivi(c) : undefined), source: s, aujourdhui };
}

// ── « JUSTIFICATIF REÇU » ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type IssueJustificatif = { etat: 'ok'; data: { realisations: number; nouvellesDates: { libelle: string; date: string }[]; taxeFonciere?: { annee: number; montant: number } | null } }
  | { etat: 'refus'; motif: string }
  /** 🔴 (04/12/2026) taxe foncière : l'année de l'avis existe déjà dans l'historique du bien — rien n'est écrit ; relancer avec la confirmation */
  | { etat: 'a_confirmer'; motif: string; annee: number; montantActuel: number };

/** Un refus de la taxe foncière DANS la transaction du justificatif : tout est annulé. */
class RefusTaxeFonciere extends Error {}

/**
 * « Justificatif reçu » d'une ligne : l'échéance EN COURS de la ligne est couverte (ajout seul, 537) par une pièce d'un mail du bien ou de la conversation,
 * ou par un fichier téléversé (déposé sur le stockage AVANT la transaction, seulement si tout le reste est valide) ; journal du bien. Tous les refus avant
 * la première écriture.
 */
export async function enregistrerJustificatifSuivi(c: CleSuiviAnnuel, lotId: number, brut: { dateRealisation?: unknown; entretienIds?: unknown; pieceId?: unknown;
  /** 🔴🔴 (Arno, 02/12/2026, 10h22 — A4) taxe foncière : les AUTRES biens du même propriétaire que le même avis valide pour l'année */ autresLots?: unknown;
  /** 🔴🔴 (Arno, 04/12/2026, 552) taxe foncière : le montant de l'avis (facultatif), son année, la confirmation si l'année existe déjà dans l'historique */
  montantAvis?: unknown; anneeAvis?: unknown; confirmerAnnee?: unknown },
  fichier: { nom: string; typeMime: string | null; octets: Buffer } | null, auteur: Auteur): Promise<IssueJustificatif> {
  if (!(await suivisAnnuelsDisponibles())) return { etat: 'refus', motif: SANS_537 };
  const cfg = config(c);
  const aujourdhui = await aujourdhuiParis();
  const v = verifierFactureRecue({ ...brut, fichier: fichier !== null }, aujourdhui);
  if (!v.ok) return { etat: 'refus', motif: v.motif.replace('Choisissez le ou les entretiens réalisés.', cfg.textes.choisirEcheance).replace('date de réalisation', 'date du justificatif') };
  if (v.entretienIds.length !== 1) return { etat: 'refus', motif: 'Une seule échéance par justificatif.' };
  const x = await ligneDuSuivi(c, lotId, v.entretienIds[0]);
  if (x === undefined) return { etat: 'refus', motif: 'Cette ligne n’est plus suivie (la page a changé) : rechargez la page. Rien n’est enregistré.' };
  const e = x.l.echeances[0];
  if (e.dateAnniversaire === null) return { etat: 'refus', motif: 'La date anniversaire est à renseigner avant d’enregistrer un justificatif. Rien n’est enregistré.' };
  // 🔴🔴 (Arno, 04/12/2026, 552) le montant de l'avis : contrôlé AVANT toute écriture (et avant le dépôt du fichier) — refus, ou année à confirmer
  const tf = c === 'taxe_fonciere' ? await controlerSaisieTf(lotId, { annee: brut.anneeAvis, montant: brut.montantAvis, confirmer: brut.confirmerAnnee === true }) : { etat: 'rien' as const };
  if (tf.etat === 'refus') return { etat: 'refus', motif: tf.motif };
  if (tf.etat === 'a_confirmer') return { etat: 'a_confirmer', motif: tf.motif, annee: tf.annee, montantActuel: tf.montantActuel };
  if (fichier !== null) {
    const r0 = refusPiece({ nom: fichier.nom, typeMime: fichier.typeMime, taille: fichier.octets.byteLength }, []);
    if (r0 !== null) return { etat: 'refus', motif: r0 };
  }
  let piece: { id: number; nom: string; type: string | null } | null = null;
  if (v.pieceId !== null) {
    const p = (await piecesProposeesFacture(lotId)).find((y) => y.id === v.pieceId)
      ?? (await piecesConversationSuivi(c, lotId, x.l.cle)).map((y) => ({ id: y.pieceId, nom: y.nom, typeMime: y.typeMime })).find((y) => y.id === v.pieceId);
    if (p === undefined) return { etat: 'refus', motif: 'Cette pièce jointe n’est pas celle d’un mail de ce bien : rien n’est enregistré.' };
    piece = { id: p.id, nom: p.nom, type: p.typeMime };
  }
  let depot: { cle: string; taille: number; type: string; nom: string } | null = null;
  if (fichier !== null) {
    const type = typePiece(fichier.nom, fichier.typeMime) ?? 'application/octet-stream';
    const d = await deposerJustificatifSuivi(fichier.octets, type, { suivi: c, lotId, tailleMaxOctets: PIECE_MAX_OCTETS });
    if (!d.depose) return { etat: 'refus', motif: `Le justificatif n’a pas pu être déposé : ${d.motif}. Rien n’est enregistré.` };
    depot = { cle: d.cle, taille: d.taille, type, nom: fichier.nom };
  }
  const prochaine = cfg.prochaineEcheance({ sorte: c, nom: null, dateAnniversaire: e.dateAnniversaire, periodiciteMois: e.periodiciteMois }, v.dateRealisation);
  const loc = x.source.personne.sorte === 'locataire' ? x.source.personne.id : null;
  const nom = piece?.nom ?? depot?.nom ?? 'justificatif';
  // 🔴🔴 (A4) les autres biens : relus — un bien en gestion du suivi, d'un propriétaire de CE bien, dont l'avis de l'année n'est pas reçu ; sinon refus, rien n'est écrit
  const autres = c === 'taxe_fonciere' ? await autresBiensDuJustificatif(lotId, e.dateAnniversaire, brut.autresLots) : { ok: true as const, lots: [] };
  if (!autres.ok) return { etat: 'refus', motif: autres.motif };
  let montantEcrit: { annee: number; montant: number } | null = null;
  try {
    await withTransaction(async (q: RequeteTx) => {
      await q(`INSERT INTO gestion_suivi_justificatif (suivi, lot_id, locataire_id, occupation_id, echeance, date_justificatif, periodicite_mois, piece_id, cle_stockage, nom, type_mime, taille, saisi_par, saisi_par_libelle)
               VALUES ($1, $2, $3, $4, $5::date, $6::date, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [c, lotId, loc, loc === null ? null : x.source.personne.occupationId, e.dateAnniversaire, v.dateRealisation, e.periodiciteMois, piece?.id ?? null, depot?.cle ?? null,
          nom, piece?.type ?? depot?.type ?? null, depot?.taille ?? null, auteur.id, auteur.libelle]);
      await q(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, $2, $3, $4, $5)`,
        [lotId, `location_${c}_justificatif`, `${cfg.titre} — justificatif reçu${loc !== null ? ` (${x.source.personne.nom})` : ''} : échéance du ${fr(e.dateAnniversaire!)}, justificatif du ${fr(v.dateRealisation)} « ${nom} » → prochaine échéance ${prochaine !== '' ? fr(prochaine) : '—'}${autres.lots.length > 0 ? ` ; le même avis vaut aussi pour ${autres.lots.length} autre${autres.lots.length > 1 ? 's' : ''} bien${autres.lots.length > 1 ? 's' : ''}` : ''}`,
          auteur.id, auteur.libelle]);
      // 🔴🔴 (Arno, 04/12/2026, 552) le montant de l'avis : dans l'historique de la taxe foncière DU BIEN (la même table que sa fiche), même transaction
      if (tf.etat === 'pret') {
        const t = await enregistrerAnneeTfTx(q, { lotId, annee: brut.anneeAvis, montant: brut.montantAvis, confirmer: brut.confirmerAnnee === true, origine: 'suivi' }, auteur);
        if (t.etat !== 'ok') throw new RefusTaxeFonciere(t.etat === 'a_confirmer' ? t.motif : t.motif);
        montantEcrit = { annee: t.ligne.annee, montant: t.ligne.montant };
      }
      // le même avis, pour chacun des autres biens : sa propre échéance de l'année, la même pièce ; journal de chacun
      for (const b of autres.lots) {
        await q(`INSERT INTO gestion_suivi_justificatif (suivi, lot_id, locataire_id, occupation_id, echeance, date_justificatif, periodicite_mois, piece_id, cle_stockage, nom, type_mime, taille, saisi_par, saisi_par_libelle)
                 VALUES ($1, $2, NULL, NULL, $3::date, $4::date, 12, $5, $6, $7, $8, $9, $10, $11)`,
          [c, b.lotId, b.echeance, v.dateRealisation, piece?.id ?? null, depot?.cle ?? null, nom, piece?.type ?? depot?.type ?? null, depot?.taille ?? null, auteur.id, auteur.libelle]);
        await q(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, $2, $3, $4, $5)`,
          [b.lotId, `location_${c}_justificatif`, `${cfg.titre} — justificatif reçu (le même avis que le bien ${x.l.logement ?? `n° ${lotId}`}) : échéance du ${fr(b.echeance)}, justificatif du ${fr(v.dateRealisation)} « ${nom} »`,
            auteur.id, auteur.libelle]);
      }
    });
  } catch (err) {
    if (err instanceof RefusTaxeFonciere) return { etat: 'refus', motif: `${err.message} Rien n’est enregistré.` };
    if (/gestion_suivi_justificatif_une_fois/.test((err as Error)?.message ?? '')) return { etat: 'refus', motif: 'Cette échéance a déjà un justificatif (la page a changé) : rechargez la page. Rien n’est enregistré.' };
    throw err;
  }
  // 🔴🔴 (Arno, 03/12/2026) LA RÈGLE D'ARRÊT DES RELANCES : un arrêt au journal des envois pour chaque destinataire de la ligne (le locataire, ou chaque
  //    propriétaire du bien) et l'échéance couverte — et pour chacun des autres biens du même avis (jamais bloquant : le justificatif est enregistré)
  await arreterLesRelances(c, x.l, lotId, e.dateAnniversaire, auteur);
  for (const b of autres.lots) {
    const y = await ligneDuSuivi(c, b.lotId, b.lotId).catch(() => undefined);
    if (y !== undefined) await arreterLesRelances(c, y.l, b.lotId, b.echeance, auteur);
  }
  return { etat: 'ok', data: { realisations: 1 + autres.lots.length, nouvellesDates: [{ libelle: cfg.libelleEcheance({ sorte: c, nom: null }), date: prochaine }],
    ...(c === 'taxe_fonciere' ? { taxeFonciere: montantEcrit } : {}) } };
}

/** L'arrêt des relances d'une ligne au justificatif : ses destinataires (le locataire ; les propriétaires du bien). Ne lève jamais. */
async function arreterLesRelances(c: CleSuiviAnnuel, l: LigneEntretien, lotId: number, echeance: string, auteur: Auteur): Promise<void> {
  try {
    if (l.pour === 'proprietaire') await proprietairesDesLignes([l], [lotId]);
    const personnes = l.pour === 'proprietaire' ? (l.proprietaires ?? []).map((p) => `p${p.id}`) : [String(l.locataire.locataireId)];
    await noterArretJustificatif(c, { lotId, personnes, echeances: [echeance], auteur });
  } catch (e) { console.warn('[suivis] arrêt des relances non noté : %s', (e as Error)?.message ?? 'erreur'); }
}

/**
 * 🔴🔴 (Arno, 02/12/2026, 10h22 — A4) « un même avis peut valider plusieurs biens du même propriétaire » : les autres biens demandés, relus sur le suivi du jour —
 * chacun en gestion, avec un propriétaire commun au bien de la ligne, et SANS avis reçu pour l'année de l'échéance couverte ; son échéance de cette année.
 * Un seul bien qui ne convient pas : refus, rien n'est écrit. LECTURE SEULE.
 */
async function autresBiensDuJustificatif(lotId: number, echeance: string, brut: unknown): Promise<{ ok: true; lots: { lotId: number; echeance: string }[] } | { ok: false; motif: string }> {
  if (brut === undefined || brut === null || (Array.isArray(brut) && brut.length === 0)) return { ok: true, lots: [] };
  if (!Array.isArray(brut) || brut.length > 100 || !brut.every((x) => typeof x === 'number' && Number.isSafeInteger(x) && x > 0)) return { ok: false, motif: 'Les autres biens sont illisibles : rien n’est enregistré.' };
  const annee = echeance.slice(0, 4);
  const lu = await lireSuiviAnnuel('taxe_fonciere', { nonLus: false });
  const moi = lu.lignes.find((l) => l.lotId === lotId);
  const siens = new Set((moi?.proprietaires ?? []).map((p) => p.id));
  const out: { lotId: number; echeance: string }[] = [];
  for (const id of [...new Set(brut as number[])].filter((x) => x !== lotId)) {
    const l = lu.lignes.find((x) => x.lotId === id);
    if (l === undefined || !(l.proprietaires ?? []).some((p) => siens.has(p.id))) return { ok: false, motif: `Le bien n° ${id} n’est pas un bien en gestion de ce propriétaire : rien n’est enregistré.` };
    if (l.realisations.some((r) => (r.dateAnniversaire ?? '').slice(0, 4) === annee)) return { ok: false, motif: `${l.logement ?? `Le bien n° ${id}`} a déjà son avis ${annee} : rien n’est enregistré (rechargez la page).` };
    out.push({ lotId: id, echeance: echeanceTfDeLAnnee(Number(annee), l.derogationSuivi ?? null, reglageTf(await lireReglagesSuivi('taxe_fonciere'))) });
  }
  return { ok: true, lots: out };
}

/** Le justificatif à joindre : le fichier téléversé que la dernière écriture du suivi vient de stocker. LECTURE SEULE. */
export async function justificatifStockeSuivi(c: CleSuiviAnnuel, lotId: number): Promise<{ cleStockage: string; nom: string; typeMime: string | null; taille: number } | null> {
  const { rows } = await query<{ cle: string; nom: string; type: string | null; taille: string | null }>(
    `SELECT cle_stockage AS cle, nom, type_mime AS type, taille::text AS taille FROM gestion_suivi_justificatif WHERE suivi = $1 AND lot_id = $2 AND cle_stockage IS NOT NULL ORDER BY id DESC LIMIT 1`, [c, lotId]);
  return rows[0] === undefined ? null : { cleStockage: rows[0].cle, nom: rows[0].nom, typeMime: rows[0].type, taille: Number(rows[0].taille ?? 0) };
}

// ── LA DATE MANQUANTE, SAISIE SUR LA LIGNE ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
export const dateValideSuivi = (t: unknown): t is string => {
  const m = typeof t === 'string' ? DATE.exec(t) : null;
  if (m === null) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) && Number(m[1]) >= 1950;
};

/**
 * 🔴🔴 (Arno, 01/12/2026, 21h48 — VALIDÉ) Assurance locataire, « Date à renseigner » : la date d'entrée saisie sur la ligne est écrite dans l'OCCUPATION et dans
 * le BAIL, seulement s'ils sont vides — jamais une date existante remplacée — et notée au journal du bien. Pas dans le futur.
 */
export async function poserDateEntreeSuivi(lotId: number, occupationId: number, brut: unknown, auteur: Auteur): Promise<{ ok: true; dateAnniversaire: string; entree: string } | { ok: false; motif: string }> {
  if (!dateValideSuivi(brut)) return { ok: false, motif: 'La date d’entrée n’est pas une date valide.' };
  const aujourdhui = await aujourdhuiParis();
  if (brut > aujourdhui) return { ok: false, motif: 'La date d’entrée ne peut pas être dans le futur.' };
  const r = await withTransaction(async (q: RequeteTx) => {
    const { rows } = await q<{ entree: string | null; bail: string | null; nom: string }>(
      `SELECT o.entree::text AS entree, o.bail_id::text AS bail, coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(l.prenom), ''), l.nom)), ''), '—') AS nom
         FROM gestion_annuaire_occupation o JOIN gestion_annuaire_locataire l ON l.id = o.locataire_id
        WHERE o.id = $1 AND o.lot_id = $2 AND o.sortie IS NULL AND o.absent_le IS NULL FOR UPDATE OF o`, [occupationId, lotId]);
    const o = rows[0];
    if (o === undefined) return { ok: false as const, motif: 'Ce locataire n’est plus en place dans ce bien : rien n’est enregistré.' };
    if (o.entree !== null) return { ok: false as const, motif: `La date d’entrée est déjà renseignée (${fr(o.entree)}) : elle n’est jamais remplacée d’ici. Rien n’est enregistré.` };
    await q('UPDATE gestion_annuaire_occupation SET entree = $2::date WHERE id = $1 AND entree IS NULL', [occupationId, brut]);
    const bail = o.bail === null ? 0 : (await q('UPDATE gestion_bail SET entree = $2::date, modifie_le = now() WHERE id = $1 AND entree IS NULL', [Number(o.bail), brut])).rowCount ?? 0;
    await q(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, 'location_assurance_locataire_date_entree', $2, $3, $4)`,
      [lotId, `Assurance locataire — date d’entrée de ${o.nom} renseignée : ${fr(brut)} (occupation${bail > 0 ? ' et bail' : ''} ; aucune date existante remplacée)`, auteur.id, auteur.libelle]);
    return { ok: true as const };
  });
  if (!r.ok) return r;
  const e = echeanceSuiviAnnuel({ reference: brut, periodiciteMois: 12, derniereCouverte: null, aujourdhui });
  return { ok: true, dateAnniversaire: e.dateAnniversaire!, entree: brut };
}

/**
 * 🔴🔴 (Arno, 01/12/2026, 22h52) PNO, taxe foncière — « Date à renseigner » : la date anniversaire et la périodicité saisies sur la ligne, écrites dans la donnée
 * du FORMULAIRE DU BIEN (la même que le bloc « Assurance PNO » ou « Taxe foncière ») — seulement si elle est vide ; journal du bien. Pour la PNO, une date
 * n'existe qu'avec « Assurance PNO : Oui » (la règle du formulaire) : la réponse passe à « Oui », et la fenêtre le dit avant.
 */
export async function poserDateAnniversaireSuivi(c: 'assurance_pno' | 'taxe_fonciere', lotId: number, brut: { date?: unknown; periodicite?: unknown }, auteur: Auteur):
  Promise<{ ok: true; dateAnniversaire: string } | { ok: false; motif: string }> {
  // 🔴 (Arno, 04/12/2026, accord explicite) la taxe foncière n'a plus de date propre au bien : l'échéance se règle dans Paramètres › Suivis (la PNO garde ce geste)
  if (c === 'taxe_fonciere') return { ok: false, motif: 'L’échéance de la taxe foncière se règle dans Paramètres › Suivis › Taxe foncière, pour tous les biens : rien n’est enregistré.' };
  if (!dateValideSuivi(brut.date)) return { ok: false, motif: 'La date anniversaire n’est pas une date valide.' };
  const per = brut.periodicite === undefined || brut.periodicite === null || brut.periodicite === '' ? 12 : Number(brut.periodicite);
  if (!Number.isInteger(per) || per < 1 || per > 120) return { ok: false, motif: 'La périodicité va de 1 à 120 mois.' };
  if (!(await colonneExisteMemo('gestion_annuaire_lot', 'tf_periodicite_mois'))) return { ok: false, motif: 'Mise à jour de la base à appliquer (migration 538) : rien n’est enregistré.' };
  const date = brut.date as string;
  const r = await withTransaction(async (q: RequeteTx) => {
    const { rows } = await q<{ pno: boolean | null; dpno: string | null; dtf: string | null }>(
      'SELECT assurance_pno AS pno, pno_date_anniversaire::text AS dpno, tf_date_anniversaire::text AS dtf FROM gestion_annuaire_lot WHERE id = $1 FOR UPDATE', [lotId]);
    const b = rows[0];
    if (b === undefined) return { ok: false as const, motif: 'Ce bien est introuvable : rien n’est enregistré.' };
    const existante = c === 'assurance_pno' ? (b.pno === true ? b.dpno : null) : b.dtf;
    if (existante !== null) return { ok: false as const, motif: `La date anniversaire est déjà renseignée (${fr(existante)}) : elle se modifie dans le formulaire du bien. Rien n’est enregistré.` };
    if (c === 'assurance_pno') await q('UPDATE gestion_annuaire_lot SET assurance_pno = true, pno_date_anniversaire = $2::date, pno_periodicite_mois = $3 WHERE id = $1', [lotId, date, per]);
    else await q('UPDATE gestion_annuaire_lot SET tf_date_anniversaire = $2::date, tf_periodicite_mois = $3 WHERE id = $1', [lotId, date, per]);
    await q(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, $2, $3, $4, $5)`,
      [lotId, `location_${c}_date`, `${config(c).titre} — date anniversaire renseignée depuis le suivi : ${fr(date)}, périodicité ${per} mois${c === 'assurance_pno' && b.pno !== true ? ` (Assurance PNO : ${b.pno === false ? 'Non' : 'non renseignée'} → Oui)` : ''}`,
        auteur.id, auteur.libelle]);
    return { ok: true as const };
  });
  if (!r.ok) return r;
  const e = echeanceSuiviAnnuel({ reference: date, periodiciteMois: per, derniereCouverte: null, aujourdhui: await aujourdhuiParis() });
  return { ok: true, dateAnniversaire: e.dateAnniversaire! };
}

// ── « NOTER UN APPEL » ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** « Noter un appel » sur une ligne d'un suivi : les contrôles des Entretiens (personne de la ligne, date et heure pas dans le futur, résultat, commentaire). */
export async function noterAppelSuivi(c: CleSuiviAnnuel, brut: { lotId?: unknown; locataireId?: unknown; proprietaireId?: unknown; appeleLe?: unknown; resultat?: unknown; commentaire?: unknown },
  auteur: Auteur, maintenant: Date = new Date()): Promise<{ etat: 'ok' } | { etat: 'refus'; motif: string } | { etat: 'sans_schema'; motif: string }> {
  const n = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null);
  const lotId = n(brut.lotId); const locataireId = n(brut.locataireId); const proprietaireId = n(brut.proprietaireId);
  if (lotId === null || (locataireId === null) === (proprietaireId === null)) return { etat: 'refus', motif: 'Ligne non désignée.' };
  const quand = typeof brut.appeleLe === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(brut.appeleLe) ? brut.appeleLe : null;
  if (quand === null) return { etat: 'refus', motif: 'La date et l’heure de l’appel sont obligatoires.' };
  const resultat = typeof brut.resultat === 'string' && (RESULTATS_APPEL as readonly string[]).includes(brut.resultat) ? brut.resultat : null;
  if (resultat === null) return { etat: 'refus', motif: 'Choisissez le résultat de l’appel.' };
  const commentaire = typeof brut.commentaire === 'string' && brut.commentaire.trim() !== '' ? brut.commentaire.trim() : null;
  if (commentaire !== null && commentaire.length > 2000) return { etat: 'refus', motif: 'Le commentaire dépasse 2 000 caractères.' };
  if (!(await suivisAnnuelsDisponibles())) return { etat: 'sans_schema', motif: 'Mise à jour de la base à appliquer (migration 537) : l’appel n’est pas enregistré.' };
  const { rows: f } = await query<{ futur: boolean }>(`SELECT ($1::timestamp AT TIME ZONE 'Europe/Paris') > $2::timestamptz + interval '5 minutes' AS futur`, [quand, maintenant.toISOString()]);
  if (f[0]?.futur === true) return { etat: 'refus', motif: 'La date de l’appel ne peut pas être dans le futur.' };
  const lu = await lireSuiviAnnuel(c, { nonLus: false });
  const ligne = lu.lignes.find((l) => l.lotId === lotId && (locataireId !== null ? l.pour !== 'proprietaire' && l.locataire.locataireId === locataireId
    : (l.proprietaires ?? []).some((p) => p.id === proprietaireId)));
  if (ligne === undefined) return { etat: 'refus', motif: locataireId !== null ? 'Ce locataire n’est plus en place dans ce bien : rien n’est enregistré.' : 'Ce propriétaire n’est pas celui de ce bien : rien n’est enregistré.' };
  const nom = locataireId !== null ? ligne.locataire.nom : (ligne.proprietaires ?? []).find((p) => p.id === proprietaireId)?.nom ?? '—';
  const mot: Record<string, string> = { joint: 'joint', messagerie: 'a laissé un message', injoignable: 'injoignable', promet_facture: 'promet d’envoyer le justificatif' };
  await withTransaction(async (q) => {
    await q(`INSERT INTO gestion_suivi_appel (suivi, lot_id, locataire_id, proprietaire_id, appele_le, resultat, commentaire, saisi_par, saisi_par_libelle)
      VALUES ($1, $2, $3, $4, $5::timestamp AT TIME ZONE 'Europe/Paris', $6, $7, $8, $9)`, [c, lotId, locataireId, proprietaireId, quand, resultat, commentaire, auteur.id, auteur.libelle]);
    await q(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, $2, $3, $4, $5)`,
      [lotId, `location_${c}_appel`, `appel au ${locataireId !== null ? 'locataire' : 'propriétaire'} ${nom} le ${quand.slice(8, 10)}/${quand.slice(5, 7)}/${quand.slice(0, 4)} à ${quand.slice(11, 16)} (${config(c).titre}) : ${mot[resultat]}${commentaire !== null ? ` — ${commentaire}` : ''}`,
        auteur.id, auteur.libelle]);
  });
  return { etat: 'ok' };
}

// ── LES LIENS DES MAILS ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** À la demande d'envoi (route `envois`, après le contrôle) : le lien envoi ↔ ligne du suivi. Sans la 537 : rien. Ne lève jamais. */
export async function noterMailSuivi(o: { suivi: CleSuiviAnnuel; lotId: number; locataireId?: number | null; proprietaireId?: number | null; cleIdempotence: string; modele: string | null; origine?: 'manuel' | 'automatique';
  /** 🔴 (Arno, 02/12/2026, 10h42 — 3a) les AUTRES biens que le mail liste (taxe foncière) : la conversation sur la ligne de chacun (539) */ autresLots?: readonly number[] }): Promise<void> {
  try {
    if (!(await suivisAnnuelsDisponibles())) return;
    await query(`INSERT INTO gestion_suivi_mail (suivi, lot_id, locataire_id, proprietaire_id, cle_idempotence, modele, origine) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (cle_idempotence) DO NOTHING`,
      [o.suivi, o.lotId, o.locataireId ?? null, o.proprietaireId ?? null, o.cleIdempotence, o.modele, o.origine ?? 'manuel']);
    await noterAutresBiensDuMail(o.suivi, o.cleIdempotence, o.lotId, o.autresLots ?? []);
  } catch (e) { console.warn('[suivis] lien du mail non noté : %s', (e as Error)?.message ?? 'erreur'); }
}

/** Les autres biens d'un envoi (539) ; sans la table : rien (le mail reste sur la ligne d'où il part). `q` : dans une transaction. */
export async function noterAutresBiensDuMail(suivi: CleSuiviAnnuel, cle: string, lotId: number, autres: readonly number[], q: (t: string, v: unknown[]) => Promise<unknown> = query): Promise<void> {
  const lots = [...new Set(autres)].filter((x) => x !== lotId);
  if (lots.length === 0 || !(await colonneExisteMemo('gestion_suivi_mail_bien', 'lot_id'))) return;
  await q(`INSERT INTO gestion_suivi_mail_bien (suivi, cle_idempotence, lot_id) SELECT $1, $2, x FROM unnest($3::bigint[]) x ON CONFLICT (cle_idempotence, lot_id) DO NOTHING`, [suivi, cle, lots]);
}

/**
 * 🔴🔴 (Arno, 02/12/2026, 10h42 — 3a) LES BIENS D'UN MAIL TAXE FONCIÈRE À UN PROPRIÉTAIRE, relus en base : parmi ceux que l'écran liste, seulement les biens
 * en gestion dont il est propriétaire (titulaire ou indivision en cours) — le bien de la ligne d'où part le mail toujours inclus. LECTURE SEULE.
 */
export async function biensDuMailTaxeFonciere(proprietaireId: number, lotId: number, demandes: readonly number[]): Promise<{ lotId: number; cle: string | null; logement: string }[] | null> {
  const lu = await lireSuiviAnnuel('taxe_fonciere', { nonLus: false });
  const siens = lu.lignes.filter((l) => (l.proprietaires ?? []).some((p) => p.id === proprietaireId));
  if (!siens.some((l) => l.lotId === lotId)) return null;
  const voulus = new Set([lotId, ...demandes]);
  return siens.filter((l) => voulus.has(l.lotId)).sort((a, b) => (a.lotId === lotId ? -1 : b.lotId === lotId ? 1 : a.lotId - b.lotId))
    .map((l) => ({ lotId: l.lotId, cle: l.lotCle, logement: l.logement ?? `Bien ${l.lotId}` }));
}

// ── LE DRIVE : `suiviAnnuelDriveRepo.ts` (le dépôt Drive est « server-only » : les commandes n'y touchent jamais) ──

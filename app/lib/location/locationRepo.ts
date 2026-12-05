import type { ComptesStatuts } from '../gestion/statutBien';
import type { EcartHonoraire } from './suivi/formulaireVersSuivi';
import { cleImmeuble } from '../gestion/syndics';
import { rattacherAnnexeALaCopropriete, rattacherBienALaCoproprieteDeSonAdresse } from '../gestion/digicodesBienRepo';
import { mandatParBienDisponible, mandatsDesBiensDuProprietaire, type MandatDUnBien } from './mandatParBienRepo';
import { query, withTransaction, type RequeteTx } from '../db/client';
import { dateMandatDisponible, mandatsDesProprietaires } from './mandatBienRepo';
import { contactsRattachesDuLocataire } from './rattachementsRepo';
import type { ContactRattache } from './rattachements';
import { preavisOuverts } from './preavisRepo';
import type { PreavisAffiche } from './preavis';
import { colonneExisteMemo } from './sondeLocation';
import { natureAdresseDisponible } from '../gestion/adresseSaisieRepo';
import { controlerAdresseBienExistant, ecrireNatureAdresseBien, type ControleAdresseBien } from './adresseBienRepo';
import { enregistrerAdresseSaisieDuLot } from '../adresse/adresseSaisieRepo';
import { sqlPersonneVivante } from '../gestion/personneVivanteSql';
import { conditionCoordonneeVivante } from '../gestion/coordonneeVivante';
import { normaliserTexte } from '../gestion/annuaire';
import { verifierCoordonnees } from '../gestion/annuaireEdition';
import { creerPersonne } from '../gestion/annuaireEditionRepo';
import {
  ficheLocataire, ficheLot, ficheProprietaire, rechercher, rechercherPersonnes,
  type FicheLocataire, type FicheLot, type FicheProprietaire, type PersonneTrouvee,
} from '../gestion/annuaireRepo';
import { analyserTerme } from '../gestion/annuaireRecherche';
import { occupationsDesSorties, sqlSortiesDuLocataire, statutLocataire, type StatutLocataire } from '../gestion/historiqueBien';
import { locatairesEnPreavis } from './preavisEnCoursRepo';
import { locationsAffichees } from '../gestion/honorairesGestionRepo';
import type { LocationAffichee } from '../gestion/honorairesGestion';
import type { Auteur } from '../gestion/gestes';
import { sortieDe, sortieDisponible } from './portefeuilleRepo';
import { annexeNomPnoDisponible, bienCompletDisponible, complementsDuBien, dpeNonSoumisDisponible, type ComplementsFiche } from './creationBienRepo';
import { manquesDpeEntretien, refusNomAnnexe, verifierComplements } from './bienComplet';
import { enregistrerEntretiens, entretienDisponible } from './entretienAnnexeRepo';
import { verifierEntretiens } from './entretien';
import { aujourdhuiParis } from './reglagesDpe';
import { annotationPropre } from './annexeLocation';
import type { SortiePortefeuille } from './recherchePortefeuille';
import { categorieDuBien, verifierChampsBien, type BienLocation, type Categorie, type ChampsBien } from './locationBien';
import { fichesAutonomesDuLot, type FicheAutonomeAffichee } from './regroupementRepo';
import { conditionsEntreeDisponible, conditionsParOccupation, type ConditionsEntreeLues } from './conditionsEntreeRepo';import { origineProprietaireDisponible } from './origineProprietaireRepo';
import { verifierOrigineProprietaire, type OrigineProprietaire } from './origineProprietaire';


/**
 * ══ 🔴🔴 TUILE LOCATION — LE DÉPÔT (correction d'Arno du 17/10/2026). IMPUR (base). ══════════════════════════════════
 *
 * « Seules les DONNÉES sont communes (personnes, biens, annexes, locations) ; les ÉCRANS de la Location sont exclusivement
 * dans /admin/location. » Ce dépôt lit donc LES MÊMES tables que la Gestion, par LES MÊMES fonctions de lecture
 * (`ficheProprietaire`, `ficheLot`, `ficheLocataire`, `rechercherPersonnes`) : une modification d'un côté se voit de
 * l'autre, par construction. Il n'ajoute que ce que la Location demande en plus (migration 372) : N° de mandat de
 * gestion, caractéristiques du bien, annexes en arbre.
 *
 * 🔴 RIEN N'EST SUPPRIMÉ : aucun DELETE ici. Le lien annexe → logement est garanti par la base (ni modification, ni
 * suppression). Tout changement est journalisé dans `gestion_journal`.
 * ⚠️ SANS LA MIGRATION 372 : les fonctions qui en dépendent rendent `sans_schema`.
 */

export function locationDisponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_annuaire_proprietaire', 'numero_mandat_gestion');
}

export type Issue<T = undefined> =
  | { etat: 'ok'; data: T }
  | { etat: 'sans_schema' }
  | { etat: 'inconnu' }
  /* 🔴 Arno (30/11/2026) — `ecartsSuivi` : la ligne du Suivi porte d'autres honoraires que le formulaire ; l'écran pose « ancienne → nouvelle ». */
  | { etat: 'refus'; motif: string; ecartsSuivi?: EcartHonoraire[] };

const num = (v: string | null): number | null => (v === null ? null : Number(v));

// ── LA RECHERCHE UNIQUE ──────────────────────────────────────────────────────────────────────────────────────────

export interface ResultatsLocation {
  personnes: PersonneTrouvee[];
  biens: { id: number; numero: string; adresse: string | null; commune: string | null; proprietaire: string | null }[];
  tronque: boolean;
}

/** Une personne (nom, téléphone, e-mail) ou un bien (adresse, n° de lot) : la MÊME recherche que l'annuaire. */
export async function rechercherLocation(brut: string): Promise<ResultatsLocation | null> {
  const t = analyserTerme(brut);
  if (t.vide) return { personnes: [], biens: [], tronque: false };
  const [p, b] = await Promise.all([rechercherPersonnes(t), rechercher(t)]);
  if (p.etat !== 'ok' || b.etat !== 'ok') return null;
  const vus = new Set<number>();
  const biens: ResultatsLocation['biens'] = [];
  for (const l of b.data.lignes) {
    if (l.lotId === null || vus.has(l.lotId)) continue;
    vus.add(l.lotId);
    biens.push({ id: l.lotId, numero: l.lotNumero ?? '', adresse: l.adresse, commune: l.commune, proprietaire: l.proprietaireNom });
  }
  return { personnes: p.data.personnes, biens, tronque: p.data.tronque || b.data.tronque };
}

// ── LES LISTES DE L'ACCUEIL ──────────────────────────────────────────────────────────────────────────────────────

export const TAILLE_PAGE = 50;

/**
 * 🔴 REFONTE DE L'ACCUEIL (17/10/2026) — « actifs » ou « anciens » (sortis du portefeuille, migration 373). Sans la
 * migration : tout est actif, et la liste des anciens est vide.
 */
async function filtreSortie(alias: string, anciens: boolean): Promise<string> {
  if (!(await sortieDisponible())) return anciens ? ' AND false' : '';
  return ` AND ${alias}.sorti_portefeuille_le IS ${anciens ? 'NOT ' : ''}NULL`;
}

export interface PageListe<T> { lignes: T[]; total: number; page: number }
export interface LigneProprietaire { id: number; nom: string; biens: number; numeroMandat: string | null }
export interface LigneLocataire { id: number; nom: string; enPlace: boolean; logement: string | null; lotId: number | null;
  /** 🔴 Arno (18/11/2026) — les trois états de la fiche (`statutLocataire`) : en place, en préavis, ancien. */
  statut: StatutLocataire }

export async function listeProprietaires(page: number, filtre = '', anciens = false): Promise<PageListe<LigneProprietaire>> {
  const vivante = (await sqlPersonneVivante('p')) + await filtreSortie('p', anciens);
  const avecMandat = await locationDisponible();
  const motif = `%${normaliserTexte(filtre)}%`;
  const { rows } = await query<{ id: string; nom: string; biens: number; mandat: string | null; total: number }>(
    `SELECT p.id::text, p.nom_complet AS nom, ${!avecMandat ? 'NULL::text' : !(await mandatParBienDisponible()) ? 'p.numero_mandat_gestion'
      // 🔴🔴 (Arno, 18/11/2026, « Mandat par bien », 492) les n° de ses biens ; sans (avant la reprise) : l'ancien n° de sa fiche
      : `coalesce((SELECT string_agg(DISTINCT l.mandat_gestion_numero, ', ') FROM gestion_annuaire_lot l WHERE l.mandat_gestion_numero IS NOT NULL
           AND (l.proprietaire_id = p.id OR l.id IN (SELECT lp.lot_id FROM gestion_annuaire_lot_proprietaire lp WHERE lp.proprietaire_id = p.id AND lp.jusqu_a IS NULL))),
         p.numero_mandat_gestion)`} AS mandat,
            (SELECT count(*)::int FROM gestion_annuaire_lot l WHERE l.proprietaire_id = p.id) AS biens,
            count(*) OVER ()::int AS total
       FROM gestion_annuaire_proprietaire p
      WHERE ${vivante} AND p.nom_normalise LIKE $1
      ORDER BY p.nom_normalise, p.id
      LIMIT ${TAILLE_PAGE} OFFSET $2`, [motif, page * TAILLE_PAGE]);
  return {
    lignes: rows.map((r) => ({ id: Number(r.id), nom: r.nom, biens: r.biens, numeroMandat: r.mandat })),
    total: rows[0]?.total ?? 0, page,
  };
}

export async function listeLocataires(page: number, filtre = '', anciens = false): Promise<PageListe<LigneLocataire>> {
  const vivante = (await sqlPersonneVivante('p')) + await filtreSortie('p', anciens);
  const motif = `%${normaliserTexte(filtre)}%`;
  const { rows } = await query<{ id: string; nom: string; sorties: (string | null)[] | null; logement: string | null; lot_id: string | null; total: number }>(
    `SELECT p.id::text, p.nom, ${sqlSortiesDuLocataire('p')} AS sorties,
            nullif(concat_ws(', ', lo.adresse, lo.commune), '') AS logement, lo.id::text AS lot_id,
            count(*) OVER ()::int AS total
       FROM gestion_annuaire_locataire p
       LEFT JOIN LATERAL (SELECT id, lot_id FROM gestion_annuaire_occupation x
                           WHERE x.locataire_id = p.id AND x.sortie IS NULL ORDER BY x.entree DESC NULLS LAST, x.id DESC LIMIT 1) o ON true
       LEFT JOIN gestion_annuaire_lot lo ON lo.id = o.lot_id
      WHERE ${vivante} AND p.nom_normalise LIKE $1
      ORDER BY (o.id IS NULL), p.nom_normalise, p.id
      LIMIT ${TAILLE_PAGE} OFFSET $2`, [motif, page * TAILLE_PAGE]);
  // 🔴 Arno (18/11/2026) — en place / en préavis / ancien : la règle unique de la fiche (`statutLocataire`).
  const preavis = await locatairesEnPreavis(rows.map((r) => Number(r.id)));
  return {
    lignes: rows.map((r) => {
      const statut = statutLocataire(occupationsDesSorties(r.sorties), preavis[String(Number(r.id))] !== undefined);
      return { id: Number(r.id), nom: r.nom, enPlace: statut !== 'ancien', statut, logement: r.logement, lotId: num(r.lot_id) };
    }),
    total: rows[0]?.total ?? 0, page,
  };
}

/** Les colonnes d'un bien que la Location lit en plus de la fiche commune (migration 372). */
function colonnesBien(avec372: boolean, alias = 'lo'): string {
  return avec372
    ? `${alias}.categorie, ${alias}.etage, ${alias}.porte, ${alias}.num_lot_copro, ${alias}.surface_carrez_m2::text,
       ${alias}.surface_exterieure_m2::text,
       (SELECT a.parent_id::text FROM gestion_lot_annexe a WHERE a.annexe_id = ${alias}.id) AS parent_id`
    : `NULL::text AS categorie, NULL::text AS etage, NULL::text AS porte, NULL::text AS num_lot_copro,
       NULL::text AS surface_carrez_m2, NULL::text AS surface_exterieure_m2, NULL::text AS parent_id`;
}

interface LigneBienSql {
  id: string; wippimmo_id: string; adresse: string | null; code_postal: string | null; commune: string | null;
  nature: string | null; type_bien: string | null; categorie: string | null; etage: string | null; porte: string | null;
  num_lot_copro: string | null; surface_carrez_m2: string | null; surface_exterieure_m2: string | null;
  parent_id: string | null; proprietaire: string | null; locataire: string | null; sorti: boolean;
  adresse_autre?: boolean | null; parking_situation?: string | null; parking_type?: string | null;
  nom_annexe?: string | null;
  annotation?: string | null; detachee?: boolean | null; detachee_le?: string | null;
  adresse_nature?: string | null;
}

const versBien = (r: LigneBienSql): BienLocation => ({
  id: Number(r.id), numero: r.wippimmo_id, adresse: r.adresse, codePostal: r.code_postal, commune: r.commune,
  nature: r.nature, typeBien: r.type_bien,
  categorie: categorieDuBien({ categorie: r.categorie, nature: r.nature, typeBien: r.type_bien }),
  etage: r.etage, porte: r.porte, numLotCopro: r.num_lot_copro,
  surfaceCarrezM2: num(r.surface_carrez_m2), surfaceExterieureM2: num(r.surface_exterieure_m2),
  parentId: num(r.parent_id), proprietaire: r.proprietaire, locataireEnPlace: r.locataire,
  creeDansLApplication: r.wippimmo_id.startsWith('app-'),
  sorti: r.sorti,
  adresseAutre: r.adresse_autre === true,
  parkingSituation: r.parking_situation ?? null,
  parkingType: r.parking_type ?? null,
  nomAnnexe: r.nom_annexe ?? null,
  annotation: r.annotation ?? null,
  detachee: r.detachee === true,
  detacheeLe: r.detachee_le ?? null,
  // 🔴 (Arno, 17/11/2026, « Adresses uniformisées », lot 3, migration 485) la nature de l'adresse : « hors liste — à vérifier » se montre
  adresseNature: r.adresse_nature === 'liste' || r.adresse_nature === 'hors_liste' ? r.adresse_nature : null,
});

async function lireBiens(where: string, params: unknown[], suffixe = ''): Promise<BienLocation[]> {
  const avec372 = await locationDisponible();
  const { rows } = await query<LigneBienSql>(
    `SELECT lo.id::text, lo.wippimmo_id, lo.adresse, lo.code_postal, lo.commune, lo.nature, lo.type_bien,
            ${colonnesBien(avec372)},
            ${(await sortieDisponible()) ? 'lo.sorti_portefeuille_le IS NOT NULL' : 'false'} AS sorti,
            ${(await colonneExisteMemo('gestion_annuaire_lot', 'adresse_autre')) ? 'lo.adresse_autre, lo.parking_situation, lo.parking_type'
    : 'NULL::boolean AS adresse_autre, NULL::text AS parking_situation, NULL::text AS parking_type'},
            ${(await annexeNomPnoDisponible()) ? 'lo.nom_annexe' : 'NULL::text AS nom_annexe'},
            ${(await natureAdresseDisponible('gestion_annuaire_lot')) ? 'lo.adresse_nature' : 'NULL::text AS adresse_nature'},
            ${(await entretienDisponible()) ? 'lo.annotation, lo.annexe_detachee_le IS NOT NULL AS detachee, lo.annexe_detachee_le::text AS detachee_le' : 'NULL::text AS annotation, false AS detachee, NULL::text AS detachee_le'},
            coalesce(pr.nom_complet, lo.proprietaire_texte) AS proprietaire,
            (SELECT l.nom FROM gestion_annuaire_occupation o JOIN gestion_annuaire_locataire l ON l.id = o.locataire_id
              WHERE o.lot_id = lo.id AND o.sortie IS NULL ORDER BY o.entree DESC NULLS LAST, o.id DESC LIMIT 1) AS locataire
       FROM gestion_annuaire_lot lo
       LEFT JOIN gestion_annuaire_proprietaire pr ON pr.id = lo.proprietaire_id
      WHERE ${where}
      ${suffixe}`, params);
  return rows.map(versBien);
}

/** Les biens de l'accueil : les logements (et les biens autonomes), chacun avec ses annexes en arbre. */
export async function listeBiens(page: number, filtre = '', anciens = false): Promise<PageListe<BienLocation & { annexes: BienLocation[] }>> {
  const avec372 = await locationDisponible();
  const motif = `%${normaliserTexte(filtre)}%`;
  // Actifs : les logements (et biens autonomes), leurs annexes dessous. Anciens : tous les biens sortis, à plat.
  const condition = `coalesce(lo.adresse_normalisee, '') LIKE $1${await filtreSortie('lo', anciens)}
    ${avec372 && !anciens ? 'AND NOT EXISTS (SELECT 1 FROM gestion_lot_annexe a WHERE a.annexe_id = lo.id)' : ''}`;
  const { rows: t } = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM gestion_annuaire_lot lo WHERE ${condition}`, [motif]);
  const tetes = await lireBiens(condition, [motif, page * TAILLE_PAGE],
    `ORDER BY lo.adresse_normalisee NULLS LAST, lo.id LIMIT ${TAILLE_PAGE} OFFSET $2`);
  const annexes = avec372 && tetes.length > 0 && !anciens
    ? await lireBiens(`lo.id IN (SELECT annexe_id FROM gestion_lot_annexe WHERE parent_id = ANY($1::bigint[]))${await filtreSortie('lo', false)}`,
      [tetes.map((b) => b.id)], 'ORDER BY lo.id')
    : [];
  return {
    // 🔴 TOUJOURS un tableau `annexes`, vide pour un bien sans annexe (l'écran ne lit jamais `undefined`).
    lignes: tetes.map((b) => ({ ...b, annexes: annexes.filter((a) => a.parentId === b.id) })),
    total: t[0]?.n ?? 0, page,
  };
}

// ── LES FICHES ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface FicheProprietaireLocation {
  fiche: FicheProprietaire;
  /** Sorti du portefeuille (quand, par qui) ; `null` = dans le portefeuille. */
  sortie: SortiePortefeuille | null;
  numeroMandat: string | null;
  /** N° de mandat de transaction locative (migration 379) ; `undefined` sans elle. */
  numeroMandatTransaction?: string | null;
  /** « Propriétaire(s) en gestion ? » (migration 375) : `null` = question jamais posée (ou migration absente). */
  enGestion: boolean | null;
  /** Arno (21/10/2026) — ses biens par STATUT (annexes rattachées exclues) : la mention calculée « En gestion : oui (N biens) »… */
  statutsBiens: ComptesStatuts;
  /** Arno (21/10/2026, 397) — les dates de signature des mandats (`undefined` sans la migration). */
  mandatGestionSigneLe?: string | null;
  /** 🔴🔴 Arno (18/11/2026, « Mandat par bien », 492) — les n° de mandat de SES BIENS (lecture seule) ; `undefined` sans la 492. */
  mandatsBiens?: MandatDUnBien[];
  mandatTransactionSigneLe?: string | null;
  /** Ses biens EN ARBRE (logement puis annexes), lus avec les caractéristiques de la Location. */
  biens: BienLocation[];
  location372: boolean;
}

export async function ficheProprietaireLocation(id: number): Promise<Issue<FicheProprietaireLocation>> {
  const f = await ficheProprietaire(id);
  if (f.etat !== 'ok') return f.etat === 'inconnu' ? { etat: 'inconnu' } : { etat: 'sans_schema' };
  const avec372 = await locationDisponible();
  const mandat = avec372
    ? (await query<{ m: string | null }>('SELECT numero_mandat_gestion AS m FROM gestion_annuaire_proprietaire WHERE id = $1', [id])).rows[0]?.m ?? null
    : null;
  const biens = await lireBiens(
    `lo.proprietaire_id = $1 OR lo.id IN (SELECT lot_id FROM gestion_annuaire_lot_proprietaire WHERE proprietaire_id = $1 AND jusqu_a IS NULL)`,
    [id], 'ORDER BY lo.adresse_normalisee NULLS LAST, lo.id');
  const enGestion = (await colonneExisteMemo('gestion_annuaire_proprietaire', 'en_gestion'))
    ? (await query<{ g: boolean | null }>('SELECT en_gestion AS g FROM gestion_annuaire_proprietaire WHERE id = $1', [id])).rows[0]?.g ?? null
    : null;
  const transaction = (await colonneExisteMemo('gestion_annuaire_proprietaire', 'numero_mandat_transaction'))
    ? (await query<{ m: string | null }>('SELECT numero_mandat_transaction AS m FROM gestion_annuaire_proprietaire WHERE id = $1', [id])).rows[0]?.m ?? null
    : undefined;
  const dates = (await mandatsDesProprietaires([id]))[0];
  const avecDates = await dateMandatDisponible();
  const statutsBiens: ComptesStatuts = { en_gestion: 0, location_seule: 0, ancienne_gestion: 0 };
  for (const b of f.data.biens) {
    if (b.annexeDe != null && b.detachee !== true) continue;   // une annexe rattachée suit son bien : elle ne compte pas à part
    statutsBiens[b.statut ?? (b.fin === null ? 'en_gestion' : 'ancienne_gestion')] += 1;
  }
  // 🔴🔴 (Arno, 18/11/2026, « Mandat par bien », 492) « la liste en lecture seule des n° de ses biens (chacun modifiable sur son bien) »
  const mandatsBiens = (await mandatParBienDisponible()) ? await mandatsDesBiensDuProprietaire(id) : undefined;
  return { etat: 'ok', data: { ...(mandatsBiens !== undefined ? { mandatsBiens } : {}), fiche: f.data, sortie: await sortieDe('proprietaire', id), numeroMandat: mandat, numeroMandatTransaction: transaction, enGestion, statutsBiens, biens, location372: avec372,
    ...(avecDates ? { mandatGestionSigneLe: dates?.gestion.signeLe ?? null, mandatTransactionSigneLe: dates?.transaction.signeLe ?? null } : {}) } };
}

export interface LocationDuLocataire {
  occupationId: number; lotId: number | null; adresse: string | null; commune: string | null;
  entree: string | null; sortie: string | null; location: LocationAffichee | null;
}
export interface FicheLocataireLocation {
  fiche: FicheLocataire; sortie: SortiePortefeuille | null; locations: LocationDuLocataire[];
  /** Les préavis OUVERTS de ses locations (migration 383 ; vide sans elle), par occupation. */
  preavis?: { occupationId: number; preavis: PreavisAffiche & { dureeProposee: number | null } }[];
  /**
   * Arno (20/10/2026) — les CONDITIONS D'ENTRÉE de ses baux (migration 391), une par bail (une entrée = un jeu) ;
   * `conditionsEntreeDisponible` = false sans la migration (l'encart le dit, rien d'autre ne change).
   */
  conditionsEntree?: ConditionsEntreeLues[];
  conditionsEntreeDisponible?: boolean;
  /** Arno (20/10/2026, 393) — ses garants et contacts rattachés ; `null` sans la migration (rien ne s'affiche). */
  contactsRattaches?: ContactRattache[] | null;
}

export async function ficheLocataireLocation(id: number): Promise<Issue<FicheLocataireLocation>> {
  const f = await ficheLocataire(id);
  if (f.etat !== 'ok') return f.etat === 'inconnu' ? { etat: 'inconnu' } : { etat: 'sans_schema' };
  const { rows } = await query<{ id: string; lot_id: string | null; adresse: string | null; commune: string | null; entree: string | null; sortie: string | null }>(
    `SELECT o.id::text, o.lot_id::text, lo.adresse, lo.commune, o.entree::text, o.sortie::text
       FROM gestion_annuaire_occupation o LEFT JOIN gestion_annuaire_lot lo ON lo.id = o.lot_id
      WHERE o.locataire_id = $1 ORDER BY (o.sortie IS NULL) DESC, o.entree DESC NULLS LAST, o.id DESC`, [id]);
  const conditions = await locationsAffichees(rows.map((r) => Number(r.id)));
  return {
    etat: 'ok',
    data: {
      fiche: f.data,
      sortie: await sortieDe('locataire', id),
      locations: rows.map((r) => ({
        occupationId: Number(r.id), lotId: num(r.lot_id), adresse: r.adresse, commune: r.commune,
        entree: r.entree, sortie: r.sortie, location: conditions.get(Number(r.id)) ?? null,
      })),
      preavis: [...(await preavisOuverts(rows.filter((r) => r.sortie === null).map((r) => Number(r.id)))).values()]
        .map((p) => ({ occupationId: p.occupationId, preavis: p })),
      conditionsEntree: [...new Map([...(await conditionsParOccupation(rows.map((r) => Number(r.id)))).values()].map((c) => [c.bailCle, c])).values()],
      contactsRattaches: await contactsRattachesDuLocataire(id),
      conditionsEntreeDisponible: await conditionsEntreeDisponible(),
    },
  };
}

export interface FicheBienLocation {
  fiche: FicheLot;
  /** Sorti du portefeuille (quand, par qui) ; `null` = dans le portefeuille. */
  sortie: SortiePortefeuille | null;
  bien: BienLocation;
  /** Le logement d'origine quand ce bien est une annexe. */
  parent: BienLocation | null;
  /** Les annexes de ce logement (vide pour une annexe). */
  annexes: BienLocation[];
  /** Les conditions (loyer de départ, taux, honoraires) de chaque occupation du bien. */
  locations: { occupationId: number; location: LocationAffichee | null }[];
  /** Les autres biens du même propriétaire qu'on peut rattacher comme annexe (ni logement à annexes, ni annexe). */
  rattachables: BienLocation[];
  location372: boolean;
  /** Les informations complémentaires (migration 374) ; `null` sans elle. */
  complements: ComplementsFiche | null;
  /**
   * Arno (19/10/2026) — LES FICHES AUTONOMES (migration 386) qui le concernent : celles dont il fait partie (« Issu de »,
   * ses lots, « réintégrée ») et, pour une fiche d'origine, celles de ses lots. Vide sans la migration.
   */
  autonomes?: FicheAutonomeAffichee[];
  /** Les préavis OUVERTS de ses occupants en place (migration 383 ; vide sans elle). */
  preavis?: { occupationId: number; preavis: PreavisAffiche & { dureeProposee: number | null } }[];
}

export async function ficheBienLocation(id: number): Promise<Issue<FicheBienLocation>> {
  const f = await ficheLot(id);
  if (f.etat !== 'ok') return f.etat === 'inconnu' ? { etat: 'inconnu' } : { etat: 'sans_schema' };
  const avec372 = await locationDisponible();
  const [bien] = await lireBiens('lo.id = $1', [id]);
  const parent = bien.parentId === null ? null : (await lireBiens('lo.id = $1', [bien.parentId]))[0] ?? null;
  const annexes = avec372
    ? await lireBiens('lo.id IN (SELECT annexe_id FROM gestion_lot_annexe WHERE parent_id = $1)', [id], 'ORDER BY lo.id')
    : [];
  const conditions = await locationsAffichees(f.data.occupations.map((o) => o.occupationId));
  const rattachables = avec372 && bien.parentId === null && f.data.proprietaireId !== null
    ? await lireBiens(
      `lo.proprietaire_id = $1 AND lo.id <> $2${await filtreSortie('lo', false)}
         AND NOT EXISTS (SELECT 1 FROM gestion_lot_annexe a WHERE a.annexe_id = lo.id OR a.parent_id = lo.id)`,
      [f.data.proprietaireId, id], 'ORDER BY lo.adresse_normalisee NULLS LAST, lo.id')
    : [];
  return {
    etat: 'ok',
    data: {
      fiche: f.data, sortie: await sortieDe('bien', id), bien, parent, annexes,
      locations: f.data.occupations.map((o) => ({ occupationId: o.occupationId, location: conditions.get(o.occupationId) ?? null })),
      rattachables, location372: avec372, complements: await complementsDuBien(id),
      autonomes: await fichesAutonomesDuLot(id),
      preavis: [...(await preavisOuverts(f.data.occupations.filter((o) => o.sortie === null).map((o) => o.occupationId))).values()]
        .map((p) => ({ occupationId: p.occupationId, preavis: p })),
    },
  };
}

// ── LE DÉDOUBLONNAGE À LA SAISIE ─────────────────────────────────────────────────────────────────────────────────

export interface Doublon { valeur: string; sujet: 'proprietaire' | 'locataire'; id: number; nom: string }

/**
 * « Cette coordonnée est déjà sur la fiche X » : un e-mail ou un téléphone saisi, comparé (forme canonique, celle de la
 * saisie) aux coordonnées vivantes de l'annuaire. Une SUGGESTION, jamais une fusion.
 */
export async function chercherDoublons(saisies: readonly { sorte: 'telephone' | 'email'; valeur: string }[]): Promise<Doublon[]> {
  const canoniques: { valeur: string; affichage: string }[] = [];
  for (const s of saisies) {
    if (s.valeur.trim() === '') continue;
    const v = verifierCoordonnees([{ sorte: s.sorte, valeur: s.valeur, libelle: '' }]);
    if (v.ok && v.retenues[0] !== undefined) canoniques.push({ valeur: v.retenues[0].valeur, affichage: s.valeur.trim() });
  }
  if (canoniques.length === 0) return [];
  const vivanteP = await sqlPersonneVivante('p');
  const vivanteL = await sqlPersonneVivante('l');
  const coordVivante = await conditionCoordonneeVivante('c');
  const { rows } = await query<{ valeur: string; sujet: 'proprietaire' | 'locataire'; id: string; nom: string }>(
    `SELECT DISTINCT c.valeur, c.sujet, c.sujet_id::text AS id, coalesce(p.nom_complet, l.nom) AS nom
       FROM gestion_annuaire_contact c
       LEFT JOIN gestion_annuaire_proprietaire p ON c.sujet = 'proprietaire' AND p.id = c.sujet_id AND ${vivanteP}
       LEFT JOIN gestion_annuaire_locataire l ON c.sujet = 'locataire' AND l.id = c.sujet_id AND ${vivanteL}
      WHERE c.valeur = ANY($1::text[]) AND c.absent_le IS NULL${coordVivante}
        AND coalesce(p.id, l.id) IS NOT NULL
      ORDER BY 2, 4`, [canoniques.map((c) => c.valeur)]);
  return rows.map((r) => ({
    valeur: canoniques.find((c) => c.valeur === r.valeur)?.affichage ?? r.valeur, sujet: r.sujet, id: Number(r.id), nom: r.nom,
  }));
}

// ── LES ÉCRITURES ────────────────────────────────────────────────────────────────────────────────────────────────

async function journaliser(q: RequeteTx, entite: 'annuaire' | 'annuaire_lot', id: number, action: string,
  avant: string | null, apres: string | null, commentaire: string, auteur: Auteur): Promise<void> {
  await q(
    `INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, [entite, id, action, avant, apres, commentaire, auteur.id, auteur.libelle]);
}

/** Le N° de mandat (de gestion, ou de transaction locative — migration 379) : texte libre, facultatif — jamais généré, jamais vérifié. */
export async function enregistrerMandat(proprietaireId: number, brut: unknown, auteur: Auteur, sorte: 'gestion' | 'transaction' = 'gestion'): Promise<Issue> {
  if (!(await locationDisponible())) return { etat: 'sans_schema' };
  const colonne = sorte === 'transaction' ? 'numero_mandat_transaction' : 'numero_mandat_gestion';
  if (sorte === 'transaction' && !(await colonneExisteMemo('gestion_annuaire_proprietaire', colonne))) return { etat: 'sans_schema' };
  const texte = typeof brut === 'string' && brut.trim() !== '' ? brut.trim().slice(0, 80) : null;
  return withTransaction(async (q) => {
    const { rows } = await q<{ m: string | null }>(
      `SELECT ${colonne} AS m FROM gestion_annuaire_proprietaire WHERE id = $1 FOR UPDATE`, [proprietaireId]);
    if (rows[0] === undefined) return { etat: 'inconnu' as const };
    if ((rows[0].m ?? null) === texte) return { etat: 'ok' as const, data: undefined };
    await q(`UPDATE gestion_annuaire_proprietaire SET ${colonne} = $2 WHERE id = $1`, [proprietaireId, texte]);
    await journaliser(q, 'annuaire', proprietaireId, sorte === 'transaction' ? 'location_numero_mandat_transaction' : 'location_numero_mandat', rows[0].m, texte,
      sorte === 'transaction' ? 'N° de mandat de transaction locative (saisi dans la Location)' : 'N° de mandat de gestion (saisi dans la Location)', auteur);
    return { etat: 'ok' as const, data: undefined };
  });
}

/**
 * Les caractéristiques d'un bien. 🔴 L'ADRESSE n'est modifiable que pour un bien CRÉÉ DANS L'APPLICATION : celle d'un bien
 * importé est tenue par WIPPIMMO, et l'import la réécrirait sans le dire.
 */
export async function modifierBien(lotId: number, brut: Record<string, unknown>, auteur: Auteur,
  /** 🔴 (lot 3) le contrôle d'adresse déjà fait par l'appelant (la fiche entière contrôle tout AVANT toute écriture) ; absent : fait ici */
  controleAdresse?: ControleAdresseBien): Promise<Issue> {
  if (!(await locationDisponible())) return { etat: 'sans_schema' };
  // 🔴 (Arno, 05/12/2026) un étage DÉJÀ enregistré, renvoyé tel quel (une autre rubrique change), n'est pas à reconfirmer : les valeurs existantes ne changent pas
  const etageEnBase = typeof brut.etage === 'string' && brut.etageConfirme !== true
    ? (await query<{ etage: string | null }>('SELECT etage FROM gestion_annuaire_lot WHERE id = $1', [lotId])).rows[0]?.etage ?? null : null;
  const v = verifierChampsBien(etageEnBase !== null && etageEnBase.trim() === (brut.etage as string).trim() ? { ...brut, etageConfirme: true } : brut);
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  const c = v.valeurs;
  // 🔴🔴 (Arno, 17/11/2026, « Adresses uniformisées », lot 3, migration 485) l'adresse d'un bien créé ici, nouvelle ou changée : choisie dans la
  // liste (retrouvée), ou « hors liste » confirmée ; une adresse non touchée n'est ni revérifiée ni requalifiée — AVANT toute écriture
  const adr = controleAdresse ?? await controlerAdresseBienExistant(lotId, c, brut.adresseSaisie);
  if (!adr.ok) return { etat: 'refus', motif: adr.motif };
  // Le NOM d'une annexe « Autre » (migration 378) : envoyé par la fiche qui le montre ; obligatoire pour elle.
  const avecNom = Object.prototype.hasOwnProperty.call(brut, 'nomAnnexe') && (await annexeNomPnoDisponible());
  const refusNom = avecNom ? refusNomAnnexe(c.categorie, brut.nomAnnexe) : null;
  if (refusNom !== null) return { etat: 'refus', motif: refusNom.charAt(0).toUpperCase() + refusNom.slice(1) };
  const nomAnnexe = c.categorie === 'autre' && typeof brut.nomAnnexe === 'string' ? brut.nomAnnexe.trim().slice(0, 80) : null;
  const avecAnnotation = Object.prototype.hasOwnProperty.call(brut, 'annotation') && (await entretienDisponible());
  return withTransaction(async (q) => {
    const { rows } = await q<{ wippimmo_id: string; avant: string; immeuble: string | null; adresse: string | null }>(
      `SELECT wippimmo_id, concat_ws(' | ', categorie, etage, porte, num_lot_copro, surface_carrez_m2, surface_exterieure_m2,
              adresse, code_postal, commune) AS avant, immeuble, adresse FROM gestion_annuaire_lot WHERE id = $1 FOR UPDATE`, [lotId]);
    if (rows[0] === undefined) return { etat: 'inconnu' as const };
    const app = rows[0].wippimmo_id.startsWith('app-');
    await q(
      `UPDATE gestion_annuaire_lot SET categorie = $2, etage = $3, porte = $4, num_lot_copro = $5,
              surface_carrez_m2 = $6, surface_exterieure_m2 = $7
              ${app ? ", adresse = $8, code_postal = $9, commune = $10, adresse_normalisee = $11" : ''}
        WHERE id = $1`,
      [lotId, c.categorie, c.etage, c.porte, c.numLotCopro, c.surfaceCarrezM2, c.surfaceExterieureM2,
        ...(app ? [c.adresse, c.codePostal, c.commune, normaliserTexte([c.adresse, c.commune].filter((x) => x !== null).join(' '))] : [])]);
    // 🔴🔴 (Arno, 27/11/2026, 23h30, point 4) l'adresse d'un bien de l'application CHANGE : son « Immeuble » (la clé de sa copropriété) la suit quand il
    //    n'était que son adresse (un « Immeuble » propre, venu de WIPPIMMO ou choisi, ne bouge pas) — ses digicodes et bâtiments vont dans la copropriété
    //    de la NOUVELLE adresse ; puis le bien rejoint la copropriété qui porte déjà cette adresse (une seule base). Journalisé.
    const ancienne = rows[0].adresse ?? '';
    if (app && c.adresse !== null && cleImmeuble(c.adresse) !== cleImmeuble(ancienne)
      && ((rows[0].immeuble ?? '').trim() === '' || cleImmeuble(rows[0].immeuble) === cleImmeuble(ancienne))) {
      await q('UPDATE gestion_annuaire_lot SET immeuble = $2 WHERE id = $1', [lotId, c.adresse]);
      await journaliser(q, 'annuaire_lot', lotId, 'immeuble_copropriete', rows[0].immeuble ?? ancienne, c.adresse,
        'l’immeuble du bien suit son adresse (copropriété de la nouvelle adresse)', auteur);
      await rattacherBienALaCoproprieteDeSonAdresse(q, lotId, auteur);
    }
    if (app && adr.ecrire) {
      await ecrireNatureAdresseBien(q, lotId, adr.nature);
      // 🔴🔴 (Arno, 20/11/2026, lot 7a) l'adresse changée, au format unique (le rapprochement précédent est fermé, jamais effacé)
      await enregistrerAdresseSaisieDuLot(q, lotId, { adresse: c.adresse, codePostal: c.codePostal, commune: c.commune, nature: adr.nature }, auteur);
    }
    if (avecNom) await q('UPDATE gestion_annuaire_lot SET nom_annexe = $2 WHERE id = $1', [lotId, nomAnnexe]);
    // L'annotation d'une annexe (migration 379) : envoyée par la carte qui la montre.
    if (avecAnnotation) await q('UPDATE gestion_annuaire_lot SET annotation = $2 WHERE id = $1', [lotId, annotationPropre(brut.annotation)]);
    await journaliser(q, 'annuaire_lot', lotId, 'location_bien_modifie', rows[0].avant, null,
      'caractéristiques du bien modifiées dans la Location', auteur);
    return { etat: 'ok' as const, data: undefined };
  });
}

/** Crée un bien (logement ou annexe) dans l'application, rattaché à son propriétaire. Clé « app-… ». */
async function insererBien(q: RequeteTx, o: { proprietaireId: number; champs: ChampsBien; categorie: Categorie }, auteur: Auteur): Promise<number> {
  const { rows: p } = await q<{ nom: string }>('SELECT nom_complet AS nom FROM gestion_annuaire_proprietaire WHERE id = $1', [o.proprietaireId]);
  if (p[0] === undefined) throw new RefusLocation('Ce propriétaire n’existe plus dans l’annuaire.');
  const c = o.champs;
  const cle = `app-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const { rows } = await q<{ id: string }>(
    `INSERT INTO gestion_annuaire_lot
       (wippimmo_id, proprietaire_id, proprietaire_texte, adresse, code_postal, commune, adresse_normalisee,
        categorie, etage, porte, num_lot_copro, surface_carrez_m2, surface_exterieure_m2)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id::text`,
    [cle, o.proprietaireId, p[0].nom, c.adresse, c.codePostal, c.commune,
      normaliserTexte([c.adresse, c.commune].filter((x) => x !== null).join(' ')),
      o.categorie, c.etage, c.porte, c.numLotCopro, c.surfaceCarrezM2, c.surfaceExterieureM2]);
  const id = Number(rows[0].id);
  // 🔴🔴 (Arno, 20/11/2026, lot 7a) l'adresse du bien, au format unique (rapprochement « saisie »), là où la table le permet
  await enregistrerAdresseSaisieDuLot(q, id, { adresse: c.adresse, codePostal: c.codePostal, commune: c.commune }, auteur);
  return id;
}

class RefusLocation extends Error {}

const refusOuErreur = (e: unknown): Issue<never> => {
  if (e instanceof RefusLocation) return { etat: 'refus', motif: e.message };
  const m = e instanceof Error ? e.message : '';
  if (/annexe d'annexe|a déjà des annexes|gestion_lot_annexe_unique_uq|gestion_lot_annexe_soi_chk/.test(m)) {
    return { etat: 'refus', motif: 'Ce bien ne peut pas devenir une annexe ici (il est déjà annexe, ou a lui-même des annexes).' };
  }
  throw e;
};

/** Ajoute une annexe NEUVE sous un logement : même propriétaire, même adresse (héritée), lien posé pour toujours. */
export async function ajouterAnnexe(parentId: number, brut: Record<string, unknown>, auteur: Auteur): Promise<Issue<{ id: number }>> {
  if (!(await locationDisponible())) return { etat: 'sans_schema' };
  const v = verifierChampsBien(brut);
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  const categorie: Categorie = v.valeurs.categorie !== null && v.valeurs.categorie !== 'logement' ? v.valeurs.categorie : 'cave';
  // Une annexe « Autre » porte un nom (Arno, 18/10/2026) — obligatoire dès que la migration 378 est là.
  const avecNom = await annexeNomPnoDisponible();
  const refusNom = avecNom ? refusNomAnnexe(categorie, brut.nomAnnexe) : null;
  if (refusNom !== null) return { etat: 'refus', motif: refusNom.charAt(0).toUpperCase() + refusNom.slice(1) };
  try {
    return await withTransaction(async (q) => {
      const { rows } = await q<{ proprietaire_id: string | null; adresse: string | null; code_postal: string | null; commune: string | null }>(
        'SELECT proprietaire_id::text, adresse, code_postal, commune FROM gestion_annuaire_lot WHERE id = $1 FOR UPDATE', [parentId]);
      const parent = rows[0];
      if (parent === undefined) return { etat: 'inconnu' as const };
      if (parent.proprietaire_id === null) throw new RefusLocation('Ce logement n’a pas de propriétaire rattaché : son annexe ne saurait à qui appartenir.');
      const id = await insererBien(q, {
        proprietaireId: Number(parent.proprietaire_id), categorie,
        champs: { ...v.valeurs, adresse: parent.adresse, codePostal: parent.code_postal, commune: parent.commune },
      }, auteur);
      await q('INSERT INTO gestion_lot_annexe (annexe_id, parent_id, pose_par_libelle) VALUES ($1, $2, $3)', [id, parentId, auteur.libelle]);
      // 🔴🔴 (demande du 28/11/2026, point 1) l'annexe ajoutée par sa carte rejoint la copropriété de son logement (même adresse) — le code commun
      await rattacherAnnexeALaCopropriete(q, id, parentId, auteur);
      if (avecNom && categorie === 'autre') await q('UPDATE gestion_annuaire_lot SET nom_annexe = $2 WHERE id = $1', [id, String(brut.nomAnnexe).trim().slice(0, 80)]);
      await journaliser(q, 'annuaire_lot', parentId, 'location_annexe_ajoutee', null, `annexe ${id} (${categorie})`,
        'annexe créée sous ce logement, dans la Location', auteur);
      return { etat: 'ok' as const, data: { id } };
    });
  } catch (e) { return refusOuErreur(e); }
}

/** Rattache un bien EXISTANT du même propriétaire comme annexe d'un logement. Le lien ne se défait plus. */
export async function rattacherAnnexe(parentId: number, annexeId: number, auteur: Auteur): Promise<Issue> {
  if (!(await locationDisponible())) return { etat: 'sans_schema' };
  try {
    return await withTransaction(async (q) => {
      const { rows } = await q<{ id: string; proprietaire_id: string | null }>(
        'SELECT id::text, proprietaire_id::text FROM gestion_annuaire_lot WHERE id = ANY($1::bigint[]) FOR UPDATE', [[parentId, annexeId]]);
      const p = rows.find((r) => Number(r.id) === parentId);
      const a = rows.find((r) => Number(r.id) === annexeId);
      if (p === undefined || a === undefined) return { etat: 'inconnu' as const };
      if (p.proprietaire_id === null || p.proprietaire_id !== a.proprietaire_id) {
        throw new RefusLocation('Une annexe se rattache à un logement du MÊME propriétaire.');
      }
      await q('INSERT INTO gestion_lot_annexe (annexe_id, parent_id, pose_par_libelle) VALUES ($1, $2, $3)', [annexeId, parentId, auteur.libelle]);
      await journaliser(q, 'annuaire_lot', parentId, 'location_annexe_rattachee', null, `annexe ${annexeId}`,
        'bien existant rattaché comme annexe de ce logement, dans la Location', auteur);
      // Arno (21/10/2026) : journalisé sur les DEUX biens (qui, quand, quel lot, quel bien) — l'annexe le dit aussi.
      await journaliser(q, 'annuaire_lot', annexeId, 'location_annexe_rattachee', null, `bien principal ${parentId}`,
        'rattaché comme annexe de ce bien principal', auteur);
      return { etat: 'ok' as const, data: undefined };
    });
  } catch (e) { return refusOuErreur(e); }
}

export interface CreationProprietaireBien {
  /** Un propriétaire EXISTANT (« Utiliser cette fiche » après une alerte de doublon), ou `null` pour en créer un. */
  proprietaireId: number | null;
  proprietaire: { civilite?: string | null; nom?: string; prenom?: string | null; adresse?: string | null;
    codePostal?: string | null; commune?: string | null; telephone?: string; email?: string; numeroMandat?: string };
  logement: Record<string, unknown>;
  annexes: Record<string, unknown>[];
  /** 🔴 Arno (25/10/2026, 425) — l'origine du contact du propriétaire CRÉÉ ici (obligatoire avec la 425). */
  origine?: unknown;
}

/**
 * « Nouveau propriétaire + bien + annexes », en une page. Deux temps, et c'est dit :
 *   ① la fiche du propriétaire (la création commune de l'annuaire, avec ses verrous et son journal) ;
 *   ② le logement, ses annexes et le N° de mandat, en UNE transaction.
 * Si ② échoue, la fiche ① reste (rien ne se supprime) et le motif le dit — le même partage que « Ajouter un occupant ».
 */
/* 🔴 (Arno, 18/11/2026, « Mandat par bien », réponse 9) l'ancienne page « Nouveau propriétaire + bien » (/admin/location/nouveau) est RETIRÉE : plus aucun
   écran ni aucune route n'appelle cette fonction ; elle reste pour les épreuves d'intégration qui s'en servent pour poser leurs données. La création
   d'un propriétaire et de son bien passe par « Créer un nouveau propriétaire » (`creerProprietairesEtBien`, tout ou rien). */
export async function creerProprietaireEtBiens(o: CreationProprietaireBien, auteur: Auteur): Promise<Issue<{ proprietaireId: number; logementId: number }>> {
  if (!(await locationDisponible())) return { etat: 'sans_schema' };
  const logement = verifierChampsBien(o.logement);
  if (!logement.ok) return { etat: 'refus', motif: logement.motif };
  if (logement.valeurs.adresse === null) return { etat: 'refus', motif: 'L’adresse du logement est obligatoire.' };
  // 🔴 Arno (18/10/2026) : l'ancienne page applique EXACTEMENT les règles du formulaire complet — DPE et « Entretien à
  //    prévoir » obligatoires pour un logement / local (`manquesDpeEntretien`), vérifiés AVANT toute écriture (la fiche du
  //    propriétaire comprise).
  const categorieLogement = logement.valeurs.categorie ?? 'logement';
  const avecDpe = categorieLogement === 'logement' || categorieLogement === 'local';
  const manqueDpe = avecDpe ? Object.values(manquesDpeEntretien(o.logement, aujourdhuiParis())) : [];
  if (manqueDpe.length > 0) return { etat: 'refus', motif: manqueDpe.join(' ') };
  const dpe = verifierComplements({ dpeClasse: o.logement.dpeClasse, dpeDate: o.logement.dpeDate });
  if (!dpe.ok) return { etat: 'refus', motif: dpe.motif };
  const entretien = verifierEntretiens(o.logement.entretienAPrevoir, o.logement.entretiens);
  if (!entretien.ok) return { etat: 'refus', motif: entretien.motif };
  const avec374 = avecDpe && await bienCompletDisponible();
  const avec382 = avecDpe && await dpeNonSoumisDisponible();
  if (avecDpe && (!avec374 || (dpe.valeurs.dpeNonSoumis === true && !avec382))) return { etat: 'sans_schema' };
  const annexes: ChampsBien[] = [];
  for (const a of o.annexes) {
    const v = verifierChampsBien(a);
    if (!v.ok) return { etat: 'refus', motif: v.motif };
    annexes.push(v.valeurs);
  }
  let proprietaireId = o.proprietaireId;
  if (proprietaireId === null) {
    const p = o.proprietaire;
    if ((p.nom ?? '').trim() === '') return { etat: 'refus', motif: 'Le nom du propriétaire est obligatoire.' };
    const coordonnees = [
      ...(p.telephone && p.telephone.trim() !== '' ? [{ sorte: 'telephone' as const, valeur: p.telephone, libelle: 'Mobile' }] : []),
      ...(p.email && p.email.trim() !== '' ? [{ sorte: 'email' as const, valeur: p.email, libelle: 'E-mail' }] : []),
    ];
    // 🔴 Arno (25/10/2026, 425) — l'origine du contact, obligatoire (« Origine inconnue » est un choix).
    let origine: OrigineProprietaire | null = null;
    if (await origineProprietaireDisponible()) {
      const v = verifierOrigineProprietaire(o.origine);
      if (!v.ok) return { etat: 'refus', motif: v.motif };
      origine = v.valeur;
    }
    const cree = await creerPersonne('proprietaire', {
      nom: p.nom ?? '', prenom: p.prenom ?? null, civilite: p.civilite ?? null, adresse: p.adresse ?? null,
      codePostal: p.codePostal ?? null, commune: p.commune ?? null, coordonnees,
    // 🔴 (Arno, 17/11/2026) la page « Nouveau propriétaire + bien » attend la décision d'Arno (enquête du lien disparu) : elle garde sa saisie
    }, auteur, { origine, controleAdresse: false });
    if (cree.etat !== 'ok') return cree.etat === 'refus' ? { etat: 'refus', motif: cree.motif } : { etat: 'sans_schema' };
    proprietaireId = cree.data.id;
  }
  const pid = proprietaireId;
  try {
    return await withTransaction(async (q) => {
      const logementId = await insererBien(q, { proprietaireId: pid, champs: logement.valeurs, categorie: categorieLogement }, auteur);
      if (avec374) {
        await q(`UPDATE gestion_annuaire_lot SET dpe_classe = $2, dpe_date = $3::date${avec382 ? ', dpe_non_soumis = $4' : ''} WHERE id = $1`,
          [logementId, dpe.valeurs.dpeClasse, dpe.valeurs.dpeDate, ...(avec382 ? [dpe.valeurs.dpeNonSoumis === true ? true : null] : [])]);
      }
      for (const a of annexes) {
        const id = await insererBien(q, {
          proprietaireId: pid, categorie: a.categorie !== null && a.categorie !== 'logement' ? a.categorie : 'cave',
          champs: { ...a, adresse: logement.valeurs.adresse, codePostal: logement.valeurs.codePostal, commune: logement.valeurs.commune },
        }, auteur);
        await q('INSERT INTO gestion_lot_annexe (annexe_id, parent_id, pose_par_libelle) VALUES ($1, $2, $3)', [id, logementId, auteur.libelle]);
      }
      const mandat = typeof o.proprietaire.numeroMandat === 'string' && o.proprietaire.numeroMandat.trim() !== ''
        ? o.proprietaire.numeroMandat.trim().slice(0, 80) : null;
      if (mandat !== null) {
        await q('UPDATE gestion_annuaire_proprietaire SET numero_mandat_gestion = $2 WHERE id = $1', [pid, mandat]);
      }
      await journaliser(q, 'annuaire_lot', logementId, 'location_bien_cree', null,
        `logement + ${annexes.length} annexe(s)`, `bien créé dans la Location pour le propriétaire ${pid}`
        + (mandat === null ? '' : ` (N° de mandat de gestion ${mandat})`), auteur);
      return { etat: 'ok' as const, data: { proprietaireId: pid, logementId } };
    }).then(async (issue) => {
      // L'entretien à prévoir, comme au formulaire complet : une fois le bien créé ; un échec ne le défait pas — il est DIT.
      if (issue.etat !== 'ok' || !avecDpe || entretien.aPrevoir === null || !(await entretienDisponible())) return issue;
      const e = await enregistrerEntretiens(issue.data.logementId, entretien.aPrevoir, entretien.entretiens, auteur)
        .catch((x: unknown) => ({ ok: false as const, motif: x instanceof Error ? x.message : 'erreur' }));
      return e.ok ? issue : { etat: 'refus' as const, motif: `Le bien est créé, mais l’entretien à prévoir n’a pas été enregistré : ${e.motif}` };
    });
  } catch (e) {
    const issue = refusOuErreur(e);
    return issue.etat === 'refus' && o.proprietaireId === null
      ? { etat: 'refus', motif: `La fiche du propriétaire est créée, mais le bien n’a pas pu l’être : ${issue.motif}` }
      : issue;
  }
}

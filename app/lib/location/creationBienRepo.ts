import { query, withTransaction, type RequeteTx } from '../db/client';
import { colonneExisteMemo } from './sondeLocation';
import { sqlPersonneVivante } from '../gestion/personneVivanteSql';
import { conditionCoordonneeVivante } from '../gestion/coordonneeVivante';
import { normaliserTexte } from '../gestion/annuaire';
import { natureDoublon, phraseDoublon, type BienComparable, type NatureDoublon } from './doublonBien';
import { verifierCoordonnees, type CoordonneeSaisie } from '../gestion/annuaireEdition';
import { apresCreationPersonne, creerPersonne, creerPersonneDans, preparerPersonne, type ChampsPersonne, type PersonnePreparee } from '../gestion/annuaireEditionRepo';
import type { Auteur } from '../gestion/gestes';
import { verifierAnnexesSaisies, verifierBienComplet, verifierComplements, type ComplementsBien, type ComplementsFiche, type SaisieBien } from './bienComplet';import { origineProprietaireDisponible } from './origineProprietaireRepo';
import { verifierOrigineProprietaire, type OrigineProprietaire } from './origineProprietaire';

export type { ComplementsFiche } from './bienComplet';
import { categorieDuBien, type ChampsBien, type Categorie } from './locationBien';
import { analyserTermePortefeuille, type ResultatPortefeuille } from './recherchePortefeuille';
import { sqlBienDuPortefeuille, sqlDansPortefeuille } from './portefeuilleRepo';
import type { Issue } from './locationRepo';
import { manquesClientLocation } from './cartesLocation';
import { manquesNouveauCopro } from './coproprietaireNouveau';
import { noteDoublonConfirme, TITRE_DOUBLON_PROPRIETAIRE } from './doublonProprietaire';
import { nomDeLAuteur, proprietairesEnDoublon } from './doublonProprietaireRepo';
import { MOTIF_PREMIERE_CARTE } from '../gestion/carteComplete';
import { familleAUneCarteComplete } from '../gestion/familleCarteRepo';
import { creerContactsDuBien, refusContacts, type ContactSaisi } from './contactsLocationRepo';
import { rattacherSyndicAuBien, refusNouveauxContacts, type SyndicDuBien } from './syndicLocationRepo';
import { rattacherContactsExistants, refusContactsExistants } from './rattachementProprietairesRepo';
import { agDisponible, enregistrerAg, immeubleAgDuLot, lireAg } from './immeubleAgRepo';
import { immeubleDeLAg, verifierDateAg } from './immeubleAg';
import { verifierEntretiens } from './entretien';
import { enregistrerEntretiens, entretienDisponible, lireEntretiens } from './entretienAnnexeRepo';
import { refusMandatGestion, verifierMandat, sorteDuBien } from './mandatBien';
import { enregistrerMandatDans } from './mandatBienRepo';
// 🔴 Arno (26/10/2026, 430) — « Le bien est-il loué au moment de la prise en gestion ? » (module PUR).
import { dateFr, verifierRentreOccupe } from './rentreOccupe';
import { tauxALaCreation } from './tauxGestionBien';
import { ecrireTauxALaCreation } from './tauxGestionBienRepo';
import { tauxBienDisponible } from './tauxGestionBienSchema';
import { adresseDuLot, digicodeImmeubleDisponible, enregistrerDigicodeDans, lireDigicodeAdresse, lireDigicodeDuLot } from './digicodeImmeubleRepo';
import { digicodesUnifiesDisponibles, RefusDigicode } from '../gestion/digicodesRepo';
import { ecrireDigicodesDuBien, rattacherAnnexeALaCopropriete, rattacherBienALaCoproprieteDeSonAdresse, realignerBatimentDuBien } from '../gestion/digicodesBienRepo';
import { ajouterPvsDuBien, pvsDuBienValides } from './agCoproprieteRepo';
import { validerDigicodesBien } from '../gestion/digicodes';
import { refusDigicodesBien } from './saisiesAConfirmer';
import { natureAdresseDisponible } from '../gestion/adresseSaisieRepo';
import { controlerAdresseBien, type ControleAdresseBien } from './adresseBienRepo';
import { enregistrerAdresseSaisieDuLot } from '../adresse/adresseSaisieRepo';
import { decisionAvantEcriture, ecrireMandatDuBien, MandatAConfirmer, MandatRefuse, mandatParBienDisponible } from './mandatParBienRepo';
import type { IssueMandatAConfirmer } from './mandatParBien';

/**
 * ══ 🔴🔴 TUILE LOCATION — CRÉER UN PROPRIÉTAIRE (CARTES) PUIS SON BIEN (FORMULAIRE COMPLET). IMPUR (base). ══════════════
 *
 * Demande d'Arno (17/10/2026) :
 *   · « Créer un nouveau propriétaire » : les cartes de contact habituelles (création commune de l'annuaire, la même que la
 *     Gestion), autant qu'on veut — tous propriétaires du même futur bien — et le N° de mandat de gestion ;
 *   · « Ajouter un nouveau bien » : rattaché à un ou plusieurs propriétaires, formulaire complet (migration 374).
 * Les co-propriétaires vont où la Gestion les met : le premier dans `gestion_annuaire_lot.proprietaire_id`, les suivants
 * dans `gestion_annuaire_lot_proprietaire` (migration 278) — la Gestion les affiche donc sur la fiche du bien.
 * 🔴 Aucun DELETE ; jamais de fusion automatique ; chaque création est journalisée.
 */

export function bienCompletDisponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_annuaire_lot', 'type_logement');
}

/** La migration 378 (nom d'une annexe « Autre », assurance PNO et sa date anniversaire) est-elle là ? */
/** 🔴 (Arno, 01/12/2026, 22h52) la migration 538 : la périodicité de la PNO, la date anniversaire et la périodicité de la taxe foncière. */
export const suivisBienDisponibles = (): Promise<boolean> => colonneExisteMemo('gestion_annuaire_lot', 'tf_periodicite_mois');
export function annexeNomPnoDisponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_annuaire_lot', 'pno_date_anniversaire');
}

/** La migration 400 (« Paiement des charges » de copropriété : propriétaire / agence) est-elle là ? */
export function chargesCoproDisponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_annuaire_lot', 'charges_copro');
}
/** 🔴 Arno (06/11/2026, 461) — la copropriété du bien (Oui / Non / non renseigné). */
export async function coproprieteDisponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_annuaire_lot', 'copropriete');
}

/** La migration 401 (« ID fiscal du bien ») est-elle là ? */
export function idFiscalDisponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_annuaire_lot', 'id_fiscal');
}

/** La migration 382 (« Non soumis » au DPE) est-elle là ? */
export function dpeNonSoumisDisponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_annuaire_lot', 'dpe_non_soumis');
}

/** La migration 390 (« Bien en gestion ? », propre à chaque bien) est-elle là ? */
export function bienEnGestionDisponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_annuaire_lot', 'en_gestion');
}

/** La migration 376 (famille de bien, parking, accès, annexe à autre adresse) est-elle là ? */
export function familleDisponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_annuaire_lot', 'adresse_autre');
}

class Refus extends Error {}

/** Arno (21/10/2026) — « Ce bien semble déjà exister » : l'avertissement anti-doublon (jamais bloquant : « Créer quand même »). */
export type IssueDoublon = { etat: 'doublon'; motif: string; data: { lotId: number; adresse: string | null; commune: string | null; etage: string | null; porte: string | null;
  /** 🔴🔴 (Arno, 15/12/2026) CERTAIN : refusé, sans « Créer quand même » ; sinon POSSIBLE (l'avertissement) */ certain: boolean; numLotCopro: string | null } };
class DoublonTrouve extends Error { constructor(readonly bien: BienComparable & { id: number; nature: NatureDoublon }) { super('doublon'); } }

/**
 * Un bien EN PORTEFEUILLE d'un de ces propriétaires (titulaire, ou lien de copropriété en cours) qui serait le même (`natureDoublon`) : un doublon CERTAIN
 * d'abord, sinon le premier POSSIBLE. La famille d'un bien importé sans catégorie : celle que dit sa nature WIPPIMMO (rien de connu : comparée à tout).
 */
export async function bienExistantPareil(q: RequeteTx, proprietaireIds: number[], nouveau: BienComparable)
  : Promise<(BienComparable & { id: number; nature: NatureDoublon }) | null> {
  const sortie = (await colonneExisteMemo('gestion_annuaire_lot', 'sorti_portefeuille_le')) ? ' AND lo.sorti_portefeuille_le IS NULL' : '';
  const { rows } = await q<{ id: string; adresse: string | null; commune: string | null; etage: string | null; porte: string | null; categorie: string | null;
    nature: string | null; type_bien: string | null; num_lot_copro: string | null }>(
    `SELECT lo.id::text, lo.adresse, lo.commune, lo.etage, lo.porte, lo.categorie, lo.nature, lo.type_bien, lo.num_lot_copro::text AS num_lot_copro FROM gestion_annuaire_lot lo
      WHERE (lo.proprietaire_id = ANY($1::bigint[])
             OR lo.id IN (SELECT lp.lot_id FROM gestion_annuaire_lot_proprietaire lp WHERE lp.proprietaire_id = ANY($1::bigint[]) AND lp.jusqu_a IS NULL))
        AND lo.gestion_fin IS NULL${sortie}
      ORDER BY lo.id`, [proprietaireIds]);
  const biens = rows.map((x) => {
    const importee = [x.nature, x.type_bien].some((t) => (t ?? '').trim() !== '');
    const categorie = (x.categorie ?? '').trim() !== '' ? x.categorie : importee ? categorieDuBien({ categorie: null, nature: x.nature, typeBien: x.type_bien }) : null;
    const b: BienComparable & { id: number } = { id: Number(x.id), adresse: x.adresse, commune: x.commune, etage: x.etage, porte: x.porte, categorie, numLotCopro: x.num_lot_copro };
    return { ...b, nature: natureDoublon(nouveau, b) };
  });
  const r = biens.find((b) => b.nature === 'certain') ?? biens.find((b) => b.nature === 'possible');
  return r === undefined || r.nature === null ? null : { ...r, nature: r.nature };
}

async function journaliser(q: RequeteTx, entite: 'annuaire' | 'annuaire_lot', id: number, action: string, commentaire: string, auteur: Auteur): Promise<void> {
  await q(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ($1, $2, $3, $4, $5, $6)`,
    [entite, id, action, commentaire, auteur.id, auteur.libelle]);
}

// ── ① LES PROPRIÉTAIRES (CARTES DE CONTACT) ─────────────────────────────────────────────────────────────────────────

export interface CartesProprietaires {
  /** Une carte = une fiche à créer (les champs du formulaire de carte de la Gestion). */
  cartes: (ChampsPersonne & { nom?: string | null })[];
  /** Des fiches EXISTANTES retenues par « Utiliser cette fiche » (jamais fusionnées, seulement rattachées au futur bien). */
  existants?: number[];
  numeroMandat?: string | null;
  /** « Propriétaire(s) en gestion ? » (Arno, 17/10/2026) : obligatoire ; Oui exige le N° de mandat, Non n'en garde aucun. */
  enGestion?: boolean | null;
  /** 🔴 Arno (25/10/2026, 425) — l'origine du contact des propriétaires CRÉÉS ici (obligatoire avec la 425 ; « Origine inconnue » est un choix). */
  origine?: unknown;
  /** Arno, 18/10/2026 — Non ⇒ le N° de mandat de TRANSACTION LOCATIVE, exigé (même règle que le mandat de gestion). */
  numeroMandatTransaction?: string | null;
}

export function enGestionDisponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_annuaire_proprietaire', 'en_gestion');
}

/**
 * Crée les fiches des cartes, par la création commune de l'annuaire (`creerPersonne`), et pose le N° de mandat de gestion
 * sur chacune. Tout est VÉRIFIÉ AVANT la première création (nom, coordonnées) : un refus ne laisse aucune fiche à moitié.
 */
export async function creerProprietaires(o: CartesProprietaires, auteur: Auteur): Promise<Issue<{ ids: number[] }>> {
  const cartes = Array.isArray(o.cartes) ? o.cartes : [];
  const existants = [...new Set((o.existants ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (cartes.length + existants.length === 0) return { etat: 'refus', motif: 'Ajoutez au moins un propriétaire.' };
  for (const [i, c] of cartes.entries()) {
    // Obligatoires ALLÉGÉS dans la Location : le nom ; la famille doit avoir une carte COMPLÈTE (vérifié juste après).
    const manque = Object.values(manquesClientLocation({ nom: c.nom, coordonnees: c.coordonnees }));
    if (manque.length > 0) return { etat: 'refus', motif: `Carte ${i + 1} : ${manque.join(' ')}` };
    const v = verifierCoordonnees((c.coordonnees ?? []).filter((x) => x.valeur.trim() !== '') as CoordonneeSaisie[]);
    if (!v.ok) return { etat: 'refus', motif: `Carte ${i + 1} : ${v.motif}` };
  }
  if (existants.length > 0) {
    const vivante = await sqlPersonneVivante('p');
    const { rows } = await query<{ n: number }>(
      `SELECT count(*)::int AS n FROM gestion_annuaire_proprietaire p WHERE p.id = ANY($1::bigint[]) AND ${vivante}${await sqlDansPortefeuille('p')}`, [existants]);
    if ((rows[0]?.n ?? 0) !== existants.length) return { etat: 'refus', motif: 'Une fiche retenue n’existe plus, est archivée ou est sortie du portefeuille.' };
  }
  // 🔴 Arno (18/10/2026) : la famille garde au moins UNE carte client complète — une carte saisie, ou une fiche retenue.
  if (!(await familleAUneCarteComplete('proprietaire', cartes, existants))) return { etat: 'refus', motif: MOTIF_PREMIERE_CARTE };
  /* 🔴🔴 Arno (18/11/2026, « Mandat par bien », décision 1) — « Un propriétaire n'a PLUS de statut « en gestion » : la question « Propriétaire(s) en
     gestion ? » est RETIRÉE de la création du propriétaire » ; le n° de mandat est porté par chaque bien. La page ne l'envoie plus : les fiches sont
     créées sans statut ni mandat. Un appel d'avant qui l'envoie garde la règle d'avant. */
  if (o.enGestion === undefined || o.enGestion === null) {
    const prepa = await verifierEtPreparerCartes(o, cartes);
    if (!prepa.ok) return { etat: 'refus', motif: prepa.motif };
    const ids: number[] = [];
    for (const [i, p] of prepa.preparees.entries()) {
      const cree = await withTransaction(async (q) => creerPersonneDans(q, p, auteur)).catch((e: unknown) => e as Error);
      if (cree instanceof Error) return { etat: 'refus', motif: ids.length === 0 ? `Carte ${i + 1} : ${cree.message}` : `${ids.length} fiche(s) créée(s), mais la carte ${i + 1} a échoué : ${cree.message}` };
      ids.push(cree);
      await apresCreationPersonne(p);
    }
    return { etat: 'ok', data: { ids: [...ids, ...existants] } };
  }
  if (typeof o.enGestion !== 'boolean') return { etat: 'refus', motif: 'Répondez à « Propriétaire(s) en gestion ? » (Oui ou Non).' };
  if (!(await enGestionDisponible())) return { etat: 'sans_schema' };
  // « Non » : aucun N° de mandat n'est gardé, même s'il avait été saisi avant de changer d'avis.
  const mandat = o.enGestion && typeof o.numeroMandat === 'string' && o.numeroMandat.trim() !== '' ? o.numeroMandat.trim().slice(0, 80) : null;
  if (o.enGestion && mandat === null) return { etat: 'refus', motif: 'Propriétaire en gestion : le N° de mandat de gestion est à renseigner.' };
  // Non ⇒ le mandat de transaction locative (migration 379), exigé ; Oui n'en garde aucun (changer d'avis vide l'autre).
  const avecTransaction = await colonneExisteMemo('gestion_annuaire_proprietaire', 'numero_mandat_transaction');
  const transaction = !o.enGestion && typeof o.numeroMandatTransaction === 'string' && o.numeroMandatTransaction.trim() !== ''
    ? o.numeroMandatTransaction.trim().slice(0, 80) : null;
  if (avecTransaction && !o.enGestion && transaction === null) {
    return { etat: 'refus', motif: 'Propriétaire non en gestion : le N° de mandat de transaction locative est à renseigner.' };
  }
  // 🔴 Arno (25/10/2026, 425) — l'origine du contact : obligatoire pour toute carte créée (les fiches retenues gardent la leur).
  let origine: OrigineProprietaire | null = null;
  if (cartes.length > 0 && await origineProprietaireDisponible()) {
    const v = verifierOrigineProprietaire(o.origine);
    if (!v.ok) return { etat: 'refus', motif: v.motif };
    origine = v.valeur;
  }
  const ids: number[] = [];
  for (const [i, c] of cartes.entries()) {
    const cree = await creerPersonne('proprietaire', { ...c, nom: (c.nom ?? '').trim() }, auteur, { origine });
    if (cree.etat !== 'ok') {
      const motif = cree.etat === 'refus' ? cree.motif : 'l’annuaire n’est pas modifiable';
      return { etat: 'refus', motif: ids.length === 0 ? `Carte ${i + 1} : ${motif}` : `${ids.length} fiche(s) créée(s), mais la carte ${i + 1} a échoué : ${motif}` };
    }
    ids.push(cree.data.id);
  }
  if (ids.length > 0) {
    const enGestion = o.enGestion;
    await withTransaction(async (q) => {
      await q('UPDATE gestion_annuaire_proprietaire SET en_gestion = $2, numero_mandat_gestion = coalesce($3, numero_mandat_gestion) WHERE id = ANY($1::bigint[])',
        [ids, enGestion, mandat]);
      if (avecTransaction && transaction !== null) {
        await q('UPDATE gestion_annuaire_proprietaire SET numero_mandat_transaction = $2 WHERE id = ANY($1::bigint[])', [ids, transaction]);
      }
      for (const id of ids) {
        await journaliser(q, 'annuaire', id, 'location_en_gestion',
          `en gestion : ${enGestion ? 'oui' : 'non'}${mandat === null ? '' : `, N° de mandat de gestion « ${mandat} »`}`
          + `${transaction === null ? '' : `, N° de mandat de transaction locative « ${transaction} »`} — saisi à la création (tuile Location)`, auteur);
      }
    });
  }
  return { etat: 'ok', data: { ids: [...ids, ...existants] } };
}

// ── ② LE BIEN COMPLET ─────────────────────────────────────────────────────────────────────────────────────────────

/** L'origine (obligatoire avec la 425) et la PRÉPARATION de chaque carte (contrôles de la création commune), AVANT toute écriture. */
async function verifierEtPreparerCartes(o: CartesProprietaires, cartes: CartesProprietaires['cartes']):
  Promise<{ ok: true; preparees: PersonnePreparee[] } | { ok: false; motif: string }> {
  let origine: OrigineProprietaire | null = null;
  if (cartes.length > 0 && await origineProprietaireDisponible()) {
    const v = verifierOrigineProprietaire(o.origine);
    if (!v.ok) return { ok: false, motif: v.motif };
    origine = v.valeur;
  }
  const preparees: PersonnePreparee[] = [];
  for (const [i, c] of cartes.entries()) {
    const p = await preparerPersonne('proprietaire', { ...c, nom: (c.nom ?? '').trim() }, { origine });
    if (!p.ok) return { ok: false, motif: `Carte ${i + 1} : ${p.refus.etat === 'refus' ? p.refus.motif : 'l’annuaire n’est pas modifiable'}` };
    preparees.push(p);
  }
  return { ok: true, preparees };
}

/**
 * ══ 🔴🔴 « SOUHAITEZ-VOUS CRÉER UN BIEN IMMÉDIATEMENT ? » OUI — LE PROPRIÉTAIRE ET SON BIEN, TOUT OU RIEN (Arno, 18/11/2026, « Mandat par bien », 3) ══
 * « Un seul « Enregistrer » crée le propriétaire et le bien ensemble (tout ou rien). » Les cartes sont contrôlées comme `creerProprietaires` (la carte
 * complète, les fiches retenues, l'origine), puis LES FICHES ET LE BIEN SONT ÉCRITS DANS LA MÊME TRANSACTION : un refus du bien (doublon, mandat,
 * digicode…) n'a créé aucune fiche. Les propriétaires sont « rattachés d'office » : les fiches créées (dans l'ordre des cartes), puis les retenues.
 */
export async function creerProprietairesEtBien(o: CartesProprietaires, s: SaisieBienComplete, auteur: Auteur): Promise<IssueBien | IssueDoublon | IssueMandatAConfirmer> {
  const cartes = Array.isArray(o.cartes) ? o.cartes : [];
  const existants = [...new Set((o.existants ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (cartes.length + existants.length === 0) return { etat: 'refus', motif: 'Ajoutez au moins un propriétaire.' };
  for (const [i, c] of cartes.entries()) {
    const manque = Object.values(manquesClientLocation({ nom: c.nom, coordonnees: c.coordonnees }));
    if (manque.length > 0) return { etat: 'refus', motif: `Carte ${i + 1} : ${manque.join(' ')}` };
  }
  if (!(await familleAUneCarteComplete('proprietaire', cartes, existants))) return { etat: 'refus', motif: MOTIF_PREMIERE_CARTE };
  const prepa = await verifierEtPreparerCartes(o, cartes);
  if (!prepa.ok) return { etat: 'refus', motif: prepa.motif };
  const r = await creerBienInterne({ ...s, proprietaireIds: existants, nouveauxProprietaires: prepa.preparees }, auteur, { exigerTauxGestion: true, exigerMandat: true });
  if (r.etat === 'ok') for (const p of prepa.preparees) await apresCreationPersonne(p);
  return r;
}

/** L'identifiant réservé qui tient la place des fiches à créer dans les contrôles d'avant la transaction (jamais un vrai propriétaire). */
const PLACE_NOUVEAUX = 2147483647;

async function insererLot(q: RequeteTx, proprietaires: { id: number; nom: string }[], c: ChampsBien, categorie: Categorie,
  complet: Record<string, unknown> | null, auteur: Auteur): Promise<number> {
  const cle = `app-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  // 🔴 L'« IMMEUBLE » DU BIEN = son adresse (Arno, 17/10/2026, syndic) : c'est la clé par laquelle la Gestion relie un bien à
  //    la copropriété de son syndic (`cleImmeuble`), comme pour un bien importé de WIPPIMMO.
  const colonnes = ['wippimmo_id', 'proprietaire_id', 'proprietaire_texte', 'adresse', 'code_postal', 'commune', 'adresse_normalisee',
    'categorie', 'etage', 'porte', 'num_lot_copro', 'surface_carrez_m2', 'surface_exterieure_m2', 'immeuble'];
  const valeurs: unknown[] = [cle, proprietaires[0].id, proprietaires.map((p) => p.nom).join(' / '), c.adresse, c.codePostal, c.commune,
    normaliserTexte([c.adresse, c.commune].filter((x) => x !== null).join(' ')), categorie, c.etage, c.porte, c.numLotCopro,
    c.surfaceCarrezM2, c.surfaceExterieureM2, c.adresse];
  for (const [col, v] of Object.entries(complet ?? {})) { colonnes.push(col); valeurs.push(v); }
  const { rows } = await q<{ id: string }>(
    `INSERT INTO gestion_annuaire_lot (${colonnes.join(', ')}) VALUES (${colonnes.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id::text`, valeurs);
  const id = Number(rows[0].id);
  // Les co-propriétaires : comme « Ajouter un propriétaire » de la Gestion (lien en cours, rang croissant).
  for (const [rang, p] of proprietaires.slice(1).entries()) {
    await q(
      `INSERT INTO gestion_annuaire_lot_proprietaire (lot_id, proprietaire_id, rang, cree_par, cree_par_libelle)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (lot_id, proprietaire_id) WHERE jusqu_a IS NULL DO NOTHING`,
      [id, p.id, rang + 1, auteur.id, auteur.libelle]);
  }
  // 🔴🔴 (Arno, 20/11/2026, lot 7a) l'adresse du bien, au format unique (rapprochement « saisie »), là où la table le permet
  await enregistrerAdresseSaisieDuLot(q, id, { adresse: c.adresse, codePostal: c.codePostal, commune: c.commune,
    nature: typeof complet?.adresse_nature === 'string' ? complet.adresse_nature : null }, auteur);
  return id;
}

/**
 * « Enregistrer le bien » : le logement complet, ses co-propriétaires et ses annexes (même adresse, liées pour toujours),
 * en UNE transaction. Refusé si un propriétaire n'existe plus, est archivé ou sorti du portefeuille, ou si le syndic n'est
 * pas un syndic connu de la Gestion.
 */
type SaisieBienComplete = SaisieBien & {
  contacts?: ContactSaisi[]; syndic?: SyndicDuBien | null; contactsExistants?: number[]; mandat?: unknown; confirmeDoublon?: boolean;
  entreOccupe?: unknown; dateMandat?: unknown; confirmeMandat?: boolean;
  /** 🔴🔴 Arno (13/12/2026) — le taux de gestion d'un bien en gestion ({ tauxHt, base }), pré-rempli au réglage de l'agence. */
  tauxGestion?: unknown;
  /** 🔴🔴 Arno (13/12/2026) — « Nouveau bien » : les copropriétaires NON CLIENTS ajoutés sur place (« + Ajouter »), créés avec le bien. */
  nouveauxCoproprietaires?: unknown;
};
type IssueBien = Issue<{ logementId: number; annexes: number[]; contacts: number; contactsRefus: string | null; syndicRefus: string | null; agRefus: string | null; entretienRefus: string | null;
  mandatRefus?: string | null }>;

/** La création telle qu'avant (sans l'avertissement anti-doublon) : le contrat de toujours, pour tout appelant existant. */
export async function creerBienComplet(s: SaisieBienComplete, auteur: Auteur): Promise<IssueBien> {
  const r = await creerBienInterne({ ...s, confirmeDoublon: true }, auteur);
  return r.etat === 'doublon' || r.etat === 'mandat_a_confirmer' ? { etat: 'refus', motif: r.motif } : r;
}

/**
 * Arno (21/10/2026) — « NOUVEAU BIEN » AVEC L'ANTI-DOUBLON : si un bien du même propriétaire existe déjà à la même adresse
 * (normalisée), même étage, même n° de porte, rien n'est créé et l'issue `doublon` le dit (« Ce bien semble déjà exister ») ;
 * `confirmeDoublon` (« Créer quand même ») passe. La route de l'écran appelle CELLE-CI.
 */
export async function creerBienVerifie(s: SaisieBienComplete, auteur: Auteur): Promise<IssueBien | IssueDoublon | IssueMandatAConfirmer | IssueDoublonProprietaire> {
  // 🔴🔴 (Arno, 13/12/2026) les copropriétaires non clients ajoutés sur place : contrôlés et préparés AVANT tout ; écrits avec le bien (tout ou rien)
  const nc = await preparerNouveauxCoproprietaires(s.nouveauxCoproprietaires, auteur);
  if (!nc.ok) return nc.doublon !== undefined ? { etat: 'doublon_proprietaire', motif: nc.motif, data: nc.doublon } : { etat: 'refus', motif: nc.motif };
  if (nc.preparees.length === 0) return creerBienInterne(s, auteur, { exigerTauxGestion: true, exigerMandat: true });
  const r = await creerBienInterne({ ...s, nouveauxProprietaires: nc.preparees, nouveauxEnDernier: true }, auteur, { exigerTauxGestion: true, exigerMandat: true });
  if (r.etat === 'ok') for (const p of nc.preparees) await apresCreationPersonne(p);
  return r;
}

/** Un copropriétaire non client tel que l'écran l'envoie : les champs de sa carte, son origine du contact, et « Continuer la création » (un doublon vu). */
export interface CoproprietaireSaisi { champs?: unknown; origine?: unknown; confirmeDoublon?: boolean }

/**
 * 🔴🔴 (Arno, 13/12/2026) « Ce propriétaire existe peut-être déjà » : la carte n° `carte` (dans l'ordre de l'envoi) porte un téléphone ou un e-mail déjà
 * porté par ces fiches propriétaires. RIEN N'EST CRÉÉ : l'écran ouvre le comparatif (« Continuer la création », « Rattacher », « Annuler »).
 */
export type IssueDoublonProprietaire = { etat: 'doublon_proprietaire'; motif: string; data: { carte: number; fiches: { id: number; nom: string }[] } };

/**
 * ══ 🔴🔴 « NOUVEAU BIEN » : LES COPROPRIÉTAIRES NON CLIENTS AJOUTÉS SUR PLACE (Arno, 13/12/2026) ═════════════════════════════════════════════
 * « il faut pouvoir ajouter manuellement un nouveau propriétaire dès cet écran […] On peut alors entrer un nouveau client propriétaire associé à ce
 * nouveau bien. » Chaque carte validée est contrôlée comme une carte de « Nouveau propriétaire » — le nom, un téléphone ET un e-mail
 * (`manquesNouveauCopro`), l'origine du contact (obligatoire avec la 425), la préparation commune de l'annuaire (coordonnées, adresse) — AVANT toute
 * écriture : un refus n'a rien créé. Les fiches sont écrites dans la transaction du bien, APRÈS les propriétaires choisis (le titulaire reste le client).
 */
export async function preparerNouveauxCoproprietaires(brut: unknown, auteur: Auteur):
  Promise<{ ok: true; preparees: PersonnePreparee[] } | { ok: false; motif: string; doublon?: IssueDoublonProprietaire['data'] }> {
  const liste = Array.isArray(brut) ? brut.slice(0, 12) : [];
  if (liste.length === 0) return { ok: true, preparees: [] };
  const avec425 = await origineProprietaireDisponible();
  const preparees: PersonnePreparee[] = [];
  for (const [i, x] of liste.entries()) {
    const item = (x !== null && typeof x === 'object' ? x : {}) as CoproprietaireSaisi;
    const c = (item.champs !== null && typeof item.champs === 'object' ? item.champs : {}) as ChampsPersonne & { nom?: string | null };
    const quoi = liste.length > 1 ? `Nouveau copropriétaire n° ${i + 1}` : 'Nouveau copropriétaire';
    const manque = Object.values(manquesNouveauCopro({ nom: c.nom, coordonnees: c.coordonnees }));
    if (manque.length > 0) return { ok: false, motif: `${quoi} : ${manque.join(' ')}` };
    let origine: OrigineProprietaire | null = null;
    if (avec425) {
      const v = verifierOrigineProprietaire(item.origine);
      if (!v.ok) return { ok: false, motif: `${quoi} : ${v.motif}` };
      origine = v.valeur;
    }
    /* 🔴🔴 (Arno, 13/12/2026) LE CONTRÔLE ANTI-DOUBLON, de nouveau ici : un téléphone ou un e-mail déjà porté par une fiche propriétaire — rien n'est créé
       tant que l'écran n'a pas dit « Continuer la création » ; alors la fiche est créée et son journal le dit. Rien n'est jamais fusionné. */
    const fiches = await proprietairesEnDoublon(c.coordonnees);
    if (fiches.length > 0 && item.confirmeDoublon !== true) return { ok: false, motif: TITRE_DOUBLON_PROPRIETAIRE, doublon: { carte: i, fiches } };
    const noteJournal = fiches.length > 0 ? noteDoublonConfirme(await nomDeLAuteur(auteur), fiches) : undefined;
    const p = await preparerPersonne('proprietaire', { ...c, nom: (c.nom ?? '').trim() }, { origine, ...(noteJournal !== undefined ? { noteJournal } : {}) });
    if (!p.ok) return { ok: false, motif: `${quoi} : ${p.refus.etat === 'refus' ? p.refus.motif : 'l’annuaire n’est pas modifiable'}` };
    preparees.push(p);
  }
  return { ok: true, preparees };
}

async function creerBienInterne(s: SaisieBien & {
  contacts?: ContactSaisi[]; syndic?: SyndicDuBien | null;
  /** Arno, 18/10/2026 — les cartes « contact du propriétaire » EXISTANTES cochées dans « Qui rattacher à ce bien ? ». */
  contactsExistants?: number[];
  /** Arno (21/10/2026, 397) — le mandat du choix FINAL de « Bien en gestion ? » (n°, date de signature), facultatif. */
  mandat?: unknown;
  /** Arno (21/10/2026) — « Créer quand même » : l'avertissement « Ce bien semble déjà exister » a été vu et passé. */
  confirmeDoublon?: boolean;
  /** 🔴🔴 Arno (18/11/2026, « Mandat par bien ») — « Confirmer » dans la fenêtre « Le mandat n° X est déjà utilisé pour … de ce propriétaire. L'utiliser aussi pour ce bien ? » */
  confirmeMandat?: boolean;
  /** 🔴🔴 Arno (18/11/2026, « Mandat par bien », 3) — les fiches propriétaires à créer DANS la transaction du bien (tout ou rien), déjà contrôlées. */
  nouveauxProprietaires?: PersonnePreparee[];
  /** 🔴🔴 (Arno, 13/12/2026) « Nouveau bien » : les fiches créées viennent APRÈS les propriétaires choisis (les copropriétaires non clients). */
  nouveauxEnDernier?: boolean;
  /** 🔴 Arno (26/10/2026, 430) — loué au moment de la prise en gestion (Oui / Non) et, si Oui, la date du mandat de gestion. */
  entreOccupe?: unknown;
  dateMandat?: unknown;
  /** 🔴🔴 Arno (13/12/2026) — le taux de gestion d'un bien en gestion ({ tauxHt, base }) ; OBLIGATOIRE depuis l'écran (`exigerTauxGestion`). */
  tauxGestion?: unknown;
}, auteur: Auteur,
  /** 🔴🔴 (Arno, 13/12/2026) les deux routes de l'écran (« Nouveau bien », « Nouveau propriétaire » + bien) EXIGENT le taux d'un bien en gestion, et
      (`exigerMandat`) son mandat de gestion complet — N° et date de signature ; l'ancien contrat (`creerBienComplet`) les garde facultatifs. */
  options: { exigerTauxGestion?: boolean; exigerMandat?: boolean } = {}):
  Promise<Issue<{ logementId: number; annexes: number[]; contacts: number; contactsRefus: string | null; syndicRefus: string | null; agRefus: string | null; entretienRefus: string | null;
    mandatRefus?: string | null }> | IssueDoublon | IssueMandatAConfirmer> {
  if (!(await bienCompletDisponible()) || !(await familleDisponible())) return { etat: 'sans_schema' };
  // les fiches à créer tiennent leur place (un ensemble de propriétaires NEUF : aucun bien ne l'a) dans les contrôles d'avant la transaction
  const nouveaux = s.nouveauxProprietaires ?? [];
  const v = verifierBienComplet(nouveaux.length > 0 ? { ...s, proprietaireIds: [...(s.proprietaireIds ?? []), PLACE_NOUVEAUX] } : s);
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  // Les CONTACTS DU PROPRIÉTAIRE saisis à la création : vérifiés AVANT toute écriture, posés une fois le bien créé.
  const contacts = Array.isArray(s.contacts) ? s.contacts.slice(0, 20) : [];
  const refusC = refusContacts(contacts);
  if (refusC !== null) return { etat: 'refus', motif: refusC };
  // Le SYNDIC choisi (loupe, suggestion ou création dans la modale de la Gestion) : ses nouveaux contacts vérifiés d'abord.
  const syndic = s.syndic != null && Number.isInteger(Number(s.syndic.id)) && Number(s.syndic.id) > 0
    ? { id: Number(s.syndic.id), contactsIds: (s.syndic.contactsIds ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0),
      nouveauxContacts: Array.isArray(s.syndic.nouveauxContacts) ? s.syndic.nouveauxContacts.slice(0, 20) : [] }
    : null;
  const refusS = syndic === null ? null : refusNouveauxContacts(syndic.nouveauxContacts);
  if (refusS !== null) return { etat: 'refus', motif: refusS };
  const contactsExistants = Array.isArray(s.contactsExistants) ? s.contactsExistants.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 40) : [];
  const refusE = await refusContactsExistants(contactsExistants, v.proprietaireIds);
  if (refusE !== null) return { etat: 'refus', motif: refusE };
  // Arno (21/10/2026, 397) — le MANDAT (facultatif), vérifié avant toute écriture ; sa sorte doit être celle du choix final.
  const vm = verifierMandat(s.mandat);
  if (!vm.ok) return { etat: 'refus', motif: vm.motif };
  const mandatChoisi = vm.mandat !== null && vm.mandat.sorte === sorteDuBien(typeof s.enGestion === 'boolean' ? s.enGestion : true) ? vm.mandat : null;
  /* 🔴🔴 (Arno, 13/12/2026) « [Mandat de gestion : N° de mandat et Date de signature] ces 2 champs doivent être obligatoires et pas facultatifs. » Depuis
     l'écran, un bien EN GESTION a son mandat de gestion complet — le N° (non vide), la date de signature (valide, jamais dans le futur) ; sinon refus,
     rien n'est écrit. Un bien en location seule : son mandat de transaction locative reste facultatif. */
  const exigeMandat = options.exigerMandat === true;
  const jourParis = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  if (exigeMandat && v.enGestion) {
    const rm = refusMandatGestion(mandatChoisi, jourParis);
    if (rm !== null) return { etat: 'refus', motif: rm };
  }
  /* 🔴🔴 Arno (13/12/2026) — « Lorsque l'on rentre un nouveau bien en gestion, ces 2 informations sont obligatoires, avec par défaut un taux à 4,5 %
     HT sur le loyer charges incluses. » Le TAUX DE GESTION et sa BASE d'un bien EN GESTION, vérifiés avant toute écriture : depuis l'écran,
     OBLIGATOIRES (absents, illisibles, nuls ou au-delà de 100 % : refus, rien n'est écrit) — et sans la migration 555, où ils s'écrivent, rien
     n'est créé (une saisie n'est jamais perdue en silence). Un bien en location seule n'en a pas (ignoré). */
  const exigeTaux = options.exigerTauxGestion === true;
  const tc = tauxALaCreation({ enGestion: v.enGestion, tauxGestion: s.tauxGestion, exiger: exigeTaux });
  if (tc.etat === 'refus') return { etat: 'refus', motif: tc.motif };
  if (tc.etat === 'ok' && exigeTaux && !(await tauxBienDisponible())) return { etat: 'sans_schema' };
  const vt = tc.etat === 'ok' ? { ok: true as const, tauxHt: tc.tauxHt, base: tc.base } : null;
  /* 🔴 Arno (26/10/2026, 430) — RENTRÉ OCCUPÉ : vérifié avant toute écriture. Oui ⇒ la gestion entre dans le suivi à la DATE DU MANDAT
     (date d'effet de la transition de création, `statut_bien_depuis`) ; cette date est aussi celle du mandat de gestion des propriétaires
     (le champ existant, migration 397) quand elle n'y est pas déjà saisie. Non ⇒ rien ne change (la date de création de la fiche). */
  // 🔴🔴 (Arno, 13/12/2026) « Jamais de double saisie ! » : depuis l'écran, la date du mandat d'un bien loué EST la date de signature du mandat de gestion
  const ro = verifierRentreOccupe({ entreOccupe: s.entreOccupe, dateMandat: exigeMandat ? mandatChoisi?.signeLe ?? null : s.dateMandat }, v.enGestion, jourParis);
  if (!ro.ok) return { etat: 'refus', motif: ro.motif };
  const avec430 = await colonneExisteMemo('gestion_annuaire_lot', 'entre_occupe');
  const avec403 = await colonneExisteMemo('gestion_annuaire_lot', 'statut_bien_depuis');
  // Une réponse envoyée n'est jamais perdue en silence : sans la colonne, rien n'est créé.
  if (ro.entreOccupe !== null && (!avec430 || (ro.dateEffet !== null && !avec403))) return { etat: 'sans_schema' };
  const mandat = ro.dateEffet === null ? mandatChoisi
    : { sorte: 'gestion' as const, numero: mandatChoisi?.numero ?? null, signeLe: mandatChoisi?.signeLe ?? ro.dateEffet };
  const occupe: Record<string, unknown> = ro.entreOccupe === null ? {}
    : { entre_occupe: ro.entreOccupe, ...(ro.dateEffet !== null ? { statut_bien_depuis: ro.dateEffet } : {}) };
  let mandatRefus: string | null = null;
  /* 🔴🔴 Arno (18/11/2026, « Mandat par bien », 492) — le mandat est porté par le BIEN : le n° partagé contrôlé AVANT toute écriture (même propriétaire
     sans confirmation → la fenêtre ; un autre propriétaire → refus absolu), puis de nouveau dans la transaction (verrou sur le n°). Sans la 492 : comme avant. */
  const parBien = await mandatParBienDisponible();
  const confirmeMandat = s.confirmeMandat === true;
  if (parBien && mandat !== null && mandat.numero !== null) {
    const d = await decisionAvantEcriture(mandat.sorte, mandat.numero, v.proprietaireIds, null, confirmeMandat);
    if (d.etat === 'refus') return { etat: 'refus', motif: d.motif };
    if (d.etat === 'a_confirmer') return { etat: 'mandat_a_confirmer', motif: d.motif };
  }
  // La DERNIÈRE AG (Arno, 18/10/2026) : vérifiée avant toute écriture, posée sur l'IMMEUBLE du bien (son adresse) une fois créé.
  const ag = verifierDateAg((s.logement ?? {}).derniereAg);
  if (!ag.ok) return { etat: 'refus', motif: ag.motif };
  // L'ENTRETIEN À PRÉVOIR (Arno, 18/10/2026) : vérifié avant toute écriture, enregistré une fois le bien créé.
  const entretien = verifierEntretiens((s.logement ?? {}).entretienAPrevoir, (s.logement ?? {}).entretiens);
  if (!entretien.ok) return { etat: 'refus', motif: entretien.motif };
  const l = v.logement;
  // 🔴🔴 (Arno, 17/11/2026, « Adresses uniformisées », lot 3, migration 485) l'adresse du bien et l'« Autre adresse » de chaque annexe : choisies dans
  // la liste (retrouvées), ou « hors liste » confirmées ; « sans numéro » confirmée — AVANT toute écriture
  const adrBien = await controlerAdresseBien(null, { adresse: l.adresse, codePostal: l.codePostal, commune: l.commune },
    (s.logement as Record<string, unknown> | undefined)?.adresseSaisie);
  if (!adrBien.ok) return { etat: 'refus', motif: adrBien.motif };
  const adrAnnexes = await controlesAdressesAnnexes(v.annexes, Array.isArray(s.annexes) ? s.annexes as Record<string, unknown>[] : []);
  if (!adrAnnexes.ok) return { etat: 'refus', motif: adrAnnexes.motif };
  const avec485 = await natureAdresseDisponible('gestion_annuaire_lot');
  const natureBien = adrBien.ecrire ? adrBien.nature : null;
  const avec378 = await annexeNomPnoDisponible();
  const avec379 = await entretienDisponible();
  // « Non soumis » ne s'écrit que dans la colonne de la migration 382 : sans elle, rien n'est créé (jamais un DPE perdu en silence).
  const avec382 = await dpeNonSoumisDisponible();
  if (l.dpeNonSoumis === true && !avec382) return { etat: 'sans_schema' };
  // « Paiement des charges » (Arno, 21/10/2026, migration 400) : sans la colonne, un choix n'est jamais perdu en silence.
  const avec400 = await chargesCoproDisponible();
  const avec461 = await coproprieteDisponible();
  if ((l.chargesCopro ?? null) !== null && !avec400) return { etat: 'sans_schema' };
  // « ID fiscal du bien » (Arno, 21/10/2026, migration 401) : même règle — une valeur saisie n'est jamais perdue en silence.
  const avec401 = await idFiscalDisponible();
  if ((l.idFiscal ?? null) !== null && !avec401) return { etat: 'sans_schema' };
  // Arno (21/10/2026, 396) : le digicode se pose sur l'IMMEUBLE de l'adresse (sans la 396 : sur le bien, comme avant).
  const surImmeuble = await digicodeImmeubleDisponible();
  // 🔴🔴 (« Digicodes unifiés », lot 4) avec la 478 : le bâtiment choisi et les premières valeurs passent par le chemin serveur unique (les
  // anciennes tables ne sont plus écrites) ; un digicode venu par l'ancien chemin serait perdu : refusé, clairement
  const unifie = await digicodesUnifiesDisponibles();
  const digicodesBien = unifie ? validerDigicodesBien((s.logement as Record<string, unknown> | undefined)?.digicodesBien) : null;
  // 🔴🔴 (Arno, 05/12/2026) un digicode sans aucun chiffre : enregistré seulement CONFIRMÉ (la modale de l'écran), sinon refusé avant toute écriture
  const refusLettres = refusDigicodesBien(digicodesBien, (s.logement as Record<string, unknown> | undefined)?.digicodeConfirme);
  if (refusLettres !== null) return { etat: 'refus', motif: refusLettres };
  // 🔴 (Arno, 17/11/2026 : « un PV saisi avant l'enregistrement du bien est rattaché à la copropriété à l'enregistrement ») : contrôlés AVANT toute écriture, écrits dans la transaction du bien
  const pvAg = await pvsDuBienValides((s as unknown as { pvAg?: unknown }).pvAg);
  if (!pvAg.ok) return { etat: 'refus', motif: pvAg.motif };
  // « Bien en gestion ? » (migration 390) : sans la colonne, « Non » n'est jamais perdu en silence — rien n'est créé.
  // « Oui » est la valeur par défaut de la colonne : sans elle, le bien est créé comme avant.
  const avec390 = await bienEnGestionDisponible();
  if (!v.enGestion && !avec390) return { etat: 'sans_schema' };
  const statut = avec390 ? { en_gestion: v.enGestion } : {};
  const vivante = await sqlPersonneVivante('p');
  const portefeuille = await sqlDansPortefeuille('p');
  let cree: { logementId: number; annexes: number[] };
  /** un doublon POSSIBLE passé par « Créer quand même » (journalisé sur le nouveau bien) */
  let doublonConfirme: (BienComparable & { id: number; nature: NatureDoublon }) | null = null;
  let ids: number[] = v.proprietaireIds;
  try {
    cree = await withTransaction(async (q) => {
      // 🔴🔴 (Arno, 18/11/2026) les fiches nouvelles, écrites ICI (même transaction que le bien) : en tête, dans l'ordre des cartes
      const crees: number[] = [];
      for (const p of nouveaux) crees.push(await creerPersonneDans(q, p, auteur));
      const choisis = v.proprietaireIds.filter((x) => x !== PLACE_NOUVEAUX);
      // 🔴🔴 (Arno, 13/12/2026) « Nouveau bien » : le copropriétaire non client vient APRÈS les propriétaires choisis (le titulaire reste le client)
      ids = s.nouveauxEnDernier === true ? [...choisis, ...crees] : [...crees, ...choisis];
      const { rows } = await q<{ id: string; nom: string }>(
        `SELECT p.id::text, p.nom_complet AS nom FROM gestion_annuaire_proprietaire p
          WHERE p.id = ANY($1::bigint[]) AND ${vivante}${portefeuille} FOR UPDATE`, [ids]);
      const proprietaires = ids.map((id) => rows.find((r) => Number(r.id) === id)).filter((r) => r !== undefined)
        .map((r) => ({ id: Number(r.id), nom: r.nom }));
      if (proprietaires.length !== ids.length) {
        throw new Refus('Un propriétaire choisi n’existe plus, est archivé ou est sorti du portefeuille : retirez-le ou réactivez-le.');
      }
      /* 🔴 ANTI-DOUBLON (Arno, 21/10/2026) — APRÈS le verrou des propriétaires (FOR UPDATE ci-dessus) : deux envois simultanés pour
         le même propriétaire passent l'un après l'autre, et le second voit le bien du premier. « Créer quand même » passe un doublon POSSIBLE ;
         🔴🔴 (Arno, 15/12/2026, 14h10) « un contrôle qui EMPÊCHE d'en créer un nouveau (même propriétaire, même adresse normalisée, même lot/étage) » :
         un doublon CERTAIN est refusé, même confirmé. */
      const existant = await bienExistantPareil(q, ids, { adresse: l.adresse, commune: l.commune, etage: l.etage, porte: l.porte, categorie: v.famille, numLotCopro: l.numLotCopro });
      if (existant !== null && (existant.nature === 'certain' || s.confirmeDoublon !== true)) throw new DoublonTrouve(existant);
      doublonConfirme = existant;
      if (l.syndicId !== null) {
        const { rows: sy } = await q('SELECT 1 FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL', [l.syndicId]);
        if (sy.length === 0) throw new Refus('Ce syndic n’est pas (ou plus) un syndic connu de la Gestion.');
      }
      // La FAMILLE est la catégorie du bien : logement, local ou parking (migration 376 : aucune colonne de plus).
      const logementId = await insererLot(q, proprietaires, l, v.famille, {
        batiment: l.batiment, escalier: l.escalier, type_logement: l.typeLogement, nombre_pieces: l.nombrePieces, meuble: l.meuble,
        surface_habitable_m2: l.surfaceHabitableM2, syndic_id: l.syndicId, epoque_construction: l.epoqueConstruction,
        chauffage: l.chauffage, dpe_classe: l.dpeClasse, dpe_date: l.dpeDate, commentaire: l.commentaire,
        type_local: l.typeLocal, parking_situation: l.parkingSituation, parking_type: l.parkingType, surface_m2: l.surfaceM2,
        // Arno (21/10/2026, 396) : avec l'immeuble, le digicode n'est PAS copié sur le bien (posé sur l'immeuble juste après).
        ascenseur: l.ascenseur, digicode: surImmeuble ? null : l.digicode, digicode_code: surImmeuble ? null : l.digicodeCode, precision_acces: l.precisionAcces,
        ...(avec378 ? { assurance_pno: l.assurancePno ?? null, pno_date_anniversaire: l.assurancePno === true ? l.pnoDateAnniversaire ?? null : null } : {}),
        // 🔴 (Arno, 01/12/2026, 22h52) la périodicité de la PNO ; la taxe foncière (538) — rien d'écrit d'office
        ...((await suivisBienDisponibles()) ? { pno_periodicite_mois: l.assurancePno === true ? l.pnoPeriodiciteMois ?? null : null,
          tf_date_anniversaire: l.tfDateAnniversaire ?? null, tf_periodicite_mois: l.tfDateAnniversaire != null ? l.tfPeriodiciteMois ?? null : null } : {}),
        ...(avec382 ? { dpe_non_soumis: l.dpeNonSoumis === true ? true : null } : {}),
        ...(avec400 ? { charges_copro: l.chargesCopro ?? null } : {}),
        ...(avec461 ? { copropriete: l.copropriete ?? null } : {}),
        ...(avec401 ? { id_fiscal: l.idFiscal ?? null } : {}),
        ...(avec485 && natureBien !== null ? { adresse_nature: natureBien } : {}),
        ...statut,
        ...occupe,
      }, auteur);
      // 🔴🔴 (Arno, 27/11/2026, 23h30, point 4) une seule base : le bien rejoint la copropriété qui porte déjà son adresse, même sans digicode saisi
      await rattacherBienALaCoproprieteDeSonAdresse(q, logementId, auteur);
      if (unifie) {
        if (digicodesBien !== null) {
          const refus = await ecrireDigicodesDuBien(q, logementId, digicodesBien, 'nouveau_bien', auteur);
          if (refus !== null) throw new Refus(refus);
        } else if (l.digicode !== null || (l.digicodeCode ?? '').trim() !== '') {
          throw new Refus('Le digicode se saisit désormais par la saisie des digicodes de la copropriété (base unique) : rechargez la page. Rien n’est enregistré.');
        }
      } else if (surImmeuble && (l.digicode !== null || (l.digicodeCode ?? '').trim() !== '')) {
        // Arno (21/10/2026, 399) : le code du BÂTIMENT du bien (le code général sans bâtiment). Écrit seulement s'il diffère de ce
        // que ce bâtiment lit déjà : le code général pré-rempli et laissé tel quel n'est jamais copié sur le bâtiment.
        const adresse = { voie: l.adresse, codePostal: l.codePostal, commune: l.commune };
        const lu = await lireDigicodeAdresse(adresse, l.batiment, q);
        if (lu === null || lu.digicode !== l.digicode || (lu.code ?? null) !== ((l.digicodeCode ?? '').trim() || null)) {
          const d = await enregistrerDigicodeDans(q, adresse, { digicode: l.digicode, code: l.digicodeCode }, auteur, 'nouveau_bien', logementId, l.batiment);
          if (!d.ok) throw new Refus(d.motif);
        }
      }
      // 🔴 (Arno, 17/11/2026 : « un PV saisi avant l'enregistrement du bien est rattaché à la copropriété à l'enregistrement »)
      await ajouterPvsDuBien(q, logementId, pvAg.pvs, auteur);
      // 🔴🔴 (Arno, 18/11/2026, 492) le mandat, SUR LE BIEN (le logement ou local ; ses annexes lisent le sien), dans la même transaction que le bien ;
      // sans la 492 : sur la fiche de chaque propriétaire du bien, comme avant.
      if (mandat !== null) {
        if (parBien) await ecrireMandatDuBien(q, logementId, mandat, ids, confirmeMandat, auteur, 'à la création du bien (« Nouveau bien »)');
        else mandatRefus = await enregistrerMandatDans(q, ids, mandat, logementId, auteur);
      }
      // 🔴🔴 (Arno, 13/12/2026) le taux de gestion, SUR LE BIEN (il n'a pas encore de bail), dans la même transaction, et sa ligne d'Historique
      if (vt !== null && vt.ok) await ecrireTauxALaCreation(q, logementId, { tauxHt: vt.tauxHt, base: vt.base }, auteur);
      const annexes: number[] = [];
      for (const [i, a] of v.annexes.entries()) {
        // « Même adresse » (par défaut) : l'annexe hérite de l'adresse du logement / local. « Autre adresse » : la sienne.
        const adresse = a.autreAdresse ? { adresse: a.adresse, codePostal: a.codePostal, commune: a.commune }
          : { adresse: l.adresse, codePostal: l.codePostal, commune: l.commune };
        const nature = a.autreAdresse ? adrAnnexes.natures[i] : natureBien;
        const id = await insererLot(q, proprietaires, { ...a, ...adresse }, a.categorie ?? 'cave', {
          adresse_autre: a.autreAdresse, parking_situation: a.parkingSituation, parking_type: a.parkingType,
          ...(avec378 ? { nom_annexe: a.nomAnnexe } : {}),
          ...(avec485 && nature !== null ? { adresse_nature: nature } : {}),
          // Une annexe suit le statut de son logement / local : elle est louée et gérée avec lui (et entre dans le suivi à la même date).
          ...statut,
          ...(ro.dateEffet !== null ? { statut_bien_depuis: ro.dateEffet } : {}),
          ...(avec379 ? { annotation: a.annotation ?? null, ...(a.detachee === true ? { annexe_detachee_le: new Date().toISOString(), annexe_detachee_par_libelle: auteur.libelle } : {}) } : {}),
        }, auteur);
        await q('INSERT INTO gestion_lot_annexe (annexe_id, parent_id, pose_par_libelle) VALUES ($1, $2, $3)', [id, logementId, auteur.libelle]);
        annexes.push(id);
        await rattacherAnnexeALaCopropriete(q, id, logementId, auteur); // 🔴 (28/11/2026) la copropriété de SON adresse (celle du logement, ou une autre)
      }
      // 🔴🔴 (Arno, 15/12/2026) créé malgré l'avertissement « Ce bien semble déjà exister » : le journal du bien le dit, et nomme le bien existant
      if (doublonConfirme !== null) {
        await journaliser(q, 'annuaire_lot', logementId, 'location_bien_doublon_confirme',
          `créé par « Créer quand même » malgré l'avertissement « Ce bien semble déjà exister » : bien ${doublonConfirme.id} (${phraseDoublon(doublonConfirme, doublonConfirme.nature)})`, auteur);
      }
      await journaliser(q, 'annuaire_lot', logementId, 'location_bien_cree',
        `bien créé dans la Location (formulaire complet) : ${v.famille} + ${annexes.length} annexe(s), propriétaire(s) ${proprietaires.map((p) => p.id).join(', ')}`
        + `${avec390 ? `, bien en gestion : ${v.enGestion ? 'oui' : 'non'}` : ''}`
        + `${ro.entreOccupe === null ? '' : ro.entreOccupe ? `, loué à la prise en gestion : oui (rentré occupé — entrée dans le suivi le ${dateFr(ro.dateEffet ?? '')}, date du mandat de gestion)`
          : ', loué à la prise en gestion : non (rentré vide)'}`, auteur);
      return { logementId, annexes };
    });
  } catch (e) {
    if (e instanceof MandatAConfirmer) return { etat: 'mandat_a_confirmer', motif: e.message };
    if (e instanceof MandatRefuse) return { etat: 'refus', motif: e.message };
    if (e instanceof Refus || e instanceof RefusDigicode) return { etat: 'refus', motif: e.message };
    if (e instanceof DoublonTrouve) {
      return { etat: 'doublon', motif: phraseDoublon(e.bien, e.bien.nature), data: { lotId: e.bien.id, adresse: e.bien.adresse, commune: e.bien.commune, etage: e.bien.etage,
        porte: e.bien.porte, certain: e.bien.nature === 'certain', numLotCopro: e.bien.numLotCopro ?? null } };
    }
    throw e;
  }
  // Le bien existe : les contacts se posent par la porte de la Gestion. Un échec ne défait pas le bien — il est DIT.
  const c = await creerContactsDuBien(cree.logementId, 'proprietaire', contacts, auteur);
  // Les contacts EXISTANTS cochés : rattachés sur CE bien (la carte d'origine n'est pas touchée).
  let existants: { ok: true; n: number } | { ok: false; motif: string } = { ok: true, n: 0 };
  if (contactsExistants.length > 0) {
    const { rows: cle } = await query<{ cle: string }>('SELECT wippimmo_id AS cle FROM gestion_annuaire_lot WHERE id = $1', [cree.logementId]);
    existants = await rattacherContactsExistants(cle[0].cle, contactsExistants, ids, auteur);
  }
  let entretienRefus: string | null = null;
  if (entretien.aPrevoir !== null && v.famille !== 'parking') {
    const r = await enregistrerEntretiens(cree.logementId, entretien.aPrevoir, entretien.entretiens, auteur)
      .catch((e: unknown) => ({ ok: false as const, motif: e instanceof Error ? e.message : 'erreur' }));
    if (!r.ok) entretienRefus = `Le bien est créé, mais l’entretien à prévoir n’a pas été enregistré : ${r.motif}`;
  }
  let agRefus: string | null = null;
  const immeubleAg = v.famille === 'parking' ? null : immeubleDeLAg({ immeuble: v.logement.adresse, parking: false });
  if (ag.date !== null && immeubleAg !== null) {
    const r = await enregistrerAg(immeubleAg, ag.date, cree.logementId, auteur, 'creation_bien').catch((e: unknown) => ({ ok: false as const, motif: e instanceof Error ? e.message : 'erreur' }));
    if (!r.ok) agRefus = `Le bien est créé, mais la date de la dernière AG n’a pas été enregistrée : ${r.motif}`;
  }
  let syndicRefus: string | null = null;
  if (syndic !== null) {
    const l = v.logement;
    const r = await rattacherSyndicAuBien(cree.logementId, syndic,
      { libelle: l.adresse ?? '', codePostal: l.codePostal ?? '', commune: l.commune ?? '' }, auteur, 'la création du bien (Location)')
      .catch((e: unknown) => ({ ok: false as const, motif: e instanceof Error ? e.message : 'erreur' }));
    if (!r.ok) syndicRefus = `Le bien est créé, mais le syndic n’a pas pu être rattaché : ${r.motif}`;
  }
  const refus = [c.ok ? null : c.motif, existants.ok ? null : existants.motif].filter((x) => x !== null);
  return { etat: 'ok', data: {
    ...cree, contacts: (c.ok ? c.n : 0) + (existants.ok ? existants.n : 0),
    contactsRefus: refus.length === 0 ? null : `Le bien est créé, mais : ${refus.join(' ')}`, syndicRefus, agRefus, entretienRefus, mandatRefus,
  } };
}

// ── ③ LA RECHERCHE DES PROPRIÉTAIRES (au-dessus du formulaire du bien) ───────────────────────────────────────────────

const LIMITE = 10;

/**
 * « Une ligne de recherche qui ne cherche QUE parmi les propriétaires : nom, prénom, téléphone, e-mail, et adresse postale
 * des biens en gestion de notre portefeuille (aucune autre adresse). » (Arno)
 * 🔴 Jamais l'adresse personnelle d'un propriétaire : une adresse ne trouve que les propriétaires des biens du portefeuille.
 */
export async function rechercherProprietaires(brut: string): Promise<ResultatPortefeuille[]> {
  const t = analyserTermePortefeuille(brut);
  if (t.vide) return [];
  const coordVivante = await conditionCoordonneeVivante('c');
  const vivante = await sqlPersonneVivante('p');
  const portefeuille = await sqlDansPortefeuille('p');
  const tests: string[] = [];
  if (t.mots.length > 0) tests.push(t.mots.map((_, i) => `p.nom_normalise LIKE '%' || ($3::text[])[${i + 1}] || '%'`).join(' AND '));
  const coord: string[] = [];
  if (t.chiffres !== null) coord.push(`(c.sorte = 'telephone' AND regexp_replace(c.valeur, '\\D', '', 'g') LIKE '%' || $1 || '%')`);
  if (t.email !== null) coord.push(`(c.sorte = 'email' AND lower(c.valeur) LIKE '%' || $2 || '%')`);
  if (coord.length > 0) {
    tests.push(`EXISTS (SELECT 1 FROM gestion_annuaire_contact c WHERE c.sujet = 'proprietaire' AND c.sujet_id = p.id
      AND c.absent_le IS NULL${coordVivante} AND (${coord.join(' OR ')}))`);
  }
  // L'adresse : celle des SEULS biens du portefeuille (propriétaire principal ou co-propriétaire en cours), annexes exclues.
  if (t.mots.length > 0) {
    tests.push(`EXISTS (SELECT 1 FROM gestion_annuaire_lot lo
      WHERE (lo.proprietaire_id = p.id OR lo.id IN (SELECT lp.lot_id FROM gestion_annuaire_lot_proprietaire lp WHERE lp.proprietaire_id = p.id AND lp.jusqu_a IS NULL))
        AND ${await sqlBienDuPortefeuille('lo')}
        AND (NOT EXISTS (SELECT 1 FROM gestion_lot_annexe a WHERE a.annexe_id = lo.id)${(await familleDisponible()) ? ' OR lo.adresse_autre IS TRUE' : ''})
        AND ${t.mots.map((_, i) => `coalesce(lo.adresse_normalisee, '') LIKE '%' || ($3::text[])[${i + 1}] || '%'`).join(' AND ')})`);
  }
  const NEUTRE = `(length($1::text) >= 0 AND length($2::text) >= 0 AND cardinality($3::text[]) >= 0)`;
  const { rows } = await query<{ id: string; nom: string; detail: string | null }>(
    `SELECT p.id::text, p.nom_complet AS nom,
            (SELECT nullif(concat_ws(', ', lo.adresse, lo.commune), '') FROM gestion_annuaire_lot lo
              WHERE lo.proprietaire_id = p.id AND ${await sqlBienDuPortefeuille('lo')} ORDER BY lo.id LIMIT 1) AS detail
       FROM gestion_annuaire_proprietaire p
      WHERE ${NEUTRE} AND ${vivante}${portefeuille} AND (${tests.map((x) => `(${x})`).join(' OR ')})
      ORDER BY p.nom_normalise, p.id LIMIT ${LIMITE}`, [t.chiffres ?? '', t.email ?? '', t.mots]);
  return rows.map((r) => ({ id: Number(r.id), titre: r.nom, detail: r.detail }));
}

/** Les propriétaires arrivés de « Créer un nouveau propriétaire » (`?proprietaires=1,2`), déjà rattachés au futur bien. */
export async function proprietairesParIds(ids: readonly number[]): Promise<ResultatPortefeuille[]> {
  const propres = [...new Set(ids.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20);
  if (propres.length === 0) return [];
  const vivante = await sqlPersonneVivante('p');
  const { rows } = await query<{ id: string; nom: string; detail: string | null }>(
    `SELECT p.id::text, p.nom_complet AS nom,
            (SELECT nullif(concat_ws(', ', lo.adresse, lo.commune), '') FROM gestion_annuaire_lot lo
              WHERE lo.proprietaire_id = p.id AND ${await sqlBienDuPortefeuille('lo')} ORDER BY lo.id LIMIT 1) AS detail
       FROM gestion_annuaire_proprietaire p WHERE p.id = ANY($1::bigint[]) AND ${vivante}${await sqlDansPortefeuille('p')}`, [propres]);
  return propres.map((id) => rows.find((r) => Number(r.id) === id)).filter((r) => r !== undefined)
    .map((r) => ({ id: Number(r.id), titre: r.nom, detail: r.detail }));
}

/** Les syndics connus de la Gestion (mêmes fiches, aucune copie), pour le choix du syndic du bien. */
export async function syndicsConnus(): Promise<{ id: number; nom: string; ville: string | null }[]> {
  const { rows } = await query<{ id: string; nom: string; ville: string | null }>(
    `SELECT id::text, nom, ville FROM gestion_syndic WHERE supprime_le IS NULL ORDER BY lower(nom), id`);
  return rows.map((r) => ({ id: Number(r.id), nom: r.nom, ville: r.ville }));
}

// ── ④ LES CHAMPS COMPLÉMENTAIRES SUR LA FICHE DU BIEN (« complétable plus tard ») ─────────────────────────────────────


/** Les champs de la migration 374 d'un bien ; `null` sans la migration. */
export async function complementsDuBien(id: number): Promise<ComplementsFiche | null> {
  if (!(await bienCompletDisponible())) return null;
  const avec376 = await familleDisponible();
  const avec378 = await annexeNomPnoDisponible();
  const avec382 = await dpeNonSoumisDisponible();
  const avec400 = await chargesCoproDisponible();
  const avec461 = await coproprieteDisponible();
  const avec401 = await idFiscalDisponible();
  const avec538 = await suivisBienDisponibles();
  const { rows } = await query<{
    batiment: string | null; escalier: string | null; type_logement: string | null; nombre_pieces: number | null; meuble: boolean | null;
    surface_habitable_m2: string | null; syndic_id: string | null; syndic_nom: string | null; epoque_construction: string | null;
    chauffage: string | null; dpe_classe: string | null; dpe_date: string | null; commentaire: string | null;
    type_local: string | null; parking_situation: string | null; parking_type: string | null; surface_m2: string | null;
    ascenseur: boolean | null; digicode: boolean | null; digicode_code: string | null; precision_acces: string | null;
    assurance_pno: boolean | null; pno_date_anniversaire: string | null; dpe_non_soumis: boolean | null; charges_copro: string | null; id_fiscal: string | null;
    copropriete: boolean | null; pno_periodicite_mois: number | null; tf_date_anniversaire: string | null; tf_periodicite_mois: number | null;
  }>(
    `SELECT lo.batiment, lo.escalier, lo.type_logement, lo.nombre_pieces, lo.meuble, lo.surface_habitable_m2::text,
            lo.syndic_id::text, s.nom AS syndic_nom, lo.epoque_construction, lo.chauffage, lo.dpe_classe, lo.dpe_date::text, lo.commentaire,
            ${avec376 ? `lo.type_local, lo.parking_situation, lo.parking_type, lo.surface_m2::text, lo.ascenseur, lo.digicode, lo.digicode_code, lo.precision_acces`
    : `NULL::text AS type_local, NULL::text AS parking_situation, NULL::text AS parking_type, NULL::text AS surface_m2, NULL::boolean AS ascenseur,
       NULL::boolean AS digicode, NULL::text AS digicode_code, NULL::text AS precision_acces`},
            ${avec378 ? 'lo.assurance_pno, lo.pno_date_anniversaire::text' : 'NULL::boolean AS assurance_pno, NULL::text AS pno_date_anniversaire'},
            ${avec382 ? 'lo.dpe_non_soumis' : 'NULL::boolean AS dpe_non_soumis'},
            ${avec400 ? 'lo.charges_copro' : 'NULL::text AS charges_copro'},
            ${avec401 ? 'lo.id_fiscal' : 'NULL::text AS id_fiscal'},
            ${avec461 ? 'lo.copropriete' : 'NULL::boolean AS copropriete'},
            ${avec538 ? 'lo.pno_periodicite_mois, lo.tf_date_anniversaire::text, lo.tf_periodicite_mois' : 'NULL::integer AS pno_periodicite_mois, NULL::text AS tf_date_anniversaire, NULL::integer AS tf_periodicite_mois'}
       FROM gestion_annuaire_lot lo LEFT JOIN gestion_syndic s ON s.id = lo.syndic_id WHERE lo.id = $1`, [id]);
  const r = rows[0];
  if (r === undefined) return null;
  const immeubleAg = (await agDisponible()) ? await immeubleAgDuLot(id) : null;
  const entretiens = await lireEntretiens(id);
  // Arno (21/10/2026, 396) — le digicode est celui de l'IMMEUBLE de l'adresse (l'ancienne valeur du bien, tant qu'il n'en a pas).
  const digi = await lireDigicodeDuLot(id);
  return {
    ...(digi === null ? {} : { digicodeImmeuble: { mention: digi.mention, source: digi.source, portee: digi.portee, batiment: digi.batiment } }),
    ...(entretiens === null ? {} : { entretienAPrevoir: entretiens.aPrevoir, entretiens: entretiens.entretiens }),
    derniereAg: immeubleAg === null ? null : await lireAg(immeubleAg.cle), agApplicable: immeubleAg !== null,
    batiment: r.batiment, escalier: r.escalier, typeLogement: r.type_logement as ComplementsBien['typeLogement'],
    nombrePieces: r.nombre_pieces, meuble: r.meuble, surfaceHabitableM2: r.surface_habitable_m2 === null ? null : Number(r.surface_habitable_m2),
    syndicId: r.syndic_id === null ? null : Number(r.syndic_id), syndicNom: r.syndic_nom, epoqueConstruction: r.epoque_construction,
    chauffage: r.chauffage, dpeClasse: r.dpe_classe, dpeDate: r.dpe_date, dpeNonSoumis: r.dpe_non_soumis, commentaire: r.commentaire,
    typeLocal: r.type_local as ComplementsBien['typeLocal'], parkingSituation: r.parking_situation as ComplementsBien['parkingSituation'],
    parkingType: r.parking_type as ComplementsBien['parkingType'], surfaceM2: r.surface_m2 === null ? null : Number(r.surface_m2),
    ascenseur: r.ascenseur, digicode: digi === null ? r.digicode : digi.digicode, digicodeCode: digi === null ? r.digicode_code : digi.code,
    precisionAcces: r.precision_acces,
    assurancePno: r.assurance_pno, pnoDateAnniversaire: r.pno_date_anniversaire,
    // Arno (21/10/2026, 400) : absent sans la migration (la fiche ne propose alors pas le choix).
    ...(avec400 ? { chargesCopro: r.charges_copro === 'proprietaire' || r.charges_copro === 'agence' ? r.charges_copro : null } : {}),
    // Arno (21/10/2026, 401) : absent sans la migration (la fiche ne propose alors pas le champ).
    ...(avec401 ? { idFiscal: r.id_fiscal } : {}),
    // 🔴 Arno (06/11/2026, 461) : absent sans la migration (la fiche ne propose alors pas le choix).
    ...(avec461 ? { copropriete: r.copropriete } : {}),
    // 🔴 (Arno, 01/12/2026, 22h52) absents sans la 538 (la fiche ne propose alors pas les champs)
    ...(avec538 ? { pnoPeriodiciteMois: r.pno_periodicite_mois, tfDateAnniversaire: r.tf_date_anniversaire, tfPeriodiciteMois: r.tf_periodicite_mois } : {}),
  };
}

/** Modifie les champs complémentaires d'un bien (tous facultatifs), journalisé. */
export async function modifierComplementsBien(id: number, brut: Record<string, unknown>, auteur: Auteur): Promise<Issue> {
  if (!(await bienCompletDisponible())) return { etat: 'sans_schema' };
  const v = verifierComplements(brut);
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  // La dernière AG : envoyée seulement par la fiche qui la montre ; vérifiée avant toute écriture.
  const avecAg = Object.prototype.hasOwnProperty.call(brut, 'derniereAg');
  const ag = verifierDateAg(brut.derniereAg);
  if (avecAg && !ag.ok) return { etat: 'refus', motif: ag.motif };
  // L'entretien à prévoir : envoyé seulement par la fiche qui le montre ; vérifié avant toute écriture.
  const avecEntretien = Object.prototype.hasOwnProperty.call(brut, 'entretienAPrevoir');
  const entretien = verifierEntretiens(brut.entretienAPrevoir, brut.entretiens);
  if (avecEntretien && !entretien.ok) return { etat: 'refus', motif: entretien.motif };
  const c = v.valeurs;
  const avec382 = await dpeNonSoumisDisponible();
  if (c.dpeNonSoumis === true && !avec382) return { etat: 'sans_schema' };
  // « Paiement des charges » (migration 400) : envoyé seulement par la fiche qui le montre ; jamais perdu en silence.
  const avecCharges = Object.prototype.hasOwnProperty.call(brut, 'chargesCopro');
  const avec400 = await chargesCoproDisponible();
  if (avecCharges && (c.chargesCopro ?? null) !== null && !avec400) return { etat: 'sans_schema' };
  // « ID fiscal du bien » (migration 401) : envoyé seulement par la fiche qui le montre (le bien, jamais une annexe).
  const avecIdFiscal = Object.prototype.hasOwnProperty.call(brut, 'idFiscal');
  const avec401 = await idFiscalDisponible();
  if (avecIdFiscal && (c.idFiscal ?? null) !== null && !avec401) return { etat: 'sans_schema' };
  // 🔴 Arno (06/11/2026, 461) — « Copropriété » : envoyée seulement par la fiche qui la montre ; jamais perdue en silence.
  const avecCopro = Object.prototype.hasOwnProperty.call(brut, 'copropriete');
  const avec461m = await coproprieteDisponible();
  if (avecCopro && (c.copropriete ?? null) !== null && !avec461m) return { etat: 'sans_schema' };
  try {
    return await withTransaction(async (q) => {
      const { rows } = await q('SELECT 1 FROM gestion_annuaire_lot WHERE id = $1 FOR UPDATE', [id]);
      if (rows.length === 0) return { etat: 'inconnu' as const };
      // Arno (21/10/2026, 399) : le digicode que la fiche MONTRAIT (avant que le bâtiment ne change) — seul un écart à cette
      // valeur est une saisie ; un bâtiment changé avec le digicode laissé tel quel ne recopie jamais l'ancien code ailleurs.
      const montre = await lireDigicodeDuLot(id, q);
      const unifie = await digicodesUnifiesDisponibles();
      const { rows: av } = await q<{ batiment: string | null }>('SELECT batiment FROM gestion_annuaire_lot WHERE id = $1', [id]);
      const batimentAvant = av[0]?.batiment ?? null;
      if (c.syndicId !== null) {
        const { rows: sy } = await q('SELECT 1 FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL', [c.syndicId]);
        if (sy.length === 0) throw new Refus('Ce syndic n’est pas (ou plus) un syndic connu de la Gestion.');
      }
      await q(
        `UPDATE gestion_annuaire_lot SET batiment = $2, escalier = $3, type_logement = $4, nombre_pieces = $5, meuble = $6,
                surface_habitable_m2 = $7, syndic_id = $8, epoque_construction = $9, chauffage = $10, dpe_classe = $11,
                dpe_date = $12::date, commentaire = $13${avec382 ? ', dpe_non_soumis = $14' : ''} WHERE id = $1`,
        [id, c.batiment, c.escalier, c.typeLogement, c.nombrePieces, c.meuble, c.surfaceHabitableM2, c.syndicId,
          c.epoqueConstruction, c.chauffage, c.dpeClasse, c.dpeDate, c.commentaire, ...(avec382 ? [c.dpeNonSoumis === true ? true : null] : [])]);
      if (await familleDisponible()) {
        // Arno (21/10/2026, 396) : avec l'immeuble, le digicode s'écrit SUR L'IMMEUBLE de l'adresse (jamais une copie sur le bien) —
        // seulement s'il a changé par rapport à ce que la fiche montrait ; sans la 396, sur le bien, comme avant.
        const surImmeuble = await digicodeImmeubleDisponible();
        await q(surImmeuble
          ? `UPDATE gestion_annuaire_lot SET type_local = $2, parking_situation = $3, parking_type = $4, surface_m2 = $5, ascenseur = $6,
                    precision_acces = $7 WHERE id = $1`
          : `UPDATE gestion_annuaire_lot SET type_local = $2, parking_situation = $3, parking_type = $4, surface_m2 = $5, ascenseur = $6,
                    digicode = $7, digicode_code = $8, precision_acces = $9 WHERE id = $1`,
        surImmeuble
          ? [id, c.typeLocal, c.parkingSituation, c.parkingType, c.surfaceM2, c.ascenseur, c.precisionAcces]
          : [id, c.typeLocal, c.parkingSituation, c.parkingType, c.surfaceM2, c.ascenseur, c.digicode, c.digicodeCode, c.precisionAcces]);
        if (unifie) {
          // 🔴🔴 (« Digicodes unifiés », lot 4) le chemin serveur unique : le bâtiment choisi et les premières valeurs ; sans eux (encart), un
          // « Bâtiment » retapé se relie au bâtiment du même nom du registre (sinon le lien est retiré) ; un digicode changé par l'ancien chemin :
          // refusé (il serait perdu), clairement
          const d = validerDigicodesBien(brut.digicodesBien);
          if (d !== null) {
            const refus = await ecrireDigicodesDuBien(q, id, d, 'fiche_bien', auteur);
            if (refus !== null) throw new Refus(refus);
          } else {
            if ((c.batiment ?? null) !== batimentAvant) await realignerBatimentDuBien(q, id, c.batiment ?? null, auteur);
            if (montre !== null && (montre.digicode !== c.digicode || (montre.code ?? null) !== (c.digicodeCode ?? null))) {
              throw new Refus('Le digicode se modifie désormais par la saisie des digicodes (fiche du bien ou fiche Copropriété : « Corriger une erreur ») : rien n’est enregistré.');
            }
          }
        } else if (surImmeuble) {
          // Arno (21/10/2026, 399) : écrit sur le BÂTIMENT du bien (le code général s'il n'en a pas) — seulement si la valeur
          // diffère de ce que la fiche montrait.
          const adresse = await adresseDuLot(id);
          if (montre !== null && adresse !== null && (montre.digicode !== c.digicode || (montre.code ?? null) !== (c.digicodeCode ?? null))) {
            const r = await enregistrerDigicodeDans(q, adresse, { digicode: c.digicode, code: c.digicodeCode }, auteur, 'fiche_bien', id, c.batiment);
            if (!r.ok) throw new Refus(r.motif);
          }
        }
      }
      if (avecCharges && avec400) await q('UPDATE gestion_annuaire_lot SET charges_copro = $2 WHERE id = $1', [id, c.chargesCopro ?? null]);
      if (avecCopro && avec461m) await q('UPDATE gestion_annuaire_lot SET copropriete = $2 WHERE id = $1', [id, c.copropriete ?? null]);
      if (avecIdFiscal && avec401) {
        // Jamais sur une annexe (Arno) : l'identifiant fiscal est celui du bien principal.
        if ((c.idFiscal ?? null) !== null) {
          const { rows: an } = await q('SELECT 1 FROM gestion_lot_annexe WHERE annexe_id = $1', [id]);
          if (an.length > 0) throw new Refus('L’ID fiscal se saisit sur le bien principal, jamais sur une annexe.');
        }
        await q('UPDATE gestion_annuaire_lot SET id_fiscal = $2 WHERE id = $1', [id, c.idFiscal ?? null]);
      }
      // L'assurance PNO (migration 378) : envoyée par la fiche qui la montre ; Non (ou non renseigné) vide la date.
      if (Object.prototype.hasOwnProperty.call(brut, 'assurancePno') && (await annexeNomPnoDisponible())) {
        await q('UPDATE gestion_annuaire_lot SET assurance_pno = $2, pno_date_anniversaire = $3::date WHERE id = $1',
          [id, c.assurancePno ?? null, c.assurancePno === true ? c.pnoDateAnniversaire ?? null : null]);
      }
      // 🔴 (Arno, 01/12/2026, 22h52) la périodicité de la PNO et la taxe foncière (538) : seulement si la fiche les envoie (jamais effacées en silence)
      if (await suivisBienDisponibles()) {
        if (Object.prototype.hasOwnProperty.call(brut, 'pnoPeriodiciteMois')) await q('UPDATE gestion_annuaire_lot SET pno_periodicite_mois = $2 WHERE id = $1', [id, c.pnoPeriodiciteMois ?? null]);
        if (Object.prototype.hasOwnProperty.call(brut, 'tfDateAnniversaire')) {
          await q('UPDATE gestion_annuaire_lot SET tf_date_anniversaire = $2::date, tf_periodicite_mois = $3 WHERE id = $1', [id, c.tfDateAnniversaire ?? null, c.tfPeriodiciteMois ?? null]);
        }
      }
      await journaliser(q, 'annuaire_lot', id, 'location_bien_complements', 'informations complémentaires du bien modifiées dans la Location', auteur);
      return { etat: 'ok' as const, data: undefined };
    }).then(async (issue) => {
      // La dernière AG se pose sur l'IMMEUBLE (tous ses lots la voient) : après les compléments du bien, hors de leur transaction.
      if (issue.etat === 'ok' && avecEntretien && entretien.ok) {
        const e = await enregistrerEntretiens(id, entretien.aPrevoir, entretien.entretiens, auteur);
        if (!e.ok) return { etat: 'refus' as const, motif: `Informations enregistrées, mais pas l’entretien à prévoir : ${e.motif}` };
      }
      if (issue.etat !== 'ok' || !avecAg || !ag.ok) return issue;
      const immeuble = await immeubleAgDuLot(id);
      if (immeuble === null) return issue;
      const r = await enregistrerAg(immeuble, ag.date, id, auteur);
      return r.ok ? issue : { etat: 'refus' as const, motif: `Informations enregistrées, mais pas la date de la dernière AG : ${r.motif}` };
    });
  } catch (e) {
    if (e instanceof Refus || e instanceof RefusDigicode) return { etat: 'refus', motif: e.message };
    throw e;
  }
}

/**
 * Arno (23/10/2026) — LES ANNEXES AJOUTÉES DANS « MODIFIER » LA FICHE ENTIÈRE : exactement l'écriture des annexes de « Nouveau
 * bien » (mêmes contrôles `verifierAnnexesSaisies`, mêmes colonnes : autre adresse, parking, nom, annotation, « Détachée »), sous
 * un bien EXISTANT : ses propriétaires (titulaire et co-propriétaires en cours), son adresse pour « Même adresse », son « en
 * gestion » (une annexe suit son bien). Une transaction ; journalisé sur le bien. Un bien qui est lui-même une annexe n'en a pas.
 */
export async function ajouterAnnexesCompletes(parentId: number, brutes: readonly Record<string, unknown>[], auteur: Auteur,
  /** 🔴 (« Adresses uniformisées », lot 3) les contrôles d'adresse déjà faits par l'appelant (un par annexe, `undefined` pour « Même adresse ») */
  controles?: readonly (ControleAdresseBien | undefined)[]): Promise<Issue<{ ids: number[] }>> {
  if (!(await bienCompletDisponible()) || !(await familleDisponible())) return { etat: 'sans_schema' };
  const v = verifierAnnexesSaisies(brutes.slice(0, 20));
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  if (v.annexes.length === 0) return { etat: 'ok', data: { ids: [] } };
  // 🔴🔴 (Arno, 17/11/2026, « Adresses uniformisées », lot 3) l'« Autre adresse » de chaque annexe : contrôlée AVANT toute écriture
  const adresses = await controlesAdressesAnnexes(v.annexes, brutes, controles);
  if (!adresses.ok) return { etat: 'refus', motif: adresses.motif };
  const avec485 = await natureAdresseDisponible('gestion_annuaire_lot');
  const avec378 = await annexeNomPnoDisponible();
  const avec379 = await entretienDisponible();
  const avec390 = await bienEnGestionDisponible();
  const avecCo = await colonneExisteMemo('gestion_annuaire_lot_proprietaire', 'jusqu_a');
  try {
    return await withTransaction(async (q) => {
      const { rows } = await q<{ proprietaire_id: string | null; nom: string | null; adresse: string | null; code_postal: string | null; commune: string | null;
        en_gestion: boolean | null; categorie: string | null; adresse_nature: string | null }>(
        `SELECT lo.proprietaire_id::text, p.nom_complet AS nom, lo.adresse, lo.code_postal, lo.commune, lo.categorie,
                ${avec485 ? 'lo.adresse_nature' : 'NULL::text AS adresse_nature'},
                ${avec390 ? 'lo.en_gestion' : 'NULL::boolean AS en_gestion'}
           FROM gestion_annuaire_lot lo LEFT JOIN gestion_annuaire_proprietaire p ON p.id = lo.proprietaire_id
          WHERE lo.id = $1 FOR UPDATE OF lo`, [parentId]);
      const parent = rows[0];
      if (parent === undefined) return { etat: 'inconnu' as const };
      if (parent.proprietaire_id === null) throw new Refus('Ce bien n’a pas de propriétaire rattaché : son annexe ne saurait à qui appartenir.');
      if (parent.categorie === 'parking' || parent.categorie === 'box') throw new Refus('Un parking nu n’a pas d’annexe.');
      const { rows: co } = avecCo ? await q<{ id: string; nom: string }>(
        `SELECT lp.proprietaire_id::text AS id, p.nom_complet AS nom FROM gestion_annuaire_lot_proprietaire lp
           JOIN gestion_annuaire_proprietaire p ON p.id = lp.proprietaire_id
          WHERE lp.lot_id = $1 AND lp.jusqu_a IS NULL AND lp.proprietaire_id <> $2 ORDER BY lp.rang, lp.proprietaire_id`, [parentId, parent.proprietaire_id]) : { rows: [] };
      const proprietaires = [{ id: Number(parent.proprietaire_id), nom: parent.nom ?? '' }, ...co.map((c) => ({ id: Number(c.id), nom: c.nom }))];
      const statut = avec390 && parent.en_gestion !== null ? { en_gestion: parent.en_gestion } : {};
      const ids: number[] = [];
      for (const [i, a] of v.annexes.entries()) {
        const adresse = a.autreAdresse ? { adresse: a.adresse, codePostal: a.codePostal, commune: a.commune }
          : { adresse: parent.adresse, codePostal: parent.code_postal, commune: parent.commune };
        // la nature : celle de l'« Autre adresse » contrôlée, ou celle de l'adresse du bien (« Même adresse »)
        const nature = a.autreAdresse ? adresses.natures[i] : parent.adresse_nature === 'liste' || parent.adresse_nature === 'hors_liste' ? parent.adresse_nature : null;
        const id = await insererLot(q, proprietaires, { ...a, ...adresse }, a.categorie ?? 'cave', {
          adresse_autre: a.autreAdresse, parking_situation: a.parkingSituation, parking_type: a.parkingType,
          ...(avec378 ? { nom_annexe: a.nomAnnexe } : {}),
          ...(avec485 && nature !== null ? { adresse_nature: nature } : {}),
          ...statut,
          ...(avec379 ? { annotation: a.annotation ?? null, ...(a.detachee === true ? { annexe_detachee_le: new Date().toISOString(), annexe_detachee_par_libelle: auteur.libelle } : {}) } : {}),
        }, auteur);
        await q('INSERT INTO gestion_lot_annexe (annexe_id, parent_id, pose_par_libelle) VALUES ($1, $2, $3)', [id, parentId, auteur.libelle]);
        ids.push(id);
        await rattacherAnnexeALaCopropriete(q, id, parentId, auteur); // 🔴 (27-28/11/2026) une seule base, comme à la création
      }
      await journaliser(q, 'annuaire_lot', parentId, 'location_annexe_ajoutee',
        `${ids.length} annexe(s) ajoutée(s) dans « Modifier » de la fiche (formulaire complet) : ${ids.join(', ')}`, auteur);
      return { etat: 'ok' as const, data: { ids } };
    });
  } catch (e) {
    if (e instanceof Refus || e instanceof RefusDigicode) return { etat: 'refus', motif: e.message };
    const m = e instanceof Error ? e.message : '';
    if (/annexe d'annexe|a déjà des annexes|gestion_lot_annexe_unique_uq|gestion_lot_annexe_soi_chk/.test(m)) {
      return { etat: 'refus', motif: 'Ce bien ne peut pas recevoir d’annexe (il est lui-même une annexe).' };
    }
    throw e;
  }
}

// ── ⑤ « EN GESTION ? » SUR LA FICHE COMMUNE ────────────────────────────────────────────────────────────────────────

/** Corrige « en gestion : oui / non » d'un propriétaire, depuis la fiche commune ; journalisé. `null` = non renseigné. */
export async function enregistrerEnGestion(proprietaireId: number, valeur: unknown, auteur: Auteur): Promise<Issue> {
  if (!(await enGestionDisponible())) return { etat: 'sans_schema' };
  const v = valeur === true || valeur === false ? valeur : valeur === null ? null : undefined;
  if (v === undefined) return { etat: 'refus', motif: 'Réponse attendue : oui, non, ou non renseigné.' };
  return withTransaction(async (q) => {
    const { rows } = await q<{ avant: boolean | null }>('SELECT en_gestion AS avant FROM gestion_annuaire_proprietaire WHERE id = $1 FOR UPDATE', [proprietaireId]);
    if (rows[0] === undefined) return { etat: 'inconnu' as const };
    await q('UPDATE gestion_annuaire_proprietaire SET en_gestion = $2 WHERE id = $1', [proprietaireId, v]);
    const mot = (x: boolean | null): string => (x === null ? 'non renseigné' : x ? 'oui' : 'non');
    await journaliser(q, 'annuaire', proprietaireId, 'location_en_gestion', `en gestion : ${mot(rows[0].avant)} → ${mot(v)} (fiche commune)`, auteur);
    return { etat: 'ok' as const, data: undefined };
  });
}

/**
 * 🔴🔴 (Arno, 17/11/2026, « Adresses uniformisées », lot 3) L'« AUTRE ADRESSE » DES ANNEXES À CRÉER : chacune contrôlée comme l'adresse du bien (ce que
 * l'écran en dit voyage dans `adresseSaisie` de l'annexe brute, au même rang) ; « Même adresse » : rien à contrôler. Rend la nature de chacune.
 */
async function controlesAdressesAnnexes(annexes: readonly { autreAdresse: boolean; adresse: string | null; codePostal: string | null; commune: string | null }[],
  brutes: readonly Record<string, unknown>[], deja?: readonly (ControleAdresseBien | undefined)[]): Promise<{ ok: true; natures: ('liste' | 'hors_liste' | null)[] } | { ok: false; motif: string }> {
  const natures: ('liste' | 'hors_liste' | null)[] = [];
  for (const [i, a] of annexes.entries()) {
    if (!a.autreAdresse) { natures.push(null); continue; }
    const r = deja?.[i] ?? await controlerAdresseBien(null, { adresse: a.adresse, codePostal: a.codePostal, commune: a.commune }, brutes[i]?.adresseSaisie);
    if (!r.ok) return { ok: false, motif: `Annexe ${i + 1} (autre adresse) : ${r.motif}` };
    natures.push(r.ecrire && (r.nature === 'liste' || r.nature === 'hors_liste') ? r.nature : null);
  }
  return { ok: true, natures };
}

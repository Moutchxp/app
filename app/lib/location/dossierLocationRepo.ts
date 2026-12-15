import 'server-only';
import { lireMontant } from './suivi/suivi';
import { RefusHonorairesSuivi } from './suivi/honorairesSuiviRepo';
import { ttcDuFormulaireLu, type EcartHonoraire } from './suivi/formulaireVersSuivi';
import { query, withTransaction } from '../db/client';
import { chargesCoproDisponible, ecrireChargesCoproDans } from './chargesCoproRepo';
import { indiceDuBailDisponible } from './indicesRepo';
import { CHARGES_COPRO, type ChargesCopro } from './bienComplet';
import { chargesDesLots } from './chargesDesLots';
import type { Auteur } from '../gestion/gestes';
import { modifierPersonne } from '../gestion/annuaireEditionRepo';
import { colonnesTrace } from '../gestion/traceJournal';
import { lireCartesRattachees } from '../gestion/partieCategorieRepo';
import { motifConflitFiche } from '../gestion/traceFiche';
import { colonneExisteMemo } from './sondeLocation';
import { honorairesGestionDisponible } from '../gestion/schema';
import { familleDuLot } from './bienComplet';
import { complementsDuBien } from './creationBienRepo';
import { conditionsEntreeDisponible, conditionsParOccupation, enregistrerConditionsEntreeDans, honorairesSaisisDisponible, modifierConditionsEntree, MOTIF_SANS_402 } from './conditionsEntreeRepo';
import { ecrireLoyerDans, loyerDesOccupations } from './loyerEntreeRepo';
import { calculHonorairesDuBien } from './honorairesProprietaireRepo';
import { LIBELLE_CHARGES_COPRO_LIGNE, verifierConditions, versEnvoiConditions } from './conditionsEntree';
import { honorairesAEnregistrer, lignesHonoraires, type CalculHonoraires } from './honorairesProprietaire';
import { entretiensEnTexte } from './encartBien';
import { modifierEncartBien } from './encartBienRepo';
import { empreinte } from './ficheBienEntiere';
import { annuaireDisponible, mettreAJourActivite } from './suivi/suiviRepo';
import { MODES_PRIME, typeDeBienDesFiches, type CategoriePrime, type ModeApporteur, type ModePrime, type Origine, type OrigineContact } from './suivi/suivi';
import {
  changementsDossier, CHAMPS_COMPTES, loyerDeLaSaisieDossier, refusDossier, titreDossier, TITRE_BLOC, type CarteLocataireDossier, type ChangementDossier,
  type ComptesHonoraires, type LectureDossier, type NomsDossier, type SaisieDossier, type SuiviDossier,
} from './dossierLocation';
import { COMPTES, CONDITIONS_VIDES, versSaisieConditions, type Compte, type SaisieConditions } from './conditionsEntree';

/** 🔴🔴 (Arno, 15/12/2026) la base a-t-elle la 564 (les deux comptes d'honoraires d'un dossier sans conditions d'entrée, sur sa ligne) ? */
export const comptesLigneDisponibles = (): Promise<boolean> => colonneExisteMemo('gestion_location_activite', 'compte_honoraires_locataire');
const compteLu = (v: unknown): Compte | null => ((COMPTES as readonly unknown[]).includes(v) ? v as Compte : null);
import { suiviVide } from './suiviLocataire';

/**
 * ══ 🔴🔴 « DOSSIER DE LOCATION » — LECTURE ET MISE À JOUR (Arno, 24/10/2026) ═══════════════════════════════════════════════════
 * LECTURE : tout ce qu'affichent les 4 blocs, lu dans les tables SOURCES (annuaire, bail, conditions d'entrée, fiche du bien, ligne
 * de suivi), et leur empreinte (la version).
 * MISE À JOUR : rien n'est créé — chaque partie modifiée passe par le geste EXISTANT qui la modifie ailleurs (mêmes contrôles,
 * mêmes refus) : la fiche du locataire (`modifierPersonne`), les conditions d'entrée du bail (`modifierConditionsEntree` : une
 * nouvelle version, l'historique reste), l'entretien du bien (`modifierEncartBien`), la LIGNE de suivi existante
 * (`mettreAJourActivite`). Une version différente de celle lue à l'ouverture : refus, rien n'est écrit. Une partie refusée arrête la
 * suite ; ce qui a déjà été écrit reste (journalisé) et le refus le dit — la règle de la fiche entière du bien.
 * Chaque champ modifié est journalisé (`gestion_journal`), avec la session et l'écran « Dossier de location (Suivi du mois) » (le
 * contexte de trace est posé par la route). 🔴 AUCUN GESTE DRIVE : aucune création, aucun renommage, aucun déplacement.
 */
const n = (v: unknown): number => Number(v);
const nOuNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
/** Un montant en base → le texte de la case (virgule, valeur exacte, jamais arrondie). */
const texteMontant = (v: unknown): string => (v === null || v === undefined ? '' : String(Number(v)).replace('.', ','));
/** Un taux en base (fraction) → le texte de la case, en % (exact). */
const textePct = (v: unknown): string => (v === null || v === undefined ? '' : String(Number((Number(v) * 100).toPrecision(12))).replace('.', ','));

export type IssueDossier =
  | { etat: 'ok'; data: LectureDossier }
  | { etat: 'non_rattache' } | { etat: 'inconnu' } | { etat: 'sans_schema' };

export async function lireDossierLocation(activiteId: number): Promise<IssueDossier> {
  if (!(await annuaireDisponible())) return { etat: 'sans_schema' };
  const avec411 = await colonneExisteMemo('gestion_location_activite', 'origine_contact_precision');
  const avec413 = await colonneExisteMemo('gestion_location_activite', 'apporteur_mode');
  const avec564 = await comptesLigneDisponibles();
  const a = (await query<Record<string, unknown>>(
    `SELECT a.id, a.bail_id, a.type, a.date_signature::text AS date_signature, a.hono_proprietaire_ht, a.hono_locataire_ht, a.negociateur_id,
            a.apporteur_id, a.apporteur_taux, a.apporteur_commission_saisie, a.mandat_gestion, a.avec_gestion, a.categorie_prime,
            a.origine_proprietaire_saisie, a.origine_locataire_saisie, a.origine_contact, a.collegue_id, a.prime_mode, a.prime_gestion_saisie,
            ${avec411 ? 'a.origine_contact_precision' : 'NULL::text AS origine_contact_precision'},
            ${avec413 ? 'a.apporteur_mode, a.apporteur_taux_gestion' : 'NULL::text AS apporteur_mode, NULL::numeric AS apporteur_taux_gestion'},
            ${avec564 ? 'a.compte_honoraires_locataire, a.compte_honoraires_proprietaire, true AS avec_564'
              : 'NULL::text AS compte_honoraires_locataire, NULL::text AS compte_honoraires_proprietaire, false AS avec_564'},
            a.modifie_le::text AS modifie_le
       FROM gestion_location_activite a WHERE a.id = $1 AND a.annule_le IS NULL`, [activiteId])).rows[0];
  if (a === undefined) return { etat: 'inconnu' };
  if (a.bail_id === null) return { etat: 'non_rattache' };
  return lectureDuBail(n(a.bail_id), a, activiteId);
}

/**
 * 🔴 Arno (20/11/2026) — les blocs 3 et 4 de « Nouveau locataire » sur la FICHE du locataire, pour son BAIL EN COURS : le bail a une ligne
 * de suivi (la plus récente non annulée) → exactement la lecture du Dossier de location (même version) ; sinon (95 baux sur 343 en recette
 * au 20/11/2026) → la même lecture du bail, sans ligne : `activiteId` null, le bloc 4 vide (il a son propre chemin, qui crée la ligne).
 */
export async function lireDossierDuBail(bailId: number): Promise<IssueDossier> {
  if (!(await annuaireDisponible())) return { etat: 'sans_schema' };
  const ligne = (await query<{ id: string }>(
    'SELECT id::text FROM gestion_location_activite WHERE bail_id = $1 AND annule_le IS NULL ORDER BY date_signature DESC NULLS LAST, id DESC LIMIT 1', [bailId])).rows[0];
  if (ligne !== undefined) return lireDossierLocation(n(ligne.id));
  return lectureDuBail(bailId, null, null);
}

/** La lecture d'un bail (blocs 1 à 3) et de sa ligne de suivi `a` s'il y en a une (bloc 4 ; sans ligne : le bloc 4 vide). */
async function lectureDuBail(bailId: number, a: Record<string, unknown> | null, activiteId: number | null): Promise<IssueDossier> {
  const b = (await query<{ lot_id: string; entree: string | null; adresse: string | null; commune: string | null; nature: string | null; categorie: string | null; type_bien: string | null }>(
    `SELECT b.lot_id::text, b.entree::text AS entree, l.adresse, l.commune, l.nature, l.categorie, l.type_bien
       FROM gestion_bail b JOIN gestion_annuaire_lot l ON l.id = b.lot_id WHERE b.id = $1`, [bailId])).rows[0];
  if (b === undefined) return { etat: 'non_rattache' };
  const lotId = n(b.lot_id);
  const occ = (await query<{ id: string; locataire_id: string; lot_id: string }>(
    'SELECT id::text, locataire_id::text, lot_id::text FROM gestion_annuaire_occupation WHERE bail_id = $1 ORDER BY id', [bailId])).rows;
  const locIds = [...new Set(occ.map((o) => n(o.locataire_id)))];
  const lotIds = [...new Set([lotId, ...occ.map((o) => n(o.lot_id))])];
  // 🔴 Arno (25/10/2026) — le « Type de bien » du bloc 4 : celui des FICHES des lots du bail (la source unique), comme le résumé du Suivi.
  const fichesLots = (await query<{ id: string; categorie: string | null; nature: string | null; type_bien: string | null }>(
    'SELECT id::text, categorie, nature, type_bien FROM gestion_annuaire_lot WHERE id = ANY($1::bigint[])', [lotIds])).rows;
  const typeFiche = typeDeBienDesFiches(lotId, fichesLots);
  const lots = (await query<{ id: string; libelle: string }>(
    `SELECT l.id::text, coalesce(nullif(concat_ws(' — ', nullif(btrim(l.nature), ''), nullif(btrim(concat_ws(' ', l.adresse, l.commune)), '')), ''), 'Bien n° ' || l.id) AS libelle
       FROM gestion_annuaire_lot l WHERE l.id = ANY($1::bigint[]) ORDER BY (l.id = $2) DESC, l.id`, [lotIds, lotId])).rows.map((r) => ({ id: n(r.id), libelle: r.libelle }));
  const lus = (await query<Record<string, string | null>>(
    `SELECT id::text, civilite, prenom, nom, qualite, adresse, code_postal, commune, note FROM gestion_annuaire_locataire WHERE id = ANY($1::bigint[]) ORDER BY id`, [locIds])).rows;
  const coord = (await query<{ sujet_id: string; id: string; sorte: 'telephone' | 'email'; valeur: string; valeur_brute: string | null; libelle: string | null }>(
    `SELECT sujet_id::text, id::text, sorte, valeur, valeur_brute, libelle FROM gestion_annuaire_contact
      WHERE sujet = 'locataire' AND sujet_id = ANY($1::bigint[]) AND archive_le IS NULL AND absent_le IS NULL ORDER BY rang, id`, [locIds])).rows;
  const locataires: CarteLocataireDossier[] = lus.map((r) => ({
    id: n(r.id), civilite: r.civilite, prenom: r.prenom, nom: r.nom ?? '', qualite: r.qualite, adresse: r.adresse, codePostal: r.code_postal,
    commune: r.commune, note: r.note,
    contacts: coord.filter((c) => c.sujet_id === r.id).map((c) => ({ id: n(c.id), sorte: c.sorte, affichage: c.valeur_brute ?? c.valeur, libelle: c.libelle })),
  }));
  // Les contacts du locataire : par le dépôt des cartes (le seul à nommer leur table) — ceux du bien côté locataire et ceux de ses locataires.
  const cartesLues = [...await lireCartesRattachees({ lotId }), ...(await Promise.all(locIds.map((id) => lireCartesRattachees({ locataireId: id })))).flat()];
  const contacts = [...new Map(cartesLues.map((c) => [c.id, c])).values()]
    .map((c) => ({ id: n(c.id), libelle: [(c.nom ?? '').toUpperCase(), c.prenom].filter((x) => x).join(' ') || c.adresse, qualite: c.qualite }));
  const cond = await conditionsParOccupation(occ.map((o) => n(o.id)));
  const c = [...cond.values()][0];
  // 🔴 Arno (25/10/2026) — le « paiement des charges » du BIEN (migration 400), montré et modifiable avec les conditions du bail.
  // Arno (25/10/2026, suite) : PRÉSÉLECTIONNÉ depuis les lots du bail (`chargesDesLots`) ; des lots divergents → aucune présélection.
  const avec400 = await chargesCoproDisponible();
  const chargesLues = avec400 ? (await query<{ id: string; v: string | null }>('SELECT id::text, charges_copro AS v FROM gestion_annuaire_lot WHERE id = ANY($1::bigint[])', [lotIds])).rows : null;
  const lotsCharges: LectureDossier['lots'] = chargesLues === null ? lots
    : lots.map((x) => { const v = chargesLues.find((r) => n(r.id) === x.id)?.v; return { ...x, chargesCopro: v === 'agence' || v === 'proprietaire' ? v as ChargesCopro : null }; });
  const fiche = chargesLues === null ? null : chargesDesLots(lotsCharges.map((x) => x.chargesCopro));
  const conditions = c === undefined ? null : {
    occupationId: c.occupationIds[0] ?? n(occ[0].id),
    valeurs: fiche === null ? c.conditions : { ...c.conditions, chargesCopro: fiche.sorte === 'valeur' ? fiche.valeur : null },
    loyer: c.loyer ?? null,
    lignesHonoraires: c.honoraires === null ? [] : c.honoraires.etat === 'ok' || c.honoraires.etat === 'saisi' ? lignesHonoraires(c.honoraires).map((x) => ({ mot: x.mot, valeur: x.valeur })) : [],
    honorairesTtc: ttcDuFormulaireLu({ totalProprietaireTtc: c.honoraires !== null && (c.honoraires.etat === 'ok' || c.honoraires.etat === 'saisi') ? c.honoraires.total : null,
      honorairesAgenceCentimes: c.conditions.sommes.honorairesAgence }),
  };
  const famille = familleDuLot({ categorie: b.categorie, nature: b.nature, typeBien: b.type_bien });
  const comp = famille === 'logement' || famille === 'local' ? await complementsDuBien(lotId) : null;
  const entretien = comp === null || comp.entretienAPrevoir === undefined ? null
    : { aPrevoir: comp.entretienAPrevoir ?? null, entretiens: (comp.entretiens ?? []).map((e) => ({ sorte: e.sorte, nom: e.nom ?? null, dateAnniversaire: e.dateAnniversaire ?? null, periodiciteMois: e.periodiciteMois ?? 12 })) };
  const suivi: SuiviDossier = a === null ? suiviVide({ categoriePrime: typeFiche ?? null }) : suiviDeLaLigne(a, typeFiche);
  const adresse = [b.adresse, b.commune].filter((x) => x).join(' ');
  const lecture: Omit<LectureDossier, 'version'> = {
    activiteId, bailId, lotId, titre: titreDossier(locataires, adresse),
    bien: { id: lotId, titre: adresse || `Bien n° ${lotId}`, famille }, lots: lotsCharges, entree: b.entree, locataires, contacts, conditions, entretien, suivi,
    // 🔴 Arno (27/10/2026) — sans conditions : le loyer de départ du bail, pour pré-remplir le formulaire vide de la « Fiche locataire ».
    ...(conditions === null ? { loyerSansConditions: await loyerDesOccupations(occ.map((o) => n(o.id))) } : {}),
    // 🔴🔴 (Arno, 15/12/2026, 564) sans conditions, avec sa ligne : les deux comptes d'honoraires enregistrés sur la ligne (les conditions, sinon, font foi).
    ...(conditions === null && a !== null && a.avec_564 === true
      ? { comptesLigne: { locataire: compteLu(a.compte_honoraires_locataire), proprietaire: compteLu(a.compte_honoraires_proprietaire) } } : {}),
  };
  return { etat: 'ok', data: { ...lecture, version: empreinte({ ...lecture, modifie: a === null ? null : a.modifie_le }) } };
}

/** Le bloc 4 lu sur la ligne de suivi. PUR. */
function suiviDeLaLigne(a: Record<string, unknown>, typeFiche: CategoriePrime | null): SuiviDossier {
  const primeMode = (MODES_PRIME as readonly string[]).includes(String(a.prime_mode)) ? a.prime_mode as ModePrime
    : Number(a.prime_gestion_saisie ?? 0) > 0 ? 'personnalise' : 'aucune';
  return {
    type: a.type === 'avenant' || a.type === 'gestion_seule' ? a.type : 'bail', dateSignature: String(a.date_signature),
    honoProprietaireHt: texteMontant(a.hono_proprietaire_ht), honoLocataireHt: texteMontant(a.hono_locataire_ht),
    negociateurId: nOuNull(a.negociateur_id), apporteurId: nOuNull(a.apporteur_id), apporteurTaux: textePct(a.apporteur_taux),
    mandatGestion: a.mandat_gestion === true, avecGestion: a.avec_gestion === true,
    origineProprietaire: (a.origine_proprietaire_saisie as Origine | null) ?? null, origineLocataire: (a.origine_locataire_saisie as Origine | null) ?? null,
    origineContact: (a.origine_contact as OrigineContact | null) ?? null, collegueId: nOuNull(a.collegue_id),
    commissionApporteur: texteMontant(a.apporteur_commission_saisie), primeMode,
    primeMontant: primeMode === 'personnalise' ? texteMontant(a.prime_gestion_saisie) : '',
    origineContactPrecision: (a.origine_contact_precision as string | null) ?? '',
    apporteurMode: a.apporteur_mode === 'one_shot' || a.apporteur_mode === 'recurrent' ? a.apporteur_mode as ModeApporteur : null,
    apporteurTauxGestion: textePct(a.apporteur_taux_gestion),
    categoriePrime: typeFiche ?? (a.categorie_prime as CategoriePrime | null) ?? null,
  };
}

// ── LA SAISIE REÇUE ─────────────────────────────────────────────────────────────────────────────────────────────────

const ch = (v: unknown, max = 4000): string => (typeof v === 'string' ? v.slice(0, max) : '');

/** La saisie brute → la saisie lue ; ce qui manque garde la valeur lue (jamais un champ vidé par omission). */
export function lireSaisieDossier(brut: Record<string, unknown>, lu: LectureDossier): SaisieDossier {
  const locs = Array.isArray(brut.locataires) ? brut.locataires : [];
  const locataires = locs.slice(0, 20).flatMap((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const id = typeof o.id === 'number' ? o.id : NaN;
    if (!lu.locataires.some((l) => l.id === id) || o.champs === null || typeof o.champs !== 'object') return [];
    return [{ id, champs: o.champs as SaisieDossier['locataires'][number]['champs'] }];
  });
  const condBrut = brut.conditions !== null && typeof brut.conditions === 'object' ? brut.conditions as SaisieConditions : null;
  // L'indice et le paiement des charges absents de la saisie gardent la valeur LUE (jamais vidés par omission) ; une valeur inconnue est refusée.
  const lus = lu.conditions === null ? null : versSaisieConditions(lu.conditions.valeurs, lu.conditions.loyer);
  const charges = condBrut === null || lus?.chargesCopro === undefined ? undefined
    : condBrut.chargesCopro === undefined ? lus.chargesCopro : (CHARGES_COPRO as readonly unknown[]).includes(condBrut.chargesCopro) ? condBrut.chargesCopro : null;
  // 🔴 Arno (27/10/2026) — un bail SANS conditions (création depuis la « Fiche locataire ») : la saisie entière ; le paiement des charges
  // seulement si la base l'a (les lots le portent, migration 400), une valeur inconnue refusée.
  if (lu.conditions === null && condBrut !== null) {
    const avec400 = lu.lots.some((x) => x.chargesCopro !== undefined);
    const nouvelles: SaisieConditions = { ...CONDITIONS_VIDES, ...condBrut, loyer: { principal: ch(condBrut.loyer?.principal, 40), provisions: ch(condBrut.loyer?.provisions, 40) } };
    if (!avec400) delete nouvelles.chargesCopro;
    else nouvelles.chargesCopro = (CHARGES_COPRO as readonly unknown[]).includes(condBrut.chargesCopro) ? condBrut.chargesCopro : null;
    const e0 = brut.entretien !== null && typeof brut.entretien === 'object' ? brut.entretien as SaisieDossier['entretien'] : null;
    const suivi0 = brut.suivi !== null && typeof brut.suivi === 'object' ? { ...lu.suivi, ...(brut.suivi as Partial<SuiviDossier>) } : lu.suivi;
    return { version: ch(brut.version, 64), locataires, conditions: nouvelles, ...(typeof brut.honorairesSaisis === 'string' ? { honorairesSaisis: ch(brut.honorairesSaisis, 40) } : {}),
      entretien: lu.entretien === null ? null : e0, suivi: suivi0 };
  }
  const conditions = lu.conditions === null || condBrut === null ? null : { ...CONDITIONS_VIDES, ...condBrut, loyer: { principal: ch(condBrut.loyer?.principal, 40), provisions: ch(condBrut.loyer?.provisions, 40) },
    ...(condBrut.indice === undefined && lus?.indice !== undefined ? { indice: lus.indice } : {}),
    ...(charges === undefined ? {} : { chargesCopro: charges }) };
  const e = brut.entretien !== null && typeof brut.entretien === 'object' ? brut.entretien as SaisieDossier['entretien'] : null;
  const suivi = brut.suivi !== null && typeof brut.suivi === 'object' ? { ...lu.suivi, ...(brut.suivi as Partial<SuiviDossier>) } : lu.suivi;
  // 🔴🔴 (Arno, 15/12/2026, 564) les deux comptes d'un dossier sans conditions : absents de la saisie, ils gardent la valeur LUE ; inconnus, refusés.
  const cb = brut.comptes !== null && typeof brut.comptes === 'object' ? brut.comptes as Record<string, unknown> : null;
  const compte = (v: unknown, lue: Compte | null): Compte | null => (v === undefined ? lue : compteLu(v));
  const comptes: ComptesHonoraires | undefined = lu.comptesLigne === undefined ? undefined : cb === null ? { ...lu.comptesLigne }
    : { locataire: compte(cb.locataire, lu.comptesLigne.locataire), proprietaire: compte(cb.proprietaire, lu.comptesLigne.proprietaire) };
  return { version: ch(brut.version, 64), locataires, conditions, entretien: lu.entretien === null ? null : e, suivi, ...(comptes === undefined ? {} : { comptes }) };
}

// ── LES NOMS (journal et récapitulatif) ────────────────────────────────────────────────────────────────────────────

export async function nomsDuDossier(): Promise<NomsDossier> {
  const comptes = new Map((await query<{ id: string; libelle: string }>(
    `SELECT id::text, coalesce(nullif(btrim(concat_ws(' ', prenom, nom)), ''), identifiant) AS libelle FROM admin_utilisateur`)).rows.map((r) => [n(r.id), r.libelle]));
  const apporteurs = new Map((await query<{ id: string; nom: string }>('SELECT id::text, nom FROM gestion_location_apporteur')).rows.map((r) => [n(r.id), r.nom]));
  const compte = (id: number): string => comptes.get(id) ?? `compte n° ${id}`;
  return { negociateur: compte, collegue: compte, apporteur: (id) => apporteurs.get(id) ?? `apporteur n° ${id}` };
}

// ── LE JOURNAL (une ligne par champ) ───────────────────────────────────────────────────────────────────────────────

export async function journaliserChamps(o: { entite: 'location_activite' | 'location_bail'; id: number; lotId: number; action: string; changements: readonly ChangementDossier[]; auteur: Auteur }): Promise<void> {
  // Sans la 418, le journal n'accepte pas ces entités : la ligne va au bien (`annuaire_lot`), et dit de quoi il s'agit.
  const avec418 = ((await query<{ def: string | null }>(
    `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'gestion_journal_entite_chk' AND conrelid = 'gestion_journal'::regclass`)).rows[0]?.def ?? '')
    .includes(`'${o.entite}'`);
  for (const c of o.changements) {
    const t = await colonnesTrace({ sujet: o.entite === 'location_activite' ? 'activite' : 'bail', champ: c.champ }, 9);
    await query(
      `INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle${t.colonnes})
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8${t.marques})`,
      [avec418 ? o.entite : 'annuaire_lot', avec418 ? o.id : o.lotId, o.action, c.avant, c.apres,
        `Dossier de location — ${TITRE_BLOC[c.bloc]} — ${c.champ} : ${c.avant} → ${c.apres}${avec418 ? '' : ` (${o.entite === 'location_activite' ? 'ligne de suivi' : 'bail'} n° ${o.id})`}`,
        o.auteur.id, o.auteur.libelle, ...t.valeurs]);
  }
}

// ── LE CONFLIT : qui a modifié, et quand ───────────────────────────────────────────────────────────────────────────

async function derniereModification(lu: LectureDossier): Promise<{ par: string; quand: string } | null> {
  const { rows } = await query<{ par: string; quand: string }>(
    `SELECT coalesce(nullif(btrim(concat_ws(' ', u.prenom, u.nom)), ''), j.auteur_libelle) AS par, j.survenu_le::text AS quand
       FROM gestion_journal j LEFT JOIN admin_utilisateur u ON u.id = j.auteur_id
      WHERE (j.entite = 'location_activite' AND j.entite_id = $1) OR (j.entite = 'location_bail' AND j.entite_id = $2)
         OR (j.entite = 'annuaire_lot' AND j.entite_id = $3) OR (j.entite = 'annuaire' AND j.entite_id = ANY($4::bigint[]))
      ORDER BY j.survenu_le DESC, j.id DESC LIMIT 1`, [lu.activiteId, lu.bailId, lu.lotId, lu.locataires.map((l) => l.id)]);
  return rows[0] ?? null;
}

// ── LA MISE À JOUR ─────────────────────────────────────────────────────────────────────────────────────────────────

export type IssueModificationDossier =
  | { etat: 'ok'; data: { changements: ChangementDossier[]; note?: string } }
  | { etat: 'conflit'; motif: string } | { etat: 'refus'; motif: string; ecartsSuivi?: EcartHonoraire[] } | { etat: 'non_rattache' } | { etat: 'inconnu' } | { etat: 'sans_schema' };

/**
 * LIRE → REFUSER, sans rien écrire : la lecture, le conflit (version), les refus, les changements. Sert aussi à la « Fiche locataire »
 * du Suivi du mois, qui vérifie TOUT (cartes et bloc 3) avant d'écrire quoi que ce soit.
 */
export async function preparerDossier(cible: number | { bailId: number }, brutRecu: Record<string, unknown>, o: { ficheLocataire?: boolean } = {}):
  Promise<{ etat: 'pret'; lu: LectureDossier; s: SaisieDossier; changements: ChangementDossier[]; honoraires: CalculHonoraires | null } | Exclude<IssueModificationDossier, { etat: 'ok' }> | { etat: 'ok'; data: { changements: ChangementDossier[] } }> {
  // 🔴 Arno (20/11/2026) — une ligne de suivi (Suivi du mois, Dossier), ou le BAIL EN COURS (fiche du locataire, Location).
  const l = typeof cible === 'number' ? await lireDossierLocation(cible) : await lireDossierDuBail(cible.bailId);
  if (l.etat !== 'ok') return l;
  const lu = l.data;
  if (lu.activiteId === null && brutRecu.suivi !== null && typeof brutRecu.suivi === 'object') {
    return { etat: 'refus', motif: 'Ce bail n’a pas encore de ligne de suivi : le suivi commercial s’enregistre par son propre chemin.' };
  }
  // 🔴 Arno (26/10/2026) — « Fiche locataire » : jamais les cartes (elles ont leur geste) ; le bloc 4 seulement s'il est ENVOYÉ (on y a touché).
  const avecSuivi = o.ficheLocataire === true && brutRecu.suivi !== null && typeof brutRecu.suivi === 'object';
  const brut = o.ficheLocataire === true
    ? { version: brutRecu.version, conditions: brutRecu.conditions, entretien: brutRecu.entretien, ...(avecSuivi ? { suivi: brutRecu.suivi } : {}),
        ...(brutRecu.honorairesSaisis !== undefined ? { honorairesSaisis: brutRecu.honorairesSaisis } : {}) } : brutRecu;
  const s = lireSaisieDossier(brut, lu);
  if (s.version !== lu.version) return { etat: 'conflit', motif: motifConflitFiche(await derniereModification(lu)) };
  const creation = lu.conditions === null && s.conditions !== null;
  const charges = creation ? lu.lots.some((x) => x.chargesCopro !== undefined) : lu.conditions?.valeurs.chargesCopro !== undefined;
  // 🔴🔴 (Arno, 15/12/2026) le DOSSIER DE LOCATION exige les deux comptes d'honoraires d'un dossier sans conditions (la « Fiche locataire » : ses conditions).
  const refus = refusDossier(lu, s, { indice: await indiceDuBailDisponible(), charges, ...(o.ficheLocataire === true && !avecSuivi ? { suivi: false } : {}),
    comptes: o.ficheLocataire !== true });
  if (refus !== null) return { etat: 'refus', motif: refus };
  /* 🔴 Arno (27/10/2026) — CRÉATION des conditions d'un bail qui n'en a pas : les HONORAIRES PROPRIÉTAIRE comme « Nouveau locataire »
     (calculés au barème de la date d'entrée, ou saisis à la main ; le montant est obligatoire, 0 accepté) — jugés ICI, avant toute écriture. */
  let honoraires: CalculHonoraires | null = null;
  if (creation) {
    if (!(await conditionsEntreeDisponible())) return { etat: 'sans_schema' };
    const h = honorairesAEnregistrer(await calculHonorairesDuBien(lu.lotId, lu.entree), s.honorairesSaisis, lu.entree, new Date().toISOString().slice(0, 10));
    if (!h.ok) return { etat: 'refus', motif: h.motif };
    if (h.saisi && !(await honorairesSaisisDisponible())) return { etat: 'refus', motif: MOTIF_SANS_402 };
    if (h.honoraires === null || (h.honoraires.etat !== 'ok' && h.honoraires.etat !== 'saisi')) {
      return { etat: 'refus', motif: `Honoraires propriétaire : le montant (€ HT) est obligatoire${h.honoraires !== null && 'motif' in h.honoraires ? ` (${h.honoraires.motif})` : ''} — saisissez-le (0 si aucun).` };
    }
    honoraires = h.honoraires;
  }
  const changements = changementsDossier(lu, s, await nomsDuDossier());
  return { etat: 'pret', lu, s, changements, honoraires };
}

export async function modifierDossierLocation(cible: number | { bailId: number }, brutRecu: Record<string, unknown>, auteur: Auteur,
  /**
   * 🔴 Arno (25/10/2026) — « Fiche locataire » du Suivi du mois : le bloc 3 (conditions d'entrée, paiement des charges, entretien du
   * bien) par ce même chemin ; les cartes (bloc 1) ont leur propre geste. 🔴 26/10/2026 : et le bloc 4 (« Suivi commercial ») quand la
   * saisie le porte — la MÊME ligne mise à jour, exigé comme au Dossier ; absent, il n'est ni lu ni exigé.
   */
  o: { ficheLocataire?: boolean } = {}): Promise<IssueModificationDossier> {
  const p = await preparerDossier(cible, brutRecu, o);
  if (p.etat !== 'pret') return p;
  const { lu, s, changements, honoraires } = p;
  const activiteId = lu.activiteId;
  if (changements.length === 0) return { etat: 'ok', data: { changements } };
  const faits: string[] = [];
  const partiel = (motif: string, ecartsSuivi?: EcartHonoraire[]): IssueModificationDossier => ({ etat: 'refus', motif: faits.length === 0 ? motif : `${motif} Ont été enregistrés : ${faits.join(', ')}.`,
    ...(ecartsSuivi === undefined ? {} : { ecartsSuivi }) });
  /* 🔴 Arno (30/11/2026, 14h55) — l'écran a montré « ancienne → nouvelle » pour les honoraires de la ligne du Suivi, et l'on a confirmé. */
  const suiviHonoraires = { confirmerHonorairesSuivi: brutRecu.confirmerHonorairesSuivi === true };

  // ① LES LOCATAIRES — la fiche de l'annuaire (source unique), par son geste (journal par champ, copie du nom suivie).
  for (const loc of s.locataires) {
    const carte = lu.locataires.find((x) => x.id === loc.id);
    const qui = carte === undefined ? '' : `${[carte.nom, carte.prenom].filter((x) => x).join(' ')} — `;
    const siens = changements.filter((c) => c.bloc === 1 && c.champ.startsWith(qui));
    if (carte === undefined || siens.length === 0) continue;
    const r = await modifierPersonne('locataire', loc.id, loc.champs as Parameters<typeof modifierPersonne>[2], auteur);
    if (r.etat !== 'ok') return partiel('motif' in r ? r.motif : 'La fiche du locataire n’a pas pu être modifiée.');
    faits.push(...siens.map((c) => c.champ));
  }
  // ③ LES CONDITIONS D'ENTRÉE (une nouvelle version pour le bail) ; l'ENTRETIEN du bien (sa fiche).
  const cond = changements.filter((c) => c.bloc === 3 && c.champ !== 'Entretien à prévoir' && c.champ !== 'Entretiens' && c.champ !== LIBELLE_CHARGES_COPRO_LIGNE);
  if (cond.length > 0 && lu.conditions !== null && s.conditions !== null) {
    const r = await modifierConditionsEntree(lu.conditions.occupationId, { ...versEnvoiConditions(s.conditions), loyer: { ...s.conditions.loyer } }, auteur, false, false, suiviHonoraires);
    if (r.etat !== 'ok') return partiel('motif' in r && typeof r.motif === 'string' ? r.motif : 'Les conditions d’entrée n’ont pas pu être modifiées.', r.etat === 'refus' ? r.ecartsSuivi : undefined);
    await journaliserChamps({ entite: 'location_bail', id: lu.bailId, lotId: lu.lotId, action: 'location_dossier_conditions', changements: cond, auteur });
    faits.push(...cond.map((c) => c.champ));
  }
  /* 🔴 Arno (27/10/2026) — CRÉATION (« Fiche locataire », bail sans conditions) : le MÊME geste que « Nouveau locataire » — le jeu de
     conditions du bail (`enregistrerConditionsEntreeDans`, journal par locataire) et le loyer de départ s'il a changé (`ecrireLoyerDans`,
     ajout seul), dans UNE transaction ; puis le journal du bail. Rien n'est remplacé : une modification ultérieure en fera une nouvelle version. */
  if (cond.length > 0 && lu.conditions === null && s.conditions !== null) {
    const v = verifierConditions(versEnvoiConditions(s.conditions), { complet: true });
    const loyer = loyerDeLaSaisieDossier(s.conditions.loyer);
    if (!v.ok || loyer === undefined) return partiel(v.ok ? 'Loyer mensuel : un montant en euros, au centime (ex. 1 180,50).' : v.motif);
    const occ = (await query<{ id: string; lot_id: string }>('SELECT id::text, lot_id::text FROM gestion_annuaire_occupation WHERE bail_id = $1 ORDER BY (lot_id = $2) DESC, id', [lu.bailId, lu.lotId])).rows;
    if (occ.length === 0) return partiel('Ce bail n’a plus d’occupant : les conditions d’entrée ne peuvent pas être créées.');
    const avant = lu.loyerSansConditions ?? null;
    const loyerChange = avant === null ? (loyer.principal !== null || loyer.provisions !== null) : avant.principal !== loyer.principal || avant.provisions !== loyer.provisions;
    const avecLoyer = loyerChange && await honorairesGestionDisponible();
    const avecCopie = avecLoyer && await colonneExisteMemo('gestion_location_activite', 'loyer_hc');
    try { await withTransaction(async (q) => {
      if (avecLoyer) {
        await ecrireLoyerDans(q, n(occ[0].id), n(occ[0].lot_id), loyer, auteur, true);
        // La copie du loyer sur la ligne de suivi du bail suit, comme à la modification (le bail est la source).
        if (avecCopie) {
          await q('UPDATE gestion_location_activite SET loyer_hc = $2, charges = $3 WHERE bail_id = $1 AND annule_le IS NULL',
            [lu.bailId, loyer.principal === null ? null : loyer.principal / 100, loyer.provisions === null ? null : loyer.provisions / 100]);
        }
      }
      await enregistrerConditionsEntreeDans(q, occ.map((o) => n(o.id)), lu.lotId, v.valeurs, honoraires, auteur, lu.bailId, suiviHonoraires);
    }); } catch (e) {
      // 🔴 Arno (30/11/2026) — la ligne du Suivi porte d'autres honoraires : rien n'est écrit (transaction annulée), l'écran pose la question.
      if (e instanceof RefusHonorairesSuivi) return partiel(e.message, e.ecarts);
      throw e;
    }
    await journaliserChamps({ entite: 'location_bail', id: lu.bailId, lotId: lu.lotId, action: 'location_dossier_conditions', changements: cond, auteur });
    faits.push(...cond.map((c) => c.champ));
  }
  /* 🔴🔴 (Arno, 15/12/2026, 564) — un dossier SANS conditions d'entrée : ses deux comptes d'honoraires, écrits sur SA ligne du Suivi (jamais sur des
     conditions, qui n'existent pas), journalisés champ par champ sur la ligne. */
  const comptes = changements.filter((c) => c.bloc === 3 && CHAMPS_COMPTES.has(c.champ));
  if (comptes.length > 0 && lu.conditions === null && s.conditions === null && s.comptes !== undefined && activiteId !== null) {
    const r = await query(
      `UPDATE gestion_location_activite SET compte_honoraires_locataire = $2, compte_honoraires_proprietaire = $3, modifie_le = now(), modifie_par_libelle = $4
        WHERE id = $1 AND annule_le IS NULL`, [activiteId, s.comptes.locataire, s.comptes.proprietaire, auteur.libelle]);
    if ((r.rowCount ?? 0) === 0) return partiel('Les honoraires d’agence n’ont pas été enregistrés : cette ligne du suivi n’existe plus.');
    await journaliserChamps({ entite: 'location_activite', id: activiteId, lotId: lu.lotId, action: 'location_dossier_comptes_honoraires', changements: comptes, auteur });
    faits.push(...comptes.map((c) => c.champ));
  }
  // 🔴 Arno (25/10/2026) — le paiement des charges : sur le BIEN (sa colonne, son Historique), et au journal du bail comme le reste.
  const ch3 = changements.filter((c) => c.bloc === 3 && c.champ === LIBELLE_CHARGES_COPRO_LIGNE); // 🔴 (27/11/2026) le libellé de la ligne, partagé
  const nouvelles = s.conditions?.chargesCopro;
  if (ch3.length > 0 && (nouvelles === 'agence' || nouvelles === 'proprietaire')) {
    const ok = await withTransaction((q) => ecrireChargesCoproDans(q, lu.lotId, nouvelles, auteur, 'Dossier de location'));
    if (!ok) return partiel('Le paiement des charges n’a pas pu être enregistré : ce bien n’existe plus.');
    await journaliserChamps({ entite: 'location_bail', id: lu.bailId, lotId: lu.lotId, action: 'location_dossier_conditions', changements: ch3, auteur });
    faits.push(...ch3.map((c) => c.champ));
  }
  const ent = changements.filter((c) => c.bloc === 3 && (c.champ === 'Entretien à prévoir' || c.champ === 'Entretiens'));
  if (ent.length > 0 && s.entretien !== null) {
    const r = await modifierEncartBien(lu.lotId, 'dpe', {
      entretienAPrevoir: s.entretien.aPrevoir === true ? 'oui' : s.entretien.aPrevoir === false ? 'non' : '',
      entretiens: entretiensEnTexte(s.entretien.aPrevoir === true ? s.entretien.entretiens : []),
    }, auteur);
    if (r.etat !== 'ok') return partiel('motif' in r && typeof r.motif === 'string' ? r.motif : 'L’entretien du bien n’a pas pu être modifié.');
    faits.push(...ent.map((c) => c.champ));
  }
  // ④ LE SUIVI COMMERCIAL — la MÊME ligne, mise à jour.
  const suivi = changements.filter((c) => c.bloc === 4);
  let note: string | null = null;
  if (suivi.length > 0) {
    if (activiteId === null) return partiel('Ce bail n’a pas encore de ligne de suivi : le suivi commercial s’enregistre par son propre chemin.');
    const conserver = s.suivi.apporteurTaux === lu.suivi.apporteurTaux && s.suivi.commissionApporteur === lu.suivi.commissionApporteur;
    /* 🔴 Arno (30/11/2026, 14h55) — le formulaire (③) vient de nourrir la ligne : une case d'honoraires que le bloc 4 n'a PAS changée prend la
       valeur de la ligne telle qu'elle est maintenant (jamais l'ancienne, qui déferait la reprise) ; une case changée dans le bloc 4 reste. */
    const relue = cond.length === 0 ? null : (await query<{ p: string; l: string }>(
      'SELECT hono_proprietaire_ht::text AS p, hono_locataire_ht::text AS l FROM gestion_location_activite WHERE id = $1 AND annule_le IS NULL', [activiteId])).rows[0];
    const meme = (a: string, b: string): boolean => lireMontant(a) === lireMontant(b);
    const suiviAEcrire = relue === undefined || relue === null ? s.suivi : { ...s.suivi,
      honoProprietaireHt: meme(s.suivi.honoProprietaireHt, lu.suivi.honoProprietaireHt) ? relue.p : s.suivi.honoProprietaireHt,
      honoLocataireHt: meme(s.suivi.honoLocataireHt, lu.suivi.honoLocataireHt) ? relue.l : s.suivi.honoLocataireHt };
    const r = await mettreAJourActivite(activiteId, suiviAEcrire, auteur, { conserverMontants: conserver });
    if (r.etat !== 'ok') return partiel('motif' in r ? r.motif : 'Le suivi commercial n’a pas pu être modifié.');
    await journaliserChamps({ entite: 'location_activite', id: activiteId, lotId: lu.lotId, action: 'location_dossier_suivi', changements: suivi, auteur });
    faits.push(...suivi.map((c) => c.champ));
    // 🔴 Arno (25/10/2026) — le « Type de bien » reporté sur la fiche du bien ; des lots de familles différentes : dit, jamais écrasé.
    const d = (r as { data?: { note?: string } }).data;
    if (typeof d?.note === 'string') note = d.note;
  }
  return { etat: 'ok', data: { changements, ...(note === null ? {} : { note }) } };
}

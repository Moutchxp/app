import { lireContactGestion, type ContactGestionLu } from './complement/contactGestionRepo';
import { lireReglageEnvoiDecompte, type ReglageEnvoiDecompteLu } from './complement/envoiDecompteRepo';
import { delaiArchivageMois } from '../gestion/finGestionRepo';
import { query, withTransaction } from '../db/client';
import type { Auteur } from '../gestion/gestes';
import { SQL_AUJOURDHUI_PARIS } from '../temps/paris';
import { colonneExisteMemo } from './sondeLocation';
import { verifierDestinataires, type Destinataire } from './mailNouvelleLocation';
import { destinatairesParSorteDisponibles, lireDestinatairesDefaut, listeRestitutionVingtDisponible, SORTES_DESTINATAIRES, type SorteDestinataires } from './mailNouvelleLocationRepo';
import { emailDeLAuteur } from './mailPortefeuilleRepo';
import { baremesDisponibles } from './honorairesProprietaireRepo';
import { refusVersionBareme, verifierBareme, type VersionBareme } from './honorairesProprietaire';
import type { Issue } from './locationRepo';
import { lireBasculeAnnexes } from './suivi/annexesGestionRepo';

/**
 * ══ 🔴🔴 LOCATION — L'ESPACE « PARAMÈTRES LOCATION » (roue crantée de l'accueil, administrateurs seulement) (Arno, 21/10/2026). ═
 * IMPUR (base). Deux onglets :
 *   · « Destinataires du mail » : la liste par défaut du mail « Nouvelle location » — une NOUVELLE version de la liste à chaque
 *     enregistrement (table en ajout seul, migration 395) ; la plus récente fait foi ;
 *   · « Barèmes d'honoraires » : les VERSIONS DATÉES (migration 392, règles de la 395). 🔴 RÈGLE ABSOLUE : « Enregistrer » crée
 *     une NOUVELLE version, jamais antérieure à la précédente ; une version déjà utilisée par un bail ne se modifie ni ne se
 *     supprime (verrou en base) ; seule une version FUTURE jamais utilisée se corrige. Les honoraires ENREGISTRÉS ne sont jamais
 *     recalculés : ils vivent dans les conditions d'entrée du bail (ajout seul), avec l'identifiant de la version utilisée.
 * Tout est journalisé (`gestion_journal`).
 */

export function parametresDisponibles(): Promise<boolean> {
  return colonneExisteMemo('gestion_location_mail_destinataires', 'liste');
}
export function versionsBaremesDisponibles(): Promise<boolean> {
  return colonneExisteMemo('gestion_bareme_honoraires_location', 'corrige_le');
}

export interface ParametresLocation {
  /** 🔴🔴 (Arno, 15/12/2026) les coordonnées de la gestion montrées au propriétaire (complément ; migration 561) */
  contactGestion?: ContactGestionLu;
  /** 🔴🔴 (Arno, 15/12/2026) l'envoi du décompte de charges reçu d'un propriétaire : automatique ou manuel, et ses destinataires (568) */
  envoiDecompte?: ReglageEnvoiDecompteLu;
  /** Arno (21/10/2026, 405) — « Archivage des fins de gestion » : le délai en mois (défaut 24) ; `disponible` : la 405 est là. */
  archivage: { mois: number; disponible: boolean };
  destinataires: Destinataire[];
  /** La dernière modification de la liste (qui, quand) ; `null` : l'amorce de la migration. */
  destinatairesSaisis: { le: string; par: string } | null;
  versions: VersionBareme[];
  /** « AAAA-MM-JJ » à Paris : la date proposée par défaut pour une nouvelle version. */
  aujourdhui: string;
  /** Ce qui manque en base, pour le dire à l'écran (« migration 395 »). */
  manquantes: string[];
  /** 🔴 Arno (25/10/2026, 426) — la date de bascule de la règle des annexes (lecture seule) ; null : la 426 n'est pas appliquée. */
  basculeAnnexes?: string | null;
  /**
   * 🔴 Arno (05/11/2026, 460) — les TROIS listes (« Nouvelles locations », « Préavis », « Sorties »), chacune avec sa dernière modification ;
   * `parSorte` : la 460 est appliquée (sans elle, seules les « Nouvelles locations » s'enregistrent).
   */
  listes?: Record<SorteDestinataires, { liste: Destinataire[]; saisis: { le: string; par: string } | null }>;
  parSorte?: boolean;
}

/** Les versions des barèmes, avec le nombre de baux qui les utilisent et qui les a créées / corrigées. */
export async function lireVersionsBaremes(): Promise<VersionBareme[]> {
  if (!(await baremesDisponibles())) return [];
  const corrige = (await versionsBaremesDisponibles()) ? 'b.corrige_le::text, b.corrige_par_libelle' : 'NULL::text AS corrige_le, NULL::text AS corrige_par_libelle';
  const { rows } = await query<{ id: string; depuis: string; t: string; z: string; a: string; e: string; source: string; saisi_le: string; saisi_par_libelle: string;
    corrige_le: string | null; corrige_par_libelle: string | null; baux: number }>(
    `SELECT b.id::text, b.depuis::text, b.tres_tendue_m2::text AS t, b.tendue_m2::text AS z, b.autre_m2::text AS a, b.etat_des_lieux_m2::text AS e,
            b.source, b.saisi_le::text, b.saisi_par_libelle, ${corrige},
            (SELECT count(DISTINCT coalesce('b' || c.bail_id::text, 'c' || c.bail_cle))::int FROM gestion_location_conditions_entree c WHERE c.hono_bareme_id = b.id) AS baux
       FROM gestion_bareme_honoraires_location b ORDER BY b.depuis DESC, b.id DESC`);
  return rows.map((r) => ({
    id: Number(r.id), depuis: r.depuis, tresTendue: r.t, tendue: r.z, autre: r.a, etatDesLieux: r.e, source: r.source,
    saisiLe: r.saisi_le, saisiPar: r.saisi_par_libelle, corrigeLe: r.corrige_le, corrigePar: r.corrige_par_libelle, baux: r.baux,
  }));
}

export async function lireParametresLocation(): Promise<ParametresLocation> {
  const avec395 = await parametresDisponibles();
  const parSorte = avec395 && await destinatairesParSorteDisponibles();
  // La dernière modification de CHAQUE liste (une amorce de migration n'est pas une « modification » humaine pour la 395 : inchangé).
  const saisisDe = async (sorte: SorteDestinataires): Promise<{ le: string; par: string } | null> => {
    if (!avec395 || (!parSorte && sorte !== 'nouvelle_location')) return null;
    const { rows } = await query<{ le: string; par: string }>(
      `SELECT saisi_le::text AS le, saisi_par_libelle AS par FROM gestion_location_mail_destinataires${parSorte ? ' WHERE sorte = $1' : ''} ORDER BY id DESC LIMIT 1`,
      parSorte ? [sorte] : []);
    return rows[0] ?? null;
  };
  const saisis = await saisisDe('nouvelle_location');
  const listes = Object.fromEntries(await Promise.all(SORTES_DESTINATAIRES.map(async (s) =>
    [s, { liste: await lireDestinatairesDefaut(s), saisis: await saisisDe(s) }] as const))) as NonNullable<ParametresLocation['listes']>;
  const { rows: j } = await query<{ jour: string }>(`SELECT ${SQL_AUJOURDHUI_PARIS}::text AS jour`);
  return {
    archivage: { mois: await delaiArchivageMois(), disponible: await colonneExisteMemo('gestion_location_reglage', 'valeur_entiere') },
    destinataires: await lireDestinatairesDefaut(), destinatairesSaisis: saisis, versions: await lireVersionsBaremes(),
    aujourdhui: j[0]?.jour ?? new Date().toISOString().slice(0, 10), manquantes: avec395 ? [] : ['395'],
    basculeAnnexes: await lireBasculeAnnexes(), listes, parSorte,
    contactGestion: await lireContactGestion().catch(() => undefined),
    envoiDecompte: await lireReglageEnvoiDecompte().catch(() => undefined),
  };
}

const MOT_LISTE: Record<SorteDestinataires, string> = {
  nouvelle_location: 'destinataires par défaut du mail « Nouvelle location »',
  preavis: 'destinataires du mail d’information « Préavis » (partenaires)',
  sortie: 'destinataires du mail d’information « Sortie » (partenaires)',
  restitution_vingt: 'partenaires proposés pour l’information « Restitution des 20 % »',
};

/**
 * Enregistre une NOUVELLE version d'une liste de destinataires (la précédente reste en base). 🔴 Arno (05/11/2026, 460) — `sorte` : la liste
 * visée ; « Préavis » / « Sorties » peuvent être vides (aucun mail partenaire) et demandent la migration 460 ; « Nouvelles locations » : inchangé.
 */
export async function enregistrerDestinataires(brut: unknown, auteur: Auteur, sorte: SorteDestinataires = 'nouvelle_location'): Promise<Issue> {
  if (!(await parametresDisponibles())) return { etat: 'sans_schema' };
  const parSorte = await destinatairesParSorteDisponibles();
  if (sorte !== 'nouvelle_location' && !parSorte) return { etat: 'sans_schema' };
  // 🔴 (25/11/2026, 22h06) « Restitution des 20 % » : la sorte n'est admise qu'avec la migration 517
  if (sorte === 'restitution_vingt' && !(await listeRestitutionVingtDisponible())) return { etat: 'sans_schema' };
  const v = verifierDestinataires(brut, { videAutorise: sorte !== 'nouvelle_location' });
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  const { nom } = await emailDeLAuteur(auteur);
  return withTransaction(async (q): Promise<Issue> => {
    await q(`INSERT INTO gestion_location_mail_destinataires (liste, saisi_par, saisi_par_libelle${parSorte ? ', sorte' : ''}) VALUES ($1::jsonb, $2, $3${parSorte ? ', $4' : ''})`,
      [JSON.stringify(v.liste), auteur.id, nom || auteur.libelle, ...(parSorte ? [sorte] : [])]);
    await q(
      `INSERT INTO gestion_journal (entite, entite_id, action, valeur_apres, commentaire, auteur_id, auteur_libelle)
       VALUES ('annuaire', 0, 'location_mail_destinataires', $1, $2, $3, $4)`,
      [v.liste.length === 0 ? '(liste vide : aucun mail partenaire)' : v.liste.map((d) => `${d.adresse}${d.libelle ? ` (${d.libelle})` : ''}`).join(', '), MOT_LISTE[sorte], auteur.id, auteur.libelle]);
    return { etat: 'ok', data: undefined };
  });
}

/** Le texte d'une erreur du verrou en base (migration 395), lisible tel quel ; `null` si ce n'en est pas une. */
function motifDuVerrou(e: unknown): string | null {
  const m = (e as { message?: string })?.message ?? '';
  return m.startsWith('Barème d\'honoraires') ? m.replace(/ — migration 395$/, '.') : null;
}

/**
 * « Enregistrer » une NOUVELLE VERSION : date « Applicable à partir du » (aujourd'hui par défaut à l'écran), jamais antérieure
 * à la version la plus récente. Les versions existantes ne changent pas. Journalisé.
 */
export async function ajouterVersionBareme(brut: Record<string, unknown>, auteur: Auteur): Promise<Issue> {
  if (!(await versionsBaremesDisponibles())) return { etat: 'sans_schema' };
  const { nom } = await emailDeLAuteur(auteur);
  const v = verifierBareme({ ...brut, source: typeof brut.source === 'string' && brut.source.trim() !== '' ? brut.source : `Paramètres Location — saisie de ${nom || auteur.libelle}` });
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  const versions = await lireVersionsBaremes();
  const refus = refusVersionBareme({ depuis: v.valeurs.depuis, versions, aujourdhui: (await lireParametresLocation()).aujourdhui });
  if (refus !== null) return { etat: 'refus', motif: refus };
  const b = v.valeurs;
  try {
    return await withTransaction(async (q): Promise<Issue> => {
      await q(
        `INSERT INTO gestion_bareme_honoraires_location (depuis, tres_tendue_m2, tendue_m2, autre_m2, etat_des_lieux_m2, source, saisi_par, saisi_par_libelle)
         VALUES ($1::date, $2, $3, $4, $5, $6, $7, $8)`, [b.depuis, b.tresTendue, b.tendue, b.autre, b.etatDesLieux, b.source, auteur.id, nom || auteur.libelle]);
      await q(
        `INSERT INTO gestion_journal (entite, entite_id, action, valeur_apres, commentaire, auteur_id, auteur_libelle)
         VALUES ('annuaire', 0, 'honoraires_location_bareme', $1, $2, $3, $4)`,
        [`nouvelle version applicable à partir du ${b.depuis} : très tendue ${b.tresTendue}, tendue ${b.tendue}, autre ${b.autre}, état des lieux ${b.etatDesLieux} (€ TTC/m²)`,
          `barème des honoraires de location — ${b.source}`, auteur.id, auteur.libelle]);
      return { etat: 'ok', data: undefined };
    });
  } catch (e) {
    const motif = motifDuVerrou(e);
    if (motif !== null) return { etat: 'refus', motif };
    throw e;
  }
}

/**
 * CORRIGER une version FUTURE jamais utilisée (date d'effet après aujourd'hui, aucun bail). Toute autre version est refusée —
 * par l'application, et par le verrou en base (migration 395). Journalisé (avant / après).
 */
export async function corrigerVersionBareme(id: number, brut: Record<string, unknown>, auteur: Auteur): Promise<Issue> {
  if (!(await versionsBaremesDisponibles())) return { etat: 'sans_schema' };
  const versions = await lireVersionsBaremes();
  const cible = versions.find((x) => x.id === id);
  if (cible === undefined) return { etat: 'inconnu' };
  const { aujourdhui } = await lireParametresLocation();
  const v = verifierBareme({ ...brut, source: typeof brut.source === 'string' && brut.source.trim() !== '' ? brut.source : cible.source });
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  const refus = refusVersionBareme({ depuis: v.valeurs.depuis, versions, aujourdhui, corrigee: cible });
  if (refus !== null) return { etat: 'refus', motif: refus };
  const { nom } = await emailDeLAuteur(auteur);
  const b = v.valeurs;
  try {
    return await withTransaction(async (q): Promise<Issue> => {
      await q(
        `UPDATE gestion_bareme_honoraires_location SET depuis = $2::date, tres_tendue_m2 = $3, tendue_m2 = $4, autre_m2 = $5, etat_des_lieux_m2 = $6, source = $7,
                corrige_le = now(), corrige_par_libelle = $8 WHERE id = $1`,
        [id, b.depuis, b.tresTendue, b.tendue, b.autre, b.etatDesLieux, b.source, nom || auteur.libelle]);
      await q(
        `INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle)
         VALUES ('annuaire', 0, 'honoraires_location_bareme_corrige', $1, $2, $3, $4, $5)`,
        [`version ${id} : à partir du ${cible.depuis}, ${cible.tresTendue} / ${cible.tendue} / ${cible.autre} / EDL ${cible.etatDesLieux}`,
          `version ${id} : à partir du ${b.depuis}, ${b.tresTendue} / ${b.tendue} / ${b.autre} / EDL ${b.etatDesLieux}`,
          'correction d’une version future jamais utilisée du barème des honoraires de location', auteur.id, auteur.libelle]);
      return { etat: 'ok', data: undefined };
    });
  } catch (e) {
    const motif = motifDuVerrou(e);
    if (motif !== null) return { etat: 'refus', motif };
    throw e;
  }
}

import { formaterTelephone } from '../gestion/telephoneAffichage';
import { sqlEstVraiePiece } from '../gestion/lisibilite';
import { pieceIntegreeDisponible } from '../gestion/schema';
import { query, withTransaction, type RequeteTx } from '../db/client';
import type { Auteur } from '../gestion/gestes';
import { conditionCoordonneeVivante } from '../gestion/coordonneeVivante';
import { statutBienDisponible } from '../gestion/statutBienRepo';
import { sqlLiensDuBien } from '../gestion/rattachement';
import { SQL_AUJOURDHUI_PARIS } from '../temps/paris';
import { deposerFactureEntretien } from '../stockage';
import { colonneExisteMemo } from './sondeLocation';
import { entretienDisponible, periodiciteDisponible } from './entretienAnnexeRepo';
import { libelleEntretien, PERIODICITE_DEFAUT, type SorteEntretien } from './entretien';
import { categorieLigne, compteursEntretiens, nouvelleDateAnniversaire, PROPRIETAIRE_A_RENSEIGNER, verifierFactureRecue, type EcheanceEntretien, type LigneEntretien, type RealisationEntretien, type SuiviEntretiensLu , type StatutEcheance } from './suiviEntretien';
import { PIECE_MAX_OCTETS, refusPiece, typePiece } from './validationSortie';
import { mailsEnvoyesDesLignes, piecesRecuesDesFils } from './mailEntretienRepo';
import { comptesDesFils, messagesEnveloppeDesFils, recusDesFils, recusNonLusDesFils } from './mailVingtPourcentRepo';
import { etatEnveloppe, type MessageEnveloppe } from './enveloppeConversation';
import { echangesDeLaLigne } from './vingtPourcent';
import { contactsDesGroupes } from './contactsGroupesRepo';
import { reserveDeLigne, type ReserveModeles } from './mailEntretien';
import { nonLusDesMessages } from '../gestion/lectureGmail';

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS (Arno, 01/12/2026, 11h34) — LECTURE ET « FACTURE REÇUE ». IMPUR (base, stockage). ═══════════════════════════════════════
 * Les lignes : les biens EN GESTION (le statut du bien, sinon la date de fin, comme le portefeuille), « Entretien à prévoir » = Oui, au moins un locataire
 * en place ; une ligne par locataire en place (l'occupation sans sortie). Les échéances : les entretiens en cours du bien (526 : la périodicité).
 * « Facture reçue » (527) : en une transaction — l'échéance réalisée reçoit `retire_le` (jamais effacée), la nouvelle (réalisation + périodicité) est
 * ajoutée, la réalisation inscrite (ajout seul) avec sa facture ; tous les refus AVANT la première écriture ; journal du bien.
 */
export const realisationDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_lot_entretien_realisation', 'nouvel_entretien_id');
const SANS_527 = 'Le suivi des entretiens n’est pas encore installé (migrations 526 et 527) : rien n’est enregistré.';

/** Le filtre « bien en gestion » (la règle du portefeuille : le statut du bien fait foi ; sans lui, la date de fin) ; jamais une annexe. */
export async function sqlEnGestion(alias: string): Promise<string> {
  const statut = await statutBienDisponible();
  const sortie = (await colonneExisteMemo('gestion_annuaire_lot', 'sorti_portefeuille_le')) ? ` AND ${alias}.sorti_portefeuille_le IS NULL` : '';
  return `${statut ? `${alias}.statut_bien = 'en_gestion'` : `(${alias}.gestion_fin IS NULL OR ${alias}.gestion_fin > ${SQL_AUJOURDHUI_PARIS})${sortie}`}
    AND NOT EXISTS (SELECT 1 FROM gestion_lot_annexe ax WHERE ax.annexe_id = ${alias}.id)`;
}

export async function lireSuiviEntretiens(o: {
  /** les mails reçus non lus de chaque ligne (l'enveloppe rouge, Gmail) ; `false` : le passage automatique, qui n'en a pas besoin */
  nonLus?: boolean;
  /** 🔴 (lot F3) le jour de la lecture (AAAA-MM-JJ) : celui du passage (simulation de recette) ; absent : aujourd'hui (Paris) */
  aujourdhui?: string;
  /**
   * 🔴 (lot F3) la lecture Gmail du lu / non lu (l'enveloppe rouge), INJECTÉE par les routes (`depsNonLusCibles()`, module `server-only`) : ce dépôt n'en
   * dépend pas, et les commandes (simulation de recette) ne l'atteignent jamais. Absente : aucune enveloppe (comme Gmail muet).
   */
  depsNonLus?: Parameters<typeof nonLusDesMessages>[0] } = {}): Promise<SuiviEntretiensLu> {
  const { rows: j } = await query<{ j: string }>(`SELECT ${SQL_AUJOURDHUI_PARIS}::text AS j`);
  const aujourdhui = o.aujourdhui !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(o.aujourdhui) ? o.aujourdhui : j[0].j;
  const realisationDispo = await realisationDisponible();
  if (!(await entretienDisponible())) return { aujourdhui, lignes: [], disponible: false, realisationDisponible: realisationDispo, pastille: 0 };
  const { rows: occ } = await query<{ lot: string; cle: string | null; logement: string | null; occ: string; loc: string; nom: string; entree: string | null }>(
    `SELECT lo.id::text AS lot, lo.wippimmo_id::text AS cle,
            nullif(concat_ws(', ', nullif(btrim(lo.adresse), ''), nullif(concat_ws(' ', nullif(btrim(lo.code_postal), ''), nullif(btrim(lo.commune), '')), '')), '') AS logement,
            o.id::text AS occ, l.id::text AS loc, coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(l.prenom), ''), l.nom)), ''), '—') AS nom, o.entree::text AS entree
       FROM gestion_annuaire_lot lo
       JOIN gestion_annuaire_occupation o ON o.lot_id = lo.id AND o.sortie IS NULL AND o.absent_le IS NULL
       JOIN gestion_annuaire_locataire l ON l.id = o.locataire_id
      WHERE lo.entretien_a_prevoir IS TRUE AND ${await sqlEnGestion('lo')}
      ORDER BY lo.id, l.nom_normalise, l.id`);
  // 🔴🔴 (Arno, 01/12/2026, 16h20) « cette date servira à relancer les prochains locataires ou le propriétaire si le bien est vacant » : un bien EN GESTION,
  //    « Entretien à prévoir » = Oui, SANS locataire en place n'est plus ignoré — une ligne par PROPRIÉTAIRE (titulaire et indivision en cours)
  const indivision = await colonneExisteMemo('gestion_annuaire_lot_proprietaire', 'proprietaire_id');
  const { rows: vac } = await query<{ lot: string; cle: string | null; logement: string | null; pid: string; nom: string; sortie: string | null }>(
    `SELECT lo.id::text AS lot, lo.wippimmo_id::text AS cle,
            nullif(concat_ws(', ', nullif(btrim(lo.adresse), ''), nullif(concat_ws(' ', nullif(btrim(lo.code_postal), ''), nullif(btrim(lo.commune), '')), '')), '') AS logement,
            p.id::text AS pid, coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(p.prenom), ''), p.nom)), ''), nullif(btrim(p.nom_complet), ''), '—') AS nom,
            -- 🔴 (Arno, 01/12/2026, 16h59) « Date de sortie du dernier locataire »
            (SELECT max(o.sortie)::text FROM gestion_annuaire_occupation o WHERE o.lot_id = lo.id AND o.absent_le IS NULL) AS sortie
       FROM gestion_annuaire_lot lo
       JOIN (SELECT id AS lot, proprietaire_id AS pid, 0 AS rang FROM gestion_annuaire_lot WHERE proprietaire_id IS NOT NULL
             ${indivision ? 'UNION SELECT lot_id, proprietaire_id, 1 FROM gestion_annuaire_lot_proprietaire WHERE jusqu_a IS NULL' : ''}) x ON x.lot = lo.id
       JOIN gestion_annuaire_proprietaire p ON p.id = x.pid
      WHERE lo.entretien_a_prevoir IS TRUE AND ${await sqlEnGestion('lo')}
        AND NOT EXISTS (SELECT 1 FROM gestion_annuaire_occupation o WHERE o.lot_id = lo.id AND o.sortie IS NULL AND o.absent_le IS NULL)
      ORDER BY lo.id, x.rang, p.id`);
  // 🔴🔴 (Arno, 01/12/2026, 16h59) le bien vacant SANS propriétaire en fiche (ni titulaire, ni indivision en cours) : sa ligne « Propriétaire à renseigner »,
  //    comptée, sans destinataire — ni rappel, ni alerte, ni envoi
  const { rows: sansProprio } = await query<{ lot: string; cle: string | null; logement: string | null; sortie: string | null }>(
    `SELECT lo.id::text AS lot, lo.wippimmo_id::text AS cle,
            nullif(concat_ws(', ', nullif(btrim(lo.adresse), ''), nullif(concat_ws(' ', nullif(btrim(lo.code_postal), ''), nullif(btrim(lo.commune), '')), '')), '') AS logement,
            (SELECT max(o.sortie)::text FROM gestion_annuaire_occupation o WHERE o.lot_id = lo.id AND o.absent_le IS NULL) AS sortie
       FROM gestion_annuaire_lot lo
      WHERE lo.entretien_a_prevoir IS TRUE AND ${await sqlEnGestion('lo')} AND lo.proprietaire_id IS NULL
        ${indivision ? 'AND NOT EXISTS (SELECT 1 FROM gestion_annuaire_lot_proprietaire lp WHERE lp.lot_id = lo.id AND lp.jusqu_a IS NULL)' : ''}
        AND NOT EXISTS (SELECT 1 FROM gestion_annuaire_occupation o WHERE o.lot_id = lo.id AND o.sortie IS NULL AND o.absent_le IS NULL)
      ORDER BY lo.id`);
  if (occ.length === 0 && vac.length === 0 && sansProprio.length === 0) return { aujourdhui, lignes: [], disponible: true, realisationDisponible: realisationDispo, pastille: 0 };
  const lots = [...new Set([...occ.map((r) => Number(r.lot)), ...vac.map((r) => Number(r.lot)), ...sansProprio.map((r) => Number(r.lot))])];
  const echeances = await echeancesDesLots(lots, realisationDispo);
  const realisations = realisationDispo ? await realisationsDesLots(lots) : new Map<number, RealisationEntretien[]>();
  const vivante = await conditionCoordonneeVivante('c');
  const { rows: coords } = await query<{ loc: string; sorte: string; adresse: string; valeur: string | null; brute: string | null }>(
    `SELECT c.sujet_id::text AS loc, c.sorte, btrim(coalesce(c.valeur_brute, c.valeur)) AS adresse, c.valeur, c.valeur_brute AS brute FROM gestion_annuaire_contact c
      WHERE c.sujet = 'locataire' AND c.sujet_id = ANY($1::bigint[]) AND c.sorte IN ('email', 'telephone') AND c.absent_le IS NULL${vivante}
        AND btrim(coalesce(c.valeur_brute, c.valeur, '')) <> '' ORDER BY c.rang, c.id`, [[...new Set(occ.map((r) => Number(r.loc)))]]);
  const mails = coords.filter((c) => c.sorte === 'email');
  const emailsDe = (loc: string): string[] => [...new Set(mails.filter((m) => m.loc === loc).map((m) => m.adresse))];
  // 🔴 (lot F1) les téléphones, pour l'alerte au service gestion (« 06 12 34 56 78 », la mise en forme de l'annuaire)
  const telephonesDe = (loc: string): string[] => [...new Set(coords.filter((c) => c.sorte === 'telephone' && c.loc === loc).map((c) => formaterTelephone(c.valeur, c.brute)).filter((x) => x !== ''))];
  const lignes: LigneEntretien[] = occ.map((r) => {
    const lotId = Number(r.lot);
    return {
      cle: `${lotId}-${r.loc}`, lotId, lotCle: r.cle, logement: r.logement,
      locataire: { locataireId: Number(r.loc), occupationId: Number(r.occ), nom: r.nom, emails: emailsDe(r.loc), entree: r.entree, telephones: telephonesDe(r.loc) },
      colocataires: occ.filter((x) => x.lot === r.lot && x.loc !== r.loc).map((x) => x.nom),
      echeances: echeances.get(lotId) ?? [], realisations: realisations.get(lotId) ?? [],
    };
  });
  if (vac.length > 0) {
    const { rows: pc } = await query<{ pid: string; sorte: string; adresse: string; valeur: string | null; brute: string | null }>(
      `SELECT c.sujet_id::text AS pid, c.sorte, btrim(coalesce(c.valeur_brute, c.valeur)) AS adresse, c.valeur, c.valeur_brute AS brute FROM gestion_annuaire_contact c
        WHERE c.sujet = 'proprietaire' AND c.sujet_id = ANY($1::bigint[]) AND c.sorte IN ('email', 'telephone') AND c.absent_le IS NULL${vivante}
          AND btrim(coalesce(c.valeur_brute, c.valeur, '')) <> '' ORDER BY c.rang, c.id`, [[...new Set(vac.map((r) => Number(r.pid)))]]);
    for (const r of vac) {
      const lotId = Number(r.lot);
      lignes.push({
        cle: `${lotId}-p${r.pid}`, lotId, lotCle: r.cle, logement: r.logement, pour: 'proprietaire', derniereSortie: r.sortie,
        locataire: { locataireId: Number(r.pid), occupationId: 0, nom: r.nom, entree: null,
          emails: [...new Set(pc.filter((c) => c.pid === r.pid && c.sorte === 'email').map((c) => c.adresse))],
          telephones: [...new Set(pc.filter((c) => c.pid === r.pid && c.sorte === 'telephone').map((c) => formaterTelephone(c.valeur, c.brute)).filter((x) => x !== ''))] },
        colocataires: vac.filter((x) => x.lot === r.lot && x.pid !== r.pid).map((x) => x.nom),
        echeances: echeances.get(lotId) ?? [], realisations: realisations.get(lotId) ?? [],
      });
    }
  }
  for (const r of sansProprio) {
    const lotId = Number(r.lot);
    lignes.push({ cle: `${lotId}-p0`, lotId, lotCle: r.cle, logement: r.logement, pour: 'proprietaire', sansDestinataire: true, derniereSortie: r.sortie,
      locataire: { locataireId: 0, occupationId: 0, nom: PROPRIETAIRE_A_RENSEIGNER, entree: null, emails: [], telephones: [] },
      colocataires: [], echeances: echeances.get(lotId) ?? [], realisations: realisations.get(lotId) ?? [] });
  }
  // 🔴 (Arno, 01/12/2026, 18h04) les propriétaires de chaque bien, pour « Demande au propriétaire » (un mail par propriétaire) — LECTURE SEULE
  {
    const { rows: pr } = await query<{ lot: string; pid: string; nom: string; email: string | null }>(
      `SELECT x.lot::text AS lot, p.id::text AS pid,
              coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(p.prenom), ''), p.nom)), ''), nullif(btrim(p.nom_complet), ''), '—') AS nom,
              nullif(btrim(coalesce(c.valeur_brute, c.valeur)), '') AS email
         FROM (SELECT id AS lot, proprietaire_id AS pid, 0 AS rang FROM gestion_annuaire_lot WHERE id = ANY($1::bigint[]) AND proprietaire_id IS NOT NULL
               ${indivision ? 'UNION SELECT lot_id, proprietaire_id, 1 FROM gestion_annuaire_lot_proprietaire WHERE lot_id = ANY($1::bigint[]) AND jusqu_a IS NULL' : ''}) x
         JOIN gestion_annuaire_proprietaire p ON p.id = x.pid
         LEFT JOIN gestion_annuaire_contact c ON c.sujet = 'proprietaire' AND c.sujet_id = p.id AND c.sorte = 'email' AND c.absent_le IS NULL${vivante}
        ORDER BY x.lot, x.rang, p.id, c.rang, c.id`, [lots]);
    const par = new Map<number, { id: number; nom: string; emails: string[] }[]>();
    for (const r of pr) {
      const l = par.get(Number(r.lot)) ?? []; let p = l.find((x) => x.id === Number(r.pid));
      if (p === undefined) { p = { id: Number(r.pid), nom: r.nom, emails: [] }; l.push(p); }
      if (r.email !== null && !p.emails.includes(r.email)) p.emails.push(r.email);
      par.set(Number(r.lot), l);
    }
    for (const l of lignes) l.proprietaires = par.get(l.lotId) ?? [];
  }
  // 🔴 (Arno, 01/12/2026, 19h09) les derniers entretiens déclarés (536), pour « Entretiens réalisés » — LECTURE SEULE
  if (await colonneExisteMemo('gestion_lot_entretien_declaration', 'date_dernier_entretien')) {
    const { rows: dc } = await query<{ lot: string; sorte: SorteEntretien; nom: string | null; d: string; sert: boolean }>(
      `SELECT lot_id::text AS lot, sorte, nom, date_dernier_entretien::text AS d, sert_de_date_anniversaire AS sert FROM gestion_lot_entretien_declaration
        WHERE lot_id = ANY($1::bigint[]) ORDER BY date_dernier_entretien DESC, id DESC`, [lots]);
    for (const l of lignes) l.declarations = dc.filter((x) => Number(x.lot) === l.lotId).map((x) => ({ sorte: x.sorte, nom: x.nom, dateDernierEntretien: x.d, sertDeDateAnniversaire: x.sert }));
  }
  await boiteDesLignes(lignes, o.nonLus !== false && o.depsNonLus !== undefined ? o.depsNonLus : null);
  await relancesDesLignes(lignes).catch(() => undefined);
  // 🔴 (Arno, 01/12/2026, 14h59) « comme dans le suivi des 20 %, il faut afficher les coordonnées des locataires et des propriétaires chacun dans leur colonne »
  // 🔴 (Arno, 02/12/2026, 01h16) une ligne adressée au propriétaire est celle d'un bien SANS locataire en place : « Bien vacant » dans la colonne LOCATAIRE
  const contacts = await contactsDesGroupes(lignes.map((l) => {
    const ids = l.pour === 'proprietaire' ? [] : occ.filter((x) => x.lot === String(l.lotId)).map((x) => Number(x.loc));
    return { cle: l.cle, lotId: l.lotId, locataireIds: ids, vacant: ids.length === 0 && !occ.some((x) => x.lot === String(l.lotId)) };
  })).catch(() => new Map());
  for (const l of lignes) { const c = contacts.get(l.cle); if (c !== undefined) l.contacts = c; }
  // 🔴 (Arno, 01/12/2026, 15h35) la réserve de modèles : décidée ICI, sur l'échéance réelle — jamais par l'écran
  for (const l of lignes) l.reserve = reserveDeLigne(l, aujourdhui);
  const compteurs = compteursEntretiens(lignes, aujourdhui);
  // 🔴🔴 (Arno, 03/12/2026) les catégories réglées : la pastille = la somme des catégories cochées « Compter dans la pastille »
  const { lireCategories } = await import('../suivis/categoriesSuiviRepo');
  const { compteursCategories } = await import('../suivis/categoriesSuivi');
  const { positionDeLaLigneSuivi } = await import('../suivis/positionsSuivi');
  const categories = (await lireCategories('entretiens')).config;
  const pastille = compteursCategories(lignes.map((l) => positionDeLaLigneSuivi('entretiens', l, aujourdhui)), categories).pastille;
  const rg = await (await import('../suivis/reglagesSuivisRepo')).lireReglagesSuivi('entretiens');
  return { aujourdhui, lignes, disponible: true, realisationDisponible: realisationDispo, pastille, depasse: compteurs.depasse, categories, plafond: { plafondMails: rg.plafondMails, plafondJours: rg.plafondJours } };
}

/**
 * 🔴🔴 (Arno, 01/12/2026, 15h35) LA RÉSERVE DE MODÈLES D'UN BIEN, À L'INSTANT (l'envoi la revérifie) : ses entretiens en cours, aujourd'hui (Paris) ;
 * `null` : aucun modèle (date à renseigner, à jour, ou pas d'entretien). LECTURE SEULE.
 */
/** 🔴 (Arno, 01/12/2026, 18h04) la catégorie DU MOMENT d'un bien (la « Demande au propriétaire » ne vaut qu'en « Date à renseigner »), `null` sans entretien. */
export async function categorieDuBien(lotId: number): Promise<StatutEcheance | null> {
  const { rows: j } = await query<{ j: string }>(`SELECT ${SQL_AUJOURDHUI_PARIS}::text AS j`);
  const echeances = (await echeancesDesLots([lotId], await realisationDisponible())).get(lotId) ?? [];
  return echeances.length === 0 ? null : categorieLigne({ echeances }, j[0].j);
}
export async function reserveDuBien(lotId: number): Promise<ReserveModeles | null> {
  const { rows: j } = await query<{ j: string }>(`SELECT ${SQL_AUJOURDHUI_PARIS}::text AS j`);
  const echeances = (await echeancesDesLots([lotId], await realisationDisponible())).get(lotId) ?? [];
  return echeances.length === 0 ? null : reserveDeLigne({ echeances }, j[0].j);
}

/**
 * 🔴 (Arno, 01/12/2026, 13h00) LA PASTILLE DU BOUTON « Entretiens » : Date à renseigner + Entretien dépassé + Alerte, en locataires — calculée ICI, sur la
 * lecture même de l'écran (`lireSuiviEntretiens`, sans la lecture Gmail des non-lus, inutile au compte). La Gestion et la Location la lisent par leur route. LECTURE SEULE.
 */
export async function pastilleEntretiens(): Promise<{ pastille: number; depasse: number }> {
  const lu = await lireSuiviEntretiens({ nonLus: false });
  // 🔴 (Arno, 01/12/2026, 17h29) la coloration du bouton : au moins une ligne en « Entretien dépassé », les mêmes compteurs que la pastille
  return { pastille: lu.pastille ?? 0, depasse: lu.depasse ?? 0 };
}

/**
 * 🔴 (lot F2) L'HISTORIQUE DES RELANCES DE CHAQUE LIGNE : les appels notés (ce locataire, ce bien — 531) et les alertes internes du bien (530). Sans les
 * migrations : rien (la ligne reste telle quelle). LECTURE SEULE.
 */
async function relancesDesLignes(lignes: LigneEntretien[]): Promise<void> {
  const lots = [...new Set(lignes.map((l) => l.lotId))];
  if (lots.length === 0) return;
  if (await colonneExisteMemo('gestion_location_appel_entretien', 'resultat')) {
    const { rows } = await query<{ id: string; lot: string; loc: string; le: string; resultat: string; commentaire: string | null; par: string }>(
      `SELECT id::text, lot_id::text AS lot, ${(await colonneExisteMemo('gestion_location_appel_entretien', 'proprietaire_id')) ? "coalesce(locataire_id::text, 'p' || proprietaire_id::text)" : 'locataire_id::text'} AS loc,
              to_char(appele_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le, resultat, commentaire, saisi_par_libelle AS par
         FROM gestion_location_appel_entretien WHERE lot_id = ANY($1::bigint[]) ORDER BY appele_le DESC, id DESC`, [lots]);
    for (const l of lignes) {
      // 🔴 (16h20) la clé de la personne : « 12 » (locataire) ou « p12 » (propriétaire d'un bien vacant)
      // 🔴 (19h48) + sur la ligne d'un locataire : les appels passés à un PROPRIÉTAIRE du bien (« Noter un appel » en « Date à renseigner »)
      const proprios = new Map((l.pour === 'proprietaire' ? [] : l.proprietaires ?? []).map((p) => [`p${p.id}`, p.nom]));
      const a = rows.filter((r) => Number(r.lot) === l.lotId && (r.loc === (l.pour === 'proprietaire' ? `p${l.locataire.locataireId}` : String(l.locataire.locataireId)) || proprios.has(r.loc)))
        .map((r) => ({ id: Number(r.id), le: r.le, resultat: r.resultat, commentaire: r.commentaire, par: r.par, ...(proprios.has(r.loc) ? { proprietaire: proprios.get(r.loc)! } : {}) }));
      if (a.length > 0) l.appels = a;
    }
  }
  if (await colonneExisteMemo('gestion_location_alerte_entretien', 'rang')) {
    const { rows } = await query<{ lot: string; jour: string; rang: number }>(
      `SELECT lot_id::text AS lot, jour::text, max(rang) AS rang FROM gestion_location_alerte_entretien WHERE lot_id = ANY($1::bigint[]) GROUP BY lot_id, jour ORDER BY jour DESC`, [lots]);
    for (const l of lignes) {
      const a = rows.filter((r) => Number(r.lot) === l.lotId).map((r) => ({ jour: r.jour, rang: Number(r.rang) }));
      if (a.length > 0) l.alertes = a;
    }
  }
}

/**
 * 🔴🔴 (lot E2) LA BOÎTE ANNEXE DE CHAQUE LIGNE, comme celle du 20 % : les mails partis d'elle, la conversation (fils, nombre de mails envoyés + reçus,
 * reçus non lus selon Gmail — Gmail muet : aucune enveloppe), les pièces jointes reçues. Une lecture en échec ne fait jamais tomber l'écran.
 */
export type LireMailsDesLignes = (lots: readonly number[]) => Promise<Map<string, NonNullable<LigneEntretien['mails']>>>;
/** 🔴 (21h28, le moteur commun des suivis) `lireMails` : la table de liens du module (absent : celle des Entretiens). */
export async function boiteDesLignes(lignes: LigneEntretien[], depsNonLus: Parameters<typeof nonLusDesMessages>[0] | null, lireMails: LireMailsDesLignes = mailsEnvoyesDesLignes): Promise<void> {
  const avecNonLus = depsNonLus !== null;
  const mails = await lireMails([...new Set(lignes.map((l) => l.lotId))]).catch(() => new Map<string, NonNullable<LigneEntretien['mails']>>());
  for (const l of lignes) { const m = mails.get(l.cle); if (m !== undefined && m.length > 0) l.mails = m; }
  const fils = [...new Set([...mails.values()].flat().map((m) => m.filId).filter((f): f is number => typeof f === 'number' && f > 0))];
  // 🔴🔴 (Arno, 03/12/2026) l'enveloppe de conversation de chaque ligne : ses fils réunis (et ses mails partis pas encore relevés)
  const messages = await messagesEnveloppeDesFils(fils).catch(() => new Map<number, MessageEnveloppe[]>());
  for (const l of lignes) {
    const siens = l.mails ?? [];
    const e = etatEnveloppe([...new Set(siens.map((m) => m.filId).filter((f): f is number => typeof f === 'number' && f > 0))].flatMap((f) => messages.get(f) ?? []),
      siens.filter((m) => m.filId == null).length);
    if (e !== null) l.enveloppe = e;
  }
  if (fils.length === 0) return;
  const comptes = await comptesDesFils(fils).catch(() => new Map<number, { nombre: number; dernierLe: string | null }>());
  const recus = avecNonLus ? await recusDesFils(fils).catch(() => null) : [];
  const lus = recus === null ? null : recus.length === 0 ? new Set<number>() : await nonLusDesMessages(depsNonLus!, recus).catch(() => null);
  const recusNonLus = !avecNonLus || lus === null ? null : await recusNonLusDesFils(fils, lus).catch(() => null);
  const pieces = await piecesRecuesDesFils(fils).catch(() => []);
  for (const l of lignes) {
    const e = echangesDeLaLigne(l.mails ?? [], comptes);
    if (e !== null) l.echanges = recusNonLus === null ? e : { ...e, nonLus: e.fils.reduce((n, f) => n + (recusNonLus.get(f) ?? 0), 0) };
    const p = pieces.filter((x) => (l.echanges?.fils ?? []).includes(x.filId));
    if (p.length > 0) l.piecesRecues = p;
  }
}

/**
 * 🔴 (lot E2, point 9) une pièce REÇUE dans la conversation d'une ligne de CE bien (un mail parti de sa boîte annexe, et ses réponses) : proposée par
 * « Pièce jointe reçue — facture ? » avant même que la relève ait rattaché la réponse au bien. `undefined` : pas une pièce de ces conversations. LECTURE SEULE.
 */
async function pieceDesConversationsDuBien(lotId: number, pieceId: number): Promise<{ id: number; nom: string; typeMime: string | null } | undefined> {
  const fils = [...new Set([...(await mailsEnvoyesDesLignes([lotId])).entries()].filter(([cle]) => cle.startsWith(`${lotId}-`))
    .flatMap(([, ms]) => ms.map((m) => m.filId)).filter((f): f is number => typeof f === 'number' && f > 0))];
  const p = (await piecesRecuesDesFils(fils)).find((x) => x.pieceId === pieceId);
  if (p === undefined) return undefined;
  const { rows } = await query<{ type: string | null }>('SELECT type_mime AS type FROM gestion_piece WHERE id = $1', [pieceId]);
  return { id: p.pieceId, nom: p.nom, typeMime: rows[0]?.type ?? null };
}

/** Les entretiens EN COURS de chaque bien (la périodicité : 12 sans la 526) et s'ils sont issus d'une réalisation. */
async function echeancesDesLots(lots: readonly number[], avecRealisation: boolean): Promise<Map<number, EcheanceEntretien[]>> {
  const avecPeriodicite = await periodiciteDisponible();
  const { rows } = await query<{ id: string; lot: string; sorte: SorteEntretien; nom: string | null; d: string | null; p: number | null; issue: boolean }>(
    `SELECT e.id::text, e.lot_id::text AS lot, e.sorte, e.nom, e.date_anniversaire::text AS d, ${avecPeriodicite ? 'e.periodicite_mois' : 'NULL::integer'} AS p,
            ${avecRealisation ? 'EXISTS (SELECT 1 FROM gestion_lot_entretien_realisation r WHERE r.nouvel_entretien_id = e.id)' : 'false'} AS issue
       FROM gestion_lot_entretien e WHERE e.lot_id = ANY($1::bigint[]) AND e.retire_le IS NULL
      ORDER BY e.lot_id, CASE e.sorte WHEN 'chaudiere' THEN 0 WHEN 'ramonage' THEN 1 ELSE 2 END, e.id`, [lots]);
  const out = new Map<number, EcheanceEntretien[]>();
  for (const r of rows) {
    const l = out.get(Number(r.lot)) ?? [];
    l.push({ entretienId: Number(r.id), sorte: r.sorte, nom: r.nom, dateAnniversaire: r.d, periodiciteMois: r.p ?? PERIODICITE_DEFAUT, issueDUneRealisation: r.issue === true });
    out.set(Number(r.lot), l);
  }
  return out;
}

/** L'historique des réalisations de chaque bien (la plus récente d'abord) — consultable, jamais effacé. */
async function realisationsDesLots(lots: readonly number[]): Promise<Map<number, RealisationEntretien[]>> {
  const { rows } = await query<{ id: string; lot: string; sorte: SorteEntretien; nom: string | null; d: string | null; r: string; p: number; n: string; f: string; piece: string | null; le: string; par: string }>(
    `SELECT id::text, lot_id::text AS lot, sorte, nom, date_anniversaire::text AS d, date_realisation::text AS r, periodicite_mois AS p, nouvelle_date::text AS n,
            facture_nom AS f, facture_piece_id::text AS piece, to_char(saisi_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le, saisi_par_libelle AS par
       FROM gestion_lot_entretien_realisation WHERE lot_id = ANY($1::bigint[]) ORDER BY saisi_le DESC, id DESC`, [lots]);
  const out = new Map<number, RealisationEntretien[]>();
  for (const x of rows) {
    const l = out.get(Number(x.lot)) ?? [];
    l.push({ id: Number(x.id), sorte: x.sorte, nom: x.nom, dateAnniversaire: x.d, dateRealisation: x.r, periodiciteMois: x.p, nouvelleDate: x.n, factureNom: x.f,
      facturePieceId: x.piece === null ? null : Number(x.piece), saisiLe: x.le, saisiPar: x.par });
    out.set(Number(x.lot), l);
  }
  return out;
}

/**
 * 🔴🔴 (Arno, 01/12/2026, 20h23) « Justificatif reçu » : TOUTES les pièces jointes de TOUS les mails de la conversation de la LIGNE (la règle des boîtes
 * annexes : les fils de ses mails), envoyés comme reçus, les vraies pièces seulement (ni signatures, ni images intégrées) ; la plus récente d'abord ; le
 * nom, la date du mail, l'expéditeur. LECTURE SEULE.
 */
export interface PieceDeConversation { pieceId: number; nom: string; typeMime: string | null; tailleOctets: number; disponible: boolean; recuLe: string | null; de: string; objet: string | null; messageId: number }
export async function piecesDeLaConversation(lotId: number, cleLigne: string, lireMails: LireMailsDesLignes = mailsEnvoyesDesLignes): Promise<PieceDeConversation[]> {
  const fils = [...new Set(((await lireMails([lotId])).get(cleLigne) ?? []).map((m) => m.filId).filter((f): f is number => typeof f === 'number' && f > 0))];
  if (fils.length === 0) return [];
  const { rows } = await query<{ id: string; nom: string; type: string | null; taille: string | null; dispo: boolean; le: string | null; de: string; objet: string | null; msg: string }>(
    `SELECT p.id::text, coalesce(nullif(btrim(p.nom_fichier), ''), 'pièce ' || p.id) AS nom, p.type_mime AS type, p.taille_octets::text AS taille,
            (p.cle_stockage IS NOT NULL) AS dispo, to_char(m.recu_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY') AS le,
            coalesce(nullif(btrim(m.de_nom), ''), nullif(btrim(m.de_adresse), ''), '—') AS de, m.objet, m.id::text AS msg
       FROM gestion_piece p JOIN gestion_message m ON m.id = p.message_id
      WHERE m.fil_id = ANY($1::bigint[]) AND m.exclu_le IS NULL AND ${sqlEstVraiePiece('p', await pieceIntegreeDisponible())}
      ORDER BY m.recu_le DESC NULLS LAST, p.id DESC LIMIT 100`, [fils]);
  return rows.map((r) => ({ pieceId: Number(r.id), nom: r.nom, typeMime: r.type, tailleOctets: Number(r.taille ?? 0), disponible: r.dispo, recuLe: r.le, de: r.de, objet: r.objet, messageId: Number(r.msg) }));
}

/** Les pièces jointes proposables comme facture : celles des mails de l'historique du bien (les plus récentes d'abord). LECTURE SEULE. */
export async function piecesProposeesFacture(lotId: number): Promise<{ id: number; nom: string; typeMime: string | null; recuLe: string | null; objet: string | null }[]> {
  // l'historique d'un bien : ses mails rattachés (`sqlLiensDuBien`, la seule lecture de l'historique), par la clé WIPPIMMO du bien
  const { rows: lot } = await query<{ cle: string | null }>('SELECT wippimmo_id::text AS cle FROM gestion_annuaire_lot WHERE id = $1', [lotId]);
  if (lot[0]?.cle == null) return [];
  const { rows } = await query<{ id: string; nom: string; type: string | null; le: string | null; objet: string | null }>(
    `SELECT p.id::text, coalesce(nullif(btrim(p.nom_fichier), ''), 'pièce ' || p.id) AS nom, p.type_mime AS type,
            to_char(m.recu_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY') AS le, m.objet
       FROM gestion_piece p JOIN gestion_message m ON m.id = p.message_id
      WHERE p.message_id IN (SELECT r.message_id FROM gestion_rattachement r WHERE ${sqlLiensDuBien('r')} AND r.cible_cle = $1)
      ORDER BY m.recu_le DESC NULLS LAST, p.id DESC LIMIT 60`, [lot[0].cle]);
  return rows.map((r) => ({ id: Number(r.id), nom: r.nom, typeMime: r.type, recuLe: r.le, objet: r.objet }));
}

export type IssueFacture = { etat: 'ok'; data: { realisations: number; nouvellesDates: { libelle: string; date: string }[] } } | { etat: 'refus'; motif: string };
class Refus extends Error {}

/**
 * « Facture reçue » : la réalisation d'un ou de plusieurs entretiens EN COURS du bien. `fichier` : un fichier téléversé (déposé sur le stockage AVANT la
 * transaction, seulement si tout le reste est valide) ; sinon `pieceId` : une pièce jointe d'un mail de l'historique du bien.
 */
export async function enregistrerFactureRecue(lotId: number, brut: { dateRealisation?: unknown; entretienIds?: unknown; pieceId?: unknown },
  fichier: { nom: string; typeMime: string | null; octets: Buffer } | null, auteur: Auteur,
  deps: { deposer: typeof deposerFactureEntretien } = { deposer: deposerFactureEntretien }): Promise<IssueFacture> {
  if (!(await realisationDisponible()) || !(await periodiciteDisponible())) return { etat: 'refus', motif: SANS_527 };
  const { rows: j } = await query<{ j: string }>(`SELECT ${SQL_AUJOURDHUI_PARIS}::text AS j`);
  const v = verifierFactureRecue({ ...brut, fichier: fichier !== null }, j[0].j);
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  if (fichier !== null) {
    const r0 = refusPiece({ nom: fichier.nom, typeMime: fichier.typeMime, taille: fichier.octets.byteLength }, []);
    if (r0 !== null) return { etat: 'refus', motif: r0 };
  }
  // la pièce jointe : celle d'un mail de l'historique de CE bien (un identifiant forgé ne lit pas la pièce d'un autre bien)
  let piece: { id: number; nom: string; type: string | null } | null = null;
  if (v.pieceId !== null) {
    const p = (await piecesProposeesFacture(lotId)).find((x) => x.id === v.pieceId) ?? await pieceDesConversationsDuBien(lotId, v.pieceId);
    if (p === undefined) return { etat: 'refus', motif: 'Cette pièce jointe n’est pas celle d’un mail de ce bien : rien n’est enregistré.' };
    piece = { id: p.id, nom: p.nom, type: p.typeMime };
  }
  // les entretiens : en cours, de CE bien (relus avant tout dépôt)
  const { rows: avant } = await query<{ id: string }>('SELECT id::text FROM gestion_lot_entretien WHERE lot_id = $1 AND retire_le IS NULL AND id = ANY($2::bigint[])', [lotId, v.entretienIds]);
  if (avant.length !== v.entretienIds.length) return { etat: 'refus', motif: 'Un des entretiens choisis n’est plus en cours sur ce bien (la page a changé) : rechargez la page. Rien n’est enregistré.' };
  let depot: { cle: string; taille: number; type: string; nom: string } | null = null;
  if (fichier !== null) {
    const type = typePiece(fichier.nom, fichier.typeMime) ?? 'application/octet-stream';
    const d = await deps.deposer(fichier.octets, type, { lotId, tailleMaxOctets: PIECE_MAX_OCTETS });
    if (!d.depose) return { etat: 'refus', motif: `Le justificatif n’a pas pu être déposé : ${d.motif}. Rien n’est enregistré.` };
    depot = { cle: d.cle, taille: d.taille, type, nom: fichier.nom };
  }
  const couvertes: string[] = [];
  try {
    const issue = await withTransaction(async (q: RequeteTx) => {
      const { rows } = await q<{ id: string; sorte: SorteEntretien; nom: string | null; d: string | null; p: number }>(
        `SELECT id::text, sorte, nom, date_anniversaire::text AS d, periodicite_mois AS p FROM gestion_lot_entretien
          WHERE lot_id = $1 AND retire_le IS NULL AND id = ANY($2::bigint[]) ORDER BY id FOR UPDATE`, [lotId, v.entretienIds]);
      // relu sous verrou, AVANT toute écriture : un entretien retiré entre-temps arrête tout
      if (rows.length !== v.entretienIds.length) throw new Refus('Un des entretiens choisis n’est plus en cours sur ce bien (la page a changé) : rechargez la page. Rien n’est enregistré.');
      const nouvelles: { libelle: string; date: string }[] = [];
      for (const e of rows) {
        couvertes.push(`${e.id}:${e.d}`);
        const date = nouvelleDateAnniversaire(v.dateRealisation, e.p);
        await q('UPDATE gestion_lot_entretien SET retire_le = now(), retire_par_libelle = $2 WHERE id = $1', [Number(e.id), auteur.libelle]);
        const { rows: n } = await q<{ id: string }>(
          `INSERT INTO gestion_lot_entretien (lot_id, sorte, nom, date_anniversaire, periodicite_mois, cree_par_libelle) VALUES ($1, $2, $3, $4::date, $5, $6) RETURNING id::text`,
          [lotId, e.sorte, e.nom, date, e.p, auteur.libelle]);
        await q(`INSERT INTO gestion_lot_entretien_realisation (lot_id, entretien_id, nouvel_entretien_id, sorte, nom, date_anniversaire, date_realisation, periodicite_mois,
                   nouvelle_date, facture_piece_id, facture_cle_stockage, facture_nom, facture_type, facture_taille, saisi_par, saisi_par_libelle)
                 VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8, $9::date, $10, $11, $12, $13, $14, $15, $16)`,
          [lotId, Number(e.id), Number(n[0].id), e.sorte, e.nom, e.d, v.dateRealisation, e.p, date, piece?.id ?? null, depot?.cle ?? null,
            piece?.nom ?? depot?.nom ?? 'facture', piece?.type ?? depot?.type ?? null, depot?.taille ?? null, auteur.id, auteur.libelle]);
        nouvelles.push({ libelle: libelleEntretien(e), date });
      }
      const fr = (d: string) => d.split('-').reverse().join('/');
      await q(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, 'location_entretien_realise', $2, $3, $4)`,
        [lotId, `entretien réalisé le ${fr(v.dateRealisation)} (justificatif « ${piece?.nom ?? depot?.nom ?? 'justificatif'} ») : ${nouvelles.map((x) => `${x.libelle} → prochaine date anniversaire ${fr(x.date)}`).join(' ; ')}`,
          auteur.id, auteur.libelle]);
      return nouvelles;
    });
    // 🔴🔴 (Arno, 03/12/2026) « La chaîne de relances d'une échéance s'arrête DÉFINITIVEMENT dès qu'un utilisateur valide la réception du justificatif » : un
    //    arrêt au journal des envois pour chaque destinataire du bien et chaque échéance couverte (jamais bloquant : le justificatif est enregistré)
    const personnes = (await lireSuiviEntretiens({ nonLus: false }).catch(() => ({ lignes: [] as LigneEntretien[] }))).lignes.filter((l) => l.lotId === lotId).map((l) => `${l.pour === 'proprietaire' ? 'p' : ''}${l.locataire.locataireId}`);
    await (await import('../suivis/reglagesSuivisRepo')).noterArretJustificatif('entretiens', { lotId, personnes: [...new Set(personnes)], echeances: couvertes, auteur });
    return { etat: 'ok', data: { realisations: issue.length, nouvellesDates: issue } };
  } catch (e) {
    if (e instanceof Refus) return { etat: 'refus', motif: e.message };
    throw e;
  }
}

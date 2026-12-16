import { query } from '../db/client';
import { SQL_AUJOURDHUI_PARIS } from '../temps/paris';
import { colonneExisteMemo } from './sondeLocation';
import { contexteAgDuLot, entreesAg } from './agCoproprieteRepo';
import { arretesDe } from './arreteComptesRepo';
import type { ArreteComptes } from './arreteComptes';
import { lireRestitutionsFaites, restitutionVingtDisponible, SQL_SANS_RESTITUTION_EN_COURS } from './restitutionVingtRepo';
import { agosOfficielles, datesManquantes, decompteDeLaLigne, echangesDeLaLigne, nombreAPreparer, nombreRetards, nombreSansDate, nombreUrgences, suiviVingtPourcent, type ContactsSortie, type CoproConcernee, type LigneVingtPourcent, type SuiviVingtLu } from './vingtPourcent';
import { contactsDesGroupes } from './contactsGroupesRepo';
import { messagesEnveloppeDesFils } from './mailVingtPourcentRepo';
import { etatEnveloppe, type MessageEnveloppe } from './enveloppeConversation';
import { comptesDesFils, mailsEnvoyesDesSorties, recusDesFils, recusNonLusDesFils } from './mailVingtPourcentRepo';
import { nonLusDesMessages } from '../gestion/lectureGmail';
import { depsNonLusCibles } from '../gestion/lectureGmailReel';
import { montantsDesSorties } from './montantVingtRepo';
import { biensLies, decomptesValides } from './complement/decompteRepo';
import { infosADemander, type InfosADemander } from './mailVingtPourcent';
import { datesAgoDuCadre } from './vingtDates';
import { biensGeresDesCoproprietes } from './vingtDatesRepo';
export type { LigneVingtPourcent, SuiviVingtLu } from './vingtPourcent';

/**
 * ══ 🔴🔴 LE SUIVI DES 20 % RETENUS — LA LECTURE (Arno, 23/11/2026). IMPUR (base), LECTURE SEULE. ═════════════════════════════════════════════════
 * Les locataires sortis avec 20 % retenus : les sorties validées (468, `retenue_20`) dont les occupations sont toujours sorties (une sortie annulée
 * depuis n'y figure plus). Pour chacune : la copropriété du bien (sinon son immeuble, « à rattacher »), ses AGO OFFICIELLES (jamais les dates
 * projetées enregistrées à la sortie — décision d'Arno du 23/11/2026) et sa date d'arrêté des comptes (512) ; le calcul est `suiviVingtPourcent`,
 * fait ici à chaque lecture : rien n'est stocké par locataire. Sans la 468 : aucune ligne.
 * 🔴 Arno (24/11/2026) — « Restitution faite » (513) : une sortie dont la restitution est EN COURS quitte la liste (et toute alerte) ; elle figure
 * dans `faites` (section repliée « Restitutions faites ») ; une annulation l'y remet. Sans la 513 : toutes les sorties avec retenue restent listées.
 */

export const vingtPourcentDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_location_sortie_validee', 'retenue_20');

/**
 * Les AGO d'UN bien pour le suivi des 20 % : sa copropriété (sinon son immeuble, sinon le bien), ses AGO OFFICIELLES datées — celles du SUIVI (AGO concernée,
 * catégories, dates limites) — et, à part, la dernière et la prochaine AGO du CADRE (🔴 Arno, 16/12/2026, réponse 4 : la règle de la fiche copropriété,
 * `datesAgoDuCadre`), lues sur le même historique. LECTURE SEULE.
 */
export interface AgoDuBienVingt { copro: CoproConcernee; officielles: string[]; cadre: { derniere: string | null; prochaine: string | null } }
export async function agoDuBienVingt(lotId: number, aujourdhui: string): Promise<AgoDuBienVingt> {
  const c = await contexteAgDuLot(lotId);
  const entrees = await entreesAg({ coproprieteId: c?.copropriete?.id ?? null, cle: c?.immeuble?.cle ?? null, lotId });
  // 🔴 Arno (23/11/2026) — un bien SANS copropriété figure aussi dans « Dates / copropriétés manquantes » (sous « Bien sans copropriété », compté dans la pastille)
  const copro: CoproConcernee = c !== null && c.copropriete !== null ? { cle: `copro-${c.copropriete.id}`, coproprieteId: c.copropriete.id, libelle: c.copropriete.libelle, immeuble: c.copropriete.cle, lotId }
    : c !== null && c.immeuble !== null ? { cle: `immeuble-${c.immeuble.cle}`, coproprieteId: null, libelle: c.immeuble.libelle, immeuble: c.immeuble.cle, lotId }
      : { cle: `lot-${lotId}`, coproprieteId: null, libelle: `Bien ${lotId}`, immeuble: null, lotId };
  // sans copropriété : les dates gardées AVEC UNE SORTIE ne comptent plus (Arno, 23/11/2026 : aucune date sur la sortie) ; celles de la fiche du bien, oui
  const retenues = c?.copropriete != null ? entrees : entrees.filter((e) => e.origine !== 'sortie');
  return { copro, officielles: agosOfficielles(retenues), cadre: datesAgoDuCadre(retenues, aujourdhui) };
}

export async function lireSuiviVingtPourcent(o: {
  /** 🔴 (Arno, 30/11/2026, 21h08) les mails reçus non lus de chaque ligne (l'enveloppe rouge) ; `false` : l'alerte du lundi, qui n'en a pas besoin */
  nonLus?: boolean } = {}): Promise<SuiviVingtLu> {
  const { rows: j } = await query<{ j: string }>(`SELECT ${SQL_AUJOURDHUI_PARIS}::text AS j`);
  const aujourdhui = j[0].j;
  if (!(await vingtPourcentDisponible())) return { aujourdhui, lignes: [], manquantes: [] };
  const avec513 = await restitutionVingtDisponible();
  // 🔴 (Arno, 25/11/2026) pour le mail au syndic : les numéros de lot (le bien et ses annexes rattachées), le bâtiment, l'étage ; colonne absente : non lu
  const avecNumLot = await colonneExisteMemo('gestion_annuaire_lot', 'num_lot_copro');
  const avecBatiment = await colonneExisteMemo('gestion_annuaire_lot', 'batiment');
  const avecEtage = await colonneExisteMemo('gestion_annuaire_lot', 'etage');
  const avecAnnexes = avecNumLot && await colonneExisteMemo('gestion_lot_annexe', 'annexe_id');
  const avecDetache = await colonneExisteMemo('gestion_annuaire_lot', 'annexe_detachee_le');
  const numAnnexe = "nullif(btrim(af.num_lot_copro::text), '')";
  const sqlAnnexes = avecAnnexes ? `(SELECT array_agg(${numAnnexe} ORDER BY ax.id) FILTER (WHERE ${numAnnexe} IS NOT NULL)
        FROM gestion_lot_annexe ax JOIN gestion_annuaire_lot af ON af.id = ax.annexe_id WHERE ax.parent_id = lo.id${avecDetache ? ' AND af.annexe_detachee_le IS NULL' : ''})` : 'NULL::text[]';
  type RangSortie = { id: string; lot_id: string; lot_cle: string | null; num_lot: string | null; num_annexes: string[] | null; batiment: string | null; etage: string | null; date_sortie: string; valide_le: string; logement: string | null; noms: string[] | null };
  const sqlSorties = (filtre: string): string =>
    `SELECT s.id::text, s.lot_id::text, lo.wippimmo_id::text AS lot_cle, ${avecNumLot ? "nullif(btrim(lo.num_lot_copro::text), '')" : 'NULL::text'} AS num_lot, ${sqlAnnexes} AS num_annexes,
            ${avecBatiment ? "nullif(btrim(lo.batiment), '')" : 'NULL::text'} AS batiment, ${avecEtage ? "nullif(btrim(lo.etage), '')" : 'NULL::text'} AS etage, s.date_sortie::text, (s.valide_le AT TIME ZONE 'Europe/Paris')::date::text AS valide_le,
            nullif(concat_ws(', ', lo.adresse, nullif(concat_ws(' ', lo.code_postal, lo.commune), '')), '') AS logement,
            (SELECT array_agg(l.nom ORDER BY l.nom_normalise) FROM gestion_annuaire_occupation o JOIN gestion_annuaire_locataire l ON l.id = o.locataire_id
              WHERE o.id = ANY(s.occupation_ids)) AS noms
       FROM gestion_location_sortie_validee s JOIN gestion_annuaire_lot lo ON lo.id = s.lot_id
      WHERE ${filtre}
      ORDER BY s.date_sortie DESC, s.id DESC`;
  const { rows } = await query<RangSortie>(sqlSorties(`s.retenue_20
        AND NOT EXISTS (SELECT 1 FROM gestion_annuaire_occupation o WHERE o.id = ANY(s.occupation_ids) AND o.sortie IS NULL)${avec513 ? `
        AND ${SQL_SANS_RESTITUTION_EN_COURS}` : ''}`));
  // 🔴🔴 (Arno, 25/11/2026, 22h51) « Restitutions faites » au même format que les autres catégories : la sortie de chaque restitution faite est lue comme
  //    une ligne (copropriété, AGO, exercice, coordonnées) — elle n'entre ni dans les catégories, ni dans « Dates / copropriétés manquantes »
  const faites = avec513 ? await lireRestitutionsFaites() : [];
  const { rows: rowsFaites } = faites.length === 0 ? { rows: [] as RangSortie[] }
    : await query<RangSortie>(sqlSorties('s.id = ANY($1::bigint[])'), [[...new Set(faites.map((f) => f.sortieId))]]);
  // une lecture des AG et du contexte par bien (peu de sorties avec retenue) ; les arrêtés en une requête
  const parLot = new Map<number, AgoDuBienVingt>();
  for (const lotId of new Set([...rows, ...rowsFaites].map((r) => Number(r.lot_id)))) parLot.set(lotId, await agoDuBienVingt(lotId, aujourdhui));
  const ids = [...new Set([...parLot.values()].map((x) => x.copro?.coproprieteId).filter((x): x is number => typeof x === 'number'))];
  const arretes = await arretesDe(ids);
  // 🔴 (Arno, 25/11/2026) le NOM de la copropriété (distinct de `libelle`, qui porte l'immeuble) : le mail au syndic ne le cite que s'il diffère de l'adresse
  const nomsCopro = new Map<number, string>();
  if (ids.length > 0 && await colonneExisteMemo('gestion_copropriete', 'nom')) {
    const { rows: n } = await query<{ id: string; nom: string | null }>(`SELECT id::text, nullif(btrim(nom), '') AS nom FROM gestion_copropriete WHERE id = ANY($1::bigint[])`, [ids]);
    for (const x of n) if (x.nom !== null) nomsCopro.set(Number(x.id), x.nom);
  }
  // 🔴🔴 (Arno, 15/12/2026, 15h29) « reprendre l'adresse de la copropriété » : son libellé (la voie), son code postal et sa commune — rien d'inventé
  const adressesCopro = new Map<number, string>();
  if (ids.length > 0) {
    const avecCommune = await colonneExisteMemo('gestion_copropriete', 'commune');
    const { rows: a } = await query<{ id: string; adresse: string | null }>(`SELECT id::text, nullif(concat_ws(', ', nullif(btrim(libelle), ''),
        ${avecCommune ? `nullif(concat_ws(' ', nullif(btrim(code_postal), ''), nullif(btrim(commune), '')), '')` : 'NULL'}), '') AS adresse
      FROM gestion_copropriete WHERE id = ANY($1::bigint[])`, [ids]);
    for (const x of a) if (x.adresse !== null) adressesCopro.set(Number(x.id), x.adresse);
  }
  const enLigne = (r: RangSortie): LigneVingtPourcent => {
    const p = parLot.get(Number(r.lot_id))!;
    const arrete = p.copro?.coproprieteId != null ? arretes.get(p.copro.coproprieteId) ?? null : null;
    return {
      sortieId: Number(r.id), lotId: Number(r.lot_id), lotCle: r.lot_cle, numLots: [...new Set([r.num_lot, ...(r.num_annexes ?? [])].filter((x): x is string => x !== null))],
      batiment: r.batiment, etage: r.etage, locataires: r.noms ?? [], logement: r.logement, dateSortie: r.date_sortie, valideLe: r.valide_le,
      copropriete: p.copro.coproprieteId === null ? null : { id: p.copro.coproprieteId, libelle: p.copro.libelle, aRattacher: false, nom: nomsCopro.get(p.copro.coproprieteId) ?? null,
        adresse: adressesCopro.get(p.copro.coproprieteId) ?? null },
      arrete, suivi: suiviVingtPourcent({ dateSortie: r.date_sortie, valideLe: r.valide_le, arrete, officielles: p.officielles, aujourdhui }),
      cleCopro: p.copro.cle, immeuble: p.copro.immeuble,
      // 🔴🔴 (Arno, 16/12/2026, 15h48) la dernière et la prochaine AGO du cadre, DÉDUITES de l'historique — 🔴🔴 (17h18, réponse 4) par la règle de la fiche
      //    copropriété (`datesAgoDuCadre`) : la même date partout
      derniereAgo: p.cadre.derniere, prochaineAgo: p.cadre.prochaine,
    };
  };
  const lignes: LigneVingtPourcent[] = rows.map(enLigne);
  // 🔴 (Arno, 16/12/2026, 15h48, point 4) le nombre de biens gérés de chaque copropriété, pour la fenêtre de modification d'une date ; lecture en échec : non dit
  const biens = await biensGeresDesCoproprietes(ids).catch(() => null);
  if (biens !== null) for (const l of lignes) if (l.copropriete?.id != null) l.biensGeres = biens.get(l.copropriete.id) ?? 0;
  const lignesFaites = new Map(rowsFaites.map((r) => [Number(r.id), enLigne(r)]));
  // 🔴 (Arno, 24/11/2026, 23h53) les coordonnées des locataires et des propriétaires, au strict minimum (écran interne, rien n'est envoyé)
  const contacts = await contactsDesSorties([...rows, ...rowsFaites].map((r) => ({ sortieId: Number(r.id), lotId: Number(r.lot_id) }))).catch(() => new Map<number, ContactsSortie>());
  for (const l of [...lignes, ...lignesFaites.values()]) { const c = contacts.get(l.sortieId); if (c !== undefined) l.contacts = c; }
  // 🔴 (Arno, 25/11/2026, 22h06) le syndic en cours de la copropriété (mail au partenaire de la restitution)
  const syndics = await syndicsDesCoproprietes([...new Set(lignes.flatMap((l) => (l.copropriete?.id != null ? [l.copropriete.id] : [])))]).catch(() => null);
  if (syndics !== null) for (const l of lignes) l.syndic = l.copropriete?.id != null ? syndics.get(l.copropriete.id) ?? null : null;
  // 🔴 (Arno, 25/11/2026) « x mail(s) envoyé(s) depuis cette page » — 🔴🔴 et les échanges suivent la SORTIE jusque dans « Restitutions faites »
  const mails = await mailsEnvoyesDesSorties([...lignes.map((l) => l.sortieId), ...faites.map((f) => f.sortieId)]).catch(() => new Map<number, NonNullable<LigneVingtPourcent['mails']>>());
  for (const l of lignes) { const m = mails.get(l.sortieId); if (m !== undefined && m.length > 0) l.mails = m; }
  // 🔴🔴 (Arno, 25/11/2026) la conversation de chaque ligne : ses fils (réponses comprises) et le nombre de mails échangés (envoyés + reçus)
  const fils = [...new Set([...mails.values()].flat().map((m) => m.filId).filter((f): f is number => typeof f === 'number' && f > 0))];
  const comptes = await comptesDesFils(fils).catch(() => new Map<number, { nombre: number; dernierLe: string | null }>());
  /* 🔴🔴 Arno (30/11/2026, 21h08) — les mails REÇUS non lus des fils de chaque ligne : le lu / non lu UNIQUE de la boîte (le libellé UNREAD de Gmail, le
     même que le gras de la messagerie générale et les « New » des événements) ; connexion absente ou lecture en échec : `null`, aucune enveloppe. */
  /* 🔴🔴 (Arno, 30/11/2026, après 21h08) « calculé à partir des seules conversations des lignes affichées […] et non à partir de la liste globale des non
     lus. Il ne doit dépendre d'aucun plafond » : les REÇUS de ces fils, leur état demandé à Gmail en UN envoi groupé (`nonLusDesMessages`) ; Gmail muet :
     `null`, aucune enveloppe. */
  const recus = o.nonLus === false || fils.length === 0 ? [] : await recusDesFils(fils).catch(() => null);
  const lus = recus === null ? null : recus.length === 0 ? new Set<number>() : await nonLusDesMessages(depsNonLusCibles(), recus).catch(() => null);
  const recusNonLus = o.nonLus === false || lus === null ? null : await recusNonLusDesFils(fils, lus).catch(() => null);
  const avecNonLus = (e: NonNullable<LigneVingtPourcent['echanges']>): NonNullable<LigneVingtPourcent['echanges']> =>
    (recusNonLus === null ? e : { ...e, nonLus: e.fils.reduce((n, f) => n + (recusNonLus.get(f) ?? 0), 0) });
  for (const l of lignes) { const e = echangesDeLaLigne(l.mails ?? [], comptes); if (e !== null) l.echanges = avecNonLus(e); }
  // 🔴🔴 (Arno, 03/12/2026) l'enveloppe de conversation de chaque ligne (et de chaque restitution faite)
  const messagesEnv = await messagesEnveloppeDesFils(fils).catch(() => new Map<number, MessageEnveloppe[]>());
  const enveloppeDe = (siens: readonly { filId?: number | null }[]) => etatEnveloppe([...new Set(siens.map((m) => m.filId).filter((f): f is number => typeof f === 'number' && f > 0))]
    .flatMap((f) => messagesEnv.get(f) ?? []), siens.filter((m) => m.filId == null).length);
  for (const l of lignes) { const e = enveloppeDe(l.mails ?? []); if (e !== null) l.enveloppe = e; }
  // 🔴 (Arno, 25/11/2026, 22h06) le montant des 20 % retenus suit la sortie : lignes et « Restitutions faites »
  const montants = await montantsDesSorties([...lignes.map((l) => l.sortieId), ...faites.map((f) => f.sortieId)]).catch(() => new Map<number, LigneVingtPourcent['montantVingt']>());
  for (const l of lignes) if (montants.has(l.sortieId)) l.montantVingt = montants.get(l.sortieId) ?? null;
  for (const f of faites) if (montants.has(f.sortieId)) f.montantVingt = montants.get(f.sortieId) ?? null;
  for (const f of faites) {
    // 🔴🔴 (Arno, 25/11/2026, 22h51) la ligne de sa sortie (copropriété, AGO, exercice, coordonnées) ; absente si la sortie n'est plus lue
    const l = lignesFaites.get(f.sortieId);
    if (l !== undefined) f.ligne = l;
    const m = mails.get(f.sortieId);
    if (m !== undefined && m.length > 0) f.mails = m;
    const e = echangesDeLaLigne(f.mails ?? [], comptes);
    if (e !== null) f.echanges = avecNonLus(e);
    const env = enveloppeDe(f.mails ?? []);
    if (env !== null) f.enveloppe = env;
  }
  // 🔴🔴 (Arno, 14/12/2026, décision (A)) le DÉCOMPTE DE CHARGES reçu du propriétaire et validé : même bien (annexes comprises), même exercice — lu ici,
  //    sans table ; jamais bloquant (lecture en échec : aucune capsule)
  const lies = await biensLies([...new Set(lignes.map((l) => l.lotId))]).catch(() => null);
  if (lies !== null) {
    const decomptes = await decomptesValides([...new Set([...lies.values()].flatMap((x) => [...x]))]).catch(() => null);
    if (decomptes !== null) for (const l of lignes) l.decompte = decompteDeLaLigne(l, lies.get(l.lotId) ?? new Set([l.lotId]), decomptes);
  }
  const manquantes = datesManquantes(lignes.flatMap((l) => {
    const p = parLot.get(l.lotId)!;
    return [{ copro: p.copro, arrete: l.arrete, officielles: p.officielles, locataires: l.locataires }];
  }));
  return { aujourdhui, lignes, manquantes, restitutionDisponible: avec513, faites };
}

/**
 * 🔴🔴 Arno (24/11/2026, 23h53) — « voir toutes les coordonnées des locataires et des propriétaires réduites au strict minimum : nom, prénom, e-mail,
 * téléphone ». Par sortie : ses locataires (les occupations de la sortie) et les propriétaires du bien (le titulaire et l'indivision en cours) ; pour
 * chacun le PREMIER e-mail et le PREMIER téléphone encore valables (dans l'ordre de la fiche). LECTURE SEULE ; l'écran est interne.
 */
export { nomDeFamille } from './contactsGroupesRepo';

/** 🔴 (Arno, 25/11/2026, 22h06) le syndic EN COURS de chaque copropriété (nom du cabinet). LECTURE SEULE. */
async function syndicsDesCoproprietes(ids: readonly number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (ids.length === 0) return out;
  const { rows } = await query<{ copro: string; nom: string }>(
    `SELECT DISTINCT ON (cs.copropriete_id) cs.copropriete_id::text AS copro, sy.nom FROM gestion_copropriete_syndic cs JOIN gestion_syndic sy ON sy.id = cs.syndic_id
      WHERE cs.copropriete_id = ANY($1::bigint[]) AND cs.fin IS NULL AND sy.supprime_le IS NULL ORDER BY cs.copropriete_id, cs.debut DESC NULLS LAST, cs.id DESC`, [[...ids]]);
  for (const r of rows) out.set(Number(r.copro), r.nom);
  return out;
}

async function contactsDesSorties(sorties: readonly { sortieId: number; lotId: number }[]): Promise<Map<number, ContactsSortie>> {
  if (sorties.length === 0) return new Map();
  const { rows: liens } = await query<{ sortie: string; loc: string }>(
    `SELECT s.id::text AS sortie, o.locataire_id::text AS loc
       FROM gestion_location_sortie_validee s JOIN gestion_annuaire_occupation o ON o.id = ANY(s.occupation_ids)
      WHERE s.id = ANY($1::bigint[])`, [sorties.map((x) => x.sortieId)]);
  return contactsDesGroupes(sorties.map((x) => ({ cle: x.sortieId, lotId: x.lotId,
    locataireIds: liens.filter((r) => Number(r.sortie) === x.sortieId).map((r) => Number(r.loc)) })));
}


/**
 * ══ 🔴🔴 Arno (30/11/2026, 16h39) — CE QUI MANQUE À UNE SORTIE, LU À L'INSTANT (aperçu d'un modèle ET envoi) ══════════════════════════════════════
 * « Le calcul se fait côté serveur, au moment de l'aperçu ET de nouveau au moment de l'envoi, pour qu'une date saisie entre-temps ne soit jamais
 * redemandée. » Les MÊMES lectures et la MÊME règle que l'écran (`lireSuiviVingtPourcent` : AGO de la copropriété — sans copropriété, celles de la fiche
 * du bien —, date d'arrêté, `suiviVingtPourcent`), pour la seule sortie ; puis `infosADemander`. `null` : sortie introuvable. LECTURE SEULE.
 */
export async function infosADemanderDeLaSortie(sortieId: number): Promise<InfosADemander | null> {
  if (!(await vingtPourcentDisponible())) return null;
  const { rows: j } = await query<{ j: string }>(`SELECT ${SQL_AUJOURDHUI_PARIS}::text AS j`);
  const { rows } = await query<{ lot_id: string; date_sortie: string; valide_le: string }>(
    `SELECT s.lot_id::text, s.date_sortie::text, (s.valide_le AT TIME ZONE 'Europe/Paris')::date::text AS valide_le FROM gestion_location_sortie_validee s WHERE s.id = $1`, [sortieId]);
  const r = rows[0];
  if (r === undefined) return null;
  const lotId = Number(r.lot_id);
  const c = await contexteAgDuLot(lotId);
  const entrees = await entreesAg({ coproprieteId: c?.copropriete?.id ?? null, cle: c?.immeuble?.cle ?? null, lotId });
  const officielles = agosOfficielles(c?.copropriete != null ? entrees : entrees.filter((e) => e.origine !== 'sortie'));
  const coproId = c?.copropriete?.id ?? null;
  const arrete = coproId === null ? null : (await arretesDe([coproId])).get(coproId) ?? null;
  const suivi = suiviVingtPourcent({ dateSortie: r.date_sortie, valideLe: r.valide_le, arrete, officielles, aujourdhui: j[0].j });
  return infosADemander({ arrete, suivi });
}

/**
 * 🔴 (Arno, 05/12/2026, audit de la lenteur) LES PASTILLES du raccourci « 20 % à restituer » (accueil Location, colonne de la Gestion) : les mêmes compteurs que
 * l'écran, calculés ICI sur la même lecture — SANS la lecture Gmail des mails non lus (l'enveloppe rouge de chaque ligne), qui n'entre dans aucun compteur et
 * coûtait 0,5 à 0,9 s à chaque ouverture de l'accueil. LECTURE SEULE.
 */
export interface PastillesVingt { copros: number; urgences: number; retards: number; aPreparer: number }
export async function pastillesVingt(): Promise<PastillesVingt> {
  const lu = await lireSuiviVingtPourcent({ nonLus: false });
  return { copros: nombreSansDate(lu), urgences: nombreUrgences(lu), retards: nombreRetards(lu), aPreparer: nombreAPreparer(lu) };
}

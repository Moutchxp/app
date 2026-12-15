/**
 * ══ 🔴🔴 LES PIÈCES JOINTES DU « COMPLÉMENT PROPRIÉTAIRE » — LE DÉPÔT (Arno, 14/12/2026). IMPUR (base, stockage, Drive). ═══════════════════════════════
 *
 * ARNO : « Ces pièces jointes doivent être classées d'office dans le cloud, à leur place respective et à leur année respective. »
 *
 *   · LIRE les pièces d'une demande (le fichier est sur le stockage objet ; la base n'en garde que la clé) et leur dernier état de rangement ;
 *   · ÉCRIRE la date d'un ENTRETIEN validée, par le MODULE ENTRETIENS, comme à la main : avec son attestation → « Facture reçue » (l'entretien passe
 *     « À jour », sa prochaine date se calcule) ; sans → le dernier entretien déclaré (seulement s'il n'a pas encore de date — le module l'exige) ;
 *   · RANGER, À LA VALIDATION par un collaborateur (jamais à la réception), chaque pièce de l'information validée dans le Drive du bien, à sa place et à
 *     l'année de la pièce (`pieces.cibleSousLeBien`, ou le dossier du BAIL en cours pour un entretien d'un bien loué), sous un nom clair, un suffixe si le
 *     nom est déjà pris (jamais d'écrasement) — par le moteur commun des suivis (`niveauxSousDossier`, `deposerCopieDansDossier`) : ses DEUX garde-fous
 *     « Documents clients scannés » avant chaque création et avant le dépôt ;
 *   · le JUSTIFICATIF du suivi annuel (PNO, taxe foncière de l'année en cours), comme « Justificatif reçu » à la main : pas de double saisie ;
 *   · REFUSER une valeur : ses pièces sont marquées « refusées », jamais rangées.
 * 🔴 RECETTE : le Drive est intercepté (aucune écriture ne part) — le chemin exact et le nom de chaque pièce sont déposés dans la boîte de recette
 * (/admin/recette), et l'issue (refusée par l'interception) est gardée. Tout est journalisé, EN AJOUT SEUL (559) : rien ne se réécrit.
 */
import 'server-only';
import { hostname } from 'node:os';
import { query } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';
import { etatRecette } from '../../recette/modeEtat';
import { colonneExisteMemo } from '../sondeLocation';
import { DEPS_PAR_DEFAUT, jetonOk, type DepsBrancheBail } from '../brancheBailDriveRepo';
import { deposerCopieDansDossier, dossierEntretien, niveauxSousDossier, teteDrive, type IssueDossier } from '../driveEntretienRepo';
import { PIECE_MAX_OCTETS as PIECE_MAX_MODULE } from '../validationSortie';
import { PERIODICITE_DEFAUT, type SorteEntretien } from '../entretien';
import { anneePiece, CLE_PIECE_DECOMPTE, CLE_PIECE_TAXE, cibleSousLeBien, lireCleEntretien, nomEntretien, nomLibre, nomRangement, sortePiece, type TypePiece } from './pieces';
import { arreteDuLot } from './clotureComptesRepo';
import { ecartsEnBase } from './ecartAgoRepo';
import { journaliser } from './demandeRepo';

export type EtatPiece = 'a_ranger' | 'rangee' | 'echec' | 'refusee';
export interface PieceLue {
  id: number; demandeId: number; reponseId: number; cle: string; nom: string; type: TypePiece; taille: number; cleStockage: string; recuLe: string;
  /** le dernier état de son rangement (« à ranger » : aucun encore) */ etat: EtatPiece;
  chemin: string | null; nomDrive: string | null; lien: string | null; motif: string | null; le: string | null;
  /** 🔴🔴 (Arno, 15/12/2026, après-midi) le décompte : son DERNIER envoi à Addoc (566) ; `null` : jamais envoyé */
  addoc?: { etat: 'envoye' | 'echec'; le: string; motif: string | null; automatique: boolean } | null;
}
export interface IssueRangement { pieceId: number; cle: string; etat: 'rangee' | 'echec'; chemin: string | null; nomDrive: string | null; lien: string | null; motif: string | null }

/** Les pièces jointes sont-elles en base (la 559) ? */
export const piecesEnBase = (): Promise<boolean> => colonneExisteMemo('location_complement_piece', 'cle_stockage');

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : typeof v === 'string' ? v : '');
/** Les pièces de ces demandes, avec le dernier état de leur rangement (la plus ancienne d'abord). LECTURE SEULE ; [] sans la 559. */
export async function piecesDesDemandes(ids: readonly number[]): Promise<PieceLue[]> {
  if (ids.length === 0 || !(await piecesEnBase())) return [];
  const { rows } = await query<Record<string, unknown>>(`SELECT p.id::text AS id, p.demande_id::text AS demande_id, p.reponse_id::text AS reponse_id, p.cle, p.nom, p.type_mime,
      p.taille, p.cle_stockage, p.recu_le, r.etat, r.chemin, r.nom_drive, r.lien, r.motif, r.le
    FROM location_complement_piece p
    LEFT JOIN LATERAL (SELECT etat, chemin, nom_drive, lien, motif, le FROM location_complement_piece_rangement x WHERE x.piece_id = p.id ORDER BY x.le DESC, x.id DESC LIMIT 1) r ON true
    WHERE p.demande_id = ANY($1::bigint[]) ORDER BY p.id LIMIT 500`, [ids]);
  const pieces: PieceLue[] = rows.map((r) => ({ id: Number(r.id), demandeId: Number(r.demande_id), reponseId: Number(r.reponse_id), cle: String(r.cle), nom: String(r.nom), type: r.type_mime as TypePiece,
    taille: Number(r.taille), cleStockage: String(r.cle_stockage), recuLe: iso(r.recu_le), etat: (r.etat as EtatPiece | null) ?? 'a_ranger',
    chemin: (r.chemin as string | null) ?? null, nomDrive: (r.nom_drive as string | null) ?? null, lien: (r.lien as string | null) ?? null, motif: (r.motif as string | null) ?? null,
    le: r.le === null || r.le === undefined ? null : iso(r.le) }));
  // 🔴🔴 (Arno, 15/12/2026, après-midi) « Envoyé à Addoc le … » — le dernier envoi de chaque fichier du décompte (566)
  const decomptes = pieces.filter((x) => x.cle === CLE_PIECE_DECOMPTE).map((x) => x.id);
  if (decomptes.length > 0 && await colonneExisteMemo('location_complement_piece_addoc', 'piece_id').catch(() => false)) {
    const { rows: ad } = await query<{ piece_id: string; etat: string; le: unknown; motif: string | null; automatique: boolean }>(`SELECT DISTINCT ON (piece_id) piece_id::text AS piece_id,
        etat, le, motif, automatique FROM location_complement_piece_addoc WHERE piece_id = ANY($1::bigint[]) ORDER BY piece_id, le DESC, id DESC`, [decomptes]);
    for (const x of pieces) {
      if (x.cle !== CLE_PIECE_DECOMPTE) continue;
      const a = (ad ?? []).find((y) => Number(y.piece_id) === x.id);
      x.addoc = a === undefined ? null : { etat: a.etat === 'envoye' ? 'envoye' : 'echec', le: iso(a.le), motif: a.motif ?? null, automatique: a.automatique === true };
    }
  }
  return pieces;
}

/** Les octets d'une pièce (pour la regarder, la verser au module, la ranger) — `null` : inconnue, ou le stockage ne répond pas. */
export async function octetsPiece(cleStockage: string): Promise<Uint8Array | null> {
  try { return new Uint8Array(await (await import('../../stockage')).recuperer(cleStockage)); } catch { return null; }
}

async function noterRangement(pieceId: number, r: { etat: 'rangee' | 'echec' | 'refusee'; chemin?: string | null; nomDrive?: string | null; lien?: string | null; motif?: string | null }, auteur: Auteur): Promise<void> {
  await query(`INSERT INTO location_complement_piece_rangement (piece_id, etat, chemin, nom_drive, lien, motif, auteur_id, auteur_libelle) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [pieceId, r.etat, r.chemin?.slice(0, 500) ?? null, r.nomDrive?.slice(0, 250) ?? null, r.lien?.slice(0, 500) ?? null, r.motif?.slice(0, 500) ?? null, auteur.id, auteur.libelle.trim() || 'Collaborateur']);
}

/* ══ L'ENTRETIEN : LA DATE VALIDÉE, ÉCRITE PAR LE MODULE ENTRETIENS ═══════════════════════════════════════════════════════════════════════════════════ */

interface EntretienEnCours { id: number; sorte: SorteEntretien; nom: string | null; dateAnniversaire: string | null; periodicite: number | null }
/**
 * L'entretien EN COURS d'une clé : le module remplace sa ligne à chaque geste (retirée, puis une nouvelle) — l'entretien de la demande est retrouvé par
 * sa lignée (même bien, même sorte, même nom). `null` : il n'est plus en cours sur ce bien.
 */
async function entretienEnCours(lotId: number, cle: string): Promise<EntretienEnCours | null> {
  const k = lireCleEntretien(cle);
  if (k === null) return null;
  const { rows: o } = await query<{ sorte: SorteEntretien; nom: string | null }>('SELECT sorte, nom FROM gestion_lot_entretien WHERE id = $1 AND lot_id = $2', [k.entretienId, lotId]);
  if (o[0] === undefined) return null;
  const { rows } = await query<{ id: string; sorte: SorteEntretien; nom: string | null; d: string | null; p: number | null }>(
    `SELECT id::text, sorte, nom, date_anniversaire::text AS d, periodicite_mois AS p FROM gestion_lot_entretien
      WHERE lot_id = $1 AND sorte = $2 AND nom IS NOT DISTINCT FROM $3 AND retire_le IS NULL ORDER BY id DESC LIMIT 1`, [lotId, o[0].sorte, o[0].nom]);
  const r = rows[0];
  return r === undefined ? null : { id: Number(r.id), sorte: r.sorte, nom: r.nom, dateAnniversaire: r.d, periodicite: r.p };
}

/**
 * 🔴🔴 LA DATE DU DERNIER ENTRETIEN, VALIDÉE (Arno : « comme une saisie manuelle — mêmes champs, mêmes pastilles, pas de double saisie ») :
 *   · une attestation jointe (10 Mo au plus : la limite du module) → « Facture reçue » du module Entretiens (réalisation, « À jour », prochaine date) ;
 *   · sans attestation, l'entretien SANS date → le dernier entretien déclaré (la date anniversaire s'en déduit) ;
 *   · sans attestation, l'entretien a déjà sa date → refusé (le module exige un justificatif) : la raison est dite, rien n'est écrit.
 * Rend `null` (écrite) ou le motif.
 */
export async function ecrireEntretienValide(d: { id: number; lot_id: number | null }, cle: string, date: string, auteur: Auteur): Promise<string | null> {
  if (d.lot_id === null) return 'Cette demande ne vise aucun bien.';
  const lotId = d.lot_id;
  const e = await entretienEnCours(lotId, cle);
  if (e === null) return 'Cet entretien n’est plus en cours sur ce bien (module Entretiens) : rien n’est écrit.';
  const pieces = (await piecesDesDemandes([d.id])).filter((p) => p.cle === cle && p.etat !== 'refusee');
  if (pieces.length > 0) {
    const p = pieces.find((x) => x.taille <= PIECE_MAX_MODULE);
    if (p === undefined) return 'L’attestation dépasse 10 Mo : le module Entretiens ne la prend pas. Enregistrez la réalisation depuis l’écran Entretiens avec une version plus légère.';
    const octets = await octetsPiece(p.cleStockage);
    if (octets === null) return 'L’attestation n’a pas pu être relue sur le stockage : réessayez.';
    const { enregistrerFactureRecue } = await import('../suiviEntretienRepo');
    const r = await enregistrerFactureRecue(lotId, { dateRealisation: date, entretienIds: [e.id] }, { nom: p.nom, typeMime: p.type, octets: Buffer.from(octets) }, auteur);
    return r.etat === 'ok' ? null : r.motif;
  }
  if (e.dateAnniversaire !== null) {
    return `Sans attestation, la date d’un entretien déjà daté ne s’enregistre pas dans le module Entretiens (le justificatif y est obligatoire) : demandez l’attestation, ou refusez la valeur.`;
  }
  const { poserDateAnniversaireManquante } = await import('../entretienAnnexeRepo');
  const r = await poserDateAnniversaireManquante(lotId, e.id, { sorteDate: 'dernier', dateDernierEntretien: date, periodicite: e.periodicite ?? PERIODICITE_DEFAUT }, auteur);
  return r.ok ? null : r.motif;
}

/* ══ LE RANGEMENT DANS LE DRIVE, À LA VALIDATION ══════════════════════════════════════════════════════════════════════════════════════════════════════ */

export interface DepsRangement {
  drive: DepsBrancheBail;
  octets: (cleStockage: string) => Promise<Uint8Array | null>;
  /** les noms déjà présents dans le dossier (le suffixe : jamais d'écrasement) */
  nomsDansDossier: (driveId: string) => Promise<Set<string>>;
  /** 🔴 RECETTE : le chemin exact et le nom de chaque pièce, dans la boîte de recette */
  noterRecette: (o: { chemin: string; nom: string; piece: PieceLue; lotId: number }) => void;
  recette: () => boolean;
}
const DEPS_RANGEMENT: DepsRangement = {
  drive: DEPS_PAR_DEFAUT,
  octets: octetsPiece,
  nomsDansDossier: async (driveId) => {
    const jeton = await jetonOk(DEPS_PAR_DEFAUT);
    if (typeof jeton !== 'string') return new Set();
    const { listerContenu } = await import('../../gestion/drive');
    const r = await listerContenu(jeton, { parentId: driveId }, { fetch: DEPS_PAR_DEFAUT.fetch }).catch(() => null);
    return new Set(r !== null && r.ok ? r.valeur.fichiers.map((f) => f.nom) : []);
  },
  noterRecette: ({ chemin, nom, piece, lotId }) => {
    void import('../../recette/boite').then(({ deposerDansBoite }) => deposerDansBoite({ canal: 'drive', issue: 'intercepte', objet: `Rangement prévu : ${chemin}`, pieces: [nom],
      apercu: `Pièce du complément propriétaire n° ${piece.id} (demande ${piece.demandeId}, bien ${lotId}) : « ${piece.nom} » → ${chemin} › ${nom}`, requete: null }))
      .catch(() => undefined);
  },
  recette: () => etatRecette(process.env, hostname()).actif,
};

/** Les valeurs reçues d'une demande, normalisées (la date d'une information, le montant et l'année de l'avis). */
async function valeursDe(demandeId: number): Promise<Record<string, unknown>> {
  const { rows } = await query<{ cle: string; v: unknown }>('SELECT cle, valeur_proposee AS v FROM location_complement_champ WHERE demande_id = $1', [demandeId]);
  const valeurs: Record<string, unknown> = Object.fromEntries(rows.map((r) => [r.cle, r.v]));
  // 🔴🔴 (Arno, 15/12/2026) un écart de date d'AGO IGNORÉ (565) : la date ENREGISTRÉE est celle de l'information (son année, son nom de fichier)
  if (await ecartsEnBase().catch(() => false)) {
    const { rows: ig } = await query<{ cle: string; e: string }>(`SELECT cle, ecart_enregistree::text AS e FROM location_complement_champ
      WHERE demande_id = $1 AND ecart_decision = 'ignoree' AND ecart_enregistree IS NOT NULL`, [demandeId]);
    for (const x of ig ?? []) valeurs[x.cle] = x.e;
  }
  return valeurs;
}

/** Le dossier cible d'une pièce : sous le dossier du bien, ou (un entretien d'un bien loué) sous le dossier du bail en cours. */
async function dossierCible(lotId: number, cle: string, annee: number, auteur: Auteur, deps: DepsRangement): Promise<IssueDossier> {
  const sorte = sortePiece(cle)!;
  let entretien: { sorte: SorteEntretien; nom: string | null } | null = null;
  if (sorte === 'entretien') {
    const e = await entretienEnCours(lotId, cle);
    const k = lireCleEntretien(cle)!;
    entretien = e === null ? { sorte: k.sorte, nom: k.nom } : { sorte: e.sorte, nom: e.nom };
    // le bien est LOUÉ : le dossier « 6 Entretien » du bail en cours (l'arborescence du 19/10, comme le module Entretiens)
    const { rows } = await query<{ loc: string }>(`SELECT o.locataire_id::text AS loc FROM gestion_annuaire_occupation o
      WHERE o.lot_id = $1 AND o.sortie IS NULL AND o.absent_le IS NULL ORDER BY o.entree DESC NULLS LAST, o.id DESC LIMIT 1`, [lotId]);
    if (rows[0] !== undefined && e !== null) {
      const r = await dossierEntretien({ lotId, locataireId: Number(rows[0].loc), entretienId: e.id, annee, auteur: auteur.libelle }, deps.drive);
      return r.ok ? { ...r, chemin: `6 Locataires › Bail en cours › ${r.chemin}` } : r;
    }
  }
  const c = cibleSousLeBien(lotId, sorte, annee, entretien);
  const { rows: n5 } = await query<{ drive_id: string }>('SELECT drive_id FROM gestion_drive_noeud WHERE cle = $1 ORDER BY id LIMIT 1', [`b:${lotId}`]);
  if (n5[0] === undefined) return { ok: false, motif: `Le dossier Drive de ce bien n’est pas dans l’arborescence : rien n’est créé (rangement prévu : « ${c.chemin} »).` };
  const tete = await teteDrive(n5[0].drive_id);
  if (tete === undefined) return { ok: false, motif: `Le dossier du bien n’est pas enregistré dans l’arborescence : rien n’est créé (rangement prévu : « ${c.chemin} »).` };
  return niveauxSousDossier({ departId: n5[0].drive_id, tete, bailId: null, niveaux: c.niveaux, chemin: c.chemin, auteur: auteur.libelle }, deps.drive);
}

/** Le chemin PRÉVU d'une pièce (sans Drive) : pour la boîte de recette et le motif d'un échec. */
async function cheminPrevu(lotId: number, cle: string, annee: number): Promise<string> {
  const sorte = sortePiece(cle)!;
  if (sorte !== 'entretien') return cibleSousLeBien(lotId, sorte, annee).chemin;
  const k = lireCleEntretien(cle)!;
  const { rows } = await query<{ loc: string }>(`SELECT o.locataire_id::text AS loc FROM gestion_annuaire_occupation o
    WHERE o.lot_id = $1 AND o.sortie IS NULL AND o.absent_le IS NULL LIMIT 1`, [lotId]).catch(() => ({ rows: [] as { loc: string }[] }));
  return rows.length > 0 ? `6 Locataires › Bail en cours › 6 Entretien › ${nomEntretien(k)} › ${annee}` : cibleSousLeBien(lotId, 'entretien', annee, k).chemin;
}

/**
 * 🔴🔴 RANGER les pièces des informations VALIDÉES d'une demande (`cles` : celles qui viennent d'être validées — la paire de la taxe foncière range l'avis
 * porté par le montant). Chaque pièce encore à ranger (ou en échec : on réessaie) : sa place, son année, son nom, son suffixe, son dépôt — une issue par
 * pièce, journalisée (559), jamais d'exception. Rien n'est rangé d'une valeur refusée.
 */
export async function rangerPiecesValidees(demandeId: number, cles: readonly string[], auteur: Auteur, deps: DepsRangement = DEPS_RANGEMENT): Promise<IssueRangement[]> {
  if (!(await piecesEnBase())) return [];
  const pieces = (await piecesDesDemandes([demandeId])).filter((p) => cles.includes(p.cle) && (p.etat === 'a_ranger' || p.etat === 'echec'));
  if (pieces.length === 0) return [];
  const { rows: dm } = await query<{ lot: string | null; adresse: string | null }>('SELECT lot_id::text AS lot, public_adresse AS adresse FROM location_complement_demande WHERE id = $1', [demandeId]);
  const lotId = dm[0]?.lot === null || dm[0]?.lot === undefined ? null : Number(dm[0].lot);
  const issues: IssueRangement[] = [];
  const echec = async (p: PieceLue, motif: string, chemin: string | null, nomDrive: string | null): Promise<void> => {
    await noterRangement(p.id, { etat: 'echec', chemin, nomDrive, motif }, auteur);
    issues.push({ pieceId: p.id, cle: p.cle, etat: 'echec', chemin, nomDrive, lien: null, motif });
  };
  if (lotId === null) { for (const p of pieces) await echec(p, 'Cette demande ne vise aucun bien : la pièce ne se range pas.', null, null); return issues; }
  const valeurs = await valeursDe(demandeId);
  // 🔴🔴 (Arno, 15/12/2026) l'année du DÉCOMPTE (son exercice) se déduit de la date de l'AGO et de la date de clôture des comptes de la COPROPRIÉTÉ
  const arrete = pieces.some((p) => p.cle === CLE_PIECE_DECOMPTE) ? await arreteDuLot(lotId).catch(() => null) : null;
  const pris = new Map<string, Set<string>>();
  for (const p of pieces) {
    try {
      const annee = anneePiece(p.cle, valeurs, { arrete });
      if (annee === null) { await echec(p, 'L’année de la pièce est inconnue (l’information n’a pas de date) : rien n’est rangé.', null, null); continue; }
      const nom = nomRangement({ cle: p.cle, adresse: dm[0]?.adresse ?? null, annee, dateInformation: p.cle === CLE_PIECE_TAXE ? null : (typeof valeurs[p.cle] === 'string' ? valeurs[p.cle] as string : null),
        recuLe: p.recuLe, type: p.type });
      const prevu = await cheminPrevu(lotId, p.cle, annee);
      // 🔴 RECETTE : le Drive est intercepté — le chemin EXACT et le nom, dans la boîte de recette (/admin/recette), avant la tentative
      if (deps.recette()) deps.noterRecette({ chemin: prevu, nom, piece: p, lotId });
      const dossier = await dossierCible(lotId, p.cle, annee, auteur, deps).catch((e: unknown) => ({ ok: false as const, motif: (e as Error)?.message ?? 'Drive indisponible.' }));
      if (!dossier.ok) { await echec(p, dossier.motif, prevu, nom); continue; }
      // 🔴 JAMAIS D'ÉCRASEMENT : un nom déjà pris (dans le dossier, ou par une autre pièce de ce rangement) reçoit un suffixe
      const noms = pris.get(dossier.driveId) ?? await deps.nomsDansDossier(dossier.driveId).catch(() => new Set<string>());
      const libre = nomLibre(nom, noms);
      noms.add(libre); pris.set(dossier.driveId, noms);
      const octets = await deps.octets(p.cleStockage);
      if (octets === null) { await echec(p, 'La pièce n’a pas pu être relue sur le stockage : réessayez.', dossier.chemin, libre); continue; }
      const d = await deposerCopieDansDossier({ driveId: dossier.driveId, chemin: dossier.chemin, fichier: { nom: libre, typeMime: p.type, octets: Buffer.from(octets) }, auteur }, deps.drive);
      if (d === null || d.etat === 'echec') { await echec(p, d?.motif ?? 'Dépôt impossible.', dossier.chemin, libre); continue; }
      await noterRangement(p.id, { etat: 'rangee', chemin: dossier.chemin, nomDrive: libre, lien: d.lien ?? null }, auteur);
      issues.push({ pieceId: p.id, cle: p.cle, etat: 'rangee', chemin: dossier.chemin, nomDrive: libre, lien: d.lien ?? null, motif: null });
    } catch (e) {
      await echec(p, (e as Error)?.message?.slice(0, 300) || 'Rangement impossible.', null, null).catch(() => undefined);
    }
  }
  await journaliser((s, x) => query(s, x), { demandeId, evenement: 'pieces_rangees', resultat: issues.every((i) => i.etat === 'rangee') ? 'ok' : 'echec', auteur,
    detail: { pieces: issues.map((i) => ({ id: i.pieceId, cle: i.cle, etat: i.etat, chemin: i.chemin, nom: i.nomDrive })) } }).catch(() => undefined);
  // 🔴 PAS DE DOUBLE SAISIE : la PNO, la taxe foncière de l'année en cours — « Justificatif reçu » du suivi annuel, comme à la main (jamais bloquant)
  await justificatifsDuSuivi(demandeId, lotId, cles, valeurs, auteur, deps).catch((e: unknown) => console.error('[complement] justificatif du suivi annuel', (e as Error)?.message));
  return issues;
}

/**
 * Le JUSTIFICATIF DU SUIVI ANNUEL (PNO ; taxe foncière dont l'avis est de l'année de l'échéance en cours), avec la pièce jointe (10 Mo au plus) : la
 * même écriture que « Justificatif reçu » à la main (l'échéance en cours couverte, ses relances arrêtées). Une ligne non suivie (bien hors gestion), une
 * échéance déjà couverte : rien, et c'est dit au journal de la demande.
 */
async function justificatifsDuSuivi(demandeId: number, lotId: number, cles: readonly string[], valeurs: Record<string, unknown>, auteur: Auteur, deps: DepsRangement): Promise<void> {
  const pieces = (await piecesDesDemandes([demandeId])).filter((p) => cles.includes(p.cle) && p.etat !== 'refusee');
  for (const [cle, suivi] of [['pnoDateAnniversaire', 'assurance_pno'], [CLE_PIECE_TAXE, 'taxe_fonciere']] as const) {
    const p = pieces.find((x) => x.cle === cle && x.taille <= PIECE_MAX_MODULE);
    if (p === undefined) continue;
    const { ligneDuSuivi, enregistrerJustificatifSuivi } = await import('../../suivis/suiviAnnuelRepo');
    const x = await ligneDuSuivi(suivi, lotId, lotId).catch(() => undefined);
    const echeance = x?.l.echeances[0]?.dateAnniversaire ?? null;
    let note: string;
    if (x === undefined || echeance === null) note = 'ligne du suivi absente (bien hors gestion, ou date anniversaire à renseigner)';
    else if (suivi === 'taxe_fonciere' && Number(echeance.slice(0, 4)) !== anneePiece(cle, valeurs)) note = `avis d’une autre année que l’échéance en cours (${echeance.slice(0, 4)})`;
    else {
      const octets = await deps.octets(p.cleStockage);
      if (octets === null) note = 'pièce illisible sur le stockage';
      else {
        const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
        const r = await enregistrerJustificatifSuivi(suivi, lotId, { dateRealisation: p.recuLe.slice(0, 10) <= aujourdhui ? p.recuLe.slice(0, 10) : aujourdhui, entretienIds: [lotId] },
          { nom: p.nom, typeMime: p.type, octets: Buffer.from(octets) }, auteur);
        note = r.etat === 'ok' ? 'justificatif reçu enregistré' : r.motif;
      }
    }
    await journaliser((s, y) => query(s, y), { demandeId, evenement: 'suivi_justificatif', resultat: note === 'justificatif reçu enregistré' ? 'ok' : 'rien', auteur,
      detail: { suivi, piece: p.id, note: note.slice(0, 200) } }).catch(() => undefined);
  }
}

/** Une pièce, pour la REGARDER (au droit Location) : son nom, son type, ses octets lus sur le stockage. `null` : inconnue ou illisible. */
export async function lirePiece(pieceId: number): Promise<{ nom: string; type: TypePiece; octets: Uint8Array } | null> {
  if (!(await piecesEnBase())) return null;
  const { rows } = await query<{ nom: string; type_mime: TypePiece; cle_stockage: string }>('SELECT nom, type_mime, cle_stockage FROM location_complement_piece WHERE id = $1', [pieceId]);
  if (rows[0] === undefined) return null;
  const octets = await octetsPiece(rows[0].cle_stockage);
  return octets === null ? null : { nom: rows[0].nom, type: rows[0].type_mime, octets };
}

/**
 * « Ranger de nouveau » : les pièces des informations DÉJÀ VALIDÉES (ou complétées par l'agence) dont le rangement a échoué ou n'a pas eu lieu — le même
 * rangement qu'à la validation. Rend le nombre de pièces rangées et d'échecs.
 */
export async function rangerDeNouveau(demandeId: number, auteur: Auteur): Promise<{ etat: 'ok'; data: { rangees: number; echecs: number } } | { etat: 'refus'; motif: string }> {
  if (!(await piecesEnBase())) return { etat: 'refus', motif: 'Les pièces jointes ne sont pas en service.' };
  const { rows } = await query<{ cle: string }>(`SELECT cle FROM location_complement_champ WHERE demande_id = $1
    AND ((etat = 'recu' AND pris_en_compte_le IS NOT NULL) OR etat = 'rempli_agence')`, [demandeId]);
  const cles = rows.map((r) => r.cle);
  if (cles.length === 0) return { etat: 'refus', motif: 'Aucune information validée : les pièces se rangent à la validation.' };
  const issues = await rangerPiecesValidees(demandeId, cles, auteur);
  if (issues.length === 0) return { etat: 'refus', motif: 'Aucune pièce à ranger.' };
  return { etat: 'ok', data: { rangees: issues.filter((i) => i.etat === 'rangee').length, echecs: issues.filter((i) => i.etat === 'echec').length } };
}

/** « Refuser » une valeur : ses pièces encore à ranger sont marquées « refusées » (jamais rangées). Ne lève jamais. */
export async function refuserPieces(demandeId: number, cle: string, auteur: Auteur): Promise<void> {
  const pieces = (await piecesDesDemandes([demandeId])).filter((p) => p.cle === cle && (p.etat === 'a_ranger' || p.etat === 'echec'));
  for (const p of pieces) await noterRangement(p.id, { etat: 'refusee', motif: 'Valeur refusée par l’agence : la pièce n’est pas rangée.' }, auteur);
}

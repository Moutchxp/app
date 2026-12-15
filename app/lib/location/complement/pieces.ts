/**
 * ══ 🔴🔴 LES PIÈCES JOINTES DU « COMPLÉMENT PROPRIÉTAIRE » (Arno, 14/12/2026). MODULE PUR. ════════════════════════════════════════════════════════════
 *
 * ARNO : « Il faut aussi pouvoir demander depuis ce service la date de la dernière AGO et pouvoir, s'il le souhaite, joindre le fichier AGO via le
 * formulaire ; il faut faire la même chose pour les taxes foncières, la PNO et les attestations d'entretien diverses. Ces pièces jointes doivent être
 * classées d'office dans le cloud, à leur place respective et à leur année respective. »
 * SES RÉPONSES (14/12/2026) : ① le PV d'AGO dans « 4 Syndic › Assemblées générales › {année de l'AG} » ; ② les pièces du complément rangées dans l'année
 * de la PIÈCE (AG, avis, échéance, entretien) — les dépôts manuels gardent leur règle ; ③ bien vacant : « 1 Propriétaire › Entretien › {entretien} ›
 * {année} » ; ④ PNO : la date anniversaire (échéance) du contrat ; ⑤ le PV d'AG rangé dans le seul bien de la demande. 20 Mo par fichier.
 *
 * CE QUE CE MODULE DÉCIDE, SANS BASE NI RÉSEAU :
 *   · QUELLES informations acceptent une pièce (et son intitulé) — la dernière AGO, la taxe foncière (la paire montant + année), la date anniversaire
 *     PNO, chaque entretien du bien ;
 *   · le CONTRÔLE d'un fichier reçu : PDF, JPG ou PNG reconnus à leur CONTENU (jamais au type que le navigateur annonce), 20 Mo au plus, 10 fichiers au
 *     plus par envoi ; une pièce va avec SON information (sa date, ou le montant et l'année de l'avis) ;
 *   · l'ANNÉE de rangement (celle de la pièce), le NOM du fichier rangé (« type – adresse – année – date ») et son suffixe quand le nom est déjà pris
 *     (jamais d'écrasement) ;
 *   · la CIBLE dans le Drive du bien (les niveaux sous son dossier, retrouvés par leur clé, créés une fois).
 */
import { nomDossierEntretien, repereNom } from '../driveEntretien';
import type { SorteEntretien } from '../entretien';
import type { ArreteComptes } from '../arreteComptes';
import { arreteDeJourMois, exerciceDuDecompte } from './clotureComptes';

/** 🔴 (Arno, 14/12/2026) 20 Mo par fichier. */
export const PIECE_MAX_OCTETS = 20 * 1024 * 1024;
/** Plusieurs fichiers possibles : 10 au plus par envoi, et 100 Mo au plus pour l'envoi entier (la page publique ne lit pas au-delà). */
export const PIECES_MAX = 10;
export const ENVOI_MAX_OCTETS = 100 * 1024 * 1024;
export const AIDE_PIECE = 'PDF, JPG ou PNG, 20 Mo au plus par fichier ; plusieurs fichiers possibles.';
export const ACCEPT_PIECE = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
/** Le préfixe des champs « fichier » du formulaire : `piece_<clé de l'information>`. */
export const PREFIXE_CHAMP_PIECE = 'piece_';

export type TypePiece = 'application/pdf' | 'image/jpeg' | 'image/png';
export const EXTENSIONS_PIECE: Readonly<Record<TypePiece, string>> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };

/** Le type d'un fichier reconnu à son CONTENU (signature des premiers octets) ; `null` : ni PDF, ni JPG, ni PNG. PUR. */
export function typeDetecte(o: Uint8Array): TypePiece | null {
  if (o.length >= 5 && o[0] === 0x25 && o[1] === 0x50 && o[2] === 0x44 && o[3] === 0x46 && o[4] === 0x2d) return 'application/pdf'; // %PDF-
  if (o.length >= 3 && o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return 'image/jpeg';
  if (o.length >= 8 && o[0] === 0x89 && o[1] === 0x50 && o[2] === 0x4e && o[3] === 0x47 && o[4] === 0x0d && o[5] === 0x0a && o[6] === 0x1a && o[7] === 0x0a) return 'image/png';
  return null;
}
const EXTENSION_ADMISE = /\.(pdf|jpe?g|png)$/i;

/** Le motif clair du refus d'un fichier (ou `null` : accepté). PUR. */
export function motifFichier(f: { nom: string; taille: number; octets: Uint8Array }): string | null {
  const nom = f.nom.trim() || 'sans nom';
  if (f.taille <= 0) return `Le fichier « ${nom} » est vide.`;
  if (f.taille > PIECE_MAX_OCTETS) return `Le fichier « ${nom} » dépasse 20 Mo (${(f.taille / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo) : envoyez une version plus légère.`;
  const type = typeDetecte(f.octets);
  if (type === null || !EXTENSION_ADMISE.test(nom)) return `Le fichier « ${nom} » n’est pas accepté : seuls les fichiers PDF, JPG et PNG le sont.`;
  return null;
}

/* ══ LES INFORMATIONS QUI ACCEPTENT UNE PIÈCE ════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * 🔴 L'ATTESTATION D'ENTRETIEN : une information PAR entretien en cours du bien (le même que le module Entretiens), sa clé le désigne :
 * « entretien_<identifiant>_chaudiere », « entretien_<identifiant>_ramonage », « entretien_<identifiant>_a_<nom> » (un autre entretien, son nom en clair).
 */
const FORME_CLE_ENTRETIEN = /^entretien_(\d{1,15})_(chaudiere|ramonage|a_[a-z0-9_]{1,30})$/;
export interface CleEntretien { entretienId: number; sorte: SorteEntretien; nom: string | null }
export function lireCleEntretien(cle: string): CleEntretien | null {
  const m = FORME_CLE_ENTRETIEN.exec(cle);
  if (m === null) return null;
  const s = m[2]!;
  if (s === 'chaudiere' || s === 'ramonage') return { entretienId: Number(m[1]), sorte: s, nom: null };
  const mots = s.slice(2).replace(/_/g, ' ').trim();
  return { entretienId: Number(m[1]), sorte: 'autre', nom: mots === '' ? null : mots.charAt(0).toUpperCase() + mots.slice(1) };
}
/** La clé d'un entretien du bien (un autre entretien : son nom, sans accents ni ponctuation, 30 caractères au plus). PUR. */
export function cleEntretien(e: { id: number; sorte: SorteEntretien; nom: string | null }): string {
  if (e.sorte === 'chaudiere' || e.sorte === 'ramonage') return `entretien_${e.id}_${e.sorte}`;
  const mot = (e.nom ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30).replace(/_+$/g, '');
  return `entretien_${e.id}_a_${mot === '' ? 'entretien' : mot}`;
}
/** Le nom d'un entretien tel que l'écran Entretiens le dit (« Chaudière », « Ramonage », son nom). PUR. */
export const nomEntretien = (e: Pick<CleEntretien, 'sorte' | 'nom'>): string => nomDossierEntretien(e);

/**
 * 🔴 (Arno, 14/12/2026) `convocation_ag` : la convocation à la PROCHAINE AGO (bloc « Assemblée générale (AGO) »), rangée avec les PV ; `decompte_charges` :
 * le décompte de charges annuel (bloc « Demande de décompte de charges annuelle »), rangé À LA VALIDATION dans « 4 Syndic › Décomptes de charges ›
 * {exercice} » (décision d'Arno, 14/12/2026, (A) ④).
 */
export type SortePiece = 'ag' | 'convocation_ag' | 'taxe_fonciere' | 'pno' | 'entretien' | 'decompte_charges';
/** La taxe foncière se demande en PAIRE : sa pièce (l'avis) va avec la paire, portée par la clé du montant. */
export const CLE_PIECE_TAXE = 'taxeFonciereMontant';
/** 🔴 (Arno, 14/12/2026) le décompte de charges va avec la DATE DE L'AGO qui l'a validé (le dernier champ du bloc : exercice, date, document). */
export const CLE_PIECE_DECOMPTE = 'decompteAgo';
// 🔴🔴 (Arno, 14/12/2026) le bloc « Assemblée générale (AGO) » : le PV avec la DERNIÈRE AGO, la convocation avec la PROCHAINE (« derniereAg », celle du bloc (D),
//    reste lisible pour les demandes d'avant)
const SORTES_FIXES: Readonly<Record<string, SortePiece>> = { derniereAg: 'ag', agoDerniere: 'ag', agoProchaine: 'convocation_ag', [CLE_PIECE_TAXE]: 'taxe_fonciere',
  pnoDateAnniversaire: 'pno', [CLE_PIECE_DECOMPTE]: 'decompte_charges' };
export function sortePiece(cle: string): SortePiece | null {
  return SORTES_FIXES[cle] ?? (lireCleEntretien(cle) !== null ? 'entretien' : null);
}
export const LIBELLES_PIECE: Readonly<Record<SortePiece, string>> = {
  ag: 'PV de l’assemblée générale', convocation_ag: 'Convocation à l’assemblée générale', taxe_fonciere: 'Avis de taxe foncière', pno: 'Attestation d’assurance PNO',
  entretien: 'Attestation d’entretien', decompte_charges: 'Le décompte de charges',
};
/** L'intitulé du champ « fichier » d'une information (ou `null` : elle n'en accepte pas). PUR. */
export function libellePiece(cle: string): string | null {
  const s = sortePiece(cle);
  return s === null ? null : LIBELLES_PIECE[s];
}
/** Les informations d'une demande qui acceptent une pièce, dans l'ordre de la demande. PUR. */
export const clesAvecPiece = (champs: readonly string[]): string[] => champs.filter((c) => sortePiece(c) !== null);

/** L'information est-elle donnée (une pièce va avec elle) ? La taxe foncière : le montant ET l'année. PUR. */
export function informationDonnee(cle: string, valeurs: Readonly<Record<string, unknown>>): boolean {
  const donne = (k: string): boolean => valeurs[k] !== undefined && valeurs[k] !== null && valeurs[k] !== '';
  // 🔴🔴 (Arno, 15/12/2026) plus d'« exercice concerné » : le décompte va avec la date de l'AGO qui l'a validé
  if (cle === CLE_PIECE_DECOMPTE) return donne('decompteAgo');
  return cle === CLE_PIECE_TAXE ? donne('taxeFonciereMontant') && donne('taxeFonciereAnnee') : donne(cle);
}
export const MOTIF_PIECE_SANS_INFORMATION = (cle: string): string => cle === CLE_PIECE_TAXE
  ? 'Joignez l’avis avec le montant ET l’année de la taxe foncière.'
  : cle === CLE_PIECE_DECOMPTE ? 'Joignez le décompte avec la date de l’AGO qui l’a validé.'
    : 'Joignez ce fichier avec la date qu’il concerne (renseignez-la au-dessus).';

/**
 * 🔴🔴 (Arno, 14/12/2026, (A)) « si le propriétaire remplit le bloc décompte, le document est OBLIGATOIRE (il peut laisser tout le bloc vide → retour
 * partiel) » : l'exercice ou la date donnés SANS fichier du décompte → l'erreur, sous le champ « fichier ». `null` : rien à redire. PUR.
 */
export const MOTIF_DECOMPTE_SANS_DOCUMENT = 'Joignez le décompte de charges (PDF, JPG ou PNG) : il est obligatoire quand ce bloc est rempli — sinon, laissez tout le bloc vide.';
export function documentDecompteManquant(champs: readonly string[], valeurs: Readonly<Record<string, unknown>>, fichiers: readonly Pick<FichierRecu, 'cle'>[]): Record<string, string> | null {
  if (!champs.includes(CLE_PIECE_DECOMPTE)) return null;
  // 🔴🔴 (Arno, 15/12/2026) le bloc rempli : la date de clôture des comptes (quand elle est demandée) ou la date de l'AGO (l'exercice n'est plus demandé)
  const rempli = ['decompteCloture', CLE_PIECE_DECOMPTE].some((k) => valeurs[k] !== undefined && valeurs[k] !== null && valeurs[k] !== '');
  if (!rempli || fichiers.some((f) => f.cle === CLE_PIECE_DECOMPTE)) return null;
  return { [`${PREFIXE_CHAMP_PIECE}${CLE_PIECE_DECOMPTE}`]: MOTIF_DECOMPTE_SANS_DOCUMENT };
}

export interface FichierRecu { cle: string; nom: string; taille: number; octets: Uint8Array }
export interface PieceControlee { cle: string; nom: string; taille: number; type: TypePiece; octets: Uint8Array }
/**
 * LE CONTRÔLE DES FICHIERS D'UN ENVOI (avant tout dépôt) : chaque fichier pour une information DEMANDÉE qui accepte une pièce (sinon `intrus` : la page
 * neutre, comme un champ inconnu) ; 10 au plus ; chacun PDF, JPG ou PNG à son contenu, 20 Mo au plus ; avec son information donnée. Un refus est dit
 * par information (`piece_<clé>`), en clair ; rien n'est gardé d'un envoi refusé. PUR.
 */
export function controlerPieces(champs: readonly string[], fichiers: readonly FichierRecu[], valeurs: Readonly<Record<string, unknown>>):
  { ok: true; pieces: PieceControlee[] } | { ok: false; intrus: boolean; erreurs: Record<string, string>; alerte: string } {
  const demandees = new Set(clesAvecPiece(champs));
  if (fichiers.some((f) => !demandees.has(f.cle))) return { ok: false, intrus: true, erreurs: {}, alerte: '' };
  const erreurs: Record<string, string> = {};
  if (fichiers.length > PIECES_MAX) {
    return { ok: false, intrus: false, erreurs, alerte: `Vous avez joint ${fichiers.length} fichiers : 10 au plus par envoi. Choisissez-les de nouveau (les fichiers ne sont pas conservés).` };
  }
  const pieces: PieceControlee[] = [];
  for (const f of fichiers) {
    const champ = `${PREFIXE_CHAMP_PIECE}${f.cle}`;
    const motif = motifFichier(f) ?? (informationDonnee(f.cle, valeurs) ? null : MOTIF_PIECE_SANS_INFORMATION(f.cle));
    if (motif !== null) { if (erreurs[champ] === undefined) erreurs[champ] = motif; continue; }
    pieces.push({ cle: f.cle, nom: f.nom.trim().slice(0, 200), taille: f.taille, type: typeDetecte(f.octets)!, octets: f.octets });
  }
  if (Object.keys(erreurs).length > 0) {
    return { ok: false, intrus: false, erreurs, alerte: 'Certains fichiers ne sont pas acceptés (en rouge) : choisissez-les de nouveau, puis renvoyez (les fichiers ne sont pas conservés).' };
  }
  return { ok: true, pieces };
}

/* ══ LE RANGEMENT : L'ANNÉE, LE NOM, LA CIBLE ═════════════════════════════════════════════════════════════════════════════════════════════════════════ */

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
/** 🔴 (Arno, ② ) L'ANNÉE DE LA PIÈCE : celle de l'AG, de l'avis, de l'échéance PNO, de l'entretien ; `null` si l'information ne la dit pas. PUR. */
export function anneePiece(cle: string, valeurs: Readonly<Record<string, unknown>>,
  /** 🔴🔴 (Arno, 15/12/2026) la date d'arrêté des comptes de la COPROPRIÉTÉ (512), quand la réponse ne la donne pas */ o: { arrete?: ArreteComptes | null } = {}): number | null {
  // 🔴 (14/12/2026) le décompte : l'année de l'EXERCICE (jamais celle de l'AGO) — 🔴🔴 (15/12/2026) l'exercice n'est plus demandé : DÉDUIT de la date de
  //    l'AGO et de la date de clôture des comptes (celle de la réponse, sinon celle de la copropriété) ; celui d'une demande d'avant reste le sien
  if (cle === CLE_PIECE_DECOMPTE) {
    const a = Number(valeurs.decompteExercice);
    if (Number.isInteger(a) && a >= 1900 && a <= 2200) return a;
    return exerciceDuDecompte(valeurs.decompteAgo, arreteDeJourMois(valeurs.decompteCloture) ?? o.arrete ?? null);
  }
  if (cle === CLE_PIECE_TAXE) {
    const a = Number(valeurs.taxeFonciereAnnee);
    return Number.isInteger(a) && a >= 1900 && a <= 2200 ? a : null;
  }
  const m = ISO.exec(String(valeurs[cle] ?? ''));
  return m === null ? null : Number(m[1]);
}

const fr = (iso: string): string => { const m = ISO.exec(iso); return m === null ? iso : `${m[3]}-${m[2]}-${m[1]}`; };
/** Un morceau de nom de fichier sans caractère interdit (le Drive accepte tout, mais un nom se recopie ailleurs). PUR. */
const propre = (s: string): string => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * LE NOM DU FICHIER RANGÉ : « type – adresse – année – date » (« PV AG – 31 rue Camille Pelletan – 2025 – 12-06-2025.pdf »). La date : celle de l'information
 * (AG, échéance, entretien) ; la taxe foncière, qui n'en a pas, la date de réception de l'avis. 180 caractères au plus. PUR.
 */
export function nomRangement(o: { cle: string; adresse: string | null; annee: number; dateInformation: string | null; recuLe: string; type: TypePiece }): string {
  const s = sortePiece(o.cle);
  const e = lireCleEntretien(o.cle);
  const type = s === 'ag' ? 'PV AG' : s === 'convocation_ag' ? 'Convocation AG' : s === 'taxe_fonciere' ? 'Avis de taxe foncière' : s === 'pno' ? 'Attestation PNO'
    : s === 'decompte_charges' ? 'Décompte de charges'
    : `Attestation entretien ${e !== null ? nomEntretien(e) : ''}`.trim();
  const date = o.dateInformation !== null && ISO.test(o.dateInformation) ? fr(o.dateInformation) : fr(o.recuLe.slice(0, 10));
  const morceaux = [type, propre(o.adresse ?? '') || 'adresse inconnue', String(o.annee), date].map(propre).filter((x) => x !== '');
  return `${morceaux.join(' – ').slice(0, 180)}.${EXTENSIONS_PIECE[o.type]}`;
}

/** 🔴 JAMAIS D'ÉCRASEMENT : un nom déjà pris dans le dossier (ou par une pièce du même envoi) reçoit un suffixe « (2) », « (3) »… PUR. */
export function nomLibre(nom: string, pris: ReadonlySet<string>): string {
  const bas = new Set([...pris].map((x) => x.toLowerCase()));
  if (!bas.has(nom.toLowerCase())) return nom;
  const i = nom.lastIndexOf('.');
  const base = i > 0 ? nom.slice(0, i) : nom;
  const ext = i > 0 ? nom.slice(i) : '';
  for (let n = 2; n < 1000; n++) { const x = `${base} (${n})${ext}`; if (!bas.has(x.toLowerCase())) return x; }
  return `${base} (${Date.now()})${ext}`;
}

/** Un niveau de dossier sous le dossier du bien (ou du bail), retrouvé par sa CLÉ, créé une fois s'il manque. */
export interface NiveauPiece { cle: string; sorte: 'rubrique' | 'sous_rubrique' | 'annee'; niveau: number; nom: string; annee: number | null }
export const NOM_RUBRIQUE_PROPRIETAIRE = '1 Propriétaire';
export const NOM_RUBRIQUE_SYNDIC = '4 Syndic';
export const NOM_ASSEMBLEES = 'Assemblées générales';
/** 🔴 (Arno, 14/12/2026, (A) ④) le dossier des décomptes de charges, sous « 4 Syndic », à côté des AG */
export const NOM_DECOMPTES = 'Décomptes de charges';
export const NOM_ENTRETIEN_PROPRIETAIRE = 'Entretien';
const sansAccents = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/**
 * 🔴 LA CIBLE SOUS LE DOSSIER DU BIEN (N5 `b:<bien>`), dans l'arborescence validée — l'année de la pièce en dernier :
 *   · AG : « 4 Syndic › Assemblées générales › {année} » (① d'Arno) ;
 *   · décompte de charges : « 4 Syndic › Décomptes de charges › {exercice} » (Arno, 14/12/2026) ;
 *   · taxe foncière, PNO : « 1 Propriétaire › Taxe foncière | PNO › {année} » (les mêmes clés que le suivi annuel) ;
 *   · entretien d'un bien VACANT : « 1 Propriétaire › Entretien › {entretien} › {année} » (③ d'Arno) — un bien loué passe par le dossier de son BAIL
 *     (« 6 Locataires › Bail … › 6 Entretien › {entretien} › {année} », `dossierEntretien`), pas par ici. PUR.
 */
export function cibleSousLeBien(lotId: number, sorte: SortePiece, annee: number, entretien: { sorte: SorteEntretien; nom: string | null } | null = null): { chemin: string; niveaux: NiveauPiece[] } {
  const r1: NiveauPiece = { cle: `r:${lotId}:1`, sorte: 'rubrique', niveau: 6, nom: NOM_RUBRIQUE_PROPRIETAIRE, annee: null };
  const an = (parent: string, niveau: number): NiveauPiece => ({ cle: `y:${parent}:${annee}`, sorte: 'annee', niveau, nom: String(annee), annee });
  // 🔴 (Arno, 14/12/2026) la convocation à la prochaine AGO : au même endroit que les PV (« convocation au même endroit »), l'année de cette AGO
  if (sorte === 'ag' || sorte === 'convocation_ag') {
    const r4: NiveauPiece = { cle: `r:${lotId}:4`, sorte: 'rubrique', niveau: 6, nom: NOM_RUBRIQUE_SYNDIC, annee: null };
    const n7: NiveauPiece = { cle: `ag:${lotId}`, sorte: 'sous_rubrique', niveau: 7, nom: NOM_ASSEMBLEES, annee: null };
    return { chemin: `${NOM_RUBRIQUE_SYNDIC} › ${NOM_ASSEMBLEES} › ${annee}`, niveaux: [r4, n7, an(n7.cle, 8)] };
  }
  // 🔴🔴 (Arno, 14/12/2026, (A) ④) « Drive : "4 Syndic › Décomptes de charges › {exercice}" » — l'année : l'EXERCICE du décompte (`anneePiece`)
  if (sorte === 'decompte_charges') {
    const r4: NiveauPiece = { cle: `r:${lotId}:4`, sorte: 'rubrique', niveau: 6, nom: NOM_RUBRIQUE_SYNDIC, annee: null };
    const n7: NiveauPiece = { cle: `dc:${lotId}`, sorte: 'sous_rubrique', niveau: 7, nom: NOM_DECOMPTES, annee: null };
    return { chemin: `${NOM_RUBRIQUE_SYNDIC} › ${NOM_DECOMPTES} › ${annee}`, niveaux: [r4, n7, an(n7.cle, 8)] };
  }
  if (sorte === 'taxe_fonciere' || sorte === 'pno') {
    const n7: NiveauPiece = { cle: `pr:${lotId}:${sorte === 'pno' ? 0 : 1}`, sorte: 'sous_rubrique', niveau: 7, nom: sorte === 'pno' ? 'PNO' : 'Taxe foncière', annee: null };
    return { chemin: `${NOM_RUBRIQUE_PROPRIETAIRE} › ${n7.nom} › ${annee}`, niveaux: [r1, n7, an(n7.cle, 8)] };
  }
  const e = entretien ?? { sorte: 'autre' as const, nom: null };
  const n7: NiveauPiece = { cle: `pe:${lotId}`, sorte: 'sous_rubrique', niveau: 7, nom: NOM_ENTRETIEN_PROPRIETAIRE, annee: null };
  const n8: NiveauPiece = { cle: e.sorte === 'chaudiere' ? `${n7.cle}:s` : e.sorte === 'ramonage' ? `${n7.cle}:e:ramonage` : `${n7.cle}:e:a-${repereNom(sansAccents(nomDossierEntretien(e)))}`,
    sorte: 'sous_rubrique', niveau: 8, nom: nomDossierEntretien(e), annee: null };
  return { chemin: `${NOM_RUBRIQUE_PROPRIETAIRE} › ${NOM_ENTRETIEN_PROPRIETAIRE} › ${n8.nom} › ${annee}`, niveaux: [r1, n7, n8, an(n8.cle, 9)] };
}

/**
 * 🔴🔴 (Arno, 15/12/2026, après-midi) « valider l'envoi sans les pièces jointes manquantes » — les pièces que le propriétaire n'a PAS jointes alors qu'il a
 * SAISI leur information (une valeur, qui n'est pas la date connue pré-remplie laissée telle quelle ; le décompte compte dès que sa date de clôture est donnée) :
 * leurs noms, pour le récapitulatif (« Envoyé sans : … »). La même règle que la fenêtre de la page. PUR.
 */
export function piecesNonJointes(valeurs: Readonly<Record<string, unknown>>, jointes: readonly string[], preRemplies: Readonly<Record<string, string>> | null): string[] {
  return clesAvecPiece(Object.keys(valeurs)).filter((cle) => {
    const v = valeurs[cle];
    if (jointes.includes(cle) || v === null || v === undefined || v === '') return false;
    const laisseeTelleQuelle = preRemplies?.[cle] !== undefined && preRemplies[cle] === v && !(cle === CLE_PIECE_DECOMPTE && valeurs.decompteCloture !== undefined);
    return !laisseeTelleQuelle;
  }).flatMap((cle) => { const l = libellePiece(cle); return l === null ? [] : [l]; });
}

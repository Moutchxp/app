import { randomUUID } from 'node:crypto';
import { query } from '../db/client';
import type { Auteur } from '../gestion/gestes';
import { brouillonMailSyndic } from '../gestion/mailSyndic';
import { RATTACHEMENT_BOITE_ANNEXE } from '../gestion/boitesAnnexes';
import { adressesDesLocatairesDuBien, adressesDesProprietairesDuBien, bienVacant, cibleDuBien, noterMailEntretien } from './mailEntretienRepo';
import type { DepsRappels } from './rappelEntretienRepo';

/**
 * ══ 🔴🔴 « JUSTIFICATIF REÇU » — PRÉVENIR (FACULTATIF) : LES MAILS APRÈS L'ENREGISTREMENT (Arno, 01/12/2026, 20h23). IMPUR (base, mise en file). ═══════════
 * « Remercier le locataire » (une case par adresse du locataire de la ligne) et « Informer le propriétaire » (une case par adresse de chaque propriétaire,
 * plus « Joindre le justificatif ») : RIEN de coché par défaut ; UN mail = UN destinataire ; les mails partent SEULEMENT après « Enregistrer » et la RÉUSSITE
 * de l'enregistrement (jamais automatiquement) ; chacun ouvre une nouvelle conversation rattachée à la ligne (lien envoi ↔ ligne), à l'historique du bien
 * (« Toute la conversation ») et à la boîte générale. Le texte vient de la fenêtre (aperçu modifiable) ; le serveur ne vérifie que les destinataires.
 */
export interface DemandePrevenir {
  locataire: { adresses: string[]; objet: string; texte: string } | null;
  proprietaire: { adresses: string[]; objet: string; texte: string; joindre: boolean } | null;
}
const TEXTE_MAX = 20000; const OBJET_MAX = 300;

/** La demande, lue STRICTEMENT (absente : aucun mail) ; un refus si elle est mal formée. PUR. */
export function lirePrevenir(brut: unknown): DemandePrevenir | { refus: string } {
  if (brut === undefined || brut === null || brut === '') return { locataire: null, proprietaire: null };
  let o: unknown = brut;
  if (typeof brut === 'string') { try { o = JSON.parse(brut); } catch { return { refus: 'Les mails à prévenir sont illisibles : rien n’est enregistré.' }; } }
  if (typeof o !== 'object' || o === null) return { refus: 'Les mails à prévenir sont illisibles : rien n’est enregistré.' };
  const lire = (x: unknown, avecJoindre: boolean): { adresses: string[]; objet: string; texte: string; joindre?: boolean } | null | 'refus' => {
    if (x === undefined || x === null) return null;
    if (typeof x !== 'object') return 'refus';
    const v = x as { adresses?: unknown; objet?: unknown; texte?: unknown; joindre?: unknown };
    if (!Array.isArray(v.adresses) || v.adresses.some((a) => typeof a !== 'string')) return 'refus';
    const adresses = [...new Set((v.adresses as string[]).map((a) => a.trim()).filter((a) => a !== ''))];
    if (adresses.length === 0) return null;
    if (typeof v.objet !== 'string' || v.objet.trim() === '' || v.objet.length > OBJET_MAX) return 'refus';
    if (typeof v.texte !== 'string' || v.texte.trim() === '' || v.texte.length > TEXTE_MAX) return 'refus';
    return { adresses, objet: v.objet.trim(), texte: v.texte, ...(avecJoindre ? { joindre: v.joindre === true } : {}) };
  };
  const loc = lire((o as { locataire?: unknown }).locataire, false);
  const pro = lire((o as { proprietaire?: unknown }).proprietaire, true);
  if (loc === 'refus' || pro === 'refus') return { refus: 'Un mail à prévenir est incomplet (destinataire, objet ou texte) : rien n’est enregistré.' };
  return { locataire: loc, proprietaire: pro === null ? null : { ...pro, joindre: pro.joindre === true } };
}

/** La ligne d'où part la fenêtre : « 12-34 » (le locataire 34) ou « 12-p56 » (le propriétaire 56 d'un bien vacant). PUR. */
export function ligneDeLaCle(cle: unknown, lotId: number): { locataireId: number } | { proprietaireId: number } | null {
  const m = typeof cle === 'string' ? /^(\d+)-(p?)(\d+)$/.exec(cle) : null;
  if (m === null || Number(m[1]) !== lotId) return null;
  return m[2] === 'p' ? { proprietaireId: Number(m[3]) } : { locataireId: Number(m[3]) };
}

/** Le refus (motif) AVANT toute écriture : chaque adresse est bien celle du locataire de la ligne (pas pour un bien vacant) ou d'un propriétaire du bien. */
export async function refusPrevenir(lotId: number, ligne: { locataireId: number } | { proprietaireId: number } | null, p: DemandePrevenir): Promise<string | null> {
  if (p.locataire === null && p.proprietaire === null) return null;
  if (ligne === null) return 'La ligne n’est pas désignée : aucun mail ne peut partir. Rien n’est enregistré.';
  if (p.locataire !== null) {
    if (!('locataireId' in ligne) || await bienVacant(lotId)) return 'Bien vacant : il n’y a pas de locataire à remercier. Rien n’est enregistré.';
    const siennes = new Set(((await adressesDesLocatairesDuBien(lotId)).get(ligne.locataireId) ?? []).map((a) => a.toLowerCase()));
    if (p.locataire.adresses.some((a) => !siennes.has(a.toLowerCase()))) return 'Une adresse cochée n’est pas celle du locataire de la ligne : rien n’est enregistré.';
  }
  if (p.proprietaire !== null) {
    const leurs = new Set([...(await adressesDesProprietairesDuBien(lotId)).values()].flat().map((a) => a.toLowerCase()));
    if (p.proprietaire.adresses.some((a) => !leurs.has(a.toLowerCase()))) return 'Une adresse cochée n’est pas celle d’un propriétaire du bien : rien n’est enregistré.';
  }
  return null;
}

export type JustificatifAJoindre = { pieceId: number; nom: string; typeMime: string | null; taille: number } | { cleStockage: string; nom: string; typeMime: string | null; taille: number };

/** Les mails, APRÈS l'enregistrement réussi : un par adresse cochée. Ne lève pas (un échec est compté et dit). */
export async function envoyerPrevenir(lotId: number, ligne: { locataireId: number } | { proprietaireId: number }, p: DemandePrevenir,
  justificatif: JustificatifAJoindre | null, auteur: Auteur, d: Omit<DepsRappels, 'maintenant'> & { brouillon?: (b: { a: string[]; objet: string; corps: string; corpsHtml: string | null }) => Promise<number>;
    /** 🔴 (21h28, le moteur commun des suivis) le lien envoi ↔ ligne du module et le préfixe de la clé d'envoi ; absents : ceux des Entretiens */
    noter?: (o: { lotId: number; locataireId?: number; proprietaireId?: number; cleIdempotence: string }) => Promise<unknown>; prefixe?: string } = {}): Promise<{ envoyes: number; echecs: number }> {
  const envois = [
    ...(p.locataire?.adresses ?? []).map((a) => ({ a, objet: p.locataire!.objet, texte: p.locataire!.texte, joindre: false, sorte: 'locataire' })),
    ...(p.proprietaire?.adresses ?? []).map((a) => ({ a, objet: p.proprietaire!.objet, texte: p.proprietaire!.texte, joindre: p.proprietaire!.joindre && justificatif !== null, sorte: 'proprietaire' })),
  ];
  if (envois.length === 0) return { envoyes: 0, echecs: 0 };
  const bien = await cibleDuBien(lotId);
  if (bien === null) return { envoyes: 0, echecs: envois.length };
  const signature = await (d.signature ?? (async () => (await import('../gestion/signatureImagesReel')).signatureHtmlDeGestion().catch(() => '')))();
  const enFile = d.enFile ?? (await import('../gestion/fileEnvoiRepo')).mettreEnFile;
  const brouillon = d.brouillon ?? (async (b) => {
    const { enregistrerBrouillon } = await import('../gestion/redactionRepo');
    const r = await enregistrerBrouillon({ filId: null, repondAMessageId: null, voie: 'nouveau', a: b.a, cc: [], cci: [], objet: b.objet, corps: b.corps, corpsHtml: b.corpsHtml,
      citation: null, cibles: [bien] as never, interne: false, rattachement: { ...RATTACHEMENT_BOITE_ANNEXE } as never }, auteur);
    return r.id;
  });
  let envoyes = 0; let echecs = 0;
  for (const e of envois) {
    try {
      const c = brouillonMailSyndic({ objet: e.objet, surlignage: null, corps: `${e.texte}\n\n\n` }, { html: signature });
      let brouillonId: number | null = null;
      if (e.joindre && justificatif !== null) {
        // le justificatif joint : une pièce du brouillon (la pièce du mail, ou le fichier téléversé), comme un transfert
        brouillonId = await brouillon({ a: [e.a], objet: c.objet, corps: c.corps, corpsHtml: c.corpsHtml });
        await query(`INSERT INTO gestion_brouillon_piece (brouillon_id, nom_fichier, type_mime, taille_octets, ${'pieceId' in justificatif ? 'piece_id' : 'cle_stockage'})
          VALUES ($1, $2, $3, $4, $5)`, [brouillonId, justificatif.nom, justificatif.typeMime, Math.max(0, justificatif.taille), 'pieceId' in justificatif ? justificatif.pieceId : justificatif.cleStockage]);
      }
      const cle = `${d.prefixe ?? 'entretien'}-justificatif:${lotId}:${e.sorte}:${randomUUID()}`;
      if (d.noter !== undefined) await d.noter({ lotId, ...ligne, cleIdempotence: cle }); else await noterMailEntretien({ lotId, ...ligne, cleIdempotence: cle, modele: null });
      await enFile({ cleIdempotence: cle, brouillonId, filId: null, repondAMessageId: null, voie: 'nouveau', a: [e.a], cc: [], cci: [],
        objet: c.objet, corps: c.corps, corpsHtml: c.corpsHtml, cibles: [bien], interne: false, horsGestion: false, rattachement: { ...RATTACHEMENT_BOITE_ANNEXE } as never },
        { id: auteur.id, libelle: auteur.libelle });
      envoyes += 1;
    } catch (x) { echecs += 1; console.warn('[entretiens] mail « justificatif reçu » non mis en file : %s', (x as Error)?.message ?? 'erreur'); }
  }
  (d.lancer ?? (() => { void import('../gestion/travailleurEnvoiReel').then((t) => t.lancerPasseEnFond()); }))();
  return { envoyes, echecs };
}

/** Le justificatif à joindre : la pièce choisie (du mail), LECTURE SEULE. */
export async function justificatifPiece(pieceId: number): Promise<JustificatifAJoindre | null> {
  const { rows } = await query<{ nom: string; type: string | null; taille: string | null }>(
    "SELECT coalesce(nullif(btrim(nom_fichier), ''), 'justificatif') AS nom, type_mime AS type, taille_octets::text AS taille FROM gestion_piece WHERE id = $1", [pieceId]);
  return rows[0] === undefined ? null : { pieceId, nom: rows[0].nom, typeMime: rows[0].type, taille: Number(rows[0].taille ?? 0) };
}
/** Le justificatif à joindre : le fichier téléversé, stocké par la dernière réalisation du bien (celle qui vient d'être enregistrée). LECTURE SEULE. */
export async function justificatifStocke(lotId: number): Promise<JustificatifAJoindre | null> {
  const { rows } = await query<{ cle: string | null; nom: string; type: string | null; taille: string | null }>(
    `SELECT facture_cle_stockage AS cle, facture_nom AS nom, facture_type AS type, facture_taille::text AS taille FROM gestion_lot_entretien_realisation
      WHERE lot_id = $1 AND facture_cle_stockage IS NOT NULL ORDER BY id DESC LIMIT 1`, [lotId]);
  const r = rows[0];
  return r === undefined || r.cle === null ? null : { cleStockage: r.cle, nom: r.nom, typeMime: r.type, taille: Number(r.taille ?? 0) };
}

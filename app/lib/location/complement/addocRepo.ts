/**
 * ══ 🔴🔴 LE DÉCOMPTE DE CHARGES ANNUEL, ENVOYÉ AUSSITÔT À ADDOC — L'ENVOI (Arno, 15/12/2026, après-midi) ════════════════════════════════════════════════════
 *
 * « Dès réception d'un document dans « Demande de décompte de charges annuelle » (à l'envoi du propriétaire, sans attendre la validation agence) : un mail à
 * Addoc, adresse réglable dans Location › Paramètres « Complément propriétaire » […] Journalisé, classé dans l'historique du bien, visible sur l'écran
 * Compléments (« Envoyé à Addoc le … »). En cas d'échec : alerte et bouton « Renvoyer à Addoc ». Jamais deux envois automatiques pour le même fichier. »
 *
 *   · l'adresse : la dernière réglée (566), sinon l'adresse par défaut ; un mail = un destinataire ; en recette, redirigé comme tout mail du complément ;
 *   · les fichiers : ceux du décompte de CETTE réponse (automatique) ou ceux à renvoyer ; trop lourds pour un mail : plusieurs, numérotés ;
 *   · le texte : le bien, le propriétaire, la date de l'AGO (si connue), les locataires en attente de restitution des 20 % (sortie validée « 20 % retenus »,
 *     occupations toujours sorties, aucune restitution en cours — la même règle que l'écran « 20 % à restituer ») ;
 *   · chaque fichier, chaque tentative : une ligne en ajout seul (566) ; UN SEUL envoi automatique par fichier (vérifié avant, garanti par l'index unique) ;
 *   · le mail parti : capturé dans la boîte Gestion et classé sur le bien ; journalisé (`mail_addoc`). Jamais d'exception.
 */
import 'server-only';
import { query } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';
import { colonneExisteMemo } from '../sondeLocation';
import { restitutionVingtDisponible, SQL_SANS_RESTITUTION_EN_COURS } from '../restitutionVingtRepo';
import { envoyerMailComplement, signatureGestion, type IssueMail, type MailComplement } from './envoi';
import { journaliser } from './demandeRepo';
import { repartirEnEnvois } from './recapitulatif';
import { ADRESSE_ADDOC_DEFAUT, htmlAddoc, objetAddoc, texteAddoc, verifierAdresseAddoc, type LocataireEnAttente } from './addoc';
import { CLE_PIECE_DECOMPTE } from './pieces';
import type { IssueClassement } from './boiteGestionRepo';

/** L'auteur d'un envoi automatique (le journal dit qui l'a fait). */
export const AUTEUR_ADDOC: Auteur = { id: null, libelle: 'Complément propriétaire (envoi automatique à Addoc)' };

/** La 566 est-elle appliquée ? */
export const addocEnBase = (): Promise<boolean> => colonneExisteMemo('location_complement_piece_addoc', 'piece_id');
const reglageEnBase = (): Promise<boolean> => colonneExisteMemo('location_complement_addoc', 'adresse');

export interface AdresseAddocLue { adresse: string | null; parDefaut: string; saisi: { le: string; par: string } | null; disponible: boolean }
/** L'adresse réglée (la dernière ligne), l'adresse par défaut, le dernier enregistrement. LECTURE SEULE. */
export async function lireAdresseAddoc(): Promise<AdresseAddocLue> {
  if (!(await reglageEnBase())) return { adresse: null, parDefaut: ADRESSE_ADDOC_DEFAUT, saisi: null, disponible: false };
  const { rows } = await query<{ adresse: string; le: string; par: string }>('SELECT adresse, pose_le::text AS le, pose_par AS par FROM location_complement_addoc ORDER BY id DESC LIMIT 1');
  const r = rows[0];
  return { adresse: r?.adresse ?? null, parDefaut: ADRESSE_ADDOC_DEFAUT, saisi: r === undefined ? null : { le: r.le, par: r.par }, disponible: true };
}
/** L'adresse à laquelle part le décompte. */
export async function adresseAddoc(): Promise<string> {
  return (await lireAdresseAddoc().catch(() => null))?.adresse ?? ADRESSE_ADDOC_DEFAUT;
}
/** Enregistrer l'adresse (vide : l'adresse par défaut) — chaque enregistrement est gardé (date, auteur), le dernier vaut. */
export async function enregistrerAdresseAddoc(brut: unknown, auteur: Auteur): Promise<{ etat: 'ok' } | { etat: 'refus'; motif: string } | { etat: 'sans_schema' }> {
  if (!(await reglageEnBase())) return { etat: 'sans_schema' };
  const v = verifierAdresseAddoc(brut);
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  const par = (auteur.libelle ?? '').trim() || 'administrateur';
  await query('INSERT INTO location_complement_addoc (adresse, pose_par) VALUES ($1, $2)', [v.adresse ?? ADRESSE_ADDOC_DEFAUT, par.slice(0, 200)]);
  return { etat: 'ok' };
}

/**
 * Les locataires EN ATTENTE de restitution des 20 % pour un bien : ses sorties validées « 20 % retenus » (468) dont les occupations sont toujours sorties et
 * sans restitution en cours (513) — la règle de l'écran « 20 % à restituer ». LECTURE SEULE ; [] sans la 468.
 */
export async function locatairesEnAttenteDeRestitution(lotId: number): Promise<LocataireEnAttente[]> {
  if (!(await colonneExisteMemo('gestion_location_sortie_validee', 'retenue_20'))) return [];
  const avec513 = await restitutionVingtDisponible();
  const { rows } = await query<{ date_sortie: string; noms: string[] | null }>(`SELECT s.date_sortie::text AS date_sortie,
      (SELECT array_agg(concat_ws(' ', nullif(btrim(l.nom), ''), nullif(btrim(l.prenom), '')) ORDER BY l.nom_normalise) FROM gestion_annuaire_occupation o JOIN gestion_annuaire_locataire l ON l.id = o.locataire_id
        WHERE o.id = ANY(s.occupation_ids)) AS noms
      FROM gestion_location_sortie_validee s
     WHERE s.lot_id = $1 AND s.retenue_20
       AND NOT EXISTS (SELECT 1 FROM gestion_annuaire_occupation o WHERE o.id = ANY(s.occupation_ids) AND o.sortie IS NULL)
       ${avec513 ? `AND ${SQL_SANS_RESTITUTION_EN_COURS}` : ''}
     ORDER BY s.date_sortie DESC, s.id DESC`, [lotId]);
  return rows.map((r) => ({ noms: (r.noms ?? []).filter((x) => typeof x === 'string' && x.trim() !== ''), dateSortie: r.date_sortie }));
}

export interface DepsAddoc {
  envoyer: (m: MailComplement) => Promise<IssueMail>;
  octets: (cleStockage: string) => Promise<Uint8Array | null>;
  adresse: () => Promise<string>;
  signature: () => Promise<string>;
  classer: (o: { gmailId: string | null | undefined; lotId: number | null; sorte: 'addoc' }) => Promise<IssueClassement>;
  /** 🔴🔴 (point 8) le détail du bien connu en base ; absent : l'adresse seule */
  detail?: (lotId: number) => Promise<string | null>;
}
export const DEPS_ADDOC: DepsAddoc = {
  envoyer: (m) => envoyerMailComplement(m),
  octets: async (cle) => (await import('./piecesRepo')).octetsPiece(cle),
  adresse: adresseAddoc,
  signature: () => signatureGestion(),
  classer: async (o) => (await import('./boiteGestionRepo')).classerSurLeBien(o),
  // 🔴🔴 (Arno, 15/12/2026, après-midi, point 8) le bien identifié : type, étage, lot, porte, annexes, locataire en place — seulement ce qui est connu
  detail: async (lotId) => (await import('./identificationBienRepo')).identificationDuBien(lotId),
};

export type IssueAddoc = { etat: 'envoye'; fichiers: number; mails: number } | { etat: 'echec'; motif: string } | { etat: 'rien'; motif: string };

/**
 * ENVOYER LE DÉCOMPTE À ADDOC. `reponseId` : les fichiers du décompte de cette réponse (l'envoi AUTOMATIQUE, à la réception) ; `pieceIds` : ceux à renvoyer
 * (« Renvoyer à Addoc »). Automatique : un fichier déjà envoyé (ou tenté) automatiquement ne repart jamais. Jamais d'exception.
 */
export async function envoyerDecompteAAddoc(o: { demandeId: number; reponseId?: number; pieceIds?: readonly number[]; automatique: boolean; auteur: Auteur },
  deps: DepsAddoc = DEPS_ADDOC): Promise<IssueAddoc> {
  try {
    if (!(await addocEnBase())) return { etat: 'rien', motif: 'L’envoi à Addoc attend la mise à jour de la base (migration 566).' };
    const { rows: dm } = await query<{ lot_id: string | null; public_nom: string | null; public_prenom: string | null; public_adresse: string | null }>(
      'SELECT lot_id::text AS lot_id, public_nom, public_prenom, public_adresse FROM location_complement_demande WHERE id = $1', [o.demandeId]);
    const d = dm[0];
    if (d === undefined) return { etat: 'rien', motif: 'Demande introuvable.' };
    const lotId = d.lot_id === null ? null : Number(d.lot_id);
    const params: unknown[] = [o.demandeId, CLE_PIECE_DECOMPTE];
    const filtre = o.reponseId !== undefined ? (params.push(o.reponseId), 'AND p.reponse_id = $3') : o.pieceIds !== undefined ? (params.push([...o.pieceIds]), 'AND p.id = ANY($3::bigint[])') : '';
    const { rows: pr } = await query<{ id: string; nom: string; type_mime: string; taille: number; cle_stockage: string; reponse_id: string }>(
      `SELECT p.id::text AS id, p.nom, p.type_mime, p.taille, p.cle_stockage, p.reponse_id::text AS reponse_id FROM location_complement_piece p
        WHERE p.demande_id = $1 AND p.cle = $2 ${filtre}
          ${o.automatique ? 'AND NOT EXISTS (SELECT 1 FROM location_complement_piece_addoc a WHERE a.piece_id = p.id AND a.automatique)' : ''}
        ORDER BY p.id`, params);
    if (pr.length === 0) return { etat: 'rien', motif: 'Aucun décompte à envoyer à Addoc.' };
    // la date de l'AGO qui l'a validé : celle de la réponse qui porte ce décompte
    const { rows: rv } = await query<{ ago: string | null }>(`SELECT valeurs ->> 'decompteAgo' AS ago FROM location_complement_reponse WHERE id = $1`, [Number(pr[0]!.reponse_id)]);
    const dateAgo = typeof rv[0]?.ago === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rv[0].ago) ? rv[0].ago : null;
    const locataires = lotId === null ? [] : await locatairesEnAttenteDeRestitution(lotId).catch(() => []);
    const detail = lotId === null || deps.detail === undefined ? null : await deps.detail(lotId).catch(() => null);
    const a = await deps.adresse();
    const signature = await deps.signature().catch(() => '');
    const noter = async (pieceIds: readonly number[], etat: 'envoye' | 'echec', motif: string | null, messageId: number | null): Promise<void> => {
      for (const id of pieceIds) {
        await query(`INSERT INTO location_complement_piece_addoc (piece_id, demande_id, etat, automatique, destinataire, motif, message_id, auteur_id, auteur_libelle)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (piece_id) WHERE automatique DO NOTHING`,
          [id, o.demandeId, etat, o.automatique, a.slice(0, 320), motif === null ? null : motif.slice(0, 300), messageId, o.auteur.id, (o.auteur.libelle.trim() || 'Complément propriétaire').slice(0, 200)]);
      }
    };
    // les octets de chaque fichier ; un fichier illisible sur le stockage : en échec (« Renvoyer à Addoc » le reprendra)
    const fichiers: { id: number; nom: string; typeMime: string; taille: number; octets: Buffer }[] = [];
    for (const p of pr) {
      const octets = await deps.octets(p.cle_stockage).catch(() => null);
      if (octets === null) await noter([Number(p.id)], 'echec', 'fichier illisible sur le stockage', null);
      else fichiers.push({ id: Number(p.id), nom: p.nom, typeMime: p.type_mime, taille: Number(p.taille), octets: Buffer.from(octets) });
    }
    if (fichiers.length === 0) {
      await journaliser((s, x) => query(s, x), { demandeId: o.demandeId, evenement: 'mail_addoc', resultat: 'echec', auteur: o.auteur,
        detail: { automatique: o.automatique, motif: 'fichier illisible sur le stockage', pieces: pr.map((p) => Number(p.id)) } });
      return { etat: 'echec', motif: 'Le décompte est illisible sur le stockage : rien n’est parti à Addoc.' };
    }
    const groupes = repartirEnEnvois(fichiers);
    const total = groupes.length;
    let echec: string | null = null;
    for (let i = 0; i < total; i++) {
      const g = groupes[i]!;
      const partie = total > 1 ? { index: i + 1, total } : undefined;
      const donnees = { adresse: d.public_adresse, detail, proprietaire: { nom: d.public_nom, prenom: d.public_prenom }, dateAgo, locataires, fichiers: g.map((f) => f.nom),
        ...(partie !== undefined ? { partie } : {}) };
      // 🔴 un mail = un destinataire : Addoc seul
      const r = await deps.envoyer({ a: [a], objet: objetAddoc(donnees), texte: texteAddoc(donnees), html: htmlAddoc(donnees, signature),
        pieces: g.map((f) => ({ nom: f.nom, typeMime: f.typeMime, octets: f.octets })) });
      const boite = r.ok && r.gmailId ? await deps.classer({ gmailId: r.gmailId, lotId, sorte: 'addoc' }).catch(() => null) : null;
      await noter(g.map((f) => f.id), r.ok ? 'envoye' : 'echec', r.ok ? null : r.motif, boite?.messageId ?? null);
      await journaliser((s, x) => query(s, x), { demandeId: o.demandeId, evenement: 'mail_addoc', resultat: r.ok ? 'envoye' : 'echec', auteur: o.auteur,
        detail: { automatique: o.automatique, pieces: g.map((f) => f.id), ...(r.ok ? { a: r.a } : { motif: r.motif.slice(0, 300) }), ...(partie !== undefined ? { partie: `${partie.index}/${total}` } : {}),
          ...(boite !== null ? { boite } : {}) } });
      if (!r.ok) echec = r.motif;
    }
    return echec === null ? { etat: 'envoye', fichiers: fichiers.length, mails: total } : { etat: 'echec', motif: echec };
  } catch (e) {
    return { etat: 'echec', motif: (e as Error)?.message || 'erreur inattendue' };
  }
}

/**
 * « Renvoyer à Addoc » (et « Envoyer à Addoc » d'un décompte jamais transmis) : les fichiers du décompte de la demande dont le DERNIER envoi est en échec, ou
 * qui n'ont jamais été envoyés — tous ensemble, au nom du collaborateur.
 */
export async function renvoyerAAddoc(demandeId: number, auteur: Auteur, deps: DepsAddoc = DEPS_ADDOC): Promise<{ etat: 'ok'; data: IssueAddoc } | { etat: 'refus'; motif: string }> {
  if (!(await addocEnBase())) return { etat: 'refus', motif: 'L’envoi à Addoc attend la mise à jour de la base (migration 566).' };
  const { rows } = await query<{ id: string }>(`SELECT p.id::text AS id FROM location_complement_piece p
    LEFT JOIN LATERAL (SELECT a.etat FROM location_complement_piece_addoc a WHERE a.piece_id = p.id ORDER BY a.le DESC, a.id DESC LIMIT 1) x ON true
    WHERE p.demande_id = $1 AND p.cle = $2 AND (x.etat IS NULL OR x.etat = 'echec') ORDER BY p.id`, [demandeId, CLE_PIECE_DECOMPTE]);
  if (rows.length === 0) return { etat: 'refus', motif: 'Aucun décompte à renvoyer : tout est déjà parti à Addoc.' };
  const r = await envoyerDecompteAAddoc({ demandeId, pieceIds: rows.map((x) => Number(x.id)), automatique: false, auteur }, deps);
  return r.etat === 'envoye' ? { etat: 'ok', data: r } : { etat: 'refus', motif: r.etat === 'echec' ? `L’envoi à Addoc a échoué : ${r.motif}` : r.motif };
}

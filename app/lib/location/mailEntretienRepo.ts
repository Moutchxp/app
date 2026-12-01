import { query } from '../db/client';
import { conditionCoordonneeVivante } from '../gestion/coordonneeVivante';
import { SQL_MESSAGE_DE_L_ENVOI } from '../gestion/envoiCiblesRepo';
import { refusUnLocataireParMail } from './mailVingtPourcent';
import { colonneExisteMemo } from './sondeLocation';
import type { CleModeleEntretien } from './mailEntretien';
import type { MailVingtEnvoye } from './vingtPourcent';

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS — LA BOÎTE ANNEXE D'UNE LIGNE (bien × locataire), CÔTÉ SERVEUR (Arno, 01/12/2026, 11h34). IMPUR (base). ══════════════
 * Le modèle exact du « 20 % à restituer » (515) : la règle « un mail = un locataire » relue en base (les adresses des locataires EN PLACE du bien), le bien
 * de la ligne pour seule cible (« ce mail + futurs échanges » : les réponses en héritent), le lien envoi ↔ ligne (528), les mails réellement partis, les
 * pièces jointes REÇUES dans les conversations de la ligne (le repère « Pièce jointe reçue — facture ? »).
 */
export const mailsEntretienDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_location_mail_entretien', 'cle_idempotence');

/** Les adresses encore valables de chaque locataire EN PLACE du bien (une liste par locataire). LECTURE SEULE. */
export async function adressesDesLocatairesDuBien(lotId: number): Promise<Map<number, string[]>> {
  const vivante = await conditionCoordonneeVivante('c');
  const { rows } = await query<{ loc: string; adresse: string | null }>(
    `SELECT o.locataire_id::text AS loc, nullif(btrim(coalesce(c.valeur_brute, c.valeur)), '') AS adresse
       FROM gestion_annuaire_occupation o
       LEFT JOIN gestion_annuaire_contact c ON c.sujet = 'locataire' AND c.sujet_id = o.locataire_id AND c.sorte = 'email' AND c.absent_le IS NULL${vivante}
      WHERE o.lot_id = $1 AND o.sortie IS NULL AND o.absent_le IS NULL`, [lotId]);
  const par = new Map<number, string[]>();
  for (const r of rows) {
    const l = par.get(Number(r.loc)) ?? [];
    if (r.adresse !== null) l.push(r.adresse);
    par.set(Number(r.loc), l);
  }
  return par;
}

/** Le refus (motif) d'un mail parti de la boîte d'une ligne, ou `null` : le locataire est en place dans ce bien, et un mail ne s'adresse qu'à un locataire. */
export async function refusMailEntretien(lotId: number, locataireId: number, destinataires: readonly string[]): Promise<string | null> {
  const par = await adressesDesLocatairesDuBien(lotId);
  if (!par.has(locataireId)) return 'Ce locataire n’est plus en place dans ce bien : le mail n’est pas envoyé.';
  return refusUnLocataireParMail([...par.values()], destinataires);
}

/** LE bien de la ligne (sa clé WIPPIMMO, son adresse) : la seule cible d'un mail parti de la boîte de la ligne. `null` : bien introuvable. LECTURE SEULE. */
export async function cibleDuBien(lotId: number): Promise<{ sorte: 'lot'; cle: string | null; id: number; libelle: string } | null> {
  const { rows } = await query<{ id: string; cle: string | null; libelle: string | null }>(
    `SELECT lo.id::text, lo.wippimmo_id::text AS cle, nullif(concat_ws(', ', lo.adresse, nullif(concat_ws(' ', lo.code_postal, lo.commune), '')), '') AS libelle
       FROM gestion_annuaire_lot lo WHERE lo.id = $1`, [lotId]);
  const r = rows[0];
  return r === undefined ? null : { sorte: 'lot', cle: r.cle, id: Number(r.id), libelle: r.libelle ?? `Bien ${r.id}` };
}

/** À la demande d'envoi (route `envois`, après le contrôle) : le lien envoi ↔ ligne. Sans la 528 : rien. Ne lève jamais. */
export async function noterMailEntretien(o: { lotId: number; locataireId: number; cleIdempotence: string; modele: CleModeleEntretien | null; origine?: 'manuel' | 'automatique' }): Promise<void> {
  try {
    if (!(await mailsEntretienDisponible())) return;
    await query(`INSERT INTO gestion_location_mail_entretien (lot_id, locataire_id, cle_idempotence, modele, origine) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (cle_idempotence) DO NOTHING`,
      [o.lotId, o.locataireId, o.cleIdempotence, o.modele, o.origine ?? 'manuel']);
  } catch (e) { console.warn('[entretiens] lien du mail non noté : %s', (e as Error)?.message ?? 'erreur'); }
}

/**
 * Les mails RÉELLEMENT PARTIS de la boîte de chaque ligne (clé « bien-locataire ») : l'envoi de même clé est « envoye » et n'est pas une simulation de la
 * recette (« recette-… ») — la règle du 20 % (`mailsEnvoyesDesSorties`). Le lien vers le mail dès la relève. Sans la 528 : rien. LECTURE SEULE.
 */
export async function mailsEnvoyesDesLignes(lots: readonly number[]): Promise<Map<string, MailVingtEnvoye[]>> {
  const out = new Map<string, MailVingtEnvoye[]>();
  if (lots.length === 0 || !(await mailsEntretienDisponible())) return out;
  const { rows } = await query<{ cle: string; modele: string | null; le: string; a: unknown; cc: unknown; cci: unknown; message: string | null; fil: string | null }>(
    `SELECT x.cle, x.modele, x.le, x.a, x.cc, x.cci, m.id::text AS message, m.fil_id::text AS fil
       FROM (SELECT l.lot_id::text || '-' || l.locataire_id::text AS cle, l.modele, to_char(e.parti_le AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD"T"HH24:MI') AS le,
                    e.dest_a AS a, e.dest_cc AS cc, e.dest_cci AS cci, ${SQL_MESSAGE_DE_L_ENVOI} AS message_id, e.parti_le
               FROM gestion_location_mail_entretien l JOIN gestion_envoi e ON e.cle_idempotence = l.cle_idempotence
              WHERE l.lot_id = ANY($1::bigint[]) AND e.etat = 'envoye' AND e.parti_le IS NOT NULL
                AND coalesce(e.gmail_message_id, '') NOT LIKE 'recette-%') x
       LEFT JOIN gestion_message m ON m.id = x.message_id
      ORDER BY x.parti_le, x.cle`, [[...lots]]);
  const liste = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
  for (const r of rows) {
    const l = out.get(r.cle) ?? [];
    l.push({ le: r.le, a: liste(r.a), copies: liste(r.cc).length + liste(r.cci).length, modele: r.modele,
      lien: r.message !== null && r.fil !== null ? `/admin/gestion?fil=${r.fil}&message=${r.message}` : null,
      messageId: r.message !== null ? Number(r.message) : null, filId: r.fil !== null ? Number(r.fil) : null });
    out.set(r.cle, l);
  }
  return out;
}

/**
 * 🔴 (Arno, 01/12/2026, point 9) les pièces jointes des mails REÇUS dans les conversations des lignes (un mail déplacé vers une autre carte ou exclu n'y est
 * pas, comme le compte des échanges) : « Pièce jointe reçue — facture ? ». LECTURE SEULE.
 */
export async function piecesRecuesDesFils(filIds: readonly number[]): Promise<{ pieceId: number; nom: string; filId: number; messageId: number; recuLe: string | null }[]> {
  if (filIds.length === 0) return [];
  const { rows } = await query<{ piece: string; nom: string; fil: string; message: string; le: string | null }>(
    `SELECT p.id::text AS piece, coalesce(nullif(btrim(p.nom_fichier), ''), 'pièce ' || p.id) AS nom, m.fil_id::text AS fil, m.id::text AS message,
            to_char(m.recu_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY') AS le
       FROM gestion_piece p JOIN gestion_message m ON m.id = p.message_id
      WHERE m.fil_id = ANY($1::bigint[]) AND m.sens = 'recu' AND m.exclu_le IS NULL
        AND NOT EXISTS (SELECT 1 FROM gestion_affectation am WHERE am.message_id = m.id AND am.actif)
      ORDER BY m.recu_le DESC NULLS LAST, p.id DESC`, [[...filIds]]);
  return rows.map((r) => ({ pieceId: Number(r.piece), nom: r.nom, filId: Number(r.fil), messageId: Number(r.message), recuLe: r.le }));
}

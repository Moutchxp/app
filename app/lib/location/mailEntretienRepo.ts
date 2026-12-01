import { query, withTransaction } from '../db/client';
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

/** 🔴 (01/12/2026, 16h20) le destinataire d'une ligne : un locataire en place, ou le propriétaire d'un bien VACANT. */
export type DestinataireLigne = { sorte: 'locataire' | 'proprietaire'; id: number };
export const migration533 = (): Promise<boolean> => colonneExisteMemo('gestion_location_mail_entretien', 'proprietaire_id');

/** Le bien est-il vacant (aucune occupation en cours) ? LECTURE SEULE. */
export async function bienVacant(lotId: number): Promise<boolean> {
  const { rows } = await query<{ n: string }>('SELECT count(*)::text AS n FROM gestion_annuaire_occupation WHERE lot_id = $1 AND sortie IS NULL AND absent_le IS NULL', [lotId]);
  return Number(rows[0]?.n ?? 0) === 0;
}
/** Les adresses encore valables de chaque PROPRIÉTAIRE du bien (titulaire et indivision en cours). LECTURE SEULE. */
export async function adressesDesProprietairesDuBien(lotId: number): Promise<Map<number, string[]>> {
  const vivante = await conditionCoordonneeVivante('c');
  const indivision = await colonneExisteMemo('gestion_annuaire_lot_proprietaire', 'proprietaire_id');
  const { rows } = await query<{ pid: string; adresse: string | null }>(
    `SELECT x.pid::text AS pid, nullif(btrim(coalesce(c.valeur_brute, c.valeur)), '') AS adresse
       FROM (SELECT proprietaire_id AS pid FROM gestion_annuaire_lot WHERE id = $1 AND proprietaire_id IS NOT NULL
             ${indivision ? 'UNION SELECT proprietaire_id FROM gestion_annuaire_lot_proprietaire WHERE lot_id = $1 AND jusqu_a IS NULL' : ''}) x
       LEFT JOIN gestion_annuaire_contact c ON c.sujet = 'proprietaire' AND c.sujet_id = x.pid AND c.sorte = 'email' AND c.absent_le IS NULL${vivante}`, [lotId]);
  const par = new Map<number, string[]>();
  for (const r of rows) { const l = par.get(Number(r.pid)) ?? []; if (r.adresse !== null) l.push(r.adresse); par.set(Number(r.pid), l); }
  return par;
}

/**
 * Le refus (motif) d'un mail parti de la boîte d'une ligne, ou `null` : le locataire est en place dans ce bien — ou, 🔴 (16h20), le propriétaire est celui
 * d'un bien VACANT — et un mail ne s'adresse qu'à UN destinataire (un locataire, ou un propriétaire).
 */
export async function refusMailEntretien(lotId: number, dest: number | DestinataireLigne, destinataires: readonly string[],
  /** 🔴 (18h04) « Demande au propriétaire » : le propriétaire d'un bien LOUÉ aussi */ o: { memeLoue?: boolean } = {}): Promise<string | null> {
  const d: DestinataireLigne = typeof dest === 'number' ? { sorte: 'locataire', id: dest } : dest;
  if (d.sorte === 'proprietaire') {
    if (o.memeLoue !== true && !(await bienVacant(lotId))) return 'Ce bien n’est plus vacant : les mails d’entretien s’adressent désormais à ses locataires. Le mail n’est pas envoyé.';
    const par = await adressesDesProprietairesDuBien(lotId);
    if (!par.has(d.id)) return 'Ce propriétaire n’est plus celui de ce bien : le mail n’est pas envoyé.';
    return refusUnLocataireParMail([...par.values()], destinataires);
  }
  const par = await adressesDesLocatairesDuBien(lotId);
  if (!par.has(d.id)) return 'Ce locataire n’est plus en place dans ce bien : le mail n’est pas envoyé.';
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
export async function noterMailEntretien(o: { lotId: number; locataireId?: number | null; proprietaireId?: number | null; cleIdempotence: string; modele: CleModeleEntretien | null; origine?: 'manuel' | 'automatique' }): Promise<void> {
  try {
    if (!(await mailsEntretienDisponible())) return;
    // 🔴 (16h20) un propriétaire destinataire : seulement avec la 533 (sans elle, rien n'est écrit — la colonne n'existe pas)
    const pid = o.proprietaireId ?? null;
    if (pid !== null && !(await migration533())) return;
    const ecrire = (modele: CleModeleEntretien | null) => (pid !== null
      ? query(`INSERT INTO gestion_location_mail_entretien (lot_id, proprietaire_id, cle_idempotence, modele, origine) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (cle_idempotence) DO NOTHING`,
        [o.lotId, pid, o.cleIdempotence, modele, o.origine ?? 'manuel'])
      : query(`INSERT INTO gestion_location_mail_entretien (lot_id, locataire_id, cle_idempotence, modele, origine) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (cle_idempotence) DO NOTHING`,
        [o.lotId, o.locataireId, o.cleIdempotence, modele, o.origine ?? 'manuel']));
    // 🔴 (01/12/2026, 15h54) un modèle plus récent que la contrainte de la base (sans la 532) : le mail reste rattaché à SA ligne, noté « message libre »
    await ecrire(o.modele).catch(async (e: unknown) => {
      if (o.modele !== null && /modele_chk|check constraint/i.test((e as Error)?.message ?? '')) { await ecrire(null); return; }
      throw e;
    });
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
       FROM (SELECT l.lot_id::text || '-' || ${(await migration533()) ? "coalesce(l.locataire_id::text, 'p' || l.proprietaire_id::text)" : 'l.locataire_id::text'} AS cle, l.modele, to_char(e.parti_le AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD"T"HH24:MI') AS le,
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

/** 🔴 (lot F2) les résultats d'un appel noté (531). */
export const RESULTATS_APPEL = ['joint', 'messagerie', 'injoignable', 'promet_facture'] as const;
// 🔴 (Arno, 01/12/2026, 14h59) le libellé change (« a laissé un message »), la donnée reste `messagerie`
const MOT_RESULTAT: Record<string, string> = { joint: 'joint', messagerie: 'a laissé un message', injoignable: 'injoignable', promet_facture: 'promet d’envoyer la facture' };
export const appelDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_location_appel_entretien', 'resultat');

/**
 * 🔴🔴 (Arno, 01/12/2026, 14h07, lot F2) « NOTER UN APPEL » sur une ligne du suivi : contrôles AVANT toute écriture (bien et locataire en place, date et heure
 * lisibles et pas dans le futur, résultat de la liste, commentaire ≤ 2 000 caractères) ; puis, dans UNE transaction, l'appel (531, ajout seul) et sa ligne
 * au journal du bien (l'historique du bien), avec l'auteur de la session. Rien ne s'efface.
 */
export async function noterAppelEntretien(brut: { lotId?: unknown; locataireId?: unknown; proprietaireId?: unknown; appeleLe?: unknown; resultat?: unknown; commentaire?: unknown },
  auteur: { id: number | null; libelle: string }, maintenant: Date = new Date()): Promise<{ etat: 'ok' } | { etat: 'refus'; motif: string } | { etat: 'sans_schema'; motif: string }> {
  const n = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null);
  const lotId = n(brut.lotId); const locataireId = n(brut.locataireId); const proprietaireId = n(brut.proprietaireId);
  if (lotId === null || (locataireId === null) === (proprietaireId === null)) return { etat: 'refus', motif: 'Ligne non désignée.' };
  const quand = typeof brut.appeleLe === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(brut.appeleLe) ? brut.appeleLe : null;
  if (quand === null) return { etat: 'refus', motif: 'La date et l’heure de l’appel sont obligatoires.' };
  const resultat = typeof brut.resultat === 'string' && (RESULTATS_APPEL as readonly string[]).includes(brut.resultat) ? brut.resultat : null;
  if (resultat === null) return { etat: 'refus', motif: 'Choisissez le résultat de l’appel.' };
  const commentaire = typeof brut.commentaire === 'string' && brut.commentaire.trim() !== '' ? brut.commentaire.trim() : null;
  if (commentaire !== null && commentaire.length > 2000) return { etat: 'refus', motif: 'Le commentaire dépasse 2 000 caractères.' };
  if (!(await appelDisponible())) return { etat: 'sans_schema', motif: 'Mise à jour de la base à appliquer (migration 531) : l’appel n’est pas enregistré.' };
  const { rows: f } = await query<{ futur: boolean }>(`SELECT ($1::timestamp AT TIME ZONE 'Europe/Paris') > $2::timestamptz + interval '5 minutes' AS futur`, [quand, maintenant.toISOString()]);
  if (f[0]?.futur === true) return { etat: 'refus', motif: 'La date de l’appel ne peut pas être dans le futur.' };
  // 🔴 (16h20) un PROPRIÉTAIRE (bien vacant) : seulement avec la 533, et s'il est bien celui de ce bien vacant
  if (proprietaireId !== null) {
    if (!(await migration533())) return { etat: 'sans_schema', motif: 'Mise à jour de la base à appliquer (migration 533) : l’appel au propriétaire n’est pas enregistré.' };
    if (!(await bienVacant(lotId)) || !(await adressesDesProprietairesDuBien(lotId)).has(proprietaireId)) return { etat: 'refus', motif: 'Ce propriétaire n’est pas celui d’un bien vacant : rien n’est enregistré.' };
  } else if (!(await adressesDesLocatairesDuBien(lotId)).has(locataireId!)) return { etat: 'refus', motif: 'Ce locataire n’est plus en place dans ce bien : rien n’est enregistré.' };
  const { rows: nom } = await query<{ nom: string }>(proprietaireId !== null
    ? `SELECT coalesce(nullif(btrim(nom_complet), ''), nullif(btrim(concat_ws(' ', nullif(btrim(prenom), ''), nom)), ''), '—') AS nom FROM gestion_annuaire_proprietaire WHERE id = $1`
    : `SELECT coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(prenom), ''), nom)), ''), '—') AS nom FROM gestion_annuaire_locataire WHERE id = $1`, [proprietaireId ?? locataireId]);
  await withTransaction(async (q) => {
    if (proprietaireId !== null) {
      await q(`INSERT INTO gestion_location_appel_entretien (lot_id, proprietaire_id, appele_le, resultat, commentaire, saisi_par, saisi_par_libelle)
        VALUES ($1, $2, $3::timestamp AT TIME ZONE 'Europe/Paris', $4, $5, $6, $7)`, [lotId, proprietaireId, quand, resultat, commentaire, auteur.id, auteur.libelle]);
    } else {
      await q(`INSERT INTO gestion_location_appel_entretien (lot_id, locataire_id, appele_le, resultat, commentaire, saisi_par, saisi_par_libelle)
        VALUES ($1, $2, $3::timestamp AT TIME ZONE 'Europe/Paris', $4, $5, $6, $7)`, [lotId, locataireId, quand, resultat, commentaire, auteur.id, auteur.libelle]);
    }
    await q(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, 'location_entretien_appel', $2, $3, $4)`,
      [lotId, `appel au ${proprietaireId !== null ? 'propriétaire' : 'locataire'} ${nom[0]?.nom ?? ''} le ${quand.slice(8, 10)}/${quand.slice(5, 7)}/${quand.slice(0, 4)} à ${quand.slice(11, 16)} (entretien) : ${MOT_RESULTAT[resultat]}${commentaire !== null ? ` — ${commentaire}` : ''}`,
        auteur.id, auteur.libelle]);
  });
  return { etat: 'ok' };
}

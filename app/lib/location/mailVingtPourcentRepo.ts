import { mailsDeLaBoite } from '../gestion/boitesAnnexesRepo';
import { query } from '../db/client';
import { conditionCoordonneeVivante } from '../gestion/coordonneeVivante';
import { adressesVisibles, refusUnLocataireParMail, type CleMarqueVingt, type ReponseAuMail } from './mailVingtPourcent';
import { colonneExisteMemo } from './sondeLocation';
import { SQL_MESSAGE_DE_L_ENVOI } from '../gestion/envoiCiblesRepo';
import type { MailVingtEnvoye } from './vingtPourcent';

/**
 * ══ 🔴🔴 « UN MAIL PAR LOCATAIRE » — LE CONTRÔLE DU SERVEUR (Arno, 25/11/2026, décision 2A). IMPUR (base), LECTURE SEULE. ═════════════════════════════
 * Pour un mail parti de l'écran « 20 % à restituer » (marque `vingtPourcent: { sortieId }`), le serveur relit LUI-MÊME les adresses encore valables de
 * chaque locataire de la sortie (jamais une liste venue du navigateur) et applique `refusUnLocataireParMail`. Les autres mails ne passent pas ici.
 */
export async function adressesDesLocatairesDeLaSortie(sortieId: number): Promise<string[][]> {
  const vivante = await conditionCoordonneeVivante('c');
  const { rows } = await query<{ locataire: string; adresse: string | null }>(
    `SELECT o.locataire_id::text AS locataire, nullif(btrim(coalesce(c.valeur_brute, c.valeur)), '') AS adresse
       FROM gestion_location_sortie_validee s
       JOIN gestion_annuaire_occupation o ON o.id = ANY(s.occupation_ids)
       LEFT JOIN gestion_annuaire_contact c ON c.sujet = 'locataire' AND c.sujet_id = o.locataire_id AND c.sorte = 'email' AND c.absent_le IS NULL${vivante}
      WHERE s.id = $1`, [sortieId]);
  const par = new Map<string, string[]>();
  for (const r of rows) {
    const l = par.get(r.locataire) ?? [];
    if (r.adresse !== null) l.push(r.adresse);
    par.set(r.locataire, l);
  }
  return [...par.values()];
}

/** Le refus (motif) d'un mail parti de l'écran « 20 % à restituer », ou `null`. `reponse` : 🔴 (03/12/2026) la réponse relue (`reponseRelue`). */
export async function refusMailVingtPourcent(sortieId: number, destinataires: readonly string[], reponse: ReponseAuMail | null = null): Promise<string | null> {
  return refusUnLocataireParMail(await adressesDesLocatairesDeLaSortie(sortieId), destinataires, reponse);
}

/**
 * 🔴🔴 (Arno, 03/12/2026, choix a) AU SERVEUR : la voie de l'envoi et les adresses VISIBLES du mail auquel il répond, RELUES en base (expéditeur, Répondre-à,
 * À, Cc — jamais une liste venue du navigateur). `null` : pas une réponse (mail neuf, modèle, transfert : la règle entière). Mail d'origine introuvable :
 * `visibles: null` — la règle entière aussi. LECTURE SEULE.
 */
export async function reponseRelue(voie: string | null, repondAMessageId: number | null): Promise<ReponseAuMail | null> {
  if ((voie !== 'repondre' && voie !== 'repondre_tous') || repondAMessageId === null) return null;
  type A = { adresse: string }[] | null;
  const { rows } = await query<{ de: string | null; repondre_a: A; dest_a: A; dest_cc: A; destinataires: string | null }>(
    'SELECT de_adresse AS de, repondre_a, dest_a, dest_cc, destinataires FROM gestion_message WHERE id = $1', [repondAMessageId]);
  const m = rows[0];
  if (m === undefined) return { voie, visibles: null };
  return { voie, visibles: adressesVisibles({ de: m.de, repondreA: m.repondre_a, destA: m.dest_a, destCc: m.dest_cc, destinatairesFondus: m.destinataires }) };
}

/**
 * 🔴🔴 Arno (25/11/2026) — « il faut une traçabilité depuis le préavis de ce locataire, pour que le bien soit clairement identifié du début du préavis
 * jusqu'à la restitution finale » : LE bien d'un mail parti d'une ligne, relu par le serveur sur la SORTIE VALIDÉE (`lot_id` posé à la validation, jamais
 * recalculé : ni l'adresse, ni le bail en cours — un logement reloué entre-temps garde son identité). `null` : sortie introuvable. LECTURE SEULE.
 */
export async function cibleDeLaSortie(sortieId: number): Promise<{ sorte: 'lot'; cle: string | null; id: number; libelle: string } | null> {
  const { rows } = await query<{ id: string; cle: string | null; libelle: string | null }>(
    `SELECT lo.id::text, lo.wippimmo_id::text AS cle,
            nullif(concat_ws(', ', lo.adresse, nullif(concat_ws(' ', lo.code_postal, lo.commune), '')), '') AS libelle
       FROM gestion_location_sortie_validee s JOIN gestion_annuaire_lot lo ON lo.id = s.lot_id WHERE s.id = $1`, [sortieId]);
  const r = rows[0];
  return r === undefined ? null : { sorte: 'lot', cle: r.cle, id: Number(r.id), libelle: r.libelle ?? `Bien ${r.id}` };
}

/**
 * 🔴🔴 Arno (25/11/2026) — « combien de mails ont été échangés » : par fil, le nombre de mails (envoyés + reçus) et le dernier (Paris), comptés comme la
 * conversation de la boîte Gestion les montre (`lireMessagesDuFil` : un mail déplacé vers une autre carte n'y est plus). LECTURE SEULE.
 */
export async function comptesDesFils(filIds: readonly number[]): Promise<Map<number, { nombre: number; dernierLe: string | null }>> {
  const out = new Map<number, { nombre: number; dernierLe: string | null }>();
  if (filIds.length === 0) return out;
  const { rows } = await query<{ fil: string; nombre: string; dernier: string | null }>(
    `SELECT m.fil_id::text AS fil, count(*)::text AS nombre, to_char(max(m.recu_le) AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD"T"HH24:MI') AS dernier
       FROM gestion_message m
      WHERE m.fil_id = ANY($1::bigint[])
        AND NOT EXISTS (SELECT 1 FROM gestion_affectation am WHERE am.message_id = m.id AND am.actif)
      GROUP BY m.fil_id`, [[...filIds]]);
  for (const r of rows) out.set(Number(r.fil), { nombre: Number(r.nombre), dernierLe: r.dernier });
  return out;
}

// ══ 🔴🔴 Arno (25/11/2026) — « x mail(s) envoyé(s) depuis cette page » (migration 515) ══════════════════════════════════════════════════════════════
export const mailsVingtDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_location_mail_vingt', 'cle_idempotence');

/** À la demande d'envoi (route `envois`, après le contrôle « un mail par locataire ») : le lien envoi ↔ ligne. Sans la 515 : rien. Ne lève jamais. */
export async function noterMailVingt(o: { sortieId: number; cleIdempotence: string; modele: CleMarqueVingt | null }): Promise<void> {
  try {
    if (!(await mailsVingtDisponible())) return;
    await query(`INSERT INTO gestion_location_mail_vingt (sortie_validee_id, cle_idempotence, modele) VALUES ($1, $2, $3) ON CONFLICT (cle_idempotence) DO NOTHING`,
      [o.sortieId, o.cleIdempotence, o.modele]);
  } catch (e) { console.warn('[20 % à restituer] lien du mail non noté : %s', (e as Error)?.message ?? 'erreur'); }
}

/**
 * Les mails RÉELLEMENT PARTIS du module de chaque ligne : l'envoi de même clé est « envoye », et il n'est pas une SIMULATION de la recette (le verrou réseau
 * répond à un envoi intercepté par un identifiant Gmail « recette-… » : intercepté, il n'est pas parti, il ne compte pas). Ni brouillon, ni envoi en file
 * ou en échec. Le lien vers le mail : dès que la relève l'a capturé (le même rapprochement que les cibles d'envoi). Sans la 515 : rien. LECTURE SEULE.
 */
export async function mailsEnvoyesDesSorties(sortieIds: readonly number[]): Promise<Map<number, MailVingtEnvoye[]>> {
  // 🔴🔴 (Arno, 01/12/2026, 19h09) le mécanisme COMMUN des boîtes annexes (`gestion/boitesAnnexesRepo`) : plus de copie par module
  if (!(await mailsVingtDisponible())) return new Map();
  const parCle = await mailsDeLaBoite('vingt_pourcent', sortieIds);
  return new Map([...parCle].map(([cle, ms]) => [Number(cle), ms]));
}

/**
 * 🔴🔴 Arno (30/11/2026, 21h08) — « une enveloppe en rouge […] si dans cet espace mail au moins un mail n'a pas été ouvert » : par fil, les mails REÇUS (pas
 * envoyés par nous) que la boîte dit non lus (`nonLus` : les messages non lus de Gmail, rapprochés par `nonLusGmail` — le lu / non lu unique de l'équipe),
 * comptés comme la conversation les montre (un mail déplacé vers une autre carte n'y est plus, comme `comptesDesFils`). LECTURE SEULE.
 */
export async function recusNonLusDesFils(filIds: readonly number[], nonLus: ReadonlySet<number>): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  if (filIds.length === 0 || nonLus.size === 0) return out;
  const { rows } = await query<{ fil: string; n: string }>(
    `SELECT m.fil_id::text AS fil, count(*)::text AS n
       FROM gestion_message m
      WHERE m.fil_id = ANY($1::bigint[]) AND m.sens = 'recu' AND m.id = ANY($2::bigint[])
        AND NOT EXISTS (SELECT 1 FROM gestion_affectation am WHERE am.message_id = m.id AND am.actif)
      GROUP BY m.fil_id`, [[...filIds], [...nonLus]]);
  for (const r of rows) out.set(Number(r.fil), Number(r.n));
  return out;
}

/**
 * 🔴 (Arno, 30/11/2026, après 21h08) les mails REÇUS des fils de la conversation des lignes, avec ce qu'il faut pour demander leur état à Gmail (Message-ID,
 * fil Gmail s'il est connu) ; un mail déplacé vers une autre carte ou exclu n'y est pas (comme le compte des échanges). LECTURE SEULE.
 */
export async function recusDesFils(filIds: readonly number[]): Promise<{ id: number; fil: number; messageIdRfc: string | null; threadId: string | null }[]> {
  if (filIds.length === 0) return [];
  const { rows } = await query<{ id: string; fil: string; rfc: string | null; fil_gmail: string | null }>(
    `SELECT m.id::text, m.fil_id::text AS fil, m.message_id AS rfc, m.gmail_thread_id AS fil_gmail
       FROM gestion_message m
      WHERE m.fil_id = ANY($1::bigint[]) AND m.sens = 'recu' AND m.exclu_le IS NULL
        AND NOT EXISTS (SELECT 1 FROM gestion_affectation am WHERE am.message_id = m.id AND am.actif)`, [[...filIds]]);
  return rows.map((r) => ({ id: Number(r.id), fil: Number(r.fil), messageIdRfc: r.rfc, threadId: r.fil_gmail }));
}

/**
 * 🔴🔴 (Arno, 03/12/2026) L'ENVELOPPE DE CONVERSATION : les messages de chaque fil (comptés comme `comptesDesFils` : un mail déplacé vers une autre carte n'y est
 * plus), leur sens, leur date (Paris), et le nombre de leurs VRAIES pièces — la règle de la Gestion (`vraiesPiecesDuMessage` : images de signature et fichiers
 * système écartés). LECTURE SEULE.
 */
export async function messagesEnveloppeDesFils(filIds: readonly number[]): Promise<Map<number, import('./enveloppeConversation').MessageEnveloppe[]>> {
  const out = new Map<number, import('./enveloppeConversation').MessageEnveloppe[]>();
  if (filIds.length === 0) return out;
  const { vraiesPiecesDuMessage } = await import('../gestion/piecesConversation');
  const avecIntegree = await colonneExisteMemo('gestion_piece', 'integree');
  const { rows } = await query<{ fil: string; sens: 'recu' | 'envoye'; le: string | null; pieces: { id: number; nom: string; type: string | null; taille: number | null; integree: boolean | null }[] | null }>(
    `SELECT m.fil_id::text AS fil, m.sens, to_char(m.recu_le AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD"T"HH24:MI') AS le,
            (SELECT json_agg(json_build_object('id', p.id, 'nom', coalesce(nullif(btrim(p.nom_usage), ''), p.nom_fichier), 'type', p.type_mime, 'taille', p.taille_octets,
                     'integree', ${avecIntegree ? 'p.integree' : 'NULL'})) FROM gestion_piece p WHERE p.message_id = m.id) AS pieces
       FROM gestion_message m
      WHERE m.fil_id = ANY($1::bigint[])
        AND NOT EXISTS (SELECT 1 FROM gestion_affectation am WHERE am.message_id = m.id AND am.actif)
      ORDER BY m.recu_le, m.id`, [[...filIds]]);
  for (const r of rows) {
    const pieces = (r.pieces ?? []).map((p) => ({ pieceId: p.id, nomFichier: p.nom ?? '', typeMime: p.type, tailleOctets: p.taille, integree: p.integree, disponible: true, motifNonStocke: null, empreinte: null }));
    const l = out.get(Number(r.fil)) ?? [];
    l.push({ sens: r.sens === 'recu' ? 'recu' : 'envoye', le: r.le, vraiesPieces: vraiesPiecesDuMessage(pieces as never).length });
    out.set(Number(r.fil), l);
  }
  return out;
}

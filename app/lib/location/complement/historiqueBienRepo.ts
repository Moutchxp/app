/**
 * ══ 🔴🔴 LE « COMPLÉMENT PROPRIÉTAIRE » DANS L'HISTORIQUE DU BIEN — LE DÉPÔT (Arno, 14/12/2026) ═════════════════════════════════════════════════════════
 *
 * ARNO : « l'ensemble des mails envoyés et reçus depuis cette fonction doivent être stockés aussi dans l'historique mail du bien concerné. »
 *
 * DEUX GESTES :
 *   — `garderMailComplement` : chaque mail du complément, TEL QU'IL EST PARTI (objet, texte, expéditeur, destinataires prévus et effectifs, issue,
 *     auteur), dans la table en ajout seul de la 558 ; l'appelant cite la ligne dans son journal (`detail.mail`). JAMAIS d'exception : sans la 558, ou
 *     sur une erreur, rien n'est gardé et le mail suit son cours (le journal le montre toujours) ;
 *   — `historiqueComplementsDuLot` : les lignes de l'historique d'UN bien, assemblées par `lignesHistoriqueComplements` (PUR) depuis ses demandes,
 *     leur journal, leurs mails gardés et leurs réponses. Lecture seule.
 * Rien n'est écrit dans les tables verrouillées de l'historique (339-340) : un formulaire n'est pas un mail, et un mail du complément n'est pas inventé
 * dans la boîte de gestion.
 */
import 'server-only';
import { query } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';
import { colonneExisteMemo } from '../sondeLocation';
import type { IssueMail, MailComplement } from './envoi';
import { ecartsDesDemandes } from './ecartAgoRepo';
import {
  AUTEUR_AUTOMATIQUE, lignesHistoriqueComplements, masquerLiensPersonnels, SORTES_MAIL_COMPLEMENT,
  type DemandeLue, type JournalLu, type LigneComplement, type MailGarde, type ReponseLue, type SorteMailComplement,
} from './historiqueBien';

/** La référence au mail gardé, à verser dans le `detail` du journal (rien si le mail n'a pas pu être gardé). */
export const refMail = (id: number | null): { mail?: number } => (id === null ? {} : { mail: id });

/**
 * Garde UN mail du complément pour l'historique du bien. Rend l'identifiant de la ligne, ou `null` (sans la 558, ou en erreur) — jamais d'exception.
 * 🔴🔴 (Arno, 17/12/2026) le texte gardé a son lien personnel MASQUÉ (« [lien personnel masqué] », `masquerLiensPersonnels`) : le mail réellement envoyé (`m`,
 * jamais modifié ici) garde le vrai lien ; les copies déjà enregistrées ne sont pas réécrites.
 */
export async function garderMailComplement(ctx: { demandeId: number; lotId: number | null; sorte: SorteMailComplement; auteur: Auteur | null },
  m: MailComplement, r: IssueMail): Promise<number | null> {
  try {
    if (!(await colonneExisteMemo('location_complement_mail', 'objet'))) return null;
    const ok = r.ok;
    const texteGarde = masquerLiensPersonnels(m.texte);
    const { rows } = await query<{ id: string }>(`INSERT INTO location_complement_mail (demande_id, lot_id, sorte, expediteur, destinataires, copies,
        destinataires_effectifs, redirige, simule, objet, texte, statut, erreur, auteur_id, auteur_libelle)
      VALUES ($1, $2, $3, $4, $5::text[], $6::text[], $7::text[], $8, $9, $10, $11, $12, $13, $14, $15) RETURNING id::text`,
    [ctx.demandeId, ctx.lotId, ctx.sorte, ok && r.de !== undefined ? r.de.slice(0, 320) : null, m.a, m.cc ?? [], ok ? r.a : [], ok && r.redirige,
      ok && r.simule === true, m.objet.slice(0, 1000), texteGarde.slice(0, 100000), ok ? 'envoye' : 'echec', ok ? null : r.motif.slice(0, 300),
      ctx.auteur?.id ?? null, ctx.auteur?.libelle?.trim() || AUTEUR_AUTOMATIQUE]);
    const id = Number(rows[0]?.id);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch (e) {
    console.error('[complement] mail non gardé pour l’historique du bien', (e as Error)?.message);
    return null;
  }
}

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : typeof v === 'string' ? v : '');
const textes = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const objet = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);

/** Les lignes du complément propriétaire pour l'historique d'UN bien (lecture seule ; [] sans le module en base). */
export async function historiqueComplementsDuLot(lotId: number): Promise<LigneComplement[]> {
  const present = (await query<{ ok: boolean }>(`SELECT to_regclass('public.location_complement_demande') IS NOT NULL AS ok`)).rows[0]?.ok === true;
  if (!present) return [];
  const { rows: dem } = await query<Record<string, unknown>>(`SELECT id::text AS id, destinataire_email, concat_ws(' ', public_prenom, public_nom) AS proprietaire,
      cree_par_email, message_perso FROM location_complement_demande WHERE lot_id = $1 ORDER BY id LIMIT 200`, [lotId]);
  if (dem.length === 0) return [];
  const ids = dem.map((d) => Number(d.id));
  const demandes: DemandeLue[] = dem.map((d) => ({ id: Number(d.id), destinataire: String(d.destinataire_email ?? ''), proprietaire: String(d.proprietaire ?? '').trim(),
    creePar: typeof d.cree_par_email === 'string' ? d.cree_par_email : null, messagePerso: typeof d.message_perso === 'string' ? d.message_perso : null }));
  // l'auteur d'un geste : son nom quand c'est un collaborateur (son identifiant de connexion est gardé au journal)
  const { rows: jr } = await query<Record<string, unknown>>(`SELECT j.id::text AS id, j.demande_id::text AS demande_id, j.le, j.evenement, j.resultat,
      coalesce((SELECT nullif(concat_ws(' ', u.prenom, u.nom), '') FROM admin_utilisateur u WHERE lower(u.identifiant) = lower(j.auteur_libelle) LIMIT 1), j.auteur_libelle) AS auteur,
      j.detail FROM location_complement_journal j WHERE j.demande_id = ANY($1::bigint[]) ORDER BY j.id LIMIT 5000`, [ids]);
  const journal: JournalLu[] = jr.map((j) => ({ id: Number(j.id), demandeId: Number(j.demande_id), le: iso(j.le), evenement: String(j.evenement), resultat: (j.resultat as string | null) ?? null,
    auteur: typeof j.auteur === 'string' && j.auteur.trim() !== '' ? j.auteur : null, detail: objet(j.detail) }));
  let mails: MailGarde[] = [];
  if (await colonneExisteMemo('location_complement_mail', 'objet')) {
    const { rows: ml } = await query<Record<string, unknown>>(`SELECT id::text AS id, demande_id::text AS demande_id, sorte, expediteur, destinataires, copies,
        destinataires_effectifs, redirige, simule, objet, texte, statut, erreur, envoye_le,
        coalesce((SELECT nullif(concat_ws(' ', u.prenom, u.nom), '') FROM admin_utilisateur u WHERE lower(u.identifiant) = lower(m.auteur_libelle) LIMIT 1), m.auteur_libelle) AS auteur
      FROM location_complement_mail m WHERE m.demande_id = ANY($1::bigint[]) ORDER BY m.id LIMIT 2000`, [ids]);
    mails = ml.filter((m) => (SORTES_MAIL_COMPLEMENT as readonly string[]).includes(String(m.sorte))).map((m) => ({
      id: Number(m.id), demandeId: Number(m.demande_id), sorte: m.sorte as SorteMailComplement, expediteur: typeof m.expediteur === 'string' ? m.expediteur : null,
      destinataires: textes(m.destinataires), copies: textes(m.copies), effectifs: textes(m.destinataires_effectifs), redirige: m.redirige === true, simule: m.simule === true,
      objet: String(m.objet ?? ''), texte: String(m.texte ?? ''), statut: m.statut === 'echec' ? 'echec' as const : 'envoye' as const,
      erreur: typeof m.erreur === 'string' ? m.erreur : null, envoyeLe: iso(m.envoye_le), auteur: String(m.auteur ?? AUTEUR_AUTOMATIQUE) }));
  }
  const { rows: rp } = await query<Record<string, unknown>>(`SELECT id::text AS id, demande_id::text AS demande_id, sorte, recu_le, valeurs, commentaire, traite_le, traite_resultat
    FROM location_complement_reponse WHERE demande_id = ANY($1::bigint[]) ORDER BY recu_le, id LIMIT 500`, [ids]);
  // 🔴 (Arno, 14/12/2026) les fichiers joints à chaque réponse (la 559) : leur nom et leur taille (le fichier reste sur le stockage)
  const piecesParReponse = new Map<number, { nom: string; taille: number }[]>();
  if (await colonneExisteMemo('location_complement_piece', 'cle_stockage')) {
    const { rows: pc } = await query<{ r: string; nom: string; taille: number }>(
      'SELECT reponse_id::text AS r, nom, taille FROM location_complement_piece WHERE demande_id = ANY($1::bigint[]) ORDER BY id LIMIT 500', [ids]);
    for (const p of pc) piecesParReponse.set(Number(p.r), [...(piecesParReponse.get(Number(p.r)) ?? []), { nom: String(p.nom), taille: Number(p.taille) }]);
  }
  const reponses: ReponseLue[] = rp.map((r) => ({ id: Number(r.id), demandeId: Number(r.demande_id), sorte: r.sorte === 'arret' ? 'arret' as const : 'reponse' as const,
    recuLe: iso(r.recu_le), valeurs: objet(r.valeurs) ?? {}, commentaire: typeof r.commentaire === 'string' ? r.commentaire : null,
    traiteLe: r.traite_le === null || r.traite_le === undefined ? null : iso(r.traite_le), traite: objet(r.traite_resultat), pieces: piecesParReponse.get(Number(r.id)) ?? [] }));
  // 🔴🔴 (Arno, 15/12/2026) les dates d'AGO modifiées par le propriétaire (565) : l'écart et la décision, sur la ligne de la réponse
  const ecarts = await ecartsDesDemandes(ids).catch(() => []);
  // 🔴🔴 (Arno, 15/12/2026) le bouton « Envoyer le décompte aux destinataires » : les réponses dont le décompte n'est pas encore parvenu à un destinataire réglé
  const decomptesAEnvoyer = await (await import('./envoiDecompteRepo')).reponsesAvecDecompteAEnvoyer(ids).catch(() => new Set<number>());
  return lignesHistoriqueComplements({ demandes, journal, mails, reponses, ecarts, decomptesAEnvoyer });
}

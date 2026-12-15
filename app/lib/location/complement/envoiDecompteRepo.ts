/**
 * ══ 🔴🔴 LE DÉCOMPTE DE CHARGES ANNUEL, ENVOYÉ AUX DESTINATAIRES RÉGLÉS — L'ENVOI (Arno, 15/12/2026) ═════════════════════════════════════════════════════════
 *
 * ARNO (14h10) : « le bloc […] doit être destiné spécifiquement à la gestion de l'envoi automatique ou non (mettre une option automatique ou non pour l'envoi
 * automatique aux destinataires notifiés, saisis en dessous). »
 *
 *   · LE RÉGLAGE (568) : automatique ou manuel, et les destinataires ; chaque enregistrement est une ligne de plus (date, auteur, l'ancienne gardée) ;
 *   · AUTOMATIQUE : à la réception du décompte (`envoyerDecompteALaReception`) ; MANUEL : rien ne part à la réception — le bouton « Envoyer le décompte aux
 *     destinataires » (écran Compléments, historique du bien) envoie à chaque destinataire qui ne l'a pas encore reçu ; « Renvoyer à <nom> » : à lui seul ;
 *   · UN MAIL PAR DESTINATAIRE (un mail = un destinataire), le même contenu pour tous, la salutation à son nom ; des fichiers trop lourds pour un mail :
 *     plusieurs, numérotés ; en recette, redirigé comme tout mail du complément ;
 *   · chaque fichier, chaque destinataire, chaque tentative : une ligne en ajout seul ; JAMAIS deux envois automatiques du même fichier au même destinataire
 *     (vérifié avant, garanti par l'index unique) ; aucun destinataire réglé : rien ne part (journalisé ; l'écran Compléments le dit) ;
 *   · le mail parti : capturé dans la boîte Gestion et classé sur le bien ; journalisé (`envoi_decompte`). Jamais d'exception.
 */
import 'server-only';
import { query } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';
import { colonneExisteMemo } from '../sondeLocation';
import { restitutionVingtDisponible, SQL_SANS_RESTITUTION_EN_COURS } from '../restitutionVingtRepo';
import { envoyerMailComplement, signatureGestion, type IssueMail, type MailComplement } from './envoi';
import { journaliser } from './demandeRepo';
import { repartirEnEnvois } from './recapitulatif';
import {
  destinatairesLus, htmlEnvoiDecompte, MOT_AUCUN_DESTINATAIRE, objetEnvoiDecompte, texteEnvoiDecompte, verifierReglageEnvoiDecompte,
  type Destinataire, type EnvoiLu, type LocataireEnAttente, type ReglageEnvoiDecompte,
} from './envoiDecompte';
import { CLE_PIECE_DECOMPTE } from './pieces';
import type { IssueClassement } from './boiteGestionRepo';

/** L'auteur d'un envoi automatique (le journal dit qui l'a fait). */
export const AUTEUR_ENVOI_AUTOMATIQUE: Auteur = { id: null, libelle: 'Complément propriétaire (envoi automatique du décompte)' };

/** La 568 est-elle appliquée ? */
export const envoiDecompteEnBase = (): Promise<boolean> => colonneExisteMemo('location_complement_envoi_decompte', 'destinataire_email');
const reglageEnBase = (): Promise<boolean> => colonneExisteMemo('location_complement_envoi_reglage', 'destinataires');

export interface ReglageEnvoiDecompteLu extends ReglageEnvoiDecompte { disponible: boolean; saisi: { le: string; par: string } | null }
/** Le réglage en vigueur (la dernière ligne) et son dernier enregistrement. Sans la 568 : indisponible (rien ne part). LECTURE SEULE. */
export async function lireReglageEnvoiDecompte(): Promise<ReglageEnvoiDecompteLu> {
  if (!(await reglageEnBase())) return { disponible: false, automatique: false, destinataires: [], saisi: null };
  const { rows } = await query<{ automatique: boolean; destinataires: unknown; le: string; par: string }>(
    'SELECT automatique, destinataires, pose_le::text AS le, pose_par AS par FROM location_complement_envoi_reglage ORDER BY id DESC LIMIT 1');
  const r = rows[0];
  if (r === undefined) return { disponible: true, automatique: true, destinataires: [], saisi: null };
  return { disponible: true, automatique: r.automatique === true, destinataires: destinatairesLus(r.destinataires), saisi: { le: r.le, par: r.par } };
}

/** Enregistrer le réglage : une ligne de plus (date, auteur), la précédente reste — rien ne s'écrase. */
export async function enregistrerReglageEnvoiDecompte(brut: unknown, auteur: Auteur): Promise<{ etat: 'ok' } | { etat: 'refus'; motif: string } | { etat: 'sans_schema' }> {
  if (!(await reglageEnBase())) return { etat: 'sans_schema' };
  const v = verifierReglageEnvoiDecompte(brut);
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  const par = (auteur.libelle ?? '').trim() || 'administrateur';
  await query('INSERT INTO location_complement_envoi_reglage (automatique, destinataires, pose_par, pose_par_id) VALUES ($1, $2::jsonb, $3, $4)',
    [v.reglage.automatique, JSON.stringify(v.reglage.destinataires), par.slice(0, 200), auteur.id ?? null]);
  return { etat: 'ok' };
}

/**
 * Les locataires EN ATTENTE de restitution des 20 % pour un bien : ses sorties validées « 20 % retenus » (468) dont les occupations sont toujours sorties et
 * sans restitution en cours (513) — la règle de l'écran « 20 % à restituer ». Nommés « NOM Prénom ». LECTURE SEULE ; [] sans la 468.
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

/** Les derniers envois de ces fichiers, par destinataire (l'écran Compléments, l'historique du bien). LECTURE SEULE ; vide sans la 568. */
export async function envoisDesPieces(pieceIds: readonly number[]): Promise<Map<number, EnvoiLu[]>> {
  const out = new Map<number, EnvoiLu[]>();
  if (pieceIds.length === 0 || !(await envoiDecompteEnBase().catch(() => false))) return out;
  const { rows } = await query<{ piece_id: string; nom: string; email: string; etat: string; le: unknown; motif: string | null; automatique: boolean }>(
    `SELECT DISTINCT ON (piece_id, lower(destinataire_email)) piece_id::text AS piece_id, destinataire_nom AS nom, lower(destinataire_email) AS email, etat, le, motif, automatique
       FROM location_complement_envoi_decompte WHERE piece_id = ANY($1::bigint[])
      ORDER BY piece_id, lower(destinataire_email), le DESC, id DESC`, [[...new Set(pieceIds)]]);
  for (const r of rows ?? []) {
    const le = r.le instanceof Date ? r.le.toISOString() : String(r.le ?? '');
    const v = out.get(Number(r.piece_id)) ?? [];
    v.push({ nom: r.nom, email: r.email, etat: r.etat === 'envoye' ? 'envoye' : 'echec', le, motif: r.motif ?? null, automatique: r.automatique === true });
    out.set(Number(r.piece_id), v);
  }
  return out;
}

/**
 * 🔴🔴 (Arno, 15/12/2026) « Mode Manuel : rien ne part à la réception ; sur l'écran Compléments et dans l'historique du bien, bouton « Envoyer le décompte aux
 * destinataires » » — les RÉPONSES de ces demandes dont un fichier du décompte n'est pas encore parvenu (aucun envoi réussi) à un destinataire réglé.
 * LECTURE SEULE ; vide sans la 568 ou sans destinataire.
 */
export async function reponsesAvecDecompteAEnvoyer(demandeIds: readonly number[]): Promise<Set<number>> {
  const out = new Set<number>();
  if (demandeIds.length === 0 || !(await envoiDecompteEnBase().catch(() => false))) return out;
  const r = await lireReglageEnvoiDecompte();
  if (!r.disponible || r.destinataires.length === 0) return out;
  const { rows } = await query<{ reponse_id: string }>(`SELECT DISTINCT p.reponse_id::text AS reponse_id FROM location_complement_piece p
      CROSS JOIN unnest($2::text[]) AS dest(email)
     WHERE p.demande_id = ANY($1::bigint[]) AND p.cle = $3
       AND NOT EXISTS (SELECT 1 FROM location_complement_envoi_decompte e WHERE e.piece_id = p.id AND lower(e.destinataire_email) = dest.email AND e.etat = 'envoye')`,
  [[...new Set(demandeIds)], r.destinataires.map((d) => d.email.toLowerCase()), CLE_PIECE_DECOMPTE]);
  for (const x of rows ?? []) out.add(Number(x.reponse_id));
  return out;
}

export interface DepsEnvoiDecompte {
  envoyer: (m: MailComplement) => Promise<IssueMail>;
  octets: (cleStockage: string) => Promise<Uint8Array | null>;
  reglage: () => Promise<ReglageEnvoiDecompteLu>;
  signature: () => Promise<string>;
  classer: (o: { gmailId: string | null | undefined; lotId: number | null; sorte: 'decompte' }) => Promise<IssueClassement>;
  /** le détail du bien connu en base ; absent : l'adresse seule */
  detail?: (lotId: number) => Promise<string | null>;
}
export const DEPS_ENVOI_DECOMPTE: DepsEnvoiDecompte = {
  envoyer: (m) => envoyerMailComplement(m),
  octets: async (cle) => (await import('./piecesRepo')).octetsPiece(cle),
  reglage: lireReglageEnvoiDecompte,
  signature: () => signatureGestion(),
  classer: async (o) => (await import('./boiteGestionRepo')).classerSurLeBien(o),
  detail: async (lotId) => (await import('./identificationBienRepo')).identificationDuBien(lotId),
};

/** L'issue, destinataire par destinataire. */
export interface EnvoiDestinataire { nom: string; email: string; etat: 'envoye' | 'echec'; fichiers: number; mails: number; motif?: string }
export type IssueEnvoiDecompte = { etat: 'envoye'; envois: EnvoiDestinataire[] } | { etat: 'echec'; motif: string; envois: EnvoiDestinataire[] } | { etat: 'rien'; motif: string };

const RIEN_A_ENVOYER = 'Aucun décompte à envoyer : chaque destinataire l’a déjà reçu.';

/**
 * ENVOYER LE DÉCOMPTE. `reponseId` : les fichiers du décompte de cette réponse ; `pieceIds` : ceux-là ; sinon tous ceux de la demande. `emails` : ces
 * destinataires seulement (« Renvoyer à <nom> »). AUTOMATIQUE (à la réception) : seulement si le réglage est automatique, et jamais un fichier déjà envoyé
 * (ou tenté) automatiquement à ce destinataire ; À LA MAIN : chaque destinataire qui ne l'a pas encore reçu. Jamais d'exception.
 */
export async function envoyerDecompte(o: { demandeId: number; reponseId?: number; pieceIds?: readonly number[]; emails?: readonly string[]; automatique: boolean; auteur: Auteur },
  deps: DepsEnvoiDecompte = DEPS_ENVOI_DECOMPTE): Promise<IssueEnvoiDecompte> {
  try {
    if (!(await envoiDecompteEnBase())) return { etat: 'rien', motif: 'L’envoi du décompte attend la mise à jour de la base (migration 568).' };
    const reglage = await deps.reglage();
    if (o.automatique && !reglage.automatique) return { etat: 'rien', motif: 'Envoi manuel : le décompte part par le bouton « Envoyer le décompte aux destinataires ».' };
    const voulus = o.emails === undefined ? null : new Set(o.emails.map((e) => e.trim().toLowerCase()));
    const destinataires: Destinataire[] = reglage.destinataires.filter((d) => voulus === null || voulus.has(d.email.toLowerCase()));
    const journal = (resultat: string, detail: Record<string, unknown>): Promise<void> =>
      journaliser((s, x) => query(s, x), { demandeId: o.demandeId, evenement: 'envoi_decompte', resultat, auteur: o.auteur, detail: { automatique: o.automatique, ...detail } });
    if (reglage.destinataires.length === 0) {
      await journal('aucun_destinataire', {});
      return { etat: 'rien', motif: MOT_AUCUN_DESTINATAIRE };
    }
    if (destinataires.length === 0) return { etat: 'rien', motif: 'Ce destinataire n’est plus dans le réglage (Location › Paramètres › Complément propriétaire).' };
    const { rows: dm } = await query<{ lot_id: string | null; public_nom: string | null; public_prenom: string | null; public_adresse: string | null }>(
      'SELECT lot_id::text AS lot_id, public_nom, public_prenom, public_adresse FROM location_complement_demande WHERE id = $1', [o.demandeId]);
    const d = dm[0];
    if (d === undefined) return { etat: 'rien', motif: 'Demande introuvable.' };
    const lotId = d.lot_id === null ? null : Number(d.lot_id);
    const params: unknown[] = [o.demandeId, CLE_PIECE_DECOMPTE];
    const filtre = o.reponseId !== undefined ? (params.push(o.reponseId), 'AND p.reponse_id = $3') : o.pieceIds !== undefined ? (params.push([...o.pieceIds]), 'AND p.id = ANY($3::bigint[])') : '';
    const { rows: pr } = await query<{ id: string; nom: string; type_mime: string; taille: number; cle_stockage: string; reponse_id: string }>(
      `SELECT p.id::text AS id, p.nom, p.type_mime, p.taille, p.cle_stockage, p.reponse_id::text AS reponse_id FROM location_complement_piece p
        WHERE p.demande_id = $1 AND p.cle = $2 ${filtre} ORDER BY p.id`, params);
    if (pr.length === 0) return { etat: 'rien', motif: 'Aucun décompte à envoyer.' };
    // ce que chaque destinataire a déjà : un envoi automatique (tenté) — l'automatique n'y revient jamais ; un envoi réussi — la main n'y revient pas
    const { rows: deja } = await query<{ piece_id: string; email: string; auto: boolean; recu: boolean }>(`SELECT piece_id::text AS piece_id, lower(destinataire_email) AS email,
        bool_or(automatique) AS auto, bool_or(etat = 'envoye') AS recu FROM location_complement_envoi_decompte WHERE piece_id = ANY($1::bigint[]) GROUP BY 1, 2`, [pr.map((p) => Number(p.id))]);
    const aEnvoyer = (pieceId: number, email: string): boolean => {
      const x = (deja ?? []).find((y) => Number(y.piece_id) === pieceId && y.email === email.toLowerCase());
      return x === undefined || (o.automatique ? !x.auto : !x.recu);
    };
    const plan = destinataires.map((dest) => ({ dest, pieces: pr.filter((p) => aEnvoyer(Number(p.id), dest.email)) })).filter((x) => x.pieces.length > 0);
    if (plan.length === 0) return { etat: 'rien', motif: o.automatique ? 'Aucun décompte à envoyer.' : RIEN_A_ENVOYER };
    // la date de l'AGO qui l'a validé : celle de la réponse qui porte ce décompte ; le reste, commun à tous les destinataires
    const { rows: rv } = await query<{ ago: string | null }>(`SELECT valeurs ->> 'decompteAgo' AS ago FROM location_complement_reponse WHERE id = $1`, [Number(pr[0]!.reponse_id)]);
    const dateAgo = typeof rv[0]?.ago === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rv[0].ago) ? rv[0].ago : null;
    const locataires = lotId === null ? [] : await locatairesEnAttenteDeRestitution(lotId).catch(() => []);
    const detail = lotId === null || deps.detail === undefined ? null : await deps.detail(lotId).catch(() => null);
    const signature = await deps.signature().catch(() => '');
    const libelle = (o.auteur.libelle.trim() || 'Complément propriétaire').slice(0, 200);
    const noter = async (dest: Destinataire, pieceIds: readonly number[], etat: 'envoye' | 'echec', motif: string | null, messageId: number | null): Promise<void> => {
      for (const id of pieceIds) {
        await query(`INSERT INTO location_complement_envoi_decompte (piece_id, demande_id, destinataire_nom, destinataire_email, etat, automatique, motif, message_id, auteur_id, auteur_libelle)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (piece_id, lower(destinataire_email)) WHERE automatique DO NOTHING`,
          [id, o.demandeId, dest.nom.slice(0, 200), dest.email, etat, o.automatique, motif === null ? null : motif.slice(0, 300), messageId, o.auteur.id, libelle]);
      }
    };
    // les octets de chaque fichier, lus une fois ; un fichier illisible : en échec pour chaque destinataire qui l'attendait (« Renvoyer à … » le reprendra)
    const octets = new Map<number, Buffer | null>();
    for (const p of pr) if (plan.some((x) => x.pieces.includes(p))) octets.set(Number(p.id), await deps.octets(p.cle_stockage).then((b) => (b === null ? null : Buffer.from(b))).catch(() => null));
    const envois: EnvoiDestinataire[] = [];
    for (const { dest, pieces } of plan) {
      const illisibles = pieces.filter((p) => octets.get(Number(p.id)) === null).map((p) => Number(p.id));
      if (illisibles.length > 0) await noter(dest, illisibles, 'echec', 'fichier illisible sur le stockage', null);
      const fichiers = pieces.filter((p) => octets.get(Number(p.id)) instanceof Buffer)
        .map((p) => ({ id: Number(p.id), nom: p.nom, typeMime: p.type_mime, taille: Number(p.taille), octets: octets.get(Number(p.id))! }));
      if (fichiers.length === 0) {
        await journal('echec', { destinataire: dest.nom, motif: 'fichier illisible sur le stockage', pieces: illisibles });
        envois.push({ nom: dest.nom, email: dest.email, etat: 'echec', fichiers: 0, mails: 0, motif: 'Le décompte est illisible sur le stockage.' });
        continue;
      }
      const groupes = repartirEnEnvois(fichiers);
      const total = groupes.length;
      let echec: string | null = illisibles.length > 0 ? 'Un fichier du décompte est illisible sur le stockage.' : null;
      for (let i = 0; i < total; i++) {
        const g = groupes[i]!;
        const partie = total > 1 ? { index: i + 1, total } : undefined;
        const donnees = { destinataire: { nom: dest.nom }, adresse: d.public_adresse, detail, proprietaire: { nom: d.public_nom, prenom: d.public_prenom }, dateAgo, locataires,
          fichiers: g.map((f) => f.nom), ...(partie !== undefined ? { partie } : {}) };
        // 🔴 un mail = un destinataire
        const r = await deps.envoyer({ a: [dest.email], objet: objetEnvoiDecompte(donnees), texte: texteEnvoiDecompte(donnees), html: htmlEnvoiDecompte(donnees, signature),
          pieces: g.map((f) => ({ nom: f.nom, typeMime: f.typeMime, octets: f.octets })) });
        const boite = r.ok && r.gmailId ? await deps.classer({ gmailId: r.gmailId, lotId, sorte: 'decompte' }).catch(() => null) : null;
        await noter(dest, g.map((f) => f.id), r.ok ? 'envoye' : 'echec', r.ok ? null : r.motif, boite?.messageId ?? null);
        await journal(r.ok ? 'envoye' : 'echec', { destinataire: dest.nom, pieces: g.map((f) => f.id), ...(r.ok ? { a: r.a } : { motif: r.motif.slice(0, 300) }),
          ...(partie !== undefined ? { partie: `${partie.index}/${total}` } : {}), ...(boite !== null ? { boite } : {}) });
        if (!r.ok) echec = r.motif;
      }
      envois.push({ nom: dest.nom, email: dest.email, etat: echec === null ? 'envoye' : 'echec', fichiers: fichiers.length, mails: total, ...(echec === null ? {} : { motif: echec }) });
    }
    const rate = envois.filter((e) => e.etat === 'echec');
    return rate.length === 0 ? { etat: 'envoye', envois }
      : { etat: 'echec', motif: rate.map((e) => `${e.nom} : ${e.motif ?? 'échec'}`).join(' ; '), envois };
  } catch (e) {
    return { etat: 'echec', motif: (e as Error)?.message || 'erreur inattendue', envois: [] };
  }
}

/** À la réception d'une réponse : son décompte, aux destinataires — si le réglage est automatique. */
export const envoyerDecompteALaReception = (o: { demandeId: number; reponseId: number }, deps: DepsEnvoiDecompte = DEPS_ENVOI_DECOMPTE): Promise<IssueEnvoiDecompte> =>
  envoyerDecompte({ ...o, automatique: true, auteur: AUTEUR_ENVOI_AUTOMATIQUE }, deps);

/**
 * « Envoyer le décompte aux destinataires » (sans `email` : chaque destinataire qui ne l'a pas encore reçu) ; « Renvoyer à <nom> » (`email` : lui seul) —
 * au nom du collaborateur.
 */
export async function envoyerDecompteALaMain(demandeId: number, auteur: Auteur, email: string | null, deps: DepsEnvoiDecompte = DEPS_ENVOI_DECOMPTE)
  : Promise<{ etat: 'ok'; data: IssueEnvoiDecompte } | { etat: 'refus'; motif: string }> {
  const r = await envoyerDecompte({ demandeId, automatique: false, auteur, ...(email === null ? {} : { emails: [email] }) }, deps);
  if (r.etat === 'envoye') return { etat: 'ok', data: r };
  return { etat: 'refus', motif: r.etat === 'echec' ? `L’envoi du décompte a échoué — ${r.motif}` : r.motif };
}

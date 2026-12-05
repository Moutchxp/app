import { query, type RequeteTx } from '../db/client';
import type { Auteur } from '../gestion/gestes';
import type { DemandePosee } from '../gestion/acceptationRepo';
import { chargerConfigGestion } from '../gestion/config';
import { adresseApplication } from '../gestion/adresseApplication';
import { tachesDisponibles } from '../gestion/schema';
import { SQL_AUJOURDHUI_PARIS } from '../temps/paris';
import { colonneExisteMemo } from './sondeLocation';
import { destinatairesSortie, encartDuBail } from './sortieLocatairesRepo';
import { ficheDepuisEncart, texteMission } from './ficheIntervention';
import { emailDeLAuteur } from './mailPortefeuilleRepo';
import { adressesUniques, copiesAvis, prenomNom, unMailParAdresse } from './mailsPreavisSortie';
import { locatairesAvis, logementDe, mailsAvisDisponibles, signatureEcran, type DepsAvis } from './mailsPreavisSortieRepo';
import type { LignePreavisAccueil } from './preavis';
import { cheminCompteRendu, cheminRetourPrevisite } from './cheminCompteRendu';
import type { FamilleMail } from './famillesMails';
import { mentionRecetteCourante } from './mentionRecetteMail';
import {
  NOM_FICHIER_ICS, debutDuRendezVous, invitationIcs, mailPrevisite, objetConfirmationLocataires, objetModificationLocataires,
  copieInterneLocataires, mailRdvLocataire, paragraphesConfirmationLocataires, paragraphesModificationLocataires, statutPrevisite, tousRefusent, uidPrevisite,
  type FaitsPrevisite, type MailPrevisite, type RdvPrevisite, type ReponseDuCollegue,
} from './previsite';
import type { Retouches } from './texteModifiable';
import type { LiensReponse } from './reponsesRdv';

/**
 * ══ 🔴🔴 LA PRÉ-VISITE — LA BASE COMMUNE DU DÉPÔT (Arno, 10/11/2026) ════════════════════════════════════════════════════════════
 * Ce que l'écran, la route ET le démon de la Gestion partagent : le préavis et son suivi (migration 464), les réponses des collègues,
 * les mails aux locataires. 🔴 AUCUN module `server-only` ici (ni le module de tâches) : le démon (`relever-gestion-continu`, tsx)
 * l'atteint par `previsiteAuto.ts` — le garde `serverOnly.guard.test.ts` le vérifie.
 */

export const previsiteDisponible = async (): Promise<boolean> =>
  (await colonneExisteMemo('gestion_location_previsite', 'cle')) && (await colonneExisteMemo('gestion_location_preavis', 'date_max')) && (await tachesDisponibles());

export type IssuePrevisite<T> =
  | { etat: 'ok'; data: T; demandes?: DemandePosee[] }
  | { etat: 'refus'; motif: string; champ?: string | null }
  | { etat: 'inconnu' }
  | { etat: 'sans_schema' };

export const SANS_SCHEMA = { etat: 'sans_schema' as const };
/** L'auteur des envois automatiques (journal : libellé obligatoire). */
export const AUTEUR_AUTOMATIQUE: Auteur = { id: null, libelle: 'Envoi automatique (pré-visite)' };

// ══ LE PRÉAVIS (ses occupations) ════════════════════════════════════════════════════════════════════════════════════════

export type LigneGroupe = { id: string; locataire_id: string; lot_id: string; sortie: string | null; recu_le: string | null; date_max: string | null;
  entree: string | null; bail_id: string | null };
export interface Groupe { lignes: LigneGroupe[]; lotId: number; cle: string; recuLe: string; dateMax: string; ids: number[] }

/** La clé d'un préavis : le bail (ou le logement + l'entrée) et la date de réception — elle survit à une correction de la durée. PUR. */
export function clePrevisite(l: { bail_id: string | null; lot_id: string; entree: string | null; recu_le: string }): string {
  return l.bail_id !== null ? `bail:${l.bail_id}|${l.recu_le}` : `lot:${l.lot_id}|${l.entree ?? ''}|${l.recu_le}`;
}

export async function lireGroupe(q: RequeteTx, ids: readonly number[]): Promise<{ ok: true; g: Groupe } | { ok: false; issue: IssuePrevisite<never> }> {
  const bail = (await colonneExisteMemo('gestion_annuaire_occupation', 'bail_id')) ? 'o.bail_id::text' : 'NULL::text';
  const { rows } = await q<LigneGroupe>(
    `SELECT o.id::text, o.locataire_id::text, o.lot_id::text, o.sortie::text, o.entree::text, ${bail} AS bail_id, p.recu_le::text, p.date_max::text
       FROM gestion_annuaire_occupation o
       LEFT JOIN gestion_location_preavis p ON p.occupation_id = o.id AND p.remplace_le IS NULL AND p.annule_le IS NULL
      WHERE o.id = ANY($1::bigint[]) ORDER BY o.id FOR UPDATE OF o`, [[...ids]]);
  if (rows.length !== ids.length || rows.length === 0) return { ok: false, issue: { etat: 'inconnu' } };
  if (rows.some((r) => r.sortie !== null)) return { ok: false, issue: { etat: 'refus', motif: 'Un des locataires est déjà sorti : rechargez la page.' } };
  if (rows.some((r) => r.recu_le === null || r.date_max === null)) return { ok: false, issue: { etat: 'refus', motif: 'Un des locataires n’est plus en préavis : rechargez la page.' } };
  if (new Set(rows.map((r) => r.lot_id)).size !== 1) return { ok: false, issue: { etat: 'refus', motif: 'Ces locataires n’occupent pas le même logement.' } };
  const recuLe = rows.map((r) => r.recu_le as string).sort().pop() as string;
  const dateMax = rows.map((r) => r.date_max as string).sort().pop() as string;
  return { ok: true, g: { lignes: rows, lotId: Number(rows[0].lot_id), recuLe, dateMax, ids: rows.map((r) => Number(r.id)),
    cle: clePrevisite({ ...rows[0], recu_le: recuLe }) } };
}

// ══ LE SUIVI (une ligne par préavis) ════════════════════════════════════════════════════════════════════════════════════

export interface LigneSuivi {
  id: string; cle: string; lot_id: string; occupation_ids: string[]; recu_le: string; tache_id: string | null;
  rdv_saisi_le: string | null; rdv_modifie_le: string | null; alerte_envoyee_le: string | null; cr_invitation_le: string | null;
  effectuee_le: string | null; refus_le: string | null;
  tache_etat: string | null; jour: string | null; heure: string | null; duree: number | null;
}

export const CHAMPS_SUIVI = `s.id::text, s.cle, s.lot_id::text, s.occupation_ids::text[] AS occupation_ids, s.recu_le::text, s.tache_id::text,
  to_char(s.rdv_saisi_le AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS rdv_saisi_le,
  to_char(s.rdv_modifie_le AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS rdv_modifie_le,
  s.alerte_envoyee_le::text, s.cr_invitation_le::text,
  to_char(s.effectuee_le AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS effectuee_le,
  to_char(s.refus_le AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS refus_le,
  t.etat AS tache_etat, to_char(t.jour, 'YYYY-MM-DD') AS jour, to_char(t.heure, 'HH24:MI') AS heure, t.duree_minutes AS duree`;

export async function suiviOuvert(q: RequeteTx, cle: string, verrou = false): Promise<LigneSuivi | null> {
  const { rows } = await q<LigneSuivi>(
    `SELECT ${CHAMPS_SUIVI} FROM gestion_location_previsite s LEFT JOIN gestion_tache t ON t.id = s.tache_id
      WHERE s.cle = $1 AND s.clos_le IS NULL${verrou ? ' FOR UPDATE OF s' : ''}`, [cle]);
  return rows[0] ?? null;
}

/** Le suivi du préavis, créé s'il n'existe pas encore (un seul ouvert par clé : index unique). */
export async function assurerSuivi(q: RequeteTx, g: Groupe): Promise<LigneSuivi> {
  await q(
    `INSERT INTO gestion_location_previsite (cle, lot_id, occupation_ids, recu_le) VALUES ($1, $2, $3::bigint[], $4::date)
     ON CONFLICT (cle) WHERE clos_le IS NULL DO NOTHING`, [g.cle, g.lotId, g.ids, g.recuLe]);
  return (await suiviOuvert(q, g.cle, true)) as LigneSuivi;
}

/** Le rendez-vous d'un suivi : sa tâche, si elle n'est pas annulée. */
export const rdvDuSuivi = (s: LigneSuivi | null): RdvPrevisite | null =>
  (s === null || s.tache_id === null || s.tache_etat === 'annulee' || s.jour === null || s.heure === null ? null
    : { jour: s.jour, heure: s.heure, dureeMinutes: s.duree === null ? 60 : Number(s.duree) });

/** Les faits du statut : un rendez-vous dont la tâche a été annulée ne compte plus. PUR. */
export function faitsDuSuivi(recuLe: string, s: LigneSuivi | null): FaitsPrevisite {
  const avecRdv = rdvDuSuivi(s) !== null;
  return { recuLe, rdvSaisiLe: avecRdv ? s?.rdv_saisi_le ?? null : null, rdvModifieLe: avecRdv ? s?.rdv_modifie_le ?? null : null,
    refusLe: s?.refus_le ?? null, effectueeLe: s?.effectuee_le ?? null };
}

export async function journaliser(q: RequeteTx, lignes: readonly LigneGroupe[], action: string, avant: string | null, apres: string | null, commentaire: string, auteur: Auteur): Promise<void> {
  for (const r of lignes) {
    await q(
      `INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle)
       VALUES ('annuaire', $1, $2, $3, $4, $5, $6, $7)`,
      [Number(r.locataire_id), action, avant, apres, `${commentaire} — occupation ${r.id}`, auteur.id, auteur.libelle]);
  }
}

export async function aujourdhui(): Promise<string> {
  const { rows } = await query<{ j: string }>(`SELECT ${SQL_AUJOURDHUI_PARIS}::text AS j`);
  return rows[0].j;
}

export const collaborateursInternes = (): Promise<string[]> => destinatairesSortie(null);

/** Les collègues invités d'une tâche et leur réponse courante (une requête par lot de tâches). */
export async function reponsesDesTaches(tacheIds: readonly number[]): Promise<Map<number, ReponseDuCollegue[]>> {
  const m = new Map<number, ReponseDuCollegue[]>();
  if (tacheIds.length === 0) return m;
  const invites = await colonneExisteMemo('gestion_tache_demande', 'invite_id');
  // 🔴🔴 Arno (05/12/2026) — `createur` : l'invité est celui qui a créé le rendez-vous (il s'est invité lui-même ; sa demande est acceptée d'office)
  const { rows } = await query<{ tache_id: string; destinataire_id: string | null; libelle: string; email: string | null; statut: string; motif: string | null; createur: boolean }>(
    `SELECT d.tache_id::text, d.destinataire_id::text, d.destinataire_libelle AS libelle, d.destinataire_email AS email, d.statut, d.motif,
            (d.destinataire_id IS NOT NULL AND d.destinataire_id = t.cree_par) AS createur
       FROM gestion_tache_demande d JOIN gestion_tache t ON t.id = d.tache_id
       ${invites ? 'LEFT JOIN gestion_tache_invite i ON i.id = d.invite_id' : ''}
      WHERE d.tache_id = ANY($1::bigint[]) AND d.statut <> 'remplacee'${invites ? ' AND (i.id IS NULL OR i.retire_le IS NULL)' : ''}
      ORDER BY d.tache_id, d.id`, [[...tacheIds]]);
  for (const r of rows) {
    const l = m.get(Number(r.tache_id)) ?? [];
    l.push({ collaborateurId: r.destinataire_id === null ? null : Number(r.destinataire_id), libelle: r.libelle, email: r.email,
      statut: r.statut === 'en_attente' || r.statut === 'acceptee' || r.statut === 'refusee' ? r.statut : null, motif: r.motif, createur: r.createur === true });
    m.set(Number(r.tache_id), l);
  }
  return m;
}

// ══ CE QUE LA LIGNE DU PRÉAVIS MONTRE ═══════════════════════════════════════════════════════════════════════════════════

/** Le statut de pré-visite de chaque ligne de l'accueil (lecture seule). Sans la 464 : les lignes telles quelles. */
export async function avecPrevisites<T extends { disponible: boolean; lignes: LignePreavisAccueil[] }>(r: T, maintenant: Date = new Date()): Promise<T & { previsite: boolean }> {
  if (!r.disponible || r.lignes.length === 0 || !(await previsiteDisponible())) return { ...r, previsite: r.disponible && r.lignes.length === 0 && await previsiteDisponible().catch(() => false) };
  const { rows } = await query<LigneSuivi>(
    `SELECT ${CHAMPS_SUIVI} FROM gestion_location_previsite s LEFT JOIN gestion_tache t ON t.id = s.tache_id
      WHERE s.clos_le IS NULL AND s.occupation_ids && $1::bigint[]`, [r.lignes.flatMap((l) => l.occupationIds)]);
  const reponses = await reponsesDesTaches(rows.filter((s) => s.tache_id !== null && s.tache_etat !== 'annulee').map((s) => Number(s.tache_id)));
  const jour = await aujourdhui();
  // 🔴 Arno (13/11/2026) — les suivis dont un compte rendu a été saisi (journal 457 : un envoi du compte rendu, mêmes occupations, depuis le suivi)
  const avecCr = new Set<string>();
  if (rows.length > 0 && await mailsAvisDisponibles().catch(() => false)) {
    const cr = await query<{ id: string }>(
      `SELECT s.id::text FROM gestion_location_previsite s
        WHERE s.id = ANY($1::bigint[]) AND EXISTS (SELECT 1 FROM gestion_location_mail_avis m WHERE m.sorte = 'previsite_compte_rendu' AND m.lot_id = s.lot_id
          AND m.occupation_ids && s.occupation_ids AND m.envoye_le >= s.cree_le)`, [rows.map((x) => Number(x.id))]);
    for (const x of cr.rows) avecCr.add(x.id);
  }
  for (const l of r.lignes) {
    const s = rows.find((x) => x.recu_le === l.recuLe && x.occupation_ids.some((id) => l.occupationIds.includes(Number(id)))) ?? null;
    const rdv = rdvDuSuivi(s);
    const collegues = rdv === null ? [] : reponses.get(Number(s?.tache_id)) ?? [];
    l.previsite = {
      statut: statutPrevisite(faitsDuSuivi(l.recuLe, s), jour), rdv, tacheId: rdv === null ? null : Number(s?.tache_id),
      collegues, tousRefusent: tousRefusent(collegues.map((c) => c.statut)),
      // 🔴 Arno (13/11/2026) — dès le DÉBUT du rendez-vous (le compte rendu se fait pendant la visite)
      rdvPasse: rdv !== null && debutDuRendezVous(rdv.jour, rdv.heure).getTime() <= maintenant.getTime(),
      alerteEnvoyeeLe: s?.alerte_envoyee_le ?? null,
      compteRendu: s !== null && avecCr.has(s.id),
      refusLe: s?.refus_le ?? null,
      rdvFixeLe: rdv === null ? null : s?.rdv_modifie_le ?? s?.rdv_saisi_le ?? null,
    };
  }
  return { ...r, previsite: true };
}

// ══ LE LIEN QUI OUVRE LA LIGNE, DÉPLIÉE ═════════════════════════════════════════════════════════════════════════════════

export function lienLignePreavis(occupationId: number, o: { compteRendu?: boolean } = {}): string {
  // 🔴 Arno (13/11/2026) — l'invitation au compte rendu ouvre directement le formulaire (après connexion, le retour y ramène) ;
  // 🔴 Arno (15/11/2026) — c'est désormais une PAGE à part entière (`cheminCompteRendu`), plus une fenêtre sur la Location
  const base = adresseApplication().base.replace(/\/+$/, '');
  return `${base}${o.compteRendu ? cheminCompteRendu(occupationId) : cheminRetourPrevisite(occupationId)}`;
}
// ══ LES MAILS AUX LOCATAIRES (confirmation, modification) ═══════════════════════════════════════════════════════════════

/** Le nombre de déplacements de la tâche : la SÉQUENCE de l'invitation d'agenda (même UID, l'agenda met à jour). */
export async function sequenceTache(tacheId: number): Promise<number> {
  const { rows } = await query<{ n: number }>(`SELECT count(*)::int AS n FROM gestion_tache_action WHERE tache_id = $1 AND action = 'decalage'`, [tacheId]);
  return Number(rows[0]?.n ?? 0);
}

export interface Contexte { adresse: string; lotId: number; locataires: Awaited<ReturnType<typeof locatairesAvis>>; expediteur: string;
  qui: Awaited<ReturnType<typeof emailDeLAuteur>>; brute: string; signature: { html: string; texte: string } }

export async function contexte(ids: readonly number[], auteur: Auteur, deps: DepsAvis): Promise<Contexte | null> {
  const logement = await logementDe(ids[0]);
  if (logement === null) return null;
  const sig = await signatureEcran(deps);
  return { adresse: logement.adresse, lotId: logement.lotId, locataires: await locatairesAvis(ids), expediteur: (await chargerConfigGestion()).adresseGestion,
    qui: await emailDeLAuteur(auteur), brute: sig.brute, signature: sig.ecran };
}

export const sansEmail = (c: Contexte): string[] => c.locataires.filter((l) => adressesUniques(l.emails).length === 0).map(prenomNom);

export function icsDuRdv(c: Contexte, previsiteId: number, rdv: RdvPrevisite, sequence: number, maintenant: Date): MailPrevisite['ics'] {
  return {
    nom: NOM_FICHIER_ICS,
    contenu: invitationIcs({ uid: uidPrevisite(previsiteId, c.expediteur.split('@')[1] ?? ''), sequence, rdv, maintenant,
      titre: `Pré-visite d’état des lieux de sortie — ${c.adresse}`, lieu: c.adresse,
      // 🔴 Arno (10/11/2026, confidentialité) — aucun nom dans l'invitation : elle part aux locataires (et sans liste de participants).
      description: `Pré-visite d’état des lieux de sortie du logement situé ${c.adresse}.` }),
  };
}

/**
 * Les mails aux locataires (confirmation ou modification) : 🔴 UN PAR LOCATAIRE (Arno, 10/11/2026, confidentialité) — seul destinataire,
 * « Bonjour Prénom NOM », sans copie visible, avec « Mail envoyé par … » (l'expéditeur de l'agence, décision remise d'Arno) ; puis la COPIE INTERNE (gestion@ et la personne connectée, qui
 * étaient en copie visible avant). Vide si aucun locataire n'a d'adresse. PUR (le contexte est lu).
 */
export function mailLocataires(c: Contexte, previsiteId: number, rdv: RdvPrevisite, sequence: number, ancien: RdvPrevisite | null, maintenant: Date,
  retouches?: Retouches,
  /** 🔴 Arno (18/11/2026) — les liens personnels « J'accepte » / « Je refuse » de chaque locataire (par occupation) ; absents : le mail d'avant. */
  liens?: ReadonlyMap<number, LiensReponse>): MailPrevisite[] {
  const sorte = ancien === null ? 'previsite_locataires' as const : 'previsite_locataires_modif' as const;
  const objet = ancien === null ? objetConfirmationLocataires(c.adresse, rdv) : objetModificationLocataires(c.adresse, rdv);
  const retouche = retouches?.[sorte];
  const paragraphesDe = (l: Pick<Contexte['locataires'][number], 'nom' | 'prenom'>) => (ancien === null
    ? paragraphesConfirmationLocataires({ adresse: c.adresse, locataires: [l], rdv, ...(retouche ? { retouche } : {}) })
    : paragraphesModificationLocataires({ adresse: c.adresse, locataires: [l], rdv, ancien, ...(retouche ? { retouche } : {}) }));
  // 🔴 Arno (10/11/2026, texte modifiable) — chaque locataire : SON mail, depuis les parties (la retouche vaut pour chacun, avec son nom).
  const ics = icsDuRdv(c, previsiteId, rdv, sequence, maintenant);
  // 🔴🔴 (Arno, 17/11/2026) un mail PAR ADRESSE
  const envois = c.locataires.flatMap((l) => { const m = mailRdvLocataire({ sorte, de: c.expediteur, objet, adresse: c.adresse, rdv, ancien, locataire: l, qui: c.qui,
    signature: c.signature, ...(retouche ? { retouche } : {}), ics, boutons: liens?.get(l.occupationId) ?? null }); return m === null ? [] : unMailParAdresse(m); });
  const premier = c.locataires.find((l) => adressesUniques(l.emails).length > 0);
  const copie = premier === undefined ? null : copieInterneLocataires({ sorte, de: c.expediteur, a: copiesAvis(c.expediteur, c.qui, []), objet, envois,
    locataires: c.locataires, paragraphes: paragraphesDe(premier), qui: c.qui, signature: c.signature });
  return copie === null ? envois : [...envois, copie];
}

/**
 * 🔴 Arno (11/11/2026, lot 2) — la note de la tâche de pré-visite : la mission et la FICHE D'INTERVENTION (locataires, propriétaires,
 * logement et annexes), lue dans l'encart du bail ; à défaut d'encart, le récapitulatif d'avant. Réservée aux COLLÈGUES.
 */
export async function noteMissionPrevisite(ids: readonly number[], c: Pick<Contexte, 'adresse' | 'locataires'> | null, preavis?: { recuLe: string; dateMax: string } | null): Promise<string> {
  const e = ids.length === 0 ? null : await encartDuBail(ids[0]).catch(() => null);
  if (e === null) return c === null ? 'Mission : pré-visite d’état des lieux de sortie.' : recapitulatifMission(c);
  return texteMission({ mission: 'pré-visite d’état des lieux de sortie', fiche: ficheDepuisEncart(e), preavis: preavis ?? null });
}

export const recapitulatifMission = (c: Pick<Contexte, 'adresse' | 'locataires'>): string =>
  [`Mission : pré-visite d’état des lieux de sortie.`, '', `Adresse : ${c.adresse}`, '',
    `Locataire${c.locataires.length > 1 ? 's' : ''} :`, ...c.locataires.map((l) => `· ${[prenomNom(l), ...adressesUniques(l.emails)].join(' — ')}`)].join('\n');

export interface MailApercu { sorte: string; objet: string; a: string[]; cc: string[]; texte: string; piece?: string | null;
  /** 🔴 Arno (10/11/2026, texte modifiable) — les parties, pour « Modifier le texte » ; `modifie` : le texte a été modifié. */
  edition?: import('./texteModifiable').EditionMail; modifie?: boolean;
  /** 🔴 Arno (15/11/2026) — la FAMILLE du mail (étiquette et couleur de la carte), le ou les locataires destinataires (nom), les pièces jointes
   *  de CE mail, et ce qui part vraiment en recette / pour un préavis de test (`recette`). */
  famille?: FamilleMail; destinataire?: string; pieces?: string[]; recette?: string }

/**
 * 🔴 Arno (15/11/2026) — un mail prêt, tel que le récapitulatif le montre : sa famille, le nom du ou des locataires qu'il vise (une carte par
 * locataire : chacun reçoit son propre mail), ses pièces jointes, la mention de recette. Les adresses des destinataires restent celles du mail.
 */
export function etiqueterApercu(m: MailApercu, famille: FamilleMail, c: Pick<Contexte, 'locataires'>, o: { pieces?: readonly string[] } = {}): MailApercu {
  const dest = new Set(m.a.map((x) => x.trim().toLowerCase()));
  const noms = famille === 'locataire'
    ? c.locataires.filter((l) => adressesUniques(l.emails).some((x) => dest.has(x.trim().toLowerCase()))).map(prenomNom) : [];
  const recette = mentionRecetteCourante(m, famille);
  return { ...m, famille, ...(noms.length > 0 ? { destinataire: noms.join(', ') } : {}), ...(o.pieces && o.pieces.length > 0 ? { pieces: [...o.pieces] } : {}),
    ...(recette !== null ? { recette } : {}) };
}

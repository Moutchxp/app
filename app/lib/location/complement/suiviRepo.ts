/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — L'OUTIL DE SUIVI « COMPLÉMENTS PROPRIÉTAIRES » (code INTERNE ; Arno, 05/12/2026) ══════════════════════════════
 *
 * Compteurs (sollicités, en attente, retour partiel, complétée, arrêtée, classée), recherche (propriétaire, bien, adresse, e-mail), et pour
 * chaque demande : les informations demandées et leur état, l'historique (envoi, relances, ouvertures, réponses), et les gestes — compléter un
 * champ (au téléphone avec le propriétaire), accepter / refuser une valeur proposée, modifier les informations demandées ou le rythme, arrêter
 * les relances, relancer maintenant, classer avec un motif obligatoire. Tout geste est journalisé avec son auteur ; RIEN ne s'efface.
 */
import type { ReglageEnvoiDecompteLu } from './envoiDecompteRepo';
import { query, withTransaction } from '../../db/client';
import { aRecuUneReponse, arretManuel, maximumAtteint, motifRappelsRefuses, phraseMaximum, statutRelances, toutValideParBouton, type StatutRelances } from './statutsSuivi';
import type { Auteur } from '../../gestion/gestes';
import { modifierPersonne } from '../../gestion/annuaireEditionRepo';
import { journaliser as journaliserBien } from '../encartBienRepo';
import { DPE_NON_SOUMIS } from '../bienComplet';
import { clesDemandables, descripteur, LIBELLE_AUCUN_EQUIPEMENT, LIBELLE_PAS_DE_DIGICODE, libelleComplet, lireCleAnnexe, SUFFIXE_AUCUN, validerReponse, VALEUR_AUCUN,
  type AdresseSaisie, type ValeurNormalisee } from './catalogue';
import { completerIdentite, demandablesEnBase, identites, journaliser, lireLot, lireRythme } from './demandeRepo';
import { aDemanderEncore, COLONNES_BIEN, envoyerRelance, rappelsRefusesLe, reclasserDemandesOuvertes, restants, SQL_CLES_OBTENUES } from './traitementRepo';
import { artefactDeRubriqueRetiree, etatRempliAgence, EVENEMENTS_SAISIE_AGENCE, type EtatRempliAgence } from './resteADemander';
import { ecrireAnnexe, viderAnnexe } from './annexesRepo';
import { raisonNonVidable, saisieVide } from './vider';
import { realignerBatimentDuBien } from '../../gestion/digicodesBienRepo';
import { classerDemandesTerminees, confirmerEcartAgo, ecrireValeur, ignorerEcartAgo, refuserValeur, validerValeurs } from './validationRepo';
import { ecartsDesDemandes, noterPreRemplissage, preRemplissageAgo } from './ecartAgoRepo';
import type { EcartAgo } from './ecartAgo';
import { estRetiree, motifClassementValide } from './catalogue';
import { colonneExisteMemo } from '../sondeLocation';
import type { DepsTraitement } from './traitementRepo';
import { piecesDesDemandes, type PieceLue } from './piecesRepo';
import { proprietairesDesDemandes } from './proprietairesDemandeRepo';
import type { ProprietaireSuivi } from './proprietairesDemande';

export type StatutDemande = 'en_attente' | 'retour_partiel' | 'completee' | 'arretee' | 'classee';
export interface ChampSuivi { cle: string; libelle: string; etat: string; origine: string | null; rempli_le: string | null; rempli_par: string | null;
  /** la valeur du PROPRIÉTAIRE (reçue, ou proposée à valider), lisible */ propose: string | null;
  /** la valeur actuelle de la fiche (bien ou propriétaire), lisible */ valeur: string | null;
  /** 🔴 (Arno, 05/12/2026) la valeur du propriétaire a été « prise en compte » par un collaborateur (le rouge s'éteint, la mention reste) */
  prisEnCompte: boolean; prisLe: string | null; prisPar: string | null;
  /** 🔴 (05/12/2026) refusée : quand et par qui (la valeur refusée reste dans `propose`) */ refuseLe?: string | null; refusePar?: string | null;
  /** 🔴🔴 (Arno, 05/12/2026) « Modifier » : quand et par qui ; une valeur du PROPRIÉTAIRE modifiée par l'agence garde sa valeur d'origine et sa date */
  modifieLe?: string | null; modifiePar?: string | null; valeurProprietaire?: string | null; proprietaireLe?: string | null;
  /** 🔴 (05/12/2026) la valeur actuelle, telle qu'un champ de saisie la reçoit (le champ rouvert par « Modifier » en part) */ saisie?: Record<string, string>;
  /** 🔴🔴 (Arno, 15/12/2026) une date d'AGO que le propriétaire a MODIFIÉE (565) : la date enregistrée, la sienne, et la décision de l'agence (qui, quand) */
  ecart?: EcartAgo | null;
  /** 🔴🔴 (Arno, 15/12/2026, après-midi) une rubrique « remplie par l'agence » : l'est-elle VRAIMENT ? (sinon : « Demandé » ou « Non demandé ») */
  rempliAgence?: EtatRempliAgence }
/** Un commentaire du PROPRIÉTAIRE : l'auteur est posé par le code (jamais lu dans le texte). */
export interface CommentaireProprietaire { auteur: 'proprietaire'; texte: string; recuLe: string }
export interface EvenementSuivi { le: string; evenement: string; resultat: string | null; auteur: string | null; ip: string | null; detail: Record<string, unknown> | null }
export interface DemandeSuivi {
  id: number; statut: StatutDemande; motifArret: string | null; classementMotif: string | null;
  lotId: number | null; proprietaireId: number; proprietaire: string; email: string; adresse: string | null;
  creeLe: string; creePar: string; dernierMailLe: string | null; relancesFaites: number; relancesMax: number | null; rythmeJours: number;
  relancesActives: boolean; prochaineRelanceLe: string | null; champsDemandes: string[]; champs: ChampSuivi[]; historique: EvenementSuivi[];
  commentaires: CommentaireProprietaire[];
  /** 🔴 (Arno, 05/12/2026) ce qui se DEMANDE ENCORE au propriétaire (vide, ni reçu ni complété par l'agence) : la suite de la demande (étape 2) */
  aDemander?: string[];
  /** 🔴 (Arno, 05/12/2026) la famille du bien : l'intitulé de sa carte (« Logement loué », « Local loué », « Parking loué ») */
  famille?: 'logement' | 'local' | 'parking' | null;
  /** 🔴🔴 (Arno, 05/12/2026) le statut des relances (calculé ici, sur l'état réel des relances programmées) : la pastille de chaque ligne */
  relances?: StatutRelances;
  /** 🔴 (Arno, 05/12/2026) « Tout validé » par le bouton « Tout valider » (vert plein) ; sinon ligne par ligne (contour vert) */
  toutValideParBouton?: boolean;
  /** 🔴 (Arno, 05/12/2026) le propriétaire a envoyé au moins une information : « Suite de la demande » passe en dernier */
  aRepondu?: boolean;
  /** 🔴🔴 (Arno, 05/12/2026) le propriétaire a CONFIRMÉ l'arrêt des rappels, le … (« Relances annulées par le propriétaire » ; plus aucune relance) */
  rappelsRefusesLe?: string | null;
  /** 🔴 (Arno, 05/12/2026) une NOUVELLE RÉPONSE (que personne n'a encore ouverte) : reçue le … ; sinon `null` */
  nouvelleReponseLe?: string | null;
  /** 🔴🔴 (Arno, 14/12/2026) les pièces jointes du propriétaire (PV d'AG, avis de taxe foncière, attestations PNO et d'entretien) et leur rangement */
  pieces?: PieceSuivi[];
  /** 🔴🔴 (Arno, 16/12/2026, 10h21) la colonne « Propriétaire » de la ligne dépliée : les propriétaires du bien (ceux de sa fiche) et le destinataire,
   *  avec leurs coordonnées connues en base ; absent d'une lecture d'avant, ou si elle a échoué (la colonne ne s'affiche pas) */
  proprietaires?: ProprietaireSuivi[];
}
/** Une pièce jointe telle que l'écran la montre (sa clé de stockage reste sur le serveur). */
export type PieceSuivi = Omit<PieceLue, 'cleStockage'>;
export interface Compteurs { total: number; en_attente: number; retour_partiel: number; completee: number; arretee: number; classee: number;
  /** 🔴🔴 (Arno, 05/12/2026) « Relances annulées par le propriétaire » (arrêt confirmé, ni complète ni classée) */ annulees?: number;
  /** les demandes qui ont au moins une valeur proposée par le propriétaire, à accepter ou refuser */ a_valider: number;
  /** 🔴 (Arno, 05/12/2026) « à traiter » : en attente, retour partiel, ou une valeur proposée à valider (sans doublon) — la pastille du raccourci */ a_traiter: number }

/** Le nombre de demandes « à traiter » (le raccourci de l'accueil Location : visible seulement au-delà de 0). */
export const SQL_A_TRAITER = `SELECT count(*)::int AS n FROM location_complement_demande d WHERE d.statut IN ('en_attente', 'retour_partiel')
  OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')
  OR EXISTS (SELECT 1 FROM location_complement_champ c WHERE c.demande_id = d.id
    AND (c.etat = 'propose' OR (c.etat = 'recu' AND c.origine = 'proprietaire' AND c.pris_en_compte_le IS NULL)))`;
/** 🔴🔴 (Arno, 05/12/2026) les demandes qui ont une NOUVELLE RÉPONSE : reçue du propriétaire, que personne n'a encore ouverte. */
export const SQL_NOUVELLES = `SELECT count(DISTINCT r.demande_id)::int AS n FROM location_complement_reponse r WHERE r.sorte = 'reponse' AND r.vue_le IS NULL`;
/** La pastille du raccourci : les nouvelles réponses (rouge) ; sinon les demandes à traiter (grise). */
export async function pastilleComplements(): Promise<{ aTraiter: number; nouvelles: number }> {
  const ok = (await query<{ ok: boolean }>(`SELECT to_regclass('public.location_complement_demande') IS NOT NULL AS ok`)).rows[0]?.ok === true;
  if (!ok) return { aTraiter: 0, nouvelles: 0 };
  const vue = (await query<{ ok: boolean }>(`SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'location_complement_reponse' AND column_name = 'vue_le') AS ok`)).rows[0]?.ok === true;
  return { aTraiter: (await query<{ n: number }>(SQL_A_TRAITER)).rows[0]?.n ?? 0, nouvelles: vue ? (await query<{ n: number }>(SQL_NOUVELLES)).rows[0]?.n ?? 0 : 0 };
}

/** 🔴🔴 (Arno, 05/12/2026) un collaborateur OUVRE la ligne (ou le lien de la notification) : la réponse n'est plus nouvelle, pour tout le monde ; journalisé. */
export async function marquerVue(demandeId: number, auteur: Auteur): Promise<IssueGeste> {
  const { rows } = await query<{ id: string }>(`UPDATE location_complement_reponse SET vue_le = now(), vue_par = $2 WHERE demande_id = $1 AND sorte = 'reponse' AND vue_le IS NULL RETURNING id::text`,
    [demandeId, auteur.libelle]);
  if (rows.length > 0) await journaliser((s, p) => query(s, p), { demandeId, evenement: 'reponse_ouverte', resultat: 'ok', auteur, detail: { reponses: rows.length } });
  return { etat: 'ok', data: { vues: rows.length } };
}

export async function nombreATraiter(): Promise<number> {
  const ok = (await query<{ ok: boolean }>(`SELECT to_regclass('public.location_complement_demande') IS NOT NULL AS ok`)).rows[0]?.ok === true;
  return ok ? (await query<{ n: number }>(SQL_A_TRAITER)).rows[0]?.n ?? 0 : 0;
}

const lisible = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
  if (typeof v === 'object') { const a = v as Partial<AdresseSaisie>; return `${a.voie ?? ''}, ${a.codePostal ?? ''} ${a.commune ?? ''}`.trim(); }
  if (typeof v === 'number') return v.toLocaleString('fr-FR');
  const s = String(v);
  for (const d of ['dpeClasse', 'typeLogement', 'typeLocal', 'parkingType', 'parkingSituation']) {
    const o = descripteur(d)?.options?.find((x) => x.valeur === s);
    if (o !== undefined) return o.libelle;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
  return s;
};

/** 🔴 (Arno, 05/12/2026) une valeur → ce qu'en reçoit le champ de saisie (« Modifier » rouvre le champ avec elle) : oui / non, « 41,8 », AAAA-MM-JJ ;
 *  une adresse : son texte (à CHOISIR de nouveau dans la liste). PUR. */
export function saisieDe(cle: string, v: unknown): Record<string, string> {
  if (v === null || v === undefined || v === '') return {};
  // 🔴 (14/12/2026) « Pas de digicode » d'une entrée ; les équipements (leurs cases, ou « Aucun »)
  const t0 = descripteur(cle)?.type;
  if (t0 === 'digicode' && v === false) return { [`${cle}${SUFFIXE_AUCUN}`]: '1' };
  if (t0 === 'equipements') return String(v) === VALEUR_AUCUN ? { [`${cle}${SUFFIXE_AUCUN}`]: '1' } : Object.fromEntries(String(v).split(',').filter(Boolean).map((x) => [`${cle}_${x}`, '1']));
  if (typeof v === 'boolean') return { [cle]: v ? 'oui' : 'non' };
  if (typeof v === 'number') return { [cle]: String(v).replace('.', ',') };
  if (typeof v === 'object') {
    const a = v as Partial<AdresseSaisie>;
    return { [`${cle}_saisie`]: [a.voie ?? '', [a.codePostal ?? '', a.commune ?? ''].filter(Boolean).join(' ')].filter(Boolean).join(', ') };
  }
  const t = descripteur(cle)?.type;
  // un nombre lu en base (« 52.4 ») : saisi à la française (« 52,4 »)
  if ((t === 'nombre' || t === 'montant') && /^-?\d+\.\d+$/.test(String(v))) return { [cle]: String(v).replace('.', ',') };
  return { [cle]: String(v) };
}

/** La valeur d'une rubrique, lisible (listes fermées : leur libellé ; oui / non ; nombres à la française). PUR. */
export function valeurLisible(cle: string, v: unknown): string | null {
  if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) return null;
  // 🔴 (14/12/2026) le digicode d'une entrée : « Pas de digicode » ; les équipements : leurs noms, ou « Aucun équipement à entretenir »
  const type = descripteur(cle)?.type;
  if (type === 'digicode' && v === false) return LIBELLE_PAS_DE_DIGICODE;
  if (type === 'equipements') {
    const s = String(v);
    if (s === VALEUR_AUCUN) return LIBELLE_AUCUN_EQUIPEMENT;
    return s.split(',').map((x) => descripteur(cle)?.options?.find((o) => o.valeur === x)?.libelle ?? x).join(', ');
  }
  if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
  const s = String(v);
  const o = descripteur(cle)?.options?.find((x) => x.valeur === s);
  if (o !== undefined) return o.libelle;
  if (/^\d+(\.\d+)?$/.test(s) && descripteur(cle)?.type === 'nombre') return Number(s).toLocaleString('fr-FR');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
  return s;
}

/** La liste du suivi (la plus récente d'abord), filtrée par la recherche, et les compteurs (de tout, sans filtre). */
export async function lireSuivi(recherche: string | null): Promise<{ disponible: boolean; compteurs: Compteurs; demandes: DemandeSuivi[];
  /** 🔴🔴 (Arno, 15/12/2026) le réglage de l'envoi du décompte (568) : automatique ou manuel, les destinataires — l'écran dit à qui il est parti */
  envoiDecompte?: ReglageEnvoiDecompteLu }> {
  const ok = (await query<{ ok: boolean }>(`SELECT to_regclass('public.location_complement_demande') IS NOT NULL AS ok`)).rows[0]?.ok === true;
  const vide: Compteurs = { total: 0, en_attente: 0, retour_partiel: 0, completee: 0, arretee: 0, classee: 0, a_valider: 0, a_traiter: 0, annulees: 0 };
  if (!ok) return { disponible: false, compteurs: vide, demandes: [] };
  // 🔴 (Arno, 05/12/2026) le classement automatique, appliqué aussi aux demandes déjà dans cet état (recalcul à la lecture)
  await classerDemandesTerminees().catch((e: unknown) => console.error('[complement] classement automatique', (e as Error)?.message));
  const { rows: c } = await query<{ statut: StatutDemande; n: number }>(`SELECT statut, count(*)::int AS n FROM location_complement_demande GROUP BY statut`);
  const compteurs = { ...vide };
  for (const r of c) { compteurs[r.statut] = r.n; compteurs.total += r.n; }
  const avecRefus = await colonneExisteMemo('location_complement_demande', 'rappels_refuses_le');
  compteurs.annulees = (await query<{ n: number }>(`SELECT count(*)::int AS n FROM location_complement_demande WHERE statut = 'arretee' AND motif_arret = 'refus_relances'`)).rows[0]?.n ?? 0;
  // 🔴 (Arno, 05/12/2026) UN SEUL « À valider » : proposée, ou recopiée pas encore validée
  compteurs.a_valider = (await query<{ n: number }>(`SELECT count(DISTINCT demande_id)::int AS n FROM location_complement_champ
    WHERE etat = 'propose' OR (etat = 'recu' AND origine = 'proprietaire' AND pris_en_compte_le IS NULL)`)).rows[0]?.n ?? 0;
  compteurs.a_traiter = (await query<{ n: number }>(SQL_A_TRAITER)).rows[0]?.n ?? 0;
  const terme = (recherche ?? '').trim().slice(0, 100);
  const { rows } = await query<Record<string, unknown>>(`
    SELECT d.id::text AS id, d.statut, d.motif_arret, d.classement_motif, d.lot_id::text AS lot_id, d.proprietaire_id::text AS proprietaire_id,
           concat_ws(' ', d.public_prenom, d.public_nom) AS proprietaire, d.destinataire_email AS email, d.public_adresse AS adresse, d.cree_le::text AS cree_le,
           d.cree_par_libelle, d.dernier_mail_le::text AS dernier_mail_le, d.relances_faites, d.relances_max, d.rythme_jours, d.relances_actives,
           d.prochaine_relance_le::text AS prochaine, d.champs, ${avecRefus ? `to_char(d.rappels_refuses_le AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')` : 'NULL::text'} AS rappels_refuses_le
      FROM location_complement_demande d
      LEFT JOIN gestion_annuaire_lot lo ON lo.id = d.lot_id
     WHERE $1 = '' OR concat_ws(' ', d.public_prenom, d.public_nom, d.public_adresse, d.destinataire_email, lo.adresse, lo.commune, lo.code_postal, d.lot_id::text)
           ILIKE '%' || replace(replace($1, '%', ''), '_', '') || '%'
     ORDER BY d.cree_le DESC, d.id DESC LIMIT 300`, [terme]);
  const ids = rows.map((r) => Number(r.id));
  const { rows: ch } = ids.length === 0 ? { rows: [] as Record<string, unknown>[] } : await query<Record<string, unknown>>(
    `SELECT demande_id::text AS d, cle, etat, origine, rempli_le::text AS rempli_le, rempli_par_libelle, valeur_proposee, pris_en_compte_le::text AS pris_le,
        -- 🔴 (05/12/2026) « Validé le … par Prénom Nom » : le compte (son identifiant) devient son prénom et son nom
        coalesce((SELECT nullif(concat_ws(' ', u.prenom, u.nom), '') FROM admin_utilisateur u WHERE lower(u.identifiant) = lower(pris_en_compte_par) LIMIT 1), pris_en_compte_par) AS pris_en_compte_par, refuse_le::text AS refuse_le, modifie_le::text AS modifie_le, valeur_proprietaire, proprietaire_le::text AS proprietaire_le,
        coalesce((SELECT nullif(concat_ws(' ', u.prenom, u.nom), '') FROM admin_utilisateur u WHERE lower(u.identifiant) = lower(modifie_par) LIMIT 1), modifie_par) AS modifie_par,
        coalesce((SELECT nullif(concat_ws(' ', u.prenom, u.nom), '') FROM admin_utilisateur u WHERE lower(u.identifiant) = lower(refuse_par) LIMIT 1), refuse_par) AS refuse_par FROM location_complement_champ WHERE demande_id = ANY($1::bigint[]) ORDER BY id`, [ids]);
  const { rows: jo } = ids.length === 0 ? { rows: [] as Record<string, unknown>[] } : await query<Record<string, unknown>>(
    `SELECT demande_id::text AS d, le::text AS le, evenement, resultat, auteur_libelle, ip, detail,
        -- 🔴 (05/12/2026) « Relances arrêtées par Prénom Nom » : le compte devient son prénom et son nom
        coalesce((SELECT nullif(concat_ws(' ', u.prenom, u.nom), '') FROM admin_utilisateur u WHERE lower(u.identifiant) = lower(auteur_libelle) LIMIT 1), auteur_libelle) AS auteur_nom
      FROM location_complement_journal
      WHERE demande_id = ANY($1::bigint[]) ORDER BY le DESC, id DESC`, [ids]);
  const { rows: co } = ids.length === 0 ? { rows: [] as Record<string, unknown>[] } : await query<Record<string, unknown>>(
    `SELECT demande_id::text AS d, texte, recu_le::text AS recu_le FROM location_complement_commentaire WHERE demande_id = ANY($1::bigint[]) ORDER BY recu_le, id`, [ids]);
  // la valeur ACTUELLE de chaque rubrique (la fiche du bien, la fiche du propriétaire), pour le tableau de synthèse
  const actuelles = new Map<string, Record<string, unknown>>();
  const familles = new Map<string, 'logement' | 'local' | 'parking' | null>();
  // 🔴 (Arno, 05/12/2026, audit de la lenteur) plus de requêtes par ligne : chaque bien lu UNE fois (en parallèle), les propriétaires en UNE requête
  const idsLots = [...new Set(rows.filter((r) => r.lot_id !== null).map((r) => Number(r.lot_id)))];
  const lots = new Map(await Promise.all(idsLots.map(async (id) => [id, await lireLot(id)] as const)));
  const proprios = new Map((await identites([...new Set(rows.map((r) => Number(r.proprietaire_id)))])).map((p) => [p.id, p]));
  for (const r of rows) {
    const lot = r.lot_id === null ? null : lots.get(Number(r.lot_id)) ?? null;
    familles.set(String(r.id), lot?.etat.famille ?? null);
    const p = proprios.get(Number(r.proprietaire_id));
    actuelles.set(String(r.id), { ...(lot?.etat ?? {}), ...(p === undefined ? {} : { prenom: p.prenom, adresseResidence: p.adresse,
      telephone: p.telephones > 0 ? `${p.telephones} numéro${p.telephones > 1 ? 's' : ''}` : null, email: p.emails.join(', ') || null }) });
  }
  const demandes: DemandeSuivi[] = rows.map((r) => ({
    id: Number(r.id), statut: r.statut as StatutDemande, motifArret: (r.motif_arret as string | null) ?? null, classementMotif: (r.classement_motif as string | null) ?? null,
    lotId: r.lot_id === null ? null : Number(r.lot_id), proprietaireId: Number(r.proprietaire_id), proprietaire: String(r.proprietaire ?? ''), email: String(r.email),
    adresse: (r.adresse as string | null) ?? null, creeLe: String(r.cree_le), creePar: String(r.cree_par_libelle ?? ''), dernierMailLe: (r.dernier_mail_le as string | null) ?? null,
    relancesFaites: Number(r.relances_faites), relancesMax: r.relances_max === null ? null : Number(r.relances_max), rythmeJours: Number(r.rythme_jours),
    relancesActives: r.relances_actives === true, prochaineRelanceLe: (r.prochaine as string | null) ?? null,
    // 🔴🔴 (Arno, 15/12/2026) une rubrique RETIRÉE (l'« exercice concerné ») n'est plus montrée comme demandée ; une valeur déjà reçue reste lisible
    champsDemandes: ((r.champs as string[]) ?? []).filter((c) => !estRetiree(c)),
    champs: ch.filter((x) => x.d === r.id && !(estRetiree(String(x.cle)) && x.etat === 'demande')).map((x) => ({ cle: String(x.cle), libelle: descripteur(String(x.cle))?.libelle ?? String(x.cle), etat: String(x.etat),
      origine: (x.origine as string | null) ?? null, rempli_le: (x.rempli_le as string | null) ?? null, rempli_par: (x.rempli_par_libelle as string | null) ?? null,
      propose: lisible(x.valeur_proposee), valeur: valeurLisible(String(x.cle), actuelles.get(String(r.id))?.[String(x.cle)]),
      prisEnCompte: x.pris_le !== null && x.pris_le !== undefined, prisLe: (x.pris_le as string | null) ?? null, prisPar: (x.pris_en_compte_par as string | null) ?? null,
      refuseLe: (x.refuse_le as string | null) ?? null, refusePar: (x.refuse_par as string | null) ?? null,
      modifieLe: (x.modifie_le as string | null) ?? null, modifiePar: (x.modifie_par as string | null) ?? null,
      valeurProprietaire: lisible(x.valeur_proprietaire), proprietaireLe: (x.proprietaire_le as string | null) ?? null,
      saisie: saisieDe(String(x.cle), (() => { const a = actuelles.get(String(r.id))?.[String(x.cle)]; const ident = descripteur(String(x.cle))?.cible === 'proprietaire';
        return (ident && String(x.cle) !== 'prenom') || a === null || a === undefined || a === '' ? x.valeur_proposee : a; })()) })),
    // l'IP n'est montrée qu'en clair court (sujet de cadence) ; l'agent utilisateur ne quitte pas la base
    historique: jo.filter((x) => x.d === r.id).map((x) => ({ le: String(x.le), evenement: String(x.evenement), resultat: (x.resultat as string | null) ?? null,
      auteur: (x.auteur_libelle as string | null) ?? null, ip: (x.ip as string | null) ?? null, detail: (x.detail as Record<string, unknown> | null) ?? null })),
    commentaires: co.filter((x) => x.d === r.id).map((x) => ({ auteur: 'proprietaire' as const, texte: String(x.texte), recuLe: String(x.recu_le) })),
    rappelsRefusesLe: (r.rappels_refuses_le as string | null) ?? null,
  }));
  const { rows: nv } = ids.length === 0 ? { rows: [] as { d: string; le: string }[] } : await query<{ d: string; le: string }>(
    `SELECT demande_id::text AS d, max(recu_le)::text AS le FROM location_complement_reponse WHERE demande_id = ANY($1::bigint[]) AND sorte = 'reponse' AND vue_le IS NULL GROUP BY demande_id`, [ids])
    .catch(() => ({ rows: [] as { d: string; le: string }[] }));
  // 🔴🔴 (Arno, 14/12/2026) les pièces jointes du propriétaire et leur rangement (jamais leur clé de stockage : elle ne quitte pas le serveur)
  const pieces = await piecesDesDemandes(ids).catch(() => []);
  // 🔴🔴 (Arno, 15/12/2026) les dates d'AGO MODIFIÉES par le propriétaire (565) : l'écart et la décision, sur leur rubrique
  const ecarts = await ecartsDesDemandes(ids).catch(() => []);
  for (const d of demandes) for (const c of d.champs) c.ecart = ecarts.find((e) => e.demandeId === d.id && e.cle === c.cle) ?? null;
  // 🔴🔴 (Arno, 16/12/2026, 10h21) « les coordonnées du propriétaire : téléphone et mail » dans la ligne dépliée — en lectures groupées ; un échec de
  //    cette lecture ne prive pas l'écran du reste : la colonne ne s'affiche pas
  const proprietaires = await proprietairesDesDemandes(demandes.map((d) => ({ id: d.id, lotId: d.lotId, proprietaireId: d.proprietaireId })))
    .catch(() => new Map<number, ProprietaireSuivi[]>());
  for (const d of demandes) { const p = proprietaires.get(d.id); if (p !== undefined) d.proprietaires = p; }
  // 🔴🔴 (Arno, 15/12/2026, après-midi) « Complété par l'agence » : seulement une VRAIE saisie de l'agence (journalisée), ou une rubrique que la fiche règle ;
  //    sinon « Demandé » / « Non demandé » (l'état gardé en base n'est pas modifié : il est relu)
  await Promise.all(demandes.map(async (d) => {
    const suspects0 = d.champs.filter((c) => c.etat === 'rempli_agence' && (c.valeurProprietaire ?? null) === null);
    if (suspects0.length === 0) return;
    const saisies = new Set(jo.filter((x) => Number(x.d) === d.id && (EVENEMENTS_SAISIE_AGENCE as readonly string[]).includes(String(x.evenement)))
      .map((x) => String((x.detail as Record<string, unknown> | null)?.cle ?? '')));
    // 🔴🔴 (Arno, 15/12/2026, 23h52) une rubrique RETIRÉE posée « remplie par l'agence » par la minuterie, sans saisie : elle ne se montre pas (jamais un faux
    //    « Complété par l'agence ») — une valeur reçue, ou une vraie saisie de l'agence, reste lisible
    d.champs = d.champs.filter((c) => !artefactDeRubriqueRetiree({ retiree: estRetiree(c.cle), etat: c.etat, valeurProprietaire: c.valeurProprietaire, saisieParLAgence: saisies.has(c.cle) }));
    const suspects = suspects0.filter((c) => d.champs.includes(c));
    if (suspects.length === 0) return;
    const aVerifier = suspects.filter((c) => !saisies.has(c.cle)).map((c) => c.cle);
    const reste = aVerifier.length === 0 ? new Set<string>()
      : new Set(await restants({ id: d.id, lot_id: d.lotId, proprietaire_id: d.proprietaireId, champs: aVerifier }).catch(() => [] as string[]));
    for (const c of suspects) {
      c.rempliAgence = etatRempliAgence({ saisieParLAgence: saisies.has(c.cle), restante: reste.has(c.cle), demandee: d.champsDemandes.includes(c.cle) });
    }
  }));
  for (const d of demandes) {
    d.pieces = pieces.filter((p) => p.demandeId === d.id).map(({ cleStockage: _cle, ...p }) => p);
    d.nouvelleReponseLe = nv.find((x) => Number(x.d) === d.id)?.le ?? null;
    d.famille = familles.get(String(d.id)) ?? null;
    d.relances = statutRelances(d, arretManuel(jo.filter((x) => Number(x.d) === d.id).map((x) => ({ evenement: String(x.evenement), le: String(x.le),
      auteur: (x.auteur_nom as string | null) ?? null, detail: null }))));
    d.toutValideParBouton = toutValideParBouton(d.historique);
    d.aRepondu = aRecuUneReponse(d);
  }
  // ce qui se demande encore : les demandes ouvertes, en parallèle (plus une à une)
  await Promise.all(demandes.filter((d) => d.statut === 'en_attente' || d.statut === 'retour_partiel' || d.statut === 'completee' || (d.statut === 'arretee' && d.rappelsRefusesLe))
    .map(async (d) => { d.aDemander = await aDemanderEncore({ id: d.id, lot_id: d.lotId, proprietaire_id: d.proprietaireId, champs: d.champsDemandes }).catch(() => []); }));
  const envoiDecompte = await (await import('./envoiDecompteRepo')).lireReglageEnvoiDecompte().catch(() => null);
  return { disponible: true, compteurs, demandes, ...(envoiDecompte === null ? {} : { envoiDecompte }) };
}

/* ══ LES GESTES ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

export const REPONSE_EN_ATTENTE = 'Une réponse du propriétaire est en cours de traitement : réessayez dans quelques minutes.';
async function reponseEnAttente(demandeId: number): Promise<boolean> {
  return (await query<{ n: number }>('SELECT count(*)::int AS n FROM location_complement_reponse WHERE demande_id = $1 AND traite_le IS NULL', [demandeId])).rows[0]!.n > 0;
}

export type IssueGeste = { etat: 'ok'; data?: unknown } | { etat: 'refus'; motif: string };
const OUVERTS = ['en_attente', 'retour_partiel'];

async function lireDemande(id: number): Promise<{ id: number; lot_id: number | null; proprietaire_id: number; statut: string; champs: string[];
  /** 🔴 (Arno, 14/12/2026) le compte des relances du cycle et son maximum : « Reprendre » et « Rythme » ne rallument rien qui ne partirait pas */
  relances_faites: number; relances_max: number | null } | null> {
  const { rows } = await query<{ id: string; lot_id: string | null; proprietaire_id: string; statut: string; champs: string[]; relances_faites: number | null; relances_max: number | null }>(
    'SELECT id::text, lot_id::text, proprietaire_id::text, statut, champs, relances_faites, relances_max FROM location_complement_demande WHERE id = $1', [id]);
  const r = rows[0];
  return r === undefined ? null : { id: Number(r.id), lot_id: r.lot_id === null ? null : Number(r.lot_id), proprietaire_id: Number(r.proprietaire_id), statut: r.statut, champs: r.champs,
    relances_faites: Number(r.relances_faites ?? 0), relances_max: r.relances_max === null || r.relances_max === undefined ? null : Number(r.relances_max) };
}

const aujourdhui = (): string => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
/** Une valeur saisie dans le suivi (mêmes règles strictes que la page du propriétaire). */
function valeurSaisie(cle: string, champs: Record<string, string>): { ok: true; v: ValeurNormalisee } | { ok: false; motif: string } {
  const r = validerReponse([cle], Object.fromEntries(Object.entries(champs).filter(([k]) => k === cle || k.startsWith(`${cle}_`))), aujourdhui());
  if (!r.ok) return { ok: false, motif: Object.values(r.erreurs).join(' ') || 'Valeur refusée.' };
  const v = r.valeurs[cle];
  return v === undefined ? { ok: false, motif: 'Valeur vide.' } : { ok: true, v };
}

/** « Compléter » un champ (au téléphone avec le propriétaire) : écrit dans la fiche s'il est ENCORE VIDE (origine : agence). */
export async function completerChamp(demandeId: number, cle: string, champs: Record<string, string>, auteur: Auteur): Promise<IssueGeste> {
  const d = await lireDemande(demandeId);
  if (d === null) return { etat: 'refus', motif: 'Demande introuvable.' };
  const desc = descripteur(cle);
  if (desc === undefined || !desc.envoyable) return { etat: 'refus', motif: 'Champ inconnu.' };
  const v = valeurSaisie(cle, champs);
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  if (desc.cible === 'proprietaire') {
    const r = await completerIdentite(d.proprietaire_id, { [cle]: v.v } as never, auteur);
    if (!r.ecrits.includes(cle)) return { etat: 'refus', motif: r.motifs.join(' ') || 'Ce champ est déjà rempli sur la fiche du propriétaire.' };
  } else {
    if (d.lot_id === null) return { etat: 'refus', motif: 'Cette demande ne vise aucun bien.' };
    // 🔴 (05/12/2026) une donnée de l'IMMEUBLE (syndic, digicode, bâtiment, escalier, AG) : écrite par son registre, comme à la validation
    if (desc.aValiderToujours === true) {
      if (cle === 'taxeFonciereMontant' || cle === 'taxeFonciereAnnee') return { etat: 'refus', motif: 'La taxe foncière se saisit dans la fiche du bien (montant ET année de l’avis).' };
      const refus = await ecrireValeur({ ...d, lot_id: d.lot_id }, cle, v.v, auteur);
      if (refus !== null) return { etat: 'refus', motif: refus };
    }
    const ecrit = desc.aValiderToujours === true || await withTransaction(async (q) => {
      if (lireCleAnnexe(cle) !== null) return (await ecrireAnnexe(q, d.lot_id!, cle, v.v)).ecrit;
      if (cle === 'dpeClasse' && v.v === DPE_NON_SOUMIS) {
        return (await q(`UPDATE gestion_annuaire_lot SET dpe_non_soumis = true WHERE id = $1 AND dpe_classe IS NULL AND coalesce(dpe_non_soumis, false) = false RETURNING id`, [d.lot_id])).rows.length > 0;
      }
      const c = COLONNES_BIEN[cle]!;
      const vide = c.sorte === 'texte' ? `(${c.colonne} IS NULL OR btrim(${c.colonne}) = '')` : `${c.colonne} IS NULL`;
      return (await q(`UPDATE gestion_annuaire_lot SET ${c.colonne} = $2 WHERE id = $1 AND ${vide} RETURNING id`, [d.lot_id, v.v])).rows.length > 0;
    });
    if (!ecrit) return { etat: 'refus', motif: 'Ce champ est déjà rempli sur la fiche du bien : rien n’est écrasé.' };
    await journaliserBien(d.lot_id, { titre: 'Compléments (suivi « Compléments propriétaires »)' }, [{ champ: libelleComplet(cle), avant: '—', apres: lisible(v.v) ?? '' }], auteur).catch(() => undefined);
  }
  await query(`INSERT INTO location_complement_champ (demande_id, cle, etat, origine, rempli_le, rempli_par_libelle) VALUES ($1, $2, 'rempli_agence', 'agence', now(), $3)
    ON CONFLICT (demande_id, cle) DO UPDATE SET etat = 'rempli_agence', origine = 'agence', rempli_le = now(), rempli_par_libelle = $3`, [d.id, cle, auteur.libelle]);
  await journaliser((s, p) => query(s, p), { demandeId: d.id, evenement: 'completer_agence', resultat: 'ok', auteur, detail: { cle } });
  await reclasserDemandesOuvertes({ demandeId: d.id }, auteur);
  await classerDemandesTerminees({ demandeId: d.id }, auteur);
  return { etat: 'ok' };
}

/**
 * 🔴🔴 (Arno, 05/12/2026) « MODIFIER » UNE INFORMATION DÉJÀ RENSEIGNÉE : complétée par l'agence, ou donnée par le propriétaire (validée ou encore « À valider »).
 * La nouvelle valeur REMPLACE celle de la fiche (l'écriture de la validation : colonne du bien, annexe, registre des digicodes, AG, fiche du propriétaire —
 * un téléphone ou un e-mail s'AJOUTE, jamais à la place d'un autre). Une valeur du propriétaire garde sa valeur d'origine et sa date (`valeur_proprietaire`,
 * `proprietaire_le` ; jamais effacées) : la ligne passe « Modifié par l'agence », n'est plus « À valider » (les compteurs suivent). Journalisé avec l'auteur.
 */
export async function modifierChamp(demandeId: number, cle: string, champs: Record<string, string>, auteur: Auteur): Promise<IssueGeste> {
  const d = await lireDemande(demandeId);
  if (d === null) return { etat: 'refus', motif: 'Demande introuvable.' };
  if (await reponseEnAttente(d.id)) return { etat: 'refus', motif: REPONSE_EN_ATTENTE };
  const desc = descripteur(cle);
  if (desc === undefined || !desc.envoyable) return { etat: 'refus', motif: 'Champ inconnu.' };
  const { rows } = await query<{ etat: string; origine: string | null; valeur_proposee: ValeurNormalisee | null; rempli_le: Date | null; valeur_proprietaire: unknown;
    proprietaire_le: Date | string | null }>(
    `SELECT etat, origine, valeur_proposee, rempli_le, valeur_proprietaire, proprietaire_le FROM location_complement_champ WHERE demande_id = $1 AND cle = $2`, [d.id, cle]);
  const ch = rows[0];
  const duProprietaire = ch !== undefined && (ch.etat === 'propose' || (ch.etat === 'recu' && ch.origine === 'proprietaire'));
  const deLAgence = ch !== undefined && (ch.etat === 'rempli_agence' || (ch.etat === 'recu' && ch.origine === 'agence'));
  if (!duProprietaire && !deLAgence) return { etat: 'refus', motif: 'Cette information n’est pas renseignée : utilisez « Compléter ».' };
  if (cle === 'taxeFonciereMontant' || cle === 'taxeFonciereAnnee') return { etat: 'refus', motif: 'La taxe foncière se modifie dans la fiche du bien (montant ET année de l’avis).' };
  if (cle === 'syndic') return { etat: 'refus', motif: 'Le syndic se change depuis la fiche du bien (bloc Syndic) : rien n’est modifié ici.' };
  /**
   * 🔴🔴 (Arno, 15/12/2026, 23h52) « pouvoir sauvegarder une info du propriétaire en enregistrant un champ vide » — une information donnée par le PROPRIÉTAIRE
   * (à valider, validée, ou déjà modifiée par l'agence), enregistrée VIDE : la fiche du bien redevient « non renseigné » ; la valeur d'avant (historique du
   * bien) et celle du propriétaire (journal du suivi, `valeur_proprietaire`) restent. Une rubrique qui vit ailleurs (registre, autre fiche) : la raison.
   * Une valeur de l'AGENCE vide : refusée comme avant.
   */
  const duProprietaireALOrigine = duProprietaire || (ch.valeur_proprietaire !== null && ch.valeur_proprietaire !== undefined);
  const vide = saisieVide(cle, champs);
  let apres: string | null;
  if (vide) {
    if (!duProprietaireALOrigine) return { etat: 'refus', motif: 'Valeur vide.' };
    const raison = raisonNonVidable(cle);
    if (raison !== null) return { etat: 'refus', motif: raison };
    if (d.lot_id === null) return { etat: 'refus', motif: 'Cette demande ne vise aucun bien.' };
    const refus = await viderValeur(d.lot_id, cle, auteur).catch((e: unknown) => `Erreur : ${(e as Error).message}`);
    if (refus !== null) return { etat: 'refus', motif: refus };
    apres = null;
  } else {
    const v = valeurSaisie(cle, champs);
    if (!v.ok) return { etat: 'refus', motif: v.motif };
    const refus = await ecrireValeur({ ...d }, cle, v.v, auteur, new Map(), 'Modifié par l’agence (suivi « Compléments propriétaires »)')
      .catch((e: unknown) => `Erreur : ${(e as Error).message}`);
    if (refus !== null) return { etat: 'refus', motif: refus };
    apres = lisible(v.v);
  }
  // la valeur du propriétaire dite au journal : celle qu'il a donnée (une valeur déjà modifiée par l'agence : sa valeur d'origine, pour un champ vidé)
  const avant = duProprietaire ? lisible(ch.valeur_proposee) : vide ? lisible(ch.valeur_proprietaire as ValeurNormalisee | null) : null;
  const recueLe = duProprietaire ? ch.rempli_le : ch.proprietaire_le;
  await withTransaction(async (q) => {
    // la valeur d'origine du propriétaire : posée à la PREMIÈRE modification, jamais réécrite ensuite (ni effacée)
    await q(`UPDATE location_complement_champ SET etat = 'rempli_agence', origine = 'agence', modifie_le = now(), modifie_par = $3,
        valeur_proprietaire = CASE WHEN valeur_proprietaire IS NULL AND $4 THEN valeur_proposee ELSE valeur_proprietaire END,
        proprietaire_le = CASE WHEN proprietaire_le IS NULL AND $4 THEN rempli_le ELSE proprietaire_le END,
        rempli_le = CASE WHEN $4 THEN rempli_le ELSE now() END, rempli_par_libelle = CASE WHEN $4 THEN rempli_par_libelle ELSE $3 END
      WHERE demande_id = $1 AND cle = $2`, [d.id, cle, auteur.libelle, duProprietaire]);
    await journaliser(q, { demandeId: d.id, evenement: 'modifier_agence', resultat: 'ok', auteur, detail: {
      cle, origine: duProprietaire ? 'proprietaire' : 'agence', apres, ...(vide ? { vide: true } : {}),
      ...(avant !== null ? { valeurProprietaire: avant, recueLe: recueLe instanceof Date ? recueLe.toISOString() : recueLe } : {}) } });
  });
  await reclasserDemandesOuvertes({ demandeId: d.id }, auteur);
  await classerDemandesTerminees({ demandeId: d.id }, auteur);
  return { etat: 'ok' };
}

/** Une valeur brute de la fiche, dite au journal (oui / non en toutes lettres). */
const brutLisible = (v: string | null): string | null => (v === 'true' ? 'Oui' : v === 'false' ? 'Non' : v);
/**
 * 🔴🔴 (Arno, 15/12/2026, 23h52) VIDER une information du bien (colonne de sa fiche, bâtiment — relié de nouveau à aucun bâtiment —, cage d'escalier, champ
 * d'une annexe) ; l'Historique du bien garde la valeur d'avant. Rend `null` (vidée) ou le motif (rien n'est vidé).
 */
async function viderValeur(lotId: number, cle: string, auteur: Auteur): Promise<string | null> {
  const fait = await withTransaction(async (q): Promise<{ avant: string | null } | null> => {
    if (lireCleAnnexe(cle) !== null) { const a = await viderAnnexe(q, lotId, cle); return a.vide ? { avant: a.avant } : null; }
    const col = cle === 'batiment' || cle === 'escalier' ? cle : COLONNES_BIEN[cle]?.colonne;
    if (col === undefined) return null;
    const { rows } = await q<{ v: string | null; ns?: boolean | null }>(`SELECT ${col}::text AS v${cle === 'dpeClasse' ? ', dpe_non_soumis AS ns' : ''} FROM gestion_annuaire_lot WHERE id = $1`, [lotId]);
    if (rows[0] === undefined) return null;
    // le DPE « Non soumis » tient lieu de classe : vider la classe le retire aussi
    await q(`UPDATE gestion_annuaire_lot SET ${col} = NULL${cle === 'dpeClasse' ? ', dpe_non_soumis = NULL' : ''} WHERE id = $1`, [lotId]);
    if (cle === 'batiment') await realignerBatimentDuBien(q, lotId, null, auteur);
    return { avant: cle === 'dpeClasse' && rows[0].v === null && rows[0].ns === true ? DPE_NON_SOUMIS : brutLisible(rows[0].v) };
  });
  if (fait === null) return 'Cette information n’a pas pu être vidée (annexe détachée ?) : rien n’a été modifié.';
  await journaliserBien(lotId, { titre: 'Modifié par l’agence (suivi « Compléments propriétaires ») : information vidée' },
    [{ champ: libelleComplet(cle), avant: fait.avant ?? '—', apres: '—' }], auteur).catch(() => undefined);
  return null;
}

/** 🔴 (Arno, 05/12/2026) « Accepter » d'avant = « Valider » : la valeur est écrite dans la fiche et passe en vert (`validationRepo`). */
export async function accepterPropose(demandeId: number, cle: string, auteur: Auteur): Promise<IssueGeste> {
  const r = await validerValeurs(demandeId, cle, auteur);
  return r.etat === 'ok' ? (r.data.refus.length > 0 ? { etat: 'refus', motif: r.data.refus.map((x) => x.motif).join(' ') } : { etat: 'ok' }) : r;
}

/** « Refuser » : une valeur jamais recopiée reste hors de la fiche ; une valeur recopiée en est retirée ; barrée dans le suivi (`validationRepo`). */
export async function refuserPropose(demandeId: number, cle: string, auteur: Auteur): Promise<IssueGeste> {
  const r = await refuserValeur(demandeId, cle, auteur);
  return r.etat === 'ok' ? (r.data.refus.length > 0 ? { etat: 'ok', data: r.data } : { etat: 'ok' }) : r;
}

/** Modifier les informations demandées POUR LES PROCHAINES RELANCES : envoyables, encore vides, du bien et de CE propriétaire seulement. */
export async function modifierChampsDemandes(demandeId: number, brut: readonly unknown[], auteur: Auteur): Promise<IssueGeste> {
  const d = await lireDemande(demandeId);
  if (d === null) return { etat: 'refus', motif: 'Demande introuvable.' };
  if (!OUVERTS.includes(d.statut)) return { etat: 'refus', motif: 'Cette demande est close.' };
  if (await reponseEnAttente(d.id)) return { etat: 'refus', motif: REPONSE_EN_ATTENTE };
  const lot = d.lot_id === null ? null : await lireLot(d.lot_id);
  // 🔴🔴 (15/12/2026) les manques ET les proposables (le décompte, les AGO) : le calcul de la création — ils n'étaient plus retirés sans un mot
  const demandables = await demandablesEnBase(lot, d.proprietaire_id);
  const champs = clesDemandables(brut).filter((c) => demandables.has(c));
  if (champs.length === 0) return { etat: 'refus', motif: 'Aucune information à demander : celles cochées sont déjà remplies (ou ne se demandent pas au propriétaire).' };
  const preRempli = await preRemplissageAgo(d.lot_id, champs).catch(() => null);
  await withTransaction(async (q) => {
    await q('UPDATE location_complement_demande SET champs = $2::text[] WHERE id = $1', [d.id, champs]);
    for (const c of champs) {
      await q(`INSERT INTO location_complement_champ (demande_id, cle) VALUES ($1, $2) ON CONFLICT (demande_id, cle) DO UPDATE SET etat = 'demande'
        WHERE location_complement_champ.etat = 'retire'`, [d.id, c]);
    }
    await q(`UPDATE location_complement_champ SET etat = 'retire' WHERE demande_id = $1 AND etat = 'demande' AND NOT (cle = ANY($2::text[]))`, [d.id, champs]);
    // 🔴🔴 (Arno, 15/12/2026) la page du lien en cours montre ces rubriques : les dates d'AGO connues à ce jour, pré-remplies
    await noterPreRemplissage(q, d.id, preRempli);
    await journaliser(q, { demandeId: d.id, evenement: 'modifier_champs', resultat: 'ok', auteur, detail: { avant: d.champs, apres: champs } });
  });
  return { etat: 'ok' };
}

/**
 * 🔴🔴 (Arno, 15/12/2026) TRANCHER l'écart d'une date d'AGO modifiée par le propriétaire : « Confirmer la nouvelle date » (elle remplace celle de la
 * copropriété ; l'ancienne reste dans l'historique des AG) ou « Ignorer » (la date enregistrée est gardée). Journalisé (qui, quand) — `validationRepo`.
 */
export async function trancherEcart(demandeId: number, cle: string, decision: unknown, auteur: Auteur): Promise<IssueGeste> {
  if (decision !== 'confirmer' && decision !== 'ignorer') return { etat: 'refus', motif: 'Décision inconnue : « Confirmer la nouvelle date » ou « Ignorer ».' };
  const r = decision === 'confirmer' ? await confirmerEcartAgo(demandeId, cle, auteur) : await ignorerEcartAgo(demandeId, cle, auteur);
  return r.etat === 'ok' ? (r.data.refus.length > 0 ? { etat: 'refus', motif: r.data.refus.map((x) => x.motif).join(' ') } : { etat: 'ok' }) : r;
}

/** Le rythme, le plafond et la marche des relances automatiques. */
export async function modifierRythme(demandeId: number, rythme: unknown, max: unknown, actives: unknown, auteur: Auteur): Promise<IssueGeste> {
  const d = await lireDemande(demandeId);
  if (d === null) return { etat: 'refus', motif: 'Demande introuvable.' };
  if (!OUVERTS.includes(d.statut)) return { etat: 'refus', motif: 'Cette demande est close.' };
  const r = lireRythme(rythme, max);
  if (!r.ok) return { etat: 'refus', motif: r.motif };
  const on = actives === true;
  // 🔴🔴 (Arno, 05/12/2026) l'arrêt confirmé par le propriétaire : les relances ne se rallument pas
  const refus = on ? await rappelsRefusesLe(d.id) : null;
  if (refus !== null) return { etat: 'refus', motif: motifRappelsRefuses(refus) };
  // 🔴🔴 (Arno, 14/12/2026) « Plus jamais d'état "actif" affiché sans relance réellement programmée » : rallumer avec le maximum déjà atteint ne programmerait
  //    rien (la passe ne prend plus la demande) — refusé, avec ce qu'il faut faire
  if (on && maximumAtteint({ relancesFaites: d.relances_faites, relancesMax: r.max })) {
    return { etat: 'refus', motif: `${phraseMaximum({ relancesFaites: d.relances_faites, relancesMax: r.max })} : augmentez le nombre de relances, ou démarrez un nouveau cycle par « Reprendre les relances ».` };
  }
  await withTransaction(async (q) => {
    await q(`UPDATE location_complement_demande SET rythme_jours = $2, relances_max = $3, relances_actives = $4,
        prochaine_relance_le = CASE WHEN $4 THEN coalesce(dernier_mail_le, now()) + make_interval(days => $2) ELSE NULL END WHERE id = $1`, [d.id, r.rythme, r.max, on]);
    await journaliser(q, { demandeId: d.id, evenement: 'modifier_rythme', resultat: 'ok', auteur, detail: { rythme: r.rythme, max: r.max, actives: on } });
  });
  return { etat: 'ok' };
}

/**
 * 🔴🔴 (Arno, 05/12/2026) « Arrêter les relances » : la demande RESTE « En attente », relances SUSPENDUES (mention « Relances arrêtées » et bouton
 * « Reprendre les relances ») ; le lien du propriétaire reste valable. (L'arrêt définitif d'avant — « Arrêtée » — reste pour le refus du propriétaire et
 * le mail en erreur ; classer se fait par « Classer définitivement ».)
 */
export async function arreterDemande(demandeId: number, auteur: Auteur): Promise<IssueGeste> {
  const d = await lireDemande(demandeId);
  if (d === null) return { etat: 'refus', motif: 'Demande introuvable.' };
  if (!OUVERTS.includes(d.statut)) return { etat: 'refus', motif: 'Cette demande est close.' };
  await withTransaction(async (q) => {
    await q(`UPDATE location_complement_demande SET relances_actives = false, prochaine_relance_le = NULL WHERE id = $1`, [d.id]);
    await journaliser(q, { demandeId: d.id, evenement: 'arreter', resultat: 'ok', auteur });
  });
  return { etat: 'ok' };
}

/**
 * « Reprendre les relances » : au rythme de la demande, à partir de maintenant.
 * 🔴🔴 (Arno, 14/12/2026) LE MAXIMUM DÉJÀ ATTEINT (« 5 relances sur 5 déjà envoyées ») : CE QU'IL FAISAIT AVANT — il rallumait l'interrupteur et posait une
 * date, et rien ne serait parti (la passe ne prend plus une demande au maximum), sous une pastille « Relances arrêtées ». Désormais il est refusé tel quel ;
 * avec `nouveauCycle` (le rythme et le nombre de relances choisis dans la fenêtre — par défaut tous les 2 jours, 5 au plus), un NOUVEAU CYCLE démarre : le
 * compteur repart à zéro, la première relance est programmée au rythme choisi ; le journal garde les relances passées (et le nombre de l'ancien cycle).
 */
export async function reprendreRelances(demandeId: number, auteur: Auteur,
  o: { nouveauCycle?: unknown; rythmeJours?: unknown; relancesMax?: unknown } = {}): Promise<IssueGeste> {
  const d = await lireDemande(demandeId);
  if (d === null) return { etat: 'refus', motif: 'Demande introuvable.' };
  const refus = await rappelsRefusesLe(d.id);
  if (refus !== null) return { etat: 'refus', motif: motifRappelsRefuses(refus) };
  if (!OUVERTS.includes(d.statut)) return { etat: 'refus', motif: 'Cette demande est close.' };
  const etat = { relancesFaites: d.relances_faites, relancesMax: d.relances_max };
  if (maximumAtteint(etat)) {
    if (o.nouveauCycle !== true) return { etat: 'refus', motif: `${phraseMaximum(etat)} : démarrez un nouveau cycle de relances (rythme et nombre) pour reprendre.` };
    const r = lireRythme(o.rythmeJours, o.relancesMax);
    if (!r.ok) return { etat: 'refus', motif: r.motif };
    await withTransaction(async (q) => {
      await q(`UPDATE location_complement_demande SET relances_faites = 0, rythme_jours = $2, relances_max = $3, relances_actives = true,
          prochaine_relance_le = now() + make_interval(days => $2) WHERE id = $1`, [d.id, r.rythme, r.max]);
      await journaliser(q, { demandeId: d.id, evenement: 'reprendre', resultat: 'ok', auteur,
        detail: { nouveauCycle: true, rythme: r.rythme, max: r.max, relancesPrecedentes: d.relances_faites } });
    });
    return { etat: 'ok' };
  }
  await withTransaction(async (q) => {
    await q(`UPDATE location_complement_demande SET relances_actives = true, prochaine_relance_le = now() + make_interval(days => rythme_jours) WHERE id = $1`, [d.id]);
    await journaliser(q, { demandeId: d.id, evenement: 'reprendre', resultat: 'ok', auteur });
  });
  return { etat: 'ok' };
}

/**
 * 🔴🔴 (Arno, 05/12/2026) « Continuer à demander les informations manquantes » (après un retour partiel, ou une valeur refusée) : les rubriques choisies
 * (seulement celles qui se demandent encore), le rythme, le plafond, le message ; puis UN NOUVEAU LIEN (l'ancien se ferme), un mail « Rappel — … » qui ne
 * demande que ce qui manque encore, les relances automatiques au rythme choisi ; la demande repasse « En attente ».
 */
export async function continuerDemande(demandeId: number, o: { champs: readonly unknown[]; rythmeJours: unknown; relancesMax: unknown; message: unknown }, auteur: Auteur,
  deps: DepsTraitement = {}): Promise<IssueGeste> {
  const d = await lireDemande(demandeId);
  if (d === null) return { etat: 'refus', motif: 'Demande introuvable.' };
  if (!['en_attente', 'retour_partiel', 'completee'].includes(d.statut)) return { etat: 'refus', motif: 'Cette demande est close : classée ou arrêtée.' };
  // 🔴🔴 (Arno, 05/12/2026) « Continuer à demander » envoie un mail au propriétaire : refusé après l'arrêt qu'il a confirmé (rien n'est écrit)
  const refus = await rappelsRefusesLe(d.id);
  if (refus !== null) return { etat: 'refus', motif: motifRappelsRefuses(refus) };
  if (await reponseEnAttente(d.id)) return { etat: 'refus', motif: REPONSE_EN_ATTENTE };
  const r = lireRythme(o.rythmeJours, o.relancesMax);
  if (!r.ok) return { etat: 'refus', motif: r.motif };
  const message = typeof o.message === 'string' && o.message.trim() !== '' ? o.message.replace(/\r\n?/g, '\n').trim() : null;
  if (message !== null && message.length > 2000) return { etat: 'refus', motif: 'Le message personnel fait 2 000 caractères au plus.' };
  const lot = d.lot_id === null ? null : await lireLot(d.lot_id);
  // 🔴🔴 (15/12/2026) les manques ET les proposables (le décompte, les AGO) : le calcul de la création — le décompte se redemande
  const demandables = await demandablesEnBase(lot, d.proprietaire_id);
  // 🔴🔴 (Arno, 15/12/2026, après-midi) une rubrique « remplie par l'agence » sans saisie (le décompte, les AGO, par la minuterie) se redemande
  const { rows: recus } = await query<{ cle: string }>(SQL_CLES_OBTENUES, [d.id]);
  const deja = new Set(recus.map((x) => x.cle));
  const champs = clesDemandables(o.champs).filter((c) => demandables.has(c) && !deja.has(c));
  if (champs.length === 0) return { etat: 'refus', motif: 'Plus rien à demander : les informations choisies sont déjà reçues ou remplies.' };
  await withTransaction(async (q) => {
    await q(`UPDATE location_complement_demande SET champs = $2::text[], statut = 'en_attente', relances_actives = true, rythme_jours = $3, relances_max = $4,
        relances_faites = 0, message_perso = $5, clos_le = NULL WHERE id = $1`, [d.id, champs, r.rythme, r.max, message]);
    for (const c of champs) {
      await q(`INSERT INTO location_complement_champ (demande_id, cle) VALUES ($1, $2) ON CONFLICT (demande_id, cle) DO UPDATE SET etat = 'demande'
        WHERE location_complement_champ.etat IN ('retire', 'refuse')`, [d.id, c]);
    }
    await q(`UPDATE location_complement_champ SET etat = 'retire' WHERE demande_id = $1 AND etat = 'demande' AND NOT (cle = ANY($2::text[]))`, [d.id, champs]);
    await journaliser(q, { demandeId: d.id, evenement: 'continuer', resultat: 'ok', auteur, detail: { champs, rythme: r.rythme, max: r.max, message: message !== null } });
  });
  // 🔴 (Arno, 14/12/2026) le mail de « Redemander » se dit tel dans l'historique du bien
  const e = await envoyerRelance(d.id, auteur, { ...deps, manuelle: true, redemande: true });
  if (e.etat === 'ok') return { etat: 'ok' };
  if (e.etat === 'completee') return { etat: 'ok', data: { completee: true } };
  return { etat: 'refus', motif: e.motif ?? 'Le mail n’est pas parti.' };
}

/** 🔴🔴 (Arno, 05/12/2026) les motifs proposés pour « Classer définitivement » (un seul choix ; « Autre motif » : texte obligatoire). */
export { MOTIFS_CLASSEMENT, motifClassementValide } from './catalogue';

/** Classer définitivement, avec un motif de la liste (« Autre motif : … » avec son texte) : relances arrêtées, liens fermés ; rien n'est effacé. */
export async function classerDemande(demandeId: number, motif: unknown, auteur: Auteur): Promise<IssueGeste> {
  const m = motifClassementValide(motif);
  if (m === null) return { etat: 'refus', motif: 'Choisissez un motif de la liste (« Autre motif » : précisez-le).' };
  const d = await lireDemande(demandeId);
  if (d === null) return { etat: 'refus', motif: 'Demande introuvable.' };
  if (d.statut === 'classee') return { etat: 'refus', motif: 'Cette demande est déjà classée.' };
  await withTransaction(async (q) => {
    await q(`UPDATE location_complement_demande SET statut = 'classee', classement_motif = $2, relances_actives = false, prochaine_relance_le = NULL, clos_le = now() WHERE id = $1`, [d.id, m]);
    await q(`UPDATE location_complement_jeton SET ferme_le = now(), ferme_motif = 'classee' WHERE demande_id = $1 AND ferme_le IS NULL`, [d.id]);
    await journaliser(q, { demandeId: d.id, evenement: 'classer', resultat: 'ok', auteur, detail: { motif: m } });
  });
  return { etat: 'ok' };
}

/** « Relancer maintenant » (hors créneau compris : le geste est humain) ; une demande en retour partiel repasse « En attente ». */
export async function relancerMaintenant(demandeId: number, auteur: Auteur): Promise<IssueGeste> {
  if (await reponseEnAttente(demandeId)) return { etat: 'refus', motif: REPONSE_EN_ATTENTE };
  const r = await envoyerRelance(demandeId, auteur, { manuelle: true });
  if (r.etat === 'ok') {
    await query(`UPDATE location_complement_demande SET statut = 'en_attente' WHERE id = $1 AND statut = 'retour_partiel'`, [demandeId]);
    return { etat: 'ok' };
  }
  if (r.etat === 'completee') return { etat: 'ok', data: { completee: true } };
  return { etat: 'refus', motif: r.motif ?? 'La relance n’est pas partie.' };
}

/* ══ LA FICHE DU BIEN : les valeurs proposées à valider et les commentaires du propriétaire (Arno, 05/12/2026) ════════════════════════════════ */

export interface ProposeFiche { demandeId: number; cle: string; libelle: string; valeur: string | null; proprietaire: string; recuLe: string | null;
  /** 'propose' : à accepter ou refuser ; 'recu' : intégrée à la fiche ; 'refuse' (05/12/2026) : refusée */ etat: 'propose' | 'recu' | 'refuse'; prisEnCompte: boolean;
  /** 🔴 (05/12/2026) validée (ou refusée) le … par … */ decideLe?: string | null; decidePar?: string | null;
  /** 🔴🔴 (Arno, 15/12/2026, 22h41) la valeur telle qu'enregistrée (texte, nombre, oui / non) : le bloc « Caractéristiques » écrit en vert une ligne égale
   *  à la valeur VALIDÉE (`valeursVertes.ts`) — la même lecture, au même droit Location */ brute?: unknown }
/** Sur la fiche du bien : toutes les valeurs du propriétaire (proposées, ou reçues et intégrées) et ses commentaires. */
export async function complementsDuLot(lotId: number): Promise<{ proposes: ProposeFiche[]; commentaires: (CommentaireProprietaire & { proprietaire: string })[] }> {
  const ok = (await query<{ ok: boolean }>(`SELECT to_regclass('public.location_complement_commentaire') IS NOT NULL AS ok`)).rows[0]?.ok === true;
  if (!ok) return { proposes: [], commentaires: [] };
  const { rows: p } = await query<Record<string, unknown>>(`SELECT c.demande_id::text AS d, c.cle, c.etat, c.valeur_proposee AS v, c.rempli_le::text AS le,
      c.pris_en_compte_le IS NOT NULL AS pris, concat_ws(' ', d.public_prenom, d.public_nom) AS qui,
      coalesce(c.pris_en_compte_le, c.refuse_le)::text AS decide_le, coalesce((SELECT nullif(concat_ws(' ', u.prenom, u.nom), '') FROM admin_utilisateur u WHERE lower(u.identifiant) = lower(coalesce(c.pris_en_compte_par, c.refuse_par)) LIMIT 1), coalesce(c.pris_en_compte_par, c.refuse_par)) AS decide_par
    FROM location_complement_champ c JOIN location_complement_demande d ON d.id = c.demande_id
    WHERE d.lot_id = $1 AND (c.etat IN ('propose', 'refuse') OR (c.etat = 'recu' AND c.origine = 'proprietaire')) AND c.valeur_proposee IS NOT NULL
    ORDER BY c.rempli_le DESC, c.id DESC`, [lotId]);
  const { rows: m } = await query<Record<string, unknown>>(`SELECT k.texte, k.recu_le::text AS le, concat_ws(' ', d.public_prenom, d.public_nom) AS qui
    FROM location_complement_commentaire k JOIN location_complement_demande d ON d.id = k.demande_id WHERE k.lot_id = $1 ORDER BY k.recu_le DESC, k.id DESC LIMIT 50`, [lotId]);
  return {
    proposes: p.map((x) => ({ demandeId: Number(x.d), cle: String(x.cle), libelle: libelleComplet(String(x.cle)), valeur: lisible(x.v),
      proprietaire: String(x.qui ?? ''), recuLe: (x.le as string | null) ?? null, etat: x.etat === 'propose' ? 'propose' as const : x.etat === 'refuse' ? 'refuse' as const : 'recu' as const,
      prisEnCompte: x.pris === true, decideLe: (x.decide_le as string | null) ?? null, decidePar: (x.decide_par as string | null) ?? null, brute: x.v ?? null })),
    commentaires: m.map((x) => ({ auteur: 'proprietaire' as const, texte: String(x.texte), recuLe: String(x.le), proprietaire: String(x.qui ?? '') })),
  };
}

/**
 * 🔴🔴 « PRIS EN COMPTE » (Arno, 05/12/2026) : la valeur reçue du propriétaire cesse d'être signalée en rouge ; une mention discrète « Propriétaire » garde
 * son origine. Sur UNE rubrique (`cle`), ou sur toutes les valeurs reçues de la demande. Journalisé avec son auteur. Une valeur PROPOSÉE se décide
 * d'abord (Accepter / Refuser).
 */
export async function prendreEnCompte(demandeId: number, cle: string | null, auteur: Auteur): Promise<IssueGeste> {
  // 🔴🔴 (Arno, 05/12/2026) « Pris en compte » / « Tout prendre en compte » d'avant = « Valider » / « Tout valider » : TOUTES les valeurs à valider de la
  // demande (recopiées ET proposées : coordonnées, données d'immeuble…), et plus seulement les recopiées — la cause du « rien ne se passe ».
  const r = await validerValeurs(demandeId, cle, auteur);
  return r.etat === 'ok' ? { etat: 'ok', data: r.data } : r;
}

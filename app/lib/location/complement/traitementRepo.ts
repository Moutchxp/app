/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — RÉPONSES, RELANCES, NOTIFICATIONS (code INTERNE, connexion normale ; Arno, 05/12/2026) ═════════════════════════
 *
 * RÉPONSE (déposée par le rôle public, jamais recopiée par lui) :
 *   · les valeurs sont REVALIDÉES (liste blanche de la demande, types stricts), puis recopiées dans la fiche UNIQUEMENT pour les champs demandés
 *     et encore VIDES (`UPDATE … WHERE col IS NULL`) ; un champ rempli entre-temps par l'agence garde sa valeur, celle du propriétaire devient
 *     « valeur proposée par le propriétaire » (à accepter ou refuser dans le suivi) ; chaque valeur garde son origine (propriétaire / agence, date) ;
 *   · 🔴🔴 (Arno, 05/12/2026) les COORDONNÉES du propriétaire ne sont jamais recopiées : « valeurs proposées » à accepter ou refuser (suivi, fiche) ;
 *   · le commentaire du propriétaire est rangé À PART (table des commentaires, auteur « propriétaire » posé par le code, date), jamais mêlé au
 *     commentaire interne du bien ;
 *   · réponse à tout ce qui était demandé (recopié ou proposé) → « Retour complet » ; sinon « Retour partiel », relances ARRÊTÉES par défaut ;
 *   · accusé de réception au propriétaire ; notification au collaborateur avec ce qui manque encore et le lien du suivi — SANS copie à gestion@
 *     (Arno, 14/12/2026 : la boîte générale en reçoit le récapitulatif) ; les autres notifications gardent gestion@ en copie.
 * « NE PLUS RECEVOIR CES RAPPELS » : arrêtée (refus des relances), collaborateur prévenu.
 * RELANCES : de 9 h à 19 h (Paris), jamais le dimanche, au rythme choisi, dans la limite du maximum ; chaque relance porte un NOUVEAU lien (le jeton
 * en clair n'est jamais gardé) et ne demande que ce qui manque encore ; une adresse rejetée arrête les relances et prévient le collaborateur.
 * Une demande dont l'agence a tout rempli passe « Retour complet » et ses liens se ferment.
 */
import { query, withTransaction, type RequeteTx } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';
import { adresseApplication } from '../../gestion/adresseApplication';
import { chargerConfigGestion } from '../../gestion/config';
import { journaliser as journaliserBien } from '../encartBienRepo';
import { DPE_NON_SOUMIS } from '../bienComplet';
import { momentParis } from '../alerteVingt';
import { coproprieteNon, descripteur, estRetiree, libelleComplet, lireCleAnnexe, SUFFIXE_AUCUN, validerCommentaire, validerReponse, VALEUR_AUCUN, type AdresseSaisie, type ValeurNormalisee } from './catalogue';
import { sorteConfirmation, SUFFIXE_CONFIRME } from '../saisiesAConfirmer';
import { completerIdentite, journaliser, liensPublics, lireLot, manquesEnBase } from './demandeRepo';
import type { IssueClassement, SorteClassement } from './boiteGestionRepo';
import { identificationDuBien, noterBienPublic } from './identificationBienRepo';
import { ecrireAnnexe } from './annexesRepo';
import { envoyerMailComplement, signatureGestion, type IssueMail, type MailComplement } from './envoi';
import { genererJeton, SQL_SANS_ECHEANCE } from './jeton';
import { destinatairesNotification, htmlDemande, mailAccuse, mailNotification, notificationRemplaceeParRecapitulatif, objetDemande, texteDemande,
  type DonneesNotification } from './mails';
import { complementDisponible } from './publicRepo';
import { colonneExisteMemo } from '../sondeLocation';
import { motifRappelsRefuses } from './statutsSuivi';
import { garderMailComplement, refMail } from './historiqueBienRepo';
import { AUCUNE_AGO_REGLEE, restantsDeLaDemande, resteADemander } from './resteADemander';
import { agoEnregistreesDepuis } from './agoConnuesRepo';
import { ecartEnAttente, noterEcartsALaReception, noterPreRemplissage, preRemplissageAgo } from './ecartAgoRepo';
import { AUTEUR_VALIDATION_IDENTIQUE, MOTIF_IDENTIQUE } from './ecartAgo';

/** L'auteur des écritures faites par la réponse du propriétaire (journal de la fiche). */
export const AUTEUR_PROPRIETAIRE: Auteur = { id: null, libelle: 'Propriétaire (formulaire sécurisé)' };
const SYSTEME: Auteur = { id: null, libelle: 'Relances automatiques' };

/** La colonne de la fiche du bien pour chaque clé du catalogue (bien seulement). */
export const COLONNES_BIEN: Record<string, { colonne: string; sorte: 'texte' | 'bool' | 'entier' | 'nombre' | 'date' }> = {
  etage: { colonne: 'etage', sorte: 'texte' }, porte: { colonne: 'porte', sorte: 'texte' }, precisionAcces: { colonne: 'precision_acces', sorte: 'texte' },
  surfaceExterieureM2: { colonne: 'surface_exterieure_m2', sorte: 'nombre' }, ascenseur: { colonne: 'ascenseur', sorte: 'bool' }, typeLogement: { colonne: 'type_logement', sorte: 'texte' },
  typeLocal: { colonne: 'type_local', sorte: 'texte' }, parkingType: { colonne: 'parking_type', sorte: 'texte' }, parkingSituation: { colonne: 'parking_situation', sorte: 'texte' },
  meuble: { colonne: 'meuble', sorte: 'bool' }, nombrePieces: { colonne: 'nombre_pieces', sorte: 'entier' }, surfaceHabitableM2: { colonne: 'surface_habitable_m2', sorte: 'nombre' },
  surfaceCarrezM2: { colonne: 'surface_carrez_m2', sorte: 'nombre' }, surfaceM2: { colonne: 'surface_m2', sorte: 'nombre' }, copropriete: { colonne: 'copropriete', sorte: 'bool' },
  numLotCopro: { colonne: 'num_lot_copro', sorte: 'texte' }, idFiscal: { colonne: 'id_fiscal', sorte: 'texte' }, epoqueConstruction: { colonne: 'epoque_construction', sorte: 'texte' },
  chauffage: { colonne: 'chauffage', sorte: 'texte' }, dpeClasse: { colonne: 'dpe_classe', sorte: 'texte' }, dpeDate: { colonne: 'dpe_date', sorte: 'date' },
  assurancePno: { colonne: 'assurance_pno', sorte: 'bool' }, pnoDateAnniversaire: { colonne: 'pno_date_anniversaire', sorte: 'date' },
  // 🔴 (Arno, 14/12/2026) le n° de place d'un parking : sa « porte »
  numeroPlace: { colonne: 'porte', sorte: 'texte' },
};

/** Une valeur normalisée, revenue en texte de formulaire (pour la revalider avec les mêmes règles). PUR. */
/** Les valeurs déposées : l'étage et le digicode y sont confirmés (la page ne dépose qu'une valeur confirmée). PUR. */
export function confirmesAuDepot(demandees: readonly string[], champs: Record<string, string>): Record<string, string> {
  const r = { ...champs };
  for (const c of demandees) if (sorteConfirmation(c) !== null && (r[c] ?? '') !== '') r[`${c}${SUFFIXE_CONFIRME}`] = '1';
  return r;
}
export function versChamps(valeurs: Record<string, unknown>): Record<string, string> {
  const r: Record<string, string> = {};
  for (const [k, v] of Object.entries(valeurs)) {
    // 🔴🔴 (14/12/2026) « Pas de digicode » d'une entrée (jamais « non » : ce serait lu comme le code NON) ; les équipements : leurs cases, ou « Aucun »
    const type = descripteur(k)?.type;
    if (type === 'digicode' && v === false) { r[`${k}${SUFFIXE_AUCUN}`] = '1'; continue; }
    if (type === 'equipements' && typeof v === 'string') {
      if (v === VALEUR_AUCUN) r[`${k}${SUFFIXE_AUCUN}`] = '1'; else for (const x of v.split(',').filter(Boolean)) r[`${k}_${x}`] = '1';
      continue;
    }
    if (typeof v === 'boolean') r[k] = v ? 'oui' : 'non';
    else if (typeof v === 'number' || typeof v === 'string') r[k] = String(v);
    else if (v !== null && typeof v === 'object') {
      const a = v as Partial<AdresseSaisie>;
      r[`${k}_voie`] = String(a.voie ?? ''); r[`${k}_codePostal`] = String(a.codePostal ?? ''); r[`${k}_commune`] = String(a.commune ?? '');
    } else r[k] = '__invalide__';
  }
  return r;
}

const libelle = (c: string): string => libelleComplet(c);
const lisible = (v: ValeurNormalisee): string => (typeof v === 'boolean' ? (v ? 'Oui' : 'Non') : typeof v === 'object' ? `${v.voie}, ${v.codePostal} ${v.commune}` : String(v));

/** Recopie UNE valeur du bien si le champ est encore vide. Vrai : écrite. */
async function recopierBien(q: RequeteTx, lotId: number, cle: string, v: ValeurNormalisee): Promise<boolean> {
  // 🔴🔴 (Arno, 05/12/2026) les données COMMUNES À L'IMMEUBLE et la taxe foncière ne sont JAMAIS recopiées : « À valider », écrites au « Valider »
  if (descripteur(cle)?.aValiderToujours === true) return false;
  // 🔴 (Arno, 05/12/2026) une rubrique d'ANNEXE : dans la fiche de l'annexe (celle de CE bien seulement), si elle est encore vide
  if (lireCleAnnexe(cle) !== null) return (await ecrireAnnexe(q, lotId, cle, v)).ecrit;
  if (cle === 'dpeClasse' && v === DPE_NON_SOUMIS) {
    const { rows } = await q<{ id: string }>(`UPDATE gestion_annuaire_lot SET dpe_non_soumis = true, dpe_classe = NULL, dpe_date = NULL
      WHERE id = $1 AND dpe_classe IS NULL AND coalesce(dpe_non_soumis, false) = false RETURNING id::text`, [lotId]);
    return rows.length > 0;
  }
  const c = COLONNES_BIEN[cle];
  if (c === undefined) return false;
  const vide = c.sorte === 'texte' ? `(${c.colonne} IS NULL OR btrim(${c.colonne}) = '')` : `${c.colonne} IS NULL`;
  const garde = cle === 'dpeDate' ? ' AND coalesce(dpe_non_soumis, false) = false' : '';
  const { rows } = await q<{ id: string }>(`UPDATE gestion_annuaire_lot SET ${c.colonne} = $2 WHERE id = $1 AND ${vide}${garde} RETURNING id::text`, [lotId, v]);
  return rows.length > 0;
}

interface DemandeLue {
  id: number; lot_id: number | null; proprietaire_id: number; destinataire_email: string; public_adresse: string | null; public_prenom: string | null; public_nom: string;
  champs: string[]; message_perso: string | null; rythme_jours: number; relances_max: number | null; relances_faites: number; statut: string; cree_par_email: string | null;
  public_civilite: string | null;
  public_famille: 'logement' | 'local' | 'parking' | null;
}
const SQL_DEMANDE = `SELECT id::text::int AS id, lot_id::text::int AS lot_id, proprietaire_id::text::int AS proprietaire_id, destinataire_email, public_adresse, public_prenom,
  public_nom, champs, message_perso, rythme_jours, relances_max, relances_faites, statut, cree_par_email, public_civilite, public_famille FROM location_complement_demande`;

export function lienSuivi(demandeId: number, env: Record<string, string | undefined> = process.env): string {
  return `${adresseApplication(env).base}/admin/location/complements?demande=${demandeId}`;
}

/** 🔴🔴 (Arno, 15/12/2026) une date d'AGO reçue qui diffère de la date enregistrée (l'écart, dit par le récapitulatif) */
export interface EcartRecu { cle: string; enregistree: string; saisie: string }
export interface DepsTraitement { envoyer?: (m: MailComplement) => Promise<IssueMail>; signature?: () => Promise<string>; maintenant?: () => Date;
  /** 🔴 (Arno, 14/12/2026, (C)) le récapitulatif à la boîte générale (épreuves : un espion) ; absent : le vrai (`recapitulatifRepo`, chargé à l'appel) */
  recapitulatif?: (o: { reponseId: number; demande: DemandeLue; valeurs: Readonly<Record<string, unknown>>; commentaire: string | null; ecarts?: readonly EcartRecu[] }) => Promise<unknown>;
  /** 🔴🔴 (Arno, 15/12/2026, après-midi) un mail parti, capturé dans la boîte Gestion et classé sur le bien (épreuves : un espion) ; absent : le vrai */
  classer?: (o: { gmailId: string | null | undefined; lotId: number | null; sorte: SorteClassement }) => Promise<IssueClassement>;
  /** 🔴🔴 (Arno, 15/12/2026) le décompte reçu, envoyé aux destinataires réglés si l'envoi est automatique (épreuves : un espion) ; absent : le vrai
   *  (`envoiDecompteRepo`) */
  envoiDecompte?: (o: { demandeId: number; reponseId: number }) => Promise<unknown> }
/** L'envoi réel du décompte (chargé à l'appel), au nom de l'envoi automatique ; il ne part que si le réglage est « Automatique ». */
const envoiDecompteParDefaut = async (o: { demandeId: number; reponseId: number }): Promise<unknown> =>
  (await import('./envoiDecompteRepo')).envoyerDecompteALaReception(o);
/** Le classement réel (chargé à l'appel : la boîte Gestion et Google ne se chargent qu'au premier mail parti). */
const classerParDefaut = async (o: { gmailId: string | null | undefined; lotId: number | null; sorte: SorteClassement }): Promise<IssueClassement> =>
  (await import('./boiteGestionRepo')).classerSurLeBien(o);
/** 🔴🔴 (Arno, 15/12/2026, après-midi) le mail parti pour de vrai (un identifiant Gmail), classé sur le bien ; sinon rien. Jamais d'exception. */
async function classerLeMail(deps: DepsTraitement, r: IssueMail, lotId: number | null, sorte: SorteClassement): Promise<{ boite?: IssueClassement }> {
  if (!r.ok || !r.gmailId) return {};
  const b = await (deps.classer ?? classerParDefaut)({ gmailId: r.gmailId, lotId, sorte }).catch(() => null);
  return b === null ? {} : { boite: b };
}

/**
 * La notification au collaborateur qui a créé la demande (à défaut, à gestion@). 🔴🔴 (Arno, 14/12/2026) « RETIRER la copie gestion@ de la
 * notification envoyée au collaborateur ; la boîte générale ne reçoit plus que le récapitulatif » : une RÉPONSE part sans copie ; les autres
 * notifications gardent gestion@ en copie (`destinatairesNotification`).
 */
async function notifier(d: DemandeLue, n: Omit<DonneesNotification, 'proprietaire' | 'adresse' | 'lienSuivi'>, deps: DepsTraitement): Promise<void> {
  const { a, cc } = destinatairesNotification(n.sorte, d.cree_par_email, await adresseGestion());
  const m = mailNotification({ ...n, proprietaire: [d.public_prenom, d.public_nom].filter(Boolean).join(' '), adresse: d.public_adresse, lienSuivi: lienSuivi(d.id) });
  const mail: MailComplement = { a, cc, objet: m.objet, texte: m.texte, html: m.html };
  const r = await (deps.envoyer ?? envoyerMailComplement)(mail);
  // 🔴 (Arno, 14/12/2026) gardé pour l'historique du bien, cité par le journal
  const garde = await garderMailComplement({ demandeId: d.id, lotId: d.lot_id, sorte: 'notification', auteur: null }, mail, r);
  await journaliser((s, p) => query(s, p), { demandeId: d.id, evenement: 'mail_notification', resultat: r.ok ? 'envoye' : 'echec',
    detail: r.ok ? { a: r.a, sorte: n.sorte, ...refMail(garde) } : { motif: r.motif.slice(0, 300), sorte: n.sorte, ...refMail(garde) } });
}

/** La boîte générale (gestion@) : celle de la configuration du service, à défaut l'adresse connue. */
async function adresseGestion(): Promise<string> {
  return (await chargerConfigGestion().catch(() => null))?.adresseGestion ?? 'gestion@criterimmo.fr';
}

/** 🔴 (Arno, 14/12/2026) le récapitulatif est-il parti (envoyé, ou simulé comme tout mail de recette sans adresse d'essai) ? PUR. */
export const recapitulatifParti = (r: unknown): boolean =>
  typeof r === 'object' && r !== null && ((r as { etat?: unknown }).etat === 'envoye' || (r as { etat?: unknown }).etat === 'simule');

/**
 * 🔴🔴 LA NOTIFICATION ET LE RÉCAPITULATIF D'UNE RÉPONSE (Arno, 14/12/2026). La notification au collaborateur, puis le récapitulatif à la boîte générale
 * (pièces jointes, classé sur le bien) — jamais bloquant. Une demande SANS créateur connu (la notification irait à gestion@ elle-même) : « quand un
 * récapitulatif part à gestion@, NE PAS envoyer en plus la notification à gestion@ (pas de doublon) » — le récapitulatif d'abord ; parti, rien de plus ;
 * pas parti, la notification part à gestion@ comme avant (jamais de silence).
 */
export async function notifierLaReponse(d: DemandeLue, n: Omit<DonneesNotification, 'proprietaire' | 'adresse' | 'lienSuivi'>,
  r: { reponseId: number; valeurs: Readonly<Record<string, unknown>>; commentaire: string | null; ecarts?: readonly EcartRecu[] }, deps: DepsTraitement): Promise<void> {
  const envoyer = deps.recapitulatif ?? (async (o: Parameters<NonNullable<DepsTraitement['recapitulatif']>>[0]) => (await import('./recapitulatifRepo')).envoyerRecapitulatif(o));
  const recapitulatif = async (): Promise<unknown> => envoyer({ reponseId: r.reponseId, demande: d, valeurs: r.valeurs, commentaire: r.commentaire, ...(r.ecarts !== undefined && r.ecarts.length > 0 ? { ecarts: r.ecarts } : {}) })
    .catch((e: unknown) => { console.error('[complement] récapitulatif', (e as Error)?.message); return null; });
  if (notificationRemplaceeParRecapitulatif(n.sorte, d.cree_par_email, await adresseGestion())) {
    if (!recapitulatifParti(await recapitulatif())) await notifier(d, n, deps);
    return;
  }
  await notifier(d, n, deps);
  await recapitulatif();
}

/**
 * 🔴🔴 (Arno, 15/12/2026, après-midi) les rubriques OBTENUES d'une demande ($1) : reçues ou proposées par le propriétaire, ou VRAIMENT complétées par l'agence
 * (« Compléter » / « Modifier », journalisés) — jamais l'état « rempli par l'agence » que la minuterie posait quand la fiche ne disait rien (le décompte, les
 * AGO). Une rubrique que la fiche règle n'est pas « restante » : elle ne se demande pas, quel que soit son état ici (`resteADemander.ts`).
 */
export const SQL_CLES_OBTENUES = `SELECT c.cle FROM location_complement_champ c WHERE c.demande_id = $1 AND (c.etat IN ('recu', 'propose')
  OR (c.etat = 'rempli_agence' AND EXISTS (SELECT 1 FROM location_complement_journal j WHERE j.demande_id = c.demande_id
    AND j.evenement IN ('completer_agence', 'modifier_agence') AND j.detail ->> 'cle' = c.cle)))`;

/** Les clés de la demande encore vides en base (dans l'ordre de la demande). */
/**
 * Les rubriques demandées que la FICHE ne règle pas (`resteADemander.ts`). 🔴🔴 (15/12/2026) CE QU'IL Y AVAIT : les seuls manques de la fiche — le décompte
 * et les AGO, qui n'y manquent jamais, passaient pour obtenus ; la minuterie a ainsi clos la demande n° 1 (production, 14/12 à 22h11:07) avant la réponse.
 */
export async function restants(d: Pick<DemandeLue, 'id' | 'lot_id' | 'proprietaire_id' | 'champs'>): Promise<string[]> {
  const lot = d.lot_id === null ? null : await lireLot(d.lot_id);
  const m = await manquesEnBase(lot, d.proprietaire_id);
  const avecAgo = d.champs.includes('agoDerniere') || d.champs.includes('agoProchaine');
  const ago = !avecAgo || d.lot_id === null ? AUCUNE_AGO_REGLEE
    // la copropriété « Non » : l'AGO est sans objet (elle n'est ni un manque, ni proposée) — réglée
    : lot !== null && coproprieteNon(lot.etat) ? { derniere: true, prochaine: true }
    : await agoEnregistreesDepuis(d.lot_id, d.id);
  return restantsDeLaDemande(d.champs, m, ago);
}

/**
 * 🔴🔴 (Arno, 05/12/2026, point 4 — RÈGLE COMMUNE) ce qui se DEMANDE ENCORE, recalculé au moment de l'envoi : les rubriques demandées encore vides,
 * jamais celles reçues du propriétaire (même pas encore validées), ni celles complétées par l'agence. Une valeur REFUSÉE se redemande (elle manque).
 * 🔴🔴 (15/12/2026) « encore vides » : pour le décompte et les AGO, vides DANS LA DEMANDE (la fiche n'en dit rien) — `resteADemander.ts`.
 */
export async function aDemanderEncore(d: Pick<DemandeLue, 'id' | 'lot_id' | 'proprietaire_id' | 'champs'>): Promise<string[]> {
  const reste = await restants(d as DemandeLue);
  const { rows } = await query<{ cle: string }>(SQL_CLES_OBTENUES, [d.id]);
  const deja = new Set(rows.map((r) => r.cle));
  // la prochaine AGO, facultative : laissée vide dans une réponse du propriétaire (toujours « demandée », jamais refusée), elle ne se demande plus
  const laisseeVide = reste.includes('agoProchaine') && !deja.has('agoProchaine') ? (await query<{ ok: boolean }>(`SELECT
      EXISTS (SELECT 1 FROM location_complement_reponse r WHERE r.demande_id = $1 AND r.sorte = 'reponse' AND r.traite_le IS NOT NULL
        AND NOT (coalesce(r.traite_resultat, '{}'::jsonb) ? 'refus'))
      AND EXISTS (SELECT 1 FROM location_complement_champ c WHERE c.demande_id = $1 AND c.cle = 'agoProchaine' AND c.etat = 'demande') AS ok`, [d.id])).rows[0]?.ok === true
    : false;
  return resteADemander(reste, deja, laisseeVide);
}

/** Ferme les liens encore ouverts d'une demande. */
async function fermerLiens(q: RequeteTx, demandeId: number, motif: 'arretee' | 'classee' | 'completee'): Promise<void> {
  await q(`UPDATE location_complement_jeton SET ferme_le = now(), ferme_motif = $2 WHERE demande_id = $1 AND ferme_le IS NULL`, [demandeId, motif]);
}

/* ══ LES RÉPONSES EN ATTENTE ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

export async function traiterReponsesEnAttente(deps: DepsTraitement = {}): Promise<{ traitees: number }> {
  const { rows } = await query<{ id: string }>(`SELECT id::text FROM location_complement_reponse WHERE traite_le IS NULL ORDER BY recu_le, id LIMIT 50`);
  let traitees = 0;
  for (const r of rows) if (await traiterUneReponse(Number(r.id), deps).catch((e: unknown) => { console.error('[complement] traitement', (e as Error)?.message); return false; })) traitees++;
  return { traitees };
}

async function traiterUneReponse(reponseId: number, deps: DepsTraitement): Promise<boolean> {
  const maintenant = (deps.maintenant ?? (() => new Date()))();
  const issue = await withTransaction(async (q) => {
    const { rows } = await q<{ demande_id: string; sorte: string; valeurs: Record<string, unknown>; commentaire: string | null; recu_le: Date; ip: string | null }>(
      `SELECT demande_id::text, sorte, valeurs, commentaire, recu_le, ip FROM location_complement_reponse WHERE id = $1 AND traite_le IS NULL FOR UPDATE SKIP LOCKED`, [reponseId]);
    const rep = rows[0];
    if (rep === undefined) return null;
    const { rows: dl } = await q<DemandeLue>(`${SQL_DEMANDE} WHERE id = $1 FOR UPDATE`, [Number(rep.demande_id)]);
    const d = dl[0]!;
    if (rep.sorte === 'arret') {
      // 🔴🔴 (Arno, 05/12/2026) l'arrêt CONFIRMÉ par le propriétaire : plus aucune relance (la date le dit, `rappels_refuses_le`) ; « Relances annulées par le
      //    propriétaire » ; le lien de saisie RESTE valable (il peut encore compléter ; 17/12/2026 : sans échéance). Un second arrêt ne change rien (ni re-notification).
      const { rows: fait } = await q<{ id: string }>(`UPDATE location_complement_demande SET statut = 'arretee', motif_arret = 'refus_relances', relances_actives = false,
          prochaine_relance_le = NULL, clos_le = now(), rappels_refuses_le = coalesce(rappels_refuses_le, $2)
        WHERE id = $1 AND statut IN ('en_attente', 'retour_partiel') RETURNING id::text`, [d.id, rep.recu_le]);
      await q(`UPDATE location_complement_reponse SET traite_le = now(), traite_resultat = $2::jsonb WHERE id = $1`, [reponseId, JSON.stringify({ sorte: 'arret' })]);
      await journaliser(q, { demandeId: d.id, evenement: 'arret_proprietaire', resultat: fait.length > 0 ? 'ok' : 'deja', detail: { ip: rep.ip, recuLe: rep.recu_le.toISOString() } });
      return { d, sorte: fait.length > 0 ? 'arret' as const : 'arret_deja' as const, recus: [] as string[], proposes: [] as string[], commentaire: false };
    }
    // 1. REVALIDER (défense en profondeur) : liste blanche de la demande, types stricts.
    // 🔴 (Arno, 05/12/2026) un étage / un digicode inhabituel n'a été DÉPOSÉ qu'après sa confirmation sur la page (la base n'accepte que les clés demandées :
    //    l'indicateur n'y est pas) — il est donc confirmé ici
    const v = validerReponse(d.champs, confirmesAuDepot(d.champs, versChamps(rep.valeurs ?? {})), maintenant.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }));
    const com = validerCommentaire(rep.commentaire);
    if (!v.ok || !com.ok) {
      await q(`UPDATE location_complement_reponse SET traite_le = now(), traite_resultat = $2::jsonb WHERE id = $1`, [reponseId, JSON.stringify({ refus: v.ok ? 'commentaire' : v.raison })]);
      await journaliser(q, { demandeId: d.id, evenement: 'reponse_refusee', resultat: v.ok ? 'commentaire' : v.raison });
      return { d, sorte: 'refusee' as const, recus: [] as string[], proposes: [] as string[], commentaire: false };
    }
    // 2. RECOPIER le bien (champ par champ, seulement s'il est encore vide). 🔴🔴 (Arno, 05/12/2026) les COORDONNÉES du propriétaire (prénom,
    //    adresse de résidence, téléphone, e-mail) ne sont JAMAIS recopiées : « valeur proposée par le propriétaire », à accepter ou refuser.
    const recus: string[] = [];
    const proposes: string[] = [];
    const changementsBien: { champ: string; avant: string; apres: string }[] = [];
    const identite: Record<string, ValeurNormalisee> = {};
    for (const [cle, val] of Object.entries(v.valeurs)) {
      if (descripteur(cle)?.cible === 'proprietaire') { identite[cle] = val; proposes.push(cle); continue; }
      if (d.lot_id === null) continue;
      if (await recopierBien(q, d.lot_id, cle, val)) { recus.push(cle); changementsBien.push({ champ: libelle(cle), avant: '—', apres: lisible(val) }); }
      else proposes.push(cle);
    }
    for (const cle of recus) {
      // la valeur du propriétaire est GARDÉE avec la rubrique (affichée en rouge jusqu'au « Pris en compte »)
      await q(`UPDATE location_complement_champ SET etat = 'recu', origine = 'proprietaire', rempli_le = now(), rempli_par_libelle = $3, valeur_proposee = $4::jsonb,
          pris_en_compte_le = NULL, pris_en_compte_par = NULL WHERE demande_id = $1 AND cle = $2`,
        [d.id, cle, AUTEUR_PROPRIETAIRE.libelle, JSON.stringify(v.valeurs[cle])]);
    }
    for (const cle of proposes) {
      await q(`UPDATE location_complement_champ SET etat = 'propose', valeur_proposee = $3::jsonb, rempli_le = now() WHERE demande_id = $1 AND cle = $2`,
        [d.id, cle, JSON.stringify(v.valeurs[cle])]);
    }
    // 🔴🔴 (Arno, 15/12/2026) les DATES D'AGO reçues, comparées à la date ENREGISTRÉE pour la copropriété : une autre date → l'ÉCART, noté sur sa rubrique
    //    (les deux dates gardées ; rien n'est écrit sur la copropriété) ; identique → rien ; aucune date enregistrée → reprise à la validation, comme avant
    const { ecarts, identiques } = await noterEcartsALaReception(q, d.id, d.lot_id, v.valeurs);
    // 🔴🔴 (Arno, 15/12/2026, après-midi) « Une date identique à l'enregistrée est validée d'office (journalisé « identique, validée automatiquement ») » :
    //    rien n'est écrit (la date y est déjà) ; la rubrique passe « Validé », au nom de la validation automatique
    const valideesAuto: string[] = [];
    for (const cle of identiques) {
      const { rows: u } = await q<{ cle: string }>(`UPDATE location_complement_champ SET etat = 'recu', origine = 'proprietaire', pris_en_compte_le = now(), pris_en_compte_par = $3
        WHERE demande_id = $1 AND cle = $2 AND (etat = 'propose' OR (etat = 'recu' AND pris_en_compte_le IS NULL)) RETURNING cle`, [d.id, cle, AUTEUR_VALIDATION_IDENTIQUE]);
      if (u.length > 0) valideesAuto.push(cle);
    }
    if (valideesAuto.length > 0) {
      await journaliser(q, { demandeId: d.id, evenement: 'valider_auto', resultat: 'identique', auteur: { id: null, libelle: AUTEUR_VALIDATION_IDENTIQUE },
        detail: { cles: valideesAuto, motif: MOTIF_IDENTIQUE } });
    }
    // 3. Le COMMENTAIRE (🔴🔴 Arno, 05/12/2026) : rangé À PART, auteur « propriétaire » posé par le code, avec sa date — jamais mêlé au commentaire
    //    interne du bien ; l'écran le montre avec un badge « Propriétaire » produit par le code, jamais déduit du texte (qui peut imiter l'agence).
    if (com.texte !== null) {
      await q(`INSERT INTO location_complement_commentaire (demande_id, lot_id, proprietaire_id, texte, recu_le) VALUES ($1, $2, $3, $4, $5)`,
        [d.id, d.lot_id, d.proprietaire_id, com.texte, maintenant]);
    }
    await q(`UPDATE location_complement_reponse SET traite_le = now(), traite_resultat = $2::jsonb WHERE id = $1`, [reponseId, JSON.stringify({ recus, proposes, commentaire: com.texte !== null })]);
    return { d, sorte: 'reponse' as const, recus, proposes, commentaire: com.texte !== null, identite, changementsBien, valeurs: v.valeurs, texteCommentaire: com.texte, ecarts,
      valideesAuto };
  });
  if (issue === null) return false;
  const d = issue.d;
  if (issue.sorte === 'refusee') {
    // jamais de silence : le propriétaire a vu « Merci » ; le collaborateur est prévenu que la réponse n'a pas pu être reprise
    await notifier(d, { sorte: 'refusee', recus: [], manquants: await restants(d), proposes: [], commentaire: false }, deps);
    return true;
  }
  if (issue.sorte === 'arret') {
    await notifier(d, { sorte: 'arret', recus: [], manquants: await restants(d), proposes: [], commentaire: false }, deps);
    return true;
  }
  if (issue.sorte === 'arret_deja') return true;
  const recus = [...issue.recus];
  const proposes = [...issue.proposes];
  if (d.lot_id !== null && issue.changementsBien!.length > 0) {
    await journaliserBien(d.lot_id, { titre: 'Compléments envoyés par le propriétaire' }, issue.changementsBien!, AUTEUR_PROPRIETAIRE).catch(() => undefined);
  }
  // 5. Le CLASSEMENT : le propriétaire a répondu à TOUT ce qui était demandé (recopié, ou proposé à valider) → complétée ; sinon retour
  //    partiel, relances ARRÊTÉES par défaut. Les valeurs proposées restent « à valider » (compteur du suivi, raccourci) jusqu'à la décision.
  //    🔴🔴 (Arno, 15/12/2026) « La demande ne passe pas en Retour complet ni Classées définitivement tant qu'un écart n'est pas tranché » : retour partiel.
  // les pièces des dates validées d'office se rangent comme à la validation (jamais bloquant)
  if ((issue.valideesAuto ?? []).length > 0) {
    await (await import('./piecesRepo')).rangerPiecesValidees(d.id, issue.valideesAuto!, { id: null, libelle: AUTEUR_VALIDATION_IDENTIQUE })
      .catch((e: unknown) => console.error('[complement] rangement des pièces', (e as Error)?.message));
  }
  const manquants = await aDemanderEncore(d);
  const ecarts = issue.ecarts ?? [];
  const complete = manquants.length === 0 && !(await ecartEnAttente(d.id));
  await withTransaction(async (q) => {
    await q(`UPDATE location_complement_demande SET statut = $2, relances_actives = false, prochaine_relance_le = NULL, clos_le = CASE WHEN $2 = 'completee' THEN now() ELSE clos_le END
      WHERE id = $1 AND (statut IN ('en_attente', 'retour_partiel') OR (statut = 'arretee' AND motif_arret = 'refus_relances'))`, [d.id, complete ? 'completee' : 'retour_partiel']);
    // 🔴 (Arno, 05/12/2026) une réponse APRÈS l'arrêt des rappels : la demande rejoint « Retour partiel » ou « Retour complet » (l'arrêt reste daté : aucune relance)
    if (complete) await fermerLiens(q, d.id, 'completee');
    await journaliser(q, { demandeId: d.id, evenement: 'reponse', resultat: complete ? 'completee' : 'retour_partiel', auteur: AUTEUR_PROPRIETAIRE,
      detail: { recus, proposes, manquants, commentaire: issue.commentaire, ...(ecarts.length > 0 ? { ecarts } : {}) } });
  });
  // 6. Accusé au propriétaire.
  const sig = await (deps.signature ?? signatureGestion)();
  // 🔴🔴 (Arno, 15/12/2026, après-midi) le bien identifié (seulement ce qui est connu)
  const bienA = d.lot_id === null ? null : await identificationDuBien(d.lot_id).catch(() => null);
  const a = mailAccuse({ prenom: d.public_prenom, nom: d.public_nom, civilite: d.public_civilite, adresse: d.public_adresse, bien: bienA }, sig);
  const mailA: MailComplement = { a: [d.destinataire_email], objet: a.objet, texte: a.texte, html: a.html };
  const ra = await (deps.envoyer ?? envoyerMailComplement)(mailA);
  const gardeA = await garderMailComplement({ demandeId: d.id, lotId: d.lot_id, sorte: 'accuse', auteur: null }, mailA, ra);
  const boiteA = await classerLeMail(deps, ra, d.lot_id, 'accuse');
  await journaliser((s, p) => query(s, p), { demandeId: d.id, evenement: 'mail_accuse', resultat: ra.ok ? 'envoye' : 'echec',
    detail: ra.ok ? { a: ra.a, ...refMail(gardeA), ...boiteA } : { motif: ra.motif.slice(0, 300), ...refMail(gardeA) } });
  // 7. La notification au collaborateur (sans copie à gestion@) ; 🔴🔴 (Arno, 14/12/2026, (C)) « il faut tout de même que je reçoive le mail avec ses
  //    pièces jointes en boîte mail générale et classé dans l'historique du bien concerné » : LE RÉCAPITULATIF, entré dans la boîte Gestion et classé sur
  //    le bien — jamais bloquant ; sans créateur connu, il remplace la notification à gestion@ (`notifierLaReponse`)
  await notifierLaReponse(d, { sorte: complete ? 'complete' : 'partielle', recus, manquants, proposes, commentaire: issue.commentaire },
    { reponseId, valeurs: issue.valeurs ?? {}, commentaire: issue.texteCommentaire ?? null, ecarts }, deps);
  // 8. 🔴🔴 (Arno, 15/12/2026) « il faut envoyer immédiatement ce document […] car notre comptable attend ce document pour clôturer le remboursement ou non
  //    des 20 % » ; (14h10) « une option automatique ou non pour l'envoi automatique aux destinataires notifiés » : le décompte de CETTE réponse part aussitôt
  //    à chaque destinataire réglé, sans attendre la validation — si l'envoi est automatique ; une seule fois par fichier et par destinataire ; jamais bloquant
  await (deps.envoiDecompte ?? envoiDecompteParDefaut)({ demandeId: d.id, reponseId })
    .catch((e: unknown) => console.error('[complement] envoi du décompte aux destinataires', (e as Error)?.message));
  return true;
}

/* ══ 🔴🔴 LES MAILS DE RÉPONSE RESTÉS EN ÉCHEC (Arno, 05/12/2026) ═══════════════════════════════════════════════════════════════════════════════
   Constaté : l'accusé et la notification d'une réponse refusés par Gmail (quota par minute dépassé) n'étaient jamais retentés. Désormais la passe de la
   minuterie les RENVOIE (3 essais au plus par mail), recomposés depuis la base ; chaque essai est journalisé. */
export const ESSAIS_MAIL_MAX = 3;
export async function renvoyerMailsEnEchec(deps: DepsTraitement = {}): Promise<{ renvoyes: number }> {
  const { rows } = await query<{ demande_id: string; evenement: string; echecs: number }>(`
    SELECT j.demande_id::text, j.evenement, count(*)::int AS echecs FROM location_complement_journal j
     WHERE j.evenement IN ('mail_accuse', 'mail_notification') AND j.resultat = 'echec' AND j.demande_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM location_complement_journal k WHERE k.demande_id = j.demande_id AND k.evenement = j.evenement AND k.resultat = 'envoye' AND k.id > j.id)
       AND j.le > now() - interval '7 days'
     GROUP BY j.demande_id, j.evenement HAVING count(*) < $1 ORDER BY 1 LIMIT 20`, [ESSAIS_MAIL_MAX]);
  let renvoyes = 0;
  for (const r of rows) {
    const d = (await query<DemandeLue>(`${SQL_DEMANDE} WHERE id = $1`, [Number(r.demande_id)])).rows[0];
    if (d === undefined) continue;
    if (r.evenement === 'mail_accuse') {
      const sig = await (deps.signature ?? signatureGestion)();
      const bienA = d.lot_id === null ? null : await identificationDuBien(d.lot_id).catch(() => null);
      const a = mailAccuse({ prenom: d.public_prenom, nom: d.public_nom, civilite: d.public_civilite, adresse: d.public_adresse, bien: bienA }, sig);
      const mailA: MailComplement = { a: [d.destinataire_email], objet: a.objet, texte: a.texte, html: a.html };
      const x = await (deps.envoyer ?? envoyerMailComplement)(mailA);
      const gardeA = await garderMailComplement({ demandeId: d.id, lotId: d.lot_id, sorte: 'accuse', auteur: null }, mailA, x);
      const boiteA = await classerLeMail(deps, x, d.lot_id, 'accuse');
      await journaliser((sq, pr) => query(sq, pr), { demandeId: d.id, evenement: 'mail_accuse', resultat: x.ok ? 'envoye' : 'echec',
        detail: x.ok ? { a: x.a, renvoi: true, ...refMail(gardeA), ...boiteA } : { motif: x.motif.slice(0, 300), renvoi: true, ...refMail(gardeA) } });
      if (x.ok) renvoyes++;
    } else {
      const { rows: ch } = await query<{ cle: string; etat: string; origine: string | null }>('SELECT cle, etat, origine FROM location_complement_champ WHERE demande_id = $1', [d.id]);
      const recus = ch.filter((c) => c.etat === 'recu' && c.origine === 'proprietaire').map((c) => c.cle);
      const proposes = ch.filter((c) => c.etat === 'propose').map((c) => c.cle);
      const manquants = (await restants(d)).filter((c) => !proposes.includes(c));
      const commentaire = ((await query<{ n: number }>('SELECT count(*)::int AS n FROM location_complement_commentaire WHERE demande_id = $1', [d.id])).rows[0]?.n ?? 0) > 0;
      const sorte = d.statut === 'completee' ? 'complete' : d.statut === 'retour_partiel' ? 'partielle' : d.statut === 'arretee' ? 'arret' : 'partielle';
      const avant = (await query<{ n: number }>(`SELECT count(*)::int AS n FROM location_complement_journal WHERE demande_id = $1 AND evenement = 'mail_notification' AND resultat = 'envoye'`, [d.id])).rows[0]?.n ?? 0;
      await notifier(d, { sorte, recus, manquants, proposes, commentaire }, deps);
      const apres = (await query<{ n: number }>(`SELECT count(*)::int AS n FROM location_complement_journal WHERE demande_id = $1 AND evenement = 'mail_notification' AND resultat = 'envoye'`, [d.id])).rows[0]?.n ?? 0;
      if (apres > avant) renvoyes++;
    }
  }
  return { renvoyes };
}

/* ══ LE RECLASSEMENT : l'agence a tout rempli ═══════════════════════════════════════════════════════════════════════════════════════════════ */

/** Les demandes ouvertes dont plus rien ne manque (rempli par l'agence) : « Retour complet », liens fermés. Rend leur nombre. */
export async function reclasserDemandesOuvertes(filtre: { lotId?: number; demandeId?: number } = {}, auteur: Auteur = SYSTEME): Promise<number> {
  const { rows } = await query<DemandeLue>(`${SQL_DEMANDE} WHERE statut IN ('en_attente', 'retour_partiel')
    ${filtre.lotId !== undefined ? 'AND lot_id = $1' : filtre.demandeId !== undefined ? 'AND id = $1' : ''} ORDER BY id LIMIT 500`,
    filtre.lotId !== undefined ? [filtre.lotId] : filtre.demandeId !== undefined ? [filtre.demandeId] : []);
  let n = 0;
  for (const d of rows) {
    const reste = await restants(d);
    // les champs remplis par l'agence (hors réponse du propriétaire) gardent leur origine
    // 🔴🔴 (Arno, 15/12/2026, 23h52 — demande n° 2 de la production) une rubrique RETIRÉE (l'« exercice concerné ») n'est jamais « restante » : elle n'est pas
    //    pour autant remplie par l'agence — CE QU'IL Y AVAIT : la minuterie la posait « rempli_agence », et le suivi la disait « Complété par l'agence », « — »
    await query(`UPDATE location_complement_champ SET etat = 'rempli_agence', origine = 'agence', rempli_le = now(), rempli_par_libelle = $3
      WHERE demande_id = $1 AND etat = 'demande' AND NOT (cle = ANY($2::text[]))`, [d.id, [...reste, ...d.champs.filter((c) => estRetiree(c))], auteur.libelle]);
    // 🔴 (05/12/2026, point 4) plus rien à DEMANDER (les valeurs « À valider » restent à valider, badge à l'appui) → « Retour complet »
    if ((await aDemanderEncore(d)).length > 0) continue;
    // 🔴🔴 (Arno, 15/12/2026) un écart de date d'AGO à trancher : la demande attend la décision de l'agence (jamais « Retour complet » avant)
    if (await ecartEnAttente(d.id)) continue;
    await withTransaction(async (q) => {
      await q(`UPDATE location_complement_demande SET statut = 'completee', relances_actives = false, prochaine_relance_le = NULL, clos_le = now()
        WHERE id = $1 AND statut IN ('en_attente', 'retour_partiel')`, [d.id]);
      await fermerLiens(q, d.id, 'completee');
      await journaliser(q, { demandeId: d.id, evenement: 'completee_agence', resultat: 'ok', auteur });
    });
    n++;
  }
  return n;
}

/* ══ LES RELANCES ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/** Le créneau des relances : 9 h – 19 h à Paris, jamais le dimanche. PUR. */
export function dansLeCreneauRelance(d: Date): boolean {
  const m = momentParis(d);
  return m.jourSemaine !== 7 && m.heure >= 9 && m.heure < 19;
}

/** Envoie UNE relance (ou « relancer maintenant ») : nouveau lien, ce qui manque encore seulement. */
/**
 * 🔴🔴 (Arno, 05/12/2026) le propriétaire a CONFIRMÉ l'arrêt des rappels : la date (`null` : non). Plus AUCUNE relance ne part vers lui pour cette demande —
 * automatique, « Relancer maintenant », « Reprendre », « Continuer à demander » : tous refusés (la raison est dite).
 */
export async function rappelsRefusesLe(demandeId: number): Promise<string | null> {
  if (!(await colonneExisteMemo('location_complement_demande', 'rappels_refuses_le'))) return null;
  const { rows } = await query<{ le: Date | null }>('SELECT rappels_refuses_le AS le FROM location_complement_demande WHERE id = $1', [demandeId]);
  return rows[0]?.le instanceof Date ? rows[0].le.toISOString() : null;
}

/** 🔴 (Arno, 14/12/2026) `redemande` : la relance envoyée par « Redemander » — journalisée et gardée comme telle pour l'historique du bien. */
export async function envoyerRelance(demandeId: number, auteur: Auteur, deps: DepsTraitement & { manuelle?: boolean; redemande?: boolean } = {}): Promise<{ etat: 'ok' | 'completee' | 'echec' | 'refus'; motif?: string }> {
  // 🔴🔴 (Arno, 05/12/2026) le verrou de TOUTE relance (automatique comme manuelle) : l'arrêt confirmé par le propriétaire
  const refus = await rappelsRefusesLe(demandeId);
  if (refus !== null) return { etat: 'refus', motif: motifRappelsRefuses(refus) };
  const d = (await query<DemandeLue>(`${SQL_DEMANDE} WHERE id = $1`, [demandeId])).rows[0];
  if (d === undefined) return { etat: 'refus', motif: 'Demande introuvable.' };
  if (d.statut !== 'en_attente' && d.statut !== 'retour_partiel') return { etat: 'refus', motif: 'Cette demande est close : elle ne se relance plus.' };
  if ((await query<{ n: number }>('SELECT count(*)::int AS n FROM location_complement_reponse WHERE demande_id = $1 AND traite_le IS NULL', [demandeId])).rows[0]!.n > 0) {
    return { etat: 'refus', motif: 'Une réponse du propriétaire est en cours de traitement : réessayez dans quelques minutes.' };
  }
  if (!complementDisponible()) return { etat: 'refus', motif: 'La page sécurisée n’est pas en service : aucune relance ne peut partir.' };
  // 🔴 (05/12/2026, point 4) recalculé à l'envoi : seulement ce qui se demande encore ; rien → aucune relance, « Retour complet »
  const reste = await aDemanderEncore(d);
  if (reste.length === 0) {
    // 🔴🔴 (Arno, 15/12/2026) rien à redemander, mais un écart de date d'AGO attend : le dire (la demande n'est pas « Retour complet »)
    if (await ecartEnAttente(d.id)) return { etat: 'refus', motif: 'Rien à redemander : une date d’AGO modifiée par le propriétaire reste à trancher dans le suivi (« Confirmer la nouvelle date » ou « Ignorer »).' };
    await reclasserDemandesOuvertes({ demandeId }, auteur); return { etat: 'completee' };
  }
  // 🔴🔴 (Arno, 15/12/2026) les dates d'AGO connues À CE JOUR, pré-remplies sur la page du nouveau lien ; (après-midi) le bien identifié à ce jour
  const preRempli = await preRemplissageAgo(d.lot_id, reste).catch(() => null);
  const bien = d.lot_id === null ? null : await identificationDuBien(d.lot_id).catch(() => null);
  const { jeton, empreinte } = genererJeton();
  const rang = d.relances_faites + 1;
  const jetonId = await withTransaction(async (q) => {
    // 🔴🔴 (Arno, 17/12/2026) un NOUVEAU lien, et les liens des mails précédents RESTENT OUVERTS (plus de « lien remplacé ») : la première réponse du
    //    propriétaire, par n'importe lequel d'entre eux, les ferme tous (la base, 553 / 560 / 575). CE QU'IL Y AVAIT : l'ancien se fermait (« remplace »).
    // 🔴🔴 (Arno, 17/12/2026) aucune durée de vie : le nouveau lien sert jusqu'à l'envoi du propriétaire (ou la clôture de la demande)
    const { rows } = await q<{ id: string }>(`INSERT INTO location_complement_jeton (demande_id, empreinte, expire_le) VALUES ($1, $2, ${SQL_SANS_ECHEANCE}) RETURNING id::text`,
      [d.id, empreinte]);
    // la page ne montre plus que ce qui manque encore
    await q(`UPDATE location_complement_demande SET champs = $2::text[] WHERE id = $1`, [d.id, reste]);
    await noterPreRemplissage(q, d.id, preRempli);
    await noterBienPublic(q, d.id, bien);
    return Number(rows[0]!.id);
  });
  const { lien, lienArret } = liensPublics(jeton);
  const sig = await (deps.signature ?? signatureGestion)();
  // 🔴 (05/12/2026) une demande d'avant la règle de civilité : la relance reprend celle de la fiche du propriétaire (et la garde pour la suite)
  if (d.public_civilite === null) {
    const { rows: c } = await query<{ c: string | null }>(`SELECT nullif(btrim(civilite), '') AS c FROM gestion_annuaire_proprietaire WHERE id = $1`, [d.proprietaire_id]);
    if (c[0]?.c) { d.public_civilite = c[0].c.slice(0, 40); await query('UPDATE location_complement_demande SET public_civilite = $2 WHERE id = $1 AND public_civilite IS NULL', [d.id, d.public_civilite]); }
  }
  // 🔴 (Arno, 05/12/2026) la demande a-t-elle DÉJÀ reçu une réponse du propriétaire ? (le rappel le remercie, au lieu de « resté sans réponse »)
  const apresReponse = ((await query<{ n: number }>(`SELECT count(*)::int AS n FROM location_complement_reponse WHERE demande_id = $1 AND sorte = 'reponse'`, [d.id])).rows[0]?.n ?? 0) > 0;
  // 🔴 (05/12/2026) une demande d'avant l'encart « Logement loué » : la famille lue sur la fiche du bien (et gardée pour sa page)
  if (d.public_famille === null && d.lot_id !== null) {
    const f = (await lireLot(d.lot_id))?.etat.famille ?? null;
    if (f !== null) { d.public_famille = f; await query('UPDATE location_complement_demande SET public_famille = $2 WHERE id = $1 AND public_famille IS NULL', [d.id, f]); }
  }
  const donnees = { prenom: d.public_prenom, nom: d.public_nom, civilite: d.public_civilite, adresse: d.public_adresse, cles: reste, lien, lienArret, messagePerso: d.message_perso, relance: rang, apresReponse,
    famille: d.public_famille, bien };
  const mail: MailComplement = { a: [d.destinataire_email], objet: objetDemande(donnees), texte: texteDemande(donnees), html: htmlDemande(donnees, sig) };
  const r = await (deps.envoyer ?? envoyerMailComplement)(mail);
  const garde = await garderMailComplement({ demandeId: d.id, lotId: d.lot_id, sorte: deps.redemande === true ? 'redemande' : 'relance', auteur }, mail, r);
  const redemande = deps.redemande === true ? { redemande: true } : {};
  if (!r.ok) {
    await withTransaction(async (q) => {
      await q(`UPDATE location_complement_demande SET statut = 'arretee', motif_arret = 'mail_en_erreur', relances_actives = false, prochaine_relance_le = NULL, clos_le = now() WHERE id = $1`, [d.id]);
      await fermerLiens(q, d.id, 'arretee');
      await journaliser(q, { demandeId: d.id, jetonId, evenement: 'relance', resultat: 'echec', auteur, detail: { rang, motif: r.motif.slice(0, 300), ...redemande, ...refMail(garde) } });
    });
    await notifier(d, { sorte: 'erreur_mail', recus: [], manquants: reste, proposes: [], commentaire: false, motif: r.motif }, deps);
    return { etat: 'echec', motif: r.motif };
  }
  const plafond = d.relances_max !== null && rang >= d.relances_max;
  const boite = await classerLeMail(deps, r, d.lot_id, deps.redemande === true ? 'redemande' : 'relance');
  await withTransaction(async (q) => {
    await q(`UPDATE location_complement_demande SET relances_faites = $2, dernier_mail_le = now(),
        prochaine_relance_le = CASE WHEN $3 THEN NULL ELSE now() + make_interval(days => rythme_jours) END, relances_actives = CASE WHEN $3 THEN false ELSE relances_actives END
      WHERE id = $1`, [d.id, rang, plafond]);
    await journaliser(q, { demandeId: d.id, jetonId, evenement: 'relance', resultat: 'envoye', auteur,
      detail: { rang, a: r.a, manuelle: deps.manuelle === true, champs: reste, ...redemande, ...refMail(garde), ...boite } });
  });
  return { etat: 'ok' };
}

/** La passe des relances (minuterie de la Location, toutes les 5 minutes). */
export async function passeRelancesComplement(deps: DepsTraitement = {}): Promise<{ etat: string; reponses?: number; completees?: number; envoyes?: number; echecs?: number }> {
  if (!complementDisponible()) return { etat: 'indisponible' };
  const tableOk = (await query<{ ok: boolean }>(`SELECT to_regclass('public.location_complement_demande') IS NOT NULL AS ok`)).rows[0]?.ok === true;
  if (!tableOk) return { etat: 'sans_schema' };
  // les traces ANONYMES (lien inconnu ou mal formé) de plus de 90 jours : purgées (taille bornée, durée de conservation des IP et navigateurs)
  await query(`DELETE FROM location_complement_journal WHERE demande_id IS NULL AND le < now() - interval '90 days'`).catch(() => undefined);
  const { traitees } = await traiterReponsesEnAttente(deps);
  await renvoyerMailsEnEchec(deps).catch((e: unknown) => console.error('[complement] renvoi des mails en échec', (e as Error)?.message));
  // 🔴🔴 (Arno, 15/12/2026) un envoi du propriétaire en ÉCHEC est signalé à gestion@ (une fois) ; ici, la reprise d'un signalement qui n'est pas parti
  await (await import('./echecsEnvoiRepo')).signalerEchecsEnvoi().catch((e: unknown) => console.error('[complement] signalement des échecs d’envoi', (e as Error)?.message));
  const completees = await reclasserDemandesOuvertes();
  // 🔴 (05/12/2026) complète et plus rien à valider : « Classées définitivement » (import dynamique : validationRepo dépend de ce module)
  await (await import('./validationRepo')).classerDemandesTerminees().catch((e: unknown) => console.error('[complement] classement automatique', (e as Error)?.message));
  const maintenant = (deps.maintenant ?? (() => new Date()))();
  if (!dansLeCreneauRelance(maintenant)) return { etat: 'hors_creneau', reponses: traitees, completees };
  const { rows } = await query<{ id: string }>(`SELECT d.id::text FROM location_complement_demande d
    WHERE d.relances_actives AND d.statut IN ('en_attente', 'retour_partiel') AND d.prochaine_relance_le <= $1
      AND (d.relances_max IS NULL OR d.relances_faites < d.relances_max)
      AND NOT EXISTS (SELECT 1 FROM location_complement_reponse r WHERE r.demande_id = d.id AND r.traite_le IS NULL)
    ORDER BY d.prochaine_relance_le LIMIT 50`, [maintenant]);
  let envoyes = 0;
  let echecs = 0;
  for (const r of rows) {
    // la demande est RÉSERVÉE avant l'envoi (deux passes ne relancent jamais la même) ; l'envoi pose ensuite la vraie prochaine date
    const pris = await query<{ id: string }>(`UPDATE location_complement_demande SET prochaine_relance_le = now() + interval '30 minutes'
      WHERE id = $1 AND prochaine_relance_le <= $2 AND relances_actives RETURNING id::text`, [Number(r.id), maintenant]);
    if (pris.rows.length === 0) continue;
    const x = await envoyerRelance(Number(r.id), SYSTEME, deps);
    if (x.etat === 'ok') envoyes++; else if (x.etat === 'echec') echecs++;
  }
  return { etat: 'passe', reponses: traitees, completees, envoyes, echecs };
}

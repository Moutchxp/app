/**
 * ══ 🔴🔴 LE « COMPLÉMENT PROPRIÉTAIRE » DANS L'HISTORIQUE DU BIEN (Arno, 14/12/2026) ═══════════════════════════════════════════════════════════════════
 *
 * ARNO : « tous les mails envoyés via la fonction "Complément propriétaire" sont forcément rattachés à un bien, et l'ensemble des mails envoyés et reçus
 * depuis cette fonction doivent être stockés aussi dans l'historique mail du bien concerné. »
 *
 * UNE LIGNE PAR MAIL parti (ou en échec) — demande, copie de contrôle, relance, redemande, accusé de réception, notification interne — et UNE LIGNE PAR
 * RÉPONSE reçue du formulaire sécurisé, avec le commentaire du propriétaire. Datée, avec son expéditeur et ses destinataires, comme les autres échanges.
 *
 * 🔴 SANS RIEN INVENTER. Trois sources, toutes en ajout seul :
 *   — le JOURNAL de la demande (553) : chaque envoi y est, daté, avec ses destinataires effectifs, son auteur, les informations demandées ;
 *   — le MAIL GARDÉ (558) quand le journal y renvoie (`detail.mail`) : expéditeur, destinataires prévus, objet, texte tel qu'il est parti ;
 *   — les RÉPONSES (553) : ce que le propriétaire a transmis, son commentaire, et ce que la reprise en a fait.
 * Un mail parti avant la 558 n'a ni objet ni texte : la ligne le dit (`MOT_TEXTE_NON_GARDE`). Le message au propriétaire d'un tel mail n'est montré que
 * s'il est CERTAIN : seuls la création et « Redemander » écrivent ce message, et chacun remplace le précédent — le message gardé sur la demande est donc
 * celui des mails partis depuis le DERNIER de ces deux gestes, et d'eux seuls.
 *
 * PUR : aucune base, aucun réseau (le dépôt `historiqueBienRepo.ts` lit, ce module assemble).
 */
import { descripteur, libelleComplet, validerCommentaire } from './catalogue';
import type { EcartAgo } from './ecartAgo';

/**
 * 🔴🔴 (Arno, 17/12/2026) LA COPIE GARDÉE NE PORTE PLUS LE LIEN PERSONNEL. Le lien du formulaire et celui de l'arrêt des rappels portent le jeton EN CLAIR :
 * gardés tels quels dans l'historique du bien, ils restaient utilisables par quiconque lit la base ou une sauvegarde — et un lien n'a plus d'échéance (574).
 * Dans la copie gardée, chacun est remplacé par « [lien personnel masqué] » ; le mail réellement envoyé garde le vrai lien. Les copies déjà enregistrées ne
 * sont PAS réécrites (on ne réécrit jamais l'historique). Les liens de l'agence (le suivi, une pièce) ne sont pas touchés. PUR.
 */
export const LIEN_PERSONNEL_MASQUE = '[lien personnel masqué]';
const LIEN_PERSONNEL = /(?:https?:\/\/[^\s"'<>()]+?)?\/complement\/[A-Za-z0-9_-]+(?:\/arret)?(?![A-Za-z0-9_/-])/g;
export function masquerLiensPersonnels(texte: string): string {
  return texte.replace(LIEN_PERSONNEL, LIEN_PERSONNEL_MASQUE);
}

export const SORTES_MAIL_COMPLEMENT = ['demande', 'copie', 'relance', 'redemande', 'accuse', 'notification'] as const;
export type SorteMailComplement = (typeof SORTES_MAIL_COMPLEMENT)[number];
export type SorteLigneComplement = SorteMailComplement | 'reponse' | 'arret';

/** L'événement du journal qui porte chaque mail (une relance juste après « Redemander » est une redemande). */
const SORTE_DU_JOURNAL: Readonly<Record<string, SorteMailComplement>> = {
  mail_proprietaire: 'demande', mail_copie: 'copie', relance: 'relance', mail_accuse: 'accuse', mail_notification: 'notification',
};
/** Les traces du formulaire public et des lectures : elles ne s'intercalent pas entre « Redemander » et son mail. */
const TRACES_SANS_GESTE = new Set(['ouverture', 'envoi', 'arret', 'lecture_adresse', 'lecture_arret', 'lecture_envoi', 'reponse_ouverte']);

export interface JournalLu { id: number; demandeId: number; le: string; evenement: string; resultat: string | null; auteur: string | null; detail: Record<string, unknown> | null }
export interface DemandeLue { id: number; destinataire: string; proprietaire: string; creePar: string | null; messagePerso: string | null }
export interface MailGarde {
  id: number; demandeId: number; sorte: SorteMailComplement; expediteur: string | null; destinataires: string[]; copies: string[]; effectifs: string[];
  redirige: boolean; simule: boolean; objet: string; texte: string; statut: 'envoye' | 'echec'; erreur: string | null; envoyeLe: string; auteur: string;
}
export interface ReponseLue {
  id: number; demandeId: number; sorte: 'reponse' | 'arret'; recuLe: string; valeurs: Record<string, unknown>; commentaire: string | null;
  traiteLe: string | null; traite: Record<string, unknown> | null;
  /** 🔴 (Arno, 14/12/2026) les fichiers joints à cette réponse (la 559) : leur nom et leur taille */
  pieces?: { nom: string; taille: number }[];
}

export interface InfoLigne { libelle: string; valeur?: string }
export interface LigneComplement {
  /** 'mail-<journal>', 'garde-<mail>' ou 'reponse-<id>' */ cle: string;
  demandeId: number; quand: string; sens: 'envoye' | 'recu'; sorte: SorteLigneComplement;
  titre: string; de: string; a: string[]; cc: string[];
  /** RECETTE : à qui le mail a vraiment été remis, quand ce n'est pas le destinataire prévu */ remisA: string[] | null;
  par: string | null; statut: 'envoye' | 'echec' | 'simule' | 'recu' | 'en_cours'; erreur: string | null;
  /** null : non conservé (mail parti avant la 558) */ objet: string | null; texte: string | null;
  /** demandées (mail) ou transmises (réponse) */ informations: InfoLigne[]; manquantes: string[];
  commentaire: string | null; message: string | null;
  /** 🔴 (Arno, 14/12/2026) les fichiers joints par le propriétaire (réponse seulement) */
  pieces: { nom: string; taille: number }[];
  /** 🔴🔴 (Arno, 15/12/2026) les dates d'AGO MODIFIÉES par le propriétaire dans cette réponse : l'écart, et la décision de l'agence (réponse seulement) */
  ecarts?: (EcartAgo & { libelle: string })[];
  /** 🔴🔴 (Arno, 15/12/2026) un fichier du décompte de cette réponse n'est pas encore parvenu à un destinataire réglé : « Envoyer le décompte aux destinataires » */
  decompteAEnvoyer?: boolean;
}

export const EXPEDITEUR_GESTION = 'Gestion';
export const AUTEUR_AUTOMATIQUE = 'Envoi automatique';
/** Un mail parti avant la 558 : sa ligne vient du journal de la demande (date, destinataires, auteur) ; son texte n'a pas été gardé. */
export const MOT_TEXTE_NON_GARDE = 'Texte du mail non conservé (envoyé avant le 14/12/2026).';
export const TITRE_BANDE_COMPLEMENTS = 'Complément propriétaire — mails et réponses';
export const LIBELLES_LIGNE: Readonly<Record<SorteLigneComplement, string>> = {
  demande: 'Demande de compléments au propriétaire',
  copie: 'Copie de contrôle de la demande (collaborateur)',
  relance: 'Relance au propriétaire',
  redemande: 'Redemande au propriétaire (« Redemander »)',
  accuse: 'Accusé de réception au propriétaire',
  notification: 'Notification interne',
  reponse: 'Réponse du propriétaire (formulaire sécurisé)',
  arret: 'Arrêt des rappels demandé par le propriétaire (formulaire sécurisé)',
};
const NOTIFICATIONS: Readonly<Record<string, string>> = {
  complete: 'retour complet du propriétaire', partielle: 'retour partiel du propriétaire', refusee: 'réponse du propriétaire non reprise',
  arret: 'arrêt des rappels par le propriétaire', erreur_mail: 'mail au propriétaire en erreur',
};

const textes = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : []);
const memes = (x: readonly string[], y: readonly string[]): boolean =>
  x.length === y.length && x.every((e, i) => e.trim().toLowerCase() === (y[i] ?? '').trim().toLowerCase());
const temps = (iso: string): number => { const t = Date.parse(iso); return Number.isNaN(t) ? 0 : t; };
const avecAdresse = (x: string | null): x is string => x !== null && x.includes('@');

/** Une valeur transmise par le propriétaire, lisible : oui / non, libellé des listes fermées, nombre à la française SANS ARRONDI, date JJ/MM/AAAA. PUR. */
export function valeurInformation(cle: string, v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
  if (typeof v === 'number') return String(v).replace('.', ',');
  if (typeof v === 'object') {
    const a = v as { voie?: unknown; codePostal?: unknown; commune?: unknown };
    const ville = [a.codePostal, a.commune].filter((x): x is string => typeof x === 'string' && x.trim() !== '').join(' ');
    return [typeof a.voie === 'string' ? a.voie.trim() : '', ville].filter((x) => x !== '').join(', ');
  }
  const s = String(v);
  const o = descripteur(cle)?.options?.find((x) => x.valeur === s);
  if (o !== undefined) return o.libelle;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
  return s;
}

/** Les destinataires PRÉVUS d'un mail dont le texte n'a pas été gardé : ceux que le code lui donne, lus sur la demande — sinon les effectifs. PUR. */
function destinatairesPrevus(sorte: SorteMailComplement, d: DemandeLue, effectifs: string[]): string[] {
  if (sorte === 'copie') return avecAdresse(d.creePar) ? [d.creePar] : effectifs;
  if (sorte === 'notification') return avecAdresse(d.creePar) ? [d.creePar] : [EXPEDITEUR_GESTION];
  return [d.destinataire];
}

function titreMail(sorte: SorteMailComplement, detail: Record<string, unknown>): string {
  if (sorte === 'relance') {
    const rang = typeof detail.rang === 'number' ? ` n° ${detail.rang}` : '';
    return `Relance${rang} au propriétaire${detail.manuelle === true ? ' (« Relancer maintenant »)' : ''}`;
  }
  if (sorte === 'notification') {
    const n = typeof detail.sorte === 'string' ? NOTIFICATIONS[detail.sorte] : undefined;
    return n === undefined ? LIBELLES_LIGNE.notification : `${LIBELLES_LIGNE.notification} — ${n}`;
  }
  return LIBELLES_LIGNE[sorte];
}

function ligneDuMailGarde(m: MailGarde, cle: string): LigneComplement {
  return {
    cle, demandeId: m.demandeId, quand: m.envoyeLe, sens: 'envoye', sorte: m.sorte, titre: LIBELLES_LIGNE[m.sorte],
    de: m.expediteur !== null ? `${EXPEDITEUR_GESTION} <${m.expediteur}>` : EXPEDITEUR_GESTION, a: m.destinataires, cc: m.copies,
    remisA: m.effectifs.length > 0 && !memes(m.effectifs, [...m.destinataires, ...m.copies]) ? m.effectifs : null, par: m.auteur,
    statut: m.statut === 'echec' ? 'echec' : m.simule ? 'simule' : 'envoye', erreur: m.erreur, objet: m.objet, texte: m.texte,
    informations: [], manquantes: [], commentaire: null, message: null, pieces: [],
  };
}

/**
 * Les lignes du complément propriétaire pour l'historique d'UN bien (ses demandes, leur journal, leurs mails gardés, leurs réponses), de la plus récente
 * à la plus ancienne. PUR.
 */
export function lignesHistoriqueComplements(e: { demandes: readonly DemandeLue[]; journal: readonly JournalLu[]; mails: readonly MailGarde[];
  reponses: readonly ReponseLue[];
  /** 🔴🔴 (Arno, 15/12/2026) les écarts des dates d'AGO (565) : chacun sur la DERNIÈRE réponse reprise de sa demande qui porte cette date */
  ecarts?: readonly (EcartAgo & { demandeId: number })[];
  /** 🔴🔴 (Arno, 15/12/2026) les réponses dont un fichier du décompte n'est pas encore parvenu à un destinataire réglé (568) */
  decomptesAEnvoyer?: ReadonlySet<number> }): LigneComplement[] {
  const demandes = new Map(e.demandes.map((d) => [d.id, d]));
  const mails = new Map(e.mails.map((m) => [m.id, m]));
  const parDemande = new Map<number, JournalLu[]>();
  for (const j of [...e.journal].sort((x, y) => x.id - y.id)) {
    const l = parDemande.get(j.demandeId) ?? [];
    l.push(j);
    parDemande.set(j.demandeId, l);
  }
  const lignes: LigneComplement[] = [];
  const mailsMontres = new Set<number>();

  for (const [demandeId, journal] of parDemande) {
    const d = demandes.get(demandeId);
    if (d === undefined) continue;
    const creation = journal.find((j) => j.evenement === 'creation');
    // seuls la création et « Redemander » (continuer) écrivent le message au propriétaire ; chacun remplace le précédent
    const ecrivains = journal.filter((j) => j.evenement === 'creation' || j.evenement === 'continuer');
    const dernierEcrivain = ecrivains[ecrivains.length - 1];
    journal.forEach((j, i) => {
      const base = SORTE_DU_JOURNAL[j.evenement];
      if (base === undefined || (j.resultat !== 'envoye' && j.resultat !== 'echec')) return;
      const det = j.detail ?? {};
      const avant = journal.slice(0, i).reverse().find((x) => !TRACES_SANS_GESTE.has(x.evenement));
      const sorte: SorteMailComplement = base === 'relance' && (det.redemande === true || avant?.evenement === 'continuer') ? 'redemande' : base;
      const garde = typeof det.mail === 'number' ? mails.get(det.mail) : undefined;
      if (garde !== undefined) mailsMontres.add(garde.id);
      const effectifs = textes(det.a);
      const a = garde?.destinataires ?? destinatairesPrevus(sorte, d, effectifs);
      const cc = garde?.copies ?? [];
      const simule = j.resultat === 'envoye' && (garde !== undefined ? garde.simule : effectifs.length === 0);
      const demandees = sorte === 'demande' || sorte === 'copie' ? textes(creation?.detail?.champs) : sorte === 'relance' || sorte === 'redemande' ? textes(det.champs) : [];
      let message: string | null = null;
      if (garde === undefined && sorte !== 'accuse' && sorte !== 'notification') {
        const ecrivain = ecrivains.filter((x) => x.id < j.id).pop();
        if (ecrivain !== undefined && ecrivain.id === dernierEcrivain?.id && ecrivain.detail?.message === true) message = d.messagePerso;
      }
      lignes.push({
        cle: `mail-${j.id}`, demandeId, quand: j.le, sens: 'envoye', sorte, titre: titreMail(sorte, det),
        de: garde?.expediteur ? `${EXPEDITEUR_GESTION} <${garde.expediteur}>` : EXPEDITEUR_GESTION, a, cc,
        remisA: effectifs.length > 0 && !memes(effectifs, [...a, ...cc]) ? effectifs : null,
        par: j.auteur ?? garde?.auteur ?? AUTEUR_AUTOMATIQUE,
        statut: j.resultat === 'echec' ? 'echec' : simule ? 'simule' : 'envoye',
        erreur: j.resultat === 'echec' ? (typeof det.motif === 'string' && det.motif !== '' ? det.motif : garde?.erreur ?? null) : null,
        objet: garde?.objet ?? null, texte: garde?.texte ?? null,
        informations: demandees.map((c) => ({ libelle: libelleComplet(c) })), manquantes: [], commentaire: null, message, pieces: [],
      });
    });
  }
  // un mail gardé que le journal ne cite pas (journal en échec juste après l'envoi) : montré quand même — il est parti
  for (const m of e.mails) if (!mailsMontres.has(m.id) && demandes.has(m.demandeId)) lignes.push(ligneDuMailGarde(m, `garde-${m.id}`));

  // les réponses : chacune reçoit l'événement « reponse » écrit par SA reprise (après sa reprise, avant celle de la suivante)
  const parDemandeReponses = new Map<number, ReponseLue[]>();
  for (const r of [...e.reponses].sort((x, y) => temps(x.recuLe) - temps(y.recuLe) || x.id - y.id)) {
    const l = parDemandeReponses.get(r.demandeId) ?? [];
    l.push(r);
    parDemandeReponses.set(r.demandeId, l);
  }
  // 🔴🔴 (Arno, 15/12/2026) l'écart d'une date d'AGO : sur la dernière réponse reprise (non refusée) de sa demande qui porte la date du propriétaire
  const ecartsParReponse = new Map<number, (EcartAgo & { libelle: string })[]>();
  for (const x of e.ecarts ?? []) {
    const r = (parDemandeReponses.get(x.demandeId) ?? []).filter((y) => y.sorte === 'reponse' && y.traite?.refus === undefined && y.valeurs[x.cle] === x.saisie).pop();
    if (r === undefined) continue;
    const { demandeId: _d, ...ecart } = x;
    ecartsParReponse.set(r.id, [...(ecartsParReponse.get(r.id) ?? []), { ...ecart, libelle: libelleComplet(x.cle) }]);
  }
  for (const [demandeId, reponses] of parDemandeReponses) {
    const d = demandes.get(demandeId);
    if (d === undefined) continue;
    const evenements = (parDemande.get(demandeId) ?? []).filter((j) => j.evenement === 'reponse');
    const reprises = reponses.filter((r) => r.traiteLe !== null).sort((x, y) => temps(x.traiteLe!) - temps(y.traiteLe!));
    const pris = new Set<number>();
    for (const r of reponses) {
      let evenement: JournalLu | undefined;
      if (r.sorte === 'reponse' && r.traiteLe !== null && r.traite?.refus === undefined) {
        const suivante = reprises[reprises.indexOf(r) + 1];
        evenement = evenements.find((j) => !pris.has(j.id) && temps(j.le) >= temps(r.traiteLe!) && (suivante === undefined || temps(j.le) < temps(suivante.traiteLe!)));
        if (evenement !== undefined) pris.add(evenement.id);
      }
      const suffixe = r.traiteLe === null ? ' — en cours de traitement'
        : r.sorte === 'reponse' && r.traite?.refus !== undefined ? ' — non reprise (refusée au contrôle)'
        : evenement?.resultat === 'completee' ? ' — retour complet' : evenement?.resultat === 'retour_partiel' ? ' — retour partiel' : '';
      const com = validerCommentaire(r.commentaire);
      lignes.push({
        cle: `reponse-${r.id}`, demandeId, quand: r.recuLe, sens: 'recu', sorte: r.sorte,
        titre: `${LIBELLES_LIGNE[r.sorte]}${suffixe}`, de: `${d.proprietaire || 'Propriétaire'} (formulaire sécurisé)`, a: [EXPEDITEUR_GESTION], cc: [], remisA: null,
        par: null, statut: r.traiteLe === null ? 'en_cours' : 'recu', erreur: null, objet: null, texte: null,
        informations: r.sorte === 'arret' ? [] : Object.entries(r.valeurs).map(([cle, v]) => ({ libelle: libelleComplet(cle), valeur: valeurInformation(cle, v) })),
        manquantes: textes(evenement?.detail?.manquants).map((c) => libelleComplet(c)),
        commentaire: com.ok ? com.texte : null, message: null, pieces: r.pieces ?? [],
        ...(ecartsParReponse.has(r.id) ? { ecarts: ecartsParReponse.get(r.id) } : {}),
        ...(e.decomptesAEnvoyer?.has(r.id) === true ? { decompteAEnvoyer: true } : {}),
      });
    }
  }
  // à la même heure (accusé et notification d'une même réponse) : l'ordre d'écriture, le plus récent d'abord
  const rang = (cle: string): number => Number(cle.slice(cle.indexOf('-') + 1)) || 0;
  return lignes.sort((x, y) => temps(y.quand) - temps(x.quand) || rang(y.cle) - rang(x.cle));
}

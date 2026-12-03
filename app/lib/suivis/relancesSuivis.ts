import { ajouterJours, ajouterMois, jourOuvreAPartirDe } from './moteurSuivi';
import { baseDeModele, motifPlafond, plafondDuDestinataire, type ReglagesSuivi } from './reglagesSuivis';

/**
 * ══ 🔴🔴 LES RELANCES AUTOMATIQUES DES SUIVIS (Arno, 03/12/2026) — LA CHAÎNE. PUR. ══════════════════════════════════════════════════════════════════════
 * « Relances automatiques configurables, suivi par suivi et modèle de mail par modèle de mail, arrêtées dès que le justificatif est validé. » La chaîne d'une
 * échéance = un destinataire (le locataire, ou un propriétaire) × un suivi × une échéance :
 *   · une relance part `délai` jours après le mail PRÉCÉDENT réellement envoyé à ce destinataire pour cette échéance, QUEL QUE SOIT son mode d'envoi (le
 *     premier mail automatique, un mail écrit à la main depuis la boîte de la ligne, une relance automatique) ; reporté au jour ouvré si la case est cochée ;
 *   · le réglage appliqué est celui du modèle du dernier mail qui n'est PAS une relance automatique (« le mail d'origine ») ; son modèle de relance, son
 *     maximum ; un message libre n'a pas de réglage : pas de relance ;
 *   · 🔴🔴 (Arno, 03/12/2026) LE MAXIMUM EST PAR SÉRIE : après un mail de départ, au plus N relances de ce même type. Chaque modèle de départ a sa série ; un
 *     mail écrit à la main (même du même modèle, ou libre) compte comme DERNIER mail envoyé (il repousse la relance suivante) mais ne consomme ni ne remet à
 *     zéro la série ; un mail d'un AUTRE modèle (ex. l'urgence) ouvre sa propre série ;
 *     LA DATE DÉPASSÉE ARRÊTE la série « avant la date » : seule la série « après la date / urgence » peut partir ;
 *     LE PLAFOND ANTI-HARCÈLEMENT : au plus `plafondMails` mails par destinataire sur `plafondJours` jours (automatiques et manuels) — atteint, aucune relance ;
 *   · ARRÊT DÉFINITIF : le justificatif enregistré (« Justificatif reçu » › « Enregistrer ») — une ligne « arrêt » au journal, et l'échéance change ; le
 *     destinataire disparu (locataire sorti, bien plus en gestion : la ligne n'est plus suivie) ; plus d'adresse e-mail ; le maximum atteint (« relances
 *     épuisées, à traiter à la main », une seule fois) ;
 *   · jamais deux mails au même destinataire le même jour pour la même échéance (un premier mail du jour l'emporte ; un mail déjà parti aujourd'hui aussi) ;
 *   · un mail par destinataire, qui cite toutes ses échéances dues du suivi (comme le premier mail).
 */
export interface MailDeLaChaine { le: string; modele: string | null; a: readonly string[] }
export type SorteEnvoi = 'premier' | 'relance' | 'arret';
export type RaisonArret = 'justificatif' | 'relances_epuisees' | 'adresse_manquante' | 'plafond';
export const LIBELLES_ARRET: Readonly<Record<RaisonArret, string>> = {
  justificatif: 'justificatif enregistré : relances arrêtées',
  relances_epuisees: 'relances épuisées, à traiter à la main',
  adresse_manquante: 'adresse e-mail manquante : relances arrêtées',
  // 🔴🔴 (Arno, 03/12/2026, 545) une relance retenue, pas un arrêt définitif : elle repart quand le plafond le permet
  plafond: 'relance non envoyée : plafond atteint',
};
/** Une ligne du journal des envois par échéance (migration 541, `gestion_suivi_envoi`). */
export interface EnvoiDuJournal { lotId: number; personne: string; echeance: string; sorte: SorteEnvoi; rang: number | null; jour: string; raison: string | null; modele: string | null }

/** Le destinataire d'une chaîne : la ligne (bien × personne), ses échéances ouvertes (leur premier mail est dû ou passé, sans justificatif), ses mails partis. */
export interface UniteRelance {
  cle: string; lotId: number; lotCle: string | null; personne: string; nom: string; a: readonly string[]; pour: 'locataire' | 'proprietaire'; logement: string;
  /** `cle` : la clé de l'échéance au journal (« 12:2027-03-01 » pour un entretien, « 2027-03-01 » ailleurs) */
  echeances: readonly { cle: string; date: string; periodiciteMois: number }[];
  mails: readonly MailDeLaChaine[];
  locataireId?: number; proprietaireId?: number;
}
/** Le côté de la date d'un modèle de relance : la série « après la date / urgence » (`depasse…`), sinon « avant la date ». PUR. */
export const coteDuModele = (base: string): 'avant' | 'apres' => (/^depasse/.test(base) ? 'apres' : 'avant');
/**
 * 🔴🔴 (Arno, 03/12/2026) « Quand la date anniversaire est dépassée, la série « avant la date » s'arrête ; seule la série « après la date / urgence » peut
 * partir. » Le motif, ou `null`. `echeance` : la date de l'échéance (la plus proche). PUR.
 */
export function refusSerieSelonDate(base: string, echeance: string, jour: string): string | null {
  if (coteDuModele(base) === 'avant' && echeance < jour) return 'date dépassée : la série « avant la date » s’arrête — seule la série « après la date / urgence » peut partir (son premier mail s’envoie à la main)';
  return null;
}
export interface RelancePrevue { unite: UniteRelance; rang: number; origine: string; modele: string; dernier: string; echeance: string }
export interface ArretPrevu { unite: UniteRelance; raison: Exclude<RaisonArret, 'justificatif'>; origine: string; echeance: string }
export interface IgnoreRelance { unite: UniteRelance; motif: string }

const jourDe = (le: string): string => le.slice(0, 10);
const cleDest = (lotId: number, personne: string): string => `${lotId}:${personne}`;
export const cleDestinataire = cleDest;

/** Le début du cycle d'une échéance : l'occurrence précédente, ou le dernier justificatif enregistré pour elle s'il est plus récent. PUR. */
export function debutDuCycle(e: { cle: string; date: string; periodiciteMois: number }, journal: readonly EnvoiDuJournal[], lotId: number, personne: string): string {
  const precedente = ajouterMois(e.date, -(e.periodiciteMois > 0 ? e.periodiciteMois : 12));
  const arrets = journal.filter((j) => j.lotId === lotId && j.personne === personne && j.sorte === 'arret' && j.raison === 'justificatif' && j.echeance === e.cle).map((j) => j.jour);
  return [precedente, ...arrets].reduce((a, b) => (b > a ? b : a));
}

/**
 * LE PLAN DES RELANCES D'UN PASSAGE (le `jour`). `exclus` : les destinataires qui reçoivent un premier mail ce jour (« lot:personne ») ; `refusModele` : le
 * refus du modèle de relance pour la ligne (la réserve de sa catégorie du jour), ou `null`. PUR.
 */
export function planRelances(unites: readonly UniteRelance[], jour: string, r: Pick<ReglagesSuivi, 'relances' | 'reportJourOuvre'> & Partial<Pick<ReglagesSuivi, 'plafondMails' | 'plafondJours'>>, journal: readonly EnvoiDuJournal[],
  o: { exclus?: ReadonlySet<string>; refusModele?: (modele: string, u: UniteRelance) => string | null } = {}): { relances: RelancePrevue[]; arrets: ArretPrevu[]; ignores: IgnoreRelance[] } {
  const relances: RelancePrevue[] = []; const arrets: ArretPrevu[] = []; const ignores: IgnoreRelance[] = [];
  for (const u of unites) {
    if (u.echeances.length === 0) continue;
    const siens = journal.filter((j) => j.lotId === u.lotId && j.personne === u.personne);
    const debut = u.echeances.map((e) => debutDuCycle(e, journal, u.lotId, u.personne)).reduce((a, b) => (b < a ? b : a));
    const echeance = [...u.echeances].sort((a, b) => a.date.localeCompare(b.date))[0].cle;
    const mails = u.mails.filter((m) => jourDe(m.le) >= debut).slice().sort((a, b) => a.le.localeCompare(b.le));
    if (mails.length === 0) continue;
    const dernier = jourDe(mails[mails.length - 1].le);
    if (dernier >= jour) continue; // un mail est déjà parti aujourd'hui : jamais deux le même jour
    const joursRelance = new Set(siens.filter((j) => j.sorte === 'relance').map((j) => j.jour));
    // 🔴🔴 (Arno, 03/12/2026) « Une réponse envoyée à la main depuis un suivi compte comme « dernier mail envoyé » pour ce dossier : la prochaine relance
    //    automatique repart de sa date. » La réponse (un message libre, sans modèle) DÉCALE le délai (`dernier`, ci-dessus : le dernier mail, quel qu'il soit),
    //    mais n'est pas le mail d'ORIGINE de la chaîne : l'origine reste le dernier mail À MODÈLE (hors relances). Aucun mail à modèle : aucun réglage, rien.
    const origine = [...mails].reverse().find((m) => m.modele !== null && !joursRelance.has(jourDe(m.le))) ?? mails.find((m) => m.modele !== null);
    if (origine === undefined || origine.modele === null) continue; // messages libres seulement : aucun réglage
    const base = baseDeModele(origine.modele);
    // un modèle d'origine : son réglage sous sa clé de base (« rappel » vaut pour « p_rappel ») ; un modèle ajouté : sous sa clé (« p_perso_3 ») — 🔴 (543) sa relance
    //    désactivée (`actif: false`, le défaut d'un modèle ajouté) : aucune relance
    const reglage = r.relances.find((x) => x.modele === base || x.modele === origine.modele);
    if (reglage === undefined || reglage.maxRelances <= 0 || reglage.actif === false) continue;
    // 🔴🔴 (Arno, 03/12/2026) LA SÉRIE : du premier mail de ce même modèle de départ (sans autre modèle de départ entre eux) — un renvoi à la main du même modèle,
    //    un message libre ou une relance ne la remettent pas à zéro ; un autre modèle de départ l'aurait close
    let debutSerie = origine.le;
    for (const m of [...mails].reverse()) {
      if (m.le > origine.le || joursRelance.has(jourDe(m.le)) || m.modele === null) continue;
      if (baseDeModele(m.modele) !== base) break;
      debutSerie = m.le;
    }
    const depuis = jourDe(debutSerie);
    const n = siens.filter((j) => j.sorte === 'relance' && j.jour > depuis && j.jour >= debut).length;
    const dejaArrete = (raison: RaisonArret): boolean => siens.some((j) => j.sorte === 'arret' && j.raison === raison && j.jour >= depuis);
    if (n >= reglage.maxRelances) {
      if (!dejaArrete('relances_epuisees')) arrets.push({ unite: u, raison: 'relances_epuisees', origine: base, echeance });
      continue;
    }
    const brut = ajouterJours(dernier, reglage.delaiJours);
    const du = r.reportJourOuvre ? jourOuvreAPartirDe(brut) : brut;
    if (du > jour) continue;
    if (o.exclus?.has(cleDest(u.lotId, u.personne)) === true) continue;
    if (u.a.length === 0) {
      if (!dejaArrete('adresse_manquante')) arrets.push({ unite: u, raison: 'adresse_manquante', origine: base, echeance });
      continue;
    }
    // 🔴🔴 (03/12/2026) la date dépassée arrête la série « avant la date »
    const dateEcheance = [...u.echeances].sort((a, b) => a.date.localeCompare(b.date))[0].date;
    const horsDate = refusSerieSelonDate(base, dateEcheance, jour);
    if (horsDate !== null) { ignores.push({ unite: u, motif: horsDate }); continue; }
    // 🔴🔴 (03/12/2026) le plafond anti-harcèlement : atteint, aucune relance (journalisé avec les ignorés)
    if (r.plafondMails !== undefined && r.plafondJours !== undefined && plafondDuDestinataire(u.mails, jour, { plafondMails: r.plafondMails, plafondJours: r.plafondJours }).atteint) {
      // journalisé une fois par relance retenue (pas encore noté depuis le dernier mail) ; ensuite, seulement montré
      if (siens.some((j) => j.sorte === 'arret' && j.raison === 'plafond' && j.jour >= dernier)) ignores.push({ unite: u, motif: motifPlafond({ plafondMails: r.plafondMails, plafondJours: r.plafondJours }) });
      else arrets.push({ unite: u, raison: 'plafond', origine: base, echeance });
      continue;
    }
    const refus = o.refusModele?.(reglage.modeleRelance, u) ?? null;
    if (refus !== null) { ignores.push({ unite: u, motif: refus }); continue; }
    relances.push({ unite: u, rang: n + 1, origine: base, modele: reglage.modeleRelance, dernier, echeance });
  }
  return { relances, arrets, ignores };
}

/** La clé d'idempotence d'une relance : une par destinataire et par jour. PUR. */
export const cleEnvoiRelance = (suivi: string, lotId: number, personne: string, jour: string): string => `${suivi}-relance-auto:${lotId}:${personne}:${jour}`;

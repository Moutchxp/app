import { ajouterJours, ajouterMois, jourOuvreAPartirDe } from './moteurSuivi';
import { motifPlafond, plafondDuDestinataire, type ReglagesSuivi } from './reglagesSuivis';
import { coteParDefaut, envoisPermis, memeModele, modelePour, type CoteEtape, type EtapeChaine, type PourChaine } from './chainesRelances';

/**
 * ══ 🔴🔴 LES RELANCES AUTOMATIQUES DES SUIVIS (Arno, 03/12/2026) — LA CHAÎNE. PUR. ══════════════════════════════════════════════════════════════════════
 * « Relances automatiques configurables, suivi par suivi et modèle de mail par modèle de mail, arrêtées dès que le justificatif est validé. » La chaîne d'une
 * échéance = un destinataire (le locataire, ou un propriétaire) × un suivi × une échéance :
 *   · une relance part `délai` jours après le mail PRÉCÉDENT réellement envoyé à ce destinataire pour cette échéance, QUEL QUE SOIT son mode d'envoi (le
 *     premier mail automatique, un mail écrit à la main depuis la boîte de la ligne, une relance automatique) ; reporté au jour ouvré si la case est cochée ;
 *   · 🔴🔴 (Arno, 04/12/2026) LA CHAÎNE D'ESCALADE (`chainesRelances.ts`) : chaque mail prérempli part une fois, seul le dernier se répète — voir `planRelances` ;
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
  /** 🔴🔴 (04/12/2026) les mails partis à l'AUTRE destinataire du même bien : ils font avancer la chaîne (pas le plafond de celui-ci) */ mailsDuDossier?: readonly MailDeLaChaine[];
  /** 🔴🔴 (04/12/2026) pourquoi ce destinataire (noté au journal) */ motifDestinataire?: string;
}
export interface RelancePrevue { unite: UniteRelance; rang: number; origine: string; modele: string; dernier: string; echeance: string;
  /** 🔴 (04/12/2026) l'étape de la chaîne (1 = le premier mail) et le numéro de son envoi */ etape: number; envoi: number;
  /**
   * 🔴🔴 (Arno, 04/12/2026) le CHAMP DE FUSION {rang} du texte (« Relance n°… ») : un mail après la date, sa place parmi les mails d'après la date + ses renvois
   * (urgence 1, 2e relance 2, « Relance n°… » 3, puis 4, 5 à chaque renvoi) ; un mail avant la date, le numéro de son envoi. `rang` (au journal) est inchangé.
   */
  rangTexte: number }
export interface ArretPrevu { unite: UniteRelance; raison: Exclude<RaisonArret, 'justificatif'>; origine: string; echeance: string }
export interface IgnoreRelance { unite: UniteRelance; motif: string }

const jourDe = (le: string): string => le.slice(0, 10);
const cleDest = (lotId: number, personne: string): string => `${lotId}:${personne}`;
export const cleDestinataire = cleDest;

/** Le début du cycle d'une échéance : l'occurrence précédente, ou le dernier justificatif enregistré pour elle s'il est plus récent. PUR. */
export function debutDuCycle(e: { cle: string; date: string; periodiciteMois: number }, journal: readonly EnvoiDuJournal[], lotId: number, personne: string): string {
  const precedente = ajouterMois(e.date, -(e.periodiciteMois > 0 ? e.periodiciteMois : 12));
  // 🔴 (04/12/2026) le justificatif de CETTE échéance, ou d'une occurrence PRÉCÉDENTE du même entretien (« 12:2027-01-15 » pour « 12:2028-01-15 ») : le
  //    cycle repart après lui — les mails de la chaîne d'avant (l'urgence envoyée après sa date) ne comptent plus
  const prefixe = (k: string): string => (k.includes(':') ? k.slice(0, k.lastIndexOf(':')) : '');
  const meme = (k: string): boolean => k === e.cle || (prefixe(k) === prefixe(e.cle) && k.slice(-10) < e.date);
  const arrets = journal.filter((j) => j.lotId === lotId && j.personne === personne && j.sorte === 'arret' && j.raison === 'justificatif' && meme(j.echeance)).map((j) => j.jour);
  return [precedente, ...arrets].reduce((a, b) => (b > a ? b : a));
}

/**
 * 🔴🔴 LE PLAN DES RELANCES D'UN PASSAGE (le `jour`) — LA CHAÎNE D'ESCALADE (Arno, 04/12/2026 ; remplace les « séries par modèle » du 03/12). PUR.
 * Pour chaque destinataire, sa chaîne (`r.chaines`, selon son type) :
 *   · l'ÉTAPE COURANTE = la plus avancée dont un mail est parti dans le cycle (premier mail, relance, ou mail À LA MAIN avec ce modèle : une étape future
 *     envoyée à la main est FAITE, les étapes d'avant elle sont sautées) ; aucune étape faite (seulement des messages libres) : rien ;
 *   · le mail suivant = la même étape tant que ses envois ne sont pas épuisés (la dernière : tous les `renvoiJours` jours, N fois ou sans limite), sinon
 *     l'étape suivante ; il part son délai après le DERNIER mail envoyé à ce destinataire, quel qu'il soit (un mail à la main repousse donc l'étape suivante) ;
 *   · LA DATE PASSÉE : une étape « avant la date » ne part plus — la chaîne saute à la première étape « après la date » ; une étape « après la date » ne part
 *     jamais avant le lendemain de la date ;
 *   · ARRÊTS : le justificatif (le cycle repart à zéro) ; la chaîne épuisée (« relances épuisées, à traiter à la main », une fois) ; l'adresse manquante ;
 *     LE PLAFOND (noté une fois par envoi retenu, puis montré) ; jamais deux mails le même jour.
 * `cote` : le côté de la date d'un modèle (défaut : les urgences `depasse…` après, le reste avant) ; `exclus` : les destinataires d'un premier mail du jour ;
 * `refusModele` : la réserve de la ligne refuse le modèle.
 */
export function planRelances(unites: readonly UniteRelance[], jour: string,
  r: Pick<ReglagesSuivi, 'chaines' | 'reportJourOuvre'> & Partial<Pick<ReglagesSuivi, 'plafondMails' | 'plafondJours' | 'ecartMinJours'>>, journal: readonly EnvoiDuJournal[],
  o: { exclus?: ReadonlySet<string>; refusModele?: (modele: string, u: UniteRelance) => string | null; cote?: (modele: string, pour: PourChaine) => CoteEtape } = {}):
  { relances: RelancePrevue[]; arrets: ArretPrevu[]; ignores: IgnoreRelance[] } {
  const relances: RelancePrevue[] = []; const arrets: ArretPrevu[] = []; const ignores: IgnoreRelance[] = [];
  const coteDe = o.cote ?? ((m: string) => coteParDefaut(m));
  for (const u of unites) {
    if (u.echeances.length === 0) continue;
    // 🔴🔴 (04/12/2026) la suite de ce destinataire, ou la suite COMMUNE (Entretiens : une seule, à deux versions)
    const ch = r.chaines.find((x) => x.pour === u.pour) ?? r.chaines.find((x) => x.pour === 'commun');
    if (ch === undefined || ch.etapes.length === 0) continue;
    const siens = journal.filter((j) => j.lotId === u.lotId && j.personne === u.personne);
    const debut = u.echeances.map((e) => debutDuCycle(e, journal, u.lotId, u.personne)).reduce((a, b) => (b < a ? b : a));
    const premiere = [...u.echeances].sort((a, b) => a.date.localeCompare(b.date))[0];
    const echeance = premiere.cle; const date = premiere.date;
    // 🔴🔴 (04/12/2026) un sujet = un seul destinataire : les mails du DOSSIER — les siens, ceux partis à l'autre destinataire du bien (premier mail, relances
    //    du journal, mails des lignes) — font avancer la chaîne ; la situation change (un préavis), la suite part à l'autre, sans recommencer ni doubler
    const autreType = (p: string): boolean => p.startsWith('p') !== u.personne.startsWith('p');
    const cles = new Set(u.echeances.map((e) => e.cle));
    const duJournal: MailDeLaChaine[] = journal.filter((j) => j.lotId === u.lotId && autreType(j.personne) && cles.has(j.echeance) && (j.sorte === 'premier' || j.sorte === 'relance'))
      .map((j) => ({ le: `${j.jour}T00:00`, modele: j.modele, a: [] }));
    const tous = [...u.mails, ...(u.mailsDuDossier ?? []), ...duJournal];
    const vus = new Set<string>();
    const mails = tous.filter((m) => jourDe(m.le) >= debut).filter((m) => { const k = `${jourDe(m.le)}|${m.modele === null ? '' : m.modele.replace(/^p_/, '')}`; if (vus.has(k)) return false; vus.add(k); return true; })
      .sort((a, b) => a.le.localeCompare(b.le));
    if (mails.length === 0) continue;
    const dernier = jourDe(mails[mails.length - 1].le);
    if (dernier >= jour) continue; // un mail est déjà parti aujourd'hui : jamais deux le même jour
    // les envois de chaque étape dans le cycle ; l'étape courante = la plus avancée qui a un envoi
    const memeEtape = (m: MailDeLaChaine, e: EtapeChaine): boolean => memeModele(m.modele, e.modele) || (e.modeleProprietaire !== undefined && memeModele(m.modele, e.modeleProprietaire));
    const envois = ch.etapes.map((e) => mails.filter((m) => memeEtape(m, e)).length);
    let courant = -1;
    envois.forEach((n, k) => { if (n > 0) courant = k; });
    if (courant < 0) continue; // seulement des messages libres (ou des modèles hors chaîne) : la chaîne n'a pas commencé
    const derniere = ch.etapes.length - 1;
    const dejaArrete = (raison: RaisonArret, depuis: string): boolean => siens.some((j) => j.sorte === 'arret' && j.raison === raison && j.jour >= depuis);
    let suivant = envois[courant] < envoisPermis(ch, courant) ? courant : courant + 1;
    // la date passée : les étapes « avant » restantes sont sautées — 🔴🔴 (Arno, 04/12/2026) dès le JOUR de la date : un mail « avant » part au plus tard la
    //    veille (`erreursCalendrier`, la même borne à l'écran et au serveur)
    const datePassee = date <= jour;
    if (datePassee && suivant <= derniere && coteDe(ch.etapes[suivant].modele, u.pour) === 'avant') {
      const k = ch.etapes.findIndex((e, i) => i > courant && coteDe(e.modele, u.pour) === 'apres');
      suivant = k < 0 ? derniere + 1 : k;
    }
    if (suivant > derniere) {
      if (!dejaArrete('relances_epuisees', debut)) arrets.push({ unite: u, raison: 'relances_epuisees', origine: modelePour(ch.etapes[courant], u.pour), echeance });
      continue;
    }
    const etape = ch.etapes[suivant];
    const delai = suivant === courant && suivant === derniere ? ch.renvoiJours : etape.delaiJours;
    // 🔴🔴 (Arno, 04/12/2026) l'ANCRAGE : le 1er mail après la date part X jours APRÈS LA DATE (ou après le dernier mail, s'il est plus tard : un mail à la
    //    main le repousse) ; les autres, X jours après le dernier mail ; un mail « après » ne part jamais avant le lendemain de la date
    const iApres = ch.etapes.findIndex((e, k) => k > 0 && coteDe(e.modele, u.pour) === 'apres');
    let du = suivant === iApres && suivant !== courant ? ajouterJours(dernier > date ? dernier : date, delai) : ajouterJours(dernier, delai);
    if (coteDe(etape.modele, u.pour) === 'apres' && du <= date) du = ajouterJours(date, 1);
    // 🔴🔴 (Arno, 04/12/2026) L'ÉCART MINIMUM entre deux mails AUTOMATIQUES à ce destinataire (premier mail et relances du journal) : l'envoi est DÉCALÉ, jamais
    //    avancé ; les mails à la main n'y comptent pas (ils repoussent déjà l'étape suivante par son délai) — un mail « avant » décalé au jour de la date ou
    //    au-delà ne part plus (la chaîne passe aux mails « après »)
    if (r.ecartMinJours !== undefined && r.ecartMinJours >= 1) {
      const dernierAuto = siens.filter((j) => j.sorte === 'premier' || j.sorte === 'relance').map((j) => j.jour).reduce<string | null>((a, b) => (a === null || b > a ? b : a), null);
      if (dernierAuto !== null && du < ajouterJours(dernierAuto, r.ecartMinJours)) du = ajouterJours(dernierAuto, r.ecartMinJours);
    }
    if (coteDe(etape.modele, u.pour) === 'avant' && du >= date) continue;
    if (r.reportJourOuvre) du = jourOuvreAPartirDe(du);
    if (du > jour) continue;
    if (o.exclus?.has(cleDest(u.lotId, u.personne)) === true) continue;
    if (u.a.length === 0) {
      if (!dejaArrete('adresse_manquante', debut)) arrets.push({ unite: u, raison: 'adresse_manquante', origine: modelePour(ch.etapes[courant], u.pour), echeance });
      continue;
    }
    // le plafond anti-harcèlement : l'envoi retenu est noté une fois (depuis le dernier mail), puis seulement montré
    if (r.plafondMails !== undefined && r.plafondJours !== undefined && plafondDuDestinataire(u.mails, jour, { plafondMails: r.plafondMails, plafondJours: r.plafondJours }).atteint) {
      if (dejaArrete('plafond', dernier)) ignores.push({ unite: u, motif: motifPlafond({ plafondMails: r.plafondMails, plafondJours: r.plafondJours }) });
      else arrets.push({ unite: u, raison: 'plafond', origine: modelePour(etape, u.pour), echeance });
      continue;
    }
    const refus = o.refusModele?.(modelePour(etape, u.pour), u) ?? null;
    if (refus !== null) { ignores.push({ unite: u, motif: refus }); continue; }
    const rang = siens.filter((j) => j.sorte === 'relance' && j.jour >= debut).length + 1;
    const envoi = (suivant === courant ? envois[courant] : 0) + 1;
    const placeApres = coteDe(etape.modele, u.pour) === 'apres' ? ch.etapes.slice(0, suivant + 1).filter((e, i) => i > 0 && coteDe(e.modele, u.pour) === 'apres').length : 0;
    relances.push({ unite: u, rang, origine: modelePour(ch.etapes[courant], u.pour), modele: modelePour(etape, u.pour), dernier, echeance, etape: suivant + 1, envoi,
      rangTexte: placeApres > 0 ? placeApres + envoi - 1 : envoi });
  }
  return { relances, arrets, ignores };
}

/** La clé d'idempotence d'une relance : une par destinataire et par jour. PUR. */
export const cleEnvoiRelance = (suivi: string, lotId: number, personne: string, jour: string): string => `${suivi}-relance-auto:${lotId}:${personne}:${jour}`;

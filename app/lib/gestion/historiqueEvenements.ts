/**
 * ══ 🔴🔴 L'HISTORIQUE DES ÉVÉNEMENTS D'UN BIEN — CLÔTURE, PÉRIODES, RÉOUVERTURES (Arno, 23/10/2026). MODULE PUR. ═══════════════
 *
 * « Quand on valide le carré d'étape “Clôturé”, la frise disparaît de la fiche […] Il restera consultable dans l'Historique des
 * événements. » « Une réouverture crée une NOUVELLE PÉRIODE commençant à la date du jour […] Un même événement peut donc avoir
 * plusieurs périodes discontinues. »
 *
 * 🔴 LES PÉRIODES NE SONT PAS STOCKÉES À PART : elles se LISENT sur les cartes de borne de la frise (Ouverture, Clôture,
 * Réouverture — `etatParLaFrise.ts`), chacune datée et signée (`cree_le`, `cree_par_libelle`). Aucune table, aucune migration :
 * une seconde écriture des périodes pourrait contredire la frise. Ce module ne fait que les DIRE.
 */

/** Une période telle que la route de la fiche du bien la rend (`au === null` : en cours). */
export interface PeriodeLue {
  du: string; au: string | null;
  ouvertLe?: string | null; ouvertPar?: string | null; ouvertSource?: string | null;
  closLe?: string | null; closPar?: string | null; closSource?: string | null;
}

/** `2026-09-23T17:02:00+02:00` → `23/09/2026`, par découpage (jamais un `Date` : le fuseau du lecteur ne décale pas le jour). PUR. */
export function jourDe(iso: string): string {
  const [a, m, j] = iso.slice(0, 10).split('-');
  return j === undefined ? iso : `${j}/${m}/${a}`;
}

/** L'heure d'un instant, à Paris : « 17:24 ». PUR (le fuseau est nommé). */
export function heureDe(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
}

/** « du 01/03/2026 au 02/04/2026 » ; « depuis le 23/10/2026 » pour la période en cours. PUR. */
export function motPeriode(p: PeriodeLue): string {
  return p.au === null ? `depuis le ${jourDe(p.du)}` : `du ${jourDe(p.du)} au ${jourDe(p.au)}`;
}

/**
 * 🔴🔴 (Arno, 13/12/2026) « du JJ/MM/AAAA au JJ/MM/AAAA » sur la LIGNE REPLIÉE d'un événement clôturé de l'Historique : de sa PREMIÈRE
 * ouverture à sa DERNIÈRE clôture, toutes périodes comprises — le détail, période par période, reste dans le bloc déplié (« Période 1 — … »).
 * Sans périodes lues (une réponse d'avant) : la date d'ouverture et celle de la dernière carte Clôture. Fin inconnue : « depuis le … ». PUR.
 */
export function motDuAu(periodes: readonly PeriodeLue[], ouvertLe: string, closLe: string | null): string {
  const premiere = periodes[0];
  const derniere = periodes[periodes.length - 1];
  return motPeriode({ du: premiere?.du ?? ouvertLe, au: derniere === undefined ? closLe : derniere.au });
}

/** Qui a fait un geste : son auteur ; une carte posée par Monga : « Monga » ; inconnu : rien. PUR. */
function par(nom: string | null | undefined, source: string | null | undefined): string {
  if (nom !== null && nom !== undefined && nom.trim() !== '') return ` par ${nom.trim()}`;
  return source === 'monga' ? ' par Monga' : '';
}

/** « clos le 02/04/2026 à 17:24 par arno@… » — l'instant ET l'auteur du geste de clôture. `null` : période en cours. PUR. */
export function motCloture(p: PeriodeLue): string | null {
  if (p.au === null) return null;
  const quand = p.closLe ? `${jourDe(p.closLe)} à ${heureDe(p.closLe)}` : jourDe(p.au);
  return `clos le ${quand}${par(p.closPar, p.closSource)}`;
}

/** « rouvert le 23/10/2026 à 09:12 par … » (ou « ouvert le … » pour la première période). PUR. */
export function motOuverture(p: PeriodeLue, premiere: boolean): string {
  const quand = p.ouvertLe ? `${jourDe(p.ouvertLe)} à ${heureDe(p.ouvertLe)}` : jourDe(p.du);
  return `${premiere ? 'ouvert' : 'rouvert'} le ${quand}${par(p.ouvertPar, p.ouvertSource)}`;
}

/** Combien de fois l'événement a été rouvert : une réouverture = une période de plus. PUR. */
export function nbReouvertures(periodes: readonly PeriodeLue[]): number {
  return Math.max(0, periodes.length - 1);
}

/** « 1 réouverture », « 3 réouvertures », « jamais rouvert ». PUR. */
export function motReouvertures(n: number): string {
  return n === 0 ? 'jamais rouvert' : `${n} réouverture${n > 1 ? 's' : ''}`;
}

/**
 * La date À LAQUELLE UN ÉVÉNEMENT COMPTE (Arno : « un événement rouvert compte à la date de sa réouverture, jamais à sa première
 * ouverture ») : le début de sa DERNIÈRE période. PUR.
 */
export function dateQuiCompte(periodes: readonly PeriodeLue[]): string | null {
  if (periodes.length === 0) return null;
  return [...periodes].sort((a, b) => Date.parse(a.du) - Date.parse(b.du))[periodes.length - 1].du;
}

/**
 * LA DURÉE OUVERTE, en jours, période par période — les intervalles fermés ne comptent pas (Arno). Jusqu'à `jusqua` (exclu au-delà)
 * pour une période en cours ou pour un jalon. PUR.
 */
export function joursOuverts(periodes: readonly PeriodeLue[], jusqua: string): number {
  const fin = Date.parse(jusqua);
  let total = 0;
  for (const p of periodes) {
    const du = Date.parse(p.du);
    if (Number.isNaN(du) || du >= fin) continue;
    const au = p.au === null ? fin : Math.min(Date.parse(p.au), fin);
    if (au > du) total += au - du;
  }
  return total / 86_400_000;
}

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) L'ORDRE DES ÉVÉNEMENTS D'UN BIEN : DU PLUS RÉCENT AU PLUS ANCIEN, SELON LA DATE D'OUVERTURE ══════
 *
 * DEMANDE D'ARNO, mot pour mot : « Lorsqu'il y a plusieurs événements, ils doivent s'afficher les uns en dessous des autres
 * du plus récent en haut au plus ancien en bas. » La date qui range est la date d'OUVERTURE, quel que soit l'état de
 * l'événement ; à date égale, le dernier créé (le plus grand identifiant) passe devant. PUR.
 *
 * ⚠️ L'ÉCRAN NE SE FIE PLUS À L'ORDRE DE LA RÉPONSE : le serveur rend déjà cet ordre (`ORDER BY e.ouvert_le DESC`), mais une
 * règle d'affichage qui tient à l'ordre d'une requête cesse de tenir le jour où la requête change. Elle est écrite ici.
 */
export function ordreParOuverture<T extends { ouvertLe: string; id: number }>(evenements: readonly T[]): T[] {
  return [...evenements].sort((a, b) => (Date.parse(b.ouvertLe) || 0) - (Date.parse(a.ouvertLe) || 0) || b.id - a.id);
}

/**
 * L'historique : les événements CLOS. PUR.
 *
 * 🔴🔴 (Arno, 10/12/2026) RANGÉS COMME LES AUTRES : du plus récemment OUVERT au plus ancien — « selon la date d'ouverture,
 * quel que soit l'état (en cours ou clos) ». Avant ce jour : du plus récemment CLOS au plus ancien (lot du 23/10/2026).
 * Les deux ordres ne diffèrent que si deux événements clos se chevauchent dans le temps.
 */
export function ordreHistorique<T extends { clos: boolean; ouvertLe: string; id: number }>(evenements: readonly T[]): T[] {
  return ordreParOuverture(evenements.filter((e) => e.clos));
}

/**
 * ══ 🔴🔴 (Arno, 13/12/2026) LES ÉVÉNEMENTS EN COURS : RANGÉS PAR LEUR DERNIÈRE OUVERTURE OU RÉOUVERTURE ══════════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « […] et rouvrir un événement si on le souhaite également. Dans ce dernier cas, cette ligne remonte
 * dans la catégorie "Événement(s) en cours" en première position, puisqu'il s'agit du nouvel événement le plus récent. »
 *
 * LA DATE QUI RANGE UN ÉVÉNEMENT EN COURS : celle de sa DERNIÈRE ouverture ou réouverture.
 *   · JAMAIS ROUVERT : sa date d'ouverture (`ouvertLe`) — l'ordre du 10/12 (`ordreParOuverture`), à l'identique ;
 *   · ROUVERT : le jour de sa dernière réouverture — la carte « Réouverture », début de sa dernière période (`dateQuiCompte`) — et,
 *     CE JOUR-LÀ, l'INSTANT du geste. ⚠️ La carte, elle, est datée de MIDI (« une borne n'a pas d'heure », route de la frise) alors que
 *     `ouvert_le` est l'instant d'une création : sans l'instant, un événement rouvert à 15 h passerait derrière un événement créé à
 *     14 h 05 le même jour. Une réouverture dont la carte porte un autre jour que son geste (une carte posée par Monga après coup)
 *     garde le jour de sa carte.
 * À date égale, le plus grand identifiant devant, comme partout. PUR.
 *
 * ⚠️ LA FICHE DU BIEN SEULEMENT. L'écran « Événements » trié par « Date d'ouverture » range avec SON code (`trierLigne`,
 * `ligneFiltresEvenements.ts`, sur `ouvertLe`) : ce n'est pas celui-ci, et il n'est pas touché (consigne d'Arno du 13/12/2026).
 */
export function dateDerniereOuverture(e: { ouvertLe: string; periodes?: readonly PeriodeLue[] }): string {
  const periodes = e.periodes ?? [];
  if (nbReouvertures(periodes) === 0) return e.ouvertLe;
  const derniere = [...periodes].sort((a, b) => Date.parse(a.du) - Date.parse(b.du))[periodes.length - 1];
  const geste = derniere.ouvertLe ?? null;
  return geste !== null && jourDe(geste) === jourDe(derniere.du) ? geste : derniere.du;
}

/** Les événements EN COURS, du plus récemment ouvert ou rouvert au plus ancien (voir `dateDerniereOuverture`). PUR. */
export function ordreDesEnCours<T extends { ouvertLe: string; id: number; periodes?: readonly PeriodeLue[] }>(evenements: readonly T[]): T[] {
  const quand = (e: T): number => Date.parse(dateDerniereOuverture(e)) || 0;
  return [...evenements].sort((a, b) => quand(b) - quand(a) || b.id - a.id);
}

/**
 * 🔴 Arno (23/10/2026) — « Mails rattachés depuis le … », sous « Ouvert le … », QUAND LES DEUX DATES DIFFÈRENT (jour civil) : la date de
 * début de rattachement (le mail d'origine) peut précéder l'ouverture (la création). `null` sinon, ou si elle est inconnue. PUR.
 */
export function motRattacheDepuis(ouvertLe: string, rattacheDepuis: string | null): string | null {
  if (rattacheDepuis === null || rattacheDepuis.trim() === '') return null;
  if (rattacheDepuis.slice(0, 10) === ouvertLe.slice(0, 10)) return null;
  return `Mails rattachés depuis le ${jourDe(rattacheDepuis)}`;
}

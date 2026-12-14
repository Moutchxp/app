/**
 * ══ 🔴🔴 LE RYTHME DE NUIT DE LA BOÎTE (Arno, 15/12/2026) — module PUR (aucune base, aucun réseau) ═════════════════════════════════════════════════════
 * « limiter le soir à partir de 21h30 jusqu'à 7h00 le lendemain matin le nombre de relèves à une toutes les 30 minutes, pour ne pas dépasser le quota et
 * avoir en heures de travail des relèves effectives toutes les minutes. »
 *
 * La nuit (de `debut` à `fin`, heure LÉGALE de Paris, à cheval sur minuit) : une relève par créneau — `debut`, `debut + minutes`, `debut + 2 × minutes`… —,
 * la connexion IMAP fermée entre deux ; à `fin`, une relève COMPLÈTE aussitôt (spam et corbeille compris), puis le rythme du jour (chaque minute).
 * Le changement d'heure est géré : les créneaux sont des heures de Paris, converties en instants au jour dit (fuseau Europe/Paris, jamais un décalage fixe).
 * `debut` = `fin` : aucune nuit (la relève garde son rythme du jour). Rien ne change à ce qui est relevé, classé ou rattaché : seulement QUAND.
 * Réglages : Permis › Réglages › Transverse (relève de la boîte) ; ils valent pour la relève Gestion et la veille des permis — la même boîte.
 */
export interface ReglageNuit {
  /** « HH:MM », heure de Paris */
  debut: string;
  /** « HH:MM », heure de Paris */
  fin: string;
  /** l'intervalle entre deux relèves de nuit, en minutes */
  minutes: number;
}
export const NUIT_DEFAUT: Readonly<ReglageNuit> = { debut: '21:30', fin: '07:00', minutes: 30 };
export const FORME_HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;

const FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
/** Le jour (AAAA-MM-JJ) et les minutes écoulées depuis minuit, à Paris. PUR. */
export function enParis(d: Date): { jour: string; minutes: number; secondes: number } {
  const p: Record<string, string> = {};
  for (const x of FORMAT.formatToParts(d)) p[x.type] = x.value;
  return { jour: `${p.year}-${p.month}-${p.day}`, minutes: (Number(p.hour) % 24) * 60 + Number(p.minute), secondes: Number(p.second) };
}
const versMinutes = (h: string): number => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const decaler = (jour: string, n: number): string => new Date(Date.parse(`${jour}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** L'instant d'une heure LÉGALE de Paris (le décalage, hiver ou été, est celui de ce jour-là ; une heure sautée au printemps tombe juste après). PUR. */
export function instantParis(jour: string, minutes: number): Date {
  const voulu = Date.UTC(Number(jour.slice(0, 4)), Number(jour.slice(5, 7)) - 1, Number(jour.slice(8, 10)), Math.floor(minutes / 60), minutes % 60);
  let t = voulu - 3_600_000;
  for (let i = 0; i < 2; i += 1) {
    const p = enParis(new Date(t));
    const lu = Date.UTC(Number(p.jour.slice(0, 4)), Number(p.jour.slice(5, 7)) - 1, Number(p.jour.slice(8, 10)), Math.floor(p.minutes / 60), p.minutes % 60);
    t += voulu - lu;
  }
  return new Date(t);
}

/** Un réglage lisible (heures « HH:MM », intervalle de 5 à 120 min) ; sinon le défaut. PUR. */
export function reglageValide(r: Partial<ReglageNuit> | null | undefined): ReglageNuit {
  const debut = typeof r?.debut === 'string' && FORME_HEURE.test(r.debut) ? r.debut : NUIT_DEFAUT.debut;
  const fin = typeof r?.fin === 'string' && FORME_HEURE.test(r.fin) ? r.fin : NUIT_DEFAUT.fin;
  const minutes = typeof r?.minutes === 'number' && Number.isInteger(r.minutes) && r.minutes >= 5 && r.minutes <= 120 ? r.minutes : NUIT_DEFAUT.minutes;
  return { debut, fin, minutes };
}

/**
 * La nuit qui contient un instant : son début et sa fin (instants), ou `null` (le jour). La nuit commence le jour de son `debut` (21h30 le 14/12 → 07h00
 * le 15/12) ; une nuit qui ne passe pas minuit (ex. 01:00 → 05:00) tient dans la journée. `debut` = `fin` : jamais de nuit. PUR.
 */
export function nuitEnCours(d: Date, r: ReglageNuit): { debut: Date; fin: Date } | null {
  const a = versMinutes(r.debut);
  const b = versMinutes(r.fin);
  if (a === b) return null;
  const p = enParis(d);
  const t = d.getTime();
  // les deux nuits candidates : celle qui commence ce jour-là, et celle qui a commencé la veille
  for (const jourDebut of [p.jour, decaler(p.jour, -1)]) {
    const debut = instantParis(jourDebut, a);
    const fin = instantParis(a < b ? jourDebut : decaler(jourDebut, 1), b);
    if (t >= debut.getTime() && t < fin.getTime()) return { debut, fin };
  }
  return null;
}
export const estDeNuit = (d: Date, r: ReglageNuit): boolean => nuitEnCours(d, r) !== null;

/** « 22h30 », à Paris. PUR. */
export function heureLisible(d: Date): string {
  const m = enParis(d).minutes;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}h${String(m % 60).padStart(2, '0')}`;
}

/**
 * LA PROCHAINE RELÈVE DE NUIT, après une passe finie à `d` : le premier créneau (`debut + k × minutes`, heure de Paris) STRICTEMENT après `d`, ou la fin de
 * la nuit si elle vient avant — alors la relève est COMPLÈTE (spam et corbeille), et le jour reprend. `null` : ce n'est pas la nuit (rythme du jour). PUR.
 */
export function prochaineReleveDeNuit(d: Date, r: ReglageNuit): { a: Date; attendreS: number; complete: boolean } | null {
  const nuit = nuitEnCours(d, r);
  if (nuit === null) return null;
  const debutParis = enParis(nuit.debut);
  const t = d.getTime();
  let a: Date | null = null;
  for (let k = 1; k <= Math.ceil(24 * 60 / r.minutes) + 1; k += 1) {
    const total = debutParis.minutes + k * r.minutes;
    const creneau = instantParis(decaler(debutParis.jour, Math.floor(total / 1440)), total % 1440);
    if (creneau.getTime() > t) { a = creneau; break; }
  }
  const complete = a === null || a.getTime() >= nuit.fin.getTime();
  const quand = complete ? nuit.fin : a!;
  return { a: quand, attendreS: Math.max(1, Math.ceil((quand.getTime() - t) / 1000)), complete };
}

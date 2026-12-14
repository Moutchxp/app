/**
 * ══ 🔴🔴 LA SAISIE D'UNE HEURE « HH:MM », SANS LE SÉLECTEUR NATIF (Arno, 13/12/2026) ═══════════════════════════════════════════════════════
 *
 * « pour saisir l'heure, je veux en bas de la fenêtre qui s'ouvre un bouton "Maintenant", et si la fenêtre s'ouvre en bas, afficher ce bouton
 * "Maintenant" en haut. Le bouton "Maintenant" doit simplement être au plus près du champ de saisie. »
 *
 * Le sélecteur natif du navigateur ne s'enrichit pas : le composant commun `ChampHeure` le remplace. Ce module en porte les règles, PURES (aucune
 * dépendance : il sert au navigateur comme aux épreuves) — le masque de frappe, les flèches, l'heure de Paris, la place de la fenêtre.
 */

/** Les 24 heures et les 60 minutes d'une journée (la frappe, les flèches et « Maintenant » les couvrent toutes). */
export const HEURES: readonly string[] = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
export const MINUTES: readonly string[] = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

/**
 * ══ 🔴🔴 LA GRILLE PROPOSÉE PAR LA FENÊTRE (Arno, 14/12/2026) ═══════════════════════════════════════════════════════════════════════════════════
 * « pour toute l'interface qui utilise ce module de sélection d'horaires heures/minutes, il faut limiter le choix des minutes entre "00", "15",
 * "30" ou "45", et pour les heures limiter le choix entre 7 et 21. De cette façon il sera plus facile de sélectionner l'heure. »
 * SEULE LA LISTE EST RACCOURCIE : la frappe au clavier (« 18:40 », « 22:10 »), les flèches et « Maintenant » restent libres (00:00 à 23:59) ; une
 * valeur hors de la grille s'affiche telle quelle, jamais modifiée — la fenêtre se place sur le créneau le plus proche. Ce qu'il y avait : 00 à 23,
 * 00 à 59 (toujours proposé là où l'écran le demande, `listeComplete` de `ChampHeure` : les digicodes — Arno : « NE PAS restreindre »).
 */
export const HEURE_PROPOSEE_PREMIERE = 7;
export const HEURE_PROPOSEE_DERNIERE = 21;
export const PAS_MINUTES_PROPOSEES = 15;
export const HEURES_PROPOSEES: readonly string[] = HEURES.filter((h) => Number(h) >= HEURE_PROPOSEE_PREMIERE && Number(h) <= HEURE_PROPOSEE_DERNIERE);
export const MINUTES_PROPOSEES: readonly string[] = MINUTES.filter((m) => Number(m) % PAS_MINUTES_PROPOSEES === 0);

/**
 * Le créneau de la grille (une heure de `heures` et des minutes de `minutes`) le plus proche d'une heure « HH:MM » — là où la fenêtre se place à
 * l'ouverture quand la valeur n'est pas dans la grille : 14:57 → 15:00 ; 06:30 → 07:00 ; 23:10 → 21:45. À égalité, le plus tôt. Une valeur de la
 * grille se rend elle-même (avec la liste complète, toute heure complète). Un morceau absent compte pour 00. RIEN n'est modifié : c'est une place.
 */
export function creneauLePlusProche(t: string, heures: readonly string[] = HEURES_PROPOSEES, minutes: readonly string[] = MINUTES_PROPOSEES): string {
  const { h, m } = morceauxHeure(t);
  const cible = (h === null ? 0 : Number(h)) * 60 + (m === null ? 0 : Number(m));
  let meilleur = `${heures[0] ?? '00'}:${minutes[0] ?? '00'}`;
  let ecart = Infinity;
  for (const hh of heures) {
    for (const mm of minutes) {
      const d = Math.abs(Number(hh) * 60 + Number(mm) - cible);
      if (d < ecart) { ecart = d; meilleur = `${hh}:${mm}`; }
    }
  }
  return meilleur;
}

const deux = (n: number): string => String(n).padStart(2, '0');

/** Une heure complète et valide « HH:MM » (00 à 23, 00 à 59). */
export function heureValide(t: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
}

/**
 * LE MASQUE DE FRAPPE : ce qui est tapé → ce qui s'affiche, comme le champ natif. On tape « 1430 » et l'on lit « 14:30 ».
 * - Un premier chiffre d'heure de 3 à 9 vaut « 0X » (aucune heure ne commence ainsi) ; « 2 » suivi de 4 à 9 vaut « 02 », et ce chiffre ouvre
 *   les minutes. Un premier chiffre de minutes de 6 à 9 vaut « 0X ».
 * - « : », « h » ou « . » après un seul chiffre d'heure le complète (« 9h » → « 09: »).
 * - Les deux-points s'ajoutent d'eux-mêmes après l'heure, SAUF quand la frappe vient d'effacer (`efface`) : sinon on ne pourrait jamais les ôter.
 * Le résultat peut être incomplet (« 14: », « 14:3 ») : seule une heure complète et valide part (`heureValide`).
 */
export function masquerHeure(brut: string, efface = false): string {
  const s = brut.replace(/[hH.]/g, ':');
  const sep = s.indexOf(':');
  let h: string;
  let reste: string;
  if (sep >= 0) {
    h = s.slice(0, sep).replace(/\D/g, '');
    reste = s.slice(sep + 1).replace(/\D/g, '');
    if (h === '') return '';
    if (h.length === 1) h = `0${h}`;
    else if (h.length > 2) { reste = h.slice(2) + reste; h = h.slice(0, 2); }
  } else {
    const d = s.replace(/\D/g, '');
    if (d === '') return '';
    if (d[0] >= '3') { h = `0${d[0]}`; reste = d.slice(1); }
    else if (d.length === 1) return d;
    else if (d[0] === '2' && d[1] >= '4') { h = '02'; reste = d.slice(1); }
    else { h = d.slice(0, 2); reste = d.slice(2); }
  }
  const m = reste === '' ? '' : reste[0] >= '6' ? `0${reste[0]}` : reste.slice(0, 2);
  if (m === '') return efface && sep < 0 ? h : `${h}:`;
  return `${h}:${m}`;
}

/** Les deux morceaux connus d'une saisie (heures, minutes), `null` pour un morceau absent ou incomplet. */
export function morceauxHeure(t: string): { h: string | null; m: string | null } {
  const x = /^(\d{2})(?::(\d{2})?)?/.exec(t);
  if (x === null) return { h: null, m: null };
  const h = Number(x[1]) <= 23 ? x[1] : null;
  const m = x[2] !== undefined && Number(x[2]) <= 59 ? x[2] : null;
  return { h, m };
}

/** Le morceau sous le curseur : les heures jusqu'à la 2e position, les minutes ensuite (comme les deux cases du champ natif). */
export function segmentDuCurseur(position: number | null): 'heures' | 'minutes' {
  return (position ?? 0) <= 2 ? 'heures' : 'minutes';
}

/**
 * LES FLÈCHES : ↑ / ↓ font avancer ou reculer le morceau sous le curseur, d'une heure ou d'une minute, en bouclant (23 → 00, 59 → 00, sans
 * toucher l'autre morceau — comme le champ natif). Un morceau absent part de 00 ; un champ vide part de 00:00.
 */
export function pasHeure(t: string, segment: 'heures' | 'minutes', sens: 1 | -1): string {
  const { h, m } = morceauxHeure(t);
  let hh = h === null ? 0 : Number(h);
  let mm = m === null ? 0 : Number(m);
  if (segment === 'heures') hh = (hh + sens + 24) % 24; else mm = (mm + sens + 60) % 60;
  return `${deux(hh)}:${deux(mm)}`;
}

/** L'heure (« HH:MM ») et le jour (« AAAA-MM-JJ ») de PARIS à l'instant donné — ce que pose « Maintenant », quel que soit le fuseau du poste. */
export function maintenantParis(d: Date = new Date()): { heure: string; jour: string } {
  const p = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d);
  const v = (t: Intl.DateTimeFormatPartTypes): string => p.find((x) => x.type === t)?.value ?? '';
  return { heure: `${v('hour')}:${v('minute')}`, jour: `${v('year')}-${v('month')}-${v('day')}` };
}

/**
 * ══ LA PLACE DE LA FENÊTRE ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * Position FIXE (au-dessus de tout, sans décaler la page) : SOUS le champ s'il y reste sa hauteur avant le bas de l'écran, sinon AU-DESSUS (ou
 * du côté le plus grand si aucun ne suffit) ; jamais à moins de 16 px d'un bord ; hauteur bornée par la place. Même règle que la liste de choix.
 * 🔴 Le sens décide du bouton « Maintenant » : fenêtre en dessous → bouton EN HAUT ; fenêtre au-dessus → bouton EN BAS. Toujours côté champ.
 */
export const MARGE_BORD_HEURE_PX = 16;
export interface PlaceFenetreHeure { sens: 'bas' | 'haut'; left: number; top?: number; bottom?: number; maxHeight: number }
export function placerFenetreHeure(
  champ: { top: number; bottom: number; left: number },
  ecran: { largeur: number; hauteur: number },
  voulu: { largeur: number; hauteur: number },
): PlaceFenetreHeure {
  const dessous = ecran.hauteur - champ.bottom - 4 - MARGE_BORD_HEURE_PX;
  const dessus = champ.top - 4 - MARGE_BORD_HEURE_PX;
  const sens: 'bas' | 'haut' = dessous >= voulu.hauteur || dessous >= dessus ? 'bas' : 'haut';
  const left = Math.max(MARGE_BORD_HEURE_PX, Math.min(champ.left, ecran.largeur - MARGE_BORD_HEURE_PX - voulu.largeur));
  const maxHeight = Math.max(120, Math.min(voulu.hauteur, sens === 'bas' ? dessous : dessus));
  return sens === 'bas'
    ? { sens, left, top: champ.bottom + 4, maxHeight }
    : { sens, left, bottom: ecran.hauteur - champ.top + 4, maxHeight };
}

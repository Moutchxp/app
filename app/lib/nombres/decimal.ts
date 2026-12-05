/**
 * ══ 🔴🔴 Arno (05/12/2026) — UNE SEULE LECTURE DES NOMBRES DÉCIMAUX SAISIS (écran ET serveur) ══════════════════════════════════════════════════
 * « 45,5 » comme « 45.5 » comme « 45 » : espaces ignorés (espace insécable et espace fine compris) ; virgule OU point comme séparateur décimal (le clavier
 * décimal de l'iPhone propose l'un ou l'autre selon sa langue) ; un nombre positif. Une saisie AMBIGUË (« 1.234,5 », « 1,234.5 », plusieurs séparateurs,
 * des lettres) est REFUSÉE, jamais interprétée en silence. PUR (aucune dépendance serveur) : l'écran et le serveur appellent la même fonction.
 */

/** Le motif d'une surface refusée (texte d'Arno). */
export const MOTIF_SURFACE = 'Saisissez une surface comme 45,5 ou 45.5';
/** Le plus grand nombre de décimales d'une surface. */
export const DECIMALES_SURFACE = 2;
/** La plus grande surface acceptée (m²). */
export const SURFACE_MAX_M2 = 100_000;

const ESPACES = /[\s  ]/g;

/**
 * La forme canonique d'une saisie décimale (« 45.5 », « 1045 », « 0.25 ») ; `null` si vide ; `'invalide'` si ce n'est pas un nombre positif écrit avec
 * AU PLUS UN séparateur décimal (virgule ou point) et au plus `decimalesMax` décimales. Un nombre (déjà lu) passe tel quel s'il est fini et positif. PUR.
 */
export function normaliserDecimal(brut: unknown, o: { decimalesMax?: number } = {}): string | null | 'invalide' {
  const max = o.decimalesMax ?? Number.POSITIVE_INFINITY;
  if (brut === null || brut === undefined) return null;
  let t: string;
  if (typeof brut === 'number') {
    if (!Number.isFinite(brut) || brut < 0) return 'invalide';
    t = String(brut);
    if (/e/i.test(t)) return 'invalide';
  } else if (typeof brut === 'string') {
    t = brut.replace(ESPACES, '');
    if (t === '') return null;
  } else return 'invalide';
  const m = /^(\d+)(?:[.,](\d+))?$/.exec(t);
  if (m === null) return 'invalide';
  const frac = m[2] ?? '';
  if (frac.length > max) return 'invalide';
  return frac === '' ? m[1] : `${m[1]}.${frac}`;
}

/** Une SURFACE saisie (m²) : `valeur` (nombre, jamais du texte) ou `null` si vide ; sinon le motif d'Arno. PUR. */
export function lireSurface(brut: unknown): { ok: true; valeur: number | null } | { ok: false; motif: string } {
  const c = normaliserDecimal(brut, { decimalesMax: DECIMALES_SURFACE });
  if (c === null) return { ok: true, valeur: null };
  if (c === 'invalide') return { ok: false, motif: MOTIF_SURFACE };
  const n = Number(c);
  return n <= SURFACE_MAX_M2 ? { ok: true, valeur: n } : { ok: false, motif: `${MOTIF_SURFACE} (${SURFACE_MAX_M2.toLocaleString('fr-FR')} m² au plus)` };
}

/** Une surface affichée à la française : « 45,5 m² » (sans arrondi : la valeur telle qu'enregistrée). PUR. */
export const surfaceFr = (n: number): string => `${String(n).replace('.', ',')} m²`;

/**
 * ══ 🔴 (Arno, 29/11/2026) LA PASTILLE DU NUMÉRO DE BLOC — UNE SEULE, pour toutes les fenêtres à plusieurs blocs ═══════════════════════════════════════════
 * 12h04, point 2 : « numéroter les 6 blocs de la fenêtre avec une pastille noire et un chiffre blanc à l'intérieur, devant chaque titre de bloc » (fiche
 * copropriété, 37324188). 12h57, point 2 : « dans toutes les fenêtres qui ont plusieurs blocs (ex. la fenêtre Syndic), mettre les mêmes pastilles ». Sortie
 * de la fiche copropriété pour être réutilisée telle quelle. Ronde, NOIRE, chiffre BLANC (jetons --color-svv-ink / --color-svv-surface : inversée et lisible
 * en sombre) ; sa règle CSS vit dans app/globals.css (`.pastille-bloc`), chargée partout. Les numéros suivent l'ordre AFFICHÉ, de 1 à N : un bloc absent
 * ne laisse pas de trou (`numeroter`).
 */
export function PastilleBloc({ n }: { n: number | undefined }) {
  if (n === undefined) return null;
  return <span className="pastille-bloc" aria-label={`Bloc ${n}`} data-numero-bloc={n}>{n}</span>;
}

/** Les blocs AFFICHÉS, dans l'ordre (un bloc absent : `false`, `null` ou `undefined`) → leur numéro, de 1 à N, sans trou. PUR. */
export function numeroter<K extends string>(blocs: readonly (K | false | null | undefined)[]): Partial<Record<K, number>> {
  const presents = blocs.filter((b): b is K => typeof b === 'string');
  return Object.fromEntries(presents.map((b, i) => [b, i + 1])) as Partial<Record<K, number>>;
}

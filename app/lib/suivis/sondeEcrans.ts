import { CONFIGS_SUIVIS } from './configSuivis';

/**
 * ══ 🔴🔴 (Arno, 01/12/2026, 23h48 : « Ton banc ne l'a pas vu ») LES LECTURES DE CHAQUE ÉCRAN, telles que les écrans les font — la liste que la sonde du serveur
 * de recette (`sondeEcrans.itest.ts`) interroge. Un suivi ajouté à `CONFIGS_SUIVIS` y entre d'office. PUR.
 */
/** Les lectures de chaque écran, telles que les écrans les font (la route de la tuile : Gestion en lecture, Location). PUR. */
export function lecturesDesEcrans(): { ecran: string; tuile: 'Gestion' | 'Location'; chemin: string; donnees: (d: unknown) => boolean }[] {
  const liste = (d: unknown): boolean => d !== null && typeof d === 'object';
  const suivi = (d: unknown): boolean => liste(d) && Array.isArray((d as { lignes?: unknown }).lignes);
  const out: ReturnType<typeof lecturesDesEcrans> = [];
  for (const [tuile, base] of [['Gestion', '/api/admin/gestion/preavis'], ['Location', '/api/admin/location']] as const) {
    out.push({ ecran: '20 % à restituer', tuile, chemin: `${base}?vingtPourcent=1`, donnees: liste });
    for (const c of Object.values(CONFIGS_SUIVIS)) {
      if (c === undefined) continue;
      out.push({ ecran: c.titre, tuile, chemin: `${base}?${c.parametreLecture}=1`, donnees: suivi });
      out.push({ ecran: `${c.titre} (pastille)`, tuile, chemin: `${base}?${c.parametrePastille}=1`, donnees: liste });
    }
  }
  out.push({ ecran: 'Gestion (écran, Événements)', tuile: 'Gestion', chemin: '/api/admin/gestion', donnees: (d) => liste(d) && Array.isArray((d as { evenements?: unknown }).evenements) });
  out.push({ ecran: 'Boîte de réception', tuile: 'Gestion', chemin: '/api/admin/gestion/boite?', donnees: (d) => liste(d) && Array.isArray((d as { lignes?: unknown }).lignes) });
  return out;
}

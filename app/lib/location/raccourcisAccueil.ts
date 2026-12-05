/**
 * ══ 🔴 (Arno, 05/12/2026, audit de la lenteur) LES RACCOURCIS DE L'ACCUEIL LOCATION, CALCULÉS AU PREMIER RENDU (serveur) — MODULE PUR (les types) ══════════
 * « Le raccourci "Compléments propriétaires" met 2 à 3 secondes à apparaître » : chaque raccourci attendait le chargement du script de la page, puis SA lecture
 * (dix en même temps, deux fois en développement). Ils arrivent désormais AVEC la page ; les mêmes compteurs, les mêmes routes ensuite (relecture sur
 * événement, retour sur l'onglet). Une lecture en échec : `null` — le raccourci la refait comme avant.
 */
import type { ModulesSuivisLus } from '../suivis/modulesSuivis';

export interface RaccourcisAccueil {
  modules: ModulesSuivisLus | null;
  vingt: { copros: number; urgences: number; retards: number; aPreparer: number } | null;
  /** par paramètre de pastille (`pastilleEntretiens`, `pastilleAssuranceLocataire`…) */
  suivis: Partial<Record<string, { pastille: number; depasse: number } | null>>;
  complements: { aTraiter: number; nouvelles: number } | null;
}

import 'server-only';
import { preavisEnCours } from './preavisRepo';
import { avecPrevisites } from './previsiteRepo';
import { avecReponsesRdv } from './reponsesRdvRepo';
import { dureesRdvReglees, minutesRdvAutorisees, plageRdvAutorisee } from './minutesRdvRepo';
import { testDisponible } from './preavisTestRepo';

/**
 * ══ 🔴🔴 Arno (05/12/2026) — UN SEUL ÉTAT DU SUIVI DES PRÉAVIS, quel que soit l'endroit d'où on le consulte ═══════════════════════════════════════
 * « Il n'existe qu'UN SEUL état du suivi des préavis » : Gestion › Préavis, accueil Location, pleine page, pastille « Préavis » du menu de la Gestion,
 * compteurs des filtres. CE QUI LES SÉPARAIT (constaté le 05/12/2026 en recette : Gestion « Tous (4) », Location « Tous (9) ») : la route de la Location
 * lisait `preavisEnCours({ tests: { visiteur } })` — AVEC les préavis de TEST de la personne connectée — et celle de la Gestion `preavisEnCours()`,
 * SANS eux ; la Location rendait aussi `preavisTest` (le bouton « Créer un préavis de test »), la Gestion non. Désormais les deux routes rendent CECI,
 * et rien d'autre : mêmes lignes (préavis de TEST de la personne connectée compris, badge « TEST »), même ordre, mêmes compteurs, mêmes informations.
 * Lecture seule ; aucun cache (chaque appel relit la base).
 */
export async function lireSuiviPreavis(o: { visiteurId: number | null; administrateur: boolean }) {
  const lignes = await avecReponsesRdv(await avecPrevisites(await preavisEnCours({ tests: { visiteur: o.visiteurId } })));
  return {
    ...lignes,
    preavisTest: { administrateur: o.administrateur, disponible: o.administrateur && await testDisponible() },
    minutesRdv: await minutesRdvAutorisees(), plageRdv: await plageRdvAutorisee(), dureesRdv: await dureesRdvReglees(),
  };
}

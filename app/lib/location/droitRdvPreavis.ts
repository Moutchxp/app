import 'server-only';
import { exigerLocation } from './garde';
import { estObservateur } from '../mon-espace/compteRepo';

/**
 * ══ 🔴🔴 Arno (06/12/2026) — QUI PEUT MODIFIER UN RENDEZ-VOUS DE PRÉAVIS (pré-visite, état des lieux de sortie) ══════════════════════════════════
 * « Seuls les utilisateurs qui peuvent modifier ce rendez-vous peuvent relancer ; contrôle CÔTÉ SERVEUR. Pour les autres, l'enveloppe n'apparaît
 * pas. » La règle est celle des gestes existants du rendez-vous (« Modifier le RDV », « Réaffecter », « Confier à quelqu'un d'autre ») :
 *   · le droit « Location », relu EN BASE (un administrateur l'a toujours) — un compte qui n'a que la Gestion voit les préavis sans pouvoir y écrire ;
 *   · jamais un compte en LECTURE SEULE (statut « observateur ») : le proxy lui refuse déjà toute écriture ; ici la même règle décide aussi de ce
 *     que la LECTURE lui rend (aucune enveloppe).
 * UNE fonction pour les deux côtés : ce que la liste rend (l'enveloppe) et ce que la route accepte (la relance) ne peuvent pas diverger.
 * Une panne de la base lève (jamais un « oui » par défaut).
 */
export async function peutModifierRdvPreavis(request: Request): Promise<boolean> {
  const garde = await exigerLocation(request);
  if ('refus' in garde || garde.auteurId === null) return false;
  return !(await estObservateur(garde.auteurId));
}

export const MOTIF_RELANCE_SANS_DROIT = 'Relancer une invitation est réservé aux comptes qui peuvent modifier ce rendez-vous (droit « Location »).';

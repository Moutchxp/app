/**
 * ══ 🔴🔴 LE RYTHME DES DOSSIERS ANNEXES DE LA RELÈVE CONTINUE (décision d'Arno, 04/12/2026). PUR. ═════════════════════════════════════════════════════════════
 * Mesuré sur svav-prod (nuit du 04/12) : chaque tour ouvrait TROIS connexions IMAP — le libellé de gestion, le spam, la corbeille — soit ~140 par heure, et
 * Gmail finissait par refuser (« Command failed »), la relève s'arrêtant ~46 min par heure. Décision : la boîte de gestion reste relevée à CHAQUE passe ; le
 * spam et la corbeille ne sont relus qu'UNE PASSE RÉUSSIE SUR `ANNEXES_TOUTES_LES_N_PASSES` (~10 min à une passe par minute).
 *   · AUCUN MAIL MANQUÉ : la lecture du spam (33 jours) et de la corbeille ne dépend pas de la dernière passe — un mail arrivé entre deux lectures est capturé
 *     à la lecture suivante de ce dossier, exactement comme aujourd'hui (avec au plus ~10 min de délai) ;
 *   · une passe qui ÉCHOUE ne compte pas : si la lecture des annexes était due, elle est retentée à la passe suivante ;
 *   · le premier tour après un démarrage les lit (rien n'est retardé par un redémarrage) ;
 *   · la réconciliation de la corbeille et des étoiles passe par l'API Gmail (pas d'IMAP) : elle reste à chaque passe.
 * Le bouton « Relever maintenant » et le CLI lisent toujours les trois dossiers.
 *
 * (07/12/2026) Ce rythme n'a PAS suffi : Gmail refusait toujours les ouvertures de session (« Account exceeded command or bandwidth limits »), à une
 * par passe. La relève continue GARDE désormais une seule connexion (`sessionImap.ts`) ; le spam et la corbeille y passent aussi. Le rythme d'une passe
 * sur dix est conservé tel quel (décision d'Arno du 04/12) ; le compte des connexions ci-dessous décrit une relève qui ouvre une session par dossier lu
 * — le bouton et le CLI.
 */

/** Le spam et la corbeille : relus une passe réussie sur N. */
export const ANNEXES_TOUTES_LES_N_PASSES = 10;

/** Connexions IMAP ouvertes par une passe : la boîte de gestion, puis — si elles sont lues — le spam et la corbeille. */
export const CONNEXIONS_BOITE = 1;
export const CONNEXIONS_ANNEXES = 2;

/** Ce que la boucle retient : le nombre de passes réussies sans les annexes depuis leur dernière lecture ; `null` : jamais lues depuis le démarrage. */
export type CompteurAnnexes = number | null;

/** Les annexes sont-elles à lire à cette passe ? PUR. */
export function annexesDues(compteur: CompteurAnnexes, n = ANNEXES_TOUTES_LES_N_PASSES): boolean {
  return compteur === null || compteur >= n - 1;
}

/** Le compteur après une passe. Réussie avec les annexes : 0 ; réussie sans : +1 ; échouée ou non faite : inchangé (la lecture due est retentée). PUR. */
export function compteurApres(compteur: CompteurAnnexes, resultat: 'ok' | 'erreur' | 'occupe' | 'inactif', avecAnnexes: boolean): CompteurAnnexes {
  if (resultat !== 'ok') return compteur;
  return avecAnnexes ? 0 : (compteur ?? 0) + 1;
}

/**
 * Le nombre de connexions IMAP par heure, pour une passe toutes les `intervalleS` + `dureeS` secondes. `n = 1` : l'ancien régime (les trois dossiers à
 * chaque passe). PUR.
 */
export function connexionsParHeure(intervalleS: number, dureeS: number, n = ANNEXES_TOUTES_LES_N_PASSES): number {
  const passes = 3600 / (intervalleS + dureeS);
  return passes * (CONNEXIONS_BOITE + CONNEXIONS_ANNEXES / n);
}

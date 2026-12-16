/**
 * ══ 🔴🔴 (Arno, 16/12/2026) LE CHIEN DE GARDE DE LA RELÈVE CONTINUE — module PUR (aucun import) ═══════════════════════════════════════════════════════
 *
 * « Chien de garde : si aucune passe réussie depuis 6 min le jour, le service se relance de lui-même (journalisé) ; si ça échoue encore, alerte. »
 *
 * CE QU'IL GARDE : le jour (7h00-21h30), la relève réessaie au plus toutes les 5 min (`releveContinue.ts`). Six minutes sans passe réussie, c'est donc
 * au moins deux tentatives échouées d'affilée — ou une passe qui ne finit pas (connexion muette, commande qui ne répond plus). Dans les deux cas, le
 * service se relance : il sort proprement (la passe en cours a 15 s pour finir, puis sortie forcée), et systemd le redémarre (Restart=always) avec une
 * connexion neuve. La ligne du journal dit depuis combien de temps et pourquoi. Si ça échoue encore, la surveillance (10 min le jour) alerte avec la
 * cause — et une sortie forcée déclenche en plus l'alerte « échec de l'unité » (OnFailure).
 *
 * LA NUIT (rythme de nuit, 562) : une relève toutes les 30 min, le chien dort — une nuit calme n'est pas une panne. Le repère, à défaut de passe réussie
 * depuis le démarrage, est le démarrage lui-même : un service qui ne réussit aucune passe depuis 6 min se relance aussi.
 */
export const CHIEN_DE_GARDE_MINUTES = 6;
/** Entre deux regards du chien, en secondes. */
export const CHIEN_DE_GARDE_PAS_S = 30;
/** Le temps laissé à la passe en cours pour finir après « arrêt », avant la sortie forcée (code 3), en secondes. */
export const CHIEN_DE_GARDE_GRACE_S = 15;

export type DecisionChien = { relancer: false } | { relancer: true; depuisMinutes: number; motif: string };

export function decisionChienDeGarde(e: {
  derniereReussiteLe: Date | null;
  demarreLe: Date;
  maintenant: Date;
  deNuit: boolean;
  limiteMinutes?: number;
}): DecisionChien {
  if (e.deNuit) return { relancer: false };
  const limite = e.limiteMinutes ?? CHIEN_DE_GARDE_MINUTES;
  const repere = e.derniereReussiteLe ?? e.demarreLe;
  const minutes = (e.maintenant.getTime() - repere.getTime()) / 60_000;
  if (!(minutes >= limite)) return { relancer: false };
  const depuis = Math.floor(minutes);
  return {
    relancer: true,
    depuisMinutes: depuis,
    motif: `chien de garde : aucune passe réussie depuis ${depuis} min (${e.derniereReussiteLe === null ? 'aucune depuis le démarrage' : 'la dernière à '
      + e.derniereReussiteLe.toISOString()}) — le jour, la limite est de ${limite} min : le service se relance`,
  };
}

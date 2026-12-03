/**
 * ══ 🔴🔴 UN MAIL DE SUIVI EST TOUJOURS RATTACHÉ AU BIEN DE SA LIGNE (Arno, 03/12/2026) — MODULE PUR. ══════════════════════════════════════════════════
 * « Un locataire (actuel ou ancien) est toujours rattaché au bien qu'il occupe ou a occupé ; un propriétaire, à son bien. Donc TOUT mail d'un échange de
 * suivi — envoyé depuis un suivi (modèle, relance automatique, réponse, transfert, « Envoyer un mail ») ou reçu en réponse dans ce fil — est OBLIGATOIREMENT
 * rattaché au bien de la ligne […] Garde-fou côté serveur : un envoi depuis un suivi sans bien déterminable est refusé avec un message clair, plutôt que
 * d'enregistrer un mail orphelin. »
 *
 * 🔴 POURQUOI LA CLÉ : le bien voyage avec l'envoi sous sa clé WIPPIMMO (`gestion_envoi_cible` / l'intention de classement), puis devient le rattachement
 * confirmé du mail à sa capture. Une cible « lot » SANS clé est écartée en silence par `biensDesCibles` : le mail partirait sans bien. On refuse donc AVANT.
 * ⚠️ AUCUN IMPORT.
 */
export const MOTIF_SANS_BIEN = 'Le bien de cette ligne est introuvable : le mail n’est pas envoyé (un mail de suivi est toujours rattaché au bien de sa ligne). Votre brouillon est conservé.';

/** Le refus (motif) d'un envoi de suivi dont les cibles n'ont pas de bien identifié par sa clé, ou `null`. PUR. */
export function refusCiblesSansBien(cibles: readonly { sorte: string; cle?: string | null }[] | null | undefined): string | null {
  const biens = (cibles ?? []).filter((c) => c.sorte === 'lot');
  return biens.length > 0 && biens.every((c) => (c.cle ?? '').trim() !== '') ? null : MOTIF_SANS_BIEN;
}

/** Pour les envois automatiques : lève (l'échec est journalisé par le passage, rien n'est mis en file) si un bien manque ; sinon rend les cibles. PUR. */
export function exigerBienDuSuivi<T extends { sorte: string; cle?: string | null }>(cibles: readonly T[]): T[] {
  const m = refusCiblesSansBien(cibles);
  if (m !== null) throw new Error(MOTIF_SANS_BIEN);
  return [...cibles];
}

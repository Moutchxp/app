'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';

/**
 * ══ 🔴🔴 LE RETOUR DISCRET D'UNE VALIDATION (Arno, 15/12/2026, 23h52) ══════════════════════════════════════════════════════════════════════════════
 * « À chaque fois que je valide une information dans les infos envoyées par un propriétaire, je vois apparaître une modale de validation, c'est pénible. »
 * Après « Valider », « Refuser », « Tout valider » (écran Compléments, dernière ligne du bloc « Caractéristiques » de la fiche) : PLUS de fenêtre
 * « ✓ Modification enregistrée / Fermer » — la requête dit à l'hôte des confirmations « je confirme moi-même » (`ENTETE_CONFIRMATION`), et l'écran pose
 * « ✓ Enregistré » près de la ligne, qui disparaît seul, et l'annonce aux lecteurs d'écran (une zone `role="status"`, toujours présente). Un échec reste
 * DIT par l'écran (son message rouge, `role="alert"`) : jamais de silence.
 */

/** Combien de temps « ✓ Enregistré » reste affiché. */
export const DUREE_RETOUR_MS = 4000;
export const MOT_ENREGISTRE = '✓ Enregistré';
/** Les en-têtes d'une écriture que l'écran confirme lui-même (aucune fenêtre de l'hôte, ni de succès ni d'échec : l'écran dit l'un et l'autre). */
export const ENTETES_CONFIRMATION_PROPRE: Readonly<Record<string, string>> = { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' };

export interface RetourEnregistre { cle: string; n: number }

/** Le retour discret : `signaler(cle, phrase)` pose « ✓ Enregistré » sur `cle` (une rubrique, ou « tout ») et annonce `phrase` ; il s'efface seul. */
export function useRetourEnregistre(duree = DUREE_RETOUR_MS): { retour: RetourEnregistre | null; annonce: string; signaler: (cle: string, phrase: string) => void } {
  const [retour, setRetour] = useState<RetourEnregistre | null>(null);
  const [annonce, setAnnonce] = useState('');
  const n = useRef(0);
  useEffect(() => {
    if (retour === null) return;
    const t = setTimeout(() => setRetour(null), duree);
    return () => clearTimeout(t);
  }, [retour, duree]);
  const signaler = useCallback((cle: string, phrase: string) => { n.current += 1; setRetour({ cle, n: n.current }); setAnnonce(phrase); }, []);
  return { retour, annonce, signaler };
}

/** « ✓ Enregistré », près de la ligne (masqué aux lecteurs d'écran : l'annonce le dit déjà). */
export function BadgeEnregistre({ cle }: { cle: string }) {
  return <span className="rte-badge" aria-hidden="true" data-retour-enregistre={cle}>{MOT_ENREGISTRE}</span>;
}

/** La zone d'annonce, TOUJOURS présente (une zone qui apparaît avec son texte n'est pas toujours lue). */
export function AnnonceEnregistre({ texte }: { texte: string }) {
  return <p className="sr-only" role="status" aria-live="polite" data-annonce-enregistre>{texte}</p>;
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme seulement. */
export const CSS_RETOUR_ENREGISTRE = `
.rte-badge{display:inline-flex;align-items:center;gap:4px;padding:2px 10px;border-radius:999px;border:1px solid var(--color-svv-green-ink);background:var(--color-svv-green-soft);
  color:var(--color-svv-green-ink);font-size:.8rem;font-weight:800;line-height:1.4;white-space:nowrap;animation:rte-apparition .2s ease}
@keyframes rte-apparition{from{opacity:0;transform:translateY(-2px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.rte-badge{animation:none}}
`;

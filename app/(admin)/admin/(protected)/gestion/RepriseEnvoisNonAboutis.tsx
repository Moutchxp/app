'use client';

import { useEffect } from 'react';
import {
  CHEMIN_SIGNALER_NON_ABOUTI, lireEnvoisEnAttente, oublierEnvoiEnAttente, type EnvoiEnAttente,
} from '../../../../lib/gestion/envoiNonAbouti';
import { LIMITE_REPRISE_MS } from '../../../../lib/gestion/repriseEnvoi';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) CE QUE LE NAVIGATEUR N'A PAS PU DIRE, IL LE DIT AU CHARGEMENT SUIVANT ═══════════════════════════════════════════════
 *
 * « Si l'onglet est fermé pendant l'attente, le brouillon reste marqué « envoi non abouti » en tête de la boîte. » Quand l'onglet se ferme, le
 * composeur envoie le signal par `sendBeacon` — mais si le serveur ne répondait pas, ce signal-là non plus n'est pas arrivé. L'envoi en attente
 * est resté dans `localStorage` (`envoiNonAbouti.ts`) : à l'ouverture suivante de la boîte, ce composant (qui ne rend rien) le signale, et
 * l'oublie dès que le serveur a répondu. Le serveur marque le brouillon et prévient l'administrateur — une fois.
 *
 * ⚠️ UNE ENTRÉE SANS MOTIF ET PLUS JEUNE QUE 10 MINUTES N'EST PAS SIGNALÉE : c'est, le plus souvent, un composeur encore ouvert dans un autre
 * onglet, qui réessaie toujours. Il la signalera lui-même (à la limite, ou à sa fermeture) ; sinon elle sera signalée au chargement suivant.
 */
export function aSignaler(e: EnvoiEnAttente, maintenant: number): boolean {
  if (e.motif !== undefined) return true;
  const depuis = Date.parse(e.depuis);
  return Number.isNaN(depuis) || maintenant - depuis >= LIMITE_REPRISE_MS;
}

export function RepriseEnvoisNonAboutis({ onSignale }: { onSignale?: () => void }) {
  useEffect(() => {
    let annule = false;
    void (async () => {
      let stockage: Storage | null = null;
      try { stockage = window.localStorage; } catch { return; }
      const maintenant = Date.now();
      const liste = lireEnvoisEnAttente(stockage).filter((e) => aSignaler(e, maintenant));
      let signales = 0;
      for (const e of liste) {
        if (annule) return;
        try {
          const res = await fetch(CHEMIN_SIGNALER_NON_ABOUTI, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cle: e.cle, brouillonId: e.brouillonId, motif: e.motif ?? 'onglet_ferme', essais: e.essais, depuis: e.depuis, objet: e.objet }),
          });
          // 2xx (marqué, déjà marqué, parti) ET 422 (signal illisible : on ne le renverra jamais) : l'entrée a fait son temps
          if (res.ok || res.status === 422) { oublierEnvoiEnAttente(stockage, e.cle); if (res.ok) signales += 1; }
        } catch { /* serveur toujours injoignable : au prochain chargement */ }
      }
      if (signales > 0 && !annule) onSignale?.();
    })();
    return () => { annule = true; };
  }, [onSignale]);
  return null;
}

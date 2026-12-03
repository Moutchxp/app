'use client';

import { useEffect, useState } from 'react';
import type { Bibliotheque } from '../../../../lib/suivis/modelesMail';
import type { CleSuiviReglable } from '../../../../lib/suivis/reglagesSuivis';

/**
 * 🔴🔴 (Arno, 03/12/2026) LA BIBLIOTHÈQUE DE MODÈLES D'UN SUIVI, CÔTÉ ÉCRAN : ses modèles modifiés, ajoutés, supprimés (Paramètres › Suivis › « Modèles de mail
 * du suivi »), lue une fois par page et relue quand un modèle change (`EVENEMENT_MODELES`). Tant qu'elle n'est pas lue, ou si la lecture échoue : `null` — les
 * modèles d'origine, exactement comme avant. ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
export const EVENEMENT_MODELES = 'svav-modeles-modifies';
const cache = new Map<string, Promise<Bibliotheque | null>>();
const lire = (c: CleSuiviReglable): Promise<Bibliotheque | null> => {
  if (typeof fetch !== 'function') return Promise.resolve(null);
  let p = cache.get(c);
  if (p === undefined) {
    p = Promise.resolve().then(() => fetch(`/api/admin/location?bibliothequeSuivi=${c}`, { cache: 'no-store' }))
      .then((r) => r.json() as Promise<{ etat?: string; data?: Bibliotheque }>)
      .then((d) => (d?.etat === 'ok' && d.data !== undefined && Array.isArray(d.data?.modeles) ? d.data : null))
      .catch(() => { cache.delete(c); return null; });
    cache.set(c, p);
  }
  return p;
};
/** Signaler qu'un modèle a changé : chaque écran relit sa bibliothèque. */
export function signalerModelesModifies(): void {
  cache.clear();
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENEMENT_MODELES));
}
export function useBibliotheque(c: CleSuiviReglable): Bibliotheque | null {
  const [b, setB] = useState<Bibliotheque | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const f = (): void => setN((x) => x + 1);
    window.addEventListener(EVENEMENT_MODELES, f);
    return () => window.removeEventListener(EVENEMENT_MODELES, f);
  }, []);
  useEffect(() => { let vivant = true; void lire(c).then((x) => { if (vivant) setB(x); }); return () => { vivant = false; }; }, [c, n]);
  return b;
}

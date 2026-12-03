'use client';

import { useEffect, useState } from 'react';
import { REGLAGES_PAR_DEFAUT, type ReglagesSuivi } from '../../../../lib/suivis/reglagesSuivis';

/**
 * 🔴🔴 (Arno, 03/12/2026) LA PÉRIODICITÉ PROPOSÉE POUR UN NOUVEL ENTRETIEN : le réglage du suivi « Entretiens » (Paramètres › Suivis, carte « Échéances et
 * périodicité »), par type — 12 mois par défaut, la valeur d'avant. Lue une fois par page (lecture légère) ; tant qu'elle n'est pas lue, ou si la lecture
 * échoue : la valeur par défaut. Un entretien déjà enregistré garde la sienne. ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
const DEFAUT = REGLAGES_PAR_DEFAUT.entretiens.periodicites;
let lecture: Promise<Record<string, number>> | null = null;
const lire = (): Promise<Record<string, number>> => {
  if (typeof fetch !== 'function') return Promise.resolve({ ...DEFAUT });
  lecture ??= Promise.resolve().then(() => fetch('/api/admin/location?reglagesSuivi=entretiens&leger=1', { cache: 'no-store' }))
    .then((r) => r.json() as Promise<{ etat?: string; data?: { reglages?: ReglagesSuivi } }>)
    .then((d) => ({ ...DEFAUT, ...(d?.etat === 'ok' ? d.data?.reglages?.periodicites ?? {} : {}) }))
    .catch(() => { lecture = null; return { ...DEFAUT }; });
  return lecture;
};
export function usePeriodicitesParDefaut(): Record<string, number> {
  const [p, setP] = useState<Record<string, number>>(DEFAUT);
  useEffect(() => { let vivant = true; void lire().then((x) => { if (vivant) setP(x); }); return () => { vivant = false; }; }, []);
  return p;
}

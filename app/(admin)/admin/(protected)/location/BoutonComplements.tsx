'use client';

import { useEffect, useState } from 'react';
import { API_COMPLEMENT } from './complementFormulaire';
import { CSS_BOUTON_VINGT_POURCENT } from './BoutonVingtPourcent';

/**
 * 🔴🔴 Arno (05/12/2026) — le raccourci « Compléments propriétaires » de la ligne de l'accueil Location (même style que « Entretiens », « Taxe
 * foncière »…) : il ouvre le suivi, porte le nombre de lignes À TRAITER (en attente + retour partiel + valeurs proposées à valider, sans doublon), et
 * ne s'affiche PAS quand il n'y a rien à traiter (le suivi reste accessible par « Outils de suivi »).
 */
export const TITRE_COMPLEMENTS = 'Compléments propriétaires';
export const detailPastilleComplements = (n: number): string => `${n} demande${n > 1 ? 's' : ''} à traiter : en attente, retour partiel ou information à valider`;
export const detailNouvellesReponses = (n: number): string => `${n} nouvelle${n > 1 ? 's' : ''} réponse${n > 1 ? 's' : ''} du propriétaire, pas encore ouverte${n > 1 ? 's' : ''}`;

/** 🔴🔴 (Arno, 05/12/2026) la pastille : `nouvelles` (ROUGE) prime ; sinon `aTraiter` (GRISE) ; rien à traiter : pas de raccourci. */
export function usePastilleComplements(): { aTraiter: number; nouvelles: number } {
  const [n, setN] = useState({ aTraiter: 0, nouvelles: 0 });
  useEffect(() => {
    let vivant = true;
    fetch(`${API_COMPLEMENT}?pastille=1`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: { aTraiter?: unknown; nouvelles?: unknown } }>)
      .then((d) => {
        if (!vivant || d.etat !== 'ok' || typeof d.data?.aTraiter !== 'number') return;
        setN({ aTraiter: Math.max(0, d.data.aTraiter), nouvelles: typeof d.data.nouvelles === 'number' ? Math.max(0, d.data.nouvelles) : 0 });
      })
      .catch(() => { /* sans raccourci */ });
    return () => { vivant = false; };
  }, []);
  return n;
}
/** Le nombre « à traiter » (compatibilité : la pastille d'avant). */
export function useATraiterComplements(): number {
  return usePastilleComplements().aTraiter;
}

export function BoutonComplements() {
  const { aTraiter, nouvelles } = usePastilleComplements();
  if (aTraiter === 0 && nouvelles === 0) return null;
  const rouge = nouvelles > 0;
  const detail = rouge ? detailNouvellesReponses(nouvelles) : detailPastilleComplements(aTraiter);
  return (
    <a className="svv-btn svv-btn-outline gst-btn bvp" href={rouge ? '/admin/location/complements?nouvelle=1' : '/admin/location/complements'} data-bouton-complements
      title={rouge ? 'Ouvrir la première nouvelle réponse' : 'Ouvrir le suivi « Compléments propriétaires »'} aria-label={`${TITRE_COMPLEMENTS} — ${detail}`}>
      <span>{TITRE_COMPLEMENTS}</span>
      <span className="bvp-plein" aria-hidden="true">⤢</span>
      <span className={`bvp-pastille${rouge ? '' : ' bvp-pastille--grise'}`} data-pastille-complements={rouge ? nouvelles : aTraiter} data-pastille-ton={rouge ? 'rouge' : 'gris'}
        aria-hidden="true" title={detail}>{rouge ? nouvelles : aTraiter}</span>
      <style>{`${CSS_BOUTON_VINGT_POURCENT}.bvp-pastille.bvp-pastille--grise{background:var(--color-svv-muted);color:var(--color-svv-surface)}`}</style>
    </a>
  );
}

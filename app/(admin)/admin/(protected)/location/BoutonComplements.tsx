'use client';

import { useEffect, useState } from 'react';
import { API_COMPLEMENT } from './complementFormulaire';

/**
 * 🔴🔴 Arno (05/12/2026) — le raccourci « Compléments propriétaires » de la ligne de l'accueil Location (même style que « Entretiens », « Taxe
 * foncière »…) : il ouvre le suivi, porte le nombre de lignes À TRAITER (en attente + retour partiel + valeurs proposées à valider, sans doublon), et
 * ne s'affiche PAS quand il n'y a rien à traiter (le suivi reste accessible par « Outils de suivi »).
 */
export const TITRE_COMPLEMENTS = 'Compléments propriétaires';
export const detailPastilleComplements = (n: number): string => `${n} demande${n > 1 ? 's' : ''} à traiter : en attente, retour partiel ou valeur proposée à valider`;

export function useATraiterComplements(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    let vivant = true;
    fetch(`${API_COMPLEMENT}?pastille=1`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: { aTraiter?: unknown } }>)
      .then((d) => { if (vivant && d.etat === 'ok' && typeof d.data?.aTraiter === 'number') setN(Math.max(0, d.data.aTraiter)); })
      .catch(() => { /* sans raccourci */ });
    return () => { vivant = false; };
  }, []);
  return n;
}

export function BoutonComplements() {
  const n = useATraiterComplements();
  if (n === 0) return null;
  return (
    <a className="svv-btn svv-btn-outline gst-btn bvp" href="/admin/location/complements" data-bouton-complements
      title="Ouvrir le suivi « Compléments propriétaires »" aria-label={`${TITRE_COMPLEMENTS} — ${detailPastilleComplements(n)}`}>
      <span>{TITRE_COMPLEMENTS}</span>
      <span className="bvp-plein" aria-hidden="true">⤢</span>
      <span className="bvp-pastille" data-pastille-complements={n} aria-hidden="true" title={detailPastilleComplements(n)}>{n}</span>
    </a>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { PastilleInactive, useModuleActif, useModuleInactif } from './InterrupteurModule';
import { detailAPreparer, pastilleVingt, TITRE_VINGT_POURCENT } from '../../../../lib/location/vingtPourcent';
import { useRaccourcisInitiaux } from './RaccourcisInitiaux';

/**
 * 🔴 Arno (23/11/2026) — sur la ligne du titre « Location » de l'accueil, aligné à droite : le petit bouton qui ouvre « 20 % à restituer » en
 * pleine page. Pastille ROUGE avec le nombre de copropriétés à qui il manque la dernière AGO et/ou la date d'arrêté des comptes, parmi celles
 * d'au moins un locataire en attente des 20 % ; AUCUNE pastille à 0 (ni pendant la lecture, ni si elle échoue). Rien d'autre ne bouge sur l'accueil.
 * 🔴 Arno (24/11/2026) — une SECONDE pastille, ROUGE VIF, à gauche : le nombre de locataires en « Urgence » ; la première est gardée telle quelle.
 * 🔴🔴 Arno (25/11/2026) — « faire une seule capsule rouge qui cumule le nombre d'alertes » : UNE pastille rouge vif, en haut à droite, total =
 * locataires en urgence + copropriétés à compléter (masquée à 0) ; le détail au survol et dans le nom accessible du bouton (`pastilleVingt`).
 * 🔴🔴 Arno (25/11/2026) — le bouton ROUGE si au moins un locataire en « Alerte restitution en retard », sinon ORANGE si au moins un en « Urgence »,
 * sinon sa couleur d'origine ; la pastille ajoute les locataires en retard.
 * 🔴🔴 DÉCISION D'ARNO (26/11/2026) — le 3e terme (`copros`) = les LOCATAIRES du bloc « Dates / copropriétés manquantes » (`nombreSansDate`), et non
 * plus les copropriétés : la pastille = Alerte + Urgence + Dates / copropriétés manquantes, en locataires, sans doublon.
 */
export function usePastillesVingt(api: string = '/api/admin/location'): { copros: number; urgences: number; retards: number; aPreparer: number } {
  // 🔴 (Arno, 05/12/2026, audit de la lenteur) les compteurs du premier rendu serveur (accueil Location) : aucune lecture de plus ; sinon, la route légère
  const initial = useRaccourcisInitiaux()?.vingt ?? null;
  const [n, setN] = useState(initial ?? { copros: 0, urgences: 0, retards: 0, aPreparer: 0 });
  useEffect(() => {
    if (initial !== null) return;
    let vivant = true;
    fetch(`${api}?pastillesVingt=1`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: { copros?: unknown; urgences?: unknown; retards?: unknown; aPreparer?: unknown } }>)
      .then((d) => {
        const v = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, x) : 0);
        if (vivant && d.etat === 'ok' && d.data) setN({ copros: v(d.data.copros), urgences: v(d.data.urgences), retards: v(d.data.retards), aPreparer: v(d.data.aPreparer) });
      })
      .catch(() => { /* sans pastille */ });
    return () => { vivant = false; };
  }, [api, initial]);
  return n;
}
/**
 * 🔴🔴 Arno (05/12/2026) — `seulementActif` (la ligne de raccourcis de l'accueil Location) : le raccourci ne s'affiche que s'il y a au moins une
 * ligne À TRAITER — locataires en retard, en urgence, sans date d'AGO (la pastille rouge) + copropriétés « à préparer » (la pastille verte).
 * Le compte est celui du suivi, même INACTIF (la pastille grise à croix garde alors son comportement). Avant la lecture : rien.
 */
export function aTraiterVingt(n: { copros: number; urgences: number; retards: number; aPreparer: number }): number {
  return pastilleVingt(n).total + n.aPreparer;
}
export function BoutonVingtPourcent({ seulementActif = false }: { seulementActif?: boolean } = {}) {
  const n = usePastillesVingt();
  // 🔴🔴 (Arno, 02/12/2026, 10h34) module INACTIF : la pastille grise à croix à la place des pastilles, plus de coloration d'alerte
  const inactif = useModuleInactif('vingt_pourcent');
  const p0 = pastilleVingt(n);
  const p = inactif ? { ...p0, total: 0, niveau: null } : p0;
  // 🔴 (Arno, 25/11/2026) la pastille VERTE, en haut à gauche : « AGO passée » + « AGO < 1 mois – À préparer » ; masquée à 0
  const v = inactif ? 0 : n.aPreparer;
  // 🔴🔴 (Arno, 05/12/2026) l'accueil : seulement un suivi « Actif » ET avec au moins une ligne à traiter (un suivi inactif : « Outils de suivi »)
  const actif = useModuleActif('vingt_pourcent');
  if (seulementActif && (actif !== true || aTraiterVingt(n) === 0)) return null;
  const nomAccessible = [TITRE_VINGT_POURCENT, ...(p.total > 0 ? [p.detail] : []), ...(v > 0 ? [detailAPreparer(v)] : [])];
  return (
    <a className={`svv-btn svv-btn-outline gst-btn bvp${p.niveau !== null ? ` bvp--${p.niveau}` : ''}${p.niveau === 'rouge' ? ' trame-alerte' : ''}`} href="/admin/location/vingt-pourcent" data-bouton-vingt-pourcent
      data-vgp-niveau={p.niveau ?? 'origine'}
      title="Ouvrir « 20 % à restituer » en pleine page"
      aria-label={inactif ? `${TITRE_VINGT_POURCENT} — suivi inactif` : nomAccessible.length > 1 ? `${nomAccessible[0]} — ${nomAccessible.slice(1).join(' · ')}` : TITRE_VINGT_POURCENT}>
      <span>{TITRE_VINGT_POURCENT}</span>
      <span className="bvp-plein" aria-hidden="true">⤢</span>
      {inactif && <PastilleInactive module="vingt_pourcent" />}
      {p.total > 0 && <span className="bvp-pastille" data-pastille-vingt-total={p.total} aria-hidden="true" title={p.detail}>{p.total}</span>}
      {v > 0 && <span className="bvp-pastille bvp-pastille--vert" data-pastille-vingt-preparer={v} aria-hidden="true" title={detailAPreparer(v)}>{v}</span>}
      <style>{CSS_BOUTON_VINGT_POURCENT}</style>
    </a>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme ; cible de 44 px.
 * 🔴 (05/12/2026) le style COMMUN des raccourcis : chaque raccourci l'injecte lui-même (un « 20 % » inactif, donc absent, ne le porte plus pour les autres). */
export const CSS_BOUTON_VINGT_POURCENT = `
.bvp{position:relative;display:inline-flex;align-items:center;gap:6px;min-height:44px;width:auto;padding:6px 12px;font-size:.88rem;text-decoration:none;white-space:nowrap}
.bvp-plein{font-size:1rem;line-height:1}
.bvp-pastille.bvp-pastille--vert{right:auto;left:-8px;background:var(--color-svv-green-ink)}
.bvp.bvp--orange{background:var(--color-svv-orange-soft);border-color:var(--color-svv-urgence-orange);color:var(--color-svv-orange)}
.bvp-pastille{position:absolute;top:-8px;right:-8px;display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 6px;border-radius:999px;background:var(--color-svv-rouge-vif);color:var(--color-svv-surface);font-size:.75rem;font-weight:800;border:2px solid var(--color-svv-surface);cursor:help}
`;

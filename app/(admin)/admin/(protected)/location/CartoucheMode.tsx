'use client';

import { cartoucheMode, type EtatAutomatisation } from '../../../../lib/suivis/modeAutomatisation';
import type { CleSuiviReglable } from '../../../../lib/suivis/reglagesSuivis';
import { useModulesSuivis } from './InterrupteurModule';

/**
 * ══ 🔴🔴 LE CARTOUCHE DU MODE D'AUTOMATISATION (Arno, 04/12/2026) ═══════════════════════════════════════════════════════════════════════════════════════════
 * « Manuel » / « Semi-auto — premier mail auto » / « Semi-auto — relances auto » / « Automatique » ; un suivi inactif : « Manuel — suivi inactif ». Calculé par
 * `cartoucheMode` (la seule source), affiché en tête de la page du suivi dans Paramètres Location › Suivis, à côté de l'interrupteur « Actif / Inactif » de
 * l'écran du suivi, et sur le bouton du suivi dans la tuile Location ; l'info-bulle explique le mode. ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
export function CartoucheMode({ etat, suiviActif, compact = false }: { etat: EtatAutomatisation; suiviActif: boolean; compact?: boolean }) {
  const c = cartoucheMode(etat, suiviActif);
  return (<>
    <style>{CSS_CARTOUCHE_MODE}</style>
    <span className={`cmo cmo--${c.teinte}${compact ? ' cmo--compact' : ''}`} title={c.infobulle} aria-label={`Mode d’automatisation : ${c.texte}. ${c.infobulle}`}
      data-mode-auto={c.mode} data-mode-teinte={c.teinte}>
      <span className="cmo-point" aria-hidden="true" />
      <span className="cmo-texte">{c.texte}</span>
    </span>
  </>);
}

/** Le cartouche d'un suivi, d'après l'état partagé des modules (relu à chaque bascule) ; rien tant qu'il n'est pas lu. */
export function CartoucheModeSuivi({ suivi, compact = false }: { suivi: CleSuiviReglable; compact?: boolean }) {
  const e = useModulesSuivis();
  const etat = e.lu ? e.data.automatisation?.[suivi] : undefined;
  if (etat === undefined) return null;
  return <CartoucheMode etat={etat} suiviActif={e.lu && e.data.modules[suivi]?.actif !== false} compact={compact} />;
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme ; le texte en encre du theme sur une teinte legere (AA en Clair et en Sombre). */
export const CSS_CARTOUCHE_MODE = `
.cmo{display:inline-flex;align-items:center;gap:6px;min-height:28px;padding:3px 10px;border-radius:999px;border:1.5px solid;font-size:.85rem;font-weight:800;line-height:1.2;color:var(--color-svv-ink);white-space:normal;cursor:help}
.cmo-point{flex:0 0 auto;width:9px;height:9px;border-radius:50%}
.cmo--manuel{border-color:var(--color-svv-line-strong);background:var(--color-svv-surface-raised)}
.cmo--manuel .cmo-point{background:var(--color-svv-muted)}
.cmo--semi{border-color:var(--color-svv-amber);background:color-mix(in srgb, var(--color-svv-amber) 16%, var(--color-svv-surface))}
.cmo--semi .cmo-point{background:var(--color-svv-amber)}
.cmo--automatique{border-color:var(--color-svv-green-ink);background:color-mix(in srgb, var(--color-svv-green) 16%, var(--color-svv-surface))}
.cmo--automatique .cmo-point{background:var(--color-svv-green-ink)}
.cmo--inactif{border-color:var(--color-svv-red);border-style:dashed;background:color-mix(in srgb, var(--color-svv-red) 10%, var(--color-svv-surface))}
.cmo--inactif .cmo-point{background:var(--color-svv-red)}
.cmo--compact{min-height:22px;padding:1px 8px;font-size:.74rem;font-weight:700}
/* sur le bouton d un suivi (tuile Location) : le cartouche SOUS le titre, sans elargir la rangee des boutons */
.bvp:has(> .cmo--compact){display:inline-grid;grid-template-columns:auto auto;align-items:center;justify-content:center;column-gap:6px;row-gap:3px}
.bvp > .cmo--compact{grid-column:1/-1;justify-self:center}
`;

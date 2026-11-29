'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { FicheSyndicLocationVue } from './EcransLocation';

/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 16h49, point 3) LA FICHE D'UN SYNDIC, EN FENÊTRE AU CENTRE DE L'ÉCRAN ════════════════════════════════════════════════════════
 * « le nom devient un lien qui ouvre la fiche du syndic en fenêtre au centre de l'écran (même fenêtre que la Location). La fermer revient exactement à
 * l'écran d'origine, sans perte de saisie en cours (formulaire Nouveau bien intact), même position (règle de eac573f7). » La fiche de la Location
 * (`FicheSyndicLocationVue`, la même), sans son lien « ← Location » ; la page d'origine reste montée dessous (rien n'est rechargé, rien n'est perdu) et le
 * défilement est rendu tel quel à la fermeture. « × », Échap ou un clic sur le voile ferment.
 */
export function FenetreFicheSyndic({ id, peutModifier = false, onFerme }: { id: number; peutModifier?: boolean; onFerme: () => void }) {
  const defilement = useRef(typeof window === 'undefined' ? 0 : window.scrollY);
  // la page d'origine retrouve SON défilement à la fermeture
  useEffect(() => { const y = defilement.current; return () => { window.scrollTo(0, y); }; }, []);
  useEffect(() => {
    // Échap ferme la fiche (pas quand une autre fenêtre est ouverte par-dessus : elle se ferme d'abord)
    const touche = (e: KeyboardEvent): void => { if (e.key === 'Escape' && document.querySelectorAll('[role="dialog"], [role="alertdialog"]').length <= 1) onFerme(); };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [onFerme]);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="ffs-voile" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onFerme(); }} data-fenetre-fiche-syndic>
      <style>{CSS_FENETRE_FICHE_SYNDIC}</style>
      <div className="ffs" role="dialog" aria-modal="true" aria-label="Fiche du syndic">
        <button type="button" className="ffs-fermer" onClick={onFerme} aria-label="Fermer la fiche du syndic" data-ffs-fermer>×</button>
        <div className="ffs-corps"><FicheSyndicLocationVue id={id} peutModifier={peutModifier} enFenetre /></div>
      </div>
    </div>,
    document.querySelector('.svv-adm-root') ?? document.body,
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Au centre, 90 % de la hauteur, defilement interne ; plein ecran sur telephone. */
export const CSS_FENETRE_FICHE_SYNDIC = `
.ffs-voile{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:16px;background:color-mix(in srgb, var(--color-svv-ink) 45%, transparent)}
.ffs{position:relative;width:min(60rem,100%);max-height:90vh;display:flex;flex-direction:column;border-radius:14px;background:var(--color-svv-surface);
  color:var(--color-svv-ink);box-shadow:0 12px 40px color-mix(in srgb, var(--color-svv-ink) 30%, transparent);overflow:hidden}
.ffs-corps{overflow-y:auto;padding:16px 18px 18px}
.ffs-fermer{position:absolute;top:8px;right:8px;z-index:1;width:44px;height:44px;border-radius:999px;border:1px solid var(--color-svv-line-strong);background:var(--color-svv-surface);
  color:var(--color-svv-ink);font-size:1.4rem;line-height:1;cursor:pointer}
@media (max-width: 600px){.ffs-voile{padding:0}.ffs{max-height:100vh;height:100%;border-radius:0}}
`;

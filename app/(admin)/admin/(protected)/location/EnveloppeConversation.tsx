'use client';

import { COULEURS_ENVELOPPE, infobulleEnveloppe, type EtatEnveloppe } from '../../../../lib/location/enveloppeConversation';

/**
 * ══ 🔴🔴 L'ENVELOPPE DE CONVERSATION D'UNE LIGNE DE SUIVI (Arno, 03/12/2026) ═════════════════════════════════════════════════════════════════════════
 * Juste à GAUCHE de « Fiche du bien » (au 20 % : de « Fiche copropriété »), seulement si la ligne a une conversation ; sinon sa place reste vide (rien ne se
 * décale). Les traits à la couleur de la conversation (rouge : envoyés sans réponse ; orange : une réponse ; vert : une réponse avec une vraie pièce jointe),
 * le nombre d'échanges, l'info-bulle en français simple. EXACTEMENT les classes des boutons voisins (`svv-btn svv-btn-outline gst-btn vgp-restituer`) : même
 * hauteur, même arrondi, même alignement. Au clic : la conversation de la ligne, dans sa vue de lecture (en Location : lecture seule). ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
export const CLASSES_BOUTON_LIGNE = 'svv-btn svv-btn-outline gst-btn vgp-restituer';

export function EnveloppeLigne({ e, onOuvrir, repere }: { e: EtatEnveloppe | null | undefined; onOuvrir: () => void; repere: string }) {
  if (e == null) return <span className="env-place" aria-hidden="true" data-enveloppe-absente={repere} />;
  const texte = infobulleEnveloppe(e);
  return (
    <button type="button" className={`${CLASSES_BOUTON_LIGNE} env-ligne`} title={texte} aria-label={`Conversation : ${texte}`}
      onClick={(ev) => { ev.stopPropagation(); onOuvrir(); }} data-enveloppe={e.couleur} data-enveloppe-ligne={repere} data-enveloppe-nombre={e.nombre}
      style={{ ['--env-trait' as string]: COULEURS_ENVELOPPE[e.couleur] }}>
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" className="env-icone">
        <rect x="2.75" y="5.25" width="18.5" height="13.5" rx="2" fill="none" stroke="var(--env-trait)" strokeWidth="2" />
        <path d="M3.5 6.5 12 12.6l8.5-6.1" fill="none" stroke="var(--env-trait)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="env-nombre" data-enveloppe-chiffre>{e.nombre}</span>
    </button>
  );
}

/** Ouvre la vue de lecture de la conversation d'une ligne : la déplie (`deplier`), puis amène ses « Échanges » à l'écran. */
export function allerALaConversation(deplier: () => void, selecteurLigne: string, ouvrirBloc?: () => void): void {
  deplier();
  setTimeout(() => {
    ouvrirBloc?.();
    setTimeout(() => {
      const cible = document.querySelector(`${selecteurLigne} [data-vgp-echanges]`) ?? document.querySelector(selecteurLigne);
      cible?.scrollIntoView?.({ block: 'center', behavior: typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, 80);
  }, 60);
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme. La place vide a la largeur d'une enveloppe : rien ne se décale. */
export const CSS_ENVELOPPE = `
.env-ligne{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:58px;padding-inline:8px !important}
.env-ligne .env-icone{flex:0 0 auto;display:block;width:1lh;height:1lh}
.env-nombre{font-weight:800;color:var(--env-trait);font-variant-numeric:tabular-nums;line-height:inherit}
.env-place{display:inline-block;min-width:58px;flex:0 0 auto}
`;

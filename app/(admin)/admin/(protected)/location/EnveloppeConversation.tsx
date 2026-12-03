'use client';

import { COULEURS_ENVELOPPE, DESSIN_ENVELOPPE, infobulleEnveloppe, type CouleurEnveloppe, type EtatEnveloppe } from '../../../../lib/location/enveloppeConversation';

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
  const c = COULEURS_ENVELOPPE[e.couleur];
  return (
    <button type="button" className={`${CLASSES_BOUTON_LIGNE} env-ligne env-ligne--${e.couleur}`} title={texte} aria-label={`Conversation : ${texte}`}
      onClick={(ev) => { ev.stopPropagation(); onOuvrir(); }} data-enveloppe={e.couleur} data-enveloppe-ligne={repere} data-enveloppe-nombre={e.nombre}
      data-enveloppe-dessin={DESSIN_ENVELOPPE[e.couleur]}
      style={{ ['--env-trait' as string]: c.trait, ['--env-fond' as string]: c.fond, ['--env-bord' as string]: c.bord }}>
      <IconeEnveloppe couleur={e.couleur} />
      <span className="env-nombre" data-enveloppe-chiffre>{e.nombre}</span>
    </button>
  );
}

/** Les trois dessins : FERMÉE (rouge), OUVERTE avec une flèche de réponse (ambre), avec un TROMBONE (vert). Traits seulement, à la couleur de l'état. */
function IconeEnveloppe({ couleur }: { couleur: CouleurEnveloppe }) {
  const t = { fill: 'none', stroke: 'var(--env-trait)', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const d = DESSIN_ENVELOPPE[couleur];
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" className="env-icone" data-dessin={d}>
      {d === 'fermee' && <><rect x="2.5" y="5.5" width="19" height="13" rx="2" {...t} /><path d="M3.3 6.6 12 12.8l8.7-6.2" {...t} /></>}
      {d === 'ouverte_reponse' && <><path d="M2.5 10.5v8a1.5 1.5 0 0 0 1.5 1.5h16a1.5 1.5 0 0 0 1.5-1.5v-8" {...t} /><path d="M2.5 10.5 12 4l9.5 6.5" {...t} />
        <path d="M2.8 11 12 16.5l9.2-5.5" {...t} /><path d="M10.5 9.5 8 11.8l2.5 2.2" {...t} strokeWidth={1.8} /><path d="M8.2 11.8h5.3a2.5 2.5 0 0 1 2.5 2.5" {...t} strokeWidth={1.8} /></>}
      {d === 'trombone' && <><rect x="2.5" y="7.5" width="15" height="11" rx="1.6" {...t} /><path d="M3.2 8.6 10 13.3l6.8-4.7" {...t} />
        <path d="M19.5 9.5V5.2a2 2 0 0 0-4 0v6a1 1 0 0 0 2 0V6" {...t} strokeWidth={1.7} /></>}
    </svg>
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
.env-ligne{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:58px;padding-inline:8px !important;background:var(--env-fond) !important;border-color:var(--env-bord) !important}
.env-ligne:hover{filter:brightness(.97)}
.env-ligne .env-icone{flex:0 0 auto;display:block;width:1lh;height:1lh}
.env-nombre{font-weight:800;color:var(--env-trait);font-variant-numeric:tabular-nums;line-height:inherit}
.env-place{display:inline-block;min-width:58px;flex:0 0 auto}
`;

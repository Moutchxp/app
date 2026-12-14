'use client';

/**
 * ══ 🔴🔴 LE BOUTON « FAIRE UNE DEMANDE DE COMPLÉMENT PROPRIÉTAIRE » — LE MÊME PARTOUT (Arno, 14/12/2026) ═══════════════════════════════════════════════
 *
 * ARNO : « Il faut que tu m'intègres le bouton [« Faire une demande de complément propriétaire », celui de l'écran Compléments propriétaires] dans les
 * écrans [fiche du bien et Modifier le bien] pour que l'on puisse faire la demande depuis la fiche bien. »
 *
 * UN composant, UNE classe : le bouton principal (`svv-btn svv-btn-primary gst-btn` — fond rouge plein, texte blanc, en clair comme en sombre), le même
 * libellé, `aria-haspopup="dialog"`. L'écran Compléments, la fiche du bien (Gestion et Location) et « Modifier le bien » le rendent tous ; chacun ouvre SA
 * fenêtre (l'écran Compléments : choisir le propriétaire puis le bien ; la fiche et « Modifier le bien » : le sélecteur de CE bien).
 */
export const MOT_FAIRE_DEMANDE_COMPLEMENT = 'Faire une demande de complément propriétaire';
export const CLASSES_FAIRE_DEMANDE = 'svv-btn svv-btn-primary gst-btn';

export function BoutonFaireDemande({ ouvert, onClick, classe, donnees = {} }: {
  ouvert: boolean; onClick: () => void;
  /** une classe de PLACEMENT en plus (jamais de style : il est celui du bouton principal) */
  classe?: string;
  /** les repères `data-*` de l'écran qui le rend */
  donnees?: Readonly<Record<string, string | number>>;
}) {
  return (
    <button type="button" className={`${CLASSES_FAIRE_DEMANDE}${classe !== undefined ? ` ${classe}` : ''}`} aria-haspopup="dialog" aria-expanded={ouvert}
      onClick={onClick} {...donnees}>{MOT_FAIRE_DEMANDE_COMPLEMENT}</button>
  );
}

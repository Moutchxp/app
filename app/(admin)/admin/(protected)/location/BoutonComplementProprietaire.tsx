'use client';

import { useState } from 'react';
import { SelecteurComplement } from './SelecteurComplement';
import { BoutonFaireDemande } from './BoutonFaireDemande';

/**
 * ══ 🔴🔴 « FAIRE UNE DEMANDE DE COMPLÉMENT PROPRIÉTAIRE » SUR LA FICHE DU BIEN (Arno, 14/12/2026) ═════════════════════════════════════════════════════
 *
 * ARNO (matin) : « Il faut ajouter un bouton "Complément propriétaire" dans les fiches bien : chaque fiche bien doit avoir un bouton qui permet de demander
 * spécifiquement pour ce bien les informations qui nous manquent. » ARNO (après-midi) : « Il faut que tu m'intègres le bouton [« Faire une demande de
 * complément propriétaire », celui de l'écran Compléments propriétaires] dans les écrans [fiche du bien et Modifier le bien]. »
 *
 * CE QU'IL Y AVAIT : « Complément propriétaire », un bouton à contour. Désormais LE bouton de l'écran Compléments (`BoutonFaireDemande` : rouge plein,
 * texte blanc, même libellé) — UN seul bouton, à la même place : les actions d'en-tête de la fiche, après « Dossier Drive ↗ » et « + RDV / Tâche ». La
 * fiche est COMMUNE à la Gestion et à la Location (un seul composant, `Annuaire`). Il ouvre le sélecteur pour CE bien (plusieurs propriétaires : on choisit
 * d'abord à qui envoyer). Au téléphone (640 px et moins), il passe en pleine largeur.
 */
export function BoutonComplementProprietaire({ lotId }: { lotId: number }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <style>{CSS_BOUTON_COMPLEMENT_FICHE}</style>
      <BoutonFaireDemande ouvert={ouvert} onClick={() => setOuvert(true)} classe="ann-faire-demande" donnees={{ 'data-complement-fiche': lotId }} />
      {ouvert && <SelecteurComplement lotId={lotId} origine="fiche_bien" onFermer={() => setOuvert(false)} />}
    </>
  );
}

/* AUCUN ACCENT GRAVE DANS CE LITTERAL. Les couleurs de l ecran Complements, en clair ET en sombre : l ecriture y est la couleur de surface
   (.loc-page .svv-btn-primary : blanc en clair, encre foncee sur le rouge clair du theme sombre) ; la fiche n est pas une page .loc-page, d ou
   la regle ici. Le survol reste celui du bouton principal (rouge fonce) : la regle grise des actions d en-tete ne le touche pas.
   Au telephone, pleine largeur (comme sur l ecran Complements). Jetons seulement. */
export const CSS_BOUTON_COMPLEMENT_FICHE = `
.ann-tete-actions .svv-btn.ann-faire-demande{color:var(--color-svv-surface)}
.ann-tete-actions .svv-btn.ann-faire-demande:hover{background:var(--color-svv-red-dark);border-color:var(--color-svv-red-dark)}
@media (max-width:640px){.ann-tete-actions .ann-faire-demande{flex:1 1 100%;width:100%;max-width:100%}}
`;

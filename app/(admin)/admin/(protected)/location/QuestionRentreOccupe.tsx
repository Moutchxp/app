'use client';

import type { ReactNode } from 'react';
import { MENTION_SANS_430, QUESTION_RENTRE_OCCUPE } from '../../../../lib/location/rentreOccupe';

/**
 * ══ 🔴🔴 « LE BIEN EST-IL LOUÉ AU MOMENT DE LA PRISE EN GESTION ? » (Arno, 26/10/2026, migration 430) ════════════════════════════════
 * Sous « Statut du bien » de « Nouveau bien » (et dans « Nouveau propriétaire »), pour un bien EN GESTION : Oui / Non, obligatoire
 * (« Reste à renseigner »). Oui : le formulaire « Nouveau locataire » s'ouvrira ensuite pour le locataire en place. Non : rien ne change.
 * 🔴🔴 (Arno, 13/12/2026) « Supprimer le bloc "Date du mandat de gestion" sous "Oui, loué" : il est en doublon, on a déjà la date de signature du
 * mandat de gestion juste au-dessus. Jamais de double saisie ! » La date d'entrée de la gestion dans le suivi est la « Date de signature » du
 * « Mandat de gestion » (obligatoire) ; le texte d'explication est passé sous elle (`LignesMandat`, `EXPLICATION_DATE_MANDAT_OCCUPE`).
 * Sans la migration 430 : la question est montrée, inactive, avec la mention « disponible après la mise à jour ».
 * Cibles de 44 px (les gros boutons de l'écran), rien au seul survol.
 */
export function QuestionRentreOccupe({ valeur, onChoix, disponible, manque }: {
  valeur: boolean | null;
  onChoix: (oui: boolean) => void;
  disponible: boolean;
  manque?: ReactNode;
}) {
  return (
    <fieldset className="loc-rentre-occupe" data-rentre-occupe disabled={!disponible}>
      <legend>{QUESTION_RENTRE_OCCUPE} <span className="loc-oblig">*</span></legend>
      <div className="loc-gros-boutons loc-oui-non" role="group" aria-label={QUESTION_RENTRE_OCCUPE}>
        <button type="button" className="loc-gros-bouton loc-gros-bouton--centre" aria-pressed={valeur === true} data-rentre-occupe-choix="oui"
          onClick={() => onChoix(true)}>{valeur === true ? '✓ Oui, loué' : 'Oui, loué'}</button>
        <button type="button" className="loc-gros-bouton loc-gros-bouton--centre" aria-pressed={valeur === false} data-rentre-occupe-choix="non"
          onClick={() => onChoix(false)}>{valeur === false ? '✓ Non, vide' : 'Non, vide'}</button>
      </div>
      {!disponible && <p className="loc-muet" role="status" data-rentre-occupe-sans-430>{MENTION_SANS_430}</p>}
      {manque}
    </fieldset>
  );
}

/** La feuille (jetons --color-svv-* seulement). */
export const CSS_RENTRE_OCCUPE = `
.loc-rentre-occupe{border:1px solid var(--color-svv-line);border-radius:14px;margin:16px 0 0;padding:12px 14px;min-width:0}
.loc-rentre-occupe legend{font-weight:800;padding:0 4px;color:var(--color-svv-ink)}
`;

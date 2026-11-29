'use client';

import { FenetreCarte } from '../gestion/CartesPersonnes';
import { lignesModification, titreModification, type Changement } from '../../../../lib/gestion/confirmerModification';

/**
 * 🔴🔴 (Arno, 29/11/2026, 15h31, point 2) LA fenêtre de confirmation d'une information déjà saisie — un seul composant, partout : « Modifier <champ> ?
 * Ancienne valeur : … → Nouvelle valeur : … », « Confirmer » / « Annuler » (Annuler, Échap ou le voile : retour à la saisie, rien n'est perdu).
 */
export function FenetreConfirmerModification({ changements, onConfirmer, onAnnuler }: { changements: readonly Changement[]; onConfirmer: () => void; onAnnuler: () => void }) {
  return (
    <FenetreCarte titre={titreModification(changements)} lignes={lignesModification(changements)} onFermer={onAnnuler}
      boutons={[{ mot: 'Annuler', onClic: onAnnuler }, { mot: 'Confirmer', principal: true, onClic: onConfirmer }]} />
  );
}

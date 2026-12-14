'use client';

import { LIBELLE_DECOMPTE_RECU, texteDecompte, type DecompteRecu } from '../../../../lib/location/vingtPourcent';

/**
 * 🔴🔴 (Arno, 14/12/2026, décision (A) ②) « capsule « Décompte reçu — prêt à restituer » (pas de catégorie à part), avec le lien du document, repris dans
 * « Faire restitution » » — l'exercice et l'AGO dans l'info-bulle ; le lien s'ouvre à part, sans déplier la ligne.
 */
export function CapsuleDecompte({ d, avecTexte = false }: { d: DecompteRecu; avecTexte?: boolean }) {
  return (
    <span className="vgp-decompte" data-vgp-decompte={d.demandeId} title={texteDecompte(d)}>
      <span className="vgp-decompte-capsule">{LIBELLE_DECOMPTE_RECU}</span>
      {avecTexte && <span className="vgp-decompte-texte" data-vgp-decompte-texte>{texteDecompte(d)}</span>}
      {d.document !== null && (
        <a href={d.document.lien} target="_blank" rel="noopener noreferrer" className="vgp-decompte-lien" title={d.document.nom}
          onClick={(e) => e.stopPropagation()} data-vgp-decompte-document={d.document.id}>Voir le décompte</a>
      )}
    </span>
  );
}

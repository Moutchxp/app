'use client';

import { useState } from 'react';
import { SelecteurComplement } from './SelecteurComplement';

/**
 * ══ 🔴🔴 « COMPLÉMENT PROPRIÉTAIRE » SUR LA FICHE DU BIEN (Arno, 14/12/2026) ═══════════════════════════════════════════════════════════════════════
 *
 * ARNO : « Il faut ajouter un bouton "Complément propriétaire" dans les fiches bien : chaque fiche bien doit avoir un bouton qui permet de demander
 * spécifiquement pour ce bien les informations qui nous manquent. »
 *
 * La fiche du bien est COMMUNE à la Gestion et à la Location (un seul composant, `Annuaire`) : le bouton vit dans ses actions d'en-tête, après
 * « Dossier Drive ↗ » et « + Tâche » (rien ne bouge). Il ouvre la fenêtre du sélecteur pour CE bien ; plusieurs propriétaires : on choisit d'abord à qui
 * envoyer (un seul destinataire par demande).
 */
export function BoutonComplementProprietaire({ lotId }: { lotId: number }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <button type="button" className="svv-btn svv-btn-outline gst-btn" aria-haspopup="dialog" aria-expanded={ouvert}
        onClick={() => setOuvert(true)} data-complement-fiche={lotId}>Complément propriétaire</button>
      {ouvert && <SelecteurComplement lotId={lotId} origine="fiche_bien" onFermer={() => setOuvert(false)} />}
    </>
  );
}

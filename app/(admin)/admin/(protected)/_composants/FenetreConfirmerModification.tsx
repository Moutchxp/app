'use client';

import { FenetreCarte } from '../gestion/CartesPersonnes';
import { titreModification, type Changement } from '../../../../lib/gestion/confirmerModification';

/**
 * 🔴🔴 (Arno, 29/11/2026, 15h31, point 2) LA fenêtre de confirmation d'une information déjà saisie — un seul composant, partout : « Modifier <champ> ?
 * Ancienne valeur : … → Nouvelle valeur : … », « Confirmer » / « Annuler » (Annuler, Échap ou le voile : retour à la saisie, rien n'est perdu).
 * 🔴 (décision d'Arno, 29/11/2026, (2)) TEXTE NEUTRE : l'ancienne valeur en gris barré, la nouvelle en couleur normale, aucun rouge (avant : la liste rouge
 * des « manques » de FenetreCarte).
 */
export function LigneModification({ c, avecChamp }: { c: Pick<Changement, 'champ' | 'ancienne' | 'nouvelle'>; avecChamp: boolean }) {
  return (
    <li className="mdf-ligne" data-modification={c.champ}>
      {avecChamp && <span className="mdf-champ">{c.champ.charAt(0).toUpperCase()}{c.champ.slice(1)} : </span>}
      <span className="mdf-mot">Ancienne valeur : </span><del className="mdf-ancienne" data-ancienne>{c.ancienne}</del>
      <span className="mdf-fleche" aria-hidden="true"> → </span><span className="mdf-mot">Nouvelle valeur : </span><span className="mdf-nouvelle" data-nouvelle>{c.nouvelle}</span>
    </li>
  );
}

export function ListeModifications({ changements }: { changements: readonly Pick<Changement, 'champ' | 'ancienne' | 'nouvelle'>[] }) {
  return (
    <ul className="mdf-liste" data-modifications>
      <style>{CSS_MODIFICATION}</style>
      {changements.map((c, i) => <LigneModification key={`${i}-${c.champ}`} c={c} avecChamp={changements.length > 1} />)}
    </ul>
  );
}

export function FenetreConfirmerModification({ changements, onConfirmer, onAnnuler }: { changements: readonly Changement[]; onConfirmer: () => void; onAnnuler: () => void }) {
  return (
    <FenetreCarte titre={titreModification(changements)} contenu={<ListeModifications changements={changements} />} onFermer={onAnnuler}
      boutons={[{ mot: 'Annuler', onClic: onAnnuler }, { mot: 'Confirmer', principal: true, onClic: onConfirmer }]} />
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme : texte normal, l ancienne valeur grise et barree. */
export const CSS_MODIFICATION = `
.mdf-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;color:var(--color-svv-ink);font-weight:400;overflow-wrap:anywhere}
.mdf-ligne{margin:0;line-height:1.45}
.mdf-champ{font-weight:700}
.mdf-mot{color:var(--color-svv-muted)}
.mdf-ancienne{color:var(--color-svv-muted);text-decoration:line-through}
.mdf-nouvelle{color:var(--color-svv-ink);font-weight:700}
`;

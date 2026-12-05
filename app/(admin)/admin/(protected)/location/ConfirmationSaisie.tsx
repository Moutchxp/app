'use client';

import { useCallback, useState } from 'react';
import { ModaleIssue } from './ModaleIssue';
import { aConfirmer, ETAGE_RDC, MOTS_CONFIRMATION, questionConfirmation, TITRE_CONFIRMATION, type SorteConfirmation } from '../../../../lib/location/saisiesAConfirmer';

/**
 * ══ 🔴🔴 LES SAISIES INHABITUELLES SE CONFIRMENT (Arno, 05/12/2026) ═══════════════════════════════════════════════════════════════════════════════
 * Un étage qui n'est ni un nombre de −5 à 60 ni « RDC », un digicode sans aucun chiffre : à l'enregistrement, une modale « … Confirmez-vous cette valeur ? »
 * avec « Modifier » (le focus revient au champ, rien n'est envoyé) et « Confirmer » (l'indicateur part avec la valeur ; le serveur refuse sans lui).
 * Le même geste partout : formulaire du bien et des annexes, modale de demande, suivi « Compléments propriétaires », fiche du bien.
 */
export interface SaisieAConfirmer {
  sorte: SorteConfirmation;
  valeur: string;
  /** le champ, pour y rendre le focus sur « Modifier » */
  champ?: () => HTMLElement | null;
}

/** Les saisies d'une liste qui sont à confirmer (les autres passent). PUR. */
export const aConfirmerDans = (l: readonly SaisieAConfirmer[]): SaisieAConfirmer[] => l.filter((x) => aConfirmer(x.sorte, x.valeur));

export function useConfirmationsSaisie(): { demander: (l: readonly SaisieAConfirmer[]) => Promise<boolean>; modale: React.ReactNode } {
  const [courante, setCourante] = useState<(SaisieAConfirmer & { resoudre: (ok: boolean) => void }) | null>(null);
  /** Une modale par saisie inhabituelle, l'une après l'autre ; `true` : toutes confirmées ; `false` : « Modifier » (le focus va au champ). */
  const demander = useCallback(async (l: readonly SaisieAConfirmer[]): Promise<boolean> => {
    for (const x of aConfirmerDans(l)) {
      const ok = await new Promise<boolean>((resoudre) => setCourante({ ...x, resoudre }));
      setCourante(null);
      if (!ok) { setTimeout(() => x.champ?.()?.focus(), 60); return false; }
    }
    return true;
  }, []);
  const modale = courante === null ? null : (
    <ModaleIssue sorte="attention" titre={TITRE_CONFIRMATION[courante.sorte]} onFermer={() => courante.resoudre(false)}
      actions={[{ libelle: MOTS_CONFIRMATION.modifier, onClick: () => courante.resoudre(false), repere: 'confirmation-modifier' },
        { libelle: MOTS_CONFIRMATION.confirmer, onClick: () => courante.resoudre(true), principal: true, repere: 'confirmation-confirmer' }]}>
      <style>{CSS_CONFIRMATION_SAISIE}</style>
      <p className="mis-question" data-question-confirmation={courante.sorte}>{questionConfirmation(courante.sorte, courante.valeur)}</p>
    </ModaleIssue>
  );
  return { demander, modale };
}

/** 🔴 (Arno, 05/12/2026) le bouton rapide « RDC », à côté du champ « Étage » : la valeur rez-de-chaussée, sans passer par le clavier. */
export function BoutonRdc({ onChoisir, classe = '' }: { onChoisir: (v: string) => void; classe?: string }) {
  return <button type="button" className={`loc-rdc ${classe}`.trim()} aria-label="Rez-de-chaussée" title="Rez-de-chaussée" onClick={() => onChoisir(ETAGE_RDC)} data-bouton-rdc>{ETAGE_RDC}</button>;
}

/** AUCUN ACCENT GRAVE ICI. Le bouton « RDC » (cible de 44 px, jetons du thème) et la question de la modale. */
export const CSS_CONFIRMATION_SAISIE = `
.loc-rdc{flex:0 0 auto;min-height:44px;min-width:60px;padding:0 12px;border-radius:12px;border:2px solid var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-weight:800;letter-spacing:.04em;cursor:pointer;line-height:1}
.loc-rdc:hover{border-color:var(--color-svv-ink)}
.loc-rdc:focus-visible{outline:3px solid var(--color-svv-red);outline-offset:2px}
.loc-etage-ligne{display:flex;align-items:center;gap:8px;min-width:0}
.loc-etage-ligne > .clv-saisie,.loc-etage-ligne > input{flex:1 1 auto;min-width:0}
.mis-question{margin:0;font-size:1.05rem;line-height:1.45;overflow-wrap:anywhere}
/* la confirmation s'ouvre AU-DESSUS de la fenêtre qui l'appelle (« Il manque des informations » : 92) */
.mis-voile:has([data-question-confirmation]){z-index:200}
`;

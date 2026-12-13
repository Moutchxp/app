'use client';

import { useEffect, useId, useRef } from 'react';
import type { BaseHonoraires } from '../../../../lib/gestion/honorairesGestion';
import { ANCRE_TAUX_GESTION, LIBELLE_BASE_CALCUL, libelleTauxGestion, mentionOrigineTaux, type TauxDuBien } from '../../../../lib/location/tauxGestionBien';
import { ChampNombre } from './ChampNombre';

/** 🔴🔴 (Arno, 13/12/2026) « Base de calcul » : DEUX choix, « Loyer charges comprises » (par défaut) / « Loyer hors charges » — deux boutons, comme « Oui / Non ». */
const BASES: readonly BaseHonoraires[] = ['cc', 'hc'];

/**
 * ══ 🔴🔴 LES CHAMPS « TAUX DE GESTION » (Arno, 13/12/2026) ═════════════════════════════════════════════════════════════════════════
 *
 * « Il faut pouvoir le faire pour tous les biens que l'on rentre (chaque bien indépendamment, avec un taux par défaut à 4,5 % HT). »
 * Le taux HT (« 4,5 » ou « 4,16 ») et sa « Base de calcul » (loyer charges comprises / hors charges) : la ligne « Taux de gestion » de
 * « Nouveau bien », juste sous le mandat de gestion (pré-remplie au réglage de l'agence, obligatoire), et le bloc « Statut du bien » de
 * « Modifier » (pré-rempli au taux actuel, rappelé dessous avec son montant mensuel ; au passage en gestion, au réglage, obligatoire). La saisie se vérifie par `verifierTauxSaisi` (l'écran ET le serveur). Le petit « Modifier » de la ligne de la fiche
 * mène ici (`#taux-gestion`) : le champ vient alors sous les yeux, le curseur dedans.
 */
export interface SaisieTauxGestion { tauxHt: string; base: BaseHonoraires }

export function ChampsTauxGestion({ valeur, onChange, actuel = null, refus = null, classeChamp, ancre = false }: {
  valeur: SaisieTauxGestion;
  onChange: (v: SaisieTauxGestion) => void;
  /** Le taux actuel du bien (« Modifier ») : rappelé sous les champs, avec son montant mensuel et son origine. */
  actuel?: TauxDuBien | null;
  /** La saisie refusée (`verifierTauxSaisi`), dite sous les champs. */
  refus?: string | null;
  /** La classe des étiquettes du formulaire qui l'accueille (« loc-champ », « sdb-champ »). */
  classeChamp: string;
  /** Porte l'ancre `#taux-gestion` (la page « Modifier ») ; arrivé par elle, le champ vient sous les yeux. */
  ancre?: boolean;
}) {
  const etiquette = useRef<HTMLLabelElement>(null);
  const idBase = useId();
  useEffect(() => {
    if (!ancre || typeof window === 'undefined' || window.location.hash !== `#${ANCRE_TAUX_GESTION}`) return;
    const champ = etiquette.current?.querySelector('input') ?? null;
    champ?.scrollIntoView?.({ block: 'center' });
    champ?.focus({ preventScroll: true });
  }, [ancre]);
  const mention = actuel === null ? null : mentionOrigineTaux(actuel.origine);
  return (
    <>
      <style>{CSS_CHAMPS_TAUX}</style>
      <label ref={etiquette} className={`${classeChamp} ctg-champ`} id={ancre ? ANCRE_TAUX_GESTION : undefined}>Taux de gestion (% HT)
        <ChampNombre decimales={4} value={valeur.tauxHt} placeholder="ex. 4,5" maxLength={12} data-taux-gestion-saisie
          aria-invalid={refus !== null ? true : undefined} onChange={(e) => onChange({ ...valeur, tauxHt: e.target.value })} /></label>
      <div className={`${classeChamp} ctg-champ`}>
        <span id={idBase}>Base de calcul</span>
        <div className="ctg-base" role="group" aria-labelledby={idBase} data-taux-gestion-base="" data-valeur={valeur.base}>
          {BASES.map((b) => (
            <button key={b} type="button" className="ctg-base-btn" aria-pressed={valeur.base === b} data-base-calcul={b}
              onClick={() => onChange({ ...valeur, base: b })}>{valeur.base === b ? `✓ ${LIBELLE_BASE_CALCUL[b]}` : LIBELLE_BASE_CALCUL[b]}</button>
          ))}
        </div>
      </div>
      {actuel !== null && (
        <p className="ctg-actuel" data-taux-gestion-actuel>Actuellement : {libelleTauxGestion(actuel)}{mention !== null ? ` (${mention})` : ''}.</p>
      )}
      {refus !== null && <p className="loc-manque ctg-refus" role="alert" data-taux-gestion-refus>{refus}</p>}
    </>
  );
}

/**
 * Le champ du taux comme les champs voisins (jetons du thème) ; les deux boutons de la base (choisi : le rouge de l'interface) ; les phrases dessous sur
 * toute la largeur. 🔴🔴 (Arno, 13/12/2026) « Pour les 2 boutons de base de calcul, même hauteur que le champ de saisie du taux à leur gauche. » : UNE seule
 * hauteur pour le champ et les deux boutons (`--ctg-hauteur` : 44 px ; 58 px dans les champs amples de « Nouveau bien »), le texte des boutons sur une
 * ligne — quand la place manque (téléphone), ils passent l'un sous l'autre, chacun à cette hauteur.
 */
export const CSS_CHAMPS_TAUX = `
.ctg-champ{--ctg-hauteur:44px}
.loc-ample .loc-champ.ctg-champ{--ctg-hauteur:58px}
.ctg-champ input{font:inherit;font-weight:400;min-height:44px;height:var(--ctg-hauteur);box-sizing:border-box;width:100%;padding:8px 10px;border-radius:10px;
  border:1px solid var(--color-svv-line-strong);background:var(--color-svv-field);color:var(--color-svv-ink)}
.loc-ample .loc-champ.ctg-champ input{height:var(--ctg-hauteur);min-height:var(--ctg-hauteur)}
.ctg-base{display:flex;flex-wrap:wrap;gap:8px;min-width:0}
.ctg-base-btn{flex:1 1 auto;box-sizing:border-box;height:var(--ctg-hauteur);min-height:0;padding:0 12px;border:1px solid var(--color-svv-line-strong);border-radius:10px;
  background:var(--color-svv-field);color:var(--color-svv-ink);font:inherit;font-weight:600;text-align:center;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ctg-base-btn[aria-pressed="true"]{border-color:var(--color-svv-red);background:var(--color-svv-red-soft);color:var(--color-svv-red);font-weight:800}
.ctg-base-btn:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:1px}
.ctg-actuel,.ctg-refus{grid-column:1/-1;margin:0}
.ctg-actuel{color:var(--color-svv-muted);font-size:.9rem;overflow-wrap:anywhere}
`;

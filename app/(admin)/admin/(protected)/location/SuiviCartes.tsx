'use client';

import type { ReactNode } from 'react';

/**
 * ══ 🔴🔴 LES CARTES PARTAGÉES DES SUIVIS (« 20 % à restituer », « Entretiens ») — Arno, 01/12/2026 ═════════════════════════════════════════════════════
 * « je voudrais que tu t'inspires graphiquement de ce que l'on a fait pour le suivi des 20 % et l'appliquer pour le suivi des entretiens afin d'avoir une
 * cohérence de suivi ». Les deux enveloppes du 20 %, SORTIES de son écran (aucune copie) : le BLOC d'une catégorie (fond et liseré de sa teinte, titre
 * repliable, compteur) et la CARTE d'une ligne (chevron, gauche / droite, détail dépliable). Le contenu reste à chaque suivi. Classes `vgp-*` :
 * `CSS_VINGT_POURCENT`.
 */

/** La pastille du compteur : rouge (à faire), verte, ou neutre. */
export type TonCompteur = 'rouge' | 'vert' | null;
const CLASSE_COMPTEUR: Record<'rouge' | 'vert' | 'neutre', string> = { rouge: 'vgp-pastille', vert: 'vgp-pastille vgp-pastille--vert', neutre: 'loc-pastille' };

/** Un bloc de catégorie : `classes` s'ajoute à `vgp-bloc vgp-cat` ; `enTete` : ce qui suit le compteur dans le titre (visible replié). */
/** 🔴 (03/12/2026) plus petit et plus discret que le titre, la couleur du titre (lisible AA en Clair et en Sombre, comme lui). */
export const STYLE_FENETRE = { fontSize: '.8rem', fontWeight: 500, marginLeft: '.5rem' } as const;
export function BlocCategorieSuivi({ classes, donnees, titre, compteur, ton, ouvert, onBasculer, onClicTitre, enTete, fenetre, children }: {
  classes: string; donnees: Record<string, string | number>; titre: string; compteur: number; ton: TonCompteur;
  /** 🔴🔴 (Arno, 03/12/2026) la légende de la catégorie (ses bornes exactes, `categoriesSuivi`), juste après le compteur, plus petit ; visible replié et déplié */ fenetre?: string;
  ouvert: boolean; onBasculer: (ouvert: boolean) => void; onClicTitre?: () => void; enTete?: ReactNode; children?: ReactNode;
}) {
  return (
    <section className={`vgp-bloc vgp-cat ${classes}`} aria-label={titre} {...donnees}>
      <details open={ouvert} onToggle={(e) => onBasculer(e.currentTarget.open)} className="vgp-repli">
        <summary className="vgp-titre" onClick={onClicTitre}>{titre} <span className={CLASSE_COMPTEUR[ton ?? 'neutre']} data-vgp-compteur>{compteur}</span>
          {fenetre !== undefined && <span className="vgp-fenetre" style={STYLE_FENETRE} data-vgp-fenetre>{fenetre}</span>}{enTete}</summary>
        {children}
      </details>
    </section>
  );
}

/** La carte d'une ligne : un clic sur la tête (hors boutons de droite) déplie le détail ; le détail ne répète rien de la tête. */
export function CarteLigneSuivi({ classes, donnees, ouvert, onBasculer, detailId, gauche, droite, detail }: {
  classes: string; donnees: Record<string, string | number>; ouvert: boolean; onBasculer: () => void; detailId: string;
  gauche: ReactNode; droite: ReactNode; detail: ReactNode;
}) {
  return (
    <li className={`vgp-ligne ${classes}`} {...donnees} data-vgp-ouvert={ouvert ? '1' : '0'}>
      <div className="vgp-ligne-tete" onClick={onBasculer}>
        <button type="button" className="vgp-chevron" aria-expanded={ouvert} aria-controls={detailId} onClick={(e) => { e.stopPropagation(); onBasculer(); }}
          aria-label={ouvert ? 'Replier le détail' : 'Déplier le détail'} data-vgp-deplier>{ouvert ? '▾' : '▸'}</button>
        <div className="vgp-ligne-gauche">{gauche}</div>
        <div className="vgp-ligne-droite" onClick={(e) => e.stopPropagation()}>{droite}</div>
      </div>
      <div id={detailId} className="vgp-ligne-detail" hidden={!ouvert} data-vgp-detail>{detail}</div>
    </li>
  );
}

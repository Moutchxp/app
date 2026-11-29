'use client';

import { PastilleBloc } from '../_composants/PastilleBloc'; // 🔴 (Arno, 29/11/2026, décision (a)) le rond gris « loc-num » devient la pastille partagée
import { useState, type ReactNode } from 'react';
import { FeteOui } from './FeteOui';

/**
 * ══ 🔴🔴 LA QUESTION « … EN GESTION ? » — UN SEUL COMPOSANT, DEUX ÉCRANS ════════════════════════════════════════════════
 *
 * · « Propriétaire(s) en gestion ? » — bloc 2 de « Créer un nouveau propriétaire » (Arno, 17/10/2026) ;
 * · « Bien en gestion ? » — dernier bloc de « Ajouter un nouveau bien » (Arno, 20/10/2026) : « le MÊME bloc : même
 *   composant, même rendu (tailles, couleurs, états sélectionnés), mêmes fonctionnalités, même animation sur le bouton
 *   “Oui”. Aucune copie divergente du code. »
 *
 * Deux gros boutons Oui / Non ; `null` tant qu'on n'a pas répondu ; on peut changer d'avis. La FÊTE du Oui (`FeteOui`) se
 * joue au seul PASSAGE à Oui, dans le bouton. Le style vient de l'écran hôte (`CSS_LOCATION_CREATION` + `CSS_FETE`).
 * Ce que le choix entraîne ailleurs (vider un mandat, effacer un refus) reste à l'écran hôte, par `onChoix`.
 */
export function QuestionEnGestion({ id, numero, titre, valeur, onChoix, sorte, obligatoire = false, libelles = { oui: 'Oui', non: 'Non' }, legendeNon, desactiveNon = false, fete: avecFete = true, children }: {
  /** L'identifiant du titre (`aria-labelledby`). */
  id: string;
  numero: number;
  titre: string;
  valeur: boolean | null;
  onChoix: (oui: boolean) => void;
  /** `data-question-gestion` : « proprietaires », « bien », ou « creer-bien » (« Souhaitez-vous créer un bien immédiatement ? », Arno, 18/11/2026). */
  sorte: 'proprietaires' | 'bien' | 'creer-bien';
  /** L'astérisque des champs obligatoires, après le titre. */
  obligatoire?: boolean;
  /**
   * Les mots des deux boutons (Oui / Non par défaut). Arno (21/10/2026, 403) : « Nouveau bien » dit « En gestion » / « Location
   * seule » — le statut du bien. Même composant, même rendu, même fête sur le premier.
   */
  libelles?: { oui: string; non: string };
  /** 🔴 Arno (18/11/2026) — sous le mot du bouton « Non », une légende plus petite (« (Sauvegarde du propriétaire) ») ; le « Oui » ne change pas. */
  legendeNon?: string;
  /** Le « Non » inactif (un enregistrement en cours : jamais deux envois). */
  desactiveNon?: boolean;
  /**
   * 🔴 Arno (18/11/2026) — la FÊTE du « Oui » (champagne, rebond, reflet doré). Jouée par défaut (« Statut du bien » : « En
   * gestion ») ; `false` = aucun effet de célébration, le bouton inchangé sinon (même clic, même état, mêmes mots, même rendu).
   * Retirée sur « Souhaitez-vous créer un bien immédiatement ? », et là seulement (accord d'Arno pour ce bouton).
   */
  fete?: boolean;
  /** Sous les boutons : le message « ce qui manque » de l'écran hôte. */
  children?: ReactNode;
}) {
  /** La fête du « Oui » : relancée (clé) à chaque NOUVEAU passage à Oui. */
  const [fete, setFete] = useState(0);
  return (
    <section className="loc-section" aria-labelledby={id} data-question-gestion={sorte}>
      <h3 id={id}><PastilleBloc n={numero} />{titre}{obligatoire && <> <span className="loc-oblig">*</span></>}</h3>
      <div className="loc-gros-boutons loc-oui-non" role="group" aria-label={titre}>
        {/* Arno (18/10/2026) : la FÊTE du Oui — au passage à Oui seulement, contenue dans le bouton, 3 s, sans son. */}
        <button type="button" className="loc-gros-bouton loc-gros-bouton--centre fete-hote" aria-pressed={valeur === true}
          onClick={() => { if (avecFete && valeur !== true) setFete((n) => n + 1); onChoix(true); }}>
          <span className="fete-texte">{valeur === true ? `✓ ${libelles.oui}` : libelles.oui}</span>
          {avecFete && fete > 0 && <FeteOui key={fete} />}
        </button>
        <button type="button" className="loc-gros-bouton loc-gros-bouton--centre" aria-pressed={valeur === false} disabled={desactiveNon} aria-busy={desactiveNon || undefined}
          onClick={() => onChoix(false)}>{valeur === false ? `✓ ${libelles.non}` : libelles.non}
          {legendeNon !== undefined && <small className="loc-legende-bouton" data-legende-non>{legendeNon}</small>}</button>
      </div>
      {children}
    </section>
  );
}

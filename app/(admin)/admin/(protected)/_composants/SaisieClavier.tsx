'use client';

import { cloneElement, useEffect, useRef, useState, type InputHTMLAttributes, type ReactElement, type SyntheticEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { avecBascule, CSS_CLAVIERS, effacerAuCurseur, insererAuCurseur, MOTS_PAVE, TOUCHES_PAVE, type Clavier } from '../../../../lib/location/claviers';

/**
 * ══ 🔴🔴 CLAVIERS ADAPTÉS SUR TÉLÉPHONE (Arno, 05/12/2026) — LE CHAMP, DANS L'INTERFACE ══════════════════════════════════════════════════════
 * Enveloppe UN `<input>` (le champ hôte reste le même : sa valeur, son onChange, ses contrôles) :
 * - `numeric` / `decimal` / `tel` : le clavier du système adapté ; pour les chiffres, un bouton « ABC » DANS le champ (écran tactile seulement)
 *   bascule au clavier normal, « 123 » y revient, le curseur reste dans le champ ;
 * - `pave` (digicode, n° de porte, n° de place) : sur écran tactile, NOTRE pavé « 0-9 + A-F » s'ouvre en bas de l'écran à la place du clavier du
 *   système (Effacer, OK, ABC) ; sur ordinateur, saisie normale. Chaque touche passe par la frappe ordinaire (setter natif + événement « input ») :
 *   la valeur arrive au champ hôte EXACTEMENT comme une saisie clavier (majuscules, longueur maximale, compteur du digicode…).
 * Le même comportement, en HTML + script, sur la page du propriétaire (`lib/location/complement/rendu.ts`).
 */
export const ecranTactile = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

/** Une valeur posée comme une frappe : le setter natif puis « input » (React la lit comme un onChange ordinaire). */
export function poserCommeFrappe(el: HTMLInputElement, valeur: string, curseur: number): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, valeur);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  try { el.setSelectionRange(curseur, curseur); } catch { /* un champ sans sélection */ }
}

type Enfant = ReactElement<InputHTMLAttributes<HTMLInputElement>>;

export function SaisieClavier({ clavier, children }: { clavier: Clavier | null; children: Enfant }) {
  const boite = useRef<HTMLSpanElement>(null);
  const pave = useRef<HTMLDivElement>(null);
  const [lettres, setLettres] = useState(false);
  const [tactile, setTactile] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => { setTactile(ecranTactile()); }, []);
  const avecPave = clavier === 'pave' && tactile && !lettres;
  const champ = (): HTMLInputElement | null => boite.current?.querySelector('input') ?? null;
  const fermer = (): void => { setOuvert(false); document.documentElement.classList.remove('clv-pave-ouvert'); };
  const ouvrir = (): void => {
    setOuvert(true);
    document.documentElement.classList.add('clv-pave-ouvert');
    // le pavé ne masque jamais le champ : la page gagne sa hauteur en bas, puis le champ vient au centre
    const ensuite = typeof window.requestAnimationFrame === 'function' ? window.requestAnimationFrame.bind(window) : (f: () => void) => window.setTimeout(f, 0);
    ensuite(() => champ()?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }));
  };
  // se ferme en touchant ailleurs (ou quand le focus part ailleurs, au clavier)
  useEffect(() => {
    if (!ouvert) return undefined;
    const dehors = (e: Event): void => {
      const t = e.target as Node | null;
      if (t !== null && (boite.current?.contains(t) || pave.current?.contains(t))) return;
      fermer();
    };
    document.addEventListener('pointerdown', dehors, true);
    document.addEventListener('focusin', dehors, true);
    return () => { document.removeEventListener('pointerdown', dehors, true); document.removeEventListener('focusin', dehors, true); };
  }, [ouvert]);
  useEffect(() => () => document.documentElement.classList.remove('clv-pave-ouvert'), []);
  if (clavier === null) return children;

  const mode = lettres ? 'text' : clavier === 'pave' ? (tactile ? 'none' : 'text') : clavier;
  const p = children.props;
  const enfant = cloneElement(children, {
    inputMode: mode,
    'data-clavier': clavier,
    ...(clavier === 'pave' ? { autoCapitalize: 'characters', autoComplete: 'off' } : {}),
    onFocus: (e) => { p.onFocus?.(e); if (avecPave) ouvrir(); },
    onClick: (e) => { p.onClick?.(e); if (avecPave && !ouvert) ouvrir(); },
  } as InputHTMLAttributes<HTMLInputElement> & { 'data-clavier': string });

  const garder = (e: SyntheticEvent): void => e.preventDefault(); // la touche ne prend pas le focus : le curseur reste dans le champ
  const taper = (c: string): void => {
    const el = champ(); if (el === null) return;
    const r = insererAuCurseur(el.value, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, c, el.maxLength);
    poserCommeFrappe(el, r.valeur, r.curseur);
  };
  const effacer = (): void => {
    const el = champ(); if (el === null) return;
    const r = effacerAuCurseur(el.value, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length);
    poserCommeFrappe(el, r.valeur, r.curseur);
  };
  /** « ABC » / « 123 » : l'autre clavier, le curseur reste dans le champ (on le repose pour que le téléphone change de clavier). */
  const basculer = (versLettres: boolean): void => {
    const el = champ();
    flushSync(() => { setLettres(versLettres); if (versLettres) setOuvert(false); });
    if (versLettres) document.documentElement.classList.remove('clv-pave-ouvert');
    if (el !== null) { el.blur(); el.focus(); }
  };
  const annonceBascule = lettres ? MOTS_PAVE.versChiffres : clavier === 'pave' ? MOTS_PAVE.abcAnnonce : MOTS_PAVE.versLettres;

  return (
    <span ref={boite} className={`clv-saisie${avecBascule(clavier) ? ' clv-saisie--bascule' : ''}`} data-saisie-clavier={clavier}>
      <style href="svv-claviers" precedence="default">{CSS_CLAVIERS}</style>
      {enfant}
      {avecBascule(clavier) && (
        <button type="button" className="clv-bascule" aria-label={annonceBascule} title={annonceBascule} onPointerDown={garder} onMouseDown={garder}
          onClick={() => basculer(!lettres)} data-bascule={lettres ? 'chiffres' : 'lettres'}>{lettres ? '123' : 'ABC'}</button>
      )}
      {ouvert && avecPave && typeof document !== 'undefined' && createPortal(
        <div ref={pave} className="clv-pave" role="group" aria-label={MOTS_PAVE.groupe} data-pave
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); fermer(); } }}>
          <div className="clv-pave-grille">
            {TOUCHES_PAVE.map((t) => (
              <button key={t} type="button" className={`clv-touche${/[A-F]/.test(t) ? ' clv-touche--lettre' : ''}`} onPointerDown={garder} onMouseDown={garder}
                onClick={() => taper(t)} data-touche={t}>{t}</button>
            ))}
            <button type="button" className="clv-touche clv-touche--action" aria-label={MOTS_PAVE.abcAnnonce} onPointerDown={garder} onMouseDown={garder}
              onClick={() => basculer(true)} data-touche-abc>{MOTS_PAVE.abc}</button>
            <button type="button" className="clv-touche clv-touche--action clv-touche--effacer" aria-label={MOTS_PAVE.effacerAnnonce} onPointerDown={garder}
              onMouseDown={garder} onClick={effacer} data-touche-effacer><span aria-hidden="true">⌫ </span>{MOTS_PAVE.effacer}</button>
            <button type="button" className="clv-touche clv-touche--action clv-touche--ok" aria-label={MOTS_PAVE.okAnnonce} onPointerDown={garder} onMouseDown={garder}
              onClick={() => { fermer(); champ()?.blur(); }} data-touche-ok>{MOTS_PAVE.ok}</button>
          </div>
        </div>,
        document.querySelector('.svv-adm-root') ?? document.body,
      )}
    </span>
  );
}

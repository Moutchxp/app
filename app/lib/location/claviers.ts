/**
 * ══ 🔴🔴 CLAVIERS ADAPTÉS SUR TÉLÉPHONE (Arno, 05/12/2026) — MODULE PUR (aucun React, aucune base) ════════════════════════════════════════════
 *
 * UNE règle pour la page du propriétaire (HTML + script, `complement/rendu.ts`) et pour l'interface (React, `_composants/SaisieClavier.tsx`) :
 * - champs en CHIFFRES (surfaces, montant, code postal, pièces, ID fiscal, n° de lot, étage, année) : pavé numérique par défaut (`numeric`, ou
 *   `decimal` quand la virgule est permise), avec un petit bouton « ABC » DANS le champ pour passer au clavier normal (« 123 » pour revenir) ;
 * - téléphones : clavier téléphone (`tel`) ;
 * - digicode, n° de porte, n° de place : NOTRE pavé « 0-9 + A-F » (écran tactile seulement ; sur ordinateur, saisie normale).
 * Rien ne change côté serveur : les valeurs sont contrôlées comme avant.
 */

export type Clavier = 'numeric' | 'decimal' | 'tel' | 'pave';

/** Les champs dont on ouvre NOTRE pavé « chiffres + A à F » (🔴 14/12/2026 : le n° de place d'un parking, et le digicode de CHAQUE entrée). */
const CHAMPS_PAVE = new Set(['digicode', 'porte', 'numeroPlace']);
/** 🔴 (14/12/2026) la clé d'une entrée (`digicode_commun`, `digicode_b_<bâtiment>`) : un digicode (la forme vit dans `saisiesAConfirmer.ts`) */
const ENTREE_DIGICODE = /^digicode_(commun|b_[a-z0-9_]{1,50})$/;
/** Les champs « en chiffres » sans type numérique au catalogue (du texte, contrôlé comme du texte : « RDC », « 3e », un n° de lot à lettre). */
const CHAMPS_CHIFFRES = new Set(['etage', 'idFiscal', 'numLotCopro', 'codePostal']);

/**
 * Le clavier d'un champ, d'après sa clé et son type au catalogue (une clé d'annexe `annexe_<repère>_<catégorie>_<champ>` : son champ). `null` :
 * le clavier normal. PUR.
 */
export function clavierDuChamp(cle: string, type?: string): Clavier | null {
  const base = ENTREE_DIGICODE.test(cle) ? 'digicode' : /^annexe_[A-Za-z0-9]+_[a-z]+_([A-Za-z]+)$/.exec(cle)?.[1] ?? cle;
  if (CHAMPS_PAVE.has(base)) return 'pave';
  if (type === 'telephone') return 'tel';
  if (type === 'nombre' || type === 'montant') return 'decimal';
  if (type === 'entier' || type === 'annee' || CHAMPS_CHIFFRES.has(base)) return 'numeric';
  return null;
}

/** Le bouton « ABC / 123 » existe pour les claviers en chiffres et pour notre pavé ; pas pour le téléphone (son clavier a déjà + * #). PUR. */
export const avecBascule = (c: Clavier | null): boolean => c === 'numeric' || c === 'decimal' || c === 'pave';

/** Les touches du pavé, dans l'ordre (rangées de 4) : chiffres et lettres A à F, puis « ABC », « Effacer », « OK ». */
export const TOUCHES_PAVE: readonly string[] = ['1', '2', '3', 'A', '4', '5', '6', 'B', '7', '8', '9', 'C', 'D', '0', 'E', 'F'];
export const MOTS_PAVE = {
  groupe: 'Pavé de saisie : chiffres et lettres A à F',
  abc: 'ABC', abcAnnonce: 'Passer au clavier normal',
  effacer: 'Effacer', effacerAnnonce: 'Effacer un caractère',
  ok: 'OK', okAnnonce: 'Fermer le pavé',
  versLettres: 'Passer au clavier lettres', versChiffres: 'Revenir au pavé chiffres',
} as const;

/** Un caractère tapé au pavé, à la place de la sélection (curseur), sans dépasser la longueur permise. PUR. */
export function insererAuCurseur(valeur: string, debut: number, fin: number, c: string, max = -1): { valeur: string; curseur: number } {
  const d = Math.max(0, Math.min(debut, valeur.length)); const f = Math.max(d, Math.min(fin, valeur.length));
  const v = valeur.slice(0, d) + c + valeur.slice(f);
  return max > 0 && v.length > max ? { valeur, curseur: f } : { valeur: v, curseur: d + c.length };
}
/** « Effacer » : la sélection, sinon le caractère avant le curseur. PUR. */
export function effacerAuCurseur(valeur: string, debut: number, fin: number): { valeur: string; curseur: number } {
  const d = Math.max(0, Math.min(debut, valeur.length)); const f = Math.max(d, Math.min(fin, valeur.length));
  if (f > d) return { valeur: valeur.slice(0, d) + valeur.slice(f), curseur: d };
  if (d === 0) return { valeur, curseur: 0 };
  return { valeur: valeur.slice(0, d - 1) + valeur.slice(d), curseur: d - 1 };
}

/**
 * Le style, le même partout (page du propriétaire et interface) : le bouton « ABC / 123 » n'apparaît que sur écran tactile, à droite DANS le
 * champ ; le pavé est fixé en bas de l'écran, grandes touches (≥ 52 px), couleurs de la charte (Clair et Sombre par les jetons).
 */
export const CSS_CLAVIERS = `
.clv-saisie{position:relative;display:block;min-width:0;width:100%}
.clv-saisie > input{width:100%;min-width:0;box-sizing:border-box}
.clv-bascule{display:none}
@media (pointer:coarse){
.clv-saisie--bascule > input{padding-right:68px!important}
.clv-bascule{display:inline-flex;position:absolute;right:6px;top:50%;transform:translateY(-50%);align-items:center;justify-content:center;min-width:52px;min-height:36px;padding:0 8px;border-radius:9px;border:1px solid var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-muted);font:inherit;font-size:.8rem;font-weight:800;letter-spacing:.05em;line-height:1;cursor:pointer;touch-action:manipulation}
}
.clv-bascule:focus-visible{outline:3px solid var(--color-svv-red);outline-offset:2px}
.clv-pave{position:fixed;left:0;right:0;bottom:0;z-index:2147483000;background:var(--color-svv-surface);color:var(--color-svv-ink);border-top:1px solid var(--color-svv-line-strong);box-shadow:0 -8px 24px rgba(0,0,0,.22);padding:10px 10px calc(12px + env(safe-area-inset-bottom))}
.clv-pave[hidden]{display:none}
.clv-pave-grille{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;max-width:520px;margin:0 auto}
.clv-touche{min-height:52px;min-width:44px;border-radius:12px;border:1px solid var(--color-svv-line-strong);background:var(--color-svv-field);color:var(--color-svv-ink);font:inherit;font-size:1.35rem;font-weight:700;line-height:1;cursor:pointer;touch-action:manipulation;-webkit-user-select:none;user-select:none}
.clv-touche--lettre{background:var(--color-svv-surface)}
.clv-touche--action{font-size:1rem;font-weight:800}
.clv-touche--effacer{grid-column:span 2}
.clv-touche--ok{background:var(--color-svv-red);color:var(--color-svv-surface);border-color:transparent}
.clv-touche:active{filter:brightness(.9)}
.clv-touche:focus-visible{outline:3px solid var(--color-svv-red);outline-offset:2px}
html.clv-pave-ouvert body{padding-bottom:340px}
`;

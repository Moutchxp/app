'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type ChangeEvent, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react';
import {
  HEURES, HEURES_PROPOSEES, MINUTES, MINUTES_PROPOSEES, creneauLePlusProche, heureValide, maintenantParis, masquerHeure, morceauxHeure, pasHeure,
  placerFenetreHeure, segmentDuCurseur, type PlaceFenetreHeure,
} from '../../../../lib/gestion/champHeure';

/**
 * ══ 🔴🔴 LE CHAMP « HEURE » COMMUN DE L'ADMIN, AVEC SON BOUTON « MAINTENANT » (Arno, 13/12/2026) ══════════════════════════════════════════════
 *
 * « pour saisir l'heure, je veux en bas de la fenêtre qui s'ouvre un bouton "Maintenant", et si la fenêtre s'ouvre en bas, afficher ce bouton
 * "Maintenant" en haut. Le bouton "Maintenant" doit simplement être au plus près du champ de saisie. »
 *
 * Le sélecteur natif du navigateur (`<input type="time">`) ne s'enrichit pas : ce composant le remplace partout dans l'admin (frise « Ajouter »,
 * fenêtre et ligne d'une tâche, digicodes). Ce qui ne change pas :
 * - LE CHAMP « HH:MM » SE TAPE AU CLAVIER comme avant (« 1430 » → 14:30 ; ↑ ↓ font avancer les heures ou les minutes, selon le curseur) ; il garde
 *   l'allure des champs de son écran (ses classes et `data-…` passent au champ) ; une heure incomplète ne part pas, et revient à la dernière
 *   valeur quand on quitte le champ ; vide reste permis là où il l'était (`onChange('')`).
 * - LA FENÊTRE, ce sont les deux colonnes (heures, minutes) : un clic pose l'heure ou les minutes, la fenêtre reste ouverte (comme la native) ;
 *   elle se ferme par Entrée, Échap (qui ne ferme QU'ELLE, jamais la fenêtre autour), un clic à côté, ou en quittant le champ. Alt + ↓ (ou F4)
 *   l'ouvre au clavier ; Tab mène au bouton « Maintenant ». Au doigt, elle s'ouvre sans le clavier du téléphone (comme le sélecteur natif).
 * - « MAINTENANT » TOUJOURS CÔTÉ CHAMP : fenêtre en dessous → bouton EN HAUT ; fenêtre au-dessus → bouton EN BAS. Un clic pose l'heure de Paris
 *   et, si le champ « Date » associé est vide (`date`, `onDate`), la date du jour ; puis la fenêtre se ferme.
 * La fenêtre reste dans l'arbre de la page, en position fixe (comme la liste de choix) : elle garde le thème clair / sombre de l'écran.
 *
 * 🔴🔴 (Arno, 14/12/2026) « limiter le choix des minutes entre "00", "15", "30" ou "45", et pour les heures limiter le choix entre 7 et 21. De
 * cette façon il sera plus facile de sélectionner l'heure. » La fenêtre PROPOSE 07 à 21 et les quarts d'heure ; la frappe, les flèches et
 * « Maintenant » restent libres. Une valeur hors de la grille (14:57, 06:30) s'affiche telle quelle, n'est jamais modifiée, et la fenêtre s'ouvre
 * placée sur le créneau le plus proche. `listeComplete` garde la liste d'avant (00 à 23, 00 à 59) — les digicodes (Arno : « NE PAS restreindre »).
 */
const LARGEUR_FENETRE_PX = 176;
const LIGNE_PX = 36;
const LIGNE_DOIGT_PX = 44;
const LIGNES_VISIBLES = 6;
/** Marges de la fenêtre : 2 × 6 px de remplissage, 2 × 1 px de bord, 6 px entre le bouton et les colonnes. */
const AUTOUR_PX = 20;

type Place = PlaceFenetreHeure & { colonnes: number };

/** La place de la fenêtre, mesurée sur le champ (hors rendu : appelée par les gestes et par les écouteurs du défilement). */
function placeDe(champ: HTMLInputElement | null): Place | null {
  if (champ === null || typeof window === 'undefined') return null;
  const r = champ.getBoundingClientRect();
  const doigt = window.matchMedia?.('(pointer: coarse)').matches === true;
  const ligne = doigt ? LIGNE_DOIGT_PX : LIGNE_PX;
  const p = placerFenetreHeure({ top: r.top, bottom: r.bottom, left: r.left }, { largeur: window.innerWidth, hauteur: window.innerHeight },
    { largeur: LARGEUR_FENETRE_PX, hauteur: ligne * (LIGNES_VISIBLES + 1) + AUTOUR_PX });
  /* Des colonnes d'un nombre ENTIER de lignes : leurs défilements restent calés sur les lignes, les heures et les minutes alignées. */
  const lignes = Math.max(2, Math.min(LIGNES_VISIBLES, Math.floor((p.maxHeight - ligne - AUTOUR_PX) / ligne)));
  return { ...p, colonnes: lignes * ligne };
}
const memePlace = (a: Place, b: Place): boolean =>
  a.sens === b.sens && a.left === b.left && a.top === b.top && a.bottom === b.bottom && a.maxHeight === b.maxHeight && a.colonnes === b.colonnes;

/**
 * Fait défiler UNE colonne (jamais la page) pour amener la valeur donnée au milieu — d'un nombre entier de lignes, pour que les deux colonnes
 * restent alignées même quand la valeur est en bout de liste (57, 58, 59 ne peuvent pas être au milieu : la colonne s'arrête à sa fin).
 */
function centrer(colonne: HTMLUListElement | null, valeur: string): void {
  const li = colonne?.querySelector<HTMLElement>(`[data-valeur="${valeur}"]`);
  if (!colonne || !li || li.offsetHeight === 0) return;
  const pas = li.offsetHeight;
  const visibles = Math.max(1, Math.round(colonne.clientHeight / pas));
  const rang = Math.round(li.offsetTop / pas);
  const fin = Math.max(0, colonne.scrollHeight - colonne.clientHeight);
  colonne.scrollTop = Math.max(0, Math.min(fin, (rang - Math.floor((visibles - 1) / 2)) * pas));
}

export function ChampHeure({ valeur, onChange, date, onDate, id, className, desactive = false, invalide = false, libelle, etire = false, donnees,
  listeComplete = false }: {
  /** L'heure « HH:MM », ou '' (aucune). */
  valeur: string;
  /** Reçoit « HH:MM » complète et valide, ou '' quand le champ est vidé — jamais une saisie incomplète. */
  onChange: (heure: string) => void;
  /** Le champ « Date » associé (« AAAA-MM-JJ » ou '') : « Maintenant » le remplit avec la date du jour s'il est vide. */
  date?: string;
  onDate?: (jour: string) => void;
  id?: string;
  /** La classe du champ de l'écran (son allure). */
  className?: string;
  desactive?: boolean;
  invalide?: boolean;
  /** Le nom accessible, quand aucune étiquette `<label>` ne nomme le champ. */
  libelle?: string;
  /** Le champ s'étire dans une rangée (la fenêtre d'une tâche, où il partage sa ligne avec « Effacer l'heure »). */
  etire?: boolean;
  /** Les attributs `data-…` du champ (les repères des épreuves et des écrans). */
  donnees?: Record<string, string>;
  /**
   * 🔴 (14/12/2026) La fenêtre propose les 24 heures et les 60 minutes, comme avant — pour un écran qui peut avoir besoin d'heures hors de 7 à 21
   * (les digicodes : l'heure d'activation d'un nouveau code ; décision d'Arno du 14/12/2026 : « NE PAS restreindre »). Absent : 07 à 21 et les quarts
   * d'heure (la demande d'Arno).
   */
  listeComplete?: boolean;
}) {
  const heuresProposees = listeComplete ? HEURES : HEURES_PROPOSEES;
  const minutesProposees = listeComplete ? MINUTES : MINUTES_PROPOSEES;
  const idFenetre = useId();
  const racine = useRef<HTMLSpanElement | null>(null);
  const saisie = useRef<HTMLInputElement | null>(null);
  const colonneH = useRef<HTMLUListElement | null>(null);
  const colonneM = useRef<HTMLUListElement | null>(null);
  /** Après une flèche, le morceau à resélectionner (comme la case du champ natif). */
  const segmentApres = useRef<'heures' | 'minutes' | null>(null);
  /** Recentrer les colonnes : à l'ouverture et après une frappe — pas après un clic dans une colonne (la valeur y est déjà sous les yeux). */
  const recentrer = useRef(false);

  const [texte, setTexte] = useState(valeur);
  const [emise, setEmise] = useState(valeur);
  const [recue, setRecue] = useState(valeur);
  /* La valeur change de l'extérieur (« Effacer l'heure », un autre type de carte…) : le champ la reprend. Celle qu'il vient d'émettre, non. */
  if (valeur !== recue) {
    setRecue(valeur);
    if (valeur !== emise) { setTexte(valeur); setEmise(valeur); }
  }
  const [ouvert, setOuvert] = useState(false);
  const [doigt, setDoigt] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);

  const emettre = (v: string): void => { setEmise(v); if (v !== valeur) onChange(v); };
  const poser = (v: string): void => { setTexte(v); emettre(v); };
  /**
   * 🔴🔴 (Arno, 14/12/2026 : « une fenêtre de champ grisé ne s'ouvre pas ») — grisé par sa prop OU par son bloc : une nouvelle tâche tient la date et l'heure
   * dans un `<fieldset disabled>` tant que « Rendez-vous » ou « Tâche » n'est pas choisi. CE QU'IL Y AVAIT : la fenêtre s'ouvrait quand même au `pointerdown`
   * (que Chrome envoie à un champ inactif, sans `mousedown` ni focus) ; on pouvait y choisir une heure, et Échap fermait toute la fenêtre de la tâche.
   */
  const inactif = (): boolean => desactive || saisie.current?.matches(':disabled') === true;
  const ouvrir = (): void => {
    if (inactif()) return;
    const p = placeDe(saisie.current);
    if (p === null) return;
    recentrer.current = true;
    setPlace(p); setOuvert(true);
  };
  const fermer = (): void => { setOuvert(false); setDoigt(false); setPlace(null); };

  const changer = (e: ChangeEvent<HTMLInputElement>): void => {
    const brut = e.target.value;
    const t = masquerHeure(brut, brut.length < texte.length);
    setTexte(t);
    if (t === '' || heureValide(t)) emettre(t);
    recentrer.current = true;
  };
  const clavier = (e: KeyboardEvent<HTMLInputElement>): void => {
    const k = e.key;
    if ((k === 'ArrowDown' || k === 'ArrowUp') && e.altKey) { e.preventDefault(); if (k === 'ArrowDown') ouvrir(); else fermer(); return; }
    if (k === 'F4') { e.preventDefault(); if (ouvert) fermer(); else ouvrir(); return; }
    if (k === 'ArrowUp' || k === 'ArrowDown') {
      e.preventDefault();
      const segment = segmentDuCurseur(e.currentTarget.selectionStart);
      segmentApres.current = segment; recentrer.current = true;
      poser(pasHeure(texte, segment, k === 'ArrowUp' ? 1 : -1));
      return;
    }
    if (k === 'Escape' && ouvert) { e.preventDefault(); e.stopPropagation(); fermer(); return; }
    if (k === 'Enter' && ouvert) { e.preventDefault(); fermer(); }
  };
  /* Au doigt, la fenêtre s'ouvre sans le clavier du téléphone ; un second toucher sur le champ rend le clavier, pour taper. */
  const appui = (e: PointerEvent<HTMLInputElement>): void => {
    if (inactif() || e.button > 0) return;
    const auDoigt = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (ouvert) { if (auDoigt && doigt) setDoigt(false); return; }
    if (auDoigt) setDoigt(true);
    ouvrir();
  };
  /* Quitter le composant (Tab, clic ailleurs) : la fenêtre se ferme, une saisie incomplète reprend la dernière valeur. */
  const quitter = (e: FocusEvent<HTMLSpanElement>): void => {
    if (racine.current?.contains(e.relatedTarget as Node | null)) return;
    if (ouvert && !doigt) fermer();
    if (texte !== '' && !heureValide(texte)) setTexte(valeur);
  };
  const choisir = (morceau: 'h' | 'm', v: string): void => {
    const { h, m } = morceauxHeure(texte);
    poser(morceau === 'h' ? `${v}:${m ?? '00'}` : `${h ?? '00'}:${v}`);
  };
  const maintenant = (): void => {
    const n = maintenantParis();
    poser(n.heure);
    if (onDate !== undefined && (date ?? '') === '') onDate(n.jour);
    const auDoigt = doigt;
    fermer();
    if (!auDoigt) saisie.current?.focus();
  };

  useLayoutEffect(() => {
    const segment = segmentApres.current;
    if (segment === null) return;
    segmentApres.current = null;
    saisie.current?.setSelectionRange(segment === 'heures' ? 0 : 3, segment === 'heures' ? 2 : 5);
  }, [texte]);
  useLayoutEffect(() => {
    if (!ouvert || place === null || !recentrer.current) return;
    recentrer.current = false;
    const { h, m } = morceauxHeure(texte);
    const repli = h === null || m === null ? maintenantParis().heure : null;
    // 🔴 (14/12/2026) la place : le créneau proposé le plus proche (14:57 → 15:00, 06:30 → 07:00) — la valeur elle-même n'est jamais touchée
    const cible = `${h ?? repli?.slice(0, 2) ?? '00'}:${m ?? repli?.slice(3, 5) ?? '00'}`;
    const creneau = creneauLePlusProche(cible, heuresProposees, minutesProposees);
    centrer(colonneH.current, creneau.slice(0, 2));
    centrer(colonneM.current, creneau.slice(3, 5));
  }, [ouvert, place, texte, heuresProposees, minutesProposees]);
  useEffect(() => {
    if (!ouvert) return;
    const placer = (): void => { const p = placeDe(saisie.current); if (p !== null) setPlace((a) => (a !== null && memePlace(a, p) ? a : p)); };
    const dehors = (e: MouseEvent | TouchEvent): void => {
      if (racine.current && !racine.current.contains(e.target as Node)) { setOuvert(false); setDoigt(false); setPlace(null); }
    };
    window.addEventListener('scroll', placer, true);
    window.addEventListener('resize', placer);
    document.addEventListener('mousedown', dehors);
    document.addEventListener('touchstart', dehors);
    return () => {
      window.removeEventListener('scroll', placer, true);
      window.removeEventListener('resize', placer);
      document.removeEventListener('mousedown', dehors);
      document.removeEventListener('touchstart', dehors);
    };
  }, [ouvert]);

  const { h: hChoisie, m: mChoisie } = morceauxHeure(texte);
  const style: CSSProperties | undefined = place === null ? undefined : {
    position: 'fixed', left: place.left, width: LARGEUR_FENETRE_PX, maxHeight: place.maxHeight,
    ...(place.sens === 'bas' ? { top: place.top } : { bottom: place.bottom }),
  };
  const bouton = (
    <button type="button" className="chm-maintenant" onClick={maintenant} data-maintenant={place?.sens === 'bas' ? 'haut' : 'bas'}>Maintenant</button>
  );
  return (
    <span className={`chm${etire ? ' chm--etire' : ''}`} ref={racine} onBlur={quitter} data-champ-heure-commun="">
      <style>{CSS_CHAMP_HEURE}</style>
      <input ref={saisie} id={id} type="text" inputMode={doigt ? 'none' : 'numeric'} autoComplete="off" spellCheck={false} size={5} maxLength={5}
        className={`chm-saisie${className ? ` ${className}` : ''}`} value={texte} placeholder="--:--" disabled={desactive}
        role="combobox" aria-haspopup="dialog" aria-expanded={ouvert} aria-controls={ouvert ? idFenetre : undefined} aria-autocomplete="none"
        aria-invalid={invalide || undefined} aria-label={libelle}
        onChange={changer} onKeyDown={clavier} onPointerDown={appui} {...donnees} />
      <svg className="chm-horloge" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8 4.4V8l2.6 1.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      {ouvert && place !== null && (
        <div className={`chm-fenetre chm-fenetre--${place.sens}`} id={idFenetre} role="dialog" aria-label="Choisir l’heure" style={style}
          data-fenetre-heure={place.sens} data-grille={listeComplete ? 'complete' : 'quarts'}
          onMouseDown={(e) => e.preventDefault()} onClick={(e) => e.preventDefault()}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermer(); saisie.current?.focus(); } }}>
          {place.sens === 'bas' && bouton}
          <div className="chm-colonnes">
            <ul className="chm-colonne" role="listbox" aria-label="Heures" ref={colonneH} style={{ maxHeight: place.colonnes }} data-colonne-heures="">
              {heuresProposees.map((x) => (
                <li key={x} role="option" aria-selected={x === hChoisie} data-valeur={x} onClick={() => choisir('h', x)}>{x}</li>
              ))}
            </ul>
            <ul className="chm-colonne" role="listbox" aria-label="Minutes" ref={colonneM} style={{ maxHeight: place.colonnes }} data-colonne-minutes="">
              {minutesProposees.map((x) => (
                <li key={x} role="option" aria-selected={x === mChoisie} data-valeur={x} onClick={() => choisir('m', x)}>{x}</li>
              ))}
            </ul>
          </div>
          {place.sens === 'haut' && bouton}
        </div>
      )}
    </span>
  );
}

/* Le champ garde les classes de son écran (son allure) ; ces règles n'ajoutent que la place de l'horloge et l'étirement dans sa boîte.
   La fenêtre : les jetons de l'interface (clair / sombre), la sélection verte de la liste de choix, des lignes de 44 px au doigt. */
export const CSS_CHAMP_HEURE = `
.chm{position:relative;display:inline-flex;align-items:stretch;min-width:0;max-width:100%;vertical-align:middle}
.chm--etire{flex:1 1 auto}
.chm>input.chm-saisie.chm-saisie{flex:1 1 auto;min-width:0;width:100%;padding-right:30px;font-variant-numeric:tabular-nums}
.chm-horloge{position:absolute;right:9px;top:50%;width:14px;height:14px;margin-top:-7px;color:var(--color-svv-muted);pointer-events:none}
.chm-fenetre{z-index:1000;box-sizing:border-box;display:flex;flex-direction:column;gap:6px;padding:6px;overflow:hidden;
  background:var(--color-svv-surface);border:1px solid var(--color-svv-line-strong);border-radius:10px;
  box-shadow:0 18px 40px -16px color-mix(in srgb, var(--color-svv-ink) 30%, transparent);color:var(--color-svv-ink);font-size:.9rem;font-weight:400}
.chm-maintenant{flex:0 0 auto;min-height:36px;margin:0;padding:0 10px;border:1px solid var(--color-svv-line-strong);border-radius:8px;
  background:var(--color-svv-field);color:var(--color-svv-ink);font:inherit;font-weight:700;cursor:pointer}
.chm-maintenant:hover{border-color:var(--color-svv-red);color:var(--color-svv-red)}
.chm-maintenant:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:1px}
.chm-colonnes{flex:1 1 auto;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:4px}
.chm-colonne{position:relative;margin:0;padding:0;list-style:none;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin}
.chm-colonne>li{display:flex;align-items:center;justify-content:center;min-height:36px;margin:0;padding:0;border-radius:8px;cursor:pointer;
  font-variant-numeric:tabular-nums;list-style:none}
.chm-colonne>li:hover{background:var(--color-svv-field)}
.chm-colonne>li[aria-selected="true"]{background:var(--color-svv-green-soft);color:var(--color-svv-green-ink);font-weight:700}
@media (pointer:coarse){.chm-maintenant,.chm-colonne>li{min-height:44px}}
`;

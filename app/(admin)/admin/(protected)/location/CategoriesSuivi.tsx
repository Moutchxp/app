'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
import {
  chargerVersion, compteursCategories, legendeDeLaCategorie, memeConfig, PALETTE, phraseDeplacement, resumeChangements, vocabulaire,
  type Categorie, type CleSuiviCategories, type ConfigCategories, type Position, type Vocabulaire,
} from '../../../../lib/suivis/categoriesSuivi';
import {
  ajouterSegment, analyser, brouillonDepuisConfig, configDepuisBrouillon, corrections, idNeuf, lignesDuSegment, majSegment, periodeSegment, placesPlus,
  supprimerSegment, texteProbleme, type Brouillon, type Cote, type Probleme, type Segment,
} from '../../../../lib/suivis/brouillonPeriodes';

/**
 * ══ 🔴🔴 PARAMÈTRES LOCATION › SUIVIS › « CATÉGORIES ET PÉRIODES » — L'ÉDITEUR (Arno, 03/12/2026 ; refonte « début et fin dans chaque bloc ») ═══════════════
 * « modifier directement le début et la fin de la période d'une catégorie ; un « + » entre chaque catégorie et au début et à la fin de la frise pour ajouter une
 * catégorie où il veut ; toute incohérence (trou = jours sans catégorie, chevauchement = jours dans deux catégories) est signalée et rend la validation
 * impossible. »
 *   · LE BROUILLON (`brouillonPeriodes`) : chaque catégorie a son début et sa fin, de son côté de la date anniversaire ; il peut être incohérent pendant la
 *     saisie — tout est signalé en direct : TROU (zone grise hachurée), CHEVAUCHEMENT (zone rouge hachurée), champ vide / fin avant le début / catégorie qui
 *     franchit la date / nom vide ou en double (champ rouge, la raison dessous). « Corriger » PROPOSE (aperçu), n'agit qu'au clic.
 *   · UN SEUL bouton de validation : « Enregistrer », au pied de la fenêtre (`onEtat`) — grisé tant qu'il reste une erreur, avec la liste cliquable.
 *   · Le brouillon cohérent devient la liste de coupures (`configDepuisBrouillon`) ; le serveur et la base la revérifient (les verrous d'avant, intacts).
 */
const API_LECTURE = '/api/admin/location';
const API_SUIVIS = '/api/admin/location/suivis';

interface Lecture {
  config: ConfigCategories; version: number; valideLe: string | null; validePar: string | null; disponible: boolean;
  origine: ConfigCategories; versions: { version: number; motif: string; valideLe: string; validePar: string; config: ConfigCategories }[];
  positions: Position[]; aujourdhui: string; seuilAJour: number; echeanceMoisJour: string | null;
}
/** Une erreur de la liste (au pied et dans la carte) : son texte, et le geste qui fait défiler jusqu'à son champ. */
export interface ErreurListe { texte: string; aller?: () => void }
/** Ce que la carte dit au pied de la fenêtre (« Enregistrer » : actif dès un brouillon cohérent, grisé avec la liste des erreurs sinon). */
export interface EtatCategories { change: boolean; erreurs: ErreurListe[]; ouvrirConfirmation: () => void }

export function AideI({ id, titre, children }: { id: string; titre: string; children: ReactNode }) {
  const [ouvert, setOuvert] = useState(false);
  const bulle = useRef<HTMLSpanElement | null>(null);
  // la bulle reste DANS la carte (jamais coupée par le bord de la fenêtre) : décalée vers la gauche si elle déborde à droite
  useLayoutEffect(() => {
    const b = bulle.current; if (!ouvert || b === null) return;
    b.style.left = '0px';
    const cadre = b.closest('.cat-carte')?.getBoundingClientRect(); const r = b.getBoundingClientRect();
    if (cadre !== undefined && r.right > cadre.right - 8) b.style.left = `${Math.min(0, cadre.right - 8 - r.right)}px`;
  }, [ouvert]);
  return (
    <span className="cat-aide">
      <button type="button" className="cat-i" aria-expanded={ouvert} aria-controls={id} aria-label={`Aide : ${titre}`} onClick={() => setOuvert((o) => !o)} data-aide={id}>i</button>
      {ouvert && <span id={id} role="note" className="cat-bulle" data-bulle={id} ref={bulle}>{children}</span>}
    </span>
  );
}


/** Un champ de jours : vide = à renseigner ; le texte brut est gardé tant qu'il n'est pas un entier (la raison sous le champ). */
function ChampJours({ champ, valeur, onValeur, erreur, libelle }: { champ: string; valeur: number | null; onValeur: (v: number | null, brut: string) => void; erreur?: string; libelle: string }) {
  const [brut, setBrut] = useState<string | null>(null);
  const affiche = brut ?? (valeur === null || valeur === Infinity ? '' : String(valeur));
  const illisible = brut !== null && brut.trim() !== '' && !/^\d+$/.test(brut.trim());
  return (
    <span className="cat-champ-jours">
      <input className={`pls-saisie cat-jours${erreur !== undefined || illisible ? ' cat-saisie--erreur' : ''}`} type="text" inputMode="numeric" value={affiche} aria-label={libelle}
        aria-invalid={erreur !== undefined || illisible} data-champ={champ} onClick={(e) => e.stopPropagation()}
        onChange={(e) => { const t = e.target.value; setBrut(t); onValeur(t.trim() === '' ? null : /^\d+$/.test(t.trim()) ? Number(t.trim()) : null, t); }}
        onBlur={() => { if (!illisible) setBrut(null); }} />
    </span>
  );
}

/** La période d'une catégorie, ÉDITABLE (dans son bloc de la frise ET dans sa fiche) : « du [0] au [45] jours avant la date », « dépassée de [1] à [29] jours ». */
function PeriodeEditable({ s, extremite, v, erreurs, onMaj }: {
  s: Segment; extremite: boolean; v: Vocabulaire; erreurs: ReadonlyMap<string, string>; onMaj: (x: Partial<Segment>) => void;
}) {
  const ep = erreurs.get(`proche.${s.id}`); const el = erreurs.get(`loin.${s.id}`);
  const sansLimite = s.loin === Infinity;
  const proche = <ChampJours champ={`proche.${s.id}`} valeur={s.proche} erreur={ep} libelle={`${s.nom} : début`} onValeur={(x) => onMaj({ proche: x })} />;
  const loin = <ChampJours champ={`loin.${s.id}`} valeur={s.loin} erreur={el} libelle={`${s.nom} : fin`} onValeur={(x) => onMaj({ loin: x })} />;
  const dep = v.repere === 'Échéance' ? 'échéance dépassée' : 'dépassée';
  return (
    <span className="cat-periode-edit" data-periode={s.id}>
      {s.cote === 'avant'
        // 🔴 (Arno, 03/12/2026) les deux champs CÔTE À CÔTE, sur une seule ligne (jamais l'un sous l'autre)
        // 🔴 (Arno, 04/12/2026) dans le sens du temps : le début (le plus loin de la date) à gauche, la fin à droite — « de [45] à [0] jours avant la date »
        ? (sansLimite ? <><span className="cat-paire" data-paire={s.id}>de {proche} jours ou plus</span> avant {v.laDate}</>
          : <><span className="cat-paire" data-paire={s.id}>de {loin} à {proche}</span> jours avant {v.laDate}</>)
        // 🔴 (04/12/2026) « échéance dépassée » peut passer à la ligne ; les champs et leurs mots restent ensemble (jamais hors du bloc)
        : <>{dep} <span className="cat-paire" data-paire={s.id}>de {proche} {sansLimite ? 'jours ou plus' : <>à {loin}</>}</span> {sansLimite ? '' : 'jours'}</>}
      {extremite && <label className="cat-sans-limite" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={sansLimite} data-sans-limite={s.id}
        onChange={(e) => onMaj({ loin: e.target.checked ? Infinity : null })} /> sans limite</label>}
      {ep !== undefined && <span className="pls-erreur" role="alert" data-erreur-champ={`proche.${s.id}`}>{ep}</span>}
      {el !== undefined && <span className="pls-erreur" role="alert" data-erreur-champ={`loin.${s.id}`}>{el}</span>}
    </span>
  );
}

/** Une zone de trou (grise hachurée) ou de chevauchement (rouge hachurée), à sa place, avec « Corriger » qui propose — n'agit qu'au clic. */
function ZoneProbleme({ b, p, i, v, positions, onAppliquer }: { b: Brouillon; p: Probleme; i: number; v: Vocabulaire; positions: readonly Position[]; onAppliquer: (x: Brouillon) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const cs = corrections(b, p, v);
  const n = positions.filter((x) => !('etat' in x) && (p.cote === 'avant' ? x.r >= 0 && x.r >= p.de && x.r <= p.a : x.r < 0 && -x.r >= p.de && -x.r <= p.a)).length;
  return (
    <div className={`cat-zone cat-zone--${p.sorte}`} data-probleme={i} data-probleme-sorte={p.sorte} role="alert">
      <p className="cat-zone-texte">{texteProbleme(b, p, v)}{p.sorte === 'trou' && n > 0 ? ` (${n} ligne${n > 1 ? 's' : ''} sans catégorie)` : ''}</p>
      {cs.length > 0 && <button type="button" className="svv-btn svv-btn-outline gst-btn cat-petit" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)} data-corriger={i}>Corriger…</button>}
      {ouvert && (
        <ul className="cat-propositions" data-propositions={i}>{cs.map((c, k) => (
          <li key={k}><span className="cat-apercu">Aperçu : {c.apercu}</span>
            <button type="button" className="svv-btn svv-btn-primary gst-btn cat-petit" onClick={() => { onAppliquer(c.brouillon); setOuvert(false); }} data-appliquer={`${i}.${k}`}>{c.libelle}</button></li>))}</ul>)}
    </div>
  );
}

/**
 * 🔴🔴 (Arno, 03/12/2026) « Arno préfère le DÉFILEMENT HORIZONTAL » : une barre visible, des flèches ‹ › aux bords quand il y a du contenu caché ; au départ, le
 * repère « Date anniversaire » visible et le début de la frise atteignable ; les deux frises défilent ENSEMBLE, calées sur leur repère (même endroit à l'écran).
 */
export interface DefilementCommun { inscrire: (mode: string, el: HTMLDivElement | null) => void; suivre: (mode: string) => void }
export function useDefilementCommun(): DefilementCommun {
  const els = useRef(new Map<string, HTMLDivElement>());
  const verrou = useRef(false);
  const mur = (el: HTMLDivElement): number => (el.querySelector('[data-mur]') as HTMLElement | null)?.offsetLeft ?? 0;
  return {
    inscrire: (mode, el) => {
      if (el === null) { els.current.delete(mode); return; }
      if (els.current.get(mode) === el) return;
      els.current.set(mode, el);
      // la position de départ : le repère au premier tiers (le début de la frise atteignable à gauche) ; une seconde frise se cale sur la première
      // l'espace à garder à gauche du repère : celui de la frise qui a le plus de contenu avant lui (son premier élément entier), au plus les deux tiers
      const espace = (x: HTMLDivElement): number => {
        const premier = (x.querySelector('[data-bloc], [data-plus]') as HTMLElement | null)?.offsetLeft ?? 0;
        return Math.min(mur(x) - premier + 12, (x.clientWidth * 2) / 3);
      };
      const rel = Math.max(...[...els.current.values()].map(espace));
      for (const x of els.current.values()) x.scrollLeft = Math.max(0, mur(x) - rel);
    },
    suivre: (mode) => {
      if (verrou.current) return;
      const src = els.current.get(mode); if (src === undefined) return;
      verrou.current = true;
      for (const [m, el] of els.current) if (m !== mode) el.scrollLeft = src.scrollLeft - mur(src) + mur(el);
      requestAnimationFrame(() => { verrou.current = false; });
    },
  };
}
function BandeDefilante({ mode, defile, children }: { mode: string; defile?: DefilementCommun; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [bords, setBords] = useState({ gauche: false, droite: false });
  // l'état ne change QUE si un bord change (jamais de rendu en boucle)
  const mesurer = (): void => {
    const el = ref.current; if (el === null) return;
    const g = el.scrollLeft > 2; const d = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setBords((x) => (x.gauche === g && x.droite === d ? x : { gauche: g, droite: d }));
  };
  useLayoutEffect(() => { defile?.inscrire(mode, ref.current); mesurer(); return () => defile?.inscrire(mode, null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = ref.current; if (el === null || typeof ResizeObserver === 'undefined') return undefined;
    const o = new ResizeObserver(() => mesurer()); o.observe(el); if (el.firstElementChild !== null) o.observe(el.firstElementChild);
    return () => o.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pas = (sens: number) => ref.current?.scrollBy({ left: sens * Math.max(160, (ref.current?.clientWidth ?? 400) * 0.6), behavior: 'smooth' });
  return (
    <div className="cat-bande">
      {bords.gauche && <button type="button" className="cat-fleche cat-fleche--gauche" onClick={() => pas(-1)} aria-label="Faire défiler vers la gauche" data-fleche="gauche">‹</button>}
      <div className="cat-defile" ref={ref} onScroll={() => { mesurer(); defile?.suivre(mode); }} data-defile={mode}>{children}</div>
      {bords.droite && <button type="button" className="cat-fleche cat-fleche--droite" onClick={() => pas(1)} aria-label="Faire défiler vers la droite" data-fleche="droite">›</button>}
    </div>
  );
}

function Frise({ titre, b, autre, positions, v, mode, selection, onSelection, onMaj, onPlus, erreurs, problemes, onAppliquer, defile }: {
  /** 🔴 (03/12/2026) le défilement partagé des deux frises (calées sur leur repère) */ defile?: DefilementCommun;
  titre: string; b: Brouillon; autre: Brouillon; positions: readonly Position[]; v: Vocabulaire; mode: 'actuelle' | 'modifiee';
  selection: string | null; onSelection?: (id: string) => void; onMaj?: (id: string, x: Partial<Segment>) => void; onPlus?: (index: number, cote: Cote) => void;
  erreurs: ReadonlyMap<string, string>; problemes: readonly Probleme[]; onAppliquer?: (x: Brouillon) => void;
}) {
  const n = b.segments.length;
  const iMur = (() => { const i = b.segments.findIndex((s) => s.cote === 'avant'); return i < 0 ? n : i; })();
  const idsAutre = new Set(autre.segments.map((s) => s.id));
  // la place de chaque problème dans la frise (entre ses deux voisines, sinon au bout de son côté)
  const place = (p: Probleme): number => {
    const ia = p.avant === undefined ? -1 : b.segments.findIndex((s) => s.id === p.avant);
    const ib = p.apres === undefined ? -1 : b.segments.findIndex((s) => s.id === p.apres);
    if (ia >= 0 && ib >= 0 && Math.abs(ia - ib) === 1) return Math.max(ia, ib);
    if (ib >= 0 && ia < 0) return iMur;                                 // un trou au début d'un côté : contre la date
    if (ia >= 0 && ib < 0) return p.cote === 'avant' ? n : 0;          // un trou au bout d'un côté : à l'extrémité
    return p.cote === 'avant' ? n : iMur;
  };
  const plus = (i: number, cote: Cote) => onPlus === undefined ? null : (
    <button key={`p${i}${cote}`} type="button" className="cat-plus" onClick={() => onPlus(i, cote)} title="Ajouter une catégorie ici" aria-label={`Ajouter une catégorie ici (${cote === 'avant' ? `avant ${v.laDate}` : 'après la date'})`} data-plus={`${i}.${cote}`}>+</button>);
  const zones = (i: number, cote: Cote) => mode === 'actuelle' || onAppliquer === undefined ? null
    : problemes.map((p, k) => ({ p, k })).filter(({ p }) => place(p) === i && p.cote === cote).map(({ p, k }) => <ZoneProbleme key={`z${k}`} b={b} p={p} i={k} v={v} positions={positions} onAppliquer={onAppliquer} />);
  const largeur = (s: Segment): number => (s.proche === null || s.loin === null ? 20 : s.loin === Infinity ? 40 : Math.min(120, Math.max(8, s.loin - s.proche + 1)));
  // 🔴🔴 (Arno, 04/12/2026) LE SENS DU TEMPS : à GAUCHE le plus tôt dans le cycle (« À venir »), puis « Alerte / À faire », le repère, à DROITE « Dépassé ».
  //    Les éléments sont rangés dans l'ordre de l'axe (le plus dépassé d'abord), puis chaque moitié est retournée : « avant » à gauche, « après » à droite
  const avantLaDate: ReactNode[] = []; const apresLaDate: ReactNode[] = [];
  const pousser = (cote: Cote, x: ReactNode[]) => (cote === 'apres' ? apresLaDate : avantLaDate).push(...x.filter(Boolean));
  for (let i = 0; i <= n; i += 1) {
    if (i === iMur) { pousser('apres', [zones(i, 'apres'), plus(i, 'apres')].flat()); pousser('avant', [zones(i, 'avant'), plus(i, 'avant')].flat()); }
    else { const cote: Cote = i < iMur ? 'apres' : 'avant'; pousser(cote, [zones(i, cote), plus(i, cote)].flat()); }
    if (i === n) break;
    const s = b.segments[i];
    const nouvelle = mode === 'modifiee' && !idsAutre.has(s.id);
    const supprimee = mode === 'actuelle' && !idsAutre.has(s.id);
    const nb = lignesDuSegment(positions, s);
    const extremite = (s.cote === 'apres' && i === 0) || (s.cote === 'avant' && i === n - 1);
    const enErreur = erreurs.has(`proche.${s.id}`) || erreurs.has(`loin.${s.id}`) || erreurs.has(`nom.${s.id}`);
    pousser(s.cote, [
      <div key={s.id} className={`cat-bloc cat-teinte--${s.couleur}${nouvelle ? ' cat-bloc--nouvelle' : ''}${supprimee ? ' cat-bloc--supprimee' : ''}${enErreur ? ' cat-bloc--erreur' : ''}${selection === s.id ? ' cat-bloc--choisi' : ''}`}
        style={{ flexGrow: largeur(s) }} data-bloc={s.id} data-bloc-nombre={nb}>
        <button type="button" className="cat-bloc-nom" onClick={onSelection === undefined ? undefined : () => onSelection(s.id)} disabled={onSelection === undefined}
          aria-pressed={selection === s.id} title="Ouvrir la fiche de cette catégorie">{s.nom.trim() === '' ? 'Nouvelle catégorie' : s.nom}</button>
        {mode === 'modifiee' && onMaj !== undefined
          ? <PeriodeEditable s={s} extremite={extremite} v={v} erreurs={erreurs} onMaj={(x) => onMaj(s.id, x)} />
          : <span className="cat-bloc-periode" data-bloc-periode>{periodeSegment(s, v)}</span>}
        <span className="cat-bloc-nombre">{nb} ligne{nb > 1 ? 's' : ''}</span>
        {nouvelle && <span className="cat-marque" data-marque="nouvelle">nouvelle</span>}
        {supprimee && <span className="cat-marque" data-marque="supprimee">supprimée</span>}
      </div>]);
  }
  return (
    <div className={`cat-frise cat-frise--${mode}`} data-frise={mode}>
      <p className="cat-frise-titre">{titre}</p>
      <BandeDefilante mode={mode} defile={defile}>
        <div className="cat-axe">
          <div className="cat-moitie cat-moitie--avant" data-moitie="avant">{[...avantLaDate].reverse()}</div>
          <span className="cat-mur-repere" data-mur>{v.repere}</span>
          <div className="cat-moitie cat-moitie--apres" data-moitie="apres">{[...apresLaDate].reverse()}</div>
        </div>
      </BandeDefilante>
      <p className="cat-legende-axe"><span>← date encore loin</span><span>{v.repere} (limite fixe)</span><span>{v.repere === 'Échéance' ? 'échéance dépassée' : 'date anniversaire dépassée'} →</span></p>
      <p className="cat-fleche-temps" aria-hidden="true" data-fleche-temps>le temps passe →</p>
    </div>
  );
}

export function CarteCategoriesSuivi({ suivi, onEtat, onEnregistre }: {
  suivi: CleSuiviCategories;
  /** le pied de la fenêtre : « Enregistrer » actif dès un brouillon cohérent (UN seul bouton de validation) */
  onEtat?: (e: EtatCategories | null) => void;
  /** après un enregistrement réussi (le pied enregistre ensuite les autres réglages modifiés, s'il y en a) */
  onEnregistre?: () => void;
}) {
  const [lu, setLu] = useState<Lecture | null>(null);
  const [erreurLecture, setErreurLecture] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [b, setB] = useState<Brouillon | null>(null);
  const [motif, setMotif] = useState('modification dans l’éditeur');
  const [selection, setSelection] = useState<string | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const racine = useRef<HTMLElement | null>(null);
  const defile = useDefilementCommun();
  useEffect(() => {
    let vivant = true;
    fetch(`${API_LECTURE}?categoriesSuivi=${suivi}&v=${version}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: Lecture; motif?: string }>)
      .then((x) => {
        if (!vivant) return;
        if (x.etat === 'ok' && x.data !== undefined && x.data.config !== undefined && Array.isArray(x.data.positions)) {
          setLu(x.data); setB(brouillonDepuisConfig(x.data.config)); setMotif('modification dans l’éditeur');
        } else setErreurLecture(x.motif ?? 'Lecture impossible.');
      })
      .catch(() => { if (vivant) setErreurLecture('Lecture impossible : le serveur n’a pas répondu.'); });
    return () => { vivant = false; };
  }, [suivi, version]);
  const actuel = lu === null ? null : brouillonDepuisConfig(lu.config);
  const v = lu === null ? null : vocabulaire(suivi, { seuilAJour: lu.seuilAJour, echeanceMoisJour: lu.echeanceMoisJour });
  const analyse = b === null ? { erreurs: [], problemes: [] } : analyser(b);
  const cfg = b === null || lu === null ? null : configDepuisBrouillon(b, lu.config);
  const change = b !== null && actuel !== null && JSON.stringify(b) !== JSON.stringify(actuel);
  const aller = (sel: string) => () => {
    const el = racine.current?.querySelector(sel) as HTMLElement | null;
    el?.scrollIntoView?.({ block: 'center', behavior: typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    (el?.matches('input') ? el : el?.querySelector('input,button') as HTMLElement | null)?.focus?.({ preventScroll: true });
  };
  const liste: { texte: string; aller?: () => void }[] = b === null || v === null ? [] : [
    ...analyse.erreurs.map((e) => ({ texte: e.message, aller: aller(e.champ.startsWith('nom.') ? `[data-bloc="${e.champ.slice(4)}"], [data-etat="${e.champ.slice(4)}"]` : `[data-champ="${e.champ}"]`) })),
    ...analyse.problemes.map((p, i) => ({ texte: texteProbleme(b, p, v), aller: aller(`[data-probleme="${i}"]`) })),
  ];
  const cleListe = liste.map((x) => x.texte).join('|');
  useEffect(() => {
    if (onEtat === undefined) return;
    onEtat(lu === null || !lu.disponible ? null : { change, erreurs: liste, ouvrirConfirmation: () => setConfirmer(true) });
  }, [change, cleListe, lu]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onEtat?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  if (lu === null || b === null || actuel === null || v === null) return <p className="plo-muet" role="status">{erreurLecture ?? 'Lecture des catégories…'}</p>;

  const erreursChamp = new Map(analyse.erreurs.map((e) => [e.champ, e.message] as const));
  const maj = (x: Brouillon): void => { setB(x); setMessage(null); };
  const choisiSeg = selection === null ? null : b.segments.find((s) => s.id === selection) ?? null;
  const choisiEtat = selection === null ? null : b.etats.find((s) => s.id === selection) ?? null;
  const choisi: Categorie | null = choisiSeg ?? choisiEtat;
  const majCategorie = (x: Partial<Categorie>): void => {
    if (choisi === null) return;
    maj({ ...b, segments: b.segments.map((s) => (s.id === choisi.id ? { ...s, ...x } : s)), etats: b.etats.map((s) => (s.id === choisi.id ? { ...s, ...x, id: s.id } : s)) });
  };
  const resume = cfg === null ? null : resumeChangements(lu.positions, lu.config, cfg);
  const resumeTexte: ReactNode = resume === null ? <p className="plo-note" data-resume-indisponible>Le résumé des lignes qui changent de catégorie s’affichera quand il ne restera plus d’erreur.</p>
    : resume.deplacements.length === 0
      ? <p className="plo-note" data-resume-vide>Aucune ligne ne change de catégorie{change ? ' (noms, couleurs, légendes ou pastilles seulement).' : '.'}</p>
      : <ul className="cat-resume" data-resume>{resume.deplacements.map((d) => <li key={`${d.de}-${d.vers}`}>{phraseDeplacement(d, lu.config, cfg!)}</li>)}</ul>;
  const valider = async (): Promise<void> => {
    if (cfg === null) return;
    setEnvoi(true); setMessage(null);
    try {
      const r = await fetch(API_SUIVIS, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' }, body: JSON.stringify({ action: 'categories', suivi, config: cfg, motif }) });
      const x = await r.json().catch(() => ({})) as { etat?: string; version?: number; motif?: string };
      if (x.etat === 'ok') { setConfirmer(false); setSelection(null); setMessage({ ok: true, texte: `Enregistré ✓ — catégories et périodes, version ${x.version}, au journal des réglages.` }); setVersion((n) => n + 1); onEnregistre?.(); return; }
      setMessage({ ok: false, texte: x.motif ?? 'Enregistrement refusé : rien n’est enregistré.' }); setConfirmer(false);
    } catch { setMessage({ ok: false, texte: 'Enregistrement impossible : le serveur n’a pas répondu. Rien n’est enregistré.' }); setConfirmer(false); } finally { setEnvoi(false); }
  };
  const jeter = (): void => { setB(brouillonDepuisConfig(lu.config)); setSelection(null); setMotif('modification dans l’éditeur'); setMessage(null); };
  const charger = (c: ConfigCategories, m: string): void => { setB(brouillonDepuisConfig(chargerVersion(c, lu.config))); setSelection(null); setMotif(m); setMessage(null); };
  const ajouter = (index: number, cote: Cote): void => {
    const id = idNeuf(b);
    maj(ajouterSegment(b, index, cote, { id, nom: '', couleur: 'faites', legende: true, pastille: false }));
    setSelection(id);
  };
  const iSel = choisiSeg === null ? -1 : b.segments.findIndex((s) => s.id === choisiSeg.id);
  const extremiteSel = choisiSeg !== null && ((choisiSeg.cote === 'apres' && iSel === 0) || (choisiSeg.cote === 'avant' && iSel === b.segments.length - 1));
  const legende = (() => { if (cfg === null || choisi === null) return null; try { return legendeDeLaCategorie(cfg, choisi.id, v); } catch { return null; } })();

  return (
    <section className="pls-carte cat-carte" data-carte-suivi="categories" aria-labelledby={`cat-titre-${suivi}`} ref={racine}>
      <style href="svv-categories-suivi" precedence="default">{CSS_CATEGORIES}</style>
      <h3 id={`cat-titre-${suivi}`} className="pls-titre">Catégories et périodes
        <AideI id={`cat-aide-${suivi}`} titre="mode d’emploi des catégories et périodes">
          Chaque catégorie a un début et une fin, en jours par rapport à la {v.reference.toLowerCase()} : tapez-les dans son bloc. Pour ajouter une catégorie, cliquez sur
          un « + » à l’endroit voulu. Les jours ne peuvent appartenir qu’à une seule catégorie et aucun jour ne doit rester sans catégorie : les trous et chevauchements
          s’affichent hachurés et empêchent d’enregistrer. Rien n’est appliqué avant « Enregistrer ».
        </AideI>
      </h3>
      <p className="plo-note">Les bandes de l’écran du suivi : la période de chacune autour de la {v.reference.toLowerCase()}, sa couleur, sa légende et ce qui compte dans la pastille. Vos modifications restent un <strong>brouillon</strong> jusqu’à « Enregistrer », en bas de la fenêtre.
        {' '}<span className="plo-muet">Version {lu.version}{lu.valideLe !== null ? ` — enregistrée par ${lu.validePar}` : ''}.</span></p>
      {!lu.disponible && <p className="plo-erreur" role="alert">Mise à jour de la base à appliquer (migration 544) : la configuration affichée est celle de départ ; rien ne pourra être enregistré.</p>}
      {/* 🔴 (Arno, 03/12/2026) en HAUT la configuration enregistrée (pour comparer), DESSOUS le brouillon avec ses champs et ses « + » */}
      <Frise titre="La configuration enregistrée" b={actuel} autre={b} positions={lu.positions} v={v} mode="actuelle" selection={null} erreurs={new Map()} problemes={[]} defile={defile} />
      <Frise titre={change ? 'Votre brouillon (pas encore enregistré)' : 'Votre brouillon (identique — tapez le début et la fin dans chaque bloc)'} b={b} autre={actuel} positions={lu.positions} v={v} mode="modifiee"
        selection={selection} onSelection={setSelection} onMaj={(id, x) => maj(majSegment(b, id, x))} onPlus={ajouter}
        erreurs={erreursChamp} problemes={analyse.problemes} onAppliquer={maj} defile={defile} />
      <div className="cat-etats" data-etats>
        {b.etats.map((e) => (
          <button type="button" key={e.id} className={`cat-etat cat-teinte--${e.couleur}${selection === e.id ? ' cat-bloc--choisi' : ''}`} onClick={() => setSelection(e.id)}
            aria-pressed={selection === e.id} data-etat={e.id}>
            <span aria-hidden="true">🔒</span> {e.nom} <span className="cat-etat-nombre">{compteursCategories(lu.positions, lu.config).par[e.id]}</span></button>))}
        <span className="plo-muet">Catégories sans période
          <AideI id={`cat-aide-etats-${suivi}`} titre="catégories sans période">
            Elles ne dépendent pas d’une date : une ligne « {b.etats.find((x) => x.id === 'a_jour')?.nom} » ou « {b.etats.find((x) => x.id === 'date_a_renseigner')?.nom} » y reste quel que soit le délai.
          </AideI></span>
      </div>

      {choisi !== null && (
        <div className="cat-edition" data-edition={choisi.id}>
          <p className="cat-edition-titre">{choisiEtat !== null ? <><span aria-hidden="true">🔒</span> « {choisi.nom} » — catégorie sans période</>
            : <>« {choisi.nom.trim() === '' ? 'Nouvelle catégorie' : choisi.nom} » — {choisiSeg!.cote === 'apres' ? 'après la date : modèles « Après date anniversaire / urgence »' : 'avant la date : modèles « Avant date anniversaire / rappel »'}</>}</p>
          {choisiEtat !== null && <p className="plo-note" data-cadenas>Elle ne dépend pas d’une date et ne peut pas être supprimée : ses lignes n’auraient plus de place. Son nom, sa couleur, sa légende et sa pastille se règlent.</p>}
          {choisiSeg !== null && <p className="cat-periode-fiche">Période : <PeriodeEditable s={choisiSeg} extremite={extremiteSel} v={v} erreurs={erreursChamp} onMaj={(x) => maj(majSegment(b, choisiSeg.id, x))} /></p>}
          <div className="pls-champs cat-deux">
            <label className="pls-champ">Nom
              <input className={`pls-saisie${erreursChamp.has(`nom.${choisi.id}`) ? ' cat-saisie--erreur' : ''}`} type="text" value={choisi.nom} maxLength={60} onChange={(ev) => majCategorie({ nom: ev.target.value })} data-nom={choisi.id} />
              {erreursChamp.has(`nom.${choisi.id}`) && <span className="pls-erreur" role="alert" data-erreur-champ={`nom.${choisi.id}`}>{erreursChamp.get(`nom.${choisi.id}`)}</span>}
            </label>
            <fieldset className="pls-champ cat-palette"><legend>Couleur</legend>
              {PALETTE.map((p) => (
                <label key={p.id} className={`cat-pastille-couleur cat-teinte--${p.id}`}><input type="radio" name={`couleur-${choisi.id}`} checked={choisi.couleur === p.id} onChange={() => majCategorie({ couleur: p.id })} data-couleur={p.id} /> {p.libelle}</label>))}
            </fieldset>
          </div>
          <label className="pls-case"><input type="checkbox" checked={choisi.legende} onChange={(ev) => majCategorie({ legende: ev.target.checked })} data-case-legende={choisi.id} /> Afficher la légende sur l’écran du suivi</label>
          <label className="pls-case"><input type="checkbox" checked={choisi.pastille} onChange={(ev) => majCategorie({ pastille: ev.target.checked })} data-case-pastille={choisi.id} /> Compter dans la pastille de la tuile Location</label>
          {legende !== null && <p className="plo-muet">Légende sur l’écran du suivi : « {legende} »</p>}
          {choisiSeg !== null && (
            <div className="plo-boutons">
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => { maj(supprimerSegment(b, choisiSeg.id)); setSelection(null); }} data-supprimer>Supprimer cette catégorie</button>
              <span className="plo-muet">Sa période deviendra un trou signalé ; « Corriger » proposera de l’attribuer à une voisine.</span>
            </div>)}
        </div>)}

      <div className="cat-pied">
        <div className="cat-resume-bloc"><p className="cat-frise-titre">Ce que le brouillon change (sur les {lu.positions.length} lignes du suivi)</p>{resumeTexte}</div>
        {liste.length > 0 && <ul className="cat-erreurs" role="alert" data-erreurs>{liste.map((e, i) => <li key={i}><button type="button" className="cat-lien-erreur" onClick={e.aller}>{e.texte}</button></li>)}</ul>}
        {message !== null && <p className={message.ok ? 'plo-ok' : 'plo-erreur'} role={message.ok ? 'status' : 'alert'} data-message-categories>{message.texte}</p>}
        <div className="plo-boutons">
          <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={!change || envoi} onClick={jeter} data-annuler-categories>Jeter le brouillon</button>
        </div>
      </div>

      <details className="cat-historique" data-historique>
        <summary>Historique et retour en arrière ({lu.versions.length} version{lu.versions.length > 1 ? 's' : ''})</summary>
        <div className="plo-boutons"><button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={memeConfig(lu.config, lu.origine) && JSON.stringify({ ...lu.config, redirections: {} }) === JSON.stringify(lu.origine)}
          onClick={() => charger(lu.origine, 'retour à la configuration d’origine')} data-origine>Revenir à la configuration d’origine (brouillon)</button></div>
        <ul className="cat-versions">{lu.versions.map((x) => (
          <li key={x.version}>Version {x.version} — {x.valideLe} — {x.validePar} — {x.motif}{x.version === lu.version ? ' (en vigueur)' : (
            <> <button type="button" className="svv-btn svv-btn-outline gst-btn cat-petit" onClick={() => charger(x.config, `retour à la version ${x.version}`)} data-version={x.version}>Charger dans le brouillon</button></>)}</li>))}</ul>
      </details>

      {confirmer && cfg !== null && (
        <div className="cat-voile" role="presentation">
          <div className="cat-modale" role="dialog" aria-modal="true" aria-labelledby={`cat-conf-${suivi}`} data-confirmer-categories>
            <h4 id={`cat-conf-${suivi}`}>Enregistrer les catégories et périodes ?</h4>
            <p className="plo-note">{motif.charAt(0).toUpperCase() + motif.slice(1)} — le classement de l’écran du suivi, ses compteurs, ses légendes et la pastille suivront aussitôt.</p>
            {resumeTexte}
            <p className="plo-muet">Les relances, le premier mail et les modèles de mail ne changent pas de logique (ils suivent la date anniversaire et le côté de la date).</p>
            <div className="plo-boutons">
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setConfirmer(false)} disabled={envoi} data-confirmer-annuler>Annuler</button>
              <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => { void valider(); }} disabled={envoi} data-confirmer-ok>{envoi ? 'Enregistrement…' : 'Confirmer'}</button>
            </div>
          </div>
        </div>)}
    </section>
  );
}

export const CSS_CATEGORIES = `
.cat-carte{container-type:inline-size}
.cat-cote-a-cote{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
@container (min-width:980px){.cat-cote-a-cote{grid-template-columns:repeat(2,minmax(0,1fr))}}
.cat-frise{display:flex;flex-direction:column;gap:6px;min-width:0;padding:10px;border:1px solid var(--color-svv-line);border-radius:12px;background:var(--color-svv-field)}
.cat-frise-titre{margin:0;font-weight:800;font-size:.9rem}
.cat-bande{position:relative;padding-inline:34px}
.cat-defile{overflow-x:auto;padding:4px 0 10px;scrollbar-width:auto;scrollbar-color:var(--color-svv-line-strong) transparent}
.cat-defile::-webkit-scrollbar{height:10px}
.cat-defile::-webkit-scrollbar-thumb{background:var(--color-svv-line-strong);border-radius:6px}
.cat-fleche{position:absolute;top:50%;transform:translateY(-60%);z-index:3;width:30px;height:48px;border:1px solid var(--color-svv-line-strong);border-radius:8px;background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-size:1.4rem;font-weight:800;line-height:1;cursor:pointer;box-shadow:0 2px 8px color-mix(in srgb, var(--color-svv-ink) 18%, transparent)}
.cat-fleche--gauche{left:0}
.cat-fleche--droite{right:0}
.cat-fleche:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
/* une marge de défilement de chaque côté : les deux frises peuvent toujours se caler sur leur repère */
.cat-axe{display:flex;align-items:stretch;gap:6px;width:max-content;min-width:100%;padding-inline:260px}
.cat-moitie{display:flex;flex-wrap:nowrap;align-items:stretch;gap:6px}
.cat-moitie--avant{justify-content:flex-end}
.cat-moitie--apres{justify-content:flex-start}
.cat-fleche-temps{margin:0;text-align:center;font-size:.78rem;color:var(--color-svv-muted);letter-spacing:.04em}
.cat-bloc{flex:0 0 auto;width:220px;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:2px;padding:4px;overflow:hidden;border:2px solid transparent;border-radius:8px;background:var(--cat-fond);color:var(--color-svv-ink);font:inherit;font-size:.78rem;text-align:center;cursor:default}
.cat-bloc:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.cat-bloc-nom{font-weight:800;line-height:1.15}
.cat-bloc-periode,.cat-bloc-nombre{font-weight:600}
.cat-bloc--choisi{border-color:var(--color-svv-ink)}
.cat-bloc--nouvelle{border:2px dashed var(--color-svv-ink)}
.cat-bloc--supprimee{background:repeating-linear-gradient(135deg,var(--cat-fond) 0 8px,var(--color-svv-surface) 8px 14px)}
.cat-bloc--erreur{background:repeating-linear-gradient(135deg,var(--color-svv-red-soft) 0 8px,var(--color-svv-surface) 8px 14px);border-color:var(--color-svv-red)}
.cat-marque{font-size:.7rem;font-weight:800;padding:0 6px;border-radius:999px;background:var(--color-svv-surface);color:var(--color-svv-ink);border:1px solid var(--color-svv-ink)}
.cat-coupure{position:relative;flex:0 0 16px;display:flex;justify-content:center;cursor:ew-resize;touch-action:none}
.cat-coupure::before{content:"";position:absolute;top:0;bottom:0;width:4px;border-radius:2px;background:var(--color-svv-ink)}
.cat-coupure:focus-visible{outline:2px solid var(--color-svv-red)}
.cat-coupure-etiquette{position:absolute;top:-17px;font-size:.72rem;font-weight:800;white-space:nowrap;line-height:1}
.cat-coupure--deplacee .cat-coupure-etiquette{color:var(--color-svv-red)}
.cat-coupure--erreur::before{background:var(--color-svv-red)}
.cat-mur{cursor:not-allowed;flex-basis:20px}
.cat-mur::before{width:8px;background:var(--color-svv-ink)}
.cat-legende-axe{display:flex;justify-content:space-between;gap:8px;margin:0;font-size:.75rem;color:var(--color-svv-muted)}
.cat-etats{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.cat-etat{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:4px 12px;border-radius:999px;border:2px solid transparent;background:var(--cat-fond);color:var(--color-svv-ink);font:inherit;font-weight:700;cursor:pointer}
.cat-etat-nombre{font-variant-numeric:tabular-nums}
.cat-limites{display:flex;flex-direction:column;gap:10px}
.cat-limite{display:flex;flex-direction:column;gap:4px;padding:8px 10px;border:1px solid var(--color-svv-line);border-radius:10px}
.cat-limite--mur{flex-direction:row;flex-wrap:wrap;gap:4px;margin:0;background:var(--color-svv-field)}
.cat-limite-champ{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-weight:600}
.cat-limite-champ .cat-jours{width:6.5rem !important;flex:0 0 auto;min-height:40px;text-align:right}
.cat-phrase{margin:0}
.cat-aide{position:relative;display:inline-flex;align-items:center;margin-left:6px}
.cat-i{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;border:1.5px solid var(--color-svv-ink);background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-size:.8rem;font-weight:800;font-style:italic;cursor:pointer}
.cat-i:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.cat-bulle{position:absolute;top:30px;left:0;z-index:5;width:min(360px,80vw);padding:10px 12px;border:1px solid var(--color-svv-line-strong);border-radius:10px;background:var(--color-svv-surface);color:var(--color-svv-ink);font-size:.85rem;font-weight:500;line-height:1.4;box-shadow:0 6px 18px color-mix(in srgb, var(--color-svv-ink) 18%, transparent)}
.cat-deplacee{color:var(--color-svv-red)}
.cat-deux{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
@media (min-width:700px){.cat-deux{grid-template-columns:repeat(2,minmax(0,1fr))}}
.cat-saisie--erreur{border-color:var(--color-svv-red) !important;box-shadow:0 0 0 2px var(--color-svv-red-soft)}
.cat-edition{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--color-svv-line-strong);border-radius:12px}
.cat-edition-titre{margin:0;font-weight:800}
.cat-palette{display:flex;flex-wrap:wrap;gap:6px;border:0;padding:0;margin:0}
.cat-palette legend{font-weight:600;margin-bottom:4px}
.cat-pastille-couleur{display:inline-flex;align-items:center;gap:4px;min-height:36px;padding:2px 10px;border-radius:999px;background:var(--cat-fond);color:var(--color-svv-ink);font-weight:600}
.cat-sous{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px dashed var(--color-svv-line-strong);border-radius:10px}
.cat-pied{display:flex;flex-direction:column;gap:8px}
.cat-resume{margin:0;padding-left:18px}
.cat-erreurs{margin:0;padding:8px 8px 8px 24px;border:1px solid var(--color-svv-red);border-radius:10px;color:var(--color-svv-red);font-weight:700}
.cat-historique summary{cursor:pointer;font-weight:700}
.cat-versions{margin:6px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:6px}
.cat-petit{min-height:32px !important;padding:2px 10px !important;font-size:.8rem}
.cat-voile{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:16px;background:color-mix(in srgb, var(--color-svv-ink) 45%, transparent)}
.cat-modale{display:flex;flex-direction:column;gap:10px;width:min(560px,100%);max-height:90vh;overflow:auto;padding:18px;border-radius:14px;background:var(--color-svv-surface);color:var(--color-svv-ink)}
.cat-modale h4{margin:0;font-size:1.05rem}
.cat-teinte--alerte{--cat-fond:var(--color-svv-vgp-alerte-accent)}
.cat-teinte--urgence{--cat-fond:var(--color-svv-vgp-urgence-accent)}
.cat-teinte--agpassee{--cat-fond:var(--color-svv-vgp-agpassee-accent)}
.cat-teinte--preparer{--cat-fond:var(--color-svv-vgp-preparer-accent)}
.cat-teinte--attente{--cat-fond:var(--color-svv-vgp-attente-accent)}
.cat-teinte--faites{--cat-fond:var(--color-svv-vgp-faites-accent)}
.cat-teinte--neutre{--cat-fond:var(--color-svv-surface);border-color:var(--color-svv-line-strong)}
.cat-bloc-nom{max-width:100%;overflow-wrap:anywhere;border:0;background:transparent;color:var(--color-svv-ink);font:inherit;font-weight:800;font-size:.85rem;cursor:pointer;text-decoration:underline dotted;padding:2px 4px}
.cat-bloc-nom:disabled{cursor:default;text-decoration:none}
.cat-periode-edit{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:3px 4px;font-weight:600;font-size:.78rem;text-align:center}
.cat-periode-fiche{margin:0;font-weight:700}
.cat-paire{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.cat-periode-fiche .cat-periode-edit{justify-content:flex-start;display:inline-flex}
/* 🔴 (03/12/2026) le nombre CENTRÉ dans sa case, la même largeur partout (frise et fiches) */
.cat-champ-jours .cat-jours{width:3.4rem !important;min-height:32px !important;padding:0 4px !important;text-align:center}
.cat-sans-limite{display:inline-flex;align-items:center;gap:3px;font-weight:600}
.cat-plus{flex:0 0 auto;align-self:center;display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:50%;border:2px solid var(--color-svv-ink);background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-size:1rem;font-weight:800;line-height:1;cursor:pointer}
.cat-plus:hover{background:var(--color-svv-field)}
.cat-plus:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.cat-mur-repere{flex:0 0 auto;align-self:stretch;display:flex;align-items:center;justify-content:center;writing-mode:vertical-rl;transform:rotate(180deg);padding:6px 3px;border-radius:6px;background:var(--color-svv-ink);color:var(--color-svv-surface);font-size:.75rem;font-weight:800;white-space:nowrap}
.cat-zone{flex:0 0 auto;width:210px;display:flex;flex-direction:column;justify-content:center;gap:6px;padding:8px;border-radius:8px;border:2px dashed var(--color-svv-ink);color:var(--color-svv-ink);font-size:.78rem;font-weight:700}
.cat-zone--trou{background:repeating-linear-gradient(135deg,var(--color-svv-field) 0 8px,var(--color-svv-surface) 8px 14px)}
.cat-zone--chevauchement{border-color:var(--color-svv-red);background:repeating-linear-gradient(135deg,var(--color-svv-red-soft) 0 8px,var(--color-svv-surface) 8px 14px)}
.cat-zone-texte{margin:0}
.cat-propositions{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px}
.cat-apercu{display:block;font-weight:600;font-size:.74rem}
.cat-lien-erreur{border:0;background:transparent;color:inherit;font:inherit;text-align:left;text-decoration:underline;cursor:pointer;padding:0}
`;

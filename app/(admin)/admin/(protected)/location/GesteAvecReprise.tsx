'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { creerCommandeReprise, type CommandeReprise } from '../../../../lib/gestion/repriseEnvoi';
import { heureCourteFr } from '../../../../lib/gestion/fileEnvoi';
import { motifLimiteReprise, signalerGesteNonAbouti, type RepriseGeste } from '../../../../lib/gestion/gesteReprise';
import { nouvelleCleGeste } from '../../../../lib/gestion/gesteIdempotent';
import { envoyer } from './commun';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) LA REPRISE D'UN GESTE DE MAIL DE SERVICE, À L'ÉCRAN — CE QUE LES ÉCRANS PARTAGENT ══════════════════════════════════════
 *
 * « Les écrans qui déclenchent un mail de service (complément propriétaire, relance d'invitation, décompte, …) reçoivent une clé unique PAR CLIC […].
 * Ils reprennent alors automatiquement comme le composeur (5 s, 15 s, 30 s, puis toutes les 30 s pendant 10 min, « Envoi en attente — il partira
 * automatiquement », « Réessayer maintenant »). Un nouveau clic volontaire = une nouvelle clé. »
 *
 * `useGesteAvecReprise` tient, pour UN geste à la fois : la commande de la reprise (« Réessayer maintenant », « Arrêter »), l'attente à afficher, et
 * ce qu'il faut signaler si l'on part pendant l'attente (`pagehide`, démontage : `sendBeacon`, motif « onglet_ferme », comme le composeur) ou à la
 * limite des dix minutes (motif « limite » : l'administrateur est prévenu une fois). L'écran fabrique la clé au clic (`nouvelleCleGeste`), la met dans
 * le corps de sa requête, et appelle `executer` ; « Réessayer maintenant » après dix minutes rappelle `executer` avec la MÊME clé.
 * `LigneAttenteGeste` et `GesteNonAboutiLigne` : les deux lignes que ces écrans montrent, les mêmes mots que le composeur. Jetons du thème seulement.
 * ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
export interface AttenteGeste { essais: number; prochaineLe: number; depuis: string }
export interface GesteNonAbouti { cle: string; essais: number; libelle: string }
/** Ce que le geste d'un écran rend à `executer` : son résultat, et — s'il est passé par la reprise sans réponse — ce qu'elle a donné. */
export interface AvecReprise { reprise?: 'limite' | 'arret'; essais?: number }

export function useGesteAvecReprise(): {
  attente: AttenteGeste | null;
  nonAbouti: GesteNonAbouti | null;
  executer: <R extends AvecReprise>(meta: { cle: string; libelle: string; objet?: string | null }, geste: (reprise: RepriseGeste) => Promise<R>) => Promise<R>;
  reessayer: () => void;
  arreter: () => void;
  oublierNonAbouti: () => void;
} {
  const [attente, setAttente] = useState<AttenteGeste | null>(null);
  const [nonAbouti, setNonAbouti] = useState<GesteNonAbouti | null>(null);
  const commande = useRef<CommandeReprise | null>(null);
  /** le geste en cours, pour le signal si l'on part pendant l'attente (`essais` > 0 : une coupure a eu lieu) */
  const courant = useRef<{ cle: string; libelle: string; objet: string | null; depuis: string; essais: number } | null>(null);
  useEffect(() => {
    const signaler = (): void => {
      const a = courant.current;
      if (a === null || a.essais === 0) return;
      courant.current = null;
      void signalerGesteNonAbouti({ cle: a.cle, motif: 'onglet_ferme', essais: a.essais, depuis: a.depuis, libelle: a.libelle, objet: a.objet }, 'beacon');
    };
    window.addEventListener('pagehide', signaler);
    return () => { window.removeEventListener('pagehide', signaler); signaler(); commande.current?.arreter('fermeture'); };
  }, []);
  const executer = useCallback(async <R extends AvecReprise>(meta: { cle: string; libelle: string; objet?: string | null }, geste: (reprise: RepriseGeste) => Promise<R>): Promise<R> => {
    const c = creerCommandeReprise();
    commande.current = c;
    const depuis = new Date().toISOString();
    courant.current = { cle: meta.cle, libelle: meta.libelle, objet: meta.objet ?? null, depuis, essais: 0 };
    setNonAbouti(null);
    try {
      const r = await geste({
        commande: c,
        surAttente: (e) => {
          if (courant.current !== null && courant.current.cle === meta.cle) courant.current = { ...courant.current, essais: e.essais };
          setAttente({ essais: e.essais, prochaineLe: Date.now() + e.prochaineDansS * 1000, depuis });
        },
      });
      if (r.reprise === 'limite') {
        setNonAbouti({ cle: meta.cle, essais: r.essais ?? 0, libelle: meta.libelle });
        void signalerGesteNonAbouti({ cle: meta.cle, motif: 'limite', essais: r.essais ?? 0, depuis, libelle: meta.libelle, objet: meta.objet ?? null }, 'fetch');
      }
      return r;
    } finally {
      if (commande.current === c) commande.current = null;
      if (courant.current !== null && courant.current.cle === meta.cle) courant.current = null;
      setAttente(null);
    }
  }, []);
  const reessayer = useCallback((): void => { commande.current?.reessayer(); }, []);
  const arreter = useCallback((): void => { commande.current?.arreter('garder'); }, []);
  const oublierNonAbouti = useCallback((): void => { setNonAbouti(null); }, []);
  return { attente, nonAbouti, executer, reessayer, arreter, oublierNonAbouti };
}

export type GesteAvecReprise = ReturnType<typeof useGesteAvecReprise>;
/** Ce qu'`envoyerGesteMail` rend : le résultat d'`envoyer`, et la clé du geste — celle que « Réessayer maintenant » rejoue après dix minutes. */
export type IssueGesteMail = Awaited<ReturnType<typeof envoyer>> & { cle: string };

/**
 * ══ 🔴🔴 (Arno, 17/12/2026, 2e lot) UN GESTE DE MAIL DE LA LOCATION, DE BOUT EN BOUT — ce que tous ses écrans font pareil ══════════════════════════
 * « Tous les gestes encore non couverts reçoivent la clé par clic et la reprise automatique, sur le modèle exact du lot précédent. » Ici : la clé
 * (NEUVE au clic, ou celle d'un « Réessayer maintenant » après dix minutes — `cle`), le corps qui la porte (`cleIdempotence`), `envoyer` avec sa
 * reprise (5 s, 15 s, 30 s, puis 30 s, 10 min ; l'hôte des confirmations se tait sur une coupure), et ce que le geste a rendu. `libelle` : de quoi il
 * s'agissait, pour l'alerte à l'administrateur (jamais une adresse). Le serveur ne refait JAMAIS un geste dont il a déjà la clé (573).
 */
export async function envoyerGesteMail(g: GesteAvecReprise, o: { prefixe: string; libelle: string; corps: Record<string, unknown>; propre?: boolean; cle?: string | null }): Promise<IssueGesteMail> {
  const cle = o.cle ?? nouvelleCleGeste(o.prefixe);
  const r = await g.executer({ cle, libelle: o.libelle }, (reprise) => envoyer({ ...o.corps, cleIdempotence: cle }, { ...(o.propre === true ? { propre: true } : {}), reprise }));
  return { ...r, cle };
}

/**
 * Les deux lignes d'un écran qui reprend : l'attente (« Réessayer maintenant », « Arrêter ») tant que le serveur n'est pas atteint, et, après dix
 * minutes, « non abouti » dont « Réessayer maintenant » rejoue le geste avec la MÊME clé (`onReessayer(cle)`). Rien quand tout va bien.
 */
export function LignesGesteReprise({ g, onReessayer, quoi }: { g: GesteAvecReprise; onReessayer: (cle: string) => void; quoi?: string }) {
  return (<>
    {g.attente !== null && <LigneAttenteGeste attente={g.attente} onReessayer={g.reessayer} onArreter={g.arreter} quoi={quoi} />}
    {g.nonAbouti !== null && <GesteNonAboutiLigne x={g.nonAbouti} onReessayer={() => { const x = g.nonAbouti; if (x !== null) onReessayer(x.cle); }} />}
  </>);
}

/** « Envoi en attente — il partira automatiquement » : le serveur n'a pas répondu, la reprise court (même clé) ; le compte à rebours, à la seconde. */
export function LigneAttenteGeste({ attente, onReessayer, onArreter, quoi = 'Envoi' }: {
  attente: AttenteGeste; onReessayer: () => void; onArreter?: () => void;
  /** le mot du geste en tête de la phrase : « Envoi », « Relance »… */
  quoi?: string;
}) {
  const [reste, setReste] = useState(() => Math.max(0, Math.ceil((attente.prochaineLe - Date.now()) / 1000)));
  useEffect(() => {
    const tic = (): void => setReste(Math.max(0, Math.ceil((attente.prochaineLe - Date.now()) / 1000)));
    tic();
    const t = setInterval(tic, 250);
    return () => clearInterval(t);
  }, [attente.prochaineLe]);
  return (
    <div className="gar-attente" role="status" aria-live="polite" data-geste-attente={attente.essais}>
      <style>{CSS_GESTE_REPRISE}</style>
      <p className="gar-texte">
        <strong>{quoi} en attente — il partira automatiquement.</strong> Le serveur n’a pas répondu (essai {attente.essais}, depuis {heureCourteFr(attente.depuis)}) ;
        nouvelle tentative dans {reste} s. Le même geste, avec la même clé, repart tel quel — jamais deux fois.
      </p>
      <div className="gar-boutons">
        <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={onReessayer} data-geste-reessayer>Réessayer maintenant</button>
        {onArreter !== undefined && <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={onArreter} data-geste-arreter>Arrêter</button>}
      </div>
    </div>
  );
}

/** Dix minutes sans serveur : message clair, l'administrateur prévenu, « Réessayer maintenant » avec la MÊME clé. */
export function GesteNonAboutiLigne({ x, onReessayer }: { x: GesteNonAbouti; onReessayer: () => void }) {
  return (
    <div className="gar-non-abouti" role="alert" data-geste-non-abouti={x.essais}>
      <style>{CSS_GESTE_REPRISE}</style>
      <p className="gar-texte">{motifLimiteReprise(x.essais)}</p>
      <div className="gar-boutons">
        <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={onReessayer} data-geste-reessayer>Réessayer maintenant</button>
      </div>
    </div>
  );
}

/* AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme uniquement (clair et sombre) ; aucune animation. */
export const CSS_GESTE_REPRISE = `
.gar-attente,.gar-non-abouti{box-sizing:border-box;width:100%;margin:8px 0 0;padding:10px 12px;border:1px solid var(--color-svv-line-strong);border-radius:10px;background:var(--color-svv-field);color:var(--color-svv-ink);min-width:0;overflow-wrap:anywhere;text-align:left}
.gar-non-abouti{border-color:var(--color-svv-red);color:var(--color-svv-red)}
.gar-texte{margin:0;font-size:.95rem;line-height:1.4}
.gar-boutons{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.gar-boutons .gst-btn{min-height:40px}
`;

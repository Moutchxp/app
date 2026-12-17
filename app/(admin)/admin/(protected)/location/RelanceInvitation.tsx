'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useVerrouDefilement } from '../_composants/verrouDefilement';
import { CSS_MODALE_CONFIRMATION, ModaleConfirmation, ModaleQuestion } from '../gestion/ModaleConfirmation';
import { envoyer } from './commun';
import { debutDuRendezVous } from '../../../../lib/location/previsite';
import {
  DELAI_RELANCE_MS, enveloppeRelance, explicationGrisee, LIBELLE_RELANCER, phraseRelanceFaite, precisionRelance, questionRelance, texteBulle,
  TITRE_RELANCE_ARRETEE, TITRE_RELANCE_FAITE, TITRE_RELANCE_NON_ABOUTIE, TITRE_RELANCE_REFUSEE, type EnveloppeRelance as EtatDeLEnveloppe,
} from '../../../../lib/gestion/relanceInvitation';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic, et la reprise automatique quand le serveur n'est pas atteint (même clé, jamais deux relances)
import { nouvelleCleGeste } from '../../../../lib/gestion/gesteIdempotent';
import { MOTIF_ARRET_REPRISE, motifLimiteReprise } from '../../../../lib/gestion/gesteReprise';
import { LigneAttenteGeste, useGesteAvecReprise } from './GesteAvecReprise';

/**
 * ══ 🔴🔴 « RELANCER L'INVITATION » (Arno, 06/12/2026) — L'ENVELOPPE DES LIGNES « confié à … » ET SA PETITE FENÊTRE ════════════════════════════════
 * Juste à droite du cartouche « En attente » ou « Refusé » d'un collègue invité à un rendez-vous (pré-visite, état des lieux de sortie), dans une
 * petite colonne de la hauteur du cartouche. Elle n'existe que si le serveur a rendu de quoi relancer (`relance`) : il ne le fait que pour un compte
 * qui peut modifier le rendez-vous. Règles et textes : `lib/gestion/relanceInvitation.ts` (les mêmes mots que le serveur).
 *   · active : bulle « Relancer l'invitation » (et « Relancé le 06/12 à 21h05 » s'il y a eu une relance) ; un clic ouvre « Renvoyer l'invitation à
 *     Prénom NOM ? » (Annuler / Renvoyer), puis « Invitation renvoyée » ;
 *   · grisée : « Relance possible à 21h15 » (10 minutes entre deux relances), « Rendez-vous passé », « Rendez-vous annulé » — rien ne part ; un
 *     clic dit seulement pourquoi (au téléphone, il n'y a pas de survol).
 * UNE seule fenêtre pour tout le bloc (`useRelanceInvitation`) : elle reste ouverte quand la liste se relit derrière elle. Jetons du thème
 * uniquement ; lisible en clair et en sombre ; aucune animation. ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */

/** Ce qu'il faut pour relancer l'invité d'une ligne. */
export interface CibleRelance {
  demandeId: number;
  /** « Prénom NOM », tel que la ligne l'affiche. */
  qui: string;
  /** L'invité est « Refusé » : son statut repassera « En attente » à l'envoi. */
  refuse: boolean;
  sorte: 'previsite' | 'edl';
  occupationIds: readonly number[];
}
/** Ce que l'écran sait d'une relance AVANT que la liste ne soit relue : celle qu'il vient d'envoyer, ou ce que le serveur vient de lui répondre. */
export interface EtatLocalRelance { dernierLe?: string; annule?: boolean; passe?: boolean }

type Etape =
  | { etape: 'question'; cible: CibleRelance; derniere: string | null; envoi: boolean }
  | { etape: 'fait'; phrase: string }
  | { etape: 'info'; titre: string; phrase: string }
  /** 🔴🔴 (17/12/2026) dix minutes sans atteindre le serveur : l'invitation n'est pas renvoyée ; « Réessayer maintenant » reprend la MÊME clé */
  | { etape: 'non_abouti'; cible: CibleRelance; cle: string; phrase: string };

/**
 * LA FENÊTRE DE RELANCE DU BLOC. `demander` : un clic sur une enveloppe (active : la question ; grisée : pourquoi) ; `local` : l'état connu d'une
 * demande avant la relecture ; `fenetre` : à poser une fois dans le bloc. `apres` : relire la liste (et prévenir le reste de la page).
 */
export function useRelanceInvitation(apres: () => void): {
  demander: (cible: CibleRelance, e: EtatDeLEnveloppe) => void; local: (demandeId: number) => EtatLocalRelance | undefined; fenetre: ReactNode;
} {
  const [etape, setEtape] = useState<Etape | null>(null);
  const [locaux, setLocaux] = useState<Record<number, EtatLocalRelance>>({});
  const apresRef = useRef(apres);
  useEffect(() => { apresRef.current = apres; });
  const noter = useCallback((demandeId: number, x: EtatLocalRelance): void => setLocaux((m) => ({ ...m, [demandeId]: { ...m[demandeId], ...x } })), []);
  const demander = useCallback((cible: CibleRelance, e: EtatDeLEnveloppe): void => {
    if (e.active) setEtape({ etape: 'question', cible, derniere: e.derniere, envoi: false });
    else setEtape({ etape: 'info', titre: e.bulle, phrase: explicationGrisee(e, cible.qui) });
  }, []);
  /**
   * ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR CLIC, ET LA REPRISE SI LE SERVEUR N'EST PAS ATTEINT ═══════════════════════════════════════════════════
   * « Renvoyer » fabrique une clé NEUVE et la met dans la requête ; tant que le serveur n'est pas atteint (réseau coupé, redémarrage), le MÊME corps
   * repart (5 s, 15 s, 30 s, puis 30 s, pendant 10 min) et la fenêtre dit « Relance en attente — il partira automatiquement » avec « Réessayer
   * maintenant » et « Arrêter ». Le serveur ne relance JAMAIS deux fois la même clé (gestion_geste_idempotent, 573) : une tentative dont la réponse
   * s'est perdue rend, à la suivante, la réponse de la première. Au bout de dix minutes : on le dit, l'administrateur est prévenu, et « Réessayer
   * maintenant » reprend la MÊME clé (`cleExistante`). Un nouveau clic sur l'enveloppe = une nouvelle clé.
   */
  const g = useGesteAvecReprise();
  const renvoyer = async (cible: CibleRelance, cleExistante: string | null = null): Promise<void> => {
    const cle = cleExistante ?? nouvelleCleGeste('relance-invitation');
    setEtape((x) => (x !== null && x.etape === 'question' ? { ...x, envoi: true } : { etape: 'question', cible, derniere: null, envoi: true }));
    const r = await g.executer({ cle, libelle: `Relance de l’invitation à ${cible.qui}` }, (reprise) =>
      envoyer({ action: 'relancer-invitation', cleIdempotence: cle, sorte: cible.sorte, demandeId: cible.demandeId, occupationIds: [...cible.occupationIds] }, { propre: true, reprise }));
    if (r.reprise === 'limite') { setEtape({ etape: 'non_abouti', cible, cle, phrase: r.motif ?? motifLimiteReprise(r.essais ?? 0) }); return; }
    if (r.reprise === 'arret') { setEtape({ etape: 'info', titre: TITRE_RELANCE_ARRETEE, phrase: r.motif ?? MOTIF_ARRET_REPRISE }); return; }
    if (r.motif === null) {
      const d = (r.data ?? {}) as { relanceLe?: unknown };
      noter(cible.demandeId, { dernierLe: typeof d.relanceLe === 'string' ? d.relanceLe : new Date().toISOString() });
      setEtape({ etape: 'fait', phrase: phraseRelanceFaite(cible.qui, cible.refuse) });
      apresRef.current(); // la liste se relit derrière la fenêtre : le « Refusé » y repasse « En attente »
      return;
    }
    // Le serveur a refusé : il dit pourquoi, et l'enveloppe se grise en conséquence sans attendre la relecture.
    const d = (r.data ?? {}) as { cause?: unknown; possibleLe?: unknown };
    if (d.cause === 'delai' && typeof d.possibleLe === 'string') noter(cible.demandeId, { dernierLe: new Date(new Date(d.possibleLe).getTime() - DELAI_RELANCE_MS).toISOString() });
    if (d.cause === 'annule') noter(cible.demandeId, { annule: true });
    if (d.cause === 'passe') noter(cible.demandeId, { passe: true });
    setEtape({ etape: 'info', titre: TITRE_RELANCE_REFUSEE, phrase: r.motif });
    apresRef.current();
  };
  const local = useCallback((demandeId: number): EtatLocalRelance | undefined => locaux[demandeId], [locaux]);
  const fenetre = etape === null ? null
    : etape.etape === 'question'
      ? <ModaleQuestion titre={questionRelance(etape.cible.qui)} question={precisionRelance({ refuse: etape.cible.refuse, derniere: etape.derniere })} action="Renvoyer"
          occupe={etape.envoi} onAnnuler={() => { if (!etape.envoi) setEtape(null); }} onConfirmer={() => { void renvoyer(etape.cible); }}
          /* 🔴🔴 (17/12/2026) le serveur n'a pas été atteint : la reprise court (même clé) — la fenêtre le dit, « Réessayer maintenant », « Arrêter » */
          complement={etape.envoi && g.attente !== null ? <LigneAttenteGeste attente={g.attente} onReessayer={g.reessayer} onArreter={g.arreter} quoi="Relance" /> : undefined} />
      : etape.etape === 'non_abouti'
        ? <ModaleQuestion titre={TITRE_RELANCE_NON_ABOUTIE} question={etape.phrase} action="Réessayer maintenant"
            onAnnuler={() => setEtape(null)} onConfirmer={() => { void renvoyer(etape.cible, etape.cle); }} />
        : etape.etape === 'fait'
          ? <ModaleConfirmation titre={TITRE_RELANCE_FAITE} phrase={etape.phrase} onOk={() => setEtape(null)} />
          : <ModaleInfo titre={etape.titre} phrase={etape.phrase} onOk={() => setEtape(null)} />;
  // (chaque fenêtre se pose à la racine de l'admin : rien n'est ajouté dans le bloc, fermée comme ouverte)
  return { demander, local, fenetre };
}

/** Une information en une phrase, « OK » — la même boîte que la fenêtre de question (neutre : ni réussite, ni choix). */
function ModaleInfo({ titre, phrase, onOk }: { titre: string; phrase: string; onOk: () => void }) {
  useVerrouDefilement();
  const id = useId();
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ok.current?.focus();
    const clavier = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.preventDefault(); onOk(); } };
    window.addEventListener('keydown', clavier);
    return () => window.removeEventListener('keydown', clavier);
  }, [onOk]);
  const boite = (
    <div className="mcf-voile" data-modale-info-relance>
      <style>{CSS_MODALE_CONFIRMATION}</style>
      <div className="mcf-boite mcf-boite--question" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-t`} aria-describedby={`${id}-p`}>
        <h2 id={`${id}-t`} className="mcf-titre mcf-titre--question">{titre}</h2>
        <p id={`${id}-p`} className="mcf-phrase" data-phrase-info-relance>{phrase}</p>
        <button ref={ok} type="button" className="svv-btn svv-btn-primary mcf-ok" onClick={onOk} data-ok-info-relance>OK</button>
      </div>
    </div>
  );
  return typeof document === 'undefined' ? boite : createPortal(boite, document.querySelector('.svv-adm-root') ?? document.body);
}

/**
 * L'ENVELOPPE d'un invité « En attente » ou « Refusé ». Elle se redessine d'elle-même à l'instant où son état change (fin des 10 minutes, heure du
 * rendez-vous) : la bulle « Relance possible à 21h15 » ne reste pas affichée après 21h15.
 */
export function EnveloppeRelance({ cible, rdv, dernierLe, local, onDemander }: {
  cible: CibleRelance;
  /** Le rendez-vous de la ligne (jour et heure de Paris) : à son heure de début, plus rien ne peut être répondu ni relancé. */
  rdv: { jour: string; heure: string | null };
  /** La dernière relance connue du serveur (instant ISO), ou `null`. */
  dernierLe: string | null;
  local?: EtatLocalRelance | undefined;
  onDemander: (cible: CibleRelance, e: EtatDeLEnveloppe) => void;
}) {
  const [, setTic] = useState(0);
  const debut = useMemo(() => debutDuRendezVous(rdv.jour, rdv.heure), [rdv.jour, rdv.heure]);
  // la relance la plus récente, entre celle que le serveur a rendue et celle que l'écran vient de faire
  const dernier = local?.dernierLe !== undefined && (dernierLe === null || local.dernierLe > dernierLe) ? local.dernierLe : dernierLe;
  const e = enveloppeRelance({ debutLe: local?.passe === true ? new Date(0) : debut, annule: local?.annule === true, dernierLe: dernier }, new Date());
  const prochain = e.etat === 'attente' && e.possibleLe !== null ? Math.min(new Date(e.possibleLe).getTime(), debut.getTime()) : e.etat === 'possible' ? debut.getTime() : null;
  useEffect(() => {
    if (prochain === null) return undefined;
    const dans = prochain - Date.now();
    // au-delà d'un jour, la relecture de la liste (toutes les 30 secondes) suffit largement
    if (!(dans < 86_400_000)) return undefined;
    const t = window.setTimeout(() => setTic((n) => n + 1), Math.max(0, dans) + 250);
    return () => window.clearTimeout(t);
  }, [prochain]);
  const bulle = texteBulle(e);
  return (
    <button type="button" className="pva-relance" title={bulle} aria-label={e.active ? `${LIBELLE_RELANCER} à ${cible.qui}` : `${bulle.replace('\n', ' — ')} (invitation à ${cible.qui})`}
      aria-disabled={!e.active} data-relance-invitation={e.etat} data-relance-demande={cible.demandeId}
      onClick={(ev) => { ev.stopPropagation(); onDemander(cible, e); }}>
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2.5" y="5.5" width="19" height="13" rx="2" /><path d="M3.3 6.6 12 12.8l8.7-6.2" />
      </svg>
    </button>
  );
}

/*
 * AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme uniquement (clair et sombre).
 * Ordinateur : le cartouche garde sa place et sa largeur ; l'enveloppe se pose a sa droite, a sa hauteur, SANS prendre de place dans la ligne
 * (sa marge droite negative annule sa largeur et son ecart : la colonne des cartouches garde sa largeur). Elle deborde de 22 px : exactement
 * l'espace qui separe TOUJOURS la colonne des cartouches de ce qui la suit (12 px entre les colonnes du texte, 10 px avant la pile des statuts).
 * La ligne garde donc sa hauteur et sa disposition au pixel pres, meme quand elle est juste a sa largeur (sinon la pile des statuts passerait
 * dessous). Seule exception : une ligne qui ecrit « Etat des lieux le ... » dans la colonne des details — l'enveloppe y prend sa place dans la
 * ligne (variante --flux), pour ne jamais recouvrir ce texte.
 * Telephone : les cartouches sont cales a droite, il n'y a pas de place a leur droite. L'enveloppe se loge donc DANS la largeur du cartouche
 * (11,25 rem au total, comme les autres) : aucun autre cartouche ne bouge, les deux bords de la colonne restent alignes.
 * Le conteneur n'est PAS positionne (ni position, ni transformation) : le cartouche se dessine exactement comme sans enveloppe.
 */
export const CSS_RELANCE = `
.pva-etat-relance{display:inline-flex;align-items:stretch;gap:4px;min-width:0}
.pva-relance{appearance:none;position:relative;flex:0 0 auto;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;width:1.125rem;margin:0;padding:0;
  border:0;border-radius:4px;background:none;color:var(--color-svv-ink);font:inherit;line-height:1;cursor:pointer}
.pva-relance::before{content:"";position:absolute;inset:-1px -10px}
.pva-relance svg{display:block;flex:0 0 auto}
.pva-relance:hover{background:var(--color-svv-field)}
.pva-relance:focus-visible{outline:2px solid var(--color-svv-ink);outline-offset:1px}
.pva-relance[aria-disabled="true"]{cursor:not-allowed;color:var(--color-svv-muted);opacity:.6}
.pva-relance[aria-disabled="true"]:hover{background:none}
@media (min-width:761px){
  .pva-colconf .pva-etat-relance{grid-column:2}
  .pva-colconf .pva-etat-relance:not(.pva-etat-relance--flux) > .pva-relance{margin-right:calc(-1.125rem - 4px)}
}
@media (max-width:760px){
  .pva-colconf .pva-etat-relance{flex:0 0 auto;width:11.25rem;max-width:100%}
  .pva-colconf .pva-etat-relance > .pva-etat-mission{flex:1 1 auto;width:auto;max-width:none}
}
`;

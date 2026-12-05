'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
import {
  API_MODULES_SUIVI, BANDEAU_SUIVI_INACTIF, EVENEMENT_MODULES_SUIVI, INFOBULLE_SUIVI_INACTIF, questionModule, texteConfirmationModule, TITRES_MODULES,
  type ModuleSuivi, type ModulesSuivisLus,
} from '../../../../lib/suivis/modulesSuivis';
import { FenetreCarte } from '../gestion/CartesPersonnes';
import { rappelModeALaReactivation } from '../../../../lib/suivis/modeAutomatisation';
import { InfoBulle } from '../InfoBulle';
import { useRaccourcisInitiaux } from './RaccourcisInitiaux';

/**
 * ══ 🔴🔴 L'INTERRUPTEUR PAR MODULE DES SUIVIS (Arno, 02/12/2026, 10h34) — L'ÉCRAN ═════════════════════════════════════════════════════════════════════════════
 * « un bouton coulissant en haut à droite avec 2 positions, inactif en rouge et actif en vert […] inactif : on remplace les pastilles par une pastille grise
 * avec une croix ». UNE source : la route `/api/admin/suivis/modules` (Gestion et Location). Tant que l'état n'est pas lu, ou en échec : l'aspect ACTIF (le
 * réglage par défaut) — jamais une pastille grise inventée. ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
type Etat = { lu: false } | { lu: true; data: ModulesSuivisLus };
let lecture: Promise<ModulesSuivisLus | null> | null = null;
let luLe = 0;
/** 🔴🔴 (Arno, 04/12/2026) `frais` : relue si la lecture partagée a plus d'une seconde (l'affichage d'une page, le retour sur l'onglet) — une bascule faite
 *  ailleurs (l'écran du suivi, les Paramètres, un autre onglet) se voit sans rechargement ; les boutons d'une même page partagent toujours UNE lecture. */
const lire = (frais = false): Promise<ModulesSuivisLus | null> => {
  if (frais && Date.now() - luLe > 1000) lecture = null;
  if (lecture === null) luLe = Date.now();
  lecture ??= fetch(API_MODULES_SUIVI, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: ModulesSuivisLus }>)
    // lu STRICTEMENT : une réponse qui n'a pas la forme attendue est ignorée (l'aspect actif, le réglage par défaut)
    .then((d) => (d.etat === 'ok' && d.data !== undefined && typeof d.data.modules === 'object' && d.data.modules !== null && typeof d.data.disponible === 'boolean' ? d.data : null))
    .catch(() => null);
  return lecture;
};
/** Prévient tous les boutons de la page que l'état d'un module a changé. */
export const annoncerModulesModifies = (): void => { lecture = null; if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENEMENT_MODULES_SUIVI)); };

/** L'état des modules (une lecture partagée par la page ; relue à chaque bascule). */
export function useModulesSuivis(): Etat {
  // 🔴 (Arno, 05/12/2026, audit de la lenteur) l'état du premier rendu serveur (accueil Location) : lu d'emblée ; relu ensuite comme avant (bascule, retour sur l'onglet)
  const initial = useRaccourcisInitiaux()?.modules ?? null;
  const [e, setE] = useState<Etat>(initial !== null ? { lu: true, data: initial } : { lu: false });
  const dejaLu = initial !== null;
  useEffect(() => {
    let vivant = true;
    const relire = (frais = false): void => { void lire(frais).then((d) => { if (vivant && d !== null) setE({ lu: true, data: d }); }); };
    const annonce = (): void => relire();
    // 🔴🔴 (04/12/2026) relue à l'affichage, et au retour sur l'onglet (l'autre page a pu basculer le suivi)
    const retour = (): void => { if (document.visibilityState === 'visible') relire(true); };
    if (!dejaLu) relire(true);
    window.addEventListener(EVENEMENT_MODULES_SUIVI, annonce);
    window.addEventListener('focus', retour); document.addEventListener('visibilitychange', retour);
    return () => { vivant = false; window.removeEventListener(EVENEMENT_MODULES_SUIVI, annonce); window.removeEventListener('focus', retour); document.removeEventListener('visibilitychange', retour); };
  }, [dejaLu]);
  return e;
}
/** Le module est-il INACTIF (lu tel quel) ? Pas encore lu, ou en échec : non. */
export function useModuleInactif(m: ModuleSuivi): boolean {
  const e = useModulesSuivis();
  return e.lu && e.data.modules[m]?.actif === false;
}

/**
 * 🔴🔴 (Arno, 05/12/2026) la ligne de raccourcis de l'accueil Location : un raccourci n'apparaît que si son suivi est « Actif » (et qu'il a une ligne à traiter).
 * `null` : pas encore lu (rien ne s'affiche avant de le savoir) ; un suivi absent de la liste des modules : actif.
 */
export function useModuleActif(m: ModuleSuivi): boolean | null {
  const e = useModulesSuivis();
  return e.lu ? e.data.modules[m]?.actif !== false : null;
}

/** La pastille grise à croix d'un bouton raccourci : « Suivi inactif ». */
export function PastilleInactive({ classe = 'bvp-pastille', module }: { classe?: string; module: ModuleSuivi }) {
  return <><span className={`${classe} pastille-inactive`} data-pastille-inactive={module} title={INFOBULLE_SUIVI_INACTIF} aria-label={INFOBULLE_SUIVI_INACTIF} role="img">
    <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" focusable="false"><path d="M2 2 8 8 M8 2 2 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
  </span><style>{CSS_PASTILLE_INACTIVE}</style></>;
}

/** Le bandeau discret en haut de la page d'un module inactif. */
export function BandeauModuleInactif({ module }: { module: ModuleSuivi }) {
  const inactif = useModuleInactif(module);
  if (!inactif) return null;
  return <><p className="intm-bandeau" role="status" data-bandeau-module-inactif={module}>{BANDEAU_SUIVI_INACTIF}</p><style>{CSS_INTERRUPTEUR_MODULE}</style></>;
}

/** Le bouton coulissant, en haut à droite de la page du module : « Actif » (vert) / « Inactif » (rouge) ; réservé aux administrateurs (le serveur le revérifie). */
export function InterrupteurModule({ module, aide }: { module: ModuleSuivi;
  /** 🔴🔴 (Arno, 04/12/2026) une info-bulle à côté (Paramètres : « Prend effet immédiatement ») ; absente : l'écran du suivi, inchangé */ aide?: ReactNode }) {
  const e = useModulesSuivis();
  const [demande, setDemande] = useState<boolean | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  const etat = e.lu ? e.data.modules[module] : null;
  const actif = etat?.actif !== false;
  const peut = e.lu && e.data.disponible && e.data.peutModifier;
  const raison = !e.lu ? 'Lecture…' : !e.data.disponible ? 'Mise à jour de la base à appliquer (migration 540)' : !e.data.peutModifier ? 'Réservé aux administrateurs' : null;
  const poser = async (v: boolean): Promise<void> => {
    setEnvoi(true); setMotif(null);
    try {
      const r = await fetch(API_MODULES_SUIVI, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' }, body: JSON.stringify({ module, actif: v }) });
      const d = await r.json().catch(() => ({})) as { etat?: string; motif?: string; message?: string };
      if (d.etat === 'ok') { setDemande(null); annoncerModulesModifies(); return; }
      setMotif(d.motif ?? d.message ?? (r.status === 403 ? 'Réservé aux administrateurs : rien n’est modifié.' : 'Rien n’est modifié.'));
    } catch { setMotif('Le serveur n’a pas répondu : rien n’est modifié.'); } finally { setEnvoi(false); }
  };
  return (
    <div className="intm" data-interrupteur-module={module}>
      <style>{CSS_INTERRUPTEUR_MODULE}</style>
      <button type="button" role="switch" aria-checked={actif} className={`intm-bouton ${actif ? 'intm-bouton--actif' : 'intm-bouton--inactif'}`} disabled={!peut || envoi}
        aria-label={`Suivi « ${TITRES_MODULES[module]} » : ${actif ? 'actif' : 'inactif'}`} title={raison ?? (actif ? 'Désactiver ce suivi' : 'Réactiver ce suivi')}
        data-interrupteur-module-etat={actif ? 'actif' : 'inactif'} onClick={() => { setMotif(null); setDemande(!actif); }}>
        <span className="intm-piste" aria-hidden="true"><span className="intm-curseur" /></span>
        <span className="intm-mot">{actif ? 'Actif' : 'Inactif'}</span>
      </button>
      {aide !== undefined && <InfoBulle libelle="Suivi actif ou inactif" cible={`intm-aide-${module}`} contenu={aide} dansLEcran />}
      {raison !== null && e.lu && <span className="intm-raison" data-interrupteur-module-raison>{raison}</span>}
      {etat?.poseLe != null && <span className="intm-raison" data-interrupteur-module-journal>{actif ? 'activé' : 'désactivé'} le {etat.poseLe} par {etat.posePar}</span>}
      {motif !== null && <p className="cp-refus" role="alert" data-interrupteur-module-motif>{motif}</p>}
      {/* 🔴🔴 (Arno, 04/12/2026) à la réactivation d'un suivi, la fenêtre rappelle le mode qui va s'appliquer (le mode réglé, en pause jusque-là) */}
      {demande !== null && <FenetreCarte titre={questionModule(module, demande)} onFermer={() => setDemande(null)}
        texte={demande && e.lu && e.data.automatisation?.[module] !== undefined ? `${rappelModeALaReactivation(e.data.automatisation[module]!)} ${texteConfirmationModule(demande)}` : texteConfirmationModule(demande)}
        boutons={[{ mot: 'Annuler', onClic: () => setDemande(null) }, { mot: envoi ? 'Enregistrement…' : demande ? 'Réactiver' : 'Désactiver', principal: true, inactif: envoi, onClic: () => { void poser(demande); } }]} />}
    </div>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme ; cible tactile de 44 px ; aucun survol seul. */
const CSS_PASTILLE_INACTIVE = `
.pastille-inactive{background:var(--color-svv-gray) !important;color:var(--color-svv-surface) !important;display:inline-flex;align-items:center;justify-content:center}
`;
const CSS_INTERRUPTEUR_MODULE = `
.intm{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-left:auto}
.intm-bouton{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:4px 12px 4px 6px;border-radius:999px;border:1px solid var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-weight:700;cursor:pointer}
.intm-bouton:disabled{cursor:not-allowed;opacity:.75}
.intm-bouton:focus-visible{outline:2px solid var(--color-svv-ink);outline-offset:2px}
.intm-piste{position:relative;display:inline-block;width:44px;height:24px;border-radius:999px;transition:background .15s}
.intm-curseur{position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:var(--color-svv-surface);transition:left .15s}
.intm-bouton--actif .intm-piste{background:var(--color-svv-green-ink)}
.intm-bouton--actif .intm-curseur{left:23px}
.intm-bouton--actif .intm-mot{color:var(--color-svv-green-ink)}
.intm-bouton--inactif .intm-piste{background:var(--color-svv-red)}
.intm-bouton--inactif .intm-mot{color:var(--color-svv-red)}
.intm-raison{font-size:.8rem;color:var(--color-svv-muted)}
.intm-bandeau{margin:0 0 12px;padding:8px 12px;border-radius:8px;border:1px solid var(--color-svv-line-strong);background:var(--color-svv-surface-raised);color:var(--color-svv-muted);font-weight:600}
@media (prefers-reduced-motion: reduce){.intm-piste,.intm-curseur{transition:none}}
`;

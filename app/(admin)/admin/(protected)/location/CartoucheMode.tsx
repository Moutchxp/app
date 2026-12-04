'use client';

import { useEffect, useRef, useState } from 'react';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
import { CONFIGS_SUIVIS } from '../../../../lib/suivis/configSuivis';
import {
  cartoucheMode, explicationMode, interrupteursDuMode, libelleMode, modeAutomatisation, MODES_AUTOMATISATION, type EtatAutomatisation, type ModeAutomatisation,
} from '../../../../lib/suivis/modeAutomatisation';
import type { CleSuiviReglable } from '../../../../lib/suivis/reglagesSuivis';
import { FenetreCarte } from '../gestion/CartesPersonnes';
import { annoncerModulesModifies, useModulesSuivis } from './InterrupteurModule';

/**
 * ══ 🔴🔴 LE CARTOUCHE DU MODE D'AUTOMATISATION (Arno, 04/12/2026) ═══════════════════════════════════════════════════════════════════════════════════════════
 * « Manuel » / « Semi-auto — premier mail auto » / « Semi-auto — relances auto » / « Automatique » ; un suivi inactif : « Manuel — suivi inactif ». Calculé par
 * `cartoucheMode` (la seule source), affiché en tête de la page du suivi dans Paramètres Location › Suivis, à côté de l'interrupteur « Actif / Inactif » de
 * l'écran du suivi, et sur le bouton du suivi dans la tuile Location ; l'info-bulle explique le mode. ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
export function CartoucheMode({ etat, suiviActif, compact = false }: { etat: EtatAutomatisation; suiviActif: boolean; compact?: boolean }) {
  const c = cartoucheMode(etat, suiviActif);
  return (<>
    <style>{CSS_CARTOUCHE_MODE}</style>
    <span className={`cmo cmo--${c.teinte}${compact ? ' cmo--compact' : ''}`} title={c.infobulle} aria-label={`Mode d’automatisation : ${c.texte}. ${c.infobulle}`}
      data-mode-auto={c.mode} data-mode-teinte={c.teinte}>
      <span className="cmo-point" aria-hidden="true" />
      <span className="cmo-texte">{c.texte}</span>
    </span>
  </>);
}

/** Le cartouche d'un suivi, d'après l'état partagé des modules (relu à chaque bascule) ; rien tant qu'il n'est pas lu. */
export function CartoucheModeSuivi({ suivi, compact = false }: { suivi: CleSuiviReglable; compact?: boolean }) {
  const e = useModulesSuivis();
  const etat = e.lu ? e.data.automatisation?.[suivi] : undefined;
  if (etat === undefined) return null;
  return <CartoucheMode etat={etat} suiviActif={e.lu && e.data.modules[suivi]?.actif !== false} compact={compact} />;
}

/**
 * ══ 🔴🔴 LE BOUTON DE MODE DE L'ÉCRAN DU SUIVI (Arno, 04/12/2026) — à gauche de l'interrupteur « Actif / Inactif », au même format ══════════════════════════════
 * Clic : le menu des quatre modes (l'actuel coché) ; un mode choisi : la fenêtre qui l'explique en clair, « Annuler » / « Valider ». Valider pose les deux
 * interrupteurs ① « Envoi automatique du premier mail » et ② « Relances automatiques » par les MÊMES routes que la page Paramètres (journalisées : qui, quand),
 * seulement ceux qui changent ; puis tout ce qui affiche le mode est relu. Annuler ne change rien.
 */
const API_SUIVIS = '/api/admin/location/suivis';
async function poster(url: string, corps: Record<string, unknown>): Promise<string | null> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' }, body: JSON.stringify(corps) });
    const d = await r.json().catch(() => ({})) as { etat?: string; motif?: string; message?: string };
    if (d.etat === 'ok') return null;
    return d.motif ?? d.message ?? (r.status === 403 ? 'Accès refusé : droit « Location » nécessaire.' : 'Enregistrement refusé.');
  } catch { return 'Enregistrement impossible : le serveur n’a pas répondu.'; }
}
/** Poser les interrupteurs d'un mode (ceux qui changent) ; `null` : fait ; sinon le refus (ce qui a pu être posé avant est dit). */
export async function poserMode(suivi: CleSuiviReglable, avant: EtatAutomatisation, m: ModeAutomatisation): Promise<string | null> {
  const cible = interrupteursDuMode(m);
  const cfg = CONFIGS_SUIVIS[suivi]!;
  // 🔴🔴 (04/12/2026) jamais ② sans ① : on retire ② AVANT ①, on pose ① AVANT ②
  const poserPremier = (actif: boolean): Promise<string | null> => poster(cfg.apiEcriture, suivi === 'entretiens' ? { action: 'interrupteur', actif } : { action: 'interrupteur', sorte: 'rappel', actif, ...cfg.corpsEcriture });
  const poserRelances = (actif: boolean): Promise<string | null> => poster(API_SUIVIS, { action: 'relances-interrupteur', suivi, actif });
  const etapes: (() => Promise<string | null>)[] = [];
  if (!cible.relances && avant.relances) etapes.push(() => poserRelances(false));
  if (cible.premier !== avant.premier) etapes.push(() => poserPremier(cible.premier));
  if (cible.relances && !avant.relances) etapes.push(() => poserRelances(true));
  let fait = 0;
  for (const e of etapes) {
    const refus = await e();
    if (refus !== null) return fait > 0 ? `${refus} Une partie a été enregistrée : le mode affiché est l’état réel.` : `${refus} Rien n’a été modifié.`;
    fait++;
  }
  return null;
}

export function BoutonModeSuivi({ suivi }: { suivi: CleSuiviReglable }) {
  const e = useModulesSuivis();
  const [menu, setMenu] = useState(false);
  const [choix, setChoix] = useState<ModeAutomatisation | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  const boite = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (!menu) return;
    const dehors = (ev: MouseEvent): void => { if (boite.current !== null && !boite.current.contains(ev.target as Node)) setMenu(false); };
    const echap = (ev: KeyboardEvent): void => { if (ev.key === 'Escape') setMenu(false); };
    document.addEventListener('mousedown', dehors); document.addEventListener('keydown', echap);
    return () => { document.removeEventListener('mousedown', dehors); document.removeEventListener('keydown', echap); };
  }, [menu]);
  const etat = e.lu ? e.data.automatisation?.[suivi] : undefined;
  if (etat === undefined) return null;
  const suiviActif = e.lu && e.data.modules[suivi]?.actif !== false;
  const c = cartoucheMode(etat, suiviActif);
  const actuel = modeAutomatisation(etat);
  const valider = async (m: ModeAutomatisation): Promise<void> => {
    setEnvoi(true); setMotif(null);
    const refus = await poserMode(suivi, etat, m);
    setEnvoi(false);
    if (refus === null) setChoix(null); else setMotif(refus);
    annoncerModulesModifies();
  };
  return (
    <span className="bmo" ref={boite} data-bouton-mode={suivi}>
      <style>{CSS_CARTOUCHE_MODE}</style>
      <button type="button" className={`bmo-bouton cmo--${c.teinte}`} aria-haspopup="menu" aria-expanded={menu} title={c.infobulle}
        aria-label={`Mode d’automatisation : ${c.texte}. Changer de mode`} data-mode-auto={c.mode} data-mode-teinte={c.teinte}
        onClick={() => { setMotif(null); setMenu(!menu); }}>
        <span className="cmo-point" aria-hidden="true" /><span className="bmo-mot">{c.texte}</span><span className="bmo-fleche" aria-hidden="true">▾</span>
      </button>
      {menu && <span className="bmo-menu" role="menu" aria-label="Mode d’automatisation" data-menu-mode>
        {MODES_AUTOMATISATION.map((m) => (
          <button key={m} type="button" role="menuitemradio" aria-checked={m === actuel} className="bmo-option" data-option-mode={m}
            onClick={() => { setMenu(false); setChoix(m); }}>
            <span className="bmo-coche" aria-hidden="true">{m === actuel ? '✓' : ''}</span>{libelleMode(m)}
          </button>))}
      </span>}
      {motif !== null && <span className="cp-refus" role="alert" data-mode-motif>{motif}</span>}
      {choix !== null && <FenetreCarte titre={`Mode « ${libelleMode(choix)} »`} lignes={explicationMode(choix, suiviActif)} onFermer={() => setChoix(null)}
        boutons={[{ mot: 'Annuler', onClic: () => setChoix(null) }, { mot: envoi ? 'Enregistrement…' : 'Valider', principal: true, inactif: envoi, onClic: () => { void valider(choix); } }]} />}
    </span>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme ; le texte en encre du theme sur une teinte legere (AA en Clair et en Sombre). */
export const CSS_CARTOUCHE_MODE = `
.cmo{display:inline-flex;align-items:center;gap:6px;min-height:28px;padding:3px 10px;border-radius:999px;border:1.5px solid;font-size:.85rem;font-weight:800;line-height:1.2;color:var(--color-svv-ink);white-space:normal;cursor:help}
.cmo-point{flex:0 0 auto;width:9px;height:9px;border-radius:50%}
.cmo--manuel{border-color:var(--color-svv-line-strong);background:var(--color-svv-surface-raised)}
.cmo--manuel .cmo-point{background:var(--color-svv-muted)}
.cmo--semi{border-color:var(--color-svv-amber);background:color-mix(in srgb, var(--color-svv-amber) 16%, var(--color-svv-surface))}
.cmo--semi .cmo-point{background:var(--color-svv-amber)}
.cmo--automatique{border-color:var(--color-svv-green-ink);background:color-mix(in srgb, var(--color-svv-green) 16%, var(--color-svv-surface))}
.cmo--automatique .cmo-point{background:var(--color-svv-green-ink)}
.cmo--inactif{border-color:var(--color-svv-red);border-style:dashed;background:color-mix(in srgb, var(--color-svv-red) 10%, var(--color-svv-surface))}
.cmo--inactif .cmo-point{background:var(--color-svv-red)}
.cmo--compact{min-height:22px;padding:1px 8px;font-size:.74rem;font-weight:700}
/* le bouton de mode de l ecran du suivi : le format de l interrupteur Actif / Inactif (hauteur 44 px, pilule, texte 700 du theme) */
.bmo{position:relative;display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}
.bmo-bouton{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:4px 12px;border-radius:999px;border-width:1px;border-style:solid;font:inherit;font-weight:700;color:var(--color-svv-ink);cursor:pointer}
.bmo-bouton.cmo--inactif{border-style:dashed}
.bmo-bouton:focus-visible{outline:2px solid var(--color-svv-ink);outline-offset:2px}
.bmo-fleche{font-size:.8em}
.bmo-menu{position:absolute;top:calc(100% + 4px);right:0;z-index:50;display:flex;flex-direction:column;min-width:330px;max-width:calc(100vw - 32px);padding:6px;border:1px solid var(--color-svv-line-strong);border-radius:12px;background:var(--color-svv-surface);box-shadow:0 10px 30px color-mix(in srgb, var(--color-svv-ink) 20%, transparent)}
.bmo-option{display:flex;align-items:center;gap:8px;min-height:44px;padding:6px 10px;border:0;border-radius:8px;background:transparent;color:var(--color-svv-ink);font:inherit;font-weight:600;text-align:left;cursor:pointer}
.bmo-option:hover,.bmo-option:focus-visible{background:var(--color-svv-surface-raised)}
.bmo-option[aria-checked="true"]{font-weight:800}
.bmo-coche{display:inline-block;width:1.1em;color:var(--color-svv-green-ink);font-weight:800}
`;

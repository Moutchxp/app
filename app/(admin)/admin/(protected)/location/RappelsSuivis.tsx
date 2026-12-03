'use client';

import { useState } from 'react';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
import { CONFIGS_SUIVIS, type ConfigSuivi } from '../../../../lib/suivis/configSuivis';
import { texteCreneau, type ReglagesSuivi } from '../../../../lib/suivis/reglagesSuivis';
import { BasculeConfirmee, dateFr, MOT_PASSAGE } from './RappelsEntretien';

/**
 * ══ 🔴🔴 PARAMÈTRES LOCATION › SUIVIS › ASSURANCE LOCATAIRE, ASSURANCE PNO, TAXE FONCIÈRE — LES BLOCS (Arno, 01/12/2026, 21h28) ═══════════════════════════
 * « Deux interrupteurs par suivi dans Paramètres (rappels et alertes internes), DÉSACTIVÉS par défaut, avec aperçu et journal. » — le composant d'interrupteur
 * des Entretiens (confirmation avant toute bascule, une ligne de plus en base, jamais effacée). 🔴🔴 (Arno, 03/12/2026) chaque suivi a SA page dans l'onglet
 * « Suivis » (`ParametresSuivis.tsx`) : l'interrupteur des rappels y est la carte 1, l'aperçu et le journal les cartes 4 à 6, les alertes la carte 7 (ici).
 */
export type Interrupteur = { actif: boolean; poseLe: string | null; posePar: string | null; journal: { le: string; actif: boolean; par: string }[] };
export type Passage = { jour: string; sorte: string; envoyes: number; ignores: number; le: string };
export interface ApercuSuiviAnnuel {
  disponible: boolean; jour: string;
  /** 🔴🔴 (Arno, 02/12/2026) taxe foncière : l'envoi automatique est le mail du 15 septembre (un par propriétaire, tous ses biens) ; `jour` est ce 15/09 */
  quinzeSeptembre?: true; jourAlertes?: string;
  rappel: { interrupteur: Interrupteur; prevus: { cle: string; logement: string; nom: string; a: string[]; echeance: string; biens?: number }[]; ignores: { cle: string; logement: string; nom: string; motif: string }[]; passages: Passage[] };
  alerte: { interrupteur: Interrupteur; prevues: { cle: string; logement: string; echeance: string; rang: number; joursRetard: number }[]; passages: Passage[] };
}
export const SUIVIS_DANS_PARAMETRES = (): ConfigSuivi[] => (['assurance_locataire', 'assurance_pno', 'taxe_fonciere'] as const).map((c) => CONFIGS_SUIVIS[c]).filter((x): x is ConfigSuivi => x !== undefined);

/** Poser un interrupteur d'un suivi annuel (« rappel » : le premier mail ; « alerte » : les alertes internes). Rend le refus, ou `null`. */
export async function poserInterrupteurAnnuel(cfg: ConfigSuivi, sorte: 'rappel' | 'alerte', actif: boolean): Promise<string | null> {
  try {
    const r = await fetch(cfg.apiEcriture, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' },
      body: JSON.stringify({ action: 'interrupteur', sorte, actif, ...cfg.corpsEcriture }) });
    const d = await r.json().catch(() => ({})) as { etat?: string; motif?: string; message?: string };
    if (d.etat === 'ok') return null;
    return d.motif ?? d.message ?? (r.status === 403 ? 'Accès refusé : droit « Location » nécessaire.' : 'Enregistrement refusé.');
  } catch { return 'Enregistrement impossible : le serveur n’a pas répondu. Rien n’a été modifié.'; }
}

/** Carte 7 d'un suivi annuel : « Alertes au service gestion » — l'interrupteur, ce qui partirait au prochain passage, le journal. */
export function BlocAlertesSuivi({ cfg, lu, reglages, onRelire }: { cfg: ConfigSuivi; lu: ApercuSuiviAnnuel; reglages: ReglagesSuivi; onRelire: () => void }) {
  const [confirmer, setConfirmer] = useState<boolean | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  const bloc = lu.alerte;
  const nombre = bloc.prevues.length;
  const poser = async (actif: boolean): Promise<void> => {
    setEnvoi(true); setMotif(null);
    const refus = await poserInterrupteurAnnuel(cfg, 'alerte', actif);
    setEnvoi(false);
    if (refus === null) { setConfirmer(null); onRelire(); } else setMotif(refus);
  };
  return (
    <div className="rps-bloc" data-rps-bloc="alerte">
      <BasculeConfirmee prefixe="rps-alerte" titre="Alertes au service gestion" etat={bloc.interrupteur} disponible={lu.disponible} envoi={envoi} confirmer={confirmer}
        defaut="réglage par défaut : aucune alerte ne part" onDemande={(v) => { setMotif(null); setConfirmer(v); }} onAnnuler={() => setConfirmer(null)} onValider={(v) => { void poser(v); }}
        motActiver="Activer les alertes"
        texteConfirmer={(v) => (!v ? 'Plus rien ne partira automatiquement. Les mails déjà partis restent dans les échanges et l’historique des biens.'
          : `Les alertes partiront RÉELLEMENT au service gestion à partir du prochain passage (${texteCreneau(reglages)}, puis tous les ${reglages.cadenceAlerteJours} jours) : ${nombre} alerte${nombre > 1 ? 's' : ''} au prochain passage, d’après l’aperçu ; et une alerte « date à renseigner » pour chaque nouveau bien sans date.`)} />
      {motif !== null && <p className="plo-erreur" role="alert" data-rps-motif>{motif}</p>}
      <h4 className="plo-h3">Alertes qui partiraient au prochain passage — le {dateFr(lu.jourAlertes ?? lu.jour)}{!bloc.interrupteur.actif && <span className="plo-muet"> (si l’envoi était activé)</span>}</h4>
      {nombre === 0 ? <p className="plo-muet" data-rps-aucun="alerte">Rien ne partirait.</p> : (
        <ul className="rpe-liste" data-rps-prevus="alerte">
          {bloc.prevues.map((a) => <li key={a.cle}><strong>{a.logement}</strong><span className="rpe-ent">échéance du {dateFr(a.echeance)} — {a.joursRetard} jour{a.joursRetard > 1 ? 's' : ''} de retard (relance n°{a.rang})</span></li>)}
        </ul>)}
      <h4 className="plo-h3">Journal des alertes</h4>
      {bloc.passages.length === 0 && bloc.interrupteur.journal.length === 0 ? <p className="plo-muet" data-rps-journal-vide="alerte">Aucun passage ni aucune bascule pour l’instant.</p> : (
        <ol className="rpe-liste" data-rps-journal="alerte">
          {bloc.interrupteur.journal.map((j, i) => <li key={`b${i}`}><strong>{j.le}</strong> — {j.actif ? 'activé' : 'désactivé'} par {j.par}</li>)}
          {bloc.passages.map((x, i) => <li key={`p${i}`}><strong>{x.le}</strong> — {MOT_PASSAGE[x.sorte] ?? x.sorte}{x.sorte !== 'echec' && <span className="plo-muet"> · {x.envoyes} envoyé{x.envoyes > 1 ? 's' : ''}</span>}</li>)}
        </ol>)}
    </div>
  );
}

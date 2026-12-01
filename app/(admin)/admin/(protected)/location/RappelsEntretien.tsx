'use client';

import { useEffect, useState } from 'react';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
import { HEURE_DEBUT_RAPPEL, HEURE_FIN_RAPPEL } from '../../../../lib/location/rappelEntretien';
import type { ApercuRappels } from '../../../../lib/location/rappelEntretienRepo';
import { API_ENTRETIENS, API_LECTURE_LOCATION } from './Entretiens';

/**
 * ══ 🔴🔴 PARAMÈTRES LOCATION › « RAPPELS D'ENTRETIEN » (Arno, 01/12/2026, 11h34, lot E3) ════════════════════════════════════════════════════════════
 * « un interrupteur "Envoi automatique des rappels d'entretien", désactivé par défaut » ; l'aperçu « Mails qui partiraient au prochain passage » (locataire,
 * bien, entretiens, date) ; le journal des passages (envoyés, ignorés et pourquoi). Activer demande une confirmation : les mails partent pour de bon.
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` (les types du dépôt seulement).
 */
export const TITRE_INTERRUPTEUR = 'Envoi automatique des rappels d’entretien';
const dateFr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const MOT_PASSAGE: Record<string, string> = { passage: 'Passage', interrupteur_coupe: 'Interrupteur coupé : aucun envoi', echec: 'Échec de mise en file' };

export function OngletRappelsEntretien() {
  const [lu, setLu] = useState<ApercuRappels | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [confirmer, setConfirmer] = useState<boolean | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  useEffect(() => {
    let vivant = true;
    fetch(`${API_LECTURE_LOCATION}?rappelsEntretien=1&v=${version}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: ApercuRappels; message?: string }>)
      .then((d) => { if (!vivant) return; if (d.etat === 'ok' && d.data) setLu(d.data); else setErreur(d.message ?? 'Lecture impossible.'); })
      .catch(() => { if (vivant) setErreur('Lecture impossible : le serveur n’a pas répondu.'); });
    return () => { vivant = false; };
  }, [version]);
  const poser = async (actif: boolean): Promise<void> => {
    setEnvoi(true); setMotif(null); setInfo(null);
    try {
      const r = await fetch(API_ENTRETIENS, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' }, body: JSON.stringify({ action: 'interrupteur', actif }) });
      const d = await r.json().catch(() => ({})) as { etat?: string; motif?: string; message?: string };
      if (d.etat === 'ok') { setInfo(actif ? 'Envoi automatique activé.' : 'Envoi automatique désactivé : aucun rappel ne partira.'); setConfirmer(null); setVersion((v) => v + 1); return; }
      setMotif(d.motif ?? d.message ?? (r.status === 403 ? 'Accès refusé : droit « Location » nécessaire.' : 'Enregistrement refusé.'));
    } catch { setMotif('Enregistrement impossible : le serveur n’a pas répondu. Rien n’a été modifié.'); } finally { setEnvoi(false); }
  };
  if (lu === null) return <p className="plo-muet" role="status">{erreur ?? 'Lecture…'}</p>;
  const actif = lu.interrupteur.actif;
  return (
    <section className="rpe" data-onglet-rappels-entretien>
      <style>{CSS_RAPPELS}</style>
      {!lu.disponible && <p className="plo-alerte" role="status" data-rpe-sans-529>Mise à jour de la base à appliquer (migration 529) : aucun rappel automatique ne part, et l’interrupteur ne s’enregistre pas encore.</p>}
      <div className="rpe-inter" data-rpe-interrupteur={actif ? 'actif' : 'coupe'}>
        <label className="rpe-bascule">
          <input type="checkbox" role="switch" checked={actif} disabled={envoi || !lu.disponible} aria-checked={actif}
            onChange={(e) => { setMotif(null); setInfo(null); setConfirmer(e.target.checked); }} data-rpe-bascule />
          <span className="rpe-piste" aria-hidden="true"><span className="rpe-curseur" /></span>
          <strong>{TITRE_INTERRUPTEUR}</strong>
        </label>
        <p className={actif ? 'rpe-etat rpe-etat--actif' : 'rpe-etat'} data-rpe-etat>{actif ? 'Activé' : 'Désactivé'}
          {lu.interrupteur.poseLe !== null && <span className="plo-muet"> — depuis le {lu.interrupteur.poseLe} par {lu.interrupteur.posePar}</span>}
          {lu.interrupteur.poseLe === null && <span className="plo-muet"> — réglage par défaut : aucun rappel automatique ne part</span>}</p>
      </div>
      {confirmer !== null && (
        <div className="rpe-confirmer" role="alertdialog" aria-label="Confirmer" data-rpe-confirmer={confirmer ? 'activer' : 'desactiver'}>
          <p>{confirmer
            ? `Les rappels partiront RÉELLEMENT aux locataires, depuis gestion@, à partir du prochain passage (un jour ouvré, entre ${HEURE_DEBUT_RAPPEL} h et ${HEURE_FIN_RAPPEL} h) : ${lu.rappels.length} mail${lu.rappels.length > 1 ? 's' : ''} au prochain passage, d’après l’aperçu ci-dessous.`
            : 'Plus aucun rappel automatique ne partira. Les mails déjà partis restent dans les échanges et l’historique des biens.'}</p>
          <div className="plo-boutons">
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setConfirmer(null)} disabled={envoi} data-rpe-annuler>Annuler</button>
            <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => { void poser(confirmer); }} disabled={envoi} data-rpe-valider>
              {envoi ? 'Enregistrement…' : confirmer ? 'Activer l’envoi automatique' : 'Désactiver'}</button>
          </div>
        </div>)}
      {motif !== null && <p className="plo-erreur" role="alert" data-rpe-motif>{motif}</p>}
      {info !== null && <p className="plo-ok" role="status" data-rpe-info>{info}</p>}
      <p className="plo-note">Le rappel part 45 jours avant la date anniversaire d’un entretien (le jour ouvré suivant si c’est un samedi, un dimanche ou un jour férié),
        entre {HEURE_DEBUT_RAPPEL} h et {HEURE_FIN_RAPPEL} h : une seule fois par échéance et par locataire, un mail par locataire qui cite tous ses entretiens dus,
        avec le modèle « Rappel d’entretien ». Jamais pour une date déjà dépassée, ni sans adresse e-mail.</p>

      <h3 className="plo-h3">Mails qui partiraient au prochain passage — le {dateFr(lu.jour)}{!actif && <span className="plo-muet"> (si l’envoi était activé)</span>}</h3>
      {lu.rappels.length === 0 ? <p className="plo-muet" data-rpe-aucun>Aucun mail ne partirait.</p> : (
        <ul className="rpe-liste" data-rpe-rappels>
          {lu.rappels.map((r) => (
            <li key={r.cle} data-rpe-rappel={r.cle}><strong>{r.locataire}</strong> <span className="plo-muet">· {r.a.join(', ')}</span>
              <span className="rpe-bien">{r.logement}</span>
              <span className="rpe-ent">{r.entretiens.map((e) => `${e.libelle} avant le ${e.date !== null ? dateFr(e.date) : '—'}`).join(' · ')}</span></li>
          ))}
        </ul>)}
      {lu.ignores.length > 0 && <>
        <h3 className="plo-h3">Ignorés au prochain passage</h3>
        <ul className="rpe-liste" data-rpe-ignores>
          {lu.ignores.map((i) => (
            <li key={`${i.cle}:${i.raison}`} data-rpe-ignore={i.raison}><strong>{i.locataire}</strong> <span className="rpe-bien">{i.logement}</span>
              <span className="rpe-ent">{i.entretiens.join(' · ')} — <span className="rpe-raison">{i.motif}</span></span></li>
          ))}
        </ul></>}

      <h3 className="plo-h3">Journal des passages</h3>
      {lu.passages.length === 0 ? <p className="plo-muet" data-rpe-journal-vide>Aucun passage pour l’instant.</p> : (
        <ol className="rpe-liste" data-rpe-journal>
          {lu.passages.map((p, i) => (
            <li key={i} data-rpe-passage={p.sorte}><strong>{p.le}</strong> — {MOT_PASSAGE[p.sorte] ?? p.sorte}
              {p.sorte !== 'echec' && <span className="plo-muet"> · {p.envoyes} envoyé{p.envoyes > 1 ? 's' : ''}, {p.ignores} ignoré{p.ignores > 1 ? 's' : ''}</span>}</li>
          ))}
        </ol>)}
    </section>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme. */
export const CSS_RAPPELS = `
.rpe{display:flex;flex-direction:column;gap:10px}
.rpe-inter{display:flex;flex-direction:column;gap:4px;padding:12px;border:1px solid var(--color-svv-line);border-radius:12px;background:var(--color-svv-surface)}
.rpe-bascule{position:relative;display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer;flex-wrap:wrap}
.rpe-bascule input{position:absolute;top:0;left:0;opacity:0;width:1px;height:1px;margin:0}
.rpe-piste{position:relative;flex:0 0 auto;width:44px;height:24px;border-radius:999px;background:var(--color-svv-line);transition:background .15s}
.rpe-curseur{position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:var(--color-svv-blanc);transition:transform .15s}
.rpe-bascule input:checked + .rpe-piste{background:var(--color-svv-green)}
.rpe-bascule input:checked + .rpe-piste .rpe-curseur{transform:translateX(20px)}
.rpe-bascule input:focus-visible + .rpe-piste{outline:2px solid var(--color-svv-ink);outline-offset:2px}
.rpe-bascule input:disabled + .rpe-piste{opacity:.5}
.rpe-etat{margin:0;font-weight:700}
.rpe-etat--actif{color:var(--color-svv-green)}
.rpe-confirmer{border:2px solid var(--color-svv-red);border-radius:12px;padding:12px}
.rpe-confirmer p{margin:0 0 8px}
.rpe-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.rpe-liste li{border:1px solid var(--color-svv-line);border-radius:10px;padding:8px 10px;overflow-wrap:anywhere}
.rpe-bien,.rpe-ent{display:block}
.rpe-raison{color:var(--color-svv-red);font-weight:700}
@media (prefers-reduced-motion: reduce){.rpe-piste,.rpe-curseur{transition:none}}
`;

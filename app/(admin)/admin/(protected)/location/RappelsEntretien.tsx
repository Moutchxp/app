'use client';

import { useEffect, useState } from 'react';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
import { HEURE_DEBUT_RAPPEL, HEURE_FIN_RAPPEL } from '../../../../lib/location/rappelEntretien';
import type { ApercuRappels } from '../../../../lib/location/rappelEntretienRepo';
import type { ApercuAlertes } from '../../../../lib/location/alerteEntretienRepo';
import { TITRE_INTERRUPTEUR_DATE } from '../../../../lib/location/alerteDateEntretien';
import { API_ENTRETIENS, API_LECTURE_LOCATION } from './Entretiens';

/**
 * ══ 🔴🔴 PARAMÈTRES LOCATION › « RAPPELS D'ENTRETIEN » (Arno, 01/12/2026, 11h34, lot E3) ════════════════════════════════════════════════════════════
 * « un interrupteur "Envoi automatique des rappels d'entretien", désactivé par défaut » ; l'aperçu « Mails qui partiraient au prochain passage » (locataire,
 * bien, entretiens, date) ; le journal des passages (envoyés, ignorés et pourquoi). Activer demande une confirmation : les mails partent pour de bon.
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` (les types du dépôt seulement).
 */
export const TITRE_INTERRUPTEUR = 'Envoi automatique des rappels d’entretien';
const dateFr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
export const MOT_PASSAGE: Record<string, string> = { passage: 'Passage', interrupteur_coupe: 'Interrupteur coupé : aucun envoi', echec: 'Échec de mise en file' };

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
      <BasculeConfirmee prefixe="rpe" titre={TITRE_INTERRUPTEUR} etat={lu.interrupteur} disponible={lu.disponible} envoi={envoi} confirmer={confirmer}
        defaut="réglage par défaut : aucun rappel automatique ne part" onDemande={(v) => { setMotif(null); setInfo(null); setConfirmer(v); }}
        onAnnuler={() => setConfirmer(null)} onValider={(v) => { void poser(v); }} motActiver="Activer l’envoi automatique"
        texteConfirmer={(v) => (v
          ? `Les rappels partiront RÉELLEMENT aux locataires, depuis gestion@, à partir du prochain passage (un jour ouvré, entre ${HEURE_DEBUT_RAPPEL} h et ${HEURE_FIN_RAPPEL} h) : ${lu.rappels.length} mail${lu.rappels.length > 1 ? 's' : ''} au prochain passage, d’après l’aperçu ci-dessous.`
          : 'Plus aucun rappel automatique ne partira. Les mails déjà partis restent dans les échanges et l’historique des biens.')} />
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
      <SectionAlertesGestion />
      <SectionAlertesDate />
    </section>
  );
}

/** L'interrupteur avec sa confirmation (rappels aux locataires, alertes au service gestion) ; `prefixe` : les repères `data-<prefixe>-…`. */
export function BasculeConfirmee({ prefixe, titre, etat, disponible, envoi, confirmer, defaut, onDemande, onAnnuler, onValider, texteConfirmer, motActiver }: {
  prefixe: string; titre: string; etat: { actif: boolean; poseLe: string | null; posePar: string | null }; disponible: boolean; envoi: boolean;
  confirmer: boolean | null; defaut: string; onDemande: (v: boolean) => void; onAnnuler: () => void; onValider: (v: boolean) => void;
  texteConfirmer: (v: boolean) => string; motActiver: string }) {
  const d = (k: string, v: string = ''): Record<string, string> => ({ [`data-${prefixe}-${k}`]: v });
  const actif = etat.actif;
  return <>
    <div className="rpe-inter" {...d('interrupteur', actif ? 'actif' : 'coupe')}>
      <label className="rpe-bascule">
        <input type="checkbox" role="switch" checked={actif} disabled={envoi || !disponible} aria-checked={actif}
          onChange={(e) => onDemande(e.target.checked)} {...d('bascule')} />
        <span className="rpe-piste" aria-hidden="true"><span className="rpe-curseur" /></span>
        <strong>{titre}</strong>
      </label>
      <p className={actif ? 'rpe-etat rpe-etat--actif' : 'rpe-etat'} {...d('etat')}>{actif ? 'Activé' : 'Désactivé'}
        {etat.poseLe !== null && <span className="plo-muet"> — depuis le {etat.poseLe} par {etat.posePar}</span>}
        {etat.poseLe === null && <span className="plo-muet"> — {defaut}</span>}</p>
    </div>
    {confirmer !== null && (
      <div className="rpe-confirmer" role="alertdialog" aria-label="Confirmer" {...d('confirmer', confirmer ? 'activer' : 'desactiver')}>
        <p>{texteConfirmer(confirmer)}</p>
        <div className="plo-boutons">
          <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={onAnnuler} disabled={envoi} {...d('annuler')}>Annuler</button>
          <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => onValider(confirmer)} disabled={envoi} {...d('valider')}>
            {envoi ? 'Enregistrement…' : confirmer ? motActiver : 'Désactiver'}</button>
        </div>
      </div>)}
  </>;
}

export const TITRE_ALERTES_GESTION = 'Alertes au service gestion';
/**
 * ══ 🔴🔴 (Arno, 01/12/2026, 14h07, lot F1) « ALERTES AU SERVICE GESTION » : l'interrupteur (DÉSACTIVÉ par défaut, indépendant de celui des rappels aux
 * locataires), « Alertes qui partiraient au prochain passage » (bien, rang, entretiens dépassés, locataires) et le journal des passages.
 */
function SectionAlertesGestion() {
  const [lu, setLu] = useState<ApercuAlertes | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [confirmer, setConfirmer] = useState<boolean | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  useEffect(() => {
    let vivant = true;
    fetch(`${API_LECTURE_LOCATION}?alertesEntretien=1&v=${version}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: ApercuAlertes; message?: string }>)
      .then((d) => { if (!vivant) return; if (d.etat === 'ok' && d.data) setLu(d.data); else setErreur(d.message ?? 'Lecture impossible.'); })
      .catch(() => { if (vivant) setErreur('Lecture impossible : le serveur n’a pas répondu.'); });
    return () => { vivant = false; };
  }, [version]);
  const poser = async (actif: boolean): Promise<void> => {
    setEnvoi(true); setMotif(null); setInfo(null);
    try {
      const r = await fetch(API_ENTRETIENS, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' }, body: JSON.stringify({ action: 'interrupteur-alertes', actif }) });
      const d = await r.json().catch(() => ({})) as { etat?: string; motif?: string; message?: string };
      if (d.etat === 'ok') { setInfo(actif ? 'Alertes au service gestion activées.' : 'Alertes au service gestion désactivées : aucune alerte ne partira.'); setConfirmer(null); setVersion((v) => v + 1); return; }
      setMotif(d.motif ?? d.message ?? (r.status === 403 ? 'Accès refusé : droit « Location » nécessaire.' : 'Enregistrement refusé.'));
    } catch { setMotif('Enregistrement impossible : le serveur n’a pas répondu. Rien n’a été modifié.'); } finally { setEnvoi(false); }
  };
  if (lu === null) return <p className="plo-muet" role="status">{erreur ?? 'Lecture…'}</p>;
  return (
    <section className="rpe rpe-alertes" data-rpa-section>
      <h3 className="plo-h3">{TITRE_ALERTES_GESTION}</h3>
      {!lu.disponible && <p className="plo-alerte" role="status" data-rpa-sans-530>Mise à jour de la base à appliquer (migration 530) : aucune alerte ne part, et l’interrupteur ne s’enregistre pas encore.</p>}
      <BasculeConfirmee prefixe="rpa" titre={TITRE_ALERTES_GESTION} etat={lu.interrupteur} disponible={lu.disponible} envoi={envoi} confirmer={confirmer}
        defaut="réglage par défaut : aucune alerte ne part" onDemande={(v) => { setMotif(null); setInfo(null); setConfirmer(v); }}
        onAnnuler={() => setConfirmer(null)} onValider={(v) => { void poser(v); }} motActiver="Activer les alertes"
        texteConfirmer={(v) => (v
          ? `Un mail d’alerte partira à ${lu.destinataire} pour chaque bien dont un entretien est dépassé, puis tous les 15 jours jusqu’au justificatif : ${lu.alertes.length} alerte${lu.alertes.length > 1 ? 's' : ''} au prochain passage, d’après l’aperçu ci-dessous.`
          : 'Plus aucune alerte ne partira au service gestion. Les alertes déjà parties restent dans la boîte et l’historique des biens.')} />
      {motif !== null && <p className="plo-erreur" role="alert" data-rpa-motif>{motif}</p>}
      {info !== null && <p className="plo-ok" role="status" data-rpa-info>{info}</p>}
      <p className="plo-note">Quand un entretien est dépassé sans justificatif, un mail part à <strong>{lu.destinataire}</strong> (un par bien) le premier jour ouvré, entre
        {' '}{HEURE_DEBUT_RAPPEL} h et {HEURE_FIN_RAPPEL} h, puis tous les 15 jours (le jour ouvré suivant si c’est un samedi, un dimanche ou un jour férié), jusqu’au justificatif.
        Il donne les coordonnées des locataires et un bouton qui ouvre la boîte d’entretien de chacun, la relance pré-remplie : rien ne part au locataire sans « Envoyer ».</p>
      <h3 className="plo-h3">Alertes qui partiraient au prochain passage — le {dateFr(lu.jour)}{!lu.interrupteur.actif && <span className="plo-muet"> (si les alertes étaient activées)</span>}</h3>
      {lu.alertes.length === 0 ? <p className="plo-muet" data-rpa-aucune>Aucune alerte ne partirait.</p> : (
        <ul className="rpe-liste" data-rpa-alertes>
          {lu.alertes.map((a) => (
            <li key={a.lotId} data-rpa-alerte={a.lotId}><strong>{a.logement}</strong> <span className="plo-muet">· relance n°{a.rang}</span>
              <span className="rpe-ent">{a.echeances.map((e) => `${e.libelle} : date limite le ${e.date !== null ? dateFr(e.date) : '—'}, ${e.joursRetard} jour${e.joursRetard > 1 ? 's' : ''} de retard`).join(' · ')}</span>
              <span className="rpe-bien">{a.locataires.map((l) => `${l.nom} (${l.telephones.length > 0 ? l.telephones.join(', ') : 'aucun téléphone'})`).join(' · ')}</span></li>
          ))}
        </ul>)}
      <h3 className="plo-h3">Journal des alertes</h3>
      {lu.passages.length === 0 ? <p className="plo-muet" data-rpa-journal-vide>Aucun passage pour l’instant.</p> : (
        <ol className="rpe-liste" data-rpa-journal>
          {lu.passages.map((p, i) => (
            <li key={i} data-rpa-passage={p.sorte}><strong>{p.le}</strong> — {MOT_PASSAGE[p.sorte] ?? p.sorte}
              {p.sorte === 'passage' && <span className="plo-muet"> · {p.envoyes} alerte{p.envoyes > 1 ? 's' : ''}</span>}</li>
          ))}
        </ol>)}
    </section>
  );
}

type LectureInterrupteurDate = { disponible: boolean; actif: boolean; poseLe: string | null; posePar: string | null; journal: { le: string; actif: boolean; par: string }[] };
/**
 * ══ 🔴🔴 (Arno, 01/12/2026, 18h04) « ALERTES INTERNES : DATE D'ENTRETIEN À RENSEIGNER » : ACTIVÉ par défaut (envoi interne à l'équipe uniquement). Quand un
 * bien passe en gestion — ou que « Entretien à prévoir » passe à Oui — avec un entretien sans date, un mail part à l'utilisateur qui a validé et à la Gestion.
 * La confirmation avant de basculer, et le journal (qui, quand).
 */
function SectionAlertesDate() {
  const [lu, setLu] = useState<LectureInterrupteurDate | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [confirmer, setConfirmer] = useState<boolean | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  useEffect(() => {
    let vivant = true;
    fetch(`${API_LECTURE_LOCATION}?alertesDateEntretien=1&v=${version}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: LectureInterrupteurDate; message?: string }>)
      .then((d) => { if (!vivant) return; if (d.etat === 'ok' && d.data) setLu(d.data); else setErreur(d.message ?? 'Lecture impossible.'); })
      .catch(() => { if (vivant) setErreur('Lecture impossible : le serveur n’a pas répondu.'); });
    return () => { vivant = false; };
  }, [version]);
  const poser = async (actif: boolean): Promise<void> => {
    setEnvoi(true); setMotif(null); setInfo(null);
    try {
      const r = await fetch(API_ENTRETIENS, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' }, body: JSON.stringify({ action: 'interrupteur-date-a-renseigner', actif }) });
      const d = await r.json().catch(() => ({})) as { etat?: string; motif?: string; message?: string };
      if (d.etat === 'ok') { setInfo(actif ? 'Alertes « date d’entretien à renseigner » activées.' : 'Alertes « date d’entretien à renseigner » désactivées : aucune ne partira.'); setConfirmer(null); setVersion((v) => v + 1); return; }
      setMotif(d.motif ?? d.message ?? (r.status === 403 ? 'Accès refusé : droit « Location » nécessaire.' : 'Enregistrement refusé.'));
    } catch { setMotif('Enregistrement impossible : le serveur n’a pas répondu. Rien n’a été modifié.'); } finally { setEnvoi(false); }
  };
  if (lu === null) return <p className="plo-muet" role="status">{erreur ?? 'Lecture…'}</p>;
  return (
    <section className="rpe rpe-alertes-date" data-rpd-section>
      <h3 className="plo-h3">{TITRE_INTERRUPTEUR_DATE}</h3>
      {!lu.disponible && <p className="plo-alerte" role="status" data-rpd-sans-535>Mise à jour de la base à appliquer (migration 535) : aucune alerte ne part, et l’interrupteur ne s’enregistre pas encore.</p>}
      <BasculeConfirmee prefixe="rpd" titre={TITRE_INTERRUPTEUR_DATE} etat={lu} disponible={lu.disponible} envoi={envoi} confirmer={confirmer}
        defaut={lu.disponible ? 'réglage par défaut : activé (envoi interne à l’équipe uniquement)' : 'migration 535 à appliquer : rien ne part tant qu’elle ne l’est pas'} onDemande={(v) => { setMotif(null); setInfo(null); setConfirmer(v); }}
        onAnnuler={() => setConfirmer(null)} onValider={(v) => { void poser(v); }} motActiver="Activer les alertes"
        texteConfirmer={(v) => (v
          ? 'Quand un bien passe en gestion, ou que « Entretien à prévoir » passe à Oui, avec un entretien sans date anniversaire, un mail interne partira à l’utilisateur qui a validé et à la Gestion (une seule fois par entretien).'
          : 'Plus aucune alerte « date d’entretien à renseigner » ne partira. Les biens restent dans « Date à renseigner » ; les alertes déjà parties restent dans la boîte et l’historique des biens.')} />
      {motif !== null && <p className="plo-erreur" role="alert" data-rpd-motif>{motif}</p>}
      {info !== null && <p className="plo-ok" role="status" data-rpd-info>{info}</p>}
      <p className="plo-note">Un mail par destinataire (l’utilisateur qui a validé le bien, et la Gestion ; un seul si c’est la même adresse), depuis la boîte Gestion, rangé dans l’historique du bien comme « alerte interne ». Il propose le modèle « Demande au propriétaire ». Rien de rétroactif : les biens déjà en « Date à renseigner » ne reçoivent rien.</p>
      <h3 className="plo-h3">Journal de l’interrupteur</h3>
      {lu.journal.length === 0 ? <p className="plo-muet" data-rpd-journal-vide>Aucune bascule : réglage par défaut (activé).</p> : (
        <ol className="rpe-liste" data-rpd-journal>
          {lu.journal.map((j, i) => <li key={i} data-rpd-bascule={j.actif ? 'actif' : 'coupe'}><strong>{j.le}</strong> — {j.actif ? 'Activé' : 'Désactivé'} par {j.par}</li>)}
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
.rpe-alertes{margin-top:18px;padding-top:12px;border-top:1px solid var(--color-svv-line)}
@media (prefers-reduced-motion: reduce){.rpe-piste,.rpe-curseur{transition:none}}
`;

'use client';

import { useEffect, useState } from 'react';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
import { HEURE_DEBUT_RAPPEL, HEURE_FIN_RAPPEL } from '../../../../lib/location/rappelEntretien';
import { CONFIGS_SUIVIS, type ConfigSuivi } from '../../../../lib/suivis/configSuivis';
import type { CleSuiviAnnuel } from '../../../../lib/suivis/modelesSuivis';
import { API_LECTURE_LOCATION } from './Entretiens';
import { BasculeConfirmee, CSS_RAPPELS, MOT_PASSAGE } from './RappelsEntretien';

/**
 * ══ 🔴🔴 PARAMÈTRES LOCATION › « SUIVIS ANNUELS » (Arno, 01/12/2026, 21h28) ═════════════════════════════════════════════════════════════════════════
 * « Deux interrupteurs par suivi dans Paramètres (rappels et alertes internes), DÉSACTIVÉS par défaut, avec aperçu et journal. » Pour chaque suivi branché :
 * « Envoi automatique des rappels » (J-15) et « Alertes au service gestion » (au passage en dépassé puis tous les 15 jours ; et la « date à renseigner »
 * d'un nouveau bien) — le composant d'interrupteur des Entretiens (confirmation avant toute bascule, une ligne de plus en base, jamais effacée), ce qui
 * partirait au prochain passage, le journal des passages et des bascules.
 */
type Interrupteur = { actif: boolean; poseLe: string | null; posePar: string | null; journal: { le: string; actif: boolean; par: string }[] };
type Passage = { jour: string; sorte: string; envoyes: number; ignores: number; le: string };
interface Apercu {
  disponible: boolean; jour: string;
  /** 🔴🔴 (Arno, 02/12/2026) taxe foncière : l'envoi automatique est le mail du 15 septembre (un par propriétaire, tous ses biens) ; `jour` est ce 15/09 */
  quinzeSeptembre?: true; jourAlertes?: string;
  rappel: { interrupteur: Interrupteur; prevus: { cle: string; logement: string; nom: string; a: string[]; echeance: string; biens?: number }[]; ignores: { cle: string; logement: string; nom: string; motif: string }[]; passages: Passage[] };
  alerte: { interrupteur: Interrupteur; prevues: { cle: string; logement: string; echeance: string; rang: number; joursRetard: number }[]; passages: Passage[] };
}
const dateFr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
export const SUIVIS_DANS_PARAMETRES = (): ConfigSuivi[] => (['assurance_locataire', 'assurance_pno', 'taxe_fonciere'] as const).map((c) => CONFIGS_SUIVIS[c]).filter((x): x is ConfigSuivi => x !== undefined);

export function OngletSuivisAnnuels() {
  return (
    <section className="rpe" data-onglet-suivis-annuels>
      <style>{CSS_RAPPELS}</style>
      {SUIVIS_DANS_PARAMETRES().map((c) => <SectionSuivi key={c.cle} cfg={c} />)}
    </section>
  );
}

function SectionSuivi({ cfg }: { cfg: ConfigSuivi }) {
  const suivi = cfg.cle as CleSuiviAnnuel;
  const [lu, setLu] = useState<Apercu | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [confirmer, setConfirmer] = useState<{ sorte: 'rappel' | 'alerte'; actif: boolean } | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  useEffect(() => {
    let vivant = true;
    fetch(`${API_LECTURE_LOCATION}?apercuSuivi=${suivi}&v=${version}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: Apercu; message?: string }>)
      .then((d) => { if (!vivant) return; if (d.etat === 'ok' && d.data) setLu(d.data); else setErreur(d.message ?? 'Lecture impossible.'); })
      .catch(() => { if (vivant) setErreur('Lecture impossible : le serveur n’a pas répondu.'); });
    return () => { vivant = false; };
  }, [version, suivi]);
  const poser = async (sorte: 'rappel' | 'alerte', actif: boolean): Promise<void> => {
    setEnvoi(true); setMotif(null);
    try {
      const r = await fetch(cfg.apiEcriture, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' },
        body: JSON.stringify({ action: 'interrupteur', sorte, actif, ...cfg.corpsEcriture }) });
      const d = await r.json().catch(() => ({})) as { etat?: string; motif?: string; message?: string };
      if (d.etat === 'ok') { setConfirmer(null); setVersion((v) => v + 1); return; }
      setMotif(d.motif ?? d.message ?? (r.status === 403 ? 'Accès refusé : droit « Location » nécessaire.' : 'Enregistrement refusé.'));
    } catch { setMotif('Enregistrement impossible : le serveur n’a pas répondu. Rien n’a été modifié.'); } finally { setEnvoi(false); }
  };
  const p = cfg.cle === 'assurance_locataire' ? 'locataires' : 'propriétaires';
  // 🔴🔴 (Arno, 02/12/2026, 10h22 et 10h34) « seul le premier mail est automatique, les suivants sont manuels » : la taxe foncière n'a qu'un envoi, le 15/09
  const quinze = lu?.quinzeSeptembre === true;
  return (
    <div className="rps" data-suivi-parametres={suivi}>
      <h2 className="plo-h3">{cfg.titre}</h2>
      {lu === null ? <p className="plo-muet" role="status">{erreur ?? 'Lecture…'}</p> : <>
        {!lu.disponible && <p className="plo-alerte" role="status" data-rps-sans-537>Mise à jour de la base à appliquer (migration 537) : rien ne part, et les interrupteurs ne s’enregistrent pas encore.</p>}
        {(['rappel', 'alerte'] as const).map((sorte) => {
          const bloc = sorte === 'rappel' ? lu.rappel : lu.alerte;
          const nombre = sorte === 'rappel' ? lu.rappel.prevus.length : lu.alerte.prevues.length;
          return (
            <div key={sorte} className="rps-bloc" data-rps-bloc={sorte}>
              <BasculeConfirmee prefixe={`rps-${sorte}`} titre={sorte === 'rappel' ? (quinze ? 'Mail automatique du 15 septembre' : 'Envoi automatique des rappels (J-15)') : 'Alertes au service gestion'}
                etat={bloc.interrupteur} disponible={lu.disponible} envoi={envoi} confirmer={confirmer?.sorte === sorte ? confirmer.actif : null}
                defaut={sorte === 'rappel' ? (quinze ? 'réglage par défaut : le mail du 15 septembre ne part pas' : 'réglage par défaut : aucun rappel automatique ne part') : 'réglage par défaut : aucune alerte ne part'}
                onDemande={(v) => { setMotif(null); setConfirmer({ sorte, actif: v }); }} onAnnuler={() => setConfirmer(null)} onValider={(v) => { void poser(sorte, v); }}
                motActiver={sorte === 'rappel' ? (quinze ? 'Activer le mail du 15 septembre' : 'Activer l’envoi automatique') : 'Activer les alertes'}
                texteConfirmer={(v) => (!v ? 'Plus rien ne partira automatiquement. Les mails déjà partis restent dans les échanges et l’historique des biens.'
                  : sorte === 'rappel' && quinze ? `Le mail du 15 septembre partira RÉELLEMENT aux propriétaires, depuis gestion@, le ${dateFr(lu.jour)} entre ${HEURE_DEBUT_RAPPEL} h et ${HEURE_FIN_RAPPEL} h (le 15/09, ou le jour ouvré suivant) : un mail par propriétaire, qui liste tous ses biens en attente — ${nombre} mail${nombre > 1 ? 's' : ''}, d’après l’aperçu. Aucune relance automatique ne suit : les relances se font à la main. Rien n’est envoyé pour une année déjà passée.`
                  : sorte === 'rappel' ? `Les rappels partiront RÉELLEMENT aux ${p}, depuis gestion@, à partir du prochain passage (un jour ouvré, entre ${HEURE_DEBUT_RAPPEL} h et ${HEURE_FIN_RAPPEL} h) : ${nombre} mail${nombre > 1 ? 's' : ''} au prochain passage, d’après l’aperçu.`
                    : `Les alertes partiront RÉELLEMENT au service gestion à partir du prochain passage : ${nombre} alerte${nombre > 1 ? 's' : ''} au prochain passage, d’après l’aperçu ; et une alerte « date à renseigner » pour chaque nouveau bien sans date.`)} />
              <h3 className="plo-h3">{sorte === 'rappel' && quinze ? <>Mails qui partiraient au prochain 15/09 — le {dateFr(lu.jour)}</>
                : <>{sorte === 'rappel' ? 'Mails' : 'Alertes'} qui partiraient au prochain passage — le {dateFr(sorte === 'alerte' && lu.jourAlertes !== undefined ? lu.jourAlertes : lu.jour)}</>}{!bloc.interrupteur.actif && <span className="plo-muet"> (si l’envoi était activé)</span>}</h3>
              {nombre === 0 ? <p className="plo-muet" data-rps-aucun={sorte}>Rien ne partirait.</p> : (
                <ul className="rpe-liste" data-rps-prevus={sorte}>
                  {sorte === 'rappel'
                    ? lu.rappel.prevus.map((r) => <li key={`${r.cle}-${r.a.join()}`} data-rps-prevu={r.cle}><strong>{r.nom}</strong> <span className="plo-muet">· {r.a.join(', ')}</span><span className="rpe-bien">{r.logement}</span>
                      <span className="rpe-ent">{quinze ? `${r.biens ?? 1} bien${(r.biens ?? 1) > 1 ? 's' : ''} · avant le ${dateFr(r.echeance)}` : `échéance le ${dateFr(r.echeance)}`}</span></li>)
                    : lu.alerte.prevues.map((a) => <li key={a.cle}><strong>{a.logement}</strong><span className="rpe-ent">échéance du {dateFr(a.echeance)} — {a.joursRetard} jour{a.joursRetard > 1 ? 's' : ''} de retard (relance n°{a.rang})</span></li>)}
                </ul>)}
              {sorte === 'rappel' && lu.rappel.ignores.length > 0 && <ul className="rpe-liste" data-rps-ignores>
                {lu.rappel.ignores.map((i) => <li key={`${i.cle}-${i.nom}`}><strong>{i.nom}</strong> <span className="rpe-bien">{i.logement}</span> <span className="rpe-raison">{i.motif}</span></li>)}</ul>}
              <h3 className="plo-h3">Journal</h3>
              {bloc.passages.length === 0 && bloc.interrupteur.journal.length === 0 ? <p className="plo-muet" data-rps-journal-vide={sorte}>Aucun passage ni aucune bascule pour l’instant.</p> : (
                <ol className="rpe-liste" data-rps-journal={sorte}>
                  {bloc.interrupteur.journal.map((j, i) => <li key={`b${i}`}><strong>{j.le}</strong> — {j.actif ? 'activé' : 'désactivé'} par {j.par}</li>)}
                  {bloc.passages.map((x, i) => <li key={`p${i}`}><strong>{x.le}</strong> — {MOT_PASSAGE[x.sorte] ?? x.sorte}{x.sorte !== 'echec' && <span className="plo-muet"> · {x.envoyes} envoyé{x.envoyes > 1 ? 's' : ''}</span>}</li>)}
                </ol>)}
            </div>);
        })}
        {motif !== null && <p className="plo-erreur" role="alert" data-rps-motif>{motif}</p>}
      </>}
    </div>
  );
}

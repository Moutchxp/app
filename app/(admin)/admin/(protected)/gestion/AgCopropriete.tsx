'use client';

import { ArreteComptes } from './ArreteComptes';
import { useEffect, useState } from 'react';
import { A_RATTACHER, AG_EN_ATTENTE_MAX, dateFr, jourFrDe, LIBELLE_NATURE_AG, LIBELLE_ORIGINE_AG, LIBELLE_STATUT_AG, ligneEntreeAg, MENTION_AG_OFFICIELLE, natureDe, NOTE_PV_MAX,
  pvsDeLaCopropriete, resumeAgCopropriete, SIGLE_NATURE_AG, TITRE_BLOC_AG, traceCorrection, verifierAgOfficielle, verifierPv, type ChampPv, type EntreeAg,
  type NatureAg, type ResumeAgCopropriete, type SaisiePv, changementsAg } from '../../../../lib/location/agCopropriete';
import type { Changement } from '../../../../lib/gestion/confirmerModification';
import { FenetreConfirmerModification } from '../_composants/FenetreConfirmerModification';

/**
 * ══ 🔴🔴 LE BLOC « AG DE LA COPROPRIÉTÉ » (Arno, 16/11/2026, migration 475) ═══════════════════════════════════════════════════════════════════
 * Sur la fiche du bien (Location et Gestion), à côté du digicode, et dans la fiche syndic (par copropriété) : l'historique des AG — dates,
 * dernière tenue / prochaine, statut OFFICIELLE ou PROJETÉE (distincts à l'œil), qui, quand, d'où (sortie n° …, fiche du bien…). Les AG sont
 * celles de la COPROPRIÉTÉ : un changement de syndic n'y change rien. LECTURE SEULE (`/api/admin/gestion/immeubles/ag`).
 * ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
const API = '/api/admin/gestion/immeubles/ag';
interface Lu { copropriete: string | null; immeuble: string | null; applicable: boolean; entrees: EntreeAg[]; pv?: boolean }

/** Aujourd'hui à Paris, « AAAA-MM-JJ ». */
const aujourdhui = (): string => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

/**
 * `edition` (🔴 Arno, 17/11/2026, migration 481 — la FICHE COPROPRIÉTÉ seule) : « + Ajouter un PV d'AG » (date du PV, AGO / AGE, note),
 * l'historique des PV du plus récent au plus ancien (type, auteur, date de saisie) avec « Corriger » (trace, rien d'effacé), puis les autres
 * dates comme avant. Sans `edition` (fiche du bien, fiche syndic) : la lecture seule d'avant.
 */
export function AgCopropriete({ lotId, immeuble, edition = false, onEnregistre }: { lotId?: number; immeuble?: string; edition?: boolean;
  /** 🔴 (Arno, 23/11/2026) une date d'AG ajoutée ou corrigée : la fiche le dit (« Date d'AG du 04/11/2026 enregistrée. ») */
  onEnregistre?: (date: string) => void }) {
  const q = lotId !== undefined ? `lotId=${lotId}` : `immeuble=${encodeURIComponent(immeuble ?? '')}`;
  const [lu, setLu] = useState<{ q: string; etat: 'ok'; data: Lu } | { q: string; etat: 'sans_schema' | 'erreur' } | null>(null);
  useEffect(() => {
    let vivant = true;
    fetch(`${API}?${q}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: Lu }>).then((d) => {
      if (!vivant) return;
      setLu(d.etat === 'ok' && d.data ? { q, etat: 'ok', data: d.data } : { q, etat: d.etat === 'sans_schema' ? 'sans_schema' : 'erreur' });
    }).catch(() => { if (vivant) setLu({ q, etat: 'erreur' }); });
    return () => { vivant = false; };
  }, [q]);
  const etat = lu !== null && lu.q === q ? lu : null;
  if (etat === null || etat.etat === 'sans_schema') return null;
  if (etat.etat !== 'ok') return <p className="loc-muet" data-ag-copropriete-bloc="erreur">{TITRE_BLOC_AG} : lecture impossible.</p>;
  const d: Lu = etat.data;
  if (!d.applicable) return null;
  if (edition && d.pv === true && immeuble !== undefined) {
    return <PvCopropriete immeuble={immeuble} copropriete={d.copropriete} entrees={d.entrees}
      onEntrees={(entrees, date) => { setLu({ q, etat: 'ok', data: { ...d, entrees } }); if (date !== undefined) onEnregistre?.(date); }} />;
  }
  return (
    <div className="agc" data-ag-copropriete-bloc>
      <p className="agc-titre">{TITRE_BLOC_AG}{d.copropriete !== null ? <> — <span data-agc-copropriete>{d.copropriete}</span></> : <span className="agc-a-rattacher" data-agc-a-rattacher> — {A_RATTACHER}</span>}</p>
      {d.entrees.length === 0 ? <p className="loc-muet agc-vide" data-agc-vide>Aucune AG enregistrée.</p> : (
        <ul className="agc-liste">
          {d.entrees.map((e) => (
            <li key={e.id} className={`agc-entree agc-entree--${e.type === 'derniere' ? 'tenue' : e.statut}`} data-agc-entree={e.type} data-agc-statut={e.statut}>{ligneEntreeAg(e)}</li>
          ))}
        </ul>
      )}
      <style>{CSS_AG_COPROPRIETE}</style>
    </div>
  );
}

/** 🔴 (Arno, 23/11/2026) « modifier l'intitulé du bouton "Ajouter une AG" par "Ajouter une date d'AG" » — fiche nouvelle et enregistrée, pleine largeur. */
export const LIBELLE_AJOUTER_DATE_AG = '+ Ajouter une date d’AG';
/** 🔴 (Arno, 23/11/2026) le libellé du lien qui déplie / replie l'historique complet des AG. PUR. */
export const lienHistoriqueAg = (n: number, ouvert: boolean): string => (ouvert ? 'Masquer l’historique des AG' : `Afficher l’historique des AG (${n})`);
/** « 25/03/2026 — AGO » ; « 15/03/2027 — AGE, officielle ». PUR. */
const resumeAg = (e: EntreeAg, statut: boolean): string => `${dateFr(e.date as string)} — ${SIGLE_NATURE_AG[natureDe(e)]}${statut ? `, ${LIBELLE_STATUT_AG[e.statut]}` : ''}`;

/**
 * 🔴🔴 (Arno, 29/11/2026, 14h48, point 2) LES DEUX LIGNES DU RÉSUMÉ DES AGO — un seul composant : la fiche copropriété (avec « Corriger ») et « Nouveau bien »
 * (lecture). « Prochaine AGO » en vert si connue, sinon « à saisir » ; « Dernière AGO » en rouge si connue, sinon « aucune connue » (dc81e107).
 */
export function LignesResumeAgo({ resume, corriger }: { resume: ResumeAgCopropriete; corriger?: (e: EntreeAg) => React.ReactNode }) {
  const { prochaine } = resume;
  const derniereAgo = resume.derniere;
  return (
    <ul className="agc-liste" data-agc-resume>
        {/* 🔴 (Arno, 29/11/2026, 12h36) « intervertir le sens d'affichage entre dernière AGO et prochaine AGO » : la prochaine AG d'abord, puis la dernière
            AGO (contenu et styles inchangés). CE QU'IL Y AVAIT : la dernière AGO, puis la prochaine AG. */}
        {/* 🔴 (Arno, 29/11/2026, 12h44) « Prochaine AG » devient « Prochaine AGO » ; aucune AGO officielle à venir : « à saisir », sans cadre vert */}
        <li className={`agc-entree${prochaine !== null ? ` agc-entree--${prochaine.statut}${corriger?.(prochaine) ? ' agc-resume-corrigeable' : ''}` : ' agc-entree--a-saisir'}`} data-agc-resume-prochaine>
          <span className="agc-resume-texte">Prochaine AGO : {prochaine === null ? <span className="loc-muet" data-agc-a-saisir>à saisir</span>
          : <><strong>{resumeAg(prochaine, true)}</strong> <span className="agc-pv-qui">— saisie par {prochaine.saisiePar} le {jourFrDe(prochaine.saisieLe)}</span></>}</span>
          {prochaine !== null && corriger?.(prochaine)}</li>
        {/* 🔴 (12h44) la dernière AGO : sa date et son contenu en ROUGE (le rouge de la date d'arrêté) ; « Corriger » la suit (il n'est plus dans l'historique) */}
        <li className={`agc-entree${derniereAgo !== null ? ` agc-entree--tenue${corriger?.(derniereAgo) ? ' agc-resume-corrigeable' : ''}` : ''}`} data-agc-resume-derniere>
          <span className="agc-resume-texte">Dernière AGO : {derniereAgo === null ? <span className="loc-muet">aucune connue</span>
          : <span className="agc-derniere-rouge" data-agc-derniere-rouge><strong>{dateFr(derniereAgo.date as string)}</strong> <span className="agc-pv-qui">— saisie par {derniereAgo.saisiePar} le {jourFrDe(derniereAgo.saisieLe)}</span></span>}</span>
          {derniereAgo !== null && corriger?.(derniereAgo)}</li>
      </ul>
  );
}

/**
 * 🔴🔴 (Arno, 29/11/2026, 15h31, point 3) L'HISTORIQUE DES AG — un seul composant : la fiche copropriété (avec « Corriger ») et le bloc AG de « Nouveau bien » /
 * « Modifier le bien » (lecture). « Afficher l'historique des AG (x) » déplie les PV puis les autres dates ; un nouveau clic replie. Rien si l'historique
 * est vide.
 */
export function HistoriqueAg({ resume, corriger }: { resume: ResumeAgCopropriete; corriger?: (e: EntreeAg) => React.ReactNode }) {
  const [histo, setHisto] = useState(false);
  const pvs = pvsDeLaCopropriete(resume.historique);
  const autres = resume.historique.filter((e) => !pvs.includes(e));
  return (
    <>
      {resume.historique.length > 0 && (
        <p className="agc-ajouter"><button type="button" className="fcp-lien agc-lien" aria-expanded={histo} onClick={() => setHisto((o) => !o)} data-agc-historique-lien>
          {lienHistoriqueAg(resume.historique.length, histo)}</button></p>)}
      {histo && <div data-agc-historique>
        <p className="agc-sous-titre">Procès-verbaux d’AG (du plus récent au plus ancien)</p>
        {pvs.length === 0 ? <p className="loc-muet agc-vide" data-agc-vide>Aucun PV d’AG enregistré.</p> : (
          <ul className="agc-liste" data-agc-pvs>
            {pvs.map((e) => (
              <li key={e.id} className="agc-entree agc-entree--tenue agc-pv" data-agc-pv={e.id} data-agc-nature={natureDe(e)}>
                <span className="agc-pv-tete"><strong data-agc-pv-date>{dateFr(e.date as string)}</strong> — <span data-agc-pv-type>{LIBELLE_NATURE_AG[natureDe(e)]}</span> — officielle</span>
                <span className="agc-pv-qui">saisie par {e.saisiePar} le {jourFrDe(e.saisieLe)} ({LIBELLE_ORIGINE_AG[e.origine] ?? e.origine})</span>
                {e.note ? <span className="agc-pv-note" data-agc-pv-note>Note : {e.note}</span> : null}
                {e.corrige ? <span className="agc-pv-trace" data-agc-pv-trace>{traceCorrection(e.corrige)}</span> : null}
                {corriger?.(e)}
              </li>))}
          </ul>)}
        {autres.length > 0 && <>
          <p className="agc-sous-titre">Autres dates (prochaines AG, dates retirées)</p>
          <ul className="agc-liste" data-agc-autres>
            {autres.map((e) => (
              <li key={e.id} className={`agc-entree agc-entree--${e.type === 'derniere' ? 'tenue' : e.statut}${corriger?.(e) ? ' agc-pv' : ''}`} data-agc-entree={e.type} data-agc-statut={e.statut}>
                {ligneEntreeAg(e)}{corriger?.(e)}</li>
            ))}
          </ul></>}
      </div>}
    </>
  );
}

/**
 * La fiche Copropriété. 🔴🔴 (Arno, 23/11/2026) « on devrait non seulement pouvoir y ajouter des dates d'AG (date officielle uniquement […]), mais
 * aussi pouvoir voir l'historique complet des anciennes dates d'AG de la copropriété si on le souhaite (option d'affichage) » : « + Ajouter une AG »
 * (date OFFICIELLE, tenue ou fixée par convocation) ; par défaut la dernière AGO et la prochaine AG connues ; « Afficher l'historique des AG (N) »
 * déplie la liste complète d'avant — PV (avec « Corriger »), puis les autres dates — et un nouveau clic la replie.
 */
function PvCopropriete({ immeuble, copropriete, entrees, onEntrees }: { immeuble: string; copropriete: string | null; entrees: EntreeAg[]; onEntrees: (e: EntreeAg[], date?: string) => void }) {
  const [form, setForm] = useState<{ corrige: EntreeAg | null } | null>(null);
  const jour = aujourdhui();
  // 🔴🔴 (Arno, 29/11/2026, 12h44) les deux lignes et l'historique, calculés à l'affichage depuis l'historique (aucune réécriture) : une AGO officielle
  // dont la date est passée devient la « Dernière AGO » (en rouge) ; la dernière qu'elle remplace et tout le reste vont à l'historique
  const resume = resumeAgCopropriete(entrees, jour);
  const derniereAgo = resume.derniere;
  // une AG officielle à venir (saisie ici) se corrige comme un PV
  const corrigeable = (e: EntreeAg): boolean => e.type === 'prochaine' && e.statut === 'officielle' && e.date !== null;
  const corriger = (e: EntreeAg) => (form !== null && form.corrige?.id === e.id
    ? <FormulairePv immeuble={immeuble} corrige={e} officielle onFermer={() => setForm(null)} onEnregistre={(x, date) => { setForm(null); onEntrees(x, date); }} />
    : <button type="button" className="svv-btn svv-btn-outline gst-btn agc-bouton agc-corriger" disabled={form !== null} onClick={() => setForm({ corrige: e })} data-agc-corriger={e.id}>Corriger</button>);
  return (
    <div className="agc" data-ag-copropriete-bloc data-agc-edition>
      <p className="agc-titre">{TITRE_BLOC_AG}{copropriete !== null ? <> — <span data-agc-copropriete>{copropriete}</span></> : null}</p>
      <LignesResumeAgo resume={resume} corriger={(e) => (corrigeable(e) || (e === derniereAgo && e.type === 'derniere') ? corriger(e) : null)} />
      {form === null
        ? <p className="agc-ajouter"><button type="button" className="svv-btn svv-btn-outline gst-btn agc-bouton agc-bouton--plein" onClick={() => setForm({ corrige: null })} data-agc-ajouter-pv>{LIBELLE_AJOUTER_DATE_AG}</button></p>
        : form.corrige === null && <FormulairePv immeuble={immeuble} corrige={null} officielle onFermer={() => setForm(null)} onEnregistre={(e, date) => { setForm(null); onEntrees(e, date); }} />}
      {/* (12h44) l'historique : les AG absentes des deux lignes ; le compteur dit leur nombre — 🔴 (15h31, point 3) un composant partagé avec le bloc AG du bien */}
      <HistoriqueAg resume={resume} corriger={(e) => (e.type === 'derniere' || corrigeable(e) ? corriger(e) : null)} />
      <style>{CSS_AG_COPROPRIETE}</style>
    </div>
  );
}

/**
 * 🔴🔴 (Arno, 23/11/2026) — LA FICHE COPROPRIÉTÉ NOUVELLE (pas encore enregistrée) : « + Ajouter une AG », le même formulaire ; les AG sont GARDÉES
 * et partent avec la copropriété à son premier « Valider » (tout ou rien) ; fermer la fiche sans valider : rien n'est écrit.
 */
export const MOT_AG_AVEC_LA_FICHE = 'Enregistrée avec la copropriété au « Valider ».';
export function AgFicheNouvelle({ enAttente, onEnAttente, desactive = false }: { enAttente: readonly SaisiePv[]; onEnAttente: (a: SaisiePv[]) => void; desactive?: boolean }) {
  const [form, setForm] = useState(false);
  return (
    <div className="agc" data-ag-copropriete-bloc data-agc-nouvelle>
      <p className="agc-titre">{TITRE_BLOC_AG}</p>
      {enAttente.length === 0 ? <p className="loc-muet agc-vide" data-agc-vide>Aucune AG saisie.</p> : (
        <ul className="agc-liste" data-agc-en-attente>
          {enAttente.map((x, i) => (
            <li key={`${x.date}-${i}`} className="agc-entree agc-entree--officielle agc-pv">
              <span><strong>{dateFr(x.date)}</strong> — {LIBELLE_NATURE_AG[x.nature]} — officielle{x.note ? ` — ${x.note}` : ''}</span>
              <span className="agc-pv-qui">{MOT_AG_AVEC_LA_FICHE}</span>
              <button type="button" className="svv-btn svv-btn-outline gst-btn agc-bouton" disabled={desactive} onClick={() => onEnAttente(enAttente.filter((_, j) => j !== i))} data-agc-en-attente-retirer={i}>Retirer</button>
            </li>))}
        </ul>)}
      {form
        ? <FormulairePv immeuble="" corrige={null} officielle onFermer={() => setForm(false)} onEnregistre={() => setForm(false)}
            onLocal={(x) => { setForm(false); onEnAttente([...enAttente, x]); }} />
        : <p className="agc-ajouter"><button type="button" className="svv-btn svv-btn-outline gst-btn agc-bouton agc-bouton--plein" disabled={desactive || enAttente.length >= AG_EN_ATTENTE_MAX}
            onClick={() => setForm(true)} data-agc-ajouter-pv>{LIBELLE_AJOUTER_DATE_AG}</button></p>}
      <style>{CSS_AG_COPROPRIETE}</style>
    </div>
  );
}

/** Le formulaire d'un PV : date (passée ou du jour), type obligatoire AGO / AGE, note facultative ; les messages après une tentative. */
function FormulairePv({ immeuble, corrige, onFermer, onEnregistre, api = API, action, onLocal, officielle = false }: { immeuble: string; corrige: EntreeAg | null; onFermer: () => void;
  onEnregistre: (e: EntreeAg[], date: string) => void;
  /** 🔴 (Arno, 23/11/2026) « + Ajouter une AG » de la fiche Copropriété : date OFFICIELLE, tenue OU fixée par convocation (à venir) — la mention bien visible */
  officielle?: boolean;
  /** 🔴 (Arno, 17/11/2026) la route (Location pour la fiche du bien) et son action ; `onLocal` : le PV est GARDÉ (enregistré avec le bien), rien n'est envoyé */
  api?: string; action?: string; onLocal?: (s: SaisiePv) => void }) {
  const [date, setDate] = useState(corrige?.date ?? '');
  const [nature, setNature] = useState<NatureAg | null>(corrige === null ? null : natureDe(corrige));
  const [note, setNote] = useState(corrige?.note ?? '');
  const [tente, setTente] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [aConfirmer, setAConfirmer] = useState<Changement[] | null>(null);
  const jour = aujourdhui();
  const v = officielle ? verifierAgOfficielle({ date, nature, note }) : verifierPv({ date, nature, note }, jour);
  const geste = action ?? (officielle ? 'ag' : 'pv');
  const enDefaut = (c: ChampPv): boolean => tente && !v.ok && v.champs.includes(c);
  const enregistrer = (confirme = false): void => {
    setTente(true); setRefus(null);
    if (!v.ok) return;
    if (onLocal !== undefined) { onLocal(v.saisie); return; }
    // 🔴 (Arno, 29/11/2026, 15h31, point 2) « Corriger » une AG déjà saisie : la fenêtre « Modifier … ? » (ancienne → nouvelle) avant l'envoi
    const ch = corrige === null ? [] : changementsAg(corrige, v.saisie);
    if (!confirme && ch.length > 0) { setAConfirmer(ch); return; }
    setAConfirmer(null);
    setEnvoi(true);
    void fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: geste, immeuble, date: v.saisie.date, nature: v.saisie.nature, note: v.saisie.note, ...(corrige !== null ? { corrige: corrige.id } : {}),
        ...(confirme ? { confirmeModification: true } : {}) }) })
      .then((r) => r.json() as Promise<{ etat?: string; data?: { entrees: EntreeAg[] }; motif?: string; message?: string; changements?: Changement[] }>)
      .then((x) => {
        setEnvoi(false);
        if (x.etat === 'a_confirmer' && Array.isArray(x.changements)) { setAConfirmer(x.changements); return; }
        if (x.etat === 'ok' && x.data) onEnregistre(x.data.entrees, v.saisie.date); else setRefus(x.motif ?? x.message ?? 'Le PV n’a pas été enregistré.');
      })
      .catch(() => { setEnvoi(false); setRefus('Le serveur n’a pas répondu : le PV n’a pas été enregistré.'); });
  };
  return (
    <div className="agc-form" role="group" aria-label={officielle ? (corrige === null ? 'Ajouter une date d’AG' : 'Corriger cette date d’AG') : corrige === null ? 'Ajouter un PV d’AG' : 'Corriger ce PV d’AG'} data-agc-form={corrige === null ? 'ajout' : 'correction'}
      onKeyDown={(e) => { if (e.key === 'Escape' && !envoi) { e.stopPropagation(); onFermer(); } }}>
      <p className="agc-form-titre">{officielle ? (corrige === null ? 'Nouvelle date d’AG' : `Corriger l’AG du ${dateFr(corrige.date as string)}`) : corrige === null ? 'Nouveau PV d’AG' : `Corriger le PV du ${dateFr(corrige.date as string)}`}</p>
      {officielle
        ? <p className="agc-form-mention" role="note" data-agc-mention-officielle>{MENTION_AG_OFFICIELLE}{corrige !== null ? ' La saisie d’avant reste dans l’historique.' : ''}</p>
        : <p className="loc-muet agc-form-aide">Seules les dates OFFICIELLES de PV se saisissent ici (aucune date projetée).{corrige !== null ? ' La saisie d’avant reste dans l’historique.' : ''}</p>}
      <label className={`agc-champ${enDefaut('date') ? ' agc-champ--defaut' : ''}`}><span>{officielle ? 'Date de l’AG' : 'Date du PV'} <span className="loc-oblig">*</span></span>
        <input type="date" value={date} {...(officielle ? {} : { max: jour })} disabled={envoi} onChange={(e) => setDate(e.target.value)} aria-invalid={enDefaut('date')} data-agc-pv-date-saisie /></label>
      <fieldset className={`agc-types${enDefaut('nature') ? ' agc-champ--defaut' : ''}`} aria-invalid={enDefaut('nature')}>
        <legend>Type <span className="loc-oblig">*</span></legend>
        {(['ago', 'age'] as const).map((n) => (
          <button key={n} type="button" className={`svv-btn gst-btn agc-type${nature === n ? ' svv-btn-primary' : ' svv-btn-outline'}`} aria-pressed={nature === n} disabled={envoi}
            onClick={() => setNature(n)} data-agc-pv-type-choix={n}>{LIBELLE_NATURE_AG[n]}</button>))}
      </fieldset>
      <label className={`agc-champ${enDefaut('note') ? ' agc-champ--defaut' : ''}`}><span>Note (facultative)</span>
        <textarea value={note} rows={2} maxLength={NOTE_PV_MAX + 50} disabled={envoi} onChange={(e) => setNote(e.target.value)} data-agc-pv-note-saisie /></label>
      {tente && !v.ok && <p className="agc-erreur" role="alert" data-agc-pv-erreur>{v.motif}</p>}
      {refus !== null && <p className="agc-erreur" role="alert" data-agc-pv-refus>{refus}</p>}
      <p className="agc-actions">
        <button type="button" className="svv-btn svv-btn-outline gst-btn agc-bouton" disabled={envoi} onClick={onFermer} data-agc-pv-annuler>Annuler</button>
        <button type="button" className="svv-btn svv-btn-primary gst-btn agc-bouton" disabled={envoi} onClick={() => enregistrer()} data-agc-pv-enregistrer>
          {envoi ? 'Enregistrement…' : corrige !== null ? 'Enregistrer la correction' : onLocal !== undefined && officielle ? 'Garder cette AG' : officielle ? 'Enregistrer l’AG' : 'Enregistrer le PV'}</button>
      </p>
      {aConfirmer !== null && <FenetreConfirmerModification changements={aConfirmer} onConfirmer={() => enregistrer(true)} onAnnuler={() => setAConfirmer(null)} />}
    </div>
  );
}

/**
 * ══ 🔴🔴 LE BLOC AG DE « NOUVEAU BIEN » ET « MODIFIER LE BIEN » (Arno, 17/11/2026) ═══════════════════════════════════════════════════════════
 * Demande d'Arno : « AG DANS « Copropriété & ID fiscal » : ajoute le module PV d'AG déjà créé, réutilisé tel quel, sans copie : si la copropriété a
 * déjà des PV : afficher le dernier PV saisi avec sa date et sa nature (AGO ou AGE) ; si ce dernier est une AGE, afficher AUSSI la dernière AGO,
 * pour information ; bouton « + Ajouter un PV d'AG » […] ; ici, uniquement des dates OFFICIELLES de PV […] ; la saisie va dans la MÊME base
 * officielle des PV d'AG de la copropriété […] ; si l'adresse n'est pas encore choisie ou si le bien n'est relié à aucune copropriété : le dire
 * clairement ; un PV saisi avant l'enregistrement du bien est rattaché à la copropriété à l'enregistrement. »
 * Le MÊME formulaire que la fiche Copropriété (FormulairePv). Un bien DÉJÀ enregistré et relié à sa copropriété : le PV est écrit tout de suite
 * (la même écriture, par la route de la Location) ; sinon (« Nouveau bien », ou bien sans copropriété) : le PV est GARDÉ et enregistré avec le bien.
 * ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
const API_LOCATION = '/api/admin/location';
export interface AgDuBienLu { copropriete: { libelle: string; cle: string; id?: number } | null; immeuble: string | null; entrees: EntreeAg[]; pv: boolean }
/** 🔴 (Arno, 29/11/2026, 15h31, point 3) la copropriété n'a aucune AG (passée ou à venir) */
export const MOT_AUCUNE_AG = 'Aucune AG enregistrée pour cette copropriété.';
export const MOT_SANS_ADRESSE_AG = 'Choisissez d’abord l’adresse du bien : les PV d’AG de sa copropriété s’afficheront ici.';
export const MOT_SANS_COPRO_AG = 'Ce bien n’est relié à aucune copropriété : un PV saisi ici sera rattaché à sa copropriété à l’enregistrement du bien (à défaut, gardé « à rattacher à une copropriété »).';

/**
 * 🔴 (décision d'Arno, 29/11/2026) « Dernier PV : garde-le seulement s'il dit autre chose que le résumé » : un PV d'AGE, ou un PV d'AGO d'une autre date que
 * la « Dernière AGO » du résumé, dit autre chose ; le PV de la même AGO, à la même date, est un doublon. PUR.
 */
export function dernierPvDitAutreChose(dernier: EntreeAg, resume: ResumeAgCopropriete): boolean {
  return natureDe(dernier) !== 'ago' || resume.derniere === null || resume.derniere.date !== dernier.date;
}

export function AgDuBien({ lotId, immeuble, sansAdresse, enAttente, onEnAttente }: {
  /** le bien déjà enregistré (« Modifier le bien ») ; absent : « Nouveau bien » */
  lotId?: number;
  /** la clé de la copropriété de l'adresse saisie (« Nouveau bien ») */
  immeuble: string | null;
  sansAdresse: boolean;
  enAttente: readonly SaisiePv[];
  onEnAttente: (p: SaisiePv[]) => void;
}) {
  const q = lotId !== undefined ? `agBien=${lotId}` : immeuble !== null && immeuble.trim() !== '' ? `agImmeuble=${encodeURIComponent(immeuble)}` : null;
  const [lu, setLu] = useState<{ q: string; data: AgDuBienLu } | null>(null);
  const [form, setForm] = useState(false);
  useEffect(() => {
    if (q === null) return;
    let vivant = true;
    fetch(`${API_LOCATION}?${q}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: AgDuBienLu }>)
      .then((d) => { if (vivant && d.etat === 'ok' && d.data) setLu({ q, data: d.data }); }).catch(() => {});
    return () => { vivant = false; };
  }, [q]);
  const d = lu !== null && lu.q === q ? lu.data : null;
  if (d !== null && !d.pv) return null;
  const copro = d?.copropriete ?? null;
  const pvs = pvsDeLaCopropriete(d?.entrees ?? []);
  const dernier = pvs[0] ?? null;
  // 🔴 (décisions d'Arno, 29/11/2026, après 14h48) la ligne « Dernière AGO, pour information » est RETIRÉE (doublon exact de la ligne rouge du résumé ;
  // accord d'Arno pour ce doublon seulement) ; « Dernier PV » ne reste que s'il dit autre chose que le résumé (`dernierPvDitAutreChose`)
  const resume = resumeAgCopropriete(d?.entrees ?? [], aujourdhui());
  const montrerDernierPv = dernier !== null && (copro === null || dernierPvDitAutreChose(dernier, resume));
  // tout de suite : un bien déjà enregistré, relié à sa copropriété ; sinon le PV est gardé et part avec le bien
  const immediat = lotId !== undefined && copro !== null;
  return (
    <div className="agc agc-bien" data-ag-bien>
      <p className="agc-titre">{TITRE_BLOC_AG}{copro !== null ? <> — <span data-agc-copropriete>{copro.libelle}</span></> : null}</p>
      {sansAdresse && lotId === undefined ? <p className="loc-muet agc-vide" data-ag-bien-sans-adresse>{MOT_SANS_ADRESSE_AG}</p>
        : d !== null && copro === null ? <p className="agc-a-rattacher agc-vide" data-ag-bien-sans-copro>{MOT_SANS_COPRO_AG}</p> : null}
      {/* 🔴🔴 (Arno, 29/11/2026, 15h31, point 1) la date d'arrêté des comptes de la copropriété : LE composant de la fiche copropriété (28060ecf) — date en
          vert ou « Saisir une date » en rouge, centrée ; « Renseigner / Modifier la date d'arrêté des comptes » pleine largeur ; la saisie écrit dans la fiche
          de la copropriété (même route, même fonction serveur, journalisée) : la fiche, « Valider la sortie » et les 20 % la lisent */}
      {d !== null && copro !== null && copro.id !== undefined && <div data-ag-bien-arrete><ArreteComptes coproprieteId={copro.id} /></div>}
      {/* 🔴 (Arno, 29/11/2026, 14h48, point 2) dès que le bien est relié à une copropriété : le résumé de SES AGO, la règle de dc81e107 (le même composant que
          la fiche copropriété, en lecture) — relu quand la copropriété change ; le formulaire « + Ajouter un PV d'AG » reste dessous */}
      {d !== null && copro !== null && <div data-ag-bien-resume><LignesResumeAgo resume={resume} /></div>}
      {montrerDernierPv && dernier !== null && (
        <p className="agc-entree agc-entree--tenue agc-dernier" data-ag-bien-dernier>Dernier PV : <strong>{dateFr(dernier.date as string)}</strong> — {LIBELLE_NATURE_AG[natureDe(dernier)]}</p>)}
      {/* 🔴🔴 (Arno, 29/11/2026, 15h31, point 3) CE QU'IL Y AVAIT : « Aucun PV d'AG enregistré pour cette copropriété. » dès qu'aucun PV n'était là (même avec
          des AG à venir). Désormais la phrase ne vient que si la copropriété n'a AUCUNE AG (passée ou à venir) ; sinon l'historique, comme la fiche */}
      {d !== null && copro !== null && (d.entrees.length === 0
        ? <p className="loc-muet agc-vide" data-agc-vide>{MOT_AUCUNE_AG}</p>
        : <HistoriqueAg resume={resume} />)}
      {enAttente.length > 0 && (
        <ul className="agc-liste" data-ag-bien-en-attente>
          {enAttente.map((x, i) => (
            <li key={`${x.date}-${i}`} className="agc-entree agc-pv">
              <span><strong>{dateFr(x.date)}</strong> — {LIBELLE_NATURE_AG[x.nature]}{x.note ? ` — ${x.note}` : ''}</span>
              <span className="agc-pv-qui">à enregistrer avec le bien</span>
              <button type="button" className="svv-btn svv-btn-outline gst-btn agc-bouton" onClick={() => onEnAttente(enAttente.filter((_, j) => j !== i))} data-ag-bien-retirer={i}>Retirer</button>
            </li>))}
        </ul>)}
      {form
        ? <FormulairePv immeuble={copro?.cle ?? ''} corrige={null} onFermer={() => setForm(false)} api={API_LOCATION} action="pv-ag"
            onEnregistre={(e) => { setForm(false); if (d !== null) setLu({ q: q as string, data: { ...d, entrees: e } }); }}
            {...(immediat ? {} : { onLocal: (x: SaisiePv) => { setForm(false); onEnAttente([...enAttente, x]); } })} />
        : <p className="agc-ajouter"><button type="button" className="svv-btn svv-btn-outline svv-btn-trame gst-btn agc-bouton" onClick={() => setForm(true)} data-agc-ajouter-pv>+ Ajouter un PV d’AG</button></p>}
      <style>{CSS_AG_COPROPRIETE}</style>
    </div>
  );
}

/* AUCUN ACCENT GRAVE DANS CE LITTERAL. Une projection : en italique, bordure en tirets ; une officielle : bordure pleine. */
export const CSS_AG_COPROPRIETE = `
.agc{grid-column:1 / -1;display:flex;flex-direction:column;gap:4px;min-width:0}
.agc-titre{margin:0;font-weight:800;color:var(--color-svv-ink);overflow-wrap:anywhere}
.agc-a-rattacher{color:var(--color-svv-orange);font-weight:800}
.agc-vide{margin:0}
.agc-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:3px}
.agc-entree{padding:4px 8px;border-radius:8px;border:1px solid var(--color-svv-line-strong);color:var(--color-svv-ink);font-size:.88rem;overflow-wrap:anywhere}
.agc-entree--officielle{border-color:var(--color-svv-green);background:var(--color-svv-green-soft);color:var(--color-svv-green-ink)}
.agc-entree--projetee{border-style:dashed;font-style:italic}
/* (Arno, 29/11/2026, 12h44) la derniere AGO : date et contenu en rouge (le rouge d accent du theme) ; aucune prochaine AGO : « a saisir », discret */
.agc-derniere-rouge,.agc-derniere-rouge .agc-pv-qui{color:var(--color-svv-red)}
.agc-entree--a-saisir{border-style:dashed}
/* les deux lignes gardent leur forme (texte sur une ligne) ; « Corriger » au bout, compact, dessous si la place manque ; sa correction ouverte : pleine largeur */
.agc-resume-corrigeable{display:flex;flex-wrap:wrap;align-items:center;column-gap:8px;row-gap:6px}
.agc-resume-corrigeable > .agc-resume-texte{flex:1 1 14rem;min-width:0}
.agc-resume-corrigeable > .agc-corriger{flex:none;width:auto;min-height:36px;padding:0 14px}
.agc-resume-corrigeable > :not(.agc-resume-texte):not(.agc-corriger){flex:1 1 100%}
.agc-sous-titre{margin:6px 0 0;font-weight:700;font-size:.9rem;color:var(--color-svv-ink)}
.agc-ajouter{margin:2px 0}
.agc-bouton{min-height:44px}
.agc-bouton--plein{width:100%;box-sizing:border-box}
.agc-pv{display:flex;flex-direction:column;gap:3px;align-items:flex-start}
.agc-pv-qui,.agc-pv-note,.agc-pv-trace{font-size:.82rem}
.agc-pv-trace{font-style:italic}
.agc-form{display:flex;flex-direction:column;gap:8px;width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid var(--color-svv-line-strong);border-radius:10px;background:var(--color-svv-surface);color:var(--color-svv-ink);font-style:normal}
.agc-form-titre{margin:0;font-weight:800}
.agc-form-aide{margin:0;font-size:.85rem}
.agc-form-mention{margin:0;padding:8px 10px;border-left:4px solid var(--color-svv-green);border-radius:8px;background:var(--color-svv-green-soft);color:var(--color-svv-green-ink);font-weight:800;font-size:.9rem;overflow-wrap:anywhere}
.agc-lien{min-height:44px;padding:0;text-align:left}
.agc-champ{display:flex;flex-direction:column;gap:4px;font-size:.85rem;font-weight:700;min-width:0}
.agc-champ input,.agc-champ textarea{min-height:44px;box-sizing:border-box;width:100%;max-width:100%;border:1px solid var(--color-svv-line-strong);border-radius:10px;background:var(--color-svv-surface);color:var(--color-svv-ink);padding:8px 10px;font:inherit;font-weight:400}
.agc-types{display:flex;flex-wrap:wrap;gap:8px;margin:0;padding:0;border:0;min-width:0}
.agc-types legend{font-size:.85rem;font-weight:700;margin-bottom:4px;padding:0}
.agc-types .agc-type{min-height:44px;white-space:normal;text-align:left;flex:1 1 240px;max-width:100%;box-sizing:border-box;min-width:0}
.agc-champ--defaut input,.agc-champ--defaut textarea{border-color:var(--color-svv-red);border-width:2px}
.agc-types.agc-champ--defaut .agc-type{border-color:var(--color-svv-red)}
.agc-erreur{margin:0;padding:8px 12px;border-radius:10px;border-left:4px solid var(--color-svv-red);background:var(--color-svv-red-soft);color:var(--color-svv-red-dark);font-weight:700;font-size:.9rem}
.agc-actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin:0}
`;

'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChampNombre } from './ChampNombre';
import { SaisieClavier } from '../_composants/SaisieClavier';
import {
  BULLE_TRANSITION, REGLAGE_ANNEE_TF_DEFAUT, anneeAvisParDefaut, derniereTf, enPeriodeTransition, jourDeLEcran, ligneDeLAnnee, lireAnneeTf, lireMontantTf,
  montantTfFr, verifierSaisieTf, type LigneTf, type ReglageAnneeTf,
} from '../../../../lib/location/taxeFonciere';

/**
 * ══ 🔴🔴 Arno (04/12/2026) — LE BLOC « TAXE FONCIÈRE » DU FORMULAIRE DU BIEN (création d'un lot, modification, modale de /admin/location/outils/mois) ══════
 * Remplace « Date anniversaire » et « Périodicité » (retrait accordé par Arno : l'échéance se règle dans Paramètres › Suivis, pour tous les biens) :
 *   · « Montant de la dernière taxe foncière connue » (facultatif) + « Année de l'avis » (obligatoire dès qu'un montant est saisi), proposée selon la date
 *     de bascule, modifiable à la main, EN ROUGE pendant la période de transition (bulle d'aide, rien de bloqué) ;
 *   · l'HISTORIQUE du bien (une ligne par année, de la plus récente à la plus ancienne), replié sur « Historique (N années) » : « + Ajouter une année »,
 *     « Corriger » sur chaque ligne — enregistrés aussitôt (une ligne à la fois), journalisés ; une année qui existe déjà : confirmation.
 * Le montant et l'année du haut s'enregistrent avec le bien (« Enregistrer ») ; ils montrent la dernière taxe connue (l'année la plus récente).
 */

const API = '/api/admin/location';

/** `confirmer` : la mise à jour d'une année déjà saisie ; `anneeConfirmee` : 🔴 (Arno, 04/12/2026) l'année de l'avis CONFIRMÉE (un clic dans la case, ou
 *  une année tapée) — une année seulement proposée s'affiche en gris clair et ne s'enregistre pas avec un montant. */
export interface SaisieTf { montant: string; annee: string; confirmer: boolean; anneeConfirmee: boolean }
export const SAISIE_TF_VIDE: SaisieTf = { montant: '', annee: '', confirmer: false, anneeConfirmee: false };
export const MOTIF_ANNEE_A_CONFIRMER = 'Confirmez l’année de la taxe foncière (cliquez dans la case Année de l’avis)';

/** Les gestes de la saisie (PURS) : le montant (vidé : l'année redevient seulement proposée), l'année tapée (confirmée), le clic (confirmée). */
export const avecMontantTf = <S extends Pick<SaisieTf, 'montant' | 'anneeConfirmee' | 'confirmer'>>(s: S, montant: string): S =>
  ({ ...s, montant, confirmer: false, anneeConfirmee: montant.trim() === '' ? false : s.anneeConfirmee });
export const avecAnneeTf = <S extends Pick<SaisieTf, 'annee' | 'anneeConfirmee' | 'confirmer'>>(s: S, annee: string): S => ({ ...s, annee, confirmer: false, anneeConfirmee: true });
export const anneeTfConfirmee = <S extends Pick<SaisieTf, 'anneeConfirmee'>>(s: S): S => (s.anneeConfirmee ? s : { ...s, anneeConfirmee: true });
/** L'année reste-t-elle à confirmer (un montant est saisi, l'année n'est que proposée) ? PUR. */
export const anneeTfAConfirmer = (s: Pick<SaisieTf, 'montant' | 'anneeConfirmee'>): boolean => s.montant.trim() !== '' && !s.anneeConfirmee;
export interface LectureTf { disponible: boolean; historique: LigneTf[]; reglage: ReglageAnneeTf }

/** Le montant tel qu'on l'écrit dans le champ : « 1234,56 ». PUR. */
export const montantSaisi = (n: number): string => n.toFixed(2).replace('.', ',');

/** La saisie de départ : la dernière taxe connue, sinon l'année proposée et un montant vide. PUR. */
export function saisieInitialeTf(l: Pick<LectureTf, 'historique' | 'reglage'>, aujourdhui: string): SaisieTf {
  const d = derniereTf(l.historique);
  // une taxe déjà enregistrée : son année est CONFIRMÉE ; sinon l'année proposée, à confirmer dès qu'un montant est saisi
  return d !== null ? { montant: montantSaisi(d.montant), annee: String(d.annee), confirmer: false, anneeConfirmee: true }
    : { montant: '', annee: String(anneeAvisParDefaut(aujourdhui, l.reglage.bascule)), confirmer: false, anneeConfirmee: false };
}

/** L'année saisie touche-t-elle une AUTRE ligne de l'historique (confirmation demandée) ? `sauf` : la ligne que la saisie représente. PUR. */
export function anneeAConfirmer(s: Pick<SaisieTf, 'annee' | 'montant'>, historique: readonly LigneTf[], sauf: number | null, aujourdhui: string): LigneTf | null {
  const a = lireAnneeTf(s.annee, aujourdhui);
  const m = lireMontantTf(s.montant);
  if (a === null || m === null || m === 'invalide') return null;
  const l = ligneDeLAnnee(historique, a, sauf);
  return l !== null && l.montant !== m ? l : null;
}

/** Le refus d'une saisie du haut avant « Enregistrer » (`null` : enregistrable). PUR. */
export function refusSaisieTf(s: SaisieTf, historique: readonly LigneTf[], aujourdhui: string): string | null {
  const v = verifierSaisieTf({ montant: s.montant, annee: s.annee }, aujourdhui);
  if (!v.ok) return v.motif;
  if (v.montant !== null && !s.anneeConfirmee) return `${MOTIF_ANNEE_A_CONFIRMER}.`;
  const d = derniereTf(historique);
  const sauf = d !== null && String(d.annee) === s.annee.trim() ? d.id : null;
  const l = anneeAConfirmer(s, historique, sauf, aujourdhui);
  return l !== null && !s.confirmer ? `Taxe foncière : l’année ${l.annee} existe déjà dans l’historique (${montantTfFr(l.montant)}) — cochez la confirmation pour la mettre à jour.` : null;
}

/** La saisie du haut a-t-elle changé par rapport à la lecture (rien à écrire sinon) ? PUR. */
export function saisieTfChangee(s: SaisieTf, initiale: SaisieTf): boolean {
  const m = lireMontantTf(s.montant);
  if (m === null || m === 'invalide') return false;
  return m !== lireMontantTf(initiale.montant) || s.annee.trim() !== initiale.annee.trim();
}

/**
 * 🔴🔴 (Arno, 04/12/2026) la touche Entrée dans un champ de la taxe foncière n'ENVOIE PAS le formulaire qui l'entoure. Sans cela, le navigateur fait
 * « l'envoi implicite » d'un formulaire (Entrée dans un champ texte = clic sur son bouton d'envoi) : « Enregistrer le bien » partait, et la modale
 * « Il manque des informations » s'ouvrait à chaque confirmation de l'année au clavier.
 */
export function sansEnvoiParEntree(e: React.KeyboardEvent<HTMLInputElement>): void {
  if (e.key === 'Enter') e.preventDefault();
}

/**
 * Le CHAMP « Année de l'avis » : rouge pendant la période de transition, avec sa bulle d'aide. 🔴 (Arno, 04/12/2026) une année seulement PROPOSÉE
 * (`confirmee` faux) s'affiche en gris clair (rouge clair pendant la transition) : un CLIC dans la case la confirme telle quelle (le passage par la
 * touche Tabulation ne confirme pas), la touche Entrée aussi (sans rien envoyer), une année tapée est confirmée ; `aConfirmer` : le liseré d'alerte d'un champ obligatoire manquant.
 */
export function ChampAnneeAvis({ valeur, onChange, aujourdhui, reglage, libelle = 'Année de l’avis', repere, confirmee = true, onConfirmer, aConfirmer = false }: {
  valeur: string; onChange: (v: string) => void; aujourdhui: string; reglage: ReglageAnneeTf; libelle?: string; repere?: string;
  confirmee?: boolean; onConfirmer?: () => void; aConfirmer?: boolean;
}) {
  const transition = enPeriodeTransition(aujourdhui, reglage);
  const classes = ['tf-annee-saisie', ...(transition ? ['tf-annee-transition'] : []), ...(!confirmee ? ['tf-annee-proposee'] : []), ...(aConfirmer ? ['tf-annee-a-confirmer'] : [])];
  return (
    <label className="loc-champ tf-annee-champ" {...(repere ? { 'data-tf-annee': repere } : { 'data-tf-annee': '' })}>
      <span>{libelle}</span>
      <input type="text" inputMode="numeric" maxLength={4} value={valeur} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
        onMouseDown={() => { if (!confirmee) onConfirmer?.(); }}
        onKeyDown={(e) => { sansEnvoiParEntree(e); if (e.key === 'Enter' && !confirmee) onConfirmer?.(); }}
        className={classes.join(' ')} title={transition ? BULLE_TRANSITION : undefined}
        data-tf-transition={transition ? 'oui' : 'non'} data-tf-annee-confirmee={confirmee ? 'oui' : 'non'} {...(aConfirmer ? { 'aria-invalid': true } : {})} />
    </label>
  );
}

/** Le CHAMP montant (euros, virgule décimale). `intitule` : le petit intitulé juste au-dessus du champ (« Montant »), au niveau de « Année de l'avis ». */
export function ChampMontantTf({ valeur, onChange, libelle, repere, intitule }: { valeur: string; onChange: (v: string) => void; libelle: string; repere: string; intitule?: string }) {
  return (
    <label className="loc-champ tf-montant-champ" data-tf-montant={repere}>
      <span className="tf-montant-libelle">{libelle}</span>
      <span className="tf-montant-colonne">
        {intitule !== undefined && <span className="tf-montant-intitule" data-tf-montant-intitule>{intitule}</span>}
        <span className="tf-montant-saisie"><SaisieClavier clavier="decimal"><ChampNombre decimales={2} value={valeur} placeholder="ex. 1 250"
          onChange={(e) => onChange(e.currentTarget.value)} onKeyDown={sansEnvoiParEntree} /></SaisieClavier><span aria-hidden="true">€</span></span>
      </span>
    </label>
  );
}

/** La réponse du serveur, relue (une réponse incomplète : rien de disponible, jamais d'erreur). PUR. */
export function lectureLue(j: { etat?: string; data?: Partial<LectureTf> } | null | undefined): LectureTf {
  const d = j?.etat === 'ok' ? j.data : undefined;
  const r = d?.reglage;
  return {
    disponible: d?.disponible === true,
    historique: Array.isArray(d?.historique) ? d.historique : [],
    reglage: r && typeof r.bascule === 'string' && typeof r.debut === 'string' && typeof r.fin === 'string' ? r : { ...REGLAGE_ANNEE_TF_DEFAUT },
  };
}

/** La lecture (historique et réglages) d'un bien ; `lotId` nul (création) : aucun historique. */
export function useLectureTf(lotId: number | null): { lecture: LectureTf | null; relire: () => void } {
  const [lecture, setLecture] = useState<LectureTf | null>(null);
  const [tour, setTour] = useState(0);
  useEffect(() => {
    let vivant = true;
    void fetch(`${API}?taxeFonciere=${lotId ?? 0}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: Partial<LectureTf> }>)
      .then((j) => { if (vivant) setLecture(lectureLue(j)); })
      .catch(() => { if (vivant) setLecture({ disponible: false, historique: [], reglage: { ...REGLAGE_ANNEE_TF_DEFAUT } }); });
    return () => { vivant = false; };
  }, [lotId, tour]);
  return { lecture, relire: () => setTour((x) => x + 1) };
}

/** Enregistre UNE année (fiche du bien) ; rend l'issue du serveur. */
export async function enregistrerTf(o: { lotId: number; ligneId?: number | null; annee: string; montant: string; confirmer?: boolean }):
  Promise<{ etat: string; motif?: string; montantActuel?: number; annee?: number }> {
  try {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'taxe-fonciere-enregistrer', lotId: o.lotId, ligneId: o.ligneId ?? null, annee: o.annee, montant: o.montant, confirmer: o.confirmer === true }) });
    return (await r.json()) as { etat: string; motif?: string };
  } catch {
    return { etat: 'erreur', motif: 'Le serveur n’a pas répondu : la taxe foncière n’est pas enregistrée.' };
  }
}

/** Une ligne de l'historique en saisie (ajout ou correction). */
function LigneEnSaisie({ lotId, ligne, historique, aujourdhui, reglage, onFini }: {
  lotId: number; ligne: LigneTf | null; historique: readonly LigneTf[]; aujourdhui: string; reglage: ReglageAnneeTf; onFini: (enregistre: boolean) => void;
}) {
  // un ajout : l'année proposée, à confirmer ; une correction : l'année enregistrée, confirmée
  const [s, setS] = useState<SaisieTf>(ligne === null ? { montant: '', annee: String(anneeAvisParDefaut(aujourdhui, reglage.bascule)), confirmer: false, anneeConfirmee: false }
    : { montant: montantSaisi(ligne.montant), annee: String(ligne.annee), confirmer: false, anneeConfirmee: true });
  const [motif, setMotif] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const collision = anneeAConfirmer(s, historique, ligne?.id ?? null, aujourdhui);
  const valider = async (): Promise<void> => {
    const v = verifierSaisieTf({ montant: s.montant, annee: s.annee }, aujourdhui);
    if (!v.ok) { setMotif(v.motif); return; }
    if (v.montant === null) { setMotif('Taxe foncière : saisissez le montant de l’avis.'); return; }
    if (!s.anneeConfirmee) { setMotif(`${MOTIF_ANNEE_A_CONFIRMER}.`); return; }
    if (collision !== null && !s.confirmer) { setMotif(`L’année ${collision.annee} existe déjà : cochez la confirmation pour mettre à jour sa ligne.`); return; }
    setEnvoi(true); setMotif(null);
    const r = await enregistrerTf({ lotId, ligneId: ligne?.id ?? null, annee: s.annee, montant: s.montant, confirmer: s.confirmer });
    setEnvoi(false);
    if (r.etat === 'ok') { onFini(true); return; }
    setMotif(r.motif ?? 'La taxe foncière n’a pas été enregistrée.');
  };
  return (
    <div className="tf-ligne-saisie" data-tf-ligne-saisie={ligne === null ? 'ajout' : String(ligne.id)}>
      <div className="tf-champs">
        <ChampAnneeAvis valeur={s.annee} onChange={(v) => setS((x) => avecAnneeTf(x, v))} aujourdhui={aujourdhui} reglage={reglage} repere="historique"
          confirmee={s.anneeConfirmee} onConfirmer={() => setS(anneeTfConfirmee)} aConfirmer={anneeTfAConfirmer(s)} />
        <ChampMontantTf valeur={s.montant} onChange={(v) => setS((x) => avecMontantTf(x, v))} libelle="Montant de l’avis" repere="historique" />
      </div>
      {collision !== null && <label className="loc-coche tf-confirmer" data-tf-confirmer>
        <input type="checkbox" checked={s.confirmer} onChange={(e) => setS((x) => ({ ...x, confirmer: e.target.checked }))} />
        L’année {collision.annee} existe déjà ({montantTfFr(collision.montant)}) : mettre à jour sa ligne</label>}
      {motif !== null && <p className="loc-manque" role="alert">{motif}</p>}
      <div className="tf-actions">
        <button type="button" className="svv-btn" disabled={envoi} onClick={() => void valider()} data-tf-enregistrer-ligne>{envoi ? 'Enregistrement…' : 'Enregistrer cette année'}</button>
        <button type="button" className="svv-btn svv-btn--secondaire" disabled={envoi} onClick={() => onFini(false)}>Annuler</button>
      </div>
    </div>
  );
}

/** L'HISTORIQUE d'un bien enregistré, replié par défaut. */
export function HistoriqueTf({ lotId, lecture, aujourdhui, onChange }: { lotId: number; lecture: LectureTf; aujourdhui: string; onChange: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [saisie, setSaisie] = useState<number | 'ajout' | null>(null);
  const lignes = useMemo(() => [...lecture.historique].sort((a, b) => b.annee - a.annee || b.id - a.id), [lecture.historique]);
  const fini = (enregistre: boolean): void => { setSaisie(null); if (enregistre) onChange(); };
  return (
    <div className="tf-historique" data-tf-historique>
      <button type="button" className="tf-historique-titre" aria-expanded={ouvert} onClick={() => setOuvert((x) => !x)} data-tf-historique-titre>
        <span aria-hidden="true">{ouvert ? '▼' : '▶'}</span> Historique ({lignes.length} année{lignes.length > 1 ? 's' : ''})
      </button>
      {ouvert && <div className="tf-historique-corps">
        {lignes.length === 0 && <p className="loc-muet">Aucune année saisie.</p>}
        {lignes.length > 0 && <ul className="tf-historique-liste">
          {lignes.map((l) => (
            <li key={l.id} data-tf-ligne={l.annee}>
              {saisie === l.id
                ? <LigneEnSaisie lotId={lotId} ligne={l} historique={lignes} aujourdhui={aujourdhui} reglage={lecture.reglage} onFini={fini} />
                : <div className="tf-ligne">
                  <strong>{l.annee}</strong><span>{montantTfFr(l.montant)}</span>
                  <span className="loc-muet">saisi le {l.saisiLe} par {l.saisiPar}{l.origine === 'suivi' ? ' (justificatif reçu)' : ''}{l.modifieLe ? ` · corrigé le ${l.modifieLe}${l.modifiePar ? ` par ${l.modifiePar}` : ''}` : ''}</span>
                  <button type="button" className="svv-btn svv-btn--secondaire tf-corriger" disabled={saisie !== null} onClick={() => setSaisie(l.id)} data-tf-corriger={l.annee}>Corriger</button>
                </div>}
            </li>
          ))}
        </ul>}
        {saisie === 'ajout'
          ? <LigneEnSaisie lotId={lotId} ligne={null} historique={lignes} aujourdhui={aujourdhui} reglage={lecture.reglage} onFini={fini} />
          : <button type="button" className="svv-btn svv-btn--secondaire" disabled={saisie !== null} onClick={() => setSaisie('ajout')} data-tf-ajouter>+ Ajouter une année</button>}
      </div>}
    </div>
  );
}

/** LE BLOC du formulaire du bien. */
export function BlocTaxeFonciere({ lotId, lecture, saisie, onSaisie, onHistoriqueChange }: {
  lotId: number | null; lecture: LectureTf | null; saisie: SaisieTf; onSaisie: (s: SaisieTf) => void; onHistoriqueChange: () => void;
}) {
  const aujourdhui = jourDeLEcran();
  const reglage = lecture?.reglage ?? REGLAGE_ANNEE_TF_DEFAUT;
  const historique = lecture?.historique ?? [];
  const d = derniereTf(historique);
  const sauf = d !== null && String(d.annee) === saisie.annee.trim() ? d.id : null;
  const collision = anneeAConfirmer(saisie, historique, sauf, aujourdhui);
  if (lecture !== null && !lecture.disponible) {
    return <p className="loc-muet" data-tf-sans-552>Mise à jour de la base à appliquer (migration 552) : le montant de la taxe foncière n’est pas encore proposé.</p>;
  }
  return (
    <div className="tf-bloc" data-tf-bloc>
      <div className="tf-champs">
        <ChampMontantTf valeur={saisie.montant} onChange={(v) => onSaisie(avecMontantTf(saisie, v))} libelle="Montant de la dernière taxe foncière connue" repere="fiche" intitule="Montant" />
        <ChampAnneeAvis valeur={saisie.annee} onChange={(v) => onSaisie(avecAnneeTf(saisie, v))} aujourdhui={aujourdhui} reglage={reglage} repere="fiche"
          confirmee={saisie.anneeConfirmee} onConfirmer={() => onSaisie(anneeTfConfirmee(saisie))} aConfirmer={anneeTfAConfirmer(saisie)} />
      </div>
      {collision !== null && <label className="loc-coche tf-confirmer" data-tf-confirmer>
        <input type="checkbox" checked={saisie.confirmer} onChange={(e) => onSaisie({ ...saisie, confirmer: e.target.checked })} />
        L’année {collision.annee} existe déjà ({montantTfFr(collision.montant)}) : mettre à jour sa ligne</label>}
      {lotId !== null && lecture !== null
        ? <HistoriqueTf lotId={lotId} lecture={lecture} aujourdhui={aujourdhui} onChange={onHistoriqueChange} />
        : <p className="loc-muet tf-historique-creation" data-tf-historique-creation>Historique : il s’enrichit après l’enregistrement du bien.</p>}
    </div>
  );
}

export const CSS_TAXE_FONCIERE = `
.tf-bloc{display:flex;flex-direction:column;gap:10px;container-type:inline-size}
.tf-ligne-saisie{container-type:inline-size}
/* 🔴 (Arno, 04/12/2026, retouches) le libellé du montant sur TOUTE la largeur, au-dessus des champs ; le montant (et son « € ») prend la plus grande
   partie de la ligne ; l'année : la largeur de 4 chiffres, son libellé au-dessus d'elle ; même hauteur ; au téléphone, l'un sous l'autre */
.tf-champs{display:grid;grid-template-columns:minmax(0,1fr) min-content;grid-template-areas:"lib lib" "mont an";column-gap:14px;row-gap:6px;align-items:end}
.tf-champs > .tf-montant-champ{display:contents}
.tf-champs .tf-montant-libelle{grid-area:lib}
.tf-champs .tf-montant-colonne{grid-area:mont}
/* 🔴 (Arno, 04/12/2026) « Montant » au-dessus du champ, au niveau de « Année de l'avis » : même style (celui du libellé du champ), même écart ;
   les deux colonnes alignées en bas — les champs à la même hauteur, les deux intitulés sur leur ligne du bas */
.tf-montant-colonne{display:flex;flex-direction:column;gap:inherit;min-width:0}
.tf-champs > .tf-annee-champ{grid-area:an}
@container (max-width:259px){ .tf-champs{grid-template-columns:minmax(0,1fr);grid-template-areas:"lib" "mont" "an"} }
@media (max-width:420px){ .tf-champs{grid-template-columns:minmax(0,1fr);grid-template-areas:"lib" "mont" "an"} }
.tf-montant-saisie{display:flex;align-items:center;gap:6px;min-width:0}
.tf-montant-saisie input{flex:1;min-width:calc(9ch + 36px)}
.tf-montant-saisie > .clv-saisie{flex:1;min-width:0}
.tf-champs .tf-annee-champ input.tf-annee-saisie{width:calc(4.6ch + 40px);max-width:none;min-width:0;font-variant-numeric:tabular-nums;box-sizing:border-box}
/* 🔴 (Arno, 04/12/2026) la période de transition : l'année en ROUGE (le rouge de l'application), avec sa bulle d'aide — rien n'est bloqué */
.tf-annee-champ input.tf-annee-transition{color:var(--color-svv-red);font-weight:800}
/* 🔴 (Arno, 04/12/2026) une année seulement PROPOSÉE : gris clair (rouge clair pendant la transition), comme un texte d'exemple ; à confirmer : liseré d'alerte */
.tf-annee-champ input.tf-annee-proposee{color:color-mix(in srgb, var(--color-svv-ink) 35%, transparent);font-weight:400}
.tf-annee-champ input.tf-annee-transition.tf-annee-proposee{color:color-mix(in srgb, var(--color-svv-red) 42%, transparent);font-weight:600}
.tf-champs .tf-annee-champ input.tf-annee-a-confirmer{border-color:var(--color-svv-red);box-shadow:0 0 0 1px var(--color-svv-red)}
.tf-confirmer{font-weight:600;min-height:44px}
.tf-historique{border-top:1px dashed var(--color-svv-line);padding-top:8px}
.tf-historique-titre{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0;border:0;background:none;font:inherit;font-weight:700;color:var(--color-svv-ink);cursor:pointer}
.tf-historique-corps{display:flex;flex-direction:column;gap:10px}
.tf-historique-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.tf-ligne{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding:8px 10px;border:1px solid var(--color-svv-line);border-radius:12px;background:var(--color-svv-field)}
.tf-ligne .tf-corriger{margin-left:auto;min-height:44px;width:auto}
.tf-ligne-saisie{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--color-svv-line);border-radius:12px}
.tf-actions{display:flex;flex-wrap:wrap;gap:8px}
.tf-actions .svv-btn{width:auto;min-height:44px}
`;

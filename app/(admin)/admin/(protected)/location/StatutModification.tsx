'use client';

import { PastilleBloc } from '../_composants/PastilleBloc'; // 🔴 (Arno, 29/11/2026, décision (a)) le rond gris « loc-num » devient la pastille partagée
import { useId } from 'react';
import { LIBELLE_DESTINATION, LIBELLE_STATUT, mandatPropose, type StatutBien } from '../../../../lib/gestion/statutBien';
import { LIBELLE_MANDAT, type Mandat, type SorteMandat } from '../../../../lib/location/mandatBien';
import { aujourdhuiParis } from '../../../../lib/location/reglagesDpe';
import type { StatutLu, TransitionSaisie } from '../../../../lib/location/ficheBienEntiere';
import { CSS_PASTILLE_STATUT, CSS_STATUT_DU_BIEN, PastilleStatut } from '../gestion/StatutDuBien';
import { ChampsTauxGestion, type SaisieTauxGestion } from './ChampsTauxGestion';
import type { TauxDuBien } from '../../../../lib/location/tauxGestionBien';

/**
 * ══ 🔴🔴 « STATUT DU BIEN » DANS « MODIFIER » LA FICHE ENTIÈRE (Arno, 23/10/2026) ═══════════════════════════════════════════════════
 *
 * Le dernier bloc du formulaire « Nouveau bien », en modification : le statut ACTUEL (pastille, depuis), le mandat connu (lecture
 * seule), et SEULEMENT les transitions permises pour ce bien (`gestesPour`, la règle du geste de la fiche) — « Ne pas changer »
 * par défaut. Une transition choisie demande, comme le geste de la fiche : la date d'effet (aujourd'hui par défaut, jamais dans le
 * futur), un motif facultatif, le mandat proposé (🔴🔴 Arno, 13/12/2026 : celui de GESTION, au passage en gestion, a son N° et sa date de signature
 * OBLIGATOIRES ; celui de transaction locative reste facultatif). Ce qu'elle fera du dossier Drive est DIT (`LIBELLE_DESTINATION`) :
 * le mécanisme existant le déplace, rien d'autre. Une annexe rattachée suit son bien principal : aucun choix, la fiche le dit.
 */
export function BlocStatutModification({ numero, lu, mandat, valeur, onChange, mandatBien = null, taux = null, tauxPassage = null }: {
  numero: number;
  lu: StatutLu | null;
  mandat: { sorte: 'gestion' | 'transaction'; lignes: string[] } | null;
  valeur: TransitionSaisie | null;
  onChange: (t: TransitionSaisie | null) => void;
  /**
   * 🔴🔴 Arno (18/11/2026, « Mandat par bien », 492) — le mandat PORTÉ PAR LE BIEN, celui de son statut actuel, modifiable ici (« chacun modifiable sur
   * son bien ») ; `null` : sans la 492, une annexe rattachée, ou un statut sans mandat (ancienne gestion : lecture seule).
   */
  mandatBien?: { sorte: SorteMandat; valeur: Mandat; lu: { gestion: Mandat; transaction: Mandat; signalements: string[] }; onChange: (m: Mandat) => void } | null;
  /**
   * 🔴🔴 Arno (13/12/2026) — le TAUX DE GESTION du bien, modifiable ici (un bien en gestion, hors annexe rattachée) ; le taux actuel rappelé
   * dessous. `null` : pas de champ. Caché quand un changement de statut est choisi (le taux n'est alors pas envoyé).
   */
  taux?: { actuel: TauxDuBien; valeur: SaisieTauxGestion; onChange: (v: SaisieTauxGestion) => void; refus: string | null } | null;
  /**
   * 🔴🔴 (Arno, 13/12/2026) AU PASSAGE EN GESTION (la transition choisie mène à « En gestion ») : le taux de gestion et sa base, OBLIGATOIRES,
   * pré-remplis au réglage de l'agence — les mêmes champs, les mêmes règles que « Nouveau bien ». `null` : pas de passage en gestion choisi.
   */
  tauxPassage?: { valeur: SaisieTauxGestion; onChange: (v: SaisieTauxGestion) => void; refus: string | null } | null;
}) {
  const id = useId();
  if (lu === null) return null;
  const destinations: { vers: StatutBien; geste: string }[] = lu.gestes.flatMap((g) => g.vers.map((v) => ({ vers: v, geste: g.libelle })));
  const choisir = (vers: StatutBien | null): void => {
    if (vers === null) { onChange(null); return; }
    onChange({ vers, effetLe: valeur?.effetLe ?? aujourdhuiParis(), motif: valeur?.motif ?? '', mandat: null });
  };
  const sorteMandat = valeur === null ? null : mandatPropose(lu.statut, valeur.vers);
  const m = valeur?.mandat ?? { sorte: sorteMandat ?? 'gestion', numero: null, signeLe: null };
  const poserMandat = (x: { numero?: string | null; signeLe?: string | null }): void => {
    if (valeur === null || sorteMandat === null) return;
    const suivant = { sorte: sorteMandat, numero: x.numero !== undefined ? x.numero : m.numero, signeLe: x.signeLe !== undefined ? x.signeLe : m.signeLe };
    onChange({ ...valeur, mandat: (suivant.numero ?? '') === '' && (suivant.signeLe ?? '') === '' ? null : suivant });
  };
  return (
    <section className="loc-section" aria-labelledby={`${id}-t`} data-bloc-statut-modification>
      <style>{CSS_PASTILLE_STATUT + CSS_STATUT_DU_BIEN}</style>
      <h3 id={`${id}-t`}><PastilleBloc n={numero} />Statut du bien</h3>
      <p className="sdb-depuis-vers" style={{ margin: 0 }}>Statut actuel : <PastilleStatut statut={lu.statut} />
        {lu.depuis !== null && <span className="sdb-depuis"> depuis le {lu.depuis.slice(0, 10).split('-').reverse().join('/')}</span>}</p>
      {mandatBien === null && mandat !== null && (
        <p className="loc-muet" style={{ margin: 0 }} data-mandat-connu>{LIBELLE_MANDAT[mandat.sorte]} : {mandat.lignes.join(' · ')}
          <span> (sur la fiche du propriétaire — un mandat se saisit au changement de statut)</span></p>
      )}
      {mandatBien !== null && valeur === null && (
        <fieldset className="sdb-mandat" data-mandat-bien={mandatBien.sorte}>
          {/* 🔴🔴 (Arno, 13/12/2026) le mandat de GESTION du bien : N° et date de signature obligatoires dès qu'on le modifie (un bien déjà en gestion sans
              N° ni date n'est pas bloqué tant qu'on n'y touche pas) ; celui de transaction locative reste facultatif */}
          <legend>{LIBELLE_MANDAT[mandatBien.sorte]} du bien{mandatBien.sorte === 'gestion' ? null : <> <span className="sdb-facultatif">(facultatif)</span></>}</legend>
          <label className="sdb-champ">{mandatBien.sorte === 'gestion' ? <span>N° de mandat <span className="loc-oblig">*</span></span> : 'N° de mandat'}
            <input value={mandatBien.valeur.numero ?? ''} maxLength={80} placeholder={mandatBien.sorte === 'gestion' ? 'ex. MG 2026-041' : 'ex. MT 2026-041'} data-mandat-bien-numero
              onChange={(e) => mandatBien.onChange({ ...mandatBien.valeur, numero: e.target.value === '' ? null : e.target.value })} /></label>
          <label className="sdb-champ">{mandatBien.sorte === 'gestion' ? <span>Date de signature <span className="loc-oblig">*</span></span> : 'Date de signature'}
            <input type="date" value={mandatBien.valeur.signeLe ?? ''} data-mandat-bien-date max={mandatBien.sorte === 'gestion' ? aujourdhuiParis() : undefined}
              onChange={(e) => mandatBien.onChange({ ...mandatBien.valeur, signeLe: e.target.value === '' ? null : e.target.value })} /></label>
          <p className="sdb-rappel" style={{ margin: 0 }}>Un même n° ne couvre que les biens d’un même propriétaire (exactement les mêmes propriétaires).</p>
        </fieldset>
      )}
      {taux !== null && valeur === null && (
        <fieldset className="sdb-mandat" data-taux-gestion-bien>
          <legend>Taux de gestion du bien</legend>
          <ChampsTauxGestion valeur={taux.valeur} onChange={taux.onChange} actuel={taux.actuel} refus={taux.refus} classeChamp="sdb-champ" ancre />
          <p className="sdb-rappel" style={{ margin: 0 }} data-taux-gestion-rappel>{taux.actuel.loue
            ? 'Il s’applique au bail en cours (la carte « Loyer de départ et taux de gestion ») et à tous les tableaux ; l’ancien taux est gardé.'
            : 'Bien sans locataire : ce taux sera proposé au bail suivant ; l’ancien est gardé.'}</p>
        </fieldset>
      )}
      {mandatBien !== null && mandatBien.lu.signalements.map((x) => <p key={x} role="status" data-mandat-signalement
        style={{ margin: 0, padding: '10px 12px', borderRadius: 12, border: '1px solid var(--color-svv-orange)', background: 'var(--color-svv-orange-soft)', color: 'var(--color-svv-ink)', overflowWrap: 'anywhere' }}>{x}</p>)}
      {lu.suitLot !== null ? (
        <p className="sdb-suit" data-statut-suit={lu.suitLot.id}>Annexe rattachée : elle suit le statut de son bien principal ({lu.suitLot.adresse ?? `bien ${lu.suitLot.id}`}).</p>
      ) : !lu.disponible || destinations.length === 0 ? (
        <p className="loc-muet" style={{ margin: 0 }}>Le statut ne peut pas changer d’ici pour ce bien.</p>
      ) : (
        <>
          <fieldset className="sdb-choix" data-choix-statut>
            <legend>Changer le statut ?</legend>
            <label className={`sdb-option${valeur === null ? ' sdb-option--choisie' : ''}`}>
              <input type="radio" name={`${id}-vers`} checked={valeur === null} onChange={() => choisir(null)} data-statut-vers="inchange" />
              <span className="sdb-explique">Ne pas changer — rester « {LIBELLE_STATUT[lu.statut]} »</span>
            </label>
            {destinations.map((d) => (
              <label key={d.vers} className={`sdb-option${valeur?.vers === d.vers ? ' sdb-option--choisie' : ''}`}>
                <input type="radio" name={`${id}-vers`} checked={valeur?.vers === d.vers} onChange={() => choisir(d.vers)} data-statut-vers={d.vers} />
                <span><strong>{d.geste}</strong> → <PastilleStatut statut={d.vers} petite /> <span className="sdb-explique">{LIBELLE_DESTINATION[d.vers]}</span></span>
              </label>
            ))}
          </fieldset>
          {valeur !== null && (
            <div className="sdb-form" data-transition-choisie={valeur.vers}>
              <label className="sdb-champ">Date d’effet
                <input type="date" value={valeur.effetLe} max={aujourdhuiParis()} onChange={(e) => onChange({ ...valeur, effetLe: e.target.value })} data-effet-le /></label>
              <label className="sdb-champ">Motif <span className="sdb-facultatif">(facultatif)</span>
                <textarea value={valeur.motif} maxLength={500} rows={2} onChange={(e) => onChange({ ...valeur, motif: e.target.value })} data-motif-statut /></label>
              {sorteMandat !== null && (
                <fieldset className="sdb-mandat" data-mandat-propose={sorteMandat}>
                  {/* 🔴🔴 (Arno, 13/12/2026) au passage en GESTION : le N° et la date de signature obligatoires (« même règle » que « Nouveau bien ») */}
                  <legend>{LIBELLE_MANDAT[sorteMandat]}{sorteMandat === 'gestion' ? null : <> <span className="sdb-facultatif">(facultatif)</span></>}</legend>
                  <label className="sdb-champ">{sorteMandat === 'gestion' ? <span>N° de mandat <span className="loc-oblig">*</span></span> : 'N° de mandat'}
                    <input value={m.numero ?? ''} maxLength={80} data-mandat-propose-numero
                      onChange={(e) => poserMandat({ numero: e.target.value === '' ? null : e.target.value })} /></label>
                  <label className="sdb-champ">{sorteMandat === 'gestion' ? <span>Date de signature <span className="loc-oblig">*</span></span> : 'Date de signature'}
                    <input type="date" value={m.signeLe ?? ''} data-mandat-propose-date max={sorteMandat === 'gestion' ? aujourdhuiParis() : undefined}
                      onChange={(e) => poserMandat({ signeLe: e.target.value === '' ? null : e.target.value })} /></label>
                </fieldset>
              )}
              {tauxPassage !== null && (
                <fieldset className="sdb-mandat" data-taux-gestion-passage="">
                  <legend>Taux de gestion <span className="loc-oblig">*</span></legend>
                  <ChampsTauxGestion valeur={tauxPassage.valeur} onChange={tauxPassage.onChange} refus={tauxPassage.refus} classeChamp="sdb-champ" />
                </fieldset>
              )}
              <p className="sdb-rappel">Les mails du bien ne bougent pas : il les garde tous, quel que soit son statut.</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}

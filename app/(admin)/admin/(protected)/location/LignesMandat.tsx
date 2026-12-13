'use client';

import type { ReactNode } from 'react';
import { LIBELLE_MANDAT, type Mandat, type SorteMandat } from '../../../../lib/location/mandatBien';
import { ChampsTauxGestion, type SaisieTauxGestion } from './ChampsTauxGestion';

/**
 * ══ 🔴🔴 « BIEN EN GESTION ? » — LA LIGNE DU MANDAT (Arno, 21/10/2026, migration 397) ═════════════════════════════════════════
 * Juste sous les boutons Oui / Non : Oui ouvre « Mandat de gestion », Non ouvre « Mandat de transaction locative » (n° et date de
 * signature), avec l'animation de dépliement des encarts (hauteur et opacité, 0,28 s ; aucune si l'on a demandé moins
 * d'animations). Les DEUX lignes restent montées : basculer Oui / Non referme l'une et ouvre l'autre, et ce qui a été saisi dans
 * la ligne refermée est gardé tant qu'on reste sur l'écran (seul le mandat du choix final est envoyé, par l'écran hôte).
 * 🔴🔴 (Arno, 13/12/2026) « [Mandat de gestion : N° de mandat et Date de signature] ces 2 champs doivent être obligatoires et pas facultatifs. »
 * « Mandat de gestion » : le N° ET la date de signature OBLIGATOIRES (astérisque rouge, « Reste à renseigner », contrôle du serveur) ; la date de
 * signature est la SEULE date du mandat (« Jamais de double saisie ! ») — jamais dans le futur. « Mandat de transaction locative » (location
 * seule) : facultatif, inchangé. (Le TAUX DE GESTION, juste dessous, est obligatoire — voir `taux`.)
 */
export function LignesMandat({ enGestion, mandats, onChange, notes, taux = null, aujourdhui, manques, apresDate = null }: {
  /** La date du jour (AAAA-MM-JJ, Paris) : la date de signature du mandat de gestion ne peut pas la dépasser. */
  aujourdhui?: string;
  /** Les manques du mandat de gestion, dits sous leur champ (« Reste à renseigner » de l'écran hôte). */
  manques?: { numero?: ReactNode; date?: ReactNode };
  /** 🔴 (Arno, 13/12/2026) sous la date de signature du mandat de gestion : l'explication de l'ancien bloc « Date du mandat de gestion » (bien loué). */
  apresDate?: ReactNode;
  /**
   * 🔴🔴 Arno (13/12/2026) — « Lorsque l'on rentre un nouveau bien en gestion, ces 2 informations sont obligatoires, avec par défaut un taux à
   * 4,5 % HT sur le loyer charges incluses. » Le TAUX DE GESTION et sa BASE : une ligne à part, OBLIGATOIRE, JUSTE SOUS « Mandat de gestion »
   * (qui, lui, reste facultatif), montrée dès « En gestion », quel que soit « loué / vide ». `null` : pas de ligne (l'écran hôte décide).
   */
  taux?: { valeur: SaisieTauxGestion; onChange: (v: SaisieTauxGestion) => void; refus: string | null } | null;
  enGestion: boolean | null;
  mandats: Record<SorteMandat, Mandat>;
  onChange: (sorte: SorteMandat, m: Mandat) => void;
  /** « Pré-rempli avec le mandat de … » par sorte, s'il y a lieu. */
  notes?: Partial<Record<SorteMandat, string | null>>;
}) {
  const ligne = (sorte: SorteMandat, ouverte: boolean) => {
    const m = mandats[sorte];
    return (
      <div className={`lmd${ouverte ? ' lmd--ouverte' : ''}`} aria-hidden={!ouverte} inert={!ouverte} data-mandat-ligne={sorte} data-ouverte={ouverte ? 'oui' : 'non'}>
        <div className="lmd-dedans">
          <fieldset className="lmd-champs">
            {/* 🔴🔴 (Arno, 13/12/2026) le mandat de GESTION : obligatoire (plus de « (facultatif) ») ; celui de transaction locative reste facultatif */}
            <legend>{LIBELLE_MANDAT[sorte]}{sorte === 'gestion' ? null : <> <span className="loc-muet">(facultatif)</span></>}</legend>
            <label className="loc-champ">{sorte === 'gestion' ? <span>N° de mandat <span className="loc-oblig">*</span></span> : 'N° de mandat'}
              <input value={m.numero ?? ''} maxLength={80} placeholder={sorte === 'gestion' ? 'ex. MG 2026-041' : 'ex. MT 2026-041'} data-mandat-numero={sorte}
                aria-required={sorte === 'gestion' ? true : undefined}
                onChange={(e) => onChange(sorte, { ...m, numero: e.target.value === '' ? null : e.target.value })} />
              {sorte === 'gestion' && manques?.numero}</label>
            <label className="loc-champ">{sorte === 'gestion' ? <span>Date de signature <span className="loc-oblig">*</span></span> : 'Date de signature'}
              <input type="date" value={m.signeLe ?? ''} data-mandat-date={sorte} max={sorte === 'gestion' ? aujourdhui : undefined}
                aria-required={sorte === 'gestion' ? true : undefined}
                onChange={(e) => onChange(sorte, { ...m, signeLe: e.target.value === '' ? null : e.target.value })} />
              {sorte === 'gestion' && manques?.date}</label>
            {sorte === 'gestion' && apresDate !== null && <div className="lmd-apres-date" data-mandat-explication-date>{apresDate}</div>}
          </fieldset>
          {notes?.[sorte] && <p className="loc-muet lmd-note" data-mandat-note={sorte}>{notes[sorte]}</p>}
          {sorte === 'gestion' && taux !== null && (
            <fieldset className="lmd-champs lmd-taux" data-taux-gestion-ligne="">
              <legend>Taux de gestion <span className="loc-oblig">*</span></legend>
              <ChampsTauxGestion valeur={taux.valeur} onChange={taux.onChange} refus={taux.refus} classeChamp="loc-champ" />
            </fieldset>
          )}
        </div>
      </div>
    );
  };
  return (
    <div className="lmd-bloc">
      <style>{CSS_LIGNES_MANDAT}</style>
      {ligne('gestion', enGestion === true)}
      {ligne('transaction', enGestion === false)}
    </div>
  );
}

/** L'animation de l'encart du bien (`rb-detail`) : 0fr → 1fr et l'opacité, 0,28 s ; jetons du thème. */
export const CSS_LIGNES_MANDAT = `
.lmd{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows .28s ease,opacity .28s ease}
.lmd--ouverte{grid-template-rows:1fr;opacity:1}
.lmd-dedans{overflow:hidden;min-height:0}
.lmd--ouverte .lmd-dedans{padding-top:14px}
.lmd-champs{border:1px solid var(--color-svv-line);border-radius:14px;margin:0;padding:12px 14px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 16px;min-width:0}
.lmd-champs legend{font-weight:800;padding:0 4px;color:var(--color-svv-ink)}
.lmd-note{margin:6px 0 0}
.lmd-taux{margin-top:12px}
.lmd-apres-date{grid-column:1/-1;margin:0}
.lmd-apres-date p{margin:0}
@media (max-width:640px){ .lmd-champs{grid-template-columns:minmax(0,1fr)} }
@media (prefers-reduced-motion: reduce){ .lmd{transition:none} }
`;

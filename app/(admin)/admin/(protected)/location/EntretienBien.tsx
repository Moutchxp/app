'use client';

import { useState } from 'react';
import { libellePeriodicite, PERIODICITE_DEFAUT, PERIODICITES, type Entretien } from '../../../../lib/location/entretien';
import { usePeriodicitesParDefaut } from './periodicitesParDefaut';
import { ListeChoix } from './ListeChoix';
import { FenetreConfirmerModification } from '../_composants/FenetreConfirmerModification';

/**
 * ══ 🔴🔴 TUILE LOCATION — « ENTRETIEN À PRÉVOIR » (formulaire du bien ET fiche commune), Arno, 18/10/2026 ════════════════
 *
 * « Oui / Non (même style). Si Oui, en dessous : “Chaudière” (case) + “Date anniversaire d'entretien” (facultative) ;
 * “Ramonage” (case) + date ; “+ Autre entretien” : nom libre + date, autant de fois que nécessaire, chacun supprimable.
 * Repasser à Non vide le tout. » La règle (et la vérification) est celle du module pur `entretien.ts`, la même que le serveur.
 */
/**
 * 🔴 Arno (01/12/2026, 10h50) — « réduire la largeur du champ "date anniversaire", pour mettre dans le prolongement un nouveau champ "périodicité", qui
 * par défaut est sur 12 mois, mais que l'on peut personnaliser comme on le souhaite par période d'un mois. Donc le faire pour chaudière et ramonage,
 * mais aussi pour l'option "autre entretien". » `periodicite` : 1 à 120 mois ; `enregistree` : celle de la base (null : un entretien nouveau) ;
 * `confirmee` : la fenêtre « ancienne → nouvelle » a confirmé la valeur actuelle (le serveur refuse une périodicité changée sans elle).
 */
export interface PeriodiciteSaisie { periodicite: number; enregistree: number | null; confirmee: boolean }
export interface SaisieEntretien {
  aPrevoir: boolean | null;
  chaudiere: { coche: boolean; date: string } & PeriodiciteSaisie;
  ramonage: { coche: boolean; date: string } & PeriodiciteSaisie;
  autres: ({ cle: number; nom: string; date: string } & PeriodiciteSaisie)[];
}

const NEUVE: PeriodiciteSaisie = { periodicite: PERIODICITE_DEFAUT, enregistree: null, confirmee: false };
export const ENTRETIEN_VIDE: SaisieEntretien = { aPrevoir: null, chaudiere: { coche: false, date: '', ...NEUVE }, ramonage: { coche: false, date: '', ...NEUVE }, autres: [] };

/** Les entretiens lus → la saisie (la périodicité lue est celle « enregistrée »). PUR. */
export function versSaisieEntretien(aPrevoir: boolean | null | undefined, l: readonly Entretien[] | undefined): SaisieEntretien {
  const liste = l ?? [];
  const per = (e: Entretien | undefined): PeriodiciteSaisie => (e === undefined ? { ...NEUVE }
    : { periodicite: e.periodiciteMois ?? PERIODICITE_DEFAUT, enregistree: e.periodiciteMois ?? PERIODICITE_DEFAUT, confirmee: false });
  const de = (s: 'chaudiere' | 'ramonage') => { const e = liste.find((x) => x.sorte === s); return { coche: e !== undefined, date: e?.dateAnniversaire ?? '', ...per(e) }; };
  return {
    aPrevoir: aPrevoir ?? null, chaudiere: de('chaudiere'), ramonage: de('ramonage'),
    autres: liste.filter((x) => x.sorte === 'autre').map((x, i) => ({ cle: i + 1, nom: x.nom ?? '', date: x.dateAnniversaire ?? '', ...per(x) })),
  };
}

/**
 * La saisie → ce qu'on envoie au serveur (Non ⇒ aucune ligne). PUR.
 * `toutConfirme` : l'écran a déjà montré ses changements dans SA fenêtre « ancienne → nouvelle » (la fiche du bien en modification).
 */
export function versEnvoiEntretien(s: SaisieEntretien, o: { toutConfirme?: boolean } = {}): { entretienAPrevoir: boolean | null;
  entretiens: { sorte: string; nom?: string; dateAnniversaire: string; periodiciteMois: number; periodiciteConfirmee?: true }[] } {
  if (s.aPrevoir !== true) return { entretienAPrevoir: s.aPrevoir, entretiens: [] };
  const p = (x: PeriodiciteSaisie) => ({ periodiciteMois: x.periodicite, ...(x.confirmee || o.toutConfirme === true ? { periodiciteConfirmee: true as const } : {}) });
  return {
    entretienAPrevoir: true,
    entretiens: [
      ...(s.chaudiere.coche ? [{ sorte: 'chaudiere', dateAnniversaire: s.chaudiere.date, ...p(s.chaudiere) }] : []),
      ...(s.ramonage.coche ? [{ sorte: 'ramonage', dateAnniversaire: s.ramonage.date, ...p(s.ramonage) }] : []),
      ...s.autres.map((a) => ({ sorte: 'autre', nom: a.nom, dateAnniversaire: a.date, ...p(a) })),
    ],
  };
}

/** Les choix du sélecteur « Périodicité » (1 à 120 mois). */
const OPTIONS_PERIODICITE = PERIODICITES.map((n) => ({ id: n, libelle: libellePeriodicite(n) }));

/** Le champ « Périodicité » d'une ligne (la même liste que les autres champs de la Location). */
export function ChampPeriodicite({ valeur, onChange, desactive = false, repere }: { valeur: number; onChange: (n: number) => void; desactive?: boolean; repere: string }) {
  return (
    <div className="loc-champ loc-entretien-periodicite"><span>Périodicité</span>
      <ListeChoix options={OPTIONS_PERIODICITE} valeur={String(valeur)} vide={null} libelle="Périodicité" desactive={desactive}
        onChange={(v) => onChange(Number(v))} donnees={{ 'data-periodicite': repere }} /></div>
  );
}

/**
 * `obligatoire` (Arno, 18/10/2026) : à la CRÉATION d'un logement / local, le titre porte « * » et `manques` reçoit les
 * messages (Oui / Non sous les boutons, la liste sous les entretiens, le nom sous chaque « Autre »). La fiche commune ne
 * passe rien : elle n'est jamais bloquée.
 */
export function BlocEntretien({ valeur, onChange, obligatoire = false, manques, confirmerPeriodicite = true }: {
  valeur: SaisieEntretien; onChange: (v: SaisieEntretien) => void; obligatoire?: boolean;
  manques?: { reponse?: React.ReactNode; liste?: React.ReactNode; autre?: (k: number) => React.ReactNode };
  /** 🔴 (Arno, 01/12/2026) la fenêtre « ancienne → nouvelle » d'une périodicité déjà enregistrée ; `false` : l'écran la montre dans SA fenêtre. */
  confirmerPeriodicite?: boolean;
}) {
  const s = valeur;
  // 🔴🔴 (Arno, 03/12/2026) un NOUVEL entretien : la périodicité réglée pour son type (Paramètres › Suivis › Entretiens ; 12 mois par défaut)
  const defauts = usePeriodicitesParDefaut();
  // la périodicité d'un entretien déjà enregistré qui change : « ancienne → nouvelle » d'abord (Annuler : la valeur d'avant reste)
  const [aConfirmer, setAConfirmer] = useState<{ libelle: string; ancienne: number; nouvelle: number; appliquer: () => void } | null>(null);
  const changerPeriodicite = (x: PeriodiciteSaisie, libelle: string, n: number, poser: (p: PeriodiciteSaisie) => void): void => {
    if (n === x.periodicite) return;
    if (!confirmerPeriodicite || x.enregistree === null || n === x.enregistree) { poser({ ...x, periodicite: n, confirmee: false }); return; }
    setAConfirmer({ libelle, ancienne: x.enregistree, nouvelle: n, appliquer: () => poser({ ...x, periodicite: n, confirmee: true }) });
  };
  const ligne = (k: 'chaudiere' | 'ramonage', mot: string) => (
    <div className="loc-entretien-ligne" data-entretien={k}>
      <label className="loc-coche"><input type="checkbox" checked={s[k].coche}
        onChange={(e) => onChange({ ...s, [k]: { ...s[k], coche: e.target.checked, date: e.target.checked ? s[k].date : '',
          ...(e.target.checked && s[k].enregistree === null ? { periodicite: defauts[k] ?? s[k].periodicite } : {}) } })} /> {mot}</label>
      <label className="loc-champ">Date anniversaire d’entretien (facultative)
        <input type="date" value={s[k].date} disabled={!s[k].coche} onChange={(e) => onChange({ ...s, [k]: { ...s[k], date: e.target.value } })} /></label>
      <ChampPeriodicite valeur={s[k].periodicite} desactive={!s[k].coche} repere={k}
        onChange={(n) => changerPeriodicite(s[k], `la périodicité ${k === 'chaudiere' ? 'de la chaudière' : 'du ramonage'}`, n, (p) => onChange({ ...s, [k]: { ...s[k], ...p } }))} />
    </div>
  );
  return (
    <div className="loc-sous-section" data-entretien-bloc>
      <h4>Entretien à prévoir{obligatoire && <> <span className="loc-oblig">*</span></>}</h4>
      <div className="loc-pilules" role="group" aria-label="Entretien à prévoir">
        {(['oui', 'non'] as const).map((v) => {
          const actif = s.aPrevoir === (v === 'oui');
          return (
            <button key={v} type="button" aria-pressed={actif} data-entretien-reponse={v}
              onClick={() => onChange(actif ? { ...ENTRETIEN_VIDE } : v === 'oui' ? { ...s, aPrevoir: true } : { ...ENTRETIEN_VIDE, aPrevoir: false })}>
              {v === 'oui' ? 'Oui' : 'Non'}</button>
          );
        })}
      </div>
      {manques?.reponse}
      {s.aPrevoir === true && (
        <div className="loc-entretiens">
          {ligne('chaudiere', 'Chaudière')}
          {ligne('ramonage', 'Ramonage')}
          {s.autres.map((a, i) => (
            <div key={a.cle} className="loc-entretien-ligne" data-entretien="autre">
              <label className="loc-champ"><span>Autre entretien <span className="loc-oblig">*</span></span>
                <input value={a.nom} maxLength={120} placeholder="ex. Climatisation, VMC, adoucisseur"
                  onChange={(e) => onChange({ ...s, autres: s.autres.map((x, j) => (j === i ? { ...x, nom: e.target.value } : x)) })} /></label>
              <label className="loc-champ">Date anniversaire (facultative)
                <input type="date" value={a.date} onChange={(e) => onChange({ ...s, autres: s.autres.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)) })} /></label>
              <ChampPeriodicite valeur={a.periodicite} repere={`autre-${i}`}
                onChange={(n) => changerPeriodicite(a, `la périodicité de « ${a.nom.trim() || 'Autre entretien'} »`, n,
                  (p) => onChange({ ...s, autres: s.autres.map((x, j) => (j === i ? { ...x, ...p } : x)) }))} />
              <button type="button" className="svv-btn svv-btn-outline gst-btn loc-entretien-suppr" aria-label={`Supprimer l’entretien ${a.nom || i + 1}`}
                onClick={() => onChange({ ...s, autres: s.autres.filter((_, j) => j !== i) })}>Supprimer</button>
              {manques?.autre?.(i)}
            </div>
          ))}
          <div className="loc-pilules">
            <button type="button" onClick={() => onChange({ ...s, autres: [...s.autres, { cle: Date.now() + s.autres.length, nom: '', date: '', ...NEUVE, periodicite: defauts.autre ?? NEUVE.periodicite }] })} data-ajouter-entretien>+ Autre entretien</button>
          </div>
          {manques?.liste}
        </div>
      )}
      {aConfirmer !== null && (
        <FenetreConfirmerModification changements={[{ champ: aConfirmer.libelle, ancienne: libellePeriodicite(aConfirmer.ancienne), nouvelle: libellePeriodicite(aConfirmer.nouvelle) }]}
          onAnnuler={() => setAConfirmer(null)} onConfirmer={() => { aConfirmer.appliquer(); setAConfirmer(null); }} />
      )}
    </div>
  );
}

export const CSS_ENTRETIEN = `
.loc-entretiens{display:flex;flex-direction:column;gap:14px}
.loc-entretien-ligne{display:grid;grid-template-columns:minmax(0,1fr);gap:10px 18px;align-items:end;border:1px solid var(--color-svv-line);border-radius:16px;padding:12px 14px;background:var(--color-svv-field)}
/* 🔴 (Arno, 01/12/2026) la date plus etroite, la periodicite juste a droite sur la meme ligne ; au telephone (une colonne) l une sous l autre */
@media (min-width:760px){ .loc-entretien-ligne{grid-template-columns:minmax(10rem,14rem) minmax(0,13rem) minmax(0,13rem)}
  /* un « Autre entretien » : son nom sur toute la largeur (il garde sa place), puis date, periodicite et Supprimer sur la meme ligne */
  .loc-entretien-ligne[data-entretien="autre"]{grid-template-columns:minmax(0,13rem) minmax(0,13rem) max-content}
  .loc-entretien-ligne[data-entretien="autre"] > label.loc-champ:first-child{grid-column:1 / -1} }
.loc-coche{display:flex;align-items:center;gap:10px;min-height:48px;font-weight:700;color:var(--color-svv-ink);cursor:pointer}
.loc-coche input{width:22px;height:22px;accent-color:var(--color-svv-red)}
.loc-entretien-ligne input:disabled{background:var(--color-svv-field);color:var(--color-svv-muted);cursor:not-allowed}
.loc-entretien-suppr{width:auto;min-height:48px}
`;

'use client';

/**
 * ══ 🔴🔴 LOT FRISE-CORRECTION-MANUELLE (26/10/2026) — LE PANNEAU DE CORRECTION D'UNE CARTE OU D'UN POINT DE LA FRISE ══════
 *
 * DEMANDE D'ARNO : « quand l'automatisation s'est trompée, pouvoir FACILEMENT modifier chaque point et chaque carte de la
 * frise, et notamment transformer un point d'information en carte d'étape, et inversement ».
 *
 * Trois composants, tous rendus par `FriseAvancement` SOUS la frise (jamais dans la piste, qui coupe ce qui dépasse) :
 *   · `PanneauCorrection`   — sous le détail d'un élément touché : transformer, nature, titre, date, retirer, revenir à
 *                             l'automatique, et le contenu du mail d'origine ;
 *   · `ListeRetires`        — les éléments retirés, repliés, avec « Remettre dans la frise » ;
 *   · `OutilsInterventions` — « Délier MNG-… de cet événement » (confirmation en clair), et « Relier à nouveau ».
 *
 * 🔴 MOBILE-FIRST (CLAUDE.md §15) : cibles de 44 px au moins, rien au seul survol, tout passe à la ligne sur iPhone en portrait.
 * 🔴 COULEURS : jetons `--color-svv-*` seulement, et l'information est toujours écrite en toutes lettres.
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` : modules purs seulement (garde `clientBoundary.guard.test.ts`).
 */
import { useState } from 'react';
import {
  estBorne, familleDe, motCorrection, motRetrait, naturesPour, peutRevenirAutomatique,
  phraseDelier, type Famille,
} from '../../../../lib/gestion/correctionEtape';
/* 🔴 LOT FRISE-ORDRE, PARTIE B — les deux transformations, composants PARTAGÉS avec la bulle (la grille du « + »). */
import { BoutonTransformerEnPoint, PanneauTransformerEnEtape } from './GrilleCartes';
/* 🔴 LOT GESTION-TRADUCTION — le texte lu par l'automatisation, traduit s'il y a lieu (l'original à déplier). */
import { TexteTraduit } from './TexteTraduit';
import { dateAffichee, etapeOuvrable, type EtapeAAfficher } from '../../../../lib/gestion/frise';
import { motEtape, type TypeEtape } from '../../../../lib/gestion/mongaEtape';

export const MOT_CORRECTION_INDISPONIBLE = 'La correction sera disponible après la mise à jour de la base (migration 429).';

/** Le geste demandé par le panneau ; `FriseAvancement` l'envoie à la route de correction, et relit la frise. */
export type GesteCorrection =
  | { geste: 'corriger'; type: TypeEtape; titre: string | null; jour: string | null }
  | { geste: 'retirer' } | { geste: 'remettre' } | { geste: 'automatique' };

const motFamille = (f: Famille): string => (f === 'point' ? 'point d’information' : 'carte d’étape');

/** Le titre affiché d'un élément : son titre corrigé, sinon le mot de sa nature. */
export function intituleDe(e: EtapeAAfficher): string {
  return e.titre !== null && e.titre !== undefined && e.titre.trim() !== '' ? e.titre.trim() : motEtape(e.type);
}

export function PanneauCorrection({
  e, disponible, occupe, question, onGeste, onOuvrirFil, evenementOuvert = true, onParcoursBorne,
}: {
  e: EtapeAAfficher;
  /** 🔴 LOT FRISE-ORDRE — l'état de l'événement, qui décide de la grille (« Réouverture » seule s'il est clos), comme au « + ». */
  evenementOuvert?: boolean;
  /** 🔴 LOT FRISE-ORDRE, B2 — Clôture / Réouverture choisies dans la grille : le parcours de clôture du « + ». Absent : rien ne s'ouvre. */
  onParcoursBorne?: (t: 'cloture' | 'reouverture') => void;
  /** `false` = la migration 429 n'est pas là : tout s'affiche, en lecture, avec la mention. */
  disponible: boolean;
  occupe: boolean;
  /** La question posée avant de retirer une borne qui change l'état (`questionAvantRetrait`), ou `null`. */
  question: string | null;
  onGeste: (g: GesteCorrection) => void;
  onOuvrirFil?: (filId: number) => void;
}) {
  const borne = estBorne(e.type);
  const familleInitiale = familleDe(e.type);
  const [type, setType] = useState<TypeEtape>(e.type);
  const [titre, setTitre] = useState<string>(e.titre ?? '');
  const [jour, setJour] = useState<string>(e.jourConnu === false ? '' : e.survenuLe.slice(0, 10));
  const [confirmeRetrait, setConfirmeRetrait] = useState(false);
  /* 🔴 LOT FRISE-ORDRE, B1 — la grille « Transformer en carte d'étape » est ouverte (un point seulement). */
  const [grille, setGrille] = useState(false);
  const inerte = !disponible || occupe;
  const trace = motCorrection({ ...e, statut: e.statut ?? 'vif' });
  const natures = borne ? [e.type] : naturesPour(familleInitiale);

  return (
    <section className="pce" aria-label={`Corriger : ${intituleDe(e)}`}>
      <p className="pce-titre">Corriger ce {motFamille(familleInitiale)}</p>
      {trace !== null && <p className="pce-trace" role="note">{trace}</p>}
      {!disponible && <p className="pce-indispo" role="note">{MOT_CORRECTION_INDISPONIBLE}</p>}

      {/* LE CONTENU DU MAIL D'ORIGINE reste lisible ici (Arno) : le texte lu par l'automatisation, et le mail lui-même. */}
      {((e.texte ?? '').trim() !== '' || etapeOuvrable(e)) && (
        <div className="pce-mail">
          {(e.texte ?? '').trim() !== '' && (
            <TexteTraduit key={e.id} texte={e.texte as string} traduction={e.traduction} classe="pce-mail-texte" />
          )}
          {etapeOuvrable(e) && onOuvrirFil !== undefined && (
            <button type="button" className="pce-btn pce-btn--trait" onClick={() => onOuvrirFil(e.filId as number)}>
              Ouvrir le mail d’origine
            </button>
          )}
        </div>
      )}
      {e.aEuUnMail && e.filId === null && <p className="pce-aide">Mail supprimé — l’étape est conservée.</p>}

      {/* ══ 🔴🔴 LOT FRISE-ORDRE, PARTIE B (Arno, 27/10/2026) — LES DEUX TRANSFORMATIONS, LES MÊMES QUE DANS LA BULLE ═══════════════
          CE QUI ÉTAIT ICI : un bouton qui basculait la famille, puis une nature à choisir dans la liste et « Enregistrer ». Arno :
          « remplacer la liste par le MÊME panneau que “Ajouter une carte” du “+” » (accord explicite) — un point ouvre donc la grille
          du « + », et le choix transforme d'un geste ; une carte se transforme en point d'un geste (date, titre, mail gardés). Sur
          une borne, le bouton reste et dit pourquoi il ne transforme pas. « Nature », « Titre », « Date » et « Enregistrer la
          correction » restent, pour corriger sans changer de forme. */}
      {familleInitiale === 'point' ? (
        <button type="button" className="pce-btn pce-btn--trait" disabled={inerte} aria-expanded={grille}
          data-panneau-transformer-en-carte={e.id} onClick={() => setGrille(!grille)}>
          Transformer en carte d’étape
        </button>
      ) : (
        <BoutonTransformerEnPoint carte={e} occupe={occupe} disponible={disponible} classe="pce-btn pce-btn--trait"
          onCorriger={onGeste} />
      )}
      {familleInitiale === 'point' && grille && !inerte && (
        <PanneauTransformerEnEtape point={e} evenementOuvert={evenementOuvert} occupe={occupe}
          onCorriger={(g) => { setGrille(false); onGeste(g); }}
          onParcoursBorne={(t) => { setGrille(false); onParcoursBorne?.(t); }}
          onAnnuler={() => setGrille(false)} />
      )}

      <div className="pce-champs">
        <label className="pce-champ">
          <span>Nature</span>
          <select value={type} disabled={inerte || borne} onChange={(ev) => setType(ev.target.value as TypeEtape)}>
            {natures.map((t) => <option key={t} value={t}>{motEtape(t)}</option>)}
          </select>
        </label>
        <label className="pce-champ">
          <span>Titre{type === 'autre' ? ' (obligatoire)' : ' (facultatif)'}</span>
          <input type="text" value={titre} maxLength={200} disabled={inerte} placeholder={motEtape(type)}
            onChange={(ev) => setTitre(ev.target.value)} />
        </label>
        <label className="pce-champ">
          <span>Date{borne ? ' (ne se corrige pas sur cette carte)' : ' (vide = sans date)'}</span>
          <input type="date" value={jour} disabled={inerte || borne} onChange={(ev) => setJour(ev.target.value)} />
        </label>
      </div>
      {borne && (
        <p className="pce-aide">La nature et la date d’une carte Ouverture, Clôture ou Réouverture ne se corrigent pas : elles disent l’état de l’événement. Son titre se corrige, et elle peut être retirée de la frise.</p>
      )}

      <div className="pce-actions">
        <button type="button" className="pce-btn pce-btn--plein" disabled={inerte}
          onClick={() => onGeste({ geste: 'corriger', type, titre: titre.trim() === '' ? null : titre.trim(), jour: jour === '' ? null : jour })}>
          Enregistrer la correction
        </button>
        {peutRevenirAutomatique(e) && (
          <button type="button" className="pce-btn pce-btn--trait" disabled={inerte} onClick={() => onGeste({ geste: 'automatique' })}>
            Revenir au classement automatique
          </button>
        )}
        {!confirmeRetrait ? (
          <button type="button" className="pce-btn pce-btn--trait" disabled={inerte} onClick={() => setConfirmeRetrait(true)}>
            Retirer de la frise
          </button>
        ) : (
          <div className="pce-confirme" role="alertdialog" aria-label="Retirer de la frise ?">
            <p>{question ?? `Retirer ce ${motFamille(familleInitiale)} de la frise ? Il reste consultable sous la frise, et peut y être remis.`}</p>
            <button type="button" className="pce-btn pce-btn--plein" disabled={inerte}
              onClick={() => { setConfirmeRetrait(false); onGeste({ geste: 'retirer' }); }}>Retirer</button>
            <button type="button" className="pce-btn pce-btn--trait" onClick={() => setConfirmeRetrait(false)}>Annuler</button>
          </div>
        )}
      </div>
    </section>
  );
}

/** « Retirés de la frise (N) » : le mot du repli, et du bouton de la ligne d'actions. PUR. */
export function motRetires(n: number): string { return `Retirés de la frise (${n})`; }
/** Le mot du repli des interventions, et du bouton de la ligne d'actions. */
export const MOT_INTERVENTIONS_MONGA = 'Interventions Monga de cet événement';

type ProprietesRetires = {
  retires: readonly EtapeAAfficher[]; disponible: boolean; occupe: boolean; onRemettre: (e: EtapeAAfficher) => void;
};

/**
 * LE CONTENU de « Retirés de la frise » : la liste, chaque élément avec « Remettre dans la frise ». Écrit UNE fois, rendu à
 * deux endroits — dans le repli d'avant (`ListeRetires`) et dans le panneau de la ligne d'actions (`PanneauxOutilsFrise`) :
 * « avec le même contenu et les mêmes gestes » (Arno, 10/12/2026).
 */
function ContenuRetires({ retires, disponible, occupe, onRemettre }: ProprietesRetires) {
  return (
    <>
      {!disponible && <p className="pce-indispo">{MOT_CORRECTION_INDISPONIBLE}</p>}
      <ul>
        {retires.map((e) => {
          const trace = motCorrection({ ...e, statut: 'retire' });
          return (
            <li key={e.id} className="pce-retire">
              <span className="pce-retire-nom">
                {intituleDe(e)} — {familleDe(e.type) === 'point' ? 'point' : 'carte'}
                {dateAffichee(e) !== null && <> · {dateAffichee(e)}</>}
                {e.reference !== null && <> · {e.reference}</>}
              </span>
              <span className="pce-retire-trace">{motRetrait(e)}{trace !== null ? ` · ${trace}` : ''}</span>
              <button type="button" className="pce-btn pce-btn--trait" disabled={!disponible || occupe} onClick={() => onRemettre(e)}>
                Remettre dans la frise
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Les éléments retirés de la frise, repliés, chacun avec « Remettre dans la frise » (Arno : retirer est réversible). */
export function ListeRetires({ retires, disponible, occupe, onRemettre }: ProprietesRetires) {
  if (retires.length === 0) return null;
  return (
    <details className="pce-retires">
      <summary>{motRetires(retires.length)}</summary>
      <ContenuRetires retires={retires} disponible={disponible} occupe={occupe} onRemettre={onRemettre} />
    </details>
  );
}

type ProprietesInterventions = {
  references: readonly string[]; deliees: readonly string[]; evenementReference: string | null; occupe: boolean;
  onDelier: (reference: string) => void; onRelier: (reference: string) => void;
};

/** LE CONTENU de « Interventions Monga de cet événement » : délier (avec sa confirmation) et relier à nouveau. Écrit UNE fois. */
function ContenuInterventions({ references, deliees, evenementReference, occupe, onDelier, onRelier }: ProprietesInterventions) {
  const [aConfirmer, setAConfirmer] = useState<string | null>(null);
  return (
    <ul>
      {references.map((r) => (
        <li key={r} className="pce-outil">
          {aConfirmer === r ? (
            <div className="pce-confirme" role="alertdialog" aria-label={`Délier ${r} ?`}>
              <p>{phraseDelier(r, evenementReference)}</p>
              <button type="button" className="pce-btn pce-btn--plein" disabled={occupe}
                onClick={() => { setAConfirmer(null); onDelier(r); }}>Délier {r}</button>
              <button type="button" className="pce-btn pce-btn--trait" onClick={() => setAConfirmer(null)}>Annuler</button>
            </div>
          ) : (
            <button type="button" className="pce-btn pce-btn--trait" disabled={occupe} onClick={() => setAConfirmer(r)}>
              Délier {r} de cet événement
            </button>
          )}
        </li>
      ))}
      {deliees.map((r) => (
        <li key={`d-${r}`} className="pce-outil">
          <span className="pce-retire-trace">{r} — déliée de cet événement</span>
          <button type="button" className="pce-btn pce-btn--trait" disabled={occupe} onClick={() => onRelier(r)}>
            Relier {r} à nouveau
          </button>
        </li>
      ))}
    </ul>
  );
}

/** « Délier MNG-… de cet événement » (confirmation qui dit ce qui va se passer), et « Relier à nouveau » des déliées. */
export function OutilsInterventions(p: ProprietesInterventions) {
  if (p.references.length === 0 && p.deliees.length === 0) return null;
  return (
    <details className="pce-outils">
      <summary>{MOT_INTERVENTIONS_MONGA}</summary>
      <ContenuInterventions {...p} />
    </details>
  );
}

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) LES DEUX OUTILS DE LA FRISE, SUR LA LIGNE « URGENCE » DU BLOC D'UN ÉVÉNEMENT ══════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « Il faut que les fonctions du bloc 2 [Retirés de la frise, Interventions Monga de cet
 * événement, Modifier les informations de l'événement] soient intégrées dans la ligne de la copie 3 [ligne URGENCE]. La
 * fonction retirés de la frise ne doit être affichée que s'il y a eu des retraits, si aucun retrait ne pas afficher, pareil
 * pour la fonction "interventions Monga…". […] L'objectif est de rendre le bloc frise d'un événement plus compact sur la
 * hauteur. »
 *
 * Deux composants, que `FriseAvancement` pose dans les deux emplacements que la fiche du bien lui réserve :
 *   · `BoutonsOutilsFrise`  — les deux boutons, sur la ligne (à gauche de « Modifier les informations de l'événement ») ;
 *   · `PanneauxOutilsFrise` — le panneau de chacun, SOUS la ligne, avec le contenu et les gestes du repli d'avant.
 *
 * 🔴 CE QUI DÉCIDE DE LEUR PRÉSENCE N'A PAS CHANGÉ : « Retirés » s'il y a au moins un élément retiré ; « Interventions »
 * s'il y a au moins une intervention reliée OU déliée — la déliée compte, sans quoi « Relier à nouveau » deviendrait
 * inatteignable. C'étaient déjà les deux conditions des replis.
 *
 * ⚠️ LA CLASSE DU BOUTON EST DONNÉE PAR LA LIGNE QUI LES REÇOIT (`classe`) : les trois boutons de la ligne ont ainsi UNE
 * seule définition — « même style discret qu'aujourd'hui » —, sans que deux feuilles se partagent un préfixe.
 */
export type OutilFrise = 'retires' | 'interventions';

/** L'identifiant du panneau d'un outil : le bouton le nomme (`aria-controls`), le panneau le porte. PUR. */
function idPanneauOutil(prefixe: string, outil: OutilFrise): string { return `${prefixe}-${outil}`; }

export function BoutonsOutilsFrise({ nbRetires, avecInterventions, ouverts, onBasculer, classe, prefixeId }: {
  nbRetires: number; avecInterventions: boolean; ouverts: Readonly<Record<OutilFrise, boolean>>;
  onBasculer: (outil: OutilFrise) => void; classe: string;
  /** Propre à l'événement : deux blocs sur la même fiche ne partagent pas un identifiant. */
  prefixeId: string;
}) {
  return (
    <>
      {nbRetires > 0 && (
        <button type="button" className={classe} aria-expanded={ouverts.retires} data-outil-frise="retires"
          aria-controls={ouverts.retires ? idPanneauOutil(prefixeId, 'retires') : undefined}
          onClick={() => onBasculer('retires')}>
          {motRetires(nbRetires)}
        </button>
      )}
      {avecInterventions && (
        <button type="button" className={classe} aria-expanded={ouverts.interventions} data-outil-frise="interventions"
          aria-controls={ouverts.interventions ? idPanneauOutil(prefixeId, 'interventions') : undefined}
          onClick={() => onBasculer('interventions')}>
          {MOT_INTERVENTIONS_MONGA}
        </button>
      )}
    </>
  );
}

export function PanneauxOutilsFrise({ ouverts, retires, interventions, prefixeId }: {
  ouverts: Readonly<Record<OutilFrise, boolean>>; retires: ProprietesRetires; interventions: ProprietesInterventions;
  prefixeId: string;
}) {
  const montreRetires = ouverts.retires && retires.retires.length > 0;
  const montreInterventions = ouverts.interventions && (interventions.references.length > 0 || interventions.deliees.length > 0);
  if (!montreRetires && !montreInterventions) return null;
  return (
    <>
      <style>{CSS_PANNEAU_CORRECTION}</style>
      {montreRetires && (
        <section className="pce-panneau" id={idPanneauOutil(prefixeId, 'retires')} aria-label={motRetires(retires.retires.length)}
          data-panneau-outil="retires">
          <p className="pce-panneau-titre">{motRetires(retires.retires.length)}</p>
          <ContenuRetires {...retires} />
        </section>
      )}
      {montreInterventions && (
        <section className="pce-panneau" id={idPanneauOutil(prefixeId, 'interventions')} aria-label={MOT_INTERVENTIONS_MONGA}
          data-panneau-outil="interventions">
          <p className="pce-panneau-titre">{MOT_INTERVENTIONS_MONGA}</p>
          <ContenuInterventions {...interventions} />
        </section>
      )}
    </>
  );
}

/* Feuille du panneau. Aucun accent grave dans ce gabarit (piège du dépôt). Jetons --color-svv-* seulement. */
export const CSS_PANNEAU_CORRECTION = `
.pce{margin-top:10px;padding:12px;border:1px solid var(--color-svv-line);border-radius:8px;background:var(--color-svv-surface);
  display:flex;flex-direction:column;gap:10px;color:var(--color-svv-ink)}
.pce-titre{margin:0;font-weight:600;font-size:.9rem}
.pce-trace,.pce-indispo,.pce-aide{margin:0;font-size:.8rem;color:var(--color-svv-muted)}
.pce-indispo{padding:6px 8px;background:var(--color-svv-amber-soft);border-radius:6px;color:var(--color-svv-ink)}
.pce-mail{display:flex;flex-direction:column;gap:6px;padding:8px;background:var(--color-svv-field);border-radius:6px}
.pce-mail-texte{margin:0;font-size:.82rem;white-space:pre-wrap;overflow-wrap:anywhere}
.pce-champs{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}
.pce-champ{display:flex;flex-direction:column;gap:4px;font-size:.8rem;color:var(--color-svv-label)}
.pce-champ select,.pce-champ input{min-height:44px;font:inherit;font-size:.9rem;padding:6px 8px;border:1px solid var(--color-svv-line-strong);
  border-radius:6px;background:var(--color-svv-bg);color:var(--color-svv-ink);width:100%;box-sizing:border-box}
.pce-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start}
.pce-btn{min-height:44px;min-width:44px;padding:8px 14px;font:inherit;font-size:.85rem;border-radius:8px;cursor:pointer}
.pce-btn:disabled{opacity:.55;cursor:not-allowed}
.pce-btn--plein{background:var(--color-svv-red);color:var(--color-svv-blanc);border:1px solid var(--color-svv-red)}
.pce-btn--trait{background:var(--color-svv-bg);color:var(--color-svv-red);border:1px solid var(--color-svv-red)}
.pce-btn--trait[aria-pressed="true"]{background:var(--color-svv-red-soft)}
.pce-btn:focus-visible{outline:2px solid var(--color-svv-ink);outline-offset:2px}
.pce-confirme{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px;border:1px solid var(--color-svv-red);border-radius:8px;
  background:var(--color-svv-red-soft);width:100%;box-sizing:border-box}
.pce-confirme p{margin:0;flex:1 1 100%;font-size:.82rem}
.pce-retires,.pce-outils{margin-top:10px;font-size:.82rem;color:var(--color-svv-ink)}
.pce-retires summary,.pce-outils summary{min-height:44px;display:flex;align-items:center;cursor:pointer;color:var(--color-svv-muted)}
.pce-retires ul,.pce-outils ul,.pce-panneau ul{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-direction:column;gap:8px}
/* (Arno, 10/12/2026) le panneau d un outil, ouvert SOUS la ligne d actions du bloc d un evenement : meme contenu que le repli d avant. */
.pce-panneau{margin-top:8px;padding:8px 10px;border:1px solid var(--color-svv-line);border-radius:8px;background:var(--color-svv-bg);
  font-size:.82rem;color:var(--color-svv-ink)}
.pce-panneau-titre{margin:0;font-size:.78rem;font-weight:700;color:var(--color-svv-muted)}
.pce-retire,.pce-outil{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:8px;border:1px solid var(--color-svv-line);border-radius:8px}
.pce-retire-nom{font-weight:600;flex:1 1 220px}
.pce-retire-trace{color:var(--color-svv-muted);flex:1 1 100%}
`;

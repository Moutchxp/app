'use client';

import { CLASSES_DPE, DPE_NON_SOUMIS, LIBELLE_DPE_NON_SOUMIS } from '../../../../lib/location/bienComplet';
import { alertesDpe } from '../../../../lib/location/reglagesDpe';

/**
 * ══ 🔴🔴 TUILE LOCATION — LE BLOC « DPE » DU FORMULAIRE D'UN BIEN (Arno, 18/10/2026) ═══════════════════════════════════════
 *
 * Un seul composant pour « Ajouter un nouveau bien » (et le formulaire enchaîné après « Créer un nouveau propriétaire ») ET
 * l'ancienne page « Nouveau propriétaire + bien » : mêmes choix, mêmes messages, mêmes alertes — la règle est celle de
 * `bienComplet.ts` (`manquesDpeEntretien`), la même que le serveur.
 *
 * MISE EN PAGE (Arno, 05/12/2026) : UNE LIGNE « DPE » — titre, puis la classe énergie et la date du diagnostic CÔTE À CÔTE, puis les alertes ;
 * le bloc « Assurance PNO » est la ligne suivante, bâtie de même (Oui / Non | date anniversaire). Au téléphone, chaque paire l'un sous l'autre.
 * Arno (21/10/2026, débordement constaté en production) : les lettres A à G sont des pastilles compactes de MÊME largeur, sur une
 * ligne ; « Non soumis » les suit s'il y a la place, sinon passe à la ligne suivante — jamais coupé, jamais hors de l'encadré.
 */
export function BlocDpe({ classe, date, onClasse, onDate, aujourdhui, manque }: {
  classe: string; date: string; onClasse: (c: string) => void; onDate: (d: string) => void; aujourdhui: string;
  /** Le message de la règle sous le champ (`dpe`, `dpeDate`), ou rien. */
  manque: (cle: 'dpe' | 'dpeDate') => React.ReactNode;
}) {
  const nonSoumis = classe === DPE_NON_SOUMIS;
  return (
    <div className="loc-dpe-pno-bloc" data-dpe>
      <h4>DPE <span className="loc-oblig">*</span></h4>
      <div className="loc-dpe-pno-choix">
        {/* 🔴 (Arno, 05/12/2026) un intitulé à la hauteur de « Date du DPE » : intitulés sur la même ligne, contrôles sur la même ligne */}
        <div className="loc-champ"><span className="loc-dpe-pno-intitule">Classe énergie <span className="loc-oblig">*</span></span>
        <div className="loc-pilules loc-pilules--dpe" role="group" aria-label="Classe DPE">
          {CLASSES_DPE.map((c) => (
            <button key={c} type="button" className="loc-dpe-lettre" aria-pressed={classe === c} onClick={() => onClasse(classe === c ? '' : c)}>{c}</button>
          ))}
          {/* « Non soumis » (bien dispensé de DPE), dans le prolongement des lettres : la date est vidée et grisée. */}
          <button type="button" aria-pressed={nonSoumis} data-dpe-non-soumis
            onClick={() => { if (nonSoumis) onClasse(''); else { onClasse(DPE_NON_SOUMIS); onDate(''); } }}>{LIBELLE_DPE_NON_SOUMIS}</button>
        </div></div>
        {manque('dpe')}
      </div>
      <div className="loc-dpe-pno-date">
        <label className="loc-champ" data-dpe-date><span>Date du DPE{nonSoumis ? ' (sans objet)' : <> <span className="loc-oblig">*</span></>}</span>
          <input type="date" value={date} max={aujourdhui} disabled={nonSoumis} onChange={(e) => onDate(e.target.value)} /></label>
        {manque('dpeDate')}
      </div>
      <div className="loc-dpe-pno-notes" data-notes-dpe>
        {alertesDpe({ classe, date, nonSoumis }, aujourdhui).map((a) => (
          <p key={a} className="loc-alerte loc-alerte--orange" role="status" data-alerte-dpe>⚠ {a}</p>
        ))}
      </div>
    </div>
  );
}

export const CSS_DPE_PNO = `
/* 🔴🔴 (Arno, 05/12/2026, remplace la mise en page du 18/10/2026) UNE LIGNE « DPE » (classe énergie | date du diagnostic), PUIS UNE LIGNE « Assurance PNO »
   (Oui / Non | date anniversaire) : chacun ses deux champs côte à côte, jamais mêlés l'un à l'autre ; au téléphone, chaque paire l'un sous l'autre. */
.loc-dpe-pno{display:grid;grid-template-columns:minmax(0,1fr);gap:18px}
.loc-dpe-pno-bloc{display:grid;grid-template-columns:minmax(0,1fr);row-gap:14px;align-content:start;align-items:start;min-width:0;
  border:2px solid var(--color-svv-line);border-radius:20px;padding:18px 20px;background:var(--color-svv-field);box-sizing:border-box}
.loc-dpe-pno-bloc > h4{margin:0;font-size:1.08rem;font-weight:700;color:var(--color-svv-ink)}
.loc-dpe-pno-choix,.loc-dpe-pno-date,.loc-dpe-pno-notes{display:flex;flex-direction:column;gap:10px;min-width:0}
/* 🔴 (Arno, 05/12/2026) l'intitulé du choix est celui d'un champ (« Date du DPE ») : même style, même écart avec son contrôle (.loc-champ) */
.loc-dpe-pno-date > .loc-champ{margin:0}
.loc-dpe-pno-notes:empty{display:none}
.loc-dpe-pno-notes .loc-alerte{margin:0}
.loc-dpe-pno.loc-dpe-pno--seul{margin-bottom:16px}
.loc-dpe-pno-bloc input:disabled{background:var(--color-svv-field);color:var(--color-svv-muted);cursor:not-allowed}
/* Les choix du DPE (Arno, 21/10/2026) : les lettres A à G = pastilles compactes de MÊME largeur, lettre seule centrée ; la coche
   du choix retenu est posée AU-DESSUS de la lettre, en petit, hors du flux (la largeur ne change jamais au clic). « Non soumis » garde la pastille
   ordinaire et passe à la ligne s'il manque de place : le retour à la ligne est TOUJOURS permis — rien ne sort de l'encadré. */
.loc-pilules--dpe{gap:8px;flex-wrap:wrap}
.loc-pilules--dpe button{flex:0 0 auto;white-space:nowrap;max-width:100%}
.loc-pilules--dpe button.loc-dpe-lettre{position:relative;width:3.25rem;min-width:44px;padding:0;text-align:center}
.loc-pilules--dpe button.loc-dpe-lettre::before{position:absolute;left:50%;top:5px;transform:translateX(-50%);content:"✓";font-size:.62em;line-height:1}
.loc-pilules--dpe button.loc-dpe-lettre::after{content:none}
.loc-pilules--dpe button[data-dpe-non-soumis]{padding:0 16px}
/* Au téléphone : les sept lettres tiennent sur une ligne (cibles de 44 px, encadré et marges resserrés). */
@media (max-width:600px){
  .loc-dpe-pno-bloc{padding:16px 10px}
  .loc-pilules--dpe{gap:3px}
  .loc-pilules--dpe button{font-size:1rem}
  .loc-pilules--dpe button.loc-dpe-lettre{width:44px}
}
@media (min-width:700px){
  .loc-dpe-pno-bloc{grid-template-columns:minmax(0,3fr) minmax(0,2fr);column-gap:24px}
  .loc-dpe-pno-bloc > h4,.loc-dpe-pno-notes{grid-column:1 / -1}
}
/* « Paiement des charges » (Arno, 21/10/2026) : un petit encadré, même style que DPE / PNO, à la largeur de son contenu ; ses
   pastilles passent à la ligne s'il le faut — jamais hors de l'encadré. */
.loc-charges{display:flex;margin-top:18px;min-width:0}
.loc-charges-bloc{display:flex;flex-direction:column;gap:10px;min-width:0;max-width:100%;box-sizing:border-box;
  border:2px solid var(--color-svv-line);border-radius:20px;padding:18px 20px;background:var(--color-svv-field)}
.loc-charges-bloc > h4{margin:0;font-size:1.08rem;font-weight:700;color:var(--color-svv-ink)}
.loc-charges-mention{color:var(--color-svv-muted);font-size:.9rem;line-height:1.4}
@media (max-width:600px){ .loc-charges-bloc{padding:16px 12px;width:100%} }
/* 🔴 Arno (25/10/2026) — « Entretien à prévoir » dans le même encadré gris, et la rangée Entretien + Paiement des charges : côte à
   côte, même hauteur, mêmes colonnes que DPE / PNO (à partir de 900 px) ; en dessous, l'un sous l'autre. Seul, l'entretien prend la ligne. */
.loc-entretien-encadre{flex:1 1 auto}
.loc-entretien-encadre > .loc-sous-section{padding-top:0}
.loc-charges.loc-charges--paire{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;align-items:stretch}
@media (min-width:900px){ .loc-charges.loc-charges--paire{grid-template-columns:minmax(0,3fr) minmax(0,2fr);column-gap:24px} }
/* 🔴 (Arno, 01/12/2026, 22h52) « Taxe foncière » à côté d'« Entretien à prévoir » : la rangée à trois encadrés (Entretien, Taxe foncière, Charges) — rien ne
   passe à la ligne au bureau ; au téléphone, l'un sous l'autre. */
.loc-charges.loc-charges--trio{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;align-items:stretch}
@media (min-width:900px){ .loc-charges.loc-charges--trio{grid-template-columns:minmax(0,3fr) minmax(0,2fr) minmax(0,2fr);column-gap:20px} }
/* Bureau étroit : DPE plus large que PNO, encadrés un peu resserrés (les pastilles gardent leur taille). */
@media (min-width:900px) and (max-width:1099px){
  .loc-charges.loc-charges--paire{grid-template-columns:minmax(0,2fr) minmax(0,1fr)}
  .loc-dpe-pno-bloc{padding:18px 16px}
  .loc-pilules--dpe{gap:6px}
}
`;

'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { lienAppel, lignesParType } from '../../../../lib/gestion/telephoneAffichage';
import type { EcrireDepuisGestionFn } from '../../../../lib/gestion/mailSyndic';
import { marquerDestinataire, MOT_DESTINATAIRE, titreColonneProprietaires, type CoordonneeProprietaire, type ProprietaireSuivi } from '../../../../lib/location/complement/proprietairesDemande';
import { useEcrireFlottant } from '../gestion/EcrireFlottant';
import { useContexteRedaction } from '../gestion/useContexteRedaction';

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 10h21) « LES COORDONNÉES DU PROPRIÉTAIRE : TÉLÉPHONE ET MAIL », DANS LA LIGNE DÉPLIÉE DES COMPLÉMENTS ════════════════
 *
 * « Je veux que lorsque l'on déploie totalement une ligne propriétaire, on puisse aussi y voir les coordonnées du propriétaire : téléphone et
 * mail. » La colonne « Propriétaire » du cadre résumé (État / Demandée / Relances / Bien) : le nom, les téléphones, les e-mails — ce que la base
 * connaît, rien d'autre (`lib/location/complement/proprietairesDemande.ts`). Plusieurs copropriétaires : tous, et « destinataire de la demande »
 * sur celui à qui elle a été envoyée.
 *   · un téléphone se compose (`tel:`, construit sur l'affichage décortiqué comme sur la fiche : `lienAppel`) ; ce qui n'est pas un numéro reste
 *     un texte ;
 *   · un e-mail ouvre la rédaction d'un mail depuis gestion@ COMME SUR LA FICHE DU BIEN : le même module (`useEcrireFlottant`, mêmes fenêtres), un
 *     mail = un destinataire. Sans le droit Gestion, le contexte d'écriture n'est pas lu (sa route le refuserait) ; sans le droit d'envoi, le
 *     module ne propose rien : dans les deux cas, un lien mailto: simple, comme la fiche sans droit d'envoi.
 */

/** Le geste « écrire depuis gestion@ » de l'écran : `undefined` sans le module d'écriture (lien mailto: simple). */
const EcrireAuProprietaire = createContext<EcrireDepuisGestionFn | undefined>(undefined);

/** Le module d'écriture de la boîte Gestion autour de l'écran, et ses fenêtres. À ne monter QU'AVEC le droit Gestion. */
export function AvecEcritureGestion({ children }: { children: ReactNode }) {
  const ecrire = useEcrireFlottant(useContexteRedaction());
  return <EcrireAuProprietaire.Provider value={ecrire.onEcrire}>{children}{ecrire.fenetres}</EcrireAuProprietaire.Provider>;
}

/** Une adresse affichée avec un point de coupure après « @ » (une adresse trop longue pour la colonne se coupe là, pas au hasard). */
function AdresseCoupable({ texte }: { texte: string }) {
  const i = texte.indexOf('@');
  return i <= 0 ? <>{texte}</> : <>{texte.slice(0, i + 1)}<wbr />{texte.slice(i + 1)}</>;
}

function Coordonnee({ c, titre, onEcrire }: { c: CoordonneeProprietaire; titre: string | null; onEcrire: EcrireDepuisGestionFn | undefined }) {
  const appeler = c.sorte === 'telephone' ? lienAppel(c.affichage) : null;
  return (
    <li className="cpls-coordonnee" data-cpls-coordonnee={c.sorte}>
      <span className="cpls-coord-titre">{titre ?? ''}</span>
      <span className="cpls-coord-valeur">
        {c.sorte === 'telephone'
          ? (appeler === null ? <span>{c.affichage}</span> : <a className="cpls-coord-lien" href={appeler} data-cpls-appeler>{c.affichage}</a>)
          : onEcrire !== undefined
            ? <button type="button" className="cpls-coord-lien cpls-coord-ecrire" onClick={() => onEcrire(c.valeur)} title="Écrire depuis gestion@"
                data-cpls-ecrire={c.valeur}><AdresseCoupable texte={c.affichage} /></button>
            : <a className="cpls-coord-lien" href={`mailto:${c.valeur}`} data-cpls-mailto><AdresseCoupable texte={c.affichage} /></a>}
        {/* comme sur la fiche : une coordonnée qui n'est plus dans le dernier export le dit, une note du numéro reste lisible sous lui */}
        {c.absent && <span className="cpls-coord-absent">retiré de l’export</span>}
        {c.note !== null && <span className="cpls-coord-note">{c.note}</span>}
      </span>
    </li>
  );
}

/** La colonne « Propriétaire » (un groupe du `<dl>` du cadre résumé). Rien si aucune personne n'est connue. */
export function ColonneProprietaires({ proprietaires }: { proprietaires: readonly ProprietaireSuivi[] }) {
  const onEcrire = useContext(EcrireAuProprietaire);
  if (proprietaires.length === 0) return null;
  return (
    <div className="cpls-entete-proprietaires" data-cpls-proprietaires={proprietaires.length}>
      <dt>{titreColonneProprietaires(proprietaires.length)}</dt>
      <dd>
        <ul className="cpls-proprietaires">
          {proprietaires.map((p) => {
            const marque = marquerDestinataire(proprietaires, p);
            return (
              <li key={p.id} className="cpls-proprietaire" data-cpls-proprietaire={p.id} {...(marque ? { 'data-cpls-destinataire': '' } : {})}>
                {(p.nom !== '' || marque) && (
                  <p className="cpls-proprietaire-nom">{p.nom !== '' && <strong>{p.nom}</strong>}{marque && <span className="cpls-destinataire">{MOT_DESTINATAIRE}</span>}</p>)}
                {p.coordonnees.length > 0 && (
                  <ul className="cpls-coordonnees">
                    {lignesParType(p.coordonnees).map(({ contact, titre }) => <Coordonnee key={contact.id} c={contact} titre={titre} onEcrire={onEcrire} />)}
                  </ul>)}
              </li>
            );
          })}
        </ul>
      </dd>
    </div>
  );
}

/* Clair et sombre : uniquement des jetons de la charte. La disposition suit la largeur du CADRE (requête de conteneur sur la ligne dépliée ; mesuré le
   16/12/2026 : le cadre fait l'écran moins 384 px — 896 px à 1 280 px) :
     · cadre ≥ 1 000 px : les quatre groupes d'avant sur leur ligne, « Propriétaire » en 5ᵉ colonne ;
     · cadre de 640 à 1 000 px (1 280 px d'écran) : « Propriétaire » en colonne à droite, sur deux lignes ; État / Demandée, puis Relances / Bien à gauche
       (CE QU'IL Y AVAIT à 1 280 px : État / Demandée / Relances, puis Bien dessous — cinq colonnes sur une ligne les réduisaient à 136 px) ;
     · plus étroit (téléphone) : la grille d'avant, une colonne ; « Propriétaire » passe sous les autres.
   Dans la colonne, le titre (« Mobile », « E-mail ») et sa valeur sur une ligne quand elle tient, sinon la valeur sous son titre ; un e-mail trop long se
   coupe après « @ ». Cibles tactiles d'au moins 28 px. */
export const CSS_PROPRIETAIRES_DEMANDE = `
.cpls-detail{container:cpls-detail / inline-size}
@container cpls-detail (min-width:640px){
  .cpls-entete--proprietaires{grid-template-columns:repeat(2,minmax(0,1fr)) minmax(240px,.9fr);grid-template-rows:auto 1fr}
  .cpls-entete--proprietaires > .cpls-entete-proprietaires{grid-column:3;grid-row:1 / span 2}
}
@container cpls-detail (min-width:1000px){
  .cpls-entete--proprietaires{grid-template-columns:repeat(4,minmax(0,1fr)) minmax(240px,1.3fr);grid-template-rows:none}
  .cpls-entete--proprietaires > .cpls-entete-proprietaires{grid-column:5;grid-row:1}
}
.cpls-entete-proprietaires{min-width:0}
.cpls-entete-proprietaires dd{min-width:0}
.cpls-proprietaires{list-style:none;margin:2px 0 0;padding:0;display:flex;flex-direction:column;gap:10px}
.cpls-proprietaire{min-width:0}
.cpls-proprietaire + .cpls-proprietaire{padding-top:10px;border-top:1px solid var(--color-svv-line)}
.cpls-proprietaire-nom{margin:0 0 2px;display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}
.cpls-proprietaire-nom strong{font-weight:700;color:var(--color-svv-ink);overflow-wrap:anywhere}
.cpls-destinataire{display:inline-flex;align-items:center;padding:1px 8px;border-radius:999px;border:1px solid var(--color-svv-blue);background:var(--color-svv-blue-soft);
  color:var(--color-svv-blue);font-size:.72rem;font-weight:700;line-height:1.5;white-space:nowrap}
.cpls-coordonnees{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.cpls-coordonnee{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:8px}
.cpls-coord-titre{flex:0 0 auto;min-width:3.6rem;font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.03em;color:var(--color-svv-muted)}
.cpls-coord-valeur{flex:1 1 auto;min-width:0;max-width:100%;display:flex;flex-direction:column;align-items:flex-start}
.cpls-coord-lien{display:inline-block;max-width:100%;min-height:28px;padding:4px 0;line-height:1.35;color:var(--color-svv-ink);text-decoration:underline;text-underline-offset:2px;
  overflow-wrap:anywhere;text-align:left}
.cpls-coord-ecrire{border:0;background:none;margin:0;font:inherit;cursor:pointer}
.cpls-coord-lien:focus-visible{outline:2px solid var(--color-svv-ink);outline-offset:2px;border-radius:2px}
.cpls-coord-absent{font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.03em;color:var(--color-svv-muted)}
.cpls-coord-note{font-size:.8rem;color:var(--color-svv-muted);overflow-wrap:anywhere}
`;

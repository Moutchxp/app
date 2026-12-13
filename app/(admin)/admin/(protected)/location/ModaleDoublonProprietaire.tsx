'use client';

import { ModaleIssue } from './ModaleIssue';
import type { ChampsSaisis } from '../gestion/CartesPersonnes';
import { identiques, saisieComparee, TITRE_DOUBLON_PROPRIETAIRE, type FicheComparee, type Identiques } from '../../../../lib/location/doublonProprietaire';
import { telephoneLisible } from '../../../../lib/gestion/telephoneAffichage';

/**
 * ══ 🔴🔴 « CE PROPRIÉTAIRE EXISTE PEUT-ÊTRE DÉJÀ » — LE COMPARATIF ET SES TROIS CHOIX (Arno, 13/12/2026) ═══════════════════════════════════════
 *
 * « ouvrir une modale pour prévenir l'utilisateur et demander s'il s'agit bien du même propriétaire (faire un comparatif), et lui proposer soit de
 * continuer à créer son nouveau propriétaire, soit de rattacher le propriétaire déjà créé (et donc d'effacer le nouveau en cours de création), soit
 * d'annuler la création et revenir en arrière (avant le clic sur "Ajouter"). »
 *
 * Côte à côte (empilé au téléphone) : la carte en cours de saisie, puis chaque fiche trouvée — nom, prénom, téléphones, e-mails, adresse, biens —, ce
 * qui est identique SURLIGNÉ. Une fiche : « Rattacher le propriétaire existant » ; plusieurs : « Rattacher » sous chacune. Puis « Continuer la création »
 * et « Annuler ». Rien n'est jamais fusionné. La modale commune des enregistrements (`ModaleIssue`, ton « attention »), rendue hors du formulaire du bien.
 */
export function ModaleDoublonProprietaire({ saisie, fiches, onContinuer, onRattacher, onAnnuler }: {
  saisie: ChampsSaisis; fiches: readonly FicheComparee[];
  onContinuer: () => void; onRattacher: (f: FicheComparee) => void; onAnnuler: () => void;
}) {
  const s = saisieComparee(saisie);
  const plusieurs = fiches.length > 1;
  const ligne = (mot: string, valeur: React.ReactNode, egal = false) => (
    <div className={`ldp-ligne${egal ? ' ldp-identique' : ''}`} data-identique={egal ? '' : undefined}>
      <dt>{mot}</dt><dd>{valeur}</dd>
    </div>
  );
  const liste = (valeurs: readonly string[], egales: readonly string[], tel: boolean) => (valeurs.length === 0 ? <span className="loc-muet">—</span> : (
    <ul className="ldp-valeurs">{valeurs.map((v) => (
      <li key={v} className={egales.includes(v) ? 'ldp-identique' : undefined} data-identique={egales.includes(v) ? '' : undefined}>{tel ? telephoneLisible(v) : v}</li>
    ))}</ul>
  ));
  const carte = (titre: string, x: { nom: string | null; prenom: string | null; telephones: string[]; emails: string[]; adresse: string | null; biens?: string[] },
    egal: Identiques | null, pied: React.ReactNode, repere: string) => (
    <section key={repere} className="ldp-carte" data-ldp-carte={repere}>
      <h3 className="ldp-titre">{titre}</h3>
      <dl className="ldp-lignes">
        {ligne('Nom', x.nom || <span className="loc-muet">—</span>, egal?.nom === true)}
        {ligne('Prénom', x.prenom || <span className="loc-muet">—</span>, egal?.prenom === true)}
        {ligne('Téléphones', liste(x.telephones, egal?.telephones ?? [], true), (egal?.telephones.length ?? 0) > 0)}
        {ligne('E-mails', liste(x.emails, egal?.emails ?? [], false), (egal?.emails.length ?? 0) > 0)}
        {ligne('Adresse', x.adresse || <span className="loc-muet">—</span>, egal?.adresse === true)}
        {x.biens !== undefined && ligne('Biens', x.biens.length === 0 ? <span className="loc-muet">aucun</span>
          : <ul className="ldp-valeurs">{x.biens.map((b) => <li key={b}>{b}</li>)}</ul>)}
      </dl>
      {pied}
    </section>
  );
  // Ce que la carte a d'identique avec AU MOINS une fiche (surligné aussi côté saisie)
  const tous = fiches.map((f) => identiques(s, f));
  const egalSaisie: Identiques = {
    nom: tous.some((x) => x.nom), prenom: tous.some((x) => x.prenom), adresse: tous.some((x) => x.adresse),
    telephones: [...new Set(tous.flatMap((x) => x.telephones))], emails: [...new Set(tous.flatMap((x) => x.emails))],
  };
  return (
    <ModaleIssue sorte="attention" titre={TITRE_DOUBLON_PROPRIETAIRE} onFermer={onAnnuler}
      actions={[
        { libelle: 'Continuer la création', onClick: onContinuer, repere: 'doublon-continuer' },
        { libelle: 'Annuler', onClick: onAnnuler, repere: 'doublon-annuler' },
      ]}>
      <div className="ldp" data-doublon-proprietaire>
        <style>{CSS_DOUBLON_PROPRIETAIRE}</style>
        <p className="ldp-intro">{plusieurs
          ? `Le téléphone ou l’e-mail saisi est déjà celui de ${fiches.length} propriétaires. S’agit-il de l’un d’eux ? Ce qui est identique est surligné.`
          : 'Le téléphone ou l’e-mail saisi est déjà celui d’un propriétaire. S’agit-il de la même personne ? Ce qui est identique est surligné.'}</p>
        <div className="ldp-grille">
          {carte('En cours de saisie', { nom: s.nom, prenom: s.prenom, telephones: s.telephones, emails: s.emails, adresse: s.adresse }, egalSaisie, null, 'saisie')}
          {fiches.map((f, i) => carte(`Fiche existante${plusieurs ? ` n° ${i + 1}` : ''}${f.dansPortefeuille ? '' : ' (hors portefeuille)'}`,
            { nom: f.nom, prenom: f.prenom, telephones: f.telephones, emails: f.emails, adresse: f.adresse, biens: f.biens }, tous[i],
            <button type="button" className="svv-btn svv-btn-primary gst-btn ldp-rattacher" onClick={() => onRattacher(f)} data-doublon-rattacher={f.id}>
              {plusieurs ? 'Rattacher cette fiche' : 'Rattacher le propriétaire existant'}</button>, String(f.id)))}
        </div>
        <p className="loc-muet ldp-rappel">Rien n’est fusionné : « Rattacher » ajoute la fiche existante à ce bien et abandonne la saisie ; « Continuer la création »
          crée une nouvelle fiche (le journal le dit) ; « Annuler » revient avant « + Ajouter ».</p>
      </div>
    </ModaleIssue>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme seulement. La boite s'elargit pour le comparatif (cote a cote), empilee au telephone. */
export const CSS_DOUBLON_PROPRIETAIRE = `
.mis-boite:has([data-doublon-proprietaire]){width:min(920px,100%)}
.ldp{display:flex;flex-direction:column;gap:12px;min-width:0}
.ldp-intro{margin:0;color:var(--color-svv-ink);overflow-wrap:anywhere}
.ldp-grille{display:grid;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));gap:12px;align-items:stretch}
.ldp-carte{border:1px solid var(--color-svv-line);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:10px;min-width:0;background:var(--color-svv-surface)}
.ldp-carte[data-ldp-carte="saisie"]{border-style:dashed;border-color:var(--color-svv-line-strong)}
.ldp-titre{margin:0;font-size:1rem;font-weight:800;color:var(--color-svv-ink)}
.ldp-lignes{margin:0;display:flex;flex-direction:column;gap:6px;flex:1 1 auto}
.ldp-ligne{display:grid;grid-template-columns:6.5rem minmax(0,1fr);gap:8px;align-items:baseline;padding:2px 6px;border-radius:8px}
.ldp-ligne dt{font-size:.78rem;font-weight:700;text-transform:uppercase;letter-spacing:.02em;color:var(--color-svv-muted)}
.ldp-ligne dd{margin:0;min-width:0;overflow-wrap:anywhere;color:var(--color-svv-ink)}
.ldp-valeurs{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.ldp-identique{background:var(--color-svv-orange-soft);font-weight:700}
.ldp-valeurs .ldp-identique{border-radius:6px;padding:0 4px;margin:0 -4px}
.ldp-rattacher{align-self:stretch;min-height:44px}
.ldp-rappel{margin:0;font-size:.88rem}
`;
